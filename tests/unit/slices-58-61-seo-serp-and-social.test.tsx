import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { NextRequest } from "next/server"
import { describe, expect, it } from "vitest"

import { GET as getIndexNowKeyRoute } from "@/app/api/indexnow-key/route"
import { evaluateSystemConfigHealth } from "@/components/admin/settings/config-health"
import { generateStaticParams as generateSlugFacetStaticParams } from "@/app/(public)/umrah-packages/[slug]/[facet]/page"
import { RelatedGuidesStrip } from "@/components/seo/related-guides-strip"
import {
  BRAND_GEO,
  BRAND_MAPS_EMBED_URL,
  BRAND_SOCIAL_URLS,
  LIVE_RATE_CONFIRMATION_LABEL,
  normalizeCanonicalAgencySocialUrls,
} from "@/lib/constants/brand"
import { buildPopularCorridorsFromTickets } from "@/lib/seo/corridor-queries"
import {
  getAllGuideSitemapEntries,
  getGuideBySlug,
  UMRAH_AUTHORITY_GUIDES,
} from "@/lib/seo/guides-catalog"
import {
  buildHotelDetailPath,
  buildHotelDetailSeoMetadata,
  slugifyHotelName,
  type HotelDetailSpokeData,
} from "@/lib/seo/hotel-spokes"
import {
  buildTravelAgencyJsonLd,
  buildWebSiteJsonLd,
} from "@/lib/seo/json-ld"
import { buildPublicMetadata } from "@/lib/seo/metadata"
import {
  bucketUmrahDurationDays,
  buildCanonicalPackageIndexResolution,
  type PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import { ALL_PAKISTAN_GATEWAY_CITIES } from "@/lib/seo/slugs"
import {
  buildSeoSpotlightCandidates,
  SOCIAL_KNOWLEDGE_GRAPH_CHECKLIST,
} from "@/lib/social/seo-social-spotlight"

function resolveTitleString(meta: ReturnType<typeof buildPublicMetadata>): string {
  const t = meta.title
  if (typeof t === "string") return t
  if (t && typeof t === "object" && "absolute" in t && t.absolute) {
    return String(t.absolute)
  }
  return ""
}

describe("Slices 58–61 (Specs 0038–0041): SERP Footprint, Facets, Authority Guides & Social SEO", () => {
  it("Spec 0038 AC-1: auto-heals stale social & Maps URLs, includes GBP CID in sameAs, emits 5-decimal Askari 10 GeoCoordinates, and provides Migration 0011", () => {
    // covers: Spec 0038 AC-1
    const healed = normalizeCanonicalAgencySocialUrls({
      facebookUrl: "https://www.facebook.com/alramlahtravels",
      instagramUrl: "https://instagram.com/alramlahtravels",
      youtubeUrl: "https://www.youtube.com/@alramlahtravels",
      tiktokUrl: "https://www.tiktok.com/@alramlahtravels",
      mapsEmbedUrl:
        "https://maps.google.com/?q=Sector+C+Askari+10+Airport+Road+Lahore+Cantt",
    })

    expect(healed.facebookUrl).toBe(BRAND_SOCIAL_URLS.facebook)
    expect(healed.instagramUrl).toBe(BRAND_SOCIAL_URLS.instagram)
    expect(healed.youtubeUrl).toBe("https://youtube.com/@alramlahtravels")
    expect(healed.tiktokUrl).toBe("https://tiktok.com/@alramlahtravels")
    expect(healed.mapsEmbedUrl).toBe(BRAND_MAPS_EMBED_URL)

    const jsonLd = buildTravelAgencyJsonLd({
      facebookUrl: "https://facebook.com/alramlahtravels",
      instagramUrl: "https://instagram.com/alramlahtravels",
      mapsEmbedUrl: "https://maps.google.com/?q=Askari+10+Lahore",
    })

    expect(jsonLd.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: BRAND_GEO.latitude,
      longitude: BRAND_GEO.longitude,
    })
    expect(jsonLd.hasMap).toBe(BRAND_MAPS_EMBED_URL)
    const sameAs = jsonLd.sameAs as string[]
    expect(sameAs).toContain(BRAND_SOCIAL_URLS.instagram)
    expect(sameAs).toContain(BRAND_SOCIAL_URLS.facebook)
    expect(sameAs).toContain(BRAND_MAPS_EMBED_URL)
    expect(sameAs).not.toContain("https://instagram.com/alramlahtravels")
    expect(jsonLd.alternateName).toContain("Alramlah Travels")
    expect(jsonLd.alternateName).toContain("Al-Ramlah Travels")
    expect(buildWebSiteJsonLd().alternateName).toContain("Alramlah Travels")

    const migrationSqlPath = path.join(
      process.cwd(),
      "drizzle",
      "0011_repair_agency_social_and_gbp_urls.sql"
    )
    expect(fs.existsSync(migrationSqlPath)).toBe(true)
    const sqlText = fs.readFileSync(migrationSqlPath, "utf8")
    expect(sqlText).toContain('UPDATE "agency_settings"')
    expect(sqlText).toContain("3550691218750626388")
  })

  it("Spec 0038 AC-2 & AC-3: deduplicates corridor routeSlugs and groups vendor-synced packages into canonical representatives vs date-clone siblings", () => {
    // covers: Spec 0038 AC-2, AC-3
    const baseTicket = {
      id: "t1",
      ticketCode: "TKT-1",
      category: "ksa_one_way" as const,
      originCode: "ISB",
      destinationCode: "ELQ",
      outboundDate: "2027-01-15",
      returnDate: null,
      outboundFlightNumber: "SV-727",
      returnFlightNumber: null,
      flightScheduleSummary: "Direct",
      baggageAllowance: "46kg",
      IncludesMeal: true,
      includesMeal: true,
      adultPricePkr: 118_000,
      childPricePkr: 95_000,
      infantPricePkr: 35_000,
      totalSeats: 20,
      bookedSeats: 4,
      seatsRemaining: 16,
      status: "open" as const,
      airlineNameSnapshot: "Saudia",
      airline: {
        id: "air-sv",
        name: "Saudia",
        iataCode: "SV",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: true,
      },
      departureCity: {
        id: "city-isb",
        cityName: "Islamabad",
        airportCode: "ISB",
        airportName: "Islamabad International Airport",
      },
    } as unknown as PublicGroupTicketDto

    const corridors = buildPopularCorridorsFromTickets([
      baseTicket,
      {
        ...baseTicket,
        id: "t2",
        destinationCode: "elq",
        adultPricePkr: 112_000,
      },
    ])
    expect(corridors).toHaveLength(1)
    expect(corridors[0]?.routeSlug).toBe("islamabad-to-qassim")
    expect(corridors[0]?.lowestAdultPkr).toBe(112_000)

    expect(bucketUmrahDurationDays(14)).toBe("15d")
    expect(bucketUmrahDurationDays(15)).toBe("15d")
    expect(bucketUmrahDurationDays(21)).toBe("21d")

    const resolution = buildCanonicalPackageIndexResolution({
      todayPktIso: "2026-12-07",
      packages: [
        {
          id: "curated-1",
          slug: "royal-ramadan-15-day-luxury-umrah",
          packageMode: "with_flight",
          durationDays: 15,
          airlineId: "air-sv",
          makkahHotelNameSnapshot: "Swissotel Makkah",
          madinahHotelNameSnapshot: "Anwar Al Madinah",
          quadPricePkr: 485_000,
          triplePricePkr: 520_000,
          doublePricePkr: 590_000,
          sharingPricePkr: 0,
          quintPricePkr: 0,
          updatedAt: new Date("2026-12-06T00:00:00Z"),
        },
        {
          id: "sync-expensive",
          slug: "15-day-umrah-lahore-sv-2026-12-20-aaaa11",
          packageMode: "with_flight",
          durationDays: 14,
          airlineId: "air-sv",
          makkahHotelNameSnapshot: "Emaar Al Khalil",
          madinahHotelNameSnapshot: "Artal International",
          quadPricePkr: 298_000,
          triplePricePkr: 315_000,
          doublePricePkr: 345_000,
          sharingPricePkr: 285_000,
          quintPricePkr: 0,
          updatedAt: new Date("2026-12-06T00:00:00Z"),
        },
        {
          id: "sync-cheapest",
          slug: "15-day-umrah-lahore-sv-2026-12-24-bbbb22",
          packageMode: "with_flight",
          durationDays: 15,
          airlineId: "air-sv",
          makkahHotelNameSnapshot: "Emaar Al Khalil",
          madinahHotelNameSnapshot: "Artal International",
          quadPricePkr: 279_000,
          triplePricePkr: 295_000,
          doublePricePkr: 325_000,
          sharingPricePkr: 268_000,
          quintPricePkr: 0,
          updatedAt: new Date("2026-12-06T00:00:00Z"),
        },
        {
          id: "sync-expired",
          slug: "15-day-umrah-lahore-sv-2026-11-10-cccc33",
          packageMode: "with_flight",
          durationDays: 15,
          airlineId: "air-sv",
          makkahHotelNameSnapshot: "Old Hotel",
          madinahHotelNameSnapshot: "Old Madinah",
          quadPricePkr: 260_000,
          triplePricePkr: 0,
          doublePricePkr: 0,
          sharingPricePkr: 0,
          quintPricePkr: 0,
          updatedAt: new Date("2026-11-10T00:00:00Z"),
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
          updatedAt: new Date("2026-12-06T00:00:00Z"),
        },
        {
          packageId: "sync-expensive",
          departureDate: "2026-12-20",
          status: "open",
          airportCode: "LHE",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: new Date("2026-12-06T00:00:00Z"),
        },
        {
          packageId: "sync-cheapest",
          departureDate: "2026-12-24",
          status: "open",
          airportCode: "LHE",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: new Date("2026-12-06T00:00:00Z"),
        },
        {
          packageId: "sync-expired",
          departureDate: "2026-11-10",
          status: "open",
          airportCode: "LHE",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          updatedAt: new Date("2026-11-10T00:00:00Z"),
        },
      ],
    })

    const indexedSlugs = resolution.indexable.map((item) => item.slug)
    expect(indexedSlugs).toContain("royal-ramadan-15-day-luxury-umrah")
    expect(indexedSlugs).not.toContain(
      "15-day-umrah-lahore-sv-2026-12-24-bbbb22"
    )
    expect(indexedSlugs).not.toContain(
      "15-day-umrah-lahore-sv-2026-12-20-aaaa11"
    )
    expect(indexedSlugs).not.toContain(
      "15-day-umrah-lahore-sv-2026-11-10-cccc33"
    )

    const cheapestEphemeralMeta = resolution.bySlug.get(
      "15-day-umrah-lahore-sv-2026-12-24-bbbb22"
    )
    expect(cheapestEphemeralMeta?.canonicalPath).toBe(
      "/umrah-packages/15-day-umrah-lahore-sv-2026-12-24-bbbb22"
    )
    expect(cheapestEphemeralMeta?.noIndex).toBe(true)
    expect(cheapestEphemeralMeta?.followLinks).toBe(true)
    expect(cheapestEphemeralMeta?.isCanonicalRepresentative).toBe(false)
    expect(cheapestEphemeralMeta?.evergreenHubPath).toBe(
      "/umrah-packages/from-lahore/15-days"
    )

    const siblingMeta = resolution.bySlug.get(
      "15-day-umrah-lahore-sv-2026-12-20-aaaa11"
    )
    expect(siblingMeta?.canonicalPath).toBe(
      "/umrah-packages/15-day-umrah-lahore-sv-2026-12-20-aaaa11"
    )
    expect(siblingMeta?.noIndex).toBe(true)
    expect(siblingMeta?.followLinks).toBe(true)
    expect(siblingMeta?.evergreenHubPath).toBe(
      "/umrah-packages/from-lahore/15-days"
    )

    const expiredMeta = resolution.bySlug.get(
      "15-day-umrah-lahore-sv-2026-11-10-cccc33"
    )
    expect(expiredMeta?.noIndex).toBe(false)
    expect(expiredMeta?.expiredRedirectPath).toBe(
      "/umrah-packages/from-lahore/15-days"
    )
    expect(expiredMeta?.canonicalPath).toBe(
      "/umrah-packages/from-lahore/15-days"
    )
  })

  it("Spec 0038 AC-4: serves constant-time verified IndexNow key on GET /api/indexnow-key and rejects mismatches", async () => {
    // covers: Spec 0038 AC-4
    const prevKey = process.env.INDEXNOW_KEY
    try {
      process.env.INDEXNOW_KEY = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"

      const okRes = await getIndexNowKeyRoute(
        new NextRequest(
          "https://alramlahtravels.com/api/indexnow-key?key=a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6"
        )
      )
      expect(okRes.status).toBe(200)
      expect(await okRes.text()).toBe("a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6")

      const badRes = await getIndexNowKeyRoute(
        new NextRequest(
          "https://alramlahtravels.com/api/indexnow-key?key=wrongkey1234567890"
        )
      )
      expect(badRes.status).toBe(404)
    } finally {
      if (prevKey === undefined) {
        delete process.env.INDEXNOW_KEY
      } else {
        process.env.INDEXNOW_KEY = prevKey
      }
    }
  })

  it("Spec 0039 AC-1..AC-4: enforces whitelisted Umrah facets (incl. 15-days 13..18d match per Spec 0069) and individual Haramain hotel spoke metadata", async () => {
    // covers: Spec 0039 AC-1, AC-2, AC-4
    const facetsMod = await import("@/lib/seo/umrah-facets")
    const dur15 = facetsMod.UMRAH_DURATION_FACETS.find(
      (f) => f.slug === "15-days"
    )
    expect(dur15).toBeDefined()
    expect(dur15?.minDays).toBe(13)
    expect(dur15?.maxDays).toBe(18)
    expect(facetsMod.isEvergreenCoreUmrahFacet("lahore", { kind: "duration" })).toBe(true)
    expect(facetsMod.isEvergreenCoreUmrahFacet("karachi", { kind: "tier" })).toBe(true)
    expect(facetsMod.isEvergreenCoreUmrahFacet("lahore", { kind: "month" })).toBe(false)
    expect(facetsMod.isEvergreenCoreUmrahFacet("multan", { kind: "duration" })).toBe(false)

    const lahore = ALL_PAKISTAN_GATEWAY_CITIES.lahore
    expect(lahore.airportCode).toBe("LHE")

    const slugFacetStaticParams = generateSlugFacetStaticParams()
    expect(slugFacetStaticParams).toContainEqual({
      slug: "from-lahore",
      facet: "15-days",
    })

    expect(slugifyHotelName("Pullman ZamZam Makkah")).toBe(
      "pullman-zamzam-makkah"
    )
    expect(buildHotelDetailPath("makkah", "Pullman ZamZam Makkah")).toBe(
      "/hotels/makkah/pullman-zamzam-makkah"
    )

    const sampleHotelSpoke: HotelDetailSpokeData = {
      city: "makkah",
      cityLabel: "Makkah",
      arabicCity: "مكة المكرمة",
      arabicMosque: "المسجد الحرام",
      sacredMosqueName: "Masjid al-Haram",
      hotelSlug: "pullman-zamzam-makkah",
      canonicalPath: "/hotels/makkah/pullman-zamzam-makkah",
      canonicalUrl:
        "https://alramlahtravels.com/hotels/makkah/pullman-zamzam-makkah",
      displayName: "Pullman ZamZam Makkah",
      distanceMetricLabel: "50m Courtyard Walk",
      accessSummary: "Direct Abraj Al Bait courtyard escalator access",
      hotel: {
        id: "h-pullman",
        name: "Pullman ZamZam Makkah",
        city: "makkah",
        starRating: 5,
        distanceMeters: 50,
        distanceLabel: "50m Abraj Courtyard",
        accessType: "walking",
        imageUrl: null,
        galleryUrls: [],
        amenities: ["Wi-Fi", "Haram View"],
        allowsSharedRooms: false,
        allowsPrivateRooms: true,
        availableRoomTypes: ["quad", "triple", "double"],
        offersDining: true,
        availableMealPlans: ["breakfast"],
        locationNotes: "King Abdulaziz Gate courtyard",
        isFeatured: true,
        sortOrder: 1,
      },
      matchingPackages: [],
      siblingHotels: [],
      faqs: [
        {
          question: "How far is Pullman ZamZam Makkah from Masjid al-Haram?",
          answer: `${LIVE_RATE_CONFIRMATION_LABEL}. Verified 50m courtyard walk.`,
        },
      ],
    }

    const hotelMeta = buildHotelDetailSeoMetadata(sampleHotelSpoke)
    const resolvedTitle = resolveTitleString(hotelMeta)
    expect(resolvedTitle.length).toBeGreaterThanOrEqual(50)
    expect(resolvedTitle.length).toBeLessThanOrEqual(60)
    expect(String(hotelMeta.description).length).toBeGreaterThanOrEqual(150)
    expect(String(hotelMeta.description).length).toBeLessThanOrEqual(160)
  })

  it("Spec 0040 AC-1..AC-3: provides 15 non-cannibalizing Pilgrim Authority Guides with 50–60c titles, 150–160c descriptions, llms.txt index, and RelatedGuidesStrip", () => {
    // covers: Spec 0040 AC-1, AC-2, AC-3
    expect(UMRAH_AUTHORITY_GUIDES).toHaveLength(15)
    const sitemapEntries = getAllGuideSitemapEntries()
    expect(sitemapEntries).toHaveLength(16)

    const lahore15Guide = getGuideBySlug(
      "15-days-umrah-from-lahore-itinerary-and-cost-guide"
    )
    expect(lahore15Guide).not.toBeNull()
    expect(
      lahore15Guide?.contextualLinks.some(
        (l) => l.href === "/umrah-packages/from-lahore/15-days"
      )
    ).toBe(true)

    for (const guide of UMRAH_AUTHORITY_GUIDES) {
      const meta = buildPublicMetadata({
        path: `/guides/${guide.slug}`,
        title: guide.seoTitle,
        description: guide.seoDescription,
        ogType: "article",
      })
      const title = resolveTitleString(meta)
      expect(title.length).toBeGreaterThanOrEqual(50)
      expect(title.length).toBeLessThanOrEqual(60)
      expect(String(meta.description).length).toBeGreaterThanOrEqual(150)
      expect(String(meta.description).length).toBeLessThanOrEqual(160)

      for (const link of guide.contextualLinks) {
        expect(link.href.startsWith("/")).toBe(true)
        expect(link.href).not.toContain("/admin")
        expect(link.label.toLowerCase()).not.toMatch(
          /^(click here|read more|learn more)$/
        )
      }
    }

    const stripHtml = renderToStaticMarkup(
      React.createElement(RelatedGuidesStrip, { spokeKey: "lahore" })
    )
    expect(stripHtml).toContain("/guides/")
    expect(stripHtml).toContain("All 15 Pilgrim Guides")

    const llmsTxt = fs.readFileSync(
      path.join(process.cwd(), "public", "llms.txt"),
      "utf8"
    )
    expect(llmsTxt).toContain("https://alramlahtravels.com/guides")
    expect(llmsTxt).toContain(
      "https://alramlahtravels.com/umrah-packages/from-lahore/15-days"
    )
  })

  it("Spec 0041 AC-1..AC-3: generates wholesale-safe Core 5 + GBP SEO spotlight copy and audits seo_entity_graph readiness without leaking secrets", () => {
    // covers: Spec 0041 AC-1, AC-2, AC-3
    const candidates = buildSeoSpotlightCandidates({
      lahore_15_days: {
        lowestQuadPkr: 279_000,
        activePackagesCount: 47,
        sampleAirlineName: "Saudia",
        closestMakkahMeters: 350,
        monthLabel: "December 2026",
        canonicalSpokePath: "/umrah-packages/from-lahore/15-days",
      },
    })

    expect(candidates).toHaveLength(6)
    expect(SOCIAL_KNOWLEDGE_GRAPH_CHECKLIST).toHaveLength(5)

    const lahore15 = candidates.find((c) => c.presetId === "lahore_15_days")
    expect(lahore15).toBeDefined()
    const gmbFirst90 = lahore15!.platforms.gmb.caption.slice(0, 90)
    expect(gmbFirst90.toLowerCase()).toContain("15 days umrah")
    expect(gmbFirst90).toContain("279,000")
    expect(lahore15!.platforms.gmb.utmUrl).toContain(
      "https://alramlahtravels.com/umrah-packages/from-lahore/15-days?utm_source=gbp"
    )
    expect(lahore15!.platforms.gmb.caption).toContain("Askari 10")
    expect(
      (lahore15!.platforms.youtube.youtubeTitle ?? "").length
    ).toBeLessThanOrEqual(100)

    const serializedCandidates = JSON.stringify(candidates)
    expect(serializedCandidates).not.toMatch(/PriceSar|netAdult|wholesale/i)

    const canaryIndexNowKey = "secret99indexnow88canary77key66aa"
    const health = evaluateSystemConfigHealth({
      DATABASE_URL: "postgresql://u:p@127.0.0.1:5432/db",
      BETTER_AUTH_SECRET: "a".repeat(32),
      ENCRYPTION_KEY: "b".repeat(64),
      NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: "gsc-public-verify-123",
      INDEXNOW_KEY: canaryIndexNowKey,
    })

    const seoCard = health.subsystems.find((s) => s.id === "seo_entity_graph")
    expect(seoCard).toBeDefined()
    expect(seoCard?.status).toBe("ready")
    expect(JSON.stringify(health)).not.toContain(canaryIndexNowKey)
  })
})
