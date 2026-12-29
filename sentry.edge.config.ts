import * as Sentry from "@sentry/nextjs"
import {
  isLocalSentryEvent,
  isSentryCaptureEnabled,
  parseSentryDsn,
  resolveSentryTracesSampleRate,
  scrubSentryEventPii,
} from "@/lib/observability/privacy"

/**
 * Sentry Edge Runtime Configuration (`Spec 0037`).
 */

const rawEdgeDsn =
  process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
const parsedEdgeDsn = parseSentryDsn(rawEdgeDsn)
const forceEdgeDevFlag =
  process.env.SENTRY_ENABLE_DEV || process.env.NEXT_PUBLIC_SENTRY_ENABLE_DEV
const edgeSentryEnabled = isSentryCaptureEnabled({
  nodeEnv: process.env.NODE_ENV,
  vercelEnv: process.env.VERCEL_ENV,
  forceDevFlag: forceEdgeDevFlag,
  appUrl: process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL,
  ciFlag: process.env.CI,
  auditLocalFlag: process.env.AUDIT_E2E_LOCAL,
})

if (parsedEdgeDsn && edgeSentryEnabled) {
  Sentry.init({
    dsn: rawEdgeDsn,
    enabled: true,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "production",
    tracesSampler: (ctx) => resolveSentryTracesSampleRate(ctx, 0.1),
    beforeSend(event) {
      const record = event as unknown as Record<string, unknown>
      if (forceEdgeDevFlag?.trim() !== "1" && isLocalSentryEvent(record)) {
        return null
      }
      return scrubSentryEventPii(record) as unknown as typeof event
    },
  })
}
