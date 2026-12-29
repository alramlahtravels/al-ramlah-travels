import { describe, expect, it } from "vitest"
import { deduplicatePublicGroupTickets, type PublicGroupTicketDto } from "@/lib/seo/public-queries"
import {
  buildAirlineInsights,
  buildGroupedScheduleTableSlices,
  buildSortTabSummaries,
  classifyDepartureTimeWindow,
  classifyStayDurationBucket,
  computeFlightDurationMinutes,
  computeTicketStayDays,
  deriveGroupTicketDisplay,
  formatDurationMinutes,
  formatTicketBaggageLabel,
  hasCheckedBaggageIncluded,
  matchesSectorPreset,
  normalizeSectorPresetParam,
  resolveAirportOptionDisplay,
  resolveAirportUtcOffsetMinutes,
  resolveDefaultSectorPreset,
  shouldDisplayDatePrices,
  sortGroupTickets,
} from "@/lib/domain/group-ticket-display"

function makeTicket(
  overrides: Partial<PublicGroupTicketDto> = {}
): PublicGroupTicketDto {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "sv-739-lhe-jed-2027-01-15",
    ticketCode: "ART-101",
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineNameSnapshot: "Saudi Arabian Airlines",
    airline: {
      id: "air-sv",
      name: "Saudi Arabian Airlines",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: false,
    },
    departureCity: null,
    outboundFlightNumber: "SV-739",
    outboundDate: "2027-01-15",
    outboundTime: "09:15:00",
    outboundArrivesNextDay: false,
    returnFlightNumber: "SV-738",
    returnDate: "2027-01-29",
    returnTime: "22:30:00",
    returnArrivesNextDay: true,
    baggageAllowance: "46+7",
    outboundBaggageKg: null,
    returnBaggageKg: null,
    mealIncluded: true,
    allowsChildren: true,
    allowsInfants: true,
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    segments: null,
    seatsPlus: false,
    totalSeats: 30,
    bookedSeats: 20,
    seatsRemaining: 10,
    status: "open",
    adultPricePkr: 168000,
    childPricePkr: 148000,
    infantPricePkr: 48000,
    isFeatured: false,
    updatedAt: new Date("2026-12-28T00:00:00.000Z"),
    ...overrides,
  }
}

describe("Spec 0076 Slice 1: group-ticket-display & DTO projections", () => {
  // covers: AC-1
  it("resolves default sector presets and backward-compatible URL aliases", () => {
    const umrahTicket = makeTicket({ category: "umrah" })
    const uaeTicket = makeTicket({
      id: "t-uae",
      category: "uae_one_way",
      isRoundTrip: false,
    })

    expect(resolveDefaultSectorPreset([umrahTicket, uaeTicket])).toBe("umrah")
    expect(resolveDefaultSectorPreset([uaeTicket])).toBe("all")
    expect(
      resolveDefaultSectorPreset([umrahTicket, uaeTicket], {
        lockedOrigin: "ISB",
        lockedDestination: "DXB",
      })
    ).toBe("all")

    expect(normalizeSectorPresetParam("uae_one_way")).toBe("uae_gulf")
    expect(normalizeSectorPresetParam("gulf_other")).toBe("uae_gulf")
    expect(normalizeSectorPresetParam("uae_gulf")).toBe("uae_gulf")
    expect(matchesSectorPreset("uae_one_way", "uae_gulf")).toBe(true)
    expect(matchesSectorPreset("gulf_other", "uae_gulf")).toBe(true)
    expect(matchesSectorPreset("ksa_one_way", "uae_gulf")).toBe(false)
  })

  // covers: AC-4
  it("computes accurate UTC-offset flight durations across PK, KSA, UAE, Turkey, and UK GMT/BST", () => {
    // LHE (UTC+5) 10:00 -> JED (UTC+3) 13:35 = 5h 35m (335 mins)
    const lheJed = computeFlightDurationMinutes({
      originCode: "LHE",
      destinationCode: "JED",
      departureDate: "2027-01-15",
      departureTime: "10:00",
      arrivalDate: "2027-01-15",
      arrivalTime: "13:35",
    })
    expect(lheJed).toBe(335)
    expect(formatDurationMinutes(lheJed)).toBe("5h 35m")

    // JED (UTC+3) 22:30 -> LHE (UTC+5) 05:15 next day = 4h 45m (285 mins)
    const jedLheOvernight = computeFlightDurationMinutes({
      originCode: "JED",
      destinationCode: "LHE",
      departureDate: "2027-01-29",
      departureTime: "22:30",
      arrivalTime: "05:15",
      arrivesNextDay: true,
    })
    expect(jedLheOvernight).toBe(285)
    expect(formatDurationMinutes(jedLheOvernight)).toBe("4h 45m")

    // ISB (UTC+5) -> IST (UTC+3)
    expect(resolveAirportUtcOffsetMinutes("IST", "2027-02-10", 600)).toBe(180)

    // UK winter GMT (+0) vs summer BST (+60)
    expect(resolveAirportUtcOffsetMinutes("LHR", "2027-01-15", 720)).toBe(0)
    expect(resolveAirportUtcOffsetMinutes("LHR", "2027-07-15", 720)).toBe(60)

    // Rejects <= 0m or > 48h corrupt timestamps
    expect(
      computeFlightDurationMinutes({
        originCode: "LHE",
        destinationCode: "JED",
        departureDate: "2027-01-15",
        departureTime: "14:00",
        arrivalDate: "2027-01-15",
        arrivalTime: "11:00",
      })
    ).toBeNull()
    expect(
      computeFlightDurationMinutes({
        originCode: "LHE",
        destinationCode: "JED",
        departureDate: "2027-01-15",
        departureTime: "10:00",
        arrivalDate: "2027-01-18",
        arrivalTime: "12:00",
      })
    ).toBeNull()
  })

  // covers: AC-4
  it("resolves city names from AIRPORT_DIRECTORY when departureCity is stripped and omits missing arrivals honestly", () => {
    const singleLegNoArrival = makeTicket({
      departureCity: null,
      isRoundTrip: false,
      returnDate: null,
      returnFlightNumber: null,
      returnTime: null,
      outboundArrivesNextDay: true,
      segments: null,
    })

    const airport = resolveAirportOptionDisplay("LHE")
    expect(airport.cityName).toBe("Lahore")
    expect(airport.label).toBe("Lahore (LHE)")

    const derived = deriveGroupTicketDisplay(singleLegNoArrival, {
      adults: 1,
      children: 0,
      infants: 0,
    })
    expect(derived.originCityName).toBe("Lahore")
    expect(derived.destinationCityName).toBe("Jeddah")
    expect(derived.outboundLeg.arrivalTime).toBeNull()
    expect(derived.outboundLeg.durationMinutes).toBeNull()
    // +1 badge MUST NOT display when arrivalTime is missing
    expect(derived.outboundLeg.arrivesNextDay).toBe(false)
    expect(derived.returnLeg).toBeNull()
    expect(derived.stayDays).toBeNull()
  })

  // covers: AC-4, AC-6
  it("derives multi-leg arrival times, +1 next-day badge, layover waits, stayDays, and baggage kg precedence", () => {
    const connectingTicket = makeTicket({
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "DXB",
      outboundBaggageKg: 30,
      returnBaggageKg: 46,
      baggageAllowance: "30+7",
      segments: {
        outbound: [
          {
            leg: 1,
            carrierIata: "EK",
            flightNumber: "EK-623",
            originCode: "LHE",
            destinationCode: "DXB",
            departureDate: "2027-01-15",
            departureTime: "03:30",
            arrivalDate: "2027-01-15",
            arrivalTime: "06:10",
            arrivesNextDay: false,
            equipment: null,
          },
          {
            leg: 2,
            carrierIata: "EK",
            flightNumber: "EK-803",
            originCode: "DXB",
            destinationCode: "JED",
            departureDate: "2027-01-15",
            departureTime: "08:40",
            arrivalDate: "2027-01-15",
            arrivalTime: "10:50",
            arrivesNextDay: false,
            equipment: null,
          },
        ],
        return: [
          {
            leg: 1,
            carrierIata: "EK",
            flightNumber: "EK-804",
            originCode: "JED",
            destinationCode: "LHE",
            departureDate: "2027-01-29",
            departureTime: "22:15",
            arrivalDate: "2027-01-30",
            arrivalTime: "05:00",
            arrivesNextDay: true,
            equipment: null,
          },
        ],
      },
    })

    const derived = deriveGroupTicketDisplay(connectingTicket, {
      adults: 2,
      children: 1,
      infants: 1,
    })

    expect(derived.outboundLeg.arrivalTime).toBe("10:50")
    // LHE 03:30 (+5 = 22:30 prev UTC) to JED 10:50 (+3 = 07:50 UTC) = 9h 20m (560m)
    expect(derived.outboundLeg.durationMinutes).toBe(560)
    expect(derived.outboundLeg.durationLabel).toBe("9h 20m")
    expect(derived.outboundLeg.segments[1]?.layoverMinutesBefore).toBe(150)
    expect(derived.outboundLeg.segments[1]?.layoverLabelBefore).toBe("2h 30m")
    expect(derived.returnLeg?.arrivalTime).toBe("05:00")
    expect(derived.returnLeg?.arrivesNextDay).toBe(true)
    expect(derived.stayDays).toBe(14)
    expect(derived.stayBucket).toBe("11_to_15")
    expect(derived.outboundTimeWindow).toBe("early_morning")
    expect(derived.baggage.isAsymmetric).toBe(true)
    expect(derived.baggage.summaryLabel).toBe("Out 30+7 kg / Ret 46+7 kg")
    expect(hasCheckedBaggageIncluded(null, 30, null)).toBe(true)
    expect(hasCheckedBaggageIncluded("30+7", 0, 0)).toBe(false)
    expect(
      formatTicketBaggageLabel("20+7", {
        outboundBaggageKg: 40,
        returnBaggageKg: 40,
        isRoundTrip: true,
      })
    ).toBe("40 kg checked + 7 kg cabin")
  })

  // covers: AC-4, AC-10
  it("copies returnArrivesNextDay and preserves baggage kg columns during deduplicatePublicGroupTickets without wholesale keys", () => {
    const primary = makeTicket({
      id: "00000000-0000-4000-8000-000000000010",
      returnTime: null,
      returnArrivesNextDay: false,
      outboundBaggageKg: 30,
      returnBaggageKg: 46,
      adultPricePkr: 165000,
    })
    const siblingWithReturnTime = makeTicket({
      id: "00000000-0000-4000-8000-000000000011",
      returnTime: "23:45:00",
      returnArrivesNextDay: true,
      adultPricePkr: 172000,
    })

    const deduped = deduplicatePublicGroupTickets([
      primary,
      siblingWithReturnTime,
    ])
    expect(deduped).toHaveLength(1)
    expect(deduped[0]?.returnTime).toBe("23:45:00")
    expect(deduped[0]?.returnArrivesNextDay).toBe(true)
    expect(deduped[0]?.outboundBaggageKg).toBe(30)
    expect(deduped[0]?.returnBaggageKg).toBe(46)

    const serializedKeys = Object.keys(deduped[0]!)
    expect(serializedKeys).not.toContain("netAdultPkr")
    expect(serializedKeys).not.toContain("supplierId")
    expect(serializedKeys).not.toContain("markupValue")
  })

  // covers: AC-3, AC-7
  it("enforces Weekly Fare price scoping, contiguous stay buckets, time windows, Airline Insights, and Best Value sorting", () => {
    expect(
      shouldDisplayDatePrices({
        preset: "all",
        selectedOrigin: "LHE",
        selectedDestination: null,
      })
    ).toBe(false)
    expect(
      shouldDisplayDatePrices({
        preset: "all",
        selectedOrigin: "LHE",
        selectedDestination: "JED",
      })
    ).toBe(true)
    expect(
      shouldDisplayDatePrices({
        preset: "umrah",
        selectedOrigin: null,
        selectedDestination: null,
      })
    ).toBe(true)

    expect(classifyStayDurationBucket(computeTicketStayDays(makeTicket({ outboundDate: "2027-01-01", returnDate: "2027-01-11" })))).toBe("up_to_10")
    expect(classifyStayDurationBucket(11)).toBe("11_to_15")
    expect(classifyStayDurationBucket(15)).toBe("11_to_15")
    expect(classifyStayDurationBucket(16)).toBe("16_to_21")
    expect(classifyStayDurationBucket(21)).toBe("16_to_21")
    expect(classifyStayDurationBucket(22)).toBe("22_plus")

    expect(classifyDepartureTimeWindow("00:15")).toBe("early_morning")
    expect(classifyDepartureTimeWindow("08:30")).toBe("morning")
    expect(classifyDepartureTimeWindow("15:45")).toBe("afternoon")
    expect(classifyDepartureTimeWindow("21:00")).toBe("evening")
    expect(classifyDepartureTimeWindow(null)).toBeNull()

    const cheapOneStop = deriveGroupTicketDisplay(
      makeTicket({
        id: "t-1stop",
        airlineNameSnapshot: "Air Arabia",
        airline: {
          id: "g9",
          name: "Air Arabia",
          iataCode: "G9",
          logoUrl: null,
          isDirectAvailable: false,
          isConnectingAvailable: true,
        },
        isDirect: false,
        stopsCount: 1,
        viaAirportCode: "SHJ",
        adultPricePkr: 152000,
        outboundDate: "2027-01-20",
      }),
      { adults: 1, children: 0, infants: 0 }
    )
    const directSlightlyHigher = deriveGroupTicketDisplay(
      makeTicket({
        id: "t-direct",
        isDirect: true,
        stopsCount: 0,
        adultPricePkr: 165000,
        outboundDate: "2027-01-18",
      }),
      { adults: 1, children: 0, infants: 0 }
    )
    const unpricedOnRequest = deriveGroupTicketDisplay(
      makeTicket({
        id: "t-zero",
        isDirect: true,
        stopsCount: 0,
        adultPricePkr: 0,
        outboundDate: "2027-01-10",
      }),
      { adults: 1, children: 0, infants: 0 }
    )
    const soldOutDirect = deriveGroupTicketDisplay(
      makeTicket({
        id: "t-sold",
        seatsRemaining: 0,
        status: "sold_out",
        adultPricePkr: 120000,
      }),
      { adults: 1, children: 0, infants: 0 }
    )

    const items = [
      unpricedOnRequest,
      cheapOneStop,
      soldOutDirect,
      directSlightlyHigher,
    ]
    const bestValue = sortGroupTickets(items, "best_value")
    expect(bestValue.map((i) => i.ticket.id)).toEqual([
      "t-direct",
      "t-1stop",
      "t-zero",
      "t-sold",
    ])

    const lowestFare = sortGroupTickets(items, "lowest_fare")
    expect(lowestFare.map((i) => i.ticket.id)).toEqual([
      "t-1stop",
      "t-direct",
      "t-zero",
      "t-sold",
    ])

    const summaries = buildSortTabSummaries(items)
    expect(summaries.best_value).toBe("PKR 165,000")
    expect(summaries.lowest_fare).toBe("PKR 152,000")
    expect(summaries.direct_first).toBe("PKR 165,000")
    expect(summaries.earliest).toContain("18 Jan")

    // Airline Insights excludes soldOutDirect
    const insights = buildAirlineInsights(items)
    expect(insights.map((i) => i.carrierKey)).toEqual(["G9", "SV"])
    expect(insights[0]?.lowestAdultPkr).toBe(152000)
    expect(insights[0]?.hasDirect).toBe(false)
    expect(insights[1]?.lowestAdultPkr).toBe(165000)
    expect(insights[1]?.hasDirect).toBe(true)

    // Schedule table slices 20 rows across groups
    const sliced = buildGroupedScheduleTableSlices(bestValue.slice(0, 3), 2)
    expect(sliced.visibleRows).toBe(2)
    expect(sliced.totalRows).toBe(3)
  })

  // covers: AC-3, AC-7
  it("unifies carriers across linked airline rows and unlinked airlineNameSnapshot rows under canonical IATA codes and local logos", () => {
    const linkedSaudia = deriveGroupTicketDisplay(
      makeTicket({
        id: "sv-linked",
        airlineNameSnapshot: "Saudia (Saudi Arabian Airlines)",
        airline: {
          id: "air-sv",
          name: "Saudia (Saudi Arabian Airlines)",
          iataCode: "SV",
          logoUrl: "/airlines/sv.png",
          isDirectAvailable: true,
          isConnectingAvailable: false,
        },
        outboundFlightNumber: "SV-739",
        adultPricePkr: 172000,
      }),
      { adults: 1, children: 0, infants: 0 }
    )

    const unlinkedSaudia = deriveGroupTicketDisplay(
      makeTicket({
        id: "sv-unlinked",
        airlineNameSnapshot: "Saudia",
        airline: null,
        outboundFlightNumber: "SV-735",
        adultPricePkr: 158000,
      }),
      { adults: 1, children: 0, infants: 0 }
    )

    expect(unlinkedSaudia.carrierKey).toBe("SV")
    expect(unlinkedSaudia.carrierIataCode).toBe("SV")
    expect(unlinkedSaudia.carrierLogoUrl).toBe("/airlines/sv.png")

    const insights = buildAirlineInsights([linkedSaudia, unlinkedSaudia])
    expect(insights).toHaveLength(1)
    expect(insights[0]).toMatchObject({
      carrierKey: "SV",
      iataCode: "SV",
      shortName: "Saudia",
      logoUrl: "/airlines/sv.png",
      lowestAdultPkr: 158000,
      flightCount: 2,
      hasDirect: true,
    })
  })
})
