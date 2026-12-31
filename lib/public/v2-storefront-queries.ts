import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm"
import { db, type DbOrTx } from "@/db"
import { airlines, departureCities } from "@/db/schema/catalog"
import { customerQuoteOptions, customerQuotes, customers } from "@/db/schema/crm-quotes"
import {
  parseQuoteOptionImmutableSnapshotJsonb,
  parseRoomMixJsonb,
  parseStringArrayJsonb,
  type QuoteOptionImmutableSnapshot,
} from "@/db/schema/jsonb-parsers"
import {
  umrahFlightGroups,
  umrahPackageOptions,
  umrahPackageStayLegs,
} from "@/db/schema/packages-v2"
import type { CustomerQuoteStatus } from "@/db/schema/shared-enums"
import { getTodayPktIso } from "@/lib/domain/date-formatters"
import { redactQuoteSnapshotForRole } from "@/lib/domain/v2-admin-ops"
import {
  assertZeroWholesaleLeakInPublicDto,
  MAX_COMPARE_FINALISTS,
  stripWholesaleKeysFromPublicObject,
  type PublicCompareCandidate,
  type PublicCompareHotelSummary,
  type PublicCompareStayLeg,
} from "@/lib/public/family-compare"
import { maskVendorCodePrefix } from "@/lib/v2-engine/vendor-policy"

// ==========================================
// CONSTANTS & PUBLIC RETURN TYPES
// ==========================================

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PUBLIC_QUOTE_TOKEN_RE = /^[a-f0-9]{24,128}$/i

export interface PublicLandOnlyFilters {
  tier?: string
  maxPricePkr?: number
  minNights?: number
  maxNights?: number
  mealPlan?: string
  search?: string
}

export type PublicV2ExpiredReason = "departed" | "sold_out" | "closed"

export type PublicV2PackageResolution =
  | { kind: "not_found" }
  | { kind: "live"; option: PublicCompareCandidate }
  | {
      kind: "expired_recovery"
      expiredOption: PublicCompareCandidate
      expiredReason: PublicV2ExpiredReason
      replacements: PublicCompareCandidate[]
    }

export interface PublicSharedQuoteOptionDto {
  id: string
  optionOrder: number
  label: string
  sourceKind: string
  primaryRoomTier: string | null
  roomMix: Array<{
    roomTier: "sharing" | "quint" | "quad" | "triple" | "double"
    paxCount: number
    roomCount?: number
    unitRetailPkr: number
  }>
  snapshot: QuoteOptionImmutableSnapshot
  totalRetailPkr: number
  deltaFromCheapestPkr: number | null
  isCheapest: boolean
  isRecommended: boolean
  isSelectedByCustomer: boolean
}

export interface PublicSharedQuoteDto {
  quoteCode: string
  title: string
  customerName: string
  status: CustomerQuoteStatus
  adults: number
  children: number
  childrenWithoutBed: number
  infants: number
  validUntilIso: string | null
  isExpired: boolean
  customerNotes: string | null
  updatedAtIso: string
  cheapestRetailPkr: number | null
  options: PublicSharedQuoteOptionDto[]
}

// ==========================================
// INTERNAL PROJECTION HELPERS (RETAIL-ONLY)
// ==========================================

interface V2JoinedRow {
  id: string
  slug: string
  optionCode: string
  title: string
  tier: string
  totalMakkahNights: number
  totalMadinahNights: number
  hotelMealPlan: string
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  giftedInclusions: unknown
  sharingPkr: number | null
  quintPkr: number | null
  quadPkr: number | null
  triplePkr: number | null
  doublePkr: number | null
  cwbPkr: number | null
  infantPkr: number | null
  leadPricePkr: number | null
  promoDiscountPkr: number | null
  promoEndsAt: Date | string | null
  isPublished: boolean
  visibilityMode: string
  archivedAt: Date | string | null
  fgId: string
  batchCode: string
  packageMode: "with_flight" | "land_only"
  airlineId: string | null
  airlineNameSnapshot: string | null
  departureCityId: string | null
  arrivalAirportCode: string | null
  departureDate: string | null
  returnDate: string | null
  durationDays: number | null
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  baggageLabel: string | null
  totalSeats: number
  bookedSeats: number
  localUnconfirmedHolds: number
  fgStatus: string
  fgVisibilityMode: string
  fgArchivedAt: Date | string | null
  airlineName: string | null
  airlineIata: string | null
  gatewayCode: string | null
  gatewayCityName: string | null
}

interface StayLegRow {
  packageOptionId: string
  legOrder: number
  city: "makkah" | "madinah"
  hotelNameSnapshot: string
  starsSnapshot: number | null
  distanceMetersSnapshot: number | null
  isShuttle: boolean
  propertyGuarantee: string
  nights: number
}

const V2_RETAIL_SELECT = {
  id: umrahPackageOptions.id,
  slug: umrahPackageOptions.slug,
  optionCode: umrahPackageOptions.optionCode,
  title: umrahPackageOptions.title,
  tier: umrahPackageOptions.tier,
  totalMakkahNights: umrahPackageOptions.totalMakkahNights,
  totalMadinahNights: umrahPackageOptions.totalMadinahNights,
  hotelMealPlan: umrahPackageOptions.hotelMealPlan,
  includesVisa: umrahPackageOptions.includesVisa,
  includesTransport: umrahPackageOptions.includesTransport,
  includesZiyarat: umrahPackageOptions.includesZiyarat,
  giftedInclusions: umrahPackageOptions.giftedInclusions,
  sharingPkr: umrahPackageOptions.sharingPkr,
  quintPkr: umrahPackageOptions.quintPkr,
  quadPkr: umrahPackageOptions.quadPkr,
  triplePkr: umrahPackageOptions.triplePkr,
  doublePkr: umrahPackageOptions.doublePkr,
  cwbPkr: umrahPackageOptions.cwbPkr,
  infantPkr: umrahPackageOptions.infantPkr,
  leadPricePkr: umrahPackageOptions.leadPricePkr,
  promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
  promoEndsAt: umrahPackageOptions.promoEndsAt,
  isPublished: umrahPackageOptions.isPublished,
  visibilityMode: umrahPackageOptions.visibilityMode,
  archivedAt: umrahPackageOptions.archivedAt,
  fgId: umrahFlightGroups.id,
  batchCode: umrahFlightGroups.batchCode,
  packageMode: umrahFlightGroups.packageMode,
  airlineId: umrahFlightGroups.airlineId,
  airlineNameSnapshot: umrahFlightGroups.airlineNameSnapshot,
  departureCityId: umrahFlightGroups.departureCityId,
  arrivalAirportCode: umrahFlightGroups.arrivalAirportCode,
  departureDate: umrahFlightGroups.departureDate,
  returnDate: umrahFlightGroups.returnDate,
  durationDays: umrahFlightGroups.durationDays,
  isDirect: umrahFlightGroups.isDirect,
  stopsCount: umrahFlightGroups.stopsCount,
  viaAirportCode: umrahFlightGroups.viaAirportCode,
  baggageLabel: umrahFlightGroups.baggageLabel,
  totalSeats: umrahFlightGroups.totalSeats,
  bookedSeats: umrahFlightGroups.bookedSeats,
  localUnconfirmedHolds: umrahFlightGroups.localUnconfirmedHolds,
  fgStatus: umrahFlightGroups.status,
  fgVisibilityMode: umrahFlightGroups.visibilityMode,
  fgArchivedAt: umrahFlightGroups.archivedAt,
  airlineName: airlines.name,
  airlineIata: airlines.iataCode,
  gatewayCode: departureCities.airportCode,
  gatewayCityName: departureCities.cityName,
} as const

function toIsoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString()
  }
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

function normalizeRetailAmount(
  value: number | null | undefined
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null
  }
  return Math.round(value)
}

function positiveOrNull(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null
  }
  return Math.round(value)
}

function deriveLeadPricePkr(
  explicitLead: number | null | undefined,
  tiers: ReadonlyArray<number | null>
): number | null {
  if (typeof explicitLead === "number" && Number.isFinite(explicitLead) && explicitLead > 0) {
    return Math.round(explicitLead)
  }
  const positives = tiers.filter(
    (price): price is number =>
      typeof price === "number" && Number.isFinite(price) && price > 0
  )
  if (positives.length > 0) {
    return Math.min(...positives)
  }
  if (explicitLead === 0 || tiers.some((price) => price === 0)) {
    return 0
  }
  return null
}

function summarizeCityHotel(
  legs: ReadonlyArray<StayLegRow>,
  city: "makkah" | "madinah",
  fallbackTotalNights: number
): PublicCompareHotelSummary | null {
  const cityLegs = legs.filter((leg) => leg.city === city)
  const first = cityLegs[0]
  if (!first) return null
  const summedNights = cityLegs.reduce((sum, leg) => sum + leg.nights, 0)
  return {
    name: first.hotelNameSnapshot.trim(),
    stars: first.starsSnapshot ?? null,
    distanceMeters: first.distanceMetersSnapshot ?? null,
    isShuttle: Boolean(first.isShuttle),
    nights: fallbackTotalNights > 0 ? fallbackTotalNights : summedNights,
    orSimilar: first.propertyGuarantee === "or_similar_pool",
  }
}

function mapV2RowToCompareCandidate(
  row: V2JoinedRow,
  legs: ReadonlyArray<StayLegRow>
): PublicCompareCandidate {
  const orderedLegs = [...legs].sort((a, b) => a.legOrder - b.legOrder)
  const stayLegs: PublicCompareStayLeg[] = orderedLegs.map((leg) => ({
    legOrder: leg.legOrder,
    city: leg.city,
    hotelName: leg.hotelNameSnapshot.trim(),
    nights: leg.nights,
    distanceMeters: leg.distanceMetersSnapshot ?? null,
    isShuttle: Boolean(leg.isShuttle),
    stars: leg.starsSnapshot ?? null,
  }))

  const sharingPkr = normalizeRetailAmount(row.sharingPkr)
  const quintPkr = normalizeRetailAmount(row.quintPkr)
  const quadPkr = normalizeRetailAmount(row.quadPkr)
  const triplePkr = normalizeRetailAmount(row.triplePkr)
  const doublePkr = normalizeRetailAmount(row.doublePkr)
  const cwbPkr = normalizeRetailAmount(row.cwbPkr)
  const infantPkr = normalizeRetailAmount(row.infantPkr)
  const totalNights = row.totalMakkahNights + row.totalMadinahNights
  const seatsRemaining =
    row.packageMode === "land_only"
      ? null
      : Math.max(0, row.totalSeats - row.bookedSeats - row.localUnconfirmedHolds)

  return {
    id: row.id,
    slug: row.slug,
    code: maskVendorCodePrefix(row.optionCode || row.batchCode || "ART-PKG"),
    title: row.title.trim(),
    tier: row.tier,
    packageMode: row.packageMode,
    durationDays:
      row.durationDays && row.durationDays > 0
        ? row.durationDays
        : Math.max(1, totalNights > 0 ? totalNights + 1 : 1),
    airlineName:
      row.packageMode === "land_only"
        ? null
        : row.airlineName?.trim() || row.airlineNameSnapshot?.trim() || null,
    airlineIata: row.packageMode === "land_only" ? null : row.airlineIata ?? null,
    gatewayCode: row.packageMode === "land_only" ? null : row.gatewayCode ?? null,
    gatewayCityName:
      row.packageMode === "land_only" ? null : row.gatewayCityName ?? null,
    arrivalAirportCode:
      row.packageMode === "land_only" ? null : row.arrivalAirportCode ?? null,
    isDirect: row.packageMode === "land_only" ? false : Boolean(row.isDirect),
    stopsCount: row.packageMode === "land_only" ? 0 : row.stopsCount,
    viaAirportCode:
      row.packageMode === "land_only" ? null : row.viaAirportCode ?? null,
    departureDate:
      row.packageMode === "land_only" ? null : row.departureDate ?? null,
    returnDate: row.packageMode === "land_only" ? null : row.returnDate ?? null,
    baggageLabel:
      row.packageMode === "land_only" ? null : row.baggageLabel ?? null,
    seatsRemaining,
    makkahHotel: summarizeCityHotel(orderedLegs, "makkah", row.totalMakkahNights),
    madinahHotel: summarizeCityHotel(orderedLegs, "madinah", row.totalMadinahNights),
    stayLegs,
    includesVisa: Boolean(row.includesVisa),
    includesTransport: Boolean(row.includesTransport),
    includesZiyarat: Boolean(row.includesZiyarat),
    giftedInclusions: parseStringArrayJsonb(row.giftedInclusions),
    hotelMealPlan: row.hotelMealPlan,
    sharingPkr,
    quintPkr,
    quadPkr,
    triplePkr,
    doublePkr,
    cwbPkr,
    infantPkr,
    leadPricePkr: deriveLeadPricePkr(row.leadPricePkr, [
      sharingPkr,
      quintPkr,
      quadPkr,
      triplePkr,
      doublePkr,
    ]),
    promoDiscountPkr: positiveOrNull(row.promoDiscountPkr),
    promoEndsAtIso: toIsoOrNull(row.promoEndsAt),
  }
}

async function fetchStayLegsMap(
  optionIds: readonly string[],
  database: DbOrTx
): Promise<Map<string, StayLegRow[]>> {
  const map = new Map<string, StayLegRow[]>()
  if (optionIds.length === 0) return map

  const rows = await database
    .select({
      packageOptionId: umrahPackageStayLegs.packageOptionId,
      legOrder: umrahPackageStayLegs.legOrder,
      city: umrahPackageStayLegs.city,
      hotelNameSnapshot: umrahPackageStayLegs.hotelNameSnapshot,
      starsSnapshot: umrahPackageStayLegs.starsSnapshot,
      distanceMetersSnapshot: umrahPackageStayLegs.distanceMetersSnapshot,
      isShuttle: umrahPackageStayLegs.isShuttle,
      propertyGuarantee: umrahPackageStayLegs.propertyGuarantee,
      nights: umrahPackageStayLegs.nights,
    })
    .from(umrahPackageStayLegs)
    .where(inArray(umrahPackageStayLegs.packageOptionId, [...optionIds]))
    .orderBy(asc(umrahPackageStayLegs.legOrder))

  for (const row of rows) {
    const existing = map.get(row.packageOptionId)
    if (existing) {
      existing.push(row)
    } else {
      map.set(row.packageOptionId, [row])
    }
  }
  return map
}

function compareCandidatesByPriceThenTitle(
  a: PublicCompareCandidate,
  b: PublicCompareCandidate
): number {
  const aPrice =
    a.leadPricePkr !== null && a.leadPricePkr > 0
      ? a.leadPricePkr
      : Number.POSITIVE_INFINITY
  const bPrice =
    b.leadPricePkr !== null && b.leadPricePkr > 0
      ? b.leadPricePkr
      : Number.POSITIVE_INFINITY
  if (aPrice !== bPrice) return aPrice - bPrice
  return a.title.localeCompare(b.title)
}

function applyLandOnlyFilters(
  candidates: readonly PublicCompareCandidate[],
  filters?: PublicLandOnlyFilters
): PublicCompareCandidate[] {
  if (!filters) return [...candidates]
  const tier = filters.tier?.trim().toLowerCase() || ""
  const mealPlan = filters.mealPlan?.trim().toLowerCase() || ""
  const search = filters.search?.trim().toLowerCase() || ""
  const maxPricePkr =
    typeof filters.maxPricePkr === "number" &&
    Number.isFinite(filters.maxPricePkr) &&
    filters.maxPricePkr > 0
      ? filters.maxPricePkr
      : null
  const minNights =
    typeof filters.minNights === "number" &&
    Number.isFinite(filters.minNights) &&
    filters.minNights > 0
      ? filters.minNights
      : null
  const maxNights =
    typeof filters.maxNights === "number" &&
    Number.isFinite(filters.maxNights) &&
    filters.maxNights > 0
      ? filters.maxNights
      : null

  return candidates.filter((item) => {
    if (tier && item.tier.toLowerCase() !== tier) {
      return false
    }
    if (mealPlan && item.hotelMealPlan.toLowerCase() !== mealPlan) {
      return false
    }
    if (maxPricePkr !== null) {
      if (item.leadPricePkr === null || item.leadPricePkr <= 0) return false
      if (item.leadPricePkr > maxPricePkr) return false
    }
    const totalNights =
      item.stayLegs.length > 0
        ? item.stayLegs.reduce((sum, leg) => sum + leg.nights, 0)
        : (item.makkahHotel?.nights ?? 0) + (item.madinahHotel?.nights ?? 0)
    if (minNights !== null && totalNights < minNights) {
      return false
    }
    if (maxNights !== null && totalNights > maxNights) {
      return false
    }
    if (search) {
      const haystack = [
        item.title,
        item.code,
        item.makkahHotel?.name ?? "",
        item.madinahHotel?.name ?? "",
        ...item.stayLegs.map((leg) => leg.hotelName),
      ]
        .join(" ")
        .toLowerCase()
      if (!haystack.includes(search)) {
        return false
      }
    }
    return true
  })
}

function buildFallbackSnapshot(
  sourceKind: string,
  capturedAt: Date
): QuoteOptionImmutableSnapshot {
  const safeKind =
    sourceKind === "umrah_package" ||
    sourceKind === "group_ticket" ||
    sourceKind === "live_gds" ||
    sourceKind === "hotels_only"
      ? sourceKind
      : "custom_mix"
  return {
    schemaVersion: 1,
    capturedAtIso: capturedAt.toISOString(),
    sourceKind: safeKind,
    stays: [],
  }
}

// ==========================================
// EXPORTED PUBLIC RETAIL-ONLY QUERIES
// ==========================================

/**
 * Fetches published Land-Only Umrah packages from normalized V2 `umrah_package_options`.
 */
export async function queryPublicLandOnlyPackages(
  filters?: PublicLandOnlyFilters,
  database: DbOrTx = db
): Promise<PublicCompareCandidate[]> {
  let v2Candidates: PublicCompareCandidate[] = []

  try {
    const v2Rows = await database
      .select(V2_RETAIL_SELECT)
      .from(umrahPackageOptions)
      .innerJoin(
        umrahFlightGroups,
        eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
      )
      .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .where(
        and(
          eq(umrahFlightGroups.packageMode, "land_only"),
          eq(umrahFlightGroups.visibilityMode, "live"),
          isNull(umrahFlightGroups.archivedAt),
          eq(umrahPackageOptions.isPublished, true),
          eq(umrahPackageOptions.visibilityMode, "live"),
          isNull(umrahPackageOptions.archivedAt)
        )
      )

    const stayLegsMap = await fetchStayLegsMap(
      v2Rows.map((row) => row.id),
      database
    )
    v2Candidates = v2Rows.map((row) =>
      mapV2RowToCompareCandidate(row, stayLegsMap.get(row.id) ?? [])
    )
  } catch {
    return []
  }

  const merged = applyLandOnlyFilters(v2Candidates, filters).sort(
    compareCandidatesByPriceThenTitle
  )

  assertZeroWholesaleLeakInPublicDto(merged)
  return merged
}

/**
 * Resolves up to 3 comparison finalists by UUID or slug from V2 `umrah_package_options`,
 * preserving the caller's exact input order.
 */
export async function queryPublicCompareCandidatesByIds(
  idsOrSlugs: readonly string[],
  database: DbOrTx = db
): Promise<PublicCompareCandidate[]> {
  const normalizedInputs: string[] = []
  const seenInputs = new Set<string>()
  for (const raw of idsOrSlugs) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seenInputs.has(key)) continue
    seenInputs.add(key)
    normalizedInputs.push(trimmed)
    if (normalizedInputs.length >= MAX_COMPARE_FINALISTS) break
  }

  if (normalizedInputs.length === 0) return []

  const uuidList = normalizedInputs.filter((value) => UUID_RE.test(value))
  const slugList = normalizedInputs
    .filter((value) => !UUID_RE.test(value))
    .map((value) => value.toLowerCase())

  const matchV2 =
    uuidList.length > 0 && slugList.length > 0
      ? or(
          inArray(umrahPackageOptions.id, uuidList),
          inArray(umrahPackageOptions.slug, slugList)
        )
      : uuidList.length > 0
        ? inArray(umrahPackageOptions.id, uuidList)
        : inArray(umrahPackageOptions.slug, slugList)

  const lookup = new Map<string, PublicCompareCandidate>()

  try {
    const v2Rows = await database
      .select(V2_RETAIL_SELECT)
      .from(umrahPackageOptions)
      .innerJoin(
        umrahFlightGroups,
        eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
      )
      .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .where(
        and(
          matchV2,
          eq(umrahPackageOptions.isPublished, true),
          eq(umrahPackageOptions.visibilityMode, "live"),
          isNull(umrahPackageOptions.archivedAt),
          eq(umrahFlightGroups.visibilityMode, "live"),
          isNull(umrahFlightGroups.archivedAt)
        )
      )

    const stayLegsMap = await fetchStayLegsMap(
      v2Rows.map((row) => row.id),
      database
    )
    const v2Candidates = v2Rows.map((row) =>
      mapV2RowToCompareCandidate(row, stayLegsMap.get(row.id) ?? [])
    )

    for (const item of v2Candidates) {
      lookup.set(item.id.toLowerCase(), item)
      lookup.set(item.slug.toLowerCase(), item)
    }
  } catch {
    return []
  }

  const ordered: PublicCompareCandidate[] = []
  const seenResolvedIds = new Set<string>()
  for (const input of normalizedInputs) {
    const matched = lookup.get(input.toLowerCase())
    if (!matched || seenResolvedIds.has(matched.id)) continue
    seenResolvedIds.add(matched.id)
    ordered.push(matched)
  }

  assertZeroWholesaleLeakInPublicDto(ordered)
  return ordered
}

/**
 * Returns up to `limit` active upcoming Umrah options (both `with_flight` and `land_only`)
 * so visitors on `/compare` can easily add or swap finalists.
 */
export async function queryPublicComparePickerPool(
  limit = 24,
  database: DbOrTx = db
): Promise<PublicCompareCandidate[]> {
  const safeLimit = Math.max(1, Math.min(48, Math.trunc(limit)))
  const todayPktIso = getTodayPktIso()

  let v2Candidates: PublicCompareCandidate[] = []

  try {
    const v2Rows = await database
      .select(V2_RETAIL_SELECT)
      .from(umrahPackageOptions)
      .innerJoin(
        umrahFlightGroups,
        eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
      )
      .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .where(
        and(
          eq(umrahPackageOptions.isPublished, true),
          eq(umrahPackageOptions.visibilityMode, "live"),
          isNull(umrahPackageOptions.archivedAt),
          eq(umrahFlightGroups.visibilityMode, "live"),
          isNull(umrahFlightGroups.archivedAt),
          or(
            eq(umrahFlightGroups.packageMode, "land_only"),
            and(
              inArray(umrahFlightGroups.status, ["open", "filling_fast"]),
              gte(umrahFlightGroups.departureDate, todayPktIso),
              sql`(${umrahFlightGroups.totalSeats} - ${umrahFlightGroups.bookedSeats} - ${umrahFlightGroups.localUnconfirmedHolds}) > 0`
            )
          )
        )
      )
      .limit(safeLimit)

    const stayLegsMap = await fetchStayLegsMap(
      v2Rows.map((row) => row.id),
      database
    )
    v2Candidates = v2Rows.map((row) =>
      mapV2RowToCompareCandidate(row, stayLegsMap.get(row.id) ?? [])
    )
  } catch {
    return []
  }

  const pool = v2Candidates
    .sort((a, b) => {
      const aDate = a.departureDate ?? "9999-12-31"
      const bDate = b.departureDate ?? "9999-12-31"
      if (aDate !== bDate) return aDate.localeCompare(bDate)
      return compareCandidatesByPriceThenTitle(a, b)
    })
    .slice(0, safeLimit)

  assertZeroWholesaleLeakInPublicDto(pool)
  return pool
}

/**
 * Resolves a V2 `umrah_package_options` slug for `/umrah-packages/[slug]` (`RT-08`).
 * Returns `expired_recovery` with up to 6 live upcoming replacement options instead of `404`
 * when a flight has departed, sold out, closed, or been archived.
 */
export async function resolvePublicV2PackageOrExpiredRecovery(
  slug: string,
  nowMs: number = Date.now(),
  database: DbOrTx = db
): Promise<PublicV2PackageResolution> {
  const cleanSlug = slug.trim().toLowerCase()
  if (!cleanSlug) return { kind: "not_found" }

  const todayPktIso = getTodayPktIso(new Date(nowMs))

  let targetRow: V2JoinedRow | undefined
  let targetStayLegsMap: Map<string, StayLegRow[]>
  try {
    const targetRows = await database
      .select(V2_RETAIL_SELECT)
      .from(umrahPackageOptions)
      .innerJoin(
        umrahFlightGroups,
        eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
      )
      .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .where(eq(umrahPackageOptions.slug, cleanSlug))
      .limit(1)

    targetRow = targetRows[0]
    if (!targetRow) {
      return { kind: "not_found" }
    }
    targetStayLegsMap = await fetchStayLegsMap([targetRow.id], database)
  } catch {
    return { kind: "not_found" }
  }
  const targetCandidate = mapV2RowToCompareCandidate(
    targetRow,
    targetStayLegsMap.get(targetRow.id) ?? []
  )

  const seatsRemaining =
    targetRow.packageMode === "land_only"
      ? null
      : Math.max(
          0,
          targetRow.totalSeats -
            targetRow.bookedSeats -
            targetRow.localUnconfirmedHolds
        )

  const isDeparted =
    targetRow.packageMode !== "land_only" &&
    targetRow.departureDate !== null &&
    targetRow.departureDate < todayPktIso
  const isSoldOut =
    targetRow.packageMode !== "land_only" &&
    (targetRow.fgStatus === "sold_out" ||
      (seatsRemaining !== null && seatsRemaining <= 0))
  const isClosed =
    targetRow.archivedAt !== null ||
    !targetRow.isPublished ||
    targetRow.visibilityMode !== "live" ||
    targetRow.fgArchivedAt !== null ||
    targetRow.fgVisibilityMode !== "live" ||
    targetRow.fgStatus === "closed"

  if (!isDeparted && !isSoldOut && !isClosed) {
    assertZeroWholesaleLeakInPublicDto(targetCandidate)
    return { kind: "live", option: targetCandidate }
  }

  const expiredReason: PublicV2ExpiredReason = isDeparted
    ? "departed"
    : isSoldOut
      ? "sold_out"
      : "closed"

  const replacementFilter =
    targetRow.packageMode === "land_only"
      ? and(
          eq(umrahFlightGroups.packageMode, "land_only"),
          ne(umrahPackageOptions.id, targetRow.id),
          eq(umrahPackageOptions.isPublished, true),
          eq(umrahPackageOptions.visibilityMode, "live"),
          isNull(umrahPackageOptions.archivedAt),
          eq(umrahFlightGroups.visibilityMode, "live"),
          isNull(umrahFlightGroups.archivedAt)
        )
      : and(
          eq(umrahFlightGroups.packageMode, targetRow.packageMode),
          ne(umrahPackageOptions.id, targetRow.id),
          eq(umrahPackageOptions.isPublished, true),
          eq(umrahPackageOptions.visibilityMode, "live"),
          isNull(umrahPackageOptions.archivedAt),
          eq(umrahFlightGroups.visibilityMode, "live"),
          isNull(umrahFlightGroups.archivedAt),
          inArray(umrahFlightGroups.status, ["open", "filling_fast"]),
          gte(umrahFlightGroups.departureDate, todayPktIso),
          sql`(${umrahFlightGroups.totalSeats} - ${umrahFlightGroups.bookedSeats} - ${umrahFlightGroups.localUnconfirmedHolds}) > 0`
        )

  let replacementRows: V2JoinedRow[] = []
  let replacementLegsMap = new Map<string, StayLegRow[]>()
  try {
    replacementRows = await database
      .select(V2_RETAIL_SELECT)
      .from(umrahPackageOptions)
      .innerJoin(
        umrahFlightGroups,
        eq(umrahPackageOptions.flightGroupId, umrahFlightGroups.id)
      )
      .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .where(replacementFilter)
      .limit(24)

    replacementLegsMap = await fetchStayLegsMap(
      replacementRows.map((row) => row.id),
      database
    )
  } catch {
    replacementRows = []
    replacementLegsMap = new Map<string, StayLegRow[]>()
  }

  const scoredReplacements = replacementRows
    .map((row) => {
      let matchScore = 0
      if (
        targetRow.departureCityId &&
        row.departureCityId === targetRow.departureCityId
      ) {
        matchScore += 2
      }
      if (targetRow.airlineId && row.airlineId === targetRow.airlineId) {
        matchScore += 1
      }
      return {
        matchScore,
        departureDate: row.departureDate ?? "9999-12-31",
        candidate: mapV2RowToCompareCandidate(
          row,
          replacementLegsMap.get(row.id) ?? []
        ),
      }
    })
    .sort((a, b) => {
      if (a.matchScore !== b.matchScore) return b.matchScore - a.matchScore
      if (a.departureDate !== b.departureDate) {
        return a.departureDate.localeCompare(b.departureDate)
      }
      return compareCandidatesByPriceThenTitle(a.candidate, b.candidate)
    })
    .slice(0, 6)
    .map((item) => item.candidate)

  const result: PublicV2PackageResolution = {
    kind: "expired_recovery",
    expiredOption: targetCandidate,
    expiredReason,
    replacements: scoredReplacements,
  }
  assertZeroWholesaleLeakInPublicDto(result)
  return result
}

/**
 * Resolves a token-gated shared family multi-option quote (`RT-17`, `CONST-SEO-03`).
 * Strictly omits wholesale net/margin columns, scrubs snapshots via `redactQuoteSnapshotForRole(..., "staff")`
 * plus `stripWholesaleKeysFromPublicObject`, and flips `sent -> viewed` when non-expired.
 */
export async function resolvePublicSharedQuoteByToken(
  token: string,
  nowMs: number = Date.now(),
  database: DbOrTx = db
): Promise<PublicSharedQuoteDto | null> {
  const cleanToken = token.trim()
  if (!PUBLIC_QUOTE_TOKEN_RE.test(cleanToken)) {
    return null
  }

  let quoteRow:
    | {
        id: string
        quoteCode: string
        title: string
        status: CustomerQuoteStatus
        adults: number
        children: number
        childrenWithoutBed: number
        infants: number
        validUntil: Date | null
        customerNotes: string | null
        updatedAt: Date
        customerName: string
      }
    | undefined
  let optionRows: Array<{
    id: string
    optionOrder: number
    label: string
    sourceKind: string
    primaryRoomTier: "sharing" | "quint" | "quad" | "triple" | "double" | null
    roomMixJson: unknown
    immutableSnapshotJson: unknown
    totalRetailPkr: number
    isRecommended: boolean
    isSelectedByCustomer: boolean
  }> = []

  try {
    const quoteRows = await database
      .select({
        id: customerQuotes.id,
        quoteCode: customerQuotes.quoteCode,
        title: customerQuotes.title,
        status: customerQuotes.status,
        adults: customerQuotes.adults,
        children: customerQuotes.children,
        childrenWithoutBed: customerQuotes.childrenWithoutBed,
        infants: customerQuotes.infants,
        validUntil: customerQuotes.validUntil,
        customerNotes: customerQuotes.customerNotes,
        updatedAt: customerQuotes.updatedAt,
        customerName: customers.fullName,
      })
      .from(customerQuotes)
      .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
      .where(eq(customerQuotes.publicShareToken, cleanToken))
      .limit(1)

    quoteRow = quoteRows[0]
    if (!quoteRow) {
      return null
    }

    optionRows = await database
      .select({
        id: customerQuoteOptions.id,
        optionOrder: customerQuoteOptions.optionOrder,
        label: customerQuoteOptions.label,
        sourceKind: customerQuoteOptions.sourceKind,
        primaryRoomTier: customerQuoteOptions.primaryRoomTier,
        roomMixJson: customerQuoteOptions.roomMixJson,
        immutableSnapshotJson: customerQuoteOptions.immutableSnapshotJson,
        totalRetailPkr: customerQuoteOptions.totalRetailPkr,
        isRecommended: customerQuoteOptions.isRecommended,
        isSelectedByCustomer: customerQuoteOptions.isSelectedByCustomer,
      })
      .from(customerQuoteOptions)
      .where(eq(customerQuoteOptions.quoteId, quoteRow.id))
      .orderBy(asc(customerQuoteOptions.optionOrder))
  } catch {
    return null
  }

  const validUntilDate =
    quoteRow.validUntil instanceof Date
      ? quoteRow.validUntil
      : quoteRow.validUntil
        ? new Date(quoteRow.validUntil)
        : null
  const validUntilMs =
    validUntilDate && Number.isFinite(validUntilDate.getTime())
      ? validUntilDate.getTime()
      : null

  const isExpired =
    (validUntilMs !== null && validUntilMs < nowMs) ||
    quoteRow.status === "expired"

  let effectiveStatus: CustomerQuoteStatus = quoteRow.status
  if (quoteRow.status === "sent" && !isExpired) {
    try {
      await database
        .update(customerQuotes)
        .set({ status: "viewed" })
        .where(
          and(
            eq(customerQuotes.id, quoteRow.id),
            eq(customerQuotes.status, "sent")
          )
        )
      effectiveStatus = "viewed"
    } catch {
      // Non-blocking best-effort viewed transition on public GET
    }
  }

  const pricedOptionTotals = optionRows
    .map((opt) => opt.totalRetailPkr)
    .filter((price) => Number.isFinite(price) && price > 0)
  const cheapestRetailPkr =
    pricedOptionTotals.length > 0 ? Math.min(...pricedOptionTotals) : null

  const options: PublicSharedQuoteOptionDto[] = optionRows.map((opt) => {
    const rawSnapshot =
      parseQuoteOptionImmutableSnapshotJsonb(opt.immutableSnapshotJson) ??
      buildFallbackSnapshot(opt.sourceKind, quoteRow.updatedAt)
    const staffRedacted = redactQuoteSnapshotForRole(rawSnapshot, "staff")
    const scrubbedRaw = stripWholesaleKeysFromPublicObject(staffRedacted)
    if (typeof scrubbedRaw.optionCode === "string") {
      scrubbedRaw.optionCode = maskVendorCodePrefix(scrubbedRaw.optionCode)
    }
    const safeSnapshot =
      parseQuoteOptionImmutableSnapshotJsonb(scrubbedRaw) ??
      buildFallbackSnapshot(opt.sourceKind, quoteRow.updatedAt)

    const safeRoomMix = parseRoomMixJsonb(opt.roomMixJson).map((item) => ({
      roomTier: item.roomTier,
      paxCount: item.paxCount,
      ...(item.roomCount !== undefined ? { roomCount: item.roomCount } : {}),
      unitRetailPkr: item.unitRetailPkr,
    }))

    const totalRetail = Math.round(opt.totalRetailPkr)
    const deltaFromCheapestPkr =
      cheapestRetailPkr !== null && totalRetail > 0
        ? totalRetail - cheapestRetailPkr
        : null

    return {
      id: opt.id,
      optionOrder: opt.optionOrder,
      label: opt.label.trim(),
      sourceKind: opt.sourceKind,
      primaryRoomTier: opt.primaryRoomTier ?? null,
      roomMix: safeRoomMix,
      snapshot: safeSnapshot,
      totalRetailPkr: totalRetail,
      deltaFromCheapestPkr,
      isCheapest:
        cheapestRetailPkr !== null && totalRetail === cheapestRetailPkr,
      isRecommended: Boolean(opt.isRecommended),
      isSelectedByCustomer: Boolean(opt.isSelectedByCustomer),
    }
  })

  const dto: PublicSharedQuoteDto = {
    quoteCode: quoteRow.quoteCode,
    title: quoteRow.title.trim(),
    customerName: quoteRow.customerName.trim(),
    status: effectiveStatus,
    adults: quoteRow.adults,
    children: quoteRow.children,
    childrenWithoutBed: quoteRow.childrenWithoutBed,
    infants: quoteRow.infants,
    validUntilIso: validUntilMs !== null ? new Date(validUntilMs).toISOString() : null,
    isExpired,
    customerNotes: quoteRow.customerNotes,
    updatedAtIso:
      quoteRow.updatedAt instanceof Date
        ? quoteRow.updatedAt.toISOString()
        : new Date(quoteRow.updatedAt).toISOString(),
    cheapestRetailPkr,
    options,
  }

  assertZeroWholesaleLeakInPublicDto(dto)
  return dto
}
