"use client"

import { Analytics } from "@vercel/analytics/react"
import { SpeedInsights } from "@vercel/speed-insights/next"
import { sanitizeVercelAnalyticsEvent } from "@/lib/observability/privacy"

/**
 * Client-side Vercel Web Analytics & Speed Insights boundary (`Spec 0037`).
 *
 * Wraps `<Analytics />` and `<SpeedInsights />` inside a Client Component so
 * `beforeSend={sanitizeVercelAnalyticsEvent}` executes in the browser without
 * crossing the Next.js RSC serialization boundary:
 * - Drops `/admin/*`, `/documents/[token]`, `/voucher/[token]`, and `/quote/*` beacons (`null`).
 * - Strips sensitive query parameters (`?trackRef=`, `?token=`, `?phone=`, `?email=`) on public pages.
 */
const IS_VERCEL_RUNTIME = Boolean(process.env.NEXT_PUBLIC_VERCEL_ENV?.trim())

export function VercelTelemetry() {
  if (!IS_VERCEL_RUNTIME) {
    return null
  }

  return (
    <>
      <Analytics beforeSend={sanitizeVercelAnalyticsEvent} />
      <SpeedInsights beforeSend={sanitizeVercelAnalyticsEvent} />
    </>
  )
}
