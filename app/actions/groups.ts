"use server"

import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"

import { db, withTransaction, type TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import {
  parseMultiHotelOptionsJsonb,
  type MultiHotelOption,
} from "@/db/schema/jsonb-parsers"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import { bumpInventoryRevisionTx } from "@/lib/domain/inventory-revision"
import { computeInventorySeatStatus } from "@/lib/domain/seat-status"
import {
  normalizeStopsCount,
  normalizeViaAirportCode,
  parseBaggageWeightKg,
  resolveCleanAirlineIdentity,
} from "@/lib/domain/vendor-sync"
import { extractClientIp } from "@/lib/rate-limit"
import {
  revalidateInventorySeoPaths,
  type RevalidateInventorySeoOptions,
} from "@/lib/seo/revalidate-public"
import { buildCorridorRouteSlug } from "@/lib/seo/slugs"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import { invalidateFlightMatrixCache } from "@/lib/umrah/flight-matrix-engine"
import {
  buildCanonicalTicketFlightKey,
  buildNormalizedCanonicalFlightKey,
} from "@/lib/umrah/vendor-winner-comparator"
import {
  cloneGroupDepartureBatchSchema,
  groupDepartureSchema,
  groupPackageBatchInputSchema,
  groupPackageSchema,
  groupTicketSchema,
  type GroupDepartureInput,
  type GroupPackageBatchInput,
  type GroupPackageInput,
  type GroupTicketInput,
} from "@/lib/validations/catalog"
import {
  submitGroupBookingApplication,
  submitHajjInquiryApplication,
} from "./applications"

const uuidIdSchema = z.string().uuid("Invalid identifier")

const studioPackageFlagsSchema = z.object({
  clearMultiHotelOptions: z.boolean().optional(),
  resetToSupplierMarkup: z.boolean().optional(),
})

const studioTicketFlagsSchema = z.object({
  resetToSupplierMarkup: z.boolean().optional(),
})

const alignedMultiHotelOptionsSchema = z
  .array(groupPackageSchema.shape.multiHotelOptions.unwrap().element)
  .max(50, "Cannot bundle more than 50 hotel options in one group package")
  .default([])

const studioAlignedGroupPackageSchema = groupPackageSchema.safeExtend({
  multiHotelOptions: alignedMultiHotelOptionsSchema,
})

const studioAlignedGroupDepartureSchema = groupDepartureSchema.safeExtend({
  totalSeats: z.number().int().min(1).max(2000),
  bookedSeats: z.number().int().min(0).max(2000).default(0),
})

const studioAlignedGroupPackageBatchInputSchema =
  groupPackageBatchInputSchema.safeExtend({
    totalSeats: z.number().int().min(1).max(2000),
    bookedSeats: z.number().int().min(0).max(2000).default(0),
  })

const studioAlignedUpsertGroupPackageWithBatchesSchema = z.object({
  package: studioAlignedGroupPackageSchema,
  batches: z.array(studioAlignedGroupPackageBatchInputSchema).max(30).default([]),
})

const studioAlignedGroupTicketSchema = groupTicketSchema.safeExtend({
  totalSeats: z.number().int().min(1).max(2000),
  bookedSeats: z.number().int().min(0).max(2000).default(0),
})

function getTodayPktIsoDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

type StudioPackageFlags = z.infer<typeof studioPackageFlagsSchema>

function extractPackageFlagsFromRaw(raw: unknown): {
  success: boolean
  flags: StudioPackageFlags
  error?: string
} {
  if (!raw || typeof raw !== "object") {
    return { success: true, flags: {} }
  }
  const parsed = studioPackageFlagsSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      success: false,
      flags: {},
      error:
        parsed.error.issues[0]?.message ||
        "Invalid package curation flag parameters.",
    }
  }
  return { success: true, flags: parsed.data }
}

class GroupTransactionAbortError extends Error {
  public readonly code?: string

  constructor(message: string, code?: string) {
    super(message)
    this.name = "GroupTransactionAbortError"
    this.code = code
  }
}

function extractPgErrorCode(err: unknown): string | null {
  let current: unknown = err
  let depth = 0
  while (current && typeof current === "object" && depth < 6) {
    const candidate = current as { code?: unknown; cause?: unknown }
    if (typeof candidate.code === "string" && candidate.code.length > 0) {
      return candidate.code
    }
    current = candidate.cause
    depth += 1
  }
  return null
}

function extractPgErrorConstraint(err: unknown): string {
  let current: unknown = err
  let depth = 0
  const parts: string[] = []
  while (current && typeof current === "object" && depth < 6) {
    const candidate = current as {
      constraint?: unknown
      detail?: unknown
      message?: unknown
      cause?: unknown
    }
    if (typeof candidate.constraint === "string") {
      parts.push(candidate.constraint)
    }
    if (typeof candidate.detail === "string") {
      parts.push(candidate.detail)
    }
    if (typeof candidate.message === "string") {
      parts.push(candidate.message)
    }
    current = candidate.cause
    depth += 1
  }
  return parts.join(" ").toLowerCase()
}

function isForeignKeyError(err: unknown): boolean {
  const code = extractPgErrorCode(err)
  if (code === "23503") return true
  if (!err || typeof err !== "object") return false
  const msg =
    "message" in err ? String((err as { message: unknown }).message) : ""
  const causeMsg =
    "cause" in err &&
    err.cause &&
    typeof err.cause === "object" &&
    "message" in err.cause
      ? String((err.cause as { message: unknown }).message)
      : ""
  const combined = `${msg} ${causeMsg}`.toLowerCase()
  return (
    combined.includes("23503") ||
    combined.includes("foreign key") ||
    combined.includes("violates foreign key constraint")
  )
}

function isUniqueConstraintError(err: unknown): boolean {
  const code = extractPgErrorCode(err)
  if (code === "23505") return true
  if (!err || typeof err !== "object") return false
  const msg =
    "message" in err ? String((err as { message: unknown }).message) : ""
  const causeMsg =
    "cause" in err &&
    err.cause &&
    typeof err.cause === "object" &&
    "message" in err.cause
      ? String((err.cause as { message: unknown }).message)
      : ""
  const combined = `${msg} ${causeMsg}`.toLowerCase()
  return combined.includes("23505") || combined.includes("unique constraint")
}

function revalidateGroupInventoryPaths(
  options?: RevalidateInventorySeoOptions
): void {
  invalidateFlightMatrixCache()
  try {
    revalidatePath("/admin")
    revalidatePath("/admin/studio")
    revalidatePath("/admin/desk")
    revalidatePath("/admin/catalog")
    revalidatePath("/admin/groups")
  } catch {
    // Safe no-op outside Next.js incremental cache runtime
  }
  revalidateInventorySeoPaths(options)
}

function redactMultiHotelOptionsForStaff(
  raw: unknown
): MultiHotelOption[] {
  return parseMultiHotelOptionsJsonb(raw).map((opt) => ({
    ...opt,
    vendorExternalRef: undefined,
    netSharingPkr: null,
    netQuintPkr: null,
    netQuadPkr: null,
    netTriplePkr: null,
    netDoublePkr: null,
    netChildWithoutBedPkr: null,
    netInfantPkr: null,
  }))
}

function redactGroupPackageForRole(
  row: typeof schema.groupPackages.$inferSelect,
  role: string
): typeof schema.groupPackages.$inferSelect {
  if (role === "super_admin") {
    return row
  }
  const safeMultiHotelOptions = redactMultiHotelOptionsForStaff(
    row.multiHotelOptions
  )
  return {
    ...row,
    supplierId: null,
    vendorExternalRef: null,
    netSharingPkr: null,
    netQuintPkr: null,
    netQuadPkr: null,
    netTriplePkr: null,
    netDoublePkr: null,
    netChildWithoutBedPkr: null,
    netInfantPkr: null,
    markupMode: null,
    markupValue: null,
    hasCustomMarkup: false,
    multiHotelOptions: safeMultiHotelOptions,
  }
}

function redactGroupTicketForRole(
  row: typeof schema.groupTickets.$inferSelect,
  role: string
): typeof schema.groupTickets.$inferSelect {
  if (role === "super_admin") {
    return row
  }
  return {
    ...row,
    ticketCode: maskPublicVendorCode(row.ticketCode),
    supplierId: null,
    vendorExternalRef: null,
    upstreamSource: null,
    netAdultPkr: null,
    netChildPkr: null,
    netInfantPkr: null,
    markupMode: null,
    markupValue: null,
    hasCustomMarkup: false,
  }
}

// ==========================================
// 1. GROUP PACKAGES CRUD & SHARED TX HELPERS
// ==========================================

/**
 * Lazy-loads `multiHotelOptions` for a single Group Package in Studio (`admin` / `super_admin`),
 * redacting wholesale `net*Pkr` and `vendorExternalRef` fields for non-`super_admin` staff (`T-061`).
 */
export async function getStudioPackageMultiHotelOptionsAction(
  packageId: string
) {
  const session = await requireAdmin()

  const idCheck = uuidIdSchema.safeParse(packageId)
  if (!idCheck.success) {
    return {
      success: false as const,
      error: "Invalid group package ID.",
    }
  }

  const [row] = await db
    .select({
      id: schema.groupPackages.id,
      multiHotelOptions: schema.groupPackages.multiHotelOptions,
    })
    .from(schema.groupPackages)
    .where(eq(schema.groupPackages.id, idCheck.data))
    .limit(1)

  if (!row) {
    return {
      success: false as const,
      error: "Group package not found.",
    }
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const rawOptions = parseMultiHotelOptionsJsonb(row.multiHotelOptions)

  const safeOptions = isSuperAdmin
    ? rawOptions
    : redactMultiHotelOptionsForStaff(rawOptions)

  return {
    success: true as const,
    multiHotelOptions: safeOptions,
  }
}

async function upsertGroupPackageInTx(
  tx: TransactionClient,
  session: { user: { id: string; role: string } },
  validated: GroupPackageInput & StudioPackageFlags,
  options?: {
    skipAuditLog?: boolean
    clearMultiHotelOptions?: boolean
    resetToSupplierMarkup?: boolean
  }
): Promise<{
  previousSlug: string | null
  packageRow: typeof schema.groupPackages.$inferSelect
}> {
  const isSuperAdmin = session.user.role === "super_admin"
  const clearMultiHotelOptions = Boolean(
    options?.clearMultiHotelOptions ?? validated.clearMultiHotelOptions
  )
  const resetToSupplierMarkup = Boolean(
    options?.resetToSupplierMarkup ?? validated.resetToSupplierMarkup
  )
  const hasExplicitCustomMarkup =
    validated.markupMode !== null &&
    validated.markupMode !== undefined &&
    validated.markupValue !== null &&
    validated.markupValue !== undefined

  const sanitizedMultiHotelOptions: MultiHotelOption[] =
    validated.multiHotelOptions.map((opt) =>
      isSuperAdmin
        ? opt
        : {
            pkgCode: opt.pkgCode,
            label: opt.label,
            makkahHotelName: opt.makkahHotelName,
            makkahDistance: opt.makkahDistance,
            makkahShuttle: opt.makkahShuttle,
            makkahOrSimilar: opt.makkahOrSimilar,
            makkahNights: opt.makkahNights,
            madinahHotelName: opt.madinahHotelName,
            madinahDistance: opt.madinahDistance,
            madinahShuttle: opt.madinahShuttle,
            madinahOrSimilar: opt.madinahOrSimilar,
            madinahNights: opt.madinahNights,
            stays: opt.stays,
            sharingPricePkr: opt.sharingPricePkr,
            quintPricePkr: opt.quintPricePkr,
            quadPricePkr: opt.quadPricePkr,
            triplePricePkr: opt.triplePricePkr,
            doublePricePkr: opt.doublePricePkr,
            childWithoutBedPricePkr: opt.childWithoutBedPricePkr,
            infantPricePkr: opt.infantPricePkr,
            vendorExternalRef: opt.vendorExternalRef,
          }
    )

  if (validated.id) {
    const [existingRow] = await tx
      .select()
      .from(schema.groupPackages)
      .where(eq(schema.groupPackages.id, validated.id))
      .limit(1)

    if (!existingRow) {
      throw new GroupTransactionAbortError(
        "Group package not found.",
        "NOT_FOUND"
      )
    }

    const previousSlug = existingRow.slug
    const resolvedSlug = validated.slug || existingRow.slug

    const existingMultiOptions = parseMultiHotelOptionsJsonb(
      existingRow.multiHotelOptions
    )
    const existingNetMap = new Map(
      existingMultiOptions.map((opt) => [opt.pkgCode, opt])
    )
    const shouldPreserveExistingMultiOptions =
      existingMultiOptions.length > 0 &&
      sanitizedMultiHotelOptions.length === 0 &&
      !clearMultiHotelOptions

    const mergedMultiOptions: MultiHotelOption[] =
      shouldPreserveExistingMultiOptions
        ? existingMultiOptions
        : sanitizedMultiHotelOptions.map((opt) => {
            const prev = existingNetMap.get(opt.pkgCode)
            if (!isSuperAdmin) {
              return prev
                ? {
                    ...opt,
                    netSharingPkr: prev.netSharingPkr,
                    netQuintPkr: prev.netQuintPkr,
                    netQuadPkr: prev.netQuadPkr,
                    netTriplePkr: prev.netTriplePkr,
                    netDoublePkr: prev.netDoublePkr,
                    netChildWithoutBedPkr: prev.netChildWithoutBedPkr,
                    netInfantPkr: prev.netInfantPkr,
                  }
                : opt
            }
            if (!prev) return opt
            return {
              ...opt,
              netSharingPkr:
                opt.netSharingPkr !== undefined
                  ? opt.netSharingPkr
                  : prev.netSharingPkr,
              netQuintPkr:
                opt.netQuintPkr !== undefined
                  ? opt.netQuintPkr
                  : prev.netQuintPkr,
              netQuadPkr:
                opt.netQuadPkr !== undefined
                  ? opt.netQuadPkr
                  : prev.netQuadPkr,
              netTriplePkr:
                opt.netTriplePkr !== undefined
                  ? opt.netTriplePkr
                  : prev.netTriplePkr,
              netDoublePkr:
                opt.netDoublePkr !== undefined
                  ? opt.netDoublePkr
                  : prev.netDoublePkr,
              netChildWithoutBedPkr:
                opt.netChildWithoutBedPkr !== undefined
                  ? opt.netChildWithoutBedPkr
                  : prev.netChildWithoutBedPkr,
              netInfantPkr:
                opt.netInfantPkr !== undefined
                  ? opt.netInfantPkr
                  : prev.netInfantPkr,
            }
          })

    const effectiveSupplierId =
      isSuperAdmin && validated.supplierId !== undefined
        ? validated.supplierId
        : (existingRow.supplierId ?? null)

    let linkedSupplier:
      | {
          umrahMarkupMode: "fixed_pkr" | "percent"
          umrahMarkupValue: number
        }
      | undefined
    if (isSuperAdmin && effectiveSupplierId) {
      const [supRow] = await tx
        .select({
          umrahMarkupMode: schema.suppliers.umrahMarkupMode,
          umrahMarkupValue: schema.suppliers.umrahMarkupValue,
        })
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, effectiveSupplierId))
        .limit(1)
      linkedSupplier = supRow
    }

    const retailPriceChanged =
      validated.quadPricePkr !== existingRow.quadPricePkr ||
      validated.triplePricePkr !== existingRow.triplePricePkr ||
      validated.doublePricePkr !== existingRow.doublePricePkr ||
      validated.sharingPricePkr !== existingRow.sharingPricePkr ||
      validated.quintPricePkr !== existingRow.quintPricePkr ||
      validated.childWithoutBedPricePkr !==
        existingRow.childWithoutBedPricePkr ||
      validated.infantPricePkr !== existingRow.infantPricePkr

    const effectiveMarkupMode =
      validated.markupMode !== undefined
        ? validated.markupMode
        : existingRow.markupMode
    const effectiveMarkupValue =
      validated.markupValue !== undefined
        ? validated.markupValue
        : existingRow.markupValue
    const markupChanged =
      (validated.markupMode !== undefined &&
        validated.markupMode !== existingRow.markupMode) ||
      (validated.markupValue !== undefined &&
        validated.markupValue !== existingRow.markupValue)

    const markupDiffersFromSupplier = linkedSupplier
      ? (effectiveMarkupMode !== null &&
          effectiveMarkupMode !== undefined &&
          effectiveMarkupMode !== linkedSupplier.umrahMarkupMode) ||
        (effectiveMarkupValue !== null &&
          effectiveMarkupValue !== undefined &&
          effectiveMarkupValue !== linkedSupplier.umrahMarkupValue)
      : hasExplicitCustomMarkup

    const nextHasCustomMarkup = resetToSupplierMarkup
      ? false
      : linkedSupplier
        ? retailPriceChanged || markupDiffersFromSupplier
          ? true
          : existingRow.hasCustomMarkup
        : hasExplicitCustomMarkup
          ? true
          : existingRow.hasCustomMarkup

    const nextLockRetailPrices = resetToSupplierMarkup
      ? false
      : retailPriceChanged
        ? true
        : isSuperAdmin && markupChanged && hasExplicitCustomMarkup
          ? false
          : Boolean(existingRow.lockRetailPrices)

    const existingByVendorRefMap = new Map<
      string,
      (typeof existingMultiOptions)[number]
    >()
    for (const prevOpt of existingMultiOptions) {
      if (prevOpt.vendorExternalRef) {
        existingByVendorRefMap.set(prevOpt.vendorExternalRef, prevOpt)
      }
    }

    const multiHotelOptionsHotelsChanged =
      !shouldPreserveExistingMultiOptions &&
      mergedMultiOptions.some((opt) => {
        const prev =
          existingNetMap.get(opt.pkgCode) ??
          (opt.vendorExternalRef
            ? existingByVendorRefMap.get(opt.vendorExternalRef)
            : undefined)
        if (!prev) return true
        return (
          opt.makkahHotelName !== prev.makkahHotelName ||
          (opt.makkahDistance ?? "") !== (prev.makkahDistance ?? "") ||
          Boolean(opt.makkahShuttle) !== Boolean(prev.makkahShuttle) ||
          opt.madinahHotelName !== prev.madinahHotelName ||
          (opt.madinahDistance ?? "") !== (prev.madinahDistance ?? "") ||
          Boolean(opt.madinahShuttle) !== Boolean(prev.madinahShuttle)
        )
      })

    const hotelsChanged =
      (validated.makkahHotelId || null) !==
        (existingRow.makkahHotelId ?? null) ||
      (validated.madinahHotelId || null) !==
        (existingRow.madinahHotelId ?? null) ||
      (validated.makkahHotelNameSnapshot !== undefined &&
        (validated.makkahHotelNameSnapshot || null) !==
          existingRow.makkahHotelNameSnapshot) ||
      (validated.madinahHotelNameSnapshot !== undefined &&
        (validated.madinahHotelNameSnapshot || null) !==
          existingRow.madinahHotelNameSnapshot) ||
      (validated.makkahDistanceMeters !== undefined &&
        validated.makkahDistanceMeters !== existingRow.makkahDistanceMeters) ||
      (validated.madinahDistanceMeters !== undefined &&
        validated.madinahDistanceMeters !==
          existingRow.madinahDistanceMeters) ||
      (validated.makkahStars !== undefined &&
        validated.makkahStars !== existingRow.makkahStars) ||
      (validated.madinahStars !== undefined &&
        validated.madinahStars !== existingRow.madinahStars) ||
      (validated.makkahIsShuttle !== undefined &&
        validated.makkahIsShuttle !== existingRow.makkahIsShuttle) ||
      (validated.madinahIsShuttle !== undefined &&
        validated.madinahIsShuttle !== existingRow.madinahIsShuttle) ||
      multiHotelOptionsHotelsChanged

    const nextLockCuratedHotels = resetToSupplierMarkup
      ? false
      : hotelsChanged
        ? true
        : Boolean(existingRow.lockCuratedHotels)

    const contentOrPricingChanged =
      validated.title !== existingRow.title ||
      resolvedSlug !== existingRow.slug ||
      validated.tier !== existingRow.tier ||
      validated.packageMode !== existingRow.packageMode ||
      validated.durationDays !== existingRow.durationDays ||
      validated.makkahNights !== existingRow.makkahNights ||
      validated.madinahNights !== existingRow.madinahNights ||
      (validated.airlineId || null) !== (existingRow.airlineId ?? null) ||
      hotelsChanged ||
      validated.includesVisa !== existingRow.includesVisa ||
      validated.includesTransport !== existingRow.includesTransport ||
      validated.includesZiyarat !== existingRow.includesZiyarat ||
      retailPriceChanged ||
      (isSuperAdmin && (markupChanged || resetToSupplierMarkup)) ||
      (!shouldPreserveExistingMultiOptions &&
        JSON.stringify(mergedMultiOptions) !==
          JSON.stringify(existingMultiOptions)) ||
      JSON.stringify(validated.giftedInclusions) !==
        JSON.stringify(existingRow.giftedInclusions ?? []) ||
      JSON.stringify(validated.highlights) !==
        JSON.stringify(existingRow.highlights ?? [])

    const nextIsCuratedInStudio =
      Boolean(existingRow.isCuratedInStudio) || contentOrPricingChanged

    const wholesaleUpdates = isSuperAdmin
      ? {
          ...(validated.supplierId !== undefined
            ? { supplierId: validated.supplierId }
            : {}),
          ...(validated.vendorExternalRef !== undefined
            ? { vendorExternalRef: validated.vendorExternalRef }
            : {}),
          ...(validated.netSharingPkr !== undefined
            ? { netSharingPkr: validated.netSharingPkr }
            : {}),
          ...(validated.netQuintPkr !== undefined
            ? { netQuintPkr: validated.netQuintPkr }
            : {}),
          ...(validated.netQuadPkr !== undefined
            ? { netQuadPkr: validated.netQuadPkr }
            : {}),
          ...(validated.netTriplePkr !== undefined
            ? { netTriplePkr: validated.netTriplePkr }
            : {}),
          ...(validated.netDoublePkr !== undefined
            ? { netDoublePkr: validated.netDoublePkr }
            : {}),
          ...(validated.netChildWithoutBedPkr !== undefined
            ? { netChildWithoutBedPkr: validated.netChildWithoutBedPkr }
            : {}),
          ...(validated.netInfantPkr !== undefined
            ? { netInfantPkr: validated.netInfantPkr }
            : {}),
          ...(validated.markupMode !== undefined
            ? { markupMode: validated.markupMode }
            : {}),
          ...(validated.markupValue !== undefined
            ? { markupValue: validated.markupValue }
            : {}),
          hasCustomMarkup: nextHasCustomMarkup,
        }
      : {}

    const [updated] = await tx
      .update(schema.groupPackages)
      .set({
        title: validated.title,
        slug: resolvedSlug,
        tier: validated.tier,
        packageMode: validated.packageMode,
        durationDays: validated.durationDays,
        makkahNights: validated.makkahNights,
        madinahNights: validated.madinahNights,
        airlineId: validated.airlineId || null,
        makkahHotelId: validated.makkahHotelId || null,
        madinahHotelId: validated.madinahHotelId || null,
        makkahHotelNameSnapshot:
          validated.makkahHotelNameSnapshot !== undefined
            ? validated.makkahHotelNameSnapshot || null
            : existingRow.makkahHotelNameSnapshot,
        makkahDistanceMeters:
          validated.makkahDistanceMeters !== undefined
            ? validated.makkahDistanceMeters
            : existingRow.makkahDistanceMeters,
        makkahStars:
          validated.makkahStars !== undefined
            ? validated.makkahStars
            : existingRow.makkahStars,
        makkahIsShuttle:
          validated.makkahIsShuttle !== undefined
            ? validated.makkahIsShuttle
            : existingRow.makkahIsShuttle,
        madinahHotelNameSnapshot:
          validated.madinahHotelNameSnapshot !== undefined
            ? validated.madinahHotelNameSnapshot || null
            : existingRow.madinahHotelNameSnapshot,
        madinahDistanceMeters:
          validated.madinahDistanceMeters !== undefined
            ? validated.madinahDistanceMeters
            : existingRow.madinahDistanceMeters,
        madinahStars:
          validated.madinahStars !== undefined
            ? validated.madinahStars
            : existingRow.madinahStars,
        madinahIsShuttle:
          validated.madinahIsShuttle !== undefined
            ? validated.madinahIsShuttle
            : existingRow.madinahIsShuttle,
        includesVisa: validated.includesVisa,
        includesTransport: validated.includesTransport,
        includesZiyarat: validated.includesZiyarat,
        quadPricePkr: validated.quadPricePkr,
        triplePricePkr: validated.triplePricePkr,
        doublePricePkr: validated.doublePricePkr,
        sharingPricePkr: validated.sharingPricePkr,
        quintPricePkr: validated.quintPricePkr,
        childWithoutBedPricePkr: validated.childWithoutBedPricePkr,
        infantPricePkr: validated.infantPricePkr,
        giftedInclusions: validated.giftedInclusions,
        multiHotelOptions: mergedMultiOptions,
        highlights: validated.highlights,
        lockRetailPrices: nextLockRetailPrices,
        lockCuratedHotels: nextLockCuratedHotels,
        isCuratedInStudio: nextIsCuratedInStudio,
        isFeatured: validated.isFeatured,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
        ...wholesaleUpdates,
        updatedAt: new Date(),
      })
      .where(eq(schema.groupPackages.id, validated.id))
      .returning()

    if (!updated) {
      throw new GroupTransactionAbortError(
        "Group package not found.",
        "NOT_FOUND"
      )
    }

    if (!validated.isActive) {
      await tx
        .update(schema.groupDepartures)
        .set({
          status: "closed",
          closedReason: "manual_admin",
          updatedAt: new Date(),
        })
        .where(
          sql`${schema.groupDepartures.packageId} = ${updated.id} AND ${schema.groupDepartures.status} IN ('open', 'filling_fast')`
        )
    }

    if (!options?.skipAuditLog) {
      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_package.update",
          entityType: "group_package",
          entityId: updated.id,
          after: {
            slug: updated.slug,
            packageMode: updated.packageMode,
            isActive: validated.isActive,
          },
        },
        tx
      )
    }

    await bumpInventoryRevisionTx(tx)

    return { previousSlug, packageRow: updated }
  }

  let insertHasCustomMarkup = !resetToSupplierMarkup && hasExplicitCustomMarkup
  if (isSuperAdmin && validated.supplierId && !resetToSupplierMarkup) {
    const [insertSup] = await tx
      .select({
        umrahMarkupMode: schema.suppliers.umrahMarkupMode,
        umrahMarkupValue: schema.suppliers.umrahMarkupValue,
      })
      .from(schema.suppliers)
      .where(eq(schema.suppliers.id, validated.supplierId))
      .limit(1)
    if (insertSup) {
      insertHasCustomMarkup =
        (validated.markupMode !== null &&
          validated.markupMode !== undefined &&
          validated.markupMode !== insertSup.umrahMarkupMode) ||
        (validated.markupValue !== null &&
          validated.markupValue !== undefined &&
          validated.markupValue !== insertSup.umrahMarkupValue)
    }
  }

  const [inserted] = await tx
    .insert(schema.groupPackages)
    .values({
      title: validated.title,
      slug: validated.slug,
      tier: validated.tier,
      packageMode: validated.packageMode,
      durationDays: validated.durationDays,
      makkahNights: validated.makkahNights,
      madinahNights: validated.madinahNights,
      airlineId: validated.airlineId || null,
      makkahHotelId: validated.makkahHotelId || null,
      madinahHotelId: validated.madinahHotelId || null,
      makkahHotelNameSnapshot: validated.makkahHotelNameSnapshot || null,
      makkahDistanceMeters: validated.makkahDistanceMeters ?? null,
      makkahStars: validated.makkahStars ?? null,
      makkahIsShuttle: validated.makkahIsShuttle ?? false,
      madinahHotelNameSnapshot: validated.madinahHotelNameSnapshot || null,
      madinahDistanceMeters: validated.madinahDistanceMeters ?? null,
      madinahStars: validated.madinahStars ?? null,
      madinahIsShuttle: validated.madinahIsShuttle ?? false,
      includesVisa: validated.includesVisa,
      includesTransport: validated.includesTransport,
      includesZiyarat: validated.includesZiyarat,
      quadPricePkr: validated.quadPricePkr,
      triplePricePkr: validated.triplePricePkr,
      doublePricePkr: validated.doublePricePkr,
      sharingPricePkr: validated.sharingPricePkr,
      quintPricePkr: validated.quintPricePkr,
      childWithoutBedPricePkr: validated.childWithoutBedPricePkr,
      infantPricePkr: validated.infantPricePkr,
      ...(isSuperAdmin
        ? {
            supplierId: validated.supplierId ?? null,
            vendorExternalRef: validated.vendorExternalRef ?? null,
            netSharingPkr: validated.netSharingPkr ?? null,
            netQuintPkr: validated.netQuintPkr ?? null,
            netQuadPkr: validated.netQuadPkr ?? null,
            netTriplePkr: validated.netTriplePkr ?? null,
            netDoublePkr: validated.netDoublePkr ?? null,
            netChildWithoutBedPkr: validated.netChildWithoutBedPkr ?? null,
            netInfantPkr: validated.netInfantPkr ?? null,
            markupMode: validated.markupMode ?? null,
            markupValue: validated.markupValue ?? null,
            hasCustomMarkup: insertHasCustomMarkup,
          }
        : {}),
      lockRetailPrices: Boolean(
        isSuperAdmin &&
          validated.supplierId &&
          !resetToSupplierMarkup &&
          !hasExplicitCustomMarkup
      ),
      isCuratedInStudio: true,
      giftedInclusions: validated.giftedInclusions,
      multiHotelOptions: sanitizedMultiHotelOptions,
      highlights: validated.highlights,
      isFeatured: validated.isFeatured,
      isActive: validated.isActive,
      sortOrder: validated.sortOrder,
    })
    .returning()

  if (!options?.skipAuditLog) {
    await recordAuditLog(
      {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "group_package.create",
        entityType: "group_package",
        entityId: inserted.id,
        after: {
          slug: validated.slug,
          title: validated.title,
          packageMode: validated.packageMode,
        },
      },
      tx
    )
  }

  await bumpInventoryRevisionTx(tx)

  return { previousSlug: null, packageRow: inserted }
}

function computeEffectiveBatchStatus(
  requestedStatus: "open" | "filling_fast" | "sold_out" | "closed",
  totalSeats: number,
  bookedSeats: number,
  forceClosed: boolean
): "open" | "filling_fast" | "sold_out" | "closed" {
  return computeInventorySeatStatus({
    totalSeats,
    bookedSeats,
    currentStatus: requestedStatus,
    preserveClosed: true,
    forceClosed: forceClosed || requestedStatus === "closed",
  })
}

async function resolveClientIp(): Promise<string> {
  try {
    const reqHeaders = await headers()
    return extractClientIp(reqHeaders)
  } catch {
    return "127.0.0.1"
  }
}

async function upsertGroupDepartureInTx(
  tx: TransactionClient,
  session: { user: { id: string; role: string } },
  validated:
    GroupDepartureInput | (GroupPackageBatchInput & { packageId: string }),
  options?: {
    forceClosed?: boolean
    restrictToPackageId?: string
    skipAuditLog?: boolean
  }
): Promise<typeof schema.groupDepartures.$inferSelect> {
  if (validated.returnDate < validated.departureDate) {
    throw new GroupTransactionAbortError(
      "Return date cannot be earlier than departure date.",
      "INVALID_DATE_ORDER"
    )
  }

  const [depCityRow, parentPkgRow] = await Promise.all([
    tx
      .select({ airportCode: schema.departureCities.airportCode })
      .from(schema.departureCities)
      .where(eq(schema.departureCities.id, validated.departureCityId))
      .limit(1),
    tx
      .select({
        packageMode: schema.groupPackages.packageMode,
        airlineId: schema.groupPackages.airlineId,
      })
      .from(schema.groupPackages)
      .where(eq(schema.groupPackages.id, validated.packageId))
      .limit(1),
  ])

  let parentAirlineIata: string | null = null
  if (parentPkgRow[0]?.airlineId) {
    const [airlineRow] = await tx
      .select({ iataCode: schema.airlines.iataCode })
      .from(schema.airlines)
      .where(eq(schema.airlines.id, parentPkgRow[0].airlineId))
      .limit(1)
    parentAirlineIata = airlineRow?.iataCode ?? null
  }
  const gatewayCodeForKey = depCityRow[0]?.airportCode ?? "LHE"
  const packageModeForKey = parentPkgRow[0]?.packageMode ?? "with_flight"
  const depStopsCount = normalizeStopsCount(
    validated.stopsCount,
    validated.isDirect
  )
  const depViaAirportCode = normalizeViaAirportCode(
    validated.viaAirportCode,
    depStopsCount
  )
  const depIsDirect =
    validated.isDirect !== undefined
      ? validated.isDirect && depStopsCount === 0
      : depStopsCount === 0
  const depSeatsPlus = validated.seatsPlus ?? false
  const depOutboundBaggageKg = parseBaggageWeightKg(
    null,
    validated.baggageAllowance
  )

  if (validated.id) {
    const lockRes = await tx.execute(
      sql`SELECT id, package_id, booked_seats, status, arrival_airport_code, is_direct, stops_count, via_airport_code, seats_plus FROM group_departures WHERE id = ${validated.id} FOR UPDATE`
    )
    const existingDep = (
      lockRes as unknown as {
        rows?: Array<{
          id: string
          package_id: string
          booked_seats: number
          status: "open" | "filling_fast" | "sold_out" | "closed"
          arrival_airport_code?: string | null
          is_direct?: boolean
          stops_count?: number
          via_airport_code?: string | null
          seats_plus?: boolean
        }>
      }
    ).rows?.[0]

    if (
      !existingDep ||
      (options?.restrictToPackageId &&
        existingDep.package_id !== options.restrictToPackageId)
    ) {
      throw new GroupTransactionAbortError(
        "Group departure batch not found.",
        "NOT_FOUND"
      )
    }

    const liveBookedSeats = existingDep.booked_seats
    if (validated.totalSeats < liveBookedSeats) {
      throw new GroupTransactionAbortError(
        `Cannot reduce total seats (${validated.totalSeats}) below already booked seats (${liveBookedSeats}).`,
        "TOTAL_BELOW_BOOKED"
      )
    }

    const effectiveStopsCount =
      validated.stopsCount !== undefined || validated.isDirect !== undefined
        ? depStopsCount
        : (existingDep.stops_count ?? 0)
    const effectiveViaAirportCode =
      validated.viaAirportCode !== undefined
        ? normalizeViaAirportCode(validated.viaAirportCode, effectiveStopsCount)
        : effectiveStopsCount > 0
          ? (existingDep.via_airport_code ?? null)
          : null
    const effectiveIsDirect =
      validated.isDirect !== undefined || validated.stopsCount !== undefined
        ? depIsDirect
        : (existingDep.is_direct ?? effectiveStopsCount === 0)
    const effectiveSeatsPlus =
      validated.seatsPlus !== undefined
        ? validated.seatsPlus
        : (existingDep.seats_plus ?? false)
    const effectiveArrivalCode =
      (existingDep.arrival_airport_code || "JED").trim().toUpperCase() || "JED"
    const depCanonicalFlightKey =
      buildNormalizedCanonicalFlightKey({
        gatewayCode: gatewayCodeForKey,
        arrivalAirportCode: effectiveArrivalCode,
        outboundDate: validated.departureDate,
        returnDate: validated.returnDate,
        airlineIataCode: parentAirlineIata,
        outboundFlightNumber: validated.outboundFlightNumber || null,
        returnFlightNumber: validated.returnFlightNumber || null,
        packageMode: packageModeForKey,
        stopsCount: effectiveStopsCount,
        viaAirportCode: effectiveViaAirportCode,
      }) || null

    const todayPktIso = getTodayPktIsoDate()
    const isExpired = validated.departureDate < todayPktIso
    const effectiveForceClosed = Boolean(options?.forceClosed) || isExpired
    const effectiveStatus = computeEffectiveBatchStatus(
      validated.status,
      validated.totalSeats,
      liveBookedSeats,
      effectiveForceClosed
    )
    const effectiveClosedReason: "manual_admin" | "expired" | null =
      effectiveStatus === "closed"
        ? isExpired
          ? "expired"
          : "manual_admin"
        : null

    const [updated] = await tx
      .update(schema.groupDepartures)
      .set({
        packageId: validated.packageId,
        batchCode: validated.batchCode,
        departureCityId: validated.departureCityId,
        arrivalAirportCode: effectiveArrivalCode,
        canonicalFlightKey: depCanonicalFlightKey,
        departureDate: validated.departureDate,
        returnDate: validated.returnDate,
        totalSeats: validated.totalSeats,
        // Preserve live `bookedSeats` so stale admin forms never clobber concurrent approvals (`T-061`)
        bookedSeats: liveBookedSeats,
        status: effectiveStatus,
        closedReason: effectiveClosedReason,
        quadPriceOverridePkr: validated.quadPriceOverridePkr ?? null,
        triplePriceOverridePkr: validated.triplePriceOverridePkr ?? null,
        doublePriceOverridePkr: validated.doublePriceOverridePkr ?? null,
        sharingPriceOverridePkr: validated.sharingPriceOverridePkr ?? null,
        quintPriceOverridePkr: validated.quintPriceOverridePkr ?? null,
        outboundFlightNumber: validated.outboundFlightNumber || null,
        returnFlightNumber: validated.returnFlightNumber || null,
        flightScheduleSummary: validated.flightScheduleSummary || null,
        routingNote: validated.routingNote || null,
        baggageAllowance: validated.baggageAllowance || null,
        ...(depOutboundBaggageKg !== null
          ? { outboundBaggageKg: depOutboundBaggageKg }
          : {}),
        isDirect: effectiveIsDirect,
        stopsCount: effectiveStopsCount,
        viaAirportCode: effectiveViaAirportCode,
        seatsPlus: effectiveSeatsPlus,
        updatedAt: new Date(),
      })
      .where(eq(schema.groupDepartures.id, validated.id))
      .returning()

    if (!options?.skipAuditLog) {
      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_departure.update",
          entityType: "group_departure",
          entityId: validated.id,
          after: {
            batchCode: validated.batchCode,
            totalSeats: validated.totalSeats,
            bookedSeats: liveBookedSeats,
            status: effectiveStatus,
          },
        },
        tx
      )
    }

    await bumpInventoryRevisionTx(tx)

    return updated
  }

  if (validated.totalSeats < validated.bookedSeats) {
    throw new GroupTransactionAbortError(
      `Total seats (${validated.totalSeats}) cannot be less than booked seats (${validated.bookedSeats}).`,
      "TOTAL_BELOW_BOOKED"
    )
  }

  const depCanonicalFlightKey =
    buildNormalizedCanonicalFlightKey({
      gatewayCode: gatewayCodeForKey,
      arrivalAirportCode: "JED",
      outboundDate: validated.departureDate,
      returnDate: validated.returnDate,
      airlineIataCode: parentAirlineIata,
      outboundFlightNumber: validated.outboundFlightNumber || null,
      returnFlightNumber: validated.returnFlightNumber || null,
      packageMode: packageModeForKey,
      stopsCount: depStopsCount,
      viaAirportCode: depViaAirportCode,
    }) || null

  const todayPktIso = getTodayPktIsoDate()
  const isExpired = validated.departureDate < todayPktIso
  const effectiveForceClosed = Boolean(options?.forceClosed) || isExpired
  const initialStatus = computeEffectiveBatchStatus(
    validated.status,
    validated.totalSeats,
    validated.bookedSeats,
    effectiveForceClosed
  )
  const initialClosedReason: "manual_admin" | "expired" | null =
    initialStatus === "closed"
      ? isExpired
        ? "expired"
        : "manual_admin"
      : null

  const [inserted] = await tx
    .insert(schema.groupDepartures)
    .values({
      packageId: validated.packageId,
      batchCode: validated.batchCode,
      departureCityId: validated.departureCityId,
      arrivalAirportCode: "JED",
      canonicalFlightKey: depCanonicalFlightKey,
      departureDate: validated.departureDate,
      returnDate: validated.returnDate,
      totalSeats: validated.totalSeats,
      bookedSeats: validated.bookedSeats,
      status: initialStatus,
      closedReason: initialClosedReason,
      quadPriceOverridePkr: validated.quadPriceOverridePkr ?? null,
      triplePriceOverridePkr: validated.triplePriceOverridePkr ?? null,
      doublePriceOverridePkr: validated.doublePriceOverridePkr ?? null,
      sharingPriceOverridePkr: validated.sharingPriceOverridePkr ?? null,
      quintPriceOverridePkr: validated.quintPriceOverridePkr ?? null,
      outboundFlightNumber: validated.outboundFlightNumber || null,
      returnFlightNumber: validated.returnFlightNumber || null,
      flightScheduleSummary: validated.flightScheduleSummary || null,
      routingNote: validated.routingNote || null,
      baggageAllowance: validated.baggageAllowance || null,
      outboundBaggageKg: depOutboundBaggageKg,
      isDirect: depIsDirect,
      stopsCount: depStopsCount,
      viaAirportCode: depViaAirportCode,
      seatsPlus: depSeatsPlus,
    })
    .returning()

  if (!options?.skipAuditLog) {
    await recordAuditLog(
      {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "group_departure.create",
        entityType: "group_departure",
        entityId: inserted.id,
        after: {
          batchCode: validated.batchCode,
          totalSeats: validated.totalSeats,
          bookedSeats: validated.bookedSeats,
          status: initialStatus,
        },
      },
      tx
    )
  }

  await bumpInventoryRevisionTx(tx)

  return inserted
}

export async function upsertGroupPackage(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = studioAlignedGroupPackageSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message || "Invalid group package data.",
    }
  }

  const flagsCheck = extractPackageFlagsFromRaw(rawInput)
  if (!flagsCheck.success) {
    return {
      success: false as const,
      error: flagsCheck.error || "Invalid group package flags.",
    }
  }

  const validated = parsed.data

  try {
    const txResult = await withTransaction((tx) =>
      upsertGroupPackageInTx(tx, session, { ...validated, ...flagsCheck.flags })
    )
    revalidateGroupInventoryPaths({
      extraPathsOrSlugs: [txResult.previousSlug, txResult.packageRow.slug],
      packagesMutated: true,
    })
    return {
      success: true as const,
      id: txResult.packageRow.id,
      data: redactGroupPackageForRole(txResult.packageRow, session.user.role),
    }
  } catch (err: unknown) {
    if (err instanceof GroupTransactionAbortError) {
      return {
        success: false as const,
        error: err.message,
      }
    }
    if (isUniqueConstraintError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_SLUG" as const,
        error: `A group package with slug "${validated.slug}" already exists.`,
      }
    }
    return {
      success: false as const,
      error:
        err instanceof Error ? err.message : "Failed to save group package.",
    }
  }
}

export async function upsertGroupPackageWithBatches(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed =
    studioAlignedUpsertGroupPackageWithBatchesSchema.safeParse(rawInput)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        firstIssue?.message || "Invalid group package or departure batch data.",
    }
  }

  const rawPackage =
    rawInput && typeof rawInput === "object" && "package" in rawInput
      ? (rawInput as { package?: unknown }).package
      : undefined
  const flagsCheck = extractPackageFlagsFromRaw(rawPackage)
  if (!flagsCheck.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: flagsCheck.error || "Invalid group package curation flags.",
    }
  }

  const validated = parsed.data
  const seenBatchCodes = new Set<string>()
  for (const batch of validated.batches) {
    const normalizedCode = batch.batchCode.trim().toUpperCase()
    if (seenBatchCodes.has(normalizedCode)) {
      return {
        success: false as const,
        code: "DUPLICATE_BATCH_CODE" as const,
        error: `Duplicate batch code "${batch.batchCode}" in submission.`,
      }
    }
    seenBatchCodes.add(normalizedCode)
  }

  try {
    const txResult = await withTransaction(async (tx) => {
      const { previousSlug, packageRow } = await upsertGroupPackageInTx(
        tx,
        session,
        { ...validated.package, ...flagsCheck.flags },
        { skipAuditLog: true }
      )

      const savedBatches: Array<typeof schema.groupDepartures.$inferSelect> = []
      for (const batch of validated.batches) {
        const savedBatch = await upsertGroupDepartureInTx(
          tx,
          session,
          {
            ...batch,
            packageId: packageRow.id,
          },
          {
            forceClosed: !validated.package.isActive,
            restrictToPackageId: packageRow.id,
            skipAuditLog: true,
          }
        )
        savedBatches.push(savedBatch)
      }

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_package.upsert_with_batches",
          entityType: "group_package",
          entityId: packageRow.id,
          after: {
            slug: packageRow.slug,
            isActive: packageRow.isActive,
            batchCount: savedBatches.length,
            batchCodes: savedBatches.map((b) => b.batchCode),
          },
        },
        tx
      )

      return { previousSlug, packageRow, savedBatches }
    })

    revalidateGroupInventoryPaths({
      extraPathsOrSlugs: [txResult.previousSlug, txResult.packageRow.slug],
      packagesMutated: true,
    })

    return {
      success: true as const,
      id: txResult.packageRow.id,
      slug: txResult.packageRow.slug,
      batchCount: txResult.savedBatches.length,
      data: redactGroupPackageForRole(txResult.packageRow, session.user.role),
      batches: txResult.savedBatches,
    }
  } catch (err: unknown) {
    if (err instanceof GroupTransactionAbortError) {
      return {
        success: false as const,
        ...(err.code ? { code: err.code } : {}),
        error: err.message,
      }
    }
    if (isUniqueConstraintError(err)) {
      const pgConstraint = extractPgErrorConstraint(err)
      if (pgConstraint.includes("batch_code")) {
        return {
          success: false as const,
          code: "DUPLICATE_BATCH_CODE" as const,
          error:
            "A departure batch with one of the specified batch codes already exists.",
        }
      }
      return {
        success: false as const,
        code: "DUPLICATE_SLUG" as const,
        error: `A group package with slug "${validated.package.slug}" already exists.`,
      }
    }
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to save group package with departure batches.",
    }
  }
}

export async function toggleGroupPackageActive(id: string, isActive: boolean) {
  const session = await requireSuperAdmin()

  const idCheck = uuidIdSchema.safeParse(id)
  const activeCheck = z.boolean().safeParse(isActive)
  if (!idCheck.success || !activeCheck.success) {
    return {
      success: false as const,
      error: "Invalid package toggle request.",
    }
  }

  const now = new Date()
  const todayPktIso = getTodayPktIsoDate(now)
  let toggledSlug: string | null = null
  await withTransaction(async (tx) => {
    const [updated] = await tx
      .update(schema.groupPackages)
      .set({ isActive: activeCheck.data, updatedAt: now })
      .where(eq(schema.groupPackages.id, idCheck.data))
      .returning({ slug: schema.groupPackages.slug })
    toggledSlug = updated?.slug ?? null

    if (!activeCheck.data) {
      await tx
        .update(schema.groupDepartures)
        .set({ status: "closed", closedReason: "manual_admin", updatedAt: now })
        .where(
          sql`${schema.groupDepartures.packageId} = ${idCheck.data} AND ${schema.groupDepartures.status} IN ('open', 'filling_fast')`
        )
    } else {
      const childDeps = await tx
        .select({
          id: schema.groupDepartures.id,
          departureDate: schema.groupDepartures.departureDate,
          totalSeats: schema.groupDepartures.totalSeats,
          bookedSeats: schema.groupDepartures.bookedSeats,
          status: schema.groupDepartures.status,
          closedReason: schema.groupDepartures.closedReason,
        })
        .from(schema.groupDepartures)
        .where(eq(schema.groupDepartures.packageId, idCheck.data))

      for (const dep of childDeps) {
        if (dep.departureDate < todayPktIso) {
          if (dep.status !== "sold_out") {
            await tx
              .update(schema.groupDepartures)
              .set({ status: "closed", closedReason: "expired", updatedAt: now })
              .where(eq(schema.groupDepartures.id, dep.id))
          }
          continue
        }

        if (dep.closedReason === "vendor_missing") {
          continue
        }

        if (dep.status === "closed" || dep.closedReason === "manual_admin") {
          const reopenedStatus = computeInventorySeatStatus({
            totalSeats: dep.totalSeats,
            bookedSeats: dep.bookedSeats,
          })
          await tx
            .update(schema.groupDepartures)
            .set({
              status: reopenedStatus,
              closedReason: null,
              updatedAt: now,
            })
            .where(eq(schema.groupDepartures.id, dep.id))
        }
      }
    }

    await tx
      .update(schema.vendorSyncItems)
      .set({
        status: activeCheck.data ? "published" : "dismissed",
        updatedAt: now,
      })
      .where(eq(schema.vendorSyncItems.publishedPackageId, idCheck.data))

    await recordAuditLog(
      {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "group_package.toggle_active",
        entityType: "group_package",
        entityId: idCheck.data,
        after: { isActive: activeCheck.data },
      },
      tx
    )

    await bumpInventoryRevisionTx(tx)
  })

  revalidateGroupInventoryPaths({
    extraPathsOrSlugs: toggledSlug ? [toggledSlug] : undefined,
    packagesMutated: true,
  })
  return { success: true as const }
}

export async function deleteGroupPackage(id: string) {
  const session = await requireSuperAdmin()

  const idCheck = uuidIdSchema.safeParse(id)
  if (!idCheck.success) {
    return {
      success: false as const,
      softDeleted: false as const,
      error: "Invalid group package ID.",
    }
  }

  const [existingPkg] = await db
    .select({ slug: schema.groupPackages.slug })
    .from(schema.groupPackages)
    .where(eq(schema.groupPackages.id, idCheck.data))
    .limit(1)
  const targetSlug = existingPkg?.slug ?? null
  const now = new Date()

  try {
    await withTransaction(async (tx) => {
      await tx
        .update(schema.vendorSyncItems)
        .set({ status: "dismissed", updatedAt: now })
        .where(eq(schema.vendorSyncItems.publishedPackageId, idCheck.data))

      await tx
        .delete(schema.groupPackages)
        .where(eq(schema.groupPackages.id, idCheck.data))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_package.delete",
          entityType: "group_package",
          entityId: idCheck.data,
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)
    })

    revalidateGroupInventoryPaths({
      extraPathsOrSlugs: targetSlug ? [targetSlug] : undefined,
      packagesMutated: true,
    })
    return {
      success: true as const,
      softDeleted: false as const,
      mode: "deleted" as const,
    }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await withTransaction(async (tx) => {
        await tx
          .update(schema.groupPackages)
          .set({ isActive: false, updatedAt: now })
          .where(eq(schema.groupPackages.id, idCheck.data))

        await tx
          .update(schema.groupDepartures)
          .set({
            status: "closed",
            closedReason: "manual_admin",
            updatedAt: now,
          })
          .where(
            sql`${schema.groupDepartures.packageId} = ${idCheck.data} AND ${schema.groupDepartures.status} IN ('open', 'filling_fast')`
          )

        await tx
          .update(schema.vendorSyncItems)
          .set({ status: "dismissed", updatedAt: now })
          .where(eq(schema.vendorSyncItems.publishedPackageId, idCheck.data))

        await recordAuditLog(
          {
            actorId: session.user.id,
            actorRole: session.user.role,
            action: "group_package.soft_deactivate",
            entityType: "group_package",
            entityId: idCheck.data,
            after: { isActive: false, childDeparturesClosed: true },
          },
          tx
        )

        await bumpInventoryRevisionTx(tx)
      })

      revalidateGroupInventoryPaths({
        extraPathsOrSlugs: targetSlug ? [targetSlug] : undefined,
        packagesMutated: true,
      })
      const msg =
        "This group package is referenced by existing applications or departure batches and cannot be permanently deleted. It has been deactivated and open departures closed instead."
      return {
        success: false as const,
        softDeleted: true as const,
        mode: "deactivated" as const,
        message: msg,
        error: msg,
      }
    }

    return {
      success: false as const,
      softDeleted: false as const,
      error: "Failed to delete group package.",
    }
  }
}

// ==========================================
// 2. GROUP DEPARTURE BATCHES CRUD & CLONING
// ==========================================

const KNOWN_GATEWAY_AIRPORT_RE =
  /(^|[-_])(LHE|KHI|ISB|PEW|MUX|SKT|LYP|UET)(?=$|[-_])/i

function shiftIsoCalendarDate(isoDate: string, offsetDays: number): string {
  if (offsetDays === 0) return isoDate
  const [yearStr, monthStr, dayStr] = isoDate.split("-")
  const year = Number.parseInt(yearStr ?? "0", 10)
  const month = Number.parseInt(monthStr ?? "0", 10)
  const day = Number.parseInt(dayStr ?? "0", 10)
  const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays))
  const ny = String(shifted.getUTCFullYear()).padStart(4, "0")
  const nm = String(shifted.getUTCMonth() + 1).padStart(2, "0")
  const nd = String(shifted.getUTCDate()).padStart(2, "0")
  return `${ny}-${nm}-${nd}`
}

function adaptRoutingAirportCode(
  rawText: string | null,
  sourceAirportCode: string,
  targetAirportCode: string
): string | null {
  if (!rawText) return null
  const src = sourceAirportCode.trim().toUpperCase()
  const dst = targetAirportCode.trim().toUpperCase()
  if (!src || !dst || src === dst) return rawText
  return rawText.replace(new RegExp(`\\b${src}\\b`, "g"), dst)
}

function buildCollisionSafeClonedBatchCode(
  sourceBatchCode: string,
  sourceAirportCode: string,
  targetAirportCode: string,
  usedBatchCodesUpper: Set<string>
): string {
  const cleanSource = sourceBatchCode.trim()
  const srcAirport = sourceAirportCode.trim().toUpperCase()
  const dstAirport = targetAirportCode.trim().toUpperCase()

  let candidateBase = cleanSource
  const sourceAirportTokenRe = srcAirport
    ? new RegExp(`(^|[-_])${srcAirport}(?=$|[-_])`, "i")
    : null

  if (sourceAirportTokenRe && sourceAirportTokenRe.test(cleanSource)) {
    candidateBase = cleanSource.replace(sourceAirportTokenRe, `$1${dstAirport}`)
  } else if (KNOWN_GATEWAY_AIRPORT_RE.test(cleanSource)) {
    candidateBase = cleanSource.replace(
      KNOWN_GATEWAY_AIRPORT_RE,
      `$1${dstAirport}`
    )
  } else {
    const maxPrefixLen = Math.max(1, 32 - dstAirport.length - 1)
    candidateBase = `${cleanSource.slice(0, maxPrefixLen)}-${dstAirport}`
  }

  candidateBase = candidateBase.slice(0, 32)
  if (!usedBatchCodesUpper.has(candidateBase.toUpperCase())) {
    usedBatchCodesUpper.add(candidateBase.toUpperCase())
    return candidateBase
  }

  const hasTargetAirportToken = new RegExp(
    `(^|[-_])${dstAirport}(?=$|[-_])`,
    "i"
  ).test(candidateBase)

  for (let seq = 2; seq <= 25; seq += 1) {
    const suffix = hasTargetAirportToken
      ? `-${String(seq).padStart(2, "0")}`
      : `-${dstAirport}-${String(seq).padStart(2, "0")}`
    const maxLen = Math.max(1, 32 - suffix.length)
    const candidate = `${candidateBase.slice(0, maxLen)}${suffix}`
    if (!usedBatchCodesUpper.has(candidate.toUpperCase())) {
      usedBatchCodesUpper.add(candidate.toUpperCase())
      return candidate
    }
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const shortHex = crypto.randomBytes(2).toString("hex").toUpperCase()
    const suffix = hasTargetAirportToken
      ? `-${shortHex}`
      : `-${dstAirport}-${shortHex}`
    const maxLen = Math.max(1, 32 - suffix.length)
    const candidate = `${candidateBase.slice(0, maxLen)}${suffix}`
    if (!usedBatchCodesUpper.has(candidate.toUpperCase())) {
      usedBatchCodesUpper.add(candidate.toUpperCase())
      return candidate
    }
  }

  throw new GroupTransactionAbortError(
    `Could not generate a unique batch code for gateway ${dstAirport}.`,
    "DUPLICATE_BATCH_CODE"
  )
}

export async function upsertGroupDeparture(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = studioAlignedGroupDepartureSchema.safeParse(rawInput)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    const issuePath = String(firstIssue?.path?.[0] ?? "")
    return {
      success: false as const,
      code:
        issuePath === "bookedSeats"
          ? ("TOTAL_BELOW_BOOKED" as const)
          : issuePath === "returnDate"
            ? ("INVALID_DATE_ORDER" as const)
            : ("VALIDATION_ERROR" as const),
      error: firstIssue?.message || "Invalid group departure data.",
    }
  }

  const validated = parsed.data

  if (validated.returnDate < validated.departureDate) {
    return {
      success: false as const,
      code: "INVALID_DATE_ORDER" as const,
      error: "Return date cannot be earlier than departure date.",
    }
  }

  try {
    const savedDep = await withTransaction((tx) =>
      upsertGroupDepartureInTx(tx, session, validated)
    )
    revalidateGroupInventoryPaths({ packagesMutated: true })
    return { success: true as const, id: savedDep.id, data: savedDep }
  } catch (err: unknown) {
    if (err instanceof GroupTransactionAbortError) {
      return {
        success: false as const,
        code: (err.code ?? "VALIDATION_ERROR") as
          | "TOTAL_BELOW_BOOKED"
          | "INVALID_DATE_ORDER"
          | "NOT_FOUND"
          | "VALIDATION_ERROR",
        error: err.message,
      }
    }
    if (isUniqueConstraintError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_BATCH_CODE" as const,
        error: `A departure batch with code "${validated.batchCode}" already exists.`,
      }
    }
    return {
      success: false as const,
      error:
        err instanceof Error ? err.message : "Failed to save group departure.",
    }
  }
}

export async function cloneGroupDepartureBatch(rawInput: unknown) {
  const session = await requireSuperAdmin()

  const parsed = cloneGroupDepartureBatchSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: parsed.error.issues[0]?.message || "Invalid clone batch request.",
    }
  }

  const validated = parsed.data
  const uniqueTargetCityIds = Array.from(new Set(validated.targetCityIds))

  try {
    const txRes = await withTransaction(async (tx) => {
      const [sourceRow] = await tx
        .select({
          dep: schema.groupDepartures,
          pkgSlug: schema.groupPackages.slug,
          pkgIsActive: schema.groupPackages.isActive,
          pkgMode: schema.groupPackages.packageMode,
          pkgAirlineId: schema.groupPackages.airlineId,
          sourceAirportCode: schema.departureCities.airportCode,
        })
        .from(schema.groupDepartures)
        .innerJoin(
          schema.groupPackages,
          eq(schema.groupDepartures.packageId, schema.groupPackages.id)
        )
        .innerJoin(
          schema.departureCities,
          eq(schema.groupDepartures.departureCityId, schema.departureCities.id)
        )
        .where(eq(schema.groupDepartures.id, validated.sourceBatchId))
        .limit(1)

      if (!sourceRow) {
        throw new GroupTransactionAbortError(
          "Source departure batch not found.",
          "NOT_FOUND"
        )
      }

      let sourceAirlineIata: string | null = null
      if (sourceRow.pkgAirlineId) {
        const [alRow] = await tx
          .select({ iataCode: schema.airlines.iataCode })
          .from(schema.airlines)
          .where(eq(schema.airlines.id, sourceRow.pkgAirlineId))
          .limit(1)
        sourceAirlineIata = alRow?.iataCode ?? null
      }

      const cityRows = await tx
        .select()
        .from(schema.departureCities)
        .where(inArray(schema.departureCities.id, uniqueTargetCityIds))

      const cityById = new Map(cityRows.map((c) => [c.id, c]))
      for (const targetCityId of uniqueTargetCityIds) {
        if (!cityById.has(targetCityId)) {
          throw new GroupTransactionAbortError(
            "One or more target departure cities were not found.",
            "NOT_FOUND"
          )
        }
      }

      const existingBatchRows = await tx
        .select({ batchCode: schema.groupDepartures.batchCode })
        .from(schema.groupDepartures)
      const usedBatchCodesUpper = new Set(
        existingBatchRows.map((row) => row.batchCode.trim().toUpperCase())
      )

      const clonedDepartureDate = shiftIsoCalendarDate(
        sourceRow.dep.departureDate,
        validated.departureDateOffsetDays
      )
      const clonedReturnDate = shiftIsoCalendarDate(
        sourceRow.dep.returnDate,
        validated.departureDateOffsetDays
      )

      const todayPktIso = getTodayPktIsoDate()
      const isParentInactive = !sourceRow.pkgIsActive
      const isPastDepartureDate = clonedDepartureDate < todayPktIso
      const clonedStatus = computeInventorySeatStatus({
        totalSeats: sourceRow.dep.totalSeats,
        bookedSeats: 0,
        forceClosed: isParentInactive || isPastDepartureDate,
      })
      const clonedClosedReason: "manual_admin" | "expired" | null =
        clonedStatus === "closed"
          ? isParentInactive
            ? "manual_admin"
            : isPastDepartureDate
              ? "expired"
              : "manual_admin"
          : null

      const clonedBatches: Array<typeof schema.groupDepartures.$inferSelect> =
        []

      for (const targetCityId of uniqueTargetCityIds) {
        const targetCity = cityById.get(targetCityId)!
        const batchCode = buildCollisionSafeClonedBatchCode(
          sourceRow.dep.batchCode,
          sourceRow.sourceAirportCode,
          targetCity.airportCode,
          usedBatchCodesUpper
        )

        const clonedCanonicalKey =
          buildNormalizedCanonicalFlightKey({
            gatewayCode: targetCity.airportCode,
            arrivalAirportCode: sourceRow.dep.arrivalAirportCode || "JED",
            outboundDate: clonedDepartureDate,
            returnDate: clonedReturnDate,
            airlineIataCode: sourceAirlineIata,
            outboundFlightNumber: sourceRow.dep.outboundFlightNumber,
            returnFlightNumber: sourceRow.dep.returnFlightNumber,
            packageMode: sourceRow.pkgMode,
            stopsCount: sourceRow.dep.stopsCount,
            viaAirportCode: sourceRow.dep.viaAirportCode,
          }) || null

        const [inserted] = await tx
          .insert(schema.groupDepartures)
          .values({
            packageId: sourceRow.dep.packageId,
            batchCode,
            departureCityId: targetCity.id,
            arrivalAirportCode: sourceRow.dep.arrivalAirportCode,
            canonicalFlightKey: clonedCanonicalKey,
            departureDate: clonedDepartureDate,
            returnDate: clonedReturnDate,
            totalSeats: sourceRow.dep.totalSeats,
            bookedSeats: 0,
            status: clonedStatus,
            closedReason: clonedClosedReason,
            quadPriceOverridePkr: sourceRow.dep.quadPriceOverridePkr,
            triplePriceOverridePkr: sourceRow.dep.triplePriceOverridePkr,
            doublePriceOverridePkr: sourceRow.dep.doublePriceOverridePkr,
            sharingPriceOverridePkr: sourceRow.dep.sharingPriceOverridePkr,
            quintPriceOverridePkr: sourceRow.dep.quintPriceOverridePkr,
            outboundFlightNumber: sourceRow.dep.outboundFlightNumber,
            outboundTime: sourceRow.dep.outboundTime,
            outboundArrivalTime: sourceRow.dep.outboundArrivalTime,
            outboundArrivesNextDay: sourceRow.dep.outboundArrivesNextDay,
            returnFlightNumber: sourceRow.dep.returnFlightNumber,
            returnTime: sourceRow.dep.returnTime,
            returnArrivalTime: sourceRow.dep.returnArrivalTime,
            returnArrivesNextDay: sourceRow.dep.returnArrivesNextDay,
            flightScheduleSummary: adaptRoutingAirportCode(
              sourceRow.dep.flightScheduleSummary,
              sourceRow.sourceAirportCode,
              targetCity.airportCode
            ),
            routingNote: adaptRoutingAirportCode(
              sourceRow.dep.routingNote,
              sourceRow.sourceAirportCode,
              targetCity.airportCode
            ),
            baggageAllowance: sourceRow.dep.baggageAllowance,
            outboundBaggageKg: sourceRow.dep.outboundBaggageKg,
            returnBaggageKg: sourceRow.dep.returnBaggageKg,
            isDirect: sourceRow.dep.isDirect,
            stopsCount: sourceRow.dep.stopsCount,
            viaAirportCode: sourceRow.dep.viaAirportCode,
            segmentsJson: sourceRow.dep.segmentsJson,
            seatsPlus: sourceRow.dep.seatsPlus,
          })
          .returning()

        clonedBatches.push(inserted)
      }

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_departure.clone",
          entityType: "group_departure",
          entityId: sourceRow.dep.id,
          after: {
            sourceBatchCode: sourceRow.dep.batchCode,
            departureDateOffsetDays: validated.departureDateOffsetDays,
            clonedBatchIds: clonedBatches.map((b) => b.id),
            clonedBatchCodes: clonedBatches.map((b) => b.batchCode),
          },
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)

      return { pkgSlug: sourceRow.pkgSlug, clonedBatches }
    })

    revalidateGroupInventoryPaths({
      extraPathsOrSlugs: [txRes.pkgSlug],
      packagesMutated: true,
    })

    return {
      success: true as const,
      clonedBatches: txRes.clonedBatches,
    }
  } catch (err: unknown) {
    if (err instanceof GroupTransactionAbortError) {
      return {
        success: false as const,
        ...(err.code ? { code: err.code } : {}),
        error: err.message,
      }
    }
    if (isUniqueConstraintError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_BATCH_CODE" as const,
        error:
          "Generated batch code conflicted with an existing departure batch.",
      }
    }
    return {
      success: false as const,
      error:
        err instanceof Error ? err.message : "Failed to clone departure batch.",
    }
  }
}

export async function deleteGroupDeparture(id: string) {
  const session = await requireSuperAdmin()

  const idCheck = uuidIdSchema.safeParse(id)
  if (!idCheck.success) {
    return {
      success: false as const,
      softDeleted: false as const,
      error: "Invalid departure batch ID.",
    }
  }

  try {
    await withTransaction(async (tx) => {
      await tx
        .delete(schema.groupDepartures)
        .where(eq(schema.groupDepartures.id, idCheck.data))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_departure.delete",
          entityType: "group_departure",
          entityId: idCheck.data,
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)
    })

    revalidateGroupInventoryPaths({ packagesMutated: true })
    return {
      success: true as const,
      softDeleted: false as const,
      mode: "deleted" as const,
    }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await withTransaction(async (tx) => {
        await tx
          .update(schema.groupDepartures)
          .set({
            status: "closed",
            closedReason: "manual_admin",
            updatedAt: new Date(),
          })
          .where(eq(schema.groupDepartures.id, idCheck.data))

        await recordAuditLog(
          {
            actorId: session.user.id,
            actorRole: session.user.role,
            action: "group_departure.soft_close",
            entityType: "group_departure",
            entityId: idCheck.data,
            after: { status: "closed" },
          },
          tx
        )

        await bumpInventoryRevisionTx(tx)
      })

      revalidateGroupInventoryPaths({ packagesMutated: true })
      const msg =
        "This departure batch is referenced by existing pilgrim applications and cannot be deleted. It has been closed instead."
      return {
        success: false as const,
        softDeleted: true as const,
        mode: "closed" as const,
        message: msg,
        error: msg,
      }
    }

    return {
      success: false as const,
      softDeleted: false as const,
      error: "Failed to delete departure batch.",
    }
  }
}

// ==========================================
// 3. STANDALONE GROUP TICKETS CRUD (`Spec 0032`)
// ==========================================

function buildGroupTicketSlug(validated: GroupTicketInput): string {
  const raw =
    validated.slug ||
    `${validated.originCode}-${validated.destinationCode}-${validated.ticketCode}`
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return (cleaned || `ticket-${Date.now()}`).slice(0, 140)
}

export async function upsertGroupTicket(rawInput: unknown) {
  const session = await requireSuperAdmin()
  const isSuperAdmin = session.user.role === "super_admin"

  const parsed = studioAlignedGroupTicketSchema.safeParse(rawInput)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error: firstIssue?.message || "Invalid group ticket data.",
    }
  }

  const ticketFlagsParsed = studioTicketFlagsSchema.safeParse(
    rawInput && typeof rawInput === "object" ? rawInput : {}
  )
  if (!ticketFlagsParsed.success) {
    return {
      success: false as const,
      code: "VALIDATION_ERROR" as const,
      error:
        ticketFlagsParsed.error.issues[0]?.message ||
        "Invalid group ticket markup flags.",
    }
  }

  const resetToSupplierMarkup = Boolean(
    ticketFlagsParsed.data.resetToSupplierMarkup
  )
  const validated = parsed.data
  const hasExplicitCustomMarkup =
    validated.markupMode !== null &&
    validated.markupMode !== undefined &&
    validated.markupValue !== null &&
    validated.markupValue !== undefined
  const resolvedSlug = buildGroupTicketSlug(validated)
  const todayPktIso = getTodayPktIsoDate()
  const isExpired = validated.outboundDate < todayPktIso

  try {
    const saved = await withTransaction(async (tx) => {
      let ticketAirlineIata: string | null = null
      if (validated.airlineId) {
        const [alRow] = await tx
          .select({ iataCode: schema.airlines.iataCode })
          .from(schema.airlines)
          .where(eq(schema.airlines.id, validated.airlineId))
          .limit(1)
        ticketAirlineIata = alRow?.iataCode ?? null
      }
      const resolvedTicketAirline = resolveCleanAirlineIdentity(
        ticketAirlineIata,
        validated.airlineNameSnapshot,
        validated.outboundFlightNumber
      )
      const tktStopsCount = normalizeStopsCount(
        validated.stopsCount,
        validated.isDirect
      )
      const tktViaAirportCode = normalizeViaAirportCode(
        validated.viaAirportCode,
        tktStopsCount
      )
      const tktIsDirect =
        validated.isDirect !== undefined
          ? validated.isDirect && tktStopsCount === 0
          : tktStopsCount === 0
      const tktOutboundBaggageKg = parseBaggageWeightKg(
        null,
        validated.baggageAllowance
      )

      if (validated.id) {
        const lockRes = await tx.execute(
          sql`SELECT id, booked_seats, supplier_id, adult_price_pkr, child_price_pkr, infant_price_pkr, markup_mode, markup_value, has_custom_markup, lock_retail_prices, allows_children, allows_infants, is_direct, stops_count, via_airport_code, seats_plus FROM group_tickets WHERE id = ${validated.id} FOR UPDATE`
        )
        const lockedRow = (
          lockRes as unknown as {
            rows?: Array<{
              id: string
              booked_seats: number
              supplier_id?: string | null
              adult_price_pkr?: number
              child_price_pkr?: number
              infant_price_pkr?: number
              markup_mode?: "fixed_pkr" | "percent" | null
              markup_value?: number | null
              has_custom_markup?: boolean
              lock_retail_prices?: boolean
              allows_children?: boolean
              allows_infants?: boolean
              is_direct?: boolean
              stops_count?: number
              via_airport_code?: string | null
              seats_plus?: boolean
            }>
          }
        ).rows?.[0]

        if (!lockedRow) {
          throw new GroupTransactionAbortError(
            "Group ticket not found.",
            "NOT_FOUND"
          )
        }

        const liveBooked = lockedRow.booked_seats
        if (validated.totalSeats < liveBooked) {
          throw new GroupTransactionAbortError(
            `Cannot reduce total seats (${validated.totalSeats}) below already booked seats (${liveBooked}).`,
            "TOTAL_BELOW_BOOKED"
          )
        }

        const effectiveSupplierId =
          isSuperAdmin && validated.supplierId !== undefined
            ? validated.supplierId || null
            : (lockedRow.supplier_id ?? null)

        let linkedSupplier:
          | {
              ticketMarkupMode: "fixed_pkr" | "percent"
              ticketMarkupValue: number
            }
          | undefined
        if (isSuperAdmin && effectiveSupplierId) {
          const [supRow] = await tx
            .select({
              ticketMarkupMode: schema.suppliers.ticketMarkupMode,
              ticketMarkupValue: schema.suppliers.ticketMarkupValue,
            })
            .from(schema.suppliers)
            .where(eq(schema.suppliers.id, effectiveSupplierId))
            .limit(1)
          linkedSupplier = supRow
        }

        const retailPriceChanged =
          (lockedRow.adult_price_pkr !== undefined &&
            validated.adultPricePkr !== lockedRow.adult_price_pkr) ||
          (lockedRow.child_price_pkr !== undefined &&
            validated.childPricePkr !== lockedRow.child_price_pkr) ||
          (lockedRow.infant_price_pkr !== undefined &&
            validated.infantPricePkr !== lockedRow.infant_price_pkr)

        const effectiveMarkupMode =
          validated.markupMode !== undefined
            ? validated.markupMode
            : (lockedRow.markup_mode ?? null)
        const effectiveMarkupValue =
          validated.markupValue !== undefined
            ? validated.markupValue
            : (lockedRow.markup_value ?? null)
        const markupDiffersFromSupplier = linkedSupplier
          ? (effectiveMarkupMode !== null &&
              effectiveMarkupMode !== undefined &&
              effectiveMarkupMode !== linkedSupplier.ticketMarkupMode) ||
            (effectiveMarkupValue !== null &&
              effectiveMarkupValue !== undefined &&
              effectiveMarkupValue !== linkedSupplier.ticketMarkupValue)
          : hasExplicitCustomMarkup

        const nextHasCustomMarkup = resetToSupplierMarkup
          ? false
          : linkedSupplier
            ? retailPriceChanged || markupDiffersFromSupplier
              ? true
              : Boolean(lockedRow.has_custom_markup)
            : hasExplicitCustomMarkup
              ? true
              : Boolean(lockedRow.has_custom_markup)

        const markupChanged =
          (validated.markupMode !== undefined &&
            validated.markupMode !== (lockedRow.markup_mode ?? null)) ||
          (validated.markupValue !== undefined &&
            validated.markupValue !== (lockedRow.markup_value ?? null))

        const nextLockRetailPrices = resetToSupplierMarkup
          ? false
          : retailPriceChanged
            ? true
            : isSuperAdmin && markupChanged && hasExplicitCustomMarkup
              ? false
              : Boolean(lockedRow.lock_retail_prices)

        const effectiveStatus = computeEffectiveBatchStatus(
          validated.status,
          validated.totalSeats,
          liveBooked,
          !validated.isActive || isExpired
        )
        const effectiveClosedReason: "manual_admin" | "expired" | null =
          effectiveStatus === "closed"
            ? !validated.isActive
              ? "manual_admin"
              : isExpired
                ? "expired"
                : "manual_admin"
            : null

        const effTktStopsCount =
          validated.stopsCount !== undefined || validated.isDirect !== undefined
            ? tktStopsCount
            : (lockedRow.stops_count ?? 0)
        const effTktViaAirportCode =
          validated.viaAirportCode !== undefined
            ? normalizeViaAirportCode(
                validated.viaAirportCode,
                effTktStopsCount
              )
            : effTktStopsCount > 0
              ? (lockedRow.via_airport_code ?? null)
              : null
        const effTktIsDirect =
          validated.isDirect !== undefined || validated.stopsCount !== undefined
            ? tktIsDirect
            : (lockedRow.is_direct ?? effTktStopsCount === 0)
        const effTktSeatsPlus =
          validated.seatsPlus !== undefined
            ? validated.seatsPlus
            : (lockedRow.seats_plus ?? false)
        const effAllowsChildren =
          validated.allowsChildren !== undefined
            ? validated.allowsChildren
            : (lockedRow.allows_children ?? true)
        const effAllowsInfants =
          validated.allowsInfants !== undefined
            ? validated.allowsInfants
            : (lockedRow.allows_infants ?? true)
        const tktCanonicalKey =
          buildCanonicalTicketFlightKey({
            originCode: validated.originCode,
            destinationCode: validated.destinationCode,
            outboundDate: validated.outboundDate,
            returnDate: validated.isRoundTrip
              ? validated.returnDate || null
              : null,
            isRoundTrip: validated.isRoundTrip,
            airlineIataCode: resolvedTicketAirline.iataCode,
            outboundFlightNumber: validated.outboundFlightNumber,
            returnFlightNumber: validated.isRoundTrip
              ? validated.returnFlightNumber || null
              : null,
            stopsCount: effTktStopsCount,
            viaAirportCode: effTktViaAirportCode,
          }) || null

        const [updated] = await tx
          .update(schema.groupTickets)
          .set({
            slug: resolvedSlug,
            ticketCode: validated.ticketCode,
            canonicalTicketKey: tktCanonicalKey,
            category: validated.category,
            isRoundTrip: validated.isRoundTrip,
            departureCityId: validated.departureCityId || null,
            originCode: validated.originCode,
            destinationCode: validated.destinationCode,
            sector: validated.sector,
            airlineId: validated.airlineId || null,
            airlineNameSnapshot: validated.airlineNameSnapshot,
            outboundFlightNumber: validated.outboundFlightNumber,
            outboundDate: validated.outboundDate,
            outboundTime: validated.outboundTime || null,
            returnFlightNumber: validated.isRoundTrip
              ? validated.returnFlightNumber || null
              : null,
            returnDate: validated.isRoundTrip
              ? validated.returnDate || null
              : null,
            returnTime: validated.isRoundTrip
              ? validated.returnTime || null
              : null,
            baggageAllowance: validated.baggageAllowance || null,
            ...(tktOutboundBaggageKg !== null
              ? { outboundBaggageKg: tktOutboundBaggageKg }
              : {}),
            mealIncluded: validated.mealIncluded ?? null,
            allowsChildren: effAllowsChildren,
            allowsInfants: effAllowsInfants,
            isDirect: effTktIsDirect,
            stopsCount: effTktStopsCount,
            viaAirportCode: effTktViaAirportCode,
            seatsPlus: effTktSeatsPlus,
            totalSeats: validated.totalSeats,
            bookedSeats: liveBooked,
            status: effectiveStatus,
            closedReason: effectiveClosedReason,
            adultPricePkr: validated.adultPricePkr,
            childPricePkr: validated.childPricePkr,
            infantPricePkr: validated.infantPricePkr,
            ...(isSuperAdmin
              ? {
                  ...(validated.supplierId !== undefined
                    ? { supplierId: validated.supplierId || null }
                    : {}),
                  ...(validated.netAdultPkr !== undefined
                    ? { netAdultPkr: validated.netAdultPkr }
                    : {}),
                  ...(validated.netChildPkr !== undefined
                    ? { netChildPkr: validated.netChildPkr }
                    : {}),
                  ...(validated.netInfantPkr !== undefined
                    ? { netInfantPkr: validated.netInfantPkr }
                    : {}),
                  ...(validated.markupMode !== undefined
                    ? { markupMode: validated.markupMode }
                    : {}),
                  ...(validated.markupValue !== undefined
                    ? { markupValue: validated.markupValue }
                    : {}),
                  hasCustomMarkup: nextHasCustomMarkup,
                }
              : {}),
            lockRetailPrices: nextLockRetailPrices,
            isFeatured: validated.isFeatured,
            isActive: validated.isActive,
            sortOrder: validated.sortOrder,
            updatedAt: new Date(),
          })
          .where(eq(schema.groupTickets.id, validated.id))
          .returning()

        await recordAuditLog(
          {
            actorId: session.user.id,
            actorRole: session.user.role,
            action: "group_ticket.update",
            entityType: "group_ticket",
            entityId: updated.id,
            after: {
              ticketCode: updated.ticketCode,
              sector: updated.sector,
              totalSeats: updated.totalSeats,
              bookedSeats: updated.bookedSeats,
              status: updated.status,
              isActive: updated.isActive,
            },
          },
          tx
        )

        await bumpInventoryRevisionTx(tx)

        return updated
      }

      if (validated.totalSeats < validated.bookedSeats) {
        throw new GroupTransactionAbortError(
          `Total seats (${validated.totalSeats}) cannot be less than booked seats (${validated.bookedSeats}).`,
          "TOTAL_BELOW_BOOKED"
        )
      }

      let insertHasCustomMarkup =
        !resetToSupplierMarkup && hasExplicitCustomMarkup
      if (isSuperAdmin && validated.supplierId && !resetToSupplierMarkup) {
        const [supRow] = await tx
          .select({
            ticketMarkupMode: schema.suppliers.ticketMarkupMode,
            ticketMarkupValue: schema.suppliers.ticketMarkupValue,
          })
          .from(schema.suppliers)
          .where(eq(schema.suppliers.id, validated.supplierId))
          .limit(1)
        if (supRow) {
          insertHasCustomMarkup =
            (validated.markupMode !== null &&
              validated.markupMode !== undefined &&
              validated.markupMode !== supRow.ticketMarkupMode) ||
            (validated.markupValue !== null &&
              validated.markupValue !== undefined &&
              validated.markupValue !== supRow.ticketMarkupValue)
        }
      }

      const initialStatus = computeEffectiveBatchStatus(
        validated.status,
        validated.totalSeats,
        validated.bookedSeats,
        !validated.isActive || isExpired
      )
      const initialClosedReason: "manual_admin" | "expired" | null =
        initialStatus === "closed"
          ? !validated.isActive
            ? "manual_admin"
            : isExpired
              ? "expired"
              : "manual_admin"
          : null

      const insertTktCanonicalKey =
        buildCanonicalTicketFlightKey({
          originCode: validated.originCode,
          destinationCode: validated.destinationCode,
          outboundDate: validated.outboundDate,
          returnDate: validated.isRoundTrip
            ? validated.returnDate || null
            : null,
          isRoundTrip: validated.isRoundTrip,
          airlineIataCode: resolvedTicketAirline.iataCode,
          outboundFlightNumber: validated.outboundFlightNumber,
          returnFlightNumber: validated.isRoundTrip
            ? validated.returnFlightNumber || null
            : null,
          stopsCount: tktStopsCount,
          viaAirportCode: tktViaAirportCode,
        }) || null

      const [inserted] = await tx
        .insert(schema.groupTickets)
        .values({
          slug: resolvedSlug,
          ticketCode: validated.ticketCode,
          canonicalTicketKey: insertTktCanonicalKey,
          category: validated.category,
          isRoundTrip: validated.isRoundTrip,
          departureCityId: validated.departureCityId || null,
          originCode: validated.originCode,
          destinationCode: validated.destinationCode,
          sector: validated.sector,
          airlineId: validated.airlineId || null,
          airlineNameSnapshot: validated.airlineNameSnapshot,
          outboundFlightNumber: validated.outboundFlightNumber,
          outboundDate: validated.outboundDate,
          outboundTime: validated.outboundTime || null,
          returnFlightNumber: validated.isRoundTrip
            ? validated.returnFlightNumber || null
            : null,
          returnDate: validated.isRoundTrip
            ? validated.returnDate || null
            : null,
          returnTime: validated.isRoundTrip
            ? validated.returnTime || null
            : null,
          baggageAllowance: validated.baggageAllowance || null,
          outboundBaggageKg: tktOutboundBaggageKg,
          mealIncluded: validated.mealIncluded ?? null,
          allowsChildren: validated.allowsChildren ?? true,
          allowsInfants: validated.allowsInfants ?? true,
          isDirect: tktIsDirect,
          stopsCount: tktStopsCount,
          viaAirportCode: tktViaAirportCode,
          seatsPlus: validated.seatsPlus ?? false,
          totalSeats: validated.totalSeats,
          bookedSeats: validated.bookedSeats,
          status: initialStatus,
          closedReason: initialClosedReason,
          adultPricePkr: validated.adultPricePkr,
          childPricePkr: validated.childPricePkr,
          infantPricePkr: validated.infantPricePkr,
          ...(isSuperAdmin
            ? {
                supplierId: validated.supplierId || null,
                netAdultPkr: validated.netAdultPkr ?? null,
                netChildPkr: validated.netChildPkr ?? null,
                netInfantPkr: validated.netInfantPkr ?? null,
                markupMode: validated.markupMode ?? null,
                markupValue: validated.markupValue ?? null,
                hasCustomMarkup: insertHasCustomMarkup,
              }
            : {}),
          lockRetailPrices: Boolean(
            isSuperAdmin &&
              validated.supplierId &&
              !resetToSupplierMarkup &&
              !hasExplicitCustomMarkup
          ),
          isFeatured: validated.isFeatured,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
        })
        .returning()

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_ticket.create",
          entityType: "group_ticket",
          entityId: inserted.id,
          after: {
            ticketCode: inserted.ticketCode,
            sector: inserted.sector,
            totalSeats: inserted.totalSeats,
            status: inserted.status,
          },
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)

      return inserted
    })

    const corridorSlug = buildCorridorRouteSlug(
      saved.originCode,
      saved.destinationCode
    )
    revalidateGroupInventoryPaths({
      extraPathsOrSlugs: corridorSlug
        ? [`/group-tickets/${corridorSlug}`]
        : undefined,
      ticketsMutated: true,
    })
    return {
      success: true as const,
      id: saved.id,
      data: redactGroupTicketForRole(saved, session.user.role),
    }
  } catch (err: unknown) {
    if (err instanceof GroupTransactionAbortError) {
      return {
        success: false as const,
        code: (err.code ?? "VALIDATION_ERROR") as string,
        error: err.message,
      }
    }
    if (isUniqueConstraintError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_TICKET" as const,
        error: `A group ticket with code "${validated.ticketCode}" or slug "${resolvedSlug}" already exists.`,
      }
    }
    if (isForeignKeyError(err)) {
      return {
        success: false as const,
        code: "INVALID_REFERENCE" as const,
        error: "Selected airline, gateway city, or supplier does not exist.",
      }
    }
    return {
      success: false as const,
      error:
        err instanceof Error ? err.message : "Failed to save group ticket.",
    }
  }
}

export async function toggleGroupTicketActive(id: string, isActive: boolean) {
  const session = await requireSuperAdmin()
  const idCheck = uuidIdSchema.safeParse(id)
  const activeCheck = z.boolean().safeParse(isActive)
  if (!idCheck.success || !activeCheck.success) {
    return {
      success: false as const,
      error: "Invalid group ticket toggle input.",
    }
  }

  const clientIp = await resolveClientIp()
  const now = new Date()
  const todayPktIso = getTodayPktIsoDate(now)

  const txResult = await withTransaction(async (tx) => {
    const [existingTicket] = await tx
      .select({
        id: schema.groupTickets.id,
        ticketCode: schema.groupTickets.ticketCode,
        outboundDate: schema.groupTickets.outboundDate,
        totalSeats: schema.groupTickets.totalSeats,
        bookedSeats: schema.groupTickets.bookedSeats,
        status: schema.groupTickets.status,
        isActive: schema.groupTickets.isActive,
      })
      .from(schema.groupTickets)
      .where(eq(schema.groupTickets.id, idCheck.data))
      .limit(1)

    if (!existingTicket) {
      return null
    }

    let nextStatus: "open" | "filling_fast" | "sold_out" | "closed"
    let nextClosedReason: "manual_admin" | "expired" | null

    if (!activeCheck.data) {
      nextStatus = existingTicket.bookedSeats > 0 ? "sold_out" : "closed"
      nextClosedReason =
        existingTicket.bookedSeats > 0 ? null : "manual_admin"
    } else if (existingTicket.outboundDate < todayPktIso) {
      nextStatus =
        existingTicket.bookedSeats > 0 &&
        existingTicket.bookedSeats >= existingTicket.totalSeats
          ? "sold_out"
          : "closed"
      nextClosedReason = nextStatus === "closed" ? "expired" : null
    } else {
      nextStatus = computeInventorySeatStatus({
        totalSeats: existingTicket.totalSeats,
        bookedSeats: existingTicket.bookedSeats,
      })
      nextClosedReason = null
    }

    const [updated] = await tx
      .update(schema.groupTickets)
      .set({
        isActive: activeCheck.data,
        status: nextStatus,
        closedReason: nextClosedReason,
        updatedAt: now,
      })
      .where(eq(schema.groupTickets.id, idCheck.data))
      .returning({
        id: schema.groupTickets.id,
        ticketCode: schema.groupTickets.ticketCode,
        status: schema.groupTickets.status,
      })

    if (!updated) {
      return null
    }

    await tx
      .update(schema.vendorSyncItems)
      .set({
        status: activeCheck.data ? "published" : "dismissed",
        updatedAt: now,
      })
      .where(eq(schema.vendorSyncItems.publishedTicketId, idCheck.data))

    await recordAuditLog(
      {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "group_ticket.toggle_active",
        entityType: "group_ticket",
        entityId: updated.id,
        before: {
          isActive: existingTicket.isActive,
          status: existingTicket.status,
        },
        after: {
          isActive: activeCheck.data,
          status: updated.status,
          closedReason: nextClosedReason,
        },
        ipAddress: clientIp,
      },
      tx
    )

    await bumpInventoryRevisionTx(tx)

    return updated
  })

  if (!txResult) {
    return { success: false as const, error: "Group ticket not found." }
  }

  revalidateGroupInventoryPaths({ ticketsMutated: true })
  return { success: true as const }
}

export async function deleteGroupTicket(id: string) {
  const session = await requireSuperAdmin()
  const idCheck = uuidIdSchema.safeParse(id)
  if (!idCheck.success) {
    return {
      success: false as const,
      softDeleted: false as const,
      error: "Invalid group ticket ID.",
    }
  }

  const now = new Date()

  try {
    await withTransaction(async (tx) => {
      await tx
        .update(schema.vendorSyncItems)
        .set({ status: "dismissed", updatedAt: now })
        .where(eq(schema.vendorSyncItems.publishedTicketId, idCheck.data))

      await tx
        .delete(schema.groupTickets)
        .where(eq(schema.groupTickets.id, idCheck.data))

      await recordAuditLog(
        {
          actorId: session.user.id,
          actorRole: session.user.role,
          action: "group_ticket.delete",
          entityType: "group_ticket",
          entityId: idCheck.data,
        },
        tx
      )

      await bumpInventoryRevisionTx(tx)
    })

    revalidateGroupInventoryPaths({ ticketsMutated: true })
    return {
      success: true as const,
      softDeleted: false as const,
      mode: "deleted" as const,
    }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await withTransaction(async (tx) => {
        await tx
          .update(schema.groupTickets)
          .set({
            isActive: false,
            status: "closed",
            closedReason: "manual_admin",
            updatedAt: now,
          })
          .where(eq(schema.groupTickets.id, idCheck.data))

        await tx
          .update(schema.vendorSyncItems)
          .set({ status: "dismissed", updatedAt: now })
          .where(eq(schema.vendorSyncItems.publishedTicketId, idCheck.data))

        await recordAuditLog(
          {
            actorId: session.user.id,
            actorRole: session.user.role,
            action: "group_ticket.soft_deactivate",
            entityType: "group_ticket",
            entityId: idCheck.data,
            after: {
              isActive: false,
              status: "closed",
              closedReason: "manual_admin",
            },
          },
          tx
        )

        await bumpInventoryRevisionTx(tx)
      })

      revalidateGroupInventoryPaths({ ticketsMutated: true })
      const msg =
        "This group ticket is referenced by existing bookings and cannot be permanently deleted. It has been hidden and closed instead."
      return {
        success: false as const,
        softDeleted: true as const,
        mode: "deactivated" as const,
        message: msg,
        error: msg,
      }
    }

    return {
      success: false as const,
      softDeleted: false as const,
      error: "Failed to delete group ticket.",
    }
  }
}

// ==========================================
// 4. PUBLIC GROUP BOOKING & HAJJ INQUIRY BRIDGES
// ==========================================

export async function submitGroupBooking(rawInput: unknown) {
  return submitGroupBookingApplication(rawInput)
}

export async function submitHajjInquiry(rawInput: unknown) {
  return submitHajjInquiryApplication(rawInput)
}
