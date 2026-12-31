"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db, withTransaction } from "@/db"
import { auditLogs } from "@/db/schema/audit-logs"
import { liveGdsQuotes } from "@/db/schema/crm-quotes"
import { groupTickets } from "@/db/schema/packages"
import { umrahPackageOptions } from "@/db/schema/packages-v2"
import { suppliers } from "@/db/schema/suppliers"
import { requireAdmin } from "@/lib/auth-guard"
import {
  fetchLiveGdsCalendar,
  fetchLiveGdsFareRules,
  getStoredLiveGdsOffer,
  redactLiveGdsSearchForRole,
  scrubVendorNamesForStaff,
  searchLiveGdsFlights,
} from "@/lib/gds/orchestrator"
import type {
  LiveGdsCalendarResponse,
  LiveGdsEngineAdapter,
  LiveGdsFareRulesResponse,
  McpDaemonAdapter,
  RedactedLiveGdsSearchResponse,
} from "@/lib/gds/types"
import {
  redactLiveVerifyForRole,
  verifyLiveInventoryOffer,
  type LiveVerifyRoomTier,
  type RedactedLiveVerifyResult,
  type VerifyLiveInventoryOfferInput,
} from "@/lib/v2-engine/live-verify"
import { V2_VENDOR_POLICIES } from "@/lib/v2-engine/vendor-policy"
import {
  liveGdsCalendarInputSchema,
  liveGdsFareRulesInputSchema,
  liveGdsSearchInputSchema,
  saveLiveGdsQuoteInputSchema,
  verifyLiveInventoryInputSchema,
} from "@/lib/validations/live-gds"

export interface LiveGdsActionError {
  readonly ok: false
  readonly error: string
  readonly status?: number
  readonly fieldErrors?: Readonly<Record<string, string[]>>
  readonly requiresBelowMarginConfirm?: boolean
}

export interface SavedLiveGdsQuoteSummary {
  readonly id: string
  readonly originCode: string
  readonly destinationCode: string
  readonly departureDate: string
  readonly returnDate: string | null
  readonly cabinClass: string
  readonly airlineIata: string | null
  readonly airlineNameSnapshot: string | null
  readonly suggestedRetailPkr: number
  readonly holdTtlMinutes: number | null
  readonly createdAtIso: string
  readonly expiresAtIso: string | null
  readonly providerAdapter?: string
  readonly netPayablePkr?: number
  readonly marginPkr?: number
}

export type LiveGdsActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | LiveGdsActionError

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

function isMcpDaemonAdapter(value: string): value is McpDaemonAdapter {
  return value !== "manual" && value in V2_VENDOR_POLICIES
}

async function loadSupplierIdsByAdapter(): Promise<
  Partial<Record<McpDaemonAdapter, string>>
> {
  try {
    const rows = await db
      .select({
        id: suppliers.id,
        vendorAdapter: suppliers.vendorAdapter,
      })
      .from(suppliers)
      .where(eq(suppliers.isActive, true))

    const map: Partial<Record<McpDaemonAdapter, string>> = {}
    for (const row of rows) {
      if (isMcpDaemonAdapter(row.vendorAdapter)) {
        map[row.vendorAdapter] = row.id
      }
    }
    return map
  } catch (err) {
    console.error("[live-gds] Supplier adapter lookup failed:", err)
    return {}
  }
}

function resolveSupplierIdForGdsSave(
  adapter: LiveGdsEngineAdapter,
  supplierIdsByAdapter: Partial<Record<McpDaemonAdapter, string>>
): string | null {
  const exact = supplierIdsByAdapter[adapter]
  if (exact) return exact
  if (adapter === "travelsnetwork_gds") {
    return supplierIdsByAdapter.travelnetwork_mcp ?? null
  }
  return null
}

function pickPackageTierValue(
  tier: LiveVerifyRoomTier | undefined,
  row: {
    readonly sharing: number | null
    readonly quint: number | null
    readonly quad: number | null
    readonly triple: number | null
    readonly double: number | null
    readonly fallback?: number | null
  }
): number | null {
  if (tier && row[tier] !== null) return row[tier]
  if (row.fallback !== undefined && row.fallback !== null) return row.fallback
  const candidates = [
    row.sharing,
    row.quint,
    row.quad,
    row.triple,
    row.double,
  ].filter((v): v is number => typeof v === "number" && v >= 0)
  return candidates.length > 0 ? Math.min(...candidates) : null
}

function scrubFareRulesForStaff(
  raw: LiveGdsFareRulesResponse
): LiveGdsFareRulesResponse {
  return {
    fareRulesJson: {
      refundable: raw.fareRulesJson.refundable,
      changeable: raw.fareRulesJson.changeable,
      noShowAllowed: raw.fareRulesJson.noShowAllowed,
      changePenaltyPkr: raw.fareRulesJson.changePenaltyPkr,
      refundPenaltyPkr: raw.fareRulesJson.refundPenaltyPkr,
      rulesText: raw.fareRulesJson.rulesText
        ? scrubVendorNamesForStaff(raw.fareRulesJson.rulesText)
        : null,
    },
    penalties: raw.penalties.map((p) => ({
      ...p,
      label: scrubVendorNamesForStaff(p.label),
      amountText: scrubVendorNamesForStaff(p.amountText),
    })),
    baggageText: raw.baggageText.map((line) => scrubVendorNamesForStaff(line)),
    brands: raw.brands.map((line) => scrubVendorNamesForStaff(line)),
    fareBasis: raw.fareBasis,
    rbds: raw.rbds,
    isNdc: raw.isNdc,
    capturedAtIso: raw.capturedAtIso,
    ...(raw.unavailableReason
      ? { unavailableReason: scrubVendorNamesForStaff(raw.unavailableReason) }
      : {}),
  }
}

export async function searchLiveGdsFlightsAction(
  input: unknown
): Promise<LiveGdsActionResult<RedactedLiveGdsSearchResponse>> {
  const session = await requireAdmin()
  const parsed = liveGdsSearchInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Please fix the highlighted flight search inputs.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const supplierIdsByAdapter = await loadSupplierIdsByAdapter()

  try {
    const raw = await searchLiveGdsFlights(
      {
        ...parsed.data,
        includeKpt: isSuperAdmin ? parsed.data.includeKpt : false,
      },
      { supplierIdsByAdapter }
    )
    return {
      ok: true,
      data: redactLiveGdsSearchForRole(raw, session.user.role),
    }
  } catch (err) {
    console.error("[live-gds] searchLiveGdsFlightsAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Live flight search failed unexpectedly. Please try again.",
    }
  }
}

export async function fetchLiveGdsCalendarAction(
  input: unknown
): Promise<LiveGdsActionResult<LiveGdsCalendarResponse>> {
  const session = await requireAdmin()
  const parsed = liveGdsCalendarInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid fare calendar parameters.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const supplierIdsByAdapter = await loadSupplierIdsByAdapter()

  try {
    const raw = await fetchLiveGdsCalendar(parsed.data, {
      supplierIdsByAdapter,
    })
    const safeData: LiveGdsCalendarResponse =
      isSuperAdmin || !raw.unavailableReason
        ? raw
        : {
            ...raw,
            unavailableReason: scrubVendorNamesForStaff(raw.unavailableReason),
          }
    return { ok: true, data: safeData }
  } catch (err) {
    console.error("[live-gds] fetchLiveGdsCalendarAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to load 31-day fare calendar right now.",
    }
  }
}

export async function fetchLiveGdsFareRulesAction(
  input: unknown
): Promise<LiveGdsActionResult<LiveGdsFareRulesResponse>> {
  const session = await requireAdmin()
  const parsed = liveGdsFareRulesInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid fare rules lookup parameters.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const supplierIdsByAdapter = await loadSupplierIdsByAdapter()

  try {
    const raw = await fetchLiveGdsFareRules(parsed.data, {
      supplierIdsByAdapter,
    })
    return {
      ok: true,
      data: isSuperAdmin ? raw : scrubFareRulesForStaff(raw),
    }
  } catch (err) {
    console.error("[live-gds] fetchLiveGdsFareRulesAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to load live fare rules right now.",
    }
  }
}

export async function saveLiveGdsQuoteAction(
  input: unknown
): Promise<LiveGdsActionResult<SavedLiveGdsQuoteSummary>> {
  const session = await requireAdmin()
  const parsed = saveLiveGdsQuoteInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid live quote payload.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const stored = getStoredLiveGdsOffer(parsed.data.offerToken)
  if (!stored) {
    return {
      ok: false,
      status: 410,
      error:
        "Live fare snapshot expired (>30 min). Please re-run search to refresh live pricing before saving.",
    }
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const offer = stored.offer
  const effectiveSuggestedRetailPkr =
    parsed.data.suggestedRetailPkr ?? offer.suggestedRetailPkr
  const effectiveMarginPkr = effectiveSuggestedRetailPkr - offer.netPayablePkr
  const policy = V2_VENDOR_POLICIES[offer.providerAdapter]
  const minMarginPkr = policy.defaultTicketMarkupValue
  const isBelowFloor =
    effectiveSuggestedRetailPkr < offer.netPayablePkr ||
    effectiveMarginPkr < minMarginPkr

  if (isBelowFloor) {
    if (!isSuperAdmin) {
      return {
        ok: false,
        status: 403,
        error:
          "Retail fare is below agency floor. Request Super Admin approval to discount further.",
      }
    }
    if (!parsed.data.allowBelowMinMargin) {
      return {
        ok: false,
        status: 409,
        requiresBelowMarginConfirm: true,
        error: `Retail fare is below the minimum margin floor (PKR ${minMarginPkr.toLocaleString("en-US")}). Confirm override to save this quote.`,
      }
    }
  }

  const supplierIdsByAdapter = await loadSupplierIdsByAdapter()
  const supplierId = resolveSupplierIdForGdsSave(
    offer.providerAdapter,
    supplierIdsByAdapter
  )
  if (!supplierId) {
    return {
      ok: false,
      status: 422,
      error:
        "Active supplier record is not configured in the database for this fare source.",
    }
  }

  const nowMs = Date.now()
  const expiresAt = new Date(nowMs + parsed.data.expiresInMinutes * 60_000)
  const holdExpiresAt = offer.holdTtlMinutes
    ? new Date(nowMs + offer.holdTtlMinutes * 60_000)
    : null
  const mergedFareRules = parsed.data.fareRulesOverride ?? offer.fareRulesJson

  try {
    const inserted = await withTransaction(async (tx) => {
      const [created] = await tx
        .insert(liveGdsQuotes)
        .values({
          supplierId,
          providerAdapter: offer.providerAdapter,
          cabinClass: offer.cabinClass,
          isRoundTrip: stored.isRoundTrip,
          isMultiCity: stored.isMultiCity,
          originCode: offer.originCode,
          destinationCode: offer.destinationCode,
          departureDate: offer.departureDate,
          returnDate: offer.returnDate,
          airlineIata: offer.airlineIata,
          airlineNameSnapshot: offer.airlineName,
          segmentsJson: offer.segmentsJson,
          baggageJson: offer.baggageJson,
          fareRulesJson: mergedFareRules,
          currency: "PKR",
          grossFarePkr: offer.grossFarePkr,
          commissionDeductionPkr: offer.commissionDeductionPkr,
          netPayablePkr: offer.netPayablePkr,
          suggestedRetailPkr: effectiveSuggestedRetailPkr,
          holdTtlMinutes: offer.holdTtlMinutes,
          holdPnr: parsed.data.holdPnr ?? null,
          holdExpiresAt,
          expiresAt,
          createdByUserId: session.user.id,
        })
        .returning({
          id: liveGdsQuotes.id,
          createdAt: liveGdsQuotes.createdAt,
          expiresAt: liveGdsQuotes.expiresAt,
        })

      if (!created) {
        throw new Error("Insert into live_gds_quotes returned no row.")
      }

      await tx.insert(auditLogs).values({
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "live_gds_quote_saved",
        entityType: "live_gds_quote",
        entityId: created.id,
        afterJson: {
          originCode: offer.originCode,
          destinationCode: offer.destinationCode,
          departureDate: offer.departureDate,
          returnDate: offer.returnDate,
          cabinClass: offer.cabinClass,
          providerAdapter: offer.providerAdapter,
          grossFarePkr: offer.grossFarePkr,
          commissionDeductionPkr: offer.commissionDeductionPkr,
          netPayablePkr: offer.netPayablePkr,
          suggestedRetailPkr: effectiveSuggestedRetailPkr,
          holdTtlMinutes: offer.holdTtlMinutes,
          belowMinMarginOverride: isBelowFloor && isSuperAdmin,
        },
      })

      return created
    })

    revalidatePath("/admin/desk/live-gds")

    const summary: SavedLiveGdsQuoteSummary = {
      id: inserted.id,
      originCode: offer.originCode,
      destinationCode: offer.destinationCode,
      departureDate: offer.departureDate,
      returnDate: offer.returnDate,
      cabinClass: offer.cabinClass,
      airlineIata: offer.airlineIata,
      airlineNameSnapshot: offer.airlineName,
      suggestedRetailPkr: effectiveSuggestedRetailPkr,
      holdTtlMinutes: offer.holdTtlMinutes,
      createdAtIso: inserted.createdAt.toISOString(),
      expiresAtIso: inserted.expiresAt?.toISOString() ?? null,
      ...(isSuperAdmin
        ? {
            providerAdapter: offer.providerAdapter,
            netPayablePkr: offer.netPayablePkr,
            marginPkr: effectiveMarginPkr,
          }
        : {}),
    }

    return { ok: true, data: summary }
  } catch (err) {
    console.error("[live-gds] saveLiveGdsQuoteAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Unable to save live quote right now. Please try again.",
    }
  }
}

export async function verifyLiveInventoryOfferAction(
  input: unknown
): Promise<LiveGdsActionResult<RedactedLiveVerifyResult>> {
  const session = await requireAdmin()
  const parsed = verifyLiveInventoryInputSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      status: 422,
      error: "Invalid live verification parameters.",
      fieldErrors: toFieldErrors(parsed.error.issues),
    }
  }

  const isSuperAdmin = session.user.role === "super_admin"
  const supplierIdsByAdapter = await loadSupplierIdsByAdapter()

  let verifyInput: VerifyLiveInventoryOfferInput

  if (parsed.data.recordId) {
    try {
      if (parsed.data.targetKind === "umrah_package_option") {
        const option = await db.query.umrahPackageOptions.findFirst({
          where: eq(umrahPackageOptions.id, parsed.data.recordId),
          with: {
            flightGroup: {
              with: {
                departureCity: {
                  columns: { airportCode: true },
                },
              },
            },
            supplier: {
              columns: { id: true, name: true, vendorAdapter: true },
            },
          },
        })

        if (!option) {
          return {
            ok: false,
            status: 404,
            error: "Package option not found.",
          }
        }
        if (!option.supplier || !isMcpDaemonAdapter(option.supplier.vendorAdapter)) {
          return {
            ok: false,
            status: 422,
            error: "This package option is not linked to a live verification source.",
          }
        }

        const snapshotNetPkr = pickPackageTierValue(parsed.data.roomTier, {
          sharing: option.netSharingPkr,
          quint: option.netQuintPkr,
          quad: option.netQuadPkr,
          triple: option.netTriplePkr,
          double: option.netDoublePkr,
        })
        const snapshotRetailPkr = pickPackageTierValue(parsed.data.roomTier, {
          sharing: option.sharingPkr,
          quint: option.quintPkr,
          quad: option.quadPkr,
          triple: option.triplePkr,
          double: option.doublePkr,
          fallback: option.leadPricePkr,
        })
        const snapshotSeats =
          option.flightGroup.vendorAvailableSeats ??
          Math.max(
            0,
            option.flightGroup.totalSeats - option.flightGroup.bookedSeats
          )

        verifyInput = {
          targetKind: "umrah_package_option",
          adapter: option.supplier.vendorAdapter,
          supplierId: option.supplier.id,
          supplierName: option.supplier.name,
          recordId: option.id,
          vendorExternalRef: option.vendorExternalRef,
          pkgCode: option.optionCode,
          flightNumber: option.flightGroup.outboundFlightNo,
          departureDate: option.flightGroup.departureDate,
          originCode: option.flightGroup.departureCity?.airportCode ?? null,
          destinationCode: option.flightGroup.arrivalAirportCode,
          snapshotNetPkr: snapshotNetPkr ?? snapshotRetailPkr ?? 0,
          snapshotRetailPkr,
          snapshotSeats,
          tolerancePkr: parsed.data.tolerancePkr,
          roomTier: parsed.data.roomTier,
        }
      } else {
        const ticket = await db.query.groupTickets.findFirst({
          where: eq(groupTickets.id, parsed.data.recordId),
          with: {
            supplier: {
              columns: { id: true, name: true, vendorAdapter: true },
            },
          },
        })

        if (!ticket) {
          return {
            ok: false,
            status: 404,
            error: "Group ticket not found.",
          }
        }
        if (!ticket.supplier || !isMcpDaemonAdapter(ticket.supplier.vendorAdapter)) {
          return {
            ok: false,
            status: 422,
            error: "This group ticket is not linked to a live verification source.",
          }
        }

        const snapshotSeats =
          ticket.vendorAvailableSeats ??
          Math.max(0, ticket.totalSeats - ticket.bookedSeats)

        verifyInput = {
          targetKind: "group_ticket",
          adapter: ticket.supplier.vendorAdapter,
          supplierId: ticket.supplier.id,
          supplierName: ticket.supplier.name,
          recordId: ticket.id,
          vendorExternalRef: ticket.vendorExternalRef,
          ticketCode: ticket.ticketCode,
          flightNumber: ticket.outboundFlightNumber,
          departureDate: ticket.outboundDate,
          originCode: ticket.originCode,
          destinationCode: ticket.destinationCode,
          snapshotNetPkr: ticket.netAdultPkr ?? ticket.adultPricePkr,
          snapshotRetailPkr: ticket.adultPricePkr,
          snapshotSeats,
          tolerancePkr: parsed.data.tolerancePkr,
        }
      }
    } catch (err) {
      console.error("[live-gds] Failed loading inventory record for verify:", err)
      return {
        ok: false,
        status: 500,
        error: "Unable to load record for live verification.",
      }
    }
  } else {
    if (!isSuperAdmin) {
      return {
        ok: false,
        status: 403,
        error:
          "Forbidden: Ad-hoc live verification requires Super Admin privilege.",
      }
    }

    verifyInput = {
      targetKind: parsed.data.targetKind,
      adapter: parsed.data.adapter!,
      supplierId: parsed.data.supplierId ?? null,
      vendorExternalRef: parsed.data.vendorExternalRef ?? null,
      pkgCode: parsed.data.pkgCode ?? null,
      ticketCode: parsed.data.ticketCode ?? null,
      flightNumber: parsed.data.flightNumber ?? null,
      departureDate: parsed.data.departureDate ?? null,
      originCode: parsed.data.originCode ?? null,
      destinationCode: parsed.data.destinationCode ?? null,
      snapshotNetPkr: parsed.data.snapshotNetPkr!,
      snapshotRetailPkr: parsed.data.snapshotRetailPkr ?? null,
      snapshotSeats: parsed.data.snapshotSeats ?? null,
      tolerancePkr: parsed.data.tolerancePkr,
      roomTier: parsed.data.roomTier,
    }
  }

  try {
    const raw = await verifyLiveInventoryOffer(verifyInput, {
      supplierIdsByAdapter,
    })
    return {
      ok: true,
      data: redactLiveVerifyForRole(raw, session.user.role),
    }
  } catch (err) {
    console.error("[live-gds] verifyLiveInventoryOfferAction failed:", err)
    return {
      ok: false,
      status: 500,
      error: "Live verification failed unexpectedly. Please try again.",
    }
  }
}
