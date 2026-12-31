import { z } from "zod"
import { gdsFareRulesJsonSchema } from "@/db/schema/jsonb-parsers"
import type { McpDaemonAdapter } from "@/lib/gds/types"

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ISO_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const IATA_3_RE = /^[A-Z]{3}$/
const AIRLINE_CODE_RE = /^[A-Z0-9]{2,3}$/

export const LIVE_GDS_CABINS = [
  "economy",
  "premium_economy",
  "business",
  "first",
] as const

export const LIVE_GDS_TRIP_TYPES = [
  "one_way",
  "round_trip",
  "multi_city",
] as const

export const LIVE_VERIFY_ROOM_TIERS = [
  "sharing",
  "quint",
  "quad",
  "triple",
  "double",
] as const

export const MCP_DAEMON_ADAPTERS = [
  "upsky_mcp",
  "saer_mcp",
  "tfc_mcp",
  "jinnah_mcp",
  "rahimia_mcp",
  "skypass_mcp",
  "kpt_mcp",
  "travelnetwork_mcp",
  "travelsnetwork_gds",
  "alhaider_mcp",
  "alsaboor_mcp",
  "mct_mcp",
  "amaarshoaib_mcp",
] as const satisfies readonly McpDaemonAdapter[]

const iataCodeSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => IATA_3_RE.test(v), "Enter a valid 3-letter IATA airport code.")

const isoDateSchema = z
  .string()
  .trim()
  .regex(ISO_DATE_RE, "Use YYYY-MM-DD date format.")

const optionalIataCodeSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  iataCodeSchema.optional()
)

const optionalIsoDateSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  isoDateSchema.optional()
)

const optionalAirlineSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine(
      (v) => AIRLINE_CODE_RE.test(v),
      "Airline filter must be a 2-3 character IATA code."
    )
    .optional()
)

export const liveGdsLegInputSchema = z.object({
  from: iataCodeSchema,
  to: iataCodeSchema,
  date: isoDateSchema,
})

export const liveGdsSearchInputSchema = z
  .object({
    tripType: z.enum(LIVE_GDS_TRIP_TYPES).default("round_trip"),
    origin: optionalIataCodeSchema,
    destination: optionalIataCodeSchema,
    departureDate: optionalIsoDateSchema,
    returnDate: optionalIsoDateSchema,
    legs: z.array(liveGdsLegInputSchema).min(2).max(6).optional(),
    adults: z.number().int().min(1).max(9).default(1),
    children: z.number().int().min(0).max(8).default(0),
    infants: z.number().int().min(0).max(9).default(0),
    cabin: z.enum(LIVE_GDS_CABINS).default("economy"),
    directOnly: z.boolean().optional(),
    maxStops: z.number().int().min(0).max(3).optional(),
    airline: optionalAirlineSchema,
    includeKpt: z.boolean().optional().default(false),
    includeAltDates: z.boolean().optional(),
    forceRefresh: z.boolean().optional().default(false),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.infants > data.adults) {
      ctx.addIssue({
        code: "custom",
        path: ["infants"],
        message: "Infants cannot exceed the number of adults.",
      })
    }

    if (data.tripType === "multi_city") {
      if (!data.legs || data.legs.length < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["legs"],
          message: "Multi-city search requires between 2 and 6 flight legs.",
        })
        return
      }
      data.legs.forEach((leg, idx) => {
        if (leg.from === leg.to) {
          ctx.addIssue({
            code: "custom",
            path: ["legs", idx, "to"],
            message: "Destination must differ from origin.",
          })
        }
      })
      return
    }

    if (!data.origin) {
      ctx.addIssue({
        code: "custom",
        path: ["origin"],
        message: "Origin airport code is required.",
      })
    }
    if (!data.destination) {
      ctx.addIssue({
        code: "custom",
        path: ["destination"],
        message: "Destination airport code is required.",
      })
    }
    if (data.origin && data.destination && data.origin === data.destination) {
      ctx.addIssue({
        code: "custom",
        path: ["destination"],
        message: "Destination must differ from origin.",
      })
    }
    if (!data.departureDate) {
      ctx.addIssue({
        code: "custom",
        path: ["departureDate"],
        message: "Departure date is required.",
      })
    }
    if (data.tripType === "round_trip") {
      if (!data.returnDate) {
        ctx.addIssue({
          code: "custom",
          path: ["returnDate"],
          message: "Return date is required for round-trip searches.",
        })
      } else if (data.departureDate && data.returnDate < data.departureDate) {
        ctx.addIssue({
          code: "custom",
          path: ["returnDate"],
          message: "Return date must be on or after the departure date.",
        })
      }
    }
  })

export type LiveGdsSearchInput = z.infer<typeof liveGdsSearchInputSchema>

export const liveGdsCalendarInputSchema = z.object({
  origin: iataCodeSchema,
  destination: iataCodeSchema,
  tripType: z.enum(["one_way", "round_trip"]).default("round_trip"),
  stage: z.enum(["dep", "ret"]).default("dep"),
  month: z
    .string()
    .trim()
    .regex(ISO_MONTH_RE, "Use YYYY-MM month format."),
  depDateIso: isoDateSchema,
  stayDays: z.number().int().min(1).max(90).default(14),
  cabin: z.enum(LIVE_GDS_CABINS).default("economy"),
})

export type LiveGdsCalendarInput = z.infer<typeof liveGdsCalendarInputSchema>

export const liveGdsFareRulesInputSchema = z.object({
  countId: z.number().int().finite().min(0),
  bin: z.number().int().finite().min(0),
  itIdx: z.number().int().finite().min(0),
  fareId: z.number().int().finite().min(0),
  forceLive: z.boolean().optional().default(false),
})

export type LiveGdsFareRulesInput = z.infer<typeof liveGdsFareRulesInputSchema>

export const saveLiveGdsQuoteInputSchema = z.object({
  offerToken: z
    .string()
    .trim()
    .min(1, "Offer token is required.")
    .max(200),
  suggestedRetailPkr: z
    .number()
    .int()
    .finite()
    .min(0)
    .max(500_000_000)
    .optional(),
  allowBelowMinMargin: z.boolean().optional().default(false),
  fareRulesOverride: gdsFareRulesJsonSchema.optional(),
  holdPnr: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().max(64).optional()
  ),
  expiresInMinutes: z.number().int().min(5).max(1440).optional().default(30),
})

export type SaveLiveGdsQuoteInput = z.infer<typeof saveLiveGdsQuoteInputSchema>

export const verifyLiveInventoryInputSchema = z
  .object({
    targetKind: z.enum(["umrah_package_option", "group_ticket"]),
    recordId: z.string().uuid().optional(),
    adapter: z.enum(MCP_DAEMON_ADAPTERS).optional(),
    supplierId: z.string().uuid().optional(),
    vendorExternalRef: z.string().trim().max(160).optional(),
    pkgCode: z.string().trim().max(64).optional(),
    ticketCode: z.string().trim().max(64).optional(),
    flightNumber: z.string().trim().max(64).optional(),
    departureDate: optionalIsoDateSchema,
    originCode: optionalIataCodeSchema,
    destinationCode: optionalIataCodeSchema,
    snapshotNetPkr: z
      .number()
      .int()
      .finite()
      .min(0)
      .max(500_000_000)
      .optional(),
    snapshotRetailPkr: z
      .number()
      .int()
      .finite()
      .min(0)
      .max(500_000_000)
      .nullable()
      .optional(),
    snapshotSeats: z
      .number()
      .int()
      .finite()
      .min(0)
      .max(10_000)
      .nullable()
      .optional(),
    roomTier: z.enum(LIVE_VERIFY_ROOM_TIERS).optional(),
    tolerancePkr: z.number().int().finite().min(0).max(10_000_000).optional().default(0),
  })
  .superRefine((data, ctx) => {
    if (!data.recordId) {
      if (!data.adapter) {
        ctx.addIssue({
          code: "custom",
          path: ["adapter"],
          message: "Provide a recordId or an explicit adapter for ad-hoc verification.",
        })
      }
      if (typeof data.snapshotNetPkr !== "number") {
        ctx.addIssue({
          code: "custom",
          path: ["snapshotNetPkr"],
          message: "Provide snapshotNetPkr for ad-hoc verification.",
        })
      }
    }
  })

export type VerifyLiveInventoryInput = z.infer<
  typeof verifyLiveInventoryInputSchema
>
