import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { withTransaction } from "@/db"
import { recordAuditLog } from "@/lib/audit-log"
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import { bumpInventoryRevisionTx } from "@/lib/domain/inventory-revision"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"
import {
  INVENTORY_REVALIDATED_HUBS,
  PUBLIC_CACHE_TAGS,
  revalidateInventorySeoPaths,
} from "@/lib/seo/revalidate-public"
import { vendorSyncRevalidateSchema } from "@/lib/validations/vendor-sync"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_REVALIDATE_BODY_BYTES = 16 * 1024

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
 * Atomic Inventory Revision Bump & Revalidation Endpoint (`POST /api/admin/vendor-sync/revalidate`, `Spec 0068` `AC-4`):
 * Atomically bumps `agency_settings.inventory_revision` and revalidates Next.js ISR tags/paths
 * after multi-chunk drip sync pushes (which defer per-chunk revision bumps via `x-skip-revalidate: 1`)
 * or after Trigger.dev nightly expired-inventory closure sweeps.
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
            "Forbidden: Super Administrator privilege required to revalidate vendor inventory.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      )
    }
    actorId = adminSession.user.id
    actorRole = adminSession.user.role
  }

  const rawContentLength = request.headers.get("content-length")
  if (rawContentLength) {
    const declaredBytes = Number.parseInt(rawContentLength, 10)
    if (
      Number.isFinite(declaredBytes) &&
      declaredBytes > MAX_REVALIDATE_BODY_BYTES
    ) {
      return NextResponse.json(
        { success: false, error: "Payload too large (max 16KB)." },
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

  if (Buffer.byteLength(rawText, "utf8") > MAX_REVALIDATE_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: "Payload too large (max 16KB)." },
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

  const parsed = vendorSyncRevalidateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          "Revalidate payload failed schema validation.",
      },
      { status: 422, headers: { "Cache-Control": "no-store" } }
    )
  }

  const rateLimit = await enforceRateLimit(
    "admin:vendor-sync-revalidate",
    actorId ?? `bearer:${clientIp}`,
    {
      max: 60,
      windowSec: 60,
    }
  )
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Rate limit exceeded for vendor sync revalidation. Retry in ${rateLimit.retryAfterSec}s.`,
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
    const inventoryRevision = await withTransaction(async (tx) => {
      const nextRevision = await bumpInventoryRevisionTx(tx)
      await recordAuditLog(
        {
          actorId,
          actorRole,
          action: "vendor_sync.revalidate",
          entityType: "vendor_sync",
          entityId: "inventory_revision",
          after: {
            packagesMutated: parsed.data.packagesMutated,
            ticketsMutated: parsed.data.ticketsMutated,
            hotelsMutated: parsed.data.hotelsMutated,
            reason: parsed.data.reason,
            inventoryRevision: nextRevision,
          },
          ipAddress: clientIp,
        },
        tx
      )
      return nextRevision
    })

    const adminPaths = ["/admin/inventory", "/admin/sync", "/admin/catalog"] as const
    for (const adminPath of adminPaths) {
      try {
        revalidatePath(adminPath)
      } catch {
        // Safe no-op outside Next.js incremental cache runtime
      }
    }

    revalidateInventorySeoPaths({
      packagesMutated: parsed.data.packagesMutated,
      ticketsMutated: parsed.data.ticketsMutated,
      hotelsMutated: parsed.data.hotelsMutated,
    })

    const revalidatedTags: string[] = [PUBLIC_CACHE_TAGS.flightMatrix]
    if (parsed.data.packagesMutated) {
      revalidatedTags.push(PUBLIC_CACHE_TAGS.packages)
    }
    if (parsed.data.ticketsMutated) {
      revalidatedTags.push(PUBLIC_CACHE_TAGS.tickets)
    }
    if (parsed.data.hotelsMutated) {
      revalidatedTags.push(PUBLIC_CACHE_TAGS.hotels)
    }

    const revalidatedPaths: string[] = [
      ...adminPaths,
      ...INVENTORY_REVALIDATED_HUBS,
    ]

    return NextResponse.json(
      {
        success: true,
        revalidatedTags,
        revalidatedPaths,
        inventoryRevision,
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
            : "Failed to revalidate vendor sync inventory.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}
