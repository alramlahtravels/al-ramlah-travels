import * as React from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  ArrowLeft,
  Building2,
  Car,
  CheckCircle2,
  Compass,
  Lock,
  MapPin,
  Phone,
  Plane,
  ShieldCheck,
} from "lucide-react"
import { asc, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import {
  evaluateAdminVoucherGate,
  PREPAID_ISSUANCE_HOLD_HEADING,
} from "@/components/admin/applications/voucher-gate"
import { VoucherPrintButton } from "@/components/admin/applications/voucher-print-button"
import { TabularPrice } from "@/components/layout/status-badge"
import { ArabicText } from "@/components/public/arabic-text"
import { buildQrSvgPath } from "@/components/public/voucher-loader"
import { db } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  type FlightSegmentJson,
  type FlightSegmentsJson,
} from "@/db/schema/jsonb-parsers"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { getCompanyInfo } from "@/lib/company-info"
import { formatCitySequence } from "@/lib/domain/date-chaining"
import { sanitizeInquirySnapshotForRole } from "@/lib/domain/inquiry-snapshot"
import { summarizeLedgerEntries } from "@/lib/domain/payment-ledger"
import {
  resolveGroupBookingItineraryWithSync,
  type GroupItineraryDepartureInput,
  type GroupItineraryPackageInput,
} from "@/lib/domain/voucher-itinerary"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"

export const metadata = {
  title: "Official Pilgrim Confirmation Voucher | Al Ramlah Travels",
}

const uuidParamSchema = z.string().uuid()

interface VoucherPageProps {
  params: Promise<{
    id: string
  }>
}

function formatVoucherConnectingBadge(params: {
  isDirect?: boolean | null
  stopsCount?: number | null
  viaAirportCode?: string | null
}): string | null {
  const stops =
    typeof params.stopsCount === "number" && Number.isFinite(params.stopsCount)
      ? Math.max(0, Math.round(params.stopsCount))
      : params.isDirect === false
        ? 1
        : 0
  if (stops === 0 && params.isDirect !== false) {
    return null
  }
  const effectiveStops = Math.max(1, stops)
  const via = (params.viaAirportCode ?? "").trim().toUpperCase()
  return via
    ? `${effectiveStops}-Stop via ${via}`
    : `${effectiveStops}-Stop Connecting`
}

function formatVoucherSegmentSchedule(seg: FlightSegmentJson): string {
  const dep = seg.departureTime ?? ""
  const arr = seg.arrivalTime ?? ""
  const times = dep && arr ? `${dep} → ${arr}` : dep || arr
  return `${seg.departureDate}${times ? ` · ${times}` : ""}${seg.arrivesNextDay ? " (+1d)" : ""}`
}

function VoucherConnectingSegments({
  segments,
}: {
  segments: FlightSegmentsJson | null | undefined
}) {
  if (
    !segments ||
    (segments.outbound.length === 0 && segments.return.length === 0)
  ) {
    return null
  }
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-border/80 bg-background p-2.5 text-xs">
      {segments.outbound.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-primary">
            Outbound Connecting Legs ({segments.outbound.length})
          </span>
          {segments.outbound.map((seg, idx) => (
            <div
              key={`v-out-${seg.leg}-${seg.flightNumber}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/60 bg-card px-2.5 py-1"
            >
              <span className="font-semibold text-foreground tabular-nums">
                Leg {seg.leg}:{" "}
                <span className="font-mono">{seg.flightNumber}</span> ·{" "}
                <span className="font-mono">
                  {seg.originCode} → {seg.destinationCode}
                </span>
              </span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {formatVoucherSegmentSchedule(seg)}
              </span>
            </div>
          ))}
        </div>
      )}
      {segments.return.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-primary">
            Return Connecting Legs ({segments.return.length})
          </span>
          {segments.return.map((seg, idx) => (
            <div
              key={`v-ret-${seg.leg}-${seg.flightNumber}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/60 bg-card px-2.5 py-1"
            >
              <span className="font-semibold text-foreground tabular-nums">
                Leg {seg.leg}:{" "}
                <span className="font-mono">{seg.flightNumber}</span> ·{" "}
                <span className="font-mono">
                  {seg.originCode} → {seg.destinationCode}
                </span>
              </span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {formatVoucherSegmentSchedule(seg)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default async function ApplicationVoucherPage({
  params,
}: VoucherPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const { id } = await params

  const parsedId = uuidParamSchema.safeParse(id)
  if (!parsedId.success) {
    notFound()
  }

  const [app, settingsRows, paymentRows] = await Promise.all([
    db.query.applications.findFirst({
      where: eq(schema.applications.id, parsedId.data),
      with: {
        hotelStays: {
          orderBy: [asc(schema.applicationHotelStays.stayOrder)],
          with: { hotel: true },
        },
        transportSegments: {
          orderBy: [asc(schema.applicationTransportSegments.segmentOrder)],
          with: { sector: true, vehicle: true },
        },
        departureCity: true,
        preferredAirline: true,
        packageOption: {
          with: {
            stayLegs: {
              orderBy: [asc(schema.umrahPackageStayLegs.legOrder)],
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
    db
      .select({
        amountPkr: schema.applicationPayments.amountPkr,
        entryType: schema.applicationPayments.entryType,
        verifiedAt: schema.applicationPayments.verifiedAt,
        voidedAt: schema.applicationPayments.voidedAt,
      })
      .from(schema.applicationPayments)
      .where(eq(schema.applicationPayments.applicationId, parsedId.data)),
  ])

  if (!app) {
    notFound()
  }

  const ziyaratPlaces =
    app.selectedZiyaratPlaceIds && app.selectedZiyaratPlaceIds.length > 0
      ? await db.query.ziyaratPlaces
          .findMany({
            where: inArray(
              schema.ziyaratPlaces.id,
              app.selectedZiyaratPlaceIds
            ),
          })
          .catch(() => [])
      : []

  const company = getCompanyInfo(settingsRows[0] ?? null)
  const verifiedLedgerSum = summarizeLedgerEntries(paymentRows).netVerifiedPaidPkr
  // Server-only parse strictly for prepaid issuance gate & Land-Only metadata;
  // raw vendor refs, supplier identity, and wholesale costs are NEVER rendered on the voucher.
  const rawSnapshotForGate = parseInquirySnapshotJsonb(app.inquirySnapshotJson)
  const gateSeatFulfillmentMode =
    rawSnapshotForGate?.vendor?.fulfillmentPolicy?.seatFulfillmentMode ??
    app.supplier?.seatFulfillmentMode ??
    null
  const gateBankSettlementReady =
    rawSnapshotForGate?.vendor?.fulfillmentPolicy?.bankSettlementReady ??
    app.supplier?.bankSettlementReady ??
    true
  const gateVoucherEarlyUnlocked =
    rawSnapshotForGate?.voucherOverride?.earlyUnlocked === true

  const gate = evaluateAdminVoucherGate({
    applicationStatus: app.status,
    agreedTotalPkr: app.agreedTotalPkr,
    depositRequiredPkr: app.depositRequiredPkr,
    amountPaidPkr: app.amountPaidPkr,
    paymentStatus: app.paymentStatus,
    verifiedPaymentsSumPkr: verifiedLedgerSum,
    seatFulfillmentMode: gateSeatFulfillmentMode,
    bankSettlementReady: gateBankSettlementReady,
    supplierPnr: app.supplierPnr,
    voucherEarlyUnlocked: gateVoucherEarlyUnlocked,
  })

  if (!gate.allowed) {
    const isPrepaidIssuanceHold = gate.reason === "awaiting_supplier_issuance"
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <div className="mb-5">
          <Link
            href={`/admin/applications/${app.id}`}
            className="inline-flex items-center gap-1.5 rounded text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to Booking Dossier &amp; Payments</span>
          </Link>
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-status-warning-border bg-status-warning-bg p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl border border-status-warning-border bg-card text-status-warning">
              <Lock className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-foreground">
                {isPrepaidIssuanceHold
                  ? PREPAID_ISSUANCE_HOLD_HEADING
                  : "Voucher Issuance Locked"}
              </h1>
              <p className="text-xs text-status-warning tabular-nums">
                Reference:{" "}
                <span className="font-mono">{app.referenceNumber}</span> • Current
                Status: {app.status.replace(/_/g, " ")}
              </p>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-foreground">
            {gate.message}
          </p>

          <p className="text-xs text-muted-foreground">
            {isPrepaidIssuanceHold ? (
              <>
                This booking requires a saved <strong>Supplier PNR</strong>{" "}
                before printing or sharing the verified QR voucher (prepaid
                unheld / settlement-pending inventory). Save the Supplier PNR in
                the Booking Dossier — or record an audited Super Admin
                Early-Release Override — to release this voucher immediately.
              </>
            ) : (
              <>
                Per Al Ramlah Travels governance (`OD-04`), official travel
                vouchers are released strictly when the application status is{" "}
                <strong>Approved</strong> and verified deposit or full payment
                is recorded in the ledger.
              </>
            )}
          </p>

          <div>
            <Link
              href={`/admin/applications/${app.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Return to Booking Dossier</span>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // FLOW-11 (`CONST-SEO-03`): Printable vouchers are pilgrim-facing documents —
  // ALWAYS mask raw vendor/supplier codes to `ART-...` and sanitize snapshots
  // as `"public"`, even when printed by a `super_admin`.
  const formatVoucherCode = (code: string | null | undefined): string => {
    const trimmed = (code ?? "").trim()
    if (!trimmed) return ""
    return maskPublicVendorCode(trimmed)
  }

  const projectedGroupPackage: GroupItineraryPackageInput | null =
    app.packageOption
      ? (() => {
          const legs = app.packageOption.stayLegs ?? []
          const makkahLeg = legs.find((l) => l.city === "makkah") ?? null
          const madinahLeg = legs.find((l) => l.city === "madinah") ?? null
          return {
            id: app.packageOption.id,
            title: app.packageOption.title,
            packageMode: app.flightGroup?.packageMode ?? null,
            makkahNights: app.packageOption.totalMakkahNights,
            madinahNights: app.packageOption.totalMadinahNights,
            stayLegs: legs.map((leg) => ({
              legOrder: leg.legOrder,
              city: leg.city,
              hotelNameSnapshot: leg.hotelNameSnapshot,
              starsSnapshot: leg.starsSnapshot,
              distanceMetersSnapshot: leg.distanceMetersSnapshot,
              isShuttle: leg.isShuttle,
              propertyGuarantee: leg.propertyGuarantee,
              nights: leg.nights,
              checkInDate: leg.checkInDate,
              checkOutDate: leg.checkOutDate,
            })),
            makkahHotelNameSnapshot: makkahLeg?.hotelNameSnapshot ?? null,
            madinahHotelNameSnapshot: madinahLeg?.hotelNameSnapshot ?? null,
            makkahStars: makkahLeg?.starsSnapshot ?? null,
            madinahStars: madinahLeg?.starsSnapshot ?? null,
            makkahDistanceMeters: makkahLeg?.distanceMetersSnapshot ?? null,
            madinahDistanceMeters: madinahLeg?.distanceMetersSnapshot ?? null,
            makkahIsShuttle: makkahLeg?.isShuttle ?? null,
            madinahIsShuttle: madinahLeg?.isShuttle ?? null,
            airline: app.flightGroup?.airline
              ? {
                  name: app.flightGroup.airline.name,
                  iataCode: app.flightGroup.airline.iataCode,
                }
              : app.flightGroup?.airlineNameSnapshot
                ? { name: app.flightGroup.airlineNameSnapshot }
                : null,
          }
        })()
      : null

  const projectedGroupDeparture: GroupItineraryDepartureInput | null =
    app.flightGroup
      ? {
          batchCode: app.flightGroup.batchCode,
          departureDate: app.flightGroup.departureDate,
          returnDate: app.flightGroup.returnDate,
          arrivalAirportCode: app.flightGroup.arrivalAirportCode,
          outboundFlightNumber: app.flightGroup.outboundFlightNo,
          returnFlightNumber: app.flightGroup.returnFlightNo,
          flightScheduleSummary:
            [app.flightGroup.outboundFlightNo, app.flightGroup.returnFlightNo]
              .filter(Boolean)
              .join(" / ") || null,
          routingNote: app.flightGroup.viaAirportCode
            ? `Via ${app.flightGroup.viaAirportCode}`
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
      : null

  const resolvedItinerary = await resolveGroupBookingItineraryWithSync({
    inquirySnapshotJson: sanitizeInquirySnapshotForRole(
      app.inquirySnapshotJson,
      "public"
    ),
    groupPackage: projectedGroupPackage,
    selectedHotelOptionCode: app.selectedHotelOptionCode,
    selectedRoomType: app.selectedRoomType,
    groupDeparture: projectedGroupDeparture,
    groupTicket: app.groupTicket,
    customerPriceNotes: app.customerPriceNotes,
    departureCity: app.departureCity,
    preferredAirline: app.preferredAirline,
  })

  const isSnapshot = resolvedItinerary.resolutionTier === "snapshot"
  const resolvedFlight = resolvedItinerary.flight
  const preferSnapshotStays = isSnapshot && resolvedItinerary.stays.length > 0
  const displayBatchCode = formatVoucherCode(
    isSnapshot
      ? resolvedFlight?.batchCode
      : (resolvedFlight?.batchCode ?? projectedGroupDeparture?.batchCode)
  )
  const displayTicketCode = formatVoucherCode(
    isSnapshot
      ? resolvedFlight?.ticketCode
      : (resolvedFlight?.ticketCode ?? app.groupTicket?.ticketCode)
  )
  const isLandOnlyBooking =
    app.source !== "group_ticket" &&
    (resolvedItinerary.packageMode === "land_only" ||
      !app.includeFlights ||
      projectedGroupPackage?.packageMode === "land_only")
  const isTicketBooking =
    app.source === "group_ticket" ||
    resolvedFlight?.kind === "group_ticket" ||
    Boolean(app.groupTicket)
  const effectiveCitySequence =
    resolvedItinerary.citySequence ?? app.citySequence ?? null
  const isMadinahFirstSequence =
    effectiveCitySequence === "madinah_makkah" ||
    effectiveCitySequence === "madinah_makkah_madinah"
  const landOnlyPreferredArrival =
    resolvedItinerary.landOnly?.preferredArrivalDate ??
    rawSnapshotForGate?.landOnly?.preferredArrivalDate ??
    app.ksaArrivalDate ??
    null
  const landOnlyCalculatedDeparture =
    resolvedItinerary.landOnly?.calculatedDepartureDate ??
    rawSnapshotForGate?.landOnly?.calculatedDepartureDate ??
    app.ksaDepartureDate ??
    null
  const landOnlyOwnFlightDetails =
    resolvedItinerary.landOnly?.ownFlightDetails ??
    rawSnapshotForGate?.landOnly?.ownFlightDetails ??
    null
  const childrenWithoutBed = Math.max(
    0,
    Math.min(app.children, app.childrenWithoutBed ?? 0)
  )
  const childrenWithBed = Math.max(0, app.children - childrenWithoutBed)
  const hotelBedsCount = isTicketBooking ? 0 : app.adults + childrenWithBed
  const seatedCount = app.adults + app.children

  const travelDatesLabel = isLandOnlyBooking
    ? landOnlyPreferredArrival && landOnlyCalculatedDeparture
      ? `${landOnlyPreferredArrival} → ${landOnlyCalculatedDeparture}`
      : landOnlyPreferredArrival
        ? `Preferred Arrival: ${landOnlyPreferredArrival}`
        : "Land-Only · Flexible Arrival"
    : isSnapshot && resolvedFlight?.departureDate
      ? `${resolvedFlight.departureDate}${
          resolvedFlight.returnDate ? ` → ${resolvedFlight.returnDate}` : ""
        }`
      : app.ksaArrivalDate && app.ksaDepartureDate
        ? `${app.ksaArrivalDate} → ${app.ksaDepartureDate}`
        : resolvedFlight?.departureDate
          ? `${resolvedFlight.departureDate}${
              resolvedFlight.returnDate ? ` → ${resolvedFlight.returnDate}` : ""
            }`
          : projectedGroupDeparture?.departureDate
            ? `${projectedGroupDeparture.departureDate}${
                projectedGroupDeparture.returnDate
                  ? ` → ${projectedGroupDeparture.returnDate}`
                  : ""
              }`
            : app.groupTicket
              ? `${app.groupTicket.outboundDate}${
                  app.groupTicket.returnDate
                    ? ` → ${app.groupTicket.returnDate}`
                    : ""
                }`
              : "Confirmed per Flight Ticket"
  const isTicketFlight = isTicketBooking
  const useSnapshotTicketFlight =
    isSnapshot && resolvedFlight?.kind === "group_ticket"
  const ticketAirlineLabel = useSnapshotTicketFlight
    ? (resolvedFlight.airlineLabel ?? "Confirmed Carrier")
    : (resolvedFlight?.airlineLabel ??
      app.groupTicket?.airlineNameSnapshot ??
      "Confirmed Carrier")
  const ticketSectorLabel = useSnapshotTicketFlight
    ? (resolvedFlight.sector ?? "Confirmed Sector")
    : (resolvedFlight?.sector ?? app.groupTicket?.sector ?? "Confirmed Sector")
  const ticketOutboundFlightNo = useSnapshotTicketFlight
    ? (resolvedFlight.outboundFlightNumber ?? "Confirmed")
    : (resolvedFlight?.outboundFlightNumber ??
      app.groupTicket?.outboundFlightNumber ??
      "Confirmed")
  const ticketOutboundDate = useSnapshotTicketFlight
    ? (resolvedFlight.departureDate ?? "")
    : (resolvedFlight?.departureDate ?? app.groupTicket?.outboundDate ?? "")
  const ticketOutboundTime = useSnapshotTicketFlight
    ? (resolvedFlight.outboundTime ?? null)
    : (resolvedFlight?.outboundTime ?? app.groupTicket?.outboundTime ?? null)
  const ticketReturnDate = useSnapshotTicketFlight
    ? (resolvedFlight.returnDate ?? null)
    : (resolvedFlight?.returnDate ?? app.groupTicket?.returnDate ?? null)
  const ticketReturnFlightNo = useSnapshotTicketFlight
    ? (resolvedFlight.returnFlightNumber ?? null)
    : (resolvedFlight?.returnFlightNumber ??
      app.groupTicket?.returnFlightNumber ??
      null)
  const ticketReturnTime = useSnapshotTicketFlight
    ? (resolvedFlight.returnTime ?? null)
    : (resolvedFlight?.returnTime ?? app.groupTicket?.returnTime ?? null)
  const ticketIsRoundTrip = useSnapshotTicketFlight
    ? Boolean(resolvedFlight.isRoundTrip)
    : Boolean(resolvedFlight?.isRoundTrip ?? app.groupTicket?.isRoundTrip)
  const ticketBaggageAllowance = useSnapshotTicketFlight
    ? (resolvedFlight.baggageAllowance ?? null)
    : (resolvedFlight?.baggageAllowance ??
      app.groupTicket?.baggageAllowance ??
      null)
  const ticketMealIncluded: boolean | null = useSnapshotTicketFlight
    ? typeof resolvedFlight.mealIncluded === "boolean"
      ? resolvedFlight.mealIncluded
      : null
    : typeof resolvedFlight?.mealIncluded === "boolean"
      ? resolvedFlight.mealIncluded
      : typeof app.groupTicket?.mealIncluded === "boolean"
        ? app.groupTicket.mealIncluded
        : null
  const ticketMealLabel =
    ticketMealIncluded === true
      ? "Meal Included"
      : ticketMealIncluded === false
        ? "No Meal"
        : "Meal Per Carrier Policy"
  const ticketConnectingBadge = formatVoucherConnectingBadge({
    isDirect: resolvedFlight?.isDirect ?? app.groupTicket?.isDirect ?? null,
    stopsCount:
      resolvedFlight?.stopsCount ?? app.groupTicket?.stopsCount ?? null,
    viaAirportCode:
      resolvedFlight?.viaAirportCode ?? app.groupTicket?.viaAirportCode ?? null,
  })
  const ticketSegments: FlightSegmentsJson | null =
    resolvedFlight?.segments ??
    parseFlightSegmentsJsonb(app.groupTicket?.segmentsJson ?? null)
  const packageConnectingBadge = formatVoucherConnectingBadge({
    isDirect:
      resolvedFlight?.isDirect ?? projectedGroupDeparture?.isDirect ?? null,
    stopsCount:
      resolvedFlight?.stopsCount ?? projectedGroupDeparture?.stopsCount ?? null,
    viaAirportCode:
      resolvedFlight?.viaAirportCode ??
      projectedGroupDeparture?.viaAirportCode ??
      null,
  })
  const packageSegments: FlightSegmentsJson | null =
    resolvedFlight?.segments ??
    parseFlightSegmentsJsonb(projectedGroupDeparture?.segmentsJson ?? null)
  const effectiveEntryAirport =
    resolvedFlight?.arrivalAirportCode ??
    projectedGroupDeparture?.arrivalAirportCode ??
    app.entryAirport ??
    (isMadinahFirstSequence ? "MED" : "JED")
  const effectiveExitAirport =
    app.exitAirport ??
    (effectiveCitySequence === "madinah_makkah_madinah" ? "MED" : "JED")

  const baseAppUrl = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://alramlahtravels.com"
  ).replace(/\/+$/, "")
  const qrVerificationUrl = app.voucherToken
    ? `${baseAppUrl}/voucher/${encodeURIComponent(app.voucherToken)}`
    : `${baseAppUrl}/track?trackRef=${encodeURIComponent(app.referenceNumber)}`
  const qrSpec = buildQrSvgPath(qrVerificationUrl)

  const licenses: string[] = []
  if (company.dtsLicense) licenses.push(`DTS: ${company.dtsLicense}`)
  if (company.moraLicense) licenses.push(`MORA: ${company.moraLicense}`)
  if (company.iataCode) licenses.push(`IATA: ${company.iataCode}`)
  if (company.ntnNumber) licenses.push(`NTN: ${company.ntnNumber}`)

  return (
    <div className="mx-auto max-w-4xl py-2 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
      <style>{`@media print { @page { size: A4 portrait; margin: 10mm; } }`}</style>

      {/* Top Action Bar (Hidden in Print) */}
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link
          href={`/admin/applications/${app.id}`}
          className="inline-flex items-center gap-1.5 rounded text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to Dossier &amp; Payments</span>
        </Link>

        <VoucherPrintButton />
      </div>

      {/* Printable A4 Luxury Voucher Card */}
      <div className="overflow-hidden rounded-2xl border-2 border-gold-border/60 bg-card text-foreground shadow-xl print:rounded-none print:border print:shadow-none">
        {/* Header Ribbon */}
        <div className="border-b-4 border-gold bg-primary px-8 py-6 text-primary-foreground">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <ArabicText className="text-2xl text-gold">
                  سفريات الرملة
                </ArabicText>
                <span className="text-gold">•</span>
                <span className="font-display text-2xl font-bold text-primary-foreground">
                  {company.agencyName}
                </span>
              </div>
              <p className="mt-1 text-xs text-primary-foreground/80">
                {company.tagline}
              </p>
            </div>

            <div className="flex flex-col sm:items-end">
              <span className="text-xs font-semibold text-gold">
                Official Pilgrimage Voucher
              </span>
              <span className="mt-0.5 font-mono text-xl font-bold text-primary-foreground tabular-nums">
                {app.referenceNumber}
              </span>
              <div
                className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  gate.paymentBanner === "PAID IN FULL"
                    ? "border border-status-success-border bg-status-success-bg text-status-success"
                    : "border border-gold-border/60 bg-gold/25 text-primary-foreground"
                }`}
              >
                <CheckCircle2 className="size-3" aria-hidden="true" />
                <span>{gate.paymentBanner}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Body Content */}
        <div className="flex flex-col gap-6 p-8">
          {/* 1. Pilgrim & Journey Summary */}
          <div className="grid grid-cols-1 gap-6 rounded-xl border border-border bg-background p-5 sm:grid-cols-3">
            <div>
              <span className="block text-xs font-semibold text-muted-foreground">
                Lead Pilgrim
              </span>
              <p
                className="mt-1 font-display text-base font-bold text-primary"
                dir="auto"
              >
                {app.customerName}
              </p>
              <p className="text-xs text-muted-foreground" dir="auto">
                {app.customerCity} • {app.customerPhone}
              </p>
            </div>

            <div>
              <span className="block text-xs font-semibold text-muted-foreground">
                Travel Dates
              </span>
              <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
                {travelDatesLabel}
              </p>
              <p className="text-xs text-muted-foreground">
                {app.totalKsaDays ? `${app.totalKsaDays} Days` : "Confirmed"} •{" "}
                {projectedGroupPackage?.title
                  ? [
                      `${projectedGroupPackage.title}${
                        displayBatchCode ? ` (${displayBatchCode})` : ""
                      }`,
                      resolvedItinerary.selectedRoomTierLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : app.includeVisa
                    ? app.calculatedVisaTier === "long_term"
                      ? "Long-Term Visa"
                      : "Short-Term Visa"
                    : isTicketFlight
                      ? ticketSectorLabel
                      : "Confirmed Itinerary"}
              </p>
            </div>

            <div>
              <span className="block text-xs font-semibold text-muted-foreground">
                Passenger Manifest
              </span>
              <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
                {app.totalPassportCount} Total Passports
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {isTicketBooking ? (
                  <>
                    {app.adults} Adults, {app.children} Children, {app.infants}{" "}
                    Infants ({seatedCount} Flight Seats)
                  </>
                ) : (
                  <>
                    {app.adults} Adults, {childrenWithBed} Child w/ Bed
                    {childrenWithoutBed > 0
                      ? `, ${childrenWithoutBed} Child w/o Bed`
                      : ""}
                    , {app.infants} Infants ({hotelBedsCount} Hotel Beds
                    {!isLandOnlyBooking
                      ? ` · ${seatedCount} Flight/Coach Seats`
                      : app.includeTransport
                        ? ` · ${seatedCount} Coach Seats`
                        : ""}
                    )
                  </>
                )}
              </p>
            </div>
          </div>

          {/* 2. Flight Details (or Honest Land-Only Arrangement) */}
          {isLandOnlyBooking ? (
            <div className="flex flex-col gap-2">
              <h3 className="flex items-center gap-2 border-b border-border pb-1.5 font-display text-sm font-bold text-primary">
                <Plane className="size-4 text-gold" aria-hidden="true" />
                <span>Land-Only Arrangement (Own Flights)</span>
              </h3>
              <div className="grid grid-cols-1 gap-4 pt-1 text-xs sm:grid-cols-3">
                <div>
                  <span className="block text-muted-foreground">
                    Flight Inclusion
                  </span>
                  <span className="font-semibold text-foreground">
                    Flights Not Included (Pilgrim-Arranged)
                  </span>
                </div>
                <div>
                  <span className="block text-muted-foreground">
                    Preferred KSA Arrival
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {landOnlyPreferredArrival || "Flexible / Confirmed via Desk"}
                  </span>
                  {landOnlyCalculatedDeparture && (
                    <span className="mt-0.5 block text-muted-foreground tabular-nums">
                      Est. Departure:{" "}
                      <span className="font-mono">
                        {landOnlyCalculatedDeparture}
                      </span>
                    </span>
                  )}
                </div>
                <div>
                  <span className="block text-muted-foreground">
                    Ground &amp; KSA Duration
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {app.totalKsaDays ? `${app.totalKsaDays} Days` : "Per Package"}
                    {app.includeTransport ? " · KSA Transfers Included" : ""}
                  </span>
                  {effectiveCitySequence && (
                    <span className="mt-0.5 block text-muted-foreground">
                      {formatCitySequence(effectiveCitySequence)}
                    </span>
                  )}
                </div>
              </div>
              {landOnlyOwnFlightDetails && (
                <div className="rounded-lg border border-border bg-background px-3 py-2 text-xs">
                  <span className="font-semibold text-primary">
                    Own Flight Details (Pilgrim-Provided):{" "}
                  </span>
                  <span className="text-foreground" dir="auto">
                    {landOnlyOwnFlightDetails}
                  </span>
                </div>
              )}
            </div>
          ) : app.includeFlights && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5">
                <h3 className="flex items-center gap-2 font-display text-sm font-bold text-primary">
                  <Plane className="size-4 text-gold" aria-hidden="true" />
                  <span>Flight &amp; Airport Routing</span>
                </h3>
                {(isTicketFlight
                  ? ticketConnectingBadge
                  : packageConnectingBadge) && (
                  <span className="rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning">
                    {isTicketFlight
                      ? ticketConnectingBadge
                      : packageConnectingBadge}
                  </span>
                )}
              </div>
              {isTicketFlight ? (
                <div className="flex flex-col gap-2 pt-1 text-xs">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                    <div>
                      <span className="block text-muted-foreground">
                        Carrier &amp; Sector
                      </span>
                      <span className="font-semibold">
                        {ticketAirlineLabel} · {ticketSectorLabel}
                      </span>
                      <span className="mt-0.5 block text-muted-foreground">
                        Ticket:{" "}
                        <span className="font-mono tabular-nums">
                          {displayTicketCode || "Confirmed"}
                        </span>
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        Outbound Flight
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {ticketOutboundFlightNo}
                        {ticketOutboundDate ? ` · ${ticketOutboundDate}` : ""}
                        {ticketOutboundTime ? ` (${ticketOutboundTime})` : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        {ticketReturnDate ? "Return Flight" : "Sector Type"}
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {ticketReturnDate
                          ? `${ticketReturnFlightNo ?? "Confirmed"} · ${ticketReturnDate}${
                              ticketReturnTime ? ` (${ticketReturnTime})` : ""
                            }`
                          : ticketIsRoundTrip
                            ? "Round Trip"
                            : "One-Way Sector"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        Baggage, Route &amp; Meal
                      </span>
                      <span className="font-semibold">
                        {ticketBaggageAllowance ?? "Airline Standard"} ·{" "}
                        {ticketConnectingBadge ?? "Direct"} · {ticketMealLabel}
                      </span>
                    </div>
                  </div>
                  <VoucherConnectingSegments segments={ticketSegments} />
                </div>
              ) : resolvedFlight?.kind === "group_package" ? (
                <div className="flex flex-col gap-2.5 pt-1 text-xs">
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div>
                      <span className="block text-muted-foreground">
                        Departure Origin &amp; KSA Entry
                      </span>
                      <span className="font-semibold">
                        {resolvedFlight.departureCityLabel ??
                          "Confirmed Gateway"}
                        {effectiveEntryAirport
                          ? ` → ${effectiveEntryAirport}`
                          : ""}
                      </span>
                      {effectiveCitySequence && (
                        <span className="mt-0.5 block text-muted-foreground">
                          {formatCitySequence(effectiveCitySequence)}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        Carrier &amp; Batch
                      </span>
                      <span className="font-semibold">
                        {resolvedFlight.airlineLabel ?? "Confirmed Carrier"}
                        {displayBatchCode ? ` · ${displayBatchCode}` : ""}
                      </span>
                      <span className="mt-0.5 block text-muted-foreground">
                        {packageConnectingBadge ?? "Direct"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        Outbound Flight
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {resolvedFlight.outboundFlightNumber ?? "Group Block"}
                        {resolvedFlight.departureDate
                          ? ` · ${resolvedFlight.departureDate}`
                          : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        {resolvedFlight.returnFlightNumber
                          ? "Return Flight"
                          : "Baggage Allowance"}
                      </span>
                      <span className="font-mono font-semibold tabular-nums">
                        {resolvedFlight.returnFlightNumber
                          ? `${resolvedFlight.returnFlightNumber}${
                              resolvedFlight.returnDate
                                ? ` · ${resolvedFlight.returnDate}`
                                : ""
                            }`
                          : (resolvedFlight.baggageAllowance ??
                            "Airline Standard")}
                      </span>
                    </div>
                  </div>
                  {(resolvedFlight.baggageAllowance ||
                    resolvedFlight.flightScheduleSummary ||
                    resolvedFlight.routingNote) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border/70 pt-2 text-xs text-muted-foreground">
                      {resolvedFlight.baggageAllowance &&
                        resolvedFlight.returnFlightNumber && (
                          <span>
                            <strong className="text-foreground">Baggage:</strong>{" "}
                            {resolvedFlight.baggageAllowance}
                          </span>
                        )}
                      {resolvedFlight.flightScheduleSummary && (
                        <span>
                          <strong className="text-foreground">Schedule:</strong>{" "}
                          {resolvedFlight.flightScheduleSummary}
                        </span>
                      )}
                      {resolvedFlight.routingNote && (
                        <span>
                          <strong className="text-foreground">Routing:</strong>{" "}
                          {resolvedFlight.routingNote}
                        </span>
                      )}
                    </div>
                  )}
                  <VoucherConnectingSegments segments={packageSegments} />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 pt-1 text-xs sm:grid-cols-4">
                  <div>
                    <span className="block text-muted-foreground">
                      Departure Origin
                    </span>
                    <span className="font-semibold">
                      {app.departureCity
                        ? `${app.departureCity.cityName} (${app.departureCity.airportCode})`
                        : "Confirmed"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-muted-foreground">
                      Entry / Exit KSA
                    </span>
                    <span className="font-semibold">
                      In: {effectiveEntryAirport} / Out: {effectiveExitAirport}
                    </span>
                    {effectiveCitySequence && (
                      <span className="mt-0.5 block text-muted-foreground">
                        {formatCitySequence(effectiveCitySequence)}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="block text-muted-foreground">
                      Route &amp; Cabin
                    </span>
                    <span className="font-semibold capitalize">
                      {packageConnectingBadge ??
                        (app.flightRouteType === "connecting"
                          ? "Connecting"
                          : "Direct")}{" "}
                      • {app.cabinClass || "Economy"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-muted-foreground">Airline</span>
                    <span className="font-semibold">
                      {app.preferredAirline?.name ||
                        projectedGroupPackage?.airline?.name ||
                        "Confirmed Carrier"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. Hotel Stays */}
          {app.includeHotels &&
            (app.hotelStays.length > 0 ||
              resolvedItinerary.stays.length > 0) && (
              <div className="flex flex-col gap-2">
                <h3 className="flex items-center gap-2 border-b border-border pb-1.5 font-display text-sm font-bold text-primary">
                  <Building2 className="size-4 text-gold" aria-hidden="true" />
                  <span>Confirmed Hotel Accommodations</span>
                </h3>
                <div className="flex flex-col gap-2.5 pt-1">
                  {!preferSnapshotStays && app.hotelStays.length > 0
                    ? app.hotelStays.map((stay, idx) => (
                        <div
                          key={stay.id}
                          className="flex flex-col justify-between gap-2 rounded-lg border border-border p-3 text-xs sm:flex-row sm:items-center"
                        >
                          <div>
                            <span className="text-xs font-bold text-primary capitalize">
                              Stay {idx + 1} • {stay.city}
                            </span>
                            <p
                              className="font-display text-sm font-bold text-foreground"
                              dir="auto"
                            >
                              {stay.hotel.name} ({stay.hotel.starRating}★)
                            </p>
                            <span className="text-xs text-muted-foreground">
                              {stay.hotel.distanceLabel}
                            </span>
                          </div>
                          <div className="sm:text-right">
                            <span className="block font-mono font-semibold tabular-nums">
                              {stay.checkInDate} → {stay.checkOutDate} (
                              {stay.nights} Nights)
                            </span>
                            <span className="text-xs text-muted-foreground capitalize">
                              {stay.roomCategory} Rooms •{" "}
                              {(stay.mealPlan || "room_only").replace(
                                /_/g,
                                " "
                              )}
                            </span>
                          </div>
                        </div>
                      ))
                    : resolvedItinerary.stays.map((stay, idx) => (
                        <div
                          key={`${stay.city}-${idx}`}
                          className="flex flex-col justify-between gap-2 rounded-lg border border-border p-3 text-xs sm:flex-row sm:items-center"
                        >
                          <div>
                            <span className="text-xs font-bold text-primary capitalize">
                              Stay {idx + 1} •{" "}
                              {stay.city === "makkah" ? "Makkah" : "Madinah"}
                            </span>
                            <p
                              className="font-display text-sm font-bold text-foreground"
                              dir="auto"
                            >
                              {stay.hotelName}
                              {stay.starRating ? ` (${stay.starRating}★)` : ""}
                              {stay.orSimilar ? " (or similar)" : ""}
                            </p>
                            {stay.distanceLabel ? (
                              <span className="text-xs text-muted-foreground">
                                {stay.distanceLabel}
                              </span>
                            ) : null}
                          </div>
                          <div className="sm:text-right">
                            <span className="block font-mono font-semibold tabular-nums">
                              {stay.checkInDate && stay.checkOutDate
                                ? `${stay.checkInDate} → ${stay.checkOutDate}${
                                    stay.nights > 0
                                      ? ` (${stay.nights} ${stay.nights === 1 ? "Night" : "Nights"})`
                                      : ""
                                  }`
                                : stay.nights > 0
                                  ? `${stay.nights} ${stay.nights === 1 ? "Night" : "Nights"} Confirmed`
                                  : "Group Allocation Confirmed"}
                            </span>
                            {resolvedItinerary.selectedRoomTierLabel ? (
                              <span className="text-xs text-muted-foreground">
                                {resolvedItinerary.selectedRoomTierLabel}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                </div>
              </div>
            )}

          {/* 4. Ground Transport */}
          {app.includeTransport && app.transportSegments.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="flex items-center gap-2 border-b border-border pb-1.5 font-display text-sm font-bold text-primary">
                <Car className="size-4 text-gold" aria-hidden="true" />
                <span>Ground Transfers</span>
              </h3>
              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                {app.transportSegments.map((seg, i) => (
                  <div
                    key={seg.id}
                    className="rounded-lg border border-border p-2.5 text-xs"
                  >
                    <span className="block font-semibold text-foreground">
                      {i + 1}. {seg.sector.label}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {seg.vehicleQuantity}x {seg.vehicle.name} (
                      {seg.serviceType})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Ziyarat */}
          {app.includeZiyarat && ziyaratPlaces.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="flex items-center gap-2 border-b border-border pb-1.5 font-display text-sm font-bold text-primary">
                <Compass className="size-4 text-gold" aria-hidden="true" />
                <span>Sacred Ziyarat Sites</span>
              </h3>
              <div className="flex flex-wrap gap-2 pt-1">
                {ziyaratPlaces.map((place) => (
                  <span
                    key={place.id}
                    className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium"
                  >
                    {place.name}
                    {place.arabicName ? (
                      <>
                        {" "}
                        (<ArabicText>{place.arabicName}</ArabicText>)
                      </>
                    ) : null}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 6. Verified Financial Statement + QR Verification (`T-023`, `T-086`) */}
          <div className="grid grid-cols-1 gap-5 rounded-xl border-2 border-primary/20 bg-background p-5 sm:grid-cols-12">
            <div className="flex flex-col gap-2 sm:col-span-9">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="font-display text-sm font-bold text-primary">
                  Verified Financial Summary (PKR)
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    gate.paymentBanner === "PAID IN FULL"
                      ? "border border-status-success-border bg-status-success-bg text-status-success"
                      : "border border-status-warning-border bg-status-warning-bg text-status-warning"
                  }`}
                >
                  {gate.paymentBanner}
                </span>
              </div>

              <div className="flex flex-col gap-1.5 pt-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Approved Booking</span>
                  <TabularPrice
                    amount={gate.grandTotalPkr}
                    className="font-bold text-foreground"
                  />
                </div>
                <div className="flex justify-between font-semibold text-status-success">
                  <span>Verified Ledger Receipts</span>
                  <TabularPrice amount={gate.verifiedAmountPaidPkr} />
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-primary">
                  <span>Remaining Balance Due</span>
                  <TabularPrice amount={gate.balanceDuePkr} />
                </div>
              </div>

              {app.customerPriceNotes && (
                <p
                  className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground"
                  dir="auto"
                >
                  <strong className="text-foreground">
                    Inclusions &amp; Remarks:
                  </strong>{" "}
                  {app.customerPriceNotes}
                </p>
              )}
            </div>

            {/* Scannable Verification QR */}
            <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-popover p-3 sm:col-span-3">
              <svg
                viewBox={`0 0 ${qrSpec.viewBoxSize} ${qrSpec.viewBoxSize}`}
                className="size-24 text-primary"
                role="img"
                aria-label={`Verification QR code for ${app.referenceNumber}`}
              >
                <rect
                  width={qrSpec.viewBoxSize}
                  height={qrSpec.viewBoxSize}
                  fill="#FFFFFF"
                />
                <path d={qrSpec.pathData} fill="#0A2433" />
              </svg>
              <span className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-primary">
                <ShieldCheck className="size-3 text-gold" aria-hidden="true" />
                <span>Scan to Verify</span>
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border bg-background px-8 py-4 text-xs text-muted-foreground">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1.5">
              <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>{company.officeAddress}</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Phone className="size-3 text-primary" aria-hidden="true" />
                {company.primaryWhatsapp}
                {company.secondaryPhone ? ` / ${company.secondaryPhone}` : ""}
              </span>
              <span>•</span>
              <span>{company.supportEmail}</span>
            </div>
          </div>
          {licenses.length > 0 && (
            <div className="mt-1.5 border-t border-border/70 pt-1.5 text-xs text-muted-foreground">
              {licenses.join(" · ")}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
