"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { eq, sql } from "drizzle-orm"
import { z } from "zod"
import { db, withTransaction } from "@/db"
import {
  applicationDocuments,
  applications,
  applicationTravellers,
  contactMessages,
  faqs,
  heroSlides,
  testimonials,
} from "@/db/schema"
import { recordAuditLog } from "@/lib/audit-log"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import { allocateUniqueReferenceNumber } from "@/lib/domain/application-reference"
import { PILGRIM_DOCUMENT_TYPES } from "@/lib/domain/pilgrim-documents"
import { normalizePhoneE164 } from "@/lib/phone"
import { extractClientIp } from "@/lib/rate-limit"
import { revalidatePublicSeoPaths } from "@/lib/seo/revalidate-public"
import { deleteR2Objects, readR2ObjectHeaderBytes } from "@/lib/storage/r2"
import {
  extractManagedHeroSlidesKey,
  HERO_SLIDE_IMAGE_MIMES,
  MAX_HERO_SLIDE_MEDIA_BYTES,
  sniffAllowedBinaryMagicBytes,
} from "@/lib/storage/upload-security"
import {
  faqSchema,
  heroSlideSchema,
  testimonialSchema,
} from "@/lib/validations/cms"
import { submitPublicContactInquiryAction } from "./applications"

const uuidIdSchema = z.string().uuid("Invalid record ID format.")

const DANGEROUS_URI_SCHEME_REGEX = /^\s*(javascript|data|vbscript|file):/i

function isSafeCmsUrl(raw: string | null | undefined): boolean {
  if (!raw) return true
  const trimmed = raw.trim()
  if (!trimmed) return true
  if (DANGEROUS_URI_SCHEME_REGEX.test(trimmed)) {
    return false
  }
  if (
    trimmed.startsWith("/") ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("tel:") ||
    trimmed.startsWith("mailto:")
  ) {
    return true
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
  } catch {
    return false
  }
}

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

function safeRevalidateCmsPaths(extraPaths: string[] = []): void {
  const uniquePaths = Array.from(
    new Set(["/", "/admin/catalog", "/admin/settings", ...extraPaths])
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

async function resolveRequestClientIp(): Promise<string> {
  try {
    const reqHeaders = await headers()
    return extractClientIp(new Headers(Array.from(reqHeaders.entries())))
  } catch {
    return "127.0.0.1"
  }
}

// ==========================================
// HERO SLIDES ACTIONS (`super_admin`)
// ==========================================

const hardenedHeroSlideSchema = heroSlideSchema.safeExtend({
  primaryCtaUrl: z
    .string()
    .trim()
    .min(1, "Primary CTA link is required.")
    .refine(isSafeCmsUrl, {
      message: "Primary CTA URL cannot use an unsafe URI scheme.",
    }),
  secondaryCtaUrl: z
    .string()
    .trim()
    .refine(isSafeCmsUrl, {
      message: "Secondary CTA URL cannot use an unsafe URI scheme.",
    })
    .optional(),
})

const deleteHeroMediaDraftSchema = z.object({
  keyOrUrl: z
    .string()
    .trim()
    .min(1, "Media storage key or URL is required.")
    .max(2048, "Media storage key or URL is too long."),
})

async function countHeroSlideKeyReferences(managedKey: string): Promise<number> {
  const rows = await db
    .select({
      imageUrl: heroSlides.imageUrl,
      videoUrl: heroSlides.videoUrl,
    })
    .from(heroSlides)

  let count = 0
  for (const row of rows) {
    if (
      extractManagedHeroSlidesKey(row.imageUrl) === managedKey ||
      extractManagedHeroSlidesKey(row.videoUrl) === managedKey
    ) {
      count++
    }
  }
  return count
}

async function cleanupUnreferencedHeroMediaKeys(
  candidates: ReadonlyArray<string | null | undefined>
): Promise<string[]> {
  const uniqueKeys = Array.from(
    new Set(
      candidates
        .map((item) => extractManagedHeroSlidesKey(item))
        .filter((key): key is string => Boolean(key))
    )
  )

  const deletedKeys: string[] = []
  for (const managedKey of uniqueKeys) {
    try {
      const refs = await countHeroSlideKeyReferences(managedKey)
      if (refs === 0) {
        const res = await deleteR2Objects([managedKey])
        deletedKeys.push(...res.deleted)
      }
    } catch {
      // Non-fatal post-commit cleanup so transient R2 errors never abort DB writes
    }
  }

  return deletedKeys
}

async function verifyManagedHeroMediaOrReject(
  urlOrKey: string | null | undefined,
  slot: "image" | "video"
): Promise<
  | { ok: true }
  | {
      ok: false
      statusCode: 422
      code: "INVALID_HERO_MEDIA_BINARY"
      error: string
    }
> {
  const managedKey = extractManagedHeroSlidesKey(urlOrKey)
  if (!managedKey) {
    return { ok: true }
  }

  const head = await readR2ObjectHeaderBytes(managedKey, 512)
  const sniffed = head ? sniffAllowedBinaryMagicBytes(head.headerBytes) : null
  const isSizeValid =
    head !== null &&
    head.totalSizeBytes > 0 &&
    head.totalSizeBytes <= MAX_HERO_SLIDE_MEDIA_BYTES
  const isMimeValid =
    sniffed !== null &&
    (slot === "video"
      ? sniffed.mimeType === "video/mp4"
      : HERO_SLIDE_IMAGE_MIMES.has(sniffed.mimeType))

  if (!head || !isSizeValid || !isMimeValid) {
    if (head) {
      try {
        const refs = await countHeroSlideKeyReferences(managedKey)
        if (refs === 0) {
          await deleteR2Objects([managedKey])
        }
      } catch {
        // Best-effort cleanup of unreferenced invalid binary
      }
    }

    return {
      ok: false,
      statusCode: 422,
      code: "INVALID_HERO_MEDIA_BINARY",
      error:
        slot === "video"
          ? "Uploaded hero video is missing, exceeds 25MB, or is not a valid MP4 binary."
          : "Uploaded hero poster image is missing, exceeds 25MB, or is not a valid JPEG, PNG, or WebP binary.",
    }
  }

  return { ok: true }
}

export async function upsertHeroSlide(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedHeroSlideSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, statusCode: 422 as const, ...formatted }
  }
  const validated = parsed.data

  const imageCheck = await verifyManagedHeroMediaOrReject(
    validated.imageUrl,
    "image"
  )
  if (!imageCheck.ok) {
    return {
      success: false as const,
      statusCode: imageCheck.statusCode,
      code: imageCheck.code,
      error: imageCheck.error,
    }
  }

  const videoCheck = await verifyManagedHeroMediaOrReject(
    validated.videoUrl,
    "video"
  )
  if (!videoCheck.ok) {
    return {
      success: false as const,
      statusCode: videoCheck.statusCode,
      code: videoCheck.code,
      error: videoCheck.error,
    }
  }

  const clientIp = await resolveRequestClientIp()

  if (validated.id) {
    const existing = await db.query.heroSlides.findFirst({
      where: eq(heroSlides.id, validated.id),
      columns: {
        id: true,
        imageUrl: true,
        videoUrl: true,
      },
    })

    if (!existing) {
      return {
        success: false as const,
        statusCode: 404 as const,
        error: "Hero slide not found.",
      }
    }

    const [updated] = await db
      .update(heroSlides)
      .set({
        badge: validated.badge || null,
        title: validated.title,
        subtitle: validated.subtitle,
        imageUrl: validated.imageUrl,
        videoUrl: validated.videoUrl ?? null,
        primaryCtaLabel: validated.primaryCtaLabel,
        primaryCtaUrl: validated.primaryCtaUrl,
        secondaryCtaLabel: validated.secondaryCtaLabel || null,
        secondaryCtaUrl: validated.secondaryCtaUrl || null,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(heroSlides.id, validated.id))
      .returning()

    if (!updated) {
      return {
        success: false as const,
        statusCode: 404 as const,
        error: "Hero slide not found.",
      }
    }

    await cleanupUnreferencedHeroMediaKeys([
      existing.imageUrl !== updated.imageUrl ? existing.imageUrl : null,
      existing.videoUrl && existing.videoUrl !== updated.videoUrl
        ? existing.videoUrl
        : null,
    ])

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "cms.hero_slide.updated",
      entityType: "hero_slide",
      entityId: updated.id,
      after: {
        title: updated.title,
        isActive: updated.isActive,
        hasVideo: Boolean(updated.videoUrl),
      },
      ipAddress: clientIp,
    })

    safeRevalidateCmsPaths(["/admin/content"])
    return { success: true as const, data: updated }
  }

  const [inserted] = await db
    .insert(heroSlides)
    .values({
      badge: validated.badge || null,
      title: validated.title,
      subtitle: validated.subtitle,
      imageUrl: validated.imageUrl,
      videoUrl: validated.videoUrl ?? null,
      primaryCtaLabel: validated.primaryCtaLabel,
      primaryCtaUrl: validated.primaryCtaUrl,
      secondaryCtaLabel: validated.secondaryCtaLabel || null,
      secondaryCtaUrl: validated.secondaryCtaUrl || null,
      isActive: validated.isActive,
      sortOrder: validated.sortOrder,
    })
    .returning()

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.hero_slide.created",
    entityType: "hero_slide",
    entityId: inserted.id,
    after: {
      title: inserted.title,
      isActive: inserted.isActive,
      hasVideo: Boolean(inserted.videoUrl),
    },
    ipAddress: clientIp,
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const, data: inserted }
}

export async function toggleHeroSlideActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return { success: false as const, error: "Invalid hero slide ID or active flag." }
  }

  const [updated] = await db
    .update(heroSlides)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(heroSlides.id, parsedId.data))
    .returning({ id: heroSlides.id, isActive: heroSlides.isActive })

  if (!updated) {
    return { success: false as const, error: "Hero slide not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.hero_slide.toggled_active",
    entityType: "hero_slide",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

export async function deleteHeroSlide(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return {
      success: false as const,
      statusCode: 400 as const,
      error: "Invalid hero slide ID.",
    }
  }

  const [deleted] = await db
    .delete(heroSlides)
    .where(eq(heroSlides.id, parsedId.data))
    .returning({
      id: heroSlides.id,
      title: heroSlides.title,
      imageUrl: heroSlides.imageUrl,
      videoUrl: heroSlides.videoUrl,
    })

  if (!deleted) {
    return {
      success: false as const,
      statusCode: 404 as const,
      error: "Hero slide not found.",
    }
  }

  await cleanupUnreferencedHeroMediaKeys([deleted.imageUrl, deleted.videoUrl])

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.hero_slide.deleted",
    entityType: "hero_slide",
    entityId: deleted.id,
    before: { title: deleted.title, hasVideo: Boolean(deleted.videoUrl) },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

export async function deleteUnreferencedHeroMediaAction(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = deleteHeroMediaDraftSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      statusCode: 400 as const,
      error:
        parsed.error.issues[0]?.message ||
        "Invalid hero media storage key or URL.",
    }
  }

  const managedKey = extractManagedHeroSlidesKey(parsed.data.keyOrUrl)
  if (!managedKey) {
    return {
      success: false as const,
      statusCode: 400 as const,
      error: "Only managed cms/hero-slides/ media keys may be discarded.",
    }
  }

  const refs = await countHeroSlideKeyReferences(managedKey)
  if (refs > 0) {
    return {
      success: true as const,
      deleted: false as const,
    }
  }

  await deleteR2Objects([managedKey])

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.hero_media.draft_deleted",
    entityType: "hero_slide_media",
    after: { storageKey: managedKey },
    ipAddress: await resolveRequestClientIp(),
  })

  return {
    success: true as const,
    deleted: true as const,
  }
}

// ==========================================
// TESTIMONIALS ACTIONS (`super_admin`)
// ==========================================

const hardenedTestimonialSchema = testimonialSchema.safeExtend({
  avatarUrl: z
    .string()
    .trim()
    .refine(isSafeCmsUrl, {
      message: "Avatar URL must use http://, https://, or a relative path.",
    })
    .optional(),
})

export async function upsertTestimonial(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = hardenedTestimonialSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const clientIp = await resolveRequestClientIp()

  if (validated.id) {
    const [updated] = await db
      .update(testimonials)
      .set({
        pilgrimName: validated.pilgrimName,
        city: validated.city,
        quote: validated.quote,
        packageOrJourneyType: validated.packageOrJourneyType,
        rating: validated.rating,
        avatarUrl: validated.avatarUrl || null,
        isFeatured: validated.isFeatured,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(testimonials.id, validated.id))
      .returning()

    if (!updated) {
      return { success: false as const, error: "Testimonial not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "cms.testimonial.updated",
      entityType: "testimonial",
      entityId: updated.id,
      after: { pilgrimName: updated.pilgrimName, rating: updated.rating },
      ipAddress: clientIp,
    })

    safeRevalidateCmsPaths(["/admin/content"])
    return { success: true as const, data: updated }
  }

  const [inserted] = await db
    .insert(testimonials)
    .values({
      pilgrimName: validated.pilgrimName,
      city: validated.city,
      quote: validated.quote,
      packageOrJourneyType: validated.packageOrJourneyType,
      rating: validated.rating,
      avatarUrl: validated.avatarUrl || null,
      isFeatured: validated.isFeatured,
      isActive: validated.isActive,
      sortOrder: validated.sortOrder,
    })
    .returning()

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.testimonial.created",
    entityType: "testimonial",
    entityId: inserted.id,
    after: { pilgrimName: inserted.pilgrimName, rating: inserted.rating },
    ipAddress: clientIp,
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const, data: inserted }
}

export async function toggleTestimonialActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return { success: false as const, error: "Invalid testimonial ID or active flag." }
  }

  const [updated] = await db
    .update(testimonials)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(testimonials.id, parsedId.data))
    .returning({ id: testimonials.id, isActive: testimonials.isActive })

  if (!updated) {
    return { success: false as const, error: "Testimonial not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.testimonial.toggled_active",
    entityType: "testimonial",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

export async function deleteTestimonial(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid testimonial ID." }
  }

  const [deleted] = await db
    .delete(testimonials)
    .where(eq(testimonials.id, parsedId.data))
    .returning({ id: testimonials.id, pilgrimName: testimonials.pilgrimName })

  if (!deleted) {
    return { success: false as const, error: "Testimonial not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.testimonial.deleted",
    entityType: "testimonial",
    entityId: deleted.id,
    before: { pilgrimName: deleted.pilgrimName },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

// ==========================================
// FAQS ACTIONS (`super_admin`)
// ==========================================

export async function upsertFaq(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = faqSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data
  const clientIp = await resolveRequestClientIp()

  if (validated.id) {
    const [updated] = await db
      .update(faqs)
      .set({
        category: validated.category,
        question: validated.question,
        answer: validated.answer,
        isActive: validated.isActive,
        sortOrder: validated.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(faqs.id, validated.id))
      .returning()

    if (!updated) {
      return { success: false as const, error: "FAQ entry not found." }
    }

    await recordAuditLog({
      actorId: adminSession.user.id,
      actorRole: adminSession.user.role,
      action: "cms.faq.updated",
      entityType: "faq",
      entityId: updated.id,
      after: { category: updated.category, question: updated.question },
      ipAddress: clientIp,
    })

    safeRevalidateCmsPaths(["/admin/content"])
    return { success: true as const, data: updated }
  }

  const [inserted] = await db
    .insert(faqs)
    .values({
      category: validated.category,
      question: validated.question,
      answer: validated.answer,
      isActive: validated.isActive,
      sortOrder: validated.sortOrder,
    })
    .returning()

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.faq.created",
    entityType: "faq",
    entityId: inserted.id,
    after: { category: inserted.category, question: inserted.question },
    ipAddress: clientIp,
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const, data: inserted }
}

export async function toggleFaqActive(id: string, isActive: boolean) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  const parsedActive = z.boolean().safeParse(isActive)
  if (!parsedId.success || !parsedActive.success) {
    return { success: false as const, error: "Invalid FAQ ID or active flag." }
  }

  const [updated] = await db
    .update(faqs)
    .set({ isActive: parsedActive.data, updatedAt: new Date() })
    .where(eq(faqs.id, parsedId.data))
    .returning({ id: faqs.id, isActive: faqs.isActive })

  if (!updated) {
    return { success: false as const, error: "FAQ entry not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.faq.toggled_active",
    entityType: "faq",
    entityId: updated.id,
    after: { isActive: updated.isActive },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

export async function deleteFaq(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid FAQ ID." }
  }

  const [deleted] = await db
    .delete(faqs)
    .where(eq(faqs.id, parsedId.data))
    .returning({ id: faqs.id, question: faqs.question })

  if (!deleted) {
    return { success: false as const, error: "FAQ entry not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.faq.deleted",
    entityType: "faq",
    entityId: deleted.id,
    before: { question: deleted.question },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

// ==========================================
// CMS SORT ORDER REORDERING (`T-091`)
// ==========================================

const reorderCmsEntitiesSchema = z.object({
  entityType: z.enum(["hero_slides", "testimonials", "faqs"]),
  orderedIds: z.array(z.string().uuid()).min(1).max(200),
})

export async function reorderCmsEntities(rawInput: unknown) {
  const adminSession = await requireSuperAdmin()
  const parsed = reorderCmsEntitiesSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const { entityType, orderedIds } = parsed.data
  const now = new Date()

  await withTransaction(async (tx) => {
    for (let index = 0; index < orderedIds.length; index++) {
      const targetId = orderedIds[index]!
      if (entityType === "hero_slides") {
        await tx
          .update(heroSlides)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(heroSlides.id, targetId))
      } else if (entityType === "testimonials") {
        await tx
          .update(testimonials)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(testimonials.id, targetId))
      } else if (entityType === "faqs") {
        await tx
          .update(faqs)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(faqs.id, targetId))
      }
    }
  })

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.entities.reordered",
    entityType,
    after: { count: orderedIds.length },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/content"])
  return { success: true as const }
}

// ==========================================
// CONTACT MESSAGES INBOX ACTIONS (`T-075`, `T-076`, `T-091`)
// ==========================================

const updateMessageStatusSchema = z.object({
  id: z.string().uuid("Invalid inquiry message ID."),
  status: z.enum(["unread", "read", "replied", "archived"]),
  adminNotes: z.string().trim().max(4000).optional(),
})

export async function updateContactMessageStatus(rawInput: unknown) {
  // Both `staff` and `super_admin` consultants may triage inbound inquiries (`OD-07`, `T-075`).
  const adminSession = await requireAdmin()
  const parsed = updateMessageStatusSchema.safeParse(rawInput)
  if (!parsed.success) {
    const formatted = formatZodIssues(parsed.error)
    return { success: false as const, ...formatted }
  }
  const validated = parsed.data

  const [updated] = await db
    .update(contactMessages)
    .set({
      status: validated.status,
      ...(validated.adminNotes !== undefined
        ? { adminNotes: validated.adminNotes || null }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(contactMessages.id, validated.id))
    .returning()

  if (!updated) {
    return { success: false as const, error: "Inquiry message not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.contact_message.status_updated",
    entityType: "contact_message",
    entityId: updated.id,
    after: {
      status: updated.status,
      hasAdminNotes: Boolean(updated.adminNotes),
    },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/desk", "/admin/messages"])
  return { success: true as const, data: updated }
}

export async function deleteContactMessage(id: string) {
  const adminSession = await requireSuperAdmin()
  const parsedId = uuidIdSchema.safeParse(id)
  if (!parsedId.success) {
    return { success: false as const, error: "Invalid inquiry message ID." }
  }

  const [deleted] = await db
    .delete(contactMessages)
    .where(eq(contactMessages.id, parsedId.data))
    .returning({ id: contactMessages.id, subject: contactMessages.subject })

  if (!deleted) {
    return { success: false as const, error: "Inquiry message not found." }
  }

  await recordAuditLog({
    actorId: adminSession.user.id,
    actorRole: adminSession.user.role,
    action: "cms.contact_message.deleted",
    entityType: "contact_message",
    entityId: deleted.id,
    before: { subject: deleted.subject },
    ipAddress: await resolveRequestClientIp(),
  })

  safeRevalidateCmsPaths(["/admin/desk", "/admin/messages"])
  return { success: true as const }
}

const convertContactMessageSchema = z.object({
  messageId: z.string().uuid("Invalid inquiry message ID."),
})

function normalizePhoneOrFallback(
  primary: string | null | undefined,
  secondary?: string | null
): string {
  const e164Primary = normalizePhoneE164(primary)
  if (e164Primary) return e164Primary
  const e164Secondary = normalizePhoneE164(secondary)
  if (e164Secondary) return e164Secondary
  const raw = (primary ?? secondary ?? "").trim()
  return raw.slice(0, 32) || "N/A"
}

export async function convertContactMessageToApplicationAction(
  rawInput: unknown
) {
  const adminSession = await requireAdmin()
  const parsed = convertContactMessageSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      statusCode: 422 as const,
      error:
        parsed.error.issues[0]?.message || "Invalid inquiry message ID.",
    }
  }

  const clientIp = await resolveRequestClientIp()
  const { messageId } = parsed.data

  const txResult = await withTransaction(async (tx) => {
    const lockedRes = await tx.execute(
      sql`SELECT id, name, email, phone, whatsapp, subject, message, status::text AS status, utm_source, utm_medium, utm_campaign, utm_content, utm_term, landing_page, http_referrer FROM contact_messages WHERE id = ${messageId} FOR UPDATE`
    )
    const msg = (
      lockedRes as unknown as {
        rows?: Array<{
          id: string
          name: string
          email: string | null
          phone: string
          whatsapp: string | null
          subject: string
          message: string
          status: "unread" | "read" | "replied" | "archived"
          utm_source: string | null
          utm_medium: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_term: string | null
          landing_page: string | null
          http_referrer: string | null
        }>
      }
    ).rows?.[0]

    if (!msg) {
      return {
        success: false as const,
        statusCode: 404 as const,
        error: "Contact message not found.",
      }
    }

    const referenceNumber = await allocateUniqueReferenceNumber(tx)
    const now = new Date()
    const customerPhone = normalizePhoneOrFallback(msg.phone, msg.whatsapp)
    const customerWhatsapp = normalizePhoneOrFallback(msg.whatsapp, msg.phone)
    const specialRequests = [msg.subject, msg.message]
      .map((part) => part?.trim())
      .filter((part): part is string => Boolean(part))
      .join(" — ")

    const [insertedApp] = await tx
      .insert(applications)
      .values({
        referenceNumber,
        source: "custom_builder",
        presetMode: "custom_mix",
        status: "pending_quote",
        customerName: msg.name,
        customerPhone,
        customerWhatsapp,
        customerEmail: msg.email ? msg.email.trim().slice(0, 255) : null,
        customerCity: "Lahore",
        adults: 1,
        children: 0,
        infants: 0,
        totalPassportCount: 1,
        bedAndSeatCount: 1,
        includeVisa: true,
        includeFlights: false,
        includeHotels: false,
        includeTransport: false,
        includeZiyarat: false,
        specialRequests: specialRequests || null,
        assignedStaffUserId: adminSession.user.id,
        utmSource: msg.utm_source,
        utmMedium: msg.utm_medium,
        utmCampaign: msg.utm_campaign,
        utmContent: msg.utm_content,
        utmTerm: msg.utm_term,
        landingPage: msg.landing_page,
        httpReferrer: msg.http_referrer,
      })
      .returning({ id: applications.id })

    if (!insertedApp) {
      throw new Error("Failed to create application from contact message.")
    }

    const [insertedTraveller] = await tx
      .insert(applicationTravellers)
      .values({
        applicationId: insertedApp.id,
        slotIndex: 1,
        category: "adult",
        categoryOrdinal: 1,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: applicationTravellers.id })

    if (insertedTraveller) {
      await tx
        .insert(applicationDocuments)
        .values(
          PILGRIM_DOCUMENT_TYPES.map((docType) => ({
            applicationId: insertedApp.id,
            travellerId: insertedTraveller.id,
            docType,
            status: "missing" as const,
            createdAt: now,
            updatedAt: now,
          }))
        )
        .onConflictDoNothing()
    }

    await tx
      .update(contactMessages)
      .set({
        status: "replied",
        updatedAt: now,
      })
      .where(eq(contactMessages.id, msg.id))

    await recordAuditLog(
      {
        actorId: adminSession.user.id,
        actorRole: adminSession.user.role,
        action: "contact_message.converted_to_application",
        entityType: "contact_message",
        entityId: msg.id,
        after: {
          applicationId: insertedApp.id,
          referenceNumber,
          previousStatus: msg.status,
        },
        ipAddress: clientIp,
      },
      tx
    )

    return {
      success: true as const,
      applicationId: insertedApp.id,
      referenceNumber,
    }
  })

  if (!txResult.success) {
    return txResult
  }

  safeRevalidateCmsPaths(["/admin/desk", "/admin/applications"])
  return txResult
}

// ==========================================
// PUBLIC CONTACT SUBMISSION (`T-076`, `T-091`, `SEO-024`)
// ==========================================

export async function submitContactMessage(rawInput: unknown) {
  return submitPublicContactInquiryAction(rawInput)
}
