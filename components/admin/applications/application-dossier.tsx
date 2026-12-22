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
  CheckCircle2,
  Compass,
  History,
  Layers,
  Mail,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plane,
  Save,
  ShieldCheck,
  Star,
  User,
  Users,
} from "lucide-react"

import type { AdminApplicationDocumentPortalData } from "@/app/actions/pilgrim-documents"
import {
  reassignUnapprovedApplicationInventoryAction,
  swapApprovedApplicationInventoryAction,
  updateApplicationSupplierPnrAction,
} from "@/app/actions/quotes"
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
import type { InquirySnapshot } from "@/db/schema/jsonb-parsers"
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
}

export interface InventoryReassignCandidate {
  id: string
  kind: "departure" | "ticket"
  label: string
  code: string
  packageId?: string | null
  packageTitle?: string | null
  sector?: string | null
  airlineName?: string | null
  departureDate: string
  returnDate?: string | null
  availableSeats: number
  departureCityLabel?: string | null
  priceSummary?: string | null
  supplierId?: string | null
  supplierName?: string | null
  options?: InventoryCandidateOption[]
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
      durationDays?: number
      makkahNights?: number
      madinahNights?: number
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
      outboundFlightNumber?: string | null
      returnFlightNumber?: string | null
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
      returnFlightNumber: string | null
      returnDate: string | null
      returnTime: string | null
      baggageAllowance: string | null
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
  candidates: InventoryReassignCandidate[]
  prefill: ReassignPrefill | null
  onClose: () => void
  onSuccess: () => void
}

function InventoryReassignDialogBody({
  applicationId,
  isApproved,
  isSuperAdmin,
  isTicketBooking,
  currentInventoryId,
  candidates,
  prefill,
  onClose,
  onSuccess,
}: InventoryReassignDialogBodyProps) {
  const defaultTargetId = React.useMemo(() => {
    if (prefill?.targetId) return prefill.targetId
    const firstAlternative = candidates.find((c) => c.id !== currentInventoryId)
    return firstAlternative?.id ?? ""
  }, [candidates, currentInventoryId, prefill?.targetId])

  const [targetId, setTargetId] = React.useState(defaultTargetId)
  const [targetOptionCode, setTargetOptionCode] = React.useState(
    prefill?.targetOptionCode ?? ""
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
  const hasPrefilledMissingOption =
    Boolean(prefill?.targetId) &&
    !candidates.some((c) => c.id === prefill?.targetId)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!targetId) {
      setErrorMsg(
        isTicketBooking
          ? "Select a target group ticket allocation."
          : "Select a target departure batch."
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
      const payload = {
        applicationId,
        ...(isTicketBooking
          ? { targetTicketId: targetId }
          : { targetDepartureId: targetId }),
        ...(targetOptionCode.trim()
          ? { targetOptionCode: targetOptionCode.trim() }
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

      toast.add({
        title: isApproved ? "Approved inventory swapped" : "Inventory reassigned",
        description: isApproved
          ? "Seat holds and snapshot history updated atomically."
          : "Booking linked to the selected active inventory.",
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
            ? "Atomically releases held seats on the current batch and locks seats on the target batch with an immutable swap audit record."
            : "Moves this unapproved inquiry to an active future departure batch or group ticket allocation."}
        </DialogDescription>
      </DialogHeader>

      {prefill?.sourceLabel && (
        <div className="rounded-lg border border-gold-border bg-accent/50 px-3 py-2 text-xs text-foreground">
          Pre-selected backup vendor:{" "}
          <strong className="font-semibold">{prefill.sourceLabel}</strong>
        </div>
      )}

      <Field className="gap-1.5">
        <FieldLabel
          htmlFor="reassign-target-inventory"
          className="text-xs font-semibold text-foreground"
        >
          {isTicketBooking
            ? "Target Group Ticket *"
            : "Target Departure Batch *"}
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
              : "Select an active departure..."}
          </NativeSelectOption>
          {hasPrefilledMissingOption && prefill && (
            <NativeSelectOption value={prefill.targetId}>
              {prefill.sourceLabel || prefill.targetId} (Selected Backup)
            </NativeSelectOption>
          )}
          {candidates.map((cand) => (
            <NativeSelectOption
              key={cand.id}
              value={cand.id}
              disabled={cand.id === currentInventoryId}
            >
              {cand.label}
              {cand.id === currentInventoryId ? " (Current)" : ""}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {selectedCandidate && (
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            {selectedCandidate.code} · {selectedCandidate.availableSeats} seats left
            {selectedCandidate.departureDate
              ? ` · ${selectedCandidate.departureDate}`
              : ""}
            {selectedCandidate.priceSummary
              ? ` · ${selectedCandidate.priceSummary}`
              : ""}
            {isSuperAdmin && selectedCandidate.supplierName
              ? ` · ${selectedCandidate.supplierName}`
              : ""}
          </p>
        )}
      </Field>

      {!isTicketBooking && (
        <Field className="gap-1.5">
          <FieldLabel
            htmlFor="reassign-target-option-code"
            className="text-xs font-semibold text-foreground"
          >
            Hotel Option Code (Optional)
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
  const currentInventoryId = isTicketBooking
    ? (application.groupTicket?.id ?? null)
    : (application.groupDeparture?.id ?? null)

  // Super Admin Supplier PNR inline editor state
  const [supplierPnrInput, setSupplierPnrInput] = React.useState(
    isSuperAdmin ? (application.supplierPnr ?? "") : ""
  )
  const [savingPnr, setSavingPnr] = React.useState(false)
  const [pnrFeedback, setPnrFeedback] = React.useState<{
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
                className="border-primary/40 bg-primary/10 font-mono text-xs font-bold text-primary"
              >
                Hotel Tier: {application.selectedHotelOptionCode}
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
                  className="border-gold-border/60 bg-accent/50 font-mono text-xs font-medium text-gold-text"
                >
                  Campaign: {application.utmCampaign}
                </Badge>
              )}
              {application.landingPage && (
                <Badge
                  variant="outline"
                  className="border-border bg-secondary/70 font-mono text-xs font-normal text-foreground"
                >
                  Entry: {application.landingPage}
                </Badge>
              )}
              {application.utmTerm && (
                <Badge
                  variant="outline"
                  className="border-border bg-secondary/70 font-mono text-xs font-normal text-muted-foreground"
                >
                  Term: {application.utmTerm}
                </Badge>
              )}
              {application.httpReferrer && (
                <Badge
                  variant="outline"
                  className="max-w-xs truncate border-border bg-secondary/70 font-mono text-xs font-normal text-muted-foreground"
                  title={application.httpReferrer}
                >
                  Referrer: {application.httpReferrer}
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

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field className="flex-1 gap-1.5">
                  <FieldLabel
                    htmlFor="dossier-supplier-pnr"
                    className="text-xs font-semibold text-foreground"
                  >
                    Supplier PNR / Booking Confirmation Ref
                  </FieldLabel>
                  <Input
                    id="dossier-supplier-pnr"
                    type="text"
                    value={supplierPnrInput}
                    onChange={(e) => setSupplierPnrInput(e.target.value)}
                    placeholder="e.g. XYZ789 or supplier confirmation #"
                    className="bg-background font-mono text-xs"
                  />
                </Field>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingPnr}
                  onClick={handleSaveSupplierPnr}
                  className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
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
                        <div className="flex items-center gap-3 font-mono text-xs text-muted-foreground tabular-nums">
                          {leg.distanceLabel && <span>{leg.distanceLabel}</span>}
                          <span className="font-semibold text-foreground">
                            {leg.nights} Nights
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-primary">Makkah Hotel</span>
                        {staffInquirySnapshot.hotels.makkahNights !== null && (
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {staffInquirySnapshot.hotels.makkahNights} Nights
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {staffInquirySnapshot.hotels.makkahHotelName || "—"}
                        </span>
                        {staffInquirySnapshot.hotels.makkahOrSimilar && (
                          <Badge
                            variant="outline"
                            className="border-gold-border bg-accent text-xs text-gold-text"
                          >
                            or similar
                          </Badge>
                        )}
                      </div>
                      {staffInquirySnapshot.hotels.makkahDistance && (
                        <span className="mt-0.5 block font-mono text-muted-foreground tabular-nums">
                          {staffInquirySnapshot.hotels.makkahDistance}
                        </span>
                      )}
                    </div>
                    <div className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-primary">Madinah Hotel</span>
                        {staffInquirySnapshot.hotels.madinahNights !== null && (
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {staffInquirySnapshot.hotels.madinahNights} Nights
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {staffInquirySnapshot.hotels.madinahHotelName || "—"}
                        </span>
                        {staffInquirySnapshot.hotels.madinahOrSimilar && (
                          <Badge
                            variant="outline"
                            className="border-gold-border bg-accent text-xs text-gold-text"
                          >
                            or similar
                          </Badge>
                        )}
                      </div>
                      {staffInquirySnapshot.hotels.madinahDistance && (
                        <span className="mt-0.5 block font-mono text-muted-foreground tabular-nums">
                          {staffInquirySnapshot.hotels.madinahDistance}
                        </span>
                      )}
                    </div>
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

            {/* Booked Flight & Baggage */}
            {staffInquirySnapshot.flight && (
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Plane className="size-4 text-status-info" aria-hidden="true" />
                    <span>Booked Flight &amp; Baggage</span>
                  </span>
                  {staffInquirySnapshot.flight.batchCode && (
                    <span className="font-mono font-semibold text-primary">
                      Batch: {staffInquirySnapshot.flight.batchCode}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <span className="block text-muted-foreground">Airline / Route</span>
                    <span className="font-semibold text-foreground">
                      {staffInquirySnapshot.flight.airlineName ||
                        staffInquirySnapshot.flight.airlineIata ||
                        "—"}
                    </span>
                    {(staffInquirySnapshot.flight.gatewayCode ||
                      staffInquirySnapshot.flight.arrivalAirportCode) && (
                      <span className="block font-mono text-muted-foreground">
                        {staffInquirySnapshot.flight.gatewayCode || "—"} →{" "}
                        {staffInquirySnapshot.flight.arrivalAirportCode || "—"}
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
                    <span className="block text-muted-foreground">Baggage &amp; Meal</span>
                    <span className="font-semibold text-foreground">
                      {staffInquirySnapshot.flight.baggageAllowance || "—"}
                    </span>
                    <span className="block text-muted-foreground">
                      {staffInquirySnapshot.flight.mealIncluded === true
                        ? "In-flight meal included"
                        : staffInquirySnapshot.flight.mealIncluded === false
                          ? "No in-flight meal"
                          : "Meal TBD"}
                    </span>
                  </div>
                </div>
              </div>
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

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                  <span className="block text-muted-foreground">Adults</span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {staffInquirySnapshot.pricing.pax.adults}
                  </span>
                </div>
                <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                  <span className="block text-muted-foreground">Child w/ Bed</span>
                  <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                    {staffInquirySnapshot.pricing.pax.childrenWithBed}
                  </span>
                </div>
                <div className="rounded-lg border border-border px-2.5 py-2 text-center">
                  <span className="block text-muted-foreground">Child w/o Bed</span>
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

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-border px-2.5 py-2">
                  <span className="block text-muted-foreground">Unit Retail</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.unitRetailPkr)}
                  </span>
                </div>
                <div className="rounded-lg border border-border px-2.5 py-2">
                  <span className="block text-muted-foreground">CWB Retail</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.cwbRetailPkr)}
                  </span>
                </div>
                <div className="rounded-lg border border-border px-2.5 py-2">
                  <span className="block text-muted-foreground">Infant Retail</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.infantRetailPkr)}
                  </span>
                </div>
                <div className="rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-2">
                  <span className="block text-muted-foreground">Total Retail</span>
                  <span className="font-mono font-bold text-primary tabular-nums">
                    {formatPkrAmount(staffInquirySnapshot.pricing.totalRetailPkr)}
                  </span>
                </div>
              </div>

              {isSuperAdmin &&
                safeSuperSnapshot &&
                (safeSuperSnapshot.pricing.totalNetPkr !== null ||
                  safeSuperSnapshot.pricing.unitNetPkr !== null) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-gold-border bg-accent/40 px-3 py-2 font-mono text-xs text-foreground tabular-nums">
                    <span className="font-sans font-semibold text-gold-text">
                      Super Admin Snapshot Net:
                    </span>
                    <span>
                      Unit {formatPkrAmount(safeSuperSnapshot.pricing.unitNetPkr)}
                    </span>
                    <span>
                      Total {formatPkrAmount(safeSuperSnapshot.pricing.totalNetPkr)}
                    </span>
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
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-muted-foreground tabular-nums">
                          {(ev.previousOptionCode || ev.nextOptionCode) && (
                            <span>
                              Option: {ev.previousOptionCode ?? "—"} →{" "}
                              {ev.nextOptionCode ?? "—"}
                            </span>
                          )}
                          {(ev.previousNetPkr != null ||
                            ev.nextNetPkr != null) && (
                            <span>
                              Net: {formatPkrAmount(ev.previousNetPkr)} →{" "}
                              {formatPkrAmount(ev.nextNetPkr)}
                            </span>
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

          {application.citySequence && (
            <div className="flex items-center justify-between rounded-lg bg-primary/5 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-muted-foreground">
                Sacred Route Sequence:
              </span>
              <span className="font-bold text-primary">
                {formatCitySequence(application.citySequence)}
                {application.entryAirport
                  ? ` (In: ${application.entryAirport}`
                  : ""}
                {application.exitAirport
                  ? ` · Out: ${application.exitAirport})`
                  : application.entryAirport
                    ? ")"
                    : ""}
              </span>
            </div>
          )}

          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Users className="size-4 text-primary" aria-hidden="true" />
                <span>Passenger Manifest Breakdown:</span>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs font-semibold tabular-nums">
                <span>{application.totalPassportCount} Total Passports</span>
                <span aria-hidden="true">•</span>
                <span className="font-bold text-primary">
                  {application.bedAndSeatCount} Beds / Seats
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center text-xs">
              <div className="rounded-md bg-secondary p-2.5">
                <span className="block text-muted-foreground">
                  Adults (12+ yrs)
                </span>
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {application.adults}
                </span>
              </div>
              <div className="rounded-md bg-secondary p-2.5">
                <span className="block text-muted-foreground">
                  Children (2-11 yrs)
                </span>
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {application.children}
                </span>
              </div>
              <div className="rounded-md bg-secondary p-2.5">
                <span className="block text-muted-foreground">
                  Infants (&lt;2 yrs)
                </span>
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {application.infants}
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              * Note: Adults &amp; Children count toward hotel beds and vehicle
              seats. Infants require individual visa and air ticket but occupy 0
              hotel beds and 0 vehicle seats.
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

      {/* 3. Flights Configuration (if requested) */}
      {application.includeFlights && (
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
                  {application.entryAirport || "Jeddah (JED)"}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">
                  Route &amp; Cabin
                </span>
                <span className="font-semibold text-foreground capitalize">
                  {application.flightRouteType || "Direct"} ·{" "}
                  {application.cabinClass || "Economy"}
                </span>
              </div>
              <div>
                <span className="block text-muted-foreground">
                  Preferred Carrier
                </span>
                <span className="font-semibold text-foreground">
                  {application.preferredAirline?.name || "Best Available"}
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
              <Badge
                variant="outline"
                className="border-primary/30 bg-primary/10 font-mono text-xs font-bold text-primary"
              >
                Ticket: {application.groupTicket.ticketCode} (
                {application.groupTicket.status.replace(/_/g, " ")})
              </Badge>
            </div>
            <CardDescription className="text-xs text-muted-foreground">
              Direct group airline seat allotment (
              {application.groupTicket.category.replace(/_/g, " ")}).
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
              {application.groupTicket.baggageAllowance && (
                <div className="rounded-lg border border-border p-3">
                  <span className="block text-xs text-muted-foreground">
                    Baggage Allowance
                  </span>
                  <span className="font-semibold text-foreground">
                    {application.groupTicket.baggageAllowance}
                  </span>
                </div>
              )}
            </div>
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
              {application.groupDeparture && (
                <div className="rounded-lg bg-primary/5 p-3 text-xs">
                  <div className="mb-2 flex items-center justify-between border-b border-primary/10 pb-2">
                    <span className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Users className="size-3.5 text-primary" aria-hidden="true" />
                      <span>Departure Flight Seat Allotment</span>
                    </span>
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {application.groupDeparture.bookedSeats} /{" "}
                      {application.groupDeparture.totalSeats} Seats Confirmed
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Pilgrim Request:{" "}
                      <strong className="font-mono text-foreground tabular-nums">
                        {application.bedAndSeatCount} Beds / Seats
                      </strong>{" "}
                      ({application.totalPassportCount} Passports)
                    </span>
                    <span>
                      Batch Inventory:{" "}
                      <strong className="font-mono text-status-success tabular-nums">
                        {Math.max(
                          0,
                          application.groupDeparture.totalSeats -
                            application.groupDeparture.bookedSeats
                        )}{" "}
                        Available
                      </strong>
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Plane className="size-3.5 text-status-info" aria-hidden="true" />
                  <span>Group Charter &amp; Flight Routing</span>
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
                        "Direct Carrier"}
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
                {application.groupDeparture?.flightScheduleSummary && (
                  <p className="mt-1 border-t border-border/60 pt-1.5 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Flight Schedule:
                    </span>{" "}
                    {application.groupDeparture.flightScheduleSummary}
                  </p>
                )}
              </div>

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
                    <div className="rounded-lg bg-secondary p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-primary">
                          Makkah Hotel
                        </span>
                        <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                          {application.groupPackage.makkahNights ?? 0} Nights
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-foreground">
                        {application.groupPackage.makkahHotel?.name || "—"}
                      </p>
                      {application.groupPackage.makkahHotel?.distanceLabel && (
                        <span className="block text-xs text-muted-foreground">
                          {application.groupPackage.makkahHotel.distanceLabel}
                        </span>
                      )}
                    </div>
                    <div className="rounded-lg bg-secondary p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-primary">
                          Madinah Hotel
                        </span>
                        <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                          {application.groupPackage.madinahNights ?? 0} Nights
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-foreground">
                        {application.groupPackage.madinahHotel?.name || "—"}
                      </p>
                      {application.groupPackage.madinahHotel?.distanceLabel && (
                        <span className="block text-xs text-muted-foreground">
                          {application.groupPackage.madinahHotel.distanceLabel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Live DB Package Rates — zero hardcoded fallbacks (ADM-04) */}
              {application.groupPackage && (
                <div className="rounded-lg border border-border p-3 text-xs">
                  <span className="mb-2 block font-semibold text-foreground">
                    Live Catalog Package Rates (PKR per Pilgrim):
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-center font-mono text-xs sm:grid-cols-5">
                    <div className="rounded bg-secondary p-2">
                      <span className="block font-sans text-xs text-muted-foreground">
                        Sharing
                      </span>
                      <span className="font-bold text-primary tabular-nums">
                        {formatPkrAmount(resolvedSharingPrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block font-sans text-xs text-muted-foreground">
                        Quint
                      </span>
                      <span className="font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedQuintPrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block font-sans text-xs text-muted-foreground">
                        Quad
                      </span>
                      <span className="font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedQuadPrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block font-sans text-xs text-muted-foreground">
                        Triple
                      </span>
                      <span className="font-bold text-foreground tabular-nums">
                        {formatPkrAmount(resolvedTriplePrice)}
                      </span>
                    </div>
                    <div className="rounded bg-secondary p-2">
                      <span className="block font-sans text-xs text-muted-foreground">
                        Double
                      </span>
                      <span className="font-bold text-foreground tabular-nums">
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
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {stay.checkInDate} to {stay.checkOutDate}
                      </span>
                    </div>
                    <div>
                      <span className="block text-muted-foreground">Nights</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {stay.nights} Nights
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
                        className="border-border bg-secondary font-mono text-xs tabular-nums"
                      >
                        Pickup: {segment.pickupTime}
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

                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                        <div>
                          <span className="block font-sans text-xs text-muted-foreground">
                            Unit Net
                          </span>
                          <span className="font-semibold text-foreground">
                            {formatPkrAmount(offer.unitNetPkr)}
                          </span>
                        </div>
                        <div>
                          <span className="block font-sans text-xs text-muted-foreground">
                            Total Net
                          </span>
                          <span className="font-bold text-primary">
                            {formatPkrAmount(offer.totalNetPkr)}
                          </span>
                        </div>
                        <div>
                          <span className="block font-sans text-xs text-muted-foreground">
                            Unit Retail
                          </span>
                          <span className="font-semibold text-foreground">
                            {formatPkrAmount(offer.unitRetailPkr)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                        <span className="font-mono text-xs text-muted-foreground tabular-nums">
                          {offer.seatsRemaining} seats left
                          {offer.departureDate ? ` · ${offer.departureDate}` : ""}
                          {offer.rawOptionRef ? ` · ${offer.rawOptionRef}` : ""}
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
