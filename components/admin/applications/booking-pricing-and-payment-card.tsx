"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Ban,
  Banknote,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FolderCheck,
  Lock,
  Mail,
  MessageCircle,
  Printer,
  Receipt,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react"

import {
  issueApplicationVoucherTokenAction,
  recordApplicationPaymentAction,
  recordApplicationRefundAction,
  saveDirectBookingPricingAction,
  sendBookingSummaryEmailAction,
  setVoucherEarlyUnlockOverrideAction,
  verifyApplicationPaymentAction,
  voidApplicationPaymentAction,
} from "@/app/actions/quotes"
import {
  evaluateAdminVoucherGate,
  PREPAID_ISSUANCE_HOLD_HEADING,
  requiresSupplierPnrVoucherGate,
} from "@/components/admin/applications/voucher-gate"
import {
  PaymentStatusBadge,
  StatusBadge,
  TabularPrice,
} from "@/components/layout/status-badge"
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
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import {
  computeDefaultDepositRequiredPkr,
  computeDeterministicPaymentStatus,
  computeOverpaidPkr,
  summarizeLedgerEntries,
} from "@/lib/domain/payment-ledger"
import type {
  InquirySnapshotPricingBreakdown,
  InquirySnapshotVoucherOverride,
} from "@/db/schema/jsonb-parsers"
import type { ApplicationVendorDriftReport } from "@/lib/domain/application-drift"
import type { ApplicationRateHintsResult } from "@/lib/domain/quote-hints"
import { formatWhatsAppPhone, toWaMeUrl } from "@/lib/phone"
import { cn } from "@/lib/utils"

export interface DirectBookingApplicationProps {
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
  customerName: string
  customerPhone: string
  customerWhatsapp: string
  customerEmail?: string | null
  ksaArrivalDate: string | null
  ksaDepartureDate: string | null
  totalPassportCount: number
  totalKsaDays: number | null
  agreedTotalPkr: number
  depositRequiredPkr: number
  amountPaidPkr: number
  paymentStatus: string
  supplierId: string | null
  supplierNetCostPkr: number
  commissionPkr: number
  customerPriceNotes: string | null
  internalAdminNotes: string | null
  voucherToken: string | null
  hasActiveSupplierPnr?: boolean
  supplierPnr?: string | null
  seatFulfillmentMode?: "held_allotment" | "prepaid_unheld" | "on_request" | null
  bankSettlementReady?: boolean | null
  voucherEarlyUnlocked?: boolean
  voucherOverride?: InquirySnapshotVoucherOverride | null
  pricingBreakdown?: InquirySnapshotPricingBreakdown | null
}

export interface PaymentHistoryRow {
  id: string
  entryType?: "payment" | "refund"
  amountPkr: number
  paymentMethod:
    | "bank_transfer"
    | "cash_lahore_hq"
    | "cheque_pay_order"
    | "online_gateway"
    | "other"
  bankReference: string | null
  receiptR2Key: string | null
  receiptProxyUrl?: string | null
  notes: string | null
  verifiedAt: Date | string | null
  voidedAt?: Date | string | null
  voidReason?: string | null
  createdAt: Date | string
}

export interface SafeSupplierOption {
  id: string
  name: string
  codePrefix: string
}

interface BookingPricingAndPaymentCardProps {
  application: DirectBookingApplicationProps
  paymentsHistory: PaymentHistoryRow[]
  currentUserRole: string
  rateHints: ApplicationRateHintsResult | null
  sarToPkrRate: number
  suppliers: SafeSupplierOption[]
  portalPath: string | null
  driftReport?: ApplicationVendorDriftReport | null
}

const PAYMENT_METHOD_LABELS: Record<PaymentHistoryRow["paymentMethod"], string> =
  {
    bank_transfer: "Bank Transfer",
    cash_lahore_hq: "Cash (Lahore HQ)",
    cheque_pay_order: "Cheque / Pay Order",
    online_gateway: "Online Gateway",
    other: "Other Method",
  }

function toReceiptMediaProxyPath(rawKey: string): string | null {
  const trimmed = rawKey.trim()
  if (!trimmed || trimmed.includes("\0") || /^https?:\/\//i.test(trimmed)) {
    return null
  }
  if (trimmed.startsWith("/api/media/")) {
    return trimmed
  }
  const segments = trimmed
    .replace(/\\/g, "/")
    .split("/")
    .map((segment) => segment.trim())
    .filter(
      (segment) => segment.length > 0 && segment !== "." && segment !== ".."
    )
    .map((segment) => segment.replace(/[^a-zA-Z0-9._-]/g, "_"))
  if (segments.length === 0) {
    return null
  }
  return `/api/media/${segments.map((s) => encodeURIComponent(s)).join("/")}`
}

async function uploadPrivateReceiptFile(file: File): Promise<string> {
  const presignRes = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      contentType: file.type || "image/jpeg",
      folder: "receipts",
      sizeBytes: file.size,
    }),
  })
  const presignJson = (await presignRes.json()) as {
    success?: boolean
    uploadUrl?: string
    key?: string
    contentType?: string
    error?: string
  }

  if (
    !presignRes.ok ||
    !presignJson.success ||
    !presignJson.uploadUrl ||
    !presignJson.key
  ) {
    throw new Error(
      presignJson.error || "Failed to obtain secure receipt upload URL."
    )
  }

  const uploadRes = await fetch(presignJson.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type":
        presignJson.contentType || file.type || "application/octet-stream",
    },
    body: file,
  })

  if (!uploadRes.ok) {
    throw new Error("Receipt file upload failed.")
  }

  return presignJson.key
}

export function BookingPricingAndPaymentCard({
  application,
  paymentsHistory,
  currentUserRole,
  rateHints,
  sarToPkrRate,
  suppliers,
  portalPath,
  driftReport = null,
}: BookingPricingAndPaymentCardProps) {
  const router = useRouter()
  const isSuperAdmin = currentUserRole === "super_admin"

  const [explicitZeroDeposit, setExplicitZeroDeposit] = React.useState(false)
  const [agreedTotalInput, setAgreedTotalInput] = React.useState<string>(() =>
    String(application.agreedTotalPkr > 0 ? application.agreedTotalPkr : "")
  )
  const [depositRequiredInput, setDepositRequiredInput] = React.useState<string>(
    () =>
      String(
        application.depositRequiredPkr > 0 ? application.depositRequiredPkr : ""
      )
  )
  const [customerPriceNotes, setCustomerPriceNotes] = React.useState<string>(
    application.customerPriceNotes ?? ""
  )
  const [targetStatus, setTargetStatus] = React.useState<
    DirectBookingApplicationProps["status"]
  >(application.status)

  const [supplierId, setSupplierId] = React.useState<string>(
    application.supplierId ?? ""
  )
  const [supplierNetCostInput, setSupplierNetCostInput] = React.useState<string>(
    () =>
      String(
        application.supplierNetCostPkr > 0 ? application.supplierNetCostPkr : ""
      )
  )
  const [allowBelowNetCost, setAllowBelowNetCost] =
    React.useState<boolean>(false)
  const [internalAdminNotes, setInternalAdminNotes] = React.useState<string>(
    application.internalAdminNotes ?? ""
  )

  const [savingPricing, setSavingPricing] = React.useState(false)
  const [confirmVendorDrift, setConfirmVendorDrift] = React.useState(false)
  const [confirmActiveSupplierPnrCancel, setConfirmActiveSupplierPnrCancel] =
    React.useState(false)
  const [serverPnrCancelState, setServerPnrCancelState] = React.useState<{
    message: string
    activeSupplierPnr?: string | null
  } | null>(null)
  const [serverDriftState, setServerDriftState] = React.useState<{
    message: string
    drift: ApplicationVendorDriftReport | null
  } | null>(null)
  const [pricingFeedback, setPricingFeedback] = React.useState<{
    tone: "success" | "error"
    message: string
  } | null>(null)

  // FLOW-14: Super Admin audited Early-Unlock QR Voucher Override state
  const [localVoucherOverride, setLocalVoucherOverride] =
    React.useState<InquirySnapshotVoucherOverride | null>(
      isSuperAdmin ? (application.voucherOverride ?? null) : null
    )
  const [overrideReasonInput, setOverrideReasonInput] = React.useState("")
  const [savingOverride, setSavingOverride] = React.useState(false)
  const [overrideFeedback, setOverrideFeedback] = React.useState<{
    tone: "success" | "error"
    message: string
  } | null>(null)

  const safePricingBreakdown = isSuperAdmin
    ? (application.pricingBreakdown ?? null)
    : null
  const showCommissionGrossBreakdown = Boolean(
    isSuperAdmin &&
      safePricingBreakdown &&
      (safePricingBreakdown.priceBasis === "commission_gross" ||
        (safePricingBreakdown.commissionDeductionTotalPkr ?? 0) > 0)
  )

  const hasActiveSupplierPnr = Boolean(
    application.hasActiveSupplierPnr ||
      (isSuperAdmin && application.supplierPnr?.trim()) ||
      serverPnrCancelState
  )
  const isCancellingOrRejecting =
    (targetStatus === "cancelled" || targetStatus === "rejected") &&
    application.status !== targetStatus
  const showActivePnrCancelWarning =
    (isCancellingOrRejecting && hasActiveSupplierPnr) ||
    Boolean(serverPnrCancelState)
  const visibleActiveSupplierPnr = isSuperAdmin
    ? (application.supplierPnr?.trim() ||
        serverPnrCancelState?.activeSupplierPnr?.trim() ||
        null)
    : null

  const effectiveDriftReport = isSuperAdmin
    ? (serverDriftState?.drift ?? driftReport ?? null)
    : null
  const hasDriftWarning =
    isSuperAdmin &&
    application.status !== "approved" &&
    Boolean(effectiveDriftReport?.requiresConfirmation)
  const showDriftConfirmBlock =
    isSuperAdmin &&
    (Boolean(serverDriftState) ||
      (targetStatus === "approved" && hasDriftWarning))
  const showDriftInfoNotice = hasDriftWarning && !showDriftConfirmBlock

  const [paymentAmountInput, setPaymentAmountInput] = React.useState<string>("")
  const [paymentMethod, setPaymentMethod] =
    React.useState<PaymentHistoryRow["paymentMethod"]>("bank_transfer")
  const [bankReference, setBankReference] = React.useState<string>("")
  const [receiptR2Key, setReceiptR2Key] = React.useState<string>("")
  const [paymentNotes, setPaymentNotes] = React.useState<string>("")
  const [uploadingReceipt, setUploadingReceipt] = React.useState(false)
  const [recordingPayment, setRecordingPayment] = React.useState(false)
  const [verifyingPaymentId, setVerifyingPaymentId] = React.useState<
    string | null
  >(null)
  const [voidingTargetId, setVoidingTargetId] = React.useState<string | null>(
    null
  )
  const [voidReasonInput, setVoidReasonInput] = React.useState<string>("")
  const [submittingVoidId, setSubmittingVoidId] = React.useState<string | null>(
    null
  )

  const [refundPanelOpen, setRefundPanelOpen] = React.useState(false)
  const [refundAmountInput, setRefundAmountInput] = React.useState<string>("")
  const [refundMethod, setRefundMethod] =
    React.useState<PaymentHistoryRow["paymentMethod"]>("bank_transfer")
  const [refundBankReference, setRefundBankReference] =
    React.useState<string>("")
  const [refundReceiptR2Key, setRefundReceiptR2Key] = React.useState<string>("")
  const [refundNotes, setRefundNotes] = React.useState<string>("")
  const [uploadingRefundReceipt, setUploadingRefundReceipt] =
    React.useState(false)
  const [recordingRefund, setRecordingRefund] = React.useState(false)

  const [paymentFeedback, setPaymentFeedback] = React.useState<{
    tone: "success" | "error"
    message: string
  } | null>(null)

  const [recipientEmailOverride, setRecipientEmailOverride] =
    React.useState<string>(application.customerEmail ?? "")
  const [sendingEmail, setSendingEmail] = React.useState(false)
  const [issuingVoucher, setIssuingVoucher] = React.useState(false)
  const [issuedVoucherUrl, setIssuedVoucherUrl] = React.useState<string | null>(
    application.voucherToken
      ? `/voucher/${encodeURIComponent(application.voucherToken)}`
      : null
  )
  const [copiedVoucher, setCopiedVoucher] = React.useState(false)
  const [dispatchFeedback, setDispatchFeedback] = React.useState<{
    tone: "success" | "error"
    message: string
  } | null>(null)

  const parsedAgreedTotal = Math.max(
    0,
    Math.floor(Number(agreedTotalInput) || 0)
  )
  const parsedDepositRequired = Math.max(
    0,
    Math.floor(Number(depositRequiredInput) || 0)
  )
  const parsedSupplierNet = Math.max(
    0,
    Math.floor(Number(supplierNetCostInput) || 0)
  )
  const previewMarginPkr =
    parsedSupplierNet > 0 ? parsedAgreedTotal - parsedSupplierNet : 0
  const isBelowNet =
    isSuperAdmin && parsedSupplierNet > 0 && parsedAgreedTotal < parsedSupplierNet

  const ledgerSummary = summarizeLedgerEntries(paymentsHistory)
  const hasLedgerRows = paymentsHistory.length > 0
  const effectivePaidPkr = hasLedgerRows
    ? ledgerSummary.netVerifiedPaidPkr
    : Math.max(0, Math.floor(application.amountPaidPkr ?? 0))
  const currentTotalPkr = application.agreedTotalPkr
  const effectivePaymentStatus = hasLedgerRows
    ? computeDeterministicPaymentStatus({
        agreedTotalPkr: currentTotalPkr,
        depositRequiredPkr: application.depositRequiredPkr,
        netVerifiedPaidPkr: ledgerSummary.netVerifiedPaidPkr,
        verifiedRefundsPkr: ledgerSummary.verifiedRefundsPkr,
        applicationStatus: application.status,
      })
    : application.paymentStatus
  const balanceDuePkr = Math.max(0, currentTotalPkr - effectivePaidPkr)
  const overpaidPkr = computeOverpaidPkr({
    agreedTotalPkr: currentTotalPkr,
    netVerifiedPaidPkr: effectivePaidPkr,
    applicationStatus: application.status,
  })

  const effectiveVoucherEarlyUnlocked = isSuperAdmin
    ? Boolean(
        localVoucherOverride?.earlyUnlocked ?? application.voucherEarlyUnlocked
      )
    : Boolean(application.voucherEarlyUnlocked)
  const requiresPnrVoucherGate = requiresSupplierPnrVoucherGate({
    seatFulfillmentMode: application.seatFulfillmentMode ?? null,
    bankSettlementReady: application.bankSettlementReady ?? true,
  })
  const gateSupplierPnrValue = isSuperAdmin
    ? (application.supplierPnr ?? null)
    : application.hasActiveSupplierPnr
      ? "ON_FILE"
      : null

  const voucherGate = evaluateAdminVoucherGate({
    applicationStatus: application.status,
    agreedTotalPkr: currentTotalPkr,
    depositRequiredPkr: application.depositRequiredPkr,
    amountPaidPkr: application.amountPaidPkr,
    paymentStatus: effectivePaymentStatus,
    verifiedPaymentsSumPkr: hasLedgerRows
      ? ledgerSummary.netVerifiedPaidPkr
      : application.amountPaidPkr > 0
        ? null
        : 0,
    seatFulfillmentMode: application.seatFulfillmentMode ?? null,
    bankSettlementReady: application.bankSettlementReady ?? true,
    supplierPnr: gateSupplierPnrValue,
    voucherEarlyUnlocked: effectiveVoucherEarlyUnlocked,
  })

  const isClosedBooking =
    application.status === "cancelled" || application.status === "rejected"
  const requiresReceipt = paymentMethod !== "cash_lahore_hq"
  const missingRequiredReceipt =
    requiresReceipt && receiptR2Key.trim().length === 0

  const waTargetPhone = formatWhatsAppPhone(
    application.customerWhatsapp || application.customerPhone
  )
  const waMessage = `Assalam-o-Alaikum ${application.customerName}, regarding your Al Ramlah Travels booking (${application.referenceNumber}):\nAgreed Package Total: PKR ${currentTotalPkr.toLocaleString("en-PK")}\nVerified Paid: PKR ${effectivePaidPkr.toLocaleString("en-PK")}\nBalance Due: PKR ${balanceDuePkr.toLocaleString("en-PK")}`
  const waUrl = toWaMeUrl(waTargetPhone, waMessage)

  const updateAgreedTotalWithDepositSuggestion = (nextValue: string) => {
    setAgreedTotalInput(nextValue)
    const nextNumeric = Math.max(0, Math.floor(Number(nextValue) || 0))
    const trimmedDeposit = depositRequiredInput.trim()
    if (
      nextNumeric > 0 &&
      !explicitZeroDeposit &&
      (trimmedDeposit === "" || trimmedDeposit === "0")
    ) {
      setDepositRequiredInput(
        String(computeDefaultDepositRequiredPkr(nextNumeric))
      )
    }
  }

  const handleSavePricing = async (overrideStatus?: DirectBookingApplicationProps["status"]) => {
    setPricingFeedback(null)
    const statusToSubmit = overrideStatus ?? targetStatus
    const isTerminalCancelAttempt =
      (statusToSubmit === "cancelled" || statusToSubmit === "rejected") &&
      application.status !== statusToSubmit

    if (
      isTerminalCancelAttempt &&
      hasActiveSupplierPnr &&
      !confirmActiveSupplierPnrCancel
    ) {
      const message =
        "This booking has an active Supplier PNR. Confirm the Active Supplier PNR Cancellation Warning checkbox before cancelling or rejecting."
      setPricingFeedback({ tone: "error", message })
      toast.add({
        title: "Active Supplier PNR confirmation required",
        description: message,
        type: "error",
      })
      return
    }

    setSavingPricing(true)

    try {
      const res = await saveDirectBookingPricingAction({
        applicationId: application.id,
        agreedTotalPkr: parsedAgreedTotal,
        depositRequiredPkr: parsedDepositRequired,
        ...(parsedDepositRequired === 0 && explicitZeroDeposit
          ? { allowZeroDeposit: true }
          : {}),
        customerPriceNotes: customerPriceNotes.trim() || null,
        targetStatus: statusToSubmit,
        ...(confirmActiveSupplierPnrCancel
          ? { confirmActiveSupplierPnrCancel: true }
          : {}),
        ...(isSuperAdmin
          ? {
              supplierId: supplierId || null,
              supplierNetCostPkr: parsedSupplierNet,
              allowBelowNetCost,
              internalAdminNotes: internalAdminNotes.trim() || null,
              ...(confirmVendorDrift ? { confirmVendorDrift: true } : {}),
            }
          : {}),
      })

      if (!res.success) {
        if (
          "code" in res &&
          res.code === "ACTIVE_SUPPLIER_PNR_CANCELLATION_CONFIRMATION_REQUIRED"
        ) {
          const activePnr =
            isSuperAdmin &&
            "activeSupplierPnr" in res &&
            typeof res.activeSupplierPnr === "string"
              ? res.activeSupplierPnr
              : null
          const message =
            res.error ||
            "Active Supplier PNR detected. Confirm upstream portal cancellation before cancelling or rejecting this booking."
          setServerPnrCancelState({
            message,
            activeSupplierPnr: activePnr,
          })
          setConfirmActiveSupplierPnrCancel(false)
          setPricingFeedback({
            tone: "error",
            message,
          })
          toast.add({
            title: "Active Supplier PNR warning",
            description: message,
            type: "error",
          })
          return
        }

        if ("code" in res && res.code === "VENDOR_DRIFT_CONFIRMATION_REQUIRED") {
          const returnedDrift =
            isSuperAdmin && "drift" in res && res.drift
              ? (res.drift as ApplicationVendorDriftReport)
              : null
          const message = isSuperAdmin
            ? res.error ||
              "Live vendor drift detected. Confirm the drift warning checkbox below before approving."
            : "Super Admin confirmation is required to approve this booking due to live vendor drift."
          if (isSuperAdmin) {
            setServerDriftState({
              message,
              drift: returnedDrift,
            })
            setConfirmVendorDrift(false)
          }
          setPricingFeedback({
            tone: "error",
            message,
          })
          toast.add({
            title: "Vendor drift confirmation required",
            description: message,
            type: "error",
          })
          return
        }

        const message = res.error || "Unable to save direct booking pricing."
        setPricingFeedback({
          tone: "error",
          message,
        })
        toast.add({
          title: "Pricing save failed",
          description: message,
          type: "error",
        })
        return
      }

      setServerDriftState(null)
      setConfirmVendorDrift(false)
      setServerPnrCancelState(null)
      setConfirmActiveSupplierPnrCancel(false)
      setTargetStatus(res.status)
      setDepositRequiredInput(
        res.depositRequiredPkr > 0 ? String(res.depositRequiredPkr) : ""
      )
      setIssuedVoucherUrl(
        res.voucherToken
          ? `/voucher/${encodeURIComponent(res.voucherToken)}`
          : null
      )
      const message = `Saved PKR ${res.agreedTotalPkr.toLocaleString("en-PK")} (${res.status.replace(/_/g, " ")}).`
      setPricingFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: "Booking pricing saved",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Unexpected error saving booking pricing."
      setPricingFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Pricing save failed",
        description: message,
        type: "error",
      })
    } finally {
      setSavingPricing(false)
    }
  }

  const handleReceiptUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    if (!file) return
    setPaymentFeedback(null)
    setUploadingReceipt(true)

    try {
      const key = await uploadPrivateReceiptFile(file)
      setReceiptR2Key(key)
      const message = `Uploaded receipt to private R2: ${key}`
      setPaymentFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: "Receipt uploaded",
        description: message,
        type: "success",
      })
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to upload receipt file."
      setPaymentFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Receipt upload failed",
        description: message,
        type: "error",
      })
    } finally {
      setUploadingReceipt(false)
      event.target.value = ""
    }
  }

  const handleRefundReceiptUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    if (!file) return
    setPaymentFeedback(null)
    setUploadingRefundReceipt(true)

    try {
      const key = await uploadPrivateReceiptFile(file)
      setRefundReceiptR2Key(key)
      const message = `Uploaded refund proof to private R2: ${key}`
      setPaymentFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: "Refund receipt uploaded",
        description: message,
        type: "success",
      })
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to upload refund receipt file."
      setPaymentFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Refund upload failed",
        description: message,
        type: "error",
      })
    } finally {
      setUploadingRefundReceipt(false)
      event.target.value = ""
    }
  }

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountPkr = Math.max(0, Math.floor(Number(paymentAmountInput) || 0))
    if (amountPkr <= 0) {
      const message = "Enter a positive payment amount in PKR."
      setPaymentFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Invalid payment amount",
        description: message,
        type: "error",
      })
      return
    }

    if (requiresReceipt && !receiptR2Key.trim()) {
      const message =
        "Upload a bank transfer, cheque, or online receipt proof before submitting."
      setPaymentFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Receipt required",
        description: message,
        type: "error",
      })
      return
    }

    setPaymentFeedback(null)
    setRecordingPayment(true)
    try {
      const res = await recordApplicationPaymentAction({
        applicationId: application.id,
        amountPkr,
        paymentMethod,
        bankReference: bankReference.trim() || null,
        receiptR2Key: receiptR2Key.trim() || null,
        notes: paymentNotes.trim() || null,
      })

      if (!res.success) {
        const message = res.error || "Unable to record payment receipt."
        setPaymentFeedback({
          tone: "error",
          message,
        })
        toast.add({
          title: "Payment recording failed",
          description: message,
          type: "error",
        })
        return
      }

      setPaymentAmountInput("")
      setBankReference("")
      setReceiptR2Key("")
      setPaymentNotes("")
      setIssuedVoucherUrl(
        res.voucherToken
          ? `/voucher/${encodeURIComponent(res.voucherToken)}`
          : null
      )
      const message = res.verified
        ? `Payment recorded and verified. Verified paid total: PKR ${res.amountPaidPkr.toLocaleString("en-PK")}.`
        : "Payment receipt submitted and awaiting Super Admin verification."
      setPaymentFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: res.verified ? "Payment recorded" : "Submitted for verification",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to record payment."
      setPaymentFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Payment recording failed",
        description: message,
        type: "error",
      })
    } finally {
      setRecordingPayment(false)
    }
  }

  const handleVerifyPayment = async (paymentId: string) => {
    setPaymentFeedback(null)
    setVerifyingPaymentId(paymentId)
    try {
      const res = await verifyApplicationPaymentAction({
        applicationId: application.id,
        paymentId,
      })
      if (!res.success) {
        const message = res.error || "Unable to verify payment row."
        setPaymentFeedback({
          tone: "error",
          message,
        })
        toast.add({
          title: "Verification failed",
          description: message,
          type: "error",
        })
        return
      }
      setIssuedVoucherUrl(
        res.voucherToken
          ? `/voucher/${encodeURIComponent(res.voucherToken)}`
          : null
      )
      const message = `Payment verified. Updated settled total: PKR ${res.amountPaidPkr.toLocaleString("en-PK")}.`
      setPaymentFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: "Payment verified",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to verify payment."
      setPaymentFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Verification failed",
        description: message,
        type: "error",
      })
    } finally {
      setVerifyingPaymentId(null)
    }
  }

  const handleVoidPayment = async (paymentId: string) => {
    const reason = voidReasonInput.trim()
    if (reason.length < 5) {
      const message = "Enter a void reason of at least 5 characters."
      setPaymentFeedback({ tone: "error", message })
      toast.add({
        title: "Void reason required",
        description: message,
        type: "error",
      })
      return
    }

    setPaymentFeedback(null)
    setSubmittingVoidId(paymentId)
    try {
      const res = await voidApplicationPaymentAction({
        applicationId: application.id,
        paymentId,
        reason,
      })
      if (!res.success) {
        const message = res.error || "Unable to void ledger entry."
        setPaymentFeedback({ tone: "error", message })
        toast.add({
          title: "Void failed",
          description: message,
          type: "error",
        })
        return
      }

      setVoidingTargetId(null)
      setVoidReasonInput("")
      setIssuedVoucherUrl(
        res.voucherToken
          ? `/voucher/${encodeURIComponent(res.voucherToken)}`
          : null
      )
      const message = `Entry voided. Verified paid total: PKR ${res.amountPaidPkr.toLocaleString("en-PK")}.`
      setPaymentFeedback({ tone: "success", message })
      toast.add({
        title: "Ledger entry voided",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to void ledger entry."
      setPaymentFeedback({ tone: "error", message })
      toast.add({
        title: "Void failed",
        description: message,
        type: "error",
      })
    } finally {
      setSubmittingVoidId(null)
    }
  }

  const handleRecordRefund = async (e: React.FormEvent) => {
    e.preventDefault()
    const amountPkr = Math.max(0, Math.floor(Number(refundAmountInput) || 0))
    if (amountPkr <= 0) {
      const message = "Enter a positive refund amount in PKR."
      setPaymentFeedback({ tone: "error", message })
      toast.add({
        title: "Invalid refund amount",
        description: message,
        type: "error",
      })
      return
    }
    if (refundNotes.trim().length < 5) {
      const message = "Enter refund notes of at least 5 characters."
      setPaymentFeedback({ tone: "error", message })
      toast.add({
        title: "Refund notes required",
        description: message,
        type: "error",
      })
      return
    }

    setPaymentFeedback(null)
    setRecordingRefund(true)
    try {
      const res = await recordApplicationRefundAction({
        applicationId: application.id,
        amountPkr,
        paymentMethod: refundMethod,
        bankReference: refundBankReference.trim() || undefined,
        receiptR2Key: refundReceiptR2Key.trim() || undefined,
        notes: refundNotes.trim(),
      })

      if (!res.success) {
        const message = res.error || "Unable to record refund."
        setPaymentFeedback({ tone: "error", message })
        toast.add({
          title: "Refund failed",
          description: message,
          type: "error",
        })
        return
      }

      setRefundAmountInput("")
      setRefundBankReference("")
      setRefundReceiptR2Key("")
      setRefundNotes("")
      setRefundPanelOpen(false)
      setIssuedVoucherUrl(
        res.voucherToken
          ? `/voucher/${encodeURIComponent(res.voucherToken)}`
          : null
      )
      const message = `Refund recorded. Remaining net paid: PKR ${res.amountPaidPkr.toLocaleString("en-PK")}.`
      setPaymentFeedback({ tone: "success", message })
      toast.add({
        title: "Refund recorded",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to record refund."
      setPaymentFeedback({ tone: "error", message })
      toast.add({
        title: "Refund failed",
        description: message,
        type: "error",
      })
    } finally {
      setRecordingRefund(false)
    }
  }

  const handleSendSummaryEmail = async () => {
    setDispatchFeedback(null)
    setSendingEmail(true)
    try {
      const res = await sendBookingSummaryEmailAction({
        applicationId: application.id,
        recipientEmail: recipientEmailOverride.trim() || undefined,
      })
      if (!res.success) {
        const message = res.error || "Failed to email booking summary."
        setDispatchFeedback({
          tone: "error",
          message,
        })
        toast.add({
          title: "Email dispatch failed",
          description: message,
          type: "error",
        })
        return
      }
      const message = res.dryRun
        ? `Booking summary email logged (dry run) for ${res.recipientEmail}.`
        : `Booking summary email dispatched to ${res.recipientEmail}.`
      setDispatchFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: "Booking summary emailed",
        description: message,
        type: "success",
      })
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to send booking email."
      setDispatchFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Email dispatch failed",
        description: message,
        type: "error",
      })
    } finally {
      setSendingEmail(false)
    }
  }

  const handleIssueVoucherToken = async () => {
    setDispatchFeedback(null)
    setIssuingVoucher(true)
    try {
      const res = await issueApplicationVoucherTokenAction({
        applicationId: application.id,
      })
      if (!res.success) {
        const message = res.error || "Voucher could not be issued."
        setDispatchFeedback({
          tone: "error",
          message,
        })
        toast.add({
          title: "Voucher locked",
          description: message,
          type: "error",
        })
        return
      }
      setIssuedVoucherUrl(res.voucherUrl)
      const message = `Official confirmation voucher active (${res.paymentBanner}).`
      setDispatchFeedback({
        tone: "success",
        message,
      })
      toast.add({
        title: "Public QR voucher ready",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to activate voucher."
      setDispatchFeedback({
        tone: "error",
        message,
      })
      toast.add({
        title: "Voucher activation failed",
        description: message,
        type: "error",
      })
    } finally {
      setIssuingVoucher(false)
    }
  }

  const handleToggleVoucherEarlyUnlock = async (nextEarlyUnlocked: boolean) => {
    if (!isSuperAdmin) return
    const reason = overrideReasonInput.trim()
    if (reason.length < 5) {
      const message =
        "Enter an audit reason of at least 5 characters before toggling early voucher unlock."
      setOverrideFeedback({ tone: "error", message })
      toast.add({
        title: "Audit reason required",
        description: message,
        type: "error",
      })
      return
    }

    setOverrideFeedback(null)
    setSavingOverride(true)
    try {
      const res = await setVoucherEarlyUnlockOverrideAction({
        applicationId: application.id,
        earlyUnlocked: nextEarlyUnlocked,
        reason,
      })
      if (!res.success) {
        const message =
          res.error || "Unable to update QR voucher early-unlock override."
        setOverrideFeedback({ tone: "error", message })
        toast.add({
          title: "Voucher override failed",
          description: message,
          type: "error",
        })
        return
      }

      setLocalVoucherOverride(res.voucherOverride)
      setOverrideReasonInput("")
      setIssuedVoucherUrl(
        res.voucherToken
          ? `/voucher/${encodeURIComponent(res.voucherToken)}`
          : null
      )
      const message = nextEarlyUnlocked
        ? "QR Voucher early-unlock override enabled and logged in audit trail."
        : "QR Voucher early-unlock override revoked; voucher held pending Supplier PNR."
      setOverrideFeedback({ tone: "success", message })
      toast.add({
        title: nextEarlyUnlocked
          ? "Early-unlock enabled"
          : "Early-unlock revoked",
        description: message,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Unexpected error updating QR voucher override."
      setOverrideFeedback({ tone: "error", message })
      toast.add({
        title: "Voucher override failed",
        description: message,
        type: "error",
      })
    } finally {
      setSavingOverride(false)
    }
  }

  const handleCopyVoucherUrl = async () => {
    if (!issuedVoucherUrl || typeof window === "undefined") return
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${issuedVoucherUrl}`
      )
      setCopiedVoucher(true)
      toast.add({
        title: "Voucher link copied",
        description: "Public confirmation link copied to clipboard.",
        type: "info",
      })
      window.setTimeout(() => setCopiedVoucher(false), 2000)
    } catch {
      // Clipboard fallback ignored
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* 1. DIRECT BOOKING FINANCIAL SUMMARY & PRICING LEDGER */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border bg-secondary/40 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-base font-bold text-foreground">
                <Banknote className="size-4 text-primary" aria-hidden="true" />
                <span>Direct Booking Pricing &amp; Status</span>
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Confirmed PKR booking total, required deposit, and pipeline transition.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={application.status} showSlaWarning={false} />
              <PaymentStatusBadge
                status={effectivePaymentStatus}
                className="text-[11px] font-semibold"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 pt-4">
          {/* Top KPI Strip */}
          <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-border bg-background p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Agreed Total
              </span>
              <TabularPrice
                amount={currentTotalPkr}
                className="text-sm font-bold text-primary"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Verified Paid
              </span>
              <TabularPrice
                amount={effectivePaidPkr}
                className="text-sm font-bold text-status-success"
              />
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-muted-foreground">
                Balance Due
              </span>
              <TabularPrice
                amount={balanceDuePkr}
                className="text-sm font-bold text-foreground"
              />
            </div>
          </div>

          {ledgerSummary.pendingUnverifiedPkr > 0 && (
            <div className="flex items-center justify-between rounded-lg border border-status-warning-border bg-status-warning-bg/70 px-3 py-2 text-xs text-status-warning">
              <span className="font-semibold">
                Pending Super Admin Verification
              </span>
              <TabularPrice
                amount={ledgerSummary.pendingUnverifiedPkr}
                className="text-xs font-bold text-status-warning"
              />
            </div>
          )}

          {overpaidPkr > 0 && (
            <Alert className="border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <AlertDescription className="text-xs text-status-danger">
                <strong className="font-bold">Overpayment / Refund Due: </strong>
                <TabularPrice
                  amount={overpaidPkr}
                  className="text-xs font-bold text-status-danger"
                />
                <span>
                  {" "}
                  {isClosedBooking
                    ? "is held on a closed booking and awaits refund."
                    : "exceeds the current agreed booking total."}
                </span>
              </AlertDescription>
            </Alert>
          )}

          {/* Live Catalog Reference Strip */}
          {isSuperAdmin &&
            rateHints &&
            rateHints.estimatedGrandTotalPkr > 0 && (
            <div className="flex flex-col gap-2 rounded-xl border border-gold-border/60 bg-accent/40 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-gold-text">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  <span>
                    Catalog Estimate (1 SAR = PKR {sarToPkrRate})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <TabularPrice
                    amount={rateHints.estimatedGrandTotalPkr}
                    className="font-bold text-primary"
                  />
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      updateAgreedTotalWithDepositSuggestion(
                        String(rateHints.estimatedGrandTotalPkr)
                      )
                    }
                    className="border-gold-border bg-card text-[11px] font-semibold text-gold-text hover:bg-secondary"
                  >
                    Apply Estimate
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
                {rateHints.visaHint.totalPkr > 0 && (
                  <span>
                    Visa: PKR{" "}
                    <strong className="font-mono text-foreground tabular-nums">
                      {rateHints.visaHint.totalPkr.toLocaleString()}
                    </strong>
                  </span>
                )}
                {rateHints.makkahHotelHint.totalPkr > 0 && (
                  <span>
                    Makkah Hotel: PKR{" "}
                    <strong className="font-mono text-foreground tabular-nums">
                      {rateHints.makkahHotelHint.totalPkr.toLocaleString()}
                    </strong>
                  </span>
                )}
                {rateHints.madinahHotelHint.totalPkr > 0 && (
                  <span>
                    Madinah Hotel: PKR{" "}
                    <strong className="font-mono text-foreground tabular-nums">
                      {rateHints.madinahHotelHint.totalPkr.toLocaleString()}
                    </strong>
                  </span>
                )}
                {rateHints.transportHint.totalPkr > 0 && (
                  <span>
                    Transport: PKR{" "}
                    <strong className="font-mono text-foreground tabular-nums">
                      {rateHints.transportHint.totalPkr.toLocaleString()}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Pricing Form */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field className="gap-1.5">
              <FieldLabel
                htmlFor="booking-agreed-total-pkr"
                className="text-xs font-semibold text-foreground"
              >
                Agreed Package Total (PKR) *
              </FieldLabel>
              <Input
                id="booking-agreed-total-pkr"
                type="number"
                min={0}
                step={500}
                value={agreedTotalInput}
                onChange={(e) =>
                  updateAgreedTotalWithDepositSuggestion(e.target.value)
                }
                placeholder="e.g. 320000"
                className="font-mono tabular-nums"
              />
            </Field>

            <Field className="gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel
                  htmlFor="booking-deposit-required-pkr"
                  className="text-xs font-semibold text-foreground"
                >
                  Required Deposit (PKR)
                </FieldLabel>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={parsedAgreedTotal <= 0}
                  onClick={() => {
                    setExplicitZeroDeposit(false)
                    setDepositRequiredInput(
                      String(computeDefaultDepositRequiredPkr(parsedAgreedTotal))
                    )
                  }}
                  className="h-6 border-gold-border bg-card px-2 text-[11px] font-semibold text-gold-text hover:bg-secondary"
                >
                  Set 25% Deposit
                </Button>
              </div>
              <Input
                id="booking-deposit-required-pkr"
                type="number"
                min={0}
                step={500}
                value={depositRequiredInput}
                onChange={(e) => {
                  const val = e.target.value
                  setDepositRequiredInput(val)
                  setExplicitZeroDeposit(val.trim() === "0")
                }}
                placeholder="0 = requires 100% full payment before voucher release"
                className="font-mono tabular-nums"
              />
            </Field>
          </div>

          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="booking-target-status"
              className="text-xs font-semibold text-foreground"
            >
              Booking Pipeline Stage
            </FieldLabel>
            <NativeSelect
              id="booking-target-status"
              value={targetStatus}
              onChange={(e) => {
                const nextStatus = e.target
                  .value as DirectBookingApplicationProps["status"]
                setTargetStatus(nextStatus)
                if (nextStatus !== "cancelled" && nextStatus !== "rejected") {
                  setConfirmActiveSupplierPnrCancel(false)
                  setServerPnrCancelState(null)
                }
              }}
              className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs [&_select]:font-medium"
            >
              <NativeSelectOption value="pending_quote">
                Pending Quote
              </NativeSelectOption>
              <NativeSelectOption value="quoted">
                Quoted (Rates Confirmed)
              </NativeSelectOption>
              <NativeSelectOption value="revision_requested">
                Revision Requested
              </NativeSelectOption>
              <NativeSelectOption value="approved">
                Approved (Locks Group/Ticket Seats)
              </NativeSelectOption>
              <NativeSelectOption value="rejected">
                Rejected (Releases Seats)
              </NativeSelectOption>
              <NativeSelectOption value="cancelled">
                Cancelled (Releases Seats)
              </NativeSelectOption>
            </NativeSelect>
          </Field>

          <Field className="gap-1.5">
            <FieldLabel
              htmlFor="booking-customer-price-notes"
              className="text-xs font-semibold text-foreground"
            >
              Pilgrim-Facing Inclusions &amp; Price Note
            </FieldLabel>
            <Textarea
              id="booking-customer-price-notes"
              rows={2}
              value={customerPriceNotes}
              onChange={(e) => setCustomerPriceNotes(e.target.value)}
              placeholder="Shown on the public status tracker and official confirmation voucher..."
              className="text-xs"
            />
          </Field>

          {/* Super-Admin Only Wholesale Supplier Cost & Commission Controls (T-061) */}
          {isSuperAdmin && (
            <div className="flex flex-col gap-3 rounded-xl border border-gold-border bg-secondary/50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <ShieldCheck className="size-3.5 text-gold-text" aria-hidden="true" />
                  <span>Wholesale Supplier &amp; Margin (Super Admin Only)</span>
                </span>
                {parsedSupplierNet > 0 && (
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      previewMarginPkr >= 0
                        ? "text-status-success"
                        : "text-status-danger"
                    }`}
                  >
                    Margin: PKR{" "}
                    <span className="font-mono">
                      {previewMarginPkr.toLocaleString("en-PK")}
                    </span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="booking-supplier-id"
                    className="text-[11px] font-semibold text-foreground"
                  >
                    B2B Supplier
                  </FieldLabel>
                  <NativeSelect
                    id="booking-supplier-id"
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
                  >
                    <NativeSelectOption value="">
                      Unassigned / Direct
                    </NativeSelectOption>
                    {suppliers.map((sup) => (
                      <NativeSelectOption key={sup.id} value={sup.id}>
                        {sup.name} ({sup.codePrefix})
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </Field>

                <Field className="gap-1.5">
                  <FieldLabel
                    htmlFor="booking-supplier-net-pkr"
                    className="text-[11px] font-semibold text-foreground"
                  >
                    Wholesale Supplier Net Cost (PKR)
                  </FieldLabel>
                  <Input
                    id="booking-supplier-net-pkr"
                    type="number"
                    min={0}
                    step={500}
                    value={supplierNetCostInput}
                    onChange={(e) => setSupplierNetCostInput(e.target.value)}
                    placeholder="0"
                    className="bg-background font-mono text-xs tabular-nums"
                  />
                </Field>
              </div>

              {isBelowNet && (
                <label
                  htmlFor="booking-allow-below-net"
                  className="flex cursor-pointer items-start gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg p-2.5 text-[11px] text-status-danger"
                >
                  <Checkbox
                    id="booking-allow-below-net"
                    checked={allowBelowNetCost}
                    onCheckedChange={(checked) =>
                      setAllowBelowNetCost(Boolean(checked))
                    }
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block">Below Supplier Net Cost Warning</strong>
                    Authorize loss-leader booking below PKR{" "}
                    {parsedSupplierNet.toLocaleString("en-PK")} net cost.
                  </span>
                </label>
              )}

              {/* FLOW-15 (`super_admin`-only): UpSky `comtype=1` gross payable vs commission credit cashflow breakdown */}
              {showCommissionGrossBreakdown && safePricingBreakdown && (
                <div className="flex flex-col gap-2 rounded-lg border border-gold-border/80 bg-card p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-primary">
                      Vendor Portal Cashflow Breakdown (Gross Commission Basis)
                    </span>
                    <Badge
                      variant="outline"
                      className="border-gold-border bg-accent text-[11px] font-semibold text-gold-text"
                    >
                      {safePricingBreakdown.priceBasis.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-background p-2">
                      <span className="block text-[11px] text-muted-foreground">
                        Gross Payable to Vendor
                      </span>
                      <span className="text-xs font-bold text-foreground tabular-nums">
                        PKR{" "}
                        <span className="font-mono">
                          {Math.round(
                            safePricingBreakdown.grossPayableTotalPkr ?? 0
                          ).toLocaleString("en-PK")}
                        </span>
                      </span>
                    </div>
                    <div className="rounded-md border border-status-success-border/70 bg-status-success-bg/50 p-2">
                      <span className="block text-[11px] text-status-success">
                        Commission Credit
                      </span>
                      <span className="text-xs font-bold text-status-success tabular-nums">
                        -PKR{" "}
                        <span className="font-mono">
                          {Math.round(
                            safePricingBreakdown.commissionDeductionTotalPkr ?? 0
                          ).toLocaleString("en-PK")}
                        </span>
                      </span>
                    </div>
                    <div className="rounded-md border border-primary/25 bg-primary/5 p-2">
                      <span className="block text-[11px] text-muted-foreground">
                        Effective Net Cost
                      </span>
                      <span className="text-xs font-bold text-primary tabular-nums">
                        PKR{" "}
                        <span className="font-mono">
                          {Math.round(
                            safePricingBreakdown.effectiveNetTotalPkr ??
                              Math.max(
                                0,
                                (safePricingBreakdown.grossPayableTotalPkr ?? 0) -
                                  (safePricingBreakdown.commissionDeductionTotalPkr ??
                                    0)
                              )
                          ).toLocaleString("en-PK")}
                        </span>
                      </span>
                    </div>
                  </div>
                  {(safePricingBreakdown.grossPayablePerPaxPkr ||
                    safePricingBreakdown.commissionDeductionPerPaxPkr) && (
                    <p className="text-[11px] text-muted-foreground tabular-nums">
                      Per-pax portal invoice: PKR{" "}
                      <span className="font-mono font-semibold text-foreground">
                        {Math.round(
                          safePricingBreakdown.grossPayablePerPaxPkr ?? 0
                        ).toLocaleString("en-PK")}
                      </span>{" "}
                      gross less PKR{" "}
                      <span className="font-mono font-semibold text-status-success">
                        {Math.round(
                          safePricingBreakdown.commissionDeductionPerPaxPkr ?? 0
                        ).toLocaleString("en-PK")}
                      </span>{" "}
                      off-screen commission credit.
                    </p>
                  )}
                </div>
              )}

              <Field className="gap-1.5">
                <FieldLabel
                  htmlFor="booking-internal-admin-notes"
                  className="text-[11px] font-semibold text-foreground"
                >
                  Confidential Desk Notes (Super Admin Only)
                </FieldLabel>
                <Textarea
                  id="booking-internal-admin-notes"
                  rows={2}
                  value={internalAdminNotes}
                  onChange={(e) => setInternalAdminNotes(e.target.value)}
                  placeholder="PNR remarks, supplier confirmation code, or internal cost notes..."
                  className="bg-background text-xs"
                />
              </Field>
            </div>
          )}

          {showDriftInfoNotice && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-status-warning-border bg-status-warning-bg/70 p-3 text-xs text-status-warning">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Live Vendor Drift Detected</span>
                </span>
                {typeof effectiveDriftReport?.netDeltaPkr === "number" &&
                  effectiveDriftReport.netDeltaPkr !== 0 && (
                    <span className="font-bold tabular-nums">
                      Net Delta: {effectiveDriftReport.netDeltaPkr > 0 ? "+" : ""}
                      PKR{" "}
                      <span className="font-mono">
                        {effectiveDriftReport.netDeltaPkr.toLocaleString("en-PK")}
                      </span>
                    </span>
                  )}
              </div>
              <p className="text-[11px] text-status-warning">
                Saving non-approval edits is allowed. Select{" "}
                <strong className="font-semibold">Approved</strong> to review and
                confirm this live vendor drift before locking seats.
              </p>
            </div>
          )}

          {showDriftConfirmBlock && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-status-warning-border bg-status-warning-bg p-3.5 text-xs text-status-warning">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Live Vendor Drift Requires Approval Confirmation</span>
                </span>
                {typeof effectiveDriftReport?.netDeltaPkr === "number" &&
                  effectiveDriftReport.netDeltaPkr !== 0 && (
                    <span className="font-bold tabular-nums">
                      Net Delta: {effectiveDriftReport.netDeltaPkr > 0 ? "+" : ""}
                      PKR{" "}
                      <span className="font-mono">
                        {effectiveDriftReport.netDeltaPkr.toLocaleString("en-PK")}
                      </span>
                    </span>
                  )}
              </div>

              {serverDriftState?.message && (
                <p className="text-xs">{serverDriftState.message}</p>
              )}

              {effectiveDriftReport && effectiveDriftReport.issues.length > 0 && (
                <ul className="flex flex-col gap-1 border-t border-status-warning-border/60 pt-2">
                  {effectiveDriftReport.issues.map((issue, idx) => (
                    <li
                      key={`${issue.code}-${idx}`}
                      className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                    >
                      <span>{issue.message}</span>
                      <span className="font-mono text-xs font-semibold">
                        {issue.code}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <label
                htmlFor="booking-confirm-vendor-drift"
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-status-warning-border bg-card p-2.5 text-xs text-foreground"
              >
                <Checkbox
                  id="booking-confirm-vendor-drift"
                  checked={confirmVendorDrift}
                  onCheckedChange={(checked) =>
                    setConfirmVendorDrift(Boolean(checked))
                  }
                  className="mt-0.5"
                />
                <span>
                  <strong className="block font-semibold">
                    Confirm live vendor drift before approval
                  </strong>
                  <span className="text-muted-foreground">
                    Authorizes approving this booking despite the live cost, seat, or option changes above (logged in audit trail).
                  </span>
                </span>
              </label>
            </div>
          )}

          {/* FLOW-14: Active Supplier PNR Cancellation Confirmation Gate */}
          {showActivePnrCancelWarning && (
            <div
              role="alert"
              className="flex flex-col gap-2.5 rounded-xl border border-status-danger-border bg-status-danger-bg p-3.5 text-xs text-status-danger"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                  <span>Active Supplier PNR Cancellation Warning</span>
                </span>
                {visibleActiveSupplierPnr && (
                  <Badge
                    variant="outline"
                    className="border-status-danger-border bg-card text-xs font-bold text-status-danger"
                  >
                    PNR:{" "}
                    <span className="font-mono">{visibleActiveSupplierPnr}</span>
                  </Badge>
                )}
              </div>

              <p className="text-xs leading-relaxed">
                {serverPnrCancelState?.message ||
                  (isSuperAdmin
                    ? "Cancelling or rejecting releases local seat allocations only — it does NOT auto-cancel the upstream supplier portal PNR. Cancel/void the booking in the vendor portal first to avoid airline or hotel penalties."
                    : "An active supplier confirmation is recorded on this booking. Confirm that upstream cancellation has been coordinated with the operations desk before cancelling or rejecting.")}
              </p>

              <label
                htmlFor="booking-confirm-active-pnr-cancel"
                className="flex cursor-pointer items-start gap-2 rounded-lg border border-status-danger-border bg-card p-2.5 text-xs text-foreground"
              >
                <Checkbox
                  id="booking-confirm-active-pnr-cancel"
                  checked={confirmActiveSupplierPnrCancel}
                  onCheckedChange={(checked) =>
                    setConfirmActiveSupplierPnrCancel(Boolean(checked))
                  }
                  className="mt-0.5"
                />
                <span>
                  <strong className="block font-semibold">
                    Confirm cancellation despite active Supplier PNR
                  </strong>
                  <span className="text-muted-foreground">
                    I have verified upstream supplier cancellation/void handling
                    and authorize changing this booking to{" "}
                    <span className="font-semibold capitalize">
                      {targetStatus}
                    </span>
                    .
                  </span>
                </span>
              </label>
            </div>
          )}

          {pricingFeedback && (
            <Alert
              variant={pricingFeedback.tone === "error" ? "destructive" : "default"}
              className={`p-2.5 text-xs ${
                pricingFeedback.tone === "error"
                  ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                  : "border-status-success-border bg-status-success-bg text-status-success"
              }`}
            >
              {pricingFeedback.tone === "error" ? (
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              )}
              <AlertDescription className="text-xs text-current">
                {pricingFeedback.message}
              </AlertDescription>
            </Alert>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              disabled={savingPricing}
              onClick={() => handleSavePricing()}
              className="flex-1 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Save className="size-3.5" aria-hidden="true" />
              <span>{savingPricing ? "Saving..." : "Save Pricing & Stage"}</span>
            </Button>

            {application.status !== "approved" && (
              <Button
                type="button"
                variant="outline"
                disabled={savingPricing}
                onClick={() => handleSavePricing("approved")}
                className="border-status-success-border bg-status-success-bg text-xs font-semibold text-status-success hover:bg-status-success-bg/80"
              >
                <Check className="size-3.5" aria-hidden="true" />
                <span>Save &amp; Approve</span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 2. VERIFIED PAYMENTS LEDGER & RECEIPT ENTRY */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border bg-secondary/30 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 font-display text-base font-bold text-foreground">
                <Receipt className="size-4 text-primary" aria-hidden="true" />
                <span>Payments &amp; Bank Receipts Ledger</span>
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Append-only verified PKR payments against this booking.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-xs tabular-nums">
              <span className="font-mono">{paymentsHistory.length}</span>{" "}
              Entries
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4 pt-4">
          {paymentsHistory.length > 0 ? (
            <div className="flex flex-col gap-2">
              {paymentsHistory.map((p) => {
                const isVoided =
                  p.voidedAt !== null && p.voidedAt !== undefined
                const isRefund = p.entryType === "refund"
                const receiptUrl =
                  p.receiptProxyUrl ??
                  (p.receiptR2Key
                    ? toReceiptMediaProxyPath(p.receiptR2Key)
                    : null)

                return (
                  <div
                    key={p.id}
                    className={cn(
                      "flex flex-col gap-2 rounded-lg border p-3 text-xs",
                      isVoided
                        ? "border-border/80 bg-muted/40"
                        : isRefund
                          ? "border-status-warning-border bg-status-warning-bg/30"
                          : "border-border bg-background"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {isRefund && (
                          <span
                            className={cn(
                              "font-mono text-sm font-bold",
                              isVoided
                                ? "text-muted-foreground line-through"
                                : "text-status-danger"
                            )}
                          >
                            -
                          </span>
                        )}
                        <TabularPrice
                          amount={p.amountPkr}
                          className={cn(
                            "text-sm font-bold",
                            isVoided
                              ? "text-muted-foreground line-through"
                              : isRefund
                                ? "text-status-danger"
                                : "text-foreground"
                          )}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {isVoided ? (
                          <Badge
                            variant="outline"
                            className="border-border bg-secondary text-[11px] font-semibold text-muted-foreground"
                          >
                            Voided
                          </Badge>
                        ) : isRefund ? (
                          <Badge
                            variant="outline"
                            className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                          >
                            Refund
                          </Badge>
                        ) : p.verifiedAt ? (
                          <Badge
                            variant="outline"
                            className="border-status-success-border bg-status-success-bg text-[11px] font-semibold text-status-success"
                          >
                            Verified
                          </Badge>
                        ) : (
                          <>
                            <Badge
                              variant="outline"
                              className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                            >
                              Pending Verification
                            </Badge>
                            {isSuperAdmin && (
                              <Button
                                type="button"
                                size="xs"
                                disabled={verifyingPaymentId === p.id}
                                onClick={() => handleVerifyPayment(p.id)}
                                className="border border-status-info-border bg-status-info-bg text-[11px] font-semibold text-status-info hover:bg-status-info-bg/80"
                              >
                                <CheckCircle2
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                <span>
                                  {verifyingPaymentId === p.id
                                    ? "Verifying..."
                                    : "Verify Receipt"}
                                </span>
                              </Button>
                            )}
                          </>
                        )}

                        {!isVoided && isSuperAdmin && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setVoidingTargetId(
                                voidingTargetId === p.id ? null : p.id
                              )
                              setVoidReasonInput("")
                            }}
                            className="border-status-danger-border bg-card text-[11px] font-semibold text-status-danger hover:bg-status-danger-bg"
                          >
                            <Ban className="size-3" aria-hidden="true" />
                            <span>Void</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span>{PAYMENT_METHOD_LABELS[p.paymentMethod]}</span>
                      {p.bankReference && (
                        <span className="text-foreground">
                          Ref:{" "}
                          <span className="font-mono">{p.bankReference}</span>
                        </span>
                      )}
                      {receiptUrl && (
                        <a
                          href={receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded font-semibold text-primary underline underline-offset-2 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          <span>View Receipt</span>
                          <ExternalLink
                            className="size-3"
                            aria-hidden="true"
                          />
                        </a>
                      )}
                    </div>
                    {p.notes && (
                      <p className="text-[11px] text-muted-foreground">
                        {p.notes}
                      </p>
                    )}
                    {isVoided && p.voidReason && (
                      <p className="text-[11px] font-medium text-status-danger">
                        Void reason: {p.voidReason}
                      </p>
                    )}

                    {isSuperAdmin && !isVoided && voidingTargetId === p.id && (
                      <div className="mt-1 flex flex-col gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg/50 p-2.5">
                        <label
                          htmlFor={`void-reason-${p.id}`}
                          className="text-[11px] font-semibold text-status-danger"
                        >
                          Void Reason (Required, min 5 characters)
                        </label>
                        <Input
                          id={`void-reason-${p.id}`}
                          type="text"
                          value={voidReasonInput}
                          onChange={(e) => setVoidReasonInput(e.target.value)}
                          placeholder="e.g. Duplicate bank reference entered in error"
                          className="h-8 bg-background text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="xs"
                            disabled={submittingVoidId === p.id}
                            onClick={() => handleVoidPayment(p.id)}
                            className="bg-status-danger text-[11px] font-semibold text-primary-foreground hover:bg-status-danger/90"
                          >
                            {submittingVoidId === p.id
                              ? "Voiding..."
                              : "Confirm Void"}
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setVoidingTargetId(null)
                              setVoidReasonInput("")
                            }}
                            className="bg-card text-[11px]"
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-background p-4 text-center text-xs text-muted-foreground">
              No bank transfers or cash receipts recorded yet.
            </div>
          )}

          {/* Record Payment Form */}
          <form
            onSubmit={handleRecordPayment}
            className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/35 p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-foreground">
                Record New Payment Receipt
              </span>
              {!isSuperAdmin && (
                <span className="text-[11px] font-medium text-status-warning">
                  Requires Super Admin verification
                </span>
              )}
            </div>

            {isClosedBooking && (
              <p className="rounded-md border border-status-warning-border bg-status-warning-bg px-2.5 py-1.5 text-[11px] font-medium text-status-warning">
                Payments cannot be recorded on cancelled or rejected bookings.
              </p>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="payment-amount-pkr"
                  className="text-[11px] font-semibold text-foreground"
                >
                  Amount Received (PKR) *
                </label>
                <Input
                  id="payment-amount-pkr"
                  type="number"
                  min={1}
                  step={1}
                  value={paymentAmountInput}
                  onChange={(e) => setPaymentAmountInput(e.target.value)}
                  placeholder="e.g. 100000"
                  className="bg-background font-mono text-xs tabular-nums"
                />
              </div>

              <Field className="gap-1">
                <FieldLabel
                  htmlFor="payment-method-select"
                  className="text-[11px] font-semibold text-foreground"
                >
                  Payment Channel
                </FieldLabel>
                <NativeSelect
                  id="payment-method-select"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as PaymentHistoryRow["paymentMethod"]
                    )
                  }
                  className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
                >
                  <NativeSelectOption value="bank_transfer">
                    Bank Transfer (IBFT / Meezan)
                  </NativeSelectOption>
                  <NativeSelectOption value="cash_lahore_hq">
                    Cash at Lahore HQ
                  </NativeSelectOption>
                  <NativeSelectOption value="cheque_pay_order">
                    Cheque / Pay Order
                  </NativeSelectOption>
                  <NativeSelectOption value="online_gateway">
                    Online Gateway
                  </NativeSelectOption>
                  <NativeSelectOption value="other">
                    Other Method
                  </NativeSelectOption>
                </NativeSelect>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="payment-bank-ref"
                  className="text-[11px] font-semibold text-foreground"
                >
                  Bank TID / Receipt Ref
                </label>
                <Input
                  id="payment-bank-ref"
                  type="text"
                  value={bankReference}
                  onChange={(e) => setBankReference(e.target.value)}
                  placeholder="e.g. MZN-8841920"
                  className="bg-background font-mono text-xs"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="payment-receipt-upload"
                  className="text-[11px] font-semibold text-foreground"
                >
                  {requiresReceipt
                    ? "Upload Receipt Proof (Required) *"
                    : "Upload Receipt Proof (Optional for Cash)"}
                </label>
                <label
                  htmlFor="payment-receipt-upload"
                  className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary"
                >
                  <Upload className="size-3.5 text-primary" aria-hidden="true" />
                  <span>
                    {uploadingReceipt
                      ? "Uploading..."
                      : receiptR2Key
                        ? "Receipt Attached"
                        : "Select JPG/PNG/PDF"}
                  </span>
                </label>
                <input
                  id="payment-receipt-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleReceiptUpload}
                  className="sr-only"
                />
              </div>
            </div>

            {receiptR2Key && (
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="payment-receipt-r2-key"
                  className="text-[11px] font-semibold text-foreground"
                >
                  Private Receipt R2 Key
                </label>
                <Input
                  id="payment-receipt-r2-key"
                  type="text"
                  value={receiptR2Key}
                  onChange={(e) => setReceiptR2Key(e.target.value)}
                  className="bg-background font-mono text-[11px]"
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label
                htmlFor="payment-notes"
                className="text-[11px] font-semibold text-foreground"
              >
                Ledger Note
              </label>
              <Input
                id="payment-notes"
                type="text"
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder="e.g. Advance booking deposit verified by accounts"
                className="bg-background text-xs"
              />
            </div>

            {paymentFeedback && (
              <Alert
                variant={paymentFeedback.tone === "error" ? "destructive" : "default"}
                className={`p-2.5 text-xs ${
                  paymentFeedback.tone === "error"
                    ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                    : "border-status-success-border bg-status-success-bg text-status-success"
                }`}
              >
                {paymentFeedback.tone === "error" ? (
                  <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                )}
                <AlertDescription className="text-xs text-current">
                  {paymentFeedback.message}
                </AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              disabled={
                recordingPayment ||
                uploadingReceipt ||
                isClosedBooking ||
                currentTotalPkr <= 0 ||
                missingRequiredReceipt
              }
              className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Receipt className="size-3.5" aria-hidden="true" />
              <span>
                {recordingPayment
                  ? "Recording..."
                  : isSuperAdmin
                    ? "Record & Verify Payment"
                    : "Submit Payment for Verification"}
              </span>
            </Button>
          </form>

          {/* Collapsible Super Admin Refund Panel */}
          {isSuperAdmin && ledgerSummary.netVerifiedPaidPkr > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg/35 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <RotateCcw
                    className="size-3.5 text-status-warning"
                    aria-hidden="true"
                  />
                  <span>Customer Refund Entry (Super Admin Only)</span>
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setRefundPanelOpen((open) => !open)}
                  className="border-status-warning-border bg-card text-[11px] font-semibold text-status-warning hover:bg-secondary"
                >
                  <span>Record Refund</span>
                  {refundPanelOpen ? (
                    <ChevronUp className="size-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-3" aria-hidden="true" />
                  )}
                </Button>
              </div>

              {refundPanelOpen && (
                <form
                  onSubmit={handleRecordRefund}
                  className="flex flex-col gap-2.5 border-t border-status-warning-border/60 pt-2.5"
                >
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="refund-amount-pkr"
                        className="text-[11px] font-semibold text-foreground"
                      >
                        Refund Amount (PKR) *
                      </label>
                      <Input
                        id="refund-amount-pkr"
                        type="number"
                        min={1}
                        max={ledgerSummary.netVerifiedPaidPkr}
                        step={1}
                        value={refundAmountInput}
                        onChange={(e) => setRefundAmountInput(e.target.value)}
                        placeholder={`Max ${ledgerSummary.netVerifiedPaidPkr.toLocaleString("en-PK")}`}
                        className="bg-background font-mono text-xs tabular-nums"
                      />
                    </div>

                    <Field className="gap-1">
                      <FieldLabel
                        htmlFor="refund-method-select"
                        className="text-[11px] font-semibold text-foreground"
                      >
                        Refund Channel
                      </FieldLabel>
                      <NativeSelect
                        id="refund-method-select"
                        value={refundMethod}
                        onChange={(e) =>
                          setRefundMethod(
                            e.target.value as PaymentHistoryRow["paymentMethod"]
                          )
                        }
                        className="w-full [&_select]:h-9 [&_select]:bg-background [&_select]:text-xs"
                      >
                        <NativeSelectOption value="bank_transfer">
                          Bank Transfer (IBFT / Meezan)
                        </NativeSelectOption>
                        <NativeSelectOption value="cash_lahore_hq">
                          Cash at Lahore HQ
                        </NativeSelectOption>
                        <NativeSelectOption value="cheque_pay_order">
                          Cheque / Pay Order
                        </NativeSelectOption>
                        <NativeSelectOption value="online_gateway">
                          Online Gateway
                        </NativeSelectOption>
                        <NativeSelectOption value="other">
                          Other Method
                        </NativeSelectOption>
                      </NativeSelect>
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="refund-bank-ref"
                        className="text-[11px] font-semibold text-foreground"
                      >
                        Refund Bank Ref / Cheque #
                      </label>
                      <Input
                        id="refund-bank-ref"
                        type="text"
                        value={refundBankReference}
                        onChange={(e) => setRefundBankReference(e.target.value)}
                        placeholder="e.g. MZN-REF-1029"
                        className="bg-background font-mono text-xs"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="refund-receipt-upload"
                        className="text-[11px] font-semibold text-foreground"
                      >
                        Refund Proof (Optional Private R2)
                      </label>
                      <label
                        htmlFor="refund-receipt-upload"
                        className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground hover:bg-secondary"
                      >
                        <Upload
                          className="size-3.5 text-primary"
                          aria-hidden="true"
                        />
                        <span>
                          {uploadingRefundReceipt
                            ? "Uploading..."
                            : refundReceiptR2Key
                              ? "Refund Proof Attached"
                              : "Select JPG/PNG/PDF"}
                        </span>
                      </label>
                      <input
                        id="refund-receipt-upload"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={handleRefundReceiptUpload}
                        className="sr-only"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="refund-notes"
                      className="text-[11px] font-semibold text-foreground"
                    >
                      Refund Notes (Required, min 5 characters) *
                    </label>
                    <Input
                      id="refund-notes"
                      type="text"
                      value={refundNotes}
                      onChange={(e) => setRefundNotes(e.target.value)}
                      placeholder="e.g. Full refund disbursed after cancellation via IBFT"
                      className="bg-background text-xs"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={recordingRefund || uploadingRefundReceipt}
                    className="bg-status-warning text-xs font-semibold text-foreground hover:bg-status-warning/90"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>
                      {recordingRefund
                        ? "Recording Refund..."
                        : "Submit Refund Entry"}
                    </span>
                  </Button>
                </form>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. PILGRIM DISPATCH, VOUCHER GATE & DOCUMENT PORTAL */}
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border bg-secondary/30 pb-3">
          <CardTitle className="flex items-center gap-2 font-display text-base font-bold text-foreground">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            <span>Voucher Gate &amp; Pilgrim Dispatch</span>
          </CardTitle>
        </CardHeader>

        <CardContent className="flex flex-col gap-3.5 pt-4">
          {voucherGate.allowed ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-status-success-border bg-status-success-bg/70 p-3.5 text-xs text-status-success">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold">{voucherGate.paymentBanner}</span>
                  {voucherGate.earlyUnlockedOverride && (
                    <Badge
                      variant="outline"
                      className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                    >
                      Early-Release Override Active
                    </Badge>
                  )}
                </div>
                <span className="font-semibold tabular-nums">
                  Paid PKR{" "}
                  <span className="font-mono">
                    {voucherGate.verifiedAmountPaidPkr.toLocaleString("en-PK")}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  render={
                    <Link href={`/admin/applications/${application.id}/voucher`} />
                  }
                  nativeButton={false}
                >
                  <Printer className="size-3.5" aria-hidden="true" />
                  <span>Open &amp; Print Voucher</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={issuingVoucher}
                  onClick={handleIssueVoucherToken}
                  className="border-status-success-border bg-card text-xs font-semibold text-status-success hover:bg-secondary"
                >
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  <span>
                    {issuingVoucher
                      ? "Issuing..."
                      : issuedVoucherUrl
                        ? "Refresh QR Link"
                        : "Issue Public QR Link"}
                  </span>
                </Button>

                {issuedVoucherUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCopyVoucherUrl}
                    className="border-border bg-card text-xs text-foreground hover:bg-secondary"
                  >
                    {copiedVoucher ? (
                      <Check className="size-3.5 text-status-success" aria-hidden="true" />
                    ) : (
                      <Copy className="size-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedVoucher ? "Copied" : "Copy Public Voucher"}</span>
                  </Button>
                )}
              </div>

              {isSuperAdmin &&
                requiresPnrVoucherGate &&
                voucherGate.earlyUnlockedOverride && (
                  <div className="flex flex-col gap-2 border-t border-status-success-border/60 pt-2.5 text-foreground">
                    {localVoucherOverride?.reason && (
                      <p className="text-[11px] text-muted-foreground">
                        <strong className="text-foreground">
                          Override reason:
                        </strong>{" "}
                        {localVoucherOverride.reason}
                      </p>
                    )}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id="voucher-revoke-override-reason"
                        type="text"
                        value={overrideReasonInput}
                        onChange={(e) => setOverrideReasonInput(e.target.value)}
                        placeholder="Audit reason to revoke early-release (min 5 chars)"
                        className="h-8 flex-1 bg-card text-xs"
                      />
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={savingOverride}
                        onClick={() => handleToggleVoucherEarlyUnlock(false)}
                        className="border-status-warning-border bg-card text-xs font-semibold text-status-warning hover:bg-status-warning-bg"
                      >
                        <Lock className="size-3" aria-hidden="true" />
                        <span>
                          {savingOverride ? "Revoking..." : "Revoke Override"}
                        </span>
                      </Button>
                    </div>
                  </div>
                )}
            </div>
          ) : voucherGate.reason === "awaiting_supplier_issuance" ? (
            <div className="flex flex-col gap-3 rounded-xl border border-status-warning-border bg-status-warning-bg p-3.5 text-xs text-status-warning">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <span className="font-bold text-foreground">
                    QR Voucher held until Supplier PNR is saved
                  </span>
                  <span className="font-semibold text-status-warning">
                    {PREPAID_ISSUANCE_HOLD_HEADING}
                  </span>
                  <span className="text-muted-foreground">
                    Payment is verified, but this supplier allotment requires
                    saving the confirmed Supplier PNR before releasing the
                    pilgrim&apos;s QR Confirmation Voucher.
                  </span>
                </div>
              </div>

              {isSuperAdmin && (
                <div className="flex flex-col gap-2 rounded-lg border border-status-warning-border/70 bg-card p-3 text-foreground">
                  <Field className="gap-1">
                    <FieldLabel
                      htmlFor="voucher-early-unlock-reason"
                      className="text-[11px] font-semibold text-foreground"
                    >
                      Super Admin Early-Release QR Voucher Override (Audited)
                    </FieldLabel>
                    <Input
                      id="voucher-early-unlock-reason"
                      type="text"
                      value={overrideReasonInput}
                      onChange={(e) => setOverrideReasonInput(e.target.value)}
                      placeholder="Mandatory reason (min 5 chars), e.g. Bank wire cleared; PNR issuing shortly"
                      className="h-8 bg-background text-xs"
                    />
                  </Field>
                  <Button
                    type="button"
                    size="xs"
                    disabled={savingOverride}
                    onClick={() => handleToggleVoucherEarlyUnlock(true)}
                    className="w-fit bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    <span>
                      {savingOverride
                        ? "Releasing..."
                        : "Early-Release QR Voucher Override"}
                    </span>
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-gold-border bg-accent/60 p-3.5 text-xs text-gold-text">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <span className="font-bold text-foreground">
                  Confirmation Voucher Locked
                </span>
                <span>{voucherGate.message}</span>
              </div>
            </div>
          )}

          {overrideFeedback && (
            <Alert
              variant={
                overrideFeedback.tone === "error" ? "destructive" : "default"
              }
              className={`p-2.5 text-xs ${
                overrideFeedback.tone === "error"
                  ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                  : "border-status-success-border bg-status-success-bg text-status-success"
              }`}
            >
              {overrideFeedback.tone === "error" ? (
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              )}
              <AlertDescription className="text-xs text-current">
                {overrideFeedback.message}
              </AlertDescription>
            </Alert>
          )}

          {/* Direct WhatsApp + Email Summary */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background p-3.5">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="booking-summary-email"
                className="text-[11px] font-semibold text-foreground"
              >
                Pilgrim Email for Booking Summary
              </label>
              <div className="flex gap-2">
                <Input
                  id="booking-summary-email"
                  type="email"
                  value={recipientEmailOverride}
                  onChange={(e) => setRecipientEmailOverride(e.target.value)}
                  placeholder="pilgrim@example.com"
                  className="text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={sendingEmail || currentTotalPkr <= 0}
                  onClick={handleSendSummaryEmail}
                  className="shrink-0 text-xs font-semibold"
                >
                  <Mail className="size-3.5" aria-hidden="true" />
                  <span>{sendingEmail ? "Sending..." : "Email Summary"}</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {waUrl && (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-2 rounded-lg border border-status-success-border bg-status-success-bg px-3 py-1.5 text-xs font-semibold text-status-success hover:bg-status-success-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  <span>1-Click WhatsApp Summary</span>
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              )}

              {portalPath && (
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-9 border-gold-border text-xs font-semibold text-primary hover:bg-secondary"
                  render={<Link href={portalPath} target="_blank" />}
                  nativeButton={false}
                >
                  <FolderCheck className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Pilgrim Docs Portal</span>
                  <Send className="size-3" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>

          {dispatchFeedback && (
            <Alert
              variant={dispatchFeedback.tone === "error" ? "destructive" : "default"}
              className={`p-2.5 text-xs ${
                dispatchFeedback.tone === "error"
                  ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                  : "border-status-success-border bg-status-success-bg text-status-success"
              }`}
            >
              {dispatchFeedback.tone === "error" ? (
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              )}
              <AlertDescription className="text-xs text-current">
                {dispatchFeedback.message}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
