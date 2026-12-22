"use server"

import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { and, desc, eq, gte, lte, sql } from "drizzle-orm"
import { z } from "zod"

import {
  ensureApplicationDocumentPortalUnlockedTx,
  type EnsureDocumentPortalTokenResult,
} from "@/app/actions/pilgrim-documents"
import { db, withTransaction, type DbOrTx } from "@/db"
import * as schema from "@/db/schema"
import {
  type ExtendedApplicationStatus,
} from "@/db/schema/applications"
import {
  inquirySnapshotSchema,
  parseInquirySnapshotJsonb,
  parseMultiHotelOptionsJsonb,
  type InquirySnapshot,
  type InquirySnapshotPricing,
  type InquirySnapshotSwapEvent,
} from "@/db/schema/jsonb-parsers"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import { getCompanyInfo } from "@/lib/company-info"
import {
  evaluateApplicationVendorDrift,
  type ApplicationVendorDriftReport,
} from "@/lib/domain/application-drift"
import { getPktTodayIso } from "@/lib/domain/date-chaining"
import { buildMatrixOptionCode, safeSlice } from "@/lib/domain/inquiry-snapshot"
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
import { expandVendorPayloadHotelOptions } from "@/lib/domain/vendor-sync-compact"
import { logger } from "@/lib/logger"
import * as mailer from "@/lib/security/mailer"
import { getCanonicalSiteUrl } from "@/lib/seo/metadata"
import {
  MAX_IMAGE_OR_DOC_UPLOAD_BYTES,
  RECEIPT_ALLOWED_MIMES,
  verifyManagedR2AssetIntegrity,
} from "@/lib/storage/upload-security"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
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

const reassignUnapprovedApplicationInventorySchema = z
  .object({
    applicationId: z.string().uuid("Invalid application ID"),
    targetDepartureId: z.string().uuid().optional().nullable(),
    targetTicketId: z.string().uuid().optional().nullable(),
    targetOptionCode: z.string().trim().max(160).optional().nullable(),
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
  })
  .superRefine((data, ctx) => {
    const hasDep = Boolean(data.targetDepartureId)
    const hasTicket = Boolean(data.targetTicketId)
    if (hasDep === hasTicket) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDepartureId"],
        message: "Provide exactly one of targetDepartureId or targetTicketId.",
      })
    }
  })

const swapApprovedApplicationInventorySchema = z
  .object({
    applicationId: z.string().uuid("Invalid application ID"),
    targetDepartureId: z.string().uuid().optional().nullable(),
    targetTicketId: z.string().uuid().optional().nullable(),
    targetOptionCode: z.string().trim().max(160).optional().nullable(),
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
  })
  .superRefine((data, ctx) => {
    const hasDep = Boolean(data.targetDepartureId)
    const hasTicket = Boolean(data.targetTicketId)
    if (hasDep === hasTicket) {
      ctx.addIssue({
        code: "custom",
        path: ["targetDepartureId"],
        message: "Provide exactly one of targetDepartureId or targetTicketId.",
      })
    }
  })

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

async function resolveTargetPackageRefsAndNetTx(
  tx: DbOrTx,
  params: {
    targetPkg: {
      id: string
      supplierId: string | null
      vendorExternalRef: string | null
      upstreamSource: string | null
      multiHotelOptions: unknown
      netSharingPkr: number | null
      netQuintPkr: number | null
      netQuadPkr: number | null
      netTriplePkr: number | null
      netDoublePkr: number | null
      netChildWithoutBedPkr: number | null
      netInfantPkr: number | null
    }
    departureVendorExternalRef: string | null
    roomType: InquirySnapshotPricing["selectedRoomType"]
    optionCode: string | null
    pax: {
      adults: number
      childrenWithBed: number
      childrenWithoutBed: number
      infants: number
    }
  }
): Promise<{
  selectedHotelOptionCode: string | null
  vendorExternalRefSnapshot: string | null
  rawOptionRefSnapshot: string | null
  upstreamSourceSnapshot: string | null
  computedNetTotalPkr: number | null
}> {
  const { targetPkg, roomType, optionCode, pax } = params
  const syncRows = (
    await tx
      .select({
        vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
        upstreamSource: schema.vendorSyncItems.upstreamSource,
        status: schema.vendorSyncItems.status,
        payloadJson: schema.vendorSyncItems.payloadJson,
      })
      .from(schema.vendorSyncItems)
      .where(
        and(
          eq(schema.vendorSyncItems.publishedPackageId, targetPkg.id),
          eq(schema.vendorSyncItems.itemKind, "umrah_package")
        )
      )
      .limit(20)
  ).filter(
    (r) => r && (r.status === "published" || r.status === "staged")
  )

  const targetLower = optionCode?.trim().toLowerCase() ?? null
  let unitNet: number | null =
    roomType === "sharing"
      ? targetPkg.netSharingPkr
      : roomType === "quint"
        ? targetPkg.netQuintPkr
        : roomType === "triple"
          ? targetPkg.netTriplePkr
          : roomType === "double"
            ? targetPkg.netDoublePkr
            : targetPkg.netQuadPkr
  let cwbNet: number | null = targetPkg.netChildWithoutBedPkr
  let infantNet: number | null = targetPkg.netInfantPkr
  let matchedVendorExternalRef: string | null = null
  let matchedRawOptionRef: string | null = null
  let matchedUpstreamSource: string | null = null

  if (targetLower) {
    for (const syncRow of syncRows) {
      const expanded = expandVendorPayloadHotelOptions(syncRow.payloadJson)
      for (const opt of expanded) {
        const hashed = buildMatrixOptionCode(
          targetPkg.id,
          opt.optionRef
        ).toLowerCase()
        if (
          opt.optionRef.trim().toLowerCase() === targetLower ||
          hashed === targetLower ||
          opt.title.trim().toLowerCase() === targetLower
        ) {
          matchedVendorExternalRef = syncRow.vendorExternalRef
          matchedRawOptionRef = opt.optionRef
          matchedUpstreamSource = syncRow.upstreamSource ?? null
          const optUnit =
            roomType === "sharing"
              ? opt.trueNetPkr.sharing
              : roomType === "quint"
                ? opt.trueNetPkr.quint
                : roomType === "triple"
                  ? opt.trueNetPkr.triple
                  : roomType === "double"
                    ? opt.trueNetPkr.double
                    : opt.trueNetPkr.quad
          if (typeof optUnit === "number" && optUnit > 0) unitNet = optUnit
          if (typeof opt.trueNetPkr.childWithoutBed === "number") {
            cwbNet = opt.trueNetPkr.childWithoutBed
          }
          if (typeof opt.trueNetPkr.infant === "number") {
            infantNet = opt.trueNetPkr.infant
          }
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
        const optUnit =
          roomType === "sharing"
            ? hit.netSharingPkr
            : roomType === "quint"
              ? hit.netQuintPkr
              : roomType === "triple"
                ? hit.netTriplePkr
                : roomType === "double"
                  ? hit.netDoublePkr
                  : hit.netQuadPkr
        if (typeof optUnit === "number" && optUnit > 0) unitNet = optUnit
      }
    }
  }

  const vendorExternalRefSnapshot = safeSlice(
    matchedVendorExternalRef ??
      targetPkg.vendorExternalRef ??
      params.departureVendorExternalRef ??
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
  // When childrenWithoutBed > 0 and cwbNet is missing or <= 0, fall back
  // conservatively to roundedUnitNet instead of 0 to avoid understating net cost.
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

  const computedNetTotalPkr =
    roundedUnitNet !== null
      ? Math.round(
          (Math.max(0, pax.adults) + Math.max(0, pax.childrenWithBed)) *
            roundedUnitNet +
            cnbCount * effectiveCwbNet +
            Math.max(0, pax.infants) * effectiveInfantNet
        )
      : null

  return {
    selectedHotelOptionCode: safeSlice(optionCode, 160),
    vendorExternalRefSnapshot,
    rawOptionRefSnapshot,
    upstreamSourceSnapshot,
    computedNetTotalPkr,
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
        sql`SELECT id, reference_number, customer_name, customer_email, source::text AS source, status::text AS status, adults, children, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, commission_pkr, supplier_pnr, customer_price_notes, internal_admin_notes, group_package_id, group_departure_id, group_ticket_id, quote_sent_at, approved_at, voucher_token FROM applications WHERE id = ${input.applicationId} FOR UPDATE`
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

    if (!prevVoucherToken && txOutcome.voucherToken) {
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

  const { applicationId, assignedStaffUserId, confirmVendorDrift } = parsed.data
  const isSuperAdmin = session.user.role === "super_admin"
  const targetStatus = parsed.data
    .status as unknown as ExtendedApplicationStatus

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, reference_number, customer_name, customer_email, status::text AS status, adults, children, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, group_package_id, group_departure_id, group_ticket_id, quote_sent_at, approved_at, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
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
          voucherToken: derivedState.voucherUnlocked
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
    if (!txRes.emailContext.prevVoucherToken && txRes.voucherToken) {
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
    if (!txRes.emailContext.prevVoucherToken && txRes.voucherToken) {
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
          supplierPnr: schema.applications.supplierPnr,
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

      return {
        success: true as const,
        applicationId,
        supplierPnr: nextPnr,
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
          : "Failed to update supplier PNR.",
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
    targetTicketId,
    targetOptionCode,
    updatedAgreedTotalPkr,
    updatedSupplierNetCostPkr,
    reason,
  } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, source::text AS source, status::text AS status, bed_and_seat_count, adults, children, children_without_bed, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, departure_city_id, group_package_id, group_departure_id, group_ticket_id, selected_room_type::text AS selected_room_type, selected_hotel_option_code, vendor_external_ref_snapshot, raw_option_ref_snapshot, upstream_source_snapshot, inquiry_snapshot_json, ksa_arrival_date::text AS ksa_arrival_date, ksa_departure_date::text AS ksa_departure_date, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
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
            departure_city_id: string | null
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

      let nextGroupDepartureId = appRow.group_departure_id
      let nextGroupPackageId = appRow.group_package_id
      let nextGroupTicketId = appRow.group_ticket_id
      let nextSupplierId = appRow.supplier_id
      let nextDepartureCityId = appRow.departure_city_id
      let nextKsaArrivalDate = appRow.ksa_arrival_date
      let nextKsaDepartureDate = appRow.ksa_departure_date
      let nextSelectedHotelOptionCode = appRow.selected_hotel_option_code
      let nextVendorExternalRefSnapshot = appRow.vendor_external_ref_snapshot
      let nextRawOptionRefSnapshot = appRow.raw_option_ref_snapshot
      let nextUpstreamSourceSnapshot = appRow.upstream_source_snapshot
      let nextSupplierNetCostPkr = prevSupplierNetCostPkr

      if (targetDepartureId) {
        if (appRow.group_ticket_id) {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot reassign a standalone group ticket booking onto a group package departure batch.",
          }
        }

        const depRes = await tx.execute(
          sql`SELECT id, package_id, departure_city_id, departure_date::text AS departure_date, return_date::text AS return_date, total_seats, booked_seats, status::text AS status, vendor_external_ref FROM group_departures WHERE id = ${targetDepartureId} FOR UPDATE`
        )
        const targetDep = (
          depRes as unknown as {
            rows?: Array<{
              id: string
              package_id: string
              departure_city_id: string
              departure_date: string
              return_date: string
              total_seats: number
              booked_seats: number
              status: "open" | "filling_fast" | "sold_out" | "closed"
              vendor_external_ref: string | null
            }>
          }
        ).rows?.[0]

        if (!targetDep) {
          return {
            success: false as const,
            code: "BATCH_NOT_FOUND" as const,
            error: "Target group departure batch not found.",
          }
        }

        const [targetPkg] = await tx
          .select({
            id: schema.groupPackages.id,
            isActive: schema.groupPackages.isActive,
            supplierId: schema.groupPackages.supplierId,
            vendorExternalRef: schema.groupPackages.vendorExternalRef,
            upstreamSource: schema.groupPackages.upstreamSource,
            multiHotelOptions: schema.groupPackages.multiHotelOptions,
            netSharingPkr: schema.groupPackages.netSharingPkr,
            netQuintPkr: schema.groupPackages.netQuintPkr,
            netQuadPkr: schema.groupPackages.netQuadPkr,
            netTriplePkr: schema.groupPackages.netTriplePkr,
            netDoublePkr: schema.groupPackages.netDoublePkr,
            netChildWithoutBedPkr: schema.groupPackages.netChildWithoutBedPkr,
            netInfantPkr: schema.groupPackages.netInfantPkr,
          })
          .from(schema.groupPackages)
          .where(eq(schema.groupPackages.id, targetDep.package_id))
          .limit(1)

        if (!targetPkg || !targetPkg.isActive) {
          return {
            success: false as const,
            code: "PACKAGE_INACTIVE" as const,
            error:
              "Target departure batch belongs to an inactive group package.",
          }
        }
        if (targetDep.status === "closed") {
          return {
            success: false as const,
            code: "BATCH_CLOSED" as const,
            error: "Target departure batch is closed.",
          }
        }
        if (targetDep.departure_date < todayPkt) {
          return {
            success: false as const,
            code: "BATCH_EXPIRED" as const,
            error: "Target departure batch date has already passed.",
          }
        }
        if (targetDep.total_seats - targetDep.booked_seats < seatsCount) {
          const remaining = Math.max(
            0,
            targetDep.total_seats - targetDep.booked_seats
          )
          return {
            success: false as const,
            code: "INSUFFICIENT_SEATS" as const,
            error: `Target departure batch only has ${remaining} seats left (${seatsCount} required).`,
          }
        }

        const effectiveOptionCode =
          targetOptionCode !== undefined
            ? targetOptionCode?.trim() || null
            : targetPkg.id === appRow.group_package_id
              ? appRow.selected_hotel_option_code
              : null

        const resolvedRefs = await resolveTargetPackageRefsAndNetTx(tx, {
          targetPkg,
          departureVendorExternalRef: targetDep.vendor_external_ref,
          roomType: appRow.selected_room_type ?? "quad",
          optionCode: effectiveOptionCode,
          pax,
        })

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

        nextGroupDepartureId = targetDep.id
        nextGroupPackageId = targetDep.package_id
        nextGroupTicketId = null
        nextDepartureCityId = targetDep.departure_city_id
        nextKsaArrivalDate = targetDep.departure_date
        nextKsaDepartureDate = targetDep.return_date
        nextSelectedHotelOptionCode = resolvedRefs.selectedHotelOptionCode
        nextVendorExternalRefSnapshot = resolvedRefs.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = resolvedRefs.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = resolvedRefs.upstreamSourceSnapshot
        nextSupplierNetCostPkr =
          updatedSupplierNetCostPkr !== undefined &&
          updatedSupplierNetCostPkr !== null
            ? Math.max(0, Math.floor(updatedSupplierNetCostPkr))
            : (resolvedRefs.computedNetTotalPkr ?? prevSupplierNetCostPkr)
      } else if (targetTicketId) {
        if (appRow.group_departure_id) {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot reassign a group package departure booking onto a standalone group ticket.",
          }
        }

        const ticketRes = await tx.execute(
          sql`SELECT id, is_active, outbound_date::text AS outbound_date, return_date::text AS return_date, total_seats, booked_seats, status::text AS status, departure_city_id, supplier_id, ticket_code, vendor_external_ref, upstream_source, net_adult_pkr, net_child_pkr, net_infant_pkr FROM group_tickets WHERE id = ${targetTicketId} FOR UPDATE`
        )
        const targetTicket = (
          ticketRes as unknown as {
            rows?: Array<{
              id: string
              is_active: boolean
              outbound_date: string
              return_date: string | null
              total_seats: number
              booked_seats: number
              status: "open" | "filling_fast" | "sold_out" | "closed"
              departure_city_id: string | null
              supplier_id: string | null
              ticket_code: string
              vendor_external_ref: string | null
              upstream_source: string | null
              net_adult_pkr: number | null
              net_child_pkr: number | null
              net_infant_pkr: number | null
            }>
          }
        ).rows?.[0]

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

        nextSupplierId = targetTicket.supplier_id ?? null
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
            id: targetTicket.id,
            ticketCode: targetTicket.ticket_code,
            vendorExternalRef: targetTicket.vendor_external_ref,
            upstreamSource: targetTicket.upstream_source,
            netAdultPkr:
              targetTicket.net_adult_pkr !== null
                ? Number(targetTicket.net_adult_pkr)
                : null,
            netChildPkr:
              targetTicket.net_child_pkr !== null
                ? Number(targetTicket.net_child_pkr)
                : null,
            netInfantPkr:
              targetTicket.net_infant_pkr !== null
                ? Number(targetTicket.net_infant_pkr)
                : null,
          },
          pax
        )

        nextGroupTicketId = targetTicket.id
        nextGroupDepartureId = null
        nextGroupPackageId = null
        nextDepartureCityId =
          targetTicket.departure_city_id ?? appRow.departure_city_id
        nextKsaArrivalDate = targetTicket.outbound_date
        nextKsaDepartureDate =
          targetTicket.return_date ?? targetTicket.outbound_date
        nextSelectedHotelOptionCode = null
        nextVendorExternalRefSnapshot = resolvedRefs.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = resolvedRefs.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = resolvedRefs.upstreamSourceSnapshot
        nextSupplierNetCostPkr =
          updatedSupplierNetCostPkr !== undefined &&
          updatedSupplierNetCostPkr !== null
            ? Math.max(0, Math.floor(updatedSupplierNetCostPkr))
            : (resolvedRefs.computedNetTotalPkr ?? prevSupplierNetCostPkr)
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

      const updatedSnapshot = appendSwapEventToSnapshot(
        appRow.inquiry_snapshot_json,
        swapEvent,
        {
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
          selectedRoomType: appRow.selected_room_type ?? null,
          totalRetailPkr: nextAgreedTotalPkr,
          totalNetPkr: nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
        }
      )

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
          departureCityId: nextDepartureCityId,
          ksaArrivalDate: nextKsaArrivalDate,
          ksaDepartureDate: nextKsaDepartureDate,
          selectedHotelOptionCode: nextSelectedHotelOptionCode,
          vendorExternalRefSnapshot: nextVendorExternalRefSnapshot,
          rawOptionRefSnapshot: nextRawOptionRefSnapshot,
          upstreamSourceSnapshot: nextUpstreamSourceSnapshot,
          inquirySnapshotJson: updatedSnapshot,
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
            departureCityId: appRow.departure_city_id,
            ksaArrivalDate: appRow.ksa_arrival_date,
            ksaDepartureDate: appRow.ksa_departure_date,
            selectedHotelOptionCode: appRow.selected_hotel_option_code,
            agreedTotalPkr: prevAgreedTotalPkr,
            supplierNetCostPkr: prevSupplierNetCostPkr,
          },
          after: {
            groupDepartureId: nextGroupDepartureId,
            groupPackageId: nextGroupPackageId,
            groupTicketId: nextGroupTicketId,
            supplierId: nextSupplierId,
            departureCityId: nextDepartureCityId,
            ksaArrivalDate: nextKsaArrivalDate,
            ksaDepartureDate: nextKsaDepartureDate,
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
    targetTicketId,
    targetOptionCode,
    updatedAgreedTotalPkr,
    updatedSupplierNetCostPkr,
    reason,
  } = parsed.data

  try {
    const txRes = await withTransaction(async (tx) => {
      const lockedAppResult = await tx.execute(
        sql`SELECT id, source::text AS source, status::text AS status, bed_and_seat_count, adults, children, children_without_bed, infants, agreed_total_pkr, deposit_required_pkr, amount_paid_pkr, payment_status::text AS payment_status, supplier_id, supplier_net_cost_pkr, departure_city_id, group_package_id, group_departure_id, group_ticket_id, selected_room_type::text AS selected_room_type, selected_hotel_option_code, vendor_external_ref_snapshot, raw_option_ref_snapshot, upstream_source_snapshot, inquiry_snapshot_json, ksa_arrival_date::text AS ksa_arrival_date, ksa_departure_date::text AS ksa_departure_date, voucher_token FROM applications WHERE id = ${applicationId} FOR UPDATE`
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
            departure_city_id: string | null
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

      let nextGroupDepartureId = appRow.group_departure_id
      let nextGroupPackageId = appRow.group_package_id
      let nextGroupTicketId = appRow.group_ticket_id
      let nextSupplierId = appRow.supplier_id
      let nextDepartureCityId = appRow.departure_city_id
      let nextKsaArrivalDate = appRow.ksa_arrival_date
      let nextKsaDepartureDate = appRow.ksa_departure_date
      let nextSelectedHotelOptionCode = appRow.selected_hotel_option_code
      let nextVendorExternalRefSnapshot = appRow.vendor_external_ref_snapshot
      let nextRawOptionRefSnapshot = appRow.raw_option_ref_snapshot
      let nextUpstreamSourceSnapshot = appRow.upstream_source_snapshot
      let nextSupplierNetCostPkr = prevSupplierNetCostPkr

      if (targetDepartureId) {
        if (appRow.group_ticket_id) {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot swap a standalone group ticket booking onto a group package departure batch.",
          }
        }
        if (
          appRow.group_departure_id?.toLowerCase() ===
          targetDepartureId.toLowerCase()
        ) {
          return {
            success: false as const,
            code: "SAME_INVENTORY_TARGET" as const,
            error: "Booking is already assigned to this departure batch.",
          }
        }

        const idsToLock = appRow.group_departure_id
          ? Array.from(
              new Set([
                appRow.group_departure_id.toLowerCase(),
                targetDepartureId.toLowerCase(),
              ])
            ).sort()
          : [targetDepartureId.toLowerCase()]

        const lockedDeps = new Map<
          string,
          {
            id: string
            package_id: string
            departure_city_id: string
            departure_date: string
            return_date: string
            total_seats: number
            booked_seats: number
            status: "open" | "filling_fast" | "sold_out" | "closed"
            vendor_external_ref: string | null
          }
        >()

        for (const depId of idsToLock) {
          const depRes = await tx.execute(
            sql`SELECT id, package_id, departure_city_id, departure_date::text AS departure_date, return_date::text AS return_date, total_seats, booked_seats, status::text AS status, vendor_external_ref FROM group_departures WHERE id = ${depId} FOR UPDATE`
          )
          const row = (
            depRes as unknown as {
              rows?: Array<{
                id: string
                package_id: string
                departure_city_id: string
                departure_date: string
                return_date: string
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
                vendor_external_ref: string | null
              }>
            }
          ).rows?.[0]
          if (row) {
            lockedDeps.set(depId, row)
          }
        }

        const targetDep = lockedDeps.get(targetDepartureId.toLowerCase())
        if (!targetDep) {
          return {
            success: false as const,
            code: "BATCH_NOT_FOUND" as const,
            error: "Target group departure batch not found.",
          }
        }

        const [targetPkg] = await tx
          .select({
            id: schema.groupPackages.id,
            isActive: schema.groupPackages.isActive,
            supplierId: schema.groupPackages.supplierId,
            vendorExternalRef: schema.groupPackages.vendorExternalRef,
            upstreamSource: schema.groupPackages.upstreamSource,
            multiHotelOptions: schema.groupPackages.multiHotelOptions,
            netSharingPkr: schema.groupPackages.netSharingPkr,
            netQuintPkr: schema.groupPackages.netQuintPkr,
            netQuadPkr: schema.groupPackages.netQuadPkr,
            netTriplePkr: schema.groupPackages.netTriplePkr,
            netDoublePkr: schema.groupPackages.netDoublePkr,
            netChildWithoutBedPkr: schema.groupPackages.netChildWithoutBedPkr,
            netInfantPkr: schema.groupPackages.netInfantPkr,
          })
          .from(schema.groupPackages)
          .where(eq(schema.groupPackages.id, targetDep.package_id))
          .limit(1)

        if (!targetPkg || !targetPkg.isActive) {
          return {
            success: false as const,
            code: "PACKAGE_INACTIVE" as const,
            error:
              "Target departure batch belongs to an inactive group package.",
          }
        }
        if (targetDep.status === "closed") {
          return {
            success: false as const,
            code: "BATCH_CLOSED" as const,
            error: "Target departure batch is closed.",
          }
        }
        if (targetDep.departure_date < todayPkt) {
          return {
            success: false as const,
            code: "BATCH_EXPIRED" as const,
            error: "Target departure batch date has already passed.",
          }
        }
        if (targetDep.total_seats - targetDep.booked_seats < seatsCount) {
          const remaining = Math.max(
            0,
            targetDep.total_seats - targetDep.booked_seats
          )
          return {
            success: false as const,
            code: "INSUFFICIENT_SEATS" as const,
            error: `Target departure batch only has ${remaining} seats left (${seatsCount} required).`,
          }
        }

        const effectiveOptionCode =
          targetOptionCode !== undefined
            ? targetOptionCode?.trim() || null
            : targetPkg.id === appRow.group_package_id
              ? appRow.selected_hotel_option_code
              : null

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

        const resolvedRefs = await resolveTargetPackageRefsAndNetTx(tx, {
          targetPkg,
          departureVendorExternalRef: targetDep.vendor_external_ref,
          roomType: appRow.selected_room_type ?? "quad",
          optionCode: effectiveOptionCode,
          pax,
        })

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

        const oldDep = appRow.group_departure_id
          ? lockedDeps.get(appRow.group_departure_id.toLowerCase())
          : undefined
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

        const targetBooked = targetDep.booked_seats + seatsCount
        const targetStatus = computeInventorySeatStatus({
          totalSeats: targetDep.total_seats,
          bookedSeats: targetBooked,
          currentStatus: targetDep.status,
          preserveClosed: false,
        })
        await tx
          .update(schema.groupDepartures)
          .set({
            bookedSeats: targetBooked,
            status: targetStatus,
            updatedAt: now,
          })
          .where(eq(schema.groupDepartures.id, targetDep.id))

        nextGroupDepartureId = targetDep.id
        nextGroupPackageId = targetDep.package_id
        nextGroupTicketId = null
        nextDepartureCityId = targetDep.departure_city_id
        nextKsaArrivalDate = targetDep.departure_date
        nextKsaDepartureDate = targetDep.return_date
        nextSelectedHotelOptionCode = resolvedRefs.selectedHotelOptionCode
        nextVendorExternalRefSnapshot = resolvedRefs.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = resolvedRefs.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = resolvedRefs.upstreamSourceSnapshot
        nextSupplierNetCostPkr = candidateNetCostPkr
      } else if (targetTicketId) {
        if (appRow.group_departure_id) {
          return {
            success: false as const,
            code: "INVALID_INVENTORY_TARGET" as const,
            error:
              "Cannot swap a group package departure booking onto a standalone group ticket.",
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
            return_date: string | null
            total_seats: number
            booked_seats: number
            status: "open" | "filling_fast" | "sold_out" | "closed"
            departure_city_id: string | null
            supplier_id: string | null
            ticket_code: string
            vendor_external_ref: string | null
            upstream_source: string | null
            net_adult_pkr: number | null
            net_child_pkr: number | null
            net_infant_pkr: number | null
          }
        >()

        for (const ticketId of idsToLock) {
          const ticketRes = await tx.execute(
            sql`SELECT id, is_active, outbound_date::text AS outbound_date, return_date::text AS return_date, total_seats, booked_seats, status::text AS status, departure_city_id, supplier_id, ticket_code, vendor_external_ref, upstream_source, net_adult_pkr, net_child_pkr, net_infant_pkr FROM group_tickets WHERE id = ${ticketId} FOR UPDATE`
          )
          const row = (
            ticketRes as unknown as {
              rows?: Array<{
                id: string
                is_active: boolean
                outbound_date: string
                return_date: string | null
                total_seats: number
                booked_seats: number
                status: "open" | "filling_fast" | "sold_out" | "closed"
                departure_city_id: string | null
                supplier_id: string | null
                ticket_code: string
                vendor_external_ref: string | null
                upstream_source: string | null
                net_adult_pkr: number | null
                net_child_pkr: number | null
                net_infant_pkr: number | null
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

        nextSupplierId = targetTicket.supplier_id ?? null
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
            id: targetTicket.id,
            ticketCode: targetTicket.ticket_code,
            vendorExternalRef: targetTicket.vendor_external_ref,
            upstreamSource: targetTicket.upstream_source,
            netAdultPkr:
              targetTicket.net_adult_pkr !== null
                ? Number(targetTicket.net_adult_pkr)
                : null,
            netChildPkr:
              targetTicket.net_child_pkr !== null
                ? Number(targetTicket.net_child_pkr)
                : null,
            netInfantPkr:
              targetTicket.net_infant_pkr !== null
                ? Number(targetTicket.net_infant_pkr)
                : null,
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

        nextGroupTicketId = targetTicket.id
        nextGroupDepartureId = null
        nextGroupPackageId = null
        nextDepartureCityId =
          targetTicket.departure_city_id ?? appRow.departure_city_id
        nextKsaArrivalDate = targetTicket.outbound_date
        nextKsaDepartureDate =
          targetTicket.return_date ?? targetTicket.outbound_date
        nextSelectedHotelOptionCode = null
        nextVendorExternalRefSnapshot = resolvedRefs.vendorExternalRefSnapshot
        nextRawOptionRefSnapshot = resolvedRefs.rawOptionRefSnapshot
        nextUpstreamSourceSnapshot = resolvedRefs.upstreamSourceSnapshot
        nextSupplierNetCostPkr = candidateNetCostPkr
      }

      const depositRequiredPkr = Math.max(
        0,
        Math.floor(Number(appRow.deposit_required_pkr ?? 0))
      )
      const nextCommissionPkr =
        nextSupplierNetCostPkr > 0
          ? Math.max(0, nextAgreedTotalPkr - nextSupplierNetCostPkr)
          : 0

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

      const updatedSnapshot = appendSwapEventToSnapshot(
        appRow.inquiry_snapshot_json,
        swapEvent,
        {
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
          selectedRoomType: appRow.selected_room_type ?? null,
          totalRetailPkr: nextAgreedTotalPkr,
          totalNetPkr: nextSupplierNetCostPkr > 0 ? nextSupplierNetCostPkr : null,
        }
      )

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
          departureCityId: nextDepartureCityId,
          ksaArrivalDate: nextKsaArrivalDate,
          ksaDepartureDate: nextKsaDepartureDate,
          selectedHotelOptionCode: nextSelectedHotelOptionCode,
          vendorExternalRefSnapshot: nextVendorExternalRefSnapshot,
          rawOptionRefSnapshot: nextRawOptionRefSnapshot,
          upstreamSourceSnapshot: nextUpstreamSourceSnapshot,
          inquirySnapshotJson: updatedSnapshot,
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
            departureCityId: appRow.departure_city_id,
            ksaArrivalDate: appRow.ksa_arrival_date,
            ksaDepartureDate: appRow.ksa_departure_date,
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
            departureCityId: nextDepartureCityId,
            ksaArrivalDate: nextKsaArrivalDate,
            ksaDepartureDate: nextKsaDepartureDate,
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

  if (txRes.emailContext.newlyMintedVoucher) {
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
