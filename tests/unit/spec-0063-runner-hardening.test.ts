// covers: AC-1, AC-2
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  MAX_PACKAGE_CHUNK_BYTES,
  SyncLockHeldError,
  acquireSyncLock,
  buildSyncPayloadChunks,
  computeVendorDelta,
  detectAntiBanOrChallengeError,
  evaluateDropBreaker,
  executeVendorSyncCommand,
  fitPackageToChunkBudget,
  hashCanonicalItemWithMode,
  ingestVendorDelta,
  invokeMcpEndpoint,
  loadDeepCache,
  loadOrInitConfig,
  loadOrInitState,
  parseVendorSyncCliArgs,
  postVendorSyncRunTelemetry,
  releaseAllActiveSyncLocks,
  releaseSyncLock,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  saveConfig,
  saveDeepCache,
  saveState,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type SaerExportPayload,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const TEST_SYNC_TOKEN = "spec0063_runner_hardening_token_0123456789"
const createdTempDirs: string[] = []

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alramlah-spec0063-run-"))
  createdTempDirs.push(dir)
  return dir
}

afterEach(() => {
  releaseAllActiveSyncLocks()
  vi.restoreAllMocks()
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

function makePackage(
  id: string,
  departureDate: string,
  options?: {
    hotelCount?: number
    titlePad?: string
    vendorExternalRef?: string
    flightGroupKey?: string
  }
): AlRamlahVendorSyncPackageV2 {
  const hotelCount = options?.hotelCount ?? 1
  const pad = options?.titlePad ?? ""
  const flightGroupKey = options?.flightGroupKey ?? `saer:flight:${id}`
  const vendorExternalRef = options?.vendorExternalRef ?? flightGroupKey

  const hotelOptions = Array.from({ length: hotelCount }, (_, idx) => ({
    optionRef: `${id}#${idx}`,
    title: `Option ${idx + 1} ${pad}`.trim(),
    makkahNights: 7,
    madinahNights: 6,
    makkahHotel: {
      name: `Al Kiswah Towers ${idx + 1}`,
      stars: 4,
      distanceMeters: 600,
      isShuttle: false,
      road: "Ajyad Road",
    },
    madinahHotel: {
      name: `Anwar Al Madinah ${idx + 1}`,
      stars: 4,
      distanceMeters: 250,
      isShuttle: false,
      road: "Markazia",
    },
    trueNetPkr: {
      sharing: 240_000 + idx * 100,
      quint: 250_000 + idx * 100,
      quad: 260_000 + idx * 100,
      triple: 280_000 + idx * 100,
      double: 310_000 + idx * 100,
      childWithoutBed: 120_000,
      infant: 55_000,
    },
  }))

  return {
    vendorExternalRef,
    flightGroupKey,
    upstreamSource: null,
    packageMode: "with_flight",
    title: `14 Days Umrah ${id}`,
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
    seatsAvailable: 20,
    makkahHotel: hotelOptions[0]!.makkahHotel,
    madinahHotel: hotelOptions[0]!.madinahHotel,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: hotelOptions[0]!.trueNetPkr,
    hotelOptions,
  }
}

function createFakeTransport(
  overrides: Partial<VendorMcpTransport>,
  homeDir: string
): VendorMcpTransport {
  const endpoints = resolveVendorMcpConfigs({ homeDir })
  const empty = (
    vendor: AlRamlahVendorSyncPayloadV2["vendor"]
  ): AlRamlahVendorSyncPayloadV2 => ({
    schemaVersion: "al-ramlah-vendor-sync/v2",
    vendor,
    exportedAtIso: "2026-12-21T08:00:00.000Z",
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
    fetchSaerSummary: async () => ({ ...empty("saer"), ticketsComplete: true }),
    fetchSaerDeepFlights: async () => ({
      ...empty("saer"),
      failedFlightIds: [],
      ticketsComplete: true,
    }),
    fetchUpskySummary: async () => empty("upsky"),
    fetchUpskyCategoryTickets: async () => empty("upsky"),
    fetchUpskyHotelRates: async () => empty("upsky"),
    fetchTfcSummary: async () => empty("tfctours"),
    fetchTfcCalculatorCatalog: async () => empty("tfctours"),
    fetchJinnahGroupsSnapshot: async () => empty("jinnah"),
    fetchJinnahPackagesPage: async (page) => ({
      payload: empty("jinnah"),
      pagination: {
        page,
        pageSize: 60,
        totalPages: 1,
        paginationReliable: true,
        total: 0,
      },
    }),
    fetchRahimiaSummary: async () => empty("rahimia"),
    ...overrides,
  }
}

describe("Spec 0063 (AC-1 & AC-2): Runner Lock Ownership, Polling, Fail-Closed Config, Post-Fit Hashing & Chunk Budget", () => {
  // covers: AC-1
  it("enforces lockId ownership, atomic stale-lock rename-before-unlink, and releaseAllActiveSyncLocks cleanup", () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const nowMs = Date.parse("2026-12-21T10:00:00.000Z")

    // 1. Live lock prevents a second runner and rejects mismatched lockId release
    acquireSyncLock(paths, {
      command: "run",
      nowMs,
      isPidAlive: () => true,
    })
    expect(fs.existsSync(paths.lockFile)).toBe(true)
    expect(releaseSyncLock(paths.lockFile, "mismatched-lock-id")).toBe(false)
    expect(fs.existsSync(paths.lockFile)).toBe(true)

    expect(() =>
      acquireSyncLock(paths, {
        command: "run",
        nowMs: nowMs + 10_000,
        isPidAlive: () => true,
      })
    ).toThrow(SyncLockHeldError)

    // releaseAllActiveSyncLocks releases handleA cleanly
    releaseAllActiveSyncLocks()
    expect(fs.existsSync(paths.lockFile)).toBe(false)

    // 2. Stale dead-PID lock is atomically replaced
    fs.writeFileSync(
      paths.lockFile,
      JSON.stringify({
        lockId: "stale-dead-lock",
        pid: 999999,
        createdAtIso: new Date(nowMs - 60_000).toISOString(),
        acquiredAtMs: nowMs - 60_000,
        command: "run",
      }),
      "utf8"
    )
    const handleAfterStale = acquireSyncLock(paths, {
      command: "run",
      nowMs,
      isPidAlive: (pid) => pid === process.pid,
    })
    expect(handleAfterStale.payload.lockId).not.toBe("stale-dead-lock")
    handleAfterStale.release()
    expect(fs.existsSync(paths.lockFile)).toBe(false)

    // 3. TOCTOU race: Runner A swaps in a fresh live lock right before Runner B's renameSync;
    //    Runner B MUST restore Runner A's live lock instead of deleting it!
    const liveWinnerLock = {
      lockId: "runner-a-live-winner",
      pid: 424242,
      createdAtIso: new Date(nowMs).toISOString(),
      acquiredAtMs: nowMs,
      acquiredAtIso: new Date(nowMs).toISOString(),
      command: "run",
    }
    fs.writeFileSync(
      paths.lockFile,
      JSON.stringify({
        lockId: "stale-before-swap",
        pid: 999998,
        createdAtIso: new Date(nowMs - 10_000).toISOString(),
        acquiredAtMs: nowMs - 10_000,
        command: "run",
      }),
      "utf8"
    )

    const realRenameSync = fs.renameSync
    let swapped = false
    vi.spyOn(fs, "renameSync").mockImplementation((oldPath, newPath) => {
      if (!swapped && String(oldPath) === paths.lockFile) {
        swapped = true
        fs.writeFileSync(
          paths.lockFile,
          JSON.stringify(liveWinnerLock),
          "utf8"
        )
      }
      return realRenameSync(oldPath, newPath)
    })

    expect(() =>
      acquireSyncLock(paths, {
        command: "run",
        nowMs,
        isPidAlive: (pid) => pid === liveWinnerLock.pid,
      })
    ).toThrow(SyncLockHeldError)

    const surviving = JSON.parse(
      fs.readFileSync(paths.lockFile, "utf8")
    ) as { lockId: string; pid: number }
    expect(surviving.lockId).toBe(liveWinnerLock.lockId)
    expect(surviving.pid).toBe(liveWinnerLock.pid)
    expect(fs.existsSync(`${paths.lockFile}.reclaim`)).toBe(false)
    vi.restoreAllMocks()

    // 4. .reclaim serialization: fresh .reclaim guard blocks a concurrent runner without touching lockFile
    const reclaimPath = `${paths.lockFile}.reclaim`
    fs.writeFileSync(
      reclaimPath,
      JSON.stringify({
        lockId: "active-reclaimer",
        pid: 424242,
        createdAtIso: new Date(nowMs).toISOString(),
        acquiredAtMs: nowMs,
        acquiredAtIso: new Date(nowMs).toISOString(),
        command: "reclaim",
      }),
      "utf8"
    )
    expect(() =>
      acquireSyncLock(paths, {
        command: "run",
        nowMs,
        isPidAlive: (pid) => pid === 424242,
      })
    ).toThrow(SyncLockHeldError)
    expect(
      (JSON.parse(fs.readFileSync(paths.lockFile, "utf8")) as { lockId: string })
        .lockId
    ).toBe(liveWinnerLock.lockId)
    fs.unlinkSync(reclaimPath)

    // 5. 3-runner gap & EPERM restore failure: NEVER silently unlink a live stalePath copy
    for (const errCode of ["EEXIST", "EPERM"] as const) {
      const homeLoop = makeTempHome()
      const loopPaths = resolveVendorSyncPaths({ homeDir: homeLoop })
      fs.mkdirSync(loopPaths.stateDir, { recursive: true })
      fs.writeFileSync(
        loopPaths.lockFile,
        JSON.stringify({
          lockId: `stale-before-${errCode}`,
          pid: 999997,
          createdAtIso: new Date(nowMs - 10_000).toISOString(),
          acquiredAtMs: nowMs - 10_000,
          command: "run",
        }),
        "utf8"
      )

      const origRename = fs.renameSync
      let capturedStalePath = ""
      let swappedLoop = false
      vi.spyOn(fs, "renameSync").mockImplementation((oldPath, newPath) => {
        if (!swappedLoop && String(oldPath) === loopPaths.lockFile) {
          swappedLoop = true
          capturedStalePath = String(newPath)
          fs.writeFileSync(
            loopPaths.lockFile,
            JSON.stringify(liveWinnerLock),
            "utf8"
          )
        }
        return origRename(oldPath, newPath)
      })
      vi.spyOn(fs, "linkSync").mockImplementation(() => {
        throw Object.assign(new Error(`simulated ${errCode}`), { code: errCode })
      })
      const warnSpy = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined)

      expect(() =>
        acquireSyncLock(loopPaths, {
          command: "run",
          nowMs,
          isPidAlive: (pid) => pid === liveWinnerLock.pid,
        })
      ).toThrow(SyncLockHeldError)

      expect(capturedStalePath).not.toBe("")
      expect(fs.existsSync(capturedStalePath)).toBe(true)
      const preserved = JSON.parse(
        fs.readFileSync(capturedStalePath, "utf8")
      ) as { lockId: string }
      expect(preserved.lockId).toBe(liveWinnerLock.lockId)
      expect(fs.existsSync(`${loopPaths.lockFile}.reclaim`)).toBe(false)
      expect(warnSpy).toHaveBeenCalled()
      vi.restoreAllMocks()
    }
  })

  // covers: AC-1
  it("stamps lastHotelRatesAtIso on empty UpSky hotel-rate fetch so subsequent cycle within 12h does not re-poll", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    let hotelRateCalls = 0
    const transport = createFakeTransport(
      {
        fetchUpskySummary: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-21T08:00:00.000Z",
          packages: [makePackage("UPK-1", "2027-01-20")],
          tickets: [],
        }),
        fetchUpskyHotelRates: async () => {
          hotelRateCalls += 1
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "upsky",
            exportedAtIso: "2026-12-21T08:00:00.000Z",
            packages: [],
            tickets: [],
            calculatorCatalog: { hotels: [] },
          }
        },
      },
      homeDir
    )

    const cycle1At = "2026-12-21T08:00:00.000Z"
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async () => undefined,
        nowFn: () => Date.parse(cycle1At),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        upskyCommissionDeductionPkr: 22_000,
        jinnahCommissionDeductionPkr: 0,
        logOutput: () => undefined,
      }
    )

    expect(hotelRateCalls).toBe(1)
    expect(loadOrInitState(paths).state.upskyCursor.lastHotelRatesAtIso).toBe(
      cycle1At
    )

    // 45m later (< 12h TTL): MUST NOT re-poll empty UpSky hotel-rate endpoint
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ ok: true }), { status: 200 }),
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-21T08:45:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        upskyCommissionDeductionPkr: 22_000,
        jinnahCommissionDeductionPkr: 0,
        logOutput: () => undefined,
      }
    )
    expect(hotelRateCalls).toBe(1)
  })

  // covers: AC-1
  it("fails closed when /api/admin/vendor-sync/config fails and skips scheduled runs when globalEnabled=false", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    let mcpCalls = 0
    const transport = createFakeTransport(
      {
        fetchUpskySummary: async () => {
          mcpCalls += 1
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "upsky",
            exportedAtIso: "2026-12-21T08:00:00.000Z",
            packages: [],
            tickets: [],
          }
        },
      },
      homeDir
    )

    const baseDeps = {
      homeDir,
      paths,
      transport,
      fetchLiveConfig: true,
      sleepFn: async () => undefined,
      randomFn: () => 0,
      nowFn: () => Date.parse("2026-12-21T08:00:00.000Z"),
      syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncTokenOverride: TEST_SYNC_TOKEN,
      logOutput: () => undefined,
    }

    // Network error
    const netErrRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        ...baseDeps,
        fetchImpl: async () => {
          throw new Error("ECONNREFUSED")
        },
      }
    )
    expect(netErrRes.ok).toBe(false)
    expect(netErrRes.skippedReason).toBe("config_unavailable")
    expect(mcpCalls).toBe(0)

    // Non-2xx status
    const httpErrRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        ...baseDeps,
        fetchImpl: async () =>
          new Response(JSON.stringify({ error: "db down" }), { status: 503 }),
      }
    )
    expect(httpErrRes.ok).toBe(false)
    expect(httpErrRes.skippedReason).toBe("config_unavailable")
    expect(mcpCalls).toBe(0)

    // success: false envelope
    const logicalErrRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        ...baseDeps,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ success: false, error: "disabled" }),
            { status: 200 }
          ),
      }
    )
    expect(logicalErrRes.ok).toBe(false)
    expect(logicalErrRes.skippedReason).toBe("config_unavailable")
    expect(mcpCalls).toBe(0)

    // Fail-closed on 200 {}, status splash JSON, missing vendors, and malformed syncSettings
    const badConfigBodies: unknown[] = [
      {},
      { status: "ok" },
      { success: true },
      { success: true, vendors: "not-an-array" },
      {
        success: true,
        vendors: [],
        syncSettings: { dropBreakerConfirmations: 6 },
      },
      {
        success: true,
        vendors: [],
        syncSettings: { globalEnabled: "false" },
      },
    ]
    for (const badBody of badConfigBodies) {
      const badRes = await executeVendorSyncCommand(
        parseVendorSyncCliArgs(["run", "--scheduled"]),
        {
          ...baseDeps,
          fetchImpl: async () =>
            new Response(JSON.stringify(badBody), { status: 200 }),
        }
      )
      expect(badRes.ok).toBe(false)
      expect(badRes.skippedReason).toBe("config_unavailable")
      expect(mcpCalls).toBe(0)
    }

    // globalEnabled: false pauses scheduled run cleanly with 0 MCP calls
    const pausedRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        ...baseDeps,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              success: true,
              vendors: [],
              serverPktNowIso: "2026-12-21T13:00:00+05:00",
              inventoryRevision: 7,
              syncSettings: {
                id: "default",
                globalEnabled: false,
                windowStartPkt: "09:00",
                windowEndPkt: "23:00",
                cadenceMinutes: 45,
                dropBreakerRatio: 0.5,
                dropBreakerConfirmations: 2,
              },
            }),
            { status: 200 }
          ),
      }
    )
    expect(pausedRes.ok).toBe(true)
    expect(pausedRes.skippedReason).toBe("paused")
    expect(mcpCalls).toBe(0)
  })

  // covers: AC-1
  it("refuses to evict SAER live cache/packages on a silent empty 200 Phase 2 response", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const summaryPkg = makePackage("FLT-LIVE-1", "2027-01-20", {
      hotelCount: 3,
    })
    const cachedDeepPkg = makePackage("FLT-LIVE-1", "2027-01-20", {
      hotelCount: 6,
    })

    const { state } = loadOrInitState(paths)
    state.saerQueue.flights["FLT-LIVE-1"] = {
      flightId: "FLT-LIVE-1",
      departureDate: "2027-01-20",
      seats: 20,
      priceFingerprint: "fp-old",
      pendingPriceRefresh: true,
      lowOptionStreak: 0,
      hydratedAtIso: "2026-12-20T08:00:00.000Z",
      lastSeenAtIso: "2026-12-20T08:00:00.000Z",
    }
    saveState(paths, state)
    saveDeepCache(paths, {
      "FLT-LIVE-1": {
        flightId: "FLT-LIVE-1",
        departureDate: "2027-01-20",
        hydratedAtIso: "2026-12-20T08:00:00.000Z",
        pkg: cachedDeepPkg,
      },
    })

    const transport = createFakeTransport(
      {
        fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "saer",
          exportedAtIso: "2026-12-21T08:00:00.000Z",
          packages: [summaryPkg],
          tickets: [],
          ticketsComplete: true,
        }),
        fetchSaerDeepFlights: async (): Promise<SaerExportPayload> => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "saer",
          exportedAtIso: "2026-12-21T08:00:05.000Z",
          packages: [],
          tickets: [],
          failedFlightIds: [],
          ticketsComplete: true,
        }),
      },
      homeDir
    )

    const postedBodies: Array<Record<string, unknown>> = []
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport,
        fetchImpl: async (_url, init) => {
          postedBodies.push(
            JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
          )
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        },
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-21T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        upskyCommissionDeductionPkr: 22_000,
        jinnahCommissionDeductionPkr: 0,
        logOutput: () => undefined,
      }
    )

    // Existing deep cache and queue entry remain intact; no empty eviction reconciliation sent
    const cacheAfter = loadDeepCache(paths)
    expect(cacheAfter["FLT-LIVE-1"]).toBeDefined()
    expect(cacheAfter["FLT-LIVE-1"]?.pkg.hotelOptions).toHaveLength(6)
    expect(loadOrInitState(paths).state.saerQueue.flights["FLT-LIVE-1"]).toBeDefined()
    expect(
      postedBodies.some(
        (b) =>
          Array.isArray(
            (b.reconciliation as { activePackageRefs?: unknown } | undefined)
              ?.activePackageRefs
          ) &&
          (b.reconciliation as { activePackageRefs: string[] }).activePackageRefs
            .length === 0
      )
    ).toBe(false)
  })

  // covers: AC-1
  it("times out hung LocalCore calls via Promise.race (ETIMEDOUT) and tightens cooldown regex against bare numbers", async () => {
    const homeDir = makeTempHome()
    const cfg = resolveVendorMcpConfigs({ homeDir }).upsky

    await expect(
      invokeMcpEndpoint(
        cfg,
        "exportAlramlah",
        {},
        {
          homeDir,
          rpcTimeoutMs: 40,
          fetchImpl: async () => {
            throw new Error("coordinator offline")
          },
          localCoreLoader: async () => ({
            exportAlramlah: () =>
              new Promise((resolve) => {
                setTimeout(() => resolve({ ok: true }), 500)
              }),
          }),
        }
      )
    ).rejects.toMatchObject({
      code: "ETIMEDOUT",
    })

    // Bare numbers and domain code labels inside text MUST NOT trip anti-ban cooldowns
    expect(detectAntiBanOrChallengeError(new Error("500m from Haram")).isAntiBan).toBe(false)
    expect(detectAntiBanOrChallengeError(new Error("price 500000 PKR")).isAntiBan).toBe(false)
    expect(detectAntiBanOrChallengeError(new Error("String must contain at most 500 chars")).isAntiBan).toBe(false)
    expect(detectAntiBanOrChallengeError(new Error("hotel code: 500 not mapped")).isAntiBan).toBe(false)
    expect(detectAntiBanOrChallengeError(new Error("room code 403 unavailable")).isAntiBan).toBe(false)

    // HTTP status codes and Cloudflare challenge markers MUST trip anti-ban cooldowns
    expect(detectAntiBanOrChallengeError(new Error("HTTP 429 Too Many Requests")).isAntiBan).toBe(true)
    expect(detectAntiBanOrChallengeError(new Error("status 503 upstream down")).isAntiBan).toBe(true)
    expect(detectAntiBanOrChallengeError(new Error("status_code: 500")).isAntiBan).toBe(true)
    expect(detectAntiBanOrChallengeError(new Error("http_code=403")).isAntiBan).toBe(true)
    expect(detectAntiBanOrChallengeError(new Error("error code: 504")).isAntiBan).toBe(true)
    expect(detectAntiBanOrChallengeError(new Error("Cloudflare cf-ray abc123")).isAntiBan).toBe(true)

    // Single deadline across LocalCore loader + invocation (35ms + 35ms > 50ms budget -> ETIMEDOUT)
    await expect(
      invokeMcpEndpoint(
        cfg,
        "exportAlramlah",
        {},
        {
          homeDir,
          rpcTimeoutMs: 50,
          fetchImpl: async () => {
            throw new Error("coordinator offline")
          },
          localCoreLoader: async () => {
            await new Promise((resolve) => setTimeout(resolve, 35))
            return {
              exportAlramlah: async () => {
                await new Promise((resolve) => setTimeout(resolve, 35))
                return { ok: true }
              },
            }
          },
        }
      )
    ).rejects.toMatchObject({
      code: "ETIMEDOUT",
    })
  })

  // covers: AC-2
  it("runs fitPackageToChunkBudget BEFORE hashing so truncated packages produce stable SHA-256 hashes", () => {
    const bigPad = "X".repeat(120_000)
    const oversized = makePackage("FLT-HUGE", "2027-01-25", {
      hotelCount: 25,
      titlePad: bigPad,
    })
    const expectedFitted = fitPackageToChunkBudget(
      oversized,
      MAX_PACKAGE_CHUNK_BYTES
    )
    expect(expectedFitted.hotelOptions!.length).toBeLessThan(
      oversized.hotelOptions!.length
    )

    const delta1 = computeVendorDelta({
      vendor: "saer",
      packages: [oversized],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
    })
    expect(delta1.changedPackages).toHaveLength(1)
    expect(delta1.packageHashesByRef[oversized.vendorExternalRef]).toBe(
      hashCanonicalItemWithMode(expectedFitted, "pub")
    )
    expect(delta1.warnings.some((w) => w.includes("truncated hotelOptions"))).toBe(true)

    // Second run with the same oversized package and committed post-fit hashes -> 0 spurious re-pushes
    const delta2 = computeVendorDelta({
      vendor: "saer",
      packages: [oversized],
      tickets: [],
      prevHashes: {
        packages: delta1.packageHashesByRef,
        tickets: {},
        hotels: {},
      },
      summaryScanHealthy: true,
    })
    expect(delta2.changedPackages).toHaveLength(0)
    expect(delta2.hasAnyChange).toBe(false)
  })

  // covers: AC-2
  it("confirms band-based drop-ratio breaker across drifting counts (100->30 then 100->31) and resets on recovery", () => {
    const run1 = evaluateDropBreaker({
      category: "packages",
      prevCount: 100,
      currCount: 30,
      forceReconcile: false,
      prevConfirmations: {},
      dropRatio: 0.5,
      confirmationsRequired: 2,
    })
    expect(run1.tripped).toBe(true)
    expect(run1.nextEntry?.consecutiveLowRatioRuns).toBe(1)

    const run2 = evaluateDropBreaker({
      category: "packages",
      prevCount: 100,
      currCount: 31,
      forceReconcile: false,
      prevConfirmations: { packages: run1.nextEntry! },
      dropRatio: 0.5,
      confirmationsRequired: 2,
    })
    expect(run2.tripped).toBe(false)
    expect(run2.nextEntry?.consecutiveLowRatioRuns).toBe(2)

    // Recovery (>= 50%) clears confirmation entry
    const recovered = evaluateDropBreaker({
      category: "packages",
      prevCount: 100,
      currCount: 50,
      forceReconcile: false,
      prevConfirmations: { packages: run1.nextEntry! },
      dropRatio: 0.5,
      confirmationsRequired: 2,
    })
    expect(recovered.tripped).toBe(false)
    expect(recovered.nextEntry).toBeUndefined()

    const prevHashes: Record<string, string> = {}
    for (let i = 1; i <= 10; i += 1) {
      prevHashes[`saer:flight:F-${i}`] = `sha256:h-${i}`
    }
    const deltaRecovered = computeVendorDelta({
      vendor: "saer",
      packages: [1, 2, 3, 4, 5].map((i) => makePackage(`F-${i}`, "2027-01-20")),
      tickets: [],
      prevHashes: { packages: prevHashes, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      prevConsecutiveDropConfirmations: { packages: run1.nextEntry! },
      activePackageRefs: [1, 2, 3, 4, 5].map((i) => `saer:flight:F-${i}`),
    })
    expect(deltaRecovered.dropBreakerTripped).toEqual([])
    expect(deltaRecovered.nextConsecutiveDropConfirmations.packages).toBeUndefined()
  })

  // covers: AC-2
  it("keeps live itemHashes clean on stageOnly=true so a subsequent live run still pushes all items", async () => {
    const pkg = makePackage("FLT-STAGE-1", "2027-01-22")
    const postedPkgHeaders: string[] = []
    const postedTktHeaders: string[] = []
    const postedUrls: string[] = []
    const mockFetch: typeof fetch = async (url, init) => {
      const headers = (init?.headers ?? {}) as Record<string, string>
      postedUrls.push(String(url))
      postedPkgHeaders.push(headers["x-auto-publish-packages"] ?? "")
      postedTktHeaders.push(headers["x-auto-publish-tickets"] ?? "")
      return new Response(JSON.stringify({ success: true }), { status: 200 })
    }

    const stageRes = await ingestVendorDelta({
      vendor: "saer",
      exportedAtIso: "2026-12-21T08:00:00.000Z",
      packages: [pkg],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      stageOnly: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: mockFetch,
      sleepFn: async () => undefined,
    })
    expect(stageRes.postsSent).toBe(1)
    expect(stageRes.autoPublish).toBe(false)
    // Spec 0068 AC-4: stageOnly commits mode-prefixed stg:sha256:* hashes so live mode (pub:sha256:*) still pushes all items
    expect(stageRes.nextHashes.packages[pkg.vendorExternalRef]).toMatch(
      /^stg:sha256:/
    )

    const liveRes = await ingestVendorDelta({
      vendor: "saer",
      exportedAtIso: "2026-12-21T08:05:00.000Z",
      packages: [pkg],
      tickets: [],
      prevHashes: stageRes.nextHashes,
      summaryScanHealthy: true,
      stageOnly: false,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: mockFetch,
      sleepFn: async () => undefined,
    })
    expect(liveRes.postsSent).toBe(1)
    expect(liveRes.autoPublish).toBe(true)
    expect(liveRes.nextHashes.packages[pkg.vendorExternalRef]).toMatch(
      /^pub:sha256:/
    )
    // Spec 0068 AC-4: stageOnly sends per-vertical x-auto-publish-{packages,tickets}: "0" without query string; live omits headers so server respects DB flags
    expect(postedPkgHeaders).toEqual(["0", ""])
    expect(postedTktHeaders).toEqual(["0", ""])
    expect(new URL(postedUrls[0]!).searchParams.has("autoPublish")).toBe(false)
    expect(new URL(postedUrls[1]!).searchParams.has("autoPublish")).toBe(false)
  })

  // covers: AC-2
  it("fits packages to custom smaller maxChunkBytes before hashing in ingestVendorDelta", async () => {
    const oversized = makePackage("FLT-CUSTOM-BUDGET", "2027-01-25", {
      hotelCount: 8,
      titlePad: "Z".repeat(6_000),
    })
    const customMaxChunkBytes = 20_000
    const postedPackages: AlRamlahVendorSyncPackageV2[] = []

    const res = await ingestVendorDelta({
      vendor: "saer",
      exportedAtIso: "2026-12-21T08:00:00.000Z",
      packages: [oversized],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      maxChunkBytes: customMaxChunkBytes,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          packages?: AlRamlahVendorSyncPackageV2[]
        }
        postedPackages.push(...(body.packages ?? []))
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      },
      sleepFn: async () => undefined,
    })

    expect(res.postsSent).toBe(1)
    expect(postedPackages).toHaveLength(1)
    const posted = postedPackages[0]!
    const expectedFitted = fitPackageToChunkBudget(oversized, customMaxChunkBytes)
    expect(posted.hotelOptions!.length).toBeLessThan(oversized.hotelOptions!.length)
    expect(posted.hotelOptions!.length).toBe(expectedFitted.hotelOptions!.length)
    expect(res.nextHashes.packages[oversized.vendorExternalRef]).toBe(
      hashCanonicalItemWithMode(posted, "pub")
    )
  })

  // covers: AC-2
  it("accounts for calculatorCatalog and reconciliation serialized bytes inside buildSyncPayloadChunks", () => {
    const pkg = makePackage("FLT-SMALL", "2027-01-22")
    const maxChunkBytes = 2_600
    const delta = computeVendorDelta({
      vendor: "tfc",
      packages: [pkg],
      tickets: [],
      calculatorCatalog: {
        hotels: Array.from({ length: 18 }, (_, i) => ({
          vendorHotelRef: `h-${i}`,
          name: `Makkah Hotel Name Padding ${i} ${"A".repeat(80)}`,
          city: "makkah" as const,
          stars: 4,
          distanceMeters: 400,
          isShuttle: false,
          road: "Ajyad Street",
        })),
      },
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      activePackageRefs: Array.from(
        { length: 45 },
        (_, i) => `tfc:pkg:${String(i).padStart(4, "0")}:extra-ref`
      ),
    })

    const chunks = buildSyncPayloadChunks({
      vendor: "tfc",
      exportedAtIso: "2026-12-21T08:00:00.000Z",
      delta,
      includeReconciliation: true,
      maxChunkBytes,
    })

    expect(chunks.length).toBeGreaterThan(2)
    for (const chunk of chunks) {
      expect(Buffer.byteLength(JSON.stringify(chunk), "utf8")).toBeLessThanOrEqual(
        maxChunkBytes
      )
    }
    expect(
      chunks.some((c) => (c.calculatorCatalog?.hotels?.length ?? 0) > 0)
    ).toBe(true)
    expect(
      chunks.some((c) => (c.reconciliation?.activePackageRefs?.length ?? 0) > 0)
    ).toBe(true)
  })

  // covers: AC-2
  it("posts run telemetry to /api/admin/vendor-sync/runs and never throws on 404/500/network failure", async () => {
    const captured: Array<{ url: string; auth: string; body: Record<string, unknown> }> = []
    const payload = {
      runId: "run-spec-0063-01",
      vendor: "saer" as const,
      triggerKind: "scheduled" as const,
      phase: "phase1_fast" as const,
      status: "succeeded" as const,
      startedAtIso: "2026-12-21T08:00:00.000Z",
      finishedAtIso: "2026-12-21T08:00:12.000Z",
      itemsFetched: 42,
      itemsChanged: 3,
      itemsPublished: 3,
      itemsStaged: 0,
      itemsQuarantined: 0,
      itemsClosed: 0,
    }

    const ok = await postVendorSyncRunTelemetry({
      syncUrl: "https://alramlahtravels.com/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      payload,
      fetchImpl: async (url, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>
        captured.push({
          url: String(url),
          auth: headers.Authorization ?? "",
          body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
        })
        return new Response(JSON.stringify({ success: true, id: "log-1" }), {
          status: 200,
        })
      },
    })
    expect(ok).toBe(true)
    expect(captured).toHaveLength(1)
    expect(captured[0]?.url).toBe(
      "https://alramlahtravels.com/api/admin/vendor-sync/runs"
    )
    expect(captured[0]?.auth).toBe(`Bearer ${TEST_SYNC_TOKEN}`)
    expect(captured[0]?.body.runId).toBe("run-spec-0063-01")

    // Never throws on 404, 500, or network error
    expect(
      await postVendorSyncRunTelemetry({
        syncUrl: "https://alramlahtravels.com/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        payload,
        fetchImpl: async () => new Response("Not Found", { status: 404 }),
      })
    ).toBe(false)
    expect(
      await postVendorSyncRunTelemetry({
        syncUrl: "https://alramlahtravels.com/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        payload,
        fetchImpl: async () => new Response("Server Error", { status: 500 }),
      })
    ).toBe(false)
    expect(
      await postVendorSyncRunTelemetry({
        syncUrl: "https://alramlahtravels.com/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        payload,
        fetchImpl: async () => {
          throw new Error("socket hang up")
        },
      })
    ).toBe(false)
  })

  // covers: AC-1, AC-2
  it("dispatches run telemetry from executeVendorSyncCommand with reportRunTelemetry=true, clamps quarantinedCount, and rejects out-of-range httpStatus", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    const telemetryPosts: Array<{
      url: string
      auth: string
      body: Record<string, unknown>
    }> = []

    const transport = createFakeTransport(
      {
        fetchUpskySummary: async () => ({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-21T08:00:00.000Z",
          packages: [makePackage("UPK-TEL-1", "2027-01-20")],
          tickets: [],
        }),
      },
      homeDir
    )

    const resOk = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport,
        reportRunTelemetry: true,
        fetchImpl: async (url, init) => {
          const urlStr = String(url)
          if (urlStr.endsWith("/api/admin/vendor-sync/runs")) {
            const headers = (init?.headers ?? {}) as Record<string, string>
            telemetryPosts.push({
              url: urlStr,
              auth: headers.Authorization ?? "",
              body: JSON.parse(String(init?.body ?? "{}")) as Record<
                string,
                unknown
              >,
            })
            return new Response(JSON.stringify({ success: true }), {
              status: 200,
            })
          }
          return new Response(
            JSON.stringify({
              success: true,
              summary: {
                autoPublishedPackages: 1,
                quarantinedCount: -3,
              },
            }),
            { status: 200 }
          )
        },
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-21T08:00:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        upskyCommissionDeductionPkr: 22_000,
        jinnahCommissionDeductionPkr: 0,
        logOutput: () => undefined,
      }
    )
    expect(resOk.ok).toBe(true)
    expect(telemetryPosts).toHaveLength(1)
    expect(telemetryPosts[0]?.url).toBe(
      "http://127.0.0.1:3000/api/admin/vendor-sync/runs"
    )
    expect(telemetryPosts[0]?.auth).toBe(`Bearer ${TEST_SYNC_TOKEN}`)
    expect(telemetryPosts[0]?.body.vendor).toBe("upsky")
    expect(telemetryPosts[0]?.body.triggerKind).toBe("manual")
    expect(telemetryPosts[0]?.body.status).toBe("succeeded")
    expect(telemetryPosts[0]?.body.itemsFetched).toBe(1)
    expect(telemetryPosts[0]?.body.itemsChanged).toBe(1)
    expect(telemetryPosts[0]?.body.itemsPublished).toBe(1)
    expect(telemetryPosts[0]?.body.itemsQuarantined).toBe(0)
    expect(telemetryPosts[0]?.body.httpStatus).toBeNull()

    // Out-of-range HTTP status inside error message (e.g. "HTTP 999") MUST map to null
    const errTransport = createFakeTransport(
      {
        fetchTfcSummary: async () => {
          throw new Error("Upstream returned HTTP 999 bogus")
        },
      },
      homeDir
    )
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=tfc"]),
      {
        homeDir,
        paths,
        transport: errTransport,
        reportRunTelemetry: true,
        fetchImpl: async (url, init) => {
          const urlStr = String(url)
          if (urlStr.endsWith("/api/admin/vendor-sync/runs")) {
            const headers = (init?.headers ?? {}) as Record<string, string>
            telemetryPosts.push({
              url: urlStr,
              auth: headers.Authorization ?? "",
              body: JSON.parse(String(init?.body ?? "{}")) as Record<
                string,
                unknown
              >,
            })
            return new Response(JSON.stringify({ success: true }), {
              status: 200,
            })
          }
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        sleepFn: async () => undefined,
        nowFn: () => Date.parse("2026-12-21T08:05:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        upskyCommissionDeductionPkr: 22_000,
        jinnahCommissionDeductionPkr: 0,
        logOutput: () => undefined,
      }
    )
    expect(telemetryPosts).toHaveLength(2)
    expect(telemetryPosts[1]?.body.vendor).toBe("tfc")
    expect(telemetryPosts[1]?.body.status).toBe("failed")
    expect(telemetryPosts[1]?.body.httpStatus).toBeNull()
  })

  // covers: AC-1
  it("enforces half-hour server PKT active windows (09:30-22:30) using minutes since midnight", async () => {
    const homeDir = makeTempHome()
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    let mcpCalls = 0
    const transport = createFakeTransport(
      {
        fetchUpskySummary: async () => {
          mcpCalls += 1
          return {
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "upsky",
            exportedAtIso: "2026-12-21T04:30:00.000Z",
            packages: [],
            tickets: [],
          }
        },
      },
      homeDir
    )

    const configResponse = () =>
      new Response(
        JSON.stringify({
          success: true,
          vendors: [{ vendor: "upsky", commissionDeductionPkr: 0, isActive: true }],
          syncSettings: {
            globalEnabled: true,
            windowStartPkt: "09:30",
            windowEndPkt: "22:30",
            cadenceMinutes: 45,
            dropBreakerRatio: 0.5,
            dropBreakerConfirmations: 2,
          },
        }),
        { status: 200 }
      )

    // 09:15 PKT (04:15Z) -> outside 09:30-22:30
    const beforeRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport,
        fetchLiveConfig: true,
        fetchImpl: async () => configResponse(),
        sleepFn: async () => undefined,
        randomFn: () => 0,
        nowFn: () => Date.parse("2026-12-21T04:15:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(beforeRes.skippedReason).toBe("outside_pkt_hours")
    expect(beforeRes.message).toContain("09:30-22:30")
    expect(mcpCalls).toBe(0)

    // 09:30 PKT (04:30Z) -> inside 09:30-22:30
    const openRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport,
        fetchLiveConfig: true,
        fetchImpl: async () => configResponse(),
        sleepFn: async () => undefined,
        randomFn: () => 0,
        nowFn: () => Date.parse("2026-12-21T04:30:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(openRes.ok).toBe(true)
    expect(openRes.skippedReason).toBeUndefined()
    expect(mcpCalls).toBe(1)

    // 22:30 PKT (17:30Z) -> exclusive end boundary, skipped
    const closeRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled", "--vendor=upsky"]),
      {
        homeDir,
        paths,
        transport,
        fetchLiveConfig: true,
        fetchImpl: async () => configResponse(),
        sleepFn: async () => undefined,
        randomFn: () => 0,
        nowFn: () => Date.parse("2026-12-21T17:30:00.000Z"),
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(closeRes.skippedReason).toBe("outside_pkt_hours")
    expect(mcpCalls).toBe(1)
  })
})
