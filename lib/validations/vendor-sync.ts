import { z } from "zod"
import {
  getPktTodayIso,
  isValidIsoCalendarDate,
  parseIsoCalendarDateUtc,
} from "../domain/date-chaining"
import {
  QA_PLACEHOLDER_HOTEL_REGEX,
  isQaPlaceholderHotelName,
} from "../domain/hotel-canonical"
import { groupTicketSchema, type GroupTicketInput } from "./catalog"

export {
  groupTicketSchema,
  type GroupTicketInput,
  QA_PLACEHOLDER_HOTEL_REGEX,
  isQaPlaceholderHotelName,
}
export const MAX_QUARANTINE_REASON_LEN = 300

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
  hotelOptions?: ReadonlyArray<{
    makkahHotel?: { name?: string | null } | null
    madinahHotel?: { name?: string | null } | null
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
        (typeof pkg.makkahNights === "number" && Number.isFinite(pkg.makkahNights)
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

const nullableNonNegativeNetPkrSchema = z
  .number()
  .finite()
  .min(0)
  .max(500_000_000)
  .nullable()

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

export const alRamlahVendorSyncStayLegV2Schema = z.object({
  leg: z.number().int().min(1).max(10),
  city: z.enum(["makkah", "madinah"]),
  hotelName: z.string().trim().min(1).max(160),
  stars: z.number().finite().min(0).max(7).nullable().optional(),
  distanceMeters: z.number().int().min(0).max(50_000).nullable().optional(),
  isShuttle: z.boolean().optional(),
  orSimilar: z.boolean().optional(),
  nights: z.number().int().min(0).max(90),
})

export const alRamlahVendorSyncHotelV2Schema = z.object({
  name: z.string().trim().min(1).max(160),
  stars: z.number().finite().min(0).max(7).nullable(),
  distanceMeters: z.number().int().min(0).max(50_000).nullable(),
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
  flightNumber: z.string().trim().min(1).max(32),
  departureDate: isoCalendarDateSchema,
  departureTime: z.string().trim().max(32).nullable(),
  arrivalTime: z.string().trim().max(32).nullable(),
  arrivesNextDay: z.boolean().optional(),
  baggage: z.string().trim().max(160).nullable(),
  mealIncluded: z
    .boolean()
    .nullable()
    .transform((v) => Boolean(v)),
  isDirect: z.boolean(),
})

export const alRamlahVendorSyncReturnFlightV2Schema = z.object({
  flightNumber: z.string().trim().min(1).max(32),
  departureDate: isoCalendarDateSchema,
  departureTime: z.string().trim().max(32).nullable(),
  arrivalTime: z.string().trim().max(32).nullable(),
  arrivesNextDay: z.boolean().optional(),
  baggage: z.string().trim().max(160).nullable(),
})

export const alRamlahVendorSyncPackageV2Schema = z
  .object({
    vendorExternalRef: z.string().trim().min(1).max(160),
    flightGroupKey: z.string().trim().min(1).max(160),
    upstreamSource: z.string().trim().max(64).nullable().optional().default(null),
    packageMode: z.enum(["with_flight", "land_only"]),
    title: z.string().trim().min(1).max(240),
    durationDays: z.number().int().min(0).max(120),
    makkahNights: z.number().int().min(0).max(90),
    madinahNights: z.number().int().min(0).max(90),
    gatewayCode: z.string().trim().min(2).max(8).toUpperCase(),
    arrivalAirportCode: z.string().trim().min(2).max(8).toUpperCase(),
    returnAirportCode: z.string().trim().max(8).toUpperCase().nullable(),
    sectorSummary: z.string().trim().max(120),
    airlineName: z.string().trim().min(1).max(120),
    airlineIataCode: nullableAirlineCodeSchema,
    outboundFlight: alRamlahVendorSyncOutboundFlightV2Schema.nullable(),
    returnFlight: alRamlahVendorSyncReturnFlightV2Schema.nullable(),
    seatsAvailable: z.number().int().min(0).max(2000),
    makkahHotel: alRamlahVendorSyncHotelV2Schema,
    madinahHotel: alRamlahVendorSyncHotelV2Schema.nullable(),
    stays: z.array(alRamlahVendorSyncStayLegV2Schema).max(10).optional(),
    includesVisa: z.boolean(),
    includesTransport: z.boolean(),
    includesZiyarat: z.boolean(),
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
    category: z.enum([
      "umrah",
      "ksa_one_way",
      "uae_one_way",
      "gulf_other",
      "uk_other",
    ]),
    isRoundTrip: z.boolean(),
    originCode: z.string().trim().min(2).max(8).toUpperCase(),
    destinationCode: z.string().trim().min(2).max(8).toUpperCase(),
    sector: z.string().trim().min(3).max(64),
    airlineName: z.string().trim().min(1).max(120),
    airlineIataCode: nullableAirlineCodeSchema,
    outboundFlightNumber: z.string().trim().min(1).max(32),
    outboundDate: isoCalendarDateSchema,
    outboundTime: z.string().trim().max(16).nullable(),
    returnFlightNumber: z.string().trim().max(32).nullable(),
    returnDate: isoCalendarDateSchema.nullable(),
    returnTime: z.string().trim().max(16).nullable(),
    baggage: z.string().trim().max(160).nullable(),
    mealIncluded: z.boolean(),
    seatsAvailable: z.number().int().min(0).max(2000),
    trueNetPkr: z.object({
      adult: z.number().finite().positive().max(500_000_000),
      child: nullableNonNegativeNetPkrSchema,
      infant: nullableNonNegativeNetPkrSchema,
    }),
  })
  .superRefine((data, ctx) => {
    if (data.isRoundTrip && (!data.returnDate || data.returnDate.trim() === "")) {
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

export const alRamlahVendorSyncCalculatorCatalogV2Schema = z.object({
  hotels: z
    .array(
      z.object({
        vendorHotelRef: z.string().trim().min(1).max(160),
        name: z.string().trim().min(1).max(160),
        city: z.enum(["makkah", "madinah"]),
        stars: z.number().finite().min(0).max(7).nullable(),
        distanceMeters: z.number().int().min(0).max(50_000).nullable(),
        isShuttle: z.boolean(),
        road: z.string().trim().max(160).nullable().optional().default(null),
        orSimilar: z.boolean().optional(),
        googleMapsUrl: z.string().trim().max(2048).nullable().optional(),
        latitude: z.number().finite().min(-90).max(90).nullable().optional(),
        longitude: z.number().finite().min(-180).max(180).nullable().optional(),
        images: z.array(z.string().trim().min(1).max(2048)).max(20).optional(),
        sharingNetNightlyPkr: nullableNonNegativeNetPkrSchema.optional(),
        privateRoomNetNightlyPkr: nullableNonNegativeNetPkrSchema.optional(),
      })
    )
    .max(1000)
    .optional(),
  visas: z
    .array(
      z.object({
        vendorVisaRef: z.string().trim().min(1).max(160),
        title: z.string().trim().min(1).max(200),
        includesTransport: z.boolean(),
        adultNetPkr: z.number().finite().positive().max(500_000_000),
        childNetPkr: nullableNonNegativeNetPkrSchema,
        infantNetPkr: nullableNonNegativeNetPkrSchema,
      })
    )
    .max(100)
    .optional(),
  transports: z
    .array(
      z.object({
        vendorTransportRef: z.string().trim().min(1).max(160),
        vehicle: z.string().trim().min(1).max(160),
        route: z.string().trim().min(1).max(240),
        netPkr: z.number().finite().positive().max(500_000_000),
      })
    )
    .max(500)
    .optional(),
})

export const alRamlahVendorSyncPortalMetaV2Schema = z.object({
  portalMarkupStrippedPkr: z.number().finite().optional(),
  portalMarkupDetectedPkr: z.number().finite().optional(),
  commissionAppliedPkr: z.number().finite().min(0).max(500_000).optional(),
  upskyCommissionAppliedPkr: z.number().finite().optional(),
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
})

export const alRamlahVendorSyncPayloadV2Schema = z.object({
  schemaVersion: z.literal("al-ramlah-vendor-sync/v2"),
  vendor: z.enum(["upsky", "saer", "tfctours", "jinnah", "rahimia"]),
  exportedAtIso: z.string().trim().min(1),
  portalMeta: alRamlahVendorSyncPortalMetaV2Schema.optional(),
  packages: z.array(alRamlahVendorSyncPackageV2Schema).max(5000).default([]),
  tickets: z.array(alRamlahVendorSyncTicketV2Schema).max(5000).default([]),
  calculatorCatalog: alRamlahVendorSyncCalculatorCatalogV2Schema.optional(),
  reconciliation: alRamlahVendorSyncReconciliationV2Schema.optional(),
})

/**
 * Envelope-level schema (`Spec 0063` AC-3):
 * Validates envelope fields strictly while leaving `packages` and `tickets` as `z.unknown()`
 * so a single corrupt row is quarantined per-item instead of aborting valid sibling rows.
 */
export const vendorSyncEnvelopeSchema = z.object({
  schemaVersion: z.literal("al-ramlah-vendor-sync/v2"),
  vendor: z.enum(["upsky", "saer", "tfctours", "jinnah", "rahimia"]),
  exportedAtIso: z.string().trim().min(1),
  portalMeta: alRamlahVendorSyncPortalMetaV2Schema.optional(),
  packages: z.array(z.unknown()).max(5000).default([]),
  tickets: z.array(z.unknown()).max(5000).default([]),
  calculatorCatalog: alRamlahVendorSyncCalculatorCatalogV2Schema.optional(),
  reconciliation: alRamlahVendorSyncReconciliationV2Schema.optional(),
})

export const vendorSyncPackageSchema = alRamlahVendorSyncPackageV2Schema
export const vendorSyncTicketSchema = alRamlahVendorSyncTicketV2Schema

export const vendorSyncRunLogSchema = z.object({
  runId: z.string().trim().min(1).max(64),
  vendor: z.enum(["upsky", "saer", "tfc", "jinnah", "rahimia"]),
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
  metricsJson: z.record(z.string(), z.unknown()).optional(),
})

export const publishStagedVendorSyncSchema = z.object({
  vendor: z
    .enum(["upsky", "saer", "tfc", "tfctours", "jinnah", "rahimia"])
    .optional(),
  supplierId: z.string().uuid("Invalid supplier ID").optional(),
  normalizeExistingPrefixes: z.boolean().optional().default(true),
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
export type VendorSyncEnvelope = z.infer<typeof vendorSyncEnvelopeSchema>
export type VendorSyncRunLogInput = z.infer<typeof vendorSyncRunLogSchema>
export type PublishStagedVendorSyncInput = z.infer<
  typeof publishStagedVendorSyncSchema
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
