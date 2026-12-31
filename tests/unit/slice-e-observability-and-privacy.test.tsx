import "../setup/hermetic-env"
import * as React from "react"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { NextRequest } from "next/server"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  MAX_SENTRY_ENVELOPE_BYTES,
  POST as postMonitoringTunnel,
} from "@/app/api/monitoring/route"
import { evaluateSystemConfigHealth } from "@/components/admin/settings/config-health"
import { PostHogPublicProvider } from "@/components/providers/posthog-provider"
import { VercelTelemetry } from "@/components/providers/vercel-telemetry"
import { parseEnv } from "@/lib/env"
import {
  registerPublicAnalyticsCaptureHandler,
  trackPublicEvent,
} from "@/lib/observability/analytics-events"
import {
  isAnalyticsExcludedPath,
  isLocalSentryEvent,
  isSentryCaptureEnabled,
  parseSentryDsn,
  redactSensitiveUrl,
  resolveSentryTracesSampleRate,
  sanitizePublicAnalyticsProperties,
  sanitizeVercelAnalyticsEvent,
  scrubSentryEventPii,
} from "@/lib/observability/privacy"
import { captureWorkerException } from "@/lib/observability/sentry-worker"
import { clearMemoryRateLimitsForTests } from "@/lib/rate-limit"
import { buildNextConfig } from "../../next.config"
import { config as proxyMatcherConfig, proxy } from "../../proxy"

// covers: AC-1, AC-2, AC-3, AC-4, AC-5

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_DIR = path.resolve(UNIT_DIR, "../..")

describe("Spec 0037 — Slice E PII-Safe Production Observability & Funnel Analytics", () => {
  afterEach(() => {
    registerPublicAnalyticsCaptureHandler(null)
    clearMemoryRateLimitsForTests()
    vi.restoreAllMocks()
  })

  it("AC-1: excludes /admin, /documents, /voucher, /quote, and /api paths and masks capability tokens + sensitive query params", () => {
    expect(isAnalyticsExcludedPath("/admin")).toBe(true)
    expect(isAnalyticsExcludedPath("/admin/desk?tab=inquiries")).toBe(true)
    expect(isAnalyticsExcludedPath("/documents/secret_doc_token_123")).toBe(
      true
    )
    expect(isAnalyticsExcludedPath("/voucher/secret_voucher_token_456")).toBe(
      true
    )
    expect(isAnalyticsExcludedPath("/quote/legacy_quote_token")).toBe(true)
    expect(isAnalyticsExcludedPath("/api/media/passports/123.jpg")).toBe(true)

    expect(isAnalyticsExcludedPath("/")).toBe(false)
    expect(isAnalyticsExcludedPath("/umrah-packages/from-lahore")).toBe(false)
    expect(isAnalyticsExcludedPath("/custom-umrah")).toBe(false)
    expect(isAnalyticsExcludedPath("/group-tickets")).toBe(false)
    expect(isAnalyticsExcludedPath("/track")).toBe(false)

    expect(
      redactSensitiveUrl(
        "https://alramlahtravels.com/documents/tok_live_987654?phone=03001234567&utm_source=whatsapp"
      )
    ).toBe(
      "https://alramlahtravels.com/documents/[redacted]?utm_source=whatsapp"
    )

    expect(
      redactSensitiveUrl(
        "https://alramlahtravels.com/voucher/vch_secret_abc?token=xyz"
      )
    ).toBe("https://alramlahtravels.com/voucher/[redacted]")

    expect(
      redactSensitiveUrl(
        "/track?trackRef=ART-20261206-0042&customerPhone=%2B923001234567&utm_campaign=ramadan"
      )
    ).toBe("/track?utm_campaign=ramadan")

    expect(
      redactSensitiveUrl("/api/media/passports/app-1/trav-1/bio.jpg")
    ).toBe("/api/media/[redacted]")

    // Vercel beforeSend guard drops excluded paths and sanitizes public URLs
    expect(
      sanitizeVercelAnalyticsEvent({
        type: "pageview",
        url: "https://alramlahtravels.com/documents/tok_secret_123",
      })
    ).toBeNull()
    expect(
      sanitizeVercelAnalyticsEvent({
        type: "pageview",
        url: "https://alramlahtravels.com/admin/applications/uuid-1",
      })
    ).toBeNull()
    expect(
      sanitizeVercelAnalyticsEvent({
        type: "pageview",
        url: "https://alramlahtravels.com/track?trackRef=ART-20261206-0009&utm_source=google",
      })
    ).toEqual({
      type: "pageview",
      url: "https://alramlahtravels.com/track?utm_source=google",
    })
  })

  it("AC-1: scrubSentryEventPii strips cookies, auth headers, user PII, SQL params, and capability URLs in breadcrumbs", () => {
    const rawEvent = {
      message: "Failed for pilgrim test@example.com phone +923001234567",
      transaction: "/documents/secret_portal_tok_999",
      user: {
        id: "usr_1",
        email: "pilgrim@example.com",
        ip_address: "203.0.113.5",
        role: "staff",
      },
      request: {
        url: "https://alramlahtravels.com/voucher/vch_tok_999?token=abc&utm_medium=cpc",
        cookies: { "__Secure-better-auth.session_token": "secret_sess" },
        data: { passportNumber: "AB1234567" },
        query_string: "trackRef=ART-20261206-1111&utm_source=meta",
        headers: {
          authorization: "Bearer sk-1234567890abcdef1234",
          cookie: "session=secret",
          "x-vendor-sync-token": "vs_secret",
          "x-vercel-forwarded-for": "203.0.113.5",
          "user-agent": "Mozilla/5.0",
        },
      },
      exception: {
        values: [
          {
            type: "DrizzleQueryError",
            value:
              "Failed query: insert into application_travellers\nparams: AB1234567, +923001234567",
          },
        ],
      },
      breadcrumbs: [
        {
          message: "Navigated with Bearer my_secret_jwt",
          data: {
            from: "/documents/raw_tok_1",
            to: "/voucher/raw_tok_2?phone=03211234567",
            passportNumber: "PK999888",
          },
        },
      ],
    }

    const scrubbed = scrubSentryEventPii(rawEvent)
    expect(scrubbed.user).toEqual({ role: "staff" })
    expect(scrubbed.transaction).toBe("/documents/[redacted]")
    expect(scrubbed.message).not.toContain("test@example.com")
    expect(scrubbed.message).not.toContain("923001234567")
    expect(scrubbed.request.url).toBe(
      "https://alramlahtravels.com/voucher/[redacted]?utm_medium=cpc"
    )
    expect(scrubbed.request.cookies).toBeUndefined()
    expect(scrubbed.request.data).toBeUndefined()
    expect(scrubbed.request.query_string).toBe("utm_source=meta")
    expect(scrubbed.request.headers).toEqual({ "user-agent": "Mozilla/5.0" })
    expect(scrubbed.exception.values[0]?.value).not.toContain("AB1234567")
    expect(scrubbed.breadcrumbs[0]?.message).toContain("[REDACTED_TOKEN]")
    expect(scrubbed.breadcrumbs[0]?.data.from).toBe("/documents/[redacted]")
    expect(scrubbed.breadcrumbs[0]?.data.to).toBe("/voucher/[redacted]")
    expect(scrubbed.breadcrumbs[0]?.data.passportNumber).toBe("[REDACTED]")
  })

  it("AC-2: configures /ingest US/EU PostHog rewrites, CSP worker-src + _vercel/ingest exclusions, and DSN-locked POST /api/monitoring", async () => {
    const usConfig = buildNextConfig({ NODE_ENV: "development" })
    expect(usConfig.skipTrailingSlashRedirect).toBe(true)
    const usRewrites = await usConfig.rewrites!()
    // covers: AC-7
    expect(usRewrites).toEqual([
      {
        source: "/:key([A-Za-z0-9-]{16,128}).txt",
        destination: "/api/indexnow-key?key=:key",
      },
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ])

    const euConfig = buildNextConfig({
      NODE_ENV: "development",
      NEXT_PUBLIC_POSTHOG_REGION: "eu",
    })
    const euRewrites = await euConfig.rewrites!()
    // covers: AC-7
    expect(euRewrites).toEqual([
      {
        source: "/:key([A-Za-z0-9-]{16,128}).txt",
        destination: "/api/indexnow-key?key=:key",
      },
      {
        source: "/ingest/static/:path*",
        destination: "https://eu-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://eu.i.posthog.com/:path*",
      },
    ])

    const res = proxy(new NextRequest("https://alramlahtravels.com/"))
    const csp = res.headers.get("Content-Security-Policy") ?? ""
    expect(csp).toContain("worker-src 'self' blob:")
    expect(csp).toContain("https://va.vercel-scripts.com")
    expect(proxyMatcherConfig.matcher[0]).toContain("_vercel|ingest")

    // Test POST /api/monitoring tunnel guards
    const prevPublicDsn = process.env.NEXT_PUBLIC_SENTRY_DSN
    const prevServerDsn = process.env.SENTRY_DSN
    try {
      delete process.env.NEXT_PUBLIC_SENTRY_DSN
      delete process.env.SENTRY_DSN

      // 1. Dormant when DSN is unset -> 204
      const dormantRes = await postMonitoringTunnel(
        new NextRequest("https://alramlahtravels.com/api/monitoring", {
          method: "POST",
          body: '{"dsn":"https://abc@o1.ingest.us.sentry.io/123"}\n{}',
        })
      )
      expect(dormantRes.status).toBe(204)

      // 2. Active DSN: blocks foreign DSNs (403), oversized payloads (413), and forwards exact match (200)
      process.env.NEXT_PUBLIC_SENTRY_DSN =
        "https://pubKey123@o45000.ingest.us.sentry.io/987654"

      const foreignRes = await postMonitoringTunnel(
        new NextRequest("https://alramlahtravels.com/api/monitoring", {
          method: "POST",
          body: '{"dsn":"https://attackerKey@o99999.ingest.us.sentry.io/111111"}\n{"type":"event"}',
        })
      )
      expect(foreignRes.status).toBe(403)

      const oversizedBody = "x".repeat(MAX_SENTRY_ENVELOPE_BYTES + 128)
      const oversizedRes = await postMonitoringTunnel(
        new NextRequest("https://alramlahtravels.com/api/monitoring", {
          method: "POST",
          body: oversizedBody,
        })
      )
      expect(oversizedRes.status).toBe(413)

      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response("{}", { status: 200 }))

      const validEnvelope =
        '{"dsn":"https://pubKey123@o45000.ingest.us.sentry.io/987654"}\n{"type":"event"}\n{"message":"ok"}'
      const validRes = await postMonitoringTunnel(
        new NextRequest("https://alramlahtravels.com/api/monitoring", {
          method: "POST",
          body: validEnvelope,
        })
      )
      expect(validRes.status).toBe(200)
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://o45000.ingest.us.sentry.io/api/987654/envelope/",
        expect.objectContaining({ method: "POST" })
      )
    } finally {
      if (prevPublicDsn === undefined) {
        delete process.env.NEXT_PUBLIC_SENTRY_DSN
      } else {
        process.env.NEXT_PUBLIC_SENTRY_DSN = prevPublicDsn
      }
      if (prevServerDsn === undefined) {
        delete process.env.SENTRY_DSN
      } else {
        process.env.SENTRY_DSN = prevServerDsn
      }
    }
  })

  it("AC-3 & AC-4: renders VercelTelemetry & PostHogPublicProvider SSR-safely, enforces non-PII funnel properties, and keeps worker Sentry dormant without DSN", async () => {
    expect(
      parseSentryDsn("https://key1@o100.ingest.us.sentry.io/4242")
    ).toEqual({
      protocol: "https:",
      host: "o100.ingest.us.sentry.io",
      projectId: "4242",
      publicKey: "key1",
    })
    expect(parseSentryDsn("")).toBeNull()
    expect(parseSentryDsn("http://insecure@sentry.io/123")).toBeNull()

    const vercelHtml = renderToStaticMarkup(
      React.createElement(VercelTelemetry)
    )
    expect(vercelHtml).toBe("")

    const posthogHtml = renderToStaticMarkup(
      React.createElement(PostHogPublicProvider)
    )
    expect(posthogHtml).toBe("")

    // Worker Sentry is a safe no-op when DSN is unset
    const capturedWithoutDsn = await captureWorkerException(
      new Error("Worker test error"),
      { taskId: "sla-overdue-quote-monitor", runId: "run_1", attemptNumber: 3 }
    )
    expect(capturedWithoutDsn).toBe(false)

    // Verify trigger.config.ts stays free of next/* imports (`trigger/AGENTS.md`)
    const sentryWorkerSource = fs.readFileSync(
      path.join(WEB_DIR, "lib/observability/sentry-worker.ts"),
      "utf8"
    )
    expect(sentryWorkerSource).not.toMatch(/from\s+["']next\//)

    // Verify sanitizePublicAnalyticsProperties strips PII and wholesale net keys
    const sanitizedProps = sanitizePublicAnalyticsProperties({
      booking_source: "umrah_package",
      package_slug: "ramadan-economy",
      agreed_total_pkr: 540000,
      customerPhone: "+923001234567",
      customerEmail: "pilgrim@example.com",
      passportNumber: "PK123456",
      netQuadPkr: 480000,
      supplierName: "UpSky",
    })
    expect(sanitizedProps).toEqual({
      booking_source: "umrah_package",
      package_slug: "ramadan-economy",
      agreed_total_pkr: 540000,
    })

    // Verify trackPublicEvent capture & excluded-path blocking in simulated browser window
    const capturedEvents: Array<{
      name: string
      props?: Record<string, unknown>
    }> = []
    const prevWindow = globalThis.window
    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        writable: true,
        value: {
          location: { pathname: "/umrah-packages/from-lahore" },
          sessionStorage: {
            getItem: () =>
              JSON.stringify({
                utmSource: "meta",
                utmCampaign: "umrah_winter",
                landingPage: "/umrah-packages/from-lahore",
              }),
          },
        },
      })

      registerPublicAnalyticsCaptureHandler((name, props) => {
        capturedEvents.push({ name, props })
      })

      const ok = trackPublicEvent("booking_submitted", {
        booking_source: "umrah_package",
        package_slug: "15-days-economy",
        room_type: "quad",
        adults: 2,
        children: 1,
        infants: 0,
        agreed_total_pkr: 780000,
      })
      expect(ok).toBe(true)
      expect(capturedEvents).toHaveLength(1)
      expect(capturedEvents[0]).toEqual({
        name: "booking_submitted",
        props: expect.objectContaining({
          booking_source: "umrah_package",
          package_slug: "15-days-economy",
          agreed_total_pkr: 780000,
          utm_source: "meta",
          utm_campaign: "umrah_winter",
        }),
      })

      // Navigating to /documents/[token] blocks funnel events immediately
      ;(
        globalThis.window as { location: { pathname: string } }
      ).location.pathname = "/documents/tok_secret_abc"
      expect(
        trackPublicEvent("whatsapp_cta_clicked", {
          surface: "/documents/tok_secret_abc",
        })
      ).toBe(false)
      expect(capturedEvents).toHaveLength(1)
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        writable: true,
        value: prevWindow,
      })
    }
  })

  it("AC-5: validates optional observability env vars without blocking boot and exposes observability card in evaluateSystemConfigHealth", () => {
    const baseProdEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "production",
      DATABASE_URL:
        "postgresql://neondb_owner:pass@ep-prod.us-east-2.aws.neon.tech/neondb",
      DATABASE_URL_POOLED:
        "postgresql://neondb_owner:pass@ep-prod-pooler.us-east-2.aws.neon.tech/neondb",
      BETTER_AUTH_SECRET:
        "prod_high_entropy_signing_secret_0123456789abcdef_xyz",
      BETTER_AUTH_URL: "https://alramlahtravels.com",
      NEXT_PUBLIC_APP_URL: "https://alramlahtravels.com",
      ENCRYPTION_KEY:
        "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
      R2_ACCOUNT_ID: "acct_123",
      R2_ACCESS_KEY_ID: "ak_123",
      R2_SECRET_ACCESS_KEY: "sk_123",
      R2_BUCKET_NAME: "alramlah-public",
      TRIGGER_SECRET_KEY: "tr_prod_real_key_123",
      GOOGLE_GENERATIVE_AI_API_KEY: "AIzaRealKeyForProdValidationTest123456",
      RESEND_API_KEY: "re_real_prod_key_123456789",
    }

    // Boots cleanly in strict production even when PostHog & Sentry keys are unset
    const parsedWithoutObs = parseEnv(baseProdEnv)
    expect(parsedWithoutObs.NEXT_PUBLIC_POSTHOG_KEY).toBeUndefined()

    // Rejects non-HTTPS Sentry DSN when set in strict production
    expect(() =>
      parseEnv({
        ...baseProdEnv,
        NEXT_PUBLIC_SENTRY_DSN: "http://insecure@sentry.io/123",
      })
    ).toThrow(/NEXT_PUBLIC_SENTRY_DSN/)

    const partialHealth = evaluateSystemConfigHealth(baseProdEnv)
    const partialObs = partialHealth.subsystems.find(
      (s) => s.id === "observability"
    )
    expect(partialObs).toBeDefined()
    expect(partialObs?.status).toBe("partial")
    expect(partialObs?.ready).toBe(false)

    const readyHealth = evaluateSystemConfigHealth({
      ...baseProdEnv,
      NEXT_PUBLIC_POSTHOG_KEY: "phc_real_project_key_12345",
      NEXT_PUBLIC_SENTRY_DSN:
        "https://pubKey123@o45000.ingest.us.sentry.io/987654",
    })
    const readyObs = readyHealth.subsystems.find(
      (s) => s.id === "observability"
    )
    expect(readyObs?.status).toBe("ready")
    expect(readyObs?.ready).toBe(true)
  })

  it("blocks local E2E/CI/localhost Sentry leaks and drops /_not-found + /api/health noisy spans", () => {
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "production",
        appUrl: "http://127.0.0.1:3123",
      })
    ).toBe(false)
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "production",
        auditLocalFlag: "1",
      })
    ).toBe(false)
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "production",
        ciFlag: "true",
      })
    ).toBe(false)
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "production",
        appUrl: "https://alramlahtravels.com",
      })
    ).toBe(true)

    expect(
      isLocalSentryEvent({
        request: { url: "http://127.0.0.1:3123/admin/applications" },
      })
    ).toBe(true)
    expect(
      isLocalSentryEvent({
        request: { headers: { host: "localhost:3000" } },
      })
    ).toBe(true)
    expect(
      isLocalSentryEvent({
        request: { url: "https://alramlahtravels.com/group-tickets" },
      })
    ).toBe(false)

    expect(
      resolveSentryTracesSampleRate({ name: "GET /_not-found" }, 0.1)
    ).toBe(0)
    expect(
      resolveSentryTracesSampleRate({ name: "POST /_not-found" }, 0.1)
    ).toBe(0)
    expect(
      resolveSentryTracesSampleRate({ name: "GET /api/health" }, 0.1)
    ).toBe(0)
    expect(
      resolveSentryTracesSampleRate({ name: "POST /api/monitoring" }, 0.1)
    ).toBe(0)
    expect(
      resolveSentryTracesSampleRate({ name: "GET /group-tickets" }, 0.1)
    ).toBe(0.1)
  })
})
