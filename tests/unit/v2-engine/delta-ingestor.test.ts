// covers: AC-4
import { describe, expect, it, vi } from "vitest"
import type { Database } from "@/db"
import {
  computeCanonicalDeltaHash,
  computeEffectiveSellableSeats,
  detectFlightScheduleChange,
  evaluateDropRatioBreaker,
  recordFlightScheduleAlertIfNeeded,
  shouldSkipUnchangedDelta,
  softArchiveMissingFlightGroups,
  softArchiveMissingGroupTickets,
} from "@/lib/v2-engine"

describe("delta-ingestor (AC-4, RT-05, RT-07, SAER-WIN-01, SG-V2-04)", () => {
  it("computes deterministic key-order-independent SHA-256 delta hashes", () => {
    const h1 = computeCanonicalDeltaHash({
      b: 2,
      a: 1,
      nested: { y: "hi", x: [1, 2, 3], ignored: undefined },
    })
    const h2 = computeCanonicalDeltaHash({
      nested: { x: [1, 2, 3], y: "hi" },
      a: 1,
      b: 2,
    })
    expect(h1).toHaveLength(64)
    expect(h1).toBe(h2)
    expect(
      shouldSkipUnchangedDelta(h1, { a: 1, b: 2, nested: { x: [1, 2, 3], y: "hi" } })
        .skip
    ).toBe(true)
    expect(
      shouldSkipUnchangedDelta(h1, { a: 1, b: 3, nested: { x: [1, 2, 3], y: "hi" } })
        .skip
    ).toBe(false)
  })

  it("blocks closures on partial/failed runs and enforces 2-scan >50% drop-ratio breaker (SG-V2-04)", () => {
    for (const status of ["partial", "cooldown", "failed", "drop_breaker"] as const) {
      const res = evaluateDropRatioBreaker({
        runStatus: status,
        previousActiveCount: 100,
        currentSeenCount: 95,
        previousConsecutiveDrops: 1,
      })
      expect(res.allowClosure).toBe(false)
      expect(res.tripped).toBe(true)
    }

    // Drop of 60% on scan #1 -> trip breaker (1/2)
    const scan1 = evaluateDropRatioBreaker({
      runStatus: "succeeded",
      previousActiveCount: 100,
      currentSeenCount: 40,
      previousConsecutiveDrops: 0,
    })
    expect(scan1.allowClosure).toBe(false)
    expect(scan1.tripped).toBe(true)
    expect(scan1.dropRatio).toBeCloseTo(0.6)
    expect(scan1.nextConsecutiveDrops).toBe(1)

    // Confirmed on scan #2 -> allow closure (2/2)
    const scan2 = evaluateDropRatioBreaker({
      runStatus: "succeeded",
      previousActiveCount: 100,
      currentSeenCount: 40,
      previousConsecutiveDrops: scan1.nextConsecutiveDrops,
    })
    expect(scan2.allowClosure).toBe(true)
    expect(scan2.tripped).toBe(false)
    expect(scan2.nextConsecutiveDrops).toBe(2)

    // Within 50% boundary -> resets consecutive drop counter
    const safe = evaluateDropRatioBreaker({
      runStatus: "succeeded",
      previousActiveCount: 100,
      currentSeenCount: 50,
      previousConsecutiveDrops: 1,
    })
    expect(safe.allowClosure).toBe(true)
    expect(safe.nextConsecutiveDrops).toBe(0)
  })

  it("computes RT-05 non-double-counting sellable seats", () => {
    expect(
      computeEffectiveSellableSeats({
        isDirectAdhoc: false,
        vendorAvailableSeats: 6,
        localUnconfirmedHolds: 2,
        totalSeats: 20,
        bookedSeats: 18, // ignored on vendor-synced rows!
      })
    ).toBe(4)

    expect(
      computeEffectiveSellableSeats({
        isDirectAdhoc: false,
        vendorAvailableSeats: 2,
        localUnconfirmedHolds: 5,
      })
    ).toBe(0)

    expect(
      computeEffectiveSellableSeats({
        isDirectAdhoc: true,
        totalSeats: 20,
        bookedSeats: 14,
      })
    ).toBe(6)
  })

  it("detects airline schedule shifts across all 6 SAER-WIN-01 fields", () => {
    const base = {
      outboundFlightNo: "SV-0739",
      departureDate: "2027-01-20",
      outboundDepTime: "01:35",
      returnFlightNo: "SV734",
      returnDate: "2027-02-09",
      returnDepTime: "16:35",
    }
    const unchanged = detectFlightScheduleChange(base, {
      ...base,
      outboundFlightNo: "SV739",
    })
    expect(unchanged.changed).toBe(false)
    expect(unchanged.changedFields).toEqual([])

    const shifted = detectFlightScheduleChange(base, {
      ...base,
      outboundDepTime: "04:10",
      returnDate: "2027-02-10",
    })
    expect(shifted.changed).toBe(true)
    expect(shifted.changedFields).toEqual(["outboundDepTime", "returnDate"])
    expect(shifted.oldSchedule.outboundTime).toBe("01:35")
    expect(shifted.newSchedule.outboundTime).toBe("04:10")
  })

  it("records alerts and soft-archives (never deletes!) via Drizzle tx wrappers", async () => {
    const inserts: Array<Record<string, unknown>> = []
    const updates: Array<Record<string, unknown>> = []
    const mockTx = {
      insert: vi.fn().mockReturnValue({
        values: vi.fn(async (payload: Record<string, unknown>) => {
          inserts.push(payload)
        }),
      }),
      update: vi.fn().mockReturnValue({
        set: vi.fn((payload: Record<string, unknown>) => {
          updates.push(payload)
          return {
            where: vi.fn().mockReturnValue({
              returning: vi.fn().mockResolvedValue([{ id: "fg-old-1" }]),
            }),
          }
        }),
      }),
    }
    const mockDb = {
      transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)
      ),
    } as unknown as Database

    // Skips when no affected applications
    const skipped = await recordFlightScheduleAlertIfNeeded({
      database: mockDb,
      flightGroupId: "fg-1",
      previous: { outboundFlightNo: "SV739", outboundDepTime: "01:35" },
      next: { outboundFlightNo: "SV739", outboundDepTime: "03:00" },
      affectedApplicationIds: [],
    })
    expect(skipped.created).toBe(false)
    expect(inserts).toHaveLength(0)

    const recorded = await recordFlightScheduleAlertIfNeeded({
      database: mockDb,
      flightGroupId: "fg-1",
      previous: { outboundFlightNo: "SV739", outboundDepTime: "01:35" },
      next: { outboundFlightNo: "SV739", outboundDepTime: "03:00" },
      affectedApplicationIds: ["app-1", "app-2"],
    })
    expect(recorded.created).toBe(true)
    expect(inserts[0]?.affectedApplicationIdsJson).toEqual(["app-1", "app-2"])

    // Blocked by drop breaker -> 0 updates
    const blockedArchive = await softArchiveMissingFlightGroups({
      database: mockDb,
      supplierId: "sup-1",
      activeIdsToKeep: ["fg-keep"],
      dropBreakerDecision: evaluateDropRatioBreaker({
        runStatus: "partial",
        previousActiveCount: 10,
        currentSeenCount: 8,
        previousConsecutiveDrops: 0,
      }),
    })
    expect(blockedArchive.archivedCount).toBe(0)
    expect(blockedArchive.skippedReason).toBeTruthy()
    expect(updates).toHaveLength(0)

    // Allowed closure -> soft-archive only
    const now = new Date("2026-12-30T10:00:00.000Z")
    const allow = evaluateDropRatioBreaker({
      runStatus: "succeeded",
      previousActiveCount: 10,
      currentSeenCount: 9,
      previousConsecutiveDrops: 0,
    })
    const fgArchived = await softArchiveMissingFlightGroups({
      database: mockDb,
      supplierId: "sup-1",
      activeIdsToKeep: ["fg-keep"],
      dropBreakerDecision: allow,
      now,
    })
    const tktArchived = await softArchiveMissingGroupTickets({
      database: mockDb,
      supplierId: "sup-1",
      activeIdsToKeep: [],
      dropBreakerDecision: allow,
      now,
    })
    expect(fgArchived.archivedCount).toBe(1)
    expect(tktArchived.archivedCount).toBe(1)
    expect(updates[0]).toEqual({
      status: "closed",
      closedReason: "vendor_missing",
      archivedAt: now,
    })
    expect(updates[1]).toEqual({
      status: "closed",
      closedReason: "vendor_missing",
      archivedAt: now,
    })
  })
})
