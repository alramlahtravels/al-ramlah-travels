import {
  BRAND_MAPS_EMBED_URL,
  BRAND_SOCIAL_URLS,
  BRAND_WEBSITE_URL,
} from "@/lib/constants/brand"
import { VENDOR_REGISTRY } from "@/lib/domain/vendor-registry"

export type ConfigSubsystemStatus = "ready" | "partial" | "missing"

export interface ConfigCheckItem {
  key: string
  label: string
  configured: boolean
  requiredInProd: boolean
}

export interface ConfigSubsystemHealth {
  id:
    | "database"
    | "vault_and_auth"
    | "r2"
    | "resend"
    | "social_oauth"
    | "trigger"
    | "ai"
    | "vendor_sync"
    | "observability"
    | "seo_entity_graph"
  title: string
  description: string
  status: ConfigSubsystemStatus
  ready: boolean
  checks: ConfigCheckItem[]
  summaryNote: string
}

export interface ConfigHealthSnapshot {
  generatedAt: string
  overallReady: boolean
  readyCount: number
  totalSubsystems: number
  subsystems: ConfigSubsystemHealth[]
}

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/

const KNOWN_DUMMY_HEX_KEYS = new Set([
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "0000000000000000000000000000000000000000000000000000000000000000",
  "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
])

const PLACEHOLDER_REGEX =
  /^(replace-with-|build_placeholder|audit_local_dummy|audit_mock|changeme|your[-_]|placeholder)/i

function hasRealValue(val: string | undefined): boolean {
  if (typeof val !== "string") {
    return false
  }
  const trimmed = val.trim()
  if (!trimmed) {
    return false
  }
  if (PLACEHOLDER_REGEX.test(trimmed)) {
    return false
  }
  return true
}

function isValidHexVaultKey(val: string | undefined): boolean {
  if (typeof val !== "string") {
    return false
  }
  const trimmed = val.trim()
  return (
    HEX_64_REGEX.test(trimmed) &&
    !KNOWN_DUMMY_HEX_KEYS.has(trimmed.toLowerCase())
  )
}

function computeStatus(checks: ConfigCheckItem[]): {
  status: ConfigSubsystemStatus
  ready: boolean
} {
  const required = checks.filter((c) => c.requiredInProd)
  const target = required.length > 0 ? required : checks
  const passedCount = target.filter((c) => c.configured).length

  if (passedCount === target.length && target.length > 0) {
    return { status: "ready", ready: true }
  }
  if (passedCount > 0 || checks.some((c) => c.configured)) {
    return { status: "partial", ready: false }
  }
  return { status: "missing", ready: false }
}

export interface ConfigHealthDbSummary {
  activeSocialCount?: number
  ibanVerified?: boolean
  activeVendorAdaptersCount?: number
  vendorSyncGlobalEnabled?: boolean
  vendorSyncAlertCount?: number
  vendorSyncLatestRunAt?: string | null
  vendorSyncWindowStartPkt?: string
  vendorSyncWindowEndPkt?: string
  vendorSyncCadenceMinutes?: number
  nowMs?: number
}

export interface VendorSyncRunnerStaleness {
  isStale: boolean
  inActiveWindow: boolean
  activeElapsedMs: number
  thresholdMs: number
  reason: string | null
}

const PKT_OFFSET_MS = 5 * 3_600_000
const MS_PER_DAY = 86_400_000

function parsePktHmMinutes(
  raw: string | undefined,
  fallbackMinutes: number
): number {
  if (!raw) return fallbackMinutes
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim())
  if (!m) return fallbackMinutes
  const h = Number.parseInt(m[1]!, 10)
  const min = Number.parseInt(m[2]!, 10)
  if (min < 0 || min > 59) return fallbackMinutes
  if (h === 24 && min === 0) return 24 * 60
  if (h < 0 || h > 23) return fallbackMinutes
  return h * 60 + min
}

/**
 * Evaluates whether the drip vendor sync runner heartbeat is stale (`Spec 0068`, `AC-5`).
 * Computes elapsed time strictly against active-window time:
 *   `now - Math.max(latestRunAtMs, todayWindowStartPktMs) > 2 * cadenceMinutes * 60_000`
 * preventing false alarms at `09:01 PKT` immediately after overnight quiet hours.
 */
export function evaluateVendorSyncRunnerStaleness(params: {
  globalEnabled: boolean
  latestRunAtIso: string | null | undefined
  windowStartPkt?: string
  windowEndPkt?: string
  cadenceMinutes?: number
  nowMs?: number
}): VendorSyncRunnerStaleness {
  const nowMs = params.nowMs ?? Date.now()
  const cadence = Math.max(
    15,
    Math.min(720, Math.round(params.cadenceMinutes ?? 45))
  )
  const thresholdMs = 2 * cadence * 60_000

  const startMinutes = parsePktHmMinutes(params.windowStartPkt, 9 * 60)
  const endMinutes = parsePktHmMinutes(params.windowEndPkt, 23 * 60)

  const pktNowMs = nowMs + PKT_OFFSET_MS
  const pktDayIndex = Math.floor(pktNowMs / MS_PER_DAY)
  const pktMidnightUtcMs = pktDayIndex * MS_PER_DAY - PKT_OFFSET_MS
  const currentPktMinutes = Math.floor(
    (((pktNowMs % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY) / 60_000
  )

  let inActiveWindow = false
  let todayWindowStartPktMs = pktMidnightUtcMs + startMinutes * 60_000
  if (startMinutes < endMinutes) {
    inActiveWindow =
      currentPktMinutes >= startMinutes && currentPktMinutes < endMinutes
  } else if (startMinutes > endMinutes) {
    inActiveWindow =
      currentPktMinutes >= startMinutes || currentPktMinutes < endMinutes
    if (currentPktMinutes < endMinutes) {
      todayWindowStartPktMs =
        pktMidnightUtcMs - MS_PER_DAY + startMinutes * 60_000
    }
  }

  if (!params.globalEnabled || !inActiveWindow) {
    return {
      isStale: false,
      inActiveWindow,
      activeElapsedMs: 0,
      thresholdMs,
      reason: null,
    }
  }

  const parsedLatestMs = params.latestRunAtIso
    ? Date.parse(params.latestRunAtIso)
    : NaN
  const baselineMs = Number.isFinite(parsedLatestMs)
    ? Math.max(parsedLatestMs, todayWindowStartPktMs)
    : todayWindowStartPktMs
  const activeElapsedMs = Math.max(0, nowMs - baselineMs)
  const isStale = activeElapsedMs > thresholdMs

  if (!isStale) {
    return {
      isStale: false,
      inActiveWindow,
      activeElapsedMs,
      thresholdMs,
      reason: null,
    }
  }

  const elapsedMin = Math.round(activeElapsedMs / 60_000)
  const thresholdMin = Math.round(thresholdMs / 60_000)
  return {
    isStale: true,
    inActiveWindow,
    activeElapsedMs,
    thresholdMs,
    reason: `Runner heartbeat stale: ${elapsedMin}m active-window elapsed exceeds 2× cadence (${thresholdMin}m).`,
  }
}

/**
 * Computes a strictly boolean, secret-free readiness snapshot across all
 * Al Ramlah Travels cloud subsystems (`T-077`, updated per `OD-12`).
 * Never returns raw environment variable values, lengths, or prefixes.
 */
export function evaluateSystemConfigHealth(
  sourceEnv: NodeJS.ProcessEnv = process.env,
  dbSummary: ConfigHealthDbSummary = {}
): ConfigHealthSnapshot {
  const dbChecks: ConfigCheckItem[] = [
    {
      key: "DATABASE_URL",
      label: "Primary PostgreSQL URL",
      configured:
        hasRealValue(sourceEnv.DATABASE_URL) &&
        /^postgres(ql)?:\/\//i.test(sourceEnv.DATABASE_URL?.trim() ?? ""),
      requiredInProd: true,
    },
    {
      key: "DATABASE_URL_POOLED",
      label: "Pooled Serverless PostgreSQL URL",
      configured:
        hasRealValue(sourceEnv.DATABASE_URL_POOLED) &&
        /^postgres(ql)?:\/\//i.test(
          sourceEnv.DATABASE_URL_POOLED?.trim() ?? ""
        ),
      requiredInProd: true,
    },
  ]

  const vaultChecks: ConfigCheckItem[] = [
    {
      key: "BETTER_AUTH_SECRET",
      label: "Better Auth Signing Secret (>=32 chars)",
      configured:
        hasRealValue(sourceEnv.BETTER_AUTH_SECRET) &&
        (sourceEnv.BETTER_AUTH_SECRET?.trim().length ?? 0) >= 32,
      requiredInProd: true,
    },
    {
      key: "ENCRYPTION_KEY",
      label: "AES-256-GCM Token Vault Key (64-hex)",
      configured: isValidHexVaultKey(sourceEnv.ENCRYPTION_KEY),
      requiredInProd: true,
    },
    {
      key: "NEXT_PUBLIC_APP_URL",
      label: "Canonical Public App URL",
      configured: hasRealValue(sourceEnv.NEXT_PUBLIC_APP_URL),
      requiredInProd: true,
    },
    {
      key: "BETTER_AUTH_URL",
      label: "Better Auth Callback Origin",
      configured: hasRealValue(sourceEnv.BETTER_AUTH_URL),
      requiredInProd: true,
    },
  ]

  const r2Checks: ConfigCheckItem[] = [
    {
      key: "R2_ACCOUNT_ID",
      label: "Cloudflare Account ID",
      configured: hasRealValue(sourceEnv.R2_ACCOUNT_ID),
      requiredInProd: true,
    },
    {
      key: "R2_ACCESS_KEY_ID",
      label: "R2 Access Key ID",
      configured: hasRealValue(sourceEnv.R2_ACCESS_KEY_ID),
      requiredInProd: true,
    },
    {
      key: "R2_SECRET_ACCESS_KEY",
      label: "R2 Secret Access Key",
      configured: hasRealValue(sourceEnv.R2_SECRET_ACCESS_KEY),
      requiredInProd: true,
    },
    {
      key: "R2_BUCKET_NAME",
      label: "R2 Bucket Name",
      configured: hasRealValue(sourceEnv.R2_BUCKET_NAME),
      requiredInProd: true,
    },
    {
      key: "R2_PRIVATE_BUCKET_NAME",
      label: "Isolated Private PII Bucket (R2_PRIVATE_BUCKET_NAME)",
      configured:
        hasRealValue(sourceEnv.R2_PRIVATE_BUCKET_NAME) &&
        sourceEnv.R2_PRIVATE_BUCKET_NAME?.trim() !==
          sourceEnv.R2_BUCKET_NAME?.trim(),
      requiredInProd: false,
    },
    {
      key: "R2_PUBLIC_URL",
      label: "R2 Public CDN Base URL",
      configured: hasRealValue(sourceEnv.R2_PUBLIC_URL),
      requiredInProd: false,
    },
  ]

  const resendChecks: ConfigCheckItem[] = [
    {
      key: "RESEND_API_KEY",
      label: "Resend Transactional API Key",
      configured: hasRealValue(sourceEnv.RESEND_API_KEY),
      requiredInProd: true,
    },
    {
      key: "EMAIL_FROM",
      label: "Verified Sender Address (EMAIL_FROM)",
      configured: hasRealValue(sourceEnv.EMAIL_FROM),
      requiredInProd: false,
    },
  ]

  const metaOauthReady =
    hasRealValue(sourceEnv.FACEBOOK_CLIENT_ID) &&
    hasRealValue(sourceEnv.FACEBOOK_CLIENT_SECRET)
  const tiktokOauthReady =
    hasRealValue(sourceEnv.TIKTOK_CLIENT_KEY) &&
    hasRealValue(sourceEnv.TIKTOK_CLIENT_SECRET)
  const googleOauthReady =
    hasRealValue(sourceEnv.GOOGLE_OAUTH_CLIENT_ID) &&
    hasRealValue(sourceEnv.GOOGLE_OAUTH_CLIENT_SECRET)
  const composioReady = hasRealValue(sourceEnv.COMPOSIO_API_KEY)

  const socialChecks: ConfigCheckItem[] = [
    {
      key: "FACEBOOK_OAUTH",
      label: "Meta (Instagram & Facebook Pages) OAuth",
      configured: metaOauthReady || composioReady,
      requiredInProd: false,
    },
    {
      key: "TIKTOK_OAUTH",
      label: "TikTok Business OAuth",
      configured: tiktokOauthReady || composioReady,
      requiredInProd: false,
    },
    {
      key: "GOOGLE_OAUTH",
      label: "Google (YouTube & GBP) OAuth",
      configured: googleOauthReady || composioReady,
      requiredInProd: false,
    },
    {
      key: "DB_SOCIAL_ACCOUNTS",
      label: "Active Connected Channels in Database",
      configured: (dbSummary.activeSocialCount ?? 0) > 0,
      requiredInProd: false,
    },
  ]

  const triggerChecks: ConfigCheckItem[] = [
    {
      key: "TRIGGER_SECRET_KEY",
      label: "Trigger.dev Cloud Secret Key",
      configured: hasRealValue(sourceEnv.TRIGGER_SECRET_KEY),
      requiredInProd: true,
    },
    {
      key: "TRIGGER_PROJECT_ID",
      label: "Trigger.dev Project Ref",
      configured: hasRealValue(sourceEnv.TRIGGER_PROJECT_ID),
      requiredInProd: false,
    },
    {
      key: "NEXT_PUBLIC_TRIGGER_PUBLIC_API_KEY",
      label: "Realtime Public Telemetry Key",
      configured: hasRealValue(sourceEnv.NEXT_PUBLIC_TRIGGER_PUBLIC_API_KEY),
      requiredInProd: false,
    },
  ]

  const geminiReady =
    hasRealValue(sourceEnv.GOOGLE_GENERATIVE_AI_API_KEY) ||
    hasRealValue(sourceEnv.GEMINI_API_KEY)
  const openRouterReady = hasRealValue(sourceEnv.OPENROUTER_API_KEY)

  const aiChecks: ConfigCheckItem[] = [
    {
      key: "GEMINI_OR_OPENROUTER",
      label: "Primary AI Gateway (Gemini or OpenRouter)",
      configured: geminiReady || openRouterReady,
      requiredInProd: true,
    },
    {
      key: "GOOGLE_GENERATIVE_AI_API_KEY",
      label: "Google Gemini Multimodal Key",
      configured: geminiReady,
      requiredInProd: false,
    },
    {
      key: "OPENROUTER_API_KEY",
      label: "OpenRouter Secondary Model Key",
      configured: openRouterReady,
      requiredInProd: false,
    },
  ]

  const vendorSyncTokenConfigured =
    hasRealValue(sourceEnv.VENDOR_SYNC_TOKEN) &&
    (sourceEnv.VENDOR_SYNC_TOKEN?.trim().length ?? 0) >= 24

  const runnerStaleness =
    dbSummary.vendorSyncGlobalEnabled === true &&
    dbSummary.vendorSyncLatestRunAt !== undefined
      ? evaluateVendorSyncRunnerStaleness({
          globalEnabled: true,
          latestRunAtIso: dbSummary.vendorSyncLatestRunAt,
          windowStartPkt: dbSummary.vendorSyncWindowStartPkt,
          windowEndPkt: dbSummary.vendorSyncWindowEndPkt,
          cadenceMinutes: dbSummary.vendorSyncCadenceMinutes,
          nowMs: dbSummary.nowMs,
        })
      : null

  const vendorSyncChecks: ConfigCheckItem[] = [
    {
      key: "VENDOR_SYNC_TOKEN",
      label: "Vendor MCP Sync Bearer Token (>=24 chars)",
      configured: vendorSyncTokenConfigured,
      requiredInProd: false,
    },
    {
      key: "DB_VENDOR_ADAPTERS",
      label: "Active MCP Vendor Suppliers Seeded",
      configured: (dbSummary.activeVendorAdaptersCount ?? 0) > 0,
      requiredInProd: false,
    },
    ...(typeof dbSummary.vendorSyncGlobalEnabled === "boolean"
      ? [
          {
            key: "VENDOR_SYNC_GLOBAL_ENABLED",
            label: "Global Drip Sync Runner Enabled",
            configured: dbSummary.vendorSyncGlobalEnabled,
            requiredInProd: false,
          },
        ]
      : []),
    ...(typeof dbSummary.vendorSyncAlertCount === "number"
      ? [
          {
            key: "VENDOR_SYNC_ALERTS_CLEAR",
            label: "No Active Cooldown / Drop-Breaker / Failed Alerts",
            configured: dbSummary.vendorSyncAlertCount === 0,
            requiredInProd: false,
          },
        ]
      : []),
    ...(runnerStaleness !== null
      ? [
          {
            key: "VENDOR_SYNC_RUNNER_FRESH",
            label: "Drip Sync Runner Heartbeat Fresh (<= 2x cadence)",
            configured: !runnerStaleness.isStale,
            requiredInProd: false,
          },
        ]
      : []),
  ]

  const vendorSyncAlertCount = dbSummary.vendorSyncAlertCount ?? 0
  const hasVendorSyncAlerts = vendorSyncAlertCount > 0
  const isRunnerStale = runnerStaleness?.isStale === true
  const hasVendorSyncIssue = hasVendorSyncAlerts || isRunnerStale
  const vendorSyncLatestRunNote = dbSummary.vendorSyncLatestRunAt
    ? ` Latest run: ${dbSummary.vendorSyncLatestRunAt}.`
    : ""
  const vendorSyncPauseNote =
    dbSummary.vendorSyncGlobalEnabled === false
      ? " Global drip sync is currently paused."
      : ""
  const vendorSyncAlertNote = hasVendorSyncAlerts
    ? ` ${vendorSyncAlertCount} active cooldown, drop-breaker, or failure alert(s) require attention in Studio.`
    : ""
  const vendorSyncStaleNote =
    isRunnerStale && runnerStaleness?.reason ? ` ${runnerStaleness.reason}` : ""
  const vendorSyncStatus: ConfigSubsystemStatus =
    vendorSyncTokenConfigured && !hasVendorSyncIssue
      ? "ready"
      : vendorSyncChecks.some((c) => c.configured) || hasVendorSyncIssue
        ? "partial"
        : "missing"
  const vendorSyncReady = vendorSyncTokenConfigured && !hasVendorSyncIssue
  const vendorSyncSummaryNote = vendorSyncTokenConfigured
    ? `VENDOR_SYNC_TOKEN active for automated /api/admin/vendor-sync ingestion.${vendorSyncPauseNote}${vendorSyncAlertNote}${vendorSyncStaleNote}${vendorSyncLatestRunNote}`
    : `Set VENDOR_SYNC_TOKEN (>=24 chars) to enable headless /api/admin/vendor-sync ingestion.${vendorSyncPauseNote}${vendorSyncAlertNote}${vendorSyncStaleNote}${vendorSyncLatestRunNote}`

  const sentryDsnConfigured =
    (hasRealValue(sourceEnv.NEXT_PUBLIC_SENTRY_DSN) &&
      /^https:\/\//i.test(sourceEnv.NEXT_PUBLIC_SENTRY_DSN?.trim() ?? "")) ||
    (hasRealValue(sourceEnv.SENTRY_DSN) &&
      /^https:\/\//i.test(sourceEnv.SENTRY_DSN?.trim() ?? ""))
  const posthogKeyConfigured = hasRealValue(sourceEnv.NEXT_PUBLIC_POSTHOG_KEY)
  const vercelRuntimeActive =
    hasRealValue(sourceEnv.VERCEL) || hasRealValue(sourceEnv.VERCEL_ENV)

  const observabilityChecks: ConfigCheckItem[] = [
    {
      key: "VERCEL_TELEMETRY",
      label: "Vercel Analytics & Speed Insights (PII-Scrubbed)",
      configured: true,
      requiredInProd: false,
    },
    {
      key: "NEXT_PUBLIC_POSTHOG_KEY",
      label: "PostHog Product Analytics & Masked Replay (/ingest)",
      configured: posthogKeyConfigured,
      requiredInProd: false,
    },
    {
      key: "SENTRY_DSN",
      label: "Sentry Error & Worker Monitoring (/api/monitoring)",
      configured: sentryDsnConfigured,
      requiredInProd: false,
    },
  ]

  const isApexWebsiteCanonical = /^https:\/\/alramlahtravels\.com$/i.test(
    BRAND_WEBSITE_URL
  )
  const areAllSocialUrlsHttps = [
    BRAND_SOCIAL_URLS.facebook,
    BRAND_SOCIAL_URLS.instagram,
    BRAND_SOCIAL_URLS.youtube,
    BRAND_SOCIAL_URLS.tiktok,
  ].every((url) => /^https:\/\//i.test(url))
  const isCidMapsUrlCanonical =
    /^https:\/\/maps\.google\.com\/maps\?cid=\d+$/i.test(BRAND_MAPS_EMBED_URL)
  const canonicalEntityGraphConfigured =
    isApexWebsiteCanonical && areAllSocialUrlsHttps && isCidMapsUrlCanonical

  const googleSiteVerificationConfigured = hasRealValue(
    sourceEnv.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
  )
  const trimmedIndexNowKey = sourceEnv.INDEXNOW_KEY?.trim() ?? ""
  const indexNowKeyConfigured =
    hasRealValue(trimmedIndexNowKey) &&
    !KNOWN_DUMMY_HEX_KEYS.has(trimmedIndexNowKey.toLowerCase()) &&
    /^[a-zA-Z0-9_-]{8,128}$/.test(trimmedIndexNowKey)

  const seoEntityChecks: ConfigCheckItem[] = [
    {
      key: "CANONICAL_ENTITY_GRAPH",
      label: "Apex Domain, 4 Social Handles & CID Maps Pin",
      configured: canonicalEntityGraphConfigured,
      requiredInProd: true,
    },
    {
      key: "NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION",
      label: "Google Search Console Meta Verification Token",
      configured: googleSiteVerificationConfigured,
      requiredInProd: false,
    },
    {
      key: "INDEXNOW_KEY",
      label: "IndexNow Instant Bing/Yandex Ping Key",
      configured: indexNowKeyConfigured,
      requiredInProd: false,
    },
  ]

  const seoEntityReady =
    canonicalEntityGraphConfigured &&
    googleSiteVerificationConfigured &&
    indexNowKeyConfigured
  const missingOptionalSeoKeys = [
    ...(!googleSiteVerificationConfigured
      ? ["NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION"]
      : []),
    ...(!indexNowKeyConfigured ? ["INDEXNOW_KEY"] : []),
  ]

  const socialReady =
    (metaOauthReady || tiktokOauthReady || googleOauthReady || composioReady) &&
    (dbSummary.activeSocialCount ?? 0) >= 0

  const subsystems: ConfigSubsystemHealth[] = [
    {
      id: "database",
      title: "PostgreSQL Database",
      description: "Primary & pooled Neon / PostgreSQL database connectivity",
      ...computeStatus(dbChecks),
      checks: dbChecks,
      summaryNote: dbChecks.every((c) => c.configured)
        ? "Primary and pooled PostgreSQL DSNs configured."
        : "Configure DATABASE_URL and DATABASE_URL_POOLED.",
    },
    {
      id: "vault_and_auth",
      title: "Auth & AES-256-GCM Vault",
      description:
        "Better Auth session signing & 64-hex token encryption keyring",
      ...computeStatus(vaultChecks),
      checks: vaultChecks,
      summaryNote: vaultChecks.every((c) => c.configured)
        ? "Session signing secret and AES-256-GCM vault key verified."
        : "Set non-placeholder BETTER_AUTH_SECRET and 64-hex ENCRYPTION_KEY.",
    },
    {
      id: "r2",
      title: "Cloudflare R2 Storage",
      description:
        "S3-compatible object storage for CMS assets, payment receipts & private documents",
      ...computeStatus(r2Checks),
      checks: r2Checks,
      summaryNote: !r2Checks
        .filter((c) => c.requiredInProd)
        .every((c) => c.configured)
        ? "Missing one or more R2_* credentials (local dev fallback active)."
        : r2Checks.find((c) => c.key === "R2_PRIVATE_BUCKET_NAME")?.configured
          ? "Public and isolated private Cloudflare R2 buckets configured."
          : "Core R2 active; set a separate R2_PRIVATE_BUCKET_NAME (no public domain) to isolate passports/ & receipts/.",
    },
    {
      id: "resend",
      title: "Resend Transactional Email",
      description:
        "Staff password-reset links & operational transactional emails",
      ...computeStatus(resendChecks),
      checks: resendChecks,
      summaryNote: resendChecks[0]!.configured
        ? "Resend API key active for transactional email delivery."
        : "RESEND_API_KEY not set (dev outbox fallback active).",
    },
    {
      id: "social_oauth",
      title: "Social Publishing OAuth",
      description:
        "Core 5 OAuth credentials (Instagram, Facebook, TikTok, YouTube, GBP)",
      status: socialReady
        ? "ready"
        : socialChecks.some((c) => c.configured)
          ? "partial"
          : "missing",
      ready: socialReady,
      checks: socialChecks,
      summaryNote:
        (dbSummary.activeSocialCount ?? 0) > 0
          ? `${dbSummary.activeSocialCount} social channel(s) connected.`
          : socialReady
            ? "OAuth client credentials ready; connect channels in Social tab."
            : "Configure OAuth client credentials or Composio bridge key.",
    },
    {
      id: "trigger",
      title: "Trigger.dev Cloud Jobs",
      description:
        "Durable background workers for scheduled social publishing & maintenance crons",
      ...computeStatus(triggerChecks),
      checks: triggerChecks,
      summaryNote: triggerChecks[0]!.configured
        ? "Trigger.dev Cloud secret key configured."
        : "TRIGGER_SECRET_KEY missing (inline fallback mode).",
    },
    {
      id: "ai",
      title: "AI Gateway (ZDR)",
      description:
        "Zero-Data-Retention OpenRouter / Gemini social caption copilot",
      ...computeStatus(aiChecks),
      checks: aiChecks,
      summaryNote: aiChecks[0]!.configured
        ? "AI provider key configured."
        : "Set GOOGLE_GENERATIVE_AI_API_KEY or OPENROUTER_API_KEY.",
    },
    {
      id: "vendor_sync",
      title: "Multi-Vendor MCP Sync",
      description: `External ${VENDOR_REGISTRY.map((entry) => entry.name).join(", ")} ingestion token & supplier adapter status`,
      status: vendorSyncStatus,
      ready: vendorSyncReady,
      checks: vendorSyncChecks,
      summaryNote: vendorSyncSummaryNote,
    },
    {
      id: "observability",
      title: "Observability & Funnel Analytics",
      description:
        "Vercel Web Analytics & Speed Insights, PostHog (/ingest), and Sentry (/api/monitoring)",
      status: posthogKeyConfigured && sentryDsnConfigured ? "ready" : "partial",
      ready: posthogKeyConfigured && sentryDsnConfigured,
      checks: observabilityChecks,
      summaryNote:
        posthogKeyConfigured && sentryDsnConfigured
          ? `Vercel telemetry${vercelRuntimeActive ? " (live)" : ""}, PostHog funnels, and Sentry crash reporting active.`
          : "Vercel Analytics & Speed Insights wired; set NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_SENTRY_DSN / SENTRY_DSN for funnels & crash alerts.",
    },
    {
      id: "seo_entity_graph",
      title: "SEO, Search Console & Social Entity Graph",
      description:
        "Canonical apex domain, 4 social sameAs links, Google Maps CID pin, Search Console & IndexNow",
      status: seoEntityReady
        ? "ready"
        : canonicalEntityGraphConfigured ||
            googleSiteVerificationConfigured ||
            indexNowKeyConfigured
          ? "partial"
          : "missing",
      ready: seoEntityReady,
      checks: seoEntityChecks,
      summaryNote: seoEntityReady
        ? "Canonical apex, 4 social entity links, CID Maps pin, Google Search Console verification, and IndexNow key verified."
        : canonicalEntityGraphConfigured
          ? `Canonical entity graph & CID Maps pin active; configure optional ${missingOptionalSeoKeys.join(" and ")} for Search Console & instant indexing.`
          : "Verify canonical apex domain, 4 HTTPS social sameAs handles, and Google Maps CID pin in brand constants.",
    },
  ]

  const readyCount = subsystems.filter((s) => s.ready).length

  return {
    generatedAt: new Date().toISOString(),
    overallReady: readyCount === subsystems.length,
    readyCount,
    totalSubsystems: subsystems.length,
    subsystems,
  }
}
