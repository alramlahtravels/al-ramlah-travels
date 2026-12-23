/**
 * Pure multi-vendor winner comparator, canonical flight-key normalizer, and
 * whole-room occupancy multiple validator (`Spec 0066`, `AC-1`).
 *
 * Intentionally contains ZERO database, React, Node, or server-only imports so
 * both Server Actions (`public-booking.ts`, `applications.ts`, `flight-matrix-engine.ts`)
 * and Client Components (booking drawer, detail showcase) share identical rules.
 */

import {
  buildStopToken,
  normalizeCanonicalFlightCodeToken,
} from "@/lib/domain/vendor-registry"

export type RoomTierKey = "sharing" | "quint" | "quad" | "triple" | "double"
export type SupplierTierRankKey = "direct" | "consolidator" | "reseller"
export type VisibilityModeKey = "live" | "backup_standby"

export interface RoomOccupancyRules {
  readonly doubleMultiple: number
  readonly tripleMultiple: number
  readonly quadMultiple: number
  readonly quintMultiple: number
}

export interface PublicFlightHotelStayLegDto {
  readonly leg: number
  readonly city: "makkah" | "madinah"
  readonly hotelName: string
  readonly stars?: number | null
  readonly distanceMeters?: number | null
  readonly isShuttle?: boolean
  readonly orSimilar?: boolean
  readonly nights: number
}

export interface PublicTierWinnerAttributionDto {
  readonly sourcePackageId: string
  readonly sourceDepartureId: string | null
  readonly optionCode: string
  readonly retailPkr: number
  readonly seatsRemaining: number
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly mealIncluded: boolean | null
  readonly baggageAllowance: string | null
  readonly roomOccupancyRules: RoomOccupancyRules
  readonly childWithoutBedPricePkr: number
  readonly infantPricePkr: number
}

export interface VendorCandidateOffer {
  readonly sourcePackageId: string
  readonly sourceDepartureId: string | null
  readonly optionCode: string
  readonly supplierTier: SupplierTierRankKey
  readonly priorityRank: number
  readonly visibilityMode: VisibilityModeKey
  readonly departureStatus: "open" | "filling_fast" | "sold_out" | "land_only"
  readonly seatsRemaining: number
  readonly netByTier: Readonly<Partial<Record<RoomTierKey, number | null>>>
  readonly retailByTier: Readonly<Partial<Record<RoomTierKey, number | null>>>
  readonly isCurated: boolean
  readonly distanceMeters: number | null
}

export interface WholeRoomMultipleValidationResult {
  readonly valid: boolean
  readonly requiredMultiple: number
  readonly minBeds: number
  readonly message: string | null
}

export interface NormalizedCanonicalFlightKeyInput {
  readonly gatewayCode: string
  readonly arrivalAirportCode?: string | null
  readonly outboundDate: string | null | undefined
  readonly returnDate?: string | null
  readonly airlineIataCode?: string | null
  readonly outboundFlightNumber: string | null | undefined
  readonly returnFlightNumber?: string | null
  readonly packageMode?: "with_flight" | "land_only"
  readonly stopsCount?: number | null
  readonly viaAirportCode?: string | null
  /** Accepted for caller ergonomics and intentionally excluded from the key (`EC-072`). */
  readonly durationDays?: number | null
}

export interface NormalizedCanonicalTicketKeyInput {
  readonly originCode: string
  readonly destinationCode: string
  readonly outboundDate: string | null | undefined
  readonly returnDate?: string | null
  readonly isRoundTrip?: boolean | null
  readonly airlineIataCode?: string | null
  readonly outboundFlightNumber: string | null | undefined
  readonly returnFlightNumber?: string | null
  readonly stopsCount?: number | null
  readonly viaAirportCode?: string | null
}

export const ROOM_TIER_KEYS: readonly RoomTierKey[] = [
  "sharing",
  "quint",
  "quad",
  "triple",
  "double",
]

export const MIN_HOTEL_BEDS_BY_ROOM_TYPE: Readonly<Record<RoomTierKey, number>> = {
  sharing: 1,
  double: 2,
  triple: 3,
  quad: 4,
  quint: 5,
}

export const DEFAULT_ROOM_OCCUPANCY_RULES: RoomOccupancyRules = {
  doubleMultiple: 1,
  tripleMultiple: 1,
  quadMultiple: 1,
  quintMultiple: 1,
}

const ROOM_TIER_LABELS: Readonly<Record<RoomTierKey, string>> = {
  sharing: "Sharing",
  quint: "Quint",
  quad: "Quad",
  triple: "Triple",
  double: "Double",
}

function toPositiveFinite(val: number | null | undefined): number | null {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
    return null
  }
  return val
}

function normalizeFlightCodeToken(
  raw: string | null | undefined,
  airlineIataCode?: string | null
): string {
  return normalizeCanonicalFlightCodeToken(raw, airlineIataCode)
}

function inferAirlinePrefixFromFlight(normFlight: string): string {
  const match = /^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])\d/.exec(normFlight)
  return match?.[1] ?? ""
}

function normalizeRoomTierKey(roomType: string): RoomTierKey {
  const cleaned = roomType.trim().toLowerCase()
  if (
    cleaned === "double" ||
    cleaned === "triple" ||
    cleaned === "quad" ||
    cleaned === "quint" ||
    cleaned === "sharing"
  ) {
    return cleaned
  }
  return "sharing"
}

export function getSupplierTierRank(tier: string | null | undefined): number {
  const cleaned = (tier ?? "").trim().toLowerCase()
  if (!cleaned || cleaned === "direct") return 1
  if (cleaned === "consolidator") return 2
  if (cleaned === "reseller") return 3
  return 2
}

export function isVendorCandidateOpen(
  candidate: Pick<VendorCandidateOffer, "seatsRemaining" | "departureStatus">
): boolean {
  if (candidate.departureStatus === "sold_out") return false
  if (candidate.departureStatus === "land_only") return true
  return candidate.seatsRemaining > 0
}

/**
 * Enforces `backup_standby` suppression when at least one open `live` member exists
 * in the same canonical flight or ticket cluster, while allowing automatic read-time
 * failover whenever all `live` members sell out or their direct supplier is inactive.
 */
export function filterActiveStandbyMembers<
  T extends {
    readonly visibilityMode?: VisibilityModeKey | null
    readonly seatsRemaining: number
    readonly departureStatus?:
      | "open"
      | "filling_fast"
      | "sold_out"
      | "land_only"
      | "closed"
  },
>(members: readonly T[]): T[] {
  const hasOpenLive = members.some(
    (m) =>
      (m.visibilityMode ?? "live") !== "backup_standby" &&
      m.departureStatus !== "sold_out" &&
      m.departureStatus !== "closed" &&
      (m.departureStatus === "land_only" || m.seatsRemaining > 0)
  )
  if (!hasOpenLive) return [...members]
  const liveMembers = members.filter(
    (m) => (m.visibilityMode ?? "live") !== "backup_standby"
  )
  return liveMembers.length > 0 ? liveMembers : [...members]
}

/**
 * Strict Direct-Beats-Reseller + Lowest-Net Per-Tier Winner Comparator (`Spec 0066`, `Spec 0068`, `AC-2`).
 *
 * Order:
 * 1. Open (`seatsRemaining > 0` or `land_only`, not `sold_out`) before sold-out.
 * 2. `live` before `backup_standby`.
 * 3. `supplierTier` rank (`direct=1 [incl. null] < consolidator=2 < reseller=3`).
 * 4. Lowest verified positive internal `netByTier[tier]` ASC (only when BOTH are positive).
 * 5. Lowest positive `retailByTier[tier]` ASC.
 * 6. `priorityRank` ASC (tie-breaker only).
 * 7. Higher `seatsRemaining` DESC.
 * 8. `isCurated === true` before `false`.
 * 9. Shorter Haram `distanceMeters` (`?? 999_999`) ASC.
 * 10. Stable `sourcePackageId.localeCompare`.
 */
export function compareVendorCandidatesForTier(
  a: VendorCandidateOffer,
  b: VendorCandidateOffer,
  tier: RoomTierKey
): number {
  const aOpen = isVendorCandidateOpen(a) ? 0 : 1
  const bOpen = isVendorCandidateOpen(b) ? 0 : 1
  if (aOpen !== bOpen) return aOpen - bOpen

  const aVis = a.visibilityMode === "live" ? 0 : 1
  const bVis = b.visibilityMode === "live" ? 0 : 1
  if (aVis !== bVis) return aVis - bVis

  const aTierRank = getSupplierTierRank(a.supplierTier)
  const bTierRank = getSupplierTierRank(b.supplierTier)
  if (aTierRank !== bTierRank) return aTierRank - bTierRank

  const aNet = toPositiveFinite(a.netByTier[tier])
  const bNet = toPositiveFinite(b.netByTier[tier])
  if (aNet !== null && bNet !== null && aNet !== bNet) {
    return aNet - bNet
  }

  const aRetail = toPositiveFinite(a.retailByTier[tier]) ?? Number.MAX_SAFE_INTEGER
  const bRetail = toPositiveFinite(b.retailByTier[tier]) ?? Number.MAX_SAFE_INTEGER
  if (aRetail !== bRetail) return aRetail - bRetail

  if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank

  if (a.seatsRemaining !== b.seatsRemaining) {
    return b.seatsRemaining - a.seatsRemaining
  }

  if (a.isCurated !== b.isCurated) return a.isCurated ? -1 : 1

  const aDist = a.distanceMeters ?? 999_999
  const bDist = b.distanceMeters ?? 999_999
  if (aDist !== bDist) return aDist - bDist

  return a.sourcePackageId.localeCompare(b.sourcePackageId)
}

/**
 * Builds the 9-field normalized canonical flight deduplication key (`Spec 0068`, `AC-2`, `EC-072`):
 * `${gateway}:${arrival}:${outboundDate}:${returnDate || "OW"}:${airline}:${normOutbound}:${normReturn || "ANY"}:${packageMode}:${stopToken}`
 *
 * Byte-for-byte aligned with Migration `0016` SQL backfill: drops `durationDays`,
 * normalizes single & multi-leg flight numbers (`"739"` + `"SV"` -> `"SV739"`,
 * `"FZ 392 / FZ 0827"` -> `"FZ392+FZ827"`), defaults arrival to `"JED"`, encodes
 * missing return flight numbers as `"ANY"`, and appends colon-free `stopToken` (`0S` / `1S-DXB`).
 */
export function buildNormalizedCanonicalFlightKey(
  input: NormalizedCanonicalFlightKeyInput
): string {
  const packageMode = input.packageMode ?? "with_flight"
  if (packageMode !== "with_flight") return ""

  const gateway = input.gatewayCode.trim().toUpperCase()
  const outboundDate = (input.outboundDate ?? "").trim()
  const rawAirline = (input.airlineIataCode ?? "").trim().toUpperCase()
  const normOutbound = normalizeFlightCodeToken(
    input.outboundFlightNumber,
    rawAirline
  )
  if (!gateway || gateway === "KSA" || !outboundDate || !normOutbound) {
    return ""
  }

  const arrival = (input.arrivalAirportCode ?? "").trim().toUpperCase() || "JED"
  const returnDate = (input.returnDate ?? "").trim() || "OW"
  const inferredCarrier = inferAirlinePrefixFromFlight(normOutbound)
  const airline = rawAirline || inferredCarrier || "XX"
  const returnCarrierHint = rawAirline || inferredCarrier
  const normReturn =
    normalizeFlightCodeToken(input.returnFlightNumber, returnCarrierHint) ||
    "ANY"
  const stopToken = buildStopToken(input.stopsCount, input.viaAirportCode)

  return `${gateway}:${arrival}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${normReturn}:${packageMode}:${stopToken}`
}

/**
 * Builds the 8-field normalized canonical ticket deduplication key (`Spec 0068`, `AC-2`):
 * `${origin}:${dest}:${outboundDate}:${returnDateOrOW}:${airline}:${normOutbound}:${normReturnOrOWOrANY}:${stopToken}`
 *
 * Byte-for-byte aligned with Migration `0016` SQL backfill.
 */
export function buildCanonicalTicketFlightKey(
  input: NormalizedCanonicalTicketKeyInput
): string {
  const origin = input.originCode.trim().toUpperCase()
  const dest = input.destinationCode.trim().toUpperCase()
  const outboundDate = (input.outboundDate ?? "").trim()
  const rawAirline = (input.airlineIataCode ?? "").trim().toUpperCase()
  const normOutbound = normalizeFlightCodeToken(
    input.outboundFlightNumber,
    rawAirline
  )
  if (!origin || !dest || !outboundDate || !normOutbound) {
    return ""
  }

  const rawReturnDate = (input.returnDate ?? "").trim()
  const explicitOneWay = input.isRoundTrip === false
  const effectiveRoundTrip =
    !explicitOneWay && (input.isRoundTrip === true || rawReturnDate.length > 0)
  const returnDateStr = effectiveRoundTrip ? rawReturnDate || "OW" : "OW"

  const inferredCarrier = inferAirlinePrefixFromFlight(normOutbound)
  const airline = rawAirline || inferredCarrier || "XX"
  const returnCarrierHint = rawAirline || inferredCarrier
  const normReturn = effectiveRoundTrip
    ? normalizeFlightCodeToken(input.returnFlightNumber, returnCarrierHint)
    : ""
  const returnFlightField = !effectiveRoundTrip ? "OW" : normReturn || "ANY"
  const stopToken = buildStopToken(input.stopsCount, input.viaAirportCode)

  return `${origin}:${dest}:${outboundDate}:${returnDateStr}:${airline}:${normOutbound}:${returnFlightField}:${stopToken}`
}

interface ParsedCanonicalFlightKey {
  readonly stem: string
  readonly normReturn: string
}

function parseNormalizedCanonicalFlightKey(
  key: string | null | undefined
): ParsedCanonicalFlightKey | null {
  if (!key) return null
  const parts = key.split(":")
  if (parts.length === 9) {
    const [
      gateway,
      arrival,
      outboundDate,
      returnDate,
      airline,
      normOutbound,
      normReturn,
      packageMode,
      stopToken,
    ] = parts
    if (
      !gateway ||
      !arrival ||
      !outboundDate ||
      !returnDate ||
      !airline ||
      !normOutbound ||
      !normReturn ||
      !packageMode ||
      !stopToken
    ) {
      return null
    }
    return {
      stem: `${gateway}:${arrival}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${packageMode}:${stopToken}`,
      normReturn,
    }
  }
  if (
    parts.length === 8 &&
    (parts[7] === "with_flight" || parts[7] === "land_only")
  ) {
    const [
      gateway,
      arrival,
      outboundDate,
      returnDate,
      airline,
      normOutbound,
      normReturn,
      packageMode,
    ] = parts
    if (
      !gateway ||
      !arrival ||
      !outboundDate ||
      !returnDate ||
      !airline ||
      !normOutbound ||
      !normReturn ||
      !packageMode
    ) {
      return null
    }
    return {
      stem: `${gateway}:${arrival}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${packageMode}:0S`,
      normReturn,
    }
  }
  return null
}

function parseCanonicalTicketFlightKey(
  key: string | null | undefined
): ParsedCanonicalFlightKey | null {
  if (!key) return null
  const parts = key.split(":")
  if (parts.length !== 8) return null
  const [
    origin,
    dest,
    outboundDate,
    returnDate,
    airline,
    normOutbound,
    normReturn,
    stopToken,
  ] = parts
  if (
    !origin ||
    !dest ||
    !outboundDate ||
    !returnDate ||
    !airline ||
    !normOutbound ||
    !normReturn ||
    !stopToken ||
    stopToken === "with_flight" ||
    stopToken === "land_only"
  ) {
    return null
  }
  return {
    stem: `${origin}:${dest}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${stopToken}`,
    normReturn,
  }
}

/**
 * Checks whether two normalized canonical flight keys refer to the same physical
 * flight cluster, allowing `"ANY"` return-flight keys to match concrete return
 * flight keys sharing `(gateway, arrival, outboundDate, returnDate, airline, normOutbound, packageMode, stopToken)`.
 */
export function canonicalFlightKeysCompatible(
  keyA: string | null | undefined,
  keyB: string | null | undefined
): boolean {
  if (!keyA || !keyB) return false
  if (keyA === keyB) return true
  const parsedA = parseNormalizedCanonicalFlightKey(keyA)
  const parsedB = parseNormalizedCanonicalFlightKey(keyB)
  if (!parsedA || !parsedB) return false
  if (parsedA.stem !== parsedB.stem) return false
  return (
    parsedA.normReturn === "ANY" ||
    parsedB.normReturn === "ANY" ||
    parsedA.normReturn === parsedB.normReturn
  )
}

/**
 * Checks whether two 8-field canonical ticket keys refer to the same physical
 * flight cluster, allowing `"ANY"` return-flight keys to match concrete round-trip
 * return keys sharing `(origin, dest, outboundDate, returnDate, airline, normOutbound, stopToken)`.
 */
export function canonicalTicketKeysCompatible(
  keyA: string | null | undefined,
  keyB: string | null | undefined
): boolean {
  if (!keyA || !keyB) return false
  if (keyA === keyB) return true
  const parsedA = parseCanonicalTicketFlightKey(keyA)
  const parsedB = parseCanonicalTicketFlightKey(keyB)
  if (!parsedA || !parsedB) return false
  if (parsedA.stem !== parsedB.stem) return false
  if (parsedA.normReturn === "OW" || parsedB.normReturn === "OW") {
    return parsedA.normReturn === parsedB.normReturn
  }
  return (
    parsedA.normReturn === "ANY" ||
    parsedB.normReturn === "ANY" ||
    parsedA.normReturn === parsedB.normReturn
  )
}

/**
 * Builds a cluster mapping that folds any `"ANY"` return-flight key into the
 * single matching concrete-return cluster on the same 8-field stem. Ambiguous
 * stems with 2+ distinct concrete return flight numbers stay separate.
 */
export function buildCanonicalFlightClusterMap(
  keys: readonly (string | null | undefined)[]
): Map<string, string> {
  const concreteByStem = new Map<string, Set<string>>()
  const uniqueKeys = new Set<string>()

  for (const rawKey of keys) {
    if (!rawKey) continue
    uniqueKeys.add(rawKey)
    const parsed = parseNormalizedCanonicalFlightKey(rawKey)
    if (!parsed || parsed.normReturn === "ANY") continue
    const existing = concreteByStem.get(parsed.stem)
    if (existing) {
      existing.add(rawKey)
    } else {
      concreteByStem.set(parsed.stem, new Set([rawKey]))
    }
  }

  const clusterMap = new Map<string, string>()
  for (const key of uniqueKeys) {
    const parsed = parseNormalizedCanonicalFlightKey(key)
    if (parsed && parsed.normReturn === "ANY") {
      const concreteMatches = concreteByStem.get(parsed.stem)
      if (concreteMatches && concreteMatches.size === 1) {
        const onlyMatch = concreteMatches.values().next().value
        if (onlyMatch) {
          clusterMap.set(key, onlyMatch)
          continue
        }
      }
    }
    clusterMap.set(key, key)
  }

  return clusterMap
}

/**
 * Builds a cluster mapping for 8-field `canonical_ticket_key` values, folding
 * any `"ANY"` return-flight ticket key into the single matching concrete-return
 * ticket cluster on the same 7-field stem. One-way (`"OW"`) keys never fold into
 * round-trip clusters, and ambiguous stems with 2+ concrete return flights stay separate.
 */
export function buildCanonicalTicketClusterMap(
  keys: readonly (string | null | undefined)[]
): Map<string, string> {
  const concreteByStem = new Map<string, Set<string>>()
  const uniqueKeys = new Set<string>()

  for (const rawKey of keys) {
    if (!rawKey) continue
    uniqueKeys.add(rawKey)
    const parsed = parseCanonicalTicketFlightKey(rawKey)
    if (!parsed || parsed.normReturn === "ANY" || parsed.normReturn === "OW") {
      continue
    }
    const existing = concreteByStem.get(parsed.stem)
    if (existing) {
      existing.add(rawKey)
    } else {
      concreteByStem.set(parsed.stem, new Set([rawKey]))
    }
  }

  const clusterMap = new Map<string, string>()
  for (const key of uniqueKeys) {
    const parsed = parseCanonicalTicketFlightKey(key)
    if (parsed && parsed.normReturn === "ANY") {
      const concreteMatches = concreteByStem.get(parsed.stem)
      if (concreteMatches && concreteMatches.size === 1) {
        const onlyMatch = concreteMatches.values().next().value
        if (onlyMatch) {
          clusterMap.set(key, onlyMatch)
          continue
        }
      }
    }
    clusterMap.set(key, key)
  }

  return clusterMap
}

/**
 * Validates bed-occupying passenger counts (`adults + childrenWithBed`) against
 * minimum bed counts and vendor whole-room multiple rules (`PUB-08`, `AC-1`).
 */
export function resolveWholeRoomMultipleValidation(
  roomType: string,
  bedCount: number,
  rules?: Partial<RoomOccupancyRules> | null
): WholeRoomMultipleValidationResult {
  const tier = normalizeRoomTierKey(roomType)
  const label = ROOM_TIER_LABELS[tier]
  const minBeds = MIN_HOTEL_BEDS_BY_ROOM_TYPE[tier]

  const rawMultiple =
    tier === "double"
      ? rules?.doubleMultiple
      : tier === "triple"
        ? rules?.tripleMultiple
        : tier === "quad"
          ? rules?.quadMultiple
          : tier === "quint"
            ? rules?.quintMultiple
            : 1

  const requiredMultiple =
    typeof rawMultiple === "number" &&
    Number.isFinite(rawMultiple) &&
    rawMultiple >= 1
      ? Math.floor(rawMultiple)
      : 1

  const normalizedBeds = Number.isFinite(bedCount) ? Math.floor(bedCount) : 0

  if (normalizedBeds < minBeds) {
    return {
      valid: false,
      requiredMultiple,
      minBeds,
      message: `${label} rooms require at least ${minBeds} bed-occupying pilgrim${minBeds === 1 ? "" : "s"} (adults + children with bed).`,
    }
  }

  if (requiredMultiple > 1 && normalizedBeds % requiredMultiple !== 0) {
    const examples = [
      requiredMultiple,
      requiredMultiple * 2,
      requiredMultiple * 3,
    ].join(", ")
    return {
      valid: false,
      requiredMultiple,
      minBeds,
      message: `This vendor requires ${label} rooms to be booked in exact multiples of ${requiredMultiple} pilgrims (e.g., ${examples}).`,
    }
  }

  return {
    valid: true,
    requiredMultiple,
    minBeds,
    message: null,
  }
}
