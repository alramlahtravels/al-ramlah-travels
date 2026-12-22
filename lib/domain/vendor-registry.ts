/**
 * Canonical Single-Source 5-Vendor Registry (`Spec 0065`, `AC-2`).
 *
 * Pure isomorphic leaf module (zero Node, DB, or server-only imports) safe for
 * Server Components, Client Components, Server Actions, Edge, scripts, and tests.
 * All vendor identities, prefix/suffix masking regexes, SQL `REGEXP_REPLACE`
 * patterns, commission capability checks, and `E-111` resale-failover mappings
 * derive from `VENDOR_REGISTRY`.
 */

export type CanonicalVendorKey =
  | "upsky"
  | "saer"
  | "tfctours"
  | "jinnah"
  | "rahimia"
export type CanonicalRunnerVendorKey =
  | "upsky"
  | "saer"
  | "tfc"
  | "jinnah"
  | "rahimia"
export type SyncVendorAdapter =
  | "upsky_mcp"
  | "saer_mcp"
  | "tfc_mcp"
  | "jinnah_mcp"
  | "rahimia_mcp"

export interface VendorRegistryEntry {
  readonly key: CanonicalVendorKey
  readonly runnerKey: CanonicalRunnerVendorKey
  readonly adapter: SyncVendorAdapter
  readonly slug: string
  readonly name: string
  readonly shortLabel: string
  readonly codePrefix: string
  readonly defaultPort: number
  readonly mcpDirName: string
  readonly mcpHomeDirName: string
  readonly tokenHeader: string
  readonly healthName: string
  readonly exportMethod: "exportAlramlah"
  readonly supplierTier: "direct" | "consolidator" | "reseller"
  readonly priorityRank: number
  readonly defaultPriceBasis: "b2b_net" | "commission_gross" | "public_retail"
  readonly supportsCommissionDeduction: boolean
  readonly defaultCommissionDeductionPkr: number
  readonly defaultUmrahMarkupPkr: number
  readonly defaultTicketMarkupPkr: number
  readonly prefixTokens: readonly string[]
  readonly resoldUpstreamAliases: readonly string[]
}

export const VENDOR_REGISTRY: readonly VendorRegistryEntry[] = Object.freeze([
  {
    key: "upsky",
    runnerKey: "upsky",
    adapter: "upsky_mcp",
    slug: "upsky",
    name: "UpSky Travels",
    shortLabel: "UpSky MCP",
    codePrefix: "UPK",
    defaultPort: 8788,
    mcpDirName: "upsky-mcp",
    mcpHomeDirName: ".upsky-mcp",
    tokenHeader: "x-upsky-token",
    healthName: "upsky-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 10,
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    defaultCommissionDeductionPkr: 22_000,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    prefixTokens: ["upk", "upsky", "up", "ug", "upv"],
    resoldUpstreamAliases: ["upsky"],
  },
  {
    key: "rahimia",
    runnerKey: "rahimia",
    adapter: "rahimia_mcp",
    slug: "rahimia",
    name: "Rahimia Group",
    shortLabel: "Rahimia Group MCP",
    codePrefix: "RHM",
    defaultPort: 8792,
    mcpDirName: "rahimia-mcp",
    mcpHomeDirName: ".rahimia-mcp",
    tokenHeader: "x-rahimia-token",
    healthName: "rahimia-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 15,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    defaultCommissionDeductionPkr: 0,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    prefixTokens: ["rhm", "rahimia"],
    resoldUpstreamAliases: ["ecrm", "rahimia"],
  },
  {
    key: "jinnah",
    runnerKey: "jinnah",
    adapter: "jinnah_mcp",
    slug: "jinnah",
    name: "Jinnah International Travel & Tours",
    shortLabel: "Jinnah Travels MCP",
    codePrefix: "JNH",
    defaultPort: 8791,
    mcpDirName: "jinnah-travels-mcp",
    mcpHomeDirName: ".jinnah-travels-mcp",
    tokenHeader: "x-jinnah-token",
    healthName: "jinnah-travels-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 20,
    defaultPriceBasis: "public_retail",
    supportsCommissionDeduction: true,
    defaultCommissionDeductionPkr: 0,
    defaultUmrahMarkupPkr: 0,
    defaultTicketMarkupPkr: 0,
    prefixTokens: ["jnh", "jinnah", "fup"],
    resoldUpstreamAliases: [],
  },
  {
    key: "saer",
    runnerKey: "saer",
    adapter: "saer_mcp",
    slug: "saer",
    name: "SAER.PK",
    shortLabel: "SAER.PK MCP",
    codePrefix: "SAR",
    defaultPort: 8789,
    mcpDirName: "saer-mcp",
    mcpHomeDirName: ".saer-mcp",
    tokenHeader: "x-saer-token",
    healthName: "saer-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 25,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    defaultCommissionDeductionPkr: 0,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    prefixTokens: ["sar", "saer"],
    resoldUpstreamAliases: [],
  },
  {
    key: "tfctours",
    runnerKey: "tfc",
    adapter: "tfc_mcp",
    slug: "tfctours",
    name: "The Flight Centre (TFC Tours)",
    shortLabel: "TFC Tours MCP",
    codePrefix: "TFC",
    defaultPort: 8790,
    mcpDirName: "tfctours-mcp",
    mcpHomeDirName: ".tfctours-mcp",
    tokenHeader: "x-tfc-token",
    healthName: "tfctours-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "reseller",
    priorityRank: 50,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    defaultCommissionDeductionPkr: 0,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    prefixTokens: ["tfc", "tfctours"],
    resoldUpstreamAliases: [],
  },
])

export const CANONICAL_VENDOR_KEYS: readonly CanonicalVendorKey[] =
  Object.freeze(VENDOR_REGISTRY.map((entry) => entry.key))

export const CANONICAL_RUNNER_VENDOR_KEYS: readonly CanonicalRunnerVendorKey[] =
  Object.freeze(VENDOR_REGISTRY.map((entry) => entry.runnerKey))

export const VENDOR_BY_KEY: Readonly<
  Record<CanonicalVendorKey, VendorRegistryEntry>
> = Object.freeze(
  Object.fromEntries(VENDOR_REGISTRY.map((entry) => [entry.key, entry])) as Record<
    CanonicalVendorKey,
    VendorRegistryEntry
  >
)

export const VENDOR_BY_RUNNER_KEY: Readonly<
  Record<CanonicalRunnerVendorKey, VendorRegistryEntry>
> = Object.freeze(
  Object.fromEntries(
    VENDOR_REGISTRY.map((entry) => [entry.runnerKey, entry])
  ) as Record<CanonicalRunnerVendorKey, VendorRegistryEntry>
)

export const VENDOR_BY_ADAPTER: Readonly<
  Record<SyncVendorAdapter, VendorRegistryEntry>
> = Object.freeze(
  Object.fromEntries(
    VENDOR_REGISTRY.map((entry) => [entry.adapter, entry])
  ) as Record<SyncVendorAdapter, VendorRegistryEntry>
)

/**
 * Maps resold `upstreamSource` aliases (e.g. `"upsky"`, `"ecrm"`, `"rahimia"`) to
 * the canonical direct supplier adapter (`upsky_mcp`, `rahimia_mcp`) for `E-111`
 * deduplication and automatic reseller failover.
 */
export const RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP: Readonly<
  Record<string, SyncVendorAdapter>
> = Object.freeze(
  Object.fromEntries(
    VENDOR_REGISTRY.flatMap((entry) =>
      entry.resoldUpstreamAliases.map((alias) => [
        alias.trim().toLowerCase(),
        entry.adapter,
      ])
    )
  )
)

const VENDOR_LOOKUP_BY_ALIAS = new Map<string, VendorRegistryEntry>()
for (const entry of VENDOR_REGISTRY) {
  const aliases = [
    entry.key,
    entry.runnerKey,
    entry.adapter,
    entry.adapter.replace(/_/g, "-"),
    entry.slug,
    entry.codePrefix,
    entry.mcpDirName,
    entry.healthName,
  ]
  for (const alias of aliases) {
    VENDOR_LOOKUP_BY_ALIAS.set(alias.trim().toLowerCase(), entry)
  }
}

function lookupVendorEntry(
  raw: string | null | undefined
): VendorRegistryEntry | null {
  if (typeof raw !== "string") return null
  const normalized = raw.trim().toLowerCase()
  if (!normalized || normalized === "manual") return null
  return VENDOR_LOOKUP_BY_ALIAS.get(normalized) ?? null
}

/**
 * Maps a `VendorAdapter` value (including `"manual"`) to its canonical payload
 * vendor key (`"upsky" | "saer" | "tfctours" | "jinnah" | "rahimia"`), or `null`.
 */
export function adapterToVendorKey(
  adapter: string | null | undefined
): CanonicalVendorKey | null {
  if (typeof adapter !== "string") return null
  const normalized = adapter.trim().toLowerCase()
  if (normalized === "manual") return null
  const entry = (VENDOR_BY_ADAPTER as Readonly<Record<string, VendorRegistryEntry>>)[
    normalized
  ]
  return entry ? entry.key : null
}

/**
 * Resolves any vendor `key`, `runnerKey`, `adapter`, or `slug` into its canonical
 * `SyncVendorAdapter`, returning `null` for `"manual"` or unknown values.
 */
export function resolveVendorAdapter(
  vendor: string | null | undefined
): SyncVendorAdapter | null {
  return lookupVendorEntry(vendor)?.adapter ?? null
}

/**
 * Normalizes any CLI/config/adapter/prefix vendor token into a
 * `CanonicalRunnerVendorKey` (`"upsky" | "saer" | "tfc" | "jinnah" | "rahimia"`).
 */
export function normalizeRunnerVendorKey(
  raw: string | null | undefined
): CanonicalRunnerVendorKey | null {
  return lookupVendorEntry(raw)?.runnerKey ?? null
}

/**
 * Returns `true` when the given adapter, vendor key, runner key, or slug
 * supports configurable supplier commission deduction (`upsky`, `jinnah`).
 */
export function supportsSupplierCommission(
  adapterOrSlug: string | null | undefined
): boolean {
  const entry = lookupVendorEntry(adapterOrSlug)
  return entry ? entry.supportsCommissionDeduction : false
}

/**
 * Formats an Admin UI label for a supplier `vendorAdapter`
 * (e.g. `"Manual"` or `"Rahimia Group MCP (:8792)"`).
 */
export function getVendorAdapterLabel(
  adapter: string | null | undefined
): string {
  if (typeof adapter !== "string") return "Manual"
  const trimmed = adapter.trim()
  if (!trimmed || trimmed.toLowerCase() === "manual") return "Manual"
  const entry = (VENDOR_BY_ADAPTER as Readonly<Record<string, VendorRegistryEntry>>)[
    trimmed.toLowerCase()
  ]
  return entry ? `${entry.shortLabel} (:${entry.defaultPort})` : trimmed
}

const SAFE_PREFIX_TOKEN_RE = /^[a-z0-9]+$/
const SQL_PREFIX_CANONICAL_ORDER: readonly string[] = [
  "sar",
  "upk",
  "tfc",
  "jnh",
  "saer",
  "upsky",
  "jinnah",
  "rhm",
  "rahimia",
  "fup",
  "up",
  "ug",
  "upv",
]
// `tfctours-` is subsumed by `tfc` for batch/ticket codes in SQL search masking
// while keeping the canonical 13-token `REGEXP_REPLACE` pattern intact.
const SQL_PREFIX_OMITTED_ALIASES = new Set<string>(["tfctours"])

function collectValidatedPrefixTokens(): string[] {
  const tokenSet = new Set<string>()
  for (const entry of VENDOR_REGISTRY) {
    for (const rawToken of entry.prefixTokens) {
      const token = rawToken.trim().toLowerCase()
      if (!SAFE_PREFIX_TOKEN_RE.test(token)) {
        throw new Error(`Invalid vendor prefix token: "${rawToken}"`)
      }
      tokenSet.add(token)
    }
  }
  const ordered: string[] = []
  for (const preferred of SQL_PREFIX_CANONICAL_ORDER) {
    if (tokenSet.delete(preferred)) {
      ordered.push(preferred)
    }
  }
  for (const remaining of tokenSet) {
    ordered.push(remaining)
  }
  return ordered
}

const ALL_PREFIX_TOKENS: readonly string[] = Object.freeze(
  collectValidatedPrefixTokens()
)
const SQL_PREFIX_TOKENS: readonly string[] = Object.freeze(
  ALL_PREFIX_TOKENS.filter((token) => !SQL_PREFIX_OMITTED_ALIASES.has(token))
)

/**
 * Generates a fresh case-insensitive RegExp matching leading vendor prefixes
 * (e.g. `sar-`, `upk-`, `tfc-`, `jnh-`, `rhm-`, `rahimia-`, `fup-`, `up-`, `ug-`, `upv-`).
 */
export function getVendorPrefixRegex(): RegExp {
  return new RegExp(`^(?:${ALL_PREFIX_TOKENS.join("|")})-`, "i")
}

/**
 * Generates a fresh case-insensitive RegExp matching trailing vendor slug suffixes.
 */
export function getVendorSuffixRegex(): RegExp {
  return new RegExp(`-(?:${ALL_PREFIX_TOKENS.join("|")})$`, "i")
}

/**
 * Generates a fresh case-insensitive RegExp for masking leading vendor batch/ticket
 * code prefixes to `"ART-"` in public DTOs and staff views.
 */
export function getVendorBatchPrefixRegex(): RegExp {
  return new RegExp(`^(?:${ALL_PREFIX_TOKENS.join("|")})-`, "i")
}

/**
 * Generates the PostgreSQL `REGEXP_REPLACE` pattern string for masking vendor
 * prefixes in staff SQL search predicates (`^(sar|upk|tfc|jnh|saer|upsky|jinnah|rhm|rahimia|fup|up|ug|upv)-`).
 * Every token is compile-time constant and validated against `/^[a-z0-9]+$/`.
 */
export function getVendorSqlPrefixPattern(): string {
  return `^(${SQL_PREFIX_TOKENS.join("|")})-`
}

/**
 * Exhaustive per-vendor brand/portal scrubbing fragments keyed by `CanonicalVendorKey`.
 * Explicitly anchored to avoid touching `"Rahimia Al Palace"`, `"Fly Jinnah"`,
 * or `"Jinnah International Airport"`.
 */
const VENDOR_SCRUB_PATTERNS: Readonly<
  Record<CanonicalVendorKey, readonly string[]>
> = {
  saer: ["saer(?:\\.pk)?"],
  upsky: ["upsky(?:\\s+group\\s+of\\s+travels)?"],
  tfctours: [
    "the\\s+flight\\s+cent(?:re|er)",
    "tfctours(?:\\.com)?",
    "tfc(?:\\s+tours)?",
  ],
  jinnah: [
    "jinnah\\s+(?:international\\s+)?travels?(?:\\s*(?:&|and)\\s*tours)?",
    "jinnahtravels?(?:\\.com)?",
    "fullumrahpackage(?:\\.com)?",
  ],
  rahimia: [
    "rahimia\\s+group(?:\\s+of\\s+travels)?",
    "rahimiagroup(?:\\.(?:pk|com))?",
  ],
}

const CANONICAL_VENDOR_SCRUB_ORDER: readonly CanonicalVendorKey[] = [
  "saer",
  "upsky",
  "tfctours",
  "jinnah",
  "rahimia",
]

const CANONICAL_VENDOR_SCRUB_SOURCE = (() => {
  const seen = new Set<CanonicalVendorKey>()
  const fragments: string[] = []
  for (const key of [
    ...CANONICAL_VENDOR_SCRUB_ORDER,
    ...CANONICAL_VENDOR_KEYS,
  ]) {
    if (seen.has(key)) continue
    seen.add(key)
    fragments.push(...VENDOR_SCRUB_PATTERNS[key])
  }
  return `\\b(?:${fragments.join("|")})\\b`
})()

/**
 * Generates a fresh global case-insensitive RegExp that scrubs B2B vendor brand
 * names and portal domains while preserving `"Rahimia Al Palace"`, `"Fly Jinnah"`,
 * and `"Jinnah International Airport"`.
 */
export function getCanonicalVendorNameScrubRegex(): RegExp {
  return new RegExp(CANONICAL_VENDOR_SCRUB_SOURCE, "gi")
}
