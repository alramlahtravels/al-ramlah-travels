import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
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
import {
  account as accountTable,
  session as sessionTable,
  user as userTable,
} from "../../../db/schema/auth"
import { suppliers } from "../../../db/schema/suppliers"
import { POST as authPostHandler } from "../../../app/api/auth/[...all]/route"
import {
  getTaskRunProgressAction,
  listActiveRunsByTagsAction,
  mintBatchRealtimePublicTokenAction,
  mintRealtimeRunPublicTokenAction,
  mintRealtimeTagPublicTokenAction,
} from "../../../app/actions/trigger-realtime"
import { provisionStaffAccountInternal } from "../../../lib/auth"
import { isValidRealtimeTagFormat } from "../../../lib/trigger/realtime-scoping"
import {
  clearLocalRunProgressForTests,
  getLocalRunProgressSnapshot,
  setLocalRunProgressSnapshot,
} from "../../../trigger/metadata"

assertAuditSafeEnvironment()

async function signInAndExtractCookie(
  email: string,
  password: string
): Promise<string> {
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
  assert.equal(res.status, 200, `Expected 200 sign-in for ${email}`)
  const setCookieHeaders = res.headers.getSetCookie()
  assert.ok(setCookieHeaders.length > 0, "Expected session Set-Cookie header")
  return setCookieHeaders
    .map((raw) => raw.split(";")[0]?.trim() ?? "")
    .filter(Boolean)
    .join("; ")
}

async function runServerActionWithCookie<T>(
  cookieHeader: string,
  fn: () => Promise<T>
): Promise<T> {
  const rawHeaders = new Headers({
    ...(cookieHeader ? { cookie: cookieHeader } : {}),
    host: "localhost:3000",
    "x-forwarded-for": "203.0.113.77",
  })
  const sealedHeaders = HeadersAdapter.seal(rawHeaders)
  const reqCookies = new RequestCookies(rawHeaders)
  const sealedCookies = RequestCookiesAdapter.seal(reqCookies)
  const mutableCookies = MutableRequestCookiesAdapter.wrap(reqCookies, () => {})

  const workStore: WorkStore = {
    page: "/admin/(dashboard)/studio/page",
    route: "/admin/studio",
    incrementalCache: {} as WorkStore["incrementalCache"],
    cacheLifeProfiles: {
      default: { stale: 300, revalidate: 900, expire: 31536000 },
    },
    useCacheTimeout: 300_000,
    durableUseCacheEntries: false,
    staticPageGenerationTimeout: 60,
    afterContext: undefined as unknown as WorkStore["afterContext"],
    previouslyRevalidatedTags: [],
    pendingRevalidatedTags: [],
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
  }

  const requestStore: RequestStore = {
    type: "request",
    phase: "action",
    implicitTags: { tags: [], expirationsByCacheKind: new Map() },
    url: { pathname: "/admin/desk", search: "" },
    headers: sealedHeaders,
    cookies: sealedCookies,
    mutableCookies,
    userspaceMutableCookies: mutableCookies,
    draftMode: { isEnabled: false } as RequestStore["draftMode"],
    rootParams: {},
    resumeDataCache: null,
  }

  return workAsyncStorage.run(workStore, () =>
    workUnitAsyncStorage.run(requestStore, fn)
  )
}

describe("F-JOBS T-090 (Spec 0077): Realtime Tag/Entity Authorization, Scoped localProgressStore & Zero Worker next/cache Imports", () => {
  const createdUserIds: string[] = []
  const createdSupplierIds: string[] = []

  after(async () => {
    clearLocalRunProgressForTests()
    if (createdSupplierIds.length > 0) {
      await db
        .delete(suppliers)
        .where(inArray(suppliers.id, createdSupplierIds))
    }
    if (createdUserIds.length > 0) {
      await db
        .delete(sessionTable)
        .where(inArray(sessionTable.userId, createdUserIds))
      await db
        .delete(accountTable)
        .where(inArray(accountTable.userId, createdUserIds))
      await db.delete(userTable).where(inArray(userTable.id, createdUserIds))
    }
    await closeDatabasePool()
  })

  it("validates tag format (vendor-sync: only after Spec 0077) and enforces requireAdmin + super_admin vendor-sync RBAC", async () => {
    assert.equal(isValidRealtimeTagFormat("vendor-sync:all"), true)
    assert.equal(
      isValidRealtimeTagFormat(`social-post:${crypto.randomUUID()}`),
      false
    )
    assert.equal(isValidRealtimeTagFormat("*"), false)
    assert.equal(isValidRealtimeTagFormat("ADMIN:ALL"), false)
    assert.equal(isValidRealtimeTagFormat("unallowlisted:12345"), false)
    assert.equal(isValidRealtimeTagFormat("vendor-sync:bad space"), false)
    assert.equal(isValidRealtimeTagFormat("a".repeat(125)), false)

    const unauthRes = await runServerActionWithCookie("", () =>
      listActiveRunsByTagsAction(["vendor-sync:all"])
    )
    assert.equal(unauthRes.success, false)
    assert.match(unauthRes.error ?? "", /Unauthorized/i)

    const suffix = crypto.randomUUID().slice(0, 8)
    const password = `StrongPass!${suffix}99`
    const staffEmail = `fjobs-staff-${suffix}@alramlahtravels.test`
    const adminEmail = `fjobs-admin-${suffix}@alramlahtravels.test`

    const staffUser = await provisionStaffAccountInternal({
      name: "F-JOBS Staff Consultant",
      email: staffEmail,
      password,
      role: "staff",
      mustChangePassword: false,
    })
    createdUserIds.push(staffUser.id)

    const superAdminUser = await provisionStaffAccountInternal({
      name: "F-JOBS Super Admin",
      email: adminEmail,
      password,
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(superAdminUser.id)

    const staffCookie = await signInAndExtractCookie(staffEmail, password)
    const adminCookie = await signInAndExtractCookie(adminEmail, password)

    const badPrefixRes = await runServerActionWithCookie(staffCookie, () =>
      listActiveRunsByTagsAction(["secret-internal:token-dump"])
    )
    assert.equal(badPrefixRes.success, false)
    assert.match(badPrefixRes.error ?? "", /Forbidden/i)

    const [supplier] = await db
      .insert(suppliers)
      .values({
        name: `RT Supplier ${suffix}`,
        slug: `rt-sup-${suffix}`,
        codePrefix: `RT${suffix.slice(0, 4).toUpperCase()}`,
        vendorAdapter: "manual",
      })
      .returning({ id: suppliers.id })
    createdSupplierIds.push(supplier.id)

    const staffVendorTagRes = await runServerActionWithCookie(
      staffCookie,
      () => mintRealtimeTagPublicTokenAction([`vendor-sync:${supplier.id}`])
    )
    assert.equal(staffVendorTagRes.success, false)
    assert.match(staffVendorTagRes.error ?? "", /Super Administrator/i)

    const adminVendorTagRes = await runServerActionWithCookie(
      adminCookie,
      () => mintRealtimeTagPublicTokenAction([`vendor-sync:${supplier.id}`])
    )
    assert.equal(adminVendorTagRes.success, true)

    const scopedRunId = `inline_vendor-sync_${suffix}`
    setLocalRunProgressSnapshot(
      scopedRunId,
      {
        stage: "persisting_db",
        progress: 50,
        label: "Syncing...",
        detail: "Syncing...",
        updatedAt: new Date().toISOString(),
      },
      { taskType: "vendor-sync", entityId: supplier.id }
    )

    const syncProgress = await runServerActionWithCookie(staffCookie, () =>
      getTaskRunProgressAction(scopedRunId)
    )
    assert.equal(syncProgress.success, true)

    const latestRes = await runServerActionWithCookie(staffCookie, () =>
      mintRealtimeRunPublicTokenAction("latest")
    )
    assert.equal(latestRes.success, false)

    const oversizedBatch = Array.from(
      { length: 26 },
      (_, i) => `inline_run_batch_${i}`
    )
    const batchRes = await runServerActionWithCookie(staffCookie, () =>
      mintBatchRealtimePublicTokenAction(oversizedBatch)
    )
    assert.equal(batchRes.success, false)
    assert.match(batchRes.error ?? "", /25/)
  })

  it("keys localProgressStore strictly by (taskType, entityId, runId) and never leaks global 'latest' snapshots across entities", () => {
    clearLocalRunProgressForTests()

    const entityA = crypto.randomUUID()
    const entityB = crypto.randomUUID()
    const runA = "inline_pub_run_a"
    const runB = "inline_pub_run_b"

    setLocalRunProgressSnapshot(
      runA,
      {
        stage: "persisting_db",
        progress: 30,
        label: "Syncing A",
        detail: "Entity A snapshot",
        updatedAt: new Date().toISOString(),
      },
      { taskType: "vendor-sync", entityId: entityA }
    )

    setLocalRunProgressSnapshot(
      runB,
      {
        stage: "persisting_db",
        progress: 80,
        label: "Syncing B",
        detail: "Entity B snapshot",
        updatedAt: new Date().toISOString(),
      },
      { taskType: "vendor-sync", entityId: entityB }
    )

    assert.equal(getLocalRunProgressSnapshot(""), null)
    assert.equal(getLocalRunProgressSnapshot("latest"), null)

    const snapA = getLocalRunProgressSnapshot(runA, {
      taskType: "vendor-sync",
      entityId: entityA,
    })
    const snapB = getLocalRunProgressSnapshot(runB, {
      taskType: "vendor-sync",
      entityId: entityB,
    })
    assert.equal(snapA?.detail, "Entity A snapshot")
    assert.equal(snapB?.detail, "Entity B snapshot")

    const crossLeakAttempt = getLocalRunProgressSnapshot(runA, {
      taskType: "vendor-sync",
      entityId: entityB,
    })
    assert.equal(crossLeakAttempt, null)
  })

  it("contains zero next/cache (revalidatePath / revalidateTag) or 'use server' action imports across all trigger/*.task.ts files", async () => {
    const triggerDir = path.join(process.cwd(), "trigger")
    const entries = await readdir(triggerDir)
    const taskFiles = entries.filter((f) => f.endsWith(".task.ts"))
    assert.ok(taskFiles.length >= 1)

    for (const file of taskFiles) {
      const content = await readFile(path.join(triggerDir, file), "utf8")
      assert.equal(
        /next\/cache|revalidatePath|revalidateTag/.test(content),
        false,
        `trigger/${file} must NOT import next/cache`
      )
      assert.equal(
        /@\/app\/actions\//.test(content),
        false,
        `trigger/${file} must NOT import 'use server' modules`
      )
    }
  })
})
