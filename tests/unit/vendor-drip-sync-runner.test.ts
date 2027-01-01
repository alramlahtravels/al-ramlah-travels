// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  RotatingRunnerLogger,
  SyncLockHeldError,
  acquireSyncLock,
  buildInstallScheduledTaskScript,
  computeSaerPriceFingerprint,
  executeVendorSyncCommand,
  getPktClock,
  getScheduledTaskStatus,
  hashCanonicalItem,
  ingestVendorDelta,
  installScheduledTask,
  invokeMcpEndpoint,
  isWithinPktActiveHours,
  loadDeepCache,
  loadJinnahPackagesCache,
  loadOrInitConfig,
  loadOrInitState,
  mergeJinnahFlightPackages,
  mergeUpskyCategoryTickets,
  migrateLegacyVendorSyncStore,
  normalizeRunnerVendorKey,
  parseVendorSyncCliArgs,
  planSaerFlightQueue,
  planTfcSecondaryWork,
  planUpskySecondaryWork,
  readVendorCooldownFile,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  runnerVendorToPayloadVendor,
  uninstallScheduledTask,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const REPO_ROOT = path.resolve(WEB_ROOT, "..")

const createdTempDirs: string[] = []

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alramlah-drip-sync-test-"))
  createdTempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

function addDays(baseIso: string, offsetDays: number): string {
  const ms = Date.parse(`${baseIso}T00:00:00Z`) + offsetDays * 86_400_000
  return new Date(ms).toISOString().slice(0, 10)
}

function makeSaerPackage(
  flightId: string,
  departureDate: string,
  options?: {
    seats?: number
    quad?: number
    hotelCount?: number
  }
): AlRamlahVendorSyncPackageV2 {
  const seats = options?.seats ?? 25
  const quad = options?.quad ?? 285_000
  const hotelCount = options?.hotelCount ?? 1
  const flightGroupKey = `saer:flight:${flightId}`

  const hotelOptions = Array.from({ length: hotelCount }, (_, idx) => ({
    optionRef: `saer:${flightId}#${idx}`,
    title: `14D Umrah Hotel Option ${idx + 1}`,
    makkahNights: 7,
    madinahNights: 6,
    makkahHotel: {
      name: `Makkah Hotel ${idx + 1}`,
      stars: 4,
      distanceMeters: 300 + idx * 10,
      isShuttle: false,
      road: "Ajyad Road",
    },
    madinahHotel: {
      name: `Madinah Hotel ${idx + 1}`,
      stars: 4,
      distanceMeters: 250,
      isShuttle: false,
      road: "Markazia",
    },
    trueNetPkr: {
      sharing: quad - 25_000 + idx * 500,
      quint: quad - 10_000 + idx * 500,
      quad: quad + idx * 500,
      triple: quad + 20_000 + idx * 500,
      double: quad + 50_000 + idx * 500,
      childWithoutBed: 130_000,
      infant: 55_000,
    },
  }))

  return {
    vendorExternalRef: flightGroupKey,
    flightGroupKey,
    upstreamSource: "saer-all-flights",
    packageMode: "with_flight",
    title: `14 Days Umrah Package (${flightId})`,
    durationDays: 14,
    makkahNights: 7,
    madinahNights: 6,
    gatewayCode: "LHE",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "LHE-JED-MED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlight: {
      flightNumber: "SV-739",
      departureDate,
      departureTime: "04:00",
      arrivalTime: "08:00",
      baggage: "30 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: addDays(departureDate, 13),
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: "30 KG",
    },
    seatsAvailable: seats,
    makkahHotel: hotelOptions[0]!.makkahHotel,
    madinahHotel: hotelOptions[0]!.madinahHotel,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: hotelOptions[0]!.trueNetPkr,
    hotelOptions,
  }
}

function makeTicket(
  ref: string,
  category: AlRamlahVendorSyncTicketV2["category"] = "ksa_one_way",
  adultPrice = 92_000
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: ref,
    upstreamSource: "upsky",
    category,
    isRoundTrip: category === "umrah",
    originCode: "LHE",
    destinationCode: category === "uae_one_way" ? "DXB" : "JED",
    sector: category === "uae_one_way" ? "LHE-DXB" : "LHE-JED",
    airlineName: "AirSial",
    airlineIataCode: "PF",
    outboundFlightNumber: "PF-716",
    outboundDate: "2026-12-20",
    outboundTime: "03:00",
    returnFlightNumber: category === "umrah" ? "PF-717" : null,
    returnDate: category === "umrah" ? "2027-01-03" : null,
    returnTime: category === "umrah" ? "11:00" : null,
    baggage: "20 KG",
    mealIncluded: true,
    seatsAvailable: 14,
    trueNetPkr: {
      adult: adultPrice,
      child: null,
      infant: 25_000,
    },
  }
}

function createFakeTransport(
  overrides?: Partial<VendorMcpTransport>,
  homeDir = os.tmpdir()
): VendorMcpTransport {
  const endpoints = resolveVendorMcpConfigs({ homeDir })
  const emptyPayload = (
    vendor: AlRamlahVendorSyncPayloadV2["vendor"]
  ): AlRamlahVendorSyncPayloadV2 => ({
    schemaVersion: "al-ramlah-vendor-sync/v2",
    vendor,
    exportedAtIso: "2026-12-08T10:00:00.000Z",
    packages: [],
    tickets: [],
  })

  return {
    getEndpointConfig: (v) => endpoints[v],
    readCooldown: () => ({
      active: false,
      cooldownUntilIso: null,
      reason: null,
      source: null,
    }),
    fetchSaerSummary: async () => emptyPayload("saer"),
    fetchSaerDeepFlights: async () => emptyPayload("saer"),
    fetchUpskySummary: async () => emptyPayload("upsky"),
    fetchUpskyCategoryTickets: async () => emptyPayload("upsky"),
    fetchUpskyHotelRates: async () => emptyPayload("upsky"),
    fetchTfcSummary: async () => emptyPayload("tfctours"),
    fetchTfcCalculatorCatalog: async () => emptyPayload("tfctours"),
    fetchJinnahGroupsSnapshot: async () => emptyPayload("jinnah"),
    fetchJinnahPackagesPage: async (page) => ({
      payload: emptyPayload("jinnah"),
      pagination: { page, totalPages: 1, totalItems: 0 },
    }),
    fetchRahimiaSummary: async () => emptyPayload("rahimia"),
    ...overrides,
  }
}

describe("Spec 0044: Canonical Anti-Burst Two-Phase Drip Vendor Sync Runner", () => {
  // covers: AC-1, AC-6, AC-7
  it("retires the 4 legacy sync scripts, exposes canonical vendor-sync.ts, and defaults config.json to enabled: false with 0 transport calls on status/paused runs", async () => {
    const retiredPaths = [
      path.join(REPO_ROOT, "scripts/sync-all-vendors.mjs"),
      path.join(REPO_ROOT, "scripts/sync-all-vendors.ps1"),
      path.join(WEB_ROOT, "scripts/sync-vendors.ts"),
      path.join(WEB_ROOT, "scripts/publish-all-synced-inventory.ts"),
    ]
    for (const p of retiredPaths) {
      expect(fs.existsSync(p), `Legacy script must be retired: ${p}`).toBe(
        false
      )
    }
    expect(fs.existsSync(path.join(WEB_ROOT, "scripts/vendor-sync.ts"))).toBe(
      true
    )

    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const { config, created } = loadOrInitConfig(paths)
    expect(created).toBe(true)
    expect(config).toEqual({
      schemaVersion: 1,
      enabled: false,
      disabledVendors: [],
      activeHoursPkt: { startHour: 9, endHour: 23 },
      saerFlightsPerCycle: 10,
      upskyTabsPerCycle: 1,
      jinnahPagesPerCycle: 5,
      upskyHotelRatesTtlHours: 12,
      tfcCatalogTtlHours: 6,
      saerDeepRefreshTtlHours: 24,
      chunkDelayMs: 2600,
      autoPublish: true,
    })

    const transportSpy = vi.fn(async () => {
      throw new Error(
        "Transport must not be called while paused or during status"
      )
    })
    const fakeTransport = createFakeTransport(
      {
        fetchSaerSummary: transportSpy,
        fetchUpskySummary: transportSpy,
        fetchTfcSummary: transportSpy,
      },
      homeDir
    )
    const fetchSpy = vi.fn<typeof fetch>()
    const logs: string[] = []

    const statusRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["status"]),
      {
        homeDir,
        webDir: WEB_ROOT,
        paths,
        transport: fakeTransport,
        fetchImpl: fetchSpy,
        platform: "linux",
        nowFn: () => Date.parse("2026-12-08T07:00:00.000Z"), // 12:00 PKT
        logOutput: (line) => logs.push(line),
      }
    )
    expect(statusRes.ok).toBe(true)
    expect(statusRes.exitCode).toBe(0)
    expect(logs.join("\n")).toContain("PAUSED (enabled: false)")
    expect(logs.join("\n")).toContain("upsky")
    expect(logs.join("\n")).toContain("saer")
    expect(logs.join("\n")).toContain("tfc")
    expect(logs.join("\n")).toContain("jinnah")
    expect(logs.join("\n")).toContain("rahimia")
    expect(logs.join("\n")).toContain("Jinnah Cursor")
    expect(transportSpy).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()

    const pausedRunRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run"]),
      {
        homeDir,
        webDir: WEB_ROOT,
        paths,
        transport: fakeTransport,
        fetchImpl: fetchSpy,
        nowFn: () => Date.parse("2026-12-08T07:00:00.000Z"),
        logOutput: (line) => logs.push(line),
      }
    )
    expect(pausedRunRes.ok).toBe(true)
    expect(pausedRunRes.skippedReason).toBe("paused")
    expect(transportSpy).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  // covers: AC-6, AC-7
  it("enforces PKT 09:00-23:00 active window, --scheduled startup jitter (0..480s), and pause/resume switches", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })

    // 03:00 PKT = 22:00 UTC previous day
    const pkt3am = new Date("2026-12-07T22:00:00.000Z")
    expect(getPktClock(pkt3am).hour).toBe(3)
    expect(isWithinPktActiveHours(pkt3am, { startHour: 9, endHour: 23 })).toBe(
      false
    )

    // 09:00 PKT = 04:00 UTC -> active; 22:59 PKT = 17:59 UTC -> active; 23:00 PKT = 18:00 UTC -> outside
    expect(
      isWithinPktActiveHours(new Date("2026-12-08T04:00:00.000Z"), {
        startHour: 9,
        endHour: 23,
      })
    ).toBe(true)
    expect(
      isWithinPktActiveHours(new Date("2026-12-08T17:59:00.000Z"), {
        startHour: 9,
        endHour: 23,
      })
    ).toBe(true)
    expect(
      isWithinPktActiveHours(new Date("2026-12-08T18:00:00.000Z"), {
        startHour: 9,
        endHour: 23,
      })
    ).toBe(false)

    await executeVendorSyncCommand(parseVendorSyncCliArgs(["resume"]), {
      homeDir,
      paths,
      logOutput: () => undefined,
    })
    expect(loadOrInitConfig(paths).config.enabled).toBe(true)

    const transportSpy = vi.fn(async () => ({
      schemaVersion: "al-ramlah-vendor-sync/v2" as const,
      vendor: "upsky" as const,
      exportedAtIso: "2026-12-08T07:00:00.000Z",
      packages: [],
      tickets: [],
    }))

    const offHoursRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        homeDir,
        paths,
        transport: createFakeTransport(
          { fetchUpskySummary: transportSpy },
          homeDir
        ),
        nowFn: () => pkt3am.getTime(),
        logOutput: () => undefined,
      }
    )
    expect(offHoursRes.skippedReason).toBe("outside_pkt_hours")
    expect(transportSpy).not.toHaveBeenCalled()

    const sleepCalls: number[] = []
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport: createFakeTransport(
          { fetchUpskySummary: transportSpy },
          homeDir
        ),
        nowFn: () => Date.parse("2026-12-08T07:00:00.000Z"), // 12:00 PKT
        randomFn: () => 0.5, // 90_000ms jitter (Spec 0068 3m cap)
        sleepFn: async (ms) => {
          sleepCalls.push(ms)
        },
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_token_01234567890123456789",
        logOutput: () => undefined,
      }
    )
    expect(sleepCalls[0]).toBe(90_000)
    expect(transportSpy).toHaveBeenCalledTimes(1)

    await executeVendorSyncCommand(parseVendorSyncCliArgs(["pause"]), {
      homeDir,
      paths,
      logOutput: () => undefined,
    })
    expect(loadOrInitConfig(paths).config.enabled).toBe(false)
  })

  // covers: AC-3, AC-4
  it("prioritizes SAER queue (changed -> 0-30d -> 31-60d -> 61d+ -> >24h stale), prunes departed flights, and patches seat-only drops in-place with 0 ?flight= calls", () => {
    const todayPkt = "2026-12-08"
    const nowMs = Date.parse("2026-12-08T07:00:00.000Z")

    const seatOnlySummary = makeSaerPackage("FLT-SEAT-ONLY", "2026-12-15", {
      seats: 18,
      quad: 280_000,
    })
    const seatOnlyCached = makeSaerPackage("FLT-SEAT-ONLY", "2026-12-15", {
      seats: 25,
      quad: 280_000,
      hotelCount: 4,
    })
    // Include option-level seatsAvailable to confirm full propagation if present
    const seatOnlyCachedWithOptSeats = {
      ...seatOnlyCached,
      hotelOptions: seatOnlyCached.hotelOptions!.map((o) => ({
        ...o,
        seatsAvailable: 25,
      })),
    }

    const changedPriceSummary = makeSaerPackage("FLT-PRICE-CHG", "2027-01-25", {
      seats: 20,
      quad: 299_000,
    })
    const changedPriceOldSummary = makeSaerPackage(
      "FLT-PRICE-CHG",
      "2027-01-25",
      {
        seats: 20,
        quad: 275_000,
      }
    )

    const near20d = makeSaerPackage("FLT-0-30D-B", "2026-12-28")
    const near5d = makeSaerPackage("FLT-0-30D-A", "2026-12-13")
    const mid45d = makeSaerPackage("FLT-31-60D", "2027-01-22")
    const far75d = makeSaerPackage("FLT-61D-PLUS", "2027-02-21")
    const staleSummary = makeSaerPackage("FLT-STALE", "2026-12-18", {
      quad: 265_000,
    })
    const departedSummary = makeSaerPackage("FLT-DEPARTED", "2026-12-07")

    const seatFpInitial = computeSaerPriceFingerprint(
      makeSaerPackage("FLT-SEAT-ONLY", "2026-12-15", {
        seats: 25,
        quad: 280_000,
      })
    )
    const staleFp = computeSaerPriceFingerprint(staleSummary)

    const plan = planSaerFlightQueue({
      summaryPackages: [
        far75d,
        mid45d,
        near20d,
        near5d,
        staleSummary,
        changedPriceSummary,
        seatOnlySummary,
        departedSummary,
      ],
      existingQueue: {
        flights: {
          "FLT-SEAT-ONLY": {
            flightId: "FLT-SEAT-ONLY",
            departureDate: "2026-12-15",
            seats: 25,
            priceFingerprint: seatFpInitial,
            hydratedAtIso: "2026-12-08T05:00:00.000Z", // 2h ago (fresh!)
            lastSeenAtIso: "2026-12-08T05:00:00.000Z",
          },
          "FLT-PRICE-CHG": {
            flightId: "FLT-PRICE-CHG",
            departureDate: "2027-01-25",
            seats: 20,
            priceFingerprint: computeSaerPriceFingerprint(
              changedPriceOldSummary
            ),
            hydratedAtIso: "2026-12-08T05:00:00.000Z",
            lastSeenAtIso: "2026-12-08T05:00:00.000Z",
          },
          "FLT-STALE": {
            flightId: "FLT-STALE",
            departureDate: "2026-12-18",
            seats: 25,
            priceFingerprint: staleFp,
            hydratedAtIso: "2026-12-06T00:00:00.000Z", // > 24h stale
            lastSeenAtIso: "2026-12-06T00:00:00.000Z",
          },
        },
      },
      deepCache: {
        "FLT-SEAT-ONLY": {
          flightId: "FLT-SEAT-ONLY",
          departureDate: "2026-12-15",
          hydratedAtIso: "2026-12-08T05:00:00.000Z",
          pkg: seatOnlyCachedWithOptSeats,
        },
        "FLT-PRICE-CHG": {
          flightId: "FLT-PRICE-CHG",
          departureDate: "2027-01-25",
          hydratedAtIso: "2026-12-08T05:00:00.000Z",
          pkg: changedPriceOldSummary,
        },
        "FLT-STALE": {
          flightId: "FLT-STALE",
          departureDate: "2026-12-18",
          hydratedAtIso: "2026-12-06T00:00:00.000Z",
          pkg: staleSummary,
        },
        "FLT-OLD-EXPIRED": {
          flightId: "FLT-OLD-EXPIRED",
          departureDate: "2026-12-01",
          hydratedAtIso: "2026-11-30T00:00:00.000Z",
          pkg: makeSaerPackage("FLT-OLD-EXPIRED", "2026-12-01"),
        },
      },
      todayPkt,
      maxFlightsPerCycle: 25, // Must clamp to <= 15
      refreshTtlHours: 24,
      nowMs,
    })

    // Departed flights pruned from queue & cache
    expect(plan.prunedFlightIds).toEqual(
      expect.arrayContaining(["FLT-DEPARTED", "FLT-OLD-EXPIRED"])
    )
    expect(plan.nextDeepCache["FLT-OLD-EXPIRED"]).toBeUndefined()
    expect(plan.nextQueue.flights["FLT-DEPARTED"]).toBeUndefined()

    // Seat-only flight patched in-place across package & hotelOptions with 0 ?flight= calls
    expect(plan.seatPatchedFlightIds).toEqual(["FLT-SEAT-ONLY"])
    expect(plan.nextDeepCache["FLT-SEAT-ONLY"]?.pkg.seatsAvailable).toBe(18)
    const patchedOpts = plan.nextDeepCache["FLT-SEAT-ONLY"]?.pkg
      .hotelOptions as Array<{
      seatsAvailable?: number
    }>
    expect(patchedOpts.every((o) => o.seatsAvailable === 18)).toBe(true)
    expect(plan.selectedFlightIds).not.toContain("FLT-SEAT-ONLY")

    // Exact priority order: changed_price -> 0-30d (earliest date) -> 31-60d -> 61d+ -> stale_refresh
    expect(plan.selectedFlightIds).toEqual([
      "FLT-PRICE-CHG",
      "FLT-0-30D-A",
      "FLT-0-30D-B",
      "FLT-31-60D",
      "FLT-61D-PLUS",
      "FLT-STALE",
    ])
    expect(plan.selectedFlightIds.length).toBeLessThanOrEqual(15)

    // Secondary UpSky tab rotation & TFC 6h catalog TTL
    const upskyStep1 = planUpskySecondaryWork({
      cursor: {
        nextCategoryIndex: 3,
        lastHotelRatesAtIso: null,
        categoryTicketsCache: {},
      },
      nowMs,
      tabsPerCycle: 2,
      hotelRatesTtlHours: 12,
    })
    expect(upskyStep1.selectedCategories).toEqual([
      "oman_one_way",
      "uk_one_way",
    ])
    expect(upskyStep1.nextCategoryIndex).toBe(0)
    expect(upskyStep1.shouldFetchHotelRates).toBe(true)

    const upskyStep2 = planUpskySecondaryWork({
      cursor: {
        nextCategoryIndex: upskyStep1.nextCategoryIndex,
        lastHotelRatesAtIso: null,
        categoryTicketsCache: {},
      },
      nowMs,
      tabsPerCycle: 2,
      hotelRatesTtlHours: 12,
    })
    expect(upskyStep2.selectedCategories).toEqual(["umrah", "ksa_one_way"])
    expect(upskyStep2.nextCategoryIndex).toBe(2)

    const mergedUpskyTickets = mergeUpskyCategoryTickets(
      [makeTicket("upk-tkt-1", "ksa_one_way")],
      { oman_one_way: [makeTicket("upk-tkt-1", "gulf_other")] }
    )
    expect(mergedUpskyTickets[0]?.category).toBe("gulf_other")

    const tfcFresh = planTfcSecondaryWork({
      cursor: { lastCalculatorCatalogAtIso: "2026-12-08T04:00:00.000Z" },
      nowMs,
      catalogTtlHours: 6,
    })
    expect(tfcFresh.shouldFetchCalculatorCatalog).toBe(false)
    const tfcStale = planTfcSecondaryWork({
      cursor: { lastCalculatorCatalogAtIso: "2026-12-08T00:00:00.000Z" },
      nowMs,
      catalogTtlHours: 6,
    })
    expect(tfcStale.shouldFetchCalculatorCatalog).toBe(true)
  })

  // covers: AC-5, AC-7
  it("deduplicates unchanged items via canonical SHA-256 (0 HTTP POSTs), enforces >=2600ms chunk spacing, supports --stage-only, and suppresses reconciliation on partial/unhealthy scans", async () => {
    const pkg1 = makeSaerPackage("FLT-100", "2026-12-20")
    const pkg1Reordered = {
      ...pkg1,
      trueNetPkr: {
        infant: pkg1.trueNetPkr.infant,
        double: pkg1.trueNetPkr.double,
        triple: pkg1.trueNetPkr.triple,
        quad: pkg1.trueNetPkr.quad,
        quint: pkg1.trueNetPkr.quint,
        sharing: pkg1.trueNetPkr.sharing,
        childWithoutBed: pkg1.trueNetPkr.childWithoutBed,
      },
    }
    expect(hashCanonicalItem(pkg1)).toBe(hashCanonicalItem(pkg1Reordered))

    // 25 changed packages -> 2 chunks (20 + 5), spaced >= 2600ms
    const batchPackages = Array.from({ length: 25 }, (_, i) =>
      makeSaerPackage(`FLT-${200 + i}`, "2026-12-22")
    )
    const sleepDurations: number[] = []
    const postedRequests: Array<{
      url: string
      headers: Record<string, string>
      body: Record<string, unknown>
    }> = []

    const mockFetch: typeof fetch = async (input, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      postedRequests.push({
        url: String(input),
        headers,
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      })
      return new Response(
        JSON.stringify({ ok: true, autoPublishedPackages: 10 }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    }

    const firstPush = await ingestVendorDelta({
      vendor: "saer",
      exportedAtIso: "2026-12-08T10:00:00.000Z",
      packages: batchPackages,
      tickets: [makeTicket("tkt-1")],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      activePackageRefs: batchPackages.map((p) => p.vendorExternalRef),
      activeTicketRefs: ["tkt-1"],
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: "audit_mock_vendor_sync_token_0123456789",
      chunkDelayMs: 2600,
      autoPublish: true,
      fetchImpl: mockFetch,
      sleepFn: async (ms) => {
        sleepDurations.push(ms)
      },
    })

    expect(firstPush.skipped).toBe(false)
    expect(firstPush.postsSent).toBe(4) // 10 pkgs + 10 pkgs + 5 pkgs + 1 ticket chunk
    expect(firstPush.reconciliationAttached).toBe(true)
    expect(sleepDurations).toEqual([2600, 2600, 2600])
    expect(postedRequests[0]?.headers["x-skip-revalidate"]).toBe("1")
    // Spec 0068 AC-4: normal pushes omit x-auto-publish so server honors per-supplier DB columns
    expect(postedRequests[0]?.headers["x-auto-publish"]).toBeUndefined()
    expect(postedRequests[0]?.body.reconciliation).toBeUndefined()
    expect(postedRequests[3]?.headers["x-skip-revalidate"]).toBeUndefined()
    expect(postedRequests[3]?.body.reconciliation).toEqual({
      activePackageRefs: batchPackages.map((p) => p.vendorExternalRef),
      activeTicketRefs: ["tkt-1"],
    })

    // Second push with identical payloads -> 0 HTTP POSTs
    const secondPush = await ingestVendorDelta({
      vendor: "saer",
      exportedAtIso: "2026-12-08T10:05:00.000Z",
      packages: batchPackages,
      tickets: [makeTicket("tkt-1")],
      prevHashes: firstPush.nextHashes,
      summaryScanHealthy: true,
      activePackageRefs: batchPackages.map((p) => p.vendorExternalRef),
      activeTicketRefs: ["tkt-1"],
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: "audit_mock_vendor_sync_token_0123456789",
      fetchImpl: mockFetch,
      sleepFn: async () => undefined,
    })
    expect(secondPush.skipped).toBe(true)
    expect(secondPush.postsSent).toBe(0)
    expect(postedRequests.length).toBe(4)

    // --stage-only + unhealthy scan suppresses reconciliation
    const stagedPush = await ingestVendorDelta({
      vendor: "upsky",
      exportedAtIso: "2026-12-08T10:10:00.000Z",
      packages: [makeSaerPackage("UPK-1", "2026-12-25")],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: false,
      activePackageRefs: ["saer:flight:UPK-1"],
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: "audit_mock_vendor_sync_token_0123456789",
      autoPublish: false,
      fetchImpl: mockFetch,
      sleepFn: async () => undefined,
    })
    expect(stagedPush.autoPublish).toBe(false)
    expect(stagedPush.reconciliationAttached).toBe(false)
    const stagedReq = postedRequests[4]!
    // Spec 0068 AC-4: stageOnly uses per-vertical x-auto-publish-{packages,tickets}: "0" headers without query string
    expect(stagedReq.headers["x-auto-publish-packages"]).toBe("0")
    expect(stagedReq.headers["x-auto-publish-tickets"]).toBe("0")
    expect(stagedReq.body.reconciliation).toBeUndefined()

    // Stop immediately without retries on HTTP 429
    const fetch429Spy = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ error: "Rate limited" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      })
    })
    await expect(
      ingestVendorDelta({
        vendor: "tfc",
        exportedAtIso: "2026-12-08T10:15:00.000Z",
        packages: [makeSaerPackage("TFC-1", "2026-12-25")],
        tickets: [],
        prevHashes: { packages: {}, tickets: {}, hotels: {} },
        summaryScanHealthy: true,
        activePackageRefs: ["saer:flight:TFC-1"],
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: "audit_mock_vendor_sync_token_0123456789",
        fetchImpl: fetch429Spy,
        sleepFn: async () => undefined,
      })
    ).rejects.toThrow(/HTTP 429/)
    expect(fetch429Spy).toHaveBeenCalledTimes(1)
  })

  // covers: AC-2, AC-3, AC-5
  it("opens 60m cooldown in state.json with 0 retries on Phase 2 HTTP 429, suppresses reconciliation, and skips cooled-down vendor on next run", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const summaryPkg = makeSaerPackage("FLT-A1", "2026-12-18", { seats: 22 })
    const summaryPkg2 = makeSaerPackage("FLT-A2", "2026-12-19", { seats: 14 })

    const postedBodies: Array<Record<string, unknown>> = []
    const mockFetch: typeof fetch = async (_url, init) => {
      postedBodies.push(
        JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
      )
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    const fetchSummarySpy = vi.fn(
      async (): Promise<AlRamlahVendorSyncPayloadV2> => ({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-08T07:00:00.000Z",
        packages: [summaryPkg, summaryPkg2],
        tickets: [],
      })
    )
    const fetchDeepSpy = vi.fn(async () => {
      throw new Error(
        "SAER.PK API GET /api/public-packages/flight-board?flight=FLT-A1 failed with HTTP 429."
      )
    })

    const transport = createFakeTransport(
      {
        fetchSaerSummary: fetchSummarySpy,
        fetchSaerDeepFlights: fetchDeepSpy,
      },
      homeDir
    )

    const nowMs = Date.parse("2026-12-08T07:00:00.000Z")
    const res1 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => nowMs,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )

    expect(fetchDeepSpy).toHaveBeenCalledTimes(1) // 0 retries
    expect(res1.outcomes.saer?.status).toBe("error")
    // Reconciliation MUST be suppressed when Phase 2 trips cooldown
    expect(postedBodies.length).toBe(1)
    expect(postedBodies[0]?.reconciliation).toBeUndefined()

    const stateAfter = loadOrInitState(paths).state
    expect(stateAfter.vendors.saer.cooldownUntilIso).toBe(
      new Date(nowMs + 60 * 60_000).toISOString()
    )

    // Next run 10 minutes later makes 0 transport calls for SAER
    const res2 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => nowMs + 10 * 60_000,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(res2.outcomes.saer?.status).toBe("skipped_cooldown")
    expect(fetchSummarySpy).toHaveBeenCalledTimes(1)
    expect(fetchDeepSpy).toHaveBeenCalledTimes(1)
  })

  // covers: AC-3, AC-4
  it("runs bootstrap multi-wave hydration (<= 12 SAER flights/wave, 45-75s breather) until unhydrated queue reaches 0", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const summaryPkgs = Array.from({ length: 15 }, (_, idx) =>
      makeSaerPackage(
        `FLT-BOOT-${String(idx + 1).padStart(2, "0")}`,
        addDays("2026-12-10", idx)
      )
    )

    let summaryCalls = 0
    const deepBatches: string[][] = []
    const breatherWaits: number[] = []

    const transport = createFakeTransport(
      {
        fetchSaerSummary: async () => {
          summaryCalls += 1
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "saer",
            exportedAtIso: "2026-12-08T07:00:00.000Z",
            packages: summaryPkgs,
            tickets: [],
          }
        },
        fetchSaerDeepFlights: async (flightIds) => {
          deepBatches.push([...flightIds])
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "saer",
            exportedAtIso: "2026-12-08T07:01:00.000Z",
            packages: flightIds.map((fid) => {
              const found = summaryPkgs.find(
                (p) => p.flightGroupKey === `saer:flight:${fid}`
              )!
              return makeSaerPackage(fid, found.outboundFlight!.departureDate, {
                hotelCount: 5,
              })
            }),
            tickets: [],
          }
        },
      },
      homeDir
    )

    const bootRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs([
        "bootstrap",
        "--manual",
        "--vendor=saer",
        "--max-cycles=10",
      ]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async (ms) => {
          breatherWaits.push(ms)
        },
        randomFn: () => 0.5, // 60_000ms breather
        nowFn: () => Date.parse("2026-12-08T07:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )

    expect(bootRes.skippedReason).toBeUndefined()
    expect(bootRes.outcomes.saer?.reason).toBeUndefined()
    expect(bootRes.ok).toBe(true)
    expect(summaryCalls).toBe(1) // Phase 1 runs once
    expect(bootRes.cyclesExecuted).toBe(2) // Wave 0 (10) + Wave 1 (5)
    expect(deepBatches[0]?.length).toBe(10)
    expect(deepBatches[1]?.length).toBe(5)
    expect(breatherWaits).toContain(60_000)
    expect(Object.keys(loadDeepCache(paths)).length).toBe(15)
  })

  // covers: AC-6, AC-7
  it("enforces single-instance sync.lock, recovers from dead PID stale locks, migrates legacy stores safely, scrubs logs, and integrates MCP coordinator/cooldown/Win32 scheduler", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })

    // 1. Live lock blocks overlapping execution
    const lockNowMs = Date.parse("2026-12-08T07:00:00.000Z")
    const heldLock = acquireSyncLock(paths, {
      command: "run",
      nowMs: lockNowMs,
      isPidAlive: () => true,
    })
    expect(() =>
      acquireSyncLock(paths, {
        command: "run",
        nowMs: lockNowMs + 5_000,
        isPidAlive: () => true,
      })
    ).toThrow(SyncLockHeldError)

    const overlapRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual"]),
      {
        homeDir,
        paths,
        transport: createFakeTransport({}, homeDir),
        isPidAlive: () => true,
        nowFn: () => lockNowMs + 10_000,
        logOutput: () => undefined,
      }
    )
    expect(overlapRes.skippedReason).toBe("lock_held")
    heldLock.release()
    expect(fs.existsSync(paths.lockFile)).toBe(false)

    // 2. Stale dead-PID lock is automatically recovered
    fs.writeFileSync(
      paths.lockFile,
      JSON.stringify({
        pid: 999999,
        acquiredAtMs: Date.now(),
        acquiredAtIso: new Date().toISOString(),
        command: "run",
        lockId: "dead-lock",
      }),
      "utf8"
    )
    const recoveredLock = acquireSyncLock(paths, {
      command: "run",
      isPidAlive: () => false,
    })
    recoveredLock.release()

    // 3. Legacy migration: malformed/0-entry deep cache stays intact; valid entries migrate & legacy sync-state archives
    fs.writeFileSync(paths.legacyDeepCacheFile, "{not-valid-json", "utf8")
    const failedMigration = migrateLegacyVendorSyncStore(paths, "2026-12-08")
    expect(failedMigration.deepCacheMigratedCount).toBe(0)
    expect(fs.existsSync(paths.legacyDeepCacheFile)).toBe(true)

    const validFuturePkg = makeSaerPackage("FLT-MIG-1", "2026-12-28", {
      hotelCount: 3,
    })
    const expiredPkg = makeSaerPackage("FLT-MIG-OLD", "2026-12-01", {
      hotelCount: 2,
    })
    fs.writeFileSync(
      paths.legacyDeepCacheFile,
      JSON.stringify({
        flights: {
          [validFuturePkg.flightGroupKey]: {
            summaryFp: "abc",
            cachedAtMs: Date.parse("2026-12-08T02:00:00.000Z"),
            pkg: validFuturePkg,
          },
          [expiredPkg.flightGroupKey]: {
            summaryFp: "def",
            cachedAtMs: Date.parse("2026-11-30T02:00:00.000Z"),
            pkg: expiredPkg,
          },
        },
      }),
      "utf8"
    )
    fs.writeFileSync(
      paths.legacySyncStateFile,
      JSON.stringify({
        tfctours: {
          lastSyncedAt: "2026-12-08T01:00:00.000Z",
          packages: { "tfc:pkg1": "sha256:111" },
          tickets: { "tfc:tkt1": "sha256:222" },
        },
      }),
      "utf8"
    )

    const migration = migrateLegacyVendorSyncStore(paths, "2026-12-08")
    expect(migration.deepCacheMigratedCount).toBe(1)
    expect(migration.deepCacheSkippedExpiredOrInvalid).toBe(1)
    expect(migration.legacyStateMigrated).toBe(true)
    expect(migration.legacyStateArchived).toBe(true)
    expect(fs.existsSync(paths.legacySyncStateFile)).toBe(false)
    expect(Object.keys(loadDeepCache(paths))).toEqual(["FLT-MIG-1"])
    expect(
      loadOrInitState(paths).state.vendors.tfc.itemHashes.packages["tfc:pkg1"]
    ).toBe("sha256:111")

    // 4. Rotating logger scrubs tokens, emails, and passwords
    const logger = new RotatingRunnerLogger(paths, {
      maxBytes: 250,
      maxFiles: 3,
      extraSecrets: ["super_secret_vendor_sync_token_999"],
    })
    logger.log(
      "info",
      "test.redaction",
      "Auth Bearer tok_secret_abc and super_secret_vendor_sync_token_999 for owner@example.com",
      { password: "my-secret-password", xSaerToken: "secret_hdr" }
    )
    logger.log("info", "test.rotation", "second line ".repeat(20))
    logger.log("info", "test.rotation2", "third line ".repeat(20))

    const logContent = fs.readFileSync(paths.logFile, "utf8")
    const archivedLogExists = fs.existsSync(`${paths.logFile}.1`)
    const combinedLogs =
      logContent +
      (archivedLogExists ? fs.readFileSync(`${paths.logFile}.1`, "utf8") : "")
    expect(combinedLogs).not.toContain("tok_secret_abc")
    expect(combinedLogs).not.toContain("super_secret_vendor_sync_token_999")
    expect(combinedLogs).not.toContain("owner@example.com")
    expect(combinedLogs).not.toContain("my-secret-password")
    expect(archivedLogExists).toBe(true)

    // 5. MCP cooldown.json reader + Coordinator HTTP RPC + LocalCore fallback
    const saerCfg = resolveVendorMcpConfigs({ homeDir }).saer
    fs.mkdirSync(saerCfg.mcpHomeDir, { recursive: true })
    fs.writeFileSync(
      saerCfg.cooldownFile,
      JSON.stringify({
        status: 429,
        reason: "Upstream 429",
        trippedAtIso: "2026-12-08T07:00:00.000Z",
        cooldownUntilIso: "2026-12-08T08:00:00.000Z",
        cooldownUntilMs: Date.parse("2026-12-08T08:00:00.000Z"),
      }),
      "utf8"
    )
    const cdActive = readVendorCooldownFile(
      saerCfg.cooldownFile,
      Date.parse("2026-12-08T07:30:00.000Z")
    )
    expect(cdActive.active).toBe(true)

    fs.writeFileSync(saerCfg.tokenFile, "mcp-coord-token-123", "utf8")
    const coordResult = await invokeMcpEndpoint(
      saerCfg,
      "exportAlramlah",
      { includePackages: true },
      {
        homeDir,
        fetchImpl: async (url) => {
          if (String(url).endsWith("/api/health")) {
            return new Response(JSON.stringify({ name: "saer-mcp" }), {
              status: 200,
            })
          }
          return new Response(JSON.stringify({ via: "coordinator" }), {
            status: 200,
          })
        },
      }
    )
    expect(coordResult).toEqual({ via: "coordinator" })

    const fallbackResult = await invokeMcpEndpoint(
      saerCfg,
      "exportAlramlah",
      { includePackages: true },
      {
        homeDir,
        fetchImpl: async () => {
          throw new Error("ECONNREFUSED")
        },
        localCoreLoader: async () => ({
          exportAlramlah: async () => ({ via: "local-core" }),
        }),
      }
    )
    expect(fallbackResult).toEqual({ via: "local-core" })

    // 6. Win32 scheduler wrapper works deterministically via mocked execCommand
    let taskInstalled = false
    const execMock = (file: string, args: string[]) => {
      if (file === "powershell.exe") {
        taskInstalled = true
        return { status: 0, stdout: "", stderr: "" }
      }
      if (args.includes("/Delete")) {
        taskInstalled = false
        return { status: 0, stdout: "", stderr: "" }
      }
      if (!taskInstalled) {
        return { status: 1, stdout: "", stderr: "ERROR: Cannot find file." }
      }
      return {
        status: 0,
        stdout:
          "TaskName: \\AlRamlah-VendorDripSync\nStatus: Ready\nNext Run Time: 12/8/2026 12:45:00 PM\nLast Run Time: N/A\nTask To Run: cmd.exe /c npx tsx scripts/vendor-sync.ts run --scheduled\n",
        stderr: "",
      }
    }

    expect(
      getScheduledTaskStatus({ platform: "win32", execCommand: execMock })
        .installed
    ).toBe(false)
    expect(buildInstallScheduledTaskScript(WEB_ROOT)).toContain(
      "AlRamlah-VendorDripSync"
    )
    const installedStatus = installScheduledTask({
      webDir: WEB_ROOT,
      platform: "win32",
      execCommand: execMock,
    })
    expect(installedStatus.installed).toBe(true)
    expect(installedStatus.status).toBe("Ready")
    const uninstalled = uninstallScheduledTask({
      platform: "win32",
      execCommand: execMock,
    })
    expect(uninstalled.removed).toBe(true)
    expect(uninstalled.status.installed).toBe(false)
  })

  // covers: AC-5, AC-6, AC-7 (Spec 0045 Jinnah Two-Phase Drip Cycle & Full-Sweep Reconciliation Gate)
  it("normalizes jinnah aliases, merges flight hotelOptions with lowest lead & quint:null, suppresses reconciliation mid-sweep, and emits activePackageRefs on full sweep wrap", async () => {
    expect(normalizeRunnerVendorKey("jinnah")).toBe("jinnah")
    expect(normalizeRunnerVendorKey("jinnah-travels")).toBe("jinnah")
    expect(normalizeRunnerVendorKey("jinnah_mcp")).toBe("jinnah")
    expect(normalizeRunnerVendorKey("jinnahtravel")).toBe("jinnah")
    expect(runnerVendorToPayloadVendor("jinnah")).toBe("jinnah")

    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const jinnahEndpoint = resolveVendorMcpConfigs({ homeDir }).jinnah
    expect(jinnahEndpoint.port).toBe(8791)
    expect(jinnahEndpoint.tokenHeader).toBe("x-jinnah-token")
    expect(jinnahEndpoint.healthName).toBe("jinnah-travels-mcp")
    expect(jinnahEndpoint.exportMethod).toBe("exportAlramlah")

    const makeJinnahGroup = (
      groupCode: string,
      departureDate: string,
      seats: number,
      options: Array<{ optionRef: string; sharing: number; hotelName: string }>
    ): AlRamlahVendorSyncPackageV2 => {
      const hotelOptions = options.map((opt) => ({
        optionRef: opt.optionRef,
        title: `${opt.hotelName} & Madinah Option`,
        makkahNights: 7,
        madinahNights: 6,
        makkahHotel: {
          name: opt.hotelName,
          stars: 4,
          distanceMeters: 500,
          isShuttle: false,
          road: "Ajyad",
        },
        madinahHotel: {
          name: "Saja Al Madinah",
          stars: 4,
          distanceMeters: 250,
          isShuttle: false,
          road: "Markazia",
        },
        trueNetPkr: {
          sharing: opt.sharing,
          quint: null,
          quad: opt.sharing + 20_000,
          triple: opt.sharing + 45_000,
          double: opt.sharing + 85_000,
          childWithoutBed: 140_000,
          infant: 58_000,
        },
      }))
      return {
        vendorExternalRef: groupCode,
        flightGroupKey: groupCode,
        upstreamSource: "jinnah",
        packageMode: "with_flight",
        title: `14 Days Umrah (${groupCode})`,
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        returnAirportCode: "MED",
        sectorSummary: "LHE-JED / MED-LHE",
        airlineName: "Saudia",
        airlineIataCode: "SV",
        outboundFlight: {
          flightNumber: "SV-739",
          departureDate,
          departureTime: "04:00",
          arrivalTime: "08:00",
          baggage: "2 × 23 kg (46 kg)",
          mealIncluded: true,
          isDirect: true,
        },
        returnFlight: {
          flightNumber: "SV-738",
          departureDate: addDays(departureDate, 13),
          departureTime: "14:00",
          arrivalTime: "21:00",
          baggage: "2 × 23 kg (46 kg)",
        },
        seatsAvailable: seats,
        makkahHotel: hotelOptions[0]!.makkahHotel,
        madinahHotel: hotelOptions[0]!.madinahHotel,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        trueNetPkr: hotelOptions[0]!.trueNetPkr,
        hotelOptions,
      }
    }

    // 1. Direct mergeJinnahFlightPackages unit verification
    const existingUg = makeJinnahGroup("UG-101589", "2026-12-20", 25, [
      { optionRef: "UP-100", sharing: 260_000, hotelName: "Hotel Alpha" },
      { optionRef: "UP-101", sharing: 275_000, hotelName: "Hotel Beta" },
    ])
    const incomingUg = makeJinnahGroup("UG-101589", "2026-12-20", 14, [
      { optionRef: "UP-101", sharing: 245_000, hotelName: "Hotel Beta Fresh" },
      { optionRef: "UP-102", sharing: 290_000, hotelName: "Hotel Gamma" },
    ])
    const mergedUg = mergeJinnahFlightPackages(existingUg, incomingUg)
    expect(mergedUg.seatsAvailable).toBe(14)
    expect(mergedUg.hotelOptions?.map((o) => o.optionRef)).toEqual([
      "UP-101",
      "UP-100",
      "UP-102",
    ])
    expect(mergedUg.trueNetPkr.sharing).toBe(245_000)
    expect(mergedUg.trueNetPkr.quint).toBeNull()
    expect(mergedUg.makkahHotel.name).toBe("Hotel Beta Fresh")

    // 2. Two-Phase Drip Run with jinnahPagesPerCycle = 2, totalPages = 3
    // Seed an expired flight & an obsolete UG-STALE flight into state/cache to prove pruning + full-sweep reconciliation
    const { config: initConfig } = loadOrInitConfig(paths)
    const { state: initState } = loadOrInitState(paths)
    initState.vendors.jinnah.itemHashes.packages["UG-STALE-REMOVED"] =
      "sha256:stale"
    const saveCfgMod = await import("@/lib/vendor-sync-runner/state-store")
    saveCfgMod.saveConfig(paths, { ...initConfig, jinnahPagesPerCycle: 2 })
    saveCfgMod.saveState(paths, initState)
    saveCfgMod.saveJinnahPackagesCache(paths, {
      "UG-EXPIRED": {
        flightGroupKey: "UG-EXPIRED",
        departureDate: "2026-12-01",
        updatedAtIso: "2026-12-01T00:00:00.000Z",
        pkg: makeJinnahGroup("UG-EXPIRED", "2026-12-01", 10, [
          { optionRef: "UP-000", sharing: 210_000, hotelName: "Expired Hotel" },
        ]),
      },
      "UG-STALE-REMOVED": {
        flightGroupKey: "UG-STALE-REMOVED",
        departureDate: "2026-12-29",
        updatedAtIso: "2026-12-07T00:00:00.000Z",
        pkg: makeJinnahGroup("UG-STALE-REMOVED", "2026-12-29", 10, [
          { optionRef: "UP-999", sharing: 299_000, hotelName: "Stale Hotel" },
        ]),
      },
    })

    const postedBodies: Array<Record<string, unknown>> = []
    const mockFetch: typeof fetch = async (_url, init) => {
      postedBodies.push(
        JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
      )
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    const pagesCalled: number[] = []
    const transport = createFakeTransport(
      {
        fetchJinnahGroupsSnapshot: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "jinnah",
          exportedAtIso: "2026-12-08T08:00:00.000Z",
          packages: [
            makeJinnahGroup("UG-101589", "2026-12-20", 20, [
              {
                optionRef: "UP-100",
                sharing: 260_000,
                hotelName: "Emaar Grand",
              },
            ]),
          ],
          tickets: [],
          calculatorCatalog: {
            hotels: [
              {
                vendorHotelRef: "jinnah-htl-1",
                name: "Emaar Grand Hotel",
                city: "makkah",
                stars: 4,
                distanceMeters: 650,
                isShuttle: false,
                road: "Ajyad",
              },
            ],
          },
        }),
        fetchJinnahPackagesPage: async (page) => {
          pagesCalled.push(page)
          if (page === 1) {
            return {
              payload: {
                schemaVersion: "al-ramlah-vendor-sync/v2",
                vendor: "jinnah",
                exportedAtIso: "2026-12-08T08:00:10.000Z",
                packages: [
                  makeJinnahGroup("UG-101589", "2026-12-20", 16, [
                    {
                      optionRef: "UP-101",
                      sharing: 240_000,
                      hotelName: "Swissotel",
                    },
                  ]),
                ],
                tickets: [],
              },
              pagination: { page: 1, totalPages: 3, totalItems: 3 },
            }
          }
          if (page === 2) {
            return {
              payload: {
                schemaVersion: "al-ramlah-vendor-sync/v2",
                vendor: "jinnah",
                exportedAtIso: "2026-12-08T08:00:20.000Z",
                packages: [
                  makeJinnahGroup("UG-101760", "2026-12-24", 12, [
                    {
                      optionRef: "UP-200",
                      sharing: 250_000,
                      hotelName: "Voco Makkah",
                    },
                  ]),
                ],
                tickets: [],
              },
              pagination: { page: 2, totalPages: 3, totalItems: 3 },
            }
          }
          return {
            payload: {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "jinnah",
              exportedAtIso: "2026-12-08T08:00:30.000Z",
              packages: [
                makeJinnahGroup("UG-101800", "2026-12-28", 8, [
                  {
                    optionRef: "UP-300",
                    sharing: 255_000,
                    hotelName: "Kiswah Towers",
                  },
                ]),
              ],
              tickets: [],
            },
            pagination: { page: 3, totalPages: 3, totalItems: 3 },
          }
        },
      },
      homeDir
    )

    // Cycle 1: Phase 1 + pages 1..2 -> mid-sweep (nextPage=3, reconciliation suppressed!)
    const cycle1Res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )

    expect(cycle1Res.ok).toBe(true)
    expect(pagesCalled).toEqual([1, 2])
    expect(cycle1Res.outcomes.jinnah?.jinnahSweepCompleted).toBe(false)
    expect(cycle1Res.outcomes.jinnah?.ingestion?.reconciliationAttached).toBe(
      false
    )
    expect(postedBodies[0]?.reconciliation).toBeUndefined()

    const cacheAfterCycle1 = loadJinnahPackagesCache(paths)
    expect(cacheAfterCycle1["UG-EXPIRED"]).toBeUndefined()
    expect(cacheAfterCycle1["UG-101760"]).toBeDefined()
    expect(
      cacheAfterCycle1["UG-101589"]?.pkg.hotelOptions?.map((o) => o.optionRef)
    ).toEqual(["UP-101", "UP-100"])

    const stateAfterCycle1 = loadOrInitState(paths).state
    expect(stateAfterCycle1.jinnahCursor.nextPage).toBe(3)
    expect(stateAfterCycle1.jinnahCursor.totalPages).toBe(3)
    expect(stateAfterCycle1.jinnahCursor.sweepCompletedOnce).toBe(false)

    // Cycle 2: finishes page 3 -> wraps to 1, sets sweepCompletedOnce=true,
    // protects /packages-only UG-STALE-REMOVED for 1st missed sweep (`missedPackageOnlySweeps = 1`)
    const cycle2Res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:45:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )

    expect(cycle2Res.ok).toBe(true)
    expect(pagesCalled).toEqual([1, 2, 3])
    expect(cycle2Res.outcomes.jinnah?.jinnahSweepCompleted).toBe(true)
    expect(cycle2Res.outcomes.jinnah?.ingestion?.reconciliationAttached).toBe(
      true
    )

    const sweep1LastBody = postedBodies[postedBodies.length - 1]
    const sweep1Recon = sweep1LastBody?.reconciliation as
      { activePackageRefs?: string[] } | undefined
    expect(sweep1Recon?.activePackageRefs).toEqual(
      expect.arrayContaining([
        "UG-101589",
        "UG-101760",
        "UG-101800",
        "UG-STALE-REMOVED",
      ])
    )

    const cacheAfterCycle2 = loadJinnahPackagesCache(paths)
    expect(cacheAfterCycle2["UG-STALE-REMOVED"]).toBeDefined()

    const stateAfterCycle2 = loadOrInitState(paths).state
    expect(stateAfterCycle2.jinnahCursor.nextPage).toBe(1)
    expect(stateAfterCycle2.jinnahCursor.sweepCompletedOnce).toBe(true)
    expect(stateAfterCycle2.jinnahCursor.currentSweepSeenRefs).toEqual([])
    expect(
      stateAfterCycle2.jinnahCursor.missedPackageOnlySweeps["UG-STALE-REMOVED"]
    ).toBe(1)

    // Cycles 3 & 4 (Sweep 2 completes cleanly): UG-STALE-REMOVED missed >= 2 sweeps -> pruned & removed from activePackageRefs!
    const cycle3Res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T09:30:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(cycle3Res.ok).toBe(true)

    const cycle4Res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T10:15:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(cycle4Res.ok).toBe(true)
    expect(cycle4Res.outcomes.jinnah?.jinnahSweepCompleted).toBe(true)
    expect(cycle4Res.outcomes.jinnah?.ingestion?.reconciliationAttached).toBe(
      true
    )

    const lastPostedBody = postedBodies[postedBodies.length - 1]
    const recon = lastPostedBody?.reconciliation as
      { activePackageRefs?: string[] } | undefined
    expect(recon?.activePackageRefs).toEqual(
      expect.arrayContaining(["UG-101589", "UG-101760", "UG-101800"])
    )
    expect(recon?.activePackageRefs).not.toContain("UG-STALE-REMOVED")

    const cacheAfterCycle4 = loadJinnahPackagesCache(paths)
    expect(cacheAfterCycle4["UG-STALE-REMOVED"]).toBeUndefined()

    const stateAfterCycle4 = loadOrInitState(paths).state
    expect(stateAfterCycle4.jinnahCursor.nextPage).toBe(1)
    expect(stateAfterCycle4.jinnahCursor.sweepCompletedOnce).toBe(true)
    expect(
      stateAfterCycle4.jinnahCursor.missedPackageOnlySweeps["UG-STALE-REMOVED"]
    ).toBeUndefined()
    expect(
      stateAfterCycle4.vendors.jinnah.itemHashes.packages["UG-STALE-REMOVED"]
    ).toBeUndefined()

    // 3. Cold bootstrap --vendor=jinnah sweeps all pages across waves with 1 Phase 1 call
    const bootHomeDir = makeTempHome()
    const bootPaths = resolveVendorSyncPaths({ homeDir: bootHomeDir })
    const bootCfg = loadOrInitConfig(bootPaths).config
    saveCfgMod.saveConfig(bootPaths, { ...bootCfg, jinnahPagesPerCycle: 2 })

    let bootPhase1Calls = 0
    const bootPagesCalled: number[] = []
    const bootTransport = createFakeTransport(
      {
        fetchJinnahGroupsSnapshot: async () => {
          bootPhase1Calls += 1
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "jinnah",
            exportedAtIso: "2026-12-08T09:00:00.000Z",
            packages: [
              makeJinnahGroup("UG-101589", "2026-12-20", 20, [
                { optionRef: "UP-100", sharing: 260_000, hotelName: "Emaar" },
              ]),
            ],
            tickets: [],
          }
        },
        fetchJinnahPackagesPage: async (page) => {
          bootPagesCalled.push(page)
          return {
            payload: {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "jinnah",
              exportedAtIso: "2026-12-08T09:00:10.000Z",
              packages: [
                makeJinnahGroup(`UG-PAGE-${page}`, "2026-12-22", 15, [
                  {
                    optionRef: `UP-P${page}`,
                    sharing: 245_000,
                    hotelName: `Hotel P${page}`,
                  },
                ]),
              ],
              tickets: [],
            },
            pagination: { page, totalPages: 3, totalItems: 3 },
          }
        },
      },
      bootHomeDir
    )

    const bootWaitMs: number[] = []
    const bootRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs([
        "bootstrap",
        "--manual",
        "--vendor=jinnah",
        "--max-cycles=10",
      ]),
      {
        homeDir: bootHomeDir,
        paths: bootPaths,
        transport: bootTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async (ms) => {
          bootWaitMs.push(ms)
        },
        randomFn: () => 0.5,
        nowFn: () => Date.parse("2026-12-08T09:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(bootRes.ok).toBe(true)
    expect(bootPhase1Calls).toBe(1)
    expect(bootPagesCalled).toEqual([1, 2, 3])
    expect(bootRes.cyclesExecuted).toBe(2)
    expect(bootWaitMs).toContain(60_000)
    expect(
      loadOrInitState(bootPaths).state.jinnahCursor.sweepCompletedOnce
    ).toBe(true)
  })
})
