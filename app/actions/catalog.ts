"use server"

import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { hashPassword } from "better-auth/crypto"
import { and, count, eq, inArray, ne, or, sql } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction, type TransactionClient } from "@/db"
import {
  account,
  agencySettings,
  airlines,
  applicationHotelStays,
  applications,
  departureCities,
  groupTickets,
  hajjPackages,
  hotelAliases,
  hotelRateCards,
  hotels,
  session,
  suppliers,
  transportRateCards,
  transportSectors,
  umrahFlightGroups,
  umrahPackageOptions,
  umrahPackageStayLegs,
  user,
  vehicles,
  vendorSyncItems,
  visaRateCards,
  ziyaratPlaces,
} from "@/db/schema"
import type { VisaDurationBand } from "@/db/schema/shared-enums"
import { recordAuditLog } from "@/lib/audit-log"
import { provisionStaffAccountInternal } from "@/lib/auth"
import { requireSuperAdmin } from "@/lib/auth-guard"
import {
  canonicalizeHotelName,
  sanitizeGoogleMapsUrl,
  sanitizeSafeHotelPhotoUrl,
} from "@/lib/domain/hotel-canonical"
import { bumpInventoryRevisionTx } from "@/lib/domain/inventory-revision"
import { extractPgErrorCode } from "@/lib/domain/pg-error-diagnostics"
import {
  VENDOR_BY_ADAPTER,
  supportsSupplierCommission,
  supportsSupplierTicketCommission,
} from "@/lib/domain/vendor-registry"
import {
  recalculateSupplierInventoryTx,
  slugifyVendorSegment,
} from "@/lib/domain/vendor-sync"
import { parsePhoneE164 } from "@/lib/phone"
import { extractClientIp } from "@/lib/rate-limit"
import {
  CATALOG_IMAGE_ALLOWED_MIMES,
  MAX_IMAGE_OR_DOC_UPLOAD_BYTES,
  verifyManagedR2AssetIntegrity,
} from "@/lib/storage/upload-security"
import { invalidateFlightMatrixCache } from "@/lib/umrah/flight-matrix-engine"
import {
  airlineSchema,
  departureCitySchema,
  hotelSchema,
  mergeHotelsSchema,
  supplierSchema,
  transportRateSchema,
  transportSectorSchema,
  vehicleSchema,
  ziyaratPlaceSchema,
} from "@/lib/validations/catalog"
import { loadStudioSyncControlPlaneInternal } from "@/app/actions/studio-queries"
import {
  evaluateSystemConfigHealth,
  type ConfigHealthSnapshot,
} from "@/components/admin/settings/config-health"
import {
  revalidateInventorySeoPaths,
  revalidatePublicSeoPaths,
} from "@/lib/seo/revalidate-public"

// ==========================================
// SHARED VALIDATION, PG ERROR UNWRAPPING & REVALIDATION HELPERS
// ==========================================

const uuidIdSchema = z.string().uuid("Invalid record ID format.")

const DANGEROUS_URI_SCHEME_REGEX = /^\s*(javascript|data|vbscript|file):/i

function isSafeUrlOrPath(
  raw: string | null | undefined,
  allowRelative = true
): boolean {
  if (!raw) return true
  const trimmed = raw.trim()
  if (!trimmed) return true
  if (DANGEROUS_URI_SCHEME_REGEX.test(trimmed)) {
    return false
  }
  if (allowRelative && (trimmed.startsWith("/") || trimmed.startsWith("#"))) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

const safeOptionalHttpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine((val) => isSafeUrlOrPath(val, true), {
    message: "URL must use http://, https://, or a safe site-relative path.",
  })
  .optional()
  .nullable()

function formatZodIssues(error: z.ZodError): {
  error: string
  fieldErrors: Record<string, string[]>
} {
  const fieldErrors: Record<string, string[]> = {}
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root"
    if (!fieldErrors[key]) {
      fieldErrors[key] = []
    }
    fieldErrors[key]!.push(issue.message)
  }
  const firstIssue = error.issues[0]
  const prefix =
    firstIssue && firstIssue.path.length > 0
      ? `${firstIssue.path.join(".")}: `
      : ""
  return {
    error: firstIssue ? `${prefix}${firstIssue.message}` : "Validation failed.",
    fieldErrors,
  }
}

interface PgErrorCandidate {
  code?: unknown
  constraint?: unknown
  detail?: unknown
  message?: unknown
  cause?: unknown
  originalError?: unknown
}

function collectErrorMessages(err: unknown): string {
  const parts: string[] = []
  let current: unknown = err
  let depth = 0
  while (current && typeof current === "object" && depth < 7) {
    const candidate = current as PgErrorCandidate
    if (typeof candidate.message === "string") {
      parts.push(candidate.message)
    }
    if (typeof candidate.constraint === "string") {
      parts.push(candidate.constraint)
    }
    if (typeof candidate.detail === "string") {
      parts.push(candidate.detail)
    }
    current = candidate.cause
    depth += 1
  }
  return parts.join(" | ").toLowerCase()
}

function isForeignKeyError(err: unknown): boolean {
  const code = extractPgErrorCode(err)
  if (code === "23503") {
    return true
  }
  const combined = collectErrorMessages(err)
  return (
    combined.includes("23503") ||
    combined.includes("foreign key") ||
    combined.includes("violates foreign key constraint") ||
    combined.includes("still referenced from table")
  )
}

function isUniqueViolationError(err: unknown): boolean {
  const code = extractPgErrorCode(err)
  if (code === "23505") {
    return true
  }
  const combined = collectErrorMessages(err)
  return (
    combined.includes("23505") ||
    combined.includes("duplicate key value violates unique constraint")
  )
}

function sanitizeOperationalError(
  err: unknown,
  fallbackMessage: string
): string {
  if (isUniqueViolationError(err)) {
    return "A record with this unique code or identifier already exists."
  }
  if (isForeignKeyError(err)) {
    return "This record is referenced by other data and cannot complete this operation."
  }
  if (err instanceof Error) {
    const msg = err.message.trim()
    if (
      msg &&
      !msg.startsWith("Failed query:") &&
      !/select\s+|insert\s+into|update\s+|delete\s+from/i.test(msg)
    ) {
      return msg
    }
  }
  return fallbackMessage
}

function safeRevalidatePaths(paths: string[]): void {
  const uniquePaths = Array.from(
    new Set([
      "/",
      "/admin/catalog",
      "/admin/inventory",
      "/admin/settings",
      ...paths,
    ])
  )
  for (const targetPath of uniquePaths) {
    try {
      revalidatePath(targetPath)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ""
      if (!msg.includes("static generation store missing")) {
        throw err
      }
    }
  }
  revalidatePublicSeoPaths()
}

async function ensureDirectAdhocSupplierId(
  tx: TransactionClient
): Promise<string> {
  const [existing] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(eq(suppliers.slug, "direct_adhoc"))
    .limit(1)
  if (existing) return existing.id

  await tx
    .insert(suppliers)
    .values({
      name: "Direct / Ad-Hoc Contract",
      slug: "direct_adhoc",
      codePrefix: "DIR",
      vendorAdapter: "manual",
      supplierTier: "direct",
      priorityRank: 5,
      defaultPriceBasis: "b2b_net",
      seatFulfillmentMode: "held_allotment",
      bankSettlementReady: true,
      holdPolicySummary:
        "Direct manual allotment / hotel contract managed in-house.",
      requiresPortal2fa: false,
      isActive: true,
    })
    .onConflictDoNothing({ target: suppliers.slug })

  const [resolved] = await tx
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(eq(suppliers.slug, "direct_adhoc"))
    .limit(1)
  if (!resolved) {
    throw new Error("Failed to resolve direct_adhoc supplier record.")
  }
  return resolved.id
}

async function upsertDirectVisaRateCardTx(
  tx: TransactionClient,
  params: {
    supplierId: string
    vendorRateRef: string
    durationBand: VisaDurationBand
    adultPayableSar: number
    retailStandalonePkr?: number | null
    now: Date
  }
): Promise<{ id: string; updatedAt: Date }> {
  const [existing] = await tx
    .select({ id: visaRateCards.id })
    .from(visaRateCards)
    .where(
      and(
        eq(visaRateCards.supplierId, params.supplierId),
        eq(visaRateCards.vendorRateRef, params.vendorRateRef),
        eq(visaRateCards.visaBundleType, "visa_only"),
        eq(visaRateCards.durationBand, params.durationBand),
        eq(visaRateCards.dateScope, "unbounded_base"),
        sql`COALESCE(${visaRateCards.validFrom}, DATE '1970-01-01') = DATE '1970-01-01'`,
        sql`COALESCE(${visaRateCards.validUntil}, DATE '2099-12-31') = DATE '2099-12-31'`
      )
    )
    .limit(1)

  if (existing) {
    const [updated] = await tx
      .update(visaRateCards)
      .set({
        currency: "SAR",
        adultPayable: params.adultPayableSar,
        ...(params.retailStandalonePkr !== undefined
          ? { retailStandalonePkr: params.retailStandalonePkr }
          : {}),
        isPeakOverride: false,
        hygieneStatus: "active",
        quarantineReason: null,
        lastSyncedAt: params.now,
        updatedAt: params.now,
      })
      .where(eq(visaRateCards.id, existing.id))
      .returning({ id: visaRateCards.id, updatedAt: visaRateCards.updatedAt })
    return updated!
  }

  const [inserted] = await tx
    .insert(visaRateCards)
    .values({
      supplierId: params.supplierId,
      vendorRateRef: params.vendorRateRef,
      visaBundleType: "visa_only",
      durationBand: params.durationBand,
      currency: "SAR",
      adultPayable: params.adultPayableSar,
      retailStandalonePkr: params.retailStandalonePkr ?? null,
      dateScope: "unbounded_base",
      validFrom: null,
      validUntil: null,
      isPeakOverride: false,
      hygieneStatus: "active",
      quarantineReason: null,
      lastSyncedAt: params.now,
    })
    .returning({ id: visaRateCards.id, updatedAt: visaRateCards.updatedAt })
  return inserted!
}

async function resolveAuditClientIp(): Promise<string | null> {
  try {
    const reqHeaders = await headers()
    return extractClientIp(new Headers(Array.from(reqHeaders.entries())))
  } catch {
    return null
  }
}

// ==========================================
// HOTELS & PROPERTY GALLERY ACTIONS
// ==========================================

// satisfies AC-6
const hardenedHotelSchema = hotelSchema.safeExtend({
  imageUrl: z
    .string()
    .trim()
    .max(2048, "Primary hotel image URL cannot exceed 2048 characters.")
    .refine(
      (val) => val === "" || sanitizeSafeHotelPhotoUrl(val) !== null,
      {
        message:
          "Hotel image URL must use https:// (or a safe site-relative path) and point to a real property photo.",
      }
    )
    .default(""),
  galleryUrls: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(2048)
        .refine((val) => sanitizeSafeHotelPhotoUrl(val) !== null, {
          message:
            "Hotel image URL must use https:// (or a safe site-relative path) and point to a real property photo.",
        })
    )
    .max(30)
    .default([]),
})

async function verifyCatalogImageUrls(
  urls: ReadonlyArray<string | null | undefined>,
  assetLabel: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const url of urls) {
    if (!url || url.trim().length === 0) continue
    const check = await verifyManagedR2AssetIntegrity(url, {
      allowedMimes: CATALOG_IMAGE_ALLOWED_MIMES,
      maxBytes: MAX_IMAGE_OR_DOC_UPLOAD_BYTES,
      assetLabel,
    })
    if (!check.ok) {
      return { ok: false, error: check.error }
    }
  }
  return { ok: true }
}

export async function upsertHotel(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedHotelSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const mediaCheck = await verifyCatalogImageUrls(
    [validated.imageUrl, ...validated.galleryUrls],
    "Hotel image"
  )
  if (!mediaCheck.ok) {
    return {
      success: false as const,
      code: "INVALID_MEDIA_BINARY" as const,
      error: mediaCheck.error,
    }
  }
  const clientIp = await resolveAuditClientIp()

  const canonical = canonicalizeHotelName(validated.city, validated.name)
  const fallbackSlug = slugifyVendorSegment(validated.name, 160)
  const resolvedCanonicalKey = (
    canonical.canonicalKey ||
    fallbackSlug ||
    `hotel-${crypto.randomBytes(4).toString("hex")}`
  ).slice(0, 160)
  const resolvedAlias = (
    canonical.normalizedAlias || validated.name.trim().toLowerCase()
  ).slice(0, 160)
  const sanitizedMapsUrl = sanitizeGoogleMapsUrl(validated.googleMapsUrl)
  const hasCoordinates =
    typeof validated.latitude === "number" &&
    Number.isFinite(validated.latitude) &&
    typeof validated.longitude === "number" &&
    Number.isFinite(validated.longitude)
  const resolvedLatitude = hasCoordinates ? validated.latitude! : null
  const resolvedLongitude = hasCoordinates ? validated.longitude! : null
  const resolvedIsVerified = validated.isVerified ?? true

  try {
    if (validated.id) {
      const hotelId = validated.id
      const txOut = await withTransaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(hotels)
          .where(eq(hotels.id, hotelId))
          .limit(1)

        const [updated] = await tx
          .update(hotels)
          .set({
            name: validated.name,
            city: validated.city,
            canonicalKey: resolvedCanonicalKey,
            starRating: validated.starRating ?? null,
            distanceMeters: validated.distanceMeters ?? null,
            distanceLabel: validated.distanceLabel,
            accessType: validated.accessType,
            googleMapsUrl: sanitizedMapsUrl,
            latitude: resolvedLatitude,
            longitude: resolvedLongitude,
            isVerified: resolvedIsVerified,
            imageUrl: validated.imageUrl,
            galleryUrls: validated.galleryUrls,
            amenities: validated.amenities,
            allowsSharedRooms: validated.allowsSharedRooms,
            allowsPrivateRooms: validated.allowsPrivateRooms,
            availableRoomTypes: validated.availableRoomTypes,
            offersDining: validated.offersDining,
            availableMealPlans: validated.availableMealPlans,
            locationNotes: validated.locationNotes ?? null,
            isFeatured: validated.isFeatured,
            isActive: validated.isActive,
            sortOrder: validated.sortOrder,
            updatedAt: new Date(),
          })
          .where(eq(hotels.id, hotelId))
          .returning()

        if (!updated) {
          return null
        }

        if (before) {
          const prevName = before.name.trim()
          const nextName = validated.name.trim()
          const prevCanonicalKey = before.canonicalKey?.trim() || ""
          const isRenamed =
            prevName !== nextName ||
            (Boolean(prevCanonicalKey) &&
              prevCanonicalKey !== resolvedCanonicalKey)
          if (isRenamed) {
            const prevCanonical = canonicalizeHotelName(before.city, prevName)
            const oldAliases = [
              {
                hotelId: updated.id,
                city: before.city,
                aliasName: prevName,
                normalizedAlias: (
                  prevCanonical.normalizedAlias || prevName.toLowerCase()
                ).slice(0, 160),
              },
              ...(prevCanonicalKey
                ? [
                    {
                      hotelId: updated.id,
                      city: before.city,
                      aliasName: prevName,
                      normalizedAlias: prevCanonicalKey.slice(0, 160),
                    },
                  ]
                : []),
            ].filter((item) => item.normalizedAlias.length > 0)
            const dedupedOldAliases = Array.from(
              new Map(oldAliases.map((a) => [a.normalizedAlias, a])).values()
            )
            if (dedupedOldAliases.length > 0) {
              await tx
                .insert(hotelAliases)
                .values(dedupedOldAliases)
                .onConflictDoNothing()
            }
          }
        }

        if (resolvedAlias) {
          await tx
            .insert(hotelAliases)
            .values({
              hotelId: updated.id,
              city: updated.city,
              aliasName: validated.name.trim(),
              normalizedAlias: resolvedAlias,
            })
            .onConflictDoNothing()
        }

        await recordAuditLog(
          {
            actorId: adminSession.user.id,
            actorRole: adminSession.user.role,
            action: "catalog.hotel.updated",
            entityType: "hotel",
            entityId: updated.id,
            before: before
              ? {
                  name: before.name,
                  city: before.city,
                  canonicalKey: before.canonicalKey,
                  isActive: before.isActive,
                }
              : null,
            after: {
              name: updated.name,
              city: updated.city,
              canonicalKey: updated.canonicalKey,
              isActive: updated.isActive,
            },
            ipAddress: clientIp,
          },
          tx
        )

        return updated
      })

      if (!txOut) {
        return { success: false as const, error: "Hotel record not found." }
      }

      invalidateFlightMatrixCache()
      safeRevalidatePaths([
        "/admin/hotels",
        "/admin/inventory",
        "/admin/sync",
        "/admin/desk",
        "/hotels",
      ])
      return { success: true as const, data: txOut }
    }

    const inserted = await withTransaction(async (tx) => {
      const [created] = await tx
        .insert(hotels)
        .values({
          name: validated.name,
          city: validated.city,
          canonicalKey: resolvedCanonicalKey,
          starRating: validated.starRating ?? null,
          distanceMeters: validated.distanceMeters ?? null,
          distanceLabel: validated.distanceLabel,
          accessType: validated.accessType,
          googleMapsUrl: sanitizedMapsUrl,
          latitude: resolvedLatitude,
          longitude: resolvedLongitude,
          isVerified: resolvedIsVerified,
          imageUrl: validated.imageUrl,
          galleryUrls: validated.galleryUrls,
          amenities: validated.amenities,
          allowsSharedRooms: validated.allowsSharedRooms,
          allowsPrivateRooms: validated.allowsPrivateRooms,
          availableRoomTypes: validated.availableRoomTypes,
          offersDining: validated.offersDining,
          availableMealPlans: validated.availableMealPlans,
          locationNotes: validated.locationNotes ?? null,
          isFeatured: validated.isFeatured,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
        })
        .returning()

      if (resolvedAlias) {
        await tx
          .insert(hotelAliases)
          .values({
            hotelId: created.id,
            city: created.city,
            aliasName: validated.name.trim(),
            normalizedAlias: resolvedAlias,
          })
          .onConflictDoNothing()
      }

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "catalog.hotel.created",
          entityType: "hotel",
          entityId: created.id,
          after: {
            name: created.name,
            city: created.city,
            canonicalKey: created.canonicalKey,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return created
    })

    invalidateFlightMatrixCache()
    safeRevalidatePaths([
      "/admin/hotels",
      "/admin/inventory",
      "/admin/sync",
      "/admin/desk",
      "/hotels",
    ])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      const constraintText = collectErrorMessages(err)
      if (
        constraintText.includes("uq_hotels_city_canonical_key") ||
        constraintText.includes("canonical_key")
      ) {
        return {
          success: false as const,
          code: "DUPLICATE_VALUE" as const,
          error:
            "A hotel with this canonical name already exists in this city — consider merging or editing the existing hotel.",
        }
      }
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: "A hotel with these unique attributes already exists.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save hotel."),
    }
  }
}

const extendedMergeHotelsSchema = mergeHotelsSchema.safeExtend({
  verifyTarget: z.boolean().optional().default(true),
})

export async function mergeHotelsAction(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = extendedMergeHotelsSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }

  const { sourceHotelId, targetHotelId, verifyTarget } = parsed.data
  const clientIp = await resolveAuditClientIp()

  try {
    const mergeResult = await withTransaction(async (tx) => {
      const rows = await tx
        .select()
        .from(hotels)
        .where(inArray(hotels.id, [sourceHotelId, targetHotelId]))

      const source = rows.find((h) => h.id === sourceHotelId)
      const target = rows.find((h) => h.id === targetHotelId)

      if (!source || !target) {
        throw new Error("Source or target hotel record not found.")
      }
      if (source.city !== target.city) {
        throw new Error(
          "Cannot merge hotels across different cities. Both hotels must be in the same city."
        )
      }

      const [migratedStayLegs, migratedStays, sourceHotelCards] =
        await Promise.all([
          tx
            .update(umrahPackageStayLegs)
            .set({
              hotelId: target.id,
              hotelNameSnapshot: target.name,
            })
            .where(eq(umrahPackageStayLegs.hotelId, source.id))
            .returning({ id: umrahPackageStayLegs.id }),
          tx
            .update(applicationHotelStays)
            .set({ hotelId: target.id })
            .where(eq(applicationHotelStays.hotelId, source.id))
            .returning({ id: applicationHotelStays.id }),
          tx
            .select()
            .from(hotelRateCards)
            .where(eq(hotelRateCards.hotelId, source.id)),
        ])

      let migratedRateCardsCount = 0
      const mergeNow = new Date()
      for (const card of sourceHotelCards) {
        const [conflict] = await tx
          .select({ id: hotelRateCards.id })
          .from(hotelRateCards)
          .where(
            and(
              eq(hotelRateCards.supplierId, card.supplierId),
              eq(hotelRateCards.city, card.city),
              sql`COALESCE(${hotelRateCards.hotelId}::text, '') = ${target.id}`,
              sql`COALESCE(${hotelRateCards.poolLabel}, '') = ${card.poolLabel ?? ""}`,
              eq(hotelRateCards.vendorRateRef, card.vendorRateRef),
              eq(hotelRateCards.roomKind, card.roomKind),
              eq(hotelRateCards.minOccupancy, card.minOccupancy),
              eq(hotelRateCards.maxOccupancy, card.maxOccupancy),
              eq(hotelRateCards.mealPlan, card.mealPlan),
              eq(hotelRateCards.dateScope, card.dateScope),
              sql`COALESCE(${hotelRateCards.validFrom}, DATE '1970-01-01') = COALESCE(${card.validFrom}::date, DATE '1970-01-01')`,
              sql`COALESCE(${hotelRateCards.validUntil}, DATE '2099-12-31') = COALESCE(${card.validUntil}::date, DATE '2099-12-31')`,
              eq(hotelRateCards.weekdayMask, card.weekdayMask)
            )
          )
          .limit(1)

        if (conflict) {
          await tx.delete(hotelRateCards).where(eq(hotelRateCards.id, card.id))
        } else {
          await tx
            .update(hotelRateCards)
            .set({ hotelId: target.id, updatedAt: mergeNow })
            .where(eq(hotelRateCards.id, card.id))
        }
        migratedRateCardsCount += 1
      }

      const repointedAliases = await tx
        .update(hotelAliases)
        .set({ hotelId: target.id })
        .where(eq(hotelAliases.hotelId, source.id))
        .returning({ id: hotelAliases.id })

      const sourceCanonical = canonicalizeHotelName(source.city, source.name)
      const aliasCandidates = [
        {
          hotelId: target.id,
          city: source.city,
          aliasName: source.name,
          normalizedAlias: (
            sourceCanonical.normalizedAlias || source.name.trim().toLowerCase()
          ).slice(0, 160),
        },
        ...(source.canonicalKey
          ? [
              {
                hotelId: target.id,
                city: source.city,
                aliasName: source.name,
                normalizedAlias: source.canonicalKey.slice(0, 160),
              },
            ]
          : []),
      ].filter((item) => item.normalizedAlias.length > 0)

      const dedupedAliases = Array.from(
        new Map(aliasCandidates.map((a) => [a.normalizedAlias, a])).values()
      )
      if (dedupedAliases.length > 0) {
        await tx
          .insert(hotelAliases)
          .values(dedupedAliases)
          .onConflictDoNothing()
      }

      const mergedGalleryUrls = Array.from(
        new Set(
          [
            ...(target.galleryUrls ?? []),
            ...(source.galleryUrls ?? []),
            ...(source.imageUrl &&
            source.imageUrl.trim() &&
            source.imageUrl.trim() !== target.imageUrl.trim()
              ? [source.imageUrl]
              : []),
          ]
            .map((url) => url.trim())
            .filter(Boolean)
        )
      ).slice(0, 20)

      const mergedImageUrl = target.imageUrl.trim()
        ? target.imageUrl
        : source.imageUrl
      const mergedGoogleMapsUrl =
        target.googleMapsUrl || source.googleMapsUrl || null
      const targetHasCoords =
        target.latitude !== null && target.longitude !== null
      const sourceHasCoords =
        source.latitude !== null && source.longitude !== null
      const mergedLatitude = targetHasCoords
        ? target.latitude
        : sourceHasCoords
          ? source.latitude
          : null
      const mergedLongitude = targetHasCoords
        ? target.longitude
        : sourceHasCoords
          ? source.longitude
          : null

      const [updatedTarget] = await tx
        .update(hotels)
        .set({
          imageUrl: mergedImageUrl,
          galleryUrls: mergedGalleryUrls,
          googleMapsUrl: mergedGoogleMapsUrl,
          latitude: mergedLatitude,
          longitude: mergedLongitude,
          isVerified: target.isVerified || verifyTarget !== false,
          updatedAt: new Date(),
        })
        .where(eq(hotels.id, target.id))
        .returning()

      await tx.delete(hotels).where(eq(hotels.id, source.id))

      const stats = {
        stayLegsMigrated: migratedStayLegs.length,
        applicationStaysMigrated: migratedStays.length,
        hotelRateCardsMigrated: migratedRateCardsCount,
        aliasesRepointed: repointedAliases.length,
        mergedGalleryCount: mergedGalleryUrls.length,
      }

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "hotel.merged",
          entityType: "hotel",
          entityId: target.id,
          before: {
            sourceHotel: {
              id: source.id,
              name: source.name,
              city: source.city,
              canonicalKey: source.canonicalKey,
            },
            targetHotel: {
              id: target.id,
              name: target.name,
              city: target.city,
              canonicalKey: target.canonicalKey,
            },
          },
          after: {
            targetHotel: {
              id: updatedTarget.id,
              name: updatedTarget.name,
              city: updatedTarget.city,
              canonicalKey: updatedTarget.canonicalKey,
            },
            ...stats,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return { targetHotel: updatedTarget, stats }
    })

    invalidateFlightMatrixCache()
    safeRevalidatePaths([
      "/admin/catalog",
      "/admin/hotels",
      "/admin/inventory",
      "/admin/sync",
      "/hotels",
    ])
    return {
      success: true as const,
      data: mergeResult.targetHotel,
      stats: mergeResult.stats,
    }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to merge hotels."),
    }
  }
}

// satisfies AC-6
const updateHotelGallerySchema = z.object({
  hotelId: z.string().uuid("Invalid hotel ID."),
  imageUrl: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine((val) => sanitizeSafeHotelPhotoUrl(val) !== null, {
      message:
        "Hotel image URL must use https:// (or a safe site-relative path) and point to a real property photo.",
    })
    .optional(),
  galleryUrls: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(2048)
        .refine((val) => sanitizeSafeHotelPhotoUrl(val) !== null, {
          message:
            "Hotel image URL must use https:// (or a safe site-relative path) and point to a real property photo.",
        })
    )
    .max(30),
})

export async function updateHotelGalleryUrls(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = updateHotelGallerySchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }

  const dedupedUrls = Array.from(
    new Set(parsed.data.galleryUrls.map((u) => u.trim()).filter(Boolean))
  )

  const mediaCheck = await verifyCatalogImageUrls(
    [parsed.data.imageUrl, ...dedupedUrls],
    "Hotel gallery image"
  )
  if (!mediaCheck.ok) {
    return {
      success: false as const,
      code: "INVALID_MEDIA_BINARY" as const,
      error: mediaCheck.error,
    }
  }

  const [updated] = await db
    .update(hotels)
    .set({
      ...(parsed.data.imageUrl ? { imageUrl: parsed.data.imageUrl } : {}),
      galleryUrls: dedupedUrls,
      updatedAt: new Date(),
    })
    .where(eq(hotels.id, parsed.data.hotelId))
    .returning()

  if (!updated) {
    return { success: false as const, error: "Hotel not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.hotel_gallery.updated",
    entityType: "hotel",
    entityId: updated.id,
    after: { galleryCount: dedupedUrls.length },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/hotels", "/admin/content"])
  return { success: true as const, data: updated }
}

export async function toggleHotelActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid hotel ID or active flag.",
    }
  }

  const [updated] = await db
    .update(hotels)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(hotels.id, parsedId.data))
    .returning({ id: hotels.id, name: hotels.name, isActive: hotels.isActive })

  if (!updated) {
    return { success: false as const, error: "Hotel not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.hotel.toggled_active",
    entityType: "hotel",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/hotels"])
  return { success: true as const }
}

export async function deleteHotel(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid hotel ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    const [[legRef], [rateRef], [stayRef]] = await Promise.all([
      db
        .select({ value: count() })
        .from(umrahPackageStayLegs)
        .where(eq(umrahPackageStayLegs.hotelId, parsedId.data)),
      db
        .select({ value: count() })
        .from(hotelRateCards)
        .where(eq(hotelRateCards.hotelId, parsedId.data)),
      db
        .select({ value: count() })
        .from(applicationHotelStays)
        .where(eq(applicationHotelStays.hotelId, parsedId.data)),
    ])

    const totalRefs =
      Number(legRef?.value ?? 0) +
      Number(rateRef?.value ?? 0) +
      Number(stayRef?.value ?? 0)

    if (totalRefs > 0) {
      await db
        .update(hotels)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(hotels.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.hotel.soft_deactivated",
        entityType: "hotel",
        entityId: parsedId.data,
        after: {
          isActive: false,
          reason: "referenced_by_v2_stay_legs_or_rate_cards",
          referencesCount: totalRefs,
        },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/hotels", "/admin/inventory"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This hotel is referenced by existing stay legs, rate cards, or pilgrim applications and cannot be permanently deleted. It has been deactivated instead.",
      }
    }

    const [deleted] = await db
      .delete(hotels)
      .where(eq(hotels.id, parsedId.data))
      .returning({ id: hotels.id, name: hotels.name })

    if (!deleted) {
      return { success: false as const, error: "Hotel not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.hotel.deleted",
      entityType: "hotel",
      entityId: deleted.id,
      before: { name: deleted.name },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/hotels"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(hotels)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(hotels.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.hotel.soft_deactivated",
        entityType: "hotel",
        entityId: parsedId.data,
        after: { isActive: false, reason: "foreign_key_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/hotels"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This hotel is referenced by existing pilgrim applications or packages and cannot be permanently deleted. It has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete hotel."),
    }
  }
}

// ==========================================
// VEHICLES & TRANSPORT SECTOR ACTIONS
// ==========================================

const hardenedVehicleSchema = vehicleSchema.extend({
  imageUrl: safeOptionalHttpUrlSchema,
})

export async function upsertVehicle(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedVehicleSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const mediaCheck = await verifyCatalogImageUrls(
    [validated.imageUrl],
    "Vehicle image"
  )
  if (!mediaCheck.ok) {
    return {
      success: false as const,
      code: "INVALID_MEDIA_BINARY" as const,
      error: mediaCheck.error,
    }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    if (validated.id) {
      const [updated] = await db
        .update(vehicles)
        .set({
          name: validated.name,
          category: validated.category,
          bookingMode: validated.bookingMode,
          seatCapacity: validated.seatCapacity,
          luggageCapacity: validated.luggageCapacity,
          allowsCustomPickupTime: validated.allowsCustomPickupTime,
          defaultRateSar: validated.defaultRateSar,
          ziyaratRateSar: validated.ziyaratRateSar,
          imageUrl: validated.imageUrl || null,
          description: validated.description || null,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(vehicles.id, validated.id))
        .returning()

      if (!updated) {
        return { success: false as const, error: "Vehicle not found." }
      }

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.vehicle.updated",
        entityType: "vehicle",
        entityId: updated.id,
        after: { name: updated.name, category: updated.category },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/transport"])
      return { success: true as const, data: updated }
    }

    const [inserted] = await db
      .insert(vehicles)
      .values({
        name: validated.name,
        category: validated.category,
        bookingMode: validated.bookingMode,
        seatCapacity: validated.seatCapacity,
        luggageCapacity: validated.luggageCapacity,
        allowsCustomPickupTime: validated.allowsCustomPickupTime,
        defaultRateSar: validated.defaultRateSar,
        ziyaratRateSar: validated.ziyaratRateSar,
        imageUrl: validated.imageUrl || null,
        description: validated.description || null,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
      })
      .returning()

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.vehicle.created",
      entityType: "vehicle",
      entityId: inserted.id,
      after: { name: inserted.name, category: inserted.category },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/transport"])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: "A vehicle with these unique details already exists.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save vehicle."),
    }
  }
}

export async function toggleVehicleActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid vehicle ID or active flag.",
    }
  }

  const [updated] = await db
    .update(vehicles)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(vehicles.id, parsedId.data))
    .returning({ id: vehicles.id, isActive: vehicles.isActive })

  if (!updated) {
    return { success: false as const, error: "Vehicle not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.vehicle.toggled_active",
    entityType: "vehicle",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/transport"])
  return { success: true as const }
}

export async function deleteVehicle(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid vehicle ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    const [rateRef] = await db
      .select({ value: count() })
      .from(transportRateCards)
      .where(eq(transportRateCards.vehicleId, parsedId.data))

    if (Number(rateRef?.value ?? 0) > 0) {
      await db
        .update(vehicles)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(vehicles.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.vehicle.soft_deactivated",
        entityType: "vehicle",
        entityId: parsedId.data,
        after: {
          isActive: false,
          reason: "referenced_by_transport_rate_cards",
        },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/transport", "/admin/inventory"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This vehicle is referenced by existing transport rate cards or bookings and cannot be permanently deleted. It has been deactivated instead.",
      }
    }

    const [deleted] = await db
      .delete(vehicles)
      .where(eq(vehicles.id, parsedId.data))
      .returning({ id: vehicles.id, name: vehicles.name })

    if (!deleted) {
      return { success: false as const, error: "Vehicle not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.vehicle.deleted",
      entityType: "vehicle",
      entityId: deleted.id,
      before: { name: deleted.name },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/transport"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(vehicles)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(vehicles.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.vehicle.soft_deactivated",
        entityType: "vehicle",
        entityId: parsedId.data,
        after: { isActive: false, reason: "foreign_key_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/transport"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This vehicle is referenced by existing transport rates or bookings and cannot be permanently deleted. It has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete vehicle."),
    }
  }
}

export async function deleteTransportVehicle(id: string) {
  return deleteVehicle(id)
}

export async function upsertTransportSector(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = transportSectorSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const normalizedCode = validated.code.trim().toUpperCase()
  const clientIp = await resolveAuditClientIp()

  try {
    if (validated.id) {
      const [updated] = await db
        .update(transportSectors)
        .set({
          code: normalizedCode,
          label: validated.label,
          originCity: validated.originCity,
          destinationCity: validated.destinationCity,
          originType: validated.originType,
          destinationType: validated.destinationType,
          supportsTrain: validated.supportsTrain,
          sharedBusRateSarPerPax: validated.sharedBusRateSarPerPax,
          isSharedBusEligible: validated.isSharedBusEligible,
          terminalParkingFeeSar: validated.terminalParkingFeeSar,
          approxDistanceKm: validated.approxDistanceKm ?? null,
          approxDurationMinutes: validated.approxDurationMinutes ?? null,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(transportSectors.id, validated.id))
        .returning()

      if (!updated) {
        return { success: false as const, error: "Transport sector not found." }
      }

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.transport_sector.updated",
        entityType: "transport_sector",
        entityId: updated.id,
        after: { code: updated.code, label: updated.label },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/transport"])
      return { success: true as const, data: updated }
    }

    const [inserted] = await db
      .insert(transportSectors)
      .values({
        code: normalizedCode,
        label: validated.label,
        originCity: validated.originCity,
        destinationCity: validated.destinationCity,
        originType: validated.originType,
        destinationType: validated.destinationType,
        supportsTrain: validated.supportsTrain,
        sharedBusRateSarPerPax: validated.sharedBusRateSarPerPax,
        isSharedBusEligible: validated.isSharedBusEligible,
        terminalParkingFeeSar: validated.terminalParkingFeeSar,
        approxDistanceKm: validated.approxDistanceKm ?? null,
        approxDurationMinutes: validated.approxDurationMinutes ?? null,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
      })
      .returning()

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.transport_sector.created",
      entityType: "transport_sector",
      entityId: inserted.id,
      after: { code: inserted.code, label: inserted.label },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/transport"])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: `A transport sector with code "${normalizedCode}" already exists.`,
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save transport sector."),
    }
  }
}

export async function toggleSectorActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid sector ID or active flag.",
    }
  }

  const [updated] = await db
    .update(transportSectors)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(transportSectors.id, parsedId.data))
    .returning({ id: transportSectors.id, isActive: transportSectors.isActive })

  if (!updated) {
    return { success: false as const, error: "Transport sector not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.transport_sector.toggled_active",
    entityType: "transport_sector",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/transport"])
  return { success: true as const }
}

export async function deleteTransportSector(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid transport sector ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    const [rateRef] = await db
      .select({ value: count() })
      .from(transportRateCards)
      .where(eq(transportRateCards.sectorId, parsedId.data))

    if (Number(rateRef?.value ?? 0) > 0) {
      await db
        .update(transportSectors)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(transportSectors.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.transport_sector.soft_deactivated",
        entityType: "transport_sector",
        entityId: parsedId.data,
        after: {
          isActive: false,
          reason: "referenced_by_transport_rate_cards",
        },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/transport", "/admin/inventory"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This transport sector is referenced by existing transport rate cards or itineraries and cannot be permanently deleted. It has been deactivated instead.",
      }
    }

    const [deleted] = await db
      .delete(transportSectors)
      .where(eq(transportSectors.id, parsedId.data))
      .returning({ id: transportSectors.id, code: transportSectors.code })

    if (!deleted) {
      return { success: false as const, error: "Transport sector not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.transport_sector.deleted",
      entityType: "transport_sector",
      entityId: deleted.id,
      before: { code: deleted.code },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/transport"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(transportSectors)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(transportSectors.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.transport_sector.soft_deactivated",
        entityType: "transport_sector",
        entityId: parsedId.data,
        after: { isActive: false, reason: "foreign_key_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/transport"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This transport sector is referenced by existing transport rates or itineraries and cannot be permanently deleted. It has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(
        err,
        "Failed to delete transport sector."
      ),
    }
  }
}

// ==========================================
// 2D ROUTE SECTOR × VEHICLE RATE ACTIONS
// ==========================================

export async function upsertTransportRate(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = transportRateSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  if (validated.rateSar <= 0) {
    return {
      success: false as const,
      error: "Transport rate must be greater than 0 SAR.",
    }
  }
  const clientIp = await resolveAuditClientIp()
  const now = new Date()

  try {
    const saved = await withTransaction(async (tx) => {
      const [[sector], [vehicle]] = await Promise.all([
        tx
          .select({
            id: transportSectors.id,
            code: transportSectors.code,
            label: transportSectors.label,
            originCity: transportSectors.originCity,
            destinationCity: transportSectors.destinationCity,
          })
          .from(transportSectors)
          .where(eq(transportSectors.id, validated.sectorId))
          .limit(1),
        tx
          .select({ id: vehicles.id })
          .from(vehicles)
          .where(eq(vehicles.id, validated.vehicleId))
          .limit(1),
      ])

      if (!sector || !vehicle) {
        return null
      }

      const directSupplierId = await ensureDirectAdhocSupplierId(tx)
      const vendorRateRef = `direct:${sector.code}:${vehicle.id}`

      let targetId: string | null = null
      if (validated.id) {
        const [byId] = await tx
          .select({
            id: transportRateCards.id,
            supplierId: transportRateCards.supplierId,
          })
          .from(transportRateCards)
          .where(eq(transportRateCards.id, validated.id))
          .limit(1)
        if (byId && byId.supplierId === directSupplierId) {
          targetId = byId.id
        }
      }

      if (!targetId) {
        const [existing] = await tx
          .select({ id: transportRateCards.id })
          .from(transportRateCards)
          .where(
            and(
              eq(transportRateCards.supplierId, directSupplierId),
              eq(transportRateCards.vendorRateRef, vendorRateRef),
              eq(transportRateCards.vehicleId, vehicle.id),
              eq(transportRateCards.bookingMode, "private_vehicle"),
              eq(transportRateCards.dateScope, "unbounded_base"),
              sql`COALESCE(${transportRateCards.validFrom}, DATE '1970-01-01') = DATE '1970-01-01'`,
              sql`COALESCE(${transportRateCards.validUntil}, DATE '2099-12-31') = DATE '2099-12-31'`
            )
          )
          .limit(1)
        targetId = existing?.id ?? null
      }

      let record: { id: string } | undefined
      if (targetId) {
        const [updated] = await tx
          .update(transportRateCards)
          .set({
            sectorId: sector.id,
            serviceKind: "point_to_point",
            routeCode: sector.code,
            routeLabel: sector.label,
            originCity: sector.originCity,
            destinationCity: sector.destinationCity,
            isDirected: true,
            currency: "SAR",
            vendorPayableAmount: validated.rateSar,
            hygieneStatus: "active",
            quarantineReason: null,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .where(eq(transportRateCards.id, targetId))
          .returning({ id: transportRateCards.id })
        record = updated
      } else {
        const [inserted] = await tx
          .insert(transportRateCards)
          .values({
            supplierId: directSupplierId,
            vendorRateRef,
            sectorId: sector.id,
            serviceKind: "point_to_point",
            routeCode: sector.code,
            routeLabel: sector.label,
            originCity: sector.originCity,
            destinationCity: sector.destinationCity,
            isDirected: true,
            vehicleId: vehicle.id,
            bookingMode: "private_vehicle",
            currency: "SAR",
            vendorPayableAmount: validated.rateSar,
            dateScope: "unbounded_base",
            validFrom: null,
            validUntil: null,
            isPeakOverride: false,
            hygieneStatus: "active",
            quarantineReason: null,
            lastSyncedAt: now,
          })
          .returning({ id: transportRateCards.id })
        record = inserted
      }

      if (!record) return null

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: targetId
            ? "catalog.transport_rate.updated"
            : "catalog.transport_rate.upserted",
          entityType: "transport_rate_card",
          entityId: record.id,
          after: {
            sectorId: sector.id,
            vehicleId: vehicle.id,
            rateSar: validated.rateSar,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return {
        id: record.id,
        sectorId: sector.id,
        vehicleId: vehicle.id,
        rateSar: validated.rateSar,
        ratePkrOverride: validated.ratePkrOverride ?? null,
        notes: validated.notes ?? null,
      }
    })

    if (!saved) {
      return {
        success: false as const,
        error: "Referenced transport sector or vehicle not found.",
      }
    }

    safeRevalidatePaths(["/admin/transport", "/admin/inventory"])
    return { success: true as const, data: saved }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save transport rate."),
    }
  }
}

export async function deleteTransportRate(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid transport rate ID." }
  }

  try {
    const [deleted] = await db
      .delete(transportRateCards)
      .where(eq(transportRateCards.id, parsedId.data))
      .returning({ id: transportRateCards.id })

    if (!deleted) {
      return { success: false as const, error: "Transport rate not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.transport_rate.deleted",
      entityType: "transport_rate_card",
      entityId: deleted.id,
      ipAddress: await resolveAuditClientIp(),
    })

    safeRevalidatePaths(["/admin/transport", "/admin/inventory"])
    return { success: true as const }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete transport rate."),
    }
  }
}

// ==========================================
// ZIYARAT PLACES ACTIONS
// ==========================================

const hardenedZiyaratPlaceSchema = ziyaratPlaceSchema.extend({
  imageUrl: safeOptionalHttpUrlSchema,
})

export async function upsertZiyaratPlace(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedZiyaratPlaceSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const mediaCheck = await verifyCatalogImageUrls(
    [validated.imageUrl],
    "Ziyarat landmark image"
  )
  if (!mediaCheck.ok) {
    return {
      success: false as const,
      code: "INVALID_MEDIA_BINARY" as const,
      error: mediaCheck.error,
    }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    if (validated.id) {
      const [updated] = await db
        .update(ziyaratPlaces)
        .set({
          city: validated.city,
          name: validated.name,
          arabicName: validated.arabicName,
          description: validated.description,
          imageUrl: validated.imageUrl || null,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(ziyaratPlaces.id, validated.id))
        .returning()

      if (!updated) {
        return { success: false as const, error: "Ziyarat landmark not found." }
      }

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.ziyarat_place.updated",
        entityType: "ziyarat_place",
        entityId: updated.id,
        after: { name: updated.name, city: updated.city },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/ziyarat"])
      return { success: true as const, data: updated }
    }

    const [inserted] = await db
      .insert(ziyaratPlaces)
      .values({
        city: validated.city,
        name: validated.name,
        arabicName: validated.arabicName,
        description: validated.description,
        imageUrl: validated.imageUrl || null,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
      })
      .returning()

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.ziyarat_place.created",
      entityType: "ziyarat_place",
      entityId: inserted.id,
      after: { name: inserted.name, city: inserted.city },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/ziyarat"])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: "A Ziyarat landmark with these details already exists.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save Ziyarat place."),
    }
  }
}

export async function toggleZiyaratActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid Ziyarat landmark ID or active flag.",
    }
  }

  const [updated] = await db
    .update(ziyaratPlaces)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(ziyaratPlaces.id, parsedId.data))
    .returning({ id: ziyaratPlaces.id, isActive: ziyaratPlaces.isActive })

  if (!updated) {
    return { success: false as const, error: "Ziyarat landmark not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.ziyarat_place.toggled_active",
    entityType: "ziyarat_place",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/ziyarat"])
  return { success: true as const }
}

export async function deleteZiyaratPlace(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid Ziyarat landmark ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    // Check JSONB itinerary references in `applications.selectedZiyaratPlaceIds`
    const [referencedApp] = await db
      .select({ id: applications.id })
      .from(applications)
      .where(
        sql`${applications.selectedZiyaratPlaceIds} @> ${JSON.stringify([
          parsedId.data,
        ])}::jsonb`
      )
      .limit(1)

    if (referencedApp) {
      await db
        .update(ziyaratPlaces)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(ziyaratPlaces.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.ziyarat_place.soft_deactivated",
        entityType: "ziyarat_place",
        entityId: parsedId.data,
        after: { isActive: false, reason: "application_jsonb_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/ziyarat"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This Ziyarat site is referenced by existing pilgrimage itineraries and cannot be permanently deleted. It has been deactivated instead.",
      }
    }

    const [deleted] = await db
      .delete(ziyaratPlaces)
      .where(eq(ziyaratPlaces.id, parsedId.data))
      .returning({ id: ziyaratPlaces.id, name: ziyaratPlaces.name })

    if (!deleted) {
      return { success: false as const, error: "Ziyarat landmark not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.ziyarat_place.deleted",
      entityType: "ziyarat_place",
      entityId: deleted.id,
      before: { name: deleted.name },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/ziyarat"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(ziyaratPlaces)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(ziyaratPlaces.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.ziyarat_place.soft_deactivated",
        entityType: "ziyarat_place",
        entityId: parsedId.data,
        after: { isActive: false, reason: "foreign_key_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/ziyarat"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This Ziyarat site is referenced by existing pilgrimage itineraries and cannot be permanently deleted. It has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete Ziyarat place."),
    }
  }
}

export async function deleteZiyaratPoi(id: string) {
  return deleteZiyaratPlace(id)
}

// ==========================================
// AIRLINES & DEPARTURE CITIES ACTIONS
// ==========================================

const hardenedAirlineSchema = airlineSchema.extend({
  logoUrl: safeOptionalHttpUrlSchema,
})

export async function upsertAirline(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedAirlineSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const normalizedIata = validated.iataCode.trim().toUpperCase()
  const clientIp = await resolveAuditClientIp()

  try {
    if (validated.id) {
      const [updated] = await db
        .update(airlines)
        .set({
          name: validated.name,
          iataCode: normalizedIata,
          logoUrl: validated.logoUrl || null,
          isDirectAvailable: validated.isDirectAvailable,
          isConnectingAvailable: validated.isConnectingAvailable,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(airlines.id, validated.id))
        .returning()

      if (!updated) {
        return { success: false as const, error: "Airline not found." }
      }

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.airline.updated",
        entityType: "airline",
        entityId: updated.id,
        after: { name: updated.name, iataCode: updated.iataCode },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/flights"])
      return { success: true as const, data: updated }
    }

    const [inserted] = await db
      .insert(airlines)
      .values({
        name: validated.name,
        iataCode: normalizedIata,
        logoUrl: validated.logoUrl || null,
        isDirectAvailable: validated.isDirectAvailable,
        isConnectingAvailable: validated.isConnectingAvailable,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
      })
      .returning()

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.airline.created",
      entityType: "airline",
      entityId: inserted.id,
      after: { name: inserted.name, iataCode: inserted.iataCode },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/flights"])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: `An airline with IATA code "${normalizedIata}" already exists.`,
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save airline."),
    }
  }
}

export async function toggleAirlineActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid airline ID or active flag.",
    }
  }

  const [updated] = await db
    .update(airlines)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(airlines.id, parsedId.data))
    .returning({ id: airlines.id, isActive: airlines.isActive })

  if (!updated) {
    return { success: false as const, error: "Airline not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.airline.toggled_active",
    entityType: "airline",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/flights"])
  return { success: true as const }
}

export async function deleteAirline(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid airline ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    const [deleted] = await db
      .delete(airlines)
      .where(eq(airlines.id, parsedId.data))
      .returning({ id: airlines.id, name: airlines.name })

    if (!deleted) {
      return { success: false as const, error: "Airline not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.airline.deleted",
      entityType: "airline",
      entityId: deleted.id,
      before: { name: deleted.name },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/flights"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(airlines)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(airlines.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.airline.soft_deactivated",
        entityType: "airline",
        entityId: parsedId.data,
        after: { isActive: false, reason: "foreign_key_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/flights"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This airline is referenced by existing packages or flights and cannot be permanently deleted. It has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete airline."),
    }
  }
}

export async function upsertDepartureCity(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = departureCitySchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const normalizedAirportCode = validated.airportCode.trim().toUpperCase()
  const clientIp = await resolveAuditClientIp()

  try {
    if (validated.id) {
      const [updated] = await db
        .update(departureCities)
        .set({
          cityName: validated.cityName,
          airportCode: normalizedAirportCode,
          airportName: validated.airportName,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(departureCities.id, validated.id))
        .returning()

      if (!updated) {
        return { success: false as const, error: "Departure city not found." }
      }

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.departure_city.updated",
        entityType: "departure_city",
        entityId: updated.id,
        after: { cityName: updated.cityName, airportCode: updated.airportCode },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/flights"])
      return { success: true as const, data: updated }
    }

    const [inserted] = await db
      .insert(departureCities)
      .values({
        cityName: validated.cityName,
        airportCode: normalizedAirportCode,
        airportName: validated.airportName,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
      })
      .returning()

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.departure_city.created",
      entityType: "departure_city",
      entityId: inserted.id,
      after: { cityName: inserted.cityName, airportCode: inserted.airportCode },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/flights"])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: `A departure city with airport code "${normalizedAirportCode}" already exists.`,
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save departure city."),
    }
  }
}

export async function toggleDepartureCityActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid departure city ID or active flag.",
    }
  }

  const [updated] = await db
    .update(departureCities)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(departureCities.id, parsedId.data))
    .returning({ id: departureCities.id, isActive: departureCities.isActive })

  if (!updated) {
    return { success: false as const, error: "Departure city not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.departure_city.toggled_active",
    entityType: "departure_city",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/flights"])
  return { success: true as const }
}

export async function deleteDepartureCity(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid departure city ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    const [deleted] = await db
      .delete(departureCities)
      .where(eq(departureCities.id, parsedId.data))
      .returning({ id: departureCities.id, cityName: departureCities.cityName })

    if (!deleted) {
      return { success: false as const, error: "Departure city not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.departure_city.deleted",
      entityType: "departure_city",
      entityId: deleted.id,
      before: { cityName: deleted.cityName },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/flights"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(departureCities)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(departureCities.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.departure_city.soft_deactivated",
        entityType: "departure_city",
        entityId: parsedId.data,
        after: { isActive: false, reason: "foreign_key_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/flights"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This departure city is referenced by departure batches or pilgrim applications and cannot be permanently deleted. It has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete departure city."),
    }
  }
}

// ==========================================
// HAJJ 2027 INDICATIVE PACKAGES CRUD (`OD-09e`, `T-077`)
// ==========================================

const hajjPackageActionSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2, "Package slug is required.")
    .max(96)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Slug must contain lowercase letters, numbers, and hyphens only."
    ),
  title: z.string().trim().min(2, "Package title is required.").max(200),
  seasonYear: z.number().int().min(2026).max(2035).default(2027),
  maktabTier: z.string().trim().min(1).max(32).default("A"),
  durationDays: z.number().int().min(1).max(90).default(21),
  makkahHotelName: z.string().trim().min(2).max(200),
  makkahDistanceLabel: z.string().trim().min(1).max(120),
  madinahHotelName: z.string().trim().min(2).max(200),
  madinahDistanceLabel: z.string().trim().min(1).max(120),
  aziziyahStayNotes: z.string().trim().max(1000).optional().nullable(),
  indicativeSharingPkr: z.number().int().min(0),
  indicativeQuadPkr: z.number().int().min(0).optional().nullable(),
  indicativeTriplePkr: z.number().int().min(0).optional().nullable(),
  indicativeDoublePkr: z.number().int().min(0).optional().nullable(),
  isIndicative: z.boolean().default(true),
  regulatoryDisclaimer: z
    .string()
    .trim()
    .min(10)
    .max(1000)
    .default(
      "Indicative 2027 package structure — final Maktab tariff & quota subject to Saudi Ministry of Hajj & Umrah and Pakistan MORA announcement."
    ),
  highlights: z.array(z.string().trim().min(1).max(240)).max(20).default([]),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
})

export async function upsertHajjPackage(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hajjPackageActionSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const clientIp = await resolveAuditClientIp()

  try {
    if (validated.id) {
      const [updated] = await db
        .update(hajjPackages)
        .set({
          slug: validated.slug,
          title: validated.title,
          seasonYear: validated.seasonYear,
          maktabTier: validated.maktabTier,
          durationDays: validated.durationDays,
          makkahHotelName: validated.makkahHotelName,
          makkahDistanceLabel: validated.makkahDistanceLabel,
          madinahHotelName: validated.madinahHotelName,
          madinahDistanceLabel: validated.madinahDistanceLabel,
          aziziyahStayNotes: validated.aziziyahStayNotes || null,
          indicativeSharingPkr: validated.indicativeSharingPkr,
          indicativeQuadPkr: validated.indicativeQuadPkr ?? null,
          indicativeTriplePkr: validated.indicativeTriplePkr ?? null,
          indicativeDoublePkr: validated.indicativeDoublePkr ?? null,
          isIndicative: validated.isIndicative,
          regulatoryDisclaimer: validated.regulatoryDisclaimer,
          highlights: validated.highlights,
          isFeatured: validated.isFeatured,
          isActive: validated.isActive,
          sortOrder: validated.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(hajjPackages.id, validated.id))
        .returning()

      if (!updated) {
        return { success: false as const, error: "Hajj package not found." }
      }

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.hajj_package.updated",
        entityType: "hajj_package",
        entityId: updated.id,
        after: {
          slug: updated.slug,
          title: updated.title,
          seasonYear: updated.seasonYear,
          isIndicative: updated.isIndicative,
        },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/groups"])
      return { success: true as const, data: updated }
    }

    const [inserted] = await db
      .insert(hajjPackages)
      .values({
        slug: validated.slug,
        title: validated.title,
        seasonYear: validated.seasonYear,
        maktabTier: validated.maktabTier,
        durationDays: validated.durationDays,
        makkahHotelName: validated.makkahHotelName,
        makkahDistanceLabel: validated.makkahDistanceLabel,
        madinahHotelName: validated.madinahHotelName,
        madinahDistanceLabel: validated.madinahDistanceLabel,
        aziziyahStayNotes: validated.aziziyahStayNotes || null,
        indicativeSharingPkr: validated.indicativeSharingPkr,
        indicativeQuadPkr: validated.indicativeQuadPkr ?? null,
        indicativeTriplePkr: validated.indicativeTriplePkr ?? null,
        indicativeDoublePkr: validated.indicativeDoublePkr ?? null,
        isIndicative: validated.isIndicative,
        regulatoryDisclaimer: validated.regulatoryDisclaimer,
        highlights: validated.highlights,
        isFeatured: validated.isFeatured,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
      })
      .returning()

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.hajj_package.created",
      entityType: "hajj_package",
      entityId: inserted.id,
      after: {
        slug: inserted.slug,
        title: inserted.title,
        seasonYear: inserted.seasonYear,
        isIndicative: inserted.isIndicative,
      },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/groups"])
    return { success: true as const, data: inserted }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: `A Hajj package with slug "${validated.slug}" already exists.`,
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save Hajj package."),
    }
  }
}

export async function toggleHajjPackageActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return {
      success: false as const,
      error: "Invalid Hajj package ID or active flag.",
    }
  }

  const [updated] = await db
    .update(hajjPackages)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(hajjPackages.id, parsedId.data))
    .returning({ id: hajjPackages.id, isActive: hajjPackages.isActive })

  if (!updated) {
    return { success: false as const, error: "Hajj package not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.hajj_package.toggled_active",
    entityType: "hajj_package",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/groups"])
  return { success: true as const }
}

export async function deleteHajjPackage(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid Hajj package ID." }
  }
  const clientIp = await resolveAuditClientIp()

  try {
    const [existingPkg] = await db
      .select({
        id: hajjPackages.id,
        slug: hajjPackages.slug,
        title: hajjPackages.title,
      })
      .from(hajjPackages)
      .where(eq(hajjPackages.id, parsedId.data))
      .limit(1)

    if (!existingPkg) {
      return { success: false as const, error: "Hajj package not found." }
    }

    const [referencedInquiry] = await db
      .select({ id: applications.id })
      .from(applications)
      .where(
        or(
          eq(applications.hajjPackageId, existingPkg.id),
          sql`${applications.hajjInquiryJson} IS NOT NULL AND (
            ${applications.hajjInquiryJson}->>'hajjPackageId' = ${existingPkg.id}
            OR ${applications.hajjInquiryJson}->>'packageSlug' = ${existingPkg.slug}
          )`
        )
      )
      .limit(1)

    if (referencedInquiry) {
      await db
        .update(hajjPackages)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(hajjPackages.id, parsedId.data))

      await recordAuditLog({
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "catalog.hajj_package.soft_deactivated",
        entityType: "hajj_package",
        entityId: parsedId.data,
        after: { isActive: false, reason: "hajj_inquiry_reference" },
        ipAddress: clientIp,
      })

      safeRevalidatePaths(["/admin/groups"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This Hajj package is referenced by existing pre-registration inquiries and has been deactivated instead.",
      }
    }

    await db.delete(hajjPackages).where(eq(hajjPackages.id, parsedId.data))

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "catalog.hajj_package.deleted",
      entityType: "hajj_package",
      entityId: existingPkg.id,
      before: { slug: existingPkg.slug, title: existingPkg.title },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/groups"])
    return { success: true as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      await db
        .update(hajjPackages)
        .set({ isActive: false, updatedAt: new Date() })
        .where(eq(hajjPackages.id, parsedId.data))

      safeRevalidatePaths(["/admin/groups"])
      return {
        success: false as const,
        softDeleted: true,
        error:
          "This Hajj package is referenced by existing records and has been deactivated instead.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to delete Hajj package."),
    }
  }
}

// ==========================================
// CATALOG SORT ORDER REORDERING (`T-091`)
// ==========================================

const reorderCatalogEntitiesSchema = z.object({
  entityType: z.enum([
    "hotels",
    "vehicles",
    "transport_sectors",
    "ziyarat_places",
    "airlines",
    "departure_cities",
    "hajj_packages",
  ]),
  orderedIds: z.array(z.string().uuid()).min(1).max(250),
})

export async function reorderCatalogEntities(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = reorderCatalogEntitiesSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const { entityType, orderedIds } = parsed.data
  const now = new Date()

  await withTransaction(async (tx) => {
    for (let index = 0; index < orderedIds.length; index++) {
      const targetId = orderedIds[index]!
      if (entityType === "hotels") {
        await tx
          .update(hotels)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(hotels.id, targetId))
      } else if (entityType === "vehicles") {
        await tx
          .update(vehicles)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(vehicles.id, targetId))
      } else if (entityType === "transport_sectors") {
        await tx
          .update(transportSectors)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(transportSectors.id, targetId))
      } else if (entityType === "ziyarat_places") {
        await tx
          .update(ziyaratPlaces)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(ziyaratPlaces.id, targetId))
      } else if (entityType === "airlines") {
        await tx
          .update(airlines)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(airlines.id, targetId))
      } else if (entityType === "departure_cities") {
        await tx
          .update(departureCities)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(departureCities.id, targetId))
      } else if (entityType === "hajj_packages") {
        await tx
          .update(hajjPackages)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(hajjPackages.id, targetId))
      }
    }
  })

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "catalog.entities.reordered",
    entityType,
    after: { count: orderedIds.length },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths(["/admin/catalog"])
  return { success: true as const }
}

const swapCatalogEntityOrderSchema = z
  .object({
    entity: z.enum([
      "airlines",
      "departureCities",
      "hotels",
      "vehicles",
      "transportSectors",
      "ziyaratPlaces",
    ]),
    firstId: z.string().uuid("Invalid first entity ID."),
    secondId: z.string().uuid("Invalid second entity ID."),
  })
  .refine((data) => data.firstId !== data.secondId, {
    message: "Cannot swap an item with itself.",
    path: ["secondId"],
  })

type SwapCatalogEntityName = z.infer<
  typeof swapCatalogEntityOrderSchema
>["entity"]

interface SwapEntityRowSnapshot {
  id: string
  sortOrder: number
  tieKey: string
}

async function selectSwapEntityPair(
  tx: TransactionClient,
  entity: SwapCatalogEntityName,
  firstId: string,
  secondId: string
): Promise<SwapEntityRowSnapshot[]> {
  const ids = [firstId, secondId]
  switch (entity) {
    case "airlines":
      return tx
        .select({
          id: airlines.id,
          sortOrder: airlines.sortOrder,
          tieKey: airlines.name,
        })
        .from(airlines)
        .where(inArray(airlines.id, ids))
    case "departureCities":
      return tx
        .select({
          id: departureCities.id,
          sortOrder: departureCities.sortOrder,
          tieKey: departureCities.cityName,
        })
        .from(departureCities)
        .where(inArray(departureCities.id, ids))
    case "hotels":
      return tx
        .select({
          id: hotels.id,
          sortOrder: hotels.sortOrder,
          tieKey: hotels.name,
        })
        .from(hotels)
        .where(inArray(hotels.id, ids))
    case "vehicles":
      return tx
        .select({
          id: vehicles.id,
          sortOrder: vehicles.sortOrder,
          tieKey: vehicles.name,
        })
        .from(vehicles)
        .where(inArray(vehicles.id, ids))
    case "transportSectors":
      return tx
        .select({
          id: transportSectors.id,
          sortOrder: transportSectors.sortOrder,
          tieKey: transportSectors.code,
        })
        .from(transportSectors)
        .where(inArray(transportSectors.id, ids))
    case "ziyaratPlaces":
      return tx
        .select({
          id: ziyaratPlaces.id,
          sortOrder: ziyaratPlaces.sortOrder,
          tieKey: ziyaratPlaces.name,
        })
        .from(ziyaratPlaces)
        .where(inArray(ziyaratPlaces.id, ids))
  }
}

async function updateSwappedEntitySortOrder(
  tx: TransactionClient,
  entity: SwapCatalogEntityName,
  rowId: string,
  sortOrder: number,
  now: Date
): Promise<void> {
  switch (entity) {
    case "airlines":
      await tx
        .update(airlines)
        .set({ sortOrder, updatedAt: now })
        .where(eq(airlines.id, rowId))
      return
    case "departureCities":
      await tx
        .update(departureCities)
        .set({ sortOrder, updatedAt: now })
        .where(eq(departureCities.id, rowId))
      return
    case "hotels":
      await tx
        .update(hotels)
        .set({ sortOrder, updatedAt: now })
        .where(eq(hotels.id, rowId))
      return
    case "vehicles":
      await tx
        .update(vehicles)
        .set({ sortOrder, updatedAt: now })
        .where(eq(vehicles.id, rowId))
      return
    case "transportSectors":
      await tx
        .update(transportSectors)
        .set({ sortOrder, updatedAt: now })
        .where(eq(transportSectors.id, rowId))
      return
    case "ziyaratPlaces":
      await tx
        .update(ziyaratPlaces)
        .set({ sortOrder, updatedAt: now })
        .where(eq(ziyaratPlaces.id, rowId))
      return
  }
}

export async function swapCatalogEntityOrderAction(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = swapCatalogEntityOrderSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }

  const { entity, firstId, secondId } = parsed.data
  const clientIp = await resolveAuditClientIp()
  const now = new Date()

  try {
    const outcome = await withTransaction(async (tx) => {
      const rows = await selectSwapEntityPair(tx, entity, firstId, secondId)
      const firstRow = rows.find((row) => row.id === firstId)
      const secondRow = rows.find((row) => row.id === secondId)

      if (!firstRow || !secondRow) {
        return { found: false as const }
      }

      let nextFirstOrder = secondRow.sortOrder
      let nextSecondOrder = firstRow.sortOrder

      if (firstRow.sortOrder === secondRow.sortOrder) {
        const baseOrder = firstRow.sortOrder
        const cmp = firstRow.tieKey.localeCompare(secondRow.tieKey, "en", {
          sensitivity: "base",
        })
        const firstCurrentlyBeforeSecond =
          cmp < 0 || (cmp === 0 && firstRow.id < secondRow.id)
        if (firstCurrentlyBeforeSecond) {
          nextFirstOrder = baseOrder + 1
          nextSecondOrder = baseOrder
        } else {
          nextFirstOrder = baseOrder
          nextSecondOrder = baseOrder + 1
        }
      }

      await updateSwappedEntitySortOrder(
        tx,
        entity,
        firstId,
        nextFirstOrder,
        now
      )
      await updateSwappedEntitySortOrder(
        tx,
        entity,
        secondId,
        nextSecondOrder,
        now
      )

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "catalog.entity.order_swapped",
          entityType: entity,
          entityId: firstId,
          before: {
            firstId,
            firstSortOrder: firstRow.sortOrder,
            secondId,
            secondSortOrder: secondRow.sortOrder,
          },
          after: {
            firstId,
            firstSortOrder: nextFirstOrder,
            secondId,
            secondSortOrder: nextSecondOrder,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return {
        found: true as const,
        firstId,
        firstSortOrder: nextFirstOrder,
        secondId,
        secondSortOrder: nextSecondOrder,
      }
    })

    if (!outcome.found) {
      return {
        success: false as const,
        error: "One or both catalog records were not found.",
      }
    }

    if (
      entity === "hotels" ||
      entity === "airlines" ||
      entity === "departureCities"
    ) {
      invalidateFlightMatrixCache()
    }

    safeRevalidatePaths(
      entity === "hotels"
        ? ["/admin/catalog", "/admin/hotels", "/hotels"]
        : ["/admin/catalog"]
    )

    return {
      success: true as const,
      data: {
        entity,
        firstId: outcome.firstId,
        firstSortOrder: outcome.firstSortOrder,
        secondId: outcome.secondId,
        secondSortOrder: outcome.secondSortOrder,
      },
    }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(
        err,
        "Failed to swap catalog entity sort order."
      ),
    }
  }
}

// ==========================================
// VISA PRICING & FOREX ACTIONS (`T-076`)
// ==========================================

const updateVisaRateSchema = z
  .object({
    id: z.string().uuid().optional(),
    tier: z.enum(["short_term", "long_term"]).optional(),
    maxDays: z.number().int().min(1).max(365).optional(),
    pricePkr: z.number().int().min(0).max(200_000),
    priceSar: z.number().int().min(0).max(2500).optional(),
    withoutMasarPriceSar: z.number().int().min(0).max(2500).optional(),
    withMasar10DaysSar: z.number().int().min(0).max(2500).optional(),
    withMasar15DaysSar: z.number().int().min(0).max(2500).optional(),
    withMasar21DaysSar: z.number().int().min(0).max(2500).optional(),
    withMasar28DaysSar: z.number().int().min(0).max(2500).optional(),
    label: z.string().trim().min(1).max(160).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .refine((val) => Boolean(val.id || val.tier), {
    message: "Either visa rate ID or visa tier is required.",
  })

export async function updateVisaRate(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = updateVisaRateSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const clientIp = await resolveAuditClientIp()
  const now = new Date()

  try {
    const result = await withTransaction(async (tx) => {
      const directSupplierId = await ensureDirectAdhocSupplierId(tx)

      let resolvedTier: "short_term" | "long_term" =
        validated.tier ?? "short_term"
      if (!validated.tier && validated.id) {
        const [existingById] = await tx
          .select({ durationBand: visaRateCards.durationBand })
          .from(visaRateCards)
          .where(eq(visaRateCards.id, validated.id))
          .limit(1)
        if (existingById?.durationBand === "long_term_90d") {
          resolvedTier = "long_term"
        }
      }

      const resolvedMaxDays =
        validated.maxDays ?? (resolvedTier === "short_term" ? 30 : 90)
      const resolvedLabel =
        validated.label ||
        (resolvedTier === "short_term"
          ? `Standard Umrah Visa (Up to ${resolvedMaxDays} Days)`
          : `Extended Stay Umrah / Tourist Visa (${resolvedMaxDays} Days)`)

      if (resolvedTier === "long_term") {
        const baseSar = validated.priceSar ?? 750
        const primaryCard = await upsertDirectVisaRateCardTx(tx, {
          supplierId: directSupplierId,
          vendorRateRef: "direct:visa:long_term_90d",
          durationBand: "long_term_90d",
          adultPayableSar: baseSar,
          retailStandalonePkr: validated.pricePkr,
          now,
        })

        await recordAuditLog(
          {
            actorId: adminSession.user.id,
            actorRole: adminSession.user.role,
            action: "catalog.visa_rate.upserted",
            entityType: "visa_rate_card",
            entityId: primaryCard.id,
            after: {
              tier: "long_term",
              durationBand: "long_term_90d",
              pricePkr: validated.pricePkr,
              adultPayableSar: baseSar,
            },
            ipAddress: clientIp,
          },
          tx
        )

        return {
          id: primaryCard.id,
          tier: "long_term" as const,
          label: resolvedLabel,
          maxDays: resolvedMaxDays,
          pricePkr: validated.pricePkr,
          priceSar: baseSar,
          withoutMasarPriceSar: baseSar,
          withMasar10DaysSar: baseSar,
          withMasar15DaysSar: baseSar,
          withMasar21DaysSar: baseSar,
          withMasar28DaysSar: baseSar,
          notes: validated.notes ?? null,
          updatedAt: primaryCard.updatedAt,
        }
      }

      const baseSar =
        validated.withoutMasarPriceSar ?? validated.priceSar ?? 470
      const primaryCard = await upsertDirectVisaRateCardTx(tx, {
        supplierId: directSupplierId,
        vendorRateRef: "direct:visa:short_term_30d",
        durationBand: "short_term_30d",
        adultPayableSar: baseSar,
        retailStandalonePkr: validated.pricePkr,
        now,
      })

      const masarEntries: Array<{
        band: VisaDurationBand
        ref: string
        sar: number | undefined
      }> = [
        {
          band: "masar_10d",
          ref: "direct:visa:masar_10d",
          sar: validated.withMasar10DaysSar,
        },
        {
          band: "masar_15d",
          ref: "direct:visa:masar_15d",
          sar: validated.withMasar15DaysSar,
        },
        {
          band: "masar_21d",
          ref: "direct:visa:masar_21d",
          sar: validated.withMasar21DaysSar,
        },
        {
          band: "masar_28d",
          ref: "direct:visa:masar_28d",
          sar: validated.withMasar28DaysSar,
        },
      ]

      for (const entry of masarEntries) {
        if (entry.sar !== undefined) {
          await upsertDirectVisaRateCardTx(tx, {
            supplierId: directSupplierId,
            vendorRateRef: entry.ref,
            durationBand: entry.band,
            adultPayableSar: entry.sar,
            retailStandalonePkr: null,
            now,
          })
        }
      }

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "catalog.visa_rate.upserted",
          entityType: "visa_rate_card",
          entityId: primaryCard.id,
          after: {
            tier: "short_term",
            durationBand: "short_term_30d",
            pricePkr: validated.pricePkr,
            adultPayableSar: baseSar,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return {
        id: primaryCard.id,
        tier: "short_term" as const,
        label: resolvedLabel,
        maxDays: resolvedMaxDays,
        pricePkr: validated.pricePkr,
        priceSar: baseSar,
        withoutMasarPriceSar: baseSar,
        withMasar10DaysSar: validated.withMasar10DaysSar ?? null,
        withMasar15DaysSar: validated.withMasar15DaysSar ?? null,
        withMasar21DaysSar: validated.withMasar21DaysSar ?? null,
        withMasar28DaysSar: validated.withMasar28DaysSar ?? null,
        notes: validated.notes ?? null,
        updatedAt: primaryCard.updatedAt,
      }
    })

    safeRevalidatePaths(["/admin/visa", "/admin/desk", "/admin/inventory"])
    return { success: true as const, data: result }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to update visa rate card."),
    }
  }
}

const updateSarToPkrSchema = z.object({
  sarToPkrRate: z
    .number()
    .positive("SAR to PKR exchange rate must be positive.")
    .max(10000),
})

export async function updateSarToPkrRate(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const normalizedInput =
    typeof rawInput === "number" ? { sarToPkrRate: rawInput } : rawInput
  const parsed = updateSarToPkrSchema.safeParse(normalizedInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }

  const roundedRate = Math.round(parsed.data.sarToPkrRate * 10000) / 10000
  const [before] = await db
    .select({ sarToPkrRate: agencySettings.sarToPkrRate })
    .from(agencySettings)
    .where(eq(agencySettings.id, "default"))
    .limit(1)

  const [upserted] = await db
    .insert(agencySettings)
    .values({
      id: "default",
      sarToPkrRate: roundedRate,
      updatedByUserId: adminSession.user.id,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: agencySettings.id,
      set: {
        sarToPkrRate: roundedRate,
        updatedByUserId: adminSession.user.id,
        updatedAt: new Date(),
      },
    })
    .returning()

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "settings.forex_rate.updated",
    entityType: "agency_settings",
    entityId: "default",
    before: before ? { sarToPkrRate: before.sarToPkrRate } : null,
    after: { sarToPkrRate: upserted.sarToPkrRate },
    ipAddress: await resolveAuditClientIp(),
  })

  safeRevalidatePaths([
    "/admin/visa",
    "/admin/desk",
    "/admin/inventory",
    "/admin/sync",
  ])
  return { success: true as const, data: upserted }
}

// ==========================================
// AGENCY SETTINGS & GOVERNANCE ACTIONS (`OD-10`, `T-077`)
// ==========================================

const agencySettingsActionSchema = z.object({
  agencyName: z.string().trim().min(2, "Agency name is required.").max(160),
  legalEntityName: z
    .string()
    .trim()
    .min(2, "Legal entity name must be at least 2 characters.")
    .max(200)
    .optional(),
  tagline: z.string().trim().min(2, "Tagline is required.").max(240),
  primaryWhatsapp: z
    .string()
    .trim()
    .min(7, "Primary WhatsApp phone is required.")
    .max(32),
  secondaryPhone: z
    .string()
    .trim()
    .max(32)
    .optional()
    .nullable()
    .or(z.literal("")),
  supportEmail: z
    .string()
    .trim()
    .email("Valid support email is required.")
    .max(255),
  officeAddress: z
    .string()
    .trim()
    .min(5, "Office address is required.")
    .max(400),
  mapsEmbedUrl: safeOptionalHttpUrlSchema.or(z.literal("")),
  facebookUrl: safeOptionalHttpUrlSchema.or(z.literal("")),
  instagramUrl: safeOptionalHttpUrlSchema.or(z.literal("")),
  youtubeUrl: safeOptionalHttpUrlSchema.or(z.literal("")),
  tiktokUrl: safeOptionalHttpUrlSchema.or(z.literal("")),
  workingHours: z.string().trim().min(3).max(200),
  slaOverdueHours: z.number().int().min(1).max(168),
  sarToPkrRate: z.number().positive().max(10000).default(75),
  dtsLicense: z.string().trim().max(64).optional().nullable().or(z.literal("")),
  moraLicense: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .or(z.literal("")),
  iataCode: z.string().trim().max(32).optional().nullable().or(z.literal("")),
  ntnNumber: z.string().trim().max(64).optional().nullable().or(z.literal("")),
  bankName: z.string().trim().max(160).optional().nullable().or(z.literal("")),
  accountTitle: z
    .string()
    .trim()
    .max(160)
    .optional()
    .nullable()
    .or(z.literal("")),
  officialIban: z
    .string()
    .trim()
    .max(64)
    .refine(
      (val) => {
        if (!val) return true
        const compact = val.replace(/\s+/g, "").toUpperCase()
        return /^[A-Z]{2}[0-9A-Z]{13,32}$/.test(compact)
      },
      {
        message:
          "Official IBAN must follow standard ISO format (e.g. PK36MEZN0000000123456789).",
      }
    )
    .optional()
    .nullable()
    .or(z.literal("")),
  ibanVerified: z.boolean().optional(),
})

export async function updateAgencySettings(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = agencySettingsActionSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const clientIp = await resolveAuditClientIp()

  const [before] = await db
    .select()
    .from(agencySettings)
    .where(eq(agencySettings.id, "default"))
    .limit(1)

  const normalizedIban = validated.officialIban
    ? validated.officialIban.replace(/\s+/g, "").toUpperCase()
    : validated.officialIban === ""
      ? null
      : (before?.officialIban ?? null)

  const resolvedIbanVerified = normalizedIban
    ? (validated.ibanVerified ?? before?.ibanVerified ?? false)
    : false

  const payload = {
    agencyName: validated.agencyName,
    legalEntityName:
      validated.legalEntityName?.trim() ||
      before?.legalEntityName ||
      validated.agencyName,
    tagline: validated.tagline,
    primaryWhatsapp: validated.primaryWhatsapp,
    secondaryPhone:
      validated.secondaryPhone !== undefined
        ? validated.secondaryPhone || null
        : (before?.secondaryPhone ?? null),
    supportEmail: validated.supportEmail,
    officeAddress: validated.officeAddress,
    mapsEmbedUrl:
      validated.mapsEmbedUrl !== undefined
        ? validated.mapsEmbedUrl || null
        : (before?.mapsEmbedUrl ?? null),
    facebookUrl:
      validated.facebookUrl !== undefined
        ? validated.facebookUrl || null
        : (before?.facebookUrl ?? null),
    instagramUrl:
      validated.instagramUrl !== undefined
        ? validated.instagramUrl || null
        : (before?.instagramUrl ?? null),
    youtubeUrl:
      validated.youtubeUrl !== undefined
        ? validated.youtubeUrl || null
        : (before?.youtubeUrl ?? null),
    tiktokUrl:
      validated.tiktokUrl !== undefined
        ? validated.tiktokUrl || null
        : (before?.tiktokUrl ?? null),
    workingHours: validated.workingHours,
    slaOverdueHours: validated.slaOverdueHours,
    sarToPkrRate: Math.round(validated.sarToPkrRate * 10000) / 10000,
    dtsLicense:
      validated.dtsLicense !== undefined
        ? validated.dtsLicense || null
        : (before?.dtsLicense ?? null),
    moraLicense:
      validated.moraLicense !== undefined
        ? validated.moraLicense || null
        : (before?.moraLicense ?? null),
    iataCode:
      validated.iataCode !== undefined
        ? validated.iataCode?.toUpperCase() || null
        : (before?.iataCode ?? null),
    ntnNumber:
      validated.ntnNumber !== undefined
        ? validated.ntnNumber || null
        : (before?.ntnNumber ?? null),
    bankName:
      validated.bankName !== undefined
        ? validated.bankName || null
        : (before?.bankName ?? null),
    accountTitle:
      validated.accountTitle !== undefined
        ? validated.accountTitle || null
        : (before?.accountTitle ?? validated.agencyName),
    officialIban: normalizedIban,
    ibanVerified: resolvedIbanVerified,
    updatedByUserId: adminSession.user.id,
    updatedAt: new Date(),
  }

  const [upserted] = await db
    .insert(agencySettings)
    .values({
      id: "default",
      ...payload,
    })
    .onConflictDoUpdate({
      target: agencySettings.id,
      set: payload,
    })
    .returning()

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "settings.agency.updated",
    entityType: "agency_settings",
    entityId: "default",
    before: before
      ? {
          agencyName: before.agencyName,
          primaryWhatsapp: before.primaryWhatsapp,
          sarToPkrRate: before.sarToPkrRate,
          ibanVerified: before.ibanVerified,
        }
      : null,
    after: {
      agencyName: upserted.agencyName,
      legalEntityName: upserted.legalEntityName,
      primaryWhatsapp: upserted.primaryWhatsapp,
      sarToPkrRate: upserted.sarToPkrRate,
      dtsLicense: upserted.dtsLicense,
      moraLicense: upserted.moraLicense,
      ibanVerified: upserted.ibanVerified,
    },
    ipAddress: clientIp,
  })

  safeRevalidatePaths([
    "/privacy",
    "/terms",
    "/refund-policy",
    "/admin",
    "/admin/inventory",
    "/admin/sync",
    "/admin/desk",
  ])
  return { success: true as const, data: upserted }
}

// ==========================================
// SETTINGS HUB CONFIG HEALTH & B2B SUPPLIERS (`T-075`, `T-077`, `OD-12`)
// ==========================================

export async function getSystemConfigHealthAction(): Promise<{
  success: true
  data: ConfigHealthSnapshot
}> {
  await requireSuperAdmin()
  const [[vendorRow], [settingsRow], syncControlPlane] = await Promise.all([
    db
      .select({ value: count() })
      .from(suppliers)
      .where(
        and(eq(suppliers.isActive, true), ne(suppliers.vendorAdapter, "manual"))
      ),
    db
      .select({ ibanVerified: agencySettings.ibanVerified })
      .from(agencySettings)
      .where(eq(agencySettings.id, "default"))
      .limit(1),
    loadStudioSyncControlPlaneInternal(),
  ])

  const snapshot = evaluateSystemConfigHealth(process.env, {
    activeVendorAdaptersCount: Number(vendorRow?.value ?? 0),
    ibanVerified: settingsRow?.ibanVerified ?? false,
    vendorSyncGlobalEnabled: syncControlPlane.settings.globalEnabled,
    vendorSyncAlertCount: syncControlPlane.activeAlerts.length,
    vendorSyncLatestRunAt: syncControlPlane.recentRuns[0]?.startedAt ?? null,
    vendorSyncWindowStartPkt: syncControlPlane.settings.windowStartPkt,
    vendorSyncWindowEndPkt: syncControlPlane.settings.windowEndPkt,
    vendorSyncCadenceMinutes: syncControlPlane.settings.cadenceMinutes,
  })
  return { success: true as const, data: snapshot }
}

export async function upsertSupplier(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = supplierSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }

  const validated = parsed.data
  const rawRecord =
    rawInput && typeof rawInput === "object" && !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {}
  const hasExplicitPackageCommission =
    rawRecord.commissionDeductionPkr !== undefined ||
    rawRecord.upskyCommissionDeductionPkr !== undefined
  const registryEntry =
    validated.vendorAdapter !== "manual"
      ? VENDOR_BY_ADAPTER[validated.vendorAdapter]
      : undefined
  const adapterSupportsCommission = supportsSupplierCommission(
    validated.vendorAdapter
  )
  const adapterSupportsTicketCommission = supportsSupplierTicketCommission(
    validated.vendorAdapter
  )
  const normalizedWhatsapp = validated.whatsappNumber?.trim()
    ? parsePhoneE164(validated.whatsappNumber).e164 || null
    : null
  const normalizedPhone = validated.phone?.trim()
    ? parsePhoneE164(validated.phone).e164 || null
    : null
  const clientIp = await resolveAuditClientIp()
  const now = new Date()

  try {
    const basePayload = {
      name: validated.name,
      slug: validated.slug,
      codePrefix: validated.codePrefix,
      vendorAdapter: validated.vendorAdapter,
      umrahMarkupMode: validated.umrahMarkupMode,
      umrahMarkupValue: validated.umrahMarkupValue,
      ticketMarkupMode: validated.ticketMarkupMode,
      ticketMarkupValue: validated.ticketMarkupValue,
      autoUpdatePublishedOnSync: validated.autoUpdatePublishedOnSync,
      contactPerson: validated.contactPerson?.trim() || null,
      whatsappNumber: normalizedWhatsapp,
      phone: normalizedPhone,
      notes: validated.notes?.trim() || null,
      isActive: validated.isActive,
      updatedAt: now,
    }

    const txOutcome = await withTransaction(async (tx) => {
      if (validated.id) {
        const [beforeSupplier] = await tx
          .select()
          .from(suppliers)
          .where(eq(suppliers.id, validated.id))
          .limit(1)

        if (!beforeSupplier) {
          return { notFound: true as const }
        }

        const adapterChanged =
          beforeSupplier.vendorAdapter !== validated.vendorAdapter
        const supportsCommission = adapterChanged
          ? adapterSupportsCommission
          : beforeSupplier.supportsCommissionDeduction === true ||
            adapterSupportsCommission
        const resolvedPackageCommission = supportsCommission
          ? hasExplicitPackageCommission
            ? validated.commissionDeductionPkr
            : (beforeSupplier.commissionDeductionPkr ??
              registryEntry?.defaultCommissionDeductionPkr ??
              0)
          : 0
        const resolvedTicketUmrahCommission = adapterSupportsTicketCommission
          ? (validated.ticketUmrahCommissionDeductionPkr ??
            beforeSupplier.ticketUmrahCommissionDeductionPkr ??
            registryEntry?.defaultTicketUmrahCommissionDeductionPkr ??
            0)
          : 0
        const resolvedTicketOtherCommission = adapterSupportsTicketCommission
          ? (validated.ticketOtherCommissionDeductionPkr ??
            beforeSupplier.ticketOtherCommissionDeductionPkr ??
            registryEntry?.defaultTicketOtherCommissionDeductionPkr ??
            0)
          : 0

        const [updated] = await tx
          .update(suppliers)
          .set({
            ...basePayload,
            supportsCommissionDeduction: supportsCommission,
            commissionDeductionPkr: resolvedPackageCommission,
            ticketUmrahCommissionDeductionPkr: resolvedTicketUmrahCommission,
            ticketOtherCommissionDeductionPkr: resolvedTicketOtherCommission,
          })
          .where(eq(suppliers.id, validated.id))
          .returning()

        if (!updated) {
          return { notFound: true as const }
        }

        const umrahRuleChanged =
          beforeSupplier.umrahMarkupMode !== updated.umrahMarkupMode ||
          beforeSupplier.umrahMarkupValue !== updated.umrahMarkupValue
        const ticketRuleChanged =
          beforeSupplier.ticketMarkupMode !== updated.ticketMarkupMode ||
          beforeSupplier.ticketMarkupValue !== updated.ticketMarkupValue
        const prevCommission = beforeSupplier.commissionDeductionPkr ?? 0
        const nextCommission = updated.commissionDeductionPkr ?? 0
        const commissionDelta = supportsCommission
          ? nextCommission - prevCommission
          : 0
        const commissionChanged = prevCommission !== nextCommission
        const prevTicketUmrahCommission =
          beforeSupplier.ticketUmrahCommissionDeductionPkr ?? 0
        const nextTicketUmrahCommission =
          updated.ticketUmrahCommissionDeductionPkr ?? 0
        const prevTicketOtherCommission =
          beforeSupplier.ticketOtherCommissionDeductionPkr ?? 0
        const nextTicketOtherCommission =
          updated.ticketOtherCommissionDeductionPkr ?? 0
        const ticketUmrahCommissionDelta = adapterSupportsTicketCommission
          ? nextTicketUmrahCommission - prevTicketUmrahCommission
          : 0
        const ticketOtherCommissionDelta = adapterSupportsTicketCommission
          ? nextTicketOtherCommission - prevTicketOtherCommission
          : 0
        const ticketCommissionChanged =
          prevTicketUmrahCommission !== nextTicketUmrahCommission ||
          prevTicketOtherCommission !== nextTicketOtherCommission

        const recalcStats =
          umrahRuleChanged ||
          ticketRuleChanged ||
          commissionChanged ||
          ticketCommissionChanged
            ? await recalculateSupplierInventoryTx(tx, {
                supplierId: updated.id,
                vendorAdapter: updated.vendorAdapter,
                umrahMarkupMode: updated.umrahMarkupMode,
                umrahMarkupValue: updated.umrahMarkupValue,
                ticketMarkupMode: updated.ticketMarkupMode,
                ticketMarkupValue: updated.ticketMarkupValue,
                commissionDelta,
                ticketUmrahCommissionDelta,
                ticketOtherCommissionDelta,
                supportsCommissionDeduction: supportsCommission,
                supportsTicketCommissionDeduction:
                  adapterSupportsTicketCommission,
                recalcPackages: umrahRuleChanged || commissionDelta !== 0,
                recalcTickets:
                  ticketRuleChanged ||
                  ticketUmrahCommissionDelta !== 0 ||
                  ticketOtherCommissionDelta !== 0,
                overwriteCustomMarkups: false,
                now,
              })
            : {
                updatedPackagesCount: 0,
                updatedTicketsCount: 0,
                skippedCustomPackagesCount: 0,
                skippedCustomTicketsCount: 0,
              }

        const isActiveChanged = beforeSupplier.isActive !== updated.isActive
        if (isActiveChanged) {
          await bumpInventoryRevisionTx(tx)
        }

        await recordAuditLog(
          {
            actorId: adminSession.user.id,
            actorRole: adminSession.user.role,
            action: "supplier.updated",
            entityType: "supplier",
            entityId: updated.id,
            before: {
              name: beforeSupplier.name,
              slug: beforeSupplier.slug,
              vendorAdapter: beforeSupplier.vendorAdapter,
              umrahMarkupMode: beforeSupplier.umrahMarkupMode,
              umrahMarkupValue: beforeSupplier.umrahMarkupValue,
              ticketMarkupMode: beforeSupplier.ticketMarkupMode,
              ticketMarkupValue: beforeSupplier.ticketMarkupValue,
              commissionDeductionPkr: prevCommission,
              ticketUmrahCommissionDeductionPkr: prevTicketUmrahCommission,
              ticketOtherCommissionDeductionPkr: prevTicketOtherCommission,
              isActive: beforeSupplier.isActive,
            },
            after: {
              name: updated.name,
              slug: updated.slug,
              vendorAdapter: updated.vendorAdapter,
              umrahMarkupMode: updated.umrahMarkupMode,
              umrahMarkupValue: updated.umrahMarkupValue,
              ticketMarkupMode: updated.ticketMarkupMode,
              ticketMarkupValue: updated.ticketMarkupValue,
              commissionDeductionPkr: nextCommission,
              ticketUmrahCommissionDeductionPkr: nextTicketUmrahCommission,
              ticketOtherCommissionDeductionPkr: nextTicketOtherCommission,
              isActive: updated.isActive,
              ...recalcStats,
            },
            ipAddress: clientIp,
          },
          tx
        )

        return { notFound: false as const, saved: updated, isActiveChanged }
      }

      const insertAutoPublishPackages =
        validated.autoPublishPackages ??
        registryEntry?.defaultAutoPublishPackages ??
        true
      const insertAutoPublishTickets =
        validated.autoPublishTickets ??
        registryEntry?.defaultAutoPublishTickets ??
        true
      const insertPayload = {
        ...basePayload,
        supplierTier: registryEntry?.supplierTier ?? "direct",
        priorityRank: registryEntry?.priorityRank ?? 100,
        defaultPriceBasis: registryEntry?.defaultPriceBasis ?? "b2b_net",
        supportsCommissionDeduction: adapterSupportsCommission,
        seatFulfillmentMode:
          validated.seatFulfillmentMode ??
          registryEntry?.seatFulfillmentMode ??
          "held_allotment",
        bankSettlementReady:
          validated.bankSettlementReady ??
          registryEntry?.bankSettlementReady ??
          true,
        holdPolicySummary:
          validated.holdPolicySummary !== undefined
            ? validated.holdPolicySummary?.trim() || null
            : (registryEntry?.holdPolicySummary ?? null),
        requiresPortal2fa:
          validated.requiresPortal2fa ??
          registryEntry?.requiresPortal2fa ??
          false,
        autoPublishPackages: insertAutoPublishPackages,
        autoPublishTickets: insertAutoPublishTickets,
        autoPublishNewItems:
          insertAutoPublishPackages && insertAutoPublishTickets,
        commissionDeductionPkr: adapterSupportsCommission
          ? hasExplicitPackageCommission
            ? validated.commissionDeductionPkr
            : (registryEntry?.defaultCommissionDeductionPkr ?? 0)
          : 0,
        ticketUmrahCommissionDeductionPkr: adapterSupportsTicketCommission
          ? (validated.ticketUmrahCommissionDeductionPkr ??
            registryEntry?.defaultTicketUmrahCommissionDeductionPkr ??
            0)
          : 0,
        ticketOtherCommissionDeductionPkr: adapterSupportsTicketCommission
          ? (validated.ticketOtherCommissionDeductionPkr ??
            registryEntry?.defaultTicketOtherCommissionDeductionPkr ??
            0)
          : 0,
      }

      const [inserted] = await tx
        .insert(suppliers)
        .values(insertPayload)
        .returning()
      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "supplier.created",
          entityType: "supplier",
          entityId: inserted.id,
          after: {
            name: inserted.name,
            slug: inserted.slug,
            vendorAdapter: inserted.vendorAdapter,
            umrahMarkupMode: inserted.umrahMarkupMode,
            umrahMarkupValue: inserted.umrahMarkupValue,
            ticketMarkupMode: inserted.ticketMarkupMode,
            ticketMarkupValue: inserted.ticketMarkupValue,
            commissionDeductionPkr: inserted.commissionDeductionPkr,
            ticketUmrahCommissionDeductionPkr:
              inserted.ticketUmrahCommissionDeductionPkr,
            ticketOtherCommissionDeductionPkr:
              inserted.ticketOtherCommissionDeductionPkr,
            isActive: inserted.isActive,
          },
          ipAddress: clientIp,
        },
        tx
      )
      return { notFound: false as const, saved: inserted, isActiveChanged: false }
    })

    if (txOutcome.notFound) {
      return { success: false as const, error: "Supplier record not found." }
    }

    invalidateFlightMatrixCache()
    if (txOutcome.isActiveChanged) {
      revalidateInventorySeoPaths({
        packagesMutated: true,
        ticketsMutated: true,
        hotelsMutated: false,
      })
    }
    safeRevalidatePaths([
      "/admin/catalog",
      "/admin/inventory",
      "/admin/sync",
      "/admin/settings",
    ])
    return {
      success: true as const,
      supplier: txOutcome.saved,
      data: txOutcome.saved,
    }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: `A supplier with slug "${validated.slug}" already exists.`,
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to save supplier."),
    }
  }
}

async function softDeactivateSupplier(params: {
  supplierId: string
  actorId: string
  actorRole: string
  ipAddress: string | null
  afterMeta?: Record<string, unknown>
}) {
  await withTransaction(async (tx) => {
    await tx
      .update(suppliers)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(suppliers.id, params.supplierId))

    await bumpInventoryRevisionTx(tx)

    await recordAuditLog(
      {
        actorId: params.actorId,
        actorRole: params.actorRole,
        action: "supplier.deactivated",
        entityType: "supplier",
        entityId: params.supplierId,
        after: { isActive: false, ...(params.afterMeta ?? {}) },
        ipAddress: params.ipAddress,
      },
      tx
    )
  })

  invalidateFlightMatrixCache()
  revalidateInventorySeoPaths({
    packagesMutated: true,
    ticketsMutated: true,
    hotelsMutated: false,
  })
  safeRevalidatePaths([
    "/admin/catalog",
    "/admin/inventory",
    "/admin/sync",
    "/admin/settings",
  ])
  return {
    success: false as const,
    softDeleted: true as const,
    error:
      "This supplier is referenced by existing inventory and was deactivated instead.",
  }
}

export async function deleteSupplier(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return {
      success: false as const,
      softDeleted: false as const,
      error: "Invalid supplier ID.",
    }
  }

  const clientIp = await resolveAuditClientIp()
  try {
    const [
      [vsiRef],
      [fgRef],
      [optRef],
      [hrcRef],
      [vrcRef],
      [trcRef],
      [tktRef],
      [appRef],
    ] = await Promise.all([
      db
        .select({ value: count() })
        .from(vendorSyncItems)
        .where(eq(vendorSyncItems.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(umrahFlightGroups)
        .where(eq(umrahFlightGroups.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(umrahPackageOptions)
        .where(eq(umrahPackageOptions.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(hotelRateCards)
        .where(eq(hotelRateCards.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(visaRateCards)
        .where(eq(visaRateCards.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(transportRateCards)
        .where(eq(transportRateCards.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(groupTickets)
        .where(eq(groupTickets.supplierId, parsedId.data)),
      db
        .select({ value: count() })
        .from(applications)
        .where(eq(applications.supplierId, parsedId.data)),
    ])

    const totalRefs =
      Number(vsiRef?.value ?? 0) +
      Number(fgRef?.value ?? 0) +
      Number(optRef?.value ?? 0) +
      Number(hrcRef?.value ?? 0) +
      Number(vrcRef?.value ?? 0) +
      Number(trcRef?.value ?? 0) +
      Number(tktRef?.value ?? 0) +
      Number(appRef?.value ?? 0)

    if (totalRefs > 0) {
      return await softDeactivateSupplier({
        supplierId: parsedId.data,
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        ipAddress: clientIp,
        afterMeta: {
          reason: "referenced_by_inventory_or_bookings",
          referencesCount: totalRefs,
        },
      })
    }

    await db.delete(suppliers).where(eq(suppliers.id, parsedId.data))

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "supplier.deleted",
      entityType: "supplier",
      entityId: parsedId.data,
      ipAddress: clientIp,
    })

    safeRevalidatePaths([
      "/admin/catalog",
      "/admin/inventory",
      "/admin/sync",
      "/admin/settings",
    ])
    return { success: true as const, softDeleted: false as const }
  } catch (err: unknown) {
    if (isForeignKeyError(err)) {
      return await softDeactivateSupplier({
        supplierId: parsedId.data,
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        ipAddress: clientIp,
      })
    }

    return {
      success: false as const,
      softDeleted: false as const,
      error: sanitizeOperationalError(err, "Failed to delete supplier."),
    }
  }
}

// ==========================================
// ADMIN USER / STAFF MANAGEMENT & SESSION REVOCATION (`T-075`, `OD-07`)
// ==========================================

const hardenedCreateStaffUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(120),
  email: z.string().trim().email("Valid work email is required.").max(255),
  password: z
    .string()
    .min(10, "Temporary password must be at least 10 characters long.")
    .max(256),
  role: z.enum(["staff", "super_admin"]).default("staff"),
})

const userUuidOrIdSchema = z
  .string()
  .trim()
  .min(1, "User ID is required.")
  .max(128)

export async function createStaffUser(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedCreateStaffUserSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const normalizedEmail = validated.email.trim().toLowerCase()
  const clientIp = await resolveAuditClientIp()

  try {
    // Use internal DB provisioning helper so Better Auth NEVER sets Set-Cookie
    // on the calling Super Admin's HTTP response (`T-075`).
    const provisioned = await provisionStaffAccountInternal({
      email: normalizedEmail,
      password: validated.password,
      name: validated.name,
      role: validated.role,
      mustChangePassword: true,
    })

    if (!provisioned.created) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: "A user account with this email address already exists.",
      }
    }

    const [createdUser] = await db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(eq(user.id, provisioned.id))
      .limit(1)

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "staff_user.created",
      entityType: "user",
      entityId: provisioned.id,
      after: {
        email: normalizedEmail,
        name: validated.name,
        role: validated.role,
      },
      ipAddress: clientIp,
    })

    safeRevalidatePaths(["/admin/users", "/admin/settings"])
    return { success: true as const, data: createdUser }
  } catch (err: unknown) {
    if (isUniqueViolationError(err)) {
      return {
        success: false as const,
        code: "DUPLICATE_VALUE" as const,
        error: "A user account with this email address already exists.",
      }
    }
    return {
      success: false as const,
      error: sanitizeOperationalError(
        err,
        "Failed to provision staff account."
      ),
    }
  }
}

export async function toggleUserActive(userId: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedUserId = userUuidOrIdSchema.safeParse(userId)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedUserId.success || !parsedActive.success) {
    return { success: false as const, error: "Invalid user ID or status flag." }
  }

  const targetUserId = parsedUserId.data
  const nextActive = parsedActive.data

  if (adminSession.user.id === targetUserId && !nextActive) {
    return {
      success: false as const,
      error: "You cannot deactivate your own administrative account.",
    }
  }

  const clientIp = await resolveAuditClientIp()

  try {
    const txResult = await withTransaction(async (tx) => {
      const [targetUser] = await tx
        .select({
          id: user.id,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
        })
        .from(user)
        .where(eq(user.id, targetUserId))
        .limit(1)

      if (!targetUser) {
        return {
          ok: false as const,
          error: "Staff user account not found.",
        }
      }

      if (!nextActive && targetUser.role === "super_admin") {
        const [remainingRow] = await tx
          .select({ value: count() })
          .from(user)
          .where(
            and(
              eq(user.role, "super_admin"),
              eq(user.isActive, true),
              ne(user.id, targetUserId)
            )
          )
        if (Number(remainingRow?.value ?? 0) < 1) {
          return {
            ok: false as const,
            error: "Cannot deactivate the last active Super Admin account.",
          }
        }
      }

      await tx
        .update(user)
        .set({ isActive: nextActive, updatedAt: new Date() })
        .where(eq(user.id, targetUserId))

      let revokedSessions = 0
      if (!nextActive) {
        const deletedSessions = await tx
          .delete(session)
          .where(eq(session.userId, targetUserId))
          .returning({ id: session.id })
        revokedSessions = deletedSessions.length
      }

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: nextActive
            ? "staff_user.activated"
            : "staff_user.deactivated",
          entityType: "user",
          entityId: targetUserId,
          before: { isActive: targetUser.isActive, role: targetUser.role },
          after: { isActive: nextActive, revokedSessions },
          ipAddress: clientIp,
        },
        tx
      )

      return { ok: true as const, revokedSessions }
    })

    if (!txResult.ok) {
      return { success: false as const, error: txResult.error }
    }

    safeRevalidatePaths(["/admin/users", "/admin/settings"])
    return { success: true as const, revokedSessions: txResult.revokedSessions }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to update user status."),
    }
  }
}

export async function updateUserRole(
  userId: string,
  role: "super_admin" | "staff"
) {
  const adminSession = await requireSuperAdmin()
  const parsedUserId = userUuidOrIdSchema.safeParse(userId)
  const parsedRole = z.enum(["super_admin", "staff"]).safeParse(role)
  if (!parsedUserId.success || !parsedRole.success) {
    return {
      success: false as const,
      error: "Invalid user ID or role selection.",
    }
  }

  const targetUserId = parsedUserId.data
  const nextRole = parsedRole.data

  if (adminSession.user.id === targetUserId && nextRole !== "super_admin") {
    return {
      success: false as const,
      error: "You cannot demote your own Super Admin account.",
    }
  }

  const clientIp = await resolveAuditClientIp()

  try {
    const txResult = await withTransaction(async (tx) => {
      const [targetUser] = await tx
        .select({
          id: user.id,
          role: user.role,
          isActive: user.isActive,
        })
        .from(user)
        .where(eq(user.id, targetUserId))
        .limit(1)

      if (!targetUser) {
        return { ok: false as const, error: "Staff user account not found." }
      }

      if (targetUser.role === "super_admin" && nextRole === "staff") {
        const [remainingRow] = await tx
          .select({ value: count() })
          .from(user)
          .where(
            and(
              eq(user.role, "super_admin"),
              eq(user.isActive, true),
              ne(user.id, targetUserId)
            )
          )
        if (Number(remainingRow?.value ?? 0) < 1) {
          return {
            ok: false as const,
            error: "Cannot demote the last active Super Admin account.",
          }
        }
      }

      await tx
        .update(user)
        .set({ role: nextRole, updatedAt: new Date() })
        .where(eq(user.id, targetUserId))

      let revokedSessions = 0
      if (targetUser.role !== nextRole || nextRole === "staff") {
        const deletedSessions = await tx
          .delete(session)
          .where(eq(session.userId, targetUserId))
          .returning({ id: session.id })
        revokedSessions = deletedSessions.length
      }

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "staff_user.role_updated",
          entityType: "user",
          entityId: targetUserId,
          before: { role: targetUser.role },
          after: { role: nextRole, revokedSessions },
          ipAddress: clientIp,
        },
        tx
      )

      return { ok: true as const, revokedSessions }
    })

    if (!txResult.ok) {
      return { success: false as const, error: txResult.error }
    }

    safeRevalidatePaths(["/admin/users", "/admin/settings"])
    return { success: true as const, revokedSessions: txResult.revokedSessions }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to update staff role."),
    }
  }
}

const resetStaffPasswordSchema = z.object({
  userId: userUuidOrIdSchema,
  newPassword: z
    .string()
    .min(10, "New temporary password must be at least 10 characters long.")
    .max(256),
})

export async function resetStaffPassword(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = resetStaffPasswordSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }

  const { userId, newPassword } = parsed.data
  const passwordHash = await hashPassword(newPassword)
  const clientIp = await resolveAuditClientIp()
  const now = new Date()

  try {
    const txResult = await withTransaction(async (tx) => {
      const [targetUser] = await tx
        .select({ id: user.id, email: user.email })
        .from(user)
        .where(eq(user.id, userId))
        .limit(1)

      if (!targetUser) {
        return { ok: false as const, error: "Staff user account not found." }
      }

      const updatedCreds = await tx
        .update(account)
        .set({ password: passwordHash, updatedAt: now })
        .where(
          and(eq(account.userId, userId), eq(account.providerId, "credential"))
        )
        .returning({ id: account.id })

      if (updatedCreds.length === 0) {
        await tx.insert(account).values({
          id: crypto.randomUUID(),
          accountId: userId,
          providerId: "credential",
          userId,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        })
      }

      await tx
        .update(user)
        .set({ mustChangePassword: true, updatedAt: now })
        .where(eq(user.id, userId))

      const deletedSessions = await tx
        .delete(session)
        .where(eq(session.userId, userId))
        .returning({ id: session.id })

      await recordAuditLog(
        {
          actorId: adminSession.user.id,
          actorRole: adminSession.user.role,
          action: "staff_user.password_reset",
          entityType: "user",
          entityId: userId,
          after: {
            mustChangePassword: true,
            revokedSessions: deletedSessions.length,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return { ok: true as const, revokedSessions: deletedSessions.length }
    })

    if (!txResult.ok) {
      return { success: false as const, error: txResult.error }
    }

    safeRevalidatePaths(["/admin/users", "/admin/settings"])
    return { success: true as const, revokedSessions: txResult.revokedSessions }
  } catch (err: unknown) {
    return {
      success: false as const,
      error: sanitizeOperationalError(err, "Failed to reset staff password."),
    }
  }
}
