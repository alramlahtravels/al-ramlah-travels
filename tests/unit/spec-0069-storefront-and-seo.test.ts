// covers: DEDUP-15, DEDUP-16, FLOW-01, FLOW-02, FLOW-04, FLOW-14, FLOW-16, FLOW-19, FLOW-20, FLOW-21, FLOW-22, FLOW-23, FLOW-24
import "../setup/hermetic-env"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  UmrahBoardFilterInput,
  UmrahBoardResultDto,
} from "@/lib/umrah/flight-matrix-engine"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return readFileSync(path.join(WEB_ROOT, relPath), "utf8")
}

const mockIndexNow = vi.hoisted(() => ({
  notifiedUrls: [] as string[],
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/group-tickets",
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("next/server", () => ({
  after: (cb: () => unknown) => {
    void cb()
  },
}))

vi.mock("next/cache", async () => {
  const actual =
    await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("@/lib/seo/indexnow", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/seo/indexnow")>(
      "@/lib/seo/indexnow"
    )
  return {
    ...actual,
    notifyIndexNow: vi.fn(async (urls: readonly string[]) => {
      mockIndexNow.notifiedUrls.push(...urls)
      return { ok: true, submitted: urls.length }
    }),
  }
})

import { clampGroupTicketInitialPassengers } from "@/components/public/group-ticket-booking-modal"
import {
  GroupTicketsExplorer,
  hasCheckedBaggageIncluded,
} from "@/components/public/group-tickets-explorer"
import { UmrahFlightBoard } from "@/components/public/umrah/umrah-flight-board"
import { UmrahPackageDetailShowcase } from "@/components/public/umrah/umrah-package-detail-showcase"
import {
  UmrahPackageCard,
  type UmrahPackageCardItem,
} from "@/components/public/umrah-package-card"
import {
  buildPublicPassengerManifestSummary,
  formatFlightStopSummary,
  formatHotelMealPlanLabel,
  formatTriStateMealLabel,
  formatTriStateMealShortLabel,
  resolveInitialUmrahRoomAndAdults,
  resolveOrderedHaramainStayDisplay,
  snapAdultsForUmrahRoomTier,
} from "@/components/seo/umrah-pricing-helpers"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { buildPopularCorridorsFromTickets } from "@/lib/seo/corridor-queries"
import {
  buildGroupTicketsHubJsonLd,
  buildUmrahPackageJsonLd,
  formatPktIsoDateTime,
} from "@/lib/seo/json-ld"
import { bucketUmrahDurationDays } from "@/lib/seo/package-redirects"
import { revalidateInventorySeoPaths } from "@/lib/seo/revalidate-public"
import {
  AIRPORT_DIRECTORY,
  ALL_PAKISTAN_GATEWAY_CITIES,
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
  resolveAnyPakistanGatewayCity,
} from "@/lib/seo/slugs"
import {
  isNationalUmrahDurationSlug,
  NATIONAL_UMRAH_DURATION_SLUGS,
  resolveLegacyNationalUmrahDurationRedirectPath,
  UMRAH_DURATION_FACETS,
} from "@/lib/seo/umrah-facets"
import { resolveMatchedTicketOffer } from "@/lib/umrah/display-formatters"
import { resolveWholeRoomMultipleValidation } from "@/lib/umrah/vendor-winner-comparator"

function makeTicketFixture(
  overrides: Partial<PublicGroupTicketDto> = {}
): PublicGroupTicketDto {
  return {
    id: "tkt-0069-1",
    slug: "fz-lhe-jed-1stop",
    ticketCode: "ART-TK-6901",
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-DXB-JED",
    airlineNameSnapshot: "Flydubai",
    airline: {
      id: "air-fz",
      name: "Flydubai",
      iataCode: "FZ",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: true,
    },
    departureCity: {
      id: "city-lhe",
      cityName: "Lahore",
      name: "Lahore",
      airportCode: "LHE",
      airportName: "Allama Iqbal International Airport",
    },
    outboundFlightNumber: "FZ392+FZ827",
    outboundDate: "2027-01-02",
    outboundTime: "23:55:00",
    returnFlightNumber: "FZ828+FZ391",
    returnDate: "2027-01-17",
    returnTime: "04:15:00",
    baggageAllowance: "30+7 KG",
    mealIncluded: null,
    allowsChildren: true,
    allowsInfants: true,
    isDirect: false,
    stopsCount: 1,
    viaAirportCode: "DXB",
    segments: {
      outbound: [
        {
          flightNumber: "FZ392",
          departureAirportCode: "LHE",
          arrivalAirportCode: "DXB",
          departureTime: "23:55",
          arrivalTime: "02:20",
        },
        {
          flightNumber: "FZ827",
          departureAirportCode: "DXB",
          arrivalAirportCode: "JED",
          departureTime: "04:10",
          arrivalTime: "06:15",
        },
      ],
      return: [],
    },
    totalSeats: 20,
    bookedSeats: 4,
    seatsRemaining: 16,
    status: "open",
    adultPricePkr: 145_000,
    childPricePkr: 132_000,
    infantPricePkr: 38_000,
    isFeatured: false,
    updatedAt: new Date("2026-12-23T00:00:00.000Z"),
    ...overrides,
  }
}

function makeOptionFixture(
  overrides: Partial<PublicFlightHotelOptionDto> = {}
): PublicFlightHotelOptionDto {
  return {
    optionCode: "OPT-6901",
    title: "Saja Al Madinah & Al Kiswah Towers",
    makkahNights: 7,
    madinahNights: 7,
    makkahHotelName: "Al Kiswah Towers",
    makkahStars: 3,
    makkahDistanceMeters: 900,
    makkahDistanceLabel: "900m Shuttle",
    makkahDistanceBand: "600m_to_1km",
    makkahRoad: "At Taysir",
    makkahIsShuttle: true,
    madinahHotelName: "Saja Al Madinah",
    madinahStars: 4,
    madinahDistanceMeters: 300,
    madinahDistanceLabel: "300m Walk",
    madinahDistanceBand: "up_to_300m",
    madinahRoad: "Markaziyah",
    madinahIsShuttle: false,
    sharingPricePkr: 0,
    quintPricePkr: 0,
    quadPricePkr: 248_000,
    triplePricePkr: 278_000,
    doublePricePkr: 318_000,
    childWithoutBedPricePkr: 175_000,
    infantPricePkr: 82_000,
    lowestPositivePricePkr: 248_000,
    lowestPositiveRoomType: "quad",
    hotelMealPlan: "breakfast",
    roomOccupancyRules: {
      doubleMultiple: 2,
      tripleMultiple: 3,
      quadMultiple: 4,
      quintMultiple: 5,
    },
    ...overrides,
  }
}

function makeFlightFixture(
  overrides: Partial<PublicFlightGroupCardDto> = {}
): PublicFlightGroupCardDto {
  const preview = overrides.previewOption ?? makeOptionFixture()
  return {
    packageId: "pkg-0069-1",
    departureId: "dep-0069-1",
    slug: "15-day-umrah-multan-fz-392-2027-01-15-abc123",
    batchCode: "ART-UF-6901",
    title: "15 Days Umrah Package from Multan",
    tier: "economy",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 7,
    madinahNights: 7,
    gatewayCode: "MUX",
    gatewayCityName: "Multan",
    arrivalAirportCode: "MED",
    returnAirportCode: "MED",
    citySequence: "madinah_makkah_madinah",
    sectorSummary: "MUX-DXB-MED / MED-DXB-MUX",
    airlineName: "Flydubai",
    airlineIataCode: "FZ",
    airlineLogoUrl: null,
    outboundFlightNumber: "FZ392+FZ827",
    outboundDate: "2027-01-15",
    outboundDepartureTime: "04:00",
    outboundArrivalTime: "09:30",
    outboundTimeWindow: "night",
    returnFlightNumber: "FZ828+FZ391",
    returnDate: "2027-01-30",
    returnDepartureTime: "14:00",
    returnArrivalTime: "22:00",
    baggageAllowance: "30kg + 7kg",
    mealIncluded: null,
    isDirect: false,
    stopsCount: 1,
    viaAirportCode: "DXB",
    segments: {
      outbound: [
        {
          flightNumber: "FZ392",
          departureAirportCode: "MUX",
          arrivalAirportCode: "DXB",
          departureTime: "04:00",
          arrivalTime: "06:10",
        },
        {
          flightNumber: "FZ827",
          departureAirportCode: "DXB",
          arrivalAirportCode: "MED",
          departureTime: "07:45",
          arrivalTime: "09:30",
        },
      ],
      return: [],
    },
    seatsRemaining: 18,
    totalSeats: 40,
    departureStatus: "open",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    totalOptionsCount: 1,
    matchingOptionsCount: 1,
    lowestMatchingPkr: 248_000,
    lowestMatchingRoomType: "quad",
    previewOption: preview,
    closestMakkahMeters: 900,
    infantPricePkr: 65_000,
    isFeatured: false,
    ...overrides,
  }
}

function makeEmptyFilters(): UmrahBoardFilterInput {
  return {
    departureCities: [],
    dateWindow: null,
    departureDateFrom: null,
    departureDateTo: null,
    roomType: "any",
    makkahDistanceBands: [],
    makkahRoads: [],
    makkahHotels: [],
    madinahDistanceBands: [],
    madinahRoads: [],
    madinahHotels: [],
    airlines: [],
    arrivalAirports: [],
    departureTimes: [],
    durations: [],
    packageMode: "all",
    hotelSearch: "",
    maxPricePkr: null,
    sort: "date_asc",
    page: 1,
    pageSize: 20,
  }
}

describe("Spec 0069 (Slice 90): SEO Truthfulness, Public Storefront, Booking & Voucher UI", () => {
  afterEach(() => {
    mockIndexNow.notifiedUrls.length = 0
    vi.clearAllMocks()
  })

  it("DEDUP-15: formats HH:MM and HH:MM:SS into valid ISO-8601 JSON-LD timestamps and preserves 1-stop & Madinah-first itineraries", () => {
    expect(formatPktIsoDateTime("2027-01-02", "23:55:00")).toBe(
      "2027-01-02T23:55:00+05:00"
    )
    expect(formatPktIsoDateTime("2027-01-02", "23:55")).toBe(
      "2027-01-02T23:55:00+05:00"
    )
    expect(formatPktIsoDateTime("2027-01-02", "5:05")).toBe(
      "2027-01-02T05:05:00+05:00"
    )
    expect(formatPktIsoDateTime("2027-01-02", "TBA")).toBe("2027-01-02")
    expect(formatPktIsoDateTime("2027-01-02", null)).toBe("2027-01-02")

    const ticket = makeTicketFixture({
      outboundDate: "2027-01-02",
      outboundTime: "23:55:00",
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "DXB",
    })
    const [, itemList] = buildGroupTicketsHubJsonLd([ticket])
    const elements = (
      itemList as {
        itemListElement: Array<{
          item: { name: string; itemOffered: { departureTime: string } }
        }>
      }
    ).itemListElement
    expect(elements[0]?.item.itemOffered.departureTime).toBe(
      "2027-01-02T23:55:00+05:00"
    )
    expect(elements[0]?.item.itemOffered.departureTime).not.toContain(":00:00+")
    expect(elements[0]?.item.name).toContain("1-Stop via DXB")

    const medFirstLd = buildUmrahPackageJsonLd({
      slug: "15-day-madinah-first",
      title: "15 Days Madinah First Umrah",
      durationDays: 15,
      makkahNights: 7,
      madinahNights: 7,
      makkahHotelName: "Al Kiswah Towers",
      madinahHotelName: "Saja Al Madinah",
      quadPricePkr: 248_000,
      arrivalAirportCode: "MED",
      citySequence: "madinah_makkah",
    })
    const stops = (
      medFirstLd.itinerary as {
        itemListElement: Array<{ position: number; item: { name: string } }>
      }
    ).itemListElement
    expect(stops[0]?.item.name).toContain("Madinah")
    expect(stops[1]?.item.name).toContain("Makkah")
  })

  it("DEDUP-16: covers missing airports, DGK/RYK gateways, 28-days spoke, zero duration facet holes, real isDirect/final-dest corridors, and regional IndexNow", () => {
    for (const code of [
      "HAS",
      "ABT",
      "RKT",
      "AAN",
      "FJR",
      "SLL",
      "OHS",
      "GWD",
      "SKZ",
      "BHV",
      "IST",
      "BHX",
      "EDI",
      "DGK",
      "RYK",
    ]) {
      expect(AIRPORT_DIRECTORY[code]).toBeDefined()
    }

    expect(ALL_PAKISTAN_GATEWAY_CITY_SLUGS).toContain("dera-ghazi-khan")
    expect(ALL_PAKISTAN_GATEWAY_CITY_SLUGS).toContain("rahim-yar-khan")
    expect(ALL_PAKISTAN_GATEWAY_CITIES["dera-ghazi-khan"].airportCode).toBe(
      "DGK"
    )
    expect(ALL_PAKISTAN_GATEWAY_CITIES["rahim-yar-khan"].airportCode).toBe(
      "RYK"
    )
    expect(resolveAnyPakistanGatewayCity("DGK")?.slug).toBe("dera-ghazi-khan")
    expect(resolveAnyPakistanGatewayCity("from-rahim-yar-khan")?.airportCode).toBe(
      "RYK"
    )

    // National 28-days spoke + zero duration holes across 5..30 days
    expect(NATIONAL_UMRAH_DURATION_SLUGS).toContain("28-days")
    expect(isNationalUmrahDurationSlug("28-days")).toBe(true)
    expect(resolveLegacyNationalUmrahDurationRedirectPath("28-day")).toBe(
      "/umrah-packages/28-days"
    )
    expect(resolveLegacyNationalUmrahDurationRedirectPath("30-days")).toBe(
      "/umrah-packages/28-days"
    )
    for (let day = 5; day <= 30; day += 1) {
      const matchedFacet = UMRAH_DURATION_FACETS.find(
        (f) => day >= f.minDays && day <= f.maxDays
      )
      expect(matchedFacet).toBeDefined()
      expect(bucketUmrahDurationDays(day)).toMatch(/^(7d|10d|15d|21d|28d)$/)
    }

    // Real DB isDirect + 1-stop final destination resolution (never DXB transit hub)
    const oneStopTicket = makeTicketFixture({
      originCode: "LHE",
      destinationCode: "DXB", // stale transit hub should be overridden by final segment JED
      isDirect: false,
      stopsCount: 1,
      airline: {
        id: "air-fz",
        name: "Flydubai",
        iataCode: "FZ",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: true,
      },
    })
    const corridors = buildPopularCorridorsFromTickets([oneStopTicket])
    expect(corridors).toHaveLength(1)
    expect(corridors[0]?.destCode).toBe("JED")
    expect(corridors[0]?.routeSlug).toBe("lahore-to-jeddah")
    expect(corridors[0]?.isDirectAvailable).toBe(false)

    // Regional city hubs + 28-days + mutated corridors dispatched to IndexNow
    revalidateInventorySeoPaths({
      packagesMutated: true,
      ticketsMutated: true,
      corridorSlugs: ["peshawar-to-ras-al-khaimah"],
    })
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/umrah-packages/28-days"
    )
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/umrah-packages/from-multan"
    )
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/umrah-packages/from-sialkot"
    )
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/umrah-packages/from-faisalabad"
    )
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/umrah-packages/from-peshawar"
    )
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/umrah-packages/from-quetta"
    )
    expect(mockIndexNow.notifiedUrls).toContain(
      "https://alramlahtravels.com/group-tickets/peshawar-to-ras-al-khaimah"
    )

    // Verify corridor page sets, carriers, and sitemap limits
    const corridorRouteSrc = readWebFile(
      "app/(public)/group-tickets/[route]/page.tsx"
    )
    for (const token of [
      '"HAS"',
      '"ABT"',
      '"RKT"',
      '"AAN"',
      '"FJR"',
      '"SLL"',
      '"OHS"',
      "Riyadh Air (RX)",
      "flyadeal (F3)",
      "Gulf Air (GF)",
      "Oman Air (WY)",
    ]) {
      expect(corridorRouteSrc).toContain(token)
    }
    const sitemapSrc = readWebFile("app/sitemap.ts")
    expect(sitemapSrc).toContain("getPopularPublicTicketCorridors(500)")
  })

  it("FLOW-01, FLOW-02, FLOW-19, FLOW-23 & DEDUP-14: enforces Adult-Only guards, backup failover, baggage check, 1-stop badge, and tri-state meals on Group Tickets", () => {
    expect(hasCheckedBaggageIncluded("-KG Baggage")).toBe(false)
    expect(hasCheckedBaggageIncluded("0+7 KG")).toBe(false)
    expect(hasCheckedBaggageIncluded("Hand Carry Only")).toBe(false)
    expect(hasCheckedBaggageIncluded("20+7 KG")).toBe(true)
    expect(hasCheckedBaggageIncluded("30 Kg")).toBe(true)

    expect(formatTriStateMealLabel(true)).toBe("In-Flight Meal Included")
    expect(formatTriStateMealLabel(false)).toBe("Meal Optional / Excluded")
    expect(formatTriStateMealLabel(null)).toBe(
      "Airline Meal Policy / On Request"
    )
    expect(formatTriStateMealShortLabel(null)).toBe("Meal Policy / On Request")

    expect(
      clampGroupTicketInitialPassengers(
        { adults: 2, children: 2, infants: 1 },
        10,
        { allowsChildren: false, allowsInfants: false }
      )
    ).toEqual({ adults: 2, children: 0, infants: 0 })

    // Adult-Only primary fails over to family-eligible backup when children > 0
    const adultOnlyWithBackup = makeTicketFixture({
      id: "tkt-adult-only",
      allowsChildren: false,
      allowsInfants: false,
      hasChildFriendlyBackup: true,
      backupOffers: [
        {
          ticketId: "tkt-family-backup",
          ticketCode: "ART-TK-6999",
          seatsRemaining: 12,
          totalSeats: 20,
          adultPricePkr: 152_000,
          childPricePkr: 130_000,
          infantPricePkr: 35_000,
          baggageAllowance: "30+7 KG",
          mealIncluded: true,
          allowsChildren: true,
          allowsInfants: true,
          isDirect: false,
          stopsCount: 1,
          viaAirportCode: "DXB",
        },
      ],
    })
    const matchedFamily = resolveMatchedTicketOffer(adultOnlyWithBackup, 3, {
      children: 1,
      infants: 0,
    })
    expect(matchedFamily.eligible).toBe(true)
    expect(matchedFamily.isBackup).toBe(true)
    expect(matchedFamily.ticketId).toBe("tkt-family-backup")

    const strictAdultOnly = makeTicketFixture({
      id: "tkt-strict-adult",
      allowsChildren: false,
      allowsInfants: false,
      mealIncluded: null,
      backupOffers: [],
    })
    const blockedChild = resolveMatchedTicketOffer(strictAdultOnly, 2, {
      children: 1,
    })
    expect(blockedChild.eligible).toBe(false)
    expect(blockedChild.ineligibilityReason).toBe("adult_only_children")

    const explorerHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets: [strictAdultOnly],
        agencyWhatsapp: DEFAULT_COMPANY_INFO.primaryWhatsapp,
      })
    )
    expect(explorerHtml).toContain("Adults Only (12+)")
    expect(explorerHtml).toContain("1-Stop via DXB")
    expect(explorerHtml).toContain("Airline Meal Policy / On Request")
    expect(explorerHtml).toContain("Not Eligible (Adults Only)")
    expect(explorerHtml).not.toContain("Meal Optional / Excluded")
  })

  it("FLOW-04, FLOW-19, FLOW-20, FLOW-22, FLOW-24: smart zero-sharing default, whole-room multiples, Madinah-first order, 1-stop badges, CWB stepper & preview infant rate", () => {
    const zeroSharingSetup = resolveInitialUmrahRoomAndAdults({
      tiers: [
        { key: "sharing", price: 0 },
        { key: "quint", price: 0 },
        { key: "quad", price: 248_000 },
        { key: "triple", price: 278_000 },
        { key: "double", price: 318_000 },
      ],
      preferredRoomType: null,
      preferredAdults: 2,
      childrenWithBed: 0,
      roomOccupancyRules: {
        doubleMultiple: 2,
        tripleMultiple: 3,
        quadMultiple: 4,
        quintMultiple: 5,
      },
    })
    expect(zeroSharingSetup).toEqual({ roomType: "quad", adults: 4 })
    expect(
      resolveWholeRoomMultipleValidation("quad", zeroSharingSetup.adults, {
        quadMultiple: 4,
      }).valid
    ).toBe(true)

    expect(
      snapAdultsForUmrahRoomTier({
        roomType: "triple",
        desiredAdults: 4,
        childrenWithBed: 0,
        roomOccupancyRules: { tripleMultiple: 3 },
      })
    ).toBe(6)

    expect(formatHotelMealPlanLabel("half_board")).toBe("Half Board (HB)")

    const stopSummary = formatFlightStopSummary({
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "MCT",
    })
    expect(stopSummary.isDirect).toBe(false)
    expect(stopSummary.badgeLabel).toBe("1-Stop via MCT")

    const medFirstOrder = resolveOrderedHaramainStayDisplay({
      arrivalAirportCode: "MED",
      citySequence: "madinah_makkah_madinah",
      stays: [
        { city: "madinah", nights: 5 },
        { city: "makkah", nights: 5 },
        { city: "madinah", nights: 4 },
      ],
      makkahNights: 5,
      madinahNights: 9,
      packageMode: "with_flight",
    })
    expect(medFirstOrder.startsInMadinah).toBe(true)
    expect(medFirstOrder.cityOrder).toEqual(["madinah", "makkah"])
    expect(medFirstOrder.sequencePill).toBe("MAD → MAK → MAD")
    expect(medFirstOrder.arrivalAirportCode).toBe("MED")

    // UmrahPackageCard: zero hardcoded JED, true MED + 1-Stop + Madinah-first order
    const cardPkg: UmrahPackageCardItem = {
      id: "pkg-card-med",
      slug: "15-day-multan-med-first",
      title: "15 Days Madinah First Umrah from Multan",
      tier: "silver",
      packageMode: "with_flight",
      citySequence: "madinah_makkah",
      durationDays: 15,
      makkahNights: 7,
      madinahNights: 7,
      quadPricePkr: 248_000,
      triplePricePkr: 278_000,
      doublePricePkr: 318_000,
      makkahHotel: { name: "Al Kiswah Towers", starRating: 3 },
      madinahHotel: { name: "Saja Al Madinah", starRating: 4 },
      departures: [
        {
          id: "dep-card-1",
          batchCode: "ART-UF-6902",
          departureDate: "2099-02-10",
          returnDate: "2099-02-25",
          totalSeats: 20,
          bookedSeats: 4,
          status: "open",
          departureCity: { cityName: "Multan", airportCode: "MUX" },
          arrivalAirportCode: "MED",
          isDirect: false,
          stopsCount: 1,
          viaAirportCode: "MCT",
        },
      ],
    }
    const cardHtml = renderToStaticMarkup(
      React.createElement(UmrahPackageCard, { pkg: cardPkg })
    )
    expect(cardHtml).toContain("MUX")
    expect(cardHtml).toContain("MED")
    expect(cardHtml).toContain("1-Stop via MCT")
    expect(cardHtml).toContain("MAD → MAK")
    expect(cardHtml.indexOf("Madinah (")).toBeLessThan(
      cardHtml.indexOf("Makkah (")
    )

    // UmrahFlightBoard: preview option infant rate (PKR 82,000) beats stale lead flight.infantPricePkr (PKR 65,000)
    const flight = makeFlightFixture({ infantPricePkr: 65_000 })
    const boardData: UmrahBoardResultDto = {
      dateStrip: [],
      facets: {
        departureCities: [],
        makkahDistanceBands: [],
        makkahRoads: [],
        makkahHotels: [],
        madinahDistanceBands: [],
        madinahRoads: [],
        madinahHotels: [],
        airlines: [],
        arrivalAirports: [],
        departureTimes: [],
        durations: [],
      },
      flights: [flight],
      totalFlights: 1,
      totalMatchingCombinations: 1,
      totalAllFlights: 1,
      page: 1,
      pageSize: 20,
      hasMore: false,
      updatedAtIso: "2026-12-23T00:00:00.000Z",
    }
    const boardHtml = renderToStaticMarkup(
      React.createElement(UmrahFlightBoard, {
        initialBoard: boardData,
        initialFilters: makeEmptyFilters(),
        agencyWhatsapp: DEFAULT_COMPANY_INFO.primaryWhatsapp,
      })
    )
    expect(boardHtml).toContain("1-Stop via DXB")
    expect(boardHtml).toContain("Infant PKR 82,000")
    expect(boardHtml).not.toContain("Infant PKR 65,000")

    // UmrahPackageDetailShowcase: CWB stepper, 1-stop routing, Madinah-first, tier-winner hotelMealPlan
    const showcaseHtml = renderToStaticMarkup(
      React.createElement(UmrahPackageDetailShowcase, {
        pkgTitle: flight.title,
        tierLabel: "Value Saver Economy",
        initialFlight: flight,
        options: [flight.previewOption!],
        dynamicServiceInclusions: ["Saudi E-Visa", "Ground Transfers"],
        giftedInclusions: [],
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        agencyWhatsapp: DEFAULT_COMPANY_INFO.primaryWhatsapp,
        agencyPhone: DEFAULT_COMPANY_INFO.primaryWhatsapp,
        backHubHref: "/umrah-packages/from-multan",
        backHubLabel: "From Multan",
      })
    )
    expect(showcaseHtml).toContain("1-Stop via DXB")
    expect(showcaseHtml).toContain("Children (No Bed)")
    expect(showcaseHtml).toContain("Daily Breakfast (BB)")
    expect(showcaseHtml).toContain("Madinah-First Entry via Madinah (MED)")
    expect(showcaseHtml.indexOf("Madinah Stay")).toBeLessThan(
      showcaseHtml.indexOf("Makkah Stay")
    )
  })

  it("FLOW-14, FLOW-16, FLOW-20 & FLOW-21: verifies planner madinah_makkah_madinah, tracker issuance-hold/expired guidance, and voucher Land-Only/issuance-hold guards", () => {
    const citySeqSrc = readWebFile("components/planner/city-sequence-module.tsx")
    const plannerCtxSrc = readWebFile("components/planner/planner-context.tsx")
    expect(citySeqSrc).toContain('"madinah_makkah_madinah"')
    expect(citySeqSrc).toContain("Madinah → Makkah → Madinah")
    expect(plannerCtxSrc).toContain('"madinah_makkah_madinah"')

    const trackerSrc = readWebFile("components/public/status-tracker.tsx")
    expect(trackerSrc).toContain('app.voucherGateState === "awaiting_supplier_issuance"')
    expect(trackerSrc).toContain("Approved · Confirming Airline &amp; Hotel Issuance")
    expect(trackerSrc).toContain("DEPARTURE_EXPIRED")
    expect(trackerSrc).toContain("TICKET_EXPIRED")
    expect(trackerSrc).toContain("Rebook on Next Departure (WhatsApp)")

    const voucherSrc = readWebFile("app/(public)/voucher/[token]/page.tsx")
    expect(voucherSrc).toContain('resolved.reason === "awaiting_supplier_issuance"')
    expect(voucherSrc).toContain("Approved · Confirming Airline &amp; Hotel Issuance")
    expect(voucherSrc).toContain("Land-Only Arrival &amp; Own-Flight Details")
    expect(voucherSrc).not.toContain('formatDisplayDate(app.ksaArrivalDate, "Scheduled")')
  })

  it("FLOW-19 & DEDUP-16 regression: parses canonical originCode/destinationCode segments first in formatFlightStopSummary and resolveFinalTicketDestinationCode", () => {
    const canonicalSegments = {
      outbound: [
        {
          leg: 1,
          carrierIata: "WY",
          flightNumber: "WY344",
          originCode: "LHE",
          destinationCode: "MCT",
          departureDate: "2027-01-15",
          departureTime: "04:00",
          arrivalDate: "2027-01-15",
          arrivalTime: "06:15",
          arrivesNextDay: false,
          equipment: null,
        },
        {
          leg: 2,
          carrierIata: "WY",
          flightNumber: "WY675",
          originCode: "MCT",
          destinationCode: "JED",
          departureDate: "2027-01-15",
          departureTime: "08:30",
          arrivalDate: "2027-01-15",
          arrivalTime: "10:45",
          arrivesNextDay: false,
          equipment: null,
        },
      ],
      return: [
        {
          leg: 1,
          carrierIata: "WY",
          flightNumber: "WY676",
          originCode: "JED",
          destinationCode: "MCT",
          departureDate: "2027-01-30",
          departureTime: "13:00",
          arrivalDate: "2027-01-30",
          arrivalTime: "17:05",
          arrivesNextDay: false,
          equipment: null,
        },
        {
          leg: 2,
          carrierIata: "WY",
          flightNumber: "WY343",
          originCode: "MCT",
          destinationCode: "LHE",
          departureDate: "2027-01-30",
          departureTime: "21:10",
          arrivalDate: "2027-01-31",
          arrivalTime: "01:25",
          arrivesNextDay: true,
          equipment: null,
        },
      ],
    }

    // Even when isDirect/stopsCount/viaAirportCode are omitted, canonical originCode/destinationCode segments infer 1-Stop via MCT
    const summary = formatFlightStopSummary({ segments: canonicalSegments })
    expect(summary.isDirect).toBe(false)
    expect(summary.stopsCount).toBe(1)
    expect(summary.viaCode).toBe("MCT")
    expect(summary.badgeLabel).toBe("1-Stop via MCT")
    expect(summary.outboundLegs).toHaveLength(2)
    expect(summary.outboundLegs[0]).toMatchObject({
      from: "LHE",
      to: "MCT",
      flightNumber: "WY344",
    })
    expect(summary.outboundLegs[1]).toMatchObject({
      from: "MCT",
      to: "JED",
      flightNumber: "WY675",
    })
    expect(summary.returnLegs).toHaveLength(2)
    expect(summary.returnLegs[1]).toMatchObject({
      from: "MCT",
      to: "LHE",
      flightNumber: "WY343",
    })

    // Canonical originCode/destinationCode takes precedence over legacy departureAirportCode/arrivalAirportCode
    const precedenceSummary = formatFlightStopSummary({
      segments: {
        outbound: [
          {
            originCode: "ISB",
            destinationCode: "SHJ",
            departureAirportCode: "LHE",
            arrivalAirportCode: "DXB",
            flightNumber: "G9553",
          },
          {
            originCode: "SHJ",
            destinationCode: "MED",
            departureAirportCode: "DXB",
            arrivalAirportCode: "JED",
            flightNumber: "G9171",
          },
        ],
      },
    })
    expect(precedenceSummary.viaCode).toBe("SHJ")
    expect(precedenceSummary.outboundLegs[0]?.from).toBe("ISB")
    expect(precedenceSummary.outboundLegs[1]?.to).toBe("MED")

    // Corridor resolver reads canonical lastSeg.destinationCode first so stale transit hub MCT resolves to JED
    const canonicalTicket = makeTicketFixture({
      originCode: "LHE",
      destinationCode: "MCT",
      sector: "LHE-MCT-JED",
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "MCT",
      segments: canonicalSegments,
    })
    const corridors = buildPopularCorridorsFromTickets([canonicalTicket])
    expect(corridors).toHaveLength(1)
    expect(corridors[0]?.destCode).toBe("JED")
    expect(corridors[0]?.routeSlug).toBe("lahore-to-jeddah")
    expect(corridors[0]?.isDirectAvailable).toBe(false)
  })

  it("FLOW-04 & FLOW-12 regression: never double-counts childrenWithoutBed and separates Hotel Beds vs Flight/Coach Seats on Public Voucher & Status Tracker", () => {
    const withFlightMixed = buildPublicPassengerManifestSummary({
      adults: 2,
      children: 2,
      childrenWithoutBed: 1,
      infants: 1,
      totalPassportCount: 5,
      source: "group_booking",
      includeFlights: true,
      includeHotels: true,
      packageMode: "with_flight",
    })
    expect(withFlightMixed).toMatchObject({
      adults: 2,
      childrenTotal: 2,
      childrenWithBed: 1,
      childrenWithoutBed: 1,
      infants: 1,
      totalPassports: 5,
      hotelBeds: 3,
      flightOrCoachSeats: 4,
      isLandOnly: false,
      isTicketBooking: false,
      partyBreakdownText: "2 Adults, 1 Child w/ Bed, 1 Child w/o Bed, 1 Infant",
      capacitySummaryText: "3 Hotel Beds · 4 Flight/Coach Seats",
    })

    // All children are CWB -> zero children with bed, zero double counting
    const allCwb = buildPublicPassengerManifestSummary({
      adults: 2,
      children: 1,
      childrenWithoutBed: 1,
      infants: 0,
      source: "group_booking",
      includeFlights: true,
      includeHotels: true,
      packageMode: "with_flight",
    })
    expect(allCwb.childrenWithBed).toBe(0)
    expect(allCwb.hotelBeds).toBe(2)
    expect(allCwb.flightOrCoachSeats).toBe(3)
    expect(allCwb.partyBreakdownText).toBe("2 Adults, 1 Child w/o Bed")
    expect(allCwb.capacitySummaryText).toBe("2 Hotel Beds · 3 Flight/Coach Seats")

    // Land-Only booking omits Flight/Coach Seats completely and shows Hotel Beds only
    const landOnly = buildPublicPassengerManifestSummary({
      adults: 2,
      children: 2,
      childrenWithoutBed: 1,
      infants: 1,
      totalPassportCount: 5,
      source: "group_booking",
      includeFlights: false,
      includeHotels: true,
      packageMode: "land_only",
    })
    expect(landOnly.isLandOnly).toBe(true)
    expect(landOnly.hotelBeds).toBe(3)
    expect(landOnly.flightOrCoachSeats).toBe(0)
    expect(landOnly.capacitySummaryText).toBe("3 Hotel Beds")
    expect(landOnly.capacitySummaryText).not.toContain("Seat")

    // Group Ticket shows Flight Seats only (zero Hotel Beds)
    const ticketOnly = buildPublicPassengerManifestSummary({
      adults: 2,
      children: 1,
      childrenWithoutBed: 0,
      infants: 1,
      source: "group_ticket",
      includeFlights: true,
      includeHotels: false,
      hasGroupTicket: true,
    })
    expect(ticketOnly.hotelBeds).toBe(0)
    expect(ticketOnly.flightOrCoachSeats).toBe(3)
    expect(ticketOnly.partyBreakdownText).toBe("2 Adults, 1 Child, 1 Infant")
    expect(ticketOnly.capacitySummaryText).toBe("3 Flight Seats")

    // Both Public Voucher and Status Tracker wire buildPublicPassengerManifestSummary and no longer print double-counted children or ambiguous Beds/Seats
    const voucherSrc = readWebFile("app/(public)/voucher/[token]/page.tsx")
    const trackerSrc = readWebFile("components/public/status-tracker.tsx")
    expect(voucherSrc).toContain("buildPublicPassengerManifestSummary")
    expect(voucherSrc).not.toContain("app.bedAndSeatCount")
    expect(trackerSrc).toContain("buildPublicPassengerManifestSummary")
    expect(trackerSrc).not.toContain("app.bedAndSeatCount")
  })

  it("increments (+1) overnight arrival calendar dates, masks legacy ART-SAER batch codes at render, and avoids mismatched duration back-pill labels", () => {
    const overnightFlight: PublicFlightGroupCardDto = {
      packageId: "pkg-overnight-01",
      departureId: "dep-overnight-01",
      slug: "14-day-umrah-lahore-pf-716-2027-01-01",
      batchCode: "ART-SAER-FLIGHT-PORTAL-6A47F-98EA52EA",
      title: "14 Days Umrah Package Economy from Lahore",
      tier: "economy",
      packageMode: "with_flight",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 7,
      gatewayCode: "LHE",
      gatewayCityName: "Lahore",
      arrivalAirportCode: "JED",
      returnAirportCode: "JED",
      sectorSummary: "LHE-JED-LHE",
      airlineName: "AirSial",
      airlineIataCode: "PF",
      airlineLogoUrl: null,
      outboundFlightNumber: "PF716",
      outboundDate: "2027-01-01",
      outboundDepartureTime: "21:20",
      outboundArrivalTime: "01:35",
      outboundArrivesNextDay: true,
      outboundTimeWindow: "evening",
      returnFlightNumber: "PF717",
      returnDate: "2027-01-15",
      returnDepartureTime: "02:50",
      returnArrivalTime: "09:55",
      returnArrivesNextDay: false,
      baggageAllowance: "Out: 20 KG · Ret: 30 KG",
      mealIncluded: true,
      isDirect: true,
      stopsCount: 0,
      seatsRemaining: 1,
      totalSeats: 10,
      departureStatus: "filling_fast",
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: false,
      giftedInclusions: [],
      totalOptionsCount: 1,
      matchingOptionsCount: 1,
      lowestMatchingPkr: 302233,
      lowestMatchingRoomType: "sharing",
      previewOption: {
        optionCode: "OPT-OVERNIGHT-01",
        title: "Qaseed Al Khair & Rou Khair",
        makkahNights: 7,
        madinahNights: 7,
        makkahHotelName: "Qaseed Al Khair",
        makkahStars: 3,
        makkahDistanceMeters: 650,
        makkahDistanceLabel: "650m Shuttle",
        makkahDistanceBand: "shuttle",
        makkahRoad: null,
        makkahIsShuttle: true,
        makkahHotelId: "h-mak-1",
        makkahHotelImageUrl: null,
        makkahGoogleMapsUrl: null,
        madinahHotelName: "Rou Khair",
        madinahStars: 3,
        madinahDistanceMeters: 400,
        madinahDistanceLabel: "400m Haram",
        madinahDistanceBand: "300_to_600m",
        madinahRoad: null,
        madinahIsShuttle: false,
        madinahHotelId: "h-mad-1",
        madinahHotelImageUrl: null,
        madinahGoogleMapsUrl: null,
        seatsRemaining: 1,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        mealIncluded: true,
        baggageAllowance: "Out: 20 KG · Ret: 30 KG",
        sourcePackageId: "pkg-overnight-01",
        sourceDepartureId: "dep-overnight-01",
        sharingPricePkr: 302233,
        quintPricePkr: 0,
        quadPricePkr: 315181,
        triplePricePkr: 335708,
        doublePricePkr: 377808,
        childWithoutBedPricePkr: 252025,
        infantPricePkr: 72230,
        lowestPositivePricePkr: 302233,
        lowestPositiveRoomType: "sharing",
      },
      closestMakkahMeters: 650,
      infantPricePkr: 72230,
      isFeatured: false,
    }

    const html = renderToStaticMarkup(
      React.createElement(UmrahPackageDetailShowcase, {
        pkgTitle: "14 Days Umrah Package Economy From lahore (Jeddah)",
        tierLabel: "Value Saver Economy",
        initialFlight: overnightFlight,
        options: [overnightFlight.previewOption!],
        dynamicServiceInclusions: ["Saudi E-Visa", "Ground Transfers"],
        giftedInclusions: [],
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        agencyWhatsapp: DEFAULT_COMPANY_INFO.primaryWhatsapp,
        agencyPhone: DEFAULT_COMPANY_INFO.primaryWhatsapp,
        backHubHref: "/umrah-packages/from-lahore",
        backHubLabel: "All Packages from Lahore",
      })
    )

    // Lowercase vendor city name normalized to Title Case in H1
    expect(html).toContain("14 Days Umrah Package Economy From Lahore (Jeddah)")
    expect(html).not.toContain("From lahore")
    // Departure shows 1 Jan 2027, (+1) Arrival increments cleanly to 2 Jan 2027
    expect(html).toContain("Fri, 1 Jan 2027")
    expect(html).toContain("Sat, 2 Jan 2027")
    // Legacy vendor batch code is neutralized on render with zero SAER/PORTAL leak
    expect(html).toContain("ART-UF-98EA52EA")
    expect(html).not.toContain("SAER")
    expect(html).not.toContain("PORTAL")

    // Detail page guards back-pill label against bucket mismatch (e.g. 14d vs 15d facet)
    const slugPageSrc = readWebFile("app/(public)/umrah-packages/[slug]/page.tsx")
    expect(slugPageSrc).toContain("hasExactDurationFacetMatch")
    expect(slugPageSrc).toContain("All Packages from ${primaryGatewayInfo.cityName}")
  })
})
