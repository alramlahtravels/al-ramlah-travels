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
    inRegistry: true,
    port: 8788,
    mcpDirName: "upsky-mcp",
    healthName: "upsky-mcp",
    envPrefix: "UPSKY_MCP",
    credFileVar: "UPSKY_MCP_CREDENTIALS_FILE",
    proxyVar: "VENDOR_PROXY_UPSKY",
  },
  {
    key: "saer",
    runnerKey: "saer",
    inRegistry: true,
    port: 8789,
    mcpDirName: "saer-mcp",
    healthName: "saer-mcp",
    envPrefix: "SAER_MCP",
    credFileVar: "SAER_MCP_CREDENTIALS_FILE",
    proxyVar: "VENDOR_PROXY_SAER",
  },
  {
    key: "tfctours",
    runnerKey: "tfc",
    inRegistry: true,
    port: 8790,
    mcpDirName: "tfctours-mcp",
    healthName: "tfctours-mcp",
    envPrefix: "TFC_MCP",
    credFileVar: "TFC_MCP_CREDENTIALS_FILE",
    proxyVar: "VENDOR_PROXY_TFCTOURS",
  },
  {
    key: "jinnah",
    runnerKey: "jinnah",
    inRegistry: true,
    port: 8791,
    mcpDirName: "jinnah-travels-mcp",
    healthName: "jinnah-travels-mcp",
    envPrefix: "JINNAH_MCP",
    credFileVar: "JINNAH_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_JINNAH",
  },
  {
    key: "rahimia",
    runnerKey: "rahimia",
    inRegistry: true,
    port: 8792,
    mcpDirName: "rahimia-mcp",
    healthName: "rahimia-mcp",
    envPrefix: "RAHIMIA_MCP",
    credFileVar: "RAHIMIA_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_RAHIMIA",
  },
  {
    key: "kpttravels",
    runnerKey: "kpt",
    inRegistry: true,
    port: 8793,
    mcpDirName: "kpttravels-mcp",
    healthName: "kpttravels-mcp",
    envPrefix: "KPTTRAVELS_MCP",
    credFileVar: "KPTTRAVELS_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_KPTTRAVELS",
  },
  {
    key: "skypass",
    runnerKey: "skypass",
    inRegistry: true,
    port: 8794,
    mcpDirName: "skypass-mcp",
    healthName: "skypass-mcp",
    envPrefix: "SKYPASS_MCP",
    credFileVar: "SKYPASS_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_SKYPASS",
  },
  {
    key: "travelnetwork",
    runnerKey: "travelnetwork",
    inRegistry: true,
    port: 8795,
    mcpDirName: "travelnetwork-mcp",
    healthName: "travelnetwork-mcp",
    envPrefix: "TRAVELNETWORK_MCP",
    credFileVar: "TRAVELNETWORK_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_TRAVELNETWORK",
  },
  {
    key: "alhaider",
    runnerKey: "alhaider",
    inRegistry: true,
    port: 8796,
    mcpDirName: "alhaider-mcp",
    healthName: "alhaider-mcp",
    envPrefix: "ALHAIDER_MCP",
    credFileVar: "ALHAIDER_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_ALHAIDER",
  },
  {
    key: "alsaboor",
    runnerKey: "alsaboor",
    inRegistry: true,
    port: 8797,
    mcpDirName: "alsaboor-mcp",
    healthName: "alsaboor-mcp",
    envPrefix: "ALSABOOR_MCP",
    credFileVar: "ALSABOOR_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_ALSABOOR",
  },
  {
    key: "mct",
    runnerKey: "mct",
    inRegistry: true,
    port: 8798,
    mcpDirName: "mct-mcp",
    healthName: "mct-mcp",
    envPrefix: "MCT_MCP",
    credFileVar: "MCT_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_MCT",
  },
  {
    key: "amaarshoaib",
    runnerKey: "amaarshoaib",
    inRegistry: true,
    port: 8799,
    mcpDirName: "amaarshoaib-mcp",
    healthName: "amaarshoaib-mcp",
    envPrefix: "AMAARSHOAIB_MCP",
    credFileVar: "AMAARSHOAIB_MCP_ENV_FILE",
    proxyVar: "VENDOR_PROXY_AMAARSHOAIB",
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

describe("Spec 0073 & Spec 0081: Zero-Chrome 12-Vendor Linux Cloud Sync VM Manifests & Hygiene", () => {
  it("ships the complete 12-vendor Pure-HTTP Linux VM manifest inventory under web/ops/linux-sync-vm/", () => {
    const expectedFiles = [
      path.join(OPS_DIR, "README.md"),
      path.join(SYSTEMD_DIR, SYSTEMD_SYNC_SERVICE_NAME),
      path.join(SYSTEMD_DIR, SYSTEMD_SYNC_TIMER_NAME),
      path.join(SYSTEMD_DIR, "alramlah-mcp-coordinators.target"),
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

  it("matches all 12 Pure-HTTP MCP units (:8788-:8799), VENDOR_REGISTRY parity, loopback 127.0.0.1 binding, and hardening", () => {
    const resolvedConfigs = resolveVendorMcpConfigs({
      homeDir: "/home/alramlah",
      platform: "linux",
      env: { ALRAMLAH_MCP_ROOT: "/opt/alramlah" },
    })

    const registryVendors = VENDOR_MANIFEST_MAP.filter((v) => v.inRegistry)
    expect(VENDOR_REGISTRY).toHaveLength(registryVendors.length)

    const targetUnit = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-mcp-coordinators.target")
    )
    const runnerEnv = readRaw(path.join(ENV_DIR, "vendor-sync.env.example"))

    for (const spec of VENDOR_MANIFEST_MAP) {
      if (spec.inRegistry && spec.runnerKey !== null) {
        const reg = VENDOR_REGISTRY.find((entry) => entry.key === spec.key)
        expect(
          reg,
          `Missing VENDOR_REGISTRY entry for ${spec.key}`
        ).toBeDefined()
        expect(reg!.defaultPort).toBe(spec.port)
        expect(reg!.mcpDirName).toBe(spec.mcpDirName)
        expect(reg!.healthName).toBe(spec.healthName)

        const cfg = resolvedConfigs[spec.runnerKey]
        expect(cfg.port).toBe(spec.port)
        expect(cfg.usesCdp).toBe(false)
      }

      const unitName = `alramlah-mcp-${spec.key}.service`
      expect(targetUnit).toContain(unitName)

      const serviceContent = readRaw(path.join(SYSTEMD_DIR, unitName))
      expect(serviceContent).toContain(
        `WorkingDirectory=/opt/alramlah/${spec.mcpDirName}`
      )
      expect(serviceContent).toContain(
        `ExecStart=/usr/bin/node /opt/alramlah/${spec.mcpDirName}/dist/index.js`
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
      expect(serviceContent).toMatch(/^MemoryHigh=\d+M$/m)
      expect(serviceContent).toMatch(/^MemoryMax=\d+M$/m)
      expect(serviceContent).toContain("StandardInput=null")
      expect(serviceContent).toContain("NoNewPrivileges=yes")
      expect(serviceContent).toContain("UMask=0077")
      expect(serviceContent).not.toContain("0.0.0.0")

      // Verify vendor-sync.env.example has matching loopback port and home/dir entries
      expect(runnerEnv).toContain(
        `${spec.envPrefix}_DIR=/opt/alramlah/${spec.mcpDirName}`
      )
      expect(runnerEnv).toContain(
        `${spec.envPrefix}_HOME=/var/lib/alramlah/mcp/${spec.key}`
      )
      expect(runnerEnv).toContain(`${spec.envPrefix}_HOST=127.0.0.1`)
      expect(runnerEnv).toContain(`${spec.envPrefix}_PORT=${spec.port}`)

      // Verify per-vendor .env.example matches port, loopback host, and commented proxy placeholder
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
      expect(vendorEnv).toContain(`# ${spec.proxyVar}=`)
      expect(vendorEnv).not.toContain("0.0.0.0")
    }
  })

  it("enforces 100% Zero-Chrome across all 12 MCP units, env templates, target, and scripts (Spec 0081 D-12)", () => {
    const cdpServiceFiles = fs
      .readdirSync(SYSTEMD_DIR)
      .filter((name) => name.startsWith("alramlah-cdp-"))
      .sort()
    expect(cdpServiceFiles).toEqual([])

    const targetUnit = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-mcp-coordinators.target")
    )
    expect(targetUnit).not.toMatch(/alramlah-cdp-|chromium|google-chrome|xvfb/i)

    const legacyChromePattern =
      /alramlah-cdp-|CDP_PORT|MCP_CHROME|google-chrome|chromium|xvfb|x11vnc|\b9334\b|\b9336\b/i

    for (const spec of VENDOR_MANIFEST_MAP) {
      const mcpUnit = readRaw(
        path.join(SYSTEMD_DIR, `alramlah-mcp-${spec.key}.service`)
      )
      const vendorEnv = readRaw(
        path.join(ENV_DIR, `mcp-${spec.key}.env.example`)
      )
      expect(
        mcpUnit,
        `alramlah-mcp-${spec.key}.service must not reference CDP/Chrome`
      ).not.toMatch(legacyChromePattern)
      expect(
        vendorEnv,
        `mcp-${spec.key}.env.example must not reference CDP/Chrome`
      ).not.toMatch(legacyChromePattern)
    }

    for (const scriptName of [
      "provision-sync-vm.sh",
      "healthcheck-sync-vm.sh",
      "backup-sync-state.sh",
    ]) {
      const script = readRaw(path.join(SCRIPTS_DIR, scriptName))
      expect(
        script,
        `${scriptName} must not reference CDP/Chrome/Xvfb`
      ).not.toMatch(legacyChromePattern)
    }

    const runnerEnv = readRaw(path.join(ENV_DIR, "vendor-sync.env.example"))
    expect(runnerEnv).not.toMatch(/CDP-backed|alramlah-cdp-|9334|9336/i)

    // TFC Tours specifically MUST use TFC_MCP_* (not TFCTOURS_MCP_*) in unit & env
    const tfcUnit = readRaw(
      path.join(SYSTEMD_DIR, "alramlah-mcp-tfctours.service")
    )
    const tfcEnv = readRaw(path.join(ENV_DIR, "mcp-tfctours.env.example"))
    expect(tfcUnit).not.toContain("TFCTOURS_MCP_")
    expect(tfcEnv).not.toMatch(/^TFCTOURS_MCP_/m)

    // New 4 Pure-HTTP MCPs must stay capped at MemoryHigh=96M / MemoryMax=128M
    for (const slug of ["alhaider", "alsaboor", "mct", "amaarshoaib"]) {
      const unit = readRaw(path.join(SYSTEMD_DIR, `alramlah-mcp-${slug}.service`))
      expect(unit).toContain("MemoryHigh=96M")
      expect(unit).toContain("MemoryMax=128M")
    }
  })

  it("contains zero real secrets, zero personal Windows paths, and stays paused by default (CONST-SYNC-03)", () => {
    const allFiles = walkFiles(OPS_DIR)
    expect(allFiles.length).toBeGreaterThanOrEqual(34)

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
      /^(?:#\s*)?([A-Z0-9_]*(?:TOKEN|PASSWORD|SECRET|AGENT_CODE|EMAIL|USERNAME|RECIPIENT|VAULT_KEY))=(.*)$/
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
    for (const spec of VENDOR_MANIFEST_MAP) {
      expect(provisionScript).toContain(
        `ensure_symlink "\${SERVICE_HOME}/.${spec.mcpDirName}" "\${DATA_ROOT}/mcp/${spec.key}"`
      )
    }

    const readmeDoc = readRaw(path.join(OPS_DIR, "README.md"))
    expect(readmeDoc).toContain("source /etc/alramlah/env/vendor-sync.env")
    expect(readmeDoc).toContain(
      "npm run vendor:sync -- run --manual --dry-run --confirm-target=alramlahtravels.com"
    )
    expect(readmeDoc).toContain("~200–300 MB")

    const healthScript = readRaw(
      path.join(SCRIPTS_DIR, "healthcheck-sync-vm.sh")
    )
    for (const spec of VENDOR_MANIFEST_MAP) {
      expect(healthScript).toContain(`|${spec.port}|`)
      expect(healthScript).toContain(`alramlah-mcp-${spec.key}.service`)
    }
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
