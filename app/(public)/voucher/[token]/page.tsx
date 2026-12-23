import type { Metadata } from "next"
import Link from "next/link"
import { forbidden, notFound } from "next/navigation"
import {
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  MessageCircle,
  Plane,
  ShieldCheck,
  Users,
} from "lucide-react"
import { ArabicText } from "@/components/public/arabic-text"
import { GoogleReviewQrCard } from "@/components/public/google-review-qr-card"
import { toWaMeUrl } from "@/components/public/public-utils"
import { resolvePublicVoucherByToken } from "@/components/public/voucher-loader"
import { VoucherPrintButton } from "@/components/public/voucher-print-button"
import {
  buildPublicPassengerManifestSummary,
  formatFlightStopSummary,
  formatTriStateMealShortLabel,
  resolveOrderedHaramainStayDisplay,
} from "@/components/seo/umrah-pricing-helpers"
import { formatDisplayDate } from "@/lib/domain/date-formatters"
import { generateGoogleReviewQrSvg } from "@/lib/seo/google-review-qr"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: {
    absolute: "Official Pilgrimage Confirmation Voucher | Al Ramlah Travels",
  },
  description:
    "Cryptographically signed Haramain pilgrimage service confirmation voucher issued by Al Ramlah Travels with verified KSA hotel, flight, and fleet schedule.",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      noarchive: true,
      nosnippet: true,
    },
  },
}

interface PublicVoucherPageProps {
  params: Promise<{ token: string }>
}

export default async function PublicVoucherPage({
  params,
}: PublicVoucherPageProps) {
  const { token } = await params
  const resolved = await resolvePublicVoucherByToken(token)

  if (!resolved.allowed) {
    if (resolved.httpStatus === 404) {
      notFound()
    }
    if (resolved.reason === "awaiting_supplier_issuance") {
      const waHref = toWaMeUrl(
        resolved.companyInfo.primaryWhatsapp,
        `Assalam-o-Alaikum Al Ramlah Travels, checking on airline and hotel voucher issuance for approved booking ${resolved.referenceNumber}.`
      )
      const isPaidFullHold = resolved.paymentBanner === "PAID IN FULL"
      return (
        <div
          data-voucher-status="200"
          data-voucher-state="awaiting_supplier_issuance"
          className="mx-auto max-w-2xl px-4 py-14 sm:px-6 sm:py-20"
        >
          <article className="overflow-hidden rounded-3xl border-2 border-gold-border/60 bg-card shadow-xl">
            <header className="border-b-4 border-gold bg-gradient-to-r from-sidebar via-primary to-sidebar px-6 py-6 text-center text-primary-foreground sm:px-8">
              <ArabicText className="text-xl text-gold sm:text-2xl">
                بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
              </ArabicText>
              <p className="mt-2 text-xs font-semibold text-gold">
                Approved · Confirming Airline &amp; Hotel Issuance
              </p>
              <h1 className="mt-1 font-heading text-xl font-bold text-primary-foreground sm:text-2xl">
                {resolved.issuanceHoldHeading}
              </h1>
            </header>

            <div
              className={
                isPaidFullHold
                  ? "flex flex-wrap items-center justify-between gap-2 border-b border-status-success-border bg-status-success-bg px-6 py-3 text-xs font-bold text-status-success sm:px-8"
                  : "flex flex-wrap items-center justify-between gap-2 border-b border-gold-border bg-accent/55 px-6 py-3 text-xs font-bold text-primary sm:px-8"
              }
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span>{resolved.paymentBanner}</span>
              </span>
              <span className="font-mono tabular-nums">
                {isPaidFullHold
                  ? `Total Settled: PKR ${resolved.grandTotalPkr.toLocaleString()}`
                  : `Verified Paid: PKR ${resolved.amountPaidPkr.toLocaleString()} · Balance: PKR ${resolved.balanceDuePkr.toLocaleString()}`}
              </span>
            </div>

            <div className="flex flex-col gap-5 p-6 text-center sm:p-8">
              <div className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-gold-border/60 bg-secondary text-primary">
                <Clock className="size-7 text-gold-text" aria-hidden="true" />
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold text-primary">
                  Pilgrim: {resolved.customerName} · Ref{" "}
                  <span className="font-mono tabular-nums">
                    {resolved.referenceNumber}
                  </span>
                </p>
                <p className="mx-auto max-w-lg text-sm leading-relaxed text-muted-foreground">
                  {resolved.issuanceHoldMessage}
                </p>
              </div>

              <div className="flex flex-col items-center justify-center gap-3 pt-2 sm:flex-row">
                <Link
                  href={`/track?trackRef=${encodeURIComponent(resolved.referenceNumber)}`}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:w-auto sm:text-sm"
                >
                  Return to Live Status Tracker
                </Link>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="voucher_issuance_hold"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:w-auto sm:text-sm"
                >
                  <MessageCircle
                    className="size-4 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>Message Operations Desk</span>
                </a>
              </div>
            </div>
          </article>
        </div>
      )
    }
    forbidden()
  }

  const { application: app, companyInfo, qrSpec } = resolved
  const isPaidFull = resolved.paymentStatus === "paid_in_full"
  const isLandOnly =
    app.packageMode === "land_only" ||
    (!app.includeFlights && app.source === "group_booking")
  const landOnlyArrivalDate =
    app.landOnly?.preferredArrivalDate ?? app.ksaArrivalDate
  const landOnlyDepartureDate =
    app.landOnly?.calculatedDepartureDate ?? app.ksaDepartureDate
  const passengerManifest = buildPublicPassengerManifestSummary({
    adults: app.adults,
    children: app.children,
    childrenWithoutBed: app.childrenWithoutBed,
    infants: app.infants,
    totalPassportCount: app.totalPassportCount,
    source: app.source,
    includeFlights: app.includeFlights,
    includeHotels: app.includeHotels,
    packageMode: isLandOnly ? "land_only" : app.packageMode,
    hasGroupTicket: Boolean(app.groupTicket),
  })
  const ticketStopInfo = app.groupTicket
    ? formatFlightStopSummary({
        isDirect: app.groupTicket.isDirect,
        stopsCount: app.groupTicket.stopsCount,
        viaAirportCode: app.groupTicket.viaAirportCode,
        segments: app.groupTicket.segments,
      })
    : null
  const groupFlightStopInfo =
    app.groupItinerary.flight?.kind === "group_package"
      ? formatFlightStopSummary({
          isDirect: app.groupItinerary.flight.isDirect,
          stopsCount: app.groupItinerary.flight.stopsCount,
          viaAirportCode: app.groupItinerary.flight.viaAirportCode,
          segments: app.groupItinerary.flight.segments,
        })
      : null
  const orderedStayDisplay = resolveOrderedHaramainStayDisplay({
    arrivalAirportCode: app.entryAirport,
    citySequence: app.groupItinerary.citySequence,
    stays: app.groupItinerary.stays,
    packageMode: isLandOnly ? "land_only" : "with_flight",
  })
  const orderedGroupStays =
    orderedStayDisplay.startsInMadinah &&
    app.groupItinerary.stays.length === 2 &&
    app.groupItinerary.stays[0]?.city === "makkah" &&
    app.groupItinerary.stays[1]?.city === "madinah"
      ? [app.groupItinerary.stays[1]!, app.groupItinerary.stays[0]!]
      : app.groupItinerary.stays
  const reviewQrSvg = await generateGoogleReviewQrSvg()

  return (
    <div
      data-voucher-status="200"
      className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 print:p-0"
    >
      {/* Top Action Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/track?trackRef=${encodeURIComponent(app.referenceNumber)}`}
          className="text-xs font-semibold text-primary hover:underline sm:text-sm"
        >
          &larr; Return to Application Status Tracker
        </Link>
        <VoucherPrintButton />
      </div>

      {/* Main Luxury Haramain Confirmation Voucher */}
      <article className="overflow-hidden rounded-3xl border-2 border-gold-border/60 bg-card shadow-xl print:rounded-none print:border print:shadow-none">
        {/* Sacred Bismillah Header */}
        <header className="border-b-4 border-gold bg-gradient-to-r from-sidebar via-primary to-sidebar px-6 py-7 text-primary-foreground sm:px-10">
          <div className="border-b border-primary-foreground/15 pb-4 text-center">
            <ArabicText className="text-xl text-gold sm:text-2xl">
              بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
            </ArabicText>
          </div>

          <div className="mt-5 flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-primary-foreground sm:text-3xl">
                {resolved.legalEntityName}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-border/50 bg-gold/20 px-3 py-0.5 text-xs font-semibold text-primary-foreground">
                  <ShieldCheck className="size-3.5 text-gold" />
                  Official Haramain Service Voucher
                </span>
              </div>
              <p className="max-w-md text-xs text-primary-foreground/80">
                {companyInfo.officeAddress}
              </p>
              <p className="text-xs text-gold tabular-nums">
                Hotline:{" "}
                <span className="font-mono">{companyInfo.hotlineDisplay}</span>{" "}
                · {companyInfo.supportEmail}
              </p>
            </div>

            {/* Cryptographic QR Verification Card */}
            <div className="flex items-center gap-4 self-start rounded-2xl border border-gold-border/50 bg-background p-3 text-primary shadow-md md:self-auto">
              <svg
                viewBox={`0 0 ${qrSpec.viewBoxSize} ${qrSpec.viewBoxSize}`}
                width={88}
                height={88}
                role="img"
                aria-label={`Verification QR code for voucher ${app.referenceNumber}`}
                className="shrink-0 rounded-lg border border-border bg-background"
              >
                <rect
                  width={qrSpec.viewBoxSize}
                  height={qrSpec.viewBoxSize}
                  fill="#FFFFFF"
                />
                <path d={qrSpec.pathData} fill="#0A2433" />
              </svg>
              <div className="flex flex-col gap-1 pr-1">
                <span className="block text-xs font-semibold text-gold-text">
                  Booking Reference
                </span>
                <span className="block font-mono text-base font-black text-primary tabular-nums sm:text-lg">
                  {app.referenceNumber}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-success">
                  <CheckCircle2 className="size-3" />
                  QR Capability Signed
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Payment Verification Status Banner (OD-04) */}
        <div
          className={
            isPaidFull
              ? "flex flex-wrap items-center justify-between gap-2 border-b border-status-success-border bg-status-success-bg px-6 py-3.5 text-status-success sm:px-10"
              : "flex flex-wrap items-center justify-between gap-2 border-b border-status-warning-border bg-status-warning-bg px-6 py-3.5 text-status-warning sm:px-10"
          }
        >
          <div className="flex items-center gap-2 text-xs font-extrabold sm:text-sm">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{resolved.paymentBanner}</span>
          </div>
          <div className="font-mono text-xs font-bold tabular-nums sm:text-sm">
            {isPaidFull ? (
              <span>
                Total Settled: PKR {resolved.grandTotalPkr.toLocaleString()}{" "}
                (Paid in Full)
              </span>
            ) : (
              <span>
                Verified Paid: PKR {resolved.amountPaidPkr.toLocaleString()} ·
                Balance Due: PKR {resolved.balanceDuePkr.toLocaleString()}
              </span>
            )}
          </div>
        </div>

        {/* Voucher Body */}
        <div className="flex flex-col gap-8 p-6 sm:p-10">
          {/* Pilgrim & Travel Overview */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-background p-5 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                <Users className="size-3.5 text-gold" />
                Lead Pilgrim &amp; Party
              </span>
              <p className="text-base font-bold text-primary">
                {app.customerName}
              </p>
              <p className="text-xs text-muted-foreground">
                City: {app.customerCity}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {passengerManifest.partyBreakdownText} ·{" "}
                {passengerManifest.totalPassports}{" "}
                {passengerManifest.totalPassports === 1
                  ? "Passport"
                  : "Passports"}
                {passengerManifest.capacitySummaryText
                  ? ` · ${passengerManifest.capacitySummaryText}`
                  : ""}
              </p>
            </div>

            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                <Calendar className="size-3.5 text-gold" />
                {isLandOnly
                  ? "Land-Only Ground Schedule"
                  : "Kingdom Travel Window"}
              </span>
              <p className="text-base font-bold text-primary tabular-nums">
                {isLandOnly
                  ? landOnlyArrivalDate && landOnlyDepartureDate
                    ? `${formatDisplayDate(landOnlyArrivalDate)} → ${formatDisplayDate(landOnlyDepartureDate)}`
                    : landOnlyArrivalDate
                      ? `Preferred Arrival: ${formatDisplayDate(landOnlyArrivalDate)}`
                      : "Flexible Land-Only Arrival (Confirmed with Desk)"
                  : app.ksaArrivalDate || app.ksaDepartureDate
                    ? `${formatDisplayDate(app.ksaArrivalDate, "TBA")} → ${formatDisplayDate(app.ksaDepartureDate, "TBA")}`
                    : "Schedule Confirmed Upon Issuance"}
              </p>
              <p className="text-xs text-muted-foreground">
                {app.groupPackageTitle
                  ? [
                      `${app.groupPackageTitle}${
                        app.groupDepartureCode
                          ? ` (Batch ${app.groupDepartureCode})`
                          : ""
                      }`,
                      app.groupItinerary.selectedRoomTierLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : [
                      app.entryAirport ? `Entry: ${app.entryAirport}` : null,
                      app.exitAirport ? `Exit: ${app.exitAirport}` : null,
                      app.calculatedVisaTier
                        ? `Visa: ${app.calculatedVisaTier.replace("_", " ")}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(", ") || "Custom Haramain Dossier"}
              </p>
            </div>
          </div>

          {/* Land-Only Ground Arrival & Own-Flight Schedule (`FLOW-21`) */}
          {isLandOnly && (
            <section className="flex flex-col gap-2.5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
                <Compass className="size-4 text-gold" aria-hidden="true" />
                Land-Only Arrival &amp; Own-Flight Details (Flights Excluded)
              </h2>
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-popover p-4 text-xs text-foreground sm:grid-cols-2 sm:text-sm">
                <div>
                  <span className="block font-semibold text-primary">
                    Preferred KSA Arrival
                  </span>
                  <span className="font-mono tabular-nums">
                    {landOnlyArrivalDate
                      ? formatDisplayDate(landOnlyArrivalDate)
                      : "Flexible (Coordinated Directly with Desk)"}
                  </span>
                </div>
                <div>
                  <span className="block font-semibold text-primary">
                    Own-Flight Reference
                  </span>
                  <span>
                    {app.landOnly?.ownFlightDetails ||
                      "Pilgrim-arranged international flight"}
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Flight Routing (if included) */}
          {app.includeFlights && (
            <section className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
                  <Plane className="size-4 text-gold" />
                  Confirmed Flight Routing Parameters
                </h2>
                {ticketStopInfo && !ticketStopInfo.isDirect ? (
                  <span className="rounded-md border border-gold-border/60 bg-accent/60 px-2 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                    {ticketStopInfo.badgeLabel}
                  </span>
                ) : groupFlightStopInfo && !groupFlightStopInfo.isDirect ? (
                  <span className="rounded-md border border-gold-border/60 bg-accent/60 px-2 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                    {groupFlightStopInfo.badgeLabel}
                  </span>
                ) : null}
              </div>
              {app.groupTicket ? (
                <div className="flex flex-col gap-3 rounded-2xl border border-border bg-popover p-4 text-xs text-foreground sm:text-sm">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                    <div>
                      <span className="block font-semibold text-primary">
                        Carrier &amp; Sector
                      </span>
                      <span>
                        {app.groupTicket.airlineName} · {app.groupTicket.sector}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        Ticket:{" "}
                        <span className="font-mono tabular-nums">
                          {app.groupTicket.ticketCode}
                        </span>
                      </span>
                    </div>
                    <div>
                      <span className="block font-semibold text-primary">
                        Outbound Flight
                      </span>
                      <span className="font-mono tabular-nums">
                        {app.groupTicket.outboundFlightNumber} ·{" "}
                        {formatDisplayDate(app.groupTicket.outboundDate)}
                        {app.groupTicket.outboundTime
                          ? ` (${app.groupTicket.outboundTime})`
                          : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block font-semibold text-primary">
                        {app.groupTicket.returnDate
                          ? "Return Flight"
                          : "Trip Type"}
                      </span>
                      <span className="font-mono tabular-nums">
                        {app.groupTicket.returnDate
                          ? `${app.groupTicket.returnFlightNumber ?? "Confirmed"} · ${formatDisplayDate(app.groupTicket.returnDate)}${
                              app.groupTicket.returnTime
                                ? ` (${app.groupTicket.returnTime})`
                                : ""
                            }`
                          : app.groupTicket.isRoundTrip
                            ? "Round Trip"
                            : "One-Way Sector"}
                      </span>
                    </div>
                    <div>
                      <span className="block font-semibold text-primary">
                        Baggage &amp; Service
                      </span>
                      <span>
                        {app.groupTicket.baggageAllowance ?? "Airline Standard"}
                        {" · "}
                        {formatTriStateMealShortLabel(
                          app.groupTicket.mealIncluded
                        )}
                      </span>
                    </div>
                  </div>
                  {ticketStopInfo &&
                  !ticketStopInfo.isDirect &&
                  (ticketStopInfo.outboundLegs.length > 0 ||
                    ticketStopInfo.viaCode) ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 text-xs text-muted-foreground tabular-nums">
                      <span className="font-semibold text-primary">
                        Transit ({ticketStopInfo.badgeLabel}):
                      </span>
                      {ticketStopInfo.outboundLegs.map((leg, idx) => (
                        <span key={`vch-tkt-out-${idx}`}>
                          Leg {idx + 1}:{" "}
                          <span className="font-mono font-semibold text-foreground">
                            {leg.from} → {leg.to}
                          </span>
                          {leg.flightNumber ? (
                            <>
                              {" "}
                              (
                              <span className="font-mono">
                                {leg.flightNumber}
                              </span>
                              )
                            </>
                          ) : null}
                          {leg.departureTime && leg.arrivalTime ? (
                            <>
                              {" "}
                              <span className="font-mono">
                                {leg.departureTime}
                              </span>{" "}
                              to{" "}
                              <span className="font-mono">
                                {leg.arrivalTime}
                              </span>
                            </>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : app.groupItinerary.flight?.kind === "group_package" ? (
                <div className="flex flex-col gap-3 rounded-2xl border border-border bg-popover p-4 text-xs text-foreground sm:text-sm">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
                    <div>
                      <span className="block font-semibold text-primary">
                        Origin Gateway
                      </span>
                      <span>
                        {app.departureCityLabel ??
                          app.groupItinerary.flight.departureCityLabel ??
                          "Pakistan International Gateway"}
                      </span>
                    </div>
                    <div>
                      <span className="block font-semibold text-primary">
                        Carrier &amp; Batch
                      </span>
                      <span>
                        {app.airlineLabel ??
                          app.groupItinerary.flight.airlineLabel ??
                          "Group Allocation"}
                        {app.groupItinerary.flight.batchCode
                          ? ` · ${app.groupItinerary.flight.batchCode}`
                          : ""}
                      </span>
                    </div>
                    {app.groupItinerary.flight.outboundFlightNumber && (
                      <div>
                        <span className="block font-semibold text-primary">
                          Outbound Flight
                        </span>
                        <span className="font-mono tabular-nums">
                          {app.groupItinerary.flight.outboundFlightNumber}
                          {app.groupItinerary.flight.departureDate
                            ? ` · ${formatDisplayDate(app.groupItinerary.flight.departureDate)}`
                            : ""}
                        </span>
                      </div>
                    )}
                    {(app.groupItinerary.flight.returnFlightNumber ||
                      app.groupItinerary.flight.baggageAllowance) && (
                      <div>
                        <span className="block font-semibold text-primary">
                          {app.groupItinerary.flight.returnFlightNumber
                            ? "Return Flight"
                            : "Baggage Allowance"}
                        </span>
                        <span className="font-mono tabular-nums">
                          {app.groupItinerary.flight.returnFlightNumber
                            ? `${app.groupItinerary.flight.returnFlightNumber}${
                                app.groupItinerary.flight.returnDate
                                  ? ` · ${formatDisplayDate(app.groupItinerary.flight.returnDate)}`
                                  : ""
                              }`
                            : app.groupItinerary.flight.baggageAllowance}
                        </span>
                      </div>
                    )}
                  </div>
                  {groupFlightStopInfo &&
                  !groupFlightStopInfo.isDirect &&
                  (groupFlightStopInfo.outboundLegs.length > 0 ||
                    groupFlightStopInfo.viaCode) ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 text-xs text-muted-foreground tabular-nums">
                      <span className="font-semibold text-primary">
                        Transit ({groupFlightStopInfo.badgeLabel}):
                      </span>
                      {groupFlightStopInfo.outboundLegs.map((leg, idx) => (
                        <span key={`vch-grp-out-${idx}`}>
                          Out Leg {idx + 1}:{" "}
                          <span className="font-mono font-semibold text-foreground">
                            {leg.from} → {leg.to}
                          </span>
                          {leg.flightNumber ? (
                            <>
                              {" "}
                              (
                              <span className="font-mono">
                                {leg.flightNumber}
                              </span>
                              )
                            </>
                          ) : null}
                        </span>
                      ))}
                      {groupFlightStopInfo.returnLegs.map((leg, idx) => (
                        <span key={`vch-grp-ret-${idx}`}>
                          Ret Leg {idx + 1}:{" "}
                          <span className="font-mono font-semibold text-foreground">
                            {leg.from} → {leg.to}
                          </span>
                          {leg.flightNumber ? (
                            <>
                              {" "}
                              (
                              <span className="font-mono">
                                {leg.flightNumber}
                              </span>
                              )
                            </>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {(app.groupItinerary.flight.baggageAllowance ||
                    app.groupItinerary.flight.flightScheduleSummary ||
                    app.groupItinerary.flight.routingNote) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-2.5 text-xs text-muted-foreground">
                      {app.groupItinerary.flight.baggageAllowance &&
                        app.groupItinerary.flight.returnFlightNumber && (
                          <span>
                            <strong className="text-primary">Baggage:</strong>{" "}
                            {app.groupItinerary.flight.baggageAllowance}
                          </span>
                        )}
                      {app.groupItinerary.flight.flightScheduleSummary && (
                        <span>
                          <strong className="text-primary">Schedule:</strong>{" "}
                          {app.groupItinerary.flight.flightScheduleSummary}
                        </span>
                      )}
                      {app.groupItinerary.flight.routingNote && (
                        <span>
                          <strong className="text-primary">Routing:</strong>{" "}
                          {app.groupItinerary.flight.routingNote}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-popover p-4 text-xs text-foreground sm:text-sm">
                  <div>
                    <span className="font-semibold text-primary">
                      Origin Gateway:
                    </span>{" "}
                    {app.departureCityLabel ?? "Pakistan International Gateway"}
                  </div>
                  <div>
                    <span className="font-semibold text-primary">
                      KSA Sectors:
                    </span>{" "}
                    {app.entryAirport ??
                      orderedStayDisplay.arrivalAirportCode ??
                      "JED"}{" "}
                    /{" "}
                    {app.exitAirport ??
                      (orderedStayDisplay.startsInMadinah ? "JED" : "MED")}
                  </div>
                  <div>
                    <span className="font-semibold text-primary">Carrier:</span>{" "}
                    {app.airlineLabel ?? "Agency Confirmed Allocation"}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Hotel Stays */}
          {app.includeHotels &&
            (app.hotelStays.length > 0 ||
              app.groupItinerary.stays.length > 0) && (
              <section className="flex flex-col gap-3">
                <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
                  <Building2 className="size-4 text-gold" aria-hidden="true" />
                  Haramain Accommodation Schedule
                </h2>
                <div className="grid grid-cols-1 gap-3">
                  {app.hotelStays.length > 0
                    ? app.hotelStays.map((stay) => (
                        <div
                          key={stay.stayOrder}
                          className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-popover p-4 sm:flex-row sm:items-center"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                                Stay {stay.stayOrder} ·{" "}
                                {stay.city === "makkah" ? "Makkah" : "Madinah"}
                              </span>
                              {stay.starRating && (
                                <span className="text-xs font-semibold text-gold-text">
                                  {stay.starRating}-Star
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-bold text-primary sm:text-base">
                              {stay.hotelName}
                            </h3>
                            {stay.distanceLabel && (
                              <p className="text-xs text-muted-foreground">
                                {stay.distanceLabel}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-col gap-1 text-left text-xs tabular-nums sm:text-right">
                            <p className="font-bold text-foreground">
                              {formatDisplayDate(stay.checkInDate)} &rarr;{" "}
                              {formatDisplayDate(stay.checkOutDate)} (
                              {stay.nights}{" "}
                              {stay.nights === 1 ? "Night" : "Nights"})
                            </p>
                            <p className="font-semibold text-gold-text capitalize">
                              {stay.roomCategory} Allocation ·{" "}
                              {stay.mealPlan.replace("_", " ")}
                            </p>
                          </div>
                        </div>
                      ))
                    : orderedGroupStays.map((stay, idx) => (
                        <div
                          key={`${stay.city}-${idx}`}
                          className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-popover p-4 sm:flex-row sm:items-center"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              <span className="rounded-md bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
                                Stay {idx + 1} ·{" "}
                                {stay.city === "makkah" ? "Makkah" : "Madinah"}
                              </span>
                              {stay.starRating ? (
                                <span className="text-xs font-semibold text-gold-text">
                                  {stay.starRating}-Star
                                </span>
                              ) : null}
                            </div>
                            <h3 className="text-sm font-bold text-primary sm:text-base">
                              {stay.hotelName}
                            </h3>
                            {stay.distanceLabel ? (
                              <p className="text-xs text-muted-foreground">
                                {stay.distanceLabel}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex flex-col gap-1 text-left text-xs tabular-nums sm:text-right">
                            <p className="font-bold text-foreground">
                              {stay.nights > 0
                                ? `${stay.nights} ${stay.nights === 1 ? "Night" : "Nights"} Confirmed`
                                : "Group Block Stay Confirmed"}
                            </p>
                            {app.groupItinerary.selectedRoomTierLabel ? (
                              <p className="font-semibold text-gold-text">
                                {app.groupItinerary.selectedRoomTierLabel}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ))}
                </div>
              </section>
            )}

          {/* Ground Transport */}
          {app.includeTransport && app.transportSegments.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
                <Car className="size-4 text-gold" />
                Kingdom Ground Fleet &amp; Transfers
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {app.transportSegments.map((seg) => (
                  <div
                    key={seg.segmentOrder}
                    className="flex flex-col gap-1 rounded-2xl border border-border bg-popover p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-primary">
                        Leg {seg.segmentOrder}: {seg.sectorLabel}
                      </span>
                      <span className="rounded-full border border-gold-border/40 bg-background px-2 py-0.5 text-xs font-semibold text-gold-text capitalize">
                        {seg.serviceType}
                      </span>
                    </div>
                    <p className="text-muted-foreground tabular-nums">
                      {seg.vehicleQuantity} &times; {seg.vehicleName}
                      {seg.scheduledDate
                        ? `, ${formatDisplayDate(seg.scheduledDate)}`
                        : ""}
                      {seg.pickupTime ? `, ${seg.pickupTime}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Ziyarat */}
          {app.includeZiyarat && app.ziyaratPlaceNames.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-primary">
                <Compass className="size-4 text-gold" />
                Guided Sacred Ziyarat Sanctuaries
              </h2>
              <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-background/50 p-4">
                {app.ziyaratPlaceNames.map((name) => (
                  <span
                    key={name}
                    className="rounded-full border border-border bg-popover px-3 py-1 text-xs font-medium text-primary"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Verified Regulatory Credentials & Emergency Footer */}
          <footer className="flex flex-col justify-between gap-4 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <p className="font-semibold text-primary">
                24/7 Haramain Pilgrim Assistance: {companyInfo.hotlineDisplay}
              </p>
              <p>
                Present this voucher along with valid passports and Umrah eVisas
                at check-in and ground dispatch points.
              </p>
            </div>
            {(resolved.licenses.dtsLicense ||
              resolved.licenses.moraLicense ||
              resolved.licenses.iataCode ||
              resolved.licenses.ntnNumber) && (
              <div className="flex flex-wrap gap-2">
                {resolved.licenses.dtsLicense && (
                  <span className="rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold text-primary">
                    DTS: {resolved.licenses.dtsLicense}
                  </span>
                )}
                {resolved.licenses.moraLicense && (
                  <span className="rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold text-primary">
                    MoRA: {resolved.licenses.moraLicense}
                  </span>
                )}
                {resolved.licenses.iataCode && (
                  <span className="rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold text-primary">
                    IATA: {resolved.licenses.iataCode}
                  </span>
                )}
                {resolved.licenses.ntnNumber && (
                  <span className="rounded-md border border-border bg-background px-2 py-1 text-xs font-semibold text-primary">
                    NTN: {resolved.licenses.ntnNumber}
                  </span>
                )}
              </div>
            )}
          </footer>
        </div>
      </article>

      <GoogleReviewQrCard
        qrSvg={reviewQrSvg}
        variant="voucher"
        officeAddress={companyInfo.officeAddress}
      />
    </div>
  )
}
