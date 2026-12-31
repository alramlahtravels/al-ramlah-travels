import crypto from "node:crypto"
import type { Database } from "@/db"
import type {
  FlightSegmentJson,
  FlightSegmentsJson,
  GdsBaggageJson,
  GdsFareRulesJson,
} from "@/db/schema/jsonb-parsers"
import type {
  CabinClass,
  RateLimitCooldownStatus,
  RateLimitOwner,
} from "@/db/schema/shared-enums"
import {
  getCanonicalVendorNameScrubRegex,
  normalizeCanonicalFlightCodeToken,
} from "@/lib/domain/vendor-registry"
import {
  acquireVendorSlot,
  computeCooldownUntil,
  evaluateSlotAcquisition,
  pruneRollingHourTimestamps,
  releaseVendorSlot,
} from "@/lib/v2-engine/d17-rate-guard"
import { computeLiveGdsOfferPricing } from "@/lib/v2-engine/pricing-commission"
import type { D17SlotDecision, D17StateSnapshot } from "@/lib/v2-engine/types"
import { V2_VENDOR_POLICIES } from "@/lib/v2-engine/vendor-policy"
import { callMcpRpc, DEFAULT_MCP_RPC_TIMEOUT_MS } from "./mcp-client"
import type {
  LiveGdsAlternativeOffer,
  LiveGdsCalendarInput,
  LiveGdsCalendarResponse,
  LiveGdsEngineAdapter,
  LiveGdsEngineStatus,
  LiveGdsFareRulePenalty,
  LiveGdsFareRulesInput,
  LiveGdsFareRulesLookup,
  LiveGdsFareRulesResponse,
  LiveGdsLegInput,
  LiveGdsOffer,
  LiveGdsSearchQuery,
  LiveGdsSearchResponse,
  LiveGdsSlotGate,
  LiveGdsTripType,
  McpDaemonAdapter,
  McpRpcResult,
  NormalizedLiveGdsQuery,
  RedactedLiveGdsSearchResponse,
  StaffRedactedLiveGdsEngineStatus,
  StaffRedactedLiveGdsOffer,
  StoredLiveGdsOfferSnapshot,
} from "./types"

export const LIVE_GDS_SEARCH_CACHE_TTL_MS = 90_000
export const LIVE_GDS_SEARCH_CACHE_MAX = 100
export const LIVE_GDS_OFFER_SNAPSHOT_TTL_MS = 35 * 60 * 1_000
export const LIVE_GDS_OFFER_SNAPSHOT_MAX = 500
export const LIVE_GDS_DEFAULT_TIMEOUT_MS = DEFAULT_MCP_RPC_TIMEOUT_MS

const DEFAULT_TRIAD_ENGINES: readonly LiveGdsEngineAdapter[] = Object.freeze([
  "travelsnetwork_gds",
  "alsaboor_mcp",
  "tfc_mcp",
])

const ENGINE_DISPLAY_LABELS: Readonly<Record<LiveGdsEngineAdapter, string>> =
  Object.freeze({
    travelsnetwork_gds: "TravelsNetwork.pk",
    alsaboor_mcp: "Al-Saboor",
    tfc_mcp: "TFC IATI",
    kpt_mcp: "KPT",
  })

const V2_EXTRA_SCRUB_RE =
  /\b(?:al[\s-]*haider(?:travel\.pk)?|al[\s-]*saboor(?:portal\.com)?|mct(?:\s+travels?|\.com)?|amaar[\s-]*shoaib(?:toursportal\.com)?|travels?network[\s_-]*gds|(?:upsky|saer|tfc|tfctours|jinnah|rahimia|kpt|kpttravels|skypass|travelnetwork|alhaider|alsaboor|mct|amaarshoaib)_mcp)\b/gi

export function scrubVendorNamesForStaff(text: string): string {
  const canonicalRe = getCanonicalVendorNameScrubRegex()
  return text
    .replace(canonicalRe, "Supplier")
    .replace(V2_EXTRA_SCRUB_RE, "Supplier")
    .replace(/\s+/g, " ")
    .trim()
}

// ==========================================
// BOUNDED LRU CACHES & OFFER REGISTRY
// ==========================================

interface CachedSearchEntry {
  readonly response: LiveGdsSearchResponse
  readonly expiresAtMs: number
}

const searchCache = new Map<string, CachedSearchEntry>()
const offerSnapshotRegistry = new Map<string, StoredLiveGdsOfferSnapshot>()
const inMemorySlotStates = new Map<McpDaemonAdapter, D17StateSnapshot>()

function lruGet<K, V>(map: Map<K, V>, key: K): V | undefined {
  const value = map.get(key)
  if (value === undefined) return undefined
  map.delete(key)
  map.set(key, value)
  return value
}

function lruSet<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key)
  } else {
    while (map.size >= maxSize) {
      const oldestKey = map.keys().next().value
      if (oldestKey === undefined) break
      map.delete(oldestKey)
    }
  }
  map.set(key, value)
}

export function clearLiveGdsCaches(): void {
  searchCache.clear()
  offerSnapshotRegistry.clear()
  inMemorySlotStates.clear()
}

export function resetInMemoryGdsSlotState(): void {
  inMemorySlotStates.clear()
}

export function getLiveGdsSearchCacheSize(): number {
  return searchCache.size
}

export function getStoredLiveGdsOffer(
  offerToken: string,
  nowMs: number = Date.now()
): StoredLiveGdsOfferSnapshot | null {
  const token = offerToken.trim()
  if (!token) return null
  const entry = lruGet(offerSnapshotRegistry, token)
  if (!entry) return null
  if (entry.expiresAtMs <= nowMs) {
    offerSnapshotRegistry.delete(token)
    return null
  }
  return entry
}

function recordOfferSnapshot(
  offer: LiveGdsOffer,
  nowMs: number
): StoredLiveGdsOfferSnapshot {
  const snapshot: StoredLiveGdsOfferSnapshot = {
    offer,
    storedAtMs: nowMs,
    expiresAtMs: nowMs + LIVE_GDS_OFFER_SNAPSHOT_TTL_MS,
    isRoundTrip: offer.tripType === "round_trip",
    isMultiCity: offer.tripType === "multi_city",
  }
  lruSet(
    offerSnapshotRegistry,
    offer.offerToken,
    snapshot,
    LIVE_GDS_OFFER_SNAPSHOT_MAX
  )
  return snapshot
}

// ==========================================
// `D-17` DEFAULT PRIORITY LOCK GATE
// ==========================================

function emptyD17State(): D17StateSnapshot {
  return {
    rollingHourTimestamps: [],
    dailyCallCount: 0,
    dailyBucketPktDate: null,
    lastCallAtMs: null,
    cooldownUntilMs: null,
    cooldownStatus: null,
    cooldownReason: null,
    inFlightOwner: null,
    inFlightLeaseUntilMs: null,
    activeGdsLockUntilMs: null,
  }
}

export interface DefaultGdsSlotGateOptions {
  readonly supplierIdsByAdapter?: Partial<Record<McpDaemonAdapter, string>>
  readonly database?: Database
}

/**
 * Default `D-17` slot gate (`admin_gds` / `admin_verify`):
 * - Uses transactional DB `acquireVendorSlot`/`releaseVendorSlot` when a `supplierId`
 *   exists for the adapter.
 * - Falls back to in-memory `evaluateSlotAcquisition` + `computeCooldownUntil` so
 *   rate caps, leases, and `>= 60m` cooldowns ALWAYS enforce even without DB seeds.
 */
export function createDefaultLiveGdsSlotGate(
  options?: DefaultGdsSlotGateOptions
): LiveGdsSlotGate {
  const supplierIds = options?.supplierIdsByAdapter

  return {
    async acquire(
      adapter: McpDaemonAdapter,
      callerKind: RateLimitOwner,
      nowMs: number
    ): Promise<D17SlotDecision> {
      const supplierId = supplierIds?.[adapter]
      if (supplierId) {
        return acquireVendorSlot({
          supplierId,
          adapter,
          callerKind,
          nowMs,
          database: options?.database,
        })
      }

      const policy = V2_VENDOR_POLICIES[adapter].d17
      const current = inMemorySlotStates.get(adapter) ?? emptyD17State()
      const decision = evaluateSlotAcquisition(
        current,
        policy,
        callerKind,
        nowMs
      )
      if (!decision.allowed) return decision

      const pruned = pruneRollingHourTimestamps(
        current.rollingHourTimestamps,
        nowMs,
        policy.rollingWindowMs
      )
      inMemorySlotStates.set(adapter, {
        ...current,
        rollingHourTimestamps: pruned,
        inFlightOwner: callerKind,
        inFlightLeaseUntilMs: decision.leaseUntilMs,
        activeGdsLockUntilMs: decision.activeGdsLockUntilMs,
      })
      return decision
    },

    async releaseOk(adapter: McpDaemonAdapter, nowMs: number): Promise<void> {
      const supplierId = supplierIds?.[adapter]
      if (supplierId) {
        await releaseVendorSlot({
          supplierId,
          adapter,
          outcome: "ok",
          nowMs,
          database: options?.database,
        })
        return
      }

      const policy = V2_VENDOR_POLICIES[adapter].d17
      const current = inMemorySlotStates.get(adapter) ?? emptyD17State()
      const pruned = pruneRollingHourTimestamps(
        current.rollingHourTimestamps,
        nowMs,
        policy.rollingWindowMs
      )
      inMemorySlotStates.set(adapter, {
        ...current,
        rollingHourTimestamps: [...pruned, nowMs],
        lastCallAtMs: nowMs,
        inFlightOwner: null,
        inFlightLeaseUntilMs: null,
      })
    },

    async releaseError(
      adapter: McpDaemonAdapter,
      status: RateLimitCooldownStatus,
      info: {
        readonly retryAfterSeconds?: number | null
        readonly reason?: string | null
        readonly nowMs: number
      }
    ): Promise<void> {
      const supplierId = supplierIds?.[adapter]
      if (supplierId) {
        await releaseVendorSlot({
          supplierId,
          adapter,
          outcome: "error",
          status,
          retryAfterSeconds: info.retryAfterSeconds ?? null,
          reason: info.reason ?? null,
          nowMs: info.nowMs,
          database: options?.database,
        })
        return
      }

      const policy = V2_VENDOR_POLICIES[adapter].d17
      const current = inMemorySlotStates.get(adapter) ?? emptyD17State()
      const cooldown = computeCooldownUntil(info.nowMs, status, {
        adapter,
        retryAfterSeconds: info.retryAfterSeconds ?? null,
        defaultCooldownMs: policy.defaultCooldownMs,
        saerReloadCooldownMs: policy.saerReloadCooldownMs,
      })
      inMemorySlotStates.set(adapter, {
        ...current,
        lastCallAtMs: info.nowMs,
        cooldownUntilMs: cooldown.cooldownUntilMs,
        cooldownStatus: status,
        cooldownReason: info.reason?.trim() || cooldown.reason,
        inFlightOwner: null,
        inFlightLeaseUntilMs: null,
      })
    },

    async releaseLease(adapter: McpDaemonAdapter): Promise<void> {
      if (supplierIds?.[adapter]) return
      const current = inMemorySlotStates.get(adapter)
      if (!current) return
      inMemorySlotStates.set(adapter, {
        ...current,
        inFlightOwner: null,
        inFlightLeaseUntilMs: null,
      })
    },
  }
}

// ==========================================
// QUERY NORMALIZATION & CACHE KEY
// ==========================================

function clampInt(
  value: number | undefined,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

function normIata(value: string | undefined): string {
  return (value ?? "").trim().toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3)
}

function normDate(value: string | undefined): string {
  const trimmed = (value ?? "").trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : trimmed.slice(0, 10)
}

export function normalizeLiveGdsQuery(
  query: LiveGdsSearchQuery
): NormalizedLiveGdsQuery {
  const tripType: LiveGdsTripType = query.tripType
  const inputLegs = (query.legs ?? [])
    .map((leg) => ({
      from: normIata(leg.from),
      to: normIata(leg.to),
      date: normDate(leg.date),
    }))
    .filter((leg) => leg.from.length === 3 && leg.to.length === 3 && leg.date)

  const origin = normIata(query.origin) || inputLegs[0]?.from || ""
  const destination =
    normIata(query.destination) ||
    (tripType === "multi_city"
      ? (inputLegs[inputLegs.length - 1]?.to ?? "")
      : (inputLegs[0]?.to ?? ""))
  const departureDate =
    normDate(query.departureDate) || inputLegs[0]?.date || ""
  const returnDate =
    tripType === "round_trip" && query.returnDate
      ? normDate(query.returnDate)
      : null

  let legs: LiveGdsLegInput[]
  if (tripType === "multi_city" && inputLegs.length > 0) {
    legs = inputLegs
  } else if (origin && destination && departureDate) {
    legs = [{ from: origin, to: destination, date: departureDate }]
    if (tripType === "round_trip" && returnDate) {
      legs.push({ from: destination, to: origin, date: returnDate })
    }
  } else {
    legs = inputLegs
  }

  const airline = query.airline?.trim()
    ? query.airline.trim().toUpperCase().slice(0, 8)
    : null
  const maxStops =
    typeof query.maxStops === "number" && Number.isFinite(query.maxStops)
      ? clampInt(query.maxStops, 0, 3, 0)
      : null

  return {
    tripType,
    origin,
    destination,
    departureDate,
    returnDate,
    legs,
    adults: clampInt(query.adults, 1, 9, 1),
    children: clampInt(query.children, 0, 8, 0),
    infants: clampInt(query.infants, 0, 4, 0),
    cabin: query.cabin,
    directOnly: Boolean(query.directOnly),
    maxStops,
    airline,
    limit: clampInt(query.limit, 1, 100, 50),
    includeKpt: Boolean(query.includeKpt),
    includeAltDates: Boolean(query.includeAltDates),
  }
}

export function buildLiveGdsCacheKey(query: NormalizedLiveGdsQuery): string {
  const legsKey = query.legs
    .map((leg) => `${leg.from}-${leg.to}@${leg.date}`)
    .join("|")
  return JSON.stringify([
    query.tripType,
    query.origin,
    query.destination,
    query.departureDate,
    query.returnDate ?? "",
    legsKey,
    query.adults,
    query.children,
    query.infants,
    query.cabin,
    query.directOnly ? 1 : 0,
    query.maxStops ?? "",
    query.airline ?? "",
    query.limit,
    query.includeKpt ? 1 : 0,
    query.includeAltDates ? 1 : 0,
  ])
}

// ==========================================
// SAFE PRIMITIVE & SEGMENT PARSERS
// ==========================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function asStr(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function asNum(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string") {
    const cleaned = value.replace(/,/g, "").trim()
    if (!cleaned) return null
    const parsed = Number.parseFloat(cleaned)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asInt(value: unknown): number | null {
  const num = asNum(value)
  return num === null ? null : Math.round(num)
}

function asBool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value
  if (value === 1 || value === "true") return true
  if (value === 0 || value === "false") return false
  return null
}

function asStrArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const s = asStr(item)
    if (s) out.push(s)
  }
  return out
}

function toCabinStandard(cabin: CabinClass): "Economy" | "Business" | "First" {
  if (cabin === "business") return "Business"
  if (cabin === "first") return "First"
  return "Economy"
}

function toCabinFirstClass(
  cabin: CabinClass
): "Economy" | "Business" | "First-Class" {
  if (cabin === "business") return "Business"
  if (cabin === "first") return "First-Class"
  return "Economy"
}

function safeDateIso(value: unknown, fallback: string): string {
  const raw = asStr(value)
  if (!raw) return fallback
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw)
  return match?.[1] ?? fallback
}

function safeTimeShort(value: unknown): string | null {
  const raw = asStr(value)
  if (!raw) return null
  const isoMatch = /T(\d{2}:\d{2})/.exec(raw)
  if (isoMatch?.[1]) return isoMatch[1]
  return raw.slice(0, 16)
}

function safeIata3(value: unknown, fallback: string): string {
  const raw = (asStr(value) ?? fallback).toUpperCase().replace(/[^A-Z]/g, "")
  if (raw.length === 3) return raw
  return fallback.length === 3 ? fallback : "XXX"
}

function safeCarrierIata(value: unknown): string | null {
  const raw = (asStr(value) ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
  return /^[A-Z0-9]{2,3}$/.test(raw) ? raw : null
}

function normalizeSegmentObject(
  raw: unknown,
  fallbackLeg: number,
  fallbackOrigin: string,
  fallbackDest: string,
  fallbackDate: string,
  fallbackCarrier: string | null
): FlightSegmentJson | null {
  if (!isRecord(raw)) return null
  const rawFlightNo =
    asStr(raw.flightNumber) ??
    asStr(raw.flight_number) ??
    asStr(raw.flightNo) ??
    asStr(raw.number)
  const carrierIata =
    safeCarrierIata(
      raw.carrierIata ?? raw.carrier ?? raw.airlineCode ?? raw.airline
    ) ?? fallbackCarrier
  const normalizedFlight =
    normalizeCanonicalFlightCodeToken(rawFlightNo, carrierIata) ||
    (carrierIata ? `${carrierIata}0` : "FL0")
  const originCode = safeIata3(
    raw.originCode ?? raw.origin ?? raw.from ?? raw.departureAirport,
    fallbackOrigin
  )
  const destinationCode = safeIata3(
    raw.destinationCode ?? raw.destination ?? raw.to ?? raw.arrivalAirport,
    fallbackDest
  )
  const departureDate = safeDateIso(
    raw.departureDate ?? raw.depDate ?? raw.departureTime ?? raw.depDateIso,
    fallbackDate
  )
  const arrivalDateRaw = asStr(raw.arrivalDate ?? raw.arrDate ?? raw.arrivalTime)
  const arrivalDateMatch = arrivalDateRaw
    ? /^(\d{4}-\d{2}-\d{2})/.exec(arrivalDateRaw)
    : null
  const arrivalDate = arrivalDateMatch?.[1] ?? null
  const legNum = Math.min(6, Math.max(1, fallbackLeg))

  return {
    leg: legNum,
    carrierIata,
    flightNumber: normalizedFlight.slice(0, 32),
    originCode,
    destinationCode,
    departureDate,
    departureTime: safeTimeShort(raw.departureTime ?? raw.depTime),
    arrivalDate,
    arrivalTime: safeTimeShort(raw.arrivalTime ?? raw.arrTime),
    arrivesNextDay:
      asBool(raw.arrivesNextDay) ??
      Boolean(arrivalDate && arrivalDate > departureDate),
    equipment: (asStr(raw.equipment ?? raw.aircraft) ?? null)?.slice(0, 64) ?? null,
  }
}

function extractLegsFromContainer(
  rawLegs: unknown,
  query: NormalizedLiveGdsQuery,
  defaultCarrier: string | null
): FlightSegmentsJson {
  const outbound: FlightSegmentJson[] = []
  const ret: FlightSegmentJson[] = []

  if (!Array.isArray(rawLegs) || rawLegs.length === 0) {
    return { outbound, return: ret }
  }

  // Handle nested leg groups (`legs: [{ segments: [...] }, { segments: [...] }]`)
  const first = rawLegs[0]
  if (isRecord(first) && Array.isArray(first.segments)) {
    rawLegs.forEach((legGroup, groupIdx) => {
      if (!isRecord(legGroup) || !Array.isArray(legGroup.segments)) return
      const target =
        query.tripType === "round_trip" && groupIdx >= 1 ? ret : outbound
      const fallbackDate =
        query.tripType === "round_trip" && groupIdx >= 1
          ? (query.returnDate ?? query.departureDate)
          : (query.legs[groupIdx]?.date ?? query.departureDate)
      const fallbackOrig =
        query.tripType === "round_trip" && groupIdx >= 1
          ? query.destination
          : (query.legs[groupIdx]?.from ?? query.origin)
      const fallbackDst =
        query.tripType === "round_trip" && groupIdx >= 1
          ? query.origin
          : (query.legs[groupIdx]?.to ?? query.destination)

      legGroup.segments.forEach((seg) => {
        const nextLeg = target.length + 1
        if (nextLeg > 6) return
        const parsed = normalizeSegmentObject(
          seg,
          nextLeg,
          fallbackOrig,
          fallbackDst,
          fallbackDate,
          defaultCarrier
        )
        if (parsed) target.push(parsed)
      })
    })
    return { outbound, return: ret }
  }

  // Flat segment array
  rawLegs.forEach((seg, idx) => {
    const nextLeg = idx + 1
    if (nextLeg > 6) return
    const fallbackOrig =
      idx === 0 ? query.origin : (query.legs[idx]?.from ?? query.origin)
    const fallbackDst =
      query.legs[idx]?.to ?? query.destination
    const parsed = normalizeSegmentObject(
      seg,
      nextLeg,
      fallbackOrig,
      fallbackDst,
      query.departureDate,
      defaultCarrier
    )
    if (parsed) outbound.push(parsed)
  })
  return { outbound, return: ret }
}

function normalizeBaggageJson(raw: unknown): GdsBaggageJson {
  if (typeof raw === "string") {
    const trimmed = raw.trim().slice(0, 240)
    return {
      outbound: trimmed ? trimmed.slice(0, 120) : null,
      return: null,
      handCarryKg: null,
      label: trimmed || null,
    }
  }
  if (!isRecord(raw)) {
    return { outbound: null, return: null, handCarryKg: null, label: null }
  }
  const outbound = asStr(raw.outbound)?.slice(0, 120) ?? null
  const ret = asStr(raw.return)?.slice(0, 120) ?? null
  const label =
    asStr(raw.label ?? raw.summary ?? raw.checked ?? raw.allowance)?.slice(
      0,
      240
    ) ??
    outbound ??
    null
  const handCarryKg = asInt(raw.handCarryKg ?? raw.cabinKg)
  return {
    outbound,
    return: ret,
    handCarryKg:
      handCarryKg !== null && handCarryKg >= 0 ? handCarryKg : null,
    label,
  }
}

function collectFlightNumbers(segments: FlightSegmentsJson): string[] {
  const numbers: string[] = []
  for (const seg of segments.outbound) {
    if (seg.flightNumber) numbers.push(seg.flightNumber)
  }
  for (const seg of segments.return) {
    if (seg.flightNumber) numbers.push(seg.flightNumber)
  }
  return numbers
}

function buildPhysicalDedupKey(
  cabinClass: CabinClass,
  segments: FlightSegmentsJson,
  fallbackOrigin: string,
  fallbackDest: string,
  fallbackDate: string,
  fallbackCarrier: string
): string {
  const outKey =
    segments.outbound.length > 0
      ? segments.outbound
          .map(
            (seg) =>
              `${normalizeCanonicalFlightCodeToken(seg.flightNumber, seg.carrierIata)}@${seg.departureDate}`
          )
          .join("+")
      : `${fallbackCarrier}:${fallbackOrigin}-${fallbackDest}@${fallbackDate}`
  const retKey =
    segments.return.length > 0
      ? segments.return
          .map(
            (seg) =>
              `${normalizeCanonicalFlightCodeToken(seg.flightNumber, seg.carrierIata)}@${seg.departureDate}`
          )
          .join("+")
      : ""
  return `${cabinClass}|OUT:${outKey}|RET:${retKey}`
}

function cooldownStatusFromResult(
  res: Extract<McpRpcResult, { ok: false }>
): RateLimitCooldownStatus {
  if (res.statusCode === 429) return "429"
  if (res.statusCode === 403) return "403"
  if (res.statusCode !== undefined && res.statusCode >= 500) return "5xx"
  if (/\b(?:totp|2fa)\b/i.test(res.message)) return "totp"
  if (/\b(?:quota)\b/i.test(res.message)) return "quota"
  return "challenge"
}

function buildOfferToken(): string {
  return `gds_${crypto.randomBytes(12).toString("base64url")}`
}

function makeBaseOffer(params: {
  readonly adapter: LiveGdsEngineAdapter
  readonly providerTag: string | null
  readonly source: "gds" | "ndc" | null
  readonly query: NormalizedLiveGdsQuery
  readonly airlineIata: string
  readonly airlineName: string
  readonly allCarriers: readonly string[]
  readonly totalStops: number
  readonly totalLayoverMins: number | null
  readonly totalDurationMins: number | null
  readonly segmentsJson: FlightSegmentsJson
  readonly baggageJson: GdsBaggageJson
  readonly brand: string | null
  readonly refundable: boolean | null
  readonly mealIncluded: boolean | null
  readonly holdTtlMinutes: number | null
  readonly grossFarePkr: number
  readonly commissionPercent: number
  readonly commissionDeductionPkr: number
  readonly netPayablePkr: number
  readonly suggestedRetailPkr: number
  readonly marginPkr: number
  readonly belowMinMargin: boolean
  readonly fareRulesLookup: LiveGdsFareRulesLookup | null
  readonly capturedAtIso: string
  readonly expiresAtIso: string
  readonly portalLabelMismatched?: boolean
}): LiveGdsOffer {
  const flightNumbers = collectFlightNumbers(params.segmentsJson)
  const dedupKey = buildPhysicalDedupKey(
    params.query.cabin,
    params.segmentsJson,
    params.query.origin,
    params.query.destination,
    params.query.departureDate,
    params.airlineIata
  )
  return {
    offerToken: buildOfferToken(),
    dedupKey,
    providerAdapter: params.adapter,
    providerLabel: ENGINE_DISPLAY_LABELS[params.adapter],
    providerTag: params.providerTag,
    source: params.source,
    tripType: params.query.tripType,
    cabinClass: params.query.cabin,
    originCode: params.query.origin,
    destinationCode: params.query.destination,
    departureDate: params.query.departureDate,
    returnDate: params.query.returnDate,
    airlineIata: params.airlineIata,
    airlineName: params.airlineName,
    allCarriers: params.allCarriers,
    flightNumbers,
    totalStops: Math.max(0, params.totalStops),
    totalLayoverMins: params.totalLayoverMins,
    totalDurationMins: params.totalDurationMins,
    segmentsJson: params.segmentsJson,
    baggageJson: params.baggageJson,
    brand: params.brand,
    refundable: params.refundable,
    mealIncluded: params.mealIncluded,
    holdTtlMinutes: params.holdTtlMinutes,
    currency: "PKR",
    grossFarePkr: params.grossFarePkr,
    commissionPercent: params.commissionPercent,
    commissionDeductionPkr: params.commissionDeductionPkr,
    netPayablePkr: params.netPayablePkr,
    suggestedRetailPkr: params.suggestedRetailPkr,
    marginPkr: params.marginPkr,
    belowMinMargin: params.belowMinMargin,
    cheapestEngineSavingsPkr: null,
    alternativeEngineOffers: [],
    fareRulesLookup: params.fareRulesLookup,
    fareRulesJson: null,
    capturedAtIso: params.capturedAtIso,
    expiresAtIso: params.expiresAtIso,
    ...(params.portalLabelMismatched !== undefined
      ? { portalLabelMismatched: params.portalLabelMismatched }
      : {}),
  }
}

// ==========================================
// PER-ENGINE RPC PAYLOAD TRANSLATORS & PARSERS
// ==========================================

export function buildTravelsNetworkSearchParams(
  query: NormalizedLiveGdsQuery
): Record<string, unknown> {
  return {
    tripType: query.tripType,
    origin: query.origin,
    destination: query.destination,
    departureDate: query.departureDate,
    ...(query.returnDate ? { returnDate: query.returnDate } : {}),
    legs: query.legs.map((leg) => ({
      from: leg.from,
      to: leg.to,
      date: leg.date,
    })),
    adults: query.adults,
    children: query.children,
    infants: query.infants,
    cabin: toCabinStandard(query.cabin),
    directOnly: query.directOnly,
    ...(query.maxStops !== null ? { maxStops: query.maxStops } : {}),
    ...(query.airline ? { airline: query.airline } : {}),
    limit: query.limit,
  }
}

export function buildAlSaboorSearchParams(
  query: NormalizedLiveGdsQuery
): Record<string, unknown> {
  const tripType = query.tripType === "one_way" ? "oneway" : query.tripType
  const legs =
    query.tripType === "multi_city"
      ? query.legs.map((leg) => ({
          origin: leg.from,
          destination: leg.to,
          depDateIso: leg.date,
        }))
      : [
          {
            origin: query.origin,
            destination: query.destination,
            depDateIso: query.departureDate,
          },
        ]
  return {
    tripType,
    cabin: toCabinFirstClass(query.cabin),
    legs,
    ...(query.tripType === "round_trip" && query.returnDate
      ? { retDateIso: query.returnDate }
      : {}),
    adult: query.adults,
    child: query.children,
    infant: query.infants,
    branded: true,
    includeAltDates: query.includeAltDates,
    directOnly: query.directOnly,
    ...(query.maxStops !== null ? { maxStops: query.maxStops } : {}),
    ...(query.airline ? { airline: query.airline } : {}),
    limit: query.limit,
  }
}

export function buildTfcSearchParams(
  query: NormalizedLiveGdsQuery
): Record<string, unknown> {
  return {
    tripType: query.tripType === "round_trip" ? "round_trip" : "one_way",
    origin: query.origin,
    destination: query.destination,
    departureDate: query.departureDate,
    ...(query.tripType === "round_trip" && query.returnDate
      ? { returnDate: query.returnDate }
      : {}),
    directOnly: query.directOnly,
    ...(query.maxStops !== null ? { maxStops: query.maxStops } : {}),
    ...(query.airline ? { airline: query.airline } : {}),
    adults: query.adults,
    children: query.children,
    infants: query.infants,
    cabin: toCabinStandard(query.cabin),
    limit: query.limit,
  }
}

export function buildKptSearchParams(
  query: NormalizedLiveGdsQuery
): Record<string, unknown> {
  return {
    tripType: query.tripType,
    origin: query.origin,
    destination: query.destination,
    departureDate: query.departureDate,
    ...(query.returnDate ? { returnDate: query.returnDate } : {}),
    legs: query.legs.map((leg) => ({
      from: leg.from,
      to: leg.to,
      date: leg.date,
    })),
    adults: query.adults,
    children: query.children,
    infants: query.infants,
    cabin: toCabinFirstClass(query.cabin),
    directOnly: query.directOnly,
    ...(query.maxStops !== null ? { maxStops: query.maxStops } : {}),
    ...(query.airline ? { airline: query.airline } : {}),
    limit: query.limit,
  }
}

function parseTravelsNetworkResponse(
  raw: unknown,
  query: NormalizedLiveGdsQuery,
  capturedAtIso: string,
  expiresAtIso: string
): LiveGdsOffer[] {
  const rec = isRecord(raw) ? raw : null
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(rec?.results)
      ? rec.results
      : Array.isArray(rec?.itineraries)
        ? rec.itineraries
        : []

  const offers: LiveGdsOffer[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    const carrier =
      safeCarrierIata(item.validatingCarrier ?? item.airlineCode ?? item.airline) ??
      "XX"
    const allCarriers = asStrArray(item.allCarriers).map((c) => c.toUpperCase())
    const segmentsJson = extractLegsFromContainer(item.legs, query, carrier)
    const rawBase = asNum(item.baseFarePkr)
    const rawTaxes = asNum(item.taxesAndFeesPkr) ?? 0
    const rawNet = asNum(item.netPkr)

    const hasComponentBreakdown = rawBase !== null && rawBase > 0
    const grossFromComponents = hasComponentBreakdown
      ? Math.round(rawBase + Math.max(0, rawTaxes))
      : null
    const alreadyNetted =
      hasComponentBreakdown && rawNet !== null && rawNet > 0
        ? Math.round(rawNet) < (grossFromComponents ?? 0)
        : !hasComponentBreakdown

    const pricingInput = hasComponentBreakdown
      ? {
          adapter: "travelsnetwork_gds" as const,
          carrierCode: carrier,
          baseFarePkr: rawBase,
          taxesAndFeesPkr: Math.max(0, rawTaxes),
          alreadyNetted,
        }
      : {
          adapter: "travelsnetwork_gds" as const,
          carrierCode: carrier,
          baseFarePkr: Math.max(0, rawNet ?? 0),
          taxesAndFeesPkr: 0,
          alreadyNetted: true,
        }

    const priced = computeLiveGdsOfferPricing(pricingInput)
    const netPayablePkr =
      alreadyNetted && rawNet !== null && rawNet > 0
        ? Math.round(rawNet)
        : priced.netPayablePkr
    const grossFarePkr =
      grossFromComponents !== null ? grossFromComponents : priced.grossFarePkr
    const commissionDeductionPkr =
      alreadyNetted && grossFromComponents !== null && rawNet !== null
        ? Math.max(0, grossFromComponents - Math.round(rawNet))
        : priced.commissionPkr
    const commissionPercent =
      asNum(item.commissionPercent) ?? priced.commissionPercent
    const policy = V2_VENDOR_POLICIES.travelsnetwork_gds
    const markupValue = policy.defaultTicketMarkupValue
    const suggestedRetailPkr = Math.max(0, netPayablePkr + markupValue)
    const marginPkr = suggestedRetailPkr - netPayablePkr

    const providerTag = asStr(item.providerTag)
    const source: "gds" | "ndc" | null =
      providerTag && /\bndc\b/i.test(providerTag)
        ? "ndc"
        : providerTag
          ? "gds"
          : null

    offers.push(
      makeBaseOffer({
        adapter: "travelsnetwork_gds",
        providerTag,
        source,
        query,
        airlineIata: carrier,
        airlineName: asStr(item.airlineName ?? item.validatingCarrierName) ?? carrier,
        allCarriers: allCarriers.length > 0 ? allCarriers : [carrier],
        totalStops: asInt(item.totalStops) ?? 0,
        totalLayoverMins: asInt(item.totalLayoverMins),
        totalDurationMins: asInt(item.totalDurationMins),
        segmentsJson,
        baggageJson: normalizeBaggageJson(item.baggage),
        brand: asStr(item.brand),
        refundable: asBool(item.refundable),
        mealIncluded: asBool(item.mealIncluded),
        holdTtlMinutes: asInt(item.holdTtlMinutes) ?? 10,
        grossFarePkr,
        commissionPercent,
        commissionDeductionPkr,
        netPayablePkr,
        suggestedRetailPkr,
        marginPkr,
        belowMinMargin: priced.belowMinMargin,
        fareRulesLookup: null,
        capturedAtIso,
        expiresAtIso,
      })
    )
  }
  return offers
}

function parseAlSaboorResponse(
  raw: unknown,
  query: NormalizedLiveGdsQuery,
  capturedAtIso: string,
  expiresAtIso: string
): {
  offers: LiveGdsOffer[]
  altDates7d?: Readonly<Record<string, number>>
  refundabilityNote?: string | null
} {
  const rec = isRecord(raw) ? raw : null
  const list = Array.isArray(rec?.itineraries)
    ? rec.itineraries
    : Array.isArray(rec?.results)
      ? rec.results
      : Array.isArray(raw)
        ? raw
        : []
  const topCountId = asInt(rec?.countId)

  const offers: LiveGdsOffer[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    const carrier = safeCarrierIata(item.airlineCode ?? item.airline) ?? "XX"
    const segmentsJson = extractLegsFromContainer(item.legs, query, carrier)
    const pricePkr = Math.max(0, Math.round(asNum(item.pricePkr ?? item.netPkr) ?? 0))
    const priced = computeLiveGdsOfferPricing({
      adapter: "alsaboor_mcp",
      carrierCode: carrier,
      baseFarePkr: pricePkr,
      taxesAndFeesPkr: 0,
      alreadyNetted: true,
    })

    const countId = asInt(item.countId) ?? topCountId
    const bin = asInt(item.bin)
    const itIdx = asInt(item.itIdx)
    const fareId = asInt(item.fareId)
    const fareRulesLookup: LiveGdsFareRulesLookup | null =
      countId !== null &&
      countId > 0 &&
      bin !== null &&
      bin >= 0 &&
      itIdx !== null &&
      itIdx >= 0 &&
      fareId !== null &&
      fareId >= 0
        ? { countId, bin, itIdx, fareId }
        : null

    const rawSource = asStr(item.source)?.toLowerCase()
    const source: "gds" | "ndc" | null =
      rawSource === "ndc" ? "ndc" : rawSource === "gds" ? "gds" : null

    const brandedFares = Array.isArray(item.brandedFares)
      ? item.brandedFares
      : []
    const firstBrand =
      brandedFares.length > 0 && isRecord(brandedFares[0])
        ? asStr(brandedFares[0].name ?? brandedFares[0].brand)
        : asStr(item.brand)

    offers.push(
      makeBaseOffer({
        adapter: "alsaboor_mcp",
        providerTag: source === "ndc" ? "Sabre NDC" : source === "gds" ? "Sabre GDS" : null,
        source,
        query,
        airlineIata: carrier,
        airlineName: asStr(item.airlineName) ?? carrier,
        allCarriers:
          asStrArray(item.allCarriers).length > 0
            ? asStrArray(item.allCarriers).map((c) => c.toUpperCase())
            : [carrier],
        totalStops: asInt(item.stops ?? item.totalStops) ?? 0,
        totalLayoverMins: asInt(item.totalLayoverMins),
        totalDurationMins: asInt(item.durationMins ?? item.duration),
        segmentsJson,
        baggageJson: normalizeBaggageJson(item.baggage),
        brand: firstBrand,
        refundable: asBool(item.refundable ?? item.refundableCard),
        mealIncluded: asBool(item.mealIncluded),
        holdTtlMinutes: asInt(item.holdTtlMinutes),
        grossFarePkr: priced.grossFarePkr,
        commissionPercent: priced.commissionPercent,
        commissionDeductionPkr: priced.commissionPkr,
        netPayablePkr: priced.netPayablePkr,
        suggestedRetailPkr: priced.suggestedRetailPkr,
        marginPkr: priced.effectiveMarginPkr,
        belowMinMargin: priced.belowMinMargin,
        fareRulesLookup,
        capturedAtIso,
        expiresAtIso,
        ...(typeof item.portalLabelMismatched === "boolean"
          ? { portalLabelMismatched: item.portalLabelMismatched }
          : {}),
      })
    )
  }

  let altDates7d: Record<string, number> | undefined
  if (rec && isRecord(rec.altDates7d)) {
    const cleanAlt: Record<string, number> = {}
    for (const [dateKey, price] of Object.entries(rec.altDates7d)) {
      const p = asNum(price)
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && p !== null && p > 0) {
        cleanAlt[dateKey] = Math.round(p)
      }
    }
    if (Object.keys(cleanAlt).length > 0) altDates7d = cleanAlt
  }

  return {
    offers,
    ...(altDates7d ? { altDates7d } : {}),
    refundabilityNote: asStr(rec?.refundabilityNote),
  }
}

function parseTfcResponse(
  raw: unknown,
  query: NormalizedLiveGdsQuery,
  capturedAtIso: string,
  expiresAtIso: string
): LiveGdsOffer[] {
  const rec = isRecord(raw) ? raw : null
  const list = Array.isArray(rec?.results)
    ? rec.results
    : Array.isArray(raw)
      ? raw
      : []

  const offers: LiveGdsOffer[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    const carrier = safeCarrierIata(item.airline ?? item.airlineCode) ?? "XX"
    const allCarriers = asStrArray(item.allCarriers).map((c) => c.toUpperCase())
    const flightNumbers = asStrArray(item.flightNumbers)

    let segmentsJson = extractLegsFromContainer(item.legs, query, carrier)
    if (segmentsJson.outbound.length === 0) {
      const originCode = safeIata3(item.origin, query.origin)
      const destCode = safeIata3(item.destination, query.destination)
      const firstFlight =
        normalizeCanonicalFlightCodeToken(flightNumbers[0], carrier) ||
        `${carrier}0`
      segmentsJson = {
        outbound: [
          {
            leg: 1,
            carrierIata: carrier,
            flightNumber: firstFlight.slice(0, 32),
            originCode,
            destinationCode: destCode,
            departureDate: query.departureDate,
            departureTime: safeTimeShort(item.departureTime),
            arrivalDate: null,
            arrivalTime: safeTimeShort(item.arrivalTime),
            arrivesNextDay: false,
            equipment: null,
          },
        ],
        return: [],
      }
    }

    const baseFarePkr = asNum(item.baseFarePkr)
    const taxPkr = asNum(item.taxPkr) ?? 0
    const supplementPkr = asNum(item.supplementPkr) ?? 0
    const serviceFeePkr = asNum(item.serviceFeePkr) ?? 0
    const rawNet = asNum(item.netPkr)

    const useComponents = baseFarePkr !== null && baseFarePkr > 0
    const priced = computeLiveGdsOfferPricing({
      adapter: "tfc_mcp",
      carrierCode: carrier,
      baseFarePkr: useComponents ? baseFarePkr : Math.max(0, rawNet ?? 0),
      taxesAndFeesPkr: useComponents ? taxPkr : 0,
      supplementPkr: useComponents ? supplementPkr : 0,
      serviceFeePkr: useComponents ? serviceFeePkr : 0,
      alreadyNetted: true,
    })

    const baggageRaw = item.baggage ?? item.baggageAllowances
    const baggageJson = Array.isArray(baggageRaw)
      ? normalizeBaggageJson(baggageRaw[0])
      : normalizeBaggageJson(baggageRaw)

    const providerKey = asStr(item.providerKey)
    const rawSource = asStr(item.source)?.toLowerCase()
    const source: "gds" | "ndc" | null =
      rawSource === "ndc" ? "ndc" : rawSource === "gds" ? "gds" : null

    offers.push(
      makeBaseOffer({
        adapter: "tfc_mcp",
        providerTag: providerKey,
        source,
        query,
        airlineIata: carrier,
        airlineName: asStr(item.airlineName) ?? carrier,
        allCarriers: allCarriers.length > 0 ? allCarriers : [carrier],
        totalStops: asInt(item.stops ?? item.totalStops) ?? 0,
        totalLayoverMins: asInt(item.layoverMins ?? item.totalLayoverMins),
        totalDurationMins: asInt(item.totalDurationMins),
        segmentsJson,
        baggageJson,
        brand: asStr(item.brand),
        refundable: asBool(item.refundable),
        mealIncluded: asBool(item.mealIncluded),
        holdTtlMinutes: asInt(item.holdTtlMinutes),
        grossFarePkr: priced.grossFarePkr,
        commissionPercent: priced.commissionPercent,
        commissionDeductionPkr: priced.commissionPkr,
        netPayablePkr: priced.netPayablePkr,
        suggestedRetailPkr: priced.suggestedRetailPkr,
        marginPkr: priced.effectiveMarginPkr,
        belowMinMargin: priced.belowMinMargin,
        fareRulesLookup: null,
        capturedAtIso,
        expiresAtIso,
      })
    )
  }
  return offers
}

function parseKptResponse(
  raw: unknown,
  query: NormalizedLiveGdsQuery,
  capturedAtIso: string,
  expiresAtIso: string
): LiveGdsOffer[] {
  const rec = isRecord(raw) ? raw : null
  const list = Array.isArray(rec?.results)
    ? rec.results
    : Array.isArray(raw)
      ? raw
      : []

  const offers: LiveGdsOffer[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    const carrier = safeCarrierIata(item.airlineCode ?? item.airline) ?? "XX"
    const allCarriers = asStrArray(item.allCarriers).map((c) => c.toUpperCase())
    const segmentsJson = extractLegsFromContainer(item.legs, query, carrier)
    const netPkr = Math.max(0, Math.round(asNum(item.netPkr ?? item.pricePkr) ?? 0))

    const priced = computeLiveGdsOfferPricing({
      adapter: "kpt_mcp",
      carrierCode: carrier,
      baseFarePkr: netPkr,
      taxesAndFeesPkr: 0,
      alreadyNetted: true,
    })

    offers.push(
      makeBaseOffer({
        adapter: "kpt_mcp",
        providerTag: "Travelport GDS",
        source: "gds",
        query,
        airlineIata: carrier,
        airlineName: asStr(item.airlineName) ?? carrier,
        allCarriers: allCarriers.length > 0 ? allCarriers : [carrier],
        totalStops: asInt(item.totalStops ?? item.stops) ?? 0,
        totalLayoverMins: asInt(item.totalLayoverMins),
        totalDurationMins: asInt(item.totalDurationMins),
        segmentsJson,
        baggageJson: normalizeBaggageJson(item.baggage),
        brand: asStr(item.brand),
        refundable: asBool(item.refundable),
        mealIncluded: asBool(item.mealIncluded),
        holdTtlMinutes: asInt(item.holdTtlMinutes),
        grossFarePkr: priced.grossFarePkr,
        commissionPercent: priced.commissionPercent,
        commissionDeductionPkr: priced.commissionPkr,
        netPayablePkr: priced.netPayablePkr,
        suggestedRetailPkr: priced.suggestedRetailPkr,
        marginPkr: priced.effectiveMarginPkr,
        belowMinMargin: priced.belowMinMargin,
        fareRulesLookup: null,
        capturedAtIso,
        expiresAtIso,
      })
    )
  }
  return offers
}

// ==========================================
// CROSS-ENGINE DEDUPLICATION (`AC-2`)
// ==========================================

function deduplicateOffers(rawOffers: readonly LiveGdsOffer[]): LiveGdsOffer[] {
  const groups = new Map<string, LiveGdsOffer[]>()
  for (const offer of rawOffers) {
    const bucket = groups.get(offer.dedupKey)
    if (bucket) {
      bucket.push(offer)
    } else {
      groups.set(offer.dedupKey, [offer])
    }
  }

  const deduped: LiveGdsOffer[] = []
  for (const bucket of groups.values()) {
    bucket.sort((a, b) => {
      if (a.netPayablePkr !== b.netPayablePkr) {
        return a.netPayablePkr - b.netPayablePkr
      }
      const rankDiff =
        V2_VENDOR_POLICIES[a.providerAdapter].priorityRank -
        V2_VENDOR_POLICIES[b.providerAdapter].priorityRank
      if (rankDiff !== 0) return rankDiff
      return a.providerAdapter.localeCompare(b.providerAdapter)
    })

    const winner = bucket[0]!
    const runnerUp = bucket[1]
    const cheapestEngineSavingsPkr = runnerUp
      ? Math.max(0, runnerUp.netPayablePkr - winner.netPayablePkr)
      : null

    const alternativeEngineOffers: LiveGdsAlternativeOffer[] = bucket
      .slice(1)
      .map((alt) => ({
        providerAdapter: alt.providerAdapter,
        providerLabel: alt.providerLabel,
        providerTag: alt.providerTag,
        grossFarePkr: alt.grossFarePkr,
        commissionPercent: alt.commissionPercent,
        commissionDeductionPkr: alt.commissionDeductionPkr,
        netPayablePkr: alt.netPayablePkr,
        suggestedRetailPkr: alt.suggestedRetailPkr,
        marginPkr: alt.marginPkr,
        holdTtlMinutes: alt.holdTtlMinutes,
        fareRulesLookup: alt.fareRulesLookup,
      }))

    deduped.push({
      ...winner,
      cheapestEngineSavingsPkr,
      alternativeEngineOffers,
    })
  }

  deduped.sort((a, b) => {
    if (a.suggestedRetailPkr !== b.suggestedRetailPkr) {
      return a.suggestedRetailPkr - b.suggestedRetailPkr
    }
    if (a.totalStops !== b.totalStops) {
      return a.totalStops - b.totalStops
    }
    const durA = a.totalDurationMins ?? Number.MAX_SAFE_INTEGER
    const durB = b.totalDurationMins ?? Number.MAX_SAFE_INTEGER
    return durA - durB
  })

  return deduped
}

// ==========================================
// MAIN ORCHESTRATOR (`AC-1`, `AC-2`, `AC-3`)
// ==========================================

export interface LiveGdsOrchestratorDeps {
  readonly rpcFn?: (
    adapter: McpDaemonAdapter,
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number
  ) => Promise<McpRpcResult>
  readonly slotGate?: LiveGdsSlotGate
  readonly supplierIdsByAdapter?: Partial<Record<McpDaemonAdapter, string>>
  readonly database?: Database
  readonly timeoutMs?: number
  readonly nowFn?: () => number
}

function getEffectiveRpcFn(
  deps?: LiveGdsOrchestratorDeps
): (
  adapter: McpDaemonAdapter,
  method: string,
  params: Record<string, unknown>,
  timeoutMs: number
) => Promise<McpRpcResult> {
  if (deps?.rpcFn) return deps.rpcFn
  return (adapter, method, params, timeoutMs) =>
    callMcpRpc(adapter, method, params, { timeoutMs })
}

function getEffectiveSlotGate(deps?: LiveGdsOrchestratorDeps): LiveGdsSlotGate {
  if (deps?.slotGate) return deps.slotGate
  return createDefaultLiveGdsSlotGate({
    supplierIdsByAdapter: deps?.supplierIdsByAdapter,
    database: deps?.database,
  })
}

/**
 * Parallel Admin Live GDS/NDC Triad Orchestrator (`D-03`, `SG-V2-06`).
 * Default engines: `travelsnetwork_gds`, `alsaboor_mcp`, `tfc_mcp` (+ opt-in `kpt_mcp`).
 * NEVER invokes `amaarshoaib_mcp` and never touches public routes or background crons.
 */
export async function searchLiveGdsFlights(
  rawQuery: LiveGdsSearchQuery,
  deps?: LiveGdsOrchestratorDeps
): Promise<LiveGdsSearchResponse> {
  const nowFn = deps?.nowFn ?? Date.now
  const nowMs = nowFn()
  const timeoutMs = deps?.timeoutMs ?? LIVE_GDS_DEFAULT_TIMEOUT_MS
  const query = normalizeLiveGdsQuery(rawQuery)
  const cacheKey = buildLiveGdsCacheKey(query)

  if (!rawQuery.forceRefresh) {
    const cached = lruGet(searchCache, cacheKey)
    if (cached && cached.expiresAtMs > nowMs) {
      return {
        ...cached.response,
        fromCache: true,
      }
    }
  }

  const rpcFn = getEffectiveRpcFn(deps)
  const slotGate = getEffectiveSlotGate(deps)
  const capturedAtIso = new Date(nowMs).toISOString()
  const expiresAtIso = new Date(
    nowMs + LIVE_GDS_OFFER_SNAPSHOT_TTL_MS
  ).toISOString()

  const enabledEngines: LiveGdsEngineAdapter[] = query.includeKpt
    ? [...DEFAULT_TRIAD_ENGINES, "kpt_mcp"]
    : [...DEFAULT_TRIAD_ENGINES]

  interface EngineRunOutcome {
    readonly status: LiveGdsEngineStatus
    readonly offers: LiveGdsOffer[]
    readonly altDates7d?: Readonly<Record<string, number>>
    readonly refundabilityNote?: string | null
  }

  const settled = await Promise.allSettled(
    enabledEngines.map(async (adapter): Promise<EngineRunOutcome> => {
      const label = ENGINE_DISPLAY_LABELS[adapter]

      // TFC IATI does not support multi-city search — skip without hitting daemon or consuming slot
      if (adapter === "tfc_mcp" && query.tripType === "multi_city") {
        return {
          status: {
            adapter,
            label,
            status: "skipped",
            offerCount: 0,
            latencyMs: 0,
            reason: "TFC IATI does not support multi-city search",
          },
          offers: [],
        }
      }

      const slot = await slotGate.acquire(adapter, "admin_gds", nowFn())
      if (!slot.allowed) {
        return {
          status: {
            adapter,
            label,
            status: "cooldown",
            offerCount: 0,
            latencyMs: 0,
            reason: `D-17 ${slot.reason}`,
            retryAfterMs: slot.retryAfterMs,
          },
          offers: [],
        }
      }

      let rpcMethod: string
      let rpcParams: Record<string, unknown>
      if (adapter === "travelsnetwork_gds") {
        rpcMethod = "liveFlightsSearch"
        rpcParams = buildTravelsNetworkSearchParams(query)
      } else if (adapter === "alsaboor_mcp") {
        rpcMethod = "flightsSearch"
        rpcParams = buildAlSaboorSearchParams(query)
      } else if (adapter === "tfc_mcp") {
        rpcMethod = "flights_search"
        rpcParams = buildTfcSearchParams(query)
      } else {
        rpcMethod = "flightsSearch"
        rpcParams = buildKptSearchParams(query)
      }

      const rpcResult = await rpcFn(adapter, rpcMethod, rpcParams, timeoutMs)

      if (!rpcResult.ok) {
        if (rpcResult.errorKind === "cooldown") {
          await slotGate.releaseError(
            adapter,
            cooldownStatusFromResult(rpcResult),
            {
              retryAfterSeconds: rpcResult.retryAfterSeconds ?? null,
              reason: rpcResult.message,
              nowMs: nowFn(),
            }
          )
          return {
            status: {
              adapter,
              label,
              status: "cooldown",
              offerCount: 0,
              latencyMs: rpcResult.latencyMs,
              reason: rpcResult.message,
              ...(rpcResult.retryAfterSeconds !== undefined
                ? { retryAfterMs: rpcResult.retryAfterSeconds * 1_000 }
                : {}),
            },
            offers: [],
          }
        }

        await slotGate.releaseLease?.(adapter, nowFn())

        const mappedStatus =
          rpcResult.errorKind === "timeout"
            ? "timeout"
            : rpcResult.errorKind === "offline"
              ? "offline"
              : "error"

        return {
          status: {
            adapter,
            label,
            status: mappedStatus,
            offerCount: 0,
            latencyMs: rpcResult.latencyMs,
            reason: rpcResult.message,
          },
          offers: [],
        }
      }

      await slotGate.releaseOk(adapter, nowFn())

      if (adapter === "travelsnetwork_gds") {
        const offers = parseTravelsNetworkResponse(
          rpcResult.data,
          query,
          capturedAtIso,
          expiresAtIso
        )
        return {
          status: {
            adapter,
            label,
            status: "ok",
            offerCount: offers.length,
            latencyMs: rpcResult.latencyMs,
          },
          offers,
        }
      }

      if (adapter === "alsaboor_mcp") {
        const parsed = parseAlSaboorResponse(
          rpcResult.data,
          query,
          capturedAtIso,
          expiresAtIso
        )
        return {
          status: {
            adapter,
            label,
            status: "ok",
            offerCount: parsed.offers.length,
            latencyMs: rpcResult.latencyMs,
          },
          offers: parsed.offers,
          ...(parsed.altDates7d ? { altDates7d: parsed.altDates7d } : {}),
          ...(parsed.refundabilityNote !== undefined
            ? { refundabilityNote: parsed.refundabilityNote }
            : {}),
        }
      }

      if (adapter === "tfc_mcp") {
        const offers = parseTfcResponse(
          rpcResult.data,
          query,
          capturedAtIso,
          expiresAtIso
        )
        return {
          status: {
            adapter,
            label,
            status: "ok",
            offerCount: offers.length,
            latencyMs: rpcResult.latencyMs,
          },
          offers,
        }
      }

      const offers = parseKptResponse(
        rpcResult.data,
        query,
        capturedAtIso,
        expiresAtIso
      )
      return {
        status: {
          adapter,
          label,
          status: "ok",
          offerCount: offers.length,
          latencyMs: rpcResult.latencyMs,
        },
        offers,
      }
    })
  )

  const engineStatuses: LiveGdsEngineStatus[] = []
  const rawOffers: LiveGdsOffer[] = []
  let altDates7d: Readonly<Record<string, number>> | undefined
  let refundabilityNote: string | null | undefined

  settled.forEach((entry, idx) => {
    const adapter = enabledEngines[idx]!
    if (entry.status === "fulfilled") {
      engineStatuses.push(entry.value.status)
      rawOffers.push(...entry.value.offers)
      if (entry.value.altDates7d) altDates7d = entry.value.altDates7d
      if (entry.value.refundabilityNote !== undefined) {
        refundabilityNote = entry.value.refundabilityNote
      }
    } else {
      engineStatuses.push({
        adapter,
        label: ENGINE_DISPLAY_LABELS[adapter],
        status: "error",
        offerCount: 0,
        latencyMs: 0,
        reason:
          entry.reason instanceof Error
            ? entry.reason.message.slice(0, 240)
            : "Unexpected engine failure",
      })
    }
  })

  const offers = deduplicateOffers(rawOffers)
  for (const offer of offers) {
    recordOfferSnapshot(offer, nowMs)
  }

  const response: LiveGdsSearchResponse = {
    query,
    cacheKey,
    fromCache: false,
    capturedAtIso,
    totalRawOffers: rawOffers.length,
    offers,
    engineStatuses,
    ...(altDates7d ? { altDates7d } : {}),
    ...(refundabilityNote !== undefined ? { refundabilityNote } : {}),
  }

  lruSet(
    searchCache,
    cacheKey,
    {
      response,
      expiresAtMs: nowMs + LIVE_GDS_SEARCH_CACHE_TTL_MS,
    },
    LIVE_GDS_SEARCH_CACHE_MAX
  )

  return response
}

// ==========================================
// LAZY ON-DEMAND AL-SABOOR HELPERS (`AC-3`)
// ==========================================

export async function fetchLiveGdsFareRules(
  input: LiveGdsFareRulesInput,
  deps?: LiveGdsOrchestratorDeps
): Promise<LiveGdsFareRulesResponse> {
  const nowFn = deps?.nowFn ?? Date.now
  const capturedAtIso = new Date(nowFn()).toISOString()
  const timeoutMs = deps?.timeoutMs ?? LIVE_GDS_DEFAULT_TIMEOUT_MS
  const rpcFn = getEffectiveRpcFn(deps)
  const slotGate = getEffectiveSlotGate(deps)

  const emptyResult = (reason: string): LiveGdsFareRulesResponse => ({
    fareRulesJson: {
      refundable: null,
      changeable: null,
      noShowAllowed: null,
      changePenaltyPkr: null,
      refundPenaltyPkr: null,
      rulesText: null,
    },
    penalties: [],
    baggageText: [],
    brands: [],
    fareBasis: [],
    rbds: [],
    isNdc: null,
    capturedAtIso,
    unavailableReason: reason,
  })

  const slot = await slotGate.acquire("alsaboor_mcp", "admin_gds", nowFn())
  if (!slot.allowed) {
    return emptyResult(`D-17 ${slot.reason}`)
  }

  const rpcRes = await rpcFn(
    "alsaboor_mcp",
    "fareRules",
    {
      countId: input.countId,
      bin: input.bin,
      itIdx: input.itIdx,
      fareId: input.fareId,
      forceLive: Boolean(input.forceLive),
    },
    timeoutMs
  )

  if (!rpcRes.ok) {
    if (rpcRes.errorKind === "cooldown") {
      await slotGate.releaseError(
        "alsaboor_mcp",
        cooldownStatusFromResult(rpcRes),
        {
          retryAfterSeconds: rpcRes.retryAfterSeconds ?? null,
          reason: rpcRes.message,
          nowMs: nowFn(),
        }
      )
    } else {
      await slotGate.releaseLease?.("alsaboor_mcp", nowFn())
    }
    return emptyResult(rpcRes.message)
  }

  await slotGate.releaseOk("alsaboor_mcp", nowFn())

  const rec = isRecord(rpcRes.data) ? rpcRes.data : {}
  const penalties: LiveGdsFareRulePenalty[] = []
  const rawPenalties = Array.isArray(rec.penalties) ? rec.penalties : []
  for (const item of rawPenalties) {
    if (!isRecord(item)) continue
    const label = asStr(item.label ?? item.type ?? item.name) ?? "Penalty"
    const amountPkr = asInt(item.amountPkr ?? item.amount)
    const amountText =
      asStr(item.amountText ?? item.text ?? item.value) ??
      (amountPkr !== null ? `PKR ${amountPkr.toLocaleString("en-US")}` : "See rules")
    const phase = asStr(item.phase)
    penalties.push({
      label,
      amountText,
      amountPkr,
      ...(phase ? { phase } : {}),
    })
  }

  const changePenaltyPkr =
    asInt(rec.changePenaltyPkr) ??
    penalties.find((p) => /change|reissue/i.test(p.label))?.amountPkr ??
    null
  const refundPenaltyPkr =
    asInt(rec.refundPenaltyPkr) ??
    penalties.find((p) => /refund|cancel/i.test(p.label))?.amountPkr ??
    null

  const rulesText =
    asStr(rec.rulesText ?? rec.summary ?? rec.notes)?.slice(0, 8_000) ?? null

  const fareRulesJson: GdsFareRulesJson = {
    refundable: asBool(rec.refundable),
    changeable: asBool(rec.changeable),
    noShowAllowed: asBool(rec.noShowAllowed),
    changePenaltyPkr,
    refundPenaltyPkr,
    rulesText,
    rawRules: rec,
  }

  return {
    fareRulesJson,
    penalties,
    baggageText: asStrArray(rec.baggage ?? rec.baggageText),
    brands: asStrArray(rec.brands),
    fareBasis: asStrArray(rec.fareBasis),
    rbds: asStrArray(rec.rbds),
    isNdc: asBool(rec.isNdc),
    capturedAtIso,
  }
}

export async function fetchLiveGdsCalendar(
  input: LiveGdsCalendarInput,
  deps?: LiveGdsOrchestratorDeps
): Promise<LiveGdsCalendarResponse> {
  const nowFn = deps?.nowFn ?? Date.now
  const capturedAtIso = new Date(nowFn()).toISOString()
  const timeoutMs = deps?.timeoutMs ?? LIVE_GDS_DEFAULT_TIMEOUT_MS
  const rpcFn = getEffectiveRpcFn(deps)
  const slotGate = getEffectiveSlotGate(deps)

  const origin = normIata(input.origin)
  const destination = normIata(input.destination)
  const tripType = input.tripType === "round_trip" ? "round_trip" : "oneway"
  const stage = input.stage === "ret" ? "ret" : "dep"

  const emptyResult = (reason: string): LiveGdsCalendarResponse => ({
    origin,
    destination,
    tripType,
    stage,
    month: input.month,
    fares: {},
    minPricePkr: null,
    capturedAtIso,
    unavailableReason: reason,
  })

  const slot = await slotGate.acquire("alsaboor_mcp", "admin_gds", nowFn())
  if (!slot.allowed) {
    return emptyResult(`D-17 ${slot.reason}`)
  }

  const rpcRes = await rpcFn(
    "alsaboor_mcp",
    "calendarFares",
    {
      origin,
      destination,
      tripType,
      stage,
      month: input.month,
      depDateIso: input.depDateIso,
      stayDays: clampInt(input.stayDays, 0, 180, 0),
      cabin: toCabinFirstClass(input.cabin ?? "economy"),
    },
    timeoutMs
  )

  if (!rpcRes.ok) {
    if (rpcRes.errorKind === "cooldown") {
      await slotGate.releaseError(
        "alsaboor_mcp",
        cooldownStatusFromResult(rpcRes),
        {
          retryAfterSeconds: rpcRes.retryAfterSeconds ?? null,
          reason: rpcRes.message,
          nowMs: nowFn(),
        }
      )
    } else {
      await slotGate.releaseLease?.("alsaboor_mcp", nowFn())
    }
    return emptyResult(rpcRes.message)
  }

  await slotGate.releaseOk("alsaboor_mcp", nowFn())

  const rec = isRecord(rpcRes.data) ? rpcRes.data : {}
  const rawFares = isRecord(rec.fares) ? rec.fares : isRecord(rec.days) ? rec.days : {}
  const fares: Record<string, number> = {}
  let minPricePkr: number | null = null

  for (const [dateKey, val] of Object.entries(rawFares)) {
    const price = isRecord(val)
      ? asNum(val.pricePkr ?? val.minPricePkr ?? val.fare)
      : asNum(val)
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey) && price !== null && price > 0) {
      const rounded = Math.round(price)
      fares[dateKey] = rounded
      if (minPricePkr === null || rounded < minPricePkr) {
        minPricePkr = rounded
      }
    }
  }

  const reportedMin = asInt(rec.minPricePkr)
  return {
    origin,
    destination,
    tripType,
    stage,
    month: input.month,
    fares,
    minPricePkr: reportedMin !== null && reportedMin > 0 ? reportedMin : minPricePkr,
    capturedAtIso,
  }
}

// ==========================================
// STRICT `T-061` STAFF REDACTION (`AC-4`)
// ==========================================

/**
 * Strips ALL supplier/adapter names, engine labels, `providerTag`, `grossFarePkr`,
 * `commissionPercent`, `commissionDeductionPkr`, `netPayablePkr`, `marginPkr`,
 * `cheapestEngineSavingsPkr`, and `alternativeEngineOffers` whenever
 * `role !== "super_admin"`. Uses strict allow-list construction so omitted keys
 * are completely absent (never `0` or `""`).
 */
export function redactLiveGdsSearchForRole(
  response: LiveGdsSearchResponse,
  role: string
): RedactedLiveGdsSearchResponse {
  if (role === "super_admin") {
    return {
      ...response,
      redacted: false,
    }
  }

  const offers: StaffRedactedLiveGdsOffer[] = response.offers.map((offer) => {
    const safeOffer: StaffRedactedLiveGdsOffer = {
      offerToken: offer.offerToken,
      dedupKey: offer.dedupKey,
      source: offer.source,
      tripType: offer.tripType,
      cabinClass: offer.cabinClass,
      originCode: offer.originCode,
      destinationCode: offer.destinationCode,
      departureDate: offer.departureDate,
      returnDate: offer.returnDate,
      airlineIata: offer.airlineIata,
      airlineName: offer.airlineName,
      allCarriers: offer.allCarriers,
      flightNumbers: offer.flightNumbers,
      totalStops: offer.totalStops,
      totalLayoverMins: offer.totalLayoverMins,
      totalDurationMins: offer.totalDurationMins,
      segmentsJson: offer.segmentsJson,
      baggageJson: offer.baggageJson,
      brand: offer.brand,
      refundable: offer.refundable,
      mealIncluded: offer.mealIncluded,
      holdTtlMinutes: offer.holdTtlMinutes,
      currency: offer.currency,
      suggestedRetailPkr: offer.suggestedRetailPkr,
      belowMinMargin: offer.belowMinMargin,
      fareRulesLookup: offer.fareRulesLookup,
      fareRulesJson: offer.fareRulesJson,
      capturedAtIso: offer.capturedAtIso,
      expiresAtIso: offer.expiresAtIso,
      ...(offer.portalLabelMismatched !== undefined
        ? { portalLabelMismatched: offer.portalLabelMismatched }
        : {}),
    }
    return safeOffer
  })

  const engineStatuses: StaffRedactedLiveGdsEngineStatus[] =
    response.engineStatuses.map((status, idx) => ({
      label: `Live Engine #${idx + 1}`,
      status: status.status,
      offerCount: status.offerCount,
      latencyMs: status.latencyMs,
      ...(status.reason
        ? { reason: scrubVendorNamesForStaff(status.reason) }
        : {}),
      ...(status.retryAfterMs !== undefined
        ? { retryAfterMs: status.retryAfterMs }
        : {}),
    }))

  const safeQuery = {
    tripType: response.query.tripType,
    origin: response.query.origin,
    destination: response.query.destination,
    departureDate: response.query.departureDate,
    returnDate: response.query.returnDate,
    legs: response.query.legs,
    adults: response.query.adults,
    children: response.query.children,
    infants: response.query.infants,
    cabin: response.query.cabin,
    directOnly: response.query.directOnly,
    maxStops: response.query.maxStops,
    airline: response.query.airline,
    limit: response.query.limit,
    includeAltDates: response.query.includeAltDates,
  }

  return {
    redacted: true,
    query: safeQuery,
    cacheKey: response.cacheKey,
    fromCache: response.fromCache,
    capturedAtIso: response.capturedAtIso,
    totalRawOffers: response.totalRawOffers,
    offers,
    engineStatuses,
    ...(response.altDates7d ? { altDates7d: response.altDates7d } : {}),
    ...(response.refundabilityNote !== undefined
      ? {
          refundabilityNote: response.refundabilityNote
            ? scrubVendorNamesForStaff(response.refundabilityNote)
            : null,
        }
      : {}),
  }
}
