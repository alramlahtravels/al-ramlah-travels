import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { DeltaIngestionError, ingestVendorDelta } from "./delta-ingestor"
import {
  computeCooldownExpiryIso,
  createMcpTransport,
  detectAntiBanOrChallengeError,
  type VendorMcpTransport,
} from "./mcp-transport"
import {
  computeSaerPriceFingerprint,
  extractSaerFlightId,
  getPktClock,
  isWithinPktActiveHours,
  mergeJinnahPackagesIntoCache,
  planSaerFlightQueue,
  planTfcSecondaryWork,
  planUpskySecondaryWork,
  pruneExpiredJinnahCache,
  pruneJinnahCacheAfterFullSweep,
  selectPendingSaerFlightsFromQueue,
} from "./priority-queue"
import {
  getScheduledTaskStatus,
  installScheduledTask,
  uninstallScheduledTask,
  type ExecCommandFn,
  type Win32ScheduleStatus,
} from "./scheduler-win32"
import {
  RotatingRunnerLogger,
  SyncLockHeldError,
  acquireSyncLock,
  loadDeepCache,
  loadJinnahPackagesCache,
  loadOrInitConfig,
  loadOrInitState,
  migrateLegacyVendorSyncStore,
  resolveVendorSyncPaths,
  saveConfig,
  saveDeepCache,
  saveJinnahPackagesCache,
  saveState,
  type VendorSyncPaths,
} from "./state-store"
import {
  RUNNER_VENDOR_KEYS,
  VENDOR_SYNC_CLI_COMMANDS,
  alRamlahVendorSyncCalculatorCatalogV2Schema,
  liveVendorSyncSettingsSchema,
  normalizeRunnerVendorKey,
  vendorSyncCliArgsSchema,
  type AlRamlahVendorSyncCalculatorCatalogV2,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
  type JinnahPackagesCache,
  type LiveVendorSyncSettings,
  type RunnerVendorKey,
  type SaerDeepCache,
  type VendorCooldownStatus,
  type VendorDeltaIngestionResult,
  type VendorSyncCliArgs,
  type VendorSyncCliCommand,
  type VendorSyncConfig,
  type VendorSyncRunPhase,
  type VendorSyncRunStatus,
  type VendorSyncRunTelemetryPayload,
  type VendorSyncRunTriggerKind,
  type VendorSyncState,
} from "./types"

const DEFAULT_UPSKY_COMMISSION_DEDUCTION_PKR = 22_000
const DEFAULT_JINNAH_COMMISSION_DEDUCTION_PKR = 0
const SCHEDULED_JITTER_MAX_MS = 480_000 // 0..8 minutes
const SCHEDULED_SOFT_DEADLINE_MS = 38 * 60 * 1000 // 38m soft budget inside 42m Win32 limit
const BOOTSTRAP_BREATHER_MIN_MS = 45_000
const BOOTSTRAP_BREATHER_MAX_MS = 75_000

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

function parseSimpleDotenv(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {}
  const out: Record<string, string> = {}
  try {
    const raw = fs.readFileSync(filePath, "utf8")
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith("#")) continue
      const eq = trimmed.indexOf("=")
      if (eq <= 0) continue
      const k = trimmed.slice(0, eq).trim()
      let v = trimmed.slice(eq + 1).trim()
      if (
        (v.startsWith('"') && v.endsWith('"') && v.length >= 2) ||
        (v.startsWith("'") && v.endsWith("'") && v.length >= 2)
      ) {
        v = v.slice(1, -1)
      }
      out[k] = v
    }
  } catch {
    return {}
  }
  return out
}

export function assertLocalOrConfirmedSyncUrl(
  syncUrl: string,
  confirmTargetHost?: string
): { hostname: string; isLocal: boolean } {
  const parsed = new URL(syncUrl)
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported HTTP sync protocol: "${parsed.protocol}"`)
  }
  const hostname = parsed.hostname.toLowerCase()
  const isLocal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"

  if (!isLocal && (confirmTargetHost ?? "").trim().toLowerCase() !== hostname) {
    throw new Error(
      `REFUSED: Non-local HTTP sync target "${hostname}" requires --confirm-target=${hostname}.`
    )
  }

  return { hostname, isLocal }
}

export function resolveHttpSyncConfig(options: {
  webDir: string
  homeDir: string
  confirmTarget?: string
}): { syncUrl: string; syncToken: string } {
  const isTestMode =
    process.env.ALRAMLAH_AUDIT_ENV === "1" || process.env.NODE_ENV === "test"

  const webAuditEnv = isTestMode
    ? parseSimpleDotenv(path.join(options.webDir, ".env.audit"))
    : {}
  const webLocalEnv = isTestMode
    ? {}
    : parseSimpleDotenv(path.join(options.webDir, ".env.local"))
  const webEnv = isTestMode
    ? {}
    : parseSimpleDotenv(path.join(options.webDir, ".env"))
  const upskyEnv = isTestMode
    ? {}
    : parseSimpleDotenv(path.join(options.homeDir, ".upsky-mcp", ".env"))
  const saerEnv = isTestMode
    ? {}
    : parseSimpleDotenv(path.join(options.homeDir, ".saer-mcp", ".env"))
  const tfcEnv = isTestMode
    ? {}
    : parseSimpleDotenv(path.join(options.homeDir, ".tfctours-mcp", ".env"))
  const jinnahEnv = isTestMode
    ? {}
    : parseSimpleDotenv(
        path.join(options.homeDir, ".jinnah-travels-mcp", ".env")
      )
  const rahimiaEnv = isTestMode
    ? {}
    : parseSimpleDotenv(path.join(options.homeDir, ".rahimia-mcp", ".env"))

  const syncToken = (
    process.env.VENDOR_SYNC_TOKEN ||
    process.env.ALRAMLAH_SYNC_TOKEN ||
    webLocalEnv.VENDOR_SYNC_TOKEN ||
    webAuditEnv.VENDOR_SYNC_TOKEN ||
    webEnv.VENDOR_SYNC_TOKEN ||
    upskyEnv.ALRAMLAH_SYNC_TOKEN ||
    upskyEnv.VENDOR_SYNC_TOKEN ||
    saerEnv.ALRAMLAH_SYNC_TOKEN ||
    saerEnv.VENDOR_SYNC_TOKEN ||
    tfcEnv.ALRAMLAH_SYNC_TOKEN ||
    tfcEnv.VENDOR_SYNC_TOKEN ||
    jinnahEnv.ALRAMLAH_SYNC_TOKEN ||
    jinnahEnv.VENDOR_SYNC_TOKEN ||
    rahimiaEnv.ALRAMLAH_SYNC_TOKEN ||
    rahimiaEnv.VENDOR_SYNC_TOKEN ||
    ""
  ).trim()

  const explicitUrl = (
    process.env.ALRAMLAH_SYNC_URL ||
    upskyEnv.ALRAMLAH_SYNC_URL ||
    saerEnv.ALRAMLAH_SYNC_URL ||
    tfcEnv.ALRAMLAH_SYNC_URL ||
    jinnahEnv.ALRAMLAH_SYNC_URL ||
    rahimiaEnv.ALRAMLAH_SYNC_URL ||
    ""
  ).trim()

  const baseAppUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    webLocalEnv.NEXT_PUBLIC_APP_URL ||
    webEnv.NEXT_PUBLIC_APP_URL ||
    webAuditEnv.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000"
  )
    .trim()
    .replace(/\/+$/, "")

  const effectiveConfirmTarget =
    options.confirmTarget ?? process.env.ALRAMLAH_SYNC_CONFIRMED_HOST
  const syncUrl = explicitUrl || `${baseAppUrl}/api/admin/vendor-sync`
  assertLocalOrConfirmedSyncUrl(syncUrl, effectiveConfirmTarget)

  return { syncUrl, syncToken }
}

export interface LiveVendorSyncConfigEntry {
  vendor: RunnerVendorKey
  commissionDeductionPkr: number
  isActive: boolean
}

export interface LiveVendorSyncConfigEnvelope {
  vendors: Partial<Record<RunnerVendorKey, LiveVendorSyncConfigEntry>>
  syncSettings?: LiveVendorSyncSettings
  serverPktNowIso?: string | null
  inventoryRevision?: number | null
}

function parsePktMinutes(raw: string | number | undefined): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const h = Math.floor(raw)
    return h >= 0 && h <= 24 ? h * 60 : null
  }
  if (typeof raw === "string") {
    const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim())
    if (!m) return null
    const h = Number.parseInt(m[1]!, 10)
    const min = Number.parseInt(m[2]!, 10)
    if (min < 0 || min > 59) return null
    if (h === 24 && min === 0) return 24 * 60
    return h >= 0 && h <= 23 ? h * 60 + min : null
  }
  return null
}

function formatPktMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

function isWithinPktMinuteWindow(
  now: Date,
  window: { startMinutes: number; endMinutes: number }
): boolean {
  const { hour, minute } = getPktClock(now)
  const currentMinutes = hour * 60 + minute
  const { startMinutes, endMinutes } = window
  if (startMinutes === endMinutes) return false
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes
  }
  return currentMinutes >= startMinutes || currentMinutes < endMinutes
}

export async function fetchLiveVendorSyncConfigEnvelope(params: {
  syncUrl: string
  syncToken: string
  fetchImpl?: typeof fetch
}): Promise<LiveVendorSyncConfigEnvelope> {
  const token = params.syncToken.trim()
  if (token.length < 24) {
    throw new Error(
      "Missing VENDOR_SYNC_TOKEN (>= 24 chars) for GET /api/admin/vendor-sync/config."
    )
  }

  const origin = new URL(params.syncUrl).origin
  const configUrl = new URL("/api/admin/vendor-sync/config", origin).toString()
  const fetchFn = params.fetchImpl ?? fetch

  const res = await fetchFn(configUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    const errBody = await res.text().catch(() => "")
    throw new Error(
      `GET /api/admin/vendor-sync/config failed with HTTP ${res.status}: ${errBody.slice(0, 200)}`
    )
  }

  let rawBody: unknown
  try {
    rawBody = await res.json()
  } catch (jsonErr: unknown) {
    throw new Error(
      `GET /api/admin/vendor-sync/config returned invalid JSON: ${jsonErr instanceof Error ? jsonErr.message : String(jsonErr)}`
    )
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new Error(
      "GET /api/admin/vendor-sync/config returned a non-object JSON response."
    )
  }

  const body = rawBody as {
    success?: boolean
    error?: unknown
    vendors?: unknown
    syncSettings?: unknown
    serverPktNowIso?: unknown
    inventoryRevision?: unknown
  }

  if (body.success !== true) {
    const errMsg =
      typeof body.error === "string" && body.error.trim()
        ? body.error.trim()
        : "server response missing success=true"
    throw new Error(`GET /api/admin/vendor-sync/config failed: ${errMsg}`)
  }

  if (!Array.isArray(body.vendors)) {
    throw new Error(
      "GET /api/admin/vendor-sync/config returned missing or non-array vendors field."
    )
  }

  const vendors: Partial<Record<RunnerVendorKey, LiveVendorSyncConfigEntry>> = {}
  for (const rawEntry of body.vendors as Array<{
    vendor?: string
    vendorAdapter?: string
    slug?: string
    commissionDeductionPkr?: number
    isActive?: boolean
  }>) {
    if (!rawEntry || typeof rawEntry !== "object") continue
    const vendorKey =
      normalizeRunnerVendorKey(rawEntry.vendor) ??
      normalizeRunnerVendorKey(rawEntry.vendorAdapter) ??
      normalizeRunnerVendorKey(rawEntry.slug)
    if (!vendorKey) continue
    const commission =
      typeof rawEntry.commissionDeductionPkr === "number" &&
      Number.isFinite(rawEntry.commissionDeductionPkr) &&
      rawEntry.commissionDeductionPkr >= 0
        ? Math.floor(rawEntry.commissionDeductionPkr)
        : 0
    vendors[vendorKey] = {
      vendor: vendorKey,
      commissionDeductionPkr: commission,
      isActive: rawEntry.isActive !== false,
    }
  }

  let syncSettings: LiveVendorSyncSettings | undefined
  if (body.syncSettings !== undefined) {
    if (
      !body.syncSettings ||
      typeof body.syncSettings !== "object" ||
      Array.isArray(body.syncSettings)
    ) {
      throw new Error(
        "GET /api/admin/vendor-sync/config returned invalid syncSettings field (expected object)."
      )
    }
    const parsedSettings = liveVendorSyncSettingsSchema.safeParse(
      body.syncSettings
    )
    if (!parsedSettings.success) {
      const issues = parsedSettings.error.issues
        .map((i) => `${i.path.join(".") || "syncSettings"}: ${i.message}`)
        .join("; ")
      throw new Error(
        `GET /api/admin/vendor-sync/config returned invalid syncSettings: ${issues}`
      )
    }
    syncSettings = parsedSettings.data
  }

  const serverPktNowIso =
    typeof body.serverPktNowIso === "string" &&
    body.serverPktNowIso.trim().length > 0
      ? body.serverPktNowIso.trim()
      : null
  const inventoryRevision =
    typeof body.inventoryRevision === "number" &&
    Number.isFinite(body.inventoryRevision)
      ? body.inventoryRevision
      : null

  return {
    vendors,
    ...(syncSettings !== undefined ? { syncSettings } : {}),
    ...(serverPktNowIso !== null ? { serverPktNowIso } : {}),
    ...(inventoryRevision !== null ? { inventoryRevision } : {}),
  }
}

export async function fetchLiveVendorSyncConfig(params: {
  syncUrl: string
  syncToken: string
  fetchImpl?: typeof fetch
}): Promise<Partial<Record<RunnerVendorKey, LiveVendorSyncConfigEntry>>> {
  const envelope = await fetchLiveVendorSyncConfigEnvelope(params)
  return envelope.vendors
}

export async function postVendorSyncRunTelemetry(params: {
  syncUrl: string
  syncToken: string
  payload: VendorSyncRunTelemetryPayload
  fetchImpl?: typeof fetch
}): Promise<boolean> {
  const token = params.syncToken.trim()
  if (token.length < 24 || !params.syncUrl.trim()) {
    return false
  }
  try {
    const origin = new URL(params.syncUrl).origin
    const runsUrl = new URL("/api/admin/vendor-sync/runs", origin).toString()
    const fetchFn = params.fetchImpl ?? fetch
    const res = await fetchFn(runsUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(params.payload),
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok
  } catch {
    return false
  }
}

function numField(obj: Record<string, unknown>, key: string): number {
  const val = obj[key]
  return typeof val === "number" && Number.isFinite(val) && val > 0
    ? Math.floor(val)
    : 0
}

function buildRunTelemetryPayload(params: {
  runId: string
  vendor: RunnerVendorKey
  triggerKind: VendorSyncRunTriggerKind
  phaseOverride?: VendorSyncRunPhase
  outcome: VendorCycleOutcome
  startedAtIso: string
  finishedAtIso: string
  cooldown: VendorCooldownStatus
  serverPktNowIso?: string | null
  inventoryRevision?: number | null
}): VendorSyncRunTelemetryPayload {
  const { outcome, cooldown } = params
  const ing = outcome.ingestion

  let itemsPublished = 0
  let itemsStaged = 0
  let itemsClosed = 0
  let itemsQuarantined = Math.max(0, Math.trunc(ing?.quarantinedCount ?? 0))

  if (ing) {
    let responseQuarantinedSum = 0
    for (const resp of ing.responses) {
      const summary =
        resp.summary &&
        typeof resp.summary === "object" &&
        !Array.isArray(resp.summary)
          ? (resp.summary as Record<string, unknown>)
          : resp
      itemsPublished +=
        numField(summary, "autoPublishedPackages") +
        numField(summary, "autoUpdatedPackages") +
        numField(summary, "autoPublishedTickets") +
        numField(summary, "autoUpdatedTickets")
      itemsStaged +=
        numField(summary, "stagedPackages") + numField(summary, "stagedTickets")
      itemsClosed +=
        numField(summary, "closedMissingPackages") +
        numField(summary, "closedMissingTickets")
      responseQuarantinedSum +=
        typeof summary.quarantinedCount === "number" &&
        Number.isFinite(summary.quarantinedCount)
          ? Math.max(0, Math.trunc(summary.quarantinedCount))
          : numField(summary, "quarantinedPackages") +
            numField(summary, "quarantinedTickets")
    }
    if (itemsQuarantined === 0 && responseQuarantinedSum > 0) {
      itemsQuarantined = responseQuarantinedSum
    }
  }

  const itemsFetched = outcome.summaryCounts
    ? outcome.summaryCounts.packages +
      outcome.summaryCounts.tickets +
      outcome.summaryCounts.hotels
    : 0
  const itemsChanged = ing
    ? ing.changedPackages +
      ing.changedTickets +
      ing.changedHotels +
      ing.changedVisas +
      ing.changedTransports
    : 0

  let status: VendorSyncRunStatus
  if (outcome.status === "skipped_cooldown") {
    status = "cooldown"
  } else if (outcome.status === "error") {
    status = cooldown.active ? "cooldown" : "failed"
  } else if (outcome.status === "skipped_empty") {
    status = "partial"
  } else if (ing && ing.dropBreakerTripped.length > 0) {
    status = "drop_breaker"
  } else if (ing?.abortedByDeadline || itemsQuarantined > 0) {
    status = "partial"
  } else {
    status = "succeeded"
  }

  const phase: VendorSyncRunPhase =
    params.phaseOverride ??
    (ing?.reconciliationAttached
      ? "reconcile"
      : (outcome.saerDeepExpandedCount ?? 0) > 0 ||
          (outcome.jinnahPagesFetched ?? 0) > 0
        ? "phase2_deep"
        : "phase1_fast")

  const httpMatch = outcome.reason
    ? /\bHTTP\s+(\d{3})\b/i.exec(outcome.reason)
    : null
  const parsedHttpStatus = httpMatch
    ? Number.parseInt(httpMatch[1]!, 10)
    : null
  const httpStatus =
    parsedHttpStatus !== null &&
    parsedHttpStatus >= 100 &&
    parsedHttpStatus <= 599
      ? parsedHttpStatus
      : null

  return {
    runId: params.runId,
    vendor: params.vendor,
    triggerKind: params.triggerKind,
    phase,
    status,
    startedAtIso: params.startedAtIso,
    finishedAtIso: params.finishedAtIso,
    httpStatus,
    cooldownUntilIso: cooldown.active ? cooldown.cooldownUntilIso : null,
    itemsFetched,
    itemsChanged,
    itemsPublished,
    itemsStaged,
    itemsQuarantined,
    itemsClosed,
    dropRatioPrev: ing?.dropRatioPrev ?? null,
    dropRatioCurr: ing?.dropRatioCurr ?? null,
    errorSummary: outcome.reason ? outcome.reason.slice(0, 500) : null,
    metricsJson: {
      postsSent: ing?.postsSent ?? 0,
      reconciliationAttached: ing?.reconciliationAttached ?? false,
      saerDeepExpandedCount: outcome.saerDeepExpandedCount ?? 0,
      saerSeatPatchedCount: outcome.saerSeatPatchedCount ?? 0,
      jinnahPagesFetched: outcome.jinnahPagesFetched ?? 0,
      jinnahSweepCompleted: outcome.jinnahSweepCompleted ?? false,
      dropBreakerTripped: ing?.dropBreakerTripped ?? [],
      ...(params.serverPktNowIso
        ? { serverPktNowIso: params.serverPktNowIso }
        : {}),
      ...(params.inventoryRevision !== undefined &&
      params.inventoryRevision !== null
        ? { inventoryRevision: params.inventoryRevision }
        : {}),
    },
  }
}

export async function triggerNextjsCacheRevalidation(params: {
  syncUrl: string
  syncToken: string
  vendor?: RunnerVendorKey
  fetchImpl?: typeof fetch
}): Promise<boolean> {
  const token = params.syncToken.trim()
  if (token.length < 24) return false

  const fetchFn = params.fetchImpl ?? fetch
  const payloadVendor =
    params.vendor === "tfc" ? "tfctours" : (params.vendor ?? "upsky")

  const res = await fetchFn(params.syncUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "x-force-revalidate": "1",
    },
    body: JSON.stringify({
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: payloadVendor,
      exportedAtIso: new Date().toISOString(),
      packages: [],
      tickets: [],
    }),
    signal: AbortSignal.timeout(30_000),
  })

  return res.ok
}

export function parseVendorSyncCliArgs(
  argv: readonly string[]
): VendorSyncCliArgs {
  let command: VendorSyncCliCommand = "status"
  let commandFound = false
  let vendorRaw: string | undefined
  let manual = false
  let scheduled = false
  let stageOnly = false
  let dryRun = false
  let forceHours = false
  let forceReconcile = false
  let maxCycles = 30
  let confirmEnv: string | undefined
  let confirmTarget: string | undefined
  let allowLiveDbPublish = false
  let json = false

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!
    if (!token.startsWith("-") && !commandFound) {
      if ((VENDOR_SYNC_CLI_COMMANDS as readonly string[]).includes(token)) {
        command = token as VendorSyncCliCommand
        commandFound = true
        continue
      }
      throw new Error(
        `Unknown vendor:sync subcommand "${token}". Valid commands: ${VENDOR_SYNC_CLI_COMMANDS.join(", ")}.`
      )
    }

    if (token === "--manual") {
      manual = true
    } else if (token === "--scheduled") {
      scheduled = true
    } else if (token === "--stage-only") {
      stageOnly = true
    } else if (token === "--dry-run") {
      dryRun = true
    } else if (token === "--force-hours") {
      forceHours = true
    } else if (token === "--force-reconcile") {
      forceReconcile = true
    } else if (token === "--allow-live-db-publish") {
      allowLiveDbPublish = true
    } else if (token === "--json") {
      json = true
    } else if (token === "--vendor") {
      vendorRaw = argv[i + 1]
      i += 1
    } else if (token.startsWith("--vendor=")) {
      vendorRaw = token.slice("--vendor=".length)
    } else if (token === "--max-cycles") {
      maxCycles = Number.parseInt(argv[i + 1] ?? "30", 10)
      i += 1
    } else if (token.startsWith("--max-cycles=")) {
      maxCycles = Number.parseInt(token.slice("--max-cycles=".length), 10)
    } else if (token === "--confirm-env") {
      confirmEnv = argv[i + 1]
      i += 1
    } else if (token.startsWith("--confirm-env=")) {
      confirmEnv = token.slice("--confirm-env=".length)
    } else if (token === "--confirm-target") {
      confirmTarget = argv[i + 1]
      i += 1
    } else if (token.startsWith("--confirm-target=")) {
      confirmTarget = token.slice("--confirm-target=".length)
    }
  }

  let vendor: RunnerVendorKey | undefined
  if (vendorRaw !== undefined) {
    const normalized = normalizeRunnerVendorKey(vendorRaw)
    if (!normalized) {
      throw new Error(
        `Invalid --vendor "${vendorRaw}". Expected one of: ${RUNNER_VENDOR_KEYS.join(", ")}.`
      )
    }
    vendor = normalized
  }

  return vendorSyncCliArgsSchema.parse({
    command,
    vendor,
    manual,
    scheduled,
    stageOnly,
    dryRun,
    forceHours,
    forceReconcile,
    maxCycles: Number.isFinite(maxCycles) ? maxCycles : 30,
    confirmEnv,
    confirmTarget,
    allowLiveDbPublish,
    json,
  })
}

export function getEffectiveVendorCooldown(
  vendor: RunnerVendorKey,
  state: VendorSyncState,
  transport: Pick<VendorMcpTransport, "readCooldown">,
  nowMs: number = Date.now()
): VendorCooldownStatus {
  const mcpStatus = transport.readCooldown(vendor, nowMs)
  const runnerEntry = state.vendors[vendor]
  const runnerUntilMs = runnerEntry.cooldownUntilIso
    ? Date.parse(runnerEntry.cooldownUntilIso)
    : NaN
  const runnerActive = Number.isFinite(runnerUntilMs) && runnerUntilMs > nowMs

  if (!mcpStatus.active && !runnerActive) {
    return {
      active: false,
      cooldownUntilIso: null,
      reason: null,
      source: null,
    }
  }

  if (
    mcpStatus.active &&
    (!runnerActive || Date.parse(mcpStatus.cooldownUntilIso!) >= runnerUntilMs)
  ) {
    return mcpStatus
  }

  return {
    active: true,
    cooldownUntilIso: runnerEntry.cooldownUntilIso,
    reason: runnerEntry.cooldownReason ?? "Anti-ban cooldown open",
    source: "runner_state",
  }
}

const UPSKY_TICKET_CATEGORY_PRECEDENCE: Record<
  AlRamlahVendorSyncTicketV2["category"],
  number
> = {
  umrah: 0,
  ksa_one_way: 1,
  uae_one_way: 2,
  gulf_other: 3,
  uk_other: 4,
}

export function pruneExpiredUpskyCategoryTicketsCache(
  categoryCache: Readonly<
    Record<string, readonly AlRamlahVendorSyncTicketV2[]>
  >,
  todayPkt: string
): Record<string, AlRamlahVendorSyncTicketV2[]> {
  const next: Record<string, AlRamlahVendorSyncTicketV2[]> = {}
  for (const [cat, list] of Object.entries(categoryCache)) {
    const active = list.filter(
      (t) => !t.outboundDate || !todayPkt || t.outboundDate >= todayPkt
    )
    if (active.length > 0) {
      next[cat] = active
    }
  }
  return next
}

export function mergeUpskyCategoryTickets(
  masterTickets: readonly AlRamlahVendorSyncTicketV2[],
  categoryCache: Readonly<
    Record<string, readonly AlRamlahVendorSyncTicketV2[]>
  >,
  todayPkt?: string
): AlRamlahVendorSyncTicketV2[] {
  const bestFromCacheByRef = new Map<string, AlRamlahVendorSyncTicketV2>()
  const sortedCacheKeys = Object.keys(categoryCache).sort()

  for (const key of sortedCacheKeys) {
    const list = categoryCache[key] ?? []
    for (const item of list) {
      if (todayPkt && item.outboundDate && item.outboundDate < todayPkt) {
        continue
      }
      const existing = bestFromCacheByRef.get(item.vendorExternalRef)
      if (!existing) {
        bestFromCacheByRef.set(item.vendorExternalRef, item)
        continue
      }
      const existingRank = UPSKY_TICKET_CATEGORY_PRECEDENCE[existing.category]
      const incomingRank = UPSKY_TICKET_CATEGORY_PRECEDENCE[item.category]
      if (incomingRank < existingRank) {
        bestFromCacheByRef.set(item.vendorExternalRef, item)
      }
    }
  }

  const seenMasterRefs = new Set<string>()
  const merged: AlRamlahVendorSyncTicketV2[] = []

  for (const t of masterTickets) {
    if (todayPkt && t.outboundDate && t.outboundDate < todayPkt) {
      continue
    }
    seenMasterRefs.add(t.vendorExternalRef)
    const cachedBest = bestFromCacheByRef.get(t.vendorExternalRef)
    if (!cachedBest || cachedBest.category === t.category) {
      merged.push(t)
    } else {
      merged.push({
        ...t,
        category: cachedBest.category,
      })
    }
  }

  const tabOnlyRefs = Array.from(bestFromCacheByRef.keys())
    .filter((ref) => !seenMasterRefs.has(ref))
    .sort()
  for (const ref of tabOnlyRefs) {
    const item = bestFromCacheByRef.get(ref)
    if (item) merged.push(item)
  }

  return merged
}

type UpskyCatalogHotel = NonNullable<
  AlRamlahVendorSyncCalculatorCatalogV2["hotels"]
>[number]

function coalesceUpskyCatalogHotel(
  base: UpskyCatalogHotel | undefined,
  incoming: UpskyCatalogHotel
): UpskyCatalogHotel {
  if (!base) return incoming
  return {
    vendorHotelRef: incoming.vendorHotelRef || base.vendorHotelRef,
    name: incoming.name || base.name,
    city: incoming.city ?? base.city,
    stars: incoming.stars ?? base.stars,
    distanceMeters: incoming.distanceMeters ?? base.distanceMeters,
    isShuttle: incoming.isShuttle ?? base.isShuttle,
    road: incoming.road ?? base.road ?? null,
    orSimilar: incoming.orSimilar ?? base.orSimilar,
    googleMapsUrl: incoming.googleMapsUrl ?? base.googleMapsUrl,
    latitude: incoming.latitude ?? base.latitude,
    longitude: incoming.longitude ?? base.longitude,
    sharingNetNightlyPkr:
      incoming.sharingNetNightlyPkr ?? base.sharingNetNightlyPkr,
    privateRoomNetNightlyPkr:
      incoming.privateRoomNetNightlyPkr ?? base.privateRoomNetNightlyPkr,
  }
}

function readUpskyHotelRatesCache(
  rawCache: Readonly<Record<string, unknown>>
): Map<string, UpskyCatalogHotel> {
  const out = new Map<string, UpskyCatalogHotel>()
  for (const [ref, entry] of Object.entries(rawCache)) {
    const parsed = alRamlahVendorSyncCalculatorCatalogV2Schema.safeParse({
      hotels: [entry],
    })
    const hotel = parsed.success ? parsed.data.hotels?.[0] : undefined
    if (hotel) {
      out.set(hotel.vendorHotelRef || ref, hotel)
    }
  }
  return out
}

export interface VendorStatusReportItem {
  vendor: RunnerVendorKey
  cooldown: VendorCooldownStatus
  lastSummaryAtIso: string | null
  lastDeepAtIso: string | null
  hashedCounts: {
    packages: number
    tickets: number
    hotels: number
  }
}

export interface VendorSyncStatusReport {
  config: VendorSyncConfig
  stateDir: string
  pktClock: ReturnType<typeof getPktClock>
  withinActiveHours: boolean
  schedule: Win32ScheduleStatus
  vendors: Record<RunnerVendorKey, VendorStatusReportItem>
  saerQueueProgress: {
    totalActive: number
    hydrated: number
    unhydrated: number
    deepCacheCount: number
    buckets: {
      "0_30d": number
      "31_60d": number
      "61d_plus": number
      stale_refresh: number
    }
  }
  jinnahCursorProgress: {
    nextPage: number
    totalPages: number | null
    sweepCompletedOnce: boolean
    lastFullSweepAtIso: string | null
    seenRefsInCurrentSweep: number
    cachedPackagesCount: number
  }
  lastRunSummary: VendorSyncState["lastRunSummary"]
}

export function buildVendorSyncStatusReport(options?: {
  paths?: VendorSyncPaths
  transport?: Pick<VendorMcpTransport, "readCooldown">
  now?: Date
  platform?: NodeJS.Platform
  execCommand?: ExecCommandFn
}): VendorSyncStatusReport {
  const now = options?.now ?? new Date()
  const nowMs = now.getTime()
  const paths = options?.paths ?? resolveVendorSyncPaths()
  const transport =
    options?.transport ?? createMcpTransport({ homeDir: paths.homeDir })

  const { config } = loadOrInitConfig(paths)
  const { state } = loadOrInitState(paths)
  const deepCache = loadDeepCache(paths)
  const jinnahCache = loadJinnahPackagesCache(paths)
  const pktClock = getPktClock(now)
  const withinActiveHours = isWithinPktActiveHours(now, config.activeHoursPkt)
  const schedule = getScheduledTaskStatus({
    platform: options?.platform,
    execCommand: options?.execCommand,
  })

  const vendors: Record<RunnerVendorKey, VendorStatusReportItem> = {
    upsky: {
      vendor: "upsky",
      cooldown: getEffectiveVendorCooldown("upsky", state, transport, nowMs),
      lastSummaryAtIso: state.vendors.upsky.lastSummaryAtIso,
      lastDeepAtIso: state.vendors.upsky.lastDeepAtIso,
      hashedCounts: {
        packages: Object.keys(state.vendors.upsky.itemHashes.packages).length,
        tickets: Object.keys(state.vendors.upsky.itemHashes.tickets).length,
        hotels: Object.keys(state.vendors.upsky.itemHashes.hotels).length,
      },
    },
    saer: {
      vendor: "saer",
      cooldown: getEffectiveVendorCooldown("saer", state, transport, nowMs),
      lastSummaryAtIso: state.vendors.saer.lastSummaryAtIso,
      lastDeepAtIso: state.vendors.saer.lastDeepAtIso,
      hashedCounts: {
        packages: Object.keys(state.vendors.saer.itemHashes.packages).length,
        tickets: Object.keys(state.vendors.saer.itemHashes.tickets).length,
        hotels: Object.keys(state.vendors.saer.itemHashes.hotels).length,
      },
    },
    tfc: {
      vendor: "tfc",
      cooldown: getEffectiveVendorCooldown("tfc", state, transport, nowMs),
      lastSummaryAtIso: state.vendors.tfc.lastSummaryAtIso,
      lastDeepAtIso: state.vendors.tfc.lastDeepAtIso,
      hashedCounts: {
        packages: Object.keys(state.vendors.tfc.itemHashes.packages).length,
        tickets: Object.keys(state.vendors.tfc.itemHashes.tickets).length,
        hotels: Object.keys(state.vendors.tfc.itemHashes.hotels).length,
      },
    },
    jinnah: {
      vendor: "jinnah",
      cooldown: getEffectiveVendorCooldown("jinnah", state, transport, nowMs),
      lastSummaryAtIso: state.vendors.jinnah.lastSummaryAtIso,
      lastDeepAtIso: state.vendors.jinnah.lastDeepAtIso,
      hashedCounts: {
        packages: Object.keys(state.vendors.jinnah.itemHashes.packages).length,
        tickets: Object.keys(state.vendors.jinnah.itemHashes.tickets).length,
        hotels: Object.keys(state.vendors.jinnah.itemHashes.hotels).length,
      },
    },
    rahimia: {
      vendor: "rahimia",
      cooldown: getEffectiveVendorCooldown("rahimia", state, transport, nowMs),
      lastSummaryAtIso: state.vendors.rahimia.lastSummaryAtIso,
      lastDeepAtIso: state.vendors.rahimia.lastDeepAtIso,
      hashedCounts: {
        packages: Object.keys(state.vendors.rahimia.itemHashes.packages).length,
        tickets: Object.keys(state.vendors.rahimia.itemHashes.tickets).length,
        hotels: Object.keys(state.vendors.rahimia.itemHashes.hotels).length,
      },
    },
  }

  let totalActive = 0
  let hydrated = 0
  let unhydrated = 0
  const buckets = {
    "0_30d": 0,
    "31_60d": 0,
    "61d_plus": 0,
    stale_refresh: 0,
  }
  const staleTtlMs = config.saerDeepRefreshTtlHours * 3_600_000

  for (const entry of Object.values(state.saerQueue.flights)) {
    if (entry.departureDate < pktClock.todayIso) continue
    totalActive += 1
    const hasCache = Boolean(
      deepCache[entry.flightId] ?? deepCache[`saer:flight:${entry.flightId}`]
    )
    const days = Math.round(
      (Date.parse(`${entry.departureDate}T00:00:00Z`) -
        Date.parse(`${pktClock.todayIso}T00:00:00Z`)) /
        86_400_000
    )
    if (entry.hydratedAtIso !== null && hasCache) {
      hydrated += 1
      const effectiveTtlMs =
        days <= 30 ? Math.min(staleTtlMs, 6 * 3_600_000) : staleTtlMs
      const hMs = Date.parse(entry.hydratedAtIso)
      if (!Number.isFinite(hMs) || nowMs - hMs > effectiveTtlMs) {
        buckets.stale_refresh += 1
      }
    } else {
      unhydrated += 1
      if (days <= 30) buckets["0_30d"] += 1
      else if (days <= 60) buckets["31_60d"] += 1
      else buckets["61d_plus"] += 1
    }
  }

  return {
    config,
    stateDir: paths.stateDir,
    pktClock,
    withinActiveHours,
    schedule,
    vendors,
    saerQueueProgress: {
      totalActive,
      hydrated,
      unhydrated,
      deepCacheCount: Object.keys(deepCache).length,
      buckets,
    },
    jinnahCursorProgress: {
      nextPage: state.jinnahCursor.nextPage,
      totalPages: state.jinnahCursor.totalPages,
      sweepCompletedOnce: state.jinnahCursor.sweepCompletedOnce,
      lastFullSweepAtIso: state.jinnahCursor.lastFullSweepAtIso,
      seenRefsInCurrentSweep: state.jinnahCursor.currentSweepSeenRefs.length,
      cachedPackagesCount: Object.keys(jinnahCache).length,
    },
    lastRunSummary: state.lastRunSummary,
  }
}

export function formatVendorSyncStatusReport(
  report: VendorSyncStatusReport
): string {
  const lines: string[] = []
  lines.push("=== Al Ramlah Travels — Canonical Drip Vendor Sync Status ===")
  lines.push(
    `Global Switch : ${report.config.enabled ? "ACTIVE (enabled: true)" : "PAUSED (enabled: false)"}`
  )
  if (report.config.disabledVendors.length > 0) {
    lines.push(`Disabled      : ${report.config.disabledVendors.join(", ")}`)
  }
  lines.push(
    `PKT Clock     : ${report.pktClock.timestampPkt} (${report.withinActiveHours ? `IN WINDOW ${String(report.config.activeHoursPkt.startHour).padStart(2, "0")}:00-${String(report.config.activeHoursPkt.endHour).padStart(2, "0")}:00 PKT` : `OUTSIDE WINDOW ${String(report.config.activeHoursPkt.startHour).padStart(2, "0")}:00-${String(report.config.activeHoursPkt.endHour).padStart(2, "0")}:00 PKT`})`
  )
  lines.push(
    `Win32 Task    : ${report.schedule.taskName} -> ${report.schedule.installed ? `${report.schedule.status} (next=${report.schedule.nextRunTime ?? "n/a"})` : report.schedule.status}`
  )
  lines.push(`State Dir     : ${report.stateDir}`)
  lines.push("")
  lines.push(
    "Vendor   | Cooldown                        | Hashed (Pkg/Tkt/Htl) | Last Summary"
  )
  lines.push(
    "---------+---------------------------------+----------------------+-------------------------"
  )
  for (const key of RUNNER_VENDOR_KEYS) {
    const v = report.vendors[key]
    const cd = v.cooldown.active
      ? `OPEN until ${v.cooldown.cooldownUntilIso}`
      : "CLOSED"
    const counts = `${v.hashedCounts.packages}/${v.hashedCounts.tickets}/${v.hashedCounts.hotels}`
    lines.push(
      `${key.padEnd(8)} | ${cd.slice(0, 31).padEnd(31)} | ${counts.padEnd(20)} | ${v.lastSummaryAtIso ?? "never"}`
    )
  }
  lines.push("")
  lines.push(
    `SAER Queue    : ${report.saerQueueProgress.hydrated}/${report.saerQueueProgress.totalActive} hydrated (deepCache=${report.saerQueueProgress.deepCacheCount}, pending: 0-30d=${report.saerQueueProgress.buckets["0_30d"]}, 31-60d=${report.saerQueueProgress.buckets["31_60d"]}, 61d+=${report.saerQueueProgress.buckets["61d_plus"]}, stale=${report.saerQueueProgress.buckets.stale_refresh})`
  )
  const jCursor = report.jinnahCursorProgress
  lines.push(
    `Jinnah Cursor : page=${jCursor.nextPage}/${jCursor.totalPages ?? "?"} (cached=${jCursor.cachedPackagesCount}, sweepDone=${jCursor.sweepCompletedOnce ? "yes" : "no"}, seenInSweep=${jCursor.seenRefsInCurrentSweep}, lastSweep=${jCursor.lastFullSweepAtIso ?? "never"})`
  )
  return lines.join("\n")
}

export interface VendorCycleOutcome {
  vendor: RunnerVendorKey
  status: "synced" | "skipped_cooldown" | "skipped_empty" | "error"
  reason?: string
  summaryCounts?: { packages: number; tickets: number; hotels: number }
  saerDeepExpandedCount?: number
  saerSeatPatchedCount?: number
  jinnahPagesFetched?: number
  jinnahNextPage?: number
  jinnahTotalPages?: number | null
  jinnahSweepCompleted?: boolean
  ingestion?: VendorDeltaIngestionResult
}

export interface VendorSyncExecutionResult {
  ok: boolean
  exitCode: number
  skippedReason?:
    | "paused"
    | "outside_pkt_hours"
    | "lock_held"
    | "vendor_disabled"
    | "config_unavailable"
  message: string
  outcomes: Partial<Record<RunnerVendorKey, VendorCycleOutcome>>
  cyclesExecuted: number
}

export interface OrchestratorDeps {
  webDir?: string
  homeDir?: string
  stateDir?: string
  paths?: VendorSyncPaths
  transport?: VendorMcpTransport
  fetchImpl?: typeof fetch
  sleepFn?: (ms: number) => Promise<void>
  randomFn?: () => number
  nowFn?: () => number
  platform?: NodeJS.Platform
  execCommand?: ExecCommandFn
  isPidAlive?: (pid: number) => boolean
  upskyCommissionDeductionPkr?: number
  jinnahCommissionDeductionPkr?: number
  fetchLiveConfig?: boolean
  reportRunTelemetry?: boolean
  syncUrlOverride?: string
  syncTokenOverride?: string
  publishStagedFn?: (
    args: VendorSyncCliArgs
  ) => Promise<Record<string, unknown>>
  logOutput?: (line: string) => void
}

function recordCooldownOnState(
  state: VendorSyncState,
  vendor: RunnerVendorKey,
  err: unknown,
  nowMs: number
): string | null {
  const detected = detectAntiBanOrChallengeError(err)
  if (!detected.isAntiBan) return null
  const untilIso = computeCooldownExpiryIso(nowMs, detected.cooldownUntilIso)
  state.vendors[vendor].cooldownUntilIso = untilIso
  state.vendors[vendor].cooldownReason = detected.reason
  return untilIso
}

async function runJinnahCycle(params: {
  args: VendorSyncCliArgs
  config: VendorSyncConfig
  state: VendorSyncState
  deepCache: SaerDeepCache
  jinnahCache: JinnahPackagesCache
  paths: VendorSyncPaths
  transport: VendorMcpTransport
  logger: RotatingRunnerLogger
  syncUrl: string
  syncToken: string
  todayPkt: string
  nowMs: number
  nowFn?: () => number
  deadlineAtMs?: number
  fetchImpl?: typeof fetch
  sleepFn: (ms: number) => Promise<void>
  jinnahCommissionDeductionPkr: number
  dropBreakerRatio?: number
  dropBreakerConfirmations?: number
  jinnahPhase2Only?: boolean
  jinnahPhase1Refs?: readonly string[]
  jinnahPhase1OptionRefs?: Readonly<Record<string, readonly string[]>>
}): Promise<{
  outcome: VendorCycleOutcome
  deepCache: SaerDeepCache
  jinnahCache: JinnahPackagesCache
  jinnahPhase1Refs: string[]
  jinnahPhase1OptionRefs: Record<string, string[]>
}> {
  const {
    args,
    config,
    state,
    deepCache,
    paths,
    transport,
    logger,
    syncUrl,
    syncToken,
    todayPkt,
    nowMs,
  } = params
  const nowIso = new Date(nowMs).toISOString()
  const autoPublish = args.stageOnly ? false : config.autoPublish

  let jinnahCache = pruneExpiredJinnahCache(
    params.jinnahCache,
    todayPkt
  ).nextCache
  let phase1Refs = [...(params.jinnahPhase1Refs ?? [])]
  let phase1OptionRefs: Record<string, string[]> = {}
  if (params.jinnahPhase1OptionRefs) {
    for (const [k, v] of Object.entries(params.jinnahPhase1OptionRefs)) {
      phase1OptionRefs[k] = [...v]
    }
  }
  let phase1Healthy =
    params.jinnahPhase2Only === true ? phase1Refs.length > 0 : false
  const phase1RanCleanly = !params.jinnahPhase2Only
  let jinnahCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
  let jinnahTickets: AlRamlahVendorSyncTicketV2[] = []
  let jinnahPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
  let jinnahExportedAtIso = nowIso

  if (!params.jinnahPhase2Only) {
    try {
      const p1 = await transport.fetchJinnahGroupsSnapshot(
        todayPkt,
        params.jinnahCommissionDeductionPkr
      )
      const p1Packages = p1.packages ?? []
      jinnahTickets = p1.tickets ?? []
      jinnahCatalog = p1.calculatorCatalog
      jinnahPortalMeta = p1.portalMeta
      jinnahExportedAtIso = p1.exportedAtIso || nowIso
      phase1Healthy = p1Packages.length > 0

      if (!phase1Healthy) {
        logger.log(
          "warn",
          "jinnah.summary_empty",
          "Jinnah Phase 1 returned 0 packages; skipping reconciliation."
        )
        saveJinnahPackagesCache(paths, jinnahCache)
        return {
          deepCache,
          jinnahCache,
          jinnahPhase1Refs: [],
          jinnahPhase1OptionRefs: {},
          outcome: {
            vendor: "jinnah",
            status: "skipped_empty",
            reason: "Phase 1 returned 0 packages",
          },
        }
      }

      phase1Refs = Array.from(
        new Set(
          p1Packages.map((p) => p.flightGroupKey.trim() || p.vendorExternalRef)
        )
      )
      phase1OptionRefs = {}
      for (const p of p1Packages) {
        const gKey = p.flightGroupKey.trim() || p.vendorExternalRef.trim()
        if (!gKey) continue
        const opts =
          p.hotelOptions && p.hotelOptions.length > 0
            ? p.hotelOptions.map((o) => o.optionRef).filter(Boolean)
            : p.vendorExternalRef !== gKey
              ? [p.vendorExternalRef]
              : []
        if (opts.length > 0) {
          phase1OptionRefs[gKey] = Array.from(
            new Set([...(phase1OptionRefs[gKey] ?? []), ...opts])
          )
        }
      }
      const isStartOfSweep =
        state.jinnahCursor.nextPage === 1 &&
        state.jinnahCursor.currentSweepSeenRefs.length === 0
      if (isStartOfSweep) {
        state.jinnahCursor.seenOptionRefsByGroup = {}
      }

      jinnahCache = mergeJinnahPackagesIntoCache({
        cache: jinnahCache,
        incomingPackages: p1Packages,
        todayPkt,
        nowIso,
        mode: "phase1_groups",
        preserveExistingOptionsOnMidSweep: !isStartOfSweep,
      }).nextCache
      saveJinnahPackagesCache(paths, jinnahCache)

      state.vendors.jinnah.lastSummaryAtIso = nowIso
      state.vendors.jinnah.lastSuccessSummaryCounts = {
        packages: Object.keys(jinnahCache).length,
        tickets: jinnahTickets.length,
        hotels: jinnahCatalog?.hotels?.length ?? 0,
      }
      saveState(paths, state)
    } catch (err: unknown) {
      const until = recordCooldownOnState(state, "jinnah", err, nowMs)
      saveState(paths, state)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "jinnah.phase1_error", msg, {
        cooldownUntilIso: until,
      })
      return {
        deepCache,
        jinnahCache,
        jinnahPhase1Refs: phase1Refs,
        jinnahPhase1OptionRefs: phase1OptionRefs,
        outcome: { vendor: "jinnah", status: "error", reason: msg },
      }
    }
  }

  let sweepJustCompleted = false
  let jinnahPagesFetched = 0
  let jinnahPhase2Failed = false
  let nextSeenOptionRefsByGroup: Record<string, string[]> = {
    ...state.jinnahCursor.seenOptionRefsByGroup,
  }
  const phase1GroupKeySet = new Set(phase1Refs)

  const maxPages = Math.max(1, Math.min(8, config.jinnahPagesPerCycle))
  for (let step = 0; step < maxPages; step += 1) {
    const currentPage = state.jinnahCursor.nextPage
    try {
      const pageRes = await transport.fetchJinnahPackagesPage(
        currentPage,
        todayPkt,
        params.jinnahCommissionDeductionPkr
      )
      if (
        jinnahPortalMeta === undefined &&
        pageRes.payload.portalMeta !== undefined
      ) {
        jinnahPortalMeta = pageRes.payload.portalMeta
      }
      if (params.jinnahPhase2Only && pageRes.payload.exportedAtIso) {
        jinnahExportedAtIso = pageRes.payload.exportedAtIso
      }
      const paginationReliable =
        pageRes.pagination.paginationReliable ??
        (pageRes.pagination.totalPages !== null &&
          pageRes.pagination.totalPages >= 1)
      const pageTotalPages = pageRes.pagination.totalPages
      const prevTotalPages = state.jinnahCursor.totalPages

      if (
        !paginationReliable ||
        pageTotalPages === null ||
        pageTotalPages < 1
      ) {
        jinnahPhase2Failed = true
        logger.log(
          "warn",
          "jinnah.pagination_unreliable",
          `Jinnah Phase 2 page ${currentPage} returned unreliable pagination (totalPages=${String(pageTotalPages)}); aborting sweep without wrapping.`,
          { page: currentPage, totalPages: pageTotalPages }
        )
        break
      }

      if (
        currentPage > 1 &&
        prevTotalPages !== null &&
        pageTotalPages < prevTotalPages
      ) {
        jinnahPhase2Failed = true
        state.jinnahCursor.nextPage = 1
        state.jinnahCursor.totalPages = pageTotalPages
        state.jinnahCursor.currentSweepSeenRefs = []
        state.jinnahCursor.seenOptionRefsByGroup = {}
        saveState(paths, state)
        logger.log(
          "warn",
          "jinnah.pagination_shrunk",
          `Jinnah Phase 2 totalPages shrank mid-sweep (${prevTotalPages} -> ${pageTotalPages} on page ${currentPage}); resetting cursor to page 1 and aborting sweep without closing.`,
          { page: currentPage, prevTotalPages, nextTotalPages: pageTotalPages }
        )
        break
      }

      jinnahPagesFetched += 1
      const pagePackages = pageRes.payload.packages ?? []

      const mergeRes = mergeJinnahPackagesIntoCache({
        cache: jinnahCache,
        incomingPackages: pagePackages,
        todayPkt,
        nowIso,
        mode: "phase2_packages",
        phase1GroupKeys: phase1GroupKeySet,
        seenOptionRefsByGroup: nextSeenOptionRefsByGroup,
      })
      jinnahCache = mergeRes.nextCache
      nextSeenOptionRefsByGroup = mergeRes.seenOptionRefsByGroup
      state.jinnahCursor.seenOptionRefsByGroup = nextSeenOptionRefsByGroup

      const seenSet = new Set(state.jinnahCursor.currentSweepSeenRefs)
      for (const pkg of pagePackages) {
        const ref = pkg.flightGroupKey.trim() || pkg.vendorExternalRef
        if (ref) {
          seenSet.add(ref)
        }
      }
      state.jinnahCursor.currentSweepSeenRefs = Array.from(seenSet)
      state.jinnahCursor.totalPages = pageTotalPages
      state.vendors.jinnah.lastDeepAtIso = nowIso
      saveJinnahPackagesCache(paths, jinnahCache)

      if (currentPage >= pageTotalPages) {
        // Defer cursor wrap and cache prune until AFTER ingestVendorDelta() succeeds (E-031)
        sweepJustCompleted = true
        saveState(paths, state)
        break
      }

      state.jinnahCursor.nextPage = currentPage + 1
      saveState(paths, state)
    } catch (err: unknown) {
      jinnahPhase2Failed = true
      const until = recordCooldownOnState(state, "jinnah", err, nowMs)
      saveState(paths, state)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("warn", "jinnah.phase2_error", msg, {
        page: currentPage,
        cooldownUntilIso: until,
      })
      break
    }
  }

  let candidatePostSweepCache = jinnahCache
  let completedSweepActiveRefs: string[] = []
  const nextMissedSweeps: Record<string, number> = {
    ...state.jinnahCursor.missedPackageOnlySweeps,
  }

  if (sweepJustCompleted && !jinnahPhase2Failed) {
    const seenThisSweepGroupSet = new Set<string>([
      ...phase1Refs,
      ...state.jinnahCursor.currentSweepSeenRefs,
      ...Object.keys(nextSeenOptionRefsByGroup),
    ])
    const preserveGroupKeys = new Set<string>()

    for (const groupKey of Object.keys(jinnahCache)) {
      if (
        seenThisSweepGroupSet.has(groupKey) ||
        phase1GroupKeySet.has(groupKey)
      ) {
        delete nextMissedSweeps[groupKey]
      } else {
        const nextMiss = (nextMissedSweeps[groupKey] ?? 0) + 1
        if (nextMiss < 2) {
          nextMissedSweeps[groupKey] = nextMiss
          preserveGroupKeys.add(groupKey)
        } else {
          delete nextMissedSweeps[groupKey]
        }
      }
    }

    candidatePostSweepCache = pruneJinnahCacheAfterFullSweep(
      jinnahCache,
      nextSeenOptionRefsByGroup,
      phase1GroupKeySet,
      preserveGroupKeys,
      phase1OptionRefs
    ).nextCache

    completedSweepActiveRefs = Array.from(
      new Set(
        Object.values(candidatePostSweepCache).map(
          (e) => e.pkg.vendorExternalRef
        )
      )
    )
  }

  const workingPackages = Object.values(candidatePostSweepCache).map(
    (e) => e.pkg
  )
  const canReconcilePackages =
    phase1Healthy &&
    !jinnahPhase2Failed &&
    sweepJustCompleted &&
    completedSweepActiveRefs.length > 0
  const hasJinnahTicketsToTrack =
    jinnahTickets.length > 0 ||
    Object.keys(state.vendors.jinnah.itemHashes.tickets).length > 0
  const canReconcileTickets =
    phase1RanCleanly &&
    phase1Healthy &&
    !jinnahPhase2Failed &&
    (hasJinnahTicketsToTrack ||
      sweepJustCompleted ||
      Boolean(args.forceReconcile))

  let ingestion: VendorDeltaIngestionResult
  try {
    ingestion = await ingestVendorDelta({
      vendor: "jinnah",
      exportedAtIso: jinnahExportedAtIso,
      portalMeta: jinnahPortalMeta,
      packages: workingPackages,
      tickets: jinnahTickets,
      calculatorCatalog: jinnahCatalog,
      prevHashes: state.vendors.jinnah.itemHashes,
      summaryScanHealthy: canReconcilePackages,
      packageScanHealthy: canReconcilePackages,
      ticketScanHealthy: canReconcileTickets,
      ticketScopeComplete: canReconcileTickets && jinnahTickets.length === 0,
      reconcileWithFlight: canReconcilePackages,
      reconcileLandOnly:
        canReconcilePackages &&
        workingPackages.some((p) => p.packageMode === "land_only"),
      reconcileTickets: canReconcileTickets,
      forceReconcile: args.forceReconcile,
      forceRevalidate: state.vendors.jinnah.needsRevalidation,
      dropBreakerRatio: params.dropBreakerRatio,
      dropBreakerConfirmations: params.dropBreakerConfirmations,
      stageOnly: args.stageOnly,
      prevConsecutiveDropConfirmations:
        state.vendors.jinnah.consecutiveDropConfirmations,
      deadlineAtMs: params.deadlineAtMs,
      nowFn: params.nowFn,
      activePackageRefs: canReconcilePackages
        ? completedSweepActiveRefs
        : undefined,
      activeTicketRefs: canReconcileTickets
        ? jinnahTickets.map((t) => t.vendorExternalRef)
        : undefined,
      syncUrl,
      syncToken,
      chunkDelayMs: config.chunkDelayMs,
      autoPublish,
      dryRun: args.dryRun,
      fetchImpl: params.fetchImpl,
      sleepFn: params.sleepFn,
      onChunkCommitted: (nextHashes) => {
        state.vendors.jinnah.itemHashes = nextHashes
        saveState(paths, state)
      },
    })
  } catch (err: unknown) {
    if (err instanceof DeltaIngestionError && err.needsRevalidation) {
      state.vendors.jinnah.needsRevalidation = true
      saveState(paths, state)
    }
    const msg = err instanceof Error ? err.message : String(err)
    logger.log("error", "jinnah.ingest_error", msg)
    return {
      deepCache,
      jinnahCache,
      jinnahPhase1Refs: phase1Refs,
      jinnahPhase1OptionRefs: phase1OptionRefs,
      outcome: { vendor: "jinnah", status: "error", reason: msg },
    }
  }

  state.vendors.jinnah.itemHashes = ingestion.nextHashes
  state.vendors.jinnah.consecutiveDropConfirmations =
    ingestion.nextConsecutiveDropConfirmations
  state.vendors.jinnah.needsRevalidation = ingestion.needsRevalidation

  if (
    sweepJustCompleted &&
    !jinnahPhase2Failed &&
    !ingestion.abortedByDeadline
  ) {
    jinnahCache = candidatePostSweepCache
    saveJinnahPackagesCache(paths, jinnahCache)
    state.jinnahCursor.sweepCompletedOnce = true
    state.jinnahCursor.lastFullSweepAtIso = nowIso
    state.jinnahCursor.lastSweepCompletedAtIso = nowIso
    state.jinnahCursor.nextPage = 1
    state.jinnahCursor.currentSweepSeenRefs = []
    state.jinnahCursor.seenOptionRefsByGroup = {}
    state.jinnahCursor.missedPackageOnlySweeps = nextMissedSweeps
    state.vendors.jinnah.lastSuccessSummaryCounts = {
      packages: Object.keys(jinnahCache).length,
      tickets: jinnahTickets.length,
      hotels:
        jinnahCatalog?.hotels?.length ??
        state.vendors.jinnah.lastSuccessSummaryCounts?.hotels ??
        0,
    }
  }
  saveState(paths, state)

  return {
    deepCache,
    jinnahCache,
    jinnahPhase1Refs: phase1Refs,
    jinnahPhase1OptionRefs: phase1OptionRefs,
    outcome: {
      vendor: "jinnah",
      status: jinnahPhase2Failed ? "error" : "synced",
      ...(jinnahPhase2Failed
        ? {
            reason:
              state.vendors.jinnah.cooldownReason ??
              "Jinnah Phase 2 interrupted; reconciliation suppressed",
          }
        : {}),
      summaryCounts: {
        packages: workingPackages.length,
        tickets: jinnahTickets.length,
        hotels: jinnahCatalog?.hotels?.length ?? 0,
      },
      jinnahPagesFetched,
      jinnahNextPage: state.jinnahCursor.nextPage,
      jinnahTotalPages: state.jinnahCursor.totalPages,
      jinnahSweepCompleted: sweepJustCompleted,
      ingestion,
    },
  }
}

async function runSingleVendorCycle(params: {
  vendor: RunnerVendorKey
  args: VendorSyncCliArgs
  config: VendorSyncConfig
  state: VendorSyncState
  deepCache: SaerDeepCache
  jinnahCache?: JinnahPackagesCache
  paths: VendorSyncPaths
  transport: VendorMcpTransport
  logger: RotatingRunnerLogger
  syncUrl: string
  syncToken: string
  todayPkt: string
  nowMs: number
  nowFn?: () => number
  deadlineAtMs?: number
  fetchImpl?: typeof fetch
  sleepFn: (ms: number) => Promise<void>
  upskyCommissionDeductionPkr: number
  jinnahCommissionDeductionPkr?: number
  dropBreakerRatio?: number
  dropBreakerConfirmations?: number
  saerPhase2Only?: boolean
  saerSummaryFingerprints?: Readonly<Record<string, string>>
  jinnahPhase2Only?: boolean
  jinnahPhase1Refs?: readonly string[]
  jinnahPhase1OptionRefs?: Readonly<Record<string, readonly string[]>>
}): Promise<{
  outcome: VendorCycleOutcome
  deepCache: SaerDeepCache
  jinnahCache?: JinnahPackagesCache
  jinnahPhase1Refs?: string[]
  jinnahPhase1OptionRefs?: Record<string, string[]>
  remainingSaerUnhydrated?: number
  saerSummaryFingerprints?: Record<string, string>
}> {
  const {
    vendor,
    args,
    config,
    state,
    paths,
    transport,
    logger,
    syncUrl,
    syncToken,
    todayPkt,
    nowMs,
  } = params
  let deepCache = params.deepCache
  const nowIso = new Date(nowMs).toISOString()

  const cooldown = getEffectiveVendorCooldown(vendor, state, transport, nowMs)
  if (cooldown.active) {
    logger.log("warn", "vendor.skipped_cooldown", `${vendor} in cooldown`, {
      vendor,
      cooldownUntilIso: cooldown.cooldownUntilIso,
      reason: cooldown.reason,
    })
    return {
      deepCache,
      outcome: {
        vendor,
        status: "skipped_cooldown",
        reason: `${cooldown.reason ?? "Cooldown active"} (until ${cooldown.cooldownUntilIso})`,
      },
    }
  }

  const autoPublish = args.stageOnly ? false : config.autoPublish

  if (vendor === "jinnah") {
    return runJinnahCycle({
      args,
      config,
      state,
      deepCache,
      jinnahCache: params.jinnahCache ?? loadJinnahPackagesCache(paths),
      paths,
      transport,
      logger,
      syncUrl,
      syncToken,
      todayPkt,
      nowMs,
      nowFn: params.nowFn,
      deadlineAtMs: params.deadlineAtMs,
      fetchImpl: params.fetchImpl,
      sleepFn: params.sleepFn,
      jinnahCommissionDeductionPkr:
        params.jinnahCommissionDeductionPkr ??
        DEFAULT_JINNAH_COMMISSION_DEDUCTION_PKR,
      dropBreakerRatio: params.dropBreakerRatio,
      dropBreakerConfirmations: params.dropBreakerConfirmations,
      jinnahPhase2Only: params.jinnahPhase2Only,
      jinnahPhase1Refs: params.jinnahPhase1Refs,
      jinnahPhase1OptionRefs: params.jinnahPhase1OptionRefs,
    })
  }

  if (vendor === "saer") {
    let summaryPackages: AlRamlahVendorSyncPackageV2[] = []
    let summaryTickets: AlRamlahVendorSyncTicketV2[] = []
    let summaryCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let portalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let exportedAtIso = nowIso
    let summaryScanHealthy = false
    let saerTicketsComplete = true
    let selectedFlightIds: string[] = []
    let seatPatchedCount = 0
    let workingPackages: AlRamlahVendorSyncPackageV2[] = []
    let activePackageRefs: string[] = []
    let activeTicketRefs: string[] = []
    const summaryByFlightId = new Map<string, AlRamlahVendorSyncPackageV2>()
    const saerSummaryFingerprints: Record<string, string> = {}

    if (!params.saerPhase2Only) {
      try {
        const p1 = await transport.fetchSaerSummary(todayPkt)
        summaryPackages = p1.packages ?? []
        summaryTickets = p1.tickets ?? []
        summaryCatalog = p1.calculatorCatalog
        portalMeta = p1.portalMeta
        exportedAtIso = p1.exportedAtIso || nowIso
        saerTicketsComplete = p1.ticketsComplete !== false
        summaryScanHealthy =
          summaryPackages.length > 0 || summaryTickets.length > 0
      } catch (err: unknown) {
        const until = recordCooldownOnState(state, "saer", err, nowMs)
        saveState(paths, state)
        const msg = err instanceof Error ? err.message : String(err)
        logger.log("error", "saer.phase1_error", msg, {
          cooldownUntilIso: until,
        })
        return {
          deepCache,
          outcome: { vendor: "saer", status: "error", reason: msg },
        }
      }

      if (!summaryScanHealthy) {
        logger.log(
          "warn",
          "saer.summary_empty",
          "SAER Phase 1 returned 0 packages and 0 tickets; skipping reconciliation."
        )
        return {
          deepCache,
          outcome: {
            vendor: "saer",
            status: "skipped_empty",
            reason: "Phase 1 returned 0 packages and 0 tickets",
          },
        }
      }

      for (const sPkg of summaryPackages) {
        if (sPkg.packageMode === "with_flight") {
          const fid = extractSaerFlightId(sPkg)
          if (fid) {
            summaryByFlightId.set(fid, sPkg)
            saerSummaryFingerprints[fid] = computeSaerPriceFingerprint(sPkg)
          }
        }
      }

      const plan = planSaerFlightQueue({
        summaryPackages,
        existingQueue: state.saerQueue,
        deepCache,
        todayPkt,
        maxFlightsPerCycle: config.saerFlightsPerCycle,
        refreshTtlHours: config.saerDeepRefreshTtlHours,
        nowMs,
      })

      state.saerQueue = plan.nextQueue
      deepCache = plan.nextDeepCache
      selectedFlightIds = plan.selectedFlightIds
      seatPatchedCount = plan.seatPatchedFlightIds.length
      state.vendors.saer.lastSummaryAtIso = nowIso
      state.vendors.saer.lastSuccessSummaryCounts = {
        packages: summaryPackages.length,
        tickets: summaryTickets.length,
        hotels: summaryCatalog?.hotels?.length ?? 0,
      }
      saveDeepCache(paths, deepCache)
      saveState(paths, state)

      const changedPriceSet = new Set(plan.changedPriceFlightIds)

      for (const sPkg of summaryPackages) {
        if (sPkg.packageMode !== "with_flight") {
          workingPackages.push(sPkg)
          continue
        }
        const fid = extractSaerFlightId(sPkg)
        const cached =
          deepCache[fid] ??
          deepCache[`saer:flight:${fid}`] ??
          deepCache[sPkg.flightGroupKey]
        const needsPriceRefresh =
          changedPriceSet.has(fid) ||
          state.saerQueue.flights[fid]?.pendingPriceRefresh === true
        if (needsPriceRefresh) {
          // NEVER push a 3-row summary over an existing >3-row deepCache entry (E-030)
          if (cached && (cached.pkg.hotelOptions?.length ?? 0) > 3) {
            continue
          }
          workingPackages.push(sPkg)
          continue
        }
        workingPackages.push(cached?.pkg ?? sPkg)
      }
      activePackageRefs = summaryPackages.map((p) => p.vendorExternalRef)
      activeTicketRefs = summaryTickets.map((t) => t.vendorExternalRef)
    } else {
      const pending = selectPendingSaerFlightsFromQueue({
        queue: state.saerQueue,
        deepCache,
        todayPkt,
        maxFlightsPerCycle: config.saerFlightsPerCycle,
        refreshTtlHours: config.saerDeepRefreshTtlHours,
        includeStale: false,
        nowMs,
      })
      selectedFlightIds = pending.selectedFlightIds
    }

    let phase2Failed = false
    let partialDeepFailure = false
    let saerDeepExpandedCount = 0

    if (selectedFlightIds.length > 0) {
      try {
        const p2 = await transport.fetchSaerDeepFlights(
          selectedFlightIds,
          todayPkt
        )
        const deepPkgs = p2.packages ?? []
        const failedFlightSet = new Set(p2.failedFlightIds ?? [])
        const expandedFlightSet = Array.isArray(p2.expandedFlightIds)
          ? new Set(p2.expandedFlightIds)
          : null
        if (failedFlightSet.size > 0) {
          partialDeepFailure = true
          logger.log(
            "warn",
            "saer.phase2_partial_failure",
            `SAER Phase 2 skipped ${failedFlightSet.size} failed flight(s) for next-cycle retry.`,
            { failedFlightIds: Array.from(failedFlightSet) }
          )
        }

        const byFlightId = new Map<string, AlRamlahVendorSyncPackageV2>()
        const returnedFlightSet = new Set<string>()
        let queueOrCacheMutated = false

        for (const deepPkg of deepPkgs) {
          const fid = extractSaerFlightId(deepPkg)
          if (!fid || failedFlightSet.has(fid)) continue
          returnedFlightSet.add(fid)

          const depDate = deepPkg.outboundFlight?.departureDate ?? todayPkt
          const legacyKey = `saer:flight:${fid}`
          const existingCache = deepCache[fid] ?? deepCache[legacyKey]
          const prevLen = existingCache?.pkg.hotelOptions?.length ?? 0
          const nextLen = deepPkg.hotelOptions?.length ?? 0
          const isExplicitlyExpanded =
            expandedFlightSet !== null && expandedFlightSet.has(fid)

          if (prevLen > 3 && nextLen <= 3) {
            const nextStreak =
              (state.saerQueue.flights[fid]?.lowOptionStreak ?? 0) + 1
            if (!isExplicitlyExpanded && nextStreak < 2) {
              if (state.saerQueue.flights[fid]) {
                state.saerQueue.flights[fid] = {
                  ...state.saerQueue.flights[fid]!,
                  lowOptionStreak: nextStreak,
                  lastSeenAtIso: nowIso,
                }
                queueOrCacheMutated = true
              }
              continue
            }
          }

          deepCache[fid] = {
            flightId: fid,
            departureDate: depDate,
            hydratedAtIso: nowIso,
            pkg: deepPkg,
          }
          delete deepCache[legacyKey]

          const existingQueueEntry = state.saerQueue.flights[fid]
          if (existingQueueEntry) {
            const summaryForFid = summaryByFlightId.get(fid)
            const wave0SummaryFp = params.saerSummaryFingerprints?.[fid]
            const existingFp = existingQueueEntry.priceFingerprint?.trim()
            const committedFp = summaryForFid
              ? computeSaerPriceFingerprint(summaryForFid)
              : wave0SummaryFp
                ? wave0SummaryFp
                : existingFp
                  ? existingFp
                  : computeSaerPriceFingerprint(deepPkg)
            state.saerQueue.flights[fid] = {
              ...existingQueueEntry,
              seats: deepPkg.seatsAvailable,
              priceFingerprint: committedFp,
              pendingPriceRefresh: false,
              lowOptionStreak: 0,
              hydratedAtIso: nowIso,
              lastSeenAtIso: nowIso,
            }
          }
          byFlightId.set(fid, deepPkg)
          saerDeepExpandedCount += 1
          queueOrCacheMutated = true
        }

        // Evict vanished flights absent from healthy Phase 2 deep response (E-077),
        // but NEVER evict on a silent empty HTTP 200 when prior healthy inventory exists.
        const evictedFlightIds = new Set<string>()
        const hadPreviousSaerInventory =
          Object.keys(deepCache).length > 0 ||
          Object.keys(state.saerQueue.flights).length > 0 ||
          summaryPackages.length > 0
        const isSilentEmptyPhase2 =
          selectedFlightIds.length > 0 &&
          failedFlightSet.size === 0 &&
          deepPkgs.length === 0 &&
          returnedFlightSet.size === 0 &&
          hadPreviousSaerInventory

        if (isSilentEmptyPhase2) {
          phase2Failed = true
          logger.log(
            "warn",
            "saer.phase2_silent_empty",
            `SAER Phase 2 returned 0 packages for ${selectedFlightIds.length} requested flight(s) with HTTP 200; refusing to evict live inventory.`,
            {
              selectedFlightCount: selectedFlightIds.length,
              selectedFlightIds,
            }
          )
        } else if (failedFlightSet.size === 0) {
          for (const requestedFid of selectedFlightIds) {
            if (!returnedFlightSet.has(requestedFid)) {
              evictedFlightIds.add(requestedFid)
              delete deepCache[requestedFid]
              delete deepCache[`saer:flight:${requestedFid}`]
              delete state.saerQueue.flights[requestedFid]
              queueOrCacheMutated = true
            }
          }
        }

        if (evictedFlightIds.size > 0) {
          workingPackages = workingPackages.filter((pkg) => {
            if (pkg.packageMode !== "with_flight") return true
            return !evictedFlightIds.has(extractSaerFlightId(pkg))
          })
          activePackageRefs = activePackageRefs.filter((ref) => {
            const fid = ref.startsWith("saer:flight:")
              ? ref.slice("saer:flight:".length)
              : ref
            return !evictedFlightIds.has(fid)
          })
        }

        if (saerDeepExpandedCount > 0 || queueOrCacheMutated) {
          if (saerDeepExpandedCount > 0) {
            state.vendors.saer.lastDeepAtIso = nowIso
          }
          saveDeepCache(paths, deepCache)
          saveState(paths, state)

          if (params.saerPhase2Only) {
            workingPackages = Array.from(byFlightId.values())
          } else if (byFlightId.size > 0) {
            const seenRefs = new Set<string>()
            workingPackages = workingPackages.map((pkg) => {
              const fid = extractSaerFlightId(pkg)
              const expanded = byFlightId.get(fid)
              if (expanded) {
                seenRefs.add(expanded.vendorExternalRef)
                return expanded
              }
              seenRefs.add(pkg.vendorExternalRef)
              return pkg
            })
            for (const expanded of byFlightId.values()) {
              if (!seenRefs.has(expanded.vendorExternalRef)) {
                workingPackages.push(expanded)
              }
            }
          }
        }
      } catch (err: unknown) {
        phase2Failed = true
        const until = recordCooldownOnState(state, "saer", err, nowMs)
        saveState(paths, state)
        const msg = err instanceof Error ? err.message : String(err)
        logger.log("warn", "saer.phase2_error", msg, {
          cooldownUntilIso: until,
          selectedFlightIds,
        })
      }
    }

    const canReconcilePackages =
      !params.saerPhase2Only &&
      summaryScanHealthy &&
      !phase2Failed &&
      !partialDeepFailure
    const canReconcileTickets =
      !params.saerPhase2Only &&
      summaryScanHealthy &&
      !phase2Failed &&
      saerTicketsComplete
    const hasLandOnlyInSummary = summaryPackages.some(
      (p) => p.packageMode === "land_only"
    )

    let ingestion: VendorDeltaIngestionResult
    try {
      ingestion = await ingestVendorDelta({
        vendor: "saer",
        exportedAtIso,
        portalMeta,
        packages: workingPackages,
        tickets: summaryTickets,
        calculatorCatalog: summaryCatalog,
        prevHashes: state.vendors.saer.itemHashes,
        summaryScanHealthy: canReconcilePackages,
        packageScanHealthy: canReconcilePackages,
        ticketScanHealthy: canReconcileTickets,
        packageScopeComplete:
          canReconcilePackages && activePackageRefs.length === 0,
        ticketScopeComplete:
          canReconcileTickets && activeTicketRefs.length === 0,
        reconcileWithFlight: true,
        reconcileLandOnly: hasLandOnlyInSummary,
        reconcileTickets: saerTicketsComplete,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.saer.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.saer.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        activePackageRefs: canReconcilePackages ? activePackageRefs : undefined,
        activeTicketRefs: canReconcileTickets ? activeTicketRefs : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublish,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.saer.itemHashes = nextHashes
          saveState(paths, state)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError && err.needsRevalidation) {
        state.vendors.saer.needsRevalidation = true
        saveState(paths, state)
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "saer.ingest_error", msg)
      return {
        deepCache,
        outcome: { vendor: "saer", status: "error", reason: msg },
      }
    }

    state.vendors.saer.itemHashes = ingestion.nextHashes
    state.vendors.saer.consecutiveDropConfirmations =
      ingestion.nextConsecutiveDropConfirmations
    state.vendors.saer.needsRevalidation = ingestion.needsRevalidation
    saveState(paths, state)

    const remainingPending = selectPendingSaerFlightsFromQueue({
      queue: state.saerQueue,
      deepCache,
      todayPkt,
      maxFlightsPerCycle: config.saerFlightsPerCycle,
      nowMs,
    }).remainingUnhydratedCount
    const pendingPriceRefreshes = Object.values(state.saerQueue.flights).filter(
      (f) => f.departureDate >= todayPkt && f.pendingPriceRefresh
    ).length

    return {
      deepCache,
      remainingSaerUnhydrated: remainingPending + pendingPriceRefreshes,
      ...(Object.keys(saerSummaryFingerprints).length > 0
        ? { saerSummaryFingerprints }
        : {}),
      outcome: {
        vendor: "saer",
        status: phase2Failed ? "error" : "synced",
        ...(phase2Failed
          ? {
              reason:
                state.vendors.saer.cooldownReason ??
                "SAER Phase 2 interrupted; reconciliation suppressed",
            }
          : {}),
        summaryCounts: {
          packages: workingPackages.length,
          tickets: summaryTickets.length,
          hotels: summaryCatalog?.hotels?.length ?? 0,
        },
        saerDeepExpandedCount,
        saerSeatPatchedCount: seatPatchedCount,
        ingestion,
      },
    }
  }

  if (vendor === "upsky") {
    let summaryPackages: AlRamlahVendorSyncPackageV2[] = []
    let masterTickets: AlRamlahVendorSyncTicketV2[] = []
    let summaryCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let portalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let exportedAtIso = nowIso

    try {
      const p1 = await transport.fetchUpskySummary(
        todayPkt,
        params.upskyCommissionDeductionPkr
      )
      summaryPackages = p1.packages ?? []
      masterTickets = p1.tickets ?? []
      summaryCatalog = p1.calculatorCatalog
      portalMeta = p1.portalMeta
      exportedAtIso = p1.exportedAtIso || nowIso
    } catch (err: unknown) {
      const until = recordCooldownOnState(state, "upsky", err, nowMs)
      saveState(paths, state)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "upsky.phase1_error", msg, {
        cooldownUntilIso: until,
      })
      return {
        deepCache,
        outcome: { vendor: "upsky", status: "error", reason: msg },
      }
    }

    const summaryHealthy =
      summaryPackages.length > 0 || masterTickets.length > 0
    if (!summaryHealthy) {
      logger.log(
        "warn",
        "upsky.summary_empty",
        "UpSky Phase 1 returned 0 packages and 0 tickets; skipping reconciliation."
      )
      return {
        deepCache,
        outcome: {
          vendor: "upsky",
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages and 0 tickets",
        },
      }
    }

    state.vendors.upsky.lastSummaryAtIso = nowIso
    state.vendors.upsky.lastSuccessSummaryCounts = {
      packages: summaryPackages.length,
      tickets: masterTickets.length,
      hotels: summaryCatalog?.hotels?.length ?? 0,
    }
    saveState(paths, state)

    const secondaryPlan = planUpskySecondaryWork({
      cursor: state.upskyCursor,
      nowMs,
      tabsPerCycle: config.upskyTabsPerCycle,
      hotelRatesTtlHours: config.upskyHotelRatesTtlHours,
    })

    let phase2Failed = false
    for (const cat of secondaryPlan.selectedCategories) {
      try {
        const catRes = await transport.fetchUpskyCategoryTickets(cat, todayPkt)
        state.upskyCursor.categoryTicketsCache[cat] = (
          catRes.tickets ?? []
        ).filter((t) => !t.outboundDate || t.outboundDate >= todayPkt)
      } catch (err: unknown) {
        phase2Failed = true
        const until = recordCooldownOnState(state, "upsky", err, nowMs)
        saveState(paths, state)
        logger.log(
          "warn",
          "upsky.phase2_category_error",
          err instanceof Error ? err.message : String(err),
          { category: cat, cooldownUntilIso: until }
        )
        break
      }
    }

    state.upskyCursor.categoryTicketsCache =
      pruneExpiredUpskyCategoryTicketsCache(
        state.upskyCursor.categoryTicketsCache,
        todayPkt
      )

    if (!phase2Failed) {
      state.upskyCursor.nextCategoryIndex = secondaryPlan.nextCategoryIndex
    }

    const cachedHotelMap = readUpskyHotelRatesCache(
      state.upskyCursor.hotelRatesCache
    )

    if (!phase2Failed && secondaryPlan.shouldFetchHotelRates) {
      try {
        const ratesRes = await transport.fetchUpskyHotelRates(
          todayPkt,
          params.upskyCommissionDeductionPkr
        )
        const extraHotels = ratesRes.calculatorCatalog?.hotels ?? []
        if (extraHotels.length > 0) {
          for (const h of extraHotels) {
            const existing = cachedHotelMap.get(h.vendorHotelRef)
            const coalesced = coalesceUpskyCatalogHotel(existing, h)
            cachedHotelMap.set(h.vendorHotelRef, coalesced)
            state.upskyCursor.hotelRatesCache[h.vendorHotelRef] = coalesced
          }
          state.vendors.upsky.lastDeepAtIso = nowIso
        }
        // Always advance hotel-rates timestamp on successful fetch (even 0 rows) to prevent 45m polling loops
        state.upskyCursor.lastHotelRatesAtIso = nowIso
      } catch (err: unknown) {
        phase2Failed = true
        const until = recordCooldownOnState(state, "upsky", err, nowMs)
        saveState(paths, state)
        logger.log(
          "warn",
          "upsky.phase2_hotels_error",
          err instanceof Error ? err.message : String(err),
          { cooldownUntilIso: until }
        )
      }
    }

    // Coalesce cached enriched hotel rates onto summaryCatalog so 45m cycles don't thrash hashes (E-036)
    if (
      (summaryCatalog?.hotels && summaryCatalog.hotels.length > 0) ||
      cachedHotelMap.size > 0
    ) {
      const mergedHotelsByRef = new Map<string, UpskyCatalogHotel>()
      for (const h of summaryCatalog?.hotels ?? []) {
        const cached = cachedHotelMap.get(h.vendorHotelRef)
        const coalesced = coalesceUpskyCatalogHotel(cached, h)
        mergedHotelsByRef.set(h.vendorHotelRef, coalesced)
      }
      for (const [ref, cached] of cachedHotelMap.entries()) {
        if (!mergedHotelsByRef.has(ref)) {
          mergedHotelsByRef.set(ref, cached)
        }
      }
      summaryCatalog = {
        ...(summaryCatalog ?? {}),
        hotels: Array.from(mergedHotelsByRef.values()),
      }
    }
    saveState(paths, state)

    const enrichedTickets = mergeUpskyCategoryTickets(
      masterTickets,
      state.upskyCursor.categoryTicketsCache,
      todayPkt
    )
    const canReconcile = summaryHealthy && !phase2Failed

    let ingestion: VendorDeltaIngestionResult
    try {
      ingestion = await ingestVendorDelta({
        vendor: "upsky",
        exportedAtIso,
        portalMeta,
        packages: summaryPackages,
        tickets: enrichedTickets,
        calculatorCatalog: summaryCatalog,
        prevHashes: state.vendors.upsky.itemHashes,
        summaryScanHealthy: canReconcile,
        packageScanHealthy: canReconcile,
        ticketScanHealthy: canReconcile,
        packageScopeComplete: canReconcile && summaryPackages.length === 0,
        ticketScopeComplete: canReconcile && enrichedTickets.length === 0,
        reconcileWithFlight: true,
        reconcileLandOnly: summaryPackages.some(
          (p) => p.packageMode === "land_only"
        ),
        reconcileTickets: true,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.upsky.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.upsky.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        activePackageRefs: canReconcile
          ? summaryPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: canReconcile
          ? enrichedTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublish,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.upsky.itemHashes = nextHashes
          saveState(paths, state)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError && err.needsRevalidation) {
        state.vendors.upsky.needsRevalidation = true
        saveState(paths, state)
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "upsky.ingest_error", msg)
      return {
        deepCache,
        outcome: { vendor: "upsky", status: "error", reason: msg },
      }
    }

    state.vendors.upsky.itemHashes = ingestion.nextHashes
    state.vendors.upsky.consecutiveDropConfirmations =
      ingestion.nextConsecutiveDropConfirmations
    state.vendors.upsky.needsRevalidation = ingestion.needsRevalidation
    saveState(paths, state)

    return {
      deepCache,
      outcome: {
        vendor: "upsky",
        status: phase2Failed ? "error" : "synced",
        ...(phase2Failed
          ? {
              reason:
                state.vendors.upsky.cooldownReason ?? "UpSky Phase 2 error",
            }
          : {}),
        summaryCounts: {
          packages: summaryPackages.length,
          tickets: enrichedTickets.length,
          hotels: summaryCatalog?.hotels?.length ?? 0,
        },
        ingestion,
      },
    }
  }

  if (vendor === "rahimia") {
    let rahimiaPackages: AlRamlahVendorSyncPackageV2[] = []
    let rahimiaTickets: AlRamlahVendorSyncTicketV2[] = []
    let rahimiaCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let rahimiaPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let rahimiaExportedAtIso = nowIso

    try {
      const p1 = await transport.fetchRahimiaSummary(todayPkt)
      rahimiaPackages = p1.packages ?? []
      rahimiaTickets = p1.tickets ?? []
      rahimiaCatalog = p1.calculatorCatalog
      rahimiaPortalMeta = p1.portalMeta
      rahimiaExportedAtIso = p1.exportedAtIso || nowIso
    } catch (err: unknown) {
      const until = recordCooldownOnState(state, "rahimia", err, nowMs)
      saveState(paths, state)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "rahimia.phase1_error", msg, {
        cooldownUntilIso: until,
      })
      return {
        deepCache,
        outcome: { vendor: "rahimia", status: "error", reason: msg },
      }
    }

    if (rahimiaPackages.length === 0) {
      logger.log(
        "warn",
        "rahimia.summary_empty",
        "Rahimia Phase 1 returned 0 packages; skipping reconciliation (possible auth expiry or empty feed)."
      )
      return {
        deepCache,
        outcome: {
          vendor: "rahimia",
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages",
        },
      }
    }

    const preservedRahimiaHotelCount =
      rahimiaCatalog?.hotels?.length ??
      state.vendors.rahimia.lastSuccessSummaryCounts?.hotels ??
      0
    state.vendors.rahimia.lastSummaryAtIso = nowIso
    state.vendors.rahimia.lastSuccessSummaryCounts = {
      packages: rahimiaPackages.length,
      tickets: rahimiaTickets.length,
      hotels: preservedRahimiaHotelCount,
    }
    saveState(paths, state)

    let rahimiaIngestion: VendorDeltaIngestionResult
    try {
      rahimiaIngestion = await ingestVendorDelta({
        vendor: "rahimia",
        exportedAtIso: rahimiaExportedAtIso,
        portalMeta: rahimiaPortalMeta,
        packages: rahimiaPackages,
        tickets: rahimiaTickets,
        calculatorCatalog: rahimiaCatalog,
        prevHashes: state.vendors.rahimia.itemHashes,
        summaryScanHealthy: true,
        packageScanHealthy: true,
        ticketScanHealthy: true,
        packageScopeComplete: false,
        ticketScopeComplete: rahimiaTickets.length === 0,
        reconcileWithFlight: true,
        reconcileLandOnly: rahimiaPackages.some(
          (p) => p.packageMode === "land_only"
        ),
        reconcileTickets: true,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.rahimia.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.rahimia.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        activePackageRefs: rahimiaPackages.map((p) => p.vendorExternalRef),
        activeTicketRefs: rahimiaTickets.map((t) => t.vendorExternalRef),
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublish,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.rahimia.itemHashes = nextHashes
          saveState(paths, state)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError && err.needsRevalidation) {
        state.vendors.rahimia.needsRevalidation = true
        saveState(paths, state)
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "rahimia.ingest_error", msg)
      return {
        deepCache,
        outcome: { vendor: "rahimia", status: "error", reason: msg },
      }
    }

    state.vendors.rahimia.itemHashes = rahimiaIngestion.nextHashes
    state.vendors.rahimia.consecutiveDropConfirmations =
      rahimiaIngestion.nextConsecutiveDropConfirmations
    state.vendors.rahimia.needsRevalidation = rahimiaIngestion.needsRevalidation
    saveState(paths, state)

    return {
      deepCache,
      outcome: {
        vendor: "rahimia",
        status: "synced",
        summaryCounts: {
          packages: rahimiaPackages.length,
          tickets: rahimiaTickets.length,
          hotels: preservedRahimiaHotelCount,
        },
        ingestion: rahimiaIngestion,
      },
    }
  } else if (vendor === "tfc") {
    let tfcPackages: AlRamlahVendorSyncPackageV2[] = []
    let tfcTickets: AlRamlahVendorSyncTicketV2[] = []
    let tfcCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let tfcExportedAtIso = nowIso

    try {
      const p1 = await transport.fetchTfcSummary(todayPkt)
      tfcPackages = p1.packages ?? []
      tfcTickets = p1.tickets ?? []
      tfcCatalog = p1.calculatorCatalog
      tfcExportedAtIso = p1.exportedAtIso || nowIso
    } catch (err: unknown) {
      const until = recordCooldownOnState(state, "tfc", err, nowMs)
      saveState(paths, state)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "tfc.phase1_error", msg, { cooldownUntilIso: until })
      return {
        deepCache,
        outcome: { vendor: "tfc", status: "error", reason: msg },
      }
    }

    const tfcHealthy = tfcPackages.length > 0 || tfcTickets.length > 0
    if (!tfcHealthy) {
      logger.log(
        "warn",
        "tfc.summary_empty",
        "TFC Phase 1 returned 0 packages and 0 tickets; skipping reconciliation."
      )
      return {
        deepCache,
        outcome: {
          vendor: "tfc",
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages and 0 tickets",
        },
      }
    }

    const preservedHotelCount =
      tfcCatalog?.hotels?.length ??
      state.vendors.tfc.lastSuccessSummaryCounts?.hotels ??
      0
    state.vendors.tfc.lastSummaryAtIso = nowIso
    state.vendors.tfc.lastSuccessSummaryCounts = {
      packages: tfcPackages.length,
      tickets: tfcTickets.length,
      hotels: preservedHotelCount,
    }
    saveState(paths, state)

    const tfcPlan = planTfcSecondaryWork({
      cursor: state.tfcCursor,
      nowMs,
      catalogTtlHours: config.tfcCatalogTtlHours,
    })
    let tfcPhase2Failed = false
    let tfcCatalogFetchedOk = false

    if (tfcPlan.shouldFetchCalculatorCatalog) {
      try {
        const catRes = await transport.fetchTfcCalculatorCatalog()
        tfcCatalog = catRes.calculatorCatalog
        tfcCatalogFetchedOk = true
      } catch (err: unknown) {
        tfcPhase2Failed = true
        const until = recordCooldownOnState(state, "tfc", err, nowMs)
        saveState(paths, state)
        logger.log(
          "warn",
          "tfc.phase2_catalog_error",
          err instanceof Error ? err.message : String(err),
          { cooldownUntilIso: until }
        )
      }
    }

    // Phase 1 fetchTfcSummary returns the full package & ticket set; decouple reconciliation from Phase 2 catalog TTL/failure (E-040)
    const canReconcileTfc = tfcHealthy
    let tfcIngestion: VendorDeltaIngestionResult
    try {
      tfcIngestion = await ingestVendorDelta({
        vendor: "tfc",
        exportedAtIso: tfcExportedAtIso,
        packages: tfcPackages,
        tickets: tfcTickets,
        calculatorCatalog: tfcCatalog,
        prevHashes: state.vendors.tfc.itemHashes,
        summaryScanHealthy: canReconcileTfc,
        packageScanHealthy: tfcHealthy,
        ticketScanHealthy: tfcHealthy,
        packageScopeComplete: canReconcileTfc && tfcPackages.length === 0,
        ticketScopeComplete: canReconcileTfc && tfcTickets.length === 0,
        reconcileWithFlight: true,
        reconcileLandOnly: tfcPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: true,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.tfc.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.tfc.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        activePackageRefs: canReconcileTfc
          ? tfcPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: canReconcileTfc
          ? tfcTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublish,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.tfc.itemHashes = nextHashes
          saveState(paths, state)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError && err.needsRevalidation) {
        state.vendors.tfc.needsRevalidation = true
        saveState(paths, state)
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "tfc.ingest_error", msg)
      return {
        deepCache,
        outcome: { vendor: "tfc", status: "error", reason: msg },
      }
    }

    state.vendors.tfc.itemHashes = tfcIngestion.nextHashes
    state.vendors.tfc.consecutiveDropConfirmations =
      tfcIngestion.nextConsecutiveDropConfirmations
    state.vendors.tfc.needsRevalidation = tfcIngestion.needsRevalidation

    if (tfcCatalogFetchedOk && !args.dryRun && !tfcIngestion.abortedByDeadline) {
      state.tfcCursor.lastCalculatorCatalogAtIso = nowIso
      state.vendors.tfc.lastDeepAtIso = nowIso
      state.vendors.tfc.lastSuccessSummaryCounts = {
        packages: tfcPackages.length,
        tickets: tfcTickets.length,
        hotels: tfcCatalog?.hotels?.length ?? preservedHotelCount,
      }
    }
    saveState(paths, state)

    return {
      deepCache,
      outcome: {
        vendor: "tfc",
        status: tfcPhase2Failed ? "error" : "synced",
        ...(tfcPhase2Failed
          ? { reason: state.vendors.tfc.cooldownReason ?? "TFC Phase 2 error" }
          : {}),
        summaryCounts: {
          packages: tfcPackages.length,
          tickets: tfcTickets.length,
          hotels: tfcCatalog?.hotels?.length ?? preservedHotelCount,
        },
        ingestion: tfcIngestion,
      },
    }
  } else {
    const _exhaustive: never = vendor
    throw new Error(`Unsupported runner vendor: ${String(_exhaustive)}`)
  }
}

export async function executeVendorSyncCommand(
  args: VendorSyncCliArgs,
  deps: OrchestratorDeps = {}
): Promise<VendorSyncExecutionResult> {
  const homeDir = deps.homeDir ?? os.homedir()
  const webDir = deps.webDir ?? process.cwd()
  const paths =
    deps.paths ??
    resolveVendorSyncPaths({
      homeDir,
      stateDir: deps.stateDir,
    })
  const transport = deps.transport ?? createMcpTransport({ homeDir })
  const sleepFn = deps.sleepFn ?? defaultSleep
  const randomFn = deps.randomFn ?? Math.random
  const nowFn = deps.nowFn ?? Date.now
  const out = deps.logOutput ?? ((line: string) => console.log(line))
  const logger = new RotatingRunnerLogger(paths)

  if (args.command === "status") {
    const report = buildVendorSyncStatusReport({
      paths,
      transport,
      now: new Date(nowFn()),
      platform: deps.platform,
      execCommand: deps.execCommand,
    })
    const formatted = args.json
      ? JSON.stringify(report, null, 2)
      : formatVendorSyncStatusReport(report)
    out(formatted)
    return {
      ok: true,
      exitCode: 0,
      message: formatted,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (args.command === "pause") {
    const { config } = loadOrInitConfig(paths)
    saveConfig(paths, { ...config, enabled: false })
    logger.log(
      "info",
      "config.paused",
      "Vendor drip sync paused (enabled: false)."
    )
    const msg =
      "[vendor:sync] Paused automated vendor sync (config.json -> enabled: false)."
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (args.command === "resume") {
    const { config } = loadOrInitConfig(paths)
    saveConfig(paths, { ...config, enabled: true })
    logger.log(
      "info",
      "config.resumed",
      "Vendor drip sync resumed (enabled: true)."
    )
    const msg =
      "[vendor:sync] Resumed automated vendor sync (config.json -> enabled: true, 09:00-23:00 PKT)."
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (args.command === "schedule:status") {
    const status = getScheduledTaskStatus({
      platform: deps.platform,
      execCommand: deps.execCommand,
    })
    const msg = args.json
      ? JSON.stringify(status, null, 2)
      : `[vendor:sync] Scheduled Task "${status.taskName}": ${status.installed ? `${status.status} (next=${status.nextRunTime ?? "n/a"}, last=${status.lastRunTime ?? "n/a"})` : status.status}`
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (args.command === "schedule:install") {
    const status = installScheduledTask({
      webDir,
      platform: deps.platform,
      execCommand: deps.execCommand,
      confirmTargetHost: args.confirmTarget,
    })
    logger.log("info", "schedule.installed", `Installed ${status.taskName}`)
    const msg = `[vendor:sync] Installed Windows Scheduled Task "${status.taskName}" (every 45m).`
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (args.command === "schedule:uninstall") {
    const res = uninstallScheduledTask({
      platform: deps.platform,
      execCommand: deps.execCommand,
    })
    logger.log(
      "info",
      "schedule.uninstalled",
      `Uninstalled ${res.status.taskName}`
    )
    const msg = res.removed
      ? `[vendor:sync] Removed Windows Scheduled Task "${res.status.taskName}".`
      : `[vendor:sync] Scheduled task "${res.status.taskName}" was not installed.`
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (args.command === "publish-staged") {
    if (!deps.publishStagedFn) {
      throw new Error("publish-staged handler is not configured.")
    }
    const summary = await deps.publishStagedFn(args)
    logger.log(
      "info",
      "publish_staged.completed",
      "Promoted staged items",
      summary
    )
    const msg = `[vendor:sync] publish-staged completed: ${JSON.stringify(summary)}`
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  // Command is "run" or "bootstrap"
  const { config } = loadOrInitConfig(paths)
  const initialNow = new Date(nowFn())
  const runDeadlineAtMs = args.scheduled
    ? initialNow.getTime() + SCHEDULED_SOFT_DEADLINE_MS
    : undefined

  if (!config.enabled && !args.manual) {
    const msg =
      "[vendor:sync] Vendor sync is PAUSED (enabled: false). Pass --manual for a one-off run or run `npm run vendor:sync -- resume`."
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      skippedReason: "paused",
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  if (
    !args.forceHours &&
    !isWithinPktActiveHours(initialNow, config.activeHoursPkt)
  ) {
    const pkt = getPktClock(initialNow)
    const msg = `[vendor:sync] Outside PKT active hours (${String(config.activeHoursPkt.startHour).padStart(2, "0")}:00-${String(config.activeHoursPkt.endHour).padStart(2, "0")}:00 Asia/Karachi; current ${pkt.timestampPkt}). Skipping with 0 requests (pass --force-hours to override).`
    logger.log("info", "run.skipped_pkt_hours", msg)
    out(msg)
    return {
      ok: true,
      exitCode: 0,
      skippedReason: "outside_pkt_hours",
      message: msg,
      outcomes: {},
      cyclesExecuted: 0,
    }
  }

  let lockHandle: ReturnType<typeof acquireSyncLock>
  try {
    lockHandle = acquireSyncLock(paths, {
      command: args.command,
      nowMs: nowFn(),
      isPidAlive: deps.isPidAlive,
    })
  } catch (err: unknown) {
    if (err instanceof SyncLockHeldError) {
      logger.log("warn", "run.lock_held", err.message)
      out(`[vendor:sync] ${err.message}`)
      return {
        ok: true,
        exitCode: 0,
        skippedReason: "lock_held",
        message: err.message,
        outcomes: {},
        cyclesExecuted: 0,
      }
    }
    throw err
  }

  try {
    if (args.scheduled) {
      const clampedRandom = Math.min(0.999999, Math.max(0, randomFn()))
      const jitterMs = Math.floor(clampedRandom * SCHEDULED_JITTER_MAX_MS)
      if (jitterMs > 0) {
        logger.log(
          "info",
          "run.scheduled_jitter",
          `Applying ${Math.round(jitterMs / 1000)}s startup jitter`
        )
        await sleepFn(jitterMs)
      }

      const afterJitterNow = new Date(nowFn())
      const refreshedConfig = loadOrInitConfig(paths).config
      if (!refreshedConfig.enabled) {
        const msg =
          "[vendor:sync] Sync was paused during startup jitter; exiting cleanly."
        out(msg)
        return {
          ok: true,
          exitCode: 0,
          skippedReason: "paused",
          message: msg,
          outcomes: {},
          cyclesExecuted: 0,
        }
      }
      if (
        !args.forceHours &&
        !isWithinPktActiveHours(afterJitterNow, refreshedConfig.activeHoursPkt)
      ) {
        const msg =
          "[vendor:sync] PKT active window closed during startup jitter; exiting cleanly."
        out(msg)
        return {
          ok: true,
          exitCode: 0,
          skippedReason: "outside_pkt_hours",
          message: msg,
          outcomes: {},
          cyclesExecuted: 0,
        }
      }
    }

    const startNowMs = nowFn()
    const startClock = getPktClock(new Date(startNowMs))
    const migration = migrateLegacyVendorSyncStore(
      paths,
      startClock.todayIso,
      new Date(startNowMs).toISOString()
    )
    if (migration.deepCacheMigratedCount > 0 || migration.legacyStateMigrated) {
      logger.log(
        "info",
        "migration.completed",
        "Migrated legacy sync cache/state",
        {
          deepCacheMigratedCount: migration.deepCacheMigratedCount,
          legacyStateMigrated: migration.legacyStateMigrated,
          legacyStateArchived: migration.legacyStateArchived,
        }
      )
    }

    const { syncUrl, syncToken } =
      deps.syncUrlOverride !== undefined
        ? (() => {
            assertLocalOrConfirmedSyncUrl(
              deps.syncUrlOverride,
              args.confirmTarget ?? process.env.ALRAMLAH_SYNC_CONFIRMED_HOST
            )
            return {
              syncUrl: deps.syncUrlOverride,
              syncToken: deps.syncTokenOverride ?? "",
            }
          })()
        : resolveHttpSyncConfig({
            webDir,
            homeDir,
            confirmTarget: args.confirmTarget,
          })

    let liveVendorConfigs: Partial<
      Record<RunnerVendorKey, LiveVendorSyncConfigEntry>
    > = {}
    let liveSyncSettings: LiveVendorSyncSettings | undefined
    let liveServerPktNowIso: string | null = null
    let liveInventoryRevision: number | null = null

    const requiresLiveCfg =
      deps.fetchLiveConfig === true ||
      (deps.syncUrlOverride === undefined &&
        (deps.upskyCommissionDeductionPkr === undefined ||
          deps.jinnahCommissionDeductionPkr === undefined))

    if (requiresLiveCfg && syncToken.trim().length < 24) {
      const msg =
        "[vendor:sync] Missing VENDOR_SYNC_TOKEN (>= 24 chars); aborting live vendor scraping (fail-closed)."
      logger.log("error", "config.live_fetch_failed", msg)
      out(msg)
      return {
        ok: false,
        exitCode: 1,
        skippedReason: "config_unavailable",
        message: msg,
        outcomes: {},
        cyclesExecuted: 0,
      }
    }

    if (requiresLiveCfg) {
      try {
        const envelope = await fetchLiveVendorSyncConfigEnvelope({
          syncUrl,
          syncToken,
          fetchImpl: deps.fetchImpl,
        })
        liveVendorConfigs = envelope.vendors
        liveSyncSettings = envelope.syncSettings
        liveServerPktNowIso = envelope.serverPktNowIso ?? null
        liveInventoryRevision = envelope.inventoryRevision ?? null
        logger.log(
          "info",
          "config.live_fetch_ok",
          "Loaded live /api/admin/vendor-sync/config",
          {
            vendorCount: Object.keys(liveVendorConfigs).length,
            globalEnabled: liveSyncSettings?.globalEnabled ?? null,
            serverPktNowIso: liveServerPktNowIso,
            inventoryRevision: liveInventoryRevision,
          }
        )
      } catch (cfgErr: unknown) {
        const msg = `[vendor:sync] Fail-closed: could not fetch live /api/admin/vendor-sync/config; aborting vendor scraping (${cfgErr instanceof Error ? cfgErr.message : String(cfgErr)}).`
        logger.log("error", "config.live_fetch_failed", msg)
        out(msg)
        return {
          ok: false,
          exitCode: 1,
          skippedReason: "config_unavailable",
          message: msg,
          outcomes: {},
          cyclesExecuted: 0,
        }
      }
    }

    if (args.scheduled && liveSyncSettings?.globalEnabled === false) {
      const msg =
        "[vendor:sync] Server control plane has vendor sync paused (syncSettings.globalEnabled=false); skipping scheduled run with 0 MCP calls."
      logger.log("info", "run.skipped_server_paused", msg)
      out(msg)
      return {
        ok: true,
        exitCode: 0,
        skippedReason: "paused",
        message: msg,
        outcomes: {},
        cyclesExecuted: 0,
      }
    }

    const serverStartMinutes = parsePktMinutes(liveSyncSettings?.windowStartPkt)
    const serverEndMinutes = parsePktMinutes(liveSyncSettings?.windowEndPkt)
    const hasServerWindow =
      serverStartMinutes !== null &&
      serverEndMinutes !== null &&
      serverStartMinutes < 24 * 60 &&
      serverEndMinutes >= 1 &&
      serverEndMinutes <= 24 * 60
    const effectiveWindowPkt = hasServerWindow
      ? { startMinutes: serverStartMinutes, endMinutes: serverEndMinutes }
      : {
          startMinutes: config.activeHoursPkt.startHour * 60,
          endMinutes: config.activeHoursPkt.endHour * 60,
        }

    if (
      hasServerWindow &&
      !args.forceHours &&
      !isWithinPktMinuteWindow(new Date(nowFn()), effectiveWindowPkt)
    ) {
      const pkt = getPktClock(new Date(nowFn()))
      const msg = `[vendor:sync] Outside server PKT active hours (${formatPktMinutes(effectiveWindowPkt.startMinutes)}-${formatPktMinutes(effectiveWindowPkt.endMinutes)} Asia/Karachi; current ${pkt.timestampPkt}). Skipping with 0 MCP calls.`
      logger.log("info", "run.skipped_pkt_hours", msg)
      out(msg)
      return {
        ok: true,
        exitCode: 0,
        skippedReason: "outside_pkt_hours",
        message: msg,
        outcomes: {},
        cyclesExecuted: 0,
      }
    }

    const dropBreakerRatio = liveSyncSettings?.dropBreakerRatio
    const dropBreakerConfirmations = liveSyncSettings?.dropBreakerConfirmations
    const shouldReportTelemetry =
      deps.reportRunTelemetry ?? deps.syncUrlOverride === undefined
    const triggerKind: VendorSyncRunTriggerKind = args.scheduled
      ? "scheduled"
      : args.command === "bootstrap"
        ? "bootstrap"
        : "manual"
    const runId = crypto.randomUUID()

    const { state } = loadOrInitState(paths)
    let deepCache = loadDeepCache(paths)
    let jinnahCache = loadJinnahPackagesCache(paths)
    const candidateVendors: RunnerVendorKey[] = args.vendor
      ? [args.vendor]
      : ["upsky", "rahimia", "tfc", "saer", "jinnah"]
    const disabledVendorSet = new Set<RunnerVendorKey>(
      config.disabledVendors ?? []
    )
    const selectedVendors: RunnerVendorKey[] = []
    for (const candidate of candidateVendors) {
      const disabledByConfig = disabledVendorSet.has(candidate)
      const disabledByLiveConfig =
        liveVendorConfigs[candidate]?.isActive === false
      if (disabledByConfig || disabledByLiveConfig) {
        const disableSource = disabledByConfig
          ? "config.disabledVendors"
          : "liveConfig.isActive=false"
        logger.log(
          "info",
          "vendor.skipped_disabled",
          `Skipping disabled vendor ${candidate} (${disableSource}).`,
          {
            vendor: candidate,
            skippedReason: "vendor_disabled",
            source: disableSource,
          }
        )
        out(
          `[vendor:sync] ${candidate}: skipped (skippedReason=vendor_disabled, source=${disableSource})`
        )
        continue
      }
      selectedVendors.push(candidate)
    }

    if (selectedVendors.length === 0) {
      const msg =
        "[vendor:sync] All target vendors are disabled (skippedReason=vendor_disabled); exiting with 0 MCP calls."
      out(msg)
      return {
        ok: true,
        exitCode: 0,
        skippedReason: "vendor_disabled",
        message: msg,
        outcomes: {},
        cyclesExecuted: 0,
      }
    }

    const commissionPkr =
      deps.upskyCommissionDeductionPkr ??
      liveVendorConfigs.upsky?.commissionDeductionPkr ??
      DEFAULT_UPSKY_COMMISSION_DEDUCTION_PKR
    const jinnahCommissionPkr =
      deps.jinnahCommissionDeductionPkr ??
      liveVendorConfigs.jinnah?.commissionDeductionPkr ??
      DEFAULT_JINNAH_COMMISSION_DEDUCTION_PKR
    const startedAtIso = new Date(startNowMs).toISOString()
    const outcomes: Partial<Record<RunnerVendorKey, VendorCycleOutcome>> = {}
    let cyclesExecuted = 0

    // Wave 0: Run Phase 1 + initial Phase 2 for each selected vendor
    let remainingSaerUnhydrated = 0
    let saerSummaryFingerprints: Record<string, string> = {}
    let jinnahPhase1Refs: string[] = []
    let jinnahPhase1OptionRefs: Record<string, string[]> = {}
    let jinnahSweepCompletedInRun = false
    for (const vendor of selectedVendors) {
      const cycleNowMs = nowFn()
      const cycleDate = new Date(cycleNowMs)
      if (
        !args.forceHours &&
        !isWithinPktMinuteWindow(cycleDate, effectiveWindowPkt)
      ) {
        logger.log(
          "info",
          "run.stopped_pkt_hours",
          `PKT active window closed before starting ${vendor}; pausing cleanly.`
        )
        break
      }
      if (runDeadlineAtMs !== undefined && cycleNowMs >= runDeadlineAtMs) {
        logger.log(
          "warn",
          "run.soft_deadline_reached",
          `Soft 38m scheduled deadline reached before starting ${vendor}; deferring remaining vendors to next cycle.`
        )
        break
      }

      const cycleClock = getPktClock(cycleDate)
      const res = await runSingleVendorCycle({
        vendor,
        args,
        config,
        state,
        deepCache,
        jinnahCache,
        paths,
        transport,
        logger,
        syncUrl,
        syncToken,
        todayPkt: cycleClock.todayIso,
        nowMs: cycleNowMs,
        nowFn,
        deadlineAtMs: runDeadlineAtMs,
        fetchImpl: deps.fetchImpl,
        sleepFn,
        upskyCommissionDeductionPkr: commissionPkr,
        jinnahCommissionDeductionPkr: jinnahCommissionPkr,
        dropBreakerRatio,
        dropBreakerConfirmations,
        saerPhase2Only: false,
        jinnahPhase2Only: false,
      })
      if (shouldReportTelemetry) {
        const finishedMs = nowFn()
        await postVendorSyncRunTelemetry({
          syncUrl,
          syncToken,
          fetchImpl: deps.fetchImpl,
          payload: buildRunTelemetryPayload({
            runId,
            vendor,
            triggerKind,
            outcome: res.outcome,
            startedAtIso: cycleDate.toISOString(),
            finishedAtIso: new Date(finishedMs).toISOString(),
            cooldown: getEffectiveVendorCooldown(
              vendor,
              state,
              transport,
              finishedMs
            ),
            serverPktNowIso: liveServerPktNowIso,
            inventoryRevision: liveInventoryRevision,
          }),
        })
      }
      deepCache = res.deepCache
      if (res.jinnahCache) {
        jinnahCache = res.jinnahCache
      }
      if (vendor === "jinnah") {
        if (res.jinnahPhase1Refs) {
          jinnahPhase1Refs = res.jinnahPhase1Refs
        }
        if (res.jinnahPhase1OptionRefs) {
          jinnahPhase1OptionRefs = res.jinnahPhase1OptionRefs
        }
        if (res.outcome.jinnahSweepCompleted) {
          jinnahSweepCompletedInRun = true
        }
      }
      outcomes[vendor] = res.outcome
      if (vendor === "saer") {
        if (res.remainingSaerUnhydrated !== undefined) {
          remainingSaerUnhydrated = res.remainingSaerUnhydrated
        }
        if (res.saerSummaryFingerprints) {
          saerSummaryFingerprints = res.saerSummaryFingerprints
        }
      }
      out(
        `[vendor:sync] ${vendor}: status=${res.outcome.status}${res.outcome.reason ? ` (${res.outcome.reason})` : ""}${res.outcome.ingestion ? ` posts=${res.outcome.ingestion.postsSent} changedPkg=${res.outcome.ingestion.changedPackages} changedTkt=${res.outcome.ingestion.changedTickets}` : ""}`
      )
    }
    cyclesExecuted += 1

    // Bootstrap continuation waves for remaining unhydrated SAER queue and/or Jinnah full sweep
    let saerPending =
      selectedVendors.includes("saer") &&
      remainingSaerUnhydrated > 0 &&
      outcomes.saer?.status === "synced"
    let jinnahPending =
      selectedVendors.includes("jinnah") &&
      !jinnahSweepCompletedInRun &&
      outcomes.jinnah?.status === "synced" &&
      (outcomes.jinnah?.jinnahPagesFetched ?? 0) > 0

    if (args.command === "bootstrap" && (saerPending || jinnahPending)) {
      for (
        let wave = 1;
        wave < args.maxCycles && (saerPending || jinnahPending);
        wave += 1
      ) {
        const breatherRange =
          BOOTSTRAP_BREATHER_MAX_MS - BOOTSTRAP_BREATHER_MIN_MS
        const breatherMs =
          BOOTSTRAP_BREATHER_MIN_MS +
          Math.floor(
            Math.min(0.999999, Math.max(0, randomFn())) * breatherRange
          )
        logger.log(
          "info",
          "bootstrap.breather",
          `Waiting ${Math.round(breatherMs / 1000)}s before bootstrap wave ${wave + 1}/${args.maxCycles}`,
          {
            remainingSaerUnhydrated,
            jinnahNextPage: state.jinnahCursor.nextPage,
            jinnahTotalPages: state.jinnahCursor.totalPages,
          }
        )
        await sleepFn(breatherMs)

        const waveNow = new Date(nowFn())
        if (
          !args.forceHours &&
          !isWithinPktMinuteWindow(waveNow, effectiveWindowPkt)
        ) {
          logger.log(
            "info",
            "bootstrap.stopped_pkt_hours",
            "PKT active hours ended during bootstrap; pausing remaining queue cleanly."
          )
          break
        }
        if (
          runDeadlineAtMs !== undefined &&
          waveNow.getTime() >= runDeadlineAtMs
        ) {
          logger.log(
            "warn",
            "bootstrap.soft_deadline_reached",
            "Soft 38m scheduled deadline reached during bootstrap; pausing remaining waves."
          )
          break
        }

        const waveClock = getPktClock(waveNow)

        if (saerPending) {
          const waveRes = await runSingleVendorCycle({
            vendor: "saer",
            args,
            config,
            state,
            deepCache,
            paths,
            transport,
            logger,
            syncUrl,
            syncToken,
            todayPkt: waveClock.todayIso,
            nowMs: waveNow.getTime(),
            nowFn,
            deadlineAtMs: runDeadlineAtMs,
            fetchImpl: deps.fetchImpl,
            sleepFn,
            upskyCommissionDeductionPkr: commissionPkr,
            dropBreakerRatio,
            dropBreakerConfirmations,
            saerPhase2Only: true,
            saerSummaryFingerprints,
          })
          if (shouldReportTelemetry) {
            const finishedMs = nowFn()
            await postVendorSyncRunTelemetry({
              syncUrl,
              syncToken,
              fetchImpl: deps.fetchImpl,
              payload: buildRunTelemetryPayload({
                runId,
                vendor: "saer",
                triggerKind,
                phaseOverride: "phase2_deep",
                outcome: waveRes.outcome,
                startedAtIso: waveNow.toISOString(),
                finishedAtIso: new Date(finishedMs).toISOString(),
                cooldown: getEffectiveVendorCooldown(
                  "saer",
                  state,
                  transport,
                  finishedMs
                ),
                serverPktNowIso: liveServerPktNowIso,
                inventoryRevision: liveInventoryRevision,
              }),
            })
          }
          deepCache = waveRes.deepCache
          outcomes.saer = waveRes.outcome
          remainingSaerUnhydrated = waveRes.remainingSaerUnhydrated ?? 0
          out(
            `[vendor:sync] bootstrap wave ${wave + 1}: saer status=${waveRes.outcome.status} expanded=${waveRes.outcome.saerDeepExpandedCount ?? 0} remaining=${remainingSaerUnhydrated}`
          )
          saerPending =
            remainingSaerUnhydrated > 0 &&
            waveRes.outcome.status === "synced" &&
            (waveRes.outcome.saerDeepExpandedCount ?? 0) > 0
        }

        if (jinnahPending) {
          const jWaveRes = await runSingleVendorCycle({
            vendor: "jinnah",
            args,
            config,
            state,
            deepCache,
            jinnahCache,
            paths,
            transport,
            logger,
            syncUrl,
            syncToken,
            todayPkt: waveClock.todayIso,
            nowMs: waveNow.getTime(),
            nowFn,
            deadlineAtMs: runDeadlineAtMs,
            fetchImpl: deps.fetchImpl,
            sleepFn,
            upskyCommissionDeductionPkr: commissionPkr,
            jinnahCommissionDeductionPkr: jinnahCommissionPkr,
            dropBreakerRatio,
            dropBreakerConfirmations,
            jinnahPhase2Only: true,
            jinnahPhase1Refs,
            jinnahPhase1OptionRefs,
          })
          if (shouldReportTelemetry) {
            const finishedMs = nowFn()
            await postVendorSyncRunTelemetry({
              syncUrl,
              syncToken,
              fetchImpl: deps.fetchImpl,
              payload: buildRunTelemetryPayload({
                runId,
                vendor: "jinnah",
                triggerKind,
                phaseOverride: jWaveRes.outcome.jinnahSweepCompleted
                  ? "reconcile"
                  : "phase2_deep",
                outcome: jWaveRes.outcome,
                startedAtIso: waveNow.toISOString(),
                finishedAtIso: new Date(finishedMs).toISOString(),
                cooldown: getEffectiveVendorCooldown(
                  "jinnah",
                  state,
                  transport,
                  finishedMs
                ),
                serverPktNowIso: liveServerPktNowIso,
                inventoryRevision: liveInventoryRevision,
              }),
            })
          }
          if (jWaveRes.jinnahCache) {
            jinnahCache = jWaveRes.jinnahCache
          }
          if (jWaveRes.outcome.jinnahSweepCompleted) {
            jinnahSweepCompletedInRun = true
          }
          outcomes.jinnah = jWaveRes.outcome
          out(
            `[vendor:sync] bootstrap wave ${wave + 1}: jinnah status=${jWaveRes.outcome.status} pages=${jWaveRes.outcome.jinnahPagesFetched ?? 0} nextPage=${state.jinnahCursor.nextPage}/${state.jinnahCursor.totalPages ?? "?"} sweepDone=${jinnahSweepCompletedInRun}`
          )
          jinnahPending =
            !jinnahSweepCompletedInRun &&
            jWaveRes.outcome.status === "synced" &&
            (jWaveRes.outcome.jinnahPagesFetched ?? 0) > 0
        }

        cyclesExecuted += 1
      }
    }

    const finishedAtIso = new Date(nowFn()).toISOString()
    state.lastRunSummary = {
      startedAtIso,
      finishedAtIso,
      mode: args.command,
      outcomes,
    }
    saveState(paths, state)

    const allFailed =
      selectedVendors.length > 0 &&
      selectedVendors.every((v) => outcomes[v]?.status === "error")

    const summaryMsg = `[vendor:sync] Finished (${args.command}, cycles=${cyclesExecuted}).`
    logger.log("info", "run.completed", summaryMsg, { outcomes })
    out(summaryMsg)

    return {
      ok: !allFailed,
      exitCode: allFailed ? 1 : 0,
      message: summaryMsg,
      outcomes,
      cyclesExecuted,
    }
  } finally {
    lockHandle.release()
  }
}
