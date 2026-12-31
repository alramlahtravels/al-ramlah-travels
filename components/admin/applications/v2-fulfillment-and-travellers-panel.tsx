"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Layers,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react"

import {
  createFulfillmentLineAction,
  updateApplicationTravellerOpsAction,
  updateFulfillmentLineAction,
} from "@/app/actions/fulfillment-payables"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { TabularPrice } from "@/components/layout/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import type {
  FulfillmentLineKind,
  SeatFulfillmentMode,
  SupplierPayableStatus,
  TravellerOperationalStatus,
  TravellerVisaStatus,
} from "@/db/schema/shared-enums"
import {
  evaluatePassport180DayRule,
  type RedactedFulfillmentLine,
} from "@/lib/domain/v2-admin-ops"
import { cn } from "@/lib/utils"

export interface DossierSupplierOption {
  readonly id: string
  readonly name: string
  readonly seatFulfillmentMode: SeatFulfillmentMode
}

export interface DossierTravellerRow {
  readonly id: string
  readonly slotIndex: number
  readonly category: "adult" | "child" | "infant"
  readonly categoryOrdinal: number
  readonly fullName: string | null
  readonly passportNumber: string | null
  readonly passportExpiryDate: string | null
  readonly expiryOverrideByStaff: boolean
  readonly expiryOverrideReason: string | null
  readonly travellerStatus: TravellerOperationalStatus
  readonly visaStatus: TravellerVisaStatus
  readonly eVisaNumber: string | null
  readonly eTicketNumber: string | null
  readonly roomGroupLabel: string | null
}

export interface V2FulfillmentAndTravellersPanelProps {
  applicationId: string
  anchorTravelDate: string | null
  initialNowMs: number
  isSuperAdmin: boolean
  fulfillmentLines: ReadonlyArray<RedactedFulfillmentLine>
  travellers: ReadonlyArray<DossierTravellerRow>
  suppliers: ReadonlyArray<DossierSupplierOption>
}

const LINE_KIND_OPTIONS: ReadonlyArray<{
  value: FulfillmentLineKind
  label: string
}> = [
  { value: "umrah_package", label: "Umrah Package" },
  { value: "flight_group", label: "Flight Group" },
  { value: "flight_gds", label: "Live GDS" },
  { value: "hotel_makkah", label: "Hotel Makkah" },
  { value: "hotel_madinah", label: "Hotel Madinah" },
  { value: "visa", label: "Visa" },
  { value: "transport", label: "Transport" },
  { value: "ziyarat", label: "Ziyarat" },
]

const LINE_KIND_LABEL_MAP = new Map<FulfillmentLineKind, string>(
  LINE_KIND_OPTIONS.map((item) => [item.value, item.label])
)

const PAYABLE_STATUS_BADGE: Record<
  SupplierPayableStatus,
  { label: string; className: string }
> = {
  unpaid: {
    label: "Unpaid",
    className:
      "border-status-warning-border bg-status-warning-bg text-status-warning",
  },
  partial_paid: {
    label: "Partial Paid",
    className: "border-status-info-border bg-status-info-bg text-status-info",
  },
  settled: {
    label: "Settled",
    className:
      "border-status-success-border bg-status-success-bg text-status-success",
  },
  refunded: {
    label: "Refunded",
    className: "border-border bg-secondary text-foreground",
  },
  cancelled: {
    label: "Cancelled",
    className:
      "border-status-danger-border bg-status-danger-bg text-status-danger",
  },
}

const VISA_STATUS_OPTIONS: ReadonlyArray<{
  value: TravellerVisaStatus
  label: string
}> = [
  { value: "not_required", label: "Not Required" },
  { value: "pending_docs", label: "Pending Docs" },
  { value: "submitted_mofa", label: "Submitted MOFA" },
  { value: "approved", label: "Approved / Issued" },
  { value: "rejected", label: "Rejected" },
]

const VISA_STATUS_BADGE: Record<
  TravellerVisaStatus,
  { label: string; className: string }
> = {
  not_required: {
    label: "Not Required",
    className: "border-border bg-secondary text-muted-foreground",
  },
  pending_docs: {
    label: "Pending Docs",
    className:
      "border-status-warning-border bg-status-warning-bg text-status-warning",
  },
  submitted_mofa: {
    label: "Submitted MOFA",
    className: "border-status-info-border bg-status-info-bg text-status-info",
  },
  approved: {
    label: "Approved / Issued",
    className:
      "border-status-success-border bg-status-success-bg text-status-success",
  },
  rejected: {
    label: "Rejected",
    className:
      "border-status-danger-border bg-status-danger-bg text-status-danger",
  },
}

const TRAVELLER_STATUS_OPTIONS: ReadonlyArray<{
  value: TravellerOperationalStatus
  label: string
}> = [
  { value: "active", label: "Active" },
  { value: "cancelled", label: "Cancelled" },
  { value: "replaced", label: "Replaced" },
  { value: "no_show", label: "No Show" },
]

function isoToDateTimeLocalInput(iso: string | null | undefined): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function dateTimeLocalToIso(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

function formatSlotLabel(row: DossierTravellerRow): string {
  const cap = row.category.charAt(0).toUpperCase() + row.category.slice(1)
  return `${cap} ${row.categoryOrdinal}`
}

function formatHoldCountdown(
  iso: string | null,
  nowMs: number
): { label: string; tone: "danger" | "warning" | "info" } | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return null
  const diffHours = (ms - nowMs) / 3_600_000
  if (diffHours <= 0) {
    const overdue = Math.abs(diffHours)
    return {
      label:
        overdue >= 24
          ? `Expired ${Math.floor(overdue / 24)}d ago`
          : overdue >= 1
            ? `Expired ${overdue.toFixed(1)}h ago`
            : `Expired ${Math.max(1, Math.round(overdue * 60))}m ago`,
      tone: "danger",
    }
  }
  if (diffHours < 24) {
    return {
      label:
        diffHours < 1
          ? `${Math.max(1, Math.round(diffHours * 60))}m left`
          : `${diffHours.toFixed(1)}h left`,
      tone: diffHours <= 6 ? "warning" : "info",
    }
  }
  const days = Math.floor(diffHours / 24)
  return { label: `${days}d left`, tone: "info" }
}

interface FulfillmentLineFormBodyProps {
  applicationId: string
  editingLine: RedactedFulfillmentLine | null
  suppliers: ReadonlyArray<DossierSupplierOption>
  onSaved: () => void
  onCancel: () => void
}

function FulfillmentLineFormBody({
  applicationId,
  editingLine,
  suppliers,
  onSaved,
  onCancel,
}: FulfillmentLineFormBodyProps) {
  const isEditing = editingLine !== null
  const [supplierId, setSupplierId] = React.useState(
    editingLine?.supplierId ?? ""
  )
  const [lineKind, setLineKind] = React.useState<FulfillmentLineKind>(
    editingLine?.lineKind ?? "umrah_package"
  )
  const [description, setDescription] = React.useState(
    editingLine?.description ?? ""
  )
  const [supplierBookingRef, setSupplierBookingRef] = React.useState(
    editingLine?.supplierBookingRef ?? ""
  )
  const [seatFulfillmentMode, setSeatFulfillmentMode] =
    React.useState<SeatFulfillmentMode>(
      editingLine?.seatFulfillmentMode ?? "held_allotment"
    )
  const [holdExpiresAt, setHoldExpiresAt] = React.useState(
    isoToDateTimeLocalInput(editingLine?.holdExpiresAtIso)
  )
  const [currency, setCurrency] = React.useState<"PKR" | "SAR">(
    editingLine?.currency ?? "PKR"
  )
  const [netPayableAmount, setNetPayableAmount] = React.useState(
    editingLine?.netPayableAmount !== undefined
      ? String(editingLine.netPayableAmount)
      : ""
  )
  const [roeAtBooking, setRoeAtBooking] = React.useState(
    editingLine?.roeAtBooking !== undefined
      ? String(editingLine.roeAtBooking)
      : "1"
  )
  const [quoteDriftPkr, setQuoteDriftPkr] = React.useState(
    editingLine?.quoteDriftPkr !== undefined
      ? String(editingLine.quoteDriftPkr)
      : "0"
  )
  const [cancelFeePkr, setCancelFeePkr] = React.useState(
    editingLine?.supplierCancellationFeePkr !== undefined
      ? String(editingLine.supplierCancellationFeePkr)
      : "0"
  )
  const [refundReceivedPkr, setRefundReceivedPkr] = React.useState(
    editingLine?.supplierRefundReceivedPkr !== undefined
      ? String(editingLine.supplierRefundReceivedPkr)
      : "0"
  )
  const [fxVariancePkr, setFxVariancePkr] = React.useState(
    editingLine?.fxVariancePkr !== undefined
      ? String(editingLine.fxVariancePkr)
      : "0"
  )
  const [isCancelled, setIsCancelled] = React.useState(
    editingLine?.payableStatus === "cancelled"
  )
  const [notes, setNotes] = React.useState(editingLine?.notes ?? "")
  const [prepaidAcknowledged, setPrepaidAcknowledged] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  const requiresPrepaidAck = seatFulfillmentMode === "prepaid_unheld"

  const handleSupplierChange = (nextId: string) => {
    setSupplierId(nextId)
    if (!isEditing) {
      const matched = suppliers.find((s) => s.id === nextId)
      if (matched) {
        setSeatFulfillmentMode(matched.seatFulfillmentMode)
        if (matched.seatFulfillmentMode === "prepaid_unheld") {
          setPrepaidAcknowledged(false)
        }
      }
    }
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    if (requiresPrepaidAck && !prepaidAcknowledged) {
      setErrorMessage(
        "Confirm on SAER WhatsApp acknowledgment is required for prepaid unheld lines."
      )
      return
    }

    const parsedNet = Number(netPayableAmount)
    if (!Number.isFinite(parsedNet) || parsedNet < 0) {
      setErrorMessage("Enter a valid non-negative net payable amount.")
      return
    }

    const parsedRoe = currency === "PKR" ? 1 : Number(roeAtBooking)
    if (!Number.isFinite(parsedRoe) || parsedRoe <= 0) {
      setErrorMessage("Enter a valid positive exchange rate (ROE).")
      return
    }

    setSubmitting(true)
    try {
      if (isEditing && editingLine) {
        const res = await updateFulfillmentLineAction({
          lineId: editingLine.id,
          expectedVersion: editingLine.version,
          description: description.trim(),
          supplierBookingRef: supplierBookingRef.trim() || null,
          seatFulfillmentMode,
          holdExpiresAt: dateTimeLocalToIso(holdExpiresAt),
          currency,
          netPayableAmount: parsedNet,
          roeAtBooking: parsedRoe,
          quoteDriftPkr: Number.parseInt(quoteDriftPkr || "0", 10) || 0,
          supplierCancellationFeePkr:
            Number.parseInt(cancelFeePkr || "0", 10) || 0,
          supplierRefundReceivedPkr:
            Number.parseInt(refundReceivedPkr || "0", 10) || 0,
          fxVariancePkr: Number.parseInt(fxVariancePkr || "0", 10) || 0,
          isCancelled,
          notes: notes.trim() || null,
        })
        if (!res.ok) {
          setErrorMessage(res.error)
          return
        }
        toast.add({ title: "Fulfillment line updated", type: "success" })
      } else {
        if (!supplierId) {
          setErrorMessage("Select a supplier before saving.")
          return
        }
        const res = await createFulfillmentLineAction({
          applicationId,
          supplierId,
          lineKind,
          description: description.trim(),
          supplierBookingRef: supplierBookingRef.trim() || null,
          seatFulfillmentMode,
          holdExpiresAt: dateTimeLocalToIso(holdExpiresAt),
          currency,
          netPayableAmount: parsedNet,
          roeAtBooking: parsedRoe,
          quoteDriftPkr: Number.parseInt(quoteDriftPkr || "0", 10) || 0,
          notes: notes.trim() || null,
        })
        if (!res.ok) {
          setErrorMessage(res.error)
          return
        }
        toast.add({ title: "Fulfillment line added", type: "success" })
      }
      onSaved()
    } catch {
      setErrorMessage("Unable to save fulfillment line right now.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {errorMessage && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {requiresPrepaidAck && (
        <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
          <ShieldAlert aria-hidden="true" />
          <AlertTitle className="text-xs font-semibold">
            SEATS/HOTEL NOT HELD: Confirm on SAER WhatsApp Before Paying
          </AlertTitle>
          <AlertDescription className="text-xs text-foreground">
            This fulfillment mode carries no live held allotment. Verify
            availability directly with the supplier before authorizing bank
            transfer.
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup className="gap-3.5">
        {!isEditing && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="bfl-supplier">Supplier</FieldLabel>
              <NativeSelect
                id="bfl-supplier"
                className="w-full"
                value={supplierId}
                onChange={(e) => handleSupplierChange(e.target.value)}
                required
              >
                <NativeSelectOption value="">
                  Select supplier
                </NativeSelectOption>
                {suppliers.map((sup) => (
                  <NativeSelectOption key={sup.id} value={sup.id}>
                    {sup.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>

            <Field>
              <FieldLabel htmlFor="bfl-line-kind">Line Kind</FieldLabel>
              <NativeSelect
                id="bfl-line-kind"
                className="w-full"
                value={lineKind}
                onChange={(e) =>
                  setLineKind(e.target.value as FulfillmentLineKind)
                }
              >
                {LINE_KIND_OPTIONS.map((opt) => (
                  <NativeSelectOption key={opt.value} value={opt.value}>
                    {opt.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          </div>
        )}

        <Field>
          <FieldLabel htmlFor="bfl-description">Description</FieldLabel>
          <Input
            id="bfl-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. SV-737 LHE-JED return seats, 4 pax"
            required
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="bfl-mode">Seat / Allotment Mode</FieldLabel>
            <NativeSelect
              id="bfl-mode"
              className="w-full"
              value={seatFulfillmentMode}
              onChange={(e) => {
                const next = e.target.value as SeatFulfillmentMode
                setSeatFulfillmentMode(next)
                if (next === "prepaid_unheld") setPrepaidAcknowledged(false)
              }}
            >
              <NativeSelectOption value="held_allotment">
                Held Allotment
              </NativeSelectOption>
              <NativeSelectOption value="prepaid_unheld">
                Prepaid Unheld (SAER P-33)
              </NativeSelectOption>
              <NativeSelectOption value="on_request">
                On Request
              </NativeSelectOption>
            </NativeSelect>
          </Field>

          <Field>
            <FieldLabel htmlFor="bfl-ref">Supplier Booking Ref / PNR</FieldLabel>
            <Input
              id="bfl-ref"
              value={supplierBookingRef}
              onChange={(e) => setSupplierBookingRef(e.target.value)}
              placeholder="e.g. ABC123"
              className="font-mono"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="bfl-currency">Currency</FieldLabel>
            <NativeSelect
              id="bfl-currency"
              className="w-full"
              value={currency}
              onChange={(e) => {
                const next = e.target.value as "PKR" | "SAR"
                setCurrency(next)
                if (next === "PKR") setRoeAtBooking("1")
              }}
            >
              <NativeSelectOption value="PKR">PKR</NativeSelectOption>
              <NativeSelectOption value="SAR">SAR</NativeSelectOption>
            </NativeSelect>
          </Field>

          <Field>
            <FieldLabel htmlFor="bfl-net">Net Payable ({currency})</FieldLabel>
            <Input
              id="bfl-net"
              type="number"
              step="0.01"
              min="0"
              value={netPayableAmount}
              onChange={(e) => setNetPayableAmount(e.target.value)}
              className="tabular-nums"
              required
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="bfl-roe">ROE at Booking</FieldLabel>
            <Input
              id="bfl-roe"
              type="number"
              step="0.0001"
              min="0.0001"
              disabled={currency === "PKR"}
              value={currency === "PKR" ? "1" : roeAtBooking}
              onChange={(e) => setRoeAtBooking(e.target.value)}
              className="tabular-nums"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="bfl-hold-expires">Hold Expires At</FieldLabel>
            <Input
              id="bfl-hold-expires"
              type="datetime-local"
              value={holdExpiresAt}
              onChange={(e) => setHoldExpiresAt(e.target.value)}
              className="tabular-nums"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="bfl-quote-drift">Quote Drift (PKR)</FieldLabel>
            <Input
              id="bfl-quote-drift"
              type="number"
              step="1"
              value={quoteDriftPkr}
              onChange={(e) => setQuoteDriftPkr(e.target.value)}
              className="tabular-nums"
            />
          </Field>
        </div>

        {isEditing && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="bfl-fx-variance">
                FX Variance (PKR)
              </FieldLabel>
              <Input
                id="bfl-fx-variance"
                type="number"
                step="1"
                value={fxVariancePkr}
                onChange={(e) => setFxVariancePkr(e.target.value)}
                className="tabular-nums"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="bfl-cancel-fee">
                Cancel Fee (PKR)
              </FieldLabel>
              <Input
                id="bfl-cancel-fee"
                type="number"
                step="1"
                min="0"
                value={cancelFeePkr}
                onChange={(e) => setCancelFeePkr(e.target.value)}
                className="tabular-nums"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="bfl-refund-rx">
                Refund Received (PKR)
              </FieldLabel>
              <Input
                id="bfl-refund-rx"
                type="number"
                step="1"
                min="0"
                value={refundReceivedPkr}
                onChange={(e) => setRefundReceivedPkr(e.target.value)}
                className="tabular-nums"
              />
            </Field>
          </div>
        )}

        <Field>
          <FieldLabel htmlFor="bfl-notes">Notes</FieldLabel>
          <Textarea
            id="bfl-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Supplier terms, confirmation reference, or cancellation policy"
          />
        </Field>

        {isEditing && (
          <Field orientation="horizontal">
            <Checkbox
              id="bfl-cancelled"
              checked={isCancelled}
              onCheckedChange={(checked) => setIsCancelled(Boolean(checked))}
            />
            <FieldLabel htmlFor="bfl-cancelled" className="font-normal">
              Mark fulfillment line as cancelled
            </FieldLabel>
          </Field>
        )}

        {requiresPrepaidAck && (
          <Field orientation="horizontal">
            <Checkbox
              id="bfl-prepaid-ack"
              checked={prepaidAcknowledged}
              onCheckedChange={(checked) =>
                setPrepaidAcknowledged(Boolean(checked))
              }
            />
            <FieldLabel
              htmlFor="bfl-prepaid-ack"
              className="text-xs font-medium text-status-warning"
            >
              I confirm live availability was verified on supplier WhatsApp
              before paying this unheld line (P-33).
            </FieldLabel>
          </Field>
        )}
      </FieldGroup>

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" onClick={onCancel} />
          }
        >
          Cancel
        </DialogClose>
        <Button
          type="submit"
          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          disabled={submitting || (requiresPrepaidAck && !prepaidAcknowledged)}
        >
          {submitting && <Spinner data-icon="inline-start" />}
          <span>{isEditing ? "Save Changes" : "Add Line"}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

interface TravellerOpsFormBodyProps {
  traveller: DossierTravellerRow
  anchorTravelDate: string | null
  nowMs: number
  onSaved: () => void
  onCancel: () => void
}

function TravellerOpsFormBody({
  traveller,
  anchorTravelDate,
  nowMs,
  onSaved,
  onCancel,
}: TravellerOpsFormBodyProps) {
  const [fullName, setFullName] = React.useState(traveller.fullName ?? "")
  const [passportNumber, setPassportNumber] = React.useState(
    traveller.passportNumber ?? ""
  )
  const [passportExpiryDate, setPassportExpiryDate] = React.useState(
    traveller.passportExpiryDate ?? ""
  )
  const [travellerStatus, setTravellerStatus] =
    React.useState<TravellerOperationalStatus>(traveller.travellerStatus)
  const [visaStatus, setVisaStatus] = React.useState<TravellerVisaStatus>(
    traveller.visaStatus
  )
  const [eVisaNumber, setEVisaNumber] = React.useState(
    traveller.eVisaNumber ?? ""
  )
  const [eTicketNumber, setETicketNumber] = React.useState(
    traveller.eTicketNumber ?? ""
  )
  const [roomGroupLabel, setRoomGroupLabel] = React.useState(
    traveller.roomGroupLabel ?? ""
  )
  const [expiryOverrideByStaff, setExpiryOverrideByStaff] = React.useState(
    traveller.expiryOverrideByStaff
  )
  const [expiryOverrideReason, setExpiryOverrideReason] = React.useState(
    traveller.expiryOverrideReason ?? ""
  )
  const [serverRequiresOverride, setServerRequiresOverride] =
    React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)

  const livePassportCheck = React.useMemo(
    () =>
      evaluatePassport180DayRule(
        passportExpiryDate || null,
        anchorTravelDate,
        nowMs
      ),
    [passportExpiryDate, anchorTravelDate, nowMs]
  )

  const showOverrideControls =
    livePassportCheck.requiresOverride || serverRequiresOverride

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)

    if (showOverrideControls && expiryOverrideByStaff) {
      if (expiryOverrideReason.trim().length === 0) {
        setErrorMessage(
          "Provide an explicit override reason for the 180-day passport rule."
        )
        return
      }
    }

    setSubmitting(true)
    try {
      const res = await updateApplicationTravellerOpsAction({
        travellerId: traveller.id,
        fullName: fullName.trim() || null,
        passportNumber: passportNumber.trim() || null,
        passportExpiryDate: passportExpiryDate.trim() || null,
        expiryOverrideByStaff: showOverrideControls
          ? expiryOverrideByStaff
          : false,
        expiryOverrideReason:
          showOverrideControls && expiryOverrideByStaff
            ? expiryOverrideReason.trim()
            : null,
        travellerStatus,
        visaStatus,
        eVisaNumber: eVisaNumber.trim() || null,
        eTicketNumber: eTicketNumber.trim() || null,
        roomGroupLabel: roomGroupLabel.trim() || null,
      })

      if (!res.ok) {
        if (res.requiresPassportOverride) {
          setServerRequiresOverride(true)
        }
        setErrorMessage(res.error)
        return
      }

      toast.add({
        title: `${formatSlotLabel(traveller)} operational details saved`,
        type: "success",
      })
      onSaved()
    } catch {
      setErrorMessage("Unable to update traveller operational details.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {errorMessage && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {showOverrideControls && (
        <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle className="text-xs font-semibold">
            Saudi / MOFA 180-Day Passport Validity Warning
          </AlertTitle>
          <AlertDescription className="text-xs text-foreground">
            {livePassportCheck.warningMessage ??
              "Passport expiry does not meet the 180-day requirement against the travel date."}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup className="gap-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="trav-name">Full Name</FieldLabel>
            <Input
              id="trav-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="As on passport"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="trav-passport">Passport Number</FieldLabel>
            <Input
              id="trav-passport"
              value={passportNumber}
              onChange={(e) => setPassportNumber(e.target.value)}
              placeholder="e.g. AB1234567"
              className="font-mono"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="trav-expiry">Passport Expiry Date</FieldLabel>
            <Input
              id="trav-expiry"
              type="date"
              value={passportExpiryDate}
              onChange={(e) => setPassportExpiryDate(e.target.value)}
              className="tabular-nums"
            />
            <FieldDescription className="text-xs">
              Travel anchor: {livePassportCheck.anchorDateIso}
            </FieldDescription>
          </Field>

          <Field>
            <FieldLabel htmlFor="trav-status">Traveller Status</FieldLabel>
            <NativeSelect
              id="trav-status"
              className="w-full"
              value={travellerStatus}
              onChange={(e) =>
                setTravellerStatus(e.target.value as TravellerOperationalStatus)
              }
            >
              {TRAVELLER_STATUS_OPTIONS.map((opt) => (
                <NativeSelectOption key={opt.value} value={opt.value}>
                  {opt.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="trav-visa-status">Visa Status</FieldLabel>
            <NativeSelect
              id="trav-visa-status"
              className="w-full"
              value={visaStatus}
              onChange={(e) =>
                setVisaStatus(e.target.value as TravellerVisaStatus)
              }
            >
              {VISA_STATUS_OPTIONS.map((opt) => (
                <NativeSelectOption key={opt.value} value={opt.value}>
                  {opt.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>

          <Field>
            <FieldLabel htmlFor="trav-room-group">Room Group Label</FieldLabel>
            <Input
              id="trav-room-group"
              value={roomGroupLabel}
              onChange={(e) => setRoomGroupLabel(e.target.value)}
              placeholder="e.g. Room 1 Quad"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="trav-evisa">e-Visa Number</FieldLabel>
            <Input
              id="trav-evisa"
              value={eVisaNumber}
              onChange={(e) => setEVisaNumber(e.target.value)}
              className="font-mono"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="trav-eticket">e-Ticket Number</FieldLabel>
            <Input
              id="trav-eticket"
              value={eTicketNumber}
              onChange={(e) => setETicketNumber(e.target.value)}
              className="font-mono"
            />
          </Field>
        </div>

        {showOverrideControls && (
          <div className="flex flex-col gap-3 rounded-lg border border-status-warning-border bg-status-warning-bg/50 p-3">
            <Field orientation="horizontal">
              <Checkbox
                id="trav-override-chk"
                checked={expiryOverrideByStaff}
                onCheckedChange={(checked) =>
                  setExpiryOverrideByStaff(Boolean(checked))
                }
              />
              <FieldLabel
                htmlFor="trav-override-chk"
                className="text-xs font-medium text-foreground"
              >
                Override 180-day passport validity check for this traveller
              </FieldLabel>
            </Field>

            {expiryOverrideByStaff && (
              <Field>
                <FieldLabel htmlFor="trav-override-reason">
                  Override Reason (required)
                </FieldLabel>
                <Textarea
                  id="trav-override-reason"
                  value={expiryOverrideReason}
                  onChange={(e) => setExpiryOverrideReason(e.target.value)}
                  rows={2}
                  placeholder="Document why this passport expiry is being overridden"
                  required
                />
                {expiryOverrideReason.trim().length === 0 && (
                  <FieldError>
                    Override reason is required before saving.
                  </FieldError>
                )}
              </Field>
            )}
          </div>
        )}
      </FieldGroup>

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" onClick={onCancel} />
          }
        >
          Cancel
        </DialogClose>
        <Button type="submit" disabled={submitting}>
          {submitting && <Spinner data-icon="inline-start" />}
          <span>Save Traveller Ops</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function V2FulfillmentAndTravellersPanel({
  applicationId,
  anchorTravelDate,
  initialNowMs,
  isSuperAdmin,
  fulfillmentLines,
  travellers,
  suppliers,
}: V2FulfillmentAndTravellersPanelProps) {
  const router = useRouter()
  const { showWholesale: contextShowWholesale } = useClientSafeMode()
  const showWholesale = isSuperAdmin && contextShowWholesale

  const [nowMs, setNowMs] = React.useState(initialNowMs)
  const [lineDialogOpen, setLineDialogOpen] = React.useState(false)
  const [editingLine, setEditingLine] =
    React.useState<RedactedFulfillmentLine | null>(null)
  const [lineFormSession, setLineFormSession] = React.useState(0)

  const [travellerDialogOpen, setTravellerDialogOpen] = React.useState(false)
  const [editingTraveller, setEditingTraveller] =
    React.useState<DossierTravellerRow | null>(null)
  const [travellerFormSession, setTravellerFormSession] = React.useState(0)

  React.useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now())
    }, 60_000)
    return () => window.clearInterval(id)
  }, [])

  const hasPrepaidUnheldLine = fulfillmentLines.some(
    (line) => line.seatFulfillmentMode === "prepaid_unheld"
  )

  const openCreateLine = () => {
    setEditingLine(null)
    setLineFormSession((n) => n + 1)
    setLineDialogOpen(true)
  }

  const openEditLine = (line: RedactedFulfillmentLine) => {
    setEditingLine(line)
    setLineFormSession((n) => n + 1)
    setLineDialogOpen(true)
  }

  const openEditTraveller = (traveller: DossierTravellerRow) => {
    setEditingTraveller(traveller)
    setTravellerFormSession((n) => n + 1)
    setTravellerDialogOpen(true)
  }

  const handleDialogSaved = (type: "line" | "traveller") => {
    if (type === "line") {
      setLineDialogOpen(false)
      setEditingLine(null)
    } else {
      setTravellerDialogOpen(false)
      setEditingTraveller(null)
    }
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Section A: Multi-Vendor Booking Fulfillment Lines */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border/80 pb-3">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="font-heading text-base font-bold text-foreground">
              Multi-Vendor Booking Fulfillment Lines
            </CardTitle>
          </div>
          <CardDescription className="text-xs text-muted-foreground">
            Track component-level supplier holds, payable status, and unheld
            allotment safeguards.
          </CardDescription>
          {showWholesale && (
            <CardAction>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="whitespace-nowrap"
                  render={<Link href="/admin/desk/payables" />}
                  nativeButton={false}
                >
                  <Wallet data-icon="inline-start" aria-hidden="true" />
                  <span>Supplier Payables</span>
                  <ArrowRight data-icon="inline-end" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="whitespace-nowrap"
                  onClick={openCreateLine}
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  <span>Add Fulfillment Line</span>
                </Button>
              </div>
            </CardAction>
          )}
        </CardHeader>

        <CardContent className="flex flex-col gap-3 pt-4">
          {hasPrepaidUnheldLine && (
            <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
              <ShieldAlert aria-hidden="true" />
              <AlertTitle className="text-xs font-semibold">
                SEATS/HOTEL NOT HELD: Confirm on SAER WhatsApp Before Paying
              </AlertTitle>
              <AlertDescription className="text-xs text-foreground">
                One or more fulfillment lines below use prepaid-unheld inventory.
                Confirm live seat and room availability on WhatsApp before
                releasing bank transfers.
              </AlertDescription>
            </Alert>
          )}

          {fulfillmentLines.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-secondary/30 px-4 py-5 text-center text-xs text-muted-foreground">
              No fulfillment lines logged for this dossier yet.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border">
              {fulfillmentLines.map((line) => {
                const statusMeta = PAYABLE_STATUS_BADGE[line.payableStatus]
                const countdown = formatHoldCountdown(
                  line.holdExpiresAtIso,
                  nowMs
                )
                return (
                  <div
                    key={line.id}
                    className="flex flex-col gap-2.5 bg-card p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className="border-border bg-secondary text-foreground"
                        >
                          {LINE_KIND_LABEL_MAP.get(line.lineKind) ??
                            line.lineKind}
                        </Badge>
                        <span className="font-semibold text-foreground">
                          {line.description}
                        </span>
                        <Badge variant="outline" className={statusMeta.className}>
                          {statusMeta.label}
                        </Badge>
                        {line.refundPending && (
                          <Badge
                            variant="outline"
                            className="border-status-warning-border bg-status-warning-bg text-status-warning"
                          >
                            Refund Pending
                          </Badge>
                        )}
                        {line.seatFulfillmentMode === "prepaid_unheld" && (
                          <Badge
                            variant="outline"
                            className="border-status-warning-border bg-status-warning-bg text-status-warning"
                          >
                            <ShieldAlert aria-hidden="true" />
                            <span>Prepaid Unheld</span>
                          </Badge>
                        )}
                        {countdown && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "tabular-nums",
                              countdown.tone === "danger"
                                ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                                : countdown.tone === "warning"
                                  ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                                  : "border-status-info-border bg-status-info-bg text-status-info"
                            )}
                          >
                            <Clock aria-hidden="true" />
                            <span>{countdown.label}</span>
                          </Badge>
                        )}
                      </div>

                      {showWholesale && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="whitespace-nowrap"
                          onClick={() => openEditLine(line)}
                        >
                          <Pencil data-icon="inline-start" aria-hidden="true" />
                          <span>Edit Line</span>
                        </Button>
                      )}
                    </div>

                    {showWholesale && (
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border/70 pt-2 sm:grid-cols-3 lg:grid-cols-6">
                        <div>
                          <div className="text-[11px] text-muted-foreground">
                            Supplier
                          </div>
                          <div className="truncate font-medium text-foreground">
                            {line.supplierName ?? "None"}
                          </div>
                          {line.supplierBookingRef && (
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {line.supplierBookingRef}
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">
                            Currency / ROE
                          </div>
                          <div className="font-medium text-foreground tabular-nums">
                            {line.currency ?? "PKR"}
                            {line.currency === "SAR"
                              ? ` (${line.roeAtBooking ?? 1})`
                              : ""}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">
                            Net Payable
                          </div>
                          <TabularPrice
                            amount={line.netPayablePkr ?? 0}
                            className="font-semibold text-foreground"
                          />
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">
                            Paid / Balance
                          </div>
                          <div className="flex flex-col tabular-nums">
                            <TabularPrice
                              amount={line.paidToSupplierPkr ?? 0}
                              className="text-status-success"
                            />
                            <TabularPrice
                              amount={line.balanceDuePkr ?? 0}
                              className="font-semibold text-foreground"
                            />
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">
                            Quote Drift
                          </div>
                          <TabularPrice
                            amount={line.quoteDriftPkr ?? 0}
                            className={
                              (line.quoteDriftPkr ?? 0) > 0
                                ? "font-semibold text-status-danger"
                                : "text-foreground"
                            }
                          />
                        </div>
                        <div>
                          <div className="text-[11px] text-muted-foreground">
                            FX Variance
                          </div>
                          <TabularPrice
                            amount={line.fxVariancePkr ?? 0}
                            className={
                              (line.fxVariancePkr ?? 0) > 0
                                ? "font-semibold text-status-danger"
                                : "text-foreground"
                            }
                          />
                        </div>
                      </div>
                    )}

                    {line.notes && (
                      <p className="text-xs text-muted-foreground">
                        {line.notes}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Section B: Per-Traveller e-Visa, e-Ticket & 180d Passport Check */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border/80 pb-3">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-primary" aria-hidden="true" />
            <CardTitle className="font-heading text-base font-bold text-foreground">
              Per-Traveller e-Visa, e-Ticket &amp; 180d Passport Check
            </CardTitle>
          </div>
          <CardDescription className="text-xs text-muted-foreground">
            Passport validity evaluated against{" "}
            <span className="tabular-nums">
              {anchorTravelDate ?? "today (UTC)"}
            </span>
            .
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-4">
          {travellers.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border bg-secondary/30 px-4 py-5 text-center text-xs text-muted-foreground">
              No traveller slots created for this application yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Slot</TableHead>
                  <TableHead>Traveller</TableHead>
                  <TableHead>Passport</TableHead>
                  <TableHead>180d Rule</TableHead>
                  <TableHead>Visa Status</TableHead>
                  <TableHead>e-Visa / e-Ticket</TableHead>
                  <TableHead>Room</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {travellers.map((row) => {
                  const check = evaluatePassport180DayRule(
                    row.passportExpiryDate,
                    anchorTravelDate,
                    nowMs
                  )
                  const visaMeta = VISA_STATUS_BADGE[row.visaStatus]

                  return (
                    <TableRow key={row.id}>
                      <TableCell className="text-xs font-medium text-foreground">
                        {formatSlotLabel(row)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span
                            dir="auto"
                            className="text-xs font-semibold text-foreground"
                          >
                            {row.fullName || "Unnamed slot"}
                          </span>
                          {row.travellerStatus !== "active" && (
                            <span className="text-[11px] capitalize text-status-danger">
                              {row.travellerStatus.replace("_", " ")}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col text-xs">
                          <span className="font-mono text-foreground">
                            {row.passportNumber || "Not set"}
                          </span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {row.passportExpiryDate || "No expiry"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          {check.status === "valid" && (
                            <Badge
                              variant="outline"
                              className="border-status-success-border bg-status-success-bg text-status-success tabular-nums"
                            >
                              <ShieldCheck aria-hidden="true" />
                              <span>Valid ({check.daysRemaining}d)</span>
                            </Badge>
                          )}
                          {check.status === "under_180_days" && (
                            <Badge
                              variant="outline"
                              className="border-status-warning-border bg-status-warning-bg text-status-warning tabular-nums"
                            >
                              <AlertTriangle aria-hidden="true" />
                              <span>&lt;180d ({check.daysRemaining}d)</span>
                            </Badge>
                          )}
                          {check.status === "expired" && (
                            <Badge
                              variant="outline"
                              className="border-status-danger-border bg-status-danger-bg text-status-danger"
                            >
                              Expired
                            </Badge>
                          )}
                          {check.status === "missing" && (
                            <Badge
                              variant="outline"
                              className="border-border bg-secondary text-muted-foreground"
                            >
                              Missing
                            </Badge>
                          )}
                          {row.expiryOverrideByStaff && (
                            <Badge
                              variant="outline"
                              className="border-border bg-secondary text-foreground"
                            >
                              Override
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={visaMeta.className}>
                          {visaMeta.label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col text-xs">
                          <span className="font-mono text-foreground">
                            {row.eVisaNumber || "Not set"}
                          </span>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {row.eTicketNumber || "Not set"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {row.roomGroupLabel || "Unassigned"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          className="whitespace-nowrap"
                          onClick={() => openEditTraveller(row)}
                        >
                          <Pencil data-icon="inline-start" aria-hidden="true" />
                          <span>Edit Ops</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Unkeyed Fulfillment Line Dialog with Keyed Inner Form Body (`Spec 0028`) */}
      <Dialog open={lineDialogOpen} onOpenChange={setLineDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingLine
                ? "Edit Fulfillment Line"
                : "Add Fulfillment Line"}
            </DialogTitle>
            <DialogDescription>
              {editingLine
                ? "Update supplier payable amounts, hold timer, or cancellation state."
                : "Attach a supplier fulfillment line for cost tracking and hold monitoring."}
            </DialogDescription>
          </DialogHeader>

          {showWholesale && (
            <FulfillmentLineFormBody
              key={`${editingLine?.id ?? "new"}-${lineFormSession}`}
              applicationId={applicationId}
              editingLine={editingLine}
              suppliers={suppliers}
              onSaved={() => handleDialogSaved("line")}
              onCancel={() => setLineDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Unkeyed Traveller Ops Dialog with Keyed Inner Form Body (`Spec 0028`) */}
      <Dialog
        open={travellerDialogOpen}
        onOpenChange={setTravellerDialogOpen}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingTraveller
                ? `Edit Ops (${formatSlotLabel(editingTraveller)})`
                : "Edit Traveller Ops"}
            </DialogTitle>
            <DialogDescription>
              Manage e-Visa, e-Ticket, room assignment, and 180-day passport
              validity override.
            </DialogDescription>
          </DialogHeader>

          {editingTraveller && (
            <TravellerOpsFormBody
              key={`${editingTraveller.id}-${travellerFormSession}`}
              traveller={editingTraveller}
              anchorTravelDate={anchorTravelDate}
              nowMs={nowMs}
              onSaved={() => handleDialogSaved("traveller")}
              onCancel={() => setTravellerDialogOpen(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
