import type { Database } from "@/db"
import { normalizeCanonicalFlightCodeToken } from "@/lib/domain/vendor-registry"
import { callMcpRpc, DEFAULT_MCP_RPC_TIMEOUT_MS } from "@/lib/gds/mcp-client"
import {
  createDefaultLiveGdsSlotGate,
  scrubVendorNamesForStaff,
} from "@/lib/gds/orchestrator"
import type {
  LiveGdsSlotGate,
  McpDaemonAdapter,
  McpRpcResult,
} from "@/lib/gds/types"
import { computeQuoteLiveDrift } from "@/lib/rates/resolver"
import type { RateLimitCooldownStatus } from "./types"
import { maskVendorCodePrefix, V2_VENDOR_POLICIES } from "./vendor-policy"

export type LiveVerifyTargetKind =
  | "umrah_package_option"
  | "group_ticket"
  | "ad_hoc"

export type LiveVerifyStatus =
  | "verified_unchanged"
  | "price_changed"
  | "seats_changed"
  | "sold_out"
  | "not_found"
  | "unavailable"

export type LiveVerifyRoomTier =
  | "sharing"
  | "quint"
  | "quad"
  | "triple"
  | "double"

export interface LiveVerifySaerParams {
  readonly flightId: string
  readonly departureDate: string
  readonly departureLocation: string
  readonly durationDays: number
  readonly adults?: number
  readonly childrenWithBed?: number
  readonly childrenWithoutBed?: number
  readonly infants?: number
  readonly rooms?: number
  readonly isSharing?: boolean
  readonly roomDistribution?: Readonly<Record<string, number>>
}

export interface VerifyLiveInventoryOfferInput {
  readonly targetKind: LiveVerifyTargetKind
  readonly adapter: McpDaemonAdapter
  readonly supplierId?: string | null
  readonly supplierName?: string | null
  readonly recordId?: string | null
  readonly vendorExternalRef?: string | null
  readonly pkgCode?: string | null
  readonly ticketCode?: string | null
  readonly flightNumber?: string | null
  readonly departureDate?: string | null
  readonly originCode?: string | null
  readonly destinationCode?: string | null
  readonly snapshotNetPkr: number
  readonly snapshotRetailPkr?: number | null
  readonly snapshotSeats?: number | null
  readonly tolerancePkr?: number
  readonly roomTier?: LiveVerifyRoomTier
  readonly saerVerifyParams?: LiveVerifySaerParams | null
}

export interface LiveVerifyAdvisory {
  readonly severity: "info" | "warning" | "danger"
  readonly code: string
  readonly message: string
}

export interface LiveVerifyResultBase {
  readonly targetKind: LiveVerifyTargetKind
  readonly recordId: string | null
  readonly matchedRef: string | null
  readonly status: LiveVerifyStatus
  readonly summary: string
  readonly verifiedAtIso: string
  readonly snapshotRetailPkr: number | null
  readonly liveSuggestedRetailPkr: number | null
  readonly retailDriftPkr: number | null
  readonly snapshotSeats: number | null
  readonly liveSeats: number | null
  readonly seatsDelta: number | null
  readonly soldOut: boolean
  readonly requiresAdminReview: boolean
  readonly advisories: readonly LiveVerifyAdvisory[]
  readonly reason?: string
}

export interface LiveVerifyResult extends LiveVerifyResultBase {
  readonly adapter: McpDaemonAdapter
  readonly supplierId: string | null
  readonly supplierName: string | null
  readonly snapshotNetPkr: number
  readonly liveNetPkr: number | null
  readonly netDriftPkr: number | null
  readonly netDriftPercent: number | null
  readonly activeGdsLockUntilMs: number | null
}

export interface SuperAdminLiveVerifyResult extends LiveVerifyResult {
  readonly redacted: false
}

export interface StaffRedactedLiveVerifyResult extends LiveVerifyResultBase {
  readonly redacted: true
}

export type RedactedLiveVerifyResult =
  | SuperAdminLiveVerifyResult
  | StaffRedactedLiveVerifyResult

export interface LiveVerifyDeps {
  readonly rpcFn?: (
    adapter: McpDaemonAdapter,
    method: string,
    params: Record<string, unknown>,
    timeoutMs: number
  ) => Promise<McpRpcResult>
  readonly slotGate?: LiveGdsSlotGate
  readonly supplierIdsByAdapter?: Partial<Record<McpDaemonAdapter, string>>
  readonly database?: Database
  readonly timeoutMs?: number
  readonly nowFn?: () => number
}

const PACKAGE_DETAILS_CAPABLE_ADAPTERS = new Set<McpDaemonAdapter>([
  "saer_mcp",
  "mct_mcp",
  "upsky_mcp",
  "jinnah_mcp",
  "rahimia_mcp",
  "kpt_mcp",
  "skypass_mcp",
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function asStr(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function asNum(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string") {
    const cleaned = value.replace(/,/g, "").trim()
    if (!cleaned) return null
    const parsed = Number.parseFloat(cleaned)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function asInt(value: unknown): number | null {
  const n = asNum(value)
  return n === null ? null : Math.round(n)
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function cooldownStatusFromResult(
  res: Extract<McpRpcResult, { ok: false }>
): RateLimitCooldownStatus {
  if (res.statusCode === 429) return "429"
  if (res.statusCode === 403) return "403"
  if (res.statusCode !== undefined && res.statusCode >= 500) return "5xx"
  if (/\b(?:totp|2fa)\b/i.test(res.message)) return "totp"
  if (/\b(?:quota)\b/i.test(res.message)) return "quota"
  return "challenge"
}

function buildPolicyAdvisories(adapter: McpDaemonAdapter): LiveVerifyAdvisory[] {
  const policy = V2_VENDOR_POLICIES[adapter]
  const advisories: LiveVerifyAdvisory[] = []

  if (policy.seatFulfillmentMode === "prepaid_unheld") {
    advisories.push({
      severity: "warning",
      code: "prepaid_unheld",
      message:
        "Inventory is prepaid and unheld — confirm live seat/room availability directly before collecting final payment.",
    })
  } else if (policy.seatFulfillmentMode === "on_request") {
    advisories.push({
      severity: "info",
      code: "on_request_confirmation",
      message:
        "Seats are confirmed on request with the ticketing desk after booking.",
    })
  }

  if (policy.requiresPortal2fa) {
    advisories.push({
      severity: "info",
      code: "requires_portal_2fa",
      message:
        "Portal requires a valid 24-hour trusted-device 2FA session before ticketing.",
    })
  }

  return advisories
}

function extractCandidateList(
  raw: unknown,
  targetKind: LiveVerifyTargetKind
): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw.filter(isRecord)
  }
  if (!isRecord(raw)) return []

  const arrayKeys =
    targetKind === "group_ticket"
      ? ["tickets", "results", "data", "items"]
      : ["packages", "results", "options", "hotelOptions", "data", "items"]

  for (const key of arrayKeys) {
    const val = raw[key]
    if (Array.isArray(val)) {
      return val.filter(isRecord)
    }
  }
  if (isRecord(raw.package)) return [raw.package]
  if (isRecord(raw.ticket)) return [raw.ticket]
  return [raw]
}

function getRecordRefTokens(rec: Record<string, unknown>): string[] {
  const keys = [
    "vendorExternalRef",
    "externalRef",
    "pkgCode",
    "packageCode",
    "optionCode",
    "ticketCode",
    "groupCode",
    "flightId",
    "fixid",
    "groupId",
    "id",
    "_id",
  ]
  const tokens: string[] = []
  for (const key of keys) {
    const raw = rec[key]
    if (typeof raw === "string" || typeof raw === "number") {
      const token = String(raw).trim().toLowerCase()
      if (token) tokens.push(token)
    }
  }
  return tokens
}

function findMatchingRecord(
  raw: unknown,
  input: VerifyLiveInventoryOfferInput
): Record<string, unknown> | null {
  const candidates = extractCandidateList(raw, input.targetKind)
  if (candidates.length === 0) return null

  const refTargets = [
    input.vendorExternalRef,
    input.pkgCode,
    input.ticketCode,
    input.saerVerifyParams?.flightId,
  ]
    .map((v) => v?.trim().toLowerCase() ?? "")
    .filter(Boolean)

  if (refTargets.length > 0) {
    for (const candidate of candidates) {
      const tokens = getRecordRefTokens(candidate)
      if (tokens.some((tok) => refTargets.includes(tok))) {
        return candidate
      }
    }
  }

  const wantedFlight = normalizeCanonicalFlightCodeToken(input.flightNumber)
  const wantedDate = input.departureDate?.trim() ?? ""
  if (wantedFlight && wantedDate) {
    for (const candidate of candidates) {
      const candFlight = normalizeCanonicalFlightCodeToken(
        asStr(
          candidate.outboundFlightNo ??
            candidate.flightNumber ??
            candidate.flight_no
        )
      )
      const candDate = (
        asStr(
          candidate.outboundDate ??
            candidate.departureDate ??
            candidate.depDateIso
        ) ?? ""
      ).slice(0, 10)
      if (candFlight === wantedFlight && candDate === wantedDate) {
        return candidate
      }
    }
  }

  // Only fall back to direct object matching when the RPC payload itself was a
  // single flat object (not an array container like `{ tickets: [...] }`).
  if (!Array.isArray(raw) && isRecord(raw) && candidates.length === 1 && candidates[0] === raw) {
    const only = candidates[0]
    if (extractLiveNetPkr(only, input.roomTier) !== null || extractLiveSeats(only) !== null) {
      return only
    }
  }

  return null
}

function extractLiveNetPkr(
  rec: Record<string, unknown>,
  roomTier?: LiveVerifyRoomTier
): number | null {
  if (roomTier) {
    const tierKeyCandidates = [
      `${roomTier}NetPkr`,
      `net${roomTier.charAt(0).toUpperCase()}${roomTier.slice(1)}Pkr`,
      `${roomTier}PricePkr`,
      `${roomTier}Pkr`,
      roomTier,
    ]
    for (const key of tierKeyCandidates) {
      const val = asNum(rec[key])
      if (val !== null && val > 0) return Math.round(val)
    }
    const nestedSources = [rec.tiers, rec.rates, rec.prices, rec.rooms]
    for (const src of nestedSources) {
      if (!isRecord(src)) continue
      const val = asNum(src[roomTier])
      if (val !== null && val > 0) return Math.round(val)
    }
  }

  const directKeys = [
    "liveNetPkr",
    "netAdultPkr",
    "adultNetPkr",
    "netPkr",
    "perPaxPkr",
    "totalNetPkr",
    "adultPricePkr",
    "pricePkr",
    "totalPricePkr",
    "quadPricePkr",
    "sharingPricePkr",
    "startingPricePkr",
    "minPricePkr",
  ]
  for (const key of directKeys) {
    const val = asNum(rec[key])
    if (val !== null && val > 0) return Math.round(val)
  }

  if (isRecord(rec.pricing)) {
    return extractLiveNetPkr(rec.pricing, roomTier)
  }
  return null
}

function extractLiveSeats(rec: Record<string, unknown>): number | null {
  const keys = [
    "available_no_of_pax",
    "availableSeats",
    "vendorAvailableSeats",
    "seatsRemaining",
    "remainingSeats",
    "available_seats",
    "seats",
    "seatCount",
  ]
  for (const key of keys) {
    const val = asInt(rec[key])
    if (val !== null && val >= 0) return val
  }
  if (isRecord(rec.availability)) {
    return extractLiveSeats(rec.availability)
  }
  return null
}

interface VerifyRpcPlan {
  readonly method: string
  readonly params: Record<string, unknown>
  readonly fallback?: {
    readonly method: string
    readonly params: Record<string, unknown>
  }
}

function buildVerifyRpcPlan(input: VerifyLiveInventoryOfferInput): VerifyRpcPlan {
  const ref =
    input.vendorExternalRef?.trim() ||
    input.pkgCode?.trim() ||
    input.ticketCode?.trim() ||
    ""

  if (input.adapter === "saer_mcp") {
    if (input.targetKind === "group_ticket") {
      return {
        method: "ticketsSearch",
        params: {
          ...(input.originCode ? { origin: input.originCode.toUpperCase() } : {}),
          ...(input.destinationCode
            ? { destination: input.destinationCode.toUpperCase() }
            : {}),
          ...(input.departureDate
            ? {
                departureDateFrom: input.departureDate,
                departureDateTo: input.departureDate,
              }
            : {}),
          includeZeroSeats: true,
          refresh: true,
        },
      }
    }

    if (input.saerVerifyParams) {
      const sp = input.saerVerifyParams
      return {
        method: "packageVerifyPrice",
        params: {
          flightId: sp.flightId,
          departureDate: sp.departureDate,
          departureLocation: sp.departureLocation,
          durationDays: sp.durationDays,
          adults: sp.adults ?? 2,
          childrenWithBed: sp.childrenWithBed ?? 0,
          childrenWithoutBed: sp.childrenWithoutBed ?? 0,
          infants: sp.infants ?? 0,
          rooms: sp.rooms ?? 1,
          isSharing: Boolean(sp.isSharing),
          ...(sp.roomDistribution ? { roomDistribution: sp.roomDistribution } : {}),
        },
        fallback: {
          method: "packageDetails",
          params: { flightId: sp.flightId },
        },
      }
    }

    if (ref) {
      return {
        method: "packageDetails",
        params: { flightId: ref },
        fallback: {
          method: "packagesSearch",
          params: { refresh: true },
        },
      }
    }

    return {
      method: "packagesSearch",
      params: { refresh: true },
    }
  }

  if (input.targetKind === "group_ticket") {
    return {
      method: "ticketsSearch",
      params: {
        ...(input.originCode ? { originCode: input.originCode.toUpperCase() } : {}),
        ...(input.destinationCode
          ? { destinationCode: input.destinationCode.toUpperCase() }
          : {}),
        ...(input.departureDate ? { departureDateFrom: input.departureDate } : {}),
      },
    }
  }

  if (ref && PACKAGE_DETAILS_CAPABLE_ADAPTERS.has(input.adapter)) {
    return {
      method: "packageDetails",
      params: { packageRef: ref },
      fallback: {
        method: "packagesSearch",
        params: { refresh: true },
      },
    }
  }

  return {
    method: "packagesSearch",
    params: { refresh: true },
  }
}

/**
 * `SAER-WIN-02` 1-Click Live Seat/Price Verification.
 * Acquires a `D-17` `admin_verify` lease strictly for the single target supplier
 * daemon (`active_gds_lock_until = now + 30s`) and returns `"Was vs Now"` drift
 * via `computeQuoteLiveDrift()` plus live seat deltas and fulfillment advisories.
 */
export async function verifyLiveInventoryOffer(
  input: VerifyLiveInventoryOfferInput,
  deps?: LiveVerifyDeps
): Promise<LiveVerifyResult> {
  const nowFn = deps?.nowFn ?? Date.now
  const timeoutMs = deps?.timeoutMs ?? DEFAULT_MCP_RPC_TIMEOUT_MS
  const rpcFn =
    deps?.rpcFn ??
    ((adapter, method, params, ms) =>
      callMcpRpc(adapter, method, params, { timeoutMs: ms }))
  const slotGate =
    deps?.slotGate ??
    createDefaultLiveGdsSlotGate({
      supplierIdsByAdapter: {
        ...(deps?.supplierIdsByAdapter ?? {}),
        ...(input.supplierId ? { [input.adapter]: input.supplierId } : {}),
      },
      database: deps?.database,
    })

  const policy = V2_VENDOR_POLICIES[input.adapter]
  const baseAdvisories = buildPolicyAdvisories(input.adapter)
  const snapshotNetPkr = Math.max(0, Math.round(input.snapshotNetPkr))
  const snapshotRetailPkr =
    typeof input.snapshotRetailPkr === "number" &&
    Number.isFinite(input.snapshotRetailPkr)
      ? Math.round(input.snapshotRetailPkr)
      : null
  const snapshotSeats =
    typeof input.snapshotSeats === "number" &&
    Number.isFinite(input.snapshotSeats) &&
    input.snapshotSeats >= 0
      ? Math.round(input.snapshotSeats)
      : null

  const makeUnavailable = (
    reason: string,
    activeGdsLockUntilMs: number | null
  ): LiveVerifyResult => ({
    adapter: input.adapter,
    supplierId: input.supplierId ?? null,
    supplierName: input.supplierName ?? policy.displayName,
    targetKind: input.targetKind,
    recordId: input.recordId ?? null,
    matchedRef:
      input.vendorExternalRef ?? input.pkgCode ?? input.ticketCode ?? null,
    status: "unavailable",
    summary: `Live verification unavailable: ${reason}`,
    verifiedAtIso: new Date(nowFn()).toISOString(),
    snapshotNetPkr,
    liveNetPkr: null,
    netDriftPkr: null,
    netDriftPercent: null,
    snapshotRetailPkr,
    liveSuggestedRetailPkr: null,
    retailDriftPkr: null,
    snapshotSeats,
    liveSeats: null,
    seatsDelta: null,
    soldOut: false,
    requiresAdminReview: true,
    activeGdsLockUntilMs,
    advisories: baseAdvisories,
    reason,
  })

  const slot = await slotGate.acquire(input.adapter, "admin_verify", nowFn())
  if (!slot.allowed) {
    return makeUnavailable(`D-17 ${slot.reason}`, null)
  }

  const plan = buildVerifyRpcPlan(input)
  let rpcRes = await rpcFn(input.adapter, plan.method, plan.params, timeoutMs)
  let matched = rpcRes.ok ? findMatchingRecord(rpcRes.data, input) : null

  const canFallbackAfterError =
    !rpcRes.ok &&
    (rpcRes.errorKind === "http_error" ||
      rpcRes.errorKind === "invalid_response")
  if (plan.fallback && (canFallbackAfterError || (rpcRes.ok && !matched))) {
    const fallbackRes = await rpcFn(
      input.adapter,
      plan.fallback.method,
      plan.fallback.params,
      timeoutMs
    )
    if (fallbackRes.ok) {
      rpcRes = fallbackRes
      matched = findMatchingRecord(fallbackRes.data, input)
    }
  }

  if (!rpcRes.ok) {
    if (rpcRes.errorKind === "cooldown") {
      await slotGate.releaseError(
        input.adapter,
        cooldownStatusFromResult(rpcRes),
        {
          retryAfterSeconds: rpcRes.retryAfterSeconds ?? null,
          reason: rpcRes.message,
          nowMs: nowFn(),
        }
      )
    } else {
      await slotGate.releaseLease?.(input.adapter, nowFn())
    }
    return makeUnavailable(rpcRes.message, slot.activeGdsLockUntilMs)
  }

  await slotGate.releaseOk(input.adapter, nowFn())
  const verifiedAtIso = new Date(nowFn()).toISOString()

  if (!matched) {
    return {
      adapter: input.adapter,
      supplierId: input.supplierId ?? null,
      supplierName: input.supplierName ?? policy.displayName,
      targetKind: input.targetKind,
      recordId: input.recordId ?? null,
      matchedRef:
        input.vendorExternalRef ?? input.pkgCode ?? input.ticketCode ?? null,
      status: "not_found",
      summary: "Item could not be located in the live supplier feed.",
      verifiedAtIso,
      snapshotNetPkr,
      liveNetPkr: null,
      netDriftPkr: null,
      netDriftPercent: null,
      snapshotRetailPkr,
      liveSuggestedRetailPkr: null,
      retailDriftPkr: null,
      snapshotSeats,
      liveSeats: null,
      seatsDelta: null,
      soldOut: false,
      requiresAdminReview: true,
      activeGdsLockUntilMs: slot.activeGdsLockUntilMs,
      advisories: [
        ...baseAdvisories,
        {
          severity: "warning",
          code: "not_found",
          message:
            "Offer was not returned in the live check — re-verify availability before confirming.",
        },
      ],
    }
  }

  const matchedRef = getRecordRefTokens(matched)[0] ?? input.vendorExternalRef ?? null
  const liveNetRaw = extractLiveNetPkr(matched, input.roomTier)
  const liveSeats = extractLiveSeats(matched)
  const soldOut = liveSeats === 0
  const seatsDelta =
    liveSeats !== null && snapshotSeats !== null
      ? liveSeats - snapshotSeats
      : null

  const drift =
    liveNetRaw !== null
      ? computeQuoteLiveDrift({
          snapshotNetPkr,
          liveNetPkr: liveNetRaw,
          tolerancePkr: input.tolerancePkr,
        })
      : null

  const retailOffset =
    snapshotRetailPkr !== null ? snapshotRetailPkr - snapshotNetPkr : null
  const liveSuggestedRetailPkr =
    drift !== null && retailOffset !== null
      ? Math.max(0, drift.liveNetPkr + retailOffset)
      : null
  const retailDriftPkr =
    liveSuggestedRetailPkr !== null && snapshotRetailPkr !== null
      ? liveSuggestedRetailPkr - snapshotRetailPkr
      : null

  const advisories: LiveVerifyAdvisory[] = [...baseAdvisories]
  if (soldOut) {
    advisories.push({
      severity: "danger",
      code: "sold_out",
      message: "Live availability is 0 seats — do not collect payment.",
    })
  } else if (seatsDelta !== null && seatsDelta < 0) {
    advisories.push({
      severity: "warning",
      code: "seats_dropped",
      message: `Seats dropped: Was ${snapshotSeats} -> Now ${liveSeats}.`,
    })
  }

  if (drift && drift.requiresAdminReview) {
    if (drift.direction === "increased") {
      advisories.push({
        severity: "danger",
        code: "price_increased",
        message:
          liveSuggestedRetailPkr !== null && snapshotRetailPkr !== null
            ? `Rate increased: Was ${formatPkr(snapshotRetailPkr)} -> Now ${formatPkr(liveSuggestedRetailPkr)}.`
            : "Live rate increased above the quoted snapshot.",
      })
    } else if (drift.direction === "decreased") {
      advisories.push({
        severity: "info",
        code: "price_decreased",
        message:
          liveSuggestedRetailPkr !== null && snapshotRetailPkr !== null
            ? `Rate dropped: Was ${formatPkr(snapshotRetailPkr)} -> Now ${formatPkr(liveSuggestedRetailPkr)}.`
            : "Live rate decreased below the quoted snapshot.",
      })
    }
  }

  let status: LiveVerifyStatus = "verified_unchanged"
  if (soldOut) {
    status = "sold_out"
  } else if (drift?.requiresAdminReview) {
    status = "price_changed"
  } else if (seatsDelta !== null && seatsDelta !== 0) {
    status = "seats_changed"
  }

  const summaryParts: string[] = []
  if (soldOut) {
    summaryParts.push("Sold out (0 seats remaining)")
  } else if (liveSeats !== null && snapshotSeats !== null) {
    summaryParts.push(
      seatsDelta === 0
        ? `Seats unchanged (${liveSeats})`
        : `Seats: Was ${snapshotSeats} -> Now ${liveSeats}`
    )
  } else if (liveSeats !== null) {
    summaryParts.push(`Seats available: ${liveSeats}`)
  }

  if (liveSuggestedRetailPkr !== null && snapshotRetailPkr !== null) {
    summaryParts.push(
      retailDriftPkr === 0
        ? `Retail unchanged (${formatPkr(liveSuggestedRetailPkr)})`
        : `Was ${formatPkr(snapshotRetailPkr)} -> Now ${formatPkr(liveSuggestedRetailPkr)}`
    )
  } else if (drift) {
    summaryParts.push(
      drift.direction === "unchanged"
        ? "Price unchanged"
        : `Price ${drift.direction}`
    )
  }

  return {
    adapter: input.adapter,
    supplierId: input.supplierId ?? null,
    supplierName: input.supplierName ?? policy.displayName,
    targetKind: input.targetKind,
    recordId: input.recordId ?? null,
    matchedRef,
    status,
    summary: summaryParts.join(" · ") || "Verified live",
    verifiedAtIso,
    snapshotNetPkr,
    liveNetPkr: drift ? drift.liveNetPkr : null,
    netDriftPkr: drift ? drift.driftPkr : null,
    netDriftPercent: drift ? drift.driftPercent : null,
    snapshotRetailPkr,
    liveSuggestedRetailPkr,
    retailDriftPkr,
    snapshotSeats,
    liveSeats,
    seatsDelta,
    soldOut,
    requiresAdminReview:
      soldOut ||
      Boolean(drift?.requiresAdminReview) ||
      (seatsDelta !== null && seatsDelta < 0),
    activeGdsLockUntilMs: slot.activeGdsLockUntilMs,
    advisories,
  }
}

/**
 * Strict server-side `T-061` redactor for `verifyLiveInventoryOffer` responses.
 * For `staff`, strips `adapter`, `supplierId`, `supplierName`, `snapshotNetPkr`,
 * `liveNetPkr`, `netDriftPkr`, `netDriftPercent`, and `activeGdsLockUntilMs`.
 */
export function redactLiveVerifyForRole(
  result: LiveVerifyResult,
  role: string
): RedactedLiveVerifyResult {
  if (role === "super_admin") {
    return {
      ...result,
      redacted: false,
    }
  }

  const safeSummary = scrubVendorNamesForStaff(result.summary)
  const safeMatchedRef = result.matchedRef
    ? scrubVendorNamesForStaff(maskVendorCodePrefix(result.matchedRef))
    : null
  const safeAdvisories: LiveVerifyAdvisory[] = result.advisories.map((adv) => ({
    severity: adv.severity,
    code: adv.code,
    message: scrubVendorNamesForStaff(adv.message),
  }))

  return {
    redacted: true,
    targetKind: result.targetKind,
    recordId: result.recordId,
    matchedRef: safeMatchedRef,
    status: result.status,
    summary: safeSummary,
    verifiedAtIso: result.verifiedAtIso,
    snapshotRetailPkr: result.snapshotRetailPkr,
    liveSuggestedRetailPkr: result.liveSuggestedRetailPkr,
    retailDriftPkr: result.retailDriftPkr,
    snapshotSeats: result.snapshotSeats,
    liveSeats: result.liveSeats,
    seatsDelta: result.seatsDelta,
    soldOut: result.soldOut,
    requiresAdminReview: result.requiresAdminReview,
    advisories: safeAdvisories,
    ...(result.reason
      ? { reason: scrubVendorNamesForStaff(result.reason) }
      : {}),
  }
}
