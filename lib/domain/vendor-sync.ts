import crypto from "node:crypto"
import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import type { MarkupMode, VendorAdapter, VendorSyncStatus } from "@/db/schema/suppliers"
import type { VendorPriceBasis } from "@/db/schema/shared-enums"
import {
  mapSyncStayLegToStayLeg,
  parseFlightSegmentsJsonb,
  parseMultiHotelOptionsJsonb,
  type FlightSegmentsJson,
  type RoomOccupancyRules,
  type StayLeg,
  type VendorCatalogRatesJson,
} from "@/db/schema/jsonb-parsers"
import { bumpInventoryRevisionTx } from "@/lib/domain/inventory-revision"
import {
  adapterToVendorKey as registryAdapterToVendorKey,
  findVendorRegistryEntry,
  getSupplierCommissionScope as registryGetSupplierCommissionScope,
  getVendorPrefixRegex,
  getVendorSuffixRegex,
  hasResoldStagingScope,
  RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP,
  supportsSupplierCommission as registrySupportsSupplierCommission,
  supportsSupplierTicketCommission as registrySupportsSupplierTicketCommission,
  VENDOR_REGISTRY,
  type SyncVendorAdapter,
  type VendorCommissionScope,
} from "@/lib/domain/vendor-registry"
import {
  buildCanonicalTicketFlightKey,
  buildNormalizedCanonicalFlightKey,
} from "@/lib/umrah/vendor-winner-comparator"
import type {
  GroupTicketCategory,
  InventoryClosedReason,
  PackageTier,
} from "@/db/schema/packages"
import {
  CANONICAL_VENDOR_NAME_SCRUB_RE,
  canonicalizeHotelName,
  computeHaramDistanceMeters,
  findBestCanonicalHotelMatch,
  sanitizeGoogleMapsUrl,
  scrubVendorBrandNames,
  type CanonicalHotelAliasEntry,
  type CanonicalHotelMatchCandidate,
  type HaramainCity,
} from "@/lib/domain/hotel-canonical"
import type {
  AlRamlahVendorSyncHotelV2,
  AlRamlahVendorSyncPackageV2,
  AlRamlahVendorSyncPayloadV2,
  AlRamlahVendorSyncTicketV2,
} from "@/lib/validations/vendor-sync"
import {
  compactVendorPackagePayloadForStorage,
  expandVendorPayloadHotelOptions,
  hydrateStoredVendorPackagePayload,
} from "@/lib/domain/vendor-sync-compact"
import { computeInventorySeatStatus } from "@/lib/domain/seat-status"
import {
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  evaluatePackageQuarantineReason,
  evaluateTicketQuarantineReason,
  getTodayPktDateString,
  isCorruptChildWithoutBedPkr,
  MAX_VALID_CWB_PKR,
  QA_PLACEHOLDER_HOTEL_REGEX,
  sanitizePackageCorruptCwb,
  sanitizeQuarantineReason,
  scrubSensitiveFreeText,
} from "@/lib/validations/vendor-sync"
import {
  buildCorridorRouteSlug,
  resolveAnyPakistanGatewayCity,
} from "@/lib/seo/slugs"

export {
  evaluatePackageQuarantineReason,
  evaluateTicketQuarantineReason,
  getTodayPktDateString,
  isCorruptChildWithoutBedPkr,
  MAX_VALID_CWB_PKR,
  QA_PLACEHOLDER_HOTEL_REGEX,
  RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP,
  sanitizePackageCorruptCwb,
  sanitizeQuarantineReason,
}

export type VendorSlugKey = AlRamlahVendorSyncPayloadV2["vendor"]

export interface QuarantinedSample {
  ref: string
  reason: string
}

export interface QuarantinedSyncItemInput {
  itemKind: "umrah_package" | "group_ticket"
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  quarantineReason: string
  payloadJson: Record<string, unknown>
}

export interface VendorAdapterMetadata {
  vendor: VendorSlugKey
  adapter: Exclude<VendorAdapter, "manual">
  slug: string
  name: string
  codePrefix: string
  commissionScope: VendorCommissionScope
  defaultUmrahMarkupPkr: number
  defaultTicketMarkupPkr: number
  defaultUpskyDeductionPkr: number
  defaultTicketUmrahCommissionDeductionPkr: number
  defaultTicketOtherCommissionDeductionPkr: number
}

export interface VendorSyncIngestionSummary {
  vendor: VendorSlugKey
  supplierId: string
  supplierName: string
  stagedPackages: number
  stagedPackageOptions: number
  autoUpdatedPackages: number
  autoPublishedPackages: number
  stagedTickets: number
  autoUpdatedTickets: number
  autoPublishedTickets: number
  syncedHotels: number
  syncedCatalogRates?: number
  seededCities: number
  seededAirlines: number
  closedMissingPackages?: number
  closedMissingDepartures?: number
  closedMissingTickets?: number
  quarantinedCount: number
  quarantinedRefs: string[]
  quarantinedSamples?: QuarantinedSample[]
  warnings?: string[]
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
}

export interface AutoPublishBackfillSummary {
  publishedPackages: number
  publishedTickets: number
  cleanedHotels: number
  normalizedSlugs: number
  seededCities: number
  seededAirlines: number
  hasMore: boolean
  nextCursor: string | null
}

const VENDOR_SYNC_UPSERT_CHUNK_SIZE = 200
const BULK_INSERT_CHUNK_SIZE = 200
const BULK_UPDATE_CHUNK_SIZE = 150
const HOTEL_INSERT_CHUNK_SIZE = 200

const VENDOR_METADATA_MAP: Record<VendorSlugKey, VendorAdapterMetadata> =
  Object.fromEntries(
    VENDOR_REGISTRY.map((entry) => [
      entry.key,
      {
        vendor: entry.key,
        adapter: entry.adapter,
        slug: entry.slug,
        name: entry.name,
        codePrefix: entry.codePrefix,
        commissionScope: entry.commissionScope,
        defaultUmrahMarkupPkr: entry.defaultUmrahMarkupPkr,
        defaultTicketMarkupPkr: entry.defaultTicketMarkupPkr,
        defaultUpskyDeductionPkr: entry.defaultCommissionDeductionPkr,
        defaultTicketUmrahCommissionDeductionPkr:
          entry.defaultTicketUmrahCommissionDeductionPkr,
        defaultTicketOtherCommissionDeductionPkr:
          entry.defaultTicketOtherCommissionDeductionPkr,
      } satisfies VendorAdapterMetadata,
    ])
  ) as Record<VendorSlugKey, VendorAdapterMetadata>

interface PakistanSeedGatewayDef {
  airportCode: string
  cityName: string
  airportName: string
  sortOrder: number
}

const PAKISTAN_SEED_GATEWAYS: Readonly<Record<string, PakistanSeedGatewayDef>> =
  {
    ISB: {
      airportCode: "ISB",
      cityName: "Islamabad / Rawalpindi",
      airportName: "Islamabad International Airport",
      sortOrder: 1,
    },
    LHE: {
      airportCode: "LHE",
      cityName: "Lahore",
      airportName: "Allama Iqbal International Airport",
      sortOrder: 2,
    },
    KHI: {
      airportCode: "KHI",
      cityName: "Karachi",
      airportName: "Jinnah International Airport",
      sortOrder: 3,
    },
    PEW: {
      airportCode: "PEW",
      cityName: "Peshawar",
      airportName: "Bacha Khan International Airport",
      sortOrder: 4,
    },
    MUX: {
      airportCode: "MUX",
      cityName: "Multan",
      airportName: "Multan International Airport",
      sortOrder: 5,
    },
    SKT: {
      airportCode: "SKT",
      cityName: "Sialkot",
      airportName: "Sialkot International Airport",
      sortOrder: 6,
    },
    LYP: {
      airportCode: "LYP",
      cityName: "Faisalabad",
      airportName: "Faisalabad International Airport",
      sortOrder: 7,
    },
    UET: {
      airportCode: "UET",
      cityName: "Quetta",
      airportName: "Quetta International Airport",
      sortOrder: 8,
    },
    DGK: {
      airportCode: "DGK",
      cityName: "Dera Ghazi Khan",
      airportName: "Dera Ghazi Khan International Airport",
      sortOrder: 9,
    },
    RYK: {
      airportCode: "RYK",
      cityName: "Rahim Yar Khan",
      airportName: "Shaikh Zayed International Airport",
      sortOrder: 10,
    },
  }

interface AirlineDirectoryDef {
  iataCode: string
  name: string
  isDirectAvailable: boolean
  isConnectingAvailable: boolean
  sortOrder: number
}

const KNOWN_AIRLINES_DIRECTORY: Readonly<Record<string, AirlineDirectoryDef>> =
  {
    SV: {
      iataCode: "SV",
      name: "Saudia",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 1,
    },
    PK: {
      iataCode: "PK",
      name: "Pakistan International Airlines",
      isDirectAvailable: true,
      isConnectingAvailable: true,
      sortOrder: 2,
    },
    "9P": {
      iataCode: "9P",
      name: "Fly Jinnah",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 10,
    },
    PF: {
      iataCode: "PF",
      name: "AirSial",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 11,
    },
    PA: {
      iataCode: "PA",
      name: "Airblue",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 5,
    },
    ER: {
      iataCode: "ER",
      name: "SereneAir",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 6,
    },
    XY: {
      iataCode: "XY",
      name: "flynas",
      isDirectAvailable: true,
      isConnectingAvailable: true,
      sortOrder: 12,
    },
    F3: {
      iataCode: "F3",
      name: "flyadeal",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 13,
    },
    OV: {
      iataCode: "OV",
      name: "SalamAir",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 14,
    },
    FZ: {
      iataCode: "FZ",
      name: "flydubai",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 15,
    },
    G9: {
      iataCode: "G9",
      name: "Air Arabia",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 16,
    },
    EK: {
      iataCode: "EK",
      name: "Emirates",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 3,
    },
    QR: {
      iataCode: "QR",
      name: "Qatar Airways",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 4,
    },
    EY: {
      iataCode: "EY",
      name: "Etihad Airways",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 17,
    },
    GF: {
      iataCode: "GF",
      name: "Gulf Air",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 18,
    },
    WY: {
      iataCode: "WY",
      name: "Oman Air",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 19,
    },
    KU: {
      iataCode: "KU",
      name: "Kuwait Airways",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 20,
    },
    J9: {
      iataCode: "J9",
      name: "Jazeera Airways",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 21,
    },
    TK: {
      iataCode: "TK",
      name: "Turkish Airlines",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 22,
    },
    UL: {
      iataCode: "UL",
      name: "SriLankan Airlines",
      isDirectAvailable: false,
      isConnectingAvailable: true,
      sortOrder: 23,
    },
    BA: {
      iataCode: "BA",
      name: "British Airways",
      isDirectAvailable: true,
      isConnectingAvailable: true,
      sortOrder: 24,
    },
    RX: {
      iataCode: "RX",
      name: "Riyadh Air",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      sortOrder: 25,
    },
  }

export const ICAO_TO_IATA_AIRLINE_MAP: Readonly<Record<string, string>> = {
  PIA: "PK",
  SVA: "SV",
  ABQ: "PA",
  ASL: "PF",
  FJL: "9P",
  KAC: "KU",
  QTR: "QR",
  UAE: "EK",
  ETD: "EY",
  GFA: "GF",
  OMA: "WY",
  FDB: "FZ",
  ABY: "G9",
  THY: "TK",
  ALK: "UL",
  BAW: "BA",
}

export const VENDOR_NAME_SCRUB_RE = CANONICAL_VENDOR_NAME_SCRUB_RE
const VENDOR_PREFIX_SLUG_OR_CODE_RE = getVendorPrefixRegex()
const VENDOR_SUFFIX_SLUG_RE = getVendorSuffixRegex()
const SYNCED_VIA_NOTES_RE = /^\s*synced\s+via\s+[^(]+(?:\(([^)]+)\))?.*$/i

function normalizeUpstreamSourceKey(
  upstreamSource: string | null | undefined
): string {
  return upstreamSource?.trim().toLowerCase() ?? ""
}

function getRequiredDirectAdapterForUpstream(
  upstreamSource: string | null | undefined
): VendorAdapter | null {
  const key = normalizeUpstreamSourceKey(upstreamSource)
  if (!key) return null
  return RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP[key] ?? null
}

function hasVendorBrandText(raw: string): boolean {
  VENDOR_NAME_SCRUB_RE.lastIndex = 0
  const matched = VENDOR_NAME_SCRUB_RE.test(raw)
  VENDOR_NAME_SCRUB_RE.lastIndex = 0
  return matched
}

export function adapterToVendorKey(
  adapter: VendorAdapter
): VendorSlugKey | null {
  return registryAdapterToVendorKey(adapter)
}

export function supportsSupplierCommission(
  adapterOrSlug: string | null | undefined
): boolean {
  return registrySupportsSupplierCommission(adapterOrSlug)
}

export function getSupplierCommissionScope(
  adapterOrSlug: string | null | undefined
): VendorCommissionScope {
  return registryGetSupplierCommissionScope(adapterOrSlug)
}

export function supportsSupplierTicketCommission(
  adapterOrSlug: string | null | undefined
): boolean {
  return registrySupportsSupplierTicketCommission(adapterOrSlug)
}

export function deriveVendorPriceBasis(
  vendorAdapter: VendorAdapter,
  upstreamSource: string | null | undefined,
  packageMode?: "with_flight" | "land_only" | string | null
): VendorPriceBasis {
  const normalizedSource = upstreamSource?.trim().toLowerCase() ?? ""
  if (normalizedSource === "commission") {
    return "commission_gross"
  }
  if (vendorAdapter === "upsky_mcp") {
    return "b2b_net"
  }
  if (vendorAdapter === "jinnah_mcp") {
    return "public_retail"
  }
  if (packageMode?.trim().toLowerCase() === "land_only") {
    return "b2b_net"
  }
  return findVendorRegistryEntry(vendorAdapter)?.defaultPriceBasis ?? "b2b_net"
}

export function isCommissionableUpstreamPackage(
  upstreamSource: string | null | undefined,
  vendorAdapter?: string | null,
  packageMode?: string | null
): boolean {
  const normalizedSource = upstreamSource?.trim().toLowerCase() ?? ""
  if (!vendorAdapter || !vendorAdapter.trim()) {
    return normalizedSource === "commission"
  }
  const scope = registryGetSupplierCommissionScope(vendorAdapter)
  if (scope === "none") {
    return false
  }
  if (scope === "upsky_commission_tab_only") {
    return normalizedSource === "commission"
  }
  if (normalizedSource === "non_commission") {
    return false
  }
  return packageMode?.trim().toLowerCase() !== "land_only"
}

export function resolveTicketCommissionDeductionPkr(
  supplier?: {
    vendorAdapter?: string | null
    supportsCommissionDeduction?: boolean | null
    ticketUmrahCommissionDeductionPkr?: number | null
    ticketOtherCommissionDeductionPkr?: number | null
  } | null,
  category?: GroupTicketCategory | string | null,
  vendor?: VendorSlugKey
): number {
  if (supplier?.supportsCommissionDeduction === false) {
    return 0
  }
  const adapterOrVendor = supplier?.vendorAdapter?.trim() || vendor?.trim()
  if (adapterOrVendor && !supportsSupplierTicketCommission(adapterOrVendor)) {
    return 0
  }
  const isUmrah = category?.trim().toLowerCase() === "umrah"
  const explicit = isUmrah
    ? supplier?.ticketUmrahCommissionDeductionPkr
    : supplier?.ticketOtherCommissionDeductionPkr
  if (explicit !== null && explicit !== undefined && Number.isFinite(explicit)) {
    return Math.max(0, Math.floor(explicit))
  }
  const entry =
    findVendorRegistryEntry(supplier?.vendorAdapter) ??
    (vendor ? findVendorRegistryEntry(vendor) : null)
  if (!entry) return 0
  return isUmrah
    ? entry.defaultTicketUmrahCommissionDeductionPkr
    : entry.defaultTicketOtherCommissionDeductionPkr
}

export function resolveAppliedPortalTicketCommissionPkr(
  ticket: Pick<AlRamlahVendorSyncTicketV2, "category" | "commissionAppliedPkr">,
  payload: Pick<
    AlRamlahVendorSyncPayloadV2,
    "packages" | "pricingModel" | "portalMeta"
  >,
  configuredPackageCommissionPkr = 0
): number {
  if (
    typeof ticket.commissionAppliedPkr === "number" &&
    Number.isFinite(ticket.commissionAppliedPkr)
  ) {
    return Math.max(0, Math.round(ticket.commissionAppliedPkr))
  }
  const isUmrah = ticket.category === "umrah"
  const categorySpecific = isUmrah
    ? (payload.pricingModel?.ticketUmrahCommissionAppliedPkr ??
       payload.portalMeta?.ticketUmrahCommissionAppliedPkr)
    : (payload.pricingModel?.ticketOtherCommissionAppliedPkr ??
       payload.portalMeta?.ticketOtherCommissionAppliedPkr)
  if (
    typeof categorySpecific === "number" &&
    Number.isFinite(categorySpecific)
  ) {
    return Math.max(0, Math.round(categorySpecific))
  }
  if (
    typeof payload.portalMeta?.ticketCommissionAppliedPkr === "number" &&
    Number.isFinite(payload.portalMeta.ticketCommissionAppliedPkr)
  ) {
    return Math.max(0, Math.round(payload.portalMeta.ticketCommissionAppliedPkr))
  }
  const hasPackagesInPayload =
    Array.isArray(payload.packages) && payload.packages.length > 0
  if (!hasPackagesInPayload) {
    const rawTopLevel =
      payload.pricingModel?.commissionAppliedPkr ??
      payload.portalMeta?.commissionAppliedPkr
    if (
      typeof rawTopLevel === "number" &&
      Number.isFinite(rawTopLevel) &&
      rawTopLevel > 0
    ) {
      const rounded = Math.round(rawTopLevel)
      const looksLikePackageCommission =
        configuredPackageCommissionPkr >= 10_000 &&
        rounded === configuredPackageCommissionPkr
      if (!looksLikePackageCommission) {
        return rounded
      }
    }
  }
  return 0
}

export function getVendorAdapterMetadata(
  vendor: VendorSlugKey
): VendorAdapterMetadata {
  return VENDOR_METADATA_MAP[vendor]
}

export function resolveCommissionDeductionPkr(
  supplier?: {
    commissionDeductionPkr?: number | null
    upskyCommissionDeductionPkr?: number | null
  } | null,
  vendor?: VendorSlugKey
): number {
  const explicit =
    supplier?.commissionDeductionPkr ?? supplier?.upskyCommissionDeductionPkr
  if (
    explicit !== null &&
    explicit !== undefined &&
    Number.isFinite(explicit)
  ) {
    return Math.max(0, Math.floor(explicit))
  }
  if (vendor) {
    return VENDOR_METADATA_MAP[vendor].defaultUpskyDeductionPkr
  }
  return VENDOR_METADATA_MAP.upsky.defaultUpskyDeductionPkr
}

export function resolveUpskyCommissionDeductionPkr(
  supplier?: {
    commissionDeductionPkr?: number | null
    upskyCommissionDeductionPkr?: number | null
  } | null
): number {
  return resolveCommissionDeductionPkr(supplier, "upsky")
}

export const MIN_HOTEL_BEDS_BY_ROOM_TYPE: Record<
  "sharing" | "double" | "triple" | "quad" | "quint",
  number
> = {
  sharing: 1,
  double: 2,
  triple: 3,
  quad: 4,
  quint: 5,
}

export function getMinHotelBedsForRoomType(roomType: string): number {
  const normalized = roomType.trim().toLowerCase()
  if (
    normalized === "sharing" ||
    normalized === "double" ||
    normalized === "triple" ||
    normalized === "quad" ||
    normalized === "quint"
  ) {
    return MIN_HOTEL_BEDS_BY_ROOM_TYPE[normalized]
  }
  return 1
}

/**
 * Pure retail pricing helper (`Spec 0032` / `CONST-DOM-03`):
 * NEVER adds fixed or percentage markup onto unpriced (`null`, `undefined`, or `<= 0`) vendor rates.
 * Unpriced room tiers strictly return `0` ("On Request").
 */
export function computeVendorRetailPricePkr(
  netPkr: number | null | undefined,
  mode: MarkupMode,
  value: number
): number {
  if (
    netPkr === null ||
    netPkr === undefined ||
    !Number.isFinite(netPkr) ||
    netPkr <= 0
  ) {
    return 0
  }
  const safeValue = Number.isFinite(value) && value >= 0 ? value : 0
  if (mode === "percent") {
    return Math.round(netPkr * (1 + safeValue / 100))
  }
  return Math.round(netPkr + safeValue)
}

/**
 * Pure Child-Without-Bed (CWB) retail pricing helper (`BUG-6`, `CONST-DOM-03`):
 * Honors supplier-configured `cwbMarkupValue` when non-null (`>= 0`), falling back
 * to the standard `umrahMarkupValue` otherwise, while strictly preserving `0 -> 0`.
 */
export function computeVendorCwbRetailPricePkr(
  netPkr: number | null | undefined,
  mode: MarkupMode,
  fallbackMarkupValue: number,
  cwbMarkupValue?: number | null
): number {
  const effectiveValue =
    typeof cwbMarkupValue === "number" &&
    Number.isFinite(cwbMarkupValue) &&
    cwbMarkupValue >= 0
      ? cwbMarkupValue
      : fallbackMarkupValue
  return computeVendorRetailPricePkr(netPkr, mode, effectiveValue)
}

export interface SupplierInfantMarkupOverride {
  mode?: MarkupMode | "percentage" | null
  value?: number | null
}

/**
 * Infant retail markup helper (`BUG-6`, `CONST-DOM-03` & `CONST-SEO-03`):
 * Returns `0` for null/zero/negative net costs. When supplier `infantMarkupValue > 0`
 * is explicitly configured, applies `infantMarkupMode` + `infantMarkupValue`; otherwise
 * preserves the legacy default floor (`>= +PKR 2,500`).
 */
export function computeVendorInfantRetailPricePkr(
  netCostPkr: number | null | undefined,
  markupMode: MarkupMode | "percentage",
  markupValue: number,
  infantOverride?: SupplierInfantMarkupOverride
): number {
  if (
    netCostPkr === null ||
    netCostPkr === undefined ||
    !Number.isFinite(netCostPkr) ||
    netCostPkr <= 0
  ) {
    return 0
  }
  if (
    infantOverride &&
    typeof infantOverride.value === "number" &&
    Number.isFinite(infantOverride.value) &&
    infantOverride.value > 0
  ) {
    const overrideMode = infantOverride.mode ?? markupMode
    if (overrideMode === "percent" || overrideMode === "percentage") {
      return Math.round(netCostPkr * (1 + infantOverride.value / 100))
    }
    return Math.round(netCostPkr + infantOverride.value)
  }
  const safeValue = Number.isFinite(markupValue) ? Math.max(0, markupValue) : 0
  if (markupMode === "percent" || markupMode === "percentage") {
    const bump = Math.max(2500, Math.round((netCostPkr * safeValue) / 100))
    return Math.round(netCostPkr + bump)
  }
  const bump = Math.max(2500, Math.round(safeValue * 0.25))
  return Math.round(netCostPkr + bump)
}

/**
 * Infers a standardized Al Ramlah package tier from Makkah distance, star rating, and shuttle status.
 */
export function inferPackageTierFromSpecs(
  makkahDistanceMeters: number | null | undefined,
  makkahStars: number | null | undefined,
  isShuttle: boolean
): PackageTier {
  const stars = makkahStars ?? 0
  const dist = makkahDistanceMeters ?? null

  if (!isShuttle && stars >= 5 && (dist === null || dist <= 150)) {
    return "vip_5star"
  }
  if (!isShuttle && stars >= 4 && (dist === null || dist <= 400)) {
    return "gold"
  }
  if (!isShuttle && (stars >= 3 || (dist !== null && dist <= 900))) {
    return "silver"
  }
  if (isShuttle || (dist !== null && dist <= 1800)) {
    return "bronze"
  }
  return "economy"
}

export function resolveVendorDurationDays(
  pkg: Pick<
    AlRamlahVendorSyncPackageV2,
    "durationDays" | "makkahNights" | "madinahNights"
  >
): number {
  if (pkg.durationDays > 0) {
    return Math.min(90, pkg.durationDays)
  }
  return Math.max(1, Math.min(90, pkg.makkahNights + pkg.madinahNights + 1))
}

export function buildHaramainHotelHighlight(
  city: HaramainCity,
  isShuttle: boolean,
  distanceMeters: number | null | undefined
): string {
  if (isShuttle) {
    return city === "makkah"
      ? "24/7 Haram Shuttle Hotel"
      : "24/7 Masjid Nabawi Shuttle Hotel"
  }
  const hasVerifiedDistance =
    typeof distanceMeters === "number" &&
    Number.isFinite(distanceMeters) &&
    distanceMeters >= 0
  if (hasVerifiedDistance) {
    return city === "makkah"
      ? "Walking Distance Makkah Accommodation"
      : "Walking Distance Madinah Accommodation"
  }
  return city === "makkah"
    ? "Makkah Hotel Accommodation"
    : "Madinah Hotel Accommodation"
}

export function formatVendorHotelDistanceLabel(
  distanceMeters: number | null | undefined,
  isShuttle: boolean,
  road?: string | null
): string {
  if (isShuttle) {
    return distanceMeters && distanceMeters > 0
      ? `${distanceMeters}m Shuttle`
      : "Dedicated Shuttle"
  }
  if (distanceMeters !== null && distanceMeters !== undefined) {
    return `${distanceMeters}m Haram`
  }
  return road?.trim() || "Distance Not Specified"
}

export function formatFlightBaggageAllowance(
  outboundBaggage: string | null | undefined,
  returnBaggage: string | null | undefined
): string | null {
  const cleanOut = outboundBaggage ? sanitizeVendorFreeText(outboundBaggage) : ""
  const cleanRet = returnBaggage ? sanitizeVendorFreeText(returnBaggage) : ""
  if (cleanOut && cleanRet) {
    if (cleanOut.toLowerCase() === cleanRet.toLowerCase()) {
      return cleanOut
    }
    return `Out: ${cleanOut} · Ret: ${cleanRet}`
  }
  return cleanOut || cleanRet || null
}

export function buildDeterministicOptionCode(optionRef: string): string {
  const hex8 = crypto
    .createHash("sha256")
    .update(optionRef.trim())
    .digest("hex")
    .slice(0, 8)
    .toUpperCase()
  return `ART-OPT-${hex8}`
}

export function normalizeHotelStarRating(
  stars: number | null | undefined
): number | null {
  if (stars === null || stars === undefined || !Number.isFinite(stars)) {
    return null
  }
  const rounded = Math.round(stars)
  if (rounded <= 0) return null
  return Math.max(1, Math.min(5, rounded))
}

export function slugifyVendorSegment(input: string, maxLen = 96): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return (base || "item").slice(0, maxLen)
}

export function addDaysToIsoDate(isoDate: string, daysOffset: number): string {
  const parts = isoDate.split("-").map((p) => Number.parseInt(p, 10))
  const utc = new Date(
    Date.UTC(
      parts[0] || 2026,
      (parts[1] || 1) - 1,
      (parts[2] || 1) + daysOffset
    )
  )
  return [
    String(utc.getUTCFullYear()).padStart(4, "0"),
    String(utc.getUTCMonth() + 1).padStart(2, "0"),
    String(utc.getUTCDate()).padStart(2, "0"),
  ].join("-")
}

const MAX_QUARANTINE_SAMPLES = 5
const SENSITIVE_PAYLOAD_KEY_RE =
  /token|secret|password|passwd|authorization|cookie|api[_-]?key/i

function redactSensitivePayloadValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[TRUNCATED]"
  if (value === null || value === undefined) return value
  if (typeof value === "string") {
    return scrubSensitiveFreeText(value)
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value
  }
  if (typeof value === "bigint") {
    return value.toString()
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 50)
      .map((entry) => redactSensitivePayloadValue(entry, depth + 1))
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (SENSITIVE_PAYLOAD_KEY_RE.test(key)) {
        out[key] = "[REDACTED]"
      } else {
        out[key] = redactSensitivePayloadValue(entry, depth + 1)
      }
    }
    return out
  }
  return String(value)
}

function safeJsonDigestPrefix(value: unknown, itemKind: string): string {
  let serialized = ""
  try {
    serialized = JSON.stringify(value) ?? String(value)
  } catch {
    serialized = `${itemKind}:${typeof value}`
  }
  return crypto
    .createHash("sha256")
    .update(`${itemKind}:${serialized}`)
    .digest("hex")
    .slice(0, 16)
}

export function buildQuarantinedSyncItemEntry(
  itemKind: "umrah_package" | "group_ticket",
  rawOrParsed: unknown,
  reason: string,
  quarantinedAtIso: string = new Date().toISOString()
): QuarantinedSyncItemInput {
  const quarantineReason = sanitizeQuarantineReason(reason)
  const isPlainObject =
    rawOrParsed !== null &&
    typeof rawOrParsed === "object" &&
    !Array.isArray(rawOrParsed)

  let vendorExternalRef = ""
  let flightGroupKey: string | null = null
  let upstreamSource: string | null = null
  let payloadJson: Record<string, unknown>

  if (isPlainObject) {
    const obj = rawOrParsed as Record<string, unknown>
    if (
      typeof obj.vendorExternalRef === "string" &&
      obj.vendorExternalRef.trim().length > 0
    ) {
      vendorExternalRef = obj.vendorExternalRef.trim().slice(0, 160)
    }
    if (
      typeof obj.flightGroupKey === "string" &&
      obj.flightGroupKey.trim().length > 0
    ) {
      flightGroupKey = obj.flightGroupKey.trim().slice(0, 160)
    }
    if (
      typeof obj.upstreamSource === "string" &&
      obj.upstreamSource.trim().length > 0
    ) {
      upstreamSource = obj.upstreamSource.trim().slice(0, 64)
    }
    const sanitizedBase = redactSensitivePayloadValue(obj) as Record<
      string,
      unknown
    >
    payloadJson = {
      ...sanitizedBase,
      quarantineReason,
      quarantinedAtIso,
    }
  } else {
    payloadJson = {
      rawValueType: rawOrParsed === null ? "null" : typeof rawOrParsed,
      rawPreview:
        rawOrParsed === null || rawOrParsed === undefined
          ? null
          : String(rawOrParsed).slice(0, 200),
      quarantineReason,
      quarantinedAtIso,
    }
  }

  if (!vendorExternalRef) {
    const prefix =
      itemKind === "umrah_package" ? "quarantine-pkg" : "quarantine-tkt"
    vendorExternalRef = `${prefix}-${safeJsonDigestPrefix(rawOrParsed, itemKind)}`
  }

  return {
    itemKind,
    vendorExternalRef,
    flightGroupKey,
    upstreamSource,
    quarantineReason,
    payloadJson,
  }
}

function getTodayPktIsoDate(): string {
  return getTodayPktDateString()
}

function toIntOrNull(val: number | null | undefined): number | null {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) {
    return null
  }
  return Math.round(val)
}

function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  if (items.length === 0) return []
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize))
  }
  return chunks
}

function supportsTxExecute(tx: TransactionClient): boolean {
  return typeof (tx as { execute?: unknown }).execute === "function"
}

async function executeTxSql(
  tx: TransactionClient,
  query: ReturnType<typeof sql>
): Promise<{ rows: Array<Record<string, unknown>> } | null> {
  if (!supportsTxExecute(tx)) {
    return null
  }
  const result = (await tx.execute(query)) as unknown as {
    rows?: Array<Record<string, unknown>>
  }
  return { rows: Array.isArray(result?.rows) ? result.rows : [] }
}

function resolveInventoryMarkupRule(
  entity:
    | {
        markupMode?: MarkupMode | null
        markupValue?: number | null
        hasCustomMarkup?: boolean | null
        lockRetailPrices?: boolean | null
      }
    | null
    | undefined,
  defaultMode: MarkupMode,
  defaultValue: number
): {
  mode: MarkupMode
  value: number
  preserveFlatCustomPrices: boolean
} {
  const hasExplicitRule =
    entity?.markupMode !== null &&
    entity?.markupMode !== undefined &&
    entity?.markupValue !== null &&
    entity?.markupValue !== undefined
  return {
    mode: hasExplicitRule ? entity.markupMode! : defaultMode,
    value: hasExplicitRule ? entity.markupValue! : defaultValue,
    preserveFlatCustomPrices: Boolean(
      entity &&
        (entity.lockRetailPrices === true ||
          (entity.hasCustomMarkup === true && !hasExplicitRule))
    ),
  }
}

export interface RecalculateSupplierInventoryInput {
  supplierId: string
  vendorAdapter?: VendorAdapter | null
  umrahMarkupMode: MarkupMode
  umrahMarkupValue: number
  ticketMarkupMode: MarkupMode
  ticketMarkupValue: number
  infantMarkupMode?: MarkupMode | null
  infantMarkupValue?: number | null
  cwbMarkupValue?: number | null
  commissionDelta: number
  ticketUmrahCommissionDelta?: number
  ticketOtherCommissionDelta?: number
  supportsCommissionDeduction?: boolean
  supportsTicketCommissionDeduction?: boolean
  recalcPackages: boolean
  recalcTickets: boolean
  overwriteCustomMarkups?: boolean
  now: Date
}

export interface RecalculateSupplierInventoryResult {
  updatedPackagesCount: number
  updatedTicketsCount: number
  skippedCustomPackagesCount: number
  skippedCustomTicketsCount: number
}

function adjustNetCostForCommissionDelta(
  prevNet: number | null | undefined,
  commissionDelta: number
): number | null {
  if (prevNet === null || prevNet === undefined) {
    return null
  }
  if (prevNet <= 0) {
    return 0
  }
  if (commissionDelta === 0) {
    return prevNet
  }
  return Math.max(0, prevNet - commissionDelta)
}

function adjustOptionalNetCostForCommissionDelta(
  prevNet: number | null | undefined,
  commissionDelta: number
): number | null | undefined {
  if (prevNet === undefined) return undefined
  return adjustNetCostForCommissionDelta(prevNet, commissionDelta)
}

/**
 * Single canonical transactional supplier pricing recalculator shared by
 * `/admin/studio` (`updateSupplierMarkupAndRecalculateAction`) and
 * `/admin/catalog` (`upsertSupplier`).
 */
export async function recalculateSupplierInventoryTx(
  tx: TransactionClient,
  params: RecalculateSupplierInventoryInput
): Promise<RecalculateSupplierInventoryResult> {
  const {
    supplierId,
    vendorAdapter,
    umrahMarkupMode,
    umrahMarkupValue,
    ticketMarkupMode,
    ticketMarkupValue,
    infantMarkupMode,
    infantMarkupValue,
    cwbMarkupValue,
    commissionDelta,
    ticketUmrahCommissionDelta = 0,
    ticketOtherCommissionDelta = 0,
    supportsCommissionDeduction = true,
    supportsTicketCommissionDeduction = true,
    recalcPackages,
    recalcTickets,
    overwriteCustomMarkups = false,
    now,
  } = params
  const infantMarkupOverride: SupplierInfantMarkupOverride = {
    mode: infantMarkupMode,
    value: infantMarkupValue,
  }
  const nowIso = now.toISOString()
  const effectiveCommissionDelta = supportsCommissionDeduction
    ? commissionDelta
    : 0
  const effectiveTicketUmrahDelta = supportsTicketCommissionDeduction
    ? ticketUmrahCommissionDelta
    : 0
  const effectiveTicketOtherDelta = supportsTicketCommissionDeduction
    ? ticketOtherCommissionDelta
    : 0

  let updatedPackagesCount = 0
  let skippedCustomPackagesCount = 0
  let updatedTicketsCount = 0
  let skippedCustomTicketsCount = 0

  if (recalcPackages) {
    const supplierPackages = await tx
      .select()
      .from(schema.groupPackages)
      .where(eq(schema.groupPackages.supplierId, supplierId))

    const pkgUpdates: Array<{
      id: string
      netSharingPkr: number | null
      netQuintPkr: number | null
      netQuadPkr: number | null
      netTriplePkr: number | null
      netDoublePkr: number | null
      sharingPricePkr: number
      quintPricePkr: number
      quadPricePkr: number
      triplePricePkr: number
      doublePricePkr: number
      childWithoutBedPricePkr: number
      infantPricePkr: number
      multiHotelOptions: (typeof schema.groupPackages.$inferSelect)["multiHotelOptions"]
    }> = []

    for (const pkg of supplierPackages) {
      if (
        pkg.lockRetailPrices === true ||
        (pkg.hasCustomMarkup === true && !overwriteCustomMarkups)
      ) {
        skippedCustomPackagesCount += 1
        continue
      }

      // G-01 / ADM-02 / Spec 0074: Apply commissionDelta strictly to commissionable packages
      // per supplier commissionScope (`upsky_commission_tab_only` vs `all_complete_packages`, excluding `land_only`)
      // and strictly on bed tiers (`sharing/quint/quad/triple/double`), leaving CWB & infant untouched.
      const pkgCommissionDelta =
        effectiveCommissionDelta !== 0 &&
        isCommissionableUpstreamPackage(
          pkg.upstreamSource,
          vendorAdapter,
          pkg.packageMode
        )
          ? effectiveCommissionDelta
          : 0

      const nextNetSharingPkr = adjustNetCostForCommissionDelta(
        pkg.netSharingPkr,
        pkgCommissionDelta
      )
      const nextNetQuintPkr = adjustNetCostForCommissionDelta(
        pkg.netQuintPkr,
        pkgCommissionDelta
      )
      const nextNetQuadPkr = adjustNetCostForCommissionDelta(
        pkg.netQuadPkr,
        pkgCommissionDelta
      )
      const nextNetTriplePkr = adjustNetCostForCommissionDelta(
        pkg.netTriplePkr,
        pkgCommissionDelta
      )
      const nextNetDoublePkr = adjustNetCostForCommissionDelta(
        pkg.netDoublePkr,
        pkgCommissionDelta
      )

      const hasAnyNet =
        (nextNetSharingPkr ?? 0) > 0 ||
        (nextNetQuintPkr ?? 0) > 0 ||
        (nextNetQuadPkr ?? 0) > 0 ||
        (nextNetTriplePkr ?? 0) > 0 ||
        (nextNetDoublePkr ?? 0) > 0

      const parsedMulti = parseMultiHotelOptionsJsonb(pkg.multiHotelOptions)
      const updatedMulti = parsedMulti.map((opt) => {
        const optNetSharing = adjustOptionalNetCostForCommissionDelta(
          opt.netSharingPkr,
          pkgCommissionDelta
        )
        const optNetQuint = adjustOptionalNetCostForCommissionDelta(
          opt.netQuintPkr,
          pkgCommissionDelta
        )
        const optNetQuad = adjustOptionalNetCostForCommissionDelta(
          opt.netQuadPkr,
          pkgCommissionDelta
        )
        const optNetTriple = adjustOptionalNetCostForCommissionDelta(
          opt.netTriplePkr,
          pkgCommissionDelta
        )
        const optNetDouble = adjustOptionalNetCostForCommissionDelta(
          opt.netDoublePkr,
          pkgCommissionDelta
        )

        return {
          ...opt,
          ...(optNetSharing !== undefined
            ? { netSharingPkr: optNetSharing }
            : {}),
          ...(optNetQuint !== undefined ? { netQuintPkr: optNetQuint } : {}),
          ...(optNetQuad !== undefined ? { netQuadPkr: optNetQuad } : {}),
          ...(optNetTriple !== undefined ? { netTriplePkr: optNetTriple } : {}),
          ...(optNetDouble !== undefined ? { netDoublePkr: optNetDouble } : {}),
          sharingPricePkr:
            optNetSharing !== undefined && optNetSharing !== null
              ? computeVendorRetailPricePkr(
                  optNetSharing,
                  umrahMarkupMode,
                  umrahMarkupValue
                )
              : opt.sharingPricePkr,
          quintPricePkr:
            optNetQuint !== undefined && optNetQuint !== null
              ? computeVendorRetailPricePkr(
                  optNetQuint,
                  umrahMarkupMode,
                  umrahMarkupValue
                )
              : (opt.quintPricePkr ?? 0),
          quadPricePkr:
            optNetQuad !== undefined && optNetQuad !== null
              ? computeVendorRetailPricePkr(
                  optNetQuad,
                  umrahMarkupMode,
                  umrahMarkupValue
                )
              : opt.quadPricePkr,
          triplePricePkr:
            optNetTriple !== undefined && optNetTriple !== null
              ? computeVendorRetailPricePkr(
                  optNetTriple,
                  umrahMarkupMode,
                  umrahMarkupValue
                )
              : opt.triplePricePkr,
          doublePricePkr:
            optNetDouble !== undefined && optNetDouble !== null
              ? computeVendorRetailPricePkr(
                  optNetDouble,
                  umrahMarkupMode,
                  umrahMarkupValue
                )
              : opt.doublePricePkr,
        }
      })

      pkgUpdates.push({
        id: pkg.id,
        netSharingPkr: nextNetSharingPkr,
        netQuintPkr: nextNetQuintPkr,
        netQuadPkr: nextNetQuadPkr,
        netTriplePkr: nextNetTriplePkr,
        netDoublePkr: nextNetDoublePkr,
        sharingPricePkr: hasAnyNet
          ? computeVendorRetailPricePkr(
              nextNetSharingPkr,
              umrahMarkupMode,
              umrahMarkupValue
            )
          : pkg.sharingPricePkr,
        quintPricePkr: hasAnyNet
          ? computeVendorRetailPricePkr(
              nextNetQuintPkr,
              umrahMarkupMode,
              umrahMarkupValue
            )
          : pkg.quintPricePkr,
        quadPricePkr: hasAnyNet
          ? computeVendorRetailPricePkr(
              nextNetQuadPkr,
              umrahMarkupMode,
              umrahMarkupValue
            )
          : pkg.quadPricePkr,
        triplePricePkr: hasAnyNet
          ? computeVendorRetailPricePkr(
              nextNetTriplePkr,
              umrahMarkupMode,
              umrahMarkupValue
            )
          : pkg.triplePricePkr,
        doublePricePkr: hasAnyNet
          ? computeVendorRetailPricePkr(
              nextNetDoublePkr,
              umrahMarkupMode,
              umrahMarkupValue
            )
          : pkg.doublePricePkr,
        // ADM-07: Preserve manual CWB when netChildWithoutBedPkr is null/0
        childWithoutBedPricePkr:
          (pkg.netChildWithoutBedPkr ?? 0) > 0
            ? computeVendorCwbRetailPricePkr(
                pkg.netChildWithoutBedPkr,
                umrahMarkupMode,
                umrahMarkupValue,
                cwbMarkupValue
              )
            : pkg.childWithoutBedPricePkr,
        infantPricePkr:
          (pkg.netInfantPkr ?? 0) > 0
            ? computeVendorInfantRetailPricePkr(
                pkg.netInfantPkr,
                umrahMarkupMode,
                umrahMarkupValue,
                infantMarkupOverride
              )
            : pkg.infantPricePkr,
        multiHotelOptions: updatedMulti,
      })
    }

    const chunkSize = 150
    for (let i = 0; i < pkgUpdates.length; i += chunkSize) {
      const chunk = pkgUpdates.slice(i, i + chunkSize)
      const valuesSql = sql.join(
        chunk.map(
          (u) => sql`(
            ${u.id}::uuid,
            ${u.netSharingPkr}::bigint,
            ${u.netQuintPkr}::bigint,
            ${u.netQuadPkr}::bigint,
            ${u.netTriplePkr}::bigint,
            ${u.netDoublePkr}::bigint,
            ${u.sharingPricePkr}::bigint,
            ${u.quintPricePkr}::bigint,
            ${u.quadPricePkr}::bigint,
            ${u.triplePricePkr}::bigint,
            ${u.doublePricePkr}::bigint,
            ${u.childWithoutBedPricePkr}::bigint,
            ${u.infantPricePkr}::bigint,
            ${umrahMarkupMode}::markup_mode,
            ${umrahMarkupValue}::integer,
            ${JSON.stringify(u.multiHotelOptions)}::jsonb
          )`
        ),
        sql`, `
      )
      await tx.execute(sql`
        UPDATE group_packages AS gp
        SET
          net_sharing_pkr = v.net_sharing_pkr,
          net_quint_pkr = v.net_quint_pkr,
          net_quad_pkr = v.net_quad_pkr,
          net_triple_pkr = v.net_triple_pkr,
          net_double_pkr = v.net_double_pkr,
          sharing_price_pkr = v.sharing_price_pkr,
          quint_price_pkr = v.quint_price_pkr,
          quad_price_pkr = v.quad_price_pkr,
          triple_price_pkr = v.triple_price_pkr,
          double_price_pkr = v.double_price_pkr,
          child_without_bed_price_pkr = v.child_without_bed_price_pkr,
          infant_price_pkr = v.infant_price_pkr,
          markup_mode = v.markup_mode,
          markup_value = v.markup_value,
          has_custom_markup = false,
          multi_hotel_options = v.multi_hotel_options,
          updated_at = ${nowIso}::timestamptz
        FROM (VALUES ${valuesSql}) AS v(
          id, net_sharing_pkr, net_quint_pkr, net_quad_pkr,
          net_triple_pkr, net_double_pkr, sharing_price_pkr,
          quint_price_pkr, quad_price_pkr, triple_price_pkr,
          double_price_pkr, child_without_bed_price_pkr,
          infant_price_pkr, markup_mode, markup_value, multi_hotel_options
        )
        WHERE gp.id = v.id
      `)
    }
    updatedPackagesCount = pkgUpdates.length
  }

  if (recalcTickets) {
    const supplierTickets = await tx
      .select()
      .from(schema.groupTickets)
      .where(eq(schema.groupTickets.supplierId, supplierId))

    const ticketUpdates: Array<{
      id: string
      netAdultPkr: number
      netChildPkr: number | null
      adultPricePkr: number
      childPricePkr: number
      infantPricePkr: number
    }> = []

    for (const t of supplierTickets) {
      if (
        t.lockRetailPrices === true ||
        (t.hasCustomMarkup === true && !overwriteCustomMarkups)
      ) {
        skippedCustomTicketsCount += 1
        continue
      }
      if ((t.netAdultPkr ?? 0) <= 0) {
        continue
      }
      const ticketCommissionDelta =
        t.category === "umrah"
          ? effectiveTicketUmrahDelta
          : effectiveTicketOtherDelta
      const nextNetAdultPkr =
        ticketCommissionDelta !== 0
          ? Math.max(1, Math.round(t.netAdultPkr! - ticketCommissionDelta))
          : t.netAdultPkr!
      const nextNetChildPkr =
        ticketCommissionDelta !== 0 &&
        typeof t.netChildPkr === "number" &&
        Number.isFinite(t.netChildPkr) &&
        t.netChildPkr > 0
          ? Math.max(1, Math.round(t.netChildPkr - ticketCommissionDelta))
          : t.netChildPkr
      ticketUpdates.push({
        id: t.id,
        netAdultPkr: nextNetAdultPkr,
        netChildPkr: nextNetChildPkr,
        adultPricePkr: Math.max(
          1,
          computeVendorRetailPricePkr(
            nextNetAdultPkr,
            ticketMarkupMode,
            ticketMarkupValue
          )
        ),
        childPricePkr: computeVendorRetailPricePkr(
          nextNetChildPkr,
          ticketMarkupMode,
          ticketMarkupValue
        ),
        infantPricePkr:
          (t.netInfantPkr ?? 0) > 0
            ? computeVendorInfantRetailPricePkr(
                t.netInfantPkr,
                ticketMarkupMode,
                ticketMarkupValue,
                infantMarkupOverride
              )
            : t.infantPricePkr,
      })
    }

    const chunkSize = 150
    for (let i = 0; i < ticketUpdates.length; i += chunkSize) {
      const chunk = ticketUpdates.slice(i, i + chunkSize)
      const valuesSql = sql.join(
        chunk.map(
          (t) => sql`(
            ${t.id}::uuid,
            ${t.netAdultPkr}::bigint,
            ${t.netChildPkr}::bigint,
            ${t.adultPricePkr}::bigint,
            ${t.childPricePkr}::bigint,
            ${t.infantPricePkr}::bigint,
            ${ticketMarkupMode}::markup_mode,
            ${ticketMarkupValue}::integer
          )`
        ),
        sql`, `
      )
      await tx.execute(sql`
        UPDATE group_tickets AS gt
        SET
          net_adult_pkr = v.net_adult_pkr,
          net_child_pkr = v.net_child_pkr,
          adult_price_pkr = v.adult_price_pkr,
          child_price_pkr = v.child_price_pkr,
          infant_price_pkr = v.infant_price_pkr,
          markup_mode = v.markup_mode,
          markup_value = v.markup_value,
          has_custom_markup = false,
          updated_at = ${nowIso}::timestamptz
        FROM (VALUES ${valuesSql}) AS v(
          id, net_adult_pkr, net_child_pkr, adult_price_pkr, child_price_pkr, infant_price_pkr, markup_mode, markup_value
        )
        WHERE gt.id = v.id
      `)
    }
    updatedTicketsCount = ticketUpdates.length
  }

  await bumpInventoryRevisionTx(tx)

  return {
    updatedPackagesCount,
    updatedTicketsCount,
    skippedCustomPackagesCount,
    skippedCustomTicketsCount,
  }
}

function clearGlobalFlightMatrixCacheDirect(): void {
  const g = globalThis as {
    __alRamlahFlightMatrixCache?: unknown
    __alRamlahFlightMatrixBuildPromise?: unknown
    __alRamlahSinglePackageCache?: unknown
  }
  g.__alRamlahFlightMatrixCache = undefined
  g.__alRamlahFlightMatrixBuildPromise = undefined
  g.__alRamlahSinglePackageCache = undefined
}

export function sanitizeVendorFreeText(input: string): string {
  return scrubVendorBrandNames(input)
}

function sanitizeGiftedInclusions(
  raw: readonly string[] | undefined
): string[] {
  if (!Array.isArray(raw) || raw.length === 0) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    const cleaned = sanitizeVendorFreeText(item).trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned.slice(0, 160))
    if (out.length >= 20) break
  }
  return out
}

export function scrubLegacySyncedLocationNotes(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const m = SYNCED_VIA_NOTES_RE.exec(trimmed)
  if (m) {
    const road = m[1] ? sanitizeVendorFreeText(m[1]) : ""
    return road || null
  }
  if (/synced\s+via/i.test(trimmed)) {
    const paren = /\(([^)]+)\)/.exec(trimmed)
    const road = paren?.[1] ? sanitizeVendorFreeText(paren[1]) : ""
    return road || null
  }
  const clean = sanitizeVendorFreeText(trimmed)
  return clean || null
}

function buildNeutralIdentityHash(
  supplierId: string,
  vendorExternalRef: string
): string {
  return crypto
    .createHash("sha256")
    .update(`${supplierId}:${vendorExternalRef}`)
    .digest("hex")
}

export function buildNeutralPackageBatchCode(
  supplierId: string,
  vendorExternalRef: string
): string {
  const hash8 = buildNeutralIdentityHash(supplierId, vendorExternalRef)
    .slice(0, 8)
    .toUpperCase()
  return `ART-UF-${hash8}`
}

export function buildNeutralTicketCode(
  supplierId: string,
  vendorExternalRef: string
): string {
  const hash8 = buildNeutralIdentityHash(supplierId, vendorExternalRef)
    .slice(0, 8)
    .toUpperCase()
  return `ART-TK-${hash8}`
}

export function buildNeutralUmrahPackageSlug(
  supplierId: string,
  pkg: Pick<
    AlRamlahVendorSyncPackageV2,
    | "vendorExternalRef"
    | "packageMode"
    | "durationDays"
    | "makkahNights"
    | "madinahNights"
    | "gatewayCode"
    | "airlineIataCode"
    | "outboundFlight"
  >,
  usedSlugs?: Set<string>
): string {
  const digest = buildNeutralIdentityHash(supplierId, pkg.vendorExternalRef)
  const hash6 = digest.slice(0, 6)
  const durationDays = resolveVendorDurationDays(pkg)
  const gatewayInfo = resolveAnyPakistanGatewayCity(pkg.gatewayCode)
  const gatewaySlug =
    gatewayInfo?.slug ?? slugifyVendorSegment(pkg.gatewayCode, 16)
  const flightSlug =
    pkg.packageMode === "land_only"
      ? "land-only"
      : slugifyVendorSegment(
          pkg.outboundFlight?.flightNumber || pkg.airlineIataCode || "flight",
          20
        )
  const depDate =
    pkg.packageMode === "land_only"
      ? "flexible"
      : pkg.outboundFlight?.departureDate || "scheduled"

  const rawBase = `${durationDays}-day-umrah-${gatewaySlug}-${flightSlug}-${depDate}`
  const sanitizedBase = slugifyVendorSegment(
    scrubVendorBrandNames(rawBase),
    108
  )
  let candidate = `${sanitizedBase}-${hash6}`.slice(0, 120)
  if (usedSlugs) {
    if (usedSlugs.has(candidate)) {
      candidate = `${sanitizedBase}-${digest.slice(0, 10)}`.slice(0, 120)
    }
    let counter = 2
    while (usedSlugs.has(candidate) && counter < 20) {
      candidate = `${sanitizedBase}-${hash6}-${counter}`.slice(0, 120)
      counter += 1
    }
    let randGuard = 0
    while (usedSlugs.has(candidate) && randGuard < 20) {
      candidate = `${sanitizedBase.slice(0, 110)}-${crypto
        .randomBytes(4)
        .toString("hex")}`.slice(0, 120)
      randGuard += 1
    }
    usedSlugs.add(candidate)
  }
  return candidate
}

export function buildNeutralTicketSlug(
  supplierId: string,
  ticket: Pick<
    AlRamlahVendorSyncTicketV2,
    | "vendorExternalRef"
    | "originCode"
    | "destinationCode"
    | "outboundFlightNumber"
    | "outboundDate"
  >,
  usedSlugs?: Set<string>
): string {
  const digest = buildNeutralIdentityHash(supplierId, ticket.vendorExternalRef)
  const hash6 = digest.slice(0, 6)
  const routeSlug = buildCorridorRouteSlug(
    ticket.originCode,
    ticket.destinationCode
  )
  const flightSlug = slugifyVendorSegment(ticket.outboundFlightNumber, 20)
  const base = slugifyVendorSegment(
    `${routeSlug}-${flightSlug}-${ticket.outboundDate}`,
    108
  )
  let candidate = `${base}-${hash6}`.slice(0, 136)
  if (usedSlugs) {
    if (usedSlugs.has(candidate)) {
      candidate = `${base}-${digest.slice(0, 10)}`.slice(0, 136)
    }
    let counter = 2
    while (usedSlugs.has(candidate) && counter < 20) {
      candidate = `${base}-${hash6}-${counter}`.slice(0, 136)
      counter += 1
    }
    let randGuard = 0
    while (usedSlugs.has(candidate) && randGuard < 20) {
      candidate = `${base.slice(0, 126)}-${crypto
        .randomBytes(4)
        .toString("hex")}`.slice(0, 136)
      randGuard += 1
    }
    usedSlugs.add(candidate)
  }
  return candidate
}

function buildNeutralPackageTitle(
  pkg: AlRamlahVendorSyncPackageV2,
  resolvedAirlineName: string
): string {
  const durationDays = resolveVendorDurationDays(pkg)
  if (pkg.packageMode === "land_only") {
    return `${durationDays} Days Land-Only Umrah Package (${pkg.makkahNights}N Makkah · ${pkg.madinahNights}N Madinah)`
  }
  const gatewayDef = PAKISTAN_SEED_GATEWAYS[pkg.gatewayCode.toUpperCase()]
  const gatewayInfo = resolveAnyPakistanGatewayCity(pkg.gatewayCode)
  const cityName =
    gatewayInfo?.cityName ?? gatewayDef?.cityName ?? pkg.gatewayCode
  const flightNo = pkg.outboundFlight?.flightNumber?.trim()
  const carrierPart = flightNo
    ? `${resolvedAirlineName} ${flightNo}`
    : resolvedAirlineName
  return `${durationDays} Days Umrah Package from ${cityName} (${carrierPart})`
}

export function normalizeAirlineCodeToIata(
  rawCode: string | null | undefined
): string | null {
  const cleaned = (rawCode ?? "").trim().toUpperCase()
  if (!cleaned) return null
  const mapped = ICAO_TO_IATA_AIRLINE_MAP[cleaned]
  if (mapped) return mapped
  return /^[A-Z0-9]{2,3}$/.test(cleaned) ? cleaned : null
}

function extractIataFromFlightNumber(
  flightNumber: string | null | undefined
): string | null {
  if (!flightNumber) return null
  const match = /^([A-Z0-9]{2,3})[-\s]?\d+/i.exec(flightNumber.trim())
  return match?.[1] ? normalizeAirlineCodeToIata(match[1]) : null
}

export function resolveCleanAirlineIdentity(
  iataCode: string | null | undefined,
  airlineName: string,
  flightNumber?: string | null
): { iataCode: string | null; name: string } {
  const normalizedExplicit = normalizeAirlineCodeToIata(iataCode)
  const inferredIata =
    normalizedExplicit ?? extractIataFromFlightNumber(flightNumber)

  const known = inferredIata
    ? KNOWN_AIRLINES_DIRECTORY[inferredIata]
    : undefined
  const cleanRawName = sanitizeVendorFreeText(airlineName)
  const resolvedName =
    known?.name ??
    (cleanRawName && !/land\s*only/i.test(cleanRawName)
      ? cleanRawName
      : "Group Carrier")

  return {
    iataCode: inferredIata,
    name: resolvedName,
  }
}

export function extractNormalizedAirlineNameTokens(rawName: string): string[] {
  const full = rawName.trim().replace(/\s+/g, " ").toLowerCase()
  if (!full) return []

  const tokens = new Set<string>([full])
  const stripped = full
    .replace(/\s*\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (stripped) {
    tokens.add(stripped)
  }

  const parenRe = /\(([^)]+)\)/g
  let match = parenRe.exec(full)
  while (match !== null) {
    const inner = (match[1] ?? "").trim().replace(/\s+/g, " ")
    if (inner) {
      tokens.add(inner)
    }
    match = parenRe.exec(full)
  }

  return Array.from(tokens)
}

export function resolveAirlineId(
  airlineByCode: ReadonlyMap<string, typeof schema.airlines.$inferSelect>,
  airlineByNameLower: ReadonlyMap<string, typeof schema.airlines.$inferSelect>,
  iataCode: string | null | undefined,
  airlineName: string,
  flightNumber?: string | null
): string | null {
  const resolved = resolveCleanAirlineIdentity(
    iataCode,
    airlineName,
    flightNumber
  )
  const byCode = resolved.iataCode
    ? airlineByCode.get(resolved.iataCode)
    : undefined
  if (byCode) return byCode.id

  const queryTokens = new Set<string>()
  for (const t of extractNormalizedAirlineNameTokens(resolved.name)) {
    queryTokens.add(t)
  }
  const cleanRaw = sanitizeVendorFreeText(airlineName)
  if (cleanRaw) {
    for (const t of extractNormalizedAirlineNameTokens(cleanRaw)) {
      queryTokens.add(t)
    }
  }

  for (const token of queryTokens) {
    const directHit = airlineByNameLower.get(token)
    if (directHit) return directHit.id
  }

  for (const token of queryTokens) {
    const maybeCode = normalizeAirlineCodeToIata(token)
    if (maybeCode) {
      const codeHit = airlineByCode.get(maybeCode)
      if (codeHit) return codeHit.id
    }
  }

  for (const [storedKey, airlineRow] of airlineByNameLower.entries()) {
    const storedTokens = new Set<string>(
      extractNormalizedAirlineNameTokens(storedKey)
    )
    if (airlineRow.name) {
      for (const t of extractNormalizedAirlineNameTokens(airlineRow.name)) {
        storedTokens.add(t)
      }
    }
    for (const token of queryTokens) {
      if (storedTokens.has(token)) {
        return airlineRow.id
      }
    }
  }

  return null
}

async function ensureSupplierForVendorTx(
  tx: TransactionClient,
  meta: VendorAdapterMetadata
): Promise<typeof schema.suppliers.$inferSelect> {
  const selectSupplier = async () => {
    const [row] = await tx
      .select()
      .from(schema.suppliers)
      .where(
        or(
          eq(schema.suppliers.vendorAdapter, meta.adapter),
          eq(schema.suppliers.slug, meta.slug)
        )
      )
      .limit(1)
    return row
  }

  const existing = await selectSupplier()
  if (existing) {
    return existing
  }

  const registryEntry =
    findVendorRegistryEntry(meta.adapter) ??
    findVendorRegistryEntry(meta.vendor)
  const defaultAutoPubPkg = registryEntry?.defaultAutoPublishPackages ?? true
  const defaultAutoPubTkt = registryEntry?.defaultAutoPublishTickets ?? true

  const valuesQuery = tx.insert(schema.suppliers).values({
    name: registryEntry?.name ?? meta.name,
    slug: registryEntry?.slug ?? meta.slug,
    codePrefix: registryEntry?.codePrefix ?? meta.codePrefix,
    vendorAdapter: registryEntry?.adapter ?? meta.adapter,
    supplierTier: registryEntry?.supplierTier ?? "direct",
    priorityRank: registryEntry?.priorityRank ?? 100,
    defaultPriceBasis: registryEntry?.defaultPriceBasis ?? "b2b_net",
    supportsCommissionDeduction:
      registryEntry?.supportsCommissionDeduction ?? false,
    seatFulfillmentMode:
      registryEntry?.seatFulfillmentMode ?? "held_allotment",
    bankSettlementReady: registryEntry?.bankSettlementReady ?? true,
    holdPolicySummary: registryEntry?.holdPolicySummary ?? null,
    requiresPortal2fa: registryEntry?.requiresPortal2fa ?? false,
    autoPublishPackages: defaultAutoPubPkg,
    autoPublishTickets: defaultAutoPubTkt,
    autoPublishNewItems: defaultAutoPubPkg && defaultAutoPubTkt,
    infantMarkupMode: "fixed_pkr",
    infantMarkupValue: 0,
    cwbMarkupValue: null,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue:
      registryEntry?.defaultUmrahMarkupPkr ?? meta.defaultUmrahMarkupPkr,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue:
      registryEntry?.defaultTicketMarkupPkr ?? meta.defaultTicketMarkupPkr,
    commissionDeductionPkr:
      registryEntry?.defaultCommissionDeductionPkr ??
      meta.defaultUpskyDeductionPkr,
    ticketUmrahCommissionDeductionPkr:
      registryEntry?.defaultTicketUmrahCommissionDeductionPkr ??
      meta.defaultTicketUmrahCommissionDeductionPkr,
    ticketOtherCommissionDeductionPkr:
      registryEntry?.defaultTicketOtherCommissionDeductionPkr ??
      meta.defaultTicketOtherCommissionDeductionPkr,
    autoUpdatePublishedOnSync: true,
    isActive: true,
  })

  if (
    typeof (valuesQuery as { onConflictDoNothing?: unknown })
      .onConflictDoNothing === "function"
  ) {
    const [created] = await valuesQuery.onConflictDoNothing().returning()
    if (created) return created
    const afterConflict = await selectSupplier()
    if (afterConflict) return afterConflict
  } else {
    const [created] = await valuesQuery.returning()
    if (created) return created
  }

  throw new Error(`Failed to provision supplier record for ${meta.slug}.`)
}

export interface ComputeSyncedTotalSeatsParams {
  existingTotalSeats?: number | null
  bookedSeats?: number | null
  previousVendorReportedSeats?: number | null
  nextVendorSeatsAvailable: number
}

export interface SyncedSeatCapacityResult {
  totalSeats: number
  vendorReportedSeats: number
  soldOutByVendor: boolean
}

/**
 * Pure upstream seat capacity helper (`Spec 0046`, `E-003`):
 * Treats `nextVendorSeatsAvailable` as the vendor's current remaining seat allotment
 * and derives `totalSeats = max(1, booked + vendorSeats)` without double-subtracting
 * local bookings or creating a `+1` phantom seat on `>0 -> 0 -> >0` transitions.
 */
export function computeSyncedTotalSeats(
  params: ComputeSyncedTotalSeatsParams
): SyncedSeatCapacityResult {
  const vendorSeats = Math.max(
    0,
    Math.floor(Number(params.nextVendorSeatsAvailable ?? 0))
  )
  const booked = Math.max(0, Math.floor(Number(params.bookedSeats ?? 0)))

  if (vendorSeats === 0) {
    return {
      totalSeats: Math.max(1, booked),
      vendorReportedSeats: 0,
      soldOutByVendor: true,
    }
  }

  if (
    params.existingTotalSeats === null ||
    params.existingTotalSeats === undefined ||
    params.previousVendorReportedSeats === null ||
    params.previousVendorReportedSeats === undefined ||
    params.previousVendorReportedSeats === 0
  ) {
    return {
      totalSeats: Math.max(1, booked + vendorSeats),
      vendorReportedSeats: vendorSeats,
      soldOutByVendor: false,
    }
  }

  const existingTotal = Math.max(
    1,
    Math.floor(Number(params.existingTotalSeats))
  )
  const prevVendor = Math.max(
    0,
    Math.floor(Number(params.previousVendorReportedSeats))
  )

  if (vendorSeats === prevVendor) {
    const totalSeats = Math.max(1, booked, existingTotal)
    return {
      totalSeats,
      vendorReportedSeats: vendorSeats,
      soldOutByVendor: totalSeats <= booked,
    }
  }

  return {
    totalSeats: Math.max(1, booked + vendorSeats),
    vendorReportedSeats: vendorSeats,
    soldOutByVendor: false,
  }
}

export function computeSyncedInventoryStatus(params: {
  seatCapacity: SyncedSeatCapacityResult
  bookedSeats: number
  currentStatus?: string | null
  closedReason?: InventoryClosedReason | null
  departureDateIso?: string | null
  todayPktIso?: string | null
  forceClosed?: boolean
}): "open" | "filling_fast" | "sold_out" | "closed" {
  const safeBooked = Math.max(0, Math.floor(Number(params.bookedSeats ?? 0)))
  if (params.forceClosed) {
    return "closed"
  }
  if (
    params.currentStatus === "closed" &&
    params.closedReason !== "vendor_missing"
  ) {
    return "closed"
  }
  if (
    params.departureDateIso &&
    params.todayPktIso &&
    params.departureDateIso < params.todayPktIso
  ) {
    return params.seatCapacity.soldOutByVendor && safeBooked > 0
      ? "sold_out"
      : "closed"
  }
  if (params.seatCapacity.soldOutByVendor) {
    return "sold_out"
  }
  return computeInventorySeatStatus({
    totalSeats: params.seatCapacity.totalSeats,
    bookedSeats: safeBooked,
    currentStatus:
      params.closedReason === "vendor_missing" ? "open" : params.currentStatus,
    preserveClosed: params.closedReason !== "vendor_missing",
  })
}

interface ExistingSyncMeta {
  id: string
  itemKind?: "umrah_package" | "group_ticket"
  vendorExternalRef: string
  flightGroupKey?: string | null
  upstreamSource?: string | null
  payloadJson?: Record<string, unknown> | null
  status: VendorSyncStatus
  publishedPackageId: string | null
  publishedDepartureId: string | null
  publishedTicketId: string | null
}

interface PackageOptionRateSource {
  optionRef: string
  makkahHotel: AlRamlahVendorSyncHotelV2
  madinahHotel: AlRamlahVendorSyncHotelV2 | null
  trueNetPkr: AlRamlahVendorSyncPackageV2["trueNetPkr"]
}

type VendorSyncItemInsertRow = typeof schema.vendorSyncItems.$inferInsert

function lowestPositiveTrueNet(
  net: AlRamlahVendorSyncPackageV2["trueNetPkr"]
): number {
  const candidates = [
    net.sharing,
    net.quint,
    net.quad,
    net.triple,
    net.double,
  ].filter(
    (n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0
  )
  return candidates.length > 0
    ? Math.min(...candidates)
    : Number.MAX_SAFE_INTEGER
}

function pickCheapestPositiveOptionForPackage(
  pkg: AlRamlahVendorSyncPackageV2
): PackageOptionRateSource {
  const candidates: PackageOptionRateSource[] = [
    {
      optionRef: pkg.vendorExternalRef,
      makkahHotel: pkg.makkahHotel,
      madinahHotel: pkg.madinahHotel,
      trueNetPkr: pkg.trueNetPkr,
    },
    ...(pkg.hotelOptions ?? []).map((opt) => ({
      optionRef: opt.optionRef,
      makkahHotel: opt.makkahHotel,
      madinahHotel: opt.madinahHotel,
      trueNetPkr: opt.trueNetPkr,
    })),
  ]

  let best = candidates[0]!
  let bestScore = lowestPositiveTrueNet(best.trueNetPkr)
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i]!
    const score = lowestPositiveTrueNet(candidate.trueNetPkr)
    if (score < bestScore) {
      best = candidate
      bestScore = score
    }
  }
  return best
}

async function seedMissingCitiesAndAirlinesTx(
  tx: TransactionClient,
  packages: readonly AlRamlahVendorSyncPackageV2[],
  tickets: readonly AlRamlahVendorSyncTicketV2[],
  existingCityMap: Map<string, typeof schema.departureCities.$inferSelect>,
  existingAirlineByCode: Map<string, typeof schema.airlines.$inferSelect>,
  existingAirlineByName: Map<string, typeof schema.airlines.$inferSelect>
): Promise<{ seededCities: number; seededAirlines: number }> {
  const now = new Date()
  const citiesToInsert: Array<typeof schema.departureCities.$inferInsert> = []
  const seenNewCities = new Set<string>()

  const considerGatewayCode = (rawCode: string | null | undefined): void => {
    const code = (rawCode ?? "").trim().toUpperCase()
    if (!code || existingCityMap.has(code) || seenNewCities.has(code)) return
    const def = PAKISTAN_SEED_GATEWAYS[code]
    if (!def) return
    seenNewCities.add(code)
    citiesToInsert.push({
      id: crypto.randomUUID(),
      cityName: def.cityName,
      airportCode: def.airportCode,
      airportName: def.airportName,
      isActive: true,
      sortOrder: def.sortOrder,
      createdAt: now,
      updatedAt: now,
    })
  }

  for (const pkg of packages) {
    if (pkg.packageMode === "with_flight") {
      considerGatewayCode(pkg.gatewayCode)
    }
  }
  for (const tkt of tickets) {
    considerGatewayCode(tkt.originCode)
  }

  if (citiesToInsert.length > 0) {
    for (const batch of chunkArray(citiesToInsert, BULK_INSERT_CHUNK_SIZE)) {
      await tx
        .insert(schema.departureCities)
        .values(batch)
        .onConflictDoUpdate({
          target: schema.departureCities.airportCode,
          set: { updatedAt: now },
        })
    }
    const refreshedCities = await tx.select().from(schema.departureCities)
    for (const c of refreshedCities) {
      existingCityMap.set(c.airportCode.trim().toUpperCase(), c)
    }
  }

  const airlinesToInsert: Array<typeof schema.airlines.$inferInsert> = []
  const seenNewAirlines = new Set<string>()

  const considerAirline = (
    iataRaw: string | null | undefined,
    nameRaw: string,
    flightNo?: string | null
  ): void => {
    const resolved = resolveCleanAirlineIdentity(iataRaw, nameRaw, flightNo)
    if (!resolved.iataCode) return
    if (
      existingAirlineByCode.has(resolved.iataCode) ||
      seenNewAirlines.has(resolved.iataCode)
    ) {
      return
    }
    seenNewAirlines.add(resolved.iataCode)
    const dirDef = KNOWN_AIRLINES_DIRECTORY[resolved.iataCode]
    airlinesToInsert.push({
      id: crypto.randomUUID(),
      name: dirDef?.name ?? resolved.name,
      iataCode: resolved.iataCode,
      logoUrl: null,
      isDirectAvailable: dirDef?.isDirectAvailable ?? true,
      isConnectingAvailable: dirDef?.isConnectingAvailable ?? true,
      isActive: true,
      sortOrder: dirDef?.sortOrder ?? 50,
      createdAt: now,
      updatedAt: now,
    })
  }

  for (const pkg of packages) {
    if (pkg.packageMode === "with_flight") {
      considerAirline(
        pkg.airlineIataCode,
        pkg.airlineName,
        pkg.outboundFlight?.flightNumber
      )
    }
  }
  for (const tkt of tickets) {
    considerAirline(
      tkt.airlineIataCode,
      tkt.airlineName,
      tkt.outboundFlightNumber
    )
  }

  if (airlinesToInsert.length > 0) {
    for (const batch of chunkArray(airlinesToInsert, BULK_INSERT_CHUNK_SIZE)) {
      await tx
        .insert(schema.airlines)
        .values(batch)
        .onConflictDoUpdate({
          target: schema.airlines.iataCode,
          set: { updatedAt: now },
        })
    }
    const refreshedAirlines = await tx.select().from(schema.airlines)
    for (const a of refreshedAirlines) {
      existingAirlineByCode.set(a.iataCode.trim().toUpperCase(), a)
      existingAirlineByName.set(a.name.trim().toLowerCase(), a)
    }
  }

  return {
    seededCities: citiesToInsert.length,
    seededAirlines: airlinesToInsert.length,
  }
}

async function bulkUpsertVendorSyncItemsTx(
  tx: TransactionClient,
  rows: readonly VendorSyncItemInsertRow[]
): Promise<void> {
  if (rows.length === 0) return

  // Deduplicate by (supplierId, vendorExternalRef) so PostgreSQL ON CONFLICT DO UPDATE never sees duplicates in one batch
  const dedupedByKey = new Map<string, VendorSyncItemInsertRow>()
  for (const row of rows) {
    dedupedByKey.set(`${row.supplierId}::${row.vendorExternalRef}`, row)
  }

  for (const batch of chunkArray(
    Array.from(dedupedByKey.values()),
    VENDOR_SYNC_UPSERT_CHUNK_SIZE
  )) {
    await tx
      .insert(schema.vendorSyncItems)
      .values(batch)
      .onConflictDoUpdate({
        target: [
          schema.vendorSyncItems.supplierId,
          schema.vendorSyncItems.vendorExternalRef,
        ],
        set: {
          itemKind: sql`excluded.item_kind`,
          flightGroupKey: sql`excluded.flight_group_key`,
          upstreamSource: sql`excluded.upstream_source`,
          payloadJson: sql`excluded.payload_json`,
          status: sql`excluded.status`,
          publishedPackageId: sql`excluded.published_package_id`,
          publishedDepartureId: sql`excluded.published_departure_id`,
          publishedTicketId: sql`excluded.published_ticket_id`,
          lastSyncedAt: sql`excluded.last_synced_at`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
  }
}

export function coerceVendorDistanceMeters(
  rawMeters: number | null | undefined,
  extractedFallback?: number | null
): number | null {
  if (
    typeof rawMeters === "number" &&
    Number.isFinite(rawMeters) &&
    rawMeters >= 50 &&
    rawMeters <= 50_000
  ) {
    return Math.round(rawMeters)
  }
  if (
    typeof extractedFallback === "number" &&
    Number.isFinite(extractedFallback) &&
    extractedFallback >= 50 &&
    extractedFallback <= 50_000
  ) {
    return Math.round(extractedFallback)
  }
  return null
}

export function parseBaggageWeightKg(
  explicitKg: number | null | undefined,
  rawLabel: string | null | undefined
): number | null {
  if (
    typeof explicitKg === "number" &&
    Number.isFinite(explicitKg) &&
    explicitKg >= 0 &&
    explicitKg <= 200
  ) {
    return Math.round(explicitKg)
  }
  if (typeof rawLabel !== "string") return null
  const match = /\b(\d{1,3})\s*k(?:g|ilo)s?\b/i.exec(rawLabel)
  if (!match?.[1]) return null
  const parsed = Number.parseInt(match[1], 10)
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 200
    ? parsed
    : null
}

export type PackageMealPlanType =
  | "room_only"
  | "breakfast"
  | "half_board"
  | "full_board"

export const DEFAULT_ROOM_OCCUPANCY_RULES: RoomOccupancyRules = {
  doubleMultiple: 1,
  tripleMultiple: 1,
  quadMultiple: 1,
  quintMultiple: 1,
}

export function buildPersistedStayLegs(
  rawStays: AlRamlahVendorSyncPackageV2["stays"]
): StayLeg[] {
  if (!Array.isArray(rawStays) || rawStays.length === 0) return []
  const mapped: StayLeg[] = []
  for (const raw of rawStays) {
    const leg = mapSyncStayLegToStayLeg(raw)
    if (leg) {
      mapped.push({
        ...leg,
        name: sanitizeVendorFreeText(leg.name) || leg.name,
        distanceMeters: coerceVendorDistanceMeters(leg.distanceMeters),
      })
    }
  }
  return mapped
}

export function buildPersistedRoomOccupancyRules(
  rawRules: AlRamlahVendorSyncPackageV2["roomOccupancyRules"]
): RoomOccupancyRules {
  if (!rawRules) {
    return { ...DEFAULT_ROOM_OCCUPANCY_RULES }
  }
  return {
    doubleMultiple: rawRules.doubleMultiple,
    tripleMultiple: rawRules.tripleMultiple,
    quadMultiple: rawRules.quadMultiple,
    quintMultiple: rawRules.quintMultiple,
  }
}

export function buildPersistedFlightSegmentsJson(
  outboundSegments: unknown,
  returnSegments: unknown
): FlightSegmentsJson | null {
  const hasOut = Array.isArray(outboundSegments) && outboundSegments.length > 0
  const hasRet = Array.isArray(returnSegments) && returnSegments.length > 0
  if (!hasOut && !hasRet) return null
  const parsed = parseFlightSegmentsJsonb({
    outbound: hasOut ? outboundSegments : [],
    return: hasRet ? returnSegments : [],
  })
  if (!parsed) return null
  return parsed.outbound.length > 0 || parsed.return.length > 0 ? parsed : null
}

export function normalizeStopsCount(
  rawStops: number | null | undefined,
  isDirect?: boolean | null
): number {
  if (typeof rawStops === "number" && Number.isFinite(rawStops)) {
    return Math.min(3, Math.max(0, Math.floor(rawStops)))
  }
  return isDirect === false ? 1 : 0
}

export function normalizeViaAirportCode(
  rawVia: string | null | undefined,
  stopsCount: number
): string | null {
  if (stopsCount <= 0) return null
  if (typeof rawVia !== "string") return null
  const upper = rawVia.trim().toUpperCase()
  return /^[A-Z]{3}$/.test(upper) ? upper : null
}

export function normalizeHotelMealPlanValue(
  raw: string | null | undefined
): PackageMealPlanType {
  if (typeof raw !== "string") return "room_only"
  const normalized = sanitizeVendorFreeText(raw).trim().toLowerCase()
  if (!normalized) return "room_only"
  if (
    normalized === "full_board" ||
    normalized === "fb" ||
    normalized.includes("full board") ||
    normalized.includes("fullboard") ||
    normalized.includes("all meal")
  ) {
    return "full_board"
  }
  if (
    normalized === "half_board" ||
    normalized === "hb" ||
    normalized.includes("half board") ||
    normalized.includes("halfboard")
  ) {
    return "half_board"
  }
  if (
    normalized === "breakfast" ||
    normalized === "bb" ||
    normalized === "b&b" ||
    normalized.includes("breakfast")
  ) {
    return "breakfast"
  }
  return "room_only"
}

export function normalizeCatalogMealPlanLabel(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const cleaned = sanitizeVendorFreeText(raw).trim()
  return cleaned ? cleaned.slice(0, 32) : null
}

export function normalizePackageVisibilityMode(
  isStandby: boolean
): "live" | "backup_standby" {
  return isStandby ? "backup_standby" : "live"
}

interface PackageBulkUpdatePayload {
  id: string
  title: string
  slug: string
  tier: PackageTier
  packageMode: "with_flight" | "land_only"
  durationDays: number
  makkahNights: number
  madinahNights: number
  airlineId: string | null
  makkahHotelId: string | null
  madinahHotelId: string | null
  makkahHotelNameSnapshot: string | null
  makkahDistanceMeters: number | null
  makkahStars: number | null
  makkahIsShuttle: boolean
  makkahOrSimilar: boolean
  madinahHotelNameSnapshot: string | null
  madinahDistanceMeters: number | null
  madinahStars: number | null
  madinahIsShuttle: boolean
  madinahOrSimilar: boolean
  stayLegsJson: StayLeg[]
  inFlightMealIncluded: boolean | null
  hotelMealPlan: PackageMealPlanType
  roomOccupancyRulesJson: RoomOccupancyRules
  visibilityMode: "live" | "backup_standby"
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  upstreamSource: string | null
  priceBasis: VendorPriceBasis
  giftedInclusions?: string[]
  highlights: string[]
  isActive: boolean
}

interface DepartureBulkUpdatePayload {
  id: string
  batchCode: string
  departureCityId: string
  arrivalAirportCode: string
  canonicalFlightKey: string | null
  departureDate: string
  returnDate: string
  totalSeats: number
  vendorReportedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  closedReason: InventoryClosedReason | null
  outboundFlightNumber: string | null
  outboundTime: string | null
  outboundArrivalTime: string | null
  outboundArrivesNextDay: boolean
  returnFlightNumber: string | null
  returnTime: string | null
  returnArrivalTime: string | null
  returnArrivesNextDay: boolean
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
  outboundBaggageKg: number | null
  returnBaggageKg: number | null
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  segmentsJson: FlightSegmentsJson | null
  seatsPlus: boolean
}

interface TicketBulkUpdatePayload {
  id: string
  slug: string
  ticketCode: string
  canonicalTicketKey: string | null
  category: GroupTicketCategory
  isRoundTrip: boolean
  departureCityId: string | null
  originCode: string
  destinationCode: string
  sector: string
  airlineId: string | null
  airlineNameSnapshot: string
  outboundFlightNumber: string
  outboundDate: string
  outboundTime: string | null
  outboundArrivesNextDay: boolean
  returnFlightNumber: string | null
  returnDate: string | null
  returnTime: string | null
  returnArrivesNextDay: boolean
  baggageAllowance: string | null
  outboundBaggageKg: number | null
  returnBaggageKg: number | null
  mealIncluded: boolean | null
  allowsChildren: boolean
  allowsInfants: boolean
  isDirect: boolean
  stopsCount: number
  viaAirportCode: string | null
  segmentsJson: FlightSegmentsJson | null
  seatsPlus: boolean
  visibilityMode: "live" | "backup_standby"
  totalSeats: number
  vendorReportedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  closedReason: InventoryClosedReason | null
  adultPricePkr: number
  childPricePkr: number
  infantPricePkr: number
  netAdultPkr: number
  netChildPkr: number | null
  netInfantPkr: number | null
  upstreamSource: string | null
  isActive: boolean
}

async function applyAutoPublishPackageUpdatesTx(
  tx: TransactionClient,
  rows: readonly PackageBulkUpdatePayload[],
  now: Date
): Promise<void> {
  if (rows.length === 0) return
  if (rows.length <= 5 || !supportsTxExecute(tx)) {
    for (const r of rows) {
      await tx
        .update(schema.groupPackages)
        .set({
          title: r.title,
          slug: r.slug,
          tier: r.tier,
          packageMode: r.packageMode,
          durationDays: r.durationDays,
          makkahNights: r.makkahNights,
          madinahNights: r.madinahNights,
          airlineId: r.airlineId,
          makkahHotelId: r.makkahHotelId,
          madinahHotelId: r.madinahHotelId,
          makkahHotelNameSnapshot: r.makkahHotelNameSnapshot,
          makkahDistanceMeters: r.makkahDistanceMeters,
          makkahStars: r.makkahStars,
          makkahIsShuttle: r.makkahIsShuttle,
          makkahOrSimilar: r.makkahOrSimilar,
          madinahHotelNameSnapshot: r.madinahHotelNameSnapshot,
          madinahDistanceMeters: r.madinahDistanceMeters,
          madinahStars: r.madinahStars,
          madinahIsShuttle: r.madinahIsShuttle,
          madinahOrSimilar: r.madinahOrSimilar,
          stayLegsJson: r.stayLegsJson,
          inFlightMealIncluded: r.inFlightMealIncluded,
          hotelMealPlan: r.hotelMealPlan,
          roomOccupancyRulesJson: r.roomOccupancyRulesJson,
          visibilityMode: r.visibilityMode,
          includesVisa: r.includesVisa,
          includesTransport: r.includesTransport,
          includesZiyarat: r.includesZiyarat,
          sharingPricePkr: r.sharingPricePkr,
          quintPricePkr: r.quintPricePkr,
          quadPricePkr: r.quadPricePkr,
          triplePricePkr: r.triplePricePkr,
          doublePricePkr: r.doublePricePkr,
          childWithoutBedPricePkr: r.childWithoutBedPricePkr,
          infantPricePkr: r.infantPricePkr,
          netSharingPkr: r.netSharingPkr,
          netQuintPkr: r.netQuintPkr,
          netQuadPkr: r.netQuadPkr,
          netTriplePkr: r.netTriplePkr,
          netDoublePkr: r.netDoublePkr,
          netChildWithoutBedPkr: r.netChildWithoutBedPkr,
          netInfantPkr: r.netInfantPkr,
          upstreamSource: r.upstreamSource,
          priceBasis: r.priceBasis,
          ...(r.giftedInclusions !== undefined
            ? { giftedInclusions: r.giftedInclusions }
            : {}),
          multiHotelOptions: [],
          highlights: r.highlights,
          isActive: r.isActive,
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.groupPackages.id, r.id))
    }
    return
  }

  const nowIso = now.toISOString()
  for (const batch of chunkArray(rows, BULK_UPDATE_CHUNK_SIZE)) {
    const valuesSql = sql.join(
      batch.map(
        (r) => sql`(
          ${r.id}::uuid,
          ${r.title}::text,
          ${r.slug}::text,
          ${r.tier}::package_tier,
          ${r.packageMode}::umrah_package_mode,
          ${r.durationDays}::integer,
          ${r.makkahNights}::integer,
          ${r.madinahNights}::integer,
          ${r.airlineId}::uuid,
          ${r.makkahHotelId}::uuid,
          ${r.madinahHotelId}::uuid,
          ${r.makkahHotelNameSnapshot}::text,
          ${r.makkahDistanceMeters}::integer,
          ${r.makkahStars}::integer,
          ${r.makkahIsShuttle}::boolean,
          ${r.makkahOrSimilar}::boolean,
          ${r.madinahHotelNameSnapshot}::text,
          ${r.madinahDistanceMeters}::integer,
          ${r.madinahStars}::integer,
          ${r.madinahIsShuttle}::boolean,
          ${r.madinahOrSimilar}::boolean,
          ${JSON.stringify(r.stayLegsJson)}::jsonb,
          ${r.inFlightMealIncluded}::boolean,
          ${r.hotelMealPlan}::meal_plan_type,
          ${JSON.stringify(r.roomOccupancyRulesJson)}::jsonb,
          ${r.visibilityMode}::inventory_visibility_mode,
          ${r.includesVisa}::boolean,
          ${r.includesTransport}::boolean,
          ${r.includesZiyarat}::boolean,
          ${r.sharingPricePkr}::bigint,
          ${r.quintPricePkr}::bigint,
          ${r.quadPricePkr}::bigint,
          ${r.triplePricePkr}::bigint,
          ${r.doublePricePkr}::bigint,
          ${r.childWithoutBedPricePkr}::bigint,
          ${r.infantPricePkr}::bigint,
          ${r.netSharingPkr}::bigint,
          ${r.netQuintPkr}::bigint,
          ${r.netQuadPkr}::bigint,
          ${r.netTriplePkr}::bigint,
          ${r.netDoublePkr}::bigint,
          ${r.netChildWithoutBedPkr}::bigint,
          ${r.netInfantPkr}::bigint,
          ${r.upstreamSource}::varchar,
          ${r.priceBasis}::vendor_price_basis,
          ${r.giftedInclusions !== undefined}::boolean,
          ${r.giftedInclusions !== undefined ? JSON.stringify(r.giftedInclusions) : null}::jsonb,
          ${JSON.stringify(r.highlights)}::jsonb,
          ${r.isActive}::boolean
        )`
      ),
      sql`, `
    )

    await executeTxSql(
      tx,
      sql`
        UPDATE group_packages AS gp
        SET
          title = v.title,
          slug = v.slug,
          tier = v.tier,
          package_mode = v.package_mode,
          duration_days = v.duration_days,
          makkah_nights = v.makkah_nights,
          madinah_nights = v.madinah_nights,
          airline_id = v.airline_id,
          makkah_hotel_id = v.makkah_hotel_id,
          madinah_hotel_id = v.madinah_hotel_id,
          makkah_hotel_name_snapshot = v.makkah_hotel_name_snapshot,
          makkah_distance_meters = v.makkah_distance_meters,
          makkah_stars = v.makkah_stars,
          makkah_is_shuttle = v.makkah_is_shuttle,
          makkah_or_similar = v.makkah_or_similar,
          madinah_hotel_name_snapshot = v.madinah_hotel_name_snapshot,
          madinah_distance_meters = v.madinah_distance_meters,
          madinah_stars = v.madinah_stars,
          madinah_is_shuttle = v.madinah_is_shuttle,
          madinah_or_similar = v.madinah_or_similar,
          stay_legs_json = v.stay_legs_json,
          in_flight_meal_included = v.in_flight_meal_included,
          hotel_meal_plan = v.hotel_meal_plan,
          room_occupancy_rules_json = v.room_occupancy_rules_json,
          visibility_mode = v.visibility_mode,
          includes_visa = v.includes_visa,
          includes_transport = v.includes_transport,
          includes_ziyarat = v.includes_ziyarat,
          sharing_price_pkr = v.sharing_price_pkr,
          quint_price_pkr = v.quint_price_pkr,
          quad_price_pkr = v.quad_price_pkr,
          triple_price_pkr = v.triple_price_pkr,
          double_price_pkr = v.double_price_pkr,
          child_without_bed_price_pkr = v.child_without_bed_price_pkr,
          infant_price_pkr = v.infant_price_pkr,
          net_sharing_pkr = v.net_sharing_pkr,
          net_quint_pkr = v.net_quint_pkr,
          net_quad_pkr = v.net_quad_pkr,
          net_triple_pkr = v.net_triple_pkr,
          net_double_pkr = v.net_double_pkr,
          net_child_without_bed_pkr = v.net_child_without_bed_pkr,
          net_infant_pkr = v.net_infant_pkr,
          upstream_source = v.upstream_source,
          price_basis = v.price_basis,
          gifted_inclusions = CASE WHEN v.has_gifted_inclusions THEN v.gifted_inclusions ELSE gp.gifted_inclusions END,
          multi_hotel_options = '[]'::jsonb,
          highlights = v.highlights,
          is_active = v.is_active,
          last_synced_at = ${nowIso}::timestamptz,
          updated_at = ${nowIso}::timestamptz
        FROM (VALUES ${valuesSql}) AS v(
          id, title, slug, tier, package_mode, duration_days, makkah_nights, madinah_nights,
          airline_id, makkah_hotel_id, madinah_hotel_id,
          makkah_hotel_name_snapshot, makkah_distance_meters, makkah_stars, makkah_is_shuttle, makkah_or_similar,
          madinah_hotel_name_snapshot, madinah_distance_meters, madinah_stars, madinah_is_shuttle, madinah_or_similar,
          stay_legs_json, in_flight_meal_included, hotel_meal_plan, room_occupancy_rules_json, visibility_mode,
          includes_visa, includes_transport, includes_ziyarat,
          sharing_price_pkr, quint_price_pkr, quad_price_pkr, triple_price_pkr, double_price_pkr,
          child_without_bed_price_pkr, infant_price_pkr,
          net_sharing_pkr, net_quint_pkr, net_quad_pkr, net_triple_pkr, net_double_pkr,
          net_child_without_bed_pkr, net_infant_pkr, upstream_source, price_basis,
          has_gifted_inclusions, gifted_inclusions, highlights, is_active
        )
        WHERE gp.id = v.id
      `
    )
  }
}

async function applyAutoPublishDepartureUpdatesTx(
  tx: TransactionClient,
  rows: readonly DepartureBulkUpdatePayload[],
  now: Date
): Promise<void> {
  if (rows.length === 0) return
  if (rows.length <= 5 || !supportsTxExecute(tx)) {
    for (const r of rows) {
      await tx
        .update(schema.groupDepartures)
        .set({
          batchCode: r.batchCode,
          departureCityId: r.departureCityId,
          arrivalAirportCode: r.arrivalAirportCode,
          canonicalFlightKey: r.canonicalFlightKey,
          departureDate: r.departureDate,
          returnDate: r.returnDate,
          totalSeats: r.totalSeats,
          vendorReportedSeats: r.vendorReportedSeats,
          status: r.status,
          closedReason: r.closedReason,
          outboundFlightNumber: r.outboundFlightNumber,
          outboundTime: r.outboundTime,
          outboundArrivalTime: r.outboundArrivalTime,
          outboundArrivesNextDay: r.outboundArrivesNextDay,
          returnFlightNumber: r.returnFlightNumber,
          returnTime: r.returnTime,
          returnArrivalTime: r.returnArrivalTime,
          returnArrivesNextDay: r.returnArrivesNextDay,
          flightScheduleSummary: r.flightScheduleSummary,
          routingNote: r.routingNote,
          baggageAllowance: r.baggageAllowance,
          outboundBaggageKg: r.outboundBaggageKg,
          returnBaggageKg: r.returnBaggageKg,
          isDirect: r.isDirect,
          stopsCount: r.stopsCount,
          viaAirportCode: r.viaAirportCode,
          segmentsJson: r.segmentsJson,
          seatsPlus: r.seatsPlus,
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.groupDepartures.id, r.id))
    }
    return
  }

  const nowIso = now.toISOString()
  for (const batch of chunkArray(rows, BULK_UPDATE_CHUNK_SIZE)) {
    const valuesSql = sql.join(
      batch.map(
        (r) => sql`(
          ${r.id}::uuid,
          ${r.batchCode}::varchar,
          ${r.departureCityId}::uuid,
          ${r.arrivalAirportCode}::varchar,
          ${r.canonicalFlightKey}::varchar,
          ${r.departureDate}::date,
          ${r.returnDate}::date,
          ${r.totalSeats}::integer,
          ${r.vendorReportedSeats}::integer,
          ${r.status}::group_departure_status,
          ${r.closedReason}::inventory_closed_reason,
          ${r.outboundFlightNumber}::text,
          ${r.outboundTime}::varchar,
          ${r.outboundArrivalTime}::varchar,
          ${r.outboundArrivesNextDay}::boolean,
          ${r.returnFlightNumber}::text,
          ${r.returnTime}::varchar,
          ${r.returnArrivalTime}::varchar,
          ${r.returnArrivesNextDay}::boolean,
          ${r.flightScheduleSummary}::text,
          ${r.routingNote}::text,
          ${r.baggageAllowance}::text,
          ${r.outboundBaggageKg}::integer,
          ${r.returnBaggageKg}::integer,
          ${r.isDirect}::boolean,
          ${r.stopsCount}::smallint,
          ${r.viaAirportCode}::varchar,
          ${r.segmentsJson !== null ? JSON.stringify(r.segmentsJson) : null}::jsonb,
          ${r.seatsPlus}::boolean
        )`
      ),
      sql`, `
    )

    await executeTxSql(
      tx,
      sql`
        UPDATE group_departures AS gd
        SET
          batch_code = v.batch_code,
          departure_city_id = v.departure_city_id,
          arrival_airport_code = v.arrival_airport_code,
          canonical_flight_key = v.canonical_flight_key,
          departure_date = v.departure_date,
          return_date = v.return_date,
          total_seats = v.total_seats,
          vendor_reported_seats = v.vendor_reported_seats,
          status = v.status,
          closed_reason = v.closed_reason,
          outbound_flight_number = v.outbound_flight_number,
          outbound_time = v.outbound_time,
          outbound_arrival_time = v.outbound_arrival_time,
          outbound_arrives_next_day = v.outbound_arrives_next_day,
          return_flight_number = v.return_flight_number,
          return_time = v.return_time,
          return_arrival_time = v.return_arrival_time,
          return_arrives_next_day = v.return_arrives_next_day,
          flight_schedule_summary = v.flight_schedule_summary,
          routing_note = v.routing_note,
          baggage_allowance = v.baggage_allowance,
          outbound_baggage_kg = v.outbound_baggage_kg,
          return_baggage_kg = v.return_baggage_kg,
          is_direct = v.is_direct,
          stops_count = v.stops_count,
          via_airport_code = v.via_airport_code,
          segments_json = v.segments_json,
          seats_plus = v.seats_plus,
          last_synced_at = ${nowIso}::timestamptz,
          updated_at = ${nowIso}::timestamptz
        FROM (VALUES ${valuesSql}) AS v(
          id, batch_code, departure_city_id, arrival_airport_code, canonical_flight_key,
          departure_date, return_date,
          total_seats, vendor_reported_seats, status, closed_reason,
          outbound_flight_number, outbound_time, outbound_arrival_time, outbound_arrives_next_day,
          return_flight_number, return_time, return_arrival_time, return_arrives_next_day,
          flight_schedule_summary, routing_note, baggage_allowance,
          outbound_baggage_kg, return_baggage_kg,
          is_direct, stops_count, via_airport_code, segments_json, seats_plus
        )
        WHERE gd.id = v.id
      `
    )
  }
}

async function applyAutoPublishTicketUpdatesTx(
  tx: TransactionClient,
  rows: readonly TicketBulkUpdatePayload[],
  now: Date
): Promise<void> {
  if (rows.length === 0) return
  if (rows.length <= 5 || !supportsTxExecute(tx)) {
    for (const r of rows) {
      await tx
        .update(schema.groupTickets)
        .set({
          slug: r.slug,
          ticketCode: r.ticketCode,
          canonicalTicketKey: r.canonicalTicketKey,
          category: r.category,
          isRoundTrip: r.isRoundTrip,
          departureCityId: r.departureCityId,
          originCode: r.originCode,
          destinationCode: r.destinationCode,
          sector: r.sector,
          airlineId: r.airlineId,
          airlineNameSnapshot: r.airlineNameSnapshot,
          outboundFlightNumber: r.outboundFlightNumber,
          outboundDate: r.outboundDate,
          outboundTime: r.outboundTime,
          outboundArrivesNextDay: r.outboundArrivesNextDay,
          returnFlightNumber: r.returnFlightNumber,
          returnDate: r.returnDate,
          returnTime: r.returnTime,
          returnArrivesNextDay: r.returnArrivesNextDay,
          baggageAllowance: r.baggageAllowance,
          outboundBaggageKg: r.outboundBaggageKg,
          returnBaggageKg: r.returnBaggageKg,
          mealIncluded: r.mealIncluded,
          allowsChildren: r.allowsChildren,
          allowsInfants: r.allowsInfants,
          isDirect: r.isDirect,
          stopsCount: r.stopsCount,
          viaAirportCode: r.viaAirportCode,
          segmentsJson: r.segmentsJson,
          seatsPlus: r.seatsPlus,
          visibilityMode: r.visibilityMode,
          totalSeats: r.totalSeats,
          vendorReportedSeats: r.vendorReportedSeats,
          status: r.status,
          closedReason: r.closedReason,
          adultPricePkr: r.adultPricePkr,
          childPricePkr: r.childPricePkr,
          infantPricePkr: r.infantPricePkr,
          netAdultPkr: r.netAdultPkr,
          netChildPkr: r.netChildPkr,
          netInfantPkr: r.netInfantPkr,
          upstreamSource: r.upstreamSource,
          isActive: r.isActive,
          lastSyncedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.groupTickets.id, r.id))
    }
    return
  }

  const nowIso = now.toISOString()
  for (const batch of chunkArray(rows, BULK_UPDATE_CHUNK_SIZE)) {
    const valuesSql = sql.join(
      batch.map(
        (r) => sql`(
          ${r.id}::uuid,
          ${r.slug}::text,
          ${r.ticketCode}::varchar,
          ${r.canonicalTicketKey}::varchar,
          ${r.category}::group_ticket_category,
          ${r.isRoundTrip}::boolean,
          ${r.departureCityId}::uuid,
          ${r.originCode}::varchar,
          ${r.destinationCode}::varchar,
          ${r.sector}::varchar,
          ${r.airlineId}::uuid,
          ${r.airlineNameSnapshot}::text,
          ${r.outboundFlightNumber}::varchar,
          ${r.outboundDate}::date,
          ${r.outboundTime}::varchar,
          ${r.outboundArrivesNextDay}::boolean,
          ${r.returnFlightNumber}::varchar,
          ${r.returnDate}::date,
          ${r.returnTime}::varchar,
          ${r.returnArrivesNextDay}::boolean,
          ${r.baggageAllowance}::text,
          ${r.outboundBaggageKg}::integer,
          ${r.returnBaggageKg}::integer,
          ${r.mealIncluded}::boolean,
          ${r.allowsChildren}::boolean,
          ${r.allowsInfants}::boolean,
          ${r.isDirect}::boolean,
          ${r.stopsCount}::smallint,
          ${r.viaAirportCode}::varchar,
          ${r.segmentsJson !== null ? JSON.stringify(r.segmentsJson) : null}::jsonb,
          ${r.seatsPlus}::boolean,
          ${r.visibilityMode}::inventory_visibility_mode,
          ${r.totalSeats}::integer,
          ${r.vendorReportedSeats}::integer,
          ${r.status}::group_departure_status,
          ${r.closedReason}::inventory_closed_reason,
          ${r.adultPricePkr}::bigint,
          ${r.childPricePkr}::bigint,
          ${r.infantPricePkr}::bigint,
          ${r.netAdultPkr}::bigint,
          ${r.netChildPkr}::bigint,
          ${r.netInfantPkr}::bigint,
          ${r.upstreamSource}::varchar,
          ${r.isActive}::boolean
        )`
      ),
      sql`, `
    )

    await executeTxSql(
      tx,
      sql`
        UPDATE group_tickets AS gt
        SET
          slug = v.slug,
          ticket_code = v.ticket_code,
          canonical_ticket_key = v.canonical_ticket_key,
          category = v.category,
          is_round_trip = v.is_round_trip,
          departure_city_id = v.departure_city_id,
          origin_code = v.origin_code,
          destination_code = v.destination_code,
          sector = v.sector,
          airline_id = v.airline_id,
          airline_name_snapshot = v.airline_name_snapshot,
          outbound_flight_number = v.outbound_flight_number,
          outbound_date = v.outbound_date,
          outbound_time = v.outbound_time,
          outbound_arrives_next_day = v.outbound_arrives_next_day,
          return_flight_number = v.return_flight_number,
          return_date = v.return_date,
          return_time = v.return_time,
          return_arrives_next_day = v.return_arrives_next_day,
          baggage_allowance = v.baggage_allowance,
          outbound_baggage_kg = v.outbound_baggage_kg,
          return_baggage_kg = v.return_baggage_kg,
          meal_included = v.meal_included,
          allows_children = v.allows_children,
          allows_infants = v.allows_infants,
          is_direct = v.is_direct,
          stops_count = v.stops_count,
          via_airport_code = v.via_airport_code,
          segments_json = v.segments_json,
          seats_plus = v.seats_plus,
          visibility_mode = v.visibility_mode,
          total_seats = v.total_seats,
          vendor_reported_seats = v.vendor_reported_seats,
          status = v.status,
          closed_reason = v.closed_reason,
          adult_price_pkr = v.adult_price_pkr,
          child_price_pkr = v.child_price_pkr,
          infant_price_pkr = v.infant_price_pkr,
          net_adult_pkr = v.net_adult_pkr,
          net_child_pkr = v.net_child_pkr,
          net_infant_pkr = v.net_infant_pkr,
          upstream_source = v.upstream_source,
          is_active = v.is_active,
          last_synced_at = ${nowIso}::timestamptz,
          updated_at = ${nowIso}::timestamptz
        FROM (VALUES ${valuesSql}) AS v(
          id, slug, ticket_code, canonical_ticket_key, category, is_round_trip, departure_city_id,
          origin_code, destination_code, sector, airline_id, airline_name_snapshot,
          outbound_flight_number, outbound_date, outbound_time, outbound_arrives_next_day,
          return_flight_number, return_date, return_time, return_arrives_next_day,
          baggage_allowance, outbound_baggage_kg, return_baggage_kg,
          meal_included, allows_children, allows_infants,
          is_direct, stops_count, via_airport_code, segments_json, seats_plus, visibility_mode,
          total_seats, vendor_reported_seats,
          status, closed_reason,
          adult_price_pkr, child_price_pkr, infant_price_pkr,
          net_adult_pkr, net_child_pkr, net_infant_pkr, upstream_source, is_active
        )
        WHERE gt.id = v.id
      `
    )
  }
}

async function autoUpdateDepartureFromPrefetchTx(
  tx: TransactionClient,
  depsByPackageId: ReadonlyMap<
    string,
    Array<typeof schema.groupDepartures.$inferSelect>
  >,
  packageId: string,
  candidateRefs: ReadonlySet<string>,
  seatsAvailable: number,
  departureDateIso: string | null | undefined,
  todayPktIso: string,
  now: Date,
  isPackageActive = true,
  closedReasonOverride?: InventoryClosedReason | null
): Promise<string | null> {
  const deps = depsByPackageId.get(packageId) ?? []
  const matchingDep =
    deps.find(
      (d) =>
        d.vendorExternalRef !== null && candidateRefs.has(d.vendorExternalRef)
    ) ?? (deps.length === 1 ? deps[0] : undefined)

  if (!matchingDep) {
    return null
  }

  const forceVendorMissingClose = closedReasonOverride === "vendor_missing"
  const effectiveSeatsAvailable = forceVendorMissingClose ? 0 : seatsAvailable
  const seatCapacity = computeSyncedTotalSeats({
    existingTotalSeats: matchingDep.totalSeats,
    bookedSeats: matchingDep.bookedSeats,
    previousVendorReportedSeats: matchingDep.vendorReportedSeats,
    nextVendorSeatsAvailable: effectiveSeatsAvailable,
  })
  const nextStatus = computeSyncedInventoryStatus({
    seatCapacity,
    bookedSeats: matchingDep.bookedSeats,
    currentStatus: matchingDep.status,
    closedReason: matchingDep.closedReason,
    departureDateIso: departureDateIso ?? matchingDep.departureDate,
    todayPktIso,
    forceClosed: forceVendorMissingClose || !isPackageActive,
  })
  const resolvedDepDate = departureDateIso ?? matchingDep.departureDate
  const nextClosedReason: InventoryClosedReason | null =
    nextStatus !== "closed"
      ? null
      : forceVendorMissingClose
        ? "vendor_missing"
        : matchingDep.status === "closed" &&
            matchingDep.closedReason &&
            matchingDep.closedReason !== "vendor_missing"
          ? matchingDep.closedReason
          : resolvedDepDate && resolvedDepDate < todayPktIso
            ? "expired"
            : matchingDep.closedReason ?? "manual_admin"

  await tx
    .update(schema.groupDepartures)
    .set({
      totalSeats: seatCapacity.totalSeats,
      vendorReportedSeats: seatCapacity.vendorReportedSeats,
      status: nextStatus,
      closedReason: nextClosedReason,
      lastSyncedAt: now,
      updatedAt: now,
    })
    .where(eq(schema.groupDepartures.id, matchingDep.id))

  return matchingDep.id
}

interface CanonicalHotelRecord {
  id: string
  city: HaramainCity
  name: string
  canonicalKey: string
  starRating: number | null
  distanceMeters: number | null
  distanceLabel: string
  accessType: "walking" | "shuttle"
  locationNotes: string | null
  googleMapsUrl: string | null
  latitude: number | null
  longitude: number | null
  isVerified: boolean
}

interface SyncCanonicalHotelsResult {
  syncedHotels: number
  syncedCatalogRates: number
  resolveHotelId: (
    city: HaramainCity,
    rawName: string | null | undefined,
    vendorHotelRef?: string | null
  ) => string | null
}

function isGenericVendorDistanceLabel(label: string | null | undefined): boolean {
  const normalized = (label ?? "").trim().toLowerCase()
  return (
    !normalized ||
    normalized === "dedicated shuttle" ||
    normalized === "shuttle service" ||
    normalized === "walking distance" ||
    normalized === "distance not specified" ||
    normalized === "location details pending" ||
    normalized === "location verified on map"
  )
}

function isValidCoordinatePair(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  return (
    typeof lat === "number" &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === "number" &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  )
}

async function insertWithConflictDoNothingTx<TRow>(
  tx: TransactionClient,
  table:
    | typeof schema.hotels
    | typeof schema.hotelAliases,
  values:
    | Array<typeof schema.hotels.$inferInsert>
    | Array<typeof schema.hotelAliases.$inferInsert>
): Promise<{ insertedRows: TRow[]; usedConflictClause: boolean }> {
  if (values.length === 0) {
    return { insertedRows: [], usedConflictClause: true }
  }
  const builder = tx.insert(table).values(values as never)
  if (
    typeof (builder as { onConflictDoNothing?: unknown })
      .onConflictDoNothing === "function"
  ) {
    const afterConflict = builder.onConflictDoNothing()
    if (
      typeof (afterConflict as { returning?: unknown }).returning === "function"
    ) {
      const insertedRows = (await afterConflict.returning()) as TRow[]
      return { insertedRows, usedConflictClause: true }
    }
    await afterConflict
    return { insertedRows: [], usedConflictClause: true }
  }
  await builder
  return { insertedRows: [], usedConflictClause: false }
}

async function syncCanonicalHotelsAndCatalogRatesTx(
  tx: TransactionClient,
  supplier: typeof schema.suppliers.$inferSelect,
  _meta: VendorAdapterMetadata,
  payload: Pick<
    AlRamlahVendorSyncPayloadV2,
    "packages" | "calculatorCatalog"
  >,
  now: Date
): Promise<SyncCanonicalHotelsResult> {
  const catalogHotels = payload.calculatorCatalog?.hotels ?? []
  const catalogVisas = payload.calculatorCatalog?.visas ?? []
  const catalogTransports = payload.calculatorCatalog?.transports ?? []

  interface HotelCandidateEntry {
    city: HaramainCity
    hotel: AlRamlahVendorSyncHotelV2
    vendorHotelRef: string | null
    sharingNetNightlyPkr?: number | null
    privateRoomNetNightlyPkr?: number | null
    currency?: "PKR" | "SAR"
    roePkrPerSar?: number | null
    validFrom?: string | null
    validUntil?: string | null
    mealPlan?: string | null
    nightlyRatesSar?: NonNullable<
      NonNullable<AlRamlahVendorSyncPayloadV2["calculatorCatalog"]>["hotels"]
    >[number]["nightlyRatesSar"]
  }

  const allCandidates: HotelCandidateEntry[] = []
  for (const h of catalogHotels) {
    allCandidates.push({
      city: h.city,
      hotel: h,
      vendorHotelRef: h.vendorHotelRef,
      sharingNetNightlyPkr: h.sharingNetNightlyPkr,
      privateRoomNetNightlyPkr: h.privateRoomNetNightlyPkr,
      currency: h.currency,
      roePkrPerSar: h.roePkrPerSar ?? null,
      validFrom: h.validFrom ?? null,
      validUntil: h.validUntil ?? null,
      mealPlan: h.mealPlan ?? null,
      nightlyRatesSar: h.nightlyRatesSar,
    })
  }
  for (const pkg of payload.packages) {
    allCandidates.push({
      city: "makkah",
      hotel: pkg.makkahHotel,
      vendorHotelRef: pkg.makkahHotel.vendorHotelRef ?? null,
    })
    if (pkg.madinahHotel) {
      allCandidates.push({
        city: "madinah",
        hotel: pkg.madinahHotel,
        vendorHotelRef: pkg.madinahHotel.vendorHotelRef ?? null,
      })
    }
    for (const opt of pkg.hotelOptions ?? []) {
      allCandidates.push({
        city: "makkah",
        hotel: opt.makkahHotel,
        vendorHotelRef: opt.makkahHotel.vendorHotelRef ?? null,
      })
      if (opt.madinahHotel) {
        allCandidates.push({
          city: "madinah",
          hotel: opt.madinahHotel,
          vendorHotelRef: opt.madinahHotel.vendorHotelRef ?? null,
        })
      }
    }
  }

  const resolvedIdByRawKey = new Map<string, string | null>()
  const resolvedIdByVendorRefKey = new Map<string, string | null>()
  let syncedHotels = 0

  const hasAnyCatalogRows =
    catalogHotels.length > 0 ||
    catalogVisas.length > 0 ||
    catalogTransports.length > 0
  let fallbackAgencyRoePkrPerSar: number | null = null
  if (hasAnyCatalogRows) {
    const [settingsRow] = await tx
      .select({ sarToPkrRate: schema.agencySettings.sarToPkrRate })
      .from(schema.agencySettings)
      .where(eq(schema.agencySettings.id, "default"))
      .limit(1)
    const parsedAgencyRoe =
      settingsRow?.sarToPkrRate !== undefined &&
      settingsRow?.sarToPkrRate !== null
        ? Number(settingsRow.sarToPkrRate)
        : Number.NaN
    if (Number.isFinite(parsedAgencyRoe) && parsedAgencyRoe > 0) {
      fallbackAgencyRoePkrPerSar = parsedAgencyRoe
    }
  }

  const resolveEffectiveRoe = (
    itemRoe: number | null | undefined
  ): number | null => {
    if (typeof itemRoe === "number" && Number.isFinite(itemRoe) && itemRoe > 0) {
      return itemRoe
    }
    return fallbackAgencyRoePkrPerSar
  }

  const pickLowestPositiveSar = (
    rates: HotelCandidateEntry["nightlyRatesSar"]
  ): number | null => {
    if (!rates) return null
    const values = [
      rates.sharing,
      rates.quint,
      rates.quad,
      rates.triple,
      rates.double,
      rates.room,
      rates.hexa,
    ].filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
    )
    return values.length > 0 ? Math.min(...values) : null
  }

  interface PendingCatalogHotelRate {
    vendorRef: string
    city: HaramainCity
    hotelId: string | null
    title: string
    sharingNet: number | null
    privateNet: number | null
    currency: "PKR" | "SAR"
    roePkrPerSar: number | null
    validFrom: string | null
    validUntil: string | null
    mealPlan: string | null
    nightlyRatesSar?: HotelCandidateEntry["nightlyRatesSar"]
    stars: number | null
    distanceMeters: number | null
    isShuttle: boolean
    road: string | null
  }
  const pendingCatalogHotelRates: PendingCatalogHotelRate[] = []

  if (allCandidates.length > 0) {
    await executeTxSql(
      tx,
      sql`SELECT pg_advisory_xact_lock(hashtext('alramlah:vendor-sync:hotels'))`
    )

    const [existingHotelsRows, existingAliasesRows] = await Promise.all([
      tx
        .select({
          id: schema.hotels.id,
          city: schema.hotels.city,
          name: schema.hotels.name,
          canonicalKey: schema.hotels.canonicalKey,
          starRating: schema.hotels.starRating,
          distanceMeters: schema.hotels.distanceMeters,
          distanceLabel: schema.hotels.distanceLabel,
          accessType: schema.hotels.accessType,
          locationNotes: schema.hotels.locationNotes,
          googleMapsUrl: schema.hotels.googleMapsUrl,
          latitude: schema.hotels.latitude,
          longitude: schema.hotels.longitude,
          isVerified: schema.hotels.isVerified,
        })
        .from(schema.hotels),
      tx
        .select({
          hotelId: schema.hotelAliases.hotelId,
          city: schema.hotelAliases.city,
          normalizedAlias: schema.hotelAliases.normalizedAlias,
          supplierId: schema.hotelAliases.supplierId,
          vendorHotelRef: schema.hotelAliases.vendorHotelRef,
        })
        .from(schema.hotelAliases),
    ])

    const hotelsList: CanonicalHotelRecord[] = existingHotelsRows.map((h) => ({
      id: h.id,
      city: h.city,
      name: h.name,
      canonicalKey: h.canonicalKey ?? "",
      starRating: h.starRating ?? null,
      distanceMeters: h.distanceMeters ?? null,
      distanceLabel: h.distanceLabel ?? "",
      accessType: h.accessType ?? "walking",
      locationNotes: h.locationNotes ?? null,
      googleMapsUrl: h.googleMapsUrl ?? null,
      latitude: h.latitude ?? null,
      longitude: h.longitude ?? null,
      isVerified: h.isVerified ?? true,
    }))
    const hotelById = new Map<string, CanonicalHotelRecord>(
      hotelsList.map((h) => [h.id, h])
    )
    const aliasesList: CanonicalHotelAliasEntry[] = existingAliasesRows.map(
      (a) => ({
        hotelId: a.hotelId,
        city: a.city,
        normalizedAlias: a.normalizedAlias,
      })
    )
    // Tier-0 vendor ref map scoped strictly to (supplierId, city, vendorHotelRef) (`Spec 0068`, `AC-3`, `BUG-10`)
    const hotelIdBySupplierCityVendorRef = new Map<string, string>()
    // Per-supplier alias deduplication prevents cross-supplier starvation (`Spec 0068`, `AC-3`)
    const seenSupplierAliasKeys = new Set<string>()
    const seenSupplierVendorRefKeys = new Set<string>()
    for (const a of existingAliasesRows) {
      if (a.supplierId) {
        seenSupplierAliasKeys.add(
          `${a.supplierId}::${a.city}::${a.normalizedAlias}`
        )
        if (a.vendorHotelRef) {
          const refKey = `${a.supplierId}::${a.city}::${a.vendorHotelRef.trim()}`
          hotelIdBySupplierCityVendorRef.set(refKey, a.hotelId)
          seenSupplierVendorRefKeys.add(refKey)
        }
      }
    }

    const newHotelRowsById = new Map<
      string,
      typeof schema.hotels.$inferInsert & { id: string }
    >()
    const pendingEnrichments = new Map<
      string,
      Partial<typeof schema.hotels.$inferInsert>
    >()
    const pendingAliases: Array<typeof schema.hotelAliases.$inferInsert> = []
    const processedSignatureSet = new Set<string>()

    for (const candidate of allCandidates) {
      const h = candidate.hotel
      const trimmedVendorRef = candidate.vendorHotelRef?.trim() || null
      const rawKey = `${candidate.city}::${h.name.trim().toLowerCase()}`
      const signature = [
        rawKey,
        trimmedVendorRef ?? "",
        h.stars ?? "",
        h.distanceMeters ?? "",
        h.isShuttle ? "1" : "0",
        (h.road ?? "").trim().toLowerCase(),
        h.googleMapsUrl ?? "",
        h.latitude ?? "",
        h.longitude ?? "",
      ].join("|")

      const candidateCurrency: "PKR" | "SAR" =
        candidate.currency === "SAR" ? "SAR" : "PKR"
      const primarySar = pickLowestPositiveSar(candidate.nightlyRatesSar)
      const hasCatalogPricing =
        trimmedVendorRef !== null &&
        (toIntOrNull(candidate.sharingNetNightlyPkr) !== null ||
          toIntOrNull(candidate.privateRoomNetNightlyPkr) !== null ||
          (candidateCurrency === "SAR" && primarySar !== null))

      if (processedSignatureSet.has(signature) && !hasCatalogPricing) {
        continue
      }
      processedSignatureSet.add(signature)

      const canonical = canonicalizeHotelName(candidate.city, h.name)
      const tier0RefKey = trimmedVendorRef
        ? `${supplier.id}::${candidate.city}::${trimmedVendorRef}`
        : null
      const tier0HotelId = tier0RefKey
        ? (hotelIdBySupplierCityVendorRef.get(tier0RefKey) ?? null)
        : null

      if (!tier0HotelId && (canonical.isPlaceholder || !canonical.canonicalKey)) {
        if (!resolvedIdByRawKey.has(rawKey)) {
          resolvedIdByRawKey.set(rawKey, null)
        }
        continue
      }

      const cleanRoad = h.road ? sanitizeVendorFreeText(h.road) : ""
      const validMapsUrl = sanitizeGoogleMapsUrl(h.googleMapsUrl)
      const hasCoords = isValidCoordinatePair(h.latitude, h.longitude)
      const lat = hasCoords ? (h.latitude as number) : null
      const lng = hasCoords ? (h.longitude as number) : null
      const normalizedMeters = coerceVendorDistanceMeters(
        h.distanceMeters,
        canonical.extractedDistanceMeters
      )
      const computedHaramMeters =
        hasCoords && lat !== null && lng !== null
          ? computeHaramDistanceMeters(candidate.city, lat, lng)
          : null
      const resolvedDistanceMeters =
        normalizedMeters ?? computedHaramMeters ?? null
      const resolvedStars = normalizeHotelStarRating(h.stars)
      const resolvedAccessType: "walking" | "shuttle" = h.isShuttle
        ? "shuttle"
        : "walking"
      const distanceLabelHint =
        cleanRoad ||
        (validMapsUrl || hasCoords
          ? "Location verified on map"
          : "Location Details Pending")
      const resolvedDistanceLabel = formatVendorHotelDistanceLabel(
        resolvedDistanceMeters,
        h.isShuttle,
        distanceLabelHint
      )

      const matchCandidates: ReadonlyArray<CanonicalHotelMatchCandidate> =
        hotelsList
      const match = tier0HotelId
        ? { hotelId: tier0HotelId, matchTier: "vendor_ref" as const }
        : findBestCanonicalHotelMatch(
            candidate.city,
            canonical,
            matchCandidates,
            aliasesList
          )

      let resolvedHotelId: string
      let resolvedDisplayTitle = canonical.displayName

      if (match) {
        resolvedHotelId = match.hotelId
        const existingRec = hotelById.get(resolvedHotelId)
        if (existingRec) {
          resolvedDisplayTitle = existingRec.name
        }

        if (existingRec && existingRec.isVerified === false) {
          const newPendingRow = newHotelRowsById.get(resolvedHotelId)
          const patch: Partial<typeof schema.hotels.$inferInsert> =
            pendingEnrichments.get(resolvedHotelId) ?? {}
          let enriched = false

          if (existingRec.starRating === null && resolvedStars !== null) {
            existingRec.starRating = resolvedStars
            if (newPendingRow) {
              newPendingRow.starRating = resolvedStars
            } else {
              patch.starRating = resolvedStars
              enriched = true
            }
          }
          if (
            existingRec.distanceMeters === null &&
            resolvedDistanceMeters !== null
          ) {
            existingRec.distanceMeters = resolvedDistanceMeters
            if (newPendingRow) {
              newPendingRow.distanceMeters = resolvedDistanceMeters
            } else {
              patch.distanceMeters = resolvedDistanceMeters
              enriched = true
            }
            if (isGenericVendorDistanceLabel(existingRec.distanceLabel)) {
              existingRec.distanceLabel = resolvedDistanceLabel
              if (newPendingRow) {
                newPendingRow.distanceLabel = resolvedDistanceLabel
              } else {
                patch.distanceLabel = resolvedDistanceLabel
                enriched = true
              }
            }
          }
          if (!existingRec.locationNotes && cleanRoad) {
            existingRec.locationNotes = cleanRoad
            if (newPendingRow) {
              newPendingRow.locationNotes = cleanRoad
            } else {
              patch.locationNotes = cleanRoad
              enriched = true
            }
          }
          if (!existingRec.googleMapsUrl && validMapsUrl) {
            existingRec.googleMapsUrl = validMapsUrl
            if (newPendingRow) {
              newPendingRow.googleMapsUrl = validMapsUrl
            } else {
              patch.googleMapsUrl = validMapsUrl
              enriched = true
            }
          }
          if (
            existingRec.latitude === null &&
            existingRec.longitude === null &&
            lat !== null &&
            lng !== null
          ) {
            existingRec.latitude = lat
            existingRec.longitude = lng
            if (newPendingRow) {
              newPendingRow.latitude = lat
              newPendingRow.longitude = lng
            } else {
              patch.latitude = lat
              patch.longitude = lng
              enriched = true
            }
          }

          if (enriched) {
            pendingEnrichments.set(resolvedHotelId, patch)
          }
        }
      } else {
        resolvedHotelId = crypto.randomUUID()
        const newInsertRow: typeof schema.hotels.$inferInsert & { id: string } =
          {
            id: resolvedHotelId,
            name: canonical.displayName,
            city: candidate.city,
            canonicalKey: canonical.canonicalKey,
            starRating: resolvedStars,
            distanceMeters: resolvedDistanceMeters,
            distanceLabel: resolvedDistanceLabel,
            accessType: resolvedAccessType,
            imageUrl: "",
            galleryUrls: [],
            googleMapsUrl: validMapsUrl,
            latitude: lat,
            longitude: lng,
            locationNotes: cleanRoad || null,
            isVerified: false,
            isActive: true,
          }
        newHotelRowsById.set(resolvedHotelId, newInsertRow)
        const memRecord: CanonicalHotelRecord = {
          id: resolvedHotelId,
          city: candidate.city,
          name: canonical.displayName,
          canonicalKey: canonical.canonicalKey,
          starRating: resolvedStars,
          distanceMeters: resolvedDistanceMeters,
          distanceLabel: resolvedDistanceLabel,
          accessType: resolvedAccessType,
          locationNotes: cleanRoad || null,
          googleMapsUrl: validMapsUrl,
          latitude: lat,
          longitude: lng,
          isVerified: false,
        }
        hotelsList.push(memRecord)
        hotelById.set(resolvedHotelId, memRecord)
        syncedHotels += 1
      }

      if (canonical.normalizedAlias) {
        const supplierAliasKey = `${supplier.id}::${candidate.city}::${canonical.normalizedAlias}`
        const vendorRefUnseen =
          tier0RefKey !== null && !seenSupplierVendorRefKeys.has(tier0RefKey)
        if (!seenSupplierAliasKeys.has(supplierAliasKey) || vendorRefUnseen) {
          seenSupplierAliasKeys.add(supplierAliasKey)
          if (tier0RefKey) {
            seenSupplierVendorRefKeys.add(tier0RefKey)
            hotelIdBySupplierCityVendorRef.set(tier0RefKey, resolvedHotelId)
          }
          aliasesList.push({
            hotelId: resolvedHotelId,
            city: candidate.city,
            normalizedAlias: canonical.normalizedAlias,
          })
          pendingAliases.push({
            hotelId: resolvedHotelId,
            city: candidate.city,
            aliasName: sanitizeVendorFreeText(h.name) || canonical.displayName,
            normalizedAlias: canonical.normalizedAlias,
            supplierId: supplier.id,
            vendorHotelRef: trimmedVendorRef,
          })
        }
      }

      resolvedIdByRawKey.set(rawKey, resolvedHotelId)
      if (trimmedVendorRef) {
        resolvedIdByVendorRefKey.set(
          `${candidate.city}::${trimmedVendorRef}`,
          resolvedHotelId
        )
      }

      if (hasCatalogPricing && trimmedVendorRef) {
        pendingCatalogHotelRates.push({
          vendorRef: trimmedVendorRef,
          city: candidate.city,
          hotelId: resolvedHotelId,
          title: resolvedDisplayTitle,
          sharingNet: toIntOrNull(candidate.sharingNetNightlyPkr),
          privateNet: toIntOrNull(candidate.privateRoomNetNightlyPkr),
          currency: candidateCurrency,
          roePkrPerSar: candidate.roePkrPerSar ?? null,
          validFrom: candidate.validFrom ?? null,
          validUntil: candidate.validUntil ?? null,
          mealPlan: candidate.mealPlan ?? null,
          nightlyRatesSar: candidate.nightlyRatesSar,
          stars: resolvedStars,
          distanceMeters: resolvedDistanceMeters,
          isShuttle: h.isShuttle,
          road: cleanRoad || null,
        })
      }
    }

    const idRemap = new Map<string, string>()
    const newHotelsList = Array.from(newHotelRowsById.values())
    for (const batch of chunkArray(newHotelsList, HOTEL_INSERT_CHUNK_SIZE)) {
      const { insertedRows, usedConflictClause } =
        await insertWithConflictDoNothingTx<{
          id: string
          city: HaramainCity
          canonicalKey: string
        }>(tx, schema.hotels, batch)

      if (usedConflictClause && insertedRows.length < batch.length) {
        const insertedSet = new Set(insertedRows.map((r) => r.id))
        const conflicted = batch.filter((b) => !insertedSet.has(b.id))
        if (conflicted.length > 0) {
          const conflictingKeys = Array.from(
            new Set(conflicted.map((c) => c.canonicalKey))
          )
          const existingHits = await tx
            .select({
              id: schema.hotels.id,
              city: schema.hotels.city,
              canonicalKey: schema.hotels.canonicalKey,
            })
            .from(schema.hotels)
            .where(inArray(schema.hotels.canonicalKey, conflictingKeys))

          for (const c of conflicted) {
            const found = existingHits.find(
              (hit) => hit.city === c.city && hit.canonicalKey === c.canonicalKey
            )
            if (found) {
              idRemap.set(c.id, found.id)
              syncedHotels = Math.max(0, syncedHotels - 1)
            }
          }
        }
      }
    }

    if (idRemap.size > 0) {
      for (const [key, id] of resolvedIdByRawKey.entries()) {
        if (id && idRemap.has(id)) {
          resolvedIdByRawKey.set(key, idRemap.get(id) ?? id)
        }
      }
      for (const [key, id] of resolvedIdByVendorRefKey.entries()) {
        if (id && idRemap.has(id)) {
          resolvedIdByVendorRefKey.set(key, idRemap.get(id) ?? id)
        }
      }
      for (const alias of pendingAliases) {
        if (idRemap.has(alias.hotelId)) {
          alias.hotelId = idRemap.get(alias.hotelId) ?? alias.hotelId
        }
      }
      for (const rate of pendingCatalogHotelRates) {
        if (rate.hotelId && idRemap.has(rate.hotelId)) {
          rate.hotelId = idRemap.get(rate.hotelId) ?? rate.hotelId
        }
      }
    }

    for (const [hotelId, patch] of pendingEnrichments.entries()) {
      await tx
        .update(schema.hotels)
        .set({ ...patch, updatedAt: now })
        .where(
          and(eq(schema.hotels.id, hotelId), eq(schema.hotels.isVerified, false))
        )
    }

    for (const batch of chunkArray(pendingAliases, HOTEL_INSERT_CHUNK_SIZE)) {
      await insertWithConflictDoNothingTx(tx, schema.hotelAliases, batch)
    }
  }

  const catalogRatesMap = new Map<
    string,
    typeof schema.vendorCatalogRates.$inferInsert
  >()

  for (const hr of pendingCatalogHotelRates) {
    const isSar = hr.currency === "SAR"
    const effectiveRoe = isSar ? resolveEffectiveRoe(hr.roePkrPerSar) : null
    const primarySar = isSar ? pickLowestPositiveSar(hr.nightlyRatesSar) : null
    const secondarySar =
      isSar && hr.nightlyRatesSar
        ? (toIntOrNull(hr.nightlyRatesSar.room) ??
          toIntOrNull(hr.nightlyRatesSar.double))
        : null
    let primaryNet: number | null = hr.sharingNet ?? hr.privateNet
    let secondaryNet: number | null = hr.privateNet
    if (isSar && primarySar !== null) {
      primaryNet = effectiveRoe
        ? Math.round(primarySar * effectiveRoe)
        : (primaryNet ?? 0)
      if (secondaryNet === null && secondarySar !== null && effectiveRoe) {
        secondaryNet = Math.round(secondarySar * effectiveRoe)
      }
    }
    if (!isSar && (primaryNet === null || primaryNet <= 0)) continue
    if (isSar && primarySar === null && (primaryNet === null || primaryNet <= 0)) {
      continue
    }

    const ratesJsonb: VendorCatalogRatesJson | null = hr.nightlyRatesSar
      ? {
          ...hr.nightlyRatesSar,
          currency: hr.currency,
          roePkrPerSar: effectiveRoe,
        }
      : null

    catalogRatesMap.set(`hotel_nightly::${hr.vendorRef}`, {
      supplierId: supplier.id,
      rateKind: "hotel_nightly",
      vendorRef: hr.vendorRef,
      hotelId: hr.hotelId,
      city: hr.city,
      title: hr.title,
      routeOrVehicle: null,
      currency: hr.currency,
      roePkrPerSar:
        effectiveRoe !== null ? Number(effectiveRoe.toFixed(4)) : null,
      validFrom: hr.validFrom,
      validUntil: hr.validUntil,
      mealPlan: normalizeCatalogMealPlanLabel(hr.mealPlan),
      ratesJsonb,
      isActive: true,
      primaryNetPkr: Math.max(0, Math.round(primaryNet ?? 0)),
      secondaryNetPkr:
        secondaryNet !== null ? Math.max(0, Math.round(secondaryNet)) : null,
      tertiaryNetPkr: null,
      includesTransport: null,
      metadataJson: {
        stars: hr.stars,
        distanceMeters: hr.distanceMeters,
        isShuttle: hr.isShuttle,
        road: hr.road,
      },
      lastSyncedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  }

  for (const v of catalogVisas) {
    const cleanTitle = sanitizeVendorFreeText(v.title) || v.title.trim()
    const currency: "PKR" | "SAR" = v.currency === "SAR" ? "SAR" : "PKR"
    const effectiveRoe = currency === "SAR" ? resolveEffectiveRoe(v.roePkrPerSar) : null
    const adultSar =
      typeof v.adultNetSar === "number" && Number.isFinite(v.adultNetSar) && v.adultNetSar > 0
        ? v.adultNetSar
        : null
    const childSar =
      typeof v.childNetSar === "number" && Number.isFinite(v.childNetSar) && v.childNetSar > 0
        ? v.childNetSar
        : null
    const infantSar =
      typeof v.infantNetSar === "number" && Number.isFinite(v.infantNetSar) && v.infantNetSar > 0
        ? v.infantNetSar
        : null

    const primaryNetPkr =
      currency === "SAR" && adultSar !== null
        ? effectiveRoe
          ? Math.round(adultSar * effectiveRoe)
          : Math.max(0, Math.round(v.adultNetPkr))
        : Math.max(0, Math.round(v.adultNetPkr))
    const secondaryNetPkr =
      v.childNetPkr !== null && v.childNetPkr !== undefined
        ? Math.max(0, Math.round(v.childNetPkr))
        : currency === "SAR" && childSar !== null && effectiveRoe
          ? Math.round(childSar * effectiveRoe)
          : null
    const tertiaryNetPkr =
      v.infantNetPkr !== null && v.infantNetPkr !== undefined
        ? Math.max(0, Math.round(v.infantNetPkr))
        : currency === "SAR" && infantSar !== null && effectiveRoe
          ? Math.round(infantSar * effectiveRoe)
          : null

    const ratesJsonb: VendorCatalogRatesJson | null =
      currency === "SAR" || adultSar !== null
        ? {
            adultNetSar: adultSar,
            childNetSar: childSar,
            infantNetSar: infantSar,
            currency,
            roePkrPerSar: effectiveRoe,
          }
        : null

    catalogRatesMap.set(`umrah_visa::${v.vendorVisaRef}`, {
      supplierId: supplier.id,
      rateKind: "umrah_visa",
      vendorRef: v.vendorVisaRef,
      hotelId: null,
      city: null,
      title: cleanTitle,
      routeOrVehicle: null,
      currency,
      roePkrPerSar:
        effectiveRoe !== null ? Number(effectiveRoe.toFixed(4)) : null,
      validFrom: v.validFrom ?? null,
      validUntil: v.validUntil ?? null,
      mealPlan: null,
      ratesJsonb,
      isActive: true,
      primaryNetPkr,
      secondaryNetPkr,
      tertiaryNetPkr,
      includesTransport: v.includesTransport,
      metadataJson: {},
      lastSyncedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  }

  for (const t of catalogTransports) {
    const cleanRoute = sanitizeVendorFreeText(t.route) || t.route.trim()
    const cleanVehicle = sanitizeVendorFreeText(t.vehicle) || t.vehicle.trim()
    const currency: "PKR" | "SAR" = t.currency === "SAR" ? "SAR" : "PKR"
    const effectiveRoe = currency === "SAR" ? resolveEffectiveRoe(t.roePkrPerSar) : null
    const netSar =
      typeof t.netSar === "number" && Number.isFinite(t.netSar) && t.netSar > 0
        ? t.netSar
        : null
    const primaryNetPkr =
      currency === "SAR" && netSar !== null
        ? effectiveRoe
          ? Math.round(netSar * effectiveRoe)
          : Math.max(0, Math.round(t.netPkr))
        : Math.max(0, Math.round(t.netPkr))
    const ratesJsonb: VendorCatalogRatesJson | null =
      currency === "SAR" || netSar !== null
        ? {
            netSar,
            currency,
            roePkrPerSar: effectiveRoe,
          }
        : null

    catalogRatesMap.set(`transport_route::${t.vendorTransportRef}`, {
      supplierId: supplier.id,
      rateKind: "transport_route",
      vendorRef: t.vendorTransportRef,
      hotelId: null,
      city: null,
      title: cleanRoute,
      routeOrVehicle: cleanVehicle,
      currency,
      roePkrPerSar:
        effectiveRoe !== null ? Number(effectiveRoe.toFixed(4)) : null,
      validFrom: t.validFrom ?? null,
      validUntil: t.validUntil ?? null,
      mealPlan: null,
      ratesJsonb,
      isActive: true,
      primaryNetPkr,
      secondaryNetPkr: null,
      tertiaryNetPkr: null,
      includesTransport: null,
      metadataJson: {},
      lastSyncedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  }

  const catalogRatesRows = Array.from(catalogRatesMap.values())
  for (const batch of chunkArray(catalogRatesRows, VENDOR_SYNC_UPSERT_CHUNK_SIZE)) {
    await tx
      .insert(schema.vendorCatalogRates)
      .values(batch)
      .onConflictDoUpdate({
        target: [
          schema.vendorCatalogRates.supplierId,
          schema.vendorCatalogRates.rateKind,
          schema.vendorCatalogRates.vendorRef,
        ],
        set: {
          hotelId: sql`excluded.hotel_id`,
          city: sql`excluded.city`,
          title: sql`excluded.title`,
          routeOrVehicle: sql`excluded.route_or_vehicle`,
          currency: sql`excluded.currency`,
          roePkrPerSar: sql`excluded.roe_pkr_per_sar`,
          validFrom: sql`excluded.valid_from`,
          validUntil: sql`excluded.valid_until`,
          mealPlan: sql`excluded.meal_plan`,
          ratesJsonb: sql`excluded.rates_jsonb`,
          isActive: sql`excluded.is_active`,
          primaryNetPkr: sql`excluded.primary_net_pkr`,
          secondaryNetPkr: sql`excluded.secondary_net_pkr`,
          tertiaryNetPkr: sql`excluded.tertiary_net_pkr`,
          includesTransport: sql`excluded.includes_transport`,
          metadataJson: sql`excluded.metadata_json`,
          lastSyncedAt: sql`excluded.last_synced_at`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
  }

  return {
    syncedHotels,
    syncedCatalogRates: catalogRatesRows.length,
    resolveHotelId: (city, rawName, vendorHotelRef) => {
      const cleanRef = vendorHotelRef?.trim()
      if (cleanRef) {
        const byRef = resolvedIdByVendorRefKey.get(`${city}::${cleanRef}`)
        if (byRef !== undefined) return byRef
      }
      if (!rawName) return null
      const key = `${city}::${rawName.trim().toLowerCase()}`
      return resolvedIdByRawKey.get(key) ?? null
    },
  }
}

function resolveSyncedClosedReason(params: {
  nextStatus: "open" | "filling_fast" | "sold_out" | "closed"
  currentStatus?: string | null
  currentClosedReason?: InventoryClosedReason | null
  departureDateIso?: string | null
  todayPktIso?: string | null
  forceClosed?: boolean
  forceVendorMissing?: boolean
}): InventoryClosedReason | null {
  if (params.nextStatus !== "closed") {
    return null
  }
  if (params.forceVendorMissing) {
    return "vendor_missing"
  }
  if (
    params.currentStatus === "closed" &&
    params.currentClosedReason &&
    params.currentClosedReason !== "vendor_missing"
  ) {
    return params.currentClosedReason
  }
  if (
    !params.forceClosed &&
    params.departureDateIso &&
    params.todayPktIso &&
    params.departureDateIso < params.todayPktIso
  ) {
    return "expired"
  }
  return params.currentClosedReason ?? "manual_admin"
}

async function lockAndRefreshDeparturesTx(
  tx: TransactionClient,
  departureIds: readonly string[],
  targetMap: Map<string, typeof schema.groupDepartures.$inferSelect>
): Promise<void> {
  const uniqueSorted = Array.from(
    new Set(departureIds.filter((id) => typeof id === "string" && id.length > 0))
  ).sort()
  if (uniqueSorted.length === 0) return

  for (const batch of chunkArray(uniqueSorted, BULK_UPDATE_CHUNK_SIZE)) {
    const idSql = sql.join(
      batch.map((id) => sql`${id}::uuid`),
      sql`, `
    )
    const res = await executeTxSql(
      tx,
      sql`
        SELECT id, total_seats, booked_seats, vendor_reported_seats, status, closed_reason
        FROM group_departures
        WHERE id IN (${idSql})
        ORDER BY id ASC
        FOR UPDATE
      `
    )
    if (!res) return
    for (const row of res.rows) {
      const id = typeof row.id === "string" ? row.id : null
      if (!id) continue
      const existing = targetMap.get(id)
      if (!existing) continue
      const totalSeats = Number(row.total_seats)
      const bookedSeats = Number(row.booked_seats)
      const vendorReportedSeats =
        row.vendor_reported_seats === null ||
        row.vendor_reported_seats === undefined
          ? null
          : Number(row.vendor_reported_seats)
      if (Number.isFinite(totalSeats)) {
        existing.totalSeats = totalSeats
      }
      if (Number.isFinite(bookedSeats)) {
        existing.bookedSeats = bookedSeats
      }
      existing.vendorReportedSeats =
        vendorReportedSeats !== null && Number.isFinite(vendorReportedSeats)
          ? vendorReportedSeats
          : null
      if (
        row.status === "open" ||
        row.status === "filling_fast" ||
        row.status === "sold_out" ||
        row.status === "closed"
      ) {
        existing.status = row.status
      }
      existing.closedReason =
        row.closed_reason === "manual_admin" ||
        row.closed_reason === "vendor_missing" ||
        row.closed_reason === "expired"
          ? row.closed_reason
          : null
    }
  }
}

async function lockAndRefreshTicketsTx(
  tx: TransactionClient,
  ticketIds: readonly string[],
  targetMap: Map<string, typeof schema.groupTickets.$inferSelect>
): Promise<void> {
  const uniqueSorted = Array.from(
    new Set(ticketIds.filter((id) => typeof id === "string" && id.length > 0))
  ).sort()
  if (uniqueSorted.length === 0) return

  for (const batch of chunkArray(uniqueSorted, BULK_UPDATE_CHUNK_SIZE)) {
    const idSql = sql.join(
      batch.map((id) => sql`${id}::uuid`),
      sql`, `
    )
    const res = await executeTxSql(
      tx,
      sql`
        SELECT id, total_seats, booked_seats, vendor_reported_seats, status, closed_reason, is_active
        FROM group_tickets
        WHERE id IN (${idSql})
        ORDER BY id ASC
        FOR UPDATE
      `
    )
    if (!res) return
    for (const row of res.rows) {
      const id = typeof row.id === "string" ? row.id : null
      if (!id) continue
      const existing = targetMap.get(id)
      if (!existing) continue
      const totalSeats = Number(row.total_seats)
      const bookedSeats = Number(row.booked_seats)
      const vendorReportedSeats =
        row.vendor_reported_seats === null ||
        row.vendor_reported_seats === undefined
          ? null
          : Number(row.vendor_reported_seats)
      if (Number.isFinite(totalSeats)) {
        existing.totalSeats = totalSeats
      }
      if (Number.isFinite(bookedSeats)) {
        existing.bookedSeats = bookedSeats
      }
      existing.vendorReportedSeats =
        vendorReportedSeats !== null && Number.isFinite(vendorReportedSeats)
          ? vendorReportedSeats
          : null
      if (
        row.status === "open" ||
        row.status === "filling_fast" ||
        row.status === "sold_out" ||
        row.status === "closed"
      ) {
        existing.status = row.status
      }
      existing.closedReason =
        row.closed_reason === "manual_admin" ||
        row.closed_reason === "vendor_missing" ||
        row.closed_reason === "expired"
          ? row.closed_reason
          : null
      if (typeof row.is_active === "boolean") {
        existing.isActive = row.is_active
      }
    }
  }
}

function adjustBedNetPkr(
  val: number | null,
  deltaDeduction: number
): number | null {
  if (val === null || !Number.isFinite(val) || val <= 0) {
    return val
  }
  return Math.max(0, Math.round(val - deltaDeduction))
}

function applyCommissionDeltaToTrueNet(
  net: AlRamlahVendorSyncPackageV2["trueNetPkr"],
  deltaDeduction: number
): AlRamlahVendorSyncPackageV2["trueNetPkr"] {
  if (deltaDeduction === 0) return net
  return {
    sharing: adjustBedNetPkr(net.sharing, deltaDeduction),
    quint: adjustBedNetPkr(net.quint, deltaDeduction),
    quad: adjustBedNetPkr(net.quad, deltaDeduction),
    triple: adjustBedNetPkr(net.triple, deltaDeduction),
    double: adjustBedNetPkr(net.double, deltaDeduction),
    childWithoutBed: net.childWithoutBed,
    infant: net.infant,
  }
}

function normalizePackageCommissionForSupplier(
  pkg: AlRamlahVendorSyncPackageV2,
  deltaDeduction: number,
  vendorAdapter: VendorAdapter
): AlRamlahVendorSyncPackageV2 {
  if (
    deltaDeduction === 0 ||
    !isCommissionableUpstreamPackage(
      pkg.upstreamSource,
      vendorAdapter,
      pkg.packageMode
    )
  ) {
    return pkg
  }
  const rawRecord = pkg as unknown as Record<string, unknown>
  if (typeof rawRecord.commissionNormalizedPkr === "number") {
    return pkg
  }
  return {
    ...pkg,
    trueNetPkr: applyCommissionDeltaToTrueNet(pkg.trueNetPkr, deltaDeduction),
    ...(pkg.hotelOptions
      ? {
          hotelOptions: pkg.hotelOptions.map((opt) => ({
            ...opt,
            trueNetPkr: applyCommissionDeltaToTrueNet(
              opt.trueNetPkr,
              deltaDeduction
            ),
          })),
        }
      : {}),
  }
}

function normalizeTicketCommissionForSupplier(
  ticket: AlRamlahVendorSyncTicketV2,
  deltaDeduction: number
): AlRamlahVendorSyncTicketV2 {
  if (deltaDeduction === 0) {
    return ticket
  }
  const rawRecord = ticket as unknown as Record<string, unknown>
  if (typeof rawRecord.ticketCommissionNormalizedPkr === "number") {
    return ticket
  }
  const nextAdult = Math.max(
    1,
    Math.round(ticket.trueNetPkr.adult - deltaDeduction)
  )
  const nextChild =
    typeof ticket.trueNetPkr.child === "number" &&
    Number.isFinite(ticket.trueNetPkr.child) &&
    ticket.trueNetPkr.child > 0
      ? Math.max(1, Math.round(ticket.trueNetPkr.child - deltaDeduction))
      : ticket.trueNetPkr.child
  return {
    ...ticket,
    trueNetPkr: {
      ...ticket.trueNetPkr,
      adult: nextAdult,
      child: nextChild,
    },
  }
}

function buildNormalizedTicketPayloadForStorage(
  ticket: AlRamlahVendorSyncTicketV2,
  ticketCommissionNormalizedPkr: number | null,
  portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"],
  pricingModel?: AlRamlahVendorSyncPayloadV2["pricingModel"]
): Record<string, unknown> {
  const base = ticket as unknown as Record<string, unknown>
  const hasPortalMeta =
    portalMeta !== undefined &&
    (portalMeta.priceBasis !== undefined ||
      portalMeta.ticketCommissionAppliedPkr !== undefined ||
      portalMeta.ticketUmrahCommissionAppliedPkr !== undefined ||
      portalMeta.ticketOtherCommissionAppliedPkr !== undefined ||
      portalMeta.commissionAppliedPkr !== undefined)
  const hasPricingModel = pricingModel !== undefined
  if (
    ticketCommissionNormalizedPkr !== null ||
    hasPortalMeta ||
    hasPricingModel
  ) {
    return {
      ...base,
      ...(ticketCommissionNormalizedPkr !== null
        ? {
            ticketCommissionNormalizedPkr,
            commissionNormalizedPkr: ticketCommissionNormalizedPkr,
          }
        : {}),
      ...(hasPricingModel ? { pricingModel } : {}),
      ...(hasPortalMeta ? { portalMeta } : {}),
    }
  }
  return base
}

function buildNormalizedPackagePayloadForStorage(
  pkg: AlRamlahVendorSyncPackageV2,
  commissionNormalizedPkr: number | null,
  portalMeta?: AlRamlahVendorSyncPayloadV2["portalMeta"],
  pricingModel?: AlRamlahVendorSyncPayloadV2["pricingModel"],
  vendorAdapter?: VendorAdapter
): Record<string, unknown> {
  const compacted = compactVendorPackagePayloadForStorage(pkg)
  const effectiveCommissionNormalizedPkr =
    commissionNormalizedPkr !== null &&
    !isCommissionableUpstreamPackage(
      pkg.upstreamSource,
      vendorAdapter,
      pkg.packageMode
    )
      ? 0
      : commissionNormalizedPkr
  const hasPortalMeta =
    portalMeta !== undefined &&
    (portalMeta.priceBasis !== undefined ||
      portalMeta.commissionAppliedPkr !== undefined ||
      portalMeta.upskyCommissionAppliedPkr !== undefined)
  const hasPricingModel = pricingModel !== undefined
  if (
    effectiveCommissionNormalizedPkr !== null ||
    hasPortalMeta ||
    hasPricingModel
  ) {
    return {
      ...compacted,
      ...(effectiveCommissionNormalizedPkr !== null
        ? { commissionNormalizedPkr: effectiveCommissionNormalizedPkr }
        : {}),
      ...(hasPricingModel ? { pricingModel } : {}),
      ...(hasPortalMeta ? { portalMeta } : {}),
    }
  }
  return compacted
}

function pickCheapestSurvivingCuratedOption(
  options: NonNullable<
    (typeof schema.groupPackages.$inferSelect)["multiHotelOptions"]
  >,
  preferredRefs: ReadonlySet<string>
):
  | NonNullable<
      (typeof schema.groupPackages.$inferSelect)["multiHotelOptions"]
    >[number]
  | null {
  const candidates = options.filter(
    (opt) =>
      opt.vendorExternalRef !== undefined &&
      preferredRefs.has(opt.vendorExternalRef)
  )
  const pool = candidates.length > 0 ? candidates : options
  if (pool.length === 0) return null

  const scoreOption = (
    opt: NonNullable<
      (typeof schema.groupPackages.$inferSelect)["multiHotelOptions"]
    >[number]
  ): number => {
    const prices = [
      opt.sharingPricePkr,
      opt.quintPricePkr,
      opt.quadPricePkr,
      opt.triplePricePkr,
      opt.doublePricePkr,
    ].filter((p): p is number => typeof p === "number" && Number.isFinite(p) && p > 0)
    return prices.length > 0 ? Math.min(...prices) : Number.MAX_SAFE_INTEGER
  }

  let best = pool[0]!
  let bestScore = scoreOption(best)
  for (let i = 1; i < pool.length; i += 1) {
    const next = pool[i]!
    const nextScore = scoreOption(next)
    if (nextScore < bestScore) {
      best = next
      bestScore = nextScore
    }
  }
  return best
}

/**
 * Ingests a validated `al-ramlah-vendor-sync/v2` payload idempotently inside a PostgreSQL transaction (`Spec 0032` + `Spec 0046`):
 * - Acquires vendor advisory lock (`E-011`) and deterministic `FOR UPDATE` locks on mutated departures/tickets.
 * - Normalizes supplier commission offsets once (`E-010`) without double-marking up or double-deducting.
 * - Centralizes canonical Haramain hotels, aliases, and `vendor_catalog_rates` (`E-005`, `E-009`, `E-013`, `E-014`).
 * - Auto-publishes or updates non-dismissed packages/tickets while respecting `hasCustomMarkup`, `autoUpdatePublishedOnSync`,
 *   curated option pruning (`E-015`), and complete reconciliation (`E-002`, `E-004`).
 */
export async function ingestVendorSyncPayloadTx(
  tx: TransactionClient,
  payload: AlRamlahVendorSyncPayloadV2,
  options?: {
    autoPublish?: boolean
    autoPublishPackages?: boolean
    autoPublishTickets?: boolean
    skipRevisionBump?: boolean
    preQuarantinedItems?: readonly QuarantinedSyncItemInput[]
    todayPktIso?: string
    validateItemsWithZod?: boolean
  }
): Promise<VendorSyncIngestionSummary> {
  const validateItemsWithZod = options?.validateItemsWithZod === true
  const skipRevisionBump = options?.skipRevisionBump === true
  const meta = getVendorAdapterMetadata(payload.vendor)

  const lockVendorKeys = Array.from(
    new Set(["hotels", payload.vendor])
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  for (const lockVendorKey of lockVendorKeys) {
    await executeTxSql(
      tx,
      sql`SELECT pg_advisory_xact_lock(hashtext(${`alramlah:vendor-sync:${lockVendorKey}`}))`
    )
  }

  const supplier = await ensureSupplierForVendorTx(tx, meta)
  const effectiveAutoPublishPackages =
    options?.autoPublishPackages ??
    options?.autoPublish ??
    supplier.autoPublishPackages ??
    supplier.autoPublishNewItems ??
    true
  const effectiveAutoPublishTickets =
    options?.autoPublishTickets ??
    options?.autoPublish ??
    supplier.autoPublishTickets ??
    supplier.autoPublishNewItems ??
    true
  const anyAutoPublish =
    effectiveAutoPublishPackages || effectiveAutoPublishTickets
  const supplierInfantMarkup: SupplierInfantMarkupOverride = {
    mode: supplier.infantMarkupMode,
    value: supplier.infantMarkupValue,
  }
  const supplierCwbMarkupValue = supplier.cwbMarkupValue ?? null
  const now = new Date()
  const nowIso = now.toISOString()
  const todayPktIso = options?.todayPktIso ?? getTodayPktIsoDate()

  // Compute commission normalization offset once per incoming payload (E-010, BUG-8)
  const supplierSupportsCommission =
    supplier.supportsCommissionDeduction !== false &&
    (supportsSupplierCommission(supplier.vendorAdapter) ||
      supportsSupplierCommission(payload.vendor))
  const configuredCommissionDeduction = supplierSupportsCommission
    ? resolveCommissionDeductionPkr(supplier, payload.vendor)
    : 0
  const appliedPortalCommissionRaw =
    payload.pricingModel?.commissionAppliedPkr ??
    payload.portalMeta?.commissionAppliedPkr ??
    payload.portalMeta?.upskyCommissionAppliedPkr ??
    0
  const appliedPortalCommission =
    typeof appliedPortalCommissionRaw === "number" &&
    Number.isFinite(appliedPortalCommissionRaw)
      ? Math.max(0, Math.round(appliedPortalCommissionRaw))
      : 0
  const shouldTrackCommission =
    supplierSupportsCommission || appliedPortalCommission > 0
  const commissionDeltaDeduction = shouldTrackCommission
    ? configuredCommissionDeduction - appliedPortalCommission
    : 0
  const storedCommissionNormalizedPkr = shouldTrackCommission
    ? configuredCommissionDeduction
    : null

  // Per-row quarantine (Spec 0063 AC-3): validate each package/ticket individually so
  // corrupt rows persist as status='quarantined' without aborting healthy sibling rows.
  const quarantinedItemsMap = new Map<string, QuarantinedSyncItemInput>()
  for (const preItem of options?.preQuarantinedItems ?? []) {
    quarantinedItemsMap.set(
      `${preItem.itemKind}::${preItem.vendorExternalRef}`,
      preItem
    )
  }

  // Persist MCP-emitted `payload.quarantinedItems[]` (v2.1) into `vendor_sync_items (status='quarantined')`
  // so Studio's Quarantined Items tab surfaces upstream MCP quarantines (e.g., KPT AG-915 / pkg 953 / pkg 904).
  if (Array.isArray(payload.quarantinedItems)) {
    for (const rawMcpItem of payload.quarantinedItems as readonly unknown[]) {
      if (
        rawMcpItem === null ||
        typeof rawMcpItem !== "object" ||
        Array.isArray(rawMcpItem)
      ) {
        continue
      }
      const rawRecord = rawMcpItem as Record<string, unknown>
      const rawRef =
        typeof rawRecord.vendorExternalRef === "string"
          ? rawRecord.vendorExternalRef.trim().slice(0, 160)
          : ""
      if (!rawRef) continue

      const rawKind =
        typeof rawRecord.itemKind === "string"
          ? rawRecord.itemKind.trim()
          : ""
      // PostgreSQL `vendor_sync_kind` enum supports `umrah_package` | `group_ticket`.
      // Map MCP `catalog_rate` safely to `umrah_package` while preserving `mcpItemKind` + prefix in reason/payloadJson.
      const dbItemKind: "umrah_package" | "group_ticket" =
        rawKind === "group_ticket" ? "group_ticket" : "umrah_package"

      const rawReason =
        typeof rawRecord.reason === "string" ? rawRecord.reason.trim() : ""
      const rawDetail =
        typeof rawRecord.detail === "string" ? rawRecord.detail.trim() : ""
      const combinedReason =
        rawReason && rawDetail && rawDetail !== rawReason
          ? `${rawReason}: ${rawDetail}`
          : rawReason || rawDetail || "Quarantined upstream by vendor MCP."
      const reasonWithKindPrefix =
        rawKind === "catalog_rate" && !/^\[catalog_rate\]/i.test(combinedReason)
          ? `[catalog_rate] ${combinedReason}`
          : combinedReason

      const rawTitle =
        typeof rawRecord.title === "string" && rawRecord.title.trim()
          ? scrubSensitiveFreeText(rawRecord.title.trim()).slice(0, 200)
          : undefined
      const rawUpstreamSource =
        typeof rawRecord.upstreamSource === "string" &&
        rawRecord.upstreamSource.trim()
          ? rawRecord.upstreamSource.trim().slice(0, 64)
          : undefined
      const rawFlightGroupKey =
        typeof rawRecord.flightGroupKey === "string" &&
        rawRecord.flightGroupKey.trim()
          ? rawRecord.flightGroupKey.trim().slice(0, 160)
          : undefined

      const qEntry = buildQuarantinedSyncItemEntry(
        dbItemKind,
        {
          vendorExternalRef: rawRef,
          ...(rawFlightGroupKey ? { flightGroupKey: rawFlightGroupKey } : {}),
          ...(rawUpstreamSource ? { upstreamSource: rawUpstreamSource } : {}),
          ...(rawTitle ? { title: rawTitle } : {}),
          source: "vendor_mcp",
          mcpItemKind:
            rawKind === "catalog_rate" ? "catalog_rate" : dbItemKind,
          ...(rawDetail
            ? { quarantineDetail: sanitizeQuarantineReason(rawDetail) }
            : {}),
        },
        reasonWithKindPrefix,
        nowIso
      )
      const mapKey = `${qEntry.itemKind}::${qEntry.vendorExternalRef}`
      if (!quarantinedItemsMap.has(mapKey)) {
        quarantinedItemsMap.set(mapKey, qEntry)
      }
    }
  }

  const dedupedPackagesMap = new Map<string, AlRamlahVendorSyncPackageV2>()
  const ingestionWarnings: string[] = []
  for (const rawPkg of payload.packages as readonly unknown[]) {
    let candidatePkg: AlRamlahVendorSyncPackageV2 | null = null
    if (validateItemsWithZod) {
      const zodParsed = alRamlahVendorSyncPackageV2Schema.safeParse(rawPkg)
      if (!zodParsed.success) {
        const issue = zodParsed.error.issues[0]
        const pathLabel = issue?.path?.length ? `${issue.path.join(".")}: ` : ""
        const qEntry = buildQuarantinedSyncItemEntry(
          "umrah_package",
          rawPkg,
          `Schema validation failed: ${pathLabel}${issue?.message ?? "invalid package"}`,
          nowIso
        )
        quarantinedItemsMap.set(
          `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
          qEntry
        )
        continue
      }
      candidatePkg = zodParsed.data
    } else if (
      rawPkg === null ||
      typeof rawPkg !== "object" ||
      Array.isArray(rawPkg)
    ) {
      const qEntry = buildQuarantinedSyncItemEntry(
        "umrah_package",
        rawPkg,
        "Invalid package row: expected object.",
        nowIso
      )
      quarantinedItemsMap.set(
        `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
        qEntry
      )
      continue
    } else {
      const refVal = (rawPkg as Record<string, unknown>).vendorExternalRef
      if (typeof refVal !== "string" || refVal.trim().length === 0) {
        const qEntry = buildQuarantinedSyncItemEntry(
          "umrah_package",
          rawPkg,
          "Invalid package row: missing vendorExternalRef.",
          nowIso
        )
        quarantinedItemsMap.set(
          `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
          qEntry
        )
        continue
      }
      candidatePkg = rawPkg as AlRamlahVendorSyncPackageV2
    }

    const pkgQuarantineReason = evaluatePackageQuarantineReason(
      candidatePkg,
      todayPktIso
    )
    if (pkgQuarantineReason) {
      const qEntry = buildQuarantinedSyncItemEntry(
        "umrah_package",
        candidatePkg,
        pkgQuarantineReason,
        nowIso
      )
      quarantinedItemsMap.set(
        `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
        qEntry
      )
      dedupedPackagesMap.delete(qEntry.vendorExternalRef)
      continue
    }

    if (
      quarantinedItemsMap.has(`umrah_package::${candidatePkg.vendorExternalRef}`)
    ) {
      continue
    }

    // Spec 0074 Q2 / TN2-GAP-02: Coerce corrupt CWB (> 500k or > sharing) to null with structured warning
    // BEFORE commission math so adult bed tiers remain live without quarantining the flight group.
    const cwbSanitized = sanitizePackageCorruptCwb(candidatePkg)
    if (cwbSanitized.warnings.length > 0) {
      ingestionWarnings.push(...cwbSanitized.warnings)
    }

    const pkgAppliedCommission =
      typeof cwbSanitized.pkg.commissionAppliedPkr === "number" &&
      Number.isFinite(cwbSanitized.pkg.commissionAppliedPkr)
        ? Math.max(0, Math.round(cwbSanitized.pkg.commissionAppliedPkr))
        : appliedPortalCommission
    const pkgCommissionDelta =
      supplierSupportsCommission || pkgAppliedCommission > 0
        ? configuredCommissionDeduction - pkgAppliedCommission
        : commissionDeltaDeduction

    dedupedPackagesMap.set(
      cwbSanitized.pkg.vendorExternalRef,
      normalizePackageCommissionForSupplier(
        cwbSanitized.pkg,
        pkgCommissionDelta,
        supplier.vendorAdapter
      )
    )
  }

  const dedupedTicketsMap = new Map<string, AlRamlahVendorSyncTicketV2>()
  const ticketCommissionNormalizedByRef = new Map<string, number>()
  for (const rawTicket of payload.tickets as readonly unknown[]) {
    let candidateTicket: AlRamlahVendorSyncTicketV2 | null = null
    if (validateItemsWithZod) {
      const zodParsed = alRamlahVendorSyncTicketV2Schema.safeParse(rawTicket)
      if (!zodParsed.success) {
        const issue = zodParsed.error.issues[0]
        const pathLabel = issue?.path?.length ? `${issue.path.join(".")}: ` : ""
        const qEntry = buildQuarantinedSyncItemEntry(
          "group_ticket",
          rawTicket,
          `Schema validation failed: ${pathLabel}${issue?.message ?? "invalid ticket"}`,
          nowIso
        )
        quarantinedItemsMap.set(
          `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
          qEntry
        )
        continue
      }
      candidateTicket = zodParsed.data
    } else if (
      rawTicket === null ||
      typeof rawTicket !== "object" ||
      Array.isArray(rawTicket)
    ) {
      const qEntry = buildQuarantinedSyncItemEntry(
        "group_ticket",
        rawTicket,
        "Invalid ticket row: expected object.",
        nowIso
      )
      quarantinedItemsMap.set(
        `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
        qEntry
      )
      continue
    } else {
      const refVal = (rawTicket as Record<string, unknown>).vendorExternalRef
      if (typeof refVal !== "string" || refVal.trim().length === 0) {
        const qEntry = buildQuarantinedSyncItemEntry(
          "group_ticket",
          rawTicket,
          "Invalid ticket row: missing vendorExternalRef.",
          nowIso
        )
        quarantinedItemsMap.set(
          `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
          qEntry
        )
        continue
      }
      candidateTicket = rawTicket as AlRamlahVendorSyncTicketV2
    }

    const ticketQuarantineReason = evaluateTicketQuarantineReason(
      candidateTicket,
      todayPktIso
    )
    if (ticketQuarantineReason) {
      const qEntry = buildQuarantinedSyncItemEntry(
        "group_ticket",
        candidateTicket,
        ticketQuarantineReason,
        nowIso
      )
      quarantinedItemsMap.set(
        `${qEntry.itemKind}::${qEntry.vendorExternalRef}`,
        qEntry
      )
      dedupedTicketsMap.delete(qEntry.vendorExternalRef)
      continue
    }

    if (
      quarantinedItemsMap.has(
        `group_ticket::${candidateTicket.vendorExternalRef}`
      )
    ) {
      continue
    }

    const configuredTicketCommission = resolveTicketCommissionDeductionPkr(
      supplier,
      candidateTicket.category,
      payload.vendor
    )
    const appliedTicketCommission = resolveAppliedPortalTicketCommissionPkr(
      candidateTicket,
      payload,
      configuredCommissionDeduction
    )
    const shouldTrackTicketCommission =
      configuredTicketCommission > 0 || appliedTicketCommission > 0
    const ticketCommissionDelta = shouldTrackTicketCommission
      ? configuredTicketCommission - appliedTicketCommission
      : 0
    if (shouldTrackTicketCommission) {
      ticketCommissionNormalizedByRef.set(
        candidateTicket.vendorExternalRef,
        configuredTicketCommission
      )
    }

    dedupedTicketsMap.set(
      candidateTicket.vendorExternalRef,
      normalizeTicketCommissionForSupplier(
        candidateTicket,
        ticketCommissionDelta
      )
    )
  }

  const quarantinedItemsToPersist = Array.from(quarantinedItemsMap.values())
  const quarantinedCount = quarantinedItemsToPersist.length
  const quarantinedRefs = quarantinedItemsToPersist.map(
    (item) => item.vendorExternalRef
  )
  const quarantinedSamples: QuarantinedSample[] = quarantinedItemsToPersist
    .slice(0, MAX_QUARANTINE_SAMPLES)
    .map((item) => ({
      ref: item.vendorExternalRef,
      reason: item.quarantineReason,
    }))

  const dedupedPackages = Array.from(dedupedPackagesMap.values())
  const dedupedTickets = Array.from(dedupedTicketsMap.values())

  // Scoped E-111: Check once which direct upstream adapters are active for this vendor's resold scopes (`Spec 0068`, `AC-2`).
  // `tfc_mcp`: packages + tickets; `saer_mcp`: tickets ONLY (keeping SAER 40-hotel packages `live`).
  const hasPkgResoldScope = hasResoldStagingScope(
    supplier.vendorAdapter,
    "umrah_package"
  )
  const hasTktResoldScope = hasResoldStagingScope(
    supplier.vendorAdapter,
    "group_ticket"
  )
  const resoldDirectAdaptersNeeded = new Set<VendorAdapter>()
  if (hasPkgResoldScope) {
    for (const p of dedupedPackages) {
      const directAdapter = getRequiredDirectAdapterForUpstream(p.upstreamSource)
      if (directAdapter) resoldDirectAdaptersNeeded.add(directAdapter)
    }
  }
  if (hasTktResoldScope) {
    for (const t of dedupedTickets) {
      const directAdapter = getRequiredDirectAdapterForUpstream(t.upstreamSource)
      if (directAdapter) resoldDirectAdaptersNeeded.add(directAdapter)
    }
  }

  const activeDirectAdaptersByUpstreamSource = new Map<string, boolean>()
  if (resoldDirectAdaptersNeeded.size > 0) {
    const activeRows = await tx
      .select({
        id: schema.suppliers.id,
        vendorAdapter: schema.suppliers.vendorAdapter,
        isActive: schema.suppliers.isActive,
      })
      .from(schema.suppliers)
      .where(
        and(
          inArray(
            schema.suppliers.vendorAdapter,
            Array.from(resoldDirectAdaptersNeeded)
          ),
          eq(schema.suppliers.isActive, true)
        )
      )
    const activeAdapterSet = new Set<VendorAdapter>(
      activeRows
        .filter((row) => row.isActive === true)
        .map((row) => row.vendorAdapter)
    )
    for (const [alias, adapter] of Object.entries(
      RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP
    )) {
      activeDirectAdaptersByUpstreamSource.set(
        alias,
        activeAdapterSet.has(adapter)
      )
    }
  }

  const isResoldStandbyItem = (
    itemKind: "umrah_package" | "group_ticket",
    upstreamSource: string | null | undefined
  ): boolean => {
    const scoped =
      itemKind === "umrah_package" ? hasPkgResoldScope : hasTktResoldScope
    if (!scoped) return false
    const key = normalizeUpstreamSourceKey(upstreamSource)
    return key ? activeDirectAdaptersByUpstreamSource.get(key) === true : false
  }

  // 1. Prefetch lightweight existing sync metadata (omitting heavy `payload_json`),
  //    reference catalogs, and supplier-scoped packages/tickets (`Spec 0068`, `AC-4`, `BUG-7`).
  const hasPackages = dedupedPackages.length > 0
  const hasTickets = dedupedTickets.length > 0
  const hasQuarantinedItems = quarantinedItemsToPersist.length > 0
  const hasPackageReconciliation = Boolean(
    payload.reconciliation?.activePackageRefs
  )
  const hasTicketReconciliation = Boolean(
    payload.reconciliation?.activeTicketRefs
  )

  const [
    existingSyncRowsRaw,
    existingCitiesRows,
    existingAirlinesRows,
    existingGroupPackages,
    existingTickets,
  ] = await Promise.all([
    hasPackages ||
    hasTickets ||
    hasQuarantinedItems ||
    Boolean(payload.reconciliation)
      ? tx
          .select({
            id: schema.vendorSyncItems.id,
            itemKind: schema.vendorSyncItems.itemKind,
            vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
            flightGroupKey: schema.vendorSyncItems.flightGroupKey,
            upstreamSource: schema.vendorSyncItems.upstreamSource,
            status: schema.vendorSyncItems.status,
            publishedPackageId: schema.vendorSyncItems.publishedPackageId,
            publishedDepartureId: schema.vendorSyncItems.publishedDepartureId,
            publishedTicketId: schema.vendorSyncItems.publishedTicketId,
          })
          .from(schema.vendorSyncItems)
          .where(eq(schema.vendorSyncItems.supplierId, supplier.id))
      : Promise.resolve([]),
    anyAutoPublish && (hasPackages || hasTickets)
      ? tx.select().from(schema.departureCities)
      : Promise.resolve([]),
    anyAutoPublish && (hasPackages || hasTickets)
      ? tx.select().from(schema.airlines)
      : Promise.resolve([]),
    hasPackages || hasPackageReconciliation
      ? tx
          .select()
          .from(schema.groupPackages)
          .where(eq(schema.groupPackages.supplierId, supplier.id))
      : Promise.resolve([]),
    hasTickets || hasTicketReconciliation
      ? tx
          .select()
          .from(schema.groupTickets)
          .where(eq(schema.groupTickets.supplierId, supplier.id))
      : Promise.resolve([]),
  ])

  const existingSyncRows: ExistingSyncMeta[] = existingSyncRowsRaw.map(
    (row) => ({
      ...row,
      payloadJson: null,
    })
  )

  const existingSyncMap = new Map<string, ExistingSyncMeta>()
  const existingSyncByPublishedPkgId = new Map<string, ExistingSyncMeta[]>()
  for (const row of existingSyncRows) {
    existingSyncMap.set(row.vendorExternalRef, row)
    if (row.publishedPackageId) {
      const list = existingSyncByPublishedPkgId.get(row.publishedPackageId) ?? []
      list.push(row)
      existingSyncByPublishedPkgId.set(row.publishedPackageId, list)
    }
  }

  const cityByCode = new Map<
    string,
    typeof schema.departureCities.$inferSelect
  >()
  for (const c of existingCitiesRows) {
    cityByCode.set(c.airportCode.trim().toUpperCase(), c)
  }

  const airlineByCode = new Map<string, typeof schema.airlines.$inferSelect>()
  const airlineByNameLower = new Map<
    string,
    typeof schema.airlines.$inferSelect
  >()
  for (const a of existingAirlinesRows) {
    airlineByCode.set(a.iataCode.trim().toUpperCase(), a)
    airlineByNameLower.set(a.name.trim().toLowerCase(), a)
  }

  // Seed missing Pakistan departure cities & airlines when auto-publishing
  const { seededCities, seededAirlines } = anyAutoPublish
    ? await seedMissingCitiesAndAirlinesTx(
        tx,
        effectiveAutoPublishPackages ? dedupedPackages : [],
        effectiveAutoPublishTickets ? dedupedTickets : [],
        cityByCode,
        airlineByCode,
        airlineByNameLower
      )
    : { seededCities: 0, seededAirlines: 0 }

  // Synchronize canonical hotels, aliases, and vendor_catalog_rates BEFORE package builds
  const hasCatalogPayload =
    (payload.calculatorCatalog?.hotels?.length ?? 0) > 0 ||
    (payload.calculatorCatalog?.visas?.length ?? 0) > 0 ||
    (payload.calculatorCatalog?.transports?.length ?? 0) > 0
  const hotelSyncResult: SyncCanonicalHotelsResult =
    anyAutoPublish && (effectiveAutoPublishPackages || hasCatalogPayload)
      ? await syncCanonicalHotelsAndCatalogRatesTx(
          tx,
          supplier,
          meta,
          {
            packages: effectiveAutoPublishPackages ? dedupedPackages : [],
            calculatorCatalog: payload.calculatorCatalog,
          },
          now
        )
      : {
          syncedHotels: 0,
          syncedCatalogRates: 0,
          resolveHotelId: () => null,
        }

  const existingPackageIds = existingGroupPackages.map((gp) => gp.id)
  const existingDepartures =
    existingPackageIds.length > 0
      ? await tx
          .select()
          .from(schema.groupDepartures)
          .where(inArray(schema.groupDepartures.packageId, existingPackageIds))
      : []

  const packageById = new Map<
    string,
    typeof schema.groupPackages.$inferSelect
  >()
  const packageByPrimaryRef = new Map<
    string,
    Array<typeof schema.groupPackages.$inferSelect>
  >()
  const packagesByOptionRef = new Map<
    string,
    Array<typeof schema.groupPackages.$inferSelect>
  >()
  const usedPackageSlugs = new Set<string>()
  for (const gp of existingGroupPackages) {
    packageById.set(gp.id, gp)
    usedPackageSlugs.add(gp.slug)
    if (gp.vendorExternalRef) {
      const list = packageByPrimaryRef.get(gp.vendorExternalRef) ?? []
      list.push(gp)
      packageByPrimaryRef.set(gp.vendorExternalRef, list)
    }
    for (const opt of gp.multiHotelOptions ?? []) {
      if (opt.vendorExternalRef) {
        const list = packagesByOptionRef.get(opt.vendorExternalRef) ?? []
        list.push(gp)
        packagesByOptionRef.set(opt.vendorExternalRef, list)
      }
    }
  }

  const departureById = new Map<
    string,
    typeof schema.groupDepartures.$inferSelect
  >()
  const departuresByPackageId = new Map<
    string,
    Array<typeof schema.groupDepartures.$inferSelect>
  >()
  const usedBatchCodes = new Set<string>()
  for (const dep of existingDepartures) {
    departureById.set(dep.id, dep)
    usedBatchCodes.add(dep.batchCode)
    const list = departuresByPackageId.get(dep.packageId) ?? []
    list.push(dep)
    departuresByPackageId.set(dep.packageId, list)
  }

  const publishedTicketByRef = new Map<
    string,
    typeof schema.groupTickets.$inferSelect
  >()
  const publishedTicketById = new Map<
    string,
    typeof schema.groupTickets.$inferSelect
  >()
  const usedTicketSlugs = new Set<string>()
  const usedTicketCodes = new Set<string>()
  for (const tkt of existingTickets) {
    publishedTicketById.set(tkt.id, tkt)
    usedTicketSlugs.add(tkt.slug)
    usedTicketCodes.add(tkt.ticketCode)
    if (tkt.vendorExternalRef) {
      publishedTicketByRef.set(tkt.vendorExternalRef, tkt)
    }
  }

  // Chunk-scoped uniqueness collision checks (`BUG-7`): query ONLY candidate slugs/codes
  // generated by this chunk instead of full-table scans on group_packages / group_departures / group_tickets.
  const candidatePkgSlugsToCheck = new Set<string>()
  const candidateBatchCodesToCheck = new Set<string>()
  if (effectiveAutoPublishPackages && hasPackages) {
    const scratchSlugs = new Set<string>()
    for (const pkg of dedupedPackages) {
      const existingSync = existingSyncMap.get(pkg.vendorExternalRef)
      const matched =
        (existingSync?.publishedPackageId
          ? packageById.get(existingSync.publishedPackageId)
          : undefined) ?? packageByPrimaryRef.get(pkg.vendorExternalRef)?.[0]
      const needsSlug =
        !matched ||
        VENDOR_PREFIX_SLUG_OR_CODE_RE.test(matched.slug) ||
        VENDOR_SUFFIX_SLUG_RE.test(matched.slug) ||
        hasVendorBrandText(matched.slug)
      if (needsSlug) {
        const probe = buildNeutralUmrahPackageSlug(
          supplier.id,
          pkg,
          scratchSlugs
        )
        candidatePkgSlugsToCheck.add(probe)
      }
      if (pkg.packageMode === "with_flight" && pkg.outboundFlight?.departureDate) {
        candidateBatchCodesToCheck.add(
          buildNeutralPackageBatchCode(supplier.id, pkg.vendorExternalRef)
        )
        candidateBatchCodesToCheck.add(
          `ART-UF-${buildNeutralIdentityHash(
            supplier.id,
            `${pkg.vendorExternalRef}:${pkg.outboundFlight.departureDate}`
          )
            .slice(0, 8)
            .toUpperCase()}`
        )
      }
    }
  }

  const candidateTicketSlugsToCheck = new Set<string>()
  const candidateTicketCodesToCheck = new Set<string>()
  if (effectiveAutoPublishTickets && hasTickets) {
    const scratchTicketSlugs = new Set<string>()
    for (const tkt of dedupedTickets) {
      const existingSync = existingSyncMap.get(tkt.vendorExternalRef)
      const matched =
        (existingSync?.publishedTicketId
          ? publishedTicketById.get(existingSync.publishedTicketId)
          : undefined) ?? publishedTicketByRef.get(tkt.vendorExternalRef)
      const needsSlug =
        !matched ||
        VENDOR_PREFIX_SLUG_OR_CODE_RE.test(matched.slug) ||
        VENDOR_SUFFIX_SLUG_RE.test(matched.slug) ||
        hasVendorBrandText(matched.slug)
      if (needsSlug) {
        candidateTicketSlugsToCheck.add(
          buildNeutralTicketSlug(supplier.id, tkt, scratchTicketSlugs)
        )
      }
      if (!matched || VENDOR_PREFIX_SLUG_OR_CODE_RE.test(matched.ticketCode)) {
        candidateTicketCodesToCheck.add(
          buildNeutralTicketCode(supplier.id, tkt.vendorExternalRef)
        )
        candidateTicketCodesToCheck.add(
          `ART-TK-${buildNeutralIdentityHash(
            supplier.id,
            `${tkt.vendorExternalRef}:${tkt.outboundDate}`
          )
            .slice(0, 8)
            .toUpperCase()}`
        )
      }
    }
  }

  const [
    collidingPkgSlugs,
    collidingBatchCodes,
    collidingTktSlugs,
    collidingTktCodes,
  ] = await Promise.all([
    candidatePkgSlugsToCheck.size > 0
      ? tx
          .select({ slug: schema.groupPackages.slug })
          .from(schema.groupPackages)
          .where(
            inArray(
              schema.groupPackages.slug,
              Array.from(candidatePkgSlugsToCheck)
            )
          )
      : Promise.resolve([]),
    candidateBatchCodesToCheck.size > 0
      ? tx
          .select({ batchCode: schema.groupDepartures.batchCode })
          .from(schema.groupDepartures)
          .where(
            inArray(
              schema.groupDepartures.batchCode,
              Array.from(candidateBatchCodesToCheck)
            )
          )
      : Promise.resolve([]),
    candidateTicketSlugsToCheck.size > 0
      ? tx
          .select({ slug: schema.groupTickets.slug })
          .from(schema.groupTickets)
          .where(
            inArray(
              schema.groupTickets.slug,
              Array.from(candidateTicketSlugsToCheck)
            )
          )
      : Promise.resolve([]),
    candidateTicketCodesToCheck.size > 0
      ? tx
          .select({ ticketCode: schema.groupTickets.ticketCode })
          .from(schema.groupTickets)
          .where(
            inArray(
              schema.groupTickets.ticketCode,
              Array.from(candidateTicketCodesToCheck)
            )
          )
      : Promise.resolve([]),
  ])
  for (const r of collidingPkgSlugs) usedPackageSlugs.add(r.slug)
  for (const r of collidingBatchCodes) usedBatchCodes.add(r.batchCode)
  for (const r of collidingTktSlugs) usedTicketSlugs.add(r.slug)
  for (const r of collidingTktCodes) usedTicketCodes.add(r.ticketCode)

  // Lazily load `payloadJson` ONLY for curated sync items referenced in this chunk (`Spec 0068`, `AC-4`).
  const curatedSyncIdsToHydrate = new Set<string>()
  if (effectiveAutoPublishPackages && hasPackages) {
    for (const pkg of dedupedPackages) {
      const syncRow = existingSyncMap.get(pkg.vendorExternalRef)
      const matchedIds = new Set<string>()
      if (syncRow?.publishedPackageId) matchedIds.add(syncRow.publishedPackageId)
      for (const gp of packageByPrimaryRef.get(pkg.vendorExternalRef) ?? []) {
        matchedIds.add(gp.id)
      }
      for (const opt of pkg.hotelOptions ?? []) {
        for (const gp of packageByPrimaryRef.get(opt.optionRef) ?? []) {
          matchedIds.add(gp.id)
        }
        for (const gp of packagesByOptionRef.get(opt.optionRef) ?? []) {
          matchedIds.add(gp.id)
        }
      }
      let hasCuratedMatch = false
      for (const id of matchedIds) {
        const gp = packageById.get(id)
        if (
          gp &&
          (gp.isCuratedInStudio === true ||
            (gp.multiHotelOptions ?? []).length > 0)
        ) {
          hasCuratedMatch = true
          for (const linkedRow of existingSyncByPublishedPkgId.get(gp.id) ?? []) {
            if (linkedRow.id) curatedSyncIdsToHydrate.add(linkedRow.id)
          }
        }
      }
      if (hasCuratedMatch && syncRow?.id) {
        curatedSyncIdsToHydrate.add(syncRow.id)
      }
    }
  }
  if (curatedSyncIdsToHydrate.size > 0) {
    const hydratedRows = await tx
      .select({
        id: schema.vendorSyncItems.id,
        vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
        payloadJson: schema.vendorSyncItems.payloadJson,
      })
      .from(schema.vendorSyncItems)
      .where(
        inArray(
          schema.vendorSyncItems.id,
          Array.from(curatedSyncIdsToHydrate)
        )
      )
    for (const hr of hydratedRows) {
      const metaRow = existingSyncMap.get(hr.vendorExternalRef)
      if (metaRow) {
        metaRow.payloadJson = hr.payloadJson ?? null
      }
    }
  }

  // Narrow `FOR UPDATE` row locks strictly to chunk-matched departure/ticket IDs
  // plus open rows missing from reconciliation (`Spec 0068`, `AC-4`).
  const depIdsToLock = new Set<string>()
  const ticketIdsToLock = new Set<string>()
  if (effectiveAutoPublishPackages) {
    if (hasPackages) {
      for (const pkg of dedupedPackages) {
        const existingSync = existingSyncMap.get(pkg.vendorExternalRef)
        const touchedPkgIds = new Set<string>()
        if (existingSync?.publishedPackageId) {
          touchedPkgIds.add(existingSync.publishedPackageId)
        }
        if (existingSync?.publishedDepartureId) {
          depIdsToLock.add(existingSync.publishedDepartureId)
        }
        for (const gp of packageByPrimaryRef.get(pkg.vendorExternalRef) ?? []) {
          touchedPkgIds.add(gp.id)
        }
        for (const opt of pkg.hotelOptions ?? []) {
          for (const gp of packageByPrimaryRef.get(opt.optionRef) ?? []) {
            touchedPkgIds.add(gp.id)
          }
          for (const gp of packagesByOptionRef.get(opt.optionRef) ?? []) {
            touchedPkgIds.add(gp.id)
          }
        }
        for (const pkgId of touchedPkgIds) {
          for (const dep of departuresByPackageId.get(pkgId) ?? []) {
            depIdsToLock.add(dep.id)
          }
        }
      }
    }
    if (
      payload.reconciliation?.activePackageRefs &&
      (payload.reconciliation.activePackageRefs.length > 0 ||
        payload.reconciliation.explicitEmptyPackageScope === true)
    ) {
      const recActiveSet = new Set<string>(
        payload.reconciliation.activePackageRefs
      )
      for (const p of dedupedPackages) {
        recActiveSet.add(p.vendorExternalRef)
      }
      for (const dep of existingDepartures) {
        if (dep.status !== "open" && dep.status !== "filling_fast") continue
        if (dep.vendorExternalRef && recActiveSet.has(dep.vendorExternalRef)) {
          continue
        }
        depIdsToLock.add(dep.id)
      }
    }
  }
  if (effectiveAutoPublishTickets) {
    if (hasTickets) {
      for (const tkt of dedupedTickets) {
        const existingSync = existingSyncMap.get(tkt.vendorExternalRef)
        const matched =
          (existingSync?.publishedTicketId
            ? publishedTicketById.get(existingSync.publishedTicketId)
            : undefined) ?? publishedTicketByRef.get(tkt.vendorExternalRef)
        if (matched) {
          ticketIdsToLock.add(matched.id)
        }
      }
    }
    if (
      payload.reconciliation?.activeTicketRefs &&
      (payload.reconciliation.activeTicketRefs.length > 0 ||
        payload.reconciliation.explicitEmptyTicketScope === true)
    ) {
      const recActiveTktSet = new Set<string>(
        payload.reconciliation.activeTicketRefs
      )
      for (const t of dedupedTickets) {
        recActiveTktSet.add(t.vendorExternalRef)
      }
      for (const tkt of existingTickets) {
        if (tkt.status !== "open" && tkt.status !== "filling_fast") continue
        if (tkt.vendorExternalRef && recActiveTktSet.has(tkt.vendorExternalRef)) {
          continue
        }
        ticketIdsToLock.add(tkt.id)
      }
    }
  }

  await lockAndRefreshDeparturesTx(tx, Array.from(depIdsToLock), departureById)
  await lockAndRefreshTicketsTx(
    tx,
    Array.from(ticketIdsToLock),
    publishedTicketById
  )

  const fallbackCityId =
    cityByCode.get("LHE")?.id ?? Array.from(cityByCode.values())[0]?.id ?? null

  let stagedPackages = 0
  let stagedPackageOptions = 0
  let autoUpdatedPackages = 0
  let autoPublishedPackages = 0
  let stagedTickets = 0
  let autoUpdatedTickets = 0
  let autoPublishedTickets = 0

  const syncRowsToUpsert: VendorSyncItemInsertRow[] = []
  const newPackagesToInsert: Array<typeof schema.groupPackages.$inferInsert> =
    []
  const packagesToBulkUpdate: PackageBulkUpdatePayload[] = []
  const newDeparturesToInsert: Array<
    typeof schema.groupDepartures.$inferInsert
  > = []
  const departuresToBulkUpdate: DepartureBulkUpdatePayload[] = []
  const newTicketsToInsert: Array<typeof schema.groupTickets.$inferInsert> = []
  const ticketsToBulkUpdate: TicketBulkUpdatePayload[] = []

  // Precompute per-package option sets across the payload so curated option pruning never removes options belonging to another flight in this payload
  const optionRefsByPkgIndex = dedupedPackages.map((p) => {
    const set = new Set<string>([p.vendorExternalRef])
    for (const opt of p.hotelOptions ?? []) {
      set.add(opt.optionRef)
    }
    return set
  })

  for (let pkgIndex = 0; pkgIndex < dedupedPackages.length; pkgIndex += 1) {
    const pkg = dedupedPackages[pkgIndex]!
    const existingSync = existingSyncMap.get(pkg.vendorExternalRef)
    const isResoldStandbyPkg = isResoldStandbyItem(
      "umrah_package",
      pkg.upstreamSource
    )
    const pkgVisibilityMode = normalizePackageVisibilityMode(isResoldStandbyPkg)
    const hasExplicitGiftedInclusions = pkg.giftedInclusions !== undefined
    const cleanGiftedInclusions = sanitizeGiftedInclusions(pkg.giftedInclusions)
    const compactedPayload = buildNormalizedPackagePayloadForStorage(
      pkg,
      storedCommissionNormalizedPkr,
      payload.portalMeta,
      payload.pricingModel,
      supplier.vendorAdapter
    )
    const persistedStayLegs = buildPersistedStayLegs(pkg.stays)
    const persistedInFlightMeal =
      typeof pkg.outboundFlight?.mealIncluded === "boolean"
        ? pkg.outboundFlight.mealIncluded
        : null
    const persistedHotelMealPlan = normalizeHotelMealPlanValue(
      pkg.hotelMealPlan
    )
    const persistedRoomOccupancyRules = buildPersistedRoomOccupancyRules(
      pkg.roomOccupancyRules
    )

    // Map every selectable optionRef inside this package (primary ref + matrix hotelOptions)
    const optionByRef = new Map<string, PackageOptionRateSource>()
    optionByRef.set(pkg.vendorExternalRef, {
      optionRef: pkg.vendorExternalRef,
      makkahHotel: pkg.makkahHotel,
      madinahHotel: pkg.madinahHotel,
      trueNetPkr: pkg.trueNetPkr,
    })
    for (const opt of pkg.hotelOptions ?? []) {
      optionByRef.set(opt.optionRef, {
        optionRef: opt.optionRef,
        makkahHotel: opt.makkahHotel,
        madinahHotel: opt.madinahHotel,
        trueNetPkr: opt.trueNetPkr,
      })
    }

    const matchedPackagesMap = new Map<
      string,
      typeof schema.groupPackages.$inferSelect
    >()
    const candidateRefs = new Set<string>(optionByRef.keys())

    if (existingSync?.publishedPackageId) {
      const linked = packageById.get(existingSync.publishedPackageId)
      if (linked) matchedPackagesMap.set(linked.id, linked)
    }
    for (const ref of candidateRefs) {
      for (const gp of packageByPrimaryRef.get(ref) ?? []) {
        matchedPackagesMap.set(gp.id, gp)
      }
      for (const gp of packagesByOptionRef.get(ref) ?? []) {
        matchedPackagesMap.set(gp.id, gp)
      }
    }

    const matchedPackages = Array.from(matchedPackagesMap.values())
    const leadPublishedPkg = matchedPackages[0]

    if (existingSync?.status === "dismissed") {
      syncRowsToUpsert.push({
        supplierId: supplier.id,
        itemKind: "umrah_package",
        vendorExternalRef: pkg.vendorExternalRef,
        flightGroupKey: pkg.flightGroupKey,
        upstreamSource: pkg.upstreamSource ?? null,
        payloadJson: compactedPayload,
        status: "dismissed",
        publishedPackageId: existingSync.publishedPackageId,
        publishedDepartureId: existingSync.publishedDepartureId,
        publishedTicketId: existingSync.publishedTicketId,
        lastSyncedAt: now,
        updatedAt: now,
      })
      continue
    }

    // E-001 / BUG-6: When package auto-publish is disabled (`!effectiveAutoPublishPackages`),
    // preserve already-published sync links without mutating live tables, and stage new/unpublished items.
    if (!effectiveAutoPublishPackages) {
      const keepPublishedStatus =
        existingSync?.status === "published" &&
        Boolean(
          existingSync.publishedPackageId || existingSync.publishedDepartureId
        )
      syncRowsToUpsert.push({
        supplierId: supplier.id,
        itemKind: "umrah_package",
        vendorExternalRef: pkg.vendorExternalRef,
        flightGroupKey: pkg.flightGroupKey,
        upstreamSource: pkg.upstreamSource ?? null,
        payloadJson: compactedPayload,
        status: keepPublishedStatus ? "published" : "staged",
        publishedPackageId: keepPublishedStatus
          ? existingSync.publishedPackageId
          : (leadPublishedPkg?.id ?? existingSync?.publishedPackageId ?? null),
        publishedDepartureId: keepPublishedStatus
          ? existingSync.publishedDepartureId
          : leadPublishedPkg
            ? (existingSync?.publishedDepartureId ?? null)
            : null,
        publishedTicketId: existingSync?.publishedTicketId ?? null,
        lastSyncedAt: now,
        updatedAt: now,
      })
      if (!keepPublishedStatus) {
        stagedPackages += 1
        stagedPackageOptions +=
          pkg.hotelOptions && pkg.hotelOptions.length > 0
            ? pkg.hotelOptions.length
            : 1
      }
      continue
    }

    // Legacy / curated packages (including Studio-curated & multiHotelOptions packages) update in place.
    // Non-curated resold items (forceStageResoldItem) skip this branch and fall through to staging (E-001, E-111).
    if (
      matchedPackages.length > 0 &&
      matchedPackages.some(
        (gp) =>
          gp.isCuratedInStudio === true ||
          (gp.multiHotelOptions ?? []).length > 0
      )
    ) {
      if (!supplier.autoUpdatePublishedOnSync) {
        const nextStatus =
          existingSync?.status === "published" || leadPublishedPkg
            ? "published"
            : "staged"
        syncRowsToUpsert.push({
          supplierId: supplier.id,
          itemKind: "umrah_package",
          vendorExternalRef: pkg.vendorExternalRef,
          flightGroupKey: pkg.flightGroupKey,
          upstreamSource: pkg.upstreamSource ?? null,
          payloadJson: compactedPayload,
          status: nextStatus,
          publishedPackageId:
            leadPublishedPkg?.id ?? existingSync?.publishedPackageId ?? null,
          publishedDepartureId: existingSync?.publishedDepartureId ?? null,
          publishedTicketId: existingSync?.publishedTicketId ?? null,
          lastSyncedAt: now,
          updatedAt: now,
        })
        continue
      }

      let linkedDepId: string | null =
        existingSync?.publishedDepartureId ?? null

      // Build ownership sets for safe multiHotelOptions pruning (E-015)
      const previousFlightOwnedRefs = new Set<string>()
      if (existingSync) {
        previousFlightOwnedRefs.add(existingSync.vendorExternalRef)
        if (existingSync.payloadJson) {
          for (const prevOpt of expandVendorPayloadHotelOptions(
            existingSync.payloadJson
          )) {
            previousFlightOwnedRefs.add(prevOpt.optionRef)
          }
        }
      }
      const otherPayloadOptionRefs = new Set<string>()
      for (let i = 0; i < optionRefsByPkgIndex.length; i += 1) {
        if (i === pkgIndex) continue
        for (const ref of optionRefsByPkgIndex[i]!) {
          otherPayloadOptionRefs.add(ref)
        }
      }

      for (const targetPkg of matchedPackages) {
        const {
          mode,
          value,
          preserveFlatCustomPrices: keepCustomMarkup,
        } = resolveInventoryMarkupRule(
          targetPkg,
          supplier.umrahMarkupMode,
          supplier.umrahMarkupValue
        )

        const primaryOptionMatch = targetPkg.vendorExternalRef
          ? optionByRef.get(targetPkg.vendorExternalRef)
          : undefined

        const otherLinkedSyncRows = (
          existingSyncByPublishedPkgId.get(targetPkg.id) ?? []
        ).filter((r) => r.vendorExternalRef !== pkg.vendorExternalRef)
        const ownedByOtherSyncRows = new Set<string>()
        for (const otherRow of otherLinkedSyncRows) {
          ownedByOtherSyncRows.add(otherRow.vendorExternalRef)
          if (otherRow.payloadJson) {
            for (const o of expandVendorPayloadHotelOptions(
              otherRow.payloadJson
            )) {
              ownedByOtherSyncRows.add(o.optionRef)
            }
          }
        }

        const existingMultiOptions = targetPkg.multiHotelOptions ?? []
        const hasMultiOptions = existingMultiOptions.length > 0
        const hasMatchingMultiOption = existingMultiOptions.some((opt) =>
          opt.vendorExternalRef ? optionByRef.has(opt.vendorExternalRef) : false
        )

        const optionBelongsToThisFlight = (optRef: string): boolean => {
          if (previousFlightOwnedRefs.has(optRef)) return true
          if (otherPayloadOptionRefs.has(optRef)) return false
          if (ownedByOtherSyncRows.has(optRef)) return false
          return (
            targetPkg.vendorExternalRef === pkg.vendorExternalRef ||
            (targetPkg.vendorExternalRef
              ? optionByRef.has(targetPkg.vendorExternalRef)
              : false) ||
            hasMatchingMultiOption ||
            existingSync?.publishedPackageId === targetPkg.id
          )
        }

        let prunedMultiOptions:
          | NonNullable<
              (typeof schema.groupPackages.$inferSelect)["multiHotelOptions"]
            >
          | undefined
        let anyOptionRemoved = false

        if (hasMultiOptions) {
          const surviving: NonNullable<
            (typeof schema.groupPackages.$inferSelect)["multiHotelOptions"]
          > = []

          for (const opt of existingMultiOptions) {
            if (!opt.vendorExternalRef) {
              surviving.push(opt)
              continue
            }
            const matchedOpt = optionByRef.get(opt.vendorExternalRef)
            if (!matchedOpt) {
              if (optionBelongsToThisFlight(opt.vendorExternalRef)) {
                anyOptionRemoved = true
                continue
              }
              surviving.push(opt)
              continue
            }

            const optSharingNet = toIntOrNull(matchedOpt.trueNetPkr.sharing)
            const optQuintNet = toIntOrNull(matchedOpt.trueNetPkr.quint)
            const optQuadNet = toIntOrNull(matchedOpt.trueNetPkr.quad)
            const optTripleNet = toIntOrNull(matchedOpt.trueNetPkr.triple)
            const optDoubleNet = toIntOrNull(matchedOpt.trueNetPkr.double)

            const preserveLockedMultiHotels =
              targetPkg.lockCuratedHotels === true
            const cleanMakkahName =
              sanitizeVendorFreeText(matchedOpt.makkahHotel.name) ||
              matchedOpt.makkahHotel.name.trim()
            const cleanMadinahName = matchedOpt.madinahHotel
              ? sanitizeVendorFreeText(matchedOpt.madinahHotel.name) ||
                matchedOpt.madinahHotel.name.trim()
              : opt.madinahHotelName

            surviving.push({
              ...opt,
              pkgCode: opt.pkgCode?.trim()
                ? opt.pkgCode
                : buildDeterministicOptionCode(opt.vendorExternalRef),
              label: sanitizeVendorFreeText(opt.label) || opt.label,
              makkahHotelName: preserveLockedMultiHotels
                ? opt.makkahHotelName
                : cleanMakkahName,
              makkahDistance: preserveLockedMultiHotels
                ? opt.makkahDistance
                : formatVendorHotelDistanceLabel(
                    matchedOpt.makkahHotel.distanceMeters,
                    matchedOpt.makkahHotel.isShuttle,
                    matchedOpt.makkahHotel.road
                      ? sanitizeVendorFreeText(matchedOpt.makkahHotel.road)
                      : null
                  ),
              makkahShuttle: preserveLockedMultiHotels
                ? opt.makkahShuttle
                : matchedOpt.makkahHotel.isShuttle,
              madinahHotelName: preserveLockedMultiHotels
                ? opt.madinahHotelName
                : cleanMadinahName,
              madinahDistance: preserveLockedMultiHotels
                ? opt.madinahDistance
                : matchedOpt.madinahHotel
                  ? formatVendorHotelDistanceLabel(
                      matchedOpt.madinahHotel.distanceMeters,
                      matchedOpt.madinahHotel.isShuttle,
                      matchedOpt.madinahHotel.road
                        ? sanitizeVendorFreeText(matchedOpt.madinahHotel.road)
                        : null
                    )
                  : opt.madinahDistance,
              madinahShuttle: preserveLockedMultiHotels
                ? opt.madinahShuttle
                : (matchedOpt.madinahHotel?.isShuttle ?? false),
              sharingPricePkr: keepCustomMarkup
                ? opt.sharingPricePkr
                : computeVendorRetailPricePkr(optSharingNet, mode, value),
              quintPricePkr: keepCustomMarkup
                ? (opt.quintPricePkr ?? 0)
                : computeVendorRetailPricePkr(optQuintNet, mode, value),
              quadPricePkr: keepCustomMarkup
                ? opt.quadPricePkr
                : computeVendorRetailPricePkr(optQuadNet, mode, value),
              triplePricePkr: keepCustomMarkup
                ? opt.triplePricePkr
                : computeVendorRetailPricePkr(optTripleNet, mode, value),
              doublePricePkr: keepCustomMarkup
                ? opt.doublePricePkr
                : computeVendorRetailPricePkr(optDoubleNet, mode, value),
              netSharingPkr: optSharingNet,
              netQuintPkr: optQuintNet,
              netQuadPkr: optQuadNet,
              netTriplePkr: optTripleNet,
              netDoublePkr: optDoubleNet,
            })
          }

          if (hasMatchingMultiOption || anyOptionRemoved) {
            prunedMultiOptions = surviving
          }
        }

        const primaryMissingFromFlight = Boolean(
          targetPkg.vendorExternalRef &&
            !primaryOptionMatch &&
            optionBelongsToThisFlight(targetPkg.vendorExternalRef)
        )

        const promotedOption =
          primaryMissingFromFlight &&
          prunedMultiOptions &&
          prunedMultiOptions.length > 0
            ? pickCheapestSurvivingCuratedOption(
                prunedMultiOptions,
                candidateRefs
              )
            : null

        const leadSourceOption =
          primaryOptionMatch ??
          (promotedOption?.vendorExternalRef
            ? optionByRef.get(promotedOption.vendorExternalRef)
            : undefined)

        const allOptionsVanished =
          primaryMissingFromFlight &&
          (!prunedMultiOptions || prunedMultiOptions.length === 0)

        if (leadSourceOption) {
          const sharingNet = toIntOrNull(leadSourceOption.trueNetPkr.sharing)
          const quintNet = toIntOrNull(leadSourceOption.trueNetPkr.quint)
          const quadNet = toIntOrNull(leadSourceOption.trueNetPkr.quad)
          const tripleNet = toIntOrNull(leadSourceOption.trueNetPkr.triple)
          const doubleNet = toIntOrNull(leadSourceOption.trueNetPkr.double)
          const childWithoutBedNet = toIntOrNull(
            leadSourceOption.trueNetPkr.childWithoutBed
          )
          const infantNet = toIntOrNull(leadSourceOption.trueNetPkr.infant)

          const cleanMakkahName =
            sanitizeVendorFreeText(leadSourceOption.makkahHotel.name) ||
            leadSourceOption.makkahHotel.name.trim()
          const cleanMadinahName = leadSourceOption.madinahHotel
            ? sanitizeVendorFreeText(leadSourceOption.madinahHotel.name) ||
              leadSourceOption.madinahHotel.name.trim()
            : null

          const resolvedMakkahHotelId =
            hotelSyncResult.resolveHotelId(
              "makkah",
              leadSourceOption.makkahHotel.name,
              leadSourceOption.makkahHotel.vendorHotelRef
            ) ?? null
          const resolvedMadinahHotelId = leadSourceOption.madinahHotel
            ? (hotelSyncResult.resolveHotelId(
                "madinah",
                leadSourceOption.madinahHotel.name,
                leadSourceOption.madinahHotel.vendorHotelRef
              ) ?? null)
            : null

          const curatedMakkahCanonical = canonicalizeHotelName(
            "makkah",
            leadSourceOption.makkahHotel.name
          )
          const curatedMadinahCanonical = leadSourceOption.madinahHotel
            ? canonicalizeHotelName(
                "madinah",
                leadSourceOption.madinahHotel.name
              )
            : null
          const curatedMakkahDist = coerceVendorDistanceMeters(
            leadSourceOption.makkahHotel.distanceMeters,
            curatedMakkahCanonical.extractedDistanceMeters
          )
          const curatedMadinahDist = leadSourceOption.madinahHotel
            ? coerceVendorDistanceMeters(
                leadSourceOption.madinahHotel.distanceMeters,
                curatedMadinahCanonical?.extractedDistanceMeters
              )
            : null
          const curatedMakkahOrSimilar = Boolean(
            leadSourceOption.makkahHotel.orSimilar === true ||
              curatedMakkahCanonical.orSimilar
          )
          const curatedMadinahOrSimilar = Boolean(
            leadSourceOption.madinahHotel &&
              (leadSourceOption.madinahHotel.orSimilar === true ||
                curatedMadinahCanonical?.orSimilar)
          )

          const retailPatch = keepCustomMarkup
            ? promotedOption && targetPkg.lockRetailPrices !== true
              ? {
                  sharingPricePkr: promotedOption.sharingPricePkr,
                  quintPricePkr:
                    promotedOption.quintPricePkr ?? targetPkg.quintPricePkr,
                  quadPricePkr: promotedOption.quadPricePkr,
                  triplePricePkr: promotedOption.triplePricePkr,
                  doublePricePkr: promotedOption.doublePricePkr,
                }
              : {}
            : {
                sharingPricePkr: computeVendorRetailPricePkr(
                  sharingNet,
                  mode,
                  value
                ),
                quintPricePkr: computeVendorRetailPricePkr(
                  quintNet,
                  mode,
                  value
                ),
                quadPricePkr: computeVendorRetailPricePkr(quadNet, mode, value),
                triplePricePkr: computeVendorRetailPricePkr(
                  tripleNet,
                  mode,
                  value
                ),
                doublePricePkr: computeVendorRetailPricePkr(
                  doubleNet,
                  mode,
                  value
                ),
                childWithoutBedPricePkr:
                  (childWithoutBedNet ?? 0) > 0
                    ? computeVendorCwbRetailPricePkr(
                        childWithoutBedNet,
                        mode,
                        value,
                        targetPkg.hasCustomMarkup ? null : supplierCwbMarkupValue
                      )
                    : targetPkg.childWithoutBedPricePkr,
                infantPricePkr:
                  (infantNet ?? 0) > 0
                    ? computeVendorInfantRetailPricePkr(
                        infantNet,
                        mode,
                        value,
                        targetPkg.hasCustomMarkup
                          ? undefined
                          : supplierInfantMarkup
                      )
                    : targetPkg.infantPricePkr,
              }

          const hotelPatch =
            targetPkg.lockCuratedHotels === true
              ? {}
              : {
                  makkahHotelId: resolvedMakkahHotelId,
                  madinahHotelId: resolvedMadinahHotelId,
                  makkahHotelNameSnapshot: cleanMakkahName,
                  makkahDistanceMeters: curatedMakkahDist,
                  makkahStars: normalizeHotelStarRating(
                    leadSourceOption.makkahHotel.stars
                  ),
                  makkahIsShuttle: leadSourceOption.makkahHotel.isShuttle,
                  makkahOrSimilar: curatedMakkahOrSimilar,
                  madinahHotelNameSnapshot: cleanMadinahName,
                  madinahDistanceMeters: curatedMadinahDist,
                  madinahStars: normalizeHotelStarRating(
                    leadSourceOption.madinahHotel?.stars
                  ),
                  madinahIsShuttle:
                    leadSourceOption.madinahHotel?.isShuttle ?? false,
                  madinahOrSimilar: curatedMadinahOrSimilar,
                  stayLegsJson: persistedStayLegs,
                  hotelMealPlan: persistedHotelMealPlan,
                }

          await tx
            .update(schema.groupPackages)
            .set({
              ...(promotedOption?.vendorExternalRef
                ? { vendorExternalRef: promotedOption.vendorExternalRef }
                : {}),
              upstreamSource: pkg.upstreamSource ?? null,
              priceBasis: deriveVendorPriceBasis(
                supplier.vendorAdapter,
                pkg.upstreamSource,
                pkg.packageMode
              ),
              inFlightMealIncluded: persistedInFlightMeal,
              roomOccupancyRulesJson: persistedRoomOccupancyRules,
              ...(hasExplicitGiftedInclusions
                ? { giftedInclusions: cleanGiftedInclusions }
                : {}),
              ...retailPatch,
              netSharingPkr: sharingNet,
              netQuintPkr: quintNet,
              netQuadPkr: quadNet,
              netTriplePkr: tripleNet,
              netDoublePkr: doubleNet,
              netChildWithoutBedPkr: childWithoutBedNet,
              netInfantPkr: infantNet,
              ...hotelPatch,
              ...(prunedMultiOptions !== undefined
                ? { multiHotelOptions: prunedMultiOptions }
                : {}),
              lastSyncedAt: now,
              updatedAt: now,
            })
            .where(eq(schema.groupPackages.id, targetPkg.id))
        } else if (prunedMultiOptions !== undefined || allOptionsVanished) {
          await tx
            .update(schema.groupPackages)
            .set({
              ...(prunedMultiOptions !== undefined
                ? { multiHotelOptions: prunedMultiOptions }
                : {}),
              ...(allOptionsVanished && targetPkg.packageMode === "land_only"
                ? { isActive: false }
                : {}),
              lastSyncedAt: now,
              updatedAt: now,
            })
            .where(eq(schema.groupPackages.id, targetPkg.id))
        }

        // Always update linked departure seats/status on matched curated packages (E-015)
        const updatedDepId = await autoUpdateDepartureFromPrefetchTx(
          tx,
          departuresByPackageId,
          targetPkg.id,
          candidateRefs,
          pkg.seatsAvailable,
          pkg.outboundFlight?.departureDate,
          todayPktIso,
          now,
          allOptionsVanished && targetPkg.packageMode === "land_only"
            ? false
            : targetPkg.isActive,
          allOptionsVanished ? "vendor_missing" : null
        )
        // BUG-12: If all options vanished on a curated with_flight package and zero open departures remain, deactivate cleanly.
        if (allOptionsVanished && targetPkg.packageMode === "with_flight") {
          const targetDeps = departuresByPackageId.get(targetPkg.id) ?? []
          const stillHasOpenDep = targetDeps.some(
            (d) =>
              d.id !== updatedDepId &&
              (d.status === "open" || d.status === "filling_fast")
          )
          if (!stillHasOpenDep && targetPkg.isActive) {
            await tx
              .update(schema.groupPackages)
              .set({ isActive: false, updatedAt: now })
              .where(eq(schema.groupPackages.id, targetPkg.id))
            targetPkg.isActive = false
          }
        }
        if (targetPkg.id === leadPublishedPkg?.id) {
          linkedDepId = updatedDepId
        }
      }

      syncRowsToUpsert.push({
        supplierId: supplier.id,
        itemKind: "umrah_package",
        vendorExternalRef: pkg.vendorExternalRef,
        flightGroupKey: pkg.flightGroupKey,
        upstreamSource: pkg.upstreamSource ?? null,
        payloadJson: compactedPayload,
        status: "published",
        publishedPackageId: leadPublishedPkg?.id ?? null,
        publishedDepartureId: linkedDepId,
        publishedTicketId: existingSync?.publishedTicketId ?? null,
        lastSyncedAt: now,
        updatedAt: now,
      })
      autoUpdatedPackages += 1
      continue
    }

    // Auto-publish flight group (`group_packages` + optional `group_departures`, with `multiHotelOptions: []`).
    // Scoped E-111 resold items publish with `visibilityMode: "backup_standby"` (`Spec 0068`, `AC-2`).
    const existingAutoPkg =
      (existingSync?.publishedPackageId
        ? packageById.get(existingSync.publishedPackageId)
        : undefined) ?? leadPublishedPkg

    const leadOption = pickCheapestPositiveOptionForPackage(pkg)
    const {
      mode,
      value,
      preserveFlatCustomPrices: keepCustomAutoMarkup,
    } = resolveInventoryMarkupRule(
      existingAutoPkg,
      supplier.umrahMarkupMode,
      supplier.umrahMarkupValue
    )

    const sharingNet = toIntOrNull(leadOption.trueNetPkr.sharing)
    const quintNet = toIntOrNull(leadOption.trueNetPkr.quint)
    const quadNet = toIntOrNull(leadOption.trueNetPkr.quad)
    const tripleNet = toIntOrNull(leadOption.trueNetPkr.triple)
    const doubleNet = toIntOrNull(leadOption.trueNetPkr.double)
    const childWithoutBedNet = toIntOrNull(
      leadOption.trueNetPkr.childWithoutBed
    )
    const infantNet = toIntOrNull(leadOption.trueNetPkr.infant)

    const sharingRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.sharingPricePkr
        : computeVendorRetailPricePkr(sharingNet, mode, value)
    const quintRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.quintPricePkr
        : computeVendorRetailPricePkr(quintNet, mode, value)
    const quadRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.quadPricePkr
        : computeVendorRetailPricePkr(quadNet, mode, value)
    const tripleRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.triplePricePkr
        : computeVendorRetailPricePkr(tripleNet, mode, value)
    const doubleRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.doublePricePkr
        : computeVendorRetailPricePkr(doubleNet, mode, value)
    const useSupplierSpecialMarkups = !existingAutoPkg?.hasCustomMarkup
    const childWithoutBedRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.childWithoutBedPricePkr
        : computeVendorCwbRetailPricePkr(
            childWithoutBedNet,
            mode,
            value,
            useSupplierSpecialMarkups ? supplierCwbMarkupValue : null
          )
    const infantRetail =
      keepCustomAutoMarkup && existingAutoPkg
        ? existingAutoPkg.infantPricePkr
        : computeVendorInfantRetailPricePkr(
            infantNet,
            mode,
            value,
            useSupplierSpecialMarkups ? supplierInfantMarkup : undefined
          )

    const resolvedAirline =
      pkg.packageMode === "with_flight"
        ? resolveCleanAirlineIdentity(
            pkg.airlineIataCode,
            pkg.airlineName,
            pkg.outboundFlight?.flightNumber
          )
        : { iataCode: null, name: "Land Only" }

    const resolvedAirlineId =
      pkg.packageMode === "with_flight"
        ? resolveAirlineId(
            airlineByCode,
            airlineByNameLower,
            pkg.airlineIataCode,
            pkg.airlineName,
            pkg.outboundFlight?.flightNumber
          )
        : null

    const leadMakkahCanonical = canonicalizeHotelName(
      "makkah",
      leadOption.makkahHotel.name
    )
    const leadMadinahCanonical = leadOption.madinahHotel
      ? canonicalizeHotelName("madinah", leadOption.madinahHotel.name)
      : null
    const leadMakkahDistanceMeters = coerceVendorDistanceMeters(
      leadOption.makkahHotel.distanceMeters,
      leadMakkahCanonical.extractedDistanceMeters
    )
    const leadMadinahDistanceMeters = leadOption.madinahHotel
      ? coerceVendorDistanceMeters(
          leadOption.madinahHotel.distanceMeters,
          leadMadinahCanonical?.extractedDistanceMeters
        )
      : null
    const leadMakkahOrSimilar = Boolean(
      leadOption.makkahHotel.orSimilar === true || leadMakkahCanonical.orSimilar
    )
    const leadMadinahOrSimilar = Boolean(
      leadOption.madinahHotel &&
        (leadOption.madinahHotel.orSimilar === true ||
          leadMadinahCanonical?.orSimilar)
    )

    const durationDays = resolveVendorDurationDays(pkg)
    const tier = inferPackageTierFromSpecs(
      leadMakkahDistanceMeters,
      leadOption.makkahHotel.stars,
      leadOption.makkahHotel.isShuttle
    )
    const cleanTitle = buildNeutralPackageTitle(pkg, resolvedAirline.name)
    const cleanSectorSummary = sanitizeVendorFreeText(pkg.sectorSummary)
    const highlights = [
      pkg.packageMode === "land_only"
        ? "Land-Only Hotel & Ground Arrangement"
        : `${resolvedAirline.name} (${cleanSectorSummary || `${pkg.gatewayCode}-${pkg.arrivalAirportCode}`})`,
      `${pkg.makkahNights} Nights Makkah · ${pkg.madinahNights} Nights Madinah`,
      buildHaramainHotelHighlight(
        "makkah",
        leadOption.makkahHotel.isShuttle,
        leadMakkahDistanceMeters
      ),
    ]

    const existingSlugBad =
      existingAutoPkg &&
      (VENDOR_PREFIX_SLUG_OR_CODE_RE.test(existingAutoPkg.slug) ||
        VENDOR_SUFFIX_SLUG_RE.test(existingAutoPkg.slug) ||
        hasVendorBrandText(existingAutoPkg.slug))
    const resolvedSlug =
      existingAutoPkg && !existingSlugBad
        ? existingAutoPkg.slug
        : buildNeutralUmrahPackageSlug(supplier.id, pkg, usedPackageSlugs)

    const packageId = existingAutoPkg?.id ?? crypto.randomUUID()
    const cleanMakkahName =
      sanitizeVendorFreeText(leadOption.makkahHotel.name) ||
      leadOption.makkahHotel.name.trim()
    const cleanMadinahName = leadOption.madinahHotel
      ? sanitizeVendorFreeText(leadOption.madinahHotel.name) ||
        leadOption.madinahHotel.name.trim()
      : null
    const resolvedMakkahHotelId =
      hotelSyncResult.resolveHotelId(
        "makkah",
        leadOption.makkahHotel.name,
        leadOption.makkahHotel.vendorHotelRef
      ) ?? null
    const resolvedMadinahHotelId = leadOption.madinahHotel
      ? (hotelSyncResult.resolveHotelId(
          "madinah",
          leadOption.madinahHotel.name,
          leadOption.madinahHotel.vendorHotelRef
        ) ?? null)
      : null

    let effectivePackageIsActive = true
    if (existingAutoPkg) {
      const canReactivate =
        existingSync?.status === "removed_upstream" &&
        !existingAutoPkg.isCuratedInStudio &&
        pkg.seatsAvailable > 0 &&
        (pkg.packageMode === "land_only" ||
          (pkg.outboundFlight?.departureDate ?? todayPktIso) >= todayPktIso)
      effectivePackageIsActive = canReactivate ? true : existingAutoPkg.isActive

      if (supplier.autoUpdatePublishedOnSync) {
        const preserveLockedHotels = existingAutoPkg.lockCuratedHotels === true
        packagesToBulkUpdate.push({
          id: existingAutoPkg.id,
          title: preserveLockedHotels ? existingAutoPkg.title : cleanTitle,
          slug: resolvedSlug,
          tier: preserveLockedHotels ? existingAutoPkg.tier : tier,
          packageMode: pkg.packageMode,
          durationDays,
          makkahNights: pkg.makkahNights,
          madinahNights: pkg.madinahNights,
          airlineId: resolvedAirlineId ?? existingAutoPkg.airlineId ?? null,
          makkahHotelId: preserveLockedHotels
            ? existingAutoPkg.makkahHotelId
            : resolvedMakkahHotelId,
          madinahHotelId: preserveLockedHotels
            ? existingAutoPkg.madinahHotelId
            : resolvedMadinahHotelId,
          makkahHotelNameSnapshot: preserveLockedHotels
            ? existingAutoPkg.makkahHotelNameSnapshot
            : cleanMakkahName,
          makkahDistanceMeters: preserveLockedHotels
            ? existingAutoPkg.makkahDistanceMeters
            : leadMakkahDistanceMeters,
          makkahStars: preserveLockedHotels
            ? existingAutoPkg.makkahStars
            : normalizeHotelStarRating(leadOption.makkahHotel.stars),
          makkahIsShuttle: preserveLockedHotels
            ? existingAutoPkg.makkahIsShuttle
            : leadOption.makkahHotel.isShuttle,
          makkahOrSimilar: preserveLockedHotels
            ? Boolean(existingAutoPkg.makkahOrSimilar)
            : leadMakkahOrSimilar,
          madinahHotelNameSnapshot: preserveLockedHotels
            ? existingAutoPkg.madinahHotelNameSnapshot
            : cleanMadinahName,
          madinahDistanceMeters: preserveLockedHotels
            ? existingAutoPkg.madinahDistanceMeters
            : leadMadinahDistanceMeters,
          madinahStars: preserveLockedHotels
            ? existingAutoPkg.madinahStars
            : normalizeHotelStarRating(leadOption.madinahHotel?.stars),
          madinahIsShuttle: preserveLockedHotels
            ? existingAutoPkg.madinahIsShuttle
            : (leadOption.madinahHotel?.isShuttle ?? false),
          madinahOrSimilar: preserveLockedHotels
            ? Boolean(existingAutoPkg.madinahOrSimilar)
            : leadMadinahOrSimilar,
          stayLegsJson: preserveLockedHotels
            ? (existingAutoPkg.stayLegsJson ?? [])
            : persistedStayLegs,
          inFlightMealIncluded: persistedInFlightMeal,
          hotelMealPlan: preserveLockedHotels
            ? existingAutoPkg.hotelMealPlan
            : persistedHotelMealPlan,
          roomOccupancyRulesJson: persistedRoomOccupancyRules,
          visibilityMode: pkgVisibilityMode,
          includesVisa: pkg.includesVisa,
          includesTransport: pkg.includesTransport,
          includesZiyarat: pkg.includesZiyarat,
          sharingPricePkr: sharingRetail,
          quintPricePkr: quintRetail,
          quadPricePkr: quadRetail,
          triplePricePkr: tripleRetail,
          doublePricePkr: doubleRetail,
          childWithoutBedPricePkr: childWithoutBedRetail,
          infantPricePkr: infantRetail,
          netSharingPkr: sharingNet,
          netQuintPkr: quintNet,
          netQuadPkr: quadNet,
          netTriplePkr: tripleNet,
          netDoublePkr: doubleNet,
          netChildWithoutBedPkr: childWithoutBedNet,
          netInfantPkr: infantNet,
          upstreamSource: pkg.upstreamSource ?? null,
          priceBasis: deriveVendorPriceBasis(
            supplier.vendorAdapter,
            pkg.upstreamSource,
            pkg.packageMode
          ),
          ...(hasExplicitGiftedInclusions
            ? { giftedInclusions: cleanGiftedInclusions }
            : {}),
          highlights: preserveLockedHotels
            ? (existingAutoPkg.highlights ?? [])
            : highlights,
          isActive: effectivePackageIsActive,
        })
        autoUpdatedPackages += 1
      }
    } else {
      newPackagesToInsert.push({
        id: packageId,
        title: cleanTitle,
        slug: resolvedSlug,
        tier,
        packageMode: pkg.packageMode,
        durationDays,
        makkahNights: pkg.makkahNights,
        madinahNights: pkg.madinahNights,
        airlineId: resolvedAirlineId,
        makkahHotelId: resolvedMakkahHotelId,
        madinahHotelId: resolvedMadinahHotelId,
        makkahHotelNameSnapshot: cleanMakkahName,
        makkahDistanceMeters: leadMakkahDistanceMeters,
        makkahStars: normalizeHotelStarRating(leadOption.makkahHotel.stars),
        makkahIsShuttle: leadOption.makkahHotel.isShuttle,
        makkahOrSimilar: leadMakkahOrSimilar,
        madinahHotelNameSnapshot: cleanMadinahName,
        madinahDistanceMeters: leadMadinahDistanceMeters,
        madinahStars: normalizeHotelStarRating(leadOption.madinahHotel?.stars),
        madinahIsShuttle: leadOption.madinahHotel?.isShuttle ?? false,
        madinahOrSimilar: leadMadinahOrSimilar,
        stayLegsJson: persistedStayLegs,
        inFlightMealIncluded: persistedInFlightMeal,
        hotelMealPlan: persistedHotelMealPlan,
        roomOccupancyRulesJson: persistedRoomOccupancyRules,
        visibilityMode: pkgVisibilityMode,
        includesVisa: pkg.includesVisa,
        includesTransport: pkg.includesTransport,
        includesZiyarat: pkg.includesZiyarat,
        sharingPricePkr: sharingRetail,
        quintPricePkr: quintRetail,
        quadPricePkr: quadRetail,
        triplePricePkr: tripleRetail,
        doublePricePkr: doubleRetail,
        childWithoutBedPricePkr: childWithoutBedRetail,
        infantPricePkr: infantRetail,
        supplierId: supplier.id,
        vendorExternalRef: pkg.vendorExternalRef,
        upstreamSource: pkg.upstreamSource ?? null,
        priceBasis: deriveVendorPriceBasis(
          supplier.vendorAdapter,
          pkg.upstreamSource,
          pkg.packageMode
        ),
        netSharingPkr: sharingNet,
        netQuintPkr: quintNet,
        netQuadPkr: quadNet,
        netTriplePkr: tripleNet,
        netDoublePkr: doubleNet,
        netChildWithoutBedPkr: childWithoutBedNet,
        netInfantPkr: infantNet,
        markupMode: mode,
        markupValue: value,
        hasCustomMarkup: false,
        isCuratedInStudio: false,
        lastSyncedAt: now,
        giftedInclusions: cleanGiftedInclusions,
        multiHotelOptions: [],
        highlights,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      })
      autoPublishedPackages += 1
    }

    // Handle linked group_departures row for with_flight packages
    let linkedDepartureId: string | null =
      existingSync?.publishedDepartureId ?? null
    if (
      pkg.packageMode === "with_flight" &&
      pkg.outboundFlight?.departureDate
    ) {
      const existingDepsForPkg = departuresByPackageId.get(packageId) ?? []
      const existingDep =
        (linkedDepartureId
          ? existingDepsForPkg.find((d) => d.id === linkedDepartureId)
          : undefined) ??
        existingDepsForPkg.find(
          (d) => d.vendorExternalRef === pkg.vendorExternalRef
        ) ??
        existingDepsForPkg[0]

      const departureCityId =
        cityByCode.get(pkg.gatewayCode.toUpperCase())?.id ??
        existingDep?.departureCityId ??
        fallbackCityId

      if (departureCityId) {
        const depDate = pkg.outboundFlight.departureDate
        const rawRet = pkg.returnFlight?.departureDate
        const retDate =
          rawRet && rawRet >= depDate
            ? rawRet
            : addDaysToIsoDate(depDate, Math.max(1, durationDays - 1))

        const bookedSeats = existingDep?.bookedSeats ?? 0
        const seatCapacity = computeSyncedTotalSeats({
          existingTotalSeats: existingDep?.totalSeats ?? null,
          bookedSeats,
          previousVendorReportedSeats: existingDep?.vendorReportedSeats ?? null,
          nextVendorSeatsAvailable: pkg.seatsAvailable,
        })
        const forceClosedPkg = existingAutoPkg ? !effectivePackageIsActive : false
        const nextStatus = computeSyncedInventoryStatus({
          seatCapacity,
          bookedSeats,
          currentStatus: existingDep?.status ?? null,
          closedReason: existingDep?.closedReason ?? null,
          departureDateIso: depDate,
          todayPktIso,
          forceClosed: forceClosedPkg,
        })
        const nextClosedReason = resolveSyncedClosedReason({
          nextStatus,
          currentStatus: existingDep?.status ?? null,
          currentClosedReason: existingDep?.closedReason ?? null,
          departureDateIso: depDate,
          todayPktIso,
          forceClosed: forceClosedPkg,
        })

        const flightSummary = [
          `${pkg.outboundFlight.flightNumber} (${depDate}${pkg.outboundFlight.departureTime ? ` ${pkg.outboundFlight.departureTime}` : ""})`,
          pkg.returnFlight
            ? `${pkg.returnFlight.flightNumber} (${retDate}${pkg.returnFlight.departureTime ? ` ${pkg.returnFlight.departureTime}` : ""})`
            : null,
        ]
          .filter(Boolean)
          .join(" / ")

        const baggageAllowance = formatFlightBaggageAllowance(
          pkg.outboundFlight.baggage,
          pkg.returnFlight?.baggage
        )
        const outboundBaggageKg = parseBaggageWeightKg(
          pkg.outboundFlight.baggageKg,
          pkg.outboundFlight.baggage
        )
        const returnBaggageKg = parseBaggageWeightKg(
          pkg.returnFlight?.baggageKg,
          pkg.returnFlight?.baggage
        )
        const depArrivalCode =
          (pkg.arrivalAirportCode || "JED").trim().toUpperCase() || "JED"
        const depStopsCount = normalizeStopsCount(
          pkg.outboundFlight.stops,
          pkg.outboundFlight.isDirect
        )
        const depViaAirportCode = normalizeViaAirportCode(
          pkg.outboundFlight.viaAirportCode,
          depStopsCount
        )
        const depIsDirect =
          pkg.outboundFlight.isDirect !== undefined
            ? pkg.outboundFlight.isDirect && depStopsCount === 0
            : depStopsCount === 0
        const depSegmentsJson = buildPersistedFlightSegmentsJson(
          pkg.outboundFlight.segments,
          pkg.returnFlight?.segments
        )
        const depSeatsPlus = pkg.seatsPlus === true
        const depCanonicalFlightKey =
          buildNormalizedCanonicalFlightKey({
            gatewayCode: pkg.gatewayCode,
            arrivalAirportCode: depArrivalCode,
            outboundDate: depDate,
            returnDate: retDate,
            airlineIataCode: resolvedAirline.iataCode ?? pkg.airlineIataCode,
            outboundFlightNumber: pkg.outboundFlight.flightNumber,
            returnFlightNumber: pkg.returnFlight?.flightNumber ?? null,
            packageMode: "with_flight",
            stopsCount: depStopsCount,
            viaAirportCode: depViaAirportCode,
          }) || null

        const neutralBatchCode = buildNeutralPackageBatchCode(
          supplier.id,
          pkg.vendorExternalRef
        )

        if (existingDep) {
          const existingCodeBad = VENDOR_PREFIX_SLUG_OR_CODE_RE.test(
            existingDep.batchCode
          )
          let resolvedBatchCode = existingDep.batchCode
          if (existingCodeBad) {
            let candidate = neutralBatchCode
            while (usedBatchCodes.has(candidate)) {
              candidate = `ART-UF-${crypto
                .randomBytes(4)
                .toString("hex")
                .toUpperCase()}`
            }
            usedBatchCodes.add(candidate)
            resolvedBatchCode = candidate
          }
          linkedDepartureId = existingDep.id

          if (supplier.autoUpdatePublishedOnSync) {
            departuresToBulkUpdate.push({
              id: existingDep.id,
              batchCode: resolvedBatchCode,
              departureCityId,
              arrivalAirportCode: depArrivalCode,
              canonicalFlightKey: depCanonicalFlightKey,
              departureDate: depDate,
              returnDate: retDate,
              totalSeats: seatCapacity.totalSeats,
              vendorReportedSeats: seatCapacity.vendorReportedSeats,
              status: nextStatus,
              closedReason: nextClosedReason,
              outboundFlightNumber: pkg.outboundFlight.flightNumber,
              outboundTime: pkg.outboundFlight.departureTime ?? null,
              outboundArrivalTime: pkg.outboundFlight.arrivalTime ?? null,
              outboundArrivesNextDay: pkg.outboundFlight.arrivesNextDay === true,
              returnFlightNumber: pkg.returnFlight?.flightNumber ?? null,
              returnTime: pkg.returnFlight?.departureTime ?? null,
              returnArrivalTime: pkg.returnFlight?.arrivalTime ?? null,
              returnArrivesNextDay: pkg.returnFlight?.arrivesNextDay === true,
              flightScheduleSummary: flightSummary,
              routingNote: cleanSectorSummary || null,
              baggageAllowance,
              outboundBaggageKg,
              returnBaggageKg,
              isDirect: depIsDirect,
              stopsCount: depStopsCount,
              viaAirportCode: depViaAirportCode,
              segmentsJson: depSegmentsJson,
              seatsPlus: depSeatsPlus,
            })
          }
        } else {
          let batchCode = neutralBatchCode
          while (usedBatchCodes.has(batchCode)) {
            const candidate = `ART-UF-${buildNeutralIdentityHash(
              supplier.id,
              `${pkg.vendorExternalRef}:${depDate}`
            )
              .slice(0, 8)
              .toUpperCase()}`
            batchCode = usedBatchCodes.has(candidate)
              ? `ART-UF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
              : candidate
          }
          usedBatchCodes.add(batchCode)

          const newDepId = crypto.randomUUID()
          linkedDepartureId = newDepId
          newDeparturesToInsert.push({
            id: newDepId,
            packageId,
            batchCode,
            departureCityId,
            arrivalAirportCode: depArrivalCode,
            canonicalFlightKey: depCanonicalFlightKey,
            departureDate: depDate,
            returnDate: retDate,
            totalSeats: seatCapacity.totalSeats,
            bookedSeats: 0,
            vendorReportedSeats: seatCapacity.vendorReportedSeats,
            status: nextStatus,
            closedReason: nextClosedReason,
            vendorExternalRef: pkg.vendorExternalRef,
            lastSyncedAt: now,
            outboundFlightNumber: pkg.outboundFlight.flightNumber,
            outboundTime: pkg.outboundFlight.departureTime ?? null,
            outboundArrivalTime: pkg.outboundFlight.arrivalTime ?? null,
            outboundArrivesNextDay: pkg.outboundFlight.arrivesNextDay === true,
            returnFlightNumber: pkg.returnFlight?.flightNumber ?? null,
            returnTime: pkg.returnFlight?.departureTime ?? null,
            returnArrivalTime: pkg.returnFlight?.arrivalTime ?? null,
            returnArrivesNextDay: pkg.returnFlight?.arrivesNextDay === true,
            flightScheduleSummary: flightSummary,
            routingNote: cleanSectorSummary || null,
            baggageAllowance,
            outboundBaggageKg,
            returnBaggageKg,
            isDirect: depIsDirect,
            stopsCount: depStopsCount,
            viaAirportCode: depViaAirportCode,
            segmentsJson: depSegmentsJson,
            seatsPlus: depSeatsPlus,
            createdAt: now,
            updatedAt: now,
          })
        }
      }
    }

    syncRowsToUpsert.push({
      supplierId: supplier.id,
      itemKind: "umrah_package",
      vendorExternalRef: pkg.vendorExternalRef,
      flightGroupKey: pkg.flightGroupKey,
      upstreamSource: pkg.upstreamSource ?? null,
      payloadJson: compactedPayload,
      status: "published",
      publishedPackageId: packageId,
      publishedDepartureId: linkedDepartureId,
      publishedTicketId: existingSync?.publishedTicketId ?? null,
      lastSyncedAt: now,
      updatedAt: now,
    })
  }

  for (const ticket of dedupedTickets) {
    const existingSync = existingSyncMap.get(ticket.vendorExternalRef)
    const publishedTicket =
      (existingSync?.publishedTicketId
        ? publishedTicketById.get(existingSync.publishedTicketId)
        : undefined) ?? publishedTicketByRef.get(ticket.vendorExternalRef)
    const isResoldStandbyTkt = isResoldStandbyItem(
      "group_ticket",
      ticket.upstreamSource
    )
    const ticketVisibilityMode = normalizePackageVisibilityMode(
      isResoldStandbyTkt
    )
    const normalizedTicketPayload = buildNormalizedTicketPayloadForStorage(
      ticket,
      ticketCommissionNormalizedByRef.get(ticket.vendorExternalRef) ?? null,
      payload.portalMeta,
      payload.pricingModel
    )

    if (existingSync?.status === "dismissed") {
      syncRowsToUpsert.push({
        supplierId: supplier.id,
        itemKind: "group_ticket",
        vendorExternalRef: ticket.vendorExternalRef,
        flightGroupKey: null,
        upstreamSource: ticket.upstreamSource ?? null,
        payloadJson: normalizedTicketPayload,
        status: "dismissed",
        publishedPackageId: existingSync.publishedPackageId,
        publishedDepartureId: existingSync.publishedDepartureId,
        publishedTicketId: existingSync.publishedTicketId,
        lastSyncedAt: now,
        updatedAt: now,
      })
      continue
    }

    if (!effectiveAutoPublishTickets) {
      const keepPublishedTicketStatus =
        existingSync?.status === "published" &&
        Boolean(existingSync.publishedTicketId)
      syncRowsToUpsert.push({
        supplierId: supplier.id,
        itemKind: "group_ticket",
        vendorExternalRef: ticket.vendorExternalRef,
        flightGroupKey: null,
        upstreamSource: ticket.upstreamSource ?? null,
        payloadJson: normalizedTicketPayload,
        status: keepPublishedTicketStatus ? "published" : "staged",
        publishedPackageId: existingSync?.publishedPackageId ?? null,
        publishedDepartureId: existingSync?.publishedDepartureId ?? null,
        publishedTicketId: keepPublishedTicketStatus
          ? existingSync.publishedTicketId
          : (publishedTicket?.id ?? existingSync?.publishedTicketId ?? null),
        lastSyncedAt: now,
        updatedAt: now,
      })
      if (!keepPublishedTicketStatus) {
        stagedTickets += 1
      }
      continue
    }

    const {
      mode,
      value,
      preserveFlatCustomPrices: keepCustomTicketMarkup,
    } = resolveInventoryMarkupRule(
      publishedTicket,
      supplier.ticketMarkupMode,
      supplier.ticketMarkupValue
    )

    const netAdult = Math.max(1, Math.round(ticket.trueNetPkr.adult))
    const netChild = toIntOrNull(ticket.trueNetPkr.child)
    const netInfant = toIntOrNull(ticket.trueNetPkr.infant)

    const retailAdult =
      keepCustomTicketMarkup && publishedTicket
        ? publishedTicket.adultPricePkr
        : Math.max(1, computeVendorRetailPricePkr(netAdult, mode, value))
    const retailChild =
      keepCustomTicketMarkup && publishedTicket
        ? publishedTicket.childPricePkr
        : computeVendorRetailPricePkr(netChild, mode, value)
    const retailInfant =
      keepCustomTicketMarkup && publishedTicket
        ? publishedTicket.infantPricePkr
        : computeVendorInfantRetailPricePkr(
            netInfant,
            mode,
            value,
            publishedTicket?.hasCustomMarkup ? undefined : supplierInfantMarkup
          )

    const resolvedAirline = resolveCleanAirlineIdentity(
      ticket.airlineIataCode,
      ticket.airlineName,
      ticket.outboundFlightNumber
    )
    const resolvedAirlineId = resolveAirlineId(
      airlineByCode,
      airlineByNameLower,
      ticket.airlineIataCode,
      ticket.airlineName,
      ticket.outboundFlightNumber
    )

    const departureCityId =
      cityByCode.get(ticket.originCode.trim().toUpperCase())?.id ?? null

    const safeReturnDate =
      ticket.isRoundTrip &&
      ticket.returnDate &&
      ticket.returnDate >= ticket.outboundDate
        ? ticket.returnDate
        : null
    const effectiveIsRoundTrip = Boolean(ticket.isRoundTrip && safeReturnDate)
    const cleanBaggage = ticket.baggage
      ? sanitizeVendorFreeText(ticket.baggage) || null
      : null
    const tktOutboundBaggageKg = parseBaggageWeightKg(
      ticket.outboundBaggageKg,
      ticket.baggage
    )
    const tktReturnBaggageKg = parseBaggageWeightKg(ticket.returnBaggageKg, null)
    const tktMealIncluded: boolean | null =
      typeof ticket.mealIncluded === "boolean" ? ticket.mealIncluded : null
    const tktAllowsChildren =
      ticket.adultOnly === true ? false : ticket.allowsChildren !== false
    const tktAllowsInfants =
      ticket.adultOnly === true || ticket.infantPolicy === "not_allowed"
        ? false
        : ticket.allowsInfants !== false
    const tktStopsCount = normalizeStopsCount(ticket.stops, ticket.isDirect)
    const tktViaAirportCode = normalizeViaAirportCode(
      ticket.viaAirportCode,
      tktStopsCount
    )
    const tktIsDirect =
      ticket.isDirect !== undefined
        ? ticket.isDirect && tktStopsCount === 0
        : tktStopsCount === 0
    const tktSegmentsJson = buildPersistedFlightSegmentsJson(
      ticket.outboundSegments,
      ticket.returnSegments
    )
    const tktSeatsPlus = ticket.seatsPlus === true
    const tktCanonicalKey =
      buildCanonicalTicketFlightKey({
        originCode: ticket.originCode,
        destinationCode: ticket.destinationCode,
        outboundDate: ticket.outboundDate,
        returnDate: safeReturnDate,
        isRoundTrip: effectiveIsRoundTrip,
        airlineIataCode: resolvedAirline.iataCode ?? ticket.airlineIataCode,
        outboundFlightNumber: ticket.outboundFlightNumber,
        returnFlightNumber: effectiveIsRoundTrip
          ? ticket.returnFlightNumber
          : null,
        stopsCount: tktStopsCount,
        viaAirportCode: tktViaAirportCode,
      }) || null

    const bookedSeats = publishedTicket?.bookedSeats ?? 0
    const seatCapacity = computeSyncedTotalSeats({
      existingTotalSeats: publishedTicket?.totalSeats ?? null,
      bookedSeats,
      previousVendorReportedSeats: publishedTicket?.vendorReportedSeats ?? null,
      nextVendorSeatsAvailable: ticket.seatsAvailable,
    })

    const canReactivateTicket =
      Boolean(publishedTicket) &&
      existingSync?.status === "removed_upstream" &&
      ticket.seatsAvailable > 0 &&
      ticket.outboundDate >= todayPktIso
    const effectiveTicketIsActive = publishedTicket
      ? canReactivateTicket
        ? true
        : publishedTicket.isActive
      : true

    const nextStatus = computeSyncedInventoryStatus({
      seatCapacity,
      bookedSeats,
      currentStatus: publishedTicket?.status ?? null,
      closedReason: publishedTicket?.closedReason ?? null,
      departureDateIso: ticket.outboundDate,
      todayPktIso,
      forceClosed: publishedTicket ? !effectiveTicketIsActive : false,
    })
    const nextClosedReason = resolveSyncedClosedReason({
      nextStatus,
      currentStatus: publishedTicket?.status ?? null,
      currentClosedReason: publishedTicket?.closedReason ?? null,
      departureDateIso: ticket.outboundDate,
      todayPktIso,
      forceClosed: publishedTicket ? !effectiveTicketIsActive : false,
    })

    if (publishedTicket) {
      const badSlug =
        VENDOR_PREFIX_SLUG_OR_CODE_RE.test(publishedTicket.slug) ||
        VENDOR_SUFFIX_SLUG_RE.test(publishedTicket.slug) ||
        hasVendorBrandText(publishedTicket.slug)
      const badCode = VENDOR_PREFIX_SLUG_OR_CODE_RE.test(
        publishedTicket.ticketCode
      )

      const resolvedSlug = badSlug
        ? buildNeutralTicketSlug(supplier.id, ticket, usedTicketSlugs)
        : publishedTicket.slug
      let resolvedTicketCode = publishedTicket.ticketCode
      if (badCode) {
        let candidate = buildNeutralTicketCode(
          supplier.id,
          ticket.vendorExternalRef
        )
        while (usedTicketCodes.has(candidate)) {
          candidate = `ART-TK-${crypto
            .randomBytes(4)
            .toString("hex")
            .toUpperCase()}`
        }
        usedTicketCodes.add(candidate)
        resolvedTicketCode = candidate
      }

      if (supplier.autoUpdatePublishedOnSync) {
        ticketsToBulkUpdate.push({
          id: publishedTicket.id,
          slug: resolvedSlug,
          ticketCode: resolvedTicketCode,
          canonicalTicketKey: tktCanonicalKey,
          category: ticket.category,
          isRoundTrip: effectiveIsRoundTrip,
          departureCityId:
            departureCityId ?? publishedTicket.departureCityId ?? null,
          originCode: ticket.originCode,
          destinationCode: ticket.destinationCode,
          sector: sanitizeVendorFreeText(ticket.sector) || ticket.sector,
          airlineId: resolvedAirlineId ?? publishedTicket.airlineId ?? null,
          airlineNameSnapshot: resolvedAirline.name,
          outboundFlightNumber: ticket.outboundFlightNumber,
          outboundDate: ticket.outboundDate,
          outboundTime: ticket.outboundTime,
          outboundArrivesNextDay: ticket.outboundArrivesNextDay === true,
          returnFlightNumber: effectiveIsRoundTrip
            ? ticket.returnFlightNumber
            : null,
          returnDate: safeReturnDate,
          returnTime: effectiveIsRoundTrip ? ticket.returnTime : null,
          returnArrivesNextDay: effectiveIsRoundTrip
            ? ticket.returnArrivesNextDay === true
            : false,
          baggageAllowance: cleanBaggage ?? publishedTicket.baggageAllowance,
          outboundBaggageKg: tktOutboundBaggageKg,
          returnBaggageKg: tktReturnBaggageKg,
          mealIncluded: tktMealIncluded,
          allowsChildren: tktAllowsChildren,
          allowsInfants: tktAllowsInfants,
          isDirect: tktIsDirect,
          stopsCount: tktStopsCount,
          viaAirportCode: tktViaAirportCode,
          segmentsJson: tktSegmentsJson,
          seatsPlus: tktSeatsPlus,
          visibilityMode: ticketVisibilityMode,
          totalSeats: seatCapacity.totalSeats,
          vendorReportedSeats: seatCapacity.vendorReportedSeats,
          status: nextStatus,
          closedReason: nextClosedReason,
          adultPricePkr: retailAdult,
          childPricePkr: retailChild,
          infantPricePkr: retailInfant,
          netAdultPkr: netAdult,
          netChildPkr: netChild,
          netInfantPkr: netInfant,
          upstreamSource: ticket.upstreamSource ?? null,
          isActive: effectiveTicketIsActive,
        })
        autoUpdatedTickets += 1
      }

      syncRowsToUpsert.push({
        supplierId: supplier.id,
        itemKind: "group_ticket",
        vendorExternalRef: ticket.vendorExternalRef,
        flightGroupKey: null,
        upstreamSource: ticket.upstreamSource ?? null,
        payloadJson: normalizedTicketPayload,
        status: "published",
        publishedPackageId: existingSync?.publishedPackageId ?? null,
        publishedDepartureId: existingSync?.publishedDepartureId ?? null,
        publishedTicketId: publishedTicket.id,
        lastSyncedAt: now,
        updatedAt: now,
      })
      continue
    }

    // Insert new auto-published group ticket
    const ticketId = crypto.randomUUID()
    const slug = buildNeutralTicketSlug(supplier.id, ticket, usedTicketSlugs)
    let ticketCode = buildNeutralTicketCode(
      supplier.id,
      ticket.vendorExternalRef
    )
    while (usedTicketCodes.has(ticketCode)) {
      const candidate = `ART-TK-${buildNeutralIdentityHash(
        supplier.id,
        `${ticket.vendorExternalRef}:${ticket.outboundDate}`
      )
        .slice(0, 8)
        .toUpperCase()}`
      ticketCode = usedTicketCodes.has(candidate)
        ? `ART-TK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
        : candidate
    }
    usedTicketCodes.add(ticketCode)

    newTicketsToInsert.push({
      id: ticketId,
      slug,
      ticketCode,
      canonicalTicketKey: tktCanonicalKey,
      category: ticket.category,
      isRoundTrip: effectiveIsRoundTrip,
      departureCityId,
      originCode: ticket.originCode,
      destinationCode: ticket.destinationCode,
      sector: sanitizeVendorFreeText(ticket.sector) || ticket.sector,
      airlineId: resolvedAirlineId,
      airlineNameSnapshot: resolvedAirline.name,
      outboundFlightNumber: ticket.outboundFlightNumber,
      outboundDate: ticket.outboundDate,
      outboundTime: ticket.outboundTime,
      outboundArrivesNextDay: ticket.outboundArrivesNextDay === true,
      returnFlightNumber: effectiveIsRoundTrip
        ? ticket.returnFlightNumber
        : null,
      returnDate: safeReturnDate,
      returnTime: effectiveIsRoundTrip ? ticket.returnTime : null,
      returnArrivesNextDay: effectiveIsRoundTrip
        ? ticket.returnArrivesNextDay === true
        : false,
      baggageAllowance: cleanBaggage,
      outboundBaggageKg: tktOutboundBaggageKg,
      returnBaggageKg: tktReturnBaggageKg,
      mealIncluded: tktMealIncluded,
      allowsChildren: tktAllowsChildren,
      allowsInfants: tktAllowsInfants,
      isDirect: tktIsDirect,
      stopsCount: tktStopsCount,
      viaAirportCode: tktViaAirportCode,
      segmentsJson: tktSegmentsJson,
      seatsPlus: tktSeatsPlus,
      visibilityMode: ticketVisibilityMode,
      totalSeats: seatCapacity.totalSeats,
      bookedSeats: 0,
      vendorReportedSeats: seatCapacity.vendorReportedSeats,
      status: nextStatus,
      closedReason: nextClosedReason,
      adultPricePkr: retailAdult,
      childPricePkr: retailChild,
      infantPricePkr: retailInfant,
      supplierId: supplier.id,
      vendorExternalRef: ticket.vendorExternalRef,
      upstreamSource: ticket.upstreamSource ?? null,
      netAdultPkr: netAdult,
      netChildPkr: netChild,
      netInfantPkr: netInfant,
      markupMode: mode,
      markupValue: value,
      hasCustomMarkup: false,
      lastSyncedAt: now,
      isFeatured: false,
      isActive: true,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    })

    syncRowsToUpsert.push({
      supplierId: supplier.id,
      itemKind: "group_ticket",
      vendorExternalRef: ticket.vendorExternalRef,
      flightGroupKey: null,
      upstreamSource: ticket.upstreamSource ?? null,
      payloadJson: normalizedTicketPayload,
      status: "published",
      publishedPackageId: null,
      publishedDepartureId: null,
      publishedTicketId: ticketId,
      lastSyncedAt: now,
      updatedAt: now,
    })
    autoPublishedTickets += 1
  }

  // Persist quarantined rows into vendor_sync_items without mutating linked live inventory (Spec 0063 AC-3)
  for (const qItem of quarantinedItemsToPersist) {
    const existingSync = existingSyncMap.get(qItem.vendorExternalRef)
    if (existingSync?.status === "dismissed") {
      continue
    }
    syncRowsToUpsert.push({
      supplierId: supplier.id,
      itemKind: qItem.itemKind,
      vendorExternalRef: qItem.vendorExternalRef,
      flightGroupKey: qItem.flightGroupKey,
      upstreamSource: qItem.upstreamSource,
      payloadJson: qItem.payloadJson,
      status: "quarantined",
      publishedPackageId: existingSync?.publishedPackageId ?? null,
      publishedDepartureId: existingSync?.publishedDepartureId ?? null,
      publishedTicketId: existingSync?.publishedTicketId ?? null,
      lastSyncedAt: now,
      updatedAt: now,
    })
  }

  // Execute batched inserts & updates in FK-safe order before vendor_sync_items upsert
  for (const batch of chunkArray(newPackagesToInsert, BULK_INSERT_CHUNK_SIZE)) {
    await tx.insert(schema.groupPackages).values(batch)
  }
  await applyAutoPublishPackageUpdatesTx(tx, packagesToBulkUpdate, now)

  for (const batch of chunkArray(
    newDeparturesToInsert,
    BULK_INSERT_CHUNK_SIZE
  )) {
    await tx.insert(schema.groupDepartures).values(batch)
  }
  await applyAutoPublishDepartureUpdatesTx(tx, departuresToBulkUpdate, now)

  for (const batch of chunkArray(newTicketsToInsert, BULK_INSERT_CHUNK_SIZE)) {
    await tx.insert(schema.groupTickets).values(batch)
  }
  await applyAutoPublishTicketUpdatesTx(tx, ticketsToBulkUpdate, now)

  await bulkUpsertVendorSyncItemsTx(tx, syncRowsToUpsert)

  let closedMissingPackages = 0
  let liveClosedMissingPackages = 0
  let closedMissingDepartures = 0
  let closedMissingTickets = 0
  let liveClosedMissingTickets = 0

  // Independent per-vertical reconciliation (`Spec 0068`, `AC-4`):
  // - Never allows a 0-item wipe unless `explicitEmptyPackageScope` / `explicitEmptyTicketScope` is asserted.
  // - Reconciles missing `vendor_sync_items` (`removed_upstream`) even when per-kind auto-publish is disabled
  //   (e.g., SkyPass `autoPublishPackages === false`), while ONLY mutating live `group_packages`/`group_departures`
  //   or `group_tickets` when the corresponding `effectiveAutoPublish*` flag is `true`.
  // - Bulk-updates departures, packages, and tickets via `UPDATE ... FROM (VALUES ...)`.
  if (payload.reconciliation) {
    const rec = payload.reconciliation
    const reconcileWithFlight = rec.reconcileWithFlight !== false
    const reconcileLandOnly = rec.reconcileLandOnly !== false
    const reconcileTickets = rec.reconcileTickets !== false
    const explicitEmptyPackageScope = rec.explicitEmptyPackageScope === true
    const explicitEmptyTicketScope = rec.explicitEmptyTicketScope === true

    // Merge existing sync items with rows just upserted in this call
    const effectiveSyncItemsByRef = new Map<string, ExistingSyncMeta>()
    for (const row of existingSyncRows) {
      effectiveSyncItemsByRef.set(row.vendorExternalRef, row)
    }
    for (const row of syncRowsToUpsert) {
      const prev = effectiveSyncItemsByRef.get(row.vendorExternalRef)
      effectiveSyncItemsByRef.set(row.vendorExternalRef, {
        id: prev?.id ?? "",
        itemKind: row.itemKind,
        vendorExternalRef: row.vendorExternalRef,
        flightGroupKey: row.flightGroupKey ?? null,
        upstreamSource: row.upstreamSource ?? null,
        payloadJson: row.payloadJson ?? null,
        status: row.status ?? "staged",
        publishedPackageId: row.publishedPackageId ?? null,
        publishedDepartureId: row.publishedDepartureId ?? null,
        publishedTicketId: row.publishedTicketId ?? null,
      })
    }

    const activePackageRefs = rec.activePackageRefs
    if (
      Array.isArray(activePackageRefs) &&
      (activePackageRefs.length > 0 || explicitEmptyPackageScope) &&
      (reconcileWithFlight || reconcileLandOnly)
    ) {
      const activePkgRefSet = new Set<string>(activePackageRefs)
      for (const p of dedupedPackages) {
        activePkgRefSet.add(p.vendorExternalRef)
        for (const opt of p.hotelOptions ?? []) {
          activePkgRefSet.add(opt.optionRef)
        }
      }

      const activeParentFlightGroupKeys = new Set<string>()
      for (const p of dedupedPackages) {
        if (p.flightGroupKey) {
          activeParentFlightGroupKeys.add(p.flightGroupKey)
        }
      }
      const activeChildOptionRefsFromParents = new Set<string>()
      const activePublishedPackageIds = new Set<string>()

      // Hydrate payloadJson ONLY for active parent package sync items needed to preserve child optionRefs
      const activeParentSyncIdsToLoad: string[] = []
      for (const item of effectiveSyncItemsByRef.values()) {
        if (item.itemKind !== "umrah_package") continue
        if (activePkgRefSet.has(item.vendorExternalRef)) {
          if (item.flightGroupKey) {
            activeParentFlightGroupKeys.add(item.flightGroupKey)
          }
          if (item.publishedPackageId) {
            activePublishedPackageIds.add(item.publishedPackageId)
          }
          if (item.payloadJson) {
            for (const opt of expandVendorPayloadHotelOptions(
              item.payloadJson
            )) {
              activeChildOptionRefsFromParents.add(opt.optionRef)
            }
          } else if (item.id) {
            activeParentSyncIdsToLoad.push(item.id)
          }
        }
      }
      for (const idBatch of chunkArray(
        activeParentSyncIdsToLoad,
        BULK_UPDATE_CHUNK_SIZE
      )) {
        const parentRows = await tx
          .select({
            vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
            payloadJson: schema.vendorSyncItems.payloadJson,
          })
          .from(schema.vendorSyncItems)
          .where(inArray(schema.vendorSyncItems.id, idBatch))
        for (const pr of parentRows) {
          if (!pr.payloadJson) continue
          const metaItem = effectiveSyncItemsByRef.get(pr.vendorExternalRef)
          if (metaItem) {
            metaItem.payloadJson = pr.payloadJson
          }
          for (const opt of expandVendorPayloadHotelOptions(pr.payloadJson)) {
            activeChildOptionRefsFromParents.add(opt.optionRef)
          }
        }
      }

      for (const item of effectiveSyncItemsByRef.values()) {
        if (item.itemKind !== "umrah_package") continue
        if (
          item.flightGroupKey &&
          activeParentFlightGroupKeys.has(item.flightGroupKey) &&
          item.publishedPackageId
        ) {
          activePublishedPackageIds.add(item.publishedPackageId)
        }
      }

      const closedPackageIds = new Set<string>()

      if (effectiveAutoPublishPackages) {
        const depsMap = new Map<
          string,
          Array<typeof schema.groupDepartures.$inferSelect>
        >()
        for (const dep of existingDepartures) {
          const list = depsMap.get(dep.packageId) ?? []
          list.push(dep)
          depsMap.set(dep.packageId, list)
        }

        const recDepClosures: Array<{
          id: string
          status: "sold_out" | "closed"
          closedReason: InventoryClosedReason | null
          totalSeats: number
        }> = []
        const recPkgDeactivations: string[] = []

        for (const gp of existingGroupPackages) {
          if (gp.supplierId !== supplier.id || !gp.vendorExternalRef) continue
          if (gp.packageMode === "with_flight" && !reconcileWithFlight) continue
          if (gp.packageMode === "land_only" && !reconcileLandOnly) continue

          const primaryStillActive =
            activePkgRefSet.has(gp.vendorExternalRef) ||
            activeChildOptionRefsFromParents.has(gp.vendorExternalRef)
          const anyMultiStillActive = (gp.multiHotelOptions ?? []).some((opt) =>
            opt.vendorExternalRef
              ? activePkgRefSet.has(opt.vendorExternalRef) ||
                activeChildOptionRefsFromParents.has(opt.vendorExternalRef)
              : false
          )
          const linkedSyncStillActive = activePublishedPackageIds.has(gp.id)

          if (
            primaryStillActive ||
            anyMultiStillActive ||
            linkedSyncStillActive
          ) {
            continue
          }

          const depsForGp = depsMap.get(gp.id) ?? []
          for (const dep of depsForGp) {
            if (dep.status !== "open" && dep.status !== "filling_fast") continue
            const nextStatus: "sold_out" | "closed" =
              dep.bookedSeats > 0 ? "sold_out" : "closed"
            const nextTotalSeats = Math.max(dep.bookedSeats, 1)
            const nextClosedReason: InventoryClosedReason | null =
              dep.bookedSeats > 0 ? null : "vendor_missing"
            recDepClosures.push({
              id: dep.id,
              status: nextStatus,
              closedReason: nextClosedReason,
              totalSeats: nextTotalSeats,
            })
            dep.status = nextStatus
            dep.closedReason = nextClosedReason
            dep.vendorReportedSeats = 0
            dep.totalSeats = nextTotalSeats
            closedMissingDepartures += 1
            closedPackageIds.add(gp.id)
          }

          const hasOpenDepartureLeft = depsForGp.some(
            (d) => d.status === "open" || d.status === "filling_fast"
          )
          // BUG-12: Childless with_flight packages (including curated ones) deactivate cleanly when zero open departures remain.
          if (
            gp.isActive &&
            (gp.packageMode === "land_only" ||
              (gp.packageMode === "with_flight" && !hasOpenDepartureLeft))
          ) {
            recPkgDeactivations.push(gp.id)
            gp.isActive = false
            closedPackageIds.add(gp.id)
          }
        }

        if (recDepClosures.length > 0) {
          if (!supportsTxExecute(tx)) {
            for (const d of recDepClosures) {
              await tx
                .update(schema.groupDepartures)
                .set({
                  status: d.status,
                  closedReason: d.closedReason,
                  vendorReportedSeats: 0,
                  totalSeats: d.totalSeats,
                  updatedAt: now,
                })
                .where(eq(schema.groupDepartures.id, d.id))
            }
          } else {
            for (const batch of chunkArray(
              recDepClosures,
              BULK_UPDATE_CHUNK_SIZE
            )) {
              const valuesSql = sql.join(
                batch.map(
                  (d) => sql`(
                    ${d.id}::uuid,
                    ${d.status}::group_departure_status,
                    ${d.closedReason}::inventory_closed_reason,
                    ${d.totalSeats}::integer
                  )`
                ),
                sql`, `
              )
              await executeTxSql(
                tx,
                sql`
                  UPDATE group_departures AS gd
                  SET
                    status = v.status,
                    closed_reason = v.closed_reason,
                    vendor_reported_seats = 0,
                    total_seats = v.total_seats,
                    updated_at = ${nowIso}::timestamptz
                  FROM (VALUES ${valuesSql}) AS v(
                    id, status, closed_reason, total_seats
                  )
                  WHERE gd.id = v.id
                `
              )
            }
          }
        }

        if (recPkgDeactivations.length > 0) {
          for (const batch of chunkArray(
            recPkgDeactivations,
            BULK_UPDATE_CHUNK_SIZE
          )) {
            await tx
              .update(schema.groupPackages)
              .set({ isActive: false, updatedAt: now })
              .where(inArray(schema.groupPackages.id, batch))
          }
        }

        liveClosedMissingPackages = closedPackageIds.size
      }

      // When only one package mode is being reconciled, hydrate payloadJson for unlinked
      // candidate missing sync items so staged `land_only` rows are never misclassified as `with_flight`.
      if (reconcileWithFlight !== reconcileLandOnly) {
        const unlinkedMissingSyncIdsToLoad: string[] = []
        for (const item of effectiveSyncItemsByRef.values()) {
          if (
            item.itemKind !== "umrah_package" ||
            !item.id ||
            item.status === "dismissed" ||
            item.status === "removed_upstream" ||
            item.status === "quarantined"
          ) {
            continue
          }
          if (
            activePkgRefSet.has(item.vendorExternalRef) ||
            activeChildOptionRefsFromParents.has(item.vendorExternalRef)
          ) {
            continue
          }
          if (item.publishedPackageId && packageById.has(item.publishedPackageId)) {
            continue
          }
          if (!item.payloadJson) {
            unlinkedMissingSyncIdsToLoad.push(item.id)
          }
        }
        for (const idBatch of chunkArray(
          unlinkedMissingSyncIdsToLoad,
          BULK_UPDATE_CHUNK_SIZE
        )) {
          const unlinkedRows = await tx
            .select({
              vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
              payloadJson: schema.vendorSyncItems.payloadJson,
            })
            .from(schema.vendorSyncItems)
            .where(inArray(schema.vendorSyncItems.id, idBatch))
          for (const ur of unlinkedRows) {
            if (!ur.payloadJson) continue
            const metaItem = effectiveSyncItemsByRef.get(ur.vendorExternalRef)
            if (metaItem) {
              metaItem.payloadJson = ur.payloadJson
            }
          }
        }
      }

      const missingSyncIds: string[] = []
      let uncountedMissingPkgSyncCount = 0
      for (const item of effectiveSyncItemsByRef.values()) {
        if (
          item.itemKind !== "umrah_package" ||
          !item.id ||
          item.status === "dismissed" ||
          item.status === "removed_upstream" ||
          item.status === "quarantined"
        ) {
          continue
        }
        const linkedPkg = item.publishedPackageId
          ? packageById.get(item.publishedPackageId)
          : undefined
        const itemMode =
          linkedPkg?.packageMode === "land_only" ||
          item.payloadJson?.packageMode === "land_only"
            ? "land_only"
            : "with_flight"
        if (itemMode === "with_flight" && !reconcileWithFlight) continue
        if (itemMode === "land_only" && !reconcileLandOnly) continue
        if (
          activePkgRefSet.has(item.vendorExternalRef) ||
          activeChildOptionRefsFromParents.has(item.vendorExternalRef)
        ) {
          continue
        }
        missingSyncIds.push(item.id)
        if (
          !item.publishedPackageId ||
          !closedPackageIds.has(item.publishedPackageId)
        ) {
          uncountedMissingPkgSyncCount += 1
        }
      }
      for (const batch of chunkArray(missingSyncIds, BULK_UPDATE_CHUNK_SIZE)) {
        await tx
          .update(schema.vendorSyncItems)
          .set({ status: "removed_upstream", updatedAt: now })
          .where(inArray(schema.vendorSyncItems.id, batch))
      }

      closedMissingPackages =
        liveClosedMissingPackages + uncountedMissingPkgSyncCount
    }

    const activeTicketRefs = rec.activeTicketRefs
    if (
      Array.isArray(activeTicketRefs) &&
      (activeTicketRefs.length > 0 || explicitEmptyTicketScope) &&
      reconcileTickets
    ) {
      const activeTktRefSet = new Set<string>(activeTicketRefs)
      for (const t of dedupedTickets) {
        activeTktRefSet.add(t.vendorExternalRef)
      }

      const closedTicketIds = new Set<string>()

      if (effectiveAutoPublishTickets) {
        const recTktClosures: Array<{
          id: string
          status: "sold_out" | "closed"
          closedReason: InventoryClosedReason | null
          totalSeats: number
          isActive: boolean
        }> = []

        for (const tkt of existingTickets) {
          if (tkt.supplierId !== supplier.id || !tkt.vendorExternalRef) continue
          if (activeTktRefSet.has(tkt.vendorExternalRef)) continue
          if (tkt.status !== "open" && tkt.status !== "filling_fast") continue

          const nextStatus: "sold_out" | "closed" =
            tkt.bookedSeats > 0 ? "sold_out" : "closed"
          const nextTotalSeats = Math.max(tkt.bookedSeats, 1)
          const nextClosedReason: InventoryClosedReason | null =
            tkt.bookedSeats > 0 ? null : "vendor_missing"
          recTktClosures.push({
            id: tkt.id,
            status: nextStatus,
            closedReason: nextClosedReason,
            totalSeats: nextTotalSeats,
            isActive: nextStatus === "closed" ? false : tkt.isActive,
          })
          closedTicketIds.add(tkt.id)
        }

        if (recTktClosures.length > 0) {
          if (!supportsTxExecute(tx)) {
            for (const t of recTktClosures) {
              await tx
                .update(schema.groupTickets)
                .set({
                  status: t.status,
                  closedReason: t.closedReason,
                  isActive: t.isActive,
                  vendorReportedSeats: 0,
                  totalSeats: t.totalSeats,
                  updatedAt: now,
                })
                .where(eq(schema.groupTickets.id, t.id))
            }
          } else {
            for (const batch of chunkArray(
              recTktClosures,
              BULK_UPDATE_CHUNK_SIZE
            )) {
              const valuesSql = sql.join(
                batch.map(
                  (t) => sql`(
                    ${t.id}::uuid,
                    ${t.status}::group_departure_status,
                    ${t.closedReason}::inventory_closed_reason,
                    ${t.totalSeats}::integer,
                    ${t.isActive}::boolean
                  )`
                ),
                sql`, `
              )
              await executeTxSql(
                tx,
                sql`
                  UPDATE group_tickets AS gt
                  SET
                    status = v.status,
                    closed_reason = v.closed_reason,
                    vendor_reported_seats = 0,
                    total_seats = v.total_seats,
                    is_active = v.is_active,
                    updated_at = ${nowIso}::timestamptz
                  FROM (VALUES ${valuesSql}) AS v(
                    id, status, closed_reason, total_seats, is_active
                  )
                  WHERE gt.id = v.id
                `
              )
            }
          }
        }

        liveClosedMissingTickets = closedTicketIds.size
      }

      const missingTktSyncIds: string[] = []
      let uncountedMissingTktSyncCount = 0
      for (const item of effectiveSyncItemsByRef.values()) {
        if (
          item.itemKind !== "group_ticket" ||
          !item.id ||
          item.status === "dismissed" ||
          item.status === "removed_upstream" ||
          item.status === "quarantined"
        ) {
          continue
        }
        if (activeTktRefSet.has(item.vendorExternalRef)) {
          continue
        }
        missingTktSyncIds.push(item.id)
        if (
          !item.publishedTicketId ||
          !closedTicketIds.has(item.publishedTicketId)
        ) {
          uncountedMissingTktSyncCount += 1
        }
      }
      for (const batch of chunkArray(
        missingTktSyncIds,
        BULK_UPDATE_CHUNK_SIZE
      )) {
        await tx
          .update(schema.vendorSyncItems)
          .set({ status: "removed_upstream", updatedAt: now })
          .where(inArray(schema.vendorSyncItems.id, batch))
      }

      closedMissingTickets =
        liveClosedMissingTickets + uncountedMissingTktSyncCount
    }
  }

  // Auto-supersede resold reseller/consolidator rows to `backup_standby` whenever an active
  // direct originator publishes/updates live inventory (`Spec 0068` / `Spec 0071` E-111 cutover).
  // Strictly scoped by `resoldStagingScopes`: tickets -> `saer_mcp` & `tfc_mcp`;
  // Umrah packages -> `tfc_mcp` ONLY (never touching SAER's Umrah packages).
  let autoSupersededStandbyPackages = 0
  let autoSupersededStandbyTickets = 0
  const directVendorEntry =
    findVendorRegistryEntry(supplier.vendorAdapter) ??
    findVendorRegistryEntry(payload.vendor)
  if (
    supplier.isActive !== false &&
    directVendorEntry &&
    directVendorEntry.supplierTier === "direct" &&
    directVendorEntry.resoldUpstreamAliases.length > 0
  ) {
    const directUpstreamAliases = [...directVendorEntry.resoldUpstreamAliases]
    if (autoPublishedTickets > 0 || autoUpdatedTickets > 0) {
      const ticketSupersedeResult = await supersedeResoldGroupTicketsTx(tx, {
        upstreamSources: directUpstreamAliases,
        skipRevisionBump: true,
      })
      autoSupersededStandbyTickets =
        ticketSupersedeResult.switchedToStandbyTickets
    }
    if (autoPublishedPackages > 0 || autoUpdatedPackages > 0) {
      const packageSupersedeResult = await supersedeResoldUmrahPackagesTx(tx, {
        upstreamSources: directUpstreamAliases,
        skipRevisionBump: true,
      })
      autoSupersededStandbyPackages =
        packageSupersedeResult.switchedToStandbyPackages
    }
  }

  const liveInventoryMutated =
    autoPublishedPackages > 0 ||
    autoUpdatedPackages > 0 ||
    autoPublishedTickets > 0 ||
    autoUpdatedTickets > 0 ||
    autoSupersededStandbyPackages > 0 ||
    autoSupersededStandbyTickets > 0 ||
    liveClosedMissingPackages > 0 ||
    closedMissingDepartures > 0 ||
    liveClosedMissingTickets > 0 ||
    hotelSyncResult.syncedHotels > 0 ||
    hotelSyncResult.syncedCatalogRates > 0
  if (liveInventoryMutated) {
    clearGlobalFlightMatrixCacheDirect()
    if (!skipRevisionBump) {
      await bumpInventoryRevisionTx(tx)
    }
  }

  return {
    vendor: payload.vendor,
    supplierId: supplier.id,
    supplierName: supplier.name,
    stagedPackages,
    stagedPackageOptions,
    autoUpdatedPackages,
    autoPublishedPackages,
    stagedTickets,
    autoUpdatedTickets,
    autoPublishedTickets,
    syncedHotels: hotelSyncResult.syncedHotels,
    syncedCatalogRates: hotelSyncResult.syncedCatalogRates,
    seededCities,
    seededAirlines,
    closedMissingPackages,
    closedMissingDepartures,
    closedMissingTickets,
    quarantinedCount,
    quarantinedRefs,
    autoPublishPackages: effectiveAutoPublishPackages,
    autoPublishTickets: effectiveAutoPublishTickets,
    ...(quarantinedSamples.length > 0 ? { quarantinedSamples } : {}),
    ...(ingestionWarnings.length > 0 ? { warnings: ingestionWarnings } : {}),
  }
}

const AUTO_PUBLISH_KEYSET_BATCH_SIZE = 100

/**
 * Reusable keyset-batched backfill helper (`Spec 0032` + `Spec 0046` + `Spec 0068` `AC-4`):
 * 1. On first batch (`!cursor && normalizeExistingPrefixes`), scrubs `hotels.location_notes`
 *    containing `"Synced via ..."` into clean road names or `NULL`.
 * 2. Keyset-batches strictly `WHERE status = 'staged'` (`ORDER BY id ASC`, `id > cursor`,
 *    `LIMIT maxItems + 1`), persisting all Migration `0014` & `0016` columns, applying
 *    per-supplier `cwbMarkupValue`/`infantMarkup*` overrides, scoped `E-111` `backup_standby`
 *    visibility, and batch-scoped uniqueness lookups (zero global table scans when `!shouldRunPrefixCleanup`).
 * 3. On first batch (`!cursor && normalizeExistingPrefixes`), normalizes legacy supplier prefixes
 *    and vendor brand names on existing slugs/codes.
 */
export async function autoPublishStagedSyncItemsTx(
  tx: TransactionClient,
  options?: {
    supplierId?: string
    itemKind?: "umrah_package" | "group_ticket"
    maxItems?: number
    cursor?: string
    normalizeExistingPrefixes?: boolean
  }
): Promise<AutoPublishBackfillSummary> {
  const safeMaxItems = Math.max(
    1,
    Math.min(500, Math.floor(options?.maxItems ?? AUTO_PUBLISH_KEYSET_BATCH_SIZE))
  )
  const cursor = options?.cursor?.trim() || undefined
  const shouldRunPrefixCleanup =
    options?.normalizeExistingPrefixes !== false && !cursor
  const now = new Date()
  const todayPktIso = getTodayPktIsoDate()

  // 1. Load suppliers and acquire advisory locks (including `hotels`) in canonical sorted order
  // BEFORE mutating `hotels.location_notes` or reading uniqueness indexes (L5-08, Spec 0063).
  const rawSupplierRows = options?.supplierId
    ? await tx
        .select()
        .from(schema.suppliers)
        .where(eq(schema.suppliers.id, options.supplierId))
    : await tx.select().from(schema.suppliers)

  const supplierRows = [...rawSupplierRows].sort((a, b) => {
    const keyA = adapterToVendorKey(a.vendorAdapter) ?? a.slug
    const keyB = adapterToVendorKey(b.vendorAdapter) ?? b.slug
    return keyA < keyB ? -1 : keyA > keyB ? 1 : 0
  })
  const supplierById = new Map(supplierRows.map((s) => [s.id, s]))

  const lockVendorKeys = Array.from(
    new Set([
      "hotels",
      ...supplierRows.map(
        (supplier) => adapterToVendorKey(supplier.vendorAdapter) ?? supplier.slug
      ),
    ])
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))

  for (const lockVendorKey of lockVendorKeys) {
    await executeTxSql(
      tx,
      sql`SELECT pg_advisory_xact_lock(hashtext(${`alramlah:vendor-sync:${lockVendorKey}`}))`
    )
  }

  // 2. Scrub hotels.location_notes containing 'Synced via' only on initial prefix-cleanup pass
  let cleanedHotels = 0
  if (shouldRunPrefixCleanup) {
    const dirtyHotels = await tx
      .select({
        id: schema.hotels.id,
        locationNotes: schema.hotels.locationNotes,
      })
      .from(schema.hotels)
      .where(sql`${schema.hotels.locationNotes} ILIKE '%synced via%'`)

    const hotelCleanRows = dirtyHotels.map((h) => ({
      id: h.id,
      locationNotes: scrubLegacySyncedLocationNotes(h.locationNotes),
    }))
    cleanedHotels = hotelCleanRows.length

    if (
      hotelCleanRows.length > 0 &&
      (hotelCleanRows.length <= 5 || !supportsTxExecute(tx))
    ) {
      for (const h of hotelCleanRows) {
        await tx
          .update(schema.hotels)
          .set({ locationNotes: h.locationNotes, updatedAt: now })
          .where(eq(schema.hotels.id, h.id))
      }
    } else if (hotelCleanRows.length > 5) {
      const nowIso = now.toISOString()
      for (const batch of chunkArray(hotelCleanRows, BULK_UPDATE_CHUNK_SIZE)) {
        const valuesSql = sql.join(
          batch.map((h) => sql`(${h.id}::uuid, ${h.locationNotes}::text)`),
          sql`, `
        )
        await executeTxSql(
          tx,
          sql`
            UPDATE hotels AS ht
            SET
              location_notes = v.location_notes,
              updated_at = ${nowIso}::timestamptz
            FROM (VALUES ${valuesSql}) AS v(id, location_notes)
            WHERE ht.id = v.id
          `
        )
      }
    }
  }

  // Load small reference catalogs (`departure_cities`, `airlines`)
  const [cityRows, airlineRows] = await Promise.all([
    tx.select().from(schema.departureCities),
    tx.select().from(schema.airlines),
  ])

  const cityByCode = new Map(
    cityRows.map((c) => [c.airportCode.trim().toUpperCase(), c])
  )
  const airlineByCode = new Map(
    airlineRows.map((a) => [a.iataCode.trim().toUpperCase(), a])
  )
  const airlineByName = new Map(
    airlineRows.map((a) => [a.name.trim().toLowerCase(), a])
  )

  let fallbackCityId =
    cityByCode.get("LHE")?.id ?? Array.from(cityByCode.values())[0]?.id ?? null

  let publishedPackages = 0
  let publishedTickets = 0
  let normalizedSlugs = 0
  let seededCities = 0
  let seededAirlines = 0

  // Resolve active direct adapters for scoped E-111 backup_standby detection
  const hasResoldScopeSupplier = supplierRows.some(
    (s) =>
      hasResoldStagingScope(s.vendorAdapter, "umrah_package") ||
      hasResoldStagingScope(s.vendorAdapter, "group_ticket")
  )
  const requiredDirectAdapters: VendorAdapter[] = Array.from(
    new Set<VendorAdapter>(Object.values(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP))
  )
  const activeDirectAdapterSet = new Set<VendorAdapter>()
  if (hasResoldScopeSupplier && requiredDirectAdapters.length > 0) {
    if (!options?.supplierId) {
      for (const s of supplierRows) {
        if (
          s.isActive === true &&
          requiredDirectAdapters.includes(s.vendorAdapter)
        ) {
          activeDirectAdapterSet.add(s.vendorAdapter)
        }
      }
    } else {
      const activeRows = await tx
        .select({
          id: schema.suppliers.id,
          vendorAdapter: schema.suppliers.vendorAdapter,
          isActive: schema.suppliers.isActive,
        })
        .from(schema.suppliers)
        .where(
          and(
            inArray(schema.suppliers.vendorAdapter, requiredDirectAdapters),
            eq(schema.suppliers.isActive, true)
          )
        )
      for (const row of activeRows) {
        if (row.isActive === true) {
          activeDirectAdapterSet.add(row.vendorAdapter)
        }
      }
    }
  }

  const isResoldStandbyForSupplier = (
    adapter: VendorAdapter,
    itemKind: "umrah_package" | "group_ticket",
    upstreamSource: string | null | undefined
  ): boolean => {
    if (!hasResoldStagingScope(adapter, itemKind)) return false
    const directAdapter = getRequiredDirectAdapterForUpstream(upstreamSource)
    return directAdapter !== null && activeDirectAdapterSet.has(directAdapter)
  }

  // 3. Keyset-batched staged query: strictly `WHERE status = 'staged'` + optional filters (`LIMIT maxItems + 1`)
  const stagedConditions = [eq(schema.vendorSyncItems.status, "staged")]
  if (options?.supplierId) {
    stagedConditions.push(
      eq(schema.vendorSyncItems.supplierId, options.supplierId)
    )
  }
  if (options?.itemKind) {
    stagedConditions.push(eq(schema.vendorSyncItems.itemKind, options.itemKind))
  }
  if (cursor) {
    stagedConditions.push(gt(schema.vendorSyncItems.id, cursor))
  }

  const rawSyncRows: Array<typeof schema.vendorSyncItems.$inferSelect> = await tx
    .select()
    .from(schema.vendorSyncItems)
    .where(and(...stagedConditions))
    .orderBy(asc(schema.vendorSyncItems.id))
    .limit(safeMaxItems + 1)

  const hasMore = rawSyncRows.length > safeMaxItems
  const pageRows = hasMore ? rawSyncRows.slice(0, safeMaxItems) : rawSyncRows
  const nextCursor =
    hasMore && pageRows.length > 0 ? pageRows[pageRows.length - 1]!.id : null

  const parsedPackages: Array<{
    syncRow: typeof schema.vendorSyncItems.$inferSelect
    supplier: typeof schema.suppliers.$inferSelect
    pkg: AlRamlahVendorSyncPackageV2
  }> = []
  const parsedTickets: Array<{
    syncRow: typeof schema.vendorSyncItems.$inferSelect
    supplier: typeof schema.suppliers.$inferSelect
    ticket: AlRamlahVendorSyncTicketV2
  }> = []

  for (const row of pageRows) {
    if (row.status !== "staged") continue
    const supplier = supplierById.get(row.supplierId)
    if (!supplier) continue

    if (row.itemKind === "umrah_package") {
      const pkg = parseStagedPackagePayload(row.payloadJson)
      if (!pkg) continue
      if (evaluatePackageQuarantineReason(pkg, todayPktIso) !== null) {
        continue
      }
      parsedPackages.push({ syncRow: row, supplier, pkg })
    } else if (row.itemKind === "group_ticket") {
      const ticket = parseStagedTicketPayload(row.payloadJson)
      if (!ticket) continue
      if (evaluateTicketQuarantineReason(ticket, todayPktIso) !== null) {
        continue
      }
      parsedTickets.push({ syncRow: row, supplier, ticket })
    }
  }

  if (parsedPackages.length > 0 || parsedTickets.length > 0) {
    const seededBatch = await seedMissingCitiesAndAirlinesTx(
      tx,
      parsedPackages.map((p) => p.pkg),
      parsedTickets.map((t) => t.ticket),
      cityByCode,
      airlineByCode,
      airlineByName
    )
    seededCities += seededBatch.seededCities
    seededAirlines += seededBatch.seededAirlines

    if (!fallbackCityId) {
      fallbackCityId =
        cityByCode.get("LHE")?.id ??
        Array.from(cityByCode.values())[0]?.id ??
        null
    }

    // Batch-scoped existing row lookup (no full-table scans!)
    const batchSupplierIds = Array.from(
      new Set([
        ...parsedPackages.map((p) => p.supplier.id),
        ...parsedTickets.map((t) => t.supplier.id),
      ])
    )
    const batchPkgRefs = Array.from(
      new Set(parsedPackages.map((p) => p.pkg.vendorExternalRef))
    )
    const batchPublishedPkgIds = Array.from(
      new Set(
        parsedPackages
          .map((p) => p.syncRow.publishedPackageId)
          .filter((id): id is string => Boolean(id))
      )
    )
    const batchTktRefs = Array.from(
      new Set(parsedTickets.map((t) => t.ticket.vendorExternalRef))
    )
    const batchPublishedTktIds = Array.from(
      new Set(
        parsedTickets
          .map((t) => t.syncRow.publishedTicketId)
          .filter((id): id is string => Boolean(id))
      )
    )

    const existingBatchPackages: Array<{
      id: string
      supplierId: string | null
      vendorExternalRef: string | null
      slug: string
      title: string
      durationDays: number
      isActive: boolean
    }> = []
    if (batchPkgRefs.length > 0 || batchPublishedPkgIds.length > 0) {
      const pkgPredicates = []
      if (batchPublishedPkgIds.length > 0) {
        pkgPredicates.push(inArray(schema.groupPackages.id, batchPublishedPkgIds))
      }
      if (batchSupplierIds.length > 0 && batchPkgRefs.length > 0) {
        pkgPredicates.push(
          and(
            inArray(schema.groupPackages.supplierId, batchSupplierIds),
            inArray(schema.groupPackages.vendorExternalRef, batchPkgRefs)
          )
        )
      }
      if (pkgPredicates.length > 0) {
        const rows = await tx
          .select({
            id: schema.groupPackages.id,
            supplierId: schema.groupPackages.supplierId,
            vendorExternalRef: schema.groupPackages.vendorExternalRef,
            slug: schema.groupPackages.slug,
            title: schema.groupPackages.title,
            durationDays: schema.groupPackages.durationDays,
            isActive: schema.groupPackages.isActive,
          })
          .from(schema.groupPackages)
          .where(
            pkgPredicates.length === 1 ? pkgPredicates[0]! : or(...pkgPredicates)
          )
        existingBatchPackages.push(...rows)
      }
    }

    const packageById = new Map(existingBatchPackages.map((p) => [p.id, p]))
    const packageBySupplierRef = new Map<
      string,
      (typeof existingBatchPackages)[number]
    >()
    for (const gp of existingBatchPackages) {
      if (gp.supplierId && gp.vendorExternalRef) {
        packageBySupplierRef.set(`${gp.supplierId}::${gp.vendorExternalRef}`, gp)
      }
    }

    const matchedExistingPkgIds = existingBatchPackages.map((p) => p.id)
    const existingBatchDeps =
      matchedExistingPkgIds.length > 0
        ? await tx
            .select({
              id: schema.groupDepartures.id,
              packageId: schema.groupDepartures.packageId,
              batchCode: schema.groupDepartures.batchCode,
              vendorExternalRef: schema.groupDepartures.vendorExternalRef,
            })
            .from(schema.groupDepartures)
            .where(inArray(schema.groupDepartures.packageId, matchedExistingPkgIds))
        : []

    const depByPackageId = new Map<
      string,
      Array<(typeof existingBatchDeps)[number]>
    >()
    for (const dep of existingBatchDeps) {
      const list = depByPackageId.get(dep.packageId) ?? []
      list.push(dep)
      depByPackageId.set(dep.packageId, list)
    }

    const existingBatchTickets: Array<{
      id: string
      supplierId: string | null
      vendorExternalRef: string | null
      slug: string
      ticketCode: string
      originCode: string
      destinationCode: string
      outboundFlightNumber: string
      outboundDate: string
    }> = []
    if (batchTktRefs.length > 0 || batchPublishedTktIds.length > 0) {
      const tktPredicates = []
      if (batchPublishedTktIds.length > 0) {
        tktPredicates.push(inArray(schema.groupTickets.id, batchPublishedTktIds))
      }
      if (batchSupplierIds.length > 0 && batchTktRefs.length > 0) {
        tktPredicates.push(
          and(
            inArray(schema.groupTickets.supplierId, batchSupplierIds),
            inArray(schema.groupTickets.vendorExternalRef, batchTktRefs)
          )
        )
      }
      if (tktPredicates.length > 0) {
        const rows = await tx
          .select({
            id: schema.groupTickets.id,
            supplierId: schema.groupTickets.supplierId,
            vendorExternalRef: schema.groupTickets.vendorExternalRef,
            slug: schema.groupTickets.slug,
            ticketCode: schema.groupTickets.ticketCode,
            originCode: schema.groupTickets.originCode,
            destinationCode: schema.groupTickets.destinationCode,
            outboundFlightNumber: schema.groupTickets.outboundFlightNumber,
            outboundDate: schema.groupTickets.outboundDate,
          })
          .from(schema.groupTickets)
          .where(
            tktPredicates.length === 1 ? tktPredicates[0]! : or(...tktPredicates)
          )
        existingBatchTickets.push(...rows)
      }
    }

    const ticketById = new Map(existingBatchTickets.map((t) => [t.id, t]))
    const ticketBySupplierRef = new Map<
      string,
      (typeof existingBatchTickets)[number]
    >()
    for (const t of existingBatchTickets) {
      if (t.supplierId && t.vendorExternalRef) {
        ticketBySupplierRef.set(`${t.supplierId}::${t.vendorExternalRef}`, t)
      }
    }

    // Batch-scoped candidate uniqueness checks (strictly via IN arrays)
    const candidatePkgSlugs = new Set<string>()
    const candidateBatchCodes = new Set<string>()
    for (const { supplier, pkg } of parsedPackages) {
      candidatePkgSlugs.add(buildNeutralUmrahPackageSlug(supplier.id, pkg))
      if (pkg.packageMode === "with_flight" && pkg.outboundFlight?.departureDate) {
        candidateBatchCodes.add(
          buildNeutralPackageBatchCode(supplier.id, pkg.vendorExternalRef)
        )
      }
    }
    const candidateTktSlugs = new Set<string>()
    const candidateTktCodes = new Set<string>()
    for (const { supplier, ticket } of parsedTickets) {
      candidateTktSlugs.add(buildNeutralTicketSlug(supplier.id, ticket))
      candidateTktCodes.add(
        buildNeutralTicketCode(supplier.id, ticket.vendorExternalRef)
      )
    }

    const [collidingPkgSlugs, collidingBatchCodes, collidingTktSlugs, collidingTktCodes] =
      await Promise.all([
        candidatePkgSlugs.size > 0
          ? tx
              .select({ slug: schema.groupPackages.slug })
              .from(schema.groupPackages)
              .where(
                inArray(schema.groupPackages.slug, Array.from(candidatePkgSlugs))
              )
          : Promise.resolve([]),
        candidateBatchCodes.size > 0
          ? tx
              .select({ batchCode: schema.groupDepartures.batchCode })
              .from(schema.groupDepartures)
              .where(
                inArray(
                  schema.groupDepartures.batchCode,
                  Array.from(candidateBatchCodes)
                )
              )
          : Promise.resolve([]),
        candidateTktSlugs.size > 0
          ? tx
              .select({ slug: schema.groupTickets.slug })
              .from(schema.groupTickets)
              .where(
                inArray(schema.groupTickets.slug, Array.from(candidateTktSlugs))
              )
          : Promise.resolve([]),
        candidateTktCodes.size > 0
          ? tx
              .select({ ticketCode: schema.groupTickets.ticketCode })
              .from(schema.groupTickets)
              .where(
                inArray(
                  schema.groupTickets.ticketCode,
                  Array.from(candidateTktCodes)
                )
              )
          : Promise.resolve([]),
      ])

    const usedPackageSlugs = new Set<string>(
      collidingPkgSlugs.map((r) => r.slug)
    )
    const usedBatchCodes = new Set<string>(
      collidingBatchCodes.map((r) => r.batchCode)
    )
    const usedTicketSlugs = new Set<string>(collidingTktSlugs.map((r) => r.slug))
    const usedTicketCodes = new Set<string>(
      collidingTktCodes.map((r) => r.ticketCode)
    )

    // Sync canonical hotels per supplier present in parsedPackages
    const hotelSyncBySupplierId = new Map<
      string,
      Awaited<ReturnType<typeof syncCanonicalHotelsAndCatalogRatesTx>>
    >()
    const packagesBySupplierId = new Map<string, AlRamlahVendorSyncPackageV2[]>()
    for (const entry of parsedPackages) {
      const list = packagesBySupplierId.get(entry.supplier.id) ?? []
      list.push(entry.pkg)
      packagesBySupplierId.set(entry.supplier.id, list)
    }
    for (const [supId, supPkgs] of packagesBySupplierId.entries()) {
      const sup = supplierById.get(supId)
      if (!sup || supPkgs.length === 0) continue
      const vendorKey = adapterToVendorKey(sup.vendorAdapter) ?? "saer"
      const synced = await syncCanonicalHotelsAndCatalogRatesTx(
        tx,
        sup,
        getVendorAdapterMetadata(vendorKey),
        {
          packages: supPkgs,
          calculatorCatalog: undefined,
        },
        now
      )
      hotelSyncBySupplierId.set(supId, synced)
    }

    const newPackagesToInsert: Array<typeof schema.groupPackages.$inferInsert> =
      []
    const newDeparturesToInsert: Array<
      typeof schema.groupDepartures.$inferInsert
    > = []
    const newTicketsToInsert: Array<typeof schema.groupTickets.$inferInsert> =
      []
    const syncItemsToUpdate: Array<{
      id: string
      publishedPackageId: string | null
      publishedDepartureId: string | null
      publishedTicketId: string | null
    }> = []

    for (const { syncRow, supplier, pkg } of parsedPackages) {
      const batchHotelSync = hotelSyncBySupplierId.get(supplier.id) ?? null
      const supplierInfantMarkup: SupplierInfantMarkupOverride = {
        mode: supplier.infantMarkupMode,
        value: supplier.infantMarkupValue,
      }
      const supplierCwbMarkupValue = supplier.cwbMarkupValue ?? null
      const isResoldStandbyPkg = isResoldStandbyForSupplier(
        supplier.vendorAdapter,
        "umrah_package",
        pkg.upstreamSource ?? syncRow.upstreamSource
      )
      const pkgVisibilityMode =
        normalizePackageVisibilityMode(isResoldStandbyPkg)
      const persistedStayLegs = buildPersistedStayLegs(pkg.stays)
      const persistedInFlightMeal =
        typeof pkg.outboundFlight?.mealIncluded === "boolean"
          ? pkg.outboundFlight.mealIncluded
          : null
      const persistedHotelMealPlan = normalizeHotelMealPlanValue(
        pkg.hotelMealPlan
      )
      const persistedRoomOccupancyRules = buildPersistedRoomOccupancyRules(
        pkg.roomOccupancyRules
      )

      const resolvedAirline =
        pkg.packageMode === "with_flight"
          ? resolveCleanAirlineIdentity(
              pkg.airlineIataCode,
              pkg.airlineName,
              pkg.outboundFlight?.flightNumber
            )
          : { iataCode: null, name: "Land Only" }

      const resolvedAirlineId =
        pkg.packageMode === "with_flight"
          ? resolveAirlineId(
              airlineByCode,
              airlineByName,
              pkg.airlineIataCode,
              pkg.airlineName,
              pkg.outboundFlight?.flightNumber
            )
          : null

      const buildDepartureInsert = (
        packageId: string,
        durationDays: number,
        forceClosed: boolean
      ): typeof schema.groupDepartures.$inferInsert | null => {
        if (
          pkg.packageMode !== "with_flight" ||
          !pkg.outboundFlight?.departureDate
        ) {
          return null
        }
        const cityId =
          cityByCode.get(pkg.gatewayCode.toUpperCase())?.id ?? fallbackCityId
        if (!cityId) return null

        const depDate = pkg.outboundFlight.departureDate
        const rawRet = pkg.returnFlight?.departureDate
        const retDate =
          rawRet && rawRet >= depDate
            ? rawRet
            : addDaysToIsoDate(depDate, Math.max(1, durationDays - 1))

        let batchCode = buildNeutralPackageBatchCode(
          supplier.id,
          pkg.vendorExternalRef
        )
        while (usedBatchCodes.has(batchCode)) {
          const candidate = `ART-UF-${buildNeutralIdentityHash(
            supplier.id,
            `${pkg.vendorExternalRef}:${depDate}`
          )
            .slice(0, 8)
            .toUpperCase()}`
          batchCode = usedBatchCodes.has(candidate)
            ? `ART-UF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
            : candidate
        }
        usedBatchCodes.add(batchCode)

        const depId = crypto.randomUUID()
        const depCapacity = computeSyncedTotalSeats({
          nextVendorSeatsAvailable: pkg.seatsAvailable,
        })
        const nextDepStatus = computeSyncedInventoryStatus({
          seatCapacity: depCapacity,
          bookedSeats: 0,
          departureDateIso: depDate,
          todayPktIso,
          forceClosed,
        })
        const depArrivalCode =
          (pkg.arrivalAirportCode || "JED").trim().toUpperCase() || "JED"
        const depStopsCount = normalizeStopsCount(
          pkg.outboundFlight.stops,
          pkg.outboundFlight.isDirect
        )
        const depViaAirportCode = normalizeViaAirportCode(
          pkg.outboundFlight.viaAirportCode,
          depStopsCount
        )
        const depIsDirect =
          pkg.outboundFlight.isDirect !== undefined
            ? pkg.outboundFlight.isDirect && depStopsCount === 0
            : depStopsCount === 0
        const depSegmentsJson = buildPersistedFlightSegmentsJson(
          pkg.outboundFlight.segments,
          pkg.returnFlight?.segments
        )
        const depCanonicalFlightKey =
          buildNormalizedCanonicalFlightKey({
            gatewayCode: pkg.gatewayCode,
            arrivalAirportCode: depArrivalCode,
            outboundDate: depDate,
            returnDate: retDate,
            airlineIataCode: resolvedAirline.iataCode ?? pkg.airlineIataCode,
            outboundFlightNumber: pkg.outboundFlight.flightNumber,
            returnFlightNumber: pkg.returnFlight?.flightNumber ?? null,
            packageMode: "with_flight",
            stopsCount: depStopsCount,
            viaAirportCode: depViaAirportCode,
          }) || null

        return {
          id: depId,
          packageId,
          batchCode,
          departureCityId: cityId,
          arrivalAirportCode: depArrivalCode,
          canonicalFlightKey: depCanonicalFlightKey,
          departureDate: depDate,
          returnDate: retDate,
          totalSeats: depCapacity.totalSeats,
          bookedSeats: 0,
          vendorReportedSeats: depCapacity.vendorReportedSeats,
          status: nextDepStatus,
          closedReason: resolveSyncedClosedReason({
            nextStatus: nextDepStatus,
            departureDateIso: depDate,
            todayPktIso,
            forceClosed,
          }),
          vendorExternalRef: pkg.vendorExternalRef,
          lastSyncedAt: now,
          outboundFlightNumber: pkg.outboundFlight.flightNumber,
          outboundTime: pkg.outboundFlight.departureTime ?? null,
          outboundArrivalTime: pkg.outboundFlight.arrivalTime ?? null,
          outboundArrivesNextDay: pkg.outboundFlight.arrivesNextDay === true,
          returnFlightNumber: pkg.returnFlight?.flightNumber ?? null,
          returnTime: pkg.returnFlight?.departureTime ?? null,
          returnArrivalTime: pkg.returnFlight?.arrivalTime ?? null,
          returnArrivesNextDay: pkg.returnFlight?.arrivesNextDay === true,
          flightScheduleSummary: [
            `${pkg.outboundFlight.flightNumber} (${depDate}${pkg.outboundFlight.departureTime ? ` ${pkg.outboundFlight.departureTime}` : ""})`,
            pkg.returnFlight
              ? `${pkg.returnFlight.flightNumber} (${retDate}${pkg.returnFlight.departureTime ? ` ${pkg.returnFlight.departureTime}` : ""})`
              : null,
          ]
            .filter(Boolean)
            .join(" / "),
          routingNote: sanitizeVendorFreeText(pkg.sectorSummary) || null,
          baggageAllowance: formatFlightBaggageAllowance(
            pkg.outboundFlight.baggage,
            pkg.returnFlight?.baggage
          ),
          outboundBaggageKg: parseBaggageWeightKg(
            pkg.outboundFlight.baggageKg,
            pkg.outboundFlight.baggage
          ),
          returnBaggageKg: parseBaggageWeightKg(
            pkg.returnFlight?.baggageKg,
            pkg.returnFlight?.baggage
          ),
          isDirect: depIsDirect,
          stopsCount: depStopsCount,
          viaAirportCode: depViaAirportCode,
          segmentsJson: depSegmentsJson,
          seatsPlus: pkg.seatsPlus === true,
          createdAt: now,
          updatedAt: now,
        }
      }

      const existingPkg =
        (syncRow.publishedPackageId
          ? packageById.get(syncRow.publishedPackageId)
          : undefined) ??
        packageBySupplierRef.get(`${supplier.id}::${pkg.vendorExternalRef}`)

      if (existingPkg) {
        const deps = depByPackageId.get(existingPkg.id) ?? []
        let depId = syncRow.publishedDepartureId ?? deps[0]?.id ?? null

        if (!depId) {
          const insertedDep = buildDepartureInsert(
            existingPkg.id,
            resolveVendorDurationDays(pkg),
            !existingPkg.isActive
          )
          if (insertedDep && insertedDep.id) {
            depId = insertedDep.id
            newDeparturesToInsert.push(insertedDep)
            const depList = depByPackageId.get(existingPkg.id) ?? []
            depList.push({
              id: insertedDep.id,
              packageId: existingPkg.id,
              batchCode: insertedDep.batchCode,
              vendorExternalRef: pkg.vendorExternalRef,
            })
            depByPackageId.set(existingPkg.id, depList)
          }
        }

        syncItemsToUpdate.push({
          id: syncRow.id,
          publishedPackageId: existingPkg.id,
          publishedDepartureId: depId,
          publishedTicketId: null,
        })
        continue
      }

      const leadOpt = pickCheapestPositiveOptionForPackage(pkg)
      const mode = supplier.umrahMarkupMode
      const value = supplier.umrahMarkupValue

      const sharingNet = toIntOrNull(leadOpt.trueNetPkr.sharing)
      const quintNet = toIntOrNull(leadOpt.trueNetPkr.quint)
      const quadNet = toIntOrNull(leadOpt.trueNetPkr.quad)
      const tripleNet = toIntOrNull(leadOpt.trueNetPkr.triple)
      const doubleNet = toIntOrNull(leadOpt.trueNetPkr.double)
      const childWithoutBedNet = toIntOrNull(leadOpt.trueNetPkr.childWithoutBed)
      const infantNet = toIntOrNull(leadOpt.trueNetPkr.infant)

      const leadMakkahCanonical = canonicalizeHotelName(
        "makkah",
        leadOpt.makkahHotel.name
      )
      const leadMadinahCanonical = leadOpt.madinahHotel
        ? canonicalizeHotelName("madinah", leadOpt.madinahHotel.name)
        : null
      const leadMakkahDist = coerceVendorDistanceMeters(
        leadOpt.makkahHotel.distanceMeters,
        leadMakkahCanonical.extractedDistanceMeters
      )
      const leadMadinahDist = leadOpt.madinahHotel
        ? coerceVendorDistanceMeters(
            leadOpt.madinahHotel.distanceMeters,
            leadMadinahCanonical?.extractedDistanceMeters
          )
        : null
      const leadMakkahOrSimilar = Boolean(
        leadOpt.makkahHotel.orSimilar === true || leadMakkahCanonical.orSimilar
      )
      const leadMadinahOrSimilar = Boolean(
        leadOpt.madinahHotel &&
          (leadOpt.madinahHotel.orSimilar === true ||
            leadMadinahCanonical?.orSimilar)
      )

      const durationDays = resolveVendorDurationDays(pkg)
      const pkgId = crypto.randomUUID()
      const slug = buildNeutralUmrahPackageSlug(
        supplier.id,
        pkg,
        usedPackageSlugs
      )
      const title = buildNeutralPackageTitle(pkg, resolvedAirline.name)
      const cleanSectorSummary = sanitizeVendorFreeText(pkg.sectorSummary)
      const cleanMakkahName =
        sanitizeVendorFreeText(leadOpt.makkahHotel.name) ||
        leadOpt.makkahHotel.name.trim()
      const cleanMadinahName = leadOpt.madinahHotel
        ? sanitizeVendorFreeText(leadOpt.madinahHotel.name) ||
          leadOpt.madinahHotel.name.trim()
        : null

      newPackagesToInsert.push({
        id: pkgId,
        title,
        slug,
        tier: inferPackageTierFromSpecs(
          leadMakkahDist,
          leadOpt.makkahHotel.stars,
          leadOpt.makkahHotel.isShuttle
        ),
        packageMode: pkg.packageMode,
        durationDays,
        makkahNights: pkg.makkahNights,
        madinahNights: pkg.madinahNights,
        airlineId: resolvedAirlineId,
        makkahHotelId:
          batchHotelSync?.resolveHotelId(
            "makkah",
            leadOpt.makkahHotel.name,
            leadOpt.makkahHotel.vendorHotelRef
          ) ?? null,
        madinahHotelId: leadOpt.madinahHotel
          ? (batchHotelSync?.resolveHotelId(
              "madinah",
              leadOpt.madinahHotel.name,
              leadOpt.madinahHotel.vendorHotelRef
            ) ?? null)
          : null,
        makkahHotelNameSnapshot: cleanMakkahName,
        makkahDistanceMeters: leadMakkahDist,
        makkahStars: normalizeHotelStarRating(leadOpt.makkahHotel.stars),
        makkahIsShuttle: leadOpt.makkahHotel.isShuttle,
        makkahOrSimilar: leadMakkahOrSimilar,
        madinahHotelNameSnapshot: cleanMadinahName,
        madinahDistanceMeters: leadMadinahDist,
        madinahStars: normalizeHotelStarRating(leadOpt.madinahHotel?.stars),
        madinahIsShuttle: leadOpt.madinahHotel?.isShuttle ?? false,
        madinahOrSimilar: leadMadinahOrSimilar,
        stayLegsJson: persistedStayLegs,
        inFlightMealIncluded: persistedInFlightMeal,
        hotelMealPlan: persistedHotelMealPlan,
        roomOccupancyRulesJson: persistedRoomOccupancyRules,
        visibilityMode: pkgVisibilityMode,
        includesVisa: pkg.includesVisa,
        includesTransport: pkg.includesTransport,
        includesZiyarat: pkg.includesZiyarat,
        sharingPricePkr: computeVendorRetailPricePkr(sharingNet, mode, value),
        quintPricePkr: computeVendorRetailPricePkr(quintNet, mode, value),
        quadPricePkr: computeVendorRetailPricePkr(quadNet, mode, value),
        triplePricePkr: computeVendorRetailPricePkr(tripleNet, mode, value),
        doublePricePkr: computeVendorRetailPricePkr(doubleNet, mode, value),
        childWithoutBedPricePkr: computeVendorCwbRetailPricePkr(
          childWithoutBedNet,
          mode,
          value,
          supplierCwbMarkupValue
        ),
        infantPricePkr: computeVendorInfantRetailPricePkr(
          infantNet,
          mode,
          value,
          supplierInfantMarkup
        ),
        supplierId: supplier.id,
        vendorExternalRef: pkg.vendorExternalRef,
        upstreamSource: pkg.upstreamSource ?? null,
        priceBasis: deriveVendorPriceBasis(
          supplier.vendorAdapter,
          pkg.upstreamSource,
          pkg.packageMode
        ),
        netSharingPkr: sharingNet,
        netQuintPkr: quintNet,
        netQuadPkr: quadNet,
        netTriplePkr: tripleNet,
        netDoublePkr: doubleNet,
        netChildWithoutBedPkr: childWithoutBedNet,
        netInfantPkr: infantNet,
        markupMode: mode,
        markupValue: value,
        hasCustomMarkup: false,
        isCuratedInStudio: false,
        lastSyncedAt: now,
        giftedInclusions: sanitizeGiftedInclusions(pkg.giftedInclusions),
        multiHotelOptions: [],
        highlights: [
          pkg.packageMode === "land_only"
            ? "Land-Only Hotel & Ground Arrangement"
            : `${resolvedAirline.name} (${cleanSectorSummary || `${pkg.gatewayCode}-${pkg.arrivalAirportCode}`})`,
          `${pkg.makkahNights} Nights Makkah · ${pkg.madinahNights} Nights Madinah`,
          buildHaramainHotelHighlight(
            "makkah",
            leadOpt.makkahHotel.isShuttle,
            leadMakkahDist
          ),
        ],
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      })

      const newPkgIndexRow = {
        id: pkgId,
        supplierId: supplier.id,
        vendorExternalRef: pkg.vendorExternalRef,
        slug,
        title,
        durationDays,
        isActive: true,
      }
      packageById.set(pkgId, newPkgIndexRow)
      packageBySupplierRef.set(
        `${supplier.id}::${pkg.vendorExternalRef}`,
        newPkgIndexRow
      )

      let depId: string | null = null
      const insertedDep = buildDepartureInsert(pkgId, durationDays, false)
      if (insertedDep && insertedDep.id) {
        depId = insertedDep.id
        newDeparturesToInsert.push(insertedDep)
        depByPackageId.set(pkgId, [
          {
            id: insertedDep.id,
            packageId: pkgId,
            batchCode: insertedDep.batchCode,
            vendorExternalRef: pkg.vendorExternalRef,
          },
        ])
      }

      syncItemsToUpdate.push({
        id: syncRow.id,
        publishedPackageId: pkgId,
        publishedDepartureId: depId,
        publishedTicketId: null,
      })
      publishedPackages += 1
    }

    for (const { syncRow, supplier, ticket } of parsedTickets) {
      const existingTicket =
        (syncRow.publishedTicketId
          ? ticketById.get(syncRow.publishedTicketId)
          : undefined) ??
        ticketBySupplierRef.get(`${supplier.id}::${ticket.vendorExternalRef}`)

      if (existingTicket) {
        syncItemsToUpdate.push({
          id: syncRow.id,
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: existingTicket.id,
        })
        continue
      }

      const mode = supplier.ticketMarkupMode
      const value = supplier.ticketMarkupValue
      const supplierInfantMarkup: SupplierInfantMarkupOverride = {
        mode: supplier.infantMarkupMode,
        value: supplier.infantMarkupValue,
      }
      const isResoldStandbyTkt = isResoldStandbyForSupplier(
        supplier.vendorAdapter,
        "group_ticket",
        ticket.upstreamSource ?? syncRow.upstreamSource
      )
      const ticketVisibilityMode =
        normalizePackageVisibilityMode(isResoldStandbyTkt)

      const netAdult = Math.max(1, Math.round(ticket.trueNetPkr.adult))
      const netChild = toIntOrNull(ticket.trueNetPkr.child)
      const netInfant = toIntOrNull(ticket.trueNetPkr.infant)
      const retailAdult = Math.max(
        1,
        computeVendorRetailPricePkr(netAdult, mode, value)
      )
      const retailChild = computeVendorRetailPricePkr(netChild, mode, value)
      const retailInfant = computeVendorInfantRetailPricePkr(
        netInfant,
        mode,
        value,
        supplierInfantMarkup
      )

      const resolvedAirline = resolveCleanAirlineIdentity(
        ticket.airlineIataCode,
        ticket.airlineName,
        ticket.outboundFlightNumber
      )
      const resolvedAirlineId = resolveAirlineId(
        airlineByCode,
        airlineByName,
        ticket.airlineIataCode,
        ticket.airlineName,
        ticket.outboundFlightNumber
      )

      const departureCityId =
        cityByCode.get(ticket.originCode.trim().toUpperCase())?.id ?? null

      const safeReturnDate =
        ticket.isRoundTrip &&
        ticket.returnDate &&
        ticket.returnDate >= ticket.outboundDate
          ? ticket.returnDate
          : null
      const effectiveIsRoundTrip = Boolean(ticket.isRoundTrip && safeReturnDate)
      const cleanBaggage = ticket.baggage
        ? sanitizeVendorFreeText(ticket.baggage) || null
        : null
      const tktOutboundBaggageKg = parseBaggageWeightKg(
        ticket.outboundBaggageKg,
        ticket.baggage
      )
      const tktReturnBaggageKg = parseBaggageWeightKg(
        ticket.returnBaggageKg,
        null
      )
      const tktMealIncluded: boolean | null =
        typeof ticket.mealIncluded === "boolean" ? ticket.mealIncluded : null
      const tktAllowsChildren =
        ticket.adultOnly === true ? false : ticket.allowsChildren !== false
      const tktAllowsInfants =
        ticket.adultOnly === true || ticket.infantPolicy === "not_allowed"
          ? false
          : ticket.allowsInfants !== false
      const tktStopsCount = normalizeStopsCount(ticket.stops, ticket.isDirect)
      const tktViaAirportCode = normalizeViaAirportCode(
        ticket.viaAirportCode,
        tktStopsCount
      )
      const tktIsDirect =
        ticket.isDirect !== undefined
          ? ticket.isDirect && tktStopsCount === 0
          : tktStopsCount === 0
      const tktSegmentsJson = buildPersistedFlightSegmentsJson(
        ticket.outboundSegments,
        ticket.returnSegments
      )
      const tktCanonicalKey =
        buildCanonicalTicketFlightKey({
          originCode: ticket.originCode,
          destinationCode: ticket.destinationCode,
          outboundDate: ticket.outboundDate,
          returnDate: safeReturnDate,
          isRoundTrip: effectiveIsRoundTrip,
          airlineIataCode: resolvedAirline.iataCode ?? ticket.airlineIataCode,
          outboundFlightNumber: ticket.outboundFlightNumber,
          returnFlightNumber: effectiveIsRoundTrip
            ? ticket.returnFlightNumber
            : null,
          stopsCount: tktStopsCount,
          viaAirportCode: tktViaAirportCode,
        }) || null

      const ticketId = crypto.randomUUID()
      const slug = buildNeutralTicketSlug(supplier.id, ticket, usedTicketSlugs)
      let ticketCode = buildNeutralTicketCode(
        supplier.id,
        ticket.vendorExternalRef
      )
      while (usedTicketCodes.has(ticketCode)) {
        const candidate = `ART-TK-${buildNeutralIdentityHash(
          supplier.id,
          `${ticket.vendorExternalRef}:${ticket.outboundDate}`
        )
          .slice(0, 8)
          .toUpperCase()}`
        ticketCode = usedTicketCodes.has(candidate)
          ? `ART-TK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`
          : candidate
      }
      usedTicketCodes.add(ticketCode)

      const newTktCapacity = computeSyncedTotalSeats({
        nextVendorSeatsAvailable: ticket.seatsAvailable,
      })
      const nextTicketStatus = computeSyncedInventoryStatus({
        seatCapacity: newTktCapacity,
        bookedSeats: 0,
        departureDateIso: ticket.outboundDate,
        todayPktIso,
      })

      newTicketsToInsert.push({
        id: ticketId,
        slug,
        ticketCode,
        canonicalTicketKey: tktCanonicalKey,
        category: ticket.category,
        isRoundTrip: effectiveIsRoundTrip,
        departureCityId,
        originCode: ticket.originCode,
        destinationCode: ticket.destinationCode,
        sector: sanitizeVendorFreeText(ticket.sector) || ticket.sector,
        airlineId: resolvedAirlineId,
        airlineNameSnapshot: resolvedAirline.name,
        outboundFlightNumber: ticket.outboundFlightNumber,
        outboundDate: ticket.outboundDate,
        outboundTime: ticket.outboundTime,
        outboundArrivesNextDay: ticket.outboundArrivesNextDay === true,
        returnFlightNumber: effectiveIsRoundTrip
          ? ticket.returnFlightNumber
          : null,
        returnDate: safeReturnDate,
        returnTime: effectiveIsRoundTrip ? ticket.returnTime : null,
        returnArrivesNextDay: effectiveIsRoundTrip
          ? ticket.returnArrivesNextDay === true
          : false,
        baggageAllowance: cleanBaggage,
        outboundBaggageKg: tktOutboundBaggageKg,
        returnBaggageKg: tktReturnBaggageKg,
        mealIncluded: tktMealIncluded,
        allowsChildren: tktAllowsChildren,
        allowsInfants: tktAllowsInfants,
        isDirect: tktIsDirect,
        stopsCount: tktStopsCount,
        viaAirportCode: tktViaAirportCode,
        segmentsJson: tktSegmentsJson,
        seatsPlus: ticket.seatsPlus === true,
        visibilityMode: ticketVisibilityMode,
        totalSeats: newTktCapacity.totalSeats,
        bookedSeats: 0,
        vendorReportedSeats: newTktCapacity.vendorReportedSeats,
        status: nextTicketStatus,
        closedReason: resolveSyncedClosedReason({
          nextStatus: nextTicketStatus,
          departureDateIso: ticket.outboundDate,
          todayPktIso,
        }),
        adultPricePkr: retailAdult,
        childPricePkr: retailChild,
        infantPricePkr: retailInfant,
        supplierId: supplier.id,
        vendorExternalRef: ticket.vendorExternalRef,
        upstreamSource: ticket.upstreamSource ?? null,
        netAdultPkr: netAdult,
        netChildPkr: netChild,
        netInfantPkr: netInfant,
        markupMode: mode,
        markupValue: value,
        hasCustomMarkup: false,
        lastSyncedAt: now,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
      })

      const newTicketIndexRow = {
        id: ticketId,
        supplierId: supplier.id,
        vendorExternalRef: ticket.vendorExternalRef,
        slug,
        ticketCode,
        originCode: ticket.originCode,
        destinationCode: ticket.destinationCode,
        outboundFlightNumber: ticket.outboundFlightNumber,
        outboundDate: ticket.outboundDate,
      }
      ticketById.set(ticketId, newTicketIndexRow)
      ticketBySupplierRef.set(
        `${supplier.id}::${ticket.vendorExternalRef}`,
        newTicketIndexRow
      )

      syncItemsToUpdate.push({
        id: syncRow.id,
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: ticketId,
      })
      publishedTickets += 1
    }

    for (const batch of chunkArray(newPackagesToInsert, BULK_INSERT_CHUNK_SIZE)) {
      await tx.insert(schema.groupPackages).values(batch)
    }
    for (const batch of chunkArray(
      newDeparturesToInsert,
      BULK_INSERT_CHUNK_SIZE
    )) {
      await tx.insert(schema.groupDepartures).values(batch)
    }
    for (const batch of chunkArray(newTicketsToInsert, BULK_INSERT_CHUNK_SIZE)) {
      await tx.insert(schema.groupTickets).values(batch)
    }

    if (syncItemsToUpdate.length > 0) {
      if (!supportsTxExecute(tx)) {
        for (const item of syncItemsToUpdate) {
          await tx
            .update(schema.vendorSyncItems)
            .set({
              status: "published",
              publishedPackageId: item.publishedPackageId,
              publishedDepartureId: item.publishedDepartureId,
              publishedTicketId: item.publishedTicketId,
              updatedAt: now,
            })
            .where(eq(schema.vendorSyncItems.id, item.id))
        }
      } else {
        const nowIso = now.toISOString()
        for (const batch of chunkArray(
          syncItemsToUpdate,
          BULK_UPDATE_CHUNK_SIZE
        )) {
          const valuesSql = sql.join(
            batch.map(
              (item) => sql`(
                ${item.id}::uuid,
                ${item.publishedPackageId}::uuid,
                ${item.publishedDepartureId}::uuid,
                ${item.publishedTicketId}::uuid
              )`
            ),
            sql`, `
          )
          await executeTxSql(
            tx,
            sql`
              UPDATE vendor_sync_items AS vsi
              SET
                status = 'published'::vendor_sync_status,
                published_package_id = v.published_package_id,
                published_departure_id = v.published_departure_id,
                published_ticket_id = v.published_ticket_id,
                updated_at = ${nowIso}::timestamptz
              FROM (VALUES ${valuesSql}) AS v(
                id, published_package_id, published_departure_id, published_ticket_id
              )
              WHERE vsi.id = v.id
            `
          )
        }
      }
    }
  }

  // 4. Normalize legacy vendor prefixes / brand names ONLY on first batch when `normalizeExistingPrefixes` is true
  if (shouldRunPrefixCleanup) {
    const [packageIndexRows, departureIndexRows, ticketIndexRows] =
      await Promise.all([
        tx
          .select({
            id: schema.groupPackages.id,
            supplierId: schema.groupPackages.supplierId,
            vendorExternalRef: schema.groupPackages.vendorExternalRef,
            slug: schema.groupPackages.slug,
            title: schema.groupPackages.title,
            durationDays: schema.groupPackages.durationDays,
          })
          .from(schema.groupPackages),
        tx
          .select({
            id: schema.groupDepartures.id,
            packageId: schema.groupDepartures.packageId,
            batchCode: schema.groupDepartures.batchCode,
            vendorExternalRef: schema.groupDepartures.vendorExternalRef,
          })
          .from(schema.groupDepartures),
        tx
          .select({
            id: schema.groupTickets.id,
            supplierId: schema.groupTickets.supplierId,
            vendorExternalRef: schema.groupTickets.vendorExternalRef,
            slug: schema.groupTickets.slug,
            ticketCode: schema.groupTickets.ticketCode,
            originCode: schema.groupTickets.originCode,
            destinationCode: schema.groupTickets.destinationCode,
            outboundFlightNumber: schema.groupTickets.outboundFlightNumber,
            outboundDate: schema.groupTickets.outboundDate,
          })
          .from(schema.groupTickets),
      ])

    const usedPkgSlugsClean = new Set(packageIndexRows.map((p) => p.slug))
    const usedDepCodesClean = new Set(departureIndexRows.map((d) => d.batchCode))
    const usedTktSlugsClean = new Set(ticketIndexRows.map((t) => t.slug))
    const usedTktCodesClean = new Set(ticketIndexRows.map((t) => t.ticketCode))

    const dirtyPackageUpdates: Array<{
      id: string
      slug: string
      title: string
    }> = []

    for (const gp of packageIndexRows) {
      if (
        VENDOR_PREFIX_SLUG_OR_CODE_RE.test(gp.slug) ||
        VENDOR_SUFFIX_SLUG_RE.test(gp.slug) ||
        hasVendorBrandText(gp.slug) ||
        hasVendorBrandText(gp.title)
      ) {
        const refKey = gp.vendorExternalRef || gp.id
        const hash6 = buildNeutralIdentityHash(
          gp.supplierId || "art",
          refKey
        ).slice(0, 6)
        let nextSlug = slugifyVendorSegment(
          gp.slug
            .replace(VENDOR_PREFIX_SLUG_OR_CODE_RE, "")
            .replace(VENDOR_SUFFIX_SLUG_RE, "")
            .replace(VENDOR_NAME_SCRUB_RE, ""),
          108
        )
        nextSlug =
          `${nextSlug || `${gp.durationDays}-day-umrah`}-${hash6}`.slice(0, 120)
        while (usedPkgSlugsClean.has(nextSlug)) {
          nextSlug = `${nextSlug.slice(0, 112)}-${crypto
            .randomBytes(2)
            .toString("hex")}`
        }
        usedPkgSlugsClean.add(nextSlug)
        const nextTitle = sanitizeVendorFreeText(gp.title) || gp.title
        dirtyPackageUpdates.push({
          id: gp.id,
          slug: nextSlug,
          title: nextTitle,
        })
      }
    }

    if (
      dirtyPackageUpdates.length > 0 &&
      (dirtyPackageUpdates.length <= 5 || !supportsTxExecute(tx))
    ) {
      for (const p of dirtyPackageUpdates) {
        await tx
          .update(schema.groupPackages)
          .set({ slug: p.slug, title: p.title, updatedAt: now })
          .where(eq(schema.groupPackages.id, p.id))
      }
    } else if (dirtyPackageUpdates.length > 5) {
      const nowIso = now.toISOString()
      for (const batch of chunkArray(
        dirtyPackageUpdates,
        BULK_UPDATE_CHUNK_SIZE
      )) {
        const valuesSql = sql.join(
          batch.map(
            (p) => sql`(${p.id}::uuid, ${p.slug}::text, ${p.title}::text)`
          ),
          sql`, `
        )
        await executeTxSql(
          tx,
          sql`
            UPDATE group_packages AS gp
            SET
              slug = v.slug,
              title = v.title,
              updated_at = ${nowIso}::timestamptz
            FROM (VALUES ${valuesSql}) AS v(id, slug, title)
            WHERE gp.id = v.id
          `
        )
      }
    }
    normalizedSlugs += dirtyPackageUpdates.length

    const dirtyDepartureUpdates: Array<{ id: string; batchCode: string }> = []
    for (const dep of departureIndexRows) {
      if (VENDOR_PREFIX_SLUG_OR_CODE_RE.test(dep.batchCode)) {
        const hash8 = buildNeutralIdentityHash(
          dep.packageId,
          dep.vendorExternalRef || dep.id
        )
          .slice(0, 8)
          .toUpperCase()
        let nextBatchCode = `ART-UF-${hash8}`
        while (usedDepCodesClean.has(nextBatchCode)) {
          nextBatchCode = `ART-UF-${crypto
            .randomBytes(4)
            .toString("hex")
            .toUpperCase()}`
        }
        usedDepCodesClean.add(nextBatchCode)
        dirtyDepartureUpdates.push({ id: dep.id, batchCode: nextBatchCode })
      }
    }

    if (
      dirtyDepartureUpdates.length > 0 &&
      (dirtyDepartureUpdates.length <= 5 || !supportsTxExecute(tx))
    ) {
      for (const d of dirtyDepartureUpdates) {
        await tx
          .update(schema.groupDepartures)
          .set({ batchCode: d.batchCode, updatedAt: now })
          .where(eq(schema.groupDepartures.id, d.id))
      }
    } else if (dirtyDepartureUpdates.length > 5) {
      const nowIso = now.toISOString()
      for (const batch of chunkArray(
        dirtyDepartureUpdates,
        BULK_UPDATE_CHUNK_SIZE
      )) {
        const valuesSql = sql.join(
          batch.map((d) => sql`(${d.id}::uuid, ${d.batchCode}::varchar)`),
          sql`, `
        )
        await executeTxSql(
          tx,
          sql`
            UPDATE group_departures AS gd
            SET
              batch_code = v.batch_code,
              updated_at = ${nowIso}::timestamptz
            FROM (VALUES ${valuesSql}) AS v(id, batch_code)
            WHERE gd.id = v.id
          `
        )
      }
    }
    normalizedSlugs += dirtyDepartureUpdates.length

    const dirtyTicketUpdates: Array<{
      id: string
      slug: string
      ticketCode: string
    }> = []
    for (const t of ticketIndexRows) {
      const slugDirty =
        VENDOR_PREFIX_SLUG_OR_CODE_RE.test(t.slug) ||
        VENDOR_SUFFIX_SLUG_RE.test(t.slug) ||
        hasVendorBrandText(t.slug)
      const codeDirty = VENDOR_PREFIX_SLUG_OR_CODE_RE.test(t.ticketCode)
      if (!slugDirty && !codeDirty) continue

      let nextSlug = t.slug
      if (slugDirty) {
        nextSlug = buildNeutralTicketSlug(
          t.supplierId || "art",
          {
            vendorExternalRef: t.vendorExternalRef || t.id,
            originCode: t.originCode,
            destinationCode: t.destinationCode,
            outboundFlightNumber: t.outboundFlightNumber,
            outboundDate: t.outboundDate,
          },
          usedTktSlugsClean
        )
      }

      let nextCode = t.ticketCode
      if (codeDirty) {
        nextCode = buildNeutralTicketCode(
          t.supplierId || "art",
          t.vendorExternalRef || t.id
        )
        while (usedTktCodesClean.has(nextCode)) {
          nextCode = `ART-TK-${crypto
            .randomBytes(4)
            .toString("hex")
            .toUpperCase()}`
        }
        usedTktCodesClean.add(nextCode)
      }

      dirtyTicketUpdates.push({
        id: t.id,
        slug: nextSlug,
        ticketCode: nextCode,
      })
    }

    if (
      dirtyTicketUpdates.length > 0 &&
      (dirtyTicketUpdates.length <= 5 || !supportsTxExecute(tx))
    ) {
      for (const t of dirtyTicketUpdates) {
        await tx
          .update(schema.groupTickets)
          .set({ slug: t.slug, ticketCode: t.ticketCode, updatedAt: now })
          .where(eq(schema.groupTickets.id, t.id))
      }
    } else if (dirtyTicketUpdates.length > 5) {
      const nowIso = now.toISOString()
      for (const batch of chunkArray(
        dirtyTicketUpdates,
        BULK_UPDATE_CHUNK_SIZE
      )) {
        const valuesSql = sql.join(
          batch.map(
            (t) =>
              sql`(${t.id}::uuid, ${t.slug}::text, ${t.ticketCode}::varchar)`
          ),
          sql`, `
        )
        await executeTxSql(
          tx,
          sql`
            UPDATE group_tickets AS gt
            SET
              slug = v.slug,
              ticket_code = v.ticket_code,
              updated_at = ${nowIso}::timestamptz
            FROM (VALUES ${valuesSql}) AS v(id, slug, ticket_code)
            WHERE gt.id = v.id
          `
        )
      }
    }
    normalizedSlugs += dirtyTicketUpdates.length
  }

  clearGlobalFlightMatrixCacheDirect()
  if (
    publishedPackages > 0 ||
    publishedTickets > 0 ||
    cleanedHotels > 0 ||
    normalizedSlugs > 0
  ) {
    await bumpInventoryRevisionTx(tx)
  }

  return {
    publishedPackages,
    publishedTickets,
    cleanedHotels,
    normalizedSlugs,
    seededCities,
    seededAirlines,
    hasMore,
    nextCursor,
  }
}

export function parseStagedPackagePayload(
  raw: Record<string, unknown> | null | undefined
): AlRamlahVendorSyncPackageV2 | null {
  if (!raw) return null
  const hydrated = hydrateStoredVendorPackagePayload(raw)
  if (!hydrated) return null
  const parsed = alRamlahVendorSyncPackageV2Schema.safeParse(hydrated)
  return parsed.success ? parsed.data : null
}

export function parseStagedTicketPayload(
  raw: Record<string, unknown> | null | undefined
): AlRamlahVendorSyncTicketV2 | null {
  if (!raw) return null
  const parsed = alRamlahVendorSyncTicketV2Schema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export interface SupersedeResoldTfcResult {
  supersededSyncItems: number
  switchedToStandbyPackages: number
  closedDepartures: number
  deactivatedPackages: number
}

/**
 * Transitions previously auto-published, non-curated resold Umrah packages across
 * suppliers with `umrah_package` `resoldStagingScopes` (currently `tfc_mcp` ONLY —
 * never touching `saer_mcp` packages) to `visibility_mode = 'backup_standby'` while
 * keeping them published and open for instant read-time failover whenever direct
 * originators sell out or go inactive (`Spec 0065` `E-111` + `Spec 0068` `AC-2`).
 */
export async function supersedeResoldUmrahPackagesTx(
  tx: TransactionClient,
  options?: {
    vendorAdapters?: SyncVendorAdapter[]
    upstreamSources?: string[]
    skipRevisionBump?: boolean
  }
): Promise<SupersedeResoldTfcResult> {
  const candidateAdapters: SyncVendorAdapter[] =
    options?.vendorAdapters && options.vendorAdapters.length > 0
      ? options.vendorAdapters.filter((adapter) =>
          hasResoldStagingScope(adapter, "umrah_package")
        )
      : VENDOR_REGISTRY.filter((entry) =>
          hasResoldStagingScope(entry.adapter, "umrah_package")
        ).map((entry) => entry.adapter)

  if (candidateAdapters.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyPackages: 0,
      closedDepartures: 0,
      deactivatedPackages: 0,
    }
  }

  let normalizedSources: string[]
  if (options?.upstreamSources) {
    normalizedSources = Array.from(
      new Set(
        options.upstreamSources
          .map((s) => normalizeUpstreamSourceKey(s))
          .filter(Boolean)
      )
    )
  } else {
    const requiredDirectAdapters: VendorAdapter[] = Array.from(
      new Set<VendorAdapter>(Object.values(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP))
    )
    const activeDirectRows =
      requiredDirectAdapters.length > 0
        ? await tx
            .select({ vendorAdapter: schema.suppliers.vendorAdapter })
            .from(schema.suppliers)
            .where(
              and(
                inArray(schema.suppliers.vendorAdapter, requiredDirectAdapters),
                eq(schema.suppliers.isActive, true)
              )
            )
        : []
    const activeDirectSet = new Set(
      activeDirectRows.map((r) => r.vendorAdapter)
    )
    normalizedSources = Object.entries(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP)
      .filter(([, adapter]) => activeDirectSet.has(adapter))
      .map(([src]) => normalizeUpstreamSourceKey(src))
  }

  if (normalizedSources.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyPackages: 0,
      closedDepartures: 0,
      deactivatedPackages: 0,
    }
  }

  const scopedSuppliers = await tx
    .select({
      id: schema.suppliers.id,
      vendorAdapter: schema.suppliers.vendorAdapter,
    })
    .from(schema.suppliers)
    .where(
      candidateAdapters.length === 1
        ? eq(schema.suppliers.vendorAdapter, candidateAdapters[0]!)
        : inArray(schema.suppliers.vendorAdapter, candidateAdapters)
    )

  const candidateAdapterSet = new Set<VendorAdapter>(candidateAdapters)
  const scopedSupplierIds = scopedSuppliers
    .filter(
      (s) =>
        candidateAdapterSet.has(s.vendorAdapter) &&
        hasResoldStagingScope(s.vendorAdapter, "umrah_package")
    )
    .map((s) => s.id)
  if (scopedSupplierIds.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyPackages: 0,
      closedDepartures: 0,
      deactivatedPackages: 0,
    }
  }

  const candidateSyncRows = await tx
    .select({
      id: schema.vendorSyncItems.id,
      supplierId: schema.vendorSyncItems.supplierId,
      itemKind: schema.vendorSyncItems.itemKind,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      status: schema.vendorSyncItems.status,
      publishedPackageId: schema.vendorSyncItems.publishedPackageId,
    })
    .from(schema.vendorSyncItems)
    .where(
      and(
        inArray(schema.vendorSyncItems.supplierId, scopedSupplierIds),
        eq(schema.vendorSyncItems.itemKind, "umrah_package"),
        eq(schema.vendorSyncItems.status, "published")
      )
    )

  const scopedSupplierIdSet = new Set(scopedSupplierIds)
  const matchingSyncRows = candidateSyncRows.filter((row) => {
    if (
      row.supplierId !== undefined &&
      row.supplierId !== null &&
      !scopedSupplierIdSet.has(row.supplierId)
    ) {
      return false
    }
    const src = normalizeUpstreamSourceKey(row.upstreamSource)
    return (
      row.status === "published" &&
      row.itemKind === "umrah_package" &&
      Boolean(row.publishedPackageId) &&
      normalizedSources.includes(src)
    )
  })
  if (matchingSyncRows.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyPackages: 0,
      closedDepartures: 0,
      deactivatedPackages: 0,
    }
  }

  const packageIds = Array.from(
    new Set(
      matchingSyncRows
        .map((r) => r.publishedPackageId)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  )
  const packageIdSet = new Set(packageIds)

  const packageRows = (
    await tx
      .select({
        id: schema.groupPackages.id,
        isCuratedInStudio: schema.groupPackages.isCuratedInStudio,
        multiHotelOptions: schema.groupPackages.multiHotelOptions,
        visibilityMode: schema.groupPackages.visibilityMode,
      })
      .from(schema.groupPackages)
      .where(inArray(schema.groupPackages.id, packageIds))
  ).filter((pkg) => packageIdSet.has(pkg.id))

  const isCuratedPackage = (pkg: {
    isCuratedInStudio: boolean
    multiHotelOptions?: unknown
  }): boolean =>
    pkg.isCuratedInStudio === true ||
    (Array.isArray(pkg.multiHotelOptions) && pkg.multiHotelOptions.length > 0)

  const uncuratedPackageIds = new Set(
    packageRows.filter((pkg) => !isCuratedPackage(pkg)).map((pkg) => pkg.id)
  )

  const syncRowsToSupersede = matchingSyncRows.filter(
    (row) =>
      row.publishedPackageId !== null &&
      uncuratedPackageIds.has(row.publishedPackageId)
  )
  if (syncRowsToSupersede.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyPackages: 0,
      closedDepartures: 0,
      deactivatedPackages: 0,
    }
  }

  const syncIdSet = new Set(syncRowsToSupersede.map((r) => r.id))
  const targetPackageIds = Array.from(
    new Set(
      syncRowsToSupersede
        .map((r) => r.publishedPackageId)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  )
  const targetPackageIdSet = new Set(targetPackageIds)

  // Protect packages that also have other non-resold published sync items attached
  const allPublishedRefRows = await tx
    .select({
      id: schema.vendorSyncItems.id,
      status: schema.vendorSyncItems.status,
      publishedPackageId: schema.vendorSyncItems.publishedPackageId,
    })
    .from(schema.vendorSyncItems)
    .where(
      and(
        eq(schema.vendorSyncItems.status, "published"),
        inArray(schema.vendorSyncItems.publishedPackageId, targetPackageIds)
      )
    )

  const packagesWithOtherPublishedItems = new Set<string>()
  for (const row of allPublishedRefRows) {
    if (
      row.status !== undefined &&
      row.status !== null &&
      row.status !== "published"
    ) {
      continue
    }
    if (
      !syncIdSet.has(row.id) &&
      row.publishedPackageId &&
      targetPackageIdSet.has(row.publishedPackageId)
    ) {
      packagesWithOtherPublishedItems.add(row.publishedPackageId)
    }
  }

  const packageIdsToStandby = packageRows
    .filter(
      (pkg) =>
        uncuratedPackageIds.has(pkg.id) &&
        !packagesWithOtherPublishedItems.has(pkg.id) &&
        pkg.visibilityMode !== "backup_standby"
    )
    .map((pkg) => pkg.id)

  const now = new Date()
  if (packageIdsToStandby.length > 0) {
    for (const batch of chunkArray(packageIdsToStandby, BULK_UPDATE_CHUNK_SIZE)) {
      await tx
        .update(schema.groupPackages)
        .set({
          visibilityMode: "backup_standby",
          updatedAt: now,
        })
        .where(
          and(
            inArray(schema.groupPackages.id, batch),
            eq(schema.groupPackages.isCuratedInStudio, false)
          )
        )
    }
    if (!options?.skipRevisionBump) {
      clearGlobalFlightMatrixCacheDirect()
      await bumpInventoryRevisionTx(tx)
    }
  }

  return {
    supersededSyncItems: syncRowsToSupersede.length,
    switchedToStandbyPackages: packageIdsToStandby.length,
    closedDepartures: 0,
    deactivatedPackages: 0,
  }
}

/**
 * Transitions previously auto-published, non-curated TFC-resold Umrah packages
 * (default `upstreamSources: ["ecrm"]`) to `visibility_mode = 'backup_standby'` while
 * keeping them published and open for instant read-time failover whenever direct suppliers
 * sell out or go inactive (`Spec 0065` `E-111` + `Spec 0068` `AC-2`).
 */
export async function supersedeResoldTfcEcrmPackagesTx(
  tx: TransactionClient,
  options?: { upstreamSources?: string[]; skipRevisionBump?: boolean }
): Promise<SupersedeResoldTfcResult> {
  return supersedeResoldUmrahPackagesTx(tx, {
    vendorAdapters: ["tfc_mcp"],
    upstreamSources: options?.upstreamSources ?? ["ecrm"],
    skipRevisionBump: options?.skipRevisionBump,
  })
}

export interface SupersedeResoldGroupTicketsResult {
  supersededSyncItems: number
  switchedToStandbyTickets: number
}

/**
 * Transitions existing published resold `group_tickets` across suppliers with `group_ticket`
 * `resoldStagingScopes` (`tfc_mcp`, `saer_mcp`) to `visibility_mode = 'backup_standby'` while
 * keeping them published and open for instant read-time failover (`Spec 0068` `AC-2`).
 */
export async function supersedeResoldGroupTicketsTx(
  tx: TransactionClient,
  options?: {
    vendorAdapters?: SyncVendorAdapter[]
    upstreamSources?: string[]
    skipRevisionBump?: boolean
  }
): Promise<SupersedeResoldGroupTicketsResult> {
  const candidateAdapters: SyncVendorAdapter[] =
    options?.vendorAdapters && options.vendorAdapters.length > 0
      ? options.vendorAdapters.filter((adapter) =>
          hasResoldStagingScope(adapter, "group_ticket")
        )
      : VENDOR_REGISTRY.filter((entry) =>
          hasResoldStagingScope(entry.adapter, "group_ticket")
        ).map((entry) => entry.adapter)

  if (candidateAdapters.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyTickets: 0,
    }
  }

  let normalizedSources: string[]
  if (options?.upstreamSources) {
    normalizedSources = Array.from(
      new Set(
        options.upstreamSources
          .map((s) => normalizeUpstreamSourceKey(s))
          .filter(Boolean)
      )
    )
  } else {
    const requiredDirectAdapters: VendorAdapter[] = Array.from(
      new Set<VendorAdapter>(Object.values(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP))
    )
    const activeDirectRows =
      requiredDirectAdapters.length > 0
        ? await tx
            .select({ vendorAdapter: schema.suppliers.vendorAdapter })
            .from(schema.suppliers)
            .where(
              and(
                inArray(schema.suppliers.vendorAdapter, requiredDirectAdapters),
                eq(schema.suppliers.isActive, true)
              )
            )
        : []
    const activeDirectSet = new Set(
      activeDirectRows.map((r) => r.vendorAdapter)
    )
    normalizedSources = Object.entries(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP)
      .filter(([, adapter]) => activeDirectSet.has(adapter))
      .map(([src]) => normalizeUpstreamSourceKey(src))
  }

  if (normalizedSources.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyTickets: 0,
    }
  }

  const scopedSuppliers = await tx
    .select({
      id: schema.suppliers.id,
      vendorAdapter: schema.suppliers.vendorAdapter,
    })
    .from(schema.suppliers)
    .where(inArray(schema.suppliers.vendorAdapter, candidateAdapters))

  const candidateAdapterSet = new Set<VendorAdapter>(candidateAdapters)
  const scopedSupplierIds = scopedSuppliers
    .filter(
      (s) =>
        candidateAdapterSet.has(s.vendorAdapter) &&
        hasResoldStagingScope(s.vendorAdapter, "group_ticket")
    )
    .map((s) => s.id)
  if (scopedSupplierIds.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyTickets: 0,
    }
  }

  const candidateSyncRows = await tx
    .select({
      id: schema.vendorSyncItems.id,
      supplierId: schema.vendorSyncItems.supplierId,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      status: schema.vendorSyncItems.status,
      publishedTicketId: schema.vendorSyncItems.publishedTicketId,
    })
    .from(schema.vendorSyncItems)
    .where(
      and(
        inArray(schema.vendorSyncItems.supplierId, scopedSupplierIds),
        eq(schema.vendorSyncItems.itemKind, "group_ticket"),
        eq(schema.vendorSyncItems.status, "published")
      )
    )

  const scopedSupplierIdSet = new Set(scopedSupplierIds)
  const matchingSyncRows = candidateSyncRows.filter((row) => {
    if (
      row.supplierId !== undefined &&
      row.supplierId !== null &&
      !scopedSupplierIdSet.has(row.supplierId)
    ) {
      return false
    }
    const src = normalizeUpstreamSourceKey(row.upstreamSource)
    return (
      row.status === "published" &&
      Boolean(row.publishedTicketId) &&
      normalizedSources.includes(src)
    )
  })
  if (matchingSyncRows.length === 0) {
    return {
      supersededSyncItems: 0,
      switchedToStandbyTickets: 0,
    }
  }

  const ticketIds = Array.from(
    new Set(
      matchingSyncRows
        .map((r) => r.publishedTicketId)
        .filter((id): id is string => typeof id === "string" && id.length > 0)
    )
  )
  const ticketIdSet = new Set(ticketIds)

  const ticketRows = await tx
    .select({
      id: schema.groupTickets.id,
      visibilityMode: schema.groupTickets.visibilityMode,
    })
    .from(schema.groupTickets)
    .where(inArray(schema.groupTickets.id, ticketIds))

  const ticketIdsToStandby = ticketRows
    .filter(
      (t) => ticketIdSet.has(t.id) && t.visibilityMode !== "backup_standby"
    )
    .map((t) => t.id)

  const now = new Date()
  if (ticketIdsToStandby.length > 0) {
    for (const batch of chunkArray(ticketIdsToStandby, BULK_UPDATE_CHUNK_SIZE)) {
      await tx
        .update(schema.groupTickets)
        .set({
          visibilityMode: "backup_standby",
          updatedAt: now,
        })
        .where(inArray(schema.groupTickets.id, batch))
    }
    if (!options?.skipRevisionBump) {
      clearGlobalFlightMatrixCacheDirect()
      await bumpInventoryRevisionTx(tx)
    }
  }

  return {
    supersededSyncItems: matchingSyncRows.length,
    switchedToStandbyTickets: ticketIdsToStandby.length,
  }
}
