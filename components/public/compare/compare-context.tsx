"use client"

import * as React from "react"
import { MAX_COMPARE_FINALISTS } from "@/lib/public/family-compare"

export const COMPARE_STORAGE_KEY = "alramlah_compare_finalists"
const COMPARE_UPDATED_EVENT = "art:compare-updated"

export interface CompareFinalistStub {
  readonly id: string
  readonly slug: string
  readonly title: string
  readonly leadPricePkr: number | null
  readonly packageMode: "with_flight" | "land_only"
  readonly durationDays: number | null
}

export type CompareToggleResult = "added" | "removed" | "full"

export interface CompareContextValue {
  readonly finalists: readonly CompareFinalistStub[]
  readonly count: number
  readonly maxCount: number
  readonly isFull: boolean
  readonly isSelected: (idOrSlug: string) => boolean
  readonly toggleFinalist: (item: CompareFinalistStub) => CompareToggleResult
  readonly removeFinalist: (idOrSlug: string) => void
  readonly clearFinalists: () => void
  readonly buildCompareHref: () => string
}

const EMPTY_STUBS: readonly CompareFinalistStub[] = Object.freeze([])

let cachedRawValue: string | null = null
let cachedParsedStubs: readonly CompareFinalistStub[] = EMPTY_STUBS

function matchesIdOrSlug(item: CompareFinalistStub, idOrSlug: string): boolean {
  const target = idOrSlug.trim().toLowerCase()
  if (!target) return false
  return (
    item.id.trim().toLowerCase() === target ||
    item.slug.trim().toLowerCase() === target
  )
}

function sanitizeFinalistStub(raw: unknown): CompareFinalistStub | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null
  }
  const record = raw as Record<string, unknown>
  const id = typeof record.id === "string" ? record.id.trim() : ""
  const slug = typeof record.slug === "string" ? record.slug.trim() : ""
  const title = typeof record.title === "string" ? record.title.trim() : ""
  if (!id || !slug || !title) {
    return null
  }
  const leadPricePkr =
    typeof record.leadPricePkr === "number" &&
    Number.isFinite(record.leadPricePkr) &&
    record.leadPricePkr > 0
      ? Math.round(record.leadPricePkr)
      : null
  const packageMode: "with_flight" | "land_only" =
    record.packageMode === "land_only" ? "land_only" : "with_flight"
  const durationDays =
    typeof record.durationDays === "number" &&
    Number.isFinite(record.durationDays) &&
    record.durationDays > 0
      ? Math.round(record.durationDays)
      : null

  return {
    id,
    slug,
    title,
    leadPricePkr,
    packageMode,
    durationDays,
  }
}

function readStoredFinalists(): readonly CompareFinalistStub[] {
  if (typeof window === "undefined") {
    return EMPTY_STUBS
  }
  try {
    const raw = window.sessionStorage.getItem(COMPARE_STORAGE_KEY)
    if (raw === cachedRawValue) {
      return cachedParsedStubs
    }
    cachedRawValue = raw
    if (!raw) {
      cachedParsedStubs = EMPTY_STUBS
      return EMPTY_STUBS
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      cachedParsedStubs = EMPTY_STUBS
      return EMPTY_STUBS
    }
    const cleaned: CompareFinalistStub[] = []
    const seen = new Set<string>()
    for (const entry of parsed) {
      const stub = sanitizeFinalistStub(entry)
      if (!stub) continue
      const key = stub.id.toLowerCase()
      const slugKey = stub.slug.toLowerCase()
      if (seen.has(key) || seen.has(slugKey)) continue
      seen.add(key)
      seen.add(slugKey)
      cleaned.push(stub)
      if (cleaned.length >= MAX_COMPARE_FINALISTS) break
    }
    cachedParsedStubs = cleaned.length > 0 ? Object.freeze(cleaned) : EMPTY_STUBS
    return cachedParsedStubs
  } catch {
    cachedRawValue = null
    cachedParsedStubs = EMPTY_STUBS
    return EMPTY_STUBS
  }
}

function writeStoredFinalists(items: readonly CompareFinalistStub[]): void {
  if (typeof window === "undefined") {
    return
  }
  const bounded = items.slice(0, MAX_COMPARE_FINALISTS)
  const serialized = bounded.length > 0 ? JSON.stringify(bounded) : null
  try {
    if (serialized === null) {
      window.sessionStorage.removeItem(COMPARE_STORAGE_KEY)
    } else {
      window.sessionStorage.setItem(COMPARE_STORAGE_KEY, serialized)
    }
  } catch {
    // Ignore storage quota or restricted-mode failures cleanly
  }
  cachedRawValue = serialized
  cachedParsedStubs = bounded.length > 0 ? Object.freeze([...bounded]) : EMPTY_STUBS
  window.dispatchEvent(new Event(COMPARE_UPDATED_EVENT))
}

function subscribeToFinalists(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {}
  }

  const handleStorage = (event: StorageEvent) => {
    if (!event.key || event.key === COMPARE_STORAGE_KEY) {
      onStoreChange()
    }
  }

  window.addEventListener(COMPARE_UPDATED_EVENT, onStoreChange)
  window.addEventListener("storage", handleStorage)
  return () => {
    window.removeEventListener(COMPARE_UPDATED_EVENT, onStoreChange)
    window.removeEventListener("storage", handleStorage)
  }
}

function getServerFinalistsSnapshot(): readonly CompareFinalistStub[] {
  return EMPTY_STUBS
}

function buildHrefFromStubs(items: readonly CompareFinalistStub[]): string {
  if (items.length === 0) {
    return "/compare"
  }
  const ids = items
    .map((item) => encodeURIComponent(item.slug || item.id))
    .join(",")
  return `/compare?ids=${ids}`
}

const FALLBACK_CONTEXT_VALUE: CompareContextValue = Object.freeze({
  finalists: EMPTY_STUBS,
  count: 0,
  maxCount: MAX_COMPARE_FINALISTS,
  isFull: false,
  isSelected: () => false,
  toggleFinalist: () => "removed" as const,
  removeFinalist: () => {},
  clearFinalists: () => {},
  buildCompareHref: () => "/compare",
})

const CompareContext = React.createContext<CompareContextValue | null>(null)

export function CompareProvider({
  children,
}: Readonly<{
  children: React.ReactNode
}>): React.ReactElement {
  const finalists = React.useSyncExternalStore(
    subscribeToFinalists,
    readStoredFinalists,
    getServerFinalistsSnapshot
  )

  const isSelected = React.useCallback(
    (idOrSlug: string) => finalists.some((item) => matchesIdOrSlug(item, idOrSlug)),
    [finalists]
  )

  const toggleFinalist = React.useCallback(
    (item: CompareFinalistStub): CompareToggleResult => {
      const sanitized = sanitizeFinalistStub(item)
      if (!sanitized) return "removed"
      const current = readStoredFinalists()
      const existingIndex = current.findIndex(
        (entry) =>
          matchesIdOrSlug(entry, sanitized.id) ||
          matchesIdOrSlug(entry, sanitized.slug)
      )
      if (existingIndex >= 0) {
        const next = current.filter((_, idx) => idx !== existingIndex)
        writeStoredFinalists(next)
        return "removed"
      }
      if (current.length >= MAX_COMPARE_FINALISTS) {
        return "full"
      }
      writeStoredFinalists([...current, sanitized])
      return "added"
    },
    []
  )

  const removeFinalist = React.useCallback((idOrSlug: string): void => {
    const current = readStoredFinalists()
    const next = current.filter((entry) => !matchesIdOrSlug(entry, idOrSlug))
    if (next.length !== current.length) {
      writeStoredFinalists(next)
    }
  }, [])

  const clearFinalists = React.useCallback((): void => {
    writeStoredFinalists(EMPTY_STUBS)
  }, [])

  const buildCompareHref = React.useCallback(
    () => buildHrefFromStubs(finalists),
    [finalists]
  )

  const value = React.useMemo<CompareContextValue>(
    () => ({
      finalists,
      count: finalists.length,
      maxCount: MAX_COMPARE_FINALISTS,
      isFull: finalists.length >= MAX_COMPARE_FINALISTS,
      isSelected,
      toggleFinalist,
      removeFinalist,
      clearFinalists,
      buildCompareHref,
    }),
    [
      finalists,
      isSelected,
      toggleFinalist,
      removeFinalist,
      clearFinalists,
      buildCompareHref,
    ]
  )

  return (
    <CompareContext.Provider value={value}>{children}</CompareContext.Provider>
  )
}

export function useFamilyCompare(): CompareContextValue {
  const ctx = React.useContext(CompareContext)
  return ctx ?? FALLBACK_CONTEXT_VALUE
}
