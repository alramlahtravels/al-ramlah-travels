// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
import "../setup/hermetic-env"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

const mockState = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  matrixFlights: [] as Array<Record<string, unknown>>,
}))

vi.mock("next/navigation", () => ({
  usePathname: () => "/umrah-packages/15-days",
  useSearchParams: () => mockState.searchParams,
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

vi.mock("@/lib/umrah/flight-matrix-engine", () => ({
  getPublicUmrahMatrixSnapshot: async () => ({
    flights: mockState.matrixFlights,
    totalFlights: mockState.matrixFlights.length,
    generatedAtIso: "2026-12-20T00:00:00.000Z",
    isSlimFallback: false,
    isDegradedFallback: false,
  }),
  getPublicUmrahMatrixIndexEntries: async () => [],
  queryPublicUmrahFlightBoard: async () => ({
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
    flights: [],
    totalFlights: 0,
    totalMatchingCombinations: 0,
    totalAllFlights: 0,
    page: 1,
    pageSize: 20,
    hasMore: false,
    updatedAtIso: "2026-12-20T00:00:00.000Z",
  }),
}))

vi.mock("@/lib/seo/public-queries", () => ({
  getPublicGroupPackagesSummary: async () => [],
  getPublicHotelsCatalog: async () => [],
}))

import { UmrahFlightBoard } from "@/components/public/umrah/umrah-flight-board"
import {
  buildProductJsonLd,
  UmrahFacetSpokeView,
} from "@/components/seo/umrah-facet-spoke-view"
import {
  buildNationalDurationJsonLd,
  UmrahNationalDurationSpokeView,
} from "@/components/seo/umrah-national-duration-spoke-view"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import type { PublicHotelDto } from "@/lib/seo/public-queries"
import { ALL_PAKISTAN_GATEWAY_CITIES } from "@/lib/seo/slugs"
import {
  getNationalUmrahDurationPageData,
  getUmrahFacetPageData,
  NATIONAL_UMRAH_DURATION_SLUGS,
  UMRAH_DURATION_FACETS,
  type NationalUmrahDurationPageData,
  type UmrahFacetPageData,
} from "@/lib/seo/umrah-facets"
import type {
  PublicFlightGroupCardDto,
  UmrahBoardFilterInput,
  UmrahBoardResultDto,
} from "@/lib/umrah/flight-matrix-engine"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return readFileSync(path.join(WEB_ROOT, relPath), "utf8")
}

function extractJsonLdScripts(html: string): Array<Record<string, unknown>> {
  const regex =
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
  const results: Array<Record<string, unknown>> = []
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    const raw = (match[1] ?? "").trim()
    if (!raw) continue
    results.push(JSON.parse(raw) as Record<string, unknown>)
  }
  return results
}

function makeFlightCard(
  overrides: Partial<PublicFlightGroupCardDto> = {}
): PublicFlightGroupCardDto {
  return {
    packageId: "pkg-slice81-1",
    departureId: "dep-slice81-1",
    slug: "15-day-umrah-lahore-sv-735-2027-01-15-abcdef",
    batchCode: "ART-SV735-01",
    title: "15 Days Umrah Package from Lahore via Saudia",
    tier: "economy",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 7,
    madinahNights: 7,
    gatewayCode: "LHE",
    gatewayCityName: "Lahore",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "LHE-JED / MED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    airlineLogoUrl: null,
    outboundFlightNumber: "SV-735",
    outboundDate: "2027-01-15",
    outboundDepartureTime: "04:00",
    outboundArrivalTime: "08:00",
    outboundTimeWindow: "night",
    returnFlightNumber: "SV-736",
    returnDate: "2027-01-30",
    returnDepartureTime: "14:00",
    returnArrivalTime: "21:00",
    baggageAllowance: "30kg + 7kg",
    mealIncluded: true,
    isDirect: true,
    seatsRemaining: 18,
    totalSeats: 40,
    departureStatus: "open",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    totalOptionsCount: 1,
    matchingOptionsCount: 1,
    lowestMatchingPkr: 248000,
    lowestMatchingRoomType: "quad",
    previewOption: {
      optionCode: "OPT-SLICE811",
      title: "Al Kiswah Towers & Saja Al Madinah",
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
      sharingPricePkr: 240000,
      quintPricePkr: 245000,
      quadPricePkr: 248000,
      triplePricePkr: 278000,
      doublePricePkr: 318000,
      childWithoutBedPricePkr: 175000,
      infantPricePkr: 75000,
      lowestPositivePricePkr: 240000,
      lowestPositiveRoomType: "sharing",
    },
    closestMakkahMeters: 900,
    infantPricePkr: 75000,
    isFeatured: true,
    ...overrides,
  }
}

function makeEmptyFilters(
  overrides: Partial<UmrahBoardFilterInput> = {}
): UmrahBoardFilterInput {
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
    ...overrides,
  }
}

function makeBoardData(
  flights: PublicFlightGroupCardDto[],
  durationsFacet: UmrahBoardResultDto["facets"]["durations"] = []
): UmrahBoardResultDto {
  return {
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
      durations: durationsFacet,
    },
    flights,
    totalFlights: flights.length,
    totalMatchingCombinations: flights.reduce(
      (sum, f) => sum + f.matchingOptionsCount,
      0
    ),
    totalAllFlights: flights.length,
    page: 1,
    pageSize: 20,
    hasMore: false,
    updatedAtIso: "2026-12-20T00:00:00.000Z",
  }
}

function makeHotelDto(overrides: Partial<PublicHotelDto>): PublicHotelDto {
  return {
    id: "hotel-default",
    name: "Default Haram Hotel",
    city: "makkah",
    starRating: 5,
    distanceMeters: 150,
    distanceLabel: "150 m",
    accessType: "walking",
    imageUrl: "https://media.alramlahtravels.com/hotels/makkah-real.jpg",
    galleryUrls: [],
    amenities: [],
    allowsSharedRooms: true,
    allowsPrivateRooms: true,
    availableRoomTypes: ["double", "triple", "quad"],
    offersDining: true,
    availableMealPlans: ["breakfast"],
    mealsAvailable: true,
    validFrom: null,
    validUntil: null,
    locationNotes: "Abraj Al Bait",
    isVerified: true,
    googleMapsUrl: "https://maps.google.com/?q=Makkah",
    latitude: 21.4225,
    longitude: 39.8262,
    isFeatured: true,
    sortOrder: 0,
    updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    ...overrides,
  }
}

function makeNationalData(options: {
  slug: "7-days" | "15-days"
  matchingFlightsCount: number
  lowestQuadPkr: number | null
  highestPkr: number | null
  gatewayBreakdown?: NationalUmrahDurationPageData["gatewayBreakdown"]
}): NationalUmrahDurationPageData {
  const facet = UMRAH_DURATION_FACETS.find((f) => f.slug === options.slug)!
  const flights = options.matchingFlightsCount > 0 ? [makeFlightCard()] : []
  const lockedDurations =
    options.slug === "15-days" ? [13, 14, 15, 16] : [5, 6, 7, 8]

  return {
    facet,
    canonicalPath: `/umrah-packages/${facet.slug}`,
    canonicalUrl: `https://alramlahtravels.com/umrah-packages/${facet.slug}`,
    h1: `${facet.label} Umrah Packages from Pakistan`,
    heroLead:
      options.matchingFlightsCount > 0 && options.lowestQuadPkr !== null
        ? `Compare ${options.matchingFlightsCount} confirmed ${facet.label.toLowerCase()} Umrah departures from Pakistan starting from PKR 248,000 per adult, with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels, and Saudi e-visa.`
        : `Plan a ${facet.label.toLowerCase()} Umrah package from Lahore, Karachi, or Islamabad with ${facet.makkahNights} nights in Makkah, ${facet.madinahNights} nights in Madinah, verified Haramain hotels, and Saudi e-visa.`,
    nightSplitSummary: `${facet.makkahNights} Nights Makkah + ${facet.madinahNights} Nights Madinah`,
    visaGuidance:
      "Covered by the standard short-term Saudi Umrah e-visa (up to 30 days) with required medical insurance included.",
    editorialSections: [
      {
        heading: `${facet.label} Schedule for Families`,
        badge: "Balanced Split",
        body: "Practical hotel zoning and clear departure timelines across both holy cities.",
      },
    ],
    faqs: [
      {
        question: `What is the ${facet.label.toLowerCase()} Umrah package price in Pakistan?`,
        answer: "Packages quote transparently in PKR across room categories.",
      },
    ],
    stats: {
      matchingFlightsCount: options.matchingFlightsCount,
      matchingCombinationsCount: options.matchingFlightsCount,
      lowestQuadPkr: options.lowestQuadPkr,
      highestPkr: options.highestPkr,
      carrierNames: options.matchingFlightsCount > 0 ? ["Saudia"] : [],
      closestMakkahMeters: options.matchingFlightsCount > 0 ? 900 : null,
    },
    boardData: makeBoardData(
      flights,
      options.matchingFlightsCount > 0
        ? [
            { value: "14", label: "14 Days", count: 2 },
            { value: "15", label: "15 Days", count: 5 },
          ]
        : []
    ),
    boardFilters: makeEmptyFilters({ durations: lockedDurations }),
    gatewayBreakdown: options.gatewayBreakdown ?? [
      {
        citySlug: "lahore",
        cityName: "Lahore",
        airportCode: "LHE",
        href: `/umrah-packages/from-lahore/${facet.slug}`,
        flightsCount: options.matchingFlightsCount > 0 ? 3 : 0,
        lowestPkr: options.matchingFlightsCount > 0 ? 248000 : null,
      },
      {
        citySlug: "karachi",
        cityName: "Karachi",
        airportCode: "KHI",
        href: `/umrah-packages/from-karachi/${facet.slug}`,
        flightsCount: 0,
        lowestPkr: null,
      },
      {
        citySlug: "islamabad",
        cityName: "Islamabad",
        airportCode: "ISB",
        href: `/umrah-packages/from-islamabad/${facet.slug}`,
        flightsCount: 0,
        lowestPkr: null,
      },
    ],
    airlineBreakdown:
      options.matchingFlightsCount > 0
        ? [
            {
              airlineName: "Saudia",
              airlineIata: "SV",
              flightsCount: options.matchingFlightsCount,
              lowestPkr: 248000,
            },
          ]
        : [],
    siblingDurations: [
      {
        slug: "7-days",
        label: "7 Days",
        href: "/umrah-packages/7-days",
        flightsCount: 0,
      },
      {
        slug: "10-days",
        label: "10 Days",
        href: "/umrah-packages/10-days",
        flightsCount: 0,
      },
      {
        slug: "15-days",
        label: "15 Days",
        href: "/umrah-packages/15-days",
        flightsCount: 5,
      },
      {
        slug: "21-days",
        label: "21 Days",
        href: "/umrah-packages/21-days",
        flightsCount: 2,
      },
    ],
  }
}

function makeCityFacetData(options: {
  slug: "7-days" | "15-days"
  matchingFlightsCount: number
  lowestQuadPkr: number | null
  highestPkr: number | null
}): UmrahFacetPageData {
  const gateway = ALL_PAKISTAN_GATEWAY_CITIES.lahore
  const facet = UMRAH_DURATION_FACETS.find((f) => f.slug === options.slug)!
  const flights = options.matchingFlightsCount > 0 ? [makeFlightCard()] : []
  const lockedDurations =
    options.slug === "15-days" ? [13, 14, 15, 16] : [5, 6, 7, 8]

  return {
    gateway,
    facet,
    canonicalPath: `/umrah-packages/from-${gateway.slug}/${facet.slug}`,
    canonicalUrl: `https://alramlahtravels.com/umrah-packages/from-${gateway.slug}/${facet.slug}`,
    shouldIndex: true,
    h1: `${facet.label} Umrah Packages from ${gateway.cityName} (${gateway.airportCode})`,
    heroLead:
      options.matchingFlightsCount > 0 && options.lowestQuadPkr !== null
        ? `Compare ${options.matchingFlightsCount} confirmed ${facet.label.toLowerCase()} Umrah packages from ${gateway.cityName} (${gateway.airportCode}) starting from PKR 248,000 per adult, with ${facet.makkahNights}N Makkah and ${facet.madinahNights}N Madinah stays.`
        : `Customize a ${facet.label.toLowerCase()} Umrah package from ${gateway.cityName} (${gateway.airportCode}) on daily commercial flights with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels, and Saudi e-visa.`,
    nightSplitSummary: `${facet.makkahNights} Nights Makkah + ${facet.madinahNights} Nights Madinah`,
    visaGuidance:
      "Covered by the standard short-term Saudi Umrah e-visa (up to 30 days).",
    gatewayBriefing: `${gateway.cityName} (${gateway.airportCode}) direct departures ten minutes from Askari 10.`,
    editorialSections: [
      {
        heading: `${facet.label} Plan from ${gateway.cityName}`,
        badge: `${gateway.cityName} (${gateway.airportCode})`,
        body: "Simple flight and hotel pairings for Lahore families.",
      },
    ],
    faqs: [
      {
        question: `How does ${facet.label.toLowerCase()} flight timing work from ${gateway.cityName}?`,
        answer: `From ${gateway.airportName}, schedules match ${facet.minDays} to ${facet.maxDays} day round trips.`,
      },
    ],
    stats: {
      matchingFlightsCount: options.matchingFlightsCount,
      matchingCombinationsCount: options.matchingFlightsCount,
      lowestQuadPkr: options.lowestQuadPkr,
      highestPkr: options.highestPkr,
      carrierNames: options.matchingFlightsCount > 0 ? ["Saudia"] : [],
      closestMakkahMeters: options.matchingFlightsCount > 0 ? 900 : null,
    },
    boardData: makeBoardData(
      flights,
      options.matchingFlightsCount > 0
        ? [
            { value: "14", label: "14 Days", count: 2 },
            { value: "15", label: "15 Days", count: 5 },
          ]
        : []
    ),
    boardFilters: makeEmptyFilters({
      departureCities: [gateway.airportCode],
      durations: lockedDurations,
    }),
    airlineBreakdown:
      options.matchingFlightsCount > 0
        ? [
            {
              airlineName: "Saudia",
              airlineIata: "SV",
              flightsCount: options.matchingFlightsCount,
              lowestPkr: 248000,
            },
          ]
        : [],
    siblingFacets: [
      {
        slug: "7-days",
        label: "7 Days",
        kind: "duration",
        href: "/umrah-packages/from-lahore/7-days",
        anchorText: "7 Days from Lahore",
        flightsCount: 0,
      },
      {
        slug: "10-days",
        label: "10 Days",
        kind: "duration",
        href: "/umrah-packages/from-lahore/10-days",
        anchorText: "10 Days from Lahore",
        flightsCount: 0,
      },
      {
        slug: "15-days",
        label: "15 Days",
        kind: "duration",
        href: "/umrah-packages/from-lahore/15-days",
        anchorText: "15 Days from Lahore",
        flightsCount: 4,
      },
      {
        slug: "21-days",
        label: "21 Days",
        kind: "duration",
        href: "/umrah-packages/from-lahore/21-days",
        anchorText: "21 Days from Lahore",
        flightsCount: 0,
      },
      {
        slug: "5-star",
        label: "5-Star",
        kind: "tier",
        href: "/umrah-packages/from-lahore/5-star",
        anchorText: "5-Star from Lahore",
      },
    ],
  }
}

describe("Slice 81 (Spec 0061): National & City Umrah Duration and Facet Spokes Redesign", () => {
  afterEach(() => {
    mockState.searchParams = new URLSearchParams()
    mockState.matrixFlights = []
    vi.restoreAllMocks()
  })

  it("renders single-row PublicPageHeader, 1 BreadcrumbList JSON-LD, switcher counts only when > 0, and clean 1-sentence heroLead strings (covers: AC-1)", async () => {
    const nationalSource = readWebFile(
      "components/seo/umrah-national-duration-spoke-view.tsx"
    )
    const facetSource = readWebFile("components/seo/umrah-facet-spoke-view.tsx")
    for (const src of [nationalSource, facetSource]) {
      expect(src).toContain("<PublicPageHeader")
      expect(src).toContain("arabicText={BRAND_ARABIC_NAME}")
      expect(src).not.toContain("aside=")
      expect(src).not.toContain("actions=")
      expect(src).not.toContain("0 Active")
      expect(src).not.toContain("Snapshot")
      expect(src).not.toContain("buildBreadcrumbJsonLd")
    }

    const nationalHtml = renderToStaticMarkup(
      <UmrahNationalDurationSpokeView
        data={makeNationalData({
          slug: "7-days",
          matchingFlightsCount: 0,
          lowestQuadPkr: null,
          highestPkr: null,
        })}
        company={DEFAULT_COMPANY_INFO}
      />
    )
    expect(nationalHtml).toContain(BRAND_ARABIC_NAME)
    expect(nationalHtml).not.toContain("Snapshot")
    expect(nationalHtml).not.toContain("0 Active")
    expect(nationalHtml).not.toContain("(0)")
    expect(nationalHtml).toContain("(5)")
    expect(nationalHtml).toContain("(2)")
    const natBreadcrumbCount = extractJsonLdScripts(nationalHtml).filter(
      (s) => s["@type"] === "BreadcrumbList"
    ).length
    expect(natBreadcrumbCount).toBe(1)

    const facetHtml = renderToStaticMarkup(
      <UmrahFacetSpokeView
        data={makeCityFacetData({
          slug: "7-days",
          matchingFlightsCount: 0,
          lowestQuadPkr: null,
          highestPkr: null,
        })}
        company={DEFAULT_COMPANY_INFO}
      />
    )
    expect(facetHtml).toContain(BRAND_ARABIC_NAME)
    expect(facetHtml).not.toContain("Snapshot")
    expect(facetHtml).not.toContain("0 Active")
    expect(facetHtml).not.toContain("(0)")
    expect(facetHtml).toContain("(4)")
    const facetBreadcrumbCount = extractJsonLdScripts(facetHtml).filter(
      (s) => s["@type"] === "BreadcrumbList"
    ).length
    expect(facetBreadcrumbCount).toBe(1)

    // Verify real data builders emit clean 1-sentence heroLead strings (0 nested parens, 0 duplicate "in PKR")
    mockState.matrixFlights = [makeFlightCard({ durationDays: 15 })]
    for (const slug of NATIONAL_UMRAH_DURATION_SLUGS) {
      const natData = await getNationalUmrahDurationPageData(slug)
      expect(natData).not.toBeNull()
      const lead = natData!.heroLead
      expect(lead).not.toContain("((")
      expect(lead).not.toMatch(/\bin\s+PKR\b.*\bPKR\b|\bPKR\b.*\bin\s+PKR\b/i)
      expect(lead.endsWith(".")).toBe(true)
      expect((lead.match(/\.\s+[A-Z]/g) ?? []).length).toBe(0)
    }

    for (const facetSlug of ["7-days", "15-days", "5-star"] as const) {
      const cityData = await getUmrahFacetPageData("lahore", facetSlug)
      expect(cityData).not.toBeNull()
      const lead = cityData!.heroLead
      expect(lead).not.toContain("((")
      expect(lead).not.toMatch(/\bin\s+PKR\b.*\bPKR\b|\bPKR\b.*\bin\s+PKR\b/i)
      expect(lead.endsWith(".")).toBe(true)
      expect((lead.match(/\.\s+[A-Z]/g) ?? []).length).toBe(0)
    }
  })

  it("honors lockedDurations in UmrahFlightBoard source and SSR output (covers: AC-2)", () => {
    const boardSource = readWebFile(
      "components/public/umrah/umrah-flight-board.tsx"
    ).replace(/\r\n/g, "\n")
    expect(boardSource).toContain("lockedDurations?: ReadonlyArray<number>")
    expect(boardSource).toContain(
      "if (!hasLockedDurations && filters.durations.length > 0)"
    )
    expect(boardSource).toContain("!hasLockedDurations &&")
    expect(boardSource).toContain("if (hasLockedDurations) return")
    expect(boardSource).toContain(
      "{!hasLockedDurations && initialBoard.facets.durations.length > 0"
    )
    expect(boardSource).toContain(
      "durations: hasLockedDurations\n        ? [...normalizedLockedDurations]"
    )

    const sampleBoard = makeBoardData(
      [makeFlightCard()],
      [
        { value: "14", label: "14 Days", count: 2 },
        { value: "15", label: "15 Days", count: 5 },
      ]
    )

    const lockedHtml = renderToStaticMarkup(
      <UmrahFlightBoard
        initialBoard={sampleBoard}
        initialFilters={makeEmptyFilters({ durations: [13, 14, 15, 16] })}
        agencyWhatsapp={DEFAULT_COMPANY_INFO.primaryWhatsapp}
        basePath="/umrah-packages/15-days"
        lockedDurations={[13, 14, 15, 16]}
      />
    )
    expect(lockedHtml).not.toContain("umrah-package-length-heading")
    expect(lockedHtml).not.toContain("Package length")
    expect(lockedHtml).not.toContain("Clear all")
    expect(lockedHtml).not.toContain("Length:")

    const unlockedHtml = renderToStaticMarkup(
      <UmrahFlightBoard
        initialBoard={sampleBoard}
        initialFilters={makeEmptyFilters({ durations: [] })}
        agencyWhatsapp={DEFAULT_COMPANY_INFO.primaryWhatsapp}
        basePath="/umrah-packages"
      />
    )
    expect(unlockedHtml).toContain("umrah-package-length-heading")
    expect(unlockedHtml).toContain("Package length")
  })

  it("renders FlexibleDurationShowcase with verified HTTPS hotel photos only when 0 flights exist, and UmrahFlightBoard when > 0 (covers: AC-3)", () => {
    const makkahHotels: PublicHotelDto[] = [
      makeHotelDto({
        id: "uuid-makkah-valid",
        name: "Swissotel Al Maqam Makkah",
        city: "makkah",
        starRating: 5,
        distanceMeters: 50,
        distanceLabel: "50 m",
        imageUrl:
          "https://media.alramlahtravels.com/hotels/swissotel-makkah.webp",
      }),
      makeHotelDto({
        id: "uuid-makkah-brand",
        name: "Blocked Brand Path Hotel",
        city: "makkah",
        imageUrl: "/brand/og-share.png",
      }),
      makeHotelDto({
        id: "uuid-makkah-unsplash",
        name: "Blocked Unsplash Stock Hotel",
        city: "makkah",
        imageUrl:
          "https://images.unsplash.com/photo-1580418827493-f2b22c0a76cb",
      }),
    ]
    const madinahHotels: PublicHotelDto[] = [
      makeHotelDto({
        id: "uuid-madinah-valid",
        name: "Dar Al Taqwa Hotel",
        city: "madinah",
        starRating: 5,
        distanceMeters: 80,
        distanceLabel: "80 m",
        imageUrl: "https://media.alramlahtravels.com/hotels/dar-al-taqwa.webp",
      }),
      makeHotelDto({
        id: "uuid-madinah-brand-abs",
        name: "Blocked Absolute Brand Hotel",
        city: "madinah",
        imageUrl: "https://alramlahtravels.com/brand/logo-mark.png",
      }),
    ]

    const emptyNatHtml = renderToStaticMarkup(
      <UmrahNationalDurationSpokeView
        data={makeNationalData({
          slug: "7-days",
          matchingFlightsCount: 0,
          lowestQuadPkr: null,
          highestPkr: null,
        })}
        company={DEFAULT_COMPANY_INFO}
        makkahHotels={makkahHotels}
        madinahHotels={madinahHotels}
      />
    )
    expect(emptyNatHtml).toContain("Build Your 7 Days Flexible Umrah Package")
    expect(emptyNatHtml).toContain("/custom-umrah?preset=complete_umrah")
    expect(emptyNatHtml).toContain('rel="nofollow"')
    expect(emptyNatHtml).toContain("Swissotel Al Maqam Makkah")
    expect(emptyNatHtml).toContain("Dar Al Taqwa Hotel")
    expect(emptyNatHtml).toContain("hotelId=uuid-makkah-valid")
    expect(emptyNatHtml).toContain("hotelId=uuid-madinah-valid")
    expect(emptyNatHtml).toContain("/hotels/makkah/swissotel-al-maqam-makkah")
    expect(emptyNatHtml).toContain("/hotels/madinah/dar-al-taqwa-hotel")
    expect(emptyNatHtml).toContain(
      "https://media.alramlahtravels.com/hotels/swissotel-makkah.webp"
    )
    expect(emptyNatHtml).toContain(
      "https://media.alramlahtravels.com/hotels/dar-al-taqwa.webp"
    )
    expect(emptyNatHtml).not.toContain("Blocked Brand Path Hotel")
    expect(emptyNatHtml).not.toContain("Blocked Unsplash Stock Hotel")
    expect(emptyNatHtml).not.toContain("Blocked Absolute Brand Hotel")
    expect(emptyNatHtml).not.toContain("images.unsplash.com")
    expect(emptyNatHtml).not.toContain("/brand/og-share")
    expect(emptyNatHtml).not.toContain("/brand/logo-mark")

    const emptyFacetHtml = renderToStaticMarkup(
      <UmrahFacetSpokeView
        data={makeCityFacetData({
          slug: "7-days",
          matchingFlightsCount: 0,
          lowestQuadPkr: null,
          highestPkr: null,
        })}
        company={DEFAULT_COMPANY_INFO}
        makkahHotels={makkahHotels}
        madinahHotels={madinahHotels}
      />
    )
    expect(emptyFacetHtml).toContain("Build Your 7 Days Flexible Umrah Package")
    expect(emptyFacetHtml).toContain("departureCity=LHE")
    expect(emptyFacetHtml).toContain("hotelId=uuid-makkah-valid")
    expect(emptyFacetHtml).not.toContain("Blocked Unsplash Stock Hotel")

    const activeNatHtml = renderToStaticMarkup(
      <UmrahNationalDurationSpokeView
        data={makeNationalData({
          slug: "15-days",
          matchingFlightsCount: 3,
          lowestQuadPkr: 248000,
          highestPkr: 348000,
        })}
        company={DEFAULT_COMPANY_INFO}
      />
    )
    expect(activeNatHtml).toContain("Al Kiswah Towers")
    expect(activeNatHtml).not.toContain(
      "Build Your 15 Days Flexible Umrah Package"
    )
    expect(activeNatHtml).not.toContain("umrah-package-length-heading")

    const activeFacetHtml = renderToStaticMarkup(
      <UmrahFacetSpokeView
        data={makeCityFacetData({
          slug: "15-days",
          matchingFlightsCount: 3,
          lowestQuadPkr: 248000,
          highestPkr: 348000,
        })}
        company={DEFAULT_COMPANY_INFO}
      />
    )
    expect(activeFacetHtml).toContain("Al Kiswah Towers")
    expect(activeFacetHtml).not.toContain(
      "Build Your 15 Days Flexible Umrah Package"
    )
    expect(activeFacetHtml).not.toContain("umrah-package-length-heading")
  })

  it("links active cities to city duration spokes and zero-flight cities directly to /custom-umrah with nofollow (covers: AC-4)", () => {
    const html = renderToStaticMarkup(
      <UmrahNationalDurationSpokeView
        data={makeNationalData({
          slug: "15-days",
          matchingFlightsCount: 3,
          lowestQuadPkr: 248000,
          highestPkr: 348000,
          gatewayBreakdown: [
            {
              citySlug: "lahore",
              cityName: "Lahore",
              airportCode: "LHE",
              href: "/umrah-packages/from-lahore/15-days",
              flightsCount: 3,
              lowestPkr: 248000,
            },
            {
              citySlug: "karachi",
              cityName: "Karachi",
              airportCode: "KHI",
              href: "/umrah-packages/from-karachi/15-days",
              flightsCount: 0,
              lowestPkr: null,
            },
          ],
        })}
        company={DEFAULT_COMPANY_INFO}
      />
    )

    const gatewaysSectionStart = html.indexOf('id="national-gateways-heading"')
    expect(gatewaysSectionStart).toBeGreaterThan(-1)
    const gatewaysSection = html.slice(
      gatewaysSectionStart,
      html.indexOf("</section>", gatewaysSectionStart)
    )

    expect(gatewaysSection).toContain(
      'href="/umrah-packages/from-lahore/15-days"'
    )
    expect(gatewaysSection).toContain("3 active flights")
    expect(gatewaysSection).toContain(
      'href="/custom-umrah?preset=complete_umrah&amp;departureCity=KHI&amp;nights=14"'
    )
    expect(gatewaysSection).toContain('rel="nofollow"')
    expect(gatewaysSection).toContain("Custom plan")
    expect(gatewaysSection).not.toContain(
      'href="/umrah-packages/from-karachi/15-days"'
    )
  })

  it("removes banned AI-slop phrases, renders compact 2-column summaries and FaqAccordionClient, and preserves Product vs Service JSON-LD (covers: AC-5, AC-6)", () => {
    const facetsSource = readWebFile("lib/seo/umrah-facets.ts")
    const bannedPhrases = [
      "Leave Architecture",
      "Senior Cadence",
      "Room Amortization",
      "Dual-Haram",
      "smart-matching",
    ]
    for (const phrase of bannedPhrases) {
      expect(facetsSource).not.toContain(phrase)
    }

    const nationalPageSource = readWebFile(
      "app/(public)/umrah-packages/[slug]/page.tsx"
    )
    const facetPageSource = readWebFile(
      "app/(public)/umrah-packages/[slug]/[facet]/page.tsx"
    )
    expect(nationalPageSource).toContain("getPublicHotelsCatalog")
    expect(facetPageSource).toContain("getPublicHotelsCatalog")

    const emptyNatData = makeNationalData({
      slug: "7-days",
      matchingFlightsCount: 0,
      lowestQuadPkr: null,
      highestPkr: null,
    })
    const activeNatData = makeNationalData({
      slug: "15-days",
      matchingFlightsCount: 4,
      lowestQuadPkr: 248000,
      highestPkr: 348000,
    })

    const emptyNatLd = buildNationalDurationJsonLd(emptyNatData)
    expect(emptyNatLd["@type"]).toBe("Service")
    expect(emptyNatLd).not.toHaveProperty("aggregateRating")
    expect(emptyNatLd).not.toHaveProperty("offers")

    const activeNatLd = buildNationalDurationJsonLd(activeNatData)
    expect(activeNatLd["@type"]).toBe("Product")
    expect(activeNatLd).not.toHaveProperty("aggregateRating")
    expect(activeNatLd.offers).toEqual(
      expect.objectContaining({
        "@type": "AggregateOffer",
        priceCurrency: "PKR",
        lowPrice: 248000,
        highPrice: 348000,
        offerCount: 4,
      })
    )

    const emptyFacetData = makeCityFacetData({
      slug: "7-days",
      matchingFlightsCount: 0,
      lowestQuadPkr: null,
      highestPkr: null,
    })
    const activeFacetData = makeCityFacetData({
      slug: "15-days",
      matchingFlightsCount: 2,
      lowestQuadPkr: 248000,
      highestPkr: 318000,
    })

    expect(buildProductJsonLd(emptyFacetData)["@type"]).toBe("Service")
    expect(buildProductJsonLd(emptyFacetData)).not.toHaveProperty(
      "aggregateRating"
    )
    expect(buildProductJsonLd(activeFacetData)["@type"]).toBe("Product")
    expect(buildProductJsonLd(activeFacetData)).not.toHaveProperty(
      "aggregateRating"
    )

    // Verify 2-column summary & FaqAccordionClient output on both empty and active renders
    const emptyNatHtml = renderToStaticMarkup(
      <UmrahNationalDurationSpokeView
        data={emptyNatData}
        company={DEFAULT_COMPANY_INFO}
      />
    )
    expect(emptyNatHtml).toContain("7 Days Trip Plan, Visa &amp; Rooming")
    expect(emptyNatHtml).toContain("Daily Airlines &amp; Direct Desk")
    expect(emptyNatHtml).toContain("Askari 10 Lahore Desk")
    expect(emptyNatHtml).toContain("7 Days Umrah FAQs")
    expect(emptyNatHtml).toContain('"@type":"FAQPage"')

    const activeFacetHtml = renderToStaticMarkup(
      <UmrahFacetSpokeView
        data={activeFacetData}
        company={DEFAULT_COMPANY_INFO}
      />
    )
    expect(activeFacetHtml).toContain("Lahore (LHE) 15 Days Trip Guide")
    expect(activeFacetHtml).toContain("Airlines Operating 15 Days Flights")
    expect(activeFacetHtml).toContain("15 Days Umrah FAQs from Lahore")
    expect(activeFacetHtml).toContain('"@type":"FAQPage"')
    expect(activeFacetHtml).toContain("Saudia (SV)")
  })
})
