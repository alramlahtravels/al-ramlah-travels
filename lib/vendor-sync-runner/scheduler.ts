import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
  WIN32_SYNC_INTERVAL_MINUTES,
  WIN32_SYNC_TASK_NAME,
  buildInstallScheduledTaskScript,
  buildScheduledTaskArguments,
  encodePowerShellCommand,
  getScheduledTaskStatus,
  installScheduledTask,
  uninstallScheduledTask,
  type BuildWin32TaskScriptOptions,
  type ExecCommandFn,
  type ScheduledTaskArguments,
  type Win32ScheduleStatus,
} from "./scheduler-win32"
import type { RunnerScheduleStatus, SchedulerMode } from "./types"

export const SYSTEMD_SYNC_SERVICE_NAME = "alramlah-vendor-sync.service"
export const SYSTEMD_SYNC_TIMER_NAME = "alramlah-vendor-sync.timer"
export const SYSTEMD_SYNC_INTERVAL_MINUTES = 45

export interface RunnerSchedulerOptions {
  mode?: SchedulerMode
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  execCommand?: ExecCommandFn
  unitDir?: string
}

export interface InstallRunnerScheduleOptions extends RunnerSchedulerOptions {
  webDir: string
  confirmTargetHost?: string
  nodeExecPath?: string
  tsxCliPath?: string
}

export interface VendorSyncSchedulerAdapter {
  readonly mode: SchedulerMode
  status: () => RunnerScheduleStatus
  install: (
    options: Omit<InstallRunnerScheduleOptions, "mode" | "platform" | "env" | "execCommand" | "unitDir">
  ) => RunnerScheduleStatus
  uninstall: () => { removed: boolean; status: RunnerScheduleStatus }
}

function defaultExecSystemdCommand(
  file: string,
  args: string[]
): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(file, args, {
      encoding: "utf8",
      timeout: 15_000,
      stdio: ["ignore", "pipe", "pipe"],
    })
    return { status: 0, stdout: stdout ?? "", stderr: "" }
  } catch (err: unknown) {
    const execErr = err as {
      status?: number | null
      stdout?: Buffer | string
      stderr?: Buffer | string
      message?: string
      code?: string
    }
    return {
      status: typeof execErr.status === "number" ? execErr.status : 1,
      stdout: execErr.stdout ? String(execErr.stdout) : "",
      stderr:
        (execErr.stderr ? String(execErr.stderr) : "") ||
        execErr.message ||
        execErr.code ||
        "",
    }
  }
}

export function resolveSchedulerMode(options?: {
  mode?: SchedulerMode
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
}): SchedulerMode {
  if (options?.mode) return options.mode
  const env = options?.env ?? process.env
  const rawEnv = env.ALRAMLAH_SYNC_SCHEDULER_MODE?.trim().toLowerCase()
  if (rawEnv === "win32" || rawEnv === "windows") return "win32"
  if (rawEnv === "systemd" || rawEnv === "linux") return "systemd"
  if (
    rawEnv === "manual" ||
    rawEnv === "container" ||
    rawEnv === "docker" ||
    rawEnv === "none" ||
    rawEnv === "disabled"
  ) {
    return "manual"
  }

  const platform = options?.platform ?? process.platform
  if (platform === "win32") return "win32"
  if (platform === "linux") return "systemd"
  return "manual"
}

function resolveSystemdUnitDir(options?: {
  unitDir?: string
  env?: NodeJS.ProcessEnv
}): string {
  if (options?.unitDir?.trim()) return path.resolve(options.unitDir.trim())
  const env = options?.env ?? process.env
  const xdgConfigHome = env.XDG_CONFIG_HOME?.trim()
  if (xdgConfigHome) {
    return path.join(xdgConfigHome, "systemd", "user")
  }
  return path.join(os.homedir(), ".config", "systemd", "user")
}

function systemdQuoteArg(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
  return `"${escaped}"`
}

export function buildSystemdServiceUnit(
  webDir: string,
  options?: {
    confirmTargetHost?: string
    nodeExecPath?: string
    tsxCliPath?: string
    env?: NodeJS.ProcessEnv
  }
): string {
  const resolvedWebDir = path.resolve(webDir)
  const nodeExe = options?.nodeExecPath?.trim() || process.execPath
  const tsxCli =
    options?.tsxCliPath?.trim() ||
    path.resolve(resolvedWebDir, "node_modules", "tsx", "dist", "cli.mjs")
  const syncScript = path.resolve(resolvedWebDir, "scripts", "vendor-sync.ts")
  const rawConfirmHost = (
    options?.confirmTargetHost ??
    options?.env?.ALRAMLAH_SYNC_CONFIRMED_HOST ??
    process.env.ALRAMLAH_SYNC_CONFIRMED_HOST ??
    ""
  )
    .trim()
    .toLowerCase()
  const confirmedHost =
    rawConfirmHost && /^[a-z0-9.-]+$/i.test(rawConfirmHost)
      ? rawConfirmHost
      : ""

  const execParts = [
    systemdQuoteArg(nodeExe),
    systemdQuoteArg(tsxCli),
    systemdQuoteArg(syncScript),
    "run",
    "--scheduled",
  ]
  if (confirmedHost) {
    execParts.push(`--confirm-target=${confirmedHost}`)
  }

  return [
    "[Unit]",
    "Description=Al Ramlah Travels canonical anti-burst two-phase drip vendor sync",
    "After=network-online.target",
    "",
    "[Service]",
    "Type=oneshot",
    `WorkingDirectory=${resolvedWebDir}`,
    `ExecStart=${execParts.join(" ")}`,
    "TimeoutStartSec=2520",
    "Environment=ALRAMLAH_SYNC_SCHEDULER_MODE=systemd",
    "",
    "[Install]",
    "WantedBy=default.target",
    "",
  ].join("\n")
}

export function buildSystemdTimerUnit(options?: {
  intervalMinutes?: number
}): string {
  const interval = Math.max(
    15,
    Math.min(720, Math.round(options?.intervalMinutes ?? SYSTEMD_SYNC_INTERVAL_MINUTES))
  )
  return [
    "[Unit]",
    "Description=Al Ramlah Travels vendor drip sync timer (PKT 09:00-23:00 enforced inside runner)",
    "",
    "[Timer]",
    "OnBootSec=2min",
    `OnUnitActiveSec=${interval}min`,
    "Persistent=true",
    `Unit=${SYSTEMD_SYNC_SERVICE_NAME}`,
    "",
    "[Install]",
    "WantedBy=timers.target",
    "",
  ].join("\n")
}

function parseKeyValueLines(output: string): Record<string, string> {
  const map: Record<string, string> = {}
  for (const rawLine of output.split(/\r?\n/)) {
    const idx = rawLine.indexOf("=")
    if (idx <= 0) continue
    const key = rawLine.slice(0, idx).trim()
    const val = rawLine.slice(idx + 1).trim()
    if (key) map[key] = val
  }
  return map
}

function isSystemdUnavailableError(text: string): boolean {
  const lower = text.toLowerCase()
  return (
    lower.includes("enoent") ||
    lower.includes("not found") ||
    lower.includes("has not been booted with systemd") ||
    lower.includes("failed to connect to bus") ||
    lower.includes("cannot find dbus") ||
    lower.includes("no medium found")
  )
}

function getSystemdScheduleStatus(
  options?: RunnerSchedulerOptions
): RunnerScheduleStatus {
  const platform = options?.platform ?? process.platform
  const unitDir = resolveSystemdUnitDir(options)
  if (platform !== "linux") {
    return {
      mode: "systemd",
      supported: false,
      installed: false,
      taskName: SYSTEMD_SYNC_TIMER_NAME,
      status: "unsupported_platform",
      nextRunTime: null,
      lastRunTime: null,
      taskToRun: null,
      unitDir,
      note: "systemd user timers are only supported on linux.",
    }
  }

  const exec = options?.execCommand ?? defaultExecSystemdCommand
  const timerPath = path.join(unitDir, SYSTEMD_SYNC_TIMER_NAME)
  const servicePath = path.join(unitDir, SYSTEMD_SYNC_SERVICE_NAME)
  const filesExist = fs.existsSync(timerPath) && fs.existsSync(servicePath)

  const res = exec("systemctl", [
    "--user",
    "show",
    SYSTEMD_SYNC_TIMER_NAME,
    "--property=LoadState,ActiveState,UnitFileState,NextElapseUSecRealtime,LastTriggerUSec",
    "--no-pager",
  ])

  const combinedErr = `${res.stderr}\n${res.stdout}`.trim()
  if (res.status !== 0 && isSystemdUnavailableError(combinedErr)) {
    return {
      mode: "systemd",
      supported: false,
      installed: false,
      taskName: SYSTEMD_SYNC_TIMER_NAME,
      status: "container_manual_mode",
      nextRunTime: null,
      lastRunTime: null,
      taskToRun: null,
      unitDir,
      note: "systemd user bus unavailable (likely container runtime); use ALRAMLAH_SYNC_SCHEDULER_MODE=manual or host cron/CronJob.",
      rawOutput: combinedErr,
    }
  }

  const props = parseKeyValueLines(res.stdout)
  const loadState = props.LoadState ?? ""
  const activeState = props.ActiveState ?? ""
  const installed =
    filesExist || (res.status === 0 && loadState === "loaded")
  const nextRun =
    props.NextElapseUSecRealtime && props.NextElapseUSecRealtime !== "n/a"
      ? props.NextElapseUSecRealtime
      : null
  const lastRun =
    props.LastTriggerUSec && props.LastTriggerUSec !== "n/a"
      ? props.LastTriggerUSec
      : null

  return {
    mode: "systemd",
    supported: true,
    installed,
    taskName: SYSTEMD_SYNC_TIMER_NAME,
    status: installed ? activeState || "loaded" : "not_installed",
    nextRunTime: nextRun,
    lastRunTime: lastRun,
    taskToRun: installed ? servicePath : null,
    unitDir,
    rawOutput: res.stdout || res.stderr || undefined,
  }
}

function installSystemdSchedule(
  options: InstallRunnerScheduleOptions
): RunnerScheduleStatus {
  const platform = options.platform ?? process.platform
  if (platform !== "linux") {
    throw new Error("systemd user timer installation is only supported on linux.")
  }
  const unitDir = resolveSystemdUnitDir(options)
  const exec = options.execCommand ?? defaultExecSystemdCommand
  fs.mkdirSync(unitDir, { recursive: true })

  const servicePath = path.join(unitDir, SYSTEMD_SYNC_SERVICE_NAME)
  const timerPath = path.join(unitDir, SYSTEMD_SYNC_TIMER_NAME)
  fs.writeFileSync(
    servicePath,
    buildSystemdServiceUnit(options.webDir, {
      confirmTargetHost: options.confirmTargetHost,
      nodeExecPath: options.nodeExecPath,
      tsxCliPath: options.tsxCliPath,
      env: options.env,
    }),
    "utf8"
  )
  fs.writeFileSync(timerPath, buildSystemdTimerUnit(), "utf8")

  const reloadRes = exec("systemctl", ["--user", "daemon-reload"])
  if (reloadRes.status !== 0) {
    const errText = reloadRes.stderr || reloadRes.stdout
    if (isSystemdUnavailableError(errText)) {
      return {
        mode: "systemd",
        supported: false,
        installed: false,
        taskName: SYSTEMD_SYNC_TIMER_NAME,
        status: "container_manual_mode",
        nextRunTime: null,
        lastRunTime: null,
        taskToRun: servicePath,
        unitDir,
        note: "Wrote unit files but systemd user bus is unavailable; run via container cron/orchestrator or ALRAMLAH_SYNC_SCHEDULER_MODE=manual.",
        rawOutput: errText,
      }
    }
    throw new Error(
      `Failed to reload systemd user daemon for ${SYSTEMD_SYNC_TIMER_NAME}: ${errText}`
    )
  }

  const enableRes = exec("systemctl", [
    "--user",
    "enable",
    "--now",
    SYSTEMD_SYNC_TIMER_NAME,
  ])
  if (enableRes.status !== 0) {
    throw new Error(
      `Failed to enable systemd timer ${SYSTEMD_SYNC_TIMER_NAME}: ${enableRes.stderr || enableRes.stdout}`
    )
  }

  return getSystemdScheduleStatus({
    ...options,
    unitDir,
    execCommand: exec,
  })
}

function uninstallSystemdSchedule(
  options?: RunnerSchedulerOptions
): { removed: boolean; status: RunnerScheduleStatus } {
  const platform = options?.platform ?? process.platform
  if (platform !== "linux") {
    throw new Error("systemd user timer removal is only supported on linux.")
  }
  const unitDir = resolveSystemdUnitDir(options)
  const exec = options?.execCommand ?? defaultExecSystemdCommand
  const servicePath = path.join(unitDir, SYSTEMD_SYNC_SERVICE_NAME)
  const timerPath = path.join(unitDir, SYSTEMD_SYNC_TIMER_NAME)

  let removed = false
  exec("systemctl", ["--user", "disable", "--now", SYSTEMD_SYNC_TIMER_NAME])

  for (const filePath of [timerPath, servicePath]) {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath)
      removed = true
    }
  }

  exec("systemctl", ["--user", "daemon-reload"])
  return {
    removed,
    status: getSystemdScheduleStatus({ ...options, unitDir, execCommand: exec }),
  }
}

function getManualScheduleStatus(): RunnerScheduleStatus {
  return {
    mode: "manual",
    supported: true,
    installed: false,
    taskName: "manual",
    status: "manual_mode",
    nextRunTime: null,
    lastRunTime: null,
    taskToRun: null,
    note: "Scheduler running in manual/container mode (ALRAMLAH_SYNC_SCHEDULER_MODE=manual). Invoke `npm run vendor:sync -- run --scheduled` from host cron or container CronJob.",
  }
}

export function getRunnerScheduleStatus(
  options?: RunnerSchedulerOptions
): RunnerScheduleStatus {
  const mode = resolveSchedulerMode(options)
  if (mode === "manual") {
    return getManualScheduleStatus()
  }
  if (mode === "systemd") {
    return getSystemdScheduleStatus(options)
  }
  const winStatus = getScheduledTaskStatus({
    platform: options?.platform,
    execCommand: options?.execCommand,
  })
  return {
    mode: "win32",
    ...winStatus,
  }
}

export function installRunnerSchedule(
  options: InstallRunnerScheduleOptions
): RunnerScheduleStatus {
  const mode = resolveSchedulerMode(options)
  if (mode === "manual") {
    return getManualScheduleStatus()
  }
  if (mode === "systemd") {
    return installSystemdSchedule(options)
  }
  const winStatus = installScheduledTask({
    webDir: options.webDir,
    platform: options.platform,
    execCommand: options.execCommand,
    confirmTargetHost: options.confirmTargetHost,
    nodeExecPath: options.nodeExecPath,
    tsxCliPath: options.tsxCliPath,
  })
  return {
    mode: "win32",
    ...winStatus,
  }
}

export function uninstallRunnerSchedule(
  options?: RunnerSchedulerOptions
): { removed: boolean; status: RunnerScheduleStatus } {
  const mode = resolveSchedulerMode(options)
  if (mode === "manual") {
    return {
      removed: false,
      status: getManualScheduleStatus(),
    }
  }
  if (mode === "systemd") {
    return uninstallSystemdSchedule(options)
  }
  const winRes = uninstallScheduledTask({
    platform: options?.platform,
    execCommand: options?.execCommand,
  })
  return {
    removed: winRes.removed,
    status: {
      mode: "win32",
      ...winRes.status,
    },
  }
}

export function createVendorSyncScheduler(
  options?: RunnerSchedulerOptions
): VendorSyncSchedulerAdapter {
  const mode = resolveSchedulerMode(options)
  return {
    mode,
    status: () => getRunnerScheduleStatus({ ...options, mode }),
    install: (installOpts) =>
      installRunnerSchedule({ ...options, ...installOpts, mode }),
    uninstall: () => uninstallRunnerSchedule({ ...options, mode }),
  }
}

// Re-export Win32 pure helpers for compatibility with existing callers/tests
export {
  WIN32_SYNC_INTERVAL_MINUTES,
  WIN32_SYNC_TASK_NAME,
  buildInstallScheduledTaskScript,
  buildScheduledTaskArguments,
  encodePowerShellCommand,
  getScheduledTaskStatus,
  installScheduledTask,
  uninstallScheduledTask,
  type BuildWin32TaskScriptOptions,
  type ExecCommandFn,
  type ScheduledTaskArguments,
  type Win32ScheduleStatus,
}
