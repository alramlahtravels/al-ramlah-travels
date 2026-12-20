// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7
import "../setup/hermetic-env"
import { readFileSync } from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { QuickHotelQuoteDrawer } from "@/components/public/quick-hotel-quote-drawer"
import { HotelDetailSpokeView } from "@/components/seo/hotel-detail-spoke-view"
import {
  buildHotelDetailPath,
  collectSafeHotelGalleryUrls,
  formatHotelDistanceFromMosque,
  sanitizeSafeHotelPhotoUrl,
  slugifyHotelName,
} from "@/lib/domain/hotel-canonical"
import type {
  HotelDetailSpokeData,
  HotelMatchedPackageItem,
  HotelNearbyPricedAlternative,
} from "@/lib/seo/hotel-spokes"
import type { PublicFlightGroupCardDto } from "@/lib/umrah/flight-matrix-engine"
import { formatHotelDisplayName } from "@/lib/umrah/display-formatters"

const WEB_ROOT = process.cwd()

function readWebFile(relPath: string): string {
  return readFileSync(path.resolve(WEB_ROOT, relPath), "utf8")
}

function buildHotelSpokeFixture(
  overrides: Partial<HotelDetailSpokeData> = {},
  hotelOverrides: Partial<HotelDetailSpokeData["hotel"]> = {}
): HotelDetailSpokeData {
  return {
    city: "makkah",
    cityLabel: "Makkah",
    arabicCity: "مكة المكرمة",
    arabicMosque: "المسجد الحرام",
    sacredMosqueName: "Masjid al-Haram",
    hotelSlug: "shuttle-sanctuary-makkah",
    canonicalPath: "/hotels/makkah/shuttle-sanctuary-makkah",
    canonicalUrl:
      "https://alramlahtravels.com/hotels/makkah/shuttle-sanctuary-makkah",
    displayName: formatHotelDisplayName("SHUTTLE SANCTUARY MAKKAH"),
    distanceMetricLabel: "Shuttle Service to Masjid al-Haram",
    accessSummary: "24/7 Haram Shuttle Service",
    hotel: {
      id: "54000000-0000-4000-8000-000000000074",
      name: "Shuttle Sanctuary Makkah",
      city: "makkah",
      starRating: 4,
      distanceMeters: null,
      distanceLabel: "Shuttle Service to Masjid al-Haram",
      accessType: "shuttle",
      locationNotes: "Kudai Shuttle Corridor",
      imageUrl: "/brand/og-share-1200x630.png",
      galleryUrls: [],
      googleMapsUrl: "https://maps.app.goo.gl/test",
      latitude: 21.4012,
      longitude: 39.8265,
      amenities: ["24/7 Haram Shuttle", "High-Speed Wi-Fi"],
      allowsSharedRooms: true,
      availableRoomTypes: ["quad", "triple", "double"],
      offersDining: false,
      availableMealPlans: [],
      isFeatured: false,
      isVerified: true,
      ...hotelOverrides,
    },
    matchingPackages: [],
    nearbyPricedAlternatives: [],
    siblingHotels: [
      {
        name: "Swissotel Makkah",
        slug: "swissotel-makkah",
        href: "/hotels/makkah/swissotel-makkah",
        starRating: 5,
        distanceLabel: "150 m",
        accessType: "walking",
      },
    ],
    faqs: [
      {
        question: "How far is Shuttle Sanctuary Makkah from Masjid al-Haram?",
        answer:
          "Operates a dedicated 24/7 shuttle service directly to Masjid al-Haram.",
      },
    ],
    ...overrides,
  }
}

function extractJsonLdObjects(html: string): Array<Record<string, unknown>> {
  const matches = html.matchAll(
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g
  )
  const parsed: Array<Record<string, unknown>> = []
  for (const match of matches) {
    const raw = match[1]?.trim()
    if (!raw) continue
    const decoded = JSON.parse(raw) as unknown
    if (decoded && typeof decoded === "object" && !Array.isArray(decoded)) {
      parsed.push(decoded as Record<string, unknown>)
    }
  }
  return parsed
}

describe("Slice 74 (Spec 0054 · Feature #78): Hotels & Quick Room Quote Drawer", () => {
  it("sanitizeSafeHotelPhotoUrl rejects brand/airline/logo/og-share/unsplash URLs and preserves real hotel photos (covers: AC-1)", () => {
    const rejectedUrls = [
      "/brand/og-share-1200x630.png",
      "/brand/makkah-haram.webp",
      "/airlines/sv.png",
      "/logo.jpg",
      "/logo-mark.png",
      "/icon.png",
      "/opengraph-image",
      "https://alramlahtravels.com/brand/og-share-1200x630.png",
      "https://images.unsplash.com/photo-1",
    ]

    for (const candidate of rejectedUrls) {
      expect(sanitizeSafeHotelPhotoUrl(candidate)).toBeNull()
    }

    expect(sanitizeSafeHotelPhotoUrl("/hotels/fairmont-local.webp")).toBe(
      "/hotels/fairmont-local.webp"
    )
    expect(
      sanitizeSafeHotelPhotoUrl(
        "https://r2.alramlahtravels.com/hotels/real.webp"
      )
    ).toBe("https://r2.alramlahtravels.com/hotels/real.webp")

    expect(
      collectSafeHotelGalleryUrls("/brand/og-share-1200x630.png", [])
    ).toEqual([])
  })

  it("formatHotelDistanceFromMosque formats raw distances cleanly without duplicating mosque prepositions (covers: AC-2)", () => {
    expect(formatHotelDistanceFromMosque("250 m", "Masjid al-Haram")).toBe(
      "250 m from Masjid al-Haram"
    )
    expect(
      formatHotelDistanceFromMosque(
        "Shuttle Service to Masjid al-Haram",
        "Masjid al-Haram"
      )
    ).toBe("Shuttle Service to Masjid al-Haram")
    expect(
      formatHotelDistanceFromMosque(
        "350 m from Masjid an-Nabawi",
        "Masjid an-Nabawi"
      )
    ).toBe("350 m from Masjid an-Nabawi")
  })

  it("HotelDetailSpokeView renders single Google Maps CTA, clean distance copy, omits placeholder image JSON-LD while keeping hasMap, and promotes Request Room Rate drawer CTA (covers: AC-3)", () => {
    const spokeData = buildHotelSpokeFixture()
    const html = renderToStaticMarkup(
      React.createElement(HotelDetailSpokeView, { data: spokeData })
    )

    expect((html.match(/Open in Google Maps/g) ?? []).length).toBe(1)
    expect(html).not.toContain("from Masjid al-Haram from")
    expect(html).not.toContain("to Masjid al-Haram from")
    expect(html).not.toContain("og-share")
    expect(html).not.toContain("View photo")

    const jsonLdBlocks = extractJsonLdObjects(html)
    const hotelJsonLd = jsonLdBlocks.find((item) => item["@type"] === "Hotel")
    expect(hotelJsonLd).toBeDefined()
    expect(hotelJsonLd?.image).toBeUndefined()
    expect(hotelJsonLd?.hasMap).toBe("https://maps.app.goo.gl/test")

    expect(html).toContain("Request Room Rate")
    expect(html).toContain("min-h-11")
    expect(html).toContain("Customize in full builder")
    expect(html).toContain(
      `href="/umrah-packages?q=${encodeURIComponent(spokeData.displayName)}"`
    )
    expect(html).not.toContain("WhatsApp Makkah Hotel Desk")
  })

  it("HotelDetailSpokeView renders Active Umrah Packages flight cards before FAQs and preserves rel=nofollow on ephemeral slugs (covers: AC-4)", () => {
    const ephemeralSlug = "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
    const canonicalPkgSlug = "15-days-gold-umrah-lahore"
    const matchingPackages: HotelMatchedPackageItem[] = [
      {
        id: "54000000-0000-4000-8000-000000000101",
        slug: canonicalPkgSlug,
        title: "15 Days Gold Umrah from Lahore",
        tier: "gold",
        tierLabel: "Gold",
        durationDays: 15,
        makkahNights: 8,
        madinahNights: 6,
        packageMode: "with_flight",
        airlineName: "Saudia",
        quadPricePkr: 315_000,
        lowestPricePkr: 315_000,
        matchedOptionLabel: "Quad Room",
        nextDepartureDate: "2026-12-25",
        gatewayCodes: ["LHE"],
      },
      {
        id: "54000000-0000-4000-8000-000000000102",
        slug: ephemeralSlug,
        title: "15 Day Umrah Lahore SV 733 Batch",
        tier: "silver",
        tierLabel: "Silver",
        durationDays: 15,
        makkahNights: 8,
        madinahNights: 6,
        packageMode: "with_flight",
        airlineName: "Saudia",
        quadPricePkr: 279_000,
        lowestPricePkr: 279_000,
        matchedOptionLabel: null,
        nextDepartureDate: "2026-12-25",
        gatewayCodes: ["LHE"],
      },
    ]

    const spokeData = buildHotelSpokeFixture({ matchingPackages })
    const html = renderToStaticMarkup(
      React.createElement(HotelDetailSpokeView, { data: spokeData })
    )

    const flightCardsIdx = html.indexOf('data-slot="hotel-spoke-flight-cards"')
    const articleCardIdx = html.indexOf("<article")
    const packagesHeadingIdx = html.indexOf("Active Umrah Packages Featuring")
    const faqsHeadingIdx = html.indexOf("Frequently Asked Questions:")

    expect(packagesHeadingIdx).toBeGreaterThan(-1)
    expect(flightCardsIdx).toBeGreaterThan(-1)
    expect(articleCardIdx).toBeGreaterThan(flightCardsIdx)
    expect(faqsHeadingIdx).toBeGreaterThan(-1)
    expect(flightCardsIdx).toBeLessThan(faqsHeadingIdx)
    expect(packagesHeadingIdx).toBeLessThan(faqsHeadingIdx)

    const ephemeralLinkMatch = html.match(
      new RegExp(`<a[^>]*href="/umrah-packages/${ephemeralSlug}"[^>]*>`, "g")
    )
    expect(ephemeralLinkMatch).not.toBeNull()
    expect(ephemeralLinkMatch?.length).toBeGreaterThanOrEqual(1)
    for (const anchorTag of ephemeralLinkMatch ?? []) {
      expect(anchorTag).toContain('rel="nofollow"')
    }
  })

  it("HotelDetailSpokeView renders Umrah Flight Cards with city quick-filters, 6-card cap, and Show More Departures when matchingFlightCards are provided", () => {
    const ephemeralSlug = "15-day-umrah-lahore-sv-733-2026-12-25-2a0f91"
    const curatedSlug = "15-days-gold-umrah-karachi"
    const makeFlightCard = (
      idx: number,
      gatewayCode: string,
      gatewayCityName: string,
      slug: string
    ): PublicFlightGroupCardDto => ({
      packageId: `54000000-0000-4000-8000-00000000030${idx}`,
      departureId: `54000000-0000-4000-8000-00000000040${idx}`,
      slug,
      batchCode: `ART-${idx}`,
      title: `15 Days Umrah from ${gatewayCityName}`,
      tier: "gold",
      packageMode: "with_flight",
      durationDays: 15,
      makkahNights: 8,
      madinahNights: 6,
      gatewayCode,
      gatewayCityName,
      arrivalAirportCode: "JED",
      returnAirportCode: "JED",
      sectorSummary: `${gatewayCode}-JED-${gatewayCode}`,
      airlineName: "Saudia",
      airlineIataCode: "SV",
      airlineLogoUrl: null,
      outboundFlightNumber: `SV 73${idx}`,
      outboundDate: "2026-12-25",
      outboundDepartureTime: "08:30",
      outboundArrivalTime: "12:45",
      outboundTimeWindow: "morning",
      returnFlightNumber: `SV 73${idx + 1}`,
      returnDate: "2027-01-09",
      returnDepartureTime: "14:20",
      returnArrivalTime: "21:40",
      baggageAllowance: "23kg + 23kg",
      mealIncluded: true,
      isDirect: true,
      seatsRemaining: 8,
      totalSeats: 20,
      departureStatus: "open",
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: false,
      giftedInclusions: [],
      totalOptionsCount: 4,
      matchingOptionsCount: 2,
      lowestMatchingPkr: 245_000 + idx * 5_000,
      lowestMatchingRoomType: "quad",
      previewOption: {
        optionCode: `OPT-${idx}`,
        title: "Shuttle Sanctuary Makkah",
        makkahNights: 8,
        madinahNights: 6,
        makkahHotelName: "Shuttle Sanctuary Makkah",
        makkahStars: 4,
        makkahDistanceMeters: null,
        makkahDistanceLabel: "Shuttle Service",
        makkahDistanceBand: "shuttle",
        makkahRoad: null,
        makkahIsShuttle: true,
        madinahHotelName: "Saja Al Madinah",
        madinahStars: 4,
        madinahDistanceMeters: 150,
        madinahDistanceLabel: "150 m",
        madinahDistanceBand: "up_to_300m",
        madinahRoad: null,
        madinahIsShuttle: false,
        sharingPricePkr: 0,
        quintPricePkr: 0,
        quadPricePkr: 245_000 + idx * 5_000,
        triplePricePkr: 275_000,
        doublePricePkr: 315_000,
        childWithoutBedPricePkr: 195_000,
        infantPricePkr: 55_000,
        lowestPositivePricePkr: 245_000 + idx * 5_000,
        lowestPositiveRoomType: "quad",
      },
      closestMakkahMeters: null,
      infantPricePkr: 55_000,
      isFeatured: false,
    })

    const matchingFlightCards: PublicFlightGroupCardDto[] = [
      makeFlightCard(1, "LHE", "Lahore", ephemeralSlug),
      makeFlightCard(2, "KHI", "Karachi", curatedSlug),
      makeFlightCard(3, "ISB", "Islamabad", "15-days-umrah-isb-3"),
      makeFlightCard(4, "LHE", "Lahore", "15-days-umrah-lhe-4"),
      makeFlightCard(5, "KHI", "Karachi", "15-days-umrah-khi-5"),
      makeFlightCard(6, "ISB", "Islamabad", "15-days-umrah-isb-6"),
      makeFlightCard(7, "LHE", "Lahore", "15-days-umrah-lhe-7"),
      makeFlightCard(8, "KHI", "Karachi", "15-days-umrah-khi-8"),
    ]

    const spokeData = buildHotelSpokeFixture({
      matchingFlightCards,
      totalMatchingFlightsCount: 18,
    })
    const html = renderToStaticMarkup(
      React.createElement(HotelDetailSpokeView, { data: spokeData })
    )

    expect(html).toContain('data-slot="hotel-spoke-flight-cards"')
    expect(html).toContain("All Cities")
    expect(html).toContain("Lahore LHE")
    expect(html).toContain("Karachi KHI")
    expect(html).toContain("Islamabad ISB")
    expect(html).toContain("Showing 6 of 18 departures")
    expect(html).toContain("View Hotel Options")
    expect(html).toContain("Show More Departures")
    expect(html).toContain(
      `href="/umrah-packages?q=${encodeURIComponent(spokeData.displayName)}"`
    )
    expect((html.match(/View Hotel Options/g) ?? []).length).toBe(6)

    const ephLinkMatch = html.match(
      new RegExp(`<a[^>]*href="/umrah-packages/${ephemeralSlug}"[^>]*>`)
    )
    expect(ephLinkMatch?.[0]).toContain('rel="nofollow"')
    const curLinkMatch = html.match(
      new RegExp(`<a[^>]*href="/umrah-packages/${curatedSlug}"[^>]*>`)
    )
    expect(curLinkMatch?.[0]).toBeTruthy()
    expect(curLinkMatch?.[0]).not.toContain('rel="nofollow"')
  })

  it("HotelDetailSpokeView renders Nearby Priced Makkah Alternatives when matchingPackages is empty and hotel-spokes.ts strips wholesale SAR keys (covers: AC-5)", () => {
    const nearbyPricedAlternatives: HotelNearbyPricedAlternative[] = [
      {
        id: "54000000-0000-4000-8000-000000000201",
        slug: slugifyHotelName("Voco Makkah an IHG Hotel"),
        name: "Voco Makkah",
        city: "makkah",
        starRating: 5,
        distanceMeters: 1400,
        distanceLabel: "1.4 km (24/7 Shuttle)",
        lowestPricePkr: 245_000,
        activePackageCount: 3,
      },
      {
        id: "54000000-0000-4000-8000-000000000202",
        slug: slugifyHotelName("Emaar Grand Hotel"),
        name: "Emaar Grand Hotel",
        city: "makkah",
        starRating: 4,
        distanceMeters: 750,
        distanceLabel: "750 m",
        lowestPricePkr: 295_000,
        activePackageCount: 2,
      },
    ]

    const spokeData = buildHotelSpokeFixture({
      matchingPackages: [],
      nearbyPricedAlternatives,
    })
    const html = renderToStaticMarkup(
      React.createElement(HotelDetailSpokeView, { data: spokeData })
    )

    expect(html).toContain("Nearby Priced Makkah Alternatives")
    expect(html).toContain(
      `href="/hotels/makkah/${nearbyPricedAlternatives[0].slug}"`
    )
    expect(html).toContain(
      `href="/hotels/makkah/${nearbyPricedAlternatives[1].slug}"`
    )
    expect(html).toContain("PKR 245,000")
    expect(html).toContain("PKR 295,000")

    const hotelSpokesSource = readWebFile("lib/seo/hotel-spokes.ts")
    expect(hotelSpokesSource).toContain("deriveNearbyPricedAlternatives")
    expect(hotelSpokesSource).toContain("nearbyPricedAlternatives")
    expect(hotelSpokesSource).not.toMatch(
      /\b(?:sharingPriceSar|roomPriceSar|wholesaleSar|vendorNetSar|costSar)\b/
    )
  })

  it("QuickHotelQuoteDrawer renders Request Room Rate trigger cleanly on SSR and wires inquiry action, rate label, telemetry, attribution, and WhatsApp surface (covers: AC-6)", () => {
    const drawerHtml = renderToStaticMarkup(
      React.createElement(QuickHotelQuoteDrawer, {
        hotelName: "Swissotel Makkah",
        hotelSlug: "swissotel-makkah",
        city: "makkah",
        distanceLabel: "150 m from Masjid al-Haram",
        whatsappNumber: "+923274029701",
        triggerLabel: "Request Room Rate",
      })
    )

    expect(drawerHtml).toContain("Request Room Rate")
    expect(drawerHtml).toContain("<button")

    const drawerSource = readWebFile(
      "components/public/quick-hotel-quote-drawer.tsx"
    )
    expect(drawerSource).toContain("submitPublicContactInquiryAction")
    expect(drawerSource).toContain("LIVE_RATE_CONFIRMATION_LABEL")
    expect(drawerSource).toContain("hotel_quote_drawer_opened")
    expect(drawerSource).toContain("hotel_quote_submitted")
    expect(drawerSource).toContain(
      'data-wa-surface="quick_hotel_quote_success"'
    )
    expect(drawerSource).toContain("readStoredAttribution()")
  })

  it("HotelsCityExplorer, GuidesHotelsSpokeView, and Home page enforce canonical hotel-canonical imports, spoke links, and clean directory removal (covers: AC-7)", () => {
    const explorerSource = readWebFile(
      "components/public/hotels-city-explorer.tsx"
    )
    expect(explorerSource).toContain('@/lib/domain/hotel-canonical"')
    expect(explorerSource).not.toContain("@/lib/seo/hotel-spokes")
    expect(explorerSource).toContain("href={detailHref}")
    expect(explorerSource).toContain("Request Room Rate")
    expect(explorerSource).toContain("Customize in Builder")

    const guidesHotelsSource = readWebFile(
      "components/seo/guides-hotels-view.tsx"
    )
    expect(guidesHotelsSource).not.toContain(
      "Individual Crawlable Haramain Hotel Spokes Directory"
    )

    const homePageSource = readWebFile("app/(public)/page.tsx")
    expect(homePageSource).toContain("buildHotelDetailPath")
    expect(homePageSource).not.toContain("`/hotels/${hotel.city}`")
    expect(buildHotelDetailPath("makkah", "Swissotel Makkah")).toBe(
      "/hotels/makkah/swissotel-makkah"
    )
  })
})
