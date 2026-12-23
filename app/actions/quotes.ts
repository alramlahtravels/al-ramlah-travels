"use server"

import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm"
import { z } from "zod"

import {
  ensureApplicationDocumentPortalUnlockedTx,
  type EnsureDocumentPortalTokenResult,
} from "@/app/actions/pilgrim-documents"
import { requiresSupplierPnrVoucherGate } from "@/components/admin/applications/voucher-gate"
import { isStrictIsoCalendarDate } from "@/components/public/public-utils"
import { db, withTransaction, type DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import {
  type ExtendedApplicationStatus,
} from "@/db/schema/applications"
import {
  inquirySnapshotSchema,
  parseFlightSegmentsJsonb,
  parseInquirySnapshotJsonb,
  parseMultiHotelOptionsJsonb,
  parseRoomOccupancyRulesJsonb,
  parseStayLegsJsonb,
  type InquirySnapshot,
  type InquirySnapshotPricing,
  type InquirySnapshotSwapEvent,
  type InquirySnapshotVoucherOverride,
  type RoomOccupancyRules,
} from "@/db/schema/jsonb-parsers"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import { getCompanyInfo } from "@/lib/company-info"
import {
  evaluateApplicationVendorDrift,
  type ApplicationVendorDriftReport,
} from "@/lib/domain/application-drift"
import {
  getExpectedAirportsForSequence,
  getPktTodayIso,
  inferCitySequenceFromStays,
} from "@/lib/domain/date-chaining"
import {
  buildMatrixOptionCode,
  captureGroupPackageSnapshotTx,
  captureGroupTicketSnapshotTx,
  safeSlice,
} from "@/lib/domain/inquiry-snapshot"
import {
  computeDefaultDepositRequiredPkr,
  computeDeterministicPaymentStatus,
  computeOverpaidPkr,
  isVoucherPaymentUnlocked,
  summarizeLedgerEntries,
  type CanonicalPaymentStatus,
  type PaymentLedgerSummary,
} from "@/lib/domain/payment-ledger"
import { computeInventorySeatStatus } from "@/lib/domain/seat-status"
import {
  addDaysToIsoDate,
  computeVendorCwbRetailPricePkr,
  computeVendorInfantRetailPricePkr,
  computeVendorRetailPricePkr,
} from "@/lib/domain/vendor-sync"
import { expandVendorPayloadHotelOptions } from "@/lib/domain/vendor-sync-compact"
import { logger } from "@/lib/logger"
import * as mailer from "@/lib/security/mailer"
import { getCanonicalSiteUrl } from "@/lib/seo/metadata"
import {
  MAX_IMAGE_OR_DOC_UPLOAD_BYTES,
  RECEIPT_ALLOWED_MIMES,
  verifyManagedR2AssetIntegrity,
} from "@/lib/storage/upload-security"
import {
  buildHonestFlightSector,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"
import {
  adjustMatrixBedNetPkr,
  computeMatrixOptionCommissionDeltaPkr,
} from "@/lib/umrah/flight-matrix-engine"
import { resolveWholeRoomMultipleValidation } from "@/lib/umrah/vendor-winner-comparator"
import {
  APPLICATION_PIPELINE_STATUSES,
  applicationStatusUpdateSchema,
  recordApplicationPaymentSchema,
  saveDirectBookingPricingSchema,
  verifyApplicationPaymentSchema,
  type SaveDirectBookingPricingInputRaw,
} from "@/lib/validations/quote"

export type SaveDirectBookingPricingInput = SaveDirectBookingPricingInputRaw

type DrizzleAppStatusInsert =
  (typeof schema.applications.$inferInsert)["status"]

const MAX_DIRECT_BOOKING_PKR = 500_000_000

const PAYMENT_METHODS_TUPLE = [
  "bank_transfer",
  "cash_lahore_hq",
  "cheque_pay_order",
  "online_gateway",
  "other",
] as const

const voidApplicationPaymentSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  paymentId: z.string().uuid("Invalid payment ID"),
  reason: z
    .string()
    .trim()
    .min(5, "Void reason must be at least 5 characters")
    .max(500, "Void reason cannot exceed 500 characters"),
})

const recordApplicationRefundSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  amountPkr: z
    .number()
    .int()
    .positive("Refund amount must be greater than PKR 0")
    .max(MAX_DIRECT_BOOKING_PKR),
  paymentMethod: z.enum(PAYMENT_METHODS_TUPLE).default("bank_transfer"),
  bankReference: z.string().trim().max(128).optional().nullable(),
  receiptR2Key: z.string().trim().max(500).optional().nullable(),
  notes: z
    .string()
    .trim()
    .min(5, "Refund notes must be at least 5 characters")
    .max(1000, "Refund notes cannot exceed 1000 characters"),
})

const updateApplicationSupplierPnrSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  supplierPnr: z.string().trim().max(64).nullable(),
})

const setVoucherEarlyUnlockOverrideSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  earlyUnlocked: z.boolean(),
  reason: z
    .string()
    .trim()
    .min(5, "Override reason must be at least 5 characters")
    .max(500, "Override reason cannot exceed 500 characters"),
})

const inventoryMutationFieldsShape = {
  applicationId: z.string().uuid("Invalid application ID"),
  targetDepartureId: z.string().uuid().optional().nullable(),
  targetPackageId: z.string().uuid().optional().nullable(),
  targetTicketId: z.string().uuid().optional().nullable(),
  targetOptionCode: z.string().trim().max(160).optional().nullable(),
  targetRoomType: z
    .enum(["sharing", "quint", "quad", "triple", "double"])
    .optional()
    .nullable(),
  preferredArrivalDate: z
    .union([z.string().trim(), z.null(), z.undefined()])
    .optional()
    .refine(
      (val) => !val || !val.trim() || isStrictIsoCalendarDate(val.trim()),
      { message: "Please enter a valid preferred KSA arrival date (YYYY-MM-DD)" }
    ),
  ownFlightDetails: z
    .union([
      z
        .string()
        .trim()
        .max(300, "Own flight details cannot exceed 300 characters"),
      z.null(),
      z.undefined(),
    ])
    .optional(),
  updatedAgreedTotalPkr: z
    .number()
    .int()
    .min(0, "Updated agreed total cannot be negative")
    .max(MAX_DIRECT_BOOKING_PKR)
    .optional()
    .nullable(),
  updatedSupplierNetCostPkr: z
    .number()
    .int()
    .min(0, "Updated supplier net cost cannot be negative")
    .max(MAX_DIRECT_BOOKING_PKR)
    .optional()
    .nullable(),
  reason: z.string().trim().max(500).optional().nullable(),
}

const reassignUnapprovedApplicationInventorySchema = z
  .object(inventoryMutationFieldsShape)
  .superRefine((data, ctx) => {
    const count =
      Number(Boolean(data.targetDepartureId)) +
      Number(Boolean(data.targetPackageId)) +
      Number(Boolean(data.targetTicketId))
    if (count !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDepartureId"],
        message:
          "Provide exactly one of targetDepartureId, targetPackageId (Land-Only), or targetTicketId.",
      })
    }
  })

const swapApprovedApplicationInventorySchema = z
  .object(inventoryMutationFieldsShape)
  .superRefine((data, ctx) => {
    const count =
      Number(Boolean(data.targetDepartureId)) +
      Number(Boolean(data.targetPackageId)) +
      Number(Boolean(data.targetTicketId))
    if (count !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDepartureId"],
        message:
          "Provide exactly one of targetDepartureId, targetPackageId (Land-Only), or targetTicketId.",
      })
    }
  })

export interface CompatibleInventoryOption {
  optionCode: string
  label: string
  makkahHotelName: string
  madinahHotelName: string | null
  makkahNights: number
  madinahNights: number
  makkahOrSimilar: boolean
  madinahOrSimilar: boolean
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  compatibleForBooking: boolean
  compatibilityWarnings: string[]
}

export interface CompatibleInventoryCandidate {
  kind: "departure" | "land_only_package" | "ticket"
  targetId: string
  packageId: string | null
  departureId: string | null
  ticketId: string | null
  code: string
  title: string
  packageMode: "with_flight" | "land_only" | null
  departureDate: string | null
  returnDate: string | null
  sector: string | null
  airlineName: string | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  seatsRemaining: number | null
  allowsChildren: boolean
  allowsInfants: boolean
  roomOccupancyRules: RoomOccupancyRules | null
  options: CompatibleInventoryOption[]
  compatible: boolean
  compatibilityWarnings: string[]
  supplierId: string | null
  supplierName: string | null
}

const issueVoucherTokenSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
})

const sendBookingSummaryEmailSchema = z.object({
  applicationId: z.string().uuid("Invalid application ID"),
  recipientEmail: z.string().trim().email("Invalid recipient email").optional(),
})

const exportApplicationsCsvSchema = z
  .object({
    status: z.enum(APPLICATION_PIPELINE_STATUSES).optional(),
    fromDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    toDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .optional()

const ALLOWED_STATUS_TRANSITIONS: Record<
  ExtendedApplicationStatus,
  ReadonlySet<ExtendedApplicationStatus>
> = {
  pending_quote: new Set<ExtendedApplicationStatus>([
    "pending_quote",
    "quoted",
    "approved",
    "rejected",
    "cancelled",
  ]),
  quoted: new Set<ExtendedApplicationStatus>([
    "pending_quote",
    "quoted",
    "revision_requested",
    "approved",
    "rejected",
    "cancelled",
  ]),
  revision_requested: new Set<ExtendedApplicationStatus>([
    "pending_quote",
    "quoted",
    "revision_requested",
    "approved",
    "rejected",
    "cancelled",
  ]),
  approved: new Set<ExtendedApplicationStatus>([
    "approved",
    "rejected",
    "cancelled",
  ]),
  rejected: new Set<ExtendedApplicationStatus>(["rejected", "pending_quote"]),
  cancelled: new Set<ExtendedApplicationStatus>(["cancelled", "pending_quote"]),
}

function canTransitionStatus(
  fromStatus: ExtendedApplicationStatus,
  toStatus: ExtendedApplicationStatus
): boolean {
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus]
  return allowed ? allowed.has(toStatus) : false
}

function resolveLedgerDerivedApplicationState(params: {
  applicationStatus: ExtendedApplicationStatus | string
  agreedTotalPkr: number
  depositRequiredPkr: number
  ledger: PaymentLedgerSummary
  existingVoucherToken: string | null
}): {
  amountPaidPkr: number
  paymentStatus: CanonicalPaymentStatus
  voucherUnlocked: boolean
  voucherToken: string | null
  overpaidPkr: number
} {
  const paymentStatus = computeDeterministicPaymentStatus({
    agreedTotalPkr: params.agreedTotalPkr,
    depositRequiredPkr: params.depositRequiredPkr,
    netVerifiedPaidPkr: params.ledger.netVerifiedPaidPkr,
    verifiedRefundsPkr: params.ledger.verifiedRefundsPkr,
    applicationStatus: params.applicationStatus,
  })
  const voucherUnlocked = isVoucherPaymentUnlocked({
    applicationStatus: params.applicationStatus,
    agreedTotalPkr: params.agreedTotalPkr,
    netVerifiedPaidPkr: params.ledger.netVerifiedPaidPkr,
    paymentStatus,
  })
  const voucherToken = voucherUnlocked
    ? params.existingVoucherToken || crypto.randomBytes(24).toString("base64url")
    : null
  const overpaidPkr = computeOverpaidPkr({
    agreedTotalPkr: params.agreedTotalPkr,
    netVerifiedPaidPkr: params.ledger.netVerifiedPaidPkr,
    applicationStatus: params.applicationStatus,
  })
  return {
    amountPaidPkr: params.ledger.netVerifiedPaidPkr,
    paymentStatus,
    voucherUnlocked,
    voucherToken,
    overpaidPkr,
  }
}

async function verifyOptionalReceiptKey(
  rawReceiptKey: string | null | undefined,
  assetLabel: string
): Promise<
  | { ok: true; key: string | null }
  | {
      ok: false
      code: "INVALID_RECEIPT_BINARY" | "INVALID_RECEIPT_KEY"
      error: string
    }
> {
  if (!rawReceiptKey || rawReceiptKey.trim().length === 0) {
    return { ok: true, key: null }
  }
  const integrity = await verifyManagedR2AssetIntegrity(rawReceiptKey, {
    requiredPrefix: "receipts/",
    allowedMimes: RECEIPT_ALLOWED_MIMES,
    maxBytes: MAX_IMAGE_OR_DOC_UPLOAD_BYTES,
    allowMissingWhenR2Unconfigured: true,
    assetLabel,
  })
  if (!integrity.ok || !integrity.key) {
    return {
      ok: false,
      code:
        !integrity.ok && integrity.reason !== "prefix"
          ? "INVALID_RECEIPT_BINARY"
          : "INVALID_RECEIPT_KEY",
      error: !integrity.ok
        ? integrity.error
        : `${assetLabel} key must reside under the private 'receipts/' R2 prefix.`,
    }
  }
  return { ok: true, key: integrity.key }
}

const DISABLED_PORTAL_UNLOCK: EnsureDocumentPortalTokenResult = {
  unlocked: false,
  newlyMinted: false,
  reason: "awaiting_deposit",
  portalPath: null,
  customerEmail: null,
  customerName: "",
  referenceNumber: "",
}

function revalidateDeskAndApplicationPaths(
  applicationId: string,
  extraPath?: string | null
): void {
  const paths = [
    "/",
    "/admin",
    "/admin/desk",
    "/admin/studio",
    "/admin/catalog",
    "/admin/applications",
    `/admin/applications/${applicationId}`,
    `/admin/applications/${applicationId}/voucher`,
    ...(extraPath ? [extraPath] : []),
  ]
  for (const p of paths) {
    try {
      revalidatePath(p)
    } catch {
      // Safe no-op outside Next.js request store
    }
  }
}

async function dispatchPortalUnlockedEmailNonFatal(
  portalUnlock: EnsureDocumentPortalTokenResult
): Promise<void> {
  if (
    !portalUnlock.unlocked ||
    !portalUnlock.newlyMinted ||
    !portalUnlock.portalPath ||
    !portalUnlock.customerEmail
  ) {
    return
  }

  try {
    const sendPortalEmailFn =
      typeof mailer.sendPilgrimDocumentPortalEmail === "function"
        ? mailer.sendPilgrimDocumentPortalEmail
        : undefined
    if (!sendPortalEmailFn) {
      return
    }
    const [settingsRow] = await db.select().from(schema.agencySettings).limit(1)
    const companyInfo = getCompanyInfo(settingsRow ?? null)
    const portalUrl = `${getCanonicalSiteUrl().origin}${portalUnlock.portalPath}`
    await sendPortalEmailFn({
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

async function dispatchBookingLifecycleEmailNonFatal(params: {
  customerEmail: string | null | undefined
  customerName: string | null | undefined
  referenceNumber: string | null | undefined
  event: "quoted" | "approved" | "voucher_unlocked" | "cancelled"
  agreedTotalPkr?: number
  amountPaidPkr?: number
  voucherToken?: string | null
  reason?: string | null
}): Promise<void> {
  const to = params.customerEmail?.trim()
  const referenceNumber = params.referenceNumber?.trim()
  if (!to || !referenceNumber) {
    return
  }

  try {
    const baseUrl = getCanonicalSiteUrl().origin
    const statusUrl = `${baseUrl}/track?trackRef=${encodeURIComponent(referenceNumber)}`
    const customerName = params.customerName?.trim() || "Respected Pilgrim"

    if (params.event === "quoted") {
      if (!params.agreedTotalPkr || params.agreedTotalPkr <= 0) {
        return
      }
      const sendQuoteFn =
        typeof mailer.sendQuotationEmail === "function"
          ? mailer.sendQuotationEmail
          : undefined
      if (!sendQuoteFn) {
        return
      }
      await sendQuoteFn({
        to,
        customerName,
        referenceNumber,
        grandTotalPkr: params.agreedTotalPkr,
        portalUrl: statusUrl,
      })
      return
    }

    const sendLifecycleFn =
      typeof mailer.sendBookingLifecycleEmail === "function"
        ? mailer.sendBookingLifecycleEmail
        : undefined
    if (!sendLifecycleFn) {
      return
    }

    const [settingsRow] = await db.select().from(schema.agencySettings).limit(1)
    const companyInfo = getCompanyInfo(settingsRow ?? null)
    const voucherUrl = params.voucherToken
      ? `${baseUrl}/voucher/${encodeURIComponent(params.voucherToken)}`
      : null

    await sendLifecycleFn({
      to,
      customerName,
      referenceNumber,
      event: params.event,
      agreedTotalPkr: params.agreedTotalPkr,
      amountPaidPkr: params.amountPaidPkr,
      statusUrl,
      voucherUrl,
      reason: params.reason ?? null,
      companyInfo,
    })
  } catch (mailErr: unknown) {
    logger.warn("Non-fatal booking lifecycle email warning", {
      event: params.event,
      referenceNumber,
      error: mailErr instanceof Error ? mailErr.message : String(mailErr),
    })
  }
}

function sanitizeCsvCellInternal(
  raw: string | number | null | undefined
): string {
  if (raw === null || raw === undefined) {
    return '""'
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? `"${raw}"` : '"0"'
  }
  let text = String(raw)
  const trimmedLeading = text.replace(/^[ \t\r\n]+/, "")
  if (
    /^[\t\r=+\-@|]/.test(text) ||
    (trimmedLeading.length > 0 && /^[=+\-@\t\r|]/.test(trimmedLeading))
  ) {
    text = `'${text}`
  }
  return `"${text.replace(/"/g, '""')}"`
}

function formatPktTimestamp(dateInput: Date | string): string {
  const dateObj = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(dateObj.getTime())) return ""
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(dateObj)
  return `${formatted} PKT`
}

function computeInclusiveDaysStrict(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split("-").map(Number)
  const [y2, m2, d2] = endIso.split("-").map(Number)
  const t1 = Date.UTC(y1!, m1! - 1, d1!)
  const t2 = Date.UTC(y2!, m2! - 1, d2!)
  return Math.max(1, Math.floor((t2 - t1) / 86_400_000) + 1)
}

function coerceKsaAirportCode(
  raw: string | null | undefined
): "JED" | "MED" | null {
  const clean = (raw ?? "").trim().toUpperCase()
  if (clean === "JED" || clean === "MED") return clean
  return null
}

async function resolveSupplierVoucherGateTx(
  tx: DbOrTx,
  params: {
    supplierId: string | null
    rawSnapshot: unknown
    supplierPnr: string | null | undefined
  }
): Promise<{
  requiresIssuanceHold: boolean
  voucherHeldForIssuance: boolean
  seatFulfillmentMode: "held_allotment" | "prepaid_unheld" | "on_request" | null
  bankSettlementReady: boolean | null
  earlyUnlocked: boolean
}> {
  const parsedSnapshot = parseInquirySnapshotJsonb(params.rawSnapshot)
  const earlyUnlocked = parsedSnapshot?.voucherOverride?.earlyUnlocked === true
  let seatFulfillmentMode =
    parsedSnapshot?.vendor?.fulfillmentPolicy?.seatFulfillmentMode ?? null
  let bankSettlementReady =
    parsedSnapshot?.vendor?.fulfillmentPolicy?.bankSettlementReady ?? null

  if (params.supplierId) {
    try {
      const [supRow] = await tx
        .select({
          seatFulfillmentMode: schema.suppliers.seatFulfillmentMode,
          bankSettlementReady: schema.suppliers.bankSettlementReady,
        })
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, params.supplierId))
        .limit(1)
      if (supRow) {
        seatFulfillmentMode = supRow.seatFulfillmentMode
        bankSettlementReady = supRow.bankSettlementReady
      }
    } catch {
      // Fallback safely to snapshot fulfillmentPolicy when supplier row lookup is unavailable in mocked unit tx
    }
  }

  const requiresIssuanceHold = requiresSupplierPnrVoucherGate({
    seatFulfillmentMode,
    bankSettlementReady,
  })
  const hasSupplierPnr = Boolean(params.supplierPnr && params.supplierPnr.trim())
  const voucherHeldForIssuance =
    requiresIssuanceHold && !hasSupplierPnr && !earlyUnlocked

  return {
    requiresIssuanceHold,
    voucherHeldForIssuance,
    seatFulfillmentMode,
    bankSettlementReady,
    earlyUnlocked,
  }
}

async function queryApplicationLedgerSummaryTx(
  tx: DbOrTx,
  applicationId: string
): Promise<PaymentLedgerSummary> {
  const rows = await tx
    .select({
      amountPkr: schema.applicationPayments.amountPkr,
      entryType: schema.applicationPayments.entryType,
      verifiedAt: schema.applicationPayments.verifiedAt,
      voidedAt: schema.applicationPayments.voidedAt,
    })
    .from(schema.applicationPayments)
    .where(eq(schema.applicationPayments.applicationId, applicationId))

  return summarizeLedgerEntries(rows)
}

type SeatInventoryOutcome =
  | { ok: true }
  | {
      ok: false
      code:
        | "INVALID_INVENTORY_TARGET"
        | "PACKAGE_BATCH_MISMATCH"
        | "PACKAGE_INACTIVE"
        | "BATCH_NOT_FOUND"
        | "BATCH_EXPIRED"
        | "BATCH_CLOSED"
        | "TICKET_NOT_FOUND"
        | "TICKET_INACTIVE"
        | "TICKET_EXPIRED"
        | "TICKET_CLOSED"
        | "INSUFFICIENT_SEATS"
      error: string
    }

/**
 * Atomically reserves or releases `adults + children` seats under PostgreSQL `FOR UPDATE`
 * row locks across BOTH `group_departures` and `group_tickets` (`CONST-DOM-07`).
 */
async function adjustSeatInventoryOnTransitionTx(
  tx: DbOrTx,
  params: {
    groupPackageId: string | null
    groupDepartureId: string | null
    groupTicketId: string | null
    seatsCount: number
    prevStatus: ExtendedApplicationStatus
    nextStatus: ExtendedApplicationStatus
    now: Date
  }
): Promise<SeatInventoryOutcome> {
  const {
    groupPackageId,
    groupDepartureId,
    groupTicketId,
    seatsCount,
    prevStatus,
    nextStatus,
    now,
  } = params

  const isReserving = prevStatus !== "approved" && nextStatus === "approved"
  const isReleasing =
    prevStatus === "approved" &&
    (nextStatus === "cancelled" || nextStatus === "rejected") &&
    seatsCount > 0

  if (isReserving && groupDepartureId && groupTicketId) {
    return {
      ok: false,
      code: "INVALID_INVENTORY_TARGET",
      error:
        "Booking cannot simultaneously target both a group departure batch and a group ticket allocation.",
    }
  }

  const todayPkt = getPktTodayIso(now)

  if (groupDepartureId && isReserving) {
    const depLockRes = await tx.execute(
      sql`SELECT id, package_id, departure_date::text AS departure_date, total_seats, booked_seats, status::text AS status FROM group_departures WHERE id = ${groupDepartureId} FOR UPDATE`
    )
    const depRow = (
      depLockRes as unknown as {
        rows?: Array<{
          id: string
          package_id: string
          departure_date: string
          total_seats: number
          booked_seats: number
          status: "open" | "filling_fast" | "sold_out" | "closed"
        }>
      }
    ).rows?.[0]

    if (!depRow) {
      return {
        ok: false,
        code: "BATCH_NOT_FOUND",
        error: "Group departure batch not found.",
      }
    }
    if (groupPackageId && depRow.package_id !== groupPackageId) {
      return {
        ok: false,
        code: "PACKAGE_BATCH_MISMATCH",
        error:
          "Departure batch does not belong to the application's group package.",
      }
    }

    const effectivePkgId = groupPackageId ?? depRow.package_id
    const [pkgCheck] = await tx
      .select({ isActive: schema.groupPackages.isActive })
      .from(schema.groupPackages)
      .where(eq(schema.groupPackages.id, effectivePkgId))
      .limit(1)
    if (!pkgCheck || !pkgCheck.isActive) {
      return {
        ok: false,
        code: "PACKAGE_INACTIVE",
        error: "Cannot approve booking: parent group package is inactive.",
      }
    }

    if (depRow.departure_date < todayPkt) {
      return {
        ok: false,
        code: "BATCH_EXPIRED",
        error:
          "Cannot approve booking: departure batch date has already passed.",
      }
    }
    if (depRow.status === "closed") {
      return {
        ok: false,
        code: "BATCH_CLOSED",
        error: "Cannot approve booking: departure batch is closed.",
      }
    }
    if (depRow.booked_seats + seatsCount > depRow.total_seats) {
      const remaining = Math.max(0, depRow.total_seats - depRow.booked_seats)
      return {
        ok: false,
        code: "INSUFFICIENT_SEATS",
        error: `Insufficient seats in departure batch: ${remaining} available, ${seatsCount} required (adults + children).`,
      }
    }

    const newBooked = depRow.booked_seats + seatsCount
    const newBatchStatus = computeInventorySeatStatus({
      totalSeats: depRow.total_seats,
      bookedSeats: newBooked,
      currentStatus: depRow.status,
      preserveClosed: false,
    })
    await tx
      .update(schema.groupDepartures)
      .set({
        bookedSeats: newBooked,
        status: newBatchStatus,
        updatedAt: now,
      })
      .where(eq(schema.groupDepartures.id, depRow.id))
  } else if (groupDepartureId && isReleasing) {
    const depLockRes = await tx.execute(
      sql`SELECT id, total_seats, booked_seats, status::text AS status FROM group_departures WHERE id = ${groupDepartureId} FOR UPDATE`
    )
    const depRow = (
      depLockRes as unknown as {
        rows?: Array<{
          id: string
          total_seats: number
          booked_seats: number
          status: "open" | "filling_fast" | "sold_out" | "closed"
        }>
      }
    ).rows?.[0]

    if (depRow) {
      const newBooked = Math.max(0, depRow.booked_seats - seatsCount)
      const newBatchStatus = computeInventorySeatStatus({
        totalSeats: depRow.total_seats,
        bookedSeats: newBooked,
        currentStatus: depRow.status,
        preserveClosed: true,
      })
      await tx
        .update(schema.groupDepartures)
        .set({
          bookedSeats: newBooked,
          status: newBatchStatus,
          updatedAt: now,
        })
        .where(eq(schema.groupDepartures.id, depRow.id))
    }
  }

  if (groupTicketId && isReserving) {
    const ticketLockRes = await tx.execute(
      sql`SELECT id, is_active, outbound_date::text AS outbound_date, total_seats, booked_seats, status::text AS status FROM group_tickets WHERE id = ${groupTicketId} FOR UPDATE`
    )
    const ticketRow = (
      ticketLockRes as unknown as {
        rows?: Array<{
          id: string
          is_active: boolean
          outbound_date: string
          total_seats: number
          booked_seats: number
          status: "open" | "filling_fast" | "sold_out" | "closed"
        }>
      }
    ).rows?.[0]

    if (!ticketRow) {
      return {
        ok: false,
        code: "TICKET_NOT_FOUND",
        error: "Group ticket allocation not found.",
      }
    }
    if (!ticketRow.is_active) {
      return {
        ok: false,
        code: "TICKET_INACTIVE",
        error: "Cannot approve booking: group ticket batch is inactive.",
      }
    }
    if (ticketRow.outbound_date < todayPkt) {
      return {
        ok: false,
        code: "TICKET_EXPIRED",
        error:
          "Cannot approve booking: group ticket outbound date has already passed.",
      }
    }
    if (ticketRow.status === "closed") {
      return {
        ok: false,
        code: "TICKET_CLOSED",
        error: "Cannot approve booking: group ticket allocation is closed.",
      }
    }
    if (ticketRow.booked_seats + seatsCount > ticketRow.total_seats) {
      const remaining = Math.max(
        0,
        ticketRow.total_seats - ticketRow.booked_seats
      )
      return {
        ok: false,
        code: "INSUFFICIENT_SEATS",
        error: `Insufficient seats remaining on group ticket batch: ${remaining} available, ${seatsCount} required (adults + children).`,
      }
    }

    const newBooked = ticketRow.booked_seats + seatsCount
    const newTicketStatus = computeInventorySeatStatus({
      totalSeats: ticketRow.total_seats,
      bookedSeats: newBooked,
      currentStatus: ticketRow.status,
      preserveClosed: false,
    })
    await tx
      .update(schema.groupTickets)
      .set({
        bookedSeats: newBooked,
        status: newTicketStatus,
        updatedAt: now,
      })
      .where(eq(schema.groupTickets.id, ticketRow.id))
  } else if (groupTicketId && isReleasing) {
    const ticketLockRes = await tx.execute(
      sql`SELECT id, total_seats, booked_seats, status::text AS status FROM group_tickets WHERE id = ${groupTicketId} FOR UPDATE`
    )
    const ticketRow = (
      ticketLockRes as unknown as {
        rows?: Array<{
          id: string
          total_seats: number
          booked_seats: number
          status: "open" | "filling_fast" | "sold_out" | "closed"
        }>
      }
    ).rows?.[0]

    if (ticketRow) {
      const newBooked = Math.max(0, ticketRow.booked_seats - seatsCount)
      const newTicketStatus = computeInventorySeatStatus({
        totalSeats: ticketRow.total_seats,
        bookedSeats: newBooked,
        currentStatus: ticketRow.status,
        preserveClosed: true,
      })
      await tx
        .update(schema.groupTickets)
        .set({
          bookedSeats: newBooked,
          status: newTicketStatus,
          updatedAt: now,
        })
        .where(eq(schema.groupTickets.id, ticketRow.id))
    }
  }

  return { ok: true }
}

function appendSwapEventToSnapshot(
  rawSnapshot: unknown,
  event: InquirySnapshotSwapEvent,
  fallback: {
    bookingKind:
      | "group_package"
      | "group_ticket"
      | "custom_builder"
      | "hajj_inquiry"
    adults: number
    children: number
    childrenWithoutBed: number
    infants: number
    selectedRoomType: InquirySnapshotPricing["selectedRoomType"]
    totalRetailPkr: number
    totalNetPkr: number | null
  }
): InquirySnapshot {
  const existing = parseInquirySnapshotJsonb(rawSnapshot)
  if (existing) {
    return {
      ...existing,
      swapHistory: [...existing.swapHistory, event],
    }
  }
  return inquirySnapshotSchema.parse({
    schemaVersion: 1,
    capturedAtIso: event.swappedAtIso,
    bookingKind: fallback.bookingKind,
    vendor: null,
    flight: null,
    hotels: null,
    pricing: {
      selectedRoomType: fallback.selectedRoomType,
      pax: {
        adults: Math.max(1, Math.round(fallback.adults)),
        childrenWithBed: Math.max(
          0,
          Math.round(fallback.children - fallback.childrenWithoutBed)
        ),
        childrenWithoutBed: Math.max(
          0,
          Math.round(fallback.childrenWithoutBed)
        ),
        infants: Math.max(0, Math.round(fallback.infants)),
      },
      unitRetailPkr: null,
      unitNetPkr: null,
      cwbRetailPkr: null,
      cwbNetPkr: null,
      infantRetailPkr: null,
      infantNetPkr: null,
      totalRetailPkr: Math.max(0, Math.round(fallback.totalRetailPkr)),
      totalNetPkr: fallback.totalNetPkr,
    },
    backupVendors: [],
    swapHistory: [event],
  })
}

type TargetPackageCompatibilityResult =
  | {
      ok: true
      selectedRoomType: "sharing" | "quint" | "quad" | "triple" | "double"
      selectedHotelOptionCode: string | null
      vendorExternalRefSnapshot: string | null
      rawOptionRefSnapshot: string | null
      upstreamSourceSnapshot: string | null
      makkahHotelName: string | null
      madinahHotelName: string | null
      makkahNights: number
      madinahNights: number
      unitRetailPkr: number
      unitNetPkr: number | null
      cwbRetailPkr: number
      cwbNetPkr: number | null
      infantRetailPkr: number
      infantNetPkr: number | null
      computedRetailTotalPkr: number
      computedNetTotalPkr: number | null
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
      flightRouteType: "direct" | "connecting" | null
      totalKsaDays: number
      customerPriceNotes: string
    }
  | {
      ok: false
      code:
        | "ROOM_TIER_UNAVAILABLE"
        | "ROOM_OCCUPANCY_RULE_VIOLATION"
        | "CWB_PRICING_UNAVAILABLE"
      error: string
    }

function pickTierPriceFromRecord(
  roomType: "sharing" | "quint" | "quad" | "triple" | "double",
  prices: {
    sharing?: number | null
    quint?: number | null
    quad?: number | null
    triple?: number | null
    double?: number | null
  }
): number | null {
  const raw =
    roomType === "sharing"
      ? prices.sharing
      : roomType === "quint"
        ? prices.quint
        : roomType === "triple"
          ? prices.triple
          : roomType === "double"
            ? prices.double
            : prices.quad
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0
    ? Math.round(raw)
    : null
}

async function resolveTargetPackageOptionAndCompatibilityTx(
  tx: DbOrTx,
  params: {
    targetPkg: typeof schema.groupPackages.$inferSelect
    targetDep: typeof schema.groupDepartures.$inferSelect | null
    roomType: "sharing" | "quint" | "quad" | "triple" | "double"
    roomTypeChanged?: boolean
    optionCode: string | null
    landOnlyArrivalDate: string | null
    pax: {
      adults: number
      childrenWithBed: number
      childrenWithoutBed: number
      infants: number
    }
  }
): Promise<TargetPackageCompatibilityResult> {
  const {
    targetPkg,
    targetDep,
    roomType,
    roomTypeChanged,
    optionCode,
    landOnlyArrivalDate,
    pax,
  } = params
  const hotelBedCount = Math.max(1, pax.adults + pax.childrenWithBed)
  const seatedCount = Math.max(1, hotelBedCount + pax.childrenWithoutBed)
  const roomRules = parseRoomOccupancyRulesJsonb(
    targetPkg.roomOccupancyRulesJson
  )
  const roomValidation = resolveWholeRoomMultipleValidation(
    roomType,
    hotelBedCount,
    roomRules
  )
  const violatesExplicitMultiple =
    roomValidation.requiredMultiple > 1 &&
    hotelBedCount % roomValidation.requiredMultiple !== 0
  if (
    violatesExplicitMultiple ||
    (roomTypeChanged && !roomValidation.valid)
  ) {
    return {
      ok: false,
      code: "ROOM_OCCUPANCY_RULE_VIOLATION",
      error:
        roomValidation.message ??
        `Target package ${roomType.toUpperCase()} room requires whole-room occupancy multiples.`,
    }
  }

  let supplierRow:
    | {
        vendorAdapter: string
        slug: string
        umrahMarkupMode: "fixed_pkr" | "percent"
        umrahMarkupValue: number
        cwbMarkupValue: number | null
        infantMarkupMode: "fixed_pkr" | "percent" | null
        infantMarkupValue: number | null
        commissionDeductionPkr: number
        supportsCommissionDeduction: boolean
      }
    | undefined
  if (targetPkg.supplierId) {
    const [sup] = await tx
      .select({
        vendorAdapter: schema.suppliers.vendorAdapter,
        slug: schema.suppliers.slug,
        umrahMarkupMode: schema.suppliers.umrahMarkupMode,
        umrahMarkupValue: schema.suppliers.umrahMarkupValue,
        cwbMarkupValue: schema.suppliers.cwbMarkupValue,
        infantMarkupMode: schema.suppliers.infantMarkupMode,
        infantMarkupValue: schema.suppliers.infantMarkupValue,
        commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
        supportsCommissionDeduction:
          schema.suppliers.supportsCommissionDeduction,
      })
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, targetPkg.supplierId))
      .limit(1)
    supplierRow = sup
  }

  const syncRowsRaw = await tx
    .select({
      vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      status: schema.vendorSyncItems.status,
      payloadJson: schema.vendorSyncItems.payloadJson,
      lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
    })
    .from(schema.vendorSyncItems)
    .where(
      and(
        eq(schema.vendorSyncItems.publishedPackageId, targetPkg.id),
        eq(schema.vendorSyncItems.itemKind, "umrah_package")
      )
    )
    .limit(20)
  const syncRows = syncRowsRaw
    .filter((r) => r && (r.status === "published" || r.status === "staged"))
    .sort((a, b) => {
      const aPub = a.status === "published" ? 0 : 1
      const bPub = b.status === "published" ? 0 : 1
      if (aPub !== bPub) return aPub - bPub
      const aTs = a.lastSyncedAt ? new Date(a.lastSyncedAt).getTime() : 0
      const bTs = b.lastSyncedAt ? new Date(b.lastSyncedAt).getTime() : 0
      return bTs - aTs
    })

  const markupMode =
    targetPkg.markupMode ?? supplierRow?.umrahMarkupMode ?? "fixed_pkr"
  const markupValue =
    targetPkg.markupValue ?? supplierRow?.umrahMarkupValue ?? 0
  const cwbMarkupValue = targetPkg.hasCustomMarkup
    ? null
    : (supplierRow?.cwbMarkupValue ?? null)
  const infantMarkup = targetPkg.hasCustomMarkup
    ? undefined
    : supplierRow
      ? {
          mode: supplierRow.infantMarkupMode,
          value: supplierRow.infantMarkupValue,
        }
      : undefined

  const targetLower = optionCode?.trim().toLowerCase() ?? null

  let unitRetailPkr =
    pickTierPriceFromRecord(roomType, {
      sharing: targetDep?.sharingPriceOverridePkr ?? targetPkg.sharingPricePkr,
      quint: targetDep?.quintPriceOverridePkr ?? targetPkg.quintPricePkr,
      quad: targetDep?.quadPriceOverridePkr ?? targetPkg.quadPricePkr,
      triple: targetDep?.triplePriceOverridePkr ?? targetPkg.triplePricePkr,
      double: targetDep?.doublePriceOverridePkr ?? targetPkg.doublePricePkr,
    }) ?? 0
  let unitNet: number | null = pickTierPriceFromRecord(roomType, {
    sharing: targetPkg.netSharingPkr,
    quint: targetPkg.netQuintPkr,
    quad: targetPkg.netQuadPkr,
    triple: targetPkg.netTriplePkr,
    double: targetPkg.netDoublePkr,
  })
  let cwbRetailPkr = Math.max(
    0,
    Math.round(Number(targetPkg.childWithoutBedPricePkr ?? 0))
  )
  let cwbNet: number | null = targetPkg.netChildWithoutBedPkr ?? null
  let infantRetailPkr = Math.max(
    0,
    Math.round(Number(targetPkg.infantPricePkr ?? 0))
  )
  let infantNet: number | null = targetPkg.netInfantPkr ?? null
  let makkahHotelName = targetPkg.makkahHotelNameSnapshot ?? null
  let madinahHotelName = targetPkg.madinahHotelNameSnapshot ?? null
  let makkahNights = Math.max(0, Math.round(Number(targetPkg.makkahNights ?? 0)))
  let madinahNights = Math.max(
    0,
    Math.round(Number(targetPkg.madinahNights ?? 0))
  )
  let matchedVendorExternalRef: string | null = null
  let matchedRawOptionRef: string | null = null
  let matchedUpstreamSource: string | null = null
  let normalizedOptionCode: string | null = safeSlice(optionCode, 160)

  if (targetLower) {
    for (const syncRow of syncRows) {
      const payloadObj =
        syncRow.payloadJson && typeof syncRow.payloadJson === "object"
          ? (syncRow.payloadJson as Record<string, unknown>)
          : undefined
      const commissionDeltaPkr = computeMatrixOptionCommissionDeltaPkr(
        supplierRow,
        payloadObj
      )
      const expanded = expandVendorPayloadHotelOptions(syncRow.payloadJson)
      for (let optIdx = 0; optIdx < expanded.length; optIdx += 1) {
        const opt = expanded[optIdx]!
        const effectiveOptRef = opt.optionRef.trim() || `opt-${optIdx}`
        const hashed = buildMatrixOptionCode(
          targetPkg.id,
          effectiveOptRef
        ).toLowerCase()
        if (
          effectiveOptRef.toLowerCase() === targetLower ||
          hashed === targetLower ||
          opt.title.trim().toLowerCase() === targetLower
        ) {
          matchedVendorExternalRef = syncRow.vendorExternalRef
          matchedRawOptionRef = effectiveOptRef
          matchedUpstreamSource = syncRow.upstreamSource ?? null
          normalizedOptionCode = buildMatrixOptionCode(
            targetPkg.id,
            effectiveOptRef
          )
          makkahHotelName = opt.makkahHotel.name || makkahHotelName
          madinahHotelName = opt.madinahHotel?.name ?? madinahHotelName
          makkahNights = opt.makkahNights
          madinahNights = opt.madinahNights
          const rawOptUnitNet = pickTierPriceFromRecord(roomType, {
            sharing: opt.trueNetPkr.sharing,
            quint: opt.trueNetPkr.quint,
            quad: opt.trueNetPkr.quad,
            triple: opt.trueNetPkr.triple,
            double: opt.trueNetPkr.double,
          })
          unitNet = adjustMatrixBedNetPkr(rawOptUnitNet, commissionDeltaPkr)
          unitRetailPkr = computeVendorRetailPricePkr(
            unitNet,
            markupMode,
            markupValue
          )
          const rawOptCwbNet =
            typeof opt.trueNetPkr.childWithoutBed === "number" &&
            opt.trueNetPkr.childWithoutBed > 0
              ? Math.round(opt.trueNetPkr.childWithoutBed)
              : null
          cwbNet = rawOptCwbNet
          cwbRetailPkr = computeVendorCwbRetailPricePkr(
            rawOptCwbNet,
            markupMode,
            markupValue,
            cwbMarkupValue
          )
          const rawOptInfantNet =
            typeof opt.trueNetPkr.infant === "number" &&
            opt.trueNetPkr.infant > 0
              ? Math.round(opt.trueNetPkr.infant)
              : null
          infantNet = rawOptInfantNet
          infantRetailPkr =
            rawOptInfantNet !== null
              ? computeVendorInfantRetailPricePkr(
                  rawOptInfantNet,
                  markupMode,
                  markupValue,
                  infantMarkup
                )
              : Math.max(0, Math.round(targetPkg.infantPricePkr))
          break
        }
      }
      if (matchedRawOptionRef) break
    }

    if (!matchedRawOptionRef) {
      const multiOptions = parseMultiHotelOptionsJsonb(
        targetPkg.multiHotelOptions
      )
      const hit = multiOptions.find((opt, idx) => {
        const pkgCodeTrimmed = opt.pkgCode.trim()
        const extRefTrimmed = (opt.vendorExternalRef ?? "").trim()
        const maskedPkgCode = maskPublicVendorCode(pkgCodeTrimmed).toLowerCase()
        const maskedExtRef = extRefTrimmed
          ? maskPublicVendorCode(extRefTrimmed).toLowerCase()
          : ""
        const canonicalRef = extRefTrimmed || pkgCodeTrimmed
        return (
          pkgCodeTrimmed.toLowerCase() === targetLower ||
          (extRefTrimmed !== "" && extRefTrimmed.toLowerCase() === targetLower) ||
          (maskedPkgCode !== "" && maskedPkgCode === targetLower) ||
          (maskedExtRef !== "" && maskedExtRef === targetLower) ||
          opt.label.trim().toLowerCase() === targetLower ||
          buildMatrixOptionCode(targetPkg.id, pkgCodeTrimmed).toLowerCase() ===
            targetLower ||
          buildMatrixOptionCode(targetPkg.id, canonicalRef).toLowerCase() ===
            targetLower ||
          buildMatrixOptionCode(targetPkg.id, `multi-${idx}`).toLowerCase() ===
            targetLower
        )
      })
      if (hit) {
        matchedRawOptionRef = safeSlice(
          hit.vendorExternalRef || hit.pkgCode,
          200
        )
        normalizedOptionCode = safeSlice(hit.pkgCode, 160)
        makkahHotelName = hit.makkahHotelName || makkahHotelName
        madinahHotelName = hit.madinahHotelName || madinahHotelName
        if (typeof hit.makkahNights === "number") {
          makkahNights = hit.makkahNights
        }
        if (typeof hit.madinahNights === "number") {
          madinahNights = hit.madinahNights
        }
        unitRetailPkr =
          pickTierPriceFromRecord(roomType, {
            sharing: hit.sharingPricePkr,
            quint: hit.quintPricePkr,
            quad: hit.quadPricePkr,
            triple: hit.triplePricePkr,
            double: hit.doublePricePkr,
          }) ?? 0
        unitNet = pickTierPriceFromRecord(roomType, {
          sharing: hit.netSharingPkr,
          quint: hit.netQuintPkr,
          quad: hit.netQuadPkr,
          triple: hit.netTriplePkr,
          double: hit.netDoublePkr,
        })
        if (
          typeof hit.childWithoutBedPricePkr === "number" &&
          Number.isFinite(hit.childWithoutBedPricePkr)
        ) {
          cwbRetailPkr = Math.max(0, Math.round(hit.childWithoutBedPricePkr))
        }
        if (hit.netChildWithoutBedPkr !== undefined) {
          cwbNet = hit.netChildWithoutBedPkr
        }
        if (
          typeof hit.infantPricePkr === "number" &&
          Number.isFinite(hit.infantPricePkr)
        ) {
          infantRetailPkr = Math.max(0, Math.round(hit.infantPricePkr))
        }
        if (hit.netInfantPkr !== undefined) {
          infantNet = hit.netInfantPkr
        }
      }
    }
  }

  if (unitRetailPkr <= 0) {
    return {
      ok: false,
      code: "ROOM_TIER_UNAVAILABLE",
      error: `Selected ${roomType.toUpperCase()} room tier is not published (PKR 0) on the target package/option. Choose a priced room tier or another compatible option.`,
    }
  }

  if (
    pax.childrenWithoutBed > 0 &&
    cwbRetailPkr <= 0 &&
    !(typeof cwbNet === "number" && Number.isFinite(cwbNet) && cwbNet > 0)
  ) {
    return {
      ok: false,
      code: "CWB_PRICING_UNAVAILABLE",
      error:
        "Target package/option does not publish Child-Without-Bed pricing for this booking's children without bed.",
    }
  }

  const vendorExternalRefSnapshot = safeSlice(
    matchedVendorExternalRef ??
      targetPkg.vendorExternalRef ??
      targetDep?.vendorExternalRef ??
      syncRows[0]?.vendorExternalRef ??
      null,
    160
  )
  const rawOptionRefSnapshot = safeSlice(matchedRawOptionRef, 200)
  const upstreamSourceSnapshot = safeSlice(
    matchedUpstreamSource ??
      targetPkg.upstreamSource ??
      syncRows[0]?.upstreamSource ??
      null,
    64
  )

  const roundedUnitNet =
    typeof unitNet === "number" && Number.isFinite(unitNet) && unitNet > 0
      ? Math.round(unitNet)
      : null
  const cnbCount = Math.max(0, pax.childrenWithoutBed)
  const effectiveCwbNet =
    typeof cwbNet === "number" && Number.isFinite(cwbNet) && cwbNet > 0
      ? Math.round(cwbNet)
      : cnbCount > 0 && roundedUnitNet !== null
        ? roundedUnitNet
        : 0
  const effectiveInfantNet =
    typeof infantNet === "number" &&
    Number.isFinite(infantNet) &&
    infantNet >= 0
      ? Math.round(infantNet)
      : 0

  const computedRetailTotalPkr = Math.round(
    hotelBedCount * unitRetailPkr +
      cnbCount * cwbRetailPkr +
      Math.max(0, pax.infants) * infantRetailPkr
  )
  const computedNetTotalPkr =
    roundedUnitNet !== null
      ? Math.round(
          hotelBedCount * roundedUnitNet +
            cnbCount * effectiveCwbNet +
            Math.max(0, pax.infants) * effectiveInfantNet
        )
      : null

  const isLandOnly = targetPkg.packageMode === "land_only" || !targetDep
  const stays = parseStayLegsJsonb(targetPkg.stayLegsJson)
  const citySequence = inferCitySequenceFromStays(
    stays,
    isLandOnly ? null : (targetDep?.arrivalAirportCode ?? null)
  )
  const expectedAirports = citySequence
    ? getExpectedAirportsForSequence(citySequence)
    : { entryAirport: "JED" as const, exitAirport: "JED" as const }
  const entryAirport = isLandOnly
    ? null
    : (coerceKsaAirportCode(targetDep?.arrivalAirportCode) ??
      expectedAirports.entryAirport)
  const exitAirport = isLandOnly ? null : expectedAirports.exitAirport
  const flightRouteType: "direct" | "connecting" | null = isLandOnly
    ? null
    : targetDep?.isDirect === false || (targetDep?.stopsCount ?? 0) > 0
      ? "connecting"
      : "direct"
  const totalKsaDays =
    !isLandOnly && targetDep?.departureDate && targetDep?.returnDate
      ? computeInclusiveDaysStrict(targetDep.departureDate, targetDep.returnDate)
      : Math.max(
          1,
          Math.round(
            Number(
              targetPkg.durationDays ?? makkahNights + madinahNights + 1
            )
          )
        )

  const hotelPairLabel = madinahHotelName
    ? `${makkahHotelName ?? "Makkah Hotel"} & ${madinahHotelName}`
    : (makkahHotelName ?? targetPkg.title)
  const paxBreakdownParts = [
    `${pax.adults} adult(s)`,
    pax.childrenWithBed > 0
      ? `${pax.childrenWithBed} child(ren) with bed`
      : null,
    pax.childrenWithoutBed > 0
      ? `${pax.childrenWithoutBed} child(ren) without bed`
      : null,
    pax.infants > 0 ? `${pax.infants} infant(s)` : null,
  ].filter(Boolean)

  const customerPriceNotes = isLandOnly
    ? `Land-Only Umrah Package: ${targetPkg.title}${
        normalizedOptionCode
          ? ` [Option ${normalizedOptionCode}: ${hotelPairLabel}]`
          : ""
      } (Room Tier: ${roomType.toUpperCase()}) — ${paxBreakdownParts.join(", ")} (${hotelBedCount} hotel bed(s); own flights arranged separately${
        landOnlyArrivalDate ? `; preferred KSA arrival ${landOnlyArrivalDate}` : ""
      }).`
    : `Group Package: ${targetPkg.title}${
        targetDep?.batchCode ? ` (Batch ${maskPublicVendorCode(targetDep.batchCode)})` : ""
      }${
        normalizedOptionCode
          ? ` [Option ${normalizedOptionCode}: ${hotelPairLabel}]`
          : ""
      } (Room Tier: ${roomType.toUpperCase()}) — ${paxBreakdownParts.join(", ")} (${hotelBedCount} hotel bed(s), ${seatedCount} flight seat(s)).`

  return {
    ok: true,
    selectedRoomType: roomType,
    selectedHotelOptionCode: normalizedOptionCode,
    vendorExternalRefSnapshot,
    rawOptionRefSnapshot,
    upstreamSourceSnapshot,
    makkahHotelName,
    madinahHotelName,
    makkahNights,
    madinahNights,
    unitRetailPkr,
    unitNetPkr: roundedUnitNet,
    cwbRetailPkr,
    cwbNetPkr: cwbNet,
    infantRetailPkr,
    infantNetPkr: infantNet,
    computedRetailTotalPkr,
    computedNetTotalPkr,
    citySequence,
    entryAirport,
    exitAirport,
    flightRouteType,
    totalKsaDays,
    customerPriceNotes,
  }
}

async function resolveTargetTicketRefsAndNetTx(
  tx: DbOrTx,
  ticket: {
    id: string
    ticketCode: string
    vendorExternalRef: string | null
    upstreamSource: string | null
    netAdultPkr: number | null
    netChildPkr: number | null
    netInfantPkr: number | null
  },
  pax: { adults: number; children: number; infants: number }
): Promise<{
  vendorExternalRefSnapshot: string | null
  rawOptionRefSnapshot: string | null
  upstreamSourceSnapshot: string | null
  computedNetTotalPkr: number | null
}> {
  const syncRows = await tx
    .select({
      vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
    })
    .from(schema.vendorSyncItems)
    .where(
      and(
        eq(schema.vendorSyncItems.publishedTicketId, ticket.id),
        eq(schema.vendorSyncItems.itemKind, "group_ticket")
      )
    )
    .limit(1)
  const syncRow = syncRows[0] ?? null

  const unitAdultNet =
    typeof ticket.netAdultPkr === "number" && ticket.netAdultPkr > 0
      ? Math.round(ticket.netAdultPkr)
      : null
  const unitChildNet =
    typeof ticket.netChildPkr === "number" && ticket.netChildPkr > 0
      ? Math.round(ticket.netChildPkr)
      : unitAdultNet
  const unitInfantNet =
    typeof ticket.netInfantPkr === "number" && ticket.netInfantPkr >= 0
      ? Math.round(ticket.netInfantPkr)
      : 0

  const computedNetTotalPkr =
    unitAdultNet !== null
      ? Math.round(
          Math.max(0, pax.adults) * unitAdultNet +
            Math.max(0, pax.children) * (unitChildNet ?? unitAdultNet) +
            Math.max(0, pax.infants) * unitInfantNet
        )
      : null

  return {
    vendorExternalRefSnapshot: safeSlice(
      ticket.vendorExternalRef ?? syncRow?.vendorExternalRef ?? null,
      160
    ),
    rawOptionRefSnapshot: safeSlice(ticket.ticketCode, 200),
    upstreamSourceSnapshot: safeSlice(
      ticket.upstreamSource ?? syncRow?.upstreamSource ?? null,
      64
    ),
    computedNetTotalPkr,
  }
}

/**
 * Updates direct booking financials & status on `applications` (`OD-12`),
 * enforces `super_admin`-only wholesale net cost / margin / internal notes guards (`T-061`),
 * recalculates `paymentStatus` against verified `application_payments` ledger rows,
 * atomically reserves/releases seats (`group_departures` & `group_tickets`),
 * and writes an immutable `audit_logs` record.
 */
export async function saveDirectBookingPricingAction(rawInput: unknown) {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: "Invalid booking pricing payload.",
    }
  }

  const parsed = saveDirectBookingPricingSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid direct booking pricing values.",
    }
  }

  const input = parsed.data
  const allowZeroDeposit =
    "allowZeroDeposit" in rawInput &&
    (rawInput as { allowZeroDeposit?: unknown }).allowZeroDeposit === true
  const requestedTargetStatus = input.targetStatus as
    ExtendedApplicationStatus | undefined

  try {
    const txOutcome = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, source::text AS source, status::text AS status, adults, children, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, commission_pkr, supplier_pnr, customer_price_notes, internal_admin_notes, group_package_id, group_departure_id, group_ticket_id, quote_sent_at, approved_at, voucher_token, inquiry_snapshot_json FROM applications WHERE id = ${input.applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            source: string
            status: ExtendedApplicationStatus
            adults: number
            children: number
            infants: number
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id: string | null
            supplier_net_cost_pkr: number
            commission_pkr: number
            supplier_pnr: string | null
            customer_price_notes: string | null
            internal_admin_notes: string | null
            group_package_id: string | null
            group_departure_id: string | null
            group_ticket_id: string | null
            quote_sent_at: Date | string | null
            approved_at: Date | string | null
            voucher_token: string | null
            inquiry_snapshot_json?: unknown
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application dossier not found.",
        }
      }

      const prevAgreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      const agreedTotalPkr = Math.max(0, Math.floor(input.agreedTotalPkr))
      const rawDepositRequired = Math.max(
        0,
        Math.floor(input.depositRequiredPkr ?? 0)
      )
      const depositRequiredPkr =
        agreedTotalPkr > 0 &&
        prevAgreedTotalPkr === 0 &&
        rawDepositRequired === 0 &&
        !allowZeroDeposit
          ? computeDefaultDepositRequiredPkr(agreedTotalPkr)
          : rawDepositRequired

      const ledger = await queryApplicationLedgerSummaryTx(
        tx,
        input.applicationId
      )

      if (agreedTotalPkr < ledger.netVerifiedPaidPkr && !isSuperAdmin) {
        return {
          success: false as const,
          code: "OVERPAID_REPRICING_FORBIDDEN" as const,
          error:
            "Super Admin approval is required to lower the agreed total below verified payments.",
        }
      }

      const effectiveSupplierId = isSuperAdmin
        ? input.supplierId?.trim() || null
        : appRow.supplier_id
      const effectiveNetCostPkr = isSuperAdmin
        ? Math.max(0, Math.floor(input.supplierNetCostPkr ?? 0))
        : Math.max(0, Math.floor(Number(appRow.supplier_net_cost_pkr ?? 0)))
      const effectiveInternalNotes = isSuperAdmin
        ? (input.internalAdminNotes ?? "").trim() || null
        : appRow.internal_admin_notes

      if (effectiveNetCostPkr > 0 && agreedTotalPkr < effectiveNetCostPkr) {
        if (!isSuperAdmin || !input.allowBelowNetCost) {
          return {
            success: false as const,
            code: "BELOW_NET_COST_FORBIDDEN" as const,
            error:
              "Selling below supplier net cost requires super_admin authorization with explicit allowBelowNetCost override.",
          }
        }
      }

      const prevStatus = appRow.status
      const nextStatus: ExtendedApplicationStatus =
        requestedTargetStatus ?? prevStatus

      if (!canTransitionStatus(prevStatus, nextStatus)) {
        return {
          success: false as const,
          code: "INVALID_STATUS_TRANSITION" as const,
          error: `Transition from "${prevStatus}" to "${nextStatus}" is not permitted.`,
        }
      }

      if (
        (nextStatus === "quoted" || nextStatus === "approved") &&
        agreedTotalPkr <= 0
      ) {
        return {
          success: false as const,
          code: "ZERO_TOTAL_FORBIDDEN" as const,
          error: `Cannot mark application as "${nextStatus}" with PKR 0 agreed total.`,
        }
      }

      if (
        (nextStatus === "cancelled" || nextStatus === "rejected") &&
        ledger.netVerifiedPaidPkr > 0 &&
        !isSuperAdmin
      ) {
        return {
          success: false as const,
          code: "PAID_CANCELLATION_REQUIRES_SUPER_ADMIN" as const,
          error:
            "Super Admin approval is required to cancel or reject a booking with verified payments.",
        }
      }

      const activeSupplierPnrForCancel = (appRow.supplier_pnr ?? "").trim()
      if (
        prevStatus !== nextStatus &&
        (nextStatus === "cancelled" || nextStatus === "rejected") &&
        activeSupplierPnrForCancel.length > 0 &&
        !input.confirmActiveSupplierPnrCancel
      ) {
        return {
          success: false as const,
          code: "ACTIVE_SUPPLIER_PNR_CANCELLATION_CONFIRMATION_REQUIRED" as const,
          error:
            "This booking has an active supplier PNR on file. Confirm upstream vendor cancellation/voiding before cancelling this dossier.",
          hasActiveSupplierPnr: true as const,
          ...(isSuperAdmin
            ? { activeSupplierPnr: activeSupplierPnrForCancel }
            : {}),
        }
      }

      const commissionPkr =
        effectiveNetCostPkr > 0
          ? Math.max(0, agreedTotalPkr - effectiveNetCostPkr)
          : 0

      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: nextStatus,
        agreedTotalPkr,
        depositRequiredPkr,
        ledger,
        existingVoucherToken: appRow.voucher_token,
      })

      const now = new Date()
      const seatsCount = Math.max(
        0,
        Math.floor(appRow.adults) + Math.floor(appRow.children)
      )

      let approvedDrift: ApplicationVendorDriftReport | null = null
      if (prevStatus !== "approved" && nextStatus === "approved") {
        approvedDrift = await evaluateApplicationVendorDrift(
          tx,
          input.applicationId,
          { now }
        )
        if (approvedDrift.requiresConfirmation) {
          if (!isSuperAdmin) {
            return {
              success: false as const,
              code: "VENDOR_DRIFT_CONFIRMATION_REQUIRED" as const,
              error:
                "Live vendor drift detected. Super Admin review and confirmation is required before approval.",
              drift: undefined,
            }
          }
          if (!input.confirmVendorDrift) {
            return {
              success: false as const,
              code: "VENDOR_DRIFT_CONFIRMATION_REQUIRED" as const,
              error:
                "Live vendor drift detected since inquiry capture. Review drift details and confirm to approve.",
              drift: approvedDrift,
            }
          }
        }
      }

      const inventoryCheck = await adjustSeatInventoryOnTransitionTx(tx, {
        groupPackageId: appRow.group_package_id,
        groupDepartureId: appRow.group_departure_id,
        groupTicketId: appRow.group_ticket_id,
        seatsCount,
        prevStatus,
        nextStatus,
        now,
      })

      if (!inventoryCheck.ok) {
        return {
          success: false as const,
          code: inventoryCheck.code,
          error: inventoryCheck.error,
        }
      }

      const cleanCustomerNotes = (input.customerPriceNotes ?? "").trim() || null
      const effectiveSupplierPnr =
        isSuperAdmin && input.supplierPnr !== undefined
          ? (input.supplierPnr ?? "").trim() || null
          : appRow.supplier_pnr
      const isReissuedQuote =
        nextStatus === "quoted" &&
        (prevStatus !== "quoted" ||
          agreedTotalPkr !== Number(appRow.agreed_total_pkr ?? 0))

      await tx
        .update(schema.applications)
        .set({
          agreedTotalPkr,
          depositRequiredPkr,
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          supplierId: effectiveSupplierId,
          supplierNetCostPkr: effectiveNetCostPkr,
          commissionPkr,
          ...(isSuperAdmin && input.supplierPnr !== undefined
            ? { supplierPnr: effectiveSupplierPnr }
            : {}),
          customerPriceNotes: cleanCustomerNotes,
          internalAdminNotes: effectiveInternalNotes,
          status: nextStatus as unknown as DrizzleAppStatusInsert,
          voucherToken: derivedState.voucherToken,
          ...(nextStatus === "quoted" || nextStatus === "approved"
            ? {
                quoteSentAt:
                  isReissuedQuote || !appRow.quote_sent_at
                    ? now
                    : new Date(appRow.quote_sent_at),
              }
            : {}),
          ...(nextStatus === "approved" && prevStatus !== "approved"
            ? { approvedAt: now }
            : {}),
          ...(nextStatus === "approved" ||
          nextStatus === "rejected" ||
          nextStatus === "cancelled"
            ? { decisionAt: now }
            : {}),
          ...(nextStatus === "pending_quote" || isReissuedQuote
            ? { decisionAt: null, approvedAt: null }
            : {}),
          updatedAt: now,
        })
        .where(eq(schema.applications.id, input.applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.pricing.save",
          entityType: "application",
          entityId: input.applicationId,
          before: {
            status: prevStatus,
            agreedTotalPkr: Number(appRow.agreed_total_pkr ?? 0),
            depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
            amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
            paymentStatus: appRow.payment_status,
            supplierId: appRow.supplier_id,
            supplierNetCostPkr: Number(appRow.supplier_net_cost_pkr ?? 0),
            commissionPkr: Number(appRow.commission_pkr ?? 0),
            supplierPnr: appRow.supplier_pnr,
          },
          after: {
            status: nextStatus,
            agreedTotalPkr,
            depositRequiredPkr,
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
            supplierId: effectiveSupplierId,
            supplierNetCostPkr: effectiveNetCostPkr,
            commissionPkr,
            supplierPnr: effectiveSupplierPnr,
            ...(approvedDrift?.requiresConfirmation
              ? {
                  confirmVendorDrift: true,
                  driftIssues: approvedDrift.issues,
                }
              : {}),
          },
        },
        tx
      )

      const supplierVoucherGate = await resolveSupplierVoucherGateTx(tx, {
        supplierId: effectiveSupplierId,
        rawSnapshot: appRow.inquiry_snapshot_json,
        supplierPnr: effectiveSupplierPnr,
      })

      const portalUnlock = await ensureApplicationDocumentPortalUnlockedTx(
        tx,
        input.applicationId
      )

      return {
        success: true as const,
        agreedTotalPkr,
        depositRequiredPkr,
        amountPaidPkr: derivedState.amountPaidPkr,
        overpaidPkr: derivedState.overpaidPkr,
        paymentStatus: derivedState.paymentStatus,
        status: nextStatus,
        ...(isSuperAdmin
          ? {
              supplierId: effectiveSupplierId,
              supplierNetCostPkr: effectiveNetCostPkr,
              commissionPkr,
            }
          : {}),
        voucherToken: derivedState.voucherUnlocked
          ? derivedState.voucherToken
          : null,
        voucherHeldForIssuance: supplierVoucherGate.voucherHeldForIssuance,
        portalUnlock,
        emailContext: {
          prevStatus,
          prevVoucherToken: appRow.voucher_token ?? null,
          referenceNumber: appRow.reference_number,
          customerName: appRow.customer_name,
          customerEmail: appRow.customer_email,
        },
      }
    })

    if (!txOutcome.success) {
      return txOutcome
    }

    await dispatchPortalUnlockedEmailNonFatal(txOutcome.portalUnlock)

    const {
      prevStatus,
      prevVoucherToken,
      referenceNumber,
      customerName,
      customerEmail,
    } = txOutcome.emailContext

    if (
      prevStatus !== "quoted" &&
      txOutcome.status === "quoted" &&
      txOutcome.agreedTotalPkr > 0
    ) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "quoted",
        agreedTotalPkr: txOutcome.agreedTotalPkr,
      })
    }

    if (prevStatus !== "approved" && txOutcome.status === "approved") {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "approved",
        agreedTotalPkr: txOutcome.agreedTotalPkr,
        amountPaidPkr: txOutcome.amountPaidPkr,
      })
    }

    if (
      !prevVoucherToken &&
      txOutcome.voucherToken &&
      !txOutcome.voucherHeldForIssuance
    ) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "voucher_unlocked",
        agreedTotalPkr: txOutcome.agreedTotalPkr,
        amountPaidPkr: txOutcome.amountPaidPkr,
        voucherToken: txOutcome.voucherToken,
      })
    }

    if (prevStatus !== "cancelled" && txOutcome.status === "cancelled") {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "cancelled",
      })
    }

    revalidateDeskAndApplicationPaths(
      input.applicationId,
      txOutcome.portalUnlock.portalPath
    )
    const {
      portalUnlock: _unusedPortalUnlock,
      emailContext: _unusedEmailContext,
      ...result
    } = txOutcome
    void _unusedPortalUnlock
    void _unusedEmailContext
    return result
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Unexpected error while saving booking pricing.",
    }
  }
}

/**
 * Transitions an application's status atomically (`SELECT ... FOR UPDATE`),
 * enforcing allowed state transitions, reserving `adults + children` seats on
 * `approved` across `group_departures` AND `group_tickets`, and releasing seats once on
 * `approved -> cancelled | rejected` (`T-022`, `CONST-DOM-07`).
 */
export async function updateApplicationStatus(rawInput: unknown) {
  const session = await requireAdmin()

  const parsed = applicationStatusUpdateSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: parsed.error.issues[0]?.message || "Invalid status update input.",
    }
  }

  const reason =
    rawInput &&
    typeof rawInput === "object" &&
    "reason" in rawInput &&
    typeof (rawInput as { reason?: unknown }).reason === "string"
      ? (rawInput as { reason: string }).reason.trim().slice(0, 500)
      : undefined

  const {
    applicationId,
    assignedStaffUserId,
    confirmVendorDrift,
    confirmActiveSupplierPnrCancel,
  } = parsed.data
  const isSuperAdmin = session.user.role === "super_admin"
  const targetStatus = parsed.data
    .status as unknown as ExtendedApplicationStatus

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, adults, children, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_pnr, inquiry_snapshot_json, group_package_id, group_departure_id, group_ticket_id, quote_sent_at, approved_at, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            status: ExtendedApplicationStatus
            adults: number
            children: number
            infants: number
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id?: string | null
            supplier_pnr?: string | null
            inquiry_snapshot_json?: unknown
            group_package_id: string | null
            group_departure_id: string | null
            group_ticket_id: string | null
            quote_sent_at: Date | string | null
            approved_at: Date | string | null
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      const prevStatus = appRow.status
      if (!canTransitionStatus(prevStatus, targetStatus)) {
        return {
          success: false as const,
          code: "INVALID_STATUS_TRANSITION" as const,
          error: `Transition from "${prevStatus}" to "${targetStatus}" is not permitted.`,
        }
      }

      const agreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      if (targetStatus === "approved" && agreedTotalPkr <= 0) {
        return {
          success: false as const,
          code: "QUOTE_REQUIRED" as const,
          error:
            "Cannot approve booking without a positive agreed PKR total on file.",
        }
      }

      if (targetStatus === "quoted" && agreedTotalPkr <= 0) {
        return {
          success: false as const,
          code: "QUOTE_REQUIRED" as const,
          error:
            "Cannot mark application as quoted before saving a positive agreed PKR total.",
        }
      }

      const ledger = await queryApplicationLedgerSummaryTx(tx, applicationId)

      if (
        (targetStatus === "cancelled" || targetStatus === "rejected") &&
        ledger.netVerifiedPaidPkr > 0 &&
        session.user.role !== "super_admin"
      ) {
        return {
          success: false as const,
          code: "PAID_CANCELLATION_REQUIRES_SUPER_ADMIN" as const,
          error:
            "Super Admin approval is required to cancel or reject a booking with verified payments.",
        }
      }

      const activeSupplierPnrForCancel = (appRow.supplier_pnr ?? "").trim()
      if (
        prevStatus !== targetStatus &&
        (targetStatus === "cancelled" || targetStatus === "rejected") &&
        activeSupplierPnrForCancel.length > 0 &&
        !confirmActiveSupplierPnrCancel
      ) {
        return {
          success: false as const,
          code: "ACTIVE_SUPPLIER_PNR_CANCELLATION_CONFIRMATION_REQUIRED" as const,
          error:
            "This booking has an active supplier PNR on file. Confirm upstream vendor cancellation/voiding before cancelling this dossier.",
          hasActiveSupplierPnr: true as const,
          ...(isSuperAdmin
            ? { activeSupplierPnr: activeSupplierPnrForCancel }
            : {}),
        }
      }

      const now = new Date()
      const seatsCount = Math.max(
        0,
        Math.floor(appRow.adults) + Math.floor(appRow.children)
      )

      let approvedDrift: ApplicationVendorDriftReport | null = null
      if (prevStatus !== "approved" && targetStatus === "approved") {
        approvedDrift = await evaluateApplicationVendorDrift(
          tx,
          applicationId,
          { now }
        )
        if (approvedDrift.requiresConfirmation) {
          if (!isSuperAdmin) {
            return {
              success: false as const,
              code: "VENDOR_DRIFT_CONFIRMATION_REQUIRED" as const,
              error:
                "Live vendor drift detected. Super Admin review and confirmation is required before approval.",
              drift: undefined,
            }
          }
          if (!confirmVendorDrift) {
            return {
              success: false as const,
              code: "VENDOR_DRIFT_CONFIRMATION_REQUIRED" as const,
              error:
                "Live vendor drift detected since inquiry capture. Review drift details and confirm to approve.",
              drift: approvedDrift,
            }
          }
        }
      }

      const inventoryCheck = await adjustSeatInventoryOnTransitionTx(tx, {
        groupPackageId: appRow.group_package_id,
        groupDepartureId: appRow.group_departure_id,
        groupTicketId: appRow.group_ticket_id,
        seatsCount,
        prevStatus,
        nextStatus: targetStatus,
        now,
      })

      if (!inventoryCheck.ok) {
        return {
          success: false as const,
          code: inventoryCheck.code,
          error: inventoryCheck.error,
        }
      }

      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: targetStatus,
        agreedTotalPkr,
        depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
        ledger,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          status: targetStatus as unknown as DrizzleAppStatusInsert,
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          voucherToken: derivedState.voucherToken,
          ...(assignedStaffUserId !== undefined
            ? { assignedStaffUserId: assignedStaffUserId || null }
            : {}),
          ...(targetStatus === "quoted"
            ? {
                quoteSentAt:
                  prevStatus !== "quoted" || !appRow.quote_sent_at
                    ? now
                    : new Date(appRow.quote_sent_at),
              }
            : {}),
          ...(targetStatus === "approved" && prevStatus !== "approved"
            ? { approvedAt: now }
            : {}),
          ...(targetStatus === "approved" ||
          targetStatus === "rejected" ||
          targetStatus === "cancelled"
            ? { decisionAt: now }
            : {}),
          ...(targetStatus === "pending_quote" ||
          (targetStatus === "quoted" && prevStatus !== "quoted")
            ? { decisionAt: null, approvedAt: null }
            : {}),
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.status.update",
          entityType: "application",
          entityId: applicationId,
          before: {
            status: prevStatus,
            amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
            paymentStatus: appRow.payment_status,
          },
          after: {
            status: targetStatus,
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
            reason: reason ?? null,
            ...(approvedDrift?.requiresConfirmation
              ? {
                  confirmVendorDrift: true,
                  driftIssues: approvedDrift.issues,
                }
              : {}),
          },
        },
        tx
      )

      const supplierVoucherGate = await resolveSupplierVoucherGateTx(tx, {
        supplierId: appRow.supplier_id ?? null,
        rawSnapshot: appRow.inquiry_snapshot_json,
        supplierPnr: appRow.supplier_pnr,
      })

      const portalUnlock = await ensureApplicationDocumentPortalUnlockedTx(
        tx,
        applicationId
      )

      return {
        success: true as const,
        status: targetStatus,
        amountPaidPkr: derivedState.amountPaidPkr,
        paymentStatus: derivedState.paymentStatus,
        portalUnlock,
        emailContext: {
          prevStatus,
          prevVoucherToken: appRow.voucher_token ?? null,
          voucherToken:
            derivedState.voucherUnlocked &&
            !supplierVoucherGate.voucherHeldForIssuance
              ? derivedState.voucherToken
              : null,
          agreedTotalPkr,
          referenceNumber: appRow.reference_number,
          customerName: appRow.customer_name,
          customerEmail: appRow.customer_email,
        },
      }
    })

    if (!txRes.success) {
      return txRes
    }

    await dispatchPortalUnlockedEmailNonFatal(txRes.portalUnlock)

    const {
      prevStatus,
      prevVoucherToken,
      voucherToken,
      agreedTotalPkr,
      referenceNumber,
      customerName,
      customerEmail,
    } = txRes.emailContext

    if (
      prevStatus !== "quoted" &&
      txRes.status === "quoted" &&
      agreedTotalPkr > 0
    ) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "quoted",
        agreedTotalPkr,
      })
    }

    if (prevStatus !== "approved" && txRes.status === "approved") {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "approved",
        agreedTotalPkr,
        amountPaidPkr: txRes.amountPaidPkr,
      })
    }

    if (!prevVoucherToken && voucherToken) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "voucher_unlocked",
        agreedTotalPkr,
        amountPaidPkr: txRes.amountPaidPkr,
        voucherToken,
      })
    }

    if (prevStatus !== "cancelled" && txRes.status === "cancelled") {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail,
        customerName,
        referenceNumber,
        event: "cancelled",
        reason: reason ?? null,
      })
    }

    revalidateDeskAndApplicationPaths(
      applicationId,
      txRes.portalUnlock.portalPath
    )
    return {
      success: true as const,
      status: txRes.status,
    }
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update application status.",
    }
  }
}

/**
 * Records a verified manual payment directly against `applications.id` in the append-only
 * `application_payments` ledger (`OD-03`, `OD-12`), enforces private `receipts/` proof prefix,
 * prevents overpayment, and updates `applications.amountPaidPkr` + `applications.paymentStatus`.
 */
export async function recordApplicationPaymentAction(rawInput: unknown) {
  const session = await requireAdmin()

  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: "Invalid payment record input.",
    }
  }

  const rawObj = rawInput as Record<string, unknown>
  const parsed = recordApplicationPaymentSchema.safeParse(rawObj)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: parsed.error.issues[0]?.message || "Invalid payment record input.",
    }
  }

  const {
    applicationId,
    amountPkr,
    paymentMethod,
    bankReference,
    receiptR2Key: rawReceiptKey,
    notes,
  } = parsed.data

  if (
    paymentMethod !== "cash_lahore_hq" &&
    (!rawReceiptKey || rawReceiptKey.trim().length === 0)
  ) {
    return {
      success: false as const,
      code: "RECEIPT_REQUIRED_FOR_NON_CASH" as const,
      error:
        "Payment proof receipt upload is required for all non-cash payment methods.",
    }
  }

  const receiptCheck = await verifyOptionalReceiptKey(
    rawReceiptKey,
    "Payment proof receipt"
  )
  if (!receiptCheck.ok) {
    return {
      success: false as const,
      code: receiptCheck.code,
      error: receiptCheck.error,
    }
  }
  const normalizedReceiptKey = receiptCheck.key
  const autoVerify = session.user.role === "super_admin"

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_pnr, inquiry_snapshot_json, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            status: ExtendedApplicationStatus
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id?: string | null
            supplier_pnr?: string | null
            inquiry_snapshot_json?: unknown
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      if (appRow.status === "cancelled" || appRow.status === "rejected") {
        return {
          success: false as const,
          code: "PAYMENT_ON_CLOSED_BOOKING_FORBIDDEN" as const,
          error:
            "Payments cannot be recorded on cancelled or rejected bookings.",
        }
      }

      const agreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      if (agreedTotalPkr <= 0) {
        return {
          success: false as const,
          code: "QUOTE_REQUIRED" as const,
          error:
            "Cannot record payment before saving a positive agreed PKR booking total.",
        }
      }

      const ledgerBefore = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      if (
        ledgerBefore.netVerifiedPaidPkr +
          ledgerBefore.pendingUnverifiedPkr +
          amountPkr >
        agreedTotalPkr
      ) {
        const remaining = Math.max(
          0,
          agreedTotalPkr -
            ledgerBefore.netVerifiedPaidPkr -
            ledgerBefore.pendingUnverifiedPkr
        )
        return {
          success: false as const,
          code: "OVERPAYMENT_REJECTED" as const,
          error: `Recorded payment (PKR ${amountPkr.toLocaleString()}) exceeds remaining balance due (PKR ${remaining.toLocaleString()}).`,
        }
      }

      const now = new Date()
      const [insertedPayment] = await tx
        .insert(schema.applicationPayments)
        .values({
          applicationId,
          entryType: "payment",
          amountPkr,
          paymentMethod,
          bankReference: bankReference || null,
          receiptR2Key: normalizedReceiptKey,
          notes: notes || null,
          recordedById: session.user.id,
          verifiedById: autoVerify ? session.user.id : null,
          verifiedAt: autoVerify ? now : null,
          createdAt: now,
        })
        .returning({ id: schema.applicationPayments.id })

      const ledgerAfter = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: appRow.status,
        agreedTotalPkr,
        depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
        ledger: ledgerAfter,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          voucherToken: derivedState.voucherToken,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.payment.record",
          entityType: "application_payment",
          entityId: insertedPayment.id,
          before: {
            amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
            paymentStatus: appRow.payment_status,
          },
          after: {
            applicationId,
            paymentAmountPkr: amountPkr,
            verified: autoVerify,
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
            paymentMethod,
            receiptR2Key: normalizedReceiptKey,
          },
        },
        tx
      )

      const supplierVoucherGate = await resolveSupplierVoucherGateTx(tx, {
        supplierId: appRow.supplier_id ?? null,
        rawSnapshot: appRow.inquiry_snapshot_json,
        supplierPnr: appRow.supplier_pnr,
      })

      const portalUnlock = autoVerify
        ? await ensureApplicationDocumentPortalUnlockedTx(tx, applicationId)
        : DISABLED_PORTAL_UNLOCK

      return {
        success: true as const,
        paymentId: insertedPayment.id,
        verified: autoVerify,
        amountPaidPkr: derivedState.amountPaidPkr,
        balanceDuePkr: Math.max(0, agreedTotalPkr - derivedState.amountPaidPkr),
        overpaidPkr: derivedState.overpaidPkr,
        paymentStatus: derivedState.paymentStatus,
        voucherToken: derivedState.voucherUnlocked
          ? derivedState.voucherToken
          : null,
        voucherHeldForIssuance: supplierVoucherGate.voucherHeldForIssuance,
        portalUnlock,
        emailContext: {
          prevVoucherToken: appRow.voucher_token ?? null,
          agreedTotalPkr,
          referenceNumber: appRow.reference_number,
          customerName: appRow.customer_name,
          customerEmail: appRow.customer_email,
        },
      }
    })

    if (!txRes.success) {
      return txRes
    }

    await dispatchPortalUnlockedEmailNonFatal(txRes.portalUnlock)
    if (
      !txRes.emailContext.prevVoucherToken &&
      txRes.voucherToken &&
      !txRes.voucherHeldForIssuance
    ) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail: txRes.emailContext.customerEmail,
        customerName: txRes.emailContext.customerName,
        referenceNumber: txRes.emailContext.referenceNumber,
        event: "voucher_unlocked",
        agreedTotalPkr: txRes.emailContext.agreedTotalPkr,
        amountPaidPkr: txRes.amountPaidPkr,
        voucherToken: txRes.voucherToken,
      })
    }

    revalidateDeskAndApplicationPaths(
      applicationId,
      txRes.portalUnlock.portalPath
    )
    const {
      portalUnlock: _unusedPortalUnlock,
      emailContext: _unusedEmailContext,
      ...paymentResult
    } = txRes
    void _unusedPortalUnlock
    void _unusedEmailContext
    return paymentResult
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to record application payment.",
    }
  }
}

/**
 * Verifies an unverified `application_payments` entry under row lock and updates
 * the application's cumulative `amountPaidPkr` and `paymentStatus` (`OD-12`).
 */
export async function verifyApplicationPaymentAction(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = verifyApplicationPaymentSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid payment verification payload.",
    }
  }

  const { paymentId, applicationId } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_pnr, inquiry_snapshot_json, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            status: ExtendedApplicationStatus
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id?: string | null
            supplier_pnr?: string | null
            inquiry_snapshot_json?: unknown
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      const [paymentRow] = await tx
        .select()
        .from(schema.applicationPayments)
        .where(
          and(
            eq(schema.applicationPayments.id, paymentId),
            eq(schema.applicationPayments.applicationId, applicationId)
          )
        )
        .limit(1)

      if (!paymentRow) {
        return {
          success: false as const,
          code: "PAYMENT_NOT_FOUND" as const,
          error: "Payment ledger entry was not found for this application.",
        }
      }

      if (paymentRow.voidedAt !== null) {
        return {
          success: false as const,
          code: "PAYMENT_VOIDED" as const,
          error: "Cannot verify a voided payment entry.",
        }
      }

      if (paymentRow.entryType !== "payment") {
        return {
          success: false as const,
          code: "INVALID_ENTRY_TYPE" as const,
          error: "Only payment entries can be verified with this action.",
        }
      }

      const agreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      if (agreedTotalPkr <= 0) {
        return {
          success: false as const,
          code: "QUOTE_REQUIRED" as const,
          error:
            "Save a positive agreed PKR booking total before verifying payments.",
        }
      }

      const now = new Date()
      const ledgerBefore = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )

      if (!paymentRow.verifiedAt) {
        const candidateSum =
          ledgerBefore.netVerifiedPaidPkr + paymentRow.amountPkr
        if (candidateSum > agreedTotalPkr) {
          const remaining = Math.max(
            0,
            agreedTotalPkr - ledgerBefore.netVerifiedPaidPkr
          )
          return {
            success: false as const,
            code: "OVERPAYMENT_REJECTED" as const,
            error: `Verifying this payment (PKR ${paymentRow.amountPkr.toLocaleString()}) exceeds remaining balance due (PKR ${remaining.toLocaleString()}).`,
          }
        }

        await tx
          .update(schema.applicationPayments)
          .set({
            verifiedById: session.user.id,
            verifiedAt: now,
          })
          .where(eq(schema.applicationPayments.id, paymentRow.id))
      }

      const ledgerAfter = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: appRow.status,
        agreedTotalPkr,
        depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
        ledger: ledgerAfter,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          voucherToken: derivedState.voucherToken,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.payment.verify",
          entityType: "application_payment",
          entityId: paymentRow.id,
          before: {
            verifiedAt: paymentRow.verifiedAt
              ? paymentRow.verifiedAt.toISOString()
              : null,
            amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
            paymentStatus: appRow.payment_status,
          },
          after: {
            applicationId,
            verifiedAt: (paymentRow.verifiedAt ?? now).toISOString(),
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
          },
        },
        tx
      )

      const supplierVoucherGate = await resolveSupplierVoucherGateTx(tx, {
        supplierId: appRow.supplier_id ?? null,
        rawSnapshot: appRow.inquiry_snapshot_json,
        supplierPnr: appRow.supplier_pnr,
      })

      const portalUnlock = await ensureApplicationDocumentPortalUnlockedTx(
        tx,
        applicationId
      )

      return {
        success: true as const,
        paymentId: paymentRow.id,
        amountPaidPkr: derivedState.amountPaidPkr,
        balanceDuePkr: Math.max(0, agreedTotalPkr - derivedState.amountPaidPkr),
        overpaidPkr: derivedState.overpaidPkr,
        paymentStatus: derivedState.paymentStatus,
        voucherToken: derivedState.voucherUnlocked
          ? derivedState.voucherToken
          : null,
        voucherHeldForIssuance: supplierVoucherGate.voucherHeldForIssuance,
        portalUnlock,
        emailContext: {
          prevVoucherToken: appRow.voucher_token ?? null,
          agreedTotalPkr,
          referenceNumber: appRow.reference_number,
          customerName: appRow.customer_name,
          customerEmail: appRow.customer_email,
        },
      }
    })

    if (!txRes.success) {
      return txRes
    }

    await dispatchPortalUnlockedEmailNonFatal(txRes.portalUnlock)
    if (
      !txRes.emailContext.prevVoucherToken &&
      txRes.voucherToken &&
      !txRes.voucherHeldForIssuance
    ) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail: txRes.emailContext.customerEmail,
        customerName: txRes.emailContext.customerName,
        referenceNumber: txRes.emailContext.referenceNumber,
        event: "voucher_unlocked",
        agreedTotalPkr: txRes.emailContext.agreedTotalPkr,
        amountPaidPkr: txRes.amountPaidPkr,
        voucherToken: txRes.voucherToken,
      })
    }

    revalidateDeskAndApplicationPaths(
      applicationId,
      txRes.portalUnlock.portalPath
    )
    const {
      portalUnlock: _unusedPortalUnlock,
      emailContext: _unusedEmailContext,
      ...verifyResult
    } = txRes
    void _unusedPortalUnlock
    void _unusedEmailContext
    return verifyResult
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to verify application payment.",
    }
  }
}

/**
 * Voids an erroneous `application_payments` row (`super_admin` only), enforces mandatory
 * void reason, protects against negative net verified balance when refunds exist,
 * recomputes `amountPaidPkr` & `paymentStatus`, revokes `voucherToken` if ineligible,
 * and writes an immutable `audit_logs` record (`AUD-04`, `CONST-DOM-08`).
 */
export async function voidApplicationPaymentAction(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = voidApplicationPaymentSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message || "Invalid payment void payload.",
    }
  }

  const { applicationId, paymentId, reason } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            status: ExtendedApplicationStatus
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      const [paymentRow] = await tx
        .select()
        .from(schema.applicationPayments)
        .where(
          and(
            eq(schema.applicationPayments.id, paymentId),
            eq(schema.applicationPayments.applicationId, applicationId)
          )
        )
        .limit(1)

      if (!paymentRow) {
        return {
          success: false as const,
          code: "PAYMENT_NOT_FOUND" as const,
          error: "Payment ledger entry was not found for this application.",
        }
      }

      if (paymentRow.voidedAt !== null) {
        return {
          success: false as const,
          code: "ALREADY_VOIDED" as const,
          error: "This ledger entry has already been voided.",
        }
      }

      const ledgerBefore = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      if (paymentRow.entryType === "payment" && paymentRow.verifiedAt !== null) {
        const remainingVerifiedPayments =
          ledgerBefore.verifiedPaymentsPkr - paymentRow.amountPkr
        if (remainingVerifiedPayments - ledgerBefore.verifiedRefundsPkr < 0) {
          return {
            success: false as const,
            code: "REFUNDS_EXCEED_REMAINING_PAYMENTS" as const,
            error:
              "Refunds exceed remaining verified payments; void the refund entry first.",
          }
        }
      }

      const now = new Date()
      await tx
        .update(schema.applicationPayments)
        .set({
          voidedAt: now,
          voidedById: session.user.id,
          voidReason: reason,
        })
        .where(eq(schema.applicationPayments.id, paymentRow.id))

      const ledgerAfter = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      const agreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: appRow.status,
        agreedTotalPkr,
        depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
        ledger: ledgerAfter,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          voucherToken: derivedState.voucherToken,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.payment.voided",
          entityType: "application_payment",
          entityId: paymentRow.id,
          before: {
            amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
            paymentStatus: appRow.payment_status,
            voidedAt: null,
          },
          after: {
            applicationId,
            entryType: paymentRow.entryType,
            amountPkr: paymentRow.amountPkr,
            voidReason: reason,
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
          },
        },
        tx
      )

      return {
        success: true as const,
        paymentId: paymentRow.id,
        amountPaidPkr: derivedState.amountPaidPkr,
        balanceDuePkr: Math.max(0, agreedTotalPkr - derivedState.amountPaidPkr),
        overpaidPkr: derivedState.overpaidPkr,
        paymentStatus: derivedState.paymentStatus,
        voucherToken: derivedState.voucherUnlocked
          ? derivedState.voucherToken
          : null,
      }
    })

    if (txRes.success) {
      revalidateDeskAndApplicationPaths(applicationId)
    }
    return txRes
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to void application payment entry.",
    }
  }
}

/**
 * Records an immutable refund entry (`entryType: "refund"`, `super_admin` only)
 * up to `netVerifiedPaidPkr`, transitions cancelled/settled bookings to `"refund_pending"`
 * or `"refunded"`, revokes `voucherToken` if ineligible, and writes `audit_logs` (`AUD-04`).
 */
export async function recordApplicationRefundAction(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = recordApplicationRefundSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message || "Invalid refund recording payload.",
    }
  }

  const {
    applicationId,
    amountPkr,
    paymentMethod,
    bankReference,
    receiptR2Key: rawReceiptKey,
    notes,
  } = parsed.data

  const receiptCheck = await verifyOptionalReceiptKey(
    rawReceiptKey,
    "Refund proof receipt"
  )
  if (!receiptCheck.ok) {
    return {
      success: false as const,
      code: receiptCheck.code,
      error: receiptCheck.error,
    }
  }
  const normalizedReceiptKey = receiptCheck.key

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            status: ExtendedApplicationStatus
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      const ledgerBefore = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      if (amountPkr > ledgerBefore.netVerifiedPaidPkr) {
        return {
          success: false as const,
          code: "REFUND_EXCEEDS_PAID" as const,
          error: `Refund amount (PKR ${amountPkr.toLocaleString()}) exceeds net verified paid balance (PKR ${ledgerBefore.netVerifiedPaidPkr.toLocaleString()}).`,
        }
      }

      const now = new Date()
      const [insertedRefund] = await tx
        .insert(schema.applicationPayments)
        .values({
          applicationId,
          entryType: "refund",
          amountPkr,
          paymentMethod,
          bankReference: bankReference?.trim() || null,
          receiptR2Key: normalizedReceiptKey,
          notes,
          recordedById: session.user.id,
          verifiedById: session.user.id,
          verifiedAt: now,
          createdAt: now,
        })
        .returning({ id: schema.applicationPayments.id })

      const ledgerAfter = await queryApplicationLedgerSummaryTx(
        tx,
        applicationId
      )
      const agreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: appRow.status,
        agreedTotalPkr,
        depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
        ledger: ledgerAfter,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          voucherToken: derivedState.voucherToken,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.payment.refunded",
          entityType: "application_payment",
          entityId: insertedRefund.id,
          before: {
            amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
            paymentStatus: appRow.payment_status,
          },
          after: {
            applicationId,
            refundAmountPkr: amountPkr,
            paymentMethod,
            receiptR2Key: normalizedReceiptKey,
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
          },
        },
        tx
      )

      return {
        success: true as const,
        refundId: insertedRefund.id,
        amountPaidPkr: derivedState.amountPaidPkr,
        balanceDuePkr: Math.max(0, agreedTotalPkr - derivedState.amountPaidPkr),
        overpaidPkr: derivedState.overpaidPkr,
        paymentStatus: derivedState.paymentStatus,
        voucherToken: derivedState.voucherUnlocked
          ? derivedState.voucherToken
          : null,
      }
    })

    if (txRes.success) {
      revalidateDeskAndApplicationPaths(applicationId)
    }
    return txRes
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to record application refund.",
    }
  }
}

/**
 * Updates the upstream supplier PNR / booking locator on an application (`super_admin` only, `Spec 0067`).
 */
export async function updateApplicationSupplierPnrAction(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = updateApplicationSupplierPnrSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message || "Invalid supplier PNR payload.",
    }
  }

  const { applicationId } = parsed.data
  const nextPnr = parsed.data.supplierPnr?.trim() || null

  try {
    const txRes = await withTransaction(async (tx) => {
      const [before] = await tx
        .select({
          id: schema.applications.id,
          referenceNumber: schema.applications.referenceNumber,
          customerName: schema.applications.customerName,
          customerEmail: schema.applications.customerEmail,
          status: schema.applications.status,
          paymentStatus: schema.applications.paymentStatus,
          agreedTotalPkr: schema.applications.agreedTotalPkr,
          amountPaidPkr: schema.applications.amountPaidPkr,
          supplierId: schema.applications.supplierId,
          supplierPnr: schema.applications.supplierPnr,
          voucherToken: schema.applications.voucherToken,
          inquirySnapshotJson: schema.applications.inquirySnapshotJson,
        })
        .from(schema.applications)
        .where(eq(schema.applications.id, applicationId))
        .limit(1)

      if (!before) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      const prevGate = await resolveSupplierVoucherGateTx(tx, {
        supplierId: before.supplierId ?? null,
        rawSnapshot: before.inquirySnapshotJson,
        supplierPnr: before.supplierPnr,
      })

      await tx
        .update(schema.applications)
        .set({
          supplierPnr: nextPnr,
          updatedAt: new Date(),
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.supplier_pnr.updated",
          entityType: "application",
          entityId: applicationId,
          before: { supplierPnr: before.supplierPnr },
          after: { supplierPnr: nextPnr },
        },
        tx
      )

      const newlyReleasedPrepaidVoucher =
        prevGate.voucherHeldForIssuance &&
        Boolean(nextPnr) &&
        Boolean(before.voucherToken) &&
        before.status === "approved" &&
        (before.paymentStatus === "deposit_paid" ||
          before.paymentStatus === "paid_in_full")

      return {
        success: true as const,
        applicationId,
        supplierPnr: nextPnr,
        voucherReleased: newlyReleasedPrepaidVoucher,
        emailContext: newlyReleasedPrepaidVoucher
          ? {
              customerEmail: before.customerEmail,
              customerName: before.customerName,
              referenceNumber: before.referenceNumber,
              agreedTotalPkr: Number(before.agreedTotalPkr ?? 0),
              amountPaidPkr: Number(before.amountPaidPkr ?? 0),
              voucherToken: before.voucherToken,
            }
          : null,
      }
    })

    if (txRes.success) {
      if (txRes.emailContext?.voucherToken) {
        await dispatchBookingLifecycleEmailNonFatal({
          customerEmail: txRes.emailContext.customerEmail,
          customerName: txRes.emailContext.customerName,
          referenceNumber: txRes.emailContext.referenceNumber,
          event: "voucher_unlocked",
          agreedTotalPkr: txRes.emailContext.agreedTotalPkr,
          amountPaidPkr: txRes.emailContext.amountPaidPkr,
          voucherToken: txRes.emailContext.voucherToken,
        })
      }
      revalidateDeskAndApplicationPaths(applicationId)
      const { emailContext: _unusedEmailCtx, ...pnrResult } = txRes
      void _unusedEmailCtx
      return pnrResult
    }
    return txRes
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update supplier PNR.",
    }
  }
}

/**
 * Super-Admin explicit override to early-unlock (or re-lock) a prepaid/unheld booking's public
 * QR confirmation voucher prior to upstream `supplierPnr` issuance (`FLOW-14`, `Spec 0069`).
 * Persists `inquirySnapshotJson.voucherOverride` and writes an immutable `audit_logs` record.
 */
export async function setVoucherEarlyUnlockOverrideAction(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = setVoucherEarlyUnlockOverrideSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid voucher early-unlock override payload.",
    }
  }

  const { applicationId, earlyUnlocked, reason } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedRes = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, source::text AS source, status::text AS status, adults, children, children_without_bed, infants, selected_room_type::text AS selected_room_type, agreed_total_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, supplier_pnr, voucher_token, inquiry_snapshot_json FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedRes as unknown as {
          rows?: Array<{
            id: string
            reference_number: string
            customer_name: string
            customer_email: string | null
            source: string
            status: ExtendedApplicationStatus
            adults: number
            children: number
            children_without_bed: number
            infants: number
            selected_room_type: InquirySnapshotPricing["selectedRoomType"]
            agreed_total_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id: string | null
            supplier_net_cost_pkr: number
            supplier_pnr: string | null
            voucher_token: string | null
            inquiry_snapshot_json: unknown
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      const now = new Date()
      const existingSnapshot = parseInquirySnapshotJsonb(
        appRow.inquiry_snapshot_json
      )
      const prevOverride = existingSnapshot?.voucherOverride ?? null
      const voucherOverride: InquirySnapshotVoucherOverride = {
        earlyUnlocked,
        reason,
        overriddenByUserId: session.user.id,
        overriddenAtIso: now.toISOString(),
      }

      const baseSnapshot: InquirySnapshot =
        existingSnapshot ??
        inquirySnapshotSchema.parse({
          schemaVersion: 1,
          capturedAtIso: now.toISOString(),
          bookingKind:
            appRow.source === "group_ticket"
              ? "group_ticket"
              : appRow.source === "group_booking"
                ? "group_package"
                : appRow.source === "hajj_inquiry"
                  ? "hajj_inquiry"
                  : "custom_builder",
          vendor: null,
          flight: null,
          hotels: null,
          pricing: {
            selectedRoomType: appRow.selected_room_type ?? null,
            pax: {
              adults: Math.max(1, Math.round(appRow.adults)),
              childrenWithBed: Math.max(
                0,
                Math.round(appRow.children - appRow.children_without_bed)
              ),
              childrenWithoutBed: Math.max(
                0,
                Math.round(appRow.children_without_bed)
              ),
              infants: Math.max(0, Math.round(appRow.infants)),
            },
            unitRetailPkr: null,
            unitNetPkr: null,
            cwbRetailPkr: null,
            cwbNetPkr: null,
            infantRetailPkr: null,
            infantNetPkr: null,
            totalRetailPkr: Math.max(0, Math.round(appRow.agreed_total_pkr)),
            totalNetPkr:
              appRow.supplier_net_cost_pkr > 0
                ? Math.round(appRow.supplier_net_cost_pkr)
                : null,
          },
          backupVendors: [],
          swapHistory: [],
        })

      const nextSnapshot: InquirySnapshot = {
        ...baseSnapshot,
        voucherOverride,
      }

      await tx
        .update(schema.applications)
        .set({
          inquirySnapshotJson: nextSnapshot,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.voucher_override.updated",
          entityType: "application",
          entityId: applicationId,
          before: { voucherOverride: prevOverride },
          after: { voucherOverride },
        },
        tx
      )

      const newlyReleasedVoucher =
        earlyUnlocked &&
        prevOverride?.earlyUnlocked !== true &&
        !(appRow.supplier_pnr && appRow.supplier_pnr.trim()) &&
        Boolean(appRow.voucher_token) &&
        appRow.status === "approved" &&
        (appRow.payment_status === "deposit_paid" ||
          appRow.payment_status === "paid_in_full")

      return {
        success: true as const,
        applicationId,
        voucherOverride,
        voucherToken: appRow.voucher_token ?? null,
        emailContext: newlyReleasedVoucher
          ? {
              customerEmail: appRow.customer_email,
              customerName: appRow.customer_name,
              referenceNumber: appRow.reference_number,
              agreedTotalPkr: Number(appRow.agreed_total_pkr ?? 0),
              amountPaidPkr: Number(appRow.amount_paid_pkr ?? 0),
              voucherToken: appRow.voucher_token,
            }
          : null,
      }
    })

    if (!txRes.success) {
      return txRes
    }

    if (txRes.emailContext?.voucherToken) {
      await dispatchBookingLifecycleEmailNonFatal({
        customerEmail: txRes.emailContext.customerEmail,
        customerName: txRes.emailContext.customerName,
        referenceNumber: txRes.emailContext.referenceNumber,
        event: "voucher_unlocked",
        agreedTotalPkr: txRes.emailContext.agreedTotalPkr,
        amountPaidPkr: txRes.emailContext.amountPaidPkr,
        voucherToken: txRes.emailContext.voucherToken,
      })
    }

    revalidateDeskAndApplicationPaths(applicationId)
    const { emailContext: _unusedEmailCtx, ...overrideResult } = txRes
    void _unusedEmailCtx
    return overrideResult
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update voucher early-unlock override.",
    }
  }
}

/**
 * Reassigns an unapproved booking (`pending_quote`, `quoted`, `revision_requested`) to an active
 * future departure batch or group ticket allocation without touching reserved seat counts,
 * syncing supplier attribution, snapshot refs, dates, net cost, commission, and `swapHistory[]` (`Spec 0067`).
 */
export async function reassignUnapprovedApplicationInventoryAction(
  rawInput: unknown
) {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  const parsed = reassignUnapprovedApplicationInventorySchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid inventory reassignment payload.",
    }
  }

  const {
    applicationId,
    targetDepartureId,
    targetPackageId,
    targetTicketId,
    targetOptionCode,
    targetRoomType,
    preferredArrivalDate,
    ownFlightDetails,
    updatedAgreedTotalPkr,
    updatedSupplierNetCostPkr,
    reason,
  } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, source::text AS source, status::text AS status, bed_and_seat_count, adults, children, children_without_bed, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, supplier_pnr, departure_city_id, preferred_airline_id, include_flights, total_ksa_days, city_sequence::text AS city_sequence, entry_airport, exit_airport, flight_route_type::text AS flight_route_type, customer_price_notes, group_package_id, group_departure_id, group_ticket_id, selected_room_type::text AS selected_room_type, selected_hotel_option_code, vendor_external_ref_snapshot, raw_option_ref_snapshot, upstream_source_snapshot, inquiry_snapshot_json, ksa_arrival_date::text AS ksa_arrival_date, ksa_departure_date::text AS ksa_departure_date, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            source: string
            status: ExtendedApplicationStatus
            bed_and_seat_count: number
            adults: number
            children: number
            children_without_bed: number
            infants: number
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id: string | null
            supplier_net_cost_pkr: number
            supplier_pnr?: string | null
            departure_city_id: string | null
            preferred_airline_id?: string | null
            include_flights?: boolean
            total_ksa_days?: number | null
            city_sequence?:
              | "makkah_madinah"
              | "madinah_makkah"
              | "makkah_madinah_makkah"
              | "madinah_makkah_madinah"
              | "makkah_madinah_jeddah"
              | "makkah_only"
              | "madinah_only"
              | null
            entry_airport?: string | null
            exit_airport?: string | null
            flight_route_type?: "direct" | "connecting" | null
            customer_price_notes?: string | null
            group_package_id: string | null
            group_departure_id: string | null
            group_ticket_id: string | null
            selected_room_type: InquirySnapshotPricing["selectedRoomType"]
            selected_hotel_option_code: string | null
            vendor_external_ref_snapshot: string | null
            raw_option_ref_snapshot: string | null
            upstream_source_snapshot: string | null
            inquiry_snapshot_json: unknown
            ksa_arrival_date: string | null
            ksa_departure_date: string | null
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      if (
        appRow.status !== "pending_quote" &&
        appRow.status !== "quoted" &&
        appRow.status !== "revision_requested"
      ) {
        return {
          success: false as const,
          code: "INVALID_STATUS_FOR_REASSIGN" as const,
          error:
            "Reassignment is only supported for unapproved bookings (pending_quote, quoted, revision_requested).",
        }
      }

      const ledger = await queryApplicationLedgerSummaryTx(tx, applicationId)
      const prevAgreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      const nextAgreedTotalPkr =
        updatedAgreedTotalPkr !== undefined && updatedAgreedTotalPkr !== null
          ? Math.max(0, Math.floor(updatedAgreedTotalPkr))
          : prevAgreedTotalPkr

      if (
        updatedAgreedTotalPkr !== undefined &&
        updatedAgreedTotalPkr !== null &&
        nextAgreedTotalPkr <= 0
      ) {
        return {
          success: false as const,
          code: "ZERO_TOTAL_FORBIDDEN" as const,
          error: `Cannot set PKR 0 agreed total when reassigning a "${appRow.status}" booking.`,
        }
      }

      if (
        updatedAgreedTotalPkr !== undefined &&
        updatedAgreedTotalPkr !== null &&
        nextAgreedTotalPkr < ledger.netVerifiedPaidPkr &&
        !isSuperAdmin
      ) {
        return {
          success: false as const,
          code: "OVERPAID_REPRICING_FORBIDDEN" as const,
          error:
            "Super Admin approval is required to lower the agreed total below verified payments.",
        }
      }

      const seatsCount = Math.max(
        0,
        Math.floor(
          Number(appRow.bed_and_seat_count ?? appRow.adults + appRow.children)
        )
      )
      const pax = {
        adults: Math.max(1, Math.floor(Number(appRow.adults ?? 1))),
        children: Math.max(0, Math.floor(Number(appRow.children ?? 0))),
        childrenWithBed: Math.max(
          0,
          Math.floor(
            Number(appRow.children ?? 0) -
              Number(appRow.children_without_bed ?? 0)
          )
        ),
        childrenWithoutBed: Math.max(
          0,
          Math.floor(Number(appRow.children_without_bed ?? 0))
        ),
        infants: Math.max(0, Math.floor(Number(appRow.infants ?? 0))),
      }
      const prevSupplierNetCostPkr = Math.max(
        0,
        Math.floor(Number(appRow.supplier_net_cost_pkr ?? 0))
      )
      const now = new Date()
      const todayPkt = getPktTodayIso(now)
      const prevSnapshot = parseInquirySnapshotJsonb(
        appRow.inquiry_snapshot_json
      )
      const prevSwapHistory = prevSnapshot?.swapHistory ?? []
      const cleanPreferredArrivalDate =
        typeof preferredArrivalDate === "string" &&
        preferredArrivalDate.trim().length > 0
          ? preferredArrivalDate.trim()
          : (prevSnapshot?.landOnly?.preferredArrivalDate ?? null)
      const cleanOwnFlightDetails =
        ownFlightDetails !== undefined
          ? (ownFlightDetails ?? "").trim().slice(0, 300) || null
          : (prevSnapshot?.landOnly?.ownFlightDetails ?? null)

      let nextGroupDepartureId = appRow.group_departure_id
      let nextGroupPackageId = appRow.group_package_id
      let nextGroupTicketId = appRow.group_ticket_id
      let nextSupplierId = appRow.supplier_id
      let nextDepartureCityId = appRow.departure_city_id
      let nextPreferredAirlineId = appRow.preferred_airline_id ?? null
      let nextIncludeFlights = appRow.include_flights ?? true
      let nextTotalKsaDays = appRow.total_ksa_days ?? null
      let nextCitySequence = appRow.city_sequence ?? null
      let nextEntryAirport = appRow.entry_airport ?? null
      let nextExitAirport = appRow.exit_airport ?? null
      let nextFlightRouteType = appRow.flight_route_type ?? null
      let nextCustomerPriceNotes = appRow.customer_price_notes ?? null
      let nextKsaArrivalDate = appRow.ksa_arrival_date
      let nextKsaDepartureDate = appRow.ksa_departure_date
      let nextSelectedRoomType =
        targetRoomType ?? appRow.selected_room_type ?? null
      let nextSelectedHotelOptionCode = appRow.selected_hotel_option_code
      let nextVendorExternalRefSnapshot = appRow.vendor_external_ref_snapshot
      let nextRawOptionRefSnapshot = appRow.raw_option_ref_snapshot
      let nextUpstreamSourceSnapshot = appRow.upstream_source_snapshot
      let nextSupplierNetCostPkr = prevSupplierNetCostPkr
      let resolvedPackageMode: "with_flight" | "land_only" | null = null
      let fullCapturedSnapshot: InquirySnapshot | null = null

      if (targetDepartureId || targetPackageId) {
        if (appRow.group_ticket_id || appRow.source === "group_ticket") {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot reassign a standalone group ticket booking onto a group Umrah package.",
          }
        }

        let targetDepRow: typeof schema.groupDepartures.$inferSelect | null =
          null
        let resolvedTargetPkgId: string

        if (targetDepartureId) {
          const depRes = await tx.execute(
            sql`SELECT id, package_id, departure_date::text AS departure_date, total_seats, booked_seats, status::text AS status FROM group_departures WHERE id = ${targetDepartureId} FOR UPDATE`
          )
          const lockedDep = (
            depRes as unknown as {
              rows?: Array<{
                id: string
                package_id: string
                departure_date: string
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
              }>
            }
          ).rows?.[0]

          if (!lockedDep) {
            return {
              success: false as const,
              code: "BATCH_NOT_FOUND" as const,
              error: "Target group departure batch not found.",
            }
          }
          if (lockedDep.status === "closed") {
            return {
              success: false as const,
              code: "BATCH_CLOSED" as const,
              error: "Target departure batch is closed.",
            }
          }
          if (lockedDep.departure_date < todayPkt) {
            return {
              success: false as const,
              code: "BATCH_EXPIRED" as const,
              error: "Target departure batch date has already passed.",
            }
          }
          if (lockedDep.total_seats - lockedDep.booked_seats < seatsCount) {
            const remaining = Math.max(
              0,
              lockedDep.total_seats - lockedDep.booked_seats
            )
            return {
              success: false as const,
              code: "INSUFFICIENT_SEATS" as const,
              error: `Target departure batch only has ${remaining} seats left (${seatsCount} required).`,
            }
          }

          const [fullDep] = await tx
            .select()
            .from(schema.groupDepartures)
            .where(eq(schema.groupDepartures.id, lockedDep.id))
            .limit(1)
          if (!fullDep) {
            return {
              success: false as const,
              code: "BATCH_NOT_FOUND" as const,
              error: "Target group departure batch not found.",
            }
          }
          targetDepRow = fullDep
          resolvedTargetPkgId = fullDep.packageId
        } else {
          resolvedTargetPkgId = targetPackageId!
        }

        const [targetPkg] = await tx
          .select()
          .from(schema.groupPackages)
          .where(eq(schema.groupPackages.id, resolvedTargetPkgId))
          .limit(1)

        if (!targetPkg || !targetPkg.isActive) {
          return {
            success: false as const,
            code: "PACKAGE_INACTIVE" as const,
            error:
              "Target departure batch or package belongs to an inactive group package.",
          }
        }
        if (targetPackageId && targetPkg.packageMode !== "land_only") {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Flight-included Umrah packages require a specific departure batch (targetDepartureId). Select a Land-Only package or pick a departure batch.",
          }
        }

        nextSupplierId = targetPkg.supplierId ?? null
        if (
          (nextSupplierId !== appRow.supplier_id ||
            (updatedSupplierNetCostPkr !== undefined &&
              updatedSupplierNetCostPkr !== null)) &&
          !isSuperAdmin
        ) {
          return {
            success: false as const,
            code: "FORBIDDEN" as const,
            error:
              "Super Admin authorization is required to change suppliers or override supplier net cost.",
          }
        }

        const effectiveOptionCode =
          targetOptionCode !== undefined
            ? targetOptionCode?.trim() || null
            : targetPkg.id === appRow.group_package_id
              ? appRow.selected_hotel_option_code
              : null
        const effectiveRoomType = (targetRoomType ??
          appRow.selected_room_type ??
          "quad") as "sharing" | "quint" | "quad" | "triple" | "double"
        const isLandOnlyTarget =
          targetPkg.packageMode === "land_only" || !targetDepRow
        const landOnlyArrival = isLandOnlyTarget
          ? cleanPreferredArrivalDate
          : null
        const landOnlyDeparture =
          isLandOnlyTarget && landOnlyArrival
            ? addDaysToIsoDate(
                landOnlyArrival,
                Math.max(1, targetPkg.durationDays - 1)
              )
            : null

        const compat = await resolveTargetPackageOptionAndCompatibilityTx(tx, {
          targetPkg,
          targetDep: targetDepRow,
          roomType: effectiveRoomType,
          roomTypeChanged: Boolean(
            targetRoomType && targetRoomType !== appRow.selected_room_type
          ),
          optionCode: effectiveOptionCode,
          landOnlyArrivalDate: landOnlyArrival,
          pax,
        })
        if (!compat.ok) {
          return {
            success: false as const,
            code: compat.code,
            error: compat.error,
          }
        }

        resolvedPackageMode = isLandOnlyTarget ? "land_only" : "with_flight"
        nextGroupDepartureId = isLandOnlyTarget
          ? null
          : (targetDepRow?.id ?? null)
        nextGroupPackageId = targetPkg.id
        nextGroupTicketId = null
        nextDepartureCityId = isLandOnlyTarget
          ? null
          : (targetDepRow?.departureCityId ?? null)
        nextPreferredAirlineId = isLandOnlyTarget
          ? null
          : (targetPkg.airlineId ?? null)
        nextIncludeFlights = !isLandOnlyTarget
        nextKsaArrivalDate = isLandOnlyTarget
          ? landOnlyArrival
          : (targetDepRow?.departureDate ?? null)
        nextKsaDepartureDate = isLandOnlyTarget
          ? landOnlyDeparture
          : (targetDepRow?.returnDate ?? null)
        nextTotalKsaDays = compat.totalKsaDays
        nextCitySequence = compat.citySequence
        nextEntryAirport = compat.entryAirport
        nextExitAirport = compat.exitAirport
        nextFlightRouteType = compat.flightRouteType
        nextCustomerPriceNotes = compat.customerPriceNotes
        nextSelectedRoomType = compat.selectedRoomType
        nextSelectedHotelOptionCode = compat.selectedHotelOptionCode
        nextVendorExternalRefSnapshot = compat.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = compat.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = compat.upstreamSourceSnapshot
        nextSupplierNetCostPkr =
          updatedSupplierNetCostPkr !== undefined &&
          updatedSupplierNetCostPkr !== null
            ? Math.max(0, Math.floor(updatedSupplierNetCostPkr))
            : (compat.computedNetTotalPkr ?? prevSupplierNetCostPkr)

        const swapEventForPkg: InquirySnapshotSwapEvent = {
          swappedAtIso: now.toISOString(),
          swappedByUserId: session.user.id,
          reason: reason?.trim() || "Unapproved inventory reassignment",
          previousSupplierId: appRow.supplier_id,
          nextSupplierId,
          previousPackageId: appRow.group_package_id,
          nextPackageId: nextGroupPackageId,
          previousDepartureId: appRow.group_departure_id,
          nextDepartureId: nextGroupDepartureId,
          previousTicketId: appRow.group_ticket_id,
          nextTicketId: null,
          previousOptionCode:
            appRow.raw_option_ref_snapshot ?? appRow.selected_hotel_option_code,
          nextOptionCode:
            nextRawOptionRefSnapshot ?? nextSelectedHotelOptionCode,
          previousNetPkr: prevSupplierNetCostPkr,
          nextNetPkr: nextSupplierNetCostPkr,
        }

        const capturedPkgBundle = await captureGroupPackageSnapshotTx(tx, {
          packageRow: targetPkg,
          departureRow: isLandOnlyTarget ? null : targetDepRow,
          supplierId: targetPkg.supplierId ?? null,
          airlineId: isLandOnlyTarget ? null : (targetPkg.airlineId ?? null),
          departureCityId: isLandOnlyTarget
            ? null
            : (targetDepRow?.departureCityId ?? null),
          optionCode: compat.selectedHotelOptionCode,
          fallbackMakkahHotelName: compat.makkahHotelName,
          fallbackMadinahHotelName: compat.madinahHotelName,
          fallbackMakkahNights: compat.makkahNights,
          fallbackMadinahNights: compat.madinahNights,
          fallbackBatchCode: isLandOnlyTarget
            ? null
            : (targetDepRow?.batchCode ?? null),
          fallbackOutboundFlightNumber: isLandOnlyTarget
            ? null
            : (targetDepRow?.outboundFlightNumber ?? null),
          fallbackReturnFlightNumber: isLandOnlyTarget
            ? null
            : (targetDepRow?.returnFlightNumber ?? null),
          fallbackDepartureDate: isLandOnlyTarget
            ? null
            : (targetDepRow?.departureDate ?? null),
          fallbackReturnDate: isLandOnlyTarget
            ? null
            : (targetDepRow?.returnDate ?? null),
          includesVisa: targetPkg.includesVisa,
          includesTransport: targetPkg.includesTransport,
          includesZiyarat: targetPkg.includesZiyarat,
          landOnly: isLandOnlyTarget
            ? {
                preferredArrivalDate: landOnlyArrival,
                calculatedDepartureDate: landOnlyDeparture,
                ownFlightDetails: cleanOwnFlightDetails,
              }
            : null,
          existingSwapHistory: [...prevSwapHistory, swapEventForPkg],
          roomType: compat.selectedRoomType,
          pax: {
            adults: pax.adults,
            childrenWithBed: pax.childrenWithBed,
            childrenWithoutBed: pax.childrenWithoutBed,
            infants: pax.infants,
          },
          pricing: {
            unitRetailPkr: compat.unitRetailPkr,
            unitNetPkr: compat.unitNetPkr,
            cwbRetailPkr: compat.cwbRetailPkr,
            cwbNetPkr: compat.cwbNetPkr,
            infantRetailPkr: compat.infantRetailPkr,
            infantNetPkr: compat.infantNetPkr,
            totalRetailPkr: nextAgreedTotalPkr,
            totalNetPkr:
              nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
          },
          todayPktIso: todayPkt,
          now,
        })
        fullCapturedSnapshot = capturedPkgBundle.inquirySnapshotJson
        if (capturedPkgBundle.vendorExternalRefSnapshot) {
          nextVendorExternalRefSnapshot =
            capturedPkgBundle.vendorExternalRefSnapshot
        }
        if (capturedPkgBundle.rawOptionRefSnapshot) {
          nextRawOptionRefSnapshot = capturedPkgBundle.rawOptionRefSnapshot
        }
        if (capturedPkgBundle.upstreamSourceSnapshot) {
          nextUpstreamSourceSnapshot = capturedPkgBundle.upstreamSourceSnapshot
        }
      } else if (targetTicketId) {
        if (appRow.group_departure_id || appRow.group_package_id) {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot reassign a group Umrah package booking onto a standalone group ticket.",
          }
        }

        const ticketRes = await tx.execute(
          sql`SELECT id, is_active, outbound_date::text AS outbound_date, total_seats, booked_seats, status::text AS status, allows_children, allows_infants, supplier_id FROM group_tickets WHERE id = ${targetTicketId} FOR UPDATE`
        )
        const lockedTicket = (
          ticketRes as unknown as {
            rows?: Array<{
              id: string
              is_active: boolean
              outbound_date: string
              total_seats: number
              booked_seats: number
              status: "open" | "filling_fast" | "sold_out" | "closed"
              allows_children?: boolean
              allows_infants?: boolean
              supplier_id: string | null
            }>
          }
        ).rows?.[0]

        if (!lockedTicket) {
          return {
            success: false as const,
            code: "TICKET_NOT_FOUND" as const,
            error: "Target group ticket allocation not found.",
          }
        }
        if (!lockedTicket.is_active) {
          return {
            success: false as const,
            code: "TICKET_INACTIVE" as const,
            error: "Target group ticket allocation is inactive.",
          }
        }
        if (lockedTicket.status === "closed") {
          return {
            success: false as const,
            code: "TICKET_CLOSED" as const,
            error: "Target group ticket allocation is closed.",
          }
        }
        if (lockedTicket.outbound_date < todayPkt) {
          return {
            success: false as const,
            code: "TICKET_EXPIRED" as const,
            error: "Target group ticket outbound date has already passed.",
          }
        }
        if (pax.children > 0 && lockedTicket.allows_children === false) {
          return {
            success: false as const,
            code: "TICKET_ADULT_ONLY_CHILDREN_FORBIDDEN" as const,
            error:
              "Target group ticket is Adult-Only and does not accept children (2–11 yrs).",
          }
        }
        if (pax.infants > 0 && lockedTicket.allows_infants === false) {
          return {
            success: false as const,
            code: "TICKET_ADULT_ONLY_INFANTS_FORBIDDEN" as const,
            error:
              "Target group ticket is Adult-Only and does not accept infants (<2 yrs).",
          }
        }
        if (lockedTicket.total_seats - lockedTicket.booked_seats < seatsCount) {
          const remaining = Math.max(
            0,
            lockedTicket.total_seats - lockedTicket.booked_seats
          )
          return {
            success: false as const,
            code: "INSUFFICIENT_SEATS" as const,
            error: `Target group ticket only has ${remaining} seats left (${seatsCount} required).`,
          }
        }

        const [fullTicket] = await tx
          .select()
          .from(schema.groupTickets)
          .where(eq(schema.groupTickets.id, lockedTicket.id))
          .limit(1)
        if (!fullTicket) {
          return {
            success: false as const,
            code: "TICKET_NOT_FOUND" as const,
            error: "Target group ticket allocation not found.",
          }
        }

        nextSupplierId = fullTicket.supplierId ?? null
        if (
          (nextSupplierId !== appRow.supplier_id ||
            (updatedSupplierNetCostPkr !== undefined &&
              updatedSupplierNetCostPkr !== null)) &&
          !isSuperAdmin
        ) {
          return {
            success: false as const,
            code: "FORBIDDEN" as const,
            error:
              "Super Admin authorization is required to change suppliers or override supplier net cost.",
          }
        }

        const resolvedRefs = await resolveTargetTicketRefsAndNetTx(
          tx,
          {
            id: fullTicket.id,
            ticketCode: fullTicket.ticketCode,
            vendorExternalRef: fullTicket.vendorExternalRef,
            upstreamSource: fullTicket.upstreamSource,
            netAdultPkr: fullTicket.netAdultPkr,
            netChildPkr: fullTicket.netChildPkr,
            netInfantPkr: fullTicket.netInfantPkr,
          },
          pax
        )

        const isKsaTicket =
          fullTicket.category == null ||
          fullTicket.category === "umrah" ||
          fullTicket.category === "ksa_one_way"
        const adultUnitRetail = Math.max(
          0,
          Math.round(Number(fullTicket.adultPricePkr ?? 0))
        )
        const rawChildRetail = Number(fullTicket.childPricePkr ?? 0)
        const childUnitRetail =
          Number.isFinite(rawChildRetail) && rawChildRetail > 0
            ? Math.round(rawChildRetail)
            : adultUnitRetail
        const childUnitNet =
          fullTicket.netChildPkr && fullTicket.netChildPkr > 0
            ? fullTicket.netChildPkr
            : (fullTicket.netAdultPkr ?? null)

        nextGroupTicketId = fullTicket.id
        nextGroupDepartureId = null
        nextGroupPackageId = null
        nextDepartureCityId =
          fullTicket.departureCityId ?? appRow.departure_city_id
        nextPreferredAirlineId = fullTicket.airlineId ?? null
        nextIncludeFlights = true
        nextKsaArrivalDate = isKsaTicket ? fullTicket.outboundDate : null
        nextKsaDepartureDate = isKsaTicket
          ? (fullTicket.returnDate ?? fullTicket.outboundDate)
          : null
        nextTotalKsaDays =
          isKsaTicket && nextKsaArrivalDate && nextKsaDepartureDate
            ? computeInclusiveDaysStrict(
                nextKsaArrivalDate,
                nextKsaDepartureDate
              )
            : null
        nextCitySequence = null
        nextEntryAirport = isKsaTicket
          ? coerceKsaAirportCode(fullTicket.destinationCode)
          : null
        nextExitAirport =
          isKsaTicket && fullTicket.isRoundTrip
            ? coerceKsaAirportCode(fullTicket.destinationCode)
            : null
        nextFlightRouteType =
          fullTicket.isDirect === false || (fullTicket.stopsCount ?? 0) > 0
            ? "connecting"
            : "direct"
        nextSelectedHotelOptionCode = null
        nextVendorExternalRefSnapshot = resolvedRefs.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = resolvedRefs.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = resolvedRefs.upstreamSourceSnapshot
        nextSupplierNetCostPkr =
          updatedSupplierNetCostPkr !== undefined &&
          updatedSupplierNetCostPkr !== null
            ? Math.max(0, Math.floor(updatedSupplierNetCostPkr))
            : (resolvedRefs.computedNetTotalPkr ?? prevSupplierNetCostPkr)

        const honestSector = buildHonestFlightSector({
          originCode: fullTicket.originCode,
          destinationCode: fullTicket.destinationCode,
          isRoundTrip: fullTicket.isRoundTrip,
          isDirect: fullTicket.isDirect,
          stopsCount: fullTicket.stopsCount,
          viaAirportCode: fullTicket.viaAirportCode,
          segments: parseFlightSegmentsJsonb(fullTicket.segmentsJson),
          fallbackSector: fullTicket.sector,
        })
        nextCustomerPriceNotes = `Group Flight Ticket: ${fullTicket.airlineNameSnapshot} (${honestSector}) · Outbound ${fullTicket.outboundFlightNumber} on ${fullTicket.outboundDate}${
          fullTicket.returnFlightNumber && fullTicket.returnDate
            ? ` / Return ${fullTicket.returnFlightNumber} on ${fullTicket.returnDate}`
            : ""
        } — ${pax.adults} Adult(s)${pax.children > 0 ? `, ${pax.children} Child(ren)` : ""}${
          pax.infants > 0 ? `, ${pax.infants} Infant(s)` : ""
        }.`

        const swapEventForTicket: InquirySnapshotSwapEvent = {
          swappedAtIso: now.toISOString(),
          swappedByUserId: session.user.id,
          reason: reason?.trim() || "Unapproved inventory reassignment",
          previousSupplierId: appRow.supplier_id,
          nextSupplierId,
          previousPackageId: appRow.group_package_id,
          nextPackageId: null,
          previousDepartureId: appRow.group_departure_id,
          nextDepartureId: null,
          previousTicketId: appRow.group_ticket_id,
          nextTicketId: nextGroupTicketId,
          previousOptionCode:
            appRow.raw_option_ref_snapshot ?? appRow.selected_hotel_option_code,
          nextOptionCode: nextRawOptionRefSnapshot,
          previousNetPkr: prevSupplierNetCostPkr,
          nextNetPkr: nextSupplierNetCostPkr,
        }

        const capturedTicketBundle = await captureGroupTicketSnapshotTx(tx, {
          ticket: fullTicket,
          pax: {
            adults: pax.adults,
            children: pax.children,
            infants: pax.infants,
          },
          pricing: {
            unitRetailPkr: adultUnitRetail,
            unitNetPkr: fullTicket.netAdultPkr ?? null,
            childRetailPkr: childUnitRetail,
            childNetPkr: childUnitNet,
            infantRetailPkr: Math.max(
              0,
              Math.round(Number(fullTicket.infantPricePkr ?? 0))
            ),
            infantNetPkr: fullTicket.netInfantPkr ?? null,
            totalRetailPkr: nextAgreedTotalPkr,
            totalNetPkr:
              nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
          },
          existingSwapHistory: [...prevSwapHistory, swapEventForTicket],
          todayPktIso: todayPkt,
          now,
        })
        fullCapturedSnapshot = capturedTicketBundle.inquirySnapshotJson
      }

      if (
        nextSupplierNetCostPkr > 0 &&
        nextAgreedTotalPkr > 0 &&
        nextAgreedTotalPkr < nextSupplierNetCostPkr &&
        !isSuperAdmin
      ) {
        return {
          success: false as const,
          code: "BELOW_NET_COST_FORBIDDEN" as const,
          error:
            "Super Admin approval is required to price a booking below supplier net cost.",
        }
      }

      const nextCommissionPkr =
        nextSupplierNetCostPkr > 0
          ? Math.max(0, nextAgreedTotalPkr - nextSupplierNetCostPkr)
          : 0

      const supplierOrFlightChanged =
        nextSupplierId !== appRow.supplier_id ||
        nextGroupDepartureId !== appRow.group_departure_id ||
        nextGroupTicketId !== appRow.group_ticket_id ||
        nextGroupPackageId !== appRow.group_package_id
      const prevSupplierPnr = (appRow.supplier_pnr ?? "").trim() || null
      const supplierPnrCleared = Boolean(
        prevSupplierPnr && supplierOrFlightChanged
      )
      const nextSupplierPnr = supplierPnrCleared ? null : appRow.supplier_pnr

      const swapEvent: InquirySnapshotSwapEvent = {
        swappedAtIso: now.toISOString(),
        swappedByUserId: session.user.id,
        reason: reason?.trim() || "Unapproved inventory reassignment",
        previousSupplierId: appRow.supplier_id,
        nextSupplierId,
        previousPackageId: appRow.group_package_id,
        nextPackageId: nextGroupPackageId,
        previousDepartureId: appRow.group_departure_id,
        nextDepartureId: nextGroupDepartureId,
        previousTicketId: appRow.group_ticket_id,
        nextTicketId: nextGroupTicketId,
        previousOptionCode:
          appRow.raw_option_ref_snapshot ?? appRow.selected_hotel_option_code,
        nextOptionCode:
          nextRawOptionRefSnapshot ?? nextSelectedHotelOptionCode,
        previousNetPkr: prevSupplierNetCostPkr,
        nextNetPkr: nextSupplierNetCostPkr,
      }

      const updatedSnapshot =
        fullCapturedSnapshot ??
        appendSwapEventToSnapshot(appRow.inquiry_snapshot_json, swapEvent, {
          bookingKind:
            appRow.source === "group_ticket" || nextGroupTicketId
              ? "group_ticket"
              : appRow.source === "group_booking" || nextGroupPackageId
                ? "group_package"
                : appRow.source === "hajj_inquiry"
                  ? "hajj_inquiry"
                  : "custom_builder",
          adults: pax.adults,
          children: pax.children,
          childrenWithoutBed: pax.childrenWithoutBed,
          infants: pax.infants,
          selectedRoomType: nextSelectedRoomType,
          totalRetailPkr: nextAgreedTotalPkr,
          totalNetPkr: nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
        })

      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: appRow.status,
        agreedTotalPkr: nextAgreedTotalPkr,
        depositRequiredPkr: Math.max(
          0,
          Math.floor(Number(appRow.deposit_required_pkr ?? 0))
        ),
        ledger,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          groupDepartureId: nextGroupDepartureId,
          groupPackageId: nextGroupPackageId,
          groupTicketId: nextGroupTicketId,
          supplierId: nextSupplierId,
          supplierPnr: nextSupplierPnr,
          departureCityId: nextDepartureCityId,
          preferredAirlineId: nextPreferredAirlineId,
          includeFlights: nextIncludeFlights,
          ksaArrivalDate: nextKsaArrivalDate,
          ksaDepartureDate: nextKsaDepartureDate,
          totalKsaDays: nextTotalKsaDays,
          citySequence: nextCitySequence,
          entryAirport: nextEntryAirport,
          exitAirport: nextExitAirport,
          flightRouteType: nextFlightRouteType,
          selectedRoomType: nextSelectedRoomType,
          selectedHotelOptionCode: nextSelectedHotelOptionCode,
          vendorExternalRefSnapshot: nextVendorExternalRefSnapshot,
          rawOptionRefSnapshot: nextRawOptionRefSnapshot,
          upstreamSourceSnapshot: nextUpstreamSourceSnapshot,
          inquirySnapshotJson: updatedSnapshot,
          customerPriceNotes: nextCustomerPriceNotes,
          agreedTotalPkr: nextAgreedTotalPkr,
          supplierNetCostPkr: nextSupplierNetCostPkr,
          commissionPkr: nextCommissionPkr,
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.inventory.reassigned",
          entityType: "application",
          entityId: applicationId,
          before: {
            groupDepartureId: appRow.group_departure_id,
            groupPackageId: appRow.group_package_id,
            groupTicketId: appRow.group_ticket_id,
            supplierId: appRow.supplier_id,
            supplierPnr: prevSupplierPnr,
            departureCityId: appRow.departure_city_id,
            ksaArrivalDate: appRow.ksa_arrival_date,
            ksaDepartureDate: appRow.ksa_departure_date,
            selectedRoomType: appRow.selected_room_type,
            selectedHotelOptionCode: appRow.selected_hotel_option_code,
            agreedTotalPkr: prevAgreedTotalPkr,
            supplierNetCostPkr: prevSupplierNetCostPkr,
          },
          after: {
            groupDepartureId: nextGroupDepartureId,
            groupPackageId: nextGroupPackageId,
            groupTicketId: nextGroupTicketId,
            supplierId: nextSupplierId,
            supplierPnr: nextSupplierPnr,
            supplierPnrCleared,
            packageMode: resolvedPackageMode,
            departureCityId: nextDepartureCityId,
            ksaArrivalDate: nextKsaArrivalDate,
            ksaDepartureDate: nextKsaDepartureDate,
            selectedRoomType: nextSelectedRoomType,
            selectedHotelOptionCode: nextSelectedHotelOptionCode,
            agreedTotalPkr: nextAgreedTotalPkr,
            supplierNetCostPkr: nextSupplierNetCostPkr,
            commissionPkr: nextCommissionPkr,
            reason: swapEvent.reason,
          },
        },
        tx
      )

      return {
        success: true as const,
        status: appRow.status,
        groupDepartureId: nextGroupDepartureId,
        groupPackageId: nextGroupPackageId,
        groupTicketId: nextGroupTicketId,
        packageMode: resolvedPackageMode,
        supplierPnrCleared,
        agreedTotalPkr: nextAgreedTotalPkr,
        paymentStatus: derivedState.paymentStatus,
        ...(isSuperAdmin
          ? {
              supplierId: nextSupplierId,
              supplierNetCostPkr: nextSupplierNetCostPkr,
              commissionPkr: nextCommissionPkr,
            }
          : {}),
      }
    })

    if (txRes.success) {
      revalidateDeskAndApplicationPaths(applicationId)
    }
    return txRes
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to reassign unapproved application inventory.",
    }
  }
}

/**
 * Atomically transfers an already-approved booking's `bedAndSeatCount` seats from its
 * current departure batch or group ticket allocation to a target active future batch/ticket
 * under deterministic UUID-sorted `SELECT ... FOR UPDATE` locks (`AUD-34c`, `CONST-DOM-07`, `Spec 0067`).
 */
export async function swapApprovedApplicationInventoryAction(rawInput: unknown) {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  const parsed = swapApprovedApplicationInventorySchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid approved inventory swap payload.",
    }
  }

  const {
    applicationId,
    targetDepartureId,
    targetPackageId,
    targetTicketId,
    targetOptionCode,
    targetRoomType,
    preferredArrivalDate,
    ownFlightDetails,
    updatedAgreedTotalPkr,
    updatedSupplierNetCostPkr,
    reason,
  } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, source::text AS source, status::text AS status, bed_and_seat_count, adults, children, children_without_bed, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, supplier_pnr, departure_city_id, preferred_airline_id, include_flights, total_ksa_days, city_sequence::text AS city_sequence, entry_airport, exit_airport, flight_route_type::text AS flight_route_type, customer_price_notes, group_package_id, group_departure_id, group_ticket_id, selected_room_type::text AS selected_room_type, selected_hotel_option_code, vendor_external_ref_snapshot, raw_option_ref_snapshot, upstream_source_snapshot, inquiry_snapshot_json, ksa_arrival_date::text AS ksa_arrival_date, ksa_departure_date::text AS ksa_departure_date, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
      )
      const appRow = (
        lockedAppResult as unknown as {
          rows?: Array<{
            id: string
            source: string
            status: ExtendedApplicationStatus
            bed_and_seat_count: number
            adults: number
            children: number
            children_without_bed: number
            infants: number
            agreed_total_pkr: number
            deposit_required_pkr: number
            amount_paid_pkr: number
            payment_status: string
            supplier_id: string | null
            supplier_net_cost_pkr: number
            supplier_pnr?: string | null
            departure_city_id: string | null
            preferred_airline_id?: string | null
            include_flights?: boolean
            total_ksa_days?: number | null
            city_sequence?:
              | "makkah_madinah"
              | "madinah_makkah"
              | "makkah_madinah_makkah"
              | "madinah_makkah_madinah"
              | "makkah_madinah_jeddah"
              | "makkah_only"
              | "madinah_only"
              | null
            entry_airport?: string | null
            exit_airport?: string | null
            flight_route_type?: "direct" | "connecting" | null
            customer_price_notes?: string | null
            group_package_id: string | null
            group_departure_id: string | null
            group_ticket_id: string | null
            selected_room_type: InquirySnapshotPricing["selectedRoomType"]
            selected_hotel_option_code: string | null
            vendor_external_ref_snapshot: string | null
            raw_option_ref_snapshot: string | null
            upstream_source_snapshot: string | null
            inquiry_snapshot_json: unknown
            ksa_arrival_date: string | null
            ksa_departure_date: string | null
            voucher_token: string | null
          }>
        }
      ).rows?.[0]

      if (!appRow) {
        return {
          success: false as const,
          code: "NOT_FOUND" as const,
          error: "Application not found.",
        }
      }

      if (appRow.status !== "approved") {
        return {
          success: false as const,
          code: "SWAP_REQUIRES_APPROVED_STATUS" as const,
          error:
            "Inventory swaps are only supported for bookings currently in Approved status.",
        }
      }

      const ledger = await queryApplicationLedgerSummaryTx(tx, applicationId)
      const prevAgreedTotalPkr = Math.max(
        0,
        Math.floor(Number(appRow.agreed_total_pkr ?? 0))
      )
      const nextAgreedTotalPkr =
        updatedAgreedTotalPkr !== undefined && updatedAgreedTotalPkr !== null
          ? Math.max(0, Math.floor(updatedAgreedTotalPkr))
          : prevAgreedTotalPkr

      if (nextAgreedTotalPkr <= 0) {
        return {
          success: false as const,
          code: "ZERO_TOTAL_FORBIDDEN" as const,
          error:
            'Cannot swap an "approved" booking with PKR 0 agreed total.',
        }
      }

      if (
        updatedAgreedTotalPkr !== undefined &&
        updatedAgreedTotalPkr !== null &&
        nextAgreedTotalPkr < ledger.netVerifiedPaidPkr &&
        !isSuperAdmin
      ) {
        return {
          success: false as const,
          code: "OVERPAID_REPRICING_FORBIDDEN" as const,
          error:
            "Super Admin approval is required to lower the agreed total below verified payments.",
        }
      }

      const seatsCount = Math.max(
        0,
        Math.floor(
          Number(appRow.bed_and_seat_count ?? appRow.adults + appRow.children)
        )
      )
      const pax = {
        adults: Math.max(1, Math.floor(Number(appRow.adults ?? 1))),
        children: Math.max(0, Math.floor(Number(appRow.children ?? 0))),
        childrenWithBed: Math.max(
          0,
          Math.floor(
            Number(appRow.children ?? 0) -
              Number(appRow.children_without_bed ?? 0)
          )
        ),
        childrenWithoutBed: Math.max(
          0,
          Math.floor(Number(appRow.children_without_bed ?? 0))
        ),
        infants: Math.max(0, Math.floor(Number(appRow.infants ?? 0))),
      }
      const prevSupplierNetCostPkr = Math.max(
        0,
        Math.floor(Number(appRow.supplier_net_cost_pkr ?? 0))
      )
      const now = new Date()
      const todayPkt = getPktTodayIso(now)
      const prevSnapshot = parseInquirySnapshotJsonb(
        appRow.inquiry_snapshot_json
      )
      const prevSwapHistory = prevSnapshot?.swapHistory ?? []
      const cleanPreferredArrivalDate =
        typeof preferredArrivalDate === "string" &&
        preferredArrivalDate.trim().length > 0
          ? preferredArrivalDate.trim()
          : (prevSnapshot?.landOnly?.preferredArrivalDate ?? null)
      const cleanOwnFlightDetails =
        ownFlightDetails !== undefined
          ? (ownFlightDetails ?? "").trim().slice(0, 300) || null
          : (prevSnapshot?.landOnly?.ownFlightDetails ?? null)

      let nextGroupDepartureId = appRow.group_departure_id
      let nextGroupPackageId = appRow.group_package_id
      let nextGroupTicketId = appRow.group_ticket_id
      let nextSupplierId = appRow.supplier_id
      let nextDepartureCityId = appRow.departure_city_id
      let nextPreferredAirlineId = appRow.preferred_airline_id ?? null
      let nextIncludeFlights = appRow.include_flights ?? true
      let nextTotalKsaDays = appRow.total_ksa_days ?? null
      let nextCitySequence = appRow.city_sequence ?? null
      let nextEntryAirport = appRow.entry_airport ?? null
      let nextExitAirport = appRow.exit_airport ?? null
      let nextFlightRouteType = appRow.flight_route_type ?? null
      let nextCustomerPriceNotes = appRow.customer_price_notes ?? null
      let nextKsaArrivalDate = appRow.ksa_arrival_date
      let nextKsaDepartureDate = appRow.ksa_departure_date
      let nextSelectedRoomType =
        targetRoomType ?? appRow.selected_room_type ?? null
      let nextSelectedHotelOptionCode = appRow.selected_hotel_option_code
      let nextVendorExternalRefSnapshot = appRow.vendor_external_ref_snapshot
      let nextRawOptionRefSnapshot = appRow.raw_option_ref_snapshot
      let nextUpstreamSourceSnapshot = appRow.upstream_source_snapshot
      let nextSupplierNetCostPkr = prevSupplierNetCostPkr
      let resolvedPackageMode: "with_flight" | "land_only" | null = null
      let fullCapturedSnapshot: InquirySnapshot | null = null

      if (targetDepartureId || targetPackageId) {
        if (appRow.group_ticket_id || appRow.source === "group_ticket") {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot swap a standalone group ticket booking onto a group Umrah package.",
          }
        }

        const effectiveRoomType = (targetRoomType ??
          appRow.selected_room_type ??
          "quad") as "sharing" | "quint" | "quad" | "triple" | "double"
        const requestedOptClean =
          targetOptionCode !== undefined
            ? targetOptionCode?.trim() || null
            : undefined

        if (
          targetDepartureId &&
          appRow.group_departure_id?.toLowerCase() ===
            targetDepartureId.toLowerCase() &&
          (requestedOptClean === undefined ||
            requestedOptClean === appRow.selected_hotel_option_code) &&
          effectiveRoomType === (appRow.selected_room_type ?? "quad")
        ) {
          return {
            success: false as const,
            code: "SAME_INVENTORY_TARGET" as const,
            error: "Booking is already assigned to this departure batch.",
          }
        }
        if (
          targetPackageId &&
          !appRow.group_departure_id &&
          appRow.group_package_id?.toLowerCase() ===
            targetPackageId.toLowerCase() &&
          (requestedOptClean === undefined ||
            requestedOptClean === appRow.selected_hotel_option_code) &&
          effectiveRoomType === (appRow.selected_room_type ?? "quad")
        ) {
          return {
            success: false as const,
            code: "SAME_INVENTORY_TARGET" as const,
            error: "Booking is already assigned to this Land-Only package.",
          }
        }

        const depIdsToLock = Array.from(
          new Set(
            [appRow.group_departure_id, targetDepartureId]
              .filter((id): id is string => Boolean(id))
              .map((id) => id.toLowerCase())
          )
        ).sort()

        const lockedDeps = new Map<
          string,
          {
            id: string
            package_id: string
            departure_date: string
            total_seats: number
            booked_seats: number
            status: "open" | "filling_fast" | "sold_out" | "closed"
          }
        >()

        for (const depId of depIdsToLock) {
          const depRes = await tx.execute(
            sql`SELECT id, package_id, departure_date::text AS departure_date, total_seats, booked_seats, status::text AS status FROM group_departures WHERE id = ${depId} FOR UPDATE`
          )
          const row = (
            depRes as unknown as {
              rows?: Array<{
                id: string
                package_id: string
                departure_date: string
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
              }>
            }
          ).rows?.[0]
          if (row) {
            lockedDeps.set(depId, row)
          }
        }

        const isSameDepartureOptionSwap = Boolean(
          targetDepartureId &&
            appRow.group_departure_id?.toLowerCase() ===
              targetDepartureId.toLowerCase()
        )
        const targetLockedDep = targetDepartureId
          ? lockedDeps.get(targetDepartureId.toLowerCase())
          : undefined

        let targetDepRow: typeof schema.groupDepartures.$inferSelect | null =
          null
        let resolvedTargetPkgId: string

        if (targetDepartureId) {
          if (!targetLockedDep) {
            return {
              success: false as const,
              code: "BATCH_NOT_FOUND" as const,
              error: "Target group departure batch not found.",
            }
          }
          if (targetLockedDep.status === "closed") {
            return {
              success: false as const,
              code: "BATCH_CLOSED" as const,
              error: "Target departure batch is closed.",
            }
          }
          if (targetLockedDep.departure_date < todayPkt) {
            return {
              success: false as const,
              code: "BATCH_EXPIRED" as const,
              error: "Target departure batch date has already passed.",
            }
          }
          if (
            !isSameDepartureOptionSwap &&
            targetLockedDep.total_seats - targetLockedDep.booked_seats <
              seatsCount
          ) {
            const remaining = Math.max(
              0,
              targetLockedDep.total_seats - targetLockedDep.booked_seats
            )
            return {
              success: false as const,
              code: "INSUFFICIENT_SEATS" as const,
              error: `Target departure batch only has ${remaining} seats left (${seatsCount} required).`,
            }
          }

          const [fullDep] = await tx
            .select()
            .from(schema.groupDepartures)
            .where(eq(schema.groupDepartures.id, targetLockedDep.id))
            .limit(1)
          if (!fullDep) {
            return {
              success: false as const,
              code: "BATCH_NOT_FOUND" as const,
              error: "Target group departure batch not found.",
            }
          }
          targetDepRow = fullDep
          resolvedTargetPkgId = fullDep.packageId
        } else {
          resolvedTargetPkgId = targetPackageId!
        }

        const [targetPkg] = await tx
          .select()
          .from(schema.groupPackages)
          .where(eq(schema.groupPackages.id, resolvedTargetPkgId))
          .limit(1)

        if (!targetPkg || !targetPkg.isActive) {
          return {
            success: false as const,
            code: "PACKAGE_INACTIVE" as const,
            error:
              "Target departure batch or package belongs to an inactive group package.",
          }
        }
        if (targetPackageId && targetPkg.packageMode !== "land_only") {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Flight-included Umrah packages require a specific departure batch (targetDepartureId). Select a Land-Only package or pick a departure batch.",
          }
        }

        nextSupplierId = targetPkg.supplierId ?? null
        if (
          (nextSupplierId !== appRow.supplier_id ||
            (updatedSupplierNetCostPkr !== undefined &&
              updatedSupplierNetCostPkr !== null)) &&
          !isSuperAdmin
        ) {
          return {
            success: false as const,
            code: "FORBIDDEN" as const,
            error:
              "Super Admin authorization is required to switch suppliers or override supplier net cost.",
          }
        }

        const effectiveOptionCode =
          requestedOptClean !== undefined
            ? requestedOptClean
            : targetPkg.id === appRow.group_package_id
              ? appRow.selected_hotel_option_code
              : null
        const isLandOnlyTarget =
          targetPkg.packageMode === "land_only" || !targetDepRow
        const landOnlyArrival = isLandOnlyTarget
          ? cleanPreferredArrivalDate
          : null
        const landOnlyDeparture =
          isLandOnlyTarget && landOnlyArrival
            ? addDaysToIsoDate(
                landOnlyArrival,
                Math.max(1, targetPkg.durationDays - 1)
              )
            : null

        const compat = await resolveTargetPackageOptionAndCompatibilityTx(tx, {
          targetPkg,
          targetDep: targetDepRow,
          roomType: effectiveRoomType,
          roomTypeChanged: Boolean(
            targetRoomType && targetRoomType !== appRow.selected_room_type
          ),
          optionCode: effectiveOptionCode,
          landOnlyArrivalDate: landOnlyArrival,
          pax,
        })
        if (!compat.ok) {
          return {
            success: false as const,
            code: compat.code,
            error: compat.error,
          }
        }

        const candidateNetCostPkr =
          updatedSupplierNetCostPkr !== undefined &&
          updatedSupplierNetCostPkr !== null
            ? Math.max(0, Math.floor(updatedSupplierNetCostPkr))
            : (compat.computedNetTotalPkr ?? prevSupplierNetCostPkr)

        if (
          candidateNetCostPkr > 0 &&
          nextAgreedTotalPkr < candidateNetCostPkr &&
          !isSuperAdmin
        ) {
          return {
            success: false as const,
            code: "BELOW_NET_COST_FORBIDDEN" as const,
            error:
              "Super Admin approval is required to price a booking below supplier net cost.",
          }
        }

        // Release seats on old departure if transitioning away from it (including with_flight -> land_only)
        if (!isSameDepartureOptionSwap && appRow.group_departure_id) {
          const oldDep = lockedDeps.get(appRow.group_departure_id.toLowerCase())
          if (oldDep && seatsCount > 0) {
            const oldBooked = Math.max(0, oldDep.booked_seats - seatsCount)
            const oldStatus = computeInventorySeatStatus({
              totalSeats: oldDep.total_seats,
              bookedSeats: oldBooked,
              currentStatus: oldDep.status,
              preserveClosed: true,
            })
            await tx
              .update(schema.groupDepartures)
              .set({
                bookedSeats: oldBooked,
                status: oldStatus,
                updatedAt: now,
              })
              .where(eq(schema.groupDepartures.id, oldDep.id))
          }
        }

        // Reserve seats on target departure if switching onto a new departure (including land_only -> with_flight)
        if (!isSameDepartureOptionSwap && targetLockedDep) {
          const targetBooked = targetLockedDep.booked_seats + seatsCount
          const targetStatus = computeInventorySeatStatus({
            totalSeats: targetLockedDep.total_seats,
            bookedSeats: targetBooked,
            currentStatus: targetLockedDep.status,
            preserveClosed: false,
          })
          await tx
            .update(schema.groupDepartures)
            .set({
              bookedSeats: targetBooked,
              status: targetStatus,
              updatedAt: now,
            })
            .where(eq(schema.groupDepartures.id, targetLockedDep.id))
        }

        resolvedPackageMode = isLandOnlyTarget ? "land_only" : "with_flight"
        nextGroupDepartureId = isLandOnlyTarget
          ? null
          : (targetDepRow?.id ?? null)
        nextGroupPackageId = targetPkg.id
        nextGroupTicketId = null
        nextDepartureCityId = isLandOnlyTarget
          ? null
          : (targetDepRow?.departureCityId ?? null)
        nextPreferredAirlineId = isLandOnlyTarget
          ? null
          : (targetPkg.airlineId ?? null)
        nextIncludeFlights = !isLandOnlyTarget
        nextKsaArrivalDate = isLandOnlyTarget
          ? landOnlyArrival
          : (targetDepRow?.departureDate ?? null)
        nextKsaDepartureDate = isLandOnlyTarget
          ? landOnlyDeparture
          : (targetDepRow?.returnDate ?? null)
        nextTotalKsaDays = compat.totalKsaDays
        nextCitySequence = compat.citySequence
        nextEntryAirport = compat.entryAirport
        nextExitAirport = compat.exitAirport
        nextFlightRouteType = compat.flightRouteType
        nextCustomerPriceNotes = compat.customerPriceNotes
        nextSelectedRoomType = compat.selectedRoomType
        nextSelectedHotelOptionCode = compat.selectedHotelOptionCode
        nextVendorExternalRefSnapshot = compat.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = compat.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = compat.upstreamSourceSnapshot
        nextSupplierNetCostPkr = candidateNetCostPkr

        const swapEventForPkg: InquirySnapshotSwapEvent = {
          swappedAtIso: now.toISOString(),
          swappedByUserId: session.user.id,
          reason: reason?.trim() || "Approved inventory swap",
          previousSupplierId: appRow.supplier_id,
          nextSupplierId,
          previousPackageId: appRow.group_package_id,
          nextPackageId: nextGroupPackageId,
          previousDepartureId: appRow.group_departure_id,
          nextDepartureId: nextGroupDepartureId,
          previousTicketId: appRow.group_ticket_id,
          nextTicketId: null,
          previousOptionCode:
            appRow.raw_option_ref_snapshot ?? appRow.selected_hotel_option_code,
          nextOptionCode:
            nextRawOptionRefSnapshot ?? nextSelectedHotelOptionCode,
          previousNetPkr: prevSupplierNetCostPkr,
          nextNetPkr: nextSupplierNetCostPkr,
        }

        const capturedPkgBundle = await captureGroupPackageSnapshotTx(tx, {
          packageRow: targetPkg,
          departureRow: isLandOnlyTarget ? null : targetDepRow,
          supplierId: targetPkg.supplierId ?? null,
          airlineId: isLandOnlyTarget ? null : (targetPkg.airlineId ?? null),
          departureCityId: isLandOnlyTarget
            ? null
            : (targetDepRow?.departureCityId ?? null),
          optionCode: compat.selectedHotelOptionCode,
          fallbackMakkahHotelName: compat.makkahHotelName,
          fallbackMadinahHotelName: compat.madinahHotelName,
          fallbackMakkahNights: compat.makkahNights,
          fallbackMadinahNights: compat.madinahNights,
          fallbackBatchCode: isLandOnlyTarget
            ? null
            : (targetDepRow?.batchCode ?? null),
          fallbackOutboundFlightNumber: isLandOnlyTarget
            ? null
            : (targetDepRow?.outboundFlightNumber ?? null),
          fallbackReturnFlightNumber: isLandOnlyTarget
            ? null
            : (targetDepRow?.returnFlightNumber ?? null),
          fallbackDepartureDate: isLandOnlyTarget
            ? null
            : (targetDepRow?.departureDate ?? null),
          fallbackReturnDate: isLandOnlyTarget
            ? null
            : (targetDepRow?.returnDate ?? null),
          includesVisa: targetPkg.includesVisa,
          includesTransport: targetPkg.includesTransport,
          includesZiyarat: targetPkg.includesZiyarat,
          landOnly: isLandOnlyTarget
            ? {
                preferredArrivalDate: landOnlyArrival,
                calculatedDepartureDate: landOnlyDeparture,
                ownFlightDetails: cleanOwnFlightDetails,
              }
            : null,
          existingSwapHistory: [...prevSwapHistory, swapEventForPkg],
          roomType: compat.selectedRoomType,
          pax: {
            adults: pax.adults,
            childrenWithBed: pax.childrenWithBed,
            childrenWithoutBed: pax.childrenWithoutBed,
            infants: pax.infants,
          },
          pricing: {
            unitRetailPkr: compat.unitRetailPkr,
            unitNetPkr: compat.unitNetPkr,
            cwbRetailPkr: compat.cwbRetailPkr,
            cwbNetPkr: compat.cwbNetPkr,
            infantRetailPkr: compat.infantRetailPkr,
            infantNetPkr: compat.infantNetPkr,
            totalRetailPkr: nextAgreedTotalPkr,
            totalNetPkr:
              nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
          },
          todayPktIso: todayPkt,
          now,
        })
        fullCapturedSnapshot = capturedPkgBundle.inquirySnapshotJson
        if (capturedPkgBundle.vendorExternalRefSnapshot) {
          nextVendorExternalRefSnapshot =
            capturedPkgBundle.vendorExternalRefSnapshot
        }
        if (capturedPkgBundle.rawOptionRefSnapshot) {
          nextRawOptionRefSnapshot = capturedPkgBundle.rawOptionRefSnapshot
        }
        if (capturedPkgBundle.upstreamSourceSnapshot) {
          nextUpstreamSourceSnapshot = capturedPkgBundle.upstreamSourceSnapshot
        }
      } else if (targetTicketId) {
        if (appRow.group_departure_id || appRow.group_package_id) {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot swap a group Umrah package booking onto a standalone group ticket.",
          }
        }
        if (
          appRow.group_ticket_id?.toLowerCase() === targetTicketId.toLowerCase()
        ) {
          return {
            success: false as const,
            code: "SAME_INVENTORY_TARGET" as const,
            error: "Booking is already assigned to this group ticket.",
          }
        }

        const idsToLock = appRow.group_ticket_id
          ? Array.from(
              new Set([
                appRow.group_ticket_id.toLowerCase(),
                targetTicketId.toLowerCase(),
              ])
            ).sort()
          : [targetTicketId.toLowerCase()]

        const lockedTickets = new Map<
          string,
          {
            id: string
            is_active: boolean
            outbound_date: string
            total_seats: number
            booked_seats: number
            status: "open" | "filling_fast" | "sold_out" | "closed"
            allows_children?: boolean
            allows_infants?: boolean
            supplier_id: string | null
          }
        >()

        for (const ticketId of idsToLock) {
          const ticketRes = await tx.execute(
            sql`SELECT id, is_active, outbound_date::text AS outbound_date, total_seats, booked_seats, status::text AS status, allows_children, allows_infants, supplier_id FROM group_tickets WHERE id = ${ticketId} FOR UPDATE`
          )
          const row = (
            ticketRes as unknown as {
              rows?: Array<{
                id: string
                is_active: boolean
                outbound_date: string
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
                allows_children?: boolean
                allows_infants?: boolean
                supplier_id: string | null
              }>
            }
          ).rows?.[0]
          if (row) {
            lockedTickets.set(ticketId, row)
          }
        }

        const targetTicket = lockedTickets.get(targetTicketId.toLowerCase())
        if (!targetTicket) {
          return {
            success: false as const,
            code: "TICKET_NOT_FOUND" as const,
            error: "Target group ticket allocation not found.",
          }
        }
        if (!targetTicket.is_active) {
          return {
            success: false as const,
            code: "TICKET_INACTIVE" as const,
            error: "Target group ticket allocation is inactive.",
          }
        }
        if (targetTicket.status === "closed") {
          return {
            success: false as const,
            code: "TICKET_CLOSED" as const,
            error: "Target group ticket allocation is closed.",
          }
        }
        if (targetTicket.outbound_date < todayPkt) {
          return {
            success: false as const,
            code: "TICKET_EXPIRED" as const,
            error: "Target group ticket outbound date has already passed.",
          }
        }
        if (pax.children > 0 && targetTicket.allows_children === false) {
          return {
            success: false as const,
            code: "TICKET_ADULT_ONLY_CHILDREN_FORBIDDEN" as const,
            error:
              "Target group ticket is Adult-Only and does not accept children (2–11 yrs).",
          }
        }
        if (pax.infants > 0 && targetTicket.allows_infants === false) {
          return {
            success: false as const,
            code: "TICKET_ADULT_ONLY_INFANTS_FORBIDDEN" as const,
            error:
              "Target group ticket is Adult-Only and does not accept infants (<2 yrs).",
          }
        }
        if (targetTicket.total_seats - targetTicket.booked_seats < seatsCount) {
          const remaining = Math.max(
            0,
            targetTicket.total_seats - targetTicket.booked_seats
          )
          return {
            success: false as const,
            code: "INSUFFICIENT_SEATS" as const,
            error: `Target group ticket only has ${remaining} seats left (${seatsCount} required).`,
          }
        }

        const [fullTicket] = await tx
          .select()
          .from(schema.groupTickets)
          .where(eq(schema.groupTickets.id, targetTicket.id))
          .limit(1)
        if (!fullTicket) {
          return {
            success: false as const,
            code: "TICKET_NOT_FOUND" as const,
            error: "Target group ticket allocation not found.",
          }
        }

        nextSupplierId = fullTicket.supplierId ?? null
        if (
          (nextSupplierId !== appRow.supplier_id ||
            (updatedSupplierNetCostPkr !== undefined &&
              updatedSupplierNetCostPkr !== null)) &&
          !isSuperAdmin
        ) {
          return {
            success: false as const,
            code: "FORBIDDEN" as const,
            error:
              "Super Admin authorization is required to switch suppliers or override supplier net cost.",
          }
        }

        const resolvedRefs = await resolveTargetTicketRefsAndNetTx(
          tx,
          {
            id: fullTicket.id,
            ticketCode: fullTicket.ticketCode,
            vendorExternalRef: fullTicket.vendorExternalRef,
            upstreamSource: fullTicket.upstreamSource,
            netAdultPkr: fullTicket.netAdultPkr,
            netChildPkr: fullTicket.netChildPkr,
            netInfantPkr: fullTicket.netInfantPkr,
          },
          pax
        )

        const candidateNetCostPkr =
          updatedSupplierNetCostPkr !== undefined &&
          updatedSupplierNetCostPkr !== null
            ? Math.max(0, Math.floor(updatedSupplierNetCostPkr))
            : (resolvedRefs.computedNetTotalPkr ?? prevSupplierNetCostPkr)

        if (
          candidateNetCostPkr > 0 &&
          nextAgreedTotalPkr < candidateNetCostPkr &&
          !isSuperAdmin
        ) {
          return {
            success: false as const,
            code: "BELOW_NET_COST_FORBIDDEN" as const,
            error:
              "Super Admin approval is required to price a booking below supplier net cost.",
          }
        }

        const oldTicket = appRow.group_ticket_id
          ? lockedTickets.get(appRow.group_ticket_id.toLowerCase())
          : undefined
        if (oldTicket && seatsCount > 0) {
          const oldBooked = Math.max(0, oldTicket.booked_seats - seatsCount)
          const oldStatus = computeInventorySeatStatus({
            totalSeats: oldTicket.total_seats,
            bookedSeats: oldBooked,
            currentStatus: oldTicket.status,
            preserveClosed: true,
          })
          await tx
            .update(schema.groupTickets)
            .set({
              bookedSeats: oldBooked,
              status: oldStatus,
              updatedAt: now,
            })
            .where(eq(schema.groupTickets.id, oldTicket.id))
        }

        const targetBooked = targetTicket.booked_seats + seatsCount
        const targetStatus = computeInventorySeatStatus({
          totalSeats: targetTicket.total_seats,
          bookedSeats: targetBooked,
          currentStatus: targetTicket.status,
          preserveClosed: false,
        })
        await tx
          .update(schema.groupTickets)
          .set({
            bookedSeats: targetBooked,
            status: targetStatus,
            updatedAt: now,
          })
          .where(eq(schema.groupTickets.id, targetTicket.id))

        const isKsaTicket =
          fullTicket.category == null ||
          fullTicket.category === "umrah" ||
          fullTicket.category === "ksa_one_way"
        const adultUnitRetail = Math.max(
          0,
          Math.round(Number(fullTicket.adultPricePkr ?? 0))
        )
        const rawChildRetail = Number(fullTicket.childPricePkr ?? 0)
        const childUnitRetail =
          Number.isFinite(rawChildRetail) && rawChildRetail > 0
            ? Math.round(rawChildRetail)
            : adultUnitRetail
        const childUnitNet =
          fullTicket.netChildPkr && fullTicket.netChildPkr > 0
            ? fullTicket.netChildPkr
            : (fullTicket.netAdultPkr ?? null)

        nextGroupTicketId = fullTicket.id
        nextGroupDepartureId = null
        nextGroupPackageId = null
        nextDepartureCityId =
          fullTicket.departureCityId ?? appRow.departure_city_id
        nextPreferredAirlineId = fullTicket.airlineId ?? null
        nextIncludeFlights = true
        nextKsaArrivalDate = isKsaTicket ? fullTicket.outboundDate : null
        nextKsaDepartureDate = isKsaTicket
          ? (fullTicket.returnDate ?? fullTicket.outboundDate)
          : null
        nextTotalKsaDays =
          isKsaTicket && nextKsaArrivalDate && nextKsaDepartureDate
            ? computeInclusiveDaysStrict(
                nextKsaArrivalDate,
                nextKsaDepartureDate
              )
            : null
        nextCitySequence = null
        nextEntryAirport = isKsaTicket
          ? coerceKsaAirportCode(fullTicket.destinationCode)
          : null
        nextExitAirport =
          isKsaTicket && fullTicket.isRoundTrip
            ? coerceKsaAirportCode(fullTicket.destinationCode)
            : null
        nextFlightRouteType =
          fullTicket.isDirect === false || (fullTicket.stopsCount ?? 0) > 0
            ? "connecting"
            : "direct"
        nextSelectedHotelOptionCode = null
        nextVendorExternalRefSnapshot = resolvedRefs.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = resolvedRefs.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = resolvedRefs.upstreamSourceSnapshot
        nextSupplierNetCostPkr = candidateNetCostPkr

        const honestSector = buildHonestFlightSector({
          originCode: fullTicket.originCode,
          destinationCode: fullTicket.destinationCode,
          isRoundTrip: fullTicket.isRoundTrip,
          isDirect: fullTicket.isDirect,
          stopsCount: fullTicket.stopsCount,
          viaAirportCode: fullTicket.viaAirportCode,
          segments: parseFlightSegmentsJsonb(fullTicket.segmentsJson),
          fallbackSector: fullTicket.sector,
        })
        nextCustomerPriceNotes = `Group Flight Ticket: ${fullTicket.airlineNameSnapshot} (${honestSector}) · Outbound ${fullTicket.outboundFlightNumber} on ${fullTicket.outboundDate}${
          fullTicket.returnFlightNumber && fullTicket.returnDate
            ? ` / Return ${fullTicket.returnFlightNumber} on ${fullTicket.returnDate}`
            : ""
        } — ${pax.adults} Adult(s)${pax.children > 0 ? `, ${pax.children} Child(ren)` : ""}${
          pax.infants > 0 ? `, ${pax.infants} Infant(s)` : ""
        }.`

        const swapEventForTicket: InquirySnapshotSwapEvent = {
          swappedAtIso: now.toISOString(),
          swappedByUserId: session.user.id,
          reason: reason?.trim() || "Approved inventory swap",
          previousSupplierId: appRow.supplier_id,
          nextSupplierId,
          previousPackageId: appRow.group_package_id,
          nextPackageId: null,
          previousDepartureId: appRow.group_departure_id,
          nextDepartureId: null,
          previousTicketId: appRow.group_ticket_id,
          nextTicketId: nextGroupTicketId,
          previousOptionCode:
            appRow.raw_option_ref_snapshot ?? appRow.selected_hotel_option_code,
          nextOptionCode: nextRawOptionRefSnapshot,
          previousNetPkr: prevSupplierNetCostPkr,
          nextNetPkr: nextSupplierNetCostPkr,
        }

        const capturedTicketBundle = await captureGroupTicketSnapshotTx(tx, {
          ticket: fullTicket,
          pax: {
            adults: pax.adults,
            children: pax.children,
            infants: pax.infants,
          },
          pricing: {
            unitRetailPkr: adultUnitRetail,
            unitNetPkr: fullTicket.netAdultPkr ?? null,
            childRetailPkr: childUnitRetail,
            childNetPkr: childUnitNet,
            infantRetailPkr: Math.max(
              0,
              Math.round(Number(fullTicket.infantPricePkr ?? 0))
            ),
            infantNetPkr: fullTicket.netInfantPkr ?? null,
            totalRetailPkr: nextAgreedTotalPkr,
            totalNetPkr:
              nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
          },
          existingSwapHistory: [...prevSwapHistory, swapEventForTicket],
          todayPktIso: todayPkt,
          now,
        })
        fullCapturedSnapshot = capturedTicketBundle.inquirySnapshotJson
      }

      const depositRequiredPkr = Math.max(
        0,
        Math.floor(Number(appRow.deposit_required_pkr ?? 0))
      )
      const nextCommissionPkr =
        nextSupplierNetCostPkr > 0
          ? Math.max(0, nextAgreedTotalPkr - nextSupplierNetCostPkr)
          : 0

      const supplierOrFlightChanged =
        nextSupplierId !== appRow.supplier_id ||
        nextGroupDepartureId !== appRow.group_departure_id ||
        nextGroupTicketId !== appRow.group_ticket_id ||
        nextGroupPackageId !== appRow.group_package_id
      const prevSupplierPnr = (appRow.supplier_pnr ?? "").trim() || null
      const supplierPnrCleared = Boolean(
        prevSupplierPnr && supplierOrFlightChanged
      )
      const nextSupplierPnr = supplierPnrCleared ? null : appRow.supplier_pnr

      const swapEvent: InquirySnapshotSwapEvent = {
        swappedAtIso: now.toISOString(),
        swappedByUserId: session.user.id,
        reason: reason?.trim() || "Approved inventory swap",
        previousSupplierId: appRow.supplier_id,
        nextSupplierId,
        previousPackageId: appRow.group_package_id,
        nextPackageId: nextGroupPackageId,
        previousDepartureId: appRow.group_departure_id,
        nextDepartureId: nextGroupDepartureId,
        previousTicketId: appRow.group_ticket_id,
        nextTicketId: nextGroupTicketId,
        previousOptionCode:
          appRow.raw_option_ref_snapshot ?? appRow.selected_hotel_option_code,
        nextOptionCode:
          nextRawOptionRefSnapshot ?? nextSelectedHotelOptionCode,
        previousNetPkr: prevSupplierNetCostPkr,
        nextNetPkr: nextSupplierNetCostPkr,
      }

      const updatedSnapshot =
        fullCapturedSnapshot ??
        appendSwapEventToSnapshot(appRow.inquiry_snapshot_json, swapEvent, {
          bookingKind:
            appRow.source === "group_ticket" || nextGroupTicketId
              ? "group_ticket"
              : appRow.source === "group_booking" || nextGroupPackageId
                ? "group_package"
                : appRow.source === "hajj_inquiry"
                  ? "hajj_inquiry"
                  : "custom_builder",
          adults: pax.adults,
          children: pax.children,
          childrenWithoutBed: pax.childrenWithoutBed,
          infants: pax.infants,
          selectedRoomType: nextSelectedRoomType,
          totalRetailPkr: nextAgreedTotalPkr,
          totalNetPkr: nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
        })

      const derivedState = resolveLedgerDerivedApplicationState({
        applicationStatus: "approved",
        agreedTotalPkr: nextAgreedTotalPkr,
        depositRequiredPkr,
        ledger,
        existingVoucherToken: appRow.voucher_token,
      })

      await tx
        .update(schema.applications)
        .set({
          groupDepartureId: nextGroupDepartureId,
          groupPackageId: nextGroupPackageId,
          groupTicketId: nextGroupTicketId,
          supplierId: nextSupplierId,
          supplierPnr: nextSupplierPnr,
          departureCityId: nextDepartureCityId,
          preferredAirlineId: nextPreferredAirlineId,
          includeFlights: nextIncludeFlights,
          ksaArrivalDate: nextKsaArrivalDate,
          ksaDepartureDate: nextKsaDepartureDate,
          totalKsaDays: nextTotalKsaDays,
          citySequence: nextCitySequence,
          entryAirport: nextEntryAirport,
          exitAirport: nextExitAirport,
          flightRouteType: nextFlightRouteType,
          selectedRoomType: nextSelectedRoomType,
          selectedHotelOptionCode: nextSelectedHotelOptionCode,
          vendorExternalRefSnapshot: nextVendorExternalRefSnapshot,
          rawOptionRefSnapshot: nextRawOptionRefSnapshot,
          upstreamSourceSnapshot: nextUpstreamSourceSnapshot,
          inquirySnapshotJson: updatedSnapshot,
          customerPriceNotes: nextCustomerPriceNotes,
          agreedTotalPkr: nextAgreedTotalPkr,
          supplierNetCostPkr: nextSupplierNetCostPkr,
          commissionPkr: nextCommissionPkr,
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          voucherToken: derivedState.voucherToken,
          updatedAt: now,
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.inventory.swapped",
          entityType: "application",
          entityId: applicationId,
          before: {
            groupDepartureId: appRow.group_departure_id,
            groupPackageId: appRow.group_package_id,
            groupTicketId: appRow.group_ticket_id,
            supplierId: appRow.supplier_id,
            supplierPnr: prevSupplierPnr,
            departureCityId: appRow.departure_city_id,
            ksaArrivalDate: appRow.ksa_arrival_date,
            ksaDepartureDate: appRow.ksa_departure_date,
            selectedRoomType: appRow.selected_room_type,
            selectedHotelOptionCode: appRow.selected_hotel_option_code,
            agreedTotalPkr: prevAgreedTotalPkr,
            supplierNetCostPkr: prevSupplierNetCostPkr,
            paymentStatus: appRow.payment_status,
          },
          after: {
            groupDepartureId: nextGroupDepartureId,
            groupPackageId: nextGroupPackageId,
            groupTicketId: nextGroupTicketId,
            supplierId: nextSupplierId,
            supplierPnr: nextSupplierPnr,
            supplierPnrCleared,
            packageMode: resolvedPackageMode,
            departureCityId: nextDepartureCityId,
            ksaArrivalDate: nextKsaArrivalDate,
            ksaDepartureDate: nextKsaDepartureDate,
            selectedRoomType: nextSelectedRoomType,
            selectedHotelOptionCode: nextSelectedHotelOptionCode,
            agreedTotalPkr: nextAgreedTotalPkr,
            supplierNetCostPkr: nextSupplierNetCostPkr,
            commissionPkr: nextCommissionPkr,
            amountPaidPkr: derivedState.amountPaidPkr,
            paymentStatus: derivedState.paymentStatus,
            reason: swapEvent.reason,
          },
        },
        tx
      )

      const portalUnlock = await ensureApplicationDocumentPortalUnlockedTx(
        tx,
        applicationId
      )

      return {
        success: true as const,
        status: "approved" as const,
        groupDepartureId: nextGroupDepartureId,
        groupPackageId: nextGroupPackageId,
        groupTicketId: nextGroupTicketId,
        packageMode: resolvedPackageMode,
        supplierPnrCleared,
        agreedTotalPkr: nextAgreedTotalPkr,
        amountPaidPkr: derivedState.amountPaidPkr,
        overpaidPkr: derivedState.overpaidPkr,
        paymentStatus: derivedState.paymentStatus,
        ...(isSuperAdmin
          ? {
              supplierId: nextSupplierId,
              supplierNetCostPkr: nextSupplierNetCostPkr,
              commissionPkr: nextCommissionPkr,
            }
          : {}),
        voucherToken: derivedState.voucherUnlocked
          ? derivedState.voucherToken
          : null,
        portalUnlock,
      }
    })

    if (!txRes.success) {
      return txRes
    }

    await dispatchPortalUnlockedEmailNonFatal(txRes.portalUnlock)
    revalidateDeskAndApplicationPaths(
      applicationId,
      txRes.portalUnlock.portalPath
    )
    const { portalUnlock: _unusedPortalUnlock, ...swapResult } = txRes
    void _unusedPortalUnlock
    return swapResult
  } catch (err: unknown) {
    return {
      success: false as const,
      code: "INTERNAL_ERROR" as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to swap approved application inventory.",
    }
  }
}

/**
 * Strictly gates public capability voucher-token issuance on:
 * `application.status === "approved"` AND `paymentStatus IN ("deposit_paid", "paid_in_full")` (`T-023`, `OD-04`, `OD-12`).
 */
export async function issueApplicationVoucherTokenAction(rawInput: unknown) {
  const session = await requireAdmin()

  const normalizedInput =
    typeof rawInput === "string" ? { applicationId: rawInput } : rawInput
  const parsed = issueVoucherTokenSchema.safeParse(normalizedInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: parsed.error.issues[0]?.message || "Invalid application ID.",
    }
  }

  const { applicationId } = parsed.data

  const txRes = await withTransaction(async (tx) => {
    const lockedAppResult = await tx.execute(
      sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_pnr, inquiry_snapshot_json, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
    )
    const appRow = (
      lockedAppResult as unknown as {
        rows?: Array<{
          id: string
          reference_number: string
          customer_name: string
          customer_email: string | null
          status: ExtendedApplicationStatus
          agreed_total_pkr: number
          deposit_required_pkr: number
          amount_paid_pkr: number
          payment_status: string
          supplier_id?: string | null
          supplier_pnr?: string | null
          inquiry_snapshot_json?: unknown
          voucher_token: string | null
        }>
      }
    ).rows?.[0]

    if (!appRow) {
      return {
        success: false as const,
        code: "NOT_FOUND" as const,
        error: "Application not found.",
      }
    }

    if (appRow.status !== "approved") {
      return {
        success: false as const,
        code: "VOUCHER_LOCKED_UNAPPROVED" as const,
        error: `Confirmation voucher cannot be issued while application status is "${appRow.status}". Application must be approved first.`,
      }
    }

    const agreedTotalPkr = Math.max(
      0,
      Math.floor(Number(appRow.agreed_total_pkr ?? 0))
    )
    if (agreedTotalPkr <= 0) {
      return {
        success: false as const,
        code: "VOUCHER_LOCKED_UNQUOTED" as const,
        error:
          "Confirmation voucher cannot be issued without a positive agreed PKR booking total.",
      }
    }

    const ledger = await queryApplicationLedgerSummaryTx(tx, applicationId)
    const derivedState = resolveLedgerDerivedApplicationState({
      applicationStatus: appRow.status,
      agreedTotalPkr,
      depositRequiredPkr: Number(appRow.deposit_required_pkr ?? 0),
      ledger,
      existingVoucherToken: appRow.voucher_token,
    })

    if (!derivedState.voucherUnlocked) {
      return {
        success: false as const,
        code: "VOUCHER_LOCKED_UNPAID" as const,
        error:
          "Confirmation voucher requires verified payment status 'deposit_paid' or 'paid_in_full'.",
      }
    }

    const voucherToken = derivedState.voucherToken!
    const shouldSyncAppPayment =
      !appRow.voucher_token ||
      derivedState.amountPaidPkr !== Number(appRow.amount_paid_pkr ?? 0) ||
      derivedState.paymentStatus !== appRow.payment_status

    if (shouldSyncAppPayment) {
      await tx
        .update(schema.applications)
        .set({
          voucherToken,
          amountPaidPkr: derivedState.amountPaidPkr,
          paymentStatus: derivedState.paymentStatus,
          updatedAt: new Date(),
        })
        .where(eq(schema.applications.id, applicationId))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "application.voucher_token.issue",
          entityType: "application",
          entityId: applicationId,
          after: {
            paymentStatus: derivedState.paymentStatus,
            amountPaidPkr: derivedState.amountPaidPkr,
          },
        },
        tx
      )
    }

    const supplierVoucherGate = await resolveSupplierVoucherGateTx(tx, {
      supplierId: appRow.supplier_id ?? null,
      rawSnapshot: appRow.inquiry_snapshot_json,
      supplierPnr: appRow.supplier_pnr,
    })

    const balanceDuePkr = Math.max(0, agreedTotalPkr - derivedState.amountPaidPkr)
    const paymentBanner =
      derivedState.paymentStatus === "paid_in_full" && balanceDuePkr === 0
        ? ("PAID IN FULL" as const)
        : ("DEPOSIT VERIFIED — BALANCE DUE" as const)

    return {
      success: true as const,
      voucherToken,
      voucherUrl: `/voucher/${encodeURIComponent(voucherToken)}`,
      paymentBanner,
      amountPaidPkr: derivedState.amountPaidPkr,
      balanceDuePkr,
      voucherHeldForIssuance: supplierVoucherGate.voucherHeldForIssuance,
      emailContext: {
        newlyMintedVoucher: !appRow.voucher_token,
        agreedTotalPkr,
        referenceNumber: appRow.reference_number,
        customerName: appRow.customer_name,
        customerEmail: appRow.customer_email,
      },
    }
  })

  if (!txRes.success) {
    return txRes
  }

  if (txRes.emailContext.newlyMintedVoucher && !txRes.voucherHeldForIssuance) {
    await dispatchBookingLifecycleEmailNonFatal({
      customerEmail: txRes.emailContext.customerEmail,
      customerName: txRes.emailContext.customerName,
      referenceNumber: txRes.emailContext.referenceNumber,
      event: "voucher_unlocked",
      agreedTotalPkr: txRes.emailContext.agreedTotalPkr,
      amountPaidPkr: txRes.amountPaidPkr,
      voucherToken: txRes.voucherToken,
    })
  }

  revalidateDeskAndApplicationPaths(applicationId)
  const { emailContext: _unusedEmailContext, ...voucherResult } = txRes
  void _unusedEmailContext
  return voucherResult
}

/**
 * Loads compatible inventory targets (active future departures, Land-Only packages with both
 * curated `multiHotelOptions` and synced Flight-Matrix `vendor_sync_items` hotel options, and
 * active future group tickets) for the Admin Desk Reassign / Swap Workbench (`FLOW-17`, `Spec 0069`).
 * Redacts supplier identities and masks vendor batch/ticket codes for non-`super_admin` staff (`T-061`).
 */
export async function getCompatibleInventoryTargetsForApplicationAction(
  applicationId: string
): Promise<
  | {
      success: true
      candidates: CompatibleInventoryCandidate[]
    }
  | {
      success: false
      code: "VALIDATION_ERROR" | "NOT_FOUND" | "INTERNAL_ERROR"
      error: string
    }
> {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  const idCheck = z.string().uuid("Invalid application ID").safeParse(applicationId)
  if (!idCheck.success) {
    return {
      success: false,
      code: "VALIDATION_ERROR",
      error: idCheck.error.issues[0]?.message || "Invalid application ID.",
    }
  }

  try {
    const [app] = await db
      .select({
        id: schema.applications.id,
        source: schema.applications.source,
        adults: schema.applications.adults,
        children: schema.applications.children,
        childrenWithoutBed: schema.applications.childrenWithoutBed,
        infants: schema.applications.infants,
        bedAndSeatCount: schema.applications.bedAndSeatCount,
        selectedRoomType: schema.applications.selectedRoomType,
        groupPackageId: schema.applications.groupPackageId,
        groupDepartureId: schema.applications.groupDepartureId,
        groupTicketId: schema.applications.groupTicketId,
      })
      .from(schema.applications)
      .where(eq(schema.applications.id, idCheck.data))
      .limit(1)

    if (!app) {
      return {
        success: false,
        code: "NOT_FOUND",
        error: "Application dossier not found.",
      }
    }

    const todayPkt = getPktTodayIso()
    const seatsNeeded = Math.max(
      1,
      Number(app.bedAndSeatCount ?? app.adults + app.children)
    )
    const childrenWithBed = Math.max(
      0,
      Number(app.children ?? 0) - Number(app.childrenWithoutBed ?? 0)
    )
    const childrenWithoutBed = Math.max(0, Number(app.childrenWithoutBed ?? 0))
    const hotelBedCount = Math.max(1, Number(app.adults ?? 1) + childrenWithBed)
    const bookingRoomType = (app.selectedRoomType ?? "quad") as
      | "sharing"
      | "quint"
      | "quad"
      | "triple"
      | "double"

    const supplierRows = await db
      .select({
        id: schema.suppliers.id,
        name: schema.suppliers.name,
        slug: schema.suppliers.slug,
        vendorAdapter: schema.suppliers.vendorAdapter,
        umrahMarkupMode: schema.suppliers.umrahMarkupMode,
        umrahMarkupValue: schema.suppliers.umrahMarkupValue,
        cwbMarkupValue: schema.suppliers.cwbMarkupValue,
        infantMarkupMode: schema.suppliers.infantMarkupMode,
        infantMarkupValue: schema.suppliers.infantMarkupValue,
        commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
        supportsCommissionDeduction:
          schema.suppliers.supportsCommissionDeduction,
        isActive: schema.suppliers.isActive,
      })
      .from(schema.suppliers)
    const supplierById = new Map(supplierRows.map((s) => [s.id, s]))

    const isTicketBooking =
      app.source === "group_ticket" || Boolean(app.groupTicketId)

    if (isTicketBooking) {
      const ticketRows = await db
        .select()
        .from(schema.groupTickets)
        .where(
          and(
            eq(schema.groupTickets.isActive, true),
            inArray(schema.groupTickets.status, ["open", "filling_fast"]),
            gte(schema.groupTickets.outboundDate, todayPkt)
          )
        )
        .orderBy(asc(schema.groupTickets.outboundDate))
        .limit(80)

      const candidates: CompatibleInventoryCandidate[] = []
      for (const ticket of ticketRows) {
        const sup = ticket.supplierId
          ? (supplierById.get(ticket.supplierId) ?? null)
          : null
        if (sup && sup.isActive === false) continue

        const remaining = Math.max(0, ticket.totalSeats - ticket.bookedSeats)
        const warnings: string[] = []
        if (remaining < seatsNeeded) {
          warnings.push(
            `Only ${remaining} seat(s) left (${seatsNeeded} required).`
          )
        }
        if (app.children > 0 && ticket.allowsChildren === false) {
          warnings.push("Adult-Only fare: children (2–11 yrs) not permitted.")
        }
        if (app.infants > 0 && ticket.allowsInfants === false) {
          warnings.push("Adult-Only fare: infants (<2 yrs) not permitted.")
        }

        const honestSector = buildHonestFlightSector({
          originCode: ticket.originCode,
          destinationCode: ticket.destinationCode,
          isRoundTrip: ticket.isRoundTrip,
          isDirect: ticket.isDirect,
          stopsCount: ticket.stopsCount,
          viaAirportCode: ticket.viaAirportCode,
          segments: parseFlightSegmentsJsonb(ticket.segmentsJson),
          fallbackSector: ticket.sector,
        })

        candidates.push({
          kind: "ticket",
          targetId: ticket.id,
          packageId: null,
          departureId: null,
          ticketId: ticket.id,
          code: isSuperAdmin
            ? ticket.ticketCode
            : maskPublicVendorCode(ticket.ticketCode),
          title: `${ticket.airlineNameSnapshot} · ${honestSector}`,
          packageMode: null,
          departureDate: ticket.outboundDate,
          returnDate: ticket.returnDate ?? null,
          sector: honestSector,
          airlineName: ticket.airlineNameSnapshot,
          outboundFlightNumber: ticket.outboundFlightNumber,
          returnFlightNumber: ticket.returnFlightNumber ?? null,
          isDirect: ticket.isDirect,
          stopsCount: ticket.stopsCount,
          viaAirportCode: ticket.viaAirportCode ?? null,
          seatsRemaining: remaining,
          allowsChildren: ticket.allowsChildren,
          allowsInfants: ticket.allowsInfants,
          roomOccupancyRules: null,
          options: [],
          compatible: warnings.length === 0,
          compatibilityWarnings: warnings,
          supplierId: isSuperAdmin ? (ticket.supplierId ?? null) : null,
          supplierName: isSuperAdmin ? (sup?.name ?? null) : null,
        })
      }

      candidates.sort((a, b) => {
        if (a.compatible !== b.compatible) return a.compatible ? -1 : 1
        return (a.departureDate ?? "9999").localeCompare(
          b.departureDate ?? "9999"
        )
      })
      return { success: true, candidates }
    }

    const [depRows, landOnlyPkgs, airlineRows, cityRows] = await Promise.all([
      db
        .select({
          dep: schema.groupDepartures,
          pkg: schema.groupPackages,
        })
        .from(schema.groupDepartures)
        .innerJoin(
          schema.groupPackages,
          and(
            eq(schema.groupDepartures.packageId, schema.groupPackages.id),
            eq(schema.groupPackages.isActive, true)
          )
        )
        .where(
          and(
            inArray(schema.groupDepartures.status, ["open", "filling_fast"]),
            gte(schema.groupDepartures.departureDate, todayPkt)
          )
        )
        .orderBy(asc(schema.groupDepartures.departureDate))
        .limit(60),
      db
        .select()
        .from(schema.groupPackages)
        .where(
          and(
            eq(schema.groupPackages.isActive, true),
            eq(schema.groupPackages.packageMode, "land_only")
          )
        )
        .orderBy(asc(schema.groupPackages.sortOrder))
        .limit(30),
      db
        .select({
          id: schema.airlines.id,
          name: schema.airlines.name,
        })
        .from(schema.airlines),
      db
        .select({
          id: schema.departureCities.id,
          airportCode: schema.departureCities.airportCode,
        })
        .from(schema.departureCities),
    ])

    const airlineById = new Map(airlineRows.map((a) => [a.id, a.name]))
    const cityById = new Map(cityRows.map((c) => [c.id, c.airportCode]))

    const allPkgIds = Array.from(
      new Set([
        ...depRows.map((r) => r.pkg.id),
        ...landOnlyPkgs.map((p) => p.id),
      ])
    )
    const syncRows =
      allPkgIds.length > 0
        ? await db
            .select({
              publishedPackageId: schema.vendorSyncItems.publishedPackageId,
              status: schema.vendorSyncItems.status,
              payloadJson: schema.vendorSyncItems.payloadJson,
              lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
            })
            .from(schema.vendorSyncItems)
            .where(
              and(
                inArray(schema.vendorSyncItems.publishedPackageId, allPkgIds),
                eq(schema.vendorSyncItems.itemKind, "umrah_package"),
                inArray(schema.vendorSyncItems.status, ["published", "staged"])
              )
            )
        : []

    const syncByPkgId = new Map<string, (typeof syncRows)[number]>()
    for (const row of syncRows) {
      if (!row.publishedPackageId) continue
      const existing = syncByPkgId.get(row.publishedPackageId)
      if (!existing) {
        syncByPkgId.set(row.publishedPackageId, row)
        continue
      }
      const nextBetterStatus =
        existing.status !== "published" && row.status === "published"
      const sameStatusNewer =
        existing.status === row.status &&
        (row.lastSyncedAt?.getTime() ?? 0) >
          (existing.lastSyncedAt?.getTime() ?? 0)
      if (nextBetterStatus || sameStatusNewer) {
        syncByPkgId.set(row.publishedPackageId, row)
      }
    }

    const buildOptionsForPackage = (
      pkg: typeof schema.groupPackages.$inferSelect,
      dep: typeof schema.groupDepartures.$inferSelect | null,
      roomRules: RoomOccupancyRules
    ): CompatibleInventoryOption[] => {
      const sup = pkg.supplierId ? (supplierById.get(pkg.supplierId) ?? null) : null
      const roomValidation = resolveWholeRoomMultipleValidation(
        bookingRoomType,
        hotelBedCount,
        roomRules
      )

      const evaluateOption = (
        opt: Omit<
          CompatibleInventoryOption,
          "compatibleForBooking" | "compatibilityWarnings"
        >
      ): CompatibleInventoryOption => {
        const optWarnings: string[] = []
        if (!roomValidation.valid && roomValidation.message) {
          optWarnings.push(roomValidation.message)
        }
        const tierPrice =
          pickTierPriceFromRecord(bookingRoomType, {
            sharing: opt.sharingPricePkr,
            quint: opt.quintPricePkr,
            quad: opt.quadPricePkr,
            triple: opt.triplePricePkr,
            double: opt.doublePricePkr,
          }) ?? 0
        if (tierPrice <= 0) {
          optWarnings.push(
            `${bookingRoomType.toUpperCase()} room tier is not published on this option.`
          )
        }
        if (childrenWithoutBed > 0 && opt.childWithoutBedPricePkr <= 0) {
          optWarnings.push(
            "Child-Without-Bed pricing is unavailable on this option."
          )
        }
        return {
          ...opt,
          compatibleForBooking: optWarnings.length === 0,
          compatibilityWarnings: optWarnings,
        }
      }

      const multiOpts = parseMultiHotelOptionsJsonb(pkg.multiHotelOptions)
      const optionsOut: CompatibleInventoryOption[] = []

      if (multiOpts.length > 0) {
        optionsOut.push(
          evaluateOption({
            optionCode: buildMatrixOptionCode(
              pkg.id,
              pkg.vendorExternalRef ?? "base"
            ),
            label: pkg.madinahHotelNameSnapshot
              ? `${pkg.makkahHotelNameSnapshot ?? "Makkah Hotel"} & ${pkg.madinahHotelNameSnapshot}`
              : (pkg.makkahHotelNameSnapshot ?? pkg.title),
            makkahHotelName: pkg.makkahHotelNameSnapshot ?? "Makkah Hotel",
            madinahHotelName: pkg.madinahHotelNameSnapshot ?? null,
            makkahNights: pkg.makkahNights,
            madinahNights: pkg.madinahNights,
            makkahOrSimilar: pkg.makkahOrSimilar,
            madinahOrSimilar: pkg.madinahOrSimilar,
            sharingPricePkr: dep?.sharingPriceOverridePkr ?? pkg.sharingPricePkr,
            quintPricePkr: dep?.quintPriceOverridePkr ?? pkg.quintPricePkr,
            quadPricePkr: dep?.quadPriceOverridePkr ?? pkg.quadPricePkr,
            triplePricePkr: dep?.triplePriceOverridePkr ?? pkg.triplePricePkr,
            doublePricePkr: dep?.doublePriceOverridePkr ?? pkg.doublePricePkr,
            childWithoutBedPricePkr: pkg.childWithoutBedPricePkr,
            infantPricePkr: pkg.infantPricePkr,
          })
        )
        for (const opt of multiOpts.slice(0, 49)) {
          optionsOut.push(
            evaluateOption({
              optionCode: opt.pkgCode,
              label: opt.label,
              makkahHotelName: opt.makkahHotelName,
              madinahHotelName: opt.madinahHotelName || null,
              makkahNights: opt.makkahNights ?? pkg.makkahNights,
              madinahNights: opt.madinahNights ?? pkg.madinahNights,
              makkahOrSimilar: opt.makkahOrSimilar === true,
              madinahOrSimilar: opt.madinahOrSimilar === true,
              sharingPricePkr: opt.sharingPricePkr,
              quintPricePkr: opt.quintPricePkr ?? 0,
              quadPricePkr: opt.quadPricePkr,
              triplePricePkr: opt.triplePricePkr,
              doublePricePkr: opt.doublePricePkr,
              childWithoutBedPricePkr:
                opt.childWithoutBedPricePkr ?? pkg.childWithoutBedPricePkr,
              infantPricePkr: opt.infantPricePkr ?? pkg.infantPricePkr,
            })
          )
        }
        return optionsOut
      }

      const syncRow = syncByPkgId.get(pkg.id)
      if (syncRow?.payloadJson) {
        const expanded = expandVendorPayloadHotelOptions(syncRow.payloadJson)
        if (expanded.length > 0) {
          const markupMode =
            pkg.markupMode ?? sup?.umrahMarkupMode ?? "fixed_pkr"
          const markupValue = pkg.markupValue ?? sup?.umrahMarkupValue ?? 0
          const cwbMarkupValue = pkg.hasCustomMarkup
            ? null
            : (sup?.cwbMarkupValue ?? null)
          const infantMarkup = pkg.hasCustomMarkup
            ? undefined
            : sup
              ? {
                  mode: sup.infantMarkupMode,
                  value: sup.infantMarkupValue,
                }
              : undefined
          const commissionDeltaPkr = computeMatrixOptionCommissionDeltaPkr(
            sup,
            typeof syncRow.payloadJson === "object"
              ? (syncRow.payloadJson as Record<string, unknown>)
              : undefined
          )

          for (let i = 0; i < expanded.length && optionsOut.length < 50; i += 1) {
            const opt = expanded[i]!
            const ref = opt.optionRef.trim() || `opt-${i}`
            const netS = adjustMatrixBedNetPkr(
              opt.trueNetPkr.sharing,
              commissionDeltaPkr
            )
            const netQn = adjustMatrixBedNetPkr(
              opt.trueNetPkr.quint,
              commissionDeltaPkr
            )
            const netQ = adjustMatrixBedNetPkr(
              opt.trueNetPkr.quad,
              commissionDeltaPkr
            )
            const netT = adjustMatrixBedNetPkr(
              opt.trueNetPkr.triple,
              commissionDeltaPkr
            )
            const netD = adjustMatrixBedNetPkr(
              opt.trueNetPkr.double,
              commissionDeltaPkr
            )
            const cwbRetail = computeVendorCwbRetailPricePkr(
              opt.trueNetPkr.childWithoutBed,
              markupMode,
              markupValue,
              cwbMarkupValue
            )
            const infRetail =
              typeof opt.trueNetPkr.infant === "number" &&
              opt.trueNetPkr.infant > 0
                ? computeVendorInfantRetailPricePkr(
                    opt.trueNetPkr.infant,
                    markupMode,
                    markupValue,
                    infantMarkup
                  )
                : pkg.infantPricePkr

            optionsOut.push(
              evaluateOption({
                optionCode: buildMatrixOptionCode(pkg.id, ref),
                label: opt.madinahHotel?.name
                  ? `${opt.makkahHotel.name} & ${opt.madinahHotel.name}`
                  : opt.makkahHotel.name,
                makkahHotelName: opt.makkahHotel.name,
                madinahHotelName: opt.madinahHotel?.name ?? null,
                makkahNights: opt.makkahNights,
                madinahNights: opt.madinahNights,
                makkahOrSimilar: opt.makkahHotel.orSimilar === true,
                madinahOrSimilar: opt.madinahHotel?.orSimilar === true,
                sharingPricePkr: computeVendorRetailPricePkr(
                  netS,
                  markupMode,
                  markupValue
                ),
                quintPricePkr: computeVendorRetailPricePkr(
                  netQn,
                  markupMode,
                  markupValue
                ),
                quadPricePkr: computeVendorRetailPricePkr(
                  netQ,
                  markupMode,
                  markupValue
                ),
                triplePricePkr: computeVendorRetailPricePkr(
                  netT,
                  markupMode,
                  markupValue
                ),
                doublePricePkr: computeVendorRetailPricePkr(
                  netD,
                  markupMode,
                  markupValue
                ),
                childWithoutBedPricePkr: cwbRetail,
                infantPricePkr: infRetail,
              })
            )
          }
          return optionsOut
        }
      }

      optionsOut.push(
        evaluateOption({
          optionCode: buildMatrixOptionCode(
            pkg.id,
            pkg.vendorExternalRef ?? "base"
          ),
          label: pkg.madinahHotelNameSnapshot
            ? `${pkg.makkahHotelNameSnapshot ?? "Makkah Hotel"} & ${pkg.madinahHotelNameSnapshot}`
            : (pkg.makkahHotelNameSnapshot ?? pkg.title),
          makkahHotelName: pkg.makkahHotelNameSnapshot ?? "Makkah Hotel",
          madinahHotelName: pkg.madinahHotelNameSnapshot ?? null,
          makkahNights: pkg.makkahNights,
          madinahNights: pkg.madinahNights,
          makkahOrSimilar: pkg.makkahOrSimilar,
          madinahOrSimilar: pkg.madinahOrSimilar,
          sharingPricePkr: dep?.sharingPriceOverridePkr ?? pkg.sharingPricePkr,
          quintPricePkr: dep?.quintPriceOverridePkr ?? pkg.quintPricePkr,
          quadPricePkr: dep?.quadPriceOverridePkr ?? pkg.quadPricePkr,
          triplePricePkr: dep?.triplePriceOverridePkr ?? pkg.triplePricePkr,
          doublePricePkr: dep?.doublePriceOverridePkr ?? pkg.doublePricePkr,
          childWithoutBedPricePkr: pkg.childWithoutBedPricePkr,
          infantPricePkr: pkg.infantPricePkr,
        })
      )
      return optionsOut
    }

    const candidates: CompatibleInventoryCandidate[] = []

    for (const row of depRows) {
      const { dep, pkg } = row
      const sup = pkg.supplierId
        ? (supplierById.get(pkg.supplierId) ?? null)
        : null
      if (sup && sup.isActive === false) continue

      const remaining = Math.max(0, dep.totalSeats - dep.bookedSeats)
      const roomRules = parseRoomOccupancyRulesJsonb(pkg.roomOccupancyRulesJson)
      const options = buildOptionsForPackage(pkg, dep, roomRules)
      const warnings: string[] = []
      if (remaining < seatsNeeded) {
        warnings.push(
          `Only ${remaining} seat(s) left (${seatsNeeded} required).`
        )
      }
      const hasCompatibleOption = options.some((o) => o.compatibleForBooking)
      if (!hasCompatibleOption) {
        warnings.push(
          options[0]?.compatibilityWarnings[0] ??
            `No option matches ${bookingRoomType.toUpperCase()} room & passenger rules.`
        )
      }

      const gatewayCode = cityById.get(dep.departureCityId) ?? "LHE"
      const honestSector = buildHonestFlightSector({
        originCode: gatewayCode,
        destinationCode: dep.arrivalAirportCode || "JED",
        isRoundTrip: Boolean(dep.returnDate || dep.returnFlightNumber),
        isDirect: dep.isDirect,
        stopsCount: dep.stopsCount,
        viaAirportCode: dep.viaAirportCode,
        segments: parseFlightSegmentsJsonb(dep.segmentsJson),
        fallbackSector: dep.routingNote,
      })

      candidates.push({
        kind: "departure",
        targetId: dep.id,
        packageId: pkg.id,
        departureId: dep.id,
        ticketId: null,
        code: isSuperAdmin
          ? dep.batchCode
          : maskPublicVendorCode(dep.batchCode),
        title: pkg.title,
        packageMode: pkg.packageMode,
        departureDate: dep.departureDate,
        returnDate: dep.returnDate,
        sector: honestSector,
        airlineName: pkg.airlineId ? (airlineById.get(pkg.airlineId) ?? null) : null,
        outboundFlightNumber: dep.outboundFlightNumber ?? null,
        returnFlightNumber: dep.returnFlightNumber ?? null,
        isDirect: dep.isDirect,
        stopsCount: dep.stopsCount,
        viaAirportCode: dep.viaAirportCode ?? null,
        seatsRemaining: remaining,
        allowsChildren: true,
        allowsInfants: true,
        roomOccupancyRules: roomRules,
        options,
        compatible: warnings.length === 0,
        compatibilityWarnings: warnings,
        supplierId: isSuperAdmin ? (pkg.supplierId ?? null) : null,
        supplierName: isSuperAdmin ? (sup?.name ?? null) : null,
      })
    }

    for (const pkg of landOnlyPkgs) {
      const sup = pkg.supplierId
        ? (supplierById.get(pkg.supplierId) ?? null)
        : null
      if (sup && sup.isActive === false) continue

      const roomRules = parseRoomOccupancyRulesJsonb(pkg.roomOccupancyRulesJson)
      const options = buildOptionsForPackage(pkg, null, roomRules)
      const warnings: string[] = []
      const hasCompatibleOption = options.some((o) => o.compatibleForBooking)
      if (!hasCompatibleOption) {
        warnings.push(
          options[0]?.compatibilityWarnings[0] ??
            `No option matches ${bookingRoomType.toUpperCase()} room & passenger rules.`
        )
      }

      candidates.push({
        kind: "land_only_package",
        targetId: pkg.id,
        packageId: pkg.id,
        departureId: null,
        ticketId: null,
        code: "LAND-ONLY",
        title: pkg.title,
        packageMode: "land_only",
        departureDate: null,
        returnDate: null,
        sector: "Land-Only (Own Flights)",
        airlineName: null,
        outboundFlightNumber: null,
        returnFlightNumber: null,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        seatsRemaining: null,
        allowsChildren: true,
        allowsInfants: true,
        roomOccupancyRules: roomRules,
        options,
        compatible: warnings.length === 0,
        compatibilityWarnings: warnings,
        supplierId: isSuperAdmin ? (pkg.supplierId ?? null) : null,
        supplierName: isSuperAdmin ? (sup?.name ?? null) : null,
      })
    }

    candidates.sort((a, b) => {
      if (a.compatible !== b.compatible) return a.compatible ? -1 : 1
      return (a.departureDate ?? "9999").localeCompare(
        b.departureDate ?? "9999"
      )
    })

    return { success: true, candidates }
  } catch (err: unknown) {
    return {
      success: false,
      code: "INTERNAL_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "Failed to load compatible inventory targets.",
    }
  }
}

/**
 * Dispatches a direct booking summary email via Resend (`lib/security/mailer.ts`)
 * using `applications.agreedTotalPkr` and status tracker link (`OD-02`, `OD-12`).
 */
export async function sendBookingSummaryEmailAction(rawInput: unknown) {
  const session = await requireAdmin()

  const parsed = sendBookingSummaryEmailSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message || "Invalid email dispatch request.",
    }
  }

  const [app] = await db
    .select({
      id: schema.applications.id,
      referenceNumber: schema.applications.referenceNumber,
      customerName: schema.applications.customerName,
      customerEmail: schema.applications.customerEmail,
      agreedTotalPkr: schema.applications.agreedTotalPkr,
    })
    .from(schema.applications)
    .where(eq(schema.applications.id, parsed.data.applicationId))
    .limit(1)

  if (!app) {
    return {
      success: false as const,
      code: "NOT_FOUND" as const,
      error: "Application not found.",
    }
  }

  const registeredEmail = (app.customerEmail || "").trim()
  const requestedEmail = parsed.data.recipientEmail?.trim() ?? ""
  if (
    requestedEmail &&
    (!registeredEmail ||
      requestedEmail.toLowerCase() !== registeredEmail.toLowerCase())
  ) {
    return {
      success: false as const,
      code: "RECIPIENT_MISMATCH" as const,
      error:
        "Quotation email can only be sent to the booking's registered customer email.",
    }
  }

  const targetEmail = registeredEmail
  if (!targetEmail) {
    return {
      success: false as const,
      code: "MISSING_EMAIL" as const,
      error: "No pilgrim email address is recorded on this dossier.",
    }
  }

  const agreedTotalPkr = Math.max(
    0,
    Math.floor(Number(app.agreedTotalPkr ?? 0))
  )
  if (agreedTotalPkr <= 0) {
    return {
      success: false as const,
      code: "ZERO_TOTAL_FORBIDDEN" as const,
      error: "Save a positive agreed PKR total before emailing the pilgrim.",
    }
  }

  const baseAppUrl = getCanonicalSiteUrl().origin
  const portalUrl = `${baseAppUrl}/track?trackRef=${encodeURIComponent(app.referenceNumber)}`

  let mailRes: mailer.TransactionalEmailResult
  try {
    const sendQuoteFn =
      typeof mailer.sendQuotationEmail === "function"
        ? mailer.sendQuotationEmail
        : undefined
    if (!sendQuoteFn) {
      throw new Error("Quotation email service is unavailable.")
    }
    mailRes = await sendQuoteFn({
      to: targetEmail,
      customerName: app.customerName,
      referenceNumber: app.referenceNumber,
      grandTotalPkr: agreedTotalPkr,
      portalUrl,
    })
  } catch (mailErr: unknown) {
    const error =
      mailErr instanceof Error
        ? mailErr.message
        : "Failed to deliver quotation email."
    logger.warn("sendBookingSummaryEmailAction delivery failed", {
      applicationId: app.id,
      error,
    })
    return {
      success: false as const,
      code: "EMAIL_DELIVERY_FAILED" as const,
      error,
    }
  }

  await recordAuditLog({
    actorId: session.user.id,
    actorRole: session.user.role,
    action: "application.booking_summary.email_sent",
    entityType: "application",
    entityId: app.id,
    after: {
      recipientEmail: targetEmail,
      agreedTotalPkr,
      providerMessageId: mailRes.providerMessageId,
      dryRun: mailRes.dryRun,
    },
  })

  return {
    success: true as const,
    messageId: mailRes.providerMessageId,
    dryRun: mailRes.dryRun,
    recipientEmail: targetEmail,
  }
}

export const sendApplicationQuotationEmailAction = sendBookingSummaryEmailAction

/**
 * Exports PKT-bounded application records directly from `applications` as sanitized CSV (`T-060`, `T-086`, `OD-07`, `OD-12`):
 * - Restricted to `super_admin` (`requireSuperAdmin()`)
 * - Audited via `recordAuditLog()`
 * - Neutralizes CSV formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`, `|`)
 * - Formats timestamps in `Asia/Karachi` PKT
 */
export async function exportApplicationsCsvAction(rawInput?: unknown) {
  const session = await requireSuperAdmin()

  const parsed = exportApplicationsCsvSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Invalid CSV export filters.",
    }
  }

  const filters = parsed.data
  const conditions = []

  if (filters?.status) {
    conditions.push(
      sql`${schema.applications.status}::text = ${filters.status}`
    )
  }
  if (filters?.fromDate) {
    conditions.push(
      gte(
        schema.applications.createdAt,
        new Date(`${filters.fromDate}T00:00:00+05:00`)
      )
    )
  }
  if (filters?.toDate) {
    conditions.push(
      lte(
        schema.applications.createdAt,
        new Date(`${filters.toDate}T23:59:59.999+05:00`)
      )
    )
  }

  const rows = await db
    .select({
      referenceNumber: schema.applications.referenceNumber,
      customerName: schema.applications.customerName,
      customerPhone: schema.applications.customerPhone,
      customerCity: schema.applications.customerCity,
      source: schema.applications.source,
      status: schema.applications.status,
      ksaArrivalDate: schema.applications.ksaArrivalDate,
      ksaDepartureDate: schema.applications.ksaDepartureDate,
      totalPassportCount: schema.applications.totalPassportCount,
      agreedTotalPkr: schema.applications.agreedTotalPkr,
      amountPaidPkr: schema.applications.amountPaidPkr,
      paymentStatus: schema.applications.paymentStatus,
      createdAt: schema.applications.createdAt,
      utmSource: schema.applications.utmSource,
      utmMedium: schema.applications.utmMedium,
      utmCampaign: schema.applications.utmCampaign,
      utmContent: schema.applications.utmContent,
      utmTerm: schema.applications.utmTerm,
      landingPage: schema.applications.landingPage,
      httpReferrer: schema.applications.httpReferrer,
    })
    .from(schema.applications)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.applications.createdAt))
    .limit(5000)

  const headers = [
    "Reference Number",
    "Customer Name",
    "Customer Phone",
    "City",
    "Intake Source",
    "Status",
    "Travel Dates",
    "Total Pilgrims",
    "Agreed Total (PKR)",
    "Amount Paid (PKR)",
    "Payment Status",
    "Submission Date (PKT)",
    "UTM Source",
    "UTM Medium",
    "UTM Campaign",
    "UTM Content",
    "UTM Term",
    "Landing Page",
    "HTTP Referrer",
  ]

  const csvLines: string[] = [
    headers.map((h) => sanitizeCsvCellInternal(h)).join(","),
  ]

  for (const app of rows) {
    const travelDates =
      app.ksaArrivalDate && app.ksaDepartureDate
        ? `${app.ksaArrivalDate} to ${app.ksaDepartureDate}`
        : "Flexible"
    const grandTotal = app.agreedTotalPkr ?? 0
    const amountPaid = app.amountPaidPkr ?? 0
    const paymentStatus = app.paymentStatus ?? "unpaid"

    csvLines.push(
      [
        app.referenceNumber,
        app.customerName,
        app.customerPhone,
        app.customerCity,
        app.source,
        app.status,
        travelDates,
        app.totalPassportCount,
        grandTotal,
        amountPaid,
        paymentStatus,
        formatPktTimestamp(app.createdAt),
        app.utmSource ?? "",
        app.utmMedium ?? "",
        app.utmCampaign ?? "",
        app.utmContent ?? "",
        app.utmTerm ?? "",
        app.landingPage ?? "",
        app.httpReferrer ?? "",
      ]
        .map((cell) => sanitizeCsvCellInternal(cell))
        .join(",")
    )
  }

  await recordAuditLog({
    actorId: session.user.id,
    actorRole: session.user.role,
    action: "applications.csv.export",
    entityType: "application_export",
    entityId: "csv",
    after: {
      exportedRowCount: rows.length,
      filters: filters ?? {},
    },
  })

  const pktDateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())

  return {
    success: true as const,
    rowCount: rows.length,
    filename: `al-ramlah-applications-${pktDateStr}.csv`,
    csvContent: csvLines.join("\n"),
  }
}
