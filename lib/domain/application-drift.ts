import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm"
import type { DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import {
  parseInquirySnapshotJsonb,
  parseMultiHotelOptionsJsonb,
  type FlightSegmentsJson,
  type InquirySnapshot,
  type InquirySnapshotBackupVendor,
  type InquirySnapshotLandOnly,
  type InquirySnapshotPricing,
  type StayLeg,
} from "@/db/schema/jsonb-parsers"
import { getPktTodayIso, type CitySequence } from "@/lib/domain/date-chaining"
import { buildMatrixOptionCode } from "@/lib/domain/inquiry-snapshot"
import { expandVendorPayloadHotelOptions } from "@/lib/domain/vendor-sync-compact"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"

export type ApplicationDriftSeverity = "none" | "info" | "warning" | "blocking"

export type ApplicationDriftReasonCode =
  | "NET_COST_INCREASED"
  | "NET_COST_DECREASED"
  | "OPTION_REMOVED_UPSTREAM"
  | "DEPARTURE_CLOSED_OR_INACTIVE"
  | "DEPARTURE_EXPIRED"
  | "TICKET_CLOSED_OR_INACTIVE"
  | "TICKET_EXPIRED"
  | "TICKET_PASSENGER_POLICY_INCOMPATIBLE"
  | "SEATS_INSUFFICIENT"

export interface ApplicationDriftIssue {
  code: ApplicationDriftReasonCode
  severity: "info" | "warning" | "blocking"
  message: string
  snapshotValue?: string | number | null
  liveValue?: string | number | null
}

export interface LiveBackupVendorOffer {
  supplierId: string
  supplierName: string
  vendorKey: string
  supplierTier: "direct" | "consolidator" | "reseller"
  kind: "group_package" | "group_ticket"
  packageId: string | null
  departureId: string | null
  ticketId: string | null
  optionCode: string | null
  vendorExternalRef: string | null
  rawOptionRef: string | null
  unitNetPkr: number | null
  unitRetailPkr: number | null
  totalNetPkr: number | null
  seatsRemaining: number
  departureDate: string | null
  source: "live_db" | "inquiry_snapshot"
}

export interface ApplicationVendorDriftReport {
  hasDrift: boolean
  requiresConfirmation: boolean
  severity: ApplicationDriftSeverity
  issues: ApplicationDriftIssue[]
  snapshotTotalNetPkr: number | null
  liveTotalNetPkr: number | null
  netDeltaPkr: number | null
  liveStatus: string | null
  liveSeatsRemaining: number | null
  evaluatedAtIso: string
  backupVendors: LiveBackupVendorOffer[]
}

export interface StaffSafeInquirySnapshotSummary {
  capturedAtIso: string
  bookingKind:
    | "group_package"
    | "group_ticket"
    | "custom_builder"
    | "hajj_inquiry"
  packageMode?: "with_flight" | "land_only" | null
  citySequence?: CitySequence | null
  landOnly?: InquirySnapshotLandOnly | null
  fulfillmentPolicy?: {
    seatFulfillmentMode: "held_allotment" | "prepaid_unheld" | "on_request"
    bankSettlementReady: boolean
    requiresPortal2fa: boolean
  } | null
  voucherEarlyUnlocked?: boolean
  flight: {
    batchCode: string | null
    gatewayCode: string | null
    arrivalAirportCode: string | null
    sector?: string | null
    isRoundTrip?: boolean
    isDirect?: boolean
    stopsCount?: number
    viaAirportCode?: string | null
    segments?: FlightSegmentsJson | null
    airlineIata: string | null
    airlineName: string | null
    outboundFlightNumber: string | null
    outboundDate: string | null
    outboundTime: string | null
    returnFlightNumber: string | null
    returnDate: string | null
    returnTime: string | null
    baggageAllowance: string | null
    mealIncluded: boolean | null
    seatsRemainingAtInquiry: number | null
  } | null
  hotels: {
    makkahHotelName: string | null
    makkahStars: number | null
    makkahDistance: string | null
    makkahNights: number | null
    makkahOrSimilar: boolean
    madinahHotelName: string | null
    madinahStars: number | null
    madinahDistance: string | null
    madinahNights: number | null
    madinahOrSimilar: boolean
    stayLegs: Array<{
      city: "makkah" | "madinah"
      hotelName: string
      nights: number
      distanceLabel?: string | null
      orSimilar?: boolean
    }>
    giftedInclusions: string[]
    hotelMealPlan: string | null
  } | null
  pricing: {
    selectedRoomType: string | null
    pax: {
      adults: number
      children?: number
      childrenWithBed: number
      childrenWithoutBed: number
      infants: number
    }
    unitRetailPkr: number | null
    childRetailPkr?: number | null
    cwbRetailPkr: number | null
    infantRetailPkr: number | null
    totalRetailPkr: number
  }
  swapCount: number
}

function formatLegDistanceLabel(leg: StayLeg | undefined): string | null {
  if (!leg) return null
  if (typeof leg.distanceMeters === "number" && Number.isFinite(leg.distanceMeters)) {
    return `${Math.round(leg.distanceMeters)} m`
  }
  return leg.isShuttle ? "Shuttle" : null
}

function sumCityNights(
  legs: ReadonlyArray<StayLeg>,
  city: "makkah" | "madinah"
): number | null {
  const matched = legs.filter((leg) => leg.city === city)
  if (matched.length === 0) return null
  return matched.reduce((acc, leg) => acc + Math.max(0, leg.nights), 0)
}

/**
 * Produces a strictly staff-safe projection of `applications.inquiry_snapshot_json` (`T-061`).
 * Strips ALL `vendor`, `backupVendors`, `*NetPkr`, and `swapHistory` supplier/net fields, and
 * masks any leading vendor prefix in `flight.batchCode` with `ART-`.
 */
export function sanitizeInquirySnapshotForStaff(
  raw: unknown
): StaffSafeInquirySnapshotSummary | null {
  const validated = parseInquirySnapshotJsonb(raw)
  if (!validated) return null

  const stays = validated.hotels?.stays ?? []
  const makkahLegs = stays.filter((leg) => leg.city === "makkah")
  const madinahLegs = stays.filter((leg) => leg.city === "madinah")
  const primaryMakkah = makkahLegs[0]
  const primaryMadinah = madinahLegs[0]

  const flight = validated.flight
    ? {
        batchCode: validated.flight.batchCode
          ? maskPublicVendorCode(validated.flight.batchCode) || null
          : null,
        gatewayCode: validated.flight.gatewayCode ?? null,
        arrivalAirportCode: validated.flight.arrivalAirportCode ?? null,
        sector: validated.flight.sector ?? null,
        isRoundTrip: validated.flight.isRoundTrip,
        isDirect: validated.flight.isDirect,
        stopsCount: validated.flight.stopsCount,
        viaAirportCode: validated.flight.viaAirportCode ?? null,
        segments: validated.flight.segments ?? null,
        airlineIata: validated.flight.airlineIata ?? null,
        airlineName: validated.flight.airlineName ?? null,
        outboundFlightNumber: validated.flight.outboundFlightNumber ?? null,
        outboundDate: validated.flight.outboundDate ?? null,
        outboundTime: validated.flight.outboundTime ?? null,
        returnFlightNumber: validated.flight.returnFlightNumber ?? null,
        returnDate: validated.flight.returnDate ?? null,
        returnTime: validated.flight.returnTime ?? null,
        baggageAllowance: validated.flight.baggageAllowance ?? null,
        mealIncluded:
          typeof validated.flight.mealIncluded === "boolean"
            ? validated.flight.mealIncluded
            : null,
        seatsRemainingAtInquiry:
          typeof validated.flight.seatsRemainingAtInquiry === "number"
            ? validated.flight.seatsRemainingAtInquiry
            : null,
      }
    : null

  const hotels = validated.hotels
    ? {
        makkahHotelName: primaryMakkah?.name ?? null,
        makkahStars:
          typeof primaryMakkah?.stars === "number" ? primaryMakkah.stars : null,
        makkahDistance: formatLegDistanceLabel(primaryMakkah),
        makkahNights: sumCityNights(stays, "makkah"),
        makkahOrSimilar: makkahLegs.some((leg) => leg.orSimilar),
        madinahHotelName: primaryMadinah?.name ?? null,
        madinahStars:
          typeof primaryMadinah?.stars === "number"
            ? primaryMadinah.stars
            : null,
        madinahDistance: formatLegDistanceLabel(primaryMadinah),
        madinahNights: sumCityNights(stays, "madinah"),
        madinahOrSimilar: madinahLegs.some((leg) => leg.orSimilar),
        stayLegs: stays.map((leg) => ({
          city: leg.city,
          hotelName: leg.name,
          nights: leg.nights,
          distanceLabel: formatLegDistanceLabel(leg),
          orSimilar: Boolean(leg.orSimilar),
        })),
        giftedInclusions: [...validated.hotels.inclusions.giftedInclusions],
        hotelMealPlan: validated.hotels.inclusions.hotelMealPlan ?? null,
      }
    : null

  return {
    capturedAtIso: validated.capturedAtIso,
    bookingKind: validated.bookingKind,
    packageMode: validated.packageMode ?? null,
    citySequence: validated.citySequence ?? null,
    landOnly: validated.landOnly ? { ...validated.landOnly } : null,
    fulfillmentPolicy: validated.vendor?.fulfillmentPolicy
      ? {
          seatFulfillmentMode:
            validated.vendor.fulfillmentPolicy.seatFulfillmentMode,
          bankSettlementReady:
            validated.vendor.fulfillmentPolicy.bankSettlementReady,
          requiresPortal2fa:
            validated.vendor.fulfillmentPolicy.requiresPortal2fa,
        }
      : null,
    voucherEarlyUnlocked: validated.voucherOverride?.earlyUnlocked === true,
    flight,
    hotels,
    pricing: {
      selectedRoomType: validated.pricing.selectedRoomType ?? null,
      pax: {
        adults: validated.pricing.pax.adults,
        ...(typeof validated.pricing.pax.children === "number"
          ? { children: validated.pricing.pax.children }
          : {}),
        childrenWithBed: validated.pricing.pax.childrenWithBed,
        childrenWithoutBed: validated.pricing.pax.childrenWithoutBed,
        infants: validated.pricing.pax.infants,
      },
      unitRetailPkr: validated.pricing.unitRetailPkr ?? null,
      childRetailPkr: validated.pricing.childRetailPkr ?? null,
      cwbRetailPkr: validated.pricing.cwbRetailPkr ?? null,
      infantRetailPkr: validated.pricing.infantRetailPkr ?? null,
      totalRetailPkr: validated.pricing.totalRetailPkr,
    },
    swapCount: validated.swapHistory.length,
  }
}

export interface EvaluateApplicationVendorDriftInput {
  bookingKind:
    | "group_package"
    | "group_ticket"
    | "custom_builder"
    | "hajj_inquiry"
  seatsRequired: number
  pax: {
    adults: number
    childrenWithBed: number
    childrenWithoutBed: number
    infants: number
  }
  selectedRoomType?: InquirySnapshotPricing["selectedRoomType"]
  snapshotTotalNetPkr: number | null
  snapshotInfantNetPkr?: number | null
  recordedSupplierNetCostPkr?: number | null
  selectedOptionRef?: string | null
  vendorExternalRefSnapshot?: string | null
  packageState?: {
    id: string
    isActive: boolean
    vendorExternalRef?: string | null
    liveOptionMatched: boolean | null
    liveOptionRemovedUpstream?: boolean
    liveRoomTierDropped?: boolean
    liveUnitNetPkr: number | null
    liveCwbNetPkr?: number | null
    liveInfantNetPkr?: number | null
  } | null
  departureState?: {
    id: string
    status: string
    departureDate: string
    totalSeats: number
    bookedSeats: number
  } | null
  ticketState?: {
    id: string
    isActive: boolean
    status: string
    outboundDate: string
    totalSeats: number
    bookedSeats: number
    allowsChildren?: boolean
    allowsInfants?: boolean
    liveOptionRemovedUpstream?: boolean
    liveAdultNetPkr: number | null
    liveChildNetPkr?: number | null
    liveInfantNetPkr?: number | null
  } | null
  backupVendors?: LiveBackupVendorOffer[]
  todayPktIso?: string
  now?: Date
}

function normalizeOfferTier(
  tier: string | null | undefined
): "direct" | "consolidator" | "reseller" {
  const cleaned = (tier ?? "").trim().toLowerCase()
  if (cleaned === "direct") return "direct"
  if (cleaned === "consolidator") return "consolidator"
  return "reseller"
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`
}

function computeSeverity(
  issues: ReadonlyArray<ApplicationDriftIssue>
): ApplicationDriftSeverity {
  if (issues.some((i) => i.severity === "blocking")) return "blocking"
  if (issues.some((i) => i.severity === "warning")) return "warning"
  if (issues.some((i) => i.severity === "info")) return "info"
  return "none"
}

function sortBackupOffers(
  offers: ReadonlyArray<LiveBackupVendorOffer>
): LiveBackupVendorOffer[] {
  const rankTier = (tier: LiveBackupVendorOffer["supplierTier"]): number =>
    tier === "direct" ? 1 : tier === "consolidator" ? 2 : 3
  return [...offers].sort((a, b) => {
    const aTier = rankTier(a.supplierTier)
    const bTier = rankTier(b.supplierTier)
    if (aTier !== bTier) return aTier - bTier

    const aCost =
      typeof a.totalNetPkr === "number" && a.totalNetPkr > 0
        ? a.totalNetPkr
        : typeof a.unitNetPkr === "number" && a.unitNetPkr > 0
          ? a.unitNetPkr
          : Number.POSITIVE_INFINITY
    const bCost =
      typeof b.totalNetPkr === "number" && b.totalNetPkr > 0
        ? b.totalNetPkr
        : typeof b.unitNetPkr === "number" && b.unitNetPkr > 0
          ? b.unitNetPkr
          : Number.POSITIVE_INFINITY
    if (aCost !== bCost) return aCost - bCost

    return b.seatsRemaining - a.seatsRemaining
  })
}

function computePackageLiveTotalNetPkr(input: {
  unitNetPkr: number | null
  cwbNetPkr?: number | null
  infantNetPkr?: number | null
  snapshotInfantNetPkr?: number | null
  pax: EvaluateApplicationVendorDriftInput["pax"]
}): number | null {
  if (
    typeof input.unitNetPkr !== "number" ||
    !Number.isFinite(input.unitNetPkr) ||
    input.unitNetPkr <= 0
  ) {
    return null
  }
  const roundedUnitNet = Math.round(input.unitNetPkr)
  const adults = Math.max(0, Math.round(input.pax.adults))
  const cwb = Math.max(0, Math.round(input.pax.childrenWithBed))
  const cnb = Math.max(0, Math.round(input.pax.childrenWithoutBed))
  const infants = Math.max(0, Math.round(input.pax.infants))

  // When childrenWithoutBed > 0 and cwbNetPkr is missing or <= 0, fall back
  // conservatively to unitNetPkr instead of 0 to avoid understating live net
  // cost and masking NET_COST_INCREASED drift.
  const cwbRate =
    typeof input.cwbNetPkr === "number" &&
    Number.isFinite(input.cwbNetPkr) &&
    input.cwbNetPkr > 0
      ? Math.round(input.cwbNetPkr)
      : cnb > 0
        ? roundedUnitNet
        : 0
  // FLOW-07: Offline infant net (0 / null) MUST NOT trigger a false NET_COST_DECREASED
  // when snapshot carried a positive infant net/retail fallback.
  const infantRate =
    typeof input.infantNetPkr === "number" &&
    Number.isFinite(input.infantNetPkr) &&
    input.infantNetPkr > 0
      ? Math.round(input.infantNetPkr)
      : infants > 0 &&
          typeof input.snapshotInfantNetPkr === "number" &&
          Number.isFinite(input.snapshotInfantNetPkr) &&
          input.snapshotInfantNetPkr > 0
        ? Math.round(input.snapshotInfantNetPkr)
        : 0

  return Math.round(
    (adults + cwb) * roundedUnitNet + cnb * cwbRate + infants * infantRate
  )
}

function computeTicketLiveTotalNetPkr(input: {
  adultNetPkr: number | null
  childNetPkr?: number | null
  infantNetPkr?: number | null
  snapshotInfantNetPkr?: number | null
  pax: EvaluateApplicationVendorDriftInput["pax"]
}): number | null {
  if (
    typeof input.adultNetPkr !== "number" ||
    !Number.isFinite(input.adultNetPkr) ||
    input.adultNetPkr <= 0
  ) {
    return null
  }
  const adults = Math.max(0, Math.round(input.pax.adults))
  const children = Math.max(
    0,
    Math.round(input.pax.childrenWithBed + input.pax.childrenWithoutBed)
  )
  const infants = Math.max(0, Math.round(input.pax.infants))
  const childRate =
    typeof input.childNetPkr === "number" && input.childNetPkr > 0
      ? Math.round(input.childNetPkr)
      : Math.round(input.adultNetPkr)
  const infantRate =
    typeof input.infantNetPkr === "number" && input.infantNetPkr > 0
      ? Math.round(input.infantNetPkr)
      : infants > 0 &&
          typeof input.snapshotInfantNetPkr === "number" &&
          Number.isFinite(input.snapshotInfantNetPkr) &&
          input.snapshotInfantNetPkr > 0
        ? Math.round(input.snapshotInfantNetPkr)
        : 0

  return Math.round(
    adults * Math.round(input.adultNetPkr) +
      children * childRate +
      infants * infantRate
  )
}

/**
 * Pure drift evaluator comparing immutable inquiry/recorded net cost and option refs
 * against live DB package, departure, ticket, and `vendor_sync_items` state (`Spec 0067`).
 */
export function evaluateApplicationVendorDriftPure(
  input: EvaluateApplicationVendorDriftInput
): ApplicationVendorDriftReport {
  const now = input.now ?? new Date()
  const todayPkt = input.todayPktIso ?? getPktTodayIso(now)
  const issues: ApplicationDriftIssue[] = []
  const seatsRequired = Math.max(0, Math.round(input.seatsRequired))

  const baselineNetPkr =
    typeof input.snapshotTotalNetPkr === "number" &&
    Number.isFinite(input.snapshotTotalNetPkr) &&
    input.snapshotTotalNetPkr > 0
      ? Math.round(input.snapshotTotalNetPkr)
      : typeof input.recordedSupplierNetCostPkr === "number" &&
          Number.isFinite(input.recordedSupplierNetCostPkr) &&
          input.recordedSupplierNetCostPkr > 0
        ? Math.round(input.recordedSupplierNetCostPkr)
        : null

  let liveTotalNetPkr: number | null = null
  let liveStatus: string | null = null
  let liveSeatsRemaining: number | null = null

  if (input.bookingKind === "group_package") {
    if (input.packageState) {
      if (!input.packageState.isActive) {
        issues.push({
          code: "DEPARTURE_CLOSED_OR_INACTIVE",
          severity: "blocking",
          message: "Linked group package is currently inactive.",
          snapshotValue: "active",
          liveValue: "inactive",
        })
      }

      if (
        input.packageState.liveOptionRemovedUpstream === true ||
        input.packageState.liveOptionMatched === false ||
        input.packageState.liveRoomTierDropped === true
      ) {
        issues.push({
          code: "OPTION_REMOVED_UPSTREAM",
          severity: "blocking",
          message: input.packageState.liveRoomTierDropped
            ? `Booked room tier (${(input.selectedRoomType ?? "selected").toUpperCase()}) is no longer priced on hotel option "${input.selectedOptionRef ?? "selected"}".`
            : input.selectedOptionRef
              ? `Booked hotel option "${input.selectedOptionRef}" is no longer available upstream.`
              : "Booked vendor option has been marked removed upstream.",
          snapshotValue:
            input.selectedOptionRef ?? input.vendorExternalRefSnapshot ?? null,
          liveValue: input.packageState.liveRoomTierDropped
            ? "room_tier_unavailable"
            : "removed_upstream",
        })
      }

      liveTotalNetPkr = computePackageLiveTotalNetPkr({
        unitNetPkr: input.packageState.liveUnitNetPkr,
        cwbNetPkr: input.packageState.liveCwbNetPkr,
        infantNetPkr: input.packageState.liveInfantNetPkr,
        snapshotInfantNetPkr: input.snapshotInfantNetPkr,
        pax: input.pax,
      })
    }

    if (input.departureState) {
      const remaining = Math.max(
        0,
        Math.round(
          input.departureState.totalSeats - input.departureState.bookedSeats
        )
      )
      liveStatus = input.departureState.status
      liveSeatsRemaining = remaining

      if (input.departureState.status === "closed") {
        issues.push({
          code: "DEPARTURE_CLOSED_OR_INACTIVE",
          severity: "blocking",
          message: "Assigned departure batch is closed.",
          snapshotValue: "open",
          liveValue: input.departureState.status,
        })
      }
      if (
        input.departureState.departureDate &&
        input.departureState.departureDate < todayPkt
      ) {
        issues.push({
          code: "DEPARTURE_EXPIRED",
          severity: "blocking",
          message: `Assigned departure date (${input.departureState.departureDate}) has already passed (${todayPkt} PKT).`,
          snapshotValue: input.departureState.departureDate,
          liveValue: todayPkt,
        })
      }
      if (remaining < seatsRequired) {
        issues.push({
          code: "SEATS_INSUFFICIENT",
          severity: "blocking",
          message: `Only ${remaining} seats remain on assigned departure batch (${seatsRequired} required).`,
          snapshotValue: seatsRequired,
          liveValue: remaining,
        })
      }
    } else if (input.packageState && !input.packageState.isActive) {
      liveStatus = "inactive"
    } else if (input.packageState) {
      liveStatus = "active"
    }
  } else if (input.bookingKind === "group_ticket") {
    if (input.ticketState) {
      const remaining = Math.max(
        0,
        Math.round(input.ticketState.totalSeats - input.ticketState.bookedSeats)
      )
      liveStatus = input.ticketState.isActive
        ? input.ticketState.status
        : "inactive"
      liveSeatsRemaining = remaining

      if (!input.ticketState.isActive || input.ticketState.status === "closed") {
        issues.push({
          code: "TICKET_CLOSED_OR_INACTIVE",
          severity: "blocking",
          message: !input.ticketState.isActive
            ? "Assigned group ticket batch is inactive."
            : "Assigned group ticket batch is closed.",
          snapshotValue: "open",
          liveValue: liveStatus,
        })
      }
      if (
        input.ticketState.outboundDate &&
        input.ticketState.outboundDate < todayPkt
      ) {
        issues.push({
          code: "TICKET_EXPIRED",
          severity: "blocking",
          message: `Assigned ticket outbound date (${input.ticketState.outboundDate}) has already passed (${todayPkt} PKT).`,
          snapshotValue: input.ticketState.outboundDate,
          liveValue: todayPkt,
        })
      }
      if (remaining < seatsRequired) {
        issues.push({
          code: "SEATS_INSUFFICIENT",
          severity: "blocking",
          message: `Only ${remaining} seats remain on assigned group ticket (${seatsRequired} required).`,
          snapshotValue: seatsRequired,
          liveValue: remaining,
        })
      }
      if (input.ticketState.liveOptionRemovedUpstream === true) {
        issues.push({
          code: "OPTION_REMOVED_UPSTREAM",
          severity: "blocking",
          message: "Assigned group ticket has been marked removed upstream.",
          snapshotValue: input.vendorExternalRefSnapshot ?? null,
          liveValue: "removed_upstream",
        })
      }
      const ticketChildren = Math.max(
        0,
        Math.round(input.pax.childrenWithBed + input.pax.childrenWithoutBed)
      )
      if (
        ticketChildren > 0 &&
        input.ticketState.allowsChildren === false
      ) {
        issues.push({
          code: "TICKET_PASSENGER_POLICY_INCOMPATIBLE",
          severity: "blocking",
          message:
            "Assigned group ticket is Adults Only (12+) and does not permit child passengers.",
          snapshotValue: `${ticketChildren} child(ren)`,
          liveValue: "adults_only",
        })
      }
      if (input.pax.infants > 0 && input.ticketState.allowsInfants === false) {
        issues.push({
          code: "TICKET_PASSENGER_POLICY_INCOMPATIBLE",
          severity: "blocking",
          message:
            "Assigned group ticket does not permit infant passengers.",
          snapshotValue: `${input.pax.infants} infant(s)`,
          liveValue: "infants_not_allowed",
        })
      }

      liveTotalNetPkr = computeTicketLiveTotalNetPkr({
        adultNetPkr: input.ticketState.liveAdultNetPkr,
        childNetPkr: input.ticketState.liveChildNetPkr,
        infantNetPkr: input.ticketState.liveInfantNetPkr,
        snapshotInfantNetPkr: input.snapshotInfantNetPkr,
        pax: input.pax,
      })
    }
  }

  let netDeltaPkr: number | null = null
  if (baselineNetPkr !== null && liveTotalNetPkr !== null) {
    netDeltaPkr = liveTotalNetPkr - baselineNetPkr
    if (netDeltaPkr > 0) {
      issues.push({
        code: "NET_COST_INCREASED",
        severity: "warning",
        message: `Live vendor net increased by ${formatPkr(netDeltaPkr)} since inquiry capture (${formatPkr(baselineNetPkr)} → ${formatPkr(liveTotalNetPkr)}).`,
        snapshotValue: baselineNetPkr,
        liveValue: liveTotalNetPkr,
      })
    } else if (netDeltaPkr < 0) {
      issues.push({
        code: "NET_COST_DECREASED",
        severity: "info",
        message: `Live vendor net decreased by ${formatPkr(Math.abs(netDeltaPkr))} since inquiry capture (${formatPkr(baselineNetPkr)} → ${formatPkr(liveTotalNetPkr)}).`,
        snapshotValue: baselineNetPkr,
        liveValue: liveTotalNetPkr,
      })
    }
  }

  const severity = computeSeverity(issues)
  const requiresConfirmation = issues.some(
    (issue) =>
      issue.severity === "blocking" || issue.code === "NET_COST_INCREASED"
  )

  return {
    hasDrift: issues.length > 0,
    requiresConfirmation,
    severity,
    issues,
    snapshotTotalNetPkr: baselineNetPkr,
    liveTotalNetPkr,
    netDeltaPkr,
    liveStatus,
    liveSeatsRemaining,
    evaluatedAtIso: now.toISOString(),
    backupVendors: sortBackupOffers(input.backupVendors ?? []),
  }
}

function pickPackageNetByRoom(
  pkg: {
    netSharingPkr: number | null
    netQuintPkr: number | null
    netQuadPkr: number | null
    netTriplePkr: number | null
    netDoublePkr: number | null
  },
  roomType: InquirySnapshotPricing["selectedRoomType"]
): number | null {
  if (roomType === "sharing") return pkg.netSharingPkr
  if (roomType === "quint") return pkg.netQuintPkr
  if (roomType === "triple") return pkg.netTriplePkr
  if (roomType === "double") return pkg.netDoublePkr
  return pkg.netQuadPkr
}

function pickPackageRetailByRoom(
  pkg: {
    sharingPricePkr: number
    quintPricePkr: number
    quadPricePkr: number
    triplePricePkr: number
    doublePricePkr: number
  },
  dep: {
    sharingPriceOverridePkr: number | null
    quintPriceOverridePkr: number | null
    quadPriceOverridePkr: number | null
    triplePriceOverridePkr: number | null
    doublePriceOverridePkr: number | null
  } | null,
  roomType: InquirySnapshotPricing["selectedRoomType"]
): number | null {
  if (roomType === "sharing") {
    return dep?.sharingPriceOverridePkr ?? pkg.sharingPricePkr ?? null
  }
  if (roomType === "quint") {
    return dep?.quintPriceOverridePkr ?? pkg.quintPricePkr ?? null
  }
  if (roomType === "triple") {
    return dep?.triplePriceOverridePkr ?? pkg.triplePricePkr ?? null
  }
  if (roomType === "double") {
    return dep?.doublePriceOverridePkr ?? pkg.doublePricePkr ?? null
  }
  return dep?.quadPriceOverridePkr ?? pkg.quadPricePkr ?? null
}

function pickMultiOptionNetByRoom(
  opt: {
    netSharingPkr?: number | null
    netQuintPkr?: number | null
    netQuadPkr?: number | null
    netTriplePkr?: number | null
    netDoublePkr?: number | null
  },
  roomType: InquirySnapshotPricing["selectedRoomType"]
): number | null {
  if (roomType === "sharing") return opt.netSharingPkr ?? null
  if (roomType === "quint") return opt.netQuintPkr ?? null
  if (roomType === "triple") return opt.netTriplePkr ?? null
  if (roomType === "double") return opt.netDoublePkr ?? null
  return opt.netQuadPkr ?? null
}

function pickExpandedNetByRoom(
  opt: {
    trueNetPkr: {
      sharing: number | null
      quint: number | null
      quad: number | null
      triple: number | null
      double: number | null
    }
  },
  roomType: InquirySnapshotPricing["selectedRoomType"]
): number | null {
  if (roomType === "sharing") return opt.trueNetPkr.sharing ?? null
  if (roomType === "quint") return opt.trueNetPkr.quint ?? null
  if (roomType === "triple") return opt.trueNetPkr.triple ?? null
  if (roomType === "double") return opt.trueNetPkr.double ?? null
  return opt.trueNetPkr.quad ?? null
}

function deriveBookingKind(
  snapshot: InquirySnapshot | null,
  source: string,
  hasPackage: boolean,
  hasTicket: boolean
): EvaluateApplicationVendorDriftInput["bookingKind"] {
  if (snapshot) return snapshot.bookingKind
  if (source === "group_ticket" || hasTicket) return "group_ticket"
  if (source === "group_booking" || hasPackage) return "group_package"
  if (source === "hajj_inquiry") return "hajj_inquiry"
  return "custom_builder"
}

function mapSnapshotBackupVendor(
  item: InquirySnapshotBackupVendor,
  kind: "group_package" | "group_ticket",
  supplierNameById: Map<string, string>,
  payingCount: number
): LiveBackupVendorOffer {
  const unitNet =
    typeof item.unitNetPkr === "number" && Number.isFinite(item.unitNetPkr)
      ? Math.round(item.unitNetPkr)
      : null
  return {
    supplierId: item.supplierId,
    supplierName: supplierNameById.get(item.supplierId) ?? item.vendorKey,
    vendorKey: item.vendorKey,
    supplierTier: normalizeOfferTier(item.supplierTier),
    kind,
    packageId: null,
    departureId: null,
    ticketId: null,
    optionCode: null,
    vendorExternalRef: item.vendorExternalRef ?? null,
    rawOptionRef: item.rawOptionRef ?? null,
    unitNetPkr: unitNet,
    unitRetailPkr:
      typeof item.unitRetailPkr === "number" &&
      Number.isFinite(item.unitRetailPkr)
        ? Math.round(item.unitRetailPkr)
        : null,
    totalNetPkr:
      unitNet !== null && unitNet > 0 && payingCount > 0
        ? Math.round(unitNet * payingCount)
        : null,
    seatsRemaining: Math.max(0, Math.round(item.seatsRemaining)),
    departureDate: null,
    source: "inquiry_snapshot",
  }
}

function mergeAndDedupeBackupVendors(
  liveOffers: ReadonlyArray<LiveBackupVendorOffer>,
  snapshotOffers: ReadonlyArray<LiveBackupVendorOffer>
): LiveBackupVendorOffer[] {
  const byKey = new Map<string, LiveBackupVendorOffer>()
  for (const offer of liveOffers) {
    const key =
      offer.departureId ??
      offer.ticketId ??
      `${offer.supplierId}:${offer.vendorExternalRef ?? ""}:${offer.rawOptionRef ?? ""}`
    byKey.set(key, offer)
  }

  for (const snap of snapshotOffers) {
    const exactMatchExists = Array.from(byKey.values()).some(
      (existing) =>
        existing.supplierId === snap.supplierId &&
        (existing.vendorExternalRef ?? "") === (snap.vendorExternalRef ?? "") &&
        (existing.rawOptionRef ?? "") === (snap.rawOptionRef ?? "")
    )
    if (!exactMatchExists) {
      const key = `snap:${snap.supplierId}:${snap.vendorExternalRef ?? ""}:${snap.rawOptionRef ?? ""}`
      if (!byKey.has(key)) {
        byKey.set(key, snap)
      }
    }
  }

  return sortBackupOffers(Array.from(byKey.values()))
}

function buildEmptyDriftReport(now: Date): ApplicationVendorDriftReport {
  return {
    hasDrift: false,
    requiresConfirmation: false,
    severity: "none",
    issues: [],
    snapshotTotalNetPkr: null,
    liveTotalNetPkr: null,
    netDeltaPkr: null,
    liveStatus: null,
    liveSeatsRemaining: null,
    evaluatedAtIso: now.toISOString(),
    backupVendors: [],
  }
}

/**
 * Evaluates live vendor pricing/availability drift for an application against current
 * `group_packages`, `group_departures`, `group_tickets`, `vendor_sync_items`, and competing
 * backup offers matching `canonicalFlightKey` / `canonicalTicketKey` (`Spec 0067`).
 * Strictly intended for server-side drift gating & `super_admin` inspection (`T-061`).
 */
export async function evaluateApplicationVendorDrift(
  dbOrTx: DbOrTx,
  applicationId: string,
  options?: { now?: Date }
): Promise<ApplicationVendorDriftReport> {
  const now = options?.now ?? new Date()
  const todayPkt = getPktTodayIso(now)

  const appRows = await dbOrTx
    .select({
      id: schema.applications.id,
      source: schema.applications.source,
      adults: schema.applications.adults,
      children: schema.applications.children,
      childrenWithoutBed: schema.applications.childrenWithoutBed,
      infants: schema.applications.infants,
      bedAndSeatCount: schema.applications.bedAndSeatCount,
      groupPackageId: schema.applications.groupPackageId,
      groupDepartureId: schema.applications.groupDepartureId,
      groupTicketId: schema.applications.groupTicketId,
      selectedRoomType: schema.applications.selectedRoomType,
      selectedHotelOptionCode: schema.applications.selectedHotelOptionCode,
      supplierId: schema.applications.supplierId,
      supplierNetCostPkr: schema.applications.supplierNetCostPkr,
      inquirySnapshotJson: schema.applications.inquirySnapshotJson,
      vendorExternalRefSnapshot: schema.applications.vendorExternalRefSnapshot,
      rawOptionRefSnapshot: schema.applications.rawOptionRefSnapshot,
    })
    .from(schema.applications)
    .where(eq(schema.applications.id, applicationId))
    .limit(1)

  const appRow = appRows.find((r) => r && r.id === applicationId)
  if (!appRow) {
    return buildEmptyDriftReport(now)
  }

  const snapshot = parseInquirySnapshotJsonb(appRow.inquirySnapshotJson)
  const bookingKind = deriveBookingKind(
    snapshot,
    appRow.source,
    Boolean(appRow.groupPackageId || appRow.groupDepartureId),
    Boolean(appRow.groupTicketId)
  )

  const pax = {
    adults: Math.max(1, Math.round(appRow.adults ?? 1)),
    childrenWithBed: Math.max(
      0,
      Math.round((appRow.children ?? 0) - (appRow.childrenWithoutBed ?? 0))
    ),
    childrenWithoutBed: Math.max(0, Math.round(appRow.childrenWithoutBed ?? 0)),
    infants: Math.max(0, Math.round(appRow.infants ?? 0)),
  }
  const seatsRequired = Math.max(
    0,
    Math.round(
      appRow.bedAndSeatCount ?? (appRow.adults ?? 1) + (appRow.children ?? 0)
    )
  )
  const roomType = (appRow.selectedRoomType ??
    snapshot?.pricing.selectedRoomType ??
    "quad") as InquirySnapshotPricing["selectedRoomType"]

  const selectedOptionRef =
    appRow.rawOptionRefSnapshot?.trim() ||
    appRow.selectedHotelOptionCode?.trim() ||
    snapshot?.vendor?.rawOptionRef?.trim() ||
    snapshot?.vendor?.optionCode?.trim() ||
    null

  const vendorExternalRefSnapshot =
    appRow.vendorExternalRefSnapshot?.trim() ||
    snapshot?.vendor?.vendorExternalRef?.trim() ||
    null

  const liveOffers: LiveBackupVendorOffer[] = []
  const supplierNameById = new Map<string, string>()

  if (bookingKind === "group_package" && (appRow.groupPackageId || appRow.groupDepartureId)) {
    const depRow = appRow.groupDepartureId
      ? (
          await dbOrTx
            .select({
              id: schema.groupDepartures.id,
              packageId: schema.groupDepartures.packageId,
              status: schema.groupDepartures.status,
              departureDate: schema.groupDepartures.departureDate,
              totalSeats: schema.groupDepartures.totalSeats,
              bookedSeats: schema.groupDepartures.bookedSeats,
              canonicalFlightKey: schema.groupDepartures.canonicalFlightKey,
              vendorExternalRef: schema.groupDepartures.vendorExternalRef,
            })
            .from(schema.groupDepartures)
            .where(eq(schema.groupDepartures.id, appRow.groupDepartureId))
            .limit(1)
        ).find((d) => d && d.id === appRow.groupDepartureId) ?? null
      : null

    const targetPackageId = appRow.groupPackageId ?? depRow?.packageId ?? null
    const pkgRow = targetPackageId
      ? (
          await dbOrTx
            .select({
              id: schema.groupPackages.id,
              isActive: schema.groupPackages.isActive,
              supplierId: schema.groupPackages.supplierId,
              vendorExternalRef: schema.groupPackages.vendorExternalRef,
              multiHotelOptions: schema.groupPackages.multiHotelOptions,
              netSharingPkr: schema.groupPackages.netSharingPkr,
              netQuintPkr: schema.groupPackages.netQuintPkr,
              netQuadPkr: schema.groupPackages.netQuadPkr,
              netTriplePkr: schema.groupPackages.netTriplePkr,
              netDoublePkr: schema.groupPackages.netDoublePkr,
              netChildWithoutBedPkr: schema.groupPackages.netChildWithoutBedPkr,
              netInfantPkr: schema.groupPackages.netInfantPkr,
            })
            .from(schema.groupPackages)
            .where(eq(schema.groupPackages.id, targetPackageId))
            .limit(1)
        ).find((p) => p && p.id === targetPackageId) ?? null
      : null

    const syncRows = targetPackageId
      ? (
          await dbOrTx
            .select({
              vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
              status: schema.vendorSyncItems.status,
              publishedPackageId: schema.vendorSyncItems.publishedPackageId,
              payloadJson: schema.vendorSyncItems.payloadJson,
            })
            .from(schema.vendorSyncItems)
            .where(
              and(
                eq(schema.vendorSyncItems.publishedPackageId, targetPackageId),
                eq(schema.vendorSyncItems.itemKind, "umrah_package")
              )
            )
            .limit(30)
        ).filter((r) => r && r.publishedPackageId === targetPackageId)
      : []

    const activeSyncRows = syncRows.filter(
      (r) => r.status === "published" || r.status === "staged"
    )
    const removedMatchingRef = Boolean(
      vendorExternalRefSnapshot &&
        syncRows.some(
          (r) =>
            r.vendorExternalRef === vendorExternalRefSnapshot &&
            r.status === "removed_upstream"
        )
    )

    let liveOptionMatched: boolean | null = null
    let liveRoomTierDropped = false
    let liveUnitNetPkr: number | null = pkgRow
      ? pickPackageNetByRoom(pkgRow, roomType)
      : null
    let liveCwbNetPkr: number | null = pkgRow?.netChildWithoutBedPkr ?? null
    let liveInfantNetPkr: number | null = pkgRow?.netInfantPkr ?? null

    const multiOptions = pkgRow
      ? parseMultiHotelOptionsJsonb(pkgRow.multiHotelOptions)
      : []
    const optionTargetLower = selectedOptionRef?.toLowerCase() ?? null

    if (optionTargetLower && pkgRow) {
      let found = false
      for (const syncRow of activeSyncRows) {
        const expanded = expandVendorPayloadHotelOptions(syncRow.payloadJson)
        for (let optIdx = 0; optIdx < expanded.length; optIdx++) {
          const opt = expanded[optIdx]!
          const rawRef = opt.optionRef.trim() || `opt-${optIdx}`
          const hashed = buildMatrixOptionCode(pkgRow.id, rawRef).toLowerCase()
          if (
            rawRef.toLowerCase() === optionTargetLower ||
            hashed === optionTargetLower ||
            opt.title.trim().toLowerCase() === optionTargetLower
          ) {
            found = true
            const candidateNet = pickExpandedNetByRoom(opt, roomType)
            // FLOW-07: Dropped room tier on a matched hotel option MUST NOT fall back to lead package net!
            if (typeof candidateNet === "number" && candidateNet > 0) {
              liveUnitNetPkr = candidateNet
            } else {
              liveUnitNetPkr = null
              liveRoomTierDropped = true
            }
            if (typeof opt.trueNetPkr.childWithoutBed === "number") {
              liveCwbNetPkr = opt.trueNetPkr.childWithoutBed
            }
            if (typeof opt.trueNetPkr.infant === "number") {
              liveInfantNetPkr = opt.trueNetPkr.infant
            }
            break
          }
        }
        if (found) break
      }

      if (!found && multiOptions.length > 0) {
        const multiHit = multiOptions.find(
          (opt, idx) =>
            opt.pkgCode.trim().toLowerCase() === optionTargetLower ||
            (opt.vendorExternalRef ?? "").trim().toLowerCase() ===
              optionTargetLower ||
            opt.label.trim().toLowerCase() === optionTargetLower ||
            buildMatrixOptionCode(pkgRow.id, opt.pkgCode.trim()).toLowerCase() ===
              optionTargetLower ||
            buildMatrixOptionCode(pkgRow.id, `multi-${idx}`).toLowerCase() ===
              optionTargetLower
        )
        if (multiHit) {
          found = true
          const candidateNet = pickMultiOptionNetByRoom(multiHit, roomType)
          if (typeof candidateNet === "number" && candidateNet > 0) {
            liveUnitNetPkr = candidateNet
          } else {
            const retailForTier =
              roomType === "sharing"
                ? multiHit.sharingPricePkr
                : roomType === "quint"
                  ? (multiHit.quintPricePkr ?? 0)
                  : roomType === "triple"
                    ? multiHit.triplePricePkr
                    : roomType === "double"
                      ? multiHit.doublePricePkr
                      : multiHit.quadPricePkr
            liveUnitNetPkr = null
            if (retailForTier <= 0) {
              liveRoomTierDropped = true
            }
          }
          if (typeof multiHit.netChildWithoutBedPkr === "number") {
            liveCwbNetPkr = multiHit.netChildWithoutBedPkr
          }
          if (typeof multiHit.netInfantPkr === "number") {
            liveInfantNetPkr = multiHit.netInfantPkr
          }
        }
      }

      if (!found) {
        const pkgRefLower = (pkgRow.vendorExternalRef ?? "").trim().toLowerCase()
        const depRefLower = (depRow?.vendorExternalRef ?? "").trim().toLowerCase()
        if (
          (pkgRefLower && pkgRefLower === optionTargetLower) ||
          (depRefLower && depRefLower === optionTargetLower)
        ) {
          found = !removedMatchingRef
        }
      }

      if (activeSyncRows.length > 0 || multiOptions.length > 0) {
        liveOptionMatched = found
      } else if (syncRows.length > 0 && removedMatchingRef) {
        liveOptionMatched = false
      }
    } else if (removedMatchingRef) {
      liveOptionMatched = false
    }

    const canonicalFlightKey =
      depRow?.canonicalFlightKey?.trim() ||
      snapshot?.flight?.canonicalFlightKey?.trim() ||
      null

    if (canonicalFlightKey) {
      const competingDeps = (
        await dbOrTx
          .select({
            id: schema.groupDepartures.id,
            packageId: schema.groupDepartures.packageId,
            canonicalFlightKey: schema.groupDepartures.canonicalFlightKey,
            status: schema.groupDepartures.status,
            departureDate: schema.groupDepartures.departureDate,
            totalSeats: schema.groupDepartures.totalSeats,
            bookedSeats: schema.groupDepartures.bookedSeats,
            vendorExternalRef: schema.groupDepartures.vendorExternalRef,
            sharingPriceOverridePkr:
              schema.groupDepartures.sharingPriceOverridePkr,
            quintPriceOverridePkr: schema.groupDepartures.quintPriceOverridePkr,
            quadPriceOverridePkr: schema.groupDepartures.quadPriceOverridePkr,
            triplePriceOverridePkr:
              schema.groupDepartures.triplePriceOverridePkr,
            doublePriceOverridePkr:
              schema.groupDepartures.doublePriceOverridePkr,
          })
          .from(schema.groupDepartures)
          .where(
            and(
              eq(schema.groupDepartures.canonicalFlightKey, canonicalFlightKey),
              depRow
                ? ne(schema.groupDepartures.id, depRow.id)
                : targetPackageId
                  ? ne(schema.groupDepartures.packageId, targetPackageId)
                  : undefined,
              inArray(schema.groupDepartures.status, ["open", "filling_fast"]),
              gte(schema.groupDepartures.departureDate, todayPkt),
              sql`${schema.groupDepartures.totalSeats} > ${schema.groupDepartures.bookedSeats}`
            )
          )
          .orderBy(
            asc(schema.groupDepartures.departureDate),
            asc(schema.groupDepartures.id)
          )
          .limit(50)
      ).filter(
        (d) =>
          d &&
          d.id !== depRow?.id &&
          (d.status === "open" || d.status === "filling_fast") &&
          d.departureDate >= todayPkt &&
          d.totalSeats - d.bookedSeats > 0
      )

      const compPkgIds = Array.from(new Set(competingDeps.map((d) => d.packageId)))
      if (compPkgIds.length > 0) {
        const compPkgs = (
          await dbOrTx
            .select({
              id: schema.groupPackages.id,
              supplierId: schema.groupPackages.supplierId,
              vendorExternalRef: schema.groupPackages.vendorExternalRef,
              isActive: schema.groupPackages.isActive,
              sharingPricePkr: schema.groupPackages.sharingPricePkr,
              quintPricePkr: schema.groupPackages.quintPricePkr,
              quadPricePkr: schema.groupPackages.quadPricePkr,
              triplePricePkr: schema.groupPackages.triplePricePkr,
              doublePricePkr: schema.groupPackages.doublePricePkr,
              netSharingPkr: schema.groupPackages.netSharingPkr,
              netQuintPkr: schema.groupPackages.netQuintPkr,
              netQuadPkr: schema.groupPackages.netQuadPkr,
              netTriplePkr: schema.groupPackages.netTriplePkr,
              netDoublePkr: schema.groupPackages.netDoublePkr,
              netChildWithoutBedPkr: schema.groupPackages.netChildWithoutBedPkr,
              netInfantPkr: schema.groupPackages.netInfantPkr,
            })
            .from(schema.groupPackages)
            .where(inArray(schema.groupPackages.id, compPkgIds))
        ).filter((p) => p && p.isActive && typeof p.supplierId === "string")

        const supIds = Array.from(
          new Set([
            ...compPkgs
              .map((p) => p.supplierId)
              .filter((id): id is string => Boolean(id)),
            ...(snapshot?.backupVendors ?? []).map((b) => b.supplierId),
          ])
        )
        const supRows =
          supIds.length > 0
            ? (
                await dbOrTx
                  .select({
                    id: schema.suppliers.id,
                    name: schema.suppliers.name,
                    slug: schema.suppliers.slug,
                    supplierTier: schema.suppliers.supplierTier,
                    isActive: schema.suppliers.isActive,
                  })
                  .from(schema.suppliers)
                  .where(inArray(schema.suppliers.id, supIds))
              ).filter((s) => s && typeof s.id === "string")
            : []

        const pkgById = new Map(compPkgs.map((p) => [p.id, p]))
        const supById = new Map(supRows.map((s) => [s.id, s]))
        for (const s of supRows) {
          supplierNameById.set(s.id, s.name)
        }

        for (const dep of competingDeps) {
          const compPkg = pkgById.get(dep.packageId)
          if (!compPkg || !compPkg.supplierId) continue
          const compSup = supById.get(compPkg.supplierId)
          if (!compSup || compSup.isActive === false) continue
          const unitNet = pickPackageNetByRoom(compPkg, roomType)
          const unitRetail = pickPackageRetailByRoom(compPkg, dep, roomType)
          liveOffers.push({
            supplierId: compSup.id,
            supplierName: compSup.name,
            vendorKey: compSup.slug,
            supplierTier: normalizeOfferTier(compSup.supplierTier),
            kind: "group_package",
            packageId: compPkg.id,
            departureId: dep.id,
            ticketId: null,
            optionCode: null,
            vendorExternalRef: compPkg.vendorExternalRef ?? dep.vendorExternalRef,
            rawOptionRef: null,
            unitNetPkr: unitNet,
            unitRetailPkr: unitRetail,
            totalNetPkr: computePackageLiveTotalNetPkr({
              unitNetPkr: unitNet,
              cwbNetPkr: compPkg.netChildWithoutBedPkr,
              infantNetPkr: compPkg.netInfantPkr,
              pax,
            }),
            seatsRemaining: Math.max(0, dep.totalSeats - dep.bookedSeats),
            departureDate: dep.departureDate,
            source: "live_db",
          })
        }
      }
    }

    const snapSupIds = (snapshot?.backupVendors ?? [])
      .map((b) => b.supplierId)
      .filter((id) => !supplierNameById.has(id))
    if (snapSupIds.length > 0) {
      const snapSups = (
        await dbOrTx
          .select({
            id: schema.suppliers.id,
            name: schema.suppliers.name,
          })
          .from(schema.suppliers)
          .where(inArray(schema.suppliers.id, Array.from(new Set(snapSupIds))))
      ).filter((s) => s && typeof s.id === "string")
      for (const s of snapSups) {
        supplierNameById.set(s.id, s.name)
      }
    }

    const snapOffers = (snapshot?.backupVendors ?? []).map((b) =>
      mapSnapshotBackupVendor(
        b,
        "group_package",
        supplierNameById,
        pax.adults + pax.childrenWithBed
      )
    )

    const snapshotInfantNetBaseline =
      typeof snapshot?.pricing.infantNetPkr === "number" &&
      snapshot.pricing.infantNetPkr > 0
        ? snapshot.pricing.infantNetPkr
        : typeof snapshot?.pricing.infantRetailPkr === "number" &&
            snapshot.pricing.infantRetailPkr > 0
          ? snapshot.pricing.infantRetailPkr
          : null

    return evaluateApplicationVendorDriftPure({
      bookingKind,
      seatsRequired,
      pax,
      selectedRoomType: roomType,
      snapshotTotalNetPkr: snapshot?.pricing.totalNetPkr ?? null,
      snapshotInfantNetPkr: snapshotInfantNetBaseline,
      recordedSupplierNetCostPkr: appRow.supplierNetCostPkr ?? null,
      selectedOptionRef,
      vendorExternalRefSnapshot,
      packageState: pkgRow
        ? {
            id: pkgRow.id,
            isActive: pkgRow.isActive,
            vendorExternalRef: pkgRow.vendorExternalRef,
            liveOptionMatched,
            liveOptionRemovedUpstream: removedMatchingRef,
            liveRoomTierDropped,
            liveUnitNetPkr,
            liveCwbNetPkr,
            liveInfantNetPkr,
          }
        : null,
      departureState: depRow
        ? {
            id: depRow.id,
            status: depRow.status,
            departureDate: depRow.departureDate,
            totalSeats: depRow.totalSeats,
            bookedSeats: depRow.bookedSeats,
          }
        : null,
      backupVendors: mergeAndDedupeBackupVendors(liveOffers, snapOffers),
      todayPktIso: todayPkt,
      now,
    })
  }

  if (bookingKind === "group_ticket" && appRow.groupTicketId) {
    const ticketRow = (
      await dbOrTx
        .select({
          id: schema.groupTickets.id,
          isActive: schema.groupTickets.isActive,
          status: schema.groupTickets.status,
          outboundDate: schema.groupTickets.outboundDate,
          totalSeats: schema.groupTickets.totalSeats,
          bookedSeats: schema.groupTickets.bookedSeats,
          allowsChildren: schema.groupTickets.allowsChildren,
          allowsInfants: schema.groupTickets.allowsInfants,
          supplierId: schema.groupTickets.supplierId,
          vendorExternalRef: schema.groupTickets.vendorExternalRef,
          canonicalTicketKey: schema.groupTickets.canonicalTicketKey,
          ticketCode: schema.groupTickets.ticketCode,
          adultPricePkr: schema.groupTickets.adultPricePkr,
          netAdultPkr: schema.groupTickets.netAdultPkr,
          netChildPkr: schema.groupTickets.netChildPkr,
          netInfantPkr: schema.groupTickets.netInfantPkr,
        })
        .from(schema.groupTickets)
        .where(eq(schema.groupTickets.id, appRow.groupTicketId))
        .limit(1)
    ).find((t) => t && t.id === appRow.groupTicketId) ?? null

    const ticketSyncRows = (
      await dbOrTx
        .select({
          vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
          status: schema.vendorSyncItems.status,
          publishedTicketId: schema.vendorSyncItems.publishedTicketId,
        })
        .from(schema.vendorSyncItems)
        .where(
          and(
            eq(schema.vendorSyncItems.publishedTicketId, appRow.groupTicketId),
            eq(schema.vendorSyncItems.itemKind, "group_ticket")
          )
        )
        .limit(10)
    ).filter((r) => r && r.publishedTicketId === appRow.groupTicketId)

    const ticketRemovedUpstream =
      ticketSyncRows.length > 0 &&
      ticketSyncRows.every((r) => r.status === "removed_upstream")

    const canonicalTicketKey =
      ticketRow?.canonicalTicketKey?.trim() ||
      snapshot?.flight?.canonicalFlightKey?.trim() ||
      null

    if (canonicalTicketKey) {
      const competingTickets = (
        await dbOrTx
          .select({
            id: schema.groupTickets.id,
            supplierId: schema.groupTickets.supplierId,
            vendorExternalRef: schema.groupTickets.vendorExternalRef,
            ticketCode: schema.groupTickets.ticketCode,
            canonicalTicketKey: schema.groupTickets.canonicalTicketKey,
            isActive: schema.groupTickets.isActive,
            status: schema.groupTickets.status,
            outboundDate: schema.groupTickets.outboundDate,
            totalSeats: schema.groupTickets.totalSeats,
            bookedSeats: schema.groupTickets.bookedSeats,
            allowsChildren: schema.groupTickets.allowsChildren,
            allowsInfants: schema.groupTickets.allowsInfants,
            adultPricePkr: schema.groupTickets.adultPricePkr,
            netAdultPkr: schema.groupTickets.netAdultPkr,
            netChildPkr: schema.groupTickets.netChildPkr,
            netInfantPkr: schema.groupTickets.netInfantPkr,
          })
          .from(schema.groupTickets)
          .where(
            and(
              eq(schema.groupTickets.canonicalTicketKey, canonicalTicketKey),
              ne(schema.groupTickets.id, appRow.groupTicketId),
              eq(schema.groupTickets.isActive, true),
              inArray(schema.groupTickets.status, ["open", "filling_fast"]),
              gte(schema.groupTickets.outboundDate, todayPkt),
              sql`${schema.groupTickets.totalSeats} > ${schema.groupTickets.bookedSeats}`
            )
          )
          .orderBy(
            asc(schema.groupTickets.netAdultPkr),
            asc(schema.groupTickets.outboundDate),
            asc(schema.groupTickets.id)
          )
          .limit(50)
      ).filter(
        (t) =>
          t &&
          t.id !== appRow.groupTicketId &&
          t.isActive &&
          (t.status === "open" || t.status === "filling_fast") &&
          t.outboundDate >= todayPkt &&
          t.totalSeats - t.bookedSeats > 0 &&
          typeof t.supplierId === "string"
      )

      const supIds = Array.from(
        new Set([
          ...competingTickets
            .map((t) => t.supplierId)
            .filter((id): id is string => Boolean(id)),
          ...(snapshot?.backupVendors ?? []).map((b) => b.supplierId),
        ])
      )
      const supRows =
        supIds.length > 0
          ? (
              await dbOrTx
                .select({
                  id: schema.suppliers.id,
                  name: schema.suppliers.name,
                  slug: schema.suppliers.slug,
                  supplierTier: schema.suppliers.supplierTier,
                  isActive: schema.suppliers.isActive,
                })
                .from(schema.suppliers)
                .where(inArray(schema.suppliers.id, supIds))
            ).filter((s) => s && typeof s.id === "string")
          : []

      const supById = new Map(supRows.map((s) => [s.id, s]))
      for (const s of supRows) {
        supplierNameById.set(s.id, s.name)
      }

      const ticketChildrenCount = pax.childrenWithBed + pax.childrenWithoutBed
      for (const ct of competingTickets) {
        if (!ct.supplierId) continue
        if (ticketChildrenCount > 0 && ct.allowsChildren === false) continue
        if (pax.infants > 0 && ct.allowsInfants === false) continue
        const compSup = supById.get(ct.supplierId)
        if (!compSup || compSup.isActive === false) continue
        liveOffers.push({
          supplierId: compSup.id,
          supplierName: compSup.name,
          vendorKey: compSup.slug,
          supplierTier: normalizeOfferTier(compSup.supplierTier),
          kind: "group_ticket",
          packageId: null,
          departureId: null,
          ticketId: ct.id,
          optionCode: ct.ticketCode,
          vendorExternalRef: ct.vendorExternalRef,
          rawOptionRef: ct.ticketCode,
          unitNetPkr: ct.netAdultPkr ?? null,
          unitRetailPkr: ct.adultPricePkr ?? null,
          totalNetPkr: computeTicketLiveTotalNetPkr({
            adultNetPkr: ct.netAdultPkr,
            childNetPkr: ct.netChildPkr,
            infantNetPkr: ct.netInfantPkr,
            pax,
          }),
          seatsRemaining: Math.max(0, ct.totalSeats - ct.bookedSeats),
          departureDate: ct.outboundDate,
          source: "live_db",
        })
      }
    }

    const snapSupIds = (snapshot?.backupVendors ?? [])
      .map((b) => b.supplierId)
      .filter((id) => !supplierNameById.has(id))
    if (snapSupIds.length > 0) {
      const snapSups = (
        await dbOrTx
          .select({
            id: schema.suppliers.id,
            name: schema.suppliers.name,
          })
          .from(schema.suppliers)
          .where(inArray(schema.suppliers.id, Array.from(new Set(snapSupIds))))
      ).filter((s) => s && typeof s.id === "string")
      for (const s of snapSups) {
        supplierNameById.set(s.id, s.name)
      }
    }

    const snapOffers = (snapshot?.backupVendors ?? []).map((b) =>
      mapSnapshotBackupVendor(
        b,
        "group_ticket",
        supplierNameById,
        pax.adults + pax.childrenWithBed + pax.childrenWithoutBed
      )
    )

    const ticketSnapshotInfantNetBaseline =
      typeof snapshot?.pricing.infantNetPkr === "number" &&
      snapshot.pricing.infantNetPkr > 0
        ? snapshot.pricing.infantNetPkr
        : typeof snapshot?.pricing.infantRetailPkr === "number" &&
            snapshot.pricing.infantRetailPkr > 0
          ? snapshot.pricing.infantRetailPkr
          : null

    return evaluateApplicationVendorDriftPure({
      bookingKind,
      seatsRequired,
      pax,
      selectedRoomType: null,
      snapshotTotalNetPkr: snapshot?.pricing.totalNetPkr ?? null,
      snapshotInfantNetPkr: ticketSnapshotInfantNetBaseline,
      recordedSupplierNetCostPkr: appRow.supplierNetCostPkr ?? null,
      selectedOptionRef,
      vendorExternalRefSnapshot,
      ticketState: ticketRow
        ? {
            id: ticketRow.id,
            isActive: ticketRow.isActive,
            status: ticketRow.status,
            outboundDate: ticketRow.outboundDate,
            totalSeats: ticketRow.totalSeats,
            bookedSeats: ticketRow.bookedSeats,
            allowsChildren: ticketRow.allowsChildren !== false,
            allowsInfants: ticketRow.allowsInfants !== false,
            liveOptionRemovedUpstream: ticketRemovedUpstream,
            liveAdultNetPkr: ticketRow.netAdultPkr,
            liveChildNetPkr: ticketRow.netChildPkr,
            liveInfantNetPkr: ticketRow.netInfantPkr,
          }
        : null,
      backupVendors: mergeAndDedupeBackupVendors(liveOffers, snapOffers),
      todayPktIso: todayPkt,
      now,
    })
  }

  return evaluateApplicationVendorDriftPure({
    bookingKind,
    seatsRequired,
    pax,
    selectedRoomType: roomType,
    snapshotTotalNetPkr: snapshot?.pricing.totalNetPkr ?? null,
    recordedSupplierNetCostPkr: appRow.supplierNetCostPkr ?? null,
    selectedOptionRef,
    vendorExternalRefSnapshot,
    backupVendors: [],
    todayPktIso: todayPkt,
    now,
  })
}
