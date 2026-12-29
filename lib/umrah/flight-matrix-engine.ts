import crypto from "node:crypto"
import { cache } from "react"
import * as Sentry from "@sentry/nextjs"
import { and, asc, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseMultiHotelOptionsJsonb,
  parseRoomOccupancyRulesJsonb,
  type FlightSegmentsJson,
} from "@/db/schema/jsonb-parsers"
import type { PackageTier, UmrahPackageMode } from "@/db/schema/packages"
import type { MarkupMode } from "@/db/schema/suppliers"
import { createPublicCachedLoader } from "@/lib/cache/safe-unstable-cache"
import {
  inferCitySequenceFromStays,
  type CitySequence,
} from "@/lib/domain/date-chaining"
import { getCurrentInventoryRevision } from "@/lib/domain/inventory-revision"
import { supportsSupplierCommission } from "@/lib/domain/vendor-registry"
import {
  computeVendorCwbRetailPricePkr,
  computeVendorInfantRetailPricePkr,
  computeVendorRetailPricePkr,
  formatFlightBaggageAllowance,
  formatVendorHotelDistanceLabel,
  isCommissionableUpstreamPackage,
  normalizeHotelStarRating,
  sanitizeVendorFreeText,
  type SupplierInfantMarkupOverride,
} from "@/lib/domain/vendor-sync"
import {
  expandVendorPayloadHotelOptions,
  type CompactHotelOptionTuple,
  type CompactHotelTuple,
} from "@/lib/domain/vendor-sync-compact"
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
const SYNC_FETCH_CHUNK_SIZE = 150
const SYNC_FETCH_CONCURRENCY = 1
const SYNC_ENRICH_BUDGET_MS =
  process.env.NODE_ENV === "development" ? 30_000 : 12_000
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

function parseMetersFromDistanceLabel(
  raw: string | null | undefined
): number | null {
  if (!raw) return null
  const mMatch = /(\d{1,5})\s*m\b/i.exec(raw)
  if (mMatch?.[1]) {
    return Number.parseInt(mMatch[1], 10)
  }
  const kmMatch = /(\d+(?:\.\d+)?)\s*km\b/i.exec(raw)
  if (kmMatch?.[1]) {
    return Math.round(Number.parseFloat(kmMatch[1]) * 1000)
  }
  return null
}

function toPositiveIntOrNull(val: unknown): number | null {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
    return null
  }
  return Math.round(val)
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

interface RawHotelPayloadShape {
  name?: unknown
  stars?: unknown
  distanceMeters?: unknown
  isShuttle?: unknown
  road?: unknown
  orSimilar?: unknown
  googleMapsUrl?: unknown
}

interface RawTrueNetPayloadShape {
  sharing?: unknown
  quint?: unknown
  quad?: unknown
  triple?: unknown
  double?: unknown
  childWithoutBed?: unknown
  infant?: unknown
}

interface RawHotelOptionPayloadShape {
  optionRef?: unknown
  title?: unknown
  makkahNights?: unknown
  madinahNights?: unknown
  makkahHotel?: unknown
  madinahHotel?: unknown
  stays?: unknown
  trueNetPkr?: unknown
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

interface RawReturnFlightShape {
  flightNumber?: unknown
  departureDate?: unknown
  departureTime?: unknown
  arrivalTime?: unknown
  arrivesNextDay?: unknown
  baggage?: unknown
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

function normalizeVisibilityMode(
  raw: string | null | undefined
): VisibilityModeKey {
  return (raw ?? "").trim().toLowerCase() === "backup_standby"
    ? "backup_standby"
    : "live"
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

function normalizePublicStayLegs(
  raw: unknown
): PublicFlightHotelStayLegDto[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  const out: PublicFlightHotelStayLegDto[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    const city = rec.city
    if (city !== "makkah" && city !== "madinah") continue
    const rawName =
      typeof rec.hotelName === "string"
        ? rec.hotelName.trim()
        : typeof rec.name === "string"
          ? rec.name.trim()
          : ""
    if (!rawName) continue
    const leg =
      typeof rec.leg === "number" && Number.isFinite(rec.leg) && rec.leg >= 1
        ? Math.floor(rec.leg)
        : out.length + 1
    const nights =
      typeof rec.nights === "number" &&
      Number.isFinite(rec.nights) &&
      rec.nights >= 0
        ? Math.round(rec.nights)
        : 0
    const stars = normalizeHotelStarRating(
      typeof rec.stars === "number" ? rec.stars : null
    )
    const distanceMeters =
      typeof rec.distanceMeters === "number" &&
      Number.isFinite(rec.distanceMeters) &&
      rec.distanceMeters >= 0
        ? Math.round(rec.distanceMeters)
        : null
    const cleanName = sanitizeVendorFreeText(rawName) || rawName
    out.push({
      leg,
      city,
      hotelName: cleanName,
      stars,
      distanceMeters,
      isShuttle: rec.isShuttle === true,
      orSimilar: rec.orSimilar === true,
      nights,
    })
    if (out.length >= 10) break
  }
  if (out.length === 0) return undefined
  out.sort((a, b) => a.leg - b.leg)
  return out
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

function resolveLeadPackageInfantPricePkr(pkg: {
  vendorExternalRef?: string | null
  isCuratedInStudio?: boolean
  netInfantPkr?: number | null
  infantPricePkr: number
}): number {
  const retail = toNonNegInt(pkg.infantPricePkr)
  // BUG-11 (Spec 0068): Uncurated synced packages with no reported infant net
  // should not leak the legacy SQL schema default of 65,000 PKR. Curated Studio
  // packages, manual packages, and synced packages with explicit netInfantPkr > 0
  // always preserve 65,000 PKR cleanly (FLOW-06).
  if (
    Boolean(pkg.vendorExternalRef) &&
    !pkg.isCuratedInStudio &&
    (pkg.netInfantPkr == null || pkg.netInfantPkr <= 0) &&
    retail === 65_000
  ) {
    return 0
  }
  return retail
}

function resolveInheritedOptionStays(params: {
  rawStays: PublicFlightHotelStayLegDto[] | undefined
  leadStays: PublicFlightHotelStayLegDto[] | undefined
  makkahEntry: HotelEntry
  madinahEntry: HotelEntry | null
  makkahNights: number
  madinahNights: number
  makkahOrSimilar: boolean
  madinahOrSimilar: boolean
}): PublicFlightHotelStayLegDto[] | undefined {
  if (params.rawStays && params.rawStays.length > 0) {
    return params.rawStays
  }
  if (!params.leadStays || params.leadStays.length === 0) {
    return undefined
  }
  const makkahLegs = params.leadStays.filter((l) => l.city === "makkah")
  const madinahLegs = params.leadStays.filter((l) => l.city === "madinah")
  return params.leadStays.map((leg, idx) => {
    if (leg.city === "makkah") {
      return {
        ...leg,
        leg: leg.leg || idx + 1,
        hotelName: params.makkahEntry.name,
        stars: params.makkahEntry.stars,
        distanceMeters: params.makkahEntry.distanceMeters,
        isShuttle: params.makkahEntry.isShuttle,
        orSimilar: params.makkahOrSimilar,
        nights:
          makkahLegs.length === 1 && params.makkahNights > 0
            ? params.makkahNights
            : leg.nights,
      }
    }
    const madName = params.madinahEntry?.name ?? leg.hotelName
    return {
      ...leg,
      leg: leg.leg || idx + 1,
      hotelName: madName,
      stars: params.madinahEntry?.stars ?? leg.stars,
      distanceMeters: params.madinahEntry?.distanceMeters ?? leg.distanceMeters,
      isShuttle: params.madinahEntry?.isShuttle ?? leg.isShuttle,
      orSimilar: params.madinahOrSimilar,
      nights:
        madinahLegs.length === 1 && params.madinahNights > 0
          ? params.madinahNights
          : leg.nights,
    }
  })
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

function resolveFlightMealIncludedRaw(
  syncOutbound: RawOutboundFlightShape | null,
  pkgInFlightMealIncluded: boolean | null | undefined
): boolean | null {
  if (typeof syncOutbound?.mealIncluded === "boolean") {
    return syncOutbound.mealIncluded
  }
  if (typeof pkgInFlightMealIncluded === "boolean") {
    return pkgInFlightMealIncluded
  }
  return null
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

interface OptionScopedPackageMeta {
  seatsRemaining: number
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions: string[]
  mealIncluded: boolean | null
  hotelMealPlan?: HotelMealPlanType | null
  baggageAllowance: string | null
  roomOccupancyRules: RoomOccupancyRules
}

function buildOptionFromSyncPayload(
  packageId: string,
  departureId: string | null,
  optIndex: number,
  rawOpt: RawHotelOptionPayloadShape,
  fallbackMakkahNights: number,
  fallbackMadinahNights: number,
  markupMode: MarkupMode,
  markupValue: number,
  fallbackInfantPkr: number,
  hotelsByKey: Map<string, HotelEntry>,
  lookup?: CanonicalHotelLookupMaps,
  commissionDeltaPkr = 0,
  optionMeta?: OptionScopedPackageMeta,
  cwbMarkupValue?: number | null,
  infantMarkup?: SupplierInfantMarkupOverride,
  leadStays?: PublicFlightHotelStayLegDto[]
): InternalMatrixOption | null {
  const rawMakkah =
    rawOpt.makkahHotel && typeof rawOpt.makkahHotel === "object"
      ? (rawOpt.makkahHotel as RawHotelPayloadShape)
      : null
  if (!rawMakkah) return null

  const makkahName = toTrimmedStringOrNull(rawMakkah.name)
  if (!makkahName) return null

  const makkahShuttle = rawMakkah.isShuttle === true
  const makkahMeters =
    typeof rawMakkah.distanceMeters === "number" &&
    Number.isFinite(rawMakkah.distanceMeters)
      ? Math.max(0, Math.round(rawMakkah.distanceMeters))
      : null
  const makkahStars = normalizeHotelStarRating(
    typeof rawMakkah.stars === "number" ? rawMakkah.stars : null
  )
  const makkahRoadRaw = toTrimmedStringOrNull(rawMakkah.road)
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
      stars: makkahStars,
      distanceMeters: makkahMeters,
      road: makkahRoadRaw,
      isShuttle: makkahShuttle,
      rawGoogleMapsUrl: toTrimmedStringOrNull(rawMakkah.googleMapsUrl),
    },
    lookup
  )

  const rawMadinah =
    rawOpt.madinahHotel && typeof rawOpt.madinahHotel === "object"
      ? (rawOpt.madinahHotel as RawHotelPayloadShape)
      : null
  const madinahName = rawMadinah ? toTrimmedStringOrNull(rawMadinah.name) : null
  let madinahEntry: HotelEntry | null = null
  let madinahOrSimilar = false
  if (madinahName && rawMadinah) {
    const madinahShuttle = rawMadinah.isShuttle === true
    const madinahMeters =
      typeof rawMadinah.distanceMeters === "number" &&
      Number.isFinite(rawMadinah.distanceMeters)
        ? Math.max(0, Math.round(rawMadinah.distanceMeters))
        : null
    const madinahStars = normalizeHotelStarRating(
      typeof rawMadinah.stars === "number" ? rawMadinah.stars : null
    )
    const madinahRoadRaw = toTrimmedStringOrNull(rawMadinah.road)
    madinahOrSimilar =
      rawMadinah.orSimilar === true ||
      getMemoizedCanonicalHotel("madinah", madinahName, lookup?.canonicalMemo)
        .orSimilar
    madinahEntry = registerHotelEntry(
      hotelsByKey,
      {
        name: madinahName,
        city: "madinah",
        stars: madinahStars,
        distanceMeters: madinahMeters,
        road: madinahRoadRaw,
        isShuttle: madinahShuttle,
        rawGoogleMapsUrl: toTrimmedStringOrNull(rawMadinah.googleMapsUrl),
      },
      lookup
    )
  }

  const makkahOrSimilar =
    rawMakkah.orSimilar === true || makkahCanonical.orSimilar
  const orSimilar = makkahOrSimilar || madinahOrSimilar
  const makkahNights =
    typeof rawOpt.makkahNights === "number" && rawOpt.makkahNights >= 0
      ? Math.round(rawOpt.makkahNights)
      : fallbackMakkahNights
  const madinahNights =
    typeof rawOpt.madinahNights === "number" && rawOpt.madinahNights >= 0
      ? Math.round(rawOpt.madinahNights)
      : fallbackMadinahNights
  const stays = resolveInheritedOptionStays({
    rawStays: normalizePublicStayLegs(rawOpt.stays),
    leadStays,
    makkahEntry,
    madinahEntry,
    makkahNights,
    madinahNights,
    makkahOrSimilar,
    madinahOrSimilar,
  })

  const netObj =
    rawOpt.trueNetPkr && typeof rawOpt.trueNetPkr === "object"
      ? (rawOpt.trueNetPkr as RawTrueNetPayloadShape)
      : {}

  const netSharing = adjustMatrixBedNetPkr(
    toPositiveIntOrNull(netObj.sharing),
    commissionDeltaPkr
  )
  const netQuint = adjustMatrixBedNetPkr(
    toPositiveIntOrNull(netObj.quint),
    commissionDeltaPkr
  )
  const netQuad = adjustMatrixBedNetPkr(
    toPositiveIntOrNull(netObj.quad),
    commissionDeltaPkr
  )
  const netTriple = adjustMatrixBedNetPkr(
    toPositiveIntOrNull(netObj.triple),
    commissionDeltaPkr
  )
  const netDouble = adjustMatrixBedNetPkr(
    toPositiveIntOrNull(netObj.double),
    commissionDeltaPkr
  )
  const netChildWithoutBed = toPositiveIntOrNull(netObj.childWithoutBed)
  const netInfant = toPositiveIntOrNull(netObj.infant)

  const sharingPricePkr = computeVendorRetailPricePkr(
    netSharing,
    markupMode,
    markupValue
  )
  const quintPricePkr = computeVendorRetailPricePkr(
    netQuint,
    markupMode,
    markupValue
  )
  const quadPricePkr = computeVendorRetailPricePkr(
    netQuad,
    markupMode,
    markupValue
  )
  const triplePricePkr = computeVendorRetailPricePkr(
    netTriple,
    markupMode,
    markupValue
  )
  const doublePricePkr = computeVendorRetailPricePkr(
    netDouble,
    markupMode,
    markupValue
  )
  const childWithoutBedPricePkr = computeVendorCwbRetailPricePkr(
    netChildWithoutBed,
    markupMode,
    markupValue,
    cwbMarkupValue
  )
  const infantPricePkr =
    netInfant !== null && netInfant > 0
      ? computeVendorInfantRetailPricePkr(
          netInfant,
          markupMode,
          markupValue,
          infantMarkup
        )
      : fallbackInfantPkr

  const rawRef = toTrimmedStringOrNull(rawOpt.optionRef) ?? `opt-${optIndex}`
  const optionCode = buildOptionCode(packageId, rawRef)

  const cleanTitle = madinahEntry
    ? `${makkahEntry.name} & ${madinahEntry.name}`
    : makkahEntry.name

  const { lowestPositivePricePkr, lowestPositiveRoomType } =
    computeLowestOptionPrice({
      sharingPricePkr,
      quintPricePkr,
      quadPricePkr,
      triplePricePkr,
      doublePricePkr,
    })

  const publicDto = buildHydratedPublicOptionDto({
    optionCode,
    title: cleanTitle,
    makkahNights,
    madinahNights,
    makkahEntry,
    madinahEntry,
    orSimilar,
    makkahOrSimilar,
    madinahOrSimilar,
    stays,
    seatsRemaining: optionMeta?.seatsRemaining,
    includesVisa: optionMeta?.includesVisa,
    includesTransport: optionMeta?.includesTransport,
    includesZiyarat: optionMeta?.includesZiyarat,
    giftedInclusions: optionMeta?.giftedInclusions,
    mealIncluded: optionMeta?.mealIncluded,
    hotelMealPlan: optionMeta?.hotelMealPlan ?? null,
    baggageAllowance: optionMeta?.baggageAllowance,
    roomOccupancyRules: optionMeta?.roomOccupancyRules,
    sourcePackageId: packageId,
    sourceDepartureId: departureId,
    sharingPricePkr,
    quintPricePkr,
    quadPricePkr,
    triplePricePkr,
    doublePricePkr,
    childWithoutBedPricePkr,
    infantPricePkr,
    lowestPositivePricePkr,
    lowestPositiveRoomType,
  })

  return {
    publicDto,
    legacyPkgCode: null,
    aliases: rawRef ? [rawRef] : undefined,
    makkahHotelKey: makkahEntry.key,
    madinahHotelKey: madinahEntry?.key ?? null,
    netSharingPkr: netSharing,
    netQuintPkr: netQuint,
    netQuadPkr: netQuad,
    netTriplePkr: netTriple,
    netDoublePkr: netDouble,
    netChildWithoutBedPkr: netChildWithoutBed,
    netInfantPkr: netInfant,
    searchTextLower: [
      makkahEntry.name,
      makkahEntry.road ?? "",
      madinahEntry?.name ?? "",
      madinahEntry?.road ?? "",
    ]
      .join(" ")
      .toLowerCase(),
  }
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

const MATRIX_DEPARTURE_SELECT = {
  id: schema.groupDepartures.id,
  packageId: schema.groupDepartures.packageId,
  batchCode: schema.groupDepartures.batchCode,
  departureCityId: schema.groupDepartures.departureCityId,
  arrivalAirportCode: schema.groupDepartures.arrivalAirportCode,
  departureDate: schema.groupDepartures.departureDate,
  returnDate: schema.groupDepartures.returnDate,
  totalSeats: schema.groupDepartures.totalSeats,
  bookedSeats: schema.groupDepartures.bookedSeats,
  status: schema.groupDepartures.status,
  quadPriceOverridePkr: schema.groupDepartures.quadPriceOverridePkr,
  triplePriceOverridePkr: schema.groupDepartures.triplePriceOverridePkr,
  doublePriceOverridePkr: schema.groupDepartures.doublePriceOverridePkr,
  sharingPriceOverridePkr: schema.groupDepartures.sharingPriceOverridePkr,
  quintPriceOverridePkr: schema.groupDepartures.quintPriceOverridePkr,
  outboundFlightNumber: schema.groupDepartures.outboundFlightNumber,
  outboundTime: schema.groupDepartures.outboundTime,
  outboundArrivalTime: schema.groupDepartures.outboundArrivalTime,
  outboundArrivesNextDay: schema.groupDepartures.outboundArrivesNextDay,
  returnFlightNumber: schema.groupDepartures.returnFlightNumber,
  returnTime: schema.groupDepartures.returnTime,
  returnArrivalTime: schema.groupDepartures.returnArrivalTime,
  returnArrivesNextDay: schema.groupDepartures.returnArrivesNextDay,
  flightScheduleSummary: schema.groupDepartures.flightScheduleSummary,
  routingNote: schema.groupDepartures.routingNote,
  baggageAllowance: schema.groupDepartures.baggageAllowance,
  outboundBaggageKg: schema.groupDepartures.outboundBaggageKg,
  returnBaggageKg: schema.groupDepartures.returnBaggageKg,
  isDirect: schema.groupDepartures.isDirect,
  stopsCount: schema.groupDepartures.stopsCount,
  viaAirportCode: schema.groupDepartures.viaAirportCode,
  segmentsJson: schema.groupDepartures.segmentsJson,
  seatsPlus: schema.groupDepartures.seatsPlus,
  canonicalFlightKey: schema.groupDepartures.canonicalFlightKey,
}

const HOME_FEATURED_PACKAGE_SELECT = {
  id: schema.groupPackages.id,
  slug: schema.groupPackages.slug,
  title: schema.groupPackages.title,
  tier: schema.groupPackages.tier,
  packageMode: schema.groupPackages.packageMode,
  durationDays: schema.groupPackages.durationDays,
  makkahNights: schema.groupPackages.makkahNights,
  madinahNights: schema.groupPackages.madinahNights,
  supplierId: schema.groupPackages.supplierId,
  airlineId: schema.groupPackages.airlineId,
  makkahHotelId: schema.groupPackages.makkahHotelId,
  madinahHotelId: schema.groupPackages.madinahHotelId,
  makkahHotelNameSnapshot: schema.groupPackages.makkahHotelNameSnapshot,
  makkahDistanceMeters: schema.groupPackages.makkahDistanceMeters,
  makkahStars: schema.groupPackages.makkahStars,
  makkahIsShuttle: schema.groupPackages.makkahIsShuttle,
  madinahHotelNameSnapshot: schema.groupPackages.madinahHotelNameSnapshot,
  madinahDistanceMeters: schema.groupPackages.madinahDistanceMeters,
  madinahStars: schema.groupPackages.madinahStars,
  madinahIsShuttle: schema.groupPackages.madinahIsShuttle,
  hotelMealPlan: schema.groupPackages.hotelMealPlan,
  inFlightMealIncluded: schema.groupPackages.inFlightMealIncluded,
  stayLegsJson: schema.groupPackages.stayLegsJson,
  includesVisa: schema.groupPackages.includesVisa,
  includesTransport: schema.groupPackages.includesTransport,
  includesZiyarat: schema.groupPackages.includesZiyarat,
  giftedInclusions: schema.groupPackages.giftedInclusions,
  quadPricePkr: schema.groupPackages.quadPricePkr,
  triplePricePkr: schema.groupPackages.triplePricePkr,
  doublePricePkr: schema.groupPackages.doublePricePkr,
  sharingPricePkr: schema.groupPackages.sharingPricePkr,
  quintPricePkr: schema.groupPackages.quintPricePkr,
  childWithoutBedPricePkr: schema.groupPackages.childWithoutBedPricePkr,
  infantPricePkr: schema.groupPackages.infantPricePkr,
  vendorExternalRef: schema.groupPackages.vendorExternalRef,
  isFeatured: schema.groupPackages.isFeatured,
  sortOrder: schema.groupPackages.sortOrder,
}

const MATRIX_PACKAGE_SELECT = {
  ...HOME_FEATURED_PACKAGE_SELECT,
  isCuratedInStudio: schema.groupPackages.isCuratedInStudio,
  hasCustomMarkup: schema.groupPackages.hasCustomMarkup,
  visibilityMode: schema.groupPackages.visibilityMode,
  makkahOrSimilar: schema.groupPackages.makkahOrSimilar,
  madinahOrSimilar: schema.groupPackages.madinahOrSimilar,
  roomOccupancyRulesJson: schema.groupPackages.roomOccupancyRulesJson,
  netSharingPkr: schema.groupPackages.netSharingPkr,
  netQuintPkr: schema.groupPackages.netQuintPkr,
  netQuadPkr: schema.groupPackages.netQuadPkr,
  netTriplePkr: schema.groupPackages.netTriplePkr,
  netDoublePkr: schema.groupPackages.netDoublePkr,
  netChildWithoutBedPkr: schema.groupPackages.netChildWithoutBedPkr,
  netInfantPkr: schema.groupPackages.netInfantPkr,
  markupMode: schema.groupPackages.markupMode,
  markupValue: schema.groupPackages.markupValue,
  multiHotelOptions: schema.groupPackages.multiHotelOptions,
}

const MATRIX_BOARD_PACKAGE_SELECT = {
  ...MATRIX_PACKAGE_SELECT,
  multiHotelOptions: sql<unknown>`CASE WHEN ${schema.groupPackages.vendorExternalRef} IS NOT NULL AND ${schema.groupPackages.isCuratedInStudio} = false THEN '[]'::jsonb ELSE ${schema.groupPackages.multiHotelOptions} END`,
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

function computeEffectiveDepartureSeatsRemaining(
  dep: Pick<SlimMatrixDepartureRow, "status" | "totalSeats" | "bookedSeats"> | null,
  packageMode: UmrahPackageMode
): number {
  if (!dep) return packageMode === "land_only" ? 50 : 0
  if (dep.status === "sold_out" || dep.status === "closed") return 0
  return Math.max(0, dep.totalSeats - dep.bookedSeats)
}

interface SlimHomePackageRow {
  id: string
  slug: string
  title: string
  tier: PackageTier
  packageMode: UmrahPackageMode
  durationDays: number
  makkahNights: number
  madinahNights: number
  supplierId?: string | null
  airlineId: string | null
  makkahHotelId: string | null
  madinahHotelId: string | null
  makkahHotelNameSnapshot: string | null
  makkahDistanceMeters: number | null
  makkahStars: number | null
  makkahIsShuttle: boolean
  madinahHotelNameSnapshot: string | null
  madinahDistanceMeters: number | null
  madinahStars: number | null
  madinahIsShuttle: boolean
  hotelMealPlan?: HotelMealPlanType | null
  inFlightMealIncluded?: boolean | null
  stayLegsJson?: unknown
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions?: string[] | null
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  sharingPricePkr: number
  quintPricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  vendorExternalRef: string | null
  isFeatured: boolean
  sortOrder: number
}

interface SlimMatrixPackageRow extends SlimHomePackageRow {
  supplierId: string | null
  isCuratedInStudio?: boolean
  hasCustomMarkup?: boolean
  visibilityMode?: VisibilityModeKey | null
  makkahOrSimilar?: boolean | null
  madinahOrSimilar?: boolean | null
  roomOccupancyRulesJson?: unknown
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  markupMode: MarkupMode | null
  markupValue: number | null
  multiHotelOptions: unknown
}

function buildPackageFlightEntries(params: {
  pkg: SlimMatrixPackageRow
  pkgDepartures: readonly SlimMatrixDepartureRow[]
  airline: SlimMatrixAirlineRow | null
  supplier: SlimMatrixSupplierRow | null
  syncPayload: RawSyncPackagePayloadShape | undefined
  cityById: ReadonlyMap<string, SlimMatrixCityRow>
  hotelById: ReadonlyMap<string, HotelEntry>
  hotelsByKey: Map<string, HotelEntry>
  lookup?: CanonicalHotelLookupMaps
  allowZeroDepartures?: boolean
}): InternalFlightEntry[] {
  const {
    pkg,
    pkgDepartures,
    airline,
    supplier,
    syncPayload,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
    allowZeroDepartures = false,
  } = params

  if (
    pkgDepartures.length === 0 &&
    pkg.packageMode !== "land_only" &&
    !allowZeroDepartures
  ) {
    return []
  }

  const markupMode: MarkupMode =
    pkg.markupMode ?? supplier?.umrahMarkupMode ?? "fixed_pkr"
  const markupValue = pkg.markupValue ?? supplier?.umrahMarkupValue ?? 0
  const commissionDeltaPkr = computeMatrixOptionCommissionDeltaPkr(
    supplier,
    syncPayload,
    pkg.packageMode
  )
  const supplierTier = normalizeSupplierTierRank(supplier?.supplierTier)
  const priorityRank = normalizeSupplierPriorityRank(supplier?.priorityRank)
  const visibilityMode = normalizeVisibilityMode(pkg.visibilityMode)
  const roomOccupancyRules = resolveSafeRoomOccupancyRules(
    pkg.roomOccupancyRulesJson
  )
  const safeGiftedInclusions = sanitizeCardGiftedInclusions(
    pkg.giftedInclusions,
    syncPayload?.giftedInclusions
  )
  const syncOutboundGlobal =
    syncPayload?.outboundFlight &&
    typeof syncPayload.outboundFlight === "object"
      ? (syncPayload.outboundFlight as RawOutboundFlightShape)
      : null
  const syncReturnGlobal =
    syncPayload?.returnFlight && typeof syncPayload.returnFlight === "object"
      ? (syncPayload.returnFlight as RawReturnFlightShape)
      : null
  const mealIncludedRaw = resolveFlightMealIncludedRaw(
    syncOutboundGlobal,
    pkg.inFlightMealIncluded
  )
  const leadStays =
    normalizePublicStayLegs(pkg.stayLegsJson) ??
    normalizePublicStayLegs(syncPayload?.stays)

  const resolveOptionMetaForDeparture = (
    dep: SlimMatrixDepartureRow | null
  ): OptionScopedPackageMeta => ({
    seatsRemaining: computeEffectiveDepartureSeatsRemaining(
      dep,
      pkg.packageMode
    ),
    includesVisa: pkg.includesVisa,
    includesTransport: pkg.includesTransport,
    includesZiyarat: pkg.includesZiyarat,
    giftedInclusions: safeGiftedInclusions,
    mealIncluded: mealIncludedRaw,
    hotelMealPlan: pkg.hotelMealPlan ?? "room_only",
    baggageAllowance: resolveAuthoritativeBaggageAllowance({
      depBaggageAllowance: dep?.baggageAllowance,
      outboundBaggageKg: dep?.outboundBaggageKg,
      returnBaggageKg: dep?.returnBaggageKg,
      syncOutboundBaggage: toTrimmedStringOrNull(syncOutboundGlobal?.baggage),
      syncReturnBaggage: toTrimmedStringOrNull(syncReturnGlobal?.baggage),
    }),
    roomOccupancyRules,
  })

  const multiOpts = parseMultiHotelOptionsJsonb(pkg.multiHotelOptions)
  const hasManualMultiOptions = multiOpts.length > 0

  const expandedSyncOptions =
    !hasManualMultiOptions && syncPayload
      ? expandVendorPayloadHotelOptions(syncPayload)
      : []
  const rawSyncOptions =
    expandedSyncOptions.length > 0
      ? (expandedSyncOptions as unknown as RawHotelOptionPayloadShape[])
      : null

  const buildLeadAndManualOptions = (
    depOverride?: SlimMatrixDepartureRow | null
  ): InternalMatrixOption[] => {
    const result: InternalMatrixOption[] = []
    const depId = depOverride?.id ?? null
    const makkahFromRel = pkg.makkahHotelId
      ? (hotelById.get(pkg.makkahHotelId) ?? null)
      : null
    const madinahFromRel = pkg.madinahHotelId
      ? (hotelById.get(pkg.madinahHotelId) ?? null)
      : null

    const syncMakkah =
      syncPayload?.makkahHotel && typeof syncPayload.makkahHotel === "object"
        ? (syncPayload.makkahHotel as RawHotelPayloadShape)
        : null
    const syncMadinah =
      syncPayload?.madinahHotel && typeof syncPayload.madinahHotel === "object"
        ? (syncPayload.madinahHotel as RawHotelPayloadShape)
        : null

    const makkahName =
      makkahFromRel?.name ??
      toTrimmedStringOrNull(pkg.makkahHotelNameSnapshot) ??
      toTrimmedStringOrNull(syncMakkah?.name) ??
      "Makkah Hotel"
    const makkahShuttle =
      makkahFromRel?.isShuttle ??
      Boolean(pkg.makkahIsShuttle || syncMakkah?.isShuttle === true)
    const makkahMeters =
      makkahFromRel?.distanceMeters ??
      pkg.makkahDistanceMeters ??
      (typeof syncMakkah?.distanceMeters === "number"
        ? Math.round(syncMakkah.distanceMeters)
        : null)
    const makkahStars =
      makkahFromRel?.stars ??
      normalizeHotelStarRating(pkg.makkahStars) ??
      normalizeHotelStarRating(
        typeof syncMakkah?.stars === "number" ? syncMakkah.stars : null
      )
    const makkahRoad =
      makkahFromRel?.road ?? toTrimmedStringOrNull(syncMakkah?.road)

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
        stars: makkahStars,
        distanceMeters: makkahMeters,
        road: makkahRoad,
        isShuttle: makkahShuttle,
        explicitHotelId: pkg.makkahHotelId,
        rawGoogleMapsUrl: toTrimmedStringOrNull(syncMakkah?.googleMapsUrl),
      },
      lookup
    )

    const madinahName =
      madinahFromRel?.name ??
      toTrimmedStringOrNull(pkg.madinahHotelNameSnapshot) ??
      toTrimmedStringOrNull(syncMadinah?.name)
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
              madinahFromRel?.stars ??
              normalizeHotelStarRating(pkg.madinahStars) ??
              normalizeHotelStarRating(
                typeof syncMadinah?.stars === "number"
                  ? syncMadinah.stars
                  : null
              ),
            distanceMeters:
              madinahFromRel?.distanceMeters ??
              pkg.madinahDistanceMeters ??
              (typeof syncMadinah?.distanceMeters === "number"
                ? Math.round(syncMadinah.distanceMeters)
                : null),
            road:
              madinahFromRel?.road ?? toTrimmedStringOrNull(syncMadinah?.road),
            isShuttle:
              madinahFromRel?.isShuttle ??
              Boolean(pkg.madinahIsShuttle || syncMadinah?.isShuttle === true),
            explicitHotelId: pkg.madinahHotelId,
            rawGoogleMapsUrl: toTrimmedStringOrNull(syncMadinah?.googleMapsUrl),
          },
          lookup
        )
      : null

    const sharingPricePkr = toNonNegInt(
      depOverride?.sharingPriceOverridePkr ?? pkg.sharingPricePkr
    )
    const quintPricePkr = toNonNegInt(
      depOverride?.quintPriceOverridePkr ?? pkg.quintPricePkr
    )
    const quadPricePkr = toNonNegInt(
      depOverride?.quadPriceOverridePkr ?? pkg.quadPricePkr
    )
    const triplePricePkr = toNonNegInt(
      depOverride?.triplePriceOverridePkr ?? pkg.triplePricePkr
    )
    const doublePricePkr = toNonNegInt(
      depOverride?.doublePriceOverridePkr ?? pkg.doublePricePkr
    )
    const childWithoutBedPricePkr = toNonNegInt(pkg.childWithoutBedPricePkr)
    const infantPricePkr = resolveLeadPackageInfantPricePkr(pkg)
    const optionMeta = resolveOptionMetaForDeparture(depOverride ?? null)

    const { lowestPositivePricePkr, lowestPositiveRoomType } =
      computeLowestOptionPrice({
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
      })

    const leadCode = buildOptionCode(pkg.id, pkg.vendorExternalRef ?? "base")
    const leadMakkahOrSimilar = Boolean(
      pkg.makkahOrSimilar === true ||
        syncMakkah?.orSimilar === true ||
        makkahCanonical.orSimilar
    )
    const leadMadinahOrSimilar = Boolean(
      madinahEntry &&
        (pkg.madinahOrSimilar === true ||
          syncMadinah?.orSimilar === true ||
          madinahCanonical?.orSimilar)
    )
    const leadOrSimilar = leadMakkahOrSimilar || leadMadinahOrSimilar
    result.push({
      publicDto: buildHydratedPublicOptionDto({
        optionCode: leadCode,
        title: madinahEntry
          ? `${makkahEntry.name} & ${madinahEntry.name}`
          : makkahEntry.name,
        makkahNights: pkg.makkahNights,
        madinahNights: pkg.madinahNights,
        makkahEntry,
        madinahEntry,
        orSimilar: leadOrSimilar,
        makkahOrSimilar: leadMakkahOrSimilar,
        madinahOrSimilar: leadMadinahOrSimilar,
        stays: leadStays,
        seatsRemaining: optionMeta.seatsRemaining,
        includesVisa: optionMeta.includesVisa,
        includesTransport: optionMeta.includesTransport,
        includesZiyarat: optionMeta.includesZiyarat,
        giftedInclusions: optionMeta.giftedInclusions,
        mealIncluded: optionMeta.mealIncluded,
        hotelMealPlan: optionMeta.hotelMealPlan ?? null,
        baggageAllowance: optionMeta.baggageAllowance,
        roomOccupancyRules: optionMeta.roomOccupancyRules,
        sourcePackageId: pkg.id,
        sourceDepartureId: depId,
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
        childWithoutBedPricePkr,
        infantPricePkr,
        lowestPositivePricePkr,
        lowestPositiveRoomType,
      }),
      legacyPkgCode: null,
      makkahHotelKey: makkahEntry.key,
      madinahHotelKey: madinahEntry?.key ?? null,
      netSharingPkr: pkg.netSharingPkr ?? null,
      netQuintPkr: pkg.netQuintPkr ?? null,
      netQuadPkr: pkg.netQuadPkr ?? null,
      netTriplePkr: pkg.netTriplePkr ?? null,
      netDoublePkr: pkg.netDoublePkr ?? null,
      netChildWithoutBedPkr: pkg.netChildWithoutBedPkr ?? null,
      netInfantPkr: pkg.netInfantPkr ?? null,
      searchTextLower: [
        makkahEntry.name,
        makkahEntry.road ?? "",
        madinahEntry?.name ?? "",
        madinahEntry?.road ?? "",
      ]
        .join(" ")
        .toLowerCase(),
    })

    for (let i = 0; i < multiOpts.length; i += 1) {
      const opt = multiOpts[i]!
      const mShuttle = Boolean(
        opt.makkahShuttle || /shuttle/i.test(opt.makkahDistance)
      )
      const mMeters = parseMetersFromDistanceLabel(opt.makkahDistance)
      const mKnown = hotelsByKey.get(
        `makkah::${opt.makkahHotelName.trim().toLowerCase()}`
      )
      const mCanonical = getMemoizedCanonicalHotel(
        "makkah",
        opt.makkahHotelName,
        lookup?.canonicalMemo
      )
      const mEntry = registerHotelEntry(
        hotelsByKey,
        {
          name: opt.makkahHotelName,
          city: "makkah",
          stars: mKnown?.stars ?? null,
          distanceMeters: mKnown?.distanceMeters ?? mMeters,
          road: mKnown?.road ?? null,
          isShuttle: mKnown?.isShuttle ?? mShuttle,
        },
        lookup
      )

      const dShuttle = Boolean(
        opt.madinahShuttle || /shuttle/i.test(opt.madinahDistance)
      )
      const dMeters = parseMetersFromDistanceLabel(opt.madinahDistance)
      const dKnown = opt.madinahHotelName
        ? hotelsByKey.get(
            `madinah::${opt.madinahHotelName.trim().toLowerCase()}`
          )
        : undefined
      const dCanonical = opt.madinahHotelName
        ? getMemoizedCanonicalHotel(
            "madinah",
            opt.madinahHotelName,
            lookup?.canonicalMemo
          )
        : null
      const dEntry = opt.madinahHotelName
        ? registerHotelEntry(
            hotelsByKey,
            {
              name: opt.madinahHotelName,
              city: "madinah",
              stars: dKnown?.stars ?? null,
              distanceMeters: dKnown?.distanceMeters ?? dMeters,
              road: dKnown?.road ?? null,
              isShuttle: dKnown?.isShuttle ?? dShuttle,
            },
            lookup
          )
        : null

      const optSharing = toNonNegInt(opt.sharingPricePkr)
      const optQuint = toNonNegInt(opt.quintPricePkr)
      const optQuad = toNonNegInt(opt.quadPricePkr)
      const optTriple = toNonNegInt(opt.triplePricePkr)
      const optDouble = toNonNegInt(opt.doublePricePkr)
      const optLowest = computeLowestOptionPrice({
        sharingPricePkr: optSharing,
        quintPricePkr: optQuint,
        quadPricePkr: optQuad,
        triplePricePkr: optTriple,
        doublePricePkr: optDouble,
      })

      const optCode = buildOptionCode(
        pkg.id,
        opt.vendorExternalRef || opt.pkgCode || `multi-${i}`
      )
      const optMakkahNights =
        typeof opt.makkahNights === "number" && opt.makkahNights >= 0
          ? Math.round(opt.makkahNights)
          : pkg.makkahNights
      const optMadinahNights =
        typeof opt.madinahNights === "number" && opt.madinahNights >= 0
          ? Math.round(opt.madinahNights)
          : pkg.madinahNights
      const optMakkahOrSimilar = Boolean(
        opt.makkahOrSimilar === true || mCanonical.orSimilar
      )
      const optMadinahOrSimilar = Boolean(
        dEntry && (opt.madinahOrSimilar === true || dCanonical?.orSimilar)
      )
      const optCwbPricePkr =
        typeof opt.childWithoutBedPricePkr === "number" &&
        Number.isFinite(opt.childWithoutBedPricePkr)
          ? toNonNegInt(opt.childWithoutBedPricePkr)
          : childWithoutBedPricePkr
      const optInfantPricePkr =
        typeof opt.infantPricePkr === "number" &&
        Number.isFinite(opt.infantPricePkr)
          ? toNonNegInt(opt.infantPricePkr)
          : infantPricePkr
      const optStays = resolveInheritedOptionStays({
        rawStays: normalizePublicStayLegs(opt.stays),
        leadStays,
        makkahEntry: mEntry,
        madinahEntry: dEntry,
        makkahNights: optMakkahNights,
        madinahNights: optMadinahNights,
        makkahOrSimilar: optMakkahOrSimilar,
        madinahOrSimilar: optMadinahOrSimilar,
      })
      result.push({
        publicDto: buildHydratedPublicOptionDto({
          optionCode: optCode,
          title: dEntry ? `${mEntry.name} & ${dEntry.name}` : mEntry.name,
          makkahNights: optMakkahNights,
          madinahNights: optMadinahNights,
          makkahEntry: mEntry,
          madinahEntry: dEntry,
          makkahDistanceLabel: opt.makkahDistance || undefined,
          madinahDistanceLabel: opt.madinahDistance || null,
          orSimilar: Boolean(optMakkahOrSimilar || optMadinahOrSimilar),
          makkahOrSimilar: optMakkahOrSimilar,
          madinahOrSimilar: optMadinahOrSimilar,
          stays: optStays,
          seatsRemaining: optionMeta.seatsRemaining,
          includesVisa: optionMeta.includesVisa,
          includesTransport: optionMeta.includesTransport,
          includesZiyarat: optionMeta.includesZiyarat,
          giftedInclusions: optionMeta.giftedInclusions,
          mealIncluded: optionMeta.mealIncluded,
          hotelMealPlan: optionMeta.hotelMealPlan ?? null,
          baggageAllowance: optionMeta.baggageAllowance,
          roomOccupancyRules: optionMeta.roomOccupancyRules,
          sourcePackageId: pkg.id,
          sourceDepartureId: depId,
          sharingPricePkr: optSharing,
          quintPricePkr: optQuint,
          quadPricePkr: optQuad,
          triplePricePkr: optTriple,
          doublePricePkr: optDouble,
          childWithoutBedPricePkr: optCwbPricePkr,
          infantPricePkr: optInfantPricePkr,
          lowestPositivePricePkr: optLowest.lowestPositivePricePkr,
          lowestPositiveRoomType: optLowest.lowestPositiveRoomType,
        }),
        legacyPkgCode: opt.pkgCode,
        aliases: [opt.vendorExternalRef, opt.label].filter((v): v is string =>
          Boolean(v && v.trim())
        ),
        makkahHotelKey: mEntry.key,
        madinahHotelKey: dEntry?.key ?? null,
        netSharingPkr: opt.netSharingPkr ?? null,
        netQuintPkr: opt.netQuintPkr ?? null,
        netQuadPkr: opt.netQuadPkr ?? null,
        netTriplePkr: opt.netTriplePkr ?? null,
        netDoublePkr: opt.netDoublePkr ?? null,
        netChildWithoutBedPkr:
          opt.netChildWithoutBedPkr !== undefined
            ? opt.netChildWithoutBedPkr
            : (pkg.netChildWithoutBedPkr ?? null),
        netInfantPkr:
          opt.netInfantPkr !== undefined
            ? opt.netInfantPkr
            : (pkg.netInfantPkr ?? null),
        searchTextLower: [
          mEntry.name,
          mEntry.road ?? "",
          dEntry?.name ?? "",
          dEntry?.road ?? "",
        ]
          .join(" ")
          .toLowerCase(),
      })
    }

    return result
  }

  let sharedSyncMatrixOptions: InternalMatrixOption[] | null = null
  if (rawSyncOptions) {
    const built: InternalMatrixOption[] = []
    const seenCodes = new Set<string>()
    const initialDep = pkgDepartures[0] ?? null
    const initialOptionMeta = resolveOptionMetaForDeparture(initialDep)
    const leadFallbackInfantPkr = resolveLeadPackageInfantPricePkr(pkg)
    const supplierCwbMarkup = pkg.hasCustomMarkup
      ? null
      : (supplier?.cwbMarkupValue ?? null)
    const supplierInfantMarkup: SupplierInfantMarkupOverride | undefined =
      pkg.hasCustomMarkup
        ? undefined
        : {
            mode: supplier?.infantMarkupMode,
            value: supplier?.infantMarkupValue,
          }
    for (let i = 0; i < rawSyncOptions.length; i += 1) {
      const parsedOpt = buildOptionFromSyncPayload(
        pkg.id,
        initialDep?.id ?? null,
        i,
        rawSyncOptions[i]!,
        pkg.makkahNights,
        pkg.madinahNights,
        markupMode,
        markupValue,
        leadFallbackInfantPkr,
        hotelsByKey,
        lookup,
        commissionDeltaPkr,
        initialOptionMeta,
        supplierCwbMarkup,
        supplierInfantMarkup,
        leadStays
      )
      if (!parsedOpt || seenCodes.has(parsedOpt.publicDto.optionCode)) {
        continue
      }
      seenCodes.add(parsedOpt.publicDto.optionCode)
      built.push(parsedOpt)
    }
    if (built.length > 0) {
      sharedSyncMatrixOptions = built
    }
  }

  const entries: InternalFlightEntry[] = []
  const isCurated = Boolean(pkg.isCuratedInStudio) || !pkg.vendorExternalRef

  const buildEntry = (
    dep: SlimMatrixDepartureRow | null,
    entryOptions: InternalMatrixOption[]
  ): void => {
    if (entryOptions.length === 0) return

    const depCity = dep ? (cityById.get(dep.departureCityId) ?? null) : null
    const syncOutbound =
      syncPayload?.outboundFlight &&
      typeof syncPayload.outboundFlight === "object"
        ? (syncPayload.outboundFlight as RawOutboundFlightShape)
        : null
    const syncReturn =
      syncPayload?.returnFlight && typeof syncPayload.returnFlight === "object"
        ? (syncPayload.returnFlight as RawReturnFlightShape)
        : null

    const gatewayCode =
      pkg.packageMode === "land_only" && !depCity
        ? "KSA"
        : (
            depCity?.airportCode ??
            toTrimmedStringOrNull(syncPayload?.gatewayCode) ??
            "LHE"
          ).toUpperCase()

    const gatewayCityInfo = resolveAnyPakistanGatewayCity(gatewayCode)
    const gatewayCityName =
      pkg.packageMode === "land_only" && !depCity
        ? "Land-Only (Flexible Arrival)"
        : (gatewayCityInfo?.cityName ?? depCity?.cityName ?? gatewayCode)

    const arrivalAirportCode =
      toTrimmedStringOrNull(dep?.arrivalAirportCode)?.toUpperCase() ??
      toTrimmedStringOrNull(syncPayload?.arrivalAirportCode)?.toUpperCase() ??
      (pkg.packageMode === "land_only" ? null : "JED")
    const returnAirportCode =
      toTrimmedStringOrNull(syncPayload?.returnAirportCode)?.toUpperCase() ??
      arrivalAirportCode

    const routingInfo = resolveDepartureRoutingAndStops({
      packageMode: pkg.packageMode,
      gatewayCode,
      arrivalAirportCode,
      isRoundTrip: Boolean(
        dep?.returnDate ||
          dep?.returnFlightNumber ||
          syncReturn?.departureDate ||
          syncReturn?.flightNumber
      ),
      dep,
      syncOutbound,
      syncSectorSummary: toTrimmedStringOrNull(syncPayload?.sectorSummary),
      airlineIsDirectAvailable: airline?.isDirectAvailable,
    })
    const sectorSummary = routingInfo.sectorSummary
    const entryCitySequence = inferCitySequenceFromStays(
      leadStays ?? entryOptions[0]?.publicDto.stays,
      arrivalAirportCode
    )

    const outboundDepartureTime =
      toTrimmedStringOrNull(dep?.outboundTime) ??
      toTrimmedStringOrNull(syncOutbound?.departureTime) ??
      /\b(\d{1,2}:\d{2})\b/.exec(dep?.flightScheduleSummary ?? "")?.[1] ??
      null
    const outboundArrivalTime =
      toTrimmedStringOrNull(dep?.outboundArrivalTime) ??
      toTrimmedStringOrNull(syncOutbound?.arrivalTime)
    const returnDepartureTime =
      toTrimmedStringOrNull(dep?.returnTime) ??
      toTrimmedStringOrNull(syncReturn?.departureTime)
    const returnArrivalTime =
      toTrimmedStringOrNull(dep?.returnArrivalTime) ??
      toTrimmedStringOrNull(syncReturn?.arrivalTime)

    const optionByCode = new Map<string, InternalMatrixOption>()
    let defaultLowestPkr: number | null = null
    for (const opt of entryOptions) {
      const p = opt.publicDto.lowestPositivePricePkr
      if (p !== null && p > 0 && (defaultLowestPkr === null || p < defaultLowestPkr)) {
        defaultLowestPkr = p
      }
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
    }

    // Legacy "LEAD-OPTION" / "lead" codes are accepted ONLY for the sole base fallback
    // option on a non-matrix manual package (never silently swapping hotels on a matrix package).
    const isSoleBaseFallbackPackage =
      sharedSyncMatrixOptions === null &&
      multiOpts.length === 0 &&
      entryOptions.length === 1
    if (isSoleBaseFallbackPackage) {
      const soleBaseOpt = entryOptions[0]!
      const baseCode = buildOptionCode(pkg.id, "base")
      if (!optionByCode.has(baseCode)) {
        optionByCode.set(baseCode, soleBaseOpt)
      }
      if (!pkg.vendorExternalRef) {
        if (!optionByCode.has("LEAD-OPTION")) {
          optionByCode.set("LEAD-OPTION", soleBaseOpt)
        }
        if (!optionByCode.has("lead")) {
          optionByCode.set("lead", soleBaseOpt)
        }
        const legacyLeadHash = buildOptionCode(pkg.id, "lead")
        if (!optionByCode.has(legacyLeadHash)) {
          optionByCode.set(legacyLeadHash, soleBaseOpt)
        }
      }
    }

    const seatsRemaining = computeEffectiveDepartureSeatsRemaining(
      dep,
      pkg.packageMode
    )
    const totalSeats = dep ? dep.totalSeats : pkg.packageMode === "land_only" ? 50 : 0
    const departureStatus: PublicFlightGroupCardDto["departureStatus"] = dep
      ? dep.status === "closed"
        ? "sold_out"
        : dep.status
      : pkg.packageMode === "land_only"
        ? "land_only"
        : "sold_out"

    const safeBatchCode = dep?.batchCode
      ? maskPublicVendorCode(dep.batchCode) || null
      : null

    const fallbackAirlineNameRaw =
      pkg.packageMode === "land_only"
        ? null
        : toTrimmedStringOrNull(syncPayload?.airlineName)
    const safeFallbackAirlineName = fallbackAirlineNameRaw
      ? sanitizeVendorFreeText(fallbackAirlineNameRaw) || fallbackAirlineNameRaw
      : null

    const outboundFlightNumber =
      dep?.outboundFlightNumber ??
      toTrimmedStringOrNull(syncOutbound?.flightNumber)
    const outboundDate =
      dep?.departureDate ?? toTrimmedStringOrNull(syncOutbound?.departureDate)
    const returnFlightNumber =
      dep?.returnFlightNumber ??
      toTrimmedStringOrNull(syncReturn?.flightNumber)
    const returnDate =
      dep?.returnDate ?? toTrimmedStringOrNull(syncReturn?.departureDate)

    const airlineIataCodeResolved =
      airline?.iataCode ??
      (pkg.packageMode === "land_only"
        ? null
        : toTrimmedStringOrNull(syncPayload?.airlineIataCode))
    const canonicalFlightKey = computeCanonicalFlightKey({
      packageMode: pkg.packageMode,
      gatewayCode,
      arrivalAirportCode,
      outboundDate,
      returnDate,
      airlineIataCode: airlineIataCodeResolved,
      outboundFlightNumber,
      returnFlightNumber,
      stopsCount: dep?.stopsCount ?? 0,
      viaAirportCode: dep?.viaAirportCode ?? null,
    })
    const baggageAllowance = resolveAuthoritativeBaggageAllowance({
      depBaggageAllowance: dep?.baggageAllowance,
      outboundBaggageKg: dep?.outboundBaggageKg,
      returnBaggageKg: dep?.returnBaggageKg,
      syncOutboundBaggage: toTrimmedStringOrNull(syncOutbound?.baggage),
      syncReturnBaggage: toTrimmedStringOrNull(syncReturn?.baggage),
    })
    const entryMealIncludedRaw = resolveFlightMealIncludedRaw(
      syncOutbound,
      pkg.inFlightMealIncluded
    )
    const defaultLowestNetPkr = computeLowestOptionNetPkr(entryOptions)

    entries.push({
      cardBase: {
        packageId: pkg.id,
        departureId: dep?.id ?? null,
        slug: pkg.slug,
        batchCode: safeBatchCode,
        title: sanitizeVendorFreeText(pkg.title) || pkg.title,
        tier: pkg.tier,
        packageMode: pkg.packageMode,
        durationDays: pkg.durationDays,
        makkahNights: pkg.makkahNights,
        madinahNights: pkg.madinahNights,
        gatewayCode,
        gatewayCityName,
        arrivalAirportCode,
        returnAirportCode,
        sectorSummary,
        airlineName: airline?.name ?? safeFallbackAirlineName,
        airlineIataCode: airlineIataCodeResolved,
        airlineLogoUrl: airline?.logoUrl ?? null,
        outboundFlightNumber,
        outboundDate,
        outboundDepartureTime,
        outboundArrivalTime,
        outboundTimeWindow: classifyTimeWindow(outboundDepartureTime),
        outboundArrivesNextDay:
          dep?.outboundArrivesNextDay === true ||
          syncOutbound?.arrivesNextDay === true,
        returnFlightNumber,
        returnDate,
        returnDepartureTime,
        returnArrivalTime,
        returnArrivesNextDay:
          dep?.returnArrivesNextDay === true ||
          syncReturn?.arrivesNextDay === true,
        baggageAllowance,
        mealIncluded: entryMealIncludedRaw,
        isDirect: routingInfo.isDirect,
        stopsCount: routingInfo.stopsCount,
        viaAirportCode: routingInfo.viaAirportCode,
        segments: routingInfo.segments,
        seatsPlus: dep?.seatsPlus === true,
        citySequence: entryCitySequence,
        seatsRemaining,
        totalSeats,
        departureStatus,
        includesVisa: pkg.includesVisa,
        includesTransport: pkg.includesTransport,
        includesZiyarat: pkg.includesZiyarat,
        giftedInclusions: safeGiftedInclusions,
        ...(canonicalFlightKey ? { canonicalFlightKey } : {}),
        contributingPackageIds: [pkg.id],
        totalOptionsCount: entryOptions.length,
        infantPricePkr: resolveLeadPackageInfantPricePkr(pkg),
        isFeatured: pkg.isFeatured,
      },
      supplierId: pkg.supplierId ?? null,
      supplierTier,
      priorityRank,
      visibilityMode,
      roomOccupancyRules,
      mealIncludedRaw: entryMealIncludedRaw,
      airlineId: pkg.airlineId ?? null,
      departureCityId: dep?.departureCityId ?? null,
      isCurated,
      sortOrder: pkg.sortOrder,
      defaultLowestPkr,
      defaultLowestNetPkr,
      options: entryOptions,
      optionByCode,
    })
  }

  if (pkgDepartures.length > 0) {
    for (let dIdx = 0; dIdx < pkgDepartures.length; dIdx += 1) {
      const dep = pkgDepartures[dIdx]!
      const depMeta = resolveOptionMetaForDeparture(dep)
      const entryOptions = sharedSyncMatrixOptions
        ? dIdx === 0
          ? sharedSyncMatrixOptions
          : sharedSyncMatrixOptions.map((o) => ({
              ...o,
              publicDto: {
                ...o.publicDto,
                sourceDepartureId: dep.id,
                seatsRemaining: depMeta.seatsRemaining,
                mealIncluded: depMeta.mealIncluded,
                baggageAllowance: depMeta.baggageAllowance,
              },
            }))
        : buildLeadAndManualOptions(dep)
      buildEntry(dep, entryOptions)
    }
  } else if (pkg.packageMode === "land_only" || allowZeroDepartures) {
    const entryOptions =
      sharedSyncMatrixOptions ?? buildLeadAndManualOptions(null)
    buildEntry(null, entryOptions)
  }

  return entries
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
    optionCode: buildOptionCode(opt.packageId, opt.rawRef),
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

function buildBoardOptionsFromCompactSync(params: {
  packageId: string
  departureId: string | null
  syncPayload: RawSyncPackagePayloadShape
  fallbackMakkahNights: number
  fallbackMadinahNights: number
  markupMode: MarkupMode
  markupValue: number
  fallbackInfantPkr: number
  hotelsByKey: Map<string, HotelEntry>
  lookup?: CanonicalHotelLookupMaps
  commissionDeltaPkr?: number
  optionMeta: OptionScopedPackageMeta
  cwbMarkupValue?: number | null
  infantMarkup?: SupplierInfantMarkupOverride
  leadStays?: PublicFlightHotelStayLegDto[]
}): { options: BoardMatrixOption[]; totalDeclaredCount: number } | null {
  const {
    packageId,
    departureId,
    syncPayload,
    fallbackMakkahNights,
    fallbackMadinahNights,
    markupMode,
    markupValue,
    fallbackInfantPkr,
    hotelsByKey,
    lookup,
    commissionDeltaPkr = 0,
    optionMeta,
    cwbMarkupValue,
    infantMarkup,
    leadStays,
  } = params

  if (
    Array.isArray(syncPayload.compactHotels) &&
    Array.isArray(syncPayload.compactOptions) &&
    syncPayload.compactOptions.length > 0
  ) {
    const rawHotels = syncPayload.compactHotels as CompactHotelTuple[]
    const rawTuples = syncPayload.compactOptions as CompactHotelOptionTuple[]
    const makkahDict = new Map<number, { entry: HotelEntry; orSimilar: boolean }>()
    const madinahDict = new Map<number, { entry: HotelEntry; orSimilar: boolean }>()

    const resolveDictHotel = (
      idx: number,
      city: "makkah" | "madinah"
    ): { entry: HotelEntry; orSimilar: boolean } | null => {
      if (idx < 0 || idx >= rawHotels.length) return null
      const targetMap = city === "makkah" ? makkahDict : madinahDict
      const hit = targetMap.get(idx)
      if (hit) return hit

      const tuple = rawHotels[idx]
      if (!Array.isArray(tuple) || typeof tuple[0] !== "string") return null
      const name = tuple[0].trim()
      if (!name) return null
      const stars = normalizeHotelStarRating(
        typeof tuple[1] === "number" ? tuple[1] : null
      )
      const distanceMeters =
        typeof tuple[2] === "number" && Number.isFinite(tuple[2])
          ? Math.max(0, Math.round(tuple[2]))
          : null
      const isShuttle = tuple[3] === 1
      const road = typeof tuple[4] === "string" ? tuple[4].trim() || null : null
      const explicitOrSimilar = tuple[5] === 1
      const rawGoogleMapsUrl =
        typeof tuple[6] === "string" ? tuple[6].trim() || null : null
      const canonical = getMemoizedCanonicalHotel(
        city,
        name,
        lookup?.canonicalMemo
      )
      const entry = registerHotelEntry(
        hotelsByKey,
        {
          name,
          city,
          stars,
          distanceMeters,
          road,
          isShuttle,
          rawGoogleMapsUrl,
        },
        lookup
      )
      const wrapped = {
        entry,
        orSimilar: explicitOrSimilar || canonical.orSimilar,
      }
      targetMap.set(idx, wrapped)
      return wrapped
    }

    const built: BoardMatrixOption[] = []
    const seenRefs = new Set<string>()
    for (let i = 0; i < rawTuples.length; i += 1) {
      const tuple = rawTuples[i]
      if (!Array.isArray(tuple) || tuple.length < 12) continue
      const makkahResolved = resolveDictHotel(tuple[1], "makkah")
      if (!makkahResolved) continue
      const madinahResolved =
        tuple[2] >= 0 ? resolveDictHotel(tuple[2], "madinah") : null

      const rawRef =
        typeof tuple[0] === "string" && tuple[0].trim()
          ? tuple[0].trim()
          : `opt-${i}`
      if (seenRefs.has(rawRef)) continue
      seenRefs.add(rawRef)

      const netSharingPkr = adjustMatrixBedNetPkr(
        toPositiveIntOrNull(tuple[5]),
        commissionDeltaPkr
      )
      const netQuintPkr = adjustMatrixBedNetPkr(
        toPositiveIntOrNull(tuple[6]),
        commissionDeltaPkr
      )
      const netQuadPkr = adjustMatrixBedNetPkr(
        toPositiveIntOrNull(tuple[7]),
        commissionDeltaPkr
      )
      const netTriplePkr = adjustMatrixBedNetPkr(
        toPositiveIntOrNull(tuple[8]),
        commissionDeltaPkr
      )
      const netDoublePkr = adjustMatrixBedNetPkr(
        toPositiveIntOrNull(tuple[9]),
        commissionDeltaPkr
      )
      const sharingPricePkr = computeVendorRetailPricePkr(
        netSharingPkr,
        markupMode,
        markupValue
      )
      const quintPricePkr = computeVendorRetailPricePkr(
        netQuintPkr,
        markupMode,
        markupValue
      )
      const quadPricePkr = computeVendorRetailPricePkr(
        netQuadPkr,
        markupMode,
        markupValue
      )
      const triplePricePkr = computeVendorRetailPricePkr(
        netTriplePkr,
        markupMode,
        markupValue
      )
      const doublePricePkr = computeVendorRetailPricePkr(
        netDoublePkr,
        markupMode,
        markupValue
      )
      const childWithoutBedPricePkr = computeVendorCwbRetailPricePkr(
        toPositiveIntOrNull(tuple[10]),
        markupMode,
        markupValue,
        cwbMarkupValue
      )
      const netInfant = toPositiveIntOrNull(tuple[11])
      const infantPricePkr =
        netInfant !== null && netInfant > 0
          ? computeVendorInfantRetailPricePkr(
              netInfant,
              markupMode,
              markupValue,
              infantMarkup
            )
          : fallbackInfantPkr

      const { lowestPositivePricePkr, lowestPositiveRoomType } =
        computeLowestOptionPrice({
          sharingPricePkr,
          quintPricePkr,
          quadPricePkr,
          triplePricePkr,
          doublePricePkr,
        })
      const makkahOrSimilar = makkahResolved.orSimilar
      const madinahOrSimilar = Boolean(madinahResolved?.orSimilar)
      const optMakkahNights =
        typeof tuple[3] === "number" && tuple[3] >= 0
          ? Math.round(tuple[3])
          : fallbackMakkahNights
      const optMadinahNights =
        typeof tuple[4] === "number" && tuple[4] >= 0
          ? Math.round(tuple[4])
          : fallbackMadinahNights
      const stays = resolveInheritedOptionStays({
        rawStays: normalizePublicStayLegs(tuple[13]),
        leadStays,
        makkahEntry: makkahResolved.entry,
        madinahEntry: madinahResolved?.entry ?? null,
        makkahNights: optMakkahNights,
        madinahNights: optMadinahNights,
        makkahOrSimilar,
        madinahOrSimilar,
      })

      built.push({
        packageId,
        departureId,
        rawRef,
        makkah: makkahResolved.entry,
        madinah: madinahResolved?.entry ?? null,
        makkahNights: optMakkahNights,
        madinahNights: optMadinahNights,
        orSimilar: makkahOrSimilar || madinahOrSimilar,
        makkahOrSimilar,
        madinahOrSimilar,
        ...(stays ? { stays } : {}),
        seatsRemaining: optionMeta.seatsRemaining,
        includesVisa: optionMeta.includesVisa,
        includesTransport: optionMeta.includesTransport,
        includesZiyarat: optionMeta.includesZiyarat,
        giftedInclusions: optionMeta.giftedInclusions,
        mealIncluded: optionMeta.mealIncluded,
        hotelMealPlan: optionMeta.hotelMealPlan ?? null,
        baggageAllowance: optionMeta.baggageAllowance,
        roomOccupancyRules: optionMeta.roomOccupancyRules,
        netSharingPkr,
        netQuintPkr,
        netQuadPkr,
        netTriplePkr,
        netDoublePkr,
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
        childWithoutBedPricePkr,
        infantPricePkr,
        lowestPositivePricePkr,
        lowestPositiveRoomType,
      })
    }

    if (built.length === 0) return null
    const declaredCount =
      typeof syncPayload.hotelOptionsCount === "number" &&
      Number.isFinite(syncPayload.hotelOptionsCount) &&
      syncPayload.hotelOptionsCount > built.length
        ? Math.round(syncPayload.hotelOptionsCount)
        : built.length

    return {
      options: capBoardOptionsPreservingUniqueHotels(
        built,
        MAX_BOARD_OPTIONS_PER_FLIGHT
      ),
      totalDeclaredCount: declaredCount,
    }
  }

  const expanded = expandVendorPayloadHotelOptions(syncPayload)
  if (expanded.length === 0) return null

  const built: BoardMatrixOption[] = []
  const seenRefs = new Set<string>()
  for (let i = 0; i < expanded.length; i += 1) {
    const rawOpt = expanded[i]!
    const rawMakkah = rawOpt.makkahHotel
    if (
      !rawMakkah ||
      typeof rawMakkah.name !== "string" ||
      !rawMakkah.name.trim()
    ) {
      continue
    }
    const rawRef = toTrimmedStringOrNull(rawOpt.optionRef) ?? `opt-${i}`
    if (seenRefs.has(rawRef)) continue
    seenRefs.add(rawRef)

    const mCanonical = getMemoizedCanonicalHotel(
      "makkah",
      rawMakkah.name,
      lookup?.canonicalMemo
    )
    const makkah = registerHotelEntry(
      hotelsByKey,
      {
        name: rawMakkah.name,
        city: "makkah",
        stars: normalizeHotelStarRating(rawMakkah.stars),
        distanceMeters:
          typeof rawMakkah.distanceMeters === "number" &&
          Number.isFinite(rawMakkah.distanceMeters)
            ? Math.max(0, Math.round(rawMakkah.distanceMeters))
            : null,
        road: rawMakkah.road ?? null,
        isShuttle: rawMakkah.isShuttle === true,
        rawGoogleMapsUrl: rawMakkah.googleMapsUrl ?? null,
      },
      lookup
    )

    const rawMadinah = rawOpt.madinahHotel
    const dCanonical =
      rawMadinah && typeof rawMadinah.name === "string" && rawMadinah.name.trim()
        ? getMemoizedCanonicalHotel(
            "madinah",
            rawMadinah.name,
            lookup?.canonicalMemo
          )
        : null
    const madinah =
      rawMadinah &&
      typeof rawMadinah.name === "string" &&
      rawMadinah.name.trim()
        ? registerHotelEntry(
            hotelsByKey,
            {
              name: rawMadinah.name,
              city: "madinah",
              stars: normalizeHotelStarRating(rawMadinah.stars),
              distanceMeters:
                typeof rawMadinah.distanceMeters === "number" &&
                Number.isFinite(rawMadinah.distanceMeters)
                  ? Math.max(0, Math.round(rawMadinah.distanceMeters))
                  : null,
              road: rawMadinah.road ?? null,
              isShuttle: rawMadinah.isShuttle === true,
              rawGoogleMapsUrl: rawMadinah.googleMapsUrl ?? null,
            },
            lookup
          )
        : null

    const netObj = rawOpt.trueNetPkr
    const netSharingPkr = adjustMatrixBedNetPkr(
      toPositiveIntOrNull(netObj.sharing),
      commissionDeltaPkr
    )
    const netQuintPkr = adjustMatrixBedNetPkr(
      toPositiveIntOrNull(netObj.quint),
      commissionDeltaPkr
    )
    const netQuadPkr = adjustMatrixBedNetPkr(
      toPositiveIntOrNull(netObj.quad),
      commissionDeltaPkr
    )
    const netTriplePkr = adjustMatrixBedNetPkr(
      toPositiveIntOrNull(netObj.triple),
      commissionDeltaPkr
    )
    const netDoublePkr = adjustMatrixBedNetPkr(
      toPositiveIntOrNull(netObj.double),
      commissionDeltaPkr
    )
    const sharingPricePkr = computeVendorRetailPricePkr(
      netSharingPkr,
      markupMode,
      markupValue
    )
    const quintPricePkr = computeVendorRetailPricePkr(
      netQuintPkr,
      markupMode,
      markupValue
    )
    const quadPricePkr = computeVendorRetailPricePkr(
      netQuadPkr,
      markupMode,
      markupValue
    )
    const triplePricePkr = computeVendorRetailPricePkr(
      netTriplePkr,
      markupMode,
      markupValue
    )
    const doublePricePkr = computeVendorRetailPricePkr(
      netDoublePkr,
      markupMode,
      markupValue
    )
    const childWithoutBedPricePkr = computeVendorCwbRetailPricePkr(
      toPositiveIntOrNull(netObj.childWithoutBed),
      markupMode,
      markupValue,
      cwbMarkupValue
    )
    const netInfant = toPositiveIntOrNull(netObj.infant)
    const infantPricePkr =
      netInfant !== null && netInfant > 0
        ? computeVendorInfantRetailPricePkr(
            netInfant,
            markupMode,
            markupValue,
            infantMarkup
          )
        : fallbackInfantPkr

    const { lowestPositivePricePkr, lowestPositiveRoomType } =
      computeLowestOptionPrice({
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
      })
    const makkahOrSimilar = Boolean(
      rawMakkah.orSimilar === true || mCanonical.orSimilar
    )
    const madinahOrSimilar = Boolean(
      rawMadinah && (rawMadinah.orSimilar === true || dCanonical?.orSimilar)
    )
    const optMakkahNights =
      typeof rawOpt.makkahNights === "number" && rawOpt.makkahNights >= 0
        ? Math.round(rawOpt.makkahNights)
        : fallbackMakkahNights
    const optMadinahNights =
      typeof rawOpt.madinahNights === "number" && rawOpt.madinahNights >= 0
        ? Math.round(rawOpt.madinahNights)
        : fallbackMadinahNights
    const stays = resolveInheritedOptionStays({
      rawStays: normalizePublicStayLegs(rawOpt.stays),
      leadStays,
      makkahEntry: makkah,
      madinahEntry: madinah,
      makkahNights: optMakkahNights,
      madinahNights: optMadinahNights,
      makkahOrSimilar,
      madinahOrSimilar,
    })

    built.push({
      packageId,
      departureId,
      rawRef,
      makkah,
      madinah,
      makkahNights: optMakkahNights,
      madinahNights: optMadinahNights,
      orSimilar: makkahOrSimilar || madinahOrSimilar,
      makkahOrSimilar,
      madinahOrSimilar,
      ...(stays ? { stays } : {}),
      seatsRemaining: optionMeta.seatsRemaining,
      includesVisa: optionMeta.includesVisa,
      includesTransport: optionMeta.includesTransport,
      includesZiyarat: optionMeta.includesZiyarat,
      giftedInclusions: optionMeta.giftedInclusions,
      mealIncluded: optionMeta.mealIncluded,
      hotelMealPlan: optionMeta.hotelMealPlan ?? null,
      baggageAllowance: optionMeta.baggageAllowance,
      roomOccupancyRules: optionMeta.roomOccupancyRules,
      netSharingPkr,
      netQuintPkr,
      netQuadPkr,
      netTriplePkr,
      netDoublePkr,
      sharingPricePkr,
      quintPricePkr,
      quadPricePkr,
      triplePricePkr,
      doublePricePkr,
      childWithoutBedPricePkr,
      infantPricePkr,
      lowestPositivePricePkr,
      lowestPositiveRoomType,
    })
  }

  if (built.length === 0) return null
  const declaredCount =
    typeof syncPayload.hotelOptionsCount === "number" &&
    Number.isFinite(syncPayload.hotelOptionsCount) &&
    syncPayload.hotelOptionsCount > built.length
      ? Math.round(syncPayload.hotelOptionsCount)
      : built.length

  return {
    options: capBoardOptionsPreservingUniqueHotels(
      built,
      MAX_BOARD_OPTIONS_PER_FLIGHT
    ),
    totalDeclaredCount: declaredCount,
  }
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

function buildBoardPackageFlightEntries(params: {
  pkg: SlimMatrixPackageRow
  pkgDepartures: readonly SlimMatrixDepartureRow[]
  airline: SlimMatrixAirlineRow | null
  supplier: SlimMatrixSupplierRow | null
  syncPayload: RawSyncPackagePayloadShape | undefined
  cityById: ReadonlyMap<string, SlimMatrixCityRow>
  hotelById: ReadonlyMap<string, HotelEntry>
  hotelsByKey: Map<string, HotelEntry>
  lookup?: CanonicalHotelLookupMaps
}): BoardFlightEntry[] {
  const {
    pkg,
    pkgDepartures,
    airline,
    supplier,
    syncPayload,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
  } = params

  if (pkgDepartures.length === 0 && pkg.packageMode !== "land_only") {
    return []
  }

  const markupMode: MarkupMode =
    pkg.markupMode ?? supplier?.umrahMarkupMode ?? "fixed_pkr"
  const markupValue = pkg.markupValue ?? supplier?.umrahMarkupValue ?? 0
  const commissionDeltaPkr = computeMatrixOptionCommissionDeltaPkr(
    supplier,
    syncPayload,
    pkg.packageMode
  )
  const supplierTier = normalizeSupplierTierRank(supplier?.supplierTier)
  const priorityRank = normalizeSupplierPriorityRank(supplier?.priorityRank)
  const visibilityMode = normalizeVisibilityMode(pkg.visibilityMode)
  const roomOccupancyRules = resolveSafeRoomOccupancyRules(
    pkg.roomOccupancyRulesJson
  )
  const safeGiftedInclusions = sanitizeCardGiftedInclusions(
    pkg.giftedInclusions,
    syncPayload?.giftedInclusions
  )
  const syncOutboundGlobal =
    syncPayload?.outboundFlight &&
    typeof syncPayload.outboundFlight === "object"
      ? (syncPayload.outboundFlight as RawOutboundFlightShape)
      : null
  const syncReturnGlobal =
    syncPayload?.returnFlight && typeof syncPayload.returnFlight === "object"
      ? (syncPayload.returnFlight as RawReturnFlightShape)
      : null
  const mealIncludedRaw = resolveFlightMealIncludedRaw(
    syncOutboundGlobal,
    pkg.inFlightMealIncluded
  )
  const leadStays =
    normalizePublicStayLegs(pkg.stayLegsJson) ??
    normalizePublicStayLegs(syncPayload?.stays)

  const resolveOptionMetaForDeparture = (
    dep: SlimMatrixDepartureRow | null
  ): OptionScopedPackageMeta => ({
    seatsRemaining: computeEffectiveDepartureSeatsRemaining(
      dep,
      pkg.packageMode
    ),
    includesVisa: pkg.includesVisa,
    includesTransport: pkg.includesTransport,
    includesZiyarat: pkg.includesZiyarat,
    giftedInclusions: safeGiftedInclusions,
    mealIncluded: mealIncludedRaw,
    hotelMealPlan: pkg.hotelMealPlan ?? "room_only",
    baggageAllowance: resolveAuthoritativeBaggageAllowance({
      depBaggageAllowance: dep?.baggageAllowance,
      outboundBaggageKg: dep?.outboundBaggageKg,
      returnBaggageKg: dep?.returnBaggageKg,
      syncOutboundBaggage: toTrimmedStringOrNull(syncOutboundGlobal?.baggage),
      syncReturnBaggage: toTrimmedStringOrNull(syncReturnGlobal?.baggage),
    }),
    roomOccupancyRules,
  })

  const multiOpts = parseMultiHotelOptionsJsonb(pkg.multiHotelOptions)
  const hasManualMultiOptions = multiOpts.length > 0

  const syncBoardOptions =
    !hasManualMultiOptions && syncPayload
      ? buildBoardOptionsFromCompactSync({
          packageId: pkg.id,
          departureId: pkgDepartures[0]?.id ?? null,
          syncPayload,
          fallbackMakkahNights: pkg.makkahNights,
          fallbackMadinahNights: pkg.madinahNights,
          markupMode,
          markupValue,
          fallbackInfantPkr: resolveLeadPackageInfantPricePkr(pkg),
          hotelsByKey,
          lookup,
          commissionDeltaPkr,
          optionMeta: resolveOptionMetaForDeparture(pkgDepartures[0] ?? null),
          cwbMarkupValue: pkg.hasCustomMarkup
            ? null
            : (supplier?.cwbMarkupValue ?? null),
          infantMarkup: pkg.hasCustomMarkup
            ? undefined
            : {
                mode: supplier?.infantMarkupMode,
                value: supplier?.infantMarkupValue,
              },
          leadStays,
        })
      : null

  const buildLeadAndManualBoardOptions = (
    depOverride?: SlimMatrixDepartureRow | null
  ): BoardMatrixOption[] => {
    const result: BoardMatrixOption[] = []
    const depId = depOverride?.id ?? null
    const makkahFromRel = pkg.makkahHotelId
      ? (hotelById.get(pkg.makkahHotelId) ?? null)
      : null
    const madinahFromRel = pkg.madinahHotelId
      ? (hotelById.get(pkg.madinahHotelId) ?? null)
      : null

    const syncMakkah =
      syncPayload?.makkahHotel && typeof syncPayload.makkahHotel === "object"
        ? (syncPayload.makkahHotel as RawHotelPayloadShape)
        : null
    const syncMadinah =
      syncPayload?.madinahHotel && typeof syncPayload.madinahHotel === "object"
        ? (syncPayload.madinahHotel as RawHotelPayloadShape)
        : null

    const makkahName =
      makkahFromRel?.name ??
      toTrimmedStringOrNull(pkg.makkahHotelNameSnapshot) ??
      toTrimmedStringOrNull(syncMakkah?.name) ??
      "Makkah Hotel"
    const makkahShuttle =
      makkahFromRel?.isShuttle ??
      Boolean(pkg.makkahIsShuttle || syncMakkah?.isShuttle === true)
    const makkahMeters =
      makkahFromRel?.distanceMeters ??
      pkg.makkahDistanceMeters ??
      (typeof syncMakkah?.distanceMeters === "number"
        ? Math.round(syncMakkah.distanceMeters)
        : null)
    const makkahStars =
      makkahFromRel?.stars ??
      normalizeHotelStarRating(pkg.makkahStars) ??
      normalizeHotelStarRating(
        typeof syncMakkah?.stars === "number" ? syncMakkah.stars : null
      )
    const makkahRoad =
      makkahFromRel?.road ?? toTrimmedStringOrNull(syncMakkah?.road)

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
        stars: makkahStars,
        distanceMeters: makkahMeters,
        road: makkahRoad,
        isShuttle: makkahShuttle,
        explicitHotelId: pkg.makkahHotelId,
        rawGoogleMapsUrl: toTrimmedStringOrNull(syncMakkah?.googleMapsUrl),
      },
      lookup
    )

    const madinahName =
      madinahFromRel?.name ??
      toTrimmedStringOrNull(pkg.madinahHotelNameSnapshot) ??
      toTrimmedStringOrNull(syncMadinah?.name)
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
              madinahFromRel?.stars ??
              normalizeHotelStarRating(pkg.madinahStars) ??
              normalizeHotelStarRating(
                typeof syncMadinah?.stars === "number"
                  ? syncMadinah.stars
                  : null
              ),
            distanceMeters:
              madinahFromRel?.distanceMeters ??
              pkg.madinahDistanceMeters ??
              (typeof syncMadinah?.distanceMeters === "number"
                ? Math.round(syncMadinah.distanceMeters)
                : null),
            road:
              madinahFromRel?.road ?? toTrimmedStringOrNull(syncMadinah?.road),
            isShuttle:
              madinahFromRel?.isShuttle ??
              Boolean(pkg.madinahIsShuttle || syncMadinah?.isShuttle === true),
            explicitHotelId: pkg.madinahHotelId,
            rawGoogleMapsUrl: toTrimmedStringOrNull(syncMadinah?.googleMapsUrl),
          },
          lookup
        )
      : null

    const sharingPricePkr = toNonNegInt(
      depOverride?.sharingPriceOverridePkr ?? pkg.sharingPricePkr
    )
    const quintPricePkr = toNonNegInt(
      depOverride?.quintPriceOverridePkr ?? pkg.quintPricePkr
    )
    const quadPricePkr = toNonNegInt(
      depOverride?.quadPriceOverridePkr ?? pkg.quadPricePkr
    )
    const triplePricePkr = toNonNegInt(
      depOverride?.triplePriceOverridePkr ?? pkg.triplePricePkr
    )
    const doublePricePkr = toNonNegInt(
      depOverride?.doublePriceOverridePkr ?? pkg.doublePricePkr
    )
    const childWithoutBedPricePkr = toNonNegInt(pkg.childWithoutBedPricePkr)
    const infantPricePkr = resolveLeadPackageInfantPricePkr(pkg)
    const optionMeta = resolveOptionMetaForDeparture(depOverride ?? null)

    const { lowestPositivePricePkr, lowestPositiveRoomType } =
      computeLowestOptionPrice({
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
      })

    const leadMakkahOrSimilar = Boolean(
      pkg.makkahOrSimilar === true ||
        syncMakkah?.orSimilar === true ||
        makkahCanonical.orSimilar
    )
    const leadMadinahOrSimilar = Boolean(
      madinahEntry &&
        (pkg.madinahOrSimilar === true ||
          syncMadinah?.orSimilar === true ||
          madinahCanonical?.orSimilar)
    )

    result.push({
      packageId: pkg.id,
      departureId: depId,
      rawRef: pkg.vendorExternalRef ?? "base",
      makkah: makkahEntry,
      madinah: madinahEntry,
      makkahNights: pkg.makkahNights,
      madinahNights: pkg.madinahNights,
      orSimilar: leadMakkahOrSimilar || leadMadinahOrSimilar,
      makkahOrSimilar: leadMakkahOrSimilar,
      madinahOrSimilar: leadMadinahOrSimilar,
      ...(leadStays ? { stays: leadStays } : {}),
      seatsRemaining: optionMeta.seatsRemaining,
      includesVisa: optionMeta.includesVisa,
      includesTransport: optionMeta.includesTransport,
      includesZiyarat: optionMeta.includesZiyarat,
      giftedInclusions: optionMeta.giftedInclusions,
      mealIncluded: optionMeta.mealIncluded,
      hotelMealPlan: optionMeta.hotelMealPlan ?? null,
      baggageAllowance: optionMeta.baggageAllowance,
      roomOccupancyRules: optionMeta.roomOccupancyRules,
      netSharingPkr: pkg.netSharingPkr ?? null,
      netQuintPkr: pkg.netQuintPkr ?? null,
      netQuadPkr: pkg.netQuadPkr ?? null,
      netTriplePkr: pkg.netTriplePkr ?? null,
      netDoublePkr: pkg.netDoublePkr ?? null,
      sharingPricePkr,
      quintPricePkr,
      quadPricePkr,
      triplePricePkr,
      doublePricePkr,
      childWithoutBedPricePkr,
      infantPricePkr,
      lowestPositivePricePkr,
      lowestPositiveRoomType,
    })

    for (let i = 0; i < multiOpts.length; i += 1) {
      const opt = multiOpts[i]!
      const mShuttle = Boolean(
        opt.makkahShuttle || /shuttle/i.test(opt.makkahDistance)
      )
      const mMeters = parseMetersFromDistanceLabel(opt.makkahDistance)
      const mKnown = hotelsByKey.get(
        `makkah::${opt.makkahHotelName.trim().toLowerCase()}`
      )
      const mCanonical = getMemoizedCanonicalHotel(
        "makkah",
        opt.makkahHotelName,
        lookup?.canonicalMemo
      )
      const mEntry = registerHotelEntry(
        hotelsByKey,
        {
          name: opt.makkahHotelName,
          city: "makkah",
          stars: mKnown?.stars ?? null,
          distanceMeters: mKnown?.distanceMeters ?? mMeters,
          road: mKnown?.road ?? null,
          isShuttle: mKnown?.isShuttle ?? mShuttle,
        },
        lookup
      )

      const dShuttle = Boolean(
        opt.madinahShuttle || /shuttle/i.test(opt.madinahDistance)
      )
      const dMeters = parseMetersFromDistanceLabel(opt.madinahDistance)
      const dKnown = opt.madinahHotelName
        ? hotelsByKey.get(
            `madinah::${opt.madinahHotelName.trim().toLowerCase()}`
          )
        : undefined
      const dCanonical = opt.madinahHotelName
        ? getMemoizedCanonicalHotel(
            "madinah",
            opt.madinahHotelName,
            lookup?.canonicalMemo
          )
        : null
      const dEntry = opt.madinahHotelName
        ? registerHotelEntry(
            hotelsByKey,
            {
              name: opt.madinahHotelName,
              city: "madinah",
              stars: dKnown?.stars ?? null,
              distanceMeters: dKnown?.distanceMeters ?? dMeters,
              road: dKnown?.road ?? null,
              isShuttle: dKnown?.isShuttle ?? dShuttle,
            },
            lookup
          )
        : null

      const optSharing = toNonNegInt(opt.sharingPricePkr)
      const optQuint = toNonNegInt(opt.quintPricePkr)
      const optQuad = toNonNegInt(opt.quadPricePkr)
      const optTriple = toNonNegInt(opt.triplePricePkr)
      const optDouble = toNonNegInt(opt.doublePricePkr)
      const optLowest = computeLowestOptionPrice({
        sharingPricePkr: optSharing,
        quintPricePkr: optQuint,
        quadPricePkr: optQuad,
        triplePricePkr: optTriple,
        doublePricePkr: optDouble,
      })

      const optMakkahNights =
        typeof opt.makkahNights === "number" && opt.makkahNights >= 0
          ? Math.round(opt.makkahNights)
          : pkg.makkahNights
      const optMadinahNights =
        typeof opt.madinahNights === "number" && opt.madinahNights >= 0
          ? Math.round(opt.madinahNights)
          : pkg.madinahNights
      const optMakkahOrSimilar = Boolean(
        opt.makkahOrSimilar === true || mCanonical.orSimilar
      )
      const optMadinahOrSimilar = Boolean(
        dEntry && (opt.madinahOrSimilar === true || dCanonical?.orSimilar)
      )
      const optCwbPricePkr =
        typeof opt.childWithoutBedPricePkr === "number" &&
        Number.isFinite(opt.childWithoutBedPricePkr)
          ? toNonNegInt(opt.childWithoutBedPricePkr)
          : childWithoutBedPricePkr
      const optInfantPricePkr =
        typeof opt.infantPricePkr === "number" &&
        Number.isFinite(opt.infantPricePkr)
          ? toNonNegInt(opt.infantPricePkr)
          : infantPricePkr
      const optStays = resolveInheritedOptionStays({
        rawStays: normalizePublicStayLegs(opt.stays),
        leadStays,
        makkahEntry: mEntry,
        madinahEntry: dEntry,
        makkahNights: optMakkahNights,
        madinahNights: optMadinahNights,
        makkahOrSimilar: optMakkahOrSimilar,
        madinahOrSimilar: optMadinahOrSimilar,
      })

      result.push({
        packageId: pkg.id,
        departureId: depId,
        rawRef: opt.vendorExternalRef || opt.pkgCode || `multi-${i}`,
        makkah: mEntry,
        madinah: dEntry,
        makkahNights: optMakkahNights,
        madinahNights: optMadinahNights,
        orSimilar: Boolean(optMakkahOrSimilar || optMadinahOrSimilar),
        makkahOrSimilar: optMakkahOrSimilar,
        madinahOrSimilar: optMadinahOrSimilar,
        ...(optStays ? { stays: optStays } : {}),
        seatsRemaining: optionMeta.seatsRemaining,
        includesVisa: optionMeta.includesVisa,
        includesTransport: optionMeta.includesTransport,
        includesZiyarat: optionMeta.includesZiyarat,
        giftedInclusions: optionMeta.giftedInclusions,
        mealIncluded: optionMeta.mealIncluded,
        hotelMealPlan: optionMeta.hotelMealPlan ?? null,
        baggageAllowance: optionMeta.baggageAllowance,
        roomOccupancyRules: optionMeta.roomOccupancyRules,
        netSharingPkr: opt.netSharingPkr ?? null,
        netQuintPkr: opt.netQuintPkr ?? null,
        netQuadPkr: opt.netQuadPkr ?? null,
        netTriplePkr: opt.netTriplePkr ?? null,
        netDoublePkr: opt.netDoublePkr ?? null,
        sharingPricePkr: optSharing,
        quintPricePkr: optQuint,
        quadPricePkr: optQuad,
        triplePricePkr: optTriple,
        doublePricePkr: optDouble,
        childWithoutBedPricePkr: optCwbPricePkr,
        infantPricePkr: optInfantPricePkr,
        lowestPositivePricePkr: optLowest.lowestPositivePricePkr,
        lowestPositiveRoomType: optLowest.lowestPositiveRoomType,
      })
    }

    return result
  }

  const entries: BoardFlightEntry[] = []
  const isCurated = Boolean(pkg.isCuratedInStudio) || !pkg.vendorExternalRef

  const buildEntry = (
    dep: SlimMatrixDepartureRow | null,
    entryOptions: BoardMatrixOption[],
    declaredOptionsCount: number
  ): void => {
    if (entryOptions.length === 0) return

    const depCity = dep ? (cityById.get(dep.departureCityId) ?? null) : null
    const syncOutbound =
      syncPayload?.outboundFlight &&
      typeof syncPayload.outboundFlight === "object"
        ? (syncPayload.outboundFlight as RawOutboundFlightShape)
        : null
    const syncReturn =
      syncPayload?.returnFlight && typeof syncPayload.returnFlight === "object"
        ? (syncPayload.returnFlight as RawReturnFlightShape)
        : null

    const gatewayCode =
      pkg.packageMode === "land_only" && !depCity
        ? "KSA"
        : (
            depCity?.airportCode ??
            toTrimmedStringOrNull(syncPayload?.gatewayCode) ??
            "LHE"
          ).toUpperCase()

    const gatewayCityInfo = resolveAnyPakistanGatewayCity(gatewayCode)
    const gatewayCityName =
      pkg.packageMode === "land_only" && !depCity
        ? "Land-Only (Flexible Arrival)"
        : (gatewayCityInfo?.cityName ?? depCity?.cityName ?? gatewayCode)

    const arrivalAirportCode =
      toTrimmedStringOrNull(dep?.arrivalAirportCode)?.toUpperCase() ??
      toTrimmedStringOrNull(syncPayload?.arrivalAirportCode)?.toUpperCase() ??
      (pkg.packageMode === "land_only" ? null : "JED")
    const returnAirportCode =
      toTrimmedStringOrNull(syncPayload?.returnAirportCode)?.toUpperCase() ??
      arrivalAirportCode

    const routingInfo = resolveDepartureRoutingAndStops({
      packageMode: pkg.packageMode,
      gatewayCode,
      arrivalAirportCode,
      isRoundTrip: Boolean(
        dep?.returnDate ||
          dep?.returnFlightNumber ||
          syncReturn?.departureDate ||
          syncReturn?.flightNumber
      ),
      dep,
      syncOutbound,
      syncSectorSummary: toTrimmedStringOrNull(syncPayload?.sectorSummary),
      airlineIsDirectAvailable: airline?.isDirectAvailable,
    })
    const sectorSummary = routingInfo.sectorSummary
    const entryCitySequence = inferCitySequenceFromStays(
      leadStays ?? entryOptions[0]?.stays,
      arrivalAirportCode
    )

    const outboundDepartureTime =
      toTrimmedStringOrNull(dep?.outboundTime) ??
      toTrimmedStringOrNull(syncOutbound?.departureTime) ??
      /\b(\d{1,2}:\d{2})\b/.exec(dep?.flightScheduleSummary ?? "")?.[1] ??
      null
    const outboundArrivalTime =
      toTrimmedStringOrNull(dep?.outboundArrivalTime) ??
      toTrimmedStringOrNull(syncOutbound?.arrivalTime)
    const returnDepartureTime =
      toTrimmedStringOrNull(dep?.returnTime) ??
      toTrimmedStringOrNull(syncReturn?.departureTime)
    const returnArrivalTime =
      toTrimmedStringOrNull(dep?.returnArrivalTime) ??
      toTrimmedStringOrNull(syncReturn?.arrivalTime)

    const seatsRemaining = computeEffectiveDepartureSeatsRemaining(
      dep,
      pkg.packageMode
    )
    const totalSeats = dep ? dep.totalSeats : 50
    const departureStatus: PublicFlightGroupCardDto["departureStatus"] = dep
      ? dep.status === "closed"
        ? "sold_out"
        : dep.status
      : "land_only"

    const safeBatchCode = dep?.batchCode
      ? maskPublicVendorCode(dep.batchCode) || null
      : null

    const fallbackAirlineNameRaw =
      pkg.packageMode === "land_only"
        ? null
        : toTrimmedStringOrNull(syncPayload?.airlineName)
    const safeFallbackAirlineName = fallbackAirlineNameRaw
      ? sanitizeVendorFreeText(fallbackAirlineNameRaw) || fallbackAirlineNameRaw
      : null

    const outboundFlightNumber =
      dep?.outboundFlightNumber ??
      toTrimmedStringOrNull(syncOutbound?.flightNumber)
    const outboundDate = dep?.departureDate ?? null
    const returnFlightNumber =
      dep?.returnFlightNumber ??
      toTrimmedStringOrNull(syncReturn?.flightNumber)
    const returnDate = dep?.returnDate ?? null

    const airlineIataCodeResolved =
      airline?.iataCode ??
      (pkg.packageMode === "land_only"
        ? null
        : toTrimmedStringOrNull(syncPayload?.airlineIataCode))
    const canonicalFlightKey = computeCanonicalFlightKey({
      packageMode: pkg.packageMode,
      gatewayCode,
      arrivalAirportCode,
      outboundDate,
      returnDate,
      airlineIataCode: airlineIataCodeResolved,
      outboundFlightNumber,
      returnFlightNumber,
      stopsCount: dep?.stopsCount ?? 0,
      viaAirportCode: dep?.viaAirportCode ?? null,
    })
    const baggageAllowance = resolveAuthoritativeBaggageAllowance({
      depBaggageAllowance: dep?.baggageAllowance,
      outboundBaggageKg: dep?.outboundBaggageKg,
      returnBaggageKg: dep?.returnBaggageKg,
      syncOutboundBaggage: toTrimmedStringOrNull(syncOutbound?.baggage),
      syncReturnBaggage: toTrimmedStringOrNull(syncReturn?.baggage),
    })
    const entryMealIncludedRaw = resolveFlightMealIncludedRaw(
      syncOutbound,
      pkg.inFlightMealIncluded
    )
    const defaultLowestNetPkr = computeLowestOptionNetPkr(entryOptions)

    const summary = summarizeBoardOptionsMetrics(entryOptions)
    const totalOptionsCount = Math.max(
      entryOptions.length,
      declaredOptionsCount
    )

    entries.push({
      cardBase: {
        packageId: pkg.id,
        departureId: dep?.id ?? null,
        slug: pkg.slug,
        batchCode: safeBatchCode,
        title: sanitizeVendorFreeText(pkg.title) || pkg.title,
        tier: pkg.tier,
        packageMode: pkg.packageMode,
        durationDays: pkg.durationDays,
        makkahNights: pkg.makkahNights,
        madinahNights: pkg.madinahNights,
        gatewayCode,
        gatewayCityName,
        arrivalAirportCode,
        returnAirportCode,
        sectorSummary,
        airlineName: airline?.name ?? safeFallbackAirlineName,
        airlineIataCode: airlineIataCodeResolved,
        airlineLogoUrl: airline?.logoUrl ?? null,
        outboundFlightNumber,
        outboundDate,
        outboundDepartureTime,
        outboundArrivalTime,
        outboundTimeWindow: classifyTimeWindow(outboundDepartureTime),
        outboundArrivesNextDay:
          dep?.outboundArrivesNextDay === true ||
          syncOutbound?.arrivesNextDay === true,
        returnFlightNumber,
        returnDate,
        returnDepartureTime,
        returnArrivalTime,
        returnArrivesNextDay:
          dep?.returnArrivesNextDay === true ||
          syncReturn?.arrivesNextDay === true,
        baggageAllowance,
        mealIncluded: entryMealIncludedRaw,
        isDirect: routingInfo.isDirect,
        stopsCount: routingInfo.stopsCount,
        viaAirportCode: routingInfo.viaAirportCode,
        segments: routingInfo.segments,
        seatsPlus: dep?.seatsPlus === true,
        citySequence: entryCitySequence,
        seatsRemaining,
        totalSeats,
        departureStatus,
        includesVisa: pkg.includesVisa,
        includesTransport: pkg.includesTransport,
        includesZiyarat: pkg.includesZiyarat,
        giftedInclusions: safeGiftedInclusions,
        ...(canonicalFlightKey ? { canonicalFlightKey } : {}),
        contributingPackageIds: [pkg.id],
        totalOptionsCount,
        infantPricePkr: resolveLeadPackageInfantPricePkr(pkg),
        isFeatured: pkg.isFeatured,
      },
      supplierId: pkg.supplierId ?? null,
      supplierTier,
      priorityRank,
      visibilityMode,
      roomOccupancyRules,
      mealIncludedRaw: entryMealIncludedRaw,
      airlineId: pkg.airlineId ?? null,
      departureCityId: dep?.departureCityId ?? null,
      isCurated,
      sortOrder: pkg.sortOrder,
      defaultLowestNetPkr,
      options: entryOptions,
      ...summary,
    })
  }

  if (pkgDepartures.length > 0) {
    for (let dIdx = 0; dIdx < pkgDepartures.length; dIdx += 1) {
      const dep = pkgDepartures[dIdx]!
      if (syncBoardOptions) {
        const depMeta = resolveOptionMetaForDeparture(dep)
        const depOpts =
          dIdx === 0
            ? syncBoardOptions.options
            : syncBoardOptions.options.map((o) => ({
                ...o,
                departureId: dep.id,
                seatsRemaining: depMeta.seatsRemaining,
                mealIncluded: depMeta.mealIncluded,
                baggageAllowance: depMeta.baggageAllowance,
              }))
        buildEntry(dep, depOpts, syncBoardOptions.totalDeclaredCount)
      } else {
        const manualOptions = buildLeadAndManualBoardOptions(dep)
        buildEntry(dep, manualOptions, manualOptions.length)
      }
    }
  } else if (pkg.packageMode === "land_only") {
    if (syncBoardOptions) {
      buildEntry(
        null,
        syncBoardOptions.options,
        syncBoardOptions.totalDeclaredCount
      )
    } else {
      const manualOptions = buildLeadAndManualBoardOptions(null)
      buildEntry(null, manualOptions, manualOptions.length)
    }
  }

  return entries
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

async function fetchBoardVendorSyncPayloadsChunked(
  pkgIds: readonly string[]
): Promise<{
  syncPayloadByPkgId: Map<string, RawSyncPackagePayloadShape>
  budgetExceeded: boolean
}> {
  const syncPayloadByPkgId = new Map<string, RawSyncPackagePayloadShape>()
  if (pkgIds.length === 0) {
    return { syncPayloadByPkgId, budgetExceeded: false }
  }

  const chunks: string[][] = []
  for (let i = 0; i < pkgIds.length; i += SYNC_FETCH_CHUNK_SIZE) {
    chunks.push(pkgIds.slice(i, i + SYNC_FETCH_CHUNK_SIZE))
  }

  const startedAt = Date.now()
  let nextChunkIdx = 0
  let budgetExceeded = false

  const slimPayloadProjection = sql<unknown>`CASE
    WHEN jsonb_typeof(${schema.vendorSyncItems.payloadJson}->'compactOptions') = 'array'
      THEN ${schema.vendorSyncItems.payloadJson} - 'hotelOptions'
    WHEN jsonb_typeof(${schema.vendorSyncItems.payloadJson}->'hotelOptions') = 'array'
      AND jsonb_array_length(${schema.vendorSyncItems.payloadJson}->'hotelOptions') > 250
      THEN jsonb_set(
        ${schema.vendorSyncItems.payloadJson},
        '{hotelOptions}',
        COALESCE(
          (
            SELECT jsonb_agg(elem)
            FROM jsonb_array_elements(${schema.vendorSyncItems.payloadJson}->'hotelOptions') WITH ORDINALITY AS t(elem, ord)
            WHERE t.ord <= 250
          ),
          '[]'::jsonb
        )
      )
    ELSE ${schema.vendorSyncItems.payloadJson}
  END`

  const runWorker = async (): Promise<void> => {
    while (nextChunkIdx < chunks.length) {
      if (Date.now() - startedAt > SYNC_ENRICH_BUDGET_MS) {
        budgetExceeded = true
        if (!shouldSuppressOfflineBuildOrTestLog()) {
          logger.warn("umrah_flight_matrix_sync_enrich_budget_exceeded", {
            completedChunks: nextChunkIdx,
            totalChunks: chunks.length,
            elapsedMs: Date.now() - startedAt,
          })
        }
        break
      }

      const currentIdx = nextChunkIdx
      nextChunkIdx += 1
      const chunk = chunks[currentIdx]
      if (!chunk || chunk.length === 0) continue

      try {
        const rows = await db
          .select({
            publishedPackageId: schema.vendorSyncItems.publishedPackageId,
            payloadJson: slimPayloadProjection,
          })
          .from(schema.vendorSyncItems)
          .where(
            and(
              inArray(schema.vendorSyncItems.publishedPackageId, chunk),
              eq(schema.vendorSyncItems.itemKind, "umrah_package"),
              eq(schema.vendorSyncItems.status, "published")
            )
          )

        for (const row of rows) {
          if (
            row.publishedPackageId &&
            row.payloadJson &&
            typeof row.payloadJson === "object"
          ) {
            syncPayloadByPkgId.set(
              row.publishedPackageId,
              row.payloadJson as RawSyncPackagePayloadShape
            )
          }
        }
      } catch (err) {
        if (!shouldSuppressOfflineBuildOrTestLog(err)) {
          logger.warn("umrah_flight_matrix_sync_chunk_failed", {
            chunkIndex: currentIdx,
            chunkSize: chunk.length,
            error: serializeError(err),
          })
        }
      }
    }
  }

  const workerCount = Math.min(SYNC_FETCH_CONCURRENCY, chunks.length)
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  return { syncPayloadByPkgId, budgetExceeded }
}

async function buildFlightMatrixIndex(
  inventoryRevision?: number
): Promise<FlightMatrixIndex> {
  const todayPktIso = getTodayPktIso()

  const [depRows, airlineRows, cityRows, supplierRows, pkgRows] =
    await Promise.all([
      db
        .select(MATRIX_DEPARTURE_SELECT)
        .from(schema.groupDepartures)
        .where(
          and(
            ne(schema.groupDepartures.status, "closed"),
            gte(schema.groupDepartures.departureDate, todayPktIso)
          )
        )
        .orderBy(asc(schema.groupDepartures.departureDate)),
      db.select(MATRIX_AIRLINE_SELECT).from(schema.airlines),
      db.select(MATRIX_CITY_SELECT).from(schema.departureCities),
      db.select(MATRIX_SUPPLIER_SELECT).from(schema.suppliers),
      db
        .select(MATRIX_BOARD_PACKAGE_SELECT)
        .from(schema.groupPackages)
        .where(
          and(
            eq(schema.groupPackages.isActive, true),
            or(
              eq(schema.groupPackages.packageMode, "land_only"),
              sql`EXISTS (
                SELECT 1 FROM ${schema.groupDepartures} d
                WHERE d.package_id = ${schema.groupPackages.id}
                  AND d.status != 'closed'
                  AND d.departure_date >= ${todayPktIso}
              )`
            )
          )
        )
        .orderBy(asc(schema.groupPackages.sortOrder)),
    ])

  const depsByPackageId = new Map<string, SlimMatrixDepartureRow[]>()
  for (const dep of depRows) {
    const list = depsByPackageId.get(dep.packageId) ?? []
    list.push(dep)
    depsByPackageId.set(dep.packageId, list)
  }

  const supplierById = new Map(supplierRows.map((s) => [s.id, s]))
  const activePkgRows = pkgRows.filter(
    (pkg) =>
      !pkg.supplierId || supplierById.get(pkg.supplierId)?.isActive !== false
  )

  const syncCandidatePkgIds = activePkgRows
    .filter(
      (pkg) =>
        ((depsByPackageId.get(pkg.id)?.length ?? 0) > 0 ||
          pkg.packageMode === "land_only") &&
        parseMultiHotelOptionsJsonb(pkg.multiHotelOptions).length === 0
    )
    .map((pkg) => pkg.id)

  // Fetch vendor_sync_items FIRST so all #1..#512 option hotel names are known before loading canonical hotels & aliases
  const { syncPayloadByPkgId, budgetExceeded } =
    await fetchBoardVendorSyncPayloadsChunked(syncCandidatePkgIds)

  const [hotelRows, aliasRows] = await Promise.all([
    db.select(MATRIX_HOTEL_SELECT).from(schema.hotels),
    db.select(MATRIX_HOTEL_ALIAS_SELECT).from(schema.hotelAliases),
  ])

  const { hotelsByKey, hotelById, lookup } = buildCanonicalHotelLookupMaps(
    hotelRows,
    aliasRows
  )
  const airlineById = new Map(airlineRows.map((a) => [a.id, a]))
  const cityById = new Map(cityRows.map((c) => [c.id, c]))

  const rawFlights: BoardFlightEntry[] = []

  for (const pkg of activePkgRows) {
    const pkgDepartures = depsByPackageId.get(pkg.id) ?? []
    if (pkgDepartures.length === 0 && pkg.packageMode !== "land_only") {
      continue
    }

    try {
      const entries = buildBoardPackageFlightEntries({
        pkg,
        pkgDepartures,
        airline: pkg.airlineId
          ? (airlineById.get(pkg.airlineId) ?? null)
          : null,
        supplier: pkg.supplierId
          ? (supplierById.get(pkg.supplierId) ?? null)
          : null,
        syncPayload: syncPayloadByPkgId.get(pkg.id),
        cityById,
        hotelById,
        hotelsByKey,
        lookup,
      })
      for (const entry of entries) {
        rawFlights.push(entry)
      }
    } catch (err) {
      if (!shouldSuppressOfflineBuildOrTestLog(err)) {
        logger.warn("umrah_flight_matrix_package_expand_failed", {
          packageId: pkg.id,
          slug: pkg.slug,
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
    isSlimFallback: budgetExceeded,
    isDegradedFallback: false,
    hotelsByKey,
    flights: deduped.flights,
    contributingPkgIdsByPkgAndKey: deduped.contributingPkgIdsByPkgAndKey,
    contributingPkgIdsBySlug: deduped.contributingPkgIdsBySlug,
  }
}

async function buildSlimFallbackFlightMatrixIndex(): Promise<FlightMatrixIndex> {
  const todayPktIso = getTodayPktIso()

  const [
    depRows,
    airlineRows,
    cityRows,
    hotelRows,
    aliasRows,
    supplierRows,
    slimPkgRows,
  ] = await Promise.all([
    db
      .select(MATRIX_DEPARTURE_SELECT)
      .from(schema.groupDepartures)
      .where(
        and(
          ne(schema.groupDepartures.status, "closed"),
          gte(schema.groupDepartures.departureDate, todayPktIso)
        )
      )
      .orderBy(asc(schema.groupDepartures.departureDate)),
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
    db
      .select(HOME_FEATURED_PACKAGE_SELECT)
      .from(schema.groupPackages)
      .where(
        and(
          eq(schema.groupPackages.isActive, true),
          or(
            eq(schema.groupPackages.packageMode, "land_only"),
            sql`EXISTS (
                SELECT 1 FROM ${schema.groupDepartures} d
                WHERE d.package_id = ${schema.groupPackages.id}
                  AND d.status != 'closed'
                  AND d.departure_date >= ${todayPktIso}
              )`
          )
        )
      )
      .orderBy(asc(schema.groupPackages.sortOrder)),
  ])

  const inactiveSupplierIds = new Set(
    supplierRows.filter((s) => s.isActive === false).map((s) => s.id)
  )

  const depsByPackageId = new Map<string, SlimMatrixDepartureRow[]>()
  for (const dep of depRows) {
    const list = depsByPackageId.get(dep.packageId) ?? []
    list.push(dep)
    depsByPackageId.set(dep.packageId, list)
  }

  const { hotelsByKey, hotelById, lookup } = buildCanonicalHotelLookupMaps(
    hotelRows,
    aliasRows
  )
  const airlineById = new Map(airlineRows.map((a) => [a.id, a]))
  const cityById = new Map(cityRows.map((c) => [c.id, c]))

  const rawFlights: BoardFlightEntry[] = []

  for (const slimPkg of slimPkgRows) {
    if (slimPkg.supplierId && inactiveSupplierIds.has(slimPkg.supplierId)) {
      continue
    }
    const pkgDepartures = depsByPackageId.get(slimPkg.id) ?? []
    if (pkgDepartures.length === 0 && slimPkg.packageMode !== "land_only") {
      continue
    }

    const pkgAsMatrixRow: SlimMatrixPackageRow = {
      ...slimPkg,
      supplierId: slimPkg.supplierId ?? null,
      vendorExternalRef: slimPkg.vendorExternalRef ?? null,
      netSharingPkr: null,
      netQuintPkr: null,
      netQuadPkr: null,
      netTriplePkr: null,
      netDoublePkr: null,
      netChildWithoutBedPkr: null,
      netInfantPkr: null,
      markupMode: null,
      markupValue: null,
      multiHotelOptions: [],
    }

    const entries = buildBoardPackageFlightEntries({
      pkg: pkgAsMatrixRow,
      pkgDepartures,
      airline: slimPkg.airlineId
        ? (airlineById.get(slimPkg.airlineId) ?? null)
        : null,
      supplier: null,
      syncPayload: undefined,
      cityById,
      hotelById,
      hotelsByKey,
      lookup,
    })
    for (const entry of entries) {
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

function collectPackageHotelLookupTokens(params: {
  pkg: SlimMatrixPackageRow
  multiOpts: ReturnType<typeof parseMultiHotelOptionsJsonb>
  syncPayload: RawSyncPackagePayloadShape | undefined
}): {
  canonicalKeys: string[]
  aliasTokens: string[]
  rawNamesLower: string[]
} {
  const { pkg, multiOpts, syncPayload } = params
  const canonicalKeys = new Set<string>()
  const aliasTokens = new Set<string>()
  const rawNamesLower = new Set<string>()

  const addCandidate = (city: "makkah" | "madinah", rawName: unknown) => {
    if (typeof rawName !== "string") return
    const trimmed = rawName.trim()
    if (!trimmed) return
    rawNamesLower.add(trimmed.toLowerCase())
    const c = canonicalizeHotelName(city, trimmed)
    if (c.canonicalKey) {
      canonicalKeys.add(c.canonicalKey)
      aliasTokens.add(c.canonicalKey)
    }
    if (c.normalizedAlias) {
      aliasTokens.add(c.normalizedAlias)
    }
  }

  addCandidate("makkah", pkg.makkahHotelNameSnapshot)
  addCandidate("madinah", pkg.madinahHotelNameSnapshot)
  for (const opt of multiOpts) {
    addCandidate("makkah", opt.makkahHotelName)
    addCandidate("madinah", opt.madinahHotelName)
  }

  if (syncPayload) {
    const syncMakkah =
      syncPayload.makkahHotel && typeof syncPayload.makkahHotel === "object"
        ? (syncPayload.makkahHotel as RawHotelPayloadShape)
        : null
    const syncMadinah =
      syncPayload.madinahHotel && typeof syncPayload.madinahHotel === "object"
        ? (syncPayload.madinahHotel as RawHotelPayloadShape)
        : null
    addCandidate("makkah", syncMakkah?.name)
    addCandidate("madinah", syncMadinah?.name)

    if (Array.isArray(syncPayload.compactHotels)) {
      const compactHotels = syncPayload.compactHotels as CompactHotelTuple[]
      if (
        Array.isArray(syncPayload.compactOptions) &&
        syncPayload.compactOptions.length > 0
      ) {
        const makkahIndices = new Set<number>()
        const madinahIndices = new Set<number>()
        for (const tuple of syncPayload.compactOptions as CompactHotelOptionTuple[]) {
          if (!Array.isArray(tuple) || tuple.length < 3) continue
          if (typeof tuple[1] === "number" && tuple[1] >= 0) {
            makkahIndices.add(tuple[1])
          }
          if (typeof tuple[2] === "number" && tuple[2] >= 0) {
            madinahIndices.add(tuple[2])
          }
        }
        for (const idx of makkahIndices) {
          addCandidate("makkah", compactHotels[idx]?.[0])
        }
        for (const idx of madinahIndices) {
          addCandidate("madinah", compactHotels[idx]?.[0])
        }
      } else {
        for (const tuple of compactHotels) {
          if (Array.isArray(tuple) && typeof tuple[0] === "string") {
            addCandidate("makkah", tuple[0])
            addCandidate("madinah", tuple[0])
          }
        }
      }
    }

    if (Array.isArray(syncPayload.hotelOptions)) {
      for (const rawOpt of syncPayload.hotelOptions as RawHotelOptionPayloadShape[]) {
        if (!rawOpt || typeof rawOpt !== "object") continue
        const m =
          rawOpt.makkahHotel && typeof rawOpt.makkahHotel === "object"
            ? (rawOpt.makkahHotel as RawHotelPayloadShape)
            : null
        const d =
          rawOpt.madinahHotel && typeof rawOpt.madinahHotel === "object"
            ? (rawOpt.madinahHotel as RawHotelPayloadShape)
            : null
        addCandidate("makkah", m?.name)
        addCandidate("madinah", d?.name)
      }
    }
  }

  return {
    canonicalKeys: Array.from(canonicalKeys),
    aliasTokens: Array.from(aliasTokens),
    rawNamesLower: Array.from(rawNamesLower),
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
          eq(schema.groupPackages.id, validPkgId),
          eq(schema.groupPackages.slug, cleanSlug)
        )
      : validPkgId
        ? eq(schema.groupPackages.id, validPkgId)
        : eq(schema.groupPackages.slug, cleanSlug!)

  const [pkg] = await db
    .select(MATRIX_PACKAGE_SELECT)
    .from(schema.groupPackages)
    .where(
      includeInactive
        ? whereMatch
        : and(eq(schema.groupPackages.isActive, true), whereMatch)
    )
    .limit(1)

  if (!pkg) {
    return []
  }

  const todayPktIso = getTodayPktIso()
  const multiOpts = parseMultiHotelOptionsJsonb(pkg.multiHotelOptions)

  // Fetch departures, vendor_sync_items, airline, and supplier FIRST so all #1..#512 option hotel names are known
  const [depRows, syncRows, airlineRows, supplierRows] = await Promise.all([
    db
      .select(MATRIX_DEPARTURE_SELECT)
      .from(schema.groupDepartures)
      .where(
        includeWithoutFutureDepartures
          ? eq(schema.groupDepartures.packageId, pkg.id)
          : and(
              eq(schema.groupDepartures.packageId, pkg.id),
              ne(schema.groupDepartures.status, "closed"),
              gte(schema.groupDepartures.departureDate, todayPktIso)
            )
      )
      .orderBy(asc(schema.groupDepartures.departureDate)),
    db
      .select({
        payloadJson: sql<unknown>`CASE
          WHEN jsonb_typeof(${schema.vendorSyncItems.payloadJson}->'compactOptions') = 'array'
            THEN ${schema.vendorSyncItems.payloadJson} - 'hotelOptions'
          ELSE ${schema.vendorSyncItems.payloadJson}
        END`,
      })
      .from(schema.vendorSyncItems)
      .where(
        includeInactive
          ? and(
              eq(schema.vendorSyncItems.publishedPackageId, pkg.id),
              eq(schema.vendorSyncItems.itemKind, "umrah_package")
            )
          : and(
              eq(schema.vendorSyncItems.publishedPackageId, pkg.id),
              eq(schema.vendorSyncItems.itemKind, "umrah_package"),
              eq(schema.vendorSyncItems.status, "published")
            )
      )
      .orderBy(desc(schema.vendorSyncItems.lastSyncedAt))
      .limit(1),
    pkg.airlineId
      ? db
          .select(MATRIX_AIRLINE_SELECT)
          .from(schema.airlines)
          .where(eq(schema.airlines.id, pkg.airlineId))
          .limit(1)
      : Promise.resolve([]),
    pkg.supplierId
      ? db
          .select(MATRIX_SUPPLIER_SELECT)
          .from(schema.suppliers)
          .where(eq(schema.suppliers.id, pkg.supplierId))
          .limit(1)
      : Promise.resolve([]),
  ])

  if (!includeInactive && pkg.supplierId && supplierRows[0]?.isActive === false) {
    return []
  }

  if (
    depRows.length === 0 &&
    pkg.packageMode !== "land_only" &&
    !includeWithoutFutureDepartures
  ) {
    return []
  }

  const rawSync = syncRows[0]?.payloadJson
  const syncPayload =
    rawSync && typeof rawSync === "object"
      ? (rawSync as RawSyncPackagePayloadShape)
      : undefined

  const relHotelIds = Array.from(
    new Set(
      [pkg.makkahHotelId, pkg.madinahHotelId].filter((id): id is string =>
        Boolean(id)
      )
    )
  )
  const hotelTokens = collectPackageHotelLookupTokens({
    pkg,
    multiOpts,
    syncPayload,
  })

  const cityIds = Array.from(new Set(depRows.map((d) => d.departureCityId)))
  const [cityRows, aliasRows] = await Promise.all([
    cityIds.length > 0
      ? db
          .select(MATRIX_CITY_SELECT)
          .from(schema.departureCities)
          .where(inArray(schema.departureCities.id, cityIds))
      : Promise.resolve([]),
    hotelTokens.aliasTokens.length > 0
      ? db
          .select(MATRIX_HOTEL_ALIAS_SELECT)
          .from(schema.hotelAliases)
          .where(
            inArray(
              schema.hotelAliases.normalizedAlias,
              hotelTokens.aliasTokens
            )
          )
      : Promise.resolve([]),
  ])

  const allHotelIds = Array.from(
    new Set([...relHotelIds, ...aliasRows.map((a) => a.hotelId)])
  )
  const hotelPredicates = [
    ...(allHotelIds.length > 0
      ? [inArray(schema.hotels.id, allHotelIds)]
      : []),
    ...(hotelTokens.canonicalKeys.length > 0
      ? [inArray(schema.hotels.canonicalKey, hotelTokens.canonicalKeys)]
      : []),
    ...(hotelTokens.rawNamesLower.length > 0
      ? [inArray(sql`lower(${schema.hotels.name})`, hotelTokens.rawNamesLower)]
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

  return buildPackageFlightEntries({
    pkg,
    pkgDepartures: depRows,
    airline: airlineRows[0] ?? null,
    supplier: supplierRows[0] ?? null,
    syncPayload,
    cityById,
    hotelById,
    hotelsByKey,
    lookup,
    allowZeroDepartures: includeWithoutFutureDepartures,
  })
}

async function loadBatchSiblingPackageEntries(
  packageIds: readonly string[]
): Promise<Map<string, InternalFlightEntry[]>> {
  const result = new Map<string, InternalFlightEntry[]>()
  const uniqueIds = Array.from(new Set(packageIds.filter(Boolean)))
  if (uniqueIds.length === 0) return result

  const todayPktIso = getTodayPktIso()
  const [pkgRows, depRows, syncRows] = await Promise.all([
    db
      .select(MATRIX_PACKAGE_SELECT)
      .from(schema.groupPackages)
      .where(
        and(
          eq(schema.groupPackages.isActive, true),
          inArray(schema.groupPackages.id, uniqueIds)
        )
      ),
    db
      .select(MATRIX_DEPARTURE_SELECT)
      .from(schema.groupDepartures)
      .where(
        and(
          inArray(schema.groupDepartures.packageId, uniqueIds),
          ne(schema.groupDepartures.status, "closed"),
          gte(schema.groupDepartures.departureDate, todayPktIso)
        )
      )
      .orderBy(asc(schema.groupDepartures.departureDate)),
    db
      .select({
        publishedPackageId: schema.vendorSyncItems.publishedPackageId,
        lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
        payloadJson: sql<unknown>`CASE
          WHEN jsonb_typeof(${schema.vendorSyncItems.payloadJson}->'compactOptions') = 'array'
            THEN ${schema.vendorSyncItems.payloadJson} - 'hotelOptions'
          ELSE ${schema.vendorSyncItems.payloadJson}
        END`,
      })
      .from(schema.vendorSyncItems)
      .where(
        and(
          inArray(schema.vendorSyncItems.publishedPackageId, uniqueIds),
          eq(schema.vendorSyncItems.itemKind, "umrah_package"),
          eq(schema.vendorSyncItems.status, "published")
        )
      )
      .orderBy(desc(schema.vendorSyncItems.lastSyncedAt)),
  ])

  if (pkgRows.length === 0) {
    for (const id of uniqueIds) result.set(id, [])
    return result
  }

  const airlineIds = Array.from(
    new Set(
      pkgRows
        .map((p) => p.airlineId)
        .filter((id): id is string => Boolean(id))
    )
  )
  const supplierIds = Array.from(
    new Set(
      pkgRows
        .map((p) => p.supplierId)
        .filter((id): id is string => Boolean(id))
    )
  )
  const cityIds = Array.from(new Set(depRows.map((d) => d.departureCityId)))

  const latestSyncByPkgId = new Map<string, RawSyncPackagePayloadShape>()
  for (const row of syncRows) {
    if (
      row.publishedPackageId &&
      !latestSyncByPkgId.has(row.publishedPackageId) &&
      row.payloadJson &&
      typeof row.payloadJson === "object"
    ) {
      latestSyncByPkgId.set(
        row.publishedPackageId,
        row.payloadJson as RawSyncPackagePayloadShape
      )
    }
  }

  const depsByPkgId = new Map<string, typeof depRows>()
  for (const dep of depRows) {
    const arr = depsByPkgId.get(dep.packageId)
    if (arr) arr.push(dep)
    else depsByPkgId.set(dep.packageId, [dep])
  }

  const relHotelIdSet = new Set<string>()
  const aliasTokenSet = new Set<string>()
  const canonicalKeySet = new Set<string>()
  const rawNameLowerSet = new Set<string>()

  for (const pkg of pkgRows) {
    if (pkg.makkahHotelId) relHotelIdSet.add(pkg.makkahHotelId)
    if (pkg.madinahHotelId) relHotelIdSet.add(pkg.madinahHotelId)
    const tokens = collectPackageHotelLookupTokens({
      pkg,
      multiOpts: parseMultiHotelOptionsJsonb(pkg.multiHotelOptions),
      syncPayload: latestSyncByPkgId.get(pkg.id),
    })
    for (const t of tokens.aliasTokens) aliasTokenSet.add(t)
    for (const k of tokens.canonicalKeys) canonicalKeySet.add(k)
    for (const n of tokens.rawNamesLower) rawNameLowerSet.add(n)
  }

  const [airlineRows, supplierRows, cityRows, aliasRows] = await Promise.all([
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
    aliasTokenSet.size > 0
      ? db
          .select(MATRIX_HOTEL_ALIAS_SELECT)
          .from(schema.hotelAliases)
          .where(
            inArray(
              schema.hotelAliases.normalizedAlias,
              Array.from(aliasTokenSet)
            )
          )
      : Promise.resolve([]),
  ])

  const allHotelIds = Array.from(
    new Set([...relHotelIdSet, ...aliasRows.map((a) => a.hotelId)])
  )
  const hotelPredicates = [
    ...(allHotelIds.length > 0
      ? [inArray(schema.hotels.id, allHotelIds)]
      : []),
    ...(canonicalKeySet.size > 0
      ? [
          inArray(
            schema.hotels.canonicalKey,
            Array.from(canonicalKeySet)
          ),
        ]
      : []),
    ...(rawNameLowerSet.size > 0
      ? [
          inArray(
            sql`lower(${schema.hotels.name})`,
            Array.from(rawNameLowerSet)
          ),
        ]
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

  for (const id of uniqueIds) result.set(id, [])
  for (const pkg of pkgRows) {
    const supplier = pkg.supplierId ? (supplierById.get(pkg.supplierId) ?? null) : null
    if (pkg.supplierId && supplier?.isActive === false) continue
    const pkgDeps = depsByPkgId.get(pkg.id) ?? []
    if (pkgDeps.length === 0 && pkg.packageMode !== "land_only") continue
    const entries = buildPackageFlightEntries({
      pkg,
      pkgDepartures: pkgDeps,
      airline: pkg.airlineId ? (airlineById.get(pkg.airlineId) ?? null) : null,
      supplier,
      syncPayload: latestSyncByPkgId.get(pkg.id),
      cityById,
      hotelById,
      hotelsByKey,
      lookup,
      allowZeroDepartures: false,
    })
    result.set(pkg.id, entries)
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

  const [depJoinedRows, landOnlyPkgs, airlineRows, cityRows, supplierRows] =
    await Promise.all([
      db
        .select({
          pkg: HOME_FEATURED_PACKAGE_SELECT,
          dep: MATRIX_DEPARTURE_SELECT,
        })
        .from(schema.groupDepartures)
        .innerJoin(
          schema.groupPackages,
          and(
            eq(schema.groupDepartures.packageId, schema.groupPackages.id),
            eq(schema.groupPackages.isActive, true)
          )
        )
        .where(
          and(
            ne(schema.groupDepartures.status, "closed"),
            gte(schema.groupDepartures.departureDate, todayPktIso)
          )
        )
        .orderBy(
          desc(schema.groupPackages.isFeatured),
          asc(schema.groupDepartures.departureDate),
          asc(schema.groupPackages.quadPricePkr),
          asc(schema.groupPackages.sortOrder)
        )
        .limit(candidateLimit),
      db
        .select(HOME_FEATURED_PACKAGE_SELECT)
        .from(schema.groupPackages)
        .where(
          and(
            eq(schema.groupPackages.isActive, true),
            eq(schema.groupPackages.packageMode, "land_only")
          )
        )
        .orderBy(
          desc(schema.groupPackages.isFeatured),
          asc(schema.groupPackages.quadPricePkr),
          asc(schema.groupPackages.sortOrder)
        )
        .limit(maxCards),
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

  const pkgIdsWithDep = new Set<string>()
  const candidates: Array<{
    pkg: SlimHomePackageRow
    dep: SlimMatrixDepartureRow | null
    lowestPositivePricePkr: number | null
    lowestPositiveRoomType: UmrahRoomOccupancyKey | null
    sharingPricePkr: number
    quintPricePkr: number
    quadPricePkr: number
    triplePricePkr: number
    doublePricePkr: number
  }> = []

  const addCandidate = (
    pkg: SlimHomePackageRow,
    dep: SlimMatrixDepartureRow | null
  ) => {
    if (pkg.supplierId && inactiveSupplierIds.has(pkg.supplierId)) {
      return
    }
    const sharingPricePkr = toNonNegInt(
      dep?.sharingPriceOverridePkr ?? pkg.sharingPricePkr
    )
    const quintPricePkr = toNonNegInt(
      dep?.quintPriceOverridePkr ?? pkg.quintPricePkr
    )
    const quadPricePkr = toNonNegInt(
      dep?.quadPriceOverridePkr ?? pkg.quadPricePkr
    )
    const triplePricePkr = toNonNegInt(
      dep?.triplePriceOverridePkr ?? pkg.triplePricePkr
    )
    const doublePricePkr = toNonNegInt(
      dep?.doublePriceOverridePkr ?? pkg.doublePricePkr
    )
    const { lowestPositivePricePkr, lowestPositiveRoomType } =
      computeLowestOptionPrice({
        sharingPricePkr,
        quintPricePkr,
        quadPricePkr,
        triplePricePkr,
        doublePricePkr,
      })

    candidates.push({
      pkg,
      dep,
      lowestPositivePricePkr,
      lowestPositiveRoomType,
      sharingPricePkr,
      quintPricePkr,
      quadPricePkr,
      triplePricePkr,
      doublePricePkr,
    })
  }

  for (const row of depJoinedRows) {
    if (row.pkg.supplierId && inactiveSupplierIds.has(row.pkg.supplierId)) {
      continue
    }
    pkgIdsWithDep.add(row.pkg.id)
    addCandidate(row.pkg, row.dep)
  }
  for (const pkg of landOnlyPkgs) {
    if (!pkgIdsWithDep.has(pkg.id)) {
      addCandidate(pkg, null)
    }
  }

  if (candidates.length === 0) {
    return []
  }

  candidates.sort((a, b) => {
    const featuredDiff = Number(b.pkg.isFeatured) - Number(a.pkg.isFeatured)
    if (featuredDiff !== 0) return featuredDiff

    const da = a.dep?.departureDate ?? "9999-12-31"
    const dbDate = b.dep?.departureDate ?? "9999-12-31"
    if (da !== dbDate) return da.localeCompare(dbDate)

    const pa = a.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb

    return a.pkg.sortOrder - b.pkg.sortOrder
  })

  const selected = candidates.slice(0, maxCards)
  const hotelIdsNeeded = Array.from(
    new Set(
      selected
        .flatMap((c) => [c.pkg.makkahHotelId, c.pkg.madinahHotelId])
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

  return selected.map((c): PublicFlightGroupCardDto => {
    const { pkg, dep } = c
    const airline = pkg.airlineId
      ? (airlineById.get(pkg.airlineId) ?? null)
      : null
    const depCity = dep ? (cityById.get(dep.departureCityId) ?? null) : null
    const makkahRel = pkg.makkahHotelId
      ? (hotelById.get(pkg.makkahHotelId) ?? null)
      : null
    const madinahRel = pkg.madinahHotelId
      ? (hotelById.get(pkg.madinahHotelId) ?? null)
      : null

    const gatewayCode =
      pkg.packageMode === "land_only" && !depCity
        ? "KSA"
        : (depCity?.airportCode ?? "LHE").toUpperCase()
    const gatewayCityInfo = resolveAnyPakistanGatewayCity(gatewayCode)
    const gatewayCityName =
      pkg.packageMode === "land_only" && !depCity
        ? "Land-Only (Flexible Arrival)"
        : (gatewayCityInfo?.cityName ?? depCity?.cityName ?? gatewayCode)

    const arrivalAirportCode =
      toTrimmedStringOrNull(dep?.arrivalAirportCode)?.toUpperCase() ??
      (pkg.packageMode === "land_only" ? null : "JED")
    const returnAirportCode = arrivalAirportCode
    const homeRoutingInfo = resolveDepartureRoutingAndStops({
      packageMode: pkg.packageMode,
      gatewayCode,
      arrivalAirportCode,
      isRoundTrip: Boolean(dep?.returnDate || dep?.returnFlightNumber),
      dep,
      syncOutbound: null,
      airlineIsDirectAvailable: airline?.isDirectAvailable,
    })
    const sectorSummary = homeRoutingInfo.sectorSummary
    const homeLeadStays = normalizePublicStayLegs(pkg.stayLegsJson)
    const homeCitySequence = inferCitySequenceFromStays(
      homeLeadStays,
      arrivalAirportCode
    )

    const outboundDepartureTime =
      toTrimmedStringOrNull(dep?.outboundTime) ??
      /\b(\d{1,2}:\d{2})\b/.exec(dep?.flightScheduleSummary ?? "")?.[1] ??
      null

    const seatsRemaining = computeEffectiveDepartureSeatsRemaining(
      dep,
      pkg.packageMode
    )
    const totalSeats = dep ? dep.totalSeats : 50
    const departureStatus: PublicFlightGroupCardDto["departureStatus"] = dep
      ? dep.status === "closed"
        ? "sold_out"
        : dep.status
      : "land_only"

    const safeBatchCode = dep?.batchCode
      ? maskPublicVendorCode(dep.batchCode) || null
      : null

    const makkahName =
      sanitizeVendorFreeText(
        makkahRel?.name ??
          toTrimmedStringOrNull(pkg.makkahHotelNameSnapshot) ??
          "Makkah Hotel"
      ) || "Makkah Hotel"
    const makkahShuttle = makkahRel?.isShuttle ?? Boolean(pkg.makkahIsShuttle)
    const makkahMeters =
      makkahRel?.distanceMeters ?? pkg.makkahDistanceMeters ?? null
    const makkahStars =
      makkahRel?.stars ?? normalizeHotelStarRating(pkg.makkahStars)
    const makkahRoad = makkahRel?.road ?? null
    const makkahEntry = registerHotelEntry(
      hotelsByKey,
      {
        name: makkahName,
        city: "makkah",
        stars: makkahStars,
        distanceMeters: makkahMeters,
        road: makkahRoad,
        isShuttle: makkahShuttle,
        explicitHotelId: pkg.makkahHotelId,
      },
      lookup
    )

    const rawMadinahName =
      madinahRel?.name ?? toTrimmedStringOrNull(pkg.madinahHotelNameSnapshot)
    const madinahName = rawMadinahName
      ? sanitizeVendorFreeText(rawMadinahName) || rawMadinahName
      : null
    const madinahShuttle =
      madinahRel?.isShuttle ?? Boolean(pkg.madinahIsShuttle)
    const madinahMeters =
      madinahRel?.distanceMeters ?? pkg.madinahDistanceMeters ?? null
    const madinahStars =
      madinahRel?.stars ?? normalizeHotelStarRating(pkg.madinahStars)
    const madinahRoad = madinahRel?.road ?? null
    const madinahEntry = madinahName
      ? registerHotelEntry(
          hotelsByKey,
          {
            name: madinahName,
            city: "madinah",
            stars: madinahStars,
            distanceMeters: madinahMeters,
            road: madinahRoad,
            isShuttle: madinahShuttle,
            explicitHotelId: pkg.madinahHotelId,
          },
          lookup
        )
      : null

    const homeGifted = sanitizeCardGiftedInclusions(
      pkg.giftedInclusions,
      undefined
    )
    const homeBaggage = resolveAuthoritativeBaggageAllowance({
      depBaggageAllowance: dep?.baggageAllowance,
      outboundBaggageKg: dep?.outboundBaggageKg,
      returnBaggageKg: dep?.returnBaggageKg,
    })
    const homeInfantPricePkr = resolveLeadPackageInfantPricePkr(pkg)
    const homeMakkahOrSimilar = getMemoizedCanonicalHotel(
      "makkah",
      makkahName,
      lookup.canonicalMemo
    ).orSimilar
    const homeMadinahOrSimilar = madinahName
      ? getMemoizedCanonicalHotel(
          "madinah",
          madinahName,
          lookup.canonicalMemo
        ).orSimilar
      : false

    const previewOption = buildHydratedPublicOptionDto({
      optionCode: buildOptionCode(pkg.id, pkg.vendorExternalRef ?? "base"),
      title: madinahEntry
        ? `${makkahEntry.name} & ${madinahEntry.name}`
        : makkahEntry.name,
      makkahNights: pkg.makkahNights,
      madinahNights: pkg.madinahNights,
      makkahEntry,
      madinahEntry,
      orSimilar: Boolean(homeMakkahOrSimilar || homeMadinahOrSimilar),
      makkahOrSimilar: homeMakkahOrSimilar,
      madinahOrSimilar: homeMadinahOrSimilar,
      stays: homeLeadStays,
      seatsRemaining,
      includesVisa: pkg.includesVisa,
      includesTransport: pkg.includesTransport,
      includesZiyarat: pkg.includesZiyarat,
      giftedInclusions: homeGifted,
      mealIncluded:
        typeof pkg.inFlightMealIncluded === "boolean"
          ? pkg.inFlightMealIncluded
          : null,
      hotelMealPlan: pkg.hotelMealPlan ?? "room_only",
      baggageAllowance: homeBaggage,
      sourcePackageId: pkg.id,
      sourceDepartureId: dep?.id ?? null,
      sharingPricePkr: c.sharingPricePkr,
      quintPricePkr: c.quintPricePkr,
      quadPricePkr: c.quadPricePkr,
      triplePricePkr: c.triplePricePkr,
      doublePricePkr: c.doublePricePkr,
      childWithoutBedPricePkr: toNonNegInt(pkg.childWithoutBedPricePkr),
      infantPricePkr: homeInfantPricePkr,
      lowestPositivePricePkr: c.lowestPositivePricePkr,
      lowestPositiveRoomType: c.lowestPositiveRoomType,
    })

    const canonicalFlightKey = computeCanonicalFlightKey({
      packageMode: pkg.packageMode,
      gatewayCode,
      arrivalAirportCode,
      outboundDate: dep?.departureDate ?? null,
      returnDate: dep?.returnDate ?? null,
      airlineIataCode: airline?.iataCode ?? null,
      outboundFlightNumber: dep?.outboundFlightNumber ?? null,
      returnFlightNumber: dep?.returnFlightNumber ?? null,
    })

    return {
      packageId: pkg.id,
      departureId: dep?.id ?? null,
      slug: pkg.slug,
      batchCode: safeBatchCode,
      title: sanitizeVendorFreeText(pkg.title) || pkg.title,
      tier: pkg.tier,
      packageMode: pkg.packageMode,
      durationDays: pkg.durationDays,
      makkahNights: pkg.makkahNights,
      madinahNights: pkg.madinahNights,
      gatewayCode,
      gatewayCityName,
      arrivalAirportCode,
      returnAirportCode,
      sectorSummary,
      airlineName: airline?.name ?? null,
      airlineIataCode: airline?.iataCode ?? null,
      airlineLogoUrl: airline?.logoUrl ?? null,
      outboundFlightNumber: dep?.outboundFlightNumber ?? null,
      outboundDate: dep?.departureDate ?? null,
      outboundDepartureTime,
      outboundArrivalTime: null,
      outboundTimeWindow: classifyTimeWindow(outboundDepartureTime),
      outboundArrivesNextDay: false,
      returnFlightNumber: dep?.returnFlightNumber ?? null,
      returnDate: dep?.returnDate ?? null,
      returnDepartureTime: null,
      returnArrivalTime: null,
      returnArrivesNextDay: false,
      baggageAllowance: homeBaggage,
      mealIncluded:
        typeof pkg.inFlightMealIncluded === "boolean"
          ? pkg.inFlightMealIncluded
          : null,
      isDirect: homeRoutingInfo.isDirect,
      stopsCount: homeRoutingInfo.stopsCount,
      viaAirportCode: homeRoutingInfo.viaAirportCode,
      segments: homeRoutingInfo.segments,
      seatsPlus: dep?.seatsPlus === true,
      citySequence: homeCitySequence,
      seatsRemaining,
      totalSeats,
      departureStatus,
      includesVisa: pkg.includesVisa,
      includesTransport: pkg.includesTransport,
      includesZiyarat: pkg.includesZiyarat,
      giftedInclusions: homeGifted,
      ...(canonicalFlightKey ? { canonicalFlightKey } : {}),
      contributingPackageIds: [pkg.id],
      totalOptionsCount: 1,
      matchingOptionsCount: 1,
      lowestMatchingPkr: c.lowestPositivePricePkr,
      lowestMatchingRoomType: c.lowestPositiveRoomType,
      previewOption,
      closestMakkahMeters: makkahEntry.distanceMeters,
      infantPricePkr: homeInfantPricePkr,
      isFeatured: pkg.isFeatured,
    }
  })
}

const loadHomeFeaturedFlightsCached = createPublicCachedLoader(
  async (): Promise<PublicFlightGroupCardDto[]> =>
    fetchPublicHomeFeaturedFlightsTop(24),
  ["public-home-featured-flights-v1"],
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
    const [depRows, cityRows, airlineRows, supplierRows] = await Promise.all([
      db
        .select({
          packageId: schema.groupDepartures.packageId,
          departureCityId: schema.groupDepartures.departureCityId,
          arrivalAirportCode: schema.groupDepartures.arrivalAirportCode,
          departureDate: schema.groupDepartures.departureDate,
          returnDate: schema.groupDepartures.returnDate,
          outboundFlightNumber: schema.groupDepartures.outboundFlightNumber,
          returnFlightNumber: schema.groupDepartures.returnFlightNumber,
          stopsCount: schema.groupDepartures.stopsCount,
          viaAirportCode: schema.groupDepartures.viaAirportCode,
          canonicalFlightKey: schema.groupDepartures.canonicalFlightKey,
          status: schema.groupDepartures.status,
        })
        .from(schema.groupDepartures)
        .where(
          and(
            eq(schema.groupDepartures.departureDate, baseOutboundDate),
            ne(schema.groupDepartures.status, "closed")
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

    const prefilteredDeps: typeof depRows = []
    const candidatePkgIds = new Set<string>()
    for (const dep of depRows) {
      if (dep.packageId === basePkgId) continue
      if (dep.departureDate !== baseOutboundDate) continue
      if (dep.status === "closed") continue
      const depReturn = dep.returnDate || "OW"
      if (depReturn !== baseReturnDate) continue
      const depArrival =
        (dep.arrivalAirportCode ?? "JED").trim().toUpperCase() || "JED"
      if (depArrival !== baseArrivalCode) continue
      const depCityCode = (
        cityById.get(dep.departureCityId)?.airportCode ?? ""
      )
        .trim()
        .toUpperCase()
      if (depCityCode && depCityCode !== baseGatewayCode) continue
      candidatePkgIds.add(dep.packageId)
      prefilteredDeps.push(dep)
    }

    if (candidatePkgIds.size === 0) {
      return [basePkgId]
    }

    const candidateList = Array.from(candidatePkgIds)
    const pkgRows: Array<{
      id: string
      packageMode: UmrahPackageMode
      isActive: boolean
      airlineId: string | null
      supplierId: string | null
    }> = []
    for (let i = 0; i < candidateList.length; i += 200) {
      const chunk = candidateList.slice(i, i + 200)
      const rows = await db
        .select({
          id: schema.groupPackages.id,
          packageMode: schema.groupPackages.packageMode,
          isActive: schema.groupPackages.isActive,
          airlineId: schema.groupPackages.airlineId,
          supplierId: schema.groupPackages.supplierId,
        })
        .from(schema.groupPackages)
        .where(
          and(
            inArray(schema.groupPackages.id, chunk),
            eq(schema.groupPackages.isActive, true),
            eq(schema.groupPackages.packageMode, "with_flight")
          )
        )
      pkgRows.push(...rows)
    }

    const activePkgById = new Map<
      string,
      {
        id: string
        airlineId: string | null
        supplierId: string | null
      }
    >()
    for (const p of pkgRows) {
      if (
        p.id === basePkgId ||
        p.packageMode !== "with_flight" ||
        (p as { isActive?: boolean }).isActive === false ||
        (p.supplierId && inactiveSupplierIds.has(p.supplierId))
      ) {
        continue
      }
      activePkgById.set(p.id, {
        id: p.id,
        airlineId: p.airlineId,
        supplierId: p.supplierId,
      })
    }

    const activeStemDeps: Array<{ packageId: string; depKey: string }> = []
    for (const dep of prefilteredDeps) {
      const candidatePkg = activePkgById.get(dep.packageId)
      if (!candidatePkg) continue
      const depCityCode = (
        cityById.get(dep.departureCityId)?.airportCode ?? baseGatewayCode
      )
        .trim()
        .toUpperCase()
      const depArrival =
        (dep.arrivalAirportCode ?? "JED").trim().toUpperCase() || "JED"
      const depAirlineIata = candidatePkg.airlineId
        ? (airlineById.get(candidatePkg.airlineId) ?? null)
        : null
      const persistedKey =
        typeof dep.canonicalFlightKey === "string" &&
        dep.canonicalFlightKey.split(":").length === 9
          ? dep.canonicalFlightKey
          : null
      const depKey =
        persistedKey ||
        buildNormalizedCanonicalFlightKey({
          gatewayCode: depCityCode || baseGatewayCode,
          arrivalAirportCode: depArrival,
          outboundDate: dep.departureDate,
          returnDate: dep.returnDate,
          airlineIataCode: depAirlineIata,
          outboundFlightNumber: dep.outboundFlightNumber,
          returnFlightNumber: dep.returnFlightNumber ?? null,
          packageMode: "with_flight",
          stopsCount: dep.stopsCount ?? 0,
          viaAirportCode: dep.viaAirportCode ?? null,
        })
      if (!depKey) continue
      activeStemDeps.push({ packageId: dep.packageId, depKey })
    }

    const clusterMap = buildCanonicalFlightClusterMap([
      canonicalKey,
      ...activeStemDeps.map((d) => d.depKey),
    ])
    const baseClusterKey = clusterMap.get(canonicalKey) ?? canonicalKey
    const matchingIds = activeStemDeps
      .filter((d) => (clusterMap.get(d.depKey) ?? d.depKey) === baseClusterKey)
      .map((d) => d.packageId)

    return Array.from(new Set([basePkgId, ...matchingIds]))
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
