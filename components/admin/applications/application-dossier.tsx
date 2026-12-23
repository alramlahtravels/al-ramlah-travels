"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Building2,
  Calendar,
  Car,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  History,
  Layers,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plane,
  Save,
  ShieldAlert,
  ShieldCheck,
  Star,
  User,
  Users,
} from "lucide-react"

import type { AdminApplicationDocumentPortalData } from "@/app/actions/pilgrim-documents"
import {
  reassignUnapprovedApplicationInventoryAction,
  setVoucherEarlyUnlockOverrideAction,
  swapApprovedApplicationInventoryAction,
  updateApplicationSupplierPnrAction,
} from "@/app/actions/quotes"
import {
  computePassengerManifestBreakdown,
  formatTriStateMealLabel,
} from "@/components/admin/applications/application-quick-drawer"
import {
  PREPAID_ISSUANCE_HOLD_HEADING,
  requiresSupplierPnrVoucherGate,
} from "@/components/admin/applications/voucher-gate"
import { StatusBadge } from "@/components/layout/status-badge"
import { ArabicText } from "@/components/public/arabic-text"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import type {
  FlightSegmentJson,
  FlightSegmentsJson,
  InquirySnapshot,
  InquirySnapshotFulfillmentPolicy,
  InquirySnapshotVoucherOverride,
  RoomOccupancyRules,
  StayLeg,
} from "@/db/schema/jsonb-parsers"
import { formatCitySequence } from "@/lib/domain"
import type {
  ApplicationVendorDriftReport,
  LiveBackupVendorOffer,
  StaffSafeInquirySnapshotSummary,
} from "@/lib/domain/application-drift"
import { formatWhatsAppPhone } from "@/lib/phone"
import { inferAcquisitionChannel } from "@/lib/seo/utm"
import { PilgrimDocumentsReviewPanel } from "./pilgrim-documents-review-panel"

interface HotelStayItem {
  id: string
  stayOrder: number
  city: "makkah" | "madinah"
  checkInDate: string
  checkOutDate: string
  nights: number
  roomCategory: "shared" | "private"
  sharedRoomType?: string | null
  privateRoomAllocation?: {
    double: number
    triple: number
    quad: number
  } | null
  mealPlan?: string | null
  includeBreakfast?: boolean
  includeLunch?: boolean
  includeDinner?: boolean
  hotel: {
    id: string
    name: string
    starRating: number
    distanceMeters: number
    distanceLabel: string
    accessType: string
  }
}

interface TransportSegmentItem {
  id: string
  segmentOrder: number
  serviceType: "private" | "shared"
  vehicleQuantity: number
  scheduledDate: string | null
  pickupTime: string | null
  notes: string | null
  sector: {
    id: string
    label: string
    originCity: string
    destinationCity: string
    approxDistanceKm: number | null
    approxDurationMinutes: number | null
  }
  vehicle: {
    id: string
    name: string
    category: string
    seatCapacity: number
  }
}

interface ZiyaratPlaceItem {
  id: string
  name: string
  arabicName: string
  city: "makkah" | "madinah"
  description: string
}

export interface InventoryCandidateOption {
  code: string
  label: string
  makkahHotelName?: string
  madinahHotelName?: string
  makkahOrSimilar?: boolean
  madinahOrSimilar?: boolean
  availableRoomTypes?: string[]
}

export interface InventoryReassignCandidate {
  id: string
  kind: "departure" | "land_only_package" | "ticket"
  label: string
  code: string
  packageId?: string | null
  packageTitle?: string | null
  packageMode?: "with_flight" | "land_only" | null
  sector?: string | null
  airlineName?: string | null
  departureDate: string
  returnDate?: string | null
  availableSeats: number
  departureCityLabel?: string | null
  arrivalAirportCode?: string | null
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  allowsChildren?: boolean
  allowsInfants?: boolean
  roomOccupancyRules?: RoomOccupancyRules | null
  availableRoomTypes?: string[]
  compatible?: boolean
  compatibilityWarnings?: string[]
  priceSummary?: string | null
  supplierId?: string | null
  supplierName?: string | null
  options?: InventoryCandidateOption[]
}

export interface OperationalFulfillmentCue {
  seatFulfillmentMode: "held_allotment" | "prepaid_unheld" | "on_request"
  bankSettlementReady: boolean
  requiresPortal2fa: boolean
}

export interface PortalBookingRefEntry {
  key: string
  label: string
  value: string
}

const KNOWN_UPSTREAM_REF_LABELS: Readonly<Record<string, string>> = {
  vendorExternalRef: "Vendor External Ref",
  rawOptionRef: "Raw Option Ref",
  upstreamSource: "Upstream Source",
  fixid: "UpSky Fix ID (fixid)",
  GroupOid: "Group OID",
  PackageOid: "Package OID",
  ticket_id: "Ticket ID",
  tour_id: "Tour ID",
  group_price_detail_id: "Group Price Detail ID",
  package_id: "Package ID",
  entry_no: "Entry No",
  groupCode: "Group Code",
  group_code: "Group Code",
  portal_id: "Portal ID",
  pkgCode: "Package Code",
}

function humanizeRefKey(key: string): string {
  if (KNOWN_UPSTREAM_REF_LABELS[key]) {
    return KNOWN_UPSTREAM_REF_LABELS[key]!
  }
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

/**
 * Builds the `super_admin`-only copyable Portal Booking Reference Checklist (`FLOW-09`, `T-061`).
 * Strictly returns `[]` whenever `isSuperAdmin !== true` so upstream portal IDs never leak to staff.
 */
export function buildPortalBookingRefChecklist(params: {
  isSuperAdmin: boolean
  vendorExternalRef?: string | null
  rawOptionRef?: string | null
  upstreamSource?: string | null
  upstreamRefs?: Record<string, string> | null
}): PortalBookingRefEntry[] {
  if (params.isSuperAdmin !== true) {
    return []
  }
  const entries: PortalBookingRefEntry[] = []
  const seen = new Set<string>()
  const pushEntry = (key: string, value: string | null | undefined) => {
    const trimmedKey = key.trim()
    const trimmedVal = (value ?? "").trim()
    if (!trimmedKey || !trimmedVal) return
    const dedupeKey = `${trimmedKey.toLowerCase()}::${trimmedVal}`
    if (seen.has(dedupeKey)) return
    seen.add(dedupeKey)
    entries.push({
      key: trimmedKey,
      label: humanizeRefKey(trimmedKey),
      value: trimmedVal,
    })
  }

  pushEntry("vendorExternalRef", params.vendorExternalRef)
  pushEntry("rawOptionRef", params.rawOptionRef)
  pushEntry("upstreamSource", params.upstreamSource)

  if (params.upstreamRefs) {
    for (const [key, val] of Object.entries(params.upstreamRefs)) {
      if (typeof val === "string") {
        pushEntry(key, val)
      }
    }
  }
  return entries
}

export function formatConnectingRouteBadge(params: {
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

export function buildFlightRouteDisplayLabel(params: {
  isDirect?: boolean | null
  stopsCount?: number | null
  viaAirportCode?: string | null
  flightRouteType?: string | null
}): string {
  const connectingBadge = formatConnectingRouteBadge(params)
  if (connectingBadge) return connectingBadge
  if (params.flightRouteType === "connecting") return "Connecting"
  return "Direct"
}

function formatSegmentTimeLine(seg: FlightSegmentJson): string {
  const dep = seg.departureTime ? seg.departureTime : ""
  const arr = seg.arrivalTime ? seg.arrivalTime : ""
  const times = dep && arr ? `${dep} → ${arr}` : dep || arr
  return `${seg.departureDate}${times ? ` · ${times}` : ""}${seg.arrivesNextDay ? " (+1d)" : ""}`
}

function FlightSegmentsBreakdown({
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
    <div className="flex flex-col gap-2 rounded-lg border border-border/80 bg-secondary/35 p-2.5 text-xs">
      {segments.outbound.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-primary">
            Outbound Connecting Legs ({segments.outbound.length})
          </span>
          <div className="flex flex-col gap-1">
            {segments.outbound.map((seg, idx) => (
              <div
                key={`out-${seg.leg}-${seg.flightNumber}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-2.5 py-1.5"
              >
                <span className="font-semibold text-foreground tabular-nums">
                  Leg {seg.leg}:{" "}
                  <span className="font-mono">{seg.flightNumber}</span> ·{" "}
                  <span className="font-mono">
                    {seg.originCode} → {seg.destinationCode}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {formatSegmentTimeLine(seg)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {segments.return.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-primary">
            Return Connecting Legs ({segments.return.length})
          </span>
          <div className="flex flex-col gap-1">
            {segments.return.map((seg, idx) => (
              <div
                key={`ret-${seg.leg}-${seg.flightNumber}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-2.5 py-1.5"
              >
                <span className="font-semibold text-foreground tabular-nums">
                  Leg {seg.leg}:{" "}
                  <span className="font-mono">{seg.flightNumber}</span> ·{" "}
                  <span className="font-mono">
                    {seg.originCode} → {seg.destinationCode}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {formatSegmentTimeLine(seg)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export interface ApplicationDossierProps {
  application: {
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
    presetMode: string
    customerName: string
    customerPhone: string
    customerWhatsapp: string
    customerCity: string
    customerEmail?: string | null
    specialRequests?: string | null
    revisionNotesCustomer?: string | null
    selectedRoomType?: string | null
    selectedHotelOptionCode?: string | null
    hajjConsultationType?: string | null
    hajjInquiryJson?: Record<string, unknown> | null
    adults: number
    children: number
    childrenWithoutBed?: number
    infants: number
    totalPassportCount: number
    bedAndSeatCount: number
    includeVisa: boolean
    includeFlights: boolean
    includeHotels: boolean
    includeTransport: boolean
    includeZiyarat: boolean
    ksaArrivalDate: string | null
    ksaDepartureDate: string | null
    totalKsaDays: number | null
    calculatedVisaTier?: string | null
    lockedVisaRatePerPersonPkr?: number | null
    calculatedVisaTotalPkr?: number | null
    citySequence?: string | null
    entryAirport?: string | null
    exitAirport?: string | null
    flightRouteType?: string | null
    cabinClass?: string | null
    vendorExternalRefSnapshot?: string | null
    rawOptionRefSnapshot?: string | null
    upstreamSourceSnapshot?: string | null
    supplierPnr?: string | null
    utmSource?: string | null
    utmMedium?: string | null
    utmCampaign?: string | null
    utmContent?: string | null
    utmTerm?: string | null
    landingPage?: string | null
    httpReferrer?: string | null
    createdAt: Date
    supplier?: {
      id: string
      name: string
      codePrefix: string
      supplierTier?: string | null
      vendorAdapter?: string | null
    } | null
    departureCity?: { cityName: string; airportCode: string } | null
    preferredAirline?: { name: string; iataCode: string } | null
    ziyaratVehicle?: { name: string } | null
    groupPackage?: {
      id?: string
      title: string
      tier: string
      packageMode?: "with_flight" | "land_only"
      durationDays?: number
      makkahNights?: number
      madinahNights?: number
      makkahOrSimilar?: boolean
      madinahOrSimilar?: boolean
      stayLegsJson?: StayLeg[]
      hotelMealPlan?: string | null
      inFlightMealIncluded?: boolean | null
      roomOccupancyRulesJson?: RoomOccupancyRules | null
      priceBasis?: string | null
      quintPricePkr?: number
      quadPricePkr?: number
      triplePricePkr?: number
      doublePricePkr?: number
      sharingPricePkr?: number
      infantPricePkr?: number
      makkahHotel?: {
        name: string
        starRating?: number
        distanceLabel?: string
      } | null
      madinahHotel?: {
        name: string
        starRating?: number
        distanceLabel?: string
      } | null
      airline?: { name: string; iataCode?: string } | null
    } | null
    groupDeparture?: {
      id?: string
      batchCode: string
      departureDate: string
      returnDate: string
      totalSeats: number
      bookedSeats: number
      status: string
      arrivalAirportCode?: string | null
      isDirect?: boolean
      stopsCount?: number
      viaAirportCode?: string | null
      segmentsJson?: FlightSegmentsJson | null
      outboundFlightNumber?: string | null
      outboundTime?: string | null
      outboundArrivalTime?: string | null
      outboundArrivesNextDay?: boolean
      returnFlightNumber?: string | null
      returnTime?: string | null
      returnArrivalTime?: string | null
      returnArrivesNextDay?: boolean
      flightScheduleSummary?: string | null
      routingNote?: string | null
      baggageAllowance?: string | null
      quintPriceOverridePkr?: number | null
      quadPriceOverridePkr?: number | null
      triplePriceOverridePkr?: number | null
      doublePriceOverridePkr?: number | null
      sharingPriceOverridePkr?: number | null
    } | null
    groupTicket?: {
      id: string
      ticketCode: string
      category: string
      isRoundTrip: boolean
      sector: string
      originCode: string
      destinationCode: string
      airlineNameSnapshot: string
      outboundFlightNumber: string
      outboundDate: string
      outboundTime: string | null
      outboundArrivesNextDay?: boolean
      returnFlightNumber: string | null
      returnDate: string | null
      returnTime: string | null
      returnArrivesNextDay?: boolean
      baggageAllowance: string | null
      mealIncluded?: boolean | null
      allowsChildren?: boolean
      allowsInfants?: boolean
      isDirect?: boolean
      stopsCount?: number
      viaAirportCode?: string | null
      segmentsJson?: FlightSegmentsJson | null
      totalSeats: number
      bookedSeats: number
      status: string
    } | null
    hotelStays: HotelStayItem[]
    transportSegments: TransportSegmentItem[]
  }
  ziyaratPlaces?: ZiyaratPlaceItem[]
  documentPortal?: AdminApplicationDocumentPortalData | null
  isSuperAdmin?: boolean
  staffInquirySnapshot?: StaffSafeInquirySnapshotSummary | null
  superAdminInquirySnapshot?: InquirySnapshot | null
  driftReport?: ApplicationVendorDriftReport | null
  inventoryCandidates?: InventoryReassignCandidate[]
  operationalFulfillment?: OperationalFulfillmentCue | null
  superAdminFulfillmentPolicy?: InquirySnapshotFulfillmentPolicy | null
  hasActiveSupplierPnr?: boolean
  voucherEarlyUnlocked?: boolean
}

const REASSIGNABLE_STATUSES = new Set([
  "pending_quote",
  "quoted",
  "revision_requested",
  "approved",
])

function formatPkrAmount(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "Not Set"
  }
  return `PKR ${Math.round(value).toLocaleString("en-PK")}`
}

function formatPkrSignedDelta(value: number): string {
  const absFormatted = Math.abs(Math.round(value)).toLocaleString("en-PK")
  if (value > 0) return `+PKR ${absFormatted}`
  if (value < 0) return `-PKR ${absFormatted}`
  return "PKR 0"
}

function formatPktTimestamp(iso: string): string {
  const parsed = new Date(iso)
  if (!Number.isFinite(parsed.getTime())) return iso
  return `${parsed.toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi",
  })} PKT`
}

function labelize(raw: string | null | undefined): string {
  if (!raw) return "—"
  return raw.replace(/_/g, " ")
}

interface ReassignPrefill {
  targetId: string
  targetOptionCode: string
  updatedSupplierNetCostPkr: string
  sourceLabel: string | null
}

interface InventoryReassignDialogBodyProps {
  applicationId: string
  isApproved: boolean
  isSuperAdmin: boolean
  isTicketBooking: boolean
  currentInventoryId: string | null
  currentRoomType: string | null
  hasActiveSupplierPnr: boolean
  initialPreferredArrivalDate: string | null
  initialOwnFlightDetails: string | null
  candidates: InventoryReassignCandidate[]
  prefill: ReassignPrefill | null
  onClose: () => void
  onSuccess: () => void
}

function formatRoomOccupancyRulesSummary(
  rules: RoomOccupancyRules | null | undefined
): string | null {
  if (!rules) return null
  const parts: string[] = []
  if (rules.doubleMultiple > 1) parts.push(`Double ${rules.doubleMultiple}x`)
  if (rules.tripleMultiple > 1) parts.push(`Triple ${rules.tripleMultiple}x`)
  if (rules.quadMultiple > 1) parts.push(`Quad ${rules.quadMultiple}x`)
  if (rules.quintMultiple > 1) parts.push(`Quint ${rules.quintMultiple}x`)
  return parts.length > 0 ? parts.join(" · ") : null
}

function InventoryReassignDialogBody({
  applicationId,
  isApproved,
  isSuperAdmin,
  isTicketBooking,
  currentInventoryId,
  currentRoomType,
  hasActiveSupplierPnr,
  initialPreferredArrivalDate,
  initialOwnFlightDetails,
  candidates,
  prefill,
  onClose,
  onSuccess,
}: InventoryReassignDialogBodyProps) {
  const defaultTargetId = React.useMemo(() => {
    if (prefill?.targetId) return prefill.targetId
    const firstCompatibleAlt = candidates.find(
      (c) => c.id !== currentInventoryId && c.compatible !== false
    )
    const firstAlternative = candidates.find((c) => c.id !== currentInventoryId)
    return firstCompatibleAlt?.id ?? firstAlternative?.id ?? ""
  }, [candidates, currentInventoryId, prefill?.targetId])

  const [targetId, setTargetId] = React.useState(defaultTargetId)
  const [targetOptionCode, setTargetOptionCode] = React.useState(
    prefill?.targetOptionCode ?? ""
  )
  const [targetRoomType, setTargetRoomType] = React.useState(
    currentRoomType ?? ""
  )
  const [preferredArrivalDate, setPreferredArrivalDate] = React.useState(
    initialPreferredArrivalDate ?? ""
  )
  const [ownFlightDetails, setOwnFlightDetails] = React.useState(
    initialOwnFlightDetails ?? ""
  )
  const [updatedAgreedTotalInput, setUpdatedAgreedTotalInput] =
    React.useState("")
  const [updatedSupplierNetInput, setUpdatedSupplierNetInput] = React.useState(
    isSuperAdmin ? (prefill?.updatedSupplierNetCostPkr ?? "") : ""
  )
  const [reason, setReason] = React.useState(
    prefill?.sourceLabel ? `Switched to ${prefill.sourceLabel}` : ""
  )
  const [submitting, setSubmitting] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  const selectedCandidate = React.useMemo(
    () => candidates.find((c) => c.id === targetId) ?? null,
    [candidates, targetId]
  )
  const isLandOnlyTarget = selectedCandidate?.kind === "land_only_package"
  const hasPrefilledMissingOption =
    Boolean(prefill?.targetId) &&
    !candidates.some((c) => c.id === prefill?.targetId)
  const rulesSummary = formatRoomOccupancyRulesSummary(
    selectedCandidate?.roomOccupancyRules
  )
  const zeroSharingTarget =
    !isTicketBooking &&
    selectedCandidate?.availableRoomTypes &&
    selectedCandidate.availableRoomTypes.length > 0 &&
    !selectedCandidate.availableRoomTypes.includes("sharing")
  const selectedConnectingBadge = selectedCandidate
    ? formatConnectingRouteBadge({
        isDirect: selectedCandidate.isDirect,
        stopsCount: selectedCandidate.stopsCount,
        viaAirportCode: selectedCandidate.viaAirportCode,
      })
    : null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetId) {
      setErrorMsg(
        isTicketBooking
          ? "Select a target group ticket allocation."
          : "Select a target departure batch or Land-Only package."
      )
      return
    }

    const parsedAgreed = updatedAgreedTotalInput.trim()
      ? Math.floor(Number(updatedAgreedTotalInput))
      : undefined
    if (
      parsedAgreed !== undefined &&
      (!Number.isFinite(parsedAgreed) || parsedAgreed <= 0)
    ) {
      setErrorMsg("Updated agreed total must be a positive PKR amount.")
      return
    }

    const parsedNet =
      isSuperAdmin && updatedSupplierNetInput.trim()
        ? Math.floor(Number(updatedSupplierNetInput))
        : undefined
    if (
      parsedNet !== undefined &&
      (!Number.isFinite(parsedNet) || parsedNet < 0)
    ) {
      setErrorMsg("Updated supplier net cost must be 0 or greater.")
      return
    }

    setErrorMsg(null)
    setSubmitting(true)

    try {
      const targetPayload = isTicketBooking
        ? { targetTicketId: targetId }
        : isLandOnlyTarget
          ? {
              targetPackageId: selectedCandidate?.packageId ?? targetId,
              ...(preferredArrivalDate.trim()
                ? { preferredArrivalDate: preferredArrivalDate.trim() }
                : {}),
              ...(ownFlightDetails.trim()
                ? { ownFlightDetails: ownFlightDetails.trim() }
                : {}),
            }
          : { targetDepartureId: targetId }

      const payload = {
        applicationId,
        ...targetPayload,
        ...(targetOptionCode.trim()
          ? { targetOptionCode: targetOptionCode.trim() }
          : {}),
        ...(!isTicketBooking && targetRoomType.trim()
          ? {
              targetRoomType: targetRoomType.trim() as
                | "sharing"
                | "quint"
                | "quad"
                | "triple"
                | "double",
            }
          : {}),
        ...(parsedAgreed !== undefined
          ? { updatedAgreedTotalPkr: parsedAgreed }
          : {}),
        ...(isSuperAdmin && parsedNet !== undefined
          ? { updatedSupplierNetCostPkr: parsedNet }
          : {}),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      }

      const res = isApproved
        ? await swapApprovedApplicationInventoryAction(payload)
        : await reassignUnapprovedApplicationInventoryAction(payload)

      if (!res.success) {
        setErrorMsg(
          res.error || "Inventory update failed. Review constraints and try again."
        )
        return
      }

      const pnrCleared =
        "supplierPnrCleared" in res && res.supplierPnrCleared === true
      toast.add({
        title: isApproved ? "Approved inventory swapped" : "Inventory reassigned",
        description: pnrCleared
          ? "Itinerary snapshot refreshed, swap logged, and prior Supplier PNR cleared."
          : isApproved
            ? "Seat holds, itinerary snapshot, and swap history updated atomically."
            : "Booking linked to the selected active inventory and snapshot refreshed.",
        type: "success",
      })
      onSuccess()
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unexpected error updating inventory assignment."
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="font-heading text-base font-bold text-foreground">
          {isApproved ? "Swap Approved Inventory" : "Reassign Inventory"}
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          {isApproved
            ? "Atomically updates seat holds (including With-Flight ↔ Land-Only transitions), refreshes the immutable itinerary snapshot, and appends an audit record."
            : "Reassigns this unapproved inquiry to an active departure batch, Land-Only Umrah package, or group ticket and refreshes the itinerary snapshot."}
        </DialogDescription>
      </DialogHeader>

      {prefill?.sourceLabel && (
        <div className="rounded-lg border border-gold-border bg-accent/50 px-3 py-2 text-xs text-foreground">
          Pre-selected backup vendor:{" "}
          <strong className="font-semibold">{prefill.sourceLabel}</strong>
        </div>
      )}

      {/* FLOW-13: Explicit snapshot refresh + Supplier PNR clear warning */}
      <div className="flex items-start gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg p-2.5 text-xs text-status-warning">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">
            Snapshot Refresh &amp; Supplier PNR Notice
          </span>
          <span className="text-[11px] leading-relaxed">
            Changing inventory re-captures the full itinerary snapshot (hotels,
            flight legs, dates &amp; pricing) into the voucher and tracker.{" "}
            {hasActiveSupplierPnr
              ? "Because this booking has an active Supplier PNR, changing supplier or flight will clear the existing Supplier PNR and reset any prior QR voucher early-unlock override."
              : "Changing supplier or flight clears any saved Supplier PNR and resets prior voucher overrides."}
          </span>
        </div>
      </div>

      <Field className="gap-1.5">
        <FieldLabel
          htmlFor="reassign-target-inventory"
          className="text-xs font-semibold text-foreground"
        >
          {isTicketBooking
            ? "Target Group Ticket *"
            : "Target Departure Batch or Land-Only Package *"}
        </FieldLabel>
        <NativeSelect
          id="reassign-target-inventory"
          value={targetId}
          onChange={(e) => {
            setTargetId(e.target.value)
            setTargetOptionCode("")
          }}
          className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
        >
          <NativeSelectOption value="">
            {isTicketBooking
              ? "Select an active ticket..."
              : "Select an active departure or Land-Only package..."}
          </NativeSelectOption>
          {hasPrefilledMissingOption && prefill && (
            <NativeSelectOption value={prefill.targetId}>
              {prefill.sourceLabel || prefill.targetId} (Selected Backup)
            </NativeSelectOption>
          )}
          {candidates.map((cand) => {
            const modeTag =
              cand.kind === "land_only_package"
                ? "[Land Only] "
                : cand.kind === "departure"
                  ? "[With Flight] "
                  : ""
            const compatTag = cand.compatible === false ? " [Check Rules]" : ""
            return (
              <NativeSelectOption
                key={cand.id}
                value={cand.id}
                disabled={cand.id === currentInventoryId}
              >
                {modeTag}
                {cand.label}
                {cand.id === currentInventoryId ? " (Current)" : ""}
                {compatTag}
              </NativeSelectOption>
            )
          })}
        </NativeSelect>
        {selectedCandidate && (
          <div className="flex flex-col gap-1.5 pt-0.5">
            <p className="text-xs text-muted-foreground tabular-nums">
              <span className="font-mono font-semibold text-foreground">
                {selectedCandidate.code}
              </span>
              {selectedCandidate.kind === "land_only_package"
                ? " · Land-Only (Own Flights)"
                : ` · ${selectedCandidate.availableSeats} seats left`}
              {selectedCandidate.departureDate
                ? ` · ${selectedCandidate.departureDate}`
                : ""}
              {selectedCandidate.arrivalAirportCode
                ? ` · Entry ${selectedCandidate.arrivalAirportCode}`
                : ""}
              {selectedCandidate.priceSummary
                ? ` · ${selectedCandidate.priceSummary}`
                : ""}
              {isSuperAdmin && selectedCandidate.supplierName
                ? ` · ${selectedCandidate.supplierName}`
                : ""}
            </p>

            {/* FLOW-05 / FLOW-17: Target compatibility cues */}
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedCandidate.kind === "land_only_package" && (
                <Badge
                  variant="outline"
                  className="border-gold-border bg-accent text-[11px] font-semibold text-gold-text"
                >
                  Land-Only Target
                </Badge>
              )}
              {selectedConnectingBadge && (
                <Badge
                  variant="outline"
                  className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                >
                  {selectedConnectingBadge}
                </Badge>
              )}
              {selectedCandidate.allowsChildren === false && (
                <Badge
                  variant="outline"
                  className="border-status-danger-border bg-status-danger-bg text-[11px] font-semibold text-status-danger"
                >
                  Adult-Only (No Children)
                </Badge>
              )}
              {selectedCandidate.allowsInfants === false && (
                <Badge
                  variant="outline"
                  className="border-status-danger-border bg-status-danger-bg text-[11px] font-semibold text-status-danger"
                >
                  No Infants Allowed
                </Badge>
              )}
              {zeroSharingTarget && (
                <Badge
                  variant="outline"
                  className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                >
                  No Sharing Tier (Private Rooms Only)
                </Badge>
              )}
              {rulesSummary && (
                <Badge
                  variant="outline"
                  className="border-border bg-secondary text-[11px] font-medium text-foreground"
                >
                  Multiples: {rulesSummary}
                </Badge>
              )}
            </div>

            {selectedCandidate.compatibilityWarnings &&
              selectedCandidate.compatibilityWarnings.length > 0 && (
                <ul className="flex flex-col gap-1 rounded-lg border border-status-danger-border bg-status-danger-bg/60 p-2 text-[11px] text-status-danger">
                  {selectedCandidate.compatibilityWarnings.map((warn, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <AlertTriangle
                        className="mt-0.5 size-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{warn}</span>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        )}
      </Field>

      {!isTicketBooking && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="reassign-target-option-code"
              className="text-xs font-semibold text-foreground"
            >
              Hotel Option (Synced Matrix / Multi-Hotel)
            </FieldLabel>
            {selectedCandidate?.options && selectedCandidate.options.length > 0 ? (
              <NativeSelect
                id="reassign-target-option-code"
                value={targetOptionCode}
                onChange={(e) => setTargetOptionCode(e.target.value)}
                className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
              >
                <NativeSelectOption value="">
                  Keep default package hotels
                </NativeSelectOption>
                {selectedCandidate.options.map((opt) => (
                  <NativeSelectOption key={opt.code} value={opt.code}>
                    {opt.code}: {opt.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            ) : (
              <Input
                id="reassign-target-option-code"
                type="text"
                value={targetOptionCode}
                onChange={(e) => setTargetOptionCode(e.target.value)}
                placeholder="e.g. OPT-A1B2C3D4"
                className="bg-background font-mono text-xs"
              />
            )}
          </Field>

          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="reassign-target-room-type"
              className="text-xs font-semibold text-foreground"
            >
              Room Tier (Optional Override)
            </FieldLabel>
            <NativeSelect
              id="reassign-target-room-type"
              value={targetRoomType}
              onChange={(e) => setTargetRoomType(e.target.value)}
              className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
            >
              <NativeSelectOption value="">
                Keep current ({currentRoomType || "default"})
              </NativeSelectOption>
              <NativeSelectOption value="sharing">Sharing</NativeSelectOption>
              <NativeSelectOption value="quint">Quint (5-Bed)</NativeSelectOption>
              <NativeSelectOption value="quad">Quad (4-Bed)</NativeSelectOption>
              <NativeSelectOption value="triple">Triple (3-Bed)</NativeSelectOption>
              <NativeSelectOption value="double">Double (2-Bed)</NativeSelectOption>
            </NativeSelect>
          </Field>
        </div>
      )}

      {/* FLOW-17 / FLOW-21: Land-Only preferred arrival & own-flight inputs */}
      {isLandOnlyTarget && (
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-gold-border/70 bg-accent/30 p-3 sm:grid-cols-2">
          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="reassign-land-only-arrival"
              className="text-xs font-semibold text-foreground"
            >
              Preferred KSA Arrival Date
            </FieldLabel>
            <Input
              id="reassign-land-only-arrival"
              type="date"
              value={preferredArrivalDate}
              onChange={(e) => setPreferredArrivalDate(e.target.value)}
              className="bg-card font-mono text-xs"
            />
          </Field>
          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="reassign-land-only-flight"
              className="text-xs font-semibold text-foreground"
            >
              Pilgrim Own-Flight Details
            </FieldLabel>
            <Input
              id="reassign-land-only-flight"
              type="text"
              maxLength={300}
              value={ownFlightDetails}
              onChange={(e) => setOwnFlightDetails(e.target.value)}
              placeholder="e.g. SV 739 arriving JED 14:20"
              className="bg-card text-xs"
            />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field className="gap-1.5">
          <FieldLabel
            htmlFor="reassign-agreed-total-pkr"
            className="text-xs font-semibold text-foreground"
          >
            Updated Agreed Total (PKR)
          </FieldLabel>
          <Input
            id="reassign-agreed-total-pkr"
            type="number"
            min={1}
            step={500}
            value={updatedAgreedTotalInput}
            onChange={(e) => setUpdatedAgreedTotalInput(e.target.value)}
            placeholder="Leave blank to keep current"
            className="bg-background font-mono text-xs tabular-nums"
          />
        </Field>

        {isSuperAdmin && (
          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="reassign-supplier-net-pkr"
              className="text-xs font-semibold text-foreground"
            >
              Updated Supplier Net (PKR)
            </FieldLabel>
            <Input
              id="reassign-supplier-net-pkr"
              type="number"
              min={0}
              step={500}
              value={updatedSupplierNetInput}
              onChange={(e) => setUpdatedSupplierNetInput(e.target.value)}
              placeholder="Super Admin only"
              className="bg-background font-mono text-xs tabular-nums"
            />
          </Field>
        )}
      </div>

      <Field className="gap-1.5">
        <FieldLabel
          htmlFor="reassign-reason"
          className="text-xs font-semibold text-foreground"
        >
          Reason / Operational Note
        </FieldLabel>
        <Textarea
          id="reassign-reason"
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Original batch sold out; moved to alternate departure."
          className="bg-background text-xs"
        />
      </Field>

      {errorMsg && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg p-2.5 text-xs text-status-danger"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <AlertDescription className="text-xs text-status-danger">
            {errorMsg}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <DialogClose
          render={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs"
              onClick={onClose}
            />
          }
        >
          Cancel
        </DialogClose>
        <Button
          type="submit"
          size="sm"
          disabled={submitting}
          className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          <ArrowLeftRight data-icon="inline-start" aria-hidden="true" />
          <span>
            {submitting
              ? "Updating..."
              : isApproved
                ? "Confirm Swap"
                : "Confirm Reassign"}
          </span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function ApplicationDossier({
  application,
  ziyaratPlaces = [],
  documentPortal = null,
  isSuperAdmin = false,
  staffInquirySnapshot = null,
  superAdminInquirySnapshot = null,
  driftReport = null,
  inventoryCandidates = [],
  operationalFulfillment = null,
  superAdminFulfillmentPolicy = null,
  hasActiveSupplierPnr: hasActiveSupplierPnrProp,
  voucherEarlyUnlocked: voucherEarlyUnlockedProp,
}: ApplicationDossierProps) {
  const router = useRouter()
  const cleanWa = formatWhatsAppPhone(
    application.customerWhatsapp || application.customerPhone
  )
  const acquisitionChannel = inferAcquisitionChannel(application)
  const hasAttribution = Boolean(
    acquisitionChannel ||
      application.utmSource ||
      application.utmMedium ||
      application.utmCampaign ||
      application.utmContent ||
      application.utmTerm ||
      application.landingPage ||
      application.httpReferrer
  )

  const canReassignOrSwap =
    (application.source === "group_booking" ||
      application.source === "group_ticket") &&
    REASSIGNABLE_STATUSES.has(application.status)
  const isApproved = application.status === "approved"
  const isTicketBooking = application.source === "group_ticket"
  const isLandOnly =
    !isTicketBooking &&
    (application.groupPackage?.packageMode === "land_only" ||
      staffInquirySnapshot?.packageMode === "land_only" ||
      application.includeFlights === false)
  const currentInventoryId = isTicketBooking
    ? (application.groupTicket?.id ?? null)
    : (application.groupDeparture?.id ??
      (isLandOnly ? (application.groupPackage?.id ?? null) : null))

  // Super Admin Supplier PNR inline editor state
  const [supplierPnrInput, setSupplierPnrInput] = React.useState(
    isSuperAdmin ? (application.supplierPnr ?? "") : ""
  )
  const [savingPnr, setSavingPnr] = React.useState(false)
  const [pnrFeedback, setPnrFeedback] = React.useState<{
    tone: "success" | "error"
    message: string
  } | null>(null)

  // FLOW-09: Copyable Portal Booking Reference Checklist state
  const [copiedRefKey, setCopiedRefKey] = React.useState<string | null>(null)

  // FLOW-14: Super Admin audited Early-Unlock QR Voucher Override state
  const [localVoucherOverride, setLocalVoucherOverride] =
    React.useState<InquirySnapshotVoucherOverride | null>(
      isSuperAdmin
        ? (superAdminInquirySnapshot?.voucherOverride ?? null)
        : null
    )
  const [earlyUnlockReason, setEarlyUnlockReason] = React.useState("")
  const [savingEarlyUnlock, setSavingEarlyUnlock] = React.useState(false)
  const [earlyUnlockFeedback, setEarlyUnlockFeedback] = React.useState<{
    tone: "success" | "error"
    message: string
  } | null>(null)

  // Backup Vendors Sheet & Reassign/Swap Dialog state
  const [backupSheetOpen, setBackupSheetOpen] = React.useState(false)
  const [reassignOpen, setReassignOpen] = React.useState(false)
  const [reassignSession, setReassignSession] = React.useState(0)
  const [reassignPrefill, setReassignPrefill] =
    React.useState<ReassignPrefill | null>(null)

  const safeDriftReport = isSuperAdmin ? driftReport : null
  const safeSuperSnapshot = isSuperAdmin ? superAdminInquirySnapshot : null
  const backupOffers = safeDriftReport?.backupVendors ?? []

  // FLOW-14: Operational fulfillment cues (vendor-neutral for staff, full policy for super_admin)
  const effectiveFulfillmentCue: OperationalFulfillmentCue | null =
    operationalFulfillment ??
    staffInquirySnapshot?.fulfillmentPolicy ??
    (isSuperAdmin && (superAdminFulfillmentPolicy ?? safeSuperSnapshot?.vendor?.fulfillmentPolicy)
      ? {
          seatFulfillmentMode: (superAdminFulfillmentPolicy ??
            safeSuperSnapshot!.vendor!.fulfillmentPolicy!).seatFulfillmentMode,
          bankSettlementReady: (superAdminFulfillmentPolicy ??
            safeSuperSnapshot!.vendor!.fulfillmentPolicy!).bankSettlementReady,
          requiresPortal2fa: (superAdminFulfillmentPolicy ??
            safeSuperSnapshot!.vendor!.fulfillmentPolicy!).requiresPortal2fa,
        }
      : null)
  const safeHoldPolicySummary = isSuperAdmin
    ? (superAdminFulfillmentPolicy?.holdPolicySummary ??
      safeSuperSnapshot?.vendor?.fulfillmentPolicy?.holdPolicySummary ??
      null)
    : null
  const hasActiveSupplierPnr = Boolean(
    hasActiveSupplierPnrProp ??
      (isSuperAdmin && Boolean(application.supplierPnr?.trim()))
  )
  const effectiveVoucherEarlyUnlocked = isSuperAdmin
    ? Boolean(
        localVoucherOverride?.earlyUnlocked ??
          voucherEarlyUnlockedProp ??
          staffInquirySnapshot?.voucherEarlyUnlocked
      )
    : Boolean(
        voucherEarlyUnlockedProp ?? staffInquirySnapshot?.voucherEarlyUnlocked
      )
  const requiresPnrVoucherGate = requiresSupplierPnrVoucherGate({
    seatFulfillmentMode: effectiveFulfillmentCue?.seatFulfillmentMode ?? null,
    bankSettlementReady: effectiveFulfillmentCue?.bankSettlementReady ?? true,
  })
  const isVoucherHeldForSupplierPnr =
    requiresPnrVoucherGate &&
    !hasActiveSupplierPnr &&
    !effectiveVoucherEarlyUnlocked

  // FLOW-09: Super Admin Portal Booking Reference Checklist entries
  const portalRefEntries = React.useMemo(
    () =>
      buildPortalBookingRefChecklist({
        isSuperAdmin,
        vendorExternalRef:
          application.vendorExternalRefSnapshot ??
          safeSuperSnapshot?.vendor?.vendorExternalRef ??
          null,
        rawOptionRef:
          application.rawOptionRefSnapshot ??
          safeSuperSnapshot?.vendor?.rawOptionRef ??
          null,
        upstreamSource:
          application.upstreamSourceSnapshot ??
          safeSuperSnapshot?.vendor?.upstreamSource ??
          null,
        upstreamRefs: safeSuperSnapshot?.vendor?.upstreamRefs ?? null,
      }),
    [
      isSuperAdmin,
      application.vendorExternalRefSnapshot,
      application.rawOptionRefSnapshot,
      application.upstreamSourceSnapshot,
      safeSuperSnapshot?.vendor?.vendorExternalRef,
      safeSuperSnapshot?.vendor?.rawOptionRef,
      safeSuperSnapshot?.vendor?.upstreamSource,
      safeSuperSnapshot?.vendor?.upstreamRefs,
    ]
  )

  // FLOW-12: Accurate passenger manifest breakdown (Hotel Beds vs Flight/Coach Seats)
  const manifest = computePassengerManifestBreakdown({
    adults: application.adults,
    children: application.children,
    childrenWithoutBed:
      application.childrenWithoutBed ??
      staffInquirySnapshot?.pricing.pax.childrenWithoutBed ??
      0,
    infants: application.infants,
    totalPassportCount: application.totalPassportCount,
    bedAndSeatCount: application.bedAndSeatCount,
    source: application.source,
    includeFlights: application.includeFlights,
    includeHotels: application.includeHotels,
    packageMode:
      application.groupPackage?.packageMode ??
      staffInquirySnapshot?.packageMode ??
      null,
  })

  // FLOW-19 & FLOW-20 & FLOW-21: Honest itinerary, 1-Stop, Madinah-first, and Land-Only helpers
  const effectiveCitySequence =
    application.citySequence ?? staffInquirySnapshot?.citySequence ?? null
  const effectiveEntryAirport = isLandOnly
    ? null
    : (application.entryAirport ??
      staffInquirySnapshot?.flight?.arrivalAirportCode ??
      application.groupDeparture?.arrivalAirportCode ??
      null)
  const isMadinahFirst =
    effectiveEntryAirport?.toUpperCase() === "MED" ||
    effectiveCitySequence === "madinah_makkah" ||
    effectiveCitySequence === "madinah_makkah_madinah" ||
    effectiveCitySequence === "madinah_only" ||
    staffInquirySnapshot?.hotels?.stayLegs[0]?.city === "madinah"
  const effectiveLandOnly = staffInquirySnapshot?.landOnly ?? null
  const effectiveSnapshotFlight = staffInquirySnapshot?.flight ?? null
  const snapshotConnectingBadge = formatConnectingRouteBadge({
    isDirect: effectiveSnapshotFlight?.isDirect,
    stopsCount: effectiveSnapshotFlight?.stopsCount,
    viaAirportCode: effectiveSnapshotFlight?.viaAirportCode,
  })
  const departureConnectingBadge = formatConnectingRouteBadge({
    isDirect: application.groupDeparture?.isDirect,
    stopsCount: application.groupDeparture?.stopsCount,
    viaAirportCode: application.groupDeparture?.viaAirportCode,
  })
  const ticketConnectingBadge = formatConnectingRouteBadge({
    isDirect: application.groupTicket?.isDirect,
    stopsCount: application.groupTicket?.stopsCount,
    viaAirportCode: application.groupTicket?.viaAirportCode,
  })
  const effectiveRouteDisplayLabel = buildFlightRouteDisplayLabel({
    isDirect:
      effectiveSnapshotFlight?.isDirect ??
      application.groupDeparture?.isDirect ??
      application.groupTicket?.isDirect,
    stopsCount:
      effectiveSnapshotFlight?.stopsCount ??
      application.groupDeparture?.stopsCount ??
      application.groupTicket?.stopsCount,
    viaAirportCode:
      effectiveSnapshotFlight?.viaAirportCode ??
      application.groupDeparture?.viaAirportCode ??
      application.groupTicket?.viaAirportCode,
    flightRouteType: application.flightRouteType,
  })
  const safePricingBreakdown = isSuperAdmin
    ? (safeSuperSnapshot?.pricing?.pricingBreakdown ?? null)
    : null
  const showCommissionGrossBreakdown = Boolean(
    isSuperAdmin &&
      safePricingBreakdown &&
      (safePricingBreakdown.priceBasis === "commission_gross" ||
        (safePricingBreakdown.commissionDeductionTotalPkr ?? 0) > 0)
  )

  const handleCopyRefValue = async (key: string, value: string, label: string) => {
    if (typeof window === "undefined") return
    try {
      await navigator.clipboard.writeText(value)
      setCopiedRefKey(key)
      toast.add({
        title: `${label} copied`,
        description: value,
        type: "info",
      })
      window.setTimeout(() => {
        setCopiedRefKey((prev) => (prev === key ? null : prev))
      }, 1800)
    } catch {
      // Clipboard unavailable
    }
  }

  const handleCopyAllPortalRefs = async () => {
    if (portalRefEntries.length === 0 || typeof window === "undefined") return
    const text = portalRefEntries
      .map((entry) => `${entry.label}: ${entry.value}`)
      .join("\n")
    await handleCopyRefValue("__all__", text, "All portal booking refs")
  }

  const handleToggleEarlyUnlockOverride = async (nextEarlyUnlocked: boolean) => {
    if (!isSuperAdmin) return
    const trimmed = earlyUnlockReason.trim()
    if (trimmed.length < 5) {
      const message =
        "Enter an audit reason of at least 5 characters for QR voucher early-unlock override."
      setEarlyUnlockFeedback({ tone: "error", message })
      toast.add({
        title: "Audit reason required",
        description: message,
        type: "error",
      })
      return
    }
    setEarlyUnlockFeedback(null)
    setSavingEarlyUnlock(true)
    try {
      const res = await setVoucherEarlyUnlockOverrideAction({
        applicationId: application.id,
        earlyUnlocked: nextEarlyUnlocked,
        reason: trimmed,
      })
      if (!res.success) {
        const message =
          res.error || "Unable to update QR voucher early-unlock override."
        setEarlyUnlockFeedback({ tone: "error", message })
        toast.add({
          title: "Early-unlock override failed",
          description: message,
          type: "error",
        })
        return
      }
      setLocalVoucherOverride(res.voucherOverride)
      setEarlyUnlockReason("")
      const message = nextEarlyUnlocked
        ? "QR Voucher early-unlock override enabled and audited."
        : "QR Voucher early-unlock override revoked."
      setEarlyUnlockFeedback({ tone: "success", message })
      toast.add({
        title: nextEarlyUnlocked
          ? "QR Voucher early-unlocked"
          : "Override revoked",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Unexpected error updating QR voucher override."
      setEarlyUnlockFeedback({ tone: "error", message })
      toast.add({
        title: "Early-unlock override failed",
        description: message,
        type: "error",
      })
    } finally {
      setSavingEarlyUnlock(false)
    }
  }

  const openReassignDialog = (prefill: ReassignPrefill | null) => {
    setReassignPrefill(prefill)
    setReassignSession((n) => n + 1)
    setReassignOpen(true)
  }

  const handleSelectBackupVendor = (offer: LiveBackupVendorOffer) => {
    const targetId = isTicketBooking
      ? (offer.ticketId ?? "")
      : (offer.departureId ?? "")
    setBackupSheetOpen(false)
    openReassignDialog({
      targetId,
      targetOptionCode: offer.optionCode ?? "",
      updatedSupplierNetCostPkr:
        typeof offer.totalNetPkr === "number" && offer.totalNetPkr > 0
          ? String(Math.round(offer.totalNetPkr))
          : "",
      sourceLabel: `${offer.supplierName}${
        offer.departureDate ? ` (${offer.departureDate})` : ""
      }`,
    })
  }

  const handleSaveSupplierPnr = async () => {
    if (!isSuperAdmin) return
    setPnrFeedback(null)
    setSavingPnr(true)
    try {
      const res = await updateApplicationSupplierPnrAction({
        applicationId: application.id,
        supplierPnr: supplierPnrInput.trim() || null,
      })
      if (!res.success) {
        const message = res.error || "Unable to save supplier PNR."
        setPnrFeedback({ tone: "error", message })
        toast.add({
          title: "PNR save failed",
          description: message,
          type: "error",
        })
        return
      }
      const message = supplierPnrInput.trim()
        ? `Saved supplier PNR: ${supplierPnrInput.trim()}`
        : "Supplier PNR cleared."
      setPnrFeedback({ tone: "success", message })
      toast.add({
        title: "Supplier PNR updated",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to save supplier PNR."
      setPnrFeedback({ tone: "error", message })
      toast.add({
        title: "PNR save failed",
        description: message,
        type: "error",
      })
    } finally {
      setSavingPnr(false)
    }
  }

  const driftBannerTone =
    safeDriftReport?.severity === "blocking"
      ? "border-status-danger-border bg-status-danger-bg text-status-danger"
      : safeDriftReport?.severity === "warning"
        ? "border-status-warning-border bg-status-warning-bg text-status-warning"
        : "border-status-info-border bg-status-info-bg text-status-info"

  const resolvedSharingPrice =
    application.groupDeparture?.sharingPriceOverridePkr ??
    application.groupPackage?.sharingPricePkr ??
    0
  const resolvedQuintPrice =
    application.groupDeparture?.quintPriceOverridePkr ??
    application.groupPackage?.quintPricePkr ??
    0
  const resolvedQuadPrice =
    application.groupDeparture?.quadPriceOverridePkr ??
    application.groupPackage?.quadPricePkr ??
    0
  const resolvedTriplePrice =
    application.groupDeparture?.triplePriceOverridePkr ??
    application.groupPackage?.triplePricePkr ??
    0
  const resolvedDoublePrice =
    application.groupDeparture?.doublePriceOverridePkr ??
    application.groupPackage?.doublePricePkr ??
    0

  const hasVendorTraceability =
    isSuperAdmin &&
    Boolean(
      application.supplier ||
        application.vendorExternalRefSnapshot ||
        application.rawOptionRefSnapshot ||
        application.upstreamSourceSnapshot ||
        application.supplierPnr ||
        safeSuperSnapshot?.vendor ||
        backupOffers.length > 0
    )

  return (
    <div className="flex flex-col gap-6">
      {/* Dossier Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-xs sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xl font-bold text-primary tabular-nums sm:text-2xl">
              {application.referenceNumber}
            </span>
            <Badge
              variant="outline"
              className="border-gold/40 bg-gold/10 text-xs font-semibold text-gold-foreground capitalize"
            >
              {application.source.replace(/_/g, " ")}
            </Badge>
            {application.selectedHotelOptionCode && (
              <Badge
                variant="outline"
                className="border-primary/40 bg-primary/10 text-xs font-bold text-primary"
              >
                Hotel Tier:{" "}
                <span className="font-mono">
                  {application.selectedHotelOptionCode}
                </span>
              </Badge>
            )}
            {acquisitionChannel && (
              <Badge
                variant="outline"
                className="border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
              >
                {acquisitionChannel}
              </Badge>
            )}
            {isLandOnly && (
              <Badge
                variant="outline"
                className="border-gold-border bg-accent text-xs font-semibold text-gold-text"
              >
                Land-Only (Own Flights)
              </Badge>
            )}
            {effectiveFulfillmentCue && (
              <Badge
                variant="outline"
                className={
                  effectiveFulfillmentCue.seatFulfillmentMode ===
                    "prepaid_unheld" ||
                  effectiveFulfillmentCue.bankSettlementReady === false
                    ? "border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                    : "border-border bg-secondary text-xs font-medium text-foreground"
                }
              >
                {effectiveFulfillmentCue.seatFulfillmentMode === "prepaid_unheld"
                  ? "Prepaid Unheld"
                  : effectiveFulfillmentCue.seatFulfillmentMode === "on_request"
                    ? "On-Request Allotment"
                    : "Held Allotment"}
                {effectiveFulfillmentCue.bankSettlementReady === false
                  ? " · Settlement Pending"
                  : ""}
              </Badge>
            )}
            {isSuperAdmin && application.supplier && (
              <Badge
                variant="outline"
                className="border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
              >
                Supplier: {application.supplier.name}
              </Badge>
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            Inquiry received on{" "}
            {new Date(application.createdAt).toLocaleString("en-PK", {
              dateStyle: "medium",
              timeStyle: "short",
              timeZone: "Asia/Karachi",
            })}{" "}
            PKT
          </span>
          {hasAttribution && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
              {application.utmSource && (
                <Badge
                  variant="outline"
                  className="border-status-success-border bg-status-success-bg/80 font-mono text-xs font-semibold text-status-success"
                >
                  {`${application.utmSource.charAt(0).toUpperCase()}${application.utmSource.slice(1)}${
                    application.utmMedium
                      ? ` ${application.utmMedium.toUpperCase()}`
                      : ""
                  }`}
                </Badge>
              )}
              {application.utmCampaign && (
                <Badge
                  variant="outline"
                  className="border-gold-border/60 bg-accent/50 text-xs font-medium text-gold-text"
                >
                  Campaign:{" "}
                  <span className="font-mono">{application.utmCampaign}</span>
                </Badge>
              )}
              {application.landingPage && (
                <Badge
                  variant="outline"
                  className="border-border bg-secondary/70 text-xs font-normal text-foreground"
                >
                  Entry:{" "}
                  <span className="font-mono">{application.landingPage}</span>
                </Badge>
              )}
              {application.utmTerm && (
                <Badge
                  variant="outline"
                  className="border-border bg-secondary/70 text-xs font-normal text-muted-foreground"
                >
                  Term: <span className="font-mono">{application.utmTerm}</span>
                </Badge>
              )}
              {application.httpReferrer && (
                <Badge
                  variant="outline"
                  className="max-w-xs truncate border-border bg-secondary/70 text-xs font-normal text-muted-foreground"
                  title={application.httpReferrer}
                >
                  Referrer:{" "}
                  <span className="font-mono">{application.httpReferrer}</span>
                </Badge>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReassignOrSwap && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openReassignDialog(null)}
              className="border-gold-border bg-card text-xs font-semibold text-primary hover:bg-secondary"
            >
              <ArrowLeftRight data-icon="inline-start" aria-hidden="true" />
              <span>
                {isApproved ? "Swap Approved Inventory" : "Reassign Inventory"}
              </span>
            </Button>
          )}
          <StatusBadge
            status={application.status}
            createdAt={application.createdAt}
            showSlaWarning={true}
          />
        </div>
      </div>

      {/* FLOW-14: Prepaid/Unheld QR Voucher Hold Banner (Operational, T-061 safe for both roles) */}
      {isVoucherHeldForSupplierPnr && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-xl border border-status-warning-border bg-status-warning-bg p-4 text-xs text-status-warning"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-heading text-sm font-bold text-foreground">
              <Lock className="size-4 text-status-warning" aria-hidden="true" />
              <span>QR Voucher held until Supplier PNR is saved</span>
            </span>
            <Badge
              variant="outline"
              className="border-status-warning-border bg-card text-xs font-semibold text-status-warning"
            >
              {PREPAID_ISSUANCE_HOLD_HEADING}
            </Badge>
          </div>
          <p className="leading-relaxed text-foreground">
            This booking uses a{" "}
            <strong>
              {effectiveFulfillmentCue?.seatFulfillmentMode === "prepaid_unheld"
                ? "prepaid unheld allotment"
                : "settlement-pending supplier allotment"}
            </strong>
            . Once approved and paid, the pilgrim&apos;s public QR voucher
            remains in calm issuance hold until the confirmed Supplier PNR is
            saved below (or a Super Admin records an audited early-release
            override).
          </p>
        </div>
      )}

      {/* Super Admin Live Vendor Drift Alert Banner (ADM-05, T-061) */}
      {isSuperAdmin && safeDriftReport && safeDriftReport.hasDrift && (
        <div
          role="alert"
          className={`flex flex-col gap-3 rounded-xl border p-4 text-xs ${driftBannerTone}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="font-heading text-sm font-bold">
                  Live Vendor Drift Alert ({safeDriftReport.severity})
                </span>
                <span className="text-xs">
                  {safeDriftReport.requiresConfirmation
                    ? "Super Admin confirmation is required before approving this booking."
                    : "Informational upstream cost change detected since inquiry capture."}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {typeof safeDriftReport.netDeltaPkr === "number" && (
                <Badge
                  variant="outline"
                  className="border-current bg-card font-mono text-xs font-bold text-current tabular-nums"
                >
                  {formatPkrSignedDelta(safeDriftReport.netDeltaPkr)}
                </Badge>
              )}
              {backupOffers.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setBackupSheetOpen(true)}
                  className="border-current bg-card text-xs font-semibold text-foreground hover:bg-secondary"
                >
                  <Layers data-icon="inline-start" aria-hidden="true" />
                  <span>Backup Vendors ({backupOffers.length})</span>
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-current/20 pt-2.5 sm:grid-cols-4">
            <div>
              <span className="block text-xs opacity-80">Snapshot Net</span>
              <span className="font-mono font-bold tabular-nums">
                {formatPkrAmount(safeDriftReport.snapshotTotalNetPkr)}
              </span>
            </div>
            <div>
              <span className="block text-xs opacity-80">Live Net</span>
              <span className="font-mono font-bold tabular-nums">
                {formatPkrAmount(safeDriftReport.liveTotalNetPkr)}
              </span>
            </div>
            <div>
              <span className="block text-xs opacity-80">Live Status</span>
              <span className="font-semibold capitalize">
                {labelize(safeDriftReport.liveStatus)}
              </span>
            </div>
            <div>
              <span className="block text-xs opacity-80">Seats Remaining</span>
              <span className="font-mono font-bold tabular-nums">
                {safeDriftReport.liveSeatsRemaining ?? "—"}
              </span>
            </div>
          </div>

          <ul className="flex flex-col gap-1.5 border-t border-current/20 pt-2.5">
            {safeDriftReport.issues.map((issue, idx) => (
              <li
                key={`${issue.code}-${idx}`}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-current/20 bg-card px-3 py-2 text-foreground"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-xs font-bold">
                    {issue.code}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {issue.message}
                  </span>
                </div>
                {(issue.snapshotValue !== undefined ||
                  issue.liveValue !== undefined) && (
                  <span className="font-mono text-xs tabular-nums">
                    {String(issue.snapshotValue ?? "—")} →{" "}
                    {String(issue.liveValue ?? "—")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Super Admin Vendor Fulfillment & Traceability Card (ADM-05, T-061) */}
      {hasVendorTraceability && (
        <Card className="border-gold-border bg-card shadow-xs">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
                  <ShieldCheck className="size-4 text-gold-text" aria-hidden="true" />
                  <span>Vendor Fulfillment &amp; Traceability</span>
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Super Admin only upstream vendor references, PNR tracking, and competing offers.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setBackupSheetOpen(true)}
                className="border-gold-border bg-card text-xs font-semibold text-primary hover:bg-secondary"
              >
                <Layers data-icon="inline-start" aria-hidden="true" />
                <span>Backup Vendors ({backupOffers.length})</span>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pt-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="flex flex-col gap-0.5 rounded-lg border border-border p-2.5">
                <span className="text-muted-foreground">Supplier &amp; Tier</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-foreground">
                    {application.supplier?.name ??
                      safeSuperSnapshot?.vendor?.vendorKey ??
                      "Unassigned"}
                  </span>
                  {(application.supplier?.supplierTier ??
                    safeSuperSnapshot?.vendor?.supplierTier) && (
                    <Badge
                      variant="outline"
                      className="border-border bg-secondary text-xs font-medium capitalize"
                    >
                      {application.supplier?.supplierTier ??
                        safeSuperSnapshot?.vendor?.supplierTier}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-0.5 rounded-lg border border-border p-2.5">
                <span className="text-muted-foreground">Vendor Ref</span>
                <span className="font-mono font-semibold text-foreground break-all">
                  {application.vendorExternalRefSnapshot ??
                    safeSuperSnapshot?.vendor?.vendorExternalRef ??
                    "—"}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 rounded-lg border border-border p-2.5">
                <span className="text-muted-foreground">Raw Option Ref</span>
                <span className="font-mono font-semibold text-foreground break-all">
                  {application.rawOptionRefSnapshot ??
                    safeSuperSnapshot?.vendor?.rawOptionRef ??
                    "—"}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 rounded-lg border border-border p-2.5">
                <span className="text-muted-foreground">Upstream Source</span>
                <span className="font-mono font-semibold text-foreground">
                  {application.upstreamSourceSnapshot ??
                    safeSuperSnapshot?.vendor?.upstreamSource ??
                    "—"}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 rounded-lg border border-border p-2.5">
                <span className="text-muted-foreground">Price Basis</span>
                <span className="font-semibold text-foreground capitalize">
                  {labelize(
                    safeSuperSnapshot?.vendor?.priceBasis ??
                      application.groupPackage?.priceBasis
                  )}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 rounded-lg border border-border p-2.5">
                <span className="text-muted-foreground">Adapter</span>
                <span className="font-mono font-semibold text-foreground">
                  {application.supplier?.vendorAdapter ??
                    safeSuperSnapshot?.vendor?.adapter ??
                    "manual"}
                </span>
              </div>
            </div>

            {/* FLOW-09 (`super_admin`-only): Copyable Portal Booking Reference Checklist */}
            {portalRefEntries.length > 0 && (
              <div className="flex flex-col gap-2 rounded-lg border border-gold-border/80 bg-accent/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-primary">
                    <ShieldCheck
                      className="size-3.5 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>
                      Portal Booking Reference Checklist (Super Admin Only)
                    </span>
                  </span>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={handleCopyAllPortalRefs}
                    className="border-gold-border bg-card text-xs font-semibold text-primary hover:bg-secondary"
                  >
                    {copiedRefKey === "__all__" ? (
                      <Check
                        className="size-3 text-status-success"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy className="size-3" aria-hidden="true" />
                    )}
                    <span>
                      {copiedRefKey === "__all__"
                        ? "Copied All"
                        : "Copy All Refs"}
                    </span>
                  </Button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {portalRefEntries.map((entry) => {
                    const isCopied = copiedRefKey === entry.key
                    return (
                      <div
                        key={`${entry.key}-${entry.value}`}
                        className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium text-muted-foreground">
                            {entry.label}{" "}
                            <span className="font-mono text-[10px] text-muted-foreground/80">
                              ({entry.key})
                            </span>
                          </span>
                          <span className="block truncate font-mono text-xs font-bold text-foreground tabular-nums">
                            {entry.value}
                          </span>
                        </div>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          aria-label={`Copy ${entry.label}`}
                          onClick={() =>
                            handleCopyRefValue(
                              entry.key,
                              entry.value,
                              entry.label
                            )
                          }
                          className="shrink-0 border-border bg-background text-xs"
                        >
                          {isCopied ? (
                            <Check
                              className="size-3 text-status-success"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="size-3" aria-hidden="true" />
                          )}
                          <span>{isCopied ? "Copied" : "Copy"}</span>
                        </Button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* FLOW-14 (`super_admin`-only): Full Fulfillment Policy Cues (incl. holdPolicySummary & 2FA) */}
            {(effectiveFulfillmentCue || safeHoldPolicySummary) && (
              <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-secondary/45 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <ShieldAlert
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>Supplier Fulfillment Policy:</span>
                  </span>
                  {effectiveFulfillmentCue && (
                    <Badge
                      variant="outline"
                      className={
                        effectiveFulfillmentCue.seatFulfillmentMode ===
                        "prepaid_unheld"
                          ? "border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                          : "border-border bg-card text-xs font-medium text-foreground"
                      }
                    >
                      {labelize(effectiveFulfillmentCue.seatFulfillmentMode)}
                    </Badge>
                  )}
                  {effectiveFulfillmentCue && (
                    <Badge
                      variant="outline"
                      className={
                        effectiveFulfillmentCue.bankSettlementReady
                          ? "border-status-success-border bg-status-success-bg text-xs font-medium text-status-success"
                          : "border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                      }
                    >
                      {effectiveFulfillmentCue.bankSettlementReady
                        ? "Settlement Bank Ready"
                        : "Settlement Bank Pending"}
                    </Badge>
                  )}
                  {effectiveFulfillmentCue?.requiresPortal2fa && (
                    <Badge
                      variant="outline"
                      className="border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                    >
                      Portal 2FA Required
                    </Badge>
                  )}
                </div>
                {safeHoldPolicySummary && (
                  <p className="text-xs text-muted-foreground">
                    {safeHoldPolicySummary}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field className="flex-1 gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <FieldLabel
                      htmlFor="dossier-supplier-pnr"
                      className="text-xs font-semibold text-foreground"
                    >
                      Supplier PNR / Booking Confirmation Ref
                    </FieldLabel>
                    {isVoucherHeldForSupplierPnr && (
                      <span className="text-[11px] font-semibold text-status-warning">
                        Required to release pilgrim QR Voucher
                      </span>
                    )}
                  </div>
                  <Input
                    id="dossier-supplier-pnr"
                    type="text"
                    value={supplierPnrInput}
                    onChange={(e) => setSupplierPnrInput(e.target.value)}
                    placeholder="e.g. XYZ789 or supplier confirmation #"
                    className={
                      isVoucherHeldForSupplierPnr
                        ? "border-status-warning-border bg-background font-mono text-xs ring-2 ring-status-warning/25"
                        : "bg-background font-mono text-xs"
                    }
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingPnr}
                  onClick={handleSaveSupplierPnr}
                  className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover active:opacity-90 disabled:opacity-50"
                >
                  <Save data-icon="inline-start" aria-hidden="true" />
                  <span>{savingPnr ? "Saving..." : "Save PNR"}</span>
                </Button>
              </div>
              {pnrFeedback && (
                <Alert
                  variant={pnrFeedback.tone === "error" ? "destructive" : "default"}
                  className={
                    pnrFeedback.tone === "error"
                      ? "border-status-danger-border bg-status-danger-bg p-2 text-xs text-status-danger"
                      : "border-status-success-border bg-status-success-bg p-2 text-xs text-status-success"
                  }
                >
                  {pnrFeedback.tone === "error" ? (
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  )}
                  <AlertDescription className="text-xs text-current">
                    {pnrFeedback.message}
                  </AlertDescription>
                </Alert>
              )}

              {/* FLOW-14 (`super_admin`-only): Early-Release QR Voucher Override Control */}
              {(requiresPnrVoucherGate || localVoucherOverride?.earlyUnlocked) && (
                <div className="mt-1 flex flex-col gap-2 rounded-lg border border-status-warning-border/80 bg-status-warning-bg/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Lock
                        className="size-3.5 text-status-warning"
                        aria-hidden="true"
                      />
                      <span>Early-Release QR Voucher Override</span>
                    </span>
                    {effectiveVoucherEarlyUnlocked && (
                      <Badge
                        variant="outline"
                        className="border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success"
                      >
                        Override Active
                      </Badge>
                    )}
                  </div>
                  {localVoucherOverride?.earlyUnlocked && (
                    <p className="text-[11px] text-muted-foreground">
                      Active reason:{" "}
                      <strong className="text-foreground">
                        {localVoucherOverride.reason}
                      </strong>{" "}
                      ({formatPktTimestamp(localVoucherOverride.overriddenAtIso)})
                    </p>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <Field className="flex-1 gap-1">
                      <FieldLabel
                        htmlFor="dossier-early-unlock-reason"
                        className="text-[11px] font-semibold text-foreground"
                      >
                        {effectiveVoucherEarlyUnlocked
                          ? "Audit Reason to Revoke Override *"
                          : "Audit Reason for Early-Release Override *"}
                      </FieldLabel>
                      <Input
                        id="dossier-early-unlock-reason"
                        type="text"
                        value={earlyUnlockReason}
                        onChange={(e) => setEarlyUnlockReason(e.target.value)}
                        placeholder="Mandatory reason (min 5 chars)..."
                        className="h-8 bg-card text-xs"
                      />
                    </Field>
                    <Button
                      type="button"
                      size="sm"
                      variant={effectiveVoucherEarlyUnlocked ? "outline" : "default"}
                      disabled={savingEarlyUnlock}
                      onClick={() =>
                        handleToggleEarlyUnlockOverride(
                          !effectiveVoucherEarlyUnlocked
                        )
                      }
                      className={
                        effectiveVoucherEarlyUnlocked
                          ? "border-status-warning-border bg-card text-xs font-semibold text-status-warning hover:bg-status-warning-bg disabled:opacity-50"
                          : "bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                      }
                    >
                      <ShieldCheck data-icon="inline-start" aria-hidden="true" />
                      <span>
                        {savingEarlyUnlock
                          ? "Updating..."
                          : effectiveVoucherEarlyUnlocked
                            ? "Revoke Early-Release"
                            : "Release QR Voucher Early"}
                      </span>
                    </Button>
                  </div>
                  {earlyUnlockFeedback && (
                    <Alert
                      variant={
                        earlyUnlockFeedback.tone === "error"
                          ? "destructive"
                          : "default"
                      }
                      className={
                        earlyUnlockFeedback.tone === "error"
                          ? "border-status-danger-border bg-status-danger-bg p-2 text-xs text-status-danger"
                          : "border-status-success-border bg-status-success-bg p-2 text-xs text-status-success"
                      }
                    >
                      {earlyUnlockFeedback.tone === "error" ? (
                        <AlertTriangle
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <CheckCircle2
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <AlertDescription className="text-xs text-current">
                        {earlyUnlockFeedback.message}
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tier-0 Booked Itinerary Snapshot (ADM-04 — Both roles, strictly staff-redacted) */}
      {staffInquirySnapshot && (
        <Card className="border-primary/25 bg-card shadow-xs">
          <CardHeader className="border-b border-border pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
                  <Package className="size-4 text-primary" aria-hidden="true" />
                  <span>Booked Itinerary Snapshot (Tier-0)</span>
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Immutable hotels, room tier, pax split, flight schedule, and retail pricing captured at{" "}
                  {formatPktTimestamp(staffInquirySnapshot.capturedAtIso)}.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {staffInquirySnapshot.pricing.selectedRoomType && (
                  <Badge
                    variant="outline"
                    className="border-primary/30 bg-primary/5 text-xs font-bold text-primary capitalize"
                  >
                    {labelize(staffInquirySnapshot.pricing.selectedRoomType)} Room
                  </Badge>
                )}
                {staffInquirySnapshot.swapCount > 0 && (
                  <Badge
                    variant="outline"
                    className="border-gold-border bg-accent text-xs font-semibold text-gold-text tabular-nums"
                  >
                    {staffInquirySnapshot.swapCount} Inventory{" "}
                    {staffInquirySnapshot.swapCount === 1 ? "Swap" : "Swaps"} Logged
                  </Badge>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pt-4 text-xs">
            {/* Booked Accommodations / Multi-leg Split Stays */}
            {staffInquirySnapshot.hotels && (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Building2 className="size-4 text-gold-text" aria-hidden="true" />
                    <span>Booked Accommodations</span>
                  </span>
                  {staffInquirySnapshot.hotels.stayLegs.length > 0 && (
                    <span className="flex flex-wrap items-center gap-1 text-xs font-semibold text-primary capitalize">
                      {staffInquirySnapshot.hotels.stayLegs.map((leg, idx) => (
                        <React.Fragment key={`${leg.city}-${idx}`}>
                          {idx > 0 && (
                            <ArrowRight
                              className="size-3 text-muted-foreground"
                              aria-hidden="true"
                            />
                          )}
                          <span>{leg.city}</span>
                        </React.Fragment>
                      ))}
                    </span>
                  )}
                </div>

                {staffInquirySnapshot.hotels.stayLegs.length > 0 ? (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {staffInquirySnapshot.hotels.stayLegs.map((leg, idx) => (
                      <div
                        key={`${leg.city}-${leg.hotelName}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant="outline"
                            className="border-primary/20 bg-primary/5 text-xs font-semibold text-primary capitalize"
                          >
                            Leg {idx + 1}: {leg.city}
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {leg.hotelName}
                          </span>
                          {leg.orSimilar && (
                            <Badge
                              variant="outline"
                              className="border-gold-border bg-accent text-xs font-medium text-gold-text"
                            >
                              or similar
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                          {leg.distanceLabel && <span>{leg.distanceLabel}</span>}
                          <span className="font-semibold text-foreground">
                            <span className="font-mono">{leg.nights}</span>{" "}
                            Nights
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(isMadinahFirst
                      ? (["madinah", "makkah"] as const)
                      : (["makkah", "madinah"] as const)
                    ).map((cityKey) => {
                      const isMakkah = cityKey === "makkah"
                      const nights = isMakkah
                        ? staffInquirySnapshot.hotels!.makkahNights
                        : staffInquirySnapshot.hotels!.madinahNights
                      const hotelName = isMakkah
                        ? staffInquirySnapshot.hotels!.makkahHotelName
                        : staffInquirySnapshot.hotels!.madinahHotelName
                      const orSimilar = isMakkah
                        ? staffInquirySnapshot.hotels!.makkahOrSimilar
                        : staffInquirySnapshot.hotels!.madinahOrSimilar
                      const distance = isMakkah
                        ? staffInquirySnapshot.hotels!.makkahDistance
                        : staffInquirySnapshot.hotels!.madinahDistance
                      return (
                        <div
                          key={cityKey}
                          className="rounded-lg border border-border p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-primary">
                              {isMakkah ? "Makkah Hotel" : "Madinah Hotel"}
                            </span>
                            {nights !== null && (
                              <span className="font-mono text-muted-foreground tabular-nums">
                                {nights} Nights
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-foreground">
                              {hotelName || "—"}
                            </span>
                            {orSimilar && (
                              <Badge
                                variant="outline"
                                className="border-gold-border bg-accent text-xs text-gold-text"
                              >
                                or similar
                              </Badge>
                            )}
                          </div>
                          {distance && (
                            <span className="mt-0.5 block font-mono text-muted-foreground tabular-nums">
                              {distance}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  {staffInquirySnapshot.hotels.hotelMealPlan && (
                    <Badge
                      variant="outline"
                      className="border-border bg-secondary text-xs font-medium capitalize"
                    >
                      Meal Plan: {labelize(staffInquirySnapshot.hotels.hotelMealPlan)}
                    </Badge>
                  )}
                  {staffInquirySnapshot.hotels.giftedInclusions.map((inc) => (
                    <Badge
                      key={inc}
                      variant="outline"
                      className="border-status-success-border bg-status-success-bg text-xs font-medium text-status-success"
                    >
                      {inc}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Booked Flight & Baggage OR Honest Land-Only Snapshot (`FLOW-19`, `FLOW-20`, `FLOW-21`, `FLOW-23`) */}
            {isLandOnly ? (
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Calendar
                      className="size-4 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>Land-Only Arrival &amp; Own-Flight Arrangement</span>
                  </span>
                  <Badge
                    variant="outline"
                    className="border-gold-border bg-accent text-xs font-semibold text-gold-text"
                  >
                    Own Flights
                  </Badge>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <span className="block text-muted-foreground">
                      Preferred Arrival Date
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {effectiveLandOnly?.preferredArrivalDate ||
                        application.ksaArrivalDate ||
                        "Flexible"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-muted-foreground">
                      Estimated Departure Date
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {effectiveLandOnly?.calculatedDepartureDate ||
                        application.ksaDepartureDate ||
                        "Per Package Duration"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-muted-foreground">
                      Pilgrim Own-Flight Details
                    </span>
                    <span className="font-semibold text-foreground">
                      {effectiveLandOnly?.ownFlightDetails ||
                        "To be shared by pilgrim"}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              staffInquirySnapshot.flight && (
                <div className="flex flex-col gap-2.5 border-t border-border pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Plane
                          className="size-4 text-status-info"
                          aria-hidden="true"
                        />
                        <span>Booked Flight &amp; Baggage</span>
                      </span>
                      {snapshotConnectingBadge ? (
                        <Badge
                          variant="outline"
                          className="border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                        >
                          {snapshotConnectingBadge}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-status-success-border bg-status-success-bg text-xs font-medium text-status-success"
                        >
                          Direct Flight
                        </Badge>
                      )}
                    </div>
                    {staffInquirySnapshot.flight.batchCode && (
                      <span className="font-mono font-semibold text-primary">
                        Batch: {staffInquirySnapshot.flight.batchCode}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <span className="block text-muted-foreground">
                        Airline / Route
                      </span>
                      <span className="font-semibold text-foreground">
                        {staffInquirySnapshot.flight.airlineName ||
                          staffInquirySnapshot.flight.airlineIata ||
                          "—"}
                      </span>
                      {(staffInquirySnapshot.flight.sector ||
                        staffInquirySnapshot.flight.gatewayCode ||
                        staffInquirySnapshot.flight.arrivalAirportCode) && (
                        <span className="block font-mono text-muted-foreground">
                          {staffInquirySnapshot.flight.sector ||
                            `${staffInquirySnapshot.flight.gatewayCode || "—"} → ${
                              staffInquirySnapshot.flight.arrivalAirportCode ||
                              "—"
                            }`}
                        </span>
                      )}
                    </div>
                    <div>
                      <span className="block text-muted-foreground">Outbound</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {staffInquirySnapshot.flight.outboundFlightNumber || "—"}
                      </span>
                      <span className="block font-mono text-muted-foreground tabular-nums">
                        {staffInquirySnapshot.flight.outboundDate || "—"}
                        {staffInquirySnapshot.flight.outboundTime
                          ? ` · ${staffInquirySnapshot.flight.outboundTime}`
                          : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">Return</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {staffInquirySnapshot.flight.returnFlightNumber || "—"}
                      </span>
                      <span className="block font-mono text-muted-foreground tabular-nums">
                        {staffInquirySnapshot.flight.returnDate || "—"}
                        {staffInquirySnapshot.flight.returnTime
                          ? ` · ${staffInquirySnapshot.flight.returnTime}`
                          : ""}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        Baggage &amp; Meal
                      </span>
                      <span className="font-semibold text-foreground">
                        {staffInquirySnapshot.flight.baggageAllowance || "—"}
                      </span>
                      <span className="block text-muted-foreground">
                        {formatTriStateMealLabel(
                          staffInquirySnapshot.flight.mealIncluded
                        )}
                      </span>
                    </div>
                  </div>
                  <FlightSegmentsBreakdown
                    segments={staffInquirySnapshot.flight.segments}
                  />
                </div>
              )
            )}

            {/* Snapshot Pax Breakdown & Pricing */}
            <div className="flex flex-col gap-2.5 border-t border-border pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Snapshot Pax Breakdown &amp; Retail Pricing
                </span>
                <span className="font-mono font-bold text-primary tabular-nums">
                  Total Retail:{" "}
                  {formatPkrAmount(staffInquirySnapshot.pricing.totalRetailPkr)}
                </span>
              </div>

              {staffInquirySnapshot.bookingKind === "group_ticket" ? (
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">Adults</span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.adults}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">
                      Children (Seated)
                    </span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.children ??
                        staffInquirySnapshot.pricing.pax.childrenWithBed +
                          staffInquirySnapshot.pricing.pax.childrenWithoutBed}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">Infants</span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.infants}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">Adults</span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.adults}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">
                      Child w/ Bed
                    </span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.childrenWithBed}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">
                      Child w/o Bed
                    </span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.childrenWithoutBed}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                    <span className="block text-muted-foreground">Infants</span>
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {staffInquirySnapshot.pricing.pax.infants}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-border px-2.5 py-2">
                  <span className="block text-muted-foreground">
                    {staffInquirySnapshot.bookingKind === "group_ticket"
                      ? "Adult Fare"
                      : "Unit Retail"}
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.unitRetailPkr)}
                  </span>
                </div>
                <div className="rounded-lg border border-border px-2.5 py-2">
                  <span className="block text-muted-foreground">
                    {staffInquirySnapshot.bookingKind === "group_ticket"
                      ? "Child Fare"
                      : "CWB Retail"}
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkrAmount(
                      staffInquirySnapshot.bookingKind === "group_ticket"
                        ? (staffInquirySnapshot.pricing.childRetailPkr ??
                            staffInquirySnapshot.pricing.cwbRetailPkr)
                        : staffInquirySnapshot.pricing.cwbRetailPkr
                    )}
                  </span>
                </div>
                <div className="rounded-lg border border-border px-2.5 py-2">
                  <span className="block text-muted-foreground">
                    Infant Retail
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.infantRetailPkr)}
                  </span>
                </div>
                <div className="rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-2">
                  <span className="block text-muted-foreground">
                    Total Retail
                  </span>
                  <span className="font-mono font-bold text-primary tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.totalRetailPkr)}
                  </span>
                </div>
              </div>

              {isSuperAdmin &&
                safeSuperSnapshot &&
                (safeSuperSnapshot.pricing.totalNetPkr !== null ||
                  safeSuperSnapshot.pricing.unitNetPkr !== null) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-gold-border bg-accent/40 px-3 py-2 text-xs text-foreground tabular-nums">
                    <span className="font-semibold text-gold-text">
                      Super Admin Snapshot Net:
                    </span>
                    <span>
                      Unit{" "}
                      <span className="font-mono">
                        {formatPkrAmount(safeSuperSnapshot.pricing.unitNetPkr)}
                      </span>
                    </span>
                    <span>
                      Total{" "}
                      <span className="font-mono">
                        {formatPkrAmount(safeSuperSnapshot.pricing.totalNetPkr)}
                      </span>
                    </span>
                  </div>
                )}

              {/* FLOW-15 (`super_admin`-only): UpSky `comtype=1` Gross Payable vs Commission Credit */}
              {showCommissionGrossBreakdown && safePricingBreakdown && (
                <div className="flex flex-col gap-2 rounded-lg border border-gold-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-primary">
                      Gross Payable vs Commission Credit (Super Admin Only)
                    </span>
                    <Badge
                      variant="outline"
                      className="border-gold-border bg-accent text-xs font-semibold text-gold-text"
                    >
                      {labelize(safePricingBreakdown.priceBasis)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-background px-2.5 py-2">
                      <span className="block text-[11px] text-muted-foreground">
                        Gross Payable to Vendor
                      </span>
                      <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                        {formatPkrAmount(
                          safePricingBreakdown.grossPayableTotalPkr
                        )}
                      </span>
                    </div>
                    <div className="rounded-md border border-status-success-border bg-status-success-bg/50 px-2.5 py-2">
                      <span className="block text-[11px] text-status-success">
                        Commission Credit
                      </span>
                      <span className="font-mono text-sm font-bold text-status-success tabular-nums">
                        -
                        {formatPkrAmount(
                          safePricingBreakdown.commissionDeductionTotalPkr
                        )}
                      </span>
                    </div>
                    <div className="rounded-md border border-primary/25 bg-primary/5 px-2.5 py-2">
                      <span className="block text-[11px] text-muted-foreground">
                        Effective Net
                      </span>
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {formatPkrAmount(
                          safePricingBreakdown.effectiveNetTotalPkr ??
                            Math.max(
                              0,
                              (safePricingBreakdown.grossPayableTotalPkr ?? 0) -
                                (safePricingBreakdown.commissionDeductionTotalPkr ??
                                  0)
                            )
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Full Swap History Audit Log (Super Admin Only) */}
            {isSuperAdmin &&
              safeSuperSnapshot &&
              safeSuperSnapshot.swapHistory.length > 0 && (
                <div className="flex flex-col gap-2 border-t border-border pt-3">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <History className="size-3.5 text-primary" aria-hidden="true" />
                    <span>
                      Inventory Swap Audit History (
                      {safeSuperSnapshot.swapHistory.length})
                    </span>
                  </span>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {safeSuperSnapshot.swapHistory.map((ev, idx) => (
                      <div
                        key={`${ev.swappedAtIso}-${idx}`}
                        className="flex flex-col gap-1 px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {ev.reason}
                          </span>
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {formatPktTimestamp(ev.swappedAtIso)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
                          {ev.previousPackageId !== ev.nextPackageId &&
                            (ev.previousPackageId || ev.nextPackageId) && (
                              <span>
                                Package:{" "}
                                <span className="font-mono">
                                  {ev.previousPackageId
                                    ? ev.previousPackageId.slice(0, 8)
                                    : "—"}{" "}
                                  →{" "}
                                  {ev.nextPackageId
                                    ? ev.nextPackageId.slice(0, 8)
                                    : "—"}
                                </span>
                              </span>
                            )}
                          {ev.previousDepartureId !== ev.nextDepartureId &&
                            (ev.previousDepartureId || ev.nextDepartureId) && (
                              <span>
                                Departure:{" "}
                                <span className="font-mono">
                                  {ev.previousDepartureId
                                    ? ev.previousDepartureId.slice(0, 8)
                                    : "Land-Only"}{" "}
                                  →{" "}
                                  {ev.nextDepartureId
                                    ? ev.nextDepartureId.slice(0, 8)
                                    : "Land-Only"}
                                </span>
                              </span>
                            )}
                          {ev.previousTicketId !== ev.nextTicketId &&
                            (ev.previousTicketId || ev.nextTicketId) && (
                              <span>
                                Ticket:{" "}
                                <span className="font-mono">
                                  {ev.previousTicketId
                                    ? ev.previousTicketId.slice(0, 8)
                                    : "—"}{" "}
                                  →{" "}
                                  {ev.nextTicketId
                                    ? ev.nextTicketId.slice(0, 8)
                                    : "—"}
                                </span>
                              </span>
                            )}
                          {(ev.previousOptionCode || ev.nextOptionCode) && (
                            <span>
                              Option:{" "}
                              <span className="font-mono">
                                {ev.previousOptionCode ?? "—"} →{" "}
                                {ev.nextOptionCode ?? "—"}
                              </span>
                            </span>
                          )}
                          {(ev.previousNetPkr != null ||
                            ev.nextNetPkr != null) && (
                            <span>
                              Net:{" "}
                              <span className="font-mono">
                                {formatPkrAmount(ev.previousNetPkr)} →{" "}
                                {formatPkrAmount(ev.nextNetPkr)}
                              </span>
                            </span>
                          )}
                          {ev.previousSupplierId !== ev.nextSupplierId &&
                            (ev.previousSupplierId || ev.nextSupplierId) && (
                              <span>Supplier Changed</span>
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </CardContent>
        </Card>
      )}

      {/* 1. Pilgrim Contact Card */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
            <User className="size-4 text-primary" aria-hidden="true" />
            <span>Lead Pilgrim &amp; Contact Details</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="text-xs text-muted-foreground">Pilgrim Name</span>
              <p className="text-sm font-semibold text-foreground">
                {application.customerName}
              </p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">
                City of Residence
              </span>
              <p className="flex items-center gap-1 text-sm font-semibold text-foreground">
                <MapPin
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                {application.customerCity}
              </p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">Direct Phone</span>
              <p className="font-mono text-sm font-semibold text-foreground tabular-nums">
                {application.customerPhone}
              </p>
            </div>
            <div>
              <span className="text-xs text-muted-foreground">
                WhatsApp Number
              </span>
              <p className="font-mono text-sm font-semibold text-status-success tabular-nums">
                {application.customerWhatsapp}
              </p>
            </div>
            {application.customerEmail && (
              <div className="sm:col-span-2">
                <span className="text-xs text-muted-foreground">
                  Email Address
                </span>
                <p className="font-mono text-sm text-foreground">
                  {application.customerEmail}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <a
              href={`tel:${application.customerPhone}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Phone className="size-3.5 text-primary" aria-hidden="true" />
              <span>Call Pilgrim</span>
            </a>
            <a
              href={`https://wa.me/${cleanWa}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-1.5 text-xs font-semibold text-status-success transition-colors hover:bg-status-success-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <MessageSquare
                className="size-3.5 text-status-success"
                aria-hidden="true"
              />
              <span>Open WhatsApp</span>
            </a>
            {application.customerEmail && (
              <a
                href={`mailto:${application.customerEmail}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Mail
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <span>Email Pilgrim</span>
              </a>
            )}
          </div>

          {application.revisionNotesCustomer && (
            <div className="rounded-lg bg-status-info-bg p-3 text-xs text-status-info">
              <span className="mb-1 block font-semibold">
                Pilgrim Revision Request Notes:
              </span>
              <p className="whitespace-pre-wrap" dir="auto">
                {application.revisionNotesCustomer}
              </p>
            </div>
          )}

          {application.specialRequests && (
            <div className="rounded-lg bg-status-warning-bg p-3 text-xs text-status-warning">
              <span className="mb-1 block font-semibold">
                Pilgrim Notes / Special Requests:
              </span>
              <p className="whitespace-pre-wrap" dir="auto">
                {application.specialRequests}
              </p>
            </div>
          )}

          {application.source === "hajj_inquiry" &&
            (application.hajjConsultationType || application.hajjInquiryJson) && (
              <div className="flex flex-col gap-1.5 rounded-lg bg-accent/50 p-3 text-xs">
                <span className="block font-semibold text-foreground">
                  Hajj 2027 Consultation Preferences:
                </span>
                {application.hajjConsultationType && (
                  <p className="text-foreground">
                    <span className="text-muted-foreground">
                      Consultation Tier:
                    </span>{" "}
                    <strong className="capitalize">
                      {application.hajjConsultationType.replace(/_/g, " ")}
                    </strong>
                  </p>
                )}
                {application.hajjInquiryJson &&
                  Object.entries(application.hajjInquiryJson).map(
                    ([key, val]) =>
                      val !== null &&
                      val !== undefined &&
                      String(val).trim() ? (
                        <p key={key} className="text-muted-foreground">
                          <span className="capitalize">
                            {key.replace(/([A-Z])/g, " $1").replace(/_/g, " ")}:
                          </span>{" "}
                          <strong className="text-foreground">
                            {String(val)}
                          </strong>
                        </p>
                      ) : null
                  )}
              </div>
            )}
        </CardContent>
      </Card>

      {/* 2. Journey Overview & Pilgrims Breakdown */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
            <Calendar className="size-4 text-primary" aria-hidden="true" />
            <span>Kingdom of Saudi Arabia (KSA) Stay &amp; Demographics</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-border p-3">
              <span className="block text-xs text-muted-foreground">
                Arrival Date
              </span>
              <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                {application.ksaArrivalDate || "TBD"}
              </span>
            </div>
            <div className="rounded-lg border border-border p-3">
              <span className="block text-xs text-muted-foreground">
                Departure Date
              </span>
              <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                {application.ksaDepartureDate || "TBD"}
              </span>
            </div>
            <div className="rounded-lg border border-border p-3">
              <span className="block text-xs text-muted-foreground">
                Duration in KSA
              </span>
              <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                {application.totalKsaDays
                  ? `${application.totalKsaDays} Days`
                  : "Flexible"}
              </span>
            </div>
            <div className="rounded-lg border border-border p-3">
              <span className="block text-xs text-muted-foreground">
                Auto Visa Tier
              </span>
              <span className="text-xs font-bold text-primary">
                {application.calculatedVisaTier === "long_term"
                  ? "Long-Term (>30d)"
                  : "Short-Term (<=30d)"}
              </span>
            </div>
          </div>

          {effectiveCitySequence && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/5 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-muted-foreground">
                Sacred Route Sequence:
              </span>
              <span className="font-bold text-primary">
                {formatCitySequence(effectiveCitySequence)}
                {!isLandOnly && effectiveEntryAirport
                  ? ` (In: ${effectiveEntryAirport}`
                  : ""}
                {!isLandOnly && application.exitAirport
                  ? ` · Out: ${application.exitAirport})`
                  : !isLandOnly && effectiveEntryAirport
                    ? ")"
                    : ""}
              </span>
            </div>
          )}

          {/* FLOW-12 / FLOW-03: Explicit CWB & Hotel Beds vs Flight/Coach Seats */}
          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Users className="size-4 text-primary" aria-hidden="true" />
                <span>Passenger Manifest Breakdown:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold tabular-nums">
                <Badge
                  variant="outline"
                  className="border-border bg-secondary text-xs font-semibold text-foreground tabular-nums"
                >
                  <span className="font-mono">{manifest.totalPassports}</span>{" "}
                  Passports
                </Badge>
                {manifest.hasHotelBeds && (
                  <Badge
                    variant="outline"
                    className="border-primary/25 bg-primary/5 text-xs font-bold text-primary tabular-nums"
                  >
                    <span className="font-mono">{manifest.hotelBeds}</span> Hotel{" "}
                    {manifest.hotelBeds === 1 ? "Bed" : "Beds"}
                  </Badge>
                )}
                {manifest.isTicketBooking ? (
                  <Badge
                    variant="outline"
                    className="border-status-info-border bg-status-info-bg text-xs font-bold text-status-info tabular-nums"
                  >
                    <span className="font-mono">
                      {manifest.flightOrCoachSeats}
                    </span>{" "}
                    Flight Seats
                  </Badge>
                ) : application.includeFlights && !manifest.isLandOnly ? (
                  <Badge
                    variant="outline"
                    className="border-status-info-border bg-status-info-bg text-xs font-bold text-status-info tabular-nums"
                  >
                    <span className="font-mono">
                      {manifest.flightOrCoachSeats}
                    </span>{" "}
                    {application.includeTransport || manifest.hasHotelBeds
                      ? "Flight/Coach Seats"
                      : "Flight Seats"}
                  </Badge>
                ) : application.includeTransport ? (
                  <Badge
                    variant="outline"
                    className="border-border bg-secondary text-xs font-semibold text-foreground tabular-nums"
                  >
                    <span className="font-mono">
                      {manifest.flightOrCoachSeats}
                    </span>{" "}
                    Coach Seats
                  </Badge>
                ) : null}
                <Badge
                  variant="outline"
                  className="border-border bg-card text-xs font-medium text-muted-foreground tabular-nums"
                >
                  <span className="font-mono">{manifest.infants}</span> Infant{" "}
                  {manifest.infants === 1 ? "Passport" : "Passports"}
                </Badge>
              </div>
            </div>

            {!manifest.hasHotelBeds ? (
              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Adults (12+ yrs)
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.adults}
                  </span>
                </div>
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Children (2–11 yrs)
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.childrenTotal}
                  </span>
                </div>
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Infants (&lt;2 yrs)
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.infants}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-center text-xs sm:grid-cols-4">
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Adults (12+ yrs)
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.adults}
                  </span>
                </div>
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Children w/ Bed
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.childrenWithBed}
                  </span>
                </div>
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Children w/o Bed
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.childrenWithoutBed}
                  </span>
                </div>
                <div className="rounded-md bg-secondary p-2.5">
                  <span className="block text-muted-foreground">
                    Infants (&lt;2 yrs)
                  </span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {manifest.infants}
                  </span>
                </div>
              </div>
            )}

            <p className="mt-2 text-xs text-muted-foreground">
              {manifest.isTicketBooking ||
              (!manifest.hasHotelBeds && application.includeFlights)
                ? "* Note: Adults & Children occupy confirmed airline seats. Infants travel on lap (0 flight seats) and require an individual infant passport/ticket."
                : !manifest.hasHotelBeds && application.includeTransport
                  ? "* Note: Adults & Children occupy confirmed coach/vehicle seats. Infants occupy 0 seats and require an individual passport."
                  : !manifest.hasHotelBeds
                    ? "* Note: Each Adult, Child, and Infant requires an individual passport for visa processing (no hotel bed allocation requested)."
                    : manifest.isLandOnly
                      ? "* Note: Hotel Beds count Adults + Children w/ Bed. Children w/o Bed share parents' bed (0 hotel beds; coach seat applies if ground transport is included). Infants occupy 0 beds and 0 seats (passport/visa only)."
                      : "* Note: Hotel Beds count Adults + Children w/ Bed. Flight/Coach Seats count Adults + Children w/ Bed + Children w/o Bed. Infants require individual visa and infant air ticket (0 hotel beds, 0 seats)."}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* 2b. Pilgrim Document Upload Portal & Staff Verification (`Spec 0029`) */}
      {documentPortal && (
        <PilgrimDocumentsReviewPanel
          applicationId={application.id}
          referenceNumber={application.referenceNumber}
          customerName={application.customerName}
          customerEmail={application.customerEmail ?? null}
          customerPhone={application.customerPhone}
          customerWhatsapp={application.customerWhatsapp}
          documentPortal={documentPortal}
        />
      )}

      {/* 3. Flights Configuration (only when flights are included — omitted for Land-Only) */}
      {application.includeFlights && !isLandOnly && (
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
              <Plane className="size-4 text-status-info" aria-hidden="true" />
              <span>Flight Routing &amp; Airline Preferences</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
              <div>
                <span className="block text-muted-foreground">
                  Origin Departure
                </span>
                <span className="font-semibold text-foreground">
                  {application.departureCity
                    ? `${application.departureCity.cityName} (${application.departureCity.airportCode})`
                    : "Not specified"}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">
                  Entry Airport (KSA)
                </span>
                <span className="font-semibold text-foreground">
                  {effectiveEntryAirport === "MED"
                    ? "Madinah (MED)"
                    : effectiveEntryAirport === "JED"
                      ? "Jeddah (JED)"
                      : effectiveEntryAirport ||
                        (isMadinahFirst ? "Madinah (MED)" : "Per Flight Ticket")}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">
                  Route &amp; Cabin
                </span>
                <span className="font-semibold text-foreground capitalize">
                  {effectiveRouteDisplayLabel} ·{" "}
                  {application.cabinClass || "Economy"}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">
                  Preferred Carrier
                </span>
                <span className="font-semibold text-foreground">
                  {application.preferredAirline?.name ||
                    application.groupPackage?.airline?.name ||
                    "Best Available"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Group Flight Ticket Reservation Card (`Spec 0032`) */}
      {application.source === "group_ticket" && application.groupTicket && (
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="border-b border-border bg-primary/5 pb-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Plane className="size-4 text-primary" aria-hidden="true" />
                <CardTitle className="font-heading text-base font-bold text-foreground">
                  {application.groupTicket.airlineNameSnapshot} ·{" "}
                  {application.groupTicket.sector}
                </CardTitle>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {ticketConnectingBadge && (
                  <Badge
                    variant="outline"
                    className="border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                  >
                    {ticketConnectingBadge}
                  </Badge>
                )}
                {application.groupTicket.allowsChildren === false && (
                  <Badge
                    variant="outline"
                    className="border-status-danger-border bg-status-danger-bg text-xs font-semibold text-status-danger"
                  >
                    Adult-Only
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className="border-primary/30 bg-primary/10 font-mono text-xs font-bold text-primary"
                >
                  Ticket: {application.groupTicket.ticketCode} (
                  {application.groupTicket.status.replace(/_/g, " ")})
                </Badge>
              </div>
            </div>
            <CardDescription className="text-xs text-muted-foreground">
              Group airline seat allotment (
              {application.groupTicket.category.replace(/_/g, " ")} ·{" "}
              {ticketConnectingBadge ?? "Direct"} ·{" "}
              {formatTriStateMealLabel(application.groupTicket.mealIncluded)}).
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/5 p-3 text-xs">
              <span>
                Requested Seats:{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  {application.bedAndSeatCount} Seated ({application.infants}{" "}
                  Infant)
                </strong>
              </span>
              <span className="font-mono font-bold text-primary tabular-nums">
                {application.groupTicket.bookedSeats} /{" "}
                {application.groupTicket.totalSeats} Booked (
                {Math.max(
                  0,
                  application.groupTicket.totalSeats -
                    application.groupTicket.bookedSeats
                )}{" "}
                Left)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-border p-3">
                <span className="block text-xs text-muted-foreground">
                  Outbound Flight
                </span>
                <span className="font-mono font-bold text-foreground tabular-nums">
                  {application.groupTicket.outboundFlightNumber}
                </span>
                <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                  {application.groupTicket.outboundDate}
                  {application.groupTicket.outboundTime
                    ? ` · ${application.groupTicket.outboundTime}`
                    : ""}
                </span>
              </div>
              {application.groupTicket.returnDate && (
                <div className="rounded-lg border border-border p-3">
                  <span className="block text-xs text-muted-foreground">
                    Return Flight
                  </span>
                  <span className="font-mono font-bold text-foreground tabular-nums">
                    {application.groupTicket.returnFlightNumber || "Confirmed"}
                  </span>
                  <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                    {application.groupTicket.returnDate}
                    {application.groupTicket.returnTime
                      ? ` · ${application.groupTicket.returnTime}`
                      : ""}
                  </span>
                </div>
              )}
              <div className="rounded-lg border border-border p-3">
                <span className="block text-xs text-muted-foreground">
                  Baggage &amp; Meal Policy
                </span>
                <span className="font-semibold text-foreground">
                  {application.groupTicket.baggageAllowance || "Airline Standard"}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {formatTriStateMealLabel(application.groupTicket.mealIncluded)}
                </span>
              </div>
            </div>
            <FlightSegmentsBreakdown
              segments={application.groupTicket.segmentsJson}
            />
          </CardContent>
        </Card>
      )}

      {/* Pre-Built Group Package & Flight Seat Block Card */}
      {application.source === "group_booking" &&
        (application.groupPackage || application.groupDeparture) && (
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="border-b border-border bg-primary/5 pb-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Package className="size-4 text-primary" aria-hidden="true" />
                  <CardTitle className="font-heading text-base font-bold text-foreground">
                    {application.groupPackage?.title ||
                      "Pre-Built Group Umrah Package"}
                  </CardTitle>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {application.groupPackage?.tier && (
                    <Badge
                      variant="outline"
                      className="border-gold-border/60 bg-accent/60 text-xs font-bold text-gold-text capitalize"
                    >
                      {application.groupPackage.tier.replace(/_/g, " ")} Tier
                    </Badge>
                  )}
                  {application.groupDeparture && (
                    <Badge
                      variant="outline"
                      className="border-primary/30 bg-primary/10 font-mono text-xs font-bold text-primary capitalize"
                    >
                      Batch: {application.groupDeparture.batchCode} (
                      {application.groupDeparture.status.replace(/_/g, " ")})
                    </Badge>
                  )}
                </div>
              </div>
              <CardDescription className="text-xs text-muted-foreground">
                Fixed-schedule departure block with confirmed flight allotments
                &amp; live catalog reference.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 pt-4">
              {!isLandOnly && application.groupDeparture && (
                <div className="rounded-lg bg-primary/5 p-3 text-xs">
                  <div className="mb-2 flex items-center justify-between border-b border-primary/10 pb-2">
                    <span className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Users className="size-3.5 text-primary" aria-hidden="true" />
                      <span>Departure Flight Seat Allotment</span>
                    </span>
                    <span className="font-bold text-primary tabular-nums">
                      <span className="font-mono">
                        {application.groupDeparture.bookedSeats} /{" "}
                        {application.groupDeparture.totalSeats}
                      </span>{" "}
                      Seats Booked
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Pilgrim Request:{" "}
                      <strong className="text-foreground tabular-nums">
                        <span className="font-mono">{manifest.hotelBeds}</span>{" "}
                        Hotel Beds ·{" "}
                        <span className="font-mono">
                          {manifest.flightOrCoachSeats}
                        </span>{" "}
                        Flight/Coach Seats
                      </strong>{" "}
                      ({manifest.totalPassports} Passports)
                    </span>
                    <span>
                      Batch Inventory:{" "}
                      <strong className="text-status-success tabular-nums">
                        <span className="font-mono">
                          {Math.max(
                            0,
                            application.groupDeparture.totalSeats -
                              application.groupDeparture.bookedSeats
                          )}
                        </span>{" "}
                        Available
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              {isLandOnly ? (
                <div className="flex flex-col gap-2 rounded-lg border border-gold-border/70 bg-accent/30 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Calendar
                      className="size-3.5 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>Land-Only Package (Pilgrim Own Flights)</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Preferred Arrival Date
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {effectiveLandOnly?.preferredArrivalDate ||
                          application.ksaArrivalDate ||
                          "Flexible"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Estimated Departure
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {effectiveLandOnly?.calculatedDepartureDate ||
                          application.ksaDepartureDate ||
                          "Per Package Duration"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Own Flight Details
                      </span>
                      <span className="font-semibold text-foreground">
                        {effectiveLandOnly?.ownFlightDetails ||
                          "Not provided yet"}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Plane
                        className="size-3.5 text-status-info"
                        aria-hidden="true"
                      />
                      <span>Group Charter &amp; Flight Routing</span>
                    </div>
                    {departureConnectingBadge ? (
                      <Badge
                        variant="outline"
                        className="border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                      >
                        {departureConnectingBadge}
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="border-border bg-secondary text-xs font-medium text-foreground"
                      >
                        {application.groupDeparture?.arrivalAirportCode
                          ? `Direct · Entry ${application.groupDeparture.arrivalAirportCode}`
                          : "Direct"}
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Outbound Flight
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {application.groupDeparture?.outboundFlightNumber || "TBD"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Return Flight
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {application.groupDeparture?.returnFlightNumber || "TBD"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Airline Carrier
                      </span>
                      <span className="font-semibold text-foreground">
                        {application.groupPackage?.airline?.name ||
                          application.preferredAirline?.name ||
                          "Assigned Carrier"}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-muted-foreground">
                        Baggage Allowance
                      </span>
                      <span className="font-semibold text-foreground">
                        {application.groupDeparture?.baggageAllowance || "—"}
                      </span>
                    </div>
                  </div>
                  <FlightSegmentsBreakdown
                    segments={application.groupDeparture?.segmentsJson}
                  />
                  {application.groupDeparture?.flightScheduleSummary && (
                    <p className="mt-1 border-t border-border/60 pt-1.5 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        Flight Schedule:
                      </span>{" "}
                      {application.groupDeparture.flightScheduleSummary}
                    </p>
                  )}
                </div>
              )}

              {application.groupPackage && (
                <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Building2
                      className="size-3.5 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>
                      {staffInquirySnapshot
                        ? "Current Catalog Package Reference (Option #1)"
                        : "Package Accommodations"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(isMadinahFirst
                      ? (["madinah", "makkah"] as const)
                      : (["makkah", "madinah"] as const)
                    ).map((cityKey) => {
                      const isMakkah = cityKey === "makkah"
                      const nights = isMakkah
                        ? (application.groupPackage!.makkahNights ?? 0)
                        : (application.groupPackage!.madinahNights ?? 0)
                      const hotel = isMakkah
                        ? application.groupPackage!.makkahHotel
                        : application.groupPackage!.madinahHotel
                      const orSimilar = isMakkah
                        ? Boolean(application.groupPackage!.makkahOrSimilar)
                        : Boolean(application.groupPackage!.madinahOrSimilar)
                      return (
                        <div key={cityKey} className="rounded-lg bg-secondary p-2.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-primary">
                              {isMakkah ? "Makkah Hotel" : "Madinah Hotel"}
                            </span>
                            <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                              <span className="font-mono">{nights}</span> Nights
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-semibold text-foreground">
                              {hotel?.name || "—"}
                            </p>
                            {orSimilar && (
                              <Badge
                                variant="outline"
                                className="border-gold-border bg-accent text-[11px] font-medium text-gold-text"
                              >
                                or similar
                              </Badge>
                            )}
                          </div>
                          {hotel?.distanceLabel && (
                            <span className="block text-xs text-muted-foreground">
                              {hotel.distanceLabel}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Live DB Package Rates — zero hardcoded fallbacks (ADM-04) */}
              {application.groupPackage && (
                <div className="rounded-lg border border-border p-3 text-xs">
                  <span className="mb-2 block font-semibold text-foreground">
                    Live Catalog Package Rates (PKR per Pilgrim):
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-5">
                    <div className="rounded bg-secondary p-2">
                      <span className="block text-xs text-muted-foreground">
                        Sharing
                      </span>
                      <span className="font-mono font-bold text-primary tabular-nums">
                        {formatPkrAmount(resolvedSharingPrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block text-xs text-muted-foreground">
                        Quint
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedQuintPrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block text-xs text-muted-foreground">
                        Quad
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedQuadPrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block text-xs text-muted-foreground">
                        Triple
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedTriplePrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block text-xs text-muted-foreground">
                        Double
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedDoublePrice)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

      {/* 4. Ordered Hotel Stays */}
      {application.includeHotels && application.hotelStays.length > 0 && (
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
              <Building2 className="size-4 text-gold-text" aria-hidden="true" />
              <span>
                Hotel Accommodations ({application.hotelStays.length} Stays)
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {application.hotelStays.map((stay, index) => {
              const priv = stay.privateRoomAllocation
              return (
                <div
                  key={stay.id}
                  className="rounded-lg border border-border p-4"
                >
                  <div className="mb-2 flex flex-col gap-1 border-b border-border pb-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className="border-primary/20 bg-primary/5 text-xs font-bold text-primary capitalize"
                      >
                        Stay {index + 1}: {stay.city}
                      </Badge>
                      <span className="font-heading text-sm font-bold text-foreground">
                        {stay.hotel.name}
                      </span>
                      <div
                        className="flex items-center text-gold"
                        aria-hidden="true"
                      >
                        {Array.from({ length: stay.hotel.starRating }).map(
                          (_, i) => (
                            <Star key={i} className="size-3 fill-gold" />
                          )
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-muted-foreground">
                      {stay.hotel.distanceLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    <div>
                      <span className="block text-muted-foreground">
                        Check-in to Check-out
                      </span>
                      <span className="font-semibold text-foreground tabular-nums">
                        <span className="font-mono">{stay.checkInDate}</span> →{" "}
                        <span className="font-mono">{stay.checkOutDate}</span>
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">Nights</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        <span className="font-mono">{stay.nights}</span> Nights
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">
                        Room &amp; Dining
                      </span>
                      <span className="font-semibold text-foreground capitalize">
                        {stay.roomCategory === "private"
                          ? "Private Rooms"
                          : "Shared Beds"}{" "}
                        · {(stay.mealPlan || "room_only").replace(/_/g, " ")}
                      </span>
                    </div>
                  </div>

                  {stay.roomCategory === "private" && priv && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-secondary px-2.5 py-2 text-xs">
                      <span className="font-semibold text-foreground">
                        Room Allocation:
                      </span>
                      {priv.double > 0 && <span>{priv.double} Double</span>}
                      {priv.triple > 0 && <span>{priv.triple} Triple</span>}
                      {priv.quad > 0 && <span>{priv.quad} Quad</span>}
                    </div>
                  )}
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* 5. Ground Transport Segments */}
      {application.includeTransport &&
        application.transportSegments.length > 0 && (
          <Card className="border-border bg-card shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
                <Car
                  className="size-4 text-status-success"
                  aria-hidden="true"
                />
                <span>
                  Ground Transport Itinerary (
                  {application.transportSegments.length} Segments)
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {application.transportSegments.map((segment, idx) => (
                <div
                  key={segment.id}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 font-mono text-xs font-bold text-primary tabular-nums">
                      {idx + 1}
                    </span>
                    <div>
                      <span className="block font-semibold text-foreground">
                        {segment.sector.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {segment.serviceType === "private"
                          ? "Private VIP Transfer"
                          : "Shared Pilgrim Coach"}{" "}
                        · {segment.vehicleQuantity}x {segment.vehicle.name}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {segment.scheduledDate && (
                      <span className="font-mono text-muted-foreground tabular-nums">
                        {segment.scheduledDate}
                      </span>
                    )}
                    {segment.pickupTime && (
                      <Badge
                        variant="outline"
                        className="border-border bg-secondary text-xs tabular-nums"
                      >
                        Pickup:{" "}
                        <span className="font-mono">{segment.pickupTime}</span>
                      </Badge>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

      {/* 6. Sacred Ziyarat Places */}
      {application.includeZiyarat && ziyaratPlaces.length > 0 && (
        <Card className="border-border bg-card shadow-xs">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 font-heading text-base font-bold text-foreground">
              <Compass className="size-4 text-primary" aria-hidden="true" />
              <span>
                Historical Ziyarat &amp; Sacred Sites ({ziyaratPlaces.length}{" "}
                Sites)
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {ziyaratPlaces.map((place) => (
                <div
                  key={place.id}
                  className="rounded-lg border border-border p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {place.name}
                    </span>
                    <ArabicText className="text-sm text-gold-text">
                      {place.arabicName}
                    </ArabicText>
                  </div>
                  <span className="mt-0.5 block text-xs text-muted-foreground capitalize">
                    {place.city}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Super Admin Backup Vendors Sheet (ADM-05, T-061) */}
      {isSuperAdmin && (
        <Sheet open={backupSheetOpen} onOpenChange={setBackupSheetOpen}>
          <SheetContent
            side="right"
            className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
          >
            <SheetHeader className="border-b border-border bg-secondary/40 p-4 pr-12">
              <SheetTitle className="font-heading text-base font-bold text-foreground">
                Backup Competing Vendors ({backupOffers.length})
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Super Admin view combining live DB competing offers and captured inquiry snapshot backups.
              </SheetDescription>
            </SheetHeader>

            <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4 text-xs">
              {backupOffers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  No competing live or snapshot backup vendor offers found for this itinerary.
                </div>
              ) : (
                backupOffers.map((offer, idx) => {
                  const selectable = Boolean(
                    canReassignOrSwap &&
                      (isTicketBooking ? offer.ticketId : offer.departureId)
                  )
                  return (
                    <div
                      key={`${offer.supplierId}-${offer.departureId ?? offer.ticketId ?? idx}`}
                      className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-heading text-sm font-bold text-foreground">
                            {offer.supplierName}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {offer.vendorExternalRef ?? offer.optionCode ?? offer.vendorKey}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={
                              offer.supplierTier === "direct"
                                ? "border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success capitalize"
                                : "border-border bg-secondary text-xs font-medium capitalize"
                            }
                          >
                            {offer.supplierTier}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="border-border bg-secondary text-xs font-medium"
                          >
                            {offer.source === "live_db" ? "Live DB" : "Snapshot"}
                          </Badge>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 tabular-nums">
                        <div>
                          <span className="block text-xs text-muted-foreground">
                            Unit Net
                          </span>
                          <span className="font-mono font-semibold text-foreground">
                            {formatPkrAmount(offer.unitNetPkr)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-xs text-muted-foreground">
                            Total Net
                          </span>
                          <span className="font-mono font-bold text-primary">
                            {formatPkrAmount(offer.totalNetPkr)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-xs text-muted-foreground">
                            Unit Retail
                          </span>
                          <span className="font-mono font-semibold text-foreground">
                            {formatPkrAmount(offer.unitRetailPkr)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                        <span className="text-xs text-muted-foreground tabular-nums">
                          <span className="font-mono">
                            {offer.seatsRemaining}
                          </span>{" "}
                          seats left
                          {offer.departureDate ? (
                            <>
                              {" "}
                              ·{" "}
                              <span className="font-mono">
                                {offer.departureDate}
                              </span>
                            </>
                          ) : null}
                          {offer.rawOptionRef ? (
                            <>
                              {" "}
                              ·{" "}
                              <span className="font-mono">
                                {offer.rawOptionRef}
                              </span>
                            </>
                          ) : null}
                        </span>
                        {selectable && (
                          <Button
                            type="button"
                            size="xs"
                            onClick={() => handleSelectBackupVendor(offer)}
                            className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                          >
                            <ArrowLeftRight
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            <span>Select for Reassign/Swap</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </SheetContent>
        </Sheet>
      )}

      {/* Reassign / Swap Inventory Dialog (ADM-06) */}
      {canReassignOrSwap && (
        <Dialog open={reassignOpen} onOpenChange={setReassignOpen}>
          <DialogContent className="sm:max-w-lg">
            <InventoryReassignDialogBody
              key={reassignSession}
              applicationId={application.id}
              isApproved={isApproved}
              isSuperAdmin={isSuperAdmin}
              isTicketBooking={isTicketBooking}
              currentInventoryId={currentInventoryId}
              currentRoomType={application.selectedRoomType ?? null}
              hasActiveSupplierPnr={hasActiveSupplierPnr}
              initialPreferredArrivalDate={
                effectiveLandOnly?.preferredArrivalDate ??
                application.ksaArrivalDate ??
                null
              }
              initialOwnFlightDetails={
                effectiveLandOnly?.ownFlightDetails ?? null
              }
              candidates={inventoryCandidates}
              prefill={reassignPrefill}
              onClose={() => setReassignOpen(false)}
              onSuccess={() => {
                setReassignOpen(false)
                setReassignPrefill(null)
                router.refresh()
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
