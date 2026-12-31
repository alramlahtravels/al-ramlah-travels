import fs from "node:fs"
import path from "node:path"

const SCRIPT_DIR =
  import.meta.dirname ??
  path.dirname(
    decodeURIComponent(
      new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
    )
  )
const WEB_DIR = path.resolve(SCRIPT_DIR, "..")
const REPO_ROOT = path.resolve(WEB_DIR, "..")
const CONTENT_DIR = path.join(REPO_ROOT, "content")

const PER_AGENTS_MAX_BYTES = 24_000
const TOTAL_AGENTS_MAX_BYTES = 120_000
const VALID_SCOPE_STATUSES = new Set([
  "done",
  "in-progress",
  "planned",
  "existing",
  "dropped",
])
const VALID_CONTENT_STATUSES = new Set([
  "planned",
  "scripted",
  "rendered",
  "approved",
  "scheduled",
  "published",
  "archived",
])
const REQUIRED_CONTENT_PLATFORMS = [
  "instagram",
  "facebook",
  "youtube",
  "tiktok",
  "gbp",
]
const WALK_SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".git",
  ".agents",
  ".claude",
  ".trigger",
  "playwright-report",
  "test-results",
  "coverage",
  "dist",
  "build",
  "graphify-out",
])
const CANONICAL_DESIGN_HEADINGS = [
  "Overview",
  "Colors",
  "Typography",
  "Layout",
  "Elevation & Depth",
  "Shapes",
  "Components",
  "Do's and Don'ts",
]

function readUtf8(filePath) {
  return fs
    .readFileSync(filePath, "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
}

function hasExactCaseFile(dirPath, exactName) {
  if (!fs.existsSync(dirPath)) return false
  try {
    return fs.readdirSync(dirPath).includes(exactName)
  } catch {
    return false
  }
}

function stripMarkdownCode(markdown) {
  const withoutFences = markdown.replace(
    /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm,
    (m) => m.replace(/[^\n]/g, "")
  )
  return withoutFences.replace(/`[^`\n]+`/g, "")
}

/**
 * Extracts relative markdown links `[label](target)` while ignoring external URLs,
 * hash-only anchors, and code blocks, and supporting balanced parentheses in Next.js
 * route groups such as `app/(public)/AGENTS.md`.
 */
function extractRelativeMarkdownLinks(markdown) {
  const cleaned = stripMarkdownCode(markdown)
  const links = []
  const lines = cleaned.split("\n")

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx]
    let pos = 0

    while (pos < line.length) {
      const bracketClose = line.indexOf("](", pos)
      if (bracketClose === -1) break

      const openParen = bracketClose + 1
      let cursor = openParen + 1
      let rawTarget = ""

      if (line[cursor] === "<") {
        const angleClose = line.indexOf(">", cursor + 1)
        if (angleClose === -1) {
          pos = bracketClose + 2
          continue
        }
        rawTarget = line.slice(cursor + 1, angleClose).trim()
        const closingParen = line.indexOf(")", angleClose + 1)
        pos = closingParen === -1 ? angleClose + 1 : closingParen + 1
      } else {
        let depth = 1
        while (cursor < line.length && depth > 0) {
          const ch = line[cursor]
          if (ch === "\\") {
            cursor += 2
            continue
          }
          if (ch === "(") depth++
          else if (ch === ")") depth--
          if (depth > 0) cursor++
        }
        if (depth !== 0) {
          pos = bracketClose + 2
          continue
        }
        rawTarget = line.slice(openParen + 1, cursor).trim()
        pos = cursor + 1
      }

      if (!rawTarget) continue

      const titleMatch = rawTarget.match(/^(\S+?)\s+["'][\s\S]*["']$/)
      const targetNoTitle = (titleMatch ? titleMatch[1] : rawTarget).trim()
      if (!targetNoTitle || targetNoTitle.startsWith("#")) continue
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(targetNoTitle)) continue

      const noHash = targetNoTitle.split("#")[0].split("?")[0].trim()
      if (!noHash) continue

      let cleanTarget = noHash
      try {
        cleanTarget = decodeURIComponent(noHash)
      } catch {
        cleanTarget = noHash
      }

      links.push({
        line: lineIdx + 1,
        rawTarget: targetNoTitle,
        cleanTarget,
      })
    }
  }

  return links
}

function collectGovernanceDirs(dirPath, results) {
  if (!fs.existsSync(dirPath)) return
  const entries = fs.readdirSync(dirPath, { withFileTypes: true })
  const hasAgents = entries.some((e) => e.isFile() && e.name === "AGENTS.md")
  const hasClaude = entries.some((e) => e.isFile() && e.name === "CLAUDE.md")
  if (hasAgents || hasClaude) {
    results.push({ dirPath, hasAgents, hasClaude })
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    if (WALK_SKIP_DIRS.has(entry.name) || entry.name.startsWith("wt-")) continue
    collectGovernanceDirs(path.join(dirPath, entry.name), results)
  }
}

function relToRepo(absPath) {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join("/")
}

function parseYamlFrontmatter(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---(?:\n|$)/)
  return match ? match[1] : null
}

// =============================================================================
// CHECK 1: Rules Budget & Link Integrity
// =============================================================================
function checkRulesBudgetAndLinks() {
  const failures = []
  const dirMap = new Map()

  for (const requiredDir of [REPO_ROOT, WEB_DIR, CONTENT_DIR]) {
    dirMap.set(requiredDir, {
      dirPath: requiredDir,
      hasAgents: hasExactCaseFile(requiredDir, "AGENTS.md"),
      hasClaude: hasExactCaseFile(requiredDir, "CLAUDE.md"),
    })
  }

  const discoveredWeb = []
  collectGovernanceDirs(WEB_DIR, discoveredWeb)
  collectGovernanceDirs(CONTENT_DIR, discoveredWeb)
  for (const item of discoveredWeb) {
    dirMap.set(item.dirPath, item)
  }

  let totalBytes = 0
  let agentsCount = 0
  let linksChecked = 0

  for (const { dirPath, hasAgents, hasClaude } of dirMap.values()) {
    const relDir = relToRepo(dirPath) || "."
    if (!hasAgents) {
      failures.push(`Missing AGENTS.md in ${relDir}`)
      continue
    }
    if (!hasClaude) {
      failures.push(`Missing paired CLAUDE.md in ${relDir}`)
    }

    const agentsPath = path.join(dirPath, "AGENTS.md")
    const size = fs.statSync(agentsPath).size
    agentsCount++
    totalBytes += size

    if (size >= PER_AGENTS_MAX_BYTES) {
      failures.push(
        `${relToRepo(agentsPath)} exceeds ${PER_AGENTS_MAX_BYTES} byte cap (${size} bytes)`
      )
    }

    const content = readUtf8(agentsPath)
    const links = extractRelativeMarkdownLinks(content)
    for (const link of links) {
      linksChecked++
      const resolved = path.resolve(dirPath, link.cleanTarget)
      if (!fs.existsSync(resolved)) {
        failures.push(
          `${relToRepo(agentsPath)}:${link.line} broken link "${link.rawTarget}" -> ${relToRepo(resolved)}`
        )
      }
    }
  }

  if (totalBytes >= TOTAL_AGENTS_MAX_BYTES) {
    failures.push(
      `Total AGENTS.md size ${totalBytes} bytes exceeds healthy budget (${TOTAL_AGENTS_MAX_BYTES} bytes)`
    )
  }

  return {
    id: 1,
    name: "Rules Budget & Link Integrity",
    passed: failures.length === 0,
    detail: `${agentsCount} AGENTS.md (${totalBytes}B), ${linksChecked} links`,
    failures,
  }
}

// =============================================================================
// CHECK 2: Skills Registry & Frontmatter
// =============================================================================
function checkSkillsRegistryAndFrontmatter() {
  const failures = []
  const skillsJsonPath = path.join(REPO_ROOT, ".agents", "skills.json")
  const canonicalSkillsDir = path.join(WEB_DIR, ".agents", "skills")
  const mountedSkillDirs = []

  if (!fs.existsSync(skillsJsonPath)) {
    failures.push("Missing ../.agents/skills.json")
  } else {
    try {
      const parsed = JSON.parse(readUtf8(skillsJsonPath))
      const entries = Array.isArray(parsed.entries) ? parsed.entries : []
      for (const entry of entries) {
        if (!entry || typeof entry.path !== "string") continue
        mountedSkillDirs.push(path.resolve(REPO_ROOT, entry.path))
      }
      const resolvesToCanonical = mountedSkillDirs.some(
        (resolved) =>
          path.normalize(resolved).toLowerCase() ===
          path.normalize(canonicalSkillsDir).toLowerCase()
      )
      if (!resolvesToCanonical) {
        failures.push(
          `../.agents/skills.json does not resolve to ${relToRepo(canonicalSkillsDir)}`
        )
      }
    } catch (err) {
      failures.push(`Invalid JSON in ../.agents/skills.json: ${err.message}`)
    }
  }

  const dirsToVerify =
    mountedSkillDirs.length > 0 ? mountedSkillDirs : [canonicalSkillsDir]
  let totalSkillsVerified = 0

  for (const targetSkillsDir of dirsToVerify) {
    if (!fs.existsSync(targetSkillsDir)) {
      failures.push(
        `Missing mounted skills directory ${relToRepo(targetSkillsDir)}`
      )
      continue
    }

    const skillDirs = fs
      .readdirSync(targetSkillsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort()

    if (skillDirs.length === 0) {
      failures.push(
        `No skill directories found in ${relToRepo(targetSkillsDir)}`
      )
      continue
    }

    for (const dirName of skillDirs) {
      const skillDir = path.join(targetSkillsDir, dirName)
      if (!hasExactCaseFile(skillDir, "SKILL.md")) {
        failures.push(`Missing SKILL.md in ${relToRepo(skillDir)}`)
        continue
      }

      totalSkillsVerified++
      const md = readUtf8(path.join(skillDir, "SKILL.md"))
      const fm = parseYamlFrontmatter(md)
      if (!fm) {
        failures.push(
          `${relToRepo(skillDir)}/SKILL.md missing YAML frontmatter`
        )
        continue
      }

      const hasName = /^name:\s*["']?[^"'\n\s>|\-]+.*$/m.test(fm)
      const hasInlineDesc = /^description:\s*(?![>|]\s*$)["']?\S+.*$/m.test(fm)
      const hasBlockDesc =
        /^description:\s*[>|][+-]?\s*\n(?:[ \t]+\S.*\n?)+/m.test(fm)

      if (!hasName) {
        failures.push(
          `${relToRepo(skillDir)}/SKILL.md missing frontmatter "name:"`
        )
      }
      if (!hasInlineDesc && !hasBlockDesc) {
        failures.push(
          `${relToRepo(skillDir)}/SKILL.md missing frontmatter "description:"`
        )
      }
    }
  }

  return {
    id: 2,
    name: "Skills Registry & Frontmatter",
    passed: failures.length === 0,
    detail: `${totalSkillsVerified} skills verified across ${dirsToVerify.length} mount(s)`,
    failures,
  }
}

function normalizeMcpCommand(triggerCfg) {
  let command = String(triggerCfg?.command ?? "").trim()
  let args = Array.isArray(triggerCfg?.args) ? triggerCfg.args.map(String) : []
  if (
    command.toLowerCase() === "cmd" &&
    args[0]?.toLowerCase() === "/c" &&
    args.length > 1
  ) {
    command = args[1]
    args = args.slice(2)
  }
  return { command, args }
}

// =============================================================================
// CHECK 3: Multi-Harness MCP Parity
// =============================================================================
function checkMultiHarnessMcpParity() {
  const failures = []
  const expectedGscDir = path.resolve(REPO_ROOT, "services", "mcp-gsc")
  const expectedVendorMcps = [
    { key: "upsky", dirName: "upsky-mcp" },
    { key: "saer", dirName: "saer-mcp" },
    { key: "tfctours", dirName: "tfctours-mcp" },
    { key: "jinnah", dirName: "jinnah-travels-mcp" },
    { key: "rahimia", dirName: "rahimia-mcp" },
    { key: "skypass", dirName: "skypass-mcp" },
    { key: "kpttravels", dirName: "kpttravels-mcp" },
    { key: "travelnetwork", dirName: "travelnetwork-mcp" },
    { key: "alhaider", dirName: "alhaider-mcp" },
    { key: "alsaboor", dirName: "alsaboor-mcp" },
    { key: "mct", dirName: "mct-mcp" },
    { key: "amaarshoaib", dirName: "amaarshoaib-mcp" },
  ]
  const vendorFingerprints = new Map(
    expectedVendorMcps.map((v) => [v.key, []])
  )
  // `.mcp.json` & `.gemini/settings.json` resolve relative to `REPO_ROOT`,
  // `web/.mcp.json` resolves relative to `WEB_DIR`, and the Antigravity plugin
  // `.agents/plugins/al-ramlah-workspace/mcp_config.json` resolves relative to
  // its plugin root (expanding `${PLUGIN_ROOT}` to the plugin directory).
  const pluginDir = path.join(
    REPO_ROOT,
    ".agents",
    "plugins",
    "al-ramlah-workspace"
  )
  const targets = [
    {
      filePath: path.join(REPO_ROOT, ".mcp.json"),
      baseDir: REPO_ROOT,
      isLiveMcpConfig: true,
    },
    {
      filePath: path.join(WEB_DIR, ".mcp.json"),
      baseDir: WEB_DIR,
      isLiveMcpConfig: true,
    },
    {
      filePath: path.join(REPO_ROOT, ".gemini", "settings.json"),
      baseDir: REPO_ROOT,
      isLiveMcpConfig: true,
    },
    {
      filePath: path.join(pluginDir, "plugin.json"),
      baseDir: pluginDir,
      isLiveMcpConfig: false,
    },
    {
      filePath: path.join(pluginDir, "mcp_config.json"),
      baseDir: pluginDir,
      isLiveMcpConfig: true,
    },
  ]

  const deadPathPatterns = [
    /nvm4w[\\/]+nodejs[\\/]+node_modules[\\/]+trigger\.dev/i,
    /[A-Za-z]:[\\/]+nvm4w[\\/]+/i,
    /[A-Za-z]:[\\/]+Users[\\/]+[^\\/\\s"]+/i,
  ]

  const triggerFingerprints = []
  const gscFingerprints = []
  const liveMcpCount = targets.filter((t) => t.isLiveMcpConfig).length
  let validCount = 0

  for (const target of targets) {
    const { filePath, baseDir, isLiveMcpConfig } = target
    const rel = relToRepo(filePath)
    if (!fs.existsSync(filePath)) {
      failures.push(`Missing MCP/plugin config: ${rel}`)
      continue
    }

    const raw = readUtf8(filePath)
    for (const pattern of deadPathPatterns) {
      if (pattern.test(raw)) {
        failures.push(
          `${rel} contains hardcoded machine-specific path matching ${pattern}`
        )
      }
    }

    try {
      const parsed = JSON.parse(raw)
      validCount++
      const triggerCfg = parsed?.mcpServers?.trigger
      if (triggerCfg) {
        const rawCommand = String(triggerCfg?.command ?? "").trim()
        const rawArgs = Array.isArray(triggerCfg?.args)
          ? triggerCfg.args.map(String)
          : []
        const normalized = normalizeMcpCommand(triggerCfg)
        triggerFingerprints.push({
          rel,
          rawCommand,
          rawArgs: JSON.stringify(rawArgs),
          command: normalized.command,
          args: JSON.stringify(normalized.args),
        })
      }

      if (isLiveMcpConfig) {
        const gscCfg = parsed?.mcpServers?.gsc
        if (!gscCfg || typeof gscCfg !== "object") {
          failures.push(`${rel} is missing required mcpServers.gsc entry`)
        } else {
          const normalized = normalizeMcpCommand(gscCfg)
          if (normalized.command !== "uv") {
            failures.push(
              `${rel} mcpServers.gsc command must be "uv" (found "${normalized.command}")`
            )
          }
          if (normalized.args[0] !== "run") {
            failures.push(
              `${rel} mcpServers.gsc args must start with "run" (found "${normalized.args[0] ?? ""}")`
            )
          }

          const dirFlagIdx = normalized.args.indexOf("--directory")
          const rawDirArg =
            dirFlagIdx !== -1 ? normalized.args[dirFlagIdx + 1] : undefined
          let resolvedGscDir = ""
          if (!rawDirArg || typeof rawDirArg !== "string") {
            failures.push(
              `${rel} mcpServers.gsc args must include "--directory <path>"`
            )
          } else {
            const expandedDirArg = rawDirArg.replaceAll(
              "${PLUGIN_ROOT}",
              baseDir
            )
            resolvedGscDir = path.resolve(baseDir, expandedDirArg)
            if (resolvedGscDir !== expectedGscDir) {
              failures.push(
                `${rel} mcpServers.gsc --directory "${rawDirArg}" resolves to "${resolvedGscDir}", expected "${expectedGscDir}"`
              )
            }
          }

          const entrypoint = normalized.args[normalized.args.length - 1] ?? ""
          if (entrypoint !== "gsc_server.py") {
            failures.push(
              `${rel} mcpServers.gsc entrypoint must be "gsc_server.py" (found "${entrypoint}")`
            )
          }

          const gscEnv =
            gscCfg.env && typeof gscCfg.env === "object" ? gscCfg.env : {}
          if (gscEnv.GSC_ALLOW_WRITE !== "false") {
            failures.push(
              `${rel} mcpServers.gsc.env.GSC_ALLOW_WRITE must be "false" (read-only default)`
            )
          }
          if (gscEnv.GSC_ALLOW_DESTRUCTIVE !== "false") {
            failures.push(
              `${rel} mcpServers.gsc.env.GSC_ALLOW_DESTRUCTIVE must be "false" (read-only default)`
            )
          }
          if (
            gscEnv.GSC_SKIP_OAUTH !== "false" &&
            gscEnv.GSC_SKIP_OAUTH !== "true"
          ) {
            failures.push(
              `${rel} mcpServers.gsc.env.GSC_SKIP_OAUTH must be "false" (read-only OAuth) or "true" (Service Account)`
            )
          }
          const gscAuthFile =
            gscEnv.GSC_SKIP_OAUTH === "false"
              ? gscEnv.GSC_OAUTH_CLIENT_SECRETS_FILE
              : gscEnv.GSC_CREDENTIALS_PATH
          if (
            typeof gscAuthFile !== "string" ||
            !gscAuthFile.startsWith("~/.config/claude-seo/")
          ) {
            const expectedKey =
              gscEnv.GSC_SKIP_OAUTH === "false"
                ? "GSC_OAUTH_CLIENT_SECRETS_FILE"
                : "GSC_CREDENTIALS_PATH"
            failures.push(
              `${rel} mcpServers.gsc.env.${expectedKey} must point inside "~/.config/claude-seo/" (outside Git)`
            )
          }
          if (
            typeof gscEnv.GSC_CONFIG_DIR === "string" &&
            gscEnv.GSC_CONFIG_DIR.includes("~")
          ) {
            failures.push(
              `${rel} mcpServers.gsc.env.GSC_CONFIG_DIR must not contain "~" (gsc_server.py does not tilde-expand GSC_CONFIG_DIR)`
            )
          }

          gscFingerprints.push({
            rel,
            command: normalized.command,
            resolvedDir: resolvedGscDir,
            entrypoint,
            skipOauth: gscEnv.GSC_SKIP_OAUTH ?? "",
            authFile: typeof gscAuthFile === "string" ? gscAuthFile : "",
          })
        }

        for (const vendor of expectedVendorMcps) {
          const expectedEntrypoint = path.resolve(
            REPO_ROOT,
            "..",
            vendor.dirName,
            "dist",
            "index.js"
          )
          const vendorCfg = parsed?.mcpServers?.[vendor.key]
          if (!vendorCfg || typeof vendorCfg !== "object") {
            failures.push(
              `${rel} is missing required mcpServers.${vendor.key} entry`
            )
            continue
          }
          const normalized = normalizeMcpCommand(vendorCfg)
          if (normalized.command !== "node") {
            failures.push(
              `${rel} mcpServers.${vendor.key} command must be "node" (found "${normalized.command}")`
            )
          }
          const rawEntryArg = normalized.args[0]
          let resolvedEntrypoint = ""
          if (!rawEntryArg || typeof rawEntryArg !== "string") {
            failures.push(
              `${rel} mcpServers.${vendor.key} args must specify path to ${vendor.dirName}/dist/index.js`
            )
          } else {
            const expandedEntryArg = rawEntryArg.replaceAll(
              "${PLUGIN_ROOT}",
              baseDir
            )
            resolvedEntrypoint = path.resolve(baseDir, expandedEntryArg)
            if (resolvedEntrypoint !== expectedEntrypoint) {
              failures.push(
                `${rel} mcpServers.${vendor.key} arg "${rawEntryArg}" resolves to "${resolvedEntrypoint}", expected "${expectedEntrypoint}"`
              )
            }
          }
          vendorFingerprints.get(vendor.key).push({
            rel,
            command: normalized.command,
            resolvedEntrypoint,
            extraArgsCount: Math.max(0, normalized.args.length - 1),
          })
        }
      }
    } catch (err) {
      failures.push(`Invalid JSON in ${rel}: ${err.message}`)
    }
  }

  if (triggerFingerprints.length > 1) {
    const first = triggerFingerprints[0]
    for (const item of triggerFingerprints.slice(1)) {
      if (
        item.rawCommand !== first.rawCommand ||
        item.rawArgs !== first.rawArgs
      ) {
        failures.push(
          `Trigger MCP raw Windows command mismatch (check cmd /c npx parity): ${item.rel} (${item.rawCommand} ${item.rawArgs}) !== ${first.rel} (${first.rawCommand} ${first.rawArgs})`
        )
      } else if (item.command !== first.command || item.args !== first.args) {
        failures.push(
          `Trigger MCP mismatch: ${item.rel} (${item.command} ${item.args}) !== ${first.rel} (${first.command} ${first.args})`
        )
      }
    }
  }

  if (gscFingerprints.length > 1) {
    const first = gscFingerprints[0]
    for (const item of gscFingerprints.slice(1)) {
      if (
        item.command !== first.command ||
        item.resolvedDir !== first.resolvedDir ||
        item.entrypoint !== first.entrypoint ||
        item.skipOauth !== first.skipOauth ||
        item.authFile !== first.authFile
      ) {
        failures.push(
          `GSC MCP mismatch: ${item.rel} (${item.command} ${item.resolvedDir} ${item.entrypoint} skipOauth=${item.skipOauth} auth=${item.authFile}) !== ${first.rel} (${first.command} ${first.resolvedDir} ${first.entrypoint} skipOauth=${first.skipOauth} auth=${first.authFile})`
        )
      }
    }
  }

  let vendorParityCount = 0
  for (const vendor of expectedVendorMcps) {
    const entries = vendorFingerprints.get(vendor.key) ?? []
    const expectedEntrypoint = path.resolve(
      REPO_ROOT,
      "..",
      vendor.dirName,
      "dist",
      "index.js"
    )
    let ok = entries.length === liveMcpCount
    if (entries.length > 0) {
      const first = entries[0]
      if (
        first.command !== "node" ||
        first.resolvedEntrypoint !== expectedEntrypoint ||
        first.extraArgsCount !== 0
      ) {
        ok = false
      }
      for (const item of entries.slice(1)) {
        if (
          item.command !== first.command ||
          item.resolvedEntrypoint !== first.resolvedEntrypoint ||
          item.extraArgsCount !== first.extraArgsCount
        ) {
          ok = false
          failures.push(
            `Vendor MCP (${vendor.key}) mismatch: ${item.rel} (${item.command} ${item.resolvedEntrypoint}) !== ${first.rel} (${first.command} ${first.resolvedEntrypoint})`
          )
        }
      }
    }
    if (ok) vendorParityCount++
  }

  return {
    id: 3,
    name: "Multi-Harness MCP Parity",
    passed: failures.length === 0,
    detail: `${validCount}/${targets.length} configs valid (${gscFingerprints.length}/${liveMcpCount} gsc + ${vendorParityCount}/${expectedVendorMcps.length} vendor MCP parity locked)`,
    failures,
  }
}

// =============================================================================
// CHECK 4: Design CDD Integrity (DESIGN.md & PRODUCT.md)
// =============================================================================
function checkDesignCddIntegrity() {
  const failures = []
  const designLocations = [
    { dir: WEB_DIR, label: "web/DESIGN.md" },
    { dir: REPO_ROOT, label: "DESIGN.md" },
  ]
  const productLocations = [
    { dir: WEB_DIR, label: "web/PRODUCT.md" },
    { dir: REPO_ROOT, label: "PRODUCT.md" },
  ]

  let checked = 0

  for (const loc of designLocations) {
    if (!hasExactCaseFile(loc.dir, "DESIGN.md")) {
      failures.push(`Missing exact-case ${loc.label}`)
      continue
    }
    checked++
    const content = readUtf8(path.join(loc.dir, "DESIGN.md"))
    const fm = parseYamlFrontmatter(content)
    if (!fm) {
      failures.push(`${loc.label} missing YAML frontmatter (--- ... ---)`)
    } else {
      for (const key of ["name", "colors", "typography", "components"]) {
        if (!new RegExp(`^${key}:`, "m").test(fm)) {
          failures.push(
            `${loc.label} frontmatter missing required key "${key}:"`
          )
        }
      }
    }

    for (const heading of CANONICAL_DESIGN_HEADINGS) {
      const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      if (!new RegExp(`^##\\s+${escaped}\\s*$`, "m").test(content)) {
        failures.push(
          `${loc.label} missing canonical Stitch heading "## ${heading}"`
        )
      }
    }
  }

  for (const loc of productLocations) {
    if (!hasExactCaseFile(loc.dir, "PRODUCT.md")) {
      failures.push(`Missing exact-case ${loc.label}`)
      continue
    }
    checked++
    const content = readUtf8(path.join(loc.dir, "PRODUCT.md"))
    const preamble = content.split("\n").slice(0, 6).join("\n")
    const startsWithMarker =
      content.trimStart().startsWith("<!-- impeccable:product-schema 1 -->") ||
      /^<!-- impeccable:product-schema 1 -->$/m.test(preamble)
    if (!startsWithMarker) {
      failures.push(
        `${loc.label} must start with <!-- impeccable:product-schema 1 -->`
      )
    }
  }

  return {
    id: 4,
    name: "Design CDD Integrity (DESIGN.md & PRODUCT.md)",
    passed: failures.length === 0,
    detail: `${checked}/4 design docs present`,
    failures,
  }
}

// =============================================================================
// CHECK 5: SDD Artifacts Presence & INDEX Links
// =============================================================================
function checkSddArtifactsPresence() {
  const failures = []
  const required = [
    path.join(WEB_DIR, "docs", "CONSTITUTION.md"),
    path.join(WEB_DIR, "docs", "INDEX.md"),
    path.join(WEB_DIR, "docs", "specs", "_TEMPLATE.md"),
    path.join(WEB_DIR, "test-preferences.json"),
  ]

  let present = 0
  for (const filePath of required) {
    if (!fs.existsSync(filePath)) {
      failures.push(`Missing SDD artifact: ${relToRepo(filePath)}`)
    } else {
      present++
    }
  }

  const prefsPath = path.join(WEB_DIR, "test-preferences.json")
  if (fs.existsSync(prefsPath)) {
    try {
      const prefs = JSON.parse(readUtf8(prefsPath))
      if (!prefs.tool && !prefs.gate) {
        failures.push("web/test-preferences.json must define 'tool' or 'gate'")
      }
      if (!prefs.packageManager || !prefs.testDir || !prefs.runCommand) {
        failures.push(
          "web/test-preferences.json missing packageManager, testDir, or runCommand"
        )
      }
    } catch (err) {
      failures.push(`Invalid JSON in web/test-preferences.json: ${err.message}`)
    }
  }

  const indexPath = path.join(WEB_DIR, "docs", "INDEX.md")
  let linkCount = 0
  if (fs.existsSync(indexPath)) {
    const indexDir = path.dirname(indexPath)
    const links = extractRelativeMarkdownLinks(readUtf8(indexPath))
    linkCount = links.length
    for (const link of links) {
      const resolved = path.resolve(indexDir, link.cleanTarget)
      if (!fs.existsSync(resolved)) {
        failures.push(
          `web/docs/INDEX.md:${link.line} broken link "${link.rawTarget}" -> ${relToRepo(resolved)}`
        )
      }
    }
  }

  // CONST-SYNC-01 (Spec 0044 / OD-13): Enforce single canonical vendor sync entrypoint & block script sprawl
  const canonicalSyncScript = path.join(WEB_DIR, "scripts", "vendor-sync.ts")
  if (!fs.existsSync(canonicalSyncScript)) {
    failures.push(
      `Missing canonical vendor sync entrypoint: ${relToRepo(canonicalSyncScript)} (CONST-SYNC-01)`
    )
  }

  const forbiddenLegacyScripts = [
    path.join(REPO_ROOT, "scripts", "sync-all-vendors.mjs"),
    path.join(REPO_ROOT, "scripts", "sync-all-vendors.ps1"),
    path.join(WEB_DIR, "scripts", "sync-vendors.ts"),
    path.join(WEB_DIR, "scripts", "publish-all-synced-inventory.ts"),
  ]
  for (const forbidden of forbiddenLegacyScripts) {
    if (fs.existsSync(forbidden)) {
      failures.push(
        `Forbidden duplicate vendor sync script detected: ${relToRepo(forbidden)} (CONST-SYNC-01 requires single web/scripts/vendor-sync.ts)`
      )
    }
  }

  for (const dirInfo of [
    { dir: path.join(REPO_ROOT, "scripts"), allow: new Set() },
    {
      dir: path.join(WEB_DIR, "scripts"),
      allow: new Set(["vendor-sync.ts", "audit-and-sync-schema.ts"]),
    },
  ]) {
    if (!fs.existsSync(dirInfo.dir)) continue
    for (const entry of fs.readdirSync(dirInfo.dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      if (
        /(?:^|[-_])(vendor[-_]?sync|sync[-_]?all[-_]?vendors|sync[-_]?vendors|publish[-_]?all[-_]?synced)/i.test(
          entry.name
        ) &&
        !dirInfo.allow.has(entry.name)
      ) {
        failures.push(
          `Ad-hoc vendor sync script sprawl blocked by CONST-SYNC-01: ${relToRepo(path.join(dirInfo.dir, entry.name))}`
        )
      }
    }
  }

  return {
    id: 5,
    name: "SDD Artifacts & Single-Sync-Runner Gate",
    passed: failures.length === 0,
    detail: `${present}/4 artifacts, ${linkCount} INDEX links, 1 sync CLI`,
    failures,
  }
}

// =============================================================================
// CHECK 6: Scope Table vs. Heading Status Parity
// =============================================================================
function parseScopeFeatureStatuses(scopeText) {
  const tableRows = new Map()
  const atGlanceMatch = scopeText.match(
    /## At a glance\n([\s\S]*?)(?:\n## |\n$)/
  )
  if (atGlanceMatch) {
    for (const line of atGlanceMatch[1].split("\n")) {
      const trimmed = line.trim()
      if (!trimmed.startsWith("|")) continue
      const cells = trimmed
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim())
      if (cells.length < 4) continue
      if (!/^\d+$/.test(cells[0])) continue
      const id = Number(cells[0])
      const status = cells[3].toLowerCase()
      tableRows.set(id, { id, feature: cells[1], phase: cells[2], status })
    }
  }

  const headingRows = new Map()
  const lines = scopeText.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^###\s+(\d+)\.\s+(.+)$/)
    if (!m) continue
    const id = Number(m[1])
    const parts = m[2]
      .split("·")
      .slice(1)
      .map((p) => p.trim().toLowerCase())
    const matchedStatuses = parts.filter((p) => VALID_SCOPE_STATUSES.has(p))
    headingRows.set(id, {
      id,
      line: i + 1,
      raw: lines[i],
      status: matchedStatuses.length === 1 ? matchedStatuses[0] : null,
      matchedStatuses,
    })
  }

  return { tableRows, headingRows }
}

function checkScopeParity() {
  const failures = []
  const scopePath = path.join(WEB_DIR, "docs", "scope", "scope.md")
  if (!fs.existsSync(scopePath)) {
    return {
      id: 6,
      name: "Scope Table vs. Heading Status Parity",
      passed: false,
      detail: "scope.md missing",
      failures: ["Missing web/docs/scope/scope.md"],
    }
  }

  const scopeText = readUtf8(scopePath)
  const { tableRows, headingRows } = parseScopeFeatureStatuses(scopeText)

  if (tableRows.size === 0) {
    failures.push(
      "No rows parsed under ## At a glance in web/docs/scope/scope.md"
    )
  }

  for (const [id, row] of tableRows) {
    if (!VALID_SCOPE_STATUSES.has(row.status)) {
      failures.push(`scope.md table #${id} has invalid status "${row.status}"`)
    }
    const heading = headingRows.get(id)
    if (!heading) {
      failures.push(`scope.md table #${id} has no matching ### ${id}. heading`)
      continue
    }
    if (!heading.status) {
      failures.push(
        `scope.md:${heading.line} heading #${id} lacks unambiguous status (${heading.matchedStatuses.join(", ") || "none"})`
      )
      continue
    }
    if (row.status !== heading.status) {
      failures.push(
        `scope.md #${id} status mismatch: table="${row.status}" vs heading="${heading.status}" (line ${heading.line})`
      )
    }
  }

  for (const [id, heading] of headingRows) {
    if (!tableRows.has(id)) {
      failures.push(
        `scope.md:${heading.line} heading #${id} (${heading.status ?? "unknown"}) missing from ## At a glance table`
      )
    }
  }

  return {
    id: 6,
    name: "Scope Table vs. Heading Status Parity",
    passed: failures.length === 0,
    detail: `${tableRows.size} table rows vs ${headingRows.size} headings`,
    failures,
  }
}

// =============================================================================
// CHECK 7: Spec Lifecycle & 0026+ Contract Gate
// =============================================================================
function checkSpecLifecycleAndContract() {
  const failures = []
  const specsDir = path.join(WEB_DIR, "docs", "specs")
  if (!fs.existsSync(specsDir)) {
    return {
      id: 7,
      name: "Spec Lifecycle & 0026+ Contract Gate",
      passed: false,
      detail: "docs/specs missing",
      failures: ["Missing web/docs/specs directory"],
    }
  }

  const scopePath = path.join(WEB_DIR, "docs", "scope", "scope.md")
  const doneSpecsInScope = new Set()
  if (fs.existsSync(scopePath)) {
    const scopeText = readUtf8(scopePath)
    const { headingRows } = parseScopeFeatureStatuses(scopeText)
    const lines = scopeText.split("\n")
    let currentFeatureId = null
    for (const line of lines) {
      const h = line.match(/^###\s+(\d+)\.\s+/)
      if (h) currentFeatureId = Number(h[1])
      if (currentFeatureId !== null) {
        const specLink = line.match(
          /docs\/specs\/(\d{4}-[^)\s]+(?:\.md|\/index\.md))/
        )
        if (specLink && headingRows.get(currentFeatureId)?.status === "done") {
          doneSpecsInScope.add(specLink[1])
        }
      }
    }
  }

  const specEntries = []
  for (const entry of fs.readdirSync(specsDir, { withFileTypes: true })) {
    if (entry.isFile() && /^\d{4}-.*\.md$/.test(entry.name)) {
      specEntries.push({
        relName: entry.name,
        absPath: path.join(specsDir, entry.name),
      })
    } else if (entry.isDirectory() && /^\d{4}-/.test(entry.name)) {
      const indexFile = path.join(specsDir, entry.name, "index.md")
      if (fs.existsSync(indexFile)) {
        specEntries.push({
          relName: `${entry.name}/index.md`,
          absPath: indexFile,
        })
      } else {
        failures.push(
          `web/docs/specs/${entry.name}/ directory spec is missing index.md`
        )
      }
    }
  }
  specEntries.sort((a, b) => a.relName.localeCompare(b.relName))

  let futureCount = 0
  for (const { relName: file, absPath } of specEntries) {
    const specNum = Number.parseInt(file.slice(0, 4), 10)
    const content = readUtf8(absPath)
    const header = content.split("\n").slice(0, 25).join("\n")
    const statusMatch = header.match(/^\s*(?:[-*]\s*)?\*\*Status\*\*:\s*(.+)$/m)

    if (!statusMatch || !statusMatch[1].trim()) {
      failures.push(`web/docs/specs/${file} missing **Status**: metadata line`)
      continue
    }

    const statusValue = statusMatch[1].trim()

    if (specNum <= 25) {
      if (specNum <= 23) {
        if (
          /^(Proposed|Approved(?:\s*\(Implemented\))?|In Progress)\b/i.test(
            statusValue
          )
        ) {
          failures.push(
            `web/docs/specs/${file} has stale status "${statusValue}" (expected Accepted (Implemented))`
          )
        } else if (!/^(Accepted|Superseded)\b/i.test(statusValue)) {
          failures.push(
            `web/docs/specs/${file} has unexpected status "${statusValue}"`
          )
        }
      } else {
        if (/^(Proposed|In Progress)\b/i.test(statusValue)) {
          failures.push(
            `web/docs/specs/${file} has unfinished status "${statusValue}"`
          )
        }
      }
    } else {
      futureCount++
      if (
        !/^(Proposed|In Progress|Accepted|Assumed|Superseded)\b/i.test(
          statusValue
        )
      ) {
        failures.push(
          `web/docs/specs/${file} invalid 0026+ status "${statusValue}"`
        )
      }
      if (!/\bAC-1\b/.test(content)) {
        failures.push(
          `web/docs/specs/${file} missing required AC-1 acceptance criterion`
        )
      }
      if (!/Owned Paths/i.test(content)) {
        failures.push(
          `web/docs/specs/${file} missing required Owned Paths boundary`
        )
      }
      if (!/Value Sourcing/i.test(content)) {
        failures.push(
          `web/docs/specs/${file} missing required Value Sourcing section`
        )
      }
    }

    if (
      doneSpecsInScope.has(file) &&
      /^(Proposed|In Progress)\b/i.test(statusValue)
    ) {
      failures.push(
        `web/docs/specs/${file} is linked to a "done" feature in scope.md but status is "${statusValue}"`
      )
    }
  }

  return {
    id: 7,
    name: "Spec Lifecycle & 0026+ Contract Gate",
    passed: failures.length === 0,
    detail: `${specEntries.length} specs (${futureCount} 0026+)`,
    failures,
  }
}

// =============================================================================
// CHECK 8: Content OS Governance, Calendar & Receipt Parity
// =============================================================================
function parseCalendarPostStatuses(calendarText) {
  const tableRows = new Map()
  const atGlanceMatch = calendarText.match(
    /## At a glance\n([\s\S]*?)(?:\n## |\n$)/
  )
  if (atGlanceMatch) {
    for (const line of atGlanceMatch[1].split("\n")) {
      const trimmed = line.trim()
      if (!trimmed.startsWith("|")) continue
      const cells = trimmed
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim())
      if (cells.length < 7) continue
      if (!/^\d+$/.test(cells[0])) continue
      const id = Number(cells[0])
      const ctaKeyword = cells[4].replace(/^`|`$/g, "").trim()
      const targetSpoke = cells[5].replace(/^`|`$/g, "").trim()
      const status = cells[6].toLowerCase()
      tableRows.set(id, {
        id,
        title: cells[1],
        format: cells[2].replace(/^`|`$/g, "").trim(),
        pillar: cells[3],
        ctaKeyword,
        targetSpoke,
        status,
      })
    }
  }

  const headingRows = new Map()
  const lines = calendarText.split("\n")
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^###\s+(\d+)\.\s+(.+)$/)
    if (!m) continue
    const id = Number(m[1])
    const parts = m[2]
      .split("·")
      .slice(1)
      .map((p) => p.trim().toLowerCase())
    const matchedStatuses = parts.filter((p) => VALID_CONTENT_STATUSES.has(p))
    headingRows.set(id, {
      id,
      line: i + 1,
      raw: lines[i],
      status: matchedStatuses.length === 1 ? matchedStatuses[0] : null,
      matchedStatuses,
    })
  }

  return { tableRows, headingRows }
}

function checkContentOsGovernance() {
  const failures = []
  const requiredFiles = [
    path.join(CONTENT_DIR, "docs", "CONSTITUTION.md"),
    path.join(CONTENT_DIR, "docs", "INDEX.md"),
    path.join(CONTENT_DIR, "docs", "CALENDAR.md"),
    path.join(CONTENT_DIR, "docs", "templates", "_BRIEF.md"),
    path.join(CONTENT_DIR, "docs", "templates", "_SCRIPT.md"),
    path.join(CONTENT_DIR, "docs", "templates", "_CAPTION.md"),
    path.join(CONTENT_DIR, "docs", "templates", "receipt.schema.json"),
    path.join(CONTENT_DIR, "voice", "voice.md"),
    path.join(CONTENT_DIR, "voice", "blacklist.md"),
    path.join(CONTENT_DIR, "voice", "cta-keywords.md"),
  ]

  let present = 0
  for (const filePath of requiredFiles) {
    if (!fs.existsSync(filePath)) {
      failures.push(`Missing Content OS artifact: ${relToRepo(filePath)}`)
    } else {
      present++
    }
  }

  const schemaPath = path.join(
    CONTENT_DIR,
    "docs",
    "templates",
    "receipt.schema.json"
  )
  if (fs.existsSync(schemaPath)) {
    try {
      JSON.parse(readUtf8(schemaPath))
    } catch (err) {
      failures.push(`Invalid JSON in ${relToRepo(schemaPath)}: ${err.message}`)
    }
  }

  let linksChecked = 0
  for (const docRel of [
    ["docs", "CONSTITUTION.md"],
    ["docs", "INDEX.md"],
    ["docs", "CALENDAR.md"],
    ["voice", "cta-keywords.md"],
  ]) {
    const docPath = path.join(CONTENT_DIR, ...docRel)
    if (!fs.existsSync(docPath)) continue
    const docDir = path.dirname(docPath)
    const links = extractRelativeMarkdownLinks(readUtf8(docPath))
    for (const link of links) {
      linksChecked++
      const resolved = path.resolve(docDir, link.cleanTarget)
      if (!fs.existsSync(resolved)) {
        failures.push(
          `${relToRepo(docPath)}:${link.line} broken link "${link.rawTarget}" -> ${relToRepo(resolved)}`
        )
      }
    }
  }

  const calendarPath = path.join(CONTENT_DIR, "docs", "CALENDAR.md")
  let postCount = 0
  if (fs.existsSync(calendarPath)) {
    const { tableRows, headingRows } = parseCalendarPostStatuses(
      readUtf8(calendarPath)
    )
    if (tableRows.size === 0) {
      failures.push(
        "No rows parsed under ## At a glance in content/docs/CALENDAR.md"
      )
    }

    for (const [id, row] of tableRows) {
      if (!VALID_CONTENT_STATUSES.has(row.status)) {
        failures.push(
          `content/docs/CALENDAR.md table #${id} has invalid status "${row.status}"`
        )
      }
      const heading = headingRows.get(id)
      if (!heading) {
        failures.push(
          `content/docs/CALENDAR.md table #${id} has no matching ### ${id}. heading`
        )
        continue
      }
      if (!heading.status) {
        failures.push(
          `content/docs/CALENDAR.md:${heading.line} heading #${id} lacks unambiguous status`
        )
        continue
      }
      if (row.status !== heading.status) {
        failures.push(
          `content/docs/CALENDAR.md #${id} status mismatch: table="${row.status}" vs heading="${heading.status}"`
        )
      }
    }

    for (const [id, heading] of headingRows) {
      if (!tableRows.has(id)) {
        failures.push(
          `content/docs/CALENDAR.md:${heading.line} heading #${id} missing from ## At a glance table`
        )
      }
    }

    const postsDir = path.join(CONTENT_DIR, "posts")
    if (fs.existsSync(postsDir)) {
      const postDirs = fs
        .readdirSync(postsDir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && /^\d{4}-/.test(e.name))
        .map((e) => e.name)
        .sort()

      const seenCtaKeywords = new Map()
      for (const dirName of postDirs) {
        postCount++
        const numId = Number.parseInt(dirName.slice(0, 4), 10)
        const postDir = path.join(postsDir, dirName)
        const briefPath = path.join(postDir, "BRIEF.md")
        const receiptPath = path.join(postDir, "receipt.json")

        if (!fs.existsSync(briefPath)) {
          failures.push(`Missing BRIEF.md in content/posts/${dirName}`)
        } else {
          const briefText = readUtf8(briefPath)
          if (!/Value Sourcing/i.test(briefText)) {
            failures.push(
              `content/posts/${dirName}/BRIEF.md missing required Value Sourcing section`
            )
          }
          if (!/\bAC-1\b/.test(briefText)) {
            failures.push(
              `content/posts/${dirName}/BRIEF.md missing required AC-1 acceptance criterion`
            )
          }
        }

        if (!fs.existsSync(receiptPath)) {
          failures.push(`Missing receipt.json in content/posts/${dirName}`)
          continue
        }

        try {
          const receipt = JSON.parse(readUtf8(receiptPath))
          const expectedId = dirName.slice(0, 4)
          if (receipt.id !== expectedId) {
            failures.push(
              `content/posts/${dirName}/receipt.json id "${receipt.id}" !== "${expectedId}"`
            )
          }
          if (receipt.slug !== dirName) {
            failures.push(
              `content/posts/${dirName}/receipt.json slug "${receipt.slug}" !== "${dirName}"`
            )
          }
          if (!VALID_CONTENT_STATUSES.has(receipt.status)) {
            failures.push(
              `content/posts/${dirName}/receipt.json invalid status "${receipt.status}"`
            )
          }

          const calRow = tableRows.get(numId)
          if (!calRow) {
            failures.push(
              `content/posts/${dirName} (#${numId}) is missing from content/docs/CALENDAR.md`
            )
          } else {
            if (calRow.status !== receipt.status) {
              failures.push(
                `content/posts/${dirName}/receipt.json status "${receipt.status}" !== CALENDAR.md "${calRow.status}"`
              )
            }
            if (
              receipt.landingPagePath &&
              calRow.targetSpoke &&
              receipt.landingPagePath !== calRow.targetSpoke
            ) {
              failures.push(
                `content/posts/${dirName}/receipt.json landingPagePath "${receipt.landingPagePath}" !== CALENDAR.md "${calRow.targetSpoke}"`
              )
            }
          }

          if (
            typeof receipt.landingPagePath !== "string" ||
            !receipt.landingPagePath.startsWith("/")
          ) {
            failures.push(
              `content/posts/${dirName}/receipt.json landingPagePath must start with "/"`
            )
          }

          if (receipt.ctaKeyword && receipt.status !== "archived") {
            const prev = seenCtaKeywords.get(receipt.ctaKeyword)
            if (prev) {
              failures.push(
                `Duplicate active ctaKeyword "${receipt.ctaKeyword}" across ${prev} and ${dirName}`
              )
            } else {
              seenCtaKeywords.set(receipt.ctaKeyword, dirName)
            }
          }

          for (const platform of REQUIRED_CONTENT_PLATFORMS) {
            if (
              !receipt.platforms ||
              typeof receipt.platforms[platform] !== "object"
            ) {
              failures.push(
                `content/posts/${dirName}/receipt.json missing platforms.${platform}`
              )
            }
          }
        } catch (err) {
          failures.push(
            `Invalid JSON in content/posts/${dirName}/receipt.json: ${err.message}`
          )
        }
      }
    }
  }

  return {
    id: 8,
    name: "Content OS Governance, Calendar & Receipts",
    passed: failures.length === 0,
    detail: `${present}/${requiredFiles.length} docs, ${postCount} posts, ${linksChecked} links`,
    failures,
  }
}

// =============================================================================
// CHECK 9: Drizzle Migration & Snapshot Parity (`Spec 0046`)
// =============================================================================
function checkDrizzleMigrationParity() {
  const failures = []
  const drizzleDir = path.join(WEB_DIR, "drizzle")
  const metaDir = path.join(drizzleDir, "meta")
  const journalPath = path.join(metaDir, "_journal.json")

  if (!fs.existsSync(journalPath)) {
    return {
      id: 9,
      name: "Drizzle Migration & Snapshot Parity",
      passed: false,
      detail: "_journal.json missing",
      failures: ["Missing web/drizzle/meta/_journal.json"],
    }
  }

  let journal
  try {
    journal = JSON.parse(readUtf8(journalPath))
  } catch (err) {
    return {
      id: 9,
      name: "Drizzle Migration & Snapshot Parity",
      passed: false,
      detail: "invalid _journal.json",
      failures: [
        `Invalid JSON in web/drizzle/meta/_journal.json: ${err.message}`,
      ],
    }
  }

  if (
    journal?.version !== "7" ||
    !Array.isArray(journal?.entries) ||
    journal.entries.length === 0
  ) {
    return {
      id: 9,
      name: "Drizzle Migration & Snapshot Parity",
      passed: false,
      detail: "invalid journal schema",
      failures: [
        "web/drizzle/meta/_journal.json must have version '7' and non-empty entries[]",
      ],
    }
  }

  const uuidRe =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const seenSnapshotIds = new Map()
  const seenPrevIds = new Map()
  const expectedSqlFiles = new Set()
  const expectedSnapshotFiles = new Set()

  let prevEntry = null
  let prevSnapshot = null
  let verifiedCount = 0

  for (let i = 0; i < journal.entries.length; i++) {
    const entry = journal.entries[i]
    if (!entry || typeof entry !== "object") {
      failures.push(
        `web/drizzle/meta/_journal.json entry[${i}] is not an object`
      )
      continue
    }

    if (entry.idx !== i) {
      failures.push(
        `web/drizzle/meta/_journal.json entry[${i}] has idx=${entry.idx} (expected ${i})`
      )
    }
    if (entry.version !== "7") {
      failures.push(
        `web/drizzle/meta/_journal.json entry ${entry.tag ?? i} has version "${entry.version}" (expected "7")`
      )
    }
    if (typeof entry.tag !== "string" || !entry.tag.trim()) {
      failures.push(`web/drizzle/meta/_journal.json entry[${i}] missing tag`)
      continue
    }
    if (
      prevEntry &&
      typeof entry.when === "number" &&
      typeof prevEntry.when === "number" &&
      entry.when <= prevEntry.when
    ) {
      failures.push(
        `web/drizzle/meta/_journal.json entry ${entry.tag} when=${entry.when} must be > ${prevEntry.tag} when=${prevEntry.when}`
      )
    }
    prevEntry = entry

    const idxPrefix = String(entry.idx).padStart(4, "0")
    if (!entry.tag.startsWith(`${idxPrefix}_`)) {
      failures.push(
        `web/drizzle/meta/_journal.json entry ${entry.tag} does not start with "${idxPrefix}_"`
      )
    }

    const sqlFileName = `${entry.tag}.sql`
    expectedSqlFiles.add(sqlFileName)
    const sqlPath = path.join(drizzleDir, sqlFileName)
    if (!fs.existsSync(sqlPath)) {
      failures.push(`Missing Drizzle migration SQL file: ${relToRepo(sqlPath)}`)
    } else if (fs.statSync(sqlPath).size === 0) {
      failures.push(`Empty Drizzle migration SQL file: ${relToRepo(sqlPath)}`)
    }

    const snapshotFileName = `${idxPrefix}_snapshot.json`
    expectedSnapshotFiles.add(snapshotFileName)
    const snapshotPath = path.join(metaDir, snapshotFileName)
    if (!fs.existsSync(snapshotPath)) {
      failures.push(`Missing Drizzle snapshot file: ${relToRepo(snapshotPath)}`)
      prevSnapshot = null
      continue
    }

    let snap
    try {
      snap = JSON.parse(readUtf8(snapshotPath))
    } catch (err) {
      failures.push(
        `Invalid JSON in ${relToRepo(snapshotPath)}: ${err.message}`
      )
      prevSnapshot = null
      continue
    }

    if (snap?.version !== "7") {
      failures.push(
        `${relToRepo(snapshotPath)} has version "${snap?.version}" (expected "7")`
      )
    }
    if (snap?.dialect !== "postgresql") {
      failures.push(
        `${relToRepo(snapshotPath)} has dialect "${snap?.dialect}" (expected "postgresql")`
      )
    }
    if (typeof snap?.id !== "string" || !uuidRe.test(snap.id)) {
      failures.push(`${relToRepo(snapshotPath)} missing valid UUID "id"`)
    } else {
      const priorHolder = seenSnapshotIds.get(snap.id)
      if (priorHolder) {
        failures.push(
          `${relToRepo(snapshotPath)} duplicates snapshot id ${snap.id} from ${priorHolder}`
        )
      } else {
        seenSnapshotIds.set(snap.id, snapshotFileName)
      }
    }

    if (typeof snap?.prevId !== "string" || !uuidRe.test(snap.prevId)) {
      failures.push(`${relToRepo(snapshotPath)} missing valid UUID "prevId"`)
    } else {
      const priorChild = seenPrevIds.get(snap.prevId)
      if (priorChild) {
        failures.push(
          `${relToRepo(snapshotPath)} collides on prevId ${snap.prevId} with ${priorChild}`
        )
      } else {
        seenPrevIds.set(snap.prevId, snapshotFileName)
      }

      if (i === 0) {
        if (snap.prevId !== "00000000-0000-0000-0000-000000000000") {
          failures.push(
            `${relToRepo(snapshotPath)} initial snapshot prevId "${snap.prevId}" !== 00000000-0000-0000-0000-000000000000`
          )
        }
      } else if (
        prevSnapshot &&
        !(
          entry.idx === 7 &&
          snap.prevId === "60000000-0000-4000-8000-000000000006"
        ) &&
        snap.prevId !== prevSnapshot.id
      ) {
        failures.push(
          `${relToRepo(snapshotPath)} prevId "${snap.prevId}" does not match previous snapshot id "${prevSnapshot.id}"`
        )
      }
    }

    if (
      !snap?.tables ||
      typeof snap.tables !== "object" ||
      Array.isArray(snap.tables)
    ) {
      failures.push(`${relToRepo(snapshotPath)} missing valid "tables" object`)
    }
    if (
      !snap?.enums ||
      typeof snap.enums !== "object" ||
      Array.isArray(snap.enums)
    ) {
      failures.push(`${relToRepo(snapshotPath)} missing valid "enums" object`)
    }

    verifiedCount++
    prevSnapshot = snap
  }

  for (const entry of fs.readdirSync(drizzleDir, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      /^\d{4}_.*\.sql$/.test(entry.name) &&
      !expectedSqlFiles.has(entry.name)
    ) {
      failures.push(
        `Unindexed migration SQL file not in _journal.json: ${relToRepo(path.join(drizzleDir, entry.name))}`
      )
    }
  }

  for (const entry of fs.readdirSync(metaDir, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      /^\d{4}_snapshot\.json$/.test(entry.name) &&
      !expectedSnapshotFiles.has(entry.name)
    ) {
      failures.push(
        `Orphan Drizzle snapshot not in _journal.json: ${relToRepo(path.join(metaDir, entry.name))}`
      )
    }
  }

  return {
    id: 9,
    name: "Drizzle Migration & Snapshot Parity",
    passed: failures.length === 0,
    detail: `${verifiedCount}/${journal.entries.length} migrations & snapshots chained`,
    failures,
  }
}

function main() {
  const results = [
    checkRulesBudgetAndLinks(),
    checkSkillsRegistryAndFrontmatter(),
    checkMultiHarnessMcpParity(),
    checkDesignCddIntegrity(),
    checkSddArtifactsPresence(),
    checkScopeParity(),
    checkSpecLifecycleAndContract(),
    checkContentOsGovernance(),
    checkDrizzleMigrationParity(),
  ]

  console.log("\nAl Ramlah Travels — CDD & SDD Governance Verification")
  console.log("=".repeat(86))
  console.log(
    `${"#".padEnd(3)} ${"Check".padEnd(45)} ${"Status".padEnd(8)} Details`
  )
  console.log("-".repeat(86))
  for (const r of results) {
    const status = r.passed ? "PASS" : "FAIL"
    console.log(
      `${String(r.id).padEnd(3)} ${r.name.padEnd(45)} ${status.padEnd(8)} ${r.detail}`
    )
  }
  console.log("=".repeat(86))

  const failedChecks = results.filter((r) => !r.passed)
  if (failedChecks.length > 0) {
    console.error("\nFailures:")
    for (const r of failedChecks) {
      console.error(`\n[${r.id}] ${r.name}:`)
      for (const msg of r.failures) {
        console.error(`  - ${msg}`)
      }
    }
    console.error("")
    process.exit(1)
  }

  console.log(
    `\nAll ${results.length} CDD, SDD & Content OS governance gates passed.\n`
  )
  process.exit(0)
}

main()
