// covers: E-030, E-033, E-037, E-038
import "../setup/hermetic-env"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it, vi } from "vitest"

const mockState = vi.hoisted(() => ({
  revalidateTagCalls: [] as Array<{ tag: string; profile: unknown }>,
  revalidatePathCalls: [] as Array<{ path: string; type?: string }>,
  afterCallbacks: [] as Array<() => unknown>,
  ingestSummary: {
    vendor: "saer" as const,
    supplierId: "sup-saer-test",
    supplierName: "SAER.PK",
    stagedPackages: 0,
    stagedPackageOptions: 0,
    autoUpdatedPackages: 0,
    autoPublishedPackages: 0,
    stagedTickets: 0,
    autoUpdatedTickets: 0,
    autoPublishedTickets: 0,
    syncedHotels: 0,
    syncedVisas: 0,
    syncedTransports: 0,
    closedMissingPackages: 0,
    closedMissingDepartures: 0,
    closedMissingTickets: 0,
  },
}))

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn((tag: string, profile?: unknown) => {
    mockState.revalidateTagCalls.push({ tag, profile })
  }),
  revalidatePath: vi.fn((targetPath: string, type?: string) => {
    mockState.revalidatePathCalls.push({ path: targetPath, type })
  }),
}))

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server")
  return {
    ...actual,
    after: vi.fn((cb: () => unknown) => {
      mockState.afterCallbacks.push(cb)
    }),
  }
})

vi.mock("@/db", () => ({
  withTransaction: vi.fn(
    async <T,>(cb: (tx: Record<string, never>) => Promise<T>): Promise<T> =>
      cb({})
  ),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async () => undefined),
}))

vi.mock("@/lib/domain/inventory-revision", () => ({
  bumpInventoryRevisionTx: vi.fn(async () => 42),
  getCurrentInventoryRevision: vi.fn(async () => 42),
}))

vi.mock("@/lib/auth-guard", () => ({
  getAuthenticatedAdminOrNull: vi.fn(async () => null),
}))

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 59,
    retryAfterSec: 0,
  })),
  extractClientIp: vi.fn(() => "127.0.0.1"),
}))

vi.mock("@/lib/domain/vendor-sync", () => ({
  ingestVendorSyncPayloadTx: vi.fn(async () => ({ ...mockState.ingestSummary })),
}))

import { POST as revalidatePostRoute } from "@/app/api/admin/vendor-sync/revalidate/route"
import { POST as vendorSyncPostRoute } from "@/app/api/admin/vendor-sync/route"
import { PUBLIC_CACHE_TAGS } from "@/lib/seo/cache-tags"
import {
  buildInstallScheduledTaskScript,
  buildScheduledTaskArguments,
  computeSaerPriceFingerprint,
  computeVendorDelta,
  encodePowerShellCommand,
  executeVendorSyncCommand,
  ingestVendorDelta,
  installScheduledTask,
  loadDeepCache,
  loadOrInitConfig,
  loadOrInitState,
  parseVendorSyncCliArgs,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  saveConfig,
  saveDeepCache,
  saveState,
  triggerNextjsCacheRevalidation,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
  type SaerExportPayload,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const TEST_SYNC_TOKEN = "audit_remediation_vendor_sync_token_0123456789"

const createdTempDirs: string[] = []

function makeTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alramlah-remed-runner-"))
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
  mockState.revalidateTagCalls = []
  mockState.revalidatePathCalls = []
  mockState.afterCallbacks = []
  mockState.ingestSummary = {
    vendor: "saer",
    supplierId: "sup-saer-test",
    supplierName: "SAER.PK",
    stagedPackages: 0,
    stagedPackageOptions: 0,
    autoUpdatedPackages: 0,
    autoPublishedPackages: 0,
    stagedTickets: 0,
    autoUpdatedTickets: 0,
    autoPublishedTickets: 0,
    syncedHotels: 0,
    syncedVisas: 0,
    syncedTransports: 0,
    closedMissingPackages: 0,
    closedMissingDepartures: 0,
    closedMissingTickets: 0,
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
  }
): AlRamlahVendorSyncPackageV2 {
  const seats = options?.seats ?? 25
  const quad = options?.quad ?? 285_000
  const hotelCount = options?.hotelCount ?? 3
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
  category: AlRamlahVendorSyncTicketV2["category"] = "umrah",
  upstreamSource = "upsky"
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: ref,
    upstreamSource,
    category,
    isRoundTrip: category === "umrah",
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED",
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
      adult: 92_000,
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

describe("Remediation Regression Suite: Runner & Cache Revalidation (E-033, E-030, E-037, E-038)", () => {
  describe("E-033: Win32 Task Scheduler -EncodedCommand & Pre-Jitter Soft Deadline", () => {
    it("encodes Task Scheduler inner command with UTF-16LE base64 -EncodedCommand (zero -Command quoting corruption)", () => {
      const built = buildScheduledTaskArguments(
        "C:\\Users\\O'Brien\\al-ramlah-travels\\web",
        {
          nodeExecPath: "C:\\Program Files\\nodejs\\node.exe",
          tsxCliPath:
            "C:\\Users\\O'Brien\\al-ramlah-travels\\web\\node_modules\\tsx\\dist\\cli.mjs",
          confirmTargetHost: "alramlahtravels.com",
        }
      )

      expect(built.psArgs).toContain(
        "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand "
      )
      expect(built.psArgs).not.toContain("-Command")
      expect(built.psArgs).not.toContain("'")
      expect(built.psArgs).not.toContain('"')

      const decoded = Buffer.from(built.encodedCommand, "base64").toString(
        "utf16le"
      )
      expect(decoded).toBe(built.innerCommand)
      expect(decoded).toContain("& 'C:\\Program Files\\nodejs\\node.exe'")
      expect(decoded).toContain("O''Brien")
      expect(decoded).toContain("'run' '--scheduled' '--confirm-target=alramlahtravels.com'")

      const installScript = buildInstallScheduledTaskScript(WEB_ROOT, {
        nodeExecPath: "C:\\Program Files\\nodejs\\node.exe",
        tsxCliPath: path.join(WEB_ROOT, "node_modules", "tsx", "dist", "cli.mjs"),
        confirmTargetHost: "alramlahtravels.com",
      })
      expect(installScript).not.toContain("-Command")
      expect(installScript).toContain("-EncodedCommand ")
      expect(installScript).toContain("New-TimeSpan -Minutes 42")

      const capturedCalls: Array<{ file: string; args: string[] }> = []
      installScheduledTask({
        webDir: WEB_ROOT,
        platform: "win32",
        confirmTargetHost: "alramlahtravels.com",
        execCommand: (file, args) => {
          capturedCalls.push({ file, args })
          if (file === "powershell.exe") {
            return { status: 0, stdout: "", stderr: "" }
          }
          return {
            status: 0,
            stdout: "TaskName: \\AlRamlah-VendorDripSync\nStatus: Ready\n",
            stderr: "",
          }
        },
      })
      const psCall = capturedCalls.find((c) => c.file === "powershell.exe")
      expect(psCall).toBeDefined()
      expect(psCall!.args).toContain("-EncodedCommand")
      expect(psCall!.args).not.toContain("-Command")
      const b64Idx = psCall!.args.indexOf("-EncodedCommand") + 1
      const decodedInstaller = Buffer.from(
        psCall!.args[b64Idx]!,
        "base64"
      ).toString("utf16le")
      expect(decodedInstaller).toContain("Register-ScheduledTask")
      expect(decodedInstaller).toContain("-EncodedCommand ")
    })

    it.runIf(process.platform === "win32")(
      "empirically executes node.exe via real powershell.exe -EncodedCommand and returns stdout WIN32_SCHEDULER_OK (exit 0)",
      () => {
        const psSingleQuote = (val: string) => `'${val.replace(/'/g, "''")}'`
        const probeInnerCommand = `& ${psSingleQuote(process.execPath)} '-e' ${psSingleQuote("process.stdout.write('WIN32_SCHEDULER_OK')")}`
        const encoded = encodePowerShellCommand(probeInnerCommand)

        const result = spawnSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-ExecutionPolicy",
            "Bypass",
            "-EncodedCommand",
            encoded,
          ],
          {
            encoding: "utf8",
            windowsHide: true,
            timeout: 20_000,
          }
        )

        expect(result.error).toBeUndefined()
        expect(result.status).toBe(0)
        expect(result.stdout).toBe("WIN32_SCHEDULER_OK")

        // Also empirically run the exact psArgs generated by buildScheduledTaskArguments
        // using a benign temp probe script in a space-containing directory (never installs a task!)
        const tempRoot = makeTempHome()
        const spacedDir = path.join(tempRoot, "dir with spaces")
        fs.mkdirSync(spacedDir, { recursive: true })
        const probeMjs = path.join(spacedDir, "probe-tsx.mjs")
        fs.writeFileSync(
          probeMjs,
          "process.stdout.write('WIN32_ARGS:' + process.argv.slice(2).join('|'))\n",
          "utf8"
        )
        const built = buildScheduledTaskArguments(spacedDir, {
          nodeExecPath: process.execPath,
          tsxCliPath: probeMjs,
          confirmTargetHost: "alramlahtravels.com",
        })
        const builtRes = spawnSync("powershell.exe", built.psArgs.split(" "), {
          encoding: "utf8",
          windowsHide: true,
          timeout: 20_000,
        })
        expect(builtRes.error).toBeUndefined()
        expect(builtRes.status).toBe(0)
        expect(builtRes.stdout).toBe(
          `WIN32_ARGS:${path.resolve(spacedDir, "scripts", "vendor-sync.ts")}|run|--scheduled|--confirm-target=alramlahtravels.com`
        )
      }
    )

    it("anchors runDeadlineAtMs BEFORE 0-8m startup jitter so total wall time stays strictly <= 38m under PT42M", async () => {
      const homeDir = makeTempHome()
      const paths = resolveVendorSyncPaths({ homeDir })
      const { config } = loadOrInitConfig(paths)
      saveConfig(paths, { ...config, enabled: true })

      // Start at 12:00 PKT; jitter consumes ~8m (479.5s); vendor 1 consumes 31m -> total wall time = 39m >= 38m!
      // Post-jitter elapsed is only 31m (< 38m), so if deadline were wrongly anchored AFTER jitter, tfc would run.
      let clockMs = Date.parse("2026-12-08T07:00:00.000Z")
      const calledVendors: string[] = []
      const jitterObserved: number[] = []

      const transport = createFakeTransport(
        {
          fetchUpskySummary: async () => {
            calledVendors.push("upsky")
            clockMs += 35 * 60 * 1000
            return {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "upsky",
              exportedAtIso: new Date(clockMs).toISOString(),
              packages: [],
              tickets: [],
            }
          },
          fetchTfcSummary: async () => {
            calledVendors.push("tfc")
            return {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "tfctours",
              exportedAtIso: new Date(clockMs).toISOString(),
              packages: [],
              tickets: [],
            }
          },
        },
        homeDir
      )

      const res = await executeVendorSyncCommand(
        parseVendorSyncCliArgs(["run", "--scheduled"]),
        {
          homeDir,
          paths,
          transport,
          nowFn: () => clockMs,
          randomFn: () => 0.999, // ~8m startup jitter (479,520ms)
          sleepFn: async (ms) => {
            jitterObserved.push(ms)
            clockMs += ms
          },
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: TEST_SYNC_TOKEN,
          logOutput: () => undefined,
        }
      )

      expect(res.ok).toBe(true)
      // Spec 0068 AC-4: scheduled startup jitter is capped at 3m (180_000ms) with 34m post-jitter deadline
      expect(jitterObserved[0]).toBeGreaterThan(2.5 * 60 * 1000)
      expect(jitterObserved[0]).toBeLessThanOrEqual(3 * 60 * 1000)
      expect(calledVendors).toEqual(["upsky"])

      // Sanity check: when jitter (7m) + vendor 1 (29m) = 36m (< 38m), vendor 2 DOES start
      const homeDir2 = makeTempHome()
      const paths2 = resolveVendorSyncPaths({ homeDir: homeDir2 })
      saveConfig(paths2, { ...loadOrInitConfig(paths2).config, enabled: true })
      let clock2 = Date.parse("2026-12-08T07:00:00.000Z")
      const called2: string[] = []
      const res2 = await executeVendorSyncCommand(
        parseVendorSyncCliArgs(["run", "--scheduled"]),
        {
          homeDir: homeDir2,
          paths: paths2,
          transport: createFakeTransport(
            {
              fetchUpskySummary: async () => {
                called2.push("upsky")
                clock2 += 29 * 60 * 1000
                return {
                  schemaVersion: "al-ramlah-vendor-sync/v2",
                  vendor: "upsky",
                  exportedAtIso: new Date(clock2).toISOString(),
                  packages: [],
                  tickets: [],
                }
              },
              fetchTfcSummary: async () => {
                called2.push("tfc")
                clock2 += 6 * 60 * 1000
                return {
                  schemaVersion: "al-ramlah-vendor-sync/v2",
                  vendor: "tfctours",
                  exportedAtIso: new Date(clock2).toISOString(),
                  packages: [],
                  tickets: [],
                }
              },
              fetchSaerSummary: async () => {
                called2.push("saer")
                clock2 += 6 * 60 * 1000 // Total post-jitter 35m >= 34m -> remaining vendors deferred
                return {
                  schemaVersion: "al-ramlah-vendor-sync/v2",
                  vendor: "saer",
                  exportedAtIso: new Date(clock2).toISOString(),
                  packages: [],
                  tickets: [],
                  ticketsComplete: true,
                }
              },
            },
            homeDir2
          ),
          nowFn: () => clock2,
          randomFn: () => 0.875, // ~2.6m startup jitter (157,500ms)
          sleepFn: async (ms) => {
            clock2 += ms
          },
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: TEST_SYNC_TOKEN,
          logOutput: () => undefined,
        }
      )
      expect(res2.ok).toBe(true)
      expect(called2).toEqual(["upsky", "saer"])
    })
  })

  describe("E-030: SAER Bootstrap saerPhase2Only Fingerprint Preservation", () => {
    it("preserves Wave-0 3-row summary priceFingerprint across bootstrap Wave 1+ so next cycle has 0 false changed_price re-expansions", async () => {
      const homeDir = makeTempHome()
      const paths = resolveVendorSyncPaths({ homeDir })
      const summaryPkgs = Array.from({ length: 15 }, (_, idx) =>
        makeSaerPackage(
          `FLT-BOOT-${String(idx + 1).padStart(2, "0")}`,
          addDays("2026-12-10", idx),
          { hotelCount: 3 }
        )
      )
      const expectedSummaryFpByFid = new Map(
        summaryPkgs.map((pkg, idx) => [
          `FLT-BOOT-${String(idx + 1).padStart(2, "0")}`,
          computeSaerPriceFingerprint(pkg),
        ])
      )

      const deepBatches: string[][] = []
      const transport = createFakeTransport(
        {
          fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "saer",
            exportedAtIso: "2026-12-08T07:00:00.000Z",
            packages: summaryPkgs,
            tickets: [],
            ticketsComplete: true,
          }),
          fetchSaerDeepFlights: async (flightIds): Promise<SaerExportPayload> => {
            deepBatches.push([...flightIds])
            return {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "saer",
              exportedAtIso: "2026-12-08T07:01:00.000Z",
              packages: flightIds.map((fid) => {
                const base = summaryPkgs.find(
                  (p) => p.flightGroupKey === `saer:flight:${fid}`
                )!
                return makeSaerPackage(fid, base.outboundFlight!.departureDate, {
                  hotelCount: 20, // Expanded deep payload has far more options than 3-row summary!
                })
              }),
              tickets: [],
              expandedFlightIds: [...flightIds],
              failedFlightIds: [],
              ticketsComplete: true,
            }
          },
        },
        homeDir
      )

      const nowMs = Date.parse("2026-12-08T07:00:00.000Z")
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
          sleepFn: async () => undefined,
          randomFn: () => 0.5,
          nowFn: () => nowMs,
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: TEST_SYNC_TOKEN,
          logOutput: () => undefined,
        }
      )

      expect(bootRes.ok).toBe(true)
      expect(deepBatches).toHaveLength(2) // Wave 0 (10) + Wave 1 saerPhase2Only (5)
      expect(deepBatches[0]).toHaveLength(10)
      expect(deepBatches[1]).toHaveLength(5)

      const stateAfterBootstrap = loadOrInitState(paths).state
      const deepCacheAfterBootstrap = loadDeepCache(paths)
      for (const [fid, expectedFp] of expectedSummaryFpByFid.entries()) {
        expect(deepCacheAfterBootstrap[fid]?.pkg.hotelOptions).toHaveLength(20)
        const deepFp = computeSaerPriceFingerprint(
          deepCacheAfterBootstrap[fid]!.pkg
        )
        expect(deepFp).not.toBe(expectedFp)
        expect(stateAfterBootstrap.saerQueue.flights[fid]?.priceFingerprint).toBe(
          expectedFp
        )
      }

      // Next scheduled cycle 45 minutes later with IDENTICAL Phase-1 summary must trigger ZERO Phase-2 calls!
      const nextCycleRes = await executeVendorSyncCommand(
        parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
        {
          homeDir,
          paths,
          transport,
          fetchImpl: async () =>
            new Response(JSON.stringify({ ok: true }), { status: 200 }),
          sleepFn: async () => undefined,
          nowFn: () => nowMs + 45 * 60_000,
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: TEST_SYNC_TOKEN,
          logOutput: () => undefined,
        }
      )

      expect(nextCycleRes.ok).toBe(true)
      expect(deepBatches).toHaveLength(2) // ZERO additional Phase-2 re-expansions!
    })

    it("commits Wave-0 summary fingerprint for >12 overflowed changed_price flights hydrated in Wave 1 saerPhase2Only", async () => {
      const homeDir = makeTempHome()
      const paths = resolveVendorSyncPaths({ homeDir })
      const nowMs = Date.parse("2026-12-08T07:00:00.000Z")

      // Pre-populate 14 already-hydrated flights at OLD price 270,000
      const oldSummaryPkgs = Array.from({ length: 14 }, (_, idx) =>
        makeSaerPackage(
          `FLT-CHG-${String(idx + 1).padStart(2, "0")}`,
          addDays("2026-12-10", idx),
          { quad: 270_000, hotelCount: 3 }
        )
      )
      const { state: initState } = loadOrInitState(paths)
      const initDeep: ReturnType<typeof loadDeepCache> = {}
      for (const pkg of oldSummaryPkgs) {
        const fid = pkg.flightGroupKey.replace("saer:flight:", "")
        initState.saerQueue.flights[fid] = {
          flightId: fid,
          departureDate: pkg.outboundFlight!.departureDate,
          seats: 25,
          priceFingerprint: computeSaerPriceFingerprint(pkg),
          pendingPriceRefresh: false,
          lowOptionStreak: 0,
          hydratedAtIso: "2026-12-08T06:00:00.000Z",
          lastSeenAtIso: "2026-12-08T06:00:00.000Z",
        }
        initDeep[fid] = {
          flightId: fid,
          departureDate: pkg.outboundFlight!.departureDate,
          hydratedAtIso: "2026-12-08T06:00:00.000Z",
          pkg: makeSaerPackage(fid, pkg.outboundFlight!.departureDate, {
            quad: 270_000,
            hotelCount: 15,
          }),
        }
      }
      saveState(paths, initState)
      saveDeepCache(paths, initDeep)

      // New Wave-0 summary has updated price 295,000 across all 14 flights (12 fit Wave 0, 2 overflow Wave 1)
      const newSummaryPkgs = Array.from({ length: 14 }, (_, idx) =>
        makeSaerPackage(
          `FLT-CHG-${String(idx + 1).padStart(2, "0")}`,
          addDays("2026-12-10", idx),
          { quad: 295_000, hotelCount: 3 }
        )
      )

      const deepBatches: string[][] = []
      const transport = createFakeTransport(
        {
          fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "saer",
            exportedAtIso: "2026-12-08T07:00:00.000Z",
            packages: newSummaryPkgs,
            tickets: [],
            ticketsComplete: true,
          }),
          fetchSaerDeepFlights: async (flightIds): Promise<SaerExportPayload> => {
            deepBatches.push([...flightIds])
            return {
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "saer",
              exportedAtIso: "2026-12-08T07:01:00.000Z",
              packages: flightIds.map((fid) => {
                const base = newSummaryPkgs.find(
                  (p) => p.flightGroupKey === `saer:flight:${fid}`
                )!
                return makeSaerPackage(fid, base.outboundFlight!.departureDate, {
                  quad: 295_000,
                  hotelCount: 15,
                })
              }),
              tickets: [],
              expandedFlightIds: [...flightIds],
              failedFlightIds: [],
              ticketsComplete: true,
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
          sleepFn: async () => undefined,
          randomFn: () => 0.5,
          nowFn: () => nowMs,
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: TEST_SYNC_TOKEN,
          logOutput: () => undefined,
        }
      )

      expect(bootRes.ok).toBe(true)
      expect(deepBatches).toHaveLength(2)
      expect(deepBatches[0]).toHaveLength(10)
      expect(deepBatches[1]).toHaveLength(4)

      // Next cycle with identical 295,000 summary triggers 0 Phase-2 calls
      await executeVendorSyncCommand(
        parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
        {
          homeDir,
          paths,
          transport,
          fetchImpl: async () =>
            new Response(JSON.stringify({ ok: true }), { status: 200 }),
          sleepFn: async () => undefined,
          nowFn: () => nowMs + 45 * 60_000,
          syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
          syncTokenOverride: TEST_SYNC_TOKEN,
          logOutput: () => undefined,
        }
      )
      expect(deepBatches).toHaveLength(2)
    })
  })

  describe("E-037: Scope-Complete Reconciliation (SAER/UpSky/TFC) & Multi-Chunk / Recovery x-force-revalidate", () => {
    it("emits packageScopeComplete & ticketScopeComplete with scopeComplete:true when a healthy category drops to 0 in SAER, UpSky, and TFC", async () => {
      const nowMs = Date.parse("2026-12-08T08:00:00.000Z")

      // 1. SAER: 0 packages + 1 ticket (prior had 2 packages) -> activePackageRefs: [], scopeComplete: true
      {
        const homeDir = makeTempHome()
        const paths = resolveVendorSyncPaths({ homeDir })
        const { state } = loadOrInitState(paths)
        state.vendors.saer.itemHashes.packages = {
          "saer:flight:OLD-1": "sha256:old1",
          "saer:flight:OLD-2": "sha256:old2",
        }
        saveState(paths, state)

        const posted: Array<Record<string, unknown>> = []
        const runSaerEmpty = async (tsMs: number) =>
          executeVendorSyncCommand(
            parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
            {
              homeDir,
              paths,
              transport: createFakeTransport(
                {
                  fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
                    schemaVersion: "al-ramlah-vendor-sync/v2",
                    vendor: "saer",
                    exportedAtIso: new Date(tsMs).toISOString(),
                    packages: [],
                    tickets: [makeTicket("saer-tkt-live", "umrah", "saer")],
                    ticketsComplete: true,
                  }),
                },
                homeDir
              ),
              fetchImpl: async (_u, init) => {
                posted.push(
                  JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
                )
                return new Response(JSON.stringify({ ok: true }), { status: 200 })
              },
              sleepFn: async () => undefined,
              nowFn: () => tsMs,
              syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
              syncTokenOverride: TEST_SYNC_TOKEN,
              logOutput: () => undefined,
            }
          )

        // Spec 0068 AC-4: automatic 0-item package wipe is refused on normal runs; explicit --force-reconcile overrides safely
        await runSaerEmpty(nowMs)
        expect(posted).toHaveLength(1)
        const scan1Recon = posted[0]?.reconciliation as Record<string, unknown>
        expect(scan1Recon.activePackageRefs).toBeUndefined()
        expect(scan1Recon.activeTicketRefs).toEqual(["saer-tkt-live"])

        await runSaerEmpty(nowMs + 45 * 60_000)
        // Normal run without --force-reconcile refuses 0-item package wipe and skips unchanged ticket POST
        expect(posted).toHaveLength(1)

        await executeVendorSyncCommand(
          parseVendorSyncCliArgs([
            "run",
            "--manual",
            "--vendor=saer",
            "--force-reconcile",
          ]),
          {
            homeDir,
            paths,
            transport: createFakeTransport(
              {
                fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
                  schemaVersion: "al-ramlah-vendor-sync/v2",
                  vendor: "saer",
                  exportedAtIso: new Date(nowMs + 90 * 60_000).toISOString(),
                  packages: [],
                  tickets: [makeTicket("saer-tkt-live", "umrah", "saer")],
                  ticketsComplete: true,
                }),
              },
              homeDir
            ),
            fetchImpl: async (_u, init) => {
              posted.push(
                JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
              )
              return new Response(JSON.stringify({ ok: true }), { status: 200 })
            },
            sleepFn: async () => undefined,
            nowFn: () => nowMs + 90 * 60_000,
            syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
            syncTokenOverride: TEST_SYNC_TOKEN,
            logOutput: () => undefined,
          }
        )
        expect(posted).toHaveLength(2)
        expect(posted[1]?.reconciliation).toMatchObject({
          activePackageRefs: [],
          activeTicketRefs: ["saer-tkt-live"],
          scopeComplete: true,
          explicitEmptyPackageScope: true,
          reconcileWithFlight: true,
          reconcileTickets: true,
        })
      }

      // 2. SAER: 1 package + 0 tickets with ticketsComplete=true -> breaker holds 1/2, confirms 2/2 with activeTicketRefs: [], scopeComplete: true
      //    vs ticketsComplete=false -> activeTicketRefs omitted and scopeComplete omitted
      {
        const homeDir = makeTempHome()
        const paths = resolveVendorSyncPaths({ homeDir })
        const { state } = loadOrInitState(paths)
        state.vendors.saer.itemHashes.tickets = {
          "saer-tkt-vanished": "sha256:gone",
        }
        saveState(paths, state)

        const pkg1 = makeSaerPackage("FLT-SOLO", "2026-12-20", { hotelCount: 4 })
        let ticketsComplete = false
        const posted: Array<Record<string, unknown>> = []
        const transport = createFakeTransport(
          {
            fetchSaerSummary: async (): Promise<SaerExportPayload> => ({
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "saer",
              exportedAtIso: "2026-12-08T08:00:00.000Z",
              packages: [pkg1],
              tickets: [],
              ticketsComplete,
            }),
            fetchSaerDeepFlights: async (): Promise<SaerExportPayload> => ({
              schemaVersion: "al-ramlah-vendor-sync/v2",
              vendor: "saer",
              exportedAtIso: "2026-12-08T08:00:05.000Z",
              packages: [pkg1],
              tickets: [],
              expandedFlightIds: ["FLT-SOLO"],
              failedFlightIds: [],
              ticketsComplete,
            }),
          },
          homeDir
        )

        // Incomplete tickets -> ticket recon suppressed
        await executeVendorSyncCommand(
          parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
          {
            homeDir,
            paths,
            transport,
            fetchImpl: async (_u, init) => {
              posted.push(
                JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
              )
              return new Response(JSON.stringify({ ok: true }), { status: 200 })
            },
            sleepFn: async () => undefined,
            nowFn: () => nowMs,
            syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
            syncTokenOverride: TEST_SYNC_TOKEN,
            logOutput: () => undefined,
          }
        )
        const reconIncomplete = posted[0]?.reconciliation as Record<
          string,
          unknown
        >
        expect(reconIncomplete.activePackageRefs).toEqual([
          "saer:flight:FLT-SOLO",
        ])
        expect(reconIncomplete.activeTicketRefs).toBeUndefined()
        expect(reconIncomplete.scopeComplete).toBeUndefined()

        // Spec 0068 AC-4: automatic 0-ticket wipe is refused on normal runs; explicit --force-reconcile overrides safely
        ticketsComplete = true
        const postedBefore = posted.length
        await executeVendorSyncCommand(
          parseVendorSyncCliArgs([
            "run",
            "--manual",
            "--vendor=saer",
            "--force-reconcile",
          ]),
          {
            homeDir,
            paths,
            transport,
            fetchImpl: async (_u, init) => {
              posted.push(
                JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
              )
              return new Response(JSON.stringify({ ok: true }), { status: 200 })
            },
            sleepFn: async () => undefined,
            nowFn: () => nowMs + 45 * 60_000,
            syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
            syncTokenOverride: TEST_SYNC_TOKEN,
            logOutput: () => undefined,
          }
        )
        expect(posted.length).toBeGreaterThan(postedBefore)
        expect(posted[posted.length - 1]?.reconciliation).toMatchObject({
          activePackageRefs: ["saer:flight:FLT-SOLO"],
          activeTicketRefs: [],
          scopeComplete: true,
          explicitEmptyTicketScope: true,
          reconcileTickets: true,
        })
      }

      // 3. UpSky: 0 packages + 1 ticket (prior had vanished package) -> breaker holds 1/2, confirms 2/2
      {
        const homeDir = makeTempHome()
        const paths = resolveVendorSyncPaths({ homeDir })
        const { state } = loadOrInitState(paths)
        state.vendors.upsky.itemHashes.packages = {
          "upsky:pkg:old": "sha256:old-upk",
        }
        saveState(paths, state)

        const posted: Array<Record<string, unknown>> = []
        const runUpskyEmpty = async (tsMs: number) =>
          executeVendorSyncCommand(
            parseVendorSyncCliArgs(["run", "--manual", "--vendor=upsky"]),
            {
              homeDir,
              paths,
              transport: createFakeTransport(
                {
                  fetchUpskySummary: async () => ({
                    schemaVersion: "al-ramlah-vendor-sync/v2",
                    vendor: "upsky",
                    exportedAtIso: new Date(tsMs).toISOString(),
                    packages: [],
                    tickets: [makeTicket("upk-tkt-1", "umrah", "upsky")],
                  }),
                },
                homeDir
              ),
              fetchImpl: async (_u, init) => {
                posted.push(
                  JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
                )
                return new Response(JSON.stringify({ ok: true }), { status: 200 })
              },
              sleepFn: async () => undefined,
              nowFn: () => tsMs,
              syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
              syncTokenOverride: TEST_SYNC_TOKEN,
              logOutput: () => undefined,
            }
          )

        await runUpskyEmpty(nowMs)
        expect(posted).toHaveLength(1)
        expect(
          (posted[0]?.reconciliation as Record<string, unknown>)
            .activePackageRefs
        ).toBeUndefined()

        await executeVendorSyncCommand(
          parseVendorSyncCliArgs([
            "run",
            "--manual",
            "--vendor=upsky",
            "--force-reconcile",
          ]),
          {
            homeDir,
            paths,
            transport: createFakeTransport(
              {
                fetchUpskySummary: async () => ({
                  schemaVersion: "al-ramlah-vendor-sync/v2",
                  vendor: "upsky",
                  exportedAtIso: new Date(nowMs + 45 * 60_000).toISOString(),
                  packages: [],
                  tickets: [makeTicket("upk-tkt-1", "umrah", "upsky")],
                }),
              },
              homeDir
            ),
            fetchImpl: async (_u, init) => {
              posted.push(
                JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
              )
              return new Response(JSON.stringify({ ok: true }), { status: 200 })
            },
            sleepFn: async () => undefined,
            nowFn: () => nowMs + 45 * 60_000,
            syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
            syncTokenOverride: TEST_SYNC_TOKEN,
            logOutput: () => undefined,
          }
        )
        expect(posted).toHaveLength(2)
        expect(posted[1]?.reconciliation).toMatchObject({
          activePackageRefs: [],
          activeTicketRefs: ["upk-tkt-1"],
          scopeComplete: true,
          explicitEmptyPackageScope: true,
        })
      }

      // 4. TFC: 1 package + 0 tickets (prior had vanished ticket) -> breaker holds 1/2, confirms 2/2
      {
        const homeDir = makeTempHome()
        const paths = resolveVendorSyncPaths({ homeDir })
        const { state } = loadOrInitState(paths)
        state.vendors.tfc.itemHashes.tickets = {
          "tfc-tkt-gone": "sha256:gone-tfc",
        }
        saveState(paths, state)

        const posted: Array<Record<string, unknown>> = []
        const runTfcEmpty = async (tsMs: number) =>
          executeVendorSyncCommand(
            parseVendorSyncCliArgs(["run", "--manual", "--vendor=tfc"]),
            {
              homeDir,
              paths,
              transport: createFakeTransport(
                {
                  fetchTfcSummary: async () => ({
                    schemaVersion: "al-ramlah-vendor-sync/v2",
                    vendor: "tfctours",
                    exportedAtIso: new Date(tsMs).toISOString(),
                    packages: [
                      {
                        ...makeSaerPackage("TFC-1", "2026-12-25"),
                        vendorExternalRef: "tfc:pkg:1",
                        flightGroupKey: "tfc:pkg:1",
                      },
                    ],
                    tickets: [],
                  }),
                },
                homeDir
              ),
              fetchImpl: async (_u, init) => {
                posted.push(
                  JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
                )
                return new Response(JSON.stringify({ ok: true }), { status: 200 })
              },
              sleepFn: async () => undefined,
              nowFn: () => tsMs,
              syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
              syncTokenOverride: TEST_SYNC_TOKEN,
              logOutput: () => undefined,
            }
          )

        await runTfcEmpty(nowMs)
        expect(posted).toHaveLength(1)
        expect(
          (posted[0]?.reconciliation as Record<string, unknown>)
            .activeTicketRefs
        ).toBeUndefined()

        await executeVendorSyncCommand(
          parseVendorSyncCliArgs([
            "run",
            "--manual",
            "--vendor=tfc",
            "--force-reconcile",
          ]),
          {
            homeDir,
            paths,
            transport: createFakeTransport(
              {
                fetchTfcSummary: async () => ({
                  schemaVersion: "al-ramlah-vendor-sync/v2",
                  vendor: "tfctours",
                  exportedAtIso: new Date(nowMs + 45 * 60_000).toISOString(),
                  packages: [
                    {
                      ...makeSaerPackage("TFC-1", "2026-12-25"),
                      vendorExternalRef: "tfc:pkg:1",
                      flightGroupKey: "tfc:pkg:1",
                    },
                  ],
                  tickets: [],
                }),
              },
              homeDir
            ),
            fetchImpl: async (_u, init) => {
              posted.push(
                JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
              )
              return new Response(JSON.stringify({ ok: true }), { status: 200 })
            },
            sleepFn: async () => undefined,
            nowFn: () => nowMs + 45 * 60_000,
            syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
            syncTokenOverride: TEST_SYNC_TOKEN,
            logOutput: () => undefined,
          }
        )
        expect(posted).toHaveLength(2)
        expect(posted[1]?.reconciliation).toMatchObject({
          activePackageRefs: ["tfc:pkg:1"],
          activeTicketRefs: [],
          scopeComplete: true,
          explicitEmptyTicketScope: true,
        })
      }
    })

    it("does not leak scopeComplete when an empty category trips the >50% drop-ratio breaker", () => {
      const prevPackages: Record<string, string> = {}
      for (let i = 1; i <= 12; i += 1) {
        prevPackages[`PKG-${i}`] = `sha256:${i}`
      }
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined)
      const delta = computeVendorDelta({
        vendor: "upsky",
        packages: [],
        tickets: [makeTicket("upk-live-tkt", "umrah", "upsky")],
        prevHashes: { packages: prevPackages, tickets: {}, hotels: {} },
        summaryScanHealthy: true,
        packageScanHealthy: true,
        ticketScanHealthy: true,
        packageScopeComplete: true,
        explicitEmptyPackageScope: true,
        ticketScopeComplete: false,
        activePackageRefs: [],
        activeTicketRefs: ["upk-live-tkt"],
      })
      warnSpy.mockRestore()

      expect(delta.dropBreakerTripped).toEqual(["packages"])
      expect(delta.reconciliation).toEqual({
        activeTicketRefs: ["upk-live-tkt"],
      })
    })

    it("sends x-force-revalidate: 1 on final multi-chunk POSTs and forceRevalidate empty recovery POSTs, and omits it on single-chunk normal POSTs", async () => {
      const captured: Array<{
        url: string
        headers: Record<string, string>
        body: Record<string, unknown>
      }> = []

      const mockFetch: typeof fetch = async (url, init) => {
        captured.push({
          url: String(url),
          headers: (init?.headers ?? {}) as Record<string, string>,
          body: JSON.parse(String(init?.body ?? "{}")) as Record<
            string,
            unknown
          >,
        })
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }

      // A. Multi-chunk batch (25 packages @ 10/chunk = 3 pkg chunks + 1 ticket chunk -> 4 chunks)
      const pkgs25 = Array.from({ length: 25 }, (_, i) =>
        makeSaerPackage(`FLT-MC-${i}`, "2026-12-22", { hotelCount: 1 })
      )
      const multiRes = await ingestVendorDelta({
        vendor: "saer",
        exportedAtIso: "2026-12-08T10:00:00.000Z",
        packages: pkgs25,
        tickets: [makeTicket("tkt-mc-1", "umrah", "saer")],
        prevHashes: { packages: {}, tickets: {}, hotels: {} },
        summaryScanHealthy: true,
        activePackageRefs: pkgs25.map((p) => p.vendorExternalRef),
        activeTicketRefs: ["tkt-mc-1"],
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
      })
      expect(multiRes.postsSent).toBe(4)
      expect(captured[0]?.headers["x-skip-revalidate"]).toBe("1")
      expect(captured[0]?.headers["x-force-revalidate"]).toBeUndefined()
      expect(captured[1]?.headers["x-skip-revalidate"]).toBe("1")
      expect(captured[1]?.headers["x-force-revalidate"]).toBeUndefined()
      expect(captured[2]?.headers["x-skip-revalidate"]).toBe("1")
      expect(captured[2]?.headers["x-force-revalidate"]).toBeUndefined()
      expect(captured[3]?.headers["x-skip-revalidate"]).toBeUndefined()
      expect(captured[3]?.headers["x-force-revalidate"]).toBe("1")

      // B. forceRevalidate empty recovery POST (0 changes)
      captured.length = 0
      const recoveryRes = await ingestVendorDelta({
        vendor: "saer",
        exportedAtIso: "2026-12-08T10:05:00.000Z",
        packages: pkgs25,
        tickets: [makeTicket("tkt-mc-1", "umrah", "saer")],
        prevHashes: multiRes.nextHashes,
        summaryScanHealthy: false,
        forceRevalidate: true,
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
      })
      expect(recoveryRes.postsSent).toBe(1)
      expect(recoveryRes.needsRevalidation).toBe(false)
      // Spec 0068 AC-4: 0-change forceRevalidate recovery calls dedicated POST /api/admin/vendor-sync/revalidate
      expect(captured[0]?.url).toContain("/api/admin/vendor-sync/revalidate")
      expect(captured[0]?.body).toMatchObject({
        packagesMutated: true,
        ticketsMutated: true,
      })

      // C. Normal single-chunk POST without forceRevalidate
      captured.length = 0
      const singleRes = await ingestVendorDelta({
        vendor: "upsky",
        exportedAtIso: "2026-12-08T10:10:00.000Z",
        packages: [makeSaerPackage("UPK-SINGLE", "2026-12-22", { hotelCount: 1 })],
        tickets: [],
        prevHashes: { packages: {}, tickets: {}, hotels: {} },
        summaryScanHealthy: false,
        syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        fetchImpl: mockFetch,
        sleepFn: async () => undefined,
      })
      expect(singleRes.postsSent).toBe(1)
      expect(captured[0]?.headers["x-skip-revalidate"]).toBeUndefined()
      expect(captured[0]?.headers["x-force-revalidate"]).toBeUndefined()
    })
  })

  describe("E-038: publish-staged triggerNextjsCacheRevalidation & Route x-force-revalidate All-4-Tag Invalidation", () => {
    it("sends x-force-revalidate: 1 from triggerNextjsCacheRevalidation and invalidates all 4 PUBLIC_CACHE_TAGS via POST /api/admin/vendor-sync", async () => {
      vi.stubEnv("VENDOR_SYNC_TOKEN", TEST_SYNC_TOKEN)

      const capturedRequests: Request[] = []
      const ok = await triggerNextjsCacheRevalidation({
        syncUrl: "http://localhost:3000/api/admin/vendor-sync",
        syncToken: TEST_SYNC_TOKEN,
        vendor: "saer",
        fetchImpl: async (input, init) => {
          const req = new Request(String(input), init)
          capturedRequests.push(req.clone())
          if (req.url.includes("/api/admin/vendor-sync/revalidate")) {
            return revalidatePostRoute(req)
          }
          return vendorSyncPostRoute(req)
        },
      })

      expect(ok).toBe(true)
      expect(capturedRequests).toHaveLength(1)
      expect(capturedRequests[0]?.url).toContain(
        "/api/admin/vendor-sync/revalidate"
      )
      expect(capturedRequests[0]?.headers.get("x-skip-revalidate")).toBeNull()

      const invalidatedTags = new Set(
        mockState.revalidateTagCalls.map((c) => c.tag)
      )
      expect(invalidatedTags.has(PUBLIC_CACHE_TAGS.flightMatrix)).toBe(true)
      expect(invalidatedTags.has(PUBLIC_CACHE_TAGS.packages)).toBe(true)
      expect(invalidatedTags.has(PUBLIC_CACHE_TAGS.tickets)).toBe(true)
      expect(invalidatedTags.has(PUBLIC_CACHE_TAGS.hotels)).toBe(true)
    })

    it("preserves scoped invalidation when x-force-revalidate is absent and skips all tags when x-skip-revalidate: 1", async () => {
      vi.stubEnv("VENDOR_SYNC_TOKEN", TEST_SYNC_TOKEN)

      const emptyBody = JSON.stringify({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-08T10:00:00.000Z",
        packages: [],
        tickets: [],
      })

      // Without x-force-revalidate on an all-zero mutation summary -> only flightMatrix invalidated
      const scopedRes = await vendorSyncPostRoute(
        new Request("http://localhost:3000/api/admin/vendor-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
          },
          body: emptyBody,
        })
      )
      expect(scopedRes.status).toBe(200)
      const scopedTags = mockState.revalidateTagCalls.map((c) => c.tag)
      expect(scopedTags).toEqual([PUBLIC_CACHE_TAGS.flightMatrix])

      // With x-skip-revalidate: 1 -> 0 tags invalidated even if x-force-revalidate is also set
      mockState.revalidateTagCalls = []
      const skipRes = await vendorSyncPostRoute(
        new Request("http://localhost:3000/api/admin/vendor-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
            "x-skip-revalidate": "1",
            "x-force-revalidate": "1",
          },
          body: emptyBody,
        })
      )
      expect(skipRes.status).toBe(200)
      expect(mockState.revalidateTagCalls).toHaveLength(0)
    })
  })
})
