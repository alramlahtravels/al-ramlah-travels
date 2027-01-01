import { unstable_cache } from "next/cache"
import { db } from "@/db"
import { getCurrentInventoryRevision } from "@/lib/domain/inventory-revision"

export interface SafePublicCacheOptions {
  revalidate: number
  tags?: string[]
}

export interface LargePublicCatalogCacheOptions {
  ttlMs: number
  revisionCheckIntervalMs?: number
}

interface LargePublicCatalogEntry {
  value: unknown
  revision: number
  expiresAtMs: number
}

interface RevisionCheckState {
  value: number
  checkedAtMs: number
}

const globalForLargePublicCache = globalThis as typeof globalThis & {
  __alRamlahLargePublicCache?: Map<string, LargePublicCatalogEntry>
  __alRamlahLargePublicInflight?: Map<string, Promise<unknown>>
  __alRamlahLargePublicRevision?: RevisionCheckState
}

function getLargeCacheStore(): Map<string, LargePublicCatalogEntry> {
  if (!globalForLargePublicCache.__alRamlahLargePublicCache) {
    globalForLargePublicCache.__alRamlahLargePublicCache = new Map()
  }
  return globalForLargePublicCache.__alRamlahLargePublicCache
}

function getLargeInflightStore(): Map<string, Promise<unknown>> {
  if (!globalForLargePublicCache.__alRamlahLargePublicInflight) {
    globalForLargePublicCache.__alRamlahLargePublicInflight = new Map()
  }
  return globalForLargePublicCache.__alRamlahLargePublicInflight
}

function isTestRuntime(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    process.env.VITEST === "true" ||
    typeof process.env.JEST_WORKER_ID === "string"
  )
}

async function resolveCachedInventoryRevision(
  checkIntervalMs: number
): Promise<number> {
  const nowMs = Date.now()
  const existing = globalForLargePublicCache.__alRamlahLargePublicRevision
  if (existing && nowMs - existing.checkedAtMs < checkIntervalMs) {
    return existing.value
  }
  try {
    const rev = await getCurrentInventoryRevision(db)
    globalForLargePublicCache.__alRamlahLargePublicRevision = {
      value: rev,
      checkedAtMs: nowMs,
    }
    return rev
  } catch {
    return existing?.value ?? 1
  }
}

/**
 * Clears all in-process large public catalog caches (called by `revalidateInventorySeoPaths`).
 */
export function clearLargePublicCatalogCache(): void {
  globalForLargePublicCache.__alRamlahLargePublicCache?.clear()
  globalForLargePublicCache.__alRamlahLargePublicInflight?.clear()
  globalForLargePublicCache.__alRamlahLargePublicRevision = undefined
}

/**
 * In-process revision-stamped, single-flight cache for large public catalogs (>2 MB)
 * that exceed Next.js `unstable_cache`'s 2 MB per-entry limit (e.g., 17k+ Umrah options).
 */
export function createLargePublicCatalogCache<TResult>(
  key: string,
  loader: () => Promise<TResult>,
  options: LargePublicCatalogCacheOptions
): () => Promise<TResult> {
  const ttlMs = Math.max(10_000, options.ttlMs)
  const revisionCheckIntervalMs = Math.max(
    1_000,
    options.revisionCheckIntervalMs ?? 10_000
  )

  return async (): Promise<TResult> => {
    if (isTestRuntime()) {
      return loader()
    }

    const store = getLargeCacheStore()
    const inflight = getLargeInflightStore()
    const rev = await resolveCachedInventoryRevision(revisionCheckIntervalMs)
    const nowMs = Date.now()

    const cached = store.get(key)
    if (cached && cached.revision === rev && nowMs < cached.expiresAtMs) {
      return cached.value as TResult
    }

    const existingPromise = inflight.get(key)
    if (existingPromise) {
      return existingPromise as Promise<TResult>
    }

    const loadPromise = loader()
      .then((value) => {
        store.set(key, {
          value,
          revision: rev,
          expiresAtMs: Date.now() + ttlMs,
        })
        return value
      })
      .catch((err: unknown) => {
        if (cached) {
          return cached.value as TResult
        }
        throw err
      })
      .finally(() => {
        inflight.delete(key)
      })

    inflight.set(key, loadPromise)
    return loadPromise
  }
}

/**
 * Wraps Next.js 16 `unstable_cache` for cross-request public catalog caching while
 * gracefully bypassing the incremental cache in Vitest/unit tests or CLI scripts where
 * Next.js's incrementalCache store is absent.
 */
export function createPublicCachedLoader<TArgs extends unknown[], TResult>(
  loader: (...args: TArgs) => Promise<TResult>,
  keyParts: string[],
  options: SafePublicCacheOptions
): (...args: TArgs) => Promise<TResult> {
  const cachedFn = unstable_cache(loader, keyParts, {
    revalidate: options.revalidate,
    ...(options.tags && options.tags.length > 0 ? { tags: options.tags } : {}),
  })

  return async (...args: TArgs): Promise<TResult> => {
    if (isTestRuntime()) {
      return loader(...args)
    }

    try {
      return await cachedFn(...args)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      if (
        msg.includes("incrementalCache missing") ||
        msg.includes("Invariant:") ||
        msg.includes("static generation store")
      ) {
        return loader(...args)
      }
      throw err
    }
  }
}
