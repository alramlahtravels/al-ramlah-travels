import { revalidatePath, revalidateTag } from "next/cache"
import { after } from "next/server"
import { clearLargePublicCatalogCache } from "@/lib/cache/safe-unstable-cache"
import { PUBLIC_CACHE_TAGS, type PublicCacheTag } from "./cache-tags"
import { normalizeIndexNowUrls, notifyIndexNow } from "./indexnow"

export { PUBLIC_CACHE_TAGS }

export const PUBLIC_SEO_PATHS = [
  "/",
  "/umrah-packages",
  "/umrah-packages/from-lahore",
  "/umrah-packages/from-karachi",
  "/umrah-packages/from-islamabad",
  "/ramadan-umrah-2027",
  "/group-tickets",
  "/hajj-2027",
  "/umrah-visa",
  "/hotels/makkah",
  "/hotels/madinah",
  "/ziyarat",
  "/ziyarat/makkah",
  "/ziyarat/madinah",
  "/about",
  "/contact",
  "/faq",
  "/privacy",
  "/terms",
  "/refund-policy",
  "/cancellation-charges",
  "/chargeback-policy",
  "/sitemap.xml",
] as const

export type PublicSeoPath = (typeof PUBLIC_SEO_PATHS)[number]

export const INVENTORY_REVALIDATED_HUBS = [
  "/",
  "/umrah-packages",
  "/umrah-packages/7-days",
  "/umrah-packages/10-days",
  "/umrah-packages/15-days",
  "/umrah-packages/21-days",
  "/umrah-packages/28-days",
  "/ramadan-umrah-2027",
  "/group-tickets",
  "/custom-umrah",
  "/umrah-packages/from-lahore",
  "/umrah-packages/from-karachi",
  "/umrah-packages/from-islamabad",
  "/umrah-packages/from-multan",
  "/umrah-packages/from-sialkot",
  "/umrah-packages/from-faisalabad",
  "/umrah-packages/from-peshawar",
  "/umrah-packages/from-quetta",
  "/umrah-packages/from-dera-ghazi-khan",
  "/umrah-packages/from-rahim-yar-khan",
  "/hotels/makkah",
  "/hotels/madinah",
  "/sitemap.xml",
] as const

const ADDITIONAL_REVALIDATED_HUBS = [
  "/custom-umrah",
  "/umrah-packages",
  "/umrah-packages/7-days",
  "/umrah-packages/10-days",
  "/umrah-packages/15-days",
  "/umrah-packages/21-days",
  "/umrah-packages/28-days",
  "/group-tickets",
  "/umrah-packages/from-multan",
  "/umrah-packages/from-sialkot",
  "/umrah-packages/from-faisalabad",
  "/umrah-packages/from-peshawar",
  "/umrah-packages/from-quetta",
  "/umrah-packages/from-dera-ghazi-khan",
  "/umrah-packages/from-rahim-yar-khan",
] as const

const DYNAMIC_ROUTE_PATTERNS = [
  "/umrah-packages/[slug]",
  "/umrah-packages/[slug]/[facet]",
  "/group-tickets/[route]",
  "/hotels/[city]/[hotelSlug]",
] as const

const LEGAL_POLICY_PATHS: ReadonlySet<string> = new Set([
  "/privacy",
  "/terms",
  "/refund-policy",
  "/cancellation-charges",
  "/chargeback-policy",
])

export interface RevalidateInventorySeoOptions {
  extraPathsOrSlugs?: ReadonlyArray<string | null | undefined>
  corridorSlugs?: ReadonlyArray<string | null | undefined>
  packagesMutated?: boolean
  ticketsMutated?: boolean
  hotelsMutated?: boolean
}

function clearGlobalFlightMatrixCache(): void {
  const g = globalThis as {
    __alRamlahFlightMatrixCache?: unknown
    __alRamlahFlightMatrixIndexCache?: unknown
    __alRamlahFlightMatrixBuildPromise?: unknown
    __alRamlahFlightMatrixBuildRevision?: unknown
    __alRamlahSinglePackageCache?: unknown
    __alRamlahFlightMatrixRevisionState?: unknown
    __alRamlahFlightMatrixRevisionPromise?: unknown
    __alRamlahFlightMatrixRevisionEpoch?: number
  }
  g.__alRamlahFlightMatrixCache = undefined
  g.__alRamlahFlightMatrixIndexCache = undefined
  g.__alRamlahFlightMatrixBuildPromise = undefined
  g.__alRamlahFlightMatrixBuildRevision = undefined
  g.__alRamlahSinglePackageCache = undefined
  g.__alRamlahFlightMatrixRevisionState = undefined
  g.__alRamlahFlightMatrixRevisionPromise = undefined
  g.__alRamlahFlightMatrixRevisionEpoch =
    (g.__alRamlahFlightMatrixRevisionEpoch ?? 0) + 1
}

function resolveExtraPaths(
  extraPathsOrSlugs?: ReadonlyArray<string | null | undefined>
): string[] {
  if (!extraPathsOrSlugs) return []
  const resolved: string[] = []
  for (const raw of extraPathsOrSlugs) {
    const trimmed = (raw ?? "").trim()
    if (!trimmed) continue
    resolved.push(
      trimmed.startsWith("/") ? trimmed : `/umrah-packages/${trimmed}`
    )
  }
  return resolved
}

function safeRevalidatePath(targetPath: string, type?: "page" | "layout"): void {
  try {
    if (type) {
      revalidatePath(targetPath, type)
    } else {
      revalidatePath(targetPath)
    }
  } catch {
    // Safe no-op outside Next.js incremental cache runtime (e.g. unit/integration tests)
  }
}

function safeRevalidateTag(tag: PublicCacheTag): void {
  try {
    revalidateTag(tag, "max")
  } catch {
    // Safe no-op outside Next.js incremental cache runtime (e.g. unit/integration tests)
  }
}

function safeDispatchIndexNow(pathsOrUrls: readonly string[]): void {
  const candidateUrls = normalizeIndexNowUrls(pathsOrUrls)
  if (candidateUrls.length === 0) return
  try {
    after(() => notifyIndexNow(candidateUrls))
  } catch {
    // Safe no-op outside Next.js request scope (e.g. Vitest or CLI scripts)
  }
}

/**
 * Revalidates commercial inventory hubs, dynamic routes, matrix caches, and minimal mutated
 * IndexNow URLs without touching static legal or informational routes (`E-056`).
 */
function resolveCorridorPaths(
  corridorSlugs?: ReadonlyArray<string | null | undefined>
): string[] {
  if (!corridorSlugs) return []
  const resolved: string[] = []
  for (const raw of corridorSlugs) {
    const trimmed = (raw ?? "").trim()
    if (!trimmed) continue
    resolved.push(
      trimmed.startsWith("/group-tickets/")
        ? trimmed
        : trimmed.startsWith("/")
          ? trimmed
          : `/group-tickets/${trimmed}`
    )
  }
  return resolved
}

export function revalidateInventorySeoPaths(
  options?: RevalidateInventorySeoOptions
): void {
  clearGlobalFlightMatrixCache()
  clearLargePublicCatalogCache()

  const explicitExtraPaths = resolveExtraPaths(options?.extraPathsOrSlugs)
  const corridorPaths = resolveCorridorPaths(options?.corridorSlugs)
  const uniquePaths = new Set<string>([
    ...INVENTORY_REVALIDATED_HUBS,
    ...explicitExtraPaths,
    ...corridorPaths,
  ])

  for (const targetPath of uniquePaths) {
    safeRevalidatePath(targetPath)
  }

  for (const pattern of DYNAMIC_ROUTE_PATTERNS) {
    safeRevalidatePath(pattern, "page")
  }

  const hasExplicitFlags =
    options?.packagesMutated !== undefined ||
    options?.ticketsMutated !== undefined ||
    options?.hotelsMutated !== undefined

  const tagsToRevalidate = new Set<PublicCacheTag>([
    PUBLIC_CACHE_TAGS.flightMatrix,
  ])
  if (!hasExplicitFlags) {
    tagsToRevalidate.add(PUBLIC_CACHE_TAGS.packages)
    tagsToRevalidate.add(PUBLIC_CACHE_TAGS.tickets)
    tagsToRevalidate.add(PUBLIC_CACHE_TAGS.hotels)
  } else {
    if (options?.packagesMutated || explicitExtraPaths.length > 0) {
      tagsToRevalidate.add(PUBLIC_CACHE_TAGS.packages)
    }
    if (options?.ticketsMutated || corridorPaths.length > 0) {
      tagsToRevalidate.add(PUBLIC_CACHE_TAGS.tickets)
    }
    if (options?.hotelsMutated) {
      tagsToRevalidate.add(PUBLIC_CACHE_TAGS.hotels)
    }
  }

  for (const tag of tagsToRevalidate) {
    safeRevalidateTag(tag)
  }

  const indexNowPathSet = new Set<string>()
  if (options?.packagesMutated) {
    indexNowPathSet.add("/umrah-packages")
    indexNowPathSet.add("/umrah-packages/7-days")
    indexNowPathSet.add("/umrah-packages/10-days")
    indexNowPathSet.add("/umrah-packages/15-days")
    indexNowPathSet.add("/umrah-packages/21-days")
    indexNowPathSet.add("/umrah-packages/28-days")
    indexNowPathSet.add("/umrah-packages/from-lahore")
    indexNowPathSet.add("/umrah-packages/from-karachi")
    indexNowPathSet.add("/umrah-packages/from-islamabad")
    indexNowPathSet.add("/umrah-packages/from-multan")
    indexNowPathSet.add("/umrah-packages/from-sialkot")
    indexNowPathSet.add("/umrah-packages/from-faisalabad")
    indexNowPathSet.add("/umrah-packages/from-peshawar")
    indexNowPathSet.add("/umrah-packages/from-quetta")
    indexNowPathSet.add("/umrah-packages/from-dera-ghazi-khan")
    indexNowPathSet.add("/umrah-packages/from-rahim-yar-khan")
  }
  if (options?.ticketsMutated || corridorPaths.length > 0) {
    indexNowPathSet.add("/group-tickets")
  }
  for (const corridorPath of corridorPaths) {
    indexNowPathSet.add(corridorPath)
  }
  if (options?.hotelsMutated) {
    indexNowPathSet.add("/hotels/makkah")
    indexNowPathSet.add("/hotels/madinah")
  }
  for (const extra of explicitExtraPaths) {
    if (!LEGAL_POLICY_PATHS.has(extra)) {
      indexNowPathSet.add(extra)
    }
  }

  safeDispatchIndexNow(Array.from(indexNowPathSet))
}

/**
 * Revalidates all public SEO hubs, city/guide spokes, `/sitemap.xml`, and optional package slugs
 * when catalog, group departure, CMS, flyer, or agency settings records mutate (`SEO-007`, `S01-005`).
 * Wrapped in `try/catch` so direct Server Action test invocations outside Next.js request stores never throw.
 */
export function revalidatePublicSeoPaths(
  extraPathsOrSlugs?: ReadonlyArray<string | null | undefined>
): void {
  clearGlobalFlightMatrixCache()

  const explicitExtraPaths = resolveExtraPaths(extraPathsOrSlugs)
  const explicitSet = new Set(explicitExtraPaths)
  const uniquePaths = new Set<string>([
    ...PUBLIC_SEO_PATHS,
    ...ADDITIONAL_REVALIDATED_HUBS,
    ...explicitExtraPaths,
  ])

  for (const targetPath of uniquePaths) {
    safeRevalidatePath(targetPath)
  }

  for (const pattern of DYNAMIC_ROUTE_PATTERNS) {
    safeRevalidatePath(pattern, "page")
  }

  for (const tag of Object.values(PUBLIC_CACHE_TAGS)) {
    safeRevalidateTag(tag)
  }

  const indexNowInputs = Array.from(uniquePaths).filter(
    (targetPath) =>
      !LEGAL_POLICY_PATHS.has(targetPath) || explicitSet.has(targetPath)
  )
  safeDispatchIndexNow(indexNowInputs)
}
