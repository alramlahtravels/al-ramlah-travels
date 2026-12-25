import { execFileSync } from "node:child_process"
import path from "node:path"

export const WIN32_SYNC_TASK_NAME = "AlRamlah-VendorDripSync"
export const WIN32_SYNC_INTERVAL_MINUTES = 60

export interface Win32ScheduleStatus {
  supported: boolean
  installed: boolean
  taskName: string
  status: string
  nextRunTime: string | null
  lastRunTime: string | null
  taskToRun: string | null
  rawOutput?: string
}

export type ExecCommandFn = (
  file: string,
  args: string[]
) => { status: number; stdout: string; stderr: string }

function defaultExecCommand(
  file: string,
  args: string[]
): { status: number; stdout: string; stderr: string } {
  try {
    const stdout = execFileSync(file, args, {
      encoding: "utf8",
      windowsHide: true,
      timeout: 20_000,
      stdio: ["ignore", "pipe", "pipe"],
    })
    return { status: 0, stdout: stdout ?? "", stderr: "" }
  } catch (err: unknown) {
    const execErr = err as {
      status?: number | null
      stdout?: Buffer | string
      stderr?: Buffer | string
      message?: string
    }
    return {
      status: typeof execErr.status === "number" ? execErr.status : 1,
      stdout: execErr.stdout ? String(execErr.stdout) : "",
      stderr: execErr.stderr ? String(execErr.stderr) : (execErr.message ?? ""),
    }
  }
}

function parseSchtasksListField(output: string, label: string): string | null {
  const re = new RegExp(`^${label}\\s*:\\s*(.+)$`, "im")
  const m = re.exec(output)
  return m?.[1]?.trim() || null
}

function psSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

export function getScheduledTaskStatus(options?: {
  platform?: NodeJS.Platform
  execCommand?: ExecCommandFn
}): Win32ScheduleStatus {
  const platform = options?.platform ?? process.platform
  if (platform !== "win32") {
    return {
      supported: false,
      installed: false,
      taskName: WIN32_SYNC_TASK_NAME,
      status: "unsupported_platform",
      nextRunTime: null,
      lastRunTime: null,
      taskToRun: null,
    }
  }

  const exec = options?.execCommand ?? defaultExecCommand
  const res = exec("schtasks.exe", [
    "/Query",
    "/TN",
    WIN32_SYNC_TASK_NAME,
    "/FO",
    "LIST",
    "/V",
  ])

  if (res.status !== 0) {
    return {
      supported: true,
      installed: false,
      taskName: WIN32_SYNC_TASK_NAME,
      status: "not_installed",
      nextRunTime: null,
      lastRunTime: null,
      taskToRun: null,
      rawOutput: res.stderr || res.stdout,
    }
  }

  return {
    supported: true,
    installed: true,
    taskName: WIN32_SYNC_TASK_NAME,
    status: parseSchtasksListField(res.stdout, "Status") ?? "Ready",
    nextRunTime: parseSchtasksListField(res.stdout, "Next Run Time"),
    lastRunTime: parseSchtasksListField(res.stdout, "Last Run Time"),
    taskToRun: parseSchtasksListField(res.stdout, "Task To Run"),
    rawOutput: res.stdout,
  }
}

export interface BuildWin32TaskScriptOptions {
  confirmTargetHost?: string
  nodeExecPath?: string
  tsxCliPath?: string
}

export interface ScheduledTaskArguments {
  innerCommand: string
  encodedCommand: string
  psArgs: string
}

export function encodePowerShellCommand(command: string): string {
  return Buffer.from(command, "utf16le").toString("base64")
}

export function buildScheduledTaskArguments(
  webDir: string,
  options?: BuildWin32TaskScriptOptions
): ScheduledTaskArguments {
  const resolvedWebDir = path.resolve(webDir)
  const nodeExe = options?.nodeExecPath?.trim() || process.execPath
  const tsxCli =
    options?.tsxCliPath?.trim() ||
    path.resolve(resolvedWebDir, "node_modules", "tsx", "dist", "cli.mjs")
  const syncScript = path.resolve(resolvedWebDir, "scripts", "vendor-sync.ts")

  const rawConfirmHost = (
    options?.confirmTargetHost ??
    process.env.ALRAMLAH_SYNC_CONFIRMED_HOST ??
    ""
  )
    .trim()
    .toLowerCase()
  const confirmedHost =
    rawConfirmHost && /^[a-z0-9.-]+$/i.test(rawConfirmHost)
      ? rawConfirmHost
      : ""
  const confirmTargetArg = confirmedHost
    ? ` '--confirm-target=${confirmedHost}'`
    : ""

  const innerCommand = `& ${psSingleQuote(nodeExe)} ${psSingleQuote(tsxCli)} ${psSingleQuote(syncScript)} 'run' '--scheduled'${confirmTargetArg}`
  const encodedCommand = encodePowerShellCommand(innerCommand)
  const psArgs = `-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand ${encodedCommand}`

  return {
    innerCommand,
    encodedCommand,
    psArgs,
  }
}

export function buildInstallScheduledTaskScript(
  webDir: string,
  options?: BuildWin32TaskScriptOptions
): string {
  const resolvedWebDir = path.resolve(webDir)
  const { psArgs } = buildScheduledTaskArguments(resolvedWebDir, options)

  return [
    "$ErrorActionPreference = 'Stop'",
    `$TaskName = ${psSingleQuote(WIN32_SYNC_TASK_NAME)}`,
    `$WebDir = ${psSingleQuote(resolvedWebDir)}`,
    `$Action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ${psSingleQuote(psArgs)} -WorkingDirectory $WebDir`,
    `$Trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes ${WIN32_SYNC_INTERVAL_MINUTES}) -RepetitionDuration (New-TimeSpan -Days 3650)`,
    "$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 42)",
    "$Settings.Priority = 4",
    "Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description 'Al Ramlah Travels canonical anti-burst two-phase drip vendor sync (every 60m, PKT 09:00-23:00).' -Force | Out-Null",
  ].join("; ")
}

export function installScheduledTask(options: {
  webDir: string
  platform?: NodeJS.Platform
  execCommand?: ExecCommandFn
  confirmTargetHost?: string
  nodeExecPath?: string
  tsxCliPath?: string
}): Win32ScheduleStatus {
  const platform = options.platform ?? process.platform
  if (platform !== "win32") {
    throw new Error(
      "Windows Task Scheduler installation is only supported on win32."
    )
  }
  const exec = options.execCommand ?? defaultExecCommand
  const psScript = buildInstallScheduledTaskScript(options.webDir, {
    confirmTargetHost: options.confirmTargetHost,
    nodeExecPath: options.nodeExecPath,
    tsxCliPath: options.tsxCliPath,
  })
  const res = exec("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-WindowStyle",
    "Hidden",
    "-ExecutionPolicy",
    "Bypass",
    "-EncodedCommand",
    encodePowerShellCommand(psScript),
  ])

  if (res.status !== 0) {
    throw new Error(
      `Failed to install Windows Scheduled Task "${WIN32_SYNC_TASK_NAME}": ${res.stderr || res.stdout}`
    )
  }

  return getScheduledTaskStatus({ platform, execCommand: exec })
}

export function uninstallScheduledTask(options?: {
  platform?: NodeJS.Platform
  execCommand?: ExecCommandFn
}): { removed: boolean; status: Win32ScheduleStatus } {
  const platform = options?.platform ?? process.platform
  if (platform !== "win32") {
    throw new Error(
      "Windows Task Scheduler removal is only supported on win32."
    )
  }

  const exec = options?.execCommand ?? defaultExecCommand
  const current = getScheduledTaskStatus({ platform, execCommand: exec })
  if (!current.installed) {
    return { removed: false, status: current }
  }

  const res = exec("schtasks.exe", [
    "/Delete",
    "/TN",
    WIN32_SYNC_TASK_NAME,
    "/F",
  ])
  if (res.status !== 0) {
    throw new Error(
      `Failed to uninstall Windows Scheduled Task "${WIN32_SYNC_TASK_NAME}": ${res.stderr || res.stdout}`
    )
  }

  return {
    removed: true,
    status: getScheduledTaskStatus({ platform, execCommand: exec }),
  }
}
