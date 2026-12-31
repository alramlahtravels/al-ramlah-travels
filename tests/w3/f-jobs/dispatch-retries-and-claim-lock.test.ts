import "next/dist/server/node-environment-baseline"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { after, describe, it } from "node:test"
import { AbortTaskRunError, schemaTask } from "@trigger.dev/sdk"
import { z } from "zod"
import { assertAuditSafeEnvironment } from "../../helpers/audit-guard"
import {
  batchTriggerByIdOrInline,
  setTriggerDispatchTransportForTests,
  triggerAndAwaitOrInline,
  triggerBackgroundOrInline,
  triggerByIdAndAwaitOrInline,
  triggerByIdBackgroundOrInline,
  TriggerDispatchConfigurationError,
} from "../../../trigger/dispatch"
import {
  classifyTaskError,
  rethrowAsTaskError,
  throwIfNonRetryable,
} from "../../../trigger/errors"

assertAuditSafeEnvironment()

const dummyTask = schemaTask({
  id: "test-dummy-heavy-task",
  schema: z.object({ value: z.string() }),
  run: async (payload) => ({ echoed: payload.value }),
})

async function withEnvOverrides<T>(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<T>
): Promise<T> {
  const previous = new Map<string, string | undefined>()
  for (const [k, v] of Object.entries(overrides)) {
    previous.set(k, process.env[k])
    if (v === undefined) {
      delete process.env[k]
    } else {
      process.env[k] = v
    }
  }
  try {
    return await fn()
  } finally {
    for (const [k, v] of previous.entries()) {
      if (v === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = v
      }
    }
    setTriggerDispatchTransportForTests(null)
  }
}

describe("F-JOBS T-037 (Spec 0077): Fail-Closed Production Dispatch & Retry Classification", () => {
  after(() => {
    setTriggerDispatchTransportForTests(null)
  })

  it("blocks inline execution across all dispatch helpers when NODE_ENV=production and TRIGGER_SECRET_KEY is missing or dev-scoped", async () => {
    let inlineCalls = 0
    const inlineRunner = async () => {
      inlineCalls++
      return { echoed: "should-never-run" }
    }

    await withEnvOverrides(
      { NODE_ENV: "production", TRIGGER_SECRET_KEY: "" },
      async () => {
        await assert.rejects(
          () =>
            triggerAndAwaitOrInline({
              taskHandle: dummyTask,
              payload: { value: "a" },
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )

        await assert.rejects(
          () =>
            triggerBackgroundOrInline({
              taskHandle: dummyTask,
              payload: { value: "b" },
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )

        await assert.rejects(
          () =>
            triggerByIdAndAwaitOrInline({
              taskId: "sla-overdue-quote-monitor",
              payload: { value: "c" },
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )

        await assert.rejects(
          () =>
            triggerByIdBackgroundOrInline({
              taskId: "sla-overdue-quote-monitor",
              payload: { value: "d" },
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )

        await assert.rejects(
          () =>
            batchTriggerByIdOrInline({
              taskId: "sla-overdue-quote-monitor",
              items: [{ payload: { value: "e" } }],
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )
      }
    )

    await withEnvOverrides(
      { NODE_ENV: "production", TRIGGER_SECRET_KEY: "tr_dev_accidental_key" },
      async () => {
        await assert.rejects(
          () =>
            triggerByIdAndAwaitOrInline({
              taskId: "sla-overdue-quote-monitor",
              payload: { value: "f" },
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )
      }
    )

    assert.equal(
      inlineCalls,
      0,
      "inlineRunner must NEVER execute in NODE_ENV=production"
    )
  })

  it("never falls back to inlineRunner in NODE_ENV=production when Trigger Cloud is unreachable or returns a failed run", async () => {
    let inlineCalls = 0
    const inlineRunner = async () => {
      inlineCalls++
      return { echoed: "inline-fallback" }
    }

    await withEnvOverrides(
      { NODE_ENV: "production", TRIGGER_SECRET_KEY: "tr_prod_simulated_unit" },
      async () => {
        setTriggerDispatchTransportForTests({
          trigger: async () => {
            throw new Error("connect ECONNREFUSED api.trigger.dev:443")
          },
          triggerAndWait: async () => {
            throw new Error("connect ECONNREFUSED api.trigger.dev:443")
          },
          batchTrigger: async () => {
            throw new Error("connect ECONNREFUSED api.trigger.dev:443")
          },
        })

        await assert.rejects(
          () =>
            triggerByIdAndAwaitOrInline({
              taskId: "sla-overdue-quote-monitor",
              payload: { value: "x" },
              inlineRunner,
            }),
          (err) => err instanceof TriggerDispatchConfigurationError
        )

        setTriggerDispatchTransportForTests({
          trigger: async () => ({ id: "run_cloud_1" }),
          triggerAndWait: async () => ({
            ok: false,
            id: "run_cloud_failed_1",
            error: { message: "AbortTaskRunError: HTTP 401 Invalid API Key" },
          }),
          batchTrigger: async () => ({ runs: [{ id: "run_cloud_b1" }] }),
          createPublicToken: async () => "pub_tok_123",
        })

        const failedRes = await triggerByIdAndAwaitOrInline({
          taskId: "sla-overdue-quote-monitor",
          payload: { value: "y" },
          inlineRunner,
        })

        assert.equal(failedRes.success, false)
        assert.equal(failedRes.mode, "cloud")
        assert.match(failedRes.error ?? "", /401/)
      }
    )

    assert.equal(
      inlineCalls,
      0,
      "inlineRunner must NEVER run when Cloud fails or rejects in production"
    )

    await withEnvOverrides(
      { NODE_ENV: "test", TRIGGER_SECRET_KEY: "" },
      async () => {
        const devRes = await triggerByIdAndAwaitOrInline({
          taskId: "sla-overdue-quote-monitor",
          payload: { value: "local-ok" },
          inlineRunner: async (p) => ({ echoed: p.value }),
        })
        assert.equal(devRes.success, true)
        assert.equal(devRes.mode, "inline")
        assert.deepEqual(devRes.output, { echoed: "local-ok" })
      }
    )
  })

  it("classifies 400/401/403/404/422 as AbortTaskRunError and 429/5xx/network timeouts as retryable Errors across surviving tasks", async () => {
    for (const statusCode of [400, 401, 403, 404, 410, 422]) {
      const permanentErr = Object.assign(
        new Error(`Upstream failed with HTTP ${statusCode}`),
        { statusCode }
      )
      const classified = classifyTaskError(permanentErr)
      assert.equal(classified.retryable, false)
      assert.throws(
        () => rethrowAsTaskError(permanentErr, "TaskContext"),
        (thrown) => thrown instanceof AbortTaskRunError
      )
    }

    assert.throws(
      () =>
        throwIfNonRetryable(
          new Error(
            "OAuthException (#190): Error validating access token: Session has expired"
          )
        ),
      (thrown) => thrown instanceof AbortTaskRunError
    )

    for (const statusCode of [408, 425, 429, 500, 502, 503, 504]) {
      const transientErr = Object.assign(
        new Error(`Transient upstream HTTP ${statusCode}`),
        { statusCode }
      )
      const classified = classifyTaskError(transientErr)
      assert.equal(classified.retryable, true)
      assert.throws(
        () => rethrowAsTaskError(transientErr, "RetryContext"),
        (thrown) =>
          thrown instanceof Error && !(thrown instanceof AbortTaskRunError)
      )
    }

    const dnsErr = Object.assign(
      new Error("getaddrinfo ENOTFOUND api.resend.com"),
      { code: "ENOTFOUND" }
    )
    assert.equal(classifyTaskError(dnsErr).retryable, true)

    const src = await readFile(
      path.join(process.cwd(), "trigger", "schedules.task.ts"),
      "utf8"
    )
    assert.match(src, /\brethrowAsTaskError\b/)
  })
})
