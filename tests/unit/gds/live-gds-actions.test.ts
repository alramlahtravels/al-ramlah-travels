import { beforeEach, describe, expect, it, vi } from "vitest"
import type {
  LiveGdsOffer,
  LiveGdsSearchResponse,
  StoredLiveGdsOfferSnapshot,
} from "@/lib/gds/types"
import type { LiveVerifyResult } from "@/lib/v2-engine/live-verify"

const {
  mockRequireAdmin,
  mockRevalidatePath,
  mockDbSelect,
  mockFindOption,
  mockFindTicket,
  mockWithTransaction,
  mockTxInsert,
  mockSearchLiveGdsFlights,
  mockFetchLiveGdsCalendar,
  mockFetchLiveGdsFareRules,
  mockGetStoredLiveGdsOffer,
  mockVerifyLiveInventoryOffer,
} = vi.hoisted(() => ({
  mockRequireAdmin: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockDbSelect: vi.fn(),
  mockFindOption: vi.fn(),
  mockFindTicket: vi.fn(),
  mockWithTransaction: vi.fn(),
  mockTxInsert: vi.fn(),
  mockSearchLiveGdsFlights: vi.fn(),
  mockFetchLiveGdsCalendar: vi.fn(),
  mockFetchLiveGdsFareRules: vi.fn(),
  mockGetStoredLiveGdsOffer: vi.fn(),
  mockVerifyLiveInventoryOffer: vi.fn(),
}))

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: mockRequireAdmin,
}))

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}))

vi.mock("@/db", () => ({
  db: {
    select: mockDbSelect,
    query: {
      umrahPackageOptions: { findFirst: mockFindOption },
      groupTickets: { findFirst: mockFindTicket },
    },
  },
  withTransaction: mockWithTransaction,
}))

vi.mock("@/lib/gds/orchestrator", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/gds/orchestrator")>()
  return {
    ...actual,
    searchLiveGdsFlights: mockSearchLiveGdsFlights,
    fetchLiveGdsCalendar: mockFetchLiveGdsCalendar,
    fetchLiveGdsFareRules: mockFetchLiveGdsFareRules,
    getStoredLiveGdsOffer: mockGetStoredLiveGdsOffer,
  }
})

vi.mock("@/lib/v2-engine/live-verify", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/v2-engine/live-verify")>()
  return {
    ...actual,
    verifyLiveInventoryOffer: mockVerifyLiveInventoryOffer,
  }
})

import {
  fetchLiveGdsCalendarAction,
  fetchLiveGdsFareRulesAction,
  saveLiveGdsQuoteAction,
  searchLiveGdsFlightsAction,
  verifyLiveInventoryOfferAction,
} from "@/app/actions/live-gds"

const STAFF_SESSION = {
  user: {
    id: "user_staff_1",
    role: "staff",
    email: "staff@alramlahtravels.com",
    name: "Desk Staff",
    isActive: true,
    mustChangePassword: false,
  },
}

const SUPER_ADMIN_SESSION = {
  user: {
    id: "user_super_1",
    role: "super_admin",
    email: "owner@alramlahtravels.com",
    name: "Agency Owner",
    isActive: true,
    mustChangePassword: false,
  },
}

const SUPPLIER_ROWS = [
  { id: "11111111-1111-4111-8111-111111111111", vendorAdapter: "travelnetwork_mcp" },
  { id: "22222222-2222-4222-8222-222222222222", vendorAdapter: "alsaboor_mcp" },
  { id: "33333333-3333-4333-8333-333333333333", vendorAdapter: "saer_mcp" },
  { id: "44444444-4444-4444-8444-444444444444", vendorAdapter: "tfc_mcp" },
]

function makeSampleOffer(overrides: Partial<LiveGdsOffer> = {}): LiveGdsOffer {
  return {
    offerToken: "gds_test_token_1",
    dedupKey: "business|OUT:SV739@2027-02-10|RET:SV738@2027-02-24",
    providerAdapter: "travelsnetwork_gds",
    providerLabel: "TravelsNetwork.pk",
    providerTag: "Travelport GDS",
    source: "gds",
    tripType: "round_trip",
    cabinClass: "business",
    originCode: "LHE",
    destinationCode: "JED",
    departureDate: "2027-02-10",
    returnDate: "2027-02-24",
    airlineIata: "SV",
    airlineName: "Saudia",
    allCarriers: ["SV"],
    flightNumbers: ["SV739", "SV738"],
    totalStops: 0,
    totalLayoverMins: 0,
    totalDurationMins: 320,
    segmentsJson: {
      outbound: [
        {
          leg: 1,
          carrierIata: "SV",
          flightNumber: "SV739",
          originCode: "LHE",
          destinationCode: "JED",
          departureDate: "2027-02-10",
          departureTime: "04:15",
          arrivalDate: "2027-02-10",
          arrivalTime: "07:35",
          arrivesNextDay: false,
          equipment: "777",
        },
      ],
      return: [
        {
          leg: 1,
          carrierIata: "SV",
          flightNumber: "SV738",
          originCode: "JED",
          destinationCode: "LHE",
          departureDate: "2027-02-24",
          departureTime: "18:00",
          arrivalDate: "2027-02-25",
          arrivalTime: "01:10",
          arrivesNextDay: true,
          equipment: "777",
        },
      ],
    },
    baggageJson: {
      outbound: "40 KG",
      return: "40 KG",
      handCarryKg: 10,
      label: "40 KG",
    },
    brand: "Business Flex",
    refundable: true,
    mealIncluded: true,
    holdTtlMinutes: 10,
    currency: "PKR",
    grossFarePkr: 120_000,
    commissionPercent: 3,
    commissionDeductionPkr: 3_000,
    netPayablePkr: 117_000,
    suggestedRetailPkr: 121_000,
    marginPkr: 4_000,
    belowMinMargin: false,
    cheapestEngineSavingsPkr: 2_500,
    alternativeEngineOffers: [
      {
        providerAdapter: "alsaboor_mcp",
        providerLabel: "Al-Saboor",
        providerTag: "Sabre",
        grossFarePkr: 119_500,
        commissionPercent: 0,
        commissionDeductionPkr: 0,
        netPayablePkr: 119_500,
        suggestedRetailPkr: 123_500,
        marginPkr: 4_000,
        holdTtlMinutes: 20,
        fareRulesLookup: null,
      },
    ],
    fareRulesLookup: { countId: 101, bin: 1, itIdx: 0, fareId: 2 },
    fareRulesJson: null,
    capturedAtIso: "2026-12-30T10:00:00.000Z",
    expiresAtIso: "2026-12-30T10:35:00.000Z",
    ...overrides,
  }
}

function makeSampleSearchResponse(
  offer: LiveGdsOffer = makeSampleOffer()
): LiveGdsSearchResponse {
  return {
    query: {
      tripType: "round_trip",
      origin: "LHE",
      destination: "JED",
      departureDate: "2027-02-10",
      returnDate: "2027-02-24",
      legs: [
        { from: "LHE", to: "JED", date: "2027-02-10" },
        { from: "JED", to: "LHE", date: "2027-02-24" },
      ],
      adults: 1,
      children: 0,
      infants: 0,
      cabin: "business",
      directOnly: false,
      maxStops: null,
      airline: null,
      limit: 50,
      includeKpt: false,
      includeAltDates: false,
    },
    cacheKey: "test-key",
    fromCache: false,
    capturedAtIso: "2026-12-30T10:00:00.000Z",
    totalRawOffers: 2,
    offers: [offer],
    engineStatuses: [
      {
        adapter: "travelsnetwork_gds",
        label: "TravelsNetwork.pk",
        status: "ok",
        offerCount: 1,
        latencyMs: 120,
      },
      {
        adapter: "alsaboor_mcp",
        label: "Al-Saboor",
        status: "cooldown",
        offerCount: 0,
        latencyMs: 80,
        reason: "HTTP 429 on Al-Saboor portal",
        retryAfterMs: 3_600_000,
      },
    ],
    refundabilityNote: "Verify rules via Al-Saboor before issuing",
  }
}

function makeSampleVerifyResult(
  overrides: Partial<LiveVerifyResult> = {}
): LiveVerifyResult {
  return {
    adapter: "saer_mcp",
    supplierId: "33333333-3333-4333-8333-333333333333",
    supplierName: "SAER.PK",
    targetKind: "umrah_package_option",
    recordId: "55555555-5555-4555-8555-555555555555",
    matchedRef: "SAR-FL-88",
    status: "price_changed",
    summary: "Seats: Was 8 -> Now 4 on SAER",
    verifiedAtIso: "2026-12-30T10:05:00.000Z",
    snapshotNetPkr: 260_000,
    liveNetPkr: 268_000,
    netDriftPkr: 8_000,
    netDriftPercent: 3.08,
    snapshotRetailPkr: 280_000,
    liveSuggestedRetailPkr: 288_000,
    retailDriftPkr: 8_000,
    snapshotSeats: 8,
    liveSeats: 4,
    seatsDelta: -4,
    soldOut: false,
    requiresAdminReview: true,
    activeGdsLockUntilMs: 1_700_000_030_000,
    advisories: [
      {
        severity: "warning",
        code: "prepaid_unheld",
        message: "SAER inventory is prepaid and unheld — verify before payment.",
      },
    ],
    ...overrides,
  }
}

describe("Live GDS Server Actions (`web/app/actions/live-gds.ts`)", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockDbSelect.mockReturnValue({
      from: () => ({
        where: async () => SUPPLIER_ROWS,
      }),
    })
  })

  it("rejects unauthenticated calls before running any Zod or engine logic", async () => {
    mockRequireAdmin.mockRejectedValue(
      new Error("Unauthorized: Admin access required")
    )

    await expect(
      searchLiveGdsFlightsAction({
        tripType: "one_way",
        origin: "LHE",
        destination: "JED",
        departureDate: "2027-02-10",
        adults: 1,
        cabin: "economy",
      })
    ).rejects.toThrow("Unauthorized")

    await expect(
      saveLiveGdsQuoteAction({ offerToken: "gds_x" })
    ).rejects.toThrow("Unauthorized")

    await expect(
      verifyLiveInventoryOfferAction({
        targetKind: "group_ticket",
        recordId: "55555555-5555-4555-8555-555555555555",
      })
    ).rejects.toThrow("Unauthorized")
  })

  it("validates Zod search invariants (infants > adults, returnDate < depDate, invalid IATA, multi_city legs)", async () => {
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)

    const infantsRes = await searchLiveGdsFlightsAction({
      tripType: "one_way",
      origin: "LHE",
      destination: "JED",
      departureDate: "2027-02-10",
      adults: 1,
      infants: 2,
      cabin: "economy",
    })
    expect(infantsRes.ok).toBe(false)
    if (!infantsRes.ok) {
      expect(infantsRes.status).toBe(422)
      expect(infantsRes.fieldErrors?.infants).toBeDefined()
    }

    const datesRes = await searchLiveGdsFlightsAction({
      tripType: "round_trip",
      origin: "LHE",
      destination: "JED",
      departureDate: "2027-02-20",
      returnDate: "2027-02-10",
      adults: 1,
      cabin: "business",
    })
    expect(datesRes.ok).toBe(false)
    if (!datesRes.ok) {
      expect(datesRes.fieldErrors?.returnDate).toBeDefined()
    }

    const iataRes = await searchLiveGdsFlightsAction({
      tripType: "one_way",
      origin: "LH1",
      destination: "JED",
      departureDate: "2027-02-10",
      adults: 1,
      cabin: "economy",
    })
    expect(iataRes.ok).toBe(false)
    if (!iataRes.ok) {
      expect(iataRes.fieldErrors?.origin).toBeDefined()
    }

    const multiRes = await searchLiveGdsFlightsAction({
      tripType: "multi_city",
      legs: [{ from: "LHE", to: "JED", date: "2027-02-10" }],
      adults: 1,
      cabin: "economy",
    })
    expect(multiRes.ok).toBe(false)
    if (!multiRes.ok) {
      expect(multiRes.fieldErrors?.legs).toBeDefined()
    }

    expect(mockSearchLiveGdsFlights).not.toHaveBeenCalled()
  })

  it("forces includeKpt: false for staff and strips all wholesale/supplier fields (T-061)", async () => {
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)
    mockSearchLiveGdsFlights.mockResolvedValue(makeSampleSearchResponse())

    const res = await searchLiveGdsFlightsAction({
      tripType: "round_trip",
      origin: "lhe",
      destination: "jed",
      departureDate: "2027-02-10",
      returnDate: "2027-02-24",
      adults: 1,
      cabin: "business",
      includeKpt: true,
    })

    expect(mockSearchLiveGdsFlights).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: "LHE",
        destination: "JED",
        includeKpt: false,
      }),
      expect.any(Object)
    )
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.data.redacted).toBe(true)
      const json = JSON.stringify(res.data).toLowerCase()
      expect(json).not.toContain("travelsnetwork")
      expect(json).not.toContain("travelnetwork")
      expect(json).not.toContain("alsaboor")
      expect(json).not.toContain("al-saboor")
      expect(json).not.toContain("netpayablepkr")
      expect(json).not.toContain("grossfarepkr")
      expect(json).not.toContain("commission")
      expect(json).not.toContain("marginpkr")
      expect(json).not.toContain("cheapestenginesavingspkr")
      expect(json).not.toContain("alternativeengineoffers")
      expect(json).not.toContain("provideradapter")
      expect(json).not.toContain("providertag")
      expect(json).not.toContain("includekpt")
      expect(res.data.offers[0]!.suggestedRetailPkr).toBe(121_000)
      expect(res.data.engineStatuses.map((s) => s.label)).toEqual([
        "Live Engine #1",
        "Live Engine #2",
      ])
    }
  })

  it("preserves includeKpt and full wholesale breakdown for super_admin", async () => {
    mockRequireAdmin.mockResolvedValue(SUPER_ADMIN_SESSION)
    mockSearchLiveGdsFlights.mockResolvedValue(makeSampleSearchResponse())

    const res = await searchLiveGdsFlightsAction({
      tripType: "round_trip",
      origin: "LHE",
      destination: "JED",
      departureDate: "2027-02-10",
      returnDate: "2027-02-24",
      adults: 1,
      cabin: "business",
      includeKpt: true,
    })

    expect(mockSearchLiveGdsFlights).toHaveBeenCalledWith(
      expect.objectContaining({ includeKpt: true }),
      expect.any(Object)
    )
    expect(res.ok).toBe(true)
    if (res.ok && !res.data.redacted) {
      expect(res.data.offers[0]!.providerAdapter).toBe("travelsnetwork_gds")
      expect(res.data.offers[0]!.netPayablePkr).toBe(117_000)
      expect(res.data.offers[0]!.cheapestEngineSavingsPkr).toBe(2_500)
      expect(res.data.offers[0]!.alternativeEngineOffers).toHaveLength(1)
    }
  })

  it("scrubs vendor strings and strips rawRules in fareRules and calendar for staff", async () => {
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)
    mockFetchLiveGdsCalendar.mockResolvedValue({
      origin: "LHE",
      destination: "JED",
      tripType: "round_trip",
      stage: "dep",
      month: "2027-02",
      fares: { "2027-02-10": 115_000 },
      minPricePkr: 115_000,
      capturedAtIso: "2026-12-30T10:00:00.000Z",
      unavailableReason: "Cooldown on Al-Saboor portal",
    })
    mockFetchLiveGdsFareRules.mockResolvedValue({
      fareRulesJson: {
        refundable: true,
        changeable: true,
        noShowAllowed: false,
        changePenaltyPkr: 15_000,
        refundPenaltyPkr: 25_000,
        rulesText: "Reissue permitted via Al-Saboor Sabre PCC.",
        rawRules: { supplierSecret: "alsaboor-pcc-99" },
      },
      penalties: [
        {
          label: "Change via Al-Saboor",
          amountText: "PKR 15,000",
          amountPkr: 15_000,
        },
      ],
      baggageText: ["40 KG checked baggage"],
      brands: ["Business Flex"],
      fareBasis: ["JFF1"],
      rbds: ["J"],
      isNdc: false,
      capturedAtIso: "2026-12-30T10:00:00.000Z",
    })

    const calRes = await fetchLiveGdsCalendarAction({
      origin: "LHE",
      destination: "JED",
      tripType: "round_trip",
      stage: "dep",
      month: "2027-02",
      depDateIso: "2027-02-10",
      stayDays: 14,
      cabin: "business",
    })
    expect(calRes.ok).toBe(true)
    if (calRes.ok) {
      expect(calRes.data.unavailableReason?.toLowerCase()).not.toContain(
        "saboor"
      )
    }

    const rulesRes = await fetchLiveGdsFareRulesAction({
      countId: 101,
      bin: 1,
      itIdx: 0,
      fareId: 2,
    })
    expect(rulesRes.ok).toBe(true)
    if (rulesRes.ok) {
      const json = JSON.stringify(rulesRes.data).toLowerCase()
      expect(json).not.toContain("saboor")
      expect(json).not.toContain("suppliersecret")
      expect(rulesRes.data.fareRulesJson.rawRules).toBeUndefined()
    }
  })

  it("rejects expired offerToken on saveLiveGdsQuoteAction", async () => {
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)
    mockGetStoredLiveGdsOffer.mockReturnValue(null)

    const res = await saveLiveGdsQuoteAction({
      offerToken: "gds_expired_token",
    })
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.status).toBe(410)
      expect(res.error).toContain("expired")
    }
    expect(mockWithTransaction).not.toHaveBeenCalled()
  })

  it("enforces D-09 margin floor without leaking net cost to staff and requires override confirm for super_admin", async () => {
    const snapshot: StoredLiveGdsOfferSnapshot = {
      offer: makeSampleOffer({ netPayablePkr: 117_000, suggestedRetailPkr: 121_000 }),
      storedAtMs: Date.now(),
      expiresAtMs: Date.now() + 600_000,
      isRoundTrip: true,
      isMultiCity: false,
    }
    mockGetStoredLiveGdsOffer.mockReturnValue(snapshot)

    // Staff attempts retail below floor (118,000 < 117,000 + 4,000 min margin)
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)
    const staffRes = await saveLiveGdsQuoteAction({
      offerToken: "gds_test_token_1",
      suggestedRetailPkr: 118_000,
    })
    expect(staffRes.ok).toBe(false)
    if (!staffRes.ok) {
      expect(staffRes.status).toBe(403)
      expect(staffRes.error).not.toContain("117")
      expect(staffRes.error).not.toContain("4,000")
      expect(staffRes.error.toLowerCase()).not.toContain("net")
      expect(staffRes.error.toLowerCase()).not.toContain("wholesale")
    }

    // Super Admin without confirm flag -> 409 requiresBelowMarginConfirm
    mockRequireAdmin.mockResolvedValue(SUPER_ADMIN_SESSION)
    const adminUnconfirmed = await saveLiveGdsQuoteAction({
      offerToken: "gds_test_token_1",
      suggestedRetailPkr: 118_000,
    })
    expect(adminUnconfirmed.ok).toBe(false)
    if (!adminUnconfirmed.ok) {
      expect(adminUnconfirmed.status).toBe(409)
      expect(adminUnconfirmed.requiresBelowMarginConfirm).toBe(true)
    }
    expect(mockWithTransaction).not.toHaveBeenCalled()
  })

  it("persists authoritative snapshot into live_gds_quotes + audit_logs with travelnetwork_mcp fallback and redacts staff return", async () => {
    const insertedCalls: Array<Record<string, unknown>> = []
    mockTxInsert.mockImplementation(() => ({
      values: (val: Record<string, unknown>) => {
        insertedCalls.push(val)
        return {
          returning: async () => [
            {
              id: "99999999-9999-4999-8999-999999999999",
              createdAt: new Date("2026-12-30T10:10:00.000Z"),
              expiresAt: new Date("2026-12-30T10:40:00.000Z"),
            },
          ],
        }
      },
    }))
    mockWithTransaction.mockImplementation(
      async (fn: (tx: { insert: typeof mockTxInsert }) => Promise<unknown>) =>
        fn({ insert: mockTxInsert })
    )

    const snapshot: StoredLiveGdsOfferSnapshot = {
      offer: makeSampleOffer({
        providerAdapter: "travelsnetwork_gds",
        grossFarePkr: 120_000,
        commissionDeductionPkr: 3_000,
        netPayablePkr: 117_000,
        suggestedRetailPkr: 121_000,
      }),
      storedAtMs: Date.now(),
      expiresAtMs: Date.now() + 600_000,
      isRoundTrip: true,
      isMultiCity: false,
    }
    mockGetStoredLiveGdsOffer.mockReturnValue(snapshot)
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)

    const res = await saveLiveGdsQuoteAction({
      offerToken: "gds_test_token_1",
      suggestedRetailPkr: 125_000,
      holdPnr: "ABC123",
    })

    expect(res.ok).toBe(true)
    expect(mockRevalidatePath).toHaveBeenCalledWith("/admin/desk/live-gds")
    expect(insertedCalls).toHaveLength(2)

    const quoteRow = insertedCalls[0]!
    expect(quoteRow.supplierId).toBe("11111111-1111-4111-8111-111111111111")
    expect(quoteRow.providerAdapter).toBe("travelsnetwork_gds")
    expect(quoteRow.grossFarePkr).toBe(120_000)
    expect(quoteRow.commissionDeductionPkr).toBe(3_000)
    expect(quoteRow.netPayablePkr).toBe(117_000)
    expect(quoteRow.suggestedRetailPkr).toBe(125_000)
    expect(quoteRow.holdPnr).toBe("ABC123")
    expect(quoteRow.createdByUserId).toBe("user_staff_1")

    const auditRow = insertedCalls[1]!
    expect(auditRow.actorId).toBe("user_staff_1")
    expect(auditRow.actorRole).toBe("staff")
    expect(auditRow.action).toBe("live_gds_quote_saved")
    expect(auditRow.entityType).toBe("live_gds_quote")
    expect(auditRow.entityId).toBe("99999999-9999-4999-8999-999999999999")

    if (res.ok) {
      expect(res.data.suggestedRetailPkr).toBe(125_000)
      expect(res.data.providerAdapter).toBeUndefined()
      expect(res.data.netPayablePkr).toBeUndefined()
      expect(res.data.marginPkr).toBeUndefined()
    }
  })

  it("blocks staff from ad-hoc live verify (403) while allowing super_admin", async () => {
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)
    const staffAdHoc = await verifyLiveInventoryOfferAction({
      targetKind: "group_ticket",
      adapter: "saer_mcp",
      ticketCode: "SAR-11",
      snapshotNetPkr: 180_000,
    })
    expect(staffAdHoc.ok).toBe(false)
    if (!staffAdHoc.ok) {
      expect(staffAdHoc.status).toBe(403)
    }
    expect(mockVerifyLiveInventoryOffer).not.toHaveBeenCalled()

    mockRequireAdmin.mockResolvedValue(SUPER_ADMIN_SESSION)
    mockVerifyLiveInventoryOffer.mockResolvedValue(makeSampleVerifyResult())
    const adminAdHoc = await verifyLiveInventoryOfferAction({
      targetKind: "group_ticket",
      adapter: "saer_mcp",
      ticketCode: "SAR-11",
      snapshotNetPkr: 180_000,
    })
    expect(adminAdHoc.ok).toBe(true)
    if (adminAdHoc.ok && !adminAdHoc.data.redacted) {
      expect(adminAdHoc.data.liveNetPkr).toBe(268_000)
      expect(adminAdHoc.data.supplierName).toBe("SAER.PK")
    }
  })

  it("loads DB umrah_package_option and group_ticket records and strictly redacts live verify for staff (T-061)", async () => {
    const optId = "55555555-5555-4555-8555-555555555555"
    mockRequireAdmin.mockResolvedValue(STAFF_SESSION)
    mockFindOption.mockResolvedValue({
      id: optId,
      optionCode: "SAR-OPT-1",
      vendorExternalRef: "SAR-FL-88",
      netSharingPkr: 260_000,
      netQuintPkr: null,
      netQuadPkr: 270_000,
      netTriplePkr: null,
      netDoublePkr: null,
      sharingPkr: 280_000,
      quintPkr: null,
      quadPkr: 290_000,
      triplePkr: null,
      doublePkr: null,
      leadPricePkr: 280_000,
      flightGroup: {
        outboundFlightNo: "SV739",
        departureDate: "2027-02-10",
        arrivalAirportCode: "JED",
        totalSeats: 20,
        bookedSeats: 12,
        vendorAvailableSeats: 8,
        departureCity: { airportCode: "LHE" },
      },
      supplier: {
        id: "33333333-3333-4333-8333-333333333333",
        name: "SAER.PK",
        vendorAdapter: "saer_mcp",
      },
    })
    mockVerifyLiveInventoryOffer.mockResolvedValue(makeSampleVerifyResult())

    const optRes = await verifyLiveInventoryOfferAction({
      targetKind: "umrah_package_option",
      recordId: optId,
      roomTier: "sharing",
    })
    expect(optRes.ok).toBe(true)
    if (optRes.ok) {
      expect(optRes.data.redacted).toBe(true)
      const json = JSON.stringify(optRes.data).toLowerCase()
      expect(json).not.toContain("saer")
      expect(json).not.toContain("livenetpkr")
      expect(json).not.toContain("snapshotnetpkr")
      expect(json).not.toContain("netdriftpkr")
      expect(json).not.toContain("supplierid")
      expect(json).not.toContain("suppliername")
      expect(json).not.toContain("adapter")
      expect(optRes.data.matchedRef).toBe("ART-FL-88")
      expect(optRes.data.snapshotRetailPkr).toBe(280_000)
      expect(optRes.data.liveSuggestedRetailPkr).toBe(288_000)
    }

    // Missing DB record -> 404
    const missingId = "66666666-6666-4666-8666-666666666666"
    mockFindTicket.mockResolvedValue(null)
    const missingRes = await verifyLiveInventoryOfferAction({
      targetKind: "group_ticket",
      recordId: missingId,
    })
    expect(missingRes.ok).toBe(false)
    if (!missingRes.ok) {
      expect(missingRes.status).toBe(404)
    }
  })
})
