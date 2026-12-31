import { createHash } from "node:crypto"
import { and, eq, isNull, notInArray } from "drizzle-orm"
import { db, withTransaction, type Database, type TransactionClient } from "@/db"
import { flightScheduleAlerts } from "@/db/schema/fulfillment"
import type { ScheduleSnapshotJson } from "@/db/schema/jsonb-parsers"
import { groupTickets } from "@/db/schema/packages"
import { umrahFlightGroups } from "@/db/schema/packages-v2"
import { normalizeCanonicalFlightCodeToken } from "@/lib/domain/vendor-registry"
import type {
  ScheduleDiffField,
  ScheduleDiffResult,
  ScheduleSnapshot,
} from "./types"

// ==========================================
// 1. DETERMINISTIC SHA-256 DELTA HASHING (`AC-4`)
// ==========================================

function canonicalizeValueForJson(value: unknown): unknown {
  if (value === undefined) return undefined
  if (value === null || typeof value !== "object") return value
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) {
    return value.map((item) => {
      const norm = canonicalizeValueForJson(item)
      return norm === undefined ? null : norm
    })
  }
  const record = value as Record<string, unknown>
  const sortedKeys = Object.keys(record).sort((a, b) => a.localeCompare(b))
  const out: Record<string, unknown> = {}
  for (const key of sortedKeys) {
    const norm = canonicalizeValueForJson(record[key])
    if (norm !== undefined) {
      out[key] = norm
    }
  }
  return out
}

/**
 * Computes a deterministic sorted-keys SHA-256 hex digest for delta skipping.
 */
export function computeCanonicalDeltaHash(payload: unknown): string {
  const canonical = canonicalizeValueForJson(payload)
  const json = JSON.stringify(canonical) ?? "null"
  return createHash("sha256").update(json, "utf8").digest("hex")
}

export function shouldSkipUnchangedDelta(
  previousHash: string | null | undefined,
  nextPayload: unknown
): { readonly skip: boolean; readonly nextHash: string } {
  const nextHash = computeCanonicalDeltaHash(nextPayload)
  return {
    skip: Boolean(previousHash && previousHash === nextHash),
    nextHash,
  }
}

// ==========================================
// 2. 2-SCAN `> 50%` DROP-RATIO BREAKER (`SG-V2-04`)
// ==========================================

export type SyncRunStatusForBreaker =
  | "succeeded"
  | "partial"
  | "cooldown"
  | "failed"
  | "drop_breaker"

export interface DropRatioBreakerInput {
  readonly runStatus: SyncRunStatusForBreaker
  readonly previousActiveCount: number
  readonly currentSeenCount: number
  readonly previousConsecutiveDrops: number
  readonly thresholdRatio?: number
  readonly requiredConfirmations?: number
}

export interface DropRatioBreakerDecision {
  readonly allowClosure: boolean
  readonly tripped: boolean
  readonly dropRatio: number
  readonly nextConsecutiveDrops: number
  readonly reason: string
}

/**
 * Blocks missing-item soft closures on partial/cooldown/failed runs AND requires
 * `requiredConfirmations` (`2`) consecutive clean full scans when drop ratio `> 0.5`.
 */
export function evaluateDropRatioBreaker(
  input: DropRatioBreakerInput
): DropRatioBreakerDecision {
  const thresholdRatio = input.thresholdRatio ?? 0.5
  const requiredConfirmations = Math.max(1, input.requiredConfirmations ?? 2)

  if (input.runStatus !== "succeeded") {
    return {
      allowClosure: false,
      tripped: true,
      dropRatio: 0,
      nextConsecutiveDrops: Math.max(0, input.previousConsecutiveDrops),
      reason: `Closure blocked: run status "${input.runStatus}" is not a clean full scan (SG-V2-04).`,
    }
  }

  if (input.previousActiveCount <= 0) {
    return {
      allowClosure: true,
      tripped: false,
      dropRatio: 0,
      nextConsecutiveDrops: 0,
      reason: "no_previous_active_items",
    }
  }

  const dropRatio = Math.max(
    0,
    (input.previousActiveCount - Math.max(0, input.currentSeenCount)) /
      input.previousActiveCount
  )

  if (dropRatio <= thresholdRatio) {
    return {
      allowClosure: true,
      tripped: false,
      dropRatio,
      nextConsecutiveDrops: 0,
      reason: "within_threshold",
    }
  }

  const nextConsecutiveDrops = Math.max(0, input.previousConsecutiveDrops) + 1
  if (nextConsecutiveDrops >= requiredConfirmations) {
    return {
      allowClosure: true,
      tripped: false,
      dropRatio,
      nextConsecutiveDrops,
      reason: `Drop ratio ${(dropRatio * 100).toFixed(1)}% confirmed across ${nextConsecutiveDrops} consecutive clean scans.`,
    }
  }

  return {
    allowClosure: false,
    tripped: true,
    dropRatio,
    nextConsecutiveDrops,
    reason: `Drop ratio ${(dropRatio * 100).toFixed(1)}% exceeds ${(thresholdRatio * 100).toFixed(0)}% threshold (${nextConsecutiveDrops}/${requiredConfirmations} confirmations) — closure blocked (SG-V2-04).`,
  }
}

// ==========================================
// 3. `RT-05` NON-DOUBLE-COUNTING SEAT MATH
// ==========================================

export interface EffectiveSellableSeatsInput {
  readonly isDirectAdhoc: boolean
  readonly vendorAvailableSeats?: number | null
  readonly localUnconfirmedHolds?: number | null
  readonly totalSeats?: number | null
  readonly bookedSeats?: number | null
}

/**
 * `RT-05`: Never double-count vendor-synced seats against local `bookedSeats`.
 * - Vendor-synced: `GREATEST(0, vendorAvailableSeats - localUnconfirmedHolds)`
 * - `direct_adhoc`: `GREATEST(0, totalSeats - bookedSeats)`
 */
export function computeEffectiveSellableSeats(
  input: EffectiveSellableSeatsInput
): number {
  if (input.isDirectAdhoc) {
    return Math.max(0, (input.totalSeats ?? 0) - (input.bookedSeats ?? 0))
  }
  return Math.max(
    0,
    (input.vendorAvailableSeats ?? 0) - (input.localUnconfirmedHolds ?? 0)
  )
}

// ==========================================
// 4. `SAER-WIN-01` FLIGHT SCHEDULE-CHANGE DETECTOR
// ==========================================

function normFlightNo(raw: string | null | undefined): string | null {
  const normalized = normalizeCanonicalFlightCodeToken(raw ?? "")
  return normalized || null
}

function normStr(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  return trimmed || null
}

function toScheduleSnapshotJson(snap: ScheduleSnapshot): ScheduleSnapshotJson {
  return {
    departureDate: normStr(snap.departureDate),
    returnDate: normStr(snap.returnDate),
    outboundFlightNumber: normFlightNo(snap.outboundFlightNo),
    outboundTime: normStr(snap.outboundDepTime),
    outboundArrivalTime: normStr(snap.outboundArrTime),
    outboundArrivesNextDay: Boolean(snap.outboundArrivesNextDay),
    returnFlightNumber: normFlightNo(snap.returnFlightNo),
    returnTime: normStr(snap.returnDepTime),
    returnArrivalTime: normStr(snap.returnArrTime),
    returnArrivesNextDay: Boolean(snap.returnArrivesNextDay),
    viaAirportCode: normStr(snap.viaAirportCode)?.toUpperCase() ?? null,
    segments: snap.segments ?? null,
  }
}

/**
 * Compares `(outboundFlightNo, departureDate, outboundDepTime, returnFlightNo,
 * returnDate, returnDepTime)` and emits exact changed fields + JSON snapshots.
 */
export function detectFlightScheduleChange(
  previous: ScheduleSnapshot,
  next: ScheduleSnapshot
): ScheduleDiffResult {
  const pairs: ReadonlyArray<{
    readonly field: ScheduleDiffField
    readonly prev: string | null
    readonly curr: string | null
  }> = [
    {
      field: "outboundFlightNo",
      prev: normFlightNo(previous.outboundFlightNo),
      curr: normFlightNo(next.outboundFlightNo),
    },
    {
      field: "departureDate",
      prev: normStr(previous.departureDate),
      curr: normStr(next.departureDate),
    },
    {
      field: "outboundDepTime",
      prev: normStr(previous.outboundDepTime),
      curr: normStr(next.outboundDepTime),
    },
    {
      field: "returnFlightNo",
      prev: normFlightNo(previous.returnFlightNo),
      curr: normFlightNo(next.returnFlightNo),
    },
    {
      field: "returnDate",
      prev: normStr(previous.returnDate),
      curr: normStr(next.returnDate),
    },
    {
      field: "returnDepTime",
      prev: normStr(previous.returnDepTime),
      curr: normStr(next.returnDepTime),
    },
  ]

  const changedFields: ScheduleDiffField[] = []
  for (const pair of pairs) {
    if (pair.prev !== pair.curr) {
      changedFields.push(pair.field)
    }
  }

  return {
    changed: changedFields.length > 0,
    changedFields,
    oldSchedule: toScheduleSnapshotJson(previous),
    newSchedule: toScheduleSnapshotJson(next),
  }
}

// ==========================================
// 5. THIN DRIZZLE PERSISTENCE HELPERS (`RT-07`, `SAER-WIN-01`)
// ==========================================

export interface RecordScheduleAlertParams {
  readonly tx?: TransactionClient
  readonly database?: Database
  readonly flightGroupId?: string | null
  readonly groupTicketId?: string | null
  readonly previous: ScheduleSnapshot
  readonly next: ScheduleSnapshot
  readonly affectedApplicationIds: readonly string[]
  readonly requireAffectedBookings?: boolean
}

export async function recordFlightScheduleAlertIfNeeded(
  params: RecordScheduleAlertParams
): Promise<{ readonly created: boolean; readonly diff: ScheduleDiffResult }> {
  const diff = detectFlightScheduleChange(params.previous, params.next)
  const requireAffected = params.requireAffectedBookings ?? true
  if (
    !diff.changed ||
    (requireAffected && params.affectedApplicationIds.length === 0)
  ) {
    return { created: false, diff }
  }
  if (!params.flightGroupId && !params.groupTicketId) {
    throw new Error(
      "recordFlightScheduleAlertIfNeeded requires flightGroupId or groupTicketId."
    )
  }

  const writeFn = async (tx: TransactionClient) => {
    await tx.insert(flightScheduleAlerts).values({
      flightGroupId: params.flightGroupId ?? null,
      groupTicketId: params.groupTicketId ?? null,
      oldScheduleJson: diff.oldSchedule,
      newScheduleJson: diff.newSchedule,
      affectedApplicationIdsJson: [...params.affectedApplicationIds],
    })
  }

  if (params.tx) {
    await writeFn(params.tx)
  } else {
    await withTransaction(writeFn, params.database ?? db)
  }

  return { created: true, diff }
}

export interface SoftArchiveMissingParams {
  readonly supplierId: string
  readonly activeIdsToKeep: readonly string[]
  readonly dropBreakerDecision: DropRatioBreakerDecision
  readonly now?: Date
  readonly database?: Database
}

/**
 * Soft-archives missing `umrah_flight_groups` rows (`status = 'closed'`,
 * `closed_reason = 'vendor_missing'`, `archived_at = now`). NEVER hard-deletes (`RT-07`)!
 */
export async function softArchiveMissingFlightGroups(
  params: SoftArchiveMissingParams
): Promise<{ readonly archivedCount: number; readonly skippedReason: string | null }> {
  if (!params.dropBreakerDecision.allowClosure) {
    return {
      archivedCount: 0,
      skippedReason: params.dropBreakerDecision.reason,
    }
  }
  const now = params.now ?? new Date()

  const archivedCount = await withTransaction(async (tx) => {
    const predicate =
      params.activeIdsToKeep.length > 0
        ? and(
            eq(umrahFlightGroups.supplierId, params.supplierId),
            isNull(umrahFlightGroups.archivedAt),
            notInArray(umrahFlightGroups.id, [...params.activeIdsToKeep])
          )
        : and(
            eq(umrahFlightGroups.supplierId, params.supplierId),
            isNull(umrahFlightGroups.archivedAt)
          )

    const updated = await tx
      .update(umrahFlightGroups)
      .set({
        status: "closed",
        closedReason: "vendor_missing",
        archivedAt: now,
      })
      .where(predicate)
      .returning({ id: umrahFlightGroups.id })

    return updated.length
  }, params.database ?? db)

  return { archivedCount, skippedReason: null }
}

/**
 * Soft-archives missing `group_tickets` rows (`status = 'closed'`,
 * `closed_reason = 'vendor_missing'`, `archived_at = now`). NEVER hard-deletes (`RT-07`)!
 */
export async function softArchiveMissingGroupTickets(
  params: SoftArchiveMissingParams
): Promise<{ readonly archivedCount: number; readonly skippedReason: string | null }> {
  if (!params.dropBreakerDecision.allowClosure) {
    return {
      archivedCount: 0,
      skippedReason: params.dropBreakerDecision.reason,
    }
  }
  const now = params.now ?? new Date()

  const archivedCount = await withTransaction(async (tx) => {
    const predicate =
      params.activeIdsToKeep.length > 0
        ? and(
            eq(groupTickets.supplierId, params.supplierId),
            isNull(groupTickets.archivedAt),
            notInArray(groupTickets.id, [...params.activeIdsToKeep])
          )
        : and(
            eq(groupTickets.supplierId, params.supplierId),
            isNull(groupTickets.archivedAt)
          )

    const updated = await tx
      .update(groupTickets)
      .set({
        status: "closed",
        closedReason: "vendor_missing",
        archivedAt: now,
      })
      .where(predicate)
      .returning({ id: groupTickets.id })

    return updated.length
  }, params.database ?? db)

  return { archivedCount, skippedReason: null }
}
