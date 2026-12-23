"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Calendar,
  Car,
  Compass,
  FileCheck,
  Lock,
  MapPin,
  MessageSquare,
  Phone,
  Plane,
  Printer,
  ShieldAlert,
  Users,
  X,
} from "lucide-react"

import {
  DEFAULT_SLA_OVERDUE_HOURS,
  StatusBadge,
  TabularPrice,
  isCreatedOverdue,
  useAdminSlaOverdueHours,
} from "@/components/layout/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer"
import { formatWhatsAppPhone, toWaMeUrl } from "@/lib/phone"

export interface QuickDrawerApplicationItem {
  id: string
  referenceNumber: string
  source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
  status:
    | "pending_quote"
    | "quoted"
    | "revision_requested"
    | "approved"
    | "rejected"
    | "cancelled"
  presetMode?: string
  customerName: string
  customerPhone: string
  customerWhatsapp?: string
  customerCity?: string
  adults: number
  children: number
  childrenWithoutBed?: number
  infants: number
  totalPassportCount?: number
  bedAndSeatCount?: number
  includeVisa?: boolean
  includeFlights?: boolean
  includeHotels?: boolean
  includeTransport?: boolean
  includeZiyarat?: boolean
  ksaArrivalDate?: string | null
  ksaDepartureDate?: string | null
  totalKsaDays?: number | null
  citySequence?: string | null
  entryAirport?: string | null
  exitAirport?: string | null
  preferredArrivalDate?: string | null
  ownFlightDetails?: string | null
  isDirectFlight?: boolean | null
  flightStopsCount?: number | null
  viaAirportCode?: string | null
  ticketMealIncluded?: boolean | null
  agreedTotalPkr?: number
  amountPaidPkr?: number
  paymentStatus?: string
  createdAt: Date | string
  quotes?: {
    id: string
    grandTotalPkr: number
    paymentStatus: string
    quotedAt?: Date | null
  }[]
  departureCity?: {
    cityName: string
    airportCode: string
  } | null
  groupPackage?: {
    title: string
    packageMode?: "with_flight" | "land_only"
  } | null
  groupTicket?: {
    ticketCode: string
    sector: string
    mealIncluded?: boolean | null
    isDirect?: boolean | null
    stopsCount?: number | null
    viaAirportCode?: string | null
  } | null
  bookedHotelsSummary?: string | null
  bookedRoomType?: string | null
  supplierName?: string | null
  vendorAdapter?: string | null
  fulfillmentMode?: "held_allotment" | "prepaid_unheld" | "on_request" | null
  bankSettlementReady?: boolean | null
  holdPolicySummary?: string | null
  requiresPortal2fa?: boolean | null
  hasSupplierPnr?: boolean
  voucherHeldForSupplierPnr?: boolean
}

export interface PassengerManifestBreakdown {
  adults: number
  childrenTotal: number
  childrenWithBed: number
  childrenWithoutBed: number
  infants: number
  totalPassports: number
  hotelBeds: number
  flightOrCoachSeats: number
  hasHotelBeds: boolean
  isLandOnly: boolean
  isTicketBooking: boolean
}

export function computePassengerManifestBreakdown(input: {
  adults: number
  children: number
  childrenWithoutBed?: number | null
  infants: number
  totalPassportCount?: number | null
  bedAndSeatCount?: number | null
  source?: string | null
  includeFlights?: boolean | null
  includeHotels?: boolean | null
  packageMode?: string | null
}): PassengerManifestBreakdown {
  const adults = Math.max(0, Math.floor(input.adults))
  const childrenTotal = Math.max(0, Math.floor(input.children))
  const childrenWithoutBed = Math.max(
    0,
    Math.min(childrenTotal, Math.floor(input.childrenWithoutBed ?? 0))
  )
  const childrenWithBed = Math.max(0, childrenTotal - childrenWithoutBed)
  const infants = Math.max(0, Math.floor(input.infants))
  const isTicketBooking = input.source === "group_ticket"
  const hasHotelBeds = !isTicketBooking && input.includeHotels !== false
  const isLandOnly =
    !isTicketBooking &&
    (input.packageMode === "land_only" ||
      (input.includeFlights === false && hasHotelBeds))
  const hotelBeds = hasHotelBeds ? adults + childrenWithBed : 0
  const flightOrCoachSeats =
    typeof input.bedAndSeatCount === "number" && input.bedAndSeatCount >= 0
      ? Math.max(adults + childrenTotal, Math.floor(input.bedAndSeatCount))
      : adults + childrenTotal
  const totalPassports =
    typeof input.totalPassportCount === "number" && input.totalPassportCount > 0
      ? Math.floor(input.totalPassportCount)
      : adults + childrenTotal + infants

  return {
    adults,
    childrenTotal,
    childrenWithBed,
    childrenWithoutBed,
    infants,
    totalPassports,
    hotelBeds,
    flightOrCoachSeats,
    hasHotelBeds,
    isLandOnly,
    isTicketBooking,
  }
}

export function formatTriStateMealLabel(
  mealIncluded: boolean | null | undefined
): string {
  if (mealIncluded === true) return "In-Flight Meal Included"
  if (mealIncluded === false) return "No In-Flight Meal"
  return "Meal Per Carrier Policy"
}

interface ApplicationQuickDrawerProps {
  application: QuickDrawerApplicationItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  slaHours?: number
  nowMs?: number
  isSuperAdmin?: boolean
}

function getSourceLabel(source: QuickDrawerApplicationItem["source"]): string {
  switch (source) {
    case "custom_builder":
      return "Custom Builder"
    case "group_booking":
      return "Group Package"
    case "group_ticket":
      return "Group Ticket"
    case "hajj_inquiry":
      return "Hajj Inquiry"
  }
}

export function ApplicationQuickDrawer({
  application,
  open,
  onOpenChange,
  slaHours,
  nowMs = 0,
  isSuperAdmin = false,
}: ApplicationQuickDrawerProps) {
  const contextSlaHours = useAdminSlaOverdueHours()
  const [clientNowMs, setClientNowMs] = React.useState<number>(0)

  React.useEffect(() => {
    if (nowMs > 0) return
    const timer = window.setTimeout(() => {
      setClientNowMs(Date.now())
    }, 0)
    return () => window.clearTimeout(timer)
  }, [nowMs])

  if (!application) {
    return (
      <Drawer open={false} onOpenChange={onOpenChange} swipeDirection="right">
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>Application Preview</DrawerTitle>
          </DrawerHeader>
        </DrawerContent>
      </Drawer>
    )
  }

  const effectiveSlaHours =
    typeof slaHours === "number" && Number.isFinite(slaHours) && slaHours > 0
      ? slaHours
      : typeof contextSlaHours === "number" &&
          Number.isFinite(contextSlaHours) &&
          contextSlaHours > 0
        ? contextSlaHours
        : DEFAULT_SLA_OVERDUE_HOURS
  const effectiveNowMs = nowMs > 0 ? nowMs : clientNowMs

  const latestQuote = application.quotes?.[0]
  const resolvedTotalPkr =
    application.agreedTotalPkr && application.agreedTotalPkr > 0
      ? application.agreedTotalPkr
      : (latestQuote?.grandTotalPkr ?? 0)
  const paidPkr = application.amountPaidPkr ?? 0
  const balanceDuePkr = Math.max(0, resolvedTotalPkr - paidPkr)
  const resolvedPaymentStatus =
    application.paymentStatus ?? latestQuote?.paymentStatus ?? "unpaid"

  const isPrepaidOrUnbankedHold =
    typeof application.voucherHeldForSupplierPnr === "boolean"
      ? application.voucherHeldForSupplierPnr
      : (application.fulfillmentMode === "prepaid_unheld" ||
          application.bankSettlementReady === false) &&
        application.hasSupplierPnr !== true

  const voucherReady =
    application.status === "approved" &&
    resolvedTotalPkr > 0 &&
    (resolvedPaymentStatus === "deposit_paid" ||
      resolvedPaymentStatus === "paid_in_full") &&
    !isPrepaidOrUnbankedHold

  const createdMs = new Date(application.createdAt).getTime()
  const elapsedHours =
    effectiveNowMs > 0 && Number.isFinite(createdMs)
      ? Math.floor(Math.max(0, effectiveNowMs - createdMs) / 3_600_000)
      : 0
  const isOverdue =
    application.status === "pending_quote" &&
    effectiveNowMs > 0 &&
    isCreatedOverdue(application.createdAt, effectiveSlaHours, effectiveNowMs)

  const cleanWa = formatWhatsAppPhone(
    application.customerWhatsapp || application.customerPhone
  )
  const waMessage = `Assalam-o-Alaikum ${application.customerName}, regarding your Al Ramlah Travels inquiry (${application.referenceNumber}).`
  const waUrl = toWaMeUrl(cleanWa, waMessage)

  const manifest = computePassengerManifestBreakdown({
    adults: application.adults,
    children: application.children,
    childrenWithoutBed: application.childrenWithoutBed,
    infants: application.infants,
    totalPassportCount: application.totalPassportCount,
    bedAndSeatCount: application.bedAndSeatCount,
    source: application.source,
    includeFlights: application.includeFlights,
    includeHotels: application.includeHotels,
    packageMode: application.groupPackage?.packageMode ?? null,
  })

  const effectiveStopsCount =
    application.flightStopsCount ?? application.groupTicket?.stopsCount ?? 0
  const effectiveViaCode =
    application.viaAirportCode ?? application.groupTicket?.viaAirportCode ?? null
  const effectiveIsConnecting =
    effectiveStopsCount > 0 ||
    application.isDirectFlight === false ||
    application.groupTicket?.isDirect === false
  const effectiveTicketMeal =
    application.ticketMealIncluded !== undefined
      ? application.ticketMealIncluded
      : application.groupTicket?.mealIncluded
  const isMadinahFirst =
    application.entryAirport?.toUpperCase() === "MED" ||
    application.citySequence === "madinah_makkah" ||
    application.citySequence === "madinah_makkah_madinah" ||
    application.citySequence === "madinah_only"

  return (
    <Drawer open={open} onOpenChange={onOpenChange} swipeDirection="right">
      <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:28rem]">
        <DrawerHeader className="flex flex-col gap-2 border-b border-border bg-secondary/40 p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-sm font-bold text-primary">
                  {application.referenceNumber}
                </span>
                <Badge variant="outline" className="text-xs font-medium">
                  {getSourceLabel(application.source)}
                </Badge>
                {application.bookedRoomType && (
                  <Badge
                    variant="outline"
                    className="border-border bg-card text-xs font-medium text-foreground capitalize"
                  >
                    {application.bookedRoomType.replace(/_/g, " ")} Room
                  </Badge>
                )}
                {isSuperAdmin === true && application.supplierName && (
                  <Badge
                    variant="outline"
                    className="border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
                  >
                    {application.supplierName}
                    {application.vendorAdapter &&
                    application.vendorAdapter !== "manual"
                      ? ` · ${application.vendorAdapter.replace(/_mcp$/i, "")}`
                      : ""}
                  </Badge>
                )}
              </div>
              <DrawerTitle className="font-display text-lg font-bold text-foreground">
                {application.customerName}
              </DrawerTitle>
            </div>

            <DrawerClose
              render={
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Close quick dossier drawer"
                />
              }
            >
              <X className="size-4" aria-hidden="true" />
            </DrawerClose>
          </div>

          <DrawerDescription className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="size-3" aria-hidden="true" />
              {application.customerCity || "Pakistan"}
            </span>
            <StatusBadge
              status={application.status}
              createdAt={application.createdAt}
              slaOverdueHours={effectiveSlaHours}
              nowMs={effectiveNowMs > 0 ? effectiveNowMs : undefined}
              showSlaWarning={false}
            />
            {isOverdue && (
              <Badge
                variant="outline"
                title={`Quote is overdue SLA (more than ${effectiveSlaHours} ${effectiveSlaHours === 1 ? "hour" : "hours"} in pending queue)`}
                className="gap-1 rounded-full border-status-danger-border bg-status-danger-bg px-2 py-0.5 text-[11px] font-semibold text-status-danger tabular-nums shadow-2xs select-none"
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 animate-pulse rounded-full bg-status-danger motion-reduce:animate-none"
                />
                <span className="font-mono tabular-nums">
                  SLA Overdue · {Math.max(effectiveSlaHours, elapsedHours)}h+
                </span>
              </Badge>
            )}
          </DrawerDescription>
        </DrawerHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 text-xs">
          {/* Quick Contact Links */}
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`tel:${application.customerPhone}`}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 font-mono text-xs font-medium text-foreground transition-colors hover:bg-secondary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
            >
              <Phone className="size-3.5 text-primary" aria-hidden="true" />
              <span>{application.customerPhone}</span>
            </a>

            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-1.5 text-xs font-semibold text-status-success transition-colors hover:bg-status-success-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
              >
                <MessageSquare className="size-3.5" aria-hidden="true" />
                <span>WhatsApp Chat</span>
              </a>
            )}
          </div>

          {/* Operational Fulfillment Policy Cue (T-061 compliant: vendor-neutral for staff, full policy for super_admin) */}
          {(application.fulfillmentMode ||
            application.bankSettlementReady === false ||
            isPrepaidOrUnbankedHold ||
            (isSuperAdmin && application.requiresPortal2fa)) && (
            <div
              className={`flex flex-col gap-1.5 rounded-xl border p-3 text-xs ${
                isPrepaidOrUnbankedHold
                  ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                  : "border-border bg-secondary/40 text-foreground"
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                {isPrepaidOrUnbankedHold ? (
                  <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert
                    className="size-3.5 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {application.fulfillmentMode === "prepaid_unheld"
                    ? "Prepaid Unheld Allotment"
                    : application.fulfillmentMode === "on_request"
                      ? "On-Request Seat Confirmation"
                      : application.bankSettlementReady === false
                        ? "Settlement Bank Pending"
                        : "Held Allotment"}
                </span>
                {isSuperAdmin && application.requiresPortal2fa && (
                  <Badge
                    variant="outline"
                    className="border-status-warning-border bg-card text-[11px] font-semibold text-status-warning"
                  >
                    Portal 2FA
                  </Badge>
                )}
              </div>
              {isPrepaidOrUnbankedHold && (
                <p className="text-[11px] leading-relaxed">
                  QR Voucher held until Supplier PNR is saved in the booking
                  dossier.
                </p>
              )}
              {isSuperAdmin && application.holdPolicySummary && (
                <p className="text-[11px] text-muted-foreground">
                  {application.holdPolicySummary}
                </p>
              )}
            </div>
          )}

          {/* Pilgrim Breakdown (`FLOW-12` / `FLOW-03`) */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5 font-semibold text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5 text-primary" aria-hidden="true" />
                <span>Passenger Manifest</span>
              </span>
              <span className="text-[11px] tabular-nums">
                <span className="font-mono font-bold">{manifest.totalPassports}</span>{" "}
                Passports
              </span>
            </div>

            {!manifest.hasHotelBeds ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    Adults
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.adults}
                  </span>
                </div>
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    Children
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.childrenTotal}
                  </span>
                </div>
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    {manifest.isTicketBooking || application.includeFlights
                      ? "Infants (Lap)"
                      : "Infants"}
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.infants}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    Adults
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.adults}
                  </span>
                </div>
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    Child w/ Bed
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.childrenWithBed}
                  </span>
                </div>
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    Child w/o Bed
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.childrenWithoutBed}
                  </span>
                </div>
                <div className="rounded-lg bg-card p-2">
                  <span className="block text-[11px] text-muted-foreground">
                    Infants
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.infants}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2 text-[11px] text-muted-foreground tabular-nums">
              {manifest.hasHotelBeds && (
                <Badge
                  variant="outline"
                  className="border-border bg-card text-[11px] font-semibold text-foreground tabular-nums"
                >
                  <span className="font-mono">{manifest.hotelBeds}</span> Hotel{" "}
                  {manifest.hotelBeds === 1 ? "Bed" : "Beds"}
                </Badge>
              )}
              {manifest.isTicketBooking ? (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] font-semibold text-primary tabular-nums"
                >
                  <span className="font-mono">{manifest.flightOrCoachSeats}</span>{" "}
                  Flight Seats
                </Badge>
              ) : application.includeFlights === true ||
                (application.includeFlights === undefined &&
                  !manifest.isLandOnly) ? (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] font-semibold text-primary tabular-nums"
                >
                  <span className="font-mono">{manifest.flightOrCoachSeats}</span>{" "}
                  {application.includeTransport === false &&
                  !manifest.hasHotelBeds
                    ? "Flight Seats"
                    : "Flight/Coach Seats"}
                </Badge>
              ) : application.includeTransport ? (
                <Badge
                  variant="outline"
                  className="border-border bg-card text-[11px] font-semibold text-foreground tabular-nums"
                >
                  <span className="font-mono">{manifest.flightOrCoachSeats}</span>{" "}
                  {manifest.isLandOnly
                    ? "Coach Seats (Land-Only)"
                    : "Coach Seats"}
                </Badge>
              ) : null}
              <Badge
                variant="outline"
                className="border-border bg-card text-[11px] font-medium text-muted-foreground tabular-nums"
              >
                <span className="font-mono">{manifest.infants}</span> Infant{" "}
                {manifest.infants === 1 ? "Passport" : "Passports"}
              </Badge>
            </div>
          </div>

          {/* Itinerary & Dates */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-semibold text-foreground">
                Itinerary &amp; Schedule
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {manifest.isLandOnly && (
                  <Badge
                    variant="outline"
                    className="border-gold-border bg-accent text-[11px] font-semibold text-gold-text"
                  >
                    Land-Only
                  </Badge>
                )}
                {!manifest.isLandOnly && effectiveIsConnecting && (
                  <Badge
                    variant="outline"
                    className="border-status-warning-border bg-status-warning-bg font-mono text-[11px] font-semibold text-status-warning"
                  >
                    {effectiveStopsCount > 0 ? `${effectiveStopsCount}-Stop` : "1-Stop"}
                    {effectiveViaCode ? ` via ${effectiveViaCode}` : ""}
                  </Badge>
                )}
                {isMadinahFirst && (
                  <Badge
                    variant="outline"
                    className="border-status-info-border bg-status-info-bg text-[11px] font-semibold text-status-info"
                  >
                    Madinah First (MED)
                  </Badge>
                )}
              </div>
            </div>

            {application.groupPackage?.title && (
              <p className="font-medium text-primary">
                {application.groupPackage.title}
              </p>
            )}

            {application.groupTicket && (
              <div className="flex flex-col gap-0.5">
                <p className="font-mono font-semibold text-primary">
                  {application.groupTicket.ticketCode} ·{" "}
                  {application.groupTicket.sector}
                </p>
                <span className="text-[11px] text-muted-foreground">
                  {formatTriStateMealLabel(effectiveTicketMeal)}
                </span>
              </div>
            )}

            {(application.bookedHotelsSummary || application.bookedRoomType) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-secondary/50 px-2.5 py-2 text-xs text-foreground">
                <Building2
                  className="size-3.5 shrink-0 text-gold-text"
                  aria-hidden="true"
                />
                <span className="font-medium">
                  {application.bookedHotelsSummary || "Booked Hotel Tier"}
                </span>
                {application.bookedRoomType && (
                  <span className="text-muted-foreground capitalize">
                    ({application.bookedRoomType.replace(/_/g, " ")})
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
              {!manifest.isLandOnly && application.departureCity && (
                <span className="inline-flex items-center gap-1">
                  <Plane className="size-3.5 text-gold-text" aria-hidden="true" />
                  <span>
                    {application.departureCity.cityName} (
                    {application.departureCity.airportCode})
                    {application.entryAirport
                      ? ` → ${application.entryAirport}`
                      : ""}
                  </span>
                </span>
              )}

              {manifest.isLandOnly ? (
                <div className="flex flex-col gap-0.5 text-foreground">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>
                      {application.preferredArrivalDate ||
                      application.ksaArrivalDate
                        ? `Preferred Arrival: ${
                            application.preferredArrivalDate ??
                            application.ksaArrivalDate
                          }`
                        : "Flexible KSA Arrival (Own Flights)"}
                    </span>
                    {application.totalKsaDays ? (
                      <span>({application.totalKsaDays}d)</span>
                    ) : null}
                  </span>
                  {application.ownFlightDetails && (
                    <span className="text-[11px] text-muted-foreground">
                      Own Flight: {application.ownFlightDetails}
                    </span>
                  )}
                </div>
              ) : (
                (application.ksaArrivalDate || application.ksaDepartureDate) && (
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Calendar
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>
                      {application.ksaArrivalDate ?? "TBD"} →{" "}
                      {application.ksaDepartureDate ?? "TBD"}
                    </span>
                    {application.totalKsaDays && (
                      <span>({application.totalKsaDays}d)</span>
                    )}
                  </span>
                )
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {application.includeVisa && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <FileCheck className="size-3 text-primary" aria-hidden="true" />
                  <span>Visa</span>
                </Badge>
              )}
              {application.includeFlights && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Plane className="size-3 text-status-info" aria-hidden="true" />
                  <span>Flights</span>
                </Badge>
              )}
              {application.includeHotels && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Building2
                    className="size-3 text-status-warning"
                    aria-hidden="true"
                  />
                  <span>Hotels</span>
                </Badge>
              )}
              {application.includeTransport && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Car className="size-3 text-status-success" aria-hidden="true" />
                  <span>Transport</span>
                </Badge>
              )}
              {application.includeZiyarat && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Compass className="size-3 text-gold-text" aria-hidden="true" />
                  <span>Ziyarat</span>
                </Badge>
              )}
            </div>
          </div>

          {/* Payment Summary */}
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-secondary/35 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">
                Financial Summary
              </span>
              <Badge variant="outline" className="text-[11px] capitalize">
                {resolvedPaymentStatus.replace(/_/g, " ")}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <span className="block text-[11px] text-muted-foreground">
                  Total PKR
                </span>
                {resolvedTotalPkr > 0 ? (
                  <TabularPrice
                    amount={resolvedTotalPkr}
                    className="text-xs font-bold text-primary"
                  />
                ) : (
                  <span className="font-semibold text-status-warning">
                    Pending
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground">
                  Paid
                </span>
                <TabularPrice
                  amount={paidPkr}
                  className="text-xs font-bold text-status-success"
                />
              </div>
              <div>
                <span className="block text-[11px] text-muted-foreground">
                  Balance
                </span>
                <TabularPrice
                  amount={balanceDuePkr}
                  className="text-xs font-bold text-foreground"
                />
              </div>
            </div>
          </div>
        </div>

        <DrawerFooter className="border-t border-border bg-card p-4">
          <div className="flex w-full flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="flex-1 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              render={<Link href={`/admin/applications/${application.id}`} />}
              nativeButton={false}
            >
              <span>Open Full Dossier</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Button>

            {isPrepaidOrUnbankedHold && application.status === "approved" && (
              <Badge
                variant="outline"
                className="gap-1 border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
              >
                <AlertTriangle className="size-3" aria-hidden="true" />
                <span>Voucher Held (PNR)</span>
              </Badge>
            )}

            {voucherReady && (
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer gap-1.5 border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
                render={
                  <Link
                    href={`/admin/applications/${application.id}/voucher`}
                    target="_blank"
                  />
                }
                nativeButton={false}
              >
                <Printer className="size-3.5" aria-hidden="true" />
                <span>Voucher</span>
              </Button>
            )}

            <DrawerClose
              render={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="cursor-pointer text-xs disabled:opacity-50"
                />
              }
            >
              Close
            </DrawerClose>
          </div>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
