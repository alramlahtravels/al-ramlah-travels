import crypto from "node:crypto"
import { describe, it, afterEach } from "node:test"
import assert from "node:assert/strict"
import { eq, inArray } from "drizzle-orm"
import { AbortTaskRunError } from "@trigger.dev/sdk"
import { db } from "../db"
import { applications } from "../db/schema"
import { scheduledMaintenanceQueue } from "../trigger/queues"
import {
  classifyTaskError,
  isNonRetryableTaskError,
  throwIfNonRetryable,
  rethrowAsTaskError,
} from "../trigger/errors"
import {
  updateTaskProgress,
  getLocalRunProgressSnapshot,
  setLocalRunProgressSnapshot,
  withLocalRunProgressScope,
} from "../trigger/metadata"
import {
  batchTriggerByIdOrInline,
  setTriggerSdkForTests,
} from "../trigger/dispatch"
import {
  piiAndMediaRetentionPurgeSchedule,
  slaOverdueQuoteMonitorSchedule,
  runSlaOverdueQuoteMonitor,
} from "../trigger/schedules.task"

describe("Spec 0012 / 0032 / 0077 — Trigger.dev v4 Hardening, Queues, Metadata & Maintenance Crons", () => {
  describe("classifyTaskError, isNonRetryableTaskError & throwIfNonRetryable", () => {
    it("throws AbortTaskRunError on permanent HTTP 400, 401, 403, 404, and 422 status errors", () => {
      for (const status of [400, 401, 403, 404, 422]) {
        const httpErr = Object.assign(new Error(`Upstream failed (${status})`), {
          status,
        })
        const classification = classifyTaskError(httpErr)
        assert.equal(classification.retryable, false)
        assert.equal(classification.statusCode, status)
        assert.equal(isNonRetryableTaskError(httpErr), true)

        assert.throws(
          () => throwIfNonRetryable(httpErr, `HttpTest_${status}`),
          (thrown: unknown) => {
            assert.ok(thrown instanceof AbortTaskRunError)
            assert.match(thrown.message, new RegExp(`HttpTest_${status}`))
            return true
          }
        )
      }
    })

    it("throws AbortTaskRunError on missing database records", () => {
      const missingRecordErr = new Error("Record rec_999 not found")
      const classification = classifyTaskError(missingRecordErr)
      assert.equal(classification.retryable, false)
      assert.equal(classification.reason, "missing_database_record")
      assert.equal(isNonRetryableTaskError(missingRecordErr), true)

      assert.throws(
        () => throwIfNonRetryable(missingRecordErr, "MaintenanceTask"),
        (thrown: unknown) => thrown instanceof AbortTaskRunError
      )
    })

    it("throws AbortTaskRunError on AES-256-GCM decryption failures", () => {
      const decryptErr = new Error(
        "Decryption failed: Token authentication tag mismatch or corrupted ciphertext."
      )
      const classification = classifyTaskError(decryptErr)
      assert.equal(classification.retryable, false)
      assert.equal(classification.reason, "aes_gcm_decryption_failure")

      assert.throws(
        () => throwIfNonRetryable(decryptErr, "Vault.decrypt"),
        (thrown: unknown) => thrown instanceof AbortTaskRunError
      )
    })

    it("throws AbortTaskRunError on revoked OAuth (invalid_grant and OAuthException 190)", () => {
      const invalidGrantErr = new Error(
        "OAuth token refresh failed: invalid_grant - Token has been expired or revoked."
      )
      const grantClass = classifyTaskError(invalidGrantErr)
      assert.equal(grantClass.retryable, false)
      assert.equal(grantClass.reason, "oauth_token_revoked")
      assert.throws(
        () => throwIfNonRetryable(invalidGrantErr, "OAuthRefresh"),
        (thrown: unknown) => thrown instanceof AbortTaskRunError
      )

      const oauth190Err = Object.assign(
        new Error("Error validating access token: Session has expired"),
        {
          code: 190,
          type: "OAuthException",
          httpStatus: 401,
        }
      )
      const oauth190Class = classifyTaskError(oauth190Err)
      assert.equal(oauth190Class.retryable, false)
      assert.equal(oauth190Class.reason, "oauth_token_revoked_or_expired_190")
      assert.equal(oauth190Class.errorCode, 190)
      assert.throws(
        () => throwIfNonRetryable(oauth190Err, "MetaOAuth"),
        (thrown: unknown) => thrown instanceof AbortTaskRunError
      )
    })

    it("allows transient 429 rate-limit and 503 service-unavailable errors to retry without throwing AbortTaskRunError", () => {
      const rateLimit429 = Object.assign(
        new Error("HTTP 429 Too Many Requests - rate limit exceeded"),
        { status: 429 }
      )
      const class429 = classifyTaskError(rateLimit429)
      assert.equal(class429.retryable, true)
      assert.equal(isNonRetryableTaskError(rateLimit429), false)
      assert.doesNotThrow(() => throwIfNonRetryable(rateLimit429))

      const gateway503 = Object.assign(
        new Error("Maintenance job 503 Service Unavailable"),
        { statusCode: 503 }
      )
      const class503 = classifyTaskError(gateway503)
      assert.equal(class503.retryable, true)
      assert.equal(class503.statusCode, 503)
      assert.equal(isNonRetryableTaskError(gateway503), false)
      assert.doesNotThrow(() => throwIfNonRetryable(gateway503))

      assert.throws(
        () => rethrowAsTaskError(gateway503, "MaintenanceJob"),
        (thrown: unknown) =>
          thrown instanceof Error && !(thrown instanceof AbortTaskRunError)
      )
    })
  })

  describe("Dedicated Concurrency Queues in web/trigger/queues.ts", () => {
    it("configures scheduledMaintenanceQueue (limit 1)", () => {
      const getLimit = (q: unknown) => {
        const rec = q as {
          concurrencyLimit?: number
          options?: { concurrencyLimit?: number }
        }
        return rec.concurrencyLimit ?? rec.options?.concurrencyLimit
      }

      assert.equal(
        scheduledMaintenanceQueue.name,
        "scheduled-maintenance-queue"
      )
      assert.equal(getLimit(scheduledMaintenanceQueue), 1)
    })
  })

  describe("updateTaskProgress, withLocalRunProgressScope & Batch Fan-Out", () => {
    const originalTriggerKey = process.env.TRIGGER_SECRET_KEY

    afterEach(() => {
      setTriggerSdkForTests(null)
      if (originalTriggerKey === undefined) {
        delete process.env.TRIGGER_SECRET_KEY
      } else {
        process.env.TRIGGER_SECRET_KEY = originalTriggerKey
      }
    })

    it("tracks stages (0%–100%), clamps bounds, and records domain counters in withLocalRunProgressScope", async () => {
      const runId = "inline_maintenance_test_001"

      await withLocalRunProgressScope(runId, async () => {
        const initSnap = updateTaskProgress({
          stage: "initializing",
          progress: -15,
          detail: "Starting maintenance run",
        })
        assert.equal(initSnap.progress, 0)
        assert.equal(initSnap.stage, "initializing")

        const midSnap = updateTaskProgress({
          stage: "persisting_db",
          progress: 55,
          detail: "Processing batch",
          sentCount: 11,
          failedCount: 1,
          totalRecipients: 20,
        })
        assert.equal(midSnap.progress, 55)
        assert.equal(midSnap.sentCount, 11)
        assert.equal(midSnap.failedCount, 1)
        assert.equal(midSnap.totalRecipients, 20)
        assert.equal(midSnap.counters?.sent, 11)
        assert.equal(midSnap.counters?.failed, 1)
        assert.equal(midSnap.counters?.total, 20)

        const doneSnap = updateTaskProgress({
          stage: "completed",
          progress: 140,
          detail: "Completed run",
          sentCount: 19,
          failedCount: 1,
          totalRecipients: 20,
          completedTargets: 4,
          totalTargets: 4,
          extractedCount: 6,
          pdfUrl: "https://r2.example.com/sheet.pdf",
          pngUrl: "https://r2.example.com/sheet.png",
        })
        assert.equal(doneSnap.progress, 100)
        assert.equal(doneSnap.stage, "completed")
      })

      const stored = getLocalRunProgressSnapshot(runId)
      assert.ok(stored)
      assert.equal(stored.stage, "completed")
      assert.equal(stored.progress, 100)
      assert.equal(stored.sentCount, 19)
      assert.equal(stored.failedCount, 1)
      assert.equal(stored.totalRecipients, 20)
      assert.equal(stored.completedTargets, 4)
      assert.equal(stored.extractedCount, 6)
      assert.equal(stored.pdfUrl, "https://r2.example.com/sheet.pdf")
      assert.equal(stored.pngUrl, "https://r2.example.com/sheet.png")

      setLocalRunProgressSnapshot("local_manual_snap", {
        stage: "saving_records",
        progress: 75,
        label: "Saving batch",
        detail: "Saving batch",
        updatedAt: new Date().toISOString(),
      })
      const manualSnap = getLocalRunProgressSnapshot("local_manual_snap")
      assert.equal(manualSnap?.stage, "saving_records")
      assert.equal(manualSnap?.progress, 75)
    })

    it("batchTriggerByIdOrInline fans out via batchTrigger on Cloud and Promise.all inline locally", async () => {
      process.env.TRIGGER_SECRET_KEY = "tr_prod_batch_test_key"
      let capturedTaskId = ""
      let capturedBatchCount = 0

      setTriggerSdkForTests({
        tasks: {
          trigger: (async () => ({ id: "run_single" })) as never,
          batchTrigger: (async (taskId: string, items: unknown[]) => {
            capturedTaskId = taskId
            capturedBatchCount = items.length
            return {
              batchId: "batch_cloud_01",
              runs: [{ id: "run_b1" }, { id: "run_b2" }],
            }
          }) as never,
        },
      })

      const cloudRes = await batchTriggerByIdOrInline({
        taskId: "sla-overdue-quote-monitor",
        items: [{ payload: { card: "A" } }, { payload: { card: "B" } }],
        inlineRunner: async (payload) => payload,
      })
      assert.equal(cloudRes.mode, "cloud")
      assert.equal(cloudRes.success, true)
      assert.equal(capturedTaskId, "sla-overdue-quote-monitor")
      assert.equal(capturedBatchCount, 2)
      assert.deepEqual(cloudRes.runIds, ["run_b1", "run_b2"])

      delete process.env.TRIGGER_SECRET_KEY
      setTriggerSdkForTests(null)

      const inlineRes = await batchTriggerByIdOrInline({
        taskId: "sla-overdue-quote-monitor",
        items: [{ payload: { card: "01" } }, { payload: { card: "02" } }],
        inlineRunner: async (payload) => {
          updateTaskProgress({
            stage: "completed",
            progress: 100,
            detail: `Processed item ${payload.card}`,
          })
          return { processed: payload.card }
        },
      })

      assert.equal(inlineRes.mode, "inline")
      assert.equal(inlineRes.success, true)
      assert.equal(inlineRes.runIds.length, 2)
      assert.deepEqual(inlineRes.outputs, [
        { processed: "01" },
        { processed: "02" },
      ])
      const firstRunSnap = getLocalRunProgressSnapshot(inlineRes.runIds[0]!)
      assert.equal(firstRunSnap?.stage, "completed")
      assert.equal(firstRunSnap?.progress, 100)
    })
  })

  describe("Remaining Maintenance Cron Schedules (Spec 0077)", () => {
    const createdApplicationIds: string[] = []

    afterEach(async () => {
      if (createdApplicationIds.length > 0) {
        await db
          .delete(applications)
          .where(inArray(applications.id, [...createdApplicationIds]))
        createdApplicationIds.length = 0
      }
    })

    it("defines the 2 surviving declarative schedules.task exports with canonical IDs", () => {
      assert.equal(
        slaOverdueQuoteMonitorSchedule.id,
        "sla-overdue-quote-monitor"
      )
      assert.equal(
        piiAndMediaRetentionPurgeSchedule.id,
        "pii-and-media-retention-purge"
      )
    })

    it("runSlaOverdueQuoteMonitor stamps slaEscalatedAt idempotently on overdue unquoted dossiers without mutating specialRequests", async () => {
      const thirtyHoursAgo = new Date(Date.now() - 30 * 3600 * 1000)
      const sixHoursAgo = new Date(Date.now() - 6 * 3600 * 1000)
      const appUnflaggedId = crypto.randomUUID()
      const appAlreadyFlaggedId = crypto.randomUUID()
      const appAlreadyQuotedId = crypto.randomUUID()
      createdApplicationIds.push(
        appUnflaggedId,
        appAlreadyFlaggedId,
        appAlreadyQuotedId
      )

      const suffix = crypto.randomBytes(3).toString("hex").toUpperCase()
      await db.insert(applications).values([
        {
          id: appUnflaggedId,
          referenceNumber: `ART-SLA1-${suffix}`,
          source: "custom_builder",
          presetMode: "complete_umrah",
          status: "pending_quote",
          customerName: "Tariq Mahmood",
          customerPhone: "+923001112233",
          customerWhatsapp: "+923001112233",
          customerCity: "Lahore",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          specialRequests: "Wheelchair assistance for mother",
          quoteSentAt: null,
          slaEscalatedAt: null,
          createdAt: thirtyHoursAgo,
          updatedAt: thirtyHoursAgo,
        },
        {
          id: appAlreadyFlaggedId,
          referenceNumber: `ART-SLA2-${suffix}`,
          source: "custom_builder",
          presetMode: "complete_umrah",
          status: "pending_quote",
          customerName: "Ayesha Siddiqui",
          customerPhone: "+923214445566",
          customerWhatsapp: "+923214445566",
          customerCity: "Islamabad",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          specialRequests: "Haram view requested",
          quoteSentAt: null,
          slaEscalatedAt: sixHoursAgo,
          createdAt: thirtyHoursAgo,
          updatedAt: sixHoursAgo,
        },
        {
          id: appAlreadyQuotedId,
          referenceNumber: `ART-SLA3-${suffix}`,
          source: "custom_builder",
          presetMode: "complete_umrah",
          status: "quoted",
          customerName: "Zainab Khan",
          customerPhone: "+923337778899",
          customerWhatsapp: "+923337778899",
          customerCity: "Karachi",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          specialRequests: null,
          agreedTotalPkr: 675000,
          quoteSentAt: sixHoursAgo,
          slaEscalatedAt: null,
          createdAt: thirtyHoursAgo,
          updatedAt: thirtyHoursAgo,
        },
      ])

      const summary = await runSlaOverdueQuoteMonitor({
        slaHours: 24,
        applicationIdsFilter: [
          appUnflaggedId,
          appAlreadyFlaggedId,
          appAlreadyQuotedId,
        ],
        sendEmailAlerts: false,
      })

      assert.equal(summary.slaHours, 24)
      assert.equal(summary.overdueCount, 2)
      assert.equal(summary.newlyFlaggedCount, 1)

      const [updatedUnflagged] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, appUnflaggedId))
      assert.ok(updatedUnflagged?.slaEscalatedAt instanceof Date)
      assert.equal(
        updatedUnflagged.specialRequests,
        "Wheelchair assistance for mother"
      )

      const unflaggedItem = summary.overdueApplications.find(
        (a) => a.id === appUnflaggedId
      )
      const alreadyFlaggedItem = summary.overdueApplications.find(
        (a) => a.id === appAlreadyFlaggedId
      )
      assert.equal(unflaggedItem?.newlyFlagged, true)
      assert.equal(alreadyFlaggedItem?.newlyFlagged, false)
    })
  })
})
