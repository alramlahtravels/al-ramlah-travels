import * as Sentry from "@sentry/nextjs"
import {
  isLocalSentryEvent,
  isSentryCaptureEnabled,
  parseSentryDsn,
  resolveSentryTracesSampleRate,
  scrubSentryEventPii,
} from "@/lib/observability/privacy"

/**
 * Sentry Node.js Server Runtime Configuration (`Spec 0037`).
 */

const rawServerDsn =
  process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
const parsedServerDsn = parseSentryDsn(rawServerDsn)
const forceServerDevFlag =
  process.env.SENTRY_ENABLE_DEV || process.env.NEXT_PUBLIC_SENTRY_ENABLE_DEV
const serverSentryEnabled = isSentryCaptureEnabled({
  nodeEnv: process.env.NODE_ENV,
  vercelEnv: process.env.VERCEL_ENV,
  forceDevFlag: forceServerDevFlag,
  appUrl: process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL,
  ciFlag: process.env.CI,
  auditLocalFlag: process.env.AUDIT_E2E_LOCAL,
})

if (parsedServerDsn && serverSentryEnabled) {
  Sentry.init({
    dsn: rawServerDsn,
    enabled: true,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "production",
    tracesSampler: (ctx) => resolveSentryTracesSampleRate(ctx, 0.1),
    beforeSend(event) {
      const record = event as unknown as Record<string, unknown>
      if (forceServerDevFlag?.trim() !== "1" && isLocalSentryEvent(record)) {
        return null
      }
      return scrubSentryEventPii(record) as unknown as typeof event
    },
  })
}
