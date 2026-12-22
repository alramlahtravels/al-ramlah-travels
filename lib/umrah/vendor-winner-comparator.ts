/**
 * Pure multi-vendor winner comparator, canonical flight-key normalizer, and
 * whole-room occupancy multiple validator (`Spec 0066`, `AC-1`).
 *
 * Intentionally contains ZERO database, React, Node, or server-only imports so
 * both Server Actions (`public-booking.ts`, `applications.ts`, `flight-matrix-engine.ts`)
 * and Client Components (booking drawer, detail showcase) share identical rules.
 */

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
  /** Accepted for caller ergonomics and intentionally excluded from the key (`EC-072`). */
  readonly durationDays?: number | null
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

function normalizeFlightCodeToken(raw: string | null | undefined): string {
  const compact = (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s\-:/._]+/g, "")
  if (!compact) return ""
  return compact.replace(
    /^([A-Z]{2}|[A-Z][0-9]|[0-9][A-Z])0+(\d.*)$/,
    "$1$2"
  )
}

function inferAirlinePrefixFromFlight(normFlight: string): string {
  const match = /^([A-Z]{2}|[A-Z][0-9]|[0-9][A-Z])\d/.exec(normFlight)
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
  if (cleaned === "direct") return 1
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
 * Strict Direct-Beats-Reseller + Lowest-Net Per-Tier Winner Comparator (`Spec 0066`, `AC-1`).
 *
 * Order:
 * 1. Open (`seatsRemaining > 0` or `land_only`, not `sold_out`) before sold-out.
 * 2. `live` before `backup_standby`, then `supplierTier` rank (`direct=1 < consolidator=2 < reseller=3`).
 * 3. `priorityRank` ASC (lower number = higher preference).
 * 4. Lowest verified positive internal `netByTier[tier]` ASC (only when BOTH are positive).
 * 5. Lowest positive `retailByTier[tier]` ASC.
 * 6. Higher `seatsRemaining` DESC.
 * 7. `isCurated === true` before `false`.
 * 8. Shorter Haram `distanceMeters` (`?? 999_999`) ASC.
 * 9. Stable `sourcePackageId.localeCompare`.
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

  if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank

  const aNet = toPositiveFinite(a.netByTier[tier])
  const bNet = toPositiveFinite(b.netByTier[tier])
  if (aNet !== null && bNet !== null && aNet !== bNet) {
    return aNet - bNet
  }

  const aRetail = toPositiveFinite(a.retailByTier[tier]) ?? Number.MAX_SAFE_INTEGER
  const bRetail = toPositiveFinite(b.retailByTier[tier]) ?? Number.MAX_SAFE_INTEGER
  if (aRetail !== bRetail) return aRetail - bRetail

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
 * Builds the normalized canonical flight deduplication key (`EC-072`):
 * `${gateway}:${arrival}:${outboundDate}:${returnDate || "OW"}:${airline}:${normOutbound}:${normReturn || "ANY"}:${packageMode}`
 *
 * Drops `durationDays` (resolving 20d vs 21d splits), normalizes flight numbers
 * (`"SV 735"` / `"SV-0735"` -> `"SV735"`), defaults arrival to `"JED"`, and
 * encodes missing return flight numbers as `"ANY"`.
 */
export function buildNormalizedCanonicalFlightKey(
  input: NormalizedCanonicalFlightKeyInput
): string {
  const packageMode = input.packageMode ?? "with_flight"
  if (packageMode !== "with_flight") return ""

  const gateway = input.gatewayCode.trim().toUpperCase()
  const outboundDate = (input.outboundDate ?? "").trim()
  const normOutbound = normalizeFlightCodeToken(input.outboundFlightNumber)
  if (!gateway || gateway === "KSA" || !outboundDate || !normOutbound) {
    return ""
  }

  const arrival = (input.arrivalAirportCode ?? "").trim().toUpperCase() || "JED"
  const returnDate = (input.returnDate ?? "").trim() || "OW"
  const airline =
    (input.airlineIataCode ?? "").trim().toUpperCase() ||
    inferAirlinePrefixFromFlight(normOutbound) ||
    "XX"
  const normReturn = normalizeFlightCodeToken(input.returnFlightNumber) || "ANY"

  return `${gateway}:${arrival}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${normReturn}:${packageMode}`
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
  if (parts.length !== 8) return null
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
    stem: `${gateway}:${arrival}:${outboundDate}:${returnDate}:${airline}:${normOutbound}:${packageMode}`,
    normReturn,
  }
}

/**
 * Checks whether two normalized canonical flight keys refer to the same physical
 * flight cluster, allowing `"ANY"` return-flight keys to match concrete return
 * flight keys sharing `(gateway, arrival, outboundDate, returnDate, airline, normOutbound, packageMode)`.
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
 * Builds a cluster mapping that folds any `"ANY"` return-flight key into the
 * single matching concrete-return cluster on the same 7-field stem. Ambiguous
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
