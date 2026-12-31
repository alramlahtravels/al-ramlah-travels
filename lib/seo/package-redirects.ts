import { cache } from "react"
import { and, asc, desc, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { createPublicCachedLoader } from "@/lib/cache/safe-unstable-cache"
import { PUBLIC_CACHE_TAGS } from "@/lib/seo/cache-tags"
import {
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
  isEphemeralDateHashPackageSlug,
  resolveAnyPakistanGatewayCity,
  type PakistanGatewayCitySlug,
} from "@/lib/seo/slugs"
import { buildCanonicalFlightClusterMap } from "@/lib/umrah/vendor-winner-comparator"

export { isEphemeralDateHashPackageSlug }

const DURATION_BUCKET_TO_FACET_SLUG: Readonly<Record<string, string>> = {
  "7d": "7-days",
  "10d": "10-days",
  "15d": "15-days",
  "21d": "21-days",
  "28d": "28-days",
}

const DURATION_FACET_BOUNDS: Readonly<
  Record<string, { readonly minDays: number; readonly maxDays: number }>
> = {
  "7-days": { minDays: 5, maxDays: 8 },
  "10-days": { minDays: 9, maxDays: 12 },
  "15-days": { minDays: 13, maxDays: 18 },
  "21-days": { minDays: 19, maxDays: 24 },
  "28-days": { minDays: 25, maxDays: 30 },
}

const TIER_1_EVERGREEN_GATEWAY_SLUGS: ReadonlySet<PakistanGatewayCitySlug> =
  new Set<PakistanGatewayCitySlug>(["lahore", "karachi", "islamabad"])

function toSafeDate(value: Date | string | null | undefined): Date {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? new Date(0) : value
  }
  if (typeof value === "string") {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed
  }
  return new Date(0)
}

export function bucketUmrahDurationDays(durationDays: number): string {
  const days = Math.round(durationDays)
  if (days >= 5 && days <= 8) return "7d"
  if (days >= 9 && days <= 12) return "10d"
  if (days >= 13 && days <= 18) return "15d"
  if (days >= 19 && days <= 24) return "21d"
  if (days >= 25 && days <= 30) return "28d"
  return `${days}d`
}

export function resolveEvergreenSpokeForExpiredPackage(
  primaryGatewayCitySlug: string | null | undefined,
  durationDays?: number | null,
  options?: { allowDurationFacet?: boolean }
): string {
  const cleanCity = (primaryGatewayCitySlug ?? "").trim().toLowerCase()
  if (!cleanCity) {
    return "/umrah-packages"
  }
  if (
    options?.allowDurationFacet !== false &&
    typeof durationDays === "number" &&
    Number.isFinite(durationDays) &&
    durationDays > 0
  ) {
    const bucket = bucketUmrahDurationDays(durationDays)
    const facetSlug = DURATION_BUCKET_TO_FACET_SLUG[bucket]
    if (facetSlug) {
      return `/umrah-packages/from-${cleanCity}/${facetSlug}`
    }
  }
  return `/umrah-packages/from-${cleanCity}`
}

/**
 * Resolves the evergreen `308` redirect target for an expired or inactive Umrah package,
 * verifying via `getPublicUmrahMatrixSnapshot()` that Tier-2 city duration facets have >= 1 active flight
 * so expired Tier-2 packages never `308` redirect onto `noindex` duration pages (`E-063`).
 */
export async function resolveEvergreenSpokeWithMatrixCheck(
  primaryGatewayCitySlug: string | null | undefined,
  durationDays?: number | null
): Promise<string> {
  const cleanCity = (primaryGatewayCitySlug ?? "").trim().toLowerCase()
  if (!cleanCity) {
    return "/umrah-packages"
  }

  const gateway = resolveAnyPakistanGatewayCity(cleanCity)
  if (!gateway) {
    return resolveEvergreenSpokeForExpiredPackage(cleanCity, durationDays)
  }

  if (TIER_1_EVERGREEN_GATEWAY_SLUGS.has(gateway.slug)) {
    return resolveEvergreenSpokeForExpiredPackage(gateway.slug, durationDays)
  }

  if (
    typeof durationDays === "number" &&
    Number.isFinite(durationDays) &&
    durationDays > 0
  ) {
    const bucket = bucketUmrahDurationDays(durationDays)
    const facetSlug = DURATION_BUCKET_TO_FACET_SLUG[bucket]
    const bounds = facetSlug ? DURATION_FACET_BOUNDS[facetSlug] : undefined
    if (facetSlug && bounds) {
      try {
        const { getPublicUmrahMatrixSnapshot } = await import(
          "@/lib/umrah/flight-matrix-engine"
        )
        const snapshot = await getPublicUmrahMatrixSnapshot()
        const hasActiveFlight = snapshot.flights.some(
          (flight) =>
            flight.gatewayCode === gateway.airportCode &&
            flight.durationDays >= bounds.minDays &&
            flight.durationDays <= bounds.maxDays
        )
        if (!hasActiveFlight) {
          return `/umrah-packages/from-${gateway.slug}`
        }
      } catch {
        return `/umrah-packages/from-${gateway.slug}`
      }
    }
  }

  return resolveEvergreenSpokeForExpiredPackage(gateway.slug, durationDays)
}

export function inferGatewayCitySlugFromPackage(
  primaryAirportCode: string | null | undefined,
  slug: string
): string | null {
  if (primaryAirportCode) {
    const resolved = resolveAnyPakistanGatewayCity(primaryAirportCode)
    if (resolved) return resolved.slug
  }
  const lowerSlug = slug.trim().toLowerCase()
  for (const citySlug of ALL_PAKISTAN_GATEWAY_CITY_SLUGS) {
    if (
      lowerSlug.includes(`-${citySlug}-`) ||
      lowerSlug.endsWith(`-${citySlug}`) ||
      lowerSlug.startsWith(`${citySlug}-`)
    ) {
      return citySlug
    }
  }
  return null
}

export interface UnmatchedPackageRedirectMatch {
  targetPath?: string
  gatewayCitySlug: string | null
  durationDays: number | null
}

const RETIRED_LEGACY_PACKAGE_REDIRECTS: Readonly<Record<string, string>> = {
  "classic-silver-14-day-family-umrah": "/umrah-packages",
  "economy-bronze-21-day-long-stay": "/umrah-packages",
}

const LEADING_PACKAGE_DURATION_RE = /^(\d{1,2})-days?-/i

/**
 * Resolves a fallback `308` redirect descriptor from an unmatched or purged package slug
 * (`Spec 0051` `AC-1`). Maps retired demo slugs to `/umrah-packages`, extracts city and
 * duration from purged ephemeral date-hash / flexible / scheduled slugs, and returns `null`
 * for unknown non-ephemeral slugs so genuine 404s remain `404 Not Found`.
 */
export function resolveRedirectFromUnmatchedPackageSlug(
  slug: string
): UnmatchedPackageRedirectMatch | null {
  const cleanSlug = (slug || "").trim().toLowerCase()
  if (!cleanSlug) return null

  const retiredTarget = RETIRED_LEGACY_PACKAGE_REDIRECTS[cleanSlug]
  if (retiredTarget) {
    return {
      targetPath: retiredTarget,
      gatewayCitySlug: null,
      durationDays: null,
    }
  }

  if (!isEphemeralDateHashPackageSlug(cleanSlug)) {
    return null
  }

  const durationMatch = LEADING_PACKAGE_DURATION_RE.exec(cleanSlug)
  const parsedDuration = durationMatch ? Number(durationMatch[1]) : NaN
  const durationDays =
    Number.isFinite(parsedDuration) &&
    parsedDuration >= 4 &&
    parsedDuration <= 35
      ? parsedDuration
      : null

  const gatewayCitySlug = inferGatewayCitySlugFromPackage(null, cleanSlug)
  if (gatewayCitySlug === null && durationDays === null) {
    return {
      targetPath: "/umrah-packages",
      gatewayCitySlug: null,
      durationDays: null,
    }
  }

  return {
    gatewayCitySlug,
    durationDays,
  }
}

export interface CanonicalSitemapPackageEntry {
  slug: string
  lastModified: Date
}

async function fetchCanonicalIndexablePackagesRaw(): Promise<
  Array<{ slug: string; lastModified: string }>
> {
  const pkgRows = await db
    .select({
      id: schema.umrahPackageOptions.id,
      slug: schema.umrahPackageOptions.slug,
      updatedAt: schema.umrahPackageOptions.updatedAt,
      fgUpdatedAt: schema.umrahFlightGroups.updatedAt,
    })
    .from(schema.umrahPackageOptions)
    .innerJoin(
      schema.umrahFlightGroups,
      eq(schema.umrahPackageOptions.flightGroupId, schema.umrahFlightGroups.id)
    )
    .where(
      and(
        eq(schema.umrahPackageOptions.isPublished, true),
        isNull(schema.umrahPackageOptions.archivedAt),
        isNull(schema.umrahFlightGroups.archivedAt),
        eq(schema.umrahPackageOptions.seoIndexable, true)
      )
    )
    .orderBy(
      desc(schema.umrahPackageOptions.isFeatured),
      asc(schema.umrahPackageOptions.leadPricePkr),
      asc(schema.umrahPackageOptions.slug)
    )

  const curatedNonEphemeral = pkgRows.filter(
    (row) =>
      row.slug.trim().length > 0 && !isEphemeralDateHashPackageSlug(row.slug)
  )

  if (curatedNonEphemeral.length === 0) {
    return []
  }

  return curatedNonEphemeral.map((row) => {
    const optTs = toSafeDate(row.updatedAt).getTime()
    const fgTs = toSafeDate(row.fgUpdatedAt).getTime()
    return {
      slug: row.slug.trim(),
      lastModified: new Date(Math.max(optTs, fgTs)).toISOString(),
    }
  })
}

const loadCanonicalIndexablePackagesCached = createPublicCachedLoader(
  fetchCanonicalIndexablePackagesRaw,
  ["public-canonical-indexable-packages-v3"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.packages],
  }
)

/**
 * Returns curated & manual non-ephemeral Umrah package slugs safe for `sitemap.xml` (`E-053`).
 * Filters strictly to `isPublished = true AND archivedAt IS NULL AND seoIndexable = true`
 * and excludes all ephemeral date/flexible/scheduled hash slugs.
 */
export const selectCanonicalIndexablePackages = cache(
  async (): Promise<CanonicalSitemapPackageEntry[]> => {
    try {
      const rows = await loadCanonicalIndexablePackagesCached()
      return rows.map((row) => ({
        slug: row.slug,
        lastModified: toSafeDate(row.lastModified),
      }))
    } catch {
      try {
        const rows = await fetchCanonicalIndexablePackagesRaw()
        return rows.map((row) => ({
          slug: row.slug,
          lastModified: toSafeDate(row.lastModified),
        }))
      } catch {
        return []
      }
    }
  }
)

function getTodayPktIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

export interface InactivePackageRedirectResolution {
  targetPath: string
  statusCode: 307 | 308
}

/**
 * Resolves either a temporary `307` failover redirect to an active open sibling package
 * sharing the same `canonicalFlightKey` (`Spec 0066` `AC-2`), or a permanent `308` evergreen
 * spoke redirect for deactivated (`isActive = false`) vendor-synced, curated/manual (`PUB-15`),
 * or ephemeral date-hash Umrah packages.
 * Returns `null` for active bookable packages, active sold-out packages with no live sibling,
 * and unknown non-ephemeral slugs (preserving genuine `404 Not Found` responses).
 */
export const resolveInactiveUmrahPackageRedirectBySlug = cache(
  async (slug: string): Promise<InactivePackageRedirectResolution | null> => {
    const cleanSlug = (slug || "").trim().toLowerCase()
    if (!cleanSlug) return null

    const resolveFallbackRedirect =
      async (): Promise<InactivePackageRedirectResolution | null> => {
        const fallback = resolveRedirectFromUnmatchedPackageSlug(cleanSlug)
        if (!fallback) return null
        if (fallback.targetPath) {
          return { targetPath: fallback.targetPath, statusCode: 308 }
        }
        const targetPath = await resolveEvergreenSpokeWithMatrixCheck(
          fallback.gatewayCitySlug,
          fallback.durationDays
        )
        return { targetPath, statusCode: 308 }
      }

    try {
      const [pkgRow] = await db
        .select({
          id: schema.umrahPackageOptions.id,
          slug: schema.umrahPackageOptions.slug,
          supplierId: schema.umrahPackageOptions.supplierId,
          isPublished: schema.umrahPackageOptions.isPublished,
          archivedAt: schema.umrahPackageOptions.archivedAt,
          expiredRedirectSlug: schema.umrahPackageOptions.expiredRedirectSlug,
          flightGroupId: schema.umrahPackageOptions.flightGroupId,
          packageMode: schema.umrahFlightGroups.packageMode,
          durationDays: schema.umrahFlightGroups.durationDays,
          totalMakkahNights: schema.umrahPackageOptions.totalMakkahNights,
          totalMadinahNights: schema.umrahPackageOptions.totalMadinahNights,
          airportCode: schema.departureCities.airportCode,
          canonicalFlightKey: schema.umrahFlightGroups.canonicalFlightKey,
          status: schema.umrahFlightGroups.status,
          departureDate: schema.umrahFlightGroups.departureDate,
          totalSeats: schema.umrahFlightGroups.totalSeats,
          bookedSeats: schema.umrahFlightGroups.bookedSeats,
          localUnconfirmedHolds: schema.umrahFlightGroups.localUnconfirmedHolds,
          fgArchivedAt: schema.umrahFlightGroups.archivedAt,
        })
        .from(schema.umrahPackageOptions)
        .innerJoin(
          schema.umrahFlightGroups,
          eq(
            schema.umrahPackageOptions.flightGroupId,
            schema.umrahFlightGroups.id
          )
        )
        .leftJoin(
          schema.departureCities,
          eq(
            schema.umrahFlightGroups.departureCityId,
            schema.departureCities.id
          )
        )
        .where(eq(schema.umrahPackageOptions.slug, cleanSlug))
        .limit(1)

      if (!pkgRow) {
        return await resolveFallbackRedirect()
      }

      const isActivePackage =
        pkgRow.isPublished === true &&
        pkgRow.archivedAt === null &&
        pkgRow.fgArchivedAt === null &&
        pkgRow.status !== "closed"

      if (!isActivePackage) {
        const retiredTarget = RETIRED_LEGACY_PACKAGE_REDIRECTS[cleanSlug]
        if (retiredTarget) {
          return { targetPath: retiredTarget, statusCode: 308 }
        }
      }

      const todayPktIso = getTodayPktIsoDate()
      const remaining = Math.max(
        0,
        Number(pkgRow.totalSeats ?? 0) -
          Number(pkgRow.bookedSeats ?? 0) -
          Number(pkgRow.localUnconfirmedHolds ?? 0)
      )

      if (isActivePackage) {
        if (pkgRow.packageMode === "land_only") {
          return null
        }
        const hasOpenUpcomingDeparture =
          (pkgRow.status === "open" || pkgRow.status === "filling_fast") &&
          typeof pkgRow.departureDate === "string" &&
          pkgRow.departureDate >= todayPktIso &&
          remaining > 0
        if (hasOpenUpcomingDeparture) {
          return null
        }
      }

      // 1. Temporary 307 failover to an active open sibling sharing the same canonicalFlightKey
      const rawCanonicalKey =
        typeof pkgRow.canonicalFlightKey === "string"
          ? pkgRow.canonicalFlightKey.trim()
          : ""
      const canonicalFlightKeys = rawCanonicalKey ? [rawCanonicalKey] : []

      if (canonicalFlightKeys.length > 0) {
        const siblingRows = await db
          .select({
            packageId: schema.umrahPackageOptions.id,
            slug: schema.umrahPackageOptions.slug,
          })
          .from(schema.umrahPackageOptions)
          .innerJoin(
            schema.umrahFlightGroups,
            eq(
              schema.umrahPackageOptions.flightGroupId,
              schema.umrahFlightGroups.id
            )
          )
          .where(
            and(
              eq(schema.umrahPackageOptions.isPublished, true),
              isNull(schema.umrahPackageOptions.archivedAt),
              isNull(schema.umrahFlightGroups.archivedAt),
              ne(schema.umrahPackageOptions.id, pkgRow.id),
              inArray(
                schema.umrahFlightGroups.canonicalFlightKey,
                canonicalFlightKeys
              ),
              inArray(schema.umrahFlightGroups.status, ["open", "filling_fast"]),
              gte(schema.umrahFlightGroups.departureDate, todayPktIso),
              sql`(${schema.umrahFlightGroups.totalSeats} - ${schema.umrahFlightGroups.bookedSeats} - ${schema.umrahFlightGroups.localUnconfirmedHolds}) > 0`
            )
          )
          .orderBy(
            sql`CASE WHEN ${schema.umrahFlightGroups.visibilityMode} = 'live' AND ${schema.umrahPackageOptions.visibilityMode} = 'live' THEN 0 ELSE 1 END`,
            desc(schema.umrahPackageOptions.isLeadOption),
            asc(schema.umrahPackageOptions.leadPricePkr),
            desc(schema.umrahPackageOptions.updatedAt)
          )
          .limit(1)

        const exactSibling = siblingRows[0]
        if (
          exactSibling &&
          typeof exactSibling.slug === "string" &&
          exactSibling.slug.trim().length > 0 &&
          exactSibling.packageId !== pkgRow.id &&
          exactSibling.slug.trim().toLowerCase() !== cleanSlug
        ) {
          return {
            targetPath: `/umrah-packages/${exactSibling.slug.trim()}`,
            statusCode: 307,
          }
        }

        // Broaden to departure-date stem candidates to fold unambiguous ":ANY:" return-flight keys
        const targetDepartureDate =
          typeof pkgRow.departureDate === "string"
            ? pkgRow.departureDate.trim()
            : ""
        if (targetDepartureDate.length > 0) {
          const candidateRows = await db
            .select({
              packageId: schema.umrahPackageOptions.id,
              slug: schema.umrahPackageOptions.slug,
              canonicalFlightKey: schema.umrahFlightGroups.canonicalFlightKey,
              status: schema.umrahFlightGroups.status,
              departureDate: schema.umrahFlightGroups.departureDate,
              totalSeats: schema.umrahFlightGroups.totalSeats,
              bookedSeats: schema.umrahFlightGroups.bookedSeats,
              localUnconfirmedHolds:
                schema.umrahFlightGroups.localUnconfirmedHolds,
            })
            .from(schema.umrahPackageOptions)
            .innerJoin(
              schema.umrahFlightGroups,
              eq(
                schema.umrahPackageOptions.flightGroupId,
                schema.umrahFlightGroups.id
              )
            )
            .where(
              and(
                eq(schema.umrahPackageOptions.isPublished, true),
                isNull(schema.umrahPackageOptions.archivedAt),
                isNull(schema.umrahFlightGroups.archivedAt),
                ne(schema.umrahPackageOptions.id, pkgRow.id),
                eq(schema.umrahFlightGroups.departureDate, targetDepartureDate),
                ne(schema.umrahFlightGroups.status, "closed")
              )
            )
            .orderBy(
              sql`CASE WHEN ${schema.umrahFlightGroups.visibilityMode} = 'live' AND ${schema.umrahPackageOptions.visibilityMode} = 'live' THEN 0 ELSE 1 END`,
              desc(schema.umrahPackageOptions.isLeadOption),
              asc(schema.umrahPackageOptions.leadPricePkr),
              desc(schema.umrahPackageOptions.updatedAt)
            )

          if (Array.isArray(candidateRows) && candidateRows.length > 0) {
            const clusterMap = buildCanonicalFlightClusterMap([
              ...canonicalFlightKeys,
              ...candidateRows.map((row) => row.canonicalFlightKey),
            ])
            const targetClusterKeys = new Set(
              canonicalFlightKeys.map((key) => clusterMap.get(key) ?? key)
            )

            const matchedSibling = candidateRows.find((row) => {
              const rowKey =
                typeof row.canonicalFlightKey === "string"
                  ? row.canonicalFlightKey.trim()
                  : ""
              if (!rowKey) return false
              const rowClusterKey = clusterMap.get(rowKey) ?? rowKey
              if (!targetClusterKeys.has(rowClusterKey)) return false
              const sibRemaining = Math.max(
                0,
                Number(row.totalSeats ?? 0) -
                  Number(row.bookedSeats ?? 0) -
                  Number(row.localUnconfirmedHolds ?? 0)
              )
              return (
                (row.status === "open" || row.status === "filling_fast") &&
                typeof row.departureDate === "string" &&
                row.departureDate >= todayPktIso &&
                sibRemaining > 0 &&
                typeof row.slug === "string" &&
                row.slug.trim().length > 0 &&
                row.packageId !== pkgRow.id &&
                row.slug.trim().toLowerCase() !== cleanSlug
              )
            })

            if (matchedSibling) {
              return {
                targetPath: `/umrah-packages/${matchedSibling.slug.trim()}`,
                statusCode: 307,
              }
            }
          }
        }
      }

      // Active sold-out packages with no active sibling stay reachable on their own page
      if (isActivePackage) {
        return null
      }

      // 2. Permanent 308 evergreen spoke redirect for deactivated vendor, ephemeral, or curated/manual packages (PUB-15)
      const explicitExpiredSlug = pkgRow.expiredRedirectSlug?.trim()
      if (explicitExpiredSlug) {
        return {
          targetPath: explicitExpiredSlug.startsWith("/")
            ? explicitExpiredSlug
            : `/umrah-packages/${explicitExpiredSlug}`,
          statusCode: 308,
        }
      }

      const primaryGatewayCitySlug = inferGatewayCitySlugFromPackage(
        pkgRow.airportCode ?? null,
        pkgRow.slug
      )
      const effectiveDurationDays =
        pkgRow.durationDays && pkgRow.durationDays > 0
          ? pkgRow.durationDays
          : pkgRow.totalMakkahNights + pkgRow.totalMadinahNights > 0
            ? pkgRow.totalMakkahNights + pkgRow.totalMadinahNights + 1
            : null

      const targetPath = await resolveEvergreenSpokeWithMatrixCheck(
        primaryGatewayCitySlug,
        effectiveDurationDays
      )
      return { targetPath, statusCode: 308 }
    } catch {
      if (!isEphemeralDateHashPackageSlug(cleanSlug)) {
        return null
      }
      return await resolveFallbackRedirect()
    }
  }
)

/**
 * Backward-compatible wrapper returning only the redirect path string for callers
 * expecting `Promise<string | null>`. Delegates to `resolveInactiveUmrahPackageRedirectBySlug`.
 */
export const getInactiveUmrahPackageRedirectBySlug = cache(
  async (slug: string): Promise<string | null> => {
    const resolved = await resolveInactiveUmrahPackageRedirectBySlug(slug)
    return resolved?.targetPath ?? null
  }
)
