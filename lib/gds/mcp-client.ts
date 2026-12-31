import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parseRetryAfterSeconds } from "@/lib/v2-engine/d17-rate-guard"
import type {
  McpDaemonAdapter,
  McpDaemonEndpointConfig,
  McpRpcResult,
} from "./types"

export const DEFAULT_MCP_RPC_TIMEOUT_MS = 18_000

const ALLOWED_LOOPBACK_HOSTS = new Set<string>([
  "127.0.0.1",
  "localhost",
  "::1",
  "[::1]",
])

interface McpDaemonRegistryEntry {
  readonly defaultPort: number
  readonly mcpHomeDirName: string
  readonly tokenHeader: string
  readonly healthName: string
  readonly hostEnvKeys: readonly string[]
  readonly portEnvKeys: readonly string[]
  readonly homeEnvKeys: readonly string[]
}

const TRAVELNETWORK_ENTRY: McpDaemonRegistryEntry = Object.freeze({
  defaultPort: 8795,
  mcpHomeDirName: ".travelnetwork-mcp",
  tokenHeader: "x-travelnetwork-token",
  healthName: "travelnetwork-mcp",
  hostEnvKeys: ["TRAVELNETWORK_MCP_HOST", "TVN_MCP_HOST", "ALRAMLAH_MCP_HOST"],
  portEnvKeys: ["TRAVELNETWORK_MCP_PORT", "TVN_MCP_PORT"],
  homeEnvKeys: ["TRAVELNETWORK_MCP_HOME", "TVN_MCP_HOME"],
})

export const MCP_DAEMON_REGISTRY: Readonly<
  Record<McpDaemonAdapter, McpDaemonRegistryEntry>
> = Object.freeze({
  upsky_mcp: Object.freeze({
    defaultPort: 8788,
    mcpHomeDirName: ".upsky-mcp",
    tokenHeader: "x-upsky-token",
    healthName: "upsky-mcp",
    hostEnvKeys: ["UPSKY_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["UPSKY_MCP_PORT"],
    homeEnvKeys: ["UPSKY_MCP_HOME"],
  }),
  saer_mcp: Object.freeze({
    defaultPort: 8789,
    mcpHomeDirName: ".saer-mcp",
    tokenHeader: "x-saer-token",
    healthName: "saer-mcp",
    hostEnvKeys: ["SAER_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["SAER_MCP_PORT"],
    homeEnvKeys: ["SAER_MCP_HOME"],
  }),
  tfc_mcp: Object.freeze({
    defaultPort: 8790,
    mcpHomeDirName: ".tfctours-mcp",
    tokenHeader: "x-tfc-token",
    healthName: "tfctours-mcp",
    hostEnvKeys: ["TFCTOURS_MCP_HOST", "TFC_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["TFCTOURS_MCP_PORT", "TFC_MCP_PORT"],
    homeEnvKeys: ["TFCTOURS_MCP_HOME", "TFC_MCP_HOME"],
  }),
  jinnah_mcp: Object.freeze({
    defaultPort: 8791,
    mcpHomeDirName: ".jinnah-travels-mcp",
    tokenHeader: "x-jinnah-token",
    healthName: "jinnah-travels-mcp",
    hostEnvKeys: ["JINNAH_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["JINNAH_MCP_PORT"],
    homeEnvKeys: ["JINNAH_MCP_HOME"],
  }),
  rahimia_mcp: Object.freeze({
    defaultPort: 8792,
    mcpHomeDirName: ".rahimia-mcp",
    tokenHeader: "x-rahimia-token",
    healthName: "rahimia-mcp",
    hostEnvKeys: ["RAHIMIA_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["RAHIMIA_MCP_PORT"],
    homeEnvKeys: ["RAHIMIA_MCP_HOME"],
  }),
  kpt_mcp: Object.freeze({
    defaultPort: 8793,
    mcpHomeDirName: ".kpttravels-mcp",
    tokenHeader: "x-kpt-token",
    healthName: "kpttravels-mcp",
    hostEnvKeys: ["KPTTRAVELS_MCP_HOST", "KPT_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["KPTTRAVELS_MCP_PORT", "KPT_MCP_PORT"],
    homeEnvKeys: ["KPTTRAVELS_MCP_HOME", "KPT_MCP_HOME"],
  }),
  skypass_mcp: Object.freeze({
    defaultPort: 8794,
    mcpHomeDirName: ".skypass-mcp",
    tokenHeader: "x-skypass-token",
    healthName: "skypass-mcp",
    hostEnvKeys: ["SKYPASS_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["SKYPASS_MCP_PORT"],
    homeEnvKeys: ["SKYPASS_MCP_HOME"],
  }),
  travelnetwork_mcp: TRAVELNETWORK_ENTRY,
  travelsnetwork_gds: TRAVELNETWORK_ENTRY,
  alhaider_mcp: Object.freeze({
    defaultPort: 8796,
    mcpHomeDirName: ".alhaider-mcp",
    tokenHeader: "x-alhaider-token",
    healthName: "alhaider-mcp",
    hostEnvKeys: ["ALHAIDER_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["ALHAIDER_MCP_PORT"],
    homeEnvKeys: ["ALHAIDER_MCP_HOME"],
  }),
  alsaboor_mcp: Object.freeze({
    defaultPort: 8797,
    mcpHomeDirName: ".alsaboor-mcp",
    tokenHeader: "x-alsaboor-token",
    healthName: "alsaboor-mcp",
    hostEnvKeys: ["ALSABOOR_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["ALSABOOR_MCP_PORT"],
    homeEnvKeys: ["ALSABOOR_MCP_HOME"],
  }),
  mct_mcp: Object.freeze({
    defaultPort: 8798,
    mcpHomeDirName: ".mct-mcp",
    tokenHeader: "x-mct-token",
    healthName: "mct-mcp",
    hostEnvKeys: ["MCT_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["MCT_MCP_PORT"],
    homeEnvKeys: ["MCT_MCP_HOME"],
  }),
  amaarshoaib_mcp: Object.freeze({
    defaultPort: 8799,
    mcpHomeDirName: ".amaarshoaib-mcp",
    tokenHeader: "x-amaarshoaib-token",
    healthName: "amaarshoaib-mcp",
    hostEnvKeys: ["AMAARSHOAIB_MCP_HOST", "ALRAMLAH_MCP_HOST"],
    portEnvKeys: ["AMAARSHOAIB_MCP_PORT"],
    homeEnvKeys: ["AMAARSHOAIB_MCP_HOME"],
  }),
})

function firstEnvValue(
  env: NodeJS.ProcessEnv,
  keys: readonly string[]
): string | undefined {
  for (const key of keys) {
    const value = env[key]?.trim()
    if (value) return value
  }
  return undefined
}

/**
 * SSRF hard pin: permits strictly loopback hostnames (`127.0.0.1`, `localhost`, `::1`).
 */
export function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase()
  return ALLOWED_LOOPBACK_HOSTS.has(normalized)
}

function formatUrlHost(host: string): string {
  const trimmed = host.trim()
  if (trimmed === "::1") return "[::1]"
  return trimmed
}

export function resolveMcpDaemonConfig(
  adapter: McpDaemonAdapter,
  options?: {
    readonly env?: NodeJS.ProcessEnv
    readonly homeDir?: string
    readonly timeoutMs?: number
    readonly hostOverride?: string
    readonly portOverride?: number
  }
): McpDaemonEndpointConfig {
  const env = options?.env ?? process.env
  const homeDir = options?.homeDir?.trim() || os.homedir()
  const entry = MCP_DAEMON_REGISTRY[adapter]

  const mcpHomeDir =
    firstEnvValue(env, entry.homeEnvKeys) ||
    path.join(homeDir, entry.mcpHomeDirName)
  const rawPort = firstEnvValue(env, entry.portEnvKeys)
  const parsedPort = rawPort ? Number.parseInt(rawPort, 10) : Number.NaN
  const port =
    typeof options?.portOverride === "number" &&
    Number.isInteger(options.portOverride) &&
    options.portOverride > 0 &&
    options.portOverride <= 65535
      ? options.portOverride
      : Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
        ? parsedPort
        : entry.defaultPort

  const host =
    options?.hostOverride?.trim() ||
    firstEnvValue(env, entry.hostEnvKeys) ||
    "127.0.0.1"

  const timeoutMs =
    typeof options?.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? Math.round(options.timeoutMs)
      : DEFAULT_MCP_RPC_TIMEOUT_MS

  return {
    adapter,
    host,
    port,
    mcpHomeDir,
    tokenFile: path.join(mcpHomeDir, "token"),
    tokenHeader: entry.tokenHeader,
    healthName: entry.healthName,
    timeoutMs,
  }
}

function readDaemonToken(tokenFile: string): string | null {
  try {
    if (!fs.existsSync(tokenFile)) return null
    const token = fs.readFileSync(tokenFile, "utf8").trim()
    return token.length > 0 ? token : null
  } catch {
    return null
  }
}

function sanitizeErrorMessage(
  rawMessage: string,
  secretToken: string | null
): string {
  let clean = rawMessage.trim() || "MCP RPC failed"
  if (secretToken && secretToken.length >= 4) {
    clean = clean.split(secretToken).join("[REDACTED]")
  }
  return clean.slice(0, 320)
}

function isCooldownSignal(text: string): boolean {
  return /\b(?:cooldown|circuit[\s_-]*breaker|rate[\s_-]*limit|too\s+many\s+requests|cloudflare|cf-ray|turnstile|captcha|sucuri|totp_required|429)\b/i.test(
    text
  )
}

function isAuthSignal(text: string): boolean {
  return /\b(?:auth_required|auth_expired|unauthorized|session\s+expired|token\s+expired|invalid\s+token|login\s+required|not\s+authenticated)\b/i.test(
    text
  )
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  if (err.name === "TimeoutError" || err.name === "AbortError") return true
  const code = (err as { code?: unknown }).code
  if (code === "ABORT_ERR" || code === "ETIMEDOUT") return true
  return /\b(?:timed?\s*out|timeout\s+after|aborted\s+due\s+to\s+timeout)\b/i.test(
    err.message
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function extractRetryAfterFromPayload(
  payload: Record<string, unknown>
): number | undefined {
  const direct = payload.retryAfterSeconds ?? payload.retry_after_seconds
  if (typeof direct === "number" && Number.isFinite(direct) && direct >= 0) {
    return Math.ceil(direct)
  }
  const iso =
    typeof payload.cooldownUntilIso === "string"
      ? payload.cooldownUntilIso
      : typeof payload.untilIso === "string"
        ? payload.untilIso
        : null
  if (iso) {
    const ms = Date.parse(iso)
    if (Number.isFinite(ms)) {
      return Math.max(0, Math.ceil((ms - Date.now()) / 1_000))
    }
  }
  return undefined
}

export interface CallMcpRpcOptions {
  readonly timeoutMs?: number
  readonly env?: NodeJS.ProcessEnv
  readonly homeDir?: string
  readonly hostOverride?: string
  readonly portOverride?: number
  readonly fetchImpl?: typeof fetch
  readonly nowFn?: () => number
}

/**
 * Pure-HTTP loopback JSON-RPC client for all 12 Al Ramlah MCP daemons (`:8788`–`:8799`).
 * Hard-pins loopback hosts (`127.0.0.1`, `localhost`, `::1`), enforces `AbortSignal.timeout`,
 * never leaks bearer/header tokens in errors, and never throws unhandled exceptions.
 */
export async function callMcpRpc<T = unknown>(
  adapter: McpDaemonAdapter,
  method: string,
  params: Record<string, unknown> = {},
  options?: CallMcpRpcOptions
): Promise<McpRpcResult<T>> {
  const nowFn = options?.nowFn ?? Date.now
  const startedAt = nowFn()
  const config = resolveMcpDaemonConfig(adapter, {
    env: options?.env,
    homeDir: options?.homeDir,
    timeoutMs: options?.timeoutMs,
    hostOverride: options?.hostOverride,
    portOverride: options?.portOverride,
  })

  if (!isLoopbackHost(config.host)) {
    return {
      ok: false,
      errorKind: "invalid_host",
      message: `Refusing non-loopback MCP host for ${adapter}`,
      latencyMs: Math.max(0, nowFn() - startedAt),
    }
  }

  const token = readDaemonToken(config.tokenFile)
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  }
  if (token) {
    headers[config.tokenHeader] = token
  }

  const url = `http://${formatUrlHost(config.host)}:${config.port}/rpc`
  const fetchFn = options?.fetchImpl ?? globalThis.fetch

  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ method, params }),
      signal: AbortSignal.timeout(config.timeoutMs),
    })

    const latencyMs = Math.max(0, nowFn() - startedAt)
    const rawText = await response.text()
    let parsed: unknown = null
    if (rawText.trim().length > 0) {
      try {
        parsed = JSON.parse(rawText) as unknown
      } catch {
        parsed = null
      }
    }

    if (!response.ok) {
      const retryHeader = parseRetryAfterSeconds(
        response.headers.get("retry-after"),
        nowFn()
      )
      const bodyRec = isRecord(parsed) ? parsed : null
      const bodyMessage =
        (typeof bodyRec?.message === "string" ? bodyRec.message : null) ??
        (typeof bodyRec?.error === "string" ? bodyRec.error : null) ??
        (rawText.trim().slice(0, 240) || `HTTP ${response.status}`)
      const payloadRetry = bodyRec
        ? extractRetryAfterFromPayload(bodyRec)
        : undefined
      const retryAfterSeconds = retryHeader ?? payloadRetry
      const message = sanitizeErrorMessage(bodyMessage, token)

      if (response.status === 401) {
        return {
          ok: false,
          errorKind: "auth_required",
          statusCode: response.status,
          message,
          latencyMs,
        }
      }

      if (
        response.status === 429 ||
        response.status === 403 ||
        response.status >= 500 ||
        (response.status === 409 && isCooldownSignal(bodyMessage)) ||
        isCooldownSignal(bodyMessage)
      ) {
        return {
          ok: false,
          errorKind: "cooldown",
          statusCode: response.status,
          ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
          message,
          latencyMs,
        }
      }

      return {
        ok: false,
        errorKind: "http_error",
        statusCode: response.status,
        message,
        latencyMs,
      }
    }

    if (parsed === null) {
      return {
        ok: false,
        errorKind: "invalid_response",
        statusCode: response.status,
        message: "Daemon returned empty or non-JSON response",
        latencyMs,
      }
    }

    if (isRecord(parsed)) {
      const rpcError = parsed.error
      if (parsed.ok === false || (rpcError !== undefined && rpcError !== null)) {
        const errorMessage =
          typeof rpcError === "string"
            ? rpcError
            : isRecord(rpcError) && typeof rpcError.message === "string"
              ? rpcError.message
              : typeof parsed.message === "string"
                ? parsed.message
                : "MCP RPC error"
        const rawCode =
          typeof parsed.code === "string"
            ? parsed.code
            : isRecord(rpcError) && typeof rpcError.code === "string"
              ? rpcError.code
              : ""
        const rawStatus =
          typeof parsed.status === "number"
            ? parsed.status
            : typeof parsed.httpStatus === "number"
              ? parsed.httpStatus
              : undefined
        const retryAfterSeconds = extractRetryAfterFromPayload(parsed)
        const combined = `${rawCode} ${errorMessage}`
        const message = sanitizeErrorMessage(errorMessage, token)

        if (rawStatus === 401 || isAuthSignal(combined)) {
          return {
            ok: false,
            errorKind: "auth_required",
            ...(rawStatus !== undefined ? { statusCode: rawStatus } : {}),
            message,
            latencyMs,
          }
        }

        if (
          rawStatus === 429 ||
          rawStatus === 403 ||
          (rawStatus !== undefined && rawStatus >= 500) ||
          rawCode === "COOLDOWN_ACTIVE" ||
          isCooldownSignal(combined)
        ) {
          return {
            ok: false,
            errorKind: "cooldown",
            ...(rawStatus !== undefined ? { statusCode: rawStatus } : {}),
            ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
            message,
            latencyMs,
          }
        }

        return {
          ok: false,
          errorKind: "http_error",
          ...(rawStatus !== undefined ? { statusCode: rawStatus } : {}),
          message,
          latencyMs,
        }
      }

      if ("result" in parsed && parsed.result !== undefined) {
        return { ok: true, data: parsed.result as T, latencyMs }
      }
      if (parsed.ok === true && "data" in parsed && parsed.data !== undefined) {
        return { ok: true, data: parsed.data as T, latencyMs }
      }
    }

    return { ok: true, data: parsed as T, latencyMs }
  } catch (err) {
    const latencyMs = Math.max(0, nowFn() - startedAt)
    const rawMsg = err instanceof Error ? err.message : String(err)
    const message = sanitizeErrorMessage(rawMsg, token)

    if (isTimeoutError(err)) {
      return {
        ok: false,
        errorKind: "timeout",
        message,
        latencyMs,
      }
    }

    return {
      ok: false,
      errorKind: "offline",
      message,
      latencyMs,
    }
  }
}
