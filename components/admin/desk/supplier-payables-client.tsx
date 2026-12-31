"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  Plus,
  Split,
  Wallet,
} from "lucide-react"

import {
  allocateSupplierPaymentAction,
  recordSupplierPaymentAction,
  voidSupplierPaymentAction,
  type SupplierPaymentSummary,
} from "@/app/actions/fulfillment-payables"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import type {
  FulfillmentLineKind,
  PaymentMethod,
  SeatFulfillmentMode,
  SupplierPayableStatus,
  SupplierPaymentEntryType,
} from "@/db/schema/shared-enums"
import { cn } from "@/lib/utils"

export interface PayableSupplierOption {
  readonly id: string
  readonly name: string
  readonly adapter: string
  readonly seatFulfillmentMode: SeatFulfillmentMode
}

export interface PayableFulfillmentLineRow {
  readonly id: string
  readonly applicationId: string
  readonly applicationRef: string
  readonly customerName: string
  readonly supplierId: string
  readonly supplierName: string
  readonly lineKind: FulfillmentLineKind
  readonly description: string
  readonly supplierBookingRef: string | null
  readonly seatFulfillmentMode: SeatFulfillmentMode
  readonly currency: "PKR" | "SAR"
  readonly netPayablePkr: number
  readonly paidToSupplierPkr: number
  readonly balanceDuePkr: number
  readonly payableStatus: SupplierPayableStatus
  readonly refundPending: boolean
  readonly refundDuePkr: number
  readonly createdAtIso: string
}

export interface SupplierPaymentAllocationItem {
  readonly id: string
  readonly fulfillmentLineId: string
  readonly allocatedPkr: number
}

export interface SupplierPaymentRow {
  readonly id: string
  readonly supplierId: string
  readonly supplierName: string
  readonly entryType: SupplierPaymentEntryType
  readonly amountPkr: number
  readonly unallocatedPkr: number
  readonly paymentMethod: PaymentMethod
  readonly bankReference: string | null
  readonly notes: string | null
  readonly duplicateBankRefOverride: boolean
  readonly voidedAtIso: string | null
  readonly voidReason: string | null
  readonly createdAtIso: string
  readonly allocations: readonly SupplierPaymentAllocationItem[]
}

export interface SupplierPayablesClientProps {
  readonly suppliers: readonly PayableSupplierOption[]
  readonly initialLines: readonly PayableFulfillmentLineRow[]
  readonly initialPayments: readonly SupplierPaymentRow[]
}

const ENTRY_TYPE_LABELS: Readonly<Record<SupplierPaymentEntryType, string>> = {
  payment: "Payment",
  refund: "Refund Received",
  credit_note: "Credit Note",
}

const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  bank_transfer: "Bank Transfer",
  cash_lahore_hq: "Cash (Lahore HQ)",
  cheque_pay_order: "Cheque / Pay Order",
  online_gateway: "Online Gateway",
  other: "Other",
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function isOpenPayableLine(line: PayableFulfillmentLineRow): boolean {
  return (
    (line.payableStatus === "unpaid" ||
      line.payableStatus === "partial_paid") &&
    line.balanceDuePkr > 0
  )
}

function RecordPaymentFormBody({
  suppliers,
  lines,
  initialSupplierId,
  onRecorded,
}: {
  readonly suppliers: readonly PayableSupplierOption[]
  readonly lines: readonly PayableFulfillmentLineRow[]
  readonly initialSupplierId: string
  readonly onRecorded: (
    summary: SupplierPaymentSummary,
    supplierName: string,
    allocations: ReadonlyArray<{ fulfillmentLineId: string; allocatedPkr: number }>,
    paymentMethod: PaymentMethod,
    notes: string | null
  ) => void
}) {
  const [supplierId, setSupplierId] = React.useState(
    initialSupplierId || suppliers[0]?.id || ""
  )
  const [entryType, setEntryType] =
    React.useState<SupplierPaymentEntryType>("payment")
  const [amountInput, setAmountInput] = React.useState("")
  const [paymentMethod, setPaymentMethod] =
    React.useState<PaymentMethod>("bank_transfer")
  const [bankReference, setBankReference] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [allocationInputs, setAllocationInputs] = React.useState<
    Readonly<Record<string, string>>
  >({})
  const [duplicateWarning, setDuplicateWarning] = React.useState(false)
  const [overrideDuplicate, setOverrideDuplicate] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const supplierOpenLines = React.useMemo(
    () =>
      lines.filter(
        (line) => line.supplierId === supplierId && isOpenPayableLine(line)
      ),
    [lines, supplierId]
  )

  const parsedAmount = Number.parseInt(amountInput.replace(/,/g, ""), 10)
  const safeAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0

  const parsedAllocations = React.useMemo(() => {
    const list: Array<{ fulfillmentLineId: string; allocatedPkr: number }> = []
    for (const line of supplierOpenLines) {
      const raw = allocationInputs[line.id]?.trim() ?? ""
      if (!raw) continue
      const num = Number.parseInt(raw.replace(/,/g, ""), 10)
      if (Number.isFinite(num) && num > 0) {
        list.push({ fulfillmentLineId: line.id, allocatedPkr: num })
      }
    }
    return list
  }, [allocationInputs, supplierOpenLines])

  const totalAllocated = parsedAllocations.reduce(
    (sum, item) => sum + item.allocatedPkr,
    0
  )
  const remainingCredit = safeAmount - totalAllocated
  const exceedsAmount = totalAllocated > safeAmount

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!supplierId) {
      setError("Select a supplier before recording payment.")
      return
    }
    if (safeAmount <= 0) {
      setError("Enter a positive whole PKR transfer amount.")
      return
    }
    if (exceedsAmount) {
      setError(
        "Total line allocations cannot exceed the lump-sum transfer amount."
      )
      return
    }
    if (duplicateWarning && !overrideDuplicate) {
      setError(
        "Confirm the Override Duplicate TRN checkbox before resubmitting this bank reference."
      )
      return
    }

    setIsSubmitting(true)
    try {
      const res = await recordSupplierPaymentAction({
        supplierId,
        entryType,
        amountPkr: safeAmount,
        paymentMethod,
        bankReference: bankReference.trim() ? bankReference.trim() : null,
        notes: notes.trim() ? notes.trim() : null,
        allocations: parsedAllocations,
        duplicateBankRefOverride: duplicateWarning && overrideDuplicate,
      })

      if (!res.ok) {
        if (res.duplicateBankReference) {
          setDuplicateWarning(true)
        }
        setError(res.error)
        return
      }

      const supplierName =
        suppliers.find((s) => s.id === supplierId)?.name ?? "Supplier"
      onRecorded(
        res.data,
        supplierName,
        parsedAllocations,
        paymentMethod,
        notes.trim() ? notes.trim() : null
      )
    } catch {
      setError("Unable to record supplier payment right now.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>
            {duplicateWarning ? "Duplicate Bank TRN Detected" : "Save failed"}
          </AlertTitle>
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="sp-supplier">Supplier</FieldLabel>
            <Select
              value={supplierId}
              onValueChange={(value) => {
                setSupplierId(value ?? "")
                setAllocationInputs({})
              }}
            >
              <SelectTrigger id="sp-supplier" className="w-full">
                <SelectValue placeholder="Choose supplier…" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="sp-entry-type">Entry Type</FieldLabel>
            <Select
              value={entryType}
              onValueChange={(value) => {
                if (
                  value === "payment" ||
                  value === "refund" ||
                  value === "credit_note"
                ) {
                  setEntryType(value)
                }
              }}
            >
              <SelectTrigger id="sp-entry-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="payment">Payment</SelectItem>
                  <SelectItem value="credit_note">Credit Note</SelectItem>
                  <SelectItem value="refund">Refund Received</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="sp-amount">Transfer Amount (PKR)</FieldLabel>
            <Input
              id="sp-amount"
              type="number"
              min={1}
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="e.g. 500000"
              className="font-mono tabular-nums"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="sp-method">Payment Method</FieldLabel>
            <Select
              value={paymentMethod}
              onValueChange={(value) => {
                if (
                  value === "bank_transfer" ||
                  value === "cash_lahore_hq" ||
                  value === "cheque_pay_order" ||
                  value === "online_gateway" ||
                  value === "other"
                ) {
                  setPaymentMethod(value)
                }
              }}
            >
              <SelectTrigger id="sp-method" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="cheque_pay_order">
                    Cheque / Pay Order
                  </SelectItem>
                  <SelectItem value="cash_lahore_hq">
                    Cash (Lahore HQ)
                  </SelectItem>
                  <SelectItem value="online_gateway">Online Gateway</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="sp-bank-ref">Bank TRN Reference</FieldLabel>
            <Input
              id="sp-bank-ref"
              value={bankReference}
              onChange={(e) => {
                setBankReference(e.target.value)
                setDuplicateWarning(false)
                setOverrideDuplicate(false)
              }}
              placeholder="e.g. MZN-20261230-8841"
              className="font-mono uppercase tabular-nums"
            />
          </Field>
        </div>

        {/* Multi-Line Allocation Split Editor */}
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-secondary/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">
                Allocate Across Open Booking Lines
              </p>
              <p className="text-xs text-muted-foreground">
                Any unallocated remainder stays as supplier wallet credit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span>
                Allocated:{" "}
                <span className="font-mono font-semibold tabular-nums text-foreground">
                  {formatPkr(totalAllocated)}
                </span>
              </span>
              <span>
                Wallet Credit:{" "}
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    exceedsAmount ? "text-status-danger" : "text-gold-text"
                  )}
                >
                  {exceedsAmount
                    ? `-${formatPkr(Math.abs(remainingCredit))}`
                    : formatPkr(Math.max(0, remainingCredit))}
                </span>
              </span>
            </div>
          </div>

          {supplierOpenLines.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              No open unpaid or partial fulfillment lines for this supplier.
              Full transfer will be stored as unallocated wallet credit.
            </p>
          ) : (
            <div className="max-h-52 overflow-y-auto rounded-md border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-3 text-xs font-medium text-muted-foreground">
                      Booking / Line
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Balance Due
                    </TableHead>
                    <TableHead className="px-3 text-right text-xs font-medium text-muted-foreground">
                      Allocate PKR
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {supplierOpenLines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="px-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-xs font-medium tabular-nums text-foreground">
                            {line.applicationRef}
                          </span>
                          <span className="max-w-60 truncate text-xs text-muted-foreground">
                            {line.description}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                        {formatPkr(line.balanceDuePkr)}
                      </TableCell>
                      <TableCell className="px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <Input
                            type="number"
                            min={0}
                            aria-label={`Allocate PKR for ${line.applicationRef}`}
                            value={allocationInputs[line.id] ?? ""}
                            onChange={(e) =>
                              setAllocationInputs((prev) => ({
                                ...prev,
                                [line.id]: e.target.value,
                              }))
                            }
                            className="h-8 w-32 text-right font-mono text-xs tabular-nums"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setAllocationInputs((prev) => ({
                                ...prev,
                                [line.id]: String(line.balanceDuePkr),
                              }))
                            }
                            className="h-8 whitespace-nowrap px-2 text-xs"
                          >
                            Fill
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {duplicateWarning && (
          <div className="flex items-start gap-2.5 rounded-lg border border-status-warning-border bg-status-warning-bg p-3 text-xs text-status-warning">
            <Checkbox
              id="sp-override-dup-trn"
              checked={overrideDuplicate}
              onCheckedChange={(checked) =>
                setOverrideDuplicate(checked === true)
              }
            />
            <Label
              htmlFor="sp-override-dup-trn"
              className="cursor-pointer font-medium leading-relaxed text-status-warning"
            >
              Override Duplicate TRN: I confirm bank reference{" "}
              <span className="font-mono font-semibold">{bankReference}</span>{" "}
              is intentionally reused for this split payment entry.
            </Label>
          </div>
        )}

        <Field>
          <FieldLabel htmlFor="sp-notes">Notes (optional)</FieldLabel>
          <Textarea
            id="sp-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Remittance details, bank account used, or adjustment context…"
          />
        </Field>
      </FieldGroup>

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" disabled={isSubmitting} />
          }
        >
          Cancel
        </DialogClose>
        <Button type="submit" disabled={isSubmitting || exceedsAmount}>
          {isSubmitting && <Spinner data-icon="inline-start" />}
          Record Payment
        </Button>
      </DialogFooter>
    </form>
  )
}

function AllocateCreditFormBody({
  payment,
  lines,
  onAllocated,
}: {
  readonly payment: SupplierPaymentRow
  readonly lines: readonly PayableFulfillmentLineRow[]
  readonly onAllocated: (
    summary: SupplierPaymentSummary,
    allocations: ReadonlyArray<{ fulfillmentLineId: string; allocatedPkr: number }>
  ) => void
}) {
  const [allocationInputs, setAllocationInputs] = React.useState<
    Readonly<Record<string, string>>
  >({})
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const openLines = React.useMemo(
    () =>
      lines.filter(
        (line) =>
          line.supplierId === payment.supplierId && isOpenPayableLine(line)
      ),
    [lines, payment.supplierId]
  )

  const parsedAllocations = React.useMemo(() => {
    const list: Array<{ fulfillmentLineId: string; allocatedPkr: number }> = []
    for (const line of openLines) {
      const raw = allocationInputs[line.id]?.trim() ?? ""
      if (!raw) continue
      const num = Number.parseInt(raw.replace(/,/g, ""), 10)
      if (Number.isFinite(num) && num > 0) {
        list.push({ fulfillmentLineId: line.id, allocatedPkr: num })
      }
    }
    return list
  }, [allocationInputs, openLines])

  const totalAllocated = parsedAllocations.reduce(
    (sum, item) => sum + item.allocatedPkr,
    0
  )
  const exceedsCredit = totalAllocated > payment.unallocatedPkr

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (parsedAllocations.length === 0) {
      setError("Enter at least one positive PKR allocation.")
      return
    }
    if (exceedsCredit) {
      setError("Allocated amount exceeds available unallocated wallet credit.")
      return
    }
    setIsSubmitting(true)
    try {
      const res = await allocateSupplierPaymentAction({
        supplierPaymentId: payment.id,
        allocations: parsedAllocations,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onAllocated(res.data, parsedAllocations)
    } catch {
      setError("Unable to allocate supplier wallet credit right now.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-xs">
        <span>
          Available Credit:{" "}
          <span className="font-mono font-semibold tabular-nums text-gold-text">
            {formatPkr(payment.unallocatedPkr)}
          </span>
        </span>
        <span>
          Selected:{" "}
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              exceedsCredit ? "text-status-danger" : "text-foreground"
            )}
          >
            {formatPkr(totalAllocated)}
          </span>
        </span>
      </div>

      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      {openLines.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No open unpaid or partial fulfillment lines exist for{" "}
          {payment.supplierName}.
        </p>
      ) : (
        <div className="max-h-60 overflow-y-auto rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-3 text-xs font-medium text-muted-foreground">
                  Booking / Line
                </TableHead>
                <TableHead className="text-right text-xs font-medium text-muted-foreground">
                  Due
                </TableHead>
                <TableHead className="px-3 text-right text-xs font-medium text-muted-foreground">
                  Allocate PKR
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {openLines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="px-3">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-mono text-xs font-medium tabular-nums text-foreground">
                        {line.applicationRef}
                      </span>
                      <span className="max-w-52 truncate text-xs text-muted-foreground">
                        {line.description}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                    {formatPkr(line.balanceDuePkr)}
                  </TableCell>
                  <TableCell className="px-3 text-right">
                    <Input
                      type="number"
                      min={0}
                      value={allocationInputs[line.id] ?? ""}
                      onChange={(e) =>
                        setAllocationInputs((prev) => ({
                          ...prev,
                          [line.id]: e.target.value,
                        }))
                      }
                      className="ml-auto h-8 w-32 text-right font-mono text-xs tabular-nums"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" disabled={isSubmitting} />
          }
        >
          Cancel
        </DialogClose>
        <Button
          type="submit"
          disabled={
            isSubmitting ||
            exceedsCredit ||
            parsedAllocations.length === 0 ||
            openLines.length === 0
          }
        >
          {isSubmitting && <Spinner data-icon="inline-start" />}
          Apply Wallet Credit
        </Button>
      </DialogFooter>
    </form>
  )
}

function VoidPaymentFormBody({
  payment,
  onVoided,
}: {
  readonly payment: SupplierPaymentRow
  readonly onVoided: (paymentId: string, reason: string) => void
}) {
  const [voidReason, setVoidReason] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (voidReason.trim().length < 5) {
      setError("Void reason must be at least 5 characters.")
      return
    }
    setIsSubmitting(true)
    try {
      const res = await voidSupplierPaymentAction({
        supplierPaymentId: payment.id,
        voidReason: voidReason.trim(),
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onVoided(payment.id, voidReason.trim())
    } catch {
      setError("Unable to void supplier payment right now.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Alert className="border-status-danger-border bg-status-danger-bg text-status-danger">
        <AlertTriangle aria-hidden="true" />
        <AlertTitle>Irreversible Reversal</AlertTitle>
        <AlertDescription className="text-status-danger">
          Voiding {formatPkr(payment.amountPkr)} for {payment.supplierName} will
          reverse all {payment.allocations.length} line allocations and
          recalculate booking payable statuses atomically.
        </AlertDescription>
      </Alert>

      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="void-reason">
            Void Reason (minimum 5 characters)
          </FieldLabel>
          <Textarea
            id="void-reason"
            required
            rows={3}
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            placeholder="Explain why this bank transfer or credit note is being voided…"
          />
          <FieldDescription>
            Recorded permanently in the immutable audit log.
          </FieldDescription>
        </Field>
      </FieldGroup>

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" disabled={isSubmitting} />
          }
        >
          Cancel
        </DialogClose>
        <Button
          type="submit"
          variant="destructive"
          disabled={isSubmitting || voidReason.trim().length < 5}
        >
          {isSubmitting ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Ban data-icon="inline-start" aria-hidden="true" />
          )}
          Void Payment
        </Button>
      </DialogFooter>
    </form>
  )
}

export function SupplierPayablesClient({
  suppliers,
  initialLines,
  initialPayments,
}: SupplierPayablesClientProps) {
  const router = useRouter()
  const { showWholesale, setClientSafeMode } = useClientSafeMode()

  const [lines, setLines] =
    React.useState<readonly PayableFulfillmentLineRow[]>(initialLines)
  const [payments, setPayments] =
    React.useState<readonly SupplierPaymentRow[]>(initialPayments)
  const [banner, setBanner] = React.useState<string | null>(null)

  // Dialog states (unkeyed wrappers + keyed inner forms)
  const [recordOpen, setRecordOpen] = React.useState(false)
  const [recordSupplierId, setRecordSupplierId] = React.useState(
    suppliers[0]?.id ?? ""
  )
  const [recordSession, setRecordSession] = React.useState(0)

  const [allocateTarget, setAllocateTarget] =
    React.useState<SupplierPaymentRow | null>(null)
  const [allocateOpen, setAllocateOpen] = React.useState(false)
  const [allocateSession, setAllocateSession] = React.useState(0)

  const [voidTarget, setVoidTarget] =
    React.useState<SupplierPaymentRow | null>(null)
  const [voidOpen, setVoidOpen] = React.useState(false)
  const [voidSession, setVoidSession] = React.useState(0)

  const supplierSummaries = React.useMemo(() => {
    return suppliers.map((supplier) => {
      const sLines = lines.filter((l) => l.supplierId === supplier.id)
      const sPayments = payments.filter(
        (p) => p.supplierId === supplier.id && !p.voidedAtIso
      )
      const totalNetPayablePkr = sLines.reduce(
        (sum, l) => sum + l.netPayablePkr,
        0
      )
      const totalPaidPkr = sLines.reduce(
        (sum, l) => sum + l.paidToSupplierPkr,
        0
      )
      const outstandingDuePkr = sLines.reduce(
        (sum, l) => sum + l.balanceDuePkr,
        0
      )
      const unallocatedCreditPkr = sPayments.reduce(
        (sum, p) => sum + p.unallocatedPkr,
        0
      )
      const openLineCount = sLines.filter(isOpenPayableLine).length
      return {
        supplier,
        totalNetPayablePkr,
        totalPaidPkr,
        outstandingDuePkr,
        unallocatedCreditPkr,
        openLineCount,
      }
    })
  }, [lines, payments, suppliers])

  const totalOutstandingPkr = supplierSummaries.reduce(
    (sum, s) => sum + s.outstandingDuePkr,
    0
  )
  const totalWalletCreditPkr = supplierSummaries.reduce(
    (sum, s) => sum + s.unallocatedCreditPkr,
    0
  )
  const totalOpenLineCount = lines.filter(isOpenPayableLine).length
  const activeTransferCount = payments.filter((p) => !p.voidedAtIso).length

  const applyAllocationsToLines = (
    allocations: ReadonlyArray<{ fulfillmentLineId: string; allocatedPkr: number }>
  ) => {
    const deltaByLine = new Map<string, number>()
    for (const a of allocations) {
      deltaByLine.set(
        a.fulfillmentLineId,
        (deltaByLine.get(a.fulfillmentLineId) ?? 0) + a.allocatedPkr
      )
    }
    setLines((prev) =>
      prev.map((line) => {
        const delta = deltaByLine.get(line.id)
        if (!delta) return line
        const nextPaid = line.paidToSupplierPkr + delta
        const nextBalance = Math.max(0, line.netPayablePkr - nextPaid)
        const nextStatus: SupplierPayableStatus =
          line.payableStatus === "cancelled" ||
          line.payableStatus === "refunded"
            ? line.payableStatus
            : nextBalance === 0
              ? "settled"
              : "partial_paid"
        return {
          ...line,
          paidToSupplierPkr: nextPaid,
          balanceDuePkr: nextBalance,
          payableStatus: nextStatus,
        }
      })
    )
  }

  // `UX-RT-01` Privacy Curtain when `super_admin` enables global Client-Safe Mode
  if (!showWholesale) {
    return (
      <Card className="border border-gold-border bg-card shadow-none">
        <CardContent className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full border border-gold-border bg-accent text-gold-text">
            <EyeOff className="size-5" aria-hidden="true" />
          </div>
          <div className="flex max-w-md flex-col gap-1.5">
            <h1 className="font-heading text-xl font-bold text-foreground">
              Client-Safe Mode Is Active
            </h1>
            <p className="text-sm text-muted-foreground">
              Supplier payables, wholesale balances, and bank references are
              hidden while screen-sharing with a client.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setClientSafeMode(false)}
            className="whitespace-nowrap"
          >
            <Eye data-icon="inline-start" aria-hidden="true" />
            Reveal Payables Desk
          </Button>
        </CardContent>
      </Card>
    )
  }

  const openRecordPaymentDialog = (supplierId?: string) => {
    setRecordSupplierId(supplierId ?? suppliers[0]?.id ?? "")
    setRecordSession((prev) => prev + 1)
    setRecordOpen(true)
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Supplier Payables Ledger
          </h1>
          <p className="text-sm text-muted-foreground">
            Super Admin lump-sum transfers, wallet credit allocations, duplicate
            TRN protection, and atomic void reversals.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => openRecordPaymentDialog()}
          disabled={suppliers.length === 0}
          className="whitespace-nowrap"
        >
          <Plus data-icon="inline-start" aria-hidden="true" />
          Record Lump-Sum Payment
        </Button>
      </div>

      {banner && (
        <Alert className="border-status-success-border bg-status-success-bg text-status-success">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription className="flex items-center justify-between gap-3 text-status-success">
            <span>{banner}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setBanner(null)}
              className="whitespace-nowrap text-status-success"
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Outstanding Supplier Payables
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold tabular-nums text-foreground">
              {formatPkr(totalOutstandingPkr)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Unallocated Wallet Credit
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold tabular-nums text-gold-text">
              {formatPkr(totalWalletCreditPkr)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Unpaid / Partial Lines
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold tabular-nums text-foreground">
              {totalOpenLineCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Active Lump-Sum Transfers
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold tabular-nums text-foreground">
              {activeTransferCount}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Supplier Running Balance Summary */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="font-heading text-sm font-semibold text-foreground">
            Supplier Running Balances
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Aggregated fulfillment line obligations and remaining wallet
            credits per vendor.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {supplierSummaries.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No active suppliers configured.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                      Supplier
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Total Net Payable
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Paid
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Outstanding Due
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Wallet Credit
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Open Lines
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                      Action
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {supplierSummaries.map((row) => (
                    <TableRow key={row.supplier.id}>
                      <TableCell className="px-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-sm font-medium text-foreground">
                            {row.supplier.name}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {row.supplier.adapter}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                        {formatPkr(row.totalNetPayablePkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {formatPkr(row.totalPaidPkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                        {formatPkr(row.outstandingDuePkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-gold-text">
                        {formatPkr(row.unallocatedCreditPkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {row.openLineCount}
                      </TableCell>
                      <TableCell className="px-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            openRecordPaymentDialog(row.supplier.id)
                          }
                          className="whitespace-nowrap"
                        >
                          <Wallet
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Record Payment
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Supplier Payments */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="font-heading text-sm font-semibold text-foreground">
            Recent Supplier Transfers ({payments.length})
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Allocate lingering wallet credits or void reversed transfers with a
            mandatory audit reason.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {payments.length === 0 ? (
            <div className="py-12">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Wallet aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No supplier payments recorded yet</EmptyTitle>
                  <EmptyDescription>
                    Record a lump-sum bank transfer to settle open fulfillment
                    lines or park supplier wallet credit.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                      Date
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Supplier
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Bank TRN
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Type
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Amount
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Wallet Credit
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Lines
                    </TableHead>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Status
                    </TableHead>
                    <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((payment) => {
                    const isVoided = payment.voidedAtIso !== null
                    return (
                      <TableRow key={payment.id}>
                        <TableCell className="px-4 font-mono text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                          {payment.createdAtIso.slice(0, 10)}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-foreground">
                          {payment.supplierName}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="font-mono text-xs whitespace-nowrap tabular-nums text-foreground">
                              {payment.bankReference ?? "-"}
                            </span>
                            {payment.duplicateBankRefOverride && (
                              <Badge
                                variant="outline"
                                className="border-status-warning-border bg-status-warning-bg text-xs text-status-warning"
                              >
                                Override
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {ENTRY_TYPE_LABELS[payment.entryType]} ·{" "}
                          {PAYMENT_METHOD_LABELS[payment.paymentMethod]}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                          {formatPkr(payment.amountPkr)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-gold-text">
                          {formatPkr(payment.unallocatedPkr)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                          {payment.allocations.length}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              isVoided
                                ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                                : "border-status-success-border bg-status-success-bg text-status-success"
                            }
                          >
                            {isVoided ? "Voided" : "Active"}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-4 text-right">
                          {!isVoided ? (
                            <div className="flex items-center justify-end gap-1.5">
                              {payment.unallocatedPkr > 0 && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setAllocateTarget(payment)
                                    setAllocateSession((prev) => prev + 1)
                                    setAllocateOpen(true)
                                  }}
                                  className="whitespace-nowrap"
                                >
                                  <Split
                                    data-icon="inline-start"
                                    aria-hidden="true"
                                  />
                                  Allocate Credit
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setVoidTarget(payment)
                                  setVoidSession((prev) => prev + 1)
                                  setVoidOpen(true)
                                }}
                                className="whitespace-nowrap text-muted-foreground hover:text-destructive"
                              >
                                <Ban
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                                Void Payment
                              </Button>
                            </div>
                          ) : (
                            <span
                              className="text-xs text-muted-foreground"
                              title={payment.voidReason ?? undefined}
                            >
                              {payment.voidReason ?? "Voided"}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Unkeyed Record Lump-Sum Payment Dialog */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-base font-semibold text-foreground">
              Record Lump-Sum Supplier Payment
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Split one bank transfer across open booking lines or retain
              excess funds as supplier wallet credit.
            </DialogDescription>
          </DialogHeader>

          <RecordPaymentFormBody
            key={`rec-pay-${recordSupplierId}-${recordSession}`}
            suppliers={suppliers}
            lines={lines}
            initialSupplierId={recordSupplierId}
            onRecorded={(
              summary,
              supplierName,
              allocations,
              paymentMethod,
              notes
            ) => {
              const newRow: SupplierPaymentRow = {
                id: summary.id,
                supplierId: summary.supplierId,
                supplierName,
                entryType: summary.entryType,
                amountPkr: summary.amountPkr,
                unallocatedPkr: summary.unallocatedPkr,
                paymentMethod,
                bankReference: summary.bankReference,
                notes,
                duplicateBankRefOverride: summary.duplicateBankRefOverride,
                voidedAtIso: null,
                voidReason: null,
                createdAtIso: summary.createdAtIso,
                allocations: allocations.map((a, idx) => ({
                  id: `temp-${summary.id}-${idx}`,
                  fulfillmentLineId: a.fulfillmentLineId,
                  allocatedPkr: a.allocatedPkr,
                })),
              }
              setPayments((prev) => [newRow, ...prev])
              applyAllocationsToLines(allocations)
              setRecordOpen(false)
              setBanner(
                `Recorded ${formatPkr(summary.amountPkr)} for ${supplierName} (${formatPkr(summary.unallocatedPkr)} wallet credit remaining).`
              )
              router.refresh()
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Unkeyed Allocate Wallet Credit Dialog */}
      <Dialog open={allocateOpen} onOpenChange={setAllocateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-base font-semibold text-foreground">
              Allocate Supplier Wallet Credit
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {allocateTarget
                ? `Apply remaining balance from ${allocateTarget.bankReference ?? allocateTarget.supplierName} to open lines.`
                : "Apply unallocated wallet credit to open booking lines."}
            </DialogDescription>
          </DialogHeader>

          {allocateTarget && (
            <AllocateCreditFormBody
              key={`alloc-${allocateTarget.id}-${allocateSession}`}
              payment={allocateTarget}
              lines={lines}
              onAllocated={(summary, allocations) => {
                setPayments((prev) =>
                  prev.map((p) => {
                    if (p.id !== summary.id) return p
                    return {
                      ...p,
                      unallocatedPkr: summary.unallocatedPkr,
                      allocations: [
                        ...p.allocations,
                        ...allocations.map((a, idx) => ({
                          id: `alloc-${summary.id}-${p.allocations.length + idx}`,
                          fulfillmentLineId: a.fulfillmentLineId,
                          allocatedPkr: a.allocatedPkr,
                        })),
                      ],
                    }
                  })
                )
                applyAllocationsToLines(allocations)
                setAllocateOpen(false)
                setBanner(
                  `Allocated credit cleanly. ${formatPkr(summary.unallocatedPkr)} remains unallocated.`
                )
                router.refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Unkeyed Void Payment Dialog */}
      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-base font-semibold text-foreground">
              Void Supplier Payment
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {voidTarget
                ? `Reverse ${formatPkr(voidTarget.amountPkr)} (${voidTarget.bankReference ?? "no TRN"}) and restore linked line balances.`
                : "Reverse a supplier transfer atomically."}
            </DialogDescription>
          </DialogHeader>

          {voidTarget && (
            <VoidPaymentFormBody
              key={`void-${voidTarget.id}-${voidSession}`}
              payment={voidTarget}
              onVoided={(paymentId, reason) => {
                const target = payments.find((p) => p.id === paymentId)
                if (target) {
                  const reversed = new Map<string, number>()
                  for (const a of target.allocations) {
                    reversed.set(
                      a.fulfillmentLineId,
                      (reversed.get(a.fulfillmentLineId) ?? 0) + a.allocatedPkr
                    )
                  }
                  setLines((prev) =>
                    prev.map((line) => {
                      const rev = reversed.get(line.id)
                      if (!rev) return line
                      const nextPaid = Math.max(0, line.paidToSupplierPkr - rev)
                      const nextBalance = Math.max(
                        0,
                        line.netPayablePkr - nextPaid
                      )
                      const nextStatus: SupplierPayableStatus =
                        line.payableStatus === "cancelled" ||
                        line.payableStatus === "refunded"
                          ? line.payableStatus
                          : nextPaid === 0
                            ? "unpaid"
                            : nextBalance === 0
                              ? "settled"
                              : "partial_paid"
                      return {
                        ...line,
                        paidToSupplierPkr: nextPaid,
                        balanceDuePkr: nextBalance,
                        payableStatus: nextStatus,
                      }
                    })
                  )
                }
                setPayments((prev) =>
                  prev.map((p) =>
                    p.id === paymentId
                      ? {
                          ...p,
                          voidedAtIso: new Date().toISOString(),
                          voidReason: reason,
                          unallocatedPkr: 0,
                        }
                      : p
                  )
                )
                setVoidOpen(false)
                setBanner("Supplier payment voided and line balances reversed.")
                router.refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
