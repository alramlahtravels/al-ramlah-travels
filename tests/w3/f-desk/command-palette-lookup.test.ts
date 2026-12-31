import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import crypto from "node:crypto"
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
import { POST as authPostHandler } from "../../../app/api/auth/[...all]/route"
import {
  convertCommandLookupToApplicationAction,
  searchPostPackagesCommandAction,
} from "../../../app/actions/command-lookup"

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
    "x-forwarded-for": "203.0.113.74",
  })
  const sealedHeaders = HeadersAdapter.seal(rawHeaders)
  const reqCookies = new RequestCookies(rawHeaders)
  const sealedCookies = RequestCookiesAdapter.seal(reqCookies)
  const mutableCookies = MutableRequestCookiesAdapter.wrap(reqCookies, () => {})

  const workStore: WorkStore = {
    page: "/admin/(dashboard)/desk/page",
    route: "/admin/desk",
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
    url: { pathname: "/admin/desk", search: "" },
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

describe("F-DESK T-024 & OD-12: Cmd+K Lookup 1-Click Conversion Passenger Invariants, Wholesale Redaction & Active Batch Guards", () => {
  const tag = crypto.randomBytes(4).toString("hex")
  const createdUserIds: string[] = []
  const createdAppIds: string[] = []
  const createdSupplierIds: string[] = []
  const createdDepartureIds: string[] = []
  const createdPackageIds: string[] = []
  const createdCityIds: string[] = []

  after(async () => {
    if (createdAppIds.length > 0) {
      await db
        .delete(schema.applications)
        .where(inArray(schema.applications.id, createdAppIds))
    }
    if (createdPackageIds.length > 0) {
      await db
        .delete(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, createdPackageIds))
    }
    if (createdDepartureIds.length > 0) {
      await db
        .delete(schema.umrahFlightGroups)
        .where(inArray(schema.umrahFlightGroups.id, createdDepartureIds))
    }
    if (createdSupplierIds.length > 0) {
      await db
        .delete(schema.suppliers)
        .where(inArray(schema.suppliers.id, createdSupplierIds))
    }
    if (createdCityIds.length > 0) {
      await db
        .delete(schema.departureCities)
        .where(inArray(schema.departureCities.id, createdCityIds))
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

  it("preserves adults, children & infants (beds = adults+children, visas/passports = adults+children+infants) and blocks inactive/expired/unpriced packages", async () => {
    const email = `fdesk.t024.${tag}@audit.local`
    const password = `LookupPass!${tag}77`
    const staff = await provisionStaffAccountInternal({
      name: `CmdK Staff ${tag}`,
      email,
      password,
      role: "staff",
      mustChangePassword: false,
    })
    createdUserIds.push(staff.id)
    const cookie = await signInAndExtractCookie(email, password)

    const [supplier] = await db
      .insert(schema.suppliers)
      .values({
        name: `T024 Supplier ${tag}`,
        slug: `t024-sup-${tag}`,
        codePrefix: `T24${tag.slice(0, 3).toUpperCase()}`,
        vendorAdapter: "manual",
        isActive: true,
      })
      .returning()
    createdSupplierIds.push(supplier.id)

    const [city] = await db
      .insert(schema.departureCities)
      .values({
        cityName: `Lahore ${tag}`,
        airportCode: `K${tag.slice(0, 2).toUpperCase()}`,
        airportName: `Allama Iqbal Intl ${tag}`,
        isActive: true,
      })
      .returning()
    createdCityIds.push(city.id)

    const activeBatchCode = `ART-T24-${tag.toUpperCase()}`
    const [activeFg] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: activeBatchCode,
        supplierId: supplier.id,
        vendorExternalRef: `t024-fg-active-${tag}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: "2027-12-20",
        returnDate: "2028-01-04",
        durationDays: 15,
        outboundFlightNo: "SV-739",
        returnFlightNo: "SV-738",
        totalSeats: 40,
        bookedSeats: 0,
        status: "open",
      })
      .returning()
    createdDepartureIds.push(activeFg.id)

    const [activeOpt] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: activeFg.id,
        slug: `t024-linked-${tag}`,
        optionCode: `OPT-T24-${tag.toUpperCase()}`,
        title: `T024 Linked Group ${tag}`,
        tier: "4_star",
        supplierId: supplier.id,
        vendorExternalRef: `t024-opt-active-${tag}`,
        totalMakkahNights: 8,
        totalMadinahNights: 7,
        netSharingPkr: 260000,
        netQuadPkr: 280000,
        netTriplePkr: 310000,
        netDoublePkr: 0,
        sharingPkr: 280000,
        quadPkr: 300000,
        triplePkr: 330000,
        doublePkr: 0,
        infantPkr: 70000,
        leadPricePkr: 280000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()
    createdPackageIds.push(activeOpt.id)

    await db.insert(schema.umrahPackageStayLegs).values([
      {
        packageOptionId: activeOpt.id,
        legOrder: 1,
        city: "makkah",
        hotelNameSnapshot: "Swissotel Makkah",
        nights: 8,
      },
      {
        packageOptionId: activeOpt.id,
        legOrder: 2,
        city: "madinah",
        hotelNameSnapshot: "Anwar Al Madinah",
        nights: 7,
      },
    ])

    // 1. Reject unpriced tier (double = 0)
    const unpricedRes = await runAs(cookie, () =>
      convertCommandLookupToApplicationAction({
        packageItemId: activeOpt.id,
        sourceKind: "group_departure",
        customerName: "Tariq Mehmood",
        customerPhone: "03001234567",
        customerCity: "Lahore",
        selectedRoomType: "double",
        adults: 2,
        children: 1,
        infants: 1,
      })
    )
    assert.equal(unpricedRes.success, false)
    if (!unpricedRes.success) {
      assert.equal(unpricedRes.code, "UNPRICED_TIER")
    }

    // 1b. W4 T-061 regression: staff receives zeroed wholesale netSharingPkr & commissionPkr, while super_admin sees real margins
    const superEmail = `fdesk.t024.super.${tag}@audit.local`
    const superPass = `SuperPass!${tag}88`
    const superAdmin = await provisionStaffAccountInternal({
      name: `CmdK Super ${tag}`,
      email: superEmail,
      password: superPass,
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(superAdmin.id)
    const superCookie = await signInAndExtractCookie(superEmail, superPass)

    const staffLookupRows = await runAs(cookie, () =>
      searchPostPackagesCommandAction(activeBatchCode)
    )
    const staffCardHit = staffLookupRows.find((r) => r.id === activeOpt.id)
    assert.ok(staffCardHit, "staff must find active batch via Cmd+K search")
    assert.equal(
      staffCardHit.netSharingPkr,
      0,
      "staff must never receive wholesale netSharingPkr in Cmd+K search payload"
    )
    assert.equal(
      staffCardHit.commissionPkr,
      0,
      "staff must never receive commissionPkr margin in Cmd+K search payload"
    )

    const superLookupRows = await runAs(superCookie, () =>
      searchPostPackagesCommandAction(activeBatchCode)
    )
    const superCardHit = superLookupRows.find((r) => r.id === activeOpt.id)
    assert.ok(superCardHit, "super_admin must find active batch via Cmd+K search")
    assert.equal(superCardHit.netSharingPkr, 260000)
    assert.equal(superCardHit.commissionPkr, 20000)

    // 2. Convert 2 adults + 2 children + 1 infant on Quad (PKR 300,000 * 4 beds + PKR 70,000 * 1 infant = 1,270,000)
    const convRes = await runAs(cookie, () =>
      convertCommandLookupToApplicationAction({
        packageItemId: activeOpt.id,
        sourceKind: "group_departure",
        customerName: "Tariq Mehmood",
        customerPhone: "03001234567",
        customerCity: "Lahore",
        selectedRoomType: "quad",
        adults: 2,
        children: 2,
        infants: 1,
      })
    )
    assert.equal(convRes.success, true)
    if (convRes.success) {
      createdAppIds.push(convRes.applicationId)
      assert.equal(convRes.bedAndSeatCount, 4, "Beds/seats = adults (2) + children (2)")
      assert.equal(convRes.totalPassportCount, 5, "Passports/visas = 2 + 2 + 1 infant")
      assert.equal(convRes.grandTotalPkr, 1270000)
      assert.equal(
        "supplierNetCostPkr" in convRes,
        false,
        "conversion response must never leak supplierNetCostPkr to staff"
      )

      const [savedApp] = await db
        .select()
        .from(schema.applications)
        .where(eq(schema.applications.id, convRes.applicationId))
      assert.equal(savedApp.adults, 2)
      assert.equal(savedApp.children, 2)
      assert.equal(savedApp.infants, 1)
      assert.equal(savedApp.bedAndSeatCount, 4)
      assert.equal(savedApp.totalPassportCount, 5)
      assert.equal(savedApp.agreedTotalPkr, 1270000)
    }

    // 3. Block expired departure batch (`departureDate < todayPkt`)
    const [expiredFg] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `ART-EXP-${tag.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `t024-fg-expired-${tag}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: "2024-01-10",
        returnDate: "2024-01-24",
        durationDays: 15,
        totalSeats: 30,
        bookedSeats: 0,
        status: "open",
      })
      .returning()
    createdDepartureIds.push(expiredFg.id)

    const [expiredOpt] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: expiredFg.id,
        slug: `t024-expired-${tag}`,
        optionCode: `OPT-EXP-${tag.toUpperCase()}`,
        title: `T024 Expired Group ${tag}`,
        tier: "4_star",
        supplierId: supplier.id,
        vendorExternalRef: `t024-opt-expired-${tag}`,
        totalMakkahNights: 8,
        totalMadinahNights: 7,
        quadPkr: 300000,
        leadPricePkr: 300000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()
    createdPackageIds.push(expiredOpt.id)

    const expiredAttempt = await runAs(cookie, () =>
      convertCommandLookupToApplicationAction({
        packageItemId: expiredOpt.id,
        sourceKind: "group_departure",
        customerName: "Past Date Caller",
        customerPhone: "03005556677",
        selectedRoomType: "quad",
        adults: 2,
        children: 0,
        infants: 0,
      })
    )
    assert.equal(expiredAttempt.success, false)
    if (!expiredAttempt.success) {
      assert.equal(expiredAttempt.code, "PACKAGE_EXPIRED_OR_CLOSED")
    }

    // 4. Block inactive package (`umrahPackageOptions.isPublished = false`)
    await db
      .update(schema.umrahPackageOptions)
      .set({ isPublished: false })
      .where(eq(schema.umrahPackageOptions.id, activeOpt.id))

    const inactiveAttempt = await runAs(cookie, () =>
      convertCommandLookupToApplicationAction({
        packageItemId: activeOpt.id,
        sourceKind: "group_departure",
        customerName: "Inactive Package Caller",
        customerPhone: "03005556677",
        selectedRoomType: "quad",
        adults: 1,
        children: 0,
        infants: 0,
      })
    )
    assert.equal(inactiveAttempt.success, false)
    if (!inactiveAttempt.success) {
      assert.equal(inactiveAttempt.code, "INACTIVE")
    }
  })
})
