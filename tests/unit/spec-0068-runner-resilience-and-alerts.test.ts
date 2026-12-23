// covers: AC-4, AC-5
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as schema from "../../db/schema"
import {
  evaluateSystemConfigHealth,
  evaluateVendorSyncRunnerStaleness,
} from "../../components/admin/settings/config-health"
import {
  CHUNK_POST_TIMEOUT_MS,
  DeltaIngestionError,
  computeVendorDelta,
  extractResponseMetrics,
  hashCanonicalItemWithMode,
  ingestVendorDelta,
} from "../../lib/vendor-sync-runner/delta-ingestor"
import {
  classifyVendorError,
  createMcpTransport,
  invokeMcpEndpoint,
  resolveVendorMcpConfigs,
} from "../../lib/vendor-sync-runner/mcp-transport"
import {
  SCHEDULED_JITTER_MAX_MS,
  SCHEDULED_SOFT_DEADLINE_MS,
  executeVendorSyncCommand,
  parseVendorSyncCliArgs,
} from "../../lib/vendor-sync-runner/orchestrator"
import {
  buildSystemdServiceUnit,
  buildSystemdTimerUnit,
  getRunnerScheduleStatus,
  installRunnerSchedule,
  resolveSchedulerMode,
  uninstallRunnerSchedule,
} from "../../lib/vendor-sync-runner/scheduler"
import {
  SyncLockHeldError,
  acquireSyncLock,
  loadOrInitConfig,
  loadOrInitState,
  resolveVendorSyncPaths,
  saveConfig,
  saveState,
  scrubRunnerSecrets,
} from "../../lib/vendor-sync-runner/state-store"
import type {
  AlRamlahVendorSyncPackageV2,
  AlRamlahVendorSyncTicketV2,
} from "../../lib/vendor-sync-runner/types"

const mockRouteState = vi.hoisted(() => ({
  adminSession: null as { user: { id: string; role: string } } | null,
  rateLimitAllowed: true,
  inventoryRevision: 42,
  distinctRuns: [] as Array<Record<string, unknown>>,
  recentRuns: [] as Array<Record<string, unknown>>,
  syncSettingsRow: {
    id: "default",
    globalEnabled: true,
    windowStartPkt: "09:00",
    windowEndPkt: "23:00",
    cadenceMinutes: 45,
    dropBreakerRatio: 0.5,
    dropBreakerConfirmations: 2,
    updatedAt: new Date("2026-12-23T06:00:00Z"),
  },
  suppliers: [] as Array<Record<string, unknown>>,
  vendorSyncItemsRefCount: 0,
  autoPublishCalls: [] as Array<Record<string, unknown>>,
  nextAutoPublishResult: {
    publishedPackages: 2,
    publishedTickets: 1,
    cleanedHotels: 0,
    hasMore: true,
    nextCursor: "22222222-2222-4222-8222-222222222222",
  },
}))

vi.mock("next/cache", async () => {
  const actual = await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("@/lib/auth-guard", () => ({
  getAuthenticatedAdminOrNull: vi.fn(async () => mockRouteState.adminSession),
  requireAdmin: vi.fn(async () => {
    if (!mockRouteState.adminSession) throw new Error("Unauthorized")
    return mockRouteState.adminSession
  }),
  requireSuperAdmin: vi.fn(async () => {
    if (!mockRouteState.adminSession) throw new Error("Unauthorized")
    if (mockRouteState.adminSession.user.role !== "super_admin") {
      throw new Error("Forbidden")
    }
    return mockRouteState.adminSession
  }),
}))

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => ({
    allowed: mockRouteState.rateLimitAllowed,
    retryAfterSec: 30,
  })),
  extractClientIp: vi.fn(() => "127.0.0.1"),
  getTrustedProxyIpHeaders: vi.fn(() => ["x-forwarded-for"]),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async () => undefined),
}))

vi.mock("@/lib/domain/inventory-revision", () => ({
  bumpInventoryRevisionTx: vi.fn(async () => {
    mockRouteState.inventoryRevision += 1
    return mockRouteState.inventoryRevision
  }),
  getCurrentInventoryRevision: vi.fn(async () => mockRouteState.inventoryRevision),
}))

vi.mock("@/lib/seo/revalidate-public", async () => {
  const actual = await vi.importActual<
    typeof import("../../lib/seo/revalidate-public")
  >("../../lib/seo/revalidate-public")
  return {
    ...actual,
    revalidateInventorySeoPaths: vi.fn(),
  }
})

vi.mock("@/lib/domain/vendor-sync", async () => {
  const actual = await vi.importActual<
    typeof import("../../lib/domain/vendor-sync")
  >("../../lib/domain/vendor-sync")
  return {
    ...actual,
    autoPublishStagedSyncItemsTx: vi.fn(
      async (_tx: unknown, opts: Record<string, unknown>) => {
        mockRouteState.autoPublishCalls.push(opts)
        return mockRouteState.nextAutoPublishResult
      }
    ),
  }
})

vi.mock("@/lib/umrah/flight-matrix-engine", () => ({
  invalidateFlightMatrixCache: vi.fn(),
}))

vi.mock("@/db", () => {
  const makeChain = (rows: unknown[]) => {
    const chain = {
      where: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      orderBy: () => chain,
      limit: async (n: number) => rows.slice(0, n),
      then: (resolve: (v: unknown[]) => void) => resolve(rows),
    }
    return chain
  }

  const dbMock = {
    select: () => ({
      from: (table: unknown) => {
        if (table === schema.vendorSyncSettings) {
          return makeChain([mockRouteState.syncSettingsRow])
        }
        if (table === schema.vendorSyncRuns) {
          return makeChain(mockRouteState.recentRuns)
        }
        if (table === schema.suppliers) {
          return makeChain(mockRouteState.suppliers)
        }
        if (table === schema.socialIntegrations) {
          return makeChain([{ value: 2 }])
        }
        if (table === schema.agencySettings) {
          return makeChain([{ ibanVerified: true }])
        }
        if (table === schema.vendorSyncItems) {
          return makeChain([{ value: mockRouteState.vendorSyncItemsRefCount }])
        }
        if (
          table === schema.groupPackages ||
          table === schema.groupTickets ||
          table === schema.applications
        ) {
          return makeChain([{ value: 0 }])
        }
        return makeChain([])
      },
    }),
    update: (table: unknown) => ({
      set: (patch: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            if (table === schema.suppliers && mockRouteState.suppliers[0]) {
              const updated = { ...mockRouteState.suppliers[0], ...patch }
              mockRouteState.suppliers[0] = updated
              return [updated]
            }
            return []
          },
          then: (resolve: (v: unknown[]) => void) => resolve([]),
        }),
      }),
    }),
    execute: async () => ({ rows: mockRouteState.distinctRuns }),
  }

  return {
    db: dbMock,
    withTransaction: async <T>(fn: (tx: typeof dbMock) => Promise<T>) =>
      fn(dbMock),
  }
})

import {
  deleteSupplier,
  getSystemConfigHealthAction,
  upsertSupplier,
} from "../../app/actions/catalog"
import { loadStudioSyncControlPlaneInternal } from "../../app/actions/studio-queries"
import { POST as publishStagedPost } from "../../app/api/admin/vendor-sync/publish-staged/route"
import { POST as revalidatePost } from "../../app/api/admin/vendor-sync/revalidate/route"
import { bumpInventoryRevisionTx } from "../../lib/domain/inventory-revision"
import { revalidateInventorySeoPaths } from "../../lib/seo/revalidate-public"
import { invalidateFlightMatrixCache } from "../../lib/umrah/flight-matrix-engine"

const TEST_SYNC_TOKEN = "audit_spec0068_sync_token_0123456789"
const tempDirs: string[] = []

function makeTempDir(prefix = "alramlah-s68-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function makePkg(ref: string, date = "2027-04-10"): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: ref,
    flightGroupKey: ref,
    upstreamSource: null,
    packageMode: "with_flight",
    title: `14D Package ${ref}`,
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
      flightNumber: "SV739",
      departureDate: date,
      departureTime: "04:00",
      arrivalTime: "08:00",
      baggage: "46 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV738",
      departureDate: "2027-04-23",
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: "46 KG",
    },
    seatsAvailable: 15,
    makkahHotel: {
      name: "Al Kiswah Towers",
      stars: 4,
      distanceMeters: 750,
      isShuttle: true,
      road: null,
    },
    madinahHotel: {
      name: "Saja Al Madinah",
      stars: 4,
      distanceMeters: 280,
      isShuttle: false,
      road: null,
    },
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: {
      sharing: 230_000,
      quint: 240_000,
      quad: 250_000,
      triple: 270_000,
      double: 300_000,
      childWithoutBed: 120_000,
      infant: 55_000,
    },
  }
}

function makeTkt(ref: string): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: ref,
    upstreamSource: null,
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlightNumber: "SV739",
    outboundDate: "2027-04-10",
    outboundTime: "04:00",
    returnFlightNumber: "SV738",
    returnDate: "2027-04-23",
    returnTime: "14:00",
    baggage: "46 KG",
    mealIncluded: null,
    seatsAvailable: 10,
    trueNetPkr: { adult: 158_000, child: 145_000, infant: 42_000 },
  }
}

describe("Spec 0068 AC-4 & AC-5: OS-Agnostic Runner Resilience, Structured Alerts & AuthZ", () => {
  beforeEach(() => {
    vi.stubEnv("VENDOR_SYNC_TOKEN", TEST_SYNC_TOKEN)
    mockRouteState.adminSession = null
    mockRouteState.rateLimitAllowed = true
    mockRouteState.inventoryRevision = 42
    mockRouteState.distinctRuns = []
    mockRouteState.recentRuns = []
    mockRouteState.suppliers = []
    mockRouteState.vendorSyncItemsRefCount = 0
    mockRouteState.autoPublishCalls = []
    vi.mocked(bumpInventoryRevisionTx).mockClear()
    vi.mocked(revalidateInventorySeoPaths).mockClear()
    vi.mocked(invalidateFlightMatrixCache).mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    for (const dir of tempDirs.splice(0, tempDirs.length)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it("supports OS-agnostic scheduler modes (win32 / systemd / manual) and systemd unit generation", () => {
    expect(resolveSchedulerMode({ platform: "win32", env: {} })).toBe("win32")
    expect(resolveSchedulerMode({ platform: "linux", env: {} })).toBe("systemd")
    expect(resolveSchedulerMode({ platform: "darwin", env: {} })).toBe("manual")
    expect(
      resolveSchedulerMode({
        platform: "win32",
        env: { ALRAMLAH_SYNC_SCHEDULER_MODE: "manual" },
      })
    ).toBe("manual")
    expect(
      resolveSchedulerMode({
        platform: "win32",
        env: { ALRAMLAH_SYNC_SCHEDULER_MODE: "systemd" },
      })
    ).toBe("systemd")

    const manualStatus = getRunnerScheduleStatus({ mode: "manual" })
    expect(manualStatus).toMatchObject({
      mode: "manual",
      supported: true,
      installed: false,
      status: "manual_mode",
    })
    expect(
      installRunnerSchedule({ mode: "manual", webDir: "/srv/web" }).status
    ).toBe("manual_mode")
    expect(uninstallRunnerSchedule({ mode: "manual" }).removed).toBe(false)

    const unitDir = makeTempDir("alramlah-systemd-")
    const serviceText = buildSystemdServiceUnit("/srv/al-ramlah/web", {
      confirmTargetHost: "alramlahtravels.com",
      nodeExecPath: "/usr/bin/node",
      tsxCliPath: "/srv/al-ramlah/web/node_modules/tsx/dist/cli.mjs",
    })
    expect(serviceText).toContain("run --scheduled --confirm-target=alramlahtravels.com")
    expect(buildSystemdTimerUnit({ intervalMinutes: 45 })).toContain(
      "OnUnitActiveSec=45min"
    )

    // Systemd install gracefully reports container_manual_mode when dbus is unavailable
    const containerRes = installRunnerSchedule({
      mode: "systemd",
      platform: "linux",
      webDir: "/srv/al-ramlah/web",
      unitDir,
      execCommand: () => ({
        status: 1,
        stdout: "",
        stderr: "Failed to connect to bus: No medium found",
      }),
    })
    expect(containerRes.status).toBe("container_manual_mode")
    expect(
      fs.existsSync(path.join(unitDir, "alramlah-vendor-sync.service"))
    ).toBe(true)
    expect(fs.existsSync(path.join(unitDir, "alramlah-vendor-sync.timer"))).toBe(
      true
    )
  })

  it("enforces 3m jitter cap, 34m post-jitter deadline, cadenceMinutes, roundRobinCursor rotation, and sync.lock >50m heartbeat renewal", async () => {
    expect(SCHEDULED_JITTER_MAX_MS).toBe(180_000)
    expect(SCHEDULED_SOFT_DEADLINE_MS).toBe(34 * 60 * 1000)

    // 1. sync.lock heartbeat protects long >50m runs and reclaims after >=15m silence + dead PID
    const lockHome = makeTempDir("alramlah-lock-")
    const lockPaths = resolveVendorSyncPaths({ homeDir: lockHome })
    const t0 = Date.parse("2026-12-23T07:00:00.000Z")
    const handle = acquireSyncLock(lockPaths, {
      command: "bootstrap",
      nowMs: t0,
      isPidAlive: () => true,
    })
    for (let min = 10; min <= 50; min += 10) {
      expect(handle.renew(t0 + min * 60_000)).toBe(true)
    }
    expect(() =>
      acquireSyncLock(lockPaths, {
        command: "run",
        nowMs: t0 + 55 * 60_000, // 55m since acquire, only 5m since heartbeat!
        isPidAlive: () => true,
      })
    ).toThrow(SyncLockHeldError)

    // After 16m silent heartbeat -> reclaimed cleanly
    const reclaimed = acquireSyncLock(lockPaths, {
      command: "run",
      nowMs: t0 + 66 * 60_000,
      isPidAlive: () => false,
    })
    expect(reclaimed.payload.command).toBe("run")
    reclaimed.release()

    // 2. 3m jitter + 34m post-jitter deadline + cadenceMinutes + roundRobinCursor
    const homeDir = makeTempDir("alramlah-orch-")
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    // Pre-mark upsky as run 10m ago so 45m cadence skips upsky; set roundRobinCursor = 1 (starts at rahimia)
    const { state } = loadOrInitState(paths)
    const startClock = Date.parse("2026-12-23T07:00:00.000Z") // 12:00 PKT
    state.roundRobinCursor = 1
    state.vendors.upsky.lastRunAtIso = new Date(
      startClock - 10 * 60_000
    ).toISOString()
    saveState(paths, state)

    let clockMs = startClock
    const sleepCalls: number[] = []
    const calledVendors: string[] = []
    const transport = createMcpTransport({ homeDir })
    transport.fetchRahimiaSummary = async () => {
      calledVendors.push("rahimia")
      clockMs += 30 * 60_000 // 30m work (< 34m post-jitter budget)
      return {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "rahimia",
        exportedAtIso: new Date(clockMs).toISOString(),
        packages: [],
        tickets: [],
      }
    }
    transport.fetchJinnahGroupsSnapshot = async () => {
      calledVendors.push("jinnah")
      clockMs += 5 * 60_000 // 35m total work (>= 34m post-jitter deadline -> defers remaining!)
      return {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "jinnah",
        exportedAtIso: new Date(clockMs).toISOString(),
        packages: [],
        tickets: [],
      }
    }
    transport.fetchSaerSummary = async () => {
      calledVendors.push("saer")
      return {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: new Date(clockMs).toISOString(),
        packages: [],
        tickets: [],
        ticketsComplete: true,
      }
    }
    transport.fetchUpskySummary = async () => {
      calledVendors.push("upsky")
      return {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "upsky",
        exportedAtIso: new Date(clockMs).toISOString(),
        packages: [],
        tickets: [],
      }
    }

    const res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--scheduled"]),
      {
        homeDir,
        paths,
        transport,
        fetchLiveConfig: true,
        fetchImpl: async (url) => {
          if (String(url).endsWith("/api/admin/vendor-sync/config")) {
            return new Response(
              JSON.stringify({
                success: true,
                vendors: [
                  { vendor: "upsky", isActive: true, commissionDeductionPkr: 22_000 },
                  { vendor: "rahimia", isActive: true, commissionDeductionPkr: 0 },
                  { vendor: "jinnah", isActive: true, commissionDeductionPkr: 0 },
                  { vendor: "saer", isActive: true, commissionDeductionPkr: 0 },
                ],
                syncSettings: {
                  globalEnabled: true,
                  windowStartPkt: "09:00",
                  windowEndPkt: "23:00",
                  cadenceMinutes: 45,
                },
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
          }
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => clockMs,
        randomFn: () => 0.999,
        sleepFn: async (ms) => {
          sleepCalls.push(ms)
          clockMs += ms
        },
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )

    expect(res.ok).toBe(true)
    expect(sleepCalls[0]).toBeLessThanOrEqual(180_000)
    expect(sleepCalls[0]).toBeGreaterThan(170_000)
    // Started at roundRobinCursor=1 (rahimia), jinnah started at 30m (< 34m post-jitter!), saer deferred at 35m, upsky skipped/deferred
    expect(calledVendors).toEqual(["rahimia", "jinnah"])
    const nextState = loadOrInitState(paths).state
    expect(nextState.roundRobinCursor).not.toBe(1)
  })

  it("enforces independent per-vertical health, mode-prefixed pub:/stg: hashes, omitted x-auto-publish*, quarantinedRefs skip, 65s timeout, partial telemetry & /revalidate recovery", async () => {
    expect(CHUNK_POST_TIMEOUT_MS).toBe(65_000)

    // 1. Independent per-vertical health refuses 0-item package wipe when only tickets returned
    const deltaEmptyPkg = computeVendorDelta({
      vendor: "saer",
      packages: [],
      tickets: [makeTkt("tkt-live-1")],
      prevHashes: {
        packages: { "pkg-old-1": "pub:sha256:aaa", "pkg-old-2": "pub:sha256:bbb" },
        tickets: {},
        hotels: {},
      },
      summaryScanHealthy: true,
      packageScopeComplete: true,
      activePackageRefs: [],
      activeTicketRefs: ["tkt-live-1"],
    })
    expect(deltaEmptyPkg.reconciliation?.activePackageRefs).toBeUndefined()
    expect(deltaEmptyPkg.reconciliation?.activeTicketRefs).toEqual(["tkt-live-1"])

    // 2. Mode-prefixed hashes (stg: -> delta skip -> flip to pub: re-pushes), omitted x-auto-publish* headers, quarantinedRefs unhashed
    const pkgGood = makePkg("sky:pkg:good")
    const pkgBad = makePkg("sky:pkg:bad")
    const capturedHeaders: Array<Record<string, string>> = []

    const stagedRun1 = await ingestVendorDelta({
      vendor: "skypass",
      exportedAtIso: "2026-12-23T08:00:00Z",
      packages: [pkgGood, pkgBad],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      autoPublishPackages: false,
      autoPublishTickets: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async (_url, init) => {
        capturedHeaders.push((init?.headers ?? {}) as Record<string, string>)
        return new Response(
          JSON.stringify({
            success: true,
            stagedPackages: 1,
            quarantinedCount: 1,
            quarantinedRefs: ["sky:pkg:bad"],
          }),
          { status: 200 }
        )
      },
      sleepFn: async () => undefined,
    })

    // Normal run omits x-auto-publish* headers so DB governs
    expect(capturedHeaders[0]?.["x-auto-publish"]).toBeUndefined()
    expect(capturedHeaders[0]?.["x-auto-publish-packages"]).toBeUndefined()
    expect(capturedHeaders[0]?.["x-auto-publish-tickets"]).toBeUndefined()
    // Healthy staged item gets stg:sha256:... hash; quarantined item is NOT hashed!
    expect(stagedRun1.nextHashes.packages["sky:pkg:good"]).toBe(
      hashCanonicalItemWithMode(pkgGood, "stg")
    )
    expect(stagedRun1.nextHashes.packages["sky:pkg:bad"]).toBeUndefined()

    // Same staged mode -> delta-skips pkgGood (0 posts for pkgGood)
    const stagedRun2 = await ingestVendorDelta({
      vendor: "skypass",
      exportedAtIso: "2026-12-23T08:45:00Z",
      packages: [pkgGood],
      tickets: [],
      prevHashes: stagedRun1.nextHashes,
      summaryScanHealthy: true,
      autoPublishPackages: false,
      autoPublishTickets: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async () => new Response(JSON.stringify({ success: true }), { status: 200 }),
      sleepFn: async () => undefined,
    })
    expect(stagedRun2.skipped).toBe(true)
    expect(stagedRun2.postsSent).toBe(0)

    // Flipping autoPublishPackages -> true invalidates stg: hash -> re-pushes with pub: hash!
    const flippedPub = await ingestVendorDelta({
      vendor: "skypass",
      exportedAtIso: "2026-12-23T09:00:00Z",
      packages: [pkgGood],
      tickets: [],
      prevHashes: stagedRun1.nextHashes,
      summaryScanHealthy: true,
      autoPublishPackages: true,
      autoPublishTickets: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async () => new Response(JSON.stringify({ success: true }), { status: 200 }),
      sleepFn: async () => undefined,
    })
    expect(flippedPub.postsSent).toBe(1)
    expect(flippedPub.nextHashes.packages["sky:pkg:good"]).toBe(
      hashCanonicalItemWithMode(pkgGood, "pub")
    )

    // Explicit --stage-only sends x-auto-publish-packages: "0" & x-auto-publish-tickets: "0"
    let stageOnlyHeaders: Record<string, string> = {}
    await ingestVendorDelta({
      vendor: "skypass",
      exportedAtIso: "2026-12-23T09:10:00Z",
      packages: [pkgGood],
      tickets: [],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      stageOnly: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async (_url, init) => {
        stageOnlyHeaders = (init?.headers ?? {}) as Record<string, string>
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      },
      sleepFn: async () => undefined,
    })
    expect(stageOnlyHeaders["x-auto-publish-packages"]).toBe("0")
    expect(stageOnlyHeaders["x-auto-publish-tickets"]).toBe("0")

    // Exact SkyPass config regression: stageOnly: false + legacy autoPublish: false alongside
    // autoPublishPackages: false, autoPublishTickets: true must NOT trip explicitStageOnly!
    const skyPkg = makePkg("sky:pkg:mixed-mode")
    const skyTkt = makeTkt("sky:tkt:mixed-mode")
    const skyMixedHeaders: Array<Record<string, string>> = []
    const skyMixedRes = await ingestVendorDelta({
      vendor: "skypass",
      exportedAtIso: "2026-12-23T09:12:00Z",
      packages: [skyPkg],
      tickets: [skyTkt],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      stageOnly: false,
      autoPublish: false,
      autoPublishPackages: false,
      autoPublishTickets: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async (_url, init) => {
        skyMixedHeaders.push((init?.headers ?? {}) as Record<string, string>)
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      },
      sleepFn: async () => undefined,
    })
    expect(skyMixedRes.autoPublishPackages).toBe(false)
    expect(skyMixedRes.autoPublishTickets).toBe(true)
    expect(skyMixedRes.nextHashes.packages["sky:pkg:mixed-mode"]).toBe(
      hashCanonicalItemWithMode(skyPkg, "stg")
    )
    expect(skyMixedRes.nextHashes.tickets["sky:tkt:mixed-mode"]).toBe(
      hashCanonicalItemWithMode(skyTkt, "pub")
    )
    expect(skyMixedHeaders.length).toBeGreaterThan(0)
    for (const hdr of skyMixedHeaders) {
      expect(hdr["x-auto-publish"]).toBeUndefined()
      expect(hdr["x-auto-publish-packages"]).toBeUndefined()
      expect(hdr["x-auto-publish-tickets"]).toBeUndefined()
    }

    // Legacy caller passing only autoPublish: false (without per-kind flags) still triggers explicitStageOnly
    let legacyStageHeaders: Record<string, string> = {}
    const legacyStageRes = await ingestVendorDelta({
      vendor: "skypass",
      exportedAtIso: "2026-12-23T09:15:00Z",
      packages: [skyPkg],
      tickets: [skyTkt],
      prevHashes: { packages: {}, tickets: {}, hotels: {} },
      summaryScanHealthy: true,
      autoPublish: false,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async (_url, init) => {
        legacyStageHeaders = (init?.headers ?? {}) as Record<string, string>
        return new Response(JSON.stringify({ success: true }), { status: 200 })
      },
      sleepFn: async () => undefined,
    })
    expect(legacyStageRes.nextHashes.packages["sky:pkg:mixed-mode"]).toBe(
      hashCanonicalItemWithMode(skyPkg, "stg")
    )
    expect(legacyStageRes.nextHashes.tickets["sky:tkt:mixed-mode"]).toBe(
      hashCanonicalItemWithMode(skyTkt, "stg")
    )
    expect(legacyStageHeaders["x-auto-publish-packages"]).toBe("0")
    expect(legacyStageHeaders["x-auto-publish-tickets"]).toBe("0")

    // 3. Partial telemetry preservation on chunk 2 HTTP 504 + /revalidate recovery
    const pkgs25 = Array.from({ length: 25 }, (_, i) => makePkg(`kpt:p:${i}`))
    let chunkIdx = 0
    let caughtErr: unknown = null
    try {
      await ingestVendorDelta({
        vendor: "kpt",
        exportedAtIso: "2026-12-23T09:20:00Z",
        packages: pkgs25,
        tickets: [],
        prevHashes: { packages: {}, tickets: {}, hotels: {} },
        summaryScanHealthy: true,
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        fetchImpl: async () => {
          chunkIdx += 1
          if (chunkIdx === 1) {
            return new Response(
              JSON.stringify({
                success: true,
                autoPublishedPackages: 19,
                quarantinedCount: 1,
                quarantinedRefs: ["kpt:p:0"],
              }),
              { status: 200 }
            )
          }
          return new Response(JSON.stringify({ error: "Gateway timeout" }), {
            status: 504,
          })
        },
        sleepFn: async () => undefined,
      })
    } catch (err) {
      caughtErr = err
    }
    expect(caughtErr).toBeInstanceOf(DeltaIngestionError)
    const partialErr = caughtErr as DeltaIngestionError
    expect(partialErr.postsSent).toBe(1)
    expect(partialErr.httpStatus).toBe(504)
    expect(partialErr.itemsPublished).toBe(19)
    expect(partialErr.itemsQuarantined).toBe(1)
    expect(partialErr.quarantinedRefs).toEqual(["kpt:p:0"])
    expect(partialErr.needsRevalidation).toBe(true)

    // Recovery call with 0 deltas hits POST /api/admin/vendor-sync/revalidate
    const recoveryUrls: string[] = []
    const recovery = await ingestVendorDelta({
      vendor: "kpt",
      exportedAtIso: "2026-12-23T09:30:00Z",
      packages: [pkgGood],
      tickets: [],
      prevHashes: {
        packages: {
          "sky:pkg:good": hashCanonicalItemWithMode(pkgGood, "pub"),
        },
        tickets: {},
        hotels: {},
      },
      summaryScanHealthy: false,
      forceRevalidate: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async (url) => {
        recoveryUrls.push(String(url))
        return new Response(
          JSON.stringify({ success: true, inventoryRevision: 43 }),
          { status: 200 }
        )
      },
      sleepFn: async () => undefined,
    })
    expect(recovery.needsRevalidation).toBe(false)
    expect(recoveryUrls).toEqual([
      "http://127.0.0.1:3000/api/admin/vendor-sync/revalidate",
    ])
  })

  it("classifies structured VendorFailureKind, separates churnedExternalIds 404, blocks CDP LocalCore on scheduled runs, and scrubs secrets prose-safely", async () => {
    const baseMs = Date.parse("2026-12-23T07:01:00.000Z") // 12:01 PKT (inside :59..:03 window)

    // Retry-After honored as Math.max(3600s, Retry-After + 120s)
    const wafRetry = classifyVendorError(
      Object.assign(new Error("HTTP 429 Too Many Requests"), {
        status: 429,
        retryAfterSeconds: 5000,
      }),
      { vendor: "skypass", nowMs: baseMs }
    )
    expect(wafRetry.failureKind).toBe("waf_cooldown")
    expect(wafRetry.shouldSetCooldown).toBe(true)
    expect(Date.parse(wafRetry.cooldownUntilIso!) - baseMs).toBe(
      (5000 + 120) * 1000
    )

    // SAER :59..:03 502 -> transient_reload (4m deferral, status "partial", no 60m ban)
    const saerReload = classifyVendorError(
      Object.assign(new Error("HTTP 502 Bad Gateway"), { status: 502 }),
      { vendor: "saer", nowMs: baseMs }
    )
    expect(saerReload.failureKind).toBe("transient_reload")
    expect(saerReload.status).toBe("partial")
    expect(saerReload.shouldSetCooldown).toBe(false)
    expect(Date.parse(saerReload.deferredUntilIso!) - baseMs).toBe(4 * 60_000)

    // End-to-end orchestrator telemetry for SAER :59..:03 502 logs status="partial" (NOT "failed")
    const reloadHome = makeTempDir("alramlah-reload-")
    const reloadPaths = resolveVendorSyncPaths({ homeDir: reloadHome })
    saveConfig(reloadPaths, { ...loadOrInitConfig(reloadPaths).config, enabled: true })
    const reloadTransport = createMcpTransport({ homeDir: reloadHome })
    reloadTransport.fetchSaerSummary = async () => {
      throw Object.assign(new Error("HTTP 502 Bad Gateway"), { status: 502 })
    }
    const telemetryPosts: Array<Record<string, unknown>> = []
    await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--vendor=saer"]),
      {
        homeDir: reloadHome,
        paths: reloadPaths,
        transport: reloadTransport,
        fetchLiveConfig: false,
        reportRunTelemetry: true,
        fetchImpl: async (url, init) => {
          if (String(url).endsWith("/api/admin/vendor-sync/runs")) {
            telemetryPosts.push(
              JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
            )
          }
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => baseMs,
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(telemetryPosts).toHaveLength(1)
    expect(telemetryPosts[0]).toMatchObject({
      vendor: "saer",
      status: "partial",
      failureKind: "transient_reload",
      httpStatus: 502,
      cooldownUntilIso: null,
    })
    const reloadState = loadOrInitState(reloadPaths).state
    expect(reloadState.vendors.saer.cooldownUntilIso).toBeNull()
    expect(reloadState.vendors.saer.deferredUntilIso).toBe(
      new Date(baseMs + 4 * 60_000).toISOString()
    )

    // Verify a partial transient_reload run does NOT raise a red "failed" Studio alert
    mockRouteState.adminSession = { user: { id: "admin-1", role: "super_admin" } }
    mockRouteState.distinctRuns = [
      {
        id: "saer-reload-run",
        runId: "r-saer-reload",
        supplierId: "sup-saer",
        supplierName: "SAER.PK",
        supplierCodePrefix: "SAR",
        vendorAdapter: "saer_mcp",
        triggerKind: "scheduled",
        phase: "phase1_fast",
        status: "partial",
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        httpStatus: 502,
        cooldownUntil: null,
        itemsFetched: 0,
        itemsChanged: 0,
        itemsPublished: 0,
        itemsStaged: 0,
        itemsQuarantined: 0,
        itemsClosed: 0,
        dropRatioPrev: null,
        dropRatioCurr: null,
        errorSummary: "HTTP 502 Bad Gateway",
        failureKind: "transient_reload",
        warningsJson: null,
      },
    ]
    const reloadControlPlane = await loadStudioSyncControlPlaneInternal()
    expect(
      reloadControlPlane.activeAlerts.filter((a) => a.supplierId === "sup-saer")
    ).toEqual([])

    // Local RPC timeout -> rpc_timeout (NO 60m ban)
    const rpcTimeout = classifyVendorError(
      Object.assign(new Error("timed out after 300000ms"), {
        code: "ETIMEDOUT",
        isLocalTimeout: true,
      }),
      { vendor: "skypass", nowMs: baseMs }
    )
    expect(rpcTimeout.failureKind).toBe("rpc_timeout")
    expect(rpcTimeout.shouldSetCooldown).toBe(false)

    // Auth expired & TOTP required
    expect(
      classifyVendorError(
        Object.assign(new Error("Redirected to /agent-login.php"), { status: 401 }),
        { vendor: "skypass", nowMs: baseMs }
      )
    ).toMatchObject({ failureKind: "auth_expired", shouldSetCooldown: false })
    expect(
      classifyVendorError(new Error("KPT 2FA TOTP verification required"), {
        vendor: "kpt",
        nowMs: baseMs,
      })
    ).toMatchObject({ failureKind: "totp_required", shouldSetCooldown: true })

    // churnedExternalIds (404) separated from failedFlightIds AND minLeadDays: 0 forwarded to exportDeepFlights
    const homeDir = makeTempDir("alramlah-mcp-")
    const cfg = resolveVendorMcpConfigs({ homeDir })
    fs.mkdirSync(cfg.saer.mcpHomeDir, { recursive: true })
    fs.writeFileSync(cfg.saer.tokenFile, "saer-local-token", "utf8")
    const capturedSaerRpcBodies: Array<Record<string, unknown>> = []
    const transport = createMcpTransport({
      homeDir,
      fetchImpl: async (url, init) => {
        if (String(url).endsWith("/api/health")) {
          return new Response(JSON.stringify({ name: "saer-mcp" }), { status: 200 })
        }
        if (typeof init?.body === "string") {
          capturedSaerRpcBodies.push(
            JSON.parse(init.body) as Record<string, unknown>
          )
        }
        return new Response(
          JSON.stringify({
            schemaVersion: "al-ramlah-vendor-sync/v2.1",
            vendor: "saer",
            exportedAtIso: "2026-12-23T08:00:00Z",
            packages: [],
            tickets: [],
            churnedExternalIds: ["FLT-404"],
            failedIds: ["FLT-404", "FLT-500"],
          }),
          { status: 200 }
        )
      },
    })
    const deep = await transport.fetchSaerDeepFlights(
      ["FLT-404", "FLT-500"],
      "2026-12-23"
    )
    expect(deep.churnedExternalIds).toEqual(["FLT-404"])
    expect(deep.failedFlightIds).toEqual(["FLT-500"])
    expect(capturedSaerRpcBodies[0]).toMatchObject({
      flightIds: ["FLT-404", "FLT-500"],
      minLeadDays: 0,
      todayPkt: "2026-12-23",
      departureDateFrom: "2026-12-23",
    })

    // CDP LocalCore blocked on scheduled runs (including ECONNREFUSED)
    const loaderSpy = vi.fn(async () => ({ exportAlramlah: async () => ({}) }))
    await expect(
      invokeMcpEndpoint(cfg.upsky, "exportAlramlah", {}, {
        isScheduledRun: true,
        fetchImpl: async () => {
          throw Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:8788"), {
            code: "ECONNREFUSED",
          })
        },
        localCoreLoader: loaderSpy,
      })
    ).rejects.toMatchObject({ code: "COORDINATOR_OFFLINE_CDP_BLOCKED" })
    expect(loaderSpy).not.toHaveBeenCalled()

    // Prose-safe scrubRunnerSecrets
    const scrubbed = scrubRunnerSecrets(
      'Auth token expired! headers x-skypass-token: sky_secret_123 x-kpt-token=kpt_secret_456 authorization: Bearer jwt_abc cookie: .ASPXAUTH=rawcookie123 api_key=my_key_999 LoginVerify.aspx?u=admin&p=pass'
    )
    expect(scrubbed).toContain("Auth token expired!")
    expect(scrubbed).not.toContain("sky_secret_123")
    expect(scrubbed).not.toContain("kpt_secret_456")
    expect(scrubbed).not.toContain("jwt_abc")
    expect(scrubbed).not.toContain("rawcookie123")
    expect(scrubbed).not.toContain("my_key_999")
    expect(scrubbed).not.toContain("u=admin")
  })

  it("prevents 09:01 PKT false runner_stale, flags 10:35 PKT stale, renders all 9 Studio alerts via DISTINCT ON without eviction, and aligns getSystemConfigHealthAction", async () => {
    // 09:01 PKT = 04:01 UTC -> only 1m active window elapsed since 09:00 PKT -> NOT stale!
    const pkt0901Ms = Date.parse("2026-12-23T04:01:00.000Z")
    const lastNight2250Iso = "2026-12-22T17:50:00.000Z" // 22:50 PKT previous day
    const morningCheck = evaluateVendorSyncRunnerStaleness({
      globalEnabled: true,
      latestRunAtIso: lastNight2250Iso,
      windowStartPkt: "09:00",
      windowEndPkt: "23:00",
      cadenceMinutes: 45,
      nowMs: pkt0901Ms,
    })
    expect(morningCheck.inActiveWindow).toBe(true)
    expect(morningCheck.isStale).toBe(false)

    // 10:35 PKT = 05:35 UTC -> 95m elapsed (> 2*45m = 90m) -> STALE!
    const pkt1035Ms = Date.parse("2026-12-23T05:35:00.000Z")
    const lateCheck = evaluateVendorSyncRunnerStaleness({
      globalEnabled: true,
      latestRunAtIso: lastNight2250Iso,
      windowStartPkt: "09:00",
      windowEndPkt: "23:00",
      cadenceMinutes: 45,
      nowMs: pkt1035Ms,
    })
    expect(lateCheck.inActiveWindow).toBe(true)
    expect(lateCheck.isStale).toBe(true)

    // Config health degrades vendor_sync to "partial" when alerts > 0 or runner is stale
    const staleConfig = evaluateSystemConfigHealth(
      { VENDOR_SYNC_TOKEN: TEST_SYNC_TOKEN } as NodeJS.ProcessEnv,
      {
        activeVendorAdaptersCount: 5,
        vendorSyncGlobalEnabled: true,
        vendorSyncAlertCount: 0,
        vendorSyncLatestRunAt: lastNight2250Iso,
        vendorSyncWindowStartPkt: "09:00",
        vendorSyncWindowEndPkt: "23:00",
        vendorSyncCadenceMinutes: 45,
        nowMs: pkt1035Ms,
      }
    )
    const vendorSyncSub = staleConfig.subsystems.find(
      (s) => s.id === "vendor_sync"
    )
    expect(vendorSyncSub?.status).toBe("partial")
    expect(vendorSyncSub?.ready).toBe(false)

    // DISTINCT ON anti-eviction: 25 recent SAER succeeded runs do NOT evict KPT totp_required, SkyPass auth_expired,
    // UpSky waf_cooldown, TFC drop_breaker, Jinnah partial_chunk_failure + coexisting discount_canary!
    mockRouteState.adminSession = {
      user: { id: "admin-1", role: "super_admin" },
    }
    const futureCooldown = new Date(Date.now() + 3600_000).toISOString()
    const recentIso = new Date(Date.now() - 60_000).toISOString()
    mockRouteState.recentRuns = Array.from({ length: 25 }, (_, idx) => ({
      id: `saer-run-${idx}`,
      runId: `r-saer-${idx}`,
      supplierId: "sup-saer",
      supplierName: "SAER.PK",
      supplierCodePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      triggerKind: "scheduled",
      phase: "phase1_fast",
      status: "succeeded",
      startedAt: recentIso,
      finishedAt: recentIso,
      httpStatus: 200,
      cooldownUntil: null,
      itemsFetched: 40,
      itemsChanged: 1,
      itemsPublished: 1,
      itemsStaged: 0,
      itemsQuarantined: 0,
      itemsClosed: 0,
      dropRatioPrev: null,
      dropRatioCurr: null,
      errorSummary: null,
      failureKind: null,
      warningsJson: null,
    }))
    mockRouteState.distinctRuns = [
      {
        ...mockRouteState.recentRuns[0],
        warningsJson: ["discount_canary drift: expected 16000 observed 0"],
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "kpt-old",
        supplierId: "sup-kpt",
        supplierName: "KPT Travels",
        vendorAdapter: "kpt_mcp",
        status: "cooldown",
        failureKind: "totp_required",
        cooldownUntil: futureCooldown,
        errorSummary: "2FA expired",
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "sky-old",
        supplierId: "sup-sky",
        supplierName: "SkyPass",
        vendorAdapter: "skypass_mcp",
        status: "failed",
        failureKind: "auth_expired",
        errorSummary: "401 login required",
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "upk-old",
        supplierId: "sup-upk",
        supplierName: "UpSky",
        vendorAdapter: "upsky_mcp",
        status: "cooldown",
        failureKind: "waf_cooldown",
        cooldownUntil: futureCooldown,
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "tfc-old",
        supplierId: "sup-tfc",
        supplierName: "TFC",
        vendorAdapter: "tfc_mcp",
        status: "drop_breaker",
        failureKind: "drop_breaker",
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "jnh-old",
        supplierId: "sup-jnh",
        supplierName: "Jinnah",
        vendorAdapter: "jinnah_mcp",
        status: "partial",
        failureKind: "partial_chunk_failure",
        warningsJson: ["discount_canary: roe drift"],
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "rhm-old",
        supplierId: "sup-rhm",
        supplierName: "Rahimia",
        vendorAdapter: "rahimia_mcp",
        status: "failed",
        failureKind: null,
      },
      {
        ...mockRouteState.recentRuns[0],
        id: "gen-cd",
        supplierId: "sup-gen",
        supplierName: "Generic Cooldown",
        vendorAdapter: "saer_mcp",
        status: "cooldown",
        failureKind: null,
        cooldownUntil: futureCooldown,
      },
    ]

    const controlPlane = await loadStudioSyncControlPlaneInternal()
    const kinds = new Set(controlPlane.activeAlerts.map((a) => a.kind))
    expect(kinds.has("totp_required")).toBe(true)
    expect(kinds.has("auth_expired")).toBe(true)
    expect(kinds.has("waf_cooldown")).toBe(true)
    expect(kinds.has("drop_breaker")).toBe(true)
    expect(kinds.has("partial_chunk_failure")).toBe(true)
    expect(kinds.has("discount_canary")).toBe(true)
    expect(kinds.has("failed")).toBe(true)
    expect(kinds.has("cooldown")).toBe(true)

    // Jinnah has BOTH partial_chunk_failure AND discount_canary coexisting
    const jinnahAlerts = controlPlane.activeAlerts.filter(
      (a) => a.supplierId === "sup-jnh"
    )
    expect(jinnahAlerts.map((a) => a.kind).sort()).toEqual([
      "discount_canary",
      "partial_chunk_failure",
    ])

    // getSystemConfigHealthAction forwards alerts and marks vendor_sync partial
    const healthRes = await getSystemConfigHealthAction()
    expect(healthRes.success).toBe(true)
    const vs = healthRes.data.subsystems.find((s) => s.id === "vendor_sync")
    expect(vs?.status).toBe("partial")
    expect(
      vs?.checks.find((c) => c.key === "VENDOR_SYNC_ALERTS_CLEAR")?.configured
    ).toBe(false)
  })

  it("enforces 401/403 AuthZ on POST /api/admin/vendor-sync/revalidate and /publish-staged plus UUID keyset pagination", async () => {
    // 1. Unauthenticated -> 401
    mockRouteState.adminSession = null
    const revUnauth = await revalidatePost(
      new Request("http://127.0.0.1:3000/api/admin/vendor-sync/revalidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packagesMutated: true }),
      })
    )
    expect(revUnauth.status).toBe(401)

    const pubUnauth = await publishStagedPost(
      new Request("http://127.0.0.1:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    )
    expect(pubUnauth.status).toBe(401)

    // 2. Staff session -> 403
    mockRouteState.adminSession = { user: { id: "staff-1", role: "staff" } }
    const revStaff = await revalidatePost(
      new Request("http://127.0.0.1:3000/api/admin/vendor-sync/revalidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packagesMutated: true }),
      })
    )
    expect(revStaff.status).toBe(403)

    const pubStaff = await publishStagedPost(
      new Request("http://127.0.0.1:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    )
    expect(pubStaff.status).toBe(403)

    // 3. Valid bearer token -> 200 for /revalidate (bumps inventoryRevision)
    mockRouteState.adminSession = null
    const revOk = await revalidatePost(
      new Request("http://127.0.0.1:3000/api/admin/vendor-sync/revalidate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({
          packagesMutated: true,
          ticketsMutated: true,
          hotelsMutated: true,
          reason: "test_revalidate",
        }),
      })
    )
    expect(revOk.status).toBe(200)
    const revBody = (await revOk.json()) as {
      success: boolean
      inventoryRevision: number
      revalidatedTags: string[]
    }
    expect(revBody.success).toBe(true)
    expect(revBody.inventoryRevision).toBe(43)
    expect(revBody.revalidatedTags.length).toBeGreaterThanOrEqual(4)

    // 4. Keyset pagination on /publish-staged: cursor skips normalizeExistingPrefixes
    const cursorUuid = "11111111-1111-4111-8111-111111111111"
    const pubOk = await publishStagedPost(
      new Request("http://127.0.0.1:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({
          itemKind: "umrah_package",
          maxItems: 50,
          cursor: cursorUuid,
          normalizeExistingPrefixes: true,
        }),
      })
    )
    expect(pubOk.status).toBe(200)
    const pubBody = (await pubOk.json()) as {
      success: boolean
      published: number
      hasMore: boolean
      nextCursor: string | null
    }
    expect(pubBody).toMatchObject({
      success: true,
      published: 3,
      hasMore: true,
      nextCursor: "22222222-2222-4222-8222-222222222222",
    })
    expect(mockRouteState.autoPublishCalls[0]).toMatchObject({
      itemKind: "umrah_package",
      maxItems: 50,
      cursor: cursorUuid,
      normalizeExistingPrefixes: false, // suppressed when cursor is set!
    })
  })

  it("bumps inventory_revision and invalidates flight matrix + inventory SEO tags when upsertSupplier changes isActive or softDeactivateSupplier runs", async () => {
    const supplierId = "33333333-3333-4333-8333-333333333333"
    mockRouteState.adminSession = {
      user: { id: "admin-1", role: "super_admin" },
    }
    mockRouteState.suppliers = [
      {
        id: supplierId,
        name: "UpSky",
        slug: "upsky",
        codePrefix: "UPK",
        vendorAdapter: "upsky_mcp",
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
        commissionDeductionPkr: 22_000,
        supportsCommissionDeduction: true,
        autoUpdatePublishedOnSync: true,
        isActive: true,
      },
    ]

    // 1. Editing non-active metadata without flipping isActive does NOT bump revision / inventory tags
    const sameActiveRes = await upsertSupplier({
      id: supplierId,
      name: "UpSky Travels",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 22_000,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    })
    expect(sameActiveRes.success).toBe(true)
    expect(vi.mocked(bumpInventoryRevisionTx)).not.toHaveBeenCalled()
    expect(vi.mocked(revalidateInventorySeoPaths)).not.toHaveBeenCalled()

    // 2. Flipping isActive true -> false bumps inventoryRevision + invalidates caches + inventory SEO paths
    vi.mocked(invalidateFlightMatrixCache).mockClear()
    const toggledRes = await upsertSupplier({
      id: supplierId,
      name: "UpSky Travels",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 22_000,
      autoUpdatePublishedOnSync: true,
      isActive: false,
    })
    expect(toggledRes.success).toBe(true)
    expect(vi.mocked(bumpInventoryRevisionTx)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(invalidateFlightMatrixCache)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(revalidateInventorySeoPaths)).toHaveBeenCalledWith({
      packagesMutated: true,
      ticketsMutated: true,
      hotelsMutated: false,
    })

    // 3. deleteSupplier -> softDeactivateSupplier (referenced supplier) bumps revision + invalidates caches + inventory SEO paths
    vi.mocked(bumpInventoryRevisionTx).mockClear()
    vi.mocked(invalidateFlightMatrixCache).mockClear()
    vi.mocked(revalidateInventorySeoPaths).mockClear()
    mockRouteState.vendorSyncItemsRefCount = 3
    const softDelRes = await deleteSupplier(supplierId)
    expect(softDelRes.softDeleted).toBe(true)
    expect(vi.mocked(bumpInventoryRevisionTx)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(invalidateFlightMatrixCache)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(revalidateInventorySeoPaths)).toHaveBeenCalledWith({
      packagesMutated: true,
      ticketsMutated: true,
      hotelsMutated: false,
    })
  })

  it("extractResponseMetrics maps real server keys (autoUpdated*, closedMissing*) without double-counting and preserves legacy fallbacks on partial chunk errors", async () => {
    // 1. Exact real POST /api/admin/vendor-sync response keys
    const realMetrics = extractResponseMetrics({
      success: true,
      stagedPackages: 6,
      stagedTickets: 1,
      autoPublishedPackages: 4,
      autoUpdatedPackages: 5,
      autoPublishedTickets: 2,
      autoUpdatedTickets: 3,
      closedMissingPackages: 3,
      closedMissingDepartures: 3,
      closedMissingTickets: 2,
      quarantinedCount: 2,
      quarantinedRefs: ["ref-q-1", "ref-q-2"],
    })
    expect(realMetrics).toEqual({
      itemsPublished: 14,
      itemsStaged: 7,
      itemsQuarantined: 2,
      itemsClosed: 5,
      quarantinedRefs: ["ref-q-1", "ref-q-2"],
    })

    // 2. Departure-only closures still count via closedMissingDepartures
    expect(
      extractResponseMetrics({
        closedMissingPackages: 0,
        closedMissingDepartures: 2,
        closedMissingTickets: 1,
      }).itemsClosed
    ).toBe(3)

    // 3. Legacy fallback keys + array quarantinedItems inside nested summary
    const legacyMetrics = extractResponseMetrics({
      summary: {
        updatedPublishedPackages: 2,
        updatedPublishedTickets: 1,
        packagesStaged: 3,
        ticketsStaged: 4,
        reconciledPackagesClosed: 2,
        reconciledTicketsClosed: 1,
        closedPackages: 1,
        closedTickets: 2,
        quarantinedItems: [{ ref: "q-a" }, { ref: "q-b" }],
      },
    })
    expect(legacyMetrics).toEqual({
      itemsPublished: 3,
      itemsStaged: 7,
      itemsQuarantined: 2,
      itemsClosed: 6,
      quarantinedRefs: [],
    })

    // 4. End-to-end partial failure in ingestVendorDelta preserves real-key published/staged/closed counts
    const pkgs25 = Array.from({ length: 25 }, (_, i) => makePkg(`saer:m:${i}`))
    let chunkCall = 0
    let caught: unknown = null
    try {
      await ingestVendorDelta({
        vendor: "saer",
        exportedAtIso: "2026-12-23T10:00:00Z",
        packages: pkgs25,
        tickets: [],
        prevHashes: { packages: {}, tickets: {}, hotels: {} },
        summaryScanHealthy: true,
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        fetchImpl: async () => {
          chunkCall += 1
          if (chunkCall === 1) {
            return new Response(
              JSON.stringify({
                success: true,
                autoPublishedPackages: 3,
                autoUpdatedPackages: 14,
                autoUpdatedTickets: 2,
                stagedPackages: 1,
                closedMissingPackages: 4,
                closedMissingDepartures: 4,
                closedMissingTickets: 3,
                quarantinedCount: 1,
                quarantinedRefs: ["saer:m:0"],
              }),
              { status: 200 }
            )
          }
          return new Response(JSON.stringify({ error: "Gateway timeout" }), {
            status: 504,
          })
        },
        sleepFn: async () => undefined,
      })
    } catch (err) {
      caught = err
    }
    expect(caught).toBeInstanceOf(DeltaIngestionError)
    const err = caught as DeltaIngestionError
    expect(err.itemsPublished).toBe(19)
    expect(err.itemsStaged).toBe(1)
    expect(err.itemsClosed).toBe(7)
    expect(err.itemsQuarantined).toBe(1)
    expect(err.quarantinedRefs).toEqual(["saer:m:0"])
  })

  it("never posts telemetry to /api/admin/vendor-sync/runs or mutates state.json on --dry-run", async () => {
    const homeDir = makeTempDir("alramlah-dryrun-")
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    const initialLastRunIso = "2026-12-22T12:00:00.000Z"
    const { state } = loadOrInitState(paths)
    state.roundRobinCursor = 3
    state.vendors.saer.lastRunAtIso = initialLastRunIso
    state.lastRunSummary = null
    saveState(paths, state)
    const rawStateBefore = fs.readFileSync(paths.stateFile, "utf8")

    const transport = createMcpTransport({ homeDir })
    transport.fetchSaerSummary = async () => ({
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "saer",
      exportedAtIso: "2026-12-23T08:00:00.000Z",
      packages: [makePkg("saer:flight:DRY-1")],
      tickets: [makeTkt("saer-tix:DRY-1")],
      ticketsComplete: true,
    })
    transport.fetchSaerDeepFlights = async () => ({
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "saer",
      exportedAtIso: "2026-12-23T08:01:00.000Z",
      packages: [makePkg("saer:flight:DRY-1")],
      tickets: [],
      expandedFlightIds: ["DRY-1"],
      failedFlightIds: [],
      ticketsComplete: true,
    })

    const postedUrls: string[] = []
    const res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer", "--dry-run"]),
      {
        homeDir,
        paths,
        transport,
        fetchLiveConfig: false,
        reportRunTelemetry: true,
        fetchImpl: async (url) => {
          postedUrls.push(String(url))
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => Date.parse("2026-12-23T08:00:00.000Z"),
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )

    expect(res.ok).toBe(true)
    expect(res.exitCode).toBe(0)
    expect(res.outcomes.saer?.status).toBe("synced")
    // Zero HTTP posts to either /api/admin/vendor-sync or /api/admin/vendor-sync/runs
    expect(postedUrls).toEqual([])
    // state.json on disk is 100% untouched (cursor, lastRunAtIso, itemHashes, lastRunSummary)
    expect(fs.readFileSync(paths.stateFile, "utf8")).toBe(rawStateBefore)
    const stateAfter = loadOrInitState(paths).state
    expect(stateAfter.roundRobinCursor).toBe(3)
    expect(stateAfter.vendors.saer.lastRunAtIso).toBe(initialLastRunIso)
    expect(stateAfter.lastRunSummary).toBeNull()
  })

  it("isolates SAER optional hotel-stays & land-only probe errors into secondaryWarnings (partial telemetry, no cooldown, core reconciliation preserved, zero red Studio failed alert)", async () => {
    const homeDir = makeTempDir("alramlah-saer-sec-")
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    const nowMs = Date.parse("2026-12-23T08:30:00.000Z")
    const transport = createMcpTransport({ homeDir })
    transport.fetchSaerSummary = async () => ({
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "saer",
      exportedAtIso: new Date(nowMs).toISOString(),
      packages: [makePkg("saer:flight:CORE-1")],
      tickets: [makeTkt("saer-tix:CORE-1")],
      ticketsComplete: true,
    })
    transport.fetchSaerDeepFlights = async () => ({
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "saer",
      exportedAtIso: new Date(nowMs).toISOString(),
      packages: [makePkg("saer:flight:CORE-1")],
      tickets: [],
      expandedFlightIds: ["CORE-1"],
      failedFlightIds: [],
      ticketsComplete: true,
    })
    transport.fetchSaerLandPackages = async () => {
      throw Object.assign(new Error("HTTP 422 Unprocessable Entity"), {
        status: 422,
      })
    }
    transport.fetchSaerHotelStays = async () => {
      throw Object.assign(new Error("HTTP 400 Bad Request"), { status: 400 })
    }

    const syncPosts: Array<Record<string, unknown>> = []
    const telemetryPosts: Array<Record<string, unknown>> = []

    const res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport,
        fetchLiveConfig: false,
        reportRunTelemetry: true,
        fetchImpl: async (url, init) => {
          const urlStr = String(url)
          const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<
            string,
            unknown
          >
          if (urlStr.endsWith("/api/admin/vendor-sync/runs")) {
            telemetryPosts.push(parsed)
            return new Response(JSON.stringify({ success: true }), {
              status: 200,
            })
          }
          syncPosts.push(parsed)
          const pkgCount = Array.isArray(parsed.packages)
            ? parsed.packages.length
            : 0
          const tktCount = Array.isArray(parsed.tickets)
            ? parsed.tickets.length
            : 0
          return new Response(
            JSON.stringify({
              success: true,
              autoPublishedPackages: pkgCount,
              autoPublishedTickets: tktCount,
            }),
            { status: 200 }
          )
        },
        nowFn: () => nowMs,
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )

    // Core run succeeds (not error!), secondary probe warnings captured cleanly
    expect(res.ok).toBe(true)
    expect(res.exitCode).toBe(0)
    expect(res.outcomes.saer?.status).toBe("synced")
    expect(res.outcomes.saer?.secondaryWarnings).toHaveLength(2)
    expect(
      res.outcomes.saer?.secondaryWarnings?.some((w) =>
        /land-only probe failed.*422/i.test(w)
      )
    ).toBe(true)
    expect(
      res.outcomes.saer?.secondaryWarnings?.some((w) =>
        /hotel-stays probe failed.*400/i.test(w)
      )
    ).toBe(true)

    // Core packages & tickets were posted AND reconciled on final chunk (reconcileLandOnly stays false!)
    expect(syncPosts.length).toBeGreaterThanOrEqual(1)
    const lastSyncPost = syncPosts[syncPosts.length - 1]
    expect(lastSyncPost?.reconciliation).toMatchObject({
      activePackageRefs: ["saer:flight:CORE-1"],
      activeTicketRefs: ["saer-tix:CORE-1"],
      reconcileWithFlight: true,
      reconcileLandOnly: false,
      reconcileTickets: true,
    })

    // No cooldown or failure ban recorded on SAER state
    const stateAfter = loadOrInitState(paths).state
    expect(stateAfter.vendors.saer.cooldownUntilIso).toBeNull()
    expect(stateAfter.vendors.saer.lastFailureKind).toBeNull()
    expect(stateAfter.saerCursor.lastLandPackagesAtIso).toBeNull()
    expect(stateAfter.saerCursor.lastHotelStaysAtIso).toBeNull()

    // Telemetry records status="partial" (NOT "failed"!), failureKind=null, itemsPublished=2, warningsJson populated
    expect(telemetryPosts).toHaveLength(1)
    expect(telemetryPosts[0]).toMatchObject({
      vendor: "saer",
      status: "partial",
      failureKind: null,
      cooldownUntilIso: null,
      itemsPublished: 2,
    })
    const warns = telemetryPosts[0]?.warningsJson as string[]
    expect(warns.some((w) => /land-only probe failed/i.test(w))).toBe(true)
    expect(warns.some((w) => /hotel-stays probe failed/i.test(w))).toBe(true)

    // Studio Control Plane does NOT raise a red "failed" or "cooldown" alert for this partial run
    mockRouteState.adminSession = {
      user: { id: "admin-1", role: "super_admin" },
    }
    mockRouteState.distinctRuns = [
      {
        id: "saer-sec-partial",
        runId: String(telemetryPosts[0]?.runId ?? "r-saer-sec"),
        supplierId: "sup-saer",
        supplierName: "SAER.PK",
        supplierCodePrefix: "SAR",
        vendorAdapter: "saer_mcp",
        triggerKind: "manual",
        phase: "reconcile",
        status: "partial",
        startedAt: new Date(nowMs).toISOString(),
        finishedAt: new Date(nowMs).toISOString(),
        httpStatus: null,
        cooldownUntil: null,
        itemsFetched: 2,
        itemsChanged: 2,
        itemsPublished: 2,
        itemsStaged: 0,
        itemsQuarantined: 0,
        itemsClosed: 0,
        dropRatioPrev: null,
        dropRatioCurr: null,
        errorSummary: null,
        failureKind: null,
        warningsJson: warns,
      },
    ]
    const controlPlane = await loadStudioSyncControlPlaneInternal()
    expect(
      controlPlane.activeAlerts.filter((a) => a.supplierId === "sup-saer")
    ).toEqual([])
  })
})
