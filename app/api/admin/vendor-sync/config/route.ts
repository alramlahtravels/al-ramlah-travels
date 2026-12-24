import crypto from "node:crypto"
import { asc, eq, ne } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import { getCurrentInventoryRevision } from "@/lib/domain/inventory-revision"
import { adapterToVendorKey } from "@/lib/domain/vendor-sync"
import { enforceRateLimit, extractClientIp } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"
export const maxDuration = 60

function formatPktNowIso(now: Date = new Date()): string {
  const pkt = new Date(now.getTime() + 5 * 60 * 60 * 1000)
  const y = String(pkt.getUTCFullYear()).padStart(4, "0")
  const m = String(pkt.getUTCMonth() + 1).padStart(2, "0")
  const d = String(pkt.getUTCDate()).padStart(2, "0")
  const hh = String(pkt.getUTCHours()).padStart(2, "0")
  const mm = String(pkt.getUTCMinutes()).padStart(2, "0")
  const ss = String(pkt.getUTCSeconds()).padStart(2, "0")
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+05:00`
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
 * Live Vendor Sync Configuration Endpoint (`GET /api/admin/vendor-sync/config`, `Spec 0046`, `E-010`, `E-038`):
 * Returns active/configured supplier commission & markup settings from PostgreSQL so
 * remote runners stay in sync without reading `.env` files or direct DB sockets.
 */
export async function GET(request: Request) {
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
            "Forbidden: Super Administrator privilege required for vendor sync config.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      )
    }
    actorId = adminSession.user.id
  }

  const rateLimit = await enforceRateLimit(
    "admin:vendor-sync-config",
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
        error: `Rate limit exceeded for vendor sync config. Retry in ${rateLimit.retryAfterSec}s.`,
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
    const [rows, settingsRows, inventoryRevision] = await Promise.all([
      db
        .select({
          id: schema.suppliers.id,
          slug: schema.suppliers.slug,
          vendorAdapter: schema.suppliers.vendorAdapter,
          supplierTier: schema.suppliers.supplierTier,
          priorityRank: schema.suppliers.priorityRank,
          defaultPriceBasis: schema.suppliers.defaultPriceBasis,
          supportsCommissionDeduction:
            schema.suppliers.supportsCommissionDeduction,
          commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr:
            schema.suppliers.ticketUmrahCommissionDeductionPkr,
          ticketOtherCommissionDeductionPkr:
            schema.suppliers.ticketOtherCommissionDeductionPkr,
          umrahMarkupMode: schema.suppliers.umrahMarkupMode,
          umrahMarkupValue: schema.suppliers.umrahMarkupValue,
          ticketMarkupMode: schema.suppliers.ticketMarkupMode,
          ticketMarkupValue: schema.suppliers.ticketMarkupValue,
          infantMarkupMode: schema.suppliers.infantMarkupMode,
          infantMarkupValue: schema.suppliers.infantMarkupValue,
          cwbMarkupValue: schema.suppliers.cwbMarkupValue,
          seatFulfillmentMode: schema.suppliers.seatFulfillmentMode,
          bankSettlementReady: schema.suppliers.bankSettlementReady,
          holdPolicySummary: schema.suppliers.holdPolicySummary,
          requiresPortal2fa: schema.suppliers.requiresPortal2fa,
          autoUpdatePublishedOnSync: schema.suppliers.autoUpdatePublishedOnSync,
          autoPublishNewItems: schema.suppliers.autoPublishNewItems,
          autoPublishPackages: schema.suppliers.autoPublishPackages,
          autoPublishTickets: schema.suppliers.autoPublishTickets,
          isActive: schema.suppliers.isActive,
        })
        .from(schema.suppliers)
        .where(ne(schema.suppliers.vendorAdapter, "manual"))
        .orderBy(asc(schema.suppliers.slug)),
      db
        .select({
          id: schema.vendorSyncSettings.id,
          globalEnabled: schema.vendorSyncSettings.globalEnabled,
          windowStartPkt: schema.vendorSyncSettings.windowStartPkt,
          windowEndPkt: schema.vendorSyncSettings.windowEndPkt,
          cadenceMinutes: schema.vendorSyncSettings.cadenceMinutes,
          dropBreakerRatio: schema.vendorSyncSettings.dropBreakerRatio,
          dropBreakerConfirmations:
            schema.vendorSyncSettings.dropBreakerConfirmations,
        })
        .from(schema.vendorSyncSettings)
        .where(eq(schema.vendorSyncSettings.id, "default"))
        .limit(1),
      getCurrentInventoryRevision(db),
    ])

    const vendors = rows
      .map((r) => {
        const vendor = adapterToVendorKey(r.vendorAdapter)
        if (!vendor) return null
        return {
          vendor,
          supplierId: r.id,
          slug: r.slug,
          vendorAdapter: r.vendorAdapter,
          supplierTier: r.supplierTier,
          priorityRank: r.priorityRank,
          defaultPriceBasis: r.defaultPriceBasis,
          supportsCommissionDeduction: r.supportsCommissionDeduction,
          commissionDeductionPkr: r.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr:
            r.ticketUmrahCommissionDeductionPkr ?? 0,
          ticketOtherCommissionDeductionPkr:
            r.ticketOtherCommissionDeductionPkr ?? 0,
          umrahMarkupMode: r.umrahMarkupMode,
          umrahMarkupValue: r.umrahMarkupValue,
          ticketMarkupMode: r.ticketMarkupMode,
          ticketMarkupValue: r.ticketMarkupValue,
          infantMarkupMode: r.infantMarkupMode,
          infantMarkupValue: r.infantMarkupValue,
          cwbMarkupValue: r.cwbMarkupValue,
          seatFulfillmentMode: r.seatFulfillmentMode,
          bankSettlementReady: r.bankSettlementReady,
          holdPolicySummary: r.holdPolicySummary,
          requiresPortal2fa: r.requiresPortal2fa,
          autoUpdatePublishedOnSync: r.autoUpdatePublishedOnSync,
          autoPublishNewItems: r.autoPublishNewItems,
          autoPublishPackages: r.autoPublishPackages,
          autoPublishTickets: r.autoPublishTickets,
          isActive: r.isActive,
        }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

    const settingsRow = settingsRows[0]
    const syncSettings = settingsRow
      ? {
          id: settingsRow.id,
          globalEnabled: settingsRow.globalEnabled,
          windowStartPkt: settingsRow.windowStartPkt,
          windowEndPkt: settingsRow.windowEndPkt,
          cadenceMinutes: settingsRow.cadenceMinutes,
          dropBreakerRatio: settingsRow.dropBreakerRatio,
          dropBreakerConfirmations: settingsRow.dropBreakerConfirmations,
        }
      : {
          id: "default",
          globalEnabled: false,
          windowStartPkt: "09:00",
          windowEndPkt: "23:00",
          cadenceMinutes: 45,
          dropBreakerRatio: 0.5,
          dropBreakerConfirmations: 2,
        }

    const serverPktNowIso = formatPktNowIso()

    return NextResponse.json(
      {
        success: true,
        vendors,
        serverPktNowIso,
        inventoryRevision,
        syncSettings,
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
            : "Failed to load vendor sync configuration.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}
