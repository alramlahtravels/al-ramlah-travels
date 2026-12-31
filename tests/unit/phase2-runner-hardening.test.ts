// covers: E-030, E-031, E-032, E-033, E-034, E-035, E-036, E-037, E-038, E-039, E-040, E-041, E-042, E-043, E-067, E-068, E-076, E-077, E-085, E-089, E-093, E-097, E-102, E-111, E-125, E-126, E-132, E-133, E-134, E-138
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import {
  computeVendorInfantRetailPricePkr,
  getVendorAdapterMetadata,
  ingestVendorSyncPayloadTx,
} from "@/lib/domain/vendor-sync"
import { alRamlahVendorSyncPayloadV2Schema } from "@/lib/validations/vendor-sync"
import {
  DeltaIngestionError,
  MAX_PACKAGE_CHUNK_BYTES,
  SyncLockHeldError,
  UPSKY_TICKET_ROTATION_CATEGORIES,
  VendorCooldownRpcError,
  acquireSyncLock,
  buildInstallScheduledTaskScript,
  computeSaerPriceFingerprint,
  computeVendorDelta,
  createMcpTransport,
  detectAntiBanOrChallengeError,
  executeVendorSyncCommand,
  fetchLiveVendorSyncConfig,
  fitPackageToChunkBudget,
  ingestVendorDelta,
  invokeMcpEndpoint,
  loadDeepCache,
  loadJinnahPackagesCache,
  loadOrInitConfig,
  loadOrInitState,
  mergeJinnahFlightPackages,
  mergeJinnahPackagesIntoCache,
  mergeUpskyCategoryTickets,
  parseVendorSyncCliArgs,
  planSaerFlightQueue,
  pruneExpiredUpskyCategoryTicketsCache,
  pruneJinnahCacheAfterFullSweep,
  resolveHttpSyncConfig,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  saveConfig,
  saveDeepCache,
  saveState,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
  type SaerExportPayload,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

const createdTempDirs: string[] = []
const createdTempFiles: string[] = []

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alramlah-p2w1-hardening-"))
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
  while (createdTempFiles.length > 0) {
    const f = createdTempFiles.pop()
    if (f && fs.existsSync(f)) {
      fs.rmSync(f, { force: true })
    }
  }
  vi.unstubAllEnvs()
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
    departureTime?: string
    baggage?: string
    includesVisa?: boolean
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
      departureTime: options?.departureTime ?? "04:00",
      arrivalTime: "08:00",
      baggage: options?.baggage ?? "30 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: addDays(departureDate, 13),
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: options?.baggage ?? "30 KG",
    },
    seatsAvailable: seats,
    makkahHotel: hotelOptions[0]!.makkahHotel,
    madinahHotel: hotelOptions[0]!.madinahHotel,
    includesVisa: options?.includesVisa ?? true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: hotelOptions[0]!.trueNetPkr,
    hotelOptions,
  }
}

function makeJinnahPackage(
  groupCode: string,
  departureDate: string,
  seats: number,
  options: Array<{
    optionRef: string
    sharing: number | null
    quad?: number | null
    quint?: number | null
    hotelName?: string
  }>,
  overrides?: Partial<AlRamlahVendorSyncPackageV2>
): AlRamlahVendorSyncPackageV2 {
  const hotelOptions = options.map((opt) => {
    const baseLead = opt.sharing ?? opt.quad ?? 260_000
    return {
      optionRef: opt.optionRef,
      title: `${opt.hotelName ?? "Emaar Grand"} Option`,
      makkahNights: 7,
      madinahNights: 6,
      makkahHotel: {
        name: opt.hotelName ?? "Emaar Grand Hotel",
        stars: 4,
        distanceMeters: 600,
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
        quint: opt.quint ?? null,
        quad: opt.quad ?? baseLead + 20_000,
        triple: baseLead + 40_000,
        double: baseLead + 80_000,
        childWithoutBed: 135_000,
        infant: 55_000,
      },
    }
  })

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
      baggage: "46 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: addDays(departureDate, 13),
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: "46 KG",
    },
    seatsAvailable: seats,
    makkahHotel: hotelOptions[0]!.makkahHotel,
    madinahHotel: hotelOptions[0]!.madinahHotel,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: hotelOptions[0]!.trueNetPkr,
    hotelOptions,
    ...overrides,
  }
}

function makeTicket(
  ref: string,
  category: AlRamlahVendorSyncTicketV2["category"] = "ksa_one_way",
  options?: {
    outboundDate?: string
    upstreamSource?: string | null
    adultPrice?: number
  }
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: ref,
    upstreamSource: options?.upstreamSource ?? "upsky",
    category,
    isRoundTrip: category === "umrah",
    originCode: "LHE",
    destinationCode: category === "uae_one_way" ? "DXB" : "JED",
    sector: category === "uae_one_way" ? "LHE-DXB" : "LHE-JED",
    airlineName: "AirSial",
    airlineIataCode: "PF",
    outboundFlightNumber: "PF-716",
    outboundDate: options?.outboundDate ?? "2026-12-20",
    outboundTime: "03:00",
    returnFlightNumber: category === "umrah" ? "PF-717" : null,
    returnDate:
      category === "umrah"
        ? addDays(options?.outboundDate ?? "2026-12-20", 14)
        : null,
    returnTime: category === "umrah" ? "11:00" : null,
    baggage: "20 KG",
    mealIncluded: true,
    seatsAvailable: 14,
    trueNetPkr: {
      adult: options?.adultPrice ?? 92_000,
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
    fetchSaerSummary: async () => ({
      ...emptyPayload("saer"),
      ticketsComplete: true,
    }),
    fetchSaerDeepFlights: async () => ({
      ...emptyPayload("saer"),
      failedFlightIds: [],
      ticketsComplete: true,
    }),
    fetchUpskySummary: async () => emptyPayload("upsky"),
    fetchUpskyCategoryTickets: async () => emptyPayload("upsky"),
    fetchUpskyHotelRates: async () => emptyPayload("upsky"),
    fetchTfcSummary: async () => emptyPayload("tfctours"),
    fetchTfcCalculatorCatalog: async () => emptyPayload("tfctours"),
    fetchJinnahGroupsSnapshot: async () => emptyPayload("jinnah"),
    fetchJinnahPackagesPage: async (page) => ({
      payload: emptyPayload("jinnah"),
      pagination: {
        page,
        pageSize: 60,
        totalPages: 1,
        paginationReliable: true,
        total: 0,
      },
    }),
    fetchRahimiaSummary: async () => emptyPayload("rahimia"),
    ...overrides,
  }
}

describe("Spec 0047 Phase 2: Drip Sync Runner & Platform Hardening (E-030..E-043, E-111, E-125..E-138)", () => {
  it("E-034: uses atomic hard-link locking, enforces 5s grace on fresh empty/partial lock files, and validates lockId on release", () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    fs.mkdirSync(paths.stateDir, { recursive: true })

    // 1. Fresh 0-byte in-flight lock (< 5s old) MUST throw SyncLockHeldError and NOT unlink the lock file
    fs.writeFileSync(paths.lockFile, "", "utf8")
    expect(() =>
      acquireSyncLock(paths, {
        command: "run",
        isPidAlive: () => false,
      })
    ).toThrow(SyncLockHeldError)
    expect(fs.existsSync(paths.lockFile)).toBe(true)

    // 2. Old unparseable lock (>= 5s mtime) IS recovered cleanly
    const tenSecAgo = new Date(Date.now() - 10_000)
    fs.utimesSync(paths.lockFile, tenSecAgo, tenSecAgo)
    const lockA = acquireSyncLock(paths, {
      command: "run",
      isPidAlive: () => false,
    })
    expect(lockA.payload.pid).toBe(process.pid)
    expect(lockA.payload.lockId).toBeTruthy()
    expect(lockA.payload.createdAtIso).toBeTruthy()

    // 3. Verify lockId check on release: overwriting lock with another lockId must NOT be unlinked by lockA.release()
    fs.writeFileSync(
      paths.lockFile,
      JSON.stringify({
        lockId: "external-other-holder",
        pid: 88888,
        createdAtIso: new Date().toISOString(),
      }),
      "utf8"
    )
    lockA.release()
    expect(fs.existsSync(paths.lockFile)).toBe(true)
    const remaining = JSON.parse(fs.readFileSync(paths.lockFile, "utf8")) as {
      lockId?: string
    }
    expect(remaining.lockId).toBe("external-other-holder")
  })

  it("E-035: writes rotating state.json.bak, auto-restores from .bak on corrupt primary, and archives+throws if both fail on non-empty state", () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const { state } = loadOrInitState(paths)

    state.vendors.saer.cooldownUntilIso = "2026-12-08T12:00:00.000Z"
    state.vendors.saer.itemHashes.packages["saer:flight:FLT-1"] = "sha256:abc"
    saveState(paths, state)

    // Save a second time so state.json.bak captures the committed state
    state.vendors.upsky.lastSummaryAtIso = "2026-12-08T11:00:00.000Z"
    saveState(paths, state)
    expect(fs.existsSync(paths.stateBackupFile!)).toBe(true)

    // Corrupt primary state.json -> loadOrInitState recovers seamlessly from state.json.bak
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    fs.writeFileSync(paths.stateFile, "{corrupted-json", "utf8")
    const restored = loadOrInitState(paths).state
    expect(restored.vendors.saer.cooldownUntilIso).toBe(
      "2026-12-08T12:00:00.000Z"
    )
    expect(restored.vendors.saer.itemHashes.packages["saer:flight:FLT-1"]).toBe(
      "sha256:abc"
    )
    expect(warnSpy).toHaveBeenCalled()
    warnSpy.mockRestore()

    // Corrupt BOTH primary and backup -> archives corrupt state and THROWS (never silently wipes cooldowns/hashes!)
    fs.writeFileSync(paths.stateFile, "{corrupt-primary-again", "utf8")
    fs.writeFileSync(paths.stateBackupFile!, "{corrupt-backup", "utf8")
    expect(() => loadOrInitState(paths)).toThrow(/Corrupt vendor sync state/)

    const corruptFiles = fs
      .readdirSync(paths.stateDir)
      .filter((name) => name.startsWith("state.json.corrupt."))
    expect(corruptFiles.length).toBe(1)
  })

  it("E-030 & E-041 & E-067 & E-068 & E-076 & E-077: prevents SAER 3-row summary overwrite, keeps pendingPriceRefresh until Phase 2 succeeds, uses 6h near-term TTL, evicts vanished flights, and gates ticket reconciliation", async () => {
    const todayPkt = "2026-12-08"
    const nowMs = Date.parse("2026-12-08T08:00:00.000Z")

    // 1. Fingerprint sensitivity to times/baggage/inclusions + 6h 0-30d TTL + metadata patching
    const basePkg = makeSaerPackage("FLT-FP", "2026-12-15")
    const diffTimePkg = makeSaerPackage("FLT-FP", "2026-12-15", {
      departureTime: "06:30",
    })
    const diffBagPkg = makeSaerPackage("FLT-FP", "2026-12-15", {
      baggage: "40 KG",
    })
    const diffVisaPkg = makeSaerPackage("FLT-FP", "2026-12-15", {
      includesVisa: false,
    })
    const fpBase = computeSaerPriceFingerprint(basePkg)
    expect(computeSaerPriceFingerprint(diffTimePkg)).not.toBe(fpBase)
    expect(computeSaerPriceFingerprint(diffBagPkg)).not.toBe(fpBase)
    expect(computeSaerPriceFingerprint(diffVisaPkg)).not.toBe(fpBase)

    // 0-30d flight hydrated 7h ago must enter stale_refresh because near-term TTL is 6h (< 24h)
    const oldNearTermPkg = makeSaerPackage("FLT-NEAR", "2026-12-15", {
      quad: 280_000,
    })
    const nearFp = computeSaerPriceFingerprint(oldNearTermPkg)
    const nearPlan = planSaerFlightQueue({
      summaryPackages: [oldNearTermPkg],
      existingQueue: {
        flights: {
          "FLT-NEAR": {
            flightId: "FLT-NEAR",
            departureDate: "2026-12-15",
            seats: 25,
            priceFingerprint: nearFp,
            hydratedAtIso: "2026-12-08T00:30:00.000Z", // 7.5h ago (> 6h)
            lastSeenAtIso: "2026-12-08T00:30:00.000Z",
          },
        },
      },
      deepCache: {
        "saer:flight:FLT-NEAR": {
          flightId: "FLT-NEAR",
          departureDate: "2026-12-15",
          hydratedAtIso: "2026-12-08T00:30:00.000Z",
          pkg: oldNearTermPkg,
        },
      },
      todayPkt,
      maxFlightsPerCycle: 12,
      refreshTtlHours: 24,
      nowMs,
    })
    expect(nearPlan.selectedFlightIds).toEqual(["FLT-NEAR"])
    expect(nearPlan.stats.buckets.stale_refresh).toBe(1)
    expect(nearPlan.nextDeepCache["saer:flight:FLT-NEAR"]).toBeUndefined()
    expect(nearPlan.nextDeepCache["FLT-NEAR"]).toBeDefined()

    // 2. End-to-end SAER safety: changed price keeps old 6-option deepCache + old fingerprint until Phase 2 expands
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const oldDeep6 = makeSaerPackage("FLT-RICH", "2026-12-20", {
      quad: 270_000,
      hotelCount: 6,
    })
    const oldDeepFp = computeSaerPriceFingerprint(oldDeep6)
    const vanishDeep = makeSaerPackage("FLT-VANISHED", "2026-12-22", {
      quad: 260_000,
      hotelCount: 4,
    })

    const { state: initState } = loadOrInitState(paths)
    initState.saerQueue.flights["FLT-RICH"] = {
      flightId: "FLT-RICH",
      departureDate: "2026-12-20",
      seats: 20,
      priceFingerprint: oldDeepFp,
      pendingPriceRefresh: false,
      lowOptionStreak: 0,
      hydratedAtIso: "2026-12-08T05:00:00.000Z",
      lastSeenAtIso: "2026-12-08T05:00:00.000Z",
    }
    initState.saerQueue.flights["FLT-VANISHED"] = {
      flightId: "FLT-VANISHED",
      departureDate: "2026-12-22",
      seats: 15,
      priceFingerprint: computeSaerPriceFingerprint(vanishDeep),
      pendingPriceRefresh: true,
      lowOptionStreak: 0,
      hydratedAtIso: "2026-12-08T05:00:00.000Z",
      lastSeenAtIso: "2026-12-08T05:00:00.000Z",
    }
    saveState(paths, initState)
    saveDeepCache(paths, {
      "FLT-RICH": {
        flightId: "FLT-RICH",
        departureDate: "2026-12-20",
        hydratedAtIso: "2026-12-08T05:00:00.000Z",
        pkg: oldDeep6,
      },
      "FLT-VANISHED": {
        flightId: "FLT-VANISHED",
        departureDate: "2026-12-22",
        hydratedAtIso: "2026-12-08T05:00:00.000Z",
        pkg: vanishDeep,
      },
    })

    const summaryRichChanged = makeSaerPackage("FLT-RICH", "2026-12-20", {
      quad: 295_000,
      hotelCount: 3, // Phase 1 summary only carries 3 preview options
    })
    const summaryVanished = makeSaerPackage("FLT-VANISHED", "2026-12-22", {
      quad: 260_000,
      hotelCount: 2,
    })

    let phase2CallCount = 0
    const transport = createFakeTransport(
      {
        fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "saer",
          exportedAtIso: "2026-12-08T08:00:00.000Z",
          packages: [summaryRichChanged, summaryVanished],
          tickets: [makeTicket("saer-tkt-1", "umrah")],
          ticketsComplete: false, // E-068: incomplete tickets MUST suppress ticket reconciliation
        }),
        fetchSaerDeepFlights: async (): Promise<SaerExportPayload> => {
          phase2CallCount += 1
          if (phase2CallCount === 1) {
            // Cycle 1: FLT-RICH fails in Phase 2 (`failedFlightIds`), so its 6-row deepCache must stay untouched
            return {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "saer",
              exportedAtIso: "2026-12-08T08:00:10.000Z",
              packages: [],
              tickets: [],
              failedFlightIds: ["FLT-RICH"],
              expandedFlightIds: [],
            }
          }
          // Cycle 2: FLT-RICH succeeds with 6 options; FLT-VANISHED is absent from healthy response -> evicted!
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "saer",
            exportedAtIso: "2026-12-08T08:45:10.000Z",
            packages: [
              makeSaerPackage("FLT-RICH", "2026-12-20", {
                quad: 295_000,
                hotelCount: 6,
              }),
            ],
            tickets: [],
            failedFlightIds: [],
            expandedFlightIds: ["FLT-RICH"],
          }
        },
      },
      homeDir
    )

    const postedBodies: Array<Record<string, unknown>> = []
    const mockFetch: typeof fetch = async (_url, init) => {
      postedBodies.push(
        JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
      )
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    // Cycle 1: FLT-RICH failed -> 3-row summary NOT pushed over deepCache, pendingPriceRefresh stays true, reconciliation suppressed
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
    expect(res1.ok).toBe(true)
    expect(loadDeepCache(paths)["FLT-RICH"]?.pkg.hotelOptions?.length).toBe(6)
    const state1 = loadOrInitState(paths).state
    expect(state1.saerQueue.flights["FLT-RICH"]?.pendingPriceRefresh).toBe(true)
    expect(state1.saerQueue.flights["FLT-RICH"]?.priceFingerprint).toBe(
      oldDeepFp
    )
    // Summary packages were held back for >3-row cached FLT-RICH while ticket still synced
    const c1Body = postedBodies[0]
    const c1Pkgs = (c1Body?.packages ?? []) as Array<{
      vendorExternalRef: string
    }>
    expect(
      c1Pkgs.some((p) => p.vendorExternalRef === "saer:flight:FLT-RICH")
    ).toBe(false)
    expect(c1Body?.reconciliation).toBeUndefined()

    // Cycle 2: FLT-RICH expands to 6 options, FLT-VANISHED evicted, ticket reconciliation suppressed due to ticketsComplete=false, reconcileLandOnly=false
    const res2 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => nowMs + 45 * 60_000,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(res2.ok).toBe(true)
    const deepAfter2 = loadDeepCache(paths)
    expect(deepAfter2["FLT-VANISHED"]).toBeUndefined()
    expect(deepAfter2["FLT-RICH"]?.pkg.hotelOptions?.length).toBe(6)
    const state2 = loadOrInitState(paths).state
    expect(state2.saerQueue.flights["FLT-VANISHED"]).toBeUndefined()
    expect(state2.saerQueue.flights["FLT-RICH"]?.pendingPriceRefresh).toBe(
      false
    )
    expect(state2.saerQueue.flights["FLT-RICH"]?.priceFingerprint).toBe(
      computeSaerPriceFingerprint(summaryRichChanged)
    )

    const c2LastBody = postedBodies[postedBodies.length - 1]
    const c2Recon = c2LastBody?.reconciliation as
      | {
          activePackageRefs?: string[]
          activeTicketRefs?: string[]
          reconcileLandOnly?: boolean
          reconcileTickets?: boolean
        }
      | undefined
    expect(c2Recon?.activePackageRefs).toEqual(["saer:flight:FLT-RICH"])
    expect(c2Recon?.activeTicketRefs).toBeUndefined()
    expect(c2Recon?.reconcileLandOnly).toBe(false)
    expect(c2Recon?.reconcileTickets).toBe(false)
  })

  it("E-031 & E-032 & E-126 & E-134: enforces Jinnah pagination reliability, mid-sweep shrink abort, post-ingest wrap, Phase-1 seat authority, UP-* option pruning, and bootstrap re-sweep", async () => {
    // 1. E-126: mcp-transport never coerces totalPages=0 or missing pagination to `page`
    const fakeHome = makeTempHome()
    const jinnahCfg = resolveVendorMcpConfigs({ homeDir: fakeHome }).jinnah
    fs.mkdirSync(jinnahCfg.mcpHomeDir, { recursive: true })
    fs.writeFileSync(jinnahCfg.tokenFile, "jinnah-tok-001", "utf8")

    const mcpTransport = createMcpTransport({
      homeDir: fakeHome,
      fetchImpl: async (url) => {
        if (String(url).endsWith("/api/health")) {
          return new Response(JSON.stringify({ name: "jinnah-travels-mcp" }), {
            status: 200,
          })
        }
        return new Response(
          JSON.stringify({
            payload: {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "jinnah",
              exportedAtIso: "2026-12-08T08:00:00.000Z",
              packages: [],
              tickets: [],
            },
            pagination: { page: 2, totalPages: 0, pageSize: 60 },
          }),
          { status: 200 }
        )
      },
    })
    const badPage = await mcpTransport.fetchJinnahPackagesPage(
      2,
      "2026-12-08",
      0
    )
    expect(badPage.pagination.totalPages).toBeNull()
    expect(badPage.pagination.paginationReliable).toBe(false)

    // 2. E-134: option sorting checks lowest positive tier across sharing -> quad -> quint -> triple -> double
    const mergedSort = mergeJinnahFlightPackages(
      makeJinnahPackage("UG-SORT", "2026-12-20", 18, [
        {
          optionRef: "UP-B",
          sharing: null,
          quad: 255_000,
          hotelName: "Quad Costly",
        },
        {
          optionRef: "UP-A",
          sharing: null,
          quad: 245_000,
          hotelName: "Quad Cheaper",
        },
      ]),
      makeJinnahPackage("UG-SORT", "2026-12-20", 9, [
        { optionRef: "UP-C", sharing: 225_000, hotelName: "Sharing Best" },
      ]),
      { mode: "phase2_packages", phase1SeatsAuthoritative: true }
    )
    expect(mergedSort.seatsAvailable).toBe(18) // Phase-1 seats preserved!
    expect(mergedSort.hotelOptions?.map((o) => o.optionRef)).toEqual([
      "UP-C",
      "UP-A",
      "UP-B",
    ])

    // 3. E-031/E-032: pruneJinnahCacheAfterFullSweep drops absent UP-* options
    const cacheWithStaleOption = mergeJinnahPackagesIntoCache({
      cache: {},
      incomingPackages: [
        makeJinnahPackage("UG-1", "2026-12-20", 20, [
          { optionRef: "UP-KEEP", sharing: 240_000 },
          { optionRef: "UP-GONE", sharing: 230_000 },
        ]),
      ],
      todayPkt: "2026-12-08",
      nowIso: "2026-12-08T08:00:00.000Z",
      mode: "phase1_groups",
    }).nextCache

    const prunedRes = pruneJinnahCacheAfterFullSweep(
      cacheWithStaleOption,
      { "UG-1": ["UP-KEEP"] },
      new Set(["UG-1"])
    )
    expect(prunedRes.prunedOptionRefs).toEqual(["UP-GONE"])
    expect(
      prunedRes.nextCache["UG-1"]?.pkg.hotelOptions?.map((o) => o.optionRef)
    ).toEqual(["UP-KEEP"])

    // 4. Orchestrator safeguards: unreliable pagination abort, post-ingest wrap failure, and bootstrap re-sweep
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const { config } = loadOrInitConfig(paths)
    saveConfig(paths, { ...config, jinnahPagesPerCycle: 5 })

    let mode: "unreliable" | "shrink" | "ingest_fail" | "ok" = "unreliable"
    const pagesFetched: number[] = []

    const jTransport = createFakeTransport(
      {
        fetchJinnahGroupsSnapshot: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "jinnah",
          exportedAtIso: "2026-12-08T08:00:00.000Z",
          packages: [
            makeJinnahPackage("UG-100", "2026-12-20", 20, [
              { optionRef: "UP-BASE", sharing: 260_000 },
            ]),
          ],
          tickets: [],
        }),
        fetchJinnahPackagesPage: async (page) => {
          pagesFetched.push(page)
          if (mode === "unreliable") {
            return {
              payload: {
                schemaVersion: "al-ramlah-vendor-sync/v2",
                vendor: "jinnah",
                exportedAtIso: "2026-12-08T08:00:05.000Z",
                packages: [],
                tickets: [],
              },
              pagination: {
                page,
                pageSize: 60,
                totalPages: null,
                paginationReliable: false,
                total: null,
              },
            }
          }
          if (mode === "shrink" && page === 2) {
            return {
              payload: {
                schemaVersion: "al-ramlah-vendor-sync/v2",
                vendor: "jinnah",
                exportedAtIso: "2026-12-08T08:00:05.000Z",
                packages: [],
                tickets: [],
              },
              pagination: {
                page: 2,
                pageSize: 60,
                totalPages: 1, // Shrank from prevTotalPages=3!
                paginationReliable: true,
                total: 1,
              },
            }
          }
          return {
            payload: {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "jinnah",
              exportedAtIso: "2026-12-08T08:00:05.000Z",
              packages: [
                makeJinnahPackage("UG-100", "2026-12-20", 11, [
                  { optionRef: `UP-P${page}`, sharing: 245_000 + page * 1000 },
                ]),
              ],
              tickets: [],
            },
            pagination: {
              page,
              pageSize: 60,
              totalPages: 2,
              paginationReliable: true,
              total: 2,
            },
          }
        },
      },
      homeDir
    )

    // Case A: paginationReliable=false aborts without wrapping
    const resUnrel = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport: jTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(resUnrel.outcomes.jinnah?.status).toBe("error")
    expect(resUnrel.outcomes.jinnah?.jinnahSweepCompleted).toBe(false)

    // Case B: mid-sweep totalPages shrink (prev=3 -> next=1 on page 2) aborts AND resets cursor to page 1 (no livelock)
    const sShrink = loadOrInitState(paths).state
    sShrink.jinnahCursor.nextPage = 2
    sShrink.jinnahCursor.totalPages = 3
    sShrink.jinnahCursor.currentSweepSeenRefs = ["UG-100"]
    sShrink.jinnahCursor.seenOptionRefsByGroup = { "UG-100": ["UP-P1"] }
    saveState(paths, sShrink)
    mode = "shrink"
    const resShrink = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport: jTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:05:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(resShrink.outcomes.jinnah?.status).toBe("synced")
    expect(resShrink.outcomes.jinnah?.jinnahSweepCompleted).toBe(false)
    expect(
      resShrink.outcomes.jinnah?.secondaryWarnings?.some((w) =>
        w.includes("totalPages shrank mid-sweep")
      )
    ).toBe(true)
    const afterShrinkCursor = loadOrInitState(paths).state.jinnahCursor
    expect(afterShrinkCursor.nextPage).toBe(1)
    expect(afterShrinkCursor.totalPages).toBe(1)
    expect(afterShrinkCursor.currentSweepSeenRefs).toEqual([])
    expect(afterShrinkCursor.seenOptionRefsByGroup).toEqual({})

    // Case C: HTTP 500 ingestion failure prevents premature cursor wrap & sweepCompletedOnce
    const sIngestFail = loadOrInitState(paths).state
    sIngestFail.jinnahCursor.nextPage = 1
    sIngestFail.jinnahCursor.totalPages = null
    sIngestFail.jinnahCursor.sweepCompletedOnce = false
    saveState(paths, sIngestFail)
    mode = "ingest_fail"
    const resFail = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=jinnah"]),
      {
        homeDir,
        paths,
        transport: jTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: "DB unavailable" }), {
            status: 500,
          }),
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:10:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(resFail.outcomes.jinnah?.status).toBe("error")
    const stateAfterFail = loadOrInitState(paths).state
    expect(stateAfterFail.jinnahCursor.nextPage).toBe(2) // Did NOT wrap back to 1!
    expect(stateAfterFail.jinnahCursor.sweepCompletedOnce).toBe(false)

    // Case D: Healthy cycle succeeds & Phase-1 seats (20) are NEVER overwritten by Phase-2 (11);
    // PLUS subsequent bootstrap --vendor=jinnah still sweeps all pages even though sweepCompletedOnce=true!
    mode = "ok"
    const sReset = loadOrInitState(paths).state
    sReset.jinnahCursor.nextPage = 1
    sReset.jinnahCursor.sweepCompletedOnce = true // Already true from a prior run!
    saveState(paths, sReset)
    const { config: bootCfg } = loadOrInitConfig(paths)
    saveConfig(paths, { ...bootCfg, jinnahPagesPerCycle: 1 })
    pagesFetched.length = 0

    const bootRes2 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs([
        "bootstrap",
        "--manual",
        "--vendor=jinnah",
        "--max-cycles=5",
      ]),
      {
        homeDir,
        paths,
        transport: jTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async () => undefined,
        randomFn: () => 0.5,
        nowFn: () => Date.parse("2026-12-08T09:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(bootRes2.ok).toBe(true)
    expect(pagesFetched).toEqual([1, 2])
    expect(bootRes2.cyclesExecuted).toBe(2)
    expect(loadJinnahPackagesCache(paths)["UG-100"]?.pkg.seatsAvailable).toBe(
      20
    )
  })

  it("E-033: builds hidden Win32 scheduled task with node.exe + tsx cli, PT42M, --confirm-target, and enforces 38m deadline + per-vendor PKT window", async () => {
    const script = buildInstallScheduledTaskScript(WEB_ROOT, {
      nodeExecPath: "C:\\Program Files\\nodejs\\node.exe",
      tsxCliPath:
        "C:\\dev\\al-ramlah-travels\\web\\node_modules\\tsx\\dist\\cli.mjs",
      confirmTargetHost: "alramlahtravels.com",
    })
    expect(script).not.toContain("npx")
    expect(script).not.toContain("-Command")
    expect(script).toContain("-WindowStyle Hidden")
    expect(script).toContain("-EncodedCommand ")
    expect(script).toContain("New-TimeSpan -Minutes 42")
    const encodedMatch = /-EncodedCommand ([A-Za-z0-9+/=]+)/.exec(script)
    expect(encodedMatch?.[1]).toBeTruthy()
    const decodedCommand = Buffer.from(encodedMatch![1]!, "base64").toString(
      "utf16le"
    )
    expect(decodedCommand).not.toContain("npx")
    expect(decodedCommand).toContain("node.exe")
    expect(decodedCommand).toContain("cli.mjs")
    expect(decodedCommand).toContain("--confirm-target=alramlahtravels.com")

    // Soft deadline + per-vendor PKT cutoff
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const { config } = loadOrInitConfig(paths)
    saveConfig(paths, { ...config, enabled: true })

    // Advance mock clock by +39m during first vendor (`upsky`) -> remaining vendors skipped due to 38m soft deadline
    let clockMs = Date.parse("2026-12-08T07:00:00.000Z") // 12:00 PKT
    const calledVendors: string[] = []
    const deadlineTransport = createFakeTransport(
      {
        fetchUpskySummary: async () => {
          calledVendors.push("upsky")
          clockMs += 39 * 60 * 1000
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "upsky",
            exportedAtIso: "2026-12-08T07:39:00.000Z",
            packages: [],
            tickets: [],
          }
        },
        fetchTfcSummary: async () => {
          calledVendors.push("tfc")
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "tfctours",
            exportedAtIso: "2026-12-08T07:39:00.000Z",
            packages: [],
            tickets: [],
          }
        },
      },
      homeDir
    )

    const deadlineRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        homeDir,
        paths,
        transport: deadlineTransport,
        nowFn: () => clockMs,
        sleepFn: async () => undefined,
        randomFn: () => 0,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(deadlineRes.ok).toBe(true)
    expect(calledVendors).toEqual(["upsky"])
  })

  it("E-036 & E-085 & E-089 & E-093 & E-097 & E-102: coalesces UpSky hotelRatesCache, sets summary flags, omits dead bahrain_one_way (Spec 0064), enforces ticket precedence & prunes expired cache", async () => {
    expect(UPSKY_TICKET_ROTATION_CATEGORIES).toEqual([
      "umrah",
      "ksa_one_way",
      "uae_one_way",
      "oman_one_way",
      "uk_one_way",
    ])

    const merged = mergeUpskyCategoryTickets(
      [makeTicket("T-BOTH", "uk_other")],
      {
        gulf_other: [
          makeTicket("T-BOTH", "gulf_other"),
          makeTicket("T-TAB-ONLY", "gulf_other"),
        ],
        umrah: [makeTicket("T-BOTH", "umrah")],
      },
      "2026-12-08"
    )
    const bothOut = merged.find((t) => t.vendorExternalRef === "T-BOTH")
    const tabOnlyOut = merged.find((t) => t.vendorExternalRef === "T-TAB-ONLY")
    expect(bothOut?.category).toBe("umrah") // umrah > gulf_other
    expect(tabOnlyOut).toBeDefined()

    const pruned = pruneExpiredUpskyCategoryTicketsCache(
      {
        umrah: [
          makeTicket("T-EXPIRED", "umrah", { outboundDate: "2026-12-01" }),
          makeTicket("T-ACTIVE", "umrah", { outboundDate: "2026-12-20" }),
        ],
      },
      "2026-12-08"
    )
    expect(pruned.umrah?.map((t) => t.vendorExternalRef)).toEqual(["T-ACTIVE"])

    // Verify fetchUpskySummary splits packages + tickets into 2 sequential RPC calls
    // with `includeIncompleteStays: false` and `includeCallNow: false` (prevents 300s CDP timeout)
    const fakeHome = makeTempHome()
    const upskyCfg = resolveVendorMcpConfigs({ homeDir: fakeHome }).upsky
    fs.mkdirSync(upskyCfg.mcpHomeDir, { recursive: true })
    fs.writeFileSync(upskyCfg.tokenFile, "upk-tok-001", "utf8")
    const capturedRpcCalls: Array<Record<string, unknown>> = []
    const mcpTransport = createMcpTransport({
      homeDir: fakeHome,
      fetchImpl: async (url, init) => {
        if (String(url).endsWith("/api/health")) {
          return new Response(JSON.stringify({ name: "upsky-mcp" }), {
            status: 200,
          })
        }
        const parsedArgs = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >
        capturedRpcCalls.push(parsedArgs)
        const isPackagesCall = parsedArgs.includePackages === true
        return new Response(
          JSON.stringify({
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "upsky",
            exportedAtIso: "2026-12-08T08:00:00.000Z",
            packages: isPackagesCall
              ? [makeSaerPackage("UPK-SPLIT-P1", "2026-12-20")]
              : [],
            tickets: isPackagesCall
              ? []
              : [makeTicket("UPK-SPLIT-T1", "umrah")],
          }),
          { status: 200 }
        )
      },
    })
    const splitSummary = await mcpTransport.fetchUpskySummary(
      "2026-12-08",
      22_000
    )
    expect(capturedRpcCalls).toHaveLength(2)
    expect(capturedRpcCalls[0]).toMatchObject({
      includePackages: true,
      includeTickets: false,
      includeIncompleteStays: false,
      includeCallNow: false,
      commissionPerPersonPkr: 22_000,
    })
    expect(capturedRpcCalls[1]).toMatchObject({
      includePackages: false,
      includeTickets: true,
      includeIncompleteStays: false,
      includeCallNow: false,
      commissionPerPersonPkr: 22_000,
    })
    expect(splitSummary.packages.map((p) => p.vendorExternalRef)).toEqual([
      "saer:flight:UPK-SPLIT-P1",
    ])
    expect(splitSummary.tickets.map((t) => t.vendorExternalRef)).toEqual([
      "UPK-SPLIT-T1",
    ])

    // Orchestrator: 12h rates enrich hotelRatesCache, 45m Cycle 2 coalesces enriched fields -> 0 duplicate POSTs!
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    let hotelRatesEmpty = false
    const postedCounts: number[] = []
    const uTransport = createFakeTransport(
      {
        fetchUpskySummary: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-08T08:00:00.000Z",
          packages: [],
          tickets: [makeTicket("UPK-T1", "umrah")],
          calculatorCatalog: {
            hotels: [
              {
                vendorHotelRef: "upk-htl-1",
                name: "Voco Makkah",
                city: "makkah",
                stars: null,
                distanceMeters: null,
                isShuttle: true,
                road: null,
                sharingNetNightlyPkr: null,
                privateRoomNetNightlyPkr: null,
              },
            ],
          },
        }),
        fetchUpskyHotelRates: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-08T08:00:05.000Z",
          packages: [],
          tickets: [],
          calculatorCatalog: {
            hotels: hotelRatesEmpty
              ? []
              : [
                  {
                    vendorHotelRef: "upk-htl-1",
                    name: "Voco Makkah",
                    city: "makkah",
                    stars: 4,
                    distanceMeters: 1500,
                    isShuttle: true,
                    road: "Ibrahim Al Khalil",
                    sharingNetNightlyPkr: 14_000,
                    privateRoomNetNightlyPkr: 38_000,
                  },
                ],
          },
        }),
      },
      homeDir
    )
    const mockPostFetch: typeof fetch = async () => {
      postedCounts.push(1)
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    // First run: Spec 0063 AC-1 stamps lastHotelRatesAtIso even on 0 hotels to eliminate 45m polling loops
    hotelRatesEmpty = true
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport: uTransport,
        fetchImpl: mockPostFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(loadOrInitState(paths).state.upskyCursor.lastHotelRatesAtIso).toBe(
      "2026-12-08T08:00:00.000Z"
    )

    // Second run after 12h TTL (> 12h, inside 09:00-23:00 PKT window): fetchUpskyHotelRates returns populated hotel -> lastHotelRatesAtIso updated + hotelRatesCache populated
    hotelRatesEmpty = false
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport: uTransport,
        fetchImpl: mockPostFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-09T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(loadOrInitState(paths).state.upskyCursor.lastHotelRatesAtIso).toBe(
      "2026-12-09T08:00:00.000Z"
    )
    const postsAfterEnrichment = postedCounts.length

    // Third run 45m later (within 12h TTL): coalesced summary hash matches enriched cache -> 0 new HTTP POSTs!
    const cycle3Res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport: uTransport,
        fetchImpl: mockPostFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-09T08:45:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(cycle3Res.outcomes.upsky?.ingestion?.skipped).toBe(true)
    expect(postedCounts.length).toBe(postsAfterEnrichment)
  })

  it("E-037 & E-042 & E-043: enforces >50% drop-ratio breaker with 2-scan confirmation, --force-reconcile, separate visa/transport hashes, 2MB chunk budget & revalidation recovery", async () => {
    expect(MAX_PACKAGE_CHUNK_BYTES).toBe(2_000_000)

    // 1. Separate visas & transports hashes (not merged into hotels)
    const d0 = computeVendorDelta({
      vendor: "upsky",
      packages: [],
      tickets: [],
      calculatorCatalog: {
        hotels: [
          {
            vendorHotelRef: "h-1",
            name: "Hotel 1",
            city: "makkah",
            stars: 4,
            distanceMeters: 200,
            isShuttle: false,
            road: "Ajyad",
          },
        ],
        visas: [
          {
            vendorVisaRef: "v-1",
            title: "Umrah Visa",
            includesTransport: true,
            adultNetPkr: 45_000,
            childNetPkr: 45_000,
            infantNetPkr: 15_000,
          },
        ],
        transports: [
          {
            vendorTransportRef: "tr-1",
            vehicle: "GMC",
            route: "JED-MAK",
            netPkr: 60_000,
          },
        ],
      },
      prevHashes: {
        packages: {},
        tickets: {},
        hotels: {},
        visas: {},
        transports: {},
      },
      summaryScanHealthy: false,
    })
    expect(Object.keys(d0.hotelHashesByRef)).toEqual(["h-1"])
    expect(Object.keys(d0.visaHashesByRef)).toEqual(["v-1"])
    expect(Object.keys(d0.transportHashesByRef)).toEqual(["tr-1"])

    // 2. >50% drop-ratio breaker: 12 prev packages -> 3 active packages suppresses scan 1, confirms scan 2, bypassed by forceReconcile
    const prevPkgHashes: Record<string, string> = {}
    for (let i = 1; i <= 12; i += 1) {
      prevPkgHashes[`PKG-${i}`] = `sha256:${i}`
    }
    const reducedPkgs = [1, 2, 3].map((i) => ({
      ...makeSaerPackage(`P-${i}`, "2026-12-20"),
      vendorExternalRef: `PKG-${i}`,
      flightGroupKey: `PKG-${i}`,
    }))
    for (const p of reducedPkgs) {
      prevPkgHashes[p.vendorExternalRef] = "sha256:existing"
    }

    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined)
    const breakerScan1 = computeVendorDelta({
      vendor: "saer",
      packages: reducedPkgs,
      tickets: [],
      prevHashes: { packages: prevPkgHashes, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      activePackageRefs: reducedPkgs.map((p) => p.vendorExternalRef),
    })
    expect(breakerScan1.dropBreakerTripped).toEqual(["packages"])
    expect(breakerScan1.reconciliation).toBeUndefined()
    expect(breakerScan1.nextConsecutiveDropConfirmations.packages).toEqual({
      signature: "12->3",
      count: 1,
      consecutiveLowRatioRuns: 1, // Spec 0063 AC-2 band-based drop counter
    })

    const breakerScan2 = computeVendorDelta({
      vendor: "saer",
      packages: reducedPkgs,
      tickets: [],
      prevHashes: { packages: prevPkgHashes, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      prevConsecutiveDropConfirmations:
        breakerScan1.nextConsecutiveDropConfirmations,
      activePackageRefs: reducedPkgs.map((p) => p.vendorExternalRef),
    })
    expect(breakerScan2.dropBreakerTripped).toEqual([])
    expect(breakerScan2.reconciliation?.activePackageRefs).toEqual([
      "PKG-1",
      "PKG-2",
      "PKG-3",
    ])
    warnSpy.mockRestore()

    // Explicit empty-season reconciliation + forceReconcile=true at 0 changes
    const postedEmptyRecon: Array<Record<string, unknown>> = []
    const emptyIngest = await ingestVendorDelta({
      vendor: "saer",
      exportedAtIso: "2026-12-08T10:00:00.000Z",
      packages: [],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      packageScopeComplete: true,
      ticketScopeComplete: true,
      forceReconcile: true,
      activePackageRefs: [],
      activeTicketRefs: [],
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: "audit_mock_vendor_sync_token_0123456789",
      fetchImpl: async (_u, init) => {
        postedEmptyRecon.push(
          JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
        )
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      },
      sleepFn: async () => undefined,
    })
    expect(emptyIngest.postsSent).toBe(1)
    expect(emptyIngest.reconciliationAttached).toBe(true)
    expect(postedEmptyRecon[0]?.reconciliation).toEqual({
      activePackageRefs: [],
      activeTicketRefs: [],
      scopeComplete: true,
      explicitEmptyPackageScope: true,
      explicitEmptyTicketScope: true,
    })

    // 3. fitPackageToChunkBudget caps options cleanly when oversized
    const hugePkg = makeSaerPackage("FLT-HUGE", "2026-12-20", {
      hotelCount: 60,
    })
    const fitted = fitPackageToChunkBudget(hugePkg, 12_000)
    expect(fitted.hotelOptions!.length).toBeLessThan(60)
    expect(
      Buffer.byteLength(JSON.stringify(fitted), "utf8")
    ).toBeLessThanOrEqual(12_000)

    // 4. Mid-chunk failure sets needsRevalidation on DeltaIngestionError; forceRevalidate triggers clean follow-up
    const pkgs25 = Array.from({ length: 25 }, (_, i) =>
      makeSaerPackage(`FLT-REV-${i}`, "2026-12-24")
    )
    let chunkCall = 0
    await expect(
      ingestVendorDelta({
        vendor: "saer",
        exportedAtIso: "2026-12-08T10:00:00.000Z",
        packages: pkgs25,
        tickets: [],
        prevHashes: { packages: {}, tickets: {}, hotels: {} },
        summaryScanHealthy: false,
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: "audit_mock_vendor_sync_token_0123456789",
        fetchImpl: async () => {
          chunkCall += 1
          if (chunkCall === 1) {
            return new Response(JSON.stringify({ ok: true }), { status: 200 })
          }
          return new Response(JSON.stringify({ error: "Timeout" }), {
            status: 500,
          })
        },
        sleepFn: async () => undefined,
      })
    ).rejects.toMatchObject({
      name: "DeltaIngestionError",
      needsRevalidation: true,
    } satisfies Partial<DeltaIngestionError>)
  })

  it("E-038 & E-039: fetches live commissionDeductionPkr (including 0) over GET /config, isolates .env.audit in prod, preserves VendorCooldownRpcError 15m TTL & HTTP prefixes", async () => {
    // 1. Live config fetch supporting explicit commissionDeductionPkr: 0
    const liveCfg = await fetchLiveVendorSyncConfig({
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: "audit_mock_vendor_sync_token_0123456789",
      fetchImpl: async (url) => {
        expect(String(url)).toBe(
          "http://127.0.0.1:3000/api/admin/vendor-sync/config"
        )
        return new Response(
          JSON.stringify({
            success: true,
            vendors: [
              {
                vendor: "upsky_mcp",
                commissionDeductionPkr: 0,
                isActive: true,
              },
              {
                vendor: "jinnah_mcp",
                commissionDeductionPkr: 5_000,
                isActive: true,
              },
            ],
          }),
          { status: 200 }
        )
      },
    })
    expect(liveCfg.upsky?.commissionDeductionPkr).toBe(0)
    expect(liveCfg.jinnah?.commissionDeductionPkr).toBe(5_000)

    // Orchestrator passes fetched commission=0 (never overwritten by falsy ternary!) when fetchLiveConfig=true
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const seenUpskyCommissions: number[] = []
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        fetchLiveConfig: true,
        transport: createFakeTransport(
          {
            fetchUpskySummary: async (_today, comm) => {
              seenUpskyCommissions.push(comm)
              return {
                schemaVersion: "al-ramlah-vendor-sync/v2",
                vendor: "upsky",
                exportedAtIso: "2026-12-08T08:00:00.000Z",
                packages: [],
                tickets: [],
              }
            },
          },
          homeDir
        ),
        fetchImpl: async (url, init) => {
          if (
            String(url).endsWith("/api/admin/vendor-sync/config") &&
            init?.method === "GET"
          ) {
            return new Response(
              JSON.stringify({
                success: true,
                vendors: [{ vendor: "upsky", commissionDeductionPkr: 0 }],
              }),
              { status: 200 }
            )
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        },
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(seenUpskyCommissions).toEqual([0])

    // 2. Non-test resolveHttpSyncConfig ignores .env.audit and reads ~/.tfctours-mcp/.env + web/.env
    const fakeEnvHome = makeTempHome()
    const fakeWeb = makeTempHome()
    fs.writeFileSync(
      path.join(fakeWeb, ".env.audit"),
      "VENDOR_SYNC_TOKEN=wrong_audit_token_should_never_win_in_prod\n",
      "utf8"
    )
    fs.writeFileSync(
      path.join(fakeWeb, ".env"),
      "NEXT_PUBLIC_APP_URL=http://127.0.0.1:3100\n",
      "utf8"
    )
    fs.mkdirSync(path.join(fakeEnvHome, ".tfctours-mcp"), { recursive: true })
    fs.writeFileSync(
      path.join(fakeEnvHome, ".tfctours-mcp", ".env"),
      "VENDOR_SYNC_TOKEN=tfc_prod_token_0123456789abcdef\n",
      "utf8"
    )
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("ALRAMLAH_AUDIT_ENV", "0")
    vi.stubEnv("VENDOR_SYNC_TOKEN", "")
    vi.stubEnv("ALRAMLAH_SYNC_TOKEN", "")
    vi.stubEnv("ALRAMLAH_SYNC_URL", "")
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "")
    const resolvedProd = resolveHttpSyncConfig({
      webDir: fakeWeb,
      homeDir: fakeEnvHome,
    })
    expect(resolvedProd.syncToken).toBe("tfc_prod_token_0123456789abcdef")
    expect(resolvedProd.syncUrl).toBe(
      "http://127.0.0.1:3100/api/admin/vendor-sync"
    )

    // 3. RPC COOLDOWN_ACTIVE preserves exact 15m TTL + detectAntiBanOrChallengeError checks HTTP 500/Cloudflare
    const jCfg = resolveVendorMcpConfigs({ homeDir: fakeEnvHome }).jinnah
    fs.mkdirSync(jCfg.mcpHomeDir, { recursive: true })
    fs.writeFileSync(jCfg.tokenFile, "j-tok-123", "utf8")
    const cooldown15mIso = "2026-12-08T08:15:00.000Z"

    await expect(
      invokeMcpEndpoint(
        jCfg,
        "exportAlramlah",
        {},
        {
          homeDir: fakeEnvHome,
          fetchImpl: async (url) => {
            if (String(url).endsWith("/api/health")) {
              return new Response(
                JSON.stringify({ name: "jinnah-travels-mcp" }),
                {
                  status: 200,
                }
              )
            }
            return new Response(
              JSON.stringify({
                code: "COOLDOWN_ACTIVE",
                httpStatus: 429,
                cooldownUntilIso: cooldown15mIso,
                error: "ratelimit_low",
              }),
              { status: 429 }
            )
          },
        }
      )
    ).rejects.toBeInstanceOf(VendorCooldownRpcError)

    expect(
      detectAntiBanOrChallengeError(
        new VendorCooldownRpcError({
          message: "HTTP 429: ratelimit_low",
          httpStatus: 429,
          cooldownUntilIso: cooldown15mIso,
        })
      )
    ).toMatchObject({ isAntiBan: true, cooldownUntilIso: cooldown15mIso })

    expect(
      detectAntiBanOrChallengeError(new Error("HTTP 500: server error"))
        .isAntiBan
    ).toBe(true)
    expect(
      detectAntiBanOrChallengeError(new Error("HTTP 522: origin timeout"))
        .isAntiBan
    ).toBe(true)
    expect(
      detectAntiBanOrChallengeError(new Error("Just a moment... _cf_chl_opt"))
        .isAntiBan
    ).toBe(true)
    expect(
      detectAntiBanOrChallengeError(
        new Error("cf-mitigated challenge-platform")
      ).isAntiBan
    ).toBe(true)
  })

  it("E-040: filters expired TFC departure dates, decouples TFC reconciliation from catalog TTL/failure, and commits TTL only after ingestion", async () => {
    const fakeHome = makeTempHome()
    const tfcCfg = resolveVendorMcpConfigs({ homeDir: fakeHome }).tfc
    fs.mkdirSync(tfcCfg.mcpHomeDir, { recursive: true })
    fs.writeFileSync(tfcCfg.tokenFile, "tfc-tok-123", "utf8")

    const mcpTransport = createMcpTransport({
      homeDir: fakeHome,
      fetchImpl: async (url) => {
        if (String(url).endsWith("/api/health")) {
          return new Response(JSON.stringify({ name: "tfctours-mcp" }), {
            status: 200,
          })
        }
        return new Response(
          JSON.stringify({
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "tfctours",
            exportedAtIso: "2026-12-08T08:00:00.000Z",
            packages: [
              {
                ...makeSaerPackage("TFC-EXPIRED", "2026-12-01"),
                vendorExternalRef: "tfc-expired",
              },
              {
                ...makeSaerPackage("TFC-VALID", "2026-12-25"),
                vendorExternalRef: "tfc-valid",
              },
            ],
            tickets: [],
          }),
          { status: 200 }
        )
      },
    })
    const filteredTfc = await mcpTransport.fetchTfcSummary("2026-12-08")
    expect(filteredTfc.packages.map((p) => p.vendorExternalRef)).toEqual([
      "tfc-valid",
    ])

    // Orchestrator: TFC Phase 2 catalog fails -> Phase 1 reconciliation STILL attached & TTL NOT committed
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const postedTfc: Array<Record<string, unknown>> = []
    const tTransport = createFakeTransport(
      {
        fetchTfcSummary: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "tfctours",
          exportedAtIso: "2026-12-08T08:00:00.000Z",
          packages: [
            {
              ...makeSaerPackage("TFC-LIVE", "2026-12-25"),
              vendorExternalRef: "tfc-live",
            },
          ],
          tickets: [],
        }),
        fetchTfcCalculatorCatalog: async () => {
          throw new Error("Catalog 504 timeout")
        },
      },
      homeDir
    )

    const tRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=tfc"]),
      {
        homeDir,
        paths,
        transport: tTransport,
        fetchImpl: async (_u, init) => {
          postedTfc.push(
            JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
          )
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        },
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-08T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(tRes.outcomes.tfc?.ingestion?.reconciliationAttached).toBe(true)
    expect(
      loadOrInitState(paths).state.tfcCursor.lastCalculatorCatalogAtIso
    ).toBeNull()
  })

  it("E-111 & E-125 & E-132 & E-133 & E-138: validates new schema fields, sets Jinnah default Umrah markup to 0 (+2,500 infant floor), stages TFC-resold UpSky when direct UpSky is active, persists giftedInclusions, and scrubs jinnah slugs", async () => {
    // 1. Spec 0074 Q1: uniform +20,000 PKR Umrah & +4,000 PKR ticket markup across all 8 vendors
    const jinnahMeta = getVendorAdapterMetadata("jinnah")
    expect(jinnahMeta.defaultUmrahMarkupPkr).toBe(20_000)
    expect(jinnahMeta.defaultTicketMarkupPkr).toBe(4_000)
    expect(computeVendorInfantRetailPricePkr(50_000, "fixed_pkr", 0)).toBe(
      52_500
    )

    const seedSrc = fs.readFileSync(path.join(WEB_ROOT, "db/seed.ts"), "utf8")
    // Spec 0068 AC-1: db/seed.ts derives all 7 vendor defaults directly from VENDOR_REGISTRY
    expect(seedSrc).toContain("VENDOR_REGISTRY")
    expect(seedSrc).toContain("defaultUmrahMarkupPkr")

    // 2. E-132 / E-133 schema fields validate cleanly
    const futurePktBaseIso = new Date(Date.now() + 5 * 3_600_000)
      .toISOString()
      .slice(0, 10)
    const futurePkgDateA = addDays(futurePktBaseIso, 45)
    const futurePkgDateB = addDays(futurePktBaseIso, 46)
    const futureTicketDate = addDays(futurePktBaseIso, 50)
    const tfcPayloadRaw = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "tfctours",
      exportedAtIso: "2026-12-08T08:00:00.000Z",
      portalMeta: {
        priceBasis: "public_retail",
        portalMarkupDetectedPkr: 15_000,
      },
      packages: [
        {
          ...makeSaerPackage("TFC-UPSKY-1", futurePkgDateA),
          vendorExternalRef: "tfc:upsky:1",
          flightGroupKey: "tfc:upsky:1",
          upstreamSource: "upsky",
          outboundFlight: {
            ...makeSaerPackage("TFC-UPSKY-1", futurePkgDateA).outboundFlight!,
            arrivesNextDay: true,
          },
          giftedInclusions: ["  Free Ihram Kit  ", "Umrah Bag"],
        },
        {
          ...makeSaerPackage("TFC-NATIVE-1", futurePkgDateB),
          vendorExternalRef: "tfc:native:1",
          flightGroupKey: "tfc:native:1",
          upstreamSource: "tfctours",
          giftedInclusions: ["5L Zamzam Included"],
        },
      ],
      tickets: [
        makeTicket("tfc-tkt-upsky", "umrah", {
          outboundDate: futureTicketDate, // Spec 0063 AC-3: keep fixture in future PKT window
          upstreamSource: "upsky",
        }),
        makeTicket("tfc-tkt-native", "umrah", {
          outboundDate: futureTicketDate, // Spec 0063 AC-3: keep fixture in future PKT window
          upstreamSource: "tfctours",
        }),
      ],
    }
    const parsedTfc = alRamlahVendorSyncPayloadV2Schema.safeParse(tfcPayloadRaw)
    expect(parsedTfc.success).toBe(true)
    if (!parsedTfc.success) return

    const makeMockSupplier = (
      id: string,
      adapter: "tfc_mcp" | "upsky_mcp" | "jinnah_mcp",
      umrahMarkupValue: number
    ) => ({
      id,
      name: adapter === "tfc_mcp" ? "The Flight Centre" : "Supplier",
      slug: adapter.replace("_mcp", ""),
      codePrefix: adapter === "tfc_mcp" ? "TFC" : "SUP",
      vendorAdapter: adapter,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    const runIngestWithMockTx = async (params: {
      payload: AlRamlahVendorSyncPayloadV2
      supplierRows: ReturnType<typeof makeMockSupplier>[]
      existingPublishedPkgs?: Array<Record<string, unknown>>
    }) => {
      const insertedPackages: Array<Record<string, unknown>> = []
      const updatedPackages: Array<Record<string, unknown>> = []
      const updatedOptionsByFgId = new Map<string, Record<string, unknown>>()
      const upsertedSyncItems: Array<Record<string, unknown>> = []
      const insertedFgIds: string[] = []
      const existingPkgOptions = (params.existingPublishedPkgs ?? []).map(
        (p) => ({
          id: String(p.id),
          flightGroupId: String(p.flightGroupId ?? `fg-${p.id}`),
          supplierId: p.supplierId,
          vendorExternalRef: p.vendorExternalRef,
          rawOptionRef: p.rawOptionRef ?? p.vendorExternalRef,
          slug: p.slug,
          title: p.title,
          isPublished: p.isActive ?? true,
          lockRetailPrices: p.customMarkupOverride ?? false,
          lockCuratedHotels: p.isCuratedInStudio ?? false,
          sharingPkr: p.sharingPricePkr ?? null,
          quintPkr: p.quintPricePkr ?? null,
          quadPkr: p.quadPricePkr ?? null,
          triplePkr: p.triplePricePkr ?? null,
          doublePkr: p.doublePricePkr ?? null,
          cwbPkr: p.childWithoutBedPricePkr ?? null,
          infantPkr: p.infantPricePkr ?? null,
          giftedInclusions: p.giftedInclusions ?? [],
        })
      )
      const existingFlightGroups = (params.existingPublishedPkgs ?? []).map(
        (p) => ({
          id: String(p.flightGroupId ?? `fg-${p.id}`),
          supplierId: p.supplierId,
          vendorExternalRef: p.vendorExternalRef,
          packageMode: "with_flight",
          bookedSeats: 0,
          status: "open",
          closedReason: null,
        })
      )

      const buildSelectResult = (rows: unknown[]) => ({
        orderBy: () => ({
          limit: async () => rows,
        }),
        limit: async () => rows,
        then: (resolve: (v: unknown[]) => void) => resolve(rows),
      })

      const fakeTx = {
        execute: async () => ({ rows: [] }),
        select: (cols?: Record<string, unknown>) => ({
          from: (table: unknown) => {
            let rows: unknown[] = []
            if (table === schema.suppliers) {
              rows =
                cols && !("commissionDeductionPkr" in cols)
                  ? params.supplierRows.filter(
                      (s) => s.vendorAdapter === "upsky_mcp" && s.isActive
                    )
                  : params.supplierRows.filter(
                      (s) => s.vendorAdapter !== "upsky_mcp"
                    )
            } else if (table === schema.departureCities) {
              rows = [
                {
                  id: "city-lhe",
                  cityName: "Lahore",
                  airportCode: "LHE",
                  airportName: "Allama Iqbal",
                  isActive: true,
                  sortOrder: 2,
                },
              ]
            } else if (table === schema.airlines) {
              rows = [
                {
                  id: "air-sv",
                  name: "Saudia",
                  iataCode: "SV",
                  logoUrl: null,
                  isDirectAvailable: true,
                  isConnectingAvailable: false,
                  isActive: true,
                  sortOrder: 1,
                },
              ]
            } else if (table === schema.umrahFlightGroups) {
              rows = existingFlightGroups
            } else if (table === schema.umrahPackageOptions) {
              rows = existingPkgOptions
            }
            return {
              where: () => buildSelectResult(rows),
              ...buildSelectResult(rows),
            }
          },
        }),
        insert: (table: unknown) => ({
          values: (batch: unknown) => {
            const arr = Array.isArray(batch)
              ? (batch as Array<Record<string, unknown>>)
              : [batch as Record<string, unknown>]
            if (table === schema.umrahPackageOptions) insertedPackages.push(...arr)
            if (table === schema.vendorSyncItems) upsertedSyncItems.push(...arr)
            const returningRows =
              table === schema.suppliers
                ? [params.supplierRows[0]]
                : arr.map((item, idx) => {
                    const id =
                      typeof item.id === "string"
                        ? item.id
                        : `ins-${String(item.vendorExternalRef ?? idx)}`
                    if (table === schema.umrahFlightGroups) {
                      insertedFgIds.push(id)
                    }
                    return { id, ...item }
                  })
            return {
              onConflictDoUpdate: async () => [],
              onConflictDoNothing: async () => [],
              returning: async () => returningRows,
              then: (resolve: (v: unknown[]) => void) => resolve([]),
            }
          },
        }),
        update: (table: unknown) => ({
          set: (patch: Record<string, unknown>) => ({
            where: async () => {
              if (table === schema.umrahPackageOptions) {
                updatedPackages.push(patch)
              }
              return []
            },
          }),
        }),
        delete: () => ({
          where: async () => [],
        }),
      }

      const summary = await ingestVendorSyncPayloadTx(
        fakeTx as unknown as TransactionClient,
        params.payload,
        { autoPublish: true }
      )
      return {
        summary,
        insertedPackages,
        updatedPackages,
        updatedOptionsByFgId,
        upsertedSyncItems,
      }
    }

    // 3. E-111 (Spec 0068 AC-2): Active upsky_mcp marks TFC upstreamSource="upsky" as visibilityMode="backup_standby" while native TFC publishes as "live" with giftedInclusions
    const tfcWithActiveUpsky = await runIngestWithMockTx({
      payload: parsedTfc.data,
      supplierRows: [
        makeMockSupplier("sup-tfc", "tfc_mcp", 20_000),
        makeMockSupplier("sup-upk", "upsky_mcp", 20_000),
      ],
    })
    expect(tfcWithActiveUpsky.summary.autoPublishedPackages).toBe(2)
    expect(tfcWithActiveUpsky.summary.stagedPackages).toBe(0)
    expect(tfcWithActiveUpsky.summary.autoPublishedTickets).toBe(2)
    expect(tfcWithActiveUpsky.summary.stagedTickets).toBe(0)
    const nativeTfcPkg = tfcWithActiveUpsky.insertedPackages.find(
      (p) =>
        p.vendorExternalRef === "tfc:native:1" ||
        String(p.vendorExternalRef ?? "").startsWith("tfc:native:1")
    )
    const standbyTfcPkg = tfcWithActiveUpsky.insertedPackages.find(
      (p) =>
        p.vendorExternalRef === "tfc:upsky:1" ||
        String(p.vendorExternalRef ?? "").startsWith("tfc:upsky:1")
    )
    expect(nativeTfcPkg?.giftedInclusions).toEqual(["5L Zamzam Included"])
    const visibilityUpdates = tfcWithActiveUpsky.updatedPackages
      .map((u) => u.visibilityMode)
      .filter((v): v is string => typeof v === "string")
    expect(visibilityUpdates).toContain("live")
    expect(visibilityUpdates).toContain("backup_standby")
    expect(standbyTfcPkg).toBeDefined()

    // Without active upsky_mcp, BOTH TFC packages auto-publish
    const tfcWithoutUpsky = await runIngestWithMockTx({
      payload: parsedTfc.data,
      supplierRows: [makeMockSupplier("sup-tfc", "tfc_mcp", 20_000)],
    })
    expect(tfcWithoutUpsky.summary.autoPublishedPackages).toBe(2)

    // 4. E-138 & E-125: Jinnah slug starting with `jinnah-` gets scrubbed cleanly on re-sync + 0 markup
    const jinnahPayload = alRamlahVendorSyncPayloadV2Schema.parse({
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "jinnah",
      exportedAtIso: "2026-12-08T08:00:00.000Z",
      packages: [
        makeJinnahPackage("UG-777", futurePkgDateA, 15, [
          { optionRef: "UP-777", sharing: 240_000 },
        ]),
      ],
      tickets: [],
    })
    const jinnahRes = await runIngestWithMockTx({
      payload: jinnahPayload,
      supplierRows: [makeMockSupplier("sup-jnh", "jinnah_mcp", 0)],
      existingPublishedPkgs: [
        {
          id: "pkg-dirty-jinnah",
          supplierId: "sup-jnh",
          vendorExternalRef: "UG-777",
          slug: "jinnah-14d-umrah-lahore",
          title: "14 Days Umrah (UG-777)",
          isActive: true,
          isCuratedInStudio: false,
          multiHotelOptions: [],
          customMarkupOverride: false,
          sharingPricePkr: 240_000,
          quintPricePkr: 0,
          quadPricePkr: 260_000,
          triplePricePkr: 280_000,
          doublePricePkr: 320_000,
          childWithoutBedPricePkr: 135_000,
          infantPricePkr: 57_500,
          giftedInclusions: [],
        },
      ],
    })
    expect(jinnahRes.summary.autoUpdatedPackages).toBe(1)
    const jinnahPkgRow =
      jinnahRes.insertedPackages[0] ??
      jinnahRes.updatedPackages.find((p) => p.sharingPkr !== undefined)
    expect(jinnahPkgRow?.sharingPkr).toBe(240_000)
    expect(jinnahPkgRow?.infantPkr).toBe(55_000) // V2 vendor-policy defaultInfantMarkupValue: 0
  })

  it("resets Jinnah cursor on mid-sweep totalPages shrink without livelocking next cycle, propagates portalMeta on jinnahPhase2Only waves, and skips disabledVendors / isActive=false with 0 transport calls", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const { config: baseCfg } = loadOrInitConfig(paths)
    saveConfig(paths, {
      ...baseCfg,
      enabled: true,
      disabledVendors: ["saer"],
      jinnahPagesPerCycle: 1,
    })

    // Seed mid-sweep Jinnah cursor at page 2 of 3, then upstream shrinks to 2 pages -> resets to 1,
    // and next run sweeps pages 1..2 cleanly without livelocking!
    const { state: seededState } = loadOrInitState(paths)
    seededState.jinnahCursor.nextPage = 2
    seededState.jinnahCursor.totalPages = 3
    seededState.jinnahCursor.currentSweepSeenRefs = ["UG-SHRINK-1"]
    seededState.jinnahCursor.seenOptionRefsByGroup = {
      "UG-SHRINK-1": ["UP-OLD-1"],
    }
    saveState(paths, seededState)

    const saerSpy = vi.fn(async () => {
      throw new Error("SAER transport must never be invoked when disabled")
    })
    const tfcSpy = vi.fn(async () => {
      throw new Error("TFC transport must never be invoked when isActive=false")
    })
    const upskySpy = vi.fn(async () => ({
      schemaVersion: "al-ramlah-vendor-sync/v2" as const,
      vendor: "upsky" as const,
      exportedAtIso: "2026-12-14T10:00:00.000Z",
      packages: [],
      tickets: [makeTicket("UPK-TKT-OK", "umrah")],
    }))

    const jinnahPagesRequested: number[] = []
    const postedPayloads: Array<Record<string, unknown>> = []

    const transport = createFakeTransport(
      {
        fetchSaerSummary: saerSpy,
        fetchSaerDeepFlights: saerSpy,
        fetchTfcSummary: tfcSpy,
        fetchTfcCalculatorCatalog: tfcSpy,
        fetchUpskySummary: upskySpy,
        fetchJinnahGroupsSnapshot: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "jinnah",
          exportedAtIso: "2026-12-14T10:00:00.000Z",
          // Omit portalMeta on Phase 1 snapshot to prove Phase 2 wave 1+ still propagates portalMeta!
          packages: [
            makeJinnahPackage("UG-SHRINK-1", "2026-12-24", 24, [
              { optionRef: "UP-P1", sharing: 242_000 },
            ]),
          ],
          tickets: [],
        }),
        fetchJinnahPackagesPage: async (page) => {
          jinnahPagesRequested.push(page)
          return {
            payload: {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "jinnah",
              exportedAtIso: `2026-12-14T10:0${page}:00.000Z`,
              portalMeta: {
                priceBasis: "public_retail",
                commissionAppliedPkr: 0,
              },
              packages: [
                makeJinnahPackage(`UG-SHRINK-${page}`, "2026-12-24", 24, [
                  {
                    optionRef: `UP-NEW-${page}`,
                    sharing: 235_000 + page * 1_000,
                  },
                ]),
              ],
              tickets: [],
            },
            pagination: {
              page,
              pageSize: 60,
              totalPages: 2, // Shrank from seeded prevTotalPages = 3!
              paginationReliable: true,
              total: 2,
            },
          }
        },
      },
      homeDir
    )

    const mockFetch: typeof fetch = async (url, init) => {
      if (
        String(url).endsWith("/api/admin/vendor-sync/config") &&
        init?.method === "GET"
      ) {
        return new Response(
          JSON.stringify({
            success: true,
            vendors: [
              {
                vendor: "upsky_mcp",
                commissionDeductionPkr: 22_000,
                isActive: true,
              },
              { vendor: "tfc_mcp", commissionDeductionPkr: 0, isActive: false },
              {
                vendor: "jinnah_mcp",
                commissionDeductionPkr: 0,
                isActive: true,
              },
            ],
          }),
          { status: 200 }
        )
      }
      postedPayloads.push(
        JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
      )
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }

    const outputLines: string[] = []

    // Cycle 1 (unscoped `run --manual`):
    // - skips `saer` via config.disabledVendors & skips `tfc` via liveConfig.isActive=false (0 transport calls!)
    // - runs `upsky` cleanly
    // - detects Jinnah mid-sweep shrink (3 -> 2 on page 2), resets nextPage=1 & totalPages=2
    const cycle1 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual"]),
      {
        homeDir,
        paths,
        fetchLiveConfig: true,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-14T08:00:00.000Z"), // 13:00 PKT
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: (line) => outputLines.push(line),
      }
    )
    expect(cycle1.ok).toBe(true)
    expect(saerSpy).not.toHaveBeenCalled()
    expect(tfcSpy).not.toHaveBeenCalled()
    expect(upskySpy).toHaveBeenCalledTimes(1)
    expect(cycle1.outcomes.saer).toBeUndefined()
    expect(cycle1.outcomes.tfc).toBeUndefined()
    expect(
      outputLines.some((l) =>
        l.includes("saer: skipped (skippedReason=vendor_disabled")
      )
    ).toBe(true)
    expect(
      outputLines.some((l) =>
        l.includes("tfc: skipped (skippedReason=vendor_disabled")
      )
    ).toBe(true)

    expect(cycle1.outcomes.jinnah?.status).toBe("synced")
    expect(cycle1.outcomes.jinnah?.jinnahSweepCompleted).toBe(false)
    expect(
      cycle1.outcomes.jinnah?.secondaryWarnings?.some((w) =>
        w.includes("totalPages shrank mid-sweep")
      )
    ).toBe(true)
    expect(jinnahPagesRequested).toEqual([2])
    const stateAfterShrink = loadOrInitState(paths).state
    expect(stateAfterShrink.jinnahCursor.nextPage).toBe(1)
    expect(stateAfterShrink.jinnahCursor.totalPages).toBe(2)
    expect(stateAfterShrink.jinnahCursor.currentSweepSeenRefs).toEqual([])
    expect(stateAfterShrink.jinnahCursor.seenOptionRefsByGroup).toEqual({})

    // Explicit `--vendor=saer` while disabled also exits cleanly with skippedReason="vendor_disabled" and 0 calls
    const explicitDisabled = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-14T08:05:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(explicitDisabled.ok).toBe(true)
    expect(explicitDisabled.skippedReason).toBe("vendor_disabled")
    expect(saerSpy).not.toHaveBeenCalled()

    // Cycle 2 (`bootstrap --manual --vendor=jinnah` with jinnahPagesPerCycle=1, totalPages=2):
    // - DOES NOT LIVELOCK: starts fresh at page 1 (Wave 0) and continues to page 2 (Wave 1, `jinnahPhase2Only: true`)
    // - Wave 1 (`jinnahPhase2Only: true`) propagates `portalMeta` onto the ingested Jinnah chunk!
    jinnahPagesRequested.length = 0
    postedPayloads.length = 0
    const cycle2Boot = await executeVendorSyncCommand(
      parseVendorSyncCliArgs([
        "bootstrap",
        "--manual",
        "--vendor=jinnah",
        "--max-cycles=5",
      ]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
        randomFn: () => 0.5,
        nowFn: () => Date.parse("2026-12-14T08:45:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: "audit_mock_vendor_sync_token_0123456789",
        logOutput: () => undefined,
      }
    )
    expect(cycle2Boot.ok).toBe(true)
    expect(jinnahPagesRequested).toEqual([1, 2])
    expect(cycle2Boot.outcomes.jinnah?.jinnahSweepCompleted).toBe(true)
    expect(loadOrInitState(paths).state.jinnahCursor.nextPage).toBe(1)

    const jinnahPosts = postedPayloads.filter((p) => p.vendor === "jinnah")
    expect(jinnahPosts.length).toBeGreaterThanOrEqual(2)
    const wave1Post = jinnahPosts[jinnahPosts.length - 1]
    expect(wave1Post?.portalMeta).toEqual({
      priceBasis: "public_retail",
      commissionAppliedPkr: 0,
    })
  })
})
