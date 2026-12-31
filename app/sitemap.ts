import type { MetadataRoute } from "next"
import { and, eq, isNull, sql } from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { getPopularPublicTicketCorridors } from "@/lib/seo/corridor-queries"
import { getAllGuideSitemapEntries } from "@/lib/seo/guides-catalog"
import { getAllIndexableHotelSpokeSitemapEntries } from "@/lib/seo/hotel-spokes"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  isEphemeralDateHashPackageSlug,
  selectCanonicalIndexablePackages,
} from "@/lib/seo/package-redirects"
import {
  ALL_PAKISTAN_GATEWAY_CITIES,
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
} from "@/lib/seo/slugs"
import {
  getAllIndexableUmrahFacetSitemapEntries,
  NATIONAL_UMRAH_DURATION_SLUGS,
} from "@/lib/seo/umrah-facets"

export { isEphemeralDateHashPackageSlug }

export const revalidate = 3600

const FALLBACK_LAST_MODIFIED = new Date("2026-11-15T00:00:00.000Z")

interface SitemapFreshnessSnapshot {
  agencyUpdatedAt: Date
  umrahUpdatedAt: Date
  groupTicketsUpdatedAt: Date
  hajjUpdatedAt: Date
  visaUpdatedAt: Date
  makkahHotelsUpdatedAt: Date
  madinahHotelsUpdatedAt: Date
  ziyaratUpdatedAt: Date
  faqUpdatedAt: Date
  activePackages: Array<{
    slug: string
    lastModified: Date
  }>
}

function toSafeDate(candidate: unknown, fallback: Date): Date {
  if (candidate instanceof Date && !Number.isNaN(candidate.getTime())) {
    return candidate
  }
  if (typeof candidate === "string" || typeof candidate === "number") {
    const parsed = new Date(candidate)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }
  return fallback
}

function maxDate(...dates: Date[]): Date {
  let latest = FALLBACK_LAST_MODIFIED
  for (const d of dates) {
    if (d.getTime() > latest.getTime()) {
      latest = d
    }
  }
  return latest
}

async function loadSitemapFreshness(): Promise<SitemapFreshnessSnapshot> {
  try {
    const [
      agencyRows,
      umrahOptionsMaxRows,
      groupTicketsMaxRows,
      hajjMaxRows,
      visaMaxRows,
      hotelMaxRows,
      ziyaratMaxRows,
      faqMaxRows,
      canonicalPackages,
    ] = await Promise.all([
      db
        .select({ updatedAt: schema.agencySettings.updatedAt })
        .from(schema.agencySettings)
        .where(eq(schema.agencySettings.id, "default"))
        .limit(1),
      db
        .select({
          latest: sql<Date | null>`MAX(${schema.umrahPackageOptions.updatedAt})`,
        })
        .from(schema.umrahPackageOptions)
        .where(
          and(
            eq(schema.umrahPackageOptions.isPublished, true),
            isNull(schema.umrahPackageOptions.archivedAt)
          )
        ),
      db
        .select({
          latest: sql<Date | null>`MAX(${schema.groupTickets.updatedAt})`,
        })
        .from(schema.groupTickets)
        .where(eq(schema.groupTickets.isActive, true)),
      db
        .select({
          latest: sql<Date | null>`MAX(${schema.hajjPackages.updatedAt})`,
        })
        .from(schema.hajjPackages)
        .where(eq(schema.hajjPackages.isActive, true)),
      db
        .select({
          latest: sql<Date | null>`MAX(${schema.visaRateCards.updatedAt})`,
        })
        .from(schema.visaRateCards)
        .where(eq(schema.visaRateCards.hygieneStatus, "active")),
      db
        .select({
          city: schema.hotels.city,
          latest: sql<Date | null>`MAX(${schema.hotels.updatedAt})`,
        })
        .from(schema.hotels)
        .where(
          and(
            eq(schema.hotels.isActive, true),
            eq(schema.hotels.isVerified, true)
          )
        )
        .groupBy(schema.hotels.city),
      db
        .select({
          latest: sql<Date | null>`MAX(${schema.ziyaratPlaces.updatedAt})`,
        })
        .from(schema.ziyaratPlaces)
        .where(eq(schema.ziyaratPlaces.isActive, true)),
      db
        .select({
          latest: sql<Date | null>`MAX(${schema.faqs.updatedAt})`,
        })
        .from(schema.faqs)
        .where(eq(schema.faqs.isActive, true)),
      selectCanonicalIndexablePackages(),
    ])

    const activePackages = canonicalPackages
      .filter((pkg) => !isEphemeralDateHashPackageSlug(pkg.slug))
      .map((pkg) => ({
        slug: pkg.slug,
        lastModified: toSafeDate(pkg.lastModified, FALLBACK_LAST_MODIFIED),
      }))

    const makkahHotelRow = hotelMaxRows.find((r) => r.city === "makkah")
    const madinahHotelRow = hotelMaxRows.find((r) => r.city === "madinah")

    const agencyUpdatedAt = toSafeDate(
      agencyRows[0]?.updatedAt,
      FALLBACK_LAST_MODIFIED
    )
    const umrahLastModCandidates: Date[] = activePackages.map(
      (p) => p.lastModified
    )
    if (umrahOptionsMaxRows[0]?.latest) {
      umrahLastModCandidates.push(
        toSafeDate(umrahOptionsMaxRows[0].latest, agencyUpdatedAt)
      )
    }
    const umrahUpdatedAt =
      umrahLastModCandidates.length > 0
        ? maxDate(...umrahLastModCandidates)
        : agencyUpdatedAt

    return {
      agencyUpdatedAt,
      umrahUpdatedAt,
      groupTicketsUpdatedAt: toSafeDate(
        groupTicketsMaxRows[0]?.latest,
        agencyUpdatedAt
      ),
      hajjUpdatedAt: toSafeDate(hajjMaxRows[0]?.latest, agencyUpdatedAt),
      visaUpdatedAt: toSafeDate(visaMaxRows[0]?.latest, agencyUpdatedAt),
      makkahHotelsUpdatedAt: toSafeDate(
        makkahHotelRow?.latest,
        agencyUpdatedAt
      ),
      madinahHotelsUpdatedAt: toSafeDate(
        madinahHotelRow?.latest,
        agencyUpdatedAt
      ),
      ziyaratUpdatedAt: toSafeDate(ziyaratMaxRows[0]?.latest, agencyUpdatedAt),
      faqUpdatedAt: toSafeDate(faqMaxRows[0]?.latest, agencyUpdatedAt),
      activePackages,
    }
  } catch {
    return {
      agencyUpdatedAt: FALLBACK_LAST_MODIFIED,
      umrahUpdatedAt: FALLBACK_LAST_MODIFIED,
      groupTicketsUpdatedAt: FALLBACK_LAST_MODIFIED,
      hajjUpdatedAt: FALLBACK_LAST_MODIFIED,
      visaUpdatedAt: FALLBACK_LAST_MODIFIED,
      makkahHotelsUpdatedAt: FALLBACK_LAST_MODIFIED,
      madinahHotelsUpdatedAt: FALLBACK_LAST_MODIFIED,
      ziyaratUpdatedAt: FALLBACK_LAST_MODIFIED,
      faqUpdatedAt: FALLBACK_LAST_MODIFIED,
      activePackages: [],
    }
  }
}

function deduplicateSitemapEntries(
  entries: MetadataRoute.Sitemap
): MetadataRoute.Sitemap {
  const seen = new Set<string>()
  const unique: MetadataRoute.Sitemap = []
  for (const entry of entries) {
    const normalizedUrl = entry.url.trim()
    if (!normalizedUrl || seen.has(normalizedUrl)) {
      continue
    }
    seen.add(normalizedUrl)
    unique.push({ ...entry, url: normalizedUrl })
  }
  return unique
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [snap, corridors, facetEntries, hotelDetailEntries] = await Promise.all(
    [
      loadSitemapFreshness(),
      getPopularPublicTicketCorridors(500).catch(() => []),
      getAllIndexableUmrahFacetSitemapEntries().catch(() => []),
      getAllIndexableHotelSpokeSitemapEntries().catch(() => []),
    ]
  )

  const guideEntries = getAllGuideSitemapEntries()

  const homeLastMod = maxDate(
    snap.agencyUpdatedAt,
    snap.umrahUpdatedAt,
    snap.groupTicketsUpdatedAt,
    snap.hajjUpdatedAt,
    snap.visaUpdatedAt
  )

  const nationalDurationEntries: MetadataRoute.Sitemap =
    NATIONAL_UMRAH_DURATION_SLUGS.map((durationSlug) => ({
      url: `${CANONICAL_ORIGIN}/umrah-packages/${durationSlug}`,
      lastModified: snap.umrahUpdatedAt,
      changeFrequency: "daily",
      priority: 0.91,
    }))

  const gatewayEntries: MetadataRoute.Sitemap =
    ALL_PAKISTAN_GATEWAY_CITY_SLUGS.map((citySlug) => ({
      url: `${CANONICAL_ORIGIN}/umrah-packages/${ALL_PAKISTAN_GATEWAY_CITIES[citySlug].routeSegment}`,
      lastModified: snap.umrahUpdatedAt,
      changeFrequency: "daily",
      priority: 0.9,
    }))

  const staticAndHubEntries: MetadataRoute.Sitemap = [
    {
      url: CANONICAL_ORIGIN,
      lastModified: homeLastMod,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${CANONICAL_ORIGIN}/umrah-packages`,
      lastModified: snap.umrahUpdatedAt,
      changeFrequency: "daily",
      priority: 0.95,
    },
    {
      url: `${CANONICAL_ORIGIN}/umrah-packages/land-only`,
      lastModified: snap.umrahUpdatedAt,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${CANONICAL_ORIGIN}/ramadan-umrah-2027`,
      lastModified: snap.umrahUpdatedAt,
      changeFrequency: "daily",
      priority: 0.92,
    },
    {
      url: `${CANONICAL_ORIGIN}/custom-umrah`,
      lastModified: snap.umrahUpdatedAt,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    ...nationalDurationEntries,
    ...gatewayEntries,
    {
      url: `${CANONICAL_ORIGIN}/group-tickets`,
      lastModified: snap.groupTicketsUpdatedAt,
      changeFrequency: "daily",
      priority: 0.92,
    },
    {
      url: `${CANONICAL_ORIGIN}/hajj-2027`,
      lastModified: snap.hajjUpdatedAt,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${CANONICAL_ORIGIN}/umrah-visa`,
      lastModified: snap.visaUpdatedAt,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${CANONICAL_ORIGIN}/hotels/makkah`,
      lastModified: snap.makkahHotelsUpdatedAt,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${CANONICAL_ORIGIN}/hotels/madinah`,
      lastModified: snap.madinahHotelsUpdatedAt,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${CANONICAL_ORIGIN}/ziyarat`,
      lastModified: snap.ziyaratUpdatedAt,
      changeFrequency: "monthly",
      priority: 0.75,
    },
    {
      url: `${CANONICAL_ORIGIN}/ziyarat/makkah`,
      lastModified: snap.ziyaratUpdatedAt,
      changeFrequency: "monthly",
      priority: 0.75,
    },
    {
      url: `${CANONICAL_ORIGIN}/ziyarat/madinah`,
      lastModified: snap.ziyaratUpdatedAt,
      changeFrequency: "monthly",
      priority: 0.75,
    },
    {
      url: `${CANONICAL_ORIGIN}/about`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${CANONICAL_ORIGIN}/contact`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${CANONICAL_ORIGIN}/faq`,
      lastModified: snap.faqUpdatedAt,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${CANONICAL_ORIGIN}/privacy`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${CANONICAL_ORIGIN}/terms`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${CANONICAL_ORIGIN}/refund-policy`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${CANONICAL_ORIGIN}/cancellation-charges`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${CANONICAL_ORIGIN}/chargeback-policy`,
      lastModified: snap.agencyUpdatedAt,
      changeFrequency: "yearly",
      priority: 0.4,
    },
  ]

  const mappedFacetEntries: MetadataRoute.Sitemap = facetEntries.map((f) => ({
    url: f.url,
    lastModified: toSafeDate(f.lastModified, snap.umrahUpdatedAt),
    changeFrequency: "daily",
    priority: f.priority,
  }))

  const mappedHotelEntries: MetadataRoute.Sitemap = hotelDetailEntries.map(
    (h) => ({
      url: h.url,
      lastModified: toSafeDate(h.lastModified, snap.makkahHotelsUpdatedAt),
      changeFrequency: "weekly",
      priority: h.priority,
    })
  )

  const packageEntries: MetadataRoute.Sitemap = snap.activePackages.map(
    (pkg) => ({
      url: `${CANONICAL_ORIGIN}/umrah-packages/${encodeURIComponent(pkg.slug)}`,
      lastModified: pkg.lastModified,
      changeFrequency: "daily",
      priority: 0.85,
    })
  )

  const corridorEntries: MetadataRoute.Sitemap = corridors.map((corridor) => ({
    url: `${CANONICAL_ORIGIN}/group-tickets/${encodeURIComponent(corridor.routeSlug)}`,
    lastModified: snap.groupTicketsUpdatedAt,
    changeFrequency: "daily",
    priority: 0.86,
  }))

  return deduplicateSitemapEntries([
    ...staticAndHubEntries,
    ...mappedFacetEntries,
    ...mappedHotelEntries,
    ...guideEntries,
    ...packageEntries,
    ...corridorEntries,
  ])
}
