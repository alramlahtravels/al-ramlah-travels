import { z } from "zod"
import {
  mapSyncStayLegToStayLeg,
  vendorSyncRunWarningsJsonSchema,
  type StayLeg,
  type VendorSyncRunWarningsJson,
} from "../../db/schema/jsonb-parsers"
import {
  getPktTodayIso,
  isValidIsoCalendarDate,
  parseIsoCalendarDateUtc,
} from "../domain/date-chaining"
import {
  QA_PLACEHOLDER_HOTEL_REGEX,
  isQaPlaceholderHotelName,
} from "../domain/hotel-canonical"
import {
  CANONICAL_RUNNER_VENDOR_KEYS,
  CANONICAL_VENDOR_KEYS,
  type CanonicalRunnerVendorKey,
  type CanonicalVendorKey,
} from "../domain/vendor-registry"
import { groupTicketSchema, type GroupTicketInput } from "./catalog"

export {
  groupTicketSchema,
  type GroupTicketInput,
  QA_PLACEHOLDER_HOTEL_REGEX,
  isQaPlaceholderHotelName,
  mapSyncStayLegToStayLeg,
  type StayLeg,
  vendorSyncRunWarningsJsonSchema,
  type VendorSyncRunWarningsJson,
}
export const MAX_QUARANTINE_REASON_LEN = 300
export const MAX_VALID_CWB_PKR = 500_000

export function isCorruptChildWithoutBedPkr(
  childWithoutBed: number | null | undefined,
  sharingPkr?: number | null
): boolean {
  if (
    typeof childWithoutBed !== "number" ||
    !Number.isFinite(childWithoutBed) ||
    childWithoutBed <= 0
  ) {
    return false
  }
  if (childWithoutBed > MAX_VALID_CWB_PKR) {
    return true
  }
  if (
    typeof sharingPkr === "number" &&
    Number.isFinite(sharingPkr) &&
    sharingPkr > 0 &&
    childWithoutBed > sharingPkr
  ) {
    return true
  }
  return false
}

/**
 * Corrupt CWB Anomaly Guard (`Spec 0074`, `Q2` / `TN2-GAP-02`):
 * Coerces impossible `childWithoutBed` rates (`> 500,000 PKR` or `> sharing`) to `null`
 * across top-level `trueNetPkr` and every `hotelOptions[]` entry while emitting
 * structured warnings — preserving valid adult bed tiers instead of quarantining
 * the entire flight group.
 */
export function sanitizePackageCorruptCwb(
  pkg: AlRamlahVendorSyncPackageV2
): {
  pkg: AlRamlahVendorSyncPackageV2
  warnings: string[]
  coercedCount: number
} {
  const warnings: string[] = []
  let coercedCount = 0

  let nextTrueNet = pkg.trueNetPkr
  if (
    isCorruptChildWithoutBedPkr(
      pkg.trueNetPkr.childWithoutBed,
      pkg.trueNetPkr.sharing
    )
  ) {
    const rawCwb = Math.round(pkg.trueNetPkr.childWithoutBed!)
    const sharingCtx =
      typeof pkg.trueNetPkr.sharing === "number" && pkg.trueNetPkr.sharing > 0
        ? ` (sharing=${Math.round(pkg.trueNetPkr.sharing)} PKR)`
        : ""
    warnings.push(
      `Corrupt childWithoutBed (${rawCwb} PKR${sharingCtx}) coerced to null on ${pkg.vendorExternalRef}.`
    )
    nextTrueNet = {
      ...pkg.trueNetPkr,
      childWithoutBed: null,
    }
    coercedCount += 1
  }

  let nextHotelOptions = pkg.hotelOptions
  if (Array.isArray(pkg.hotelOptions) && pkg.hotelOptions.length > 0) {
    let anyOptionCoerced = false
    const mappedOptions = pkg.hotelOptions.map((opt) => {
      if (
        isCorruptChildWithoutBedPkr(
          opt.trueNetPkr.childWithoutBed,
          opt.trueNetPkr.sharing
        )
      ) {
        anyOptionCoerced = true
        coercedCount += 1
        const rawCwb = Math.round(opt.trueNetPkr.childWithoutBed!)
        const sharingCtx =
          typeof opt.trueNetPkr.sharing === "number" &&
          opt.trueNetPkr.sharing > 0
            ? ` (sharing=${Math.round(opt.trueNetPkr.sharing)} PKR)`
            : ""
        warnings.push(
          `Corrupt childWithoutBed (${rawCwb} PKR${sharingCtx}) coerced to null on ${pkg.vendorExternalRef} option ${opt.optionRef}.`
        )
        return {
          ...opt,
          trueNetPkr: {
            ...opt.trueNetPkr,
            childWithoutBed: null,
          },
        }
      }
      return opt
    })
    if (anyOptionCoerced) {
      nextHotelOptions = mappedOptions
    }
  }

  if (coercedCount === 0) {
    return { pkg, warnings, coercedCount: 0 }
  }

  return {
    pkg: {
      ...pkg,
      trueNetPkr: nextTrueNet,
      ...(nextHotelOptions !== undefined
        ? { hotelOptions: nextHotelOptions }
        : {}),
    },
    warnings,
    coercedCount,
  }
}

export const VENDOR_SYNC_SCHEMA_VERSIONS = [
  "al-ramlah-vendor-sync/v2",
  "al-ramlah-vendor-sync/v2.1",
] as const

export type VendorSyncSchemaVersion =
  (typeof VENDOR_SYNC_SCHEMA_VERSIONS)[number]

export const vendorSyncSchemaVersionSchema = z.enum(VENDOR_SYNC_SCHEMA_VERSIONS)

export const VENDOR_FAILURE_KINDS = [
  "auth_expired",
  "totp_required",
  "waf_cooldown",
  "transient_reload",
  "rpc_timeout",
  "partial_chunk_failure",
  "discount_canary",
  "drop_breaker",
  "unknown",
] as const

export type VendorFailureKind = (typeof VENDOR_FAILURE_KINDS)[number]

export const vendorFailureKindSchema = z.enum(VENDOR_FAILURE_KINDS)

const PAYLOAD_VENDOR_TUPLE = CANONICAL_VENDOR_KEYS as unknown as [
  CanonicalVendorKey,
  ...CanonicalVendorKey[],
]

type RunOrPayloadVendorKey = CanonicalVendorKey | CanonicalRunnerVendorKey

const RUN_OR_PAYLOAD_VENDOR_TUPLE = Array.from(
  new Set<RunOrPayloadVendorKey>([
    ...CANONICAL_VENDOR_KEYS,
    ...CANONICAL_RUNNER_VENDOR_KEYS,
  ])
) as [RunOrPayloadVendorKey, ...RunOrPayloadVendorKey[]]

export const vendorPayloadKeySchema = z.enum(PAYLOAD_VENDOR_TUPLE)
export const vendorRunOrPayloadKeySchema = z.enum(RUN_OR_PAYLOAD_VENDOR_TUPLE)

const MS_PER_UTC_DAY = 86_400_000
const BEARER_SECRET_SCRUB_RE = /\bBearer\s+[^\s"',}&]+/gi
const BASIC_SECRET_SCRUB_RE = /\bBasic\s+[^\s"',}&]+/gi
const X_CUSTOM_TOKEN_SCRUB_RE =
  /(\bx-[a-z0-9-]+-token["']?(?:\s*[:=]\s*|\s+)["']?)(?!(?:Bearer|Basic)\s+\[REDACTED\])([^\s"',}&]+)/gi
const INLINE_SECRET_KV_SCRUB_RE =
  /(\b(?:access[_-]?token|refresh[_-]?token|api[_-]?key|password|passwd|secret|token|authorization|cookie)["']?\s*[:=]\s*["']?)(?!(?:Bearer|Basic)\s+\[REDACTED\])([^\s"',}&]+)/gi

export function getTodayPktDateString(now: Date = new Date()): string {
  return getPktTodayIso(now)
}

/**
 * Redacts authorization headers, `x-*-token` headers, and inline secret/token/password
 * query or key-value fragments from freeform error or quarantine text (`Spec 0063`).
 */
export function scrubSensitiveFreeText(input: string): string {
  return input
    .replace(BEARER_SECRET_SCRUB_RE, "Bearer [REDACTED]")
    .replace(BASIC_SECRET_SCRUB_RE, "Basic [REDACTED]")
    .replace(X_CUSTOM_TOKEN_SCRUB_RE, "$1[REDACTED]")
    .replace(INLINE_SECRET_KV_SCRUB_RE, "$1[REDACTED]")
}

export function sanitizeQuarantineReason(raw: string): string {
  const scrubbed = scrubSensitiveFreeText(raw).replace(/\s+/g, " ").trim()
  if (!scrubbed) return "Quarantined by vendor sync validation."
  return scrubbed.length > MAX_QUARANTINE_REASON_LEN
    ? `${scrubbed.slice(0, MAX_QUARANTINE_REASON_LEN - 3)}...`
    : scrubbed
}

export interface PackageQuarantineCandidate {
  outboundFlight?: { departureDate?: string | null } | null
  returnFlight?: { departureDate?: string | null } | null
  departureDate?: string | null
  returnDate?: string | null
  durationNights?: number | null
  durationDays?: number | null
  makkahNights?: number | null
  madinahNights?: number | null
  makkahHotel?: { name?: string | null } | null
  madinahHotel?: { name?: string | null } | null
  makkahHotelName?: string | null
  madinahHotelName?: string | null
  stays?: ReadonlyArray<{
    hotelName?: string | null
    name?: string | null
  }> | null
  hotelOptions?: ReadonlyArray<{
    makkahHotel?: { name?: string | null } | null
    madinahHotel?: { name?: string | null } | null
    stays?: ReadonlyArray<{
      hotelName?: string | null
      name?: string | null
    }> | null
  }> | null
  multiHotelOptions?: ReadonlyArray<{
    makkahHotelName?: string | null
    madinahHotelName?: string | null
    makkahHotel?: { name?: string | null } | null
    madinahHotel?: { name?: string | null } | null
  }> | null
}

export interface TicketQuarantineCandidate {
  outboundDate?: string | null
  returnDate?: string | null
}

export function evaluatePackageQuarantineReason(
  pkg: PackageQuarantineCandidate,
  todayPkt: string = getTodayPktDateString()
): string | null {
  const departureDate = (
    pkg.outboundFlight?.departureDate ??
    pkg.departureDate ??
    ""
  ).trim()
  const returnDate = (
    pkg.returnFlight?.departureDate ??
    pkg.returnDate ??
    ""
  ).trim()

  if (departureDate) {
    if (!isValidIsoCalendarDate(departureDate)) {
      return sanitizeQuarantineReason(
        `Invalid departureDate format (${String(departureDate).slice(0, 32)}).`
      )
    }
    if (departureDate < todayPkt) {
      return sanitizeQuarantineReason(
        `Expired departureDate (${departureDate} < ${todayPkt} PKT).`
      )
    }
  }

  if (returnDate) {
    if (!isValidIsoCalendarDate(returnDate)) {
      return sanitizeQuarantineReason(
        `Invalid returnDate format (${String(returnDate).slice(0, 32)}).`
      )
    }
    if (departureDate && returnDate < departureDate) {
      return sanitizeQuarantineReason(
        `Inverted returnDate (${returnDate} < ${departureDate}).`
      )
    }
    if (departureDate) {
      const explicitDurationNights =
        typeof pkg.durationNights === "number" &&
        Number.isFinite(pkg.durationNights) &&
        pkg.durationNights > 0
          ? pkg.durationNights
          : null
      const stayNightsSum =
        (typeof pkg.makkahNights === "number" &&
        Number.isFinite(pkg.makkahNights)
          ? Math.max(0, pkg.makkahNights)
          : 0) +
        (typeof pkg.madinahNights === "number" &&
        Number.isFinite(pkg.madinahNights)
          ? Math.max(0, pkg.madinahNights)
          : 0)
      const fallbackNightsFromDays =
        typeof pkg.durationDays === "number" &&
        Number.isFinite(pkg.durationDays) &&
        pkg.durationDays > 0
          ? pkg.durationDays - 1
          : 0
      const durationNights =
        explicitDurationNights ??
        (stayNightsSum > 0 ? stayNightsSum : fallbackNightsFromDays)

      if (durationNights > 0) {
        const depMs = parseIsoCalendarDateUtc(departureDate)
        const retMs = parseIsoCalendarDateUtc(returnDate)
        if (depMs !== null && retMs !== null) {
          const dayDiff = Math.round((retMs - depMs) / MS_PER_UTC_DAY)
          if (Math.abs(dayDiff - durationNights) > 2) {
            return sanitizeQuarantineReason(
              `Duration mismatch: date span ${dayDiff}d (${departureDate} to ${returnDate}) vs ${durationNights}N.`
            )
          }
        }
      }
    }
  }

  const hotelNamesToCheck: Array<string | null | undefined> = [
    pkg.makkahHotel?.name,
    pkg.madinahHotel?.name,
    pkg.makkahHotelName,
    pkg.madinahHotelName,
    ...(pkg.stays ?? []).map((s) => s.hotelName ?? s.name),
  ]
  for (const name of hotelNamesToCheck) {
    if (isQaPlaceholderHotelName(name)) {
      return sanitizeQuarantineReason(
        `QA placeholder hotel name rejected ("${name!.trim().slice(0, 80)}").`
      )
    }
  }
  for (const opt of pkg.hotelOptions ?? []) {
    if (isQaPlaceholderHotelName(opt.makkahHotel?.name)) {
      return sanitizeQuarantineReason(
        `QA placeholder hotel name rejected in hotelOptions ("${opt.makkahHotel!.name!.trim().slice(0, 80)}").`
      )
    }
    if (isQaPlaceholderHotelName(opt.madinahHotel?.name)) {
      return sanitizeQuarantineReason(
        `QA placeholder hotel name rejected in hotelOptions ("${opt.madinahHotel!.name!.trim().slice(0, 80)}").`
      )
    }
    for (const stay of opt.stays ?? []) {
      const stayName = stay.hotelName ?? stay.name
      if (isQaPlaceholderHotelName(stayName)) {
        return sanitizeQuarantineReason(
          `QA placeholder hotel name rejected in hotelOptions stays ("${stayName!.trim().slice(0, 80)}").`
        )
      }
    }
  }
  for (const opt of pkg.multiHotelOptions ?? []) {
    const candidateNames = [
      opt.makkahHotelName,
      opt.madinahHotelName,
      opt.makkahHotel?.name,
      opt.madinahHotel?.name,
    ]
    for (const candidateName of candidateNames) {
      if (isQaPlaceholderHotelName(candidateName)) {
        return sanitizeQuarantineReason(
          `QA placeholder hotel name rejected in multiHotelOptions ("${candidateName!.trim().slice(0, 80)}").`
        )
      }
    }
  }

  return null
}

export function evaluateTicketQuarantineReason(
  ticket: TicketQuarantineCandidate,
  todayPkt: string = getTodayPktDateString()
): string | null {
  const outboundDate = (ticket.outboundDate ?? "").trim()
  const returnDate = (ticket.returnDate ?? "").trim()

  if (outboundDate) {
    if (!isValidIsoCalendarDate(outboundDate)) {
      return sanitizeQuarantineReason(
        `Invalid outboundDate format (${String(outboundDate).slice(0, 32)}).`
      )
    }
    if (outboundDate < todayPkt) {
      return sanitizeQuarantineReason(
        `Expired ticket outboundDate (${outboundDate} < ${todayPkt} PKT).`
      )
    }
  }

  if (returnDate) {
    if (!isValidIsoCalendarDate(returnDate)) {
      return sanitizeQuarantineReason(
        `Invalid ticket returnDate format (${String(returnDate).slice(0, 32)}).`
      )
    }
    if (outboundDate && returnDate < outboundDate) {
      return sanitizeQuarantineReason(
        `Inverted ticket returnDate (${returnDate} < ${outboundDate}).`
      )
    }
  }

  return null
}

const isoCalendarDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format: YYYY-MM-DD")
  .refine(
    isValidIsoCalendarDate,
    "Must be a real Gregorian calendar date (YYYY-MM-DD)"
  )

const iataAirportCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z]{3}$/,
    "Airport code must be a 3-letter IATA code (e.g. LHE, JED, MED)"
  )

const nullableIataAirportCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .refine(
    (v) => v === null || /^[A-Z]{3}$/.test(v),
    "Airport code must be a 3-letter IATA code (e.g. JED, MED, DXB)"
  )

const nullableNonNegativeNetPkrSchema = z
  .number()
  .finite()
  .min(0)
  .max(500_000_000)
  .nullable()

const vendorSyncDistanceMetersSchema = z
  .number()
  .int()
  .min(0)
  .max(50_000)
  .nullable()
  .transform((v) => (v !== null && v < 50 ? null : v))

const nullableAirlineCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .refine(
    (v) => v === null || /^[A-Z0-9]{2,3}$/.test(v),
    "Airline code must be 2–3 alphanumeric IATA/ICAO characters"
  )

const nullableHhMmTimeSchema = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .refine(
    (v) => v === null || /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v),
    "Time must be 24-hour HH:MM"
  )

const upstreamRefsRecordSchema = z.record(
  z.string().trim().min(1).max(64),
  z.string().trim().max(1024)
)

const hotelMealPlanInputSchema = z.string().trim().max(64)

export const alRamlahVendorSyncAuthHealthV2_1Schema = z.object({
  authenticated: z.boolean(),
  authMode: z.enum([
    "none",
    "session_cookie",
    "bearer_jwt",
    "totp_seed",
    "totp_manual_24h",
    "cdp_session",
  ]),
  sessionExpiresAtIso: z.string().trim().min(1).nullable().optional().default(null),
  requiresOperatorLogin: z.boolean().optional().default(false),
  cooldownActive: z.boolean().optional().default(false),
  cooldownUntilIso: z.string().trim().min(1).nullable().optional().default(null),
  reason: z.string().trim().max(500).nullable().optional().default(null),
})

export const alRamlahVendorSyncPricingModelV2_1Schema = z.object({
  priceBasis: z.enum(["b2b_net", "commission_gross", "public_retail"]),
  supportsCommissionDeduction: z.boolean().optional().default(false),
  commissionAppliedPkr: z.number().finite().min(0).max(500_000).optional().default(0),
  ticketUmrahCommissionAppliedPkr: z
    .number()
    .finite()
    .min(0)
    .max(500_000)
    .optional(),
  ticketOtherCommissionAppliedPkr: z
    .number()
    .finite()
    .min(0)
    .max(500_000)
    .optional(),
  portalMarkupDetectedPkr: z.number().finite().nullable().optional().default(null),
  portalMarkupStrippedPkr: z.number().finite().nullable().optional().default(null),
  preDeductedDiscountPkr: z.number().finite().nullable().optional().default(null),
})

export const alRamlahVendorSyncFulfillmentPolicyV2_1Schema = z.object({
  supplierTier: z.enum(["direct", "consolidator", "reseller"]),
  seatFulfillmentMode: z.enum([
    "held_allotment",
    "prepaid_unheld",
    "on_request",
  ]),
  holdTtlMinutes: z
    .number()
    .int()
    .min(0)
    .max(43_200)
    .nullable()
    .optional()
    .default(null),
  bankSettlementReady: z.boolean().optional().default(true),
  warnings: z.array(z.string().trim().min(1).max(300)).max(50).optional().default([]),
})

export const alRamlahVendorSyncDiscountCanaryV2_1Schema = z.object({
  checked: z.boolean(),
  checkedAtIso: z.string().trim().min(1).nullable().optional().default(null),
  discountGroupId: z.string().trim().max(120).nullable().optional().default(null),
  expectedPackageDiscountPkr: z
    .number()
    .finite()
    .nullable()
    .optional()
    .default(null),
  observedPackageDiscountPkr: z
    .number()
    .finite()
    .nullable()
    .optional()
    .default(null),
  expectedTicketDiscountPkr: z
    .number()
    .finite()
    .nullable()
    .optional()
    .default(null),
  observedTicketDiscountPkr: z
    .number()
    .finite()
    .nullable()
    .optional()
    .default(null),
  observedRoePkrPerSar: z
    .number()
    .finite()
    .positive()
    .max(10_000)
    .nullable()
    .optional()
    .default(null),
  drifted: z.boolean().optional().default(false),
  note: z.string().trim().max(500).nullable().optional().default(null),
})

export const alRamlahVendorSyncFlightSegmentV2_1Schema = z.object({
  leg: z.number().int().min(1).max(6),
  carrierIata: nullableAirlineCodeSchema.optional().default(null),
  flightNumber: z.string().trim().min(1).max(32),
  originCode: iataAirportCodeSchema,
  destinationCode: iataAirportCodeSchema,
  departureDate: isoCalendarDateSchema,
  departureTime: nullableHhMmTimeSchema.optional().default(null),
  arrivalDate: isoCalendarDateSchema.nullable().optional().default(null),
  arrivalTime: nullableHhMmTimeSchema.optional().default(null),
  arrivesNextDay: z.boolean().optional().default(false),
  equipment: z.string().trim().max(64).nullable().optional().default(null),
})

export const alRamlahVendorSyncRoomOccupancyRulesV2_1Schema = z.object({
  doubleMultiple: z.number().int().min(1).max(20).default(1),
  tripleMultiple: z.number().int().min(1).max(20).default(1),
  quadMultiple: z.number().int().min(1).max(20).default(1),
  quintMultiple: z.number().int().min(1).max(20).default(1),
})

export const alRamlahVendorSyncQuarantinedItemV2_1Schema = z.object({
  itemKind: z.enum(["umrah_package", "group_ticket", "catalog_rate"]),
  vendorExternalRef: z.string().trim().min(1).max(160),
  reason: z.string().trim().min(1).max(300),
})

export const alRamlahVendorSyncReconciliationPaginationV2_1Schema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(10_000),
  totalPages: z.number().int().min(1).nullable().optional(),
  paginationReliable: z.boolean().optional(),
  total: z.number().int().min(0).nullable().optional(),
})

export const alRamlahVendorSyncStayLegV2Schema = z.object({
  leg: z.number().int().min(1).max(10),
  city: z.enum(["makkah", "madinah"]),
  hotelName: z.string().trim().min(1).max(160),
  vendorHotelRef: z.string().trim().max(160).nullable().optional(),
  stars: z.number().finite().min(0).max(7).nullable().optional(),
  distanceMeters: vendorSyncDistanceMetersSchema.optional(),
  isShuttle: z.boolean().optional(),
  orSimilar: z.boolean().optional(),
  nights: z.number().int().min(0).max(90),
  checkInDate: isoCalendarDateSchema.nullable().optional(),
  checkOutDate: isoCalendarDateSchema.nullable().optional(),
  mealPlan: hotelMealPlanInputSchema.nullable().optional(),
})

export const alRamlahVendorSyncHotelV2Schema = z.object({
  name: z.string().trim().min(1).max(160),
  stars: z.number().finite().min(0).max(7).nullable(),
  distanceMeters: vendorSyncDistanceMetersSchema,
  isShuttle: z.boolean(),
  road: z.string().trim().max(160).nullable().optional().default(null),
  orSimilar: z.boolean().optional(),
  googleMapsUrl: z.string().trim().max(2048).nullable().optional(),
  latitude: z.number().finite().min(-90).max(90).nullable().optional(),
  longitude: z.number().finite().min(-180).max(180).nullable().optional(),
  vendorHotelRef: z.string().trim().max(160).nullable().optional(),
})

export const alRamlahVendorSyncHotelOptionV2Schema = z.object({
  optionRef: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(240),
  makkahNights: z.number().int().min(0).max(90),
  madinahNights: z.number().int().min(0).max(90),
  makkahHotel: alRamlahVendorSyncHotelV2Schema,
  madinahHotel: alRamlahVendorSyncHotelV2Schema.nullable(),
  stays: z.array(alRamlahVendorSyncStayLegV2Schema).max(10).optional(),
  hotelMealPlan: hotelMealPlanInputSchema.nullable().optional(),
  roomOccupancyRules: alRamlahVendorSyncRoomOccupancyRulesV2_1Schema.optional(),
  upstreamRefs: upstreamRefsRecordSchema.optional(),
  trueNetPkr: z.object({
    sharing: nullableNonNegativeNetPkrSchema,
    quint: nullableNonNegativeNetPkrSchema,
    quad: nullableNonNegativeNetPkrSchema,
    triple: nullableNonNegativeNetPkrSchema,
    double: nullableNonNegativeNetPkrSchema,
    childWithoutBed: nullableNonNegativeNetPkrSchema,
    infant: nullableNonNegativeNetPkrSchema,
  }),
})

export const alRamlahVendorSyncOutboundFlightV2Schema = z.object({
  flightNumber: z.string().trim().min(1).max(64),
  departureDate: isoCalendarDateSchema,
  departureTime: z.string().trim().max(32).nullable(),
  arrivalTime: z.string().trim().max(32).nullable(),
  arrivesNextDay: z.boolean().optional(),
  baggage: z.string().trim().max(160).nullable(),
  baggageKg: z.number().int().min(0).max(200).nullable().optional(),
  mealIncluded: z.boolean().nullable().optional().default(null),
  isDirect: z.boolean(),
  stops: z.number().int().min(0).max(3).optional(),
  viaAirportCode: nullableIataAirportCodeSchema.optional(),
  segments: z
    .array(alRamlahVendorSyncFlightSegmentV2_1Schema)
    .max(6)
    .optional(),
})

export const alRamlahVendorSyncReturnFlightV2Schema = z.object({
  flightNumber: z.string().trim().min(1).max(64),
  departureDate: isoCalendarDateSchema,
  departureTime: z.string().trim().max(32).nullable(),
  arrivalTime: z.string().trim().max(32).nullable(),
  arrivesNextDay: z.boolean().optional(),
  baggage: z.string().trim().max(160).nullable(),
  baggageKg: z.number().int().min(0).max(200).nullable().optional(),
  isDirect: z.boolean().optional(),
  stops: z.number().int().min(0).max(3).optional(),
  viaAirportCode: nullableIataAirportCodeSchema.optional(),
  segments: z
    .array(alRamlahVendorSyncFlightSegmentV2_1Schema)
    .max(6)
    .optional(),
})

export const alRamlahVendorSyncPackageV2Schema = z
  .object({
    vendorExternalRef: z.string().trim().min(1).max(160),
    flightGroupKey: z.string().trim().min(1).max(160),
    upstreamSource: z
      .string()
      .trim()
      .max(64)
      .nullable()
      .optional()
      .default(null),
    upstreamRefs: upstreamRefsRecordSchema.optional(),
    packageMode: z.enum(["with_flight", "land_only"]),
    isLandOnly: z.boolean().optional(),
    citySequence: z
      .enum([
        "makkah_madinah",
        "madinah_makkah",
        "makkah_madinah_makkah",
        "madinah_makkah_madinah",
        "makkah_only",
        "madinah_only",
      ])
      .nullable()
      .optional(),
    title: z.string().trim().min(1).max(240),
    durationDays: z.number().int().min(0).max(120),
    makkahNights: z.number().int().min(0).max(90),
    madinahNights: z.number().int().min(0).max(90),
    gatewayCode: iataAirportCodeSchema,
    arrivalAirportCode: iataAirportCodeSchema,
    returnAirportCode: nullableIataAirportCodeSchema,
    sectorSummary: z.string().trim().max(120),
    airlineName: z.string().trim().min(1).max(120),
    airlineIataCode: nullableAirlineCodeSchema,
    outboundFlight: alRamlahVendorSyncOutboundFlightV2Schema.nullable(),
    returnFlight: alRamlahVendorSyncReturnFlightV2Schema.nullable(),
    isDirect: z.boolean().optional(),
    stops: z.number().int().min(0).max(3).optional(),
    viaAirportCode: nullableIataAirportCodeSchema.optional(),
    seatsAvailable: z.number().int().min(0).max(2000),
    seatsPlus: z.boolean().optional(),
    seatsEstimated: z.boolean().optional(),
    makkahHotel: alRamlahVendorSyncHotelV2Schema,
    madinahHotel: alRamlahVendorSyncHotelV2Schema.nullable(),
    stays: z.array(alRamlahVendorSyncStayLegV2Schema).max(10).optional(),
    hotelMealPlan: hotelMealPlanInputSchema.nullable().optional(),
    inFlightMealIncluded: z.boolean().nullable().optional(),
    roomOccupancyRules:
      alRamlahVendorSyncRoomOccupancyRulesV2_1Schema.optional(),
    includesVisa: z.boolean(),
    includesTransport: z.boolean(),
    includesZiyarat: z.boolean(),
    commissionAppliedPkr: z.number().finite().min(0).max(500_000).optional(),
    giftedInclusions: z
      .array(z.string().trim().min(1).max(160))
      .max(20)
      .optional(),
    trueNetPkr: z.object({
      sharing: nullableNonNegativeNetPkrSchema,
      quint: nullableNonNegativeNetPkrSchema,
      quad: nullableNonNegativeNetPkrSchema,
      triple: nullableNonNegativeNetPkrSchema,
      double: nullableNonNegativeNetPkrSchema,
      childWithoutBed: nullableNonNegativeNetPkrSchema,
      infant: nullableNonNegativeNetPkrSchema,
    }),
    hotelOptions: z
      .array(alRamlahVendorSyncHotelOptionV2Schema)
      .max(2000)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.outboundFlight &&
      data.returnFlight &&
      data.returnFlight.departureDate < data.outboundFlight.departureDate
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["returnFlight", "departureDate"],
        message: `returnFlight departureDate (${data.returnFlight.departureDate}) must be on or after outboundFlight departureDate (${data.outboundFlight.departureDate})`,
      })
    }
  })

export const alRamlahVendorSyncTicketV2Schema = z
  .object({
    vendorExternalRef: z.string().trim().min(1).max(160),
    upstreamSource: z
      .string()
      .trim()
      .max(64)
      .nullable()
      .optional()
      .default(null),
    upstreamRefs: upstreamRefsRecordSchema.optional(),
    category: z.enum([
      "umrah",
      "ksa_one_way",
      "uae_one_way",
      "gulf_other",
      "uk_other",
    ]),
    isRoundTrip: z.boolean(),
    originCode: iataAirportCodeSchema,
    destinationCode: iataAirportCodeSchema,
    sector: z.string().trim().min(3).max(64),
    airlineName: z.string().trim().min(1).max(120),
    airlineIataCode: nullableAirlineCodeSchema,
    outboundFlightNumber: z.string().trim().min(1).max(64),
    outboundDate: isoCalendarDateSchema,
    outboundTime: z.string().trim().max(16).nullable(),
    outboundArrivesNextDay: z.boolean().optional(),
    returnFlightNumber: z.string().trim().max(64).nullable(),
    returnDate: isoCalendarDateSchema.nullable(),
    returnTime: z.string().trim().max(16).nullable(),
    returnArrivesNextDay: z.boolean().optional(),
    isDirect: z.boolean().optional(),
    stops: z.number().int().min(0).max(3).optional(),
    viaAirportCode: nullableIataAirportCodeSchema.optional(),
    outboundSegments: z
      .array(alRamlahVendorSyncFlightSegmentV2_1Schema)
      .max(6)
      .optional(),
    returnSegments: z
      .array(alRamlahVendorSyncFlightSegmentV2_1Schema)
      .max(6)
      .optional(),
    baggage: z.string().trim().max(160).nullable(),
    outboundBaggageKg: z.number().int().min(0).max(200).nullable().optional(),
    returnBaggageKg: z.number().int().min(0).max(200).nullable().optional(),
    mealIncluded: z.boolean().nullable().optional().default(null),
    seatsAvailable: z.number().int().min(0).max(2000),
    seatsPlus: z.boolean().optional(),
    seatsEstimated: z.boolean().optional(),
    adultOnly: z.boolean().optional(),
    allowsChildren: z.boolean().optional(),
    allowsInfants: z.boolean().optional(),
    infantPolicy: z.enum(["priced", "on_call", "not_allowed"]).optional(),
    commissionAppliedPkr: z.number().finite().min(0).max(500_000).optional(),
    trueNetPkr: z.object({
      adult: z.number().finite().positive().max(500_000_000),
      child: nullableNonNegativeNetPkrSchema,
      infant: nullableNonNegativeNetPkrSchema,
    }),
  })
  .superRefine((data, ctx) => {
    if (
      data.isRoundTrip &&
      (!data.returnDate || data.returnDate.trim() === "")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["returnDate"],
        message: "returnDate is required for round-trip tickets",
      })
    }
    if (data.returnDate && data.returnDate < data.outboundDate) {
      ctx.addIssue({
        code: "custom",
        path: ["returnDate"],
        message: `returnDate (${data.returnDate}) must be on or after outboundDate (${data.outboundDate})`,
      })
    }
  })

const nightlyRatesSarSchema = z.object({
  sharing: nullableNonNegativeNetPkrSchema.optional(),
  quint: nullableNonNegativeNetPkrSchema.optional(),
  quad: nullableNonNegativeNetPkrSchema.optional(),
  triple: nullableNonNegativeNetPkrSchema.optional(),
  double: nullableNonNegativeNetPkrSchema.optional(),
  room: nullableNonNegativeNetPkrSchema.optional(),
  hexa: nullableNonNegativeNetPkrSchema.optional(),
})

const calculatorCatalogVisaSchema = z
  .object({
    vendorVisaRef: z.string().trim().min(1).max(160),
    title: z.string().trim().min(1).max(200),
    includesTransport: z.boolean(),
    currency: z.enum(["PKR", "SAR"]).optional(),
    roePkrPerSar: z
      .number()
      .finite()
      .positive()
      .max(10_000)
      .nullable()
      .optional(),
    validFrom: isoCalendarDateSchema.nullable().optional(),
    validUntil: isoCalendarDateSchema.nullable().optional(),
    adultNetPkr: z.number().finite().min(0).max(500_000_000).default(0),
    childNetPkr: nullableNonNegativeNetPkrSchema.optional().default(null),
    infantNetPkr: nullableNonNegativeNetPkrSchema.optional().default(null),
    adultNetSar: nullableNonNegativeNetPkrSchema.optional(),
    childNetSar: nullableNonNegativeNetPkrSchema.optional(),
    infantNetSar: nullableNonNegativeNetPkrSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasPkr = data.adultNetPkr > 0
    const hasSar =
      data.currency === "SAR" &&
      typeof data.adultNetSar === "number" &&
      data.adultNetSar > 0
    if (!hasPkr && !hasSar) {
      ctx.addIssue({
        code: "custom",
        path: ["adultNetPkr"],
        message:
          "Visa catalog entry must specify positive adultNetPkr or positive adultNetSar when currency is SAR",
      })
    }
  })

const calculatorCatalogTransportSchema = z
  .object({
    vendorTransportRef: z.string().trim().min(1).max(160),
    vehicle: z.string().trim().min(1).max(160),
    route: z.string().trim().min(1).max(240),
    currency: z.enum(["PKR", "SAR"]).optional(),
    roePkrPerSar: z
      .number()
      .finite()
      .positive()
      .max(10_000)
      .nullable()
      .optional(),
    validFrom: isoCalendarDateSchema.nullable().optional(),
    validUntil: isoCalendarDateSchema.nullable().optional(),
    netPkr: z.number().finite().min(0).max(500_000_000).default(0),
    netSar: nullableNonNegativeNetPkrSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasPkr = data.netPkr > 0
    const hasSar =
      data.currency === "SAR" &&
      typeof data.netSar === "number" &&
      data.netSar > 0
    if (!hasPkr && !hasSar) {
      ctx.addIssue({
        code: "custom",
        path: ["netPkr"],
        message:
          "Transport catalog entry must specify positive netPkr or positive netSar when currency is SAR",
      })
    }
  })

export const alRamlahVendorSyncCalculatorCatalogV2Schema = z.object({
  hotels: z
    .array(
      z.object({
        vendorHotelRef: z.string().trim().min(1).max(160),
        name: z.string().trim().min(1).max(160),
        city: z.enum(["makkah", "madinah"]),
        stars: z.number().finite().min(0).max(7).nullable(),
        distanceMeters: vendorSyncDistanceMetersSchema,
        isShuttle: z.boolean(),
        road: z.string().trim().max(160).nullable().optional().default(null),
        orSimilar: z.boolean().optional(),
        googleMapsUrl: z.string().trim().max(2048).nullable().optional(),
        latitude: z.number().finite().min(-90).max(90).nullable().optional(),
        longitude: z.number().finite().min(-180).max(180).nullable().optional(),
        images: z.array(z.string().trim().min(1).max(2048)).max(20).optional(),
        currency: z.enum(["PKR", "SAR"]).optional(),
        roePkrPerSar: z
          .number()
          .finite()
          .positive()
          .max(10_000)
          .nullable()
          .optional(),
        validFrom: isoCalendarDateSchema.nullable().optional(),
        validUntil: isoCalendarDateSchema.nullable().optional(),
        mealPlan: z.string().trim().max(64).nullable().optional(),
        nightlyRatesSar: nightlyRatesSarSchema.optional(),
        sharingNetNightlyPkr: nullableNonNegativeNetPkrSchema.optional(),
        privateRoomNetNightlyPkr: nullableNonNegativeNetPkrSchema.optional(),
      })
    )
    .max(1000)
    .optional(),
  visas: z.array(calculatorCatalogVisaSchema).max(100).optional(),
  transports: z.array(calculatorCatalogTransportSchema).max(500).optional(),
})

export const alRamlahVendorSyncPortalMetaV2Schema = z.object({
  portalMarkupStrippedPkr: z.number().finite().optional(),
  portalMarkupDetectedPkr: z.number().finite().optional(),
  commissionAppliedPkr: z.number().finite().min(0).max(500_000).optional(),
  upskyCommissionAppliedPkr: z.number().finite().optional(),
  ticketCommissionAppliedPkr: z.number().finite().min(0).max(500_000).optional(),
  ticketUmrahCommissionAppliedPkr: z
    .number()
    .finite()
    .min(0)
    .max(500_000)
    .optional(),
  ticketOtherCommissionAppliedPkr: z
    .number()
    .finite()
    .min(0)
    .max(500_000)
    .optional(),
  ticketCommissionNormalizedPkr: z
    .number()
    .finite()
    .min(0)
    .max(500_000)
    .optional(),
  priceBasis: z
    .enum(["b2b_net", "commission_gross", "public_retail"])
    .optional(),
  warnings: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
})

export const alRamlahVendorSyncReconciliationV2Schema = z.object({
  activePackageRefs: z
    .array(z.string().trim().min(1).max(160))
    .max(10_000)
    .optional(),
  activeTicketRefs: z
    .array(z.string().trim().min(1).max(160))
    .max(20_000)
    .optional(),
  scopeComplete: z.boolean().optional(),
  reconcileWithFlight: z.boolean().optional(),
  reconcileLandOnly: z.boolean().optional(),
  reconcileTickets: z.boolean().optional(),
  explicitEmptyPackageScope: z.boolean().optional(),
  explicitEmptyTicketScope: z.boolean().optional(),
  pagination: alRamlahVendorSyncReconciliationPaginationV2_1Schema.optional(),
})

const sharedTopLevelV2_1Fields = {
  schemaVersion: vendorSyncSchemaVersionSchema,
  vendor: vendorPayloadKeySchema,
  exportedAtIso: z.string().trim().min(1),
  authHealth: alRamlahVendorSyncAuthHealthV2_1Schema.optional(),
  pricingModel: alRamlahVendorSyncPricingModelV2_1Schema.optional(),
  fulfillmentPolicy: alRamlahVendorSyncFulfillmentPolicyV2_1Schema.optional(),
  discountCanary: alRamlahVendorSyncDiscountCanaryV2_1Schema.optional(),
  portalMeta: alRamlahVendorSyncPortalMetaV2Schema.optional(),
  churnedExternalIds: z
    .array(z.string().trim().min(1).max(160))
    .max(10_000)
    .optional(),
  failedIds: z
    .array(z.string().trim().min(1).max(160))
    .max(10_000)
    .optional(),
  quarantineWarnings: z
    .array(z.string().trim().min(1).max(300))
    .max(50)
    .optional(),
  quarantinedItems: z
    .array(alRamlahVendorSyncQuarantinedItemV2_1Schema)
    .max(200)
    .optional(),
  calculatorCatalog: alRamlahVendorSyncCalculatorCatalogV2Schema.optional(),
  reconciliation: alRamlahVendorSyncReconciliationV2Schema.optional(),
}

export const alRamlahVendorSyncPayloadV2Schema = z.object({
  ...sharedTopLevelV2_1Fields,
  packages: z.array(alRamlahVendorSyncPackageV2Schema).max(5000).default([]),
  tickets: z.array(alRamlahVendorSyncTicketV2Schema).max(5000).default([]),
})

export const alRamlahVendorSyncPayloadV2_1Schema =
  alRamlahVendorSyncPayloadV2Schema

/**
 * Envelope-level schema (`Spec 0063` AC-3, upgraded for `Spec 0068` `v2` / `v2.1`):
 * Validates envelope fields strictly while leaving `packages` and `tickets` as `z.unknown()`
 * so a single corrupt row is quarantined per-item instead of aborting valid sibling rows.
 */
export const vendorSyncEnvelopeSchema = z.object({
  ...sharedTopLevelV2_1Fields,
  packages: z.array(z.unknown()).max(5000).default([]),
  tickets: z.array(z.unknown()).max(5000).default([]),
})

export const vendorSyncPackageSchema = alRamlahVendorSyncPackageV2Schema
export const vendorSyncTicketSchema = alRamlahVendorSyncTicketV2Schema

export const vendorSyncRunLogSchema = z.object({
  runId: z.string().trim().min(1).max(64),
  vendor: vendorRunOrPayloadKeySchema,
  triggerKind: z.enum(["scheduled", "manual", "bootstrap", "publish_staged"]),
  phase: z.enum(["phase1_fast", "phase2_deep", "reconcile"]),
  status: z.enum([
    "running",
    "succeeded",
    "partial",
    "cooldown",
    "drop_breaker",
    "failed",
  ]),
  startedAtIso: z.string().datetime({ offset: true }).optional(),
  finishedAtIso: z.string().datetime({ offset: true }).nullable().optional(),
  httpStatus: z.number().int().min(100).max(599).nullable().optional(),
  cooldownUntilIso: z.string().datetime({ offset: true }).nullable().optional(),
  itemsFetched: z.number().int().min(0).default(0),
  itemsChanged: z.number().int().min(0).default(0),
  itemsPublished: z.number().int().min(0).default(0),
  itemsStaged: z.number().int().min(0).default(0),
  itemsQuarantined: z.number().int().min(0).default(0),
  itemsClosed: z.number().int().min(0).default(0),
  dropRatioPrev: z.number().int().min(0).nullable().optional(),
  dropRatioCurr: z.number().int().min(0).nullable().optional(),
  errorSummary: z.string().max(2000).nullable().optional(),
  failureKind: vendorFailureKindSchema.nullable().optional(),
  warningsJson: vendorSyncRunWarningsJsonSchema.nullable().optional(),
  metricsJson: z.record(z.string(), z.unknown()).optional(),
})

export const publishStagedVendorSyncSchema = z.object({
  vendor: vendorRunOrPayloadKeySchema.optional(),
  supplierId: z.string().uuid("Invalid supplier ID").optional(),
  itemKind: z.enum(["umrah_package", "group_ticket"]).optional(),
  maxItems: z.number().int().min(1).max(500).optional().default(100),
  cursor: z.string().uuid("Invalid cursor UUID").optional(),
  normalizeExistingPrefixes: z.boolean().optional().default(true),
})

export const vendorSyncRevalidateSchema = z.object({
  packagesMutated: z.boolean().default(true),
  ticketsMutated: z.boolean().default(true),
  hotelsMutated: z.boolean().default(false),
  reason: z.string().trim().min(1).max(200).optional().default("manual_revalidate"),
})

export const curateAndPublishStagedFlightGroupSchema = z.object({
  syncItemIds: z
    .array(z.string().uuid("Invalid vendor sync item ID"))
    .min(1, "Select at least one staged hotel option to publish")
    .max(50, "Cannot bundle more than 50 hotel options in one group package"),
  primarySyncItemId: z.string().uuid().optional(),
  selectedOptionRefs: z
    .array(z.string().trim().min(1).max(160))
    .max(50, "Cannot bundle more than 50 hotel options in one group package")
    .optional(),
  primaryOptionRef: z.string().trim().min(1).max(160).optional(),
  title: z.string().trim().min(2).max(200).optional(),
  tier: z.enum(["economy", "bronze", "silver", "gold", "vip_5star"]).optional(),
  markupMode: z.enum(["fixed_pkr", "percent"]).optional(),
  markupValue: z.number().int().min(0).max(50_000_000).optional(),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  totalSeatsOverride: z.number().int().min(1).max(2000).optional(),
})

export const publishStagedGroupTicketsSchema = z.object({
  syncItemIds: z
    .array(z.string().uuid("Invalid vendor sync item ID"))
    .min(1, "Select at least one staged ticket to publish")
    .max(500),
  markupMode: z.enum(["fixed_pkr", "percent"]).optional(),
  markupValue: z.number().int().min(0).max(50_000_000).optional(),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
})

export const dismissVendorSyncItemsSchema = z.object({
  syncItemIds: z
    .array(z.string().uuid("Invalid vendor sync item ID"))
    .min(1, "Select at least one item to dismiss")
    .max(1000),
})

export type AlRamlahVendorSyncAuthHealthV2_1 = z.infer<
  typeof alRamlahVendorSyncAuthHealthV2_1Schema
>
export type AlRamlahVendorSyncPricingModelV2_1 = z.infer<
  typeof alRamlahVendorSyncPricingModelV2_1Schema
>
export type AlRamlahVendorSyncFulfillmentPolicyV2_1 = z.infer<
  typeof alRamlahVendorSyncFulfillmentPolicyV2_1Schema
>
export type AlRamlahVendorSyncDiscountCanaryV2_1 = z.infer<
  typeof alRamlahVendorSyncDiscountCanaryV2_1Schema
>
export type FlightSegmentV2_1 = z.infer<
  typeof alRamlahVendorSyncFlightSegmentV2_1Schema
>
export type AlRamlahVendorSyncRoomOccupancyRulesV2_1 = z.infer<
  typeof alRamlahVendorSyncRoomOccupancyRulesV2_1Schema
>
export type AlRamlahVendorSyncQuarantinedItemV2_1 = z.infer<
  typeof alRamlahVendorSyncQuarantinedItemV2_1Schema
>
export type AlRamlahVendorSyncReconciliationPaginationV2_1 = z.infer<
  typeof alRamlahVendorSyncReconciliationPaginationV2_1Schema
>
export type AlRamlahVendorSyncStayLegV2 = z.infer<
  typeof alRamlahVendorSyncStayLegV2Schema
>
export type AlRamlahVendorSyncHotelV2 = z.infer<
  typeof alRamlahVendorSyncHotelV2Schema
>
export type AlRamlahVendorSyncHotelOptionV2 = z.infer<
  typeof alRamlahVendorSyncHotelOptionV2Schema
>
export type AlRamlahVendorSyncPackageV2 = z.infer<
  typeof alRamlahVendorSyncPackageV2Schema
>
export type AlRamlahVendorSyncTicketV2 = z.infer<
  typeof alRamlahVendorSyncTicketV2Schema
>
export type AlRamlahVendorSyncCalculatorCatalogV2 = z.infer<
  typeof alRamlahVendorSyncCalculatorCatalogV2Schema
>
export type AlRamlahVendorSyncPayloadV2 = z.infer<
  typeof alRamlahVendorSyncPayloadV2Schema
>
export type AlRamlahVendorSyncPayloadV2_1 = AlRamlahVendorSyncPayloadV2
export type VendorSyncEnvelope = z.infer<typeof vendorSyncEnvelopeSchema>
export type VendorSyncRunLogInput = z.infer<typeof vendorSyncRunLogSchema>
export type PublishStagedVendorSyncInput = z.infer<
  typeof publishStagedVendorSyncSchema
>
export type VendorSyncRevalidateInput = z.infer<
  typeof vendorSyncRevalidateSchema
>
export type CurateAndPublishStagedFlightGroupInput = z.infer<
  typeof curateAndPublishStagedFlightGroupSchema
>
export type PublishStagedGroupTicketsInput = z.infer<
  typeof publishStagedGroupTicketsSchema
>
export type DismissVendorSyncItemsInput = z.infer<
  typeof dismissVendorSyncItemsSchema
>
