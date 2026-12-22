import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import dotenv from "dotenv"
import {
  assertSafeScriptTarget,
  maskConnectionUrl,
  resolveGuardedScriptDatabaseUrl,
} from "./_guard"
import {
  executeVendorSyncCommand,
  parseVendorSyncCliArgs,
  releaseAllActiveSyncLocks,
  resolveHttpSyncConfig,
  triggerNextjsCacheRevalidation,
  type VendorSyncCliArgs,
} from "../lib/vendor-sync-runner"

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(SCRIPT_DIR, "..")

async function runPublishStagedCommand(
  args: VendorSyncCliArgs
): Promise<Record<string, unknown>> {
  const allowLiveDbPublish =
    process.env.ALLOW_LIVE_DB_PUBLISH === "1" ||
    process.env.ALLOW_LIVE_NEON_BACKFILL === "1" ||
    args.allowLiveDbPublish

  let connectionString: string
  if (allowLiveDbPublish) {
    for (const envName of [".env.local", ".env"]) {
      const envPath = path.resolve(WEB_ROOT, envName)
      if (fs.existsSync(envPath)) {
        dotenv.config({ path: envPath, override: false })
      }
    }
    connectionString = (
      process.env.DATABASE_URL_POOLED ||
      process.env.DATABASE_URL ||
      ""
    ).trim()
    if (!connectionString) {
      throw new Error(
        "ALLOW_LIVE_DB_PUBLISH=1 set, but DATABASE_URL_POOLED / DATABASE_URL is missing."
      )
    }
    const guardArgv = args.confirmEnv
      ? [...process.argv, `--confirm-env=${args.confirmEnv}`]
      : process.argv
    assertSafeScriptTarget(connectionString, guardArgv)
  } else {
    connectionString = resolveGuardedScriptDatabaseUrl(process.argv)
  }

  console.log(
    `[vendor:sync] Promoting staged vendor_sync_items against ${maskConnectionUrl(connectionString)}`
  )

  const [
    { closeDatabasePool, withTransaction },
    { autoPublishStagedSyncItemsTx },
  ] = await Promise.all([
    import("../db"),
    import("../lib/domain/vendor-sync"),
  ])

  try {
    const summary = await withTransaction((tx) =>
      autoPublishStagedSyncItemsTx(tx, { normalizeExistingPrefixes: true })
    )

    let revalidatedViaHttp = false
    try {
      const { syncUrl, syncToken } = resolveHttpSyncConfig({
        webDir: WEB_ROOT,
        homeDir: os.homedir(),
        confirmTarget: args.confirmTarget,
      })
      if (syncToken.trim().length >= 24) {
        revalidatedViaHttp = await triggerNextjsCacheRevalidation({
          syncUrl,
          syncToken,
        })
      }
    } catch {
      revalidatedViaHttp = false
    }

    return { ...summary, revalidatedViaHttp }
  } finally {
    await closeDatabasePool()
  }
}

let shuttingDown = false

function handleShutdownSignal(signal: NodeJS.Signals): void {
  if (shuttingDown) return
  shuttingDown = true
  try {
    releaseAllActiveSyncLocks()
  } finally {
    process.exit(signal === "SIGINT" ? 130 : 143)
  }
}

async function main(): Promise<void> {
  process.once("SIGINT", () => handleShutdownSignal("SIGINT"))
  process.once("SIGTERM", () => handleShutdownSignal("SIGTERM"))

  const rawArgv = process.argv.slice(2)
  const parsedArgs = parseVendorSyncCliArgs(rawArgv)

  const result = await executeVendorSyncCommand(parsedArgs, {
    webDir: WEB_ROOT,
    fetchLiveConfig:
      parsedArgs.command === "run" || parsedArgs.command === "bootstrap",
    reportRunTelemetry:
      parsedArgs.command === "run" || parsedArgs.command === "bootstrap",
    publishStagedFn: runPublishStagedCommand,
  })

  process.exitCode = result.exitCode
}

main().catch((err: unknown) => {
  console.error(
    "[vendor:sync] Fatal error:",
    err instanceof Error ? err.message : String(err)
  )
  process.exit(1)
})
