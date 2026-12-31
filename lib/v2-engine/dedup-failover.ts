import type {
  GroupDepartureStatus,
  InventoryVisibilityMode,
  V2SupplyRole,
  V2Vertical,
  VendorAdapter,
} from "./types"
import { getSupplyRoleForVertical, getV2VendorPolicy } from "./vendor-policy"

const FOUR_HOURS_MS = 4 * 60 * 60 * 1_000

const SUPPLY_ROLE_SCORE: Readonly<Record<V2SupplyRole, number>> = Object.freeze({
  direct: 3,
  consolidator: 2,
  reseller: 1,
  none: 0,
})

export interface SupplierHealthInfo {
  readonly cooldownUntilMs?: number | null
}

export type SupplierHealthMap = Readonly<
  Record<string, SupplierHealthInfo | undefined>
>

export interface DedupCandidateBase {
  readonly id: string
  readonly supplierId: string
  readonly adapter: VendorAdapter
  readonly status: GroupDepartureStatus
  readonly archivedAt?: Date | string | null
  readonly effectiveSellableSeats: number
  readonly leadNetPkr: number | null
  readonly priorityRank?: number | null
  readonly upstreamSource?: string | null
  readonly isTenantC?: boolean
  readonly packageMode?: "with_flight" | "land_only"
}

export interface FlightGroupDedupCandidate extends DedupCandidateBase {
  readonly canonicalFlightKey: string | null
}

export interface GroupTicketDedupCandidate extends DedupCandidateBase {
  readonly canonicalTicketKey: string | null
}

export interface DedupResolutionDecision {
  readonly id: string
  readonly supplierId: string
  readonly adapter: VendorAdapter
  readonly supplyRole: V2SupplyRole
  readonly healthy: boolean
  readonly visibilityMode: InventoryVisibilityMode
  readonly dedupWinnerId: string | null
  readonly promotedViaFailover: boolean
  readonly suppressedTenantC: boolean
}

function isTenantCCandidate(candidate: DedupCandidateBase): boolean {
  if (candidate.isTenantC === true) return true
  const upstream = candidate.upstreamSource?.trim().toLowerCase() ?? ""
  return upstream === "tenant_c" || upstream.startsWith("tenant_c_")
}

function isCandidateHealthyForLive(
  candidate: DedupCandidateBase,
  supplierHealth: SupplierHealthMap,
  nowMs: number
): boolean {
  if (candidate.archivedAt !== null && candidate.archivedAt !== undefined) {
    return false
  }
  if (candidate.status === "sold_out" || candidate.status === "closed") {
    return false
  }
  if (candidate.effectiveSellableSeats <= 0) {
    return false
  }
  const health =
    supplierHealth[candidate.supplierId] ?? supplierHealth[candidate.adapter]
  if (
    health?.cooldownUntilMs !== null &&
    health?.cooldownUntilMs !== undefined &&
    health.cooldownUntilMs - nowMs > FOUR_HOURS_MS
  ) {
    return false
  }
  return true
}

function resolveEffectiveVertical(
  defaultVertical: V2Vertical,
  candidate: DedupCandidateBase
): V2Vertical {
  if (
    defaultVertical === "packages_with_flight" &&
    candidate.packageMode === "land_only"
  ) {
    return "packages_land_only"
  }
  return defaultVertical
}

function resolveWinnerGroup(
  group: readonly DedupCandidateBase[],
  defaultVertical: V2Vertical,
  supplierHealth: SupplierHealthMap,
  nowMs: number
): DedupResolutionDecision[] {
  const hasMctTenantC = group.some(
    (c) =>
      c.adapter === "mct_mcp" &&
      isTenantCCandidate(c) &&
      isCandidateHealthyForLive(c, supplierHealth, nowMs)
  )

  const decorated = group.map((candidate) => {
    const vertical = resolveEffectiveVertical(defaultVertical, candidate)
    const supplyRole = getSupplyRoleForVertical(candidate.adapter, vertical)
    const roleScore = SUPPLY_ROLE_SCORE[supplyRole]
    const priorityRank =
      candidate.priorityRank ?? getV2VendorPolicy(candidate.adapter).priorityRank
    const healthy = isCandidateHealthyForLive(candidate, supplierHealth, nowMs)
    const suppressedTenantC =
      candidate.adapter === "skypass_mcp" &&
      isTenantCCandidate(candidate) &&
      hasMctTenantC
    return {
      candidate,
      supplyRole,
      roleScore,
      priorityRank,
      healthy,
      suppressedTenantC,
    }
  })

  // Natural precedence (ignoring health) identifies whether the winning healthy
  // offer was promoted via hot failover over an unhealthy higher-precedence source.
  const naturalOrder = [...decorated].sort((a, b) => {
    if (a.suppressedTenantC !== b.suppressedTenantC) {
      return a.suppressedTenantC ? 1 : -1
    }
    if (a.roleScore !== b.roleScore) return b.roleScore - a.roleScore
    const aNet = a.candidate.leadNetPkr ?? Number.POSITIVE_INFINITY
    const bNet = b.candidate.leadNetPkr ?? Number.POSITIVE_INFINITY
    if (aNet !== bNet) return aNet - bNet
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank
    return a.candidate.id.localeCompare(b.candidate.id)
  })
  const naturalPrimary = naturalOrder[0]!

  // Live selection prefers healthy candidates first, enforcing Single-Tenant-C,
  // `direct > consolidator > reseller` (`P-35`), lowest `leadNetPkr`, `priorityRank`.
  const liveOrder = [...decorated].sort((a, b) => {
    if (a.healthy !== b.healthy) return a.healthy ? -1 : 1
    if (a.suppressedTenantC !== b.suppressedTenantC) {
      return a.suppressedTenantC ? 1 : -1
    }
    if (a.roleScore !== b.roleScore) return b.roleScore - a.roleScore
    const aNet = a.candidate.leadNetPkr ?? Number.POSITIVE_INFINITY
    const bNet = b.candidate.leadNetPkr ?? Number.POSITIVE_INFINITY
    if (aNet !== bNet) return aNet - bNet
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank
    return a.candidate.id.localeCompare(b.candidate.id)
  })

  const winner = liveOrder[0]!
  const promotedViaFailover =
    winner.healthy &&
    !naturalPrimary.healthy &&
    winner.candidate.id !== naturalPrimary.candidate.id

  return liveOrder.map((entry, idx) => {
    if (idx === 0) {
      return {
        id: entry.candidate.id,
        supplierId: entry.candidate.supplierId,
        adapter: entry.candidate.adapter,
        supplyRole: entry.supplyRole,
        healthy: entry.healthy,
        visibilityMode: "live",
        dedupWinnerId: null,
        promotedViaFailover,
        suppressedTenantC: entry.suppressedTenantC,
      }
    }
    return {
      id: entry.candidate.id,
      supplierId: entry.candidate.supplierId,
      adapter: entry.candidate.adapter,
      supplyRole: entry.supplyRole,
      healthy: entry.healthy,
      visibilityMode: "backup_standby",
      dedupWinnerId: winner.candidate.id,
      promotedViaFailover: false,
      suppressedTenantC: entry.suppressedTenantC,
    }
  })
}

function resolveKeyedGroups<T extends DedupCandidateBase>(
  candidates: readonly T[],
  keyFn: (candidate: T) => string | null,
  defaultVertical: V2Vertical,
  supplierHealth: SupplierHealthMap,
  nowMs: number
): DedupResolutionDecision[] {
  const buckets = new Map<string, T[]>()
  const standalone: T[] = []

  for (const candidate of candidates) {
    const key = keyFn(candidate)?.trim() || null
    if (!key) {
      standalone.push(candidate)
      continue
    }
    const existing = buckets.get(key)
    if (existing) {
      existing.push(candidate)
    } else {
      buckets.set(key, [candidate])
    }
  }

  const results: DedupResolutionDecision[] = []
  for (const group of buckets.values()) {
    results.push(
      ...resolveWinnerGroup(group, defaultVertical, supplierHealth, nowMs)
    )
  }
  for (const solo of standalone) {
    results.push(
      ...resolveWinnerGroup([solo], defaultVertical, supplierHealth, nowMs)
    )
  }
  return results
}

/**
 * `E-111` v2 Umrah flight-group deduplication & automatic hot failover (`P-26`, `P-35`, `D-18`).
 */
export function resolveFlightGroupWinners(
  candidates: readonly FlightGroupDedupCandidate[],
  supplierHealth: SupplierHealthMap = {},
  nowMs = Date.now()
): DedupResolutionDecision[] {
  return resolveKeyedGroups(
    candidates,
    (c) => c.canonicalFlightKey,
    "packages_with_flight",
    supplierHealth,
    nowMs
  )
}

/**
 * `E-111` v2 standalone group-ticket deduplication & automatic hot failover (`P-35`).
 */
export function resolveGroupTicketWinners(
  candidates: readonly GroupTicketDedupCandidate[],
  supplierHealth: SupplierHealthMap = {},
  nowMs = Date.now()
): DedupResolutionDecision[] {
  return resolveKeyedGroups(
    candidates,
    (c) => c.canonicalTicketKey,
    "group_tickets",
    supplierHealth,
    nowMs
  )
}
