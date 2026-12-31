import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { after, describe, it } from "node:test"
import { inArray } from "drizzle-orm"
import { NextRequest } from "next/server"
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external"
import type { WorkStore } from "next/dist/server/app-render/work-async-storage.external"
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external"
import type { RequestStore } from "next/dist/server/app-render/work-unit-async-storage.external"
import { HeadersAdapter } from "next/dist/server/web/spec-extension/adapters/headers"
import {
  MutableRequestCookiesAdapter,
  RequestCookiesAdapter,
} from "next/dist/server/web/spec-extension/adapters/request-cookies"
import { RequestCookies } from "next/dist/server/web/spec-extension/cookies"
import { assertAuditSafeEnvironment } from "../../helpers/audit-guard"
import { closeDatabasePool, db } from "../../../db"
import * as schema from "../../../db/schema"
import { provisionStaffAccountInternal } from "../../../lib/auth"
import { POST as authPostHandler } from "../../../app/api/auth/[...all]/route"
import AdminSettingsPage from "../../../app/admin/(dashboard)/settings/page"
import {
  maskSecretLast4,
  resolveSettingsTab,
} from "../../../components/admin/settings/safe-settings-dto"

if (process.env.NODE_ENV === "test") {
  for (const key of [
    "OPENROUTER_API_KEY",
    "GEMINI_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
    "OPENAI_API_KEY",
  ]) {
    process.env[key] = ""
  }
}
assertAuditSafeEnvironment()

async function signInAndExtractCookie(email: string, password: string): Promise<string> {
  const req = new NextRequest("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "x-forwarded-for": `198.51.100.${Math.floor(Math.random() * 200) + 10}`,
    },
    body: JSON.stringify({ email, password }),
  })
  const res = await authPostHandler(req)
  assert.equal(res.status, 200, `Expected 200 on sign-in for ${email}`)
  const setCookieHeaders = res.headers.getSetCookie()
  assert.ok(setCookieHeaders.length > 0, "Expected Better Auth session Set-Cookie")
  return setCookieHeaders
    .map((raw) => raw.split(";")[0]?.trim() ?? "")
    .filter(Boolean)
    .join("; ")
}

async function runInNextRenderContext<T>(
  cookieHeader: string,
  fn: () => Promise<T>
): Promise<T> {
  const rawHeaders = new Headers({
    cookie: cookieHeader,
    host: "localhost:3000",
    "x-forwarded-for": "127.0.0.1",
  })
  const sealedHeaders = HeadersAdapter.seal(rawHeaders)
  const reqCookies = new RequestCookies(rawHeaders)
  const sealedCookies = RequestCookiesAdapter.seal(reqCookies)
  const mutableCookies = MutableRequestCookiesAdapter.wrap(reqCookies)

  const workStore = {
    page: "/admin/(dashboard)/settings/page",
    route: "/admin/settings",
    incrementalCache: {} as WorkStore["incrementalCache"],
    cacheLifeProfiles: {
      default: { stale: 300, revalidate: 900, expire: 31536000 },
    },
    useCacheTimeout: 300_000,
    durableUseCacheEntries: false,
    staticPageGenerationTimeout: 60,
    afterContext: undefined as unknown as WorkStore["afterContext"],
    previouslyRevalidatedTags: [],
    requestStartTime: performance.timeOrigin + performance.now(),
    refreshTagsByCacheKind: new Map(),
    shouldTrackFetchMetrics: false,
    clientComponentLoadTracker: undefined,
    deploymentId: "test-deployment",
    buildId: "test-build",
    cacheComponentsEnabled: false,
    validationLevel: "warning",
    runInCleanSnapshot: (fn, ...args) => fn(...args),
    reactServerErrorsByDigest: new Map(),
  } satisfies WorkStore

  const requestStore = {
    type: "request",
    phase: "render",
    implicitTags: { tags: [], expirationsByCacheKind: new Map() },
    url: { pathname: "/admin/settings", search: "?tab=agency" },
    headers: sealedHeaders,
    cookies: sealedCookies,
    mutableCookies,
    userspaceMutableCookies: mutableCookies,
    draftMode: { isEnabled: false } as RequestStore["draftMode"],
    rootParams: {},
    resumeDataCache: null,
  } satisfies RequestStore

  return workAsyncStorage.run(workStore, () =>
    workUnitAsyncStorage.run(requestStore, fn)
  )
}

describe("F-ADMIN T-038: Settings Hub Secret Redaction & Default Tab (Spec 0077)", () => {
  const createdUserIds: string[] = []

  after(async () => {
    if (createdUserIds.length > 0) {
      await db
        .delete(schema.session)
        .where(inArray(schema.session.userId, createdUserIds))
      await db
        .delete(schema.account)
        .where(inArray(schema.account.userId, createdUserIds))
      await db
        .delete(schema.user)
        .where(inArray(schema.user.id, createdUserIds))
    }
    await closeDatabasePool()
  })

  it("T-038a: maskSecretLast4 masks secret strings and resolveSettingsTab defaults cleanly to agency", () => {
    assert.equal(maskSecretLast4("CANARY_VERIFY_9481"), "••••••••9481")
    assert.equal(maskSecretLast4("short"), "••••••••")
    assert.equal(maskSecretLast4(""), null)
    assert.equal(resolveSettingsTab(undefined), "agency")
    assert.equal(resolveSettingsTab("connections"), "agency")
    assert.equal(resolveSettingsTab("social"), "agency")
    assert.equal(resolveSettingsTab("health"), "health")
    assert.equal(resolveSettingsTab("staff"), "staff")
    assert.equal(resolveSettingsTab("audit-logs"), "audit-logs")
  })

  it("T-038b: AdminSettingsPage RSC renders safe props with zero socialIntegrations prop or secret values", async () => {
    const suffix = crypto.randomBytes(4).toString("hex")
    const adminEmail = `f-admin-t038-${suffix}@alramlahtravels.com`
    const adminPassword = `FAdmin!${crypto.randomBytes(8).toString("hex")}`

    const adminUser = await provisionStaffAccountInternal({
      email: adminEmail,
      password: adminPassword,
      name: "F-ADMIN Secret Redaction Inspector",
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(adminUser.id)

    const cookieHeader = await signInAndExtractCookie(adminEmail, adminPassword)

    const element = await runInNextRenderContext(cookieHeader, () =>
      AdminSettingsPage({
        searchParams: Promise.resolve({}),
      })
    )

    const serializedElementProps = JSON.stringify(element.props)
    assert.ok(
      !serializedElementProps.includes("socialIntegrations"),
      "AdminSettingsPage must not serialize socialIntegrations after Spec 0077 decommission"
    )
    assert.ok(
      !serializedElementProps.includes("social_oauth"),
      "ConfigHealth must not include social_oauth after Spec 0077 decommission"
    )
  })
})
