import {
  computeDeterministicPaymentStatus,
  isVoucherPaymentUnlocked,
} from "@/lib/domain/payment-ledger"

export type VoucherBannerLabel =
  | "PAID IN FULL"
  | "DEPOSIT VERIFIED — BALANCE DUE"

export const PREPAID_ISSUANCE_HOLD_HEADING =
  "Approved · Confirming Airline & Hotel Issuance"

export const PREPAID_ISSUANCE_HOLD_MESSAGE =
  "Your booking is approved and payment has been verified. Our Askari 10, Lahore Cantt ticketing desk is confirming supplier airline & hotel issuance before releasing your QR Confirmation Voucher."

export function requiresSupplierPnrVoucherGate(params: {
  seatFulfillmentMode?: "held_allotment" | "prepaid_unheld" | "on_request" | null
  bankSettlementReady?: boolean | null
}): boolean {
  return (
    params.seatFulfillmentMode === "prepaid_unheld" ||
    params.bankSettlementReady === false
  )
}

export type AdminVoucherGateEvaluation =
  | {
      allowed: true
      effectivePaymentStatus: "deposit_paid" | "paid_in_full"
      paymentBanner: VoucherBannerLabel
      grandTotalPkr: number
      verifiedAmountPaidPkr: number
      balanceDuePkr: number
      earlyUnlockedOverride?: boolean
    }
  | {
      allowed: false
      reason:
        | "unapproved_status"
        | "missing_quote"
        | "awaiting_verified_deposit"
        | "awaiting_supplier_issuance"
      message: string
    }

/**
 * Evaluates whether an application dossier is eligible to display/print an
 * Official Confirmation Voucher (`T-023`, `OD-04`, `OD-12`, `AUD-05a`, `Spec 0069 FLOW-14`):
 * - Strictly requires `applicationStatus === "approved"` AND
 *   `effectivePaymentStatus IN ("deposit_paid", "paid_in_full")` with positive verified payment.
 * - Zero-deposit bookings (`depositRequiredPkr === 0`) require `paid_in_full`.
 * - For `prepaid_unheld` or `bankSettlementReady === false` suppliers, holds the voucher behind
 *   `"awaiting_supplier_issuance"` until `supplierPnr` is saved OR `super_admin` enables an
 *   audited `voucherEarlyUnlocked` override. Normal `held_allotment` / `on_request` bookings
 *   behave identically to baseline.
 */
export function evaluateAdminVoucherGate(params: {
  applicationStatus: string
  agreedTotalPkr?: number | null
  depositRequiredPkr?: number | null
  amountPaidPkr?: number | null
  paymentStatus?: string | null
  /** Legacy field aliases preserved for seamless caller compatibility */
  quoteGrandTotalPkr?: number | null
  quoteDepositRequiredPkr?: number | null
  quoteAmountPaidPkr?: number | null
  quotePaymentStatus?: string | null
  verifiedPaymentsSumPkr?: number | null
  seatFulfillmentMode?: "held_allotment" | "prepaid_unheld" | "on_request" | null
  bankSettlementReady?: boolean | null
  supplierPnr?: string | null
  voucherEarlyUnlocked?: boolean | null
}): AdminVoucherGateEvaluation {
  if (params.applicationStatus !== "approved") {
    return {
      allowed: false,
      reason: "unapproved_status",
      message: `Confirmation vouchers can only be issued for Approved bookings (current status: "${params.applicationStatus.replace(/_/g, " ")}").`,
    }
  }

  const grandTotalPkr = Math.max(
    0,
    Math.floor(params.agreedTotalPkr ?? params.quoteGrandTotalPkr ?? 0)
  )
  if (grandTotalPkr <= 0) {
    return {
      allowed: false,
      reason: "missing_quote",
      message:
        "Confirmation vouchers require a confirmed agreed booking total in PKR.",
    }
  }

  const depositRequiredPkr = Math.max(
    0,
    Math.floor(params.depositRequiredPkr ?? params.quoteDepositRequiredPkr ?? 0)
  )

  const rawVerifiedPaid =
    typeof params.verifiedPaymentsSumPkr === "number"
      ? Math.max(
          0,
          Math.floor(
            Number.isFinite(params.verifiedPaymentsSumPkr)
              ? params.verifiedPaymentsSumPkr
              : 0
          )
        )
      : Math.max(
          0,
          Math.floor(params.amountPaidPkr ?? params.quoteAmountPaidPkr ?? 0)
        )

  const paymentStatusInput =
    params.paymentStatus ?? params.quotePaymentStatus ?? null

  const effectivePaymentStatus =
    paymentStatusInput === "refund_pending" || paymentStatusInput === "refunded"
      ? paymentStatusInput
      : computeDeterministicPaymentStatus({
          agreedTotalPkr: grandTotalPkr,
          depositRequiredPkr,
          netVerifiedPaidPkr: rawVerifiedPaid,
          applicationStatus: params.applicationStatus,
        })

  const unlocked = isVoucherPaymentUnlocked({
    applicationStatus: params.applicationStatus,
    agreedTotalPkr: grandTotalPkr,
    netVerifiedPaidPkr: rawVerifiedPaid,
    paymentStatus: effectivePaymentStatus,
  })

  const verifiedAmountPaidPkr = Math.min(grandTotalPkr, rawVerifiedPaid)

  if (!unlocked) {
    let message: string
    if (
      effectivePaymentStatus === "refund_pending" ||
      effectivePaymentStatus === "refunded"
    ) {
      message =
        "Confirmation vouchers are locked while this booking is marked for refund or refunded."
    } else if (
      depositRequiredPkr === 0 &&
      rawVerifiedPaid > 0 &&
      rawVerifiedPaid < grandTotalPkr
    ) {
      message = `Zero-deposit bookings require full settlement of PKR ${grandTotalPkr.toLocaleString("en-PK")} before issuing a Confirmation Voucher (currently verified: PKR ${verifiedAmountPaidPkr.toLocaleString("en-PK")}).`
    } else if (depositRequiredPkr > 0) {
      message = `Awaiting verified deposit of at least PKR ${depositRequiredPkr.toLocaleString("en-PK")} (currently verified: PKR ${verifiedAmountPaidPkr.toLocaleString("en-PK")}).`
    } else {
      message =
        "Awaiting verified deposit or full settlement in the payment ledger before issuing a Confirmation Voucher."
    }

    return {
      allowed: false,
      reason: "awaiting_verified_deposit",
      message,
    }
  }

  const requiresPnrGate = requiresSupplierPnrVoucherGate({
    seatFulfillmentMode: params.seatFulfillmentMode,
    bankSettlementReady: params.bankSettlementReady,
  })
  const hasSupplierPnr =
    typeof params.supplierPnr === "string" && params.supplierPnr.trim().length > 0
  const hasEarlyUnlock = params.voucherEarlyUnlocked === true

  if (requiresPnrGate && !hasSupplierPnr && !hasEarlyUnlock) {
    return {
      allowed: false,
      reason: "awaiting_supplier_issuance",
      message: `${PREPAID_ISSUANCE_HOLD_HEADING} — QR Confirmation Voucher is held until Supplier PNR is saved (or Super Admin enables Early-Unlock override).`,
    }
  }

  const effectiveStatusTyped: "deposit_paid" | "paid_in_full" =
    effectivePaymentStatus === "paid_in_full" ? "paid_in_full" : "deposit_paid"
  const balanceDuePkr = Math.max(0, grandTotalPkr - verifiedAmountPaidPkr)
  const paymentBanner: VoucherBannerLabel =
    effectiveStatusTyped === "paid_in_full" && balanceDuePkr === 0
      ? "PAID IN FULL"
      : "DEPOSIT VERIFIED — BALANCE DUE"

  return {
    allowed: true,
    effectivePaymentStatus: effectiveStatusTyped,
    paymentBanner,
    grandTotalPkr,
    verifiedAmountPaidPkr,
    balanceDuePkr,
    ...(requiresPnrGate && !hasSupplierPnr && hasEarlyUnlock
      ? { earlyUnlockedOverride: true }
      : {}),
  }
}

/**
 * Pure helper computing initial `BookingPricingAndPaymentCard` pillar totals so `group_booking`
 * package totals (`grandTotalPkr > 0` with `0` across individual pillars) are never zeroed (`T-022`).
 */
export function deriveInitialWorksheetPillars(params: {
  source?: string
  includeVisa: boolean
  includeFlights: boolean
  calculatedVisaTotalPkr?: number | null
  initialQuote?: {
    visaTotalPkr: number
    flightsTotalPkr: number
    makkahHotelTotalPkr: number
    madinahHotelTotalPkr: number
    transportTotalPkr: number
    ziyaratTotalPkr: number
    discountPkr: number
    grandTotalPkr: number
  } | null
}): {
  visaTotalPkr: number
  flightsTotalPkr: number
  makkahHotelTotalPkr: number
  madinahHotelTotalPkr: number
  transportTotalPkr: number
  ziyaratTotalPkr: number
  discountPkr: number
} {
  const q = params.initialQuote
  if (!q) {
    return {
      visaTotalPkr: params.calculatedVisaTotalPkr || 0,
      flightsTotalPkr: 0,
      makkahHotelTotalPkr: 0,
      madinahHotelTotalPkr: 0,
      transportTotalPkr: 0,
      ziyaratTotalPkr: 0,
      discountPkr: 0,
    }
  }

  const existingPillarSum =
    (q.visaTotalPkr || 0) +
    (q.flightsTotalPkr || 0) +
    (q.makkahHotelTotalPkr || 0) +
    (q.madinahHotelTotalPkr || 0) +
    (q.transportTotalPkr || 0) +
    (q.ziyaratTotalPkr || 0)

  if (existingPillarSum === 0 && q.grandTotalPkr > 0) {
    const targetSubtotal = q.grandTotalPkr + (q.discountPkr || 0)
    const visaPortion = params.includeVisa
      ? Math.min(targetSubtotal, Math.max(0, params.calculatedVisaTotalPkr || 0))
      : 0
    const remainder = Math.max(0, targetSubtotal - visaPortion)

    return {
      visaTotalPkr: visaPortion,
      flightsTotalPkr: params.includeFlights ? remainder : 0,
      makkahHotelTotalPkr: params.includeFlights ? 0 : remainder,
      madinahHotelTotalPkr: 0,
      transportTotalPkr: 0,
      ziyaratTotalPkr: 0,
      discountPkr: q.discountPkr || 0,
    }
  }

  return {
    visaTotalPkr: q.visaTotalPkr || 0,
    flightsTotalPkr: q.flightsTotalPkr || 0,
    makkahHotelTotalPkr: q.makkahHotelTotalPkr || 0,
    madinahHotelTotalPkr: q.madinahHotelTotalPkr || 0,
    transportTotalPkr: q.transportTotalPkr || 0,
    ziyaratTotalPkr: q.ziyaratTotalPkr || 0,
    discountPkr: q.discountPkr || 0,
  }
}
