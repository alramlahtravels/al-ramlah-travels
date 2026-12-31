import { describe, expect, it } from "vitest"
import {
  ALL_WEEKDAYS_MASK,
  KSA_VAT_MUNI_DEFAULT_MULTIPLIER,
  MAKKAH_WEEKEND_MASK,
  buildSmartFamilyRoomMix,
  checkEarlyArrivalHotelTrap,
  computeEffectiveTaxMultiplier,
  computeQuoteLiveDrift,
  convertAmountToPkr,
  expandStayNights,
  getIsoWeekdayBit,
  resolveBestHotelRates,
  resolveBestTransportRates,
  resolveBestVisaRates,
  type HotelRateCardCandidate,
  type TransportRateCardCandidate,
  type VisaRateCardCandidate,
} from "@/lib/rates"

// covers: AC-5

const HOTEL_CLOCK = "hotel-clock-tower"
const SUPPLIER_KPT = "sup-kpt"
const SUPPLIER_SAER = "sup-saer"
const SUPPLIER_TFC = "sup-tfc"
const SUPPLIER_DIRECT = "sup-direct"
const VEH_STARIA = "veh-staria"
const VEH_BUS = "veh-bus"

function makeHotelCard(
  overrides: Partial<HotelRateCardCandidate> & { id: string; supplierId: string }
): HotelRateCardCandidate {
  return {
    supplierPriorityRank: 20,
    supplierName: overrides.supplierId,
    hotelId: HOTEL_CLOCK,
    city: "makkah",
    poolLabel: null,
    zoneDistanceMaxMeters: null,
    vendorRateRef: overrides.id,
    vendorRoomLabel: "Standard Room",
    roomKind: "private_room",
    minOccupancy: 1,
    maxOccupancy: 4,
    pricingBasis: "per_room_night",
    mealPlan: "room_only",
    propertyGuarantee: "exact",
    currency: "SAR",
    vendorPayableAmount: 250,
    taxMode: "inclusive",
    taxMultiplier: 1,
    vendorRoePkrPerSar: null,
    dateScope: "dated_slab",
    validFrom: "2026-01-01",
    validUntil: "2026-03-31",
    weekdayMask: ALL_WEEKDAYS_MASK,
    isPeakOverride: false,
    hygieneStatus: "active",
    lastSyncedAt: "2026-01-10T10:00:00.000Z",
    ...overrides,
  }
}

function makeVisaCard(
  overrides: Partial<VisaRateCardCandidate> & { id: string; supplierId: string }
): VisaRateCardCandidate {
  return {
    supplierPriorityRank: 20,
    supplierName: overrides.supplierId,
    vendorRateRef: overrides.id,
    visaBundleType: "visa_only",
    durationBand: "short_term_30d",
    currency: "PKR",
    adultPayable: 42_000,
    childPayable: 39_000,
    infantPayable: 25_000,
    vendorRoePkrPerSar: null,
    retailStandalonePkr: null,
    dateScope: "unbounded_base",
    validFrom: null,
    validUntil: null,
    isPeakOverride: false,
    hygieneStatus: "active",
    lastSyncedAt: "2026-01-10T10:00:00.000Z",
    ...overrides,
  }
}

function makeTransportCard(
  overrides: Partial<TransportRateCardCandidate> & {
    id: string
    supplierId: string
  }
): TransportRateCardCandidate {
  return {
    supplierPriorityRank: 20,
    supplierName: overrides.supplierId,
    vendorRateRef: overrides.id,
    sectorId: null,
    serviceKind: "point_to_point",
    routeCode: null,
    routeLabel: "Jeddah Airport to Makkah Hotel",
    originCity: "JEDDAH",
    destinationCity: "MAKKAH",
    isDirected: true,
    vehicleId: VEH_STARIA,
    bookingMode: "private_vehicle",
    currency: "SAR",
    vendorPayableAmount: 380,
    vendorRoePkrPerSar: null,
    dateScope: "unbounded_base",
    validFrom: null,
    validUntil: null,
    isPeakOverride: false,
    hygieneStatus: "active",
    lastSyncedAt: "2026-01-10T10:00:00.000Z",
    ...overrides,
  }
}

describe("UTC date, weekday bitmask, and tax/currency helpers", () => {
  it("expands ISO stay nights in UTC without DST drift and rejects invalid ranges", () => {
    expect(expandStayNights("2026-03-07", "2026-03-10")).toEqual([
      "2026-03-07",
      "2026-03-08",
      "2026-03-09",
    ])
    expect(expandStayNights("2026-01-20", "2026-01-20")).toEqual([])
    expect(expandStayNights("2026-01-22", "2026-01-20")).toEqual([])
    expect(expandStayNights("2026-02-30", "2026-03-02")).toEqual([])
  })

  it("maps ISO weekdays to exact bitmask values including Makkah Thu/Fri weekend (24)", () => {
    // 2026-01-19 is Monday
    expect(getIsoWeekdayBit("2026-01-19")).toBe(1) // Mon
    expect(getIsoWeekdayBit("2026-01-20")).toBe(2) // Tue
    expect(getIsoWeekdayBit("2026-01-21")).toBe(4) // Wed
    expect(getIsoWeekdayBit("2026-01-22")).toBe(8) // Thu
    expect(getIsoWeekdayBit("2026-01-23")).toBe(16) // Fri
    expect(getIsoWeekdayBit("2026-01-24")).toBe(32) // Sat
    expect(getIsoWeekdayBit("2026-01-25")).toBe(64) // Sun
    expect(getIsoWeekdayBit("2026-01-22") | getIsoWeekdayBit("2026-01-23")).toBe(
      MAKKAH_WEEKEND_MASK
    )
    expect(getIsoWeekdayBit("invalid")).toBe(0)
  })

  it("applies RT-18 compounded KSA VAT+Muni multiplier (1.2075) and ROE conversion", () => {
    expect(computeEffectiveTaxMultiplier("exclusive_ksa_vat_muni", 1)).toBe(
      KSA_VAT_MUNI_DEFAULT_MULTIPLIER
    )
    expect(computeEffectiveTaxMultiplier("exclusive_ksa_vat_muni", 1.25)).toBe(
      1.25
    )
    expect(computeEffectiveTaxMultiplier("inclusive", 1)).toBe(1)
    expect(computeEffectiveTaxMultiplier("inclusive", 0)).toBe(1)

    // 1000 SAR * 1.2075 * 75 = 90,562.5 -> rounded 90,563 PKR
    expect(convertAmountToPkr(1000, "SAR", null, 75, 1.2075)).toBe(90_563)
    // Vendor ROE overrides default ROE
    expect(convertAmountToPkr(100, "SAR", 78, 75)).toBe(7_800)
    // PKR ignores ROE
    expect(convertAmountToPkr(40_000, "PKR", 78, 75)).toBe(40_000)
    expect(() => convertAmountToPkr(100, "SAR", null, 0)).toThrow(RangeError)
  })
})

describe("resolveBestHotelRates — D-10 Two-Stage Multi-Room Resolver", () => {
  it("Law #6: Ramadan peak override beats broad cheap base slab inside SAME supplier (NEVER MIN!)", () => {
    const cards: HotelRateCardCandidate[] = [
      makeHotelCard({
        id: "base-q1",
        supplierId: SUPPLIER_KPT,
        validFrom: "2026-01-01",
        validUntil: "2026-03-31",
        vendorPayableAmount: 200,
        isPeakOverride: false,
      }),
      makeHotelCard({
        id: "ramadan-peak",
        supplierId: SUPPLIER_KPT,
        validFrom: "2026-03-20",
        validUntil: "2026-03-30",
        vendorPayableAmount: 1_800,
        isPeakOverride: true,
      }),
    ]

    const result = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-03-21",
      checkOut: "2026-03-23",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })

    expect(result.winner).not.toBeNull()
    expect(result.winner!.hasPeakOverride).toBe(true)
    // 2 nights * 1,800 SAR * 75 = 270,000 PKR
    expect(result.winner!.stayTotalPkr).toBe(270_000)
    expect(result.winner!.nightBreakdown.every((n) => n.rateCardId === "ramadan-peak")).toBe(
      true
    )
  })

  it("handles mid-stay slab transitions across Jan 19–22 (250 + 250 + 400 = 900 SAR)", () => {
    const cards: HotelRateCardCandidate[] = [
      makeHotelCard({
        id: "slab-early",
        supplierId: SUPPLIER_KPT,
        validFrom: "2026-01-01",
        validUntil: "2026-01-20",
        vendorPayableAmount: 250,
      }),
      makeHotelCard({
        id: "slab-late",
        supplierId: SUPPLIER_KPT,
        validFrom: "2026-01-21",
        validUntil: "2026-01-31",
        vendorPayableAmount: 400,
      }),
      makeHotelCard({
        id: "unbounded-fallback",
        supplierId: SUPPLIER_KPT,
        dateScope: "unbounded_base",
        validFrom: null,
        validUntil: null,
        vendorPayableAmount: 100, // dated_slab MUST override unbounded_base!
      }),
    ]

    const result = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-22",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })

    expect(result.winner!.stayTotalPkr).toBe(900 * 75)
    expect(result.winner!.nightBreakdown.map((n) => n.rateCardId)).toEqual([
      "slab-early",
      "slab-early",
      "slab-late",
    ])
  })

  it("applies Makkah Thu/Fri weekend bitmask (24) vs weekday bitmask (103) across Thu–Sat stay", () => {
    const cards: HotelRateCardCandidate[] = [
      makeHotelCard({
        id: "weekday",
        supplierId: SUPPLIER_KPT,
        weekdayMask: ALL_WEEKDAYS_MASK ^ MAKKAH_WEEKEND_MASK, // 103
        vendorPayableAmount: 200,
      }),
      makeHotelCard({
        id: "weekend",
        supplierId: SUPPLIER_KPT,
        weekdayMask: MAKKAH_WEEKEND_MASK, // 24 (Thu+Fri)
        vendorPayableAmount: 350,
      }),
    ]

    // 2026-01-22 (Thu) + 2026-01-23 (Fri) + 2026-01-24 (Sat) -> checkOut 2026-01-25
    const result = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-22",
      checkOut: "2026-01-25",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })

    // 350 (Thu) + 350 (Fri) + 200 (Sat) = 900 SAR
    expect(result.winner!.stayTotalPkr).toBe(900 * 75)
    expect(result.winner!.nightBreakdown.map((n) => n.rateCardId)).toEqual([
      "weekend",
      "weekend",
      "weekday",
    ])
  })

  it("Law #5: excludes cheaper partial-coverage supplier in favor of 100%-coverage supplier", () => {
    const cards: HotelRateCardCandidate[] = [
      makeHotelCard({
        id: "cheap-partial",
        supplierId: SUPPLIER_SAER,
        validFrom: "2026-01-19",
        validUntil: "2026-01-20", // misses Jan 21!
        vendorPayableAmount: 150,
      }),
      makeHotelCard({
        id: "full-coverage",
        supplierId: SUPPLIER_KPT,
        validFrom: "2026-01-19",
        validUntil: "2026-01-25",
        vendorPayableAmount: 300,
      }),
    ]

    const result = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-22",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })

    expect(result.winner!.supplierId).toBe(SUPPLIER_KPT)
    expect(result.winner!.stayTotalPkr).toBe(900 * 75)
    expect(result.incompleteSuppliers).toHaveLength(1)
    expect(result.incompleteSuppliers[0]!.supplierId).toBe(SUPPLIER_SAER)
    expect(result.incompleteSuppliers[0]!.missingNights).toEqual(["2026-01-21"])
  })

  it("RT-02 & Law #1/#2: prices 1 Quad + 1 Double, KPT split-tier Quint-only row, Hexa, and per_bed_night vs per_room_night", () => {
    const cards: HotelRateCardCandidate[] = [
      // KPT split-tier Row A: NAJMA KHALEEJ Quint-only (5)
      makeHotelCard({
        id: "kpt-quint-row",
        supplierId: SUPPLIER_KPT,
        minOccupancy: 5,
        maxOccupancy: 5,
        vendorRoomLabel: "Quint Room",
        pricingBasis: "per_room_night",
        vendorPayableAmount: 175,
      }),
      // KPT split-tier Row B: Quad (4) + Double (2)
      makeHotelCard({
        id: "kpt-quad-row",
        supplierId: SUPPLIER_KPT,
        minOccupancy: 4,
        maxOccupancy: 4,
        vendorRoomLabel: "Quad Room",
        pricingBasis: "per_room_night",
        vendorPayableAmount: 260,
      }),
      makeHotelCard({
        id: "kpt-double-row",
        supplierId: SUPPLIER_KPT,
        minOccupancy: 2,
        maxOccupancy: 2,
        vendorRoomLabel: "Double Room",
        pricingBasis: "per_room_night",
        vendorPayableAmount: 180,
      }),
      // KPT Hexa (6 pax)
      makeHotelCard({
        id: "kpt-hexa-row",
        supplierId: SUPPLIER_KPT,
        minOccupancy: 6,
        maxOccupancy: 6,
        vendorRoomLabel: "Hexa Room",
        pricingBasis: "per_room_night",
        vendorPayableAmount: 330,
      }),
      // Sharing per-bed rate
      makeHotelCard({
        id: "kpt-sharing-bed",
        supplierId: SUPPLIER_KPT,
        roomKind: "sharing_bed",
        minOccupancy: 1,
        maxOccupancy: 1,
        pricingBasis: "per_bed_night",
        vendorPayableAmount: 50,
      }),
      // TFC alternative per_bed_night on quad
      makeHotelCard({
        id: "tfc-quad-per-bed",
        supplierId: SUPPLIER_TFC,
        minOccupancy: 4,
        maxOccupancy: 4,
        pricingBasis: "per_bed_night",
        vendorPayableAmount: 80, // 80 * 4 = 320 SAR/night
      }),
    ]

    // 1 Quad + 1 Double (2 nights) -> (260 + 180) * 2 = 880 SAR
    const quadDouble = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-21",
      roomAllocation: [
        { roomKind: "private_room", occupancy: 4, roomCount: 1 },
        { roomKind: "private_room", occupancy: 2, roomCount: 1 },
      ],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })
    expect(quadDouble.winner!.supplierId).toBe(SUPPLIER_KPT)
    expect(quadDouble.winner!.stayTotalPkr).toBe(880 * 75)

    // Split-tier 1 Quint (Row A) + 1 Double (Row B) (1 night) -> 175 + 180 = 355 SAR
    const quintDouble = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-20",
      roomAllocation: [
        { roomKind: "private_room", occupancy: 5, roomCount: 1 },
        { roomKind: "private_room", occupancy: 2, roomCount: 1 },
      ],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })
    expect(quintDouble.winner!.stayTotalPkr).toBe(355 * 75)

    // Hexa (6) (1 night) -> 330 SAR
    const hexa = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-20",
      roomAllocation: [{ roomKind: "private_room", occupancy: 6, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })
    expect(hexa.winner!.stayTotalPkr).toBe(330 * 75)

    // per_bed_night sharing: 1 occupancy * 5 roomCount * 50 SAR = 250 SAR
    const sharing = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-20",
      roomAllocation: [{ roomKind: "sharing_bed", occupancy: 1, roomCount: 5 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })
    expect(sharing.winner!.stayTotalPkr).toBe(250 * 75)

    // per_bed_night on quad (TFC): 80 SAR * 4 occupancy * 1 room = 320 SAR (loses to KPT 260 SAR)
    const quadCompare = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-20",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })
    expect(quadCompare.allExactOffers.map((o) => [o.supplierId, o.stayTotalPkr])).toEqual([
      [SUPPLIER_KPT, 260 * 75],
      [SUPPLIER_TFC, 320 * 75],
    ])
  })

  it("RT-01 & Law #3: cheaper SAER or_similar_pool NEVER beats exact hotel and surfaces separately", () => {
    const cards: HotelRateCardCandidate[] = [
      makeHotelCard({
        id: "saer-pool",
        supplierId: SUPPLIER_SAER,
        hotelId: null,
        propertyGuarantee: "or_similar_pool",
        poolLabel: "MATHER AL JEWAR / BADAR MASA OR SIMILAR",
        zoneDistanceMaxMeters: 600,
        vendorPayableAmount: 140,
      }),
      makeHotelCard({
        id: "kpt-exact",
        supplierId: SUPPLIER_KPT,
        hotelId: HOTEL_CLOCK,
        propertyGuarantee: "exact",
        vendorPayableAmount: 280,
      }),
      // Same supplier offering BOTH exact and pool stays partitioned separately
      makeHotelCard({
        id: "saer-exact",
        supplierId: SUPPLIER_SAER,
        hotelId: HOTEL_CLOCK,
        propertyGuarantee: "exact",
        vendorPayableAmount: 295,
      }),
    ]

    const withPools = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-21",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
      includePools: true,
    })

    expect(withPools.winner!.supplierId).toBe(SUPPLIER_KPT)
    expect(withPools.winner!.propertyGuarantee).toBe("exact")
    expect(withPools.allExactOffers).toHaveLength(2)
    expect(withPools.separatePoolAlternatives).toHaveLength(1)
    expect(withPools.separatePoolAlternatives[0]!.poolLabel).toBe(
      "MATHER AL JEWAR / BADAR MASA OR SIMILAR"
    )
    expect(withPools.separatePoolAlternatives[0]!.stayTotalPkr).toBe(280 * 75)

    // When only pools exist, winner MUST still be null
    const poolOnly = resolveBestHotelRates([cards[0]!], {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-21",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })
    expect(poolOnly.winner).toBeNull()
    expect(poolOnly.separatePoolAlternatives).toHaveLength(1)

    // includePools: false hides pools completely
    const noPools = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-21",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
      includePools: false,
    })
    expect(noPools.separatePoolAlternatives).toEqual([])
  })

  it("RT-18: direct contract exclusive_ksa_vat_muni grosses up × 1.2075 so inclusive B2B wins fairly", () => {
    const cards: HotelRateCardCandidate[] = [
      // Raw SAR 300 * 1.2075 = 362.25 SAR/night -> 27,169 PKR/night
      makeHotelCard({
        id: "direct-vat-excl",
        supplierId: SUPPLIER_DIRECT,
        supplierPriorityRank: 1,
        taxMode: "exclusive_ksa_vat_muni",
        taxMultiplier: 1.2075,
        vendorPayableAmount: 300,
      }),
      // Inclusive 350 SAR/night -> 26,250 PKR/night (actually cheaper!)
      makeHotelCard({
        id: "kpt-tax-incl",
        supplierId: SUPPLIER_KPT,
        supplierPriorityRank: 20,
        taxMode: "inclusive",
        taxMultiplier: 1,
        vendorPayableAmount: 350,
      }),
    ]

    const result = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-20",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })

    expect(result.winner!.supplierId).toBe(SUPPLIER_KPT)
    expect(result.winner!.stayTotalPkr).toBe(26_250)
    expect(result.allExactOffers[1]!.hasTaxGrossUp).toBe(true)
    expect(result.allExactOffers[1]!.stayTotalPkr).toBe(27_169)
  })

  it("narrowest seasonal slab beats broader slab, and supplierPriorityRank breaks Stage 2 ties", () => {
    const cards: HotelRateCardCandidate[] = [
      makeHotelCard({
        id: "kpt-broad",
        supplierId: SUPPLIER_KPT,
        supplierPriorityRank: 20,
        validFrom: "2026-01-01",
        validUntil: "2026-03-31",
        vendorPayableAmount: 250,
      }),
      makeHotelCard({
        id: "kpt-narrow",
        supplierId: SUPPLIER_KPT,
        supplierPriorityRank: 20,
        validFrom: "2026-01-18",
        validUntil: "2026-01-25",
        vendorPayableAmount: 300,
      }),
      makeHotelCard({
        id: "direct-tie",
        supplierId: SUPPLIER_DIRECT,
        supplierPriorityRank: 5,
        validFrom: "2026-01-18",
        validUntil: "2026-01-25",
        vendorPayableAmount: 300,
      }),
      makeHotelCard({
        id: "quarantined-cheap",
        supplierId: SUPPLIER_SAER,
        hygieneStatus: "quarantined",
        vendorPayableAmount: 10,
      }),
    ]

    const result = resolveBestHotelRates(cards, {
      city: "makkah",
      hotelId: HOTEL_CLOCK,
      checkIn: "2026-01-19",
      checkOut: "2026-01-20",
      roomAllocation: [{ roomKind: "private_room", occupancy: 4, roomCount: 1 }],
      mealPlan: "room_only",
      defaultRoePkrPerSar: 75,
    })

    expect(result.winner!.supplierId).toBe(SUPPLIER_DIRECT)
    expect(result.winner!.stayTotalPkr).toBe(300 * 75)
    expect(result.allExactOffers[1]!.nightBreakdown[0]!.rateCardId).toBe("kpt-narrow")
  })
})

describe("resolveBestVisaRates — D-10 Law #7 & P-38 Typo Defense", () => {
  it("rejects active 450,000 PKR TFC typo and >2,500 SAR outliers, computing adult/child/infant totals", () => {
    const cards: VisaRateCardCandidate[] = [
      makeVisaCard({
        id: "tfc-typo-pkr",
        supplierId: SUPPLIER_TFC,
        currency: "PKR",
        adultPayable: 450_000,
        childPayable: 400_000,
        infantPayable: 200_000,
      }),
      makeVisaCard({
        id: "bad-sar-outlier",
        supplierId: SUPPLIER_SAER,
        currency: "SAR",
        adultPayable: 3_000,
        childPayable: 2_000,
        infantPayable: 1_000,
      }),
      makeVisaCard({
        id: "kpt-sar-valid",
        supplierId: SUPPLIER_KPT,
        supplierPriorityRank: 20,
        currency: "SAR",
        adultPayable: 500, // 37,500 PKR
        childPayable: 450, // 33,750 PKR
        infantPayable: 200, // 15,000 PKR
      }),
      makeVisaCard({
        id: "direct-pkr-valid",
        supplierId: SUPPLIER_DIRECT,
        supplierPriorityRank: 1,
        currency: "PKR",
        adultPayable: 39_000,
        childPayable: null, // defaults to adultPayable
        infantPayable: null,
      }),
    ]

    const result = resolveBestVisaRates(cards, {
      visaBundleType: "visa_only",
      durationBand: "short_term_30d",
      targetDate: "2026-01-20",
      adults: 2,
      children: 1,
      infants: 1,
      defaultRoePkrPerSar: 75,
    })

    expect(result.quarantinedOutliers).toHaveLength(2)
    expect(result.quarantinedOutliers.map((q) => q.rateCardId).sort()).toEqual([
      "bad-sar-outlier",
      "tfc-typo-pkr",
    ])
    expect(result.winner!.supplierId).toBe(SUPPLIER_KPT)
    // 2*37,500 + 1*33,750 + 1*15,000 = 123,750 PKR
    expect(result.winner!.totalPayablePkr).toBe(123_750)
    // Direct null child/infant falls back to adultPkr (4 * 39,000 = 156,000 PKR)
    expect(result.offers[1]!.totalPayablePkr).toBe(156_000)
  })
})

describe("resolveBestTransportRates — D-10 Law #8 Directed Route Isolation", () => {
  it("prevents JED->MAK (380 SAR) and MAK->JED (920 SAR) cross-matching and isolates ziyarat_tour", () => {
    const cards: TransportRateCardCandidate[] = [
      makeTransportCard({
        id: "kpt-jed-mak",
        supplierId: SUPPLIER_KPT,
        routeCode: "JED-MAK",
        originCity: "JEDDAH",
        destinationCity: "MAKKAH",
        isDirected: true,
        serviceKind: "point_to_point",
        vendorPayableAmount: 380,
      }),
      makeTransportCard({
        id: "kpt-mak-jed",
        supplierId: SUPPLIER_KPT,
        routeCode: "MAK-JED",
        originCity: "MAKKAH",
        destinationCity: "JEDDAH",
        isDirected: true,
        serviceKind: "point_to_point",
        vendorPayableAmount: 920,
      }),
      makeTransportCard({
        id: "tfc-ziyarat-taif",
        supplierId: SUPPLIER_TFC,
        routeCode: "MAK-TAIF",
        originCity: "MAKKAH",
        destinationCity: "TAIF",
        isDirected: true,
        serviceKind: "ziyarat_tour",
        vendorPayableAmount: 250,
      }),
      makeTransportCard({
        id: "bus-shared-per-pax",
        supplierId: SUPPLIER_TFC,
        vehicleId: VEH_BUS,
        bookingMode: "shared_per_pax",
        routeCode: "JED-MAK",
        originCity: "JEDDAH",
        destinationCity: "MAKKAH",
        isDirected: true,
        serviceKind: "point_to_point",
        vendorPayableAmount: 85,
      }),
    ]

    const jedToMak = resolveBestTransportRates(cards, {
      serviceKind: "point_to_point",
      vehicleId: VEH_STARIA,
      bookingMode: "private_vehicle",
      targetDate: "2026-01-20",
      originCity: "Jeddah",
      destinationCity: "Makkah",
      vehicleCount: 2,
      defaultRoePkrPerSar: 75,
    })
    expect(jedToMak.winner!.rateCardId).toBe("kpt-jed-mak")
    expect(jedToMak.winner!.totalPayablePkr).toBe(2 * 380 * 75)

    const makToJed = resolveBestTransportRates(cards, {
      serviceKind: "point_to_point",
      vehicleId: VEH_STARIA,
      bookingMode: "private_vehicle",
      targetDate: "2026-01-20",
      originCity: "MAKKAH",
      destinationCity: "JEDDAH",
      vehicleCount: 1,
      defaultRoePkrPerSar: 75,
    })
    expect(makToJed.winner!.rateCardId).toBe("kpt-mak-jed")
    expect(makToJed.winner!.totalPayablePkr).toBe(920 * 75)

    // Ziyarat tour must NOT match point_to_point query
    const wrongService = resolveBestTransportRates(cards, {
      serviceKind: "point_to_point",
      vehicleId: VEH_STARIA,
      bookingMode: "private_vehicle",
      targetDate: "2026-01-20",
      originCity: "MAKKAH",
      destinationCity: "TAIF",
      defaultRoePkrPerSar: 75,
    })
    expect(wrongService.winner).toBeNull()

    // Shared bus multiplies by paxCount
    const sharedBus = resolveBestTransportRates(cards, {
      serviceKind: "point_to_point",
      vehicleId: VEH_BUS,
      bookingMode: "shared_per_pax",
      targetDate: "2026-01-20",
      originCity: "JEDDAH",
      destinationCity: "MAKKAH",
      paxCount: 5,
      defaultRoePkrPerSar: 75,
    })
    expect(sharedBus.winner!.totalPayablePkr).toBe(5 * 85 * 75)
  })
})

describe("buildSmartFamilyRoomMix, checkEarlyArrivalHotelTrap & computeQuoteLiveDrift", () => {
  it("picks 1 Triple + 1 Double for 5 adults when quint is null, or 1 Quint when offered cheaper", () => {
    const noQuint = buildSmartFamilyRoomMix({
      adults: 5,
      childrenWithBed: 0,
      tierPrices: {
        sharing: null,
        quint: null,
        quad: 290_000,
        triple: 310_000,
        double: 340_000,
      },
    })
    expect(noQuint.isPossible).toBe(true)
    expect(noQuint.roomMix.map((r) => [r.roomTier, r.paxCount, r.roomCount])).toEqual([
      ["triple", 3, 1],
      ["double", 2, 1],
    ])
    expect(noQuint.totalRetailPkr).toBe(3 * 310_000 + 2 * 340_000)
    expect(noQuint.totalRooms).toBe(2)
    expect(noQuint.unoccupiedBeds).toBe(0)
    expect(noQuint.alternatives.length).toBeGreaterThanOrEqual(1)

    const withCheaperQuint = buildSmartFamilyRoomMix({
      adults: 5,
      childrenWithBed: 0,
      tierPrices: {
        sharing: null,
        quint: 270_000,
        quad: 290_000,
        triple: 310_000,
        double: 340_000,
      },
    })
    expect(
      withCheaperQuint.roomMix.map((r) => [r.roomTier, r.paxCount, r.roomCount])
    ).toEqual([["quint", 5, 1]])
    expect(withCheaperQuint.totalRetailPkr).toBe(5 * 270_000)
  })

  it("enforces >= 1 adult per room when children travel (2 adults + 4 children -> maxRooms <= 2)", () => {
    const family = buildSmartFamilyRoomMix({
      adults: 2,
      childrenWithBed: 4,
      tierPrices: {
        sharing: 150_000, // MUST be excluded with children!
        quad: 280_000,
        triple: 290_000,
        double: 250_000, // 3 Doubles = 1,500,000 would be cheapest, MUST be rejected (3 rooms > 2 adults)!
      },
    })
    expect(family.isPossible).toBe(true)
    expect(family.totalRooms).toBeLessThanOrEqual(2)
    expect(family.roomMix.some((r) => r.roomTier === "sharing")).toBe(false)
    // 1 Quad + 1 Double (4*280k + 2*250k = 1,620k) beats 2 Triples (6*290k = 1,740k)
    expect(family.roomMix.map((r) => [r.roomTier, r.paxCount])).toEqual([
      ["quad", 4],
      ["double", 2],
    ])
    expect(family.totalRetailPkr).toBe(1_620_000)
  })

  it("handles zero-sharing 5-star hotel and roomOccupancyRules multiples", () => {
    const fiveStar = buildSmartFamilyRoomMix({
      adults: 4,
      childrenWithBed: 0,
      tierPrices: {
        sharing: null,
        quint: null,
        quad: 600_000,
        triple: 650_000,
        double: 720_000,
      },
      roomOccupancyRules: { doubleMultiple: 2 },
    })
    expect(fiveStar.isPossible).toBe(true)
    expect(fiveStar.roomMix.every((r) => r.roomTier !== "sharing")).toBe(true)
    expect(fiveStar.roomMix[0]!.roomTier).toBe("quad")

    // doubleMultiple: 4 forces pairs of double rooms (multiples of 4 beds)
    const doublePairRule = buildSmartFamilyRoomMix({
      adults: 2,
      childrenWithBed: 0,
      tierPrices: {
        double: 300_000,
      },
      roomOccupancyRules: { doubleMultiple: 4 },
    })
    expect(doublePairRule.isPossible).toBe(true)
    expect(doublePairRule.totalBeds).toBe(4)
    expect(doublePairRule.unoccupiedBeds).toBe(2)
    expect(doublePairRule.warning).toContain("unoccupied")
  })

  it("RT-16: flags 00:00–11:00 KSA arrivals including 03:30 AM and clears afternoon flights", () => {
    const trap = checkEarlyArrivalHotelTrap("03:30 AM")
    expect(trap.isEarlyArrivalTrap).toBe(true)
    expect(trap.parsedTime24h).toBe("03:30")
    expect(trap.recommendedAction).toBe("book_prior_night_or_early_checkin")
    expect(trap.warning).toContain("16:00")

    expect(checkEarlyArrivalHotelTrap("00:00").isEarlyArrivalTrap).toBe(true)
    expect(checkEarlyArrivalHotelTrap("11:00").isEarlyArrivalTrap).toBe(true)
    expect(checkEarlyArrivalHotelTrap("11:01").isEarlyArrivalTrap).toBe(false)
    expect(checkEarlyArrivalHotelTrap("2026-01-20T04:15:00+03:00").isEarlyArrivalTrap).toBe(
      true
    )
    expect(checkEarlyArrivalHotelTrap("16:30").isEarlyArrivalTrap).toBe(false)
    expect(checkEarlyArrivalHotelTrap(null).recommendedAction).toBe(
      "unknown_arrival_time"
    )
  })

  it("Law #9 & SAER-WIN-02: computes exact quote live drift (+12,500 PKR flagged)", () => {
    const increased = computeQuoteLiveDrift({
      snapshotNetPkr: 250_000,
      liveNetPkr: 262_500,
    })
    expect(increased).toEqual({
      snapshotNetPkr: 250_000,
      liveNetPkr: 262_500,
      driftPkr: 12_500,
      driftPercent: 5,
      direction: "increased",
      requiresAdminReview: true,
    })

    const decreased = computeQuoteLiveDrift({
      snapshotNetPkr: 250_000,
      liveNetPkr: 245_000,
    })
    expect(decreased.direction).toBe("decreased")
    expect(decreased.driftPkr).toBe(-5_000)
    expect(decreased.requiresAdminReview).toBe(true)

    const withinTolerance = computeQuoteLiveDrift({
      snapshotNetPkr: 250_000,
      liveNetPkr: 250_500,
      tolerancePkr: 1_000,
    })
    expect(withinTolerance.requiresAdminReview).toBe(false)

    const unchanged = computeQuoteLiveDrift({
      snapshotNetPkr: 250_000,
      liveNetPkr: 250_000,
    })
    expect(unchanged.direction).toBe("unchanged")
    expect(unchanged.requiresAdminReview).toBe(false)
  })
})
