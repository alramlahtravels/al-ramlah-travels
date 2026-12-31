"use server"

import { and, eq, inArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db, withTransaction } from "@/db"
import { applications, applicationTravellers } from "@/db/schema/applications"
import { auditLogs } from "@/db/schema/audit-logs"
import {
  bookingFulfillmentLines,
  flightScheduleAlerts,
  supplierPaymentAllocations,
  supplierPayments,
} from "@/db/schema/fulfillment"
import type {
  SupplierPayableStatus,
  TravellerOperationalStatus,
  TravellerVisaStatus,
} from "@/db/schema/shared-enums"
import { suppliers } from "@/db/schema/suppliers"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import {
  computeFulfillmentLinePayableState,
  computePaymentAllocationPlan,
  evaluatePassport180DayRule,
  isDuplicateBankReferenceError,
  type FulfillmentLineRecord,
  type Passport180DayEvaluation,
} from "@/lib/domain/v2-admin-ops"
import {
  acknowledgeScheduleAlertSchema,
  allocateSupplierPaymentSchema,
  createFulfillmentLineSchema,
  recordSupplierPaymentSchema,
  updateFulfillmentLineSchema,
  updateTravellerOpsSchema,
  voidSupplierPaymentSchema,
} from "@/lib/validations/v2-admin-ops"

export interface FulfillmentActionError {
  readonly ok: false
  readonly error: string
  readonly status?: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
  readonly duplicateBankReference?: boolean
  readonly requiresPassportOverride?: boolean
  readonly passportCheck?: Passport180DayEvaluation
}

export type FulfillmentActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | FulfillmentActionError

export interface SupplierPaymentSummary {
  readonly id: string
  readonly supplierId: string
  readonly entryType: "payment" | "refund" | "credit_note"
  readonly amountPkr: number
  readonly unallocatedPkr: number
  readonly totalAllocatedPkr: number
  readonly bankReference: string | null
  readonly duplicateBankRefOverride: boolean
  readonly voidedAtIso: string | null
  readonly createdAtIso: string
}

export interface TravellerOpsSummary {
  readonly travellerId: string
  readonly applicationId: string
  readonly fullName: string | null
  readonly passportNumber: string | null
  readonly passportExpiryDate: string | null
  readonly expiryOverrideByStaff: boolean
  readonly expiryOverrideReason: string | null
  readonly travellerStatus: TravellerOperationalStatus
  readonly visaStatus: TravellerVisaStatus
  readonly eVisaNumber: string | null
  readonly eTicketNumber: string | null
  readonly roomGroupLabel: string | null
  readonly passportCheck: Passport180DayEvaluation
}

function toFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "form"
    if (!map[key]) map[key] = []
    map[key].push(issue.message)
  }
  return map
}

async function safeRequireSuperAdmin(): Promise<
  | { readonly ok: true; readonly session: Awaited<ReturnType<typeof requireSuperAdmin>> }
  | FulfillmentActionError
> {
  try {
    const session = await requireSuperAdmin()
    return { ok: true, session }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Forbidden: Super Admin required"
    return {
      ok: false,
      status: message.startsWith("Unauthorized") ? 401 : 403,
      error: message,
    }
  }
}

function toFulfillmentLineRecord(
  row: typeof bookingFulfillmentLines.$inferSelect,
  supplierName: string
): FulfillmentLineRecord {
  const payable = computeFulfillmentLinePayableState({
    netPayableAmount: Number(row.netPayableAmount),
    roeAtBooking: Number(row.roeAtBooking),
    paidToSupplierPkr: row.paidToSupplierPkr,
    supplierCancellationFeePkr: row.supplierCancellationFeePkr,
    supplierRefundReceivedPkr: row.supplierRefundReceivedPkr,
    fxVariancePkr: row.fxVariancePkr,
    isCancelled: row.payableStatus === "cancelled",
  })

  return {
    id: row.id,
    applicationId: row.applicationId,
    supplierId: row.supplierId,
    supplierName,
    lineKind: row.lineKind,
    description: row.description,
    supplierBookingRef: row.supplierBookingRef,
    seatFulfillmentMode: row.seatFulfillmentMode,
    holdExpiresAtIso: row.holdExpiresAt?.toISOString() ?? null,
    currency: row.currency,
    netPayableAmount: Number(row.netPayableAmount),
    roeAtBooking: Number(row.roeAtBooking),
    netPayablePkr: row.netPayablePkr,
    paidToSupplierPkr: row.paidToSupplierPkr,
    balanceDuePkr: payable.balanceDuePkr,
    payableStatus: row.payableStatus,
    refundPending: payable.refundPending,
    refundDuePkr: payable.refundDuePkr,
    quoteDriftPkr: row.quoteDriftPkr,
    supplierCancellationFeePkr: row.supplierCancellationFeePkr,
    supplierRefundReceivedPkr: row.supplierRefundReceivedPkr,
    fxVariancePkr: row.fxVariancePkr,
    version: row.version,
    notes: row.notes,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  }
}

export async function createFulfillmentLineAction(
  input: unknown
): Promise<FulfillmentActionResult<FulfillmentLineRecord>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = createFulfillmentLineSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted fulfillment line fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const [supplier] = await db
      .select({ id: suppliers.id, name: suppliers.name })
      .from(suppliers)
      .where(eq(suppliers.id, parsed.data.supplierId))
      .limit(1)
    if (!supplier) {
      return { ok: false, status: 404, error: "Selected supplier not found." }
    }

    const payable = computeFulfillmentLinePayableState({
      netPayableAmount: parsed.data.netPayableAmount,
      roeAtBooking:
        parsed.data.currency === "PKR" ? 1 : parsed.data.roeAtBooking,
      paidToSupplierPkr: 0,
    })

    const created = await withTransaction(async (tx) => {
      const [row] = await tx
        .insert(bookingFulfillmentLines)
        .values({
          applicationId: parsed.data.applicationId,
          supplierId: parsed.data.supplierId,
          lineKind: parsed.data.lineKind,
          description: parsed.data.description,
          supplierBookingRef: parsed.data.supplierBookingRef ?? null,
          seatFulfillmentMode: parsed.data.seatFulfillmentMode,
          holdExpiresAt: parsed.data.holdExpiresAt
            ? new Date(parsed.data.holdExpiresAt)
            : null,
          currency: parsed.data.currency,
          netPayableAmount: parsed.data.netPayableAmount,
          roeAtBooking:
            parsed.data.currency === "PKR" ? 1 : parsed.data.roeAtBooking,
          netPayablePkr: payable.netPayablePkr,
          paidToSupplierPkr: 0,
          payableStatus: payable.payableStatus,
          quoteDriftPkr: parsed.data.quoteDriftPkr,
          notes: parsed.data.notes ?? null,
        })
        .returning()

      if (!row) {
        throw new Error("booking_fulfillment_lines insert returned no row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "fulfillment_line_created",
        entityType: "booking_fulfillment_line",
        entityId: row.id,
        afterJson: {
          applicationId: row.applicationId,
          supplierId: row.supplierId,
          lineKind: row.lineKind,
          netPayablePkr: row.netPayablePkr,
          seatFulfillmentMode: row.seatFulfillmentMode,
        },
      })

      return row
    })

    revalidatePath(`/admin/applications/${parsed.data.applicationId}`)
    revalidatePath("/admin/desk/payables")
    revalidatePath("/admin")
    return { ok: true, data: toFulfillmentLineRecord(created, supplier.name) }
  } catch (err) {
    console.error("[fulfillment] createFulfillmentLineAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to create fulfillment line right now.",
    }
  }
}

export async function updateFulfillmentLineAction(
  input: unknown
): Promise<FulfillmentActionResult<FulfillmentLineRecord>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = updateFulfillmentLineSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted fulfillment line fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const result = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          line: bookingFulfillmentLines,
          supplierName: suppliers.name,
        })
        .from(bookingFulfillmentLines)
        .innerJoin(
          suppliers,
          eq(bookingFulfillmentLines.supplierId, suppliers.id)
        )
        .where(eq(bookingFulfillmentLines.id, parsed.data.lineId))
        .limit(1)

      if (!existing) {
        return {
          ok: false as const,
          status: 404,
          error: "Fulfillment line not found.",
        }
      }

      const curr = existing.line
      if (curr.version !== parsed.data.expectedVersion) {
        return {
          ok: false as const,
          status: 409,
          error:
            "This fulfillment line was modified by another session. Refresh and try again.",
        }
      }

      const nextCurrency = parsed.data.currency ?? curr.currency
      const nextNetAmount =
        parsed.data.netPayableAmount ?? Number(curr.netPayableAmount)
      const nextRoe =
        nextCurrency === "PKR"
          ? 1
          : (parsed.data.roeAtBooking ?? Number(curr.roeAtBooking))
      const nextCancelFee =
        parsed.data.supplierCancellationFeePkr ??
        curr.supplierCancellationFeePkr
      const nextRefundReceived =
        parsed.data.supplierRefundReceivedPkr ?? curr.supplierRefundReceivedPkr
      const nextIsCancelled =
        parsed.data.isCancelled ?? curr.payableStatus === "cancelled"
      const payable = computeFulfillmentLinePayableState({
        netPayableAmount: nextNetAmount,
        roeAtBooking: nextRoe,
        paidToSupplierPkr: curr.paidToSupplierPkr,
        supplierCancellationFeePkr: nextCancelFee,
        supplierRefundReceivedPkr: nextRefundReceived,
        fxVariancePkr: parsed.data.fxVariancePkr ?? curr.fxVariancePkr,
        isCancelled: nextIsCancelled,
      })

      const [updated] = await tx
        .update(bookingFulfillmentLines)
        .set({
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description }
            : {}),
          ...(parsed.data.supplierBookingRef !== undefined
            ? { supplierBookingRef: parsed.data.supplierBookingRef }
            : {}),
          ...(parsed.data.seatFulfillmentMode !== undefined
            ? { seatFulfillmentMode: parsed.data.seatFulfillmentMode }
            : {}),
          ...(parsed.data.holdExpiresAt !== undefined
            ? {
                holdExpiresAt: parsed.data.holdExpiresAt
                  ? new Date(parsed.data.holdExpiresAt)
                  : null,
              }
            : {}),
          currency: nextCurrency,
          netPayableAmount: nextNetAmount,
          roeAtBooking: nextRoe,
          netPayablePkr: payable.netPayablePkr,
          payableStatus: payable.payableStatus,
          ...(parsed.data.quoteDriftPkr !== undefined
            ? { quoteDriftPkr: parsed.data.quoteDriftPkr }
            : {}),
          supplierCancellationFeePkr: nextCancelFee,
          supplierRefundReceivedPkr: nextRefundReceived,
          fxVariancePkr: payable.fxVariancePkr,
          ...(parsed.data.notes !== undefined
            ? { notes: parsed.data.notes }
            : {}),
          version: curr.version + 1,
        })
        .where(
          and(
            eq(bookingFulfillmentLines.id, curr.id),
            eq(bookingFulfillmentLines.version, parsed.data.expectedVersion)
          )
        )
        .returning()

      if (!updated) {
        return {
          ok: false as const,
          status: 409,
          error:
            "Concurrent update detected on this fulfillment line. Please refresh and retry.",
        }
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "fulfillment_line_updated",
        entityType: "booking_fulfillment_line",
        entityId: updated.id,
        beforeJson: {
          version: curr.version,
          netPayablePkr: curr.netPayablePkr,
          payableStatus: curr.payableStatus,
        },
        afterJson: {
          version: updated.version,
          netPayablePkr: updated.netPayablePkr,
          payableStatus: updated.payableStatus,
        },
      })

      return {
        ok: true as const,
        data: toFulfillmentLineRecord(updated, existing.supplierName),
      }
    })

    if (result.ok) {
      revalidatePath(`/admin/applications/${result.data.applicationId}`)
      revalidatePath("/admin/desk/payables")
      revalidatePath("/admin")
    }
    return result
  } catch (err) {
    console.error("[fulfillment] updateFulfillmentLineAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to update fulfillment line right now.",
    }
  }
}

export async function recordSupplierPaymentAction(
  input: unknown
): Promise<FulfillmentActionResult<SupplierPaymentSummary>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = recordSupplierPaymentSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted supplier payment fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const plan = computePaymentAllocationPlan(
    parsed.data.amountPkr,
    parsed.data.allocations
  )
  if (!plan.ok) {
    return { ok: false, status: 422, error: plan.error }
  }

  const cleanBankRef =
    parsed.data.bankReference && parsed.data.bankReference.trim().length > 0
      ? parsed.data.bankReference.trim()
      : null

  try {
    const now = new Date()
    const created = await withTransaction(async (tx) => {
      const targetLineIds = parsed.data.allocations.map(
        (a) => a.fulfillmentLineId
      )
      const lockedLinesMap = new Map<
        string,
        typeof bookingFulfillmentLines.$inferSelect
      >()

      if (targetLineIds.length > 0) {
        const lines = await tx
          .select()
          .from(bookingFulfillmentLines)
          .where(inArray(bookingFulfillmentLines.id, targetLineIds))
          .for("update")

        for (const line of lines) {
          if (line.supplierId !== parsed.data.supplierId) {
            return {
              ok: false as const,
              status: 422,
              error:
                "All allocated fulfillment lines must belong to the selected supplier.",
            }
          }
          lockedLinesMap.set(line.id, line)
        }

        if (lockedLinesMap.size !== targetLineIds.length) {
          return {
            ok: false as const,
            status: 404,
            error: "One or more allocated fulfillment lines were not found.",
          }
        }
      }

      const [paymentRow] = await tx
        .insert(supplierPayments)
        .values({
          supplierId: parsed.data.supplierId,
          entryType: parsed.data.entryType,
          amountPkr: parsed.data.amountPkr,
          unallocatedPkr: plan.unallocatedPkr,
          paymentMethod: parsed.data.paymentMethod,
          bankReference: cleanBankRef,
          duplicateBankRefOverrideById: parsed.data.duplicateBankRefOverride
            ? session.user.id
            : null,
          sourceFulfillmentLineId: parsed.data.sourceFulfillmentLineId ?? null,
          receiptR2Key: parsed.data.receiptR2Key ?? null,
          notes: parsed.data.notes ?? null,
          recordedById: session.user.id,
          verifiedById: session.user.id,
          verifiedAt: now,
        })
        .returning()

      if (!paymentRow) {
        throw new Error("supplier_payments insert returned no row.")
      }

      for (const alloc of parsed.data.allocations) {
        await tx.insert(supplierPaymentAllocations).values({
          supplierPaymentId: paymentRow.id,
          fulfillmentLineId: alloc.fulfillmentLineId,
          allocatedPkr: alloc.allocatedPkr,
          allocatedById: session.user.id,
        })

        const line = lockedLinesMap.get(alloc.fulfillmentLineId)!
        const nextPaid = line.paidToSupplierPkr + alloc.allocatedPkr
        const payable = computeFulfillmentLinePayableState({
          netPayableAmount: Number(line.netPayableAmount),
          roeAtBooking: Number(line.roeAtBooking),
          paidToSupplierPkr: nextPaid,
          supplierCancellationFeePkr: line.supplierCancellationFeePkr,
          supplierRefundReceivedPkr: line.supplierRefundReceivedPkr,
          fxVariancePkr: line.fxVariancePkr,
          isCancelled: line.payableStatus === "cancelled",
        })

        await tx
          .update(bookingFulfillmentLines)
          .set({
            paidToSupplierPkr: nextPaid,
            payableStatus: payable.payableStatus,
            version: line.version + 1,
          })
          .where(eq(bookingFulfillmentLines.id, line.id))
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "supplier_payment_recorded",
        entityType: "supplier_payment",
        entityId: paymentRow.id,
        afterJson: {
          supplierId: paymentRow.supplierId,
          entryType: paymentRow.entryType,
          amountPkr: paymentRow.amountPkr,
          unallocatedPkr: paymentRow.unallocatedPkr,
          allocationCount: parsed.data.allocations.length,
          bankReference: cleanBankRef,
          duplicateBankRefOverride: parsed.data.duplicateBankRefOverride,
        },
      })

      return {
        ok: true as const,
        data: {
          id: paymentRow.id,
          supplierId: paymentRow.supplierId,
          entryType: paymentRow.entryType,
          amountPkr: paymentRow.amountPkr,
          unallocatedPkr: paymentRow.unallocatedPkr,
          totalAllocatedPkr: plan.totalAllocatedPkr,
          bankReference: paymentRow.bankReference,
          duplicateBankRefOverride:
            paymentRow.duplicateBankRefOverrideById !== null,
          voidedAtIso: null,
          createdAtIso: paymentRow.createdAt.toISOString(),
        },
      }
    })

    if (created.ok) {
      revalidatePath("/admin/desk/payables")
      revalidatePath("/admin")
    }
    return created
  } catch (err) {
    if (isDuplicateBankReferenceError(err)) {
      return {
        ok: false,
        status: 409,
        duplicateBankReference: true,
        error:
          "Bank reference TRN already exists on an active supplier payment. Confirm override only if this is an intentional split/reuse.",
      }
    }
    console.error("[fulfillment] recordSupplierPaymentAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to record supplier payment right now.",
    }
  }
}

export async function allocateSupplierPaymentAction(
  input: unknown
): Promise<FulfillmentActionResult<SupplierPaymentSummary>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = allocateSupplierPaymentSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted wallet allocation fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const result = await withTransaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(supplierPayments)
        .where(eq(supplierPayments.id, parsed.data.supplierPaymentId))
        .for("update")

      if (!payment) {
        return {
          ok: false as const,
          status: 404,
          error: "Supplier payment not found.",
        }
      }
      if (payment.voidedAt) {
        return {
          ok: false as const,
          status: 422,
          error: "Cannot allocate funds from a voided supplier payment.",
        }
      }

      const plan = computePaymentAllocationPlan(
        payment.unallocatedPkr,
        parsed.data.allocations
      )
      if (!plan.ok) {
        return { ok: false as const, status: 422, error: plan.error }
      }

      const targetLineIds = parsed.data.allocations.map(
        (a) => a.fulfillmentLineId
      )
      const lines = await tx
        .select()
        .from(bookingFulfillmentLines)
        .where(inArray(bookingFulfillmentLines.id, targetLineIds))
        .for("update")

      const lineMap = new Map<string, typeof bookingFulfillmentLines.$inferSelect>()
      for (const line of lines) {
        if (line.supplierId !== payment.supplierId) {
          return {
            ok: false as const,
            status: 422,
            error:
              "All allocated fulfillment lines must belong to the same supplier as the payment.",
          }
        }
        lineMap.set(line.id, line)
      }
      if (lineMap.size !== targetLineIds.length) {
        return {
          ok: false as const,
          status: 404,
          error: "One or more fulfillment lines were not found.",
        }
      }

      const existingAllocs = await tx
        .select()
        .from(supplierPaymentAllocations)
        .where(eq(supplierPaymentAllocations.supplierPaymentId, payment.id))
      const existingAllocByLine = new Map(
        existingAllocs.map((a) => [a.fulfillmentLineId, a])
      )

      for (const alloc of parsed.data.allocations) {
        const prev = existingAllocByLine.get(alloc.fulfillmentLineId)
        if (prev) {
          await tx
            .update(supplierPaymentAllocations)
            .set({ allocatedPkr: prev.allocatedPkr + alloc.allocatedPkr })
            .where(eq(supplierPaymentAllocations.id, prev.id))
        } else {
          await tx.insert(supplierPaymentAllocations).values({
            supplierPaymentId: payment.id,
            fulfillmentLineId: alloc.fulfillmentLineId,
            allocatedPkr: alloc.allocatedPkr,
            allocatedById: session.user.id,
          })
        }

        const line = lineMap.get(alloc.fulfillmentLineId)!
        const nextPaid = line.paidToSupplierPkr + alloc.allocatedPkr
        const payable = computeFulfillmentLinePayableState({
          netPayableAmount: Number(line.netPayableAmount),
          roeAtBooking: Number(line.roeAtBooking),
          paidToSupplierPkr: nextPaid,
          supplierCancellationFeePkr: line.supplierCancellationFeePkr,
          supplierRefundReceivedPkr: line.supplierRefundReceivedPkr,
          fxVariancePkr: line.fxVariancePkr,
          isCancelled: line.payableStatus === "cancelled",
        })

        await tx
          .update(bookingFulfillmentLines)
          .set({
            paidToSupplierPkr: nextPaid,
            payableStatus: payable.payableStatus,
            version: line.version + 1,
          })
          .where(eq(bookingFulfillmentLines.id, line.id))
      }

      const nextUnallocated = payment.unallocatedPkr - plan.totalAllocatedPkr
      await tx
        .update(supplierPayments)
        .set({ unallocatedPkr: nextUnallocated })
        .where(eq(supplierPayments.id, payment.id))

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "supplier_payment_allocated",
        entityType: "supplier_payment",
        entityId: payment.id,
        afterJson: {
          newlyAllocatedPkr: plan.totalAllocatedPkr,
          unallocatedPkr: nextUnallocated,
          allocationCount: parsed.data.allocations.length,
        },
      })

      return {
        ok: true as const,
        data: {
          id: payment.id,
          supplierId: payment.supplierId,
          entryType: payment.entryType,
          amountPkr: payment.amountPkr,
          unallocatedPkr: nextUnallocated,
          totalAllocatedPkr: payment.amountPkr - nextUnallocated,
          bankReference: payment.bankReference,
          duplicateBankRefOverride:
            payment.duplicateBankRefOverrideById !== null,
          voidedAtIso: null,
          createdAtIso: payment.createdAt.toISOString(),
        },
      }
    })

    if (result.ok) {
      revalidatePath("/admin/desk/payables")
      revalidatePath("/admin")
    }
    return result
  } catch (err) {
    console.error("[fulfillment] allocateSupplierPaymentAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to allocate supplier wallet credit right now.",
    }
  }
}

export async function voidSupplierPaymentAction(
  input: unknown
): Promise<FulfillmentActionResult<{ supplierPaymentId: string; reversedLineCount: number }>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = voidSupplierPaymentSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error:
        parsed.error.issues[0]?.message ??
        "Void reason must be at least 5 characters.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const result = await withTransaction(async (tx) => {
      const [payment] = await tx
        .select()
        .from(supplierPayments)
        .where(eq(supplierPayments.id, parsed.data.supplierPaymentId))
        .for("update")

      if (!payment) {
        return {
          ok: false as const,
          status: 404,
          error: "Supplier payment not found.",
        }
      }
      if (payment.voidedAt) {
        return {
          ok: false as const,
          status: 422,
          error: "This supplier payment is already voided.",
        }
      }

      const allocations = await tx
        .select()
        .from(supplierPaymentAllocations)
        .where(eq(supplierPaymentAllocations.supplierPaymentId, payment.id))

      if (allocations.length > 0) {
        const lineIds = allocations.map((a) => a.fulfillmentLineId)
        const lines = await tx
          .select()
          .from(bookingFulfillmentLines)
          .where(inArray(bookingFulfillmentLines.id, lineIds))
          .for("update")
        const lineMap = new Map(lines.map((l) => [l.id, l]))

        for (const alloc of allocations) {
          const line = lineMap.get(alloc.fulfillmentLineId)
          if (!line) continue
          const nextPaid = Math.max(0, line.paidToSupplierPkr - alloc.allocatedPkr)
          const payable = computeFulfillmentLinePayableState({
            netPayableAmount: Number(line.netPayableAmount),
            roeAtBooking: Number(line.roeAtBooking),
            paidToSupplierPkr: nextPaid,
            supplierCancellationFeePkr: line.supplierCancellationFeePkr,
            supplierRefundReceivedPkr: line.supplierRefundReceivedPkr,
            fxVariancePkr: line.fxVariancePkr,
            isCancelled: line.payableStatus === "cancelled",
          })

          await tx
            .update(bookingFulfillmentLines)
            .set({
              paidToSupplierPkr: nextPaid,
              payableStatus: payable.payableStatus as SupplierPayableStatus,
              version: line.version + 1,
            })
            .where(eq(bookingFulfillmentLines.id, line.id))
        }

        await tx
          .delete(supplierPaymentAllocations)
          .where(eq(supplierPaymentAllocations.supplierPaymentId, payment.id))
      }

      const now = new Date()
      await tx
        .update(supplierPayments)
        .set({
          voidedById: session.user.id,
          voidedAt: now,
          voidReason: parsed.data.voidReason,
          unallocatedPkr: 0,
        })
        .where(eq(supplierPayments.id, payment.id))

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "supplier_payment_voided",
        entityType: "supplier_payment",
        entityId: payment.id,
        afterJson: {
          voidReason: parsed.data.voidReason,
          reversedLineCount: allocations.length,
          originalAmountPkr: payment.amountPkr,
        },
      })

      return {
        ok: true as const,
        data: {
          supplierPaymentId: payment.id,
          reversedLineCount: allocations.length,
        },
      }
    })

    if (result.ok) {
      revalidatePath("/admin/desk/payables")
      revalidatePath("/admin")
    }
    return result
  } catch (err) {
    console.error("[fulfillment] voidSupplierPaymentAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to void supplier payment right now.",
    }
  }
}

export async function updateApplicationTravellerOpsAction(
  input: unknown
): Promise<FulfillmentActionResult<TravellerOpsSummary>> {
  const session = await requireAdmin()
  const parsed = updateTravellerOpsSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error:
        parsed.error.issues[0]?.message ??
        "Please fix the highlighted traveller operational fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const [existing] = await db
      .select({
        traveller: applicationTravellers,
        ksaDepartureDate: applications.ksaDepartureDate,
        ksaArrivalDate: applications.ksaArrivalDate,
      })
      .from(applicationTravellers)
      .innerJoin(
        applications,
        eq(applicationTravellers.applicationId, applications.id)
      )
      .where(eq(applicationTravellers.id, parsed.data.travellerId))
      .limit(1)

    if (!existing) {
      return { ok: false, status: 404, error: "Traveller record not found." }
    }

    const curr = existing.traveller
    const anchorDate = existing.ksaDepartureDate ?? existing.ksaArrivalDate ?? null
    const expiryProvided = parsed.data.passportExpiryDate !== undefined
    const effectiveExpiry = expiryProvided
      ? parsed.data.passportExpiryDate
      : curr.passportExpiryDate
    const expiryChanged =
      expiryProvided &&
      (parsed.data.passportExpiryDate ?? null) !== (curr.passportExpiryDate ?? null)

    const passportCheck = evaluatePassport180DayRule(effectiveExpiry, anchorDate)

    if (
      expiryChanged &&
      passportCheck.requiresOverride &&
      !parsed.data.expiryOverrideByStaff
    ) {
      return {
        ok: false,
        status: 422,
        requiresPassportOverride: true,
        passportCheck,
        error:
          passportCheck.warningMessage ??
          "Passport validity is under 180 days from travel date.",
      }
    }

    const nextOverrideFlag = expiryChanged
      ? passportCheck.requiresOverride && parsed.data.expiryOverrideByStaff
      : parsed.data.expiryOverrideByStaff || curr.expiryOverrideByStaff
    const nextOverrideReason = nextOverrideFlag
      ? (parsed.data.expiryOverrideReason?.trim() ||
          curr.expiryOverrideReason ||
          null)
      : null

    if (nextOverrideFlag && !nextOverrideReason) {
      return {
        ok: false,
        status: 422,
        requiresPassportOverride: true,
        passportCheck,
        error:
          "Override reason is required when approving a passport under 180 days validity.",
      }
    }

    const updated = await withTransaction(async (tx) => {
      const [row] = await tx
        .update(applicationTravellers)
        .set({
          ...(parsed.data.fullName !== undefined
            ? { fullName: parsed.data.fullName }
            : {}),
          ...(parsed.data.passportNumber !== undefined
            ? { passportNumber: parsed.data.passportNumber }
            : {}),
          ...(expiryProvided
            ? { passportExpiryDate: parsed.data.passportExpiryDate ?? null }
            : {}),
          expiryOverrideByStaff: nextOverrideFlag,
          expiryOverrideReason: nextOverrideReason,
          ...(parsed.data.travellerStatus !== undefined
            ? { travellerStatus: parsed.data.travellerStatus }
            : {}),
          visaStatus: parsed.data.visaStatus,
          ...(parsed.data.eVisaNumber !== undefined
            ? { eVisaNumber: parsed.data.eVisaNumber }
            : {}),
          ...(parsed.data.eTicketNumber !== undefined
            ? { eTicketNumber: parsed.data.eTicketNumber }
            : {}),
          ...(parsed.data.roomGroupLabel !== undefined
            ? { roomGroupLabel: parsed.data.roomGroupLabel }
            : {}),
        })
        .where(eq(applicationTravellers.id, curr.id))
        .returning()

      if (!row) {
        throw new Error("application_travellers update returned no row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "traveller_ops_updated",
        entityType: "application_traveller",
        entityId: row.id,
        afterJson: {
          applicationId: row.applicationId,
          visaStatus: row.visaStatus,
          eVisaNumber: row.eVisaNumber,
          eTicketNumber: row.eTicketNumber,
          roomGroupLabel: row.roomGroupLabel,
          passportExpiryDate: row.passportExpiryDate,
          passportStatus: passportCheck.status,
          expiryOverrideByStaff: row.expiryOverrideByStaff,
        },
      })

      return row
    })

    revalidatePath(`/admin/applications/${updated.applicationId}`)
    revalidatePath("/admin")

    return {
      ok: true,
      data: {
        travellerId: updated.id,
        applicationId: updated.applicationId,
        fullName: updated.fullName,
        passportNumber: updated.passportNumber,
        passportExpiryDate: updated.passportExpiryDate,
        expiryOverrideByStaff: updated.expiryOverrideByStaff,
        expiryOverrideReason: updated.expiryOverrideReason,
        travellerStatus: updated.travellerStatus,
        visaStatus: updated.visaStatus,
        eVisaNumber: updated.eVisaNumber,
        eTicketNumber: updated.eTicketNumber,
        roomGroupLabel: updated.roomGroupLabel,
        passportCheck,
      },
    }
  } catch (err) {
    console.error("[fulfillment] updateApplicationTravellerOpsAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to update traveller operational details right now.",
    }
  }
}

export async function acknowledgeFlightScheduleAlertAction(
  input: unknown
): Promise<
  FulfillmentActionResult<{
    alertId: string
    acknowledgedAtIso: string
    customersNotifiedAtIso: string | null
  }>
> {
  const session = await requireAdmin()
  const parsed = acknowledgeScheduleAlertSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid schedule alert acknowledgement payload.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const now = new Date()
    const updated = await withTransaction(async (tx) => {
      const [row] = await tx
        .update(flightScheduleAlerts)
        .set({
          acknowledgedByUserId: session.user.id,
          acknowledgedAt: now,
          ...(parsed.data.markCustomersNotified
            ? { customersNotifiedAt: now }
            : {}),
        })
        .where(eq(flightScheduleAlerts.id, parsed.data.alertId))
        .returning()

      if (!row) return null

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "flight_schedule_alert_acknowledged",
        entityType: "flight_schedule_alert",
        entityId: row.id,
        afterJson: {
          acknowledgedAtIso: now.toISOString(),
          markCustomersNotified: parsed.data.markCustomersNotified,
        },
      })

      return row
    })

    if (!updated) {
      return { ok: false, status: 404, error: "Flight schedule alert not found." }
    }

    revalidatePath("/admin")
    return {
      ok: true,
      data: {
        alertId: updated.id,
        acknowledgedAtIso: now.toISOString(),
        customersNotifiedAtIso: updated.customersNotifiedAt?.toISOString() ?? null,
      },
    }
  } catch (err) {
    console.error(
      "[fulfillment] acknowledgeFlightScheduleAlertAction failed:",
      err
    )
    return {
      ok: false,
      status: 500,
      error: "Unable to acknowledge flight schedule alert right now.",
    }
  }
}
