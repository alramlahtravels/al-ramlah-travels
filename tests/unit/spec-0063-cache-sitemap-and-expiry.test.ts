// covers: AC-4, AC-5
import "../setup/hermetic-env"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Database } from "@/db"
import * as schema from "@/db/schema"

const pgDialect = new PgDialect()

const cacheMockState = vi.hoisted(() => ({
  inventoryRevision: 1,
  revisionReadCount: 0,
  suppliersMode: "ok" as "ok" | "throw",
  suppliersDeferred: null as Promise<void> | null,
  onSuppliersDeferredStart: null as (() => void) | null,
  customPackages: null as Array<Record<string, unknown>> | null,
  customDepartures: null as Array<Record<string, unknown>> | null,
  onSyncItemsQuery: null as (() => void) | null,
  deleteCalls: [] as Array<{
    table: unknown
    sql: string
    params: unknown[]
  }>,
  updateCalls: [] as Array<{
    table: unknown
    values: Record<string, unknown>
    sql: string
    params: unknown[]
  }>,
  revalidatePathCalls: [] as Array<{ path: string; type?: string }>,
  revalidateTagCalls: [] as Array<{ tag: string; profile: unknown }>,
  afterCallbacks: [] as Array<() => unknown>,
  indexNowUrls: [] as string[],
  sitemapSyncedUpdatedAt: new Date("2026-12-10T00:00:00.000Z"),
  sitemapMaxGroupPackageUpdatedAt: new Date("2026-12-21T12:00:00.000Z"),
}))

vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T): T => fn,
  revalidatePath: vi.fn((p: string, type?: string) => {
    cacheMockState.revalidatePathCalls.push({ path: p, type })
  }),
  revalidateTag: vi.fn((tag: string, profile?: unknown) => {
    cacheMockState.revalidateTagCalls.push({ tag, profile })
  }),
}))

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>(
    "next/server"
  )
  return {
    ...actual,
    after: vi.fn((cb: () => unknown) => {
      cacheMockState.afterCallbacks.push(cb)
    }),
  }
})

vi.mock("@/lib/seo/indexnow", async () => {
  const actual = await vi.importActual<typeof import("@/lib/seo/indexnow")>(
    "@/lib/seo/indexnow"
  )
  return {
    ...actual,
    notifyIndexNow: vi.fn(async (urls: string[]) => {
      cacheMockState.indexNowUrls.push(...urls)
      return { ok: true, submittedCount: urls.length }
    }),
  }
})

vi.mock("@/lib/seo/corridor-queries", () => ({
  getPopularPublicTicketCorridors: vi.fn(async () => []),
}))

vi.mock("@/lib/seo/guides-catalog", () => ({
  getAllGuideSitemapEntries: vi.fn(() => []),
}))

vi.mock("@/lib/seo/hotel-spokes", () => ({
  getAllIndexableHotelSpokeSitemapEntries: vi.fn(async () => []),
}))

vi.mock("@/lib/seo/umrah-facets", async () => {
  const actual = await vi.importActual<typeof import("@/lib/seo/umrah-facets")>(
    "@/lib/seo/umrah-facets"
  )
  return {
    ...actual,
    getAllIndexableUmrahFacetSitemapEntries: vi.fn(async () => []),
  }
})

vi.mock("@/lib/seo/package-redirects", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/seo/package-redirects")
  >("@/lib/seo/package-redirects")
  return {
    ...actual,
    selectCanonicalIndexablePackages: vi.fn(async () => [
      {
        slug: "synced-pkg-older",
        lastModified: cacheMockState.sitemapSyncedUpdatedAt,
      },
    ]),
  }
})

vi.mock("@/db", () => {
  const makeSelectChain = (table: unknown) => {
    const resolveRows = (): unknown[] => {
      if (table === schema.agencySettings) {
        cacheMockState.revisionReadCount += 1
        return [
          {
            inventoryRevision: cacheMockState.inventoryRevision,
            updatedAt: new Date("2026-12-01T00:00:00.000Z"),
          },
        ]
      }
      if (table === schema.suppliers) {
        if (cacheMockState.suppliersMode === "throw") {
          throw new Error("Simulated transient supplier read failure")
        }
        return [
          {
            id: "sup-1",
            name: "SAER.PK",
            slug: "saer",
            vendorAdapter: "saer_mcp",
            commissionDeductionPkr: 0,
            isActive: true,
          },
        ]
      }
      if (table === schema.vendorSyncItems) {
        cacheMockState.onSyncItemsQuery?.()
        return []
      }
      if (table === schema.groupDepartures) {
        if (cacheMockState.customDepartures) {
          return cacheMockState.customDepartures
        }
        return [
          {
            id: "dep-1",
            packageId: "pkg-1",
            batchCode: "ART-UF-0001",
            departureCityId: "city-lhe",
            departureDate: "2027-02-15",
            returnDate: "2027-02-28",
            totalSeats: 20,
            bookedSeats: 0,
            status: "open",
            quadPriceOverridePkr: null,
            triplePriceOverridePkr: null,
            doublePriceOverridePkr: null,
            sharingPriceOverridePkr: null,
            quintPriceOverridePkr: null,
            outboundFlightNumber: "SV-739",
            returnFlightNumber: "SV-738",
            flightScheduleSummary: "LHE-JED-LHE",
            outboundDepartureTime: "04:00",
            outboundArrivalTime: "08:00",
            returnDepartureTime: "14:00",
            returnArrivalTime: "21:00",
            baggageAllowance: "30 kg",
            mealIncluded: true,
            isDirect: true,
            airlineId: "air-sv",
            vendorExternalRef: "saer:dep-1",
          },
        ]
      }
      if (table === schema.groupPackages) {
        if (cacheMockState.customPackages) {
          return cacheMockState.customPackages
        }
        return [
          {
            id: "pkg-1",
            slug: "lahore-14d-spec0063",
            title: "14 Days Umrah from Lahore",
            tier: "silver",
            packageMode: "with_flight",
            durationDays: 14,
            makkahNights: 7,
            madinahNights: 6,
            airlineId: "air-sv",
            makkahHotelId: null,
            madinahHotelId: null,
            makkahHotelNameSnapshot: "Al Kiswah Towers",
            makkahDistanceMeters: 600,
            makkahStars: 4,
            makkahIsShuttle: false,
            madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
            madinahDistanceMeters: 150,
            madinahStars: 5,
            madinahIsShuttle: false,
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: true,
            quadPricePkr: 280_000,
            triplePricePkr: 300_000,
            doublePricePkr: 330_000,
            sharingPricePkr: 250_000,
            quintPricePkr: 265_000,
            childWithoutBedPricePkr: 140_000,
            infantPricePkr: 60_000,
            isFeatured: false,
            isActive: true,
            isCuratedInStudio: true,
            hasCustomMarkup: false,
            sortOrder: 1,
            supplierId: "sup-1",
            vendorExternalRef: "saer:pkg-1",
            giftedInclusions: [],
            highlights: [],
            multiHotelOptions: [],
            latest: cacheMockState.sitemapMaxGroupPackageUpdatedAt,
            updatedAt: cacheMockState.sitemapMaxGroupPackageUpdatedAt,
          },
        ]
      }
      if (table === schema.departureCities) {
        return [
          {
            id: "city-lhe",
            cityName: "Lahore",
            airportCode: "LHE",
            airportName: "Allama Iqbal International Airport",
            isActive: true,
            sortOrder: 1,
          },
        ]
      }
      if (table === schema.airlines) {
        return [
          {
            id: "air-sv",
            name: "Saudia",
            iataCode: "SV",
            logoUrl: null,
            isDirectAvailable: true,
            isConnectingAvailable: false,
            isActive: true,
            sortOrder: 1,
          },
        ]
      }
      if (
        table === schema.groupTickets ||
        table === schema.hajjPackages ||
        table === schema.visaRates ||
        table === schema.ziyaratPlaces ||
        table === schema.faqs
      ) {
        return [{ latest: new Date("2026-12-01T00:00:00.000Z") }]
      }
      return []
    }

    const chain = {
      where: () => chain,
      orderBy: () => chain,
      groupBy: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      limit: () => chain,
      then: <T1 = unknown[], T2 = never>(
        onfulfilled?: ((v: unknown[]) => T1 | PromiseLike<T1>) | null,
        onrejected?: ((e: unknown) => T2 | PromiseLike<T2>) | null
      ) => {
        if (table === schema.suppliers && cacheMockState.suppliersDeferred) {
          const wait = cacheMockState.suppliersDeferred
          cacheMockState.suppliersDeferred = null
          cacheMockState.onSuppliersDeferredStart?.()
          cacheMockState.onSuppliersDeferredStart = null
          return wait.then(() => resolveRows()).then(onfulfilled, onrejected)
        }
        return Promise.resolve(resolveRows()).then(onfulfilled, onrejected)
      },
    }
    return chain
  }

  return {
    db: {
      select: () => ({
        from: (table: unknown) => makeSelectChain(table),
      }),
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => ({
          where: (cond: SQL) => {
            const compiled = pgDialect.sqlToQuery(cond)
            cacheMockState.updateCalls.push({
              table,
              values,
              sql: compiled.sql,
              params: compiled.params,
            })
            return {
              returning: async () => [],
            }
          },
        }),
      }),
      delete: (table: unknown) => ({
        where: (cond: SQL) => {
          const compiled = pgDialect.sqlToQuery(cond)
          cacheMockState.deleteCalls.push({
            table,
            sql: compiled.sql,
            params: compiled.params,
          })
          return {
            returning: async () => [],
          }
        },
      }),
    },
    activeDbDriver: "node-postgres",
  }
})

import { GET as getUmrahFlightsRoute } from "@/app/api/public/umrah-flights/route"
import sitemap from "@/app/sitemap"
import {
  INVENTORY_REVALIDATED_HUBS,
  revalidateInventorySeoPaths,
} from "@/lib/seo/revalidate-public"
import {
  REVISION_CHECK_TTL_MS,
  getCoalescedInventoryRevision,
  getPublicUmrahMatrixSnapshot,
  invalidateFlightMatrixCache,
} from "@/lib/umrah/flight-matrix-engine"
import {
  runNightlyExpiredInventorySweep,
  runPiiAndMediaRetentionPurge,
} from "@/trigger/schedules.task"

beforeEach(() => {
  invalidateFlightMatrixCache()
  cacheMockState.inventoryRevision = 1
  cacheMockState.revisionReadCount = 0
  cacheMockState.suppliersMode = "ok"
  cacheMockState.suppliersDeferred = null
  cacheMockState.onSuppliersDeferredStart = null
  cacheMockState.customPackages = null
  cacheMockState.customDepartures = null
  cacheMockState.onSyncItemsQuery = null
  cacheMockState.deleteCalls = []
  cacheMockState.revalidatePathCalls = []
  cacheMockState.revalidateTagCalls = []
  cacheMockState.afterCallbacks = []
  cacheMockState.indexNowUrls = []
})

afterEach(() => {
  vi.useRealTimers()
})

describe("Spec 0063 (AC-4 & AC-5): Cross-Lambda Revision Cache, Revalidation, Sitemap & Nightly Expiry Sweep", () => {
  // covers: AC-4
  it("coalesces concurrent inventory_revision reads within 5s, re-queries after 5s, and clears on invalidateFlightMatrixCache", async () => {
    let calls = 0
    let rev = 10
    const reader = async () => {
      calls += 1
      await Promise.resolve()
      return rev
    }

    const nowMs = Date.parse("2026-12-21T10:00:00.000Z")
    const [r1, r2, r3] = await Promise.all([
      getCoalescedInventoryRevision({ nowMs, readRevision: reader }),
      getCoalescedInventoryRevision({ nowMs, readRevision: reader }),
      getCoalescedInventoryRevision({ nowMs, readRevision: reader }),
    ])
    expect([r1, r2, r3]).toEqual([10, 10, 10])
    expect(calls).toBe(1)

    // Still inside 5s window -> cached
    rev = 11
    expect(
      await getCoalescedInventoryRevision({
        nowMs: nowMs + REVISION_CHECK_TTL_MS - 100,
        readRevision: reader,
      })
    ).toBe(10)
    expect(calls).toBe(1)

    // After 5s window -> re-queries
    expect(
      await getCoalescedInventoryRevision({
        nowMs: nowMs + REVISION_CHECK_TTL_MS + 10,
        readRevision: reader,
      })
    ).toBe(11)
    expect(calls).toBe(2)

    // Explicit invalidate clears coalesced state immediately
    rev = 12
    invalidateFlightMatrixCache()
    expect(
      await getCoalescedInventoryRevision({
        nowMs: nowMs + REVISION_CHECK_TTL_MS + 20,
        readRevision: reader,
      })
    ).toBe(12)
    expect(calls).toBe(3)

    // Cold-start transient failure uses short 500ms backoff instead of caching fallback 1 for 5s
    invalidateFlightMatrixCache()
    let backoffCalls = 0
    const coldNowMs = Date.parse("2026-12-21T10:05:00.000Z")
    expect(
      await getCoalescedInventoryRevision({
        nowMs: coldNowMs,
        readRevision: async () => {
          backoffCalls += 1
          throw new Error("Transient DB spike")
        },
      })
    ).toBe(1)
    expect(backoffCalls).toBe(1)

    // Within 500ms backoff window -> avoids hammering DB
    expect(
      await getCoalescedInventoryRevision({
        nowMs: coldNowMs + 200,
        readRevision: async () => {
          backoffCalls += 1
          return 7
        },
      })
    ).toBe(1)
    expect(backoffCalls).toBe(1)

    // After 500ms backoff -> recovers immediately without waiting 5s
    expect(
      await getCoalescedInventoryRevision({
        nowMs: coldNowMs + 500,
        readRevision: async () => {
          backoffCalls += 1
          return 7
        },
      })
    ).toBe(7)
    expect(backoffCalls).toBe(2)
  })

  // covers: AC-4
  it("prevents a late-resolving older-revision in-flight build from overwriting revision 2 in warm cache", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-21T10:00:00.000Z"))

    let releaseBuildA!: () => void
    const deferredA = new Promise<void>((resolve) => {
      releaseBuildA = resolve
    })
    let markBuildAStarted!: () => void
    const buildAStarted = new Promise<void>((resolve) => {
      markBuildAStarted = resolve
    })
    cacheMockState.inventoryRevision = 1
    cacheMockState.suppliersDeferred = deferredA
    cacheMockState.onSuppliersDeferredStart = markBuildAStarted
    const buildAPromise = getPublicUmrahMatrixSnapshot()

    // Wait until build A has captured revision 1 and entered buildFlightMatrixIndex(1)
    await buildAStarted

    // While build A (rev 1) is still in-flight, advance past 5s window and bump revision to 2
    cacheMockState.inventoryRevision = 2
    cacheMockState.customDepartures = [
      {
        id: "dep-r2-1",
        packageId: "pkg-1",
        batchCode: "ART-UF-0011",
        departureCityId: "city-lhe",
        departureDate: "2027-02-15",
        returnDate: "2027-02-28",
        totalSeats: 20,
        bookedSeats: 0,
        status: "open",
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        sharingPriceOverridePkr: null,
        quintPriceOverridePkr: null,
        outboundFlightNumber: "SV-739",
        returnFlightNumber: "SV-738",
        flightScheduleSummary: "LHE-JED-LHE",
        outboundDepartureTime: "04:00",
        outboundArrivalTime: "08:00",
        returnDepartureTime: "14:00",
        returnArrivalTime: "21:00",
        baggageAllowance: "30 kg",
        mealIncluded: true,
        isDirect: true,
        airlineId: "air-sv",
        vendorExternalRef: "saer:dep-r2-1",
      },
      {
        id: "dep-r2-2",
        packageId: "pkg-1",
        batchCode: "ART-UF-0012",
        departureCityId: "city-lhe",
        departureDate: "2027-03-10",
        returnDate: "2027-03-23",
        totalSeats: 20,
        bookedSeats: 0,
        status: "open",
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        sharingPriceOverridePkr: null,
        quintPriceOverridePkr: null,
        outboundFlightNumber: "SV-741",
        returnFlightNumber: "SV-740",
        flightScheduleSummary: "LHE-JED-LHE",
        outboundDepartureTime: "05:00",
        outboundArrivalTime: "09:00",
        returnDepartureTime: "15:00",
        returnArrivalTime: "22:00",
        baggageAllowance: "30 kg",
        mealIncluded: true,
        isDirect: true,
        airlineId: "air-sv",
        vendorExternalRef: "saer:dep-r2-2",
      },
    ]
    vi.advanceTimersByTime(6_000)

    const snapB = await getPublicUmrahMatrixSnapshot()
    expect(snapB.isSlimFallback).toBe(false)
    expect(snapB.totalFlights).toBe(2)

    // Switch departure data back to 1 flight so late build A carries distinct rev 1 output
    cacheMockState.customDepartures = null
    releaseBuildA()
    const snapA = await buildAPromise
    expect(snapA.totalFlights).toBe(1)

    // Warm cache MUST still serve revision 2 (build B), NOT overwritten by late build A
    const afterRaceSnap = await getPublicUmrahMatrixSnapshot()
    expect(afterRaceSnap.isSlimFallback).toBe(false)
    expect(afterRaceSnap.totalFlights).toBe(2)
    expect(afterRaceSnap.generatedAtIso).toBe(snapB.generatedAtIso)
  })

  // covers: AC-4
  it("does not cache budgetExceeded (isSlimFallback=true) results in the warm matrix cache", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-21T10:00:00.000Z"))

    // 151 packages => 2 chunks (150, 1); advancing 13s during first chunk trips SYNC_ENRICH_BUDGET_MS (12s)
    cacheMockState.customPackages = Array.from({ length: 151 }, (_, idx) => ({
      id: `pkg-budget-${idx + 1}`,
      slug: `lahore-14d-budget-${idx + 1}`,
      title: `14 Days Umrah Budget Test ${idx + 1}`,
      tier: "silver",
      packageMode: "with_flight",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 6,
      airlineId: "air-sv",
      makkahHotelId: null,
      madinahHotelId: null,
      makkahHotelNameSnapshot: "Al Kiswah Towers",
      makkahDistanceMeters: 600,
      makkahStars: 4,
      makkahIsShuttle: false,
      madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
      madinahDistanceMeters: 150,
      madinahStars: 5,
      madinahIsShuttle: false,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      quadPricePkr: 280_000,
      triplePricePkr: 300_000,
      doublePricePkr: 330_000,
      sharingPricePkr: 250_000,
      quintPricePkr: 265_000,
      childWithoutBedPricePkr: 140_000,
      infantPricePkr: 60_000,
      isFeatured: false,
      isActive: true,
      isCuratedInStudio: true,
      hasCustomMarkup: false,
      sortOrder: idx + 1,
      supplierId: "sup-1",
      vendorExternalRef: `saer:pkg-budget-${idx + 1}`,
      giftedInclusions: [],
      highlights: [],
      multiHotelOptions: [],
      latest: cacheMockState.sitemapMaxGroupPackageUpdatedAt,
      updatedAt: cacheMockState.sitemapMaxGroupPackageUpdatedAt,
    }))
    cacheMockState.customDepartures = Array.from({ length: 151 }, (_, idx) => ({
      id: `dep-budget-${idx + 1}`,
      packageId: `pkg-budget-${idx + 1}`,
      batchCode: `ART-UF-${String(idx + 100).padStart(4, "0")}`,
      departureCityId: "city-lhe",
      departureDate: "2027-02-15",
      returnDate: "2027-02-28",
      totalSeats: 20,
      bookedSeats: 0,
      status: "open",
      quadPriceOverridePkr: null,
      triplePriceOverridePkr: null,
      doublePriceOverridePkr: null,
      sharingPriceOverridePkr: null,
      quintPriceOverridePkr: null,
      outboundFlightNumber: `SV-${700 + idx}`,
      returnFlightNumber: `SV-${800 + idx}`,
      flightScheduleSummary: "LHE-JED-LHE",
      outboundDepartureTime: "04:00",
      outboundArrivalTime: "08:00",
      returnDepartureTime: "14:00",
      returnArrivalTime: "21:00",
      baggageAllowance: "30 kg",
      mealIncluded: true,
      isDirect: true,
      airlineId: "air-sv",
      vendorExternalRef: `saer:dep-budget-${idx + 1}`,
    }))

    let triggeredBudgetSpike = false
    cacheMockState.onSyncItemsQuery = () => {
      if (!triggeredBudgetSpike) {
        triggeredBudgetSpike = true
        vi.advanceTimersByTime(13_000)
      }
    }

    const budgetSnap = await getPublicUmrahMatrixSnapshot()
    expect(triggeredBudgetSpike).toBe(true)
    expect(budgetSnap.isSlimFallback).toBe(true)

    // Without invalidating cache or advancing past TTL, next call must rebuild and recover cleanly
    cacheMockState.customPackages = null
    cacheMockState.customDepartures = null
    cacheMockState.onSyncItemsQuery = null
    const recoveredSnap = await getPublicUmrahMatrixSnapshot()
    expect(recoveredSnap.isSlimFallback).toBe(false)
    expect(recoveredSnap.totalFlights).toBe(1)
  })

  // covers: AC-4
  it("rebuilds warm matrix cache on inventory_revision bump after 5s and never caches isSlimFallback=true", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-21T10:00:00.000Z"))

    // 1. Initial healthy build at revision 1
    const snap1 = await getPublicUmrahMatrixSnapshot()
    expect(snap1.isSlimFallback).toBe(false)
    expect(snap1.totalFlights).toBe(1)
    const firstGen = snap1.generatedAtIso

    // 2. Bump inventory_revision to 2 and advance past 5s window (well before 15m TTL)
    cacheMockState.inventoryRevision = 2
    vi.advanceTimersByTime(6_000)
    const snap2 = await getPublicUmrahMatrixSnapshot()
    expect(snap2.isSlimFallback).toBe(false)
    expect(snap2.generatedAtIso).not.toBe(firstGen)

    // 3. Force slim fallback; next healthy call recovers immediately (never cached!)
    invalidateFlightMatrixCache()
    cacheMockState.suppliersMode = "throw"
    const slimSnap = await getPublicUmrahMatrixSnapshot()
    expect(slimSnap.isSlimFallback).toBe(true)

    cacheMockState.suppliersMode = "ok"
    const recoveredSnap = await getPublicUmrahMatrixSnapshot()
    expect(recoveredSnap.isSlimFallback).toBe(false)
    expect(recoveredSnap.totalFlights).toBe(1)
  })

  // covers: AC-4
  it("sets Cache-Control s-maxage=30, stale-while-revalidate=60 on GET /api/public/umrah-flights", async () => {
    const res = await getUmrahFlightsRoute(
      new NextRequest("http://localhost:3000/api/public/umrah-flights")
    )
    expect(res.status).toBe(200)
    const cacheControl = res.headers.get("Cache-Control") ?? ""
    expect(cacheControl).toContain("s-maxage=30")
    expect(cacheControl).toContain("stale-while-revalidate=60")
  })

  // covers: AC-4
  it("revalidates and notifies IndexNow for national duration hubs /umrah-packages/{7,10,15,21}-days", async () => {
    const durationHubs = [
      "/umrah-packages/7-days",
      "/umrah-packages/10-days",
      "/umrah-packages/15-days",
      "/umrah-packages/21-days",
    ]
    for (const hub of durationHubs) {
      expect(INVENTORY_REVALIDATED_HUBS).toContain(hub)
    }

    revalidateInventorySeoPaths({ packagesMutated: true })
    const revalidatedPaths = cacheMockState.revalidatePathCalls.map(
      (c) => c.path
    )
    for (const hub of durationHubs) {
      expect(revalidatedPaths).toContain(hub)
    }

    for (const cb of cacheMockState.afterCallbacks) {
      await cb()
    }
    for (const hub of durationHubs) {
      expect(
        cacheMockState.indexNowUrls.some((url) => url.endsWith(hub))
      ).toBe(true)
    }
  })

  // covers: AC-4
  it("computes sitemap umrahUpdatedAt across both synced and curated active group_packages", async () => {
    const entries = await sitemap()
    const umrahHub = entries.find(
      (e) => e.url === "https://alramlahtravels.com/umrah-packages"
    )
    expect(umrahHub).toBeDefined()
    expect(new Date(umrahHub!.lastModified!).toISOString()).toBe(
      cacheMockState.sitemapMaxGroupPackageUpdatedAt.toISOString()
    )
  })

  // covers: AC-5
  it("compiles vendor_sync_items 30-day retention SQL (nulls removed_upstream payloadJson, deletes unlinked quarantined, preserves staged/dismissed/published)", async () => {
    const now = new Date("2026-12-21T10:00:00.000Z")
    cacheMockState.updateCalls.length = 0
    cacheMockState.deleteCalls.length = 0
    await runPiiAndMediaRetentionPurge({
      scopedOnly: false,
      now,
    })

    // Spec 0068 AC-4: 30d removed_upstream rows keep tombstones with payloadJson nulled
    const syncPayloadNullUpdate = cacheMockState.updateCalls.find(
      (c) => c.table === schema.vendorSyncItems
    )
    expect(syncPayloadNullUpdate).toBeDefined()
    expect(syncPayloadNullUpdate?.values.payloadJson).toBeNull()
    expect(syncPayloadNullUpdate?.params).toContain("removed_upstream")

    // Spec 0068 AC-4: only unlinked 30d quarantined rows are deleted (never staged, dismissed, or published)
    const syncDelete = cacheMockState.deleteCalls.find(
      (c) => c.table === schema.vendorSyncItems
    )
    expect(syncDelete).toBeDefined()
    const sqlLower = syncDelete!.sql.toLowerCase()
    const params = syncDelete!.params

    const cutoffMatch = /"last_synced_at"\s*<\s*\$(\d+)/i.exec(syncDelete!.sql)
    expect(cutoffMatch).not.toBeNull()
    const cutoffParam = params[Number(cutoffMatch![1]) - 1]
    const cutoffMs =
      cutoffParam instanceof Date
        ? cutoffParam.getTime()
        : Date.parse(String(cutoffParam))
    expect(cutoffMs).toBe(now.getTime() - 30 * 86_400_000)

    expect(params).toContain("quarantined")
    expect(params).not.toContain("staged")
    expect(params).not.toContain("dismissed")
    expect(params).not.toContain("published")

    // Unlinked null guards present
    expect(sqlLower).toContain('"published_package_id" is null')
    expect(sqlLower).toContain('"published_departure_id" is null')
    expect(sqlLower).toContain('"published_ticket_id" is null')
  })

  // covers: AC-5
  it("closes past-dated departures & active tickets and bumps inventory_revision only when rows close", async () => {
    const makeSweepMockDb = (params: {
      closedDepartureIds: string[]
      closedTicketIds: string[]
    }) => {
      const updates: Array<{
        table: unknown
        set: Record<string, unknown>
        whereSql: string
        whereParams: unknown[]
      }> = []
      let bumped = 0

      const mockDb = {
        transaction: async <T,>(
          cb: (tx: unknown) => Promise<T>
        ): Promise<T> => {
          const tx = {
            update: (table: unknown) => ({
              set: (values: Record<string, unknown>) => ({
                where: (cond: SQL) => {
                  const compiled = pgDialect.sqlToQuery(cond)
                  updates.push({
                    table,
                    set: values,
                    whereSql: compiled.sql,
                    whereParams: compiled.params,
                  })
                  if (table === schema.agencySettings) {
                    bumped += 1
                  }
                  return {
                    returning: async () => {
                      if (table === schema.groupDepartures) {
                        return params.closedDepartureIds.map((id) => ({ id }))
                      }
                      if (table === schema.groupTickets) {
                        return params.closedTicketIds.map((id) => ({ id }))
                      }
                      if (table === schema.agencySettings) {
                        return [{ inventoryRevision: 42 }]
                      }
                      return []
                    },
                  }
                },
              }),
            }),
          }
          return cb(tx)
        },
      } as unknown as Database

      return { mockDb, updates, getBumped: () => bumped }
    }

    // Case 1: Rows closed -> marks expired, sets ticket isActive=false, bumps inventory_revision
    const sweep1 = makeSweepMockDb({
      closedDepartureIds: ["dep-old-1"],
      closedTicketIds: ["tkt-old-1", "tkt-old-2"],
    })
    const res1 = await runNightlyExpiredInventorySweep(
      sweep1.mockDb,
      new Date("2026-12-21T22:30:00.000Z") // 2026-12-22 03:30 PKT
    )
    expect(res1).toEqual({
      todayPkt: "2026-12-22",
      closedDepartures: 1,
      closedTickets: 2,
      deactivatedPackages: 0,
      expiredCatalogRates: 0,
      bumpedRevision: 42,
    })
    expect(sweep1.getBumped()).toBe(1)

    const depUpdate = sweep1.updates.find(
      (u) => u.table === schema.groupDepartures
    )
    expect(depUpdate?.set).toMatchObject({
      status: "closed",
      closedReason: "expired",
    })
    const depDateMatch = /"departure_date"\s*<\s*\$(\d+)/i.exec(
      depUpdate!.whereSql
    )
    expect(depDateMatch).not.toBeNull()
    expect(depUpdate!.whereParams[Number(depDateMatch![1]) - 1]).toBe(
      "2026-12-22"
    )
    const depStatusMatch =
      /"status"\s+in\s*\(\$(\d+),\s*\$(\d+),\s*\$(\d+)\)/i.exec(
        depUpdate!.whereSql
      )
    expect(depStatusMatch).not.toBeNull()
    expect([
      depUpdate!.whereParams[Number(depStatusMatch![1]) - 1],
      depUpdate!.whereParams[Number(depStatusMatch![2]) - 1],
      depUpdate!.whereParams[Number(depStatusMatch![3]) - 1],
    ]).toEqual(["open", "filling_fast", "sold_out"])

    const tktUpdate = sweep1.updates.find(
      (u) => u.table === schema.groupTickets
    )
    expect(tktUpdate?.set).toMatchObject({
      status: "closed",
      isActive: false,
      closedReason: "expired",
    })
    const tktDateMatch = /"outbound_date"\s*<\s*\$(\d+)/i.exec(
      tktUpdate!.whereSql
    )
    expect(tktDateMatch).not.toBeNull()
    expect(tktUpdate!.whereParams[Number(tktDateMatch![1]) - 1]).toBe(
      "2026-12-22"
    )
    const tktActiveMatch = /"is_active"\s*=\s*\$(\d+)/i.exec(
      tktUpdate!.whereSql
    )
    expect(tktActiveMatch).not.toBeNull()
    expect(tktUpdate!.whereParams[Number(tktActiveMatch![1]) - 1]).toBe(true)

    // Case 2: 0 rows closed -> skips revision bump
    const sweep2 = makeSweepMockDb({
      closedDepartureIds: [],
      closedTicketIds: [],
    })
    const res2 = await runNightlyExpiredInventorySweep(
      sweep2.mockDb,
      new Date("2026-12-21T22:30:00.000Z")
    )
    expect(res2).toEqual({
      todayPkt: "2026-12-22",
      closedDepartures: 0,
      closedTickets: 0,
      deactivatedPackages: 0,
      expiredCatalogRates: 0,
      bumpedRevision: null,
    })
    expect(sweep2.getBumped()).toBe(0)
  })
})
