import crypto from "node:crypto"
import { revalidatePath } from "next/cache"
import { NextResponse } from "next/server"
import { withTransaction } from "@/db"
import { recordAuditLog } from "@/lib/audit-log"
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import {
  buildQuarantinedSyncItemEntry,
  ingestVendorSyncPayloadTx,
  type QuarantinedSyncItemInput,
} from "@/lib/domain/vendor-sync"
import type { V2SyncBridgeSummary } from "@/lib/v2-engine/v2-sync-bridge"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"
import { revalidateInventorySeoPaths } from "@/lib/seo/revalidate-public"
import {
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  evaluatePackageQuarantineReason,
  evaluateTicketQuarantineReason,
  getTodayPktDateString,
  vendorSyncEnvelopeSchema,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
} from "@/lib/validations/vendor-sync"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_VENDOR_SYNC_BODY_BYTES = Math.floor(3.5 * 1024 * 1024) // 3.5 MB (under Vercel 4.5 MB limit)

function parseOptionalBooleanFlag(raw: string | null): boolean | undefined {
  if (raw === null) return undefined
  const normalized = raw.trim().toLowerCase()
  if (normalized === "true" || normalized === "1") return true
  if (normalized === "false" || normalized === "0") return false
  return undefined
}

function resolveAutoPublishOverrides(request: Request): {
  legacyAutoPublish: boolean | undefined
  autoPublishPackages: boolean | undefined
  autoPublishTickets: boolean | undefined
} {
  const urlFlag = new URL(request.url, "http://localhost").searchParams.get(
    "autoPublish"
  )
  const legacyHeaderFlag = request.headers.get("x-auto-publish")
  const legacyAutoPublish =
    parseOptionalBooleanFlag(urlFlag) ??
    parseOptionalBooleanFlag(legacyHeaderFlag)
  const autoPublishPackages = parseOptionalBooleanFlag(
    request.headers.get("x-auto-publish-packages")
  )
  const autoPublishTickets = parseOptionalBooleanFlag(
    request.headers.get("x-auto-publish-tickets")
  )
  return {
    legacyAutoPublish,
    autoPublishPackages,
    autoPublishTickets,
  }
}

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
 * Vendor MCP Sync Ingestion Endpoint (`POST /api/admin/vendor-sync`, `Spec 0032`):
 * Authorizes either:
 * 1. `Authorization: Bearer <VENDOR_SYNC_TOKEN>` (length >= 24, constant-time compared), or
 * 2. Active Better Auth `super_admin` session (`staff` receives `403`).
 */
export async function POST(request: Request) {
  const configuredToken = process.env.VENDOR_SYNC_TOKEN?.trim() ?? ""
  const bearerToken = extractBearerToken(request.headers.get("authorization"))

  let actorId: string | null = null
  let actorRole = "vendor_sync_token"

  const bearerValid =
    configuredToken.length >= 24 &&
    bearerToken !== null &&
    constantTimeTokenMatch(bearerToken, configuredToken)

  const clientIp = extractClientIp(request.headers)
  const autoPublishOverrides = resolveAutoPublishOverrides(request)
  const skipRevalidate = request.headers.get("x-skip-revalidate") === "1"
  const forceRevalidate = request.headers.get("x-force-revalidate") === "1"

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
            "Forbidden: Super Administrator privilege required for vendor sync.",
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
      declaredBytes > MAX_VENDOR_SYNC_BODY_BYTES
    ) {
      return NextResponse.json(
        { success: false, error: "Payload too large (max 3.5MB)." },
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

  if (Buffer.byteLength(rawText, "utf8") > MAX_VENDOR_SYNC_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: "Payload too large (max 3.5MB)." },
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

  const parsedEnvelope = vendorSyncEnvelopeSchema.safeParse(body)
  if (!parsedEnvelope.success) {
    return NextResponse.json(
      {
        success: false,
        error:
          parsedEnvelope.error.issues[0]?.message ||
          "Payload does not conform to al-ramlah-vendor-sync/v2.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    )
  }

  const rateLimit = await enforceRateLimit(
    "admin:vendor-sync",
    `${actorId ?? "bearer"}:${parsedEnvelope.data.vendor}`,
    {
      max: 60,
      windowSec: 60,
    }
  )
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: `Rate limit exceeded for vendor sync. Retry in ${rateLimit.retryAfterSec}s.`,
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

  // Per-row Zod + domain quarantine (Spec 0063 AC-3): isolate corrupt rows
  // without aborting healthy sibling items in the same chunk.
  const todayPktIso = getTodayPktDateString()
  const quarantinedAtIso = new Date().toISOString()
  const validPackages: AlRamlahVendorSyncPackageV2[] = []
  const validTickets: AlRamlahVendorSyncTicketV2[] = []
  const preQuarantinedItems: QuarantinedSyncItemInput[] = []

  for (const rawPkg of parsedEnvelope.data.packages) {
    const pkgParsed = alRamlahVendorSyncPackageV2Schema.safeParse(rawPkg)
    if (!pkgParsed.success) {
      const issue = pkgParsed.error.issues[0]
      const pathLabel = issue?.path?.length ? `${issue.path.join(".")}: ` : ""
      preQuarantinedItems.push(
        buildQuarantinedSyncItemEntry(
          "umrah_package",
          rawPkg,
          `Schema validation failed: ${pathLabel}${issue?.message ?? "invalid package"}`,
          quarantinedAtIso
        )
      )
      continue
    }
    const quarantineReason = evaluatePackageQuarantineReason(
      pkgParsed.data,
      todayPktIso
    )
    if (quarantineReason) {
      preQuarantinedItems.push(
        buildQuarantinedSyncItemEntry(
          "umrah_package",
          pkgParsed.data,
          quarantineReason,
          quarantinedAtIso
        )
      )
      continue
    }
    validPackages.push(pkgParsed.data)
  }

  for (const rawTicket of parsedEnvelope.data.tickets) {
    const ticketParsed = alRamlahVendorSyncTicketV2Schema.safeParse(rawTicket)
    if (!ticketParsed.success) {
      const issue = ticketParsed.error.issues[0]
      const pathLabel = issue?.path?.length ? `${issue.path.join(".")}: ` : ""
      preQuarantinedItems.push(
        buildQuarantinedSyncItemEntry(
          "group_ticket",
          rawTicket,
          `Schema validation failed: ${pathLabel}${issue?.message ?? "invalid ticket"}`,
          quarantinedAtIso
        )
      )
      continue
    }
    const quarantineReason = evaluateTicketQuarantineReason(
      ticketParsed.data,
      todayPktIso
    )
    if (quarantineReason) {
      preQuarantinedItems.push(
        buildQuarantinedSyncItemEntry(
          "group_ticket",
          ticketParsed.data,
          quarantineReason,
          quarantinedAtIso
        )
      )
      continue
    }
    validTickets.push(ticketParsed.data)
  }

  const sanitizedPayload: AlRamlahVendorSyncPayloadV2 = {
    schemaVersion: parsedEnvelope.data.schemaVersion,
    vendor: parsedEnvelope.data.vendor,
    exportedAtIso: parsedEnvelope.data.exportedAtIso,
    authHealth: parsedEnvelope.data.authHealth,
    pricingModel: parsedEnvelope.data.pricingModel,
    fulfillmentPolicy: parsedEnvelope.data.fulfillmentPolicy,
    discountCanary: parsedEnvelope.data.discountCanary,
    portalMeta: parsedEnvelope.data.portalMeta,
    churnedExternalIds: parsedEnvelope.data.churnedExternalIds,
    failedIds: parsedEnvelope.data.failedIds,
    quarantineWarnings: parsedEnvelope.data.quarantineWarnings,
    quarantinedItems: parsedEnvelope.data.quarantinedItems,
    packages: validPackages,
    tickets: validTickets,
    calculatorCatalog: parsedEnvelope.data.calculatorCatalog,
    reconciliation: parsedEnvelope.data.reconciliation,
  }

  try {
    const result = await withTransaction(async (tx) => {
      const ingestionSummary = await ingestVendorSyncPayloadTx(
        tx,
        sanitizedPayload,
        {
          autoPublish: autoPublishOverrides.legacyAutoPublish,
          autoPublishPackages: autoPublishOverrides.autoPublishPackages,
          autoPublishTickets: autoPublishOverrides.autoPublishTickets,
          preQuarantinedItems,
          todayPktIso,
          skipRevisionBump: skipRevalidate,
        }
      )

      const resolvedPkgAuto =
        ingestionSummary.autoPublishPackages ??
        autoPublishOverrides.autoPublishPackages ??
        autoPublishOverrides.legacyAutoPublish ??
        true
      const resolvedTktAuto =
        ingestionSummary.autoPublishTickets ??
        autoPublishOverrides.autoPublishTickets ??
        autoPublishOverrides.legacyAutoPublish ??
        true

      const v2SyncSummary: V2SyncBridgeSummary =
        ingestionSummary.v2SyncSummary ?? {
          flightGroupsUpserted: 0,
          packageOptionsUpserted: 0,
          stayLegsUpserted: 0,
          hotelRateCardsUpserted: 0,
          visaRateCardsUpserted: 0,
          visaRateCardsQuarantined: 0,
          transportRateCardsUpserted: 0,
          scheduleAlertsCreated: 0,
          warnings: [],
        }

      await recordAuditLog(
        {
          actorId,
          actorRole,
          action: "vendor_sync.api_ingested",
          entityType: "vendor_sync",
          entityId: ingestionSummary.supplierId,
          after: {
            ...ingestionSummary,
            v2SyncSummary,
            autoPublish: resolvedPkgAuto && resolvedTktAuto,
            autoPublishPackages: resolvedPkgAuto,
            autoPublishTickets: resolvedTktAuto,
          },
          ipAddress: clientIp,
        },
        tx
      )

      return { ingestionSummary, v2SyncSummary }
    })

    const { ingestionSummary: summary, v2SyncSummary } = result

    if (!skipRevalidate) {
      try {
        revalidatePath("/admin/inventory")
        revalidatePath("/admin/sync")
        revalidatePath("/admin/catalog")
        revalidatePath("/umrah-packages")
        revalidatePath("/umrah-packages/land-only")
        revalidatePath("/group-tickets")
      } catch {
        // Safe no-op outside Next.js incremental cache runtime
      }
      revalidateInventorySeoPaths({
        packagesMutated:
          forceRevalidate ||
          summary.autoPublishedPackages > 0 ||
          summary.autoUpdatedPackages > 0 ||
          (summary.closedMissingPackages ?? 0) > 0 ||
          (summary.closedMissingDepartures ?? 0) > 0,
        ticketsMutated:
          forceRevalidate ||
          summary.autoPublishedTickets > 0 ||
          summary.autoUpdatedTickets > 0 ||
          (summary.closedMissingTickets ?? 0) > 0,
        hotelsMutated:
          forceRevalidate ||
          summary.syncedHotels > 0 ||
          (summary.syncedCatalogRates ?? 0) > 0,
      })
    }

    const resolvedAutoPublishPackages =
      summary.autoPublishPackages ??
      autoPublishOverrides.autoPublishPackages ??
      autoPublishOverrides.legacyAutoPublish ??
      true
    const resolvedAutoPublishTickets =
      summary.autoPublishTickets ??
      autoPublishOverrides.autoPublishTickets ??
      autoPublishOverrides.legacyAutoPublish ??
      true
    const resolvedAutoPublish =
      resolvedAutoPublishPackages && resolvedAutoPublishTickets

    return NextResponse.json(
      {
        success: true,
        ...summary,
        v2SyncSummary,
        quarantinedRefs: summary.quarantinedRefs,
        autoPublish: resolvedAutoPublish,
        autoPublishPackages: resolvedAutoPublishPackages,
        autoPublishTickets: resolvedAutoPublishTickets,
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
            : "Failed to ingest vendor sync payload.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}
