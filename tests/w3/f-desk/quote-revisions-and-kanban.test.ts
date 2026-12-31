import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { after, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"
import { NextRequest } from "next/server"
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external"
import type { WorkStore } from "next/dist/server/app-render/work-async-storage.external"
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external"
import type { RequestStore } from "next/dist/server/app-render/work-unit-async-storage.external"
import { HeadersAdapter } from "next/dist/server/web/spec-extension/adapters/headers"
import {
  MutableRequestCookiesAdapter,
  RequestCookiesAdapter,
} from "next/dist/server/web/spec-extension/adapters/request-cookies"
import { RequestCookies } from "next/dist/server/web/spec-extension/cookies"
import { assertAuditSafeEnvironment } from "../../helpers/audit-guard"
import { closeDatabasePool, db } from "../../../db"
import * as schema from "../../../db/schema"
import { provisionStaffAccountInternal } from "../../../lib/auth"
import {
  clearSentMailOutboxForTests,
  getSentMailOutboxForTests,
} from "../../../lib/security/mailer"
import { POST as authPostHandler } from "../../../app/api/auth/[...all]/route"
import {
  saveDirectBookingPricingAction,
  sendApplicationQuotationEmailAction,
} from "../../../app/actions/quotes"
import {
  groupApplicationsByKanbanColumn,
  KANBAN_COLUMN_IDS,
  mapAppToColumn,
  type KanbanApplicationItem,
} from "../../../components/admin/hubs/applications-kanban-board"

if (process.env.NODE_ENV === "test") {
  for (const key of [
    "OPENROUTER_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
    "OPENAI_API_KEY",
  ]) {
    process.env[key] = ""
  }
}
assertAuditSafeEnvironment()

async function signInAndExtractCookie(email: string, password: string): Promise<string> {
  const req = new NextRequest("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 10}`,
    },
    body: JSON.stringify({ email, password }),
  })
  const res = await authPostHandler(req)
  assert.equal(res.status, 200)
  return res.headers
    .getSetCookie()
    .map((raw) => raw.split(";")[0]?.trim() ?? "")
    .filter(Boolean)
    .join("; ")
}

async function runAs<T>(cookieHeader: string, fn: () => Promise<T>): Promise<T> {
  const rawHeaders = new Headers({
    cookie: cookieHeader,
    host: "localhost:3000",
    "x-forwarded-for": "203.0.113.76",
  })
  const sealedHeaders = HeadersAdapter.seal(rawHeaders)
  const reqCookies = new RequestCookies(rawHeaders)
  const sealedCookies = RequestCookiesAdapter.seal(reqCookies)
  const mutableCookies = MutableRequestCookiesAdapter.wrap(reqCookies, () => {})

  const workStore: WorkStore = {
    page: "/admin/(dashboard)/applications/[id]/page",
    route: "/admin/applications/[id]",
    incrementalCache: {} as WorkStore["incrementalCache"],
    cacheLifeProfiles: {
      default: { stale: 300, revalidate: 900, expire: 31536000 },
    },
    useCacheTimeout: 300_000,
    durableUseCacheEntries: false,
    staticPageGenerationTimeout: 60,
    afterContext: undefined as unknown as WorkStore["afterContext"],
    previouslyRevalidatedTags: [],
    pendingRevalidatedTags: [],
    requestStartTime: performance.timeOrigin + performance.now(),
    refreshTagsByCacheKind: new Map(),
    shouldTrackFetchMetrics: false,
    clientComponentLoadTracker: undefined,
    deploymentId: "test-deployment",
    buildId: "test-build",
    cacheComponentsEnabled: false,
    validationLevel: "warning",
    runInCleanSnapshot: (fn, ...args) => fn(...args),
    reactServerErrorsByDigest: new Map(),
  }

  const requestStore: RequestStore = {
    type: "request",
    phase: "action",
    implicitTags: { tags: [], expirationsByCacheKind: new Map() },
    url: { pathname: "/admin/applications", search: "" },
    headers: sealedHeaders,
    cookies: sealedCookies,
    mutableCookies,
    userspaceMutableCookies: mutableCookies,
    draftMode: { isEnabled: false } as RequestStore["draftMode"],
    rootParams: {},
    resumeDataCache: null,
  }

  return workAsyncStorage.run(workStore, () =>
    workUnitAsyncStorage.run(requestStore, fn)
  )
}

describe("F-DESK T-059 (OD-02 & OD-12): Direct Booking Pricing, Net-Cost Floor, Email Dispatch & Kanban Unification", () => {
  const tag = crypto.randomBytes(4).toString("hex")
  const createdUserIds: string[] = []
  const createdAppIds: string[] = []

  after(async () => {
    clearSentMailOutboxForTests()
    if (createdAppIds.length > 0) {
      await db
        .delete(schema.applications)
        .where(inArray(schema.applications.id, createdAppIds))
    }
    if (createdUserIds.length > 0) {
      await db
        .delete(schema.session)
        .where(inArray(schema.session.userId, createdUserIds))
      await db
        .delete(schema.account)
        .where(inArray(schema.account.userId, createdUserIds))
      await db
        .delete(schema.user)
        .where(inArray(schema.user.id, createdUserIds))
    }
    await closeDatabasePool()
  })

  it("saves direct booking pricing on applications, enforces super_admin-only net-cost overrides, dispatches email & unifies Kanban columns", async () => {
    const staffEmail = `fdesk.t059.staff.${tag}@audit.local`
    const staffPass = `StaffRev!${tag}44`
    const staffUser = await provisionStaffAccountInternal({
      name: `Rev Staff ${tag}`,
      email: staffEmail,
      password: staffPass,
      role: "staff",
      mustChangePassword: false,
    })
    createdUserIds.push(staffUser.id)
    const staffCookie = await signInAndExtractCookie(staffEmail, staffPass)

    const superEmail = `fdesk.t059.super.${tag}@audit.local`
    const superPass = `SuperRev!${tag}44`
    const superUser = await provisionStaffAccountInternal({
      name: `Rev Super ${tag}`,
      email: superEmail,
      password: superPass,
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(superUser.id)
    const superCookie = await signInAndExtractCookie(superEmail, superPass)

    const uniquePhoneDigits = `92345${Math.floor(1000000 + Math.random() * 8999999)}`
    const [app] = await db
      .insert(schema.applications)
      .values({
        referenceNumber: `ART-T059-${tag.toUpperCase()}`,
        source: "custom_builder",
        presetMode: "complete_umrah",
        status: "pending_quote",
        customerName: "Zainab Bibi",
        customerEmail: `zainab.${tag}@example.com`,
        customerPhone: `+${uniquePhoneDigits}`,
        customerWhatsapp: `+${uniquePhoneDigits}`,
        customerCity: "Multan",
        adults: 2,
        children: 0,
        infants: 0,
        bedAndSeatCount: 2,
        totalPassportCount: 2,
        includeVisa: true,
        includeFlights: true,
        includeHotels: true,
        includeTransport: true,
        includeZiyarat: true,
      })
      .returning()
    createdAppIds.push(app.id)

    // 1. super_admin sets initial agreedTotalPkr (920k) + supplierNetCostPkr (850k) with unassigned supplier
    const v1Res = await runAs(superCookie, () =>
      saveDirectBookingPricingAction({
        applicationId: app.id,
        agreedTotalPkr: 920000,
        depositRequiredPkr: 250000,
        supplierNetCostPkr: 850000,
        targetStatus: "quoted",
      })
    )
    assert.equal(v1Res.success, true)
    if (v1Res.success) {
      assert.equal(v1Res.agreedTotalPkr, 920000)
      assert.equal(v1Res.commissionPkr, 70000)
    }

    // 2. staff attempting to quote below existing supplierNetCostPkr (800k < 850k) must fail even with allowBelowNetCost=true
    const staffBelowNet = await runAs(staffCookie, () =>
      saveDirectBookingPricingAction({
        applicationId: app.id,
        agreedTotalPkr: 800000,
        depositRequiredPkr: 200000,
        allowBelowNetCost: true,
      })
    )
    assert.equal(staffBelowNet.success, false)
    if (!staffBelowNet.success) {
      assert.equal(staffBelowNet.code, "BELOW_NET_COST_FORBIDDEN")
    }

    // 3. `super_admin` WITH `allowBelowNetCost: true` succeeds cleanly
    const superBelowNetV2 = await runAs(superCookie, () =>
      saveDirectBookingPricingAction({
        applicationId: app.id,
        agreedTotalPkr: 800000,
        depositRequiredPkr: 200000,
        supplierNetCostPkr: 850000,
        allowBelowNetCost: true,
      })
    )
    assert.equal(superBelowNetV2.success, true)

    const [persistedApp] = await db
      .select()
      .from(schema.applications)
      .where(eq(schema.applications.id, app.id))
    assert.equal(persistedApp.agreedTotalPkr, 800000)
    assert.equal(persistedApp.supplierId, null)
    assert.equal(persistedApp.commissionPkr, 0)

    // 4. Booking Summary Email Dispatch (`OD-02`) delivers via `lib/security/mailer.ts`
    clearSentMailOutboxForTests()
    const emailRes = await runAs(staffCookie, () =>
      sendApplicationQuotationEmailAction({ applicationId: app.id })
    )
    assert.equal(emailRes.success, true)
    const outbox = getSentMailOutboxForTests()
    assert.equal(outbox.length, 1)
    assert.equal(outbox[0]!.to, `zainab.${tag}@example.com`)
    assert.ok(outbox[0]!.subject.includes(app.referenceNumber))

    // 5. Kanban column model: unifies `pending_quote`, includes `revision_requested`, and separates `cancelled` from `rejected`
    assert.deepEqual(KANBAN_COLUMN_IDS, [
      "pending_quote",
      "quoted",
      "revision_requested",
      "approved",
      "rejected",
      "cancelled",
    ])

    const sampleItems: KanbanApplicationItem[] = [
      {
        id: "1",
        referenceNumber: "ART-1",
        source: "custom_builder",
        status: "pending_quote",
        customerName: "Fresh Pilgrim",
        customerPhone: "+923001111111",
        adults: 2,
        children: 0,
        infants: 0,
        createdAt: new Date(),
      },
      {
        id: "2",
        referenceNumber: "ART-2",
        source: "custom_builder",
        status: "revision_requested",
        customerName: "Revision Pilgrim",
        customerPhone: "+923002222222",
        adults: 2,
        children: 0,
        infants: 0,
        createdAt: new Date(),
      },
      {
        id: "3",
        referenceNumber: "ART-3",
        source: "group_booking",
        status: "rejected",
        customerName: "Rejected Pilgrim",
        customerPhone: "+923003333333",
        adults: 1,
        children: 0,
        infants: 0,
        createdAt: new Date(),
      },
      {
        id: "4",
        referenceNumber: "ART-4",
        source: "group_booking",
        status: "cancelled",
        customerName: "Cancelled Pilgrim",
        customerPhone: "+923004444444",
        adults: 1,
        children: 0,
        infants: 0,
        createdAt: new Date(),
      },
    ]

    assert.equal(mapAppToColumn(sampleItems[0]!), "pending_quote")
    assert.equal(mapAppToColumn(sampleItems[1]!), "revision_requested")
    assert.equal(mapAppToColumn(sampleItems[2]!), "rejected")
    assert.equal(mapAppToColumn(sampleItems[3]!), "cancelled")

    const grouped = groupApplicationsByKanbanColumn(sampleItems)
    assert.equal(grouped.pending_quote.length, 1)
    assert.equal(grouped.revision_requested.length, 1)
    assert.equal(grouped.rejected.length, 1)
    assert.equal(grouped.cancelled.length, 1)

    // Verify BookingPricingAndPaymentCard defaults supplierId to "" rather than suppliers[0]?.id
    const formSource = await fs.readFile(
      path.join(
        process.cwd(),
        "components/admin/applications/booking-pricing-and-payment-card.tsx"
      ),
      "utf8"
    )
    assert.equal(
      formSource.includes("suppliers[0]?.id"),
      false,
      "BookingPricingAndPaymentCard must never hijack unassigned dossiers onto suppliers[0]"
    )
  })
})
