// covers: AC-1
import { describe, expect, it, vi } from "vitest"
import type { Database } from "@/db"
import {
  acquireVendorSlot,
  computeCooldownUntil,
  evaluateSlotAcquisition,
  getPktDateIso,
  getPktMinuteOfDay,
  getPktMinuteOfHour,
  getV2VendorPolicy,
  isWithinPktSyncWindow,
  parseRetryAfterSeconds,
  pruneRollingHourTimestamps,
  releaseVendorSlot,
  type D17StateSnapshot,
} from "@/lib/v2-engine"

// Helper: build UTC epoch ms for a PKT (UTC+5) wall-clock timestamp.
function pktMs(
  year: number,
  month1: number,
  day: number,
  hour: number,
  minute: number,
  second = 0
): number {
  return (
    Date.UTC(year, month1 - 1, day, hour, minute, second) - 5 * 60 * 60 * 1_000
  )
}

function emptyState(overrides: Partial<D17StateSnapshot> = {}): D17StateSnapshot {
  return {
    rollingHourTimestamps: [],
    dailyCallCount: 0,
    dailyBucketPktDate: null,
    lastCallAtMs: null,
    cooldownUntilMs: null,
    cooldownStatus: null,
    cooldownReason: null,
    inFlightOwner: null,
    inFlightLeaseUntilMs: null,
    activeGdsLockUntilMs: null,
    ...overrides,
  }
}

describe("d17-rate-guard (AC-1)", () => {
  describe("PKT (UTC+5) time helpers", () => {
    it("computes PKT date, minute-of-hour, and minute-of-day across UTC midnight boundary", () => {
      // 2026-12-30 20:30 UTC === 2026-12-31 01:30 PKT
      const utcEpoch = Date.UTC(2026, 11, 30, 20, 30, 0)
      expect(getPktDateIso(utcEpoch)).toBe("2026-12-31")
      expect(getPktMinuteOfHour(utcEpoch)).toBe(30)
      expect(getPktMinuteOfDay(utcEpoch)).toBe(90)
    })

    it("enforces [09:00, 23:00) PKT business window boundaries", () => {
      expect(isWithinPktSyncWindow(pktMs(2026, 12, 30, 8, 59))).toBe(false)
      expect(isWithinPktSyncWindow(pktMs(2026, 12, 30, 9, 0))).toBe(true)
      expect(isWithinPktSyncWindow(pktMs(2026, 12, 30, 15, 30))).toBe(true)
      expect(isWithinPktSyncWindow(pktMs(2026, 12, 30, 22, 59))).toBe(true)
      expect(isWithinPktSyncWindow(pktMs(2026, 12, 30, 23, 0))).toBe(false)
      expect(isWithinPktSyncWindow(pktMs(2026, 12, 30, 2, 0))).toBe(false)
    })
  })

  describe("rolling window & circuit breaker", () => {
    it("prunes timestamps older than 60 minutes", () => {
      const now = pktMs(2026, 12, 30, 14, 0)
      const pruned = pruneRollingHourTimestamps(
        [
          now - 61 * 60_000,
          now - 60 * 60_000,
          now - 59 * 60_000,
          now - 1_000,
          Number.NaN,
          now + 10_000,
        ],
        now
      )
      expect(pruned).toEqual([now - 59 * 60_000, now - 1_000])
    })

    it("parses numeric and HTTP-date Retry-After headers", () => {
      const now = pktMs(2026, 12, 30, 14, 0)
      expect(parseRetryAfterSeconds("2103", now)).toBe(2103)
      expect(parseRetryAfterSeconds(120, now)).toBe(120)
      expect(
        parseRetryAfterSeconds(new Date(now + 180_000).toUTCString(), now)
      ).toBe(180)
      expect(parseRetryAfterSeconds("invalid", now)).toBeNull()
      expect(parseRetryAfterSeconds(null, now)).toBeNull()
    })

    it("trips >= 60m cooldown or Retry-After + 120s (0 retries)", () => {
      const now = pktMs(2026, 12, 30, 14, 15)
      const floor = computeCooldownUntil(now, "429", { adapter: "upsky_mcp" })
      expect(floor.durationMs).toBe(60 * 60_000)
      expect(floor.cooldownUntilMs).toBe(now + 60 * 60_000)
      expect(floor.isSaerReloadDefer).toBe(false)

      const extended = computeCooldownUntil(now, "429", {
        adapter: "saer_mcp",
        retryAfterHeader: "4200",
      })
      expect(extended.durationMs).toBe((4200 + 120) * 1_000)
      expect(extended.isSaerReloadDefer).toBe(false)

      const saerShortRetry = computeCooldownUntil(now, "429", {
        adapter: "saer_mcp",
        retryAfterHeader: "2103",
      })
      // 2103 + 120 = 2223s < 3600s -> floor of 60m wins
      expect(saerShortRetry.durationMs).toBe(60 * 60_000)
    })

    it("applies special 10m defer when saer_mcp hits 5xx during :59-:03 PKT reload window (SG-V2-05)", () => {
      for (const minute of [59, 0, 1, 2, 3]) {
        const at = pktMs(2026, 12, 30, minute === 59 ? 13 : 14, minute)
        const res = computeCooldownUntil(at, "5xx", { adapter: "saer_mcp" })
        expect(res.isSaerReloadDefer).toBe(true)
        expect(res.durationMs).toBe(10 * 60_000)
      }
      // Outside :59-:03 -> standard 60m cooldown
      const outside = computeCooldownUntil(
        pktMs(2026, 12, 30, 14, 4),
        "5xx",
        { adapter: "saer_mcp" }
      )
      expect(outside.isSaerReloadDefer).toBe(false)
      expect(outside.durationMs).toBe(60 * 60_000)
    })
  })

  describe("evaluateSlotAcquisition", () => {
    it("blocks all callers during active cooldown", () => {
      const now = pktMs(2026, 12, 30, 14, 20)
      const state = emptyState({
        cooldownUntilMs: now + 30 * 60_000,
        cooldownStatus: "403",
      })
      const policy = getV2VendorPolicy("travelnetwork_mcp").d17
      for (const caller of [
        "sync",
        "admin_gds",
        "admin_verify",
        "local_mcp",
      ] as const) {
        const decision = evaluateSlotAcquisition(state, policy, caller, now)
        expect(decision.allowed).toBe(false)
        if (!decision.allowed) {
          expect(decision.reason).toBe("cooldown")
        }
      }
    })

    it("blocks sync outside PKT window, during SAER :59-:03, and when GDS lock is active", () => {
      const saerPolicy = getV2VendorPolicy("saer_mcp").d17

      const nightDecision = evaluateSlotAcquisition(
        emptyState(),
        saerPolicy,
        "sync",
        pktMs(2026, 12, 30, 23, 15)
      )
      expect(nightDecision.allowed).toBe(false)
      if (!nightDecision.allowed) {
        expect(nightDecision.reason).toBe("outside_pkt_window")
      }

      const reloadDecision = evaluateSlotAcquisition(
        emptyState(),
        saerPolicy,
        "sync",
        pktMs(2026, 12, 30, 14, 2)
      )
      expect(reloadDecision.allowed).toBe(false)
      if (!reloadDecision.allowed) {
        expect(reloadDecision.reason).toBe("reload_window")
      }

      const now = pktMs(2026, 12, 30, 14, 15)
      const yieldDecision = evaluateSlotAcquisition(
        emptyState({ activeGdsLockUntilMs: now + 20_000 }),
        saerPolicy,
        "sync",
        now
      )
      expect(yieldDecision.allowed).toBe(false)
      if (!yieldDecision.allowed) {
        expect(yieldDecision.reason).toBe("gds_lock_active")
        expect(yieldDecision.retryAfterMs).toBe(20_000)
      }

      // Interactive caller is NOT blocked by PKT night window or SAER :59-:03
      const interactiveAtNight = evaluateSlotAcquisition(
        emptyState(),
        saerPolicy,
        "admin_verify",
        pktMs(2026, 12, 30, 23, 59)
      )
      expect(interactiveAtNight.allowed).toBe(true)
      if (interactiveAtNight.allowed) {
        expect(interactiveAtNight.activeGdsLockUntilMs).toBe(
          pktMs(2026, 12, 30, 23, 59) + 30_000
        )
      }
    })

    it("enforces concurrency=1 via 90s lease and auto-recovers expired leases (RT-10)", () => {
      const now = pktMs(2026, 12, 30, 14, 15)
      const policy = getV2VendorPolicy("upsky_mcp").d17

      const blocked = evaluateSlotAcquisition(
        emptyState({
          inFlightOwner: "sync",
          inFlightLeaseUntilMs: now + 45_000,
        }),
        policy,
        "admin_gds",
        now
      )
      expect(blocked.allowed).toBe(false)
      if (!blocked.allowed) {
        expect(blocked.reason).toBe("in_flight_lease")
      }

      const recovered = evaluateSlotAcquisition(
        emptyState({
          inFlightOwner: "sync",
          inFlightLeaseUntilMs: now - 1_000, // crashed worker lease expired
        }),
        policy,
        "sync",
        now,
        () => 0
      )
      expect(recovered.allowed).toBe(true)
      if (recovered.allowed) {
        expect(recovered.leaseUntilMs).toBe(now + 90_000)
      }
    })

    it("enforces rolling 60m cap, daily cap for TFC, and randomized 8-15s pacing delay", () => {
      const now = pktMs(2026, 12, 30, 14, 15)
      const rahimiaPolicy = getV2VendorPolicy("rahimia_mcp").d17 // max 6/hr
      const fullHour = Array.from(
        { length: 6 },
        (_, i) => now - (50 - i * 5) * 60_000
      )
      const capped = evaluateSlotAcquisition(
        emptyState({ rollingHourTimestamps: fullHour }),
        rahimiaPolicy,
        "sync",
        now
      )
      expect(capped.allowed).toBe(false)
      if (!capped.allowed) {
        expect(capped.reason).toBe("hourly_cap")
      }

      const tfcPolicy = getV2VendorPolicy("tfc_mcp").d17 // dailyOnly, 3/day
      const dailyBlocked = evaluateSlotAcquisition(
        emptyState({
          dailyBucketPktDate: getPktDateIso(now),
          dailyCallCount: 3,
        }),
        tfcPolicy,
        "sync",
        now
      )
      expect(dailyBlocked.allowed).toBe(false)
      if (!dailyBlocked.allowed) {
        expect(dailyBlocked.reason).toBe("daily_cap")
      }

      // Interactive admin_gds bypasses sync dailyOnly rate cap
      const gdsAllowed = evaluateSlotAcquisition(
        emptyState({
          dailyBucketPktDate: getPktDateIso(now),
          dailyCallCount: 3,
        }),
        tfcPolicy,
        "admin_gds",
        now,
        () => 1
      )
      expect(gdsAllowed.allowed).toBe(true)

      // Pacing delay: last call 2s ago, random=0 -> 8s gap -> wait 6s; random=1 -> 15s gap -> wait 13s
      const minWait = evaluateSlotAcquisition(
        emptyState({ lastCallAtMs: now - 2_000 }),
        rahimiaPolicy,
        "sync",
        now,
        () => 0
      )
      const maxWait = evaluateSlotAcquisition(
        emptyState({ lastCallAtMs: now - 2_000 }),
        rahimiaPolicy,
        "sync",
        now,
        () => 1
      )
      expect(minWait.allowed && minWait.waitMs).toBe(6_000)
      expect(maxWait.allowed && maxWait.waitMs).toBe(13_000)
    })
  })

  describe("transactional Drizzle wrappers (mocked tx)", () => {
    it("acquires a FOR UPDATE lease and releases cleanly on ok and error", async () => {
      const now = pktMs(2026, 12, 30, 14, 15)
      const updates: Array<Record<string, unknown>> = []
      const forSpy = vi.fn().mockReturnValue({
        limit: vi.fn().mockResolvedValue([
          {
            supplierId: "sup-1",
            rollingHourTimestampsJson: [],
            dailyCallCount: 0,
            dailyBucketPktDate: null,
            lastCallAt: null,
            cooldownUntil: null,
            cooldownStatus: null,
            cooldownReason: null,
            inFlightOwner: null,
            inFlightLeaseUntil: null,
            activeGdsLockUntil: null,
            updatedAt: new Date(now),
          },
        ]),
      })
      const mockTx = {
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockReturnValue({
            onConflictDoNothing: vi.fn().mockResolvedValue(undefined),
          }),
        }),
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({
            where: vi.fn().mockReturnValue({
              for: forSpy,
            }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          set: vi.fn((payload: Record<string, unknown>) => {
            updates.push(payload)
            return {
              where: vi.fn().mockResolvedValue(undefined),
            }
          }),
        }),
      }
      const mockDb = {
        transaction: vi.fn(
          async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)
        ),
      } as unknown as Database

      const acquired = await acquireVendorSlot({
        supplierId: "sup-1",
        adapter: "travelsnetwork_gds",
        callerKind: "admin_gds",
        nowMs: now,
        randomFn: () => 0,
        database: mockDb,
      })
      expect(acquired.allowed).toBe(true)
      expect(forSpy).toHaveBeenCalledWith("update")
      expect(updates[0]?.inFlightOwner).toBe("admin_gds")
      expect(updates[0]?.activeGdsLockUntil).toBeInstanceOf(Date)

      await releaseVendorSlot({
        supplierId: "sup-1",
        adapter: "travelsnetwork_gds",
        outcome: "ok",
        nowMs: now + 2_000,
        database: mockDb,
      })
      expect(updates[1]?.inFlightOwner).toBeNull()
      expect(updates[1]?.dailyCallCount).toBe(1)
      expect(updates[1]?.dailyBucketPktDate).toBe("2026-12-30")

      await releaseVendorSlot({
        supplierId: "sup-1",
        adapter: "travelsnetwork_gds",
        outcome: "error",
        status: "429",
        retryAfterHeader: "3900",
        nowMs: now + 3_000,
        database: mockDb,
      })
      expect(updates[2]?.cooldownStatus).toBe("429")
      expect((updates[2]?.cooldownUntil as Date).getTime()).toBe(
        now + 3_000 + (3900 + 120) * 1_000
      )
    })
  })
})
