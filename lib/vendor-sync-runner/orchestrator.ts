import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { VENDOR_REGISTRY } from "../domain/vendor-registry"
import { DeltaIngestionError, ingestVendorDelta } from "./delta-ingestor"
import {
  classifyVendorError,
  createMcpTransport,
  type ClassifiedVendorFailure,
  type McpCallOptions,
  type VendorMcpTransport,
} from "./mcp-transport"
import {
  computeSaerPriceFingerprint,
  extractSaerFlightId,
  getPktClock,
  isWithinPktActiveHours,
  mergeJinnahPackagesIntoCache,
  planKptSecondaryWork,
  planSaerFlightQueue,
  planSaerSecondaryWork,
  planTfcSecondaryWork,
  planUpskySecondaryWork,
  pruneExpiredJinnahCache,
  pruneJinnahCacheAfterFullSweep,
  selectPendingSaerFlightsFromQueue,
} from "./priority-queue"
import {
  getRunnerScheduleStatus,
  installRunnerSchedule,
  uninstallRunnerSchedule,
  type ExecCommandFn,
} from "./scheduler"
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
  saveDeepCache as saveDeepCacheToDisk,
  saveJinnahPackagesCache as saveJinnahPackagesCacheToDisk,
  saveState as saveStateToDisk,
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
  type RunnerScheduleStatus,
  type RunnerVendorKey,
  type SaerDeepCache,
  type SchedulerMode,
  type ValidationVendorFailureKind,
  type VendorCooldownStatus,
  type VendorDeltaIngestionResult,
  type VendorSyncCliArgs,
  type VendorSyncCliCommand,
  type VendorSyncConfig,
  type VendorSyncRunPhase,
  type VendorSyncRunStatus,
  type VendorSyncRunTelemetryPayload,
  type VendorSyncRunTriggerKind,
  type VendorSyncRunWarningsJson,
  type VendorSyncSchemaVersion,
  type VendorSyncState,
} from "./types"

const DEFAULT_UPSKY_COMMISSION_DEDUCTION_PKR = 22_000
const DEFAULT_JINNAH_COMMISSION_DEDUCTION_PKR = 20_000
export const SCHEDULED_JITTER_MAX_MS = 180_000 // 0..3 minutes
export const SCHEDULED_SOFT_DEADLINE_MS = 34 * 60 * 1000 // 34m post-jitter work budget inside 42m limit
const BOOTSTRAP_BREATHER_MIN_MS = 45_000
const BOOTSTRAP_BREATHER_MAX_MS = 75_000

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms))

function persistState(
  paths: VendorSyncPaths,
  state: VendorSyncState,
  dryRun: boolean
): void {
  if (!dryRun) {
    saveStateToDisk(paths, state)
  }
}

function persistDeepCache(
  paths: VendorSyncPaths,
  deepCache: SaerDeepCache,
  dryRun: boolean
): void {
  if (!dryRun) {
    saveDeepCacheToDisk(paths, deepCache)
  }
}

function persistJinnahPackagesCache(
  paths: VendorSyncPaths,
  jinnahCache: JinnahPackagesCache,
  dryRun: boolean
): void {
  if (!dryRun) {
    saveJinnahPackagesCacheToDisk(paths, jinnahCache)
  }
}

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
  const vendorHomeEnvs: Record<string, string>[] = isTestMode
    ? []
    : VENDOR_REGISTRY.map((entry) =>
        parseSimpleDotenv(path.join(options.homeDir, entry.mcpHomeDirName, ".env"))
      )

  let vendorTokenFallback = ""
  let vendorUrlFallback = ""
  for (const envMap of vendorHomeEnvs) {
    if (!vendorTokenFallback) {
      vendorTokenFallback = (
        envMap.ALRAMLAH_SYNC_TOKEN ||
        envMap.VENDOR_SYNC_TOKEN ||
        ""
      ).trim()
    }
    if (!vendorUrlFallback) {
      vendorUrlFallback = (envMap.ALRAMLAH_SYNC_URL || "").trim()
    }
  }

  const syncToken = (
    process.env.VENDOR_SYNC_TOKEN ||
    process.env.ALRAMLAH_SYNC_TOKEN ||
    webLocalEnv.VENDOR_SYNC_TOKEN ||
    webAuditEnv.VENDOR_SYNC_TOKEN ||
    webEnv.VENDOR_SYNC_TOKEN ||
    vendorTokenFallback ||
    ""
  ).trim()

  const explicitUrl = (
    process.env.ALRAMLAH_SYNC_URL ||
    vendorUrlFallback ||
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
  ticketUmrahCommissionDeductionPkr?: number
  ticketOtherCommissionDeductionPkr?: number
  isActive: boolean
  autoPublishNewItems?: boolean
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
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

  let res: Response | null = null
  let lastFetchErr: unknown = null
  const maxAttempts = params.fetchImpl ? 1 : 2
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      res = await fetchFn(configUrl, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(25_000),
      })
      break
    } catch (fetchErr: unknown) {
      lastFetchErr = fetchErr
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 2_000))
      }
    }
  }
  if (!res) {
    throw lastFetchErr instanceof Error
      ? lastFetchErr
      : new Error(String(lastFetchErr ?? "Failed to fetch vendor-sync config."))
  }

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
    ticketUmrahCommissionDeductionPkr?: number
    ticketOtherCommissionDeductionPkr?: number
    isActive?: boolean
    autoPublishNewItems?: boolean
    autoPublishPackages?: boolean
    autoPublishTickets?: boolean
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
    const ticketUmrahCommission =
      typeof rawEntry.ticketUmrahCommissionDeductionPkr === "number" &&
      Number.isFinite(rawEntry.ticketUmrahCommissionDeductionPkr) &&
      rawEntry.ticketUmrahCommissionDeductionPkr >= 0
        ? Math.floor(rawEntry.ticketUmrahCommissionDeductionPkr)
        : undefined
    const ticketOtherCommission =
      typeof rawEntry.ticketOtherCommissionDeductionPkr === "number" &&
      Number.isFinite(rawEntry.ticketOtherCommissionDeductionPkr) &&
      rawEntry.ticketOtherCommissionDeductionPkr >= 0
        ? Math.floor(rawEntry.ticketOtherCommissionDeductionPkr)
        : undefined
    const autoPublishNewItems =
      typeof rawEntry.autoPublishNewItems === "boolean"
        ? rawEntry.autoPublishNewItems
        : true
    const autoPublishPackages =
      typeof rawEntry.autoPublishPackages === "boolean"
        ? rawEntry.autoPublishPackages
        : autoPublishNewItems
    const autoPublishTickets =
      typeof rawEntry.autoPublishTickets === "boolean"
        ? rawEntry.autoPublishTickets
        : autoPublishNewItems
    vendors[vendorKey] = {
      vendor: vendorKey,
      commissionDeductionPkr: commission,
      ...(ticketUmrahCommission !== undefined
        ? { ticketUmrahCommissionDeductionPkr: ticketUmrahCommission }
        : {}),
      ...(ticketOtherCommission !== undefined
        ? { ticketOtherCommissionDeductionPkr: ticketOtherCommission }
        : {}),
      isActive: rawEntry.isActive !== false,
      autoPublishNewItems,
      autoPublishPackages,
      autoPublishTickets,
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
  const partialIng = outcome.partialIngestion

  let itemsPublished = partialIng?.itemsPublished ?? 0
  let itemsStaged = partialIng?.itemsStaged ?? 0
  let itemsClosed = partialIng?.itemsClosed ?? 0
  let itemsQuarantined = Math.max(
    0,
    Math.trunc(ing?.quarantinedCount ?? partialIng?.itemsQuarantined ?? 0)
  )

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
        numField(summary, "updatedPublishedPackages") +
        numField(summary, "autoPublishedTickets") +
        numField(summary, "autoUpdatedTickets") +
        numField(summary, "updatedPublishedTickets")
      itemsStaged +=
        numField(summary, "stagedPackages") +
        numField(summary, "stagedTickets") +
        numField(summary, "packagesStaged") +
        numField(summary, "ticketsStaged")
      itemsClosed +=
        numField(summary, "closedMissingPackages") +
        numField(summary, "closedMissingTickets") +
        numField(summary, "reconciledPackagesClosed") +
        numField(summary, "reconciledTicketsClosed")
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

  const secondaryWarningsList = (outcome.secondaryWarnings ?? [])
    .map((w) => w.trim())
    .filter((w) => w.length > 0)

  let status: VendorSyncRunStatus
  if (outcome.status === "skipped_cooldown") {
    status = "cooldown"
  } else if (outcome.status === "error") {
    if (
      outcome.failureKind === "transient_reload" ||
      (outcome.failureKind === "partial_chunk_failure" &&
        (partialIng?.postsSent ?? 0) > 0)
    ) {
      status = "partial"
    } else if (
      cooldown.active &&
      outcome.failureKind !== "auth_expired" &&
      outcome.failureKind !== "rpc_timeout"
    ) {
      status = "cooldown"
    } else {
      status = "failed"
    }
  } else if (outcome.status === "skipped_empty") {
    status = "partial"
  } else if (ing && ing.dropBreakerTripped.length > 0) {
    status = "drop_breaker"
  } else if (
    ing?.abortedByDeadline ||
    itemsQuarantined > 0 ||
    secondaryWarningsList.length > 0
  ) {
    status = "partial"
  } else {
    status = "succeeded"
  }

  const failureKind: ValidationVendorFailureKind | null =
    outcome.failureKind ??
    (ing && ing.dropBreakerTripped.length > 0
      ? "drop_breaker"
      : outcome.discountCanaryDrifted
        ? "discount_canary"
        : null)

  const warningsList = Array.from(
    new Set(
      [...(outcome.warnings ?? []), ...secondaryWarningsList]
        .map((w) => w.trim())
        .filter((w) => w.length > 0)
    )
  ).slice(0, 100)
  const warningsJson: VendorSyncRunWarningsJson | null =
    warningsList.length > 0 ? warningsList : null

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
    outcome.httpStatus ??
    partialIng?.httpStatus ??
    (parsedHttpStatus !== null &&
    parsedHttpStatus >= 100 &&
    parsedHttpStatus <= 599
      ? parsedHttpStatus
      : null)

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
    failureKind,
    warningsJson,
    metricsJson: {
      postsSent: ing?.postsSent ?? partialIng?.postsSent ?? 0,
      reconciliationAttached: ing?.reconciliationAttached ?? false,
      saerDeepExpandedCount: outcome.saerDeepExpandedCount ?? 0,
      saerSeatPatchedCount: outcome.saerSeatPatchedCount ?? 0,
      jinnahPagesFetched: outcome.jinnahPagesFetched ?? 0,
      jinnahSweepCompleted: outcome.jinnahSweepCompleted ?? false,
      dropBreakerTripped: ing?.dropBreakerTripped ?? [],
      ...(outcome.discountCanaryDrifted ? { discountCanaryDrifted: true } : {}),
      ...((ing?.quarantinedRefs?.length ?? 0) > 0
        ? { quarantinedRefs: ing!.quarantinedRefs }
        : (partialIng?.quarantinedRefs?.length ?? 0) > 0
          ? { quarantinedRefs: partialIng!.quarantinedRefs }
          : {}),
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
  packagesMutated?: boolean
  ticketsMutated?: boolean
  hotelsMutated?: boolean
  reason?: string
  fetchImpl?: typeof fetch
}): Promise<boolean> {
  const token = params.syncToken.trim()
  if (token.length < 24) return false

  const fetchFn = params.fetchImpl ?? fetch
  const revalidateUrl = new URL(
    "/api/admin/vendor-sync/revalidate",
    params.syncUrl
  ).toString()

  const res = await fetchFn(revalidateUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      packagesMutated: params.packagesMutated ?? true,
      ticketsMutated: params.ticketsMutated ?? true,
      hotelsMutated: params.hotelsMutated ?? true,
      reason:
        params.reason ??
        (params.vendor ? `runner_revalidate:${params.vendor}` : "runner_revalidate"),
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
  schedule: RunnerScheduleStatus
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
  schedulerMode?: SchedulerMode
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
  const schedule = getRunnerScheduleStatus({
    mode: options?.schedulerMode,
    platform: options?.platform,
    execCommand: options?.execCommand,
  })

  const vendors = {} as Record<RunnerVendorKey, VendorStatusReportItem>
  for (const key of RUNNER_VENDOR_KEYS) {
    const entry = state.vendors[key]
    vendors[key] = {
      vendor: key,
      cooldown: getEffectiveVendorCooldown(key, state, transport, nowMs),
      lastSummaryAtIso: entry.lastSummaryAtIso,
      lastDeepAtIso: entry.lastDeepAtIso,
      hashedCounts: {
        packages: Object.keys(entry.itemHashes.packages).length,
        tickets: Object.keys(entry.itemHashes.tickets).length,
        hotels: Object.keys(entry.itemHashes.hotels).length,
      },
    }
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
    `Scheduler     : [${report.schedule.mode}] ${report.schedule.taskName} -> ${report.schedule.installed ? `${report.schedule.status} (next=${report.schedule.nextRunTime ?? "n/a"})` : report.schedule.status}`
  )
  lines.push(`State Dir     : ${report.stateDir}`)
  lines.push("")
  lines.push(
    "Vendor        | Cooldown                        | Hashed (Pkg/Tkt/Htl) | Last Summary"
  )
  lines.push(
    "--------------+---------------------------------+----------------------+-------------------------"
  )
  for (const key of RUNNER_VENDOR_KEYS) {
    const v = report.vendors[key]
    const cd = v.cooldown.active
      ? `OPEN until ${v.cooldown.cooldownUntilIso}`
      : "CLOSED"
    const counts = `${v.hashedCounts.packages}/${v.hashedCounts.tickets}/${v.hashedCounts.hotels}`
    lines.push(
      `${key.padEnd(13)} | ${cd.slice(0, 31).padEnd(31)} | ${counts.padEnd(20)} | ${v.lastSummaryAtIso ?? "never"}`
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

export interface PartialIngestionTelemetry {
  postsSent: number
  itemsPublished: number
  itemsStaged: number
  itemsQuarantined: number
  itemsClosed: number
  httpStatus: number | null
  quarantinedRefs: string[]
}

export interface VendorCycleOutcome {
  vendor: RunnerVendorKey
  status: "synced" | "skipped_cooldown" | "skipped_empty" | "error"
  reason?: string
  failureKind?: ValidationVendorFailureKind | null
  httpStatus?: number | null
  warnings?: string[]
  secondaryWarnings?: string[]
  discountCanaryDrifted?: boolean
  partialIngestion?: PartialIngestionTelemetry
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
  schedulerMode?: SchedulerMode
  execCommand?: ExecCommandFn
  isPidAlive?: (pid: number) => boolean
  upskyCommissionDeductionPkr?: number
  jinnahCommissionDeductionPkr?: number
  travelNetworkCommissionDeductionPkr?: number
  travelNetworkTicketUmrahCommissionDeductionPkr?: number
  travelNetworkTicketOtherCommissionDeductionPkr?: number
  fetchLiveConfig?: boolean
  reportRunTelemetry?: boolean
  syncUrlOverride?: string
  syncTokenOverride?: string
  publishStagedFn?: (
    args: VendorSyncCliArgs
  ) => Promise<Record<string, unknown>>
  logOutput?: (line: string) => void
}

function recordFailureOnState(
  state: VendorSyncState,
  vendor: RunnerVendorKey,
  err: unknown,
  nowMs: number
): ClassifiedVendorFailure {
  const classified = classifyVendorError(err, { vendor, nowMs })
  const entry = state.vendors[vendor]
  entry.lastFailureKind = classified.failureKind
  if (classified.shouldSetCooldown && classified.cooldownUntilIso) {
    entry.cooldownUntilIso = classified.cooldownUntilIso
    entry.cooldownReason = classified.reason
  }
  if (classified.deferredUntilIso) {
    entry.deferredUntilIso = classified.deferredUntilIso
  }
  return classified
}

function extractPayloadWarnings(
  payload: AlRamlahVendorSyncPayloadV2 | undefined
): { warnings: string[]; discountCanaryDrifted: boolean } {
  if (!payload) return { warnings: [], discountCanaryDrifted: false }
  const warnings: string[] = []
  let discountCanaryDrifted = false

  if (Array.isArray(payload.portalMeta?.warnings)) {
    for (const w of payload.portalMeta.warnings) {
      if (typeof w === "string" && w.trim()) warnings.push(w.trim())
    }
  }
  if (Array.isArray(payload.fulfillmentPolicy?.warnings)) {
    for (const w of payload.fulfillmentPolicy.warnings) {
      if (typeof w === "string" && w.trim()) warnings.push(w.trim())
    }
  }
  if (Array.isArray(payload.quarantineWarnings)) {
    for (const w of payload.quarantineWarnings) {
      if (typeof w === "string" && w.trim()) warnings.push(w.trim())
    }
  }
  if (payload.discountCanary?.drifted === true) {
    discountCanaryDrifted = true
    const note = payload.discountCanary.note?.trim()
    warnings.push(
      note
        ? `discount_canary: ${note}`
        : `discount_canary: observed portal discount drifted (pkg=${String(payload.discountCanary.observedPackageDiscountPkr ?? "n/a")}, tkt=${String(payload.discountCanary.observedTicketDiscountPkr ?? "n/a")}).`
    )
  }
  if (
    payload.authHealth &&
    (!payload.authHealth.authenticated || payload.authHealth.requiresOperatorLogin)
  ) {
    warnings.push(
      `auth_health: ${payload.authHealth.reason ?? "Portal authentication requires operator attention."}`
    )
  }

  return {
    warnings: Array.from(new Set(warnings)),
    discountCanaryDrifted,
  }
}

interface EnvelopeV2_1Meta {
  authHealth?: AlRamlahVendorSyncPayloadV2["authHealth"]
  pricingModel?: AlRamlahVendorSyncPayloadV2["pricingModel"]
  fulfillmentPolicy?: AlRamlahVendorSyncPayloadV2["fulfillmentPolicy"]
  discountCanary?: AlRamlahVendorSyncPayloadV2["discountCanary"]
  quarantineWarnings: string[]
  quarantinedItems: NonNullable<AlRamlahVendorSyncPayloadV2["quarantinedItems"]>
  churnedExternalIds: string[]
  failedIds: string[]
}

function createEmptyEnvelopeV2_1Meta(): EnvelopeV2_1Meta {
  return {
    quarantineWarnings: [],
    quarantinedItems: [],
    churnedExternalIds: [],
    failedIds: [],
  }
}

function absorbEnvelopeV2_1Meta(
  target: EnvelopeV2_1Meta,
  payload: AlRamlahVendorSyncPayloadV2 | undefined
): void {
  if (!payload) return
  if (payload.authHealth) {
    target.authHealth = payload.authHealth
  }
  if (payload.pricingModel) {
    target.pricingModel = payload.pricingModel
  }
  if (payload.fulfillmentPolicy) {
    if (!target.fulfillmentPolicy) {
      target.fulfillmentPolicy = {
        ...payload.fulfillmentPolicy,
        warnings: [...(payload.fulfillmentPolicy.warnings ?? [])],
      }
    } else {
      target.fulfillmentPolicy = {
        ...target.fulfillmentPolicy,
        ...payload.fulfillmentPolicy,
        // Preserve strictest settlement-readiness flag across multi-engine payloads (e.g. SkyPass tickets=true vs umrah=false)
        bankSettlementReady:
          target.fulfillmentPolicy.bankSettlementReady &&
          payload.fulfillmentPolicy.bankSettlementReady,
        warnings: Array.from(
          new Set([
            ...(target.fulfillmentPolicy.warnings ?? []),
            ...(payload.fulfillmentPolicy.warnings ?? []),
          ])
        ),
      }
    }
  }
  if (payload.discountCanary) {
    if (!target.discountCanary || payload.discountCanary.checked) {
      target.discountCanary = payload.discountCanary
    }
  }
  if (Array.isArray(payload.quarantineWarnings)) {
    for (const w of payload.quarantineWarnings) {
      if (typeof w === "string" && w.trim()) {
        target.quarantineWarnings.push(w.trim())
      }
    }
  }
  if (Array.isArray(payload.quarantinedItems)) {
    for (const item of payload.quarantinedItems) {
      target.quarantinedItems.push(item)
    }
  }
  if (Array.isArray(payload.churnedExternalIds)) {
    for (const id of payload.churnedExternalIds) {
      if (typeof id === "string" && id.trim()) {
        target.churnedExternalIds.push(id.trim())
      }
    }
  }
  if (Array.isArray(payload.failedIds)) {
    for (const id of payload.failedIds) {
      if (typeof id === "string" && id.trim()) {
        target.failedIds.push(id.trim())
      }
    }
  }
}

function toIngestEnvelopeFields(meta: EnvelopeV2_1Meta): {
  authHealth?: AlRamlahVendorSyncPayloadV2["authHealth"]
  pricingModel?: AlRamlahVendorSyncPayloadV2["pricingModel"]
  fulfillmentPolicy?: AlRamlahVendorSyncPayloadV2["fulfillmentPolicy"]
  discountCanary?: AlRamlahVendorSyncPayloadV2["discountCanary"]
  quarantineWarnings?: string[]
  quarantinedItems?: NonNullable<AlRamlahVendorSyncPayloadV2["quarantinedItems"]>
  churnedExternalIds?: string[]
  failedIds?: string[]
} {
  const uniqueWarnings = Array.from(new Set(meta.quarantineWarnings))
  const uniqueChurned = Array.from(new Set(meta.churnedExternalIds))
  const uniqueFailed = Array.from(new Set(meta.failedIds))
  const seenQuarantined = new Set<string>()
  const uniqueQuarantined = meta.quarantinedItems.filter((item) => {
    const key = `${item.itemKind}:${item.vendorExternalRef}`
    if (seenQuarantined.has(key)) return false
    seenQuarantined.add(key)
    return true
  })
  return {
    ...(meta.authHealth ? { authHealth: meta.authHealth } : {}),
    ...(meta.pricingModel ? { pricingModel: meta.pricingModel } : {}),
    ...(meta.fulfillmentPolicy
      ? { fulfillmentPolicy: meta.fulfillmentPolicy }
      : {}),
    ...(meta.discountCanary ? { discountCanary: meta.discountCanary } : {}),
    ...(uniqueWarnings.length > 0 ? { quarantineWarnings: uniqueWarnings } : {}),
    ...(uniqueQuarantined.length > 0
      ? { quarantinedItems: uniqueQuarantined }
      : {}),
    ...(uniqueChurned.length > 0 ? { churnedExternalIds: uniqueChurned } : {}),
    ...(uniqueFailed.length > 0 ? { failedIds: uniqueFailed } : {}),
  }
}

type CatalogHotelEntry = NonNullable<
  AlRamlahVendorSyncCalculatorCatalogV2["hotels"]
>[number]

function mergeCalculatorCatalogHotels(
  baseCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined,
  incomingCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
): AlRamlahVendorSyncCalculatorCatalogV2 | undefined {
  if (!baseCatalog && !incomingCatalog) return undefined
  const byRef = new Map<string, CatalogHotelEntry>()
  for (const h of baseCatalog?.hotels ?? []) {
    byRef.set(h.vendorHotelRef, h)
  }
  for (const h of incomingCatalog?.hotels ?? []) {
    const prev = byRef.get(h.vendorHotelRef)
    if (!prev) {
      byRef.set(h.vendorHotelRef, h)
    } else {
      byRef.set(h.vendorHotelRef, {
        ...prev,
        ...h,
        distanceMeters: h.distanceMeters ?? prev.distanceMeters,
        stars: h.stars ?? prev.stars,
        road: h.road ?? prev.road,
        googleMapsUrl: h.googleMapsUrl ?? prev.googleMapsUrl,
        nightlyRatesSar: h.nightlyRatesSar ?? prev.nightlyRatesSar,
        privateRoomNetNightlyPkr:
          h.privateRoomNetNightlyPkr ?? prev.privateRoomNetNightlyPkr,
        sharingNetNightlyPkr:
          h.sharingNetNightlyPkr ?? prev.sharingNetNightlyPkr,
      })
    }
  }
  const mergedHotels = Array.from(byRef.values())
  const mergedVisas = incomingCatalog?.visas ?? baseCatalog?.visas
  const mergedTransports =
    incomingCatalog?.transports ?? baseCatalog?.transports
  return {
    ...(mergedHotels.length > 0 ? { hotels: mergedHotels } : {}),
    ...(mergedVisas && mergedVisas.length > 0 ? { visas: mergedVisas } : {}),
    ...(mergedTransports && mergedTransports.length > 0
      ? { transports: mergedTransports }
      : {}),
  }
}

function mergeSkypassProbedTickets(
  baseTickets: readonly AlRamlahVendorSyncTicketV2[],
  probedTickets: readonly AlRamlahVendorSyncTicketV2[],
  churnedExternalIds: readonly string[]
): AlRamlahVendorSyncTicketV2[] {
  const churnedSet = new Set(churnedExternalIds.map((id) => id.trim()))
  const byFlightKey = new Map<string, AlRamlahVendorSyncTicketV2>()
  const byRef = new Map<string, AlRamlahVendorSyncTicketV2>()
  for (const t of probedTickets) {
    const fKey = t.upstreamRefs?.flightKey?.trim()
    if (fKey) byFlightKey.set(fKey, t)
    byRef.set(t.vendorExternalRef, t)
  }

  const out: AlRamlahVendorSyncTicketV2[] = []
  const consumedRefs = new Set<string>()
  for (const t of baseTickets) {
    if (churnedSet.has(t.vendorExternalRef)) continue
    const fKey = t.upstreamRefs?.flightKey?.trim()
    const enriched =
      (fKey ? byFlightKey.get(fKey) : undefined) ??
      byRef.get(t.vendorExternalRef)
    if (enriched) {
      if (!consumedRefs.has(enriched.vendorExternalRef)) {
        out.push(enriched)
        consumedRefs.add(enriched.vendorExternalRef)
      }
    } else if (!consumedRefs.has(t.vendorExternalRef)) {
      out.push(t)
      consumedRefs.add(t.vendorExternalRef)
    }
  }
  for (const t of probedTickets) {
    if (churnedSet.has(t.vendorExternalRef)) continue
    if (!consumedRefs.has(t.vendorExternalRef)) {
      out.push(t)
      consumedRefs.add(t.vendorExternalRef)
    }
  }
  return out
}

function buildPartialIngestionFromError(
  err: DeltaIngestionError
): PartialIngestionTelemetry {
  return {
    postsSent: err.postsSent,
    itemsPublished: err.itemsPublished,
    itemsStaged: err.itemsStaged,
    itemsQuarantined: err.itemsQuarantined,
    itemsClosed: err.itemsClosed,
    httpStatus: err.httpStatus,
    quarantinedRefs: err.quarantinedRefs,
  }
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
  onHeartbeat?: () => void
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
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
  const autoPublishPackages = args.stageOnly
    ? false
    : (params.autoPublishPackages ?? config.autoPublish)
  const autoPublishTickets = args.stageOnly
    ? false
    : (params.autoPublishTickets ?? config.autoPublish)
  const mcpCallOpts: McpCallOptions = {
    isScheduledRun: args.scheduled,
    deadlineAtMs: params.deadlineAtMs,
    onHeartbeat: params.onHeartbeat,
    nowFn: params.nowFn,
  }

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
  let jinnahSchemaVersion: VendorSyncSchemaVersion = "al-ramlah-vendor-sync/v2"
  let jinnahExplicitEmptyPackageScope = false
  let jinnahExplicitEmptyTicketScope = false
  let jinnahExportedAtIso = nowIso
  const jinnahWarnings: string[] = []
  let jinnahCanaryDrifted = false
  const jinnahEnvelopeMeta = createEmptyEnvelopeV2_1Meta()

  if (!params.jinnahPhase2Only) {
    try {
      const p1 = await transport.fetchJinnahGroupsSnapshot(
        todayPkt,
        params.jinnahCommissionDeductionPkr,
        mcpCallOpts
      )
      const p1Packages = p1.packages ?? []
      jinnahTickets = p1.tickets ?? []
      jinnahCatalog = p1.calculatorCatalog
      jinnahPortalMeta = p1.portalMeta
      jinnahSchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
      absorbEnvelopeV2_1Meta(jinnahEnvelopeMeta, p1)
      jinnahExplicitEmptyPackageScope =
        p1.reconciliation?.explicitEmptyPackageScope === true
      jinnahExplicitEmptyTicketScope =
        p1.reconciliation?.explicitEmptyTicketScope === true
      jinnahExportedAtIso = p1.exportedAtIso || nowIso
      const p1Warn = extractPayloadWarnings(p1)
      jinnahWarnings.push(...p1Warn.warnings)
      if (p1Warn.discountCanaryDrifted) jinnahCanaryDrifted = true
      phase1Healthy = p1Packages.length > 0 || jinnahExplicitEmptyPackageScope

      if (!phase1Healthy && jinnahTickets.length === 0 && !jinnahExplicitEmptyTicketScope) {
        logger.log(
          "warn",
          "jinnah.summary_empty",
          "Jinnah Phase 1 returned 0 packages; skipping reconciliation."
        )
        persistJinnahPackagesCache(paths, jinnahCache, args.dryRun)
        return {
          deepCache,
          jinnahCache,
          jinnahPhase1Refs: [],
          jinnahPhase1OptionRefs: {},
          outcome: {
            vendor: "jinnah",
            status: "skipped_empty",
            reason: "Phase 1 returned 0 packages",
            warnings: jinnahWarnings,
            discountCanaryDrifted: jinnahCanaryDrifted,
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
      persistJinnahPackagesCache(paths, jinnahCache, args.dryRun)

      state.vendors.jinnah.lastSummaryAtIso = nowIso
      state.vendors.jinnah.lastSuccessSummaryCounts = {
        packages: Object.keys(jinnahCache).length,
        tickets: jinnahTickets.length,
        hotels: jinnahCatalog?.hotels?.length ?? 0,
      }
      persistState(paths, state, args.dryRun)
    } catch (err: unknown) {
      const classified = recordFailureOnState(state, "jinnah", err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "jinnah.phase1_error", msg, {
        failureKind: classified.failureKind,
        cooldownUntilIso: classified.cooldownUntilIso,
      })
      return {
        deepCache,
        jinnahCache,
        jinnahPhase1Refs: phase1Refs,
        jinnahPhase1OptionRefs: phase1OptionRefs,
        outcome: {
          vendor: "jinnah",
          status: "error",
          reason: msg,
          failureKind: classified.failureKind,
          httpStatus: classified.httpStatus,
        },
      }
    }
  }

  let sweepJustCompleted = false
  let jinnahPagesFetched = 0
  let jinnahPhase2Failed = false
  let jinnahPaginationShrunk = false
  let jinnahPhase2Failure: ClassifiedVendorFailure | null = null
  const jinnahSecondaryWarnings: string[] = []
  let nextSeenOptionRefsByGroup: Record<string, string[]> = {
    ...state.jinnahCursor.seenOptionRefsByGroup,
  }
  const phase1GroupKeySet = new Set(phase1Refs)

  const maxPages = Math.max(1, Math.min(8, config.jinnahPagesPerCycle))
  for (let step = 0; step < maxPages; step += 1) {
    if (
      params.deadlineAtMs !== undefined &&
      (params.nowFn ?? Date.now)() >= params.deadlineAtMs
    ) {
      break
    }
    const currentPage = state.jinnahCursor.nextPage
    try {
      const pageRes = await transport.fetchJinnahPackagesPage(
        currentPage,
        todayPkt,
        params.jinnahCommissionDeductionPkr,
        mcpCallOpts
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
      if (pageRes.payload.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
        jinnahSchemaVersion = "al-ramlah-vendor-sync/v2.1"
      }
      absorbEnvelopeV2_1Meta(jinnahEnvelopeMeta, pageRes.payload)
      const pageWarn = extractPayloadWarnings(pageRes.payload)
      jinnahWarnings.push(...pageWarn.warnings)
      if (pageWarn.discountCanaryDrifted) jinnahCanaryDrifted = true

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
        jinnahPaginationShrunk = true
        const shrinkMsg = `Jinnah Phase 2 totalPages shrank mid-sweep (${prevTotalPages} -> ${pageTotalPages} on page ${currentPage}); resetting cursor to page 1 and suppressing reconciliation.`
        jinnahSecondaryWarnings.push(shrinkMsg)
        state.jinnahCursor.nextPage = 1
        state.jinnahCursor.totalPages = pageTotalPages
        state.jinnahCursor.currentSweepSeenRefs = []
        state.jinnahCursor.seenOptionRefsByGroup = {}
        persistState(paths, state, args.dryRun)
        logger.log(
          "warn",
          "jinnah.pagination_shrunk",
          shrinkMsg,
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
      persistJinnahPackagesCache(paths, jinnahCache, args.dryRun)

      if (currentPage >= pageTotalPages) {
        // Defer cursor wrap and cache prune until AFTER ingestVendorDelta() succeeds (E-031)
        sweepJustCompleted = true
        persistState(paths, state, args.dryRun)
        break
      }

      state.jinnahCursor.nextPage = currentPage + 1
      persistState(paths, state, args.dryRun)
    } catch (err: unknown) {
      jinnahPhase2Failed = true
      jinnahPhase2Failure = recordFailureOnState(state, "jinnah", err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("warn", "jinnah.phase2_error", msg, {
        page: currentPage,
        failureKind: jinnahPhase2Failure.failureKind,
        cooldownUntilIso: jinnahPhase2Failure.cooldownUntilIso,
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
    (completedSweepActiveRefs.length > 0 || jinnahExplicitEmptyPackageScope)
  const ticketScanHealthy =
    phase1RanCleanly &&
    !jinnahPhase2Failed &&
    (jinnahTickets.length > 0 || jinnahExplicitEmptyTicketScope)

  let ingestion: VendorDeltaIngestionResult
  try {
    ingestion = await ingestVendorDelta({
      vendor: "jinnah",
      schemaVersion: jinnahSchemaVersion,
      exportedAtIso: jinnahExportedAtIso,
      portalMeta: jinnahPortalMeta,
      ...toIngestEnvelopeFields(jinnahEnvelopeMeta),
      packages: workingPackages,
      tickets: jinnahTickets,
      calculatorCatalog: jinnahCatalog,
      prevHashes: state.vendors.jinnah.itemHashes,
      summaryScanHealthy: canReconcilePackages || ticketScanHealthy,
      packageScanHealthy: canReconcilePackages,
      ticketScanHealthy,
      explicitEmptyPackageScope: jinnahExplicitEmptyPackageScope,
      explicitEmptyTicketScope: jinnahExplicitEmptyTicketScope,
      packageScopeComplete:
        canReconcilePackages && completedSweepActiveRefs.length === 0,
      ticketScopeComplete: ticketScanHealthy && jinnahTickets.length === 0,
      reconcileWithFlight: canReconcilePackages,
      reconcileLandOnly:
        canReconcilePackages &&
        workingPackages.some((p) => p.packageMode === "land_only"),
      reconcileTickets: ticketScanHealthy,
      forceReconcile: args.forceReconcile,
      forceRevalidate: state.vendors.jinnah.needsRevalidation,
      dropBreakerRatio: params.dropBreakerRatio,
      dropBreakerConfirmations: params.dropBreakerConfirmations,
      stageOnly: args.stageOnly,
      prevConsecutiveDropConfirmations:
        state.vendors.jinnah.consecutiveDropConfirmations,
      deadlineAtMs: params.deadlineAtMs,
      nowFn: params.nowFn,
      onHeartbeat: params.onHeartbeat,
      activePackageRefs: canReconcilePackages
        ? completedSweepActiveRefs
        : undefined,
      activeTicketRefs: ticketScanHealthy
        ? jinnahTickets.map((t) => t.vendorExternalRef)
        : undefined,
      syncUrl,
      syncToken,
      chunkDelayMs: config.chunkDelayMs,
      autoPublishPackages,
      autoPublishTickets,
      dryRun: args.dryRun,
      fetchImpl: params.fetchImpl,
      sleepFn: params.sleepFn,
      onChunkCommitted: (nextHashes) => {
        state.vendors.jinnah.itemHashes = nextHashes
        persistState(paths, state, args.dryRun)
      },
    })
  } catch (err: unknown) {
    if (err instanceof DeltaIngestionError) {
      if (err.needsRevalidation) {
        state.vendors.jinnah.needsRevalidation = true
      }
      state.vendors.jinnah.lastFailureKind = "partial_chunk_failure"
      persistState(paths, state, args.dryRun)
      const msg = err.message
      logger.log("error", "jinnah.ingest_error", msg, {
        postsSent: err.postsSent,
        httpStatus: err.httpStatus,
      })
      return {
        deepCache,
        jinnahCache,
        jinnahPhase1Refs: phase1Refs,
        jinnahPhase1OptionRefs: phase1OptionRefs,
        outcome: {
          vendor: "jinnah",
          status: "error",
          reason: msg,
          failureKind: "partial_chunk_failure",
          httpStatus: err.httpStatus,
          partialIngestion: buildPartialIngestionFromError(err),
          warnings: jinnahWarnings,
          discountCanaryDrifted: jinnahCanaryDrifted,
        },
      }
    }
    const msg = err instanceof Error ? err.message : String(err)
    logger.log("error", "jinnah.ingest_error", msg)
    return {
      deepCache,
      jinnahCache,
      jinnahPhase1Refs: phase1Refs,
      jinnahPhase1OptionRefs: phase1OptionRefs,
      outcome: {
        vendor: "jinnah",
        status: "error",
        reason: msg,
        warnings: jinnahWarnings,
        discountCanaryDrifted: jinnahCanaryDrifted,
      },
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
    persistJinnahPackagesCache(paths, jinnahCache, args.dryRun)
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
  persistState(paths, state, args.dryRun)

  const isSoftPaginationShrink =
    jinnahPhase2Failed && jinnahPaginationShrunk && !jinnahPhase2Failure
  return {
    deepCache,
    jinnahCache,
    jinnahPhase1Refs: phase1Refs,
    jinnahPhase1OptionRefs: phase1OptionRefs,
    outcome: {
      vendor: "jinnah",
      status: jinnahPhase2Failed && !isSoftPaginationShrink ? "error" : "synced",
      ...(jinnahPhase2Failed && !isSoftPaginationShrink
        ? {
            reason:
              jinnahPhase2Failure?.reason ??
              state.vendors.jinnah.cooldownReason ??
              "Jinnah Phase 2 interrupted; reconciliation suppressed",
            failureKind: jinnahPhase2Failure?.failureKind ?? null,
            httpStatus: jinnahPhase2Failure?.httpStatus ?? null,
          }
        : {}),
      warnings: Array.from(new Set(jinnahWarnings)),
      ...(jinnahSecondaryWarnings.length > 0
        ? { secondaryWarnings: Array.from(new Set(jinnahSecondaryWarnings)) }
        : {}),
      discountCanaryDrifted: jinnahCanaryDrifted,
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
  onHeartbeat?: () => void
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
  fetchImpl?: typeof fetch
  sleepFn: (ms: number) => Promise<void>
  upskyCommissionDeductionPkr: number
  jinnahCommissionDeductionPkr?: number
  travelNetworkCommissionDeductionPkr?: number
  travelNetworkTicketUmrahCommissionDeductionPkr?: number
  travelNetworkTicketOtherCommissionDeductionPkr?: number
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
        failureKind: state.vendors[vendor].lastFailureKind ?? "waf_cooldown",
      },
    }
  }

  const autoPublishPackages = args.stageOnly
    ? false
    : (params.autoPublishPackages ?? config.autoPublish)
  const autoPublishTickets = args.stageOnly
    ? false
    : (params.autoPublishTickets ?? config.autoPublish)
  const mcpCallOpts: McpCallOptions = {
    isScheduledRun: args.scheduled,
    deadlineAtMs: params.deadlineAtMs,
    onHeartbeat: params.onHeartbeat,
    nowFn: params.nowFn,
  }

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
      onHeartbeat: params.onHeartbeat,
      autoPublishPackages,
      autoPublishTickets,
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
    let saerSchemaVersion: VendorSyncSchemaVersion = "al-ramlah-vendor-sync/v2"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let exportedAtIso = nowIso
    let packageScanHealthy = false
    let ticketScanHealthy = false
    let saerTicketsComplete = true
    let selectedFlightIds: string[] = []
    let seatPatchedCount = 0
    let workingPackages: AlRamlahVendorSyncPackageV2[] = []
    let activePackageRefs: string[] = []
    let activeTicketRefs: string[] = []
    const summaryByFlightId = new Map<string, AlRamlahVendorSyncPackageV2>()
    const saerSummaryFingerprints: Record<string, string> = {}
    const saerWarnings: string[] = []
    const saerSecondaryWarnings: string[] = []
    let saerCanaryDrifted = false
    const saerEnvelopeMeta = createEmptyEnvelopeV2_1Meta()
    const saerSecondaryPlan = planSaerSecondaryWork({
      cursor: state.saerCursor,
      nowMs,
    })
    let saerDiscountCanaryChecked = false

    if (!params.saerPhase2Only) {
      try {
        const p1 = await transport.fetchSaerSummary(todayPkt, mcpCallOpts, {
          includeDiscountCanary: saerSecondaryPlan.shouldFetchDiscountCanary,
        })
        summaryPackages = p1.packages ?? []
        summaryTickets = p1.tickets ?? []
        summaryCatalog = p1.calculatorCatalog
        portalMeta = p1.portalMeta
        saerSchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
        absorbEnvelopeV2_1Meta(saerEnvelopeMeta, p1)
        if (p1.discountCanary?.checked === true) {
          saerDiscountCanaryChecked = true
        }
        explicitEmptyPackageScope =
          p1.reconciliation?.explicitEmptyPackageScope === true
        explicitEmptyTicketScope =
          p1.reconciliation?.explicitEmptyTicketScope === true
        exportedAtIso = p1.exportedAtIso || nowIso
        saerTicketsComplete = p1.ticketsComplete !== false
        const p1Warn = extractPayloadWarnings(p1)
        saerWarnings.push(...p1Warn.warnings)
        if (p1Warn.discountCanaryDrifted) saerCanaryDrifted = true
        packageScanHealthy =
          summaryPackages.length > 0 ||
          explicitEmptyPackageScope ||
          args.forceReconcile
        ticketScanHealthy =
          summaryTickets.length > 0 ||
          explicitEmptyTicketScope ||
          (args.forceReconcile && saerTicketsComplete)
      } catch (err: unknown) {
        const classified = recordFailureOnState(state, "saer", err, nowMs)
        persistState(paths, state, args.dryRun)
        const msg = err instanceof Error ? err.message : String(err)
        logger.log("error", "saer.phase1_error", msg, {
          failureKind: classified.failureKind,
          cooldownUntilIso: classified.cooldownUntilIso,
          deferredUntilIso: classified.deferredUntilIso,
        })
        return {
          deepCache,
          outcome: {
            vendor: "saer",
            status: "error",
            reason: msg,
            failureKind: classified.failureKind,
            httpStatus: classified.httpStatus,
          },
        }
      }

      if (!packageScanHealthy && !ticketScanHealthy) {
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
            warnings: saerWarnings,
            discountCanaryDrifted: saerCanaryDrifted,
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
      persistDeepCache(paths, deepCache, args.dryRun)
      persistState(paths, state, args.dryRun)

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
    let phase2Failure: ClassifiedVendorFailure | null = null
    let partialDeepFailure = false
    let saerDeepExpandedCount = 0
    let saerLandOnlyFetchedOk = false
    let saerHotelStaysFetchedOk = false
    let fetchedHotelTariffHash: string | null = null

    if (selectedFlightIds.length > 0) {
      try {
        const p2 = await transport.fetchSaerDeepFlights(
          selectedFlightIds,
          todayPkt,
          mcpCallOpts
        )
        if (p2.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
          saerSchemaVersion = "al-ramlah-vendor-sync/v2.1"
        }
        absorbEnvelopeV2_1Meta(saerEnvelopeMeta, p2)
        const deepPkgs = p2.packages ?? []
        const churnedFlightSet = new Set(
          (p2.churnedExternalIds ?? []).map((id) =>
            id.startsWith("saer:flight:")
              ? id.slice("saer:flight:".length)
              : id
          )
        )
        const deferredFlightSet = new Set(
          (p2.deferredFlightIds ?? []).map((id) =>
            id.startsWith("saer:flight:")
              ? id.slice("saer:flight:".length)
              : id
          )
        )
        const failedFlightSet = new Set(
          (p2.failedFlightIds ?? [])
            .map((id) =>
              id.startsWith("saer:flight:")
                ? id.slice("saer:flight:".length)
                : id
            )
            .filter((id) => !churnedFlightSet.has(id))
        )
        const expandedFlightSet = Array.isArray(p2.expandedFlightIds)
          ? new Set(p2.expandedFlightIds)
          : null
        const p2Warn = extractPayloadWarnings(p2)
        saerWarnings.push(...p2Warn.warnings)
        if (p2Warn.discountCanaryDrifted) saerCanaryDrifted = true

        if (failedFlightSet.size > 0) {
          partialDeepFailure = true
          logger.log(
            "warn",
            "saer.phase2_partial_failure",
            `SAER Phase 2 skipped ${failedFlightSet.size} failed flight(s) for next-cycle retry.`,
            { failedFlightIds: Array.from(failedFlightSet) }
          )
        }
        if (churnedFlightSet.size > 0) {
          logger.log(
            "info",
            "saer.phase2_churned_404",
            `SAER Phase 2 evicted ${churnedFlightSet.size} churned (404) flight(s) without blocking reconciliation.`,
            { churnedFlightIds: Array.from(churnedFlightSet) }
          )
        }
        if (deferredFlightSet.size > 0) {
          logger.log(
            "info",
            "saer.phase2_deferred",
            `SAER Phase 2 deferred ${deferredFlightSet.size} flight(s) beyond single-RPC cap; retaining in queue for next cycle.`,
            { deferredFlightIds: Array.from(deferredFlightSet) }
          )
        }

        const byFlightId = new Map<string, AlRamlahVendorSyncPackageV2>()
        const returnedFlightSet = new Set<string>()
        let queueOrCacheMutated = false

        for (const deepPkg of deepPkgs) {
          const fid = extractSaerFlightId(deepPkg)
          if (!fid || failedFlightSet.has(fid) || churnedFlightSet.has(fid)) {
            continue
          }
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

        // Evict churned (404) and vanished flights absent from healthy Phase 2 deep response (E-077),
        // but NEVER evict on a silent empty HTTP 200 when prior healthy inventory exists.
        const evictedFlightIds = new Set<string>(churnedFlightSet)
        for (const churnedFid of churnedFlightSet) {
          delete deepCache[churnedFid]
          delete deepCache[`saer:flight:${churnedFid}`]
          delete state.saerQueue.flights[churnedFid]
          queueOrCacheMutated = true
        }

        const hadPreviousSaerInventory =
          Object.keys(deepCache).length > 0 ||
          Object.keys(state.saerQueue.flights).length > 0 ||
          summaryPackages.length > 0
        const isSilentEmptyPhase2 =
          selectedFlightIds.length > 0 &&
          failedFlightSet.size === 0 &&
          churnedFlightSet.size === 0 &&
          deferredFlightSet.size === 0 &&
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
            if (
              !returnedFlightSet.has(requestedFid) &&
              !deferredFlightSet.has(requestedFid)
            ) {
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
          persistDeepCache(paths, deepCache, args.dryRun)
          persistState(paths, state, args.dryRun)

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
        phase2Failure = recordFailureOnState(state, "saer", err, nowMs)
        persistState(paths, state, args.dryRun)
        const msg = err instanceof Error ? err.message : String(err)
        logger.log("warn", "saer.phase2_error", msg, {
          failureKind: phase2Failure.failureKind,
          cooldownUntilIso: phase2Failure.cooldownUntilIso,
          deferredUntilIso: phase2Failure.deferredUntilIso,
          selectedFlightIds,
        })
      }
    }

    // SAER 12h Land-Only split RPC (`exportLandPackages`)
    const hasRemainingDeadline = (): boolean =>
      params.deadlineAtMs === undefined ||
      (params.nowFn ?? Date.now)() < params.deadlineAtMs

    if (
      !params.saerPhase2Only &&
      !phase2Failed &&
      saerSecondaryPlan.shouldFetchLandPackages &&
      transport.fetchSaerLandPackages &&
      hasRemainingDeadline()
    ) {
      try {
        const landRes = await transport.fetchSaerLandPackages(
          todayPkt,
          mcpCallOpts
        )
        if (landRes.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
          saerSchemaVersion = "al-ramlah-vendor-sync/v2.1"
        }
        absorbEnvelopeV2_1Meta(saerEnvelopeMeta, landRes)
        const landWarn = extractPayloadWarnings(landRes)
        saerWarnings.push(...landWarn.warnings)
        if (landWarn.discountCanaryDrifted) saerCanaryDrifted = true
        const landPkgs = (landRes.packages ?? []).filter(
          (p) => p.packageMode === "land_only"
        )
        const existingRefSet = new Set(
          workingPackages.map((p) => p.vendorExternalRef)
        )
        const activeRefSet = new Set(activePackageRefs)
        for (const lp of landPkgs) {
          if (!existingRefSet.has(lp.vendorExternalRef)) {
            workingPackages.push(lp)
            existingRefSet.add(lp.vendorExternalRef)
          }
          if (!activeRefSet.has(lp.vendorExternalRef)) {
            activePackageRefs.push(lp.vendorExternalRef)
            activeRefSet.add(lp.vendorExternalRef)
          }
        }
        saerLandOnlyFetchedOk = true
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        const warningText = `SAER optional land-only probe failed: ${msg}`
        saerSecondaryWarnings.push(warningText)
        saerWarnings.push(warningText)
        logger.log("warn", "saer.phase2_land_only_error", msg, {
          isolatedSecondaryProbe: true,
        })
      }
    }

    // SAER 12h Contracted Hotel Stays SAR Tariffs split RPC (`exportHotelStays`)
    if (
      !params.saerPhase2Only &&
      !phase2Failed &&
      saerSecondaryPlan.shouldFetchHotelStays &&
      transport.fetchSaerHotelStays &&
      hasRemainingDeadline()
    ) {
      try {
        const staysRes = await transport.fetchSaerHotelStays(
          todayPkt,
          mcpCallOpts
        )
        if (staysRes.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
          saerSchemaVersion = "al-ramlah-vendor-sync/v2.1"
        }
        absorbEnvelopeV2_1Meta(saerEnvelopeMeta, staysRes)
        const staysWarn = extractPayloadWarnings(staysRes)
        saerWarnings.push(...staysWarn.warnings)
        if (staysWarn.discountCanaryDrifted) saerCanaryDrifted = true
        summaryCatalog = mergeCalculatorCatalogHotels(
          summaryCatalog,
          staysRes.calculatorCatalog
        )
        fetchedHotelTariffHash = staysRes.hotelTariffHash ?? null
        saerHotelStaysFetchedOk = true
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        const warningText = `SAER optional hotel-stays probe failed: ${msg}`
        saerSecondaryWarnings.push(warningText)
        saerWarnings.push(warningText)
        logger.log("warn", "saer.phase2_hotel_stays_error", msg, {
          isolatedSecondaryProbe: true,
        })
      }
    }

    const canReconcilePackages =
      !params.saerPhase2Only &&
      packageScanHealthy &&
      !phase2Failed &&
      !partialDeepFailure
    const canReconcileTickets =
      !params.saerPhase2Only &&
      ticketScanHealthy &&
      !phase2Failed &&
      saerTicketsComplete
    const hasLandOnlyInSummary = summaryPackages.some(
      (p) => p.packageMode === "land_only"
    )

    let ingestion: VendorDeltaIngestionResult
    try {
      ingestion = await ingestVendorDelta({
        vendor: "saer",
        schemaVersion: saerSchemaVersion,
        exportedAtIso,
        portalMeta,
        ...toIngestEnvelopeFields(saerEnvelopeMeta),
        packages: workingPackages,
        tickets: summaryTickets,
        calculatorCatalog: summaryCatalog,
        prevHashes: state.vendors.saer.itemHashes,
        summaryScanHealthy: canReconcilePackages || canReconcileTickets,
        packageScanHealthy: canReconcilePackages,
        ticketScanHealthy: canReconcileTickets,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete:
          canReconcilePackages && activePackageRefs.length === 0,
        ticketScopeComplete:
          canReconcileTickets && activeTicketRefs.length === 0,
        reconcileWithFlight: canReconcilePackages,
        reconcileLandOnly:
          canReconcilePackages &&
          (hasLandOnlyInSummary || saerLandOnlyFetchedOk),
        reconcileTickets: canReconcileTickets,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.saer.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.saer.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: canReconcilePackages ? activePackageRefs : undefined,
        activeTicketRefs: canReconcileTickets ? activeTicketRefs : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.saer.itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors.saer.needsRevalidation = true
        }
        state.vendors.saer.lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", "saer.ingest_error", msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor: "saer",
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(saerWarnings)),
            discountCanaryDrifted: saerCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "saer.ingest_error", msg)
      return {
        deepCache,
        outcome: {
          vendor: "saer",
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(saerWarnings)),
          discountCanaryDrifted: saerCanaryDrifted,
        },
      }
    }

    state.vendors.saer.itemHashes = ingestion.nextHashes
    state.vendors.saer.consecutiveDropConfirmations =
      ingestion.nextConsecutiveDropConfirmations
    state.vendors.saer.needsRevalidation = ingestion.needsRevalidation
    if (!args.dryRun && !ingestion.abortedByDeadline) {
      if (saerDiscountCanaryChecked) {
        state.saerCursor.lastDiscountCanaryAtIso = nowIso
      }
      if (saerLandOnlyFetchedOk) {
        state.saerCursor.lastLandPackagesAtIso = nowIso
      }
      if (saerHotelStaysFetchedOk) {
        state.saerCursor.lastHotelStaysAtIso = nowIso
        if (fetchedHotelTariffHash) {
          state.saerCursor.lastHotelTariffHash = fetchedHotelTariffHash
        }
      }
    }
    persistState(paths, state, args.dryRun)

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
                phase2Failure?.reason ??
                state.vendors.saer.cooldownReason ??
                "SAER Phase 2 interrupted; reconciliation suppressed",
              failureKind: phase2Failure?.failureKind ?? null,
              httpStatus: phase2Failure?.httpStatus ?? null,
            }
          : {}),
        warnings: Array.from(new Set([...saerWarnings, ...saerSecondaryWarnings])),
        ...(saerSecondaryWarnings.length > 0
          ? { secondaryWarnings: Array.from(new Set(saerSecondaryWarnings)) }
          : {}),
        discountCanaryDrifted: saerCanaryDrifted,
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
    let upskySchemaVersion: VendorSyncSchemaVersion = "al-ramlah-vendor-sync/v2"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let exportedAtIso = nowIso
    const upskyWarnings: string[] = []
    let upskyCanaryDrifted = false
    const upskyEnvelopeMeta = createEmptyEnvelopeV2_1Meta()

    try {
      const p1 = await transport.fetchUpskySummary(
        todayPkt,
        params.upskyCommissionDeductionPkr,
        mcpCallOpts
      )
      summaryPackages = p1.packages ?? []
      masterTickets = p1.tickets ?? []
      summaryCatalog = p1.calculatorCatalog
      portalMeta = p1.portalMeta
      upskySchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
      absorbEnvelopeV2_1Meta(upskyEnvelopeMeta, p1)
      explicitEmptyPackageScope =
        p1.reconciliation?.explicitEmptyPackageScope === true
      explicitEmptyTicketScope =
        p1.reconciliation?.explicitEmptyTicketScope === true
      exportedAtIso = p1.exportedAtIso || nowIso
      const p1Warn = extractPayloadWarnings(p1)
      upskyWarnings.push(...p1Warn.warnings)
      if (p1Warn.discountCanaryDrifted) upskyCanaryDrifted = true
    } catch (err: unknown) {
      const classified = recordFailureOnState(state, "upsky", err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "upsky.phase1_error", msg, {
        failureKind: classified.failureKind,
        cooldownUntilIso: classified.cooldownUntilIso,
      })
      return {
        deepCache,
        outcome: {
          vendor: "upsky",
          status: "error",
          reason: msg,
          failureKind: classified.failureKind,
          httpStatus: classified.httpStatus,
        },
      }
    }

    const packageScanHealthy =
      summaryPackages.length > 0 ||
      explicitEmptyPackageScope ||
      args.forceReconcile
    const initialTicketScanHealthy =
      masterTickets.length > 0 ||
      explicitEmptyTicketScope ||
      args.forceReconcile
    if (!packageScanHealthy && !initialTicketScanHealthy) {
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
          warnings: upskyWarnings,
          discountCanaryDrifted: upskyCanaryDrifted,
        },
      }
    }

    state.vendors.upsky.lastSummaryAtIso = nowIso
    state.vendors.upsky.lastSuccessSummaryCounts = {
      packages: summaryPackages.length,
      tickets: masterTickets.length,
      hotels: summaryCatalog?.hotels?.length ?? 0,
    }
    persistState(paths, state, args.dryRun)

    const secondaryPlan = planUpskySecondaryWork({
      cursor: state.upskyCursor,
      nowMs,
      tabsPerCycle: config.upskyTabsPerCycle,
      hotelRatesTtlHours: config.upskyHotelRatesTtlHours,
    })

    let phase2Failed = false
    let phase2Failure: ClassifiedVendorFailure | null = null
    for (const cat of secondaryPlan.selectedCategories) {
      try {
        const catRes = await transport.fetchUpskyCategoryTickets(
          cat,
          todayPkt,
          mcpCallOpts
        )
        state.upskyCursor.categoryTicketsCache[cat] = (
          catRes.tickets ?? []
        ).filter((t) => !t.outboundDate || t.outboundDate >= todayPkt)
      } catch (err: unknown) {
        phase2Failed = true
        phase2Failure = recordFailureOnState(state, "upsky", err, nowMs)
        persistState(paths, state, args.dryRun)
        logger.log(
          "warn",
          "upsky.phase2_category_error",
          err instanceof Error ? err.message : String(err),
          {
            category: cat,
            failureKind: phase2Failure.failureKind,
            cooldownUntilIso: phase2Failure.cooldownUntilIso,
          }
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
          params.upskyCommissionDeductionPkr,
          mcpCallOpts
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
        phase2Failure = recordFailureOnState(state, "upsky", err, nowMs)
        persistState(paths, state, args.dryRun)
        logger.log(
          "warn",
          "upsky.phase2_hotels_error",
          err instanceof Error ? err.message : String(err),
          {
            failureKind: phase2Failure.failureKind,
            cooldownUntilIso: phase2Failure.cooldownUntilIso,
          }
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
    persistState(paths, state, args.dryRun)

    const enrichedTickets = mergeUpskyCategoryTickets(
      masterTickets,
      state.upskyCursor.categoryTicketsCache,
      todayPkt
    )
    const ticketScanHealthy =
      enrichedTickets.length > 0 ||
      explicitEmptyTicketScope ||
      args.forceReconcile
    const canReconcilePackages = packageScanHealthy && !phase2Failed
    const canReconcileTickets = ticketScanHealthy && !phase2Failed

    let ingestion: VendorDeltaIngestionResult
    try {
      ingestion = await ingestVendorDelta({
        vendor: "upsky",
        schemaVersion: upskySchemaVersion,
        exportedAtIso,
        portalMeta,
        ...toIngestEnvelopeFields(upskyEnvelopeMeta),
        packages: summaryPackages,
        tickets: enrichedTickets,
        calculatorCatalog: summaryCatalog,
        prevHashes: state.vendors.upsky.itemHashes,
        summaryScanHealthy: canReconcilePackages || canReconcileTickets,
        packageScanHealthy: canReconcilePackages,
        ticketScanHealthy: canReconcileTickets,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete:
          canReconcilePackages && summaryPackages.length === 0,
        ticketScopeComplete:
          canReconcileTickets && enrichedTickets.length === 0,
        reconcileWithFlight: canReconcilePackages,
        reconcileLandOnly:
          canReconcilePackages &&
          summaryPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: canReconcileTickets,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.upsky.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.upsky.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: canReconcilePackages
          ? summaryPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: canReconcileTickets
          ? enrichedTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.upsky.itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors.upsky.needsRevalidation = true
        }
        state.vendors.upsky.lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", "upsky.ingest_error", msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor: "upsky",
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(upskyWarnings)),
            discountCanaryDrifted: upskyCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "upsky.ingest_error", msg)
      return {
        deepCache,
        outcome: {
          vendor: "upsky",
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(upskyWarnings)),
          discountCanaryDrifted: upskyCanaryDrifted,
        },
      }
    }

    state.vendors.upsky.itemHashes = ingestion.nextHashes
    state.vendors.upsky.consecutiveDropConfirmations =
      ingestion.nextConsecutiveDropConfirmations
    state.vendors.upsky.needsRevalidation = ingestion.needsRevalidation
    persistState(paths, state, args.dryRun)

    return {
      deepCache,
      outcome: {
        vendor: "upsky",
        status: phase2Failed ? "error" : "synced",
        ...(phase2Failed
          ? {
              reason:
                phase2Failure?.reason ??
                state.vendors.upsky.cooldownReason ??
                "UpSky Phase 2 error",
              failureKind: phase2Failure?.failureKind ?? null,
              httpStatus: phase2Failure?.httpStatus ?? null,
            }
          : {}),
        warnings: Array.from(new Set(upskyWarnings)),
        discountCanaryDrifted: upskyCanaryDrifted,
        summaryCounts: {
          packages: summaryPackages.length,
          tickets: enrichedTickets.length,
          hotels: summaryCatalog?.hotels?.length ?? 0,
        },
        ingestion,
      },
    }
  }

  if (vendor === "skypass") {
    let skyPackages: AlRamlahVendorSyncPackageV2[] = []
    let skyTickets: AlRamlahVendorSyncTicketV2[] = []
    let skyCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let skyPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let skySchemaVersion: VendorSyncSchemaVersion = "al-ramlah-vendor-sync/v2"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let skyExportedAtIso = nowIso
    const skyWarnings: string[] = []
    let skyCanaryDrifted = false
    const skyEnvelopeMeta = createEmptyEnvelopeV2_1Meta()
    const hasRemainingDeadline = (): boolean =>
      params.deadlineAtMs === undefined ||
      (params.nowFn ?? Date.now)() < params.deadlineAtMs

    const useSplitSkypass = Boolean(
      transport.fetchSkypassTickets || transport.fetchSkypassUmrahCatalog
    )
    let ticketsFetchedOk = false
    let packagesFetchedOk = false
    let ticketsFailed = false
    let packagesFailed = false
    let skyFailure: ClassifiedVendorFailure | null = null
    let abortedByHardError = false

    if (useSplitSkypass) {
      if (transport.fetchSkypassTickets) {
        try {
          const tixRes = await transport.fetchSkypassTickets(
            todayPkt,
            mcpCallOpts
          )
          skyTickets = tixRes.tickets ?? []
          skyPortalMeta = tixRes.portalMeta ?? skyPortalMeta
          if (tixRes.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
            skySchemaVersion = "al-ramlah-vendor-sync/v2.1"
          } else if (tixRes.schemaVersion) {
            skySchemaVersion = tixRes.schemaVersion
          }
          absorbEnvelopeV2_1Meta(skyEnvelopeMeta, tixRes)
          explicitEmptyTicketScope =
            tixRes.reconciliation?.explicitEmptyTicketScope === true
          skyExportedAtIso = tixRes.exportedAtIso || skyExportedAtIso
          const tixWarn = extractPayloadWarnings(tixRes)
          skyWarnings.push(...tixWarn.warnings)
          if (tixWarn.discountCanaryDrifted) skyCanaryDrifted = true
          ticketsFetchedOk = true
        } catch (err: unknown) {
          ticketsFailed = true
          skyFailure = recordFailureOnState(state, "skypass", err, nowMs)
          persistState(paths, state, args.dryRun)
          const msg = err instanceof Error ? err.message : String(err)
          logger.log("error", "skypass.tickets_error", msg, {
            failureKind: skyFailure.failureKind,
            cooldownUntilIso: skyFailure.cooldownUntilIso,
          })
          if (
            skyFailure.shouldSetCooldown ||
            skyFailure.failureKind === "auth_expired" ||
            skyFailure.failureKind === "totp_required"
          ) {
            abortedByHardError = true
          }
        }
      }

      // Bounded Phase 2 detail enrichment (<= 8 uncached sky-tix-sig-* tickets per cycle)
      if (
        ticketsFetchedOk &&
        !ticketsFailed &&
        !abortedByHardError &&
        transport.probeSkypassBookingDetails &&
        hasRemainingDeadline()
      ) {
        const uncachedRefs = skyTickets
          .filter(
            (t) =>
              t.vendorExternalRef.startsWith("sky-tix-sig-") ||
              t.seatsEstimated === true
          )
          .map((t) => t.vendorExternalRef)
          .slice(0, 8)
        if (uncachedRefs.length > 0) {
          try {
            const probeRes = await transport.probeSkypassBookingDetails(
              {
                todayPkt,
                maxDetails: uncachedRefs.length,
                ticketRefs: uncachedRefs,
                refreshList: false,
              },
              mcpCallOpts
            )
            absorbEnvelopeV2_1Meta(skyEnvelopeMeta, probeRes)
            const probeWarn = extractPayloadWarnings(probeRes)
            skyWarnings.push(...probeWarn.warnings)
            if (probeWarn.discountCanaryDrifted) skyCanaryDrifted = true
            skyTickets = mergeSkypassProbedTickets(
              skyTickets,
              probeRes.tickets ?? [],
              probeRes.churnedExternalIds ?? []
            )
          } catch (err: unknown) {
            ticketsFailed = true
            skyFailure = recordFailureOnState(state, "skypass", err, nowMs)
            persistState(paths, state, args.dryRun)
            const msg = err instanceof Error ? err.message : String(err)
            logger.log("warn", "skypass.probe_details_error", msg, {
              failureKind: skyFailure.failureKind,
              cooldownUntilIso: skyFailure.cooldownUntilIso,
            })
            if (
              skyFailure.shouldSetCooldown ||
              skyFailure.failureKind === "auth_expired" ||
              skyFailure.failureKind === "totp_required"
            ) {
              abortedByHardError = true
            }
          }
        }
      }

      if (
        !abortedByHardError &&
        transport.fetchSkypassUmrahCatalog &&
        hasRemainingDeadline()
      ) {
        try {
          const umrRes = await transport.fetchSkypassUmrahCatalog(
            todayPkt,
            mcpCallOpts
          )
          skyPackages = umrRes.packages ?? []
          skyCatalog = mergeCalculatorCatalogHotels(
            skyCatalog,
            umrRes.calculatorCatalog
          )
          skyPortalMeta = umrRes.portalMeta ?? skyPortalMeta
          if (umrRes.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
            skySchemaVersion = "al-ramlah-vendor-sync/v2.1"
          } else if (umrRes.schemaVersion && !ticketsFetchedOk) {
            skySchemaVersion = umrRes.schemaVersion
          }
          absorbEnvelopeV2_1Meta(skyEnvelopeMeta, umrRes)
          explicitEmptyPackageScope =
            umrRes.reconciliation?.explicitEmptyPackageScope === true
          skyExportedAtIso = umrRes.exportedAtIso || skyExportedAtIso
          const umrWarn = extractPayloadWarnings(umrRes)
          skyWarnings.push(...umrWarn.warnings)
          if (umrWarn.discountCanaryDrifted) skyCanaryDrifted = true
          packagesFetchedOk = true
        } catch (err: unknown) {
          packagesFailed = true
          skyFailure = recordFailureOnState(state, "skypass", err, nowMs)
          persistState(paths, state, args.dryRun)
          const msg = err instanceof Error ? err.message : String(err)
          logger.log("error", "skypass.umrah_error", msg, {
            failureKind: skyFailure.failureKind,
            cooldownUntilIso: skyFailure.cooldownUntilIso,
          })
        }
      }

      if (!ticketsFetchedOk && !packagesFetchedOk) {
        return {
          deepCache,
          outcome: {
            vendor: "skypass",
            status: "error",
            reason:
              skyFailure?.reason ??
              "SkyPass split engines failed before fetching inventory",
            failureKind: skyFailure?.failureKind ?? null,
            httpStatus: skyFailure?.httpStatus ?? null,
            warnings: Array.from(new Set(skyWarnings)),
            discountCanaryDrifted: skyCanaryDrifted,
          },
        }
      }
    } else {
      try {
        if (!transport.fetchSkypassSummary) {
          throw new Error("Transport does not implement fetchSkypassSummary.")
        }
        const p1 = await transport.fetchSkypassSummary(todayPkt, mcpCallOpts)
        skyPackages = p1.packages ?? []
        skyTickets = p1.tickets ?? []
        skyCatalog = p1.calculatorCatalog
        skyPortalMeta = p1.portalMeta
        skySchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
        absorbEnvelopeV2_1Meta(skyEnvelopeMeta, p1)
        explicitEmptyPackageScope =
          p1.reconciliation?.explicitEmptyPackageScope === true
        explicitEmptyTicketScope =
          p1.reconciliation?.explicitEmptyTicketScope === true
        skyExportedAtIso = p1.exportedAtIso || nowIso
        const p1Warn = extractPayloadWarnings(p1)
        skyWarnings.push(...p1Warn.warnings)
        if (p1Warn.discountCanaryDrifted) skyCanaryDrifted = true
        ticketsFetchedOk = true
        packagesFetchedOk = true
      } catch (err: unknown) {
        const classified = recordFailureOnState(state, "skypass", err, nowMs)
        persistState(paths, state, args.dryRun)
        const msg = err instanceof Error ? err.message : String(err)
        logger.log("error", "skypass.phase1_error", msg, {
          failureKind: classified.failureKind,
          cooldownUntilIso: classified.cooldownUntilIso,
        })
        return {
          deepCache,
          outcome: {
            vendor: "skypass",
            status: "error",
            reason: msg,
            failureKind: classified.failureKind,
            httpStatus: classified.httpStatus,
          },
        }
      }
    }

    const packageScanHealthy =
      packagesFetchedOk &&
      !packagesFailed &&
      (skyPackages.length > 0 ||
        explicitEmptyPackageScope ||
        args.forceReconcile)
    const ticketScanHealthy =
      ticketsFetchedOk &&
      !ticketsFailed &&
      (skyTickets.length > 0 ||
        explicitEmptyTicketScope ||
        args.forceReconcile)

    if (!packageScanHealthy && !ticketScanHealthy) {
      if (ticketsFailed || packagesFailed) {
        return {
          deepCache,
          outcome: {
            vendor: "skypass",
            status: "error",
            reason:
              skyFailure?.reason ??
              "SkyPass partial failure with 0 healthy vertical items",
            failureKind: skyFailure?.failureKind ?? null,
            httpStatus: skyFailure?.httpStatus ?? null,
            warnings: Array.from(new Set(skyWarnings)),
            discountCanaryDrifted: skyCanaryDrifted,
          },
        }
      }
      logger.log(
        "warn",
        "skypass.summary_empty",
        "skypass Phase 1 returned 0 packages and 0 tickets; skipping reconciliation (possible auth expiry or empty feed)."
      )
      return {
        deepCache,
        outcome: {
          vendor: "skypass",
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages and 0 tickets",
          warnings: Array.from(new Set(skyWarnings)),
          discountCanaryDrifted: skyCanaryDrifted,
        },
      }
    }

    const preservedHotelCount =
      skyCatalog?.hotels?.length ??
      state.vendors.skypass.lastSuccessSummaryCounts?.hotels ??
      0
    state.vendors.skypass.lastSummaryAtIso = nowIso
    state.vendors.skypass.lastSuccessSummaryCounts = {
      packages: skyPackages.length,
      tickets: skyTickets.length,
      hotels: preservedHotelCount,
    }
    persistState(paths, state, args.dryRun)

    let skyIngestion: VendorDeltaIngestionResult
    try {
      skyIngestion = await ingestVendorDelta({
        vendor: "skypass",
        schemaVersion: skySchemaVersion,
        exportedAtIso: skyExportedAtIso,
        portalMeta: skyPortalMeta,
        ...toIngestEnvelopeFields(skyEnvelopeMeta),
        packages: skyPackages,
        tickets: skyTickets,
        calculatorCatalog: skyCatalog,
        prevHashes: state.vendors.skypass.itemHashes,
        summaryScanHealthy: packageScanHealthy || ticketScanHealthy,
        packageScanHealthy,
        ticketScanHealthy,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete: packageScanHealthy && skyPackages.length === 0,
        ticketScopeComplete: ticketScanHealthy && skyTickets.length === 0,
        reconcileWithFlight: packageScanHealthy,
        reconcileLandOnly:
          packageScanHealthy &&
          skyPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: ticketScanHealthy,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.skypass.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.skypass.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: packageScanHealthy
          ? skyPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: ticketScanHealthy
          ? skyTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.skypass.itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors.skypass.needsRevalidation = true
        }
        state.vendors.skypass.lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", "skypass.ingest_error", msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor: "skypass",
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(skyWarnings)),
            discountCanaryDrifted: skyCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "skypass.ingest_error", msg)
      return {
        deepCache,
        outcome: {
          vendor: "skypass",
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(skyWarnings)),
          discountCanaryDrifted: skyCanaryDrifted,
        },
      }
    }

    state.vendors.skypass.itemHashes = skyIngestion.nextHashes
    state.vendors.skypass.consecutiveDropConfirmations =
      skyIngestion.nextConsecutiveDropConfirmations
    state.vendors.skypass.needsRevalidation = skyIngestion.needsRevalidation
    persistState(paths, state, args.dryRun)

    const partialEngineError = ticketsFailed || packagesFailed
    return {
      deepCache,
      outcome: {
        vendor: "skypass",
        status: partialEngineError ? "error" : "synced",
        ...(partialEngineError
          ? {
              reason:
                skyFailure?.reason ??
                state.vendors.skypass.cooldownReason ??
                "SkyPass secondary engine failed",
              failureKind: skyFailure?.failureKind ?? null,
              httpStatus: skyFailure?.httpStatus ?? null,
            }
          : {}),
        warnings: Array.from(new Set(skyWarnings)),
        discountCanaryDrifted: skyCanaryDrifted,
        summaryCounts: {
          packages: skyPackages.length,
          tickets: skyTickets.length,
          hotels: preservedHotelCount,
        },
        ingestion: skyIngestion,
      },
    }
  }

  if (vendor === "kpt") {
    let kptPackages: AlRamlahVendorSyncPackageV2[] = []
    let kptTickets: AlRamlahVendorSyncTicketV2[] = []
    let kptCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let kptPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let kptSchemaVersion: VendorSyncSchemaVersion = "al-ramlah-vendor-sync/v2"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let kptExportedAtIso = nowIso
    const kptWarnings: string[] = []
    let kptCanaryDrifted = false
    const kptEnvelopeMeta = createEmptyEnvelopeV2_1Meta()
    const kptPlan = planKptSecondaryWork({
      cursor: state.kptCursor,
      nowMs,
    })
    let kptCanaryChecked = false

    try {
      if (!transport.fetchKptSummary) {
        throw new Error("Transport does not implement fetchKptSummary.")
      }
      const p1 = await transport.fetchKptSummary(todayPkt, mcpCallOpts, {
        runCanaryProbe: kptPlan.shouldRunCanaryProbe,
      })
      kptPackages = p1.packages ?? []
      kptTickets = p1.tickets ?? []
      kptCatalog = p1.calculatorCatalog
      kptPortalMeta = p1.portalMeta
      kptSchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
      absorbEnvelopeV2_1Meta(kptEnvelopeMeta, p1)
      if (p1.discountCanary?.checked === true) {
        kptCanaryChecked = true
      }
      explicitEmptyPackageScope =
        p1.reconciliation?.explicitEmptyPackageScope === true
      explicitEmptyTicketScope =
        p1.reconciliation?.explicitEmptyTicketScope === true
      kptExportedAtIso = p1.exportedAtIso || nowIso
      const p1Warn = extractPayloadWarnings(p1)
      kptWarnings.push(...p1Warn.warnings)
      if (p1Warn.discountCanaryDrifted) kptCanaryDrifted = true
    } catch (err: unknown) {
      const classified = recordFailureOnState(state, "kpt", err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "kpt.phase1_error", msg, {
        failureKind: classified.failureKind,
        cooldownUntilIso: classified.cooldownUntilIso,
      })
      return {
        deepCache,
        outcome: {
          vendor: "kpt",
          status: "error",
          reason: msg,
          failureKind: classified.failureKind,
          httpStatus: classified.httpStatus,
        },
      }
    }

    const packageScanHealthy =
      kptPackages.length > 0 || explicitEmptyPackageScope || args.forceReconcile
    const ticketScanHealthy =
      kptTickets.length > 0 || explicitEmptyTicketScope || args.forceReconcile
    if (!packageScanHealthy && !ticketScanHealthy) {
      logger.log(
        "warn",
        "kpt.summary_empty",
        "kpt Phase 1 returned 0 packages and 0 tickets; skipping reconciliation (possible auth expiry or empty feed)."
      )
      return {
        deepCache,
        outcome: {
          vendor: "kpt",
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages and 0 tickets",
          warnings: Array.from(new Set(kptWarnings)),
          discountCanaryDrifted: kptCanaryDrifted,
        },
      }
    }

    const preservedHotelCount =
      kptCatalog?.hotels?.length ??
      state.vendors.kpt.lastSuccessSummaryCounts?.hotels ??
      0
    state.vendors.kpt.lastSummaryAtIso = nowIso
    state.vendors.kpt.lastSuccessSummaryCounts = {
      packages: kptPackages.length,
      tickets: kptTickets.length,
      hotels: preservedHotelCount,
    }
    persistState(paths, state, args.dryRun)

    let kptPhase2Failed = false
    let kptPhase2Failure: ClassifiedVendorFailure | null = null
    let kptCatalogFetchedOk = false
    const hasRemainingDeadline =
      params.deadlineAtMs === undefined ||
      (params.nowFn ?? Date.now)() < params.deadlineAtMs

    if (
      kptPlan.shouldFetchCatalogRates &&
      transport.fetchKptCatalogRates &&
      hasRemainingDeadline
    ) {
      try {
        const catRes = await transport.fetchKptCatalogRates(
          todayPkt,
          mcpCallOpts
        )
        if (catRes.schemaVersion === "al-ramlah-vendor-sync/v2.1") {
          kptSchemaVersion = "al-ramlah-vendor-sync/v2.1"
        }
        absorbEnvelopeV2_1Meta(kptEnvelopeMeta, catRes)
        const catWarn = extractPayloadWarnings(catRes)
        kptWarnings.push(...catWarn.warnings)
        if (catWarn.discountCanaryDrifted) kptCanaryDrifted = true
        kptCatalog = mergeCalculatorCatalogHotels(
          kptCatalog,
          catRes.calculatorCatalog
        )
        kptCatalogFetchedOk = true
      } catch (err: unknown) {
        kptPhase2Failed = true
        kptPhase2Failure = recordFailureOnState(state, "kpt", err, nowMs)
        persistState(paths, state, args.dryRun)
        logger.log(
          "warn",
          "kpt.phase2_catalog_error",
          err instanceof Error ? err.message : String(err),
          {
            failureKind: kptPhase2Failure.failureKind,
            cooldownUntilIso: kptPhase2Failure.cooldownUntilIso,
          }
        )
      }
    }

    // Phase 1 fetchKptSummary returns complete single-pass packages + ticket-only snapshot;
    // decouple Phase 1 reconciliation from 12h SAR catalog Phase 2 TTL/failure (same as TFC E-040).
    let kptIngestion: VendorDeltaIngestionResult
    try {
      kptIngestion = await ingestVendorDelta({
        vendor: "kpt",
        schemaVersion: kptSchemaVersion,
        exportedAtIso: kptExportedAtIso,
        portalMeta: kptPortalMeta,
        ...toIngestEnvelopeFields(kptEnvelopeMeta),
        packages: kptPackages,
        tickets: kptTickets,
        calculatorCatalog: kptCatalog,
        prevHashes: state.vendors.kpt.itemHashes,
        summaryScanHealthy: packageScanHealthy || ticketScanHealthy,
        packageScanHealthy,
        ticketScanHealthy,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete: packageScanHealthy && kptPackages.length === 0,
        ticketScopeComplete: ticketScanHealthy && kptTickets.length === 0,
        reconcileWithFlight: packageScanHealthy,
        reconcileLandOnly:
          packageScanHealthy &&
          kptPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: ticketScanHealthy,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.kpt.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.kpt.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: packageScanHealthy
          ? kptPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: ticketScanHealthy
          ? kptTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.kpt.itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors.kpt.needsRevalidation = true
        }
        state.vendors.kpt.lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", "kpt.ingest_error", msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor: "kpt",
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(kptWarnings)),
            discountCanaryDrifted: kptCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "kpt.ingest_error", msg)
      return {
        deepCache,
        outcome: {
          vendor: "kpt",
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(kptWarnings)),
          discountCanaryDrifted: kptCanaryDrifted,
        },
      }
    }

    state.vendors.kpt.itemHashes = kptIngestion.nextHashes
    state.vendors.kpt.consecutiveDropConfirmations =
      kptIngestion.nextConsecutiveDropConfirmations
    state.vendors.kpt.needsRevalidation = kptIngestion.needsRevalidation
    if (!args.dryRun && !kptIngestion.abortedByDeadline) {
      if (kptCanaryChecked) {
        state.kptCursor.lastCanaryProbeAtIso = nowIso
      }
      if (kptCatalogFetchedOk) {
        state.kptCursor.lastCatalogAtIso = nowIso
        state.vendors.kpt.lastDeepAtIso = nowIso
        state.vendors.kpt.lastSuccessSummaryCounts = {
          packages: kptPackages.length,
          tickets: kptTickets.length,
          hotels: kptCatalog?.hotels?.length ?? preservedHotelCount,
        }
      }
    }
    persistState(paths, state, args.dryRun)

    return {
      deepCache,
      outcome: {
        vendor: "kpt",
        status: kptPhase2Failed ? "error" : "synced",
        ...(kptPhase2Failed
          ? {
              reason:
                kptPhase2Failure?.reason ??
                state.vendors.kpt.cooldownReason ??
                "KPT Phase 2 SAR catalog error",
              failureKind: kptPhase2Failure?.failureKind ?? null,
              httpStatus: kptPhase2Failure?.httpStatus ?? null,
            }
          : {}),
        warnings: Array.from(new Set(kptWarnings)),
        discountCanaryDrifted: kptCanaryDrifted,
        summaryCounts: {
          packages: kptPackages.length,
          tickets: kptTickets.length,
          hotels: kptCatalog?.hotels?.length ?? preservedHotelCount,
        },
        ingestion: kptIngestion,
      },
    }
  }

  if (vendor === "travelnetwork") {
    let summaryPackages: AlRamlahVendorSyncPackageV2[] = []
    let summaryTickets: AlRamlahVendorSyncTicketV2[] = []
    let summaryCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let summaryPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let summarySchemaVersion: VendorSyncSchemaVersion =
      "al-ramlah-vendor-sync/v2.1"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let summaryExportedAtIso = nowIso
    const summaryWarnings: string[] = []
    let summaryCanaryDrifted = false
    const tvnEnvelopeMeta = createEmptyEnvelopeV2_1Meta()

    try {
      if (!transport.fetchTravelNetworkSummary) {
        throw new Error("Transport does not expose fetchTravelNetworkSummary().")
      }
      const p1 = await transport.fetchTravelNetworkSummary(
        todayPkt,
        mcpCallOpts,
        {
          includeCalculatorCatalog: true,
          ...(params.travelNetworkCommissionDeductionPkr !== undefined
            ? {
                packageCommissionPkr: params.travelNetworkCommissionDeductionPkr,
              }
            : {}),
          ...(params.travelNetworkTicketUmrahCommissionDeductionPkr !==
          undefined
            ? {
                ticketUmrahCommissionPkr:
                  params.travelNetworkTicketUmrahCommissionDeductionPkr,
              }
            : {}),
          ...(params.travelNetworkTicketOtherCommissionDeductionPkr !==
          undefined
            ? {
                ticketOtherCommissionPkr:
                  params.travelNetworkTicketOtherCommissionDeductionPkr,
              }
            : {}),
        }
      )
      summaryPackages = p1.packages ?? []
      summaryTickets = p1.tickets ?? []
      summaryCatalog = p1.calculatorCatalog
      summaryPortalMeta = p1.portalMeta
      summarySchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2.1"
      absorbEnvelopeV2_1Meta(tvnEnvelopeMeta, p1)
      explicitEmptyPackageScope =
        p1.reconciliation?.explicitEmptyPackageScope === true
      explicitEmptyTicketScope =
        p1.reconciliation?.explicitEmptyTicketScope === true
      summaryExportedAtIso = p1.exportedAtIso || nowIso
      const p1Warn = extractPayloadWarnings(p1)
      summaryWarnings.push(...p1Warn.warnings)
      if (p1Warn.discountCanaryDrifted) summaryCanaryDrifted = true
    } catch (err: unknown) {
      const classified = recordFailureOnState(state, vendor, err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", `${vendor}.phase1_error`, msg, {
        failureKind: classified.failureKind,
        cooldownUntilIso: classified.cooldownUntilIso,
      })
      return {
        deepCache,
        outcome: {
          vendor,
          status: "error",
          reason: msg,
          failureKind: classified.failureKind,
          httpStatus: classified.httpStatus,
        },
      }
    }

    const packageScanHealthy =
      summaryPackages.length > 0 ||
      explicitEmptyPackageScope ||
      args.forceReconcile
    const ticketScanHealthy =
      summaryTickets.length > 0 ||
      explicitEmptyTicketScope ||
      args.forceReconcile
    if (!packageScanHealthy && !ticketScanHealthy) {
      logger.log(
        "warn",
        `${vendor}.summary_empty`,
        `${vendor} Phase 1 returned 0 packages and 0 tickets; skipping reconciliation (possible auth expiry or empty feed).`
      )
      return {
        deepCache,
        outcome: {
          vendor,
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages and 0 tickets",
          warnings: summaryWarnings,
          discountCanaryDrifted: summaryCanaryDrifted,
        },
      }
    }

    const preservedHotelCount =
      summaryCatalog?.hotels?.length ??
      state.vendors[vendor].lastSuccessSummaryCounts?.hotels ??
      0
    state.vendors[vendor].lastSummaryAtIso = nowIso
    state.vendors[vendor].lastSuccessSummaryCounts = {
      packages: summaryPackages.length,
      tickets: summaryTickets.length,
      hotels: preservedHotelCount,
    }
    persistState(paths, state, args.dryRun)

    let vendorIngestion: VendorDeltaIngestionResult
    try {
      vendorIngestion = await ingestVendorDelta({
        vendor,
        schemaVersion: summarySchemaVersion,
        exportedAtIso: summaryExportedAtIso,
        portalMeta: summaryPortalMeta,
        ...toIngestEnvelopeFields(tvnEnvelopeMeta),
        packages: summaryPackages,
        tickets: summaryTickets,
        calculatorCatalog: summaryCatalog,
        prevHashes: state.vendors[vendor].itemHashes,
        summaryScanHealthy: packageScanHealthy || ticketScanHealthy,
        packageScanHealthy,
        ticketScanHealthy,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete: packageScanHealthy && summaryPackages.length === 0,
        ticketScopeComplete: ticketScanHealthy && summaryTickets.length === 0,
        reconcileWithFlight: packageScanHealthy,
        reconcileLandOnly:
          packageScanHealthy &&
          summaryPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: ticketScanHealthy,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors[vendor].needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors[vendor].consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: packageScanHealthy
          ? summaryPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: ticketScanHealthy
          ? summaryTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors[vendor].itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors[vendor].needsRevalidation = true
        }
        state.vendors[vendor].lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", `${vendor}.ingest_error`, msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor,
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(summaryWarnings)),
            discountCanaryDrifted: summaryCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", `${vendor}.ingest_error`, msg)
      return {
        deepCache,
        outcome: {
          vendor,
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(summaryWarnings)),
          discountCanaryDrifted: summaryCanaryDrifted,
        },
      }
    }

    state.vendors[vendor].itemHashes = vendorIngestion.nextHashes
    state.vendors[vendor].consecutiveDropConfirmations =
      vendorIngestion.nextConsecutiveDropConfirmations
    state.vendors[vendor].needsRevalidation = vendorIngestion.needsRevalidation
    persistState(paths, state, args.dryRun)

    return {
      deepCache,
      outcome: {
        vendor,
        status: "synced",
        warnings: Array.from(new Set(summaryWarnings)),
        discountCanaryDrifted: summaryCanaryDrifted,
        summaryCounts: {
          packages: summaryPackages.length,
          tickets: summaryTickets.length,
          hotels: preservedHotelCount,
        },
        ingestion: vendorIngestion,
      },
    }
  }

  if (
    vendor === "rahimia" ||
    vendor === "alhaider" ||
    vendor === "alsaboor" ||
    vendor === "mct" ||
    vendor === "amaarshoaib"
  ) {
    let summaryPackages: AlRamlahVendorSyncPackageV2[] = []
    let summaryTickets: AlRamlahVendorSyncTicketV2[] = []
    let summaryCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let summaryPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let summarySchemaVersion: VendorSyncSchemaVersion =
      "al-ramlah-vendor-sync/v2"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let summaryExportedAtIso = nowIso
    const summaryWarnings: string[] = []
    let summaryCanaryDrifted = false
    const summaryEnvelopeMeta = createEmptyEnvelopeV2_1Meta()

    try {
      const summaryFetcher =
        vendor === "rahimia"
          ? transport.fetchRahimiaSummary
          : vendor === "alhaider"
            ? transport.fetchAlhaiderSummary
            : vendor === "alsaboor"
              ? transport.fetchAlsaboorSummary
              : vendor === "mct"
                ? transport.fetchMctSummary
                : transport.fetchAmaarshoaibSummary
      if (!summaryFetcher) {
        return {
          deepCache,
          outcome: {
            vendor,
            status: "skipped_empty",
            reason: `Transport does not implement summary fetcher for ${vendor}`,
          },
        }
      }
      const p1 =
        vendor === "mct" && transport.fetchMctSummary
          ? await transport.fetchMctSummary(todayPkt, mcpCallOpts, {
              includePackages: autoPublishPackages || !autoPublishTickets,
            })
          : await summaryFetcher(todayPkt, mcpCallOpts)
      summaryPackages = p1.packages ?? []
      summaryTickets = p1.tickets ?? []
      summaryCatalog = p1.calculatorCatalog
      summaryPortalMeta = p1.portalMeta
      summarySchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
      absorbEnvelopeV2_1Meta(summaryEnvelopeMeta, p1)
      explicitEmptyPackageScope =
        p1.reconciliation?.explicitEmptyPackageScope === true
      explicitEmptyTicketScope =
        p1.reconciliation?.explicitEmptyTicketScope === true
      summaryExportedAtIso = p1.exportedAtIso || nowIso
      const p1Warn = extractPayloadWarnings(p1)
      summaryWarnings.push(...p1Warn.warnings)
      if (p1Warn.discountCanaryDrifted) summaryCanaryDrifted = true
    } catch (err: unknown) {
      const classified = recordFailureOnState(state, vendor, err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", `${vendor}.phase1_error`, msg, {
        failureKind: classified.failureKind,
        cooldownUntilIso: classified.cooldownUntilIso,
      })
      return {
        deepCache,
        outcome: {
          vendor,
          status: "error",
          reason: msg,
          failureKind: classified.failureKind,
          httpStatus: classified.httpStatus,
        },
      }
    }

    // Spec 0068 BUG-12 + independent per-vertical health: proceed if packages, tickets, or rate-card catalog are non-empty, explicitly empty-scoped, or force-reconciled
    const packageScanHealthy =
      summaryPackages.length > 0 ||
      explicitEmptyPackageScope ||
      args.forceReconcile
    const ticketScanHealthy =
      summaryTickets.length > 0 ||
      explicitEmptyTicketScope ||
      args.forceReconcile
    const catalogScanHealthy =
      (summaryCatalog?.hotels?.length ?? 0) > 0 ||
      (summaryCatalog?.visas?.length ?? 0) > 0 ||
      (summaryCatalog?.transports?.length ?? 0) > 0
    if (!packageScanHealthy && !ticketScanHealthy && !catalogScanHealthy) {
      logger.log(
        "warn",
        `${vendor}.summary_empty`,
        `${vendor} Phase 1 returned 0 packages and 0 tickets; skipping reconciliation (possible auth expiry or empty feed).`
      )
      return {
        deepCache,
        outcome: {
          vendor,
          status: "skipped_empty",
          reason: "Phase 1 returned 0 packages and 0 tickets",
          warnings: summaryWarnings,
          discountCanaryDrifted: summaryCanaryDrifted,
        },
      }
    }

    const preservedHotelCount =
      summaryCatalog?.hotels?.length ??
      state.vendors[vendor].lastSuccessSummaryCounts?.hotels ??
      0
    state.vendors[vendor].lastSummaryAtIso = nowIso
    state.vendors[vendor].lastSuccessSummaryCounts = {
      packages: summaryPackages.length,
      tickets: summaryTickets.length,
      hotels: preservedHotelCount,
    }
    persistState(paths, state, args.dryRun)

    let vendorIngestion: VendorDeltaIngestionResult
    try {
      vendorIngestion = await ingestVendorDelta({
        vendor,
        schemaVersion: summarySchemaVersion,
        exportedAtIso: summaryExportedAtIso,
        portalMeta: summaryPortalMeta,
        ...toIngestEnvelopeFields(summaryEnvelopeMeta),
        packages: summaryPackages,
        tickets: summaryTickets,
        calculatorCatalog: summaryCatalog,
        prevHashes: state.vendors[vendor].itemHashes,
        summaryScanHealthy: packageScanHealthy || ticketScanHealthy,
        packageScanHealthy,
        ticketScanHealthy,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete: packageScanHealthy && summaryPackages.length === 0,
        ticketScopeComplete: ticketScanHealthy && summaryTickets.length === 0,
        reconcileWithFlight: packageScanHealthy,
        reconcileLandOnly:
          packageScanHealthy &&
          summaryPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: ticketScanHealthy,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors[vendor].needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors[vendor].consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: packageScanHealthy
          ? summaryPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: ticketScanHealthy
          ? summaryTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors[vendor].itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors[vendor].needsRevalidation = true
        }
        state.vendors[vendor].lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", `${vendor}.ingest_error`, msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor,
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(summaryWarnings)),
            discountCanaryDrifted: summaryCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", `${vendor}.ingest_error`, msg)
      return {
        deepCache,
        outcome: {
          vendor,
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(summaryWarnings)),
          discountCanaryDrifted: summaryCanaryDrifted,
        },
      }
    }

    state.vendors[vendor].itemHashes = vendorIngestion.nextHashes
    state.vendors[vendor].consecutiveDropConfirmations =
      vendorIngestion.nextConsecutiveDropConfirmations
    state.vendors[vendor].needsRevalidation = vendorIngestion.needsRevalidation
    persistState(paths, state, args.dryRun)

    return {
      deepCache,
      outcome: {
        vendor,
        status: "synced",
        warnings: Array.from(new Set(summaryWarnings)),
        discountCanaryDrifted: summaryCanaryDrifted,
        summaryCounts: {
          packages: summaryPackages.length,
          tickets: summaryTickets.length,
          hotels: preservedHotelCount,
        },
        ingestion: vendorIngestion,
      },
    }
  } else if (vendor === "tfc") {
    let tfcPackages: AlRamlahVendorSyncPackageV2[] = []
    let tfcTickets: AlRamlahVendorSyncTicketV2[] = []
    let tfcCatalog: AlRamlahVendorSyncCalculatorCatalogV2 | undefined
    let tfcPortalMeta: AlRamlahVendorSyncPayloadV2["portalMeta"] | undefined
    let tfcSchemaVersion: VendorSyncSchemaVersion = "al-ramlah-vendor-sync/v2"
    let explicitEmptyPackageScope = false
    let explicitEmptyTicketScope = false
    let tfcExportedAtIso = nowIso
    const tfcWarnings: string[] = []
    let tfcCanaryDrifted = false
    const tfcEnvelopeMeta = createEmptyEnvelopeV2_1Meta()

    try {
      const p1 = await transport.fetchTfcSummary(todayPkt, mcpCallOpts)
      tfcPackages = p1.packages ?? []
      tfcTickets = p1.tickets ?? []
      tfcCatalog = p1.calculatorCatalog
      tfcPortalMeta = p1.portalMeta
      tfcSchemaVersion = p1.schemaVersion ?? "al-ramlah-vendor-sync/v2"
      absorbEnvelopeV2_1Meta(tfcEnvelopeMeta, p1)
      explicitEmptyPackageScope =
        p1.reconciliation?.explicitEmptyPackageScope === true
      explicitEmptyTicketScope =
        p1.reconciliation?.explicitEmptyTicketScope === true
      tfcExportedAtIso = p1.exportedAtIso || nowIso
      const p1Warn = extractPayloadWarnings(p1)
      tfcWarnings.push(...p1Warn.warnings)
      if (p1Warn.discountCanaryDrifted) tfcCanaryDrifted = true
    } catch (err: unknown) {
      const classified = recordFailureOnState(state, "tfc", err, nowMs)
      persistState(paths, state, args.dryRun)
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "tfc.phase1_error", msg, {
        failureKind: classified.failureKind,
        cooldownUntilIso: classified.cooldownUntilIso,
      })
      return {
        deepCache,
        outcome: {
          vendor: "tfc",
          status: "error",
          reason: msg,
          failureKind: classified.failureKind,
          httpStatus: classified.httpStatus,
        },
      }
    }

    const packageScanHealthy =
      tfcPackages.length > 0 || explicitEmptyPackageScope || args.forceReconcile
    const ticketScanHealthy =
      tfcTickets.length > 0 || explicitEmptyTicketScope || args.forceReconcile
    if (!packageScanHealthy && !ticketScanHealthy) {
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
          warnings: tfcWarnings,
          discountCanaryDrifted: tfcCanaryDrifted,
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
    persistState(paths, state, args.dryRun)

    const tfcPlan = planTfcSecondaryWork({
      cursor: state.tfcCursor,
      nowMs,
      catalogTtlHours: config.tfcCatalogTtlHours,
    })
    let tfcPhase2Failed = false
    let tfcPhase2Failure: ClassifiedVendorFailure | null = null
    let tfcCatalogFetchedOk = false

    if (tfcPlan.shouldFetchCalculatorCatalog) {
      try {
        const catRes = await transport.fetchTfcCalculatorCatalog(mcpCallOpts)
        tfcCatalog = catRes.calculatorCatalog
        tfcCatalogFetchedOk = true
      } catch (err: unknown) {
        tfcPhase2Failed = true
        tfcPhase2Failure = recordFailureOnState(state, "tfc", err, nowMs)
        persistState(paths, state, args.dryRun)
        logger.log(
          "warn",
          "tfc.phase2_catalog_error",
          err instanceof Error ? err.message : String(err),
          {
            failureKind: tfcPhase2Failure.failureKind,
            cooldownUntilIso: tfcPhase2Failure.cooldownUntilIso,
          }
        )
      }
    }

    // Phase 1 fetchTfcSummary returns full per-vertical snapshot; decouple reconciliation from Phase 2 catalog TTL/failure (E-040)
    let tfcIngestion: VendorDeltaIngestionResult
    try {
      tfcIngestion = await ingestVendorDelta({
        vendor: "tfc",
        schemaVersion: tfcSchemaVersion,
        exportedAtIso: tfcExportedAtIso,
        portalMeta: tfcPortalMeta,
        ...toIngestEnvelopeFields(tfcEnvelopeMeta),
        packages: tfcPackages,
        tickets: tfcTickets,
        calculatorCatalog: tfcCatalog,
        prevHashes: state.vendors.tfc.itemHashes,
        summaryScanHealthy: packageScanHealthy || ticketScanHealthy,
        packageScanHealthy,
        ticketScanHealthy,
        explicitEmptyPackageScope,
        explicitEmptyTicketScope,
        packageScopeComplete: packageScanHealthy && tfcPackages.length === 0,
        ticketScopeComplete: ticketScanHealthy && tfcTickets.length === 0,
        reconcileWithFlight: packageScanHealthy,
        reconcileLandOnly:
          packageScanHealthy &&
          tfcPackages.some((p) => p.packageMode === "land_only"),
        reconcileTickets: ticketScanHealthy,
        forceReconcile: args.forceReconcile,
        forceRevalidate: state.vendors.tfc.needsRevalidation,
        dropBreakerRatio: params.dropBreakerRatio,
        dropBreakerConfirmations: params.dropBreakerConfirmations,
        stageOnly: args.stageOnly,
        prevConsecutiveDropConfirmations:
          state.vendors.tfc.consecutiveDropConfirmations,
        deadlineAtMs: params.deadlineAtMs,
        nowFn: params.nowFn,
        onHeartbeat: params.onHeartbeat,
        activePackageRefs: packageScanHealthy
          ? tfcPackages.map((p) => p.vendorExternalRef)
          : undefined,
        activeTicketRefs: ticketScanHealthy
          ? tfcTickets.map((t) => t.vendorExternalRef)
          : undefined,
        syncUrl,
        syncToken,
        chunkDelayMs: config.chunkDelayMs,
        autoPublishPackages,
        autoPublishTickets,
        dryRun: args.dryRun,
        fetchImpl: params.fetchImpl,
        sleepFn: params.sleepFn,
        onChunkCommitted: (nextHashes) => {
          state.vendors.tfc.itemHashes = nextHashes
          persistState(paths, state, args.dryRun)
        },
      })
    } catch (err: unknown) {
      if (err instanceof DeltaIngestionError) {
        if (err.needsRevalidation) {
          state.vendors.tfc.needsRevalidation = true
        }
        state.vendors.tfc.lastFailureKind = "partial_chunk_failure"
        persistState(paths, state, args.dryRun)
        const msg = err.message
        logger.log("error", "tfc.ingest_error", msg, {
          postsSent: err.postsSent,
          httpStatus: err.httpStatus,
        })
        return {
          deepCache,
          outcome: {
            vendor: "tfc",
            status: "error",
            reason: msg,
            failureKind: "partial_chunk_failure",
            httpStatus: err.httpStatus,
            partialIngestion: buildPartialIngestionFromError(err),
            warnings: Array.from(new Set(tfcWarnings)),
            discountCanaryDrifted: tfcCanaryDrifted,
          },
        }
      }
      const msg = err instanceof Error ? err.message : String(err)
      logger.log("error", "tfc.ingest_error", msg)
      return {
        deepCache,
        outcome: {
          vendor: "tfc",
          status: "error",
          reason: msg,
          warnings: Array.from(new Set(tfcWarnings)),
          discountCanaryDrifted: tfcCanaryDrifted,
        },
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
    persistState(paths, state, args.dryRun)

    return {
      deepCache,
      outcome: {
        vendor: "tfc",
        status: tfcPhase2Failed ? "error" : "synced",
        ...(tfcPhase2Failed
          ? {
              reason:
                tfcPhase2Failure?.reason ??
                state.vendors.tfc.cooldownReason ??
                "TFC Phase 2 error",
              failureKind: tfcPhase2Failure?.failureKind ?? null,
              httpStatus: tfcPhase2Failure?.httpStatus ?? null,
            }
          : {}),
        warnings: Array.from(new Set(tfcWarnings)),
        discountCanaryDrifted: tfcCanaryDrifted,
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
      schedulerMode: deps.schedulerMode,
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
    const status = getRunnerScheduleStatus({
      mode: deps.schedulerMode,
      platform: deps.platform,
      execCommand: deps.execCommand,
    })
    const msg = args.json
      ? JSON.stringify(status, null, 2)
      : `[vendor:sync] Scheduler [${status.mode}] "${status.taskName}": ${status.installed ? `${status.status} (next=${status.nextRunTime ?? "n/a"}, last=${status.lastRunTime ?? "n/a"})` : status.status}`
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
    const status = installRunnerSchedule({
      webDir,
      mode: deps.schedulerMode,
      platform: deps.platform,
      execCommand: deps.execCommand,
      confirmTargetHost: args.confirmTarget,
    })
    logger.log(
      "info",
      "schedule.installed",
      `Installed [${status.mode}] ${status.taskName}`
    )
    const msg = `[vendor:sync] Configured ${status.mode} scheduler "${status.taskName}" (status=${status.status}).`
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
    const res = uninstallRunnerSchedule({
      mode: deps.schedulerMode,
      platform: deps.platform,
      execCommand: deps.execCommand,
    })
    logger.log(
      "info",
      "schedule.uninstalled",
      `Uninstalled [${res.status.mode}] ${res.status.taskName}`
    )
    const msg = res.removed
      ? `[vendor:sync] Removed ${res.status.mode} scheduler "${res.status.taskName}".`
      : `[vendor:sync] Scheduler [${res.status.mode}] "${res.status.taskName}" was not installed.`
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

  const onHeartbeat = (): void => {
    lockHandle.renew(nowFn())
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
      onHeartbeat()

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

    // Spec 0068 AC-4: Compute 34m scheduled soft deadline AFTER startup jitter
    const startNowMs = nowFn()
    const runDeadlineAtMs = args.scheduled
      ? startNowMs + SCHEDULED_SOFT_DEADLINE_MS
      : undefined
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
    let hasLiveConfig = false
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
        onHeartbeat()
        const envelope = await fetchLiveVendorSyncConfigEnvelope({
          syncUrl,
          syncToken,
          fetchImpl: deps.fetchImpl,
        })
        hasLiveConfig = true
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
            cadenceMinutes: liveSyncSettings?.cadenceMinutes ?? null,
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
      !args.dryRun &&
      (deps.reportRunTelemetry ?? deps.syncUrlOverride === undefined)
    const triggerKind: VendorSyncRunTriggerKind = args.scheduled
      ? "scheduled"
      : args.command === "bootstrap"
        ? "bootstrap"
        : "manual"
    const runId = crypto.randomUUID()

    const { state } = loadOrInitState(paths)
    let deepCache = loadDeepCache(paths)
    let jinnahCache = loadJinnahPackagesCache(paths)
    const defaultCandidateVendors: RunnerVendorKey[] = Array.from(
      RUNNER_VENDOR_KEYS
    )
    const candidateVendors: RunnerVendorKey[] = args.vendor
      ? [args.vendor]
      : defaultCandidateVendors
    const disabledVendorSet = new Set<RunnerVendorKey>(
      config.disabledVendors ?? []
    )
    const enabledVendors: RunnerVendorKey[] = []
    for (const candidate of candidateVendors) {
      const disabledByConfig = disabledVendorSet.has(candidate)
      // Spec 0068 AC-4: fail-closed when live /config loaded and liveVendorConfigs[v]?.isActive !== true
      const disabledByLiveConfig = hasLiveConfig
        ? liveVendorConfigs[candidate]?.isActive !== true
        : liveVendorConfigs[candidate]?.isActive === false
      const unsupportedByMockTransport =
        !args.vendor &&
        !hasLiveConfig &&
        ((candidate === "travelnetwork" &&
          !transport.fetchTravelNetworkSummary) ||
          (candidate === "skypass" &&
            !transport.fetchSkypassTickets &&
            !transport.fetchSkypassUmrahCatalog &&
            !transport.fetchSkypassSummary) ||
          (candidate === "kpt" &&
            !transport.fetchKptSummary &&
            !transport.fetchKptCatalogRates) ||
          (candidate === "alhaider" && !transport.fetchAlhaiderSummary) ||
          (candidate === "alsaboor" && !transport.fetchAlsaboorSummary) ||
          (candidate === "mct" && !transport.fetchMctSummary) ||
          (candidate === "amaarshoaib" && !transport.fetchAmaarshoaibSummary))
      if (disabledByConfig || disabledByLiveConfig) {
        const disableSource = disabledByConfig
          ? "config.disabledVendors"
          : liveVendorConfigs[candidate] === undefined
            ? "liveConfig.missing(fail_closed)"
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
      if (unsupportedByMockTransport) {
        continue
      }
      enabledVendors.push(candidate)
    }

    if (enabledVendors.length === 0) {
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

    // Spec 0068 AC-4: Rotate scheduled vendor order via persisted roundRobinCursor so tail vendors never starve
    let selectedVendors: RunnerVendorKey[] = enabledVendors
    if (!args.vendor && enabledVendors.length > 1) {
      const cursorMod =
        ((state.roundRobinCursor % RUNNER_VENDOR_KEYS.length) +
          RUNNER_VENDOR_KEYS.length) %
        RUNNER_VENDOR_KEYS.length
      const rotatedCanonical: RunnerVendorKey[] = [
        ...RUNNER_VENDOR_KEYS.slice(cursorMod),
        ...RUNNER_VENDOR_KEYS.slice(0, cursorMod),
      ]
      const enabledSet = new Set(enabledVendors)
      selectedVendors = rotatedCanonical.filter((v) => enabledSet.has(v))
    }

    const cadenceMs =
      args.scheduled &&
      typeof liveSyncSettings?.cadenceMinutes === "number" &&
      Number.isFinite(liveSyncSettings.cadenceMinutes) &&
      liveSyncSettings.cadenceMinutes > 0
        ? liveSyncSettings.cadenceMinutes * 60_000
        : null

    const commissionPkr =
      deps.upskyCommissionDeductionPkr ??
      liveVendorConfigs.upsky?.commissionDeductionPkr ??
      DEFAULT_UPSKY_COMMISSION_DEDUCTION_PKR
    const jinnahCommissionPkr =
      deps.jinnahCommissionDeductionPkr ??
      liveVendorConfigs.jinnah?.commissionDeductionPkr ??
      DEFAULT_JINNAH_COMMISSION_DEDUCTION_PKR
    const travelNetworkCommissionPkr =
      deps.travelNetworkCommissionDeductionPkr ??
      liveVendorConfigs.travelnetwork?.commissionDeductionPkr
    const travelNetworkTicketUmrahCommissionPkr =
      deps.travelNetworkTicketUmrahCommissionDeductionPkr ??
      liveVendorConfigs.travelnetwork?.ticketUmrahCommissionDeductionPkr
    const travelNetworkTicketOtherCommissionPkr =
      deps.travelNetworkTicketOtherCommissionDeductionPkr ??
      liveVendorConfigs.travelnetwork?.ticketOtherCommissionDeductionPkr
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
      onHeartbeat()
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
          `Soft 34m scheduled deadline reached before starting ${vendor}; deferring remaining vendors to next cycle.`
        )
        break
      }

      // Honor transient_reload 4m deferral on scheduled runs
      const deferredUntilIso = state.vendors[vendor].deferredUntilIso
      if (args.scheduled && deferredUntilIso) {
        const deferredUntilMs = Date.parse(deferredUntilIso)
        if (Number.isFinite(deferredUntilMs) && deferredUntilMs > cycleNowMs) {
          logger.log(
            "info",
            "vendor.skipped_deferred",
            `Deferring ${vendor} until ${deferredUntilIso} (transient_reload backoff).`,
            { vendor, deferredUntilIso }
          )
          out(
            `[vendor:sync] ${vendor}: skipped (transient_reload deferred until ${deferredUntilIso})`
          )
          continue
        }
        state.vendors[vendor].deferredUntilIso = null
      }

      // Honor server syncSettings.cadenceMinutes on scheduled runs
      if (cadenceMs !== null && state.vendors[vendor].lastRunAtIso) {
        const lastRunMs = Date.parse(state.vendors[vendor].lastRunAtIso!)
        if (
          Number.isFinite(lastRunMs) &&
          cycleNowMs - lastRunMs < cadenceMs
        ) {
          logger.log(
            "info",
            "vendor.skipped_cadence",
            `Skipping ${vendor}: elapsed ${Math.round((cycleNowMs - lastRunMs) / 1000)}s < cadence ${Math.round(cadenceMs / 1000)}s.`,
            {
              vendor,
              lastRunAtIso: state.vendors[vendor].lastRunAtIso,
              cadenceMinutes: liveSyncSettings?.cadenceMinutes,
            }
          )
          out(
            `[vendor:sync] ${vendor}: skipped (cadence ${liveSyncSettings?.cadenceMinutes}m not elapsed)`
          )
          continue
        }
      }

      const vendorLiveCfg = liveVendorConfigs[vendor]
      const vendorAutoPublishPackages = hasLiveConfig
        ? (vendorLiveCfg?.autoPublishPackages ?? true)
        : config.autoPublish
      const vendorAutoPublishTickets = hasLiveConfig
        ? (vendorLiveCfg?.autoPublishTickets ?? true)
        : config.autoPublish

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
        onHeartbeat,
        autoPublishPackages: vendorAutoPublishPackages,
        autoPublishTickets: vendorAutoPublishTickets,
        fetchImpl: deps.fetchImpl,
        sleepFn,
        upskyCommissionDeductionPkr: commissionPkr,
        jinnahCommissionDeductionPkr: jinnahCommissionPkr,
        travelNetworkCommissionDeductionPkr: travelNetworkCommissionPkr,
        travelNetworkTicketUmrahCommissionDeductionPkr:
          travelNetworkTicketUmrahCommissionPkr,
        travelNetworkTicketOtherCommissionDeductionPkr:
          travelNetworkTicketOtherCommissionPkr,
        dropBreakerRatio,
        dropBreakerConfirmations,
        saerPhase2Only: false,
        jinnahPhase2Only: false,
      })

      // Update per-vendor run metadata and advance roundRobinCursor past this vendor
      if (!args.dryRun) {
        const vendorIdx = RUNNER_VENDOR_KEYS.indexOf(vendor)
        if (!args.vendor && vendorIdx >= 0) {
          state.roundRobinCursor = (vendorIdx + 1) % RUNNER_VENDOR_KEYS.length
        }
        if (res.outcome.status !== "skipped_cooldown") {
          state.vendors[vendor].lastRunAtIso = cycleDate.toISOString()
        }
        if (res.outcome.status === "synced") {
          state.vendors[vendor].deferredUntilIso = null
          state.vendors[vendor].lastFailureKind = res.outcome.discountCanaryDrifted
            ? "discount_canary"
            : null
        }
        persistState(paths, state, args.dryRun)
      }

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
        onHeartbeat()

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
            "Soft 34m scheduled deadline reached during bootstrap; pausing remaining waves."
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
            onHeartbeat,
            autoPublishPackages: hasLiveConfig
              ? (liveVendorConfigs.saer?.autoPublishPackages ?? true)
              : config.autoPublish,
            autoPublishTickets: hasLiveConfig
              ? (liveVendorConfigs.saer?.autoPublishTickets ?? true)
              : config.autoPublish,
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
            onHeartbeat,
            autoPublishPackages: hasLiveConfig
              ? (liveVendorConfigs.jinnah?.autoPublishPackages ?? true)
              : config.autoPublish,
            autoPublishTickets: hasLiveConfig
              ? (liveVendorConfigs.jinnah?.autoPublishTickets ?? true)
              : config.autoPublish,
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
    if (!args.dryRun) {
      state.lastRunSummary = {
        startedAtIso,
        finishedAtIso,
        mode: args.command,
        outcomes,
      }
      persistState(paths, state, args.dryRun)

      // Best-effort post-sync sitemap cache warm so Googlebot never hits a cold cache after hourly revalidation.
      const anyPostsSent = Object.values(outcomes).some(
        (o) => (o?.ingestion?.postsSent ?? 0) > 0
      )
      const isLiveRuntime =
        process.env.NODE_ENV !== "test" &&
        process.env.VITEST !== "true" &&
        !deps?.fetchImpl
      if (anyPostsSent && isLiveRuntime) {
        try {
          const origin = new URL(syncUrl).origin
          await fetch(`${origin}/sitemap.xml`, {
            method: "GET",
            headers: { "user-agent": "AlRamlahSyncCacheWarmer/1.0" },
            signal: AbortSignal.timeout(45_000),
          }).then((r) => r.text())
        } catch {
          // Non-fatal: cache warm failure must never fail a successful vendor sync cycle.
        }
      }
    }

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
