import { z } from "zod"

export const QUOTE_PAYMENT_STATUSES = [
  "unpaid",
  "deposit_paid",
  "partially_paid",
  "paid_in_full",
  "refund_pending",
  "refunded",
] as const

export type QuotePaymentStatus = (typeof QUOTE_PAYMENT_STATUSES)[number]

export const quotePaymentStatusSchema = z.enum(QUOTE_PAYMENT_STATUSES)

/**
 * Runtime-validates all 6 canonical `QuotePaymentStatus` values (`unpaid`, `deposit_paid`,
 * `partially_paid`, `paid_in_full`, `refund_pending`, `refunded`) matching Drizzle's
 * `paymentStatusEnum` column type (`T-050`, `OD-12`, `Spec 0035`).
 */
export const drizzleCompatiblePaymentStatusField =
  quotePaymentStatusSchema.default("unpaid")

export const APPLICATION_PIPELINE_STATUSES = [
  "pending_quote",
  "quoted",
  "revision_requested",
  "approved",
  "rejected",
  "cancelled",
] as const

export type ApplicationPipelineStatus =
  (typeof APPLICATION_PIPELINE_STATUSES)[number]

const drizzleCompatibleAppStatusField = z.enum(APPLICATION_PIPELINE_STATUSES)

const MAX_DIRECT_BOOKING_PKR = 500_000_000

export const saveDirectBookingPricingSchema = z
  .object({
    applicationId: z.string().uuid("Invalid application ID"),
    agreedTotalPkr: z
      .number()
      .int()
      .min(0, "Agreed total cannot be negative")
      .max(MAX_DIRECT_BOOKING_PKR),
    depositRequiredPkr: z
      .number()
      .int()
      .min(0, "Deposit required cannot be negative")
      .max(MAX_DIRECT_BOOKING_PKR)
      .default(0)
      .optional(),
    customerPriceNotes: z.string().trim().max(2000).optional().nullable(),
    internalAdminNotes: z.string().trim().max(2000).optional().nullable(),
    supplierId: z.string().uuid().optional().nullable().or(z.literal("")),
    supplierNetCostPkr: z
      .number()
      .int()
      .min(0, "Supplier net cost cannot be negative")
      .max(MAX_DIRECT_BOOKING_PKR)
      .default(0)
      .optional(),
    /** Super-admin override flag required when quoting below B2B `supplierNetCostPkr` (`T-050`) */
    allowBelowNetCost: z.boolean().default(false).optional(),
    /** Super-admin confirmation flag required when approving despite live vendor drift (`Spec 0067`) */
    confirmVendorDrift: z.boolean().default(false).optional(),
    /** Explicit confirmation flag required when cancelling/rejecting an application with an active supplier PNR (`Spec 0069 FLOW-14`) */
    confirmActiveSupplierPnrCancel: z.boolean().default(false).optional(),
    /** Upstream supplier PNR / booking locator (`super_admin` only, `Spec 0067`) */
    supplierPnr: z.string().trim().max(64).optional().nullable(),
    targetStatus: drizzleCompatibleAppStatusField.optional(),
  })
  .superRefine((data, ctx) => {
    const netCostPkr = data.supplierNetCostPkr ?? 0
    if (netCostPkr > 0 && !data.allowBelowNetCost && data.agreedTotalPkr < netCostPkr) {
      ctx.addIssue({
        code: "custom",
        path: ["supplierNetCostPkr"],
        message: `Agreed total (PKR ${data.agreedTotalPkr.toLocaleString()}) cannot be below supplier net cost (PKR ${netCostPkr.toLocaleString()}) without super_admin override (allowBelowNetCost)`,
      })
    }

    const depositRequired = data.depositRequiredPkr ?? 0
    if (data.agreedTotalPkr > 0 && depositRequired > data.agreedTotalPkr) {
      ctx.addIssue({
        code: "custom",
        path: ["depositRequiredPkr"],
        message: "Deposit required cannot exceed agreed package total",
      })
    }
  })

export const applicationStatusUpdateSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  status: drizzleCompatibleAppStatusField,
  assignedStaffUserId: z.string().trim().max(128).optional(),
  confirmVendorDrift: z.boolean().default(false).optional(),
  confirmActiveSupplierPnrCancel: z.boolean().default(false).optional(),
})

export const recordApplicationPaymentSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  amountPkr: z
    .number()
    .int()
    .min(1, "Payment amount must be greater than PKR 0")
    .max(MAX_DIRECT_BOOKING_PKR),
  paymentMethod: z
    .enum([
      "bank_transfer",
      "cash_lahore_hq",
      "cheque_pay_order",
      "online_gateway",
      "other",
    ])
    .default("bank_transfer"),
  bankReference: z.string().trim().max(128).optional().nullable(),
  receiptR2Key: z.string().trim().max(512).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
})

export const verifyApplicationPaymentSchema = z.object({
  paymentId: z.string().uuid("Invalid payment ID"),
  applicationId: z.string().uuid("Invalid application ID"),
})

export type SaveDirectBookingPricingInput = z.infer<
  typeof saveDirectBookingPricingSchema
>
export type SaveDirectBookingPricingInputRaw = z.input<
  typeof saveDirectBookingPricingSchema
>
export type ApplicationStatusUpdateInput = z.infer<
  typeof applicationStatusUpdateSchema
>
export type RecordApplicationPaymentInput = z.infer<
  typeof recordApplicationPaymentSchema
>
export type VerifyApplicationPaymentInput = z.infer<
  typeof verifyApplicationPaymentSchema
>
