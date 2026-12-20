import * as Sentry from "@sentry/nextjs"
import {
  isSentryCaptureEnabled,
  parseSentryDsn,
  scrubSentryEventPii,
} from "@/lib/observability/privacy"

/**
 * Sentry Edge Runtime Configuration (`Spec 0037`).
 */

const rawEdgeDsn =
  process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
const parsedEdgeDsn = parseSentryDsn(rawEdgeDsn)
const edgeSentryEnabled = isSentryCaptureEnabled({
  nodeEnv: process.env.NODE_ENV,
  vercelEnv: process.env.VERCEL_ENV,
  forceDevFlag:
    process.env.SENTRY_ENABLE_DEV || process.env.NEXT_PUBLIC_SENTRY_ENABLE_DEV,
})

if (parsedEdgeDsn && edgeSentryEnabled) {
  Sentry.init({
    dsn: rawEdgeDsn,
    enabled: true,
    environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "production",
    tracesSampleRate: 0.1,
    beforeSend(event) {
      return scrubSentryEventPii(
        event as unknown as Record<string, unknown>
      ) as unknown as typeof event
    },
  })
}
