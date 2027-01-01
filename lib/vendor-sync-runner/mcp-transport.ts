import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { z } from "zod"
import {
  VENDOR_BY_RUNNER_KEY,
  VENDOR_REGISTRY,
} from "../domain/vendor-registry"
import {
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncPayloadV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  vendorSyncEnvelopeSchema,
} from "../validations/vendor-sync"
import type {
  AlRamlahVendorSyncPackageV2,
  AlRamlahVendorSyncPayloadV2,
  AlRamlahVendorSyncTicketV2,
  RunnerVendorKey,
  UpskyTicketRotationCategory,
  VendorCooldownStatus,
  VendorFailureKind,
} from "./types"

const SIXTY_MINUTES_MS = 60 * 60 * 1000
const TRANSIENT_RELOAD_DEFER_MS = 4 * 60 * 1000
const RETRY_AFTER_BUFFER_SECONDS = 120
const DEFAULT_COOLDOWN_PROBE_TIMEOUT_MS = 1_500
const DEFAULT_RPC_TIMEOUT_MS = 300_000
export const MAX_SAER_DEEP_FLIGHTS_PER_RPC = 10
export const MAX_SKYPASS_PROBE_DETAILS_PER_RPC = 8

// Spec 0081 (D-12): All vendor MCP coordinators run 100% Zero-Chrome Pure-HTTP.
const CDP_BACKED_RUNNER_VENDORS = new Set<RunnerVendorKey>()

export interface VendorMcpEndpointConfig {
  vendor: RunnerVendorKey
  label: string
  host: string
  mcpDir: string
  mcpHomeDir: string
  port: number
  tokenFile: string
  cooldownFile: string
  tokenHeader: string
  healthName: string
  exportMethod: "exportAlramlah" | "export_alramlah"
  usesCdp: boolean
  loginHint: string
}

function firstEnv(
  env: NodeJS.ProcessEnv,
  keys: readonly string[]
): string | undefined {
  for (const key of keys) {
    const val = env[key]?.trim()
    if (val) return val
  }
  return undefined
}

const VENDOR_ENV_KEYS: Record<
  RunnerVendorKey,
  {
    dir: readonly string[]
    home: readonly string[]
    host: readonly string[]
    port: readonly string[]
    cooldown: readonly string[]
    loginHint: (mcpDir: string, mcpHome: string) => string
  }
> = {
  upsky: {
    dir: ["UPSKY_MCP_DIR"],
    home: ["UPSKY_MCP_HOME"],
    host: ["UPSKY_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["UPSKY_MCP_PORT"],
    cooldown: ["UPSKY_MCP_COOLDOWN_FILE"],
    loginHint: (dir) => `cd ${dir} && npm run login`,
  },
  travelnetwork: {
    dir: ["TRAVELNETWORK_MCP_DIR", "TVN_MCP_DIR"],
    home: ["TRAVELNETWORK_MCP_HOME", "TVN_MCP_HOME"],
    host: ["TRAVELNETWORK_MCP_HOST", "TVN_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["TRAVELNETWORK_MCP_PORT", "TVN_MCP_PORT"],
    cooldown: [
      "TRAVELNETWORK_MCP_COOLDOWN_FILE",
      "TVN_MCP_COOLDOWN_FILE",
    ],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, "config.json")} or ${path.join(home, ".env")} (TRAVELNETWORK_EMAIL / TRAVELNETWORK_PASSWORD)`,
  },
  rahimia: {
    dir: ["RAHIMIA_MCP_DIR"],
    home: ["RAHIMIA_MCP_HOME"],
    host: ["RAHIMIA_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["RAHIMIA_MCP_PORT"],
    cooldown: ["RAHIMIA_MCP_COOLDOWN_FILE"],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, ".env")} (RAHIMIA_USERNAME / RAHIMIA_PASSWORD)`,
  },
  skypass: {
    dir: ["SKYPASS_MCP_DIR"],
    home: ["SKYPASS_MCP_HOME"],
    host: ["SKYPASS_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["SKYPASS_MCP_PORT"],
    cooldown: ["SKYPASS_MCP_COOLDOWN_FILE"],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, ".env")} (SKYPASS_EMAIL / SKYPASS_PASSWORD)`,
  },
  kpt: {
    dir: ["KPTTRAVELS_MCP_DIR", "KPT_MCP_DIR"],
    home: ["KPTTRAVELS_MCP_HOME", "KPT_MCP_HOME"],
    host: ["KPTTRAVELS_MCP_HOST", "KPT_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["KPTTRAVELS_MCP_PORT", "KPT_MCP_PORT"],
    cooldown: ["KPTTRAVELS_MCP_COOLDOWN_FILE", "KPT_MCP_COOLDOWN_FILE"],
    loginHint: (dir, home) =>
      `Configure ${path.join(home, ".env")} (KPT_EMAIL / KPT_PASSWORD + optional KPT_TOTP_SECRET) or run: cd ${dir} && npm run login (24h trusted-device 2FA)`,
  },
  jinnah: {
    dir: ["JINNAH_MCP_DIR"],
    home: ["JINNAH_MCP_HOME"],
    host: ["JINNAH_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["JINNAH_MCP_PORT"],
    cooldown: ["JINNAH_MCP_COOLDOWN_FILE"],
    loginHint: (dir) =>
      `Public API (no login needed); check ${dir} && npm run cli -- status`,
  },
  alhaider: {
    dir: ["ALHAIDER_MCP_DIR"],
    home: ["ALHAIDER_MCP_HOME"],
    host: ["ALHAIDER_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["ALHAIDER_MCP_PORT"],
    cooldown: ["ALHAIDER_MCP_COOLDOWN_FILE"],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, ".env")} (ALHAIDER_API_TOKEN / credentials)`,
  },
  alsaboor: {
    dir: ["ALSABOOR_MCP_DIR"],
    home: ["ALSABOOR_MCP_HOME"],
    host: ["ALSABOOR_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["ALSABOOR_MCP_PORT"],
    cooldown: ["ALSABOOR_MCP_COOLDOWN_FILE"],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, ".env")} (ALSABOOR_EMAIL / ALSABOOR_PASSWORD)`,
  },
  mct: {
    dir: ["MCT_MCP_DIR"],
    home: ["MCT_MCP_HOME"],
    host: ["MCT_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["MCT_MCP_PORT"],
    cooldown: ["MCT_MCP_COOLDOWN_FILE"],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, ".env")} (MCT_EMAIL / MCT_PASSWORD)`,
  },
  amaarshoaib: {
    dir: ["AMAARSHOAIB_MCP_DIR"],
    home: ["AMAARSHOAIB_MCP_HOME"],
    host: ["AMAARSHOAIB_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["AMAARSHOAIB_MCP_PORT"],
    cooldown: ["AMAARSHOAIB_MCP_COOLDOWN_FILE"],
    loginHint: (_dir, home) =>
      `Configure ${path.join(home, ".env")} (AMAARSHOAIB_EMAIL / AMAARSHOAIB_PASSWORD)`,
  },
  saer: {
    dir: ["SAER_MCP_DIR"],
    home: ["SAER_MCP_HOME"],
    host: ["SAER_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["SAER_MCP_PORT"],
    cooldown: ["SAER_MCP_COOLDOWN_FILE"],
    loginHint: (dir, home) =>
      `Configure ${path.join(home, ".env")} (SAER_EMAIL / SAER_PASSWORD) or run: cd ${dir} && npm run login (optional 2FA)`,
  },
  tfc: {
    dir: ["TFCTOURS_MCP_DIR", "TFC_MCP_DIR"],
    home: ["TFCTOURS_MCP_HOME", "TFC_MCP_HOME"],
    host: ["TFCTOURS_MCP_HOST", "TFC_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    port: ["TFCTOURS_MCP_PORT", "TFC_MCP_PORT"],
    cooldown: ["TFCTOURS_MCP_COOLDOWN_FILE", "TFC_MCP_COOLDOWN_FILE"],
    loginHint: (dir) => `cd ${dir} && npm run login`,
  },
}

export function resolveVendorMcpConfigs(options?: {
  homeDir?: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
}): Record<RunnerVendorKey, VendorMcpEndpointConfig> {
  const env = options?.env ?? process.env
  const platform = options?.platform ?? process.platform
  const homeDir = options?.homeDir?.trim() || os.homedir()
  const defaultMcpRoot =
    env.ALRAMLAH_MCP_ROOT?.trim() ||
    (platform === "win32" ? "C:/dev" : path.join(homeDir, "mcp"))

  const out = {} as Record<RunnerVendorKey, VendorMcpEndpointConfig>
  for (const entry of VENDOR_REGISTRY) {
    const vendor = entry.runnerKey
    const envKeys = VENDOR_ENV_KEYS[vendor]
    const mcpHomeDir =
      firstEnv(env, envKeys.home) || path.join(homeDir, entry.mcpHomeDirName)
    const mcpDir =
      firstEnv(env, envKeys.dir) ||
      (defaultMcpRoot === "C:/dev"
        ? `C:/dev/${entry.mcpDirName}`
        : path.join(defaultMcpRoot, entry.mcpDirName))
    const rawPort = firstEnv(env, envKeys.port)
    const parsedPort = rawPort ? Number.parseInt(rawPort, 10) : NaN
    const port =
      Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
        ? parsedPort
        : entry.defaultPort
    const host = firstEnv(env, envKeys.host) || "127.0.0.1"
    const cooldownFile =
      firstEnv(env, envKeys.cooldown) || path.join(mcpHomeDir, "cooldown.json")

    out[vendor] = {
      vendor,
      label: `${entry.name} (${entry.mcpDirName})`,
      host,
      mcpDir,
      mcpHomeDir,
      port,
      tokenFile: path.join(mcpHomeDir, "token"),
      cooldownFile,
      tokenHeader: entry.tokenHeader,
      healthName: entry.healthName,
      exportMethod: entry.exportMethod,
      usesCdp: CDP_BACKED_RUNNER_VENDORS.has(vendor),
      loginHint: envKeys.loginHint(mcpDir, mcpHomeDir),
    }
  }
  return out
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
  public readonly failureKind?: string

  constructor(params: {
    message: string
    httpStatus: number
    cooldownUntilIso: string
    reason?: string
    failureKind?: string
  }) {
    super(params.message)
    this.name = "VendorCooldownRpcError"
    this.httpStatus = params.httpStatus
    this.status = params.httpStatus
    this.cooldownUntilIso = params.cooldownUntilIso
    this.reason = params.reason ?? params.message
    if (params.failureKind) {
      this.failureKind = params.failureKind
    }
  }
}

export interface ClassifiedVendorFailure {
  failureKind: VendorFailureKind | null
  status: "cooldown" | "failed" | "partial"
  cooldownUntilIso: string | null
  deferredUntilIso: string | null
  httpStatus: number | null
  reason: string
  shouldSetCooldown: boolean
}

export function parseRetryAfterSeconds(
  rawHeader: string | null | undefined,
  nowMs: number = Date.now()
): number | null {
  if (!rawHeader) return null
  const trimmed = rawHeader.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10)
    return Number.isFinite(secs) && secs >= 0 ? secs : null
  }
  const dateMs = Date.parse(trimmed)
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - nowMs) / 1000))
  }
  return null
}

function getPktMinuteOfHour(nowMs: number): number {
  const pktEpochMinutes = Math.floor((nowMs + 5 * 3600_000) / 60_000)
  return ((pktEpochMinutes % 60) + 60) % 60
}

export function computeCooldownExpiryIso(
  nowMs: number = Date.now(),
  explicitCooldownIso?: string | null,
  retryAfterSeconds?: number | null
): string {
  const minCooldownMs =
    typeof retryAfterSeconds === "number" &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
      ? Math.max(3600, Math.ceil(retryAfterSeconds) + RETRY_AFTER_BUFFER_SECONDS) *
        1000
      : SIXTY_MINUTES_MS
  const computedMs = nowMs + minCooldownMs
  if (explicitCooldownIso && Number.isFinite(Date.parse(explicitCooldownIso))) {
    const explicitMs = Date.parse(explicitCooldownIso)
    if (retryAfterSeconds && retryAfterSeconds > 0) {
      return new Date(Math.max(computedMs, explicitMs)).toISOString()
    }
    return explicitCooldownIso
  }
  return new Date(computedMs).toISOString()
}

export function classifyVendorError(
  err: unknown,
  context?: {
    vendor?: RunnerVendorKey
    nowMs?: number
  }
): ClassifiedVendorFailure {
  const nowMs = context?.nowMs ?? Date.now()
  const vendor = context?.vendor
  const msg = err instanceof Error ? err.message : String(err)
  const reason = msg.slice(0, 400)

  const errObj =
    err && typeof err === "object"
      ? (err as {
          name?: unknown
          code?: unknown
          failureKind?: unknown
          status?: unknown
          httpStatus?: unknown
          cooldownUntilIso?: unknown
          deferredUntilIso?: unknown
          retryAfterSeconds?: unknown
          isLocalTimeout?: unknown
          postsSent?: unknown
        })
      : null

  const rawStatus =
    typeof errObj?.status === "number"
      ? errObj.status
      : typeof errObj?.httpStatus === "number"
        ? errObj.httpStatus
        : null
  const rawCode = typeof errObj?.code === "string" ? errObj.code : ""
  const rawFailureKind =
    typeof errObj?.failureKind === "string" ? errObj.failureKind.trim() : ""
  const errName =
    err instanceof Error
      ? err.name
      : typeof errObj?.name === "string"
        ? errObj.name
        : ""
  const explicitCooldownIso =
    typeof errObj?.cooldownUntilIso === "string" &&
    Number.isFinite(Date.parse(errObj.cooldownUntilIso))
      ? errObj.cooldownUntilIso
      : null
  const explicitDeferredIso =
    typeof errObj?.deferredUntilIso === "string" &&
    Number.isFinite(Date.parse(errObj.deferredUntilIso))
      ? errObj.deferredUntilIso
      : null
  const msgRetryAfterMatch = /retry[\s_-]*after[\s:=]+(\d+)/i.exec(msg)
  const retryAfterSeconds =
    typeof errObj?.retryAfterSeconds === "number" &&
    Number.isFinite(errObj.retryAfterSeconds)
      ? errObj.retryAfterSeconds
      : msgRetryAfterMatch?.[1]
        ? Number.parseInt(msgRetryAfterMatch[1], 10)
        : null

  // 0. Partial chunk failure from delta ingestor
  if (errName === "DeltaIngestionError") {
    const postsSent =
      typeof errObj?.postsSent === "number" && Number.isFinite(errObj.postsSent)
        ? errObj.postsSent
        : 0
    return {
      failureKind: "partial_chunk_failure",
      status: postsSent > 0 ? "partial" : "failed",
      cooldownUntilIso: null,
      deferredUntilIso: null,
      httpStatus: rawStatus,
      reason,
      shouldSetCooldown: false,
    }
  }

  // 1. Coordinator-reported active cooldown
  if (err instanceof VendorCooldownRpcError) {
    const isTotp =
      err.failureKind === "totp_required" ||
      /\b(?:totp|2fa|two[\s_-]*factor|authenticator|clock\s*skew|otp)\b/i.test(
        err.reason
      )
    return {
      failureKind: isTotp ? "totp_required" : "waf_cooldown",
      status: "cooldown",
      cooldownUntilIso: err.cooldownUntilIso,
      deferredUntilIso: null,
      httpStatus: err.httpStatus,
      reason: err.reason.slice(0, 400),
      shouldSetCooldown: true,
    }
  }

  // 2. Local RPC / Abort / client timeout -> rpc_timeout (NEVER triggers false 60m WAF ban)
  const isUpstreamGatewayTimeout =
    rawStatus === 504 || /\b504\b|\bgateway\s+time[\s-]*out\b/i.test(msg)
  const isLocalTimeout =
    errObj?.isLocalTimeout === true ||
    errName === "TimeoutError" ||
    errName === "AbortError" ||
    rawCode === "ABORT_ERR" ||
    (!isUpstreamGatewayTimeout &&
      (rawCode === "ETIMEDOUT" ||
        /\b(?:timed\s*out|timeout\s+after|deadline\s+exceeded|aborted\s+due\s+to\s+timeout)\b/i.test(
          msg
        )))
  if (isLocalTimeout) {
    return {
      failureKind: "rpc_timeout",
      status: "failed",
      cooldownUntilIso: null,
      deferredUntilIso: null,
      httpStatus: rawStatus,
      reason,
      shouldSetCooldown: false,
    }
  }

  // 3. 2FA / TOTP / clock skew -> totp_required (60m cooldown + operator alert)
  if (
    rawFailureKind === "totp_required" ||
    rawCode === "TOTP_REQUIRED" ||
    /\b(?:totp_required|totp|2fa|two[\s_-]*factor|authenticator|trusted[\s_-]*device|clock\s*skew|otp\s+required)\b/i.test(
      msg
    )
  ) {
    return {
      failureKind: "totp_required",
      status: "cooldown",
      cooldownUntilIso: computeCooldownExpiryIso(nowMs, explicitCooldownIso),
      deferredUntilIso: null,
      httpStatus: rawStatus,
      reason,
      shouldSetCooldown: true,
    }
  }

  // 4. Auth expiry (401 or portal login redirect) -> auth_expired (0 retries, NO 60m WAF ban)
  const isAuthExpired =
    rawStatus === 401 ||
    rawFailureKind === "auth_expired" ||
    rawCode === "AUTH_EXPIRED" ||
    /\b(?:HTTP(?:\/\d(?:\.\d)?)?\s+401|401\s+unauthorized|auth_expired|session\s+expired|token\s+expired|not\s+authenticated|login\s+required|re-?login\s+required)\b/i.test(
      msg
    ) ||
    /(?:\/agent-login\.php|LoginVerify\.aspx|redirect(?:ed)?\s+to\s+[^\s]*\/login\b|\/login\b)/i.test(
      msg
    )
  if (isAuthExpired) {
    return {
      failureKind: "auth_expired",
      status: "failed",
      cooldownUntilIso: null,
      deferredUntilIso: null,
      httpStatus: rawStatus ?? 401,
      reason,
      shouldSetCooldown: false,
    }
  }

  // 5. Structured TRANSIENT_RELOAD (502) or SAER hourly :59..:03 502 reload window -> transient_reload (4m deferral, NO 60m WAF ban)
  const pktMinute = getPktMinuteOfHour(nowMs)
  const inSaerReloadWindow = pktMinute === 59 || pktMinute <= 3
  const isBadGatewayOrReset =
    rawStatus === 502 ||
    rawCode === "ECONNRESET" ||
    /\b(?:HTTP(?:\/\d(?:\.\d)?)?\s+502|502\s+bad\s+gateway)\b/i.test(msg)
  const isStructuredTransientReload =
    rawCode === "TRANSIENT_RELOAD" || rawFailureKind === "transient_reload"
  if (
    isStructuredTransientReload ||
    (vendor === "saer" && inSaerReloadWindow && isBadGatewayOrReset)
  ) {
    return {
      failureKind: "transient_reload",
      status: "partial",
      cooldownUntilIso: null,
      deferredUntilIso:
        explicitDeferredIso ??
        new Date(nowMs + TRANSIENT_RELOAD_DEFER_MS).toISOString(),
      httpStatus: rawStatus ?? 502,
      reason,
      shouldSetCooldown: false,
    }
  }

  // 6. WAF / Cloudflare / Sucuri / 403 / 429 / 5xx -> waf_cooldown honoring Retry-After + 120s
  const httpStatusErrorPattern =
    /\b(?:HTTP(?:\/\d(?:\.\d)?)?\s+|status(?:code|\s+code)?[\s:=]+|(?:status|http|err(?:or)?)[\s_-]*code[\s:=]+)(?:429|403|500|502|503|504|52\d|530)\b|\b(?:403\s+forbidden|429\s+too\s+many\s+requests|500\s+internal\s+server\s+error|502\s+bad\s+gateway|503\s+service\s+unavailable|504\s+gateway\s+time[\s-]*out)\b/i
  const statusHit =
    rawStatus === 429 ||
    rawStatus === 403 ||
    rawStatus === 500 ||
    rawStatus === 502 ||
    rawStatus === 503 ||
    rawStatus === 504 ||
    (rawStatus !== null && rawStatus >= 520 && rawStatus <= 530) ||
    rawCode === "ECONNRESET" ||
    httpStatusErrorPattern.test(msg)

  const challengeHit =
    /\b(?:cooldown|circuit\s*breaker|rate[\s_-]*limit|too\s+many\s+requests|cloudflare|cf-ray|sucuri|captcha|turnstile|recaptcha|hcaptcha|econnreset|waf)\b/i.test(
      msg
    ) ||
    /(?:just\s+a\s+moment|_cf_chl_opt|cf-mitigated|challenge-platform|access\s+denied\s*[-—]\s*sucuri|cloudproxy)/i.test(
      msg
    )

  if (statusHit || challengeHit) {
    return {
      failureKind: "waf_cooldown",
      status: "cooldown",
      cooldownUntilIso: computeCooldownExpiryIso(
        nowMs,
        explicitCooldownIso,
        retryAfterSeconds
      ),
      deferredUntilIso: null,
      httpStatus: rawStatus,
      reason,
      shouldSetCooldown: true,
    }
  }

  return {
    failureKind: null,
    status: "failed",
    cooldownUntilIso: null,
    deferredUntilIso: null,
    httpStatus: rawStatus,
    reason,
    shouldSetCooldown: false,
  }
}

export function detectAntiBanOrChallengeError(
  err: unknown,
  options?: { vendor?: RunnerVendorKey; nowMs?: number }
): {
  isAntiBan: boolean
  reason: string
  cooldownUntilIso: string | null
  failureKind?: VendorFailureKind | null
} {
  const classified = classifyVendorError(err, options)
  const isAntiBan =
    classified.shouldSetCooldown &&
    (classified.failureKind === "waf_cooldown" ||
      classified.failureKind === "totp_required")
  return {
    isAntiBan,
    reason: classified.reason,
    cooldownUntilIso: classified.cooldownUntilIso,
    failureKind: classified.failureKind,
  }
}

/**
 * Envelope-first unwrapping (`Spec 0068`, `BUG-2`):
 * Validates the v2 / v2.1 envelope with `vendorSyncEnvelopeSchema` while parsing
 * individual packages & tickets with `safeParse` so a single malformed upstream
 * row passes through to server-side per-row quarantine instead of aborting the
 * entire vendor scan.
 */
export function unwrapExportPayload(raw: unknown): AlRamlahVendorSyncPayloadV2 {
  const candidate =
    raw && typeof raw === "object" && "payload" in raw
      ? (raw as { payload: unknown }).payload
      : raw
  const envelope = vendorSyncEnvelopeSchema.parse(candidate)

  const packages: AlRamlahVendorSyncPackageV2[] = []
  for (const item of envelope.packages) {
    const parsed = alRamlahVendorSyncPackageV2Schema.safeParse(item)
    if (parsed.success) {
      packages.push(parsed.data)
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      packages.push(item as AlRamlahVendorSyncPackageV2)
    }
  }

  const tickets: AlRamlahVendorSyncTicketV2[] = []
  for (const item of envelope.tickets) {
    const parsed = alRamlahVendorSyncTicketV2Schema.safeParse(item)
    if (parsed.success) {
      tickets.push(parsed.data)
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      tickets.push(item as AlRamlahVendorSyncTicketV2)
    }
  }

  return {
    ...envelope,
    packages,
    tickets,
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function filterPayloadDepartureDates(
  payload: AlRamlahVendorSyncPayloadV2,
  todayPkt: string
): AlRamlahVendorSyncPayloadV2 {
  return {
    ...payload,
    packages: payload.packages.filter((pkg) => {
      if (!pkg || typeof pkg !== "object") return false
      const dep = pkg.outboundFlight?.departureDate
      const ret = pkg.returnFlight?.departureDate
      // Let malformed date strings pass through for server-side per-row quarantine
      if (typeof dep === "string" && ISO_DATE_RE.test(dep)) {
        if (todayPkt && dep < todayPkt) return false
        if (typeof ret === "string" && ISO_DATE_RE.test(ret) && ret < dep) {
          return false
        }
      }
      return true
    }),
    tickets: payload.tickets.filter((ticket) => {
      if (!ticket || typeof ticket !== "object") return false
      const dep = ticket.outboundDate
      const ret = ticket.returnDate
      if (typeof dep === "string" && ISO_DATE_RE.test(dep)) {
        if (todayPkt && dep < todayPkt) return false
        if (typeof ret === "string" && ISO_DATE_RE.test(ret) && ret < dep) {
          return false
        }
      }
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
  const nestedReconciliation =
    nestedPayload &&
    "reconciliation" in nestedPayload &&
    nestedPayload.reconciliation &&
    typeof nestedPayload.reconciliation === "object"
      ? (nestedPayload.reconciliation as Record<string, unknown>)
      : null
  const topReconciliation =
    rawObj &&
    "reconciliation" in rawObj &&
    rawObj.reconciliation &&
    typeof rawObj.reconciliation === "object"
      ? (rawObj.reconciliation as Record<string, unknown>)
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
        : nestedReconciliation &&
            "pagination" in nestedReconciliation &&
            nestedReconciliation.pagination &&
            typeof nestedReconciliation.pagination === "object"
          ? (nestedReconciliation.pagination as Record<string, unknown>)
          : topReconciliation &&
              "pagination" in topReconciliation &&
              topReconciliation.pagination &&
              typeof topReconciliation.pagination === "object"
            ? (topReconciliation.pagination as Record<string, unknown>)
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
  churnedExternalIds?: string[]
  expandedFlightIds?: string[]
  deferredFlightIds?: string[]
  hotelTariffHash?: string | null
  ticketsComplete?: boolean
}

function extractSaerExportMetadata(raw: unknown): {
  failedFlightIds?: string[]
  churnedExternalIds?: string[]
  expandedFlightIds?: string[]
  deferredFlightIds?: string[]
  hotelTariffHash?: string | null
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

  const churnedExternalIds =
    pickStringArray(rawObj?.churnedExternalIds) ??
    pickStringArray(payloadObj?.churnedExternalIds)
  const churnedSet = new Set(churnedExternalIds ?? [])
  const rawFailedIds =
    pickStringArray(rawObj?.failedIds) ??
    pickStringArray(payloadObj?.failedIds) ??
    pickStringArray(rawObj?.failedFlightIds) ??
    pickStringArray(payloadObj?.failedFlightIds)
  // Keep 404 churn strictly separated from failedFlightIds so normal flight removal never blocks reconciliation
  const failedFlightIds =
    rawFailedIds !== undefined
      ? rawFailedIds.filter((id) => !churnedSet.has(id))
      : undefined
  const expandedFlightIds =
    pickStringArray(rawObj?.expandedFlightIds) ??
    pickStringArray(payloadObj?.expandedFlightIds)
  const deferredFlightIds =
    pickStringArray(rawObj?.deferredFlightIds) ??
    pickStringArray(payloadObj?.deferredFlightIds)
  const rawTariffHash =
    typeof rawObj?.hotelTariffHash === "string" && rawObj.hotelTariffHash.trim()
      ? rawObj.hotelTariffHash.trim()
      : typeof payloadObj?.hotelTariffHash === "string" &&
          payloadObj.hotelTariffHash.trim()
        ? payloadObj.hotelTariffHash.trim()
        : undefined

  const ticketsComplete =
    rawObj?.ticketsComplete === false || payloadObj?.ticketsComplete === false
      ? false
      : true

  return {
    ...(failedFlightIds !== undefined ? { failedFlightIds } : {}),
    ...(churnedExternalIds !== undefined ? { churnedExternalIds } : {}),
    ...(expandedFlightIds !== undefined ? { expandedFlightIds } : {}),
    ...(deferredFlightIds !== undefined ? { deferredFlightIds } : {}),
    ...(rawTariffHash !== undefined ? { hotelTariffHash: rawTariffHash } : {}),
    ticketsComplete,
  }
}

interface LocalCoreInstance {
  [method: string]: ((args: Record<string, unknown>) => Promise<unknown>) | undefined
}

type LocalCoreConstructor = new (port?: number) => LocalCoreInstance

export interface McpCallOptions {
  isScheduledRun?: boolean
  deadlineAtMs?: number
  onHeartbeat?: () => void
  nowFn?: () => number
}

export interface McpTransportOptions extends McpCallOptions {
  homeDir?: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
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
          isLocalTimeout: true,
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
  const nowFn = options?.nowFn ?? Date.now
  const baseTimeoutMs = options?.rpcTimeoutMs ?? DEFAULT_RPC_TIMEOUT_MS
  const computeRemainingTimeoutMs = (): number => {
    if (options?.deadlineAtMs === undefined) return baseTimeoutMs
    const remaining = options.deadlineAtMs - nowFn()
    if (remaining <= 0) {
      throw Object.assign(
        new Error(
          `MCP ${cfg.vendor}.${method} aborted: scheduled run deadline exceeded.`
        ),
        { code: "ETIMEDOUT", isLocalTimeout: true }
      )
    }
    return Math.min(baseTimeoutMs, Math.max(1_000, remaining))
  }
  const loader = options?.localCoreLoader ?? defaultLocalCoreLoader
  const baseUrl = `http://${cfg.host}:${cfg.port}`

  options?.onHeartbeat?.()

  let coordinatorAlive = false
  let probeFailureReason = ""
  try {
    const healthRes = await fetchImpl(`${baseUrl}/api/health`, {
      signal: AbortSignal.timeout(
        Math.min(DEFAULT_COOLDOWN_PROBE_TIMEOUT_MS, computeRemainingTimeoutMs())
      ),
    })
    if (healthRes.ok) {
      const healthBody = (await healthRes.json().catch(() => null)) as {
        name?: string
      } | null
      if (!healthBody?.name || healthBody.name === cfg.healthName) {
        coordinatorAlive = true
      } else {
        probeFailureReason = `unexpected health name "${healthBody.name}"`
      }
    } else {
      probeFailureReason = `health probe returned HTTP ${healthRes.status}`
    }
  } catch (probeErr: unknown) {
    coordinatorAlive = false
    probeFailureReason =
      probeErr instanceof Error ? probeErr.message : String(probeErr)
  }

  if (coordinatorAlive && fs.existsSync(cfg.tokenFile)) {
    const token = fs.readFileSync(cfg.tokenFile, "utf8").trim()
    if (token) {
      const rpcTimeoutMs = computeRemainingTimeoutMs()
      let rpcRes: Response
      try {
        rpcRes = await fetchImpl(`${baseUrl}/api/${method}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [cfg.tokenHeader]: token,
          },
          body: JSON.stringify(args),
          signal: AbortSignal.timeout(rpcTimeoutMs),
        })
      } catch (fetchErr: unknown) {
        options?.onHeartbeat?.()
        const errName = fetchErr instanceof Error ? fetchErr.name : ""
        const errCode =
          fetchErr && typeof fetchErr === "object" && "code" in fetchErr
            ? String((fetchErr as { code?: unknown }).code ?? "")
            : ""
        if (
          errName === "TimeoutError" ||
          errName === "AbortError" ||
          errCode === "ABORT_ERR" ||
          errCode === "ETIMEDOUT"
        ) {
          throw Object.assign(
            new Error(
              `MCP coordinator ${cfg.vendor}.${method} timed out after ${rpcTimeoutMs}ms`
            ),
            { code: "ETIMEDOUT", isLocalTimeout: true }
          )
        }
        throw fetchErr
      }
      options?.onHeartbeat?.()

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
        const rawFailureKind =
          typeof rpcJson?.failureKind === "string" &&
          rpcJson.failureKind.trim().length > 0
            ? rpcJson.failureKind.trim()
            : null
        const cooldownUntilIso =
          typeof rpcJson?.cooldownUntilIso === "string" &&
          Number.isFinite(Date.parse(rpcJson.cooldownUntilIso))
            ? rpcJson.cooldownUntilIso
            : null
        const deferredUntilIso =
          typeof rpcJson?.deferredUntilIso === "string" &&
          Number.isFinite(Date.parse(rpcJson.deferredUntilIso))
            ? rpcJson.deferredUntilIso
            : null
        const httpStatus =
          typeof rpcJson?.httpStatus === "number" &&
          Number.isFinite(rpcJson.httpStatus)
            ? rpcJson.httpStatus
            : rpcRes.status
        const retryAfterHeader = rpcRes.headers?.get?.("retry-after") ?? null
        const retryAfterSeconds =
          typeof rpcJson?.retryAfterSeconds === "number" &&
          Number.isFinite(rpcJson.retryAfterSeconds)
            ? rpcJson.retryAfterSeconds
            : parseRetryAfterSeconds(retryAfterHeader, nowFn())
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
            ...(rawFailureKind ? { failureKind: rawFailureKind } : {}),
          })
        }

        throw Object.assign(new Error(prefixedMsg), {
          status: rpcRes.status,
          httpStatus,
          ...(errCode ? { code: errCode } : {}),
          ...(rawFailureKind ? { failureKind: rawFailureKind } : {}),
          ...(deferredUntilIso ? { deferredUntilIso } : {}),
          ...(retryAfterSeconds !== null ? { retryAfterSeconds } : {}),
        })
      }
      return rpcJson
    }
  }

  // Spec 0068 AC-4: NEVER fall back to in-process LocalCore CDP browser during scheduled runs
  if (cfg.usesCdp && options?.isScheduledRun === true) {
    const detail = coordinatorAlive
      ? `missing coordinator auth token at ${cfg.tokenFile}`
      : probeFailureReason || `coordinator unreachable at ${baseUrl}`
    throw Object.assign(
      new Error(
        `CDP-backed ${cfg.vendor} coordinator offline during scheduled run (${detail}); in-process LocalCore CDP fallback is disabled on scheduled ticks. Start the ${cfg.healthName} daemon or run manually.`
      ),
      { code: "COORDINATOR_OFFLINE_CDP_BLOCKED" }
    )
  }

  const localTimeoutMs = computeRemainingTimeoutMs()
  const deadlineMs = nowFn() + localTimeoutMs
  const core = await raceWithTimeout(
    loader(cfg.mcpDir, cfg.port),
    Math.max(1, deadlineMs - nowFn()),
    `MCP LocalCore load for ${cfg.vendor}`
  )
  const fn = core[method]
  if (typeof fn !== "function") {
    throw new Error(`MCP LocalCore in ${cfg.mcpDir} does not expose "${method}".`)
  }
  const result = await raceWithTimeout(
    Promise.resolve().then(() => fn.call(core, args)),
    Math.max(1, deadlineMs - nowFn()),
    `MCP LocalCore ${cfg.vendor}.${method}`
  )
  options?.onHeartbeat?.()
  return result
}

export interface JinnahPackagesPageResult {
  payload: AlRamlahVendorSyncPayloadV2
  pagination: JinnahPackagesPagination
}

export interface SaerSummaryCallOptions {
  includeDiscountCanary?: boolean
}

export interface TravelNetworkSummaryCallOptions {
  includeCalculatorCatalog?: boolean
  packageCommissionPkr?: number
  ticketUmrahCommissionPkr?: number
  ticketOtherCommissionPkr?: number
}

export interface SkypassProbeDetailsOptions {
  todayPkt?: string
  maxDetails?: number
  ticketRefs?: readonly string[]
  refreshList?: boolean
}

export interface KptSummaryCallOptions {
  runCanaryProbe?: boolean
}

export interface VendorMcpTransport {
  getEndpointConfig: (vendor: RunnerVendorKey) => VendorMcpEndpointConfig
  readCooldown: (vendor: RunnerVendorKey, nowMs?: number) => VendorCooldownStatus
  fetchSaerSummary: (
    todayPkt: string,
    callOpts?: McpCallOptions,
    summaryOpts?: SaerSummaryCallOptions
  ) => Promise<SaerExportPayload>
  fetchSaerDeepFlights: (
    flightIds: readonly string[],
    todayPkt: string,
    callOpts?: McpCallOptions
  ) => Promise<SaerExportPayload>
  fetchSaerTickets?: (
    todayPkt: string,
    callOpts?: McpCallOptions
  ) => Promise<SaerExportPayload>
  fetchSaerLandPackages?: (
    todayPkt: string,
    callOpts?: McpCallOptions,
    landOpts?: SaerSummaryCallOptions
  ) => Promise<SaerExportPayload>
  fetchSaerHotelStays?: (
    todayPkt: string,
    callOpts?: McpCallOptions
  ) => Promise<SaerExportPayload>
  fetchUpskySummary: (
    todayPkt: string,
    commissionPerPersonPkr: number,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchUpskyCategoryTickets: (
    category: UpskyTicketRotationCategory,
    todayPkt: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchUpskyHotelRates: (
    todayPkt: string,
    commissionPerPersonPkr: number,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchTfcSummary: (
    todayPkt: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchTfcCalculatorCatalog: (
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchJinnahGroupsSnapshot: (
    todayPkt: string,
    commissionDeductionPkr?: number,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchJinnahPackagesPage: (
    page: number,
    todayPkt: string,
    commissionDeductionPkr?: number,
    callOpts?: McpCallOptions
  ) => Promise<JinnahPackagesPageResult>
  fetchRahimiaSummary: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchTravelNetworkSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions,
    summaryOpts?: TravelNetworkSummaryCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchSkypassSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchSkypassTickets?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchSkypassUmrahCatalog?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  probeSkypassBookingDetails?: (
    probeOpts?: SkypassProbeDetailsOptions,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchKptSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions,
    summaryOpts?: KptSummaryCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchKptCatalogRates?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchAlhaiderSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchAlsaboorSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchMctSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions,
    options?: { includePackages?: boolean }
  ) => Promise<AlRamlahVendorSyncPayloadV2>
  fetchAmaarshoaibSummary?: (
    todayPkt?: string,
    callOpts?: McpCallOptions
  ) => Promise<AlRamlahVendorSyncPayloadV2>
}

export function createMcpTransport(
  options?: McpTransportOptions
): VendorMcpTransport {
  const configs = resolveVendorMcpConfigs({
    homeDir: options?.homeDir,
    env: options?.env,
    platform: options?.platform,
  })
  const mergeCallOpts = (callOpts?: McpCallOptions): McpTransportOptions =>
    callOpts ? { ...options, ...callOpts } : { ...options }

  return {
    getEndpointConfig(vendor) {
      return configs[vendor]
    },

    readCooldown(vendor, nowMs = Date.now()) {
      return readVendorCooldownFile(configs[vendor].cooldownFile, nowMs)
    },

    async fetchSaerSummary(todayPkt, callOpts, summaryOpts) {
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportSummary",
        {
          todayPkt,
          departureDateFrom: todayPkt,
          includePackages: true,
          includeTickets: true,
          expandAllRows: false,
          deduplicatePhysicalFlights: true,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: true,
          ...(summaryOpts?.includeDiscountCanary !== undefined
            ? { includeDiscountCanary: summaryOpts.includeDiscountCanary }
            : {}),
          limit: 0,
          refresh: true,
          ticketFilters: {
            departureDateFrom: todayPkt,
            limit: 0,
            refresh: true,
          },
        },
        mergeCallOpts(callOpts)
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

    async fetchSaerDeepFlights(flightIds, todayPkt, callOpts) {
      const unique = Array.from(
        new Set(flightIds.map((f) => f.trim()).filter(Boolean))
      )
      const bounded = unique.slice(0, MAX_SAER_DEEP_FLIGHTS_PER_RPC)
      const overflowDeferred = unique.slice(MAX_SAER_DEEP_FLIGHTS_PER_RPC)
      if (bounded.length === 0) {
        return {
          ...alRamlahVendorSyncPayloadV2Schema.parse({
            schemaVersion: "al-ramlah-vendor-sync/v2.1",
            vendor: "saer",
            exportedAtIso: new Date().toISOString(),
            packages: [],
            tickets: [],
          }),
          failedFlightIds: [],
          churnedExternalIds: [],
          expandedFlightIds: [],
          deferredFlightIds: [],
          ticketsComplete: true,
        }
      }
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportDeepFlights",
        {
          flightIds: bounded,
          includePackages: true,
          includeTickets: false,
          expandAllRows: true,
          maxFlightsToExpand: bounded.length,
          deduplicatePhysicalFlights: true,
          groupByFlightMatrix: true,
          includeCalculatorCatalog: false,
          minLeadDays: 0,
          todayPkt,
          departureDateFrom: todayPkt,
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      const payload = filterPayloadDepartureDates(
        unwrapExportPayload(raw),
        todayPkt
      )
      const meta = extractSaerExportMetadata(raw)
      const combinedDeferred = Array.from(
        new Set([...(meta.deferredFlightIds ?? []), ...overflowDeferred])
      )
      return {
        ...payload,
        failedFlightIds: meta.failedFlightIds ?? [],
        ...(meta.churnedExternalIds !== undefined
          ? { churnedExternalIds: meta.churnedExternalIds }
          : {}),
        ...(meta.expandedFlightIds !== undefined
          ? { expandedFlightIds: meta.expandedFlightIds }
          : {}),
        ...(meta.deferredFlightIds !== undefined || combinedDeferred.length > 0
          ? { deferredFlightIds: combinedDeferred }
          : {}),
        ticketsComplete: meta.ticketsComplete,
      }
    },

    async fetchSaerTickets(todayPkt, callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportTickets",
        {
          todayPkt,
          departureDateFrom: todayPkt,
          ticketFilters: {
            departureDateFrom: todayPkt,
            limit: 0,
            refresh: true,
          },
          refresh: true,
        },
        mergeCallOpts(callOpts)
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

    async fetchSaerLandPackages(todayPkt, callOpts, landOpts) {
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportLandPackages",
        {
          todayPkt,
          departureDateFrom: todayPkt,
          groupByFlightMatrix: true,
          ...(landOpts?.includeDiscountCanary !== undefined
            ? { includeDiscountCanary: landOpts.includeDiscountCanary }
            : {}),
          refresh: true,
        },
        mergeCallOpts(callOpts)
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

    async fetchSaerHotelStays(todayPkt, callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.saer,
        "exportHotelStays",
        {
          todayPkt,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      const payload = unwrapExportPayload(raw)
      const meta = extractSaerExportMetadata(raw)
      return {
        ...payload,
        ...meta,
      }
    },

    async fetchUpskySummary(todayPkt, commissionPerPersonPkr, callOpts) {
      const effectiveOpts = mergeCallOpts(callOpts)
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
        effectiveOpts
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
        effectiveOpts
      )
      const tktPayload = unwrapExportPayload(tktRaw)

      return filterPayloadDepartureDates(
        {
          ...pkgPayload,
          exportedAtIso: tktPayload.exportedAtIso || pkgPayload.exportedAtIso,
          tickets: tktPayload.tickets ?? [],
          ...(tktPayload.discountCanary && !pkgPayload.discountCanary
            ? { discountCanary: tktPayload.discountCanary }
            : {}),
          ...(tktPayload.reconciliation?.explicitEmptyTicketScope
            ? {
                reconciliation: {
                  ...pkgPayload.reconciliation,
                  explicitEmptyTicketScope: true,
                },
              }
            : {}),
        },
        todayPkt
      )
    },

    async fetchUpskyCategoryTickets(category, todayPkt, callOpts) {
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
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchUpskyHotelRates(todayPkt, commissionPerPersonPkr, callOpts) {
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
        mergeCallOpts(callOpts)
      )
      return unwrapExportPayload(raw)
    },

    async fetchTfcSummary(todayPkt, callOpts) {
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
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchTfcCalculatorCatalog(callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.tfc,
        configs.tfc.exportMethod,
        {
          includePackages: false,
          includeTickets: false,
          includeCalculatorCatalog: true,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return unwrapExportPayload(raw)
    },

    async fetchJinnahGroupsSnapshot(todayPkt, commissionDeductionPkr, callOpts) {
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
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchJinnahPackagesPage(
      page,
      todayPkt,
      commissionDeductionPkr,
      callOpts
    ) {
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
        mergeCallOpts(callOpts)
      )
      const payload = filterPayloadDepartureDates(
        unwrapExportPayload(raw),
        todayPkt
      )
      const pagination = extractJinnahPagination(raw, safePage)
      return { payload, pagination }
    },

    async fetchRahimiaSummary(todayPkt = "", callOpts) {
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
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchTravelNetworkSummary(todayPkt = "", callOpts, summaryOpts) {
      const raw = await invokeMcpEndpoint(
        configs.travelnetwork,
        configs.travelnetwork.exportMethod,
        {
          includePackages: true,
          includeTickets: true,
          includeCalculatorCatalog:
            summaryOpts?.includeCalculatorCatalog ?? true,
          groupByFlightMatrix: true,
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          ...(summaryOpts?.packageCommissionPkr !== undefined
            ? { packageCommissionPkr: summaryOpts.packageCommissionPkr }
            : {}),
          ...(summaryOpts?.ticketUmrahCommissionPkr !== undefined
            ? {
                ticketUmrahCommissionPkr: summaryOpts.ticketUmrahCommissionPkr,
              }
            : {}),
          ...(summaryOpts?.ticketOtherCommissionPkr !== undefined
            ? {
                ticketOtherCommissionPkr: summaryOpts.ticketOtherCommissionPkr,
              }
            : {}),
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchSkypassSummary(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.skypass,
        configs.skypass.exportMethod,
        {
          engine: "both",
          includePackages: true,
          includeTickets: true,
          maxDetailsToProbe: 0,
          groupByFlightMatrix: true,
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchSkypassTickets(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.skypass,
        "exportTickets",
        {
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          maxDetailsToProbe: 0,
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchSkypassUmrahCatalog(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.skypass,
        "exportUmrahCatalog",
        {
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          includeCalculatorCatalog: true,
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async probeSkypassBookingDetails(probeOpts, callOpts) {
      const todayPkt = probeOpts?.todayPkt ?? ""
      const maxDetails = Math.max(
        1,
        Math.min(
          MAX_SKYPASS_PROBE_DETAILS_PER_RPC,
          Math.round(probeOpts?.maxDetails ?? MAX_SKYPASS_PROBE_DETAILS_PER_RPC)
        )
      )
      const ticketRefs = probeOpts?.ticketRefs
        ? Array.from(
            new Set(probeOpts.ticketRefs.map((r) => r.trim()).filter(Boolean))
          )
        : undefined
      const raw = await invokeMcpEndpoint(
        configs.skypass,
        "probeBookingDetails",
        {
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          maxDetails,
          ...(ticketRefs && ticketRefs.length > 0 ? { ticketRefs } : {}),
          ...(probeOpts?.refreshList !== undefined
            ? { refreshList: probeOpts.refreshList }
            : {}),
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchKptSummary(todayPkt = "", callOpts, summaryOpts) {
      const raw = await invokeMcpEndpoint(
        configs.kpt,
        configs.kpt.exportMethod,
        {
          includePackages: true,
          includeTickets: true,
          includeCalculatorCatalog: false,
          includeStandaloneTickets: false,
          groupByFlightMatrix: true,
          ...(summaryOpts?.runCanaryProbe === true
            ? { runCanaryProbe: true }
            : {}),
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchKptCatalogRates(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.kpt,
        configs.kpt.exportMethod,
        {
          includePackages: false,
          includeTickets: false,
          includeCalculatorCatalog: true,
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return unwrapExportPayload(raw)
    },

    async fetchAlhaiderSummary(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.alhaider,
        configs.alhaider.exportMethod,
        {
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchAlsaboorSummary(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.alsaboor,
        configs.alsaboor.exportMethod,
        {
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchMctSummary(todayPkt = "", callOpts, mctOpts) {
      const includePackages = mctOpts?.includePackages ?? true
      const raw = await invokeMcpEndpoint(
        configs.mct,
        configs.mct.exportMethod,
        {
          includePackages,
          includeTickets: true,
          groupByFlightMatrix: true,
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
          limit: 0,
          refresh: true,
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },

    async fetchAmaarshoaibSummary(todayPkt = "", callOpts) {
      const raw = await invokeMcpEndpoint(
        configs.amaarshoaib,
        configs.amaarshoaib.exportMethod,
        {
          includeTickets: true,
          includeRates: true,
          ...(todayPkt ? { departureDateFrom: todayPkt } : {}),
        },
        mergeCallOpts(callOpts)
      )
      return filterPayloadDepartureDates(unwrapExportPayload(raw), todayPkt)
    },
  }
}

void VENDOR_BY_RUNNER_KEY
