"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { withTransaction } from "@/db"
import { auditLogs } from "@/db/schema/audit-logs"
import { groupTickets } from "@/db/schema/packages"
import { umrahPackageOptions } from "@/db/schema/packages-v2"
import {
  hotelRateCards,
  transportRateCards,
  visaRateCards,
} from "@/db/schema/rates"
import type { HygieneStatus } from "@/db/schema/shared-enums"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import {
  queryFlightGroupOptions,
  type RedactedPackageOptionRow,
} from "@/lib/queries/v2-inventory-sync"
import { revalidateInventorySeoPaths } from "@/lib/seo/revalidate-public"
import {
  loadFlightGroupOptionsSchema,
  overridePackageOptionPricesSchema,
  setRateCardHygieneStatusSchema,
  togglePackageOptionPublishSchema,
  updateGroupTicketFlashDealSchema,
  updatePackageOptionFlashDealSchema,
  upsertHotelRateCardSchema,
  upsertTransportRateCardSchema,
  upsertVisaRateCardSchema,
} from "@/lib/validations/v2-inventory-sync"

export interface InventoryActionError {
  readonly ok: false
  readonly error: string
  readonly status?: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
}

export type InventoryActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | InventoryActionError

export interface PackageOptionPublishResult {
  readonly id: string
  readonly slug: string
  readonly isPublished: boolean
  readonly isFeatured: boolean
}

export interface FlashDealUpdateResult {
  readonly id: string
  readonly promoDiscountPkr: number | null
  readonly promoEndsAtIso: string | null
  readonly isPublished?: boolean
}

export interface OverridePackageOptionPricesResult {
  readonly id: string
  readonly slug: string
  readonly lockRetailPrices: boolean
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly leadPricePkr: number | null
}

export interface RateCardMutationResult {
  readonly id: string
  readonly cardKind: "hotel" | "visa" | "transport"
  readonly hygieneStatus: HygieneStatus
  readonly updatedAtIso: string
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

function extractPgErrorCode(error: unknown): string | null {
  let current: unknown = error
  const seen = new Set<unknown>()
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current)
    const rec = current as Record<string, unknown>
    if (typeof rec.code === "string") return rec.code
    current = rec.cause
  }
  return null
}

function handleDbError(error: unknown, fallbackMessage: string): InventoryActionError {
  const code = extractPgErrorCode(error)
  if (code === "23505") {
    return {
      ok: false,
      status: 409,
      error: "A rate card with the exact same supplier, reference, and date window already exists.",
    }
  }
  if (code === "23503") {
    return {
      ok: false,
      status: 422,
      error: "One of the referenced supplier, hotel, sector, or vehicle records does not exist.",
    }
  }
  if (code === "23514") {
    return {
      ok: false,
      status: 422,
      error: "Database constraint check rejected the supplied values.",
    }
  }
  return {
    ok: false,
    status: 500,
    error: error instanceof Error ? error.message : fallbackMessage,
  }
}

async function safeRequireAdmin(): Promise<
  | { readonly ok: true; readonly session: Awaited<ReturnType<typeof requireAdmin>> }
  | InventoryActionError
> {
  try {
    const session = await requireAdmin()
    return { ok: true, session }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unauthorized: Admin access required"
    return {
      ok: false,
      status: message.startsWith("Unauthorized") ? 401 : 403,
      error: message,
    }
  }
}

async function safeRequireSuperAdmin(): Promise<
  | {
      readonly ok: true
      readonly session: Awaited<ReturnType<typeof requireSuperAdmin>>
    }
  | InventoryActionError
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

function safeRevalidateInventoryPage(): void {
  try {
    revalidatePath("/admin/inventory")
  } catch {
    // Safe no-op outside Next.js incremental cache runtime (e.g. Vitest)
  }
}

function computeLeadPricePkr(
  tiers: ReadonlyArray<number | null>
): number | null {
  const positives = tiers.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
  )
  if (positives.length > 0) {
    return Math.min(...positives)
  }
  if (tiers.some((v) => v === 0)) {
    return 0
  }
  return null
}

// ==========================================
// 1. LAZY FLIGHT-GROUP EXPANSION (`UX-RT-04`, `T-061`)
// ==========================================

export async function loadFlightGroupOptionsAction(
  input: unknown
): Promise<InventoryActionResult<RedactedPackageOptionRow[]>> {
  const authResult = await safeRequireAdmin()
  if (!authResult.ok) return authResult

  const normalizedInput =
    typeof input === "string" ? { flightGroupId: input } : input
  const parsed = loadFlightGroupOptionsSchema.safeParse(normalizedInput)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid flight group identifier.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const options = await queryFlightGroupOptions({
      flightGroupId: parsed.data.flightGroupId,
      isSuperAdmin: authResult.session.user.role === "super_admin",
    })
    return { ok: true, data: options }
  } catch (err) {
    return handleDbError(err, "Failed to load flight group package options.")
  }
}

// ==========================================
// 2. PACKAGE OPTION & GROUP TICKET MUTATIONS (`super_admin` ONLY)
// ==========================================

export async function togglePackageOptionPublishAction(
  input: unknown
): Promise<InventoryActionResult<PackageOptionPublishResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = togglePackageOptionPublishSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid publish toggle payload.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const updated = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          isPublished: umrahPackageOptions.isPublished,
          isFeatured: umrahPackageOptions.isFeatured,
        })
        .from(umrahPackageOptions)
        .where(eq(umrahPackageOptions.id, parsed.data.optionId))
        .limit(1)

      if (!existing) {
        return null
      }

      const nextFeatured = parsed.data.isFeatured ?? existing.isFeatured
      const [row] = await tx
        .update(umrahPackageOptions)
        .set({
          isPublished: parsed.data.isPublished,
          isFeatured: nextFeatured,
        })
        .where(eq(umrahPackageOptions.id, parsed.data.optionId))
        .returning({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          isPublished: umrahPackageOptions.isPublished,
          isFeatured: umrahPackageOptions.isFeatured,
        })

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "umrah_package_option.publish_toggled",
        entityType: "umrah_package_option",
        entityId: parsed.data.optionId,
        beforeJson: {
          isPublished: existing.isPublished,
          isFeatured: existing.isFeatured,
        },
        afterJson: {
          isPublished: parsed.data.isPublished,
          isFeatured: nextFeatured,
        },
      })

      return row ?? null
    })

    if (!updated) {
      return { ok: false, status: 404, error: "Package option not found." }
    }

    safeRevalidateInventoryPage()
    revalidateInventorySeoPaths({
      packagesMutated: true,
      extraPathsOrSlugs: [updated.slug],
    })
    return { ok: true, data: updated }
  } catch (err) {
    return handleDbError(err, "Failed to update package option publish state.")
  }
}

export async function updatePackageOptionFlashDealAction(
  input: unknown
): Promise<InventoryActionResult<FlashDealUpdateResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = updatePackageOptionFlashDealSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted flash deal fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const clearingPromo =
    parsed.data.promoDiscountPkr === null || parsed.data.promoDiscountPkr === 0
  const nextPromoDiscountPkr = clearingPromo ? null : parsed.data.promoDiscountPkr
  const nextPromoEndsAt =
    clearingPromo || !parsed.data.promoEndsAtIso
      ? null
      : new Date(parsed.data.promoEndsAtIso)

  try {
    const updated = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
          promoEndsAt: umrahPackageOptions.promoEndsAt,
        })
        .from(umrahPackageOptions)
        .where(eq(umrahPackageOptions.id, parsed.data.optionId))
        .limit(1)

      if (!existing) {
        return null
      }

      const [row] = await tx
        .update(umrahPackageOptions)
        .set({
          promoDiscountPkr: nextPromoDiscountPkr,
          promoEndsAt: nextPromoEndsAt,
        })
        .where(eq(umrahPackageOptions.id, parsed.data.optionId))
        .returning({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
          promoEndsAt: umrahPackageOptions.promoEndsAt,
        })

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: clearingPromo
          ? "umrah_package_option.flash_deal_cleared"
          : "umrah_package_option.flash_deal_updated",
        entityType: "umrah_package_option",
        entityId: parsed.data.optionId,
        beforeJson: {
          promoDiscountPkr: existing.promoDiscountPkr,
          promoEndsAtIso: existing.promoEndsAt?.toISOString() ?? null,
        },
        afterJson: {
          promoDiscountPkr: nextPromoDiscountPkr,
          promoEndsAtIso: nextPromoEndsAt?.toISOString() ?? null,
        },
      })

      return row ?? null
    })

    if (!updated) {
      return { ok: false, status: 404, error: "Package option not found." }
    }

    safeRevalidateInventoryPage()
    revalidateInventorySeoPaths({
      packagesMutated: true,
      extraPathsOrSlugs: [updated.slug],
    })
    return {
      ok: true,
      data: {
        id: updated.id,
        promoDiscountPkr: updated.promoDiscountPkr,
        promoEndsAtIso: updated.promoEndsAt?.toISOString() ?? null,
      },
    }
  } catch (err) {
    return handleDbError(err, "Failed to update package option flash deal.")
  }
}

export async function overridePackageOptionPricesAction(
  input: unknown
): Promise<InventoryActionResult<OverridePackageOptionPricesResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = overridePackageOptionPricesSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted retail price fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const updated = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          lockRetailPrices: umrahPackageOptions.lockRetailPrices,
          sharingPkr: umrahPackageOptions.sharingPkr,
          quintPkr: umrahPackageOptions.quintPkr,
          quadPkr: umrahPackageOptions.quadPkr,
          triplePkr: umrahPackageOptions.triplePkr,
          doublePkr: umrahPackageOptions.doublePkr,
          cwbPkr: umrahPackageOptions.cwbPkr,
          infantPkr: umrahPackageOptions.infantPkr,
          leadPricePkr: umrahPackageOptions.leadPricePkr,
        })
        .from(umrahPackageOptions)
        .where(eq(umrahPackageOptions.id, parsed.data.optionId))
        .limit(1)

      if (!existing) {
        return null
      }

      const nextSharing =
        parsed.data.sharingPkr !== undefined
          ? parsed.data.sharingPkr
          : existing.sharingPkr
      const nextQuint =
        parsed.data.quintPkr !== undefined
          ? parsed.data.quintPkr
          : existing.quintPkr
      const nextQuad =
        parsed.data.quadPkr !== undefined
          ? parsed.data.quadPkr
          : existing.quadPkr
      const nextTriple =
        parsed.data.triplePkr !== undefined
          ? parsed.data.triplePkr
          : existing.triplePkr
      const nextDouble =
        parsed.data.doublePkr !== undefined
          ? parsed.data.doublePkr
          : existing.doublePkr
      const nextCwb =
        parsed.data.cwbPkr !== undefined ? parsed.data.cwbPkr : existing.cwbPkr
      const nextInfant =
        parsed.data.infantPkr !== undefined
          ? parsed.data.infantPkr
          : existing.infantPkr

      const nextLeadPricePkr = computeLeadPricePkr([
        nextSharing,
        nextQuint,
        nextQuad,
        nextTriple,
        nextDouble,
      ])

      const [row] = await tx
        .update(umrahPackageOptions)
        .set({
          lockRetailPrices: parsed.data.lockRetailPrices,
          sharingPkr: nextSharing,
          quintPkr: nextQuint,
          quadPkr: nextQuad,
          triplePkr: nextTriple,
          doublePkr: nextDouble,
          cwbPkr: nextCwb,
          infantPkr: nextInfant,
          leadPricePkr: nextLeadPricePkr,
        })
        .where(eq(umrahPackageOptions.id, parsed.data.optionId))
        .returning({
          id: umrahPackageOptions.id,
          slug: umrahPackageOptions.slug,
          lockRetailPrices: umrahPackageOptions.lockRetailPrices,
          sharingPkr: umrahPackageOptions.sharingPkr,
          quintPkr: umrahPackageOptions.quintPkr,
          quadPkr: umrahPackageOptions.quadPkr,
          triplePkr: umrahPackageOptions.triplePkr,
          doublePkr: umrahPackageOptions.doublePkr,
          cwbPkr: umrahPackageOptions.cwbPkr,
          infantPkr: umrahPackageOptions.infantPkr,
          leadPricePkr: umrahPackageOptions.leadPricePkr,
        })

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "umrah_package_option.retail_prices_overridden",
        entityType: "umrah_package_option",
        entityId: parsed.data.optionId,
        beforeJson: {
          lockRetailPrices: existing.lockRetailPrices,
          sharingPkr: existing.sharingPkr,
          quintPkr: existing.quintPkr,
          quadPkr: existing.quadPkr,
          triplePkr: existing.triplePkr,
          doublePkr: existing.doublePkr,
          cwbPkr: existing.cwbPkr,
          infantPkr: existing.infantPkr,
          leadPricePkr: existing.leadPricePkr,
        },
        afterJson: {
          lockRetailPrices: parsed.data.lockRetailPrices,
          sharingPkr: nextSharing,
          quintPkr: nextQuint,
          quadPkr: nextQuad,
          triplePkr: nextTriple,
          doublePkr: nextDouble,
          cwbPkr: nextCwb,
          infantPkr: nextInfant,
          leadPricePkr: nextLeadPricePkr,
        },
      })

      return row ?? null
    })

    if (!updated) {
      return { ok: false, status: 404, error: "Package option not found." }
    }

    safeRevalidateInventoryPage()
    revalidateInventorySeoPaths({
      packagesMutated: true,
      extraPathsOrSlugs: [updated.slug],
    })
    return { ok: true, data: updated }
  } catch (err) {
    return handleDbError(err, "Failed to override package option prices.")
  }
}

export async function updateGroupTicketFlashDealAction(
  input: unknown
): Promise<InventoryActionResult<FlashDealUpdateResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = updateGroupTicketFlashDealSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted group ticket fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const updated = await withTransaction(async (tx) => {
      const [existing] = await tx
        .select({
          id: groupTickets.id,
          isActive: groupTickets.isActive,
          promoDiscountPkr: groupTickets.promoDiscountPkr,
          promoEndsAt: groupTickets.promoEndsAt,
        })
        .from(groupTickets)
        .where(eq(groupTickets.id, parsed.data.ticketId))
        .limit(1)

      if (!existing) {
        return null
      }

      const nextIsActive = parsed.data.isPublished ?? existing.isActive
      let nextPromoDiscountPkr = existing.promoDiscountPkr
      let nextPromoEndsAt = existing.promoEndsAt

      if (parsed.data.promoDiscountPkr !== undefined) {
        if (
          parsed.data.promoDiscountPkr === null ||
          parsed.data.promoDiscountPkr === 0
        ) {
          nextPromoDiscountPkr = null
          nextPromoEndsAt = null
        } else {
          nextPromoDiscountPkr = parsed.data.promoDiscountPkr
          if (parsed.data.promoEndsAtIso !== undefined) {
            nextPromoEndsAt = parsed.data.promoEndsAtIso
              ? new Date(parsed.data.promoEndsAtIso)
              : null
          }
        }
      } else if (parsed.data.promoEndsAtIso !== undefined) {
        nextPromoEndsAt = parsed.data.promoEndsAtIso
          ? new Date(parsed.data.promoEndsAtIso)
          : null
      }

      const [row] = await tx
        .update(groupTickets)
        .set({
          isActive: nextIsActive,
          promoDiscountPkr: nextPromoDiscountPkr,
          promoEndsAt: nextPromoEndsAt,
        })
        .where(eq(groupTickets.id, parsed.data.ticketId))
        .returning({
          id: groupTickets.id,
          isActive: groupTickets.isActive,
          promoDiscountPkr: groupTickets.promoDiscountPkr,
          promoEndsAt: groupTickets.promoEndsAt,
        })

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "group_ticket.flash_deal_or_publish_updated",
        entityType: "group_ticket",
        entityId: parsed.data.ticketId,
        beforeJson: {
          isActive: existing.isActive,
          promoDiscountPkr: existing.promoDiscountPkr,
          promoEndsAtIso: existing.promoEndsAt?.toISOString() ?? null,
        },
        afterJson: {
          isActive: nextIsActive,
          promoDiscountPkr: nextPromoDiscountPkr,
          promoEndsAtIso: nextPromoEndsAt?.toISOString() ?? null,
        },
      })

      return row ?? null
    })

    if (!updated) {
      return { ok: false, status: 404, error: "Group ticket not found." }
    }

    safeRevalidateInventoryPage()
    revalidateInventorySeoPaths({ ticketsMutated: true })
    return {
      ok: true,
      data: {
        id: updated.id,
        promoDiscountPkr: updated.promoDiscountPkr,
        promoEndsAtIso: updated.promoEndsAt?.toISOString() ?? null,
        isPublished: updated.isActive,
      },
    }
  } catch (err) {
    return handleDbError(err, "Failed to update group ticket settings.")
  }
}

// ==========================================
// 3. `D-10` RATE CARD MUTATIONS (`super_admin` ONLY)
// ==========================================

export async function upsertHotelRateCardAction(
  input: unknown
): Promise<InventoryActionResult<RateCardMutationResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = upsertHotelRateCardSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted hotel rate card fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const d = parsed.data
  const values = {
    supplierId: d.supplierId,
    hotelId: d.hotelId ?? null,
    city: d.city,
    poolLabel: d.poolLabel?.trim() || null,
    zoneDistanceMaxMeters: d.zoneDistanceMaxMeters ?? null,
    vendorRateRef: d.vendorRateRef,
    vendorRoomLabel: d.vendorRoomLabel?.trim() || null,
    roomKind: d.roomKind,
    minOccupancy: d.minOccupancy,
    maxOccupancy: d.maxOccupancy,
    pricingBasis: d.pricingBasis,
    mealPlan: d.mealPlan,
    propertyGuarantee: d.propertyGuarantee,
    currency: d.currency,
    vendorPayableAmount: d.vendorPayableAmount,
    taxMode: d.taxMode,
    taxMultiplier: d.taxMultiplier,
    vendorRoePkrPerSar: d.currency === "PKR" ? null : (d.vendorRoePkrPerSar ?? null),
    dateScope: d.dateScope,
    validFrom: d.dateScope === "dated_slab" ? (d.validFrom ?? null) : null,
    validUntil: d.dateScope === "dated_slab" ? (d.validUntil ?? null) : null,
    weekdayMask: d.weekdayMask,
    isPeakOverride: d.isPeakOverride,
    hygieneStatus: d.hygieneStatus,
    quarantineReason: d.quarantineReason?.trim() || null,
  }

  try {
    const saved = await withTransaction(async (tx) => {
      if (d.id) {
        const [existing] = await tx
          .select({ id: hotelRateCards.id, hygieneStatus: hotelRateCards.hygieneStatus })
          .from(hotelRateCards)
          .where(eq(hotelRateCards.id, d.id))
          .limit(1)
        if (!existing) return null

        const [row] = await tx
          .update(hotelRateCards)
          .set(values)
          .where(eq(hotelRateCards.id, d.id))
          .returning({
            id: hotelRateCards.id,
            hygieneStatus: hotelRateCards.hygieneStatus,
            updatedAt: hotelRateCards.updatedAt,
          })

        await tx.insert(auditLogs).values({
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "hotel_rate_card.updated",
          entityType: "hotel_rate_card",
          entityId: d.id,
          beforeJson: { hygieneStatus: existing.hygieneStatus },
          afterJson: {
            city: values.city,
            propertyGuarantee: values.propertyGuarantee,
            taxMode: values.taxMode,
            taxMultiplier: values.taxMultiplier,
            hygieneStatus: values.hygieneStatus,
            isPeakOverride: values.isPeakOverride,
          },
        })
        return row ?? null
      }

      const [row] = await tx
        .insert(hotelRateCards)
        .values(values)
        .returning({
          id: hotelRateCards.id,
          hygieneStatus: hotelRateCards.hygieneStatus,
          updatedAt: hotelRateCards.updatedAt,
        })

      if (row) {
        await tx.insert(auditLogs).values({
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "hotel_rate_card.created",
          entityType: "hotel_rate_card",
          entityId: row.id,
          afterJson: {
            city: values.city,
            propertyGuarantee: values.propertyGuarantee,
            taxMode: values.taxMode,
            taxMultiplier: values.taxMultiplier,
            hygieneStatus: values.hygieneStatus,
            isPeakOverride: values.isPeakOverride,
          },
        })
      }
      return row ?? null
    })

    if (!saved) {
      return { ok: false, status: 404, error: "Hotel rate card not found." }
    }

    safeRevalidateInventoryPage()
    return {
      ok: true,
      data: {
        id: saved.id,
        cardKind: "hotel",
        hygieneStatus: saved.hygieneStatus,
        updatedAtIso: saved.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    return handleDbError(err, "Failed to save hotel rate card.")
  }
}

export async function upsertVisaRateCardAction(
  input: unknown
): Promise<InventoryActionResult<RateCardMutationResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = upsertVisaRateCardSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted visa rate card fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const d = parsed.data
  const values = {
    supplierId: d.supplierId,
    vendorRateRef: d.vendorRateRef,
    visaBundleType: d.visaBundleType,
    durationBand: d.durationBand,
    currency: d.currency,
    adultPayable: d.adultPayable,
    childPayable: d.childPayable ?? null,
    infantPayable: d.infantPayable ?? null,
    vendorRoePkrPerSar: d.currency === "PKR" ? null : (d.vendorRoePkrPerSar ?? null),
    retailStandalonePkr: d.retailStandalonePkr ?? null,
    dateScope: d.dateScope,
    validFrom: d.dateScope === "dated_slab" ? (d.validFrom ?? null) : null,
    validUntil: d.dateScope === "dated_slab" ? (d.validUntil ?? null) : null,
    isPeakOverride: d.isPeakOverride,
    hygieneStatus: d.hygieneStatus,
    quarantineReason: d.quarantineReason?.trim() || null,
  }

  try {
    const saved = await withTransaction(async (tx) => {
      if (d.id) {
        const [existing] = await tx
          .select({ id: visaRateCards.id, hygieneStatus: visaRateCards.hygieneStatus })
          .from(visaRateCards)
          .where(eq(visaRateCards.id, d.id))
          .limit(1)
        if (!existing) return null

        const [row] = await tx
          .update(visaRateCards)
          .set(values)
          .where(eq(visaRateCards.id, d.id))
          .returning({
            id: visaRateCards.id,
            hygieneStatus: visaRateCards.hygieneStatus,
            updatedAt: visaRateCards.updatedAt,
          })

        await tx.insert(auditLogs).values({
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "visa_rate_card.updated",
          entityType: "visa_rate_card",
          entityId: d.id,
          beforeJson: { hygieneStatus: existing.hygieneStatus },
          afterJson: {
            visaBundleType: values.visaBundleType,
            durationBand: values.durationBand,
            currency: values.currency,
            hygieneStatus: values.hygieneStatus,
            isPeakOverride: values.isPeakOverride,
          },
        })
        return row ?? null
      }

      const [row] = await tx
        .insert(visaRateCards)
        .values(values)
        .returning({
          id: visaRateCards.id,
          hygieneStatus: visaRateCards.hygieneStatus,
          updatedAt: visaRateCards.updatedAt,
        })

      if (row) {
        await tx.insert(auditLogs).values({
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "visa_rate_card.created",
          entityType: "visa_rate_card",
          entityId: row.id,
          afterJson: {
            visaBundleType: values.visaBundleType,
            durationBand: values.durationBand,
            currency: values.currency,
            hygieneStatus: values.hygieneStatus,
            isPeakOverride: values.isPeakOverride,
          },
        })
      }
      return row ?? null
    })

    if (!saved) {
      return { ok: false, status: 404, error: "Visa rate card not found." }
    }

    safeRevalidateInventoryPage()
    return {
      ok: true,
      data: {
        id: saved.id,
        cardKind: "visa",
        hygieneStatus: saved.hygieneStatus,
        updatedAtIso: saved.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    return handleDbError(err, "Failed to save visa rate card.")
  }
}

export async function upsertTransportRateCardAction(
  input: unknown
): Promise<InventoryActionResult<RateCardMutationResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = upsertTransportRateCardSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted transport rate card fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const d = parsed.data
  const values = {
    supplierId: d.supplierId,
    vendorRateRef: d.vendorRateRef,
    sectorId: d.sectorId ?? null,
    serviceKind: d.serviceKind,
    routeCode: d.routeCode?.trim() || null,
    routeLabel: d.routeLabel,
    originCity: d.originCity?.trim() || null,
    destinationCity: d.destinationCity?.trim() || null,
    isDirected: d.isDirected,
    vehicleId: d.vehicleId,
    bookingMode: d.bookingMode,
    currency: d.currency,
    vendorPayableAmount: d.vendorPayableAmount,
    vendorRoePkrPerSar: d.currency === "PKR" ? null : (d.vendorRoePkrPerSar ?? null),
    dateScope: d.dateScope,
    validFrom: d.dateScope === "dated_slab" ? (d.validFrom ?? null) : null,
    validUntil: d.dateScope === "dated_slab" ? (d.validUntil ?? null) : null,
    isPeakOverride: d.isPeakOverride,
    hygieneStatus: d.hygieneStatus,
    quarantineReason: d.quarantineReason?.trim() || null,
  }

  try {
    const saved = await withTransaction(async (tx) => {
      if (d.id) {
        const [existing] = await tx
          .select({
            id: transportRateCards.id,
            hygieneStatus: transportRateCards.hygieneStatus,
          })
          .from(transportRateCards)
          .where(eq(transportRateCards.id, d.id))
          .limit(1)
        if (!existing) return null

        const [row] = await tx
          .update(transportRateCards)
          .set(values)
          .where(eq(transportRateCards.id, d.id))
          .returning({
            id: transportRateCards.id,
            hygieneStatus: transportRateCards.hygieneStatus,
            updatedAt: transportRateCards.updatedAt,
          })

        await tx.insert(auditLogs).values({
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "transport_rate_card.updated",
          entityType: "transport_rate_card",
          entityId: d.id,
          beforeJson: { hygieneStatus: existing.hygieneStatus },
          afterJson: {
            serviceKind: values.serviceKind,
            routeLabel: values.routeLabel,
            bookingMode: values.bookingMode,
            hygieneStatus: values.hygieneStatus,
            isPeakOverride: values.isPeakOverride,
          },
        })
        return row ?? null
      }

      const [row] = await tx
        .insert(transportRateCards)
        .values(values)
        .returning({
          id: transportRateCards.id,
          hygieneStatus: transportRateCards.hygieneStatus,
          updatedAt: transportRateCards.updatedAt,
        })

      if (row) {
        await tx.insert(auditLogs).values({
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "transport_rate_card.created",
          entityType: "transport_rate_card",
          entityId: row.id,
          afterJson: {
            serviceKind: values.serviceKind,
            routeLabel: values.routeLabel,
            bookingMode: values.bookingMode,
            hygieneStatus: values.hygieneStatus,
            isPeakOverride: values.isPeakOverride,
          },
        })
      }
      return row ?? null
    })

    if (!saved) {
      return { ok: false, status: 404, error: "Transport rate card not found." }
    }

    safeRevalidateInventoryPage()
    return {
      ok: true,
      data: {
        id: saved.id,
        cardKind: "transport",
        hygieneStatus: saved.hygieneStatus,
        updatedAtIso: saved.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    return handleDbError(err, "Failed to save transport rate card.")
  }
}

export async function setRateCardHygieneStatusAction(
  input: unknown
): Promise<InventoryActionResult<RateCardMutationResult>> {
  const authResult = await safeRequireSuperAdmin()
  if (!authResult.ok) return authResult
  const { session } = authResult

  const parsed = setRateCardHygieneStatusSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted hygiene status fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const { cardKind, cardId, hygieneStatus, quarantineReason } = parsed.data
  const nextReason =
    hygieneStatus === "active" ? null : quarantineReason?.trim() || null

  try {
    const saved = await withTransaction(async (tx) => {
      const targetTable =
        cardKind === "hotel"
          ? hotelRateCards
          : cardKind === "visa"
            ? visaRateCards
            : transportRateCards

      const [existing] = await tx
        .select({
          id: targetTable.id,
          hygieneStatus: targetTable.hygieneStatus,
          quarantineReason: targetTable.quarantineReason,
        })
        .from(targetTable)
        .where(eq(targetTable.id, cardId))
        .limit(1)

      if (!existing) return null

      const [row] = await tx
        .update(targetTable)
        .set({
          hygieneStatus,
          quarantineReason: nextReason,
        })
        .where(eq(targetTable.id, cardId))
        .returning({
          id: targetTable.id,
          hygieneStatus: targetTable.hygieneStatus,
          updatedAt: targetTable.updatedAt,
        })

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: `${cardKind}_rate_card.hygiene_updated`,
        entityType: `${cardKind}_rate_card`,
        entityId: cardId,
        beforeJson: {
          hygieneStatus: existing.hygieneStatus,
          quarantineReason: existing.quarantineReason,
        },
        afterJson: {
          hygieneStatus,
          quarantineReason: nextReason,
        },
      })

      return row ?? null
    })

    if (!saved) {
      return { ok: false, status: 404, error: `${cardKind} rate card not found.` }
    }

    safeRevalidateInventoryPage()
    return {
      ok: true,
      data: {
        id: saved.id,
        cardKind,
        hygieneStatus: saved.hygieneStatus,
        updatedAtIso: saved.updatedAt.toISOString(),
      },
    }
  } catch (err) {
    return handleDbError(err, "Failed to update rate card hygiene status.")
  }
}
