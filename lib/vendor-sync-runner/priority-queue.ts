import crypto from "node:crypto"
import { stripSaerFlightPrefix } from "./state-store"
import {
  UPSKY_TICKET_ROTATION_CATEGORIES,
  type ActiveHoursPkt,
  type AlRamlahVendorSyncHotelOptionV2,
  type AlRamlahVendorSyncPackageV2,
  type JinnahPackagesCache,
  type KptCursorState,
  type SaerCursorState,
  type SaerDeepCache,
  type SaerPriorityBucket,
  type SaerQueueFlightEntry,
  type SaerQueuePlanResult,
  type SaerQueueStateInput,
  type TfcCursorState,
  type UpskyCursorStateInput,
  type UpskyTicketRotationCategory,
} from "./types"

export interface PktClock {
  todayIso: string
  hour: number
  minute: number
  second: number
  timestampPkt: string
}

export function getPktClock(now: Date = new Date()): PktClock {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)

  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? "00"

  const year = pick("year")
  const month = pick("month")
  const day = pick("day")
  const rawHour = Number.parseInt(pick("hour"), 10)
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0
  const minute = Number.parseInt(pick("minute"), 10) || 0
  const second = Number.parseInt(pick("second"), 10) || 0
  const hh = String(hour).padStart(2, "0")
  const mm = String(minute).padStart(2, "0")
  const ss = String(second).padStart(2, "0")

  return {
    todayIso: `${year}-${month}-${day}`,
    hour,
    minute,
    second,
    timestampPkt: `${year}-${month}-${day} ${hh}:${mm}:${ss} PKT`,
  }
}

export function isWithinPktActiveHours(
  now: Date,
  activeHours: ActiveHoursPkt
): boolean {
  const { hour } = getPktClock(now)
  const { startHour, endHour } = activeHours
  if (startHour === endHour) return false
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour
  }
  return hour >= startHour || hour < endHour
}

export function extractSaerFlightId(
  pkg: Pick<AlRamlahVendorSyncPackageV2, "vendorExternalRef" | "flightGroupKey">
): string {
  const raw = pkg.flightGroupKey?.trim() || pkg.vendorExternalRef.trim()
  return stripSaerFlightPrefix(raw)
}

function stableSortValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value
  }
  if (Array.isArray(value)) {
    return value.map(stableSortValue)
  }
  const out: Record<string, unknown> = {}
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [k, v] of entries) {
    out[k] = stableSortValue(v)
  }
  return out
}

/**
 * Computes a deterministic price & itinerary fingerprint for a SAER summary package,
 * explicitly EXCLUDING `seatsAvailable` so seat-only drops trigger 0 `?flight=` API calls.
 */
export function computeSaerPriceFingerprint(
  pkg: AlRamlahVendorSyncPackageV2
): string {
  const canonicalPayload = stableSortValue({
    flightGroupKey: pkg.flightGroupKey,
    packageMode: pkg.packageMode,
    durationDays: pkg.durationDays,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    gatewayCode: pkg.gatewayCode,
    arrivalAirportCode: pkg.arrivalAirportCode,
    returnAirportCode: pkg.returnAirportCode,
    includesVisa: pkg.includesVisa,
    includesTransport: pkg.includesTransport,
    includesZiyarat: pkg.includesZiyarat,
    outboundFlight: pkg.outboundFlight
      ? {
          flightNumber: pkg.outboundFlight.flightNumber,
          departureDate: pkg.outboundFlight.departureDate,
          departureTime: pkg.outboundFlight.departureTime ?? null,
          arrivalTime: pkg.outboundFlight.arrivalTime ?? null,
          baggage: pkg.outboundFlight.baggage ?? null,
          mealIncluded: pkg.outboundFlight.mealIncluded,
          isDirect: pkg.outboundFlight.isDirect,
        }
      : null,
    returnFlight: pkg.returnFlight
      ? {
          flightNumber: pkg.returnFlight.flightNumber,
          departureDate: pkg.returnFlight.departureDate,
          departureTime: pkg.returnFlight.departureTime ?? null,
          arrivalTime: pkg.returnFlight.arrivalTime ?? null,
          baggage: pkg.returnFlight.baggage ?? null,
        }
      : null,
    makkahHotel: pkg.makkahHotel.name,
    madinahHotel: pkg.madinahHotel?.name ?? null,
    trueNetPkr: pkg.trueNetPkr,
    hotelOptionsPreview: (pkg.hotelOptions ?? []).map((opt) => ({
      optionRef: opt.optionRef,
      makkahNights: opt.makkahNights,
      madinahNights: opt.madinahNights,
      makkahHotel: opt.makkahHotel.name,
      madinahHotel: opt.madinahHotel?.name ?? null,
      trueNetPkr: opt.trueNetPkr,
    })),
  })

  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonicalPayload))
    .digest("hex")
}

export const buildSaerPriceFingerprint = computeSaerPriceFingerprint

function leadTrueNetMatches(
  a: AlRamlahVendorSyncPackageV2["trueNetPkr"],
  b: AlRamlahVendorSyncPackageV2["trueNetPkr"]
): boolean {
  return (
    a.sharing === b.sharing &&
    a.quint === b.quint &&
    a.quad === b.quad &&
    a.triple === b.triple &&
    a.double === b.double &&
    a.childWithoutBed === b.childWithoutBed &&
    a.infant === b.infant
  )
}

export function patchCachedPackageSeatsInPlace(
  cachedPkg: AlRamlahVendorSyncPackageV2,
  nextSeats: number
): { pkg: AlRamlahVendorSyncPackageV2; patched: boolean } {
  const normalizedSeats = Math.max(0, Math.round(nextSeats))
  const hasOptionLevelSeats = (cachedPkg.hotelOptions ?? []).some(
    (opt) =>
      "seatsAvailable" in opt &&
      typeof (opt as { seatsAvailable?: unknown }).seatsAvailable === "number" &&
      (opt as { seatsAvailable?: number }).seatsAvailable !== normalizedSeats
  )

  if (cachedPkg.seatsAvailable === normalizedSeats && !hasOptionLevelSeats) {
    return { pkg: cachedPkg, patched: false }
  }

  const nextHotelOptions = cachedPkg.hotelOptions?.map((opt) => {
    if ("seatsAvailable" in opt) {
      return {
        ...opt,
        seatsAvailable: normalizedSeats,
      }
    }
    return opt
  })

  return {
    patched: true,
    pkg: {
      ...cachedPkg,
      seatsAvailable: normalizedSeats,
      ...(nextHotelOptions ? { hotelOptions: nextHotelOptions } : {}),
    },
  }
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`)
  const toMs = Date.parse(`${toIso}T00:00:00Z`)
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 9999
  return Math.round((toMs - fromMs) / 86_400_000)
}

const BUCKET_RANK: Record<SaerPriorityBucket, number> = {
  changed_price: 0,
  "0_30d": 1,
  "31_60d": 2,
  "61d_plus": 3,
  stale_refresh: 4,
}

const NEAR_TERM_SAER_TTL_MS = 6 * 3_600_000
export const MAX_SAER_FLIGHTS_PER_CYCLE = 10
export const SAER_SECONDARY_TTL_HOURS = 12
export const KPT_CATALOG_TTL_HOURS = 12

export function patchCachedPackageSummaryMetadataInPlace(
  cachedPkg: AlRamlahVendorSyncPackageV2,
  summaryPkg: AlRamlahVendorSyncPackageV2
): { pkg: AlRamlahVendorSyncPackageV2; patched: boolean } {
  let patched = false
  let nextOutbound = cachedPkg.outboundFlight
  if (cachedPkg.outboundFlight && summaryPkg.outboundFlight) {
    const out = cachedPkg.outboundFlight
    const sumOut = summaryPkg.outboundFlight
    if (
      out.departureTime !== sumOut.departureTime ||
      out.arrivalTime !== sumOut.arrivalTime ||
      out.baggage !== sumOut.baggage
    ) {
      nextOutbound = {
        ...out,
        departureTime: sumOut.departureTime,
        arrivalTime: sumOut.arrivalTime,
        baggage: sumOut.baggage,
      }
      patched = true
    }
  }

  let nextReturn = cachedPkg.returnFlight
  if (cachedPkg.returnFlight && summaryPkg.returnFlight) {
    const ret = cachedPkg.returnFlight
    const sumRet = summaryPkg.returnFlight
    if (
      ret.departureTime !== sumRet.departureTime ||
      ret.arrivalTime !== sumRet.arrivalTime ||
      ret.baggage !== sumRet.baggage
    ) {
      nextReturn = {
        ...ret,
        departureTime: sumRet.departureTime,
        arrivalTime: sumRet.arrivalTime,
        baggage: sumRet.baggage,
      }
      patched = true
    }
  }

  if (!patched) {
    return { pkg: cachedPkg, patched: false }
  }

  return {
    patched: true,
    pkg: {
      ...cachedPkg,
      outboundFlight: nextOutbound,
      returnFlight: nextReturn,
    },
  }
}

export interface PlanSaerFlightQueueInput {
  summaryPackages: readonly AlRamlahVendorSyncPackageV2[]
  existingQueue: SaerQueueStateInput
  deepCache: SaerDeepCache
  todayPkt: string
  maxFlightsPerCycle: number
  refreshTtlHours: number
  nowMs?: number
}

export function planSaerFlightQueue(
  input: PlanSaerFlightQueueInput
): SaerQueuePlanResult {
  const nowMs = input.nowMs ?? Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const refreshTtlMs = Math.max(1, input.refreshTtlHours) * 3_600_000
  const maxPerCycle = Math.max(
    1,
    Math.min(MAX_SAER_FLIGHTS_PER_CYCLE, Math.round(input.maxFlightsPerCycle))
  )

  const nextFlights: Record<string, SaerQueueFlightEntry> = {}
  const nextDeepCache: SaerDeepCache = { ...input.deepCache }
  const prunedFlightIds: string[] = []
  const seatPatchedFlightIds: string[] = []
  const changedPriceFlightIds: string[] = []

  // First prune any expired entries from existing deepCache
  for (const [cacheKey, cacheEntry] of Object.entries(nextDeepCache)) {
    const depDate =
      cacheEntry.departureDate ||
      cacheEntry.pkg.outboundFlight?.departureDate ||
      ""
    if (!depDate || depDate < input.todayPkt) {
      delete nextDeepCache[cacheKey]
      prunedFlightIds.push(cacheEntry.flightId || stripSaerFlightPrefix(cacheKey))
    }
  }

  interface RankedCandidate {
    flightId: string
    bucket: SaerPriorityBucket
    departureDate: string
    hydratedAtMs: number
  }

  const candidates: RankedCandidate[] = []
  const bucketCounts: Record<SaerPriorityBucket, number> = {
    changed_price: 0,
    "0_30d": 0,
    "31_60d": 0,
    "61d_plus": 0,
    stale_refresh: 0,
  }
  let hydratedCount = 0
  let unhydratedCount = 0

  for (const summaryPkg of input.summaryPackages) {
    if (summaryPkg.packageMode !== "with_flight") {
      continue
    }

    const flightId = extractSaerFlightId(summaryPkg)
    const depDate = summaryPkg.outboundFlight?.departureDate ?? ""
    if (!flightId || !depDate) continue

    const legacyKey = `saer:flight:${flightId}`

    if (depDate < input.todayPkt) {
      delete nextDeepCache[flightId]
      delete nextDeepCache[legacyKey]
      if (summaryPkg.flightGroupKey) {
        delete nextDeepCache[summaryPkg.flightGroupKey]
      }
      prunedFlightIds.push(flightId)
      continue
    }

    const seats = Math.max(0, Math.round(summaryPkg.seatsAvailable ?? 0))
    const summaryFingerprint = computeSaerPriceFingerprint(summaryPkg)
    const existingFlights = input.existingQueue.flights ?? {}
    const prevQueueEntry =
      existingFlights[flightId] ??
      existingFlights[summaryPkg.flightGroupKey]

    // Normalize legacy `saer:flight:<fid>` cache entries to canonical `flightId`
    let cachedEntry = nextDeepCache[flightId]
    if (!cachedEntry) {
      const legacyCached =
        nextDeepCache[legacyKey] ?? nextDeepCache[summaryPkg.flightGroupKey]
      if (legacyCached) {
        cachedEntry = {
          ...legacyCached,
          flightId,
        }
        nextDeepCache[flightId] = cachedEntry
        delete nextDeepCache[legacyKey]
        if (summaryPkg.flightGroupKey !== flightId) {
          delete nextDeepCache[summaryPkg.flightGroupKey]
        }
      }
    } else {
      delete nextDeepCache[legacyKey]
      if (summaryPkg.flightGroupKey && summaryPkg.flightGroupKey !== flightId) {
        delete nextDeepCache[summaryPkg.flightGroupKey]
      }
    }

    let hydratedAtIso: string | null =
      cachedEntry?.hydratedAtIso ?? prevQueueEntry?.hydratedAtIso ?? null
    const isDeepHydrated = Boolean(cachedEntry)

    const hadPriorPendingRefresh = prevQueueEntry?.pendingPriceRefresh === true
    let priceChanged = hadPriorPendingRefresh
    if (!priceChanged) {
      if (prevQueueEntry) {
        if (prevQueueEntry.hydratedAtIso !== null) {
          priceChanged = prevQueueEntry.priceFingerprint !== summaryFingerprint
        }
      } else if (cachedEntry) {
        priceChanged = !leadTrueNetMatches(
          cachedEntry.pkg.trueNetPkr,
          summaryPkg.trueNetPkr
        )
      }
    }

    // In-place seat & summary metadata patching (`AC-3`, `E-041`) when cached deep entry exists and price did NOT change
    if (cachedEntry && !priceChanged) {
      let currentPkg = cachedEntry.pkg
      const seatPatchRes = patchCachedPackageSeatsInPlace(currentPkg, seats)
      if (seatPatchRes.patched) {
        currentPkg = seatPatchRes.pkg
        seatPatchedFlightIds.push(flightId)
      }
      const metaPatchRes = patchCachedPackageSummaryMetadataInPlace(
        currentPkg,
        summaryPkg
      )
      if (seatPatchRes.patched || metaPatchRes.patched) {
        nextDeepCache[flightId] = {
          ...cachedEntry,
          flightId,
          pkg: metaPatchRes.pkg,
        }
        delete nextDeepCache[legacyKey]
      }
    }

    const daysOut = diffDaysIso(input.todayPkt, depDate)
    const effectiveRefreshTtlMs =
      daysOut <= 30 ? Math.min(refreshTtlMs, NEAR_TERM_SAER_TTL_MS) : refreshTtlMs

    let bucket: SaerPriorityBucket | null = null
    let pendingPriceRefresh = false
    let committedFingerprint = summaryFingerprint

    if (priceChanged && (isDeepHydrated || prevQueueEntry?.hydratedAtIso !== null)) {
      bucket = "changed_price"
      pendingPriceRefresh = true
      committedFingerprint = prevQueueEntry
        ? prevQueueEntry.priceFingerprint
        : computeSaerPriceFingerprint(cachedEntry!.pkg)
      changedPriceFlightIds.push(flightId)
      hydratedCount += isDeepHydrated ? 1 : 0
      if (!isDeepHydrated) unhydratedCount += 1
    } else if (!isDeepHydrated) {
      unhydratedCount += 1
      if (daysOut <= 30) {
        bucket = "0_30d"
      } else if (daysOut <= 60) {
        bucket = "31_60d"
      } else {
        bucket = "61d_plus"
      }
      hydratedAtIso = null
    } else {
      hydratedCount += 1
      const hydratedAtMs = cachedEntry
        ? Date.parse(cachedEntry.hydratedAtIso)
        : prevQueueEntry?.hydratedAtIso
          ? Date.parse(prevQueueEntry.hydratedAtIso)
          : NaN
      if (
        !Number.isFinite(hydratedAtMs) ||
        nowMs - hydratedAtMs > effectiveRefreshTtlMs
      ) {
        bucket = "stale_refresh"
      }
    }

    if (bucket !== null) {
      bucketCounts[bucket] += 1
      const parsedHydratedMs = hydratedAtIso ? Date.parse(hydratedAtIso) : 0
      candidates.push({
        flightId,
        bucket,
        departureDate: depDate,
        hydratedAtMs: Number.isFinite(parsedHydratedMs) ? parsedHydratedMs : 0,
      })
    }

    nextFlights[flightId] = {
      flightId,
      departureDate: depDate,
      seats,
      priceFingerprint: committedFingerprint,
      pendingPriceRefresh,
      lowOptionStreak: prevQueueEntry?.lowOptionStreak ?? 0,
      hydratedAtIso,
      lastSeenAtIso: nowIso,
    }
  }

  // Also record any departed keys from existingQueue that weren't in summaryPackages
  for (const [oldKey, oldEntry] of Object.entries(
    input.existingQueue.flights ?? {}
  )) {
    const cleanId = stripSaerFlightPrefix(oldKey)
    if (oldEntry.departureDate < input.todayPkt && !prunedFlightIds.includes(cleanId)) {
      prunedFlightIds.push(cleanId)
    }
  }

  candidates.sort((a, b) => {
    const rankDiff = BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket]
    if (rankDiff !== 0) return rankDiff
    if (a.bucket === "stale_refresh") {
      const ageDiff = a.hydratedAtMs - b.hydratedAtMs
      if (ageDiff !== 0) return ageDiff
    }
    const dateDiff = a.departureDate.localeCompare(b.departureDate)
    if (dateDiff !== 0) return dateDiff
    return a.flightId.localeCompare(b.flightId)
  })

  const selectedFlightIds = candidates.slice(0, maxPerCycle).map((c) => c.flightId)

  return {
    nextQueue: { flights: nextFlights },
    nextDeepCache,
    selectedFlightIds,
    changedPriceFlightIds: Array.from(new Set(changedPriceFlightIds)),
    seatPatchedFlightIds: Array.from(new Set(seatPatchedFlightIds)),
    prunedFlightIds: Array.from(new Set(prunedFlightIds)),
    stats: {
      totalActive: Object.keys(nextFlights).length,
      hydratedCount,
      unhydratedCount,
      seatPatchedCount: seatPatchedFlightIds.length,
      prunedCount: Array.from(new Set(prunedFlightIds)).length,
      buckets: bucketCounts,
    },
  }
}

export function selectPendingSaerFlightsFromQueue(input: {
  queue: SaerQueueStateInput
  deepCache: SaerDeepCache
  todayPkt: string
  maxFlightsPerCycle: number
  refreshTtlHours?: number
  includeStale?: boolean
  nowMs?: number
}): {
  selectedFlightIds: string[]
  remainingUnhydratedCount: number
} {
  const nowMs = input.nowMs ?? Date.now()
  const maxPerCycle = Math.max(
    1,
    Math.min(MAX_SAER_FLIGHTS_PER_CYCLE, Math.round(input.maxFlightsPerCycle))
  )
  const refreshTtlMs = Math.max(1, input.refreshTtlHours ?? 24) * 3_600_000

  const candidates: Array<{
    flightId: string
    bucket: SaerPriorityBucket
    departureDate: string
    hydratedAtMs: number
  }> = []
  let remainingUnhydratedCount = 0

  for (const entry of Object.values(input.queue.flights ?? {})) {
    if (!entry.departureDate || entry.departureDate < input.todayPkt) {
      continue
    }
    const flightId = stripSaerFlightPrefix(entry.flightId)
    const hasDeep = Boolean(
      input.deepCache[flightId] ?? input.deepCache[`saer:flight:${flightId}`]
    )
    const daysOut = diffDaysIso(input.todayPkt, entry.departureDate)
    const entryHydratedAtIso = entry.hydratedAtIso ?? null
    if (entry.pendingPriceRefresh) {
      candidates.push({
        flightId,
        bucket: "changed_price",
        departureDate: entry.departureDate,
        hydratedAtMs: 0,
      })
    } else if (entryHydratedAtIso === null || !hasDeep) {
      remainingUnhydratedCount += 1
      const bucket: SaerPriorityBucket =
        daysOut <= 30 ? "0_30d" : daysOut <= 60 ? "31_60d" : "61d_plus"
      candidates.push({
        flightId,
        bucket,
        departureDate: entry.departureDate,
        hydratedAtMs: 0,
      })
    } else if (input.includeStale) {
      const hydratedMs = Date.parse(entryHydratedAtIso)
      const effectiveTtlMs =
        daysOut <= 30
          ? Math.min(refreshTtlMs, NEAR_TERM_SAER_TTL_MS)
          : refreshTtlMs
      if (!Number.isFinite(hydratedMs) || nowMs - hydratedMs > effectiveTtlMs) {
        candidates.push({
          flightId,
          bucket: "stale_refresh",
          departureDate: entry.departureDate,
          hydratedAtMs: Number.isFinite(hydratedMs) ? hydratedMs : 0,
        })
      }
    }
  }

  candidates.sort((a, b) => {
    const rankDiff = BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket]
    if (rankDiff !== 0) return rankDiff
    if (a.bucket === "stale_refresh") {
      const ageDiff = a.hydratedAtMs - b.hydratedAtMs
      if (ageDiff !== 0) return ageDiff
    }
    const dateDiff = a.departureDate.localeCompare(b.departureDate)
    if (dateDiff !== 0) return dateDiff
    return a.flightId.localeCompare(b.flightId)
  })

  return {
    selectedFlightIds: candidates.slice(0, maxPerCycle).map((c) => c.flightId),
    remainingUnhydratedCount,
  }
}

export interface UpskySecondaryPlan {
  selectedCategories: UpskyTicketRotationCategory[]
  nextCategoryIndex: number
  shouldFetchHotelRates: boolean
}

export function planUpskySecondaryWork(input: {
  cursor: UpskyCursorStateInput
  nowMs?: number
  tabsPerCycle: number
  hotelRatesTtlHours: number
}): UpskySecondaryPlan {
  const nowMs = input.nowMs ?? Date.now()
  const totalTabs = UPSKY_TICKET_ROTATION_CATEGORIES.length
  const count = Math.max(1, Math.min(2, Math.round(input.tabsPerCycle)))
  const rawIndex = input.cursor.nextCategoryIndex ?? 0
  const start = ((rawIndex % totalTabs) + totalTabs) % totalTabs

  const selectedCategories: UpskyTicketRotationCategory[] = []
  for (let i = 0; i < count; i += 1) {
    const cat = UPSKY_TICKET_ROTATION_CATEGORIES[(start + i) % totalTabs]
    if (cat) selectedCategories.push(cat)
  }

  const nextCategoryIndex = (start + count) % totalTabs
  const ttlMs = Math.max(1, input.hotelRatesTtlHours) * 3_600_000
  const lastRatesMs = input.cursor.lastHotelRatesAtIso
    ? Date.parse(input.cursor.lastHotelRatesAtIso)
    : NaN
  const shouldFetchHotelRates =
    !Number.isFinite(lastRatesMs) || nowMs - lastRatesMs >= ttlMs

  return {
    selectedCategories,
    nextCategoryIndex,
    shouldFetchHotelRates,
  }
}

export interface TfcSecondaryPlan {
  shouldFetchCalculatorCatalog: boolean
}

export function planTfcSecondaryWork(input: {
  cursor: TfcCursorState
  nowMs?: number
  catalogTtlHours: number
}): TfcSecondaryPlan {
  const nowMs = input.nowMs ?? Date.now()
  const ttlMs = Math.max(1, input.catalogTtlHours) * 3_600_000
  const lastMs = input.cursor.lastCalculatorCatalogAtIso
    ? Date.parse(input.cursor.lastCalculatorCatalogAtIso)
    : NaN
  const shouldFetchCalculatorCatalog =
    !Number.isFinite(lastMs) || nowMs - lastMs >= ttlMs

  return { shouldFetchCalculatorCatalog }
}

export interface SaerSecondaryPlan {
  shouldFetchLandPackages: boolean
  shouldFetchHotelStays: boolean
  shouldFetchDiscountCanary: boolean
}

export function planSaerSecondaryWork(input: {
  cursor: SaerCursorState
  nowMs?: number
  landPackagesTtlHours?: number
  hotelStaysTtlHours?: number
  discountCanaryTtlHours?: number
}): SaerSecondaryPlan {
  const nowMs = input.nowMs ?? Date.now()
  const isDue = (lastIso: string | null | undefined, ttlHours: number): boolean => {
    const ttlMs = Math.max(1, ttlHours) * 3_600_000
    const lastMs = lastIso ? Date.parse(lastIso) : NaN
    return !Number.isFinite(lastMs) || nowMs - lastMs >= ttlMs
  }
  return {
    shouldFetchLandPackages: isDue(
      input.cursor.lastLandPackagesAtIso,
      input.landPackagesTtlHours ?? SAER_SECONDARY_TTL_HOURS
    ),
    shouldFetchHotelStays: isDue(
      input.cursor.lastHotelStaysAtIso,
      input.hotelStaysTtlHours ?? SAER_SECONDARY_TTL_HOURS
    ),
    shouldFetchDiscountCanary: isDue(
      input.cursor.lastDiscountCanaryAtIso,
      input.discountCanaryTtlHours ?? SAER_SECONDARY_TTL_HOURS
    ),
  }
}

export interface KptSecondaryPlan {
  shouldFetchCatalogRates: boolean
  shouldRunCanaryProbe: boolean
}

export function planKptSecondaryWork(input: {
  cursor: KptCursorState
  nowMs?: number
  catalogTtlHours?: number
  canaryTtlHours?: number
}): KptSecondaryPlan {
  const nowMs = input.nowMs ?? Date.now()
  const isDue = (lastIso: string | null | undefined, ttlHours: number): boolean => {
    const ttlMs = Math.max(1, ttlHours) * 3_600_000
    const lastMs = lastIso ? Date.parse(lastIso) : NaN
    return !Number.isFinite(lastMs) || nowMs - lastMs >= ttlMs
  }
  return {
    shouldFetchCatalogRates: isDue(
      input.cursor.lastCatalogAtIso,
      input.catalogTtlHours ?? KPT_CATALOG_TTL_HOURS
    ),
    shouldRunCanaryProbe: isDue(
      input.cursor.lastCanaryProbeAtIso,
      input.canaryTtlHours ?? KPT_CATALOG_TTL_HOURS
    ),
  }
}

function lowestPositiveJinnahNetPrice(
  net: AlRamlahVendorSyncPackageV2["trueNetPkr"]
): number {
  const candidates = [
    net.sharing,
    net.quad,
    net.quint,
    net.triple,
    net.double,
  ].filter(
    (n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0
  )
  return candidates.length > 0
    ? Math.min(...candidates)
    : Number.MAX_SAFE_INTEGER
}

function compareJinnahHotelOptions(
  a: AlRamlahVendorSyncHotelOptionV2,
  b: AlRamlahVendorSyncHotelOptionV2
): number {
  const priceDiff =
    lowestPositiveJinnahNetPrice(a.trueNetPkr) -
    lowestPositiveJinnahNetPrice(b.trueNetPkr)
  if (priceDiff !== 0) return priceDiff

  const tierOrder = ["sharing", "quad", "quint", "triple", "double"] as const
  for (const tier of tierOrder) {
    const av = a.trueNetPkr[tier]
    const bv = b.trueNetPkr[tier]
    const aPos = typeof av === "number" && Number.isFinite(av) && av > 0 ? av : Number.MAX_SAFE_INTEGER
    const bPos = typeof bv === "number" && Number.isFinite(bv) && bv > 0 ? bv : Number.MAX_SAFE_INTEGER
    if (aPos !== bPos) return aPos - bPos
  }

  return a.optionRef.localeCompare(b.optionRef)
}

function toSyntheticJinnahHotelOption(
  pkg: AlRamlahVendorSyncPackageV2
): AlRamlahVendorSyncHotelOptionV2 {
  return {
    optionRef: pkg.vendorExternalRef,
    title: pkg.title,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    makkahHotel: pkg.makkahHotel,
    madinahHotel: pkg.madinahHotel,
    trueNetPkr: pkg.trueNetPkr,
  }
}

export interface MergeJinnahFlightOptions {
  mode?: "phase1_groups" | "phase2_packages"
  phase1SeatsAuthoritative?: boolean
}

export function mergeJinnahFlightPackages(
  existingPkg: AlRamlahVendorSyncPackageV2,
  incomingPkg: AlRamlahVendorSyncPackageV2,
  options?: MergeJinnahFlightOptions
): AlRamlahVendorSyncPackageV2 {
  const mode = options?.mode ?? "phase2_packages"
  const preserveExistingSeats =
    mode === "phase2_packages" && options?.phase1SeatsAuthoritative === true
  const resolvedSeats = preserveExistingSeats
    ? existingPkg.seatsAvailable
    : incomingPkg.seatsAvailable

  const existingHasOpts = Boolean(
    existingPkg.hotelOptions && existingPkg.hotelOptions.length > 0
  )
  const incomingHasOpts = Boolean(
    incomingPkg.hotelOptions && incomingPkg.hotelOptions.length > 0
  )

  if (!existingHasOpts && !incomingHasOpts) {
    return {
      ...existingPkg,
      ...incomingPkg,
      seatsAvailable: resolvedSeats,
    }
  }

  const existingOpts = existingHasOpts
    ? existingPkg.hotelOptions!
    : existingPkg.vendorExternalRef !== existingPkg.flightGroupKey
      ? [toSyntheticJinnahHotelOption(existingPkg)]
      : []
  const incomingOpts = incomingHasOpts
    ? incomingPkg.hotelOptions!
    : incomingPkg.vendorExternalRef !== incomingPkg.flightGroupKey
      ? [toSyntheticJinnahHotelOption(incomingPkg)]
      : []

  const optionMap = new Map<string, AlRamlahVendorSyncHotelOptionV2>()
  if (mode === "phase2_packages") {
    for (const opt of existingOpts) {
      optionMap.set(opt.optionRef, opt)
    }
  }
  for (const opt of incomingOpts) {
    optionMap.set(opt.optionRef, opt)
  }

  const mergedOptions = Array.from(optionMap.values()).sort(
    compareJinnahHotelOptions
  )

  const lead = mergedOptions[0]
  if (!lead) {
    return {
      ...existingPkg,
      ...incomingPkg,
      seatsAvailable: resolvedSeats,
    }
  }

  return {
    ...existingPkg,
    ...incomingPkg,
    seatsAvailable: resolvedSeats,
    makkahNights: lead.makkahNights,
    madinahNights: lead.madinahNights,
    makkahHotel: lead.makkahHotel,
    madinahHotel: lead.madinahHotel,
    trueNetPkr: lead.trueNetPkr,
    hotelOptions: mergedOptions,
  }
}

export function pruneExpiredJinnahCache(
  cache: JinnahPackagesCache,
  todayPkt: string
): { nextCache: JinnahPackagesCache; prunedKeys: string[] } {
  const nextCache: JinnahPackagesCache = {}
  const prunedKeys: string[] = []
  for (const [key, entry] of Object.entries(cache)) {
    const depDate =
      entry.departureDate || entry.pkg.outboundFlight?.departureDate || ""
    if (!depDate || depDate < todayPkt) {
      prunedKeys.push(key)
      continue
    }
    nextCache[key] = entry
  }
  return { nextCache, prunedKeys }
}

function extractOptionRefsFromPackage(
  pkg: AlRamlahVendorSyncPackageV2,
  groupKey: string
): string[] {
  if (pkg.hotelOptions && pkg.hotelOptions.length > 0) {
    return pkg.hotelOptions.map((o) => o.optionRef).filter(Boolean)
  }
  if (pkg.vendorExternalRef && pkg.vendorExternalRef !== groupKey) {
    return [pkg.vendorExternalRef]
  }
  return []
}

export function mergeJinnahPackagesIntoCache(input: {
  cache: JinnahPackagesCache
  incomingPackages: readonly AlRamlahVendorSyncPackageV2[]
  todayPkt: string
  nowIso: string
  mode?: "phase1_groups" | "phase2_packages"
  phase1GroupKeys?: ReadonlySet<string>
  seenOptionRefsByGroup?: Readonly<Record<string, readonly string[]>>
  preserveExistingOptionsOnMidSweep?: boolean
}): {
  nextCache: JinnahPackagesCache
  prunedKeys: string[]
  seenOptionRefsByGroup: Record<string, string[]>
} {
  const mode = input.mode ?? "phase2_packages"
  const { nextCache, prunedKeys } = pruneExpiredJinnahCache(
    input.cache,
    input.todayPkt
  )

  const seenOptionRefsByGroup: Record<string, string[]> = {}
  if (input.seenOptionRefsByGroup) {
    for (const [gKey, refs] of Object.entries(input.seenOptionRefsByGroup)) {
      seenOptionRefsByGroup[gKey] = Array.from(new Set(refs.filter(Boolean)))
    }
  }

  if (mode === "phase1_groups" && !input.preserveExistingOptionsOnMidSweep) {
    const incomingGroupSet = new Set(
      input.incomingPackages
        .map((p) => p.flightGroupKey.trim() || p.vendorExternalRef.trim())
        .filter(Boolean)
    )
    for (const [gKey, entry] of Object.entries(nextCache)) {
      if (!incomingGroupSet.has(gKey) && entry.phase1SeatsAuthoritative) {
        nextCache[gKey] = {
          ...entry,
          phase1SeatsAuthoritative: false,
        }
      }
    }
  }

  for (const pkg of input.incomingPackages) {
    const depDate = pkg.outboundFlight?.departureDate
    if (depDate && depDate < input.todayPkt) {
      continue
    }
    const groupKey = pkg.flightGroupKey.trim() || pkg.vendorExternalRef.trim()
    if (!groupKey) continue

    const existing = nextCache[groupKey]
    const isPhase1Flight =
      mode === "phase1_groups" ||
      Boolean(existing?.phase1SeatsAuthoritative) ||
      Boolean(input.phase1GroupKeys?.has(groupKey))

    const mergeMode: "phase1_groups" | "phase2_packages" =
      mode === "phase1_groups" && !input.preserveExistingOptionsOnMidSweep
        ? "phase1_groups"
        : "phase2_packages"

    const mergedPkg = existing
      ? mergeJinnahFlightPackages(existing.pkg, pkg, {
          mode: mergeMode,
          phase1SeatsAuthoritative:
            mode === "phase1_groups" ? false : isPhase1Flight,
        })
      : mergeJinnahFlightPackages(pkg, pkg, {
          mode: mergeMode,
          phase1SeatsAuthoritative: false,
        })
    const resolvedDepDate =
      mergedPkg.outboundFlight?.departureDate ?? "9999-12-31"

    nextCache[groupKey] = {
      flightGroupKey: groupKey,
      departureDate: resolvedDepDate,
      updatedAtIso: input.nowIso,
      phase1SeatsAuthoritative:
        mode === "phase1_groups"
          ? true
          : Boolean(existing?.phase1SeatsAuthoritative),
      pkg: mergedPkg,
    }

    if (mode === "phase2_packages") {
      const incomingRefs = extractOptionRefsFromPackage(pkg, groupKey)
      if (incomingRefs.length > 0) {
        const mergedSet = new Set([
          ...(seenOptionRefsByGroup[groupKey] ?? []),
          ...incomingRefs,
        ])
        seenOptionRefsByGroup[groupKey] = Array.from(mergedSet)
      }
    }
  }

  return { nextCache, prunedKeys, seenOptionRefsByGroup }
}

export function pruneJinnahCacheAfterFullSweep(
  cache: JinnahPackagesCache,
  seenOptionRefsByGroup: Readonly<Record<string, readonly string[]>>,
  activePhase1GroupKeys: ReadonlySet<string>,
  preserveGroupKeys?: ReadonlySet<string>,
  phase1OptionRefsByGroup?: Readonly<Record<string, readonly string[]>>
): {
  nextCache: JinnahPackagesCache
  prunedGroupKeys: string[]
  prunedOptionRefs: string[]
} {
  const nextCache: JinnahPackagesCache = {}
  const prunedGroupKeys: string[] = []
  const prunedOptionRefs: string[] = []

  for (const [groupKey, entry] of Object.entries(cache)) {
    const inPhase1 = activePhase1GroupKeys.has(groupKey)
    const isPreserved = Boolean(preserveGroupKeys?.has(groupKey))
    const seenList = seenOptionRefsByGroup[groupKey] ?? []
    const p1OptList = phase1OptionRefsByGroup?.[groupKey] ?? []
    const seenSet = new Set([...seenList, ...p1OptList].filter(Boolean))

    if (!inPhase1 && seenSet.size === 0 && !isPreserved) {
      prunedGroupKeys.push(groupKey)
      continue
    }

    const existingOpts = entry.pkg.hotelOptions
    if (seenList.length > 0 && existingOpts && existingOpts.length > 0) {
      const survivingOpts = existingOpts
        .filter((opt) => {
          const keep = seenSet.has(opt.optionRef)
          if (!keep) {
            prunedOptionRefs.push(opt.optionRef)
          }
          return keep
        })
        .sort(compareJinnahHotelOptions)

      if (survivingOpts.length === 0) {
        if (!inPhase1 && !isPreserved) {
          prunedGroupKeys.push(groupKey)
        } else {
          nextCache[groupKey] = entry
        }
        continue
      }

      const lead = survivingOpts[0]!
      nextCache[groupKey] = {
        ...entry,
        pkg: {
          ...entry.pkg,
          makkahNights: lead.makkahNights,
          madinahNights: lead.madinahNights,
          makkahHotel: lead.makkahHotel,
          madinahHotel: lead.madinahHotel,
          trueNetPkr: lead.trueNetPkr,
          hotelOptions: survivingOpts,
        },
      }
    } else {
      nextCache[groupKey] = entry
    }
  }

  return { nextCache, prunedGroupKeys, prunedOptionRefs }
}
