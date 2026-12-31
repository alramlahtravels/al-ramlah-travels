import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm"
import type { Database } from "@/db"
import * as schema from "@/db/schema"
import type {
  HotelPricingBasis,
  HotelRoomKind,
  HygieneStatus,
  RateCurrency,
  TransportRateBookingMode,
  VisaBundleType,
  VisaDurationBand,
} from "@/db/schema/shared-enums"

export const DEFAULT_VISA_SHORT_TERM_PKR = 42_500
export const DEFAULT_VISA_LONG_TERM_PKR = 68_000
export const DEFAULT_VISA_SHORT_TERM_SAR = 470
export const DEFAULT_VISA_LONG_TERM_SAR = 750
export const DEFAULT_MASAR_10D_SAR = 500
export const DEFAULT_MASAR_15D_SAR = 515
export const DEFAULT_MASAR_21D_SAR = 530
export const DEFAULT_MASAR_28D_SAR = 545
const DEFAULT_SAR_TO_PKR = 75
const FALLBACK_UPDATED_AT = new Date("2026-11-15T00:00:00.000Z")

export interface SynthesizedVisaRateRow {
  id: string
  tier: "short_term" | "long_term"
  label: string
  maxDays: 30 | 90
  pricePkr: number
  priceSar: number
  withoutMasarPriceSar: number
  withMasar10DaysSar: number
  withMasar15DaysSar: number
  withMasar21DaysSar: number
  withMasar28DaysSar: number
  notes: string | null
  updatedAt: Date
}

export interface VisaRateCardLike {
  id: string
  supplierId: string
  visaBundleType: VisaBundleType
  durationBand: VisaDurationBand
  currency: RateCurrency
  adultPayable: number
  retailStandalonePkr: number | null
  hygieneStatus?: HygieneStatus
  updatedAt?: Date | string
}

export interface TransportRateMatrixEntry {
  id: string
  sectorId: string
  vehicleId: string
  rateSar: number
  ratePkrOverride: number | null
  notes: string | null
  updatedAt: Date
}

export interface HotelTariffHint {
  sharingPriceSar: number
  roomPriceSar: number
  quadPriceSar: number
  triplePriceSar: number
  doublePriceSar: number
  breakfastPriceSarPerPax: number
  halfBoardPriceSarPerPax: number
  fullBoardPriceSarPerPax: number
}

export interface RateCardBenchmark {
  rateKind: "hotel_nightly" | "umrah_visa" | "transport_route"
  hotelId?: string | null
  city?: string | null
  title: string
  routeOrVehicle?: string | null
  primaryNetPkr: number
  secondaryNetPkr?: number | null
  supplierName?: string | null
}

function toSafeDate(value: Date | string | undefined | null): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value
  }
  if (typeof value === "string") {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }
  return FALLBACK_UPDATED_AT
}

function maxDate(dates: ReadonlyArray<Date>): Date {
  let latest: Date | null = null
  for (const d of dates) {
    if (!latest || d.getTime() > latest.getTime()) {
      latest = d
    }
  }
  return latest ?? FALLBACK_UPDATED_AT
}

function pickPreferredVisaCard(
  candidates: ReadonlyArray<VisaRateCardLike>,
  directSupplierId?: string | null
): VisaRateCardLike | null {
  if (candidates.length === 0) return null
  const scored = [...candidates].sort((a, b) => {
    const aDirect = Boolean(directSupplierId && a.supplierId === directSupplierId)
    const bDirect = Boolean(directSupplierId && b.supplierId === directSupplierId)
    const aRetail =
      typeof a.retailStandalonePkr === "number" && a.retailStandalonePkr > 0
    const bRetail =
      typeof b.retailStandalonePkr === "number" && b.retailStandalonePkr > 0

    if (aDirect && aRetail !== (bDirect && bRetail)) {
      return aDirect && aRetail ? -1 : 1
    }
    if (aDirect !== bDirect) return aDirect ? -1 : 1

    const aVisaOnly = a.visaBundleType === "visa_only"
    const bVisaOnly = b.visaBundleType === "visa_only"
    if (aVisaOnly && aRetail !== (bVisaOnly && bRetail)) {
      return aVisaOnly && aRetail ? -1 : 1
    }
    if (aRetail !== bRetail) return aRetail ? -1 : 1
    if (aVisaOnly !== bVisaOnly) return aVisaOnly ? -1 : 1

    const aSar = a.currency === "SAR" ? 0 : 1
    const bSar = b.currency === "SAR" ? 0 : 1
    if (aSar !== bSar) return aSar - bSar

    if (a.adultPayable !== b.adultPayable) {
      return a.adultPayable - b.adultPayable
    }
    return toSafeDate(b.updatedAt).getTime() - toSafeDate(a.updatedAt).getTime()
  })
  return scored[0] ?? null
}

function pickPreferredMasarSar(
  candidates: ReadonlyArray<VisaRateCardLike>,
  directSupplierId: string | null | undefined,
  fallbackSar: number
): { sar: number; updatedAt: Date | null } {
  const sarCards = candidates.filter(
    (c) => c.currency === "SAR" && Number.isFinite(c.adultPayable) && c.adultPayable > 0
  )
  const picked = pickPreferredVisaCard(sarCards, directSupplierId)
  if (!picked) {
    return { sar: fallbackSar, updatedAt: null }
  }
  return {
    sar: Math.round(picked.adultPayable),
    updatedAt: toSafeDate(picked.updatedAt),
  }
}

/**
 * Pure synthesizer mapping normalized V2 `visa_rate_cards` rows into the two
 * canonical tier objects (`short_term` <=30d and `long_term` 31-90d) expected
 * by `getPublicVisaRates`, `CustomJourneyBuilder`, `calculateVisaTierAndCost`,
 * and admin `quote-hints.ts`.
 *
 * Wholesale SAR fields (`priceSar`, `withoutMasarPriceSar`, `withMasar*Sar`)
 * MUST be stripped before serializing to any public RSC/DTO (`CONST-SEO-03`).
 */
export function synthesizeVisaRatesFromCards(
  cards: ReadonlyArray<VisaRateCardLike>,
  directSupplierId?: string | null
): SynthesizedVisaRateRow[] {
  const activeCards = cards.filter(
    (c) => !c.hygieneStatus || c.hygieneStatus === "active"
  )

  const byBand = (band: VisaDurationBand): VisaRateCardLike[] =>
    activeCards.filter((c) => c.durationBand === band)

  const bestShort = pickPreferredVisaCard(
    byBand("short_term_30d"),
    directSupplierId
  )
  const bestLong = pickPreferredVisaCard(
    byBand("long_term_90d"),
    directSupplierId
  )

  const masar10 = pickPreferredMasarSar(
    byBand("masar_10d"),
    directSupplierId,
    DEFAULT_MASAR_10D_SAR
  )
  const masar15 = pickPreferredMasarSar(
    byBand("masar_15d"),
    directSupplierId,
    DEFAULT_MASAR_15D_SAR
  )
  const masar21 = pickPreferredMasarSar(
    byBand("masar_21d"),
    directSupplierId,
    DEFAULT_MASAR_21D_SAR
  )
  const masar28 = pickPreferredMasarSar(
    byBand("masar_28d"),
    directSupplierId,
    DEFAULT_MASAR_28D_SAR
  )

  const shortPricePkr =
    bestShort?.retailStandalonePkr && bestShort.retailStandalonePkr > 0
      ? Math.round(bestShort.retailStandalonePkr)
      : bestShort?.currency === "PKR" && bestShort.adultPayable > 0
        ? Math.round(bestShort.adultPayable)
        : DEFAULT_VISA_SHORT_TERM_PKR

  const shortPriceSar =
    bestShort?.currency === "SAR" && bestShort.adultPayable > 0
      ? Math.round(bestShort.adultPayable)
      : DEFAULT_VISA_SHORT_TERM_SAR

  const longPricePkr =
    bestLong?.retailStandalonePkr && bestLong.retailStandalonePkr > 0
      ? Math.round(bestLong.retailStandalonePkr)
      : bestLong?.currency === "PKR" && bestLong.adultPayable > 0
        ? Math.round(bestLong.adultPayable)
        : DEFAULT_VISA_LONG_TERM_PKR

  const longPriceSar =
    bestLong?.currency === "SAR" && bestLong.adultPayable > 0
      ? Math.round(bestLong.adultPayable)
      : DEFAULT_VISA_LONG_TERM_SAR

  const shortDates: Date[] = []
  if (bestShort) shortDates.push(toSafeDate(bestShort.updatedAt))
  if (masar10.updatedAt) shortDates.push(masar10.updatedAt)
  if (masar15.updatedAt) shortDates.push(masar15.updatedAt)
  if (masar21.updatedAt) shortDates.push(masar21.updatedAt)
  if (masar28.updatedAt) shortDates.push(masar28.updatedAt)

  const shortTermRow: SynthesizedVisaRateRow = {
    id: bestShort?.id ?? "v2-visa-short-term",
    tier: "short_term",
    label: "Short-Term Umrah Visa (Up to 30 Days)",
    maxDays: 30,
    pricePkr: shortPricePkr,
    priceSar: shortPriceSar,
    withoutMasarPriceSar: shortPriceSar,
    withMasar10DaysSar: masar10.sar,
    withMasar15DaysSar: masar15.sar,
    withMasar21DaysSar: masar21.sar,
    withMasar28DaysSar: masar28.sar,
    notes: null,
    updatedAt: maxDate(shortDates),
  }

  const longTermRow: SynthesizedVisaRateRow = {
    id: bestLong?.id ?? "v2-visa-long-term",
    tier: "long_term",
    label: "Long-Term Umrah Visa (31 to 90 Days)",
    maxDays: 90,
    pricePkr: longPricePkr,
    priceSar: longPriceSar,
    withoutMasarPriceSar: longPriceSar,
    withMasar10DaysSar: masar10.sar,
    withMasar15DaysSar: masar15.sar,
    withMasar21DaysSar: masar21.sar,
    withMasar28DaysSar: masar28.sar,
    notes: null,
    updatedAt: bestLong ? toSafeDate(bestLong.updatedAt) : FALLBACK_UPDATED_AT,
  }

  return [shortTermRow, longTermRow]
}

async function resolveDirectAdhocSupplierId(
  database: Database
): Promise<string | null> {
  const [row] = await database
    .select({ id: schema.suppliers.id })
    .from(schema.suppliers)
    .where(eq(schema.suppliers.slug, "direct_adhoc"))
    .limit(1)
  return row?.id ?? null
}

/**
 * Loads active V2 `visa_rate_cards` and synthesizes the canonical `short_term`
 * (`<=30d`) and `long_term` (`31-90d`) rows, preferring `direct_adhoc` supplier
 * rates with `retailStandalonePkr`.
 */
export async function loadSynthesizedVisaRates(
  database: Database
): Promise<SynthesizedVisaRateRow[]> {
  const [directSupplierId, cards] = await Promise.all([
    resolveDirectAdhocSupplierId(database),
    database
      .select({
        id: schema.visaRateCards.id,
        supplierId: schema.visaRateCards.supplierId,
        visaBundleType: schema.visaRateCards.visaBundleType,
        durationBand: schema.visaRateCards.durationBand,
        currency: schema.visaRateCards.currency,
        adultPayable: schema.visaRateCards.adultPayable,
        retailStandalonePkr: schema.visaRateCards.retailStandalonePkr,
        hygieneStatus: schema.visaRateCards.hygieneStatus,
        updatedAt: schema.visaRateCards.updatedAt,
      })
      .from(schema.visaRateCards)
      .where(eq(schema.visaRateCards.hygieneStatus, "active")),
  ])

  return synthesizeVisaRatesFromCards(cards, directSupplierId)
}

function toEffectiveSar(
  amount: number,
  currency: RateCurrency,
  vendorRoePkrPerSar: number | null,
  fallbackSarToPkr = DEFAULT_SAR_TO_PKR
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  if (currency === "SAR") return amount
  const roe =
    typeof vendorRoePkrPerSar === "number" &&
    Number.isFinite(vendorRoePkrPerSar) &&
    vendorRoePkrPerSar > 0
      ? vendorRoePkrPerSar
      : fallbackSarToPkr
  return amount / roe
}

function toEffectivePkr(
  amount: number,
  currency: RateCurrency,
  vendorRoePkrPerSar: number | null,
  fallbackSarToPkr = DEFAULT_SAR_TO_PKR
): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  if (currency === "PKR") return Math.round(amount)
  const roe =
    typeof vendorRoePkrPerSar === "number" &&
    Number.isFinite(vendorRoePkrPerSar) &&
    vendorRoePkrPerSar > 0
      ? vendorRoePkrPerSar
      : fallbackSarToPkr
  return Math.round(amount * roe)
}

/**
 * Loads active V2 `transport_rate_cards` mapped to a `(sectorId, vehicleId)`
 * matrix for internal admin `quote-hints.ts`. Prefers `direct_adhoc` supplier
 * cards, then `private_vehicle` mode, then lowest SAR payable.
 */
export async function loadTransportRateMatrixFromV2(
  database: Database,
  fallbackSarToPkr = DEFAULT_SAR_TO_PKR
): Promise<TransportRateMatrixEntry[]> {
  const [directSupplierId, rows] = await Promise.all([
    resolveDirectAdhocSupplierId(database),
    database
      .select({
        id: schema.transportRateCards.id,
        supplierId: schema.transportRateCards.supplierId,
        sectorId: schema.transportRateCards.sectorId,
        vehicleId: schema.transportRateCards.vehicleId,
        bookingMode: schema.transportRateCards.bookingMode,
        currency: schema.transportRateCards.currency,
        vendorPayableAmount: schema.transportRateCards.vendorPayableAmount,
        vendorRoePkrPerSar: schema.transportRateCards.vendorRoePkrPerSar,
        routeLabel: schema.transportRateCards.routeLabel,
        updatedAt: schema.transportRateCards.updatedAt,
      })
      .from(schema.transportRateCards)
      .where(
        and(
          eq(schema.transportRateCards.hygieneStatus, "active"),
          isNotNull(schema.transportRateCards.sectorId)
        )
      ),
  ])

  const bestByPair = new Map<
    string,
    {
      isDirect: boolean
      bookingMode: TransportRateBookingMode
      effSar: number
      entry: TransportRateMatrixEntry
    }
  >()

  for (const row of rows) {
    if (!row.sectorId) continue
    const key = `${row.sectorId}:${row.vehicleId}`
    const isDirect = Boolean(
      directSupplierId && row.supplierId === directSupplierId
    )
    const effSar = toEffectiveSar(
      Number(row.vendorPayableAmount),
      row.currency,
      row.vendorRoePkrPerSar,
      fallbackSarToPkr
    )
    if (effSar <= 0) continue

    const candidate: TransportRateMatrixEntry = {
      id: row.id,
      sectorId: row.sectorId,
      vehicleId: row.vehicleId,
      rateSar: Math.round(effSar),
      ratePkrOverride:
        row.currency === "PKR" ? Math.round(Number(row.vendorPayableAmount)) : null,
      notes: row.routeLabel || null,
      updatedAt: toSafeDate(row.updatedAt),
    }

    const existing = bestByPair.get(key)
    if (!existing) {
      bestByPair.set(key, {
        isDirect,
        bookingMode: row.bookingMode,
        effSar,
        entry: candidate,
      })
      continue
    }

    let replace = false
    if (isDirect !== existing.isDirect) {
      replace = isDirect
    } else if (row.bookingMode !== existing.bookingMode) {
      replace = row.bookingMode === "private_vehicle"
    } else if (effSar !== existing.effSar) {
      replace = effSar < existing.effSar
    } else if (
      candidate.updatedAt.getTime() > existing.entry.updatedAt.getTime()
    ) {
      replace = true
    }

    if (replace) {
      bestByPair.set(key, {
        isDirect,
        bookingMode: row.bookingMode,
        effSar,
        entry: candidate,
      })
    }
  }

  return Array.from(bestByPair.values()).map((item) => item.entry)
}

interface HotelCardWinner {
  hotelId: string
  roomKind: HotelRoomKind
  minOccupancy: number
  maxOccupancy: number
  pricingBasis: HotelPricingBasis
  mealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  isDirect: boolean
  effSar: number
}

function toPrivateRoomNightSar(card: HotelCardWinner): number {
  if (card.pricingBasis === "per_room_night") {
    return card.effSar
  }
  return card.effSar * Math.max(1, card.maxOccupancy)
}

function toSharingBedNightSar(card: HotelCardWinner): number {
  if (card.pricingBasis === "per_bed_night") {
    return card.effSar
  }
  return card.effSar / Math.max(1, card.maxOccupancy)
}

function pickBestRoomRate(
  cards: ReadonlyArray<HotelCardWinner>,
  targetOccupancy: 2 | 3 | 4
): number {
  const privateCards = cards.filter((c) => c.roomKind === "private_room")
  if (privateCards.length === 0) return 0

  const matchRank = (card: HotelCardWinner): number | null => {
    if (
      card.minOccupancy === targetOccupancy &&
      card.maxOccupancy === targetOccupancy
    ) {
      return 0
    }
    if (card.maxOccupancy === targetOccupancy) {
      return 1
    }
    if (
      card.minOccupancy <= targetOccupancy &&
      card.maxOccupancy >= targetOccupancy
    ) {
      return 2
    }
    if (targetOccupancy === 4 && card.maxOccupancy > 4) {
      return 3
    }
    return null
  }

  const eligible = privateCards
    .map((card) => ({ card, rank: matchRank(card) }))
    .filter(
      (item): item is { card: HotelCardWinner; rank: number } =>
        item.rank !== null
    )
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank
      if (a.card.isDirect !== b.card.isDirect) return a.card.isDirect ? -1 : 1
      const aRoomOnly = a.card.mealPlan === "room_only" ? 0 : 1
      const bRoomOnly = b.card.mealPlan === "room_only" ? 0 : 1
      if (aRoomOnly !== bRoomOnly) return aRoomOnly - bRoomOnly
      return toPrivateRoomNightSar(a.card) - toPrivateRoomNightSar(b.card)
    })

  const best = eligible[0]
  return best ? Math.round(toPrivateRoomNightSar(best.card)) : 0
}

function deriveMealSupplementPerPax(
  cards: ReadonlyArray<HotelCardWinner>,
  targetMeal: "breakfast" | "half_board" | "full_board"
): number {
  const roomOnlyCards = cards.filter((c) => c.mealPlan === "room_only")
  if (roomOnlyCards.length === 0) return 0

  const targetCards = cards.filter((c) => c.mealPlan === targetMeal)
  let bestDelta: number | null = null

  for (const mealCard of targetCards) {
    const base = roomOnlyCards.find(
      (ro) =>
        ro.roomKind === mealCard.roomKind &&
        ro.maxOccupancy === mealCard.maxOccupancy
    )
    if (!base) continue

    const rawDelta = mealCard.effSar - base.effSar
    if (rawDelta <= 0) continue

    const perPax =
      mealCard.pricingBasis === "per_bed_night"
        ? rawDelta
        : rawDelta / Math.max(1, mealCard.maxOccupancy)
    const rounded = Math.round(perPax)
    if (rounded > 0 && (bestDelta === null || rounded < bestDelta)) {
      bestDelta = rounded
    }
  }

  return bestDelta ?? 0
}

/**
 * Loads active V2 `hotel_rate_cards` and derives per-hotel SAR tariff hints
 * strictly for internal admin `quote-hints.ts`. NEVER serialize the return
 * value into any public RSC or DTO (`CONST-SEO-03`).
 */
export async function loadHotelTariffHintsFromV2(
  database: Database,
  hotelIds?: readonly string[],
  fallbackSarToPkr = DEFAULT_SAR_TO_PKR
): Promise<Record<string, HotelTariffHint>> {
  if (hotelIds && hotelIds.length === 0) {
    return {}
  }

  const uniqueHotelIds = hotelIds
    ? Array.from(new Set(hotelIds.filter(Boolean)))
    : null

  const whereClause =
    uniqueHotelIds && uniqueHotelIds.length > 0
      ? and(
          eq(schema.hotelRateCards.hygieneStatus, "active"),
          isNotNull(schema.hotelRateCards.hotelId),
          inArray(schema.hotelRateCards.hotelId, uniqueHotelIds)
        )
      : and(
          eq(schema.hotelRateCards.hygieneStatus, "active"),
          isNotNull(schema.hotelRateCards.hotelId)
        )

  const [directSupplierId, rows] = await Promise.all([
    resolveDirectAdhocSupplierId(database),
    database
      .select({
        supplierId: schema.hotelRateCards.supplierId,
        hotelId: schema.hotelRateCards.hotelId,
        roomKind: schema.hotelRateCards.roomKind,
        minOccupancy: schema.hotelRateCards.minOccupancy,
        maxOccupancy: schema.hotelRateCards.maxOccupancy,
        pricingBasis: schema.hotelRateCards.pricingBasis,
        mealPlan: schema.hotelRateCards.mealPlan,
        currency: schema.hotelRateCards.currency,
        vendorPayableAmount: schema.hotelRateCards.vendorPayableAmount,
        taxMultiplier: schema.hotelRateCards.taxMultiplier,
        vendorRoePkrPerSar: schema.hotelRateCards.vendorRoePkrPerSar,
      })
      .from(schema.hotelRateCards)
      .where(whereClause),
  ])

  const winners = new Map<string, HotelCardWinner>()
  for (const row of rows) {
    if (!row.hotelId) continue
    const taxMult =
      typeof row.taxMultiplier === "number" &&
      Number.isFinite(row.taxMultiplier) &&
      row.taxMultiplier > 0
        ? row.taxMultiplier
        : 1
    const effSar = toEffectiveSar(
      Number(row.vendorPayableAmount) * taxMult,
      row.currency,
      row.vendorRoePkrPerSar,
      fallbackSarToPkr
    )
    if (effSar <= 0) continue

    const isDirect = Boolean(
      directSupplierId && row.supplierId === directSupplierId
    )
    const bucketKey = `${row.hotelId}:${row.roomKind}:${row.maxOccupancy}:${row.mealPlan}`
    const candidate: HotelCardWinner = {
      hotelId: row.hotelId,
      roomKind: row.roomKind,
      minOccupancy: row.minOccupancy,
      maxOccupancy: row.maxOccupancy,
      pricingBasis: row.pricingBasis,
      mealPlan: row.mealPlan,
      isDirect,
      effSar,
    }

    const existing = winners.get(bucketKey)
    if (
      !existing ||
      (isDirect && !existing.isDirect) ||
      (isDirect === existing.isDirect && effSar < existing.effSar)
    ) {
      winners.set(bucketKey, candidate)
    }
  }

  const byHotel = new Map<string, HotelCardWinner[]>()
  for (const winner of winners.values()) {
    const list = byHotel.get(winner.hotelId) ?? []
    list.push(winner)
    byHotel.set(winner.hotelId, list)
  }

  const hints: Record<string, HotelTariffHint> = {}
  for (const [hotelId, cards] of byHotel.entries()) {
    const sharingCandidates = cards
      .filter((c) => c.roomKind === "sharing_bed")
      .sort((a, b) => {
        if (a.isDirect !== b.isDirect) return a.isDirect ? -1 : 1
        return toSharingBedNightSar(a) - toSharingBedNightSar(b)
      })
    const sharingPriceSar = sharingCandidates[0]
      ? Math.round(toSharingBedNightSar(sharingCandidates[0]))
      : 0

    const doublePriceSar = pickBestRoomRate(cards, 2)
    const triplePriceSar = pickBestRoomRate(cards, 3)
    const quadPriceSar = pickBestRoomRate(cards, 4)

    const allPrivateRoomRates = cards
      .filter((c) => c.roomKind === "private_room")
      .map((c) => Math.round(toPrivateRoomNightSar(c)))
      .filter((v) => v > 0)
    const roomPriceSar =
      quadPriceSar ||
      triplePriceSar ||
      doublePriceSar ||
      (allPrivateRoomRates.length > 0 ? Math.min(...allPrivateRoomRates) : 0)

    hints[hotelId] = {
      sharingPriceSar,
      roomPriceSar,
      quadPriceSar,
      triplePriceSar,
      doublePriceSar,
      breakfastPriceSarPerPax: deriveMealSupplementPerPax(cards, "breakfast"),
      halfBoardPriceSarPerPax: deriveMealSupplementPerPax(cards, "half_board"),
      fullBoardPriceSarPerPax: deriveMealSupplementPerPax(cards, "full_board"),
    }
  }

  return hints
}

/**
 * Loads active V2 wholesale rate-card benchmarks (`hotel_rate_cards`,
 * `visa_rate_cards`, `transport_rate_cards`) strictly for `super_admin`
 * booking dossier views (`T-061`).
 */
export async function loadWholesaleRateBenchmarksFromV2(
  database: Database,
  options: {
    includeVisa: boolean
    includeHotels: boolean
    includeTransport: boolean
    stayHotelIds: readonly string[]
    stayCities: readonly ("makkah" | "madinah")[]
    sarToPkrRate?: number
  }
): Promise<RateCardBenchmark[]> {
  const fallbackRoe =
    typeof options.sarToPkrRate === "number" &&
    Number.isFinite(options.sarToPkrRate) &&
    options.sarToPkrRate > 0
      ? options.sarToPkrRate
      : DEFAULT_SAR_TO_PKR

  const hotelFilters = [
    ...(options.includeHotels && options.stayHotelIds.length > 0
      ? [inArray(schema.hotelRateCards.hotelId, [...options.stayHotelIds])]
      : []),
    ...(options.includeHotels && options.stayCities.length > 0
      ? [inArray(schema.hotelRateCards.city, [...options.stayCities])]
      : []),
  ]

  const [visaRows, hotelRows, transportRows] = await Promise.all([
    options.includeVisa
      ? database
          .select({
            visaBundleType: schema.visaRateCards.visaBundleType,
            durationBand: schema.visaRateCards.durationBand,
            currency: schema.visaRateCards.currency,
            adultPayable: schema.visaRateCards.adultPayable,
            childPayable: schema.visaRateCards.childPayable,
            vendorRoePkrPerSar: schema.visaRateCards.vendorRoePkrPerSar,
            supplierName: schema.suppliers.name,
          })
          .from(schema.visaRateCards)
          .innerJoin(
            schema.suppliers,
            eq(schema.visaRateCards.supplierId, schema.suppliers.id)
          )
          .where(eq(schema.visaRateCards.hygieneStatus, "active"))
          .orderBy(desc(schema.visaRateCards.lastSyncedAt))
          .limit(50)
      : Promise.resolve([]),
    hotelFilters.length > 0
      ? database
          .select({
            hotelId: schema.hotelRateCards.hotelId,
            city: schema.hotelRateCards.city,
            hotelName: schema.hotels.name,
            poolLabel: schema.hotelRateCards.poolLabel,
            vendorRoomLabel: schema.hotelRateCards.vendorRoomLabel,
            roomKind: schema.hotelRateCards.roomKind,
            mealPlan: schema.hotelRateCards.mealPlan,
            currency: schema.hotelRateCards.currency,
            vendorPayableAmount: schema.hotelRateCards.vendorPayableAmount,
            taxMultiplier: schema.hotelRateCards.taxMultiplier,
            vendorRoePkrPerSar: schema.hotelRateCards.vendorRoePkrPerSar,
            supplierName: schema.suppliers.name,
          })
          .from(schema.hotelRateCards)
          .innerJoin(
            schema.suppliers,
            eq(schema.hotelRateCards.supplierId, schema.suppliers.id)
          )
          .leftJoin(
            schema.hotels,
            eq(schema.hotelRateCards.hotelId, schema.hotels.id)
          )
          .where(
            and(
              eq(schema.hotelRateCards.hygieneStatus, "active"),
              or(...hotelFilters)
            )
          )
          .orderBy(desc(schema.hotelRateCards.lastSyncedAt))
          .limit(100)
      : Promise.resolve([]),
    options.includeTransport
      ? database
          .select({
            routeCode: schema.transportRateCards.routeCode,
            routeLabel: schema.transportRateCards.routeLabel,
            vehicleName: schema.vehicles.name,
            currency: schema.transportRateCards.currency,
            vendorPayableAmount: schema.transportRateCards.vendorPayableAmount,
            vendorRoePkrPerSar: schema.transportRateCards.vendorRoePkrPerSar,
            supplierName: schema.suppliers.name,
          })
          .from(schema.transportRateCards)
          .innerJoin(
            schema.suppliers,
            eq(schema.transportRateCards.supplierId, schema.suppliers.id)
          )
          .leftJoin(
            schema.vehicles,
            eq(schema.transportRateCards.vehicleId, schema.vehicles.id)
          )
          .where(eq(schema.transportRateCards.hygieneStatus, "active"))
          .orderBy(desc(schema.transportRateCards.lastSyncedAt))
          .limit(50)
      : Promise.resolve([]),
  ])

  const benchmarks: RateCardBenchmark[] = []

  for (const row of visaRows) {
    const primaryNetPkr = toEffectivePkr(
      Number(row.adultPayable),
      row.currency,
      row.vendorRoePkrPerSar,
      fallbackRoe
    )
    const secondaryNetPkr =
      row.childPayable != null
        ? toEffectivePkr(
            Number(row.childPayable),
            row.currency,
            row.vendorRoePkrPerSar,
            fallbackRoe
          )
        : null
    benchmarks.push({
      rateKind: "umrah_visa",
      title: `Umrah Visa (${row.visaBundleType.replace(/_/g, " ")})`,
      routeOrVehicle: row.durationBand.replace(/_/g, " "),
      primaryNetPkr,
      secondaryNetPkr,
      supplierName: row.supplierName,
    })
  }

  for (const row of hotelRows) {
    const taxMult =
      typeof row.taxMultiplier === "number" &&
      Number.isFinite(row.taxMultiplier) &&
      row.taxMultiplier > 0
        ? row.taxMultiplier
        : 1
    const primaryNetPkr = toEffectivePkr(
      Number(row.vendorPayableAmount) * taxMult,
      row.currency,
      row.vendorRoePkrPerSar,
      fallbackRoe
    )
    const roomDetail =
      row.vendorRoomLabel ||
      `${row.roomKind === "sharing_bed" ? "Shared Bed" : "Private Room"} (${row.mealPlan.replace(/_/g, " ")})`
    benchmarks.push({
      rateKind: "hotel_nightly",
      hotelId: row.hotelId,
      city: row.city,
      title: row.hotelName || row.poolLabel || `${row.city} Hotel Rate`,
      routeOrVehicle: roomDetail,
      primaryNetPkr,
      secondaryNetPkr: null,
      supplierName: row.supplierName,
    })
  }

  for (const row of transportRows) {
    const primaryNetPkr = toEffectivePkr(
      Number(row.vendorPayableAmount),
      row.currency,
      row.vendorRoePkrPerSar,
      fallbackRoe
    )
    benchmarks.push({
      rateKind: "transport_route",
      title: row.routeLabel || row.routeCode || "Ground Transfer",
      routeOrVehicle: row.vehicleName || row.routeCode || null,
      primaryNetPkr,
      secondaryNetPkr: null,
      supplierName: row.supplierName,
    })
  }

  return benchmarks
}
