import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  callMcpRpc,
  clearLiveGdsCaches,
  fetchLiveGdsCalendar,
  fetchLiveGdsFareRules,
  getLiveGdsSearchCacheSize,
  getStoredLiveGdsOffer,
  isLoopbackHost,
  LIVE_GDS_OFFER_SNAPSHOT_TTL_MS,
  LIVE_GDS_SEARCH_CACHE_MAX,
  LIVE_GDS_SEARCH_CACHE_TTL_MS,
  redactLiveGdsSearchForRole,
  resolveMcpDaemonConfig,
  searchLiveGdsFlights,
  type LiveGdsSearchQuery,
  type LiveGdsSlotGate,
  type McpDaemonAdapter,
  type McpRpcResult,
} from "@/lib/gds"

const BASE_NOW_MS = Date.parse("2026-12-30T10:00:00.000Z")

function makeBaseQuery(
  overrides: Partial<LiveGdsSearchQuery> = {}
): LiveGdsSearchQuery {
  return {
    tripType: "round_trip",
    origin: "LHE",
    destination: "JED",
    departureDate: "2027-02-10",
    returnDate: "2027-02-24",
    adults: 2,
    children: 1,
    infants: 1,
    cabin: "business",
    ...overrides,
  }
}

function makeTravelsNetworkPayload(opts?: {
  alreadyNetted?: boolean
  carrier?: string
  baseFarePkr?: number
  taxesAndFeesPkr?: number
  netPkr?: number
  flightNumber?: string
  retFlightNumber?: string
}) {
  const carrier = opts?.carrier ?? "SV"
  const baseFarePkr = opts?.baseFarePkr ?? 100_000
  const taxesAndFeesPkr = opts?.taxesAndFeesPkr ?? 20_000
  const netPkr =
    opts?.netPkr ?? (opts?.alreadyNetted ? 117_000 : 120_000)

  return {
    results: [
      {
        providerTag: "Travelport GDS",
        validatingCarrier: carrier,
        airlineName: carrier === "SV" ? "Saudia" : "Emirates",
        allCarriers: [carrier],
        totalStops: 0,
        totalLayoverMins: 0,
        totalDurationMins: 320,
        baseFarePkr,
        taxesAndFeesPkr,
        netPkr,
        commissionPercent: carrier === "SV" || carrier === "PK" ? 3 : 0,
        holdTtlMinutes: 10,
        brand: "Business Flex",
        baggage: { outbound: "40 KG", return: "40 KG", handCarryKg: 10 },
        mealIncluded: null,
        legs: [
          {
            segments: [
              {
                carrierIata: carrier,
                flightNumber: opts?.flightNumber ?? `${carrier} 0739`,
                originCode: "LHE",
                destinationCode: "JED",
                departureDate: "2027-02-10",
                departureTime: "04:15",
                arrivalTime: "07:35",
              },
            ],
          },
          {
            segments: [
              {
                carrierIata: carrier,
                flightNumber: opts?.retFlightNumber ?? `${carrier} 738`,
                originCode: "JED",
                destinationCode: "LHE",
                departureDate: "2027-02-24",
                departureTime: "18:00",
                arrivalTime: "01:10",
                arrivesNextDay: true,
              },
            ],
          },
        ],
      },
    ],
  }
}

function makeAlSaboorPayload(opts?: {
  pricePkr?: number
  flightNumber?: string
  retFlightNumber?: string
  portalLabelMismatched?: boolean
}) {
  return {
    countId: 4041,
    refundabilityNote: "Verify rules via Al-Saboor fareRules before ticketing",
    altDates7d: { "2027-02-09": 118_500, "2027-02-10": 115_000 },
    itineraries: [
      {
        countId: 4041,
        bin: 2,
        itIdx: 5,
        fareId: 1,
        bkId: 0,
        source: "ndc",
        airlineCode: "SV",
        airlineName: "Saudia",
        portalLabelMismatched: opts?.portalLabelMismatched ?? false,
        pricePkr: opts?.pricePkr ?? 114_500,
        stops: 0,
        duration: 320,
        baggage: "2x23 KG",
        refundableCard: true,
        brandedFares: [{ name: "Business Semi-Flex" }],
        legs: [
          {
            segments: [
              {
                carrierIata: "SV",
                flightNumber: opts?.flightNumber ?? "SV739",
                originCode: "LHE",
                destinationCode: "JED",
                departureDate: "2027-02-10",
                departureTime: "04:15",
                arrivalTime: "07:35",
              },
            ],
          },
          {
            segments: [
              {
                carrierIata: "SV",
                flightNumber: opts?.retFlightNumber ?? "SV738",
                originCode: "JED",
                destinationCode: "LHE",
                departureDate: "2027-02-24",
                departureTime: "18:00",
                arrivalTime: "01:10",
              },
            ],
          },
        ],
      },
    ],
  }
}

function makeTfcPayload(opts?: {
  baseFarePkr?: number
  taxPkr?: number
  flightNumber?: string
}) {
  return {
    results: [
      {
        airline: "SV",
        airlineName: "Saudia",
        allCarriers: ["SV"],
        flightNumbers: [opts?.flightNumber ?? "SV739"],
        origin: "LHE",
        destination: "JED",
        departureTime: "04:15",
        arrivalTime: "07:35",
        stops: 0,
        totalDurationMins: 320,
        baggage: "40 KG",
        baseFarePkr: opts?.baseFarePkr ?? 102_000,
        taxPkr: opts?.taxPkr ?? 19_000,
        supplementPkr: 0,
        serviceFeePkr: 500,
        providerKey: "IATI-PCC-1",
        netPkr: (opts?.baseFarePkr ?? 102_000) + (opts?.taxPkr ?? 19_000) + 500,
        source: "gds",
        legs: [
          {
            segments: [
              {
                carrierIata: "SV",
                flightNumber: opts?.flightNumber ?? "SV739",
                originCode: "LHE",
                destinationCode: "JED",
                departureDate: "2027-02-10",
                departureTime: "04:15",
                arrivalTime: "07:35",
              },
            ],
          },
          {
            segments: [
              {
                carrierIata: "SV",
                flightNumber: "SV738",
                originCode: "JED",
                destinationCode: "LHE",
                departureDate: "2027-02-24",
                departureTime: "18:00",
                arrivalTime: "01:10",
              },
            ],
          },
        ],
      },
    ],
  }
}

function makeKptPayload(netPkr = 119_000) {
  return {
    results: [
      {
        netPkr,
        airlineCode: "EK",
        airlineName: "Emirates",
        allCarriers: ["EK"],
        refundable: false,
        totalStops: 1,
        totalLayoverMins: 95,
        totalDurationMins: 460,
        baggage: "35 KG",
        legs: [
          {
            segments: [
              {
                carrierIata: "EK",
                flightNumber: "EK625",
                originCode: "LHE",
                destinationCode: "DXB",
                departureDate: "2027-02-10",
                departureTime: "03:00",
                arrivalTime: "05:30",
              },
              {
                carrierIata: "EK",
                flightNumber: "EK803",
                originCode: "DXB",
                destinationCode: "JED",
                departureDate: "2027-02-10",
                departureTime: "07:05",
                arrivalTime: "09:10",
              },
            ],
          },
        ],
      },
    ],
  }
}

describe("MCP Loopback Client (`web/lib/gds/mcp-client.ts`)", () => {
  beforeEach(() => {
    clearLiveGdsCaches()
  })

  it("maps all 12 daemons and aliases travelsnetwork_gds to :8795 travelnetwork daemon", () => {
    const tn = resolveMcpDaemonConfig("travelsnetwork_gds", {
      homeDir: "/tmp/home",
      env: {},
    })
    const tvn = resolveMcpDaemonConfig("travelnetwork_mcp", {
      homeDir: "/tmp/home",
      env: {},
    })
    expect(tn.port).toBe(8795)
    expect(tn.tokenHeader).toBe("x-travelnetwork-token")
    expect(tn.tokenFile).toBe(path.join("/tmp/home", ".travelnetwork-mcp", "token"))
    expect(tvn.port).toBe(8795)
    expect(tvn.tokenHeader).toBe("x-travelnetwork-token")

    const ports: Array<[McpDaemonAdapter, number, string]> = [
      ["upsky_mcp", 8788, "x-upsky-token"],
      ["saer_mcp", 8789, "x-saer-token"],
      ["tfc_mcp", 8790, "x-tfc-token"],
      ["jinnah_mcp", 8791, "x-jinnah-token"],
      ["rahimia_mcp", 8792, "x-rahimia-token"],
      ["kpt_mcp", 8793, "x-kpt-token"],
      ["skypass_mcp", 8794, "x-skypass-token"],
      ["alhaider_mcp", 8796, "x-alhaider-token"],
      ["alsaboor_mcp", 8797, "x-alsaboor-token"],
      ["mct_mcp", 8798, "x-mct-token"],
      ["amaarshoaib_mcp", 8799, "x-amaarshoaib-token"],
    ]
    for (const [adapter, port, header] of ports) {
      const cfg = resolveMcpDaemonConfig(adapter, {
        homeDir: "/tmp/home",
        env: {},
      })
      expect(cfg.port).toBe(port)
      expect(cfg.tokenHeader).toBe(header)
    }
  })

  it("rejects non-loopback hosts immediately to block SSRF (`invalid_host`)", async () => {
    expect(isLoopbackHost("127.0.0.1")).toBe(true)
    expect(isLoopbackHost("localhost")).toBe(true)
    expect(isLoopbackHost("::1")).toBe(true)
    expect(isLoopbackHost("127.0.0.2")).toBe(false)
    expect(isLoopbackHost("169.254.169.254")).toBe(false)
    expect(isLoopbackHost("127.0.0.1.evil.com")).toBe(false)

    const fetchSpy = vi.fn()
    const res = await callMcpRpc(
      "alsaboor_mcp",
      "flightsSearch",
      {},
      { hostOverride: "evil.example.com", fetchImpl: fetchSpy }
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.errorKind).toBe("invalid_host")
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("reads daemon token header and scrubs secret tokens from error messages", async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "gds-tok-"))
    const mcpHome = path.join(tempDir, ".alsaboor-mcp")
    fs.mkdirSync(mcpHome, { recursive: true })
    const secret = "super-secret-daemon-token-9988"
    fs.writeFileSync(path.join(mcpHome, "token"), secret, "utf8")

    try {
      const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const hdrs = init?.headers as Record<string, string>
        expect(hdrs["x-alsaboor-token"]).toBe(secret)
        return new Response(
          JSON.stringify({ ok: false, error: `Denied with ${secret}` }),
          {
            status: 429,
            headers: { "retry-after": "180", "content-type": "application/json" },
          }
        )
      })

      const res = await callMcpRpc(
        "alsaboor_mcp",
        "flightsSearch",
        {},
        {
          homeDir: tempDir,
          env: {},
          fetchImpl: fetchMock as typeof fetch,
        }
      )
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.errorKind).toBe("cooldown")
        expect(res.statusCode).toBe(429)
        expect(res.retryAfterSeconds).toBe(180)
        expect(res.message).not.toContain(secret)
        expect(res.message).toContain("[REDACTED]")
      }
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })
})

describe("Live GDS/NDC Triad Orchestrator (`web/lib/gds/orchestrator.ts`)", () => {
  beforeEach(() => {
    clearLiveGdsCaches()
  })

  it("translates exact per-engine RPC payloads, excludes KPT by default, and never calls amaarshoaib_mcp", async () => {
    const calls: Array<{
      adapter: McpDaemonAdapter
      method: string
      params: Record<string, unknown>
    }> = []

    const rpcFn = vi.fn(
      async (
        adapter: McpDaemonAdapter,
        method: string,
        params: Record<string, unknown>
      ): Promise<McpRpcResult> => {
        calls.push({ adapter, method, params })
        if (adapter === "travelsnetwork_gds") {
          return {
            ok: true,
            data: makeTravelsNetworkPayload({ alreadyNetted: true }),
            latencyMs: 120,
          }
        }
        if (adapter === "alsaboor_mcp") {
          return {
            ok: true,
            data: makeAlSaboorPayload(),
            latencyMs: 150,
          }
        }
        if (adapter === "tfc_mcp") {
          return {
            ok: true,
            data: makeTfcPayload(),
            latencyMs: 200,
          }
        }
        return { ok: true, data: makeKptPayload(), latencyMs: 180 }
      }
    )

    // Default triad search (one-way First Class to verify Al-Saboor "oneway" + "First-Class" + singular pax)
    const firstClassRes = await searchLiveGdsFlights(
      makeBaseQuery({
        tripType: "one_way",
        returnDate: undefined,
        cabin: "first",
        adults: 2,
        children: 1,
        infants: 0,
      }),
      { rpcFn, nowFn: () => BASE_NOW_MS }
    )

    expect(calls.map((c) => c.adapter)).toEqual([
      "travelsnetwork_gds",
      "alsaboor_mcp",
      "tfc_mcp",
    ])
    expect(calls.some((c) => c.adapter === "kpt_mcp")).toBe(false)
    expect(calls.some((c) => c.adapter === "amaarshoaib_mcp")).toBe(false)

    const tnCall = calls.find((c) => c.adapter === "travelsnetwork_gds")!
    expect(tnCall.method).toBe("liveFlightsSearch")
    expect(tnCall.params.tripType).toBe("one_way")
    expect(tnCall.params.cabin).toBe("First")
    expect(tnCall.params.adults).toBe(2)

    const asbCall = calls.find((c) => c.adapter === "alsaboor_mcp")!
    expect(asbCall.method).toBe("flightsSearch")
    expect(asbCall.params.tripType).toBe("oneway")
    expect(asbCall.params.cabin).toBe("First-Class")
    expect(asbCall.params.adult).toBe(2)
    expect(asbCall.params.child).toBe(1)
    expect(asbCall.params.infant).toBe(0)
    expect(asbCall.params.branded).toBe(true)
    expect(asbCall.params.legs).toEqual([
      { origin: "LHE", destination: "JED", depDateIso: "2027-02-10" },
    ])

    const tfcCall = calls.find((c) => c.adapter === "tfc_mcp")!
    expect(tfcCall.method).toBe("flights_search")
    expect(tfcCall.params.tripType).toBe("one_way")
    expect(tfcCall.params.cabin).toBe("First")

    expect(firstClassRes.fromCache).toBe(false)
    expect(firstClassRes.offers.length).toBeGreaterThan(0)

    // Multi-city search WITH includeKpt: true skips TFC cleanly and includes KPT
    calls.length = 0
    const multiRes = await searchLiveGdsFlights(
      makeBaseQuery({
        tripType: "multi_city",
        includeKpt: true,
        cabin: "business",
        legs: [
          { from: "LHE", to: "JED", date: "2027-03-01" },
          { from: "MED", to: "LHE", date: "2027-03-15" },
        ],
      }),
      { rpcFn, nowFn: () => BASE_NOW_MS + 1_000 }
    )

    expect(calls.map((c) => c.adapter)).toEqual([
      "travelsnetwork_gds",
      "alsaboor_mcp",
      "kpt_mcp",
    ])
    expect(calls.some((c) => c.adapter === "amaarshoaib_mcp")).toBe(false)
    const tfcStatus = multiRes.engineStatuses.find((s) => s.adapter === "tfc_mcp")
    expect(tfcStatus?.status).toBe("skipped")
    const kptStatus = multiRes.engineStatuses.find((s) => s.adapter === "kpt_mcp")
    expect(kptStatus?.status).toBe("ok")
  })

  it("caches searches for 90s, bypasses on forceRefresh, and bounds LRU at <= 100 entries", async () => {
    let clock = BASE_NOW_MS
    const rpcFn = vi.fn(async (adapter: McpDaemonAdapter): Promise<McpRpcResult> => {
      if (adapter === "travelsnetwork_gds") {
        return { ok: true, data: makeTravelsNetworkPayload(), latencyMs: 50 }
      }
      if (adapter === "alsaboor_mcp") {
        return { ok: true, data: makeAlSaboorPayload(), latencyMs: 50 }
      }
      return { ok: true, data: makeTfcPayload(), latencyMs: 50 }
    })

    const q = makeBaseQuery({ origin: "lhe", destination: "jed" })
    const first = await searchLiveGdsFlights(q, { rpcFn, nowFn: () => clock })
    expect(first.fromCache).toBe(false)
    expect(rpcFn).toHaveBeenCalledTimes(3)

    // Repeat within 90s with uppercase IATA -> cache hit, 0 RPCs
    clock += LIVE_GDS_SEARCH_CACHE_TTL_MS - 10_000
    const second = await searchLiveGdsFlights(
      makeBaseQuery({ origin: "LHE", destination: "JED" }),
      { rpcFn, nowFn: () => clock }
    )
    expect(second.fromCache).toBe(true)
    expect(rpcFn).toHaveBeenCalledTimes(3)

    // forceRefresh bypasses cache
    const forced = await searchLiveGdsFlights(
      makeBaseQuery({ forceRefresh: true }),
      { rpcFn, nowFn: () => clock }
    )
    expect(forced.fromCache).toBe(false)
    expect(rpcFn).toHaveBeenCalledTimes(6)

    // After 90s TTL expiry -> calls daemons again
    clock += LIVE_GDS_SEARCH_CACHE_TTL_MS + 1_000
    const expired = await searchLiveGdsFlights(makeBaseQuery(), {
      rpcFn,
      nowFn: () => clock,
    })
    expect(expired.fromCache).toBe(false)
    expect(rpcFn).toHaveBeenCalledTimes(9)

    // Verify LRU bound <= 100
    const dummyGate: LiveGdsSlotGate = {
      acquire: async (_a, _c, nowMs) => ({
        allowed: true,
        waitMs: 0,
        leaseUntilMs: nowMs + 90_000,
        activeGdsLockUntilMs: nowMs + 30_000,
        rollingCount: 0,
        remainingHourlyBudget: 15,
      }),
      releaseOk: async () => {},
      releaseError: async () => {},
    }
    for (let i = 0; i < LIVE_GDS_SEARCH_CACHE_MAX + 15; i++) {
      const month = String((i % 12) + 1).padStart(2, "0")
      const day = String((Math.floor(i / 12) % 28) + 1).padStart(2, "0")
      await searchLiveGdsFlights(
        makeBaseQuery({
          tripType: "one_way",
          returnDate: undefined,
          departureDate: `2027-${month}-${day}`,
        }),
        { rpcFn, slotGate: dummyGate, nowFn: () => clock }
      )
    }
    expect(getLiveGdsSearchCacheSize()).toBe(LIVE_GDS_SEARCH_CACHE_MAX)
  })

  it("deduplicates identical physical itineraries, computes savings, and never double-deducts TravelsNetwork -3%", async () => {
    const rpcFn = vi.fn(async (adapter: McpDaemonAdapter): Promise<McpRpcResult> => {
      if (adapter === "travelsnetwork_gds") {
        // Already netted: base 100k + tax 20k = 120k gross, net 117k (SV -3% already deducted)
        return {
          ok: true,
          data: makeTravelsNetworkPayload({
            alreadyNetted: true,
            baseFarePkr: 100_000,
            taxesAndFeesPkr: 20_000,
            netPkr: 117_000,
          }),
          latencyMs: 90,
        }
      }
      if (adapter === "alsaboor_mcp") {
        return {
          ok: true,
          data: makeAlSaboorPayload({ pricePkr: 114_500 }),
          latencyMs: 110,
        }
      }
      return {
        ok: true,
        data: makeTfcPayload({ baseFarePkr: 102_000, taxPkr: 19_000 }),
        latencyMs: 140,
      }
    })

    const res = await searchLiveGdsFlights(makeBaseQuery(), {
      rpcFn,
      nowFn: () => BASE_NOW_MS,
    })

    expect(res.totalRawOffers).toBe(3)
    expect(res.offers).toHaveLength(1)

    const winner = res.offers[0]!
    expect(winner.providerAdapter).toBe("alsaboor_mcp")
    expect(winner.netPayablePkr).toBe(114_500)
    // Runner-up is TravelsNetwork at 117,000 (NOT double-deducted to 114,000!)
    expect(winner.cheapestEngineSavingsPkr).toBe(2_500)
    expect(winner.alternativeEngineOffers).toHaveLength(2)

    const tnAlt = winner.alternativeEngineOffers.find(
      (a) => a.providerAdapter === "travelsnetwork_gds"
    )!
    expect(tnAlt.grossFarePkr).toBe(120_000)
    expect(tnAlt.commissionPercent).toBe(3)
    expect(tnAlt.commissionDeductionPkr).toBe(3_000)
    expect(tnAlt.netPayablePkr).toBe(117_000)

    // Authoritative server-side offerToken snapshot lookup & expiry
    const stored = getStoredLiveGdsOffer(winner.offerToken, BASE_NOW_MS + 1_000)
    expect(stored).not.toBeNull()
    expect(stored?.offer.netPayablePkr).toBe(114_500)
    expect(stored?.offer.providerAdapter).toBe("alsaboor_mcp")
    expect(
      getStoredLiveGdsOffer(
        winner.offerToken,
        BASE_NOW_MS + LIVE_GDS_OFFER_SNAPSHOT_TTL_MS + 1
      )
    ).toBeNull()
  })

  it("applies -3% SV/PK commission on gross TravelsNetwork fares when not yet netted", async () => {
    const rpcFn = vi.fn(async (adapter: McpDaemonAdapter): Promise<McpRpcResult> => {
      if (adapter === "travelsnetwork_gds") {
        return {
          ok: true,
          data: makeTravelsNetworkPayload({
            alreadyNetted: false,
            carrier: "PK",
            baseFarePkr: 100_000,
            taxesAndFeesPkr: 15_000,
            netPkr: 115_000,
            flightNumber: "PK 759",
            retFlightNumber: "PK 760",
          }),
          latencyMs: 80,
        }
      }
      return { ok: true, data: { results: [] }, latencyMs: 50 }
    })

    const res = await searchLiveGdsFlights(makeBaseQuery(), {
      rpcFn,
      nowFn: () => BASE_NOW_MS,
    })

    expect(res.offers).toHaveLength(1)
    expect(res.offers[0]!.grossFarePkr).toBe(115_000)
    expect(res.offers[0]!.commissionPercent).toBe(3)
    expect(res.offers[0]!.commissionDeductionPkr).toBe(3_000)
    expect(res.offers[0]!.netPayablePkr).toBe(112_000)
  })

  it("survives partial failures (timeout/offline/429 cooldown) and trips 0-retry D-17 cooldown on 429", async () => {
    const rpcFn = vi.fn(async (adapter: McpDaemonAdapter): Promise<McpRpcResult> => {
      if (adapter === "travelsnetwork_gds") {
        return {
          ok: false,
          errorKind: "timeout",
          message: "Timed out after 18000ms",
          latencyMs: 18_000,
        }
      }
      if (adapter === "tfc_mcp") {
        return {
          ok: false,
          errorKind: "cooldown",
          statusCode: 429,
          retryAfterSeconds: 120,
          message: "HTTP 429 rate limit on TFC",
          latencyMs: 300,
        }
      }
      return {
        ok: true,
        data: makeAlSaboorPayload({ pricePkr: 125_000 }),
        latencyMs: 120,
      }
    })

    const first = await searchLiveGdsFlights(makeBaseQuery(), {
      rpcFn,
      nowFn: () => BASE_NOW_MS,
    })
    expect(first.offers).toHaveLength(1)
    expect(first.engineStatuses.find((s) => s.adapter === "travelsnetwork_gds")?.status).toBe(
      "timeout"
    )
    expect(first.engineStatuses.find((s) => s.adapter === "tfc_mcp")?.status).toBe(
      "cooldown"
    )
    expect(first.engineStatuses.find((s) => s.adapter === "alsaboor_mcp")?.status).toBe(
      "ok"
    )

    // Second forced search 5s later: TFC MUST be blocked by D-17 cooldown without hitting daemon
    rpcFn.mockClear()
    const second = await searchLiveGdsFlights(
      makeBaseQuery({ forceRefresh: true }),
      { rpcFn, nowFn: () => BASE_NOW_MS + 5_000 }
    )
    expect(rpcFn.mock.calls.some((call) => call[0] === "tfc_mcp")).toBe(false)
    const tfcSecond = second.engineStatuses.find((s) => s.adapter === "tfc_mcp")
    expect(tfcSecond?.status).toBe("cooldown")
    expect((tfcSecond?.retryAfterMs ?? 0) >= 60 * 60 * 1_000 - 10_000).toBe(true)
  })

  it("enforces strict T-061 zero-leak redaction for staff while preserving full data for super_admin", async () => {
    const rpcFn = vi.fn(async (adapter: McpDaemonAdapter): Promise<McpRpcResult> => {
      if (adapter === "travelsnetwork_gds") {
        return {
          ok: true,
          data: makeTravelsNetworkPayload({ alreadyNetted: true }),
          latencyMs: 100,
        }
      }
      if (adapter === "alsaboor_mcp") {
        return {
          ok: true,
          data: makeAlSaboorPayload({ pricePkr: 114_500 }),
          latencyMs: 110,
        }
      }
      if (adapter === "tfc_mcp") {
        return {
          ok: true,
          data: makeTfcPayload(),
          latencyMs: 140,
        }
      }
      return { ok: true, data: makeKptPayload(), latencyMs: 160 }
    })

    const raw = await searchLiveGdsFlights(
      makeBaseQuery({ includeKpt: true }),
      { rpcFn, nowFn: () => BASE_NOW_MS }
    )

    const adminView = redactLiveGdsSearchForRole(raw, "super_admin")
    expect(adminView.redacted).toBe(false)
    if (!adminView.redacted) {
      expect(adminView.offers[0]!.providerAdapter).toBe("alsaboor_mcp")
      expect(adminView.offers[0]!.netPayablePkr).toBe(114_500)
      expect(adminView.offers[0]!.cheapestEngineSavingsPkr).toBe(2_500)
      expect(adminView.offers[0]!.alternativeEngineOffers.length).toBeGreaterThan(0)
    }

    const staffView = redactLiveGdsSearchForRole(raw, "staff")
    expect(staffView.redacted).toBe(true)
    const serialized = JSON.stringify(staffView).toLowerCase()

    // Zero supplier/adapter identifiers anywhere
    expect(serialized).not.toContain("travelsnetwork")
    expect(serialized).not.toContain("travelnetwork")
    expect(serialized).not.toContain("alsaboor")
    expect(serialized).not.toContain("al-saboor")
    expect(serialized).not.toContain("tfc")
    expect(serialized).not.toContain("kpt")
    expect(serialized).not.toContain("netpayablepkr")
    expect(serialized).not.toContain("commission")
    expect(serialized).not.toContain("marginpkr")
    expect(serialized).not.toContain("cheapestenginesavingspkr")
    expect(serialized).not.toContain("alternativeengineoffers")
    expect(serialized).not.toContain("provideradapter")
    expect(serialized).not.toContain("providertag")
    expect(serialized).not.toContain("grossfarepkr")

    expect(staffView.engineStatuses.map((s) => s.label)).toEqual([
      "Live Engine #1",
      "Live Engine #2",
      "Live Engine #3",
      "Live Engine #4",
    ])
    expect(staffView.offers[0]!.suggestedRetailPkr).toBeGreaterThan(0)
  })

  it("fetches Al-Saboor fareRules and calendarFares lazily under D-17 admin_gds lease", async () => {
    const acquiredCalls: Array<{ adapter: McpDaemonAdapter; caller: string }> = []
    const slotGate: LiveGdsSlotGate = {
      acquire: async (adapter, callerKind, nowMs) => {
        acquiredCalls.push({ adapter, caller: callerKind })
        return {
          allowed: true,
          waitMs: 0,
          leaseUntilMs: nowMs + 90_000,
          activeGdsLockUntilMs: nowMs + 30_000,
          rollingCount: 0,
          remainingHourlyBudget: 15,
        }
      },
      releaseOk: async () => {},
      releaseError: async () => {},
    }

    const rpcFn = vi.fn(
      async (
        adapter: McpDaemonAdapter,
        method: string
      ): Promise<McpRpcResult> => {
        expect(adapter).toBe("alsaboor_mcp")
        if (method === "fareRules") {
          return {
            ok: true,
            data: {
              refundable: true,
              changeable: true,
              noShowAllowed: false,
              penalties: [
                { label: "Change before departure", amountPkr: 15_000 },
                { label: "Refund before departure", amountPkr: 25_000 },
              ],
              baggage: ["2 x 23 KG"],
              brands: ["Business Semi-Flex"],
              fareBasis: ["JRTPK1"],
              rbds: ["J"],
              isNdc: true,
              summary: "Refundable with fee prior to departure.",
            },
            latencyMs: 210,
          }
        }
        return {
          ok: true,
          data: {
            fares: {
              "2027-02-08": 119_000,
              "2027-02-10": 112_500,
              "2027-02-12": { pricePkr: 115_000 },
            },
          },
          latencyMs: 180,
        }
      }
    )

    const rules = await fetchLiveGdsFareRules(
      { countId: 4041, bin: 2, itIdx: 5, fareId: 1, forceLive: true },
      { rpcFn, slotGate, nowFn: () => BASE_NOW_MS }
    )
    expect(rules.fareRulesJson.refundable).toBe(true)
    expect(rules.fareRulesJson.changePenaltyPkr).toBe(15_000)
    expect(rules.fareRulesJson.refundPenaltyPkr).toBe(25_000)
    expect(rules.isNdc).toBe(true)
    expect(rules.brands).toEqual(["Business Semi-Flex"])

    const cal = await fetchLiveGdsCalendar(
      {
        origin: "lhe",
        destination: "jed",
        tripType: "round_trip",
        month: "2027-02",
        depDateIso: "2027-02-10",
        stayDays: 14,
        cabin: "business",
      },
      { rpcFn, slotGate, nowFn: () => BASE_NOW_MS }
    )
    expect(cal.origin).toBe("LHE")
    expect(cal.destination).toBe("JED")
    expect(cal.minPricePkr).toBe(112_500)
    expect(cal.fares["2027-02-12"]).toBe(115_000)
    expect(acquiredCalls).toEqual([
      { adapter: "alsaboor_mcp", caller: "admin_gds" },
      { adapter: "alsaboor_mcp", caller: "admin_gds" },
    ])
  })
})
