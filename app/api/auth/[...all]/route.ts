import { eq } from "drizzle-orm"
import { toNextJsHandler } from "better-auth/next-js"
import { NextRequest, NextResponse } from "next/server"
import { db } from "@/db"
import { user as userTable } from "@/db/schema/auth"
import { recordAuditLog } from "@/lib/audit-log"
import { auth } from "@/lib/auth"
import { extractClientIp, getTrustedProxyIpHeaders } from "@/lib/rate-limit"

const handler = toNextJsHandler(auth)

function isPublicSignUpRoute(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "").toLowerCase()
  return (
    normalized === "/api/auth/sign-up" ||
    normalized.startsWith("/api/auth/sign-up/")
  )
}

function sanitizeAuthHeaders(request: NextRequest): {
  sanitizedHeaders: Headers
  clientIp: string
  shouldRebuildRequest: boolean
} {
  const sanitizedHeaders = new Headers(request.headers)
  const hadClientTrustedIpHeader = sanitizedHeaders.has("x-trusted-client-ip")
  sanitizedHeaders.delete("x-trusted-client-ip")

  const clientIp = extractClientIp(sanitizedHeaders)
  const needsSynthesizedTrustedHeader = getTrustedProxyIpHeaders().length === 0

  if (needsSynthesizedTrustedHeader) {
    sanitizedHeaders.set("x-trusted-client-ip", clientIp)
  }

  return {
    sanitizedHeaders,
    clientIp,
    shouldRebuildRequest:
      needsSynthesizedTrustedHeader || hadClientTrustedIpHeader,
  }
}

async function prepareAuthRequest(request: NextRequest): Promise<{
  forwardedRequest: NextRequest
  sanitizedHeaders: Headers
  clientIp: string
}> {
  const { sanitizedHeaders, clientIp, shouldRebuildRequest } =
    sanitizeAuthHeaders(request)

  if (!shouldRebuildRequest) {
    return { forwardedRequest: request, sanitizedHeaders, clientIp }
  }

  // Pass a URL string (not the NextRequest instance) to avoid Node 24 / undici
  // private `#state` brand-check failures inside `super(input, init)`.
  const method = request.method.toUpperCase()
  const hasBody = method !== "GET" && method !== "HEAD"
  const body = hasBody ? await request.arrayBuffer() : undefined
  if (hasBody && body && body.byteLength > 0) {
    sanitizedHeaders.delete("transfer-encoding")
    sanitizedHeaders.set("content-length", String(body.byteLength))
  }

  const forwardedRequest = new NextRequest(request.url, {
    method: request.method,
    headers: sanitizedHeaders,
    ...(hasBody && body && body.byteLength > 0 ? { body } : {}),
  })

  return { forwardedRequest, sanitizedHeaders, clientIp }
}

export async function GET(request: NextRequest): Promise<Response> {
  if (isPublicSignUpRoute(request.nextUrl.pathname)) {
    return NextResponse.json(
      {
        error: "Public account registration is disabled.",
        code: "SIGN_UP_DISABLED",
      },
      { status: 403 }
    )
  }
  const { forwardedRequest } = await prepareAuthRequest(request)
  return handler.GET(forwardedRequest)
}

export async function POST(request: NextRequest): Promise<Response> {
  const pathname = request.nextUrl.pathname

  // Defense-in-depth route-level block on public sign-up (`T-004`)
  if (isPublicSignUpRoute(pathname)) {
    const { clientIp } = sanitizeAuthHeaders(request)
    await recordAuditLog({
      action: "auth.public_signup_blocked",
      entityType: "auth_endpoint",
      entityId: pathname,
      ipAddress: clientIp,
    })

    return NextResponse.json(
      {
        error: "Public account registration is disabled.",
        code: "SIGN_UP_DISABLED",
      },
      { status: 403 }
    )
  }

  const { forwardedRequest, sanitizedHeaders, clientIp } =
    await prepareAuthRequest(request)

  const normalizedPath = pathname.replace(/\/+$/, "").toLowerCase()
  const isChangePasswordRoute = normalizedPath === "/api/auth/change-password"

  // Capture session BEFORE Better Auth runs `/change-password` because
  // `revokeOtherSessions: true` invalidates/rotates the incoming cookie token.
  let preChangeSession: Awaited<ReturnType<typeof auth.api.getSession>> = null
  if (isChangePasswordRoute) {
    try {
      preChangeSession = await auth.api.getSession({
        headers: sanitizedHeaders,
      })
    } catch {
      preChangeSession = null
    }
  }

  const response = await handler.POST(forwardedRequest)

  // Clear forced bootstrap password rotation flag after successful `/change-password`
  if (response.ok && isChangePasswordRoute) {
    try {
      let targetUserId = preChangeSession?.user?.id ?? null
      let targetUserRole = preChangeSession?.user?.role ?? undefined

      if (!targetUserId) {
        const cloned = (await response
          .clone()
          .json()
          .catch(() => null)) as {
          user?: { id?: string; role?: string }
        } | null
        if (cloned?.user?.id) {
          targetUserId = cloned.user.id
          targetUserRole = cloned.user.role
        }
      }

      if (targetUserId) {
        await db
          .update(userTable)
          .set({ mustChangePassword: false, updatedAt: new Date() })
          .where(eq(userTable.id, targetUserId))

        await recordAuditLog({
          actorId: targetUserId,
          actorRole: targetUserRole,
          action: "auth.password_changed",
          entityType: "user",
          entityId: targetUserId,
          ipAddress: clientIp,
        })
      }
    } catch {
      // Non-blocking post-hook
    }
  }

  return response
}
