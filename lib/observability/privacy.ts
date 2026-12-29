import { redactPii, scrubStringPii } from "../logger"

/**
 * Shared Privacy, Capability-Token & PII Redaction Engine (`Spec 0037`, `CONST-SEC-04`, `CONST-SEC-06`).
 *
 * Guarantees that:
 * 1. Secret capability routes (`/documents/[token]`, `/voucher/[token]`, `/quote/[token]`),
 *    internal staff workspaces (`/admin/*`), and `/api/*` endpoints NEVER emit marketing
 *    analytics pageviews or session-replay frames.
 * 2. Capability tokens and R2 object keys in URLs are masked (`[redacted]`) and sensitive
 *    query parameters (`token`, `trackRef`, `phone`, `email`, `passport`, `cnic`) are stripped
 *    before any telemetry or crash-reporting beacon leaves the browser or server.
 */

export const ANALYTICS_EXCLUDED_PATH_PREFIXES = [
  "/admin",
  "/documents",
  "/voucher",
  "/quote",
  "/api",
  "/uploads",
] as const

export const ANALYTICS_ALLOWED_HOSTS = new Set([
  "alramlahtravels.com",
  "www.alramlahtravels.com",
])

/**
 * Allows browser analytics only on canonical production hosts (blocking Vercel preview
 * URLs like `*.vercel.app` and arbitrary clones unless `allowLocal` is explicitly enabled).
 */
export function isAnalyticsAllowedHost(
  hostname: string | null | undefined,
  allowLocal = false
): boolean {
  if (!hostname || typeof hostname !== "string") return false
  const normalized = hostname.trim().toLowerCase().replace(/\.$/, "")
  if (!normalized) return false
  if (normalized.endsWith(".vercel.app")) return false
  if (ANALYTICS_ALLOWED_HOSTS.has(normalized)) return true
  if (
    allowLocal &&
    (normalized === "localhost" || normalized === "127.0.0.1")
  ) {
    return true
  }
  return false
}

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "code",
  "state",
  "phone",
  "customerphone",
  "whatsapp",
  "email",
  "customeremail",
  "recipientemail",
  "trackref",
  "ref",
  "reference",
  "referencenumber",
  "passport",
  "passportnumber",
  "cnic",
  "nationalid",
  "iban",
])

const CAPABILITY_PATH_PATTERNS: ReadonlyArray<{
  regex: RegExp
  replacement: string
}> = [
  {
    regex: /(\/api\/documents\/)[^/?#]+(\/.*)?$/i,
    replacement: "$1[redacted]$2",
  },
  {
    regex: /(\/api\/media\/).+$/i,
    replacement: "$1[redacted]",
  },
  {
    regex: /(\/uploads\/r2-local\/).+$/i,
    replacement: "$1[redacted]",
  },
  {
    regex: /(\/documents\/)[^/?#]+(\/.*)?$/i,
    replacement: "$1[redacted]$2",
  },
  {
    regex: /(\/voucher\/)[^/?#]+(\/.*)?$/i,
    replacement: "$1[redacted]$2",
  },
  {
    regex: /(\/quote\/)[^/?#]+(\/.*)?$/i,
    replacement: "$1[redacted]$2",
  },
  {
    regex: /(\/reset-password\/)[^/?#]+(\/.*)?$/i,
    replacement: "$1[redacted]$2",
  },
]

const FORBIDDEN_ANALYTICS_PROP_KEY_REGEX =
  /(password|secret|token|cookie|iban|cnic|national[_-]?id|passport|phone|whatsapp|mobile|email|customer[_-]?name|full[_-]?name|reference[_-]?number|track[_-]?ref|net[_-]?.*pkr|supplier|sar[_-]?to[_-]?pkr)/i

function normalizePathname(rawPathname: string): string {
  if (!rawPathname) return "/"
  const clean = rawPathname.split("?")[0]?.split("#")[0]?.trim() || "/"
  return clean.startsWith("/") ? clean : `/${clean}`
}

/**
 * Returns `true` when `pathname` belongs to an internal admin, API, or capability-token
 * surface where marketing analytics and session replay MUST remain completely disabled.
 */
export function isAnalyticsExcludedPath(pathnameOrUrl: string): boolean {
  if (!pathnameOrUrl) return false
  let pathname = pathnameOrUrl
  if (/^https?:\/\//i.test(pathnameOrUrl)) {
    try {
      pathname = new URL(pathnameOrUrl).pathname
    } catch {
      return true
    }
  }
  const normalized = normalizePathname(pathname).toLowerCase()
  return ANALYTICS_EXCLUDED_PATH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  )
}

function redactPathnameTokens(pathname: string): string {
  let scrubbed = pathname
  for (const { regex, replacement } of CAPABILITY_PATH_PATTERNS) {
    scrubbed = scrubbed.replace(regex, replacement)
  }
  return scrubbed
}

function scrubSearchParams(search: URLSearchParams): void {
  const keys = Array.from(search.keys())
  for (const key of keys) {
    const normalizedKey = key
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
    if (SENSITIVE_QUERY_KEYS.has(normalizedKey)) {
      search.delete(key)
    } else {
      const val = search.get(key)
      if (val) {
        search.set(key, scrubStringPii(val))
      }
    }
  }
}

/**
 * Masks capability tokens / R2 keys in URL paths and strips PII/token query parameters.
 * Safe for both absolute (`https://...`) and relative (`/voucher/abc?token=1`) URLs.
 */
export function redactSensitiveUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== "string") return ""
  const trimmed = rawUrl.trim()
  if (!trimmed) return ""

  const isRelative = !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
  try {
    const parsed = new URL(
      trimmed,
      isRelative ? "https://alramlahtravels.com" : undefined
    )
    parsed.pathname = redactPathnameTokens(parsed.pathname)
    scrubSearchParams(parsed.searchParams)
    parsed.hash = ""
    if (isRelative) {
      const qs = parsed.searchParams.toString()
      return `${parsed.pathname}${qs ? `?${qs}` : ""}`
    }
    return parsed.toString()
  } catch {
    return scrubStringPii(redactPathnameTokens(trimmed.split("?")[0] ?? ""))
  }
}

/**
 * `beforeSend` guard for `@vercel/analytics` and `@vercel/speed-insights`.
 * Drops all internal `/admin/*` and capability-token (`/documents/*`, `/voucher/*`) beacons,
 * and scrubs sensitive query params on public marketing pages.
 */
export function sanitizeVercelAnalyticsEvent<T extends { url: string }>(
  event: T
): T | null {
  if (!event || typeof event.url !== "string") return null
  if (isAnalyticsExcludedPath(event.url)) {
    return null
  }
  return {
    ...event,
    url: redactSensitiveUrl(event.url),
  }
}

/**
 * Sanitizes custom PostHog event properties so customer PII, capability tokens,
 * and supplier wholesale margins can never be accidentally emitted.
 */
export function sanitizePublicAnalyticsProperties(
  props: Record<string, unknown>
): Record<string, string | number | boolean | null> {
  const clean: Record<string, string | number | boolean | null> = {}
  for (const [key, value] of Object.entries(props)) {
    if (FORBIDDEN_ANALYTICS_PROP_KEY_REGEX.test(key)) {
      continue
    }
    if (value === null || value === undefined) {
      clean[key] = null
    } else if (typeof value === "boolean") {
      clean[key] = value
    } else if (typeof value === "number") {
      clean[key] = Number.isFinite(value) ? value : null
    } else if (typeof value === "string") {
      const trimmed = value.trim().slice(0, 200)
      clean[key] =
        trimmed.startsWith("/") || /^https?:\/\//i.test(trimmed)
          ? redactSensitiveUrl(trimmed)
          : scrubStringPii(trimmed)
    }
  }
  return clean
}

/**
 * Deep PII & token scrubber for Sentry `beforeSend` across Client, Server, Edge, and Trigger.dev.
 */
export function scrubSentryEventPii<T extends Record<string, unknown>>(
  event: T
): T {
  const cloned = structuredClone(event) as Record<string, unknown>

  // 1. Strip user IP / email / username PII
  if (cloned.user && typeof cloned.user === "object") {
    const userObj = cloned.user as Record<string, unknown>
    const safeRole = typeof userObj.role === "string" ? userObj.role : undefined
    cloned.user = safeRole ? { role: safeRole } : undefined
  }

  // 2. Scrub request URL, query string, cookies, and sensitive headers
  if (cloned.request && typeof cloned.request === "object") {
    const reqObj = cloned.request as Record<string, unknown>
    if (typeof reqObj.url === "string") {
      reqObj.url = redactSensitiveUrl(reqObj.url)
    }
    delete reqObj.cookies
    delete reqObj.data
    if (typeof reqObj.query_string === "string") {
      const sp = new URLSearchParams(reqObj.query_string)
      scrubSearchParams(sp)
      reqObj.query_string = sp.toString()
    } else if (reqObj.query_string && typeof reqObj.query_string === "object") {
      reqObj.query_string = redactPii(reqObj.query_string)
    }
    if (reqObj.headers && typeof reqObj.headers === "object") {
      const safeHeaders: Record<string, unknown> = {}
      for (const [hKey, hVal] of Object.entries(
        reqObj.headers as Record<string, unknown>
      )) {
        if (
          /^(authorization|cookie|set-cookie|x-vendor-sync-token|x-forwarded-for|x-real-ip|x-vercel-forwarded-for)$/i.test(
            hKey
          )
        ) {
          continue
        }
        safeHeaders[hKey] =
          typeof hVal === "string" ? scrubStringPii(hVal) : hVal
      }
      reqObj.headers = safeHeaders
    }
  }

  // 3. Scrub exception messages & values
  if (cloned.exception && typeof cloned.exception === "object") {
    const excObj = cloned.exception as {
      values?: Array<Record<string, unknown>>
    }
    if (Array.isArray(excObj.values)) {
      for (const item of excObj.values) {
        if (typeof item.value === "string") {
          item.value = scrubStringPii(
            item.value.replace(/\nparams:\s*.*$/is, "")
          )
        }
      }
    }
  }

  if (typeof cloned.message === "string") {
    cloned.message = scrubStringPii(cloned.message)
  }

  if (typeof cloned.transaction === "string") {
    cloned.transaction = redactSensitiveUrl(cloned.transaction)
  }

  // 4. Scrub breadcrumbs (`url`, `from`, `to`, `message`)
  const breadcrumbsContainer = cloned.breadcrumbs
  const breadcrumbList = Array.isArray(breadcrumbsContainer)
    ? breadcrumbsContainer
    : breadcrumbsContainer &&
        typeof breadcrumbsContainer === "object" &&
        Array.isArray((breadcrumbsContainer as { values?: unknown[] }).values)
      ? (breadcrumbsContainer as { values: Array<Record<string, unknown>> })
          .values
      : null

  if (breadcrumbList) {
    for (const crumb of breadcrumbList) {
      if (!crumb || typeof crumb !== "object") continue
      const c = crumb as Record<string, unknown>
      if (typeof c.message === "string") {
        c.message = scrubStringPii(c.message)
      }
      if (c.data && typeof c.data === "object") {
        const d = c.data as Record<string, unknown>
        for (const urlField of ["url", "from", "to"]) {
          if (typeof d[urlField] === "string") {
            d[urlField] = redactSensitiveUrl(d[urlField] as string)
          }
        }
        c.data = redactPii(d)
      }
    }
  }

  if (cloned.extra && typeof cloned.extra === "object") {
    cloned.extra = redactPii(cloned.extra)
  }

  return cloned as T
}

export interface ParsedSentryDsn {
  protocol: "https:"
  host: string
  projectId: string
  publicKey: string
}

/**
 * Parses and validates a Sentry HTTPS DSN (`https://<key>@<org>.ingest.<region>.sentry.io/<projectId>`).
 * Returns `null` if unset, placeholder, or invalid.
 */
export function parseSentryDsn(
  rawDsn: string | undefined
): ParsedSentryDsn | null {
  if (!rawDsn || typeof rawDsn !== "string") return null
  const trimmed = rawDsn.trim()
  if (!trimmed || /^(replace-with-|placeholder|your[-_])/i.test(trimmed)) {
    return null
  }
  try {
    const url = new URL(trimmed)
    if (url.protocol !== "https:") return null
    const publicKey = url.username.trim()
    const host = url.host.toLowerCase()
    const pathSegments = url.pathname.split("/").filter(Boolean)
    const projectId = pathSegments[pathSegments.length - 1]?.trim() ?? ""
    if (!publicKey || !host || !/^\d+$/.test(projectId)) {
      return null
    }
    return {
      protocol: "https:",
      host,
      projectId,
      publicKey,
    }
  } catch {
    return null
  }
}

export function isLocalOriginOrHost(
  rawUrlOrHost: string | null | undefined
): boolean {
  if (!rawUrlOrHost || typeof rawUrlOrHost !== "string") return false
  const trimmed = rawUrlOrHost.trim().toLowerCase()
  if (!trimmed) return false

  let hostname = trimmed
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      hostname = new URL(trimmed).hostname.toLowerCase()
    } catch {
      return false
    }
  } else {
    hostname = (trimmed.split("/")[0] ?? trimmed).replace(/:\d+$/, "")
  }

  const normalized = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "")
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "0.0.0.0" ||
    normalized === "::1" ||
    normalized.endsWith(".localhost") ||
    normalized.endsWith(".local")
  )
}

/**
 * Returns `true` only when Sentry runtime capture should actively transmit envelopes:
 * enabled in production / Vercel Preview+Production deployments, and muted during local
 * `development` / `test` / `CI` / `AUDIT_E2E_LOCAL` / `localhost` runs unless explicitly
 * opted in via `forceDevFlag === "1"`.
 */
export function isSentryCaptureEnabled(options?: {
  nodeEnv?: string | undefined
  vercelEnv?: string | undefined
  forceDevFlag?: string | undefined
  appUrl?: string | undefined
  ciFlag?: string | undefined
  auditLocalFlag?: string | undefined
}): boolean {
  if (options?.forceDevFlag?.trim() === "1") {
    return true
  }
  if (
    options?.auditLocalFlag?.trim() === "1" ||
    /^(1|true)$/i.test(options?.ciFlag?.trim() ?? "")
  ) {
    return false
  }
  if (options?.appUrl && isLocalOriginOrHost(options.appUrl)) {
    return false
  }
  const vercelEnv = options?.vercelEnv?.trim().toLowerCase()
  if (vercelEnv === "production" || vercelEnv === "preview") {
    return true
  }
  if (vercelEnv === "development") {
    return false
  }
  return options?.nodeEnv?.trim().toLowerCase() === "production"
}

/**
 * Defense-in-depth `beforeSend` check that detects events originating from `localhost` /
 * `127.0.0.1` (e.g. local Playwright E2E running a production standalone build) so local
 * test runs never pollute production Sentry issues.
 */
export function isLocalSentryEvent(
  event: Record<string, unknown> | null | undefined
): boolean {
  if (!event || typeof event !== "object") return false
  if (
    typeof window !== "undefined" &&
    window.location?.hostname &&
    isLocalOriginOrHost(window.location.hostname)
  ) {
    return true
  }

  const req = event.request
  if (req && typeof req === "object") {
    const reqObj = req as Record<string, unknown>
    if (typeof reqObj.url === "string" && isLocalOriginOrHost(reqObj.url)) {
      return true
    }
    if (reqObj.headers && typeof reqObj.headers === "object") {
      const headers = reqObj.headers as Record<string, unknown>
      for (const [k, v] of Object.entries(headers)) {
        if (
          /^(host|x-forwarded-host|origin)$/i.test(k) &&
          typeof v === "string" &&
          isLocalOriginOrHost(v)
        ) {
          return true
        }
      }
    }
  }
  return false
}

const IGNORED_SENTRY_TRACE_PATTERN =
  /(?:^|\s|\/)(?:_not-found|api\/health|api\/monitoring|ingest(?:\/|$)|_next\/(?:static|image)|favicon\.ico|robots\.txt)(?:$|\s|\?|\/)/i

/**
 * Drops zero-value bot 404 probes (`GET /_not-found`, `POST /_not-found`), container
 * healthchecks (`/api/health`), and telemetry proxy endpoints from Sentry performance
 * tracing so real pilgrim transactions retain 100% of our span budget.
 */
export function resolveSentryTracesSampleRate(
  samplingContext: {
    name?: string
    parentSampled?: boolean
    attributes?: Record<string, unknown>
  },
  defaultRate = 0.1
): number {
  const candidates: string[] = []
  if (typeof samplingContext?.name === "string") {
    candidates.push(samplingContext.name)
  }
  const attrs = samplingContext?.attributes
  if (attrs && typeof attrs === "object") {
    for (const key of ["http.target", "url.path", "next.route", "http.route"]) {
      const val = attrs[key]
      if (typeof val === "string") {
        candidates.push(val)
      }
    }
  }

  for (const text of candidates) {
    if (IGNORED_SENTRY_TRACE_PATTERN.test(text)) {
      return 0
    }
  }

  if (typeof samplingContext?.parentSampled === "boolean") {
    return samplingContext.parentSampled ? 1 : 0
  }

  return defaultRate
}
