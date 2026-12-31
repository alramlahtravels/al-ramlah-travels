import crypto from "node:crypto"
import { cache } from "react"
import * as Sentry from "@sentry/nextjs"
import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseRoomOccupancyRulesJsonb,
  type FlightSegmentsJson,
} from "@/db/schema/jsonb-parsers"
import type { UmrahPackageMode } from "@/db/schema/shared-enums"
import type { MarkupMode } from "@/db/schema/suppliers"

type PackageTier = "economy" | "bronze" | "silver" | "gold" | "vip_5star"
import { createPublicCachedLoader } from "@/lib/cache/safe-unstable-cache"
import {
  inferCitySequenceFromStays,
  type CitySequence,
} from "@/lib/domain/date-chaining"
import { getCurrentInventoryRevision } from "@/lib/domain/inventory-revision"
import { supportsSupplierCommission } from "@/lib/domain/vendor-registry"
import {
  formatFlightBaggageAllowance,
  formatVendorHotelDistanceLabel,
  isCommissionableUpstreamPackage,
  normalizeHotelStarRating,
  sanitizeVendorFreeText,
} from "@/lib/domain/vendor-sync"
import { logger, serializeError } from "@/lib/logger"
import {
  buildFallbackGoogleMapsUrl,
  canonicalizeHotelName,
  sanitizeGoogleMapsUrl,
  type CanonicalHotelResult,
} from "@/lib/domain/hotel-canonical"
import {
  getTodayPktIso,
  sanitizePublicLocationNotes,
} from "@/lib/seo/public-queries"
import { PUBLIC_CACHE_TAGS } from "@/lib/seo/cache-tags"
import {
  normalizeRouteSlug,
  resolveAnyPakistanGatewayCity,
} from "@/lib/seo/slugs"
import {
  buildHonestFlightSector,
  formatHotelDisplayName,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"
import {
  ROOM_TIER_KEYS,
  buildCanonicalFlightClusterMap,
  buildNormalizedCanonicalFlightKey,
  compareVendorCandidatesForTier,
  isVendorCandidateOpen,
  resolveWholeRoomMultipleValidation,
  type PublicFlightHotelStayLegDto,
  type PublicTierWinnerAttributionDto as BasePublicTierWinnerAttributionDto,
  type RoomOccupancyRules,
  type RoomTierKey,
  type SupplierTierRankKey,
  type VendorCandidateOffer,
  type VisibilityModeKey,
} from "@/lib/umrah/vendor-winner-comparator"

export type HotelMealPlanType =
  | "room_only"
  | "breakfast"
  | "half_board"
  | "full_board"

export interface PublicTierWinnerAttributionDto
  extends BasePublicTierWinnerAttributionDto {
  makkahOrSimilar?: boolean
  madinahOrSimilar?: boolean
  hotelMealPlan?: HotelMealPlanType | null
}

export {
  resolveWholeRoomMultipleValidation,
  type PublicFlightHotelStayLegDto,
  type RoomOccupancyRules,
  type RoomTierKey,
}

export type UmrahDistanceBand =
  | "up_to_300m"
  | "300_to_600m"
  | "600m_to_1km"
  | "1_to_2km"
  | "over_2km"
  | "shuttle"
  | "unknown"

export type UmrahRoomTypeFilter =
  "any" | "sharing" | "quad" | "triple" | "double" | "quint"

export type UmrahRoomOccupancyKey =
  "sharing" | "quint" | "quad" | "triple" | "double"

export type UmrahDepartureTimeWindow =
  "night" | "morning" | "afternoon" | "evening"

export type UmrahBoardSort =
  "date_asc" | "price_asc" | "distance_asc" | "duration_asc"

export interface UmrahBoardFilterInput {
  departureCities: string[]
  dateWindow: string | null
  departureDateFrom: string | null
  departureDateTo: string | null
  roomType: UmrahRoomTypeFilter
  makkahDistanceBands: UmrahDistanceBand[]
  makkahRoads: string[]
  makkahHotels: string[]
  madinahDistanceBands: UmrahDistanceBand[]
  madinahRoads: string[]
  madinahHotels: string[]
  airlines: string[]
  arrivalAirports: string[]
  departureTimes: UmrahDepartureTimeWindow[]
  durations: number[]
  packageMode: "all" | "with_flight" | "land_only"
  hotelSearch: string
  maxPricePkr: number | null
  sort: UmrahBoardSort
  page: number
  pageSize: number
}

export interface PublicFlightHotelOptionDto {
  optionCode: string
  title: string
  makkahNights: number
  madinahNights: number
  makkahHotelName: string
  makkahStars: number | null
  makkahDistanceMeters: number | null
  makkahDistanceLabel: string
  makkahDistanceBand: UmrahDistanceBand
  makkahRoad: string | null
  makkahIsShuttle: boolean
  makkahHotelId?: string | null
  makkahHotelSlug?: string | null
  makkahHotelImageUrl?: string | null
  makkahHotelGalleryCount?: number
  makkahGoogleMapsUrl?: string | null
  madinahHotelName: string | null
  madinahStars: number | null
  madinahDistanceMeters: number | null
  madinahDistanceLabel: string | null
  madinahDistanceBand: UmrahDistanceBand | null
  madinahRoad: string | null
  madinahIsShuttle: boolean
  madinahHotelId?: string | null
  madinahHotelSlug?: string | null
  madinahHotelImageUrl?: string | null
  madinahHotelGalleryCount?: number
  madinahGoogleMapsUrl?: string | null
  orSimilar?: boolean
  makkahOrSimilar?: boolean
  madinahOrSimilar?: boolean
  stays?: PublicFlightHotelStayLegDto[]
  seatsRemaining?: number
  includesVisa?: boolean
  includesTransport?: boolean
  includesZiyarat?: boolean
  giftedInclusions?: string[]
  mealIncluded?: boolean | null
  hotelMealPlan?: HotelMealPlanType | null
  baggageAllowance?: string | null
  roomOccupancyRules?: RoomOccupancyRules
  tierWinners?: Partial<Record<RoomTierKey, PublicTierWinnerAttributionDto>>
  sourcePackageId?: string
  sourceDepartureId?: string | null
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  lowestPositivePricePkr: number | null
  lowestPositiveRoomType: UmrahRoomOccupancyKey | null
}

export interface PublicFlightGroupCardDto {
  packageId: string
  departureId: string | null
  slug: string
  batchCode: string | null
  title: string
  tier: PackageTier
  packageMode: "with_flight" | "land_only"
  durationDays: number
  makkahNights: number
  madinahNights: number
  gatewayCode: string
  gatewayCityName: string
  arrivalAirportCode: string | null
  returnAirportCode: string | null
  sectorSummary: string
  airlineName: string | null
  airlineIataCode: string | null
  airlineLogoUrl: string | null
  outboundFlightNumber: string | null
  outboundDate: string | null
  outboundDepartureTime: string | null
  outboundArrivalTime: string | null
  outboundTimeWindow: UmrahDepartureTimeWindow | null
  outboundArrivesNextDay?: boolean
  returnFlightNumber: string | null
  returnDate: string | null
  returnDepartureTime: string | null
  returnArrivalTime: string | null
  returnArrivesNextDay?: boolean
  baggageAllowance: string | null
  mealIncluded: boolean | null
  isDirect: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: FlightSegmentsJson | null
  seatsPlus?: boolean
  citySequence?: CitySequence | null
  seatsRemaining: number
  totalSeats: number
  departureStatus: "open" | "filling_fast" | "sold_out" | "land_only"
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions?: string[]
  hasOptionScopedGiftedInclusions?: boolean
  canonicalFlightKey?: string
  contributingPackageIds?: string[]
  totalOptionsCount: number
  matchingOptionsCount: number
  lowestMatchingPkr: number | null
  lowestMatchingRoomType: UmrahRoomOccupancyKey | null
  previewOption: PublicFlightHotelOptionDto | null
  closestMakkahMeters: number | null
  infantPricePkr: number
  isFeatured: boolean
}

export interface UmrahBoardFacetItem {
  value: string
  label: string
  count: number
}

export interface UmrahBoardDateStripItem {
  key: string
  label: string
  departureDate: string
  returnDate: string | null
  flightCount: number
  lowestPkr: number | null
}

export interface UmrahBoardResultDto {
  dateStrip: UmrahBoardDateStripItem[]
  facets: {
    departureCities: UmrahBoardFacetItem[]
    makkahDistanceBands: UmrahBoardFacetItem[]
    makkahRoads: UmrahBoardFacetItem[]
    makkahHotels: UmrahBoardFacetItem[]
    madinahDistanceBands: UmrahBoardFacetItem[]
    madinahRoads: UmrahBoardFacetItem[]
    madinahHotels: UmrahBoardFacetItem[]
    airlines: UmrahBoardFacetItem[]
    arrivalAirports: UmrahBoardFacetItem[]
    departureTimes: UmrahBoardFacetItem[]
    durations: UmrahBoardFacetItem[]
  }
  flights: PublicFlightGroupCardDto[]
  totalFlights: number
  totalMatchingCombinations: number
  totalAllFlights: number
  page: number
  pageSize: number
  hasMore: boolean
  updatedAtIso: string
}

export interface AdminFlightHotelOptionDto extends PublicFlightHotelOptionDto {
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  profitQuadPkr: number | null
  profitSharingPkr: number | null
}

export interface ServerResolvedBookingOptionPricing {
  packageId: string
  packageSlug: string
  packageTitle: string
  packageMode: "with_flight" | "land_only"
  durationDays: number
  makkahNights: number
  madinahNights: number
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions?: string[]
  mealIncluded?: boolean | null
  hotelMealPlan?: HotelMealPlanType | null
  baggageAllowance?: string | null
  arrivalAirportCode?: string | null
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: FlightSegmentsJson | null
  stays?: PublicFlightHotelStayLegDto[]
  citySequence?: CitySequence | null
  makkahOrSimilar?: boolean
  madinahOrSimilar?: boolean
  roomOccupancyRules?: RoomOccupancyRules
  supplierId: string | null
  airlineId: string | null
  departureId: string | null
  departureCityId: string | null
  batchCode: string | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  departureDate: string | null
  returnDate: string | null
  seatsRemaining: number | null
  optionCode: string
  makkahHotelName: string
  madinahHotelName: string | null
  roomType: UmrahRoomOccupancyKey
  unitRetailPkr: number
  unitNetPkr: number | null
  childWithoutBedRetailPkr: number
  childWithoutBedNetPkr: number | null
  infantRetailPkr: number
  infantNetPkr: number | null
}

interface HotelEntry {
  key: string
  name: string
  nameLower: string
  city: "makkah" | "madinah"
  stars: number | null
  distanceMeters: number | null
  distanceBand: UmrahDistanceBand
  road: string | null
  roadLower: string
  isShuttle: boolean
  searchTokenLower: string
  hotelId: string | null
  hotelSlug: string | null
  hotelImageUrl: string | null
  hotelGalleryCount: number
  googleMapsUrl: string | null
  hasExplicitGoogleMapsUrl: boolean
  canonicalKey: string
  normalizedAlias: string
}

interface InternalMatrixOption {
  publicDto: PublicFlightHotelOptionDto
  legacyPkgCode: string | null
  aliases?: string[]
  makkahHotelKey: string
  madinahHotelKey: string | null
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  searchTextLower: string
}

interface InternalFlightEntry {
  cardBase: Omit<
    PublicFlightGroupCardDto,
    | "matchingOptionsCount"
    | "lowestMatchingPkr"
    | "lowestMatchingRoomType"
    | "previewOption"
    | "closestMakkahMeters"
  >
  supplierId: string | null
  supplierTier: SupplierTierRankKey
  priorityRank: number
  visibilityMode: VisibilityModeKey
  roomOccupancyRules: RoomOccupancyRules
  mealIncludedRaw: boolean | null
  airlineId: string | null
  departureCityId: string | null
  isCurated: boolean
  sortOrder: number
  defaultLowestPkr: number | null
  defaultLowestNetPkr: number | null
  options: InternalMatrixOption[]
  optionByCode: Map<string, InternalMatrixOption>
}

interface BoardMatrixOption {
  packageId: string
  departureId: string | null
  rawRef: string
  optionCodeOverride?: string
  makkah: HotelEntry
  madinah: HotelEntry | null
  makkahNights: number
  madinahNights: number
  orSimilar: boolean
  makkahOrSimilar: boolean
  madinahOrSimilar: boolean
  stays?: PublicFlightHotelStayLegDto[]
  seatsRemaining: number
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions: string[]
  mealIncluded: boolean | null
  hotelMealPlan?: HotelMealPlanType | null
  baggageAllowance: string | null
  roomOccupancyRules: RoomOccupancyRules
  tierWinners?: Partial<Record<RoomTierKey, PublicTierWinnerAttributionDto>>
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  lowestPositivePricePkr: number | null
  lowestPositiveRoomType: UmrahRoomOccupancyKey | null
}

interface BoardFlightEntry {
  cardBase: InternalFlightEntry["cardBase"]
  supplierId: string | null
  supplierTier: SupplierTierRankKey
  priorityRank: number
  visibilityMode: VisibilityModeKey
  roomOccupancyRules: RoomOccupancyRules
  mealIncludedRaw: boolean | null
  airlineId: string | null
  departureCityId: string | null
  isCurated: boolean
  sortOrder: number
  options: BoardMatrixOption[]
  uniqueMakkahHotels: HotelEntry[]
  uniqueMadinahHotels: HotelEntry[]
  defaultPreviewOption: PublicFlightHotelOptionDto | null
  defaultLowestPkr: number | null
  defaultLowestNetPkr: number | null
  defaultLowestRoomType: UmrahRoomOccupancyKey | null
  defaultClosestMakkahMeters: number | null
}

interface FlightMatrixIndex {
  builtAtMs: number
  builtAtIso: string
  inventoryRevision?: number
  isSlimFallback?: boolean
  isDegradedFallback?: boolean
  hotelsByKey: Map<string, HotelEntry>
  flights: BoardFlightEntry[]
  contributingPkgIdsByPkgAndKey: Map<string, string[]>
  contributingPkgIdsBySlug: Map<string, string[]>
}

const CACHE_TTL_MS = 900_000
export const REVISION_CHECK_TTL_MS = 5_000
const FAILURE_BACKOFF_MS = 20_000
const MAX_BOARD_OPTIONS_PER_FLIGHT = 800

const DB_CONNECTION_EXHAUSTION_MSG_RE =
  /remaining connection slots|too many clients|connection terminated unexpectedly|timeout exceeded when trying to connect/i

export function isDbConnectionExhaustionError(error: unknown): boolean {
  const visited = new Set<unknown>()
  let current: unknown = error
  for (let depth = 0; depth < 8 && current !== null && current !== undefined; depth += 1) {
    if (typeof current !== "object" && typeof current !== "string") {
      break
    }
    if (typeof current === "object") {
      if (visited.has(current)) break
      visited.add(current)

      const record = current as {
        code?: unknown
        message?: unknown
        cause?: unknown
      }
      if (record.code === "53300" || record.code === 53300) {
        return true
      }
      if (
        typeof record.message === "string" &&
        DB_CONNECTION_EXHAUSTION_MSG_RE.test(record.message)
      ) {
        return true
      }
      current = record.cause
      continue
    }
    if (DB_CONNECTION_EXHAUSTION_MSG_RE.test(current)) {
      return true
    }
    break
  }
  return false
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const DISTANCE_BAND_ORDER: readonly UmrahDistanceBand[] = [
  "up_to_300m",
  "300_to_600m",
  "600m_to_1km",
  "1_to_2km",
  "over_2km",
  "shuttle",
  "unknown",
]

const DISTANCE_BAND_LABELS: Readonly<Record<UmrahDistanceBand, string>> = {
  up_to_300m: "0 – 300m (Steps to Haram)",
  "300_to_600m": "300 – 600m (Short Walk)",
  "600m_to_1km": "600m – 1 km (Walk)",
  "1_to_2km": "1 – 2 km",
  over_2km: "Over 2 km",
  shuttle: "24/7 Shuttle Service",
  unknown: "Distance Pending Confirmation",
}

const TIME_WINDOW_ORDER: readonly UmrahDepartureTimeWindow[] = [
  "night",
  "morning",
  "afternoon",
  "evening",
]

const TIME_WINDOW_LABELS: Readonly<Record<UmrahDepartureTimeWindow, string>> = {
  night: "Night (12 AM – 6 AM)",
  morning: "Morning (6 AM – 12 PM)",
  afternoon: "Afternoon (12 PM – 6 PM)",
  evening: "Evening (6 PM – 12 AM)",
}

interface SinglePackageCacheEntry {
  builtAtMs: number
  inventoryRevision: number
  entries: InternalFlightEntry[]
}

interface InventoryRevisionCheckState {
  value: number
  checkedAtMs: number
}

export interface InventoryRevisionCheckOptions {
  nowMs?: number
  force?: boolean
  readRevision?: () => Promise<number>
}

const globalForMatrix = globalThis as unknown as {
  __alRamlahFlightMatrixCache?: FlightMatrixIndex
  __alRamlahFlightMatrixIndexCache?: unknown
  __alRamlahFlightMatrixBuildPromise?: Promise<FlightMatrixIndex>
  __alRamlahFlightMatrixBuildRevision?: number
  __alRamlahSinglePackageCache?: Map<string, SinglePackageCacheEntry>
  __alRamlahSinglePackageInFlight?: Map<string, Promise<InternalFlightEntry[]>>
  __alRamlahFlightMatrixRevisionState?: InventoryRevisionCheckState
  __alRamlahFlightMatrixRevisionPromise?: Promise<number>
  __alRamlahFlightMatrixRevisionEpoch?: number
  __alRamlahFlightMatrixFailureBackoffUntilMs?: number
  __alRamlahFlightMatrixBackoffFallback?: FlightMatrixIndex
}

export function invalidateFlightMatrixCache(): void {
  globalForMatrix.__alRamlahFlightMatrixCache = undefined
  globalForMatrix.__alRamlahFlightMatrixIndexCache = undefined
  globalForMatrix.__alRamlahFlightMatrixBuildPromise = undefined
  globalForMatrix.__alRamlahFlightMatrixBuildRevision = undefined
  globalForMatrix.__alRamlahSinglePackageCache = undefined
  globalForMatrix.__alRamlahSinglePackageInFlight = undefined
  globalForMatrix.__alRamlahFlightMatrixRevisionState = undefined
  globalForMatrix.__alRamlahFlightMatrixRevisionPromise = undefined
  globalForMatrix.__alRamlahFlightMatrixFailureBackoffUntilMs = undefined
  globalForMatrix.__alRamlahFlightMatrixBackoffFallback = undefined
  globalForMatrix.__alRamlahFlightMatrixRevisionEpoch =
    (globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0) + 1
}

export const clearGlobalFlightMatrixCache = invalidateFlightMatrixCache

/**
 * Coalesces reads of `agency_settings.inventory_revision` to at most one PK query
 * per `REVISION_CHECK_TTL_MS` (`5s`) window per lambda, sharing the in-flight promise
 * across concurrent callers (`AC-4`).
 */
export async function getCoalescedInventoryRevision(
  options?: InventoryRevisionCheckOptions
): Promise<number> {
  const nowMs = options?.nowMs ?? Date.now()
  const force = options?.force === true
  const cachedState = globalForMatrix.__alRamlahFlightMatrixRevisionState

  if (
    !force &&
    cachedState &&
    nowMs - cachedState.checkedAtMs < REVISION_CHECK_TTL_MS
  ) {
    return cachedState.value
  }

  if (!force && globalForMatrix.__alRamlahFlightMatrixRevisionPromise) {
    return globalForMatrix.__alRamlahFlightMatrixRevisionPromise
  }

  const epochAtStart = globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0
  const reader =
    options?.readRevision ?? (() => getCurrentInventoryRevision(db))

  let rawPromise: Promise<number>
  try {
    rawPromise = reader()
  } catch (err) {
    rawPromise = Promise.reject(err)
  }

  const revisionPromise = rawPromise
    .then((rev) => {
      const normalizedRev = Number.isFinite(rev) ? Number(rev) : 1
      if (
        (globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0) ===
        epochAtStart
      ) {
        globalForMatrix.__alRamlahFlightMatrixRevisionState = {
          value: normalizedRev,
          checkedAtMs: nowMs,
        }
      }
      if (
        globalForMatrix.__alRamlahFlightMatrixRevisionPromise === revisionPromise
      ) {
        globalForMatrix.__alRamlahFlightMatrixRevisionPromise = undefined
      }
      return normalizedRev
    })
    .catch((err) => {
      if (!shouldSuppressOfflineBuildOrTestLog(err)) {
        logger.warn("umrah_flight_matrix_revision_check_failed", {
          error: serializeError(err),
        })
      }
      const fallbackRev =
        cachedState?.value ??
        globalForMatrix.__alRamlahFlightMatrixCache?.inventoryRevision ??
        1
      if (
        (globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0) ===
        epochAtStart
      ) {
        const COLD_FAILURE_BACKOFF_MS = 500
        globalForMatrix.__alRamlahFlightMatrixRevisionState = {
          value: fallbackRev,
          checkedAtMs: cachedState
            ? nowMs
            : nowMs - (REVISION_CHECK_TTL_MS - COLD_FAILURE_BACKOFF_MS),
        }
      }
      if (
        globalForMatrix.__alRamlahFlightMatrixRevisionPromise === revisionPromise
      ) {
        globalForMatrix.__alRamlahFlightMatrixRevisionPromise = undefined
      }
      return fallbackRev
    })

  globalForMatrix.__alRamlahFlightMatrixRevisionPromise = revisionPromise
  return revisionPromise
}

export function classifyUmrahDistanceBand(
  distanceMeters: number | null | undefined,
  isShuttle: boolean
): UmrahDistanceBand {
  if (isShuttle) {
    return "shuttle"
  }
  if (
    distanceMeters === null ||
    distanceMeters === undefined ||
    !Number.isFinite(distanceMeters)
  ) {
    return "unknown"
  }
  const m = Math.max(0, Math.round(distanceMeters))
  if (m <= 300) return "up_to_300m"
  if (m <= 600) return "300_to_600m"
  if (m <= 1000) return "600m_to_1km"
  if (m <= 2000) return "1_to_2km"
  return "over_2km"
}

export const classifyDistanceBand = classifyUmrahDistanceBand

export function buildOptionCode(packageId: string, rawKey: string): string {
  const hex = crypto
    .createHash("sha256")
    .update(`${packageId}:${rawKey}`)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase()
  return `OPT-${hex}`
}

function parseMinutesFromTimeString(
  raw: string | null | undefined
): number | null {
  if (!raw) return null
  const trimmed = raw.trim()
  const amPmMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(trimmed)
  if (amPmMatch) {
    let hh = Number.parseInt(amPmMatch[1]!, 10)
    const mm = Number.parseInt(amPmMatch[2]!, 10)
    const period = amPmMatch[3]!.toUpperCase()
    if (period === "PM" && hh < 12) hh += 12
    if (period === "AM" && hh === 12) hh = 0
    if (hh >= 0 && hh < 24 && mm >= 0 && mm < 60) {
      return hh * 60 + mm
    }
  }
  const h24Match = /\b(\d{1,2}):(\d{2})\b/.exec(trimmed)
  if (h24Match) {
    const hh = Number.parseInt(h24Match[1]!, 10)
    const mm = Number.parseInt(h24Match[2]!, 10)
    if (hh >= 0 && hh < 24 && mm >= 0 && mm < 60) {
      return hh * 60 + mm
    }
  }
  return null
}

function classifyTimeWindow(
  rawTime: string | null | undefined
): UmrahDepartureTimeWindow | null {
  const mins = parseMinutesFromTimeString(rawTime)
  if (mins === null) return null
  const hour = Math.floor(mins / 60)
  if (hour < 6) return "night"
  if (hour < 12) return "morning"
  if (hour < 18) return "afternoon"
  return "evening"
}

function toNonNegInt(val: unknown): number {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
    return 0
  }
  return Math.round(val)
}

function toTrimmedStringOrNull(val: unknown): string | null {
  if (typeof val !== "string") return null
  const t = val.trim()
  return t || null
}

function computeLowestOptionPrice(prices: {
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
}): {
  lowestPositivePricePkr: number | null
  lowestPositiveRoomType: UmrahRoomOccupancyKey | null
} {
  const entries: Array<[UmrahRoomOccupancyKey, number]> = [
    ["sharing", prices.sharingPricePkr],
    ["quint", prices.quintPricePkr],
    ["quad", prices.quadPricePkr],
    ["triple", prices.triplePricePkr],
    ["double", prices.doublePricePkr],
  ]

  let bestPrice = Number.MAX_SAFE_INTEGER
  let bestRoom: UmrahRoomOccupancyKey | null = null
  for (const [room, val] of entries) {
    if (val > 0 && val < bestPrice) {
      bestPrice = val
      bestRoom = room
    }
  }
  return {
    lowestPositivePricePkr: bestRoom ? bestPrice : null,
    lowestPositiveRoomType: bestRoom,
  }
}

function getOptionPriceForRoom(
  opt: PublicFlightHotelOptionDto,
  roomType: UmrahRoomTypeFilter
): number | null {
  if (roomType === "any") {
    return opt.lowestPositivePricePkr
  }
  const raw =
    roomType === "sharing"
      ? opt.sharingPricePkr
      : roomType === "quint"
        ? opt.quintPricePkr
        : roomType === "quad"
          ? opt.quadPricePkr
          : roomType === "triple"
            ? opt.triplePricePkr
            : opt.doublePricePkr
  return raw > 0 ? raw : null
}

interface RawOutboundFlightShape {
  flightNumber?: unknown
  departureDate?: unknown
  departureTime?: unknown
  arrivalTime?: unknown
  arrivesNextDay?: unknown
  baggage?: unknown
  mealIncluded?: unknown
  isDirect?: unknown
}


interface RawSyncPackagePayloadShape {
  vendorExternalRef?: unknown
  upstreamSource?: unknown
  packageMode?: unknown
  gatewayCode?: unknown
  arrivalAirportCode?: unknown
  returnAirportCode?: unknown
  sectorSummary?: unknown
  airlineName?: unknown
  airlineIataCode?: unknown
  outboundFlight?: unknown
  returnFlight?: unknown
  makkahHotel?: unknown
  madinahHotel?: unknown
  stays?: unknown
  trueNetPkr?: unknown
  giftedInclusions?: unknown
  hotelOptions?: unknown
  hotelOptionsCount?: unknown
  compactHotels?: unknown
  compactOptions?: unknown
  commissionNormalizedPkr?: unknown
  pricingModel?: unknown
  portalMeta?: unknown
}

interface SlimMatrixHotelAliasRow {
  hotelId: string
  city: "makkah" | "madinah"
  normalizedAlias: string
}

interface CanonicalHotelLookupRecord {
  id: string
  name: string
  slug: string | null
  city: "makkah" | "madinah"
  canonicalKey: string
  stars: number | null
  distanceMeters: number | null
  road: string | null
  isShuttle: boolean
  imageUrl: string | null
  galleryCount: number
  googleMapsUrl: string | null
  isVerified: boolean
}

interface CanonicalHotelLookupMaps {
  byId: Map<string, CanonicalHotelLookupRecord>
  byCityKey: Map<string, CanonicalHotelLookupRecord>
  byCityAlias: Map<string, CanonicalHotelLookupRecord>
  canonicalMemo: Map<string, CanonicalHotelResult>
}

function buildVerifiedHotelSlug(hotelName: string): string | null {
  const formatted = formatHotelDisplayName(hotelName)
  return (
    normalizeRouteSlug(formatted, 100) ||
    normalizeRouteSlug(hotelName, 100) ||
    null
  )
}

function getMemoizedCanonicalHotel(
  city: "makkah" | "madinah",
  rawName: string,
  memo?: Map<string, CanonicalHotelResult>
): CanonicalHotelResult {
  const cacheKey = `${city}::${rawName}`
  if (memo) {
    const hit = memo.get(cacheKey)
    if (hit) return hit
  }
  const computed = canonicalizeHotelName(city, rawName)
  memo?.set(cacheKey, computed)
  return computed
}

function buildCanonicalHotelLookupMaps(
  hotelRows: readonly SlimMatrixHotelRow[],
  aliasRows: readonly SlimMatrixHotelAliasRow[] = []
): {
  hotelsByKey: Map<string, HotelEntry>
  hotelById: Map<string, HotelEntry>
  lookup: CanonicalHotelLookupMaps
} {
  const byId = new Map<string, CanonicalHotelLookupRecord>()
  const byCityKey = new Map<string, CanonicalHotelLookupRecord>()
  const byCityAlias = new Map<string, CanonicalHotelLookupRecord>()
  const canonicalMemo = new Map<string, CanonicalHotelResult>()

  const preferVerifiedPut = (
    map: Map<string, CanonicalHotelLookupRecord>,
    key: string,
    rec: CanonicalHotelLookupRecord
  ): void => {
    if (!key) return
    const existing = map.get(key)
    if (!existing || (!existing.isVerified && rec.isVerified)) {
      map.set(key, rec)
    }
  }

  for (const h of hotelRows) {
    const cleanRoad = sanitizePublicLocationNotes(h.locationNotes)
    const canonical = getMemoizedCanonicalHotel(h.city, h.name, canonicalMemo)
    const storedCanonicalKey =
      (typeof h.canonicalKey === "string" ? h.canonicalKey.trim() : "") ||
      canonical.canonicalKey
    const isVerified = h.isVerified === true
    const cleanImageUrl =
      isVerified && typeof h.imageUrl === "string" && h.imageUrl.trim()
        ? h.imageUrl.trim()
        : null
    const galleryCount =
      isVerified && Array.isArray(h.galleryUrls)
        ? h.galleryUrls.filter(
            (u) => typeof u === "string" && u.trim().length > 0
          ).length
        : 0
    const rec: CanonicalHotelLookupRecord = {
      id: h.id,
      name: h.name,
      slug: isVerified ? buildVerifiedHotelSlug(h.name) : null,
      city: h.city,
      canonicalKey: storedCanonicalKey,
      stars: normalizeHotelStarRating(h.starRating),
      distanceMeters: h.distanceMeters,
      road: cleanRoad,
      isShuttle: h.accessType === "shuttle",
      imageUrl: cleanImageUrl,
      galleryCount,
      googleMapsUrl: sanitizeGoogleMapsUrl(h.googleMapsUrl),
      isVerified,
    }
    byId.set(h.id, rec)
    if (storedCanonicalKey) {
      preferVerifiedPut(byCityKey, `${h.city}::${storedCanonicalKey}`, rec)
    }
    if (canonical.canonicalKey && canonical.canonicalKey !== storedCanonicalKey) {
      preferVerifiedPut(byCityKey, `${h.city}::${canonical.canonicalKey}`, rec)
    }
    if (canonical.normalizedAlias) {
      preferVerifiedPut(
        byCityAlias,
        `${h.city}::${canonical.normalizedAlias}`,
        rec
      )
    }
    const lowerName = h.name.trim().toLowerCase()
    if (lowerName) {
      preferVerifiedPut(byCityAlias, `${h.city}::${lowerName}`, rec)
    }
  }

  for (const alias of aliasRows) {
    const rec = byId.get(alias.hotelId)
    const normalizedAlias = alias.normalizedAlias.trim().toLowerCase()
    if (rec && normalizedAlias) {
      preferVerifiedPut(
        byCityAlias,
        `${alias.city}::${normalizedAlias}`,
        rec
      )
    }
  }

  const lookup: CanonicalHotelLookupMaps = {
    byId,
    byCityKey,
    byCityAlias,
    canonicalMemo,
  }
  const hotelsByKey = new Map<string, HotelEntry>()
  const hotelById = new Map<string, HotelEntry>()
  for (const h of hotelRows) {
    const rec = byId.get(h.id)
    const entry = registerHotelEntry(
      hotelsByKey,
      {
        name: h.name,
        city: h.city,
        stars: rec?.stars ?? normalizeHotelStarRating(h.starRating),
        distanceMeters: h.distanceMeters,
        road: rec?.road ?? sanitizePublicLocationNotes(h.locationNotes),
        isShuttle: h.accessType === "shuttle",
        explicitHotelId: h.id,
        rawGoogleMapsUrl: h.googleMapsUrl ?? null,
      },
      lookup
    )
    hotelById.set(h.id, entry)
  }

  return { hotelsByKey, hotelById, lookup }
}

function resolveCanonicalHotelMatch(
  lookup: CanonicalHotelLookupMaps | undefined,
  city: "makkah" | "madinah",
  rawName: string,
  explicitHotelId?: string | null
): {
  canonical: CanonicalHotelResult
  matched: CanonicalHotelLookupRecord | null
} {
  const canonical = getMemoizedCanonicalHotel(
    city,
    rawName,
    lookup?.canonicalMemo
  )
  if (!lookup) {
    return { canonical, matched: null }
  }
  if (explicitHotelId) {
    const direct = lookup.byId.get(explicitHotelId)
    if (direct) {
      return { canonical, matched: direct }
    }
  }
  if (!canonical.isPlaceholder) {
    if (canonical.normalizedAlias) {
      const aliasHit = lookup.byCityAlias.get(
        `${city}::${canonical.normalizedAlias}`
      )
      if (aliasHit) return { canonical, matched: aliasHit }
    }
    if (canonical.canonicalKey) {
      const keyAliasHit = lookup.byCityAlias.get(
        `${city}::${canonical.canonicalKey}`
      )
      if (keyAliasHit) return { canonical, matched: keyAliasHit }
      const keyHit = lookup.byCityKey.get(`${city}::${canonical.canonicalKey}`)
      if (keyHit) return { canonical, matched: keyHit }
    }
  }
  const lowerHit = lookup.byCityAlias.get(
    `${city}::${rawName.trim().toLowerCase()}`
  )
  return { canonical, matched: lowerHit ?? null }
}

function sanitizeCardGiftedInclusions(
  pkgGifted: unknown,
  syncGifted: unknown
): string[] {
  const rawList =
    Array.isArray(pkgGifted) && pkgGifted.length > 0
      ? pkgGifted
      : Array.isArray(syncGifted)
        ? syncGifted
        : []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of rawList) {
    if (typeof item !== "string") continue
    const cleaned = (sanitizeVendorFreeText(item) || item).trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned.slice(0, 160))
    if (out.length >= 20) break
  }
  return out
}

const LEGACY_DEFAULT_BAGGAGE_RE =
  /^23\s*-?\s*kg\s*outbound\s*\/\s*46\s*-?\s*kg\s*return$/i

function normalizeSupplierTierRank(
  raw: string | null | undefined
): SupplierTierRankKey {
  const cleaned = (raw ?? "").trim().toLowerCase()
  if (cleaned === "consolidator") return "consolidator"
  if (cleaned === "reseller") return "reseller"
  return "direct"
}


function normalizeSupplierPriorityRank(raw: number | null | undefined): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 1
    ? Math.floor(raw)
    : 100
}

function resolveSafeRoomOccupancyRules(raw: unknown): RoomOccupancyRules {
  const parsed = parseRoomOccupancyRulesJsonb(raw)
  return {
    doubleMultiple: parsed.doubleMultiple,
    tripleMultiple: parsed.tripleMultiple,
    quadMultiple: parsed.quadMultiple,
    quintMultiple: parsed.quintMultiple,
  }
}

function resolveAuthoritativeBaggageAllowance(params: {
  depBaggageAllowance: string | null | undefined
  outboundBaggageKg?: number | null
  returnBaggageKg?: number | null
  syncOutboundBaggage?: string | null | undefined
  syncReturnBaggage?: string | null | undefined
}): string | null {
  const syncFormatted = formatFlightBaggageAllowance(
    params.syncOutboundBaggage,
    params.syncReturnBaggage
  )
  if (syncFormatted) {
    return syncFormatted
  }
  const outKg =
    typeof params.outboundBaggageKg === "number" &&
    Number.isFinite(params.outboundBaggageKg) &&
    params.outboundBaggageKg >= 0
      ? Math.round(params.outboundBaggageKg)
      : null
  const retKg =
    typeof params.returnBaggageKg === "number" &&
    Number.isFinite(params.returnBaggageKg) &&
    params.returnBaggageKg >= 0
      ? Math.round(params.returnBaggageKg)
      : null
  if (outKg !== null || retKg !== null) {
    return formatFlightBaggageAllowance(
      outKg !== null ? `${outKg} KG` : null,
      retKg !== null ? `${retKg} KG` : null
    )
  }
  const rawDep = toTrimmedStringOrNull(params.depBaggageAllowance)
  if (!rawDep || LEGACY_DEFAULT_BAGGAGE_RE.test(rawDep)) {
    return null
  }
  return sanitizeVendorFreeText(rawDep) || rawDep
}

function resolveDepartureRoutingAndStops(params: {
  packageMode: UmrahPackageMode
  gatewayCode: string
  arrivalAirportCode: string | null
  isRoundTrip: boolean
  dep: SlimMatrixDepartureRow | null
  syncOutbound: RawOutboundFlightShape | null
  syncSectorSummary?: string | null
  airlineIsDirectAvailable?: boolean | null
}): {
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  segments: FlightSegmentsJson | null
  sectorSummary: string
} {
  const segments = parseFlightSegmentsJsonb(params.dep?.segmentsJson)
  const viaAirportCode =
    toTrimmedStringOrNull(params.dep?.viaAirportCode)?.toUpperCase() ?? null
  const stopsCount =
    typeof params.dep?.stopsCount === "number" &&
    Number.isFinite(params.dep.stopsCount) &&
    params.dep.stopsCount > 0
      ? Math.round(params.dep.stopsCount)
      : params.dep?.isDirect === false ||
          params.syncOutbound?.isDirect === false ||
          Boolean(viaAirportCode)
        ? 1
        : 0
  const isDirect =
    typeof params.dep?.isDirect === "boolean"
      ? params.dep.isDirect && stopsCount === 0
      : stopsCount > 0
        ? false
        : params.syncOutbound?.isDirect !== undefined
          ? params.syncOutbound.isDirect === true
          : (params.airlineIsDirectAvailable ?? true)

  if (params.packageMode === "land_only") {
    const rawLand =
      toTrimmedStringOrNull(params.dep?.routingNote) ??
      toTrimmedStringOrNull(params.syncSectorSummary) ??
      "Land-Only Hotel & Ground Arrangement"
    return {
      isDirect: true,
      stopsCount: 0,
      viaAirportCode: null,
      segments: null,
      sectorSummary: sanitizeVendorFreeText(rawLand) || rawLand,
    }
  }

  const rawExplicit =
    toTrimmedStringOrNull(params.dep?.routingNote) ??
    toTrimmedStringOrNull(params.syncSectorSummary)
  const needsViaPreservation =
    !isDirect &&
    Boolean(viaAirportCode) &&
    (!rawExplicit ||
      !rawExplicit.toUpperCase().includes(viaAirportCode!.toUpperCase()))

  const computedSector =
    buildHonestFlightSector({
      originCode: params.gatewayCode,
      destinationCode: params.arrivalAirportCode ?? "JED",
      isRoundTrip: params.isRoundTrip,
      isDirect,
      stopsCount,
      viaAirportCode,
      segments,
      fallbackSector: rawExplicit,
    }) ?? `${params.gatewayCode}-${params.arrivalAirportCode ?? "JED"}`
  const rawSectorSummary =
    rawExplicit && !needsViaPreservation ? rawExplicit : computedSector
  const sectorSummary =
    sanitizeVendorFreeText(rawSectorSummary) || rawSectorSummary

  return {
    isDirect,
    stopsCount,
    viaAirportCode,
    segments,
    sectorSummary,
  }
}

function computeCanonicalFlightKey(card: {
  packageMode: "with_flight" | "land_only"
  gatewayCode: string
  arrivalAirportCode?: string | null
  outboundDate: string | null
  returnDate: string | null
  airlineIataCode?: string | null
  outboundFlightNumber: string | null
  returnFlightNumber?: string | null
  stopsCount?: number | null
  viaAirportCode?: string | null
}): string | undefined {
  if (card.packageMode !== "with_flight") return undefined
  const key = buildNormalizedCanonicalFlightKey({
    gatewayCode: card.gatewayCode,
    arrivalAirportCode: card.arrivalAirportCode ?? "JED",
    outboundDate: card.outboundDate,
    returnDate: card.returnDate,
    airlineIataCode: card.airlineIataCode ?? null,
    outboundFlightNumber: card.outboundFlightNumber,
    returnFlightNumber: card.returnFlightNumber ?? null,
    packageMode: "with_flight",
    stopsCount: card.stopsCount ?? 0,
    viaAirportCode: card.viaAirportCode ?? null,
  })
  return key || undefined
}

function buildCanonicalOptionPairKey(input: {
  makkahHotelName: string
  madinahHotelName: string | null
  makkahNights: number
  madinahNights: number
  stayLegCount?: number
  stays?: readonly PublicFlightHotelStayLegDto[]
}): string {
  const makkahKey =
    canonicalizeHotelName("makkah", input.makkahHotelName).canonicalKey ||
    input.makkahHotelName.trim().toLowerCase()
  const madinahKey = input.madinahHotelName
    ? canonicalizeHotelName("madinah", input.madinahHotelName).canonicalKey ||
      input.madinahHotelName.trim().toLowerCase()
    : "none"
  const legCount =
    typeof input.stayLegCount === "number" && input.stayLegCount > 0
      ? input.stayLegCount
      : input.stays && input.stays.length > 0
        ? input.stays.length
        : input.madinahHotelName
          ? 2
          : 1
  const baseKey = `${makkahKey}|${madinahKey}|${input.makkahNights}|${input.madinahNights}|${legCount}`
  if (input.stays && input.stays.length >= 2) {
    const isDefaultTwoLegOrder =
      input.stays.length === 2 &&
      input.stays[0]?.city === "makkah" &&
      input.stays[1]?.city === "madinah"
    if (!isDefaultTwoLegOrder) {
      const legSignature = input.stays
        .map((leg) => {
          const legHotelKey =
            canonicalizeHotelName(leg.city, leg.hotelName).canonicalKey ||
            leg.hotelName.trim().toLowerCase()
          return `${leg.city}:${legHotelKey}:${leg.nights}`
        })
        .join(">")
      return `${baseKey}|${legSignature}`
    }
  }
  return baseKey
}

function computeLowestOptionNetPkr(options: ReadonlyArray<{
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
}>): number | null {
  let best: number | null = null
  for (const opt of options) {
    for (const val of [
      opt.netSharingPkr,
      opt.netQuintPkr,
      opt.netQuadPkr,
      opt.netTriplePkr,
      opt.netDoublePkr,
    ]) {
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        if (best === null || val < best) {
          best = val
        }
      }
    }
  }
  return best
}

interface PrimaryComparableFlightEntry {
  cardBase: Pick<
    PublicFlightGroupCardDto,
    "packageId" | "departureId" | "departureStatus" | "seatsRemaining"
  >
  supplierTier: SupplierTierRankKey
  priorityRank: number
  visibilityMode: VisibilityModeKey
  isCurated: boolean
  sortOrder: number
  defaultLowestPkr: number | null
  defaultLowestNetPkr: number | null
  defaultClosestMakkahMeters?: number | null
}

function compareFlightEntriesPrimary(
  a: PrimaryComparableFlightEntry,
  b: PrimaryComparableFlightEntry
): number {
  const sharedTier: RoomTierKey = "sharing"
  const cmp = compareVendorCandidatesForTier(
    {
      sourcePackageId: a.cardBase.packageId,
      sourceDepartureId: a.cardBase.departureId,
      optionCode: a.cardBase.packageId,
      supplierTier: a.supplierTier,
      priorityRank: a.priorityRank,
      visibilityMode: a.visibilityMode,
      departureStatus: a.cardBase.departureStatus,
      seatsRemaining: a.cardBase.seatsRemaining,
      netByTier: { [sharedTier]: a.defaultLowestNetPkr },
      retailByTier: { [sharedTier]: a.defaultLowestPkr },
      isCurated: a.isCurated,
      distanceMeters: a.defaultClosestMakkahMeters ?? null,
    },
    {
      sourcePackageId: b.cardBase.packageId,
      sourceDepartureId: b.cardBase.departureId,
      optionCode: b.cardBase.packageId,
      supplierTier: b.supplierTier,
      priorityRank: b.priorityRank,
      visibilityMode: b.visibilityMode,
      departureStatus: b.cardBase.departureStatus,
      seatsRemaining: b.cardBase.seatsRemaining,
      netByTier: { [sharedTier]: b.defaultLowestNetPkr },
      retailByTier: { [sharedTier]: b.defaultLowestPkr },
      isCurated: b.isCurated,
      distanceMeters: b.defaultClosestMakkahMeters ?? null,
    },
    sharedTier
  )
  if (cmp !== 0) return cmp
  return a.sortOrder - b.sortOrder
}

function filterActiveStandbyMembers<
  T extends Pick<PrimaryComparableFlightEntry, "cardBase" | "visibilityMode">,
>(group: readonly T[]): T[] {
  const hasOpenLive = group.some(
    (member) =>
      member.visibilityMode === "live" &&
      isVendorCandidateOpen({
        departureStatus: member.cardBase.departureStatus,
        seatsRemaining: member.cardBase.seatsRemaining,
      })
  )
  if (!hasOpenLive) {
    return [...group]
  }
  return group.filter((member) => member.visibilityMode === "live")
}

interface TierMergeCandidate<TOption> {
  option: TOption
  offer: VendorCandidateOffer
  attribution: Omit<PublicTierWinnerAttributionDto, "retailPkr">
}

interface MergedTierResult<TOption> {
  leadOption: TOption
  prices: {
    sharingPricePkr: number
    quintPricePkr: number
    quadPricePkr: number
    triplePricePkr: number
    doublePricePkr: number
    lowestPositivePricePkr: number | null
    lowestPositiveRoomType: UmrahRoomOccupancyKey | null
  }
  tierWinners?: Partial<Record<RoomTierKey, PublicTierWinnerAttributionDto>>
}

function mergeOptionCandidatesByTier<TOption>(
  candidates: readonly TierMergeCandidate<TOption>[]
): MergedTierResult<TOption> {
  const first = candidates[0]!
  if (candidates.length === 1) {
    const prices = {
      sharingPricePkr: toNonNegInt(first.offer.retailByTier.sharing),
      quintPricePkr: toNonNegInt(first.offer.retailByTier.quint),
      quadPricePkr: toNonNegInt(first.offer.retailByTier.quad),
      triplePricePkr: toNonNegInt(first.offer.retailByTier.triple),
      doublePricePkr: toNonNegInt(first.offer.retailByTier.double),
    }
    return {
      leadOption: first.option,
      prices: { ...prices, ...computeLowestOptionPrice(prices) },
    }
  }

  const winningByTier: Partial<Record<RoomTierKey, TierMergeCandidate<TOption>>> =
    {}
  for (const tier of ROOM_TIER_KEYS) {
    const priced = candidates.filter(
      (c) => (c.offer.retailByTier[tier] ?? 0) > 0
    )
    if (priced.length === 0) continue
    priced.sort((a, b) => compareVendorCandidatesForTier(a.offer, b.offer, tier))
    winningByTier[tier] = priced[0]!
  }

  const pricedTierEntries = ROOM_TIER_KEYS.map((tier) => ({
    tier,
    winner: winningByTier[tier],
  })).filter(
    (
      entry
    ): entry is { tier: RoomTierKey; winner: TierMergeCandidate<TOption> } =>
      Boolean(entry.winner)
  )

  let lead: TierMergeCandidate<TOption>
  if (pricedTierEntries.length === 0) {
    const sortedFallback = [...candidates].sort((a, b) =>
      compareVendorCandidatesForTier(a.offer, b.offer, "sharing")
    )
    lead = sortedFallback[0]!
  } else {
    const uniqueWinners: TierMergeCandidate<TOption>[] = []
    const seenWinnerKeys = new Set<string>()
    for (const { winner } of pricedTierEntries) {
      const k = `${winner.offer.sourcePackageId}|${winner.offer.sourceDepartureId ?? ""}|${winner.offer.optionCode}`
      if (!seenWinnerKeys.has(k)) {
        seenWinnerKeys.add(k)
        uniqueWinners.push(winner)
      }
    }
    const minNetForCandidate = (c: TierMergeCandidate<TOption>): number | null => {
      let best: number | null = null
      for (const t of ROOM_TIER_KEYS) {
        const v = c.offer.netByTier[t]
        if (typeof v === "number" && Number.isFinite(v) && v > 0) {
          if (best === null || v < best) best = v
        }
      }
      return best
    }
    const minRetailForCandidate = (c: TierMergeCandidate<TOption>): number | null => {
      let best: number | null = null
      for (const t of ROOM_TIER_KEYS) {
        const v = c.offer.retailByTier[t]
        if (typeof v === "number" && Number.isFinite(v) && v > 0) {
          if (best === null || v < best) best = v
        }
      }
      return best
    }
    uniqueWinners.sort((a, b) =>
      compareVendorCandidatesForTier(
        {
          ...a.offer,
          netByTier: { sharing: minNetForCandidate(a) },
          retailByTier: { sharing: minRetailForCandidate(a) },
        },
        {
          ...b.offer,
          netByTier: { sharing: minNetForCandidate(b) },
          retailByTier: { sharing: minRetailForCandidate(b) },
        },
        "sharing"
      )
    )
    lead = uniqueWinners[0]!
  }

  const prices = {
    sharingPricePkr: toNonNegInt(
      winningByTier.sharing?.offer.retailByTier.sharing
    ),
    quintPricePkr: toNonNegInt(winningByTier.quint?.offer.retailByTier.quint),
    quadPricePkr: toNonNegInt(winningByTier.quad?.offer.retailByTier.quad),
    triplePricePkr: toNonNegInt(winningByTier.triple?.offer.retailByTier.triple),
    doublePricePkr: toNonNegInt(winningByTier.double?.offer.retailByTier.double),
  }

  const hasSplitWinner = pricedTierEntries.some(
    ({ winner }) =>
      winner.offer.sourcePackageId !== lead.offer.sourcePackageId ||
      winner.offer.sourceDepartureId !== lead.offer.sourceDepartureId ||
      winner.offer.optionCode !== lead.offer.optionCode
  )

  let tierWinners:
    | Partial<Record<RoomTierKey, PublicTierWinnerAttributionDto>>
    | undefined
  if (hasSplitWinner) {
    tierWinners = {}
    for (const { tier, winner } of pricedTierEntries) {
      const retailPkr = toNonNegInt(winner.offer.retailByTier[tier])
      if (retailPkr <= 0) continue
      tierWinners[tier] = {
        ...winner.attribution,
        retailPkr,
      }
    }
  }

  return {
    leadOption: lead.option,
    prices: { ...prices, ...computeLowestOptionPrice(prices) },
    ...(tierWinners ? { tierWinners } : {}),
  }
}

function computeHasOptionScopedGiftedInclusions(
  options: ReadonlyArray<{
    includesZiyarat?: boolean
    giftedInclusions?: readonly string[]
    tierWinners?: Partial<Record<RoomTierKey, PublicTierWinnerAttributionDto>>
  }>
): boolean {
  let someHaveGifts = false
  let someLackGifts = false
  let someHaveZiyarat = false
  let someLackZiyarat = false
  for (const opt of options) {
    if ((opt.giftedInclusions?.length ?? 0) > 0) {
      someHaveGifts = true
    } else {
      someLackGifts = true
    }
    if (typeof opt.includesZiyarat === "boolean") {
      if (opt.includesZiyarat) {
        someHaveZiyarat = true
      } else {
        someLackZiyarat = true
      }
    }
    if (opt.tierWinners) {
      for (const tw of Object.values(opt.tierWinners)) {
        if (!tw) continue
        if (tw.giftedInclusions.length > 0) {
          someHaveGifts = true
        } else {
          someLackGifts = true
        }
        if (tw.includesZiyarat) {
          someHaveZiyarat = true
        } else {
          someLackZiyarat = true
        }
      }
    }
    if (
      (someHaveGifts && someLackGifts) ||
      (someHaveZiyarat && someLackZiyarat)
    ) {
      return true
    }
  }
  return false
}

function registerHotelEntry(
  hotelsByKey: Map<string, HotelEntry>,
  input: {
    name: string
    city: "makkah" | "madinah"
    stars: number | null
    distanceMeters: number | null
    road: string | null
    isShuttle: boolean
    explicitHotelId?: string | null
    rawGoogleMapsUrl?: string | null
  },
  lookup?: CanonicalHotelLookupMaps
): HotelEntry {
  const cleanName = (sanitizeVendorFreeText(input.name) || input.name).trim()
  const nameLower = cleanName.toLowerCase()
  const key = `${input.city}::${nameLower}`
  const existing = hotelsByKey.get(key)
  const { canonical, matched } = resolveCanonicalHotelMatch(
    lookup,
    input.city,
    cleanName,
    input.explicitHotelId
  )
  const effectiveStars = input.stars ?? matched?.stars ?? null
  const effectiveMeters =
    input.distanceMeters ?? matched?.distanceMeters ?? null
  const effectiveShuttle =
    input.isShuttle ||
    (input.distanceMeters === null && Boolean(matched?.isShuttle))
  const band = classifyUmrahDistanceBand(effectiveMeters, effectiveShuttle)
  const rawCleanRoad = input.road
    ? sanitizeVendorFreeText(input.road) || null
    : null
  const cleanRoad = (rawCleanRoad ? rawCleanRoad.trim() || null : null) ?? matched?.road ?? null
  const explicitMapsUrl =
    matched?.googleMapsUrl ?? sanitizeGoogleMapsUrl(input.rawGoogleMapsUrl)
  const resolvedMapsUrl =
    explicitMapsUrl ?? buildFallbackGoogleMapsUrl(cleanName, input.city)

  if (existing) {
    if (existing.stars === null && effectiveStars !== null) {
      existing.stars = effectiveStars
    }
    if (existing.distanceMeters === null && effectiveMeters !== null) {
      existing.distanceMeters = effectiveMeters
      existing.distanceBand = classifyUmrahDistanceBand(
        effectiveMeters,
        existing.isShuttle
      )
    }
    if (!existing.road && cleanRoad) {
      existing.road = cleanRoad
      existing.roadLower = cleanRoad.toLowerCase()
      existing.searchTokenLower = `${existing.nameLower} ${existing.roadLower}`
    }
    if (!existing.hotelId && matched) {
      existing.hotelId = matched.id
      existing.hotelSlug = matched.isVerified ? matched.slug : null
      existing.hotelImageUrl = matched.isVerified ? matched.imageUrl : null
      existing.hotelGalleryCount = matched.isVerified ? matched.galleryCount : 0
    }
    if (!existing.hasExplicitGoogleMapsUrl && explicitMapsUrl) {
      existing.googleMapsUrl = explicitMapsUrl
      existing.hasExplicitGoogleMapsUrl = true
    }
    return existing
  }

  const roadLower = cleanRoad ? cleanRoad.toLowerCase() : ""
  const created: HotelEntry = {
    key,
    name: cleanName,
    nameLower,
    city: input.city,
    stars: effectiveStars,
    distanceMeters: effectiveMeters,
    distanceBand: band,
    road: cleanRoad,
    roadLower,
    isShuttle: effectiveShuttle,
    searchTokenLower: roadLower ? `${nameLower} ${roadLower}` : nameLower,
    hotelId: matched?.id ?? input.explicitHotelId ?? null,
    hotelSlug: matched?.isVerified ? matched.slug : null,
    hotelImageUrl: matched?.isVerified ? matched.imageUrl : null,
    hotelGalleryCount: matched?.isVerified ? matched.galleryCount : 0,
    googleMapsUrl: resolvedMapsUrl,
    hasExplicitGoogleMapsUrl: Boolean(explicitMapsUrl),
    canonicalKey: canonical.canonicalKey || matched?.canonicalKey || "",
    normalizedAlias: canonical.normalizedAlias,
  }
  hotelsByKey.set(key, created)
  return created
}

function buildHydratedPublicOptionDto(params: {
  optionCode: string
  title: string
  makkahNights: number
  madinahNights: number
  makkahEntry: HotelEntry
  madinahEntry: HotelEntry | null
  makkahDistanceLabel?: string
  madinahDistanceLabel?: string | null
  orSimilar: boolean
  makkahOrSimilar?: boolean
  madinahOrSimilar?: boolean
  stays?: PublicFlightHotelStayLegDto[]
  seatsRemaining?: number
  includesVisa?: boolean
  includesTransport?: boolean
  includesZiyarat?: boolean
  giftedInclusions?: string[]
  mealIncluded?: boolean | null
  hotelMealPlan?: HotelMealPlanType | null
  baggageAllowance?: string | null
  roomOccupancyRules?: RoomOccupancyRules
  tierWinners?: Partial<Record<RoomTierKey, PublicTierWinnerAttributionDto>>
  sourcePackageId: string
  sourceDepartureId: string | null
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  lowestPositivePricePkr: number | null
  lowestPositiveRoomType: UmrahRoomOccupancyKey | null
}): PublicFlightHotelOptionDto {
  const { makkahEntry, madinahEntry } = params
  return {
    optionCode: params.optionCode,
    title: params.title,
    makkahNights: params.makkahNights,
    madinahNights: params.madinahNights,
    makkahHotelName: makkahEntry.name,
    makkahStars: makkahEntry.stars,
    makkahDistanceMeters: makkahEntry.distanceMeters,
    makkahDistanceLabel:
      params.makkahDistanceLabel ||
      formatVendorHotelDistanceLabel(
        makkahEntry.distanceMeters,
        makkahEntry.isShuttle,
        makkahEntry.road
      ),
    makkahDistanceBand: makkahEntry.distanceBand,
    makkahRoad: makkahEntry.road,
    makkahIsShuttle: makkahEntry.isShuttle,
    makkahHotelId: makkahEntry.hotelId,
    makkahHotelSlug: makkahEntry.hotelSlug,
    makkahHotelImageUrl: makkahEntry.hotelImageUrl,
    makkahHotelGalleryCount: makkahEntry.hotelGalleryCount,
    makkahGoogleMapsUrl: makkahEntry.googleMapsUrl,
    madinahHotelName: madinahEntry?.name ?? null,
    madinahStars: madinahEntry?.stars ?? null,
    madinahDistanceMeters: madinahEntry?.distanceMeters ?? null,
    madinahDistanceLabel: madinahEntry
      ? (params.madinahDistanceLabel ??
        formatVendorHotelDistanceLabel(
          madinahEntry.distanceMeters,
          madinahEntry.isShuttle,
          madinahEntry.road
        ))
      : null,
    madinahDistanceBand: madinahEntry?.distanceBand ?? null,
    madinahRoad: madinahEntry?.road ?? null,
    madinahIsShuttle: madinahEntry?.isShuttle ?? false,
    madinahHotelId: madinahEntry?.hotelId ?? null,
    madinahHotelSlug: madinahEntry?.hotelSlug ?? null,
    madinahHotelImageUrl: madinahEntry?.hotelImageUrl ?? null,
    madinahHotelGalleryCount: madinahEntry ? madinahEntry.hotelGalleryCount : 0,
    madinahGoogleMapsUrl: madinahEntry?.googleMapsUrl ?? null,
    orSimilar: params.orSimilar,
    makkahOrSimilar: params.makkahOrSimilar ?? false,
    madinahOrSimilar: params.madinahOrSimilar ?? false,
    ...(params.stays && params.stays.length > 0 ? { stays: params.stays } : {}),
    ...(params.seatsRemaining !== undefined
      ? { seatsRemaining: params.seatsRemaining }
      : {}),
    ...(params.includesVisa !== undefined
      ? { includesVisa: params.includesVisa }
      : {}),
    ...(params.includesTransport !== undefined
      ? { includesTransport: params.includesTransport }
      : {}),
    ...(params.includesZiyarat !== undefined
      ? { includesZiyarat: params.includesZiyarat }
      : {}),
    ...(params.giftedInclusions !== undefined
      ? { giftedInclusions: params.giftedInclusions }
      : {}),
    ...(params.mealIncluded !== undefined
      ? { mealIncluded: params.mealIncluded }
      : {}),
    ...(params.hotelMealPlan !== undefined
      ? { hotelMealPlan: params.hotelMealPlan }
      : {}),
    ...(params.baggageAllowance !== undefined
      ? { baggageAllowance: params.baggageAllowance }
      : {}),
    ...(params.roomOccupancyRules
      ? { roomOccupancyRules: params.roomOccupancyRules }
      : {}),
    ...(params.tierWinners && Object.keys(params.tierWinners).length > 0
      ? { tierWinners: params.tierWinners }
      : {}),
    sourcePackageId: params.sourcePackageId,
    sourceDepartureId: params.sourceDepartureId,
    sharingPricePkr: params.sharingPricePkr,
    quintPricePkr: params.quintPricePkr,
    quadPricePkr: params.quadPricePkr,
    triplePricePkr: params.triplePricePkr,
    doublePricePkr: params.doublePricePkr,
    childWithoutBedPricePkr: params.childWithoutBedPricePkr,
    infantPricePkr: params.infantPricePkr,
    lowestPositivePricePkr: params.lowestPositivePricePkr,
    lowestPositiveRoomType: params.lowestPositiveRoomType,
  }
}

/**
 * Computes the dynamic net-bed commission adjustment delta (`liveSupplierCommission - storedPayloadCommission`)
 * for all commission-supporting vendor adapters (`upsky_mcp` commission-tab only;
 * `travelnetwork_mcp`, `rahimia_mcp`, `kpt_mcp`, `jinnah_mcp`, `tfc_mcp` complete packages)
 * so Studio & Catalog commission edits immediately propagate across all `#1..#512` matrix options
 * identically to ingestion and `recalculateVendorPricing` (`E-010`, `Spec 0074`).
 */
export function computeMatrixOptionCommissionDeltaPkr(
  supplier:
    | {
        vendorAdapter?: string | null
        slug?: string | null
        commissionDeductionPkr?: number | null
        supportsCommissionDeduction?: boolean | null
      }
    | null
    | undefined,
  syncPayload: RawSyncPackagePayloadShape | undefined,
  packageMode?: "with_flight" | "land_only" | string | null
): number {
  if (!supplier) return 0
  if (supplier.supportsCommissionDeduction === false) return 0
  const adapterOrSlug =
    supplier.vendorAdapter?.trim() || supplier.slug?.trim() || ""
  if (!supportsSupplierCommission(adapterOrSlug)) {
    return 0
  }
  if (
    typeof supplier.commissionDeductionPkr !== "number" ||
    !Number.isFinite(supplier.commissionDeductionPkr)
  ) {
    return 0
  }
  const liveCommissionPkr = Math.max(
    0,
    Math.round(supplier.commissionDeductionPkr)
  )

  const rawUpstreamSource =
    typeof syncPayload?.upstreamSource === "string"
      ? syncPayload.upstreamSource
      : null
  const resolvedPackageMode =
    packageMode ??
    (typeof syncPayload?.packageMode === "string"
      ? syncPayload.packageMode
      : null)
  if (
    !isCommissionableUpstreamPackage(
      rawUpstreamSource,
      adapterOrSlug,
      resolvedPackageMode
    )
  ) {
    return 0
  }

  const rawNormalized = syncPayload?.commissionNormalizedPkr
  if (typeof rawNormalized === "number" && Number.isFinite(rawNormalized)) {
    return liveCommissionPkr - Math.max(0, Math.round(rawNormalized))
  }

  const pricingModel =
    syncPayload?.pricingModel && typeof syncPayload.pricingModel === "object"
      ? (syncPayload.pricingModel as Record<string, unknown>)
      : null
  if (pricingModel) {
    const rawModelApplied = pricingModel.commissionAppliedPkr
    if (
      typeof rawModelApplied === "number" &&
      Number.isFinite(rawModelApplied)
    ) {
      return liveCommissionPkr - Math.max(0, Math.round(rawModelApplied))
    }
    if (pricingModel.priceBasis === "b2b_net") {
      return 0
    }
  }

  const portalMeta =
    syncPayload?.portalMeta && typeof syncPayload.portalMeta === "object"
      ? (syncPayload.portalMeta as Record<string, unknown>)
      : null
  if (portalMeta) {
    const rawApplied =
      portalMeta.commissionAppliedPkr ?? portalMeta.upskyCommissionAppliedPkr
    if (typeof rawApplied === "number" && Number.isFinite(rawApplied)) {
      return liveCommissionPkr - Math.max(0, Math.round(rawApplied))
    }
    if (portalMeta.priceBasis === "b2b_net") {
      return 0
    }
  }

  return liveCommissionPkr
}

export function adjustMatrixBedNetPkr(
  rawNet: number | null,
  commissionDeltaPkr: number
): number | null {
  if (rawNet === null || !Number.isFinite(rawNet) || rawNet <= 0) {
    return rawNet
  }
  if (commissionDeltaPkr === 0) {
    return rawNet
  }
  return Math.max(0, Math.round(rawNet - commissionDeltaPkr))
}

const MATRIX_AIRLINE_SELECT = {
  id: schema.airlines.id,
  name: schema.airlines.name,
  iataCode: schema.airlines.iataCode,
  logoUrl: schema.airlines.logoUrl,
  isDirectAvailable: schema.airlines.isDirectAvailable,
}

const MATRIX_CITY_SELECT = {
  id: schema.departureCities.id,
  cityName: schema.departureCities.cityName,
  airportCode: schema.departureCities.airportCode,
}

const MATRIX_HOTEL_SELECT = {
  id: schema.hotels.id,
  name: schema.hotels.name,
  city: schema.hotels.city,
  canonicalKey: schema.hotels.canonicalKey,
  starRating: schema.hotels.starRating,
  distanceMeters: schema.hotels.distanceMeters,
  accessType: schema.hotels.accessType,
  locationNotes: schema.hotels.locationNotes,
  imageUrl: schema.hotels.imageUrl,
  galleryUrls: schema.hotels.galleryUrls,
  googleMapsUrl: schema.hotels.googleMapsUrl,
  latitude: schema.hotels.latitude,
  longitude: schema.hotels.longitude,
  isVerified: schema.hotels.isVerified,
}

const MATRIX_HOTEL_ALIAS_SELECT = {
  hotelId: schema.hotelAliases.hotelId,
  city: schema.hotelAliases.city,
  normalizedAlias: schema.hotelAliases.normalizedAlias,
}

const MATRIX_SUPPLIER_SELECT = {
  id: schema.suppliers.id,
  slug: schema.suppliers.slug,
  vendorAdapter: schema.suppliers.vendorAdapter,
  supplierTier: schema.suppliers.supplierTier,
  priorityRank: schema.suppliers.priorityRank,
  supportsCommissionDeduction: schema.suppliers.supportsCommissionDeduction,
  umrahMarkupMode: schema.suppliers.umrahMarkupMode,
  umrahMarkupValue: schema.suppliers.umrahMarkupValue,
  infantMarkupMode: schema.suppliers.infantMarkupMode,
  infantMarkupValue: schema.suppliers.infantMarkupValue,
  cwbMarkupValue: schema.suppliers.cwbMarkupValue,
  commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
  isActive: schema.suppliers.isActive,
}

const MATRIX_FLIGHT_GROUP_SELECT = {
  id: schema.umrahFlightGroups.id,
  batchCode: schema.umrahFlightGroups.batchCode,
  supplierId: schema.umrahFlightGroups.supplierId,
  vendorExternalRef: schema.umrahFlightGroups.vendorExternalRef,
  upstreamSource: schema.umrahFlightGroups.upstreamSource,
  canonicalFlightKey: schema.umrahFlightGroups.canonicalFlightKey,
  packageMode: schema.umrahFlightGroups.packageMode,
  departureCityId: schema.umrahFlightGroups.departureCityId,
  arrivalAirportCode: schema.umrahFlightGroups.arrivalAirportCode,
  airlineId: schema.umrahFlightGroups.airlineId,
  airlineNameSnapshot: schema.umrahFlightGroups.airlineNameSnapshot,
  departureDate: schema.umrahFlightGroups.departureDate,
  returnDate: schema.umrahFlightGroups.returnDate,
  durationDays: schema.umrahFlightGroups.durationDays,
  outboundFlightNo: schema.umrahFlightGroups.outboundFlightNo,
  outboundDepTime: schema.umrahFlightGroups.outboundDepTime,
  outboundArrTime: schema.umrahFlightGroups.outboundArrTime,
  outboundArrivesNextDay: schema.umrahFlightGroups.outboundArrivesNextDay,
  returnFlightNo: schema.umrahFlightGroups.returnFlightNo,
  returnDepTime: schema.umrahFlightGroups.returnDepTime,
  returnArrTime: schema.umrahFlightGroups.returnArrTime,
  returnArrivesNextDay: schema.umrahFlightGroups.returnArrivesNextDay,
  isDirect: schema.umrahFlightGroups.isDirect,
  stopsCount: schema.umrahFlightGroups.stopsCount,
  viaAirportCode: schema.umrahFlightGroups.viaAirportCode,
  segmentsJson: schema.umrahFlightGroups.segmentsJson,
  outboundBaggageKg: schema.umrahFlightGroups.outboundBaggageKg,
  returnBaggageKg: schema.umrahFlightGroups.returnBaggageKg,
  handCarryKg: schema.umrahFlightGroups.handCarryKg,
  baggageLabel: schema.umrahFlightGroups.baggageLabel,
  inFlightMealIncluded: schema.umrahFlightGroups.inFlightMealIncluded,
  totalSeats: schema.umrahFlightGroups.totalSeats,
  bookedSeats: schema.umrahFlightGroups.bookedSeats,
  localUnconfirmedHolds: schema.umrahFlightGroups.localUnconfirmedHolds,
  seatsPlus: schema.umrahFlightGroups.seatsPlus,
  status: schema.umrahFlightGroups.status,
  visibilityMode: schema.umrahFlightGroups.visibilityMode,
}

const MATRIX_OPTION_PUBLIC_SELECT = {
  id: schema.umrahPackageOptions.id,
  flightGroupId: schema.umrahPackageOptions.flightGroupId,
  slug: schema.umrahPackageOptions.slug,
  optionCode: schema.umrahPackageOptions.optionCode,
  title: schema.umrahPackageOptions.title,
  tier: schema.umrahPackageOptions.tier,
  supplierId: schema.umrahPackageOptions.supplierId,
  totalMakkahNights: schema.umrahPackageOptions.totalMakkahNights,
  totalMadinahNights: schema.umrahPackageOptions.totalMadinahNights,
  hotelMealPlan: schema.umrahPackageOptions.hotelMealPlan,
  includesVisa: schema.umrahPackageOptions.includesVisa,
  includesTransport: schema.umrahPackageOptions.includesTransport,
  includesZiyarat: schema.umrahPackageOptions.includesZiyarat,
  giftedInclusions: schema.umrahPackageOptions.giftedInclusions,
  roomOccupancyRulesJson: schema.umrahPackageOptions.roomOccupancyRulesJson,
  isLeadOption: schema.umrahPackageOptions.isLeadOption,
  isFeatured: schema.umrahPackageOptions.isFeatured,
  isPublished: schema.umrahPackageOptions.isPublished,
  visibilityMode: schema.umrahPackageOptions.visibilityMode,
  seoIndexable: schema.umrahPackageOptions.seoIndexable,
  sharingPkr: schema.umrahPackageOptions.sharingPkr,
  quintPkr: schema.umrahPackageOptions.quintPkr,
  quadPkr: schema.umrahPackageOptions.quadPkr,
  triplePkr: schema.umrahPackageOptions.triplePkr,
  doublePkr: schema.umrahPackageOptions.doublePkr,
  cwbPkr: schema.umrahPackageOptions.cwbPkr,
  infantPkr: schema.umrahPackageOptions.infantPkr,
  leadPricePkr: schema.umrahPackageOptions.leadPricePkr,
}

const MATRIX_OPTION_FULL_SELECT = {
  ...MATRIX_OPTION_PUBLIC_SELECT,
  vendorExternalRef: schema.umrahPackageOptions.vendorExternalRef,
  rawOptionRef: schema.umrahPackageOptions.rawOptionRef,
  netSharingPkr: schema.umrahPackageOptions.netSharingPkr,
  netQuintPkr: schema.umrahPackageOptions.netQuintPkr,
  netQuadPkr: schema.umrahPackageOptions.netQuadPkr,
  netTriplePkr: schema.umrahPackageOptions.netTriplePkr,
  netDoublePkr: schema.umrahPackageOptions.netDoublePkr,
  netCwbPkr: schema.umrahPackageOptions.netCwbPkr,
  netInfantPkr: schema.umrahPackageOptions.netInfantPkr,
  customMarkupMode: schema.umrahPackageOptions.customMarkupMode,
  customMarkupValue: schema.umrahPackageOptions.customMarkupValue,
}

const MATRIX_STAY_LEG_SELECT = {
  packageOptionId: schema.umrahPackageStayLegs.packageOptionId,
  legOrder: schema.umrahPackageStayLegs.legOrder,
  city: schema.umrahPackageStayLegs.city,
  hotelId: schema.umrahPackageStayLegs.hotelId,
  hotelNameSnapshot: schema.umrahPackageStayLegs.hotelNameSnapshot,
  starsSnapshot: schema.umrahPackageStayLegs.starsSnapshot,
  distanceMetersSnapshot: schema.umrahPackageStayLegs.distanceMetersSnapshot,
  isShuttle: schema.umrahPackageStayLegs.isShuttle,
  propertyGuarantee: schema.umrahPackageStayLegs.propertyGuarantee,
  nights: schema.umrahPackageStayLegs.nights,
}

interface SlimV2FlightGroupRow {
  id: string
  batchCode: string
  supplierId: string
  vendorExternalRef: string
  upstreamSource: string | null
  canonicalFlightKey: string | null
  packageMode: UmrahPackageMode
  departureCityId: string | null
  arrivalAirportCode: string | null
  airlineId: string | null
  airlineNameSnapshot: string | null
  departureDate: string | null
  returnDate: string | null
  durationDays: number | null
  outboundFlightNo: string | null
  outboundDepTime: string | null
  outboundArrTime: string | null
  outboundArrivesNextDay: boolean
  returnFlightNo: string | null
  returnDepTime: string | null
  returnArrTime: string | null
  returnArrivesNextDay: boolean
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  segmentsJson: FlightSegmentsJson | null
  outboundBaggageKg: number | null
  returnBaggageKg: number | null
  handCarryKg: number | null
  baggageLabel: string | null
  inFlightMealIncluded: boolean | null
  totalSeats: number
  bookedSeats: number
  localUnconfirmedHolds: number
  seatsPlus: boolean
  status: "open" | "filling_fast" | "sold_out" | "closed"
  visibilityMode: VisibilityModeKey
}

interface SlimV2OptionPublicRow {
  id: string
  flightGroupId: string
  slug: string
  optionCode: string
  title: string
  tier: string
  supplierId: string
  totalMakkahNights: number
  totalMadinahNights: number
  hotelMealPlan: HotelMealPlanType
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions: string[]
  roomOccupancyRulesJson: unknown
  isLeadOption: boolean
  isFeatured: boolean
  isPublished: boolean
  visibilityMode: VisibilityModeKey
  seoIndexable: boolean
  sharingPkr: number | null
  quintPkr: number | null
  quadPkr: number | null
  triplePkr: number | null
  doublePkr: number | null
  cwbPkr: number | null
  infantPkr: number | null
  leadPricePkr: number | null
}

interface SlimV2OptionFullRow extends SlimV2OptionPublicRow {
  vendorExternalRef?: string | null
  rawOptionRef?: string | null
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netCwbPkr: number | null
  netInfantPkr: number | null
  customMarkupMode?: MarkupMode | null
  customMarkupValue?: number | null
}

interface SlimV2StayLegRow {
  packageOptionId: string
  legOrder: number
  city: "makkah" | "madinah"
  hotelId: string | null
  hotelNameSnapshot: string
  starsSnapshot: number | null
  distanceMetersSnapshot: number | null
  isShuttle: boolean
  propertyGuarantee: "exact" | "or_similar_pool"
  nights: number
}

function mapUmrahOptionTierToPublicTier(tier: string): PackageTier {
  if (tier === "3_star" || tier === "bronze") return "bronze"
  if (tier === "4_star" || tier === "silver") return "silver"
  if (tier === "5_star" || tier === "gold") return "gold"
  if (tier === "vip_5star") return "vip_5star"
  return "economy"
}

function computeV2FlightGroupSeatsRemaining(
  fg: Pick<
    SlimV2FlightGroupRow,
    "packageMode" | "status" | "totalSeats" | "bookedSeats" | "localUnconfirmedHolds"
  >
): number {
  if (fg.packageMode === "land_only") return 50
  if (fg.status === "sold_out" || fg.status === "closed") return 0
  return Math.max(0, fg.totalSeats - fg.bookedSeats - fg.localUnconfirmedHolds)
}

function toV2FlightGroupDepartureAdapter(
  fg: SlimV2FlightGroupRow,
  leadOptionId: string
): SlimMatrixDepartureRow {
  const effectiveBooked = Math.min(
    fg.totalSeats,
    Math.max(0, fg.bookedSeats + fg.localUnconfirmedHolds)
  )
  return {
    id: fg.id,
    packageId: leadOptionId,
    batchCode: fg.batchCode,
    departureCityId: fg.departureCityId ?? "",
    arrivalAirportCode: fg.arrivalAirportCode,
    departureDate: fg.departureDate ?? "",
    returnDate: fg.returnDate ?? fg.departureDate ?? "",
    totalSeats: fg.totalSeats,
    bookedSeats: effectiveBooked,
    status: fg.status,
    quadPriceOverridePkr: null,
    triplePriceOverridePkr: null,
    doublePriceOverridePkr: null,
    sharingPriceOverridePkr: null,
    quintPriceOverridePkr: null,
    outboundFlightNumber: fg.outboundFlightNo,
    outboundTime: fg.outboundDepTime,
    outboundArrivalTime: fg.outboundArrTime,
    outboundArrivesNextDay: fg.outboundArrivesNextDay,
    returnFlightNumber: fg.returnFlightNo,
    returnTime: fg.returnDepTime,
    returnArrivalTime: fg.returnArrTime,
    returnArrivesNextDay: fg.returnArrivesNextDay,
    flightScheduleSummary: null,
    routingNote: null,
    baggageAllowance: fg.baggageLabel,
    outboundBaggageKg: fg.outboundBaggageKg,
    returnBaggageKg: fg.returnBaggageKg,
    isDirect: fg.isDirect,
    stopsCount: fg.stopsCount,
    viaAirportCode: fg.viaAirportCode,
    segmentsJson: fg.segmentsJson,
    seatsPlus: fg.seatsPlus,
    canonicalFlightKey: fg.canonicalFlightKey,
  }
}

function sortV2OptionsForFlightGroup<
  T extends Pick<SlimV2OptionPublicRow, "id" | "isLeadOption" | "leadPricePkr">,
>(options: readonly T[], preferredLeadOptionId?: string): T[] {
  return [...options].sort((a, b) => {
    if (preferredLeadOptionId) {
      if (a.id === preferredLeadOptionId && b.id !== preferredLeadOptionId) {
        return -1
      }
      if (b.id === preferredLeadOptionId && a.id !== preferredLeadOptionId) {
        return 1
      }
    }
    if (a.isLeadOption !== b.isLeadOption) {
      return a.isLeadOption ? -1 : 1
    }
    const pa =
      typeof a.leadPricePkr === "number" && a.leadPricePkr > 0
        ? a.leadPricePkr
        : Number.MAX_SAFE_INTEGER
    const pb =
      typeof b.leadPricePkr === "number" && b.leadPricePkr > 0
        ? b.leadPricePkr
        : Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return a.id.localeCompare(b.id)
  })
}

const STAY_LEG_CHUNK_SIZE = 400

async function fetchMatrixStayLegsChunked(
  optionIds: readonly string[]
): Promise<Map<string, SlimV2StayLegRow[]>> {
  const map = new Map<string, SlimV2StayLegRow[]>()
  if (optionIds.length === 0) return map
  const uniqueIds = Array.from(new Set(optionIds))
  for (let i = 0; i < uniqueIds.length; i += STAY_LEG_CHUNK_SIZE) {
    const chunk = uniqueIds.slice(i, i + STAY_LEG_CHUNK_SIZE)
    const rows = await db
      .select(MATRIX_STAY_LEG_SELECT)
      .from(schema.umrahPackageStayLegs)
      .where(inArray(schema.umrahPackageStayLegs.packageOptionId, chunk))
      .orderBy(asc(schema.umrahPackageStayLegs.legOrder))
    for (const row of rows) {
      const list = map.get(row.packageOptionId) ?? []
      list.push(row)
      map.set(row.packageOptionId, list)
    }
  }
  return map
}

function resolveV2OptionHotelsAndStays(params: {
  stayLegs: readonly SlimV2StayLegRow[]
  hotelById: ReadonlyMap<string, HotelEntry>
  hotelsByKey: Map<string, HotelEntry>
  lookup?: CanonicalHotelLookupMaps
}): {
  makkahEntry: HotelEntry
  madinahEntry: HotelEntry | null
  makkahOrSimilar: boolean
  madinahOrSimilar: boolean
  stays: PublicFlightHotelStayLegDto[] | undefined
} {
  const { stayLegs, hotelById, hotelsByKey, lookup } = params
  const ordered = [...stayLegs].sort((a, b) => a.legOrder - b.legOrder)

  const makkahLeg =
    ordered.find((l) => l.city === "makkah") ?? ordered[0] ?? null
  const madinahLeg = ordered.find((l) => l.city === "madinah") ?? null

  const makkahRel = makkahLeg?.hotelId
    ? (hotelById.get(makkahLeg.hotelId) ?? null)
    : null
  const makkahName =
    makkahRel?.name ??
    toTrimmedStringOrNull(makkahLeg?.hotelNameSnapshot) ??
    "Makkah Hotel"
  const makkahCanonical = getMemoizedCanonicalHotel(
    "makkah",
    makkahName,
    lookup?.canonicalMemo
  )
  const makkahEntry = registerHotelEntry(
    hotelsByKey,
    {
      name: makkahName,
      city: "makkah",
      stars:
        makkahRel?.stars ?? normalizeHotelStarRating(makkahLeg?.starsSnapshot),
      distanceMeters:
        makkahRel?.distanceMeters ?? makkahLeg?.distanceMetersSnapshot ?? null,
      road: makkahRel?.road ?? null,
      isShuttle: makkahRel?.isShuttle ?? Boolean(makkahLeg?.isShuttle),
      explicitHotelId: makkahLeg?.hotelId ?? null,
    },
    lookup
  )

  const madinahRel = madinahLeg?.hotelId
    ? (hotelById.get(madinahLeg.hotelId) ?? null)
    : null
  const madinahName =
    madinahRel?.name ?? toTrimmedStringOrNull(madinahLeg?.hotelNameSnapshot)
  const madinahCanonical = madinahName
    ? getMemoizedCanonicalHotel("madinah", madinahName, lookup?.canonicalMemo)
    : null
  const madinahEntry = madinahName
    ? registerHotelEntry(
        hotelsByKey,
        {
          name: madinahName,
          city: "madinah",
          stars:
            madinahRel?.stars ??
            normalizeHotelStarRating(madinahLeg?.starsSnapshot),
          distanceMeters:
            madinahRel?.distanceMeters ??
            madinahLeg?.distanceMetersSnapshot ??
            null,
          road: madinahRel?.road ?? null,
          isShuttle: madinahRel?.isShuttle ?? Boolean(madinahLeg?.isShuttle),
          explicitHotelId: madinahLeg?.hotelId ?? null,
        },
        lookup
      )
    : null

  const stays: PublicFlightHotelStayLegDto[] | undefined =
    ordered.length > 0
      ? ordered.map((leg, idx) => {
          const rel = leg.hotelId ? (hotelById.get(leg.hotelId) ?? null) : null
          const cleanName =
            sanitizeVendorFreeText(rel?.name ?? leg.hotelNameSnapshot) ||
            leg.hotelNameSnapshot
          return {
            leg: idx + 1,
            city: leg.city,
            hotelName: cleanName,
            stars: rel?.stars ?? normalizeHotelStarRating(leg.starsSnapshot),
            distanceMeters:
              rel?.distanceMeters ?? leg.distanceMetersSnapshot ?? null,
            isShuttle: rel?.isShuttle ?? Boolean(leg.isShuttle),
            orSimilar: leg.propertyGuarantee === "or_similar_pool",
            nights: leg.nights,
          }
        })
      : undefined

  return {
    makkahEntry,
    madinahEntry,
    makkahOrSimilar: Boolean(
      makkahLeg?.propertyGuarantee === "or_similar_pool" ||
        makkahCanonical.orSimilar
    ),
    madinahOrSimilar: Boolean(
      madinahEntry &&
        (madinahLeg?.propertyGuarantee === "or_similar_pool" ||
          madinahCanonical?.orSimilar)
    ),
    stays,
  }
}

const LEGACY_INFANT_PLACEHOLDER_PKR = 65_000

function resolveSanitizedInfantPricePkr(
  opt: SlimV2OptionPublicRow | SlimV2OptionFullRow
): number {
  const retail = toNonNegInt(opt.infantPkr)
  if (retail <= 0) return 0
  if (retail === LEGACY_INFANT_PLACEHOLDER_PKR) {
    const netInfant = (opt as SlimV2OptionFullRow).netInfantPkr
    if (netInfant === null || netInfant === undefined || netInfant <= 0) {
      return 0
    }
  }
  return retail
}

function buildV2BoardFlightEntry(params: {
  fg: SlimV2FlightGroupRow
  options: readonly (SlimV2OptionFullRow | SlimV2OptionPublicRow)[]
  stayLegsByOptId: ReadonlyMap<string, SlimV2StayLegRow[]>
  airline: SlimMatrixAirlineRow | null
  supplier: SlimMatrixSupplierRow | null
  cityById: ReadonlyMap<string, SlimMatrixCityRow>
  hotelById: ReadonlyMap<string, HotelEntry>
  hotelsByKey: Map<string, HotelEntry>
  lookup?: CanonicalHotelLookupMaps
  preferredLeadOptionId?: string
}): BoardFlightEntry | null {
  const {
    fg,
    options,
    stayLegsByOptId,
    airline,
    supplier,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
    preferredLeadOptionId,
  } = params

  if (options.length === 0) return null
  const orderedOpts = sortV2OptionsForFlightGroup(
    options,
    preferredLeadOptionId
  )
  const leadOpt = orderedOpts[0]!

  const depAdapter = toV2FlightGroupDepartureAdapter(fg, leadOpt.id)
  const depCity = fg.departureCityId
    ? (cityById.get(fg.departureCityId) ?? null)
    : null
  const gatewayCode =
    fg.packageMode === "land_only" && !depCity
      ? "KSA"
      : (depCity?.airportCode ?? "LHE").toUpperCase()
  const gatewayCityInfo = resolveAnyPakistanGatewayCity(gatewayCode)
  const gatewayCityName =
    fg.packageMode === "land_only" && !depCity
      ? "Land-Only (Flexible Arrival)"
      : (gatewayCityInfo?.cityName ?? depCity?.cityName ?? gatewayCode)
  const arrivalAirportCode =
    toTrimmedStringOrNull(fg.arrivalAirportCode)?.toUpperCase() ??
    (fg.packageMode === "land_only" ? null : "JED")
  const returnAirportCode = arrivalAirportCode
  const routingInfo = resolveDepartureRoutingAndStops({
    packageMode: fg.packageMode,
    gatewayCode,
    arrivalAirportCode,
    isRoundTrip: Boolean(fg.returnDate || fg.returnFlightNo),
    dep: depAdapter,
    syncOutbound: null,
    airlineIsDirectAvailable: airline?.isDirectAvailable,
  })
  const baggageAllowance = resolveAuthoritativeBaggageAllowance({
    depBaggageAllowance: fg.baggageLabel,
    outboundBaggageKg: fg.outboundBaggageKg,
    returnBaggageKg: fg.returnBaggageKg,
  })
  const seatsRemaining = computeV2FlightGroupSeatsRemaining(fg)
  const totalSeats = fg.packageMode === "land_only" ? 50 : fg.totalSeats
  const departureStatus: PublicFlightGroupCardDto["departureStatus"] =
    fg.packageMode === "land_only"
      ? "land_only"
      : fg.status === "closed"
        ? "sold_out"
        : fg.status
  const airlineIataCodeResolved = airline?.iataCode ?? null
  const fallbackAirlineName = fg.airlineNameSnapshot
    ? sanitizeVendorFreeText(fg.airlineNameSnapshot) || fg.airlineNameSnapshot
    : null
  const persistedKey =
    typeof fg.canonicalFlightKey === "string" &&
    fg.canonicalFlightKey.split(":").length === 9
      ? fg.canonicalFlightKey
      : undefined
  const canonicalFlightKey =
    fg.packageMode === "with_flight"
      ? persistedKey ||
        computeCanonicalFlightKey({
          packageMode: fg.packageMode,
          gatewayCode,
          arrivalAirportCode,
          outboundDate: fg.departureDate,
          returnDate: fg.returnDate,
          airlineIataCode: airlineIataCodeResolved,
          outboundFlightNumber: fg.outboundFlightNo,
          returnFlightNumber: fg.returnFlightNo,
          stopsCount: fg.stopsCount,
          viaAirportCode: fg.viaAirportCode,
        })
      : undefined

  const boardOptions: BoardMatrixOption[] = orderedOpts.map((opt) => {
    const resolvedHotels = resolveV2OptionHotelsAndStays({
      stayLegs: stayLegsByOptId.get(opt.id) ?? [],
      hotelById,
      hotelsByKey,
      lookup,
    })
    const sharingPricePkr = toNonNegInt(opt.sharingPkr)
    const quintPricePkr = toNonNegInt(opt.quintPkr)
    const quadPricePkr = toNonNegInt(opt.quadPkr)
    const triplePricePkr = toNonNegInt(opt.triplePkr)
    const doublePricePkr = toNonNegInt(opt.doublePkr)
    const childWithoutBedPricePkr = toNonNegInt(opt.cwbPkr)
    const infantPricePkr = resolveSanitizedInfantPricePkr(opt)
    const { lowestPositivePricePkr, lowestPositiveRoomType } =
      computeLowestOptionPrice({
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
      })
    const fullOpt = opt as SlimV2OptionFullRow

    return {
      packageId: opt.id,
      departureId: fg.id,
      rawRef: fullOpt.rawOptionRef || fullOpt.vendorExternalRef || opt.optionCode,
      optionCodeOverride: opt.optionCode,
      makkah: resolvedHotels.makkahEntry,
      madinah: resolvedHotels.madinahEntry,
      makkahNights: opt.totalMakkahNights,
      madinahNights: opt.totalMadinahNights,
      orSimilar:
        resolvedHotels.makkahOrSimilar || resolvedHotels.madinahOrSimilar,
      makkahOrSimilar: resolvedHotels.makkahOrSimilar,
      madinahOrSimilar: resolvedHotels.madinahOrSimilar,
      ...(resolvedHotels.stays ? { stays: resolvedHotels.stays } : {}),
      seatsRemaining,
      includesVisa: opt.includesVisa,
      includesTransport: opt.includesTransport,
      includesZiyarat: opt.includesZiyarat,
      giftedInclusions: sanitizeCardGiftedInclusions(
        opt.giftedInclusions,
        undefined
      ),
      mealIncluded: fg.inFlightMealIncluded,
      hotelMealPlan: opt.hotelMealPlan ?? "room_only",
      baggageAllowance,
      roomOccupancyRules: resolveSafeRoomOccupancyRules(
        opt.roomOccupancyRulesJson
      ),
      netSharingPkr: fullOpt.netSharingPkr ?? null,
      netQuintPkr: fullOpt.netQuintPkr ?? null,
      netQuadPkr: fullOpt.netQuadPkr ?? null,
      netTriplePkr: fullOpt.netTriplePkr ?? null,
      netDoublePkr: fullOpt.netDoublePkr ?? null,
      sharingPricePkr,
      quintPricePkr,
      quadPricePkr,
      triplePricePkr,
      doublePricePkr,
      childWithoutBedPricePkr,
      infantPricePkr,
      lowestPositivePricePkr,
      lowestPositiveRoomType,
    }
  })

  const leadBoardOpt = boardOptions[0]!
  const totalNights = leadOpt.totalMakkahNights + leadOpt.totalMadinahNights
  const durationDays =
    fg.durationDays && fg.durationDays > 0
      ? fg.durationDays
      : Math.max(1, totalNights > 0 ? totalNights + 1 : 1)
  const summary = summarizeBoardOptionsMetrics(boardOptions)
  const defaultLowestNetPkr = computeLowestOptionNetPkr(boardOptions)
  const visibilityMode: VisibilityModeKey =
    fg.visibilityMode === "backup_standby" ||
    leadOpt.visibilityMode === "backup_standby"
      ? "backup_standby"
      : "live"
  const isCurated =
    leadOpt.seoIndexable === true || supplier?.vendorAdapter === "manual"

  return {
    cardBase: {
      packageId: leadOpt.id,
      departureId: fg.id,
      slug: leadOpt.slug,
      batchCode: fg.batchCode ? maskPublicVendorCode(fg.batchCode) || null : null,
      title: sanitizeVendorFreeText(leadOpt.title) || leadOpt.title,
      tier: mapUmrahOptionTierToPublicTier(leadOpt.tier),
      packageMode: fg.packageMode,
      durationDays,
      makkahNights: leadOpt.totalMakkahNights,
      madinahNights: leadOpt.totalMadinahNights,
      gatewayCode,
      gatewayCityName,
      arrivalAirportCode,
      returnAirportCode,
      sectorSummary: routingInfo.sectorSummary,
      airlineName: airline?.name ?? fallbackAirlineName,
      airlineIataCode: airlineIataCodeResolved,
      airlineLogoUrl: airline?.logoUrl ?? null,
      outboundFlightNumber: fg.outboundFlightNo,
      outboundDate: fg.departureDate,
      outboundDepartureTime: fg.outboundDepTime,
      outboundArrivalTime: fg.outboundArrTime,
      outboundTimeWindow: classifyTimeWindow(fg.outboundDepTime),
      outboundArrivesNextDay: fg.outboundArrivesNextDay === true,
      returnFlightNumber: fg.returnFlightNo,
      returnDate: fg.returnDate,
      returnDepartureTime: fg.returnDepTime,
      returnArrivalTime: fg.returnArrTime,
      returnArrivesNextDay: fg.returnArrivesNextDay === true,
      baggageAllowance,
      mealIncluded: fg.inFlightMealIncluded,
      isDirect: routingInfo.isDirect,
      stopsCount: routingInfo.stopsCount,
      viaAirportCode: routingInfo.viaAirportCode,
      segments: routingInfo.segments,
      seatsPlus: fg.seatsPlus === true,
      citySequence: inferCitySequenceFromStays(
        leadBoardOpt.stays,
        arrivalAirportCode
      ),
      seatsRemaining,
      totalSeats,
      departureStatus,
      includesVisa: leadOpt.includesVisa,
      includesTransport: leadOpt.includesTransport,
      includesZiyarat: leadOpt.includesZiyarat,
      giftedInclusions: leadBoardOpt.giftedInclusions,
      ...(canonicalFlightKey ? { canonicalFlightKey } : {}),
      contributingPackageIds: [leadOpt.id],
      totalOptionsCount: boardOptions.length,
      infantPricePkr: resolveSanitizedInfantPricePkr(leadOpt),
      isFeatured: orderedOpts.some((o) => o.isFeatured),
    },
    supplierId: fg.supplierId ?? null,
    supplierTier: normalizeSupplierTierRank(supplier?.supplierTier),
    priorityRank: normalizeSupplierPriorityRank(supplier?.priorityRank),
    visibilityMode,
    roomOccupancyRules: leadBoardOpt.roomOccupancyRules,
    mealIncludedRaw: fg.inFlightMealIncluded,
    airlineId: fg.airlineId ?? null,
    departureCityId: fg.departureCityId ?? null,
    isCurated,
    sortOrder: orderedOpts.some((o) => o.isFeatured)
      ? 0
      : leadOpt.isLeadOption
        ? 1
        : 2,
    defaultLowestNetPkr,
    options: boardOptions,
    ...summary,
  }
}

function buildV2InternalFlightEntry(params: {
  fg: SlimV2FlightGroupRow
  options: readonly SlimV2OptionFullRow[]
  stayLegsByOptId: ReadonlyMap<string, SlimV2StayLegRow[]>
  airline: SlimMatrixAirlineRow | null
  supplier: SlimMatrixSupplierRow | null
  cityById: ReadonlyMap<string, SlimMatrixCityRow>
  hotelById: ReadonlyMap<string, HotelEntry>
  hotelsByKey: Map<string, HotelEntry>
  lookup?: CanonicalHotelLookupMaps
  preferredLeadOptionId?: string
}): InternalFlightEntry | null {
  const {
    fg,
    options,
    stayLegsByOptId,
    airline,
    supplier,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
    preferredLeadOptionId,
  } = params

  if (options.length === 0) return null
  const orderedOpts = sortV2OptionsForFlightGroup(options, preferredLeadOptionId)
  const leadOpt = orderedOpts[0]!
  const boardEntry = buildV2BoardFlightEntry({
    fg,
    options: orderedOpts,
    stayLegsByOptId,
    airline,
    supplier,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
    preferredLeadOptionId,
  })
  if (!boardEntry) return null

  const optById = new Map(orderedOpts.map((o) => [o.id, o]))
  const internalOptions: InternalMatrixOption[] = boardEntry.options
    .map((bOpt): InternalMatrixOption | null => {
      const opt = optById.get(bOpt.packageId)
      if (!opt) return null
      const publicDto = materializeBoardOptionDto(bOpt)
      return {
        publicDto,
        legacyPkgCode: opt.rawOptionRef ?? null,
        aliases: [opt.vendorExternalRef, opt.rawOptionRef, opt.slug].filter(
          (v): v is string => Boolean(v && v.trim())
        ),
        makkahHotelKey: bOpt.makkah.key,
        madinahHotelKey: bOpt.madinah?.key ?? null,
        netSharingPkr: opt.netSharingPkr ?? null,
        netQuintPkr: opt.netQuintPkr ?? null,
        netQuadPkr: opt.netQuadPkr ?? null,
        netTriplePkr: opt.netTriplePkr ?? null,
        netDoublePkr: opt.netDoublePkr ?? null,
        netChildWithoutBedPkr: opt.netCwbPkr ?? null,
        netInfantPkr: opt.netInfantPkr ?? null,
        searchTextLower: [
          bOpt.makkah.name,
          bOpt.makkah.road ?? "",
          bOpt.madinah?.name ?? "",
          bOpt.madinah?.road ?? "",
        ]
          .join(" ")
          .toLowerCase(),
      }
    })
    .filter((item): item is InternalMatrixOption => item !== null)

  const optionByCode = new Map<string, InternalMatrixOption>()
  for (const opt of internalOptions) {
    optionByCode.set(opt.publicDto.optionCode, opt)
    if (opt.legacyPkgCode && !optionByCode.has(opt.legacyPkgCode)) {
      optionByCode.set(opt.legacyPkgCode, opt)
    }
    if (opt.aliases) {
      for (const alias of opt.aliases) {
        const cleanAlias = alias.trim()
        if (cleanAlias && !optionByCode.has(cleanAlias)) {
          optionByCode.set(cleanAlias, opt)
        }
      }
    }
    const baseCode = buildOptionCode(opt.publicDto.sourcePackageId ?? leadOpt.id, "base")
    if (!optionByCode.has(baseCode)) {
      optionByCode.set(baseCode, opt)
    }
  }

  if (internalOptions.length === 1 && supplier?.vendorAdapter === "manual") {
    const sole = internalOptions[0]!
    if (!optionByCode.has("LEAD-OPTION")) optionByCode.set("LEAD-OPTION", sole)
    if (!optionByCode.has("lead")) optionByCode.set("lead", sole)
    const legacyLeadHash = buildOptionCode(leadOpt.id, "lead")
    if (!optionByCode.has(legacyLeadHash)) {
      optionByCode.set(legacyLeadHash, sole)
    }
  }

  return {
    cardBase: boardEntry.cardBase,
    supplierId: boardEntry.supplierId,
    supplierTier: boardEntry.supplierTier,
    priorityRank: boardEntry.priorityRank,
    visibilityMode: boardEntry.visibilityMode,
    roomOccupancyRules: boardEntry.roomOccupancyRules,
    mealIncludedRaw: boardEntry.mealIncludedRaw,
    airlineId: boardEntry.airlineId,
    departureCityId: boardEntry.departureCityId,
    isCurated: boardEntry.isCurated,
    sortOrder: boardEntry.sortOrder,
    defaultLowestPkr: boardEntry.defaultLowestPkr,
    defaultLowestNetPkr: boardEntry.defaultLowestNetPkr,
    options: internalOptions,
    optionByCode,
  }
}

interface SlimMatrixAirlineRow {
  id: string
  name: string
  iataCode: string
  logoUrl: string | null
  isDirectAvailable: boolean
}

interface SlimMatrixCityRow {
  id: string
  cityName: string
  airportCode: string
}

interface SlimMatrixHotelRow {
  id: string
  name: string
  city: "makkah" | "madinah"
  canonicalKey?: string | null
  starRating: number | null
  distanceMeters: number | null
  accessType: "walking" | "shuttle"
  locationNotes: string | null
  imageUrl?: string | null
  galleryUrls?: string[] | null
  googleMapsUrl?: string | null
  latitude?: number | null
  longitude?: number | null
  isVerified?: boolean
}

interface SlimMatrixSupplierRow {
  id: string
  slug?: string | null
  vendorAdapter?: string | null
  supplierTier?: SupplierTierRankKey | null
  priorityRank?: number | null
  supportsCommissionDeduction?: boolean | null
  umrahMarkupMode: MarkupMode
  umrahMarkupValue: number
  infantMarkupMode?: MarkupMode | null
  infantMarkupValue?: number | null
  cwbMarkupValue?: number | null
  commissionDeductionPkr?: number | null
  isActive?: boolean | null
}

interface SlimMatrixDepartureRow {
  id: string
  packageId: string
  batchCode: string
  departureCityId: string
  arrivalAirportCode?: string | null
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  quadPriceOverridePkr: number | null
  triplePriceOverridePkr: number | null
  doublePriceOverridePkr: number | null
  sharingPriceOverridePkr: number | null
  quintPriceOverridePkr: number | null
  outboundFlightNumber: string | null
  outboundTime?: string | null
  outboundArrivalTime?: string | null
  outboundArrivesNextDay?: boolean | null
  returnFlightNumber: string | null
  returnTime?: string | null
  returnArrivalTime?: string | null
  returnArrivesNextDay?: boolean | null
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
  outboundBaggageKg?: number | null
  returnBaggageKg?: number | null
  isDirect?: boolean | null
  stopsCount?: number | null
  viaAirportCode?: string | null
  segmentsJson?: FlightSegmentsJson | null
  seatsPlus?: boolean | null
  canonicalFlightKey?: string | null
}

function shouldSuppressOfflineBuildOrTestLog(err?: unknown): boolean {
  if (
    !process.env.DATABASE_URL_POOLED?.trim() &&
    !process.env.DATABASE_URL?.trim()
  ) {
    return true
  }
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return true
  }
  if (
    (process.env.NODE_ENV === "test" || process.env.VITEST === "true") &&
    err instanceof Error
  ) {
    const combined = `${err.message} ${err.cause instanceof Error ? err.cause.message : ""}`
    if (combined.includes("127.0.0.1:54329")) {
      return true
    }
  }
  return false
}

function materializeBoardOptionDto(
  opt: BoardMatrixOption
): PublicFlightHotelOptionDto {
  const makkah = opt.makkah
  const madinah = opt.madinah
  return buildHydratedPublicOptionDto({
    optionCode: opt.optionCodeOverride || buildOptionCode(opt.packageId, opt.rawRef),
    title: madinah ? `${makkah.name} & ${madinah.name}` : makkah.name,
    makkahNights: opt.makkahNights,
    madinahNights: opt.madinahNights,
    makkahEntry: makkah,
    madinahEntry: madinah,
    orSimilar: opt.orSimilar,
    makkahOrSimilar: opt.makkahOrSimilar,
    madinahOrSimilar: opt.madinahOrSimilar,
    stays: opt.stays,
    seatsRemaining: opt.seatsRemaining,
    includesVisa: opt.includesVisa,
    includesTransport: opt.includesTransport,
    includesZiyarat: opt.includesZiyarat,
    giftedInclusions: opt.giftedInclusions,
    mealIncluded: opt.mealIncluded,
    hotelMealPlan: opt.hotelMealPlan ?? null,
    baggageAllowance: opt.baggageAllowance,
    roomOccupancyRules: opt.roomOccupancyRules,
    tierWinners: opt.tierWinners,
    sourcePackageId: opt.packageId,
    sourceDepartureId: opt.departureId,
    sharingPricePkr: opt.sharingPricePkr,
    quintPricePkr: opt.quintPricePkr,
    quadPricePkr: opt.quadPricePkr,
    triplePricePkr: opt.triplePricePkr,
    doublePricePkr: opt.doublePricePkr,
    childWithoutBedPricePkr: opt.childWithoutBedPricePkr,
    infantPricePkr: opt.infantPricePkr,
    lowestPositivePricePkr: opt.lowestPositivePricePkr,
    lowestPositiveRoomType: opt.lowestPositiveRoomType,
  })
}

function getBoardOptionPriceForRoom(
  opt: BoardMatrixOption,
  roomType: UmrahRoomTypeFilter
): number | null {
  if (roomType === "any") {
    return opt.lowestPositivePricePkr
  }
  const raw =
    roomType === "sharing"
      ? opt.sharingPricePkr
      : roomType === "quint"
        ? opt.quintPricePkr
        : roomType === "quad"
          ? opt.quadPricePkr
          : roomType === "triple"
            ? opt.triplePricePkr
            : opt.doublePricePkr
  return raw > 0 ? raw : null
}

function capBoardOptionsPreservingUniqueHotels(
  options: BoardMatrixOption[],
  maxOptions: number
): BoardMatrixOption[] {
  if (options.length <= maxOptions) {
    return options
  }

  const sorted = [...options].sort((a, b) => {
    const pa = a.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return (
      (a.makkah.distanceMeters ?? 999_999) -
      (b.makkah.distanceMeters ?? 999_999)
    )
  })

  const picked: BoardMatrixOption[] = []
  const pickedSet = new Set<BoardMatrixOption>()
  const coveredMakkah = new Set<string>()
  const coveredMadinah = new Set<string>()

  for (const opt of sorted) {
    if (picked.length >= maxOptions) break
    const needsMakkah = !coveredMakkah.has(opt.makkah.key)
    const needsMadinah = Boolean(
      opt.madinah && !coveredMadinah.has(opt.madinah.key)
    )
    if (needsMakkah || needsMadinah) {
      picked.push(opt)
      pickedSet.add(opt)
      coveredMakkah.add(opt.makkah.key)
      if (opt.madinah) coveredMadinah.add(opt.madinah.key)
    }
  }

  for (const opt of sorted) {
    if (picked.length >= maxOptions) break
    if (!pickedSet.has(opt)) {
      picked.push(opt)
      pickedSet.add(opt)
    }
  }

  return picked
}

function summarizeBoardOptionsMetrics(entryOptions: readonly BoardMatrixOption[]): {
  uniqueMakkahHotels: HotelEntry[]
  uniqueMadinahHotels: HotelEntry[]
  defaultPreviewOption: PublicFlightHotelOptionDto | null
  defaultLowestPkr: number | null
  defaultLowestRoomType: UmrahRoomOccupancyKey | null
  defaultClosestMakkahMeters: number | null
} {
  let bestOpt: BoardMatrixOption | null = null
  let bestSortKey = Number.MAX_SAFE_INTEGER
  let defaultLowestPkr: number | null = null
  let defaultLowestRoomType: UmrahRoomOccupancyKey | null = null
  let defaultClosestMakkahMeters: number | null = null
  const uniqueMakkahMap = new Map<string, HotelEntry>()
  const uniqueMadinahMap = new Map<string, HotelEntry>()

  for (const opt of entryOptions) {
    uniqueMakkahMap.set(opt.makkah.key, opt.makkah)
    if (opt.madinah) {
      uniqueMadinahMap.set(opt.madinah.key, opt.madinah)
    }
    if (opt.makkah.distanceMeters !== null) {
      if (
        defaultClosestMakkahMeters === null ||
        opt.makkah.distanceMeters < defaultClosestMakkahMeters
      ) {
        defaultClosestMakkahMeters = opt.makkah.distanceMeters
      }
    }
    const optPrice = opt.lowestPositivePricePkr
    const score = optPrice ?? Number.MAX_SAFE_INTEGER
    if (
      bestOpt === null ||
      score < bestSortKey ||
      (score === bestSortKey &&
        (opt.makkah.distanceMeters ?? 999_999) <
          (bestOpt.makkah.distanceMeters ?? 999_999))
    ) {
      bestSortKey = score
      bestOpt = opt
      if (optPrice !== null && optPrice > 0) {
        defaultLowestPkr = optPrice
        defaultLowestRoomType = opt.lowestPositiveRoomType
      }
    }
  }

  return {
    uniqueMakkahHotels: Array.from(uniqueMakkahMap.values()),
    uniqueMadinahHotels: Array.from(uniqueMadinahMap.values()),
    defaultPreviewOption: bestOpt ? materializeBoardOptionDto(bestOpt) : null,
    defaultLowestPkr,
    defaultLowestRoomType,
    defaultClosestMakkahMeters,
  }
}

function deduplicateCanonicalBoardFlights(
  rawFlights: readonly BoardFlightEntry[]
): {
  flights: BoardFlightEntry[]
  contributingPkgIdsByPkgAndKey: Map<string, string[]>
  contributingPkgIdsBySlug: Map<string, string[]>
} {
  // Fold "ANY" return-flight keys into a unique matching concrete-return cluster (`EC-072`)
  const clusterMap = buildCanonicalFlightClusterMap(
    rawFlights.map((e) => e.cardBase.canonicalFlightKey)
  )

  const groupByKey = new Map<string, BoardFlightEntry[]>()
  const orderedItems: Array<
    { kind: "single"; entry: BoardFlightEntry } | { kind: "group"; key: string }
  > = []

  for (const entry of rawFlights) {
    const rawKey = entry.cardBase.canonicalFlightKey
    if (!rawKey) {
      orderedItems.push({ kind: "single", entry })
      continue
    }
    const key = clusterMap.get(rawKey) ?? rawKey
    const existing = groupByKey.get(key)
    if (!existing) {
      groupByKey.set(key, [entry])
      orderedItems.push({ kind: "group", key })
    } else {
      existing.push(entry)
    }
  }

  const flights: BoardFlightEntry[] = []
  const contributingPkgIdsByPkgAndKey = new Map<string, string[]>()
  const contributingPkgIdsBySlug = new Map<string, string[]>()

  const registerContributors = (
    group: readonly BoardFlightEntry[],
    canonicalKey: string | undefined,
    pkgIds: string[]
  ): void => {
    for (const member of group) {
      if (canonicalKey) {
        contributingPkgIdsByPkgAndKey.set(
          `${member.cardBase.packageId}::${canonicalKey}`,
          pkgIds
        )
      }
      const slugKey = member.cardBase.slug.toLowerCase()
      const prevSlugList = contributingPkgIdsBySlug.get(slugKey)
      if (!prevSlugList) {
        contributingPkgIdsBySlug.set(slugKey, pkgIds)
      } else {
        contributingPkgIdsBySlug.set(
          slugKey,
          Array.from(new Set([...prevSlugList, ...pkgIds]))
        )
      }
    }
  }

  for (const item of orderedItems) {
    if (item.kind === "single") {
      const single = item.entry
      const pkgIds = [single.cardBase.packageId]
      single.cardBase.contributingPackageIds = pkgIds
      single.cardBase.hasOptionScopedGiftedInclusions =
        computeHasOptionScopedGiftedInclusions(single.options)
      flights.push(single)
      registerContributors(
        [single],
        single.cardBase.canonicalFlightKey,
        pkgIds
      )
      continue
    }

    const fullGroup = groupByKey.get(item.key)!
    if (fullGroup.length === 1) {
      const single = fullGroup[0]!
      const pkgIds = [single.cardBase.packageId]
      single.cardBase.contributingPackageIds = pkgIds
      single.cardBase.canonicalFlightKey = item.key
      single.cardBase.hasOptionScopedGiftedInclusions =
        computeHasOptionScopedGiftedInclusions(single.options)
      flights.push(single)
      registerContributors([single], item.key, pkgIds)
      continue
    }

    const group = filterActiveStandbyMembers(fullGroup)
    const sortedPrimary = [...group].sort(compareFlightEntriesPrimary)
    const primary = sortedPrimary[0]!

    const candidatesByPairKey = new Map<
      string,
      TierMergeCandidate<BoardMatrixOption>[]
    >()

    for (const member of group) {
      for (const opt of member.options) {
        const pairKey = buildCanonicalOptionPairKey({
          makkahHotelName: opt.makkah.name,
          madinahHotelName: opt.madinah?.name ?? null,
          makkahNights: opt.makkahNights,
          madinahNights: opt.madinahNights,
          stayLegCount: opt.stays?.length,
          stays: opt.stays,
        })
        const optionCode = buildOptionCode(opt.packageId, opt.rawRef)
        const cand: TierMergeCandidate<BoardMatrixOption> = {
          option: opt,
          offer: {
            sourcePackageId: opt.packageId,
            sourceDepartureId: opt.departureId,
            optionCode,
            supplierTier: member.supplierTier,
            priorityRank: member.priorityRank,
            visibilityMode: member.visibilityMode,
            departureStatus: member.cardBase.departureStatus,
            seatsRemaining: opt.seatsRemaining,
            netByTier: {
              sharing: opt.netSharingPkr,
              quint: opt.netQuintPkr,
              quad: opt.netQuadPkr,
              triple: opt.netTriplePkr,
              double: opt.netDoublePkr,
            },
            retailByTier: {
              sharing: opt.sharingPricePkr,
              quint: opt.quintPricePkr,
              quad: opt.quadPricePkr,
              triple: opt.triplePricePkr,
              double: opt.doublePricePkr,
            },
            isCurated: member.isCurated,
            distanceMeters: opt.makkah.distanceMeters,
          },
          attribution: {
            sourcePackageId: opt.packageId,
            sourceDepartureId: opt.departureId,
            optionCode,
            seatsRemaining: opt.seatsRemaining,
            includesVisa: opt.includesVisa,
            includesTransport: opt.includesTransport,
            includesZiyarat: opt.includesZiyarat,
            giftedInclusions: [...opt.giftedInclusions],
            mealIncluded: opt.mealIncluded,
            baggageAllowance: opt.baggageAllowance,
            roomOccupancyRules: { ...opt.roomOccupancyRules },
            childWithoutBedPricePkr: toNonNegInt(opt.childWithoutBedPricePkr),
            infantPricePkr: toNonNegInt(opt.infantPricePkr),
            makkahOrSimilar: opt.makkahOrSimilar,
            madinahOrSimilar: opt.madinahOrSimilar,
            hotelMealPlan: opt.hotelMealPlan ?? null,
          },
        }
        const bucket = candidatesByPairKey.get(pairKey)
        if (bucket) {
          bucket.push(cand)
        } else {
          candidatesByPairKey.set(pairKey, [cand])
        }
      }
    }

    const mergedRawOptions: BoardMatrixOption[] = []
    for (const bucket of candidatesByPairKey.values()) {
      const merged = mergeOptionCandidatesByTier(bucket)
      mergedRawOptions.push({
        ...merged.leadOption,
        sharingPricePkr: merged.prices.sharingPricePkr,
        quintPricePkr: merged.prices.quintPricePkr,
        quadPricePkr: merged.prices.quadPricePkr,
        triplePricePkr: merged.prices.triplePricePkr,
        doublePricePkr: merged.prices.doublePricePkr,
        lowestPositivePricePkr: merged.prices.lowestPositivePricePkr,
        lowestPositiveRoomType: merged.prices.lowestPositiveRoomType,
        ...(merged.tierWinners ? { tierWinners: merged.tierWinners } : {}),
      })
    }

    const cappedOptions = capBoardOptionsPreservingUniqueHotels(
      mergedRawOptions,
      MAX_BOARD_OPTIONS_PER_FLIGHT
    )
    const summary = summarizeBoardOptionsMetrics(cappedOptions)
    const contributingPackageIds = Array.from(
      new Set(fullGroup.map((e) => e.cardBase.packageId))
    )
    const hasOptionScopedGiftedInclusions =
      computeHasOptionScopedGiftedInclusions(cappedOptions)

    const firstWithLogo = group.find((e) => Boolean(e.cardBase.airlineLogoUrl))
    const firstWithOutArr = group.find((e) =>
      Boolean(e.cardBase.outboundArrivalTime)
    )
    const firstWithRetDep = group.find((e) =>
      Boolean(e.cardBase.returnDepartureTime)
    )
    const firstWithRetArr = group.find((e) =>
      Boolean(e.cardBase.returnArrivalTime)
    )

    flights.push({
      cardBase: {
        ...primary.cardBase,
        airlineLogoUrl:
          primary.cardBase.airlineLogoUrl ??
          firstWithLogo?.cardBase.airlineLogoUrl ??
          null,
        outboundArrivalTime:
          primary.cardBase.outboundArrivalTime ??
          firstWithOutArr?.cardBase.outboundArrivalTime ??
          null,
        outboundArrivesNextDay: group.some(
          (e) => e.cardBase.outboundArrivesNextDay === true
        ),
        returnDepartureTime:
          primary.cardBase.returnDepartureTime ??
          firstWithRetDep?.cardBase.returnDepartureTime ??
          null,
        returnArrivalTime:
          primary.cardBase.returnArrivalTime ??
          firstWithRetArr?.cardBase.returnArrivalTime ??
          null,
        returnArrivesNextDay: group.some(
          (e) => e.cardBase.returnArrivesNextDay === true
        ),
        baggageAllowance: primary.cardBase.baggageAllowance,
        mealIncluded: primary.cardBase.mealIncluded,
        seatsRemaining: primary.cardBase.seatsRemaining,
        totalSeats: primary.cardBase.totalSeats,
        departureStatus: primary.cardBase.departureStatus,
        includesVisa: primary.cardBase.includesVisa,
        includesTransport: primary.cardBase.includesTransport,
        includesZiyarat: primary.cardBase.includesZiyarat,
        giftedInclusions: primary.cardBase.giftedInclusions ?? [],
        hasOptionScopedGiftedInclusions,
        canonicalFlightKey: item.key,
        contributingPackageIds,
        totalOptionsCount: Math.max(
          mergedRawOptions.length,
          ...group.map((e) => e.cardBase.totalOptionsCount)
        ),
        isFeatured: group.some((e) => e.cardBase.isFeatured),
      },
      supplierId: primary.supplierId,
      supplierTier: primary.supplierTier,
      priorityRank: primary.priorityRank,
      visibilityMode: primary.visibilityMode,
      roomOccupancyRules: primary.roomOccupancyRules,
      mealIncludedRaw: primary.mealIncludedRaw,
      airlineId: primary.airlineId,
      departureCityId: primary.departureCityId,
      isCurated: primary.isCurated,
      sortOrder: primary.sortOrder,
      defaultLowestNetPkr: computeLowestOptionNetPkr(cappedOptions),
      options: cappedOptions,
      ...summary,
    })

    registerContributors(fullGroup, item.key, contributingPackageIds)
  }

  return {
    flights,
    contributingPkgIdsByPkgAndKey,
    contributingPkgIdsBySlug,
  }
}

async function buildFlightMatrixIndex(
  inventoryRevision?: number
): Promise<FlightMatrixIndex> {
  const todayPktIso = getTodayPktIso()

  const [fgRows, optionRows, airlineRows, cityRows, supplierRows, hotelRows, aliasRows] =
    await Promise.all([
      db
        .select(MATRIX_FLIGHT_GROUP_SELECT)
        .from(schema.umrahFlightGroups)
        .where(
          and(
            isNull(schema.umrahFlightGroups.archivedAt),
            ne(schema.umrahFlightGroups.status, "closed"),
            or(
              eq(schema.umrahFlightGroups.packageMode, "land_only"),
              gte(schema.umrahFlightGroups.departureDate, todayPktIso)
            )
          )
        )
        .orderBy(asc(schema.umrahFlightGroups.departureDate)),
      db
        .select(MATRIX_OPTION_FULL_SELECT)
        .from(schema.umrahPackageOptions)
        .where(
          and(
            eq(schema.umrahPackageOptions.isPublished, true),
            isNull(schema.umrahPackageOptions.archivedAt)
          )
        ),
      db.select(MATRIX_AIRLINE_SELECT).from(schema.airlines),
      db.select(MATRIX_CITY_SELECT).from(schema.departureCities),
      db.select(MATRIX_SUPPLIER_SELECT).from(schema.suppliers),
      db.select(MATRIX_HOTEL_SELECT).from(schema.hotels),
      db.select(MATRIX_HOTEL_ALIAS_SELECT).from(schema.hotelAliases),
    ])

  const supplierById = new Map(supplierRows.map((s) => [s.id, s]))
  const activeFgIds = new Set(
    fgRows
      .filter((fg) => supplierById.get(fg.supplierId)?.isActive !== false)
      .map((fg) => fg.id)
  )

  const optionsByFgId = new Map<string, SlimV2OptionFullRow[]>()
  const neededOptionIds: string[] = []
  for (const opt of optionRows) {
    if (!activeFgIds.has(opt.flightGroupId)) continue
    if (supplierById.get(opt.supplierId)?.isActive === false) continue
    const list = optionsByFgId.get(opt.flightGroupId) ?? []
    list.push(opt)
    optionsByFgId.set(opt.flightGroupId, list)
    neededOptionIds.push(opt.id)
  }

  const stayLegsByOptId = await fetchMatrixStayLegsChunked(neededOptionIds)
  const { hotelsByKey, hotelById, lookup } = buildCanonicalHotelLookupMaps(
    hotelRows,
    aliasRows
  )
  const airlineById = new Map(airlineRows.map((a) => [a.id, a]))
  const cityById = new Map(cityRows.map((c) => [c.id, c]))

  const rawFlights: BoardFlightEntry[] = []
  for (const fg of fgRows) {
    if (!activeFgIds.has(fg.id)) continue
    const fgOpts = optionsByFgId.get(fg.id) ?? []
    if (fgOpts.length === 0) continue

    try {
      const entry = buildV2BoardFlightEntry({
        fg,
        options: fgOpts,
        stayLegsByOptId,
        airline: fg.airlineId ? (airlineById.get(fg.airlineId) ?? null) : null,
        supplier: supplierById.get(fg.supplierId) ?? null,
        cityById,
        hotelById,
        hotelsByKey,
        lookup,
      })
      if (entry) {
        rawFlights.push(entry)
      }
    } catch (err) {
      if (!shouldSuppressOfflineBuildOrTestLog(err)) {
        logger.warn("umrah_flight_matrix_package_expand_failed", {
          flightGroupId: fg.id,
          batchCode: fg.batchCode,
          error: serializeError(err),
        })
      }
    }
  }

  const deduped = deduplicateCanonicalBoardFlights(rawFlights)

  return {
    builtAtMs: Date.now(),
    builtAtIso: new Date().toISOString(),
    inventoryRevision,
    isSlimFallback: false,
    isDegradedFallback: false,
    hotelsByKey,
    flights: deduped.flights,
    contributingPkgIdsByPkgAndKey: deduped.contributingPkgIdsByPkgAndKey,
    contributingPkgIdsBySlug: deduped.contributingPkgIdsBySlug,
  }
}

async function buildSlimFallbackFlightMatrixIndex(): Promise<FlightMatrixIndex> {
  const todayPktIso = getTodayPktIso()

  const [fgRows, optionRows, airlineRows, cityRows, hotelRows, aliasRows, supplierRows] =
    await Promise.all([
      db
        .select(MATRIX_FLIGHT_GROUP_SELECT)
        .from(schema.umrahFlightGroups)
        .where(
          and(
            isNull(schema.umrahFlightGroups.archivedAt),
            ne(schema.umrahFlightGroups.status, "closed"),
            or(
              eq(schema.umrahFlightGroups.packageMode, "land_only"),
              gte(schema.umrahFlightGroups.departureDate, todayPktIso)
            )
          )
        )
        .orderBy(asc(schema.umrahFlightGroups.departureDate)),
      db
        .select(MATRIX_OPTION_PUBLIC_SELECT)
        .from(schema.umrahPackageOptions)
        .where(
          and(
            eq(schema.umrahPackageOptions.isPublished, true),
            isNull(schema.umrahPackageOptions.archivedAt)
          )
        ),
      db.select(MATRIX_AIRLINE_SELECT).from(schema.airlines),
      db.select(MATRIX_CITY_SELECT).from(schema.departureCities),
      db.select(MATRIX_HOTEL_SELECT).from(schema.hotels),
      db.select(MATRIX_HOTEL_ALIAS_SELECT).from(schema.hotelAliases),
      (async () => {
        try {
          return await db
            .select({
              id: schema.suppliers.id,
              isActive: schema.suppliers.isActive,
            })
            .from(schema.suppliers)
        } catch {
          return [] as Array<{ id: string; isActive: boolean }>
        }
      })(),
    ])

  const inactiveSupplierIds = new Set(
    supplierRows.filter((s) => s.isActive === false).map((s) => s.id)
  )
  const optionsByFgId = new Map<string, SlimV2OptionPublicRow[]>()
  const neededOptionIds: string[] = []
  for (const opt of optionRows) {
    if (inactiveSupplierIds.has(opt.supplierId)) continue
    const list = optionsByFgId.get(opt.flightGroupId) ?? []
    list.push(opt)
    optionsByFgId.set(opt.flightGroupId, list)
    neededOptionIds.push(opt.id)
  }

  const stayLegsByOptId = await fetchMatrixStayLegsChunked(neededOptionIds)
  const { hotelsByKey, hotelById, lookup } = buildCanonicalHotelLookupMaps(
    hotelRows,
    aliasRows
  )
  const airlineById = new Map(airlineRows.map((a) => [a.id, a]))
  const cityById = new Map(cityRows.map((c) => [c.id, c]))

  const rawFlights: BoardFlightEntry[] = []
  for (const fg of fgRows) {
    if (inactiveSupplierIds.has(fg.supplierId)) continue
    const fgOpts = optionsByFgId.get(fg.id) ?? []
    if (fgOpts.length === 0) continue

    const entry = buildV2BoardFlightEntry({
      fg,
      options: fgOpts,
      stayLegsByOptId,
      airline: fg.airlineId ? (airlineById.get(fg.airlineId) ?? null) : null,
      supplier: null,
      cityById,
      hotelById,
      hotelsByKey,
      lookup,
    })
    if (entry) {
      rawFlights.push(entry)
    }
  }

  const deduped = deduplicateCanonicalBoardFlights(rawFlights)

  return {
    builtAtMs: Date.now(),
    builtAtIso: new Date().toISOString(),
    isSlimFallback: true,
    isDegradedFallback: true,
    hotelsByKey,
    flights: deduped.flights,
    contributingPkgIdsByPkgAndKey: deduped.contributingPkgIdsByPkgAndKey,
    contributingPkgIdsBySlug: deduped.contributingPkgIdsBySlug,
  }
}

export async function loadSinglePackageEntries(lookupInput: {
  slug?: string
  packageId?: string
  includeInactive?: boolean
  includeWithoutFutureDepartures?: boolean
}): Promise<InternalFlightEntry[]> {
  const cleanSlug = lookupInput.slug?.trim().toLowerCase() || undefined
  const rawPkgId = lookupInput.packageId?.trim()
  const validPkgId = rawPkgId && UUID_RE.test(rawPkgId) ? rawPkgId : undefined
  const includeInactive = lookupInput.includeInactive === true
  const includeWithoutFutureDepartures =
    lookupInput.includeWithoutFutureDepartures === true

  if (!validPkgId && !cleanSlug) {
    return []
  }

  const whereMatch =
    validPkgId && cleanSlug
      ? or(
          eq(schema.umrahPackageOptions.id, validPkgId),
          eq(schema.umrahPackageOptions.slug, cleanSlug)
        )
      : validPkgId
        ? eq(schema.umrahPackageOptions.id, validPkgId)
        : eq(schema.umrahPackageOptions.slug, cleanSlug!)

  const [targetOpt] = await db
    .select(MATRIX_OPTION_FULL_SELECT)
    .from(schema.umrahPackageOptions)
    .where(
      includeInactive
        ? whereMatch
        : and(
            eq(schema.umrahPackageOptions.isPublished, true),
            isNull(schema.umrahPackageOptions.archivedAt),
            whereMatch
          )
    )
    .limit(1)

  if (!targetOpt) {
    return []
  }

  const todayPktIso = getTodayPktIso()
  const [fgRows, siblingOpts] = await Promise.all([
    db
      .select(MATRIX_FLIGHT_GROUP_SELECT)
      .from(schema.umrahFlightGroups)
      .where(
        includeInactive
          ? eq(schema.umrahFlightGroups.id, targetOpt.flightGroupId)
          : and(
              eq(schema.umrahFlightGroups.id, targetOpt.flightGroupId),
              isNull(schema.umrahFlightGroups.archivedAt),
              ...(includeWithoutFutureDepartures
                ? []
                : [
                    ne(schema.umrahFlightGroups.status, "closed"),
                    or(
                      eq(schema.umrahFlightGroups.packageMode, "land_only"),
                      gte(schema.umrahFlightGroups.departureDate, todayPktIso)
                    ),
                  ])
            )
      )
      .limit(1),
    db
      .select(MATRIX_OPTION_FULL_SELECT)
      .from(schema.umrahPackageOptions)
      .where(
        includeInactive
          ? eq(schema.umrahPackageOptions.flightGroupId, targetOpt.flightGroupId)
          : and(
              eq(
                schema.umrahPackageOptions.flightGroupId,
                targetOpt.flightGroupId
              ),
              eq(schema.umrahPackageOptions.isPublished, true),
              isNull(schema.umrahPackageOptions.archivedAt)
            )
      ),
  ])

  const fg = fgRows[0]
  if (!fg) {
    return []
  }

  const optionsForGroup =
    siblingOpts.length > 0 ? siblingOpts : [targetOpt]

  const [stayLegsByOptId, airlineRows, supplierRows, cityRows] =
    await Promise.all([
      fetchMatrixStayLegsChunked(optionsForGroup.map((o) => o.id)),
      fg.airlineId
        ? db
            .select(MATRIX_AIRLINE_SELECT)
            .from(schema.airlines)
            .where(eq(schema.airlines.id, fg.airlineId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select(MATRIX_SUPPLIER_SELECT)
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, targetOpt.supplierId))
        .limit(1),
      fg.departureCityId
        ? db
            .select(MATRIX_CITY_SELECT)
            .from(schema.departureCities)
            .where(eq(schema.departureCities.id, fg.departureCityId))
            .limit(1)
        : Promise.resolve([]),
    ])

  if (!includeInactive && supplierRows[0]?.isActive === false) {
    return []
  }

  const hotelIds = new Set<string>()
  const aliasTokens = new Set<string>()
  const canonicalKeys = new Set<string>()
  const rawNamesLower = new Set<string>()

  for (const legs of stayLegsByOptId.values()) {
    for (const leg of legs) {
      if (leg.hotelId) hotelIds.add(leg.hotelId)
      const trimmed = leg.hotelNameSnapshot.trim()
      if (trimmed) {
        rawNamesLower.add(trimmed.toLowerCase())
        const c = canonicalizeHotelName(leg.city, trimmed)
        if (c.canonicalKey) {
          canonicalKeys.add(c.canonicalKey)
          aliasTokens.add(c.canonicalKey)
        }
        if (c.normalizedAlias) {
          aliasTokens.add(c.normalizedAlias)
        }
      }
    }
  }

  const aliasRows =
    aliasTokens.size > 0
      ? await db
          .select(MATRIX_HOTEL_ALIAS_SELECT)
          .from(schema.hotelAliases)
          .where(
            inArray(
              schema.hotelAliases.normalizedAlias,
              Array.from(aliasTokens)
            )
          )
      : []

  for (const alias of aliasRows) {
    hotelIds.add(alias.hotelId)
  }

  const hotelPredicates = [
    ...(hotelIds.size > 0
      ? [inArray(schema.hotels.id, Array.from(hotelIds))]
      : []),
    ...(canonicalKeys.size > 0
      ? [inArray(schema.hotels.canonicalKey, Array.from(canonicalKeys))]
      : []),
    ...(rawNamesLower.size > 0
      ? [inArray(sql`lower(${schema.hotels.name})`, Array.from(rawNamesLower))]
      : []),
  ]
  const hotelRows =
    hotelPredicates.length > 0
      ? await db
          .select(MATRIX_HOTEL_SELECT)
          .from(schema.hotels)
          .where(
            hotelPredicates.length === 1
              ? hotelPredicates[0]
              : or(...hotelPredicates)
          )
      : []

  const { hotelsByKey, hotelById, lookup } = buildCanonicalHotelLookupMaps(
    hotelRows,
    aliasRows
  )
  const cityById = new Map(cityRows.map((c) => [c.id, c]))

  const entry = buildV2InternalFlightEntry({
    fg,
    options: optionsForGroup,
    stayLegsByOptId,
    airline: airlineRows[0] ?? null,
    supplier: supplierRows[0] ?? null,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
    preferredLeadOptionId: targetOpt.id,
  })

  return entry ? [entry] : []
}

async function loadBatchSiblingPackageEntries(
  packageIds: readonly string[]
): Promise<Map<string, InternalFlightEntry[]>> {
  const result = new Map<string, InternalFlightEntry[]>()
  const uniqueIds = Array.from(new Set(packageIds.filter(Boolean)))
  if (uniqueIds.length === 0) return result

  const todayPktIso = getTodayPktIso()
  const seedOptions = await db
    .select({
      id: schema.umrahPackageOptions.id,
      flightGroupId: schema.umrahPackageOptions.flightGroupId,
    })
    .from(schema.umrahPackageOptions)
    .where(
      and(
        eq(schema.umrahPackageOptions.isPublished, true),
        isNull(schema.umrahPackageOptions.archivedAt),
        inArray(schema.umrahPackageOptions.id, uniqueIds)
      )
    )

  for (const id of uniqueIds) result.set(id, [])
  if (seedOptions.length === 0) return result

  const flightGroupIds = Array.from(
    new Set(seedOptions.map((o) => o.flightGroupId))
  )

  const [fgRows, allOptRows] = await Promise.all([
    db
      .select(MATRIX_FLIGHT_GROUP_SELECT)
      .from(schema.umrahFlightGroups)
      .where(
        and(
          inArray(schema.umrahFlightGroups.id, flightGroupIds),
          isNull(schema.umrahFlightGroups.archivedAt),
          ne(schema.umrahFlightGroups.status, "closed"),
          or(
            eq(schema.umrahFlightGroups.packageMode, "land_only"),
            gte(schema.umrahFlightGroups.departureDate, todayPktIso)
          )
        )
      ),
    db
      .select(MATRIX_OPTION_FULL_SELECT)
      .from(schema.umrahPackageOptions)
      .where(
        and(
          inArray(schema.umrahPackageOptions.flightGroupId, flightGroupIds),
          eq(schema.umrahPackageOptions.isPublished, true),
          isNull(schema.umrahPackageOptions.archivedAt)
        )
      ),
  ])

  if (fgRows.length === 0 || allOptRows.length === 0) return result

  const airlineIds = Array.from(
    new Set(
      fgRows.map((fg) => fg.airlineId).filter((id): id is string => Boolean(id))
    )
  )
  const supplierIds = Array.from(new Set(fgRows.map((fg) => fg.supplierId)))
  const cityIds = Array.from(
    new Set(
      fgRows
        .map((fg) => fg.departureCityId)
        .filter((id): id is string => Boolean(id))
    )
  )

  const [stayLegsByOptId, airlineRows, supplierRows, cityRows] =
    await Promise.all([
      fetchMatrixStayLegsChunked(allOptRows.map((o) => o.id)),
      airlineIds.length > 0
        ? db
            .select(MATRIX_AIRLINE_SELECT)
            .from(schema.airlines)
            .where(inArray(schema.airlines.id, airlineIds))
        : Promise.resolve([]),
      supplierIds.length > 0
        ? db
            .select(MATRIX_SUPPLIER_SELECT)
            .from(schema.suppliers)
            .where(inArray(schema.suppliers.id, supplierIds))
        : Promise.resolve([]),
      cityIds.length > 0
        ? db
            .select(MATRIX_CITY_SELECT)
            .from(schema.departureCities)
            .where(inArray(schema.departureCities.id, cityIds))
        : Promise.resolve([]),
    ])

  const hotelIds = new Set<string>()
  const aliasTokens = new Set<string>()
  const canonicalKeys = new Set<string>()
  const rawNamesLower = new Set<string>()

  for (const legs of stayLegsByOptId.values()) {
    for (const leg of legs) {
      if (leg.hotelId) hotelIds.add(leg.hotelId)
      const trimmed = leg.hotelNameSnapshot.trim()
      if (trimmed) {
        rawNamesLower.add(trimmed.toLowerCase())
        const c = canonicalizeHotelName(leg.city, trimmed)
        if (c.canonicalKey) {
          canonicalKeys.add(c.canonicalKey)
          aliasTokens.add(c.canonicalKey)
        }
        if (c.normalizedAlias) aliasTokens.add(c.normalizedAlias)
      }
    }
  }

  const aliasRows =
    aliasTokens.size > 0
      ? await db
          .select(MATRIX_HOTEL_ALIAS_SELECT)
          .from(schema.hotelAliases)
          .where(
            inArray(
              schema.hotelAliases.normalizedAlias,
              Array.from(aliasTokens)
            )
          )
      : []

  for (const a of aliasRows) hotelIds.add(a.hotelId)

  const hotelPredicates = [
    ...(hotelIds.size > 0
      ? [inArray(schema.hotels.id, Array.from(hotelIds))]
      : []),
    ...(canonicalKeys.size > 0
      ? [inArray(schema.hotels.canonicalKey, Array.from(canonicalKeys))]
      : []),
    ...(rawNamesLower.size > 0
      ? [inArray(sql`lower(${schema.hotels.name})`, Array.from(rawNamesLower))]
      : []),
  ]
  const hotelRows =
    hotelPredicates.length > 0
      ? await db
          .select(MATRIX_HOTEL_SELECT)
          .from(schema.hotels)
          .where(
            hotelPredicates.length === 1
              ? hotelPredicates[0]
              : or(...hotelPredicates)
          )
      : []

  const { hotelsByKey, hotelById, lookup } = buildCanonicalHotelLookupMaps(
    hotelRows,
    aliasRows
  )
  const airlineById = new Map(airlineRows.map((a) => [a.id, a]))
  const supplierById = new Map(supplierRows.map((s) => [s.id, s]))
  const cityById = new Map(cityRows.map((c) => [c.id, c]))
  const fgById = new Map(fgRows.map((fg) => [fg.id, fg]))
  const optsByFgId = new Map<string, SlimV2OptionFullRow[]>()
  for (const opt of allOptRows) {
    const list = optsByFgId.get(opt.flightGroupId) ?? []
    list.push(opt)
    optsByFgId.set(opt.flightGroupId, list)
  }

  for (const seed of seedOptions) {
    const fg = fgById.get(seed.flightGroupId)
    if (!fg) continue
    const supplier = supplierById.get(fg.supplierId) ?? null
    if (supplier?.isActive === false) continue
    const fgOpts = optsByFgId.get(fg.id) ?? []
    if (fgOpts.length === 0) continue

    const entry = buildV2InternalFlightEntry({
      fg,
      options: fgOpts,
      stayLegsByOptId,
      airline: fg.airlineId ? (airlineById.get(fg.airlineId) ?? null) : null,
      supplier,
      cityById,
      hotelById,
      hotelsByKey,
      lookup,
      preferredLeadOptionId: seed.id,
    })
    if (entry) {
      result.set(seed.id, [entry])
    }
  }

  return result
}

async function getFlightEntriesBatchByPackageIds(
  packageIds: readonly string[]
): Promise<InternalFlightEntry[][]> {
  const uniqueIds = Array.from(new Set(packageIds.filter(Boolean)))
  if (uniqueIds.length === 0) return []

  const isTestEnv =
    process.env.NODE_ENV === "test" ||
    process.env.VITEST === "true" ||
    typeof process.env.JEST_WORKER_ID === "string"
  if (isTestEnv) {
    return Promise.all(
      uniqueIds.map((id) => getFlightEntriesForLookup({ packageId: id }))
    )
  }

  const now = Date.now()
  const observedRevision = await getCoalescedInventoryRevision()
  const epochAtStart = globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0
  const cache = globalForMatrix.__alRamlahSinglePackageCache
  const inFlight = globalForMatrix.__alRamlahSinglePackageInFlight

  const resolved = new Map<string, InternalFlightEntry[]>()
  const pendingWaiters: Array<{ id: string; promise: Promise<InternalFlightEntry[]> }> = []
  const missingIds: string[] = []

  for (const id of uniqueIds) {
    const key = `id:${id}`
    const hit = cache?.get(key)
    if (
      hit &&
      now - hit.builtAtMs < CACHE_TTL_MS &&
      hit.inventoryRevision === observedRevision
    ) {
      resolved.set(id, hit.entries)
      continue
    }
    const existingFlight = inFlight?.get(key)
    if (existingFlight) {
      pendingWaiters.push({ id, promise: existingFlight })
      continue
    }
    missingIds.push(id)
  }

  if (missingIds.length > 0) {
    if (!globalForMatrix.__alRamlahSinglePackageInFlight) {
      globalForMatrix.__alRamlahSinglePackageInFlight = new Map()
    }
    const flightMap = globalForMatrix.__alRamlahSinglePackageInFlight
    const batchPromise = loadBatchSiblingPackageEntries(missingIds).catch(
      () => new Map<string, InternalFlightEntry[]>()
    )
    for (const id of missingIds) {
      const key = `id:${id}`
      const perIdPromise = batchPromise.then((map) => map.get(id) ?? [])
      flightMap.set(key, perIdPromise)
    }

    const loadedMap = await batchPromise
    const canPersist =
      (globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0) === epochAtStart
    if (canPersist && !globalForMatrix.__alRamlahSinglePackageCache) {
      globalForMatrix.__alRamlahSinglePackageCache = new Map()
    }
    const targetCache = globalForMatrix.__alRamlahSinglePackageCache
    for (const id of missingIds) {
      const key = `id:${id}`
      flightMap.delete(key)
      const entries = loadedMap.get(id) ?? []
      resolved.set(id, entries)
      if (canPersist && targetCache) {
        if (targetCache.size >= 150) {
          const oldestKey = targetCache.keys().next().value
          if (oldestKey !== undefined) targetCache.delete(oldestKey)
        }
        targetCache.set(key, {
          builtAtMs: now,
          inventoryRevision: observedRevision,
          entries,
        })
      }
    }
  }

  if (pendingWaiters.length > 0) {
    const waited = await Promise.all(pendingWaiters.map((w) => w.promise))
    pendingWaiters.forEach((w, i) => resolved.set(w.id, waited[i] ?? []))
  }

  return uniqueIds.map((id) => resolved.get(id) ?? [])
}

async function getFlightEntriesForLookup(lookup: {
  slugOrId?: string
  packageId?: string
  bypassCache?: boolean
  includeInactive?: boolean
  includeWithoutFutureDepartures?: boolean
}): Promise<InternalFlightEntry[]> {
  const now = Date.now()
  const includeInactive = lookup.includeInactive === true
  const includeWithoutFutureDepartures =
    lookup.includeWithoutFutureDepartures === true
  const bypassSinglePackageCache =
    includeInactive || includeWithoutFutureDepartures

  const cacheKey = lookup.packageId
    ? `id:${lookup.packageId.trim()}`
    : lookup.slugOrId
      ? `slugOrId:${lookup.slugOrId.trim().toLowerCase()}`
      : ""
  if (!cacheKey) return []

  const isTestEnv =
    process.env.NODE_ENV === "test" ||
    process.env.VITEST === "true" ||
    typeof process.env.JEST_WORKER_ID === "string"

  const useSinglePackageCache = !isTestEnv && !bypassSinglePackageCache
  const observedRevision = useSinglePackageCache
    ? await getCoalescedInventoryRevision()
    : 1
  const epochAtStart = globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0

  if (useSinglePackageCache && !lookup.bypassCache) {
    const hit = globalForMatrix.__alRamlahSinglePackageCache?.get(cacheKey)
    if (
      hit &&
      now - hit.builtAtMs < CACHE_TTL_MS &&
      hit.inventoryRevision === observedRevision
    ) {
      return hit.entries
    }
    const existingFlight =
      globalForMatrix.__alRamlahSinglePackageInFlight?.get(cacheKey)
    if (existingFlight) {
      return existingFlight
    }
  }

  const runLoad = async (): Promise<InternalFlightEntry[]> => {
    let entries: InternalFlightEntry[] = []
    try {
      if (lookup.packageId) {
        entries = await loadSinglePackageEntries({
          packageId: lookup.packageId,
          includeInactive,
          includeWithoutFutureDepartures,
        })
      } else if (lookup.slugOrId) {
        const trimmed = lookup.slugOrId.trim()
        const slug = trimmed.toLowerCase()
        entries = UUID_RE.test(trimmed)
          ? await loadSinglePackageEntries({
              packageId: trimmed,
              slug,
              includeInactive,
              includeWithoutFutureDepartures,
            })
          : await loadSinglePackageEntries({
              slug,
              includeInactive,
              includeWithoutFutureDepartures,
            })
      }
    } catch {
      return []
    }

    if (
      useSinglePackageCache &&
      (globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0) === epochAtStart
    ) {
      if (!globalForMatrix.__alRamlahSinglePackageCache) {
        globalForMatrix.__alRamlahSinglePackageCache = new Map()
      }
      const map = globalForMatrix.__alRamlahSinglePackageCache
      if (map.size >= 150) {
        const oldestKey = map.keys().next().value
        if (oldestKey !== undefined) {
          map.delete(oldestKey)
        }
      }
      map.set(cacheKey, {
        builtAtMs: now,
        inventoryRevision: observedRevision,
        entries,
      })
    }

    return entries
  }

  if (useSinglePackageCache && !lookup.bypassCache) {
    if (!globalForMatrix.__alRamlahSinglePackageInFlight) {
      globalForMatrix.__alRamlahSinglePackageInFlight = new Map()
    }
    const flightMap = globalForMatrix.__alRamlahSinglePackageInFlight
    const promise = runLoad().finally(() => {
      if (flightMap.get(cacheKey) === promise) {
        flightMap.delete(cacheKey)
      }
    })
    flightMap.set(cacheKey, promise)
    return promise
  }

  return runLoad()
}

async function fetchPublicHomeFeaturedFlightsTop(
  maxCards = 24
): Promise<PublicFlightGroupCardDto[]> {
  const todayPktIso = getTodayPktIso()
  const candidateLimit = Math.max(48, maxCards * 4)

  const [joinedRows, airlineRows, cityRows, supplierRows] = await Promise.all([
    db
      .select({
        fg: MATRIX_FLIGHT_GROUP_SELECT,
        opt: MATRIX_OPTION_PUBLIC_SELECT,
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
          ne(schema.umrahFlightGroups.status, "closed"),
          or(
            eq(schema.umrahFlightGroups.packageMode, "land_only"),
            gte(schema.umrahFlightGroups.departureDate, todayPktIso)
          )
        )
      )
      .orderBy(
        desc(schema.umrahPackageOptions.isFeatured),
        desc(schema.umrahPackageOptions.isLeadOption),
        asc(schema.umrahFlightGroups.departureDate),
        asc(schema.umrahPackageOptions.leadPricePkr)
      )
      .limit(candidateLimit),
    db
      .select(MATRIX_AIRLINE_SELECT)
      .from(schema.airlines)
      .where(eq(schema.airlines.isActive, true)),
    db.select(MATRIX_CITY_SELECT).from(schema.departureCities),
    db
      .select({ id: schema.suppliers.id, isActive: schema.suppliers.isActive })
      .from(schema.suppliers),
  ])

  const inactiveSupplierIds = new Set(
    supplierRows.filter((s) => s.isActive === false).map((s) => s.id)
  )

  const seenFgIds = new Set<string>()
  const picked: Array<{
    fg: SlimV2FlightGroupRow
    opt: SlimV2OptionPublicRow
    lowestPositivePricePkr: number | null
  }> = []

  for (const row of joinedRows) {
    if (
      inactiveSupplierIds.has(row.fg.supplierId) ||
      inactiveSupplierIds.has(row.opt.supplierId)
    ) {
      continue
    }
    if (seenFgIds.has(row.fg.id)) continue
    seenFgIds.add(row.fg.id)
    const { lowestPositivePricePkr } = computeLowestOptionPrice({
      sharingPricePkr: toNonNegInt(row.opt.sharingPkr),
      quintPricePkr: toNonNegInt(row.opt.quintPkr),
      quadPricePkr: toNonNegInt(row.opt.quadPkr),
      triplePricePkr: toNonNegInt(row.opt.triplePkr),
      doublePricePkr: toNonNegInt(row.opt.doublePkr),
    })
    picked.push({ fg: row.fg, opt: row.opt, lowestPositivePricePkr })
  }

  picked.sort((a, b) => {
    const featuredDiff = Number(b.opt.isFeatured) - Number(a.opt.isFeatured)
    if (featuredDiff !== 0) return featuredDiff
    const da = a.fg.departureDate ?? "9999-12-31"
    const dbDate = b.fg.departureDate ?? "9999-12-31"
    if (da !== dbDate) return da.localeCompare(dbDate)
    const pa = a.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
    return pa - pb
  })

  const selected = picked.slice(0, maxCards)
  if (selected.length === 0) {
    return []
  }

  const stayLegsByOptId = await fetchMatrixStayLegsChunked(
    selected.map((s) => s.opt.id)
  )
  const hotelIdsNeeded = Array.from(
    new Set(
      Array.from(stayLegsByOptId.values())
        .flatMap((legs) => legs.map((l) => l.hotelId))
        .filter((id): id is string => Boolean(id))
    )
  )
  const hotelRows =
    hotelIdsNeeded.length > 0
      ? await db
          .select(MATRIX_HOTEL_SELECT)
          .from(schema.hotels)
          .where(inArray(schema.hotels.id, hotelIdsNeeded))
      : []

  const { hotelsByKey, hotelById, lookup } =
    buildCanonicalHotelLookupMaps(hotelRows)
  const airlineById = new Map(airlineRows.map((a) => [a.id, a]))
  const cityById = new Map(cityRows.map((c) => [c.id, c]))

  const cards: PublicFlightGroupCardDto[] = []
  for (const item of selected) {
    const entry = buildV2BoardFlightEntry({
      fg: item.fg,
      options: [item.opt],
      stayLegsByOptId,
      airline: item.fg.airlineId
        ? (airlineById.get(item.fg.airlineId) ?? null)
        : null,
      supplier: null,
      cityById,
      hotelById,
      hotelsByKey,
      lookup,
    })
    if (entry) {
      cards.push(
        buildBoardFlightCardFromMatches(entry, entry.options, "any", true)
      )
    }
  }
  return cards
}

const loadHomeFeaturedFlightsCached = createPublicCachedLoader(
  async (): Promise<PublicFlightGroupCardDto[]> =>
    fetchPublicHomeFeaturedFlightsTop(24),
  ["public-home-featured-flights-v2"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.packages, PUBLIC_CACHE_TAGS.flightMatrix],
  }
)

/**
 * Slim cached loader for `/` featured upcoming Umrah departures (<25 KB egress, zero `vendor_sync_items` or `multiHotelOptions` reads).
 */
export const getPublicHomeFeaturedFlights = cache(
  async (limit = 6): Promise<PublicFlightGroupCardDto[]> => {
    const safeLimit = Math.max(1, Math.min(24, Math.floor(limit)))
    try {
      const cards = await loadHomeFeaturedFlightsCached()
      return cards.slice(0, safeLimit)
    } catch {
      return []
    }
  }
)

function buildEmptyDegradedFlightMatrixIndex(
  inventoryRevision: number
): FlightMatrixIndex {
  return {
    builtAtMs: 0,
    builtAtIso: "1970-01-01T00:00:00.000Z",
    inventoryRevision,
    isSlimFallback: true,
    isDegradedFallback: true,
    hotelsByKey: new Map<string, HotelEntry>(),
    flights: [],
    contributingPkgIdsByPkgAndKey: new Map<string, string[]>(),
    contributingPkgIdsBySlug: new Map<string, string[]>(),
  }
}

async function getFlightMatrixIndex(): Promise<FlightMatrixIndex> {
  const backoffUntilMs =
    globalForMatrix.__alRamlahFlightMatrixFailureBackoffUntilMs ?? 0
  if (backoffUntilMs > 0) {
    if (Date.now() < backoffUntilMs) {
      const backoffFallback = globalForMatrix.__alRamlahFlightMatrixBackoffFallback
      if (backoffFallback) {
        return backoffFallback
      }
      const stale = globalForMatrix.__alRamlahFlightMatrixCache
      if (stale) {
        return {
          ...stale,
          isDegradedFallback: true,
        }
      }
      return buildEmptyDegradedFlightMatrixIndex(
        globalForMatrix.__alRamlahFlightMatrixRevisionState?.value ?? 1
      )
    }
    globalForMatrix.__alRamlahFlightMatrixFailureBackoffUntilMs = undefined
    globalForMatrix.__alRamlahFlightMatrixBackoffFallback = undefined
  }

  const currentRevision = await getCoalescedInventoryRevision()
  const cached = globalForMatrix.__alRamlahFlightMatrixCache
  if (cached) {
    const isHealthyCache = !cached.isSlimFallback && !cached.isDegradedFallback
    const isFreshTtl = Date.now() - cached.builtAtMs < CACHE_TTL_MS
    const isRevisionMatch = cached.inventoryRevision === currentRevision
    if (isHealthyCache && isFreshTtl && isRevisionMatch) {
      return cached
    }
    if (!isRevisionMatch) {
      globalForMatrix.__alRamlahFlightMatrixCache = undefined
      globalForMatrix.__alRamlahSinglePackageCache = undefined
    } else if (!isHealthyCache || !isFreshTtl) {
      globalForMatrix.__alRamlahFlightMatrixCache = undefined
    }
  }

  if (
    globalForMatrix.__alRamlahFlightMatrixBuildPromise &&
    globalForMatrix.__alRamlahFlightMatrixBuildRevision === currentRevision
  ) {
    return globalForMatrix.__alRamlahFlightMatrixBuildPromise
  }

  const epochAtStart = globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0
  const buildPromise = buildFlightMatrixIndex(currentRevision)
    .then((index) => {
      const isCurrentBuild =
        globalForMatrix.__alRamlahFlightMatrixBuildPromise === buildPromise &&
        (globalForMatrix.__alRamlahFlightMatrixRevisionEpoch ?? 0) ===
          epochAtStart
      if (isCurrentBuild) {
        globalForMatrix.__alRamlahFlightMatrixBuildPromise = undefined
        globalForMatrix.__alRamlahFlightMatrixBuildRevision = undefined
      }
      // Never persist degraded/slim fallback snapshots into the warm cache (`AC-4`)
      if (isCurrentBuild && !index.isSlimFallback && !index.isDegradedFallback) {
        globalForMatrix.__alRamlahFlightMatrixCache = index
        globalForMatrix.__alRamlahFlightMatrixFailureBackoffUntilMs = undefined
        globalForMatrix.__alRamlahFlightMatrixBackoffFallback = undefined
      }
      return index
    })
    .catch(async (err) => {
      const isConnectionExhaustion = isDbConnectionExhaustionError(err)
      if (!shouldSuppressOfflineBuildOrTestLog(err)) {
        logger.error("umrah_flight_matrix_build_failed", {
          error: serializeError(err),
          ...(isConnectionExhaustion ? { pgConnectionExhausted: true } : {}),
        })
        if (isConnectionExhaustion) {
          Sentry.captureException(err, {
            tags: {
              subsystem: "flight_matrix_engine",
              pg_code: "53300_or_pool",
            },
          })
        }
      }
      const isCurrentBuild =
        globalForMatrix.__alRamlahFlightMatrixBuildPromise === buildPromise
      const staleFallback: FlightMatrixIndex | null =
        cached && !cached.isSlimFallback && !cached.isDegradedFallback
          ? {
              ...cached,
              isDegradedFallback: true,
            }
          : null

      if (isConnectionExhaustion) {
        const degraded =
          staleFallback ?? buildEmptyDegradedFlightMatrixIndex(currentRevision)
        if (isCurrentBuild) {
          globalForMatrix.__alRamlahFlightMatrixFailureBackoffUntilMs =
            Date.now() + FAILURE_BACKOFF_MS
          globalForMatrix.__alRamlahFlightMatrixBackoffFallback = degraded
          globalForMatrix.__alRamlahFlightMatrixBuildPromise = undefined
          globalForMatrix.__alRamlahFlightMatrixBuildRevision = undefined
        }
        return degraded
      }

      if (staleFallback) {
        if (isCurrentBuild) {
          globalForMatrix.__alRamlahFlightMatrixBuildPromise = undefined
          globalForMatrix.__alRamlahFlightMatrixBuildRevision = undefined
        }
        return staleFallback
      }
      try {
        const slimFallback = await buildSlimFallbackFlightMatrixIndex()
        if (isCurrentBuild) {
          globalForMatrix.__alRamlahFlightMatrixBuildPromise = undefined
          globalForMatrix.__alRamlahFlightMatrixBuildRevision = undefined
        }
        if (!shouldSuppressOfflineBuildOrTestLog()) {
          logger.warn("umrah_flight_matrix_serving_slim_fallback", {
            fallbackFlightsCount: slimFallback.flights.length,
          })
        }
        return slimFallback
      } catch (fallbackErr) {
        const fallbackExhausted = isDbConnectionExhaustionError(fallbackErr)
        if (!shouldSuppressOfflineBuildOrTestLog(fallbackErr)) {
          logger.error("umrah_flight_matrix_slim_fallback_failed", {
            error: serializeError(fallbackErr),
            ...(fallbackExhausted ? { pgConnectionExhausted: true } : {}),
          })
          if (fallbackExhausted) {
            Sentry.captureException(fallbackErr, {
              tags: {
                subsystem: "flight_matrix_engine",
                pg_code: "53300_or_pool",
              },
            })
          }
        }
        const emptyFallback =
          buildEmptyDegradedFlightMatrixIndex(currentRevision)
        if (isCurrentBuild) {
          if (fallbackExhausted) {
            globalForMatrix.__alRamlahFlightMatrixFailureBackoffUntilMs =
              Date.now() + FAILURE_BACKOFF_MS
            globalForMatrix.__alRamlahFlightMatrixBackoffFallback = emptyFallback
          }
          globalForMatrix.__alRamlahFlightMatrixBuildPromise = undefined
          globalForMatrix.__alRamlahFlightMatrixBuildRevision = undefined
        }
        return emptyFallback
      }
    })

  globalForMatrix.__alRamlahFlightMatrixBuildPromise = buildPromise
  globalForMatrix.__alRamlahFlightMatrixBuildRevision = currentRevision
  return buildPromise
}

function readParamArray(
  raw: Record<string, string | string[] | undefined>,
  keys: readonly string[]
): string[] {
  const values: string[] = []
  for (const key of keys) {
    const val = raw[key]
    if (!val) continue
    const arr = Array.isArray(val) ? val : [val]
    for (const item of arr) {
      for (const part of item.split(",")) {
        const trimmed = part.trim()
        if (trimmed) values.push(trimmed)
      }
    }
  }
  return Array.from(new Set(values))
}

function readSingleParam(
  raw: Record<string, string | string[] | undefined>,
  keys: readonly string[]
): string | null {
  for (const key of keys) {
    const val = raw[key]
    if (!val) continue
    const str = Array.isArray(val) ? val[0] : val
    if (str && str.trim()) {
      return str.trim()
    }
  }
  return null
}

const VALID_BANDS = new Set<UmrahDistanceBand>(DISTANCE_BAND_ORDER)
const VALID_TIMES = new Set<UmrahDepartureTimeWindow>(TIME_WINDOW_ORDER)
const VALID_ROOMS = new Set<UmrahRoomTypeFilter>([
  "any",
  "sharing",
  "quad",
  "triple",
  "double",
  "quint",
])
const VALID_SORTS = new Set<UmrahBoardSort>([
  "date_asc",
  "price_asc",
  "distance_asc",
  "duration_asc",
])

export function parseUmrahBoardSearchParams(
  rawParams: Record<string, string | string[] | undefined>
): UmrahBoardFilterInput {
  const roomRaw = (
    readSingleParam(rawParams, ["roomType", "room"]) ?? "any"
  ).toLowerCase() as UmrahRoomTypeFilter
  const sortRaw = (
    readSingleParam(rawParams, ["sort"]) ?? "date_asc"
  ).toLowerCase() as UmrahBoardSort
  const modeRaw = (
    readSingleParam(rawParams, ["packageMode", "mode"]) ?? "all"
  ).toLowerCase()

  const makkahBands = readParamArray(rawParams, [
    "makkahDistanceBands",
    "makkahBand",
  ]).filter((b): b is UmrahDistanceBand =>
    VALID_BANDS.has(b as UmrahDistanceBand)
  )
  const madinahBands = readParamArray(rawParams, [
    "madinahDistanceBands",
    "madinahBand",
  ]).filter((b): b is UmrahDistanceBand =>
    VALID_BANDS.has(b as UmrahDistanceBand)
  )
  const depTimes = readParamArray(rawParams, ["departureTimes", "time"]).filter(
    (t): t is UmrahDepartureTimeWindow =>
      VALID_TIMES.has(t as UmrahDepartureTimeWindow)
  )
  const durations = readParamArray(rawParams, ["durations", "duration"])
    .map((d) => Number.parseInt(d, 10))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 90)

  const maxPriceRaw = readSingleParam(rawParams, ["maxPricePkr", "maxPrice"])
  const maxPriceNum = maxPriceRaw ? Number.parseInt(maxPriceRaw, 10) : NaN
  const pageNum = Number.parseInt(
    readSingleParam(rawParams, ["page"]) ?? "1",
    10
  )
  const pageSizeNum = Number.parseInt(
    readSingleParam(rawParams, ["pageSize"]) ?? "20",
    10
  )

  return {
    departureCities: readParamArray(rawParams, [
      "departureCities",
      "city",
      "cities",
    ]).map((c) => {
      const gw = resolveAnyPakistanGatewayCity(c)
      return gw ? gw.airportCode : c.toUpperCase()
    }),
    dateWindow: readSingleParam(rawParams, ["dateWindow", "date"]),
    departureDateFrom: readSingleParam(rawParams, [
      "departureDateFrom",
      "from",
    ]),
    departureDateTo: readSingleParam(rawParams, ["departureDateTo", "to"]),
    roomType: VALID_ROOMS.has(roomRaw) ? roomRaw : "any",
    makkahDistanceBands: makkahBands,
    makkahRoads: readParamArray(rawParams, ["makkahRoads", "makkahRoad"]),
    makkahHotels: readParamArray(rawParams, ["makkahHotels", "makkahHotel"]),
    madinahDistanceBands: madinahBands,
    madinahRoads: readParamArray(rawParams, ["madinahRoads", "madinahRoad"]),
    madinahHotels: readParamArray(rawParams, ["madinahHotels", "madinahHotel"]),
    airlines: readParamArray(rawParams, ["airlines", "airline"]).map((a) =>
      a.toUpperCase()
    ),
    arrivalAirports: readParamArray(rawParams, [
      "arrivalAirports",
      "arrival",
    ]).map((a) => a.toUpperCase()),
    departureTimes: depTimes,
    durations,
    packageMode:
      modeRaw === "with_flight" || modeRaw === "land_only" ? modeRaw : "all",
    hotelSearch: readSingleParam(rawParams, ["hotelSearch", "q"]) ?? "",
    maxPricePkr:
      Number.isFinite(maxPriceNum) && maxPriceNum > 0 ? maxPriceNum : null,
    sort: VALID_SORTS.has(sortRaw) ? sortRaw : "date_asc",
    page: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1,
    pageSize:
      Number.isFinite(pageSizeNum) && pageSizeNum >= 1
        ? Math.min(200, pageSizeNum)
        : 20,
  }
}

function normalizeFilterInput(
  raw?: Partial<UmrahBoardFilterInput>
): UmrahBoardFilterInput {
  return {
    departureCities: (raw?.departureCities ?? [])
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean),
    dateWindow: raw?.dateWindow?.trim() || null,
    departureDateFrom: raw?.departureDateFrom?.trim() || null,
    departureDateTo: raw?.departureDateTo?.trim() || null,
    roomType: raw?.roomType ?? "any",
    makkahDistanceBands: raw?.makkahDistanceBands ?? [],
    makkahRoads: raw?.makkahRoads ?? [],
    makkahHotels: raw?.makkahHotels ?? [],
    madinahDistanceBands: raw?.madinahDistanceBands ?? [],
    madinahRoads: raw?.madinahRoads ?? [],
    madinahHotels: raw?.madinahHotels ?? [],
    airlines: (raw?.airlines ?? [])
      .map((a) => a.trim().toUpperCase())
      .filter(Boolean),
    arrivalAirports: (raw?.arrivalAirports ?? [])
      .map((a) => a.trim().toUpperCase())
      .filter(Boolean),
    departureTimes: raw?.departureTimes ?? [],
    durations: raw?.durations ?? [],
    packageMode: raw?.packageMode ?? "all",
    hotelSearch: (raw?.hotelSearch ?? "").trim(),
    maxPricePkr:
      typeof raw?.maxPricePkr === "number" && raw.maxPricePkr > 0
        ? Math.round(raw.maxPricePkr)
        : null,
    sort: raw?.sort ?? "date_asc",
    page:
      typeof raw?.page === "number" && raw.page >= 1 ? Math.floor(raw.page) : 1,
    pageSize:
      typeof raw?.pageSize === "number" && raw.pageSize >= 1
        ? Math.min(500, Math.floor(raw.pageSize))
        : 20,
  }
}

interface HotelCriteria {
  roomType: UmrahRoomTypeFilter
  makkahDistanceBands: Set<UmrahDistanceBand>
  makkahRoads: Set<string>
  makkahHotels: Set<string>
  madinahDistanceBands: Set<UmrahDistanceBand>
  madinahRoads: Set<string>
  madinahHotels: Set<string>
  hotelSearchLower: string
  maxPricePkr: number | null
}

function buildHotelCriteria(
  f: UmrahBoardFilterInput,
  skip?: keyof HotelCriteria
): HotelCriteria {
  return {
    roomType: f.roomType,
    makkahDistanceBands:
      skip === "makkahDistanceBands"
        ? new Set()
        : new Set(f.makkahDistanceBands),
    makkahRoads:
      skip === "makkahRoads"
        ? new Set()
        : new Set(f.makkahRoads.map((r) => r.trim().toLowerCase())),
    makkahHotels:
      skip === "makkahHotels"
        ? new Set()
        : new Set(f.makkahHotels.map((h) => h.trim().toLowerCase())),
    madinahDistanceBands:
      skip === "madinahDistanceBands"
        ? new Set()
        : new Set(f.madinahDistanceBands),
    madinahRoads:
      skip === "madinahRoads"
        ? new Set()
        : new Set(f.madinahRoads.map((r) => r.trim().toLowerCase())),
    madinahHotels:
      skip === "madinahHotels"
        ? new Set()
        : new Set(f.madinahHotels.map((h) => h.trim().toLowerCase())),
    hotelSearchLower: f.hotelSearch.toLowerCase(),
    maxPricePkr: f.maxPricePkr,
  }
}

function isUnconstrainedHotelCriteria(c: HotelCriteria): boolean {
  return (
    c.roomType === "any" &&
    c.maxPricePkr === null &&
    c.makkahDistanceBands.size === 0 &&
    c.makkahRoads.size === 0 &&
    c.makkahHotels.size === 0 &&
    c.madinahDistanceBands.size === 0 &&
    c.madinahRoads.size === 0 &&
    c.madinahHotels.size === 0 &&
    c.hotelSearchLower === ""
  )
}

function doesBoardOptionMatchHotelCriteria(
  opt: BoardMatrixOption,
  c: HotelCriteria
): boolean {
  if (c.roomType !== "any") {
    const p = getBoardOptionPriceForRoom(opt, c.roomType)
    if (p === null || p <= 0) return false
    if (c.maxPricePkr !== null && p > c.maxPricePkr) return false
  } else if (c.maxPricePkr !== null) {
    if (
      opt.lowestPositivePricePkr === null ||
      opt.lowestPositivePricePkr > c.maxPricePkr
    ) {
      return false
    }
  }

  if (
    c.makkahDistanceBands.size > 0 &&
    !c.makkahDistanceBands.has(opt.makkah.distanceBand)
  ) {
    return false
  }

  if (c.makkahRoads.size > 0) {
    if (!opt.makkah.roadLower || !c.makkahRoads.has(opt.makkah.roadLower)) {
      return false
    }
  }

  if (c.makkahHotels.size > 0 && !c.makkahHotels.has(opt.makkah.nameLower)) {
    return false
  }

  if (c.madinahDistanceBands.size > 0) {
    if (!opt.madinah || !c.madinahDistanceBands.has(opt.madinah.distanceBand)) {
      return false
    }
  }

  if (c.madinahRoads.size > 0) {
    if (
      !opt.madinah ||
      !opt.madinah.roadLower ||
      !c.madinahRoads.has(opt.madinah.roadLower)
    ) {
      return false
    }
  }

  if (c.madinahHotels.size > 0) {
    if (!opt.madinah || !c.madinahHotels.has(opt.madinah.nameLower)) {
      return false
    }
  }

  if (c.hotelSearchLower) {
    const q = c.hotelSearchLower
    const hitSingle =
      opt.makkah.searchTokenLower.includes(q) ||
      Boolean(opt.madinah && opt.madinah.searchTokenLower.includes(q))
    if (!hitSingle) {
      if (
        !q.includes(" ") ||
        !`${opt.makkah.searchTokenLower} ${opt.madinah?.searchTokenLower ?? ""}`.includes(
          q
        )
      ) {
        return false
      }
    }
  }

  return true
}

function doesOptionMatchHotelCriteria(
  opt: InternalMatrixOption,
  c: HotelCriteria
): boolean {
  const dto = opt.publicDto

  if (c.roomType !== "any") {
    const p = getOptionPriceForRoom(dto, c.roomType)
    if (p === null || p <= 0) return false
    if (c.maxPricePkr !== null && p > c.maxPricePkr) return false
  } else if (c.maxPricePkr !== null) {
    if (
      dto.lowestPositivePricePkr === null ||
      dto.lowestPositivePricePkr > c.maxPricePkr
    ) {
      return false
    }
  }

  if (
    c.makkahDistanceBands.size > 0 &&
    !c.makkahDistanceBands.has(dto.makkahDistanceBand)
  ) {
    return false
  }

  if (c.makkahRoads.size > 0) {
    const road = (dto.makkahRoad ?? "").trim().toLowerCase()
    if (!road || !c.makkahRoads.has(road)) return false
  }

  if (
    c.makkahHotels.size > 0 &&
    !c.makkahHotels.has(dto.makkahHotelName.trim().toLowerCase())
  ) {
    return false
  }

  if (c.madinahDistanceBands.size > 0) {
    if (
      !dto.madinahDistanceBand ||
      !c.madinahDistanceBands.has(dto.madinahDistanceBand)
    ) {
      return false
    }
  }

  if (c.madinahRoads.size > 0) {
    const road = (dto.madinahRoad ?? "").trim().toLowerCase()
    if (!road || !c.madinahRoads.has(road)) return false
  }

  if (c.madinahHotels.size > 0) {
    const mName = (dto.madinahHotelName ?? "").trim().toLowerCase()
    if (!mName || !c.madinahHotels.has(mName)) return false
  }

  if (c.hotelSearchLower && !opt.searchTextLower.includes(c.hotelSearchLower)) {
    return false
  }

  return true
}

function getDateWindowKey(
  outboundDate: string | null,
  returnDate: string | null
): string | null {
  if (!outboundDate) return null
  return returnDate ? `${outboundDate}::${returnDate}` : outboundDate
}

function formatDateStripLabel(
  outboundDate: string,
  returnDate: string | null
): string {
  const fmt = (iso: string): string => {
    const [y, m, d] = iso.split("-").map((n) => Number.parseInt(n, 10))
    const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1))
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    }).format(dt)
  }
  return returnDate
    ? `${fmt(outboundDate)} → ${fmt(returnDate)}`
    : fmt(outboundDate)
}

function doesFlightMatchFlightFilters(
  entry: { cardBase: InternalFlightEntry["cardBase"] },
  f: UmrahBoardFilterInput,
  skip?:
    | "departureCities"
    | "dateWindow"
    | "airlines"
    | "arrivalAirports"
    | "departureTimes"
    | "durations"
): boolean {
  const b = entry.cardBase

  if (f.packageMode !== "all" && b.packageMode !== f.packageMode) {
    return false
  }

  if (skip !== "departureCities" && f.departureCities.length > 0) {
    if (!f.departureCities.includes(b.gatewayCode)) {
      return false
    }
  }

  if (skip !== "dateWindow" && f.dateWindow) {
    const win = f.dateWindow.trim()
    const key = getDateWindowKey(b.outboundDate, b.returnDate)
    const pipeKey = b.outboundDate
      ? b.returnDate
        ? `${b.outboundDate}|${b.returnDate}`
        : b.outboundDate
      : null
    const isMonthMatch =
      /^\d{4}-\d{2}$/.test(win) &&
      Boolean(b.outboundDate?.startsWith(`${win}-`))
    if (
      key !== win &&
      pipeKey !== win &&
      b.outboundDate !== win &&
      !isMonthMatch
    ) {
      return false
    }
  }

  if (
    f.departureDateFrom &&
    (!b.outboundDate || b.outboundDate < f.departureDateFrom)
  ) {
    return false
  }
  if (
    f.departureDateTo &&
    (!b.outboundDate || b.outboundDate > f.departureDateTo)
  ) {
    return false
  }

  if (skip !== "airlines" && f.airlines.length > 0) {
    const airlineKey = (b.airlineIataCode ?? b.airlineName ?? "").toUpperCase()
    if (!airlineKey || !f.airlines.includes(airlineKey)) {
      return false
    }
  }

  if (skip !== "arrivalAirports" && f.arrivalAirports.length > 0) {
    if (
      !b.arrivalAirportCode ||
      !f.arrivalAirports.includes(b.arrivalAirportCode)
    ) {
      return false
    }
  }

  if (skip !== "departureTimes" && f.departureTimes.length > 0) {
    if (
      !b.outboundTimeWindow ||
      !f.departureTimes.includes(b.outboundTimeWindow)
    ) {
      return false
    }
  }

  if (skip !== "durations" && f.durations.length > 0) {
    if (!f.durations.includes(b.durationDays)) {
      return false
    }
  }

  return true
}

function buildFlightCardFromMatches(
  entry: InternalFlightEntry,
  matchingOptions: readonly InternalMatrixOption[],
  roomType: UmrahRoomTypeFilter
): PublicFlightGroupCardDto {
  let lowestMatchingPkr: number | null = null
  let lowestMatchingRoomType: UmrahRoomOccupancyKey | null = null
  let previewOption: PublicFlightHotelOptionDto | null = null
  let bestSortKey = Number.MAX_SAFE_INTEGER
  let closestMakkahMeters: number | null = null

  for (const opt of matchingOptions) {
    const dto = opt.publicDto
    if (dto.makkahDistanceMeters !== null) {
      if (
        closestMakkahMeters === null ||
        dto.makkahDistanceMeters < closestMakkahMeters
      ) {
        closestMakkahMeters = dto.makkahDistanceMeters
      }
    }

    const optPrice = getOptionPriceForRoom(dto, roomType)
    const effectiveRoom: UmrahRoomOccupancyKey | null =
      roomType === "any" ? dto.lowestPositiveRoomType : roomType
    const score = optPrice ?? Number.MAX_SAFE_INTEGER

    if (
      previewOption === null ||
      score < bestSortKey ||
      (score === bestSortKey &&
        (dto.makkahDistanceMeters ?? 999_999) <
          (previewOption.makkahDistanceMeters ?? 999_999))
    ) {
      bestSortKey = score
      previewOption = dto
      if (optPrice !== null && optPrice > 0) {
        lowestMatchingPkr = optPrice
        lowestMatchingRoomType = effectiveRoom
      }
    }
  }

  return {
    ...entry.cardBase,
    matchingOptionsCount: matchingOptions.length,
    lowestMatchingPkr,
    lowestMatchingRoomType,
    previewOption,
    closestMakkahMeters,
  }
}

function buildBoardFlightCardFromMatches(
  entry: BoardFlightEntry,
  matchingOptions: readonly BoardMatrixOption[],
  roomType: UmrahRoomTypeFilter,
  isUnconstrained: boolean
): PublicFlightGroupCardDto {
  if (isUnconstrained) {
    return {
      ...entry.cardBase,
      matchingOptionsCount: entry.cardBase.totalOptionsCount,
      lowestMatchingPkr: entry.defaultLowestPkr,
      lowestMatchingRoomType: entry.defaultLowestRoomType,
      previewOption: entry.defaultPreviewOption,
      closestMakkahMeters: entry.defaultClosestMakkahMeters,
    }
  }

  let lowestMatchingPkr: number | null = null
  let lowestMatchingRoomType: UmrahRoomOccupancyKey | null = null
  let bestOpt: BoardMatrixOption | null = null
  let bestSortKey = Number.MAX_SAFE_INTEGER
  let closestMakkahMeters: number | null = null

  for (const opt of matchingOptions) {
    if (opt.makkah.distanceMeters !== null) {
      if (
        closestMakkahMeters === null ||
        opt.makkah.distanceMeters < closestMakkahMeters
      ) {
        closestMakkahMeters = opt.makkah.distanceMeters
      }
    }

    const optPrice = getBoardOptionPriceForRoom(opt, roomType)
    const effectiveRoom: UmrahRoomOccupancyKey | null =
      roomType === "any" ? opt.lowestPositiveRoomType : roomType
    const score = optPrice ?? Number.MAX_SAFE_INTEGER

    if (
      bestOpt === null ||
      score < bestSortKey ||
      (score === bestSortKey &&
        (opt.makkah.distanceMeters ?? 999_999) <
          (bestOpt.makkah.distanceMeters ?? 999_999))
    ) {
      bestSortKey = score
      bestOpt = opt
      if (optPrice !== null && optPrice > 0) {
        lowestMatchingPkr = optPrice
        lowestMatchingRoomType = effectiveRoom
      }
    }
  }

  return {
    ...entry.cardBase,
    matchingOptionsCount: matchingOptions.length,
    lowestMatchingPkr,
    lowestMatchingRoomType,
    previewOption: bestOpt ? materializeBoardOptionDto(bestOpt) : null,
    closestMakkahMeters,
  }
}

export interface UmrahHubJsonLdPackageSummary {
  slug: string
  title: string
  durationDays: number
  makkahNights: number
  madinahNights: number
}

export async function queryPublicUmrahHubJsonLdPackages(
  maxItems = 100
): Promise<UmrahHubJsonLdPackageSummary[]> {
  const index = await getFlightMatrixIndex()
  const safeLimit = Math.max(1, Math.min(250, Math.floor(maxItems)))
  const seenSlugs = new Set<string>()
  const result: UmrahHubJsonLdPackageSummary[] = []

  for (const entry of index.flights) {
    const b = entry.cardBase
    const key = b.slug.toLowerCase()
    if (seenSlugs.has(key)) continue
    seenSlugs.add(key)
    result.push({
      slug: b.slug,
      title: b.title,
      durationDays: b.durationDays,
      makkahNights: b.makkahNights,
      madinahNights: b.madinahNights,
    })
    if (result.length >= safeLimit) break
  }

  return result
}

export async function queryPublicUmrahFlightBoard(
  rawFilters?: Partial<UmrahBoardFilterInput>
): Promise<UmrahBoardResultDto> {
  const index = await getFlightMatrixIndex()
  const f = normalizeFilterInput(rawFilters)
  const fullHotelCriteria = buildHotelCriteria(f)
  const unconstrainedHotel = isUnconstrainedHotelCriteria(fullHotelCriteria)

  // 1. Evaluate flights + matching options under active filters
  const matchedCards: PublicFlightGroupCardDto[] = []
  let totalMatchingCombinations = 0

  for (const entry of index.flights) {
    if (!doesFlightMatchFlightFilters(entry, f)) continue
    if (unconstrainedHotel) {
      totalMatchingCombinations += entry.cardBase.totalOptionsCount
      matchedCards.push(
        buildBoardFlightCardFromMatches(entry, entry.options, f.roomType, true)
      )
      continue
    }

    const matchingOptions = entry.options.filter((opt) =>
      doesBoardOptionMatchHotelCriteria(opt, fullHotelCriteria)
    )
    if (matchingOptions.length === 0) continue

    totalMatchingCombinations += matchingOptions.length
    matchedCards.push(
      buildBoardFlightCardFromMatches(entry, matchingOptions, f.roomType, false)
    )
  }

  // 2. Sort matched flight cards
  matchedCards.sort((a, b) => {
    if (f.sort === "price_asc") {
      const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
      const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb
    } else if (f.sort === "distance_asc") {
      const da = a.closestMakkahMeters ?? Number.MAX_SAFE_INTEGER
      const db = b.closestMakkahMeters ?? Number.MAX_SAFE_INTEGER
      if (da !== db) return da - db
    } else if (f.sort === "duration_asc") {
      if (a.durationDays !== b.durationDays) {
        return a.durationDays - b.durationDays
      }
    } else {
      // date_asc
      const da = a.outboundDate ?? "9999-12-31"
      const db = b.outboundDate ?? "9999-12-31"
      if (da !== db) return da.localeCompare(db)
    }

    const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return (a.outboundDate ?? "9999-12-31").localeCompare(
      b.outboundDate ?? "9999-12-31"
    )
  })

  // 3. Date strip (matches all filters EXCEPT dateWindow)
  const dateWindowMap = new Map<
    string,
    {
      departureDate: string
      returnDate: string | null
      flightCount: number
      lowestPkr: number | null
    }
  >()

  for (const entry of index.flights) {
    if (!entry.cardBase.outboundDate) continue
    if (!doesFlightMatchFlightFilters(entry, f, "dateWindow")) continue

    let lowestOnFlight: number | null = null
    if (unconstrainedHotel) {
      lowestOnFlight = entry.defaultLowestPkr
    } else {
      let hasMatch = false
      for (const opt of entry.options) {
        if (!doesBoardOptionMatchHotelCriteria(opt, fullHotelCriteria)) continue
        hasMatch = true
        const p = getBoardOptionPriceForRoom(opt, f.roomType)
        if (p !== null && (lowestOnFlight === null || p < lowestOnFlight)) {
          lowestOnFlight = p
        }
      }
      if (!hasMatch) continue
    }

    const key = getDateWindowKey(
      entry.cardBase.outboundDate,
      entry.cardBase.returnDate
    )!

    const existing = dateWindowMap.get(key)
    if (existing) {
      existing.flightCount += 1
      if (
        lowestOnFlight !== null &&
        (existing.lowestPkr === null || lowestOnFlight < existing.lowestPkr)
      ) {
        existing.lowestPkr = lowestOnFlight
      }
    } else {
      dateWindowMap.set(key, {
        departureDate: entry.cardBase.outboundDate,
        returnDate: entry.cardBase.returnDate,
        flightCount: 1,
        lowestPkr: lowestOnFlight,
      })
    }
  }

  const dateStrip: UmrahBoardDateStripItem[] = Array.from(
    dateWindowMap.entries()
  )
    .sort((a, b) => a[1].departureDate.localeCompare(b[1].departureDate))
    .map(([key, info]) => ({
      key,
      label: formatDateStripLabel(info.departureDate, info.returnDate),
      departureDate: info.departureDate,
      returnDate: info.returnDate,
      flightCount: info.flightCount,
      lowestPkr: info.lowestPkr,
    }))

  // 4. Compute cross-filtered facets
  const depCityCounts = new Map<string, { label: string; count: number }>()
  const airlineCounts = new Map<string, { label: string; count: number }>()
  const arrivalCounts = new Map<string, { label: string; count: number }>()
  const timeCounts = new Map<UmrahDepartureTimeWindow, number>()
  const durationCounts = new Map<number, number>()

  for (const entry of index.flights) {
    const hasHotelMatch =
      unconstrainedHotel ||
      entry.options.some((opt) =>
        doesBoardOptionMatchHotelCriteria(opt, fullHotelCriteria)
      )
    if (!hasHotelMatch) continue

    const b = entry.cardBase
    if (doesFlightMatchFlightFilters(entry, f, "departureCities")) {
      const cur = depCityCounts.get(b.gatewayCode)
      if (cur) cur.count += 1
      else {
        depCityCounts.set(b.gatewayCode, {
          label:
            b.gatewayCode === "KSA"
              ? "Land-Only"
              : `${b.gatewayCityName} (${b.gatewayCode})`,
          count: 1,
        })
      }
    }

    if (doesFlightMatchFlightFilters(entry, f, "airlines") && b.airlineName) {
      const val = (b.airlineIataCode ?? b.airlineName).toUpperCase()
      const label = b.airlineIataCode
        ? `${b.airlineName} (${b.airlineIataCode})`
        : b.airlineName
      const cur = airlineCounts.get(val)
      if (cur) cur.count += 1
      else airlineCounts.set(val, { label, count: 1 })
    }

    if (
      doesFlightMatchFlightFilters(entry, f, "arrivalAirports") &&
      b.arrivalAirportCode
    ) {
      const cur = arrivalCounts.get(b.arrivalAirportCode)
      if (cur) cur.count += 1
      else {
        arrivalCounts.set(b.arrivalAirportCode, {
          label:
            b.arrivalAirportCode === "JED"
              ? "Jeddah (JED)"
              : b.arrivalAirportCode === "MED"
                ? "Madinah (MED)"
                : b.arrivalAirportCode,
          count: 1,
        })
      }
    }

    if (
      doesFlightMatchFlightFilters(entry, f, "departureTimes") &&
      b.outboundTimeWindow
    ) {
      timeCounts.set(
        b.outboundTimeWindow,
        (timeCounts.get(b.outboundTimeWindow) ?? 0) + 1
      )
    }

    if (doesFlightMatchFlightFilters(entry, f, "durations")) {
      durationCounts.set(
        b.durationDays,
        (durationCounts.get(b.durationDays) ?? 0) + 1
      )
    }
  }

  // Hotel facets (computed across flights matching all flight filters + other hotel dimensions)
  const flightsMatchingAllFlightFilters = index.flights.filter((entry) =>
    doesFlightMatchFlightFilters(entry, f)
  )

  const makkahBandCrit = buildHotelCriteria(f, "makkahDistanceBands")
  const makkahRoadCrit = buildHotelCriteria(f, "makkahRoads")
  const makkahHotelCrit = buildHotelCriteria(f, "makkahHotels")
  const madinahBandCrit = buildHotelCriteria(f, "madinahDistanceBands")
  const madinahRoadCrit = buildHotelCriteria(f, "madinahRoads")
  const madinahHotelCrit = buildHotelCriteria(f, "madinahHotels")

  const makkahBandCounts = new Map<UmrahDistanceBand, number>()
  const makkahRoadCounts = new Map<string, { label: string; count: number }>()
  const makkahHotelCounts = new Map<string, { label: string; count: number }>()
  const madinahBandCounts = new Map<UmrahDistanceBand, number>()
  const madinahRoadCounts = new Map<string, { label: string; count: number }>()
  const madinahHotelCounts = new Map<string, { label: string; count: number }>()

  for (const entry of flightsMatchingAllFlightFilters) {
    if (unconstrainedHotel) {
      const seenMakkahBands = new Set<UmrahDistanceBand>()
      for (const h of entry.uniqueMakkahHotels) {
        seenMakkahBands.add(h.distanceBand)
        if (h.road && h.roadLower) {
          const cur = makkahRoadCounts.get(h.roadLower)
          if (cur) cur.count += 1
          else makkahRoadCounts.set(h.roadLower, { label: h.road, count: 1 })
        }
        const hCur = makkahHotelCounts.get(h.nameLower)
        if (hCur) hCur.count += 1
        else makkahHotelCounts.set(h.nameLower, { label: h.name, count: 1 })
      }
      const seenMadinahBands = new Set<UmrahDistanceBand>()
      for (const h of entry.uniqueMadinahHotels) {
        seenMadinahBands.add(h.distanceBand)
        if (h.road && h.roadLower) {
          const cur = madinahRoadCounts.get(h.roadLower)
          if (cur) cur.count += 1
          else madinahRoadCounts.set(h.roadLower, { label: h.road, count: 1 })
        }
        const hCur = madinahHotelCounts.get(h.nameLower)
        if (hCur) hCur.count += 1
        else madinahHotelCounts.set(h.nameLower, { label: h.name, count: 1 })
      }
      for (const band of seenMakkahBands) {
        makkahBandCounts.set(band, (makkahBandCounts.get(band) ?? 0) + 1)
      }
      for (const band of seenMadinahBands) {
        madinahBandCounts.set(band, (madinahBandCounts.get(band) ?? 0) + 1)
      }
      continue
    }

    const seenMakkahBands = new Set<UmrahDistanceBand>()
    const seenMakkahRoads = new Set<string>()
    const seenMakkahHotels = new Set<string>()
    const seenMadinahBands = new Set<UmrahDistanceBand>()
    const seenMadinahRoads = new Set<string>()
    const seenMadinahHotels = new Set<string>()

    for (const opt of entry.options) {
      if (doesBoardOptionMatchHotelCriteria(opt, makkahBandCrit)) {
        seenMakkahBands.add(opt.makkah.distanceBand)
      }
      if (
        opt.makkah.road &&
        opt.makkah.roadLower &&
        doesBoardOptionMatchHotelCriteria(opt, makkahRoadCrit)
      ) {
        const rKey = opt.makkah.roadLower
        if (!seenMakkahRoads.has(rKey)) {
          seenMakkahRoads.add(rKey)
          const cur = makkahRoadCounts.get(rKey)
          if (cur) cur.count += 1
          else makkahRoadCounts.set(rKey, { label: opt.makkah.road, count: 1 })
        }
      }
      if (doesBoardOptionMatchHotelCriteria(opt, makkahHotelCrit)) {
        const hKey = opt.makkah.nameLower
        if (!seenMakkahHotels.has(hKey)) {
          seenMakkahHotels.add(hKey)
          const cur = makkahHotelCounts.get(hKey)
          if (cur) cur.count += 1
          else
            makkahHotelCounts.set(hKey, {
              label: opt.makkah.name,
              count: 1,
            })
        }
      }
      if (
        opt.madinah &&
        doesBoardOptionMatchHotelCriteria(opt, madinahBandCrit)
      ) {
        seenMadinahBands.add(opt.madinah.distanceBand)
      }
      if (
        opt.madinah &&
        opt.madinah.road &&
        opt.madinah.roadLower &&
        doesBoardOptionMatchHotelCriteria(opt, madinahRoadCrit)
      ) {
        const rKey = opt.madinah.roadLower
        if (!seenMadinahRoads.has(rKey)) {
          seenMadinahRoads.add(rKey)
          const cur = madinahRoadCounts.get(rKey)
          if (cur) cur.count += 1
          else
            madinahRoadCounts.set(rKey, { label: opt.madinah.road, count: 1 })
        }
      }
      if (
        opt.madinah &&
        doesBoardOptionMatchHotelCriteria(opt, madinahHotelCrit)
      ) {
        const hKey = opt.madinah.nameLower
        if (!seenMadinahHotels.has(hKey)) {
          seenMadinahHotels.add(hKey)
          const cur = madinahHotelCounts.get(hKey)
          if (cur) cur.count += 1
          else
            madinahHotelCounts.set(hKey, {
              label: opt.madinah.name,
              count: 1,
            })
        }
      }
    }

    for (const band of seenMakkahBands) {
      makkahBandCounts.set(band, (makkahBandCounts.get(band) ?? 0) + 1)
    }
    for (const band of seenMadinahBands) {
      madinahBandCounts.set(band, (madinahBandCounts.get(band) ?? 0) + 1)
    }
  }

  const toFacetList = (
    map: Map<string, { label: string; count: number }>
  ): UmrahBoardFacetItem[] =>
    Array.from(map.entries())
      .map(([value, info]) => ({
        value,
        label: info.label,
        count: info.count,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

  const start = (f.page - 1) * f.pageSize
  const pagedFlights = matchedCards.slice(start, start + f.pageSize)

  return {
    dateStrip,
    facets: {
      departureCities: toFacetList(depCityCounts),
      makkahDistanceBands: DISTANCE_BAND_ORDER.filter((b) =>
        makkahBandCounts.has(b)
      ).map((b) => ({
        value: b,
        label: DISTANCE_BAND_LABELS[b],
        count: makkahBandCounts.get(b)!,
      })),
      makkahRoads: Array.from(makkahRoadCounts.values())
        .map((info) => ({
          value: info.label,
          label: info.label,
          count: info.count,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      makkahHotels: Array.from(makkahHotelCounts.values())
        .map((info) => ({
          value: info.label,
          label: info.label,
          count: info.count,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      madinahDistanceBands: DISTANCE_BAND_ORDER.filter((b) =>
        madinahBandCounts.has(b)
      ).map((b) => ({
        value: b,
        label: DISTANCE_BAND_LABELS[b],
        count: madinahBandCounts.get(b)!,
      })),
      madinahRoads: Array.from(madinahRoadCounts.values())
        .map((info) => ({
          value: info.label,
          label: info.label,
          count: info.count,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      madinahHotels: Array.from(madinahHotelCounts.values())
        .map((info) => ({
          value: info.label,
          label: info.label,
          count: info.count,
        }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
      airlines: toFacetList(airlineCounts),
      arrivalAirports: toFacetList(arrivalCounts),
      departureTimes: TIME_WINDOW_ORDER.filter((t) => timeCounts.has(t)).map(
        (t) => ({
          value: t,
          label: TIME_WINDOW_LABELS[t],
          count: timeCounts.get(t)!,
        })
      ),
      durations: Array.from(durationCounts.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([days, count]) => ({
          value: String(days),
          label: `${days} Days`,
          count,
        })),
    },
    flights: pagedFlights,
    totalFlights: matchedCards.length,
    totalMatchingCombinations,
    totalAllFlights: index.flights.length,
    page: f.page,
    pageSize: f.pageSize,
    hasMore: start + pagedFlights.length < matchedCards.length,
    updatedAtIso: index.builtAtIso,
  }
}

export interface PublicUmrahMatrixSnapshot {
  flights: PublicFlightGroupCardDto[]
  totalFlights: number
  generatedAtIso: string
  isSlimFallback: boolean
  isDegradedFallback?: boolean
}

/**
 * Returns the complete cached Umrah flight matrix snapshot without pagination truncation (`E-057`).
 */
export async function getPublicUmrahMatrixSnapshot(): Promise<PublicUmrahMatrixSnapshot> {
  const index = await getFlightMatrixIndex()
  const flights = index.flights.map((entry) =>
    buildBoardFlightCardFromMatches(entry, entry.options, "any", true)
  )
  return {
    flights,
    totalFlights: flights.length,
    generatedAtIso: index.builtAtIso,
    isSlimFallback: Boolean(index.isSlimFallback),
    isDegradedFallback: Boolean(index.isDegradedFallback),
  }
}

/**
 * Returns every flight entry and its full materialized options array from the cached matrix (`E-057`).
 */
export async function getPublicUmrahMatrixIndexEntries(): Promise<
  Array<{
    flight: PublicFlightGroupCardDto
    options: PublicFlightHotelOptionDto[]
  }>
> {
  const index = await getFlightMatrixIndex()
  return index.flights.map((entry) => ({
    flight: buildBoardFlightCardFromMatches(entry, entry.options, "any", true),
    options: entry.options.map(materializeBoardOptionDto),
  }))
}

/**
 * Finds all flights in the cached matrix featuring a given canonical hotel across `#1..#512` options (`E-057`).
 */
export async function findMatrixFlightsForHotel(
  city: "makkah" | "madinah",
  hotelId?: string | null,
  hotelCanonicalKey?: string | null,
  aliasSet?: ReadonlySet<string> | ReadonlyArray<string> | null
): Promise<PublicFlightGroupCardDto[]> {
  const index = await getFlightMatrixIndex()
  const cleanHotelId = hotelId?.trim() || null
  const cleanCanonicalKey = hotelCanonicalKey?.trim().toLowerCase() || null

  const normalizedAliases = new Set<string>()
  const canonicalAliasKeys = new Set<string>()
  if (aliasSet) {
    for (const raw of aliasSet) {
      const cleaned = raw.trim().toLowerCase()
      if (!cleaned) continue
      normalizedAliases.add(cleaned)
      const c = canonicalizeHotelName(city, raw)
      if (c.canonicalKey) canonicalAliasKeys.add(c.canonicalKey)
      if (c.normalizedAlias) normalizedAliases.add(c.normalizedAlias)
    }
  }
  if (cleanCanonicalKey) {
    canonicalAliasKeys.add(cleanCanonicalKey)
  }

  const matchesHotel = (h: HotelEntry | null): boolean => {
    if (!h) return false
    if (cleanHotelId && h.hotelId && h.hotelId === cleanHotelId) {
      return true
    }
    if (
      h.canonicalKey &&
      canonicalAliasKeys.size > 0 &&
      canonicalAliasKeys.has(h.canonicalKey)
    ) {
      return true
    }
    if (
      normalizedAliases.size > 0 &&
      (normalizedAliases.has(h.nameLower) ||
        (h.normalizedAlias !== "" && normalizedAliases.has(h.normalizedAlias)))
    ) {
      return true
    }
    return false
  }

  const matchedFlights: PublicFlightGroupCardDto[] = []
  for (const entry of index.flights) {
    const matchingOptions = entry.options.filter((opt) =>
      matchesHotel(city === "makkah" ? opt.makkah : opt.madinah)
    )
    if (matchingOptions.length === 0) continue
    matchedFlights.push(
      buildBoardFlightCardFromMatches(entry, matchingOptions, "any", false)
    )
  }

  matchedFlights.sort((a, b) => {
    const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return (a.outboundDate ?? "9999-12-31").localeCompare(
      b.outboundDate ?? "9999-12-31"
    )
  })

  return matchedFlights
}

export interface MatrixHotelPriceBucket {
  lowestPricePkr: number
  flightKeys: ReadonlySet<string>
}

export interface MatrixCityHotelPricingIndex {
  byHotelId: ReadonlyMap<string, MatrixHotelPriceBucket>
  byCanonicalKey: ReadonlyMap<string, MatrixHotelPriceBucket>
  byNameLower: ReadonlyMap<string, MatrixHotelPriceBucket>
  byNormalizedAlias: ReadonlyMap<string, MatrixHotelPriceBucket>
}

interface MutableMatrixHotelPriceBucket {
  lowestPricePkr: number
  flightKeys: Set<string>
}

interface MutableCityHotelPricingIndex {
  byHotelId: Map<string, MutableMatrixHotelPriceBucket>
  byCanonicalKey: Map<string, MutableMatrixHotelPriceBucket>
  byNameLower: Map<string, MutableMatrixHotelPriceBucket>
  byNormalizedAlias: Map<string, MutableMatrixHotelPriceBucket>
}

const matrixCityPricingCache = new WeakMap<
  FlightMatrixIndex,
  Record<"makkah" | "madinah", MatrixCityHotelPricingIndex>
>()

function recordHotelPriceBucket(
  map: Map<string, MutableMatrixHotelPriceBucket>,
  key: string,
  pricePkr: number,
  flightKey: string
): void {
  const existing = map.get(key)
  if (existing) {
    if (pricePkr < existing.lowestPricePkr) {
      existing.lowestPricePkr = pricePkr
    }
    existing.flightKeys.add(flightKey)
  } else {
    map.set(key, {
      lowestPricePkr: pricePkr,
      flightKeys: new Set([flightKey]),
    })
  }
}

/**
 * Single-pass, `WeakMap`-cached O(1) lookup index mapping hotel IDs, canonical keys,
 * and normalized aliases to their lowest positive PKR fare and unique canonical flight keys
 * for a city (`Spec 0054` — avoids re-materializing all matrix DTOs during SSG of 0-package hotels).
 */
export async function getCityMatrixHotelPricingIndex(
  city: "makkah" | "madinah"
): Promise<MatrixCityHotelPricingIndex> {
  const index = await getFlightMatrixIndex()
  let cached = matrixCityPricingCache.get(index)
  if (!cached) {
    const createEmpty = (): MutableCityHotelPricingIndex => ({
      byHotelId: new Map(),
      byCanonicalKey: new Map(),
      byNameLower: new Map(),
      byNormalizedAlias: new Map(),
    })
    const makkah = createEmpty()
    const madinah = createEmpty()

    for (let i = 0; i < index.flights.length; i += 1) {
      const entry = index.flights[i]!
      const flightKey = `f:${i}:${entry.cardBase.slug || entry.cardBase.packageId}`
      for (const opt of entry.options) {
        const rawPrice = opt.lowestPositivePricePkr
        if (rawPrice === null || !(rawPrice > 0)) continue
        const pricePkr = Math.round(rawPrice)

        const indexHotel = (
          target: MutableCityHotelPricingIndex,
          h: HotelEntry | null
        ) => {
          if (!h) return
          if (h.hotelId) {
            recordHotelPriceBucket(target.byHotelId, h.hotelId, pricePkr, flightKey)
          }
          if (h.canonicalKey) {
            recordHotelPriceBucket(
              target.byCanonicalKey,
              h.canonicalKey,
              pricePkr,
              flightKey
            )
          }
          if (h.nameLower) {
            recordHotelPriceBucket(
              target.byNameLower,
              h.nameLower,
              pricePkr,
              flightKey
            )
          }
          if (h.normalizedAlias) {
            recordHotelPriceBucket(
              target.byNormalizedAlias,
              h.normalizedAlias,
              pricePkr,
              flightKey
            )
          }
        }

        indexHotel(makkah, opt.makkah)
        indexHotel(madinah, opt.madinah)
      }
    }

    cached = { makkah, madinah }
    matrixCityPricingCache.set(index, cached)
  }

  return cached[city]
}

export interface QueryFlightHotelOptionsParams {
  departureId?: string
  roomType?: UmrahRoomTypeFilter
  hotelSearch?: string
  maxPricePkr?: number | null
  makkahDistanceBands?: UmrahDistanceBand[]
  makkahRoads?: string[]
  makkahHotels?: string[]
  madinahDistanceBands?: UmrahDistanceBand[]
  madinahRoads?: string[]
  madinahHotels?: string[]
  sort?: "price_asc" | "makkah_distance_asc" | "stars_desc"
  offset?: number
  limit?: number
}

export type QueryFlightHotelOptionsInput = QueryFlightHotelOptionsParams

async function findCanonicalSiblingPackageIds(
  baseEntry: InternalFlightEntry
): Promise<string[]> {
  const basePkgId = baseEntry.cardBase.packageId
  const canonicalKey = baseEntry.cardBase.canonicalFlightKey
  if (!canonicalKey || baseEntry.cardBase.packageMode !== "with_flight") {
    return [basePkgId]
  }

  const currentRevision = await getCoalescedInventoryRevision()
  const cached = globalForMatrix.__alRamlahFlightMatrixCache
  if (
    cached &&
    !cached.isSlimFallback &&
    !cached.isDegradedFallback &&
    Date.now() - cached.builtAtMs < CACHE_TTL_MS &&
    cached.inventoryRevision === currentRevision
  ) {
    const hit = cached.contributingPkgIdsByPkgAndKey.get(
      `${basePkgId}::${canonicalKey}`
    )
    if (hit && hit.length > 0) {
      return hit
    }
  }

  const baseOutboundDate = baseEntry.cardBase.outboundDate
  if (!baseOutboundDate) {
    return [basePkgId]
  }

  const baseReturnDate = baseEntry.cardBase.returnDate || "OW"
  const baseGatewayCode = baseEntry.cardBase.gatewayCode.trim().toUpperCase()
  const baseArrivalCode =
    (baseEntry.cardBase.arrivalAirportCode ?? "JED").trim().toUpperCase() ||
    "JED"

  try {
    const [fgRows, cityRows, airlineRows, supplierRows] = await Promise.all([
      db
        .select({
          id: schema.umrahFlightGroups.id,
          supplierId: schema.umrahFlightGroups.supplierId,
          airlineId: schema.umrahFlightGroups.airlineId,
          departureCityId: schema.umrahFlightGroups.departureCityId,
          arrivalAirportCode: schema.umrahFlightGroups.arrivalAirportCode,
          departureDate: schema.umrahFlightGroups.departureDate,
          returnDate: schema.umrahFlightGroups.returnDate,
          outboundFlightNo: schema.umrahFlightGroups.outboundFlightNo,
          returnFlightNo: schema.umrahFlightGroups.returnFlightNo,
          stopsCount: schema.umrahFlightGroups.stopsCount,
          viaAirportCode: schema.umrahFlightGroups.viaAirportCode,
          canonicalFlightKey: schema.umrahFlightGroups.canonicalFlightKey,
          status: schema.umrahFlightGroups.status,
        })
        .from(schema.umrahFlightGroups)
        .where(
          and(
            eq(schema.umrahFlightGroups.departureDate, baseOutboundDate),
            eq(schema.umrahFlightGroups.packageMode, "with_flight"),
            isNull(schema.umrahFlightGroups.archivedAt),
            ne(schema.umrahFlightGroups.status, "closed")
          )
        ),
      db.select(MATRIX_CITY_SELECT).from(schema.departureCities),
      db
        .select({
          id: schema.airlines.id,
          iataCode: schema.airlines.iataCode,
        })
        .from(schema.airlines),
      db
        .select({
          id: schema.suppliers.id,
          isActive: schema.suppliers.isActive,
        })
        .from(schema.suppliers),
    ])

    const cityById = new Map(cityRows.map((c) => [c.id, c]))
    const airlineById = new Map(airlineRows.map((a) => [a.id, a.iataCode]))
    const inactiveSupplierIds = new Set(
      supplierRows.filter((s) => s.isActive === false).map((s) => s.id)
    )

    const baseFgId = baseEntry.cardBase.departureId
    const activeStemGroups: Array<{ fgId: string; depKey: string }> = []
    for (const fg of fgRows) {
      if (baseFgId && fg.id === baseFgId) continue
      if (inactiveSupplierIds.has(fg.supplierId)) continue
      if (fg.departureDate !== baseOutboundDate) continue
      if (fg.status === "closed") continue
      const fgReturn = fg.returnDate || "OW"
      if (fgReturn !== baseReturnDate) continue
      const fgArrival =
        (fg.arrivalAirportCode ?? "JED").trim().toUpperCase() || "JED"
      if (fgArrival !== baseArrivalCode) continue
      const fgCityCode = fg.departureCityId
        ? (cityById.get(fg.departureCityId)?.airportCode ?? "")
            .trim()
            .toUpperCase()
        : ""
      if (fgCityCode && fgCityCode !== baseGatewayCode) continue

      const fgAirlineIata = fg.airlineId
        ? (airlineById.get(fg.airlineId) ?? null)
        : null
      const persistedKey =
        typeof fg.canonicalFlightKey === "string" &&
        fg.canonicalFlightKey.split(":").length === 9
          ? fg.canonicalFlightKey
          : null
      const depKey =
        persistedKey ||
        buildNormalizedCanonicalFlightKey({
          gatewayCode: fgCityCode || baseGatewayCode,
          arrivalAirportCode: fgArrival,
          outboundDate: fg.departureDate,
          returnDate: fg.returnDate,
          airlineIataCode: fgAirlineIata,
          outboundFlightNumber: fg.outboundFlightNo,
          returnFlightNumber: fg.returnFlightNo ?? null,
          packageMode: "with_flight",
          stopsCount: fg.stopsCount ?? 0,
          viaAirportCode: fg.viaAirportCode ?? null,
        })
      if (!depKey) continue
      activeStemGroups.push({ fgId: fg.id, depKey })
    }

    if (activeStemGroups.length === 0) {
      return [basePkgId]
    }

    const clusterMap = buildCanonicalFlightClusterMap([
      canonicalKey,
      ...activeStemGroups.map((d) => d.depKey),
    ])
    const baseClusterKey = clusterMap.get(canonicalKey) ?? canonicalKey
    const matchingFgIds = activeStemGroups
      .filter((d) => (clusterMap.get(d.depKey) ?? d.depKey) === baseClusterKey)
      .map((d) => d.fgId)

    if (matchingFgIds.length === 0) {
      return [basePkgId]
    }

    const leadOpts = await db
      .select({
        id: schema.umrahPackageOptions.id,
        flightGroupId: schema.umrahPackageOptions.flightGroupId,
        isLeadOption: schema.umrahPackageOptions.isLeadOption,
        leadPricePkr: schema.umrahPackageOptions.leadPricePkr,
      })
      .from(schema.umrahPackageOptions)
      .where(
        and(
          inArray(schema.umrahPackageOptions.flightGroupId, matchingFgIds),
          eq(schema.umrahPackageOptions.isPublished, true),
          isNull(schema.umrahPackageOptions.archivedAt)
        )
      )

    const bestOptByFgId = new Map<string, string>()
    const optsByFg = new Map<string, typeof leadOpts>()
    for (const opt of leadOpts) {
      const list = optsByFg.get(opt.flightGroupId) ?? []
      list.push(opt)
      optsByFg.set(opt.flightGroupId, list)
    }
    for (const [fgId, list] of optsByFg.entries()) {
      const sorted = sortV2OptionsForFlightGroup(list)
      if (sorted[0]) bestOptByFgId.set(fgId, sorted[0].id)
    }

    return Array.from(new Set([basePkgId, ...bestOptByFgId.values()]))
  } catch {
    return [basePkgId]
  }
}

function mergeCanonicalInternalFlightEntries(
  fullGroup: readonly InternalFlightEntry[]
): InternalFlightEntry {
  if (fullGroup.length === 1) {
    return fullGroup[0]!
  }

  const group = filterActiveStandbyMembers(fullGroup)
  const sortedPrimary = [...group].sort(compareFlightEntriesPrimary)
  const primary = sortedPrimary[0]!

  const candidatesByPairKey = new Map<
    string,
    TierMergeCandidate<InternalMatrixOption>[]
  >()

  for (const member of group) {
    for (const opt of member.options) {
      const dto = opt.publicDto
      const pairKey = buildCanonicalOptionPairKey({
        makkahHotelName: dto.makkahHotelName,
        madinahHotelName: dto.madinahHotelName,
        makkahNights: dto.makkahNights,
        madinahNights: dto.madinahNights,
        stayLegCount: dto.stays?.length,
        stays: dto.stays,
      })
      const optSeats = dto.seatsRemaining ?? member.cardBase.seatsRemaining
      const cand: TierMergeCandidate<InternalMatrixOption> = {
        option: opt,
        offer: {
          sourcePackageId: dto.sourcePackageId ?? member.cardBase.packageId,
          sourceDepartureId:
            dto.sourceDepartureId ?? member.cardBase.departureId,
          optionCode: dto.optionCode,
          supplierTier: member.supplierTier,
          priorityRank: member.priorityRank,
          visibilityMode: member.visibilityMode,
          departureStatus: member.cardBase.departureStatus,
          seatsRemaining: optSeats,
          netByTier: {
            sharing: opt.netSharingPkr,
            quint: opt.netQuintPkr,
            quad: opt.netQuadPkr,
            triple: opt.netTriplePkr,
            double: opt.netDoublePkr,
          },
          retailByTier: {
            sharing: dto.sharingPricePkr,
            quint: dto.quintPricePkr,
            quad: dto.quadPricePkr,
            triple: dto.triplePricePkr,
            double: dto.doublePricePkr,
          },
          isCurated: member.isCurated,
          distanceMeters: dto.makkahDistanceMeters,
        },
        attribution: {
          sourcePackageId: dto.sourcePackageId ?? member.cardBase.packageId,
          sourceDepartureId:
            dto.sourceDepartureId ?? member.cardBase.departureId,
          optionCode: dto.optionCode,
          seatsRemaining: optSeats,
          includesVisa: dto.includesVisa ?? member.cardBase.includesVisa,
          includesTransport:
            dto.includesTransport ?? member.cardBase.includesTransport,
          includesZiyarat:
            dto.includesZiyarat ?? member.cardBase.includesZiyarat,
          giftedInclusions: [
            ...(dto.giftedInclusions ?? member.cardBase.giftedInclusions ?? []),
          ],
          mealIncluded:
            dto.mealIncluded !== undefined
              ? dto.mealIncluded
              : member.mealIncludedRaw,
          baggageAllowance:
            dto.baggageAllowance !== undefined
              ? dto.baggageAllowance
              : member.cardBase.baggageAllowance,
          roomOccupancyRules: {
            ...(dto.roomOccupancyRules ?? member.roomOccupancyRules),
          },
          childWithoutBedPricePkr: toNonNegInt(dto.childWithoutBedPricePkr),
          infantPricePkr: toNonNegInt(dto.infantPricePkr),
          makkahOrSimilar: dto.makkahOrSimilar ?? false,
          madinahOrSimilar: dto.madinahOrSimilar ?? false,
          hotelMealPlan: dto.hotelMealPlan ?? null,
        },
      }
      const bucket = candidatesByPairKey.get(pairKey)
      if (bucket) {
        bucket.push(cand)
      } else {
        candidatesByPairKey.set(pairKey, [cand])
      }
    }
  }

  const mergedOptions: InternalMatrixOption[] = []
  for (const bucket of candidatesByPairKey.values()) {
    const merged = mergeOptionCandidatesByTier(bucket)
    const leadDto = merged.leadOption.publicDto
    mergedOptions.push({
      ...merged.leadOption,
      publicDto: {
        ...leadDto,
        sharingPricePkr: merged.prices.sharingPricePkr,
        quintPricePkr: merged.prices.quintPricePkr,
        quadPricePkr: merged.prices.quadPricePkr,
        triplePricePkr: merged.prices.triplePricePkr,
        doublePricePkr: merged.prices.doublePricePkr,
        lowestPositivePricePkr: merged.prices.lowestPositivePricePkr,
        lowestPositiveRoomType: merged.prices.lowestPositiveRoomType,
        ...(merged.tierWinners ? { tierWinners: merged.tierWinners } : {}),
      },
    })
  }

  const optionByCode = new Map<string, InternalMatrixOption>()
  const registerOptCodes = (opt: InternalMatrixOption) => {
    if (!optionByCode.has(opt.publicDto.optionCode)) {
      optionByCode.set(opt.publicDto.optionCode, opt)
    }
    if (opt.legacyPkgCode && !optionByCode.has(opt.legacyPkgCode)) {
      optionByCode.set(opt.legacyPkgCode, opt)
    }
    if (opt.aliases) {
      for (const alias of opt.aliases) {
        const cleanAlias = alias.trim()
        if (cleanAlias && !optionByCode.has(cleanAlias)) {
          optionByCode.set(cleanAlias, opt)
        }
      }
    }
  }

  for (const opt of mergedOptions) {
    registerOptCodes(opt)
  }
  for (const member of group) {
    for (const [code, opt] of member.optionByCode.entries()) {
      if (!optionByCode.has(code)) {
        optionByCode.set(code, opt)
      }
    }
  }

  let defaultLowestPkr: number | null = null
  for (const opt of mergedOptions) {
    const p = opt.publicDto.lowestPositivePricePkr
    if (p !== null && p > 0 && (defaultLowestPkr === null || p < defaultLowestPkr)) {
      defaultLowestPkr = p
    }
  }

  const contributingPackageIds = Array.from(
    new Set(fullGroup.map((e) => e.cardBase.packageId))
  )
  const hasOptionScopedGiftedInclusions =
    computeHasOptionScopedGiftedInclusions(
      mergedOptions.map((o) => o.publicDto)
    )

  return {
    cardBase: {
      ...primary.cardBase,
      airlineLogoUrl:
        primary.cardBase.airlineLogoUrl ??
        group.find((e) => Boolean(e.cardBase.airlineLogoUrl))?.cardBase
          .airlineLogoUrl ??
        null,
      outboundArrivalTime:
        primary.cardBase.outboundArrivalTime ??
        group.find((e) => Boolean(e.cardBase.outboundArrivalTime))?.cardBase
          .outboundArrivalTime ??
        null,
      outboundArrivesNextDay: group.some(
        (e) => e.cardBase.outboundArrivesNextDay === true
      ),
      returnDepartureTime:
        primary.cardBase.returnDepartureTime ??
        group.find((e) => Boolean(e.cardBase.returnDepartureTime))?.cardBase
          .returnDepartureTime ??
        null,
      returnArrivalTime:
        primary.cardBase.returnArrivalTime ??
        group.find((e) => Boolean(e.cardBase.returnArrivalTime))?.cardBase
          .returnArrivalTime ??
        null,
      returnArrivesNextDay: group.some(
        (e) => e.cardBase.returnArrivesNextDay === true
      ),
      baggageAllowance: primary.cardBase.baggageAllowance,
      mealIncluded: primary.cardBase.mealIncluded,
      seatsRemaining: primary.cardBase.seatsRemaining,
      totalSeats: primary.cardBase.totalSeats,
      departureStatus: primary.cardBase.departureStatus,
      includesVisa: primary.cardBase.includesVisa,
      includesTransport: primary.cardBase.includesTransport,
      includesZiyarat: primary.cardBase.includesZiyarat,
      giftedInclusions: primary.cardBase.giftedInclusions ?? [],
      hasOptionScopedGiftedInclusions,
      contributingPackageIds,
      totalOptionsCount: Math.max(
        mergedOptions.length,
        ...group.map((e) => e.cardBase.totalOptionsCount)
      ),
      isFeatured: group.some((e) => e.cardBase.isFeatured),
    },
    supplierId: primary.supplierId,
    supplierTier: primary.supplierTier,
    priorityRank: primary.priorityRank,
    visibilityMode: primary.visibilityMode,
    roomOccupancyRules: primary.roomOccupancyRules,
    mealIncludedRaw: primary.mealIncludedRaw,
    airlineId: primary.airlineId,
    departureCityId: primary.departureCityId,
    isCurated: primary.isCurated,
    sortOrder: primary.sortOrder,
    defaultLowestPkr,
    defaultLowestNetPkr: computeLowestOptionNetPkr(mergedOptions),
    options: mergedOptions,
    optionByCode,
  }
}

export async function queryPublicFlightHotelOptions(
  slugOrId: string,
  params?: QueryFlightHotelOptionsParams
): Promise<{
  flight: PublicFlightGroupCardDto
  totalMatching: number
  options: PublicFlightHotelOptionDto[]
} | null> {
  const trimmed = (slugOrId ?? "").trim()
  if (!trimmed) return null

  const pkgEntries = await getFlightEntriesForLookup({ slugOrId: trimmed })
  const requestedDepartureId = params?.departureId?.trim() || undefined
  const baseEntry =
    (requestedDepartureId
      ? pkgEntries.find((e) => e.cardBase.departureId === requestedDepartureId)
      : undefined) ??
    pkgEntries.find(
      (e) =>
        e.cardBase.departureStatus === "open" ||
        e.cardBase.departureStatus === "filling_fast" ||
        e.cardBase.departureStatus === "land_only"
    ) ??
    pkgEntries[0] ??
    null

  if (!baseEntry) {
    return null
  }

  let entry = baseEntry
  const canonicalKey = baseEntry.cardBase.canonicalFlightKey
  if (canonicalKey && baseEntry.cardBase.packageMode === "with_flight") {
    const siblingIds = await findCanonicalSiblingPackageIds(baseEntry)
    const otherIds = siblingIds.filter(
      (id) => id !== baseEntry.cardBase.packageId
    )
    if (otherIds.length > 0) {
      const siblingEntryArrays =
        await getFlightEntriesBatchByPackageIds(otherIds)
      const allCandidateKeys: Array<string | null | undefined> = [canonicalKey]
      for (const sEntries of siblingEntryArrays) {
        for (const e of sEntries) {
          allCandidateKeys.push(e.cardBase.canonicalFlightKey)
        }
      }
      const clusterMap = buildCanonicalFlightClusterMap(allCandidateKeys)
      const baseClusterKey = clusterMap.get(canonicalKey) ?? canonicalKey
      const groupEntries: InternalFlightEntry[] = [baseEntry]
      for (const sEntries of siblingEntryArrays) {
        const matching = sEntries.filter((e) => {
          const sKey = e.cardBase.canonicalFlightKey
          if (!sKey) return false
          return (clusterMap.get(sKey) ?? sKey) === baseClusterKey
        })
        matching.sort(compareFlightEntriesPrimary)
        const picked = matching[0]
        if (picked) {
          groupEntries.push(picked)
        }
      }
      if (groupEntries.length >= 2) {
        entry = mergeCanonicalInternalFlightEntries(groupEntries)
      }
    }
  }

  const roomType: UmrahRoomTypeFilter = params?.roomType ?? "any"
  const maxPricePkr =
    typeof params?.maxPricePkr === "number" &&
    Number.isFinite(params.maxPricePkr) &&
    params.maxPricePkr > 0
      ? Math.round(params.maxPricePkr)
      : null

  const criteria: HotelCriteria = {
    roomType,
    makkahDistanceBands: new Set(params?.makkahDistanceBands ?? []),
    makkahRoads: new Set(
      (params?.makkahRoads ?? []).map((r) => r.trim().toLowerCase())
    ),
    makkahHotels: new Set(
      (params?.makkahHotels ?? []).map((h) => h.trim().toLowerCase())
    ),
    madinahDistanceBands: new Set(params?.madinahDistanceBands ?? []),
    madinahRoads: new Set(
      (params?.madinahRoads ?? []).map((r) => r.trim().toLowerCase())
    ),
    madinahHotels: new Set(
      (params?.madinahHotels ?? []).map((h) => h.trim().toLowerCase())
    ),
    hotelSearchLower: (params?.hotelSearch ?? "").trim().toLowerCase(),
    maxPricePkr,
  }

  const matching = entry.options.filter((opt) =>
    doesOptionMatchHotelCriteria(opt, criteria)
  )

  const sortMode = params?.sort ?? "price_asc"
  const sorted = [...matching].sort((a, b) => {
    const da = a.publicDto
    const db = b.publicDto
    if (sortMode === "makkah_distance_asc") {
      if (da.makkahIsShuttle !== db.makkahIsShuttle) {
        return da.makkahIsShuttle ? 1 : -1
      }
      const ma = da.makkahDistanceMeters ?? 999_999
      const mb = db.makkahDistanceMeters ?? 999_999
      if (ma !== mb) return ma - mb
    } else if (sortMode === "stars_desc") {
      const sa = da.makkahStars ?? 0
      const sb = db.makkahStars ?? 0
      if (sb !== sa) return sb - sa
    }

    const pa = getOptionPriceForRoom(da, roomType) ?? Number.MAX_SAFE_INTEGER
    const pb = getOptionPriceForRoom(db, roomType) ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return (
      (da.makkahDistanceMeters ?? 999_999) -
      (db.makkahDistanceMeters ?? 999_999)
    )
  })

  const offset =
    typeof params?.offset === "number" && params.offset >= 0
      ? Math.floor(params.offset)
      : 0
  const limit =
    typeof params?.limit === "number" && params.limit >= 1
      ? Math.min(600, Math.floor(params.limit))
      : 50

  const card = buildFlightCardFromMatches(
    entry,
    sorted.length > 0 ? sorted : entry.options,
    roomType
  )
  // Ensure matchingOptionsCount reflects actual matching count when 0 match filter
  card.matchingOptionsCount = sorted.length

  return {
    flight: card,
    totalMatching: sorted.length,
    options: sorted.slice(offset, offset + limit).map((o) => o.publicDto),
  }
}

export async function resolveServerBookingOptionPricing(input: {
  packageId: string
  departureId?: string | null
  optionCode?: string | null
  roomType: UmrahRoomOccupancyKey
}): Promise<ServerResolvedBookingOptionPricing | null> {
  const pkgEntries = await getFlightEntriesForLookup({
    packageId: input.packageId,
    bypassCache: true,
  })
  if (pkgEntries.length === 0) {
    return null
  }

  let matchedEntry: InternalFlightEntry | undefined
  if (input.departureId) {
    matchedEntry = pkgEntries.find(
      (e) => e.cardBase.departureId === input.departureId
    )
    if (!matchedEntry) {
      return null
    }
  } else {
    matchedEntry =
      pkgEntries.find(
        (e) =>
          e.cardBase.departureStatus === "open" ||
          e.cardBase.departureStatus === "filling_fast" ||
          e.cardBase.departureStatus === "land_only"
      ) ?? pkgEntries[0]
  }

  if (!matchedEntry) return null

  let matchedOption: InternalMatrixOption | undefined
  const requestedCode = input.optionCode?.trim()
  if (requestedCode) {
    matchedOption = matchedEntry.optionByCode.get(requestedCode)
    const matchedHasPriceForRoom =
      matchedOption !== undefined &&
      (getOptionPriceForRoom(matchedOption.publicDto, input.roomType) ?? 0) > 0
    if (
      (!matchedOption || !matchedHasPriceForRoom) &&
      matchedEntry.cardBase.canonicalFlightKey
    ) {
      const requestedPairKey = matchedOption
        ? buildCanonicalOptionPairKey({
            makkahHotelName: matchedOption.publicDto.makkahHotelName,
            madinahHotelName: matchedOption.publicDto.madinahHotelName,
            makkahNights: matchedOption.publicDto.makkahNights,
            madinahNights: matchedOption.publicDto.madinahNights,
            stayLegCount: matchedOption.publicDto.stays?.length,
            stays: matchedOption.publicDto.stays,
          })
        : null
      const siblingIds = await findCanonicalSiblingPackageIds(matchedEntry)
      const otherIds = siblingIds.filter(
        (id) => id !== matchedEntry!.cardBase.packageId
      )
      if (otherIds.length > 0) {
        const siblingEntriesList = await Promise.all(
          otherIds.map((id) =>
            getFlightEntriesForLookup({ packageId: id, bypassCache: true })
          )
        )
        const targetCanonicalKey = matchedEntry.cardBase.canonicalFlightKey
        const allCandidateKeys: Array<string | null | undefined> = [
          targetCanonicalKey,
        ]
        for (const entries of siblingEntriesList) {
          for (const sEntry of entries) {
            allCandidateKeys.push(sEntry.cardBase.canonicalFlightKey)
          }
        }
        const clusterMap = buildCanonicalFlightClusterMap(allCandidateKeys)
        const targetClusterKey =
          clusterMap.get(targetCanonicalKey) ?? targetCanonicalKey
        const siblingHits: Array<{
          entry: InternalFlightEntry
          option: InternalMatrixOption
        }> = []
        for (const entries of siblingEntriesList) {
          for (const sEntry of entries) {
            const sKey = sEntry.cardBase.canonicalFlightKey
            if (
              !sKey ||
              (clusterMap.get(sKey) ?? sKey) !== targetClusterKey
            ) {
              continue
            }
            const directOpt = sEntry.optionByCode.get(requestedCode)
            if (
              directOpt &&
              (!matchedOption ||
                (getOptionPriceForRoom(directOpt.publicDto, input.roomType) ??
                  0) > 0)
            ) {
              siblingHits.push({ entry: sEntry, option: directOpt })
              continue
            }
            if (requestedPairKey) {
              for (const candidateOpt of sEntry.options) {
                if (
                  (getOptionPriceForRoom(
                    candidateOpt.publicDto,
                    input.roomType
                  ) ?? 0) <= 0
                ) {
                  continue
                }
                const candPairKey = buildCanonicalOptionPairKey({
                  makkahHotelName: candidateOpt.publicDto.makkahHotelName,
                  madinahHotelName: candidateOpt.publicDto.madinahHotelName,
                  makkahNights: candidateOpt.publicDto.makkahNights,
                  madinahNights: candidateOpt.publicDto.madinahNights,
                  stayLegCount: candidateOpt.publicDto.stays?.length,
                  stays: candidateOpt.publicDto.stays,
                })
                if (candPairKey === requestedPairKey) {
                  siblingHits.push({ entry: sEntry, option: candidateOpt })
                }
              }
            }
          }
        }
        if (siblingHits.length > 0) {
          siblingHits.sort((a, b) =>
            compareVendorCandidatesForTier(
              {
                sourcePackageId: a.entry.cardBase.packageId,
                sourceDepartureId: a.entry.cardBase.departureId,
                optionCode: a.option.publicDto.optionCode,
                supplierTier: a.entry.supplierTier,
                priorityRank: a.entry.priorityRank,
                visibilityMode: a.entry.visibilityMode,
                departureStatus: a.entry.cardBase.departureStatus,
                seatsRemaining:
                  a.option.publicDto.seatsRemaining ??
                  a.entry.cardBase.seatsRemaining,
                netByTier: {
                  sharing: a.option.netSharingPkr,
                  quint: a.option.netQuintPkr,
                  quad: a.option.netQuadPkr,
                  triple: a.option.netTriplePkr,
                  double: a.option.netDoublePkr,
                },
                retailByTier: {
                  sharing: a.option.publicDto.sharingPricePkr,
                  quint: a.option.publicDto.quintPricePkr,
                  quad: a.option.publicDto.quadPricePkr,
                  triple: a.option.publicDto.triplePricePkr,
                  double: a.option.publicDto.doublePricePkr,
                },
                isCurated: a.entry.isCurated,
                distanceMeters: a.option.publicDto.makkahDistanceMeters,
              },
              {
                sourcePackageId: b.entry.cardBase.packageId,
                sourceDepartureId: b.entry.cardBase.departureId,
                optionCode: b.option.publicDto.optionCode,
                supplierTier: b.entry.supplierTier,
                priorityRank: b.entry.priorityRank,
                visibilityMode: b.entry.visibilityMode,
                departureStatus: b.entry.cardBase.departureStatus,
                seatsRemaining:
                  b.option.publicDto.seatsRemaining ??
                  b.entry.cardBase.seatsRemaining,
                netByTier: {
                  sharing: b.option.netSharingPkr,
                  quint: b.option.netQuintPkr,
                  quad: b.option.netQuadPkr,
                  triple: b.option.netTriplePkr,
                  double: b.option.netDoublePkr,
                },
                retailByTier: {
                  sharing: b.option.publicDto.sharingPricePkr,
                  quint: b.option.publicDto.quintPricePkr,
                  quad: b.option.publicDto.quadPricePkr,
                  triple: b.option.publicDto.triplePricePkr,
                  double: b.option.publicDto.doublePricePkr,
                },
                isCurated: b.entry.isCurated,
                distanceMeters: b.option.publicDto.makkahDistanceMeters,
              },
              input.roomType
            )
          )
          matchedEntry = siblingHits[0]!.entry
          matchedOption = siblingHits[0]!.option
        }
      }
    }
    if (!matchedOption) {
      return null
    }
  } else {
    // Pick winning option via policy comparator for the requested roomType
    const candidates = matchedEntry.options.filter(
      (o) => (getOptionPriceForRoom(o.publicDto, input.roomType) ?? 0) > 0
    )
    if (candidates.length > 0) {
      const entryRef = matchedEntry
      candidates.sort((a, b) =>
        compareVendorCandidatesForTier(
          {
            sourcePackageId: entryRef.cardBase.packageId,
            sourceDepartureId: entryRef.cardBase.departureId,
            optionCode: a.publicDto.optionCode,
            supplierTier: entryRef.supplierTier,
            priorityRank: entryRef.priorityRank,
            visibilityMode: entryRef.visibilityMode,
            departureStatus: entryRef.cardBase.departureStatus,
            seatsRemaining:
              a.publicDto.seatsRemaining ?? entryRef.cardBase.seatsRemaining,
            netByTier: {
              sharing: a.netSharingPkr,
              quint: a.netQuintPkr,
              quad: a.netQuadPkr,
              triple: a.netTriplePkr,
              double: a.netDoublePkr,
            },
            retailByTier: {
              sharing: a.publicDto.sharingPricePkr,
              quint: a.publicDto.quintPricePkr,
              quad: a.publicDto.quadPricePkr,
              triple: a.publicDto.triplePricePkr,
              double: a.publicDto.doublePricePkr,
            },
            isCurated: entryRef.isCurated,
            distanceMeters: a.publicDto.makkahDistanceMeters,
          },
          {
            sourcePackageId: entryRef.cardBase.packageId,
            sourceDepartureId: entryRef.cardBase.departureId,
            optionCode: b.publicDto.optionCode,
            supplierTier: entryRef.supplierTier,
            priorityRank: entryRef.priorityRank,
            visibilityMode: entryRef.visibilityMode,
            departureStatus: entryRef.cardBase.departureStatus,
            seatsRemaining:
              b.publicDto.seatsRemaining ?? entryRef.cardBase.seatsRemaining,
            netByTier: {
              sharing: b.netSharingPkr,
              quint: b.netQuintPkr,
              quad: b.netQuadPkr,
              triple: b.netTriplePkr,
              double: b.netDoublePkr,
            },
            retailByTier: {
              sharing: b.publicDto.sharingPricePkr,
              quint: b.publicDto.quintPricePkr,
              quad: b.publicDto.quadPricePkr,
              triple: b.publicDto.triplePricePkr,
              double: b.publicDto.doublePricePkr,
            },
            isCurated: entryRef.isCurated,
            distanceMeters: b.publicDto.makkahDistanceMeters,
          },
          input.roomType
        )
      )
      matchedOption = candidates[0]
    } else {
      matchedOption = matchedEntry.options[0]
    }
  }

  if (!matchedOption) return null

  const dto = matchedOption.publicDto
  const unitRetailPkr = getOptionPriceForRoom(dto, input.roomType) ?? 0
  const unitNetPkr =
    input.roomType === "sharing"
      ? matchedOption.netSharingPkr
      : input.roomType === "quint"
        ? matchedOption.netQuintPkr
        : input.roomType === "quad"
          ? matchedOption.netQuadPkr
          : input.roomType === "triple"
            ? matchedOption.netTriplePkr
            : matchedOption.netDoublePkr

  return {
    packageId: matchedEntry.cardBase.packageId,
    packageSlug: matchedEntry.cardBase.slug,
    packageTitle: matchedEntry.cardBase.title,
    packageMode: matchedEntry.cardBase.packageMode,
    durationDays: matchedEntry.cardBase.durationDays,
    makkahNights: dto.makkahNights ?? matchedEntry.cardBase.makkahNights,
    madinahNights: dto.madinahNights ?? matchedEntry.cardBase.madinahNights,
    includesVisa: dto.includesVisa ?? matchedEntry.cardBase.includesVisa,
    includesTransport:
      dto.includesTransport ?? matchedEntry.cardBase.includesTransport,
    includesZiyarat:
      dto.includesZiyarat ?? matchedEntry.cardBase.includesZiyarat,
    giftedInclusions: dto.giftedInclusions ? [...dto.giftedInclusions] : [],
    mealIncluded: dto.mealIncluded ?? matchedEntry.cardBase.mealIncluded ?? null,
    hotelMealPlan: dto.hotelMealPlan ?? null,
    baggageAllowance: dto.baggageAllowance ?? null,
    arrivalAirportCode: matchedEntry.cardBase.arrivalAirportCode ?? null,
    isDirect: matchedEntry.cardBase.isDirect,
    stopsCount: matchedEntry.cardBase.stopsCount ?? 0,
    viaAirportCode: matchedEntry.cardBase.viaAirportCode ?? null,
    segments: matchedEntry.cardBase.segments ?? null,
    stays: dto.stays,
    citySequence:
      matchedEntry.cardBase.citySequence ??
      inferCitySequenceFromStays(
        dto.stays,
        matchedEntry.cardBase.arrivalAirportCode
      ),
    makkahOrSimilar: dto.makkahOrSimilar ?? false,
    madinahOrSimilar: dto.madinahOrSimilar ?? false,
    roomOccupancyRules: dto.roomOccupancyRules ?? matchedEntry.roomOccupancyRules,
    supplierId: matchedEntry.supplierId,
    airlineId: matchedEntry.airlineId,
    departureId: matchedEntry.cardBase.departureId,
    departureCityId: matchedEntry.departureCityId,
    batchCode: matchedEntry.cardBase.batchCode,
    outboundFlightNumber: matchedEntry.cardBase.outboundFlightNumber,
    returnFlightNumber: matchedEntry.cardBase.returnFlightNumber,
    departureDate: matchedEntry.cardBase.outboundDate,
    returnDate: matchedEntry.cardBase.returnDate,
    seatsRemaining:
      matchedEntry.cardBase.departureId !== null
        ? matchedEntry.cardBase.seatsRemaining
        : null,
    optionCode: dto.optionCode,
    makkahHotelName: dto.makkahHotelName,
    madinahHotelName: dto.madinahHotelName,
    roomType: input.roomType,
    unitRetailPkr,
    unitNetPkr,
    childWithoutBedRetailPkr: dto.childWithoutBedPricePkr ?? 0,
    childWithoutBedNetPkr: matchedOption.netChildWithoutBedPkr ?? null,
    infantRetailPkr: dto.infantPricePkr,
    infantNetPkr: matchedOption.netInfantPkr,
  }
}

export async function queryAdminFlightHotelOptions(
  packageId: string,
  includeWholesale: boolean,
  options?: {
    includeInactive?: boolean
    includeWithoutFutureDepartures?: boolean
  }
): Promise<{
  flight: PublicFlightGroupCardDto
  options: AdminFlightHotelOptionDto[]
} | null> {
  const pkgEntries = await getFlightEntriesForLookup({
    packageId: packageId.trim(),
    includeInactive: options?.includeInactive ?? true,
    includeWithoutFutureDepartures:
      options?.includeWithoutFutureDepartures ?? true,
  })
  const entry = pkgEntries[0] ?? null
  if (!entry) {
    return null
  }

  const card = buildFlightCardFromMatches(entry, entry.options, "any")
  const adminOptions: AdminFlightHotelOptionDto[] = [...entry.options]
    .sort((a, b) => {
      const pa = a.publicDto.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
      const pb = b.publicDto.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
      return pa - pb
    })
    .map((opt) => {
      const d = opt.publicDto
      const profitQuadPkr =
        includeWholesale &&
        d.quadPricePkr > 0 &&
        opt.netQuadPkr !== null &&
        opt.netQuadPkr > 0
          ? d.quadPricePkr - opt.netQuadPkr
          : null
      const profitSharingPkr =
        includeWholesale &&
        d.sharingPricePkr > 0 &&
        opt.netSharingPkr !== null &&
        opt.netSharingPkr > 0
          ? d.sharingPricePkr - opt.netSharingPkr
          : null

      return {
        ...d,
        netSharingPkr: includeWholesale ? opt.netSharingPkr : null,
        netQuintPkr: includeWholesale ? opt.netQuintPkr : null,
        netQuadPkr: includeWholesale ? opt.netQuadPkr : null,
        netTriplePkr: includeWholesale ? opt.netTriplePkr : null,
        netDoublePkr: includeWholesale ? opt.netDoublePkr : null,
        netChildWithoutBedPkr: includeWholesale
          ? opt.netChildWithoutBedPkr
          : null,
        netInfantPkr: includeWholesale ? opt.netInfantPkr : null,
        profitQuadPkr,
        profitSharingPkr,
      }
    })

  return { flight: card, options: adminOptions }
}
