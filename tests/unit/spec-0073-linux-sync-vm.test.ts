// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { VENDOR_REGISTRY } from "@/lib/domain/vendor-registry"
import { resolveVendorMcpConfigs } from "@/lib/vendor-sync-runner/mcp-transport"
import {
  SYSTEMD_SYNC_INTERVAL_MINUTES,
  SYSTEMD_SYNC_SERVICE_NAME,
  SYSTEMD_SYNC_TIMER_NAME,
} from "@/lib/vendor-sync-runner/scheduler"
import { vendorSyncConfigSchema } from "@/lib/vendor-sync-runner/types"

const WEB_DIR = path.resolve(import.meta.dirname, "..", "..")
const REPO_ROOT = path.resolve(WEB_DIR, "..")
const OPS_DIR = path.join(WEB_DIR, "ops", "linux-sync-vm")
const SYSTEMD_DIR = path.join(OPS_DIR, "systemd")
const ENV_DIR = path.join(OPS_DIR, "env")
const SCRIPTS_DIR = path.join(OPS_DIR, "scripts")

const VENDOR_MANIFEST_MAP = [
  {
    key: "upsky",
    runnerKey: "upsky",
    port: 8788,
    cdpPort: 9334,
    xvfbDisplay: 94,
    usesCdp: true,
    envPrefix: "UPSKY_MCP",
    credFileVar: "UPSKY_MCP_CREDENTIALS_FILE",
  },
  {
    key: "saer",
    runnerKey: "saer",
    port: 8789,
    cdpPort: null,
    xvfbDisplay: null,
    usesCdp: false,
    envPrefix: "SAER_MCP",
    credFileVar: "SAER_MCP_CREDENTIALS_FILE",
  },
  {
    key: "tfctours",
    runnerKey: "tfc",
    port: 8790,
    cdpPort: 9336,
    xvfbDisplay: 96,
    usesCdp: true,
    envPrefix: "TFC_MCP",
    credFileVar: "TFC_MCP_CREDENTIALS_FILE",
  },
  {
    key: "jinnah",
    runnerKey: "jinnah",
    port: 8791,
    cdpPort: null,
    xvfbDisplay: null,
    usesCdp: false,
    envPrefix: "JINNAH_MCP",
    credFileVar: "JINNAH_MCP_ENV_FILE",
  },
  {
    key: "rahimia",
    runnerKey: "rahimia",
    port: 8792,
    cdpPort: null,
    xvfbDisplay: null,
    usesCdp: false,
    envPrefix: "RAHIMIA_MCP",
    credFileVar: "RAHIMIA_MCP_ENV_FILE",
  },
  {
    key: "kpttravels",
    runnerKey: "kpt",
    port: 8793,
    cdpPort: null,
    xvfbDisplay: null,
    usesCdp: false,
    envPrefix: "KPTTRAVELS_MCP",
    credFileVar: "KPTTRAVELS_MCP_ENV_FILE",
  },
  {
    key: "skypass",
    runnerKey: "skypass",
    port: 8794,
    cdpPort: null,
    xvfbDisplay: null,
    usesCdp: false,
    envPrefix: "SKYPASS_MCP",
    credFileVar: "SKYPASS_MCP_ENV_FILE",
  },
  {
    key: "travelnetwork",
    runnerKey: "travelnetwork",
    port: 8795,
    cdpPort: null,
    xvfbDisplay: null,
    usesCdp: false,
    envPrefix: "TRAVELNETWORK_MCP",
    credFileVar: "TRAVELNETWORK_MCP_ENV_FILE",
  },
] as const

function walkFiles(dirPath: string): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const absPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(absPath))
    } else if (entry.isFile()) {
      results.push(absPath)
    }
  }
  return results.sort()
}

function readRaw(filePath: string): string {
  return fs.readFileSync(filePath, "utf8")
}

describe("Spec 0073: Linux Cloud Sync VM Manifests, Systemd Units & Hygiene", () => {
  it("ships the complete Linux VM manifest inventory under web/ops/linux-sync-vm/", () => {
    const expectedFiles = [
      path.join(OPS_DIR, "README.md"),
      path.join(SYSTEMD_DIR, SYSTEMD_SYNC_SERVICE_NAME),
      path.join(SYSTEMD_DIR, SYSTEMD_SYNC_TIMER_NAME),
      path.join(SYSTEMD_DIR, "alramlah-mcp-coordinators.target"),
      path.join(SYSTEMD_DIR, "alramlah-cdp-upsky.service"),
      path.join(SYSTEMD_DIR, "alramlah-cdp-tfctours.service"),
      path.join(SYSTEMD_DIR, "alramlah-sync-backup.service"),
      path.join(SYSTEMD_DIR, "alramlah-sync-backup.timer"),
      ...VENDOR_MANIFEST_MAP.map((v) =>
        path.join(SYSTEMD_DIR, `alramlah-mcp-${v.key}.service`)
      ),
      path.join(ENV_DIR, "vendor-sync.env.example"),
      ...VENDOR_MANIFEST_MAP.map((v) =>
        path.join(ENV_DIR, `mcp-${v.key}.env.example`)
      ),
      path.join(SCRIPTS_DIR, "provision-sync-vm.sh"),
      path.join(SCRIPTS_DIR, "healthcheck-sync-vm.sh"),
      path.join(SCRIPTS_DIR, "backup-sync-state.sh"),
    ]

    for (const filePath of expectedFiles) {
      expect(
        fs.existsSync(filePath),
        `Expected manifest file to exist: ${path.relative(WEB_DIR, filePath)}`
      ).toBe(true)
    }
  })

  it("enforces CONST-SYNC-01: single canonical sync runner and zero duplicate sync scripts", () => {
    const duplicatePattern =
      /(?:^|[-_])(vendor[-_]?sync|sync[-_]?all[-_]?vendors|sync[-_]?vendors|publish[-_]?all[-_]?synced)/i

    for (const check of [
      { dir: path.join(REPO_ROOT, "scripts"), allow: new Set<string>() },
      {
        dir: path.join(WEB_DIR, "scripts"),
        allow: new Set<string>(["vendor-sync.ts", "audit-and-sync-schema.ts"]),
      },
      { dir: SCRIPTS_DIR, allow: new Set<string>() },
    ]) {
      if (!fs.existsSync(check.dir)) continue
      for (const entry of fs.readdirSync(check.dir, { withFileTypes: true })) {
        if (!entry.isFile()) continue
        if (check.allow.has(entry.name)) continue
        expect(
          duplicatePattern.test(entry.name),
          `Duplicate sync runner script blocked by CONST-SYNC-01: ${path.join(check.dir, entry.name)}`
        ).toBe(false)
      }
    }

    expect(fs.existsSync(path.join(WEB_DIR, "scripts", "vendor-sync.ts"))).toBe(
      true
    )

    const syncService = readRaw(
      path.join(SYSTEMD_DIR, SYSTEMD_SYNC_SERVICE_NAME)
    )
    expect(syncService).toContain("Type=oneshot")
    expect(syncService).toContain(
      "WorkingDirectory=/opt/alramlah/al-ramlah-travels/web"
    )
    expect(syncService).toContain(
      "EnvironmentFile=/etc/alramlah/env/vendor-sync.env"
    )
    expect(syncService).toContain(
      "Environment=ALRAMLAH_SYNC_SCHEDULER_MODE=systemd"
    )
    expect(syncService).toContain(
      "ExecStart=/usr/bin/env npm run vendor:sync -- run --scheduled --confirm-target=${ALRAMLAH_SYNC_CONFIRMED_HOST}"
    )
    expect(syncService).toContain("TimeoutStartSec=2520")
    expect(syncService).toContain(
      "After=network-online.target alramlah-mcp-coordinators.target"
    )
    expect(syncService).toContain("NoNewPrivileges=yes")
    expect(syncService).toContain("UMask=0077")
  })

  it("aligns alramlah-vendor-sync.timer with scheduler.ts constants", () => {
    const timerUnit = readRaw(path.join(SYSTEMD_DIR, SYSTEMD_SYNC_TIMER_NAME))
    expect(timerUnit).toContain("OnBootSec=2min")
    expect(timerUnit).toContain(
      `OnUnitActiveSec=${SYSTEMD_SYNC_INTERVAL_MINUTES}min`
    )
    expect(timerUnit).toContain("Persistent=true")
    expect(timerUnit).toContain(`Unit=${SYSTEMD_SYNC_SERVICE_NAME}`)
    expect(timerUnit).toContain("WantedBy=timers.target")
  })

  it("matches all 8 VENDOR_REGISTRY ports (:8788-:8795), loopback 127.0.0.1 binding, and non-symlinked entrypoints", () => {
    const resolvedConfigs = resolveVendorMcpConfigs({
      homeDir: "/home/alramlah",
      platform: "linux",
      env: { ALRAMLAH_MCP_ROOT: "/opt/alramlah" },
    })

    expect(VENDOR_REGISTRY).toHaveLength(VENDOR_MANIFEST_MAP.length)

    const targetUnit = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-mcp-coordinators.target")
    )
    const runnerEnv = readRaw(path.join(ENV_DIR, "vendor-sync.env.example"))

    for (const spec of VENDOR_MANIFEST_MAP) {
      const reg = VENDOR_REGISTRY.find((entry) => entry.key === spec.key)
      expect(reg, `Missing VENDOR_REGISTRY entry for ${spec.key}`).toBeDefined()
      const cfg = resolvedConfigs[spec.runnerKey]

      expect(reg!.defaultPort).toBe(spec.port)
      expect(cfg.port).toBe(spec.port)
      expect(cfg.usesCdp).toBe(spec.usesCdp)

      const unitName = `alramlah-mcp-${spec.key}.service`
      expect(targetUnit).toContain(unitName)

      const serviceContent = readRaw(path.join(SYSTEMD_DIR, unitName))
      expect(serviceContent).toContain(
        `WorkingDirectory=/opt/alramlah/${reg!.mcpDirName}`
      )
      expect(serviceContent).toContain(
        `ExecStart=/usr/bin/node /opt/alramlah/${reg!.mcpDirName}/dist/index.js`
      )
      expect(serviceContent).toContain(
        `EnvironmentFile=/etc/alramlah/env/mcp-${spec.key}.env`
      )
      expect(serviceContent).toContain(
        `Environment=${spec.envPrefix}_HOST=127.0.0.1`
      )
      expect(serviceContent).toContain(
        `Environment=${spec.envPrefix}_PORT=${spec.port}`
      )
      expect(serviceContent).toContain(
        `Environment=${spec.credFileVar}=/etc/alramlah/env/mcp-${spec.key}.env`
      )
      expect(serviceContent).toContain("StandardInput=null")
      expect(serviceContent).toContain("NoNewPrivileges=yes")
      expect(serviceContent).toContain("UMask=0077")
      expect(serviceContent).not.toContain("0.0.0.0")

      // Verify vendor-sync.env.example has matching loopback port and home/dir entries
      expect(runnerEnv).toContain(
        `${spec.envPrefix}_DIR=/opt/alramlah/${reg!.mcpDirName}`
      )
      expect(runnerEnv).toContain(
        `${spec.envPrefix}_HOME=/var/lib/alramlah/mcp/${spec.key}`
      )
      expect(runnerEnv).toContain(`${spec.envPrefix}_HOST=127.0.0.1`)
      expect(runnerEnv).toContain(`${spec.envPrefix}_PORT=${spec.port}`)

      // Verify per-vendor .env.example matches port & loopback host
      const vendorEnv = readRaw(
        path.join(ENV_DIR, `mcp-${spec.key}.env.example`)
      )
      expect(vendorEnv).toContain(`${spec.envPrefix}_HOST=127.0.0.1`)
      expect(vendorEnv).toContain(`${spec.envPrefix}_PORT=${spec.port}`)
      expect(vendorEnv).toContain(
        `${spec.envPrefix}_HOME=/var/lib/alramlah/mcp/${spec.key}`
      )
      expect(vendorEnv).toContain(
        `${spec.credFileVar}=/etc/alramlah/env/mcp-${spec.key}.env`
      )
      expect(vendorEnv).not.toContain("0.0.0.0")
    }
  })

  it("restricts Chromium/CDP units and references strictly to upsky (:9334) and tfctours (:9336) ONLY", () => {
    const cdpServiceFiles = fs
      .readdirSync(SYSTEMD_DIR)
      .filter((name) => name.startsWith("alramlah-cdp-"))
      .sort()
    expect(cdpServiceFiles).toEqual([
      "alramlah-cdp-tfctours.service",
      "alramlah-cdp-upsky.service",
    ])

    const targetUnit = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-mcp-coordinators.target")
    )
    expect(targetUnit).toContain("alramlah-cdp-upsky.service")
    expect(targetUnit).toContain("alramlah-cdp-tfctours.service")

    for (const spec of VENDOR_MANIFEST_MAP) {
      const mcpUnit = readRaw(
        path.join(SYSTEMD_DIR, `alramlah-mcp-${spec.key}.service`)
      )
      const vendorEnv = readRaw(
        path.join(ENV_DIR, `mcp-${spec.key}.env.example`)
      )

      if (spec.usesCdp) {
        expect(mcpUnit).toContain(`alramlah-cdp-${spec.key}.service`)
        expect(mcpUnit).toContain(`${spec.envPrefix}_CDP_PORT=${spec.cdpPort}`)
        expect(vendorEnv).toContain(
          `${spec.envPrefix}_CDP_PORT=${spec.cdpPort}`
        )
        expect(vendorEnv).toContain(
          `${spec.envPrefix}_CHROME=/usr/bin/google-chrome`
        )

        const cdpUnit = readRaw(
          path.join(SYSTEMD_DIR, `alramlah-cdp-${spec.key}.service`)
        )
        expect(cdpUnit).toContain("--remote-debugging-address=127.0.0.1")
        expect(cdpUnit).toContain(`--remote-debugging-port=${spec.cdpPort}`)
        expect(cdpUnit).toContain(
          `--user-data-dir=/var/lib/alramlah/chromium/${spec.key}`
        )
        expect(cdpUnit).toContain(`-n ${spec.xvfbDisplay}`)
        expect(cdpUnit).toContain(
          `-f /var/lib/alramlah/chromium/${spec.key}/.Xauthority`
        )
        expect(cdpUnit).toContain("-nolisten tcp")
        expect(cdpUnit).toContain("MemoryMax=")
        expect(cdpUnit).toContain("Restart=on-failure")
        expect(cdpUnit).not.toContain("0.0.0.0")
      } else {
        // Pure-HTTP vendors MUST NOT have any CDP unit or Chromium/CDP references
        expect(targetUnit).not.toContain(`alramlah-cdp-${spec.key}`)
        expect(mcpUnit).not.toMatch(
          /alramlah-cdp-|CDP_PORT|MCP_CHROME|chromium|google-chrome/i
        )
        expect(vendorEnv).not.toMatch(
          /CDP_PORT|MCP_CHROME|chromium|google-chrome/i
        )
      }
    }

    // TFC Tours specifically MUST use TFC_MCP_* (not TFCTOURS_MCP_*) in unit & env
    const tfcUnit = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-mcp-tfctours.service")
    )
    const tfcEnv = readRaw(path.join(ENV_DIR, "mcp-tfctours.env.example"))
    expect(tfcUnit).not.toContain("TFCTOURS_MCP_")
    expect(tfcEnv).not.toMatch(/^TFCTOURS_MCP_/m)
  })

  it("contains zero real secrets, zero personal Windows paths, and stays paused by default (CONST-SYNC-03)", () => {
    const allFiles = walkFiles(OPS_DIR)
    expect(allFiles.length).toBeGreaterThanOrEqual(26)

    const forbiddenPatterns: ReadonlyArray<{ label: string; regex: RegExp }> = [
      { label: "Windows personal path", regex: /[A-Za-z]:[\\/]+Users[\\/]+/i },
      {
        label: "OpenAI/OpenRouter key prefix",
        regex: /\bsk-[A-Za-z0-9_-]{16,}/,
      },
      { label: "GitHub PAT", regex: /\bghp_[A-Za-z0-9]{20,}/ },
      { label: "AWS access key", regex: /\bAKIA[0-9A-Z]{16}\b/ },
      { label: "PEM private key", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
    ]

    for (const filePath of allFiles) {
      const content = readRaw(filePath)
      const relPath = path.relative(WEB_DIR, filePath)

      for (const rule of forbiddenPatterns) {
        expect(
          rule.regex.test(content),
          `${relPath} matched forbidden pattern (${rule.label})`
        ).toBe(false)
      }
    }

    // Validate every sensitive key in every .env.example is blank or an explicit placeholder
    const sensitiveKeyRegex =
      /^(?:#\s*)?([A-Z0-9_]*(?:TOKEN|PASSWORD|SECRET|AGENT_CODE|EMAIL|USERNAME|RECIPIENT))=(.*)$/
    for (const fileName of fs.readdirSync(ENV_DIR)) {
      const content = readRaw(path.join(ENV_DIR, fileName))
      for (const line of content.split("\n")) {
        const match = sensitiveKeyRegex.exec(line.trim())
        if (!match) continue
        const key = match[1]!
        const value = match[2]!.trim()
        const isSafePlaceholder =
          value === "" ||
          value.startsWith("REPLACE_WITH_") ||
          value.startsWith("age1replace_")
        expect(
          isSafePlaceholder,
          `${fileName} key ${key} has non-placeholder value "${value}"`
        ).toBe(true)
      }
    }

    // Confirm fail-closed empty ALRAMLAH_SYNC_CONFIRMED_HOST= in vendor-sync.env.example
    const runnerEnv = readRaw(path.join(ENV_DIR, "vendor-sync.env.example"))
    expect(runnerEnv).toMatch(/^ALRAMLAH_SYNC_CONFIRMED_HOST=\s*$/m)

    // Confirm provision-sync-vm.sh initializes valid paused config.json (enabled: false)
    const provisionScript = readRaw(
      path.join(SCRIPTS_DIR, "provision-sync-vm.sh")
    )
    const configMatch =
      /cat <<'EOF' > "\$\{CONFIG_JSON\}"\n([\s\S]*?)\nEOF/.exec(provisionScript)
    expect(
      configMatch,
      "provision-sync-vm.sh must initialize config.json"
    ).not.toBeNull()
    const parsedConfig = vendorSyncConfigSchema.parse(
      JSON.parse(configMatch![1]!) as unknown
    )
    expect(parsedConfig.enabled).toBe(false)
    expect(parsedConfig.activeHoursPkt).toEqual({ startHour: 9, endHour: 23 })

    // Provision script must NOT auto-enable alramlah-vendor-sync.timer outside operator instructions
    const preBanner = provisionScript.split("Next operator steps")[0] ?? ""
    expect(preBanner).not.toMatch(
      /enable\s+--now\s+alramlah-vendor-sync\.timer/
    )
  })

  it("enforces LF line endings, shell strict mode, least-privilege chmod, and read-only healthcheck hygiene", () => {
    const allFiles = walkFiles(OPS_DIR)
    for (const filePath of allFiles) {
      const raw = readRaw(filePath)
      expect(
        raw.includes("\r\n"),
        `${path.relative(WEB_DIR, filePath)} must use Unix LF line endings (zero CRLF)`
      ).toBe(false)
    }

    for (const scriptName of [
      "provision-sync-vm.sh",
      "healthcheck-sync-vm.sh",
      "backup-sync-state.sh",
    ]) {
      const script = readRaw(path.join(SCRIPTS_DIR, scriptName))
      expect(
        script.startsWith("#!/usr/bin/env bash\n"),
        `${scriptName} must start with #!/usr/bin/env bash`
      ).toBe(true)
      expect(script).toContain("set -euo pipefail")
    }

    const provisionScript = readRaw(
      path.join(SCRIPTS_DIR, "provision-sync-vm.sh")
    )
    expect(provisionScript).toContain("loginctl enable-linger")
    expect(provisionScript).toContain("chmod 700")
    expect(provisionScript).toContain("chmod 600")
    expect(provisionScript).toContain("chrony")
    expect(provisionScript).toContain("ufw default deny incoming")
    expect(provisionScript).not.toContain("v$(node -v)")
    expect(provisionScript).toContain("source ${ENV_ROOT}/vendor-sync.env")
    expect(provisionScript).toContain("--confirm-target=alramlahtravels.com")

    const readmeDoc = readRaw(path.join(OPS_DIR, "README.md"))
    expect(readmeDoc).toContain("source /etc/alramlah/env/vendor-sync.env")
    expect(readmeDoc).toContain(
      "npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com"
    )

    const healthScript = readRaw(
      path.join(SCRIPTS_DIR, "healthcheck-sync-vm.sh")
    )
    for (const spec of VENDOR_MANIFEST_MAP) {
      expect(healthScript).toContain(`|${spec.port}|`)
    }
    expect(healthScript).toContain('"upsky|9334"')
    expect(healthScript).toContain('"tfctours|9336"')
    expect(healthScript).toContain("chronyc tracking")
    expect(healthScript).toContain(
      'export ALRAMLAH_MCP_ROOT="${ALRAMLAH_CODE_ROOT:-/opt/alramlah}"'
    )
    expect(healthScript).toContain(
      'export ALRAMLAH_VENDOR_SYNC_DIR="${DATA_ROOT}/vendor-sync"'
    )
    expect(healthScript).toContain("npm run vendor:sync -- status")
    expect(healthScript).toContain("npm run vendor:sync -- schedule:status")
    // Strictly read-only: never invokes `vendor:sync -- run`
    expect(healthScript).not.toMatch(/vendor:sync\s+--\s+run\b/)

    const backupScript = readRaw(path.join(SCRIPTS_DIR, "backup-sync-state.sh"))
    expect(backupScript).toContain("umask 077")
    expect(backupScript).toContain("--exclude='*sync.lock*'")
    expect(backupScript).toContain("--exclude='mcp/*/token'")
    expect(backupScript).toContain("chmod 600")
    expect(backupScript).toContain("do_backup")
    expect(backupScript).toContain("do_restore")
    expect(backupScript).toContain("sync.lock")
    // Regression guards: non-local restore trap var + fresh-DR BACKUP_DIR creation
    expect(backupScript).toContain('RESTORE_TMP_TAR=""')
    expect(backupScript).toContain('"${RESTORE_TMP_TAR:-}"')
    expect(backupScript).not.toContain("local tmp_tar")
    const restoreFnBody = backupScript.split("do_restore() {")[1] ?? ""
    expect(restoreFnBody).toContain('mkdir -p "${BACKUP_DIR}"')

    const backupService = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-sync-backup.service")
    )
    const backupTimer = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-sync-backup.timer")
    )
    expect(backupService).toContain("backup-sync-state.sh backup")
    expect(backupTimer).toContain("Unit=alramlah-sync-backup.service")
    expect(backupTimer).toContain("Persistent=true")
  })
})
