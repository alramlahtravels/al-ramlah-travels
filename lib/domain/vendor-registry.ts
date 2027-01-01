/**
 * Canonical Single-Source 12-Vendor Registry (`Spec 0068`, `Spec 0074`, `Spec 0086`).
 *
 * Pure isomorphic leaf module (zero Node, DB, or server-only imports) safe for
 * Server Components, Client Components, Server Actions, Edge, scripts, and tests.
 * All vendor identities, governance defaults, per-vendor commission scopes & ticket
 * commission defaults, prefix/suffix masking regexes, SQL `REGEXP_REPLACE` patterns,
 * canonical stop/flight tokens, and `E-111` scoped resale-failover mappings derive
 * from `VENDOR_REGISTRY`.
 */

export type CanonicalVendorKey =
  | "upsky"
  | "travelnetwork"
  | "rahimia"
  | "skypass"
  | "kpttravels"
  | "jinnah"
  | "alhaider"
  | "alsaboor"
  | "mct"
  | "amaarshoaib"
  | "saer"
  | "tfctours"

export type CanonicalRunnerVendorKey =
  | "upsky"
  | "travelnetwork"
  | "rahimia"
  | "skypass"
  | "kpt"
  | "jinnah"
  | "alhaider"
  | "alsaboor"
  | "mct"
  | "amaarshoaib"
  | "saer"
  | "tfc"

export type SyncVendorAdapter =
  | "upsky_mcp"
  | "travelnetwork_mcp"
  | "rahimia_mcp"
  | "skypass_mcp"
  | "kpt_mcp"
  | "jinnah_mcp"
  | "alhaider_mcp"
  | "alsaboor_mcp"
  | "mct_mcp"
  | "amaarshoaib_mcp"
  | "saer_mcp"
  | "tfc_mcp"

export type VendorCommissionScope =
  | "upsky_commission_tab_only"
  | "all_complete_packages"
  | "none"

export type ResoldStagingScope = "umrah_package" | "group_ticket"

export type SeatFulfillmentModeKey =
  | "held_allotment"
  | "prepaid_unheld"
  | "on_request"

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
  readonly commissionScope: VendorCommissionScope
  readonly defaultCommissionDeductionPkr: number
  readonly defaultTicketUmrahCommissionDeductionPkr: number
  readonly defaultTicketOtherCommissionDeductionPkr: number
  readonly seatFulfillmentMode: SeatFulfillmentModeKey
  readonly bankSettlementReady: boolean
  readonly holdPolicySummary: string | null
  readonly requiresPortal2fa: boolean
  readonly defaultAutoPublishPackages: boolean
  readonly defaultAutoPublishTickets: boolean
  readonly defaultSeedIsActive: boolean
  readonly defaultUmrahMarkupPkr: number
  readonly defaultTicketMarkupPkr: number
  readonly resoldStagingScopes: readonly ResoldStagingScope[]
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
    commissionScope: "upsky_commission_tab_only",
    defaultCommissionDeductionPkr: 22_000,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: true,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["upk", "upsky", "up", "ug", "upv"],
    resoldUpstreamAliases: ["upsky", "portal_6a47f347cb7e30814815e0c6"],
  },
  {
    key: "travelnetwork",
    runnerKey: "travelnetwork",
    adapter: "travelnetwork_mcp",
    slug: "travelnetwork",
    name: "Travel Network & Tours",
    shortLabel: "Travel Network MCP",
    codePrefix: "TVN",
    defaultPort: 8795,
    mcpDirName: "travelnetwork-mcp",
    mcpHomeDirName: ".travelnetwork-mcp",
    tokenHeader: "x-travelnetwork-token",
    healthName: "travelnetwork-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 12,
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    commissionScope: "all_complete_packages",
    defaultCommissionDeductionPkr: 30_000,
    defaultTicketUmrahCommissionDeductionPkr: 3_000,
    defaultTicketOtherCommissionDeductionPkr: 2_000,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Auto-cancel hold SLA: 0–48h before departure -> 45m; 49–120h -> 180m; 121+h -> 360m. IBFT via 5 Faisalabad banks (HBL/BAFL/MZB/FBL/UBL).",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["tvn", "travelnetwork", "tn"],
    resoldUpstreamAliases: [
      "travelnetwork",
      "travel-network",
      "portal_6a64a79de34569f29b78f454",
    ],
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
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    commissionScope: "all_complete_packages",
    defaultCommissionDeductionPkr: 25_000,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["rhm", "rahimia"],
    resoldUpstreamAliases: ["ecrm", "rahimia"],
  },
  {
    key: "skypass",
    runnerKey: "skypass",
    adapter: "skypass_mcp",
    slug: "skypass",
    name: "SkyPass Travels",
    shortLabel: "SkyPass MCP",
    codePrefix: "SKY",
    defaultPort: 8794,
    mcpDirName: "skypass-mcp",
    mcpHomeDirName: ".skypass-mcp",
    tokenHeader: "x-skypass-token",
    healthName: "skypass-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 16,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    commissionScope: "none",
    defaultCommissionDeductionPkr: 0,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    defaultAutoPublishPackages: false,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["sky", "skypass"],
    resoldUpstreamAliases: ["skypass", "portal_6a47f3cfcb7e30814815e0c8"],
  },
  {
    key: "kpttravels",
    runnerKey: "kpt",
    adapter: "kpt_mcp",
    slug: "kpttravels",
    name: "KPT Travels",
    shortLabel: "KPT Travels MCP",
    codePrefix: "KPT",
    defaultPort: 8793,
    mcpDirName: "kpttravels-mcp",
    mcpHomeDirName: ".kpttravels-mcp",
    tokenHeader: "x-kpt-token",
    healthName: "kpttravels-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 18,
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    commissionScope: "all_complete_packages",
    defaultCommissionDeductionPkr: 25_000,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Requires 24-hour trusted-device portal 2FA verification before issuing seats.",
    requiresPortal2fa: true,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["kpt", "kpttravels"],
    resoldUpstreamAliases: ["kpt", "kpttravels"],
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
    commissionScope: "all_complete_packages",
    defaultCommissionDeductionPkr: 20_000,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "on_request",
    bankSettlementReady: true,
    holdPolicySummary:
      "On-request seat confirmation directly with Jinnah Travels ticketing desk.",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: true,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["jnh", "jinnah", "fup"],
    resoldUpstreamAliases: ["jinnah"],
  },
  {
    key: "alsaboor",
    runnerKey: "alsaboor",
    adapter: "alsaboor_mcp",
    slug: "alsaboor",
    name: "Al-Saboor Portal",
    shortLabel: "Al-Saboor MCP",
    codePrefix: "ASB",
    defaultPort: 8797,
    mcpDirName: "alsaboor-mcp",
    mcpHomeDirName: ".alsaboor-mcp",
    tokenHeader: "x-alsaboor-token",
    healthName: "alsaboor-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 22,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    commissionScope: "none",
    defaultCommissionDeductionPkr: 0,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Zero-2FA Sabre GDS+NDC (Hold: ON, Cancel/Issue: OFF); direct SV blocks.",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: false,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["asb", "alsaboor"],
    resoldUpstreamAliases: [
      "alsaboor",
      "al-saboor",
      "portal_6a47f395cb7e30814815e0c7",
    ],
  },
  {
    key: "mct",
    runnerKey: "mct",
    adapter: "mct_mcp",
    slug: "mct",
    name: "MCT Travels",
    shortLabel: "MCT Travels MCP",
    codePrefix: "MCT",
    defaultPort: 8798,
    mcpDirName: "mct-mcp",
    mcpHomeDirName: ".mct-mcp",
    tokenHeader: "x-mct-token",
    healthName: "mct-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 24,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    commissionScope: "none",
    defaultCommissionDeductionPkr: 0,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Sole Tenant-C JSON publisher + direct MUX blocks (gms_id === null only, D-18).",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["mct"],
    resoldUpstreamAliases: ["mct", "tenant_c"],
  },
  {
    key: "amaarshoaib",
    runnerKey: "amaarshoaib",
    adapter: "amaarshoaib_mcp",
    slug: "amaarshoaib",
    name: "Amaar Shoaib Tours",
    shortLabel: "Amaar Shoaib MCP",
    codePrefix: "AMS",
    defaultPort: 8799,
    mcpDirName: "amaarshoaib-mcp",
    mcpHomeDirName: ".amaarshoaib-mcp",
    tokenHeader: "x-amaarshoaib-token",
    healthName: "amaarshoaib-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 26,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    commissionScope: "none",
    defaultCommissionDeductionPkr: 0,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Direct SV Umrah blocks + visa/bus rates; broken NDC /flights/ skipped.",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: false,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["ams", "ast", "amaar", "amaarshoaib"],
    resoldUpstreamAliases: ["amaarshoaib", "amaar-shoaib"],
  },
  {
    key: "alhaider",
    runnerKey: "alhaider",
    adapter: "alhaider_mcp",
    slug: "alhaider",
    name: "Al-Haider International",
    shortLabel: "Al-Haider MCP",
    codePrefix: "ALH",
    defaultPort: 8796,
    mcpDirName: "alhaider-mcp",
    mcpHomeDirName: ".alhaider-mcp",
    tokenHeader: "x-alhaider-token",
    healthName: "alhaider-mcp",
    exportMethod: "exportAlramlah",
    supplierTier: "direct",
    priorityRank: 28,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    commissionScope: "none",
    defaultCommissionDeductionPkr: 0,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Official REST API (10-token cap P-29); persist 1-yr Bearer token.",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: false,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: false,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: [],
    prefixTokens: ["alh", "alhaider"],
    resoldUpstreamAliases: [
      "alhaider",
      "al-haider",
      "portal_6a5f3dd5649a787125d1f92c",
    ],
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
    supplierTier: "consolidator",
    priorityRank: 35,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    commissionScope: "none",
    defaultCommissionDeductionPkr: 0,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "prepaid_unheld",
    bankSettlementReady: true,
    holdPolicySummary:
      "Prepaid unheld consolidator allotment; verify live seat balance and settle promptly.",
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: true,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: ["group_ticket"],
    prefixTokens: ["sar", "saer"],
    resoldUpstreamAliases: ["saer"],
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
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    commissionScope: "all_complete_packages",
    defaultCommissionDeductionPkr: 15_000,
    defaultTicketUmrahCommissionDeductionPkr: 0,
    defaultTicketOtherCommissionDeductionPkr: 0,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    defaultAutoPublishPackages: true,
    defaultAutoPublishTickets: true,
    defaultSeedIsActive: true,
    defaultUmrahMarkupPkr: 20_000,
    defaultTicketMarkupPkr: 4_000,
    resoldStagingScopes: ["umrah_package", "group_ticket"],
    prefixTokens: ["tfc", "tfctours"],
    resoldUpstreamAliases: ["tfc", "tfctours"],
  },
])

export const CANONICAL_VENDOR_KEYS: readonly CanonicalVendorKey[] =
  Object.freeze(VENDOR_REGISTRY.map((entry) => entry.key))

export const CANONICAL_RUNNER_VENDOR_KEYS: readonly CanonicalRunnerVendorKey[] =
  Object.freeze(VENDOR_REGISTRY.map((entry) => entry.runnerKey))

export const CANONICAL_SYNC_VENDOR_ADAPTERS: readonly SyncVendorAdapter[] =
  Object.freeze(VENDOR_REGISTRY.map((entry) => entry.adapter))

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
 * Maps resold `upstreamSource` aliases (including SAER portal hashes like
 * `"portal_6a47f347cb7e30814815e0c6"` and `"portal_6a47f3cfcb7e30814815e0c8"`,
 * plus `"upsky"`, `"ecrm"`, `"rahimia"`, `"skypass"`, `"kpt"`, `"kpttravels"`,
 * `"jinnah"`) strictly to their canonical **direct** supplier adapter for
 * scoped `E-111` `backup_standby` deduplication and automatic reseller failover.
 */
export const RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP: Readonly<
  Record<string, SyncVendorAdapter>
> = Object.freeze(
  Object.fromEntries(
    VENDOR_REGISTRY.filter((entry) => entry.supplierTier === "direct").flatMap(
      (entry) =>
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
 * Returns the full `VendorRegistryEntry` for any canonical `key`, `runnerKey`,
 * `adapter`, `slug`, `codePrefix`, or MCP directory/health name, or `null`.
 */
export function findVendorRegistryEntry(
  raw: string | null | undefined
): VendorRegistryEntry | null {
  return lookupVendorEntry(raw)
}

/**
 * Returns `true` when the supplier adapter applies scoped `E-111` resold
 * `backup_standby` staging for the given item vertical (`umrah_package` vs `group_ticket`).
 */
export function hasResoldStagingScope(
  adapterOrSlug: string | null | undefined,
  itemKind: ResoldStagingScope
): boolean {
  const entry = lookupVendorEntry(adapterOrSlug)
  if (!entry) return false
  return entry.resoldStagingScopes.includes(itemKind)
}

/**
 * Maps a `VendorAdapter` value (including `"manual"`) to its canonical payload
 * vendor key (`"upsky" | "rahimia" | "skypass" | "kpttravels" | "jinnah" | "saer" | "tfctours"`),
 * or `null`.
 */
export function adapterToVendorKey(
  adapter: string | null | undefined
): CanonicalVendorKey | null {
  if (typeof adapter !== "string") return null
  const normalized = adapter.trim().toLowerCase()
  if (normalized === "manual") return null
  const entry = (
    VENDOR_BY_ADAPTER as Readonly<Record<string, VendorRegistryEntry>>
  )[normalized]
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
 * `CanonicalRunnerVendorKey` (`"upsky" | "rahimia" | "skypass" | "kpt" | "jinnah" | "saer" | "tfc"`).
 */
export function normalizeRunnerVendorKey(
  raw: string | null | undefined
): CanonicalRunnerVendorKey | null {
  return lookupVendorEntry(raw)?.runnerKey ?? null
}

/**
 * Returns `true` when the given adapter, vendor key, runner key, or slug
 * supports configurable supplier package commission deduction.
 */
export function supportsSupplierCommission(
  adapterOrSlug: string | null | undefined
): boolean {
  const entry = lookupVendorEntry(adapterOrSlug)
  return entry ? entry.supportsCommissionDeduction : false
}

/**
 * Returns the package commission scope for the given adapter, vendor key,
 * runner key, or slug (`"upsky_commission_tab_only" | "all_complete_packages" | "none"`).
 */
export function getSupplierCommissionScope(
  adapterOrSlug: string | null | undefined
): VendorCommissionScope {
  const entry = lookupVendorEntry(adapterOrSlug)
  return entry ? entry.commissionScope : "none"
}

/**
 * Returns `true` when the given adapter, vendor key, runner key, or slug
 * carries configurable per-category group ticket commission deductions (`travelnetwork_mcp`).
 */
export function supportsSupplierTicketCommission(
  adapterOrSlug: string | null | undefined
): boolean {
  const entry = lookupVendorEntry(adapterOrSlug)
  if (!entry) return false
  return (
    entry.defaultTicketUmrahCommissionDeductionPkr > 0 ||
    entry.defaultTicketOtherCommissionDeductionPkr > 0
  )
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
  const entry = (
    VENDOR_BY_ADAPTER as Readonly<Record<string, VendorRegistryEntry>>
  )[trimmed.toLowerCase()]
  return entry ? `${entry.shortLabel} (:${entry.defaultPort})` : trimmed
}

/**
 * Builds the colon-free stop token used at fixed final position in both
 * 9-field `canonical_flight_key` and 8-field `canonical_ticket_key` (`Spec 0068`, `AC-2`):
 * - `"0S"` when `stopsCount <= 0`
 * - `"${stopsCount}S-${viaAirportCode}"` when `stopsCount > 0` and 3-letter IATA hub is known (e.g. `"1S-DXB"`)
 * - `"${stopsCount}S"` when `stopsCount > 0` without a valid 3-letter hub
 */
export function buildStopToken(
  stopsCount?: number | null,
  viaAirportCode?: string | null
): string {
  const stops =
    typeof stopsCount === "number" && Number.isFinite(stopsCount) && stopsCount > 0
      ? Math.min(3, Math.floor(stopsCount))
      : 0
  if (stops === 0) return "0S"
  const via = (viaAirportCode ?? "").trim().toUpperCase()
  if (/^[A-Z]{3}$/.test(via)) {
    return `${stops}S-${via}`
  }
  return `${stops}S`
}

/**
 * Normalizes single-leg and multi-leg flight numbers (`Spec 0068`, `AC-2`):
 * - Splits multi-leg chains on `/`, `+`, `,`, or `;`
 * - Strips whitespace/hyphens/punctuation per leg
 * - Strips leading zeros on numeric suffix (`"SV-0739"` -> `"SV739"`, `"9P 0501"` -> `"9P501"`)
 * - Prepends `airlineIataCode` (or first-leg carrier prefix) to bare numeric legs
 *   (`"739"` + `"SV"` -> `"SV739"`, `"FZ 392+827"` and `"FZ 392 / FZ 0827"` -> `"FZ392+FZ827"`)
 * - Joins legs with `"+"`
 */
export function normalizeCanonicalFlightCodeToken(
  raw: string | null | undefined,
  airlineIataCode?: string | null
): string {
  if (typeof raw !== "string") return ""
  const trimmed = raw.trim()
  if (!trimmed) return ""

  const rawAirline = (airlineIataCode ?? "").trim().toUpperCase()
  const cleanAirline = /^[A-Z0-9]{2,3}$/.test(rawAirline) ? rawAirline : ""

  const compactLegs = trimmed
    .split(/[/+,;]+/)
    .map((part) => part.trim().toUpperCase().replace(/[\s\-:._]+/g, ""))
    .filter(Boolean)

  if (compactLegs.length === 0) return ""

  let firstLegCarrier = ""
  for (const leg of compactLegs) {
    const carrierMatch = /^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])[0-9]/.exec(leg)
    if (carrierMatch?.[1]) {
      firstLegCarrier = carrierMatch[1]
      break
    }
  }
  const effectiveCarrier = firstLegCarrier || cleanAirline

  const normalizedLegs: string[] = []
  for (const leg of compactLegs) {
    if (/^[0-9]+$/.test(leg)) {
      const strippedDigits = leg.replace(/^0+([0-9]+)$/, "$1")
      normalizedLegs.push(
        effectiveCarrier ? `${effectiveCarrier}${strippedDigits}` : strippedDigits
      )
    } else if (
      /^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0*([0-9][A-Z0-9]*)$/.test(leg)
    ) {
      normalizedLegs.push(
        leg.replace(
          /^([A-Z]{2,3}|[A-Z][0-9]|[0-9][A-Z])0*([0-9][A-Z0-9]*)$/,
          "$1$2"
        )
      )
    } else {
      normalizedLegs.push(leg)
    }
  }

  return normalizedLegs.join("+")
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
  "sky",
  "skypass",
  "kpt",
  "kpttravels",
  "tvn",
  "travelnetwork",
  "tn",
]
// `tfctours-` is subsumed by `tfc` for batch/ticket codes in SQL search masking.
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
 * (e.g. `sar-`, `upk-`, `tfc-`, `jnh-`, `rhm-`, `sky-`, `kpt-`, ...).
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

const EXTRA_EMBEDDED_VENDOR_CODE_TOKENS: readonly string[] = Object.freeze([
  "mct",
  "alh",
  "alhaider",
  "asb",
  "alsaboor",
  "ams",
  "amaar",
  "tng",
  "dir",
  "portal",
  "vendor",
])

/**
 * Generates a fresh case-insensitive RegExp matching malformed `"ART-<VENDOR>-..."`
 * or `"ART-PORTAL-..."` codes where raw vendor refs were interpolated after `"ART-"`.
 * Intentionally does NOT match neutral codes like `"ART-UF-9901"`, `"ART-UF-SKY1"`,
 * `"ART-TK-EEC0C1CD"`, or `"ART-999"`.
 */
export function getEmbeddedArtVendorCodeRegex(): RegExp {
  const uniqueTokens = Array.from(
    new Set([...ALL_PREFIX_TOKENS, ...EXTRA_EMBEDDED_VENDOR_CODE_TOKENS])
  )
  return new RegExp(`^ART-(?:${uniqueTokens.join("|")})-`, "i")
}

/**
 * Returns true when a stored batch/ticket code exposes a leading vendor prefix,
 * an embedded `"ART-<VENDOR>-..."` prefix, or an upstream `"-PORTAL-"` token.
 */
export function isDirtyVendorBatchCode(code: string | null | undefined): boolean {
  const trimmed = (code ?? "").trim()
  if (!trimmed) return false
  return (
    getVendorPrefixRegex().test(trimmed) ||
    getEmbeddedArtVendorCodeRegex().test(trimmed) ||
    /(?:^|-)PORTAL(?:-|$)/i.test(trimmed)
  )
}

/**
 * Generates the PostgreSQL `REGEXP_REPLACE` pattern string for masking vendor
 * prefixes in staff SQL search predicates.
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
  skypass: [
    "skypass(?:\\s+travels?(?:\\s*(?:&|and)\\s*tours)?)?",
    "skypass(?:\\.(?:pk|com))?",
  ],
  kpttravels: [
    "kahror\\s+pacca(?:\\s+travels?(?:\\s*(?:&|and)\\s*tours)?)?",
    "kpt(?:\\s+travels?(?:\\s*(?:&|and)\\s*tours)?)?",
    "kpttravels?(?:\\.(?:pk|com))?",
  ],
  travelnetwork: [
    "travel\\s*network(?:\\s*(?:&|and)\\s*tours?)?",
    "travels?network(?:\\.pk)?",
  ],
  alhaider: [
    "al[-\\s]?haider(?:\\s+(?:international|travels?(?:\\s*(?:&|and)\\s*tours?)?))?",
    "alhaider(?:\\.(?:pk|com))?",
  ],
  alsaboor: [
    "al[-\\s]?saboor(?:\\s+(?:portal|travels?(?:\\s*(?:&|and)\\s*tours?)?))?",
    "alsaboor(?:\\.(?:pk|com))?",
  ],
  mct: [
    "mct\\s+travels?(?:\\s*(?:&|and)\\s*tours?)?",
    "mcttravels?(?:\\.(?:pk|com))?",
  ],
  amaarshoaib: [
    "amaar\\s+shoaib(?:\\s+(?:tours?|travels?))?",
    "amaarshoaib(?:\\.(?:pk|com))?",
  ],
}

const CANONICAL_VENDOR_SCRUB_ORDER: readonly CanonicalVendorKey[] = [
  "saer",
  "upsky",
  "travelnetwork",
  "tfctours",
  "jinnah",
  "rahimia",
  "skypass",
  "kpttravels",
  "alhaider",
  "alsaboor",
  "mct",
  "amaarshoaib",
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
