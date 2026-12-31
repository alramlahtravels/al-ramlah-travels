"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { withTransaction } from "@/db"
import { auditLogs } from "@/db/schema/audit-logs"
import {
  parseD17RatePolicyJsonb,
  type D17RatePolicyJson,
} from "@/db/schema/jsonb-parsers"
import {
  suppliers,
  vendorRateLimitState,
  vendorSyncItems,
  vendorSyncSettings,
} from "@/db/schema/suppliers"
import { requireSuperAdmin } from "@/lib/auth-guard"
import type { SyncGlobalSettingsView } from "@/lib/queries/v2-inventory-sync"
import { V2_VENDOR_POLICIES } from "@/lib/v2-engine/vendor-policy"
import {
  clearSupplierCooldownSchema,
  resolveQuarantinedSyncItemSchema,
  updateGlobalSyncSettingsSchema,
  updateSupplierSyncPolicySchema,
} from "@/lib/validations/v2-inventory-sync"

export interface SyncControlActionError {
  readonly ok: false
  readonly error: string
  readonly status?: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
}

export type SyncControlActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | SyncControlActionError

export interface UpdateSupplierSyncPolicyResult {
  readonly supplierId: string
  readonly isActive: boolean
  readonly autoPublishPackages: boolean
  readonly autoPublishTickets: boolean
  readonly maxCallsPerHour: number | null
  readonly updatedAtIso: string
}

export interface ClearSupplierCooldownResult {
  readonly supplierId: string
  readonly cooldownCleared: boolean
  readonly clearedAtIso: string
}

export interface ResolveQuarantinedSyncItemResult {
  readonly itemId: string
  readonly previousStatus: string
  readonly status: "dismissed" | "staged"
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
  | {
      readonly ok: true
      readonly session: Awaited<ReturnType<typeof requireSuperAdmin>>
    }
  | SyncControlActionError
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

function safeRevalidateSyncPage(): void {
  try {
    revalidatePath("/admin/sync")
  } catch {
    // Safe no-op outside Next.js incremental cache runtime (e.g. Vitest)
  }
}

// ==========================================
// 1. GLOBAL SYNC SETTINGS (`super_admin` ONLY)
// ==========================================

export async function updateGlobalSyncSettingsAction(
  input: unknown
): Promise<SyncControlActionResult<SyncGlobalSettingsView>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = updateGlobalSyncSettingsSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted global sync settings.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const d = parsed.data

  try {
    const saved = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(vendorSyncSettings)
        .where(eq(vendorSyncSettings.id, "default"))
        .limit(1)

      const [row] = await tx
        .insert(vendorSyncSettings)
        .values({
          id: "default",
          globalEnabled: d.globalEnabled,
          windowStartPkt: d.windowStartPkt,
          windowEndPkt: d.windowEndPkt,
          cadenceMinutes: d.cadenceMinutes,
          dropBreakerRatio: d.dropBreakerRatio,
          dropBreakerConfirmations: d.dropBreakerConfirmations,
          updatedByUserId: session.user.id,
        })
        .onConflictDoUpdate({
          target: vendorSyncSettings.id,
          set: {
            globalEnabled: d.globalEnabled,
            windowStartPkt: d.windowStartPkt,
            windowEndPkt: d.windowEndPkt,
            cadenceMinutes: d.cadenceMinutes,
            dropBreakerRatio: d.dropBreakerRatio,
            dropBreakerConfirmations: d.dropBreakerConfirmations,
            updatedByUserId: session.user.id,
          },
        })
        .returning()

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: d.globalEnabled
          ? "vendor_sync_settings.resumed"
          : "vendor_sync_settings.paused_or_updated",
        entityType: "vendor_sync_settings",
        entityId: "default",
        beforeJson: existing
          ? {
              globalEnabled: existing.globalEnabled,
              windowStartPkt: existing.windowStartPkt,
              windowEndPkt: existing.windowEndPkt,
              cadenceMinutes: existing.cadenceMinutes,
              dropBreakerRatio: Number(existing.dropBreakerRatio),
              dropBreakerConfirmations: existing.dropBreakerConfirmations,
            }
          : null,
        afterJson: {
          globalEnabled: d.globalEnabled,
          windowStartPkt: d.windowStartPkt,
          windowEndPkt: d.windowEndPkt,
          cadenceMinutes: d.cadenceMinutes,
          dropBreakerRatio: d.dropBreakerRatio,
          dropBreakerConfirmations: d.dropBreakerConfirmations,
        },
      })

      return row
    })

    if (!saved) {
      return {
        ok: false,
        status: 500,
        error: "Failed to persist global sync settings.",
      }
    }

    safeRevalidateSyncPage()
    return {
      ok: true,
      data: {
        id: saved.id,
        globalEnabled: saved.globalEnabled,
        windowStartPkt: saved.windowStartPkt,
        windowEndPkt: saved.windowEndPkt,
        cadenceMinutes: saved.cadenceMinutes,
        dropBreakerRatio: Number(saved.dropBreakerRatio),
        dropBreakerConfirmations: saved.dropBreakerConfirmations,
        updatedByUserId: saved.updatedByUserId,
        updatedAtIso: saved.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update global sync settings.",
    }
  }
}

// ==========================================
// 2. SUPPLIER SYNC POLICY & COMMISSIONS (`super_admin` ONLY)
// ==========================================

export async function updateSupplierSyncPolicyAction(
  input: unknown
): Promise<SyncControlActionResult<UpdateSupplierSyncPolicyResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = updateSupplierSyncPolicySchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted supplier sync policy fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const d = parsed.data

  try {
    const saved = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: suppliers.id,
          vendorAdapter: suppliers.vendorAdapter,
          isActive: suppliers.isActive,
          autoPublishPackages: suppliers.autoPublishPackages,
          autoPublishTickets: suppliers.autoPublishTickets,
          commissionDeductionPkr: suppliers.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr:
            suppliers.ticketUmrahCommissionDeductionPkr,
          ticketOtherCommissionDeductionPkr:
            suppliers.ticketOtherCommissionDeductionPkr,
          umrahMarkupMode: suppliers.umrahMarkupMode,
          umrahMarkupValue: suppliers.umrahMarkupValue,
          ticketMarkupMode: suppliers.ticketMarkupMode,
          ticketMarkupValue: suppliers.ticketMarkupValue,
          supplyRoleByVerticalJson: suppliers.supplyRoleByVerticalJson,
          d17RatePolicyJson: suppliers.d17RatePolicyJson,
        })
        .from(suppliers)
        .where(eq(suppliers.id, d.supplierId))
        .limit(1)

      if (!existing) return null

      const basePolicy = V2_VENDOR_POLICIES[existing.vendorAdapter].d17
      const currentD17 = parseD17RatePolicyJsonb(existing.d17RatePolicyJson)
      const nextD17: D17RatePolicyJson | null =
        d.maxCallsPerHour !== undefined
          ? {
              enabledVerticals:
                currentD17?.enabledVerticals ?? [...basePolicy.enabledVerticals],
              minDelayMs: currentD17?.minDelayMs ?? basePolicy.minDelayMs,
              maxDelayMs: currentD17?.maxDelayMs ?? basePolicy.maxDelayMs,
              maxCallsPerHour: d.maxCallsPerHour,
              cadenceMinutes:
                currentD17?.cadenceMinutes ?? basePolicy.cadenceMinutes,
              dailyOnly: currentD17?.dailyOnly ?? basePolicy.dailyOnly,
              ...(currentD17?.skipMinutesOfHour
                ? { skipMinutesOfHour: currentD17.skipMinutesOfHour }
                : basePolicy.skipMinutesOfHour
                  ? { skipMinutesOfHour: [...basePolicy.skipMinutesOfHour] }
                  : {}),
            }
          : existing.d17RatePolicyJson

      const [row] = await tx
        .update(suppliers)
        .set({
          isActive: d.isActive,
          autoPublishPackages: d.autoPublishPackages,
          autoPublishTickets: d.autoPublishTickets,
          commissionDeductionPkr: d.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr: d.ticketUmrahCommissionDeductionPkr,
          ticketOtherCommissionDeductionPkr: d.ticketOtherCommissionDeductionPkr,
          umrahMarkupMode: d.umrahMarkupMode,
          umrahMarkupValue: d.umrahMarkupValue,
          ticketMarkupMode: d.ticketMarkupMode,
          ticketMarkupValue: d.ticketMarkupValue,
          ...(d.supplyRoleByVerticalJson !== undefined
            ? { supplyRoleByVerticalJson: d.supplyRoleByVerticalJson }
            : {}),
          ...(d.maxCallsPerHour !== undefined
            ? { d17RatePolicyJson: nextD17 }
            : {}),
        })
        .where(eq(suppliers.id, d.supplierId))
        .returning({
          id: suppliers.id,
          isActive: suppliers.isActive,
          autoPublishPackages: suppliers.autoPublishPackages,
          autoPublishTickets: suppliers.autoPublishTickets,
          d17RatePolicyJson: suppliers.d17RatePolicyJson,
          updatedAt: suppliers.updatedAt,
        })

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "supplier.sync_policy_updated",
        entityType: "supplier",
        entityId: d.supplierId,
        beforeJson: {
          isActive: existing.isActive,
          autoPublishPackages: existing.autoPublishPackages,
          autoPublishTickets: existing.autoPublishTickets,
          commissionDeductionPkr: existing.commissionDeductionPkr,
          umrahMarkupMode: existing.umrahMarkupMode,
          umrahMarkupValue: existing.umrahMarkupValue,
          maxCallsPerHour: currentD17?.maxCallsPerHour ?? null,
        },
        afterJson: {
          isActive: d.isActive,
          autoPublishPackages: d.autoPublishPackages,
          autoPublishTickets: d.autoPublishTickets,
          commissionDeductionPkr: d.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr: d.ticketUmrahCommissionDeductionPkr,
          ticketOtherCommissionDeductionPkr: d.ticketOtherCommissionDeductionPkr,
          umrahMarkupMode: d.umrahMarkupMode,
          umrahMarkupValue: d.umrahMarkupValue,
          ticketMarkupMode: d.ticketMarkupMode,
          ticketMarkupValue: d.ticketMarkupValue,
          maxCallsPerHour: d.maxCallsPerHour ?? currentD17?.maxCallsPerHour ?? null,
        },
      })

      return row ?? null
    })

    if (!saved) {
      return { ok: false, status: 404, error: "Supplier not found." }
    }

    safeRevalidateSyncPage()
    const parsedOutD17 = parseD17RatePolicyJsonb(saved.d17RatePolicyJson)
    return {
      ok: true,
      data: {
        supplierId: saved.id,
        isActive: saved.isActive,
        autoPublishPackages: saved.autoPublishPackages,
        autoPublishTickets: saved.autoPublishTickets,
        maxCallsPerHour: parsedOutD17?.maxCallsPerHour ?? null,
        updatedAtIso: saved.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error:
        err instanceof Error
          ? err.message
          : "Failed to update supplier sync policy.",
    }
  }
}

// ==========================================
// 3. CLEAR CIRCUIT-BREAKER COOLDOWN (`super_admin` ONLY)
// ==========================================

export async function clearSupplierCooldownAction(
  input: unknown
): Promise<SyncControlActionResult<ClearSupplierCooldownResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = clearSupplierCooldownSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please provide a valid supplier ID and reason (min 3 characters).",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const { supplierId, reason } = parsed.data

  try {
    const result = await withTransaction(async (tx) => {
      const [supplier] = await tx
        .select({ id: suppliers.id, name: suppliers.name })
        .from(suppliers)
        .where(eq(suppliers.id, supplierId))
        .limit(1)

      if (!supplier) return null

      const [existingState] = await tx
        .select({
          supplierId: vendorRateLimitState.supplierId,
          cooldownUntil: vendorRateLimitState.cooldownUntil,
          cooldownStatus: vendorRateLimitState.cooldownStatus,
          cooldownReason: vendorRateLimitState.cooldownReason,
        })
        .from(vendorRateLimitState)
        .where(eq(vendorRateLimitState.supplierId, supplierId))
        .limit(1)

      if (existingState) {
        await tx
          .update(vendorRateLimitState)
          .set({
            cooldownUntil: null,
            cooldownStatus: null,
            cooldownReason: null,
          })
          .where(eq(vendorRateLimitState.supplierId, supplierId))
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "vendor_rate_limit_state.cooldown_cleared",
        entityType: "vendor_rate_limit_state",
        entityId: supplierId,
        beforeJson: existingState
          ? {
              cooldownUntilIso:
                existingState.cooldownUntil?.toISOString() ?? null,
              cooldownStatus: existingState.cooldownStatus,
              cooldownReason: existingState.cooldownReason,
            }
          : null,
        afterJson: {
          cooldownUntilIso: null,
          cooldownStatus: null,
          cooldownReason: null,
          reason,
        },
      })

      return {
        supplierId,
        cooldownCleared: Boolean(existingState?.cooldownUntil),
        clearedAtIso: new Date().toISOString(),
      }
    })

    if (!result) {
      return { ok: false, status: 404, error: "Supplier not found." }
    }

    safeRevalidateSyncPage()
    return { ok: true, data: result }
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error:
        err instanceof Error
          ? err.message
          : "Failed to clear supplier cooldown.",
    }
  }
}

// ==========================================
// 4. RESOLVE QUARANTINED SYNC ITEM (`super_admin` ONLY)
// ==========================================

export async function resolveQuarantinedSyncItemAction(
  input: unknown
): Promise<SyncControlActionResult<ResolveQuarantinedSyncItemResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = resolveQuarantinedSyncItemSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted quarantine resolution fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const { itemId, resolution } = parsed.data

  try {
    const result = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: vendorSyncItems.id,
          status: vendorSyncItems.status,
          vendorExternalRef: vendorSyncItems.vendorExternalRef,
        })
        .from(vendorSyncItems)
        .where(eq(vendorSyncItems.id, itemId))
        .limit(1)

      if (!existing) {
        return { kind: "not_found" as const }
      }
      if (existing.status !== "quarantined") {
        return {
          kind: "invalid_status" as const,
          currentStatus: existing.status,
        }
      }

      await tx
        .update(vendorSyncItems)
        .set({ status: resolution })
        .where(eq(vendorSyncItems.id, itemId))

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "vendor_sync_item.quarantine_resolved",
        entityType: "vendor_sync_item",
        entityId: itemId,
        beforeJson: { status: existing.status },
        afterJson: {
          status: resolution,
          vendorExternalRef: existing.vendorExternalRef,
        },
      })

      return {
        kind: "ok" as const,
        data: {
          itemId,
          previousStatus: existing.status,
          status: resolution,
        },
      }
    })

    if (result.kind === "not_found") {
      return { ok: false, status: 404, error: "Quarantined sync item not found." }
    }
    if (result.kind === "invalid_status") {
      return {
        ok: false,
        status: 409,
        error: `Only quarantined sync items can be resolved (current status: ${result.currentStatus}).`,
      }
    }

    safeRevalidateSyncPage()
    return { ok: true, data: result.data }
  } catch (err) {
    return {
      ok: false,
      status: 500,
      error:
        err instanceof Error
          ? err.message
          : "Failed to resolve quarantined sync item.",
    }
  }
}
