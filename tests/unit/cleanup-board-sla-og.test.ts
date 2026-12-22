import "../setup/hermetic-env"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { generateMetadata as generateGuideMetadata } from "@/app/(public)/guides/[slug]/page"
import { DEFAULT_SLA_OVERDUE_HOURS as STATUS_BADGE_SLA_FALLBACK } from "@/components/layout/status-badge"
import { filterAndSortBoardFlights } from "@/components/public/umrah/umrah-flight-board"
import { GuideArticleView } from "@/components/seo/guide-article-view"
import { DEFAULT_SLA_OVERDUE_HOURS } from "@/lib/constants/admin-labels"
import { UMRAH_AUTHORITY_GUIDES } from "@/lib/seo/guides-catalog"
import {
  buildPublicMetadata,
  DEFAULT_PUBLIC_OG_IMAGE_URL,
} from "@/lib/seo/metadata"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  UmrahBoardFilterInput,
  UmrahBoardResultDto,
} from "@/lib/umrah/flight-matrix-engine"

const WEB_ROOT = process.cwd()

function readWebFile(relPath: string): string {
  return readFileSync(path.resolve(WEB_ROOT, relPath), "utf8")
}

function makeBaseFilters(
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

function makePreviewOption(
  overrides: Partial<PublicFlightHotelOptionDto> = {}
): PublicFlightHotelOptionDto {
  return {
    optionCode: "OPT-01",
    title: "Swissotel Courtyard & Dar Al Taqwa",
    makkahNights: 7,
    madinahNights: 7,
    makkahHotelName: "Swissotel Al Maqam Makkah",
    makkahStars: 5,
    makkahDistanceMeters: 50,
    makkahDistanceLabel: "50m Courtyard",
    makkahDistanceBand: "up_to_300m",
    makkahRoad: "Ibrahim Al Khalil",
    makkahIsShuttle: false,
    madinahHotelName: "Dar Al Taqwa Madinah",
    madinahStars: 5,
    madinahDistanceMeters: 30,
    madinahDistanceLabel: "30m Markaziyah",
    madinahDistanceBand: "up_to_300m",
    madinahRoad: "Northern Markaziyah",
    madinahIsShuttle: false,
    sharingPricePkr: 0,
    quintPricePkr: 0,
    quadPricePkr: 425_000,
    triplePricePkr: 465_000,
    doublePricePkr: 520_000,
    childWithoutBedPricePkr: 0,
    infantPricePkr: 72_000,
    lowestPositivePricePkr: 425_000,
    lowestPositiveRoomType: "quad",
    ...overrides,
  }
}

function makeFlightCard(
  overrides: Partial<PublicFlightGroupCardDto> = {}
): PublicFlightGroupCardDto {
  return {
    packageId: "00000000-0000-4000-8000-000000000101",
    departureId: "00000000-0000-4000-8000-000000000201",
    slug: "15-day-umrah-lahore-swissotel-art-01",
    batchCode: "ART-LHE-01",
    title: "15-Day Gold Umrah from Lahore",
    tier: "gold",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 7,
    madinahNights: 7,
    gatewayCode: "LHE",
    gatewayCityName: "Lahore",
    arrivalAirportCode: "JED",
    returnAirportCode: "JED",
    sectorSummary: "LHE → JED / JED → LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    airlineLogoUrl: null,
    outboundFlightNumber: "SV-739",
    outboundDate: "2027-02-10",
    outboundDepartureTime: "08:30",
    outboundArrivalTime: "12:45",
    outboundTimeWindow: "morning",
    returnFlightNumber: "SV-738",
    returnDate: "2027-02-25",
    returnDepartureTime: "14:15",
    returnArrivalTime: "21:30",
    baggageAllowance: "2x23 KG + 5L Zamzam",
    mealIncluded: true,
    isDirect: true,
    seatsRemaining: 18,
    totalSeats: 35,
    departureStatus: "open",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    totalOptionsCount: 1,
    matchingOptionsCount: 1,
    lowestMatchingPkr: 425_000,
    lowestMatchingRoomType: "quad",
    previewOption: makePreviewOption(),
    closestMakkahMeters: 50,
    infantPricePkr: 72_000,
    isFeatured: true,
    ...overrides,
  }
}

function makeBoard(flights: PublicFlightGroupCardDto[]): UmrahBoardResultDto {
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
      durations: [],
    },
    flights,
    totalFlights: flights.length,
    totalMatchingCombinations: flights.length,
    totalAllFlights: flights.length,
    page: 1,
    pageSize: 20,
    hasMore: false,
    updatedAtIso: "2026-12-17T00:00:00.000Z",
  }
}

describe("Board room-type parity, Admin SLA RSC safety, and OG image hygiene", () => {
  it("filterAndSortBoardFlights enforces strict room-type parity and maxPricePkr projection", () => {
    const initialFilters = makeBaseFilters({ roomType: "any" })
    const flightWithoutSharing = makeFlightCard({
      departureId: "dep-no-sharing",
      lowestMatchingPkr: 425_000,
      lowestMatchingRoomType: "quad",
      previewOption: makePreviewOption({
        sharingPricePkr: 0,
        quadPricePkr: 425_000,
        triplePricePkr: 465_000,
      }),
    })
    const flightWithoutPreview = makeFlightCard({
      departureId: "dep-null-preview",
      previewOption: null,
      lowestMatchingPkr: 410_000,
      lowestMatchingRoomType: "quad",
    })
    const flightWithSharing = makeFlightCard({
      departureId: "dep-with-sharing",
      lowestMatchingPkr: 350_000,
      lowestMatchingRoomType: "sharing",
      previewOption: makePreviewOption({
        sharingPricePkr: 350_000,
        quadPricePkr: 425_000,
        triplePricePkr: 465_000,
        lowestPositivePricePkr: 350_000,
        lowestPositiveRoomType: "sharing",
      }),
    })

    const board = makeBoard([
      flightWithoutSharing,
      flightWithoutPreview,
      flightWithSharing,
    ])

    // 1. Filtering by roomType: "sharing" excludes sharingPricePkr: 0 (no quad price leak) and previewOption: null
    const sharingFiltered = filterAndSortBoardFlights(
      board,
      initialFilters,
      makeBaseFilters({ roomType: "sharing" })
    )
    expect(sharingFiltered.totalFlights).toBe(1)
    expect(sharingFiltered.flights).toHaveLength(1)
    expect(sharingFiltered.flights[0]?.departureId).toBe("dep-with-sharing")
    expect(sharingFiltered.flights[0]?.lowestMatchingPkr).toBe(350_000)
    expect(sharingFiltered.flights[0]?.lowestMatchingRoomType).toBe("sharing")

    // 2. Filtering by roomType: "triple" projects triplePricePkr and excludes previewOption: null
    const tripleFiltered = filterAndSortBoardFlights(
      board,
      initialFilters,
      makeBaseFilters({ roomType: "triple" })
    )
    expect(tripleFiltered.totalFlights).toBe(2)
    expect(
      tripleFiltered.flights.every(
        (f) =>
          f.lowestMatchingPkr === 465_000 &&
          f.lowestMatchingRoomType === "triple"
      )
    ).toBe(true)

    // 3. maxPricePkr checks projected room price (465k > 450k excluded even though quad is 425k)
    const tripleUnder450 = filterAndSortBoardFlights(
      board,
      initialFilters,
      makeBaseFilters({ roomType: "triple", maxPricePkr: 450_000 })
    )
    expect(tripleUnder450.totalFlights).toBe(0)
    expect(tripleUnder450.flights).toHaveLength(0)

    const tripleUnder465 = filterAndSortBoardFlights(
      board,
      initialFilters,
      makeBaseFilters({ roomType: "triple", maxPricePkr: 465_000 })
    )
    expect(tripleUnder465.totalFlights).toBe(2)

    // 4. Multi-option roomType switch sync guard is wired in UmrahFlightBoard
    const boardSource = readWebFile(
      "components/public/umrah/umrah-flight-board.tsx"
    )
    expect(boardSource).toContain("f.totalOptionsCount > 1")
    expect(boardSource).toContain(
      "deferredFilters.roomType !== effectiveInitialFilters.roomType"
    )
  })

  it("keeps DEFAULT_SLA_OVERDUE_HOURS = 2 in server-safe admin-labels.ts and avoids importing it from client status-badge in admin layout", () => {
    expect(DEFAULT_SLA_OVERDUE_HOURS).toBe(2)
    expect(STATUS_BADGE_SLA_FALLBACK).toBe(2)

    const adminLabelsSource = readWebFile("lib/constants/admin-labels.ts")
    expect(adminLabelsSource.trimStart().startsWith('"use client"')).toBe(false)
    expect(adminLabelsSource.trimStart().startsWith("'use client'")).toBe(false)

    const layoutSource = readWebFile("app/admin/(dashboard)/layout.tsx")
    expect(layoutSource).toMatch(
      /import\s*\{\s*DEFAULT_SLA_OVERDUE_HOURS\s*\}\s*from\s*["']@\/lib\/constants\/admin-labels["']/
    )
    expect(layoutSource).not.toMatch(
      /import\s*\{[^}]*DEFAULT_SLA_OVERDUE_HOURS[^}]*\}\s*from\s*["']@\/components\/layout\/status-badge["']/
    )
  })

  it("defaults public OG & guide JSON-LD images to DEFAULT_PUBLIC_OG_IMAGE_URL without unhashed /opengraph-image sub-paths", async () => {
    expect(DEFAULT_PUBLIC_OG_IMAGE_URL).toBe(
      "https://alramlahtravels.com/brand/og-share-1200x630.png"
    )

    const defaultMeta = buildPublicMetadata({
      path: "/guides",
      title: "Umrah Guides Pakistan & Lahore 2027",
      description:
        "Read 15 Askari 10 Lahore desk guides on 15-day and 21-day Umrah costs, Saudi Visa Bio, Nusuk Rawdah permits, and family travel.",
    })
    expect(defaultMeta.openGraph?.images).toEqual([
      {
        url: DEFAULT_PUBLIC_OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "Umrah Guides Pakistan & Lahore 2027 | Al Ramlah Travels",
      },
    ])
    expect(defaultMeta.twitter?.images).toEqual([DEFAULT_PUBLIC_OG_IMAGE_URL])

    const sampleGuide = UMRAH_AUTHORITY_GUIDES[0]!
    const guideMeta = await generateGuideMetadata({
      params: Promise.resolve({ slug: sampleGuide.slug }),
    })
    expect(guideMeta.openGraph?.images).toEqual([
      expect.objectContaining({ url: DEFAULT_PUBLIC_OG_IMAGE_URL }),
    ])
    expect(guideMeta.twitter?.images).toEqual([DEFAULT_PUBLIC_OG_IMAGE_URL])

    const guideHtml = renderToStaticMarkup(
      React.createElement(GuideArticleView, {
        guide: sampleGuide,
        rateSnapshot: {
          shortTermVisaPkr: 38_000,
          longTermVisaPkr: 62_000,
          lahoreLowestPackagePkr: 285_000,
          lahore15DayLowestPkr: 295_000,
          lahore21DayLowestPkr: 340_000,
          lahoreUpcomingFlightsCount: 4,
        },
      })
    )
    expect(guideHtml).toContain(DEFAULT_PUBLIC_OG_IMAGE_URL)
    expect(guideHtml).not.toContain("/opengraph-image")

    const guidePageSource = readWebFile("app/(public)/guides/[slug]/page.tsx")
    const guideViewSource = readWebFile("components/seo/guide-article-view.tsx")
    expect(guidePageSource).not.toContain("/opengraph-image")
    expect(guideViewSource).not.toContain("/opengraph-image")

    // Orphaned route-group OG generators removed; supported ones preserved
    expect(
      existsSync(
        path.resolve(WEB_ROOT, "app/(public)/group-tickets/opengraph-image.tsx")
      )
    ).toBe(false)
    expect(
      existsSync(
        path.resolve(WEB_ROOT, "app/(public)/guides/[slug]/opengraph-image.tsx")
      )
    ).toBe(false)
    expect(existsSync(path.resolve(WEB_ROOT, "app/opengraph-image.tsx"))).toBe(
      true
    )
    expect(
      existsSync(
        path.resolve(
          WEB_ROOT,
          "app/(public)/umrah-packages/[slug]/opengraph-image.tsx"
        )
      )
    ).toBe(true)
  })
})
