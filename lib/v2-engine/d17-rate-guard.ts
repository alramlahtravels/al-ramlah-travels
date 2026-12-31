import { eq } from "drizzle-orm"
import { db, withTransaction, type Database } from "@/db"
import { vendorRateLimitState } from "@/db/schema/suppliers"
import type {
  D17Policy,
  D17SlotDecision,
  D17StateSnapshot,
  RateLimitCooldownStatus,
  RateLimitOwner,
  VendorAdapter,
} from "./types"
import { getV2VendorPolicy } from "./vendor-policy"

const PKT_OFFSET_MS = 5 * 60 * 60 * 1_000
const MINUTES_PER_DAY = 24 * 60
const DEFAULT_BUFFER_AFTER_RETRY_AFTER_MS = 120 * 1_000
const DEFAULT_COOLDOWN_MS = 60 * 60 * 1_000
const SAER_RELOAD_DEFER_MS = 10 * 60 * 1_000
const DEFAULT_ROLLING_WINDOW_MS = 60 * 60 * 1_000

// ==========================================
// PURE PKT (`Asia/Karachi`, UTC+5) TIME HELPERS
// ==========================================

function toPktDate(nowMs: number): Date {
  return new Date(nowMs + PKT_OFFSET_MS)
}

/**
 * Returns `YYYY-MM-DD` in `Asia/Karachi` (`UTC+5`).
 */
export function getPktDateIso(nowMs: number): string {
  return toPktDate(nowMs).toISOString().slice(0, 10)
}

/**
 * Returns minute of hour `0..59` in `Asia/Karachi` (`UTC+5`).
 */
export function getPktMinuteOfHour(nowMs: number): number {
  return toPktDate(nowMs).getUTCMinutes()
}

/**
 * Returns minute of day `0..1439` in `Asia/Karachi` (`UTC+5`).
 */
export function getPktMinuteOfDay(nowMs: number): number {
  const pkt = toPktDate(nowMs)
  return pkt.getUTCHours() * 60 + pkt.getUTCMinutes()
}

/**
 * Adds `days` calendar days to an ISO `YYYY-MM-DD` string using UTC calendar math.
 */
export function addCalendarDaysIso(isoDate: string, days: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00.000Z`)
  if (!Number.isFinite(baseMs)) return isoDate
  return new Date(baseMs + days * 86_400_000).toISOString().slice(0, 10)
}

/**
 * Computes signed whole calendar days `toIso - fromIso`.
 */
export function diffCalendarDaysIso(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00.000Z`)
  const toMs = Date.parse(`${toIso}T00:00:00.000Z`)
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return Number.NaN
  return Math.round((toMs - fromMs) / 86_400_000)
}

function parseHhMmToMinutes(hhmm: string, fallback: number): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim())
  if (!match?.[1] || !match[2]) return fallback
  const hours = Number.parseInt(match[1], 10)
  const minutes = Number.parseInt(match[2], 10)
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return fallback
  return hours * 60 + minutes
}

/**
 * Returns `true` when `nowMs` falls within `[startPkt, endPkt)` in `Asia/Karachi` (`UTC+5`).
 */
export function isWithinPktSyncWindow(
  nowMs: number,
  startPkt = "09:00",
  endPkt = "23:00"
): boolean {
  const start = parseHhMmToMinutes(startPkt, 9 * 60)
  const end = parseHhMmToMinutes(endPkt, 23 * 60)
  const current = getPktMinuteOfDay(nowMs)
  if (start === end) return true
  if (start < end) {
    return current >= start && current < end
  }
  return current >= start || current < end
}

function msUntilNextPktWindowStart(
  nowMs: number,
  startPkt = "09:00"
): { retryAfterMs: number; untilMs: number } {
  const startMinutes = parseHhMmToMinutes(startPkt, 9 * 60)
  const pkt = toPktDate(nowMs)
  const currentMinutes = pkt.getUTCHours() * 60 + pkt.getUTCMinutes()
  const currentSecondsMs = pkt.getUTCSeconds() * 1_000 + pkt.getUTCMilliseconds()
  let deltaMinutes = startMinutes - currentMinutes
  if (deltaMinutes <= 0) {
    deltaMinutes += MINUTES_PER_DAY
  }
  const retryAfterMs = Math.max(1_000, deltaMinutes * 60_000 - currentSecondsMs)
  return { retryAfterMs, untilMs: nowMs + retryAfterMs }
}

function msUntilEndOfSkipMinutes(
  nowMs: number,
  skipMinutes: readonly number[]
): { retryAfterMs: number; untilMs: number } {
  const skipSet = new Set(skipMinutes)
  const pkt = toPktDate(nowMs)
  const currentMinute = pkt.getUTCMinutes()
  const currentSubMinuteMs = pkt.getUTCSeconds() * 1_000 + pkt.getUTCMilliseconds()
  let minutesAhead = 1
  while (minutesAhead < 60 && skipSet.has((currentMinute + minutesAhead) % 60)) {
    minutesAhead += 1
  }
  const retryAfterMs = Math.max(1_000, minutesAhead * 60_000 - currentSubMinuteMs)
  return { retryAfterMs, untilMs: nowMs + retryAfterMs }
}

function msUntilNextPktMidnight(nowMs: number): {
  retryAfterMs: number
  untilMs: number
} {
  const pkt = toPktDate(nowMs)
  const elapsedTodayMs =
    ((pkt.getUTCHours() * 60 + pkt.getUTCMinutes()) * 60 + pkt.getUTCSeconds()) *
      1_000 +
    pkt.getUTCMilliseconds()
  const retryAfterMs = Math.max(1_000, 86_400_000 - elapsedTodayMs)
  return { retryAfterMs, untilMs: nowMs + retryAfterMs }
}

// ==========================================
// ROLLING WINDOW & CIRCUIT BREAKER
// ==========================================

/**
 * Retains finite timestamps inside `(nowMs - windowMs, nowMs + 5_000]`.
 */
export function pruneRollingHourTimestamps(
  timestamps: readonly number[],
  nowMs: number,
  windowMs = DEFAULT_ROLLING_WINDOW_MS
): number[] {
  const cutoff = nowMs - windowMs
  return timestamps
    .filter(
      (ts) => Number.isFinite(ts) && ts > cutoff && ts <= nowMs + 5_000
    )
    .sort((a, b) => a - b)
}

/**
 * Parses an HTTP `Retry-After` header (delta-seconds or HTTP-date) into seconds.
 */
export function parseRetryAfterSeconds(
  header: string | number | null | undefined,
  nowMs = Date.now()
): number | null {
  if (typeof header === "number") {
    return Number.isFinite(header) && header >= 0 ? Math.ceil(header) : null
  }
  if (typeof header !== "string") return null
  const trimmed = header.trim()
  if (!trimmed) return null
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const num = Number.parseFloat(trimmed)
    return Number.isFinite(num) && num >= 0 ? Math.ceil(num) : null
  }
  const dateMs = Date.parse(trimmed)
  if (!Number.isFinite(dateMs)) return null
  return Math.max(0, Math.ceil((dateMs - nowMs) / 1_000))
}

export interface ComputeCooldownOptions {
  readonly adapter?: VendorAdapter
  readonly retryAfterSeconds?: number | null
  readonly retryAfterHeader?: string | number | null
  readonly defaultCooldownMs?: number
  readonly saerReloadCooldownMs?: number
}

/**
 * Computes a `0`-retry circuit-breaker cooldown timestamp (`D-17`, `SG-V2-05`).
 * - Special case: `saer_mcp` `5xx` during top-of-hour `:59–:03` reload window -> `10m` defer.
 * - All other `403/429/5xx/challenge/quota/totp`: `max(60m, Retry-After + 120s)`.
 */
export function computeCooldownUntil(
  nowMs: number,
  status: RateLimitCooldownStatus,
  options: ComputeCooldownOptions = {}
): {
  readonly cooldownUntilMs: number
  readonly durationMs: number
  readonly reason: string
  readonly isSaerReloadDefer: boolean
} {
  const skipMinutes =
    options.adapter === "saer_mcp"
      ? (getV2VendorPolicy("saer_mcp").d17.skipMinutesOfHour ?? [59, 0, 1, 2, 3])
      : []
  const pktMinute = getPktMinuteOfHour(nowMs)

  if (
    options.adapter === "saer_mcp" &&
    status === "5xx" &&
    skipMinutes.includes(pktMinute)
  ) {
    const deferMs = options.saerReloadCooldownMs ?? SAER_RELOAD_DEFER_MS
    return {
      cooldownUntilMs: nowMs + deferMs,
      durationMs: deferMs,
      reason: `SAER top-of-hour reload 5xx at PKT :${String(pktMinute).padStart(2, "0")} — 10m defer (0 retries)`,
      isSaerReloadDefer: true,
    }
  }

  const parsedHeaderSeconds =
    options.retryAfterSeconds ??
    parseRetryAfterSeconds(options.retryAfterHeader, nowMs)
  const retryBasedMs =
    parsedHeaderSeconds !== null
      ? parsedHeaderSeconds * 1_000 + DEFAULT_BUFFER_AFTER_RETRY_AFTER_MS
      : 0
  const floorMs = options.defaultCooldownMs ?? DEFAULT_COOLDOWN_MS
  const durationMs = Math.max(floorMs, retryBasedMs)

  return {
    cooldownUntilMs: nowMs + durationMs,
    durationMs,
    reason:
      parsedHeaderSeconds !== null
        ? `Circuit breaker (${status}, 0 retries): Retry-After ${parsedHeaderSeconds}s + 120s buffer`
        : `Circuit breaker (${status}, 0 retries): ${Math.round(durationMs / 60_000)}m cooldown`,
    isSaerReloadDefer: false,
  }
}

// ==========================================
// PURE SLOT ACQUISITION EVALUATOR (`AC-1`)
// ==========================================

/**
 * Pure deterministic `D-17` slot gate matching `RT-10` & `SG-V2-05`.
 * Order:
 * 1. Circuit-breaker cooldown (all callers)
 * 2. Sync-only guards: PKT `09:00–23:00` window -> `skipMinutesOfHour` -> `activeGdsLockUntil` yield
 * 3. Crash-safe `90s` `inFlightLeaseUntil` (`concurrency = 1`; expired lease auto-recovers)
 * 4. Rolling 60-minute cap
 * 5. Sync-only daily cap (`dailyOnly` e.g. TFC `3 GETs/day`)
 * 6. Randomized `8–15s` pacing delay `waitMs`
 */
export function evaluateSlotAcquisition(
  state: D17StateSnapshot,
  policy: D17Policy,
  callerKind: RateLimitOwner,
  nowMs: number,
  randomFn: () => number = Math.random
): D17SlotDecision {
  // 1. Active circuit-breaker cooldown blocks every caller kind
  if (state.cooldownUntilMs !== null && state.cooldownUntilMs > nowMs) {
    return {
      allowed: false,
      reason: "cooldown",
      retryAfterMs: state.cooldownUntilMs - nowMs,
      untilMs: state.cooldownUntilMs,
    }
  }

  // 2. Background sync yields to business window, SAER reload window, and interactive GDS/verify
  if (callerKind === "sync") {
    if (
      !isWithinPktSyncWindow(
        nowMs,
        policy.windowStartPkt,
        policy.windowEndPkt
      )
    ) {
      const next = msUntilNextPktWindowStart(nowMs, policy.windowStartPkt)
      return {
        allowed: false,
        reason: "outside_pkt_window",
        retryAfterMs: next.retryAfterMs,
        untilMs: next.untilMs,
      }
    }

    const skipMinutes = policy.skipMinutesOfHour ?? []
    if (
      skipMinutes.length > 0 &&
      skipMinutes.includes(getPktMinuteOfHour(nowMs))
    ) {
      const next = msUntilEndOfSkipMinutes(nowMs, skipMinutes)
      return {
        allowed: false,
        reason: "reload_window",
        retryAfterMs: next.retryAfterMs,
        untilMs: next.untilMs,
      }
    }

    if (
      state.activeGdsLockUntilMs !== null &&
      state.activeGdsLockUntilMs > nowMs
    ) {
      return {
        allowed: false,
        reason: "gds_lock_active",
        retryAfterMs: state.activeGdsLockUntilMs - nowMs,
        untilMs: state.activeGdsLockUntilMs,
      }
    }
  }

  // 3. Strict concurrency = 1 via auto-expiring 90s lease
  if (
    state.inFlightLeaseUntilMs !== null &&
    state.inFlightLeaseUntilMs > nowMs
  ) {
    return {
      allowed: false,
      reason: "in_flight_lease",
      retryAfterMs: state.inFlightLeaseUntilMs - nowMs,
      untilMs: state.inFlightLeaseUntilMs,
    }
  }

  // 4. Rolling 60-minute call cap
  const pruned = pruneRollingHourTimestamps(
    state.rollingHourTimestamps,
    nowMs,
    policy.rollingWindowMs
  )
  const effectiveHourlyCap =
    callerKind === "admin_gds" && policy.gdsMaxCallsPerHour !== null
      ? policy.gdsMaxCallsPerHour
      : policy.maxCallsPerHour
  if (pruned.length >= effectiveHourlyCap) {
    const oldestInWindow = pruned[0]!
    const untilMs = oldestInWindow + policy.rollingWindowMs
    return {
      allowed: false,
      reason: "hourly_cap",
      retryAfterMs: Math.max(1_000, untilMs - nowMs),
      untilMs,
    }
  }

  // 5. Daily cap for `dailyOnly` sync adapters (e.g. TFC 3 GETs/day rates)
  if (
    callerKind === "sync" &&
    policy.dailyOnly &&
    policy.maxCallsPerDay !== null
  ) {
    const todayPkt = getPktDateIso(nowMs)
    if (
      state.dailyBucketPktDate === todayPkt &&
      state.dailyCallCount >= policy.maxCallsPerDay
    ) {
      const next = msUntilNextPktMidnight(nowMs)
      return {
        allowed: false,
        reason: "daily_cap",
        retryAfterMs: next.retryAfterMs,
        untilMs: next.untilMs,
      }
    }
  }

  // 6. Randomized human-speed pacing delay (`8–15s` default)
  const clampedRand = Math.min(1, Math.max(0, randomFn()))
  const minDelay = Math.max(0, policy.minDelayMs)
  const maxDelay = Math.max(minDelay, policy.maxDelayMs)
  const targetGapMs = Math.round(minDelay + clampedRand * (maxDelay - minDelay))
  const waitMs =
    state.lastCallAtMs !== null
      ? Math.max(0, state.lastCallAtMs + targetGapMs - nowMs)
      : 0

  const leaseUntilMs = nowMs + policy.leaseDurationMs
  const activeGdsLockUntilMs =
    callerKind !== "sync"
      ? nowMs + policy.gdsYieldLockMs
      : state.activeGdsLockUntilMs !== null && state.activeGdsLockUntilMs > nowMs
        ? state.activeGdsLockUntilMs
        : null

  return {
    allowed: true,
    waitMs,
    leaseUntilMs,
    activeGdsLockUntilMs,
    rollingCount: pruned.length,
    remainingHourlyBudget: Math.max(0, effectiveHourlyCap - pruned.length),
  }
}

// ==========================================
// TRANSACTIONAL DRIZZLE SHELLS (`FOR UPDATE` `RT-10`)
// ==========================================

function rowToStateSnapshot(
  row: typeof vendorRateLimitState.$inferSelect
): D17StateSnapshot {
  return {
    rollingHourTimestamps: Array.isArray(row.rollingHourTimestampsJson)
      ? row.rollingHourTimestampsJson
      : [],
    dailyCallCount: row.dailyCallCount,
    dailyBucketPktDate: row.dailyBucketPktDate,
    lastCallAtMs: row.lastCallAt ? row.lastCallAt.getTime() : null,
    cooldownUntilMs: row.cooldownUntil ? row.cooldownUntil.getTime() : null,
    cooldownStatus: row.cooldownStatus,
    cooldownReason: row.cooldownReason,
    inFlightOwner: row.inFlightOwner,
    inFlightLeaseUntilMs: row.inFlightLeaseUntil
      ? row.inFlightLeaseUntil.getTime()
      : null,
    activeGdsLockUntilMs: row.activeGdsLockUntil
      ? row.activeGdsLockUntil.getTime()
      : null,
  }
}

export interface AcquireVendorSlotParams {
  readonly supplierId: string
  readonly adapter: VendorAdapter
  readonly callerKind: RateLimitOwner
  readonly policyOverride?: Partial<D17Policy>
  readonly nowMs?: number
  readonly randomFn?: () => number
  readonly database?: Database
}

/**
 * Atomically acquires a crash-safe `90s` `D-17` lease via `SELECT ... FOR UPDATE`.
 * Interactive callers (`admin_gds | admin_verify | local_mcp`) also set a `30s`
 * `active_gds_lock_until` so background `sync` yields immediately.
 */
export async function acquireVendorSlot(
  params: AcquireVendorSlotParams
): Promise<D17SlotDecision> {
  const nowMs = params.nowMs ?? Date.now()
  const basePolicy = getV2VendorPolicy(params.adapter).d17
  const policy: D17Policy = params.policyOverride
    ? { ...basePolicy, ...params.policyOverride }
    : basePolicy

  return withTransaction(async (tx) => {
    await tx
      .insert(vendorRateLimitState)
      .values({
        supplierId: params.supplierId,
        rollingHourTimestampsJson: [],
        dailyCallCount: 0,
      })
      .onConflictDoNothing()

    const rows = await tx
      .select()
      .from(vendorRateLimitState)
      .where(eq(vendorRateLimitState.supplierId, params.supplierId))
      .for("update")
      .limit(1)

    const currentRow = rows[0]
    if (!currentRow) {
      throw new Error(
        `Missing vendor_rate_limit_state row for supplier ${params.supplierId}`
      )
    }

    const decision = evaluateSlotAcquisition(
      rowToStateSnapshot(currentRow),
      policy,
      params.callerKind,
      nowMs,
      params.randomFn
    )

    if (!decision.allowed) {
      return decision
    }

    const pruned = pruneRollingHourTimestamps(
      Array.isArray(currentRow.rollingHourTimestampsJson)
        ? currentRow.rollingHourTimestampsJson
        : [],
      nowMs,
      policy.rollingWindowMs
    )

    await tx
      .update(vendorRateLimitState)
      .set({
        rollingHourTimestampsJson: pruned,
        inFlightOwner: params.callerKind,
        inFlightLeaseUntil: new Date(decision.leaseUntilMs),
        activeGdsLockUntil:
          decision.activeGdsLockUntilMs !== null
            ? new Date(decision.activeGdsLockUntilMs)
            : null,
      })
      .where(eq(vendorRateLimitState.supplierId, params.supplierId))

    return decision
  }, params.database ?? db)
}

export type ReleaseVendorSlotParams =
  | {
      readonly supplierId: string
      readonly adapter: VendorAdapter
      readonly outcome: "ok"
      readonly nowMs?: number
      readonly database?: Database
    }
  | {
      readonly supplierId: string
      readonly adapter: VendorAdapter
      readonly outcome: "error"
      readonly status: RateLimitCooldownStatus
      readonly retryAfterSeconds?: number | null
      readonly retryAfterHeader?: string | number | null
      readonly reason?: string | null
      readonly nowMs?: number
      readonly database?: Database
    }

/**
 * Releases an active `D-17` lease inside a `FOR UPDATE` transaction.
 * - On `"ok"`: appends `nowMs` to rolling 60m timestamps, updates `lastCallAt` & PKT daily counter.
 * - On `"error"`: trips the `0`-retry circuit-breaker cooldown immediately.
 */
export async function releaseVendorSlot(
  params: ReleaseVendorSlotParams
): Promise<void> {
  const nowMs = params.nowMs ?? Date.now()
  const policy = getV2VendorPolicy(params.adapter).d17
  const todayPkt = getPktDateIso(nowMs)

  await withTransaction(async (tx) => {
    await tx
      .insert(vendorRateLimitState)
      .values({
        supplierId: params.supplierId,
        rollingHourTimestampsJson: [],
        dailyCallCount: 0,
      })
      .onConflictDoNothing()

    const rows = await tx
      .select()
      .from(vendorRateLimitState)
      .where(eq(vendorRateLimitState.supplierId, params.supplierId))
      .for("update")
      .limit(1)

    const currentRow = rows[0]
    if (!currentRow) return

    const pruned = pruneRollingHourTimestamps(
      Array.isArray(currentRow.rollingHourTimestampsJson)
        ? currentRow.rollingHourTimestampsJson
        : [],
      nowMs,
      policy.rollingWindowMs
    )

    if (params.outcome === "ok") {
      const nextDailyCount =
        currentRow.dailyBucketPktDate === todayPkt
          ? currentRow.dailyCallCount + 1
          : 1
      await tx
        .update(vendorRateLimitState)
        .set({
          rollingHourTimestampsJson: [...pruned, nowMs],
          dailyCallCount: nextDailyCount,
          dailyBucketPktDate: todayPkt,
          lastCallAt: new Date(nowMs),
          inFlightOwner: null,
          inFlightLeaseUntil: null,
        })
        .where(eq(vendorRateLimitState.supplierId, params.supplierId))
      return
    }

    const cooldown = computeCooldownUntil(nowMs, params.status, {
      adapter: params.adapter,
      retryAfterSeconds: params.retryAfterSeconds,
      retryAfterHeader: params.retryAfterHeader,
      defaultCooldownMs: policy.defaultCooldownMs,
      saerReloadCooldownMs: policy.saerReloadCooldownMs,
    })

    await tx
      .update(vendorRateLimitState)
      .set({
        rollingHourTimestampsJson: pruned,
        lastCallAt: new Date(nowMs),
        cooldownUntil: new Date(cooldown.cooldownUntilMs),
        cooldownStatus: params.status,
        cooldownReason: params.reason?.trim() || cooldown.reason,
        inFlightOwner: null,
        inFlightLeaseUntil: null,
      })
      .where(eq(vendorRateLimitState.supplierId, params.supplierId))
  }, params.database ?? db)
}
