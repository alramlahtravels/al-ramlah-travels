"use server"

import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { and, eq, gte, inArray, ne, sql } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction, type DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import { REVISION_REQUESTED_STATUS } from "@/db/schema/applications"
import {
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  parseMultiHotelOptionsJsonb,
  parseRoomOccupancyRulesJsonb,
  parseStayLegsJsonb,
  type FlightSegmentsJson,
  type InquirySnapshot,
  type StayLeg,
} from "@/db/schema/jsonb-parsers"
import {
  evaluateAdminVoucherGate,
  PREPAID_ISSUANCE_HOLD_MESSAGE,
} from "@/components/admin/applications/voucher-gate"
import {
  ensureApplicationDocumentPortalUnlockedTx,
  type EnsureDocumentPortalTokenResult,
} from "@/app/actions/pilgrim-documents"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin } from "@/lib/auth-guard"
import { getCompanyInfo } from "@/lib/company-info"
import {
  getExpectedAirportsForSequence,
  inferCitySequenceFromStays,
} from "@/lib/domain/date-chaining"
import {
  buildCustomInquirySnapshot,
  captureGroupPackageSnapshotTx,
  captureGroupTicketSnapshotTx,
  sanitizeInquirySnapshotForRole,
} from "@/lib/domain/inquiry-snapshot"
import { addDaysToIsoDate } from "@/lib/domain/vendor-sync"
import {
  computeDefaultDepositRequiredPkr,
  summarizeLedgerEntries,
} from "@/lib/domain/payment-ledger"
import {
  decryptDocumentPortalPath,
  evaluateDocumentPortalUnlockGate,
  PILGRIM_DOCUMENT_TYPES,
} from "@/lib/domain/pilgrim-documents"
import { calculateVisaTierAndCost } from "@/lib/domain/visa-calc"
import { calculateVehicleQuantity } from "@/lib/domain/vehicle-capacity"
import {
  resolveGroupBookingItineraryWithSync,
  type ResolvedGroupBookingItinerary,
} from "@/lib/domain/voucher-itinerary"
import { logger } from "@/lib/logger"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"
import { sendPilgrimDocumentPortalEmail } from "@/lib/security/mailer"
import { getCanonicalSiteUrl } from "@/lib/seo/metadata"
import {
  getTodayPktIso,
  isStrictIsoCalendarDate,
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import {
  formatWhatsAppAttributionSuffix,
  sanitizeAttributionInput,
  strictAttributionSchema,
  type AttributionPayload,
} from "@/lib/seo/utm"
import {
  buildHonestFlightSector,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"
import { resolveServerBookingOptionPricing } from "@/lib/umrah/flight-matrix-engine"
import {
  resolveWholeRoomMultipleValidation,
  type RoomOccupancyRules,
} from "@/lib/umrah/vendor-winner-comparator"

// ==========================================
// PUBLIC TYPES & RESULT CONTRACTS
// ==========================================

export interface CustomApplicationResult {
  success: boolean
  referenceNumber?: string
  applicationId?: string
  isVisaOnly?: boolean
  calculatedVisaTier?: "short_term" | "long_term" | null
  calculatedVisaTotalPkr?: number | null
  totalKsaDays?: number
  whatsappUrl?: string
  idempotentReplay?: boolean
  error?: string
  fieldErrors?: Record<string, string>
}

export interface GroupBookingResult {
  success: boolean
  referenceNumber?: string
  applicationId?: string
  estimatedTotalPkr?: number
  grandTotalPkr?: number
  whatsappUrl?: string
  idempotentReplay?: boolean
  error?: string
  fieldErrors?: Record<string, string>
}

export interface GroupTicketBookingResult {
  success: boolean
  referenceNumber?: string
  applicationId?: string
  estimatedTotalPkr?: number
  grandTotalPkr?: number
  whatsappLink?: string
  whatsappUrl?: string
  idempotentReplay?: boolean
  error?: string
  fieldErrors?: Record<string, string>
}

export interface HajjInquiryResult {
  success: boolean
  referenceNumber?: string
  applicationId?: string
  whatsappUrl?: string
  idempotentReplay?: boolean
  error?: string
  fieldErrors?: Record<string, string>
}

export interface PublicStatusQuoteSummary {
  version: number
  presetMode?: string
  visaTotalPkr: number
  flightsTotalPkr: number
  makkahHotelTotalPkr: number
  madinahHotelTotalPkr: number
  transportTotalPkr: number
  ziyaratTotalPkr: number
  consolidatedPackageTotalPkr?: number
  discountPkr: number
  grandTotalPkr: number
  depositRequiredPkr: number
  amountPaidPkr: number
  paymentStatus: string
  validUntil: Date | null
  quoteNotesCustomer: string | null
  quotationPdfUrl: string | null
  quotedAt: Date | null
}

export interface PublicStatusApplicationDto {
  referenceNumber: string
  source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
  presetMode:
    | "complete_umrah"
    | "visa_only"
    | "flights_only"
    | "hotels_only"
    | "transport_only"
    | "custom_mix"
    | "group_package"
    | "hajj_consultation"
    | "group_ticket"
  status: string
  customerName: string
  customerCity: string
  adults: number
  children: number
  childrenWithoutBed?: number
  infants: number
  totalPassportCount: number
  bedAndSeatCount: number
  includeVisa: boolean
  includeFlights: boolean
  includeHotels: boolean
  includeTransport: boolean
  includeZiyarat: boolean
  ksaArrivalDate: string | null
  ksaDepartureDate: string | null
  totalKsaDays: number | null
  citySequence:
    | "makkah_madinah"
    | "madinah_makkah"
    | "makkah_madinah_makkah"
    | "madinah_makkah_madinah"
    | "makkah_madinah_jeddah"
    | "makkah_only"
    | "madinah_only"
    | null
  entryAirport: "JED" | "MED" | null
  exitAirport: "JED" | "MED" | null
  calculatedVisaTier: "short_term" | "long_term" | null
  calculatedVisaTotalPkr: number | null
  specialRequests: string | null
  revisionNotesCustomer: string | null
  selectedRoomType: "sharing" | "quint" | "double" | "triple" | "quad" | null
  selectedHotelOptionCode: string | null
  agreedTotalPkr: number
  depositRequiredPkr: number
  amountPaidPkr: number
  paymentStatus: string
  customerPriceNotes: string | null
  hajjConsultationType: string | null
  hajjInquiryJson: Record<string, unknown> | null
  createdAt: Date
  quoteSentAt: Date | null
  hotelStays: Array<{
    stayOrder: number
    city: "makkah" | "madinah"
    nights: number
    checkInDate: string
    checkOutDate: string
    roomCategory: "shared" | "private"
    sharedRoomType: "sharing" | "quint" | "double" | "triple" | "quad" | null
    privateRoomAllocation: {
      double: number
      triple: number
      quad: number
    } | null
    mealPlan: string
    hotel: {
      name: string
      city: "makkah" | "madinah"
      starRating: number | null
      distanceLabel: string
    } | null
  }>
  transportSegments: Array<{
    segmentOrder: number
    serviceType: "private" | "shared"
    vehicleQuantity: number
    pickupTime: string | null
    scheduledDate: string | null
    sector: { label: string; code: string } | null
    vehicle: { name: string; category: string } | null
  }>
  groupPackage: {
    title: string
    tier: string
    packageMode?: "with_flight" | "land_only"
    durationDays: number
    makkahNights: number
    madinahNights: number
    giftedInclusions: string[]
  } | null
  groupDeparture: {
    batchCode: string
    departureDate: string
    returnDate: string
    arrivalAirportCode?: string | null
    outboundFlightNumber: string | null
    returnFlightNumber: string | null
    flightScheduleSummary: string | null
    baggageAllowance: string | null
    isDirect?: boolean
    stopsCount?: number
    viaAirportCode?: string | null
    segments?: FlightSegmentsJson | null
  } | null
  groupTicket: {
    ticketCode: string
    sector: string
    originCode: string
    destinationCode: string
    airlineName: string
    outboundFlightNumber: string
    outboundDate: string
    outboundTime: string | null
    returnFlightNumber: string | null
    returnDate: string | null
    returnTime: string | null
    baggageAllowance: string | null
    mealIncluded?: boolean | null
    isDirect?: boolean
    stopsCount?: number
    viaAirportCode?: string | null
    segments?: FlightSegmentsJson | null
    allowsChildren?: boolean
    allowsInfants?: boolean
  } | null
  departureCity: { cityName: string; airportCode: string } | null
  preferredAirline: { name: string; iataCode: string } | null
  latestQuote: PublicStatusQuoteSummary | null
  quoteAcceptedByCustomer?: boolean
  inquirySnapshot?: InquirySnapshot | null
  groupHotelSummary?: ResolvedGroupBookingItinerary | null
  voucherUrl: string | null
  voucherGateState:
    | "unlocked"
    | "awaiting_deposit"
    | "awaiting_supplier_issuance"
    | "locked"
    | "unapproved"
  issuanceHoldMessage?: string | null
  documentPortal: PublicStatusDocumentPortalSummary
}

export type PublicStatusDocumentPortalSummary =
  | {
      unlocked: true
      portalPath: string
      uploadedCount: number
      approvedCount: number
      reuploadRequestedCount: number
      totalRequiredCount: number
    }
  | {
      unlocked: false
      reason: "hajj_inquiry" | "unapproved" | "closed" | "awaiting_deposit"
      portalPath: null
    }

export interface StatusLookupResult {
  success: boolean
  error?: string
  application?: PublicStatusApplicationDto
  quote?: PublicStatusQuoteSummary | null
  agencyWhatsapp?: string
}

export interface RespondToQuoteResult {
  success: boolean
  code?: "DEPARTURE_EXPIRED" | "TICKET_EXPIRED"
  status?: string
  quoteAcceptedByCustomer?: boolean
  voucherUrl?: string | null
  voucherGateState?:
    | "unlocked"
    | "awaiting_deposit"
    | "awaiting_supplier_issuance"
    | "locked"
    | "unapproved"
  error?: string
}

// ==========================================
// INTERNAL SECURITY & VALIDATION HELPERS
// ==========================================

const GENERIC_STATUS_AUTH_ERROR =
  "Unable to verify inquiry with the provided reference number and phone number."

class CustomApplicationValidationError extends Error {}

class QuoteActionCodedError extends CustomApplicationValidationError {
  readonly code: "DEPARTURE_EXPIRED" | "TICKET_EXPIRED"

  constructor(code: "DEPARTURE_EXPIRED" | "TICKET_EXPIRED", message: string) {
    super(message)
    this.name = "QuoteActionCodedError"
    this.code = code
  }
}

class GroupBookingRoomValidationError extends Error {
  readonly fieldErrors?: Record<string, string>

  constructor(message: string, fieldErrors?: Record<string, string>) {
    super(message)
    this.name = "GroupBookingRoomValidationError"
    this.fieldErrors = fieldErrors
  }
}

const CROCKFORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

function buildCsprngApplicationReference(now: Date = new Date()): string {
  const datePart = getTodayPktIso(now).replace(/-/g, "")
  const bytes = randomBytes(6) // 48 bits of CSPRNG entropy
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

/**
 * Admin-guarded reference allocator.
 */
export async function generateApplicationReference(): Promise<string> {
  await requireAdmin()
  return allocateUniqueReferenceNumber(db)
}

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest()
}

function verifyPilgrimPhoneConstantTime(
  inputRaw: string | null | undefined,
  storedPhone: string | null | undefined,
  storedWhatsapp: string | null | undefined
): boolean {
  const inputNorm = normalizePublicPhone(inputRaw)
  const storedPhoneNorm = normalizePublicPhone(storedPhone)
  const storedWaNorm = normalizePublicPhone(storedWhatsapp)

  const inputDigest = sha256Digest(
    inputNorm ? `valid:${inputNorm.e164Digits}` : "invalid:input"
  )
  const stored1Digest = sha256Digest(
    storedPhoneNorm ? `valid:${storedPhoneNorm.e164Digits}` : "empty:stored1"
  )
  const stored2Digest = sha256Digest(
    storedWaNorm ? `valid:${storedWaNorm.e164Digits}` : "empty:stored2"
  )

  const match1 = timingSafeEqual(inputDigest, stored1Digest)
  const match2 = timingSafeEqual(inputDigest, stored2Digest)

  if (!inputNorm || inputNorm.nationalDigits.length < 9) {
    return false
  }

  const validMatch1 = Boolean(
    storedPhoneNorm && storedPhoneNorm.nationalDigits.length >= 9 && match1
  )
  const validMatch2 = Boolean(
    storedWaNorm && storedWaNorm.nationalDigits.length >= 9 && match2
  )

  return validMatch1 || validMatch2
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

function hasTriggeredHoneypot(rawInput: unknown): boolean {
  if (!rawInput || typeof rawInput !== "object") return false
  const record = rawInput as Record<string, unknown>
  const topLevel =
    (typeof record.honeypot === "string" &&
      record.honeypot.trim().length > 0) ||
    (typeof record.website === "string" && record.website.trim().length > 0) ||
    (typeof record.websiteUrl === "string" &&
      record.websiteUrl.trim().length > 0)
  if (topLevel) return true

  if (record.contact && typeof record.contact === "object") {
    const contactRec = record.contact as Record<string, unknown>
    if (
      (typeof contactRec.honeypot === "string" &&
        contactRec.honeypot.trim().length > 0) ||
      (typeof contactRec.website === "string" &&
        contactRec.website.trim().length > 0) ||
      (typeof contactRec.websiteUrl === "string" &&
        contactRec.websiteUrl.trim().length > 0)
    ) {
      return true
    }
  }
  return false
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

function computeInclusiveDaysStrict(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number)
  const [y2, m2, d2] = endIso.split("-").map(Number)
  const t1 = Date.UTC(y1!, m1! - 1, d1!)
  const t2 = Date.UTC(y2!, m2! - 1, d2!)
  return Math.floor((t2 - t1) / 86_400_000) + 1
}

function coerceAirportCode(
  val: string | null | undefined
): "JED" | "MED" | null {
  if (val === "JED" || val === "MED") return val
  return null
}

/**
 * Provisions initial ordered `application_travellers` slots (`adult` -> `child` -> `infant`)
 * and 3 `"missing"` document checklist slots per traveller at booking creation (`Spec 0029`, `Spec 0032`).
 */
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

async function resolvePersistedAttribution(
  clientAttribution: AttributionPayload | undefined
): Promise<AttributionPayload> {
  const base = sanitizeAttributionInput(clientAttribution)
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

// ==========================================
// STRICT PUBLIC ZOD SCHEMAS (`F-PUB`)
// ==========================================

const strictPhoneString = z
  .string()
  .trim()
  .min(7, "Please enter a valid phone number")
  .max(32, "Phone number is too long")
  .refine((val) => normalizePublicPhone(val) !== null, {
    message:
      "Enter a valid Pakistani (03XX XXXXXXX) or international (+44 / +1 / +966 / +971) number",
  })

const strictContactSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name must not exceed 120 characters"),
  customerPhone: strictPhoneString,
  customerWhatsapp: z
    .string()
    .trim()
    .max(32, "WhatsApp number is too long")
    .optional()
    .or(z.literal(""))
    .refine((val) => !val || normalizePublicPhone(val) !== null, {
      message: "Enter a valid WhatsApp phone number",
    }),
  customerEmail: z
    .string()
    .trim()
    .max(160, "Email address is too long")
    .email("Enter a valid email address")
    .optional()
    .or(z.literal("")),
  customerCity: z
    .string()
    .trim()
    .min(2, "City is required")
    .max(100, "City cannot exceed 100 characters"),
  customerCountry: z
    .string()
    .trim()
    .min(2, "Country is required")
    .max(80, "Country name is too long")
    .optional(),
  specialRequests: z
    .string()
    .trim()
    .max(1500, "Special requests must be 1,500 characters or fewer")
    .optional()
    .or(z.literal("")),
})

const strictPassengerSchema = z
  .object({
    adults: z
      .number()
      .int()
      .min(1, "At least 1 adult pilgrim is required")
      .max(30, "For groups over 30 adults, please use our group desk"),
    children: z.number().int().min(0).max(20).default(0),
    childrenWithoutBed: z.number().int().min(0).max(20).default(0),
    infants: z.number().int().min(0).max(10).default(0),
  })
  .refine((p) => p.infants <= p.adults, {
    message: "Number of infants (<2 yrs) cannot exceed accompanying adults",
    path: ["infants"],
  })
  .refine((p) => p.children + p.childrenWithoutBed <= 20, {
    message: "Total children (with and without bed) cannot exceed 20",
    path: ["childrenWithoutBed"],
  })

const clientSubmissionIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(64)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid submission key")
  .optional()

const strictHotelStaySchema = z.object({
  stayOrder: z.number().int().min(1).max(4),
  city: z.enum(["makkah", "madinah"]),
  hotelId: z.string().uuid("Please select a valid hotel"),
  nights: z.number().int().min(1, "Minimum 1 night per stay").max(60),
  checkInDate: z
    .string()
    .refine(isStrictIsoCalendarDate, "Invalid check-in calendar date"),
  checkOutDate: z
    .string()
    .refine(isStrictIsoCalendarDate, "Invalid check-out calendar date"),
  roomCategory: z.enum(["shared", "private"]),
  sharedRoomType: z
    .enum(["sharing", "quint", "double", "triple", "quad"])
    .optional(),
  privateRoomAllocation: z
    .object({
      double: z.number().int().min(0).max(20).default(0),
      triple: z.number().int().min(0).max(20).default(0),
      quad: z.number().int().min(0).max(20).default(0),
    })
    .optional(),
  mealPlan: z
    .enum(["room_only", "breakfast", "half_board", "full_board"])
    .default("room_only"),
  includeBreakfast: z.boolean().default(false),
  includeLunch: z.boolean().default(false),
  includeDinner: z.boolean().default(false),
})

const strictTransportSegmentSchema = z.object({
  segmentOrder: z.number().int().min(1).max(12),
  sectorId: z.string().min(1, "Transport sector is required").max(64),
  serviceType: z.enum(["private", "shared"]),
  vehicleId: z.string().uuid("Please select a valid vehicle"),
  pickupTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Invalid pickup time")
    .optional()
    .or(z.literal("")),
  scheduledDate: z
    .string()
    .refine(isStrictIsoCalendarDate, "Invalid transit calendar date")
    .optional()
    .or(z.literal("")),
})

const strictCustomUmrahSchema = z
  .object({
    clientSubmissionId: clientSubmissionIdSchema,
    presetMode: z.enum([
      "complete_umrah",
      "visa_only",
      "flights_only",
      "hotels_only",
      "transport_only",
      "custom_mix",
    ]),
    includeVisa: z.boolean(),
    includeFlights: z.boolean(),
    includeHotels: z.boolean(),
    includeTransport: z.boolean(),
    includeZiyarat: z.boolean(),
    passengers: strictPassengerSchema,
    ksaArrivalDate: z
      .string()
      .optional()
      .refine((v) => !v || isStrictIsoCalendarDate(v), {
        message: "Please select a valid KSA arrival date",
      }),
    ksaDepartureDate: z
      .string()
      .optional()
      .refine((v) => !v || isStrictIsoCalendarDate(v), {
        message: "Please select a valid KSA departure date",
      }),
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
      .optional(),
    entryAirport: z.enum(["JED", "MED"]).optional(),
    exitAirport: z.enum(["JED", "MED"]).optional(),
    departureCityId: z.string().uuid().optional().or(z.literal("")),
    flightRouteType: z.enum(["direct", "connecting"]).optional(),
    cabinClass: z.enum(["economy", "business"]).optional(),
    preferredAirlineId: z.string().uuid().optional().or(z.literal("")),
    hotelStays: z.array(strictHotelStaySchema).max(4).optional(),
    transportSegments: z.array(strictTransportSegmentSchema).max(12).optional(),
    ziyaratScope: z.enum(["makkah_only", "madinah_only", "both"]).optional(),
    ziyaratVehicleId: z.string().uuid().optional().or(z.literal("")),
    selectedZiyaratPlaceIds: z.array(z.string().uuid()).max(40).optional(),
    contact: strictContactSchema,
    attribution: strictAttributionSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (
      !val.includeVisa &&
      !val.includeFlights &&
      !val.includeHotels &&
      !val.includeTransport &&
      !val.includeZiyarat
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["presetMode"],
        message: "At least one service pillar must be selected.",
      })
    }

    const requiresDates =
      val.includeVisa || val.includeFlights || val.includeHotels
    if (requiresDates && (!val.ksaArrivalDate || !val.ksaDepartureDate)) {
      if (!val.ksaArrivalDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ksaArrivalDate"],
          message: "KSA arrival date is required.",
        })
      }
      if (!val.ksaDepartureDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ksaDepartureDate"],
          message: "KSA departure date is required.",
        })
      }
    }

    if (
      val.ksaArrivalDate &&
      val.ksaDepartureDate &&
      isStrictIsoCalendarDate(val.ksaArrivalDate) &&
      isStrictIsoCalendarDate(val.ksaDepartureDate)
    ) {
      if (val.ksaDepartureDate < val.ksaArrivalDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ksaDepartureDate"],
          message: "KSA departure date must be on or after arrival date.",
        })
      } else {
        const totalDays = computeInclusiveDaysStrict(
          val.ksaArrivalDate,
          val.ksaDepartureDate
        )
        if (totalDays > 90) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["ksaDepartureDate"],
            message: "Umrah itinerary duration cannot exceed 90 days.",
          })
        }
      }
    }

    if (val.includeHotels) {
      if (!val.hotelStays || val.hotelStays.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["hotelStays"],
          message: "Please configure at least one Haramain hotel stay.",
        })
      } else {
        for (let i = 0; i < val.hotelStays.length; i++) {
          const stay = val.hotelStays[i]!
          if (stay.checkOutDate <= stay.checkInDate) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["hotelStays", i, "checkOutDate"],
              message: "Hotel check-out date must be after check-in date.",
            })
          }
          if (i > 0) {
            const prev = val.hotelStays[i - 1]!
            if (stay.checkInDate !== prev.checkOutDate) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["hotelStays", i, "checkInDate"],
                message:
                  "Consecutive hotel stays must chain seamlessly without date gaps.",
              })
            }
          }
        }
      }
    }
  })

const strictGroupBookingSchema = z
  .object({
    clientSubmissionId: clientSubmissionIdSchema,
    groupPackageId: z.string().uuid("Invalid group package selection"),
    groupDepartureId: z
      .string()
      .uuid("Invalid departure batch selection")
      .optional()
      .or(z.literal("")),
    roomOccupancyTier: z
      .enum(["sharing", "quint", "quad", "triple", "double"])
      .optional(),
    selectedRoomType: z
      .enum(["sharing", "quint", "quad", "triple", "double"])
      .optional(),
    selectedHotelOptionCode: z
      .string()
      .trim()
      .max(160)
      .optional()
      .or(z.literal("")),
    selectedMultiHotelOptionCode: z
      .string()
      .trim()
      .max(160)
      .optional()
      .or(z.literal("")),
    preferredArrivalDate: z
      .union([z.string().trim(), z.null(), z.undefined()])
      .optional()
      .refine((v) => !v || !v.trim() || isStrictIsoCalendarDate(v.trim()), {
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
    passengers: strictPassengerSchema,
    contact: strictContactSchema,
    specialRequests: z
      .string()
      .trim()
      .max(1500, "Special requests must be 1,500 characters or fewer")
      .optional()
      .or(z.literal("")),
    attribution: strictAttributionSchema.optional(),
  })
  .refine((v) => Boolean(v.roomOccupancyTier || v.selectedRoomType), {
    message: "Please select a room occupancy tier.",
    path: ["roomOccupancyTier"],
  })

const strictGroupTicketSchema = z.object({
  clientSubmissionId: clientSubmissionIdSchema,
  groupTicketId: z.string().uuid("Invalid group ticket selection"),
  passengers: strictPassengerSchema,
  contact: strictContactSchema,
  attribution: strictAttributionSchema.optional(),
})

const strictHajjInquirySchema = z.object({
  clientSubmissionId: clientSubmissionIdSchema,
  hajjConsultationType: z.string().trim().min(2).max(160),
  hajjPackageSlug: z.string().trim().max(120).optional().or(z.literal("")),
  maktabTier: z.string().trim().max(24).optional().or(z.literal("")),
  roomType: z.enum(["sharing", "quint", "quad", "triple", "double"]).optional(),
  indicativePricePkr: z.number().int().nonnegative().optional(),
  durationLabel: z.string().trim().max(60).optional().or(z.literal("")),
  includeQurbani: z.boolean().optional(),
  includeTrainTicket: z.boolean().optional(),
  bloodGroup: z.string().trim().max(10).optional().or(z.literal("")),
  passengers: strictPassengerSchema,
  contact: strictContactSchema,
  notes: z
    .string()
    .trim()
    .max(1000, "Special inquiries must be 1,000 characters or fewer")
    .optional()
    .or(z.literal("")),
  attribution: strictAttributionSchema.optional(),
})

const strictStatusLookupSchema = z.object({
  referenceNumber: z
    .string()
    .trim()
    .min(8, "Reference number is required")
    .max(32, "Reference number is too long")
    .regex(/^ART(?:-[A-Z0-9]{2,14}){2,4}$/i, "Invalid reference number format"),
  customerPhone: z.string().trim().min(1).max(32),
})

const strictRespondToQuoteSchema = z.object({
  referenceNumber: z
    .string()
    .trim()
    .min(8)
    .max(32)
    .regex(/^ART(?:-[A-Z0-9]{2,14}){2,4}$/i),
  customerPhone: z.string().trim().min(1).max(32),
  decision: z.enum(["accept", "request_revision"]),
  expectedAgreedTotalPkr: z.number().int().positive().optional(),
  revisionNotes: z
    .string()
    .trim()
    .max(1000, "Revision notes must be 1,000 characters or fewer")
    .optional()
    .or(z.literal("")),
})

// ==========================================
// 1. SUBMIT CUSTOM UMRAH APPLICATION (`T-018`, `T-053`, `T-083`)
// ==========================================

function buildIdempotentCustomReplay(
  existingApp: typeof schema.applications.$inferSelect,
  agencyWhatsapp: string
): CustomApplicationResult {
  const isVisaOnly =
    existingApp.presetMode === "visa_only" ||
    (existingApp.includeVisa &&
      !existingApp.includeFlights &&
      !existingApp.includeHotels &&
      !existingApp.includeTransport &&
      !existingApp.includeZiyarat)

  const totalKsaDays =
    existingApp.totalKsaDays ??
    (existingApp.ksaArrivalDate && existingApp.ksaDepartureDate
      ? computeInclusiveDaysStrict(
          existingApp.ksaArrivalDate,
          existingApp.ksaDepartureDate
        )
      : 15)

  const waMessage = isVisaOnly
    ? `Assalam-o-Alaikum Al Ramlah Travels! I have submitted my Umrah Visa-Only booking.\nReference: *${existingApp.referenceNumber}*\nPilgrim: ${existingApp.customerName}\nPassports: ${existingApp.totalPassportCount}\nTotal Locked Amount: PKR ${(existingApp.calculatedVisaTotalPkr ?? 0).toLocaleString()}`
    : `Assalam-o-Alaikum Al Ramlah Travels! I have configured a Custom Umrah Itinerary.\nReference: *${existingApp.referenceNumber}*\nPilgrim: ${existingApp.customerName}\nTravellers: ${existingApp.adults} Adults, ${existingApp.children} Children, ${existingApp.infants} Infants\nPlease prepare my confirmed live rate quotation.`

  return {
    success: true,
    idempotentReplay: true,
    referenceNumber: existingApp.referenceNumber,
    applicationId: existingApp.id,
    isVisaOnly,
    calculatedVisaTier: existingApp.calculatedVisaTier,
    calculatedVisaTotalPkr: existingApp.calculatedVisaTotalPkr,
    totalKsaDays,
    whatsappUrl: toWaMeUrl(agencyWhatsapp, waMessage),
  }
}

export async function submitCustomApplication(
  rawInput: unknown,
  _testExecutor?: DbOrTx
): Promise<CustomApplicationResult> {
  if (hasTriggeredHoneypot(rawInput)) {
    return {
      success: false,
      error: "Unable to process submission. Please refresh and try again.",
    }
  }

  const parsed = strictCustomUmrahSchema.safeParse(rawInput)
  if (!parsed.success) {
    const fieldErrors = collectZodFieldErrors(parsed.error)
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ?? "Invalid application parameters.",
      fieldErrors,
    }
  }

  const execDb: DbOrTx =
    process.env.NODE_ENV !== "production" &&
    _testExecutor &&
    typeof (_testExecutor as { select?: unknown }).select === "function"
      ? _testExecutor
      : db

  const runAtomic = async <T>(fn: (tx: DbOrTx) => Promise<T>): Promise<T> => {
    if (execDb !== db) {
      return fn(execDb)
    }
    return withTransaction(fn)
  }

  const data = parsed.data
  const [settings] = await execDb.select().from(schema.agencySettings).limit(1)
  const agencyWhatsapp = settings?.primaryWhatsapp ?? "923274029701"

  if (data.clientSubmissionId) {
    const existing = await execDb.query.applications.findFirst({
      where: eq(
        schema.applications.clientSubmissionId,
        data.clientSubmissionId
      ),
    })
    if (existing) {
      return buildIdempotentCustomReplay(existing, agencyWhatsapp)
    }
  }

  const clientIp = await resolveClientIp(rawInput)
  const rl = await enforceRateLimit("submit-custom", clientIp, {
    max: 10,
    windowSec: 600,
  })
  if (!rl.allowed) {
    return {
      success: false,
      error:
        "Too many submissions from your network. Please wait a few minutes and try again.",
    }
  }

  const normalizedPhone = normalizePublicPhone(data.contact.customerPhone)
  if (!normalizedPhone) {
    return {
      success: false,
      error: "Please enter a valid phone number.",
      fieldErrors: {
        "contact.customerPhone": "Please enter a valid phone number.",
      },
    }
  }
  const normalizedWhatsapp = data.contact.customerWhatsapp
    ? normalizePublicPhone(data.contact.customerWhatsapp)
    : normalizedPhone

  const { adults, children, infants } = data.passengers
  const totalPassportCount = adults + children + infants
  const bedAndSeatCount = adults + children

  const isVisaOnly =
    data.presetMode === "visa_only" ||
    (data.includeVisa &&
      !data.includeFlights &&
      !data.includeHotels &&
      !data.includeTransport &&
      !data.includeZiyarat)

  let arrivalIso = data.ksaArrivalDate ?? null
  let departureIso = data.ksaDepartureDate ?? null
  if ((!arrivalIso || !departureIso) && data.transportSegments?.length) {
    const segDates = data.transportSegments
      .map((s) => s.scheduledDate)
      .filter((d): d is string => Boolean(d && isStrictIsoCalendarDate(d)))
      .sort()
    if (segDates.length > 0) {
      arrivalIso = arrivalIso ?? segDates[0]!
      departureIso = departureIso ?? segDates[segDates.length - 1]!
    }
  }

  let calculatedVisaTier: "short_term" | "long_term" | null = null
  let lockedVisaPerPersonPkr: number | null = null
  let calculatedVisaTotalPkr: number | null = null
  let totalKsaDays: number | null = null

  if (arrivalIso && departureIso) {
    totalKsaDays = computeInclusiveDaysStrict(arrivalIso, departureIso)
  }

  if (data.includeVisa) {
    if (!arrivalIso || !departureIso || totalKsaDays === null) {
      return {
        success: false,
        error:
          "KSA arrival and departure dates are required for Umrah visa calculation.",
        fieldErrors: {
          ksaArrivalDate: "KSA arrival date is required.",
          ksaDepartureDate: "KSA departure date is required.",
        },
      }
    }

    const visaRateRows = await execDb.select().from(schema.visaRates)
    const shortTermRow = visaRateRows.find((r) => r.tier === "short_term")
    const longTermRow = visaRateRows.find((r) => r.tier === "long_term")
    const requiredRow = totalKsaDays <= 30 ? shortTermRow : longTermRow

    if (!requiredRow || requiredRow.pricePkr <= 0) {
      return {
        success: false,
        error:
          "Official Umrah visa tariff schedule is temporarily unavailable. Please contact our desk on WhatsApp.",
      }
    }

    const liveSarToPkrRate = Number(settings?.sarToPkrRate ?? 0)
    if (
      data.includeHotels &&
      (!Number.isFinite(liveSarToPkrRate) || liveSarToPkrRate <= 0)
    ) {
      return {
        success: false,
        error:
          "Live Masar SAR conversion tariff is temporarily unavailable. Please contact our desk on WhatsApp.",
      }
    }

    const visaCalc = calculateVisaTierAndCost(
      arrivalIso,
      departureIso,
      totalPassportCount,
      {
        shortTermPricePkr: shortTermRow?.pricePkr ?? requiredRow.pricePkr,
        longTermPricePkr: longTermRow?.pricePkr ?? requiredRow.pricePkr,
        longTermPriceSar: longTermRow?.priceSar ?? requiredRow.priceSar,
        withoutMasarPriceSar:
          shortTermRow?.withoutMasarPriceSar ??
          requiredRow.withoutMasarPriceSar,
        withMasar10DaysSar:
          shortTermRow?.withMasar10DaysSar ?? requiredRow.withMasar10DaysSar,
        withMasar15DaysSar:
          shortTermRow?.withMasar15DaysSar ?? requiredRow.withMasar15DaysSar,
        withMasar21DaysSar:
          shortTermRow?.withMasar21DaysSar ?? requiredRow.withMasar21DaysSar,
        withMasar28DaysSar:
          shortTermRow?.withMasar28DaysSar ?? requiredRow.withMasar28DaysSar,
      },
      {
        withMasar: data.includeHotels,
        sarToPkrRate: data.includeHotels ? liveSarToPkrRate : undefined,
      }
    )

    if (
      !Number.isFinite(visaCalc.totalVisaCostPkr) ||
      visaCalc.totalVisaCostPkr <= 0
    ) {
      return {
        success: false,
        error:
          "Unable to compute valid Umrah visa total. Please contact our desk on WhatsApp.",
      }
    }

    calculatedVisaTier = visaCalc.tier
    lockedVisaPerPersonPkr = Math.round(visaCalc.pricePerPassportPkr)
    calculatedVisaTotalPkr = Math.round(visaCalc.totalVisaCostPkr)
    totalKsaDays = visaCalc.totalKsaDays
  }

  const hasRoutingContext =
    data.includeHotels ||
    data.includeFlights ||
    (data.includeTransport && data.presetMode !== "transport_only")

  const resolvedCitySequence = hasRoutingContext
    ? (data.citySequence ?? null)
    : null
  const startsInMakkah = Boolean(
    resolvedCitySequence && resolvedCitySequence.startsWith("makkah")
  )

  const selectedHotelsSnapshotMap = new Map<
    string,
    {
      name: string | null
      starRating: number | null
      distanceMeters: number | null
      isShuttle: boolean
    }
  >()

  if (data.includeHotels && data.hotelStays && data.hotelStays.length > 0) {
    if (arrivalIso && departureIso) {
      const expectedStayNights = Math.max(
        0,
        computeInclusiveDaysStrict(arrivalIso, departureIso) - 1
      )
      const sumStayNights = data.hotelStays.reduce(
        (acc, s) => acc + s.nights,
        0
      )
      if (expectedStayNights <= 0 || sumStayNights !== expectedStayNights) {
        return {
          success: false,
          error: `Total hotel stay nights (${sumStayNights}) must match your ${expectedStayNights}-night KSA travel window.`,
          fieldErrors: {
            hotelStays:
              "Total hotel stay nights must match your KSA travel window.",
          },
        }
      }
    }

    for (let i = 0; i < data.hotelStays.length; i++) {
      const stay = data.hotelStays[i]!
      if (stay.roomCategory === "private") {
        const alloc = stay.privateRoomAllocation ?? {
          double: 0,
          triple: 0,
          quad: 0,
        }
        const privateBeds = alloc.double * 2 + alloc.triple * 3 + alloc.quad * 4
        if (privateBeds <= 0 || privateBeds < bedAndSeatCount) {
          return {
            success: false,
            error: `Private room allocation on stay #${stay.stayOrder} provides ${privateBeds} bed(s), fewer than ${bedAndSeatCount} bed-occupying traveller(s).`,
            fieldErrors: {
              [`hotelStays.${i}.privateRoomAllocation`]:
                "Private room allocation must accommodate all adult and child travellers.",
            },
          }
        }
      }
    }

    const requestedHotelIds = Array.from(
      new Set(data.hotelStays.map((s) => s.hotelId))
    )
    const matchedHotels = await execDb
      .select({
        id: schema.hotels.id,
        name: schema.hotels.name,
        city: schema.hotels.city,
        starRating: schema.hotels.starRating,
        distanceMeters: schema.hotels.distanceMeters,
        accessType: schema.hotels.accessType,
        isActive: schema.hotels.isActive,
      })
      .from(schema.hotels)
      .where(inArray(schema.hotels.id, requestedHotelIds))

    const hotelsById = new Map(matchedHotels.map((h) => [h.id, h]))
    for (let i = 0; i < data.hotelStays.length; i++) {
      const stay = data.hotelStays[i]!
      const dbHotel = hotelsById.get(stay.hotelId)
      if (!dbHotel || !dbHotel.isActive) {
        return {
          success: false,
          error:
            "One or more selected hotels are inactive or unavailable. Please reselect an active property.",
          fieldErrors: {
            [`hotelStays.${i}.hotelId`]: "Selected hotel is unavailable.",
          },
        }
      }
      if (dbHotel.city !== stay.city) {
        return {
          success: false,
          error: `Stay #${stay.stayOrder} must reference an active ${
            stay.city === "makkah" ? "Makkah" : "Madinah"
          } hotel.`,
          fieldErrors: {
            [`hotelStays.${i}.hotelId`]: `Hotel must belong to ${stay.city === "makkah" ? "Makkah" : "Madinah"}.`,
          },
        }
      }
      selectedHotelsSnapshotMap.set(dbHotel.id, {
        name: typeof dbHotel.name === "string" ? dbHotel.name : null,
        starRating:
          typeof dbHotel.starRating === "number" &&
          dbHotel.starRating >= 1 &&
          dbHotel.starRating <= 5
            ? Math.round(dbHotel.starRating)
            : null,
        distanceMeters:
          typeof dbHotel.distanceMeters === "number" &&
          dbHotel.distanceMeters >= 0
            ? Math.round(dbHotel.distanceMeters)
            : null,
        isShuttle: dbHotel.accessType === "shuttle",
      })
    }
  }

  let resolvedEntryAirport: "JED" | "MED" | null = null
  let resolvedExitAirport: "JED" | "MED" | null = null

  if (hasRoutingContext) {
    if (startsInMakkah) {
      resolvedEntryAirport = "JED"
    } else if (
      resolvedCitySequence === "madinah_makkah" ||
      resolvedCitySequence === "madinah_makkah_madinah" ||
      resolvedCitySequence === "madinah_only"
    ) {
      if (
        data.entryAirport &&
        data.entryAirport !== "MED" &&
        data.entryAirport !== "JED"
      ) {
        return {
          success: false,
          error: "Invalid KSA entry airport selected for Madinah arrival.",
          fieldErrors: { entryAirport: "Select MED or JED entry airport." },
        }
      }
      resolvedEntryAirport = data.entryAirport ?? "MED"
    } else if (data.entryAirport) {
      resolvedEntryAirport = data.entryAirport
    }

    if (
      resolvedCitySequence === "makkah_only" ||
      resolvedCitySequence === "makkah_madinah_makkah" ||
      resolvedCitySequence === "makkah_madinah_jeddah"
    ) {
      // CONST-DOM-04: Makkah has no civilian airport; departing from Makkah locks exit to JED
      resolvedExitAirport = "JED"
    } else if (data.exitAirport) {
      resolvedExitAirport = data.exitAirport
    } else if (
      resolvedCitySequence === "makkah_madinah" ||
      resolvedCitySequence === "madinah_makkah_madinah" ||
      resolvedCitySequence === "madinah_only"
    ) {
      resolvedExitAirport = "MED"
    } else if (resolvedCitySequence) {
      resolvedExitAirport = "JED"
    }
  }

  const allVehicles =
    data.includeTransport || (data.includeZiyarat && data.ziyaratVehicleId)
      ? await execDb.select().from(schema.vehicles)
      : []
  const allSectors = data.includeTransport
    ? await execDb.select().from(schema.transportSectors)
    : []

  if (data.includeZiyarat && data.ziyaratVehicleId) {
    const ziyaratVeh = allVehicles.find(
      (v) => v.id === data.ziyaratVehicleId && v.isActive
    )
    if (!ziyaratVeh) {
      return {
        success: false,
        error: "Selected Ziyarat transport vehicle is inactive or unavailable.",
        fieldErrors: {
          ziyaratVehicleId: "Selected Ziyarat vehicle is unavailable.",
        },
      }
    }
  }

  const resolvedAttribution = await resolvePersistedAttribution(
    data.attribution
  )

  try {
    const txResult = await runAtomic(async (tx) => {
      const referenceNumber = await allocateUniqueReferenceNumber(tx)
      const now = new Date()
      const initialAgreedTotal =
        isVisaOnly && calculatedVisaTotalPkr && calculatedVisaTotalPkr > 0
          ? calculatedVisaTotalPkr
          : 0
      const initialDepositRequired =
        initialAgreedTotal > 0
          ? computeDefaultDepositRequiredPkr(initialAgreedTotal)
          : 0
      const visaNotes =
        initialAgreedTotal > 0
          ? `Official Fixed Umrah Visa Rate (${
              calculatedVisaTier === "long_term"
                ? "Long-Term >30 Days"
                : "Short-Term <=30 Days"
            }) for ${totalPassportCount} passport(s).`
          : null

      const customGatewayRow =
        data.includeFlights && data.departureCityId
          ? (
              await tx
                .select({
                  id: schema.departureCities.id,
                  airportCode: schema.departureCities.airportCode,
                })
                .from(schema.departureCities)
                .where(eq(schema.departureCities.id, data.departureCityId))
                .limit(1)
            ).find(
              (c) =>
                c?.id === data.departureCityId &&
                typeof c.airportCode === "string"
            ) ?? null
          : null

      const customAirlineRow =
        data.includeFlights && data.preferredAirlineId
          ? (
              await tx
                .select({
                  id: schema.airlines.id,
                  iataCode: schema.airlines.iataCode,
                  name: schema.airlines.name,
                })
                .from(schema.airlines)
                .where(eq(schema.airlines.id, data.preferredAirlineId))
                .limit(1)
            ).find(
              (a) =>
                a?.id === data.preferredAirlineId &&
                typeof a.iataCode === "string"
            ) ?? null
          : null

      const customStayLegs: StayLeg[] =
        data.includeHotels && data.hotelStays && data.hotelStays.length > 0
          ? [...data.hotelStays]
              .sort((a, b) => a.stayOrder - b.stayOrder)
              .map((stay, idx) => {
                const meta = selectedHotelsSnapshotMap.get(stay.hotelId)
                return {
                  leg: idx + 1,
                  city: stay.city,
                  hotelId: stay.hotelId,
                  name:
                    meta?.name && meta.name.trim().length > 0
                      ? meta.name.trim()
                      : stay.city === "makkah"
                        ? "Makkah Hotel"
                        : "Madinah Hotel",
                  stars: meta?.starRating ?? null,
                  distanceMeters: meta?.distanceMeters ?? null,
                  isShuttle: Boolean(meta?.isShuttle),
                  orSimilar: false,
                  nights: Math.max(0, Math.round(stay.nights)),
                  checkInDate: stay.checkInDate ?? null,
                  checkOutDate: stay.checkOutDate ?? null,
                }
              })
          : []

      const firstMealPlanRaw =
        data.includeHotels && data.hotelStays?.[0]?.mealPlan
          ? data.hotelStays[0].mealPlan
          : "room_only"
      const customMealPlan:
        "room_only" | "breakfast" | "half_board" | "full_board" =
        firstMealPlanRaw === "breakfast" ||
        firstMealPlanRaw === "half_board" ||
        firstMealPlanRaw === "full_board"
          ? firstMealPlanRaw
          : "room_only"

      const customSnapshot = buildCustomInquirySnapshot({
        capturedAtIso: now.toISOString(),
        bookingKind: "custom_builder",
        flight:
          data.includeFlights || arrivalIso || departureIso
            ? {
                canonicalFlightKey: null,
                batchCode: null,
                gatewayCode: customGatewayRow?.airportCode ?? null,
                arrivalAirportCode: resolvedEntryAirport,
                airlineIata: customAirlineRow?.iataCode ?? null,
                airlineName: customAirlineRow?.name ?? null,
                outboundFlightNumber: null,
                outboundDate: arrivalIso,
                outboundTime: null,
                returnFlightNumber: null,
                returnDate: departureIso,
                returnTime: null,
                baggageAllowance: null,
                mealIncluded: null,
                seatsRemainingAtInquiry: null,
              }
            : null,
        hotels:
          customStayLegs.length > 0 ||
          data.includeVisa ||
          data.includeTransport ||
          data.includeZiyarat
            ? {
                stays: customStayLegs,
                inclusions: {
                  visa: data.includeVisa,
                  transport: data.includeTransport,
                  ziyarat: data.includeZiyarat,
                  giftedInclusions: [],
                  hotelMealPlan: customMealPlan,
                },
                roomOccupancyRule: null,
              }
            : null,
        pricing: {
          selectedRoomType: null,
          pax: {
            adults,
            childrenWithBed: children,
            childrenWithoutBed: 0,
            infants,
          },
          unitRetailPkr: isVisaOnly ? lockedVisaPerPersonPkr : null,
          unitNetPkr: null,
          cwbRetailPkr: null,
          cwbNetPkr: null,
          infantRetailPkr: null,
          infantNetPkr: null,
          totalRetailPkr: initialAgreedTotal,
          totalNetPkr: null,
        },
      })

      const [insertedApp] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber,
          clientSubmissionId: data.clientSubmissionId || null,
          source: "custom_builder",
          presetMode: data.presetMode,
          status: isVisaOnly ? "quoted" : "pending_quote",
          customerName: data.contact.customerName,
          customerPhone: normalizedPhone.e164,
          customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
          customerEmail: data.contact.customerEmail || null,
          customerCity: data.contact.customerCity,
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
          includeVisa: data.includeVisa,
          includeFlights: data.includeFlights,
          includeHotels: data.includeHotels,
          includeTransport: data.includeTransport,
          includeZiyarat: data.includeZiyarat,
          ksaArrivalDate: arrivalIso,
          ksaDepartureDate: departureIso,
          totalKsaDays,
          citySequence: resolvedCitySequence,
          entryAirport: resolvedEntryAirport,
          exitAirport: resolvedExitAirport,
          departureCityId:
            data.includeFlights && data.departureCityId
              ? data.departureCityId
              : null,
          flightRouteType: data.includeFlights
            ? (data.flightRouteType ?? "direct")
            : null,
          cabinClass: data.includeFlights
            ? (data.cabinClass ?? "economy")
            : null,
          preferredAirlineId:
            data.includeFlights && data.preferredAirlineId
              ? data.preferredAirlineId
              : null,
          ziyaratScope: data.includeZiyarat
            ? (data.ziyaratScope ?? "both")
            : null,
          ziyaratVehicleId:
            data.includeZiyarat && data.ziyaratVehicleId
              ? data.ziyaratVehicleId
              : null,
          selectedZiyaratPlaceIds: data.includeZiyarat
            ? (data.selectedZiyaratPlaceIds ?? [])
            : [],
          calculatedVisaTier,
          lockedVisaRatePerPersonPkr: lockedVisaPerPersonPkr,
          calculatedVisaTotalPkr,
          inquirySnapshotJson: customSnapshot,
          agreedTotalPkr: initialAgreedTotal,
          depositRequiredPkr: initialDepositRequired,
          paymentStatus: "unpaid",
          customerPriceNotes: visaNotes,
          specialRequests: data.contact.specialRequests || null,
          quoteSentAt: isVisaOnly ? now : null,
        })
        .returning()

      if (!insertedApp) {
        throw new CustomApplicationValidationError(
          "Failed to persist application dossier."
        )
      }

      if (data.includeHotels && data.hotelStays && data.hotelStays.length > 0) {
        await tx.insert(schema.applicationHotelStays).values(
          data.hotelStays.map((stay) => ({
            applicationId: insertedApp.id,
            stayOrder: stay.stayOrder,
            city: stay.city,
            hotelId: stay.hotelId,
            nights: stay.nights,
            checkInDate: stay.checkInDate,
            checkOutDate: stay.checkOutDate,
            roomCategory: stay.roomCategory,
            sharedRoomType:
              stay.roomCategory === "shared"
                ? (stay.sharedRoomType ?? "sharing")
                : null,
            privateRoomAllocation:
              stay.roomCategory === "private"
                ? (stay.privateRoomAllocation ?? {
                    double: 0,
                    triple: 0,
                    quad: 0,
                  })
                : null,
            mealPlan: stay.mealPlan ?? "room_only",
            includeBreakfast:
              stay.includeBreakfast ||
              ["breakfast", "half_board", "full_board"].includes(
                stay.mealPlan ?? ""
              ),
            includeLunch: stay.includeLunch || stay.mealPlan === "full_board",
            includeDinner:
              stay.includeDinner ||
              ["half_board", "full_board"].includes(stay.mealPlan ?? ""),
          }))
        )
      }

      if (
        data.includeTransport &&
        data.transportSegments &&
        data.transportSegments.length > 0
      ) {
        const segmentRows = data.transportSegments.map((seg) => {
          const veh = allVehicles.find(
            (v) => v.id === seg.vehicleId && v.isActive
          )
          const resolvedSector = allSectors.find(
            (s) =>
              (s.id === seg.sectorId || s.code === seg.sectorId) && s.isActive
          )
          if (!veh || !resolvedSector) {
            throw new CustomApplicationValidationError(
              "Selected transport sector or vehicle is inactive or unavailable."
            )
          }

          let vehicleQuantity = 1
          if (seg.serviceType === "private") {
            const capCalc = calculateVehicleQuantity(bedAndSeatCount, {
              seatCapacity: veh.seatCapacity,
              bookingMode: veh.bookingMode,
              luggageCapacity: veh.luggageCapacity,
            })
            vehicleQuantity = Math.max(1, capCalc.requiredQuantity)
          }

          const persistedPickupTime =
            seg.serviceType === "shared"
              ? null
              : seg.pickupTime && seg.pickupTime.trim()
                ? seg.pickupTime.trim()
                : "10:00"

          return {
            applicationId: insertedApp.id,
            segmentOrder: seg.segmentOrder,
            sectorId: resolvedSector.id,
            serviceType: seg.serviceType,
            vehicleId: seg.vehicleId,
            vehicleQuantity,
            pickupTime: persistedPickupTime,
            scheduledDate: seg.scheduledDate || null,
          }
        })

        await tx.insert(schema.applicationTransportSegments).values(segmentRows)
      }

      await insertInitialTravellerSlotsTx(
        tx,
        insertedApp.id,
        data.passengers,
        now
      )

      return insertedApp
    })

    const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
    const waMessage = `${
      isVisaOnly
        ? `Assalam-o-Alaikum Al Ramlah Travels! I have submitted my Umrah Visa-Only booking.\nReference: *${txResult.referenceNumber}*\nPilgrim: ${data.contact.customerName}\nPassports: ${totalPassportCount}\nTotal Locked Amount: PKR ${(calculatedVisaTotalPkr ?? 0).toLocaleString()}`
        : `Assalam-o-Alaikum Al Ramlah Travels! I have configured a Custom Umrah Itinerary.\nReference: *${txResult.referenceNumber}*\nPilgrim: ${data.contact.customerName}\nTravellers: ${adults} Adults, ${children} Children, ${infants} Infants\nPlease prepare my confirmed live rate quotation.`
    }${waSuffix}`

    return {
      success: true,
      referenceNumber: txResult.referenceNumber,
      applicationId: txResult.id,
      isVisaOnly,
      calculatedVisaTier,
      calculatedVisaTotalPkr,
      totalKsaDays: totalKsaDays ?? 15,
      whatsappUrl: toWaMeUrl(agencyWhatsapp, waMessage),
    }
  } catch (err: unknown) {
    if (
      data.clientSubmissionId &&
      isUniqueViolationOnColumn(err, "client_submission_id")
    ) {
      const existing = await execDb.query.applications.findFirst({
        where: eq(
          schema.applications.clientSubmissionId,
          data.clientSubmissionId
        ),
      })
      if (existing) {
        return buildIdempotentCustomReplay(existing, agencyWhatsapp)
      }
    }
    logger.error("submitCustomApplication unexpected error", {
      clientSubmissionId: data.clientSubmissionId ?? null,
      presetMode: data.presetMode,
      error: err,
    })
    return {
      success: false,
      error:
        err instanceof CustomApplicationValidationError
          ? err.message
          : "Unable to submit custom pilgrimage request. Please check your itinerary selections and try again.",
    }
  }
}

export async function submitCustomUmrahApplication(
  rawInput: unknown,
  _testExecutor?: DbOrTx
): Promise<CustomApplicationResult> {
  return submitCustomApplication(rawInput, _testExecutor)
}

// ==========================================
// 2. SUBMIT GROUP PACKAGE BOOKING APPLICATION (`T-019`, `T-054`, `OD-09d`, `OD-12`)
// ==========================================

export async function submitGroupBookingApplication(
  rawInput: unknown
): Promise<GroupBookingResult> {
  if (hasTriggeredHoneypot(rawInput)) {
    return {
      success: false,
      error: "Unable to process submission. Please refresh and try again.",
    }
  }

  const parsed = strictGroupBookingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ?? "Invalid group booking details.",
      fieldErrors: collectZodFieldErrors(parsed.error),
    }
  }

  const data = parsed.data
  const roomOccupancyTier = (data.roomOccupancyTier ??
    data.selectedRoomType ??
    "quad") as "sharing" | "quint" | "quad" | "triple" | "double"
  const requestedHotelOptionCode = (
    data.selectedHotelOptionCode ||
    data.selectedMultiHotelOptionCode ||
    ""
  ).trim()

  const [settings] = await db.select().from(schema.agencySettings).limit(1)
  const agencyWhatsapp = settings?.primaryWhatsapp ?? "923274029701"

  if (data.clientSubmissionId) {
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
        estimatedTotalPkr: existingTotal,
        grandTotalPkr: existingTotal,
        whatsappUrl: toWaMeUrl(
          agencyWhatsapp,
          `Assalam-o-Alaikum Al Ramlah Travels! I have submitted a Group Umrah Reservation.\nReference: *${existing.referenceNumber}*\nPilgrim: ${existing.customerName}`
        ),
      }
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

  const normalizedPhone = normalizePublicPhone(data.contact.customerPhone)
  if (!normalizedPhone) {
    return {
      success: false,
      error: "Please enter a valid phone number.",
      fieldErrors: {
        "contact.customerPhone": "Please enter a valid phone number.",
      },
    }
  }
  const normalizedWhatsapp = data.contact.customerWhatsapp
    ? normalizePublicPhone(data.contact.customerWhatsapp)
    : normalizedPhone

  const {
    adults,
    children: childrenWithBed,
    childrenWithoutBed,
    infants,
  } = data.passengers
  const totalChildren = childrenWithBed + childrenWithoutBed
  const hotelBedCount = adults + childrenWithBed
  const bedAndSeatCount = adults + totalChildren
  const totalPassportCount = bedAndSeatCount + infants
  const todayPktIso = getTodayPktIso()
  const resolvedAttribution = await resolvePersistedAttribution(
    data.attribution
  )

  try {
    const txOut = await withTransaction(async (tx) => {
      const [pkg] = await tx
        .select()
        .from(schema.groupPackages)
        .where(
          and(
            eq(schema.groupPackages.id, data.groupPackageId),
            eq(schema.groupPackages.isActive, true)
          )
        )
        .limit(1)

      if (!pkg) {
        throw new Error("Selected group Umrah package is not available.")
      }

      const getDepartureValidationError = (
        dep: typeof schema.groupDepartures.$inferSelect
      ): string | null => {
        if (dep.status !== "open" && dep.status !== "filling_fast") {
          return "This departure batch is closed or sold out. Please select another departure."
        }
        if (dep.departureDate < todayPktIso) {
          return "This departure date has already passed. Please choose an upcoming departure."
        }
        const remainingSeats = dep.totalSeats - dep.bookedSeats
        if (remainingSeats < bedAndSeatCount) {
          return `Only ${Math.max(0, remainingSeats)} seat(s) remain on batch ${dep.batchCode}, which cannot accommodate ${bedAndSeatCount} seated pilgrim(s).`
        }
        return null
      }

      let selectedDeparture: typeof schema.groupDepartures.$inferSelect | null =
        null
      let deferredVendorADepartureError: string | null = null

      if (data.groupDepartureId) {
        const [dep] = await tx
          .select()
          .from(schema.groupDepartures)
          .where(
            and(
              eq(schema.groupDepartures.id, data.groupDepartureId),
              eq(schema.groupDepartures.packageId, pkg.id)
            )
          )
          .limit(1)

        if (!dep) {
          throw new Error(
            "Selected departure batch does not belong to this group package."
          )
        }

        const depErr = getDepartureValidationError(dep)
        if (depErr) {
          if (requestedHotelOptionCode) {
            deferredVendorADepartureError = depErr
          } else {
            throw new Error(depErr)
          }
        }

        selectedDeparture = dep
      } else {
        const allDeps = await tx
          .select()
          .from(schema.groupDepartures)
          .where(eq(schema.groupDepartures.packageId, pkg.id))

        if (allDeps.length > 0) {
          const validOpen = allDeps
            .filter(
              (d) =>
                (d.status === "open" || d.status === "filling_fast") &&
                d.departureDate >= todayPktIso &&
                d.totalSeats - d.bookedSeats >= bedAndSeatCount
            )
            .sort((a, b) => a.departureDate.localeCompare(b.departureDate))

          if (validOpen.length === 0) {
            const noOpenMsg =
              "No open upcoming departure batches with sufficient seats are available for this package."
            if (!requestedHotelOptionCode) {
              throw new Error(noOpenMsg)
            }
            const fallbackDep = [...allDeps].sort((a, b) => {
              const aClosed = a.status === "closed" ? 1 : 0
              const bClosed = b.status === "closed" ? 1 : 0
              if (aClosed !== bClosed) return aClosed - bClosed
              return a.departureDate.localeCompare(b.departureDate)
            })[0]!
            selectedDeparture = fallbackDep
            deferredVendorADepartureError = noOpenMsg
          } else {
            selectedDeparture = validOpen[0]!
          }
        }
      }

      let selectedHotelOptionLabel: string | null = null
      let resolvedHotelOptionCode: string | null = null
      let ratePerPersonPkr = 0
      let netUnitCostPkr: number | null = null
      let resolvedPackageRow: typeof schema.groupPackages.$inferSelect = pkg
      let resolvedDepartureRow:
        | typeof schema.groupDepartures.$inferSelect
        | null = selectedDeparture
      let snapshotPackageId = pkg.id
      let snapshotDepartureId: string | null = selectedDeparture?.id ?? null
      let snapshotSupplierId: string | null = pkg.supplierId ?? null
      let snapshotAirlineId: string | null = pkg.airlineId ?? null
      let snapshotIncludesVisa = pkg.includesVisa
      let snapshotIncludesTransport = pkg.includesTransport
      let snapshotIncludesZiyarat = pkg.includesZiyarat
      let matrixResolvedInclusions: {
        giftedInclusions: string[]
        mealIncluded: boolean | null
        baggageAllowance: string | null
      } | null = null
      let snapshotMakkahName: string | null = pkg.makkahHotelNameSnapshot ?? null
      let snapshotMadinahName: string | null =
        pkg.madinahHotelNameSnapshot ?? null
      let snapshotMakkahNights: number = pkg.makkahNights
      let snapshotMadinahNights: number = pkg.madinahNights
      let snapshotBatchCode: string | null = selectedDeparture?.batchCode ?? null
      let snapshotOutboundFlightNumber: string | null =
        selectedDeparture?.outboundFlightNumber ?? null
      let snapshotReturnFlightNumber: string | null =
        selectedDeparture?.returnFlightNumber ?? null
      let snapshotDepartureDate: string | null =
        selectedDeparture?.departureDate ?? null
      let snapshotReturnDate: string | null =
        selectedDeparture?.returnDate ?? null
      let effectiveChildWithoutBedRetailPkr = Math.max(
        0,
        Math.floor(Number(pkg.childWithoutBedPricePkr ?? 0))
      )
      let effectiveChildWithoutBedNetPkr: number | null =
        pkg.netChildWithoutBedPkr ?? null
      let effectiveInfantRetailPkr = Math.max(
        0,
        Math.floor(Number(pkg.infantPricePkr ?? 0))
      )
      let effectiveInfantNetPkr: number | null = pkg.netInfantPkr ?? null

      if (requestedHotelOptionCode) {
        const parsedMultiOpts = parseMultiHotelOptionsJsonb(
          pkg.multiHotelOptions
        )
        const matchedOpt =
          parsedMultiOpts.length > 0
            ? parsedMultiOpts.find(
                (opt) =>
                  opt.pkgCode === requestedHotelOptionCode ||
                  opt.label === requestedHotelOptionCode ||
                  opt.vendorExternalRef === requestedHotelOptionCode
              )
            : undefined

        if (matchedOpt) {
          if (deferredVendorADepartureError) {
            throw new Error(deferredVendorADepartureError)
          }
          selectedHotelOptionLabel = `${matchedOpt.label} (${matchedOpt.makkahHotelName} / ${matchedOpt.madinahHotelName})`
          resolvedHotelOptionCode = (
            matchedOpt.pkgCode ||
            matchedOpt.vendorExternalRef ||
            requestedHotelOptionCode
          ).slice(0, 160)
          snapshotMakkahName = matchedOpt.makkahHotelName
          snapshotMadinahName = matchedOpt.madinahHotelName
          if (typeof matchedOpt.makkahNights === "number") {
            snapshotMakkahNights = matchedOpt.makkahNights
          }
          if (typeof matchedOpt.madinahNights === "number") {
            snapshotMadinahNights = matchedOpt.madinahNights
          }
          if (
            typeof matchedOpt.childWithoutBedPricePkr === "number" &&
            Number.isFinite(matchedOpt.childWithoutBedPricePkr)
          ) {
            effectiveChildWithoutBedRetailPkr = Math.max(
              0,
              Math.floor(matchedOpt.childWithoutBedPricePkr)
            )
          }
          if (matchedOpt.netChildWithoutBedPkr !== undefined) {
            effectiveChildWithoutBedNetPkr = matchedOpt.netChildWithoutBedPkr
          }
          if (
            typeof matchedOpt.infantPricePkr === "number" &&
            Number.isFinite(matchedOpt.infantPricePkr)
          ) {
            effectiveInfantRetailPkr = Math.max(
              0,
              Math.floor(matchedOpt.infantPricePkr)
            )
          }
          if (matchedOpt.netInfantPkr !== undefined) {
            effectiveInfantNetPkr = matchedOpt.netInfantPkr
          }

          if (roomOccupancyTier === "sharing") {
            ratePerPersonPkr = matchedOpt.sharingPricePkr
            netUnitCostPkr =
              matchedOpt.netSharingPkr ??
              (matchedOpt.vendorExternalRef ? null : pkg.netSharingPkr) ??
              null
          } else if (roomOccupancyTier === "quint") {
            ratePerPersonPkr = matchedOpt.quintPricePkr ?? 0
            netUnitCostPkr =
              matchedOpt.netQuintPkr ??
              (matchedOpt.vendorExternalRef ? null : pkg.netQuintPkr) ??
              null
          } else if (roomOccupancyTier === "quad") {
            ratePerPersonPkr = matchedOpt.quadPricePkr
            netUnitCostPkr =
              matchedOpt.netQuadPkr ??
              (matchedOpt.vendorExternalRef ? null : pkg.netQuadPkr) ??
              null
          } else if (roomOccupancyTier === "triple") {
            ratePerPersonPkr = matchedOpt.triplePricePkr
            netUnitCostPkr =
              matchedOpt.netTriplePkr ??
              (matchedOpt.vendorExternalRef ? null : pkg.netTriplePkr) ??
              null
          } else {
            ratePerPersonPkr = matchedOpt.doublePricePkr
            netUnitCostPkr =
              matchedOpt.netDoublePkr ??
              (matchedOpt.vendorExternalRef ? null : pkg.netDoublePkr) ??
              null
          }
        } else {
          const matrixOption = await resolveServerBookingOptionPricing({
            packageId: pkg.id,
            departureId: selectedDeparture?.id ?? null,
            optionCode: requestedHotelOptionCode,
            roomType: roomOccupancyTier,
          })
          if (!matrixOption) {
            throw new Error(
              "Selected hotel package tier option is invalid or no longer available. Please refresh and pick an active hotel tier."
            )
          }

          const matrixHotelPair = matrixOption.madinahHotelName
            ? `${matrixOption.makkahHotelName} & ${matrixOption.madinahHotelName}`
            : matrixOption.makkahHotelName
          selectedHotelOptionLabel = matrixHotelPair
          resolvedHotelOptionCode = matrixOption.optionCode.slice(0, 160)
          snapshotPackageId = matrixOption.packageId
          snapshotDepartureId =
            matrixOption.packageId !== pkg.id
              ? matrixOption.departureId
              : (matrixOption.departureId ?? selectedDeparture?.id ?? null)
          snapshotIncludesVisa = matrixOption.includesVisa
          snapshotIncludesTransport = matrixOption.includesTransport
          snapshotIncludesZiyarat = matrixOption.includesZiyarat
          matrixResolvedInclusions = {
            giftedInclusions: matrixOption.giftedInclusions ?? [],
            mealIncluded: matrixOption.mealIncluded ?? null,
            baggageAllowance: matrixOption.baggageAllowance ?? null,
          }
          snapshotSupplierId = matrixOption.supplierId ?? pkg.supplierId ?? null
          snapshotAirlineId = matrixOption.airlineId ?? pkg.airlineId ?? null
          snapshotMakkahName = matrixOption.makkahHotelName
          snapshotMadinahName = matrixOption.madinahHotelName
          snapshotMakkahNights = matrixOption.makkahNights
          snapshotMadinahNights = matrixOption.madinahNights
          snapshotBatchCode =
            matrixOption.batchCode ?? selectedDeparture?.batchCode ?? null
          snapshotOutboundFlightNumber =
            matrixOption.outboundFlightNumber ??
            selectedDeparture?.outboundFlightNumber ??
            null
          snapshotReturnFlightNumber =
            matrixOption.returnFlightNumber ??
            selectedDeparture?.returnFlightNumber ??
            null
          snapshotDepartureDate =
            matrixOption.departureDate ??
            selectedDeparture?.departureDate ??
            null
          snapshotReturnDate =
            matrixOption.returnDate ?? selectedDeparture?.returnDate ?? null
          ratePerPersonPkr = matrixOption.unitRetailPkr
          netUnitCostPkr = matrixOption.unitNetPkr
          effectiveChildWithoutBedRetailPkr = Math.max(
            0,
            Math.floor(Number(matrixOption.childWithoutBedRetailPkr ?? 0))
          )
          effectiveChildWithoutBedNetPkr = matrixOption.childWithoutBedNetPkr
          effectiveInfantRetailPkr = Math.max(
            0,
            Math.floor(Number(matrixOption.infantRetailPkr ?? 0))
          )
          effectiveInfantNetPkr = matrixOption.infantNetPkr

          const resolvedDifferentPackage = snapshotPackageId !== pkg.id
          const resolvedDifferentDeparture =
            snapshotDepartureId !== null &&
            snapshotDepartureId !== (selectedDeparture?.id ?? null)

          if (resolvedDifferentPackage) {
            const [siblingPkg] = await tx
              .select()
              .from(schema.groupPackages)
              .where(
                and(
                  eq(schema.groupPackages.id, snapshotPackageId),
                  eq(schema.groupPackages.isActive, true)
                )
              )
              .limit(1)
            if (!siblingPkg) {
              throw new Error(
                "Selected hotel package tier option is invalid or no longer available. Please refresh and pick an active hotel tier."
              )
            }
            resolvedPackageRow = siblingPkg
            snapshotSupplierId =
              siblingPkg.supplierId ?? matrixOption.supplierId ?? null
            snapshotAirlineId =
              siblingPkg.airlineId ?? matrixOption.airlineId ?? null

            if (snapshotDepartureId) {
              const [siblingDep] = await tx
                .select()
                .from(schema.groupDepartures)
                .where(
                  and(
                    eq(schema.groupDepartures.id, snapshotDepartureId),
                    eq(schema.groupDepartures.packageId, siblingPkg.id)
                  )
                )
                .limit(1)
              if (!siblingDep) {
                throw new Error(
                  "Selected departure batch is no longer available for this option. Please refresh and select another option."
                )
              }
              const siblingDepErr = getDepartureValidationError(siblingDep)
              if (siblingDepErr) {
                throw new Error(siblingDepErr)
              }
              resolvedDepartureRow = siblingDep
            } else {
              const siblingDeps = await tx
                .select()
                .from(schema.groupDepartures)
                .where(eq(schema.groupDepartures.packageId, siblingPkg.id))
              if (siblingDeps.length > 0) {
                const validSiblingOpen = siblingDeps
                  .filter(
                    (d) =>
                      (d.status === "open" || d.status === "filling_fast") &&
                      d.departureDate >= todayPktIso &&
                      d.totalSeats - d.bookedSeats >= bedAndSeatCount
                  )
                  .sort((a, b) =>
                    a.departureDate.localeCompare(b.departureDate)
                  )
                if (validSiblingOpen.length === 0) {
                  throw new Error(
                    "No open upcoming departure batches with sufficient seats are available for this option."
                  )
                }
                resolvedDepartureRow = validSiblingOpen[0]!
                snapshotDepartureId = resolvedDepartureRow.id
              } else {
                resolvedDepartureRow = null
              }
            }

            snapshotBatchCode =
              resolvedDepartureRow?.batchCode ?? matrixOption.batchCode ?? null
            snapshotOutboundFlightNumber =
              resolvedDepartureRow?.outboundFlightNumber ??
              matrixOption.outboundFlightNumber ??
              null
            snapshotReturnFlightNumber =
              resolvedDepartureRow?.returnFlightNumber ??
              matrixOption.returnFlightNumber ??
              null
            snapshotDepartureDate =
              resolvedDepartureRow?.departureDate ??
              matrixOption.departureDate ??
              null
            snapshotReturnDate =
              resolvedDepartureRow?.returnDate ??
              matrixOption.returnDate ??
              null
          } else if (resolvedDifferentDeparture && snapshotDepartureId) {
            const [resolvedDep] = await tx
              .select()
              .from(schema.groupDepartures)
              .where(
                and(
                  eq(schema.groupDepartures.id, snapshotDepartureId),
                  eq(schema.groupDepartures.packageId, pkg.id)
                )
              )
              .limit(1)
            if (!resolvedDep) {
              throw new Error(
                "Selected departure batch does not belong to this group package."
              )
            }
            const resolvedDepErr = getDepartureValidationError(resolvedDep)
            if (resolvedDepErr) {
              throw new Error(resolvedDepErr)
            }
            resolvedDepartureRow = resolvedDep
            snapshotBatchCode = resolvedDep.batchCode
            snapshotOutboundFlightNumber = resolvedDep.outboundFlightNumber
            snapshotReturnFlightNumber = resolvedDep.returnFlightNumber
            snapshotDepartureDate = resolvedDep.departureDate
            snapshotReturnDate = resolvedDep.returnDate
          } else if (deferredVendorADepartureError) {
            throw new Error(deferredVendorADepartureError)
          }
        }
      } else {
        if (roomOccupancyTier === "sharing") {
          ratePerPersonPkr =
            selectedDeparture?.sharingPriceOverridePkr !== null &&
            selectedDeparture?.sharingPriceOverridePkr !== undefined
              ? selectedDeparture.sharingPriceOverridePkr
              : pkg.sharingPricePkr
          netUnitCostPkr = pkg.netSharingPkr ?? null
        } else if (roomOccupancyTier === "quint") {
          ratePerPersonPkr =
            selectedDeparture?.quintPriceOverridePkr !== null &&
            selectedDeparture?.quintPriceOverridePkr !== undefined
              ? selectedDeparture.quintPriceOverridePkr
              : (pkg.quintPricePkr ?? 0)
          netUnitCostPkr = pkg.netQuintPkr ?? null
        } else if (roomOccupancyTier === "quad") {
          ratePerPersonPkr =
            selectedDeparture?.quadPriceOverridePkr ?? pkg.quadPricePkr
          netUnitCostPkr = pkg.netQuadPkr ?? null
        } else if (roomOccupancyTier === "triple") {
          ratePerPersonPkr =
            selectedDeparture?.triplePriceOverridePkr ?? pkg.triplePricePkr
          netUnitCostPkr = pkg.netTriplePkr ?? null
        } else {
          ratePerPersonPkr =
            selectedDeparture?.doublePriceOverridePkr ?? pkg.doublePricePkr
          netUnitCostPkr = pkg.netDoublePkr ?? null
        }
      }

      if (ratePerPersonPkr <= 0) {
        throw new Error(
          "Selected room occupancy tier is available On Request only. Please choose a published room tier or contact our concierge."
        )
      }

      if (childrenWithoutBed > 0 && effectiveChildWithoutBedRetailPkr <= 0) {
        throw new Error(
          "Child-Without-Bed pricing is not available for this option. Please add children with bed or request a custom quote."
        )
      }

      const effectiveRoomRules: RoomOccupancyRules = parseRoomOccupancyRulesJsonb(
        resolvedPackageRow.roomOccupancyRulesJson
      )

      const roomValidation = resolveWholeRoomMultipleValidation(
        roomOccupancyTier,
        hotelBedCount,
        effectiveRoomRules
      )
      if (!roomValidation.valid) {
        const message =
          roomValidation.message ??
          `Selected ${roomOccupancyTier.toUpperCase()} room does not match required occupancy rules.`
        throw new GroupBookingRoomValidationError(message, {
          roomOccupancyTier: message,
        })
      }

      const hasUnpricedInfant = infants > 0 && effectiveInfantRetailPkr <= 0
      const childWithoutBedTotalPkr =
        childrenWithoutBed * effectiveChildWithoutBedRetailPkr
      const infantTotalPkr = infants * effectiveInfantRetailPkr
      const estimatedTotalPkr =
        hotelBedCount * ratePerPersonPkr +
        childWithoutBedTotalPkr +
        infantTotalPkr

      const resolvedInfantNetPkr =
        effectiveInfantNetPkr !== null && effectiveInfantNetPkr > 0
          ? effectiveInfantNetPkr
          : effectiveInfantRetailPkr
      const resolvedChildWithoutBedNetPkr =
        effectiveChildWithoutBedNetPkr !== null &&
        effectiveChildWithoutBedNetPkr > 0
          ? effectiveChildWithoutBedNetPkr
          : effectiveChildWithoutBedRetailPkr
      const supplierNetCostPkr =
        netUnitCostPkr && netUnitCostPkr > 0
          ? hotelBedCount * netUnitCostPkr +
            childrenWithoutBed * resolvedChildWithoutBedNetPkr +
            infants * resolvedInfantNetPkr
          : 0
      const commissionPkr =
        supplierNetCostPkr > 0
          ? Math.max(0, estimatedTotalPkr - supplierNetCostPkr)
          : 0

      const isLandOnly = resolvedPackageRow.packageMode === "land_only"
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
        throw new GroupBookingRoomValidationError(
          "Preferred KSA arrival date must be today or an upcoming date.",
          {
            preferredArrivalDate:
              "Preferred KSA arrival date must be today or an upcoming date.",
          }
        )
      }

      const landOnlyArrivalDate = isLandOnly ? cleanPreferredArrivalDate : null
      const landOnlyDepartureDate =
        isLandOnly && landOnlyArrivalDate
          ? addDaysToIsoDate(
              landOnlyArrivalDate,
              Math.max(1, resolvedPackageRow.durationDays - 1)
            )
          : null

      const referenceNumber = await allocateUniqueReferenceNumber(tx)
      const userRequests = (
        data.specialRequests ||
        data.contact.specialRequests ||
        ""
      ).trim()
      const tierSummary = selectedHotelOptionLabel
        ? `Hotel Tier: ${selectedHotelOptionLabel}`
        : ""
      const ownFlightNote =
        isLandOnly && cleanOwnFlightDetails
          ? `Own Flight: ${cleanOwnFlightDetails}`
          : ""
      const combinedRequests = [tierSummary, ownFlightNote, userRequests]
        .filter(Boolean)
        .join(" | ")
        .slice(0, 1500)

      const now = new Date()
      const totalDays =
        !isLandOnly &&
        resolvedDepartureRow?.departureDate &&
        resolvedDepartureRow?.returnDate
          ? computeInclusiveDaysStrict(
              resolvedDepartureRow.departureDate,
              resolvedDepartureRow.returnDate
            )
          : resolvedPackageRow.durationDays

      const requiresPendingQuote = hasUnpricedInfant
      const infantNoteSuffix = hasUnpricedInfant
        ? " Excl. On-Request Infant Fare — concierge confirmation required."
        : ""
      const optionNoteToken =
        resolvedHotelOptionCode && selectedHotelOptionLabel
          ? ` [Option ${resolvedHotelOptionCode}: ${selectedHotelOptionLabel}]`
          : selectedHotelOptionLabel
            ? ` [${selectedHotelOptionLabel}]`
            : ""

      const paxBreakdownParts = [
        `${adults} adult(s)`,
        childrenWithBed > 0 ? `${childrenWithBed} child(ren) with bed` : null,
        childrenWithoutBed > 0
          ? `${childrenWithoutBed} child(ren) without bed`
          : null,
        infants > 0 ? `${infants} infant(s)` : null,
      ].filter(Boolean)

      const customerPriceNotes = isLandOnly
        ? `Land-Only Umrah Package: ${resolvedPackageRow.title}${optionNoteToken} (${roomOccupancyTier.toUpperCase()} tier) — ${paxBreakdownParts.join(", ")} (${hotelBedCount} hotel bed(s); own flights arranged separately${
            landOnlyArrivalDate
              ? `; preferred KSA arrival ${landOnlyArrivalDate}`
              : ""
          }).${
            hasUnpricedInfant
              ? infantNoteSuffix
              : " Booking pending concierge confirmation and deposit verification."
          }`
        : `Group Package: ${resolvedPackageRow.title}${optionNoteToken} (${roomOccupancyTier.toUpperCase()} tier) — ${paxBreakdownParts.join(", ")} (${hotelBedCount} hotel bed(s), ${bedAndSeatCount} flight seat(s)).${
            hasUnpricedInfant
              ? infantNoteSuffix
              : " Seats are soft-held pending deposit verification."
          }`

      const derivedGroupStayLegs = parseStayLegsJsonb(
        resolvedPackageRow.stayLegsJson
      )
      const derivedGroupCitySequence = inferCitySequenceFromStays(
        derivedGroupStayLegs,
        isLandOnly ? null : (resolvedDepartureRow?.arrivalAirportCode ?? null)
      )
      const expectedGroupAirports = derivedGroupCitySequence
        ? getExpectedAirportsForSequence(derivedGroupCitySequence)
        : { entryAirport: "JED" as const, exitAirport: "JED" as const }
      const resolvedGroupEntryAirport = isLandOnly
        ? null
        : (coerceAirportCode(resolvedDepartureRow?.arrivalAirportCode) ??
          expectedGroupAirports.entryAirport)
      const resolvedGroupExitAirport = isLandOnly
        ? null
        : expectedGroupAirports.exitAirport
      const resolvedGroupFlightRouteType: "direct" | "connecting" | null =
        isLandOnly
          ? null
          : resolvedDepartureRow?.isDirect === false ||
              (resolvedDepartureRow?.stopsCount ?? 0) > 0
            ? "connecting"
            : "direct"

      const packageRowForSnapshot: typeof schema.groupPackages.$inferSelect =
        matrixResolvedInclusions && resolvedPackageRow.id !== pkg.id
          ? {
              ...resolvedPackageRow,
              giftedInclusions:
                matrixResolvedInclusions.giftedInclusions.length > 0
                  ? [...matrixResolvedInclusions.giftedInclusions]
                  : resolvedPackageRow.giftedInclusions,
              inFlightMealIncluded:
                matrixResolvedInclusions.mealIncluded !== null
                  ? matrixResolvedInclusions.mealIncluded
                  : resolvedPackageRow.inFlightMealIncluded,
            }
          : resolvedPackageRow
      const departureRowForSnapshot:
        | typeof schema.groupDepartures.$inferSelect
        | null = isLandOnly
        ? null
        : resolvedDepartureRow && matrixResolvedInclusions?.baggageAllowance
          ? {
              ...resolvedDepartureRow,
              baggageAllowance:
                resolvedDepartureRow.baggageAllowance ??
                matrixResolvedInclusions.baggageAllowance,
            }
          : resolvedDepartureRow

      const groupSnapshotBundle = await captureGroupPackageSnapshotTx(tx, {
        packageRow: packageRowForSnapshot,
        departureRow: departureRowForSnapshot,
        supplierId: resolvedPackageRow.supplierId ?? snapshotSupplierId,
        airlineId: isLandOnly
          ? null
          : (resolvedPackageRow.airlineId ?? snapshotAirlineId),
        departureCityId: isLandOnly
          ? null
          : (resolvedDepartureRow?.departureCityId ?? null),
        optionCode: resolvedHotelOptionCode,
        fallbackMakkahHotelName: snapshotMakkahName,
        fallbackMadinahHotelName: snapshotMadinahName,
        fallbackMakkahNights: snapshotMakkahNights,
        fallbackMadinahNights: snapshotMadinahNights,
        fallbackBatchCode: isLandOnly ? null : snapshotBatchCode,
        fallbackOutboundFlightNumber: isLandOnly
          ? null
          : snapshotOutboundFlightNumber,
        fallbackReturnFlightNumber: isLandOnly
          ? null
          : snapshotReturnFlightNumber,
        fallbackDepartureDate: isLandOnly ? null : snapshotDepartureDate,
        fallbackReturnDate: isLandOnly ? null : snapshotReturnDate,
        includesVisa: snapshotIncludesVisa,
        includesTransport: snapshotIncludesTransport,
        includesZiyarat: snapshotIncludesZiyarat,
        landOnly: isLandOnly
          ? {
              preferredArrivalDate: landOnlyArrivalDate,
              calculatedDepartureDate: landOnlyDepartureDate,
              ownFlightDetails: cleanOwnFlightDetails,
            }
          : null,
        roomType: roomOccupancyTier,
        pax: {
          adults,
          childrenWithBed,
          childrenWithoutBed,
          infants,
        },
        pricing: {
          unitRetailPkr: ratePerPersonPkr,
          unitNetPkr: netUnitCostPkr,
          cwbRetailPkr: effectiveChildWithoutBedRetailPkr,
          cwbNetPkr: effectiveChildWithoutBedNetPkr,
          infantRetailPkr: effectiveInfantRetailPkr,
          infantNetPkr: effectiveInfantNetPkr,
          totalRetailPkr: estimatedTotalPkr,
          totalNetPkr: supplierNetCostPkr > 0 ? supplierNetCostPkr : null,
        },
        todayPktIso,
        now,
      })

      // OD-09d: Do NOT increment bookedSeats on unverified web inquiry; deferred to admin 'approved'
      const [insertedApp] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber,
          clientSubmissionId: data.clientSubmissionId || null,
          source: "group_booking",
          presetMode: "group_package",
          status: requiresPendingQuote ? "pending_quote" : "quoted",
          customerName: data.contact.customerName,
          customerPhone: normalizedPhone.e164,
          customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
          customerEmail: data.contact.customerEmail || null,
          customerCity: data.contact.customerCity,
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
          totalPassportCount,
          bedAndSeatCount,
          includeVisa: snapshotIncludesVisa,
          includeFlights: !isLandOnly,
          includeHotels: true,
          includeTransport: snapshotIncludesTransport,
          includeZiyarat: snapshotIncludesZiyarat,
          ksaArrivalDate: isLandOnly
            ? landOnlyArrivalDate
            : (resolvedDepartureRow?.departureDate ?? null),
          ksaDepartureDate: isLandOnly
            ? landOnlyDepartureDate
            : (resolvedDepartureRow?.returnDate ?? null),
          totalKsaDays: totalDays,
          citySequence: derivedGroupCitySequence,
          entryAirport: resolvedGroupEntryAirport,
          exitAirport: resolvedGroupExitAirport,
          flightRouteType: resolvedGroupFlightRouteType,
          departureCityId: isLandOnly
            ? null
            : (resolvedDepartureRow?.departureCityId ?? null),
          preferredAirlineId: isLandOnly
            ? null
            : (resolvedPackageRow.airlineId ?? snapshotAirlineId ?? null),
          groupPackageId: resolvedPackageRow.id,
          groupDepartureId: isLandOnly
            ? null
            : (resolvedDepartureRow?.id ?? null),
          selectedRoomType: roomOccupancyTier,
          selectedHotelOptionCode: resolvedHotelOptionCode,
          supplierId: resolvedPackageRow.supplierId ?? snapshotSupplierId ?? null,
          inquirySnapshotJson: groupSnapshotBundle.inquirySnapshotJson,
          vendorExternalRefSnapshot:
            groupSnapshotBundle.vendorExternalRefSnapshot,
          rawOptionRefSnapshot: groupSnapshotBundle.rawOptionRefSnapshot,
          upstreamSourceSnapshot: groupSnapshotBundle.upstreamSourceSnapshot,
          agreedTotalPkr: estimatedTotalPkr,
          depositRequiredPkr: requiresPendingQuote
            ? 0
            : computeDefaultDepositRequiredPkr(estimatedTotalPkr),
          supplierNetCostPkr,
          commissionPkr,
          paymentStatus: "unpaid",
          customerPriceNotes,
          specialRequests: combinedRequests || null,
          quoteSentAt: requiresPendingQuote ? null : now,
        })
        .returning()

      if (!insertedApp) {
        throw new Error("Failed to persist group booking dossier.")
      }

      await insertInitialTravellerSlotsTx(
        tx,
        insertedApp.id,
        { adults, children: totalChildren, infants },
        now
      )

      return {
        insertedApp,
        pkg: resolvedPackageRow,
        selectedDeparture: resolvedDepartureRow,
        estimatedTotalPkr,
        hasUnpricedInfant,
      }
    })

    const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
    const waMessage = `Assalam-o-Alaikum Al Ramlah Travels! I have submitted a Group Umrah Reservation.\nReference: *${txOut.insertedApp.referenceNumber}*\nPackage: ${txOut.pkg.title}\nRoom Tier: ${roomOccupancyTier.toUpperCase()}\nPilgrim: ${data.contact.customerName}\nTravellers: ${adults} Adults, ${childrenWithBed} Children${childrenWithoutBed > 0 ? `, ${childrenWithoutBed} Children (No Bed)` : ""}, ${infants} Infants\nEstimated Total: PKR ${txOut.estimatedTotalPkr.toLocaleString()}${
      txOut.hasUnpricedInfant ? " (Excl. On-Request Infant Fare)" : ""
    }${waSuffix}`

    return {
      success: true,
      referenceNumber: txOut.insertedApp.referenceNumber,
      applicationId: txOut.insertedApp.id,
      estimatedTotalPkr: txOut.estimatedTotalPkr,
      grandTotalPkr: txOut.estimatedTotalPkr,
      whatsappUrl: toWaMeUrl(agencyWhatsapp, waMessage),
    }
  } catch (err: unknown) {
    if (
      data.clientSubmissionId &&
      isUniqueViolationOnColumn(err, "client_submission_id")
    ) {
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
          estimatedTotalPkr: existingTotal,
          grandTotalPkr: existingTotal,
          whatsappUrl: toWaMeUrl(
            agencyWhatsapp,
            `Assalam-o-Alaikum Al Ramlah Travels! I have submitted a Group Umrah Reservation.\nReference: *${existing.referenceNumber}*\nPilgrim: ${existing.customerName}`
          ),
        }
      }
    }
    if (err instanceof GroupBookingRoomValidationError) {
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
          : "Unable to submit group booking request.",
    }
  }
}

// ==========================================
// 2b. SUBMIT GROUP TICKET APPLICATION (`Spec 0032` / `OD-12`)
// ==========================================

export async function submitGroupTicketApplication(
  rawInput: unknown
): Promise<GroupTicketBookingResult> {
  if (hasTriggeredHoneypot(rawInput)) {
    return {
      success: false,
      error: "Unable to process submission. Please refresh and try again.",
    }
  }

  const parsed = strictGroupTicketSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ??
        "Invalid group ticket booking details.",
      fieldErrors: collectZodFieldErrors(parsed.error),
    }
  }

  const data = parsed.data
  const [settings] = await db.select().from(schema.agencySettings).limit(1)
  const agencyWhatsapp = settings?.primaryWhatsapp ?? "923274029701"

  if (data.clientSubmissionId) {
    const existing = await db.query.applications.findFirst({
      where: eq(
        schema.applications.clientSubmissionId,
        data.clientSubmissionId
      ),
    })
    if (existing) {
      const existingTotal = existing.agreedTotalPkr ?? 0
      const replayWaLink = toWaMeUrl(
        agencyWhatsapp,
        `Assalam-o-Alaikum Al Ramlah Travels! I have reserved a Group Flight Ticket.\nReference: *${existing.referenceNumber}*\nPilgrim: ${existing.customerName}`
      )
      return {
        success: true,
        idempotentReplay: true,
        referenceNumber: existing.referenceNumber,
        applicationId: existing.id,
        estimatedTotalPkr: existingTotal,
        grandTotalPkr: existingTotal,
        whatsappLink: replayWaLink,
        whatsappUrl: replayWaLink,
      }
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

  const normalizedPhone = normalizePublicPhone(data.contact.customerPhone)
  if (!normalizedPhone) {
    return {
      success: false,
      error: "Please enter a valid phone number.",
      fieldErrors: {
        "contact.customerPhone": "Please enter a valid phone number.",
      },
    }
  }
  const normalizedWhatsapp = data.contact.customerWhatsapp
    ? normalizePublicPhone(data.contact.customerWhatsapp)
    : normalizedPhone

  const { adults, children, infants } = data.passengers
  const totalPassportCount = adults + children + infants
  const bedAndSeatCount = adults + children
  const todayPktIso = getTodayPktIso()
  const resolvedAttribution = await resolvePersistedAttribution(
    data.attribution
  )

  try {
    const txOut = await withTransaction(async (tx) => {
      const [ticket] = await tx
        .select()
        .from(schema.groupTickets)
        .where(
          and(
            eq(schema.groupTickets.id, data.groupTicketId),
            eq(schema.groupTickets.isActive, true)
          )
        )
        .limit(1)

      if (!ticket) {
        throw new Error("Selected group ticket inventory is not available.")
      }

      if (ticket.status !== "open" && ticket.status !== "filling_fast") {
        throw new Error(
          "This group ticket batch is closed or sold out. Please select another flight."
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
          throw new GroupBookingRoomValidationError(msg, {
            "passengers.children": msg,
          })
        }
        const msg = `This group ticket fare (${ticket.outboundFlightNumber}) is Adult-Only and does not accept infants (<2 yrs).${familyBackupHint}`
        throw new GroupBookingRoomValidationError(msg, {
          "passengers.infants": msg,
        })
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
      const infantUnitPkr = Math.max(
        0,
        Math.floor(Number(ticket.infantPricePkr ?? 0))
      )
      const hasUnpricedInfant = infants > 0 && infantUnitPkr <= 0
      const estimatedTotalPkr =
        adults * ticket.adultPricePkr +
        children * childUnitPkr +
        infants * infantUnitPkr

      let supplierNetCostPkr = 0
      let commissionPkr = 0
      const netChildUnitPkr =
        ticket.netChildPkr && ticket.netChildPkr > 0
          ? ticket.netChildPkr
          : (ticket.netAdultPkr ?? null)
      if (ticket.netAdultPkr && ticket.netAdultPkr > 0) {
        const netChildPkr = netChildUnitPkr ?? ticket.netAdultPkr
        const netInfantPkr =
          ticket.netInfantPkr && ticket.netInfantPkr > 0
            ? ticket.netInfantPkr
            : infantUnitPkr
        supplierNetCostPkr =
          adults * ticket.netAdultPkr +
          children * netChildPkr +
          infants * netInfantPkr
        commissionPkr = Math.max(0, estimatedTotalPkr - supplierNetCostPkr)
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
          infantRetailPkr: infantUnitPkr,
          infantNetPkr: ticket.netInfantPkr ?? null,
          totalRetailPkr: estimatedTotalPkr,
          totalNetPkr: supplierNetCostPkr > 0 ? supplierNetCostPkr : null,
        },
        todayPktIso,
        now,
      })

      const [insertedApp] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber,
          clientSubmissionId: data.clientSubmissionId || null,
          source: "group_ticket",
          presetMode: "group_ticket",
          status: hasUnpricedInfant ? "pending_quote" : "quoted",
          customerName: data.contact.customerName,
          customerPhone: normalizedPhone.e164,
          customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
          customerEmail: data.contact.customerEmail || null,
          customerCity: data.contact.customerCity,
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
          agreedTotalPkr: estimatedTotalPkr,
          depositRequiredPkr: hasUnpricedInfant
            ? 0
            : computeDefaultDepositRequiredPkr(estimatedTotalPkr),
          supplierNetCostPkr,
          commissionPkr,
          paymentStatus: "unpaid",
          customerPriceNotes,
          specialRequests: data.contact.specialRequests?.trim() || null,
          quoteSentAt: hasUnpricedInfant ? null : now,
        })
        .returning()

      if (!insertedApp) {
        throw new Error("Failed to persist group ticket reservation.")
      }

      await insertInitialTravellerSlotsTx(
        tx,
        insertedApp.id,
        data.passengers,
        now
      )

      return { insertedApp, ticket, estimatedTotalPkr, hasUnpricedInfant }
    })

    const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
    const waMessage = `Assalam-o-Alaikum Al Ramlah Travels! I have submitted a Group Ticket Booking.\nReference: *${txOut.insertedApp.referenceNumber}*\nRoute: ${txOut.ticket.sector} (${txOut.ticket.airlineNameSnapshot})\nFlight: ${txOut.ticket.outboundFlightNumber} on ${txOut.ticket.outboundDate}\nPassenger: ${data.contact.customerName}\nTravellers: ${adults} Adults, ${children} Children, ${infants} Infants\nEstimated Total: PKR ${txOut.estimatedTotalPkr.toLocaleString()}${
      txOut.hasUnpricedInfant ? " (Excl. On-Request Infant Fare)" : ""
    }${waSuffix}`
    const whatsappLink = toWaMeUrl(agencyWhatsapp, waMessage)

    return {
      success: true,
      referenceNumber: txOut.insertedApp.referenceNumber,
      applicationId: txOut.insertedApp.id,
      estimatedTotalPkr: txOut.estimatedTotalPkr,
      grandTotalPkr: txOut.estimatedTotalPkr,
      whatsappLink,
      whatsappUrl: whatsappLink,
    }
  } catch (err: unknown) {
    if (
      data.clientSubmissionId &&
      isUniqueViolationOnColumn(err, "client_submission_id")
    ) {
      const existing = await db.query.applications.findFirst({
        where: eq(
          schema.applications.clientSubmissionId,
          data.clientSubmissionId
        ),
      })
      if (existing) {
        const replayWaLink = toWaMeUrl(
          agencyWhatsapp,
          `Assalam-o-Alaikum Al Ramlah Travels! I have reserved a Group Flight Ticket.\nReference: *${existing.referenceNumber}*\nPilgrim: ${existing.customerName}`
        )
        return {
          success: true,
          idempotentReplay: true,
          referenceNumber: existing.referenceNumber,
          applicationId: existing.id,
          estimatedTotalPkr: existing.agreedTotalPkr ?? 0,
          grandTotalPkr: existing.agreedTotalPkr ?? 0,
          whatsappLink: replayWaLink,
          whatsappUrl: replayWaLink,
        }
      }
    }
    if (err instanceof GroupBookingRoomValidationError) {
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
          : "Unable to submit group ticket reservation.",
    }
  }
}

// ==========================================
// 3. SUBMIT HAJJ 2027 PRE-REGISTRATION INQUIRY (`T-055`, `T-084`, `OD-09e`)
// ==========================================

const HAJJ_2027_REGULATORY_DISCLAIMER =
  "Indicative 2027 Pre-Registration Estimate — Subject to Ministry of Religious Affairs (MoRA) & Saudi Nusuk official quota and tariff announcement."

export async function submitHajjInquiryApplication(
  rawInput: unknown
): Promise<HajjInquiryResult> {
  if (hasTriggeredHoneypot(rawInput)) {
    return {
      success: false,
      error: "Unable to process submission. Please refresh and try again.",
    }
  }

  const parsed = strictHajjInquirySchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Invalid Hajj inquiry details.",
      fieldErrors: collectZodFieldErrors(parsed.error),
    }
  }

  const data = parsed.data
  const [settings] = await db.select().from(schema.agencySettings).limit(1)
  const agencyWhatsapp = settings?.primaryWhatsapp ?? "923274029701"

  if (data.clientSubmissionId) {
    const existing = await db.query.applications.findFirst({
      where: eq(
        schema.applications.clientSubmissionId,
        data.clientSubmissionId
      ),
    })
    if (existing) {
      return {
        success: true,
        idempotentReplay: true,
        referenceNumber: existing.referenceNumber,
        applicationId: existing.id,
        whatsappUrl: toWaMeUrl(
          agencyWhatsapp,
          `Assalam-o-Alaikum Al Ramlah Travels! I have registered for Hajj 2027 Consultation.\nReference: *${existing.referenceNumber}*\nPilgrim: ${existing.customerName}`
        ),
      }
    }
  }

  const clientIp = await resolveClientIp(rawInput)
  const rl = await enforceRateLimit("submit-hajj", clientIp, {
    max: 10,
    windowSec: 600,
  })
  if (!rl.allowed) {
    return {
      success: false,
      error:
        "Too many inquiries from your network. Please wait a few minutes and try again.",
    }
  }

  const normalizedPhone = normalizePublicPhone(data.contact.customerPhone)
  if (!normalizedPhone) {
    return {
      success: false,
      error: "Please enter a valid phone number.",
      fieldErrors: {
        "contact.customerPhone": "Please enter a valid phone number.",
      },
    }
  }
  const normalizedWhatsapp = data.contact.customerWhatsapp
    ? normalizePublicPhone(data.contact.customerWhatsapp)
    : normalizedPhone

  const { adults, children, infants } = data.passengers
  const totalPassportCount = adults + children + infants
  const bedAndSeatCount = adults + children
  const customerCountry = data.contact.customerCountry?.trim() || "Pakistan"
  const customerCityDisplay =
    customerCountry.toLowerCase() === "pakistan"
      ? data.contact.customerCity
      : `${data.contact.customerCity}, ${customerCountry}`.slice(0, 100)

  let matchedDbPkg: typeof schema.hajjPackages.$inferSelect | undefined
  if (data.hajjPackageSlug) {
    const [row] = await db
      .select()
      .from(schema.hajjPackages)
      .where(
        and(
          eq(schema.hajjPackages.slug, data.hajjPackageSlug),
          eq(schema.hajjPackages.isActive, true)
        )
      )
      .limit(1)
    matchedDbPkg = row
  }

  const roomType = data.roomType ?? "quad"
  let resolvedIndicativePrice = data.indicativePricePkr ?? null
  if (matchedDbPkg) {
    if (roomType === "sharing") {
      resolvedIndicativePrice =
        matchedDbPkg.indicativeSharingPkr ?? matchedDbPkg.indicativeQuadPkr
    } else if (roomType === "quad") {
      resolvedIndicativePrice =
        matchedDbPkg.indicativeQuadPkr ?? matchedDbPkg.indicativeSharingPkr
    } else if (roomType === "triple") {
      resolvedIndicativePrice =
        matchedDbPkg.indicativeTriplePkr ?? matchedDbPkg.indicativeSharingPkr
    } else if (roomType === "double") {
      resolvedIndicativePrice =
        matchedDbPkg.indicativeDoublePkr ?? matchedDbPkg.indicativeSharingPkr
    }
  }

  const structuredHajjJson: Record<string, unknown> = {
    seasonYear: matchedDbPkg?.seasonYear ?? 2027,
    isIndicativeEstimate: true,
    regulatoryDisclaimer:
      matchedDbPkg?.regulatoryDisclaimer ?? HAJJ_2027_REGULATORY_DISCLAIMER,
    hajjPackageId: matchedDbPkg?.id ?? null,
    packageSlug: matchedDbPkg?.slug ?? (data.hajjPackageSlug || null),
    packageTitle: matchedDbPkg?.title ?? data.hajjConsultationType,
    maktabTier: matchedDbPkg?.maktabTier ?? (data.maktabTier || null),
    roomType,
    indicativeRatePerPersonPkr: resolvedIndicativePrice,
    durationLabel:
      data.durationLabel ||
      (matchedDbPkg ? `${matchedDbPkg.durationDays} Days` : null),
    includeQurbani: Boolean(data.includeQurbani),
    includeTrainTicket: Boolean(data.includeTrainTicket),
    bloodGroup: data.bloodGroup?.trim() || null,
    customerCountry,
    customerCity: data.contact.customerCity,
  }

  const conciseSpecialRequests = (
    data.notes ||
    data.contact.specialRequests ||
    ""
  )
    .trim()
    .slice(0, 1000)
  const resolvedAttribution = await resolvePersistedAttribution(
    data.attribution
  )

  try {
    const insertedApp = await withTransaction(async (tx) => {
      const referenceNumber = await allocateUniqueReferenceNumber(tx)
      const now = new Date()
      const unitRetailIndicative =
        typeof resolvedIndicativePrice === "number" &&
        Number.isFinite(resolvedIndicativePrice) &&
        resolvedIndicativePrice >= 0
          ? Math.round(resolvedIndicativePrice)
          : null
      const hajjSnapshot = buildCustomInquirySnapshot({
        capturedAtIso: now.toISOString(),
        bookingKind: "hajj_inquiry",
        flight: null,
        hotels: {
          stays: [],
          inclusions: {
            visa: true,
            transport: true,
            ziyarat: true,
            giftedInclusions: [],
            hotelMealPlan: "room_only",
          },
          roomOccupancyRule: null,
        },
        pricing: {
          selectedRoomType: roomType,
          pax: {
            adults,
            childrenWithBed: children,
            childrenWithoutBed: 0,
            infants,
          },
          unitRetailPkr: unitRetailIndicative,
          unitNetPkr: null,
          cwbRetailPkr: null,
          cwbNetPkr: null,
          infantRetailPkr: null,
          infantNetPkr: null,
          totalRetailPkr: 0,
          totalNetPkr: null,
        },
      })
      const [row] = await tx
        .insert(schema.applications)
        .values({
          referenceNumber,
          clientSubmissionId: data.clientSubmissionId || null,
          source: "hajj_inquiry",
          presetMode: "hajj_consultation",
          status: "pending_quote",
          customerName: data.contact.customerName,
          customerPhone: normalizedPhone.e164,
          customerWhatsapp: (normalizedWhatsapp ?? normalizedPhone).e164,
          customerEmail: data.contact.customerEmail || null,
          customerCity: customerCityDisplay,
          utmSource: resolvedAttribution.utmSource,
          utmMedium: resolvedAttribution.utmMedium,
          utmCampaign: resolvedAttribution.utmCampaign,
          utmContent: resolvedAttribution.utmContent,
          utmTerm: resolvedAttribution.utmTerm,
          landingPage: resolvedAttribution.landingPage,
          httpReferrer: resolvedAttribution.httpReferrer,
          adults,
          children,
          infants,
          totalPassportCount,
          bedAndSeatCount,
          includeVisa: true,
          includeFlights: true,
          includeHotels: true,
          includeTransport: true,
          includeZiyarat: true,
          selectedRoomType: roomType,
          hajjPackageId: matchedDbPkg?.id ?? null,
          hajjConsultationType: data.hajjConsultationType.slice(0, 160),
          hajjInquiryJson: structuredHajjJson,
          inquirySnapshotJson: hajjSnapshot,
          specialRequests: conciseSpecialRequests || null,
        })
        .returning()

      if (!row) {
        throw new Error("Failed to persist Hajj 2027 pre-registration dossier.")
      }
      return row
    })

    const waSuffix = formatWhatsAppAttributionSuffix(resolvedAttribution)
    const waMessage = `Assalam-o-Alaikum Al Ramlah Travels! I have submitted an Indicative Hajj 2027 Pre-Registration Inquiry.\nReference: *${insertedApp.referenceNumber}*\nSelection: ${data.hajjConsultationType}\nLocation: ${customerCityDisplay}\nPilgrim: ${data.contact.customerName}\nTravellers: ${adults} Adults, ${children} Children, ${infants} Infants${waSuffix}`

    return {
      success: true,
      referenceNumber: insertedApp.referenceNumber,
      applicationId: insertedApp.id,
      whatsappUrl: toWaMeUrl(agencyWhatsapp, waMessage),
    }
  } catch (err: unknown) {
    if (
      data.clientSubmissionId &&
      isUniqueViolationOnColumn(err, "client_submission_id")
    ) {
      const existing = await db.query.applications.findFirst({
        where: eq(
          schema.applications.clientSubmissionId,
          data.clientSubmissionId
        ),
      })
      if (existing) {
        return {
          success: true,
          idempotentReplay: true,
          referenceNumber: existing.referenceNumber,
          applicationId: existing.id,
          whatsappUrl: toWaMeUrl(
            agencyWhatsapp,
            `Assalam-o-Alaikum Al Ramlah Travels! I have registered for Hajj 2027 Consultation.\nReference: *${existing.referenceNumber}*\nPilgrim: ${existing.customerName}`
          ),
        }
      }
    }
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to submit Hajj 2027 pre-registration inquiry.",
    }
  }
}

// ==========================================
// 4. PUBLIC APPLICATION STATUS TRACKER (`T-016`, `OD-12`)
// ==========================================

export async function lookupApplicationStatus(
  rawInput: unknown
): Promise<StatusLookupResult> {
  const clientIp = await resolveClientIp(rawInput)
  const rl = await enforceRateLimit("status-tracker", clientIp, {
    max: 5,
    windowSec: 900,
  })

  if (!rl.allowed) {
    return {
      success: false,
      error:
        "Too many lookup attempts. Please wait 15 minutes before trying again.",
    }
  }

  const parsed = strictStatusLookupSchema.safeParse(rawInput)
  if (!parsed.success) {
    verifyPilgrimPhoneConstantTime("", null, null)
    return {
      success: false,
      error: GENERIC_STATUS_AUTH_ERROR,
    }
  }

  const cleanRef = parsed.data.referenceNumber.trim().toUpperCase()
  const rawPhone = parsed.data.customerPhone

  const refRl = await enforceRateLimit("status-tracker:ref", cleanRef, {
    max: 12,
    windowSec: 900,
  })
  if (!refRl.allowed) {
    return {
      success: false,
      error:
        "Too many lookup attempts. Please wait 15 minutes before trying again.",
    }
  }

  const [app, settingsRows] = await Promise.all([
    db.query.applications.findFirst({
      where: eq(schema.applications.referenceNumber, cleanRef),
      with: {
        hotelStays: {
          with: { hotel: true },
          orderBy: (stays, { asc }) => [asc(stays.stayOrder)],
        },
        transportSegments: {
          with: { sector: true, vehicle: true },
          orderBy: (segs, { asc }) => [asc(segs.segmentOrder)],
        },
        groupPackage: {
          with: {
            makkahHotel: true,
            madinahHotel: true,
            airline: true,
          },
        },
        groupDeparture: {
          with: {
            departureCity: true,
          },
        },
        groupTicket: true,
        supplier: true,
        departureCity: true,
        preferredAirline: true,
      },
    }),
    db.select().from(schema.agencySettings).limit(1),
  ])

  if (!app) {
    verifyPilgrimPhoneConstantTime(rawPhone, null, null)
    return {
      success: false,
      error: GENERIC_STATUS_AUTH_ERROR,
    }
  }

  const phoneVerified = verifyPilgrimPhoneConstantTime(
    rawPhone,
    app.customerPhone,
    app.customerWhatsapp
  )

  if (!phoneVerified) {
    return {
      success: false,
      error: GENERIC_STATUS_AUTH_ERROR,
    }
  }

  const paymentRows = await db
    .select({
      amountPkr: schema.applicationPayments.amountPkr,
      entryType: schema.applicationPayments.entryType,
      verifiedAt: schema.applicationPayments.verifiedAt,
      voidedAt: schema.applicationPayments.voidedAt,
    })
    .from(schema.applicationPayments)
    .where(eq(schema.applicationPayments.applicationId, app.id))

  const ledgerSummary = summarizeLedgerEntries(paymentRows)
  const verifiedPaidSumPkr = ledgerSummary.netVerifiedPaidPkr
  const effectivePaidPkr =
    paymentRows.length > 0
      ? verifiedPaidSumPkr
      : Math.max(0, Math.floor(Number(app.amountPaidPkr ?? 0)))

  const quoteAcceptedByCustomer = Boolean(
    app.status === "quoted" &&
    app.decisionAt &&
    (!app.quoteSentAt || app.decisionAt >= app.quoteSentAt)
  )

  const rawParsedSnapshot = parseInquirySnapshotJsonb(app.inquirySnapshotJson)
  const voucherGate = evaluateAdminVoucherGate({
    applicationStatus: app.status,
    agreedTotalPkr: app.agreedTotalPkr,
    depositRequiredPkr: app.depositRequiredPkr,
    amountPaidPkr: app.amountPaidPkr,
    paymentStatus: app.paymentStatus,
    verifiedPaymentsSumPkr: effectivePaidPkr,
    seatFulfillmentMode:
      app.supplier?.seatFulfillmentMode ??
      rawParsedSnapshot?.vendor?.fulfillmentPolicy?.seatFulfillmentMode ??
      null,
    bankSettlementReady:
      app.supplier?.bankSettlementReady ??
      rawParsedSnapshot?.vendor?.fulfillmentPolicy?.bankSettlementReady ??
      null,
    supplierPnr: app.supplierPnr,
    voucherEarlyUnlocked:
      rawParsedSnapshot?.voucherOverride?.earlyUnlocked === true,
  })
  const unlocked = voucherGate.allowed && Boolean(app.voucherToken)

  const voucherGateState:
    | "unlocked"
    | "awaiting_deposit"
    | "awaiting_supplier_issuance"
    | "locked"
    | "unapproved" = unlocked
    ? "unlocked"
    : !voucherGate.allowed &&
        voucherGate.reason === "awaiting_supplier_issuance"
      ? "awaiting_supplier_issuance"
      : app.status === "approved"
        ? "awaiting_deposit"
        : quoteAcceptedByCustomer
          ? "unapproved"
          : "locked"
  const issuanceHoldMessage =
    voucherGateState === "awaiting_supplier_issuance"
      ? PREPAID_ISSUANCE_HOLD_MESSAGE
      : null

  const portalGateDecision = evaluateDocumentPortalUnlockGate({
    status: app.status,
    source: app.source,
    latestQuotePaymentStatus: app.paymentStatus,
    verifiedPaidSumPkr: effectivePaidPkr,
  })

  let documentPortal: PublicStatusDocumentPortalSummary
  if (portalGateDecision.unlocked) {
    let portalPath: string | null = null
    if (app.documentPortalTokenEncrypted) {
      try {
        portalPath = decryptDocumentPortalPath(app.documentPortalTokenEncrypted)
      } catch {
        portalPath = null
      }
    }
    if (!portalPath) {
      const minted = await withTransaction((tx) =>
        ensureApplicationDocumentPortalUnlockedTx(tx, app.id)
      )
      if (minted.unlocked) {
        portalPath = minted.portalPath
      }
    }

    if (portalPath) {
      const [docAgg] = await db
        .select({
          totalCount: sql<number>`count(*)::int`,
          uploadedCount: sql<number>`count(*) filter (where ${schema.applicationDocuments.status} = 'uploaded')::int`,
          approvedCount: sql<number>`count(*) filter (where ${schema.applicationDocuments.status} = 'approved')::int`,
          reuploadRequestedCount: sql<number>`count(*) filter (where ${schema.applicationDocuments.status} = 'reupload_requested')::int`,
        })
        .from(schema.applicationDocuments)
        .where(eq(schema.applicationDocuments.applicationId, app.id))

      const totalRequiredCount =
        (docAgg?.totalCount ?? 0) > 0
          ? docAgg!.totalCount
          : Math.max(0, app.totalPassportCount * 3)

      documentPortal = {
        unlocked: true,
        portalPath,
        uploadedCount: docAgg?.uploadedCount ?? 0,
        approvedCount: docAgg?.approvedCount ?? 0,
        reuploadRequestedCount: docAgg?.reuploadRequestedCount ?? 0,
        totalRequiredCount,
      }
    } else {
      documentPortal = {
        unlocked: false,
        reason: "awaiting_deposit",
        portalPath: null,
      }
    }
  } else {
    documentPortal = {
      unlocked: false,
      reason: portalGateDecision.reason,
      portalPath: null,
    }
  }

  const publicSnapshot = sanitizeInquirySnapshotForRole(
    rawParsedSnapshot,
    "public"
  )

  const groupHotelSummary =
    app.groupPackage ||
    app.groupDeparture ||
    app.groupTicket ||
    ((app.source === "group_booking" || app.source === "group_ticket") &&
      publicSnapshot !== null)
      ? await resolveGroupBookingItineraryWithSync({
          inquirySnapshotJson: publicSnapshot,
          groupPackage: app.groupPackage,
          selectedHotelOptionCode: app.selectedHotelOptionCode,
          selectedRoomType: app.selectedRoomType,
          groupDeparture: app.groupDeparture,
          groupTicket: app.groupTicket,
          customerPriceNotes: app.customerPriceNotes,
          departureCity: app.departureCity,
          preferredAirline: app.preferredAirline,
        })
      : null

  const agreedTotalPkr = Math.max(
    0,
    Math.floor(Number(app.agreedTotalPkr ?? 0))
  )
  let sanitizedQuote: PublicStatusQuoteSummary | null = null
  if (agreedTotalPkr > 0) {
    const isTicketOnly =
      app.source === "group_ticket" || app.presetMode === "group_ticket"
    const isVisaOnlyApp = app.presetMode === "visa_only"
    const visaComponent = isTicketOnly
      ? 0
      : isVisaOnlyApp
        ? agreedTotalPkr
        : app.includeVisa
          ? Math.min(
              agreedTotalPkr,
              Math.max(0, app.calculatedVisaTotalPkr ?? 0)
            )
          : 0
    const remainder = Math.max(0, agreedTotalPkr - visaComponent)

    let flightsTotalPkr = 0
    let makkahHotelTotalPkr = 0
    let madinahHotelTotalPkr = 0
    let transportTotalPkr = 0
    let ziyaratTotalPkr = 0
    let consolidatedPackageTotalPkr = 0

    if (isTicketOnly || app.presetMode === "flights_only") {
      flightsTotalPkr = remainder
    } else if (app.presetMode === "transport_only") {
      transportTotalPkr = remainder
    } else if (isVisaOnlyApp) {
      // Total already represented cleanly in visaComponent
    } else if (
      app.source === "group_booking" ||
      app.presetMode === "group_package"
    ) {
      consolidatedPackageTotalPkr = remainder
    } else if (
      app.citySequence === "madinah_only" &&
      app.includeHotels &&
      !app.includeFlights &&
      !app.includeTransport
    ) {
      madinahHotelTotalPkr = remainder
    } else if (
      app.citySequence === "makkah_only" &&
      app.includeHotels &&
      !app.includeFlights &&
      !app.includeTransport
    ) {
      makkahHotelTotalPkr = remainder
    } else if (
      app.includeZiyarat &&
      !app.includeHotels &&
      !app.includeFlights &&
      !app.includeTransport
    ) {
      ziyaratTotalPkr = remainder
    } else {
      consolidatedPackageTotalPkr = remainder
    }

    sanitizedQuote = {
      version: 1,
      presetMode: app.presetMode,
      visaTotalPkr: visaComponent,
      flightsTotalPkr,
      makkahHotelTotalPkr,
      madinahHotelTotalPkr,
      transportTotalPkr,
      ziyaratTotalPkr,
      consolidatedPackageTotalPkr,
      discountPkr: 0,
      grandTotalPkr: agreedTotalPkr,
      depositRequiredPkr: app.depositRequiredPkr,
      amountPaidPkr: effectivePaidPkr,
      paymentStatus: app.paymentStatus,
      validUntil: null,
      quoteNotesCustomer: app.customerPriceNotes,
      quotationPdfUrl: null,
      quotedAt: app.quoteSentAt,
    }
  }

  // T-016: Strictly strip internalAdminNotes, supplierNetCostPkr, commissionPkr, supplierId, assignedStaffUserId, raw phones/emails, and locked voucherToken
  const sanitizedDto: PublicStatusApplicationDto = {
    referenceNumber: app.referenceNumber,
    source: app.source,
    presetMode: app.presetMode,
    status: app.status,
    customerName: app.customerName,
    customerCity: app.customerCity,
    adults: app.adults,
    children: app.children,
    childrenWithoutBed: app.childrenWithoutBed ?? 0,
    infants: app.infants,
    totalPassportCount: app.totalPassportCount,
    bedAndSeatCount: app.bedAndSeatCount,
    includeVisa: app.includeVisa,
    includeFlights: app.includeFlights,
    includeHotels: app.includeHotels,
    includeTransport: app.includeTransport,
    includeZiyarat: app.includeZiyarat,
    ksaArrivalDate: app.ksaArrivalDate,
    ksaDepartureDate: app.ksaDepartureDate,
    totalKsaDays: app.totalKsaDays,
    citySequence: app.citySequence,
    entryAirport: coerceAirportCode(app.entryAirport),
    exitAirport: coerceAirportCode(app.exitAirport),
    calculatedVisaTier: app.calculatedVisaTier,
    calculatedVisaTotalPkr: app.calculatedVisaTotalPkr,
    specialRequests: app.specialRequests,
    revisionNotesCustomer: app.revisionNotesCustomer,
    selectedRoomType: app.selectedRoomType,
    selectedHotelOptionCode: app.selectedHotelOptionCode ?? null,
    agreedTotalPkr,
    depositRequiredPkr: app.depositRequiredPkr,
    amountPaidPkr: effectivePaidPkr,
    paymentStatus: app.paymentStatus,
    customerPriceNotes: app.customerPriceNotes,
    hajjConsultationType: app.hajjConsultationType,
    hajjInquiryJson: app.hajjInquiryJson ?? null,
    createdAt: app.createdAt,
    quoteSentAt: app.quoteSentAt,
    hotelStays: app.hotelStays.map((s) => ({
      stayOrder: s.stayOrder,
      city: s.city,
      nights: s.nights,
      checkInDate: s.checkInDate,
      checkOutDate: s.checkOutDate,
      roomCategory: s.roomCategory,
      sharedRoomType: s.sharedRoomType,
      privateRoomAllocation: s.privateRoomAllocation,
      mealPlan: s.mealPlan,
      hotel: s.hotel
        ? {
            name: s.hotel.name,
            city: s.hotel.city,
            starRating: s.hotel.starRating,
            distanceLabel: s.hotel.distanceLabel,
          }
        : null,
    })),
    transportSegments: app.transportSegments.map((seg) => ({
      segmentOrder: seg.segmentOrder,
      serviceType: seg.serviceType,
      vehicleQuantity: seg.vehicleQuantity,
      pickupTime: seg.pickupTime,
      scheduledDate: seg.scheduledDate,
      sector: seg.sector
        ? { label: seg.sector.label, code: seg.sector.code }
        : null,
      vehicle: seg.vehicle
        ? { name: seg.vehicle.name, category: seg.vehicle.category }
        : null,
    })),
    groupPackage: app.groupPackage
      ? {
          title: app.groupPackage.title,
          tier: app.groupPackage.tier,
          packageMode: app.groupPackage.packageMode,
          durationDays: app.groupPackage.durationDays,
          makkahNights: app.groupPackage.makkahNights,
          madinahNights: app.groupPackage.madinahNights,
          giftedInclusions:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.hotels?.inclusions
              ? publicSnapshot.hotels.inclusions.giftedInclusions
              : (app.groupPackage.giftedInclusions ?? []),
        }
      : null,
    groupDeparture: app.groupDeparture
      ? {
          batchCode:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.batchCode
              ? publicSnapshot.flight.batchCode
              : maskPublicVendorCode(app.groupDeparture.batchCode),
          departureDate:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.outboundDate
              ? publicSnapshot.flight.outboundDate
              : app.groupDeparture.departureDate,
          returnDate:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.returnDate
              ? publicSnapshot.flight.returnDate
              : app.groupDeparture.returnDate,
          arrivalAirportCode:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.arrivalAirportCode
              ? publicSnapshot.flight.arrivalAirportCode
              : app.groupDeparture.arrivalAirportCode,
          outboundFlightNumber:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.outboundFlightNumber !== undefined
              ? publicSnapshot.flight.outboundFlightNumber
              : app.groupDeparture.outboundFlightNumber,
          returnFlightNumber:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.returnFlightNumber !== undefined
              ? publicSnapshot.flight.returnFlightNumber
              : app.groupDeparture.returnFlightNumber,
          flightScheduleSummary:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight &&
            (publicSnapshot.flight.outboundDate ||
              publicSnapshot.flight.outboundFlightNumber ||
              publicSnapshot.flight.returnDate ||
              publicSnapshot.flight.returnFlightNumber)
              ? null
              : app.groupDeparture.flightScheduleSummary,
          baggageAllowance:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.baggageAllowance !== undefined
              ? publicSnapshot.flight.baggageAllowance
              : app.groupDeparture.baggageAllowance,
          isDirect:
            publicSnapshot?.bookingKind === "group_package" &&
            typeof publicSnapshot.flight?.isDirect === "boolean"
              ? publicSnapshot.flight.isDirect
              : app.groupDeparture.isDirect,
          stopsCount:
            publicSnapshot?.bookingKind === "group_package" &&
            typeof publicSnapshot.flight?.stopsCount === "number"
              ? publicSnapshot.flight.stopsCount
              : app.groupDeparture.stopsCount,
          viaAirportCode:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.viaAirportCode !== undefined
              ? publicSnapshot.flight.viaAirportCode
              : app.groupDeparture.viaAirportCode,
          segments:
            publicSnapshot?.bookingKind === "group_package" &&
            publicSnapshot.flight?.segments !== undefined
              ? publicSnapshot.flight.segments
              : parseFlightSegmentsJsonb(app.groupDeparture.segmentsJson),
        }
      : null,
    groupTicket: app.groupTicket
      ? {
          ticketCode:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.batchCode
              ? publicSnapshot.flight.batchCode
              : maskPublicVendorCode(app.groupTicket.ticketCode),
          sector:
            (publicSnapshot?.bookingKind === "group_ticket" &&
            groupHotelSummary?.flight?.sector
              ? groupHotelSummary.flight.sector
              : buildHonestFlightSector({
                  originCode: app.groupTicket.originCode,
                  destinationCode: app.groupTicket.destinationCode,
                  isRoundTrip: app.groupTicket.isRoundTrip,
                  isDirect: app.groupTicket.isDirect,
                  stopsCount: app.groupTicket.stopsCount,
                  viaAirportCode: app.groupTicket.viaAirportCode,
                  segments: parseFlightSegmentsJsonb(
                    app.groupTicket.segmentsJson
                  ),
                  fallbackSector: app.groupTicket.sector,
                })) ?? app.groupTicket.sector,
          originCode:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.gatewayCode
              ? publicSnapshot.flight.gatewayCode
              : app.groupTicket.originCode,
          destinationCode:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.arrivalAirportCode
              ? publicSnapshot.flight.arrivalAirportCode
              : app.groupTicket.destinationCode,
          airlineName:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.airlineName
              ? publicSnapshot.flight.airlineName
              : app.groupTicket.airlineNameSnapshot,
          outboundFlightNumber:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.outboundFlightNumber
              ? publicSnapshot.flight.outboundFlightNumber
              : app.groupTicket.outboundFlightNumber,
          outboundDate:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.outboundDate
              ? publicSnapshot.flight.outboundDate
              : app.groupTicket.outboundDate,
          outboundTime:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.outboundTime !== undefined
              ? publicSnapshot.flight.outboundTime
              : app.groupTicket.outboundTime,
          returnFlightNumber:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.returnFlightNumber !== undefined
              ? publicSnapshot.flight.returnFlightNumber
              : app.groupTicket.returnFlightNumber,
          returnDate:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.returnDate !== undefined
              ? publicSnapshot.flight.returnDate
              : app.groupTicket.returnDate,
          returnTime:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.returnTime !== undefined
              ? publicSnapshot.flight.returnTime
              : app.groupTicket.returnTime,
          baggageAllowance:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.baggageAllowance !== undefined
              ? publicSnapshot.flight.baggageAllowance
              : app.groupTicket.baggageAllowance,
          mealIncluded:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.mealIncluded !== undefined
              ? publicSnapshot.flight.mealIncluded
              : app.groupTicket.mealIncluded,
          isDirect:
            publicSnapshot?.bookingKind === "group_ticket" &&
            typeof publicSnapshot.flight?.isDirect === "boolean"
              ? publicSnapshot.flight.isDirect
              : app.groupTicket.isDirect,
          stopsCount:
            publicSnapshot?.bookingKind === "group_ticket" &&
            typeof publicSnapshot.flight?.stopsCount === "number"
              ? publicSnapshot.flight.stopsCount
              : app.groupTicket.stopsCount,
          viaAirportCode:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.viaAirportCode !== undefined
              ? publicSnapshot.flight.viaAirportCode
              : app.groupTicket.viaAirportCode,
          segments:
            publicSnapshot?.bookingKind === "group_ticket" &&
            publicSnapshot.flight?.segments !== undefined
              ? publicSnapshot.flight.segments
              : parseFlightSegmentsJsonb(app.groupTicket.segmentsJson),
          allowsChildren:
            publicSnapshot?.bookingKind === "group_ticket" &&
            typeof publicSnapshot.flight?.allowsChildren === "boolean"
              ? publicSnapshot.flight.allowsChildren
              : app.groupTicket.allowsChildren,
          allowsInfants:
            publicSnapshot?.bookingKind === "group_ticket" &&
            typeof publicSnapshot.flight?.allowsInfants === "boolean"
              ? publicSnapshot.flight.allowsInfants
              : app.groupTicket.allowsInfants,
        }
      : null,
    departureCity: app.departureCity
      ? {
          cityName: app.departureCity.cityName,
          airportCode: app.departureCity.airportCode,
        }
      : null,
    preferredAirline: app.preferredAirline
      ? {
          name: app.preferredAirline.name,
          iataCode: app.preferredAirline.iataCode,
        }
      : null,
    latestQuote: sanitizedQuote,
    quoteAcceptedByCustomer,
    inquirySnapshot: publicSnapshot,
    groupHotelSummary,
    voucherUrl:
      unlocked && app.voucherToken
        ? `/voucher/${encodeURIComponent(app.voucherToken)}`
        : null,
    voucherGateState,
    issuanceHoldMessage,
    documentPortal,
  }

  return {
    success: true,
    application: sanitizedDto,
    quote: sanitizedQuote,
    agencyWhatsapp: settingsRows[0]?.primaryWhatsapp ?? "03274029701",
  }
}

// ==========================================
// 5. PILGRIM QUOTE ACCEPTANCE / REVISION (`T-017`, `OD-04`, `CONST-DOM-07`)
// ==========================================

async function dispatchPortalUnlockedEmailNonFatal(
  portalUnlock: EnsureDocumentPortalTokenResult | null | undefined
): Promise<void> {
  if (
    !portalUnlock?.unlocked ||
    !portalUnlock.newlyMinted ||
    !portalUnlock.portalPath ||
    !portalUnlock.customerEmail
  ) {
    return
  }

  try {
    const [settingsRow] = await db.select().from(schema.agencySettings).limit(1)
    const companyInfo = getCompanyInfo(settingsRow ?? null)
    const portalUrl = `${getCanonicalSiteUrl().origin}${portalUnlock.portalPath}`
    await sendPilgrimDocumentPortalEmail({
      to: portalUnlock.customerEmail,
      customerName: portalUnlock.customerName,
      referenceNumber: portalUnlock.referenceNumber,
      portalUrl,
      event: "portal_unlocked",
      companyInfo,
    })
  } catch (mailErr: unknown) {
    logger.warn("Non-fatal document portal unlock email warning", {
      referenceNumber: portalUnlock.referenceNumber,
      error: mailErr,
    })
  }
}

export async function respondToApplicationQuoteAction(
  rawInput: unknown
): Promise<RespondToQuoteResult> {
  const clientIp = await resolveClientIp(rawInput)
  const rl = await enforceRateLimit("quote-response", clientIp, {
    max: 10,
    windowSec: 900,
  })
  if (!rl.allowed) {
    return {
      success: false,
      error:
        "Too many attempts. Please wait a few minutes before trying again.",
    }
  }

  const parsed = strictRespondToQuoteSchema.safeParse(rawInput)
  if (!parsed.success) {
    verifyPilgrimPhoneConstantTime("", null, null)
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? GENERIC_STATUS_AUTH_ERROR,
    }
  }

  const { decision, revisionNotes, expectedAgreedTotalPkr } = parsed.data
  if (
    decision === "request_revision" &&
    (!revisionNotes || revisionNotes.trim().length < 5)
  ) {
    return {
      success: false,
      error:
        "Please share brief notes (at least 5 characters) explaining what you would like adjusted in your booking.",
    }
  }

  const cleanRef = parsed.data.referenceNumber.trim().toUpperCase()
  const app = await db.query.applications.findFirst({
    where: eq(schema.applications.referenceNumber, cleanRef),
    with: {
      supplier: true,
    },
  })

  if (!app) {
    verifyPilgrimPhoneConstantTime(parsed.data.customerPhone, null, null)
    return {
      success: false,
      error: GENERIC_STATUS_AUTH_ERROR,
    }
  }

  const verified = verifyPilgrimPhoneConstantTime(
    parsed.data.customerPhone,
    app.customerPhone,
    app.customerWhatsapp
  )
  if (!verified) {
    return {
      success: false,
      error: GENERIC_STATUS_AUTH_ERROR,
    }
  }

  const agreedTotalPkr = Math.max(
    0,
    Math.floor(Number(app.agreedTotalPkr ?? 0))
  )
  if (decision === "accept" && agreedTotalPkr <= 0) {
    return {
      success: false,
      error: "No confirmed PKR total has been saved for this booking yet.",
    }
  }

  if (
    decision === "accept" &&
    app.status === "approved" &&
    (expectedAgreedTotalPkr === undefined ||
      agreedTotalPkr === expectedAgreedTotalPkr)
  ) {
    if (!app.documentPortalTokenHash || !app.documentPortalTokenEncrypted) {
      const portalUnlock = await withTransaction((tx) =>
        ensureApplicationDocumentPortalUnlockedTx(tx, app.id)
      )
      await dispatchPortalUnlockedEmailNonFatal(portalUnlock)
    }
    const token = app.voucherToken
    const replaySnapshot = parseInquirySnapshotJsonb(app.inquirySnapshotJson)
    const replayGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: app.agreedTotalPkr,
      depositRequiredPkr: app.depositRequiredPkr,
      amountPaidPkr: app.amountPaidPkr,
      paymentStatus: app.paymentStatus,
      seatFulfillmentMode:
        app.supplier?.seatFulfillmentMode ??
        replaySnapshot?.vendor?.fulfillmentPolicy?.seatFulfillmentMode ??
        null,
      bankSettlementReady:
        app.supplier?.bankSettlementReady ??
        replaySnapshot?.vendor?.fulfillmentPolicy?.bankSettlementReady ??
        null,
      supplierPnr: app.supplierPnr,
      voucherEarlyUnlocked:
        replaySnapshot?.voucherOverride?.earlyUnlocked === true,
    })
    const replayGateState:
      | "unlocked"
      | "awaiting_deposit"
      | "awaiting_supplier_issuance" =
      replayGate.allowed && Boolean(token)
        ? "unlocked"
        : !replayGate.allowed &&
            replayGate.reason === "awaiting_supplier_issuance"
          ? "awaiting_supplier_issuance"
          : "awaiting_deposit"
    return {
      success: true,
      status: "approved",
      quoteAcceptedByCustomer: true,
      voucherUrl:
        replayGate.allowed && token
          ? `/voucher/${encodeURIComponent(token)}`
          : null,
      voucherGateState: replayGateState,
    }
  }

  const allowedSourceStatuses = ["quoted", String(REVISION_REQUESTED_STATUS)]
  if (
    app.status !== "approved" &&
    !allowedSourceStatuses.includes(String(app.status))
  ) {
    return {
      success: false,
      error: `Booking response cannot be recorded while dossier status is '${app.status}'.`,
    }
  }

  try {
    const outcome = await withTransaction(async (tx) => {
      if (decision === "accept") {
        const lockedRes = await tx.execute(
          sql`SELECT id, status::text AS status, adults, children, bed_and_seat_count, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, group_package_id, group_departure_id, group_ticket_id, voucher_token, supplier_pnr, inquiry_snapshot_json FROM applications WHERE id = ${app.id} FOR UPDATE`
        )
        const lockedRow = (
          lockedRes as unknown as {
            rows?: Array<{
              id: string
              status: string
              adults: number
              children: number
              bed_and_seat_count: number
              agreed_total_pkr: number
              deposit_required_pkr: number | null
              amount_paid_pkr: number | null
              payment_status: string
              group_package_id: string | null
              group_departure_id: string | null
              group_ticket_id: string | null
              voucher_token: string | null
              supplier_pnr: string | null
              inquiry_snapshot_json: unknown
            }>
          }
        ).rows?.[0]

        if (!lockedRow) {
          throw new CustomApplicationValidationError(
            "Application dossier not found."
          )
        }

        const lockedAgreedTotal = Math.max(
          0,
          Math.floor(Number(lockedRow.agreed_total_pkr ?? 0))
        )

        if (
          expectedAgreedTotalPkr !== undefined &&
          lockedAgreedTotal !== expectedAgreedTotalPkr
        ) {
          throw new CustomApplicationValidationError(
            "This quotation amount has been updated by our desk. Please refresh your inquiry status before confirming."
          )
        }

        if (lockedRow.status === "approved") {
          const portalUnlock = await ensureApplicationDocumentPortalUnlockedTx(
            tx,
            app.id
          )
          const lockedSnapshot = parseInquirySnapshotJsonb(
            lockedRow.inquiry_snapshot_json
          )
          const lockedGate = evaluateAdminVoucherGate({
            applicationStatus: "approved",
            agreedTotalPkr: lockedRow.agreed_total_pkr,
            depositRequiredPkr: lockedRow.deposit_required_pkr,
            amountPaidPkr: lockedRow.amount_paid_pkr,
            paymentStatus: lockedRow.payment_status,
            seatFulfillmentMode:
              app.supplier?.seatFulfillmentMode ??
              lockedSnapshot?.vendor?.fulfillmentPolicy?.seatFulfillmentMode ??
              null,
            bankSettlementReady:
              app.supplier?.bankSettlementReady ??
              lockedSnapshot?.vendor?.fulfillmentPolicy?.bankSettlementReady ??
              null,
            supplierPnr: lockedRow.supplier_pnr,
            voucherEarlyUnlocked:
              lockedSnapshot?.voucherOverride?.earlyUnlocked === true,
          })
          const lockedGateState:
            | "unlocked"
            | "awaiting_deposit"
            | "awaiting_supplier_issuance" =
            lockedGate.allowed && Boolean(lockedRow.voucher_token)
              ? "unlocked"
              : !lockedGate.allowed &&
                  lockedGate.reason === "awaiting_supplier_issuance"
                ? "awaiting_supplier_issuance"
                : "awaiting_deposit"
          return {
            status: "approved" as const,
            quoteAcceptedByCustomer: true,
            voucherUrl:
              lockedGate.allowed && lockedRow.voucher_token
                ? `/voucher/${encodeURIComponent(lockedRow.voucher_token)}`
                : null,
            voucherGateState: lockedGateState,
            portalUnlock,
          }
        }

        if (!allowedSourceStatuses.includes(lockedRow.status)) {
          throw new CustomApplicationValidationError(
            `Booking response cannot be recorded while dossier status is '${lockedRow.status}'.`
          )
        }

        if (lockedAgreedTotal <= 0) {
          throw new CustomApplicationValidationError(
            "No confirmed PKR total has been saved for this booking yet."
          )
        }

        const now = new Date()
        const todayPktIso = getTodayPktIso(now)
        const seatsCount = Math.max(
          0,
          Math.floor(
            Number(
              lockedRow.bed_and_seat_count ??
                lockedRow.adults + lockedRow.children
            )
          )
        )

        // Check active status, future departure date (`FLOW-16`), and remaining capacity without deducting booked_seats (`OD-12` / `A1`):
        // seat deductions & portal/voucher unlocks remain gated on admin approval after verified deposit.
        if (lockedRow.group_departure_id) {
          if (lockedRow.group_package_id) {
            const [pkgCheck] = await tx
              .select({ isActive: schema.groupPackages.isActive })
              .from(schema.groupPackages)
              .where(eq(schema.groupPackages.id, lockedRow.group_package_id))
              .limit(1)
            if (!pkgCheck || !pkgCheck.isActive) {
              throw new CustomApplicationValidationError(
                "This group package is no longer active. Please contact our concierge for updated availability."
              )
            }
          }

          const depLockRes = await tx.execute(
            sql`SELECT id, departure_date::text AS departure_date, total_seats, booked_seats, status::text AS status FROM group_departures WHERE id = ${lockedRow.group_departure_id} FOR UPDATE`
          )
          const depRow = (
            depLockRes as unknown as {
              rows?: Array<{
                id: string
                departure_date: string
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
              }>
            }
          ).rows?.[0]

          if (
            !depRow ||
            depRow.status === "closed" ||
            depRow.status === "sold_out"
          ) {
            throw new CustomApplicationValidationError(
              "Selected departure batch is sold out or closed. Please contact our concierge for the next available batch."
            )
          }
          if (depRow.departure_date && depRow.departure_date < todayPktIso) {
            throw new QuoteActionCodedError(
              "DEPARTURE_EXPIRED",
              "This departure batch date has already passed. Please contact our concierge for the next available departure."
            )
          }
          if (depRow.total_seats - depRow.booked_seats < seatsCount) {
            const remaining = Math.max(
              0,
              depRow.total_seats - depRow.booked_seats
            )
            throw new CustomApplicationValidationError(
              `Insufficient remaining seats in departure batch (${remaining} available, ${seatsCount} required). Please contact our concierge.`
            )
          }
        }

        if (lockedRow.group_ticket_id) {
          const ticketLockRes = await tx.execute(
            sql`SELECT id, outbound_date::text AS outbound_date, is_active, total_seats, booked_seats, status::text AS status FROM group_tickets WHERE id = ${lockedRow.group_ticket_id} FOR UPDATE`
          )
          const ticketRow = (
            ticketLockRes as unknown as {
              rows?: Array<{
                id: string
                outbound_date: string
                is_active: boolean
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
              }>
            }
          ).rows?.[0]

          if (
            !ticketRow ||
            !ticketRow.is_active ||
            ticketRow.status === "closed" ||
            ticketRow.status === "sold_out"
          ) {
            throw new CustomApplicationValidationError(
              "Selected group ticket flight batch is no longer active or has sold out. Please contact our concierge."
            )
          }
          if (
            ticketRow.outbound_date &&
            ticketRow.outbound_date < todayPktIso
          ) {
            throw new QuoteActionCodedError(
              "TICKET_EXPIRED",
              "This group ticket flight date has already passed. Please contact our concierge for upcoming flights."
            )
          }
          if (ticketRow.total_seats - ticketRow.booked_seats < seatsCount) {
            const remaining = Math.max(
              0,
              ticketRow.total_seats - ticketRow.booked_seats
            )
            throw new CustomApplicationValidationError(
              `Insufficient remaining seats on group ticket flight (${remaining} available, ${seatsCount} required). Please contact our concierge.`
            )
          }
        }

        await tx
          .update(schema.applications)
          .set({
            status: "quoted",
            decisionAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.applications.id, app.id),
              inArray(schema.applications.status, [
                "quoted",
                REVISION_REQUESTED_STATUS,
              ])
            )
          )

        await recordAuditLog(
          {
            actorId: null,
            actorRole: "pilgrim",
            action: "pilgrim.quote.accepted",
            entityType: "application",
            entityId: app.id,
            before: { status: lockedRow.status },
            after: {
              agreedTotalPkr: lockedAgreedTotal,
              status: "quoted",
              seatsLocked: false,
            },
            ipAddress: clientIp,
          },
          tx
        )

        return {
          status: "quoted" as const,
          quoteAcceptedByCustomer: true,
          voucherUrl: null,
          voucherGateState: "unapproved" as const,
          portalUnlock: null as EnsureDocumentPortalTokenResult | null,
        }
      } else {
        const cleanedNotes = (revisionNotes ?? "").trim().slice(0, 1000)
        const now = new Date()

        await tx
          .update(schema.applications)
          .set({
            status: REVISION_REQUESTED_STATUS,
            revisionNotesCustomer: cleanedNotes,
            decisionAt: now,
            updatedAt: now,
          })
          .where(eq(schema.applications.id, app.id))

        await recordAuditLog(
          {
            actorId: null,
            actorRole: "pilgrim",
            action: "pilgrim.quote.revision_requested",
            entityType: "application",
            entityId: app.id,
            before: { status: app.status },
            after: {
              status: String(REVISION_REQUESTED_STATUS),
              revisionNotesCustomer: cleanedNotes,
            },
            ipAddress: clientIp,
          },
          tx
        )

        return {
          status: String(REVISION_REQUESTED_STATUS),
          quoteAcceptedByCustomer: false,
          voucherUrl: null,
          voucherGateState: "locked" as const,
          portalUnlock: null as EnsureDocumentPortalTokenResult | null,
        }
      }
    })

    await dispatchPortalUnlockedEmailNonFatal(outcome.portalUnlock)

    return {
      success: true,
      status: outcome.status,
      quoteAcceptedByCustomer: outcome.quoteAcceptedByCustomer,
      voucherUrl: outcome.voucherUrl,
      voucherGateState: outcome.voucherGateState,
    }
  } catch (err: unknown) {
    logger.error("respondToApplicationQuoteAction unexpected error", {
      referenceNumber: cleanRef,
      decision,
      error: err,
    })
    if (err instanceof QuoteActionCodedError) {
      return {
        success: false,
        code: err.code,
        error: err.message,
      }
    }
    return {
      success: false,
      error:
        err instanceof CustomApplicationValidationError
          ? err.message
          : "Unable to record booking response. Please refresh and try again.",
    }
  }
}

// ==========================================
// 6. RATE-LIMITED & HONEYPOT-PROTECTED PUBLIC CONTACT SUBMISSION (`T-055`)
// ==========================================

export interface PublicContactInquiryResult {
  success: boolean
  id?: string
  code?: "VALIDATION_ERROR" | "RATE_LIMITED"
  error?: string
  fieldErrors?: Record<string, string>
}

const strictPublicContactMessageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120, "Full name is too long"),
  phone: strictPhoneString,
  whatsapp: z
    .string()
    .trim()
    .max(32, "WhatsApp number is too long")
    .optional()
    .or(z.literal(""))
    .refine((val) => !val || normalizePublicPhone(val) !== null, {
      message: "Enter a valid WhatsApp phone number",
    }),
  email: z
    .string()
    .trim()
    .max(160, "Email address is too long")
    .email("Enter a valid email address")
    .optional()
    .or(z.literal("")),
  subject: z
    .string()
    .trim()
    .min(3, "Subject is required")
    .max(160, "Subject is too long"),
  message: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters so our concierge can assist")
    .max(2000, "Message must be 2,000 characters or fewer"),
  attribution: strictAttributionSchema.optional(),
})

export async function submitPublicContactInquiryAction(
  rawInput: unknown
): Promise<PublicContactInquiryResult> {
  if (hasTriggeredHoneypot(rawInput)) {
    return {
      success: false,
      code: "VALIDATION_ERROR",
      error: "Unable to process message. Please refresh and try again.",
    }
  }

  const clientIp = await resolveClientIp(rawInput)
  const rl = await enforceRateLimit("submit-contact", clientIp, {
    max: 5,
    windowSec: 900,
  })
  if (!rl.allowed) {
    return {
      success: false,
      code: "RATE_LIMITED",
      error:
        "Too many messages sent recently from your network. Please wait a few minutes or contact us via WhatsApp.",
    }
  }

  const parsed = strictPublicContactMessageSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ?? "Please check your message details.",
      fieldErrors: collectZodFieldErrors(parsed.error),
    }
  }

  const normPhone = normalizePublicPhone(parsed.data.phone)
  if (!normPhone) {
    return {
      success: false,
      code: "VALIDATION_ERROR",
      error: "Please enter a valid phone number.",
      fieldErrors: { phone: "Please enter a valid phone number." },
    }
  }
  const normWa = parsed.data.whatsapp
    ? normalizePublicPhone(parsed.data.whatsapp)
    : normPhone

  const resolvedAttribution = await resolvePersistedAttribution(
    parsed.data.attribution
  )

  try {
    const [inserted] = await db
      .insert(schema.contactMessages)
      .values({
        name: parsed.data.name,
        email: parsed.data.email || null,
        phone: normPhone.e164,
        whatsapp: normWa ? normWa.e164 : null,
        subject: parsed.data.subject,
        message: parsed.data.message,
        status: "unread",
        utmSource: resolvedAttribution.utmSource,
        utmMedium: resolvedAttribution.utmMedium,
        utmCampaign: resolvedAttribution.utmCampaign,
        utmContent: resolvedAttribution.utmContent,
        utmTerm: resolvedAttribution.utmTerm,
        landingPage: resolvedAttribution.landingPage,
        httpReferrer: resolvedAttribution.httpReferrer,
      })
      .returning({ id: schema.contactMessages.id })

    try {
      revalidatePath("/admin/desk")
      revalidatePath("/admin/catalog")
    } catch {
      // Safe no-op outside Next.js request context
    }

    return {
      success: true,
      id: inserted?.id,
    }
  } catch (err: unknown) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to dispatch message right now. Please WhatsApp us directly.",
    }
  }
}
