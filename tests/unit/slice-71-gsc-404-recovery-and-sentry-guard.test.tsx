// covers: AC-1, AC-2, AC-3, AC-4
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import * as schema from "@/db/schema"

const mockControls = vi.hoisted(() => ({
  dbShouldThrow: false,
  packageRows: [] as Array<{
    id: string
    slug: string
    durationDays: number
    supplierId: string | null
  }>,
  departureRows: [] as Array<{
    airportCode: string | null
  }>,
  matrixFlights: [] as Array<{
    gatewayCode: string
    durationDays: number
  }>,
  catalogHotels: [] as Array<{
    id: string
    name: string
    city: "makkah" | "madinah"
    starRating: number | null
    distanceMeters: number | null
    distanceLabel: string
    accessType: "walking" | "shuttle"
    imageUrl: string | null
    galleryUrls: string[]
    amenities: string[]
    allowsSharedRooms: boolean
    allowsPrivateRooms: boolean
    availableRoomTypes: Array<
      "double" | "triple" | "quad" | "quint" | "sharing"
    >
    offersDining: boolean
    availableMealPlans: Array<
      "room_only" | "breakfast" | "half_board" | "full_board"
    >
    mealsAvailable: boolean
    validFrom: string | null
    validUntil: string | null
    locationNotes: string | null
    isVerified: boolean
    googleMapsUrl: string | null
    latitude: number | null
    longitude: number | null
    isFeatured: boolean
    sortOrder: number
    updatedAt: Date
  }>,
  hotelAliases: [] as Array<{
    hotelId: string
    city?: "makkah" | "madinah"
    aliasName: string
    normalizedAlias: string
  }>,
  inactiveHotels: [] as Array<{
    id: string
    city: "makkah" | "madinah"
    name: string
    canonicalKey: string
    isActive: boolean
  }>,
}))

vi.mock("@/db", () => {
  const createSelectChain = (table: unknown) => {
    const resolveRows = (): unknown[] => {
      if (mockControls.dbShouldThrow) {
        throw new Error("Simulated transient database error")
      }
      if (table === schema.groupPackages) {
        return mockControls.packageRows
      }
      if (table === schema.groupDepartures) {
        return mockControls.departureRows
      }
      if (table === schema.hotelAliases) {
        return mockControls.hotelAliases
      }
      if (table === schema.hotels) {
        return mockControls.inactiveHotels
      }
      return []
    }

    const chain = {
      leftJoin: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          ((value: unknown[]) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?:
          ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
      ) => {
        try {
          return Promise.resolve(resolveRows()).then(onfulfilled, onrejected)
        } catch (err) {
          return Promise.reject(err).then(onfulfilled, onrejected)
        }
      },
    }
    return chain
  }

  return {
    db: {
      select: () => ({
        from: (table: unknown) => createSelectChain(table),
      }),
    },
  }
})

vi.mock("@/lib/umrah/flight-matrix-engine", () => ({
  getPublicUmrahMatrixSnapshot: async () => ({
    flights: mockControls.matrixFlights,
    totalFlights: mockControls.matrixFlights.length,
    generatedAtIso: "2026-12-14T00:00:00.000Z",
  }),
  findMatrixFlightsForHotel: async () => [],
}))

vi.mock("@/lib/seo/public-queries", () => ({
  getPublicGroupPackages: async () => [],
  getPublicHotelsCatalog: async (city?: "makkah" | "madinah") =>
    city
      ? mockControls.catalogHotels.filter((hotel) => hotel.city === city)
      : mockControls.catalogHotels,
}))

import { HARAMAIN_GSAP_EASE } from "@/components/motion"
import {
  HaramainSectionReveal,
  runHaramainSectionRevealEffect,
} from "@/components/motion/haramain-reveal"
import { UmrahFacetSpokeView } from "@/components/seo/umrah-facet-spoke-view"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { canonicalizeHotelName } from "@/lib/domain/hotel-canonical"
import { resolveHotelSpokeRedirectPath } from "@/lib/seo/hotel-spokes"
import {
  getInactiveUmrahPackageRedirectBySlug,
  resolveRedirectFromUnmatchedPackageSlug,
} from "@/lib/seo/package-redirects"
import { ALL_PAKISTAN_GATEWAY_CITIES } from "@/lib/seo/slugs"
import {
  UMRAH_DURATION_FACETS,
  type UmrahFacetPageData,
} from "@/lib/seo/umrah-facets"
import type { PublicFlightGroupCardDto } from "@/lib/umrah/flight-matrix-engine"
import { hasNonAttributionQueryParams, proxy } from "@/proxy"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebSource(relPath: string): string {
  return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8")
}

function makeSampleFlightCard(): PublicFlightGroupCardDto {
  return {
    packageId: "pkg-slice71-1",
    departureId: "dep-slice71-1",
    slug: "15-day-umrah-karachi-sv-701-2027-01-15-abcdef",
    batchCode: "ART-SV701-01",
    title: "15 Days Umrah Package from Karachi via Saudia",
    tier: "economy",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 8,
    madinahNights: 6,
    gatewayCode: "KHI",
    gatewayCityName: "Karachi",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "KHI-JED / MED-KHI",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    airlineLogoUrl: null,
    outboundFlightNumber: "SV-701",
    outboundDate: "2027-01-15",
    outboundDepartureTime: "04:00",
    outboundArrivalTime: "08:00",
    outboundTimeWindow: "night",
    returnFlightNumber: "SV-702",
    returnDate: "2027-01-30",
    returnDepartureTime: "14:00",
    returnArrivalTime: "21:00",
    baggageAllowance: "30kg + 7kg",
    mealIncluded: false,
    isDirect: true,
    seatsRemaining: 24,
    totalSeats: 40,
    departureStatus: "open",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    totalOptionsCount: 1,
    matchingOptionsCount: 1,
    lowestMatchingPkr: 245000,
    lowestMatchingRoomType: "quad",
    previewOption: {
      optionCode: "OPT-SLICE711",
      title: "Al Kiswah Towers / Saja Al Madinah",
      makkahNights: 8,
      madinahNights: 6,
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
      sharingPricePkr: 235000,
      quintPricePkr: 240000,
      quadPricePkr: 245000,
      triplePricePkr: 275000,
      doublePricePkr: 315000,
      childWithoutBedPricePkr: 175000,
      infantPricePkr: 75000,
      lowestPositivePricePkr: 235000,
      lowestPositiveRoomType: "sharing",
    },
    closestMakkahMeters: 900,
    infantPricePkr: 75000,
    isFeatured: true,
  }
}

function makeSampleFacetData(overrides: {
  matchingFlightsCount: number
  lowestQuadPkr: number | null
  highestPkr: number | null
}): UmrahFacetPageData {
  const gateway = ALL_PAKISTAN_GATEWAY_CITIES.karachi
  const facet = UMRAH_DURATION_FACETS[1]! // 10-days
  const canonicalPath = `/umrah-packages/from-${gateway.slug}/${facet.slug}`
  const canonicalUrl = `https://alramlahtravels.com${canonicalPath}`
  const flights =
    overrides.matchingFlightsCount > 0 ? [makeSampleFlightCard()] : []

  return {
    gateway,
    facet,
    canonicalPath,
    canonicalUrl,
    shouldIndex: true,
    h1: `${facet.label} Umrah Packages From ${gateway.cityName} (${gateway.airportCode})`,
    heroLead: `Verified ${facet.label} Umrah departures and custom quotes from ${gateway.cityName} (${gateway.airportCode}).`,
    nightSplitSummary: "5 Nights Makkah · 5 Nights Madinah",
    visaGuidance:
      "Saudi Umrah e-visa tier computed automatically from KSA dates.",
    gatewayBriefing: `${gateway.cityName} (${gateway.airportCode}) Umrah corridor overview.`,
    editorialSections: [
      {
        heading: "Haramain Courtyard Hotels",
        badge: "Verified Proximity",
        body: "Pedestrian and dedicated shuttle hotels near Masjid al-Haram.",
      },
    ],
    faqs: [
      {
        question: `How much does a ${facet.label} Umrah from ${gateway.cityName} cost?`,
        answer:
          "Packages quote transparently in PKR across Quad, Triple, and Double rooms.",
      },
    ],
    stats: {
      matchingFlightsCount: overrides.matchingFlightsCount,
      matchingCombinationsCount: overrides.matchingFlightsCount * 2,
      lowestQuadPkr: overrides.lowestQuadPkr,
      highestPkr: overrides.highestPkr,
      carrierNames: overrides.matchingFlightsCount > 0 ? ["Saudia"] : [],
      closestMakkahMeters: overrides.matchingFlightsCount > 0 ? 900 : null,
    },
    boardData: {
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
      flights,
      totalFlights: overrides.matchingFlightsCount,
      totalMatchingCombinations: overrides.matchingFlightsCount * 2,
      totalAllFlights: overrides.matchingFlightsCount,
      page: 1,
      pageSize: 20,
      hasMore: false,
      updatedAtIso: "2026-12-14T00:00:00.000Z",
    },
    boardFilters: {
      departureCities: [gateway.airportCode],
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
      durations: [9, 10, 11, 12],
      packageMode: "all",
      hotelSearch: "",
      maxPricePkr: null,
      sort: "date_asc",
      page: 1,
      pageSize: 20,
    },
    airlineBreakdown: [],
    siblingFacets: [],
  }
}

function extractJsonLdScripts(html: string): Array<Record<string, unknown>> {
  const matches = [
    ...html.matchAll(
      /<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi
    ),
  ]
  return matches.map((m) => JSON.parse(m[1] ?? "{}") as Record<string, unknown>)
}

function makeCatalogHotel(
  id: string,
  city: "makkah" | "madinah",
  name: string
) {
  return {
    id,
    name,
    city,
    starRating: 4,
    distanceMeters: 450,
    distanceLabel: "450m",
    accessType: "walking" as const,
    imageUrl: null,
    galleryUrls: [],
    amenities: ["WiFi"],
    allowsSharedRooms: false,
    allowsPrivateRooms: true,
    availableRoomTypes: ["quad" as const, "triple" as const, "double" as const],
    offersDining: false,
    availableMealPlans: ["room_only" as const],
    mealsAvailable: false,
    validFrom: null,
    validUntil: null,
    locationNotes: null,
    isVerified: true,
    googleMapsUrl: null,
    latitude: null,
    longitude: null,
    isFeatured: false,
    sortOrder: 10,
    updatedAt: new Date("2026-12-14T00:00:00.000Z"),
  }
}

afterEach(() => {
  mockControls.dbShouldThrow = false
  mockControls.packageRows = []
  mockControls.departureRows = []
  mockControls.matrixFlights = []
  mockControls.catalogHotels = []
  mockControls.hotelAliases = []
  mockControls.inactiveHotels = []
})

describe("Slice 71 (Spec 0051): GSC 404 Recovery, Hotel Canonicalization, Facet JSON-LD & Sentry GSAP Null Guards", () => {
  it("AC-1: redirects purged ephemeral flight slugs and retired seeded slugs via resolveRedirectFromUnmatchedPackageSlug and getInactiveUmrahPackageRedirectBySlug while keeping unknown slugs 404", async () => {
    // covers: AC-1
    expect(
      resolveRedirectFromUnmatchedPackageSlug(
        "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
      )
    ).toEqual({
      gatewayCitySlug: "lahore",
      durationDays: 15,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug(
        "21-day-umrah-lahore-739-2027-02-06-ae2355"
      )
    ).toEqual({
      gatewayCitySlug: "lahore",
      durationDays: 21,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug(
        "14-day-umrah-lahore-733-2027-02-18-42d57b"
      )
    ).toEqual({
      gatewayCitySlug: "lahore",
      durationDays: 14,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug(
        "21-day-umrah-islamabad-sv-727-2026-12-19-761868"
      )
    ).toEqual({
      gatewayCitySlug: "islamabad",
      durationDays: 21,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug(
        "28-day-umrah-multan-801-2027-01-19-0d6e76"
      )
    ).toEqual({
      gatewayCitySlug: "multan",
      durationDays: 28,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug(
        "classic-silver-14-day-family-umrah"
      )
    ).toEqual({
      targetPath: "/umrah-packages",
      gatewayCitySlug: null,
      durationDays: null,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug("economy-bronze-21-day-long-stay")
    ).toEqual({
      targetPath: "/umrah-packages",
      gatewayCitySlug: null,
      durationDays: null,
    })

    expect(
      resolveRedirectFromUnmatchedPackageSlug("completely-fake-package-slug")
    ).toBeNull()

    // Full redirect resolution when purged rows are absent from group_packages
    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
      )
    ).toBe("/umrah-packages/from-lahore/15-days")

    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "21-day-umrah-lahore-739-2027-02-06-ae2355"
      )
    ).toBe("/umrah-packages/from-lahore/21-days")

    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "14-day-umrah-lahore-733-2027-02-18-42d57b"
      )
    ).toBe("/umrah-packages/from-lahore/15-days")

    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "21-day-umrah-islamabad-sv-727-2026-12-19-761868"
      )
    ).toBe("/umrah-packages/from-islamabad/21-days")

    // Tier-2 Multan falls back to /from-multan when no 28d flight is active, and /from-multan/28-days when active
    mockControls.matrixFlights = []
    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "28-day-umrah-multan-801-2027-01-19-0d6e76"
      )
    ).toBe("/umrah-packages/from-multan")

    mockControls.matrixFlights = [{ gatewayCode: "MUX", durationDays: 28 }]
    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "28-day-umrah-multan-801-2027-01-19-0d6e76"
      )
    ).toBe("/umrah-packages/from-multan/28-days")

    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "classic-silver-14-day-family-umrah"
      )
    ).toBe("/umrah-packages")

    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "economy-bronze-21-day-long-stay"
      )
    ).toBe("/umrah-packages")

    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "completely-fake-package-slug"
      )
    ).toBeNull()

    // Even when DB is temporarily unavailable, ephemeral slugs still resolve cleanly while fake slugs stay null
    mockControls.dbShouldThrow = true
    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
      )
    ).toBe("/umrah-packages/from-lahore/15-days")
    expect(
      await getInactiveUmrahPackageRedirectBySlug(
        "completely-fake-package-slug"
      )
    ).toBeNull()
  })

  it("AC-2: strips -ex-, -old-name-, -shuttle-1800m, and -ibrahim-khalil-road noise in canonicalizeHotelName and rejects placeholder slugs", async () => {
    // covers: AC-2
    const exName = canonicalizeHotelName(
      "makkah",
      "emaar-al-manar-ex-emaar-grand".replace(/-/g, " ")
    )
    expect(exName.isPlaceholder).toBe(false)
    expect(exName.primaryCandidateName).toBe("Emaar Al Manar")
    expect(exName.canonicalKey).toBe("emaar-manar")

    const oldName = canonicalizeHotelName(
      "madinah",
      "dallah-taibah-old-name-al-majd".replace(/-/g, " ")
    )
    expect(oldName.isPlaceholder).toBe(false)
    expect(oldName.primaryCandidateName).toBe("Dallah Taibah")
    expect(oldName.canonicalKey).toBe("dallah-taibah")

    const shuttleNoise = canonicalizeHotelName(
      "makkah",
      "voco-makkah-shuttle-1800m".replace(/-/g, " ")
    )
    expect(shuttleNoise.isPlaceholder).toBe(false)
    expect(shuttleNoise.primaryCandidateName).toBe("Voco Makkah")
    expect(shuttleNoise.canonicalKey).toBe("voco")

    const roadNoise = canonicalizeHotelName(
      "makkah",
      "al-kiswah-towers-ibrahim-khalil-road".replace(/-/g, " ")
    )
    expect(roadNoise.isPlaceholder).toBe(false)
    expect(roadNoise.primaryCandidateName).toBe("Al Kiswah Towers")
    expect(roadNoise.canonicalKey).toBe("kiswah-tower")

    for (const placeholderSlug of ["any-hotel-in-markazia", "that-hotel"]) {
      const parsed = canonicalizeHotelName(
        "makkah",
        placeholderSlug.replace(/-/g, " ")
      )
      expect(parsed.isPlaceholder).toBe(true)
      expect(parsed.canonicalKey).toBe("")
    }

    mockControls.catalogHotels = [
      makeCatalogHotel("h-manar", "makkah", "Emaar Al Manar"),
      makeCatalogHotel("h-voco", "makkah", "Voco Makkah"),
      makeCatalogHotel("h-kiswah", "makkah", "Al Kiswah Towers"),
      makeCatalogHotel("h-dallah", "madinah", "Dallah Taibah Hotel"),
      makeCatalogHotel("h-abraj", "madinah", "Abraj Tabah Silver"),
    ]

    expect(
      await resolveHotelSpokeRedirectPath(
        "madinah",
        "abraj-taibah-silver-or-similar"
      )
    ).toBe("/hotels/madinah/abraj-tabah-silver")

    expect(
      await resolveHotelSpokeRedirectPath(
        "makkah",
        "emaar-al-manar-ex-emaar-grand"
      )
    ).toBe("/hotels/makkah/emaar-al-manar")
    expect(
      await resolveHotelSpokeRedirectPath(
        "madinah",
        "dallah-taibah-old-name-al-majd"
      )
    ).toBe("/hotels/madinah/dallah-taibah-hotel")
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "voco-makkah-shuttle-1800m")
    ).toBe("/hotels/makkah/voco-makkah")
    expect(
      await resolveHotelSpokeRedirectPath(
        "makkah",
        "al-kiswah-towers-ibrahim-khalil-road"
      )
    ).toBe("/hotels/makkah/al-kiswah-towers")
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "any-hotel-in-markazia")
    ).toBeNull()
    expect(
      await resolveHotelSpokeRedirectPath("madinah", "that-hotel")
    ).toBeNull()
  })

  it("AC-2b: redirects deactivated misplaced cross-city duplicate hotels (and their aliases) while keeping city-qualified deactivated hotels, unknown slugs, and placeholders 404", async () => {
    // covers: AC-2
    const activeMakkahMatherId = "586a9626-d7ea-4293-8a26-2ae1c1cf7555"
    const inactiveMadinahMatherId = "901dd43a-9f3c-40d7-9321-712af7ea1b2a"
    const activeMadinahSafeerId = "ba2c209a-f919-47bd-bf72-c624807c5f13"
    const inactiveMakkahSafeerId = "c7c56761-02b7-480d-bee2-e1fe30931de5"
    const activeMadinahPullmanId = "11111111-1111-4111-8111-111111111111"
    const inactiveMakkahPullmanId = "22222222-2222-4222-8222-222222222222"

    mockControls.catalogHotels = [
      makeCatalogHotel(activeMakkahMatherId, "makkah", "Mather Al Jiwar"),
      makeCatalogHotel(activeMadinahSafeerId, "madinah", "Safeer Sakni 1"),
      makeCatalogHotel(
        "312a8780-8699-4635-8b0c-9e9a95ae52b0",
        "madinah",
        "Rua Fakhama"
      ),
      makeCatalogHotel(
        "4e962736-af21-4355-8642-69e5eb32816e",
        "madinah",
        "The Biltmore Al Madinah"
      ),
      makeCatalogHotel(
        activeMadinahPullmanId,
        "madinah",
        "Pullman Zamzam Madinah"
      ),
    ]
    mockControls.inactiveHotels = [
      {
        id: inactiveMadinahMatherId,
        city: "madinah",
        name: "Mather Al Jewar",
        canonicalKey: "mather-jewar",
        isActive: false,
      },
      {
        id: inactiveMakkahSafeerId,
        city: "makkah",
        name: "Safeer Sakni 1 x Salam Palace",
        canonicalKey: "safeer-sakni-1",
        isActive: false,
      },
      {
        id: inactiveMakkahPullmanId,
        city: "makkah",
        name: "Pullman Zamzam Makkah",
        canonicalKey: "pullman-zamzam",
        isActive: false,
      },
    ]
    mockControls.hotelAliases = [
      {
        hotelId: inactiveMadinahMatherId,
        city: "madinah",
        aliasName: "Mather Al Jewar",
        normalizedAlias: "mather al jewar",
      },
      {
        hotelId: inactiveMadinahMatherId,
        city: "madinah",
        aliasName: "Mather Al Jewar n",
        normalizedAlias: "mather-jewar-n",
      },
      {
        hotelId: inactiveMakkahSafeerId,
        city: "makkah",
        aliasName: "Safeer sakni 1 x salam palace",
        normalizedAlias: "safeer sakni 1 x salam palace",
      },
      {
        hotelId: activeMadinahSafeerId,
        city: "madinah",
        aliasName: "Safeer sakni 1 x salam palace or similar",
        normalizedAlias: "safeer sakni 1 x salam palace",
      },
      {
        hotelId: "312a8780-8699-4635-8b0c-9e9a95ae52b0",
        city: "madinah",
        aliasName: "Rua Luxury",
        normalizedAlias: "rua luxury",
      },
      {
        hotelId: "4e962736-af21-4355-8642-69e5eb32816e",
        city: "madinah",
        aliasName: "The Oberoi Madina",
        normalizedAlias: "the oberoi madina",
      },
    ]

    expect(
      await resolveHotelSpokeRedirectPath("madinah", "mather-al-jewar")
    ).toBe("/hotels/makkah/mather-al-jiwar")
    expect(
      await resolveHotelSpokeRedirectPath("madinah", "mather-al-jewar-n")
    ).toBe("/hotels/makkah/mather-al-jiwar")
    expect(
      await resolveHotelSpokeRedirectPath(
        "makkah",
        "safeer-sakni-1-x-salam-palace"
      )
    ).toBe("/hotels/madinah/safeer-sakni-1")
    expect(
      await resolveHotelSpokeRedirectPath(
        "madinah",
        "safeer-sakni-1-x-salam-palace"
      )
    ).toBe("/hotels/madinah/safeer-sakni-1")
    expect(await resolveHotelSpokeRedirectPath("madinah", "rua-luxury")).toBe(
      "/hotels/madinah/rua-fakhama"
    )
    expect(
      await resolveHotelSpokeRedirectPath("madinah", "the-oberoi-madina")
    ).toBe("/hotels/madinah/the-biltmore-al-madinah")

    // City-qualified deactivated hotel must never bounce to the opposite city's branch
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "pullman-zamzam-makkah")
    ).toBeNull()

    // Unknown opposite-city slug with no inactive row/alias stays 404
    expect(
      await resolveHotelSpokeRedirectPath(
        "makkah",
        "anwar-al-madinah-movenpick"
      )
    ).toBeNull()
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "no-such-hotel-anywhere")
    ).toBeNull()

    // Placeholders stay 404
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "any-hotel-in-markazia")
    ).toBeNull()
    expect(
      await resolveHotelSpokeRedirectPath("madinah", "that-hotel")
    ).toBeNull()
  })

  it("AC-3: emits @type Service without Product/aggregateRating when UmrahFacetSpokeView has 0 offers, emits Product+AggregateOffer when priced, and sets X-Robots-Tag noindex, follow on query URLs", () => {
    // covers: AC-3
    const emptyFacetHtml = renderToStaticMarkup(
      React.createElement(UmrahFacetSpokeView, {
        data: makeSampleFacetData({
          matchingFlightsCount: 0,
          lowestQuadPkr: null,
          highestPkr: null,
        }),
        company: DEFAULT_COMPANY_INFO,
      })
    )
    const emptySchemas = extractJsonLdScripts(emptyFacetHtml)
    const serviceSchema = emptySchemas.find((s) => s["@type"] === "Service")
    expect(serviceSchema).toBeDefined()
    expect(serviceSchema?.serviceType).toBe("Umrah Travel Packages")
    expect(emptySchemas.some((s) => s["@type"] === "Product")).toBe(false)
    expect(emptyFacetHtml).not.toContain('"@type":"Product"')
    expect(emptyFacetHtml).not.toContain('"aggregateRating"')

    const pricedFacetHtml = renderToStaticMarkup(
      React.createElement(UmrahFacetSpokeView, {
        data: makeSampleFacetData({
          matchingFlightsCount: 3,
          lowestQuadPkr: 245000,
          highestPkr: 365000,
        }),
        company: DEFAULT_COMPANY_INFO,
      })
    )
    const pricedSchemas = extractJsonLdScripts(pricedFacetHtml)
    const productSchema = pricedSchemas.find((s) => s["@type"] === "Product")
    expect(productSchema).toBeDefined()
    expect(productSchema?.offers).toEqual(
      expect.objectContaining({
        "@type": "AggregateOffer",
        priceCurrency: "PKR",
        lowPrice: 245000,
        offerCount: 3,
      })
    )
    expect(pricedFacetHtml).toContain('"@type":"Product"')
    expect(pricedFacetHtml).toContain('"@type":"AggregateOffer"')
    expect(pricedFacetHtml).toContain('"lowPrice":245000')
    expect(pricedFacetHtml).not.toContain('"aggregateRating"')

    const queryBuilderRes = proxy(
      new NextRequest(
        "https://alramlahtravels.com/custom-umrah?departureCity=KHI&nights=10"
      )
    )
    expect(queryBuilderRes.headers.get("X-Robots-Tag")).toBe("noindex, follow")

    const cleanFacetRes = proxy(
      new NextRequest(
        "https://alramlahtravels.com/umrah-packages/from-karachi/10-days?utm_source=gbp&utm_campaign=karachi"
      )
    )
    expect(cleanFacetRes.headers.get("X-Robots-Tag")).toBeNull()
    expect(
      hasNonAttributionQueryParams(new URLSearchParams("departureCity=KHI"))
    ).toBe(true)
  })

  it("AC-4: guards GSAP fromTo targets with isConnected checks and try/catch across hero-slider, home-search-hero, haramain-reveal, and marketing-client-islands without crashing when fromTo throws null.replace()", () => {
    // covers: AC-4
    const heroSliderSrc = readWebSource("components/public/hero-slider.tsx")
    const homeSearchHeroSrc = readWebSource(
      "components/public/home/home-search-hero.tsx"
    )
    const haramainRevealSrc = readWebSource(
      "components/motion/haramain-reveal.tsx"
    )
    const marketingIslandsSrc = readWebSource(
      "components/public/marketing-client-islands.tsx"
    )

    for (const [label, src] of [
      ["hero-slider.tsx", heroSliderSrc],
      ["home-search-hero.tsx", homeSearchHeroSrc],
    ] as const) {
      expect(src, `${label} must check isConnected`).toContain("isConnected")
      expect(src, `${label} must query explicit hero copy targets`).toContain(
        'querySelectorAll<HTMLElement>("[data-hero-copy]")'
      )
      expect(src, `${label} must query explicit hero media targets`).toContain(
        'querySelectorAll<HTMLElement>("[data-hero-active-media]")'
      )
      expect(src, `${label} must guard copyTargets.length > 0`).toContain(
        "copyTargets.length > 0"
      )
      expect(src, `${label} must guard mediaTargets.length > 0`).toContain(
        "mediaTargets.length > 0"
      )
      expect(src, `${label} must wrap gsap.fromTo in try/catch`).toMatch(
        /try\s*\{[\s\S]*?gsap\.fromTo\(/
      )
    }

    expect(haramainRevealSrc).toContain("isConnected")
    expect(haramainRevealSrc).toMatch(/try\s*\{[\s\S]*?gsapApi\.fromTo\(/)
    expect(marketingIslandsSrc).toContain("isConnected")
    expect(marketingIslandsSrc).toMatch(/try\s*\{[\s\S]*?gsap\.fromTo\(/)

    // 1. Disconnected DOM element (isConnected: false) skips gsapApi.fromTo completely
    const skippedCalls: unknown[] = []
    const detachedNode = {
      isConnected: false,
      getBoundingClientRect: () => ({ top: 120 }),
    } as unknown as HTMLElement

    const detachedCleanup = runHaramainSectionRevealEffect(
      detachedNode,
      { yOffset: 20, duration: 0.55, delay: 0, once: true },
      {
        ensurePlugins: () => true,
        win: {
          innerHeight: 900,
          addEventListener: () => {},
          removeEventListener: () => {},
        },
        gsapApi: {
          matchMedia: () => ({
            add: (_query, handler) => handler(),
            revert: () => {},
          }),
          fromTo: (target) => {
            skippedCalls.push(target)
          },
          set: () => {},
        },
      }
    )
    expect(skippedCalls).toHaveLength(0)
    expect(() => detachedCleanup()).not.toThrow()

    // 2. Mocked gsapApi.fromTo throwing Sentry JAVASCRIPT-NEXTJS-7 TypeError is caught safely and clears props
    const setFallbackCalls: Array<{
      target: HTMLElement
      vars: Record<string, unknown>
    }> = []
    const activeNode = {
      isConnected: true,
      getBoundingClientRect: () => ({ top: 1400 }),
    } as unknown as HTMLElement

    let cleanup: () => void = () => {}
    expect(() => {
      cleanup = runHaramainSectionRevealEffect(
        activeNode,
        { yOffset: 20, duration: 0.55, delay: 0, once: true },
        {
          ensurePlugins: () => true,
          win: {
            innerHeight: 900,
            addEventListener: () => {},
            removeEventListener: () => {},
          },
          gsapApi: {
            matchMedia: () => ({
              add: (query, handler) => {
                if (query === "(prefers-reduced-motion: no-preference)") {
                  return handler()
                }
                return undefined
              },
              revert: () => {},
            }),
            fromTo: (_target, _fromVars, toVars) => {
              expect(toVars.ease).toBe(HARAMAIN_GSAP_EASE)
              throw new TypeError(
                "Cannot read properties of null (reading 'replace')"
              )
            },
            set: (target, vars) => {
              setFallbackCalls.push({ target, vars })
            },
          },
        }
      )
    }).not.toThrow()

    expect(setFallbackCalls).toEqual([
      {
        target: activeNode,
        vars: { clearProps: "opacity,transform" },
      },
    ])
    expect(() => cleanup()).not.toThrow()

    // 3. HaramainSectionReveal renders safely at full visibility
    const revealHtml = renderToStaticMarkup(
      React.createElement(
        HaramainSectionReveal,
        { as: "section" },
        React.createElement("p", null, "Guarded Haramain Content")
      )
    )
    expect(revealHtml).toContain("Guarded Haramain Content")
    expect(revealHtml).not.toMatch(/opacity:\s*0(?![.\d])/i)
  })
})
