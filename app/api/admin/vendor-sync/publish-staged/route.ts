import crypto from "node:crypto"
import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { db, withTransaction } from "@/db"
import * as schema from "@/db/schema"
import { recordAuditLog } from "@/lib/audit-log"
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import { resolveVendorAdapter } from "@/lib/domain/vendor-registry"
import { autoPublishStagedSyncItemsTx } from "@/lib/domain/vendor-sync"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"
import { revalidateInventorySeoPaths } from "@/lib/seo/revalidate-public"
import { publishStagedVendorSyncSchema } from "@/lib/validations/vendor-sync"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_BODY_BYTES = 64 * 1024

function constantTimeTokenMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8")
  const b = Buffer.from(expected, "utf8")
  if (a.length === 0 || a.length !== b.length) {
    return false
  }
  return crypto.timingSafeEqual(a, b)
}

function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim())
  return match?.[1]?.trim() || null
}

/**
 * Staged Vendor Sync Auto-Publish Endpoint (`POST /api/admin/vendor-sync/publish-staged`, `Spec 0063` AC-3):
 * Runs `autoPublishStagedSyncItemsTx` under per-supplier PostgreSQL advisory locks so concurrent
 * live ingests and staged publishes serialize cleanly.
 */
export async function POST(request: Request) {
  const configuredToken = process.env.VENDOR_SYNC_TOKEN?.trim() ?? ""
  const bearerToken = extractBearerToken(request.headers.get("authorization"))
  const clientIp = extractClientIp(request.headers)

  let actorId: string | null = null
  let actorRole = "vendor_sync_token"

  const bearerValid =
    configuredToken.length >= 24 &&
    bearerToken !== null &&
    constantTimeTokenMatch(bearerToken, configuredToken)

  if (!bearerValid) {
    let adminSession: Awaited<ReturnType<typeof getAuthenticatedAdminOrNull>> =
      null
    let forbiddenErrorMessage: string | null = null

    try {
      adminSession = await getAuthenticatedAdminOrNull(request.headers)
    } catch (authErr: unknown) {
      forbiddenErrorMessage =
        authErr instanceof Error ? authErr.message : "Forbidden"
    }

    if (
      forbiddenErrorMessage ||
      !adminSession ||
      adminSession.user.role !== "super_admin"
    ) {
      const unauthRateLimit = await enforceRateLimit(
        "admin:vendor-sync-unauth",
        clientIp,
        {
          max: 15,
          windowSec: 60,
        }
      )
      if (!unauthRateLimit.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: `Too many failed authentication attempts. Retry in ${unauthRateLimit.retryAfterSec}s.`,
          },
          {
            status: 429,
            headers: {
              "Cache-Control": "no-store",
              "Retry-After": String(unauthRateLimit.retryAfterSec),
            },
          }
        )
      }

      if (forbiddenErrorMessage) {
        return NextResponse.json(
          { success: false, error: forbiddenErrorMessage },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        )
      }
      if (!adminSession) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Unauthorized: super_admin session or valid bearer token required.",
          },
          { status: 401, headers: { "Cache-Control": "no-store" } }
        )
      }
      return NextResponse.json(
        {
          success: false,
          error:
            "Forbidden: Super Administrator privilege required to publish staged sync items.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      )
    }
    actorId = adminSession.user.id
    actorRole = adminSession.user.role
  }

  const rawContentLength = request.headers.get("content-length")
  if (rawContentLength) {
    const declaredBytes = Number(rawContentLength)
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: "Payload too large (max 64KB)." },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      )
    }
  }

  let rawText = ""
  try {
    rawText = await request.text()
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    )
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: "Payload too large (max 64KB)." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    )
  }

  let body: unknown = {}
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText) as unknown
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      )
    }
  }

  const parsed = publishStagedVendorSyncSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          "Request body failed schema validation.",
      },
      { status: 422, headers: { "Cache-Control": "no-store" } }
    )
  }

  const rateLimit = await enforceRateLimit(
    "admin:vendor-sync-publish-staged",
    `${actorId ?? "bearer"}:${parsed.data.vendor ?? parsed.data.supplierId ?? "all"}`,
    {
      max: 30,
      windowSec: 60,
    }
  )
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Rate limit exceeded for publish-staged. Retry in ${rateLimit.retryAfterSec}s.`,
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rateLimit.retryAfterSec),
        },
      }
    )
  }

  try {
    let targetSupplierId: string | undefined = parsed.data.supplierId
    if (targetSupplierId) {
      const [supplier] = await db
        .select({ id: schema.suppliers.id })
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, targetSupplierId))
        .limit(1)

      if (!supplier) {
        return NextResponse.json(
          { success: false, error: "Supplier not found." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        )
      }
    } else if (parsed.data.vendor) {
      const adapter = resolveVendorAdapter(parsed.data.vendor)
      if (!adapter) {
        return NextResponse.json(
          {
            success: false,
            error: `Unsupported vendor '${parsed.data.vendor}'.`,
          },
          { status: 422, headers: { "Cache-Control": "no-store" } }
        )
      }
      const [supplier] = await db
        .select({ id: schema.suppliers.id })
        .from(schema.suppliers)
        .where(eq(schema.suppliers.vendorAdapter, adapter))
        .limit(1)

      if (!supplier) {
        return NextResponse.json(
          {
            success: false,
            error: `Supplier not found for vendor '${parsed.data.vendor}'.`,
          },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        )
      }
      targetSupplierId = supplier.id
    }

    const summary = await withTransaction(async (tx) => {
      const result = await autoPublishStagedSyncItemsTx(tx, {
        supplierId: targetSupplierId,
        itemKind: parsed.data.itemKind,
        maxItems: parsed.data.maxItems,
        cursor: parsed.data.cursor,
        normalizeExistingPrefixes: parsed.data.cursor
          ? false
          : parsed.data.normalizeExistingPrefixes,
      })

      await recordAuditLog(
        {
          actorId,
          actorRole,
          action: "vendor_sync.publish_staged",
          entityType: "vendor_sync",
          entityId: targetSupplierId ?? "all_suppliers",
          after: {
            ...result,
            vendor: parsed.data.vendor ?? null,
            itemKind: parsed.data.itemKind ?? null,
            maxItems: parsed.data.maxItems,
            cursor: parsed.data.cursor ?? null,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return result
    })

    const packagesMutated = summary.publishedPackages > 0
    const ticketsMutated = summary.publishedTickets > 0
    const hotelsMutated = summary.cleanedHotels > 0
    if (packagesMutated || ticketsMutated || hotelsMutated) {
      try {
        revalidatePath("/admin/inventory")
        revalidatePath("/admin/sync")
        revalidatePath("/admin/catalog")
      } catch {
        // Safe no-op outside Next.js incremental cache runtime
      }
      revalidateInventorySeoPaths({
        packagesMutated,
        ticketsMutated,
        hotelsMutated,
      })
    }

    return NextResponse.json(
      {
        success: true,
        published: summary.publishedPackages + summary.publishedTickets,
        hasMore: summary.hasMore,
        nextCursor: summary.nextCursor,
        summary,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    )
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to publish staged vendor sync items.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}
