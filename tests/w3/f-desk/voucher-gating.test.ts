import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { after, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"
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
import {
  issueApplicationVoucherTokenAction,
  recordApplicationPaymentAction,
  updateApplicationStatus,
  verifyApplicationPaymentAction,
} from "../../../app/actions/quotes"
import { evaluateAdminVoucherGate } from "../../../components/admin/applications/voucher-gate"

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
  assert.equal(res.status, 200)
  return res.headers
    .getSetCookie()
    .map((raw) => raw.split(";")[0]?.trim() ?? "")
    .filter(Boolean)
    .join("; ")
}

async function runAs<T>(cookieHeader: string, fn: () => Promise<T>): Promise<T> {
  const rawHeaders = new Headers({
    cookie: cookieHeader,
    host: "localhost:3000",
    "x-forwarded-for": "203.0.113.72",
  })
  const sealedHeaders = HeadersAdapter.seal(rawHeaders)
  const reqCookies = new RequestCookies(rawHeaders)
  const sealedCookies = RequestCookiesAdapter.seal(reqCookies)
  const mutableCookies = MutableRequestCookiesAdapter.wrap(reqCookies, () => {})

  const workStore: WorkStore = {
    page: "/admin/(dashboard)/applications/[id]/voucher/page",
    route: "/admin/applications/[id]/voucher",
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
    url: { pathname: "/admin/applications", search: "" },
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

describe("F-DESK T-023 (OD-04): Strict Confirmation Voucher Approval & Verified Deposit Gating", () => {
  const tag = crypto.randomBytes(4).toString("hex")
  const createdUserIds: string[] = []
  const createdAppIds: string[] = []

  after(async () => {
    if (createdAppIds.length > 0) {
      await db
        .delete(schema.applicationPayments)
        .where(inArray(schema.applicationPayments.applicationId, createdAppIds))
      await db
        .delete(schema.applications)
        .where(inArray(schema.applications.id, createdAppIds))
    }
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

  it("blocks unpaid, partially_paid, pending, quoted, rejected & cancelled dossiers and distinguishes DEPOSIT VERIFIED — BALANCE DUE from PAID IN FULL", async () => {
    // 1. Unit gate matrix across every non-approved status even if paid in full
    for (const nonApproved of [
      "pending_quote",
      "quoted",
      "revision_requested",
      "rejected",
      "cancelled",
    ]) {
      const gate = evaluateAdminVoucherGate({
        applicationStatus: nonApproved,
        quoteGrandTotalPkr: 900000,
        quoteDepositRequiredPkr: 300000,
        quoteAmountPaidPkr: 900000,
        quotePaymentStatus: "paid_in_full",
        verifiedPaymentsSumPkr: 900000,
      })
      assert.equal(gate.allowed, false, `Status ${nonApproved} must never unlock voucher`)
      if (!gate.allowed) {
        assert.equal(gate.reason, "unapproved_status")
      }
    }

    // 2. Approved + unpaid OR below deposit threshold -> blocked
    const unpaidApprovedGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      quoteGrandTotalPkr: 900000,
      quoteDepositRequiredPkr: 300000,
      quoteAmountPaidPkr: 0,
      quotePaymentStatus: "unpaid",
      verifiedPaymentsSumPkr: 0,
    })
    assert.equal(unpaidApprovedGate.allowed, false)

    const belowDepositGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      quoteGrandTotalPkr: 900000,
      quoteDepositRequiredPkr: 300000,
      quoteAmountPaidPkr: 150000,
      quotePaymentStatus: "partially_paid",
      verifiedPaymentsSumPkr: 150000,
    })
    assert.equal(belowDepositGate.allowed, false)
    if (!belowDepositGate.allowed) {
      assert.equal(belowDepositGate.reason, "awaiting_verified_deposit")
    }

    // 3. Approved + verified deposit -> DEPOSIT VERIFIED — BALANCE DUE (never PAID IN FULL!)
    const depositVerifiedGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      quoteGrandTotalPkr: 900000,
      quoteDepositRequiredPkr: 300000,
      quoteAmountPaidPkr: 300000,
      quotePaymentStatus: "deposit_paid",
      verifiedPaymentsSumPkr: 300000,
    })
    assert.equal(depositVerifiedGate.allowed, true)
    if (depositVerifiedGate.allowed) {
      assert.equal(depositVerifiedGate.paymentBanner, "DEPOSIT VERIFIED — BALANCE DUE")
      assert.equal(depositVerifiedGate.balanceDuePkr, 600000)
    }

    // 4. Approved + paid in full -> PAID IN FULL with 0 balance due
    const paidFullGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      quoteGrandTotalPkr: 900000,
      quoteDepositRequiredPkr: 300000,
      quoteAmountPaidPkr: 900000,
      quotePaymentStatus: "paid_in_full",
      verifiedPaymentsSumPkr: 900000,
    })
    assert.equal(paidFullGate.allowed, true)
    if (paidFullGate.allowed) {
      assert.equal(paidFullGate.paymentBanner, "PAID IN FULL")
      assert.equal(paidFullGate.balanceDuePkr, 0)
    }

    // 4b. Zero-deposit partial payment (PKR 1 of 900,000) MUST remain locked (AUD-05a)
    const zeroDepositPartialGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      quoteGrandTotalPkr: 900000,
      quoteDepositRequiredPkr: 0,
      quoteAmountPaidPkr: 1,
      quotePaymentStatus: "deposit_paid",
      verifiedPaymentsSumPkr: 1,
    })
    assert.equal(zeroDepositPartialGate.allowed, false)
    if (!zeroDepositPartialGate.allowed) {
      assert.equal(zeroDepositPartialGate.reason, "awaiting_verified_deposit")
    }

    // 5. Server Action integration: dual-role verification (`staff` pending -> `super_admin` verify) & revocation
    const staffEmail = `fdesk.t023.${tag}@audit.local`
    const staffPass = `VoucherPass!${tag}88`
    const staffUser = await provisionStaffAccountInternal({
      name: `Voucher Staff ${tag}`,
      email: staffEmail,
      password: staffPass,
      role: "staff",
      mustChangePassword: false,
    })
    createdUserIds.push(staffUser.id)
    const cookie = await signInAndExtractCookie(staffEmail, staffPass)

    const superEmail = `fdesk.t023.super.${tag}@audit.local`
    const superPass = `VoucherSuper!${tag}88`
    const superUser = await provisionStaffAccountInternal({
      name: `Voucher Super Admin ${tag}`,
      email: superEmail,
      password: superPass,
      role: "super_admin",
      mustChangePassword: false,
    })
    createdUserIds.push(superUser.id)
    const superCookie = await signInAndExtractCookie(superEmail, superPass)

    const [app] = await db
      .insert(schema.applications)
      .values({
        referenceNumber: `ART-T023-${tag.toUpperCase()}`,
        source: "custom_builder",
        presetMode: "complete_umrah",
        status: "quoted",
        customerName: "Voucher Test Pilgrim",
        customerPhone: "+923007778899",
        customerWhatsapp: "+923007778899",
        customerCity: "Islamabad",
        adults: 2,
        children: 0,
        infants: 0,
        bedAndSeatCount: 2,
        totalPassportCount: 2,
        includeVisa: true,
        includeFlights: true,
        includeHotels: true,
        includeTransport: true,
        includeZiyarat: false,
        agreedTotalPkr: 900000,
        depositRequiredPkr: 300000,
        amountPaidPkr: 0,
        paymentStatus: "unpaid",
      })
      .returning()
    createdAppIds.push(app.id)

    // Blocked while `quoted`
    const blockedUnapproved = await runAs(cookie, () =>
      issueApplicationVoucherTokenAction({ applicationId: app.id })
    )
    assert.equal(blockedUnapproved.success, false)
    if (!blockedUnapproved.success) {
      assert.equal(blockedUnapproved.code, "VOUCHER_LOCKED_UNAPPROVED")
    }

    // Approve while unpaid -> still blocked from voucher token issuance
    const approveRes = await runAs(cookie, () =>
      updateApplicationStatus({ applicationId: app.id, status: "approved" })
    )
    assert.equal(approveRes.success, true)

    const blockedUnpaid = await runAs(cookie, () =>
      issueApplicationVoucherTokenAction({ applicationId: app.id })
    )
    assert.equal(blockedUnpaid.success, false)
    if (!blockedUnpaid.success) {
      assert.equal(blockedUnpaid.code, "VOUCHER_LOCKED_UNPAID")
    }

    // Non-cash bank_transfer without receiptR2Key -> blocked with RECEIPT_REQUIRED_FOR_NON_CASH
    const missingReceiptRes = await runAs(cookie, () =>
      recordApplicationPaymentAction({
        applicationId: app.id,
        amountPkr: 300000,
        paymentMethod: "bank_transfer",
      })
    )
    assert.equal(missingReceiptRes.success, false)
    if (!missingReceiptRes.success) {
      assert.equal(missingReceiptRes.code, "RECEIPT_REQUIRED_FOR_NON_CASH")
    }

    // Staff records PKR 300,000 bank transfer with receipt -> remains unverified & voucher stays locked
    const staffDepositRes = await runAs(cookie, () =>
      recordApplicationPaymentAction({
        applicationId: app.id,
        amountPkr: 300000,
        paymentMethod: "bank_transfer",
        receiptR2Key: `receipts/${app.id}/dep.pdf`,
      })
    )
    assert.equal(staffDepositRes.success, true)
    if (!staffDepositRes.success) return
    assert.equal(staffDepositRes.verified, false)
    assert.equal(staffDepositRes.amountPaidPkr, 0)
    assert.equal(staffDepositRes.paymentStatus, "unpaid")
    assert.equal(staffDepositRes.voucherToken, null)

    const stillLockedPending = await runAs(cookie, () =>
      issueApplicationVoucherTokenAction({ applicationId: app.id })
    )
    assert.equal(stillLockedPending.success, false)
    if (!stillLockedPending.success) {
      assert.equal(stillLockedPending.code, "VOUCHER_LOCKED_UNPAID")
    }

    // Staff cannot verify their own payment entry
    await assert.rejects(
      () =>
        runAs(cookie, () =>
          verifyApplicationPaymentAction({
            applicationId: app.id,
            paymentId: staffDepositRes.paymentId,
          })
        ),
      /Forbidden|Super Admin/i
    )

    // Super Admin verifies deposit -> unlocks voucher token with DEPOSIT VERIFIED — BALANCE DUE
    const verifiedDepositRes = await runAs(superCookie, () =>
      verifyApplicationPaymentAction({
        applicationId: app.id,
        paymentId: staffDepositRes.paymentId,
      })
    )
    assert.equal(verifiedDepositRes.success, true)
    if (verifiedDepositRes.success) {
      assert.equal(verifiedDepositRes.amountPaidPkr, 300000)
      assert.equal(verifiedDepositRes.paymentStatus, "deposit_paid")
      assert.equal(verifiedDepositRes.balanceDuePkr, 600000)
    }

    const tokenIssued = await runAs(cookie, () =>
      issueApplicationVoucherTokenAction({ applicationId: app.id })
    )
    assert.equal(tokenIssued.success, true)
    if (tokenIssued.success) {
      assert.ok(tokenIssued.voucherToken.length >= 24)
      assert.equal(tokenIssued.paymentBanner, "DEPOSIT VERIFIED — BALANCE DUE")
      assert.equal(tokenIssued.balanceDuePkr, 600000)
    }

    // Super Admin records remaining PKR 600,000 -> auto-verifies & upgrades banner to PAID IN FULL
    const balanceRes = await runAs(superCookie, () =>
      recordApplicationPaymentAction({
        applicationId: app.id,
        amountPkr: 600000,
        paymentMethod: "bank_transfer",
        receiptR2Key: `receipts/${app.id}/final.pdf`,
      })
    )
    assert.equal(balanceRes.success, true)
    if (balanceRes.success) {
      assert.equal(balanceRes.verified, true)
      assert.equal(balanceRes.paymentStatus, "paid_in_full")
    }

    const tokenPaidFull = await runAs(cookie, () =>
      issueApplicationVoucherTokenAction({ applicationId: app.id })
    )
    assert.equal(tokenPaidFull.success, true)
    if (tokenPaidFull.success) {
      assert.equal(tokenPaidFull.paymentBanner, "PAID IN FULL")
      assert.equal(tokenPaidFull.balanceDuePkr, 0)
    }

    // Staff cannot cancel a paid booking; Super Admin cancellation marks refund_pending and revokes voucherToken
    const staffCancelRes = await runAs(cookie, () =>
      updateApplicationStatus({
        applicationId: app.id,
        status: "cancelled",
        reason: "Staff attempted paid cancellation",
      })
    )
    assert.equal(staffCancelRes.success, false)
    if (!staffCancelRes.success) {
      assert.equal(staffCancelRes.code, "PAID_CANCELLATION_REQUIRES_SUPER_ADMIN")
    }

    const cancelRes = await runAs(superCookie, () =>
      updateApplicationStatus({
        applicationId: app.id,
        status: "cancelled",
        reason: "Cancelled test",
      })
    )
    assert.equal(cancelRes.success, true)

    const [cancelledApp] = await db
      .select({
        voucherToken: schema.applications.voucherToken,
        paymentStatus: schema.applications.paymentStatus,
      })
      .from(schema.applications)
      .where(eq(schema.applications.id, app.id))
    assert.equal(
      cancelledApp.voucherToken,
      null,
      "Cancelling an approved booking must revoke its public voucher token"
    )
    assert.equal(cancelledApp.paymentStatus, "refund_pending")
  })
})
