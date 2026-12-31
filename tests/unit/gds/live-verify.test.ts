import { beforeEach, describe, expect, it, vi } from "vitest"
import { clearLiveGdsCaches } from "@/lib/gds"
import type { LiveGdsSlotGate, McpDaemonAdapter, McpRpcResult } from "@/lib/gds"
import {
  redactLiveVerifyForRole,
  verifyLiveInventoryOffer,
} from "@/lib/v2-engine/live-verify"

const BASE_NOW_MS = Date.parse("2026-12-30T10:00:00.000Z")

describe("1-Click Live Seat/Price Verify (`web/lib/v2-engine/live-verify.ts`)", () => {
  beforeEach(() => {
    clearLiveGdsCaches()
  })

  it("acquires admin_verify lease strictly for target SAER adapter, detects price drift, and sets activeGdsLockUntilMs", async () => {
    const acquired: Array<{ adapter: McpDaemonAdapter; callerKind: string }> = []
    const slotGate: LiveGdsSlotGate = {
      acquire: async (adapter, callerKind, nowMs) => {
        acquired.push({ adapter, callerKind })
        return {
          allowed: true,
          waitMs: 0,
          leaseUntilMs: nowMs + 90_000,
          activeGdsLockUntilMs: nowMs + 30_000,
          rollingCount: 0,
          remainingHourlyBudget: 12,
        }
      },
      releaseOk: async () => {},
      releaseError: async () => {},
    }

    const rpcFn = vi.fn(
      async (
        adapter: McpDaemonAdapter,
        method: string,
        params: Record<string, unknown>
      ): Promise<McpRpcResult> => {
        expect(adapter).toBe("saer_mcp")
        expect(method).toBe("packageVerifyPrice")
        expect(params.flightId).toBe("fl_6a123")
        return {
          ok: true,
          data: {
            flightId: "fl_6a123",
            perPaxPkr: 268_000,
            availableSeats: 6,
          },
          latencyMs: 240,
        }
      }
    )

    const result = await verifyLiveInventoryOffer(
      {
        targetKind: "umrah_package_option",
        adapter: "saer_mcp",
        supplierName: "SAER.PK",
        recordId: "opt_uuid_1",
        vendorExternalRef: "SAR-FL-1",
        snapshotNetPkr: 260_000,
        snapshotRetailPkr: 280_000,
        snapshotSeats: 6,
        saerVerifyParams: {
          flightId: "fl_6a123",
          departureDate: "2027-02-10",
          departureLocation: "LHE",
          durationDays: 14,
          adults: 2,
        },
      },
      { rpcFn, slotGate, nowFn: () => BASE_NOW_MS }
    )

    expect(acquired).toEqual([
      { adapter: "saer_mcp", callerKind: "admin_verify" },
    ])
    expect(rpcFn).toHaveBeenCalledTimes(1)
    expect(result.activeGdsLockUntilMs).toBe(BASE_NOW_MS + 30_000)
    expect(result.status).toBe("price_changed")
    expect(result.liveNetPkr).toBe(268_000)
    expect(result.netDriftPkr).toBe(8_000)
    expect(result.liveSuggestedRetailPkr).toBe(288_000)
    expect(result.retailDriftPkr).toBe(8_000)
    expect(result.summary).toContain("Was PKR 280,000 -> Now PKR 288,000")
    expect(result.advisories.some((a) => a.code === "prepaid_unheld")).toBe(true)

    // Verify staff redaction strips all supplier/net fields (`T-061`)
    const staff = redactLiveVerifyForRole(result, "staff")
    expect(staff.redacted).toBe(true)
    const staffJson = JSON.stringify(staff).toLowerCase()
    expect(staffJson).not.toContain("saer")
    expect(staffJson).not.toContain("snapshotnetpkr")
    expect(staffJson).not.toContain("livenetpkr")
    expect(staffJson).not.toContain("netdriftpkr")
    expect(staffJson).not.toContain("netdriftpercent")
    expect(staffJson).not.toContain("suppliername")
    expect(staffJson).not.toContain("supplierid")
    expect(staffJson).not.toContain("adapter")
    expect(staff.snapshotRetailPkr).toBe(280_000)
    expect(staff.liveSuggestedRetailPkr).toBe(288_000)
    expect(staff.retailDriftPkr).toBe(8_000)
  })

  it("detects MCT live available_no_of_pax seat drop and price increase accurately", async () => {
    const rpcFn = vi.fn(
      async (adapter: McpDaemonAdapter, method: string): Promise<McpRpcResult> => {
        expect(adapter).toBe("mct_mcp")
        expect(method).toBe("ticketsSearch")
        return {
          ok: true,
          data: {
            tickets: [
              {
                ticketCode: "MCT-441",
                outboundFlightNo: "PA270",
                outboundDate: "2027-02-15",
                adultPricePkr: 192_000,
                available_no_of_pax: 2,
              },
            ],
          },
          latencyMs: 190,
        }
      }
    )

    const result = await verifyLiveInventoryOffer(
      {
        targetKind: "group_ticket",
        adapter: "mct_mcp",
        ticketCode: "MCT-441",
        snapshotNetPkr: 185_000,
        snapshotRetailPkr: 190_000,
        snapshotSeats: 8,
      },
      { rpcFn, nowFn: () => BASE_NOW_MS }
    )

    expect(result.status).toBe("price_changed")
    expect(result.snapshotSeats).toBe(8)
    expect(result.liveSeats).toBe(2)
    expect(result.seatsDelta).toBe(-6)
    expect(result.soldOut).toBe(false)
    expect(result.summary).toContain("Seats: Was 8 -> Now 2")
    expect(result.summary).toContain("Was PKR 190,000 -> Now PKR 197,000")
    expect(result.advisories.some((a) => a.code === "seats_dropped")).toBe(true)

    const staff = redactLiveVerifyForRole(result, "staff")
    expect(staff.matchedRef).toBe("ART-441")
    expect(JSON.stringify(staff).toLowerCase()).not.toContain("mct")
  })

  it("flags sold_out when liveSeats === 0 and prevents false single-item match on non-matching arrays", async () => {
    const soldOutRpc = vi.fn(async (): Promise<McpRpcResult> => ({
      ok: true,
      data: {
        tickets: [
          {
            ticketCode: "ALH-100",
            adultPricePkr: 95_000,
            available_no_of_pax: 0,
          },
        ],
      },
      latencyMs: 100,
    }))

    const soldOutRes = await verifyLiveInventoryOffer(
      {
        targetKind: "group_ticket",
        adapter: "alhaider_mcp",
        ticketCode: "ALH-100",
        snapshotNetPkr: 95_000,
        snapshotRetailPkr: 100_000,
        snapshotSeats: 4,
      },
      { rpcFn: soldOutRpc, nowFn: () => BASE_NOW_MS }
    )
    expect(soldOutRes.status).toBe("sold_out")
    expect(soldOutRes.soldOut).toBe(true)
    expect(soldOutRes.requiresAdminReview).toBe(true)
    expect(soldOutRes.advisories.some((a) => a.code === "sold_out")).toBe(true)

    const mismatchRes = await verifyLiveInventoryOffer(
      {
        targetKind: "group_ticket",
        adapter: "alhaider_mcp",
        ticketCode: "ALH-999",
        snapshotNetPkr: 95_000,
        snapshotSeats: 4,
      },
      { rpcFn: soldOutRpc, nowFn: () => BASE_NOW_MS + 1_000 }
    )
    expect(mismatchRes.status).toBe("not_found")
  })

  it("handles daemon cooldown gracefully and reports unavailable status", async () => {
    const rpcFn = vi.fn(async (): Promise<McpRpcResult> => ({
      ok: false,
      errorKind: "cooldown",
      statusCode: 429,
      retryAfterSeconds: 300,
      message: "HTTP 429 Too Many Requests on SAER",
      latencyMs: 90,
    }))

    const first = await verifyLiveInventoryOffer(
      {
        targetKind: "group_ticket",
        adapter: "saer_mcp",
        ticketCode: "SAR-11",
        snapshotNetPkr: 180_000,
        snapshotRetailPkr: 185_000,
        snapshotSeats: 5,
      },
      { rpcFn, nowFn: () => BASE_NOW_MS }
    )
    expect(first.status).toBe("unavailable")
    expect(first.requiresAdminReview).toBe(true)
    const firstStaff = redactLiveVerifyForRole(first, "staff")
    expect(JSON.stringify(firstStaff).toLowerCase()).not.toContain("saer")

    // Second call 10s later blocked by D-17 cooldown (0 upstream RPCs)
    rpcFn.mockClear()
    const second = await verifyLiveInventoryOffer(
      {
        targetKind: "group_ticket",
        adapter: "saer_mcp",
        ticketCode: "SAR-11",
        snapshotNetPkr: 180_000,
      },
      { rpcFn, nowFn: () => BASE_NOW_MS + 10_000 }
    )
    expect(second.status).toBe("unavailable")
    expect(second.reason).toContain("cooldown")
    expect(rpcFn).not.toHaveBeenCalled()
  })
})
