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
import { searchPostPackagesCommandAction } from "../../../app/actions/command-lookup"
import {
  deleteGroupPackage,
  upsertGroupDeparture,
} from "../../../app/actions/groups"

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
    "x-forwarded-for": "203.0.113.78",
  })
  const sealedHeaders = HeadersAdapter.seal(rawHeaders)
  const reqCookies = new RequestCookies(rawHeaders)
  const sealedCookies = RequestCookiesAdapter.seal(reqCookies)
  const mutableCookies = MutableRequestCookiesAdapter.wrap(reqCookies, () => {})

  const workStore: WorkStore = {
    page: "/admin/(dashboard)/catalog/page",
    route: "/admin/catalog",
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
    url: { pathname: "/admin/catalog", search: "" },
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

describe("F-DESK T-061 (Spec 0032): SQL-Pushed Cmd+K Search (>15 Rows + Wildcard Escape), Drizzle 23503 FK Soft-Deactivation & Seat Cap Guard", () => {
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

  it("finds older packages beyond limit(15) via SQL ILIKE, unwraps DrizzleQueryError.cause 23503 for soft-deactivation, and blocks totalSeats < bookedSeats", async () => {
    const email = `fdesk.t061.${tag}@audit.local`
    const pass = `GroupsFk!${tag}22`
    const admin = await provisionStaffAccountInternal({
      name: `Groups Admin ${tag}`,
      email,
      password: pass,
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(admin.id)
    const cookie = await signInAndExtractCookie(email, pass)

    // 1. Insert 1 oldest target package/departure + 20 newer departures so an unindexed `.limit(15)` JS scan would miss row #0!
    const [supplier] = await db
      .insert(schema.suppliers)
      .values({
        name: `T061 Bulk Supplier ${tag}`,
        slug: `t061-sup-${tag}`,
        codePrefix: `B61${tag.slice(0, 2).toUpperCase()}`,
        isActive: true,
      })
      .returning()
    createdSupplierIds.push(supplier.id)

    const [city] = await db
      .insert(schema.departureCities)
      .values({
        cityName: `Multan ${tag}`,
        airportCode: `M${tag.slice(0, 2).toUpperCase()}`,
        airportName: `Multan Intl ${tag}`,
        isActive: true,
      })
      .returning()
    createdCityIds.push(city.id)

    const deepNeedlePostCode = `ART-DEEP-${tag.toUpperCase()}-000`
    const baseOldTime = new Date("2025-01-01T00:00:00Z")

    const insertedFgs = await db
      .insert(schema.umrahFlightGroups)
      .values(
        Array.from({ length: 21 }, (_, idx) => ({
          batchCode:
            idx === 0
              ? deepNeedlePostCode
              : `ART-FILL-${tag.toUpperCase()}-${String(idx).padStart(3, "0")}`,
          supplierId: supplier.id,
          vendorExternalRef: `t061-fg-${tag}-${idx}`,
          packageMode: "with_flight" as const,
          departureCityId: city.id,
          departureDate: idx === 0 ? "2027-05-01" : "2027-06-01",
          returnDate: idx === 0 ? "2027-05-15" : "2027-06-15",
          durationDays: 14,
          totalSeats: 30,
          bookedSeats: 0,
          status: "open" as const,
          createdAt: new Date(baseOldTime.getTime() + idx * 1000),
        }))
      )
      .returning()
    createdDepartureIds.push(...insertedFgs.map((d) => d.id))

    const batchOptions = await db
      .insert(schema.umrahPackageOptions)
      .values(
        insertedFgs.map((fg, idx) => {
          const isDeepTarget = idx === 0
          return {
            flightGroupId: fg.id,
            title: isDeepTarget
              ? `T061 DeepNeedle_100%_Special_${tag}`
              : `T061 Lookup ${tag} #${idx}`,
            slug: `t061-lookup-${tag}-${idx}`,
            optionCode: `OPT-61-${tag.toUpperCase()}-${String(idx).padStart(2, "0")}`,
            supplierId: supplier.id,
            vendorExternalRef: `t061-opt-${tag}-${idx}`,
            tier: "4_star" as const,
            totalMakkahNights: 7,
            totalMadinahNights: 7,
            sharingPkr: 280000,
            quintPkr: 288000,
            quadPkr: 295000,
            triplePkr: 310000,
            doublePkr: 330000,
            netSharingPkr: 260000,
            infantPkr: 65000,
            leadPricePkr: 280000,
            isLeadOption: true,
            isPublished: true,
          }
        })
      )
      .returning()
    createdPackageIds.push(...batchOptions.map((p) => p.id))

    // Search for the oldest batch (#0 behind 20 newer rows!) by exact batchCode
    const foundByCode = await runAs(cookie, () =>
      searchPostPackagesCommandAction(deepNeedlePostCode)
    )
    assert.ok(
      foundByCode.some((r) => r.postCode === deepNeedlePostCode),
      "SQL-pushed search must locate batchCode even when >15 newer rows exist"
    )
    assert.equal(foundByCode[0]!.postCode, deepNeedlePostCode)

    // Verify `%` and `_` in user query are escaped (must NOT match Filler rows that lack literal `100%_Special`)
    const wildcardSearch = await runAs(cookie, () =>
      searchPostPackagesCommandAction(`100%_Special_${tag}`)
    )
    assert.equal(wildcardSearch.length, 1)
    assert.equal(wildcardSearch[0]!.postCode, deepNeedlePostCode)

    // 2. DrizzleQueryError.cause (`23503`) FK violation on `deleteGroupPackage` -> clean soft-deactivation + close flight group
    const [groupFg] = await db
      .insert(schema.umrahFlightGroups)
      .values({
        batchCode: `B61-${tag.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `t061-fg-booked-${tag}`,
        packageMode: "with_flight",
        departureCityId: city.id,
        departureDate: "2027-05-10",
        returnDate: "2027-05-24",
        durationDays: 14,
        totalSeats: 20,
        bookedSeats: 8,
        status: "open",
      })
      .returning()
    createdDepartureIds.push(groupFg.id)

    const [groupOpt] = await db
      .insert(schema.umrahPackageOptions)
      .values({
        flightGroupId: groupFg.id,
        title: `T061 Booked Package ${tag}`,
        slug: `t061-booked-${tag}`,
        optionCode: `OPT-B61-${tag.toUpperCase()}`,
        supplierId: supplier.id,
        vendorExternalRef: `t061-opt-booked-${tag}`,
        tier: "5_star",
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        quadPkr: 310000,
        triplePkr: 330000,
        doublePkr: 360000,
        sharingPkr: 290000,
        infantPkr: 65000,
        leadPricePkr: 290000,
        isLeadOption: true,
        isPublished: true,
      })
      .returning()
    createdPackageIds.push(groupOpt.id)

    // Create a referencing application so `applications.package_option_id` RESTRICT FK triggers 23503 on delete
    const [fkApp] = await db
      .insert(schema.applications)
      .values({
        referenceNumber: `ART-T061-${tag.toUpperCase()}`,
        source: "group_booking",
        presetMode: "group_package",
        customerName: "FK Restrict Pilgrim",
        customerPhone: "+923001112233",
        customerWhatsapp: "+923001112233",
        customerCity: "Multan",
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        flightGroupId: groupFg.id,
        packageOptionId: groupOpt.id,
        selectedRoomType: "quad",
      })
      .returning({ id: schema.applications.id })
    createdAppIds.push(fkApp.id)

    // 3. `upsertGroupDeparture` must reject reducing `totalSeats` below live `bookedSeats` (8) AND preserve live `bookedSeats` on valid update
    const shrinkBelowBooked = await runAs(cookie, () =>
      upsertGroupDeparture({
        id: groupFg.id,
        packageId: groupOpt.id,
        batchCode: groupFg.batchCode,
        departureCityId: city.id,
        departureDate: "2027-05-10",
        returnDate: "2027-05-24",
        totalSeats: 6,
        bookedSeats: 0, // Stale form passing 0 must NOT bypass live booked_seats = 8!
        status: "open",
      })
    )
    assert.equal(shrinkBelowBooked.success, false)
    if (!shrinkBelowBooked.success) {
      assert.equal(shrinkBelowBooked.code, "TOTAL_BELOW_BOOKED")
    }

    const validCapUpdate = await runAs(cookie, () =>
      upsertGroupDeparture({
        id: groupFg.id,
        packageId: groupOpt.id,
        batchCode: groupFg.batchCode,
        departureCityId: city.id,
        departureDate: "2027-05-10",
        returnDate: "2027-05-24",
        totalSeats: 10,
        bookedSeats: 0, // Stale form passing 0 must preserve live bookedSeats = 8 -> filling_fast (80%)
        status: "open",
      })
    )
    assert.equal(validCapUpdate.success, true)

    const [refreshedDep] = await db
      .select()
      .from(schema.umrahFlightGroups)
      .where(eq(schema.umrahFlightGroups.id, groupFg.id))
    assert.equal(refreshedDep.bookedSeats, 8, "Live bookedSeats must never be clobbered by stale form payload")
    assert.equal(refreshedDep.status, "filling_fast")

    // Trigger 23503 FK constraint (`applications.package_option_id` has `onDelete: "restrict"`) via `deleteGroupPackage`
    const delRes = await runAs(cookie, () => deleteGroupPackage(groupOpt.id))
    assert.equal(delRes.softDeleted, true, "FK 23503 wrapped in DrizzleQueryError.cause must soft-deactivate cleanly")

    const [deactivatedPkg] = await db
      .select()
      .from(schema.umrahPackageOptions)
      .where(eq(schema.umrahPackageOptions.id, groupOpt.id))
    assert.equal(deactivatedPkg.isPublished, false)

    const [closedDep] = await db
      .select()
      .from(schema.umrahFlightGroups)
      .where(eq(schema.umrahFlightGroups.id, groupFg.id))
    assert.equal(closedDep.status, "closed", "Open/filling_fast child departures must close when parent package soft-deactivates")
  })
})
