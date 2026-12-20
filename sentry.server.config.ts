import * as Sentry from "@sentry/nextjs"
import {
  isSentryCaptureEnabled,
  parseSentryDsn,
  scrubSentryEventPii,
} from "@/lib/observability/privacy"

/**
 * Sentry Node.js Server Runtime Configuration (`Spec 0037`).
 */

const rawServerDsn =
  process.env.SENTRY_DSN?.trim() || process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
const parsedServerDsn = parseSentryDsn(rawServerDsn)
const serverSentryEnabled = isSentryCaptureEnabled({
  nodeEnv: process.env.NODE_ENV,
  vercelEnv: process.env.VERCEL_ENV,
  forceDevFlag:
    process.env.SENTRY_ENABLE_DEV || process.env.NEXT_PUBLIC_SENTRY_ENABLE_DEV,
})

if (parsedServerDsn && serverSentryEnabled) {
  Sentry.init({
    dsn: rawServerDsn,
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
