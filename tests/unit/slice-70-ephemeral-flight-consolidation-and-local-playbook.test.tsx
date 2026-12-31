import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { LocalAuthorityKitCard } from "@/components/admin/settings/local-authority-kit-card"
import { HotelDetailSpokeView } from "@/components/seo/hotel-detail-spoke-view"
import { Ramadan2027View } from "@/components/seo/ramadan-2027-view"
import { UmrahPackageComparisonTable } from "@/components/seo/umrah-package-comparison-table"
import {
  AL_RAMLAH_LOCAL_SEO_GROWTH_CHECKLIST,
  PAKISTAN_NAP_CITATION_DIRECTORIES,
} from "@/lib/seo/google-review-qr"
import type { HotelDetailSpokeData } from "@/lib/seo/hotel-spokes"
import {
  buildCanonicalPackageIndexResolution,
  type PublicGroupPackageDto,
  type PublicHotelDto,
} from "@/lib/seo/public-queries"
import { isEphemeralDateHashPackageSlug } from "@/lib/seo/slugs"

const NOW = new Date("2026-12-12T06:00:00Z")

function makeSampleHotel(): PublicHotelDto {
  return {
    id: "hotel-1",
    name: "Fairmont Makkah Clock Royal Tower",
    city: "makkah",
    starRating: 5,
    distanceMeters: 50,
    distanceLabel: "50m to Masjid al-Haram",
    accessType: "walking",
    imageUrl: null,
    galleryUrls: [],
    amenities: ["WiFi", "Haram View"],
    allowsSharedRooms: false,
    allowsPrivateRooms: true,
    availableRoomTypes: ["double", "triple", "quad"],
    offersDining: true,
    availableMealPlans: ["room_only", "breakfast"],
    mealsAvailable: true,
    validFrom: "2026-01-01",
    validUntil: "2027-12-31",
    locationNotes: "Abraj Al Bait Clock Tower",
    isVerified: true,
    googleMapsUrl:
      "https://www.google.com/maps/search/?api=1&query=Fairmont+Makkah+Clock+Royal+Tower",
    latitude: 21.4187,
    longitude: 39.8257,
    isFeatured: true,
    sortOrder: 1,
    updatedAt: NOW,
  }
}

function makeSamplePackage(
  overrides: Partial<PublicGroupPackageDto>
): PublicGroupPackageDto {
  return {
    id: overrides.id ?? "pkg-1",
    slug: overrides.slug ?? "royal-ramadan-15-day-luxury-umrah",
    title: overrides.title ?? "Royal Ramadan 15-Day Umrah Package",
    tier: overrides.tier ?? "gold",
    packageMode: overrides.packageMode ?? "with_flight",
    durationDays: overrides.durationDays ?? 15,
    makkahNights: overrides.makkahNights ?? 8,
    madinahNights: overrides.madinahNights ?? 6,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    quadPricePkr: overrides.quadPricePkr ?? 295000,
    triplePricePkr: overrides.triplePricePkr ?? 315000,
    doublePricePkr: overrides.doublePricePkr ?? 350000,
    sharingPricePkr: overrides.sharingPricePkr ?? 275000,
    quintPricePkr: overrides.quintPricePkr ?? 285000,
    childWithoutBedPricePkr: 195000,
    infantPricePkr: 85000,
    makkahHotelNameSnapshot: "Fairmont Makkah Clock Royal Tower",
    makkahDistanceMeters: 50,
    makkahStars: 5,
    makkahIsShuttle: false,
    madinahHotelNameSnapshot: "Pullman Zamzam Madinah",
    madinahDistanceMeters: 150,
    madinahStars: 5,
    madinahIsShuttle: false,
    giftedInclusions: ["Umrah Visa", "Haramain Transfers"],
    multiHotelOptions: [],
    highlights: ["Ramadan 2027 confirmed group departure"],
    isFeatured: true,
    isActive: true,
    sortOrder: 1,
    updatedAt: NOW,
    airline: {
      id: "air-sv",
      name: "Saudia",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: true,
    },
    makkahHotel: makeSampleHotel(),
    madinahHotel: null,
    departures: overrides.departures ?? [
      {
        id: "dep-1",
        packageId: overrides.id ?? "pkg-1",
        batchCode: "ART-SV733-01",
        departureCityId: "city-lhe",
        departureCity: {
          id: "city-lhe",
          cityName: "Lahore",
          name: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
        },
        departureDate: "2027-02-20",
        returnDate: "2027-03-07",
        totalSeats: 40,
        bookedSeats: 10,
        seatsRemaining: 30,
        status: "open",
        quintPriceOverridePkr: null,
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        sharingPriceOverridePkr: null,
        outboundFlightNumber: "SV-733",
        returnFlightNumber: "SV-734",
        flightScheduleSummary: "LHE-JED / MED-LHE",
        routingNote: "Direct Saudia",
        baggageAllowance: "30kg + 7kg",
        updatedAt: NOW,
      },
    ],
  }
}

describe("Slice 70 (Spec 0050): Ephemeral Flight Canonical Consolidation & Al Ramlah Local Authority Playbook", () => {
  it("Spec 0050 AC-1: marks active priced ephemeral date-hash flights noindex,follow with self-canonical and evergreenHubPath while keeping manual packages indexed and expired flights 308", () => {
    // covers: AC-1
    expect(
      isEphemeralDateHashPackageSlug(
        "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
      )
    ).toBe(true)
    expect(
      isEphemeralDateHashPackageSlug("15-day-umrah-lahore-flexible-ab12cd")
    ).toBe(true)
    expect(
      isEphemeralDateHashPackageSlug("royal-ramadan-15-day-luxury-umrah")
    ).toBe(false)

    const resolution = buildCanonicalPackageIndexResolution({
      todayPktIso: "2026-12-12",
      packages: [
        {
          id: "curated-1",
          slug: "royal-ramadan-15-day-luxury-umrah",
          title: "Royal Ramadan 15-Day Luxury Umrah",
          durationDays: 15,
          tier: "vip_5star",
          isActive: true,
          quadPricePkr: 485000,
          triplePricePkr: 525000,
          doublePricePkr: 585000,
          sharingPricePkr: 445000,
          quintPricePkr: 465000,
          makkahHotelNameSnapshot: "Fairmont Makkah",
          madinahHotelNameSnapshot: "Anwar Al Madinah",
          multiHotelOptions: [],
          updatedAt: NOW,
        },
        {
          id: "ephemeral-priced",
          slug: "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91",
          title: "15 Days Umrah Package from Lahore via Saudia",
          durationDays: 15,
          tier: "economy",
          isActive: true,
          quadPricePkr: 238000,
          triplePricePkr: 248000,
          doublePricePkr: 268000,
          sharingPricePkr: 228000,
          quintPricePkr: 233000,
          makkahHotelNameSnapshot: "Al Ebaa Hotel",
          madinahHotelNameSnapshot: "Saja Al Madinah",
          multiHotelOptions: [],
          updatedAt: NOW,
        },
        {
          id: "ephemeral-unpriced",
          slug: "15-day-umrah-lahore-pa-470-2026-12-29-cc99aa",
          title: "15 Days Draft Flight",
          durationDays: 15,
          tier: "economy",
          isActive: true,
          quadPricePkr: 0,
          triplePricePkr: 0,
          doublePricePkr: 0,
          sharingPricePkr: 0,
          quintPricePkr: 0,
          makkahHotelNameSnapshot: "Draft Hotel",
          madinahHotelNameSnapshot: "Draft Madinah",
          multiHotelOptions: [],
          updatedAt: NOW,
        },
        {
          id: "ephemeral-expired",
          slug: "21-day-umrah-islamabad-pa-270-2026-12-06-25c634",
          title: "21 Days Umrah Package from Islamabad",
          durationDays: 21,
          tier: "economy",
          isActive: true,
          quadPricePkr: 255000,
          triplePricePkr: 265000,
          doublePricePkr: 285000,
          sharingPricePkr: 245000,
          quintPricePkr: 250000,
          makkahHotelNameSnapshot: "Expired Hotel",
          madinahHotelNameSnapshot: "Expired Madinah",
          multiHotelOptions: [],
          updatedAt: NOW,
        },
      ],
      departures: [
        {
          packageId: "curated-1",
          departureDate: "2027-02-20",
          status: "open",
          airportCode: "LHE",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: NOW,
        },
        {
          packageId: "ephemeral-priced",
          departureDate: "2026-12-25",
          status: "open",
          airportCode: "LHE",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: NOW,
        },
        {
          packageId: "ephemeral-unpriced",
          departureDate: "2026-12-29",
          status: "open",
          airportCode: "LHE",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: NOW,
        },
        {
          packageId: "ephemeral-expired",
          departureDate: "2026-12-06",
          status: "open",
          airportCode: "ISB",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: NOW,
        },
      ],
    })

    // Only curated manual package enters indexable/sitemap
    expect(resolution.indexable.map((entry) => entry.slug)).toEqual([
      "royal-ramadan-15-day-luxury-umrah",
    ])

    const curatedMeta = resolution.bySlug.get(
      "royal-ramadan-15-day-luxury-umrah"
    )
    expect(curatedMeta).toMatchObject({
      noIndex: false,
      followLinks: true,
      isCanonicalRepresentative: true,
      canonicalPath: "/umrah-packages/royal-ramadan-15-day-luxury-umrah",
      expiredRedirectPath: null,
    })

    const activeEphemeralMeta = resolution.bySlug.get(
      "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
    )
    expect(activeEphemeralMeta).toMatchObject({
      noIndex: true,
      followLinks: true,
      isCanonicalRepresentative: false,
      canonicalPath:
        "/umrah-packages/15-day-umrah-lahore-sv-733-2026-12-25-2a0f91",
      evergreenHubPath: "/umrah-packages/from-lahore/15-days",
      expiredRedirectPath: null,
    })

    const unpricedEphemeralMeta = resolution.bySlug.get(
      "15-day-umrah-lahore-pa-470-2026-12-29-cc99aa"
    )
    expect(unpricedEphemeralMeta).toMatchObject({
      noIndex: true,
      followLinks: false,
      isCanonicalRepresentative: false,
      canonicalPath:
        "/umrah-packages/15-day-umrah-lahore-pa-470-2026-12-29-cc99aa",
    })

    const expiredEphemeralMeta = resolution.bySlug.get(
      "21-day-umrah-islamabad-pa-270-2026-12-06-25c634"
    )
    expect(expiredEphemeralMeta).toMatchObject({
      noIndex: false,
      followLinks: true,
      expiredRedirectPath: "/umrah-packages/from-islamabad/21-days",
      canonicalPath: "/umrah-packages/from-islamabad/21-days",
      evergreenHubPath: "/umrah-packages/from-islamabad/21-days",
    })
  })

  it("Spec 0050 AC-2: package detail route excludes ephemeral slugs from generateStaticParams, emits noindex,follow in generateMetadata, and renders 5-level evergreen breadcrumbs", () => {
    // covers: AC-2
    const pageSource = readFileSync(
      resolve(process.cwd(), "app/(public)/umrah-packages/[slug]/page.tsx"),
      "utf8"
    )

    expect(pageSource).toContain("isEphemeralDateHashPackageSlug")
    expect(pageSource).toContain("seoResolution.followLinks")
    expect(pageSource).toContain("index: false")
    expect(pageSource).toContain("follow: true")
    expect(pageSource).toContain("resolveEvergreenSpokeWithMatrixCheck")
    expect(pageSource).toContain("resolveAnyPakistanGatewayCity")
    expect(pageSource).toContain("resolvedEvergreenHubPath")
    expect(pageSource).toContain("Days Packages")
    expect(pageSource).toContain("All {durationFacetDays} Days from")
  })

  it("Spec 0050 AC-3: attaches rel=nofollow on ephemeral date-hash flight links across public components while keeping curated package and evergreen hub links followed", () => {
    // covers: AC-3
    const ephemeralSlug = "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
    const curatedSlug = "royal-ramadan-15-day-luxury-umrah"

    const ephemeralPkg = makeSamplePackage({
      id: "pkg-eph",
      slug: ephemeralSlug,
      title: "Ramadan 15 Days Umrah Package from Lahore via Saudia",
    })
    const curatedPkg = makeSamplePackage({
      id: "pkg-cur",
      slug: curatedSlug,
      title: "Royal Ramadan 15-Day Luxury Umrah",
    })

    // 1. UmrahPackageComparisonTable
    const tableHtml = renderToStaticMarkup(
      React.createElement(UmrahPackageComparisonTable, {
        packages: [ephemeralPkg, curatedPkg],
      })
    )
    expect(tableHtml).toMatch(
      new RegExp(
        `<a[^>]*href="/umrah-packages/${ephemeralSlug}"[^>]*rel="nofollow"|<a[^>]*rel="nofollow"[^>]*href="/umrah-packages/${ephemeralSlug}"`
      )
    )
    const curatedTableLinkMatch = tableHtml.match(
      new RegExp(`<a[^>]*href="/umrah-packages/${curatedSlug}"[^>]*>`)
    )
    expect(curatedTableLinkMatch?.[0]).toBeTruthy()
    expect(curatedTableLinkMatch?.[0]).not.toContain('rel="nofollow"')

    // 2. Ramadan2027View
    const ramadanHtml = renderToStaticMarkup(
      React.createElement(Ramadan2027View, {
        packages: [ephemeralPkg, curatedPkg],
      })
    )
    expect(ramadanHtml).toMatch(
      new RegExp(
        `<a[^>]*href="/umrah-packages/${ephemeralSlug}"[^>]*rel="nofollow"|<a[^>]*rel="nofollow"[^>]*href="/umrah-packages/${ephemeralSlug}"`
      )
    )
    const curatedRamadanLink = ramadanHtml.match(
      new RegExp(`<a[^>]*href="/umrah-packages/${curatedSlug}"[^>]*>`)
    )
    expect(curatedRamadanLink?.[0]).toBeTruthy()
    expect(curatedRamadanLink?.[0]).not.toContain('rel="nofollow"')

    // 3. HotelDetailSpokeView
    const hotelData: HotelDetailSpokeData = {
      city: "makkah",
      cityLabel: "Makkah",
      arabicCity: "مكة المكرمة",
      arabicMosque: "المسجد الحرام",
      sacredMosqueName: "Masjid al-Haram",
      hotelSlug: "fairmont-makkah-clock-royal-tower",
      canonicalPath: "/hotels/makkah/fairmont-makkah-clock-royal-tower",
      canonicalUrl:
        "https://alramlahtravels.com/hotels/makkah/fairmont-makkah-clock-royal-tower",
      displayName: "Fairmont Makkah Clock Royal Tower",
      distanceMetricLabel: "50m walking to Masjid al-Haram",
      accessSummary: "Direct Haram courtyard access",
      hotel: makeSampleHotel(),
      matchingPackages: [
        {
          id: "pkg-eph",
          slug: ephemeralSlug,
          title: "15 Days Ephemeral Flight",
          tier: "economy",
          tierLabel: "Economy",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          packageMode: "with_flight",
          airlineName: "Saudia",
          quadPricePkr: 245000,
          lowestPricePkr: 235000,
          matchedOptionLabel: "Economy Option",
          nextDepartureDate: "2026-12-25",
          gatewayCodes: ["LHE"],
        },
        {
          id: "pkg-cur",
          slug: curatedSlug,
          title: "Royal Ramadan Curated",
          tier: "vip_5star",
          tierLabel: "VIP 5-Star",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          packageMode: "with_flight",
          airlineName: "Saudia",
          quadPricePkr: 485000,
          lowestPricePkr: 445000,
          matchedOptionLabel: "VIP Option",
          nextDepartureDate: "2027-02-20",
          gatewayCodes: ["LHE"],
        },
      ],
      siblingHotels: [],
      faqs: [],
    }
    const hotelHtml = renderToStaticMarkup(
      React.createElement(HotelDetailSpokeView, { data: hotelData })
    )
    expect(hotelHtml).toMatch(
      new RegExp(
        `<a[^>]*href="/umrah-packages/${ephemeralSlug}"[^>]*rel="nofollow"|<a[^>]*rel="nofollow"[^>]*href="/umrah-packages/${ephemeralSlug}"`
      )
    )
    const curatedHotelLink = hotelHtml.match(
      new RegExp(`<a[^>]*href="/umrah-packages/${curatedSlug}"[^>]*>`)
    )
    expect(curatedHotelLink?.[0]).toBeTruthy()
    expect(curatedHotelLink?.[0]).not.toContain('rel="nofollow"')

    // 4. UmrahFlightBoard client source guard
    const boardSource = readFileSync(
      resolve(process.cwd(), "components/public/umrah/umrah-flight-board.tsx"),
      "utf8"
    )
    expect(boardSource).toContain("isEphemeralDateHashPackageSlug")
    expect(boardSource).toMatch(
      /rel=\{\s*isEphemeralDateHashPackageSlug\(flight\.slug\)\s*\?\s*"nofollow"\s*:\s*undefined\s*\}/
    )
  })

  it("Spec 0050 AC-4 & AC-5: ships RB-13 Askari 10 GBP/Citations/Backlinks playbook, 20 unique NAP directories, and 4-phase UTM growth checklist in /admin/settings with zero OD-10 violations", () => {
    // covers: AC-4, AC-5
    const rb13 = readFileSync(
      resolve(
        process.cwd(),
        "docs/audit/runbooks/RB-13-gbp-citations-and-backlinks-playbook.md"
      ),
      "utf8"
    )
    expect(rb13).toContain("RB-13")
    expect(rb13).toContain("Office No. 38, Street 1, Sector C, Askari 10")
    expect(rb13).toContain("ChIJMSIefoEPGTkRVNq64NmWRjE")
    expect(rb13).toContain("+92 327 4029701")
    expect(rb13).toContain("Phase 1")
    expect(rb13).toContain("Phase 2")
    expect(rb13).toContain("Phase 3")
    expect(rb13).toContain("Phase 4")

    expect(PAKISTAN_NAP_CITATION_DIRECTORIES).toHaveLength(20)
    const uniqueDirIds = new Set(
      PAKISTAN_NAP_CITATION_DIRECTORIES.map((dir) => dir.id)
    )
    expect(uniqueDirIds.size).toBe(20)
    for (const dir of PAKISTAN_NAP_CITATION_DIRECTORIES) {
      expect(dir.submissionUrl).toMatch(/^https:\/\//)
    }

    expect(AL_RAMLAH_LOCAL_SEO_GROWTH_CHECKLIST).toHaveLength(6)
    const utmItems = AL_RAMLAH_LOCAL_SEO_GROWTH_CHECKLIST.filter(
      (item) => Boolean(item.utmCopyUrl)
    )
    expect(utmItems.length).toBeGreaterThanOrEqual(4)
    for (const item of utmItems) {
      expect(item.utmCopyUrl).toContain("utm_source=")
      expect(item.utmCopyUrl).toContain("https://alramlahtravels.com")
    }

    const adminKitHtml = renderToStaticMarkup(
      React.createElement(LocalAuthorityKitCard, {
        dtsLicense: "",
        moraLicense: "",
        iataCode: "",
        ntnNumber: "",
      })
    )
    expect(adminKitHtml).toContain("Runbook RB-13")
    expect(adminKitHtml).toContain("20-Directory Pakistan")
    expect(adminKitHtml).toContain("0 to 50")
    expect(adminKitHtml).toContain("Copy Lahore 15-Day GBP URL")
    expect(adminKitHtml.toLowerCase()).not.toMatch(
      /aggregaterating|4\.9\s*\/?\s*5|5\.0\s*★|cashback|discount for review/
    )
  })
})
