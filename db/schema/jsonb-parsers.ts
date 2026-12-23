import { z } from "zod"

/**
 * Runtime Zod validators & safe fallbacks for structured JSONB columns (`T-079` / `A04-015`).
 * Prevents malformed, legacy `'{}'::jsonb`, or `'null'::jsonb` payloads from throwing `TypeError`
 * at Server Component or PDF rendering boundaries.
 */

export const stringArrayJsonbSchema = z.array(z.string())

export const privateRoomAllocationSchema = z.object({
  double: z.number().int().min(0).default(0),
  triple: z.number().int().min(0).default(0),
  quad: z.number().int().min(0).default(0),
})

export type PrivateRoomAllocation = z.infer<typeof privateRoomAllocationSchema>

export const stayLegSchema = z.object({
  leg: z.number().int().min(1),
  city: z.enum(["makkah", "madinah"]),
  hotelId: z.string().nullable().optional(),
  vendorHotelRef: z.string().nullable().optional(),
  name: z.string().min(1),
  stars: z.number().int().min(1).max(5).nullable().optional(),
  distanceMeters: z.number().int().min(0).nullable().optional(),
  isShuttle: z.boolean().default(false),
  orSimilar: z.boolean().default(false),
  nights: z.number().int().min(0),
  checkInDate: z.string().nullable().optional(),
  checkOutDate: z.string().nullable().optional(),
  mealPlan: z.string().nullable().optional(),
})

export type StayLeg = z.infer<typeof stayLegSchema>

export const multiHotelOptionSchema = z.object({
  pkgCode: z.string().default("PKG"),
  label: z.string().default("Package Option"),
  makkahHotelName: z.string().default(""),
  makkahDistance: z.string().default(""),
  makkahShuttle: z.boolean().optional(),
  makkahOrSimilar: z.boolean().optional(),
  makkahNights: z.number().int().min(0).optional(),
  madinahHotelName: z.string().default(""),
  madinahDistance: z.string().default(""),
  madinahShuttle: z.boolean().optional(),
  madinahOrSimilar: z.boolean().optional(),
  madinahNights: z.number().int().min(0).optional(),
  stays: z.array(stayLegSchema).optional(),
  sharingPricePkr: z.number().nonnegative().default(0),
  quintPricePkr: z.number().nonnegative().optional(),
  quadPricePkr: z.number().nonnegative().default(0),
  triplePricePkr: z.number().nonnegative().default(0),
  doublePricePkr: z.number().nonnegative().default(0),
  childWithoutBedPricePkr: z.number().nonnegative().optional(),
  infantPricePkr: z.number().nonnegative().optional(),
  vendorExternalRef: z.string().optional(),
  netSharingPkr: z.number().nonnegative().nullable().optional(),
  netQuintPkr: z.number().nonnegative().nullable().optional(),
  netQuadPkr: z.number().nonnegative().nullable().optional(),
  netTriplePkr: z.number().nonnegative().nullable().optional(),
  netDoublePkr: z.number().nonnegative().nullable().optional(),
  netChildWithoutBedPkr: z.number().nonnegative().nullable().optional(),
  netInfantPkr: z.number().nonnegative().nullable().optional(),
})

export type MultiHotelOption = z.infer<typeof multiHotelOptionSchema>

export function parseStringArrayJsonb(raw: unknown): string[] {
  const parsed = stringArrayJsonbSchema.safeParse(raw)
  return parsed.success ? parsed.data : []
}

export function parsePrivateRoomAllocationJsonb(
  raw: unknown
): PrivateRoomAllocation {
  const parsed = privateRoomAllocationSchema.safeParse(raw)
  return parsed.success ? parsed.data : { double: 0, triple: 0, quad: 0 }
}

export function parseMultiHotelOptionsJsonb(raw: unknown): MultiHotelOption[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const valid: MultiHotelOption[] = []
  for (const item of raw) {
    const parsed = multiHotelOptionSchema.safeParse(item)
    if (parsed.success) {
      valid.push(parsed.data)
    }
  }
  return valid
}

export function parseRecordJsonb(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {}
  }
  return raw as Record<string, unknown>
}

// ==========================================
// SPEC 0062 & 0069 — STAY LEGS, ROOM RULES & IMMUTABLE INQUIRY SNAPSHOT
// ==========================================

export interface SyncStayLegLike {
  readonly leg: number
  readonly city: "makkah" | "madinah"
  readonly hotelName?: string | null
  readonly name?: string | null
  readonly hotelId?: string | null
  readonly vendorHotelRef?: string | null
  readonly stars?: number | null
  readonly distanceMeters?: number | null
  readonly isShuttle?: boolean
  readonly orSimilar?: boolean
  readonly nights: number
  readonly checkInDate?: string | null
  readonly checkOutDate?: string | null
  readonly mealPlan?: string | null
}

/**
 * Explicitly maps a `v2` / `v2.1` sync `stays[]` entry (`hotelName`) into the
 * persisted `StayLeg` (`name`) JSONB contract (`Spec 0068`, `AC-6`).
 */
export function mapSyncStayLegToStayLeg(input: SyncStayLegLike): StayLeg | null {
  const resolvedName = (input.name ?? input.hotelName ?? "").trim()
  if (!resolvedName) return null
  const clampedStars =
    typeof input.stars === "number" &&
    Number.isFinite(input.stars) &&
    input.stars >= 1 &&
    input.stars <= 5
      ? Math.round(input.stars)
      : null
  const clampedDist =
    typeof input.distanceMeters === "number" &&
    Number.isFinite(input.distanceMeters) &&
    input.distanceMeters >= 0
      ? Math.round(input.distanceMeters)
      : null
  const parsed = stayLegSchema.safeParse({
    leg: input.leg,
    city: input.city,
    hotelId: input.hotelId ?? null,
    vendorHotelRef: input.vendorHotelRef ?? null,
    name: resolvedName,
    stars: clampedStars,
    distanceMeters: clampedDist,
    isShuttle: Boolean(input.isShuttle),
    orSimilar: Boolean(input.orSimilar),
    nights: input.nights,
    checkInDate: input.checkInDate ?? null,
    checkOutDate: input.checkOutDate ?? null,
    mealPlan: input.mealPlan ?? null,
  })
  return parsed.success ? parsed.data : null
}

export const roomOccupancyRulesSchema = z.object({
  doubleMultiple: z.number().int().min(1).default(1),
  tripleMultiple: z.number().int().min(1).default(1),
  quadMultiple: z.number().int().min(1).default(1),
  quintMultiple: z.number().int().min(1).default(1),
})

export type RoomOccupancyRules = z.infer<typeof roomOccupancyRulesSchema>

export const DEFAULT_ROOM_OCCUPANCY_RULES: RoomOccupancyRules = {
  doubleMultiple: 1,
  tripleMultiple: 1,
  quadMultiple: 1,
  quintMultiple: 1,
}

export const flightSegmentJsonSchema = z.object({
  leg: z.number().int().min(1).max(6),
  carrierIata: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,3}$/)
    .nullable()
    .optional()
    .default(null),
  flightNumber: z.string().trim().min(1).max(32),
  originCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  destinationCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  departureDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  departureTime: z.string().trim().max(16).nullable().optional().default(null),
  arrivalDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  arrivalTime: z.string().trim().max(16).nullable().optional().default(null),
  arrivesNextDay: z.boolean().optional().default(false),
  equipment: z.string().trim().max(64).nullable().optional().default(null),
})

export type FlightSegmentJson = z.infer<typeof flightSegmentJsonSchema>

export const flightSegmentsJsonSchema = z.object({
  outbound: z.array(flightSegmentJsonSchema).max(6).default([]),
  return: z.array(flightSegmentJsonSchema).max(6).default([]),
})

export type FlightSegmentsJson = z.infer<typeof flightSegmentsJsonSchema>

export const inquirySnapshotFulfillmentPolicySchema = z.object({
  seatFulfillmentMode: z.enum([
    "held_allotment",
    "prepaid_unheld",
    "on_request",
  ]),
  bankSettlementReady: z.boolean().default(true),
  holdPolicySummary: z.string().nullable().optional(),
  requiresPortal2fa: z.boolean().default(false),
})

export type InquirySnapshotFulfillmentPolicy = z.infer<
  typeof inquirySnapshotFulfillmentPolicySchema
>

export const inquirySnapshotVendorSchema = z.object({
  supplierId: z.string().nullable().optional(),
  vendorKey: z.string().nullable().optional(),
  adapter: z.string().nullable().optional(),
  supplierTier: z
    .enum(["direct", "consolidator", "reseller"])
    .nullable()
    .optional(),
  vendorExternalRef: z.string().nullable().optional(),
  rawOptionRef: z.string().nullable().optional(),
  optionCode: z.string().nullable().optional(),
  upstreamSource: z.string().nullable().optional(),
  priceBasis: z
    .enum(["b2b_net", "commission_gross", "public_retail"])
    .nullable()
    .optional(),
  commissionDeductionPkr: z.number().nonnegative().nullable().optional(),
  markupMode: z.enum(["fixed_pkr", "percent"]).nullable().optional(),
  markupValue: z.number().nonnegative().nullable().optional(),
  portalMeta: z.record(z.string(), z.unknown()).optional(),
  upstreamRefs: z.record(z.string(), z.string()).optional(),
  fulfillmentPolicy: inquirySnapshotFulfillmentPolicySchema
    .nullable()
    .optional(),
})

export type InquirySnapshotVendor = z.infer<typeof inquirySnapshotVendorSchema>

export const inquirySnapshotFlightSchema = z.object({
  canonicalFlightKey: z.string().nullable().optional(),
  batchCode: z.string().nullable().optional(),
  gatewayCode: z.string().nullable().optional(),
  arrivalAirportCode: z.string().nullable().optional(),
  sector: z.string().nullable().optional(),
  isRoundTrip: z.boolean().optional(),
  isDirect: z.boolean().optional(),
  stopsCount: z.number().int().min(0).max(3).optional(),
  viaAirportCode: z.string().nullable().optional(),
  segments: flightSegmentsJsonSchema.nullable().optional(),
  allowsChildren: z.boolean().optional(),
  allowsInfants: z.boolean().optional(),
  airlineIata: z.string().nullable().optional(),
  airlineName: z.string().nullable().optional(),
  outboundFlightNumber: z.string().nullable().optional(),
  outboundDate: z.string().nullable().optional(),
  outboundTime: z.string().nullable().optional(),
  outboundArrivalTime: z.string().nullable().optional(),
  outboundArrivesNextDay: z.boolean().optional(),
  returnFlightNumber: z.string().nullable().optional(),
  returnDate: z.string().nullable().optional(),
  returnTime: z.string().nullable().optional(),
  returnArrivalTime: z.string().nullable().optional(),
  returnArrivesNextDay: z.boolean().optional(),
  baggageAllowance: z.string().nullable().optional(),
  outboundBaggageKg: z.number().int().nonnegative().nullable().optional(),
  returnBaggageKg: z.number().int().nonnegative().nullable().optional(),
  mealIncluded: z.boolean().nullable().optional(),
  seatsRemainingAtInquiry: z.number().int().nonnegative().nullable().optional(),
})

export type InquirySnapshotFlight = z.infer<typeof inquirySnapshotFlightSchema>

export const inquirySnapshotHotelsSchema = z.object({
  stays: z.array(stayLegSchema).default([]),
  inclusions: z.object({
    visa: z.boolean(),
    transport: z.boolean(),
    ziyarat: z.boolean(),
    giftedInclusions: z.array(z.string()).default([]),
    hotelMealPlan: z
      .enum(["room_only", "breakfast", "half_board", "full_board"])
      .default("room_only"),
  }),
  roomOccupancyRule: z.number().int().min(1).nullable().optional(),
})

export type InquirySnapshotHotels = z.infer<typeof inquirySnapshotHotelsSchema>

export const inquirySnapshotPricingBreakdownSchema = z.object({
  priceBasis: z.enum(["b2b_net", "commission_gross", "public_retail"]),
  grossPayablePerPaxPkr: z.number().nonnegative().nullable().optional(),
  grossPayableTotalPkr: z.number().nonnegative().nullable().optional(),
  commissionDeductionPerPaxPkr: z.number().nonnegative().nullable().optional(),
  commissionDeductionTotalPkr: z.number().nonnegative().nullable().optional(),
  effectiveNetTotalPkr: z.number().nonnegative().nullable().optional(),
})

export type InquirySnapshotPricingBreakdown = z.infer<
  typeof inquirySnapshotPricingBreakdownSchema
>

export const inquirySnapshotPricingSchema = z.object({
  selectedRoomType: z
    .enum(["sharing", "quint", "quad", "triple", "double"])
    .nullable()
    .optional(),
  pax: z.object({
    adults: z.number().int().min(1),
    children: z.number().int().min(0).optional(),
    childrenWithBed: z.number().int().min(0).default(0),
    childrenWithoutBed: z.number().int().min(0).default(0),
    infants: z.number().int().min(0).default(0),
  }),
  unitRetailPkr: z.number().nonnegative().nullable().optional(),
  unitNetPkr: z.number().nonnegative().nullable().optional(),
  childRetailPkr: z.number().nonnegative().nullable().optional(),
  childNetPkr: z.number().nonnegative().nullable().optional(),
  cwbRetailPkr: z.number().nonnegative().nullable().optional(),
  cwbNetPkr: z.number().nonnegative().nullable().optional(),
  infantRetailPkr: z.number().nonnegative().nullable().optional(),
  infantNetPkr: z.number().nonnegative().nullable().optional(),
  totalRetailPkr: z.number().nonnegative(),
  totalNetPkr: z.number().nonnegative().nullable().optional(),
  pricingBreakdown: inquirySnapshotPricingBreakdownSchema
    .nullable()
    .optional(),
})

export type InquirySnapshotPricing = z.infer<
  typeof inquirySnapshotPricingSchema
>

export const inquirySnapshotLandOnlySchema = z.object({
  preferredArrivalDate: z.string().nullable().optional().default(null),
  calculatedDepartureDate: z.string().nullable().optional().default(null),
  ownFlightDetails: z.string().nullable().optional().default(null),
})

export type InquirySnapshotLandOnly = z.infer<
  typeof inquirySnapshotLandOnlySchema
>

export const inquirySnapshotVoucherOverrideSchema = z.object({
  earlyUnlocked: z.boolean(),
  reason: z.string().min(1).max(500),
  overriddenByUserId: z.string().min(1),
  overriddenAtIso: z.string().min(1),
})

export type InquirySnapshotVoucherOverride = z.infer<
  typeof inquirySnapshotVoucherOverrideSchema
>

export const inquirySnapshotBackupVendorSchema = z.object({
  supplierId: z.string(),
  vendorKey: z.string(),
  supplierTier: z.enum(["direct", "consolidator", "reseller"]),
  vendorExternalRef: z.string().nullable().optional(),
  rawOptionRef: z.string().nullable().optional(),
  unitNetPkr: z.number().nonnegative().nullable().optional(),
  unitRetailPkr: z.number().nonnegative().nullable().optional(),
  seatsRemaining: z.number().int().nonnegative(),
})

export type InquirySnapshotBackupVendor = z.infer<
  typeof inquirySnapshotBackupVendorSchema
>

export const inquirySnapshotSwapEventSchema = z.object({
  swappedAtIso: z.string(),
  swappedByUserId: z.string().nullable().optional(),
  reason: z.string(),
  previousSupplierId: z.string().nullable().optional(),
  nextSupplierId: z.string().nullable().optional(),
  previousPackageId: z.string().nullable().optional(),
  nextPackageId: z.string().nullable().optional(),
  previousDepartureId: z.string().nullable().optional(),
  nextDepartureId: z.string().nullable().optional(),
  previousTicketId: z.string().nullable().optional(),
  nextTicketId: z.string().nullable().optional(),
  previousOptionCode: z.string().nullable().optional(),
  nextOptionCode: z.string().nullable().optional(),
  previousNetPkr: z.number().nonnegative().nullable().optional(),
  nextNetPkr: z.number().nonnegative().nullable().optional(),
})

export type InquirySnapshotSwapEvent = z.infer<
  typeof inquirySnapshotSwapEventSchema
>

export const inquirySnapshotSchema = z.object({
  schemaVersion: z.literal(1),
  capturedAtIso: z.string(),
  bookingKind: z.enum([
    "group_package",
    "group_ticket",
    "custom_builder",
    "hajj_inquiry",
  ]),
  packageMode: z.enum(["with_flight", "land_only"]).nullable().optional(),
  citySequence: z
    .enum([
      "makkah_madinah",
      "madinah_makkah",
      "makkah_madinah_makkah",
      "madinah_makkah_madinah",
      "makkah_madinah_jeddah",
      "makkah_only",
      "madinah_only",
    ])
    .nullable()
    .optional(),
  vendor: inquirySnapshotVendorSchema.nullable().optional(),
  flight: inquirySnapshotFlightSchema.nullable().optional(),
  landOnly: inquirySnapshotLandOnlySchema.nullable().optional(),
  hotels: inquirySnapshotHotelsSchema.nullable().optional(),
  pricing: inquirySnapshotPricingSchema,
  backupVendors: z.array(inquirySnapshotBackupVendorSchema).default([]),
  swapHistory: z.array(inquirySnapshotSwapEventSchema).default([]),
  voucherOverride: inquirySnapshotVoucherOverrideSchema.nullable().optional(),
})

export type InquirySnapshot = z.infer<typeof inquirySnapshotSchema>

export function parseStayLegsJsonb(raw: unknown): StayLeg[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const valid: StayLeg[] = []
  for (const item of raw) {
    const parsed = stayLegSchema.safeParse(item)
    if (parsed.success) {
      valid.push(parsed.data)
      continue
    }
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>
      if (typeof rec.hotelName === "string" && rec.hotelName.trim().length > 0) {
        const mapped = stayLegSchema.safeParse({
          ...rec,
          name: rec.hotelName.trim(),
        })
        if (mapped.success) {
          valid.push(mapped.data)
        }
      }
    }
  }
  return valid
}

// ==========================================
// SPEC 0068 — FLIGHT SEGMENTS, CATALOG RATES & SYNC RUN WARNINGS JSONB
// ==========================================

export function parseFlightSegmentsJsonb(
  raw: unknown
): FlightSegmentsJson | null {
  if (!raw) return null
  if (Array.isArray(raw)) {
    const outbound: FlightSegmentJson[] = []
    for (const item of raw) {
      const parsed = flightSegmentJsonSchema.safeParse(item)
      if (parsed.success) {
        outbound.push(parsed.data)
      }
    }
    return outbound.length > 0 ? { outbound, return: [] } : null
  }
  if (typeof raw !== "object") return null
  const parsed = flightSegmentsJsonSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

const nullableNonNegativeRateNumberSchema = z
  .number()
  .finite()
  .min(0)
  .max(500_000_000)
  .nullable()
  .optional()

export const vendorCatalogRatesJsonSchema = z.object({
  sharing: nullableNonNegativeRateNumberSchema,
  quint: nullableNonNegativeRateNumberSchema,
  quad: nullableNonNegativeRateNumberSchema,
  triple: nullableNonNegativeRateNumberSchema,
  double: nullableNonNegativeRateNumberSchema,
  room: nullableNonNegativeRateNumberSchema,
  hexa: nullableNonNegativeRateNumberSchema,
  adult: nullableNonNegativeRateNumberSchema,
  child: nullableNonNegativeRateNumberSchema,
  infant: nullableNonNegativeRateNumberSchema,
  net: nullableNonNegativeRateNumberSchema,
  adultNetSar: nullableNonNegativeRateNumberSchema,
  childNetSar: nullableNonNegativeRateNumberSchema,
  infantNetSar: nullableNonNegativeRateNumberSchema,
  netSar: nullableNonNegativeRateNumberSchema,
  currency: z.enum(["PKR", "SAR"]).optional(),
  roePkrPerSar: z.number().finite().positive().nullable().optional(),
})

export type VendorCatalogRatesJson = z.infer<
  typeof vendorCatalogRatesJsonSchema
>

export function parseVendorCatalogRatesJsonb(
  raw: unknown
): VendorCatalogRatesJson | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null
  }
  const parsed = vendorCatalogRatesJsonSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export const vendorSyncRunWarningsJsonSchema = z.union([
  z.array(z.string().trim().min(1).max(500)).max(100),
  z.record(z.string(), z.unknown()),
])

export type VendorSyncRunWarningsJson = z.infer<
  typeof vendorSyncRunWarningsJsonSchema
>

export function parseVendorSyncRunWarningsJsonb(
  raw: unknown
): VendorSyncRunWarningsJson | null {
  if (!raw) return null
  const parsed = vendorSyncRunWarningsJsonSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export function parseRoomOccupancyRulesJsonb(raw: unknown): RoomOccupancyRules {
  const parsed = roomOccupancyRulesSchema.safeParse(raw)
  return parsed.success ? parsed.data : { ...DEFAULT_ROOM_OCCUPANCY_RULES }
}

export function parseInquirySnapshotJsonb(
  raw: unknown
): InquirySnapshot | null {
  const parsed = inquirySnapshotSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}
