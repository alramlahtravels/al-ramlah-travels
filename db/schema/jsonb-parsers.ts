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

export const multiHotelOptionSchema = z.object({
  pkgCode: z.string().default("PKG"),
  label: z.string().default("Package Option"),
  makkahHotelName: z.string().default(""),
  makkahDistance: z.string().default(""),
  makkahShuttle: z.boolean().optional(),
  madinahHotelName: z.string().default(""),
  madinahDistance: z.string().default(""),
  madinahShuttle: z.boolean().optional(),
  sharingPricePkr: z.number().nonnegative().default(0),
  quintPricePkr: z.number().nonnegative().optional(),
  quadPricePkr: z.number().nonnegative().default(0),
  triplePricePkr: z.number().nonnegative().default(0),
  doublePricePkr: z.number().nonnegative().default(0),
  vendorExternalRef: z.string().optional(),
  netSharingPkr: z.number().nonnegative().nullable().optional(),
  netQuintPkr: z.number().nonnegative().nullable().optional(),
  netQuadPkr: z.number().nonnegative().nullable().optional(),
  netTriplePkr: z.number().nonnegative().nullable().optional(),
  netDoublePkr: z.number().nonnegative().nullable().optional(),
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
// SPEC 0062 — STAY LEGS, ROOM RULES & IMMUTABLE INQUIRY SNAPSHOT
// ==========================================

export const stayLegSchema = z.object({
  leg: z.number().int().min(1),
  city: z.enum(["makkah", "madinah"]),
  hotelId: z.string().nullable().optional(),
  name: z.string().min(1),
  stars: z.number().int().min(1).max(5).nullable().optional(),
  distanceMeters: z.number().int().min(0).nullable().optional(),
  isShuttle: z.boolean().default(false),
  orSimilar: z.boolean().default(false),
  nights: z.number().int().min(0),
  checkInDate: z.string().nullable().optional(),
  checkOutDate: z.string().nullable().optional(),
})

export type StayLeg = z.infer<typeof stayLegSchema>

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
})

export type InquirySnapshotVendor = z.infer<typeof inquirySnapshotVendorSchema>

export const inquirySnapshotFlightSchema = z.object({
  canonicalFlightKey: z.string().nullable().optional(),
  batchCode: z.string().nullable().optional(),
  gatewayCode: z.string().nullable().optional(),
  arrivalAirportCode: z.string().nullable().optional(),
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

export const inquirySnapshotPricingSchema = z.object({
  selectedRoomType: z
    .enum(["sharing", "quint", "quad", "triple", "double"])
    .nullable()
    .optional(),
  pax: z.object({
    adults: z.number().int().min(1),
    childrenWithBed: z.number().int().min(0).default(0),
    childrenWithoutBed: z.number().int().min(0).default(0),
    infants: z.number().int().min(0).default(0),
  }),
  unitRetailPkr: z.number().nonnegative().nullable().optional(),
  unitNetPkr: z.number().nonnegative().nullable().optional(),
  cwbRetailPkr: z.number().nonnegative().nullable().optional(),
  cwbNetPkr: z.number().nonnegative().nullable().optional(),
  infantRetailPkr: z.number().nonnegative().nullable().optional(),
  infantNetPkr: z.number().nonnegative().nullable().optional(),
  totalRetailPkr: z.number().nonnegative(),
  totalNetPkr: z.number().nonnegative().nullable().optional(),
})

export type InquirySnapshotPricing = z.infer<
  typeof inquirySnapshotPricingSchema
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
  vendor: inquirySnapshotVendorSchema.nullable().optional(),
  flight: inquirySnapshotFlightSchema.nullable().optional(),
  hotels: inquirySnapshotHotelsSchema.nullable().optional(),
  pricing: inquirySnapshotPricingSchema,
  backupVendors: z.array(inquirySnapshotBackupVendorSchema).default([]),
  swapHistory: z.array(inquirySnapshotSwapEventSchema).default([]),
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
    }
  }
  return valid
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
