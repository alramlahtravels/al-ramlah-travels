import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { z } from "zod"
import { alRamlahVendorSyncPayloadV2Schema } from "../validations/vendor-sync"
import type {
  AlRamlahVendorSyncPayloadV2,
  RunnerVendorKey,
  UpskyTicketRotationCategory,
  VendorCooldownStatus,
} from "./types"

const SIXTY_MINUTES_MS = 60 * 60 * 1000
const DEFAULT_COOLDOWN_PROBE_TIMEOUT_MS = 1_500
const DEFAULT_RPC_TIMEOUT_MS = 300_000

export interface VendorMcpEndpointConfig {
  vendor: RunnerVendorKey
  label: string
  mcpDir: string
  mcpHomeDir: string
  port: number
  tokenFile: string
  cooldownFile: string
  tokenHeader: string
  healthName: string
  exportMethod: "exportAlramlah" | "export_alramlah"
  loginHint: string
}

export function resolveVendorMcpConfigs(options?: {
  homeDir?: string
}): Record<RunnerVendorKey, VendorMcpEndpointConfig> {
  const homeDir = options?.homeDir?.trim() || os.homedir()
  const upskyHome =
    process.env.UPSKY_MCP_HOME?.trim() || path.join(homeDir, ".upsky-mcp")
  const saerHome =
    process.env.SAER_MCP_HOME?.trim() || path.join(homeDir, ".saer-mcp")
  const tfcHome =
    process.env.TFC_MCP_HOME?.trim() || path.join(homeDir, ".tfctours-mcp")
  const jinnahHome =
    process.env.JINNAH_MCP_HOME?.trim() ||
    path.join(homeDir, ".jinnah-travels-mcp")
  const rahimiaHome =
    process.env.RAHIMIA_MCP_HOME?.trim() || path.join(homeDir, ".rahimia-mcp")

  return {
    upsky: {
      vendor: "upsky",
      label: "UpSky Group of Travels (upsky-mcp)",
      mcpDir: process.env.UPSKY_MCP_DIR?.trim() || "C:/dev/upsky-mcp",
      mcpHomeDir: upskyHome,
      port: Number.parseInt(process.env.UPSKY_MCP_PORT?.trim() || "8788", 10) || 8788,
      tokenFile: path.join(upskyHome, "token"),
      cooldownFile:
        process.env.UPSKY_MCP_COOLDOWN_FILE?.trim() ||
        path.join(upskyHome, "cooldown.json"),
      tokenHeader: "x-upsky-token",
      healthName: "upsky-mcp",
      exportMethod: "exportAlramlah",
      loginHint: "cd C:\\dev\\upsky-mcp && npm run login",
    },
    saer: {
      vendor: "saer",
      label: "SAER.PK (saer-mcp)",
      mcpDir: process.env.SAER_MCP_DIR?.trim() || "C:/dev/saer-mcp",
      mcpHomeDir: saerHome,
      port: Number.parseInt(process.env.SAER_MCP_PORT?.trim() || "8789", 10) || 8789,
      tokenFile: path.join(saerHome, "token"),
      cooldownFile:
        process.env.SAER_MCP_COOLDOWN_FILE?.trim() ||
        path.join(saerHome, "cooldown.json"),
      tokenHeader: "x-saer-token",
      healthName: "saer-mcp",
      exportMethod: "exportAlramlah",
      loginHint: "cd C:\\dev\\saer-mcp && npm run login",
    },
    tfc: {
      vendor: "tfc",
      label: "The Flight Centre (tfctours-mcp)",
      mcpDir:
        process.env.TFCTOURS_MCP_DIR?.trim() ||
        process.env.TFC_MCP_DIR?.trim() ||
        "C:/dev/tfctours-mcp",
      mcpHomeDir: tfcHome,
      port: Number.parseInt(process.env.TFC_MCP_PORT?.trim() || "8790", 10) || 8790,
      tokenFile: path.join(tfcHome, "token"),
      cooldownFile:
        process.env.TFC_MCP_COOLDOWN_FILE?.trim() ||
        path.join(tfcHome, "cooldown.json"),
      tokenHeader: "x-tfc-token",
      healthName: "tfctours-mcp",
      exportMethod: "exportAlramlah",
      loginHint: "cd C:\\dev\\tfctours-mcp && npm run login",
    },
    jinnah: {
      vendor: "jinnah",
      label: "Jinnah International Travel & Tours (jinnah-travels-mcp)",
      mcpDir: process.env.JINNAH_MCP_DIR?.trim() || "C:/dev/jinnah-travels-mcp",
      mcpHomeDir: jinnahHome,
      port:
        Number.parseInt(process.env.JINNAH_MCP_PORT?.trim() || "8791", 10) ||
        8791,
      tokenFile: path.join(jinnahHome, "token"),
      cooldownFile:
        process.env.JINNAH_MCP_COOLDOWN_FILE?.trim() ||
        path.join(jinnahHome, "cooldown.json"),
      tokenHeader: "x-jinnah-token",
      healthName: "jinnah-travels-mcp",
      exportMethod: "exportAlramlah",
      loginHint:
        "Public API (no login needed); check C:\\dev\\jinnah-travels-mcp && npm run cli -- status",
    },
    rahimia: {
      vendor: "rahimia",
      label: "Rahimia Group (rahimia-mcp)",
      mcpDir: process.env.RAHIMIA_MCP_DIR?.trim() || "C:/dev/rahimia-mcp",
      mcpHomeDir: rahimiaHome,
      port:
        Number.parseInt(process.env.RAHIMIA_MCP_PORT?.trim() || "8792", 10) ||
        8792,
      tokenFile: path.join(rahimiaHome, "token"),
      cooldownFile:
        process.env.RAHIMIA_MCP_COOLDOWN_FILE?.trim() ||
        path.join(rahimiaHome, "cooldown.json"),
      tokenHeader: "x-rahimia-token",
      healthName: "rahimia-mcp",
      exportMethod: "exportAlramlah",
      loginHint:
        "Configure ~/.rahimia-mcp/.env (RAHIMIA_USERNAME / RAHIMIA_PASSWORD)",
    },
  }
}

const genericCooldownFileSchema = z
  .object({
    cooldownUntilIso: z.string().optional(),
    untilIso: z.string().optional(),
    expiresAtIso: z.string().optional(),
    cooldownUntilMs: z.number().finite().optional(),
    untilMs: z.number().finite().optional(),
    reason: z.string().optional(),
    message: z.string().optional(),
    status: z.union([z.number(), z.string()]).optional(),
  })
  .passthrough()

export function readVendorCooldownFile(
  cooldownFilePath: string,
  nowMs: number = Date.now()
): VendorCooldownStatus {
  if (!fs.existsSync(cooldownFilePath)) {
    return {
      active: false,
      cooldownUntilIso: null,
      reason: null,
      source: null,
    }
  }

  try {
    const raw = JSON.parse(fs.readFileSync(cooldownFilePath, "utf8")) as unknown
    const parsed = genericCooldownFileSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        active: false,
        cooldownUntilIso: null,
        reason: null,
        source: null,
      }
    }
    const data = parsed.data
    const isoCandidate =
      data.cooldownUntilIso ?? data.untilIso ?? data.expiresAtIso ?? null
    const msCandidate =
      data.cooldownUntilMs ??
      data.untilMs ??
      (isoCandidate ? Date.parse(isoCandidate) : NaN)

    if (!Number.isFinite(msCandidate) || msCandidate <= nowMs) {
      return {
        active: false,
        cooldownUntilIso: null,
        reason: null,
        source: null,
      }
    }

    const effectiveIso =
      isoCandidate && Number.isFinite(Date.parse(isoCandidate))
        ? isoCandidate
        : new Date(msCandidate).toISOString()

    const statusSuffix =
      data.status !== undefined ? `[${String(data.status)}] ` : ""
    const reason =
      `${statusSuffix}${data.reason ?? data.message ?? "Anti-ban circuit breaker open"}`.trim()

    return {
      active: true,
      cooldownUntilIso: effectiveIso,
      reason,
      source: "mcp_file",
    }
  } catch {
    return {
      active: false,
      cooldownUntilIso: null,
      reason: null,
      source: null,
    }
  }
}

export class VendorCooldownRpcError extends Error {
  public readonly code = "COOLDOWN_ACTIVE"
  public readonly httpStatus: number
  public readonly status: number
  public readonly cooldownUntilIso: string
  public readonly reason: string

  constructor(params: {
    message: string
    httpStatus: number
    cooldownUntilIso: string
    reason?: string
  }) {
    super(params.message)
    this.name = "VendorCooldownRpcError"
    this.httpStatus = params.httpStatus
    this.status = params.httpStatus
    this.cooldownUntilIso = params.cooldownUntilIso
    this.reason = params.reason ?? params.message
  }
}

export function detectAntiBanOrChallengeError(err: unknown): {
  isAntiBan: boolean
  reason: string
  cooldownUntilIso: string | null
} {
  if (err instanceof VendorCooldownRpcError) {
    return {
      isAntiBan: true,
      reason: err.reason.slice(0, 400),
      cooldownUntilIso: err.cooldownUntilIso,
    }
  }

  const msg = err instanceof Error ? err.message : String(err)
  const errObj =
    err && typeof err === "object"
      ? (err as {
          status?: unknown
          httpStatus?: unknown
          cooldownUntilIso?: unknown
        })
      : null

  const rawStatus =
    typeof errObj?.status === "number"
      ? errObj.status
      : typeof errObj?.httpStatus === "number"
        ? errObj.httpStatus
        : undefined
  const rawCode =
    err && typeof err === "object" && "code" in err && typeof err.code === "string"
      ? err.code
      : ""
  const explicitCooldownIso =
    typeof errObj?.cooldownUntilIso === "string" &&
    Number.isFinite(Date.parse(errObj.cooldownUntilIso))
      ? errObj.cooldownUntilIso
      : null

  const httpStatusErrorPattern =
    /\b(?:HTTP(?:\/\d(?:\.\d)?)?\s+|status(?:code|\s+code)?[\s:=]+|(?:status|http|err(?:or)?)[\s_-]*code[\s:=]+)(?:429|403|500|502|503|504|52\d|530)\b|\b(?:403\s+forbidden|429\s+too\s+many\s+requests|500\s+internal\s+server\s+error|502\s+bad\s+gateway|503\s+service\s+unavailable|504\s+gateway\s+time[\s-]*out)\b/i

  const statusHit =
    rawStatus === 429 ||
    rawStatus === 403 ||
    rawStatus === 500 ||
    rawStatus === 502 ||
    rawStatus === 503 ||
    rawStatus === 504 ||
    (rawStatus !== undefined && rawStatus >= 520 && rawStatus <= 530) ||
    rawCode === "ECONNRESET" ||
    rawCode === "ETIMEDOUT" ||
    httpStatusErrorPattern.test(msg)

  const challengeHit =
    /\b(?:cooldown|circuit\s*breaker|rate[\s_-]*limit|too\s+many\s+requests|cloudflare|cf-ray|captcha|turnstile|recaptcha|hcaptcha|2fa|two[\s_-]*factor|authenticator|econnreset|etimedout|waf)\b/i.test(
      msg
    ) ||
    /(?:just\s+a\s+moment|_cf_chl_opt|cf-mitigated|challenge-platform)/i.test(
      msg
    )

  return {
    isAntiBan: statusHit || challengeHit,
    reason: msg.slice(0, 400),
    cooldownUntilIso: explicitCooldownIso,
  }
}

export function computeCooldownExpiryIso(
  nowMs: number = Date.now(),
  explicitCooldownIso?: string | null
): string {
  if (explicitCooldownIso && Number.isFinite(Date.parse(explicitCooldownIso))) {
    return explicitCooldownIso
  }
  return new Date(nowMs + SIXTY_MINUTES_MS).toISOString()
}

function unwrapExportPayload(raw: unknown): AlRamlahVendorSyncPayloadV2 {
  const candidate =
    raw && typeof raw === "object" && "payload" in raw
      ? (raw as { payload: unknown }).payload
      : raw
  return alRamlahVendorSyncPayloadV2Schema.parse(candidate)
}

export function filterPayloadDepartureDates(
  payload: AlRamlahVendorSyncPayloadV2,
  todayPkt: string
): AlRamlahVendorSyncPayloadV2 {
  return {
    ...payload,
    packages: payload.packages.filter((pkg) => {
      const dep = pkg.outboundFlight?.departureDate
      const ret = pkg.returnFlight?.departureDate
      if (todayPkt && dep && dep < todayPkt) return false
      if (dep && ret && ret < dep) return false
      return true
    }),
    tickets: payload.tickets.filter((ticket) => {
      const dep = ticket.outboundDate
      const ret = ticket.returnDate
      if (todayPkt && dep && dep < todayPkt) return false
      if (dep && ret && ret < dep) return false
      return true
    }),
  }
}

export interface JinnahPackagesPagination {
  page: number
  pageSize?: number
  totalPages: number | null
  paginationReliable?: boolean
  total?: number | null
  totalItems?: number | null
}

function extractJinnahPagination(
  raw: unknown,
  fallbackPage: number
): {
  page: number
  pageSize: number
  totalPages: number | null
  paginationReliable: boolean
  total: number | null
} {
  const rawObj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null
  const nestedPayload =
    rawObj && "payload" in rawObj && rawObj.payload && typeof rawObj.payload === "object"
      ? (rawObj.payload as Record<string, unknown>)
      : null
  const rawPagination =
    rawObj &&
    "pagination" in rawObj &&
    rawObj.pagination &&
    typeof rawObj.pagination === "object"
      ? (rawObj.pagination as Record<string, unknown>)
      : nestedPayload &&
          "pagination" in nestedPayload &&
          nestedPayload.pagination &&
          typeof nestedPayload.pagination === "object"
        ? (nestedPayload.pagination as Record<string, unknown>)
        : null

  const page =
    typeof rawPagination?.page === "number" &&
    Number.isFinite(rawPagination.page) &&
    rawPagination.page >= 1
      ? Math.round(rawPagination.page)
      : fallbackPage

  const pageSize =
    typeof rawPagination?.pageSize === "number" &&
    Number.isFinite(rawPagination.pageSize) &&
    rawPagination.pageSize >= 1
      ? Math.round(rawPagination.pageSize)
      : 60

  const rawTotal = rawPagination?.total ?? rawPagination?.totalItems
  const total =
    typeof rawTotal === "number" && Number.isFinite(rawTotal) && rawTotal >= 0
      ? Math.round(rawTotal)
      : null

  const rawTotalPages = rawPagination?.totalPages
  const hasValidTotalPages =
    typeof rawTotalPages === "number" &&
    Number.isFinite(rawTotalPages) &&
    rawTotalPages >= 1
  const totalPages = hasValidTotalPages ? Math.round(rawTotalPages) : null
  const paginationReliable =
    hasValidTotalPages && rawPagination?.paginationReliable !== false

  return {
    page,
    pageSize,
    totalPages,
    paginationReliable,
    total,
  }
}

export type SaerExportPayload = AlRamlahVendorSyncPayloadV2 & {
  failedFlightIds?: string[]
  expandedFlightIds?: string[]
  ticketsComplete?: boolean
}

function extractSaerExportMetadata(raw: unknown): {
  failedFlightIds?: string[]
  expandedFlightIds?: string[]
  ticketsComplete: boolean
} {
  const rawObj =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null
  const payloadObj =
    rawObj &&
    "payload" in rawObj &&
    rawObj.payload &&
    typeof rawObj.payload === "object"
      ? (rawObj.payload as Record<string, unknown>)
      : null

  const pickStringArray = (val: unknown): string[] | undefined => {
    if (!Array.isArray(val)) return undefined
    return val
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean)
  }

  const failedFlightIds =
    pickStringArray(rawObj?.failedFlightIds) ??
    pickStringArray(payloadObj?.failedFlightIds)
  const expandedFlightIds =
    pickStringArray(rawObj?.expandedFlightIds) ??
    pickStringArray(payloadObj?.expandedFlightIds)

  const ticketsComplete =
    rawObj?.ticketsComplete === false || payloadObj?.ticketsComplete === false
      ? false
      : true

  return {
    ...(failedFlightIds !== undefined ? { failedFlightIds } : {}),
    ...(expandedFlightIds !== undefined ? { expandedFlightIds } : {}),
    ticketsComplete,
  }
}

interface LocalCoreInstance {
  [method: string]: ((args: Record<string, unknown>) => Promise<unknown>) | undefined
}

type LocalCoreConstructor = new (port?: number) => LocalCoreInstance

export interface McpTransportOptions {
  homeDir?: string
  fetchImpl?: typeof fetch
  rpcTimeoutMs?: number
  localCoreLoader?: (mcpDir: string, port: number) => Promise<LocalCoreInstance>
}

async function defaultLocalCoreLoader(
  mcpDir: string,
  port: number
): Promise<LocalCoreInstance> {
  const coreJsPath = path.join(mcpDir, "dist", "core.js")
  if (!fs.existsSync(coreJsPath)) {
    throw new Error(
      `Built MCP core not found at ${coreJsPath}. Run "npm run build" in ${mcpDir}.`
    )
  }
  const mod = (await import(pathToFileURL(coreJsPath).href)) as {
    LocalCore?: LocalCoreConstructor
  }
  if (typeof mod.LocalCore !== "function") {
    throw new Error(`Invalid MCP core module at ${coreJsPath}: missing LocalCore.`)
  }
  return new mod.LocalCore(port)
}

async function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const safePromise = promise.then(
    (value) => value,
    (err: unknown) => {
      throw err
    }
  )
  safePromise.catch(() => undefined)
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        Object.assign(new Error(`${label} timed out after ${timeoutMs}ms`), {
          code: "ETIMEDOUT",
        })
      )
    }, timeoutMs)
  })
  try {
    return await Promise.race([safePromise, timeoutPromise])
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer)
    }
  }
}

export async function invokeMcpEndpoint(
  cfg: VendorMcpEndpointConfig,
  method: string,
  args: Record<string, unknown>,
  options?: McpTransportOptions
): Promise<unknown> {
  const fetchImpl = options?.fetchImpl ?? fetch
  const timeoutMs = options?.rpcTimeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
  const loader = options?.localCoreLoader ?? defaultLocalCoreLoader

  let coordinatorAlive = false
  try {
    const healthRes = await fetchImpl(
      `http://127.0.0.1:${cfg.port}/api/health`,
      { signal: AbortSignal.timeout(DEFAULT_COOLDOWN_PROBE_TIMEOUT_MS) }
    )
    if (healthRes.ok) {
      const healthBody = (await healthRes.json().catch(() => null)) as {
        name?: string
      } | null
      if (!healthBody?.name || healthBody.name === cfg.healthName) {
        coordinatorAlive = true
      }
    }
  } catch {
    coordinatorAlive = false
  }

  if (coordinatorAlive && fs.existsSync(cfg.tokenFile)) {
    const token = fs.readFileSync(cfg.tokenFile, "utf8").trim()
    if (token) {
      const rpcRes = await fetchImpl(
        `http://127.0.0.1:${cfg.port}/api/${method}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [cfg.tokenHeader]: token,
          },
          body: JSON.stringify(args),
          signal: AbortSignal.timeout(timeoutMs),
        }
      )
      const rawText = await rpcRes.text().catch(() => "")
      let rpcJson: Record<string, unknown> | null = null
      if (rawText.trim()) {
        try {
          const parsed = JSON.parse(rawText) as unknown
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            rpcJson = parsed as Record<string, unknown>
          }
        } catch {
          rpcJson = null
        }
      }

      if (!rpcRes.ok) {
        const errCode = typeof rpcJson?.code === "string" ? rpcJson.code : null
        const cooldownUntilIso =
          typeof rpcJson?.cooldownUntilIso === "string" &&
          Number.isFinite(Date.parse(rpcJson.cooldownUntilIso))
            ? rpcJson.cooldownUntilIso
            : null
        const httpStatus =
          typeof rpcJson?.httpStatus === "number" &&
          Number.isFinite(rpcJson.httpStatus)
            ? rpcJson.httpStatus
            : rpcRes.status
        const rawErrMsg =
          typeof rpcJson?.error === "string" && rpcJson.error.trim()
            ? rpcJson.error.trim()
            : rawText.trim() ||
              `${cfg.vendor} coordinator error calling /api/${method}`
        const prefixedMsg = /^HTTP\s+\d{3}\b/i.test(rawErrMsg)
          ? rawErrMsg
          : `HTTP ${rpcRes.status}: ${rawErrMsg}`

        if (errCode === "COOLDOWN_ACTIVE" && cooldownUntilIso) {
          throw new VendorCooldownRpcError({
            message: prefixedMsg,
            httpStatus,
            cooldownUntilIso,
            reason:
              typeof rpcJson?.reason === "string" && rpcJson.reason.trim()
                ? rpcJson.reason
                : prefixedMsg,
          })
        }

        throw Object.assign(new Error(prefixedMsg), {
          status: rpcRes.status,
          httpStatus,
        })
      }
      return rpcJson
    }
  }

  const deadlineMs = Date.now() + timeoutMs
  const core = await raceWithTimeout(
    loader(cfg.mcpDir, cfg.port),
    Math.max(1, deadlineMs - Date.now()),
    `MCP LocalCore load for ${cfg.vendor}`
  )
  const fn = core[method]
  if (typeof fn !== "function") {
    throw new Error(`MCP LocalCore in ${cfg.mcpDir} does not expose "${method}".`)
  }
  return raceWithTimeout(
    Promise.resolve().then(() => fn.call(core, args)),
    Math.max(1, deadlineMs - Date.now()),
    `MCP LocalCore ${cfg.vendor}.${method}`
  )
}

export interface JinnahPackagesPageResult {
  payload: AlRamlahVendorSyncPayloadV2
  pagination: JinnahPackagesPagination
}

export interface VendorMcpTransport {
  getEndpointConfig: (vendor: RunnerVendorKey) => VendorMcpEndpointConfig
  readCooldown: (vendor: RunnerVendorKey, nowMs?: number) => VendorCooldownStatus
  fetchSaerSummary: (todayPkt: string) => Promise<SaerExportPayload>
  fetchSaerDeepFlights: (
    flightIds: readonly string[],
    todayPkt: string
  ) => Promise<SaerExportPayload>
  fetchUpskySummary: (
    todayPkt: string,
    commissionPerPersonPkr: number
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchUpskyCategoryTickets: (
    category: UpskyTicketRotationCategory,
    todayPkt: string
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchUpskyHotelRates: (
    todayPkt: string,
    commissionPerPersonPkr: number
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchTfcSummary: (todayPkt: string) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchTfcCalculatorCatalog: () => Promise<AlRamlahVendorSyncPayloadV2>
  fetchJinnahGroupsSnapshot: (
    todayPkt: string,
    commissionDeductionPkr?: number
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchJinnahPackagesPage: (
    page: number,
    todayPkt: string,
    commissionDeductionPkr?: number
  ) => Promise<JinnahPackagesPageResult>
  fetchRahimiaSummary: (
    todayPkt?: string
  ) => Promise<AlRamlahVendorSyncPayloadV2>
}

export function createMcpTransport(
  options?: McpTransportOptions
): VendorMcpTransport {
  const configs = resolveVendorMcpConfigs({ homeDir: options?.homeDir })

  return {
    getEndpointConfig(vendor) {
      return configs[vendor]
    },

    readCooldown(vendor, nowMs = Date.now()) {
      return readVendorCooldownFile(configs[vendor].cooldownFile, nowMs)
    },

    async fetchSaerSummary(todayPkt) {
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportAlramlah",
        {
          includePackages: true,
          includeTickets: true,
          expandAllRows: false,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: true,
          departureDateFrom: todayPkt,
          limit: 0,
          refresh: true,
          ticketFilters: {
            departureDateFrom: todayPkt,
            limit: 0,
            refresh: true,
          },
        },
        options
      )
      const payload = filterPayloadDepartureDates(
        unwrapExportPayload(raw),
        todayPkt
      )
      const meta = extractSaerExportMetadata(raw)
      return {
        ...payload,
        ...meta,
      }
    },

    async fetchSaerDeepFlights(flightIds, todayPkt) {
      const bounded = Array.from(new Set(flightIds.map((f) => f.trim()).filter(Boolean))).slice(
        0,
        15
      )
      if (bounded.length === 0) {
        return {
          ...alRamlahVendorSyncPayloadV2Schema.parse({
            schemaVersion: "al-ramlah-vendor-sync/v2",
            vendor: "saer",
            exportedAtIso: new Date().toISOString(),
            packages: [],
            tickets: [],
          }),
          failedFlightIds: [],
          expandedFlightIds: [],
          ticketsComplete: true,
        }
      }
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportAlramlah",
        {
          flightIds: bounded,
          includePackages: true,
          includeTickets: false,
          expandAllRows: true,
          maxFlightsToExpand: bounded.length,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: false,
          departureDateFrom: todayPkt,
          limit: 0,
          refresh: true,
        },
        options
      )
      const payload = filterPayloadDepartureDates(
        unwrapExportPayload(raw),
        todayPkt
      )
      const meta = extractSaerExportMetadata(raw)
      return {
        ...payload,
        failedFlightIds: meta.failedFlightIds ?? [],
        ...(meta.expandedFlightIds !== undefined
          ? { expandedFlightIds: meta.expandedFlightIds }
          : {}),
        ticketsComplete: meta.ticketsComplete,
      }
    },

    async fetchUpskySummary(todayPkt, commissionPerPersonPkr) {
      // Split packages and master tickets into 2 sequential local coordinator RPC calls
      // (identical 2 paced upsky.pk page loads) so neither call hits Node's 300s RPC timeout.
      const pkgRaw = await invokeMcpEndpoint(
        configs.upsky,
        "exportAlramlah",
        {
          includePackages: true,
          includeTickets: false,
          tab: "both",
          includeIncompleteStays: false,
          includeCallNow: false,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: true,
          includeHotelRates: false,
          departureDateFrom: todayPkt,
          limit: 0,
          commissionPerPersonPkr,
          refresh: true,
        },
        options
      )
      const pkgPayload = unwrapExportPayload(pkgRaw)

      const tktRaw = await invokeMcpEndpoint(
        configs.upsky,
        "exportAlramlah",
        {
          includePackages: false,
          includeTickets: true,
          ticketCategory: "all",
          includeIncompleteStays: false,
          includeCallNow: false,
          includeCalculatorCatalog: false,
          includeHotelRates: false,
          departureDateFrom: todayPkt,
          ticketLimit: 0,
          commissionPerPersonPkr,
          refresh: true,
        },
        options
      )
      const tktPayload = unwrapExportPayload(tktRaw)

      return filterPayloadDepartureDates(
        {
          ...pkgPayload,
          exportedAtIso: tktPayload.exportedAtIso || pkgPayload.exportedAtIso,
          tickets: tktPayload.tickets ?? [],
        },
        todayPkt
      )
    },

    async fetchUpskyCategoryTickets(category, todayPkt) {
      const raw = await invokeMcpEndpoint(
        configs.upsky,
        "exportAlramlah",
        {
          includePackages: false,
          includeTickets: true,
          ticketCategory: category,
          includeCallNow: false,
          includeCalculatorCatalog: false,
          includeHotelRates: false,
          departureDateFrom: todayPkt,
          ticketLimit: 0,
          refresh: true,
        },
        options
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchUpskyHotelRates(todayPkt, commissionPerPersonPkr) {
      const raw = await invokeMcpEndpoint(
        configs.upsky,
        "exportAlramlah",
        {
          includePackages: false,
          includeTickets: false,
          includeCalculatorCatalog: true,
          includeHotelRates: true,
          departureDateFrom: todayPkt,
          commissionPerPersonPkr,
          refresh: true,
        },
        options
      )
      return unwrapExportPayload(raw)
    },

    async fetchTfcSummary(todayPkt) {
      const raw = await invokeMcpEndpoint(
        configs.tfc,
        configs.tfc.exportMethod,
        {
          includePackages: true,
          includeTickets: true,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: false,
          ticketCategory: "ALL",
          ticketDateFrom: todayPkt,
          ticketLimit: 0,
          refresh: true,
        },
        options
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchTfcCalculatorCatalog() {
      const raw = await invokeMcpEndpoint(
        configs.tfc,
        configs.tfc.exportMethod,
        {
          includePackages: false,
          includeTickets: false,
          includeCalculatorCatalog: true,
          refresh: true,
        },
        options
      )
      return unwrapExportPayload(raw)
    },

    async fetchJinnahGroupsSnapshot(todayPkt, commissionDeductionPkr) {
      const raw = await invokeMcpEndpoint(
        configs.jinnah,
        "exportAlramlah",
        {
          syncMode: "groups_snapshot",
          groupByFlightMatrix: true,
          includeCalculatorCatalog: true,
          ...(commissionDeductionPkr !== undefined
            ? { commissionDeductionPkr }
            : {}),
          refresh: true,
        },
        options
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchJinnahPackagesPage(page, todayPkt, commissionDeductionPkr) {
      const safePage = Math.max(1, Math.round(page))
      const raw = await invokeMcpEndpoint(
        configs.jinnah,
        "exportAlramlah",
        {
          syncMode: "packages_page",
          page: safePage,
          pageSize: 60,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: false,
          ...(commissionDeductionPkr !== undefined
            ? { commissionDeductionPkr }
            : {}),
          refresh: true,
        },
        options
      )
      const payload = filterPayloadDepartureDates(
        unwrapExportPayload(raw),
        todayPkt
      )
      const pagination = extractJinnahPagination(raw, safePage)
      return { payload, pagination }
    },

    async fetchRahimiaSummary(todayPkt = "") {
      const raw = await invokeMcpEndpoint(
        configs.rahimia,
        configs.rahimia.exportMethod,
        {
          includePackages: true,
          includeTickets: true,
          groupByFlightMatrix: true,
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          limit: 0,
          refresh: true,
        },
        options
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },
  }
}
