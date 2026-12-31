import { createHash, timingSafeEqual } from "node:crypto"
import { eq } from "drizzle-orm"
import QRCode from "qrcode"
import {
  PREPAID_ISSUANCE_HOLD_HEADING,
  PREPAID_ISSUANCE_HOLD_MESSAGE,
  requiresSupplierPnrVoucherGate,
} from "@/components/admin/applications/voucher-gate"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  type FlightSegmentsJson,
  type InquirySnapshot,
  type InquirySnapshotLandOnly,
} from "@/db/schema/jsonb-parsers"
import { getCompanyInfo, type CompanyInfo } from "@/lib/company-info"
import { sanitizeInquirySnapshotForRole } from "@/lib/domain/inquiry-snapshot"
import { summarizeLedgerEntries } from "@/lib/domain/payment-ledger"
import {
  resolveGroupBookingItineraryWithSync,
  type ResolvedGroupBookingItinerary,
} from "@/lib/domain/voucher-itinerary"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"

export interface QrMatrixSvgSpec {
  viewBoxSize: number
  pathData: string
}

export function buildQrSvgPath(url: string): QrMatrixSvgSpec {
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" })
  const margin = 2
  const size = qr.modules.size
  const viewBoxSize = size + margin * 2
  const parts: string[] = []

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.modules.get(row, col)) {
        parts.push(`M${col + margin} ${row + margin}h1v1h-1z`)
      }
    }
  }

  return {
    viewBoxSize,
    pathData: parts.join(""),
  }
}

function tokensMatchConstantTime(
  provided: string,
  stored: string | null | undefined
): boolean {
  const d1 = createHash("sha256")
    .update(`provided:${provided}`, "utf8")
    .digest()
  const d2 = createHash("sha256")
    .update(stored ? `provided:${stored}` : "empty:stored", "utf8")
    .digest()
  const equal = timingSafeEqual(d1, d2)
  return Boolean(stored && equal)
}

export type PublicVoucherResolution =
  | {
      allowed: false
      httpStatus: 404
      reason: "invalid_token"
    }
  | {
      allowed: false
      httpStatus: 403
      reason: "unapproved" | "awaiting_deposit"
      referenceNumber: string
      companyInfo: CompanyInfo
    }
  | {
      allowed: false
      httpStatus: 200
      reason: "awaiting_supplier_issuance"
      referenceNumber: string
      customerName: string
      paymentBanner: "PAID IN FULL" | "DEPOSIT VERIFIED — BALANCE DUE"
      grandTotalPkr: number
      amountPaidPkr: number
      balanceDuePkr: number
      companyInfo: CompanyInfo
      issuanceHoldHeading: string
      issuanceHoldMessage: string
    }
  | {
      allowed: true
      httpStatus: 200
      paymentBanner: "PAID IN FULL" | "DEPOSIT VERIFIED — BALANCE DUE"
      balanceDuePkr: number
      amountPaidPkr: number
      grandTotalPkr: number
      paymentStatus: "paid_in_full" | "deposit_paid"
      qrSpec: QrMatrixSvgSpec
      verificationUrl: string
      companyInfo: CompanyInfo
      legalEntityName: string
      licenses: {
        dtsLicense: string | null
        moraLicense: string | null
        iataCode: string | null
        ntnNumber: string | null
      }
      application: {
        referenceNumber: string
        source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
        customerName: string
        customerCity: string
        adults: number
        children: number
        childrenWithoutBed: number
        infants: number
        totalPassportCount: number
        bedAndSeatCount: number
        packageMode: "with_flight" | "land_only" | null
        landOnly: InquirySnapshotLandOnly | null
        includeVisa: boolean
        includeFlights: boolean
        includeHotels: boolean
        includeTransport: boolean
        includeZiyarat: boolean
        ksaArrivalDate: string | null
        ksaDepartureDate: string | null
        entryAirport: "JED" | "MED" | null
        exitAirport: "JED" | "MED" | null
        calculatedVisaTier: "short_term" | "long_term" | null
        decisionAt: Date | null
        departureCityLabel: string | null
        airlineLabel: string | null
        groupPackageTitle: string | null
        groupDepartureCode: string | null
        selectedRoomType: "sharing" | "quint" | "double" | "triple" | "quad" | null
        selectedHotelOptionCode: string | null
        inquirySnapshot: InquirySnapshot | null
        groupItinerary: ResolvedGroupBookingItinerary
        groupTicket: {
          ticketCode: string
          sector: string
          airlineName: string
          outboundFlightNumber: string
          outboundDate: string
          outboundTime: string | null
          returnFlightNumber: string | null
          returnDate: string | null
          returnTime: string | null
          baggageAllowance: string | null
          mealIncluded: boolean | null
          isRoundTrip: boolean
          isDirect: boolean
          stopsCount: number
          viaAirportCode: string | null
          segments: FlightSegmentsJson | null
        } | null
        hotelStays: Array<{
          stayOrder: number
          city: "makkah" | "madinah"
          hotelName: string
          starRating: number | null
          distanceLabel: string | null
          nights: number
          checkInDate: string
          checkOutDate: string
          roomCategory: "shared" | "private"
          mealPlan: string
        }>
        transportSegments: Array<{
          segmentOrder: number
          sectorLabel: string
          vehicleName: string
          serviceType: "private" | "shared"
          vehicleQuantity: number
          scheduledDate: string | null
          pickupTime: string | null
        }>
        ziyaratPlaceNames: string[]
      }
    }

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/

/**
 * Resolves and strictly gates a public capability-signed confirmation voucher (`T-017`, `OD-04`, `OD-12`).
 * - Returns `404` when `token` is malformed, unknown, or fails constant-time comparison.
 * - Returns `403` when `application.status !== "approved"`, `verifiedLedgerPaid <= 0`, OR
 *   `application.paymentStatus` is neither `"deposit_paid"` nor `"paid_in_full"`.
 * - Never inflates `recordedPaid` with `depositRequiredPkr` and hydrates Group Package hotels/flights cleanly.
 */
export async function resolvePublicVoucherByToken(
  rawToken: string
): Promise<PublicVoucherResolution> {
  const token = typeof rawToken === "string" ? rawToken.trim() : ""
  if (!TOKEN_PATTERN.test(token)) {
    tokensMatchConstantTime(token, null)
    return {
      allowed: false,
      httpStatus: 404,
      reason: "invalid_token",
    }
  }

  const [app, settingsRows] = await Promise.all([
    db.query.applications.findFirst({
      where: eq(schema.applications.voucherToken, token),
      with: {
        hotelStays: {
          with: { hotel: true },
          orderBy: (stays, { asc }) => [asc(stays.stayOrder)],
        },
        transportSegments: {
          with: { sector: true, vehicle: true },
          orderBy: (segs, { asc }) => [asc(segs.segmentOrder)],
        },
        departureCity: true,
        preferredAirline: true,
        packageOption: {
          with: {
            stayLegs: {
              orderBy: (legs, { asc }) => [asc(legs.legOrder)],
            },
          },
        },
        flightGroup: {
          with: {
            departureCity: true,
            airline: true,
          },
        },
        groupTicket: true,
        supplier: true,
      },
    }),
    db.select().from(schema.agencySettings).limit(1),
  ])

  if (!app || !tokensMatchConstantTime(token, app.voucherToken)) {
    return {
      allowed: false,
      httpStatus: 404,
      reason: "invalid_token",
    }
  }

  const settings = settingsRows[0] ?? null
  const companyInfo = getCompanyInfo(settings)

  if (app.status !== "approved") {
    return {
      allowed: false,
      httpStatus: 403,
      reason: "unapproved",
      referenceNumber: app.referenceNumber,
      companyInfo,
    }
  }

  const paymentRows = await db
    .select({
      amountPkr: schema.applicationPayments.amountPkr,
      entryType: schema.applicationPayments.entryType,
      verifiedAt: schema.applicationPayments.verifiedAt,
      voidedAt: schema.applicationPayments.voidedAt,
    })
    .from(schema.applicationPayments)
    .where(eq(schema.applicationPayments.applicationId, app.id))

  const verifiedLedgerPaid = summarizeLedgerEntries(paymentRows).netVerifiedPaidPkr
  const grandTotalPkr = Math.max(0, Math.floor(Number(app.agreedTotalPkr ?? 0)))
  const rawSnapshot = parseInquirySnapshotJsonb(app.inquirySnapshotJson)
  const paymentStatusStr = String(app.paymentStatus ?? "")
  const paymentUnlocked =
    (paymentStatusStr === "deposit_paid" ||
      paymentStatusStr === "paid_in_full") &&
    verifiedLedgerPaid > 0

  if (!paymentUnlocked) {
    return {
      allowed: false,
      httpStatus: 403,
      reason: "awaiting_deposit",
      referenceNumber: app.referenceNumber,
      companyInfo,
    }
  }

  const requiresIssuanceHold = requiresSupplierPnrVoucherGate({
    seatFulfillmentMode:
      app.supplier?.seatFulfillmentMode ??
      rawSnapshot?.vendor?.fulfillmentPolicy?.seatFulfillmentMode ??
      null,
    bankSettlementReady:
      app.supplier?.bankSettlementReady ??
      rawSnapshot?.vendor?.fulfillmentPolicy?.bankSettlementReady ??
      null,
  })
  const hasSupplierPnr = Boolean((app.supplierPnr ?? "").trim())
  const earlyUnlockedOverride =
    rawSnapshot?.voucherOverride?.earlyUnlocked === true

  if (requiresIssuanceHold && !hasSupplierPnr && !earlyUnlockedOverride) {
    const amountPaidPkr = Math.min(grandTotalPkr, verifiedLedgerPaid)
    const balanceDuePkr = Math.max(0, grandTotalPkr - amountPaidPkr)
    const settledInFull =
      paymentStatusStr === "paid_in_full" && balanceDuePkr === 0
    return {
      allowed: false,
      httpStatus: 200,
      reason: "awaiting_supplier_issuance",
      referenceNumber: app.referenceNumber,
      customerName: app.customerName,
      paymentBanner: settledInFull
        ? "PAID IN FULL"
        : "DEPOSIT VERIFIED — BALANCE DUE",
      grandTotalPkr,
      amountPaidPkr,
      balanceDuePkr,
      companyInfo,
      issuanceHoldHeading: PREPAID_ISSUANCE_HOLD_HEADING,
      issuanceHoldMessage: PREPAID_ISSUANCE_HOLD_MESSAGE,
    }
  }

  const publicSnapshot = sanitizeInquirySnapshotForRole(rawSnapshot, "public")

  const [ziyaratPlaceNames, groupItinerary] = await Promise.all([
    (async () => {
      if (!app.includeZiyarat || !app.selectedZiyaratPlaceIds?.length) {
        return []
      }
      const allPlaces = await db.select().from(schema.ziyaratPlaces)
      const selectedSet = new Set(app.selectedZiyaratPlaceIds)
      return allPlaces
        .filter((p) => selectedSet.has(p.id))
        .map((p) => `${p.name} (${p.city === "makkah" ? "Makkah" : "Madinah"})`)
    })(),
    resolveGroupBookingItineraryWithSync({
      inquirySnapshotJson: publicSnapshot,
      groupPackage: app.packageOption
        ? {
            id: app.packageOption.id,
            title: app.packageOption.title,
            packageMode: app.flightGroup?.packageMode ?? null,
            makkahNights: app.packageOption.totalMakkahNights,
            madinahNights: app.packageOption.totalMadinahNights,
            stayLegs: app.packageOption.stayLegs,
            airline: app.flightGroup?.airline
              ? {
                  name: app.flightGroup.airline.name,
                  iataCode: app.flightGroup.airline.iataCode,
                }
              : app.flightGroup?.airlineNameSnapshot
                ? { name: app.flightGroup.airlineNameSnapshot }
                : null,
          }
        : null,
      selectedHotelOptionCode: app.selectedHotelOptionCode,
      selectedRoomType: app.selectedRoomType,
      groupDeparture: app.flightGroup
        ? {
            batchCode: app.flightGroup.batchCode,
            departureDate: app.flightGroup.departureDate,
            returnDate: app.flightGroup.returnDate,
            arrivalAirportCode: app.flightGroup.arrivalAirportCode,
            outboundFlightNumber: app.flightGroup.outboundFlightNo,
            returnFlightNumber: app.flightGroup.returnFlightNo,
            flightScheduleSummary: null,
            routingNote:
              !app.flightGroup.isDirect && app.flightGroup.viaAirportCode
                ? `1-Stop via ${app.flightGroup.viaAirportCode}`
                : null,
            baggageAllowance: app.flightGroup.baggageLabel,
            isDirect: app.flightGroup.isDirect,
            stopsCount: app.flightGroup.stopsCount,
            viaAirportCode: app.flightGroup.viaAirportCode,
            segmentsJson: app.flightGroup.segmentsJson,
            departureCity: app.flightGroup.departureCity
              ? {
                  cityName: app.flightGroup.departureCity.cityName,
                  airportCode: app.flightGroup.departureCity.airportCode,
                }
              : null,
          }
        : null,
      groupTicket: app.groupTicket,
      customerPriceNotes: app.customerPriceNotes,
      departureCity: app.departureCity,
      preferredAirline: app.preferredAirline,
    }),
  ])

  const appBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://alramlahtravels.com"
  ).replace(/\/+$/, "")
  const verificationUrl = `${appBaseUrl}/voucher/${encodeURIComponent(token)}`
  const qrSpec = buildQrSvgPath(verificationUrl)

  const amountPaidPkr = Math.min(grandTotalPkr, verifiedLedgerPaid)
  const balanceDuePkr = Math.max(0, grandTotalPkr - amountPaidPkr)
  const isPaidInFull =
    paymentStatusStr === "paid_in_full" && balanceDuePkr === 0
  const paymentBanner = isPaidInFull
    ? ("PAID IN FULL" as const)
    : ("DEPOSIT VERIFIED — BALANCE DUE" as const)
  const resolvedPackageMode: "with_flight" | "land_only" | null =
    groupItinerary.packageMode ??
    publicSnapshot?.packageMode ??
    app.flightGroup?.packageMode ??
    null
  const resolvedLandOnly =
    groupItinerary.landOnly ?? publicSnapshot?.landOnly ?? null

  return {
    allowed: true,
    httpStatus: 200,
    paymentBanner,
    balanceDuePkr,
    amountPaidPkr,
    grandTotalPkr,
    paymentStatus: isPaidInFull ? "paid_in_full" : "deposit_paid",
    qrSpec,
    verificationUrl,
    companyInfo,
    legalEntityName: settings?.legalEntityName?.trim() || companyInfo.agencyName,
    licenses: {
      dtsLicense: settings?.dtsLicense?.trim() || null,
      moraLicense: settings?.moraLicense?.trim() || null,
      iataCode: settings?.iataCode?.trim() || null,
      ntnNumber: settings?.ntnNumber?.trim() || null,
    },
    application: {
      referenceNumber: app.referenceNumber,
      source: app.source,
      customerName: app.customerName,
      customerCity: app.customerCity,
      adults: app.adults,
      children: app.children,
      childrenWithoutBed: app.childrenWithoutBed ?? 0,
      infants: app.infants,
      totalPassportCount: app.totalPassportCount,
      bedAndSeatCount: app.bedAndSeatCount,
      packageMode: resolvedPackageMode,
      landOnly: resolvedLandOnly,
      includeVisa: app.includeVisa,
      includeFlights: app.includeFlights,
      includeHotels: app.includeHotels,
      includeTransport: app.includeTransport,
      includeZiyarat: app.includeZiyarat,
      ksaArrivalDate:
        resolvedPackageMode === "land_only"
          ? (resolvedLandOnly?.preferredArrivalDate ?? app.ksaArrivalDate ?? null)
          : groupItinerary.resolutionTier === "snapshot" &&
              groupItinerary.flight?.departureDate
            ? groupItinerary.flight.departureDate
            : (app.ksaArrivalDate ?? groupItinerary.flight?.departureDate ?? null),
      ksaDepartureDate:
        resolvedPackageMode === "land_only"
          ? (resolvedLandOnly?.calculatedDepartureDate ??
              app.ksaDepartureDate ??
              null)
          : groupItinerary.resolutionTier === "snapshot" &&
              groupItinerary.flight?.returnDate
            ? groupItinerary.flight.returnDate
            : (app.ksaDepartureDate ?? groupItinerary.flight?.returnDate ?? null),
      entryAirport:
        app.entryAirport === "JED" || app.entryAirport === "MED"
          ? app.entryAirport
          : null,
      exitAirport:
        app.exitAirport === "JED" || app.exitAirport === "MED"
          ? app.exitAirport
          : null,
      calculatedVisaTier: app.calculatedVisaTier,
      decisionAt: app.decisionAt,
      departureCityLabel:
        groupItinerary.resolutionTier === "snapshot" &&
        groupItinerary.flight?.departureCityLabel
          ? groupItinerary.flight.departureCityLabel
          : app.departureCity
            ? `${app.departureCity.cityName} (${app.departureCity.airportCode})`
            : (groupItinerary.flight?.departureCityLabel ?? null),
      airlineLabel:
        groupItinerary.resolutionTier === "snapshot" &&
        groupItinerary.flight?.airlineLabel
          ? groupItinerary.flight.airlineLabel
          : app.preferredAirline
            ? `${app.preferredAirline.name} (${app.preferredAirline.iataCode})`
            : (app.groupTicket?.airlineNameSnapshot ??
              groupItinerary.flight?.airlineLabel ??
              null),
      groupPackageTitle: app.packageOption?.title ?? null,
      groupDepartureCode:
        publicSnapshot?.flight?.batchCode ??
        (app.flightGroup?.batchCode
          ? maskPublicVendorCode(app.flightGroup.batchCode) || null
          : null),
      selectedRoomType: groupItinerary.selectedRoomType,
      selectedHotelOptionCode: app.selectedHotelOptionCode ?? null,
      inquirySnapshot: publicSnapshot,
      groupItinerary,
      groupTicket: app.groupTicket
        ? {
            ticketCode:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.batchCode
                ? publicSnapshot.flight.batchCode
                : maskPublicVendorCode(app.groupTicket.ticketCode),
            sector:
              publicSnapshot?.bookingKind === "group_ticket" &&
              groupItinerary.flight?.sector
                ? groupItinerary.flight.sector
                : app.groupTicket.sector,
            airlineName:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.airlineName
                ? publicSnapshot.flight.airlineName
                : app.groupTicket.airlineNameSnapshot,
            outboundFlightNumber:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.outboundFlightNumber
                ? publicSnapshot.flight.outboundFlightNumber
                : app.groupTicket.outboundFlightNumber,
            outboundDate:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.outboundDate
                ? publicSnapshot.flight.outboundDate
                : app.groupTicket.outboundDate,
            outboundTime:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.outboundTime !== undefined
                ? publicSnapshot.flight.outboundTime
                : app.groupTicket.outboundTime,
            returnFlightNumber:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.returnFlightNumber !== undefined
                ? publicSnapshot.flight.returnFlightNumber
                : app.groupTicket.returnFlightNumber,
            returnDate:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.returnDate !== undefined
                ? publicSnapshot.flight.returnDate
                : app.groupTicket.returnDate,
            returnTime:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.returnTime !== undefined
                ? publicSnapshot.flight.returnTime
                : app.groupTicket.returnTime,
            baggageAllowance:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.baggageAllowance !== undefined
                ? publicSnapshot.flight.baggageAllowance
                : app.groupTicket.baggageAllowance,
            mealIncluded:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.mealIncluded !== undefined
                ? publicSnapshot.flight.mealIncluded
                : typeof app.groupTicket.mealIncluded === "boolean"
                  ? app.groupTicket.mealIncluded
                  : null,
            isRoundTrip:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight
                ? typeof publicSnapshot.flight.isRoundTrip === "boolean"
                  ? publicSnapshot.flight.isRoundTrip
                  : Boolean(
                      publicSnapshot.flight.returnDate ||
                        publicSnapshot.flight.returnFlightNumber
                    )
                : app.groupTicket.isRoundTrip,
            isDirect:
              publicSnapshot?.bookingKind === "group_ticket" &&
              typeof publicSnapshot.flight?.isDirect === "boolean"
                ? publicSnapshot.flight.isDirect
                : typeof app.groupTicket.isDirect === "boolean"
                  ? app.groupTicket.isDirect
                  : (app.groupTicket.stopsCount ?? 0) === 0,
            stopsCount:
              publicSnapshot?.bookingKind === "group_ticket" &&
              typeof publicSnapshot.flight?.stopsCount === "number"
                ? publicSnapshot.flight.stopsCount
                : (app.groupTicket.stopsCount ?? 0),
            viaAirportCode:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.viaAirportCode !== undefined
                ? publicSnapshot.flight.viaAirportCode
                : (app.groupTicket.viaAirportCode ?? null),
            segments:
              publicSnapshot?.bookingKind === "group_ticket" &&
              publicSnapshot.flight?.segments !== undefined
                ? publicSnapshot.flight.segments
                : parseFlightSegmentsJsonb(app.groupTicket.segmentsJson),
          }
        : null,
      hotelStays: app.hotelStays.map((s) => ({
        stayOrder: s.stayOrder,
        city: s.city,
        hotelName: s.hotel?.name ?? "Haramain Courtyard Property",
        starRating: s.hotel?.starRating ?? null,
        distanceLabel: s.hotel?.distanceLabel ?? null,
        nights: s.nights,
        checkInDate: s.checkInDate,
        checkOutDate: s.checkOutDate,
        roomCategory: s.roomCategory,
        mealPlan: s.mealPlan,
      })),
      transportSegments: app.transportSegments.map((seg) => ({
        segmentOrder: seg.segmentOrder,
        sectorLabel: seg.sector?.label ?? "Kingdom Ground Transfer",
        vehicleName: seg.vehicle?.name ?? "Executive Fleet",
        serviceType: seg.serviceType,
        vehicleQuantity: seg.vehicleQuantity,
        scheduledDate: seg.scheduledDate,
        pickupTime: seg.pickupTime,
      })),
      ziyaratPlaceNames,
    },
  }
}
