import {
  getEmbeddedArtVendorCodeRegex,
  getVendorPrefixRegex,
} from "@/lib/domain/vendor-registry"
import type {
  D17Policy,
  V2CommissionSchedule,
  V2SupplyRole,
  V2VendorPolicy,
  V2Vertical,
  VendorAdapter,
} from "./types"

const DEFAULT_ROLLING_WINDOW_MS = 60 * 60 * 1_000
const DEFAULT_LEASE_DURATION_MS = 90 * 1_000
const DEFAULT_GDS_YIELD_LOCK_MS = 30 * 1_000
const DEFAULT_COOLDOWN_MS = 60 * 60 * 1_000
const SAER_RELOAD_COOLDOWN_MS = 10 * 60 * 1_000

const NO_COMMISSION: V2CommissionSchedule = Object.freeze({
  umrahPackagePkr: 0,
  umrahPackageScope: "none",
  umrahCwbPkr: 0,
  umrahInfantPkr: 0,
  groupTicketUmrahPkr: 0,
  groupTicketOtherPkr: 0,
  liveGdsBaseCommissionPercent: 0,
  liveGdsCommissionCarriers: Object.freeze([]),
})

function buildD17Policy(input: {
  enabledVerticals: readonly string[]
  maxCallsPerHour: number
  cadenceMinutes?: number
  dailyOnly?: boolean
  maxCallsPerDay?: number | null
  skipMinutesOfHour?: readonly number[]
  minDelayMs?: number
  maxDelayMs?: number
  gdsMaxCallsPerHour?: number | null
}): D17Policy {
  return Object.freeze({
    enabledVerticals: [...input.enabledVerticals],
    minDelayMs: input.minDelayMs ?? 8_000,
    maxDelayMs: input.maxDelayMs ?? 15_000,
    maxCallsPerHour: input.maxCallsPerHour,
    cadenceMinutes: input.cadenceMinutes ?? 45,
    dailyOnly: input.dailyOnly ?? false,
    ...(input.skipMinutesOfHour
      ? { skipMinutesOfHour: [...input.skipMinutesOfHour] }
      : {}),
    rollingWindowMs: DEFAULT_ROLLING_WINDOW_MS,
    leaseDurationMs: DEFAULT_LEASE_DURATION_MS,
    gdsYieldLockMs: DEFAULT_GDS_YIELD_LOCK_MS,
    windowStartPkt: "09:00",
    windowEndPkt: "23:00",
    defaultCooldownMs: DEFAULT_COOLDOWN_MS,
    saerReloadCooldownMs: SAER_RELOAD_COOLDOWN_MS,
    maxCallsPerDay: input.maxCallsPerDay ?? null,
    gdsMaxCallsPerHour: input.gdsMaxCallsPerHour ?? null,
  })
}

const ALL_NONE_ROLES: Readonly<Record<V2Vertical, V2SupplyRole>> = Object.freeze(
  {
    packages_with_flight: "none",
    packages_land_only: "none",
    group_tickets: "none",
    hotel_rates: "none",
    visa_rates: "none",
    transport_rates: "none",
    live_gds: "none",
  }
)

/**
 * Canonical 14-adapter V2 policy registry (`D-14`, `D-17`–`D-19`, `P-07`, `P-26`,
 * `P-32`–`P-35`). Single source of truth for per-vertical supply roles, anti-ban
 * `D-17` rate budgets, and exact vendor commission schedules.
 */
export const V2_VENDOR_POLICIES: Readonly<
  Record<VendorAdapter, V2VendorPolicy>
> = Object.freeze({
  manual: Object.freeze({
    adapter: "manual",
    slug: "direct_adhoc",
    displayName: "Direct / Ad-Hoc Contract",
    codePrefix: "DIR",
    defaultPort: null,
    priorityRank: 5,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: "Direct manual allotment / hotel contract managed in-house.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      packages_with_flight: "direct",
      packages_land_only: "direct",
      group_tickets: "direct",
      hotel_rates: "direct",
      visa_rates: "direct",
      transport_rates: "direct",
      live_gds: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: [],
      minDelayMs: 0,
      maxDelayMs: 0,
      maxCallsPerHour: 1_000,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  upsky_mcp: Object.freeze({
    adapter: "upsky_mcp",
    slug: "upsky",
    displayName: "UpSky Travels",
    codePrefix: "UPK",
    defaultPort: 8788,
    priorityRank: 10,
    defaultPriceBasis: "commission_gross",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      packages_with_flight: "direct",
      group_tickets: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["packages_with_flight", "group_tickets"],
      maxCallsPerHour: 15,
    }),
    commission: Object.freeze({
      ...NO_COMMISSION,
      umrahPackagePkr: 22_000,
      umrahPackageScope: "upsky_comtype_1_only",
    }),
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  travelnetwork_mcp: Object.freeze({
    adapter: "travelnetwork_mcp",
    slug: "travelnetwork",
    displayName: "Travel Network & Tours",
    codePrefix: "TVN",
    defaultPort: 8795,
    priorityRank: 12,
    defaultPriceBasis: "commission_gross",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Auto-cancel hold SLA: 0–48h -> 45m; 49–120h -> 180m; 121+h -> 360m.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      packages_with_flight: "direct",
      group_tickets: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["packages_with_flight", "group_tickets"],
      maxCallsPerHour: 12,
    }),
    commission: Object.freeze({
      umrahPackagePkr: 30_000,
      umrahPackageScope: "all_complete_packages",
      umrahCwbPkr: 0,
      umrahInfantPkr: 0,
      groupTicketUmrahPkr: 3_000,
      groupTicketOtherPkr: 2_000,
      liveGdsBaseCommissionPercent: 0,
      liveGdsCommissionCarriers: Object.freeze([]),
    }),
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  travelsnetwork_gds: Object.freeze({
    adapter: "travelsnetwork_gds",
    slug: "travelsnetwork",
    displayName: "TravelsNetwork.pk Live GDS",
    codePrefix: "TNG",
    defaultPort: 8795,
    priorityRank: 13,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: "10-minute SITO session timer; 6-provider Travelport+NDC.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      live_gds: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: [],
      maxCallsPerHour: 15,
      gdsMaxCallsPerHour: 15,
    }),
    commission: Object.freeze({
      ...NO_COMMISSION,
      liveGdsBaseCommissionPercent: 3,
      liveGdsCommissionCarriers: Object.freeze(["SV", "PK"]),
    }),
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  rahimia_mcp: Object.freeze({
    adapter: "rahimia_mcp",
    slug: "rahimia",
    displayName: "Rahimia Group",
    codePrefix: "RHM",
    defaultPort: 8792,
    priorityRank: 15,
    defaultPriceBasis: "commission_gross",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      packages_with_flight: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["packages_with_flight"],
      maxCallsPerHour: 6,
    }),
    commission: Object.freeze({
      ...NO_COMMISSION,
      umrahPackagePkr: 25_000,
      umrahPackageScope: "all_complete_packages",
    }),
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  skypass_mcp: Object.freeze({
    adapter: "skypass_mcp",
    slug: "skypass",
    displayName: "SkyPass Travels",
    codePrefix: "SKY",
    defaultPort: 8794,
    priorityRank: 16,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: "Soft-hold prohibited in sync (`P-24`); read-only seat probe.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      group_tickets: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["group_tickets"],
      maxCallsPerHour: 10,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  kpt_mcp: Object.freeze({
    adapter: "kpt_mcp",
    slug: "kpttravels",
    displayName: "KPT Travels",
    codePrefix: "KPT",
    defaultPort: 8793,
    priorityRank: 18,
    defaultPriceBasis: "commission_gross",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: "Requires 24-hour trusted-device portal 2FA (TOTP seed).",
    requiresPortal2fa: true,
    supplyRoleByVertical: Object.freeze({
      packages_with_flight: "direct",
      packages_land_only: "none",
      group_tickets: "direct",
      hotel_rates: "direct",
      visa_rates: "direct",
      transport_rates: "direct",
      live_gds: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: [
        "packages_with_flight",
        "group_tickets",
        "hotel_rates",
        "visa_rates",
        "transport_rates",
      ],
      maxCallsPerHour: 15,
      gdsMaxCallsPerHour: 15,
    }),
    commission: Object.freeze({
      ...NO_COMMISSION,
      umrahPackagePkr: 25_000,
      umrahPackageScope: "all_complete_packages",
    }),
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  jinnah_mcp: Object.freeze({
    adapter: "jinnah_mcp",
    slug: "jinnah",
    displayName: "Jinnah International Travel & Tours",
    codePrefix: "JNH",
    defaultPort: 8791,
    priorityRank: 20,
    defaultPriceBasis: "public_retail",
    seatFulfillmentMode: "on_request",
    bankSettlementReady: true,
    holdPolicySummary:
      "Packages only (`D-14`); on-request confirmation via Jinnah ticketing desk.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      packages_with_flight: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["packages_with_flight"],
      maxCallsPerHour: 25,
    }),
    commission: Object.freeze({
      ...NO_COMMISSION,
      umrahPackagePkr: 20_000,
      umrahPackageScope: "all_complete_packages",
    }),
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  alsaboor_mcp: Object.freeze({
    adapter: "alsaboor_mcp",
    slug: "alsaboor",
    displayName: "Al-Saboor Portal",
    codePrefix: "ASB",
    defaultPort: 8797,
    priorityRank: 22,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Zero-2FA Sabre GDS+NDC (Hold: ON, Cancel/Issue: OFF); direct SV blocks.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      group_tickets: "direct",
      live_gds: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["group_tickets"],
      maxCallsPerHour: 10,
      gdsMaxCallsPerHour: 15,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  mct_mcp: Object.freeze({
    adapter: "mct_mcp",
    slug: "mct",
    displayName: "MCT Travels",
    codePrefix: "MCT",
    defaultPort: 8798,
    priorityRank: 24,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Sole Tenant-C JSON publisher + direct MUX blocks (`gms_id === null` only, `D-18`).",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      packages_with_flight: "direct",
      group_tickets: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["packages_with_flight", "group_tickets"],
      maxCallsPerHour: 8,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  amaarshoaib_mcp: Object.freeze({
    adapter: "amaarshoaib_mcp",
    slug: "amaarshoaib",
    displayName: "Amaar Shoaib Tours",
    codePrefix: "AMS",
    defaultPort: 8799,
    priorityRank: 26,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Direct SV Umrah blocks + visa/bus rates; broken NDC `/flights/` skipped.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      group_tickets: "direct",
      visa_rates: "direct",
      transport_rates: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["group_tickets", "visa_rates", "transport_rates"],
      maxCallsPerHour: 10,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  alhaider_mcp: Object.freeze({
    adapter: "alhaider_mcp",
    slug: "alhaider",
    displayName: "Al-Haider International",
    codePrefix: "ALH",
    defaultPort: 8796,
    priorityRank: 28,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Official REST API (10-token cap `P-29`); persist 1-yr Bearer token.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      ...ALL_NONE_ROLES,
      group_tickets: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["group_tickets"],
      maxCallsPerHour: 8,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  saer_mcp: Object.freeze({
    adapter: "saer_mcp",
    slug: "saer",
    displayName: "SAER.PK",
    codePrefix: "SAR",
    defaultPort: 8789,
    priorityRank: 35,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "prepaid_unheld",
    bankSettlementReady: true,
    holdPolicySummary:
      "Unheld prepaid consolidator (`P-33`) — confirm hotel on SAER WhatsApp before paying.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      packages_with_flight: "reseller",
      packages_land_only: "direct",
      group_tickets: "consolidator",
      hotel_rates: "direct",
      visa_rates: "direct",
      transport_rates: "none",
      live_gds: "none",
    }),
    d17: buildD17Policy({
      enabledVerticals: [
        "packages_land_only",
        "hotel_rates",
        "visa_rates",
        "group_tickets",
      ],
      maxCallsPerHour: 12,
      skipMinutesOfHour: [59, 0, 1, 2, 3],
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),

  tfc_mcp: Object.freeze({
    adapter: "tfc_mcp",
    slug: "tfctours",
    displayName: "The Flight Centre (TFC Tours)",
    codePrefix: "TFC",
    defaultPort: 8790,
    priorityRank: 50,
    defaultPriceBasis: "b2b_net",
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary:
      "Re-scoped strictly to daily Basma Emaar rates + zero-2FA IATI 8-PCC Live GDS.",
    requiresPortal2fa: false,
    supplyRoleByVertical: Object.freeze({
      packages_with_flight: "none",
      packages_land_only: "none",
      group_tickets: "none",
      hotel_rates: "direct",
      visa_rates: "direct",
      transport_rates: "direct",
      live_gds: "direct",
    }),
    d17: buildD17Policy({
      enabledVerticals: ["hotel_rates", "visa_rates", "transport_rates"],
      maxCallsPerHour: 15,
      cadenceMinutes: 1_440,
      dailyOnly: true,
      maxCallsPerDay: 3,
      gdsMaxCallsPerHour: 15,
    }),
    commission: NO_COMMISSION,
    defaultUmrahMarkupMode: "fixed_pkr",
    defaultUmrahMarkupValue: 20_000,
    defaultTicketMarkupMode: "fixed_pkr",
    defaultTicketMarkupValue: 4_000,
    defaultInfantMarkupValue: 0,
    defaultCwbMarkupValue: 0,
  }),
})

/**
 * Maps all 5 solved SAER `portal_<24hex>` hashes plus TFC/MCT upstream source
 * identifiers (`ecrm`, `tenant_c`, etc.) to their canonical direct V2 adapter.
 */
export const SAER_PORTAL_HASH_TO_DIRECT_ADAPTER: Readonly<
  Record<string, VendorAdapter>
> = Object.freeze({
  // SAER 5 solved upstream portal hashes
  portal_6a64a79de34569f29b78f454: "travelnetwork_mcp",
  portal_6a47f3cfcb7e30814815e0c8: "skypass_mcp",
  portal_6a47f347cb7e30814815e0c6: "upsky_mcp",
  portal_6a47f395cb7e30814815e0c7: "alsaboor_mcp",
  portal_6a5f3dd5649a787125d1f92c: "alhaider_mcp",
  // TFC / Tenant-C / upstream aliases
  ecrm: "rahimia_mcp",
  rahimia: "rahimia_mcp",
  tenant_c: "mct_mcp",
  mct: "mct_mcp",
  upsky: "upsky_mcp",
  travelnetwork: "travelnetwork_mcp",
  "travel-network": "travelnetwork_mcp",
  skypass: "skypass_mcp",
  kpt: "kpt_mcp",
  kpttravels: "kpt_mcp",
  jinnah: "jinnah_mcp",
  alsaboor: "alsaboor_mcp",
  "al-saboor": "alsaboor_mcp",
  alhaider: "alhaider_mcp",
  "al-haider": "alhaider_mcp",
  amaarshoaib: "amaarshoaib_mcp",
  "amaar-shoaib": "amaarshoaib_mcp",
})

export const SAER_UNSOLVED_PORTAL_HASHES: readonly string[] = Object.freeze([
  "portal_6a47f417cb7e30814815e0c9",
  "portal_6a5f38a5649a787125d1f929",
])

export const ALL_V2_VENDOR_ADAPTERS: readonly VendorAdapter[] = Object.freeze(
  Object.keys(V2_VENDOR_POLICIES) as VendorAdapter[]
)

const V2_EXTRA_BATCH_PREFIX_RE = /^(?:mct|alh|alhaider|asb|alsaboor|ams|amaar|tng|dir)-/i

export function getV2VendorPolicy(adapter: VendorAdapter): V2VendorPolicy {
  return V2_VENDOR_POLICIES[adapter]
}

export function getSupplyRoleForVertical(
  adapter: VendorAdapter,
  vertical: V2Vertical
): V2SupplyRole {
  return V2_VENDOR_POLICIES[adapter].supplyRoleByVertical[vertical]
}

/**
 * Resolves a raw `upstreamSource` string (including `portal_<24hex>_<id>`, `ecrm`,
 * or `tenant_c`) to its direct canonical `VendorAdapter`, or `null` if unknown/unsolved.
 */
export function resolveUpstreamDirectAdapter(
  upstreamSource: string | null | undefined
): VendorAdapter | null {
  if (typeof upstreamSource !== "string") return null
  const normalized = upstreamSource.trim().toLowerCase()
  if (!normalized) return null

  const direct = SAER_PORTAL_HASH_TO_DIRECT_ADAPTER[normalized]
  if (direct) return direct

  const portalMatch = /^(portal_[0-9a-f]{24})(?:_|$)/.exec(normalized)
  if (portalMatch?.[1]) {
    return SAER_PORTAL_HASH_TO_DIRECT_ADAPTER[portalMatch[1]] ?? null
  }
  return null
}

export function isUnsolvedSaerPortalSource(
  upstreamSource: string | null | undefined
): boolean {
  if (typeof upstreamSource !== "string") return false
  const normalized = upstreamSource.trim().toLowerCase()
  return SAER_UNSOLVED_PORTAL_HASHES.some(
    (hash) => normalized === hash || normalized.startsWith(`${hash}_`)
  )
}

const TRAILING_CODE_HASH_RE = /-([A-F0-9]{6,12})$/i
const PORTAL_CODE_SEGMENT_RE = /(?:^|-)PORTAL(?:-|$)/i

/**
 * Masks any V1 or V2 vendor batch/ticket code prefix to `"ART-"` by reusing
 * `getVendorPrefixRegex()` and `getEmbeddedArtVendorCodeRegex()` from `vendor-registry.ts`.
 */
export function maskVendorCodePrefix(rawCode: string): string {
  const trimmed = rawCode.trim()
  if (!trimmed) return ""
  const alreadyArtPrefixed = /^ART-/i.test(trimmed)
  const v1Re = getVendorPrefixRegex()
  let masked = trimmed
  if (v1Re.test(masked)) {
    masked = masked.replace(v1Re, "ART-")
  } else if (V2_EXTRA_BATCH_PREFIX_RE.test(masked)) {
    masked = masked.replace(V2_EXTRA_BATCH_PREFIX_RE, "ART-")
  }
  const embeddedRe = getEmbeddedArtVendorCodeRegex()
  const hasEmbeddedVendor = alreadyArtPrefixed && embeddedRe.test(masked)
  const hasPortalSegment = PORTAL_CODE_SEGMENT_RE.test(masked)
  if (hasEmbeddedVendor || hasPortalSegment) {
    const trailingHash = TRAILING_CODE_HASH_RE.exec(masked)?.[1]
    if (trailingHash) {
      return `ART-UF-${trailingHash.toUpperCase()}`
    }
    if (hasEmbeddedVendor) {
      masked = masked.replace(embeddedRe, "ART-")
    }
    if (PORTAL_CODE_SEGMENT_RE.test(masked)) {
      masked = masked
        .replace(/-?PORTAL-?/gi, "-")
        .replace(/-{2,}/g, "-")
        .replace(/-+$/g, "")
    }
  }
  return masked
}
