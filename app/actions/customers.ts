"use server"

import { and, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db, withTransaction } from "@/db"
import { applications } from "@/db/schema/applications"
import { auditLogs } from "@/db/schema/audit-logs"
import { contactMessages } from "@/db/schema/cms"
import {
  customerQuotes,
  customers,
  generatedDocuments,
} from "@/db/schema/crm-quotes"
import { parseStringArrayJsonb } from "@/db/schema/jsonb-parsers"
import type { CustomerType } from "@/db/schema/shared-enums"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import {
  generateCustomerCode,
  scrubAdminTextForStaff,
} from "@/lib/domain/v2-admin-ops"
import { normalizePhoneE164 } from "@/lib/phone"
import {
  createCustomerSchema,
  mergeCustomersSchema,
  updateCustomerSchema,
} from "@/lib/validations/v2-admin-ops"

export interface CustomerActionError {
  readonly ok: false
  readonly error: string
  readonly status?: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
}

export type CustomerActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | CustomerActionError

export interface CustomerSummary {
  readonly id: string
  readonly customerCode: string
  readonly fullName: string
  readonly phoneE164: string
  readonly whatsappE164: string | null
  readonly secondaryPhonesJson: string[]
  readonly email: string | null
  readonly city: string | null
  readonly country: string
  readonly customerType: CustomerType
  readonly preferredGatewayId: string | null
  readonly assignedStaffId: string | null
  readonly notes: string | null
  readonly utmSource: string | null
  readonly utmCampaign: string | null
  readonly quoteCount: number
  readonly bookingCount: number
  readonly createdAtIso: string
  readonly updatedAtIso: string
}

export interface MergeCustomersSummary {
  readonly sourceCustomerId: string
  readonly targetCustomerId: string
  readonly repointedApplications: number
  readonly repointedQuotes: number
  readonly repointedDocuments: number
  readonly repointedMessages: number
  readonly mergedSecondaryPhones: string[]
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

function normalizeSecondaryPhones(
  rawPhones: ReadonlyArray<string> | undefined,
  primaryPhoneE164: string
): string[] {
  if (!rawPhones || rawPhones.length === 0) return []
  const set = new Set<string>()
  for (const raw of rawPhones) {
    const normalized = normalizePhoneE164(raw)
    if (normalized && normalized !== primaryPhoneE164) {
      set.add(normalized)
    }
  }
  return Array.from(set)
}

function mapCustomerRowToSummary(
  row: typeof customers.$inferSelect,
  quoteCount: number,
  bookingCount: number,
  isSuperAdmin: boolean
): CustomerSummary {
  return {
    id: row.id,
    customerCode: row.customerCode,
    fullName: row.fullName,
    phoneE164: row.phoneE164,
    whatsappE164: row.whatsappE164,
    secondaryPhonesJson: parseStringArrayJsonb(row.secondaryPhonesJson),
    email: row.email,
    city: row.city,
    country: row.country,
    customerType: row.customerType,
    preferredGatewayId: row.preferredGatewayId,
    assignedStaffId: row.assignedStaffId,
    notes:
      row.notes && !isSuperAdmin
        ? scrubAdminTextForStaff(row.notes)
        : row.notes,
    utmSource: row.utmSource,
    utmCampaign: row.utmCampaign,
    quoteCount,
    bookingCount,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  }
}

export async function listCustomersAction(params?: {
  readonly search?: string
  readonly customerType?: CustomerType
  readonly limit?: number
}): Promise<CustomerActionResult<CustomerSummary[]>> {
  const session = await requireAdmin()
  const isSuperAdmin = session.user.role === "super_admin"
  const safeLimit = Math.min(200, Math.max(1, params?.limit ?? 100))
  const searchTerm = params?.search?.trim() ?? ""

  try {
    const conditions = [isNull(customers.mergedIntoCustomerId)]
    if (params?.customerType) {
      conditions.push(eq(customers.customerType, params.customerType))
    }
    if (searchTerm) {
      const pattern = `%${searchTerm}%`
      const normalizedSearchPhone = normalizePhoneE164(searchTerm)
      const searchParts = [
        ilike(customers.fullName, pattern),
        ilike(customers.customerCode, pattern),
        ilike(customers.phoneE164, pattern),
        ilike(customers.whatsappE164, pattern),
        ilike(customers.email, pattern),
        sql`${customers.secondaryPhonesJson}::text ILIKE ${pattern}`,
      ]
      if (normalizedSearchPhone) {
        const normPattern = `%${normalizedSearchPhone}%`
        searchParts.push(
          ilike(customers.phoneE164, normPattern),
          ilike(customers.whatsappE164, normPattern),
          sql`${customers.secondaryPhonesJson}::text ILIKE ${normPattern}`
        )
      }
      const searchCondition = or(...searchParts)
      if (searchCondition) {
        conditions.push(searchCondition)
      }
    }

    const rows = await db
      .select({
        customer: customers,
        quoteCount: sql<number>`(SELECT count(*)::int FROM customer_quotes cq WHERE cq.customer_id = ${customers.id})`,
        bookingCount: sql<number>`(SELECT count(*)::int FROM applications a WHERE a.customer_id = ${customers.id})`,
      })
      .from(customers)
      .where(and(...conditions))
      .orderBy(desc(customers.updatedAt))
      .limit(safeLimit)

    return {
      ok: true,
      data: rows.map((row) =>
        mapCustomerRowToSummary(
          row.customer,
          row.quoteCount ?? 0,
          row.bookingCount ?? 0,
          isSuperAdmin
        )
      ),
    }
  } catch (err) {
    console.error("[customers] listCustomersAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to load customers right now. Please try again.",
    }
  }
}

export async function createCustomerAction(
  input: unknown
): Promise<CustomerActionResult<CustomerSummary>> {
  const session = await requireAdmin()
  const parsed = createCustomerSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted customer fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const phoneE164 = normalizePhoneE164(parsed.data.phone)
  if (!phoneE164) {
    return {
      ok: false,
      status: 422,
      error: "Enter a valid Pakistani or international phone number.",
      fieldErrors: { phone: ["Invalid phone number format."] },
    }
  }

  let whatsappE164: string | null = phoneE164
  if (parsed.data.whatsapp && parsed.data.whatsapp.trim().length > 0) {
    const normalizedWa = normalizePhoneE164(parsed.data.whatsapp)
    if (!normalizedWa) {
      return {
        ok: false,
        status: 422,
        error: "Enter a valid WhatsApp phone number.",
        fieldErrors: { whatsapp: ["Invalid WhatsApp number format."] },
      }
    }
    whatsappE164 = normalizedWa
  }

  const secondaryPhonesJson = normalizeSecondaryPhones(
    parsed.data.secondaryPhones,
    phoneE164
  )
  const cleanEmail =
    parsed.data.email && parsed.data.email.trim().length > 0
      ? parsed.data.email.trim().toLowerCase()
      : null

  try {
    const existing = await db
      .select({ id: customers.id, customerCode: customers.customerCode })
      .from(customers)
      .where(eq(customers.phoneE164, phoneE164))
      .limit(1)

    if (existing[0]) {
      return {
        ok: false,
        status: 409,
        error: `A customer record already exists with ${phoneE164} (${existing[0].customerCode}).`,
      }
    }

    const created = await withTransaction(async (tx) => {
      const [row] = await tx
        .insert(customers)
        .values({
          customerCode: generateCustomerCode(),
          fullName: parsed.data.fullName,
          phoneE164,
          whatsappE164,
          secondaryPhonesJson,
          email: cleanEmail,
          city: parsed.data.city ?? null,
          country: parsed.data.country ?? "Pakistan",
          customerType: parsed.data.customerType,
          preferredGatewayId: parsed.data.preferredGatewayId ?? null,
          assignedStaffId: parsed.data.assignedStaffId ?? session.user.id,
          notes: parsed.data.notes ?? null,
        })
        .returning()

      if (!row) {
        throw new Error("Customer insert returned no row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_created",
        entityType: "customer",
        entityId: row.id,
        afterJson: {
          customerCode: row.customerCode,
          fullName: row.fullName,
          phoneE164: row.phoneE164,
          customerType: row.customerType,
        },
      })

      return row
    })

    revalidatePath("/admin/desk/customers")
    return {
      ok: true,
      data: mapCustomerRowToSummary(
        created,
        0,
        0,
        session.user.role === "super_admin"
      ),
    }
  } catch (err) {
    console.error("[customers] createCustomerAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to create customer right now. Please try again.",
    }
  }
}

export async function updateCustomerAction(
  input: unknown
): Promise<CustomerActionResult<CustomerSummary>> {
  const session = await requireAdmin()
  const parsed = updateCustomerSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted customer fields.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  try {
    const [existing] = await db
      .select()
      .from(customers)
      .where(
        and(
          eq(customers.id, parsed.data.customerId),
          isNull(customers.mergedIntoCustomerId)
        )
      )
      .limit(1)

    if (!existing) {
      return {
        ok: false,
        status: 404,
        error: "Customer record not found or already merged.",
      }
    }

    let nextPhoneE164 = existing.phoneE164
    if (parsed.data.phone !== undefined) {
      const normalized = normalizePhoneE164(parsed.data.phone)
      if (!normalized) {
        return {
          ok: false,
          status: 422,
          error: "Enter a valid Pakistani or international phone number.",
          fieldErrors: { phone: ["Invalid phone number format."] },
        }
      }
      nextPhoneE164 = normalized

      const [dup] = await db
        .select({ id: customers.id, customerCode: customers.customerCode })
        .from(customers)
        .where(
          and(
            eq(customers.phoneE164, nextPhoneE164),
            ne(customers.id, existing.id)
          )
        )
        .limit(1)

      if (dup) {
        return {
          ok: false,
          status: 409,
          error: `Another customer already uses ${nextPhoneE164} (${dup.customerCode}). Use Super Admin Merge to combine profiles.`,
        }
      }
    }

    let nextWhatsappE164 = existing.whatsappE164
    if (parsed.data.whatsapp !== undefined) {
      if (!parsed.data.whatsapp || parsed.data.whatsapp.trim().length === 0) {
        nextWhatsappE164 = null
      } else {
        const normalizedWa = normalizePhoneE164(parsed.data.whatsapp)
        if (!normalizedWa) {
          return {
            ok: false,
            status: 422,
            error: "Enter a valid WhatsApp number.",
            fieldErrors: { whatsapp: ["Invalid WhatsApp number format."] },
          }
        }
        nextWhatsappE164 = normalizedWa
      }
    }

    const nextSecondary =
      parsed.data.secondaryPhones !== undefined
        ? normalizeSecondaryPhones(parsed.data.secondaryPhones, nextPhoneE164)
        : parseStringArrayJsonb(existing.secondaryPhonesJson).filter(
            (p) => p !== nextPhoneE164
          )

    const nextEmail =
      parsed.data.email !== undefined
        ? parsed.data.email && parsed.data.email.trim().length > 0
          ? parsed.data.email.trim().toLowerCase()
          : null
        : existing.email

    const updated = await withTransaction(async (tx) => {
      const [row] = await tx
        .update(customers)
        .set({
          ...(parsed.data.fullName !== undefined
            ? { fullName: parsed.data.fullName }
            : {}),
          phoneE164: nextPhoneE164,
          whatsappE164: nextWhatsappE164,
          secondaryPhonesJson: nextSecondary,
          email: nextEmail,
          ...(parsed.data.city !== undefined ? { city: parsed.data.city } : {}),
          ...(parsed.data.country !== undefined
            ? { country: parsed.data.country }
            : {}),
          ...(parsed.data.customerType !== undefined
            ? { customerType: parsed.data.customerType }
            : {}),
          ...(parsed.data.preferredGatewayId !== undefined
            ? { preferredGatewayId: parsed.data.preferredGatewayId }
            : {}),
          ...(parsed.data.assignedStaffId !== undefined
            ? { assignedStaffId: parsed.data.assignedStaffId }
            : {}),
          ...(parsed.data.notes !== undefined
            ? { notes: parsed.data.notes }
            : {}),
        })
        .where(eq(customers.id, existing.id))
        .returning()

      if (!row) {
        throw new Error("Customer update returned no row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customer_updated",
        entityType: "customer",
        entityId: row.id,
        beforeJson: {
          fullName: existing.fullName,
          phoneE164: existing.phoneE164,
          whatsappE164: existing.whatsappE164,
          secondaryPhonesJson: existing.secondaryPhonesJson,
          customerType: existing.customerType,
        },
        afterJson: {
          fullName: row.fullName,
          phoneE164: row.phoneE164,
          whatsappE164: row.whatsappE164,
          secondaryPhonesJson: row.secondaryPhonesJson,
          customerType: row.customerType,
        },
      })

      return row
    })

    revalidatePath("/admin/desk/customers")
    return {
      ok: true,
      data: mapCustomerRowToSummary(
        updated,
        0,
        0,
        session.user.role === "super_admin"
      ),
    }
  } catch (err) {
    console.error("[customers] updateCustomerAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to update customer right now. Please try again.",
    }
  }
}

/**
 * Atomic multi-SIM customer merge (`RT-09`, `super_admin` ONLY).
 * Repoints applications, quotes, generated docs, and contact messages while
 * preserving all source phone numbers inside `target.secondaryPhonesJson`.
 */
export async function mergeCustomersAction(
  input: unknown
): Promise<CustomerActionResult<MergeCustomersSummary>> {
  let session: Awaited<ReturnType<typeof requireSuperAdmin>>
  try {
    session = await requireSuperAdmin()
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Forbidden: Super Admin required"
    return {
      ok: false,
      status: message.startsWith("Unauthorized") ? 401 : 403,
      error: message,
    }
  }

  const parsed = mergeCustomersSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error:
        parsed.error.issues[0]?.message ??
        "Source and target customer IDs must be valid and distinct.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const { sourceCustomerId, targetCustomerId } = parsed.data

  try {
    const result = await withTransaction(async (tx) => {
      const [source] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, sourceCustomerId))
        .limit(1)
      const [target] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, targetCustomerId))
        .limit(1)

      if (!source || !target) {
        return {
          ok: false as const,
          status: 404,
          error: "Source or target customer record was not found.",
        }
      }

      if (source.mergedIntoCustomerId || target.mergedIntoCustomerId) {
        return {
          ok: false as const,
          status: 422,
          error:
            "Neither customer record can already be merged into another profile.",
        }
      }

      const phoneUnion = new Set<string>([
        ...parseStringArrayJsonb(target.secondaryPhonesJson),
        source.phoneE164,
        ...(source.whatsappE164 ? [source.whatsappE164] : []),
        ...parseStringArrayJsonb(source.secondaryPhonesJson),
      ])
      phoneUnion.delete(target.phoneE164)
      const mergedSecondaryPhones = Array.from(phoneUnion).filter(Boolean)

      const repointedApps = await tx
        .update(applications)
        .set({ customerId: targetCustomerId })
        .where(eq(applications.customerId, sourceCustomerId))
        .returning({ id: applications.id })

      const repointedQuotes = await tx
        .update(customerQuotes)
        .set({ customerId: targetCustomerId })
        .where(eq(customerQuotes.customerId, sourceCustomerId))
        .returning({ id: customerQuotes.id })

      const repointedDocs = await tx
        .update(generatedDocuments)
        .set({ customerId: targetCustomerId })
        .where(eq(generatedDocuments.customerId, sourceCustomerId))
        .returning({ id: generatedDocuments.id })

      const repointedMessages = await tx
        .update(contactMessages)
        .set({ customerId: targetCustomerId })
        .where(eq(contactMessages.customerId, sourceCustomerId))
        .returning({ id: contactMessages.id })

      await tx
        .update(customers)
        .set({ secondaryPhonesJson: mergedSecondaryPhones })
        .where(eq(customers.id, targetCustomerId))

      await tx
        .update(customers)
        .set({ mergedIntoCustomerId: targetCustomerId })
        .where(eq(customers.id, sourceCustomerId))

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "customers_merged",
        entityType: "customer",
        entityId: targetCustomerId,
        beforeJson: {
          sourceCustomerId,
          sourcePhoneE164: source.phoneE164,
          targetSecondaryPhones: target.secondaryPhonesJson,
        },
        afterJson: {
          sourceCustomerId,
          targetCustomerId,
          mergedSecondaryPhones,
          repointedApplications: repointedApps.length,
          repointedQuotes: repointedQuotes.length,
          repointedDocuments: repointedDocs.length,
          repointedMessages: repointedMessages.length,
        },
      })

      return {
        ok: true as const,
        data: {
          sourceCustomerId,
          targetCustomerId,
          repointedApplications: repointedApps.length,
          repointedQuotes: repointedQuotes.length,
          repointedDocuments: repointedDocs.length,
          repointedMessages: repointedMessages.length,
          mergedSecondaryPhones,
        },
      }
    })

    if (result.ok) {
      revalidatePath("/admin/desk/customers")
      revalidatePath("/admin/desk/quotes")
    }
    return result
  } catch (err) {
    console.error("[customers] mergeCustomersAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to merge customer records right now. Please try again.",
    }
  }
}
