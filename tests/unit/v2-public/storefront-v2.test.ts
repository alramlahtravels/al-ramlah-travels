import { beforeEach, describe, expect, it, vi } from "vitest"
import type { DbOrTx } from "@/db"
import {
  assertZeroWholesaleLeakInPublicDto,
  buildFamilyCompareMatrix,
  clampFamilyComparePax,
  computeFamilyCompareTotal,
  DEFAULT_COMPARE_PAX,
  MAX_COMPARE_FINALISTS,
  MIN_COMPARE_FINALISTS,
  type PublicCompareCandidate,
} from "@/lib/public/family-compare"
import {
  resolvePublicSharedQuoteByToken,
  resolvePublicV2PackageOrExpiredRecovery,
} from "@/lib/public/v2-storefront-queries"

// ==========================================
// HOISTED MOCKS FOR SERVER ACTIONS (`public-quote-portal.ts`)
// ==========================================

const mocks = vi.hoisted(() => ({
  selectResults: [] as unknown[][],
  txUpdates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
  txInserts: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
  enforceRateLimit: vi.fn(),
  headersGet: vi.fn(),
}))

function makeSelectChain(rows: unknown[]) {
  const chain = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(async () => rows),
    then: (
      onFulfilled?: (value: unknown[]) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(rows).then(onFulfilled, onRejected),
  }
  return chain
}

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => makeSelectChain(mocks.selectResults.shift() ?? [])),
    update: vi.fn((table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          mocks.txUpdates.push({ table, values })
          return []
        },
      }),
    })),
  },
  withTransaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            mocks.txUpdates.push({ table, values })
            return []
          },
        }),
      }),
      insert: (table: unknown) => ({
        values: async (values: Record<string, unknown>) => {
          mocks.txInserts.push({ table, values })
          return []
        },
      }),
    }
    return fn(tx)
  }),
}))

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: mocks.enforceRateLimit,
  extractClientIp: vi.fn(() => "203.0.113.42"),
  hashIp: vi.fn(() => "hashed-ip-203"),
}))

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({
    get: mocks.headersGet,
  })),
}))

import {
  requestPublicQuoteRevisionAction,
  selectPublicQuoteOptionAction,
} from "@/app/actions/public-quote-portal"

// ==========================================
// TEST FIXTURES
// ==========================================

const FIXED_NOW_MS = Date.parse("2026-12-30T10:00:00.000Z")
const VALID_TOKEN = "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6"
const QUOTE_ID = "11111111-1111-4111-8111-111111111111"
const OPTION_A_ID = "22222222-2222-4222-8222-222222222222"
const OPTION_B_ID = "33333333-3333-4333-8333-333333333333"
const FOREIGN_OPTION_ID = "44444444-4444-4444-8444-444444444444"

function makeCandidate(
  overrides: Partial<PublicCompareCandidate> = {}
): PublicCompareCandidate {
  return {
    id: "pkg-1",
    slug: "umrah-lahore-14-nights-economy",
    code: "ART-101",
    title: "14 Nights Economy Umrah",
    tier: "economy",
    packageMode: "with_flight",
    durationDays: 15,
    airlineName: "Saudia",
    airlineIata: "SV",
    gatewayCode: "LHE",
    gatewayCityName: "Lahore",
    arrivalAirportCode: "JED",
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    departureDate: "2027-01-20",
    returnDate: "2027-02-04",
    baggageLabel: "2x23kg",
    seatsRemaining: 12,
    makkahHotel: {
      name: "Voco Makkah",
      stars: 5,
      distanceMeters: 1200,
      isShuttle: true,
      nights: 7,
      orSimilar: false,
    },
    madinahHotel: {
      name: "Dallah Taibah",
      stars: 4,
      distanceMeters: 250,
      isShuttle: false,
      nights: 7,
      orSimilar: false,
    },
    stayLegs: [
      {
        legOrder: 1,
        city: "makkah",
        hotelName: "Voco Makkah",
        nights: 7,
        distanceMeters: 1200,
        isShuttle: true,
        stars: 5,
      },
      {
        legOrder: 2,
        city: "madinah",
        hotelName: "Dallah Taibah",
        nights: 7,
        distanceMeters: 250,
        isShuttle: false,
        stars: 4,
      },
    ],
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    giftedInclusions: [],
    hotelMealPlan: "room_only",
    sharingPkr: 240_000,
    quintPkr: null,
    quadPkr: 260_000,
    triplePkr: 280_000,
    doublePkr: 310_000,
    cwbPkr: 195_000,
    infantPkr: 55_000,
    leadPricePkr: 240_000,
    promoDiscountPkr: null,
    promoEndsAtIso: null,
    ...overrides,
  }
}

function makeFakeDb(
  selectQueue: unknown[][],
  onUpdate?: (values: Record<string, unknown>) => void
): DbOrTx {
  const queue = [...selectQueue]
  const fake = {
    select: () => makeSelectChain(queue.shift() ?? []),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          onUpdate?.(values)
          return []
        },
      }),
    }),
  }
  return fake as unknown as DbOrTx
}

function makeV2JoinedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    slug: "lahore-sv-jan-20",
    optionCode: "UPK-778",
    title: "Lahore Direct SV Umrah",
    tier: "economy",
    totalMakkahNights: 7,
    totalMadinahNights: 7,
    hotelMealPlan: "room_only",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    giftedInclusions: [],
    sharingPkr: 240_000,
    quintPkr: null,
    quadPkr: 260_000,
    triplePkr: 280_000,
    doublePkr: 310_000,
    cwbPkr: 195_000,
    infantPkr: 55_000,
    leadPricePkr: 240_000,
    promoDiscountPkr: null,
    promoEndsAt: null,
    isPublished: true,
    visibilityMode: "live",
    archivedAt: null,
    fgId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    batchCode: "UPK-BATCH-1",
    packageMode: "with_flight" as const,
    airlineId: "airline-sv",
    airlineNameSnapshot: "Saudia",
    departureCityId: "city-lhe",
    arrivalAirportCode: "JED",
    departureDate: "2027-01-20",
    returnDate: "2027-02-04",
    durationDays: 15,
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    baggageLabel: "2x23kg",
    totalSeats: 40,
    bookedSeats: 10,
    localUnconfirmedHolds: 2,
    fgStatus: "open",
    fgVisibilityMode: "live",
    fgArchivedAt: null,
    airlineName: "Saudia",
    airlineIata: "SV",
    gatewayCode: "LHE",
    gatewayCityName: "Lahore",
    ...overrides,
  }
}

beforeEach(() => {
  mocks.selectResults = []
  mocks.txUpdates = []
  mocks.txInserts = []
  mocks.enforceRateLimit.mockReset()
  mocks.enforceRateLimit.mockResolvedValue({
    allowed: true,
    limit: 20,
    remaining: 19,
    retryAfterSec: 0,
    resetAt: new Date(FIXED_NOW_MS + 300_000),
  })
  mocks.headersGet.mockReset()
})

// ==========================================
// AC-1: FAMILY COMPARE ENGINE (`D-16`, `RT-13`, `SAER-WIN-03`, `D-20`)
// ==========================================

describe("family-compare engine (covers: AC-1)", () => {
  it("exports expected finalist constants and clamps pax safely (infants <= adults)", () => {
    expect(MIN_COMPARE_FINALISTS).toBe(2)
    expect(MAX_COMPARE_FINALISTS).toBe(3)
    expect(DEFAULT_COMPARE_PAX.adults).toBe(2)

    expect(
      clampFamilyComparePax({
        adults: 2,
        childrenWithBed: 15,
        childrenWithoutBed: -3,
        infants: 5,
      })
    ).toEqual({
      adults: 2,
      childrenWithBed: 10,
      childrenWithoutBed: 0,
      infants: 2,
    })

    expect(clampFamilyComparePax({ adults: 0, infants: 2 })).toEqual({
      adults: 1,
      childrenWithBed: 0,
      childrenWithoutBed: 0,
      infants: 1,
    })
  })

  it("computes 2 Adults + 2 Children as 1 Quad room without stranger sharing", () => {
    const candidate = makeCandidate()
    const res = computeFamilyCompareTotal(
      candidate,
      { adults: 2, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      FIXED_NOW_MS
    )

    expect(res.isOnRequest).toBe(false)
    expect(res.totalFamilyPkr).toBe(4 * 260_000)
    expect(res.perBedEquivalentPkr).toBe(260_000)
    expect(res.roomMixSummary).toEqual(["1 × Quad Room (4 beds)"])
    expect(res.breakdownLines).toHaveLength(1)
  })

  it("splits 3 Adults + 2 Children into 1 Triple + 1 Double when quint is null (SAER-WIN-03)", () => {
    const candidate = makeCandidate({ quintPkr: null })
    const res = computeFamilyCompareTotal(
      candidate,
      { adults: 3, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      FIXED_NOW_MS
    )

    expect(res.isOnRequest).toBe(false)
    expect(res.totalFamilyPkr).toBe(3 * 280_000 + 2 * 310_000)
    expect(res.roomMixSummary).toEqual([
      "1 × Triple Room (3 beds)",
      "1 × Double Room (2 beds)",
    ])
  })

  it("uses 1 Quint room when quintPkr is offered and cheaper than Triple + Double", () => {
    const candidate = makeCandidate({ quintPkr: 250_000 })
    const res = computeFamilyCompareTotal(
      candidate,
      { adults: 3, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      FIXED_NOW_MS
    )

    expect(res.isOnRequest).toBe(false)
    expect(res.totalFamilyPkr).toBe(5 * 250_000)
    expect(res.roomMixSummary).toEqual(["1 × Quint Room (5 beds)"])
  })

  it("adds CWB and Infant line totals and flips to On Request when unpriced", () => {
    const priced = computeFamilyCompareTotal(
      makeCandidate(),
      { adults: 2, childrenWithBed: 2, childrenWithoutBed: 1, infants: 1 },
      FIXED_NOW_MS
    )
    expect(priced.isOnRequest).toBe(false)
    expect(priced.totalFamilyPkr).toBe(4 * 260_000 + 195_000 + 55_000)
    expect(priced.breakdownLines).toHaveLength(3)

    const missingCwb = computeFamilyCompareTotal(
      makeCandidate({ cwbPkr: null }),
      { adults: 2, childrenWithBed: 0, childrenWithoutBed: 1, infants: 0 },
      FIXED_NOW_MS
    )
    expect(missingCwb.isOnRequest).toBe(true)
    expect(missingCwb.totalFamilyPkr).toBeNull()
    expect(missingCwb.onRequestReason).toMatch(/CWB/i)

    const zeroInfant = computeFamilyCompareTotal(
      makeCandidate({ infantPkr: 0 }),
      { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 1 },
      FIXED_NOW_MS
    )
    expect(zeroInfant.isOnRequest).toBe(true)
    expect(zeroInfant.totalFamilyPkr).toBeNull()
    expect(zeroInfant.onRequestReason).toMatch(/Infant/i)

    const allZero = computeFamilyCompareTotal(
      makeCandidate({
        sharingPkr: 0,
        quintPkr: 0,
        quadPkr: 0,
        triplePkr: 0,
        doublePkr: 0,
      }),
      { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
      FIXED_NOW_MS
    )
    expect(allZero.isOnRequest).toBe(true)
    expect(allZero.totalFamilyPkr).toBeNull()
  })

  it("exposes active promo savings per bed without double-discounting totalFamilyPkr", () => {
    const active = computeFamilyCompareTotal(
      makeCandidate({
        promoDiscountPkr: 10_000,
        promoEndsAtIso: "2027-01-10T00:00:00.000Z",
      }),
      { adults: 2, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      FIXED_NOW_MS
    )
    expect(active.activePromoSavingsPkr).toBe(10_000)
    expect(active.totalFamilyPkr).toBe(4 * 260_000)

    const expired = computeFamilyCompareTotal(
      makeCandidate({
        promoDiscountPkr: 10_000,
        promoEndsAtIso: "2026-12-01T00:00:00.000Z",
      }),
      { adults: 2, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      FIXED_NOW_MS
    )
    expect(expired.activePromoSavingsPkr).toBe(0)
    expect(expired.totalFamilyPkr).toBe(4 * 260_000)
  })

  it("computes +PKR deltas, D-20 honest Ziyarat diffs, and sanitized WhatsApp links", () => {
    const c1 = makeCandidate({
      id: "1",
      slug: "pkg-a",
      code: "ART-A",
      title: "Option A Value",
      quadPkr: 250_000,
      includesZiyarat: false,
      giftedInclusions: [],
    })
    const c2 = makeCandidate({
      id: "2",
      slug: "pkg-b",
      code: "ART-B",
      title: "Option B Gifted",
      quadPkr: 270_000,
      includesZiyarat: false,
      giftedInclusions: ["Taif Tour", "Zamzam 5L"],
    })
    const c3 = makeCandidate({
      id: "3",
      slug: "pkg-c",
      code: "ART-C",
      title: "Option C On Request",
      sharingPkr: null,
      quadPkr: 0,
      triplePkr: 0,
      doublePkr: 0,
      includesZiyarat: true,
      giftedInclusions: [],
    })

    const matrix = buildFamilyCompareMatrix(
      [c1, c2, c3],
      { adults: 2, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      {
        agencyWhatsapp: "03274029701",
        originUrl: "https://alramlahtravels.com",
        nowMs: FIXED_NOW_MS,
      }
    )

    expect(matrix.cheapestTotalPkr).toBe(1_000_000)
    expect(matrix.entries[0]?.isCheapest).toBe(true)
    expect(matrix.entries[0]?.deltaFromCheapestPkr).toBe(0)
    expect(matrix.entries[0]?.ziyaratSummary).toBe("Not Included")

    expect(matrix.entries[1]?.isCheapest).toBe(false)
    expect(matrix.entries[1]?.deltaFromCheapestPkr).toBe(80_000)
    expect(matrix.entries[1]?.ziyaratSummary).toBe("Taif Tour, Zamzam 5L")

    expect(matrix.entries[2]?.pricing.isOnRequest).toBe(true)
    expect(matrix.entries[2]?.deltaFromCheapestPkr).toBeNull()
    expect(matrix.entries[2]?.ziyaratSummary).toBe(
      "Makkah & Madinah Ziyarat Included"
    )

    expect(matrix.compareSharePath).toBe(
      "/compare?ids=pkg-a,pkg-b,pkg-c&a=2&c=2&cwb=0&i=0"
    )
    expect(matrix.familyWhatsAppHref).toMatch(/^https:\/\/wa\.me\/\?text=/)
    expect(decodeURIComponent(matrix.familyWhatsAppHref)).toContain(
      "https://alramlahtravels.com/compare?ids=pkg-a,pkg-b,pkg-c&a=2&c=2&cwb=0&i=0"
    )
    expect(matrix.agencyWhatsAppHref).toMatch(
      /^https:\/\/wa\.me\/923274029701\?text=/
    )
    expect(decodeURIComponent(matrix.agencyWhatsAppHref)).toContain("ART-A, ART-B, ART-C")
  })
})

// ==========================================
// AC-2: ZERO WHOLESALE LEAK GUARD (`CONST-SEO-03`)
// ==========================================

describe("assertZeroWholesaleLeakInPublicDto (covers: AC-2)", () => {
  it("passes cleanly on valid retail-only PublicCompareCandidate DTOs", () => {
    expect(() =>
      assertZeroWholesaleLeakInPublicDto(makeCandidate())
    ).not.toThrow()
  })

  it.each([
    ["netQuadPkr", { netQuadPkr: 210_000 }],
    ["net_quad_pkr", { net_quad_pkr: 210_000 }],
    ["supplierId", { supplierId: "sup-1" }],
    ["commissionPkr", { commissionPkr: 22_000 }],
    ["marginPkr", { marginPkr: 15_000 }],
    ["roomPriceSar", { nested: [{ roomPriceSar: 450 }] }],
    ["internalNotes", { deep: { internalNotes: "secret" } }],
    ["providerAdapter", { providerAdapter: "upsky_mcp" }],
    ["vendorExternalRef", { vendorExternalRef: "UPK-99" }],
  ])("throws immediately on forbidden key %s", (label, payload) => {
    expect(() => assertZeroWholesaleLeakInPublicDto(payload)).toThrow(
      new RegExp(`CONST-SEO-03.*${label}`, "i")
    )
  })
})

// ==========================================
// AC-4: `RT-08` EXPIRED V2 PACKAGE RECOVERY
// ==========================================

describe("resolvePublicV2PackageOrExpiredRecovery (covers: AC-4)", () => {
  it("returns not_found when slug does not exist", async () => {
    const fakeDb = makeFakeDb([[]])
    const res = await resolvePublicV2PackageOrExpiredRecovery(
      "missing-slug",
      FIXED_NOW_MS,
      fakeDb
    )
    expect(res).toEqual({ kind: "not_found" })
  })

  it("returns live option with ART- masked code when flight is upcoming with seats", async () => {
    const fakeDb = makeFakeDb([
      [makeV2JoinedRow()],
      [
        {
          packageOptionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          legOrder: 1,
          city: "makkah",
          hotelNameSnapshot: "Voco Makkah",
          starsSnapshot: 5,
          distanceMetersSnapshot: 1200,
          isShuttle: true,
          propertyGuarantee: "exact",
          nights: 7,
        },
      ],
    ])
    const res = await resolvePublicV2PackageOrExpiredRecovery(
      "lahore-sv-jan-20",
      FIXED_NOW_MS,
      fakeDb
    )
    expect(res.kind).toBe("live")
    if (res.kind === "live") {
      expect(res.option.code).toBe("ART-778")
      expect(res.option.seatsRemaining).toBe(28)
    }
  })

  it("classifies departed V2 options into expired_recovery with live replacements", async () => {
    const departedRow = makeV2JoinedRow({
      id: "old-id",
      slug: "old-dec-10",
      departureDate: "2026-12-10",
    })
    const otherGateway = makeV2JoinedRow({
      id: "rep-isb",
      slug: "isb-feb-05",
      departureCityId: "city-isb",
      airlineId: "airline-pk",
      departureDate: "2027-02-05",
      gatewayCode: "ISB",
    })
    const sameGateway = makeV2JoinedRow({
      id: "rep-lhe",
      slug: "lhe-feb-12",
      departureCityId: "city-lhe",
      airlineId: "airline-sv",
      departureDate: "2027-02-12",
      gatewayCode: "LHE",
    })

    const fakeDb = makeFakeDb([
      [departedRow],
      [],
      [otherGateway, sameGateway],
      [],
    ])
    const res = await resolvePublicV2PackageOrExpiredRecovery(
      "old-dec-10",
      FIXED_NOW_MS,
      fakeDb
    )
    expect(res.kind).toBe("expired_recovery")
    if (res.kind === "expired_recovery") {
      expect(res.expiredReason).toBe("departed")
      expect(res.replacements.map((item) => item.id)).toEqual([
        "rep-lhe",
        "rep-isb",
      ])
    }
  })

  it("classifies sold-out V2 options (booked + holds >= totalSeats) into expired_recovery", async () => {
    const soldOutRow = makeV2JoinedRow({
      totalSeats: 20,
      bookedSeats: 16,
      localUnconfirmedHolds: 4,
      departureDate: "2027-01-25",
    })
    const replacement = makeV2JoinedRow({
      id: "rep-open",
      slug: "lhe-open",
      departureDate: "2027-02-01",
    })

    const fakeDb = makeFakeDb([[soldOutRow], [], [replacement], []])
    const res = await resolvePublicV2PackageOrExpiredRecovery(
      "lahore-sv-jan-20",
      FIXED_NOW_MS,
      fakeDb
    )
    expect(res.kind).toBe("expired_recovery")
    if (res.kind === "expired_recovery") {
      expect(res.expiredReason).toBe("sold_out")
      expect(res.replacements).toHaveLength(1)
    }
  })
})

// ==========================================
// AC-3: SHARED QUOTE PORTAL QUERY & SERVER ACTIONS (`RT-17`, `CONST-SEO-03`)
// ==========================================

describe("resolvePublicSharedQuoteByToken (covers: AC-2, AC-3)", () => {
  it("returns null immediately on malformed tokens without querying DB", async () => {
    const fakeDb = makeFakeDb([])
    const res = await resolvePublicSharedQuoteByToken(
      "not-a-valid-hex-token",
      FIXED_NOW_MS,
      fakeDb
    )
    expect(res).toBeNull()
  })

  it("strips nested wholesale keys, transitions sent -> viewed, and computes +PKR delta", async () => {
    const updates: Array<Record<string, unknown>> = []
    const fakeDb = makeFakeDb(
      [
        [
          {
            id: QUOTE_ID,
            quoteCode: "ART-QT-20261230-AB12",
            title: "Tariq Family Umrah",
            status: "sent",
            adults: 2,
            children: 2,
            childrenWithoutBed: 0,
            infants: 0,
            validUntil: new Date("2027-01-05T10:00:00.000Z"),
            customerNotes: "Direct flight preferred.",
            updatedAt: new Date(FIXED_NOW_MS),
            customerName: "Tariq Mahmood",
          },
        ],
        [
          {
            id: OPTION_A_ID,
            optionOrder: 1,
            label: "Option A — Economy",
            sourceKind: "umrah_package",
            primaryRoomTier: "quad",
            roomMixJson: [
              {
                roomTier: "quad",
                paxCount: 4,
                roomCount: 1,
                unitRetailPkr: 260_000,
                unitNetPkr: 230_000,
              },
            ],
            immutableSnapshotJson: {
              schemaVersion: 1,
              capturedAtIso: "2026-12-30T09:00:00.000Z",
              sourceKind: "umrah_package",
              supplierId: "secret-sup",
              vendorExternalRef: "UPK-9981",
              optionCode: "UPK-9981",
              flight: {
                gatewayCode: "LHE",
                providerAdapter: "upsky_mcp",
                netQuadPkr: 230_000,
              },
              pricing: {
                roomPriceSar: 600,
                marginPkr: 30_000,
              },
              stays: [],
            },
            totalRetailPkr: 1_040_000,
            isRecommended: true,
            isSelectedByCustomer: false,
          },
          {
            id: OPTION_B_ID,
            optionOrder: 2,
            label: "Option B — 5 Star",
            sourceKind: "umrah_package",
            primaryRoomTier: "quad",
            roomMixJson: [
              {
                roomTier: "quad",
                paxCount: 4,
                roomCount: 1,
                unitRetailPkr: 320_000,
              },
            ],
            immutableSnapshotJson: {
              schemaVersion: 1,
              capturedAtIso: "2026-12-30T09:00:00.000Z",
              sourceKind: "umrah_package",
              stays: [],
            },
            totalRetailPkr: 1_280_000,
            isRecommended: false,
            isSelectedByCustomer: false,
          },
        ],
      ],
      (vals) => updates.push(vals)
    )

    const dto = await resolvePublicSharedQuoteByToken(
      VALID_TOKEN,
      FIXED_NOW_MS,
      fakeDb
    )
    expect(dto).not.toBeNull()
    expect(dto?.status).toBe("viewed")
    expect(dto?.isExpired).toBe(false)
    expect(dto?.cheapestRetailPkr).toBe(1_040_000)
    expect(dto?.options[0]?.deltaFromCheapestPkr).toBe(0)
    expect(dto?.options[1]?.deltaFromCheapestPkr).toBe(240_000)
    expect(dto?.options[0]?.snapshot.optionCode).toBe("ART-9981")
    expect(updates).toEqual([{ status: "viewed" }])
    expect(() => assertZeroWholesaleLeakInPublicDto(dto)).not.toThrow()
  })

  it("marks expired quotes without updating status from sent to viewed", async () => {
    const updates: Array<Record<string, unknown>> = []
    const fakeDb = makeFakeDb(
      [
        [
          {
            id: QUOTE_ID,
            quoteCode: "ART-QT-OLD",
            title: "Expired Quote",
            status: "sent",
            adults: 2,
            children: 0,
            childrenWithoutBed: 0,
            infants: 0,
            validUntil: new Date("2026-12-20T00:00:00.000Z"),
            customerNotes: null,
            updatedAt: new Date(FIXED_NOW_MS),
            customerName: "Ayesha",
          },
        ],
        [],
      ],
      (vals) => updates.push(vals)
    )

    const dto = await resolvePublicSharedQuoteByToken(
      VALID_TOKEN,
      FIXED_NOW_MS,
      fakeDb
    )
    expect(dto?.isExpired).toBe(true)
    expect(dto?.status).toBe("sent")
    expect(updates).toHaveLength(0)
  })
})

describe("public-quote-portal server actions (covers: AC-3)", () => {
  it("returns 429 when rate limited", async () => {
    mocks.enforceRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 20,
      remaining: 0,
      retryAfterSec: 120,
      resetAt: new Date(),
    })

    const res = await selectPublicQuoteOptionAction({
      token: VALID_TOKEN,
      optionId: OPTION_A_ID,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(429)
  })

  it("returns 422 on malformed token or UUID", async () => {
    const res = await selectPublicQuoteOptionAction({
      token: "short",
      optionId: "not-a-uuid",
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(422)
  })

  it("returns 410 on expired quote (RT-17)", async () => {
    mocks.selectResults.push([
      {
        id: QUOTE_ID,
        quoteCode: "ART-QT-EXP",
        title: "Expired",
        status: "sent",
        validUntil: new Date(Date.now() - 60_000),
        customerNotes: null,
      },
    ])

    const res = await selectPublicQuoteOptionAction({
      token: VALID_TOKEN,
      optionId: OPTION_A_ID,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(410)
    expect(mocks.txUpdates).toHaveLength(0)
  })

  it("returns 404 on cross-quote optionId tampering", async () => {
    mocks.selectResults.push(
      [
        {
          id: QUOTE_ID,
          quoteCode: "ART-QT-LIVE",
          title: "Live Quote",
          status: "viewed",
          validUntil: new Date(Date.now() + 86_400_000),
          customerNotes: null,
        },
      ],
      []
    )

    const res = await selectPublicQuoteOptionAction({
      token: VALID_TOKEN,
      optionId: FOREIGN_OPTION_ID,
    })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.status).toBe(404)
    expect(mocks.txUpdates).toHaveLength(0)
  })

  it("accepts valid option, resets siblings, writes audit_logs, and returns waMeHref", async () => {
    mocks.selectResults.push(
      [
        {
          id: QUOTE_ID,
          quoteCode: "ART-QT-LIVE",
          title: "Live Quote",
          status: "viewed",
          validUntil: new Date(Date.now() + 86_400_000),
          customerNotes: "Initial note",
        },
      ],
      [
        {
          id: OPTION_A_ID,
          label: "Option A — Economy",
          totalRetailPkr: 1_040_000,
        },
      ],
      [{ primaryWhatsapp: "03274029701" }]
    )

    const res = await selectPublicQuoteOptionAction({
      token: VALID_TOKEN,
      optionId: OPTION_A_ID,
      customerNote: "Please hold window seats",
    })

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.quoteCode).toBe("ART-QT-LIVE")
      expect(res.data.selectedOptionId).toBe(OPTION_A_ID)
      expect(res.data.waMeHref).toMatch(/^https:\/\/wa\.me\/923274029701\?text=/)
    }
    expect(mocks.txUpdates).toHaveLength(3)
    expect(mocks.txUpdates[0]?.values).toEqual({ isSelectedByCustomer: false })
    expect(mocks.txUpdates[1]?.values).toEqual({ isSelectedByCustomer: true })
    expect(mocks.txUpdates[2]?.values.status).toBe("accepted")
    expect(String(mocks.txUpdates[2]?.values.customerNotes)).toContain(
      "Please hold window seats"
    )
    expect(mocks.txInserts).toHaveLength(1)
    expect(mocks.txInserts[0]?.values.action).toBe(
      "public_quote_option_selected"
    )
    expect(mocks.txInserts[0]?.values.actorRole).toBe("public_pilgrim")
  })

  it("appends dated revision note and writes audit_logs on requestPublicQuoteRevisionAction", async () => {
    mocks.selectResults.push([
      {
        id: QUOTE_ID,
        quoteCode: "ART-QT-LIVE",
        customerNotes: "Earlier note",
      },
    ])

    const res = await requestPublicQuoteRevisionAction({
      token: VALID_TOKEN,
      revisionNote: "Can we switch Madinah hotel closer to Haram?",
    })

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.quoteCode).toBe("ART-QT-LIVE")
      expect(res.data.recordedAtIso).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    }
    expect(mocks.txUpdates).toHaveLength(1)
    expect(String(mocks.txUpdates[0]?.values.customerNotes)).toContain(
      "Earlier note"
    )
    expect(String(mocks.txUpdates[0]?.values.customerNotes)).toContain(
      "Revision request: Can we switch Madinah hotel closer to Haram?"
    )
    expect(mocks.txInserts).toHaveLength(1)
    expect(mocks.txInserts[0]?.values.action).toBe(
      "public_quote_revision_requested"
    )
  })
})
