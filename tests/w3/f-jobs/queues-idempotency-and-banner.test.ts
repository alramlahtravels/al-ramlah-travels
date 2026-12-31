import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { after, describe, it } from "node:test"
import { AbortTaskRunError } from "@trigger.dev/sdk"
import { assertAuditSafeEnvironment } from "../../helpers/audit-guard"
import triggerConfig from "../../../trigger.config"
import {
  assertTriggerWorkerEnv,
  validateTriggerWorkerEnv,
} from "../../../lib/trigger/env"
import {
  composeDispatchIdempotencySeed,
  computePayloadContentHash,
  setTriggerDispatchTransportForTests,
  triggerByIdBackgroundOrInline,
} from "../../../trigger/dispatch"
import { scheduledMaintenanceQueue } from "../../../trigger/queues"

assertAuditSafeEnvironment()

describe("F-JOBS T-072 & Spec 0077: Trigger Config Logo Bundling + Env Checks, Maintenance Queue & 30d Idempotency Anti-Poisoning", () => {
  after(() => {
    setTriggerDispatchTransportForTests(null)
  })

  it("configures additionalFiles(['public/logo*']), sharp external, retries.enabledInDev=false, and startup env checks in trigger.config.ts", async () => {
    const rawConfigSource = await readFile(
      path.join(process.cwd(), "trigger.config.ts"),
      "utf8"
    )

    assert.match(rawConfigSource, /additionalFiles\(\{\s*files:\s*\["public\/logo\*"\]\s*\}\)/)
    assert.equal(triggerConfig.retries?.enabledInDev, false)
    assert.ok(triggerConfig.build?.external?.includes("sharp"))
    assert.ok(
      Array.isArray(triggerConfig.build?.extensions) &&
        triggerConfig.build.extensions.length >= 1,
      "Expected additionalFiles build extension in trigger.config.ts"
    )

    const missingCheck = validateTriggerWorkerEnv({
      NODE_ENV: "production",
    } as NodeJS.ProcessEnv)
    assert.equal(missingCheck.ok, false)
    assert.ok(missingCheck.missing.includes("DATABASE_URL"))
    assert.ok(missingCheck.missing.includes("ENCRYPTION_KEY"))
    assert.ok(missingCheck.missing.includes("R2_BUCKET_NAME"))

    assert.throws(
      () =>
        assertTriggerWorkerEnv({
          NODE_ENV: "production",
        } as NodeJS.ProcessEnv),
      (err) => err instanceof AbortTaskRunError
    )

    const validCheck = validateTriggerWorkerEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54329/audit",
      ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      R2_ACCOUNT_ID: "acc_123",
      R2_ACCESS_KEY_ID: "key_123",
      R2_SECRET_ACCESS_KEY: "sec_123",
      R2_BUCKET_NAME: "alramlah",
      R2_PUBLIC_URL: "https://cdn.alramlahtravels.com",
    } as NodeJS.ProcessEnv)
    assert.equal(validCheck.ok, true)
  })

  it("attaches explicit bounded scheduledMaintenanceQueue in schedules.task.ts", async () => {
    assert.equal(scheduledMaintenanceQueue.name, "scheduled-maintenance-queue")

    const content = await readFile(
      path.join(process.cwd(), "trigger", "schedules.task.ts"),
      "utf8"
    )
    assert.match(content, /\bqueue:\s*scheduledMaintenanceQueue\b/)
  })

  it("prevents 30-day idempotency key poisoning when rescheduling, editing content, or retrying, and attaches tags/keys cleanly", async () => {
    const entityId = crypto.randomUUID()
    const slotA = new Date("2027-03-10T06:00:00.000Z")
    const slotB = new Date("2027-03-11T11:00:00.000Z")

    const keyScheduleA = composeDispatchIdempotencySeed({
      idempotencyKey: `job-run-${entityId}`,
      scheduledFor: slotA,
    })
    const keyScheduleAAgain = composeDispatchIdempotencySeed({
      idempotencyKey: `job-run-${entityId}`,
      scheduledFor: slotA.toISOString(),
    })
    const keyScheduleB = composeDispatchIdempotencySeed({
      idempotencyKey: `job-run-${entityId}`,
      scheduledFor: slotB,
    })

    assert.equal(keyScheduleA, keyScheduleAAgain)
    assert.notEqual(keyScheduleA, keyScheduleB)

    const hashV1 = computePayloadContentHash({
      postCode: "ART-MKH-001",
      retailQuadPkr: 315000,
    })
    const hashV2 = computePayloadContentHash({
      postCode: "ART-MKH-001",
      retailQuadPkr: 329000,
    })
    assert.notEqual(hashV1, hashV2)

    const renderKeyV1 = composeDispatchIdempotencySeed({
      idempotencyKey: "spotlight-render-ART-MKH-001",
      contentHash: hashV1,
    })
    const renderKeyV2 = composeDispatchIdempotencySeed({
      idempotencyKey: "spotlight-render-ART-MKH-001",
      contentHash: hashV2,
    })
    assert.notEqual(renderKeyV1, renderKeyV2)

    const prevSecret = process.env.TRIGGER_SECRET_KEY
    const prevNodeEnv = process.env.NODE_ENV
    let capturedOptions: Record<string, unknown> | undefined
    const entityTag = `vendor-sync:${entityId}`

    try {
      Reflect.set(process.env, "NODE_ENV", "development")
      process.env.TRIGGER_SECRET_KEY = "tr_dev_capture_concurrency"
      setTriggerDispatchTransportForTests({
        trigger: async (_taskId, _payload, options) => {
          capturedOptions = options
          return { id: "run_maint_1" }
        },
        triggerAndWait: async () => ({
          ok: true,
          id: "run_maint_1",
          output: {},
        }),
        batchTrigger: async () => ({ runs: [] }),
        createPublicToken: async () => "tok_maint_1",
      })

      const res = await triggerByIdBackgroundOrInline({
        taskId: "sla-overdue-quote-monitor",
        payload: { slaHours: 24 },
        isFutureScheduled: true,
        options: {
          idempotencyKey: `job-run-${entityId}`,
          scheduledFor: slotA,
          concurrencyKey: entityId,
          tags: [entityTag],
        },
        inlineRunner: async () => ({ ok: true }),
      })

      assert.equal(res.mode, "cloud")
      assert.equal(capturedOptions?.concurrencyKey, entityId)
      assert.ok(capturedOptions?.idempotencyKey)
      assert.deepEqual(capturedOptions?.tags, [entityTag])
    } finally {
      if (prevSecret === undefined) delete process.env.TRIGGER_SECRET_KEY
      else process.env.TRIGGER_SECRET_KEY = prevSecret
      if (prevNodeEnv === undefined) {
        Reflect.deleteProperty(process.env, "NODE_ENV")
      } else {
        Reflect.set(process.env, "NODE_ENV", prevNodeEnv)
      }
      setTriggerDispatchTransportForTests(null)
    }
  })
})
