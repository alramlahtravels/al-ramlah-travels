import { z } from "zod"
import { supplyRoleByVerticalJsonSchema } from "@/db/schema/jsonb-parsers"

export const KSA_VAT_MUNI_TAX_MULTIPLIER = 1.2075
export const MIN_UMRAH_RETAIL_PRICE_PKR = 5_000
export const MAX_UMRAH_RETAIL_PRICE_PKR = 50_000_000
export const MAX_VISA_ACTIVE_PKR = 200_000
export const MAX_VISA_ACTIVE_SAR = 2_500

const isoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format.")

const isoDateTimeSchema = z
  .string()
  .trim()
  .datetime({ offset: true, message: "Must be a valid ISO-8601 timestamp." })

const hhMmTimeSchema = z
  .string()
  .trim()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Time must use 24-hour HH:MM format.")

const retailTierPriceSchema = z
  .number()
  .int("Price must be a whole PKR amount.")
  .max(MAX_UMRAH_RETAIL_PRICE_PKR, "Price exceeds maximum allowed PKR limit.")
  .refine(
    (val) => val === 0 || val >= MIN_UMRAH_RETAIL_PRICE_PKR,
    "Price must be 0 (On Request), empty (Not Offered), or at least PKR 5,000."
  )
  .nullable()
  .optional()

const optionalPositiveNumericSchema = z
  .number()
  .finite("Must be a valid finite number.")
  .positive("Must be greater than 0.")
  .max(99_999_999)
  .nullable()
  .optional()

const optionalNonNegativeNumericSchema = z
  .number()
  .finite("Must be a valid finite number.")
  .min(0, "Cannot be negative.")
  .max(99_999_999)
  .nullable()
  .optional()

const optionalIsoDateSchema = isoDateSchema.nullable().optional()

const optionalQuarantineReasonSchema = z
  .string()
  .trim()
  .max(300, "Reason must be 300 characters or fewer.")
  .nullable()
  .optional()

function hasValidDatedSlab(
  dateScope: "dated_slab" | "unbounded_base",
  validFrom: string | null | undefined,
  validUntil: string | null | undefined,
  ctx: z.RefinementCtx
): void {
  if (dateScope !== "dated_slab") {
    return
  }
  if (!validFrom) {
    ctx.addIssue({
      code: "custom",
      path: ["validFrom"],
      message: "Valid-from date is required for dated rate slabs.",
    })
  }
  if (!validUntil) {
    ctx.addIssue({
      code: "custom",
      path: ["validUntil"],
      message: "Valid-until date is required for dated rate slabs.",
    })
  }
  if (validFrom && validUntil && validUntil < validFrom) {
    ctx.addIssue({
      code: "custom",
      path: ["validUntil"],
      message: "Valid-until date must be on or after valid-from date.",
    })
  }
}

// ==========================================
// 1. SHARED ENUM SCHEMAS (MATCHING PG `shared-enums.ts`)
// ==========================================

export const hygieneStatusInputSchema = z.enum([
  "active",
  "quarantined",
  "ignored",
])

export const hotelTaxModeInputSchema = z.enum([
  "inclusive",
  "exclusive_ksa_vat_muni",
])

export const rateCurrencyInputSchema = z.enum(["PKR", "SAR"])

export const dateScopeInputSchema = z.enum(["dated_slab", "unbounded_base"])

export const mealPlanInputSchema = z.enum([
  "room_only",
  "breakfast",
  "half_board",
  "full_board",
])

export const markupModeInputSchema = z.enum(["fixed_pkr", "percent"])

export function resolveHotelTaxMultiplier(
  taxMode: z.infer<typeof hotelTaxModeInputSchema>,
  taxMultiplier?: number | null
): number {
  if (
    typeof taxMultiplier === "number" &&
    Number.isFinite(taxMultiplier) &&
    taxMultiplier > 0
  ) {
    return Number(taxMultiplier.toFixed(4))
  }
  return taxMode === "exclusive_ksa_vat_muni" ? KSA_VAT_MUNI_TAX_MULTIPLIER : 1
}

// ==========================================
// 2. INVENTORY & FLASH DEAL SCHEMAS (`UX-RT-04`, `SAER-WIN-06`, `P-10`)
// ==========================================

export const loadFlightGroupOptionsSchema = z.object({
  flightGroupId: z.string().uuid(),
})

export const togglePackageOptionPublishSchema = z.object({
  optionId: z.string().uuid(),
  isPublished: z.boolean(),
  isFeatured: z.boolean().optional(),
})

export const updatePackageOptionFlashDealSchema = z.object({
  optionId: z.string().uuid(),
  promoDiscountPkr: z
    .number()
    .int("Discount must be a whole PKR amount.")
    .min(0, "Discount cannot be negative.")
    .max(500_000, "Discount cannot exceed PKR 500,000.")
    .nullable(),
  promoEndsAtIso: isoDateTimeSchema.nullable().optional(),
})

export const overridePackageOptionPricesSchema = z.object({
  optionId: z.string().uuid(),
  lockRetailPrices: z.boolean(),
  sharingPkr: retailTierPriceSchema,
  quintPkr: retailTierPriceSchema,
  quadPkr: retailTierPriceSchema,
  triplePkr: retailTierPriceSchema,
  doublePkr: retailTierPriceSchema,
  cwbPkr: retailTierPriceSchema,
  infantPkr: retailTierPriceSchema,
})

export const updateGroupTicketFlashDealSchema = z.object({
  ticketId: z.string().uuid(),
  isPublished: z.boolean().optional(),
  promoDiscountPkr: z
    .number()
    .int("Discount must be a whole PKR amount.")
    .min(0, "Discount cannot be negative.")
    .max(200_000, "Discount cannot exceed PKR 200,000.")
    .nullable()
    .optional(),
  promoEndsAtIso: isoDateTimeSchema.nullable().optional(),
})

// ==========================================
// 3. `D-10` RATE CARD SCHEMAS (`RT-01`, `RT-18`, TFC VISA TYPO CAP)
// ==========================================

export const upsertHotelRateCardSchema = z
  .object({
    id: z.string().uuid().optional(),
    supplierId: z.string().uuid(),
    city: z.enum(["makkah", "madinah"]),
    propertyGuarantee: z.enum(["exact", "or_similar_pool"]).default("exact"),
    hotelId: z.string().uuid().nullable().optional(),
    poolLabel: z.string().trim().max(240).nullable().optional(),
    zoneDistanceMaxMeters: z
      .number()
      .int()
      .positive("Zone distance must be greater than 0 meters.")
      .max(50_000)
      .nullable()
      .optional(),
    vendorRateRef: z.string().trim().min(1).max(160),
    vendorRoomLabel: z.string().trim().max(200).nullable().optional(),
    roomKind: z.enum(["sharing_bed", "private_room"]),
    minOccupancy: z.number().int().min(1).max(8).default(1),
    maxOccupancy: z.number().int().min(1).max(8).default(1),
    pricingBasis: z.enum(["per_room_night", "per_bed_night"]),
    mealPlan: mealPlanInputSchema.default("room_only"),
    currency: rateCurrencyInputSchema,
    vendorPayableAmount: z
      .number()
      .finite("Payable amount must be a valid number.")
      .positive("Payable amount must be greater than 0.")
      .max(99_999_999),
    taxMode: hotelTaxModeInputSchema.default("inclusive"),
    taxMultiplier: z
      .number()
      .finite("Tax multiplier must be a valid number.")
      .positive("Tax multiplier must be greater than 0.")
      .max(5)
      .optional(),
    vendorRoePkrPerSar: optionalPositiveNumericSchema,
    dateScope: dateScopeInputSchema.default("dated_slab"),
    validFrom: optionalIsoDateSchema,
    validUntil: optionalIsoDateSchema,
    weekdayMask: z.number().int().min(1).max(127).default(127),
    isPeakOverride: z.boolean().default(false),
    hygieneStatus: hygieneStatusInputSchema.default("active"),
    quarantineReason: optionalQuarantineReasonSchema,
  })
  .superRefine((data, ctx) => {
    // RT-01: exact requires hotelId; or_similar_pool requires non-empty poolLabel
    if (data.propertyGuarantee === "exact" && !data.hotelId) {
      ctx.addIssue({
        code: "custom",
        path: ["hotelId"],
        message: "Exact hotel rate cards require a canonical hotelId (RT-01).",
      })
    }
    if (
      data.propertyGuarantee === "or_similar_pool" &&
      (!data.poolLabel || data.poolLabel.trim().length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["poolLabel"],
        message:
          "Or-similar pool rate cards require a non-empty pool label (RT-01).",
      })
    }
    if (data.maxOccupancy < data.minOccupancy) {
      ctx.addIssue({
        code: "custom",
        path: ["maxOccupancy"],
        message: "Maximum occupancy must be >= minimum occupancy.",
      })
    }
    hasValidDatedSlab(data.dateScope, data.validFrom, data.validUntil, ctx)
  })
  .transform((data) => ({
    ...data,
    taxMultiplier: resolveHotelTaxMultiplier(data.taxMode, data.taxMultiplier),
  }))

export const upsertVisaRateCardSchema = z
  .object({
    id: z.string().uuid().optional(),
    supplierId: z.string().uuid(),
    vendorRateRef: z.string().trim().min(1).max(160),
    visaBundleType: z
      .enum(["visa_only", "visa_with_transport", "visa_with_accommodation"])
      .default("visa_only"),
    durationBand: z.enum([
      "short_term_30d",
      "long_term_90d",
      "masar_10d",
      "masar_15d",
      "masar_21d",
      "masar_28d",
    ]),
    currency: rateCurrencyInputSchema,
    adultPayable: z
      .number()
      .finite("Adult payable must be a valid number.")
      .min(0, "Adult payable cannot be negative.")
      .max(99_999_999),
    childPayable: optionalNonNegativeNumericSchema,
    infantPayable: optionalNonNegativeNumericSchema,
    vendorRoePkrPerSar: optionalPositiveNumericSchema,
    retailStandalonePkr: z
      .number()
      .int("Retail price must be a whole PKR amount.")
      .min(0, "Retail price cannot be negative.")
      .max(MAX_UMRAH_RETAIL_PRICE_PKR)
      .nullable()
      .optional(),
    dateScope: dateScopeInputSchema.default("unbounded_base"),
    validFrom: optionalIsoDateSchema,
    validUntil: optionalIsoDateSchema,
    isPeakOverride: z.boolean().default(false),
    hygieneStatus: hygieneStatusInputSchema.default("active"),
    quarantineReason: optionalQuarantineReasonSchema,
  })
  .superRefine((data, ctx) => {
    hasValidDatedSlab(data.dateScope, data.validFrom, data.validUntil, ctx)
    if (data.hygieneStatus !== "active") {
      return
    }
    const maxAllowed =
      data.currency === "SAR" ? MAX_VISA_ACTIVE_SAR : MAX_VISA_ACTIVE_PKR
    const label = data.currency === "SAR" ? "SAR 2,500" : "PKR 200,000"
    const checks: ReadonlyArray<
      readonly ["adultPayable" | "childPayable" | "infantPayable", number | null | undefined]
    > = [
      ["adultPayable", data.adultPayable],
      ["childPayable", data.childPayable],
      ["infantPayable", data.infantPayable],
    ]
    for (const [field, value] of checks) {
      if (typeof value === "number" && value > maxAllowed) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `Active ${data.currency} visa payable cannot exceed ${label} (typo cap). Quarantine if intentional.`,
        })
      }
    }
  })

export const upsertTransportRateCardSchema = z
  .object({
    id: z.string().uuid().optional(),
    supplierId: z.string().uuid(),
    vendorRateRef: z.string().trim().min(1).max(160),
    sectorId: z.string().uuid().nullable().optional(),
    serviceKind: z
      .enum([
        "point_to_point",
        "roundtrip_circuit",
        "ziyarat_tour",
        "via_detour",
      ])
      .default("point_to_point"),
    routeCode: z.string().trim().max(64).nullable().optional(),
    routeLabel: z.string().trim().min(2).max(240),
    originCity: z.string().trim().max(120).nullable().optional(),
    destinationCity: z.string().trim().max(120).nullable().optional(),
    isDirected: z.boolean().default(true),
    vehicleId: z.string().uuid(),
    bookingMode: z
      .enum(["private_vehicle", "shared_per_pax"])
      .default("private_vehicle"),
    currency: rateCurrencyInputSchema,
    vendorPayableAmount: z
      .number()
      .finite("Payable amount must be a valid number.")
      .positive("Payable amount must be greater than 0.")
      .max(99_999_999),
    vendorRoePkrPerSar: optionalPositiveNumericSchema,
    dateScope: dateScopeInputSchema.default("unbounded_base"),
    validFrom: optionalIsoDateSchema,
    validUntil: optionalIsoDateSchema,
    isPeakOverride: z.boolean().default(false),
    hygieneStatus: hygieneStatusInputSchema.default("active"),
    quarantineReason: optionalQuarantineReasonSchema,
  })
  .superRefine((data, ctx) => {
    hasValidDatedSlab(data.dateScope, data.validFrom, data.validUntil, ctx)
  })

export const setRateCardHygieneStatusSchema = z.object({
  cardKind: z.enum(["hotel", "visa", "transport"]),
  cardId: z.string().uuid(),
  hygieneStatus: hygieneStatusInputSchema,
  quarantineReason: optionalQuarantineReasonSchema,
})

// ==========================================
// 4. 12-DAEMON SYNC CONTROL PLANE SCHEMAS (`super_admin` ONLY)
// ==========================================

export const updateGlobalSyncSettingsSchema = z.object({
  globalEnabled: z.boolean(),
  windowStartPkt: hhMmTimeSchema,
  windowEndPkt: hhMmTimeSchema,
  cadenceMinutes: z.number().int().min(15).max(720),
  dropBreakerRatio: z.number().finite().min(0.1).max(1.0),
  dropBreakerConfirmations: z.number().int().min(1).max(5),
})

export const updateSupplierSyncPolicySchema = z.object({
  supplierId: z.string().uuid(),
  isActive: z.boolean(),
  autoPublishPackages: z.boolean(),
  autoPublishTickets: z.boolean(),
  commissionDeductionPkr: z.number().int().min(0).max(5_000_000),
  ticketUmrahCommissionDeductionPkr: z.number().int().min(0).max(5_000_000),
  ticketOtherCommissionDeductionPkr: z.number().int().min(0).max(5_000_000),
  umrahMarkupMode: markupModeInputSchema,
  umrahMarkupValue: z.number().int().min(0).max(5_000_000),
  ticketMarkupMode: markupModeInputSchema,
  ticketMarkupValue: z.number().int().min(0).max(5_000_000),
  supplyRoleByVerticalJson: supplyRoleByVerticalJsonSchema.optional(),
  maxCallsPerHour: z.number().int().min(1).max(60).optional(),
})

export const clearSupplierCooldownSchema = z.object({
  supplierId: z.string().uuid(),
  reason: z.string().trim().min(3).max(200),
})

export const resolveQuarantinedSyncItemSchema = z.object({
  itemId: z.string().uuid(),
  resolution: z.enum(["dismissed", "staged"]),
})

// ==========================================
// INFERRED INPUT TYPES
// ==========================================

export type LoadFlightGroupOptionsInput = z.input<
  typeof loadFlightGroupOptionsSchema
>
export type TogglePackageOptionPublishInput = z.input<
  typeof togglePackageOptionPublishSchema
>
export type UpdatePackageOptionFlashDealInput = z.input<
  typeof updatePackageOptionFlashDealSchema
>
export type OverridePackageOptionPricesInput = z.input<
  typeof overridePackageOptionPricesSchema
>
export type UpdateGroupTicketFlashDealInput = z.input<
  typeof updateGroupTicketFlashDealSchema
>
export type UpsertHotelRateCardInput = z.input<typeof upsertHotelRateCardSchema>
export type UpsertVisaRateCardInput = z.input<typeof upsertVisaRateCardSchema>
export type UpsertTransportRateCardInput = z.input<
  typeof upsertTransportRateCardSchema
>
export type SetRateCardHygieneStatusInput = z.input<
  typeof setRateCardHygieneStatusSchema
>
export type UpdateGlobalSyncSettingsInput = z.input<
  typeof updateGlobalSyncSettingsSchema
>
export type UpdateSupplierSyncPolicyInput = z.input<
  typeof updateSupplierSyncPolicySchema
>
export type ClearSupplierCooldownInput = z.input<
  typeof clearSupplierCooldownSchema
>
export type ResolveQuarantinedSyncItemInput = z.input<
  typeof resolveQuarantinedSyncItemSchema
>
