import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { suppliers } from "@/db/schema/suppliers"
import type { Session } from "@/lib/auth"

/**
 * Strict lowercase tag format (`^[a-z0-9:_-]{3,120}$`) enforced on Realtime subscriptions (`T-090`).
 */
const STRICT_LOWERCASE_TAG_REGEX = /^[a-z0-9:_-]{3,120}$/
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const ALLOWED_REALTIME_TAG_PREFIXES = ["vendor-sync:"] as const

export const SUPER_ADMIN_ONLY_TAG_PREFIXES = ["vendor-sync:"] as const

/**
 * Only UI-observable durable tasks may have Realtime tokens minted or run outputs read (`A02-012`).
 * Internal maintenance crons (`pii-and-media-retention-purge`, `sla-overdue-quote-monitor`, etc.)
 * are blocked from client subscription.
 */
export const ALLOWED_OBSERVABLE_TASK_IDS = new Set<string>()

export const realtimeRunIdSchema = z
  .string()
  .trim()
  .min(4, "Valid Trigger runId is required")
  .max(128, "Run ID exceeds maximum length")
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid runId format")
  .refine((val) => val.toLowerCase() !== "latest", {
    message: 'Unscoped "latest" run lookup is forbidden',
  })

export const batchRealtimeRunIdsSchema = z
  .array(realtimeRunIdSchema)
  .min(1, "At least one runId is required")
  .max(25, "At most 25 runIds can be authorized per batch")

export const listActiveRunsInputSchema = z.union([
  z.array(z.string().min(1)).min(1).max(10),
  z.object({
    tags: z.array(z.string().min(1)).min(1).max(10),
    limit: z.number().int().min(1).max(20).optional(),
  }),
])

/**
 * Validates that a Realtime tag matches `^[a-z0-9:_-]{3,120}$` AND begins with an
 * allowlisted entity prefix (`vendor-sync:`) (`T-090`).
 */
export function isValidRealtimeTagFormat(rawTag: string): boolean {
  const tag = rawTag.trim()
  if (tag.length < 3 || tag.length > 120) {
    return false
  }

  if (!STRICT_LOWERCASE_TAG_REGEX.test(tag)) {
    return false
  }

  const matchedPrefix = ALLOWED_REALTIME_TAG_PREFIXES.find((prefix) =>
    tag.startsWith(prefix)
  )
  if (!matchedPrefix) {
    return false
  }

  const entityRef = tag.slice(matchedPrefix.length)
  return entityRef.length >= 1 && !entityRef.includes(":")
}

export type TagAuthorizationResult =
  | { ok: true; normalizedTag: string; prefix: string; entityRef: string }
  | { ok: false; error: string }

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value)
}

/**
 * Verifies tag format, allowlisted prefix, role gates (`super_admin` required for `vendor-sync:` tags),
 * AND PostgreSQL entity existence/ownership before minting a Trigger Realtime token (`T-090`).
 */
export async function verifyRealtimeTagAuthorization(
  rawTag: string,
  session: Pick<Session, "user">
): Promise<TagAuthorizationResult> {
  const tag = rawTag.trim()
  if (!isValidRealtimeTagFormat(tag)) {
    return {
      ok: false,
      error: `Forbidden: Invalid or unallowlisted realtime tag "${rawTag}"`,
    }
  }

  const matchedPrefix = ALLOWED_REALTIME_TAG_PREFIXES.find((prefix) =>
    tag.startsWith(prefix)
  )!
  const entityRef = tag.slice(matchedPrefix.length)
  const isSuperAdmin = session.user.role === "super_admin"

  if (
    SUPER_ADMIN_ONLY_TAG_PREFIXES.some((prefix) => matchedPrefix === prefix) &&
    !isSuperAdmin
  ) {
    return {
      ok: false,
      error:
        "Forbidden: Super Administrator privilege required for vendor sync telemetry",
    }
  }

  switch (matchedPrefix) {
    case "vendor-sync:": {
      if (entityRef === "all") {
        return {
          ok: true,
          normalizedTag: tag,
          prefix: matchedPrefix,
          entityRef,
        }
      }
      const [supplierRow] = await db
        .select({ id: suppliers.id })
        .from(suppliers)
        .where(
          isUuid(entityRef)
            ? eq(suppliers.id, entityRef)
            : eq(suppliers.slug, entityRef)
        )
        .limit(1)
      if (!supplierRow) {
        return {
          ok: false,
          error: "Forbidden: Referenced supplier does not exist",
        }
      }
      return { ok: true, normalizedTag: tag, prefix: matchedPrefix, entityRef }
    }

    default:
      return {
        ok: false,
        error: `Forbidden: Unrecognized realtime tag prefix "${matchedPrefix}"`,
      }
  }
}

export async function verifyRealtimeTagsBatchAuthorization(
  rawTags: string[],
  session: Pick<Session, "user">
): Promise<{ ok: true; validTags: string[] } | { ok: false; error: string }> {
  const validTags: string[] = []
  for (const rawTag of rawTags) {
    const check = await verifyRealtimeTagAuthorization(rawTag, session)
    if (!check.ok) {
      return { ok: false, error: check.error }
    }
    validTags.push(check.normalizedTag)
  }
  return { ok: true, validTags }
}
