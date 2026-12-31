import { z } from "zod"

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format")

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: "Invalid ISO timestamp",
  })

const nonNegativeIntSchema = z.number().int().min(0).max(500_000_000)
const positiveIntSchema = z.number().int().min(1).max(500_000_000)

// ==========================================
// 1. CUSTOMERS CRM (`RT-09`)
// ==========================================

export const customerTypeInputSchema = z.enum([
  "individual",
  "family",
  "corporate",
  "sub_agent",
])

export const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(160),
  phone: z.string().trim().min(7).max(32),
  whatsapp: z.string().trim().max(32).optional().nullable(),
  secondaryPhones: z.array(z.string().trim().min(7).max(32)).max(10).optional(),
  email: z.string().trim().email().max(255).optional().nullable().or(z.literal("")),
  city: z.string().trim().max(120).optional().nullable(),
  country: z.string().trim().min(2).max(100).optional(),
  customerType: customerTypeInputSchema.default("individual"),
  preferredGatewayId: z.string().uuid().optional().nullable(),
  assignedStaffId: z.string().trim().min(1).max(128).optional().nullable(),
  notes: z.string().trim().max(2_000).optional().nullable(),
})

export const updateCustomerSchema = z.object({
  customerId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(160).optional(),
  phone: z.string().trim().min(7).max(32).optional(),
  whatsapp: z.string().trim().max(32).optional().nullable(),
  secondaryPhones: z.array(z.string().trim().min(7).max(32)).max(10).optional(),
  email: z.string().trim().email().max(255).optional().nullable().or(z.literal("")),
  city: z.string().trim().max(120).optional().nullable(),
  country: z.string().trim().min(2).max(100).optional(),
  customerType: customerTypeInputSchema.optional(),
  preferredGatewayId: z.string().uuid().optional().nullable(),
  assignedStaffId: z.string().trim().min(1).max(128).optional().nullable(),
  notes: z.string().trim().max(2_000).optional().nullable(),
})

export const mergeCustomersSchema = z
  .object({
    sourceCustomerId: z.string().uuid(),
    targetCustomerId: z.string().uuid(),
  })
  .refine((data) => data.sourceCustomerId !== data.targetCustomerId, {
    message: "Source and target customer records must be different.",
    path: ["targetCustomerId"],
  })

// ==========================================
// 2. CUSTOMER QUOTES & `D-10` ESTIMATES (`D-06`, `D-09`, `RT-16`)
// ==========================================

export const quoteSourceKindSchema = z.enum([
  "umrah_package",
  "group_ticket",
  "live_gds",
  "custom_mix",
  "hotels_only",
])

export const quoteRoomTierSchema = z.enum([
  "sharing",
  "quint",
  "quad",
  "triple",
  "double",
])

export const quoteRoomMixEntrySchema = z.object({
  roomTier: quoteRoomTierSchema,
  paxCount: z.number().int().min(1).max(100),
  roomCount: z.number().int().min(1).max(50).optional(),
})

export const d10RoomAllocationEntrySchema = z.object({
  roomKind: z.enum(["sharing_bed", "private_room"]),
  occupancy: z.number().int().min(1).max(8),
  roomCount: z.number().int().min(1).max(30),
})

export const d10CityStaySchema = z
  .object({
    city: z.enum(["makkah", "madinah"]),
    hotelId: z.string().uuid().optional().nullable(),
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    mealPlan: z
      .enum(["room_only", "breakfast", "half_board", "full_board"])
      .default("room_only"),
    roomAllocation: z.array(d10RoomAllocationEntrySchema).min(1).max(10).optional(),
    includePools: z.boolean().default(true),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    message: "Check-out date must be after check-in date.",
    path: ["checkOut"],
  })

export const d10TransportLegSchema = z.object({
  serviceKind: z
    .enum(["point_to_point", "roundtrip_circuit", "ziyarat_tour", "via_detour"])
    .default("point_to_point"),
  vehicleId: z.string().uuid(),
  bookingMode: z
    .enum(["private_vehicle", "shared_per_pax"])
    .default("private_vehicle"),
  targetDate: isoDateSchema,
  sectorId: z.string().uuid().optional().nullable(),
  routeCode: z.string().trim().max(64).optional().nullable(),
  originCity: z.string().trim().max(64).optional().nullable(),
  destinationCity: z.string().trim().max(64).optional().nullable(),
  vehicleCount: z.number().int().min(1).max(20).optional(),
  paxCount: z.number().int().min(1).max(100).optional(),
})

export const d10CustomQuoteEstimateSchema = z
  .object({
    cityStays: z.array(d10CityStaySchema).min(1).max(6),
    adults: z.number().int().min(1).max(60),
    children: z.number().int().min(0).max(40).default(0),
    childrenWithoutBed: z.number().int().min(0).max(40).default(0),
    infants: z.number().int().min(0).max(20).default(0),
    includeVisa: z.boolean().default(true),
    visaBundleType: z
      .enum(["visa_only", "visa_with_transport", "visa_with_accommodation"])
      .optional(),
    visaDurationBand: z
      .enum([
        "short_term_30d",
        "long_term_90d",
        "masar_10d",
        "masar_15d",
        "masar_21d",
        "masar_28d",
      ])
      .optional(),
    includeTransport: z.boolean().default(false),
    transportLegs: z.array(d10TransportLegSchema).max(12).optional(),
    ksaArrivalTime: z.string().trim().max(32).optional().nullable(),
    preferPrivateRooms: z.boolean().default(false),
    markupFixedPkr: nonNegativeIntSchema.optional(),
    markupPercent: z.number().finite().min(0).max(100).optional(),
  })
  .refine((data) => data.childrenWithoutBed <= data.children, {
    message: "Children without bed cannot exceed total children.",
    path: ["childrenWithoutBed"],
  })

export const createCustomerQuoteSchema = z
  .object({
    customerId: z.string().uuid(),
    title: z.string().trim().min(3).max(200),
    adults: z.number().int().min(1).max(60).default(1),
    children: z.number().int().min(0).max(40).default(0),
    childrenWithoutBed: z.number().int().min(0).max(40).default(0),
    infants: z.number().int().min(0).max(20).default(0),
    validUntil: isoDateTimeSchema.optional().nullable(),
    customerNotes: z.string().trim().max(2_000).optional().nullable(),
    internalNotes: z.string().trim().max(2_000).optional().nullable(),
  })
  .refine((data) => data.childrenWithoutBed <= data.children, {
    message: "Children without bed cannot exceed total children.",
    path: ["childrenWithoutBed"],
  })

export const addQuoteOptionSchema = z
  .object({
    quoteId: z.string().uuid(),
    label: z.string().trim().min(2).max(160),
    sourceKind: quoteSourceKindSchema,
    sourceRecordId: z.string().uuid().optional().nullable(),
    customD10Input: d10CustomQuoteEstimateSchema.optional().nullable(),
    primaryRoomTier: quoteRoomTierSchema.optional().nullable(),
    roomMix: z.array(quoteRoomMixEntrySchema).max(10).optional(),
    totalRetailPkr: nonNegativeIntSchema,
    isRecommended: z.boolean().default(false),
    allowManualUnpricedQuote: z.boolean().default(false),
    minMarginPkr: nonNegativeIntSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.sourceKind === "umrah_package" ||
        data.sourceKind === "group_ticket" ||
        data.sourceKind === "live_gds") &&
      !data.sourceRecordId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sourceRecordId"],
        message: `sourceRecordId is required for ${data.sourceKind} options.`,
      })
    }
    if (
      (data.sourceKind === "custom_mix" || data.sourceKind === "hotels_only") &&
      !data.customD10Input &&
      !data.allowManualUnpricedQuote
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customD10Input"],
        message:
          "Provide customD10Input to resolve server-side D-10 rates, or explicitly mark as manual unpriced.",
      })
    }
  })

export const updateQuoteOptionSchema = z.object({
  optionId: z.string().uuid(),
  label: z.string().trim().min(2).max(160).optional(),
  totalRetailPkr: nonNegativeIntSchema.optional(),
  isRecommended: z.boolean().optional(),
  minMarginPkr: nonNegativeIntSchema.optional(),
})

export const removeQuoteOptionSchema = z.object({
  optionId: z.string().uuid(),
})

export const approveQuoteDiscountSchema = z.object({
  quoteId: z.string().uuid(),
  approvalNote: z.string().trim().max(500).optional().nullable(),
})

export const sendCustomerQuoteSchema = z.object({
  quoteId: z.string().uuid(),
})

// ==========================================
// 3. FULFILLMENT LINES & SUPPLIER PAYABLES (`D-05`, `RT-03`, `SAER-WIN-07`)
// ==========================================

export const fulfillmentLineKindInputSchema = z.enum([
  "umrah_package",
  "flight_group",
  "flight_gds",
  "hotel_makkah",
  "hotel_madinah",
  "visa",
  "transport",
  "ziyarat",
])

export const seatFulfillmentModeInputSchema = z.enum([
  "held_allotment",
  "prepaid_unheld",
  "on_request",
])

export const paymentMethodInputSchema = z.enum([
  "bank_transfer",
  "cash_lahore_hq",
  "cheque_pay_order",
  "online_gateway",
  "other",
])

export const createFulfillmentLineSchema = z.object({
  applicationId: z.string().uuid(),
  supplierId: z.string().uuid(),
  lineKind: fulfillmentLineKindInputSchema,
  description: z.string().trim().min(2).max(300),
  supplierBookingRef: z.string().trim().max(128).optional().nullable(),
  seatFulfillmentMode: seatFulfillmentModeInputSchema.default("held_allotment"),
  holdExpiresAt: isoDateTimeSchema.optional().nullable(),
  currency: z.enum(["PKR", "SAR"]).default("PKR"),
  netPayableAmount: z.number().finite().min(0).max(500_000_000),
  roeAtBooking: z.number().finite().positive().max(1_000).default(1),
  quoteDriftPkr: z.number().int().min(-500_000_000).max(500_000_000).default(0),
  notes: z.string().trim().max(2_000).optional().nullable(),
})

export const updateFulfillmentLineSchema = z.object({
  lineId: z.string().uuid(),
  expectedVersion: z.number().int().min(1),
  description: z.string().trim().min(2).max(300).optional(),
  supplierBookingRef: z.string().trim().max(128).optional().nullable(),
  seatFulfillmentMode: seatFulfillmentModeInputSchema.optional(),
  holdExpiresAt: isoDateTimeSchema.optional().nullable(),
  currency: z.enum(["PKR", "SAR"]).optional(),
  netPayableAmount: z.number().finite().min(0).max(500_000_000).optional(),
  roeAtBooking: z.number().finite().positive().max(1_000).optional(),
  quoteDriftPkr: z.number().int().min(-500_000_000).max(500_000_000).optional(),
  supplierCancellationFeePkr: nonNegativeIntSchema.optional(),
  supplierRefundReceivedPkr: nonNegativeIntSchema.optional(),
  fxVariancePkr: z.number().int().min(-500_000_000).max(500_000_000).optional(),
  isCancelled: z.boolean().optional(),
  notes: z.string().trim().max(2_000).optional().nullable(),
})

export const supplierPaymentAllocationInputSchema = z.object({
  fulfillmentLineId: z.string().uuid(),
  allocatedPkr: positiveIntSchema,
})

export const recordSupplierPaymentSchema = z.object({
  supplierId: z.string().uuid(),
  entryType: z.enum(["payment", "refund", "credit_note"]).default("payment"),
  amountPkr: positiveIntSchema,
  paymentMethod: paymentMethodInputSchema.default("bank_transfer"),
  bankReference: z.string().trim().max(128).optional().nullable(),
  sourceFulfillmentLineId: z.string().uuid().optional().nullable(),
  receiptR2Key: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(2_000).optional().nullable(),
  allocations: z.array(supplierPaymentAllocationInputSchema).max(50).default([]),
  duplicateBankRefOverride: z.boolean().default(false),
})

export const allocateSupplierPaymentSchema = z.object({
  supplierPaymentId: z.string().uuid(),
  allocations: z.array(supplierPaymentAllocationInputSchema).min(1).max(50),
})

export const voidSupplierPaymentSchema = z.object({
  supplierPaymentId: z.string().uuid(),
  voidReason: z
    .string()
    .trim()
    .min(5, "Void reason must be at least 5 characters.")
    .max(1_000),
})

// ==========================================
// 4. TRAVELLER OPS & SCHEDULE ALERTS (`SAER-WIN-01`, `SAER-WIN-04`, `RT-14`)
// ==========================================

export const updateTravellerOpsSchema = z
  .object({
    travellerId: z.string().uuid(),
    fullName: z.string().trim().min(1).max(160).optional().nullable(),
    passportNumber: z.string().trim().max(32).optional().nullable(),
    passportExpiryDate: isoDateSchema.optional().nullable(),
    expiryOverrideByStaff: z.boolean().default(false),
    expiryOverrideReason: z.string().trim().max(500).optional().nullable(),
    travellerStatus: z
      .enum(["active", "cancelled", "replaced", "no_show"])
      .optional(),
    visaStatus: z.enum([
      "not_required",
      "pending_docs",
      "submitted_mofa",
      "approved",
      "rejected",
    ]),
    eVisaNumber: z.string().trim().max(64).optional().nullable(),
    eTicketNumber: z.string().trim().max(64).optional().nullable(),
    roomGroupLabel: z.string().trim().max(64).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (
      data.expiryOverrideByStaff &&
      (!data.expiryOverrideReason || data.expiryOverrideReason.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expiryOverrideReason"],
        message:
          "Override reason is required when approving a passport under 180 days validity.",
      })
    }
  })

export const acknowledgeScheduleAlertSchema = z.object({
  alertId: z.string().uuid(),
  markCustomersNotified: z.boolean().default(false),
})

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>
export type MergeCustomersInput = z.infer<typeof mergeCustomersSchema>
export type D10CustomQuoteEstimateInput = z.infer<typeof d10CustomQuoteEstimateSchema>
export type CreateCustomerQuoteInput = z.infer<typeof createCustomerQuoteSchema>
export type AddQuoteOptionInput = z.infer<typeof addQuoteOptionSchema>
export type UpdateQuoteOptionInput = z.infer<typeof updateQuoteOptionSchema>
export type ApproveQuoteDiscountInput = z.infer<typeof approveQuoteDiscountSchema>
export type CreateFulfillmentLineInput = z.infer<typeof createFulfillmentLineSchema>
export type UpdateFulfillmentLineInput = z.infer<typeof updateFulfillmentLineSchema>
export type RecordSupplierPaymentInput = z.infer<typeof recordSupplierPaymentSchema>
export type AllocateSupplierPaymentInput = z.infer<typeof allocateSupplierPaymentSchema>
export type VoidSupplierPaymentInput = z.infer<typeof voidSupplierPaymentSchema>
export type UpdateTravellerOpsInput = z.infer<typeof updateTravellerOpsSchema>
export type AcknowledgeScheduleAlertInput = z.infer<typeof acknowledgeScheduleAlertSchema>
