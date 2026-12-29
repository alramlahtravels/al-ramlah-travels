import * as Sentry from "@sentry/nextjs"
import type { Instrumentation } from "next"
import { parseEnv } from "@/lib/env"
import { logger } from "@/lib/logger"
import {
  isLocalOriginOrHost,
  isSentryCaptureEnabled,
  parseSentryDsn,
  redactSensitiveUrl,
} from "@/lib/observability/privacy"

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    parseEnv(process.env)
    await import("./sentry.server.config")
    logger.info("Al Ramlah Travels server runtime initialized", {
      nodeEnv: process.env.NODE_ENV ?? "development",
      runtime: process.env.NEXT_RUNTIME,
    })
  } else if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config")
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
  context
) => {
  const digest =
    err && typeof err === "object" && "digest" in err
      ? String((err as { digest?: unknown }).digest)
      : undefined

  const safePath = redactSensitiveUrl(request.path)

  logger.error("Unhandled Next.js request error", {
    digest,
    method: request.method,
    path: safePath,
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
    renderSource: context.renderSource,
    error: err,
  })

  const forceDevFlag =
    process.env.SENTRY_ENABLE_DEV || process.env.NEXT_PUBLIC_SENTRY_ENABLE_DEV
  const rawHostHeader = request.headers?.host
  const requestHost = Array.isArray(rawHostHeader)
    ? rawHostHeader[0]
    : rawHostHeader

  if (
    isSentryCaptureEnabled({
      nodeEnv: process.env.NODE_ENV,
      vercelEnv: process.env.VERCEL_ENV,
      forceDevFlag,
      appUrl: process.env.NEXT_PUBLIC_APP_URL || process.env.BETTER_AUTH_URL,
      ciFlag: process.env.CI,
      auditLocalFlag: process.env.AUDIT_E2E_LOCAL,
    }) &&
    (forceDevFlag?.trim() === "1" || !isLocalOriginOrHost(requestHost)) &&
    parseSentryDsn(
      process.env.SENTRY_DSN?.trim() ||
        process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()
    )
  ) {
    Sentry.captureRequestError(err, { ...request, path: safePath }, context)
  }
}
