import { and, eq, gte, lte, or } from "drizzle-orm"
import { db, type DbOrTx } from "@/db"
import type { RoomMixItem, RoomOccupancyRules } from "@/db/schema/jsonb-parsers"
import {
  hotelRateCards,
  transportRateCards,
  visaRateCards,
} from "@/db/schema/rates"
import type {
  DateScope,
  HotelPricingBasis,
  HotelRoomKind,
  HotelTaxMode,
  HygieneStatus,
  PropertyGuarantee,
  RateCurrency,
  TransportRateBookingMode,
  TransportServiceKind,
  VisaBundleType,
  VisaDurationBand,
} from "@/db/schema/shared-enums"
import { suppliers } from "@/db/schema/suppliers"

// ==========================================
// CONSTANTS (`D-10`, `RT-16`, `RT-18`, `P-38`)
// ==========================================

const MS_PER_DAY = 86_400_000
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME_24H_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/
const TIME_12H_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i
const ISO_DATETIME_TIME_RE = /T(\d{2}):(\d{2})(?::(\d{2}))?/

/** Compounded KSA `15% VAT × 5% Municipality Tax` (`1.15 × 1.05 = 1.2075`, `RT-18`). */
export const KSA_VAT_MUNI_DEFAULT_MULTIPLIER = 1.2075

/** Mon(1)|Tue(2)|Wed(4)|Thu(8)|Fri(16)|Sat(32)|Sun(64) = 127. */
export const ALL_WEEKDAYS_MASK = 127

/** Makkah Thu(8) + Fri(16) weekend mask = 24. */
export const MAKKAH_WEEKEND_MASK = 24

/** Defensive sanity ceilings catching 10x visa typos such as TFC `450,000 PKR` (`P-38`). */
export const VISA_SANITY_MAX_PKR = 200_000
export const VISA_SANITY_MAX_SAR = 2_500

/** `00:00–11:00` KSA arrival trap window against standard `16:00` hotel check-in (`RT-16`). */
export const EARLY_ARRIVAL_TRAP_END_MINUTES = 11 * 60

const DEFAULT_SUPPLIER_PRIORITY_RANK = 100

// ==========================================
// SHARED TYPES
// ==========================================

export type RateHotelCity = "makkah" | "madinah"
export type RateHotelMealPlan =
  | "room_only"
  | "breakfast"
  | "half_board"
  | "full_board"
export type SmartRoomTier = "sharing" | "quint" | "quad" | "triple" | "double"

interface DatedSlabComparable {
  id: string
  isPeakOverride: boolean
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  lastSyncedAt?: Date | string | null
}

// ==========================================
// 1. PURE UTC DATE, WEEKDAY & TAX/CURRENCY HELPERS
// ==========================================

function parseUtcDateMs(isoDate: string | null | undefined): number | null {
  if (typeof isoDate !== "string") return null
  const match = ISO_DATE_RE.exec(isoDate.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const ms = Date.UTC(year, month - 1, day)
  const check = new Date(ms)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  return ms
}

function formatUtcIsoDate(ms: number): string {
  const date = new Date(ms)
  const year = String(date.getUTCFullYear()).padStart(4, "0")
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function diffDaysUtc(
  startIso: string | null | undefined,
  endIso: string | null | undefined
): number | null {
  const startMs = parseUtcDateMs(startIso)
  const endMs = parseUtcDateMs(endIso)
  if (startMs === null || endMs === null) return null
  return Math.round((endMs - startMs) / MS_PER_DAY)
}

function toEpochMs(value: Date | string | null | undefined): number {
  if (value instanceof Date) {
    const ms = value.getTime()
    return Number.isFinite(ms) ? ms : 0
  }
  if (typeof value === "string") {
    const ms = Date.parse(value)
    return Number.isFinite(ms) ? ms : 0
  }
  return 0
}

function normalizeToken(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase().replace(/\s+/g, " ")
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

/**
 * Expands `[checkInIso, checkOutIso)` into UTC ISO `YYYY-MM-DD` nights.
 * Returns `[]` cleanly when either date is invalid or `checkOutIso <= checkInIso`.
 */
export function expandStayNights(
  checkInIso: string,
  checkOutIso: string
): string[] {
  const startMs = parseUtcDateMs(checkInIso)
  const endMs = parseUtcDateMs(checkOutIso)
  if (startMs === null || endMs === null || endMs <= startMs) {
    return []
  }
  const nights: string[] = []
  for (let ms = startMs; ms < endMs; ms += MS_PER_DAY) {
    nights.push(formatUtcIsoDate(ms))
  }
  return nights
}

/**
 * Returns the ISO weekday bitmask for a UTC ISO date:
 * `Mon = 1 (1<<0)`, `Tue = 2 (1<<1)`, `Wed = 4 (1<<2)`, `Thu = 8 (1<<3)`,
 * `Fri = 16 (1<<4)`, `Sat = 32 (1<<5)`, `Sun = 64 (1<<6)`.
 * Returns `0` for invalid dates.
 */
export function getIsoWeekdayBit(isoDate: string): number {
  const ms = parseUtcDateMs(isoDate)
  if (ms === null) return 0
  const utcDay = new Date(ms).getUTCDay()
  const isoIndex = utcDay === 0 ? 6 : utcDay - 1
  return 1 << isoIndex
}

/**
 * Computes effective hotel tax multiplier (`RT-18`):
 * - `exclusive_ksa_vat_muni`: uses `taxMultiplier` when `> 1`, else defaults to `1.2075`.
 * - `inclusive`: uses `taxMultiplier` when `> 0`, else defaults to `1.0`.
 */
export function computeEffectiveTaxMultiplier(
  taxMode: HotelTaxMode,
  taxMultiplier?: number | null
): number {
  if (taxMode === "exclusive_ksa_vat_muni") {
    return typeof taxMultiplier === "number" &&
      Number.isFinite(taxMultiplier) &&
      taxMultiplier > 1
      ? taxMultiplier
      : KSA_VAT_MUNI_DEFAULT_MULTIPLIER
  }
  return typeof taxMultiplier === "number" &&
    Number.isFinite(taxMultiplier) &&
    taxMultiplier > 0
    ? taxMultiplier
    : 1
}

/**
 * Converts a rate amount to rounded integer PKR with optional effective tax multiplier.
 * Uses `vendorRoe` when positive finite, otherwise falls back to `defaultRoe`.
 */
export function convertAmountToPkr(
  amount: number,
  currency: RateCurrency,
  vendorRoe: number | null | undefined,
  defaultRoe: number,
  effectiveTaxMultiplier = 1
): number {
  if (!Number.isFinite(amount)) {
    return 0
  }
  const tax =
    Number.isFinite(effectiveTaxMultiplier) && effectiveTaxMultiplier > 0
      ? effectiveTaxMultiplier
      : 1
  if (currency === "PKR") {
    return normalizeZero(Math.round(amount * tax))
  }
  const effectiveRoe =
    typeof vendorRoe === "number" && Number.isFinite(vendorRoe) && vendorRoe > 0
      ? vendorRoe
      : defaultRoe
  if (!Number.isFinite(effectiveRoe) || effectiveRoe <= 0) {
    throw new RangeError(
      "Positive SAR->PKR ROE is required to convert SAR rate cards."
    )
  }
  return normalizeZero(Math.round(amount * tax * effectiveRoe))
}

function cardCoversDate(
  targetDate: string,
  dateScope: DateScope,
  validFrom: string | null,
  validUntil: string | null
): boolean {
  if (dateScope === "unbounded_base") {
    return true
  }
  const targetMs = parseUtcDateMs(targetDate)
  const fromMs = parseUtcDateMs(validFrom)
  const untilMs = parseUtcDateMs(validUntil)
  if (targetMs === null || fromMs === null || untilMs === null) {
    return false
  }
  return fromMs <= targetMs && targetMs <= untilMs
}

function getCardSpanDays(card: DatedSlabComparable): number {
  if (card.dateScope === "unbounded_base") {
    return Number.POSITIVE_INFINITY
  }
  const diff = diffDaysUtc(card.validFrom, card.validUntil)
  return diff !== null && diff >= 0 ? diff + 1 : Number.POSITIVE_INFINITY
}

/**
 * `D-10` Stage 1 intra-supplier precedence (NEVER `MIN` within one supplier!):
 * 1. `isPeakOverride` DESC (Ramadan / Last 10 Nights ALWAYS wins)
 * 2. `dateScope === "dated_slab"` DESC (dated slab overrides `unbounded_base`)
 * 3. Span days `(validUntil - validFrom)` ASC (narrowest window wins)
 * 4. `lastSyncedAt` DESC
 * 5. `id` ASC (deterministic tie-breaker)
 */
function compareIntraSupplierCards(
  a: DatedSlabComparable,
  b: DatedSlabComparable
): number {
  if (a.isPeakOverride !== b.isPeakOverride) {
    return a.isPeakOverride ? -1 : 1
  }
  const aDated = a.dateScope === "dated_slab" ? 1 : 0
  const bDated = b.dateScope === "dated_slab" ? 1 : 0
  if (aDated !== bDated) {
    return bDated - aDated
  }
  const spanDiff = getCardSpanDays(a) - getCardSpanDays(b)
  if (spanDiff !== 0) {
    return spanDiff
  }
  const syncDiff = toEpochMs(b.lastSyncedAt) - toEpochMs(a.lastSyncedAt)
  if (syncDiff !== 0) {
    return syncDiff
  }
  return a.id.localeCompare(b.id)
}

// ==========================================
// 2. TWO-STAGE MULTI-ROOM HOTEL RATE RESOLVER (`D-10`, `RT-01`, `RT-02`, `RT-18`)
// ==========================================

export interface HotelRoomAllocationItem {
  roomKind: HotelRoomKind
  occupancy: number
  roomCount: number
}

export interface HotelRateCardCandidate {
  id: string
  supplierId: string
  supplierPriorityRank?: number
  supplierName?: string
  hotelId: string | null
  city: RateHotelCity
  poolLabel?: string | null
  zoneDistanceMaxMeters?: number | null
  vendorRateRef?: string
  vendorRoomLabel?: string | null
  roomKind: HotelRoomKind
  minOccupancy: number
  maxOccupancy: number
  pricingBasis: HotelPricingBasis
  mealPlan: RateHotelMealPlan
  propertyGuarantee: PropertyGuarantee
  currency: RateCurrency
  vendorPayableAmount: number
  taxMode: HotelTaxMode
  taxMultiplier: number
  vendorRoePkrPerSar?: number | null
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  weekdayMask: number
  isPeakOverride: boolean
  hygieneStatus: HygieneStatus
  lastSyncedAt?: Date | string | null
}

export interface HotelRateResolveInput {
  city: RateHotelCity
  hotelId?: string | null
  checkIn: string
  checkOut: string
  roomAllocation: ReadonlyArray<HotelRoomAllocationItem>
  mealPlan: RateHotelMealPlan
  defaultRoePkrPerSar: number
  includePools?: boolean
}

export interface HotelNightBreakdownItem {
  nightDate: string
  weekdayBit: number
  roomKind: HotelRoomKind
  occupancy: number
  roomCount: number
  rateCardId: string
  vendorRateRef: string | null
  vendorRoomLabel: string | null
  pricingBasis: HotelPricingBasis
  currency: RateCurrency
  basePayableAmount: number
  taxMode: HotelTaxMode
  effectiveTaxMultiplier: number
  roeUsed: number
  nightlyUnitPkr: number
  lineTotalPkr: number
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  isPeakOverride: boolean
}

export interface ResolvedHotelOffer {
  supplierId: string
  supplierName: string | null
  supplierPriorityRank: number
  propertyGuarantee: PropertyGuarantee
  hotelId: string | null
  poolLabel: string | null
  zoneDistanceMaxMeters: number | null
  stayTotalPkr: number
  nightCount: number
  nightBreakdown: HotelNightBreakdownItem[]
  hasPeakOverride: boolean
  hasTaxGrossUp: boolean
}

export interface MissingHotelAllocationNight {
  nightDate: string
  roomKind: HotelRoomKind
  occupancy: number
}

export interface IncompleteHotelSupplierOffer {
  supplierId: string
  supplierName: string | null
  supplierPriorityRank: number
  propertyGuarantee: PropertyGuarantee
  hotelId: string | null
  poolLabel: string | null
  missingNights: string[]
  missingAllocations: MissingHotelAllocationNight[]
}

export interface HotelRateResolveResult {
  nights: string[]
  winner: ResolvedHotelOffer | null
  allExactOffers: ResolvedHotelOffer[]
  separatePoolAlternatives: ResolvedHotelOffer[]
  incompleteSuppliers: IncompleteHotelSupplierOffer[]
}

function compareStage2HotelOffers(
  a: ResolvedHotelOffer,
  b: ResolvedHotelOffer
): number {
  if (a.stayTotalPkr !== b.stayTotalPkr) {
    return a.stayTotalPkr - b.stayTotalPkr
  }
  if (a.supplierPriorityRank !== b.supplierPriorityRank) {
    return a.supplierPriorityRank - b.supplierPriorityRank
  }
  const supDiff = a.supplierId.localeCompare(b.supplierId)
  if (supDiff !== 0) return supDiff
  return (a.poolLabel ?? "").localeCompare(b.poolLabel ?? "")
}

/**
 * Pure Two-Stage Multi-Room Hotel Rate Resolver enforcing `D-10` Laws #1–#6,
 * `RT-01` (`exact` vs `or_similar_pool` separation), `RT-02` (multi-room splits),
 * and `RT-18` (KSA `15% VAT + 5% Muni` gross-up `× 1.2075`).
 */
export function resolveBestHotelRates(
  cards: ReadonlyArray<HotelRateCardCandidate>,
  input: HotelRateResolveInput
): HotelRateResolveResult {
  const nights = expandStayNights(input.checkIn, input.checkOut)
  const validAllocations = input.roomAllocation.filter(
    (item) =>
      Number.isInteger(item.occupancy) &&
      item.occupancy >= 1 &&
      item.occupancy <= 8 &&
      Number.isInteger(item.roomCount) &&
      item.roomCount >= 1
  )
  const includePools = input.includePools ?? true

  if (
    nights.length === 0 ||
    validAllocations.length === 0 ||
    validAllocations.length !== input.roomAllocation.length
  ) {
    return {
      nights,
      winner: null,
      allExactOffers: [],
      separatePoolAlternatives: [],
      incompleteSuppliers: [],
    }
  }

  // Stage 1 partitioning: `(supplierId, propertyGuarantee, poolLabel ?? hotelId)`
  const partitions = new Map<string, HotelRateCardCandidate[]>()
  for (const card of cards) {
    if (card.hygieneStatus !== "active") continue
    if (card.city !== input.city) continue
    if (card.mealPlan !== input.mealPlan) continue
    if (
      !Number.isFinite(card.vendorPayableAmount) ||
      card.vendorPayableAmount <= 0
    ) {
      continue
    }

    if (card.propertyGuarantee === "exact") {
      if (!input.hotelId || card.hotelId !== input.hotelId) {
        continue
      }
    } else if (!includePools) {
      continue
    }

    const scopeKey =
      card.propertyGuarantee === "or_similar_pool"
        ? (card.poolLabel ?? card.hotelId ?? "")
        : (card.hotelId ?? "")
    const partitionKey = `${card.supplierId}::${card.propertyGuarantee}::${scopeKey}`
    const existing = partitions.get(partitionKey)
    if (existing) {
      existing.push(card)
    } else {
      partitions.set(partitionKey, [card])
    }
  }

  const exactOffers: ResolvedHotelOffer[] = []
  const poolOffers: ResolvedHotelOffer[] = []
  const incompleteSuppliers: IncompleteHotelSupplierOffer[] = []

  for (const groupCards of partitions.values()) {
    const sample = groupCards[0]!
    const supplierPriorityRank =
      sample.supplierPriorityRank ?? DEFAULT_SUPPLIER_PRIORITY_RANK
    const supplierName = sample.supplierName ?? null
    const poolLabel =
      sample.propertyGuarantee === "or_similar_pool"
        ? (sample.poolLabel ?? null)
        : null
    const zoneDistanceMaxMeters =
      sample.propertyGuarantee === "or_similar_pool"
        ? (sample.zoneDistanceMaxMeters ?? null)
        : null

    const nightBreakdown: HotelNightBreakdownItem[] = []
    const missingNightSet = new Set<string>()
    const missingAllocations: MissingHotelAllocationNight[] = []
    let stayTotalPkr = 0
    let hasPeakOverride = false
    let hasTaxGrossUp = false

    for (const nightDate of nights) {
      const weekdayBit = getIsoWeekdayBit(nightDate)
      for (const allocation of validAllocations) {
        const matching = groupCards.filter(
          (card) =>
            card.roomKind === allocation.roomKind &&
            card.minOccupancy <= allocation.occupancy &&
            allocation.occupancy <= card.maxOccupancy &&
            (card.weekdayMask & weekdayBit) !== 0 &&
            cardCoversDate(
              nightDate,
              card.dateScope,
              card.validFrom,
              card.validUntil
            )
        )

        if (matching.length === 0) {
          missingNightSet.add(nightDate)
          missingAllocations.push({
            nightDate,
            roomKind: allocation.roomKind,
            occupancy: allocation.occupancy,
          })
          continue
        }

        matching.sort(compareIntraSupplierCards)
        const nightWinner = matching[0]!

        const effectiveTaxMultiplier = computeEffectiveTaxMultiplier(
          nightWinner.taxMode,
          nightWinner.taxMultiplier
        )
        const roeUsed =
          nightWinner.currency === "SAR"
            ? typeof nightWinner.vendorRoePkrPerSar === "number" &&
              Number.isFinite(nightWinner.vendorRoePkrPerSar) &&
              nightWinner.vendorRoePkrPerSar > 0
              ? nightWinner.vendorRoePkrPerSar
              : input.defaultRoePkrPerSar
            : 1
        const nightlyUnitPkr = convertAmountToPkr(
          nightWinner.vendorPayableAmount,
          nightWinner.currency,
          nightWinner.vendorRoePkrPerSar,
          input.defaultRoePkrPerSar,
          effectiveTaxMultiplier
        )
        const lineTotalPkr =
          nightWinner.pricingBasis === "per_bed_night"
            ? nightlyUnitPkr * allocation.occupancy * allocation.roomCount
            : nightlyUnitPkr * allocation.roomCount

        stayTotalPkr += lineTotalPkr
        if (nightWinner.isPeakOverride) hasPeakOverride = true
        if (nightWinner.taxMode === "exclusive_ksa_vat_muni") {
          hasTaxGrossUp = true
        }

        nightBreakdown.push({
          nightDate,
          weekdayBit,
          roomKind: allocation.roomKind,
          occupancy: allocation.occupancy,
          roomCount: allocation.roomCount,
          rateCardId: nightWinner.id,
          vendorRateRef: nightWinner.vendorRateRef ?? null,
          vendorRoomLabel: nightWinner.vendorRoomLabel ?? null,
          pricingBasis: nightWinner.pricingBasis,
          currency: nightWinner.currency,
          basePayableAmount: nightWinner.vendorPayableAmount,
          taxMode: nightWinner.taxMode,
          effectiveTaxMultiplier,
          roeUsed,
          nightlyUnitPkr,
          lineTotalPkr,
          dateScope: nightWinner.dateScope,
          validFrom: nightWinner.validFrom,
          validUntil: nightWinner.validUntil,
          isPeakOverride: nightWinner.isPeakOverride,
        })
      }
    }

    // Law #5: 100% night coverage strictly required to qualify
    if (missingNightSet.size > 0) {
      incompleteSuppliers.push({
        supplierId: sample.supplierId,
        supplierName,
        supplierPriorityRank,
        propertyGuarantee: sample.propertyGuarantee,
        hotelId: sample.hotelId,
        poolLabel,
        missingNights: Array.from(missingNightSet).sort(),
        missingAllocations,
      })
      continue
    }

    const offer: ResolvedHotelOffer = {
      supplierId: sample.supplierId,
      supplierName,
      supplierPriorityRank,
      propertyGuarantee: sample.propertyGuarantee,
      hotelId: sample.hotelId,
      poolLabel,
      zoneDistanceMaxMeters,
      stayTotalPkr,
      nightCount: nights.length,
      nightBreakdown,
      hasPeakOverride,
      hasTaxGrossUp,
    }

    if (sample.propertyGuarantee === "exact") {
      exactOffers.push(offer)
    } else {
      poolOffers.push(offer)
    }
  }

  // Stage 2: Cross-supplier selection strictly separating `exact` vs `or_similar_pool` (`RT-01`)
  exactOffers.sort(compareStage2HotelOffers)
  poolOffers.sort(compareStage2HotelOffers)
  incompleteSuppliers.sort((a, b) => {
    if (a.supplierPriorityRank !== b.supplierPriorityRank) {
      return a.supplierPriorityRank - b.supplierPriorityRank
    }
    return a.supplierId.localeCompare(b.supplierId)
  })

  return {
    nights,
    winner: exactOffers[0] ?? null,
    allExactOffers: exactOffers,
    separatePoolAlternatives: includePools ? poolOffers : [],
    incompleteSuppliers,
  }
}

/**
 * Drizzle query wrapper for `resolveBestHotelRates` over Slice 1 `hotel_rate_cards` + `suppliers`.
 */
export async function queryAndResolveBestHotelRates(
  input: HotelRateResolveInput,
  database: DbOrTx = db
): Promise<HotelRateResolveResult> {
  const nights = expandStayNights(input.checkIn, input.checkOut)
  if (nights.length === 0 || input.roomAllocation.length === 0) {
    return {
      nights,
      winner: null,
      allExactOffers: [],
      separatePoolAlternatives: [],
      incompleteSuppliers: [],
    }
  }

  const firstNight = nights[0]!
  const lastNight = nights[nights.length - 1]!
  const includePools = input.includePools ?? true

  const guaranteeFilter = input.hotelId
    ? includePools
      ? or(
          and(
            eq(hotelRateCards.propertyGuarantee, "exact"),
            eq(hotelRateCards.hotelId, input.hotelId)
          ),
          eq(hotelRateCards.propertyGuarantee, "or_similar_pool")
        )
      : and(
          eq(hotelRateCards.propertyGuarantee, "exact"),
          eq(hotelRateCards.hotelId, input.hotelId)
        )
    : includePools
      ? eq(hotelRateCards.propertyGuarantee, "or_similar_pool")
      : undefined

  if (!guaranteeFilter) {
    return {
      nights,
      winner: null,
      allExactOffers: [],
      separatePoolAlternatives: [],
      incompleteSuppliers: [],
    }
  }

  const rows = await database
    .select({
      card: hotelRateCards,
      supplierPriorityRank: suppliers.priorityRank,
      supplierName: suppliers.name,
    })
    .from(hotelRateCards)
    .innerJoin(suppliers, eq(hotelRateCards.supplierId, suppliers.id))
    .where(
      and(
        eq(hotelRateCards.hygieneStatus, "active"),
        eq(suppliers.isActive, true),
        eq(hotelRateCards.city, input.city),
        eq(hotelRateCards.mealPlan, input.mealPlan),
        guaranteeFilter,
        or(
          eq(hotelRateCards.dateScope, "unbounded_base"),
          and(
            lte(hotelRateCards.validFrom, lastNight),
            gte(hotelRateCards.validUntil, firstNight)
          )
        )
      )
    )

  const candidates: HotelRateCardCandidate[] = rows.map((row) => ({
    ...row.card,
    supplierPriorityRank: row.supplierPriorityRank,
    supplierName: row.supplierName,
  }))

  return resolveBestHotelRates(candidates, input)
}

// ==========================================
// 3. MULTI-DIMENSIONAL VISA RATE RESOLVER (`D-10` Law #7, `P-38`)
// ==========================================

export interface VisaRateCardCandidate {
  id: string
  supplierId: string
  supplierPriorityRank?: number
  supplierName?: string
  vendorRateRef?: string
  visaBundleType: VisaBundleType
  durationBand: VisaDurationBand
  currency: RateCurrency
  adultPayable: number
  childPayable: number | null
  infantPayable: number | null
  vendorRoePkrPerSar?: number | null
  retailStandalonePkr?: number | null
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  isPeakOverride: boolean
  hygieneStatus: HygieneStatus
  lastSyncedAt?: Date | string | null
}

export interface VisaRateResolveInput {
  visaBundleType: VisaBundleType
  durationBand: VisaDurationBand
  targetDate: string
  adults: number
  children?: number
  infants?: number
  defaultRoePkrPerSar: number
}

export interface ResolvedVisaOffer {
  rateCardId: string
  supplierId: string
  supplierName: string | null
  supplierPriorityRank: number
  vendorRateRef: string | null
  visaBundleType: VisaBundleType
  durationBand: VisaDurationBand
  currency: RateCurrency
  adultPkr: number
  childPkr: number
  infantPkr: number
  totalPayablePkr: number
  retailStandalonePkr: number | null
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  isPeakOverride: boolean
}

export interface QuarantinedVisaOutlier {
  rateCardId: string
  supplierId: string
  reason: string
}

export interface VisaRateResolveResult {
  winner: ResolvedVisaOffer | null
  offers: ResolvedVisaOffer[]
  quarantinedOutliers: QuarantinedVisaOutlier[]
}

function checkVisaAmountSanity(card: VisaRateCardCandidate): string | null {
  const max =
    card.currency === "PKR" ? VISA_SANITY_MAX_PKR : VISA_SANITY_MAX_SAR
  const checks: Array<[string, number | null]> = [
    ["adultPayable", card.adultPayable],
    ["childPayable", card.childPayable],
    ["infantPayable", card.infantPayable],
  ]
  for (const [field, value] of checks) {
    if (value === null) continue
    if (!Number.isFinite(value) || value < 0) {
      return `${field} is invalid (${String(value)})`
    }
    if (value > max) {
      return `${field} exceeds sanity ceiling (${value} ${card.currency} > ${max} ${card.currency})`
    }
  }
  return null
}

/**
 * Resolves the cheapest compliant visa rate across suppliers (`D-10` Law #7),
 * defensively rejecting `> 200,000 PKR` / `> 2,500 SAR` typos (`P-38`).
 */
export function resolveBestVisaRates(
  cards: ReadonlyArray<VisaRateCardCandidate>,
  input: VisaRateResolveInput
): VisaRateResolveResult {
  const adults = Math.max(0, Math.floor(input.adults))
  const children = Math.max(0, Math.floor(input.children ?? 0))
  const infants = Math.max(0, Math.floor(input.infants ?? 0))

  const bySupplier = new Map<string, VisaRateCardCandidate[]>()
  const quarantinedOutliers: QuarantinedVisaOutlier[] = []

  for (const card of cards) {
    if (card.hygieneStatus !== "active") continue
    if (card.visaBundleType !== input.visaBundleType) continue
    if (card.durationBand !== input.durationBand) continue
    if (
      !cardCoversDate(
        input.targetDate,
        card.dateScope,
        card.validFrom,
        card.validUntil
      )
    ) {
      continue
    }

    const sanityError = checkVisaAmountSanity(card)
    if (sanityError) {
      quarantinedOutliers.push({
        rateCardId: card.id,
        supplierId: card.supplierId,
        reason: sanityError,
      })
      continue
    }

    const list = bySupplier.get(card.supplierId)
    if (list) {
      list.push(card)
    } else {
      bySupplier.set(card.supplierId, [card])
    }
  }

  const offers: ResolvedVisaOffer[] = []
  for (const supplierCards of bySupplier.values()) {
    supplierCards.sort(compareIntraSupplierCards)
    const winnerCard = supplierCards[0]!
    const adultPkr = convertAmountToPkr(
      winnerCard.adultPayable,
      winnerCard.currency,
      winnerCard.vendorRoePkrPerSar,
      input.defaultRoePkrPerSar
    )
    const childPkr =
      winnerCard.childPayable !== null
        ? convertAmountToPkr(
            winnerCard.childPayable,
            winnerCard.currency,
            winnerCard.vendorRoePkrPerSar,
            input.defaultRoePkrPerSar
          )
        : adultPkr
    const infantPkr =
      winnerCard.infantPayable !== null
        ? convertAmountToPkr(
            winnerCard.infantPayable,
            winnerCard.currency,
            winnerCard.vendorRoePkrPerSar,
            input.defaultRoePkrPerSar
          )
        : adultPkr
    const totalPayablePkr =
      adults * adultPkr + children * childPkr + infants * infantPkr

    offers.push({
      rateCardId: winnerCard.id,
      supplierId: winnerCard.supplierId,
      supplierName: winnerCard.supplierName ?? null,
      supplierPriorityRank:
        winnerCard.supplierPriorityRank ?? DEFAULT_SUPPLIER_PRIORITY_RANK,
      vendorRateRef: winnerCard.vendorRateRef ?? null,
      visaBundleType: winnerCard.visaBundleType,
      durationBand: winnerCard.durationBand,
      currency: winnerCard.currency,
      adultPkr,
      childPkr,
      infantPkr,
      totalPayablePkr,
      retailStandalonePkr: winnerCard.retailStandalonePkr ?? null,
      dateScope: winnerCard.dateScope,
      validFrom: winnerCard.validFrom,
      validUntil: winnerCard.validUntil,
      isPeakOverride: winnerCard.isPeakOverride,
    })
  }

  offers.sort((a, b) => {
    if (a.totalPayablePkr !== b.totalPayablePkr) {
      return a.totalPayablePkr - b.totalPayablePkr
    }
    if (a.supplierPriorityRank !== b.supplierPriorityRank) {
      return a.supplierPriorityRank - b.supplierPriorityRank
    }
    return a.supplierId.localeCompare(b.supplierId)
  })

  return {
    winner: offers[0] ?? null,
    offers,
    quarantinedOutliers,
  }
}

/**
 * Drizzle query wrapper for `resolveBestVisaRates` over Slice 1 `visa_rate_cards` + `suppliers`.
 */
export async function queryAndResolveBestVisaRates(
  input: VisaRateResolveInput,
  database: DbOrTx = db
): Promise<VisaRateResolveResult> {
  if (parseUtcDateMs(input.targetDate) === null) {
    return { winner: null, offers: [], quarantinedOutliers: [] }
  }

  const rows = await database
    .select({
      card: visaRateCards,
      supplierPriorityRank: suppliers.priorityRank,
      supplierName: suppliers.name,
    })
    .from(visaRateCards)
    .innerJoin(suppliers, eq(visaRateCards.supplierId, suppliers.id))
    .where(
      and(
        eq(visaRateCards.hygieneStatus, "active"),
        eq(suppliers.isActive, true),
        eq(visaRateCards.visaBundleType, input.visaBundleType),
        eq(visaRateCards.durationBand, input.durationBand),
        or(
          eq(visaRateCards.dateScope, "unbounded_base"),
          and(
            lte(visaRateCards.validFrom, input.targetDate),
            gte(visaRateCards.validUntil, input.targetDate)
          )
        )
      )
    )

  const candidates: VisaRateCardCandidate[] = rows.map((row) => ({
    ...row.card,
    supplierPriorityRank: row.supplierPriorityRank,
    supplierName: row.supplierName,
  }))

  return resolveBestVisaRates(candidates, input)
}

// ==========================================
// 4. DIRECTED MULTI-SERVICE TRANSPORT RATE RESOLVER (`D-10` Law #8)
// ==========================================

export interface TransportRateCardCandidate {
  id: string
  supplierId: string
  supplierPriorityRank?: number
  supplierName?: string
  vendorRateRef?: string
  sectorId: string | null
  serviceKind: TransportServiceKind
  routeCode: string | null
  routeLabel?: string
  originCity: string | null
  destinationCity: string | null
  isDirected: boolean
  vehicleId: string
  bookingMode: TransportRateBookingMode
  currency: RateCurrency
  vendorPayableAmount: number
  vendorRoePkrPerSar?: number | null
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  isPeakOverride: boolean
  hygieneStatus: HygieneStatus
  lastSyncedAt?: Date | string | null
}

export interface TransportRateResolveInput {
  serviceKind: TransportServiceKind
  vehicleId: string
  bookingMode: TransportRateBookingMode
  targetDate: string
  sectorId?: string | null
  routeCode?: string | null
  originCity?: string | null
  destinationCity?: string | null
  vehicleCount?: number
  paxCount?: number
  defaultRoePkrPerSar: number
}

export interface ResolvedTransportOffer {
  rateCardId: string
  supplierId: string
  supplierName: string | null
  supplierPriorityRank: number
  vendorRateRef: string | null
  sectorId: string | null
  serviceKind: TransportServiceKind
  routeCode: string | null
  routeLabel: string | null
  originCity: string | null
  destinationCity: string | null
  isDirected: boolean
  vehicleId: string
  bookingMode: TransportRateBookingMode
  currency: RateCurrency
  unitPkr: number
  quantity: number
  totalPayablePkr: number
  dateScope: DateScope
  validFrom: string | null
  validUntil: string | null
  isPeakOverride: boolean
}

export interface TransportRateResolveResult {
  winner: ResolvedTransportOffer | null
  offers: ResolvedTransportOffer[]
}

function transportCardMatchesRoute(
  card: TransportRateCardCandidate,
  input: TransportRateResolveInput
): boolean {
  if (input.sectorId && card.sectorId) {
    return card.sectorId === input.sectorId
  }
  const inputRoute = normalizeToken(input.routeCode)
  const cardRoute = normalizeToken(card.routeCode)
  if (inputRoute && cardRoute) {
    return cardRoute === inputRoute
  }
  const inputOrigin = normalizeToken(input.originCity)
  const inputDest = normalizeToken(input.destinationCity)
  const cardOrigin = normalizeToken(card.originCity)
  const cardDest = normalizeToken(card.destinationCity)
  if (inputOrigin && inputDest && cardOrigin && cardDest) {
    if (card.isDirected) {
      return cardOrigin === inputOrigin && cardDest === inputDest
    }
    return (
      (cardOrigin === inputOrigin && cardDest === inputDest) ||
      (cardOrigin === inputDest && cardDest === inputOrigin)
    )
  }
  return false
}

/**
 * Resolves the cheapest directed transport rate across suppliers (`D-10` Law #8),
 * preserving `JED->MAK` vs `MAK->JED` asymmetry and `serviceKind` isolation.
 */
export function resolveBestTransportRates(
  cards: ReadonlyArray<TransportRateCardCandidate>,
  input: TransportRateResolveInput
): TransportRateResolveResult {
  const quantity =
    input.bookingMode === "shared_per_pax"
      ? Math.max(0, Math.floor(input.paxCount ?? 1))
      : Math.max(0, Math.floor(input.vehicleCount ?? 1))

  const bySupplier = new Map<string, TransportRateCardCandidate[]>()
  for (const card of cards) {
    if (card.hygieneStatus !== "active") continue
    if (card.serviceKind !== input.serviceKind) continue
    if (card.vehicleId !== input.vehicleId) continue
    if (card.bookingMode !== input.bookingMode) continue
    if (
      !Number.isFinite(card.vendorPayableAmount) ||
      card.vendorPayableAmount <= 0
    ) {
      continue
    }
    if (
      !cardCoversDate(
        input.targetDate,
        card.dateScope,
        card.validFrom,
        card.validUntil
      )
    ) {
      continue
    }
    if (!transportCardMatchesRoute(card, input)) {
      continue
    }

    const list = bySupplier.get(card.supplierId)
    if (list) {
      list.push(card)
    } else {
      bySupplier.set(card.supplierId, [card])
    }
  }

  const offers: ResolvedTransportOffer[] = []
  for (const supplierCards of bySupplier.values()) {
    supplierCards.sort(compareIntraSupplierCards)
    const winnerCard = supplierCards[0]!
    const unitPkr = convertAmountToPkr(
      winnerCard.vendorPayableAmount,
      winnerCard.currency,
      winnerCard.vendorRoePkrPerSar,
      input.defaultRoePkrPerSar
    )

    offers.push({
      rateCardId: winnerCard.id,
      supplierId: winnerCard.supplierId,
      supplierName: winnerCard.supplierName ?? null,
      supplierPriorityRank:
        winnerCard.supplierPriorityRank ?? DEFAULT_SUPPLIER_PRIORITY_RANK,
      vendorRateRef: winnerCard.vendorRateRef ?? null,
      sectorId: winnerCard.sectorId,
      serviceKind: winnerCard.serviceKind,
      routeCode: winnerCard.routeCode,
      routeLabel: winnerCard.routeLabel ?? null,
      originCity: winnerCard.originCity,
      destinationCity: winnerCard.destinationCity,
      isDirected: winnerCard.isDirected,
      vehicleId: winnerCard.vehicleId,
      bookingMode: winnerCard.bookingMode,
      currency: winnerCard.currency,
      unitPkr,
      quantity,
      totalPayablePkr: unitPkr * quantity,
      dateScope: winnerCard.dateScope,
      validFrom: winnerCard.validFrom,
      validUntil: winnerCard.validUntil,
      isPeakOverride: winnerCard.isPeakOverride,
    })
  }

  offers.sort((a, b) => {
    if (a.totalPayablePkr !== b.totalPayablePkr) {
      return a.totalPayablePkr - b.totalPayablePkr
    }
    if (a.supplierPriorityRank !== b.supplierPriorityRank) {
      return a.supplierPriorityRank - b.supplierPriorityRank
    }
    return a.supplierId.localeCompare(b.supplierId)
  })

  return {
    winner: offers[0] ?? null,
    offers,
  }
}

/**
 * Drizzle query wrapper for `resolveBestTransportRates` over Slice 1 `transport_rate_cards` + `suppliers`.
 */
export async function queryAndResolveBestTransportRates(
  input: TransportRateResolveInput,
  database: DbOrTx = db
): Promise<TransportRateResolveResult> {
  if (parseUtcDateMs(input.targetDate) === null) {
    return { winner: null, offers: [] }
  }

  const rows = await database
    .select({
      card: transportRateCards,
      supplierPriorityRank: suppliers.priorityRank,
      supplierName: suppliers.name,
    })
    .from(transportRateCards)
    .innerJoin(suppliers, eq(transportRateCards.supplierId, suppliers.id))
    .where(
      and(
        eq(transportRateCards.hygieneStatus, "active"),
        eq(suppliers.isActive, true),
        eq(transportRateCards.serviceKind, input.serviceKind),
        eq(transportRateCards.vehicleId, input.vehicleId),
        eq(transportRateCards.bookingMode, input.bookingMode),
        or(
          eq(transportRateCards.dateScope, "unbounded_base"),
          and(
            lte(transportRateCards.validFrom, input.targetDate),
            gte(transportRateCards.validUntil, input.targetDate)
          )
        )
      )
    )

  const candidates: TransportRateCardCandidate[] = rows.map((row) => ({
    ...row.card,
    supplierPriorityRank: row.supplierPriorityRank,
    supplierName: row.supplierName,
  }))

  return resolveBestTransportRates(candidates, input)
}

// ==========================================
// 5. SMART FAMILY AUTO-ROOM-SPLITTER (`SAER-WIN-03`, `D-16`, `RT-13`) & `RT-16`
// ==========================================

export interface SmartFamilyRoomMixInput {
  adults: number
  childrenWithBed: number
  tierPrices: Partial<Record<SmartRoomTier, number | null | undefined>>
  roomOccupancyRules?: Partial<RoomOccupancyRules> | null
  preferPrivate?: boolean
}

export interface SmartFamilyRoomMixCandidate {
  roomMix: RoomMixItem[]
  totalRetailPkr: number
  totalRooms: number
  totalBeds: number
  unoccupiedBeds: number
  usesSharing: boolean
}

export interface SmartFamilyRoomMixResult {
  isPossible: boolean
  bedPax: number
  roomMix: RoomMixItem[]
  totalRetailPkr: number
  totalRooms: number
  totalBeds: number
  unoccupiedBeds: number
  alternatives: SmartFamilyRoomMixCandidate[]
  warning?: string
}

const PRIVATE_TIER_CAPACITY: Readonly<Record<Exclude<SmartRoomTier, "sharing">, number>> =
  {
    quint: 5,
    quad: 4,
    triple: 3,
    double: 2,
  }

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y !== 0) {
    const t = y
    y = x % y
    x = t
  }
  return x || 1
}

function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b
}

function normalizePositiveInt(value: number | null | undefined, fallback = 1): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1
    ? value
    : fallback
}

function getTierBedStep(
  tier: Exclude<SmartRoomTier, "sharing">,
  rules?: Partial<RoomOccupancyRules> | null
): number {
  const cap = PRIVATE_TIER_CAPACITY[tier]
  const rawMultiple =
    tier === "quint"
      ? rules?.quintMultiple
      : tier === "quad"
        ? rules?.quadMultiple
        : tier === "triple"
          ? rules?.tripleMultiple
          : rules?.doubleMultiple
  const multiple = normalizePositiveInt(rawMultiple, 1)
  return lcm(cap, multiple)
}

function compareRoomMixCandidates(
  a: SmartFamilyRoomMixCandidate,
  b: SmartFamilyRoomMixCandidate
): number {
  if (a.totalRetailPkr !== b.totalRetailPkr) {
    return a.totalRetailPkr - b.totalRetailPkr
  }
  if (a.unoccupiedBeds !== b.unoccupiedBeds) {
    return a.unoccupiedBeds - b.unoccupiedBeds
  }
  if (a.totalRooms !== b.totalRooms) {
    return a.totalRooms - b.totalRooms
  }
  if (a.usesSharing !== b.usesSharing) {
    return a.usesSharing ? 1 : -1
  }
  return 0
}

function buildMixKey(roomMix: ReadonlyArray<RoomMixItem>): string {
  return roomMix
    .map((item) => `${item.roomTier}:${item.roomCount ?? item.paxCount}:${item.paxCount}`)
    .join("|")
}

/**
 * Balanced Pakistani family auto-room-splitter (`SAER-WIN-03`, `D-16`, `RT-13`):
 * - Allocates `quint (5)`, `quad (4)`, `triple (3)`, `double (2)`, and `sharing (1)` tiers
 *   ONLY when offered (`price > 0`, never `null` / `0` "On Request").
 * - Enforces `>= 1` adult per room whenever `childrenWithBed > 0` (`maxRooms = adults`,
 *   and excludes stranger-shared `sharing` beds when traveling with children).
 * - Honors `roomOccupancyRules` whole-room bed multiples (`lcm(capacity, multiple)`).
 */
export function buildSmartFamilyRoomMix(
  input: SmartFamilyRoomMixInput
): SmartFamilyRoomMixResult {
  const adults = Math.max(0, Math.floor(input.adults))
  const childrenWithBed = Math.max(0, Math.floor(input.childrenWithBed))
  const bedPax = adults + childrenWithBed

  if (bedPax === 0) {
    return {
      isPossible: true,
      bedPax: 0,
      roomMix: [],
      totalRetailPkr: 0,
      totalRooms: 0,
      totalBeds: 0,
      unoccupiedBeds: 0,
      alternatives: [],
    }
  }

  if (childrenWithBed > 0 && adults === 0) {
    return {
      isPossible: false,
      bedPax,
      roomMix: [],
      totalRetailPkr: 0,
      totalRooms: 0,
      totalBeds: 0,
      unoccupiedBeds: 0,
      alternatives: [],
      warning: "At least 1 adult is required when children occupy hotel beds.",
    }
  }

  const priceOf = (tier: SmartRoomTier): number | null => {
    const val = input.tierPrices[tier]
    return typeof val === "number" && Number.isFinite(val) && val > 0
      ? Math.round(val)
      : null
  }

  const preferPrivate = Boolean(input.preferPrivate)
  const allowSharing =
    !preferPrivate && childrenWithBed === 0 && priceOf("sharing") !== null
  const privateTiers: Array<Exclude<SmartRoomTier, "sharing">> = (
    ["quint", "quad", "triple", "double"] as const
  ).filter((tier) => priceOf(tier) !== null)

  if (privateTiers.length === 0 && !allowSharing) {
    return {
      isPossible: false,
      bedPax,
      roomMix: [],
      totalRetailPkr: 0,
      totalRooms: 0,
      totalBeds: 0,
      unoccupiedBeds: 0,
      alternatives: [],
      warning: preferPrivate
        ? "No private room tiers are offered for this selection."
        : "No priced room tiers are offered for this selection.",
    }
  }

  const maxRooms =
    childrenWithBed > 0 ? adults : Number.POSITIVE_INFINITY

  const candidates: SmartFamilyRoomMixCandidate[] = []
  const seenKeys = new Set<string>()

  const pushCandidate = (candidate: SmartFamilyRoomMixCandidate): void => {
    const key = buildMixKey(candidate.roomMix)
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    candidates.push(candidate)
  }

  // Sharing-only candidate (only when allowed: `!preferPrivate && childrenWithBed === 0`)
  const sharingPrice = allowSharing ? priceOf("sharing") : null
  if (sharingPrice !== null) {
    pushCandidate({
      roomMix: [
        {
          roomTier: "sharing",
          paxCount: bedPax,
          roomCount: bedPax,
          unitRetailPkr: sharingPrice,
        },
      ],
      totalRetailPkr: bedPax * sharingPrice,
      totalRooms: bedPax,
      totalBeds: bedPax,
      unoccupiedBeds: 0,
      usesSharing: true,
    })
  }

  if (privateTiers.length > 0) {
    const tierMeta = privateTiers.map((tier) => {
      const cap = PRIVATE_TIER_CAPACITY[tier]
      const bedStep = getTierBedStep(tier, input.roomOccupancyRules)
      const roomStep = bedStep / cap
      return {
        tier,
        cap,
        bedStep,
        roomStep,
        price: priceOf(tier)!,
      }
    })

    // Pre-reduce very large groups in O(1) using the largest offered private tier
    // while keeping a bounded remainder window for exact mix optimization.
    const bulkTier = tierMeta[0]!
    const baseBulkBlocks =
      bedPax > 25 ? Math.max(0, Math.floor((bedPax - 16) / bulkTier.bedStep)) : 0
    const baseBeds = baseBulkBlocks * bulkTier.bedStep
    const baseRooms = baseBulkBlocks * bulkTier.roomStep
    const remainderTarget = bedPax - baseBeds
    const maxStep = Math.max(...tierMeta.map((t) => t.bedStep))

    const runBoundedSearch = (maxExtraBeds: number): void => {
      const counts = new Array<number>(tierMeta.length).fill(0)

      const dfs = (index: number, bedsSoFar: number, roomsSoFar: number): void => {
        if (baseRooms + roomsSoFar > maxRooms) return
        if (bedsSoFar > remainderTarget + maxExtraBeds) return

        if (index === tierMeta.length) {
          if (bedsSoFar < remainderTarget) return
          const totalBeds = baseBeds + bedsSoFar
          const totalRooms = baseRooms + roomsSoFar
          const roomMix: RoomMixItem[] = []
          let totalRetailPkr = 0

          for (let i = 0; i < tierMeta.length; i++) {
            const meta = tierMeta[i]!
            const blocks = counts[i]! + (i === 0 ? baseBulkBlocks : 0)
            if (blocks <= 0) continue
            const tierRooms = blocks * meta.roomStep
            const tierBeds = blocks * meta.bedStep
            totalRetailPkr += tierBeds * meta.price
            roomMix.push({
              roomTier: meta.tier,
              paxCount: tierBeds,
              roomCount: tierRooms,
              unitRetailPkr: meta.price,
            })
          }

          pushCandidate({
            roomMix,
            totalRetailPkr,
            totalRooms,
            totalBeds,
            unoccupiedBeds: totalBeds - bedPax,
            usesSharing: false,
          })
          return
        }

        const meta = tierMeta[index]!
        const maxBlocks = Math.floor(
          (remainderTarget + maxExtraBeds - bedsSoFar) / meta.bedStep
        )
        for (let blocks = 0; blocks <= maxBlocks; blocks++) {
          counts[index] = blocks
          dfs(
            index + 1,
            bedsSoFar + blocks * meta.bedStep,
            roomsSoFar + blocks * meta.roomStep
          )
        }
        counts[index] = 0
      }

      dfs(0, 0, 0)
    }

    runBoundedSearch(Math.max(4, maxStep - 1))
    if (candidates.filter((c) => !c.usesSharing).length === 0) {
      runBoundedSearch(maxStep * 2)
    }
  }

  if (candidates.length === 0) {
    return {
      isPossible: false,
      bedPax,
      roomMix: [],
      totalRetailPkr: 0,
      totalRooms: 0,
      totalBeds: 0,
      unoccupiedBeds: 0,
      alternatives: [],
      warning:
        childrenWithBed > 0
          ? `Cannot allocate ${bedPax} beds in at most ${adults} room${adults === 1 ? "" : "s"} with the offered room tiers.`
          : "No valid room combination matches the occupancy rules for this party size.",
    }
  }

  candidates.sort(compareRoomMixCandidates)
  const primary = candidates[0]!
  const alternatives = candidates.slice(1, 4)
  const warning =
    primary.unoccupiedBeds > 0
      ? `Exact ${bedPax}-bed fit is unavailable with the offered room tiers; allocated ${primary.totalBeds} beds (${primary.unoccupiedBeds} unoccupied bed${primary.unoccupiedBeds === 1 ? "" : "s"}).`
      : undefined

  return {
    isPossible: true,
    bedPax,
    roomMix: primary.roomMix,
    totalRetailPkr: primary.totalRetailPkr,
    totalRooms: primary.totalRooms,
    totalBeds: primary.totalBeds,
    unoccupiedBeds: primary.unoccupiedBeds,
    alternatives,
    ...(warning ? { warning } : {}),
  }
}

export interface EarlyArrivalTrapCheck {
  isEarlyArrivalTrap: boolean
  parsedTime24h: string | null
  minutesSinceMidnight: number | null
  recommendedAction:
    | "book_prior_night_or_early_checkin"
    | "standard_checkin"
    | "unknown_arrival_time"
  warning: string | null
}

function parseArrivalTimeMinutes(
  raw: string | null | undefined
): { hours: number; minutes: number } | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const isoMatch = ISO_DATETIME_TIME_RE.exec(trimmed)
  if (isoMatch) {
    const hours = Number(isoMatch[1])
    const minutes = Number(isoMatch[2])
    return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59
      ? { hours, minutes }
      : null
  }

  const m12 = TIME_12H_RE.exec(trimmed)
  if (m12) {
    let hours = Number(m12[1])
    const minutes = Number(m12[2])
    const period = m12[4]!.toUpperCase()
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null
    if (period === "AM") {
      if (hours === 12) hours = 0
    } else if (hours !== 12) {
      hours += 12
    }
    return { hours, minutes }
  }

  const m24 = TIME_24H_RE.exec(trimmed)
  if (m24) {
    const hours = Number(m24[1])
    const minutes = Number(m24[2])
    return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59
      ? { hours, minutes }
      : null
  }

  return null
}

/**
 * Flags early-morning KSA flight arrivals (`00:00–11:00` inclusive) against
 * standard `16:00` Haramain hotel check-in (`RT-16`).
 */
export function checkEarlyArrivalHotelTrap(
  arrivalTimeKsa: string | null | undefined
): EarlyArrivalTrapCheck {
  const parsed = parseArrivalTimeMinutes(arrivalTimeKsa)
  if (!parsed) {
    return {
      isEarlyArrivalTrap: false,
      parsedTime24h: null,
      minutesSinceMidnight: null,
      recommendedAction: "unknown_arrival_time",
      warning: null,
    }
  }

  const minutesSinceMidnight = parsed.hours * 60 + parsed.minutes
  const parsedTime24h = `${String(parsed.hours).padStart(2, "0")}:${String(parsed.minutes).padStart(2, "0")}`
  const isEarlyArrivalTrap =
    minutesSinceMidnight >= 0 &&
    minutesSinceMidnight <= EARLY_ARRIVAL_TRAP_END_MINUTES

  return {
    isEarlyArrivalTrap,
    parsedTime24h,
    minutesSinceMidnight,
    recommendedAction: isEarlyArrivalTrap
      ? "book_prior_night_or_early_checkin"
      : "standard_checkin",
    warning: isEarlyArrivalTrap
      ? `Arrival at ${parsedTime24h} KSA precedes standard 16:00 hotel check-in; confirm early check-in or add the prior night to prevent a lobby wait.`
      : null,
  }
}

// ==========================================
// 6. IMMUTABLE QUOTE LIVE DRIFT CHECK (`D-10` Law #9, `SAER-WIN-02`)
// ==========================================

export interface QuoteLiveDriftInput {
  snapshotNetPkr: number
  liveNetPkr: number
  tolerancePkr?: number
}

export interface QuoteLiveDriftResult {
  snapshotNetPkr: number
  liveNetPkr: number
  driftPkr: number
  driftPercent: number
  direction: "increased" | "decreased" | "unchanged"
  requiresAdminReview: boolean
}

/**
 * Compares a frozen quote snapshot net cost against today's live vendor net cost
 * (`D-10` Law #9 & `SAER-WIN-02`).
 */
export function computeQuoteLiveDrift(
  input: QuoteLiveDriftInput
): QuoteLiveDriftResult {
  const snapshotNetPkr = Number.isFinite(input.snapshotNetPkr)
    ? normalizeZero(input.snapshotNetPkr)
    : 0
  const liveNetPkr = Number.isFinite(input.liveNetPkr)
    ? normalizeZero(input.liveNetPkr)
    : 0
  const tolerancePkr =
    typeof input.tolerancePkr === "number" &&
    Number.isFinite(input.tolerancePkr) &&
    input.tolerancePkr >= 0
      ? input.tolerancePkr
      : 0

  const driftPkr = normalizeZero(liveNetPkr - snapshotNetPkr)
  const direction: QuoteLiveDriftResult["direction"] =
    driftPkr > 0 ? "increased" : driftPkr < 0 ? "decreased" : "unchanged"

  const rawPercent =
    snapshotNetPkr === 0
      ? liveNetPkr === 0
        ? 0
        : 100
      : Math.round((driftPkr / snapshotNetPkr) * 10_000) / 100
  const driftPercent = normalizeZero(rawPercent)

  return {
    snapshotNetPkr,
    liveNetPkr,
    driftPkr,
    driftPercent,
    direction,
    requiresAdminReview: Math.abs(driftPkr) > tolerancePkr,
  }
}
