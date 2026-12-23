import crypto from "node:crypto"
import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import { resolveVendorAdapter } from "@/lib/domain/vendor-registry"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"
import {
  scrubSensitiveFreeText,
  vendorSyncRunLogSchema,
} from "@/lib/validations/vendor-sync"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_RUN_LOG_BODY_BYTES = 128 * 1024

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

function sanitizeErrorSummary(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null
  const cleaned = scrubSensitiveFreeText(raw).trim().slice(0, 2000)
  return cleaned || null
}

/**
 * Server-Side Vendor Sync Run Telemetry Endpoint (`POST /api/admin/vendor-sync/runs`, `Spec 0063` AC-3):
 * Persists runner phase metrics, HTTP statuses, cooldowns, quarantine counts, and drop-breaker
 * verdicts into `vendor_sync_runs`.
 */
export async function POST(request: Request) {
  const configuredToken = process.env.VENDOR_SYNC_TOKEN?.trim() ?? ""
  const bearerToken = extractBearerToken(request.headers.get("authorization"))
  const clientIp = extractClientIp(request.headers)

  let actorId: string | null = null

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
            "Forbidden: Super Administrator privilege required for vendor sync run logging.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      )
    }
    actorId = adminSession.user.id
  }

  const rawContentLength = request.headers.get("content-length")
  if (rawContentLength) {
    const declaredBytes = Number.parseInt(rawContentLength, 10)
    if (
      Number.isFinite(declaredBytes) &&
      declaredBytes > MAX_RUN_LOG_BODY_BYTES
    ) {
      return NextResponse.json(
        { success: false, error: "Payload too large (max 128KB)." },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      )
    }
  }

  let rawText: string
  try {
    rawText = await request.text()
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    )
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_RUN_LOG_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: "Payload too large (max 128KB)." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    )
  }

  let body: unknown
  try {
    body = JSON.parse(rawText) as unknown
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON request body." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    )
  }

  const parsed = vendorSyncRunLogSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          "Run log payload failed schema validation.",
      },
      { status: 422, headers: { "Cache-Control": "no-store" } }
    )
  }

  const rateLimit = await enforceRateLimit(
    "admin:vendor-sync-runs",
    `${actorId ?? "bearer"}:${parsed.data.vendor}`,
    {
      max: 120,
      windowSec: 60,
    }
  )
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Rate limit exceeded for vendor sync runs. Retry in ${rateLimit.retryAfterSec}s.`,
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
          error: `Supplier not found for vendor adapter '${adapter}'.`,
        },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      )
    }

    const [inserted] = await db
      .insert(schema.vendorSyncRuns)
      .values({
        runId: parsed.data.runId,
        supplierId: supplier.id,
        triggerKind: parsed.data.triggerKind,
        phase: parsed.data.phase,
        status: parsed.data.status,
        startedAt: parsed.data.startedAtIso
          ? new Date(parsed.data.startedAtIso)
          : new Date(),
        finishedAt: parsed.data.finishedAtIso
          ? new Date(parsed.data.finishedAtIso)
          : null,
        httpStatus: parsed.data.httpStatus ?? null,
        cooldownUntil: parsed.data.cooldownUntilIso
          ? new Date(parsed.data.cooldownUntilIso)
          : null,
        itemsFetched: parsed.data.itemsFetched,
        itemsChanged: parsed.data.itemsChanged,
        itemsPublished: parsed.data.itemsPublished,
        itemsStaged: parsed.data.itemsStaged,
        itemsQuarantined: parsed.data.itemsQuarantined,
        itemsClosed: parsed.data.itemsClosed,
        dropRatioPrev: parsed.data.dropRatioPrev ?? null,
        dropRatioCurr: parsed.data.dropRatioCurr ?? null,
        errorSummary: sanitizeErrorSummary(parsed.data.errorSummary),
        failureKind: parsed.data.failureKind ?? null,
        warningsJson: parsed.data.warningsJson ?? null,
        metricsJson: parsed.data.metricsJson ?? {},
      })
      .returning({ id: schema.vendorSyncRuns.id })

    if (!inserted) {
      return NextResponse.json(
        { success: false, error: "Failed to persist vendor sync run log." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      )
    }

    return NextResponse.json(
      { success: true, id: inserted.id },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    )
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to persist vendor sync run log.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}
