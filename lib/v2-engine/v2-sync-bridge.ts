import { createHash } from "node:crypto"
import { and, eq, gt, inArray, or, sql } from "drizzle-orm"
import type { TransactionClient } from "@/db"
import { applications } from "@/db/schema/applications"
import {
  airlines,
  departureCities,
  hotels,
  transportSectors,
  vehicles,
} from "@/db/schema/catalog"
import type { RoomOccupancyRules } from "@/db/schema/jsonb-parsers"
import {
  umrahFlightGroups,
  umrahPackageOptions,
  umrahPackageStayLegs,
} from "@/db/schema/packages-v2"
import {
  hotelRateCards,
  transportRateCards,
  vehicleAliases,
  visaRateCards,
} from "@/db/schema/rates"
import { suppliers, vendorRateLimitState } from "@/db/schema/suppliers"
import { canonicalizeHotelName } from "@/lib/domain/hotel-canonical"
import {
  getCanonicalVendorNameScrubRegex,
  isDirtyVendorBatchCode,
  normalizeCanonicalFlightCodeToken,
  resolveVendorAdapter,
} from "@/lib/domain/vendor-registry"
import { normalizeRouteSlug } from "@/lib/seo/slugs"
import { normalizePublicCityCasing } from "@/lib/umrah/display-formatters"
import { buildNormalizedCanonicalFlightKey } from "@/lib/umrah/vendor-winner-comparator"
import type {
  AlRamlahVendorSyncCalculatorCatalogV2,
  AlRamlahVendorSyncHotelV2,
  AlRamlahVendorSyncPackageV2,
  AlRamlahVendorSyncPayloadV2,
  AlRamlahVendorSyncStayLegV2,
} from "@/lib/validations/vendor-sync"
import {
  computeEffectiveSellableSeats,
  detectFlightScheduleChange,
  recordFlightScheduleAlertIfNeeded,
} from "./delta-ingestor"
import {
  MAX_HARAM_DISTANCE_METERS,
  MAX_VALID_VISA_PKR,
  MAX_VALID_VISA_SAR,
  MIN_VALID_PKR_PRICE,
  detectPropertyGuarantee,
  detectShuttleByHotelNameOrFlag,
  normalizeAirlineCode,
  normalizeBaggageAllowance,
} from "./normalizer-quarantine"
import { computePackageOptionPricing } from "./pricing-commission"
import type {
  DateScope,
  GroupDepartureStatus,
  HotelPricingBasis,
  HotelRoomKind,
  HotelTaxMode,
  HygieneStatus,
  MarkupMode,
  PropertyGuarantee,
  RateCurrency,
  ScheduleSnapshot,
  TransportRateBookingMode,
  TransportServiceKind,
  UmrahOptionTier,
  UmrahPackageMode,
  VendorAdapter,
  VendorPriceBasis,
  VisaBundleType,
  VisaDurationBand,
} from "./types"
import { getV2VendorPolicy } from "./vendor-policy"

const DEFAULT_ROOM_OCCUPANCY_RULES: RoomOccupancyRules = {
  doubleMultiple: 1,
  tripleMultiple: 1,
  quadMultiple: 1,
  quintMultiple: 1,
}

type MealPlan = "room_only" | "breakfast" | "half_board" | "full_board"

export interface V2SyncBridgeSummary {
  readonly flightGroupsUpserted: number
  readonly packageOptionsUpserted: number
  readonly stayLegsUpserted: number
  readonly hotelRateCardsUpserted: number
  readonly visaRateCardsUpserted: number
  readonly visaRateCardsQuarantined: number
  readonly transportRateCardsUpserted: number
  readonly scheduleAlertsCreated: number
  readonly flightGroupIdByRef?: Record<string, string>
  readonly packageOptionIdByRef?: Record<string, string>
  readonly warnings: string[]
}

export interface ExistingFlightGroupRef {
  readonly id: string
  readonly bookedSeats: number
  readonly localUnconfirmedHolds: number
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly outboundFlightNo: string | null
  readonly outboundDepTime: string | null
  readonly outboundArrTime: string | null
  readonly outboundArrivesNextDay: boolean
  readonly returnFlightNo: string | null
  readonly returnDepTime: string | null
  readonly returnArrTime: string | null
  readonly returnArrivesNextDay: boolean
  readonly viaAirportCode: string | null
}

export interface ExistingPackageOptionRef {
  readonly id: string
  readonly slug?: string
  readonly optionCode?: string
  readonly title?: string
  readonly tier?: UmrahOptionTier
  readonly giftedInclusions?: string[]
  readonly isPublished?: boolean
  readonly lockRetailPrices: boolean
  readonly lockCuratedHotels: boolean
  readonly isFeatured: boolean
  readonly seoIndexable: boolean
  readonly customMarkupMode: MarkupMode | null
  readonly customMarkupValue: number | null
  readonly promoDiscountPkr: number | null
  readonly promoEndsAt: Date | null
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
}

export interface SupplierMarkupDefaults {
  readonly umrahMarkupMode: MarkupMode
  readonly umrahMarkupValue: number
  readonly infantMarkupValue: number
  readonly cwbMarkupValue: number | null
  readonly commissionDeductionPkr: number | null
}

export interface MapSyncPackageOptions {
  readonly supplierId: string
  readonly adapter: VendorAdapter
  readonly autoPublishPackages: boolean
  readonly existingFlightGroup?: ExistingFlightGroupRef | null
  readonly existingOptionsByRef?: ReadonlyMap<string, ExistingPackageOptionRef>
  readonly supplierMarkup?: SupplierMarkupDefaults
  readonly comTypeFlag?: number | null
  readonly commissionAlreadyDeducted?: boolean
  readonly payloadCommissionAppliedPkr?: number | null
  readonly nowMs?: number
}

export interface MappedFlightGroupRow {
  readonly batchCode: string
  readonly supplierId: string
  readonly vendorExternalRef: string
  readonly upstreamSource: string | null
  readonly canonicalFlightKey: string | null
  readonly packageMode: UmrahPackageMode
  readonly originIataCode: string | null
  readonly arrivalAirportCode: string | null
  readonly airlineCode: string | null
  readonly airlineNameSnapshot: string | null
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly durationDays: number | null
  readonly outboundFlightNo: string | null
  readonly outboundDepTime: string | null
  readonly outboundArrTime: string | null
  readonly outboundArrivesNextDay: boolean
  readonly returnFlightNo: string | null
  readonly returnDepTime: string | null
  readonly returnArrTime: string | null
  readonly returnArrivesNextDay: boolean
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly viaAirportCode: string | null
  readonly outboundBaggageKg: number | null
  readonly returnBaggageKg: number | null
  readonly handCarryKg: number | null
  readonly baggageLabel: string | null
  readonly inFlightMealIncluded: boolean | null
  readonly totalSeats: number
  readonly bookedSeats: number
  readonly vendorAvailableSeats: number
  readonly localUnconfirmedHolds: number
  readonly vendorReportedSeats: number
  readonly seatsPlus: boolean
  readonly status: GroupDepartureStatus
  readonly scheduleSnapshot: ScheduleSnapshot
}

export interface MappedStayLegRow {
  readonly legOrder: number
  readonly city: "makkah" | "madinah"
  readonly hotelNameSnapshot: string
  readonly canonicalHotelKey: string
  readonly vendorHotelRef: string | null
  readonly starsSnapshot: number | null
  readonly distanceMetersSnapshot: number | null
  readonly isShuttle: boolean
  readonly propertyGuarantee: PropertyGuarantee
  readonly nights: number
  readonly checkInDate: string | null
  readonly checkOutDate: string | null
}

export interface MappedPackageOptionRow {
  readonly slug: string
  readonly optionCode: string
  readonly title: string
  readonly tier: UmrahOptionTier
  readonly supplierId: string
  readonly vendorExternalRef: string
  readonly rawOptionRef: string | null
  readonly upstreamSource: string | null
  readonly priceBasis: VendorPriceBasis
  readonly comTypeFlag: number | null
  readonly commissionDeductionPkr: number
  readonly totalMakkahNights: number
  readonly totalMadinahNights: number
  readonly hotelMealPlan: MealPlan
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: string[]
  readonly roomOccupancyRulesJson: RoomOccupancyRules
  readonly isLeadOption: boolean
  readonly isFeatured: boolean
  readonly isPublished: boolean
  readonly seoIndexable: boolean
  readonly netSharingPkr: number | null
  readonly netQuintPkr: number | null
  readonly netQuadPkr: number | null
  readonly netTriplePkr: number | null
  readonly netDoublePkr: number | null
  readonly netCwbPkr: number | null
  readonly netInfantPkr: number | null
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly leadPricePkr: number | null
  readonly lockRetailPrices: boolean
  readonly lockCuratedHotels: boolean
  readonly stayLegs: MappedStayLegRow[]
}

export interface MapSyncPackageResult {
  readonly flightGroup: MappedFlightGroupRow | null
  readonly options: MappedPackageOptionRow[]
  readonly warnings: string[]
}

export interface MapCalculatorCatalogOptions {
  readonly supplierId: string
  readonly adapter: VendorAdapter
  readonly matchedHotelIds?: ReadonlyMap<string, string>
  readonly vehicleIdByNormalizedLabel?: ReadonlyMap<string, string>
  readonly sectorIdByNormalizedRoute?: ReadonlyMap<string, string>
}

export interface MappedHotelRateCardRow {
  readonly supplierId: string
  readonly hotelId: string | null
  readonly city: "makkah" | "madinah"
  readonly poolLabel: string | null
  readonly zoneDistanceMaxMeters: number | null
  readonly vendorRateRef: string
  readonly vendorRoomLabel: string | null
  readonly roomKind: HotelRoomKind
  readonly minOccupancy: number
  readonly maxOccupancy: number
  readonly pricingBasis: HotelPricingBasis
  readonly mealPlan: MealPlan
  readonly propertyGuarantee: PropertyGuarantee
  readonly currency: RateCurrency
  readonly vendorPayableAmount: number
  readonly taxMode: HotelTaxMode
  readonly taxMultiplier: number
  readonly vendorRoePkrPerSar: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly weekdayMask: number
  readonly isPeakOverride: boolean
  readonly hygieneStatus: HygieneStatus
  readonly quarantineReason: string | null
}

export interface MappedVisaRateCardRow {
  readonly supplierId: string
  readonly vendorRateRef: string
  readonly visaBundleType: VisaBundleType
  readonly durationBand: VisaDurationBand
  readonly currency: RateCurrency
  readonly adultPayable: number
  readonly childPayable: number | null
  readonly infantPayable: number | null
  readonly vendorRoePkrPerSar: number | null
  readonly retailStandalonePkr: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly isPeakOverride: boolean
  readonly hygieneStatus: HygieneStatus
  readonly quarantineReason: string | null
}

export interface MappedTransportRateCardRow {
  readonly supplierId: string
  readonly vendorRateRef: string
  readonly sectorId: string | null
  readonly serviceKind: TransportServiceKind
  readonly routeCode: string | null
  readonly routeLabel: string
  readonly originCity: string | null
  readonly destinationCity: string | null
  readonly isDirected: boolean
  readonly vehicleId: string
  readonly bookingMode: TransportRateBookingMode
  readonly currency: RateCurrency
  readonly vendorPayableAmount: number
  readonly vendorRoePkrPerSar: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly isPeakOverride: boolean
  readonly hygieneStatus: HygieneStatus
  readonly quarantineReason: string | null
}

export interface MapCalculatorCatalogResult {
  readonly hotelRateCards: MappedHotelRateCardRow[]
  readonly visaRateCards: MappedVisaRateCardRow[]
  readonly transportRateCards: MappedTransportRateCardRow[]
  readonly visaQuarantinedCount: number
  readonly warnings: string[]
}

export interface MirrorVendorSyncToV2Params {
  readonly supplierId: string
  readonly adapter: VendorAdapter
  readonly payload: AlRamlahVendorSyncPayloadV2
  readonly autoPublishPackages: boolean
  readonly commissionAlreadyDeducted?: boolean
  readonly now?: Date
}

// ==========================================
// PURE SANITIZATION & COERCION HELPERS
// ==========================================

function shortStableHash(input: string, len = 10): string {
  return createHash("sha256").update(input, "utf8").digest("hex").slice(0, len)
}

export function buildMaskedBatchCode(
  supplierId: string,
  vendorExternalRef: string
): string {
  const hash = shortStableHash(`${supplierId}:${vendorExternalRef}`, 8).toUpperCase()
  return `ART-UF-${hash}`
}

function buildOptionCode(supplierId: string, optionExternalRef: string): string {
  const hash = shortStableHash(`${supplierId}:${optionExternalRef}`, 12).toUpperCase()
  return `OPT-${hash}`
}

function buildOptionSlug(
  title: string,
  supplierId: string,
  optionExternalRef: string
): string {
  const scrubbed = title
    .replace(getCanonicalVendorNameScrubRegex(), " ")
    .replace(/\s+/g, " ")
    .trim()
  const baseSlug = (normalizeRouteSlug(scrubbed, 72) || "umrah-option").slice(
    0,
    72
  )
  const hash = shortStableHash(`${supplierId}:${optionExternalRef}`, 10)
  return `${baseSlug}-${hash}`
}

/**
 * Enforces `P-10` SQL `CHECK` constraint (`NULL` = not offered, `0` = on request,
 * positive values `< 5000` coerced to `null` with warning so inserts never crash).
 */
export function coerceP10Price(
  raw: number | null | undefined,
  label: string,
  warnings: string[]
): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw) || raw < 0) {
    return null
  }
  const rounded = Math.round(raw)
  if (rounded === 0) return 0
  if (rounded < MIN_VALID_PKR_PRICE) {
    warnings.push(
      `P-10 guard coerced ${label}=${rounded} PKR (<${MIN_VALID_PKR_PRICE}) to null.`
    )
    return null
  }
  return rounded
}

function normalizePositiveDistanceMeters(
  raw: number | null | undefined
): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return null
  }
  const rounded = Math.round(raw)
  if (rounded > MAX_HARAM_DISTANCE_METERS) return null
  return rounded
}

function normalizeStars1To5(raw: number | null | undefined): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null
  const rounded = Math.round(raw)
  if (rounded < 1 || rounded > 5) return null
  return rounded
}

function normalizeMealPlan(raw: string | null | undefined): MealPlan {
  if (typeof raw !== "string") return "room_only"
  const norm = raw.trim().toLowerCase().replace(/[\s-]+/g, "_")
  if (norm === "breakfast" || norm === "bb" || norm === "bed_and_breakfast") {
    return "breakfast"
  }
  if (norm === "half_board" || norm === "hb") {
    return "half_board"
  }
  if (norm === "full_board" || norm === "fb") {
    return "full_board"
  }
  return "room_only"
}

function deriveOptionTier(
  starsList: ReadonlyArray<number | null>
): UmrahOptionTier {
  const valid = starsList.filter(
    (s): s is number => typeof s === "number" && s >= 1 && s <= 5
  )
  if (valid.length === 0) return "economy"
  const maxStars = Math.max(...valid)
  if (maxStars >= 5) return "5_star"
  if (maxStars === 4) return "4_star"
  if (maxStars === 3) return "3_star"
  return "economy"
}

function deriveFlightStatus(sellableSeats: number): GroupDepartureStatus {
  if (sellableSeats <= 0) return "sold_out"
  if (sellableSeats <= 5) return "filling_fast"
  return "open"
}

function normalizeVehicleOrRouteKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function readOptionalNumberField(
  obj: unknown,
  field: string
): number | null {
  if (!obj || typeof obj !== "object") return null
  const val = (obj as Record<string, unknown>)[field]
  return typeof val === "number" && Number.isFinite(val) ? val : null
}

function readOptionalStringField(
  obj: unknown,
  field: string
): string | null {
  if (!obj || typeof obj !== "object") return null
  const val = (obj as Record<string, unknown>)[field]
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null
}

function scrubHotelSnapshotName(rawName: string): string {
  const scrubbed = rawName
    .replace(getCanonicalVendorNameScrubRegex(), " ")
    .replace(/\s{2,}/g, " ")
    .trim()
  return scrubbed || rawName.trim()
}

function buildStayLegsFromSource(params: {
  readonly adapter: VendorAdapter
  readonly rawStays?: readonly AlRamlahVendorSyncStayLegV2[]
  readonly makkahHotel: AlRamlahVendorSyncHotelV2
  readonly makkahNights: number
  readonly madinahHotel: AlRamlahVendorSyncHotelV2 | null
  readonly madinahNights: number
  readonly warnings: string[]
}): MappedStayLegRow[] {
  const legs: MappedStayLegRow[] = []

  if (Array.isArray(params.rawStays) && params.rawStays.length > 0) {
    let nextOrder = 1
    for (const rawLeg of params.rawStays) {
      const nights = Math.round(rawLeg.nights)
      if (!Number.isFinite(nights) || nights <= 0) {
        params.warnings.push(
          `Skipped stay leg "${rawLeg.hotelName}" with non-positive nights=${String(rawLeg.nights)}.`
        )
        continue
      }
      const cleanName = rawLeg.hotelName.trim()
      if (!cleanName) continue
      const canonical = canonicalizeHotelName(rawLeg.city, cleanName)
      const dist = normalizePositiveDistanceMeters(rawLeg.distanceMeters)
      const rawIn = rawLeg.checkInDate?.trim() || null
      const rawOut = rawLeg.checkOutDate?.trim() || null
      const validDates = rawIn && rawOut && rawOut > rawIn
      legs.push({
        legOrder: nextOrder,
        city: rawLeg.city,
        hotelNameSnapshot: scrubHotelSnapshotName(cleanName),
        canonicalHotelKey: canonical.canonicalKey,
        vendorHotelRef: rawLeg.vendorHotelRef?.trim() || null,
        starsSnapshot: normalizeStars1To5(rawLeg.stars),
        distanceMetersSnapshot: dist,
        isShuttle: detectShuttleByHotelNameOrFlag(
          cleanName,
          rawLeg.isShuttle,
          dist
        ),
        propertyGuarantee: detectPropertyGuarantee(
          params.adapter,
          cleanName,
          rawLeg.orSimilar,
          rawLeg.city
        ),
        nights,
        checkInDate: validDates ? rawIn : null,
        checkOutDate: validDates ? rawOut : null,
      })
      nextOrder += 1
    }
    return legs
  }

  const pushSummaryLeg = (
    city: "makkah" | "madinah",
    hotel: AlRamlahVendorSyncHotelV2 | null,
    nights: number
  ) => {
    if (!hotel || !hotel.name.trim() || nights <= 0) return
    const cleanName = hotel.name.trim()
    const canonical = canonicalizeHotelName(city, cleanName)
    const dist = normalizePositiveDistanceMeters(hotel.distanceMeters)
    legs.push({
      legOrder: legs.length + 1,
      city,
      hotelNameSnapshot: scrubHotelSnapshotName(cleanName),
      canonicalHotelKey: canonical.canonicalKey,
      vendorHotelRef: hotel.vendorHotelRef?.trim() || null,
      starsSnapshot: normalizeStars1To5(hotel.stars),
      distanceMetersSnapshot: dist,
      isShuttle: detectShuttleByHotelNameOrFlag(cleanName, hotel.isShuttle, dist),
      propertyGuarantee: detectPropertyGuarantee(
        params.adapter,
        cleanName,
        hotel.orSimilar,
        city
      ),
      nights: Math.round(nights),
      checkInDate: null,
      checkOutDate: null,
    })
  }

  pushSummaryLeg("makkah", params.makkahHotel, params.makkahNights)
  pushSummaryLeg("madinah", params.madinahHotel, params.madinahNights)
  return legs
}

function minPositiveOrZeroOrNull(
  values: ReadonlyArray<number | null>
): number | null {
  const positives = values.filter(
    (v): v is number => typeof v === "number" && v >= MIN_VALID_PKR_PRICE
  )
  if (positives.length > 0) return Math.min(...positives)
  if (values.some((v) => v === 0)) return 0
  return null
}

// ==========================================
// 1. PURE PACKAGE -> V2 FLIGHT GROUP & OPTIONS MAPPER
// ==========================================

export function mapSyncPackageToV2FlightGroupAndOptions(
  pkg: AlRamlahVendorSyncPackageV2,
  options: MapSyncPackageOptions
): MapSyncPackageResult {
  const warnings: string[] = []
  const policy = getV2VendorPolicy(options.adapter)
  const isLandOnly = pkg.packageMode === "land_only" || pkg.isLandOnly === true
  const packageMode: UmrahPackageMode = isLandOnly ? "land_only" : "with_flight"

  const departureDate = isLandOnly
    ? null
    : pkg.outboundFlight?.departureDate?.trim() || null
  const returnDate = isLandOnly
    ? null
    : pkg.returnFlight?.departureDate?.trim() || null

  if (!isLandOnly && (!departureDate || !returnDate || returnDate <= departureDate)) {
    warnings.push(
      `Skipped flight group ${pkg.vendorExternalRef}: with_flight requires valid returnDate > departureDate (got dep=${String(departureDate)}, ret=${String(returnDate)}).`
    )
    return { flightGroup: null, options: [], warnings }
  }

  const airlineCode = isLandOnly
    ? null
    : normalizeAirlineCode(pkg.airlineIataCode ?? pkg.airlineName)
  const outboundFlightNo = isLandOnly
    ? null
    : normalizeCanonicalFlightCodeToken(
        pkg.outboundFlight?.flightNumber ?? "",
        airlineCode
      ) || null
  const returnFlightNo = isLandOnly
    ? null
    : normalizeCanonicalFlightCodeToken(
        pkg.returnFlight?.flightNumber ?? "",
        airlineCode
      ) || null

  const rawStops =
    typeof pkg.stops === "number"
      ? pkg.stops
      : typeof pkg.outboundFlight?.stops === "number"
        ? pkg.outboundFlight.stops
        : pkg.outboundFlight?.isDirect === false || pkg.isDirect === false
          ? 1
          : 0
  const stopsCount = isLandOnly
    ? 0
    : Math.max(0, Math.min(3, Math.round(rawStops)))
  const viaAirportCode = isLandOnly
    ? null
    : stopsCount > 0
      ? (pkg.viaAirportCode ?? pkg.outboundFlight?.viaAirportCode ?? null)
          ?.trim()
          .toUpperCase() || null
      : null

  const baggage = isLandOnly
    ? {
        baggageAllowance: null,
        outboundBaggageKg: null,
        returnBaggageKg: null,
        handCarryKg: null,
      }
    : normalizeBaggageAllowance(pkg.outboundFlight?.baggage, {
        outboundBaggageKg: pkg.outboundFlight?.baggageKg ?? null,
        returnBaggageKg: pkg.returnFlight?.baggageKg ?? null,
      })

  const vendorSeats = Math.max(0, Math.round(pkg.seatsAvailable))
  const existingBooked = Math.max(
    0,
    options.existingFlightGroup?.bookedSeats ?? 0
  )
  const existingHolds = Math.max(
    0,
    options.existingFlightGroup?.localUnconfirmedHolds ?? 0
  )
  const totalSeats = Math.max(existingBooked, vendorSeats)
  const sellableSeats = computeEffectiveSellableSeats({
    isDirectAdhoc: false,
    vendorAvailableSeats: vendorSeats,
    localUnconfirmedHolds: existingHolds,
  })

  const canonicalFlightKey = isLandOnly
    ? null
    : buildNormalizedCanonicalFlightKey({
        gatewayCode: pkg.gatewayCode,
        arrivalAirportCode: pkg.arrivalAirportCode,
        outboundDate: departureDate,
        returnDate,
        airlineIataCode: airlineCode,
        outboundFlightNumber: outboundFlightNo,
        returnFlightNumber: returnFlightNo,
        packageMode: "with_flight",
        stopsCount,
        viaAirportCode,
      }) || null

  const durationDays =
    typeof pkg.durationDays === "number" && pkg.durationDays >= 1
      ? Math.round(pkg.durationDays)
      : null

  const scheduleSnapshot: ScheduleSnapshot = {
    outboundFlightNo,
    departureDate,
    outboundDepTime: isLandOnly
      ? null
      : pkg.outboundFlight?.departureTime?.trim() || null,
    outboundArrTime: isLandOnly
      ? null
      : pkg.outboundFlight?.arrivalTime?.trim() || null,
    outboundArrivesNextDay: isLandOnly
      ? false
      : Boolean(pkg.outboundFlight?.arrivesNextDay),
    returnFlightNo,
    returnDate,
    returnDepTime: isLandOnly
      ? null
      : pkg.returnFlight?.departureTime?.trim() || null,
    returnArrTime: isLandOnly
      ? null
      : pkg.returnFlight?.arrivalTime?.trim() || null,
    returnArrivesNextDay: isLandOnly
      ? false
      : Boolean(pkg.returnFlight?.arrivesNextDay),
    viaAirportCode,
  }

  const flightGroup: MappedFlightGroupRow = {
    batchCode: buildMaskedBatchCode(options.supplierId, pkg.vendorExternalRef),
    supplierId: options.supplierId,
    vendorExternalRef: pkg.vendorExternalRef.trim(),
    upstreamSource: pkg.upstreamSource?.trim().toLowerCase() || null,
    canonicalFlightKey,
    packageMode,
    originIataCode: isLandOnly
      ? null
      : (pkg.gatewayCode || "LHE").trim().toUpperCase(),
    arrivalAirportCode: isLandOnly
      ? null
      : (pkg.arrivalAirportCode || "JED").trim().toUpperCase(),
    airlineCode,
    airlineNameSnapshot: isLandOnly
      ? null
      : (pkg.airlineName ?? "").trim() || null,
    departureDate,
    returnDate,
    durationDays,
    outboundFlightNo,
    outboundDepTime: scheduleSnapshot.outboundDepTime ?? null,
    outboundArrTime: scheduleSnapshot.outboundArrTime ?? null,
    outboundArrivesNextDay: Boolean(scheduleSnapshot.outboundArrivesNextDay),
    returnFlightNo,
    returnDepTime: scheduleSnapshot.returnDepTime ?? null,
    returnArrTime: scheduleSnapshot.returnArrTime ?? null,
    returnArrivesNextDay: Boolean(scheduleSnapshot.returnArrivesNextDay),
    isDirect: stopsCount === 0,
    stopsCount,
    viaAirportCode,
    outboundBaggageKg: baggage.outboundBaggageKg,
    returnBaggageKg: baggage.returnBaggageKg,
    handCarryKg: baggage.handCarryKg,
    baggageLabel: baggage.baggageAllowance,
    inFlightMealIncluded: isLandOnly
      ? null
      : (pkg.inFlightMealIncluded ?? pkg.outboundFlight?.mealIncluded ?? null),
    totalSeats,
    bookedSeats: existingBooked,
    vendorAvailableSeats: vendorSeats,
    localUnconfirmedHolds: existingHolds,
    vendorReportedSeats: vendorSeats,
    seatsPlus: Boolean(pkg.seatsPlus),
    status: deriveFlightStatus(sellableSeats),
    scheduleSnapshot,
  }

  // `D-20` fail-closed inclusions: true ONLY when explicitly `pkg.includesZiyarat === true`
  const includesZiyarat = pkg.includesZiyarat === true
  const giftedInclusions =
    includesZiyarat && Array.isArray(pkg.giftedInclusions)
      ? pkg.giftedInclusions.filter((g) => g.trim().length > 0)
      : []

  const comTypeFlag =
    options.comTypeFlag !== undefined
      ? options.comTypeFlag
      : readOptionalNumberField(pkg, "comTypeFlag")
  const pkgAppliedCommissionPkr =
    typeof pkg.commissionAppliedPkr === "number" &&
    Number.isFinite(pkg.commissionAppliedPkr) &&
    pkg.commissionAppliedPkr > 0
      ? Math.round(pkg.commissionAppliedPkr)
      : null
  const payloadAppliedCommissionPkr =
    typeof options.payloadCommissionAppliedPkr === "number" &&
    Number.isFinite(options.payloadCommissionAppliedPkr) &&
    options.payloadCommissionAppliedPkr > 0
      ? Math.round(options.payloadCommissionAppliedPkr)
      : null
  const effectiveAppliedCommissionPkr =
    pkgAppliedCommissionPkr ?? payloadAppliedCommissionPkr
  const commissionAlreadyDeducted =
    options.commissionAlreadyDeducted ?? effectiveAppliedCommissionPkr !== null

  const effectiveCommissionOverride = commissionAlreadyDeducted
    ? 0
    : (options.supplierMarkup?.commissionDeductionPkr ?? null)

  const rawOptions =
    Array.isArray(pkg.hotelOptions) && pkg.hotelOptions.length > 0
      ? pkg.hotelOptions.map((opt) => ({
          optionExternalRef: `${pkg.vendorExternalRef}::${opt.optionRef}`.slice(
            0,
            160
          ),
          rawOptionRef: opt.optionRef,
          title: opt.title,
          makkahNights: opt.makkahNights,
          madinahNights: opt.madinahNights,
          makkahHotel: opt.makkahHotel,
          madinahHotel: opt.madinahHotel,
          stays: opt.stays,
          hotelMealPlan: opt.hotelMealPlan ?? pkg.hotelMealPlan,
          roomOccupancyRules: opt.roomOccupancyRules ?? pkg.roomOccupancyRules,
          trueNetPkr: opt.trueNetPkr,
        }))
      : [
          {
            optionExternalRef: pkg.vendorExternalRef.trim(),
            rawOptionRef: null,
            title: pkg.title,
            makkahNights: pkg.makkahNights,
            madinahNights: pkg.madinahNights,
            makkahHotel: pkg.makkahHotel,
            madinahHotel: pkg.madinahHotel,
            stays: pkg.stays,
            hotelMealPlan: pkg.hotelMealPlan,
            roomOccupancyRules: pkg.roomOccupancyRules,
            trueNetPkr: pkg.trueNetPkr,
          },
        ]

  const mappedOptions: MappedPackageOptionRow[] = []
  const scrubRe = getCanonicalVendorNameScrubRegex()

  for (let i = 0; i < rawOptions.length; i += 1) {
    const src = rawOptions[i]!
    const existingOpt = options.existingOptionsByRef?.get(src.optionExternalRef)

    const stayLegs = buildStayLegsFromSource({
      adapter: options.adapter,
      rawStays: src.stays,
      makkahHotel: src.makkahHotel,
      makkahNights: src.makkahNights,
      madinahHotel: src.madinahHotel,
      madinahNights: src.madinahNights,
      warnings,
    })

    const rawSharing = coerceP10Price(
      src.trueNetPkr.sharing,
      `${src.optionExternalRef}.sharing`,
      warnings
    )
    const rawQuint = coerceP10Price(
      src.trueNetPkr.quint,
      `${src.optionExternalRef}.quint`,
      warnings
    )
    const rawQuad = coerceP10Price(
      src.trueNetPkr.quad,
      `${src.optionExternalRef}.quad`,
      warnings
    )
    const rawTriple = coerceP10Price(
      src.trueNetPkr.triple,
      `${src.optionExternalRef}.triple`,
      warnings
    )
    const rawDouble = coerceP10Price(
      src.trueNetPkr.double,
      `${src.optionExternalRef}.double`,
      warnings
    )
    const rawCwb = coerceP10Price(
      src.trueNetPkr.childWithoutBed,
      `${src.optionExternalRef}.cwb`,
      warnings
    )
    const rawInfant = coerceP10Price(
      src.trueNetPkr.infant,
      `${src.optionExternalRef}.infant`,
      warnings
    )

    const pricing = computePackageOptionPricing({
      adapter: options.adapter,
      comTypeFlag,
      commissionDeductionOverridePkr: effectiveCommissionOverride,
      rawSharingPkr: rawSharing,
      rawQuintPkr: rawQuint,
      rawQuadPkr: rawQuad,
      rawTriplePkr: rawTriple,
      rawDoublePkr: rawDouble,
      rawCwbPkr: rawCwb,
      rawInfantPkr: rawInfant,
      markupMode:
        options.supplierMarkup?.umrahMarkupMode ?? policy.defaultUmrahMarkupMode,
      markupValue:
        options.supplierMarkup?.umrahMarkupValue ??
        policy.defaultUmrahMarkupValue,
      customMarkupMode: existingOpt?.customMarkupMode ?? null,
      customMarkupValue: existingOpt?.customMarkupValue ?? null,
      cwbMarkupValue:
        options.supplierMarkup?.cwbMarkupValue ??
        (options.supplierMarkup?.umrahMarkupMode === "fixed_pkr"
          ? options.supplierMarkup.umrahMarkupValue
          : null),
      infantMarkupValue: options.supplierMarkup?.infantMarkupValue ?? null,
      lockRetailPrices: existingOpt?.lockRetailPrices ?? false,
      existingRetail: existingOpt
        ? {
            sharingPkr: existingOpt.sharingPkr,
            quintPkr: existingOpt.quintPkr,
            quadPkr: existingOpt.quadPkr,
            triplePkr: existingOpt.triplePkr,
            doublePkr: existingOpt.doublePkr,
            cwbPkr: existingOpt.cwbPkr,
            infantPkr: existingOpt.infantPkr,
          }
        : null,
      promoDiscountPkr: existingOpt?.promoDiscountPkr ?? null,
      promoEndsAt: existingOpt?.promoEndsAt ?? null,
      nowMs: options.nowMs,
    })

    const netSharingPkr = coerceP10Price(
      pricing.netSharingPkr,
      `${src.optionExternalRef}.netSharing`,
      warnings
    )
    const netQuintPkr = coerceP10Price(
      pricing.netQuintPkr,
      `${src.optionExternalRef}.netQuint`,
      warnings
    )
    const netQuadPkr = coerceP10Price(
      pricing.netQuadPkr,
      `${src.optionExternalRef}.netQuad`,
      warnings
    )
    const netTriplePkr = coerceP10Price(
      pricing.netTriplePkr,
      `${src.optionExternalRef}.netTriple`,
      warnings
    )
    const netDoublePkr = coerceP10Price(
      pricing.netDoublePkr,
      `${src.optionExternalRef}.netDouble`,
      warnings
    )
    const netCwbPkr = coerceP10Price(
      pricing.netCwbPkr,
      `${src.optionExternalRef}.netCwb`,
      warnings
    )
    const netInfantPkr = coerceP10Price(
      pricing.netInfantPkr,
      `${src.optionExternalRef}.netInfant`,
      warnings
    )

    const sharingPkr = coerceP10Price(
      pricing.sharingPkr,
      `${src.optionExternalRef}.retailSharing`,
      warnings
    )
    const quintPkr = coerceP10Price(
      pricing.quintPkr,
      `${src.optionExternalRef}.retailQuint`,
      warnings
    )
    const quadPkr = coerceP10Price(
      pricing.quadPkr,
      `${src.optionExternalRef}.retailQuad`,
      warnings
    )
    const triplePkr = coerceP10Price(
      pricing.triplePkr,
      `${src.optionExternalRef}.retailTriple`,
      warnings
    )
    const doublePkr = coerceP10Price(
      pricing.doublePkr,
      `${src.optionExternalRef}.retailDouble`,
      warnings
    )
    const cwbPkr = coerceP10Price(
      pricing.cwbPkr,
      `${src.optionExternalRef}.retailCwb`,
      warnings
    )
    const infantPkr = coerceP10Price(
      pricing.infantPkr,
      `${src.optionExternalRef}.retailInfant`,
      warnings
    )
    const leadPricePkr = minPositiveOrZeroOrNull([
      sharingPkr,
      quintPkr,
      quadPkr,
      triplePkr,
      doublePkr,
    ])

    const cleanTitle = normalizePublicCityCasing(
      src.title.replace(scrubRe, " ").replace(/\s{2,}/g, " ").trim() ||
        src.title.trim()
    )

    const totalMakkahNights = Math.max(0, Math.round(src.makkahNights))
    const totalMadinahNights = Math.max(0, Math.round(src.madinahNights))
    const recordedCommission = commissionAlreadyDeducted
      ? (effectiveAppliedCommissionPkr ?? 0)
      : pricing.commissionDeductionPkr

    mappedOptions.push({
      slug: buildOptionSlug(
        cleanTitle,
        options.supplierId,
        src.optionExternalRef
      ),
      optionCode: buildOptionCode(options.supplierId, src.optionExternalRef),
      title: cleanTitle,
      tier: deriveOptionTier(stayLegs.map((l) => l.starsSnapshot)),
      supplierId: options.supplierId,
      vendorExternalRef: src.optionExternalRef,
      rawOptionRef: src.rawOptionRef,
      upstreamSource: pkg.upstreamSource?.trim().toLowerCase() || null,
      priceBasis: policy.defaultPriceBasis,
      comTypeFlag:
        typeof comTypeFlag === "number" && Number.isFinite(comTypeFlag)
          ? Math.round(comTypeFlag)
          : null,
      commissionDeductionPkr: recordedCommission,
      totalMakkahNights,
      totalMadinahNights,
      hotelMealPlan: normalizeMealPlan(src.hotelMealPlan),
      includesVisa: pkg.includesVisa,
      includesTransport: pkg.includesTransport,
      includesZiyarat,
      giftedInclusions,
      roomOccupancyRulesJson: src.roomOccupancyRules ?? {
        ...DEFAULT_ROOM_OCCUPANCY_RULES,
      },
      isLeadOption: i === 0,
      isFeatured: existingOpt?.isFeatured ?? false,
      isPublished: existingOpt?.isPublished ?? options.autoPublishPackages,
      seoIndexable: existingOpt?.seoIndexable ?? false,
      netSharingPkr,
      netQuintPkr,
      netQuadPkr,
      netTriplePkr,
      netDoublePkr,
      netCwbPkr,
      netInfantPkr,
      sharingPkr,
      quintPkr,
      quadPkr,
      triplePkr,
      doublePkr,
      cwbPkr,
      infantPkr,
      leadPricePkr,
      lockRetailPrices: existingOpt?.lockRetailPrices ?? false,
      lockCuratedHotels: existingOpt?.lockCuratedHotels ?? false,
      stayLegs,
    })
  }

  return { flightGroup, options: mappedOptions, warnings }
}

// ==========================================
// 2. PURE CALCULATOR CATALOG -> `D-10` RATE CARDS MAPPER
// ==========================================

function deriveVisaDurationBand(title: string): VisaDurationBand {
  const lower = title.toLowerCase()
  if (/\bmasar\b/.test(lower)) {
    if (/\b28\b/.test(lower)) return "masar_28d"
    if (/\b21\b/.test(lower)) return "masar_21d"
    if (/\b15\b/.test(lower)) return "masar_15d"
    if (/\b10\b/.test(lower)) return "masar_10d"
  }
  if (/\b90\b|\blong[\s-]*term\b|\b3\s*month/.test(lower)) {
    return "long_term_90d"
  }
  return "short_term_30d"
}

function deriveTransportServiceKind(routeLabel: string): TransportServiceKind {
  const lower = routeLabel.toLowerCase()
  if (/\bvia\s+badar\b/.test(lower)) return "via_detour"
  if (/\b(?:ziy?arat|jurana|taif\s+visit|badar)\b/.test(lower)) {
    return "ziyarat_tour"
  }
  if (/\bround[\s-]*trip\b|\bcircuit\b/.test(lower)) {
    return "roundtrip_circuit"
  }
  return "point_to_point"
}

function resolveDateScope(
  validFromRaw: string | null | undefined,
  validUntilRaw: string | null | undefined
): {
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
} {
  const from = validFromRaw?.trim() || null
  const until = validUntilRaw?.trim() || null
  if (from && until && until >= from) {
    return { dateScope: "dated_slab", validFrom: from, validUntil: until }
  }
  return { dateScope: "unbounded_base", validFrom: null, validUntil: null }
}

const HOTEL_ROOM_SPECS: ReadonlyArray<{
  readonly field:
    | "sharing"
    | "quint"
    | "quad"
    | "triple"
    | "double"
    | "room"
    | "hexa"
  readonly roomKind: HotelRoomKind
  readonly minOccupancy: number
  readonly maxOccupancy: number
  readonly pricingBasis: HotelPricingBasis
}> = [
  {
    field: "sharing",
    roomKind: "sharing_bed",
    minOccupancy: 1,
    maxOccupancy: 1,
    pricingBasis: "per_bed_night",
  },
  {
    field: "quint",
    roomKind: "private_room",
    minOccupancy: 5,
    maxOccupancy: 5,
    pricingBasis: "per_room_night",
  },
  {
    field: "quad",
    roomKind: "private_room",
    minOccupancy: 4,
    maxOccupancy: 4,
    pricingBasis: "per_room_night",
  },
  {
    field: "triple",
    roomKind: "private_room",
    minOccupancy: 3,
    maxOccupancy: 3,
    pricingBasis: "per_room_night",
  },
  {
    field: "double",
    roomKind: "private_room",
    minOccupancy: 2,
    maxOccupancy: 2,
    pricingBasis: "per_room_night",
  },
  {
    field: "room",
    roomKind: "private_room",
    minOccupancy: 1,
    maxOccupancy: 4,
    pricingBasis: "per_room_night",
  },
  {
    field: "hexa",
    roomKind: "private_room",
    minOccupancy: 6,
    maxOccupancy: 6,
    pricingBasis: "per_room_night",
  },
]

export function mapSyncCalculatorCatalogToV2RateCards(
  catalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined,
  options: MapCalculatorCatalogOptions
): MapCalculatorCatalogResult {
  const warnings: string[] = []
  const hotelRateCardsOut: MappedHotelRateCardRow[] = []
  const visaRateCardsOut: MappedVisaRateCardRow[] = []
  const transportRateCardsOut: MappedTransportRateCardRow[] = []
  let visaQuarantinedCount = 0

  if (!catalog) {
    return {
      hotelRateCards: hotelRateCardsOut,
      visaRateCards: visaRateCardsOut,
      transportRateCards: transportRateCardsOut,
      visaQuarantinedCount,
      warnings,
    }
  }

  for (const h of catalog.hotels ?? []) {
    const cleanName = h.name.trim()
    if (!cleanName) continue
    const canonical = canonicalizeHotelName(h.city, cleanName)
    const matchedHotelId =
      options.matchedHotelIds?.get(`${h.city}:${canonical.canonicalKey}`) ??
      null
    const detectedGuarantee = detectPropertyGuarantee(
      options.adapter,
      cleanName,
      h.orSimilar,
      h.city
    )
    // `RT-01`: exact requires non-null hotelId; otherwise or_similar_pool with non-empty poolLabel
    const propertyGuarantee: PropertyGuarantee =
      matchedHotelId && detectedGuarantee === "exact"
        ? "exact"
        : "or_similar_pool"
    const hotelId = matchedHotelId
    const poolLabel =
      propertyGuarantee === "or_similar_pool"
        ? canonical.displayName || cleanName
        : null

    const rawTaxMode = readOptionalStringField(h, "taxMode")
    const taxMode: HotelTaxMode =
      rawTaxMode === "exclusive_ksa_vat_muni"
        ? "exclusive_ksa_vat_muni"
        : "inclusive"
    const rawTaxMultiplier = readOptionalNumberField(h, "taxMultiplier")
    const taxMultiplier =
      rawTaxMultiplier !== null && rawTaxMultiplier > 0
        ? rawTaxMultiplier
        : taxMode === "exclusive_ksa_vat_muni"
          ? 1.2075
          : 1

    const dateBounds = resolveDateScope(h.validFrom, h.validUntil)
    const mealPlan = normalizeMealPlan(h.mealPlan)
    const zoneDistanceMaxMeters = normalizePositiveDistanceMeters(
      h.distanceMeters
    )
    const roe =
      typeof h.roePkrPerSar === "number" && h.roePkrPerSar > 0
        ? h.roePkrPerSar
        : null

    if (h.nightlyRatesSar) {
      for (const spec of HOTEL_ROOM_SPECS) {
        const amount = h.nightlyRatesSar[spec.field]
        if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
          continue
        }
        hotelRateCardsOut.push({
          supplierId: options.supplierId,
          hotelId,
          city: h.city,
          poolLabel,
          zoneDistanceMaxMeters,
          vendorRateRef: h.vendorHotelRef.trim(),
          vendorRoomLabel: spec.field,
          roomKind: spec.roomKind,
          minOccupancy: spec.minOccupancy,
          maxOccupancy: spec.maxOccupancy,
          pricingBasis: spec.pricingBasis,
          mealPlan,
          propertyGuarantee,
          currency: "SAR",
          vendorPayableAmount: Number(amount.toFixed(2)),
          taxMode,
          taxMultiplier,
          vendorRoePkrPerSar: roe,
          dateScope: dateBounds.dateScope,
          validFrom: dateBounds.validFrom,
          validUntil: dateBounds.validUntil,
          weekdayMask: 127,
          isPeakOverride: false,
          hygieneStatus: "active",
          quarantineReason: null,
        })
      }
    }

    if (
      typeof h.sharingNetNightlyPkr === "number" &&
      Number.isFinite(h.sharingNetNightlyPkr) &&
      h.sharingNetNightlyPkr > 0
    ) {
      hotelRateCardsOut.push({
        supplierId: options.supplierId,
        hotelId,
        city: h.city,
        poolLabel,
        zoneDistanceMaxMeters,
        vendorRateRef: h.vendorHotelRef.trim(),
        vendorRoomLabel: "sharing_pkr",
        roomKind: "sharing_bed",
        minOccupancy: 1,
        maxOccupancy: 1,
        pricingBasis: "per_bed_night",
        mealPlan,
        propertyGuarantee,
        currency: "PKR",
        vendorPayableAmount: Number(h.sharingNetNightlyPkr.toFixed(2)),
        taxMode,
        taxMultiplier,
        vendorRoePkrPerSar: roe,
        dateScope: dateBounds.dateScope,
        validFrom: dateBounds.validFrom,
        validUntil: dateBounds.validUntil,
        weekdayMask: 127,
        isPeakOverride: false,
        hygieneStatus: "active",
        quarantineReason: null,
      })
    }

    if (
      typeof h.privateRoomNetNightlyPkr === "number" &&
      Number.isFinite(h.privateRoomNetNightlyPkr) &&
      h.privateRoomNetNightlyPkr > 0
    ) {
      hotelRateCardsOut.push({
        supplierId: options.supplierId,
        hotelId,
        city: h.city,
        poolLabel,
        zoneDistanceMaxMeters,
        vendorRateRef: h.vendorHotelRef.trim(),
        vendorRoomLabel: "private_room_pkr",
        roomKind: "private_room",
        minOccupancy: 1,
        maxOccupancy: 4,
        pricingBasis: "per_room_night",
        mealPlan,
        propertyGuarantee,
        currency: "PKR",
        vendorPayableAmount: Number(h.privateRoomNetNightlyPkr.toFixed(2)),
        taxMode,
        taxMultiplier,
        vendorRoePkrPerSar: roe,
        dateScope: dateBounds.dateScope,
        validFrom: dateBounds.validFrom,
        validUntil: dateBounds.validUntil,
        weekdayMask: 127,
        isPeakOverride: false,
        hygieneStatus: "active",
        quarantineReason: null,
      })
    }
  }

  for (const v of catalog.visas ?? []) {
    const useSar =
      v.currency === "SAR" &&
      typeof v.adultNetSar === "number" &&
      Number.isFinite(v.adultNetSar) &&
      v.adultNetSar > 0
    const currency: RateCurrency = useSar ? "SAR" : "PKR"
    const adultPayable = useSar
      ? Number(v.adultNetSar!.toFixed(2))
      : Number(Math.max(0, v.adultNetPkr).toFixed(2))
    const rawChild = useSar ? v.childNetSar : v.childNetPkr
    const childPayable =
      typeof rawChild === "number" && Number.isFinite(rawChild) && rawChild >= 0
        ? Number(rawChild.toFixed(2))
        : null
    const rawInfant = useSar ? v.infantNetSar : v.infantNetPkr
    const infantPayable =
      typeof rawInfant === "number" &&
      Number.isFinite(rawInfant) &&
      rawInfant >= 0
        ? Number(rawInfant.toFixed(2))
        : null

    const maxCap = currency === "SAR" ? MAX_VALID_VISA_SAR : MAX_VALID_VISA_PKR
    const exceedsCap =
      adultPayable > maxCap ||
      (childPayable !== null && childPayable > maxCap) ||
      (infantPayable !== null && infantPayable > maxCap)

    let hygieneStatus: HygieneStatus = "active"
    let quarantineReason: string | null = null
    if (exceedsCap) {
      hygieneStatus = "quarantined"
      quarantineReason = `Visa rate exceeds typo cap (${currency} max ${maxCap}); auto-quarantined.`
      visaQuarantinedCount += 1
      warnings.push(
        `Visa ${v.vendorVisaRef} quarantined: payable exceeds ${maxCap} ${currency} typo cap.`
      )
    }

    const dateBounds = resolveDateScope(v.validFrom, v.validUntil)
    visaRateCardsOut.push({
      supplierId: options.supplierId,
      vendorRateRef: v.vendorVisaRef.trim(),
      visaBundleType: v.includesTransport ? "visa_with_transport" : "visa_only",
      durationBand: deriveVisaDurationBand(v.title),
      currency,
      adultPayable,
      childPayable,
      infantPayable,
      vendorRoePkrPerSar:
        typeof v.roePkrPerSar === "number" && v.roePkrPerSar > 0
          ? v.roePkrPerSar
          : null,
      retailStandalonePkr: null,
      dateScope: dateBounds.dateScope,
      validFrom: dateBounds.validFrom,
      validUntil: dateBounds.validUntil,
      isPeakOverride: false,
      hygieneStatus,
      quarantineReason,
    })
  }

  for (const t of catalog.transports ?? []) {
    const normVehicle = normalizeVehicleOrRouteKey(t.vehicle)
    const vehicleId = options.vehicleIdByNormalizedLabel?.get(normVehicle)
    if (!vehicleId) {
      warnings.push(
        `Skipped transport rate ${t.vendorTransportRef}: unmatched vehicle "${t.vehicle}".`
      )
      continue
    }

    const useSar =
      t.currency === "SAR" &&
      typeof t.netSar === "number" &&
      Number.isFinite(t.netSar) &&
      t.netSar > 0
    const currency: RateCurrency = useSar ? "SAR" : "PKR"
    const amount = useSar ? t.netSar! : t.netPkr
    if (!Number.isFinite(amount) || amount <= 0) {
      warnings.push(
        `Skipped transport rate ${t.vendorTransportRef}: non-positive payable amount.`
      )
      continue
    }

    const normRoute = normalizeVehicleOrRouteKey(t.route)
    const sectorId =
      options.sectorIdByNormalizedRoute?.get(normRoute) ?? null
    const dateBounds = resolveDateScope(t.validFrom, t.validUntil)

    transportRateCardsOut.push({
      supplierId: options.supplierId,
      vendorRateRef: t.vendorTransportRef.trim(),
      sectorId,
      serviceKind: deriveTransportServiceKind(t.route),
      routeCode: null,
      routeLabel: t.route.trim(),
      originCity: null,
      destinationCity: null,
      isDirected: true,
      vehicleId,
      bookingMode: "private_vehicle",
      currency,
      vendorPayableAmount: Number(amount.toFixed(2)),
      vendorRoePkrPerSar:
        typeof t.roePkrPerSar === "number" && t.roePkrPerSar > 0
          ? t.roePkrPerSar
          : null,
      dateScope: dateBounds.dateScope,
      validFrom: dateBounds.validFrom,
      validUntil: dateBounds.validUntil,
      isPeakOverride: false,
      hygieneStatus: "active",
      quarantineReason: null,
    })
  }

  return {
    hotelRateCards: hotelRateCardsOut,
    visaRateCards: visaRateCardsOut,
    transportRateCards: transportRateCardsOut,
    visaQuarantinedCount,
    warnings,
  }
}

// ==========================================
// 3. TRANSACTIONAL V2 DUAL-WRITE BRIDGE
// ==========================================

export async function mirrorVendorSyncPayloadToV2Tx(
  tx: TransactionClient,
  params: MirrorVendorSyncToV2Params
): Promise<V2SyncBridgeSummary> {
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const warnings: string[] = []
  let flightGroupsUpserted = 0
  let packageOptionsUpserted = 0
  let stayLegsUpserted = 0
  let hotelRateCardsUpserted = 0
  let visaRateCardsUpserted = 0
  let visaRateCardsQuarantined = 0
  let transportRateCardsUpserted = 0
  let scheduleAlertsCreated = 0
  const flightGroupIdByRef: Record<string, string> = {}
  const packageOptionIdByRef: Record<string, string> = {}

  const effectiveAdapter: VendorAdapter =
    resolveVendorAdapter(params.adapter) ??
    resolveVendorAdapter(params.payload.vendor) ??
    params.adapter

  const [supplierRow] = await tx
    .select({
      umrahMarkupMode: suppliers.umrahMarkupMode,
      umrahMarkupValue: suppliers.umrahMarkupValue,
      infantMarkupValue: suppliers.infantMarkupValue,
      cwbMarkupValue: suppliers.cwbMarkupValue,
      commissionDeductionPkr: suppliers.commissionDeductionPkr,
    })
    .from(suppliers)
    .where(eq(suppliers.id, params.supplierId))
    .limit(1)

  const supplierMarkup: SupplierMarkupDefaults | undefined = supplierRow
    ? {
        umrahMarkupMode: supplierRow.umrahMarkupMode,
        umrahMarkupValue: supplierRow.umrahMarkupValue,
        infantMarkupValue: supplierRow.infantMarkupValue,
        cwbMarkupValue: supplierRow.cwbMarkupValue,
        commissionDeductionPkr: supplierRow.commissionDeductionPkr,
      }
    : undefined

  // Touch rate-limit telemetry non-destructively
  await tx
    .insert(vendorRateLimitState)
    .values({
      supplierId: params.supplierId,
      lastCallAt: now,
    })
    .onConflictDoUpdate({
      target: vendorRateLimitState.supplierId,
      set: {
        lastCallAt: now,
        updatedAt: now,
      },
    })

  const hasPackages = params.payload.packages.length > 0
  const hasHotelsCatalog = (params.payload.calculatorCatalog?.hotels?.length ?? 0) > 0
  const hasTransportsCatalog =
    (params.payload.calculatorCatalog?.transports?.length ?? 0) > 0

  const cityIdByCode = new Map<string, string>()
  const airlineIdByCode = new Map<string, string>()
  const hotelIdByCityKey = new Map<string, string>()
  const vehicleIdByNormalizedLabel = new Map<string, string>()
  const sectorIdByNormalizedRoute = new Map<string, string>()

  if (hasPackages) {
    const cityRows = await tx
      .select({
        id: departureCities.id,
        airportCode: departureCities.airportCode,
      })
      .from(departureCities)
    for (const c of cityRows) {
      cityIdByCode.set(c.airportCode.trim().toUpperCase(), c.id)
    }

    const airlineRows = await tx
      .select({ id: airlines.id, iataCode: airlines.iataCode })
      .from(airlines)
    for (const a of airlineRows) {
      airlineIdByCode.set(a.iataCode.trim().toUpperCase(), a.id)
    }
  }

  if (hasPackages || hasHotelsCatalog) {
    const hotelRows = await tx
      .select({
        id: hotels.id,
        city: hotels.city,
        canonicalKey: hotels.canonicalKey,
      })
      .from(hotels)
    for (const h of hotelRows) {
      hotelIdByCityKey.set(`${h.city}:${h.canonicalKey}`, h.id)
    }
  }

  if (hasTransportsCatalog) {
    const vehicleRows = await tx
      .select({ id: vehicles.id, name: vehicles.name })
      .from(vehicles)
    for (const v of vehicleRows) {
      vehicleIdByNormalizedLabel.set(normalizeVehicleOrRouteKey(v.name), v.id)
    }
    const aliasRows = await tx
      .select({
        vehicleId: vehicleAliases.vehicleId,
        supplierId: vehicleAliases.supplierId,
        normalizedLabel: vehicleAliases.normalizedLabel,
      })
      .from(vehicleAliases)
    // Global aliases first, then supplier-specific overrides win
    for (const a of aliasRows) {
      if (a.supplierId === null) {
        vehicleIdByNormalizedLabel.set(
          normalizeVehicleOrRouteKey(a.normalizedLabel),
          a.vehicleId
        )
      }
    }
    for (const a of aliasRows) {
      if (a.supplierId === params.supplierId) {
        vehicleIdByNormalizedLabel.set(
          normalizeVehicleOrRouteKey(a.normalizedLabel),
          a.vehicleId
        )
      }
    }
    const sectorRows = await tx
      .select({
        id: transportSectors.id,
        code: transportSectors.code,
        label: transportSectors.label,
      })
      .from(transportSectors)
    for (const s of sectorRows) {
      sectorIdByNormalizedRoute.set(normalizeVehicleOrRouteKey(s.code), s.id)
      sectorIdByNormalizedRoute.set(normalizeVehicleOrRouteKey(s.label), s.id)
    }
  }

  const OPTION_UPSERT_BATCH_SIZE = 100
  const STAY_LEG_UPSERT_BATCH_SIZE = 200
  const RATE_CARD_INSERT_BATCH_SIZE = 100

  // ---- Pre-load all existing flight groups & options for this chunk in 2 batched SELECTs
  const chunkPkgRefs = Array.from(
    new Set(
      params.payload.packages
        .map((pkg) => pkg.vendorExternalRef.trim())
        .filter((ref) => ref.length > 0)
    )
  )

  type ExistingFgRow = {
    id: string
    batchCode: string
    vendorExternalRef?: string
    bookedSeats: number
    localUnconfirmedHolds: number
    departureDate: string | null
    returnDate: string | null
    outboundFlightNo: string | null
    outboundDepTime: string | null
    outboundArrTime: string | null
    outboundArrivesNextDay: boolean
    returnFlightNo: string | null
    returnDepTime: string | null
    returnArrTime: string | null
    returnArrivesNextDay: boolean
    viaAirportCode: string | null
  }

  const existingFgByRef = new Map<string, ExistingFgRow>()
  if (chunkPkgRefs.length > 0) {
    const refSet = new Set(chunkPkgRefs)
    const batchCodeToRef = new Map<string, string>()
    for (const ref of chunkPkgRefs) {
      batchCodeToRef.set(buildMaskedBatchCode(params.supplierId, ref), ref)
    }

    for (let i = 0; i < chunkPkgRefs.length; i += 200) {
      const refBatch = chunkPkgRefs.slice(i, i + 200)
      const batchCodeBatch = refBatch.map((ref) =>
        buildMaskedBatchCode(params.supplierId, ref)
      )
      const fgRows = (await tx
        .select({
          id: umrahFlightGroups.id,
          batchCode: umrahFlightGroups.batchCode,
          vendorExternalRef: umrahFlightGroups.vendorExternalRef,
          bookedSeats: umrahFlightGroups.bookedSeats,
          localUnconfirmedHolds: umrahFlightGroups.localUnconfirmedHolds,
          departureDate: umrahFlightGroups.departureDate,
          returnDate: umrahFlightGroups.returnDate,
          outboundFlightNo: umrahFlightGroups.outboundFlightNo,
          outboundDepTime: umrahFlightGroups.outboundDepTime,
          outboundArrTime: umrahFlightGroups.outboundArrTime,
          outboundArrivesNextDay: umrahFlightGroups.outboundArrivesNextDay,
          returnFlightNo: umrahFlightGroups.returnFlightNo,
          returnDepTime: umrahFlightGroups.returnDepTime,
          returnArrTime: umrahFlightGroups.returnArrTime,
          returnArrivesNextDay: umrahFlightGroups.returnArrivesNextDay,
          viaAirportCode: umrahFlightGroups.viaAirportCode,
        })
        .from(umrahFlightGroups)
        .where(
          and(
            eq(umrahFlightGroups.supplierId, params.supplierId),
            or(
              inArray(umrahFlightGroups.vendorExternalRef, refBatch),
              inArray(umrahFlightGroups.batchCode, batchCodeBatch)
            )
          )
        )) as ExistingFgRow[]

      // First pass: exact vendorExternalRef matches take precedence
      for (const row of fgRows) {
        const rawRef =
          typeof row.vendorExternalRef === "string"
            ? row.vendorExternalRef.trim()
            : ""
        if (rawRef && refSet.has(rawRef)) {
          existingFgByRef.set(rawRef, row)
        }
      }
      // Second pass: adopt legacy V1-migrated rows matched by canonical batchCode
      for (const row of fgRows) {
        const mappedRef =
          (typeof row.batchCode === "string"
            ? batchCodeToRef.get(row.batchCode.trim())
            : undefined) ??
          (fgRows.length === 1 && refBatch.length === 1
            ? refBatch[0]!
            : undefined)
        if (mappedRef && !existingFgByRef.has(mappedRef)) {
          existingFgByRef.set(mappedRef, row)
        }
      }
    }
  }

  const existingOptionsByFgId = new Map<
    string,
    Map<string, ExistingPackageOptionRef>
  >()
  const existingFgIds = Array.from(
    new Set(Array.from(existingFgByRef.values()).map((fg) => fg.id))
  )
  if (existingFgIds.length > 0) {
    for (let i = 0; i < existingFgIds.length; i += 200) {
      const idBatch = existingFgIds.slice(i, i + 200)
      const optRows = await tx
        .select({
          id: umrahPackageOptions.id,
          flightGroupId: umrahPackageOptions.flightGroupId,
          slug: umrahPackageOptions.slug,
          optionCode: umrahPackageOptions.optionCode,
          vendorExternalRef: umrahPackageOptions.vendorExternalRef,
          title: umrahPackageOptions.title,
          tier: umrahPackageOptions.tier,
          giftedInclusions: umrahPackageOptions.giftedInclusions,
          isPublished: umrahPackageOptions.isPublished,
          lockRetailPrices: umrahPackageOptions.lockRetailPrices,
          lockCuratedHotels: umrahPackageOptions.lockCuratedHotels,
          isFeatured: umrahPackageOptions.isFeatured,
          seoIndexable: umrahPackageOptions.seoIndexable,
          customMarkupMode: umrahPackageOptions.customMarkupMode,
          customMarkupValue: umrahPackageOptions.customMarkupValue,
          promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
          promoEndsAt: umrahPackageOptions.promoEndsAt,
          sharingPkr: umrahPackageOptions.sharingPkr,
          quintPkr: umrahPackageOptions.quintPkr,
          quadPkr: umrahPackageOptions.quadPkr,
          triplePkr: umrahPackageOptions.triplePkr,
          doublePkr: umrahPackageOptions.doublePkr,
          cwbPkr: umrahPackageOptions.cwbPkr,
          infantPkr: umrahPackageOptions.infantPkr,
        })
        .from(umrahPackageOptions)
        .where(inArray(umrahPackageOptions.flightGroupId, idBatch))

      for (const row of optRows) {
        let fgOptMap = existingOptionsByFgId.get(row.flightGroupId)
        if (!fgOptMap) {
          fgOptMap = new Map<string, ExistingPackageOptionRef>()
          existingOptionsByFgId.set(row.flightGroupId, fgOptMap)
        }
        fgOptMap.set(row.vendorExternalRef, row)
      }
    }
  }

  // ---- Mirror packages -> umrah_flight_groups + batched umrah_package_options + batched umrah_package_stay_legs
  for (const pkg of params.payload.packages) {
    const trimmedPkgRef = pkg.vendorExternalRef.trim()
    const existingFg = existingFgByRef.get(trimmedPkgRef) ?? null
    const existingOptionsByRef =
      (existingFg ? existingOptionsByFgId.get(existingFg.id) : undefined) ??
      new Map<string, ExistingPackageOptionRef>()

    const payloadCommissionAppliedRaw =
      params.payload.pricingModel?.commissionAppliedPkr ??
      params.payload.portalMeta?.commissionAppliedPkr ??
      params.payload.portalMeta?.upskyCommissionAppliedPkr ??
      null
    const payloadCommissionAppliedPkr =
      typeof payloadCommissionAppliedRaw === "number" &&
      Number.isFinite(payloadCommissionAppliedRaw) &&
      payloadCommissionAppliedRaw > 0
        ? Math.round(payloadCommissionAppliedRaw)
        : null

    const mapped = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
      supplierId: params.supplierId,
      adapter: effectiveAdapter,
      autoPublishPackages: params.autoPublishPackages,
      existingFlightGroup: existingFg ?? null,
      existingOptionsByRef,
      supplierMarkup,
      commissionAlreadyDeducted: params.commissionAlreadyDeducted,
      payloadCommissionAppliedPkr,
      nowMs,
    })
    warnings.push(...mapped.warnings)

    if (!mapped.flightGroup) continue

    const fg = mapped.flightGroup
    const departureCityId = fg.originIataCode
      ? (cityIdByCode.get(fg.originIataCode) ?? null)
      : null
    const airlineId = fg.airlineCode
      ? (airlineIdByCode.get(fg.airlineCode) ?? null)
      : null

    let flightGroupId: string
    if (existingFg) {
      const previousSnapshot: ScheduleSnapshot = {
        outboundFlightNo: existingFg.outboundFlightNo,
        departureDate: existingFg.departureDate,
        outboundDepTime: existingFg.outboundDepTime,
        outboundArrTime: existingFg.outboundArrTime,
        outboundArrivesNextDay: existingFg.outboundArrivesNextDay,
        returnFlightNo: existingFg.returnFlightNo,
        returnDate: existingFg.returnDate,
        returnDepTime: existingFg.returnDepTime,
        returnArrTime: existingFg.returnArrTime,
        returnArrivesNextDay: existingFg.returnArrivesNextDay,
        viaAirportCode: existingFg.viaAirportCode,
      }
      const diff = detectFlightScheduleChange(
        previousSnapshot,
        fg.scheduleSnapshot
      )
      if (diff.changed) {
        const affectedRows = await tx
          .select({ id: applications.id })
          .from(applications)
          .where(
            and(
              eq(applications.flightGroupId, existingFg.id),
              inArray(applications.status, [
                "pending_quote",
                "quoted",
                "revision_requested",
                "approved",
              ])
            )
          )
        const alertRes = await recordFlightScheduleAlertIfNeeded({
          tx,
          flightGroupId: existingFg.id,
          previous: previousSnapshot,
          next: fg.scheduleSnapshot,
          affectedApplicationIds: affectedRows.map((r) => r.id),
          requireAffectedBookings: false,
        })
        if (alertRes.created) {
          scheduleAlertsCreated += 1
        }
      }

      const shouldNormalizeBatchCode = isDirtyVendorBatchCode(
        existingFg.batchCode
      )
      const shouldAdoptVendorRef =
        typeof existingFg.vendorExternalRef === "string" &&
        existingFg.vendorExternalRef.trim() !== fg.vendorExternalRef

      await tx
        .update(umrahFlightGroups)
        .set({
          ...(shouldNormalizeBatchCode ? { batchCode: fg.batchCode } : {}),
          ...(shouldAdoptVendorRef
            ? { vendorExternalRef: fg.vendorExternalRef }
            : {}),
          upstreamSource: fg.upstreamSource,
          canonicalFlightKey: fg.canonicalFlightKey,
          packageMode: fg.packageMode,
          departureCityId,
          arrivalAirportCode: fg.arrivalAirportCode,
          airlineId,
          airlineNameSnapshot: fg.airlineNameSnapshot,
          departureDate: fg.departureDate,
          returnDate: fg.returnDate,
          durationDays: fg.durationDays,
          outboundFlightNo: fg.outboundFlightNo,
          outboundDepTime: fg.outboundDepTime,
          outboundArrTime: fg.outboundArrTime,
          outboundArrivesNextDay: fg.outboundArrivesNextDay,
          returnFlightNo: fg.returnFlightNo,
          returnDepTime: fg.returnDepTime,
          returnArrTime: fg.returnArrTime,
          returnArrivesNextDay: fg.returnArrivesNextDay,
          isDirect: fg.isDirect,
          stopsCount: fg.stopsCount,
          viaAirportCode: fg.viaAirportCode,
          outboundBaggageKg: fg.outboundBaggageKg,
          returnBaggageKg: fg.returnBaggageKg,
          handCarryKg: fg.handCarryKg,
          baggageLabel: fg.baggageLabel,
          inFlightMealIncluded: fg.inFlightMealIncluded,
          totalSeats: fg.totalSeats,
          vendorAvailableSeats: fg.vendorAvailableSeats,
          vendorReportedSeats: fg.vendorReportedSeats,
          seatsPlus: fg.seatsPlus,
          status: fg.status,
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(umrahFlightGroups.id, existingFg.id))
      flightGroupId = existingFg.id
    } else {
      const [insertedFg] = await tx
        .insert(umrahFlightGroups)
        .values({
          batchCode: fg.batchCode,
          supplierId: fg.supplierId,
          vendorExternalRef: fg.vendorExternalRef,
          upstreamSource: fg.upstreamSource,
          canonicalFlightKey: fg.canonicalFlightKey,
          packageMode: fg.packageMode,
          departureCityId,
          arrivalAirportCode: fg.arrivalAirportCode,
          airlineId,
          airlineNameSnapshot: fg.airlineNameSnapshot,
          departureDate: fg.departureDate,
          returnDate: fg.returnDate,
          durationDays: fg.durationDays,
          outboundFlightNo: fg.outboundFlightNo,
          outboundDepTime: fg.outboundDepTime,
          outboundArrTime: fg.outboundArrTime,
          outboundArrivesNextDay: fg.outboundArrivesNextDay,
          returnFlightNo: fg.returnFlightNo,
          returnDepTime: fg.returnDepTime,
          returnArrTime: fg.returnArrTime,
          returnArrivesNextDay: fg.returnArrivesNextDay,
          isDirect: fg.isDirect,
          stopsCount: fg.stopsCount,
          viaAirportCode: fg.viaAirportCode,
          outboundBaggageKg: fg.outboundBaggageKg,
          returnBaggageKg: fg.returnBaggageKg,
          handCarryKg: fg.handCarryKg,
          baggageLabel: fg.baggageLabel,
          inFlightMealIncluded: fg.inFlightMealIncluded,
          totalSeats: fg.totalSeats,
          bookedSeats: fg.bookedSeats,
          vendorAvailableSeats: fg.vendorAvailableSeats,
          localUnconfirmedHolds: fg.localUnconfirmedHolds,
          vendorReportedSeats: fg.vendorReportedSeats,
          seatsPlus: fg.seatsPlus,
          status: fg.status,
          lastSyncedAt: now,
        })
        .returning({ id: umrahFlightGroups.id })
      flightGroupId = insertedFg!.id
    }
    flightGroupsUpserted += 1
    flightGroupIdByRef[fg.vendorExternalRef] = flightGroupId

    // Deduplicate mapped options by vendorExternalRef (last wins) to prevent PG 21000 in batched ON CONFLICT
    const dedupedMappedOptionsMap = new Map<string, MappedPackageOptionRow>()
    for (const opt of mapped.options) {
      dedupedMappedOptionsMap.set(opt.vendorExternalRef, opt)
    }
    const dedupedMappedOptions = Array.from(dedupedMappedOptionsMap.values())

    const newOptionItems: MappedPackageOptionRow[] = []
    const existingOptionItems: Array<{
      opt: MappedPackageOptionRow
      existing: ExistingPackageOptionRef
    }> = []
    for (const opt of dedupedMappedOptions) {
      const existingOpt = existingOptionsByRef.get(opt.vendorExternalRef)
      if (existingOpt) {
        existingOptionItems.push({ opt, existing: existingOpt })
      } else {
        newOptionItems.push(opt)
      }
    }

    const resolvedOptionIdByRef = new Map<string, string>()

    // 1. Batched UPDATE (via ON CONFLICT DO UPDATE) for existing options
    for (
      let i = 0;
      i < existingOptionItems.length;
      i += OPTION_UPSERT_BATCH_SIZE
    ) {
      const batch = existingOptionItems.slice(i, i + OPTION_UPSERT_BATCH_SIZE)
      const valuesBatch = batch.map(({ opt, existing }) => {
        const preserveCurated = existing.lockCuratedHotels === true
        return {
          flightGroupId,
          slug: existing.slug ?? opt.slug,
          optionCode: existing.optionCode ?? opt.optionCode,
          title:
            preserveCurated && existing.title !== undefined
              ? existing.title
              : opt.title,
          tier:
            preserveCurated && existing.tier !== undefined
              ? existing.tier
              : opt.tier,
          supplierId: opt.supplierId,
          vendorExternalRef: opt.vendorExternalRef,
          rawOptionRef: opt.rawOptionRef,
          upstreamSource: opt.upstreamSource,
          priceBasis: opt.priceBasis,
          comTypeFlag: opt.comTypeFlag,
          commissionDeductionPkr: opt.commissionDeductionPkr,
          totalMakkahNights: opt.totalMakkahNights,
          totalMadinahNights: opt.totalMadinahNights,
          hotelMealPlan: opt.hotelMealPlan,
          includesVisa: opt.includesVisa,
          includesTransport: opt.includesTransport,
          includesZiyarat: opt.includesZiyarat,
          giftedInclusions:
            preserveCurated && existing.giftedInclusions !== undefined
              ? existing.giftedInclusions
              : opt.giftedInclusions,
          roomOccupancyRulesJson: opt.roomOccupancyRulesJson,
          isLeadOption: opt.isLeadOption,
          isFeatured: existing.isFeatured,
          isPublished: existing.isPublished ?? opt.isPublished,
          seoIndexable: existing.seoIndexable,
          netSharingPkr: opt.netSharingPkr,
          netQuintPkr: opt.netQuintPkr,
          netQuadPkr: opt.netQuadPkr,
          netTriplePkr: opt.netTriplePkr,
          netDoublePkr: opt.netDoublePkr,
          netCwbPkr: opt.netCwbPkr,
          netInfantPkr: opt.netInfantPkr,
          sharingPkr: opt.sharingPkr,
          quintPkr: opt.quintPkr,
          quadPkr: opt.quadPkr,
          triplePkr: opt.triplePkr,
          doublePkr: opt.doublePkr,
          cwbPkr: opt.cwbPkr,
          infantPkr: opt.infantPkr,
          leadPricePkr: opt.leadPricePkr,
          lastSyncedAt: now,
          updatedAt: now,
        }
      })

      await tx
        .insert(umrahPackageOptions)
        .values(valuesBatch)
        .onConflictDoUpdate({
          target: [
            umrahPackageOptions.supplierId,
            umrahPackageOptions.vendorExternalRef,
          ],
          set: {
            title: sql`excluded.title`,
            tier: sql`excluded.tier`,
            rawOptionRef: sql`excluded.raw_option_ref`,
            upstreamSource: sql`excluded.upstream_source`,
            priceBasis: sql`excluded.price_basis`,
            comTypeFlag: sql`excluded.com_type_flag`,
            commissionDeductionPkr: sql`excluded.commission_deduction_pkr`,
            totalMakkahNights: sql`excluded.total_makkah_nights`,
            totalMadinahNights: sql`excluded.total_madinah_nights`,
            hotelMealPlan: sql`excluded.hotel_meal_plan`,
            includesVisa: sql`excluded.includes_visa`,
            includesTransport: sql`excluded.includes_transport`,
            includesZiyarat: sql`excluded.includes_ziyarat`,
            giftedInclusions: sql`excluded.gifted_inclusions`,
            roomOccupancyRulesJson: sql`excluded.room_occupancy_rules_json`,
            isLeadOption: sql`excluded.is_lead_option`,
            isPublished: sql`excluded.is_published`,
            netSharingPkr: sql`excluded.net_sharing_pkr`,
            netQuintPkr: sql`excluded.net_quint_pkr`,
            netQuadPkr: sql`excluded.net_quad_pkr`,
            netTriplePkr: sql`excluded.net_triple_pkr`,
            netDoublePkr: sql`excluded.net_double_pkr`,
            netCwbPkr: sql`excluded.net_cwb_pkr`,
            netInfantPkr: sql`excluded.net_infant_pkr`,
            sharingPkr: sql`excluded.sharing_pkr`,
            quintPkr: sql`excluded.quint_pkr`,
            quadPkr: sql`excluded.quad_pkr`,
            triplePkr: sql`excluded.triple_pkr`,
            doublePkr: sql`excluded.double_pkr`,
            cwbPkr: sql`excluded.cwb_pkr`,
            infantPkr: sql`excluded.infant_pkr`,
            leadPricePkr: sql`excluded.lead_price_pkr`,
            lastSyncedAt: now,
            updatedAt: now,
          },
        })

      for (const { opt, existing } of batch) {
        resolvedOptionIdByRef.set(opt.vendorExternalRef, existing.id)
        packageOptionsUpserted += 1
        packageOptionIdByRef[opt.vendorExternalRef] = existing.id
        if (opt.isLeadOption) {
          packageOptionIdByRef[fg.vendorExternalRef] = existing.id
        }
      }
    }

    // 2. Batched INSERT for new options
    for (let i = 0; i < newOptionItems.length; i += OPTION_UPSERT_BATCH_SIZE) {
      const batch = newOptionItems.slice(i, i + OPTION_UPSERT_BATCH_SIZE)
      const insertedRows = (await tx
        .insert(umrahPackageOptions)
        .values(
          batch.map((opt) => ({
            flightGroupId,
            slug: opt.slug,
            optionCode: opt.optionCode,
            title: opt.title,
            tier: opt.tier,
            supplierId: opt.supplierId,
            vendorExternalRef: opt.vendorExternalRef,
            rawOptionRef: opt.rawOptionRef,
            upstreamSource: opt.upstreamSource,
            priceBasis: opt.priceBasis,
            comTypeFlag: opt.comTypeFlag,
            commissionDeductionPkr: opt.commissionDeductionPkr,
            totalMakkahNights: opt.totalMakkahNights,
            totalMadinahNights: opt.totalMadinahNights,
            hotelMealPlan: opt.hotelMealPlan,
            includesVisa: opt.includesVisa,
            includesTransport: opt.includesTransport,
            includesZiyarat: opt.includesZiyarat,
            giftedInclusions: opt.giftedInclusions,
            roomOccupancyRulesJson: opt.roomOccupancyRulesJson,
            isLeadOption: opt.isLeadOption,
            isFeatured: opt.isFeatured,
            isPublished: opt.isPublished,
            seoIndexable: opt.seoIndexable,
            netSharingPkr: opt.netSharingPkr,
            netQuintPkr: opt.netQuintPkr,
            netQuadPkr: opt.netQuadPkr,
            netTriplePkr: opt.netTriplePkr,
            netDoublePkr: opt.netDoublePkr,
            netCwbPkr: opt.netCwbPkr,
            netInfantPkr: opt.netInfantPkr,
            sharingPkr: opt.sharingPkr,
            quintPkr: opt.quintPkr,
            quadPkr: opt.quadPkr,
            triplePkr: opt.triplePkr,
            doublePkr: opt.doublePkr,
            cwbPkr: opt.cwbPkr,
            infantPkr: opt.infantPkr,
            leadPricePkr: opt.leadPricePkr,
            lastSyncedAt: now,
          }))
        )
        .returning({
          id: umrahPackageOptions.id,
          vendorExternalRef: umrahPackageOptions.vendorExternalRef,
        })) as Array<{ id: string; vendorExternalRef?: string }>

      const insertedIdByRef = new Map<string, string>()
      for (let idx = 0; idx < insertedRows.length; idx++) {
        const row = insertedRows[idx]!
        const ref = row.vendorExternalRef ?? batch[idx]?.vendorExternalRef
        if (ref) {
          insertedIdByRef.set(ref, row.id)
        }
      }

      for (const opt of batch) {
        const packageOptionId = insertedIdByRef.get(opt.vendorExternalRef)
        if (!packageOptionId) continue
        resolvedOptionIdByRef.set(opt.vendorExternalRef, packageOptionId)
        packageOptionsUpserted += 1
        packageOptionIdByRef[opt.vendorExternalRef] = packageOptionId
        if (opt.isLeadOption) {
          packageOptionIdByRef[fg.vendorExternalRef] = packageOptionId
        }
      }
    }

    // 3. Batched UPSERT + grouped excess-leg DELETE for stay legs across all non-locked options
    const stayLegRowsByKey = new Map<
      string,
      typeof umrahPackageStayLegs.$inferInsert
    >()
    const trimIdsByLegCount = new Map<number, string[]>()

    for (const opt of dedupedMappedOptions) {
      const existingOpt = existingOptionsByRef.get(opt.vendorExternalRef)
      if (existingOpt?.lockCuratedHotels) {
        continue
      }
      const packageOptionId = resolvedOptionIdByRef.get(opt.vendorExternalRef)
      if (!packageOptionId) continue

      for (const leg of opt.stayLegs) {
        const matchedHotelId =
          hotelIdByCityKey.get(`${leg.city}:${leg.canonicalHotelKey}`) ?? null
        stayLegRowsByKey.set(`${packageOptionId}:${leg.legOrder}`, {
          packageOptionId,
          legOrder: leg.legOrder,
          city: leg.city,
          hotelId: matchedHotelId,
          hotelNameSnapshot: leg.hotelNameSnapshot,
          starsSnapshot: leg.starsSnapshot,
          distanceMetersSnapshot: leg.distanceMetersSnapshot,
          isShuttle: leg.isShuttle,
          propertyGuarantee: leg.propertyGuarantee,
          nights: leg.nights,
          checkInDate: leg.checkInDate,
          checkOutDate: leg.checkOutDate,
        })
      }

      if (opt.stayLegs.length > 0) {
        const list = trimIdsByLegCount.get(opt.stayLegs.length) ?? []
        list.push(packageOptionId)
        trimIdsByLegCount.set(opt.stayLegs.length, list)
      }
    }

    const stayLegsToUpsert = Array.from(stayLegRowsByKey.values())
    for (
      let i = 0;
      i < stayLegsToUpsert.length;
      i += STAY_LEG_UPSERT_BATCH_SIZE
    ) {
      const batch = stayLegsToUpsert.slice(i, i + STAY_LEG_UPSERT_BATCH_SIZE)
      await tx
        .insert(umrahPackageStayLegs)
        .values(batch)
        .onConflictDoUpdate({
          target: [
            umrahPackageStayLegs.packageOptionId,
            umrahPackageStayLegs.legOrder,
          ],
          set: {
            city: sql`excluded.city`,
            hotelId: sql`excluded.hotel_id`,
            hotelNameSnapshot: sql`excluded.hotel_name_snapshot`,
            starsSnapshot: sql`excluded.stars_snapshot`,
            distanceMetersSnapshot: sql`excluded.distance_meters_snapshot`,
            isShuttle: sql`excluded.is_shuttle`,
            propertyGuarantee: sql`excluded.property_guarantee`,
            nights: sql`excluded.nights`,
            checkInDate: sql`excluded.check_in_date`,
            checkOutDate: sql`excluded.check_out_date`,
          },
        })
      stayLegsUpserted += batch.length
    }

    for (const [legCount, optionIdsForCount] of trimIdsByLegCount.entries()) {
      for (let i = 0; i < optionIdsForCount.length; i += 200) {
        const idBatch = optionIdsForCount.slice(i, i + 200)
        await tx
          .delete(umrahPackageStayLegs)
          .where(
            and(
              inArray(umrahPackageStayLegs.packageOptionId, idBatch),
              gt(umrahPackageStayLegs.legOrder, legCount)
            )
          )
      }
    }
  }

  // ---- Mirror calculatorCatalog -> hotel_rate_cards, visa_rate_cards, transport_rate_cards
  const catalogMapped = mapSyncCalculatorCatalogToV2RateCards(
    params.payload.calculatorCatalog,
    {
      supplierId: params.supplierId,
      adapter: effectiveAdapter,
      matchedHotelIds: hotelIdByCityKey,
      vehicleIdByNormalizedLabel,
      sectorIdByNormalizedRoute,
    }
  )
  warnings.push(...catalogMapped.warnings)
  visaRateCardsQuarantined += catalogMapped.visaQuarantinedCount

  // Pre-load existing supplier rate cards in 1 query per non-empty table, then batch-insert new rows
  // (avoids both PostgreSQL `42P10` COALESCE index inference errors and N+1 SELECT round-trips).
  if (catalogMapped.hotelRateCards.length > 0) {
    const existingHotelCards = await tx
      .select({
        id: hotelRateCards.id,
        city: hotelRateCards.city,
        hotelId: hotelRateCards.hotelId,
        poolLabel: hotelRateCards.poolLabel,
        vendorRateRef: hotelRateCards.vendorRateRef,
        roomKind: hotelRateCards.roomKind,
        minOccupancy: hotelRateCards.minOccupancy,
        maxOccupancy: hotelRateCards.maxOccupancy,
        mealPlan: hotelRateCards.mealPlan,
        dateScope: hotelRateCards.dateScope,
        validFrom: hotelRateCards.validFrom,
        validUntil: hotelRateCards.validUntil,
        weekdayMask: hotelRateCards.weekdayMask,
      })
      .from(hotelRateCards)
      .where(eq(hotelRateCards.supplierId, params.supplierId))

    const existingHotelCardIdByKey = new Map<string, string>()
    for (const row of existingHotelCards) {
      const k = [
        row.city,
        row.hotelId ?? "",
        row.poolLabel ?? "",
        row.vendorRateRef,
        row.roomKind,
        row.minOccupancy,
        row.maxOccupancy,
        row.mealPlan,
        row.dateScope,
        row.validFrom ?? "1970-01-01",
        row.validUntil ?? "2099-12-31",
        row.weekdayMask,
      ].join("|")
      existingHotelCardIdByKey.set(k, row.id)
    }

    const newHotelCardRows: Array<typeof hotelRateCards.$inferInsert> = []
    for (const hrc of catalogMapped.hotelRateCards) {
      const k = [
        hrc.city,
        hrc.hotelId ?? "",
        hrc.poolLabel ?? "",
        hrc.vendorRateRef,
        hrc.roomKind,
        hrc.minOccupancy,
        hrc.maxOccupancy,
        hrc.mealPlan,
        hrc.dateScope,
        hrc.validFrom ?? "1970-01-01",
        hrc.validUntil ?? "2099-12-31",
        hrc.weekdayMask,
      ].join("|")
      const existingId = existingHotelCardIdByKey.get(k)
      if (existingId === "__pending__") {
        continue
      }
      if (existingId) {
        await tx
          .update(hotelRateCards)
          .set({
            zoneDistanceMaxMeters: hrc.zoneDistanceMaxMeters,
            vendorRoomLabel: hrc.vendorRoomLabel,
            pricingBasis: hrc.pricingBasis,
            propertyGuarantee: hrc.propertyGuarantee,
            currency: hrc.currency,
            vendorPayableAmount: hrc.vendorPayableAmount,
            taxMode: hrc.taxMode,
            taxMultiplier: hrc.taxMultiplier,
            vendorRoePkrPerSar: hrc.vendorRoePkrPerSar,
            isPeakOverride: hrc.isPeakOverride,
            hygieneStatus: hrc.hygieneStatus,
            quarantineReason: hrc.quarantineReason,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .where(eq(hotelRateCards.id, existingId))
      } else {
        existingHotelCardIdByKey.set(k, "__pending__")
        newHotelCardRows.push({
          supplierId: hrc.supplierId,
          hotelId: hrc.hotelId,
          city: hrc.city,
          poolLabel: hrc.poolLabel,
          zoneDistanceMaxMeters: hrc.zoneDistanceMaxMeters,
          vendorRateRef: hrc.vendorRateRef,
          vendorRoomLabel: hrc.vendorRoomLabel,
          roomKind: hrc.roomKind,
          minOccupancy: hrc.minOccupancy,
          maxOccupancy: hrc.maxOccupancy,
          pricingBasis: hrc.pricingBasis,
          mealPlan: hrc.mealPlan,
          propertyGuarantee: hrc.propertyGuarantee,
          currency: hrc.currency,
          vendorPayableAmount: hrc.vendorPayableAmount,
          taxMode: hrc.taxMode,
          taxMultiplier: hrc.taxMultiplier,
          vendorRoePkrPerSar: hrc.vendorRoePkrPerSar,
          dateScope: hrc.dateScope,
          validFrom: hrc.validFrom,
          validUntil: hrc.validUntil,
          weekdayMask: hrc.weekdayMask,
          isPeakOverride: hrc.isPeakOverride,
          hygieneStatus: hrc.hygieneStatus,
          quarantineReason: hrc.quarantineReason,
          lastSyncedAt: now,
        })
      }
      hotelRateCardsUpserted += 1
    }
    for (
      let i = 0;
      i < newHotelCardRows.length;
      i += RATE_CARD_INSERT_BATCH_SIZE
    ) {
      await tx
        .insert(hotelRateCards)
        .values(newHotelCardRows.slice(i, i + RATE_CARD_INSERT_BATCH_SIZE))
    }
  }

  if (catalogMapped.visaRateCards.length > 0) {
    const existingVisaCards = await tx
      .select({
        id: visaRateCards.id,
        vendorRateRef: visaRateCards.vendorRateRef,
        visaBundleType: visaRateCards.visaBundleType,
        durationBand: visaRateCards.durationBand,
        dateScope: visaRateCards.dateScope,
        validFrom: visaRateCards.validFrom,
        validUntil: visaRateCards.validUntil,
      })
      .from(visaRateCards)
      .where(eq(visaRateCards.supplierId, params.supplierId))

    const existingVisaCardIdByKey = new Map<string, string>()
    for (const row of existingVisaCards) {
      const k = [
        row.vendorRateRef,
        row.visaBundleType,
        row.durationBand,
        row.dateScope,
        row.validFrom ?? "1970-01-01",
        row.validUntil ?? "2099-12-31",
      ].join("|")
      existingVisaCardIdByKey.set(k, row.id)
    }

    const newVisaCardRows: Array<typeof visaRateCards.$inferInsert> = []
    for (const vrc of catalogMapped.visaRateCards) {
      const k = [
        vrc.vendorRateRef,
        vrc.visaBundleType,
        vrc.durationBand,
        vrc.dateScope,
        vrc.validFrom ?? "1970-01-01",
        vrc.validUntil ?? "2099-12-31",
      ].join("|")
      const existingId = existingVisaCardIdByKey.get(k)
      if (existingId === "__pending__") {
        continue
      }
      if (existingId) {
        await tx
          .update(visaRateCards)
          .set({
            currency: vrc.currency,
            adultPayable: vrc.adultPayable,
            childPayable: vrc.childPayable,
            infantPayable: vrc.infantPayable,
            vendorRoePkrPerSar: vrc.vendorRoePkrPerSar,
            retailStandalonePkr: vrc.retailStandalonePkr,
            isPeakOverride: vrc.isPeakOverride,
            hygieneStatus: vrc.hygieneStatus,
            quarantineReason: vrc.quarantineReason,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .where(eq(visaRateCards.id, existingId))
      } else {
        existingVisaCardIdByKey.set(k, "__pending__")
        newVisaCardRows.push({
          supplierId: vrc.supplierId,
          vendorRateRef: vrc.vendorRateRef,
          visaBundleType: vrc.visaBundleType,
          durationBand: vrc.durationBand,
          currency: vrc.currency,
          adultPayable: vrc.adultPayable,
          childPayable: vrc.childPayable,
          infantPayable: vrc.infantPayable,
          vendorRoePkrPerSar: vrc.vendorRoePkrPerSar,
          retailStandalonePkr: vrc.retailStandalonePkr,
          dateScope: vrc.dateScope,
          validFrom: vrc.validFrom,
          validUntil: vrc.validUntil,
          isPeakOverride: vrc.isPeakOverride,
          hygieneStatus: vrc.hygieneStatus,
          quarantineReason: vrc.quarantineReason,
          lastSyncedAt: now,
        })
      }
      visaRateCardsUpserted += 1
    }
    for (
      let i = 0;
      i < newVisaCardRows.length;
      i += RATE_CARD_INSERT_BATCH_SIZE
    ) {
      await tx
        .insert(visaRateCards)
        .values(newVisaCardRows.slice(i, i + RATE_CARD_INSERT_BATCH_SIZE))
    }
  }

  if (catalogMapped.transportRateCards.length > 0) {
    const existingTransportCards = await tx
      .select({
        id: transportRateCards.id,
        vendorRateRef: transportRateCards.vendorRateRef,
        vehicleId: transportRateCards.vehicleId,
        bookingMode: transportRateCards.bookingMode,
        dateScope: transportRateCards.dateScope,
        validFrom: transportRateCards.validFrom,
        validUntil: transportRateCards.validUntil,
      })
      .from(transportRateCards)
      .where(eq(transportRateCards.supplierId, params.supplierId))

    const existingTransportCardIdByKey = new Map<string, string>()
    for (const row of existingTransportCards) {
      const k = [
        row.vendorRateRef,
        row.vehicleId,
        row.bookingMode,
        row.dateScope,
        row.validFrom ?? "1970-01-01",
        row.validUntil ?? "2099-12-31",
      ].join("|")
      existingTransportCardIdByKey.set(k, row.id)
    }

    const newTransportCardRows: Array<typeof transportRateCards.$inferInsert> =
      []
    for (const trc of catalogMapped.transportRateCards) {
      const k = [
        trc.vendorRateRef,
        trc.vehicleId,
        trc.bookingMode,
        trc.dateScope,
        trc.validFrom ?? "1970-01-01",
        trc.validUntil ?? "2099-12-31",
      ].join("|")
      const existingId = existingTransportCardIdByKey.get(k)
      if (existingId === "__pending__") {
        continue
      }
      if (existingId) {
        await tx
          .update(transportRateCards)
          .set({
            sectorId: trc.sectorId,
            serviceKind: trc.serviceKind,
            routeCode: trc.routeCode,
            routeLabel: trc.routeLabel,
            originCity: trc.originCity,
            destinationCity: trc.destinationCity,
            isDirected: trc.isDirected,
            currency: trc.currency,
            vendorPayableAmount: trc.vendorPayableAmount,
            vendorRoePkrPerSar: trc.vendorRoePkrPerSar,
            isPeakOverride: trc.isPeakOverride,
            hygieneStatus: trc.hygieneStatus,
            quarantineReason: trc.quarantineReason,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .where(eq(transportRateCards.id, existingId))
      } else {
        existingTransportCardIdByKey.set(k, "__pending__")
        newTransportCardRows.push({
          supplierId: trc.supplierId,
          vendorRateRef: trc.vendorRateRef,
          sectorId: trc.sectorId,
          serviceKind: trc.serviceKind,
          routeCode: trc.routeCode,
          routeLabel: trc.routeLabel,
          originCity: trc.originCity,
          destinationCity: trc.destinationCity,
          isDirected: trc.isDirected,
          vehicleId: trc.vehicleId,
          bookingMode: trc.bookingMode,
          currency: trc.currency,
          vendorPayableAmount: trc.vendorPayableAmount,
          vendorRoePkrPerSar: trc.vendorRoePkrPerSar,
          dateScope: trc.dateScope,
          validFrom: trc.validFrom,
          validUntil: trc.validUntil,
          isPeakOverride: trc.isPeakOverride,
          hygieneStatus: trc.hygieneStatus,
          quarantineReason: trc.quarantineReason,
          lastSyncedAt: now,
        })
      }
      transportRateCardsUpserted += 1
    }
    for (
      let i = 0;
      i < newTransportCardRows.length;
      i += RATE_CARD_INSERT_BATCH_SIZE
    ) {
      await tx
        .insert(transportRateCards)
        .values(newTransportCardRows.slice(i, i + RATE_CARD_INSERT_BATCH_SIZE))
    }
  }

  return {
    flightGroupsUpserted,
    packageOptionsUpserted,
    stayLegsUpserted,
    hotelRateCardsUpserted,
    visaRateCardsUpserted,
    visaRateCardsQuarantined,
    transportRateCardsUpserted,
    scheduleAlertsCreated,
    flightGroupIdByRef,
    packageOptionIdByRef,
    warnings,
  }
}
