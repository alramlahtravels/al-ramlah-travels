import * as Sentry from "@sentry/nextjs"
import {
  isSentryCaptureEnabled,
  parseSentryDsn,
  scrubSentryEventPii,
} from "@/lib/observability/privacy"

/**
 * Next.js 16 Client-Side Sentry Instrumentation (`Spec 0037`).
 *
 * - Loaded automatically by Next.js 16 (`instrumentation-client.ts` convention).
 * - Stays cleanly dormant when `NEXT_PUBLIC_SENTRY_DSN` is unset or during local `development`
 *   (unless `NEXT_PUBLIC_SENTRY_ENABLE_DEV=1` is set) so localhost dev runs never pollute Sentry.
 * - Routes envelopes through our DSN-verified first-party `/api/monitoring` tunnel (`'self'` CSP).
 * - Keeps Replay OFF (PostHog owns masked public session replay) and scrubs all PII & URL tokens.
 */

const parsedClientDsn = parseSentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN)
const clientSentryEnabled = isSentryCaptureEnabled({
  nodeEnv: process.env.NODE_ENV,
  vercelEnv: process.env.NEXT_PUBLIC_VERCEL_ENV,
  forceDevFlag: process.env.NEXT_PUBLIC_SENTRY_ENABLE_DEV,
})

if (parsedClientDsn && clientSentryEnabled) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN?.trim(),
    enabled: true,
    tunnel: "/api/monitoring",
    environment:
      process.env.NEXT_PUBLIC_VERCEL_ENV ||
      process.env.NODE_ENV ||
      "production",
    tracesSampleRate: 0.1,
    beforeSend(event) {
      return scrubSentryEventPii(
        event as unknown as Record<string, unknown>
      ) as unknown as typeof event
    },
  })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
