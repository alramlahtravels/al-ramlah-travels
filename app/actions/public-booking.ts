"use server"

import { randomBytes } from "node:crypto"
import { headers } from "next/headers"
import { and, eq, gte, inArray, ne } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction, type DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import {
  parseFlightSegmentsJsonb,
  parseRoomOccupancyRulesJsonb,
  parseStayLegsJsonb,
} from "@/db/schema/jsonb-parsers"
import {
  getTodayPktIso,
  isStrictIsoCalendarDate,
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import {
  getExpectedAirportsForSequence,
  inferCitySequenceFromStays,
} from "@/lib/domain/date-chaining"
import {
  buildCustomInquirySnapshot,
  captureGroupPackageSnapshotTx,
  captureGroupTicketSnapshotTx,
} from "@/lib/domain/inquiry-snapshot"
import { addDaysToIsoDate } from "@/lib/domain/vendor-sync"
import { buildHonestFlightSector } from "@/lib/umrah/display-formatters"
import { computeDefaultDepositRequiredPkr } from "@/lib/domain/payment-ledger"
import {
  decryptDocumentPortalPath,
  PILGRIM_DOCUMENT_TYPES,
} from "@/lib/domain/pilgrim-documents"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"
import {
  formatWhatsAppAttributionSuffix,
  sanitizeAttributionInput,
  type AttributionPayload,
} from "@/lib/seo/utm"
import { resolveServerBookingOptionPricing } from "@/lib/umrah/flight-matrix-engine"
import {
  resolveWholeRoomMultipleValidation,
  type RoomOccupancyRules,
} from "@/lib/umrah/vendor-winner-comparator"

class BookingRoomValidationError extends Error {
  readonly fieldErrors?: Record<string, string>

  constructor(message: string, fieldErrors?: Record<string, string>) {
    super(message)
    this.name = "BookingRoomValidationError"
    this.fieldErrors = fieldErrors
  }
}

export interface InstantCatalogBookingResult {
  success: boolean
  referenceNumber?: string
  applicationId?: string
  agreedTotalPkr?: number
  summaryLabel?: string
  statusPath?: string
  documentPortalPath?: string | null
  whatsappHref?: string
  idempotentReplay?: boolean
  error?: string
  fieldErrors?: Record<string, string>
}

function tryDecryptPortalPath(
  encrypted: string | null | undefined
): string | null {
  if (!encrypted) return null
  try {
    return decryptDocumentPortalPath(encrypted) ?? null
  } catch {
    return null
  }
}

const CROCKFORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

function buildCsprngApplicationReference(now: Date = new Date()): string {
  const datePart = getTodayPktIso(now).replace(/-/g, "")
  const bytes = randomBytes(6)
  let bits = 0n
  for (const byte of bytes) {
    bits = (bits << 8n) | BigInt(byte)
  }
  let code = ""
  for (let i = 0; i < 10; i++) {
    const idx = Number(bits & 31n)
    code = CROCKFORD_ALPHABET[idx] + code
    bits >>= 5n
  }
  return `ART-${datePart}-${code}`
}

async function allocateUniqueReferenceNumber(
  executor: DbOrTx
): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = buildCsprngApplicationReference()
    const existing = await executor.query.applications.findFirst({
      where: eq(schema.applications.referenceNumber, candidate),
      columns: { id: true },
    })
    if (!existing) {
      return candidate
    }
  }
  throw new Error("Unable to allocate unique reference number. Please retry.")
}

function computeInclusiveDaysStrict(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number)
  const [y2, m2, d2] = endIso.split("-").map(Number)
  const t1 = Date.UTC(y1!, m1! - 1, d1!)
  const t2 = Date.UTC(y2!, m2! - 1, d2!)
  return Math.max(1, Math.floor((t2 - t1) / 86_400_000) + 1)
}

function coerceAirportCode(
  val: string | null | undefined
): "JED" | "MED" | null {
  if (val === "JED" || val === "MED") return val
  return null
}

function hasTriggeredHoneypot(rawInput: unknown): boolean {
  if (!rawInput || typeof rawInput !== "object") return false
  const record = rawInput as Record<string, unknown>
  return (
    (typeof record.honeypot === "string" &&
      record.honeypot.trim().length > 0) ||
    (typeof record.website === "string" && record.website.trim().length > 0) ||
    (typeof record.websiteUrl === "string" &&
      record.websiteUrl.trim().length > 0)
  )
}

function collectZodFieldErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form"
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message
    }
  }
  return fieldErrors
}

async function resolveClientIp(rawInput: unknown): Promise<string> {
  try {
    const reqHeaders = await headers()
    return extractClientIp(reqHeaders)
  } catch {
    if (
      process.env.NODE_ENV !== "production" &&
      rawInput &&
      typeof rawInput === "object" &&
      "_testIp" in rawInput &&
      typeof (rawInput as { _testIp?: unknown })._testIp === "string"
    ) {
      const candidate = (rawInput as { _testIp: string })._testIp.trim()
      if (candidate.length > 0 && candidate.length <= 64) {
        return candidate
      }
    }
    return "127.0.0.1"
  }
}

async function resolvePersistedAttribution(
  rawAttribution: Record<string, unknown>
): Promise<AttributionPayload> {
  const base = sanitizeAttributionInput(rawAttribution)
  if (base.landingPage || base.httpReferrer) {
    return base
  }
  try {
    const reqHeaders = await headers()
    const referer = reqHeaders.get("referer")
    if (!referer) return base
    const parsedUrl = new URL(referer)
    const host = parsedUrl.hostname.toLowerCase()
    const isSelfOrigin =
      host === "alramlahtravels.com" ||
      host === "www.alramlahtravels.com" ||
      host === "localhost" ||
      host === "127.0.0.1"
    if (isSelfOrigin) {
      return sanitizeAttributionInput({
        ...base,
        landingPage: `${parsedUrl.pathname}${parsedUrl.search}`,
      })
    }
    return sanitizeAttributionInput({
      ...base,
      httpReferrer: referer,
    })
  } catch {
    return base
  }
}

function isUniqueViolationOnColumn(err: unknown, columnHint: string): boolean {
  if (!err || typeof err !== "object") return false
  const candidate = err as {
    code?: unknown
    detail?: unknown
    constraint?: unknown
    cause?: unknown
  }
  const checkSingle = (obj: {
    code?: unknown
    detail?: unknown
    constraint?: unknown
  }): boolean => {
    if (obj.code !== "23505") return false
    const text =
      `${String(obj.constraint ?? "")} ${String(obj.detail ?? "")}`.toLowerCase()
    return text.includes(columnHint.toLowerCase())
  }
  if (checkSingle(candidate)) return true
  if (candidate.cause && typeof candidate.cause === "object") {
    return checkSingle(
      candidate.cause as {
        code?: unknown
        detail?: unknown
        constraint?: unknown
      }
    )
  }
  return false
}

async function insertInitialTravellerSlotsTx(
  tx: DbOrTx,
  applicationId: string,
  passengers: { adults: number; children: number; infants: number },
  now: Date
): Promise<void> {
  const adults = Math.max(0, Math.floor(passengers.adults))
  const children = Math.max(0, Math.floor(passengers.children))
  const infants = Math.max(0, Math.floor(passengers.infants))

  const slots: Array<{
    applicationId: string
    slotIndex: number
    category: "adult" | "child" | "infant"
    categoryOrdinal: number
    createdAt: Date
    updatedAt: Date
  }> = []

  let slotIndex = 1
  for (let i = 1; i <= adults; i++) {
    slots.push({
      applicationId,
      slotIndex: slotIndex++,
      category: "adult",
      categoryOrdinal: i,
      createdAt: now,
      updatedAt: now,
    })
  }
  for (let i = 1; i <= children; i++) {
    slots.push({
      applicationId,
      slotIndex: slotIndex++,
      category: "child",
      categoryOrdinal: i,
      createdAt: now,
      updatedAt: now,
    })
  }
  for (let i = 1; i <= infants; i++) {
    slots.push({
      applicationId,
      slotIndex: slotIndex++,
      category: "infant",
      categoryOrdinal: i,
      createdAt: now,
      updatedAt: now,
    })
  }

  if (slots.length === 0) return

  const insertedTravellers = await tx
    .insert(schema.applicationTravellers)
    .values(slots)
    .onConflictDoNothing()
    .returning({ id: schema.applicationTravellers.id })

  const docsToInsert: Array<typeof schema.applicationDocuments.$inferInsert> =
    []
  for (const trav of insertedTravellers) {
    for (const docType of PILGRIM_DOCUMENT_TYPES) {
      docsToInsert.push({
        applicationId,
        travellerId: trav.id,
        docType,
        status: "missing",
        createdAt: now,
        updatedAt: now,
      })
    }
  }

  if (docsToInsert.length > 0) {
    await tx
      .insert(schema.applicationDocuments)
      .values(docsToInsert)
      .onConflictDoNothing()
  }
}

const strictPhoneString = z
  .string()
  .trim()
  .min(7, "Please enter a valid phone number")
  .max(32, "Phone number is too long")
  .refine((val) => normalizePublicPhone(val) !== null, {
    message:
      "Enter a valid Pakistani (03XX XXXXXXX) or international (+44 / +1 / +966 / +971) number",
  })

const optionalStringField = z
  .union([z.string(), z.null(), z.undefined()])
  .optional()

const sharedBookingFields = {
  adults: z
    .number()
    .int()
    .min(1, "At least 1 adult traveller is required")
    .max(30, "For groups over 30 adults, please contact our group desk"),
  children: z.number().int().min(0).max(20).default(0),
  infants: z.number().int().min(0).max(10).default(0),
  customerName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must not exceed 120 characters"),
  customerPhone: strictPhoneString,
  customerWhatsapp: optionalStringField.refine(
    (val) => !val || !val.trim() || normalizePublicPhone(val) !== null,
    { message: "Enter a valid WhatsApp phone number" }
  ),
  customerCity: z
    .string()
    .trim()
    .min(2, "City is required")
    .max(100, "City cannot exceed 100 characters"),
  customerEmail: optionalStringField.refine(
    (val) =>
      !val || !val.trim() || z.string().email().safeParse(val.trim()).success,
    { message: "Enter a valid email address" }
  ),
  specialRequests: optionalStringField,
  clientSubmissionId: z
    .string()
    .trim()
    .min(8)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "Invalid submission key"),
  utmSource: optionalStringField,
  utmMedium: optionalStringField,
  utmCampaign: optionalStringField,
  utmContent: optionalStringField,
  utmTerm: optionalStringField,
  landingPage: optionalStringField,
  httpReferrer: optionalStringField,
}

const umrahPackageInstantSchema = z.object({
  kind: z.literal("umrah_package"),
  packageId: z.string().uuid("Invalid Umrah package ID"),
  departureId: z
    .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
    .optional(),
  optionCode: z.union([z.string().trim().max(160), z.null()]).optional(),
  roomType: z.enum(["sharing", "quint", "quad", "triple", "double"]),
  preferredArrivalDate: z
    .union([z.string().trim(), z.null(), z.undefined()])
    .optional()
    .refine((val) => !val || !val.trim() || isStrictIsoCalendarDate(val.trim()), {
      message: "Please select a valid preferred KSA arrival date",
    }),
  ownFlightDetails: z
    .union([
      z
        .string()
        .trim()
        .max(300, "Own flight details must not exceed 300 characters"),
      z.null(),
      z.undefined(),
    ])
    .optional(),
  ...sharedBookingFields,
  childrenWithoutBed: z.number().int().min(0).max(20).default(0),
})

const groupTicketInstantSchema = z.object({
  kind: z.literal("group_ticket"),
  ticketId: z.string().uuid("Invalid group ticket ID"),
  ...sharedBookingFields,
})

const customFlightLegSchema = z.object({
  originCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Select a valid 3-letter origin airport code"),
  destinationCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Select a valid 3-letter destination airport code"),
  departureDate: z
    .string()
    .trim()
    .refine((val) => isStrictIsoCalendarDate(val), {
      message: "Select a valid departure date (YYYY-MM-DD)",
    }),
})

const customFlightQuoteSchema = z.object({
  kind: z.literal("custom_flight_quote"),
  tripMode: z.enum(["return", "oneway", "multicity"]),
  cabinClass: z.enum(["economy", "premium_economy", "business", "first"]),
  legs: z
    .array(customFlightLegSchema)
    .min(1, "At least one flight leg is required")
    .max(5, "Maximum 5 multi-city flight legs"),
  returnDate: z
    .union([z.string().trim(), z.null(), z.undefined()])
    .optional()
    .refine(
      (val) => !val || !val.trim() || isStrictIsoCalendarDate(val.trim()),
      {
        message: "Select a valid return date (YYYY-MM-DD)",
      }
    ),
  preferredAirline: optionalStringField,
  ...sharedBookingFields,
})

const instantCatalogBookingSchema = z
  .discriminatedUnion("kind", [
    umrahPackageInstantSchema,
    groupTicketInstantSchema,
    customFlightQuoteSchema,
  ])
  .refine((data) => data.infants <= data.adults, {
    message: "Number of infants (<2 yrs) cannot exceed accompanying adults",
    path: ["infants"],
  })
  .refine(
    (data) =>
      data.kind !== "umrah_package" ||
      data.children + (data.childrenWithoutBed ?? 0) <= 20,
    {
      message: "Total children (with and without bed) cannot exceed 20",
      path: ["childrenWithoutBed"],
    }
  )
  .superRefine((data, ctx) => {
    if (data.kind !== "custom_flight_quote") return

    if (data.tripMode === "multicity" && data.legs.length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["legs"],
        message: "Multi-city requests require at least 2 flight legs",
      })
    }

    for (let i = 0; i < data.legs.length; i++) {
      const leg = data.legs[i]!
      if (leg.originCode === leg.destinationCode) {
        ctx.addIssue({
          code: "custom",
          path: ["legs", i, "destinationCode"],
          message: "Destination airport must differ from origin airport",
        })
      }
      if (
        i > 0 &&
        leg.departureDate < data.legs[i - 1]!.departureDate
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["legs", i, "departureDate"],
          message: `Flight ${i + 1} departure must be on or after Flight ${i}`,
        })
      }
    }

    if (data.tripMode === "return") {
      const ret = typeof data.returnDate === "string" ? data.returnDate.trim() : ""
      if (!ret) {
        ctx.addIssue({
          code: "custom",
          path: ["returnDate"],
          message: "Select a return date for a round-trip flight quote",
        })
      } else if (data.legs[0] && ret < data.legs[0].departureDate) {
        ctx.addIssue({
          code: "custom",
          path: ["returnDate"],
          message: "Return date must be on or after departure date",
        })
      }
    }
  })

/**
 * Authoritative instant catalog reservation action (`Spec 0032` / `OD-12` / `Spec 0034`):
 * Supports both Flight-Matrix / Group Umrah packages (`kind: "umrah_package"`) and
 * standalone Group Air Tickets (`kind: "group_ticket"`).
 * Recomputes retail & supplier net totals server-side, enforces minimum private room bed
 * occupancy & `childrenWithoutBed` pricing, creates `applications` + `application_travellers` +
 * 3 checklist docs per traveller without pre-minting unpaid document portal tokens, and returns
 * `/track?trackRef=...` + sanitized `wa.me` concierge deep link.
 */
export async function createInstantCatalogBookingAction(
  rawInput: unknown
): Promise<InstantCatalogBookingResult> {
  if (hasTriggeredHoneypot(rawInput)) {
    return {
      success: false,
      error: "Unable to process booking. Please refresh and try again.",
    }
  }

  const parsed = instantCatalogBookingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid booking parameters.",
      fieldErrors: collectZodFieldErrors(parsed.error),
    }
  }

  const data = parsed.data
  const [settings] = await db.select().from(schema.agencySettings).limit(1)
  const agencyWhatsapp = settings?.primaryWhatsapp ?? "923274029701"

  const existingReplay = await db.query.applications.findFirst({
    where: eq(schema.applications.clientSubmissionId, data.clientSubmissionId),
  })
  if (existingReplay) {
    const existingTotal = existingReplay.agreedTotalPkr ?? 0
    const summaryLabel =
      existingReplay.customerPriceNotes ??
      `Booking ${existingReplay.referenceNumber}`
    const waText = `Assalam-o-Alaikum Al Ramlah Travels! I have submitted a booking.\nReference: *${existingReplay.referenceNumber}*\nPilgrim: ${existingReplay.customerName}\nTotal: PKR ${existingTotal.toLocaleString()}`
    return {
      success: true,
      idempotentReplay: true,
      referenceNumber: existingReplay.referenceNumber,
      applicationId: existingReplay.id,
      agreedTotalPkr: existingTotal,
      summaryLabel,
      statusPath: `/track?trackRef=${encodeURIComponent(existingReplay.referenceNumber)}`,
      documentPortalPath:
        existingReplay.status === "approved"
          ? tryDecryptPortalPath(existingReplay.documentPortalTokenEncrypted)
          : null,
      whatsappHref: toWaMeUrl(agencyWhatsapp, waText),
    }
  }

  const clientIp = await resolveClientIp(rawInput)
  const rl = await enforceRateLimit("public:booking-submit", clientIp, {
    max: 12,
    windowSec: 600,
  })
  if (!rl.allowed) {
    return {
      success: false,
      error:
        "Too many booking requests from your network. Please wait a few minutes and try again.",
    }
  }

  const normalizedPhone = normalizePublicPhone(data.customerPhone)
  if (!normalizedPhone) {
    return {
      success: false,
      error: "Please enter a valid phone number.",
      fieldErrors: { customerPhone: "Please enter a valid phone number." },
    }
  }

  const whatsappRaw =
    typeof data.customerWhatsapp === "string"
      ? data.customerWhatsapp.trim()
      : ""
  const normalizedWhatsapp = whatsappRaw
    ? normalizePublicPhone(whatsappRaw)
    : normalizedPhone

  const emailTrimmed =
    typeof data.customerEmail === "string" && data.customerEmail.trim()
      ? data.customerEmail.trim()
      : null
  const specialReqTrimmed =
    typeof data.specialRequests === "string" && data.specialRequests.trim()
      ? data.specialRequests.trim().slice(0, 1500)
      : null

  const { adults, children, infants } = data
  const bedAndSeatCount = adults + children
  const totalPassportCount = adults + children + infants
  const todayPktIso = getTodayPktIso()

  const resolvedAttribution = await resolvePersistedAttribution({
    utmSource: data.utmSource,
    utmMedium: data.utmMedium,
    utmCampaign: data.utmCampaign,
    utmContent: data.utmContent,
    utmTerm: data.utmTerm,
    landingPage: data.landingPage,
    httpReferrer: data.httpReferrer,
  })

  try {
    if (data.kind === "umrah_package") {
      const serverPricing = await resolveServerBookingOptionPricing({
        packageId: data.packageId,
        departureId: data.departureId || null,
        optionCode: data.optionCode ?? null,
        roomType: data.roomType,
      })

      if (!serverPricing) {
        return {
          success: false,
          error:
            "Selected Umrah flight package or hotel combination is currently unavailable.",
        }
      }

      if (serverPricing.unitRetailPkr <= 0) {
        return {
          success: false,
          error:
            "Selected room occupancy tier is available On Request only. Please choose a published room tier or contact our concierge.",
        }
      }

      const isLandOnly = serverPricing.packageMode === "land_only"
      const cleanPreferredArrivalDate =
        typeof data.preferredArrivalDate === "string" &&
        data.preferredArrivalDate.trim().length > 0
          ? data.preferredArrivalDate.trim()
          : null
      const cleanOwnFlightDetails =
        typeof data.ownFlightDetails === "string" &&
        data.ownFlightDetails.trim().length > 0
          ? data.ownFlightDetails.trim().slice(0, 300)
          : null

      if (cleanPreferredArrivalDate && cleanPreferredArrivalDate < todayPktIso) {
        return {
          success: false,
          error:
            "Preferred KSA arrival date must be today or an upcoming date.",
          fieldErrors: {
            preferredArrivalDate:
              "Preferred KSA arrival date must be today or an upcoming date.",
          },
        }
      }

      const landOnlyArrivalDate = isLandOnly ? cleanPreferredArrivalDate : null
      const landOnlyDepartureDate =
        isLandOnly && landOnlyArrivalDate
          ? addDaysToIsoDate(
              landOnlyArrivalDate,
              Math.max(1, serverPricing.durationDays - 1)
            )
          : null

      const childrenWithBed = data.children
      const childrenWithoutBed = data.childrenWithoutBed ?? 0
      const totalChildren = childrenWithBed + childrenWithoutBed
      const hotelBedCount = adults + childrenWithBed
      const pkgBedAndSeatCount = adults + totalChildren
      const pkgTotalPassportCount = pkgBedAndSeatCount + infants

      if (
        childrenWithoutBed > 0 &&
        serverPricing.childWithoutBedRetailPkr <= 0
      ) {
        return {
          success: false,
          error:
            "Child-Without-Bed pricing is not available for this option. Please add children with bed or request a custom quote.",
          fieldErrors: {
            childrenWithoutBed:
              "Child-Without-Bed pricing is unavailable for this option.",
          },
        }
      }

      const txResult = await withTransaction(async (tx) => {
        const [pkgRow] = await tx
          .select()
          .from(schema.groupPackages)
          .where(
            and(
              eq(schema.groupPackages.id, serverPricing.packageId),
              eq(schema.groupPackages.isActive, true)
            )
          )
          .limit(1)

        if (!pkgRow) {
          throw new Error("Selected Umrah package is no longer active.")
        }

        const roomRules: RoomOccupancyRules = parseRoomOccupancyRulesJsonb(
          pkgRow.roomOccupancyRulesJson
        )
        const roomValidation = resolveWholeRoomMultipleValidation(
          data.roomType,
          hotelBedCount,
          roomRules
        )
        if (!roomValidation.valid) {
          const message =
            roomValidation.message ??
            `Selected ${data.roomType.toUpperCase()} room does not match required occupancy rules.`
          throw new BookingRoomValidationError(message, {
            roomType: message,
          })
        }

        let liveDeparture:
          typeof schema.groupDepartures.$inferSelect | undefined
        if (serverPricing.departureId) {
          const [dep] = await tx
            .select()
            .from(schema.groupDepartures)
            .where(
              and(
                eq(schema.groupDepartures.id, serverPricing.departureId),
                eq(schema.groupDepartures.packageId, serverPricing.packageId)
              )
            )
            .limit(1)
          if (!dep) {
            throw new Error(
              "Selected departure batch does not belong to this Umrah package."
            )
          }
          if (dep.status !== "open" && dep.status !== "filling_fast") {
            throw new Error(
              "This departure batch is closed or sold out. Please select another departure."
            )
          }
          if (dep.departureDate < todayPktIso) {
            throw new Error(
              "This departure date has already passed. Please choose an upcoming flight."
            )
          }
          const seatsLeft = dep.totalSeats - dep.bookedSeats
          if (seatsLeft < pkgBedAndSeatCount) {
            throw new Error(
              `Only ${Math.max(0, seatsLeft)} seat(s) remain on ${dep.batchCode}, which cannot accommodate ${pkgBedAndSeatCount} seated pilgrim(s).`
            )
          }
          liveDeparture = dep
        }

        const hasUnpricedInfant =
          infants > 0 && serverPricing.infantRetailPkr <= 0
        const agreedTotalPkr =
          hotelBedCount * serverPricing.unitRetailPkr +
          childrenWithoutBed * serverPricing.childWithoutBedRetailPkr +
          infants * serverPricing.infantRetailPkr
        const effectiveInfantNetPkr =
          serverPricing.infantNetPkr !== null && serverPricing.infantNetPkr > 0
            ? serverPricing.infantNetPkr
            : serverPricing.infantRetailPkr
        const effectiveChildWithoutBedNetPkr =
          serverPricing.childWithoutBedNetPkr !== null &&
          serverPricing.childWithoutBedNetPkr > 0
            ? serverPricing.childWithoutBedNetPkr
            : serverPricing.childWithoutBedRetailPkr
        const supplierNetCostPkr =
          serverPricing.unitNetPkr !== null && serverPricing.unitNetPkr > 0
            ? hotelBedCount * serverPricing.unitNetPkr +
              childrenWithoutBed * effectiveChildWithoutBedNetPkr +
              infants * effectiveInfantNetPkr
            : 0
        const commissionPkr =
          supplierNetCostPkr > 0
            ? Math.max(0, agreedTotalPkr - supplierNetCostPkr)
            : 0

        const referenceNumber = await allocateUniqueReferenceNumber(tx)
        const now = new Date()

        const hotelPairLabel = serverPricing.madinahHotelName
          ? `${serverPricing.makkahHotelName} & ${serverPricing.madinahHotelName}`
          : serverPricing.makkahHotelName

        const flightLegParts = [
          serverPricing.batchCode ? `Batch ${serverPricing.batchCode}` : null,
          serverPricing.outboundFlightNumber || serverPricing.returnFlightNumber
            ? [
                serverPricing.outboundFlightNumber,
                serverPricing.returnFlightNumber,
              ]
                .filter(Boolean)
                .join(" / ")
            : null,
        ].filter(Boolean)
        const flightSummarySuffix =
          flightLegParts.length > 0 ? ` (${flightLegParts.join(" · ")})` : ""

        const paxBreakdownParts = [
          `${adults} adult(s)`,
          childrenWithBed > 0 ? `${childrenWithBed} child(ren) with bed` : null,
          childrenWithoutBed > 0
            ? `${childrenWithoutBed} child(ren) without bed`
            : null,
          infants > 0 ? `${infants} infant(s)` : null,
        ].filter(Boolean)

        const summaryLabel = `${serverPricing.packageTitle} · ${hotelPairLabel} (${data.roomType.toUpperCase()})`
        const customerPriceNotes = isLandOnly
          ? `Land-Only Umrah Package: ${serverPricing.packageTitle} [Option ${serverPricing.optionCode}: ${hotelPairLabel}] (Room Tier: ${data.roomType.toUpperCase()}) — ${paxBreakdownParts.join(", ")} (${hotelBedCount} hotel bed(s); own flights arranged separately${
              landOnlyArrivalDate
                ? `; preferred KSA arrival ${landOnlyArrivalDate}`
                : ""
            }).${
              hasUnpricedInfant
                ? " Excl. On-Request Infant Fare — concierge confirmation required."
                : " Booking pending concierge confirmation and deposit verification."
            }`
          : `Group Package: ${serverPricing.packageTitle}${flightSummarySuffix} [Option ${serverPricing.optionCode}: ${hotelPairLabel}] (Room Tier: ${data.roomType.toUpperCase()}) — ${paxBreakdownParts.join(", ")} (${hotelBedCount} hotel bed(s), ${pkgBedAndSeatCount} flight seat(s)).${
              hasUnpricedInfant
                ? " Excl. On-Request Infant Fare — concierge confirmation required."
                : " Seats are soft-held pending deposit verification."
            }`

        const derivedStayLegs =
          serverPricing.stays && serverPricing.stays.length > 0
            ? serverPricing.stays
            : parseStayLegsJsonb(pkgRow.stayLegsJson)
        const derivedCitySequence =
          serverPricing.citySequence ??
          inferCitySequenceFromStays(
            derivedStayLegs,
            isLandOnly
              ? null
              : (liveDeparture?.arrivalAirportCode ??
                  serverPricing.arrivalAirportCode ??
                  null)
          )
        const expectedAirports = derivedCitySequence
          ? getExpectedAirportsForSequence(derivedCitySequence)
          : { entryAirport: "JED" as const, exitAirport: "JED" as const }
        const resolvedEntryAirport = isLandOnly
          ? null
          : (coerceAirportCode(
              liveDeparture?.arrivalAirportCode ??
                serverPricing.arrivalAirportCode
            ) ?? expectedAirports.entryAirport)
        const resolvedExitAirport = isLandOnly
          ? null
          : expectedAirports.exitAirport
        const resolvedFlightRouteType: "direct" | "connecting" | null =
          isLandOnly
            ? null
            : liveDeparture?.isDirect === false ||
                (liveDeparture?.stopsCount ?? 0) > 0 ||
                serverPricing.isDirect === false ||
                (serverPricing.stopsCount ?? 0) > 0
              ? "connecting"
              : "direct"

        const snapshotBundle = await captureGroupPackageSnapshotTx(tx, {
          packageRow: pkgRow,
          departureRow: isLandOnly ? null : (liveDeparture ?? null),
          supplierId: serverPricing.supplierId ?? pkgRow.supplierId ?? null,
          airlineId: isLandOnly
            ? null
            : (serverPricing.airlineId ?? pkgRow.airlineId ?? null),
          departureCityId: isLandOnly
            ? null
            : (liveDeparture?.departureCityId ??
              serverPricing.departureCityId ??
              null),
          optionCode: serverPricing.optionCode.slice(0, 160),
          fallbackMakkahHotelName: serverPricing.makkahHotelName,
          fallbackMadinahHotelName: serverPricing.madinahHotelName,
          fallbackMakkahNights: serverPricing.makkahNights,
          fallbackMadinahNights: serverPricing.madinahNights,
          fallbackBatchCode: isLandOnly ? null : serverPricing.batchCode,
          fallbackOutboundFlightNumber: isLandOnly
            ? null
            : serverPricing.outboundFlightNumber,
          fallbackReturnFlightNumber: isLandOnly
            ? null
            : serverPricing.returnFlightNumber,
          fallbackDepartureDate: isLandOnly ? null : serverPricing.departureDate,
          fallbackReturnDate: isLandOnly ? null : serverPricing.returnDate,
          includesVisa: serverPricing.includesVisa,
          includesTransport: serverPricing.includesTransport,
          includesZiyarat: serverPricing.includesZiyarat,
          landOnly: isLandOnly
            ? {
                preferredArrivalDate: landOnlyArrivalDate,
                calculatedDepartureDate: landOnlyDepartureDate,
                ownFlightDetails: cleanOwnFlightDetails,
              }
            : null,
          roomType: data.roomType,
          pax: {
            adults,
            childrenWithBed,
            childrenWithoutBed,
            infants,
          },
          pricing: {
            unitRetailPkr: serverPricing.unitRetailPkr,
            unitNetPkr: serverPricing.unitNetPkr,
            cwbRetailPkr: serverPricing.childWithoutBedRetailPkr,
            cwbNetPkr: serverPricing.childWithoutBedNetPkr,
            infantRetailPkr: serverPricing.infantRetailPkr,
            infantNetPkr: serverPricing.infantNetPkr,
            totalRetailPkr: agreedTotalPkr,
            totalNetPkr: supplierNetCostPkr > 0 ? supplierNetCostPkr : null,
          },
          todayPktIso,
          now,
        })

        const [insertedApp] = await tx
          .insert(schema.applications)
          .values({
            referenceNumber,
            clientSubmissionId: data.clientSubmissionId,
            source: "group_booking",
            presetMode: "group_package",
            status: hasUnpricedInfant ? "pending_quote" : "quoted",
            customerName: data.customerName,
            customerPhone: normalizedPhone.e164,
            customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
            customerEmail: emailTrimmed,
            customerCity: data.customerCity,
            utmSource: resolvedAttribution.utmSource,
            utmMedium: resolvedAttribution.utmMedium,
            utmCampaign: resolvedAttribution.utmCampaign,
            utmContent: resolvedAttribution.utmContent,
            utmTerm: resolvedAttribution.utmTerm,
            landingPage: resolvedAttribution.landingPage,
            httpReferrer: resolvedAttribution.httpReferrer,
            adults,
            children: totalChildren,
            childrenWithoutBed,
            infants,
            totalPassportCount: pkgTotalPassportCount,
            bedAndSeatCount: pkgBedAndSeatCount,
            includeVisa: serverPricing.includesVisa,
            includeFlights: !isLandOnly,
            includeHotels: true,
            includeTransport: serverPricing.includesTransport,
            includeZiyarat: serverPricing.includesZiyarat,
            ksaArrivalDate: isLandOnly
              ? landOnlyArrivalDate
              : (liveDeparture?.departureDate ??
                serverPricing.departureDate ??
                null),
            ksaDepartureDate: isLandOnly
              ? landOnlyDepartureDate
              : (liveDeparture?.returnDate ?? serverPricing.returnDate ?? null),
            totalKsaDays: serverPricing.durationDays,
            citySequence: derivedCitySequence,
            entryAirport: resolvedEntryAirport,
            exitAirport: resolvedExitAirport,
            flightRouteType: resolvedFlightRouteType,
            departureCityId: isLandOnly
              ? null
              : (liveDeparture?.departureCityId ??
                serverPricing.departureCityId ??
                null),
            preferredAirlineId: isLandOnly
              ? null
              : (serverPricing.airlineId ?? null),
            groupPackageId: serverPricing.packageId,
            groupDepartureId: isLandOnly ? null : (liveDeparture?.id ?? null),
            selectedRoomType: data.roomType,
            selectedHotelOptionCode: serverPricing.optionCode.slice(0, 160),
            supplierId: serverPricing.supplierId ?? null,
            inquirySnapshotJson: snapshotBundle.inquirySnapshotJson,
            vendorExternalRefSnapshot: snapshotBundle.vendorExternalRefSnapshot,
            rawOptionRefSnapshot: snapshotBundle.rawOptionRefSnapshot,
            upstreamSourceSnapshot: snapshotBundle.upstreamSourceSnapshot,
            agreedTotalPkr,
            depositRequiredPkr: hasUnpricedInfant
              ? 0
              : computeDefaultDepositRequiredPkr(agreedTotalPkr),
            supplierNetCostPkr,
            commissionPkr,
            paymentStatus: "unpaid",
            customerPriceNotes,
            specialRequests:
              isLandOnly && cleanOwnFlightDetails
                ? [
                    `Own Flight: ${cleanOwnFlightDetails}`,
                    specialReqTrimmed,
                  ]
                    .filter(Boolean)
                    .join(" | ")
                    .slice(0, 1500)
                : specialReqTrimmed,
            quoteSentAt: hasUnpricedInfant ? null : now,
          })
          .returning()

        if (!insertedApp) {
          throw new Error("Failed to persist Umrah booking dossier.")
        }

        await insertInitialTravellerSlotsTx(
          tx,
          insertedApp.id,
          { adults, children: totalChildren, infants },
          now
        )

        return {
          insertedApp,
          agreedTotalPkr,
          summaryLabel,
          hasUnpricedInfant,
          documentPortalPath: null,
        }
      })

      const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
      const waMessage = `Assalam-o-Alaikum Al Ramlah Travels! I have booked an Umrah Package.\nReference: *${txResult.insertedApp.referenceNumber}*\nPackage: ${txResult.summaryLabel}\nPilgrim: ${data.customerName} (${data.customerCity})\nTravellers: ${adults} Adults, ${childrenWithBed} Children (Bed)${childrenWithoutBed > 0 ? `, ${childrenWithoutBed} Children (No Bed)` : ""}, ${infants} Infants\nTotal Amount: PKR ${txResult.agreedTotalPkr.toLocaleString()}${
        txResult.hasUnpricedInfant ? " (Excl. On-Request Infant Fare)" : ""
      }${waSuffix}`

      return {
        success: true,
        referenceNumber: txResult.insertedApp.referenceNumber,
        applicationId: txResult.insertedApp.id,
        agreedTotalPkr: txResult.agreedTotalPkr,
        summaryLabel: txResult.summaryLabel,
        statusPath: `/track?trackRef=${encodeURIComponent(txResult.insertedApp.referenceNumber)}`,
        documentPortalPath: txResult.documentPortalPath,
        whatsappHref: toWaMeUrl(agencyWhatsapp, waMessage),
      }
    }

    if (data.kind === "custom_flight_quote") {
      for (let i = 0; i < data.legs.length; i++) {
        const leg = data.legs[i]!
        if (leg.departureDate < todayPktIso) {
          const msg = `Flight ${i + 1} departure date must be today or an upcoming date.`
          return {
            success: false,
            error: msg,
            fieldErrors: { [`legs.${i}.departureDate`]: msg },
          }
        }
      }

      const cleanReturnDate =
        data.tripMode === "return" &&
        typeof data.returnDate === "string" &&
        data.returnDate.trim().length > 0
          ? data.returnDate.trim()
          : null

      if (cleanReturnDate && cleanReturnDate < todayPktIso) {
        return {
          success: false,
          error: "Return date must be today or an upcoming date.",
          fieldErrors: {
            returnDate: "Return date must be today or an upcoming date.",
          },
        }
      }

      const cabinLabelMap: Record<typeof data.cabinClass, string> = {
        economy: "Economy",
        premium_economy: "Premium Economy",
        business: "Business Class",
        first: "First Class",
      }
      const tripLabelMap: Record<typeof data.tripMode, string> = {
        return: "Return",
        oneway: "One-Way",
        multicity: "Multi-City",
      }
      const cabinLabel = cabinLabelMap[data.cabinClass]
      const tripLabel = tripLabelMap[data.tripMode]
      const firstLeg = data.legs[0]!
      const lastLeg = data.legs[data.legs.length - 1]!

      const legsSummary =
        data.tripMode === "multicity"
          ? data.legs
              .map(
                (leg, idx) =>
                  `Flight ${idx + 1}: ${leg.originCode} -> ${leg.destinationCode} (${leg.departureDate})`
              )
              .join(" | ")
          : data.tripMode === "return" && cleanReturnDate
            ? `${firstLeg.originCode} <-> ${firstLeg.destinationCode} (${firstLeg.departureDate} to ${cleanReturnDate})`
            : `${firstLeg.originCode} -> ${firstLeg.destinationCode} (${firstLeg.departureDate})`

      const preferredAirlineClean =
        typeof data.preferredAirline === "string" &&
        data.preferredAirline.trim().length > 0
          ? data.preferredAirline.trim().slice(0, 120)
          : null

      const combinedRequests = [
        preferredAirlineClean
          ? `Preferred Airline: ${preferredAirlineClean}`
          : null,
        `Requested Cabin: ${cabinLabel} (${tripLabel})`,
        `Itinerary: ${legsSummary}`,
        specialReqTrimmed,
      ]
        .filter((s): s is string => Boolean(s))
        .join("\n")
        .slice(0, 1500)

      const summaryLabel = `${cabinLabel} ${tripLabel} · ${legsSummary}`
      const customerPriceNotes = `Live GDS Flight Quote (${cabinLabel} · ${tripLabel}): ${legsSummary} — ${adults} Adult(s)${children > 0 ? `, ${children} Child(ren)` : ""}${infants > 0 ? `, ${infants} Infant(s)` : ""}. Live Rate — Confirmed upon flight desk verification.`

      const touchesSaudi = data.legs.some(
        (leg) =>
          leg.destinationCode === "JED" ||
          leg.destinationCode === "MED" ||
          leg.originCode === "JED" ||
          leg.originCode === "MED"
      )
      const ksaArrivalDate = touchesSaudi ? firstLeg.departureDate : null
      const rawEndDate =
        data.tripMode === "return" && cleanReturnDate
          ? cleanReturnDate
          : lastLeg.departureDate
      const ksaDepartureDate =
        ksaArrivalDate && rawEndDate >= ksaArrivalDate
          ? rawEndDate
          : ksaArrivalDate
      const totalKsaDays =
        ksaArrivalDate && ksaDepartureDate
          ? computeInclusiveDaysStrict(ksaArrivalDate, ksaDepartureDate)
          : null

      const customQuoteTx = await withTransaction(async (tx) => {
        const referenceNumber = await allocateUniqueReferenceNumber(tx)
        const now = new Date()

        const [matchedCity] = await tx
          .select({ id: schema.departureCities.id })
          .from(schema.departureCities)
          .where(eq(schema.departureCities.airportCode, firstLeg.originCode))
          .limit(1)

        const customSnapshot = buildCustomInquirySnapshot({
          capturedAtIso: now.toISOString(),
          bookingKind: "custom_builder",
          flight: {
            canonicalFlightKey: null,
            batchCode: null,
            gatewayCode: firstLeg.originCode,
            arrivalAirportCode: firstLeg.destinationCode,
            airlineIata: null,
            airlineName: preferredAirlineClean,
            outboundFlightNumber: null,
            outboundDate: firstLeg.departureDate,
            outboundTime: null,
            returnFlightNumber: null,
            returnDate: cleanReturnDate,
            returnTime: null,
            baggageAllowance: null,
            mealIncluded: null,
            seatsRemainingAtInquiry: null,
          },
          hotels: null,
          pricing: {
            selectedRoomType: null,
            pax: {
              adults,
              childrenWithBed: children,
              childrenWithoutBed: 0,
              infants,
            },
            unitRetailPkr: null,
            unitNetPkr: null,
            cwbRetailPkr: null,
            cwbNetPkr: null,
            infantRetailPkr: null,
            infantNetPkr: null,
            totalRetailPkr: 0,
            totalNetPkr: null,
          },
        })

        const [insertedApp] = await tx
          .insert(schema.applications)
          .values({
            referenceNumber,
            clientSubmissionId: data.clientSubmissionId,
            source: "custom_builder",
            presetMode: "flights_only",
            status: "pending_quote",
            customerName: data.customerName,
            customerPhone: normalizedPhone.e164,
            customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
            customerEmail: emailTrimmed,
            customerCity: data.customerCity,
            utmSource: resolvedAttribution.utmSource,
            utmMedium: resolvedAttribution.utmMedium,
            utmCampaign: resolvedAttribution.utmCampaign,
            utmContent: resolvedAttribution.utmContent,
            utmTerm: resolvedAttribution.utmTerm,
            landingPage: resolvedAttribution.landingPage,
            httpReferrer: resolvedAttribution.httpReferrer,
            adults,
            children,
            childrenWithoutBed: 0,
            infants,
            totalPassportCount,
            bedAndSeatCount,
            includeVisa: false,
            includeFlights: true,
            includeHotels: false,
            includeTransport: false,
            includeZiyarat: false,
            ksaArrivalDate,
            ksaDepartureDate,
            totalKsaDays,
            entryAirport: coerceAirportCode(firstLeg.destinationCode),
            exitAirport:
              data.tripMode === "multicity"
                ? coerceAirportCode(lastLeg.originCode)
                : data.tripMode === "return"
                  ? coerceAirportCode(firstLeg.destinationCode)
                  : null,
            cabinClass: data.cabinClass === "economy" ? "economy" : "business",
            departureCityId: matchedCity?.id ?? null,
            inquirySnapshotJson: customSnapshot,
            agreedTotalPkr: 0,
            depositRequiredPkr: 0,
            supplierNetCostPkr: 0,
            commissionPkr: 0,
            paymentStatus: "unpaid",
            customerPriceNotes,
            specialRequests: combinedRequests,
          })
          .returning()

        if (!insertedApp) {
          throw new Error("Failed to persist custom flight quote request.")
        }

        await insertInitialTravellerSlotsTx(
          tx,
          insertedApp.id,
          { adults, children, infants },
          now
        )

        return { insertedApp }
      })

      const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
      const waMessage = `Assalam-o-Alaikum Al Ramlah Travels! I requested a Live Flight Quote.\nReference: *${customQuoteTx.insertedApp.referenceNumber}*\nFlight: ${summaryLabel}\nPassenger: ${data.customerName} (${data.customerCity})\nTravellers: ${adults} Adults, ${children} Children, ${infants} Infants${preferredAirlineClean ? `\nPreferred Airline: ${preferredAirlineClean}` : ""}${waSuffix}`

      return {
        success: true,
        referenceNumber: customQuoteTx.insertedApp.referenceNumber,
        applicationId: customQuoteTx.insertedApp.id,
        agreedTotalPkr: 0,
        summaryLabel,
        statusPath: `/track?trackRef=${encodeURIComponent(customQuoteTx.insertedApp.referenceNumber)}`,
        documentPortalPath: null,
        whatsappHref: toWaMeUrl(agencyWhatsapp, waMessage),
      }
    }

    // kind === "group_ticket"
    const ticketTxResult = await withTransaction(async (tx) => {
      const [ticket] = await tx
        .select()
        .from(schema.groupTickets)
        .where(
          and(
            eq(schema.groupTickets.id, data.ticketId),
            eq(schema.groupTickets.isActive, true)
          )
        )
        .limit(1)

      if (!ticket) {
        throw new Error("Selected group flight ticket is not available.")
      }
      if (ticket.status !== "open" && ticket.status !== "filling_fast") {
        throw new Error(
          "This group ticket batch is closed or sold out. Please choose another flight."
        )
      }
      if (ticket.outboundDate < todayPktIso) {
        throw new Error(
          "This flight departure date has already passed. Please choose an upcoming departure."
        )
      }

      if (
        (children > 0 && ticket.allowsChildren === false) ||
        (infants > 0 && ticket.allowsInfants === false)
      ) {
        let familyBackupHint = ""
        if (ticket.canonicalTicketKey) {
          const siblingTickets = await tx
            .select({
              totalSeats: schema.groupTickets.totalSeats,
              bookedSeats: schema.groupTickets.bookedSeats,
              allowsChildren: schema.groupTickets.allowsChildren,
              allowsInfants: schema.groupTickets.allowsInfants,
            })
            .from(schema.groupTickets)
            .where(
              and(
                eq(schema.groupTickets.isActive, true),
                ne(schema.groupTickets.id, ticket.id),
                eq(
                  schema.groupTickets.canonicalTicketKey,
                  ticket.canonicalTicketKey
                ),
                inArray(schema.groupTickets.status, ["open", "filling_fast"]),
                gte(schema.groupTickets.outboundDate, todayPktIso)
              )
            )
          const hasFamilyFriendlyBackup = siblingTickets.some(
            (s) =>
              Math.max(0, s.totalSeats - s.bookedSeats) >= bedAndSeatCount &&
              (children === 0 || s.allowsChildren !== false) &&
              (infants === 0 || s.allowsInfants !== false)
          )
          if (hasFamilyFriendlyBackup) {
            familyBackupHint =
              " Another offer on this flight accepts children/infants — please re-select the family-friendly allotment option to review its exact fare."
          }
        }
        if (children > 0 && ticket.allowsChildren === false) {
          const msg = `This group ticket fare (${ticket.outboundFlightNumber}) is Adult-Only and does not accept children (2–11 yrs).${familyBackupHint}`
          throw new BookingRoomValidationError(msg, { children: msg })
        }
        const msg = `This group ticket fare (${ticket.outboundFlightNumber}) is Adult-Only and does not accept infants (<2 yrs).${familyBackupHint}`
        throw new BookingRoomValidationError(msg, { infants: msg })
      }

      const remainingSeats = Math.max(0, ticket.totalSeats - ticket.bookedSeats)
      if (remainingSeats < bedAndSeatCount) {
        let backupHint = ""
        if (ticket.canonicalTicketKey) {
          const siblingTickets = await tx
            .select({
              totalSeats: schema.groupTickets.totalSeats,
              bookedSeats: schema.groupTickets.bookedSeats,
              allowsChildren: schema.groupTickets.allowsChildren,
              allowsInfants: schema.groupTickets.allowsInfants,
            })
            .from(schema.groupTickets)
            .where(
              and(
                eq(schema.groupTickets.isActive, true),
                ne(schema.groupTickets.id, ticket.id),
                eq(
                  schema.groupTickets.canonicalTicketKey,
                  ticket.canonicalTicketKey
                ),
                inArray(schema.groupTickets.status, ["open", "filling_fast"]),
                gte(schema.groupTickets.outboundDate, todayPktIso)
              )
            )
          const hasLargerBackup = siblingTickets.some(
            (s) =>
              Math.max(0, s.totalSeats - s.bookedSeats) >= bedAndSeatCount &&
              (children === 0 || s.allowsChildren !== false) &&
              (infants === 0 || s.allowsInfants !== false)
          )
          if (hasLargerBackup) {
            backupHint =
              " Another offer on this flight has enough seats — please close and re-select that allotment option to review its exact fare."
          }
        }
        throw new Error(
          `Only ${remainingSeats} seat(s) remain on this ticket offer (${ticket.sector} · ${ticket.outboundFlightNumber}), which cannot accommodate ${bedAndSeatCount} seated passenger(s).${backupHint}`
        )
      }

      const childUnitPkr =
        ticket.childPricePkr > 0 ? ticket.childPricePkr : ticket.adultPricePkr
      const infantRetailPkr = Math.max(
        0,
        Math.floor(Number(ticket.infantPricePkr ?? 0))
      )
      const hasUnpricedInfant = infants > 0 && infantRetailPkr <= 0
      const agreedTotalPkr =
        adults * ticket.adultPricePkr +
        children * childUnitPkr +
        infants * infantRetailPkr

      let supplierNetCostPkr = 0
      let commissionPkr = 0
      const netChildUnitPkr =
        ticket.netChildPkr && ticket.netChildPkr > 0
          ? ticket.netChildPkr
          : (ticket.netAdultPkr ?? null)
      if (ticket.netAdultPkr && ticket.netAdultPkr > 0) {
        const netChild = netChildUnitPkr ?? ticket.netAdultPkr
        const netInfant =
          ticket.netInfantPkr && ticket.netInfantPkr > 0
            ? ticket.netInfantPkr
            : infantRetailPkr
        supplierNetCostPkr =
          adults * ticket.netAdultPkr +
          children * netChild +
          infants * netInfant
        commissionPkr = Math.max(0, agreedTotalPkr - supplierNetCostPkr)
      }

      const referenceNumber = await allocateUniqueReferenceNumber(tx)
      const now = new Date()
      const isKsaTicket =
        ticket.category === "umrah" || ticket.category === "ksa_one_way"
      const ksaArrivalDate = isKsaTicket ? ticket.outboundDate : null
      const ksaDepartureDate = isKsaTicket
        ? (ticket.returnDate ?? ticket.outboundDate)
        : null
      const totalKsaDays =
        isKsaTicket && ksaArrivalDate && ksaDepartureDate
          ? computeInclusiveDaysStrict(ksaArrivalDate, ksaDepartureDate)
          : null

      const honestTicketSector = buildHonestFlightSector({
        originCode: ticket.originCode,
        destinationCode: ticket.destinationCode,
        isRoundTrip: ticket.isRoundTrip,
        isDirect: ticket.isDirect,
        stopsCount: ticket.stopsCount,
        viaAirportCode: ticket.viaAirportCode,
        segments: parseFlightSegmentsJsonb(ticket.segmentsJson),
        fallbackSector: ticket.sector,
      })

      const summaryLabel = `${ticket.airlineNameSnapshot} ${honestTicketSector} (${ticket.outboundFlightNumber} · ${ticket.outboundDate})`
      const customerPriceNotes = `Group Flight Ticket: ${ticket.airlineNameSnapshot} (${honestTicketSector}) · Outbound ${ticket.outboundFlightNumber} on ${ticket.outboundDate}${
        ticket.returnFlightNumber && ticket.returnDate
          ? ` / Return ${ticket.returnFlightNumber} on ${ticket.returnDate}`
          : ""
      } — ${adults} Adult(s)${children > 0 ? `, ${children} Child(ren)` : ""}${
        infants > 0 ? `, ${infants} Infant(s)` : ""
      }.${
        hasUnpricedInfant
          ? " Excl. On-Request Infant Fare — concierge confirmation required."
          : ""
      }`

      const ticketSnapshotBundle = await captureGroupTicketSnapshotTx(tx, {
        ticket,
        pax: { adults, children, infants },
        pricing: {
          unitRetailPkr: ticket.adultPricePkr,
          unitNetPkr: ticket.netAdultPkr ?? null,
          childRetailPkr: childUnitPkr,
          childNetPkr: netChildUnitPkr,
          infantRetailPkr: infantRetailPkr,
          infantNetPkr: ticket.netInfantPkr ?? null,
          totalRetailPkr: agreedTotalPkr,
          totalNetPkr: supplierNetCostPkr > 0 ? supplierNetCostPkr : null,
        },
        todayPktIso,
        now,
      })

      const [insertedApp] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber,
          clientSubmissionId: data.clientSubmissionId,
          source: "group_ticket",
          presetMode: "group_ticket",
          status: hasUnpricedInfant ? "pending_quote" : "quoted",
          customerName: data.customerName,
          customerPhone: normalizedPhone.e164,
          customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
          customerEmail: emailTrimmed,
          customerCity: data.customerCity,
          utmSource: resolvedAttribution.utmSource,
          utmMedium: resolvedAttribution.utmMedium,
          utmCampaign: resolvedAttribution.utmCampaign,
          utmContent: resolvedAttribution.utmContent,
          utmTerm: resolvedAttribution.utmTerm,
          landingPage: resolvedAttribution.landingPage,
          httpReferrer: resolvedAttribution.httpReferrer,
          adults,
          children,
          childrenWithoutBed: 0,
          infants,
          totalPassportCount,
          bedAndSeatCount,
          includeVisa: false,
          includeFlights: true,
          includeHotels: false,
          includeTransport: false,
          includeZiyarat: false,
          ksaArrivalDate,
          ksaDepartureDate,
          totalKsaDays,
          entryAirport: isKsaTicket
            ? coerceAirportCode(ticket.destinationCode)
            : null,
          exitAirport:
            isKsaTicket && ticket.isRoundTrip
              ? coerceAirportCode(ticket.destinationCode)
              : null,
          flightRouteType:
            ticket.isDirect === false || (ticket.stopsCount ?? 0) > 0
              ? "connecting"
              : "direct",
          departureCityId: ticket.departureCityId ?? null,
          preferredAirlineId: ticket.airlineId ?? null,
          groupTicketId: ticket.id,
          supplierId: ticket.supplierId ?? null,
          inquirySnapshotJson: ticketSnapshotBundle.inquirySnapshotJson,
          vendorExternalRefSnapshot:
            ticketSnapshotBundle.vendorExternalRefSnapshot,
          rawOptionRefSnapshot: ticketSnapshotBundle.rawOptionRefSnapshot,
          upstreamSourceSnapshot: ticketSnapshotBundle.upstreamSourceSnapshot,
          agreedTotalPkr,
          depositRequiredPkr: hasUnpricedInfant
            ? 0
            : computeDefaultDepositRequiredPkr(agreedTotalPkr),
          supplierNetCostPkr,
          commissionPkr,
          paymentStatus: "unpaid",
          customerPriceNotes,
          specialRequests: specialReqTrimmed,
          quoteSentAt: hasUnpricedInfant ? null : now,
        })
        .returning()

      if (!insertedApp) {
        throw new Error("Failed to persist group ticket reservation.")
      }

      await insertInitialTravellerSlotsTx(
        tx,
        insertedApp.id,
        { adults, children, infants },
        now
      )

      return {
        insertedApp,
        agreedTotalPkr,
        summaryLabel,
        hasUnpricedInfant,
        documentPortalPath: null,
      }
    })

    const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
    const waMessage = `Assalam-o-Alaikum Al Ramlah Travels! I have booked a Group Air Ticket.\nReference: *${ticketTxResult.insertedApp.referenceNumber}*\nFlight: ${ticketTxResult.summaryLabel}\nPassenger: ${data.customerName} (${data.customerCity})\nTravellers: ${adults} Adults, ${children} Children, ${infants} Infants\nTotal Amount: PKR ${ticketTxResult.agreedTotalPkr.toLocaleString()}${
      ticketTxResult.hasUnpricedInfant ? " (Excl. On-Request Infant Fare)" : ""
    }${waSuffix}`

    return {
      success: true,
      referenceNumber: ticketTxResult.insertedApp.referenceNumber,
      applicationId: ticketTxResult.insertedApp.id,
      agreedTotalPkr: ticketTxResult.agreedTotalPkr,
      summaryLabel: ticketTxResult.summaryLabel,
      statusPath: `/track?trackRef=${encodeURIComponent(ticketTxResult.insertedApp.referenceNumber)}`,
      documentPortalPath: ticketTxResult.documentPortalPath,
      whatsappHref: toWaMeUrl(agencyWhatsapp, waMessage),
    }
  } catch (err: unknown) {
    if (isUniqueViolationOnColumn(err, "client_submission_id")) {
      const existing = await db.query.applications.findFirst({
        where: eq(
          schema.applications.clientSubmissionId,
          data.clientSubmissionId
        ),
      })
      if (existing) {
        const existingTotal = existing.agreedTotalPkr ?? 0
        return {
          success: true,
          idempotentReplay: true,
          referenceNumber: existing.referenceNumber,
          applicationId: existing.id,
          agreedTotalPkr: existingTotal,
          summaryLabel:
            existing.customerPriceNotes ??
            `Booking ${existing.referenceNumber}`,
          statusPath: `/track?trackRef=${encodeURIComponent(existing.referenceNumber)}`,
          documentPortalPath:
            existing.status === "approved"
              ? tryDecryptPortalPath(existing.documentPortalTokenEncrypted)
              : null,
          whatsappHref: toWaMeUrl(
            agencyWhatsapp,
            `Assalam-o-Alaikum Al Ramlah Travels! Booking Reference: *${existing.referenceNumber}*`
          ),
        }
      }
    }

    if (err instanceof BookingRoomValidationError) {
      return {
        success: false,
        error: err.message,
        fieldErrors: err.fieldErrors,
      }
    }

    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to complete booking request. Please try again.",
    }
  }
}
