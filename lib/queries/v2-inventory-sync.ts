import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { db } from "@/db"
import {
  airlines,
  departureCities,
  hotels,
  transportSectors,
  vehicles,
} from "@/db/schema/catalog"
import { supplierPayments } from "@/db/schema/fulfillment"
import {
  parseD17RatePolicyJsonb,
  parseSupplyRoleByVerticalJsonb,
  type D17RatePolicyJson,
  type SupplyRoleByVerticalJson,
} from "@/db/schema/jsonb-parsers"
import { groupTickets, type GroupTicketCategory } from "@/db/schema/packages"
import {
  umrahFlightGroups,
  umrahPackageOptions,
  umrahPackageStayLegs,
} from "@/db/schema/packages-v2"
import {
  hotelRateCards,
  transportRateCards,
  visaRateCards,
} from "@/db/schema/rates"
import type {
  DateScope,
  GroupDepartureStatus,
  HotelPricingBasis,
  HotelRoomKind,
  HotelTaxMode,
  HygieneStatus,
  MarkupMode,
  PropertyGuarantee,
  RateCurrency,
  RateLimitCooldownStatus,
  RateLimitOwner,
  TransportRateBookingMode,
  TransportServiceKind,
  UmrahOptionTier,
  UmrahPackageMode,
  VendorAdapter,
  VisaBundleType,
  VisaDurationBand,
} from "@/db/schema/shared-enums"
import {
  suppliers,
  vendorRateLimitState,
  vendorSyncItems,
  vendorSyncRuns,
  vendorSyncSettings,
} from "@/db/schema/suppliers"
import { scrubAdminTextForStaff } from "@/lib/domain/v2-admin-ops"
import { pruneRollingHourTimestamps } from "@/lib/v2-engine/d17-rate-guard"
import { isPromoActive } from "@/lib/v2-engine/pricing-commission"
import {
  V2_VENDOR_POLICIES,
  maskVendorCodePrefix,
} from "@/lib/v2-engine/vendor-policy"

// ==========================================
// 1. CANONICAL 12 PURE-HTTP MCP DAEMON ADAPTERS (`:8788–:8799`)
// ==========================================

export type McpSyncDaemonAdapter = Exclude<
  VendorAdapter,
  "manual" | "travelsnetwork_gds"
>

export const TWELVE_MCP_DAEMON_ADAPTERS: readonly McpSyncDaemonAdapter[] =
  Object.freeze([
    "upsky_mcp",
    "saer_mcp",
    "tfc_mcp",
    "jinnah_mcp",
    "rahimia_mcp",
    "kpt_mcp",
    "skypass_mcp",
    "travelnetwork_mcp",
    "alhaider_mcp",
    "alsaboor_mcp",
    "mct_mcp",
    "amaarshoaib_mcp",
  ])

const TRAVELSNETWORK_GDS_SHARED_NOTE =
  "Shares :8795 with TravelsNetwork.pk Live GDS (-3% SV/PK, 10m SITO session)"

// ==========================================
// 2. EXPORTED QUERY TYPES (`T-061` REDACTION-SAFE)
// ==========================================

export interface GroupedFlightGroupSummary {
  readonly id: string
  readonly batchCode: string
  readonly packageMode: UmrahPackageMode
  readonly departureCityId: string | null
  readonly gatewayCode: string | null
  readonly gatewayCityName: string | null
  readonly arrivalAirportCode: string | null
  readonly airlineId: string | null
  readonly airlineIata: string | null
  readonly airlineName: string | null
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly durationDays: number | null
  readonly outboundFlightNo: string | null
  readonly outboundDepTime: string | null
  readonly outboundArrTime: string | null
  readonly returnFlightNo: string | null
  readonly returnDepTime: string | null
  readonly returnArrTime: string | null
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly totalSeats: number
  readonly bookedSeats: number
  readonly seatsRemaining: number
  readonly vendorAvailableSeats: number | null
  readonly localUnconfirmedHolds: number
  readonly seatsPlus: boolean
  readonly status: GroupDepartureStatus
  readonly optionCount: number
  readonly publishedOptionCount: number
  readonly minLeadPricePkr: number | null
  readonly flashDealCount: number
  readonly lastSyncedAtIso: string | null
  readonly supplierId?: string
  readonly supplierName?: string
}

export interface GroupedUmrahInventoryResult {
  readonly totalGroups: number
  readonly page: number
  readonly pageSize: number
  readonly groups: ReadonlyArray<GroupedFlightGroupSummary>
  readonly gateways: ReadonlyArray<{
    readonly id: string
    readonly cityName: string
    readonly airportCode: string
  }>
}

export interface FlightGroupStayLegItem {
  readonly id: string
  readonly legOrder: number
  readonly city: "makkah" | "madinah"
  readonly hotelId: string | null
  readonly hotelNameSnapshot: string
  readonly starsSnapshot: number | null
  readonly distanceMetersSnapshot: number | null
  readonly isShuttle: boolean
  readonly propertyGuarantee: PropertyGuarantee
  readonly nights: number
  readonly checkInDate: string | null
  readonly checkOutDate: string | null
}

export interface RedactedPackageOptionRow {
  readonly id: string
  readonly flightGroupId: string
  readonly slug: string
  readonly optionCode: string
  readonly title: string
  readonly tier: UmrahOptionTier
  readonly totalMakkahNights: number
  readonly totalMadinahNights: number
  readonly hotelMealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly includesZiyarat: boolean
  readonly giftedInclusions: ReadonlyArray<string>
  readonly isLeadOption: boolean
  readonly isFeatured: boolean
  readonly isPublished: boolean
  readonly seoIndexable: boolean
  readonly quarantineReason: string | null
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly leadPricePkr: number | null
  readonly promoDiscountPkr: number | null
  readonly promoEndsAtIso: string | null
  readonly promoActive: boolean
  readonly lockRetailPrices: boolean
  readonly lockCuratedHotels: boolean
  readonly stayLegs: ReadonlyArray<FlightGroupStayLegItem>
  readonly lastSyncedAtIso: string | null
  // `super_admin` ONLY (`T-061` omitted completely for `staff`)
  readonly supplierId?: string
  readonly supplierName?: string
  readonly vendorExternalRef?: string
  readonly rawOptionRef?: string | null
  readonly upstreamSource?: string | null
  readonly priceBasis?: string
  readonly comTypeFlag?: number | null
  readonly commissionDeductionPkr?: number
  readonly netSharingPkr?: number | null
  readonly netQuintPkr?: number | null
  readonly netQuadPkr?: number | null
  readonly netTriplePkr?: number | null
  readonly netDoublePkr?: number | null
  readonly netCwbPkr?: number | null
  readonly netInfantPkr?: number | null
  readonly customMarkupMode?: MarkupMode | null
  readonly customMarkupValue?: number | null
}

export interface RedactedGroupTicketRow {
  readonly id: string
  readonly slug: string
  readonly ticketCode: string
  readonly category: GroupTicketCategory
  readonly isRoundTrip: boolean
  readonly originCode: string
  readonly destinationCode: string
  readonly sector: string
  readonly airlineName: string
  readonly airlineIata: string | null
  readonly outboundFlightNumber: string
  readonly outboundDate: string
  readonly outboundTime: string | null
  readonly returnFlightNumber: string | null
  readonly returnDate: string | null
  readonly returnTime: string | null
  readonly baggageAllowance: string | null
  readonly totalSeats: number
  readonly bookedSeats: number
  readonly seatsRemaining: number
  readonly vendorAvailableSeats: number | null
  readonly localUnconfirmedHolds: number
  readonly seatsPlus: boolean
  readonly status: GroupDepartureStatus
  readonly adultPricePkr: number
  readonly childPricePkr: number
  readonly infantPricePkr: number
  readonly promoDiscountPkr: number | null
  readonly promoEndsAtIso: string | null
  readonly promoActive: boolean
  readonly isActive: boolean
  readonly isPublished: boolean
  readonly isFeatured: boolean
  readonly lockRetailPrices: boolean
  readonly lastSyncedAtIso: string | null
  // `super_admin` ONLY (`T-061`)
  readonly supplierId?: string
  readonly supplierName?: string | null
  readonly vendorExternalRef?: string | null
  readonly upstreamSource?: string | null
  readonly priceBasis?: string
  readonly commissionDeductionPkr?: number
  readonly netAdultPkr?: number | null
  readonly netChildPkr?: number | null
  readonly netInfantPkr?: number | null
  readonly markupMode?: MarkupMode | null
  readonly markupValue?: number | null
}

export interface V2GroupTicketsResult {
  readonly totalTickets: number
  readonly page: number
  readonly pageSize: number
  readonly tickets: ReadonlyArray<RedactedGroupTicketRow>
}

export interface RedactedHotelRateCardRow {
  readonly id: string
  readonly hotelId: string | null
  readonly hotelName: string | null
  readonly city: "makkah" | "madinah"
  readonly poolLabel: string | null
  readonly zoneDistanceMaxMeters: number | null
  readonly vendorRoomLabel: string | null
  readonly roomKind: HotelRoomKind
  readonly minOccupancy: number
  readonly maxOccupancy: number
  readonly pricingBasis: HotelPricingBasis
  readonly mealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  readonly propertyGuarantee: PropertyGuarantee
  readonly currency: RateCurrency
  readonly taxMode: HotelTaxMode
  readonly taxMultiplier: number
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly weekdayMask: number
  readonly isPeakOverride: boolean
  readonly hygieneStatus: HygieneStatus
  readonly quarantineReason: string | null
  readonly lastSyncedAtIso: string
  // `super_admin` ONLY (`T-061`)
  readonly supplierId?: string
  readonly supplierName?: string
  readonly vendorRateRef?: string
  readonly vendorPayableAmount?: number
  readonly vendorRoePkrPerSar?: number | null
}

export interface RedactedVisaRateCardRow {
  readonly id: string
  readonly visaBundleType: VisaBundleType
  readonly durationBand: VisaDurationBand
  readonly currency: RateCurrency
  readonly retailStandalonePkr: number | null
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly isPeakOverride: boolean
  readonly hygieneStatus: HygieneStatus
  readonly quarantineReason: string | null
  readonly lastSyncedAtIso: string
  // `super_admin` ONLY (`T-061`)
  readonly supplierId?: string
  readonly supplierName?: string
  readonly vendorRateRef?: string
  readonly adultPayable?: number
  readonly childPayable?: number | null
  readonly infantPayable?: number | null
  readonly vendorRoePkrPerSar?: number | null
}

export interface RedactedTransportRateCardRow {
  readonly id: string
  readonly sectorId: string | null
  readonly sectorCode: string | null
  readonly serviceKind: TransportServiceKind
  readonly routeCode: string | null
  readonly routeLabel: string
  readonly originCity: string | null
  readonly destinationCity: string | null
  readonly isDirected: boolean
  readonly vehicleId: string
  readonly vehicleName: string
  readonly bookingMode: TransportRateBookingMode
  readonly currency: RateCurrency
  readonly dateScope: DateScope
  readonly validFrom: string | null
  readonly validUntil: string | null
  readonly isPeakOverride: boolean
  readonly hygieneStatus: HygieneStatus
  readonly quarantineReason: string | null
  readonly lastSyncedAtIso: string
  // `super_admin` ONLY (`T-061`)
  readonly supplierId?: string
  readonly supplierName?: string
  readonly vendorRateRef?: string
  readonly vendorPayableAmount?: number
  readonly vendorRoePkrPerSar?: number | null
}

export interface D10RateCardsSnapshot {
  readonly hotels: ReadonlyArray<RedactedHotelRateCardRow>
  readonly visas: ReadonlyArray<RedactedVisaRateCardRow>
  readonly transport: ReadonlyArray<RedactedTransportRateCardRow>
  readonly counts: {
    readonly hotels: number
    readonly visas: number
    readonly transport: number
    readonly quarantinedHotels: number
    readonly quarantinedVisas: number
    readonly quarantinedTransport: number
    readonly totalQuarantined: number
  }
  readonly options: {
    readonly hotels: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly city: "makkah" | "madinah"
    }>
    readonly vehicles: ReadonlyArray<{
      readonly id: string
      readonly name: string
    }>
    readonly sectors: ReadonlyArray<{
      readonly id: string
      readonly code: string
      readonly label: string
    }>
    readonly suppliers?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly slug: string
      readonly vendorAdapter: VendorAdapter
    }>
  }
}

// ==========================================
// 3. 12-DAEMON SYNC CONTROL PLANE TYPES (`D-17`)
// ==========================================

export type DaemonHealthState =
  | "healthy"
  | "cooldown"
  | "lease_busy"
  | "degraded"
  | "unseeded"
  | "paused"

export interface SyncGlobalSettingsView {
  readonly id: string
  readonly globalEnabled: boolean
  readonly windowStartPkt: string
  readonly windowEndPkt: string
  readonly cadenceMinutes: number
  readonly dropBreakerRatio: number
  readonly dropBreakerConfirmations: number
  readonly updatedByUserId: string | null
  readonly updatedAtIso: string | null
}

export interface DaemonSupplierInput {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly codePrefix: string
  readonly vendorAdapter: VendorAdapter
  readonly isActive: boolean
  readonly requiresPortal2fa: boolean
  readonly autoPublishPackages: boolean
  readonly autoPublishTickets: boolean
  readonly commissionDeductionPkr: number
  readonly ticketUmrahCommissionDeductionPkr: number
  readonly ticketOtherCommissionDeductionPkr: number
  readonly umrahMarkupMode: MarkupMode
  readonly umrahMarkupValue: number
  readonly ticketMarkupMode: MarkupMode
  readonly ticketMarkupValue: number
  readonly supplyRoleByVerticalJson: SupplyRoleByVerticalJson | null
  readonly d17RatePolicyJson: D17RatePolicyJson | null
}

export interface DaemonRateLimitInput {
  readonly supplierId: string
  readonly rollingHourTimestampsJson: readonly number[] | null
  readonly dailyCallCount: number
  readonly dailyBucketPktDate: string | null
  readonly lastCallAt: Date | null
  readonly cooldownUntil: Date | null
  readonly cooldownStatus: RateLimitCooldownStatus | null
  readonly cooldownReason: string | null
  readonly inFlightOwner: RateLimitOwner | null
  readonly inFlightLeaseUntil: Date | null
  readonly activeGdsLockUntil: Date | null
}

export interface DaemonLatestRunInput {
  readonly supplierId: string
  readonly runId: string
  readonly phase: string
  readonly status: string
  readonly startedAt: Date
  readonly finishedAt: Date | null
  readonly httpStatus: number | null
  readonly itemsFetched: number
  readonly itemsChanged: number
  readonly itemsPublished: number
  readonly itemsStaged: number
  readonly itemsQuarantined: number
  readonly itemsClosed: number
  readonly dropRatioPrev: number | null
  readonly dropRatioCurr: number | null
  readonly errorSummary: string | null
  readonly failureKind: string | null
}

export interface StagedSyncItemView {
  readonly id: string
  readonly supplierId: string
  readonly supplierName: string
  readonly vendorExternalRef: string
  readonly itemKind: "umrah_package" | "group_ticket"
  readonly flightGroupKey: string | null
  readonly title: string
  readonly lastSyncedAtIso: string
}

export interface QuarantinedSyncItemView {
  readonly id: string
  readonly supplierId: string
  readonly supplierName: string
  readonly itemKind: "umrah_package" | "group_ticket"
  readonly vendorExternalRef: string
  readonly flightGroupKey: string | null
  readonly upstreamSource: string | null
  readonly status: string
  readonly lastSyncedAtIso: string
}

export interface DaemonHealthCard {
  readonly adapter: McpSyncDaemonAdapter
  readonly port: number
  readonly slug: string
  readonly displayName: string
  readonly codePrefix: string
  readonly sharedLiveGdsNote: string | null
  readonly requiresPortal2fa: boolean
  readonly holdPolicySummary: string | null
  readonly supplierId: string | null
  readonly supplierName: string
  readonly isSeeded: boolean
  readonly isActive: boolean
  readonly autoPublishPackages: boolean
  readonly autoPublishTickets: boolean
  readonly commissionDeductionPkr: number
  readonly ticketUmrahCommissionDeductionPkr: number
  readonly ticketOtherCommissionDeductionPkr: number
  readonly umrahMarkupMode: MarkupMode
  readonly umrahMarkupValue: number
  readonly ticketMarkupMode: MarkupMode
  readonly ticketMarkupValue: number
  readonly supplyRoleByVertical: SupplyRoleByVerticalJson
  readonly maxCallsPerHour: number
  readonly rollingHourUsed: number
  readonly dailyCallCount: number
  readonly dailyBucketPktDate: string | null
  readonly lastCallAtIso: string | null
  readonly cooldownActive: boolean
  readonly cooldownUntilIso: string | null
  readonly cooldownStatus: RateLimitCooldownStatus | null
  readonly cooldownReason: string | null
  readonly leaseActive: boolean
  readonly inFlightOwner: RateLimitOwner | null
  readonly inFlightLeaseUntilIso: string | null
  readonly gdsYieldActive: boolean
  readonly activeGdsLockUntilIso: string | null
  readonly quarantinedItemCount: number
  readonly walletCreditPkr: number
  readonly latestRun: {
    readonly runId: string
    readonly phase: string
    readonly status: string
    readonly startedAtIso: string
    readonly finishedAtIso: string | null
    readonly httpStatus: number | null
    readonly itemsFetched: number
    readonly itemsChanged: number
    readonly itemsPublished: number
    readonly itemsStaged: number
    readonly itemsQuarantined: number
    readonly itemsClosed: number
    readonly dropRatioPrev: number | null
    readonly dropRatioCurr: number | null
    readonly latestDropRatio: number | null
    readonly errorSummary: string | null
    readonly failureKind: string | null
  } | null
  readonly healthState: DaemonHealthState
}

export interface BuildTwelveDaemonHealthInputs {
  readonly globalSettings: SyncGlobalSettingsView
  readonly suppliers: ReadonlyArray<DaemonSupplierInput>
  readonly rateLimitStates: ReadonlyArray<DaemonRateLimitInput>
  readonly latestRuns: ReadonlyArray<DaemonLatestRunInput>
  readonly quarantinedCountsBySupplierId: Readonly<Record<string, number>>
  readonly walletCreditBySupplierId: Readonly<Record<string, number>>
  readonly quarantinedItems: ReadonlyArray<QuarantinedSyncItemView>
  readonly stagedItems?: ReadonlyArray<StagedSyncItemView>
  readonly nowMs?: number
}

export interface TwelveDaemonSyncHealthSnapshot {
  readonly generatedAtIso: string
  readonly globalSettings: SyncGlobalSettingsView
  readonly daemons: ReadonlyArray<DaemonHealthCard>
  readonly stagedItems: ReadonlyArray<StagedSyncItemView>
  readonly quarantinedItems: ReadonlyArray<QuarantinedSyncItemView>
  readonly summary: {
    readonly totalDaemons: number
    readonly healthyCount: number
    readonly cooldownCount: number
    readonly leaseBusyCount: number
    readonly degradedCount: number
    readonly pausedCount: number
    readonly unseededCount: number
    readonly totalQuarantinedItems: number
    readonly totalWalletCreditPkr: number
  }
}

export const DEFAULT_SYNC_GLOBAL_SETTINGS: SyncGlobalSettingsView = Object.freeze({
  id: "default",
  globalEnabled: false,
  windowStartPkt: "09:00",
  windowEndPkt: "23:00",
  cadenceMinutes: 45,
  dropBreakerRatio: 0.5,
  dropBreakerConfirmations: 2,
  updatedByUserId: null,
  updatedAtIso: null,
})

// ==========================================
// 4. PURE 12-DAEMON HEALTH BUILDER (`D-17`)
// ==========================================

export function buildTwelveDaemonHealthSnapshot(
  inputs: BuildTwelveDaemonHealthInputs
): TwelveDaemonSyncHealthSnapshot {
  const nowMs = inputs.nowMs ?? Date.now()

  const supplierByAdapter = new Map<McpSyncDaemonAdapter, DaemonSupplierInput>()
  for (const row of inputs.suppliers) {
    if (
      row.vendorAdapter !== "manual" &&
      row.vendorAdapter !== "travelsnetwork_gds"
    ) {
      supplierByAdapter.set(row.vendorAdapter, row)
    }
  }

  const rateLimitBySupplierId = new Map<string, DaemonRateLimitInput>()
  for (const row of inputs.rateLimitStates) {
    rateLimitBySupplierId.set(row.supplierId, row)
  }

  const latestRunBySupplierId = new Map<string, DaemonLatestRunInput>()
  for (const row of inputs.latestRuns) {
    const existing = latestRunBySupplierId.get(row.supplierId)
    if (!existing || row.startedAt.getTime() > existing.startedAt.getTime()) {
      latestRunBySupplierId.set(row.supplierId, row)
    }
  }

  let healthyCount = 0
  let cooldownCount = 0
  let leaseBusyCount = 0
  let degradedCount = 0
  let pausedCount = 0
  let unseededCount = 0
  let totalQuarantinedItems = 0
  let totalWalletCreditPkr = 0

  const daemons: DaemonHealthCard[] = TWELVE_MCP_DAEMON_ADAPTERS.map(
    (adapter) => {
      const policy = V2_VENDOR_POLICIES[adapter]
      const supplier = supplierByAdapter.get(adapter) ?? null
      const supplierId = supplier?.id ?? null
      const rl = supplierId ? (rateLimitBySupplierId.get(supplierId) ?? null) : null
      const run = supplierId ? (latestRunBySupplierId.get(supplierId) ?? null) : null

      const prunedTimestamps = pruneRollingHourTimestamps(
        rl?.rollingHourTimestampsJson ?? [],
        nowMs,
        policy.d17.rollingWindowMs
      )
      const parsedD17 = supplier
        ? parseD17RatePolicyJsonb(supplier.d17RatePolicyJson)
        : null
      const maxCallsPerHour =
        parsedD17?.maxCallsPerHour ?? policy.d17.maxCallsPerHour

      const cooldownUntilMs = rl?.cooldownUntil?.getTime() ?? null
      const cooldownActive =
        cooldownUntilMs !== null && cooldownUntilMs > nowMs

      const leaseUntilMs = rl?.inFlightLeaseUntil?.getTime() ?? null
      const leaseActive = leaseUntilMs !== null && leaseUntilMs > nowMs

      const gdsLockUntilMs = rl?.activeGdsLockUntil?.getTime() ?? null
      const gdsYieldActive = gdsLockUntilMs !== null && gdsLockUntilMs > nowMs

      const quarantinedItemCount = supplierId
        ? (inputs.quarantinedCountsBySupplierId[supplierId] ?? 0)
        : 0
      const walletCreditPkr = supplierId
        ? (inputs.walletCreditBySupplierId[supplierId] ?? 0)
        : 0

      totalQuarantinedItems += quarantinedItemCount
      totalWalletCreditPkr += walletCreditPkr

      const latestDropRatio =
        run &&
        typeof run.dropRatioPrev === "number" &&
        run.dropRatioPrev > 0 &&
        typeof run.dropRatioCurr === "number"
          ? Number(
              Math.max(
                0,
                (run.dropRatioPrev - run.dropRatioCurr) / run.dropRatioPrev
              ).toFixed(3)
            )
          : null

      const isDegradedRun =
        run !== null &&
        (run.status === "failed" ||
          run.status === "drop_breaker" ||
          run.status === "partial" ||
          run.status === "cooldown")

      let healthState: DaemonHealthState
      if (!supplier) {
        healthState = "unseeded"
        unseededCount += 1
      } else if (cooldownActive) {
        healthState = "cooldown"
        cooldownCount += 1
      } else if (leaseActive) {
        healthState = "lease_busy"
        leaseBusyCount += 1
      } else if (isDegradedRun) {
        healthState = "degraded"
        degradedCount += 1
      } else if (!inputs.globalSettings.globalEnabled || !supplier.isActive) {
        healthState = "paused"
        pausedCount += 1
      } else {
        healthState = "healthy"
        healthyCount += 1
      }

      const defaultRoles: SupplyRoleByVerticalJson = {
        packages_with_flight: policy.supplyRoleByVertical.packages_with_flight,
        packages_land_only: policy.supplyRoleByVertical.packages_land_only,
        group_tickets: policy.supplyRoleByVertical.group_tickets,
        hotel_rates: policy.supplyRoleByVertical.hotel_rates,
        visa_rates: policy.supplyRoleByVertical.visa_rates,
        transport_rates: policy.supplyRoleByVertical.transport_rates,
        live_gds: policy.supplyRoleByVertical.live_gds,
      }

      return {
        adapter,
        port: policy.defaultPort ?? 0,
        slug: policy.slug,
        displayName: policy.displayName,
        codePrefix: policy.codePrefix,
        sharedLiveGdsNote:
          adapter === "travelnetwork_mcp" ? TRAVELSNETWORK_GDS_SHARED_NOTE : null,
        requiresPortal2fa:
          supplier?.requiresPortal2fa ?? policy.requiresPortal2fa,
        holdPolicySummary: policy.holdPolicySummary,
        supplierId,
        supplierName: supplier?.name ?? policy.displayName,
        isSeeded: supplier !== null,
        isActive: supplier?.isActive ?? false,
        autoPublishPackages: supplier?.autoPublishPackages ?? false,
        autoPublishTickets: supplier?.autoPublishTickets ?? false,
        commissionDeductionPkr:
          supplier?.commissionDeductionPkr ?? policy.commission.umrahPackagePkr,
        ticketUmrahCommissionDeductionPkr:
          supplier?.ticketUmrahCommissionDeductionPkr ??
          policy.commission.groupTicketUmrahPkr,
        ticketOtherCommissionDeductionPkr:
          supplier?.ticketOtherCommissionDeductionPkr ??
          policy.commission.groupTicketOtherPkr,
        umrahMarkupMode:
          supplier?.umrahMarkupMode ?? policy.defaultUmrahMarkupMode,
        umrahMarkupValue:
          supplier?.umrahMarkupValue ?? policy.defaultUmrahMarkupValue,
        ticketMarkupMode:
          supplier?.ticketMarkupMode ?? policy.defaultTicketMarkupMode,
        ticketMarkupValue:
          supplier?.ticketMarkupValue ?? policy.defaultTicketMarkupValue,
        supplyRoleByVertical:
          parseSupplyRoleByVerticalJsonb(supplier?.supplyRoleByVerticalJson) ??
          defaultRoles,
        maxCallsPerHour,
        rollingHourUsed: prunedTimestamps.length,
        dailyCallCount: rl?.dailyCallCount ?? 0,
        dailyBucketPktDate: rl?.dailyBucketPktDate ?? null,
        lastCallAtIso: rl?.lastCallAt?.toISOString() ?? null,
        cooldownActive,
        cooldownUntilIso: rl?.cooldownUntil?.toISOString() ?? null,
        cooldownStatus: cooldownActive ? (rl?.cooldownStatus ?? null) : null,
        cooldownReason: cooldownActive ? (rl?.cooldownReason ?? null) : null,
        leaseActive,
        inFlightOwner: leaseActive ? (rl?.inFlightOwner ?? null) : null,
        inFlightLeaseUntilIso: leaseActive
          ? (rl?.inFlightLeaseUntil?.toISOString() ?? null)
          : null,
        gdsYieldActive,
        activeGdsLockUntilIso: gdsYieldActive
          ? (rl?.activeGdsLockUntil?.toISOString() ?? null)
          : null,
        quarantinedItemCount,
        walletCreditPkr,
        latestRun: run
          ? {
              runId: run.runId,
              phase: run.phase,
              status: run.status,
              startedAtIso: run.startedAt.toISOString(),
              finishedAtIso: run.finishedAt?.toISOString() ?? null,
              httpStatus: run.httpStatus,
              itemsFetched: run.itemsFetched,
              itemsChanged: run.itemsChanged,
              itemsPublished: run.itemsPublished,
              itemsStaged: run.itemsStaged,
              itemsQuarantined: run.itemsQuarantined,
              itemsClosed: run.itemsClosed,
              dropRatioPrev: run.dropRatioPrev,
              dropRatioCurr: run.dropRatioCurr,
              latestDropRatio,
              errorSummary: run.errorSummary,
              failureKind: run.failureKind,
            }
          : null,
        healthState,
      }
    }
  )

  return {
    generatedAtIso: new Date(nowMs).toISOString(),
    globalSettings: inputs.globalSettings,
    daemons,
    stagedItems: inputs.stagedItems ?? [],
    quarantinedItems: inputs.quarantinedItems,
    summary: {
      totalDaemons: daemons.length,
      healthyCount,
      cooldownCount,
      leaseBusyCount,
      degradedCount,
      pausedCount,
      unseededCount,
      totalQuarantinedItems,
      totalWalletCreditPkr,
    },
  }
}

// ==========================================
// 5. GROUPED UMRAH INVENTORY QUERIES (`UX-RT-04`, `T-061`)
// ==========================================

export interface QueryGroupedUmrahInventoryParams {
  readonly isSuperAdmin: boolean
  readonly page?: number
  readonly pageSize?: number
  readonly packageMode?: UmrahPackageMode
  readonly search?: string
  readonly gatewayId?: string
}

export async function queryGroupedUmrahInventory(
  params: QueryGroupedUmrahInventoryParams
): Promise<GroupedUmrahInventoryResult> {
  const page = Math.max(1, Math.trunc(params.page ?? 1))
  const pageSize = Math.min(50, Math.max(1, Math.trunc(params.pageSize ?? 25)))
  const offset = (page - 1) * pageSize
  const nowMs = Date.now()

  const conditions: SQL[] = [isNull(umrahFlightGroups.archivedAt)]
  if (params.packageMode) {
    conditions.push(eq(umrahFlightGroups.packageMode, params.packageMode))
  }
  if (params.gatewayId) {
    conditions.push(eq(umrahFlightGroups.departureCityId, params.gatewayId))
  }
  const trimmedSearch = params.search?.trim()
  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`
    const searchCond = or(
      ilike(umrahFlightGroups.batchCode, pattern),
      ilike(umrahFlightGroups.airlineNameSnapshot, pattern),
      ilike(umrahFlightGroups.outboundFlightNo, pattern),
      ilike(umrahFlightGroups.returnFlightNo, pattern),
      ilike(umrahFlightGroups.arrivalAirportCode, pattern)
    )
    if (searchCond) conditions.push(searchCond)
  }

  const whereClause = and(...conditions)

  const [countRows, groupRows, gatewayRows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(umrahFlightGroups)
      .where(whereClause),
    db
      .select({
        id: umrahFlightGroups.id,
        batchCode: umrahFlightGroups.batchCode,
        packageMode: umrahFlightGroups.packageMode,
        departureCityId: umrahFlightGroups.departureCityId,
        gatewayCode: departureCities.airportCode,
        gatewayCityName: departureCities.cityName,
        arrivalAirportCode: umrahFlightGroups.arrivalAirportCode,
        airlineId: umrahFlightGroups.airlineId,
        airlineIata: airlines.iataCode,
        airlineName: sql<string | null>`coalesce(${airlines.name}, ${umrahFlightGroups.airlineNameSnapshot})`,
        departureDate: umrahFlightGroups.departureDate,
        returnDate: umrahFlightGroups.returnDate,
        durationDays: umrahFlightGroups.durationDays,
        outboundFlightNo: umrahFlightGroups.outboundFlightNo,
        outboundDepTime: umrahFlightGroups.outboundDepTime,
        outboundArrTime: umrahFlightGroups.outboundArrTime,
        returnFlightNo: umrahFlightGroups.returnFlightNo,
        returnDepTime: umrahFlightGroups.returnDepTime,
        returnArrTime: umrahFlightGroups.returnArrTime,
        isDirect: umrahFlightGroups.isDirect,
        stopsCount: umrahFlightGroups.stopsCount,
        totalSeats: umrahFlightGroups.totalSeats,
        bookedSeats: umrahFlightGroups.bookedSeats,
        vendorAvailableSeats: umrahFlightGroups.vendorAvailableSeats,
        localUnconfirmedHolds: umrahFlightGroups.localUnconfirmedHolds,
        seatsPlus: umrahFlightGroups.seatsPlus,
        status: umrahFlightGroups.status,
        lastSyncedAt: umrahFlightGroups.lastSyncedAt,
        supplierId: umrahFlightGroups.supplierId,
        supplierName: suppliers.name,
      })
      .from(umrahFlightGroups)
      .leftJoin(
        departureCities,
        eq(umrahFlightGroups.departureCityId, departureCities.id)
      )
      .leftJoin(airlines, eq(umrahFlightGroups.airlineId, airlines.id))
      .leftJoin(suppliers, eq(umrahFlightGroups.supplierId, suppliers.id))
      .where(whereClause)
      .orderBy(
        sql`${umrahFlightGroups.departureDate} ASC NULLS LAST`,
        desc(umrahFlightGroups.createdAt)
      )
      .limit(pageSize)
      .offset(offset),
    db
      .select({
        id: departureCities.id,
        cityName: departureCities.cityName,
        airportCode: departureCities.airportCode,
      })
      .from(departureCities)
      .where(eq(departureCities.isActive, true))
      .orderBy(asc(departureCities.sortOrder), asc(departureCities.cityName)),
  ])

  const groupIds = groupRows.map((row) => row.id)
  const aggByGroupId = new Map<
    string,
    {
      optionCount: number
      publishedOptionCount: number
      minLeadPricePkr: number | null
      flashDealCount: number
    }
  >()

  if (groupIds.length > 0) {
    const optionStats = await db
      .select({
        flightGroupId: umrahPackageOptions.flightGroupId,
        isPublished: umrahPackageOptions.isPublished,
        leadPricePkr: umrahPackageOptions.leadPricePkr,
        promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
        promoEndsAt: umrahPackageOptions.promoEndsAt,
      })
      .from(umrahPackageOptions)
      .where(
        and(
          inArray(umrahPackageOptions.flightGroupId, groupIds),
          isNull(umrahPackageOptions.archivedAt)
        )
      )

    for (const opt of optionStats) {
      const current = aggByGroupId.get(opt.flightGroupId) ?? {
        optionCount: 0,
        publishedOptionCount: 0,
        minLeadPricePkr: null,
        flashDealCount: 0,
      }
      current.optionCount += 1
      if (opt.isPublished) current.publishedOptionCount += 1
      if (
        typeof opt.leadPricePkr === "number" &&
        opt.leadPricePkr > 0 &&
        (current.minLeadPricePkr === null ||
          opt.leadPricePkr < current.minLeadPricePkr)
      ) {
        current.minLeadPricePkr = opt.leadPricePkr
      }
      if (isPromoActive(opt.promoDiscountPkr, opt.promoEndsAt, nowMs)) {
        current.flashDealCount += 1
      }
      aggByGroupId.set(opt.flightGroupId, current)
    }
  }

  const groups: GroupedFlightGroupSummary[] = groupRows.map((row) => {
    const agg = aggByGroupId.get(row.id) ?? {
      optionCount: 0,
      publishedOptionCount: 0,
      minLeadPricePkr: null,
      flashDealCount: 0,
    }
    const base: GroupedFlightGroupSummary = {
      id: row.id,
      batchCode: params.isSuperAdmin
        ? row.batchCode
        : maskVendorCodePrefix(row.batchCode),
      packageMode: row.packageMode,
      departureCityId: row.departureCityId,
      gatewayCode: row.gatewayCode,
      gatewayCityName: row.gatewayCityName,
      arrivalAirportCode: row.arrivalAirportCode,
      airlineId: row.airlineId,
      airlineIata: row.airlineIata,
      airlineName: row.airlineName,
      departureDate: row.departureDate,
      returnDate: row.returnDate,
      durationDays: row.durationDays,
      outboundFlightNo: row.outboundFlightNo,
      outboundDepTime: row.outboundDepTime,
      outboundArrTime: row.outboundArrTime,
      returnFlightNo: row.returnFlightNo,
      returnDepTime: row.returnDepTime,
      returnArrTime: row.returnArrTime,
      isDirect: row.isDirect,
      stopsCount: row.stopsCount,
      totalSeats: row.totalSeats,
      bookedSeats: row.bookedSeats,
      seatsRemaining: Math.max(0, row.totalSeats - row.bookedSeats),
      vendorAvailableSeats: row.vendorAvailableSeats,
      localUnconfirmedHolds: row.localUnconfirmedHolds,
      seatsPlus: row.seatsPlus,
      status: row.status,
      optionCount: agg.optionCount,
      publishedOptionCount: agg.publishedOptionCount,
      minLeadPricePkr: agg.minLeadPricePkr,
      flashDealCount: agg.flashDealCount,
      lastSyncedAtIso: row.lastSyncedAt?.toISOString() ?? null,
    }
    if (!params.isSuperAdmin) {
      return base
    }
    return {
      ...base,
      supplierId: row.supplierId,
      supplierName: row.supplierName ?? "Unknown Supplier",
    }
  })

  return {
    totalGroups: countRows[0]?.total ?? 0,
    page,
    pageSize,
    groups,
    gateways: gatewayRows,
  }
}

export async function queryFlightGroupOptions(params: {
  readonly flightGroupId: string
  readonly isSuperAdmin: boolean
  readonly nowMs?: number
}): Promise<RedactedPackageOptionRow[]> {
  const nowMs = params.nowMs ?? Date.now()

  const optionRows = await db
    .select({
      id: umrahPackageOptions.id,
      flightGroupId: umrahPackageOptions.flightGroupId,
      slug: umrahPackageOptions.slug,
      optionCode: umrahPackageOptions.optionCode,
      title: umrahPackageOptions.title,
      tier: umrahPackageOptions.tier,
      supplierId: umrahPackageOptions.supplierId,
      supplierName: suppliers.name,
      vendorExternalRef: umrahPackageOptions.vendorExternalRef,
      rawOptionRef: umrahPackageOptions.rawOptionRef,
      upstreamSource: umrahPackageOptions.upstreamSource,
      priceBasis: umrahPackageOptions.priceBasis,
      comTypeFlag: umrahPackageOptions.comTypeFlag,
      commissionDeductionPkr: umrahPackageOptions.commissionDeductionPkr,
      totalMakkahNights: umrahPackageOptions.totalMakkahNights,
      totalMadinahNights: umrahPackageOptions.totalMadinahNights,
      hotelMealPlan: umrahPackageOptions.hotelMealPlan,
      includesVisa: umrahPackageOptions.includesVisa,
      includesTransport: umrahPackageOptions.includesTransport,
      includesZiyarat: umrahPackageOptions.includesZiyarat,
      giftedInclusions: umrahPackageOptions.giftedInclusions,
      isLeadOption: umrahPackageOptions.isLeadOption,
      isFeatured: umrahPackageOptions.isFeatured,
      isPublished: umrahPackageOptions.isPublished,
      seoIndexable: umrahPackageOptions.seoIndexable,
      quarantineReason: umrahPackageOptions.quarantineReason,
      netSharingPkr: umrahPackageOptions.netSharingPkr,
      netQuintPkr: umrahPackageOptions.netQuintPkr,
      netQuadPkr: umrahPackageOptions.netQuadPkr,
      netTriplePkr: umrahPackageOptions.netTriplePkr,
      netDoublePkr: umrahPackageOptions.netDoublePkr,
      netCwbPkr: umrahPackageOptions.netCwbPkr,
      netInfantPkr: umrahPackageOptions.netInfantPkr,
      sharingPkr: umrahPackageOptions.sharingPkr,
      quintPkr: umrahPackageOptions.quintPkr,
      quadPkr: umrahPackageOptions.quadPkr,
      triplePkr: umrahPackageOptions.triplePkr,
      doublePkr: umrahPackageOptions.doublePkr,
      cwbPkr: umrahPackageOptions.cwbPkr,
      infantPkr: umrahPackageOptions.infantPkr,
      leadPricePkr: umrahPackageOptions.leadPricePkr,
      promoDiscountPkr: umrahPackageOptions.promoDiscountPkr,
      promoEndsAt: umrahPackageOptions.promoEndsAt,
      lockRetailPrices: umrahPackageOptions.lockRetailPrices,
      lockCuratedHotels: umrahPackageOptions.lockCuratedHotels,
      customMarkupMode: umrahPackageOptions.customMarkupMode,
      customMarkupValue: umrahPackageOptions.customMarkupValue,
      lastSyncedAt: umrahPackageOptions.lastSyncedAt,
    })
    .from(umrahPackageOptions)
    .leftJoin(suppliers, eq(umrahPackageOptions.supplierId, suppliers.id))
    .where(
      and(
        eq(umrahPackageOptions.flightGroupId, params.flightGroupId),
        isNull(umrahPackageOptions.archivedAt)
      )
    )
    .orderBy(
      desc(umrahPackageOptions.isLeadOption),
      sql`${umrahPackageOptions.leadPricePkr} ASC NULLS LAST`,
      asc(umrahPackageOptions.createdAt)
    )

  if (optionRows.length === 0) {
    return []
  }

  const optionIds = optionRows.map((r) => r.id)
  const stayRows = await db
    .select({
      id: umrahPackageStayLegs.id,
      packageOptionId: umrahPackageStayLegs.packageOptionId,
      legOrder: umrahPackageStayLegs.legOrder,
      city: umrahPackageStayLegs.city,
      hotelId: umrahPackageStayLegs.hotelId,
      hotelNameSnapshot: umrahPackageStayLegs.hotelNameSnapshot,
      starsSnapshot: umrahPackageStayLegs.starsSnapshot,
      distanceMetersSnapshot: umrahPackageStayLegs.distanceMetersSnapshot,
      isShuttle: umrahPackageStayLegs.isShuttle,
      propertyGuarantee: umrahPackageStayLegs.propertyGuarantee,
      nights: umrahPackageStayLegs.nights,
      checkInDate: umrahPackageStayLegs.checkInDate,
      checkOutDate: umrahPackageStayLegs.checkOutDate,
    })
    .from(umrahPackageStayLegs)
    .where(inArray(umrahPackageStayLegs.packageOptionId, optionIds))
    .orderBy(asc(umrahPackageStayLegs.legOrder))

  const staysByOptionId = new Map<string, FlightGroupStayLegItem[]>()
  for (const leg of stayRows) {
    const list = staysByOptionId.get(leg.packageOptionId) ?? []
    list.push({
      id: leg.id,
      legOrder: leg.legOrder,
      city: leg.city,
      hotelId: leg.hotelId,
      hotelNameSnapshot: params.isSuperAdmin
        ? leg.hotelNameSnapshot
        : scrubAdminTextForStaff(leg.hotelNameSnapshot),
      starsSnapshot: leg.starsSnapshot,
      distanceMetersSnapshot: leg.distanceMetersSnapshot,
      isShuttle: leg.isShuttle,
      propertyGuarantee: leg.propertyGuarantee,
      nights: leg.nights,
      checkInDate: leg.checkInDate,
      checkOutDate: leg.checkOutDate,
    })
    staysByOptionId.set(leg.packageOptionId, list)
  }

  return optionRows.map((row) => {
    const base: RedactedPackageOptionRow = {
      id: row.id,
      flightGroupId: row.flightGroupId,
      slug: row.slug,
      optionCode: params.isSuperAdmin
        ? row.optionCode
        : maskVendorCodePrefix(row.optionCode),
      title: params.isSuperAdmin ? row.title : scrubAdminTextForStaff(row.title),
      tier: row.tier,
      totalMakkahNights: row.totalMakkahNights,
      totalMadinahNights: row.totalMadinahNights,
      hotelMealPlan: row.hotelMealPlan,
      includesVisa: row.includesVisa,
      includesTransport: row.includesTransport,
      includesZiyarat: row.includesZiyarat,
      giftedInclusions: Array.isArray(row.giftedInclusions)
        ? row.giftedInclusions.map((inc) =>
            params.isSuperAdmin ? inc : scrubAdminTextForStaff(inc)
          )
        : [],
      isLeadOption: row.isLeadOption,
      isFeatured: row.isFeatured,
      isPublished: row.isPublished,
      seoIndexable: row.seoIndexable,
      quarantineReason: row.quarantineReason
        ? params.isSuperAdmin
          ? row.quarantineReason
          : scrubAdminTextForStaff(row.quarantineReason)
        : null,
      sharingPkr: row.sharingPkr,
      quintPkr: row.quintPkr,
      quadPkr: row.quadPkr,
      triplePkr: row.triplePkr,
      doublePkr: row.doublePkr,
      cwbPkr: row.cwbPkr,
      infantPkr: row.infantPkr,
      leadPricePkr: row.leadPricePkr,
      promoDiscountPkr: row.promoDiscountPkr,
      promoEndsAtIso: row.promoEndsAt?.toISOString() ?? null,
      promoActive: isPromoActive(row.promoDiscountPkr, row.promoEndsAt, nowMs),
      lockRetailPrices: row.lockRetailPrices,
      lockCuratedHotels: row.lockCuratedHotels,
      stayLegs: staysByOptionId.get(row.id) ?? [],
      lastSyncedAtIso: row.lastSyncedAt?.toISOString() ?? null,
    }
    if (!params.isSuperAdmin) {
      return base
    }
    return {
      ...base,
      supplierId: row.supplierId,
      supplierName: row.supplierName ?? "Unknown Supplier",
      vendorExternalRef: row.vendorExternalRef,
      rawOptionRef: row.rawOptionRef,
      upstreamSource: row.upstreamSource,
      priceBasis: row.priceBasis,
      comTypeFlag: row.comTypeFlag,
      commissionDeductionPkr: row.commissionDeductionPkr,
      netSharingPkr: row.netSharingPkr,
      netQuintPkr: row.netQuintPkr,
      netQuadPkr: row.netQuadPkr,
      netTriplePkr: row.netTriplePkr,
      netDoublePkr: row.netDoublePkr,
      netCwbPkr: row.netCwbPkr,
      netInfantPkr: row.netInfantPkr,
      customMarkupMode: row.customMarkupMode,
      customMarkupValue: row.customMarkupValue,
    }
  })
}

export async function queryV2GroupTickets(params: {
  readonly isSuperAdmin: boolean
  readonly page?: number
  readonly pageSize?: number
  readonly category?: GroupTicketCategory
  readonly search?: string
  readonly nowMs?: number
}): Promise<V2GroupTicketsResult> {
  const page = Math.max(1, Math.trunc(params.page ?? 1))
  const pageSize = Math.min(100, Math.max(1, Math.trunc(params.pageSize ?? 40)))
  const offset = (page - 1) * pageSize
  const nowMs = params.nowMs ?? Date.now()

  const conditions: SQL[] = [isNull(groupTickets.archivedAt)]
  if (params.category) {
    conditions.push(eq(groupTickets.category, params.category))
  }
  const trimmedSearch = params.search?.trim()
  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`
    const searchCond = or(
      ilike(groupTickets.ticketCode, pattern),
      ilike(groupTickets.sector, pattern),
      ilike(groupTickets.airlineNameSnapshot, pattern),
      ilike(groupTickets.outboundFlightNumber, pattern),
      ilike(groupTickets.originCode, pattern),
      ilike(groupTickets.destinationCode, pattern)
    )
    if (searchCond) conditions.push(searchCond)
  }

  const whereClause = and(...conditions)

  const [countRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(groupTickets)
      .where(whereClause),
    db
      .select({
        id: groupTickets.id,
        slug: groupTickets.slug,
        ticketCode: groupTickets.ticketCode,
        category: groupTickets.category,
        isRoundTrip: groupTickets.isRoundTrip,
        originCode: groupTickets.originCode,
        destinationCode: groupTickets.destinationCode,
        sector: groupTickets.sector,
        airlineName: groupTickets.airlineNameSnapshot,
        airlineIata: airlines.iataCode,
        outboundFlightNumber: groupTickets.outboundFlightNumber,
        outboundDate: groupTickets.outboundDate,
        outboundTime: groupTickets.outboundTime,
        returnFlightNumber: groupTickets.returnFlightNumber,
        returnDate: groupTickets.returnDate,
        returnTime: groupTickets.returnTime,
        baggageAllowance: groupTickets.baggageAllowance,
        totalSeats: groupTickets.totalSeats,
        bookedSeats: groupTickets.bookedSeats,
        vendorAvailableSeats: groupTickets.vendorAvailableSeats,
        localUnconfirmedHolds: groupTickets.localUnconfirmedHolds,
        seatsPlus: groupTickets.seatsPlus,
        status: groupTickets.status,
        adultPricePkr: groupTickets.adultPricePkr,
        childPricePkr: groupTickets.childPricePkr,
        infantPricePkr: groupTickets.infantPricePkr,
        promoDiscountPkr: groupTickets.promoDiscountPkr,
        promoEndsAt: groupTickets.promoEndsAt,
        isActive: groupTickets.isActive,
        isFeatured: groupTickets.isFeatured,
        lockRetailPrices: groupTickets.lockRetailPrices,
        lastSyncedAt: groupTickets.lastSyncedAt,
        supplierId: groupTickets.supplierId,
        supplierName: suppliers.name,
        vendorExternalRef: groupTickets.vendorExternalRef,
        upstreamSource: groupTickets.upstreamSource,
        priceBasis: groupTickets.priceBasis,
        commissionDeductionPkr: groupTickets.commissionDeductionPkr,
        netAdultPkr: groupTickets.netAdultPkr,
        netChildPkr: groupTickets.netChildPkr,
        netInfantPkr: groupTickets.netInfantPkr,
        markupMode: groupTickets.markupMode,
        markupValue: groupTickets.markupValue,
      })
      .from(groupTickets)
      .leftJoin(airlines, eq(groupTickets.airlineId, airlines.id))
      .leftJoin(suppliers, eq(groupTickets.supplierId, suppliers.id))
      .where(whereClause)
      .orderBy(asc(groupTickets.outboundDate), desc(groupTickets.createdAt))
      .limit(pageSize)
      .offset(offset),
  ])

  const tickets: RedactedGroupTicketRow[] = rows.map((row) => {
    const base: RedactedGroupTicketRow = {
      id: row.id,
      slug: row.slug,
      ticketCode: params.isSuperAdmin
        ? row.ticketCode
        : maskVendorCodePrefix(row.ticketCode),
      category: row.category,
      isRoundTrip: row.isRoundTrip,
      originCode: row.originCode,
      destinationCode: row.destinationCode,
      sector: row.sector,
      airlineName: row.airlineName,
      airlineIata: row.airlineIata,
      outboundFlightNumber: row.outboundFlightNumber,
      outboundDate: row.outboundDate,
      outboundTime: row.outboundTime,
      returnFlightNumber: row.returnFlightNumber,
      returnDate: row.returnDate,
      returnTime: row.returnTime,
      baggageAllowance: row.baggageAllowance,
      totalSeats: row.totalSeats,
      bookedSeats: row.bookedSeats,
      seatsRemaining: Math.max(0, row.totalSeats - row.bookedSeats),
      vendorAvailableSeats: row.vendorAvailableSeats,
      localUnconfirmedHolds: row.localUnconfirmedHolds,
      seatsPlus: row.seatsPlus,
      status: row.status,
      adultPricePkr: row.adultPricePkr,
      childPricePkr: row.childPricePkr,
      infantPricePkr: row.infantPricePkr,
      promoDiscountPkr: row.promoDiscountPkr,
      promoEndsAtIso: row.promoEndsAt?.toISOString() ?? null,
      promoActive: isPromoActive(row.promoDiscountPkr, row.promoEndsAt, nowMs),
      isActive: row.isActive,
      isPublished: row.isActive,
      isFeatured: row.isFeatured,
      lockRetailPrices: row.lockRetailPrices,
      lastSyncedAtIso: row.lastSyncedAt?.toISOString() ?? null,
    }
    if (!params.isSuperAdmin) {
      return base
    }
    return {
      ...base,
      ...(row.supplierId ? { supplierId: row.supplierId } : {}),
      supplierName: row.supplierName,
      vendorExternalRef: row.vendorExternalRef,
      upstreamSource: row.upstreamSource,
      priceBasis: row.priceBasis,
      commissionDeductionPkr: row.commissionDeductionPkr,
      netAdultPkr: row.netAdultPkr,
      netChildPkr: row.netChildPkr,
      netInfantPkr: row.netInfantPkr,
      markupMode: row.markupMode,
      markupValue: row.markupValue,
    }
  })

  return {
    totalTickets: countRows[0]?.total ?? 0,
    page,
    pageSize,
    tickets,
  }
}

// ==========================================
// 6. `D-10` RATE CARDS SNAPSHOT (`T-061` REDACTED)
// ==========================================

export async function queryD10RateCardsSnapshot(params: {
  readonly isSuperAdmin: boolean
}): Promise<D10RateCardsSnapshot> {
  const [
    hotelRows,
    visaRows,
    transportRows,
    hotelOptions,
    vehicleOptions,
    sectorOptions,
    supplierOptions,
  ] = await Promise.all([
    db
      .select({
        id: hotelRateCards.id,
        supplierId: hotelRateCards.supplierId,
        supplierName: suppliers.name,
        hotelId: hotelRateCards.hotelId,
        hotelName: hotels.name,
        city: hotelRateCards.city,
        poolLabel: hotelRateCards.poolLabel,
        zoneDistanceMaxMeters: hotelRateCards.zoneDistanceMaxMeters,
        vendorRateRef: hotelRateCards.vendorRateRef,
        vendorRoomLabel: hotelRateCards.vendorRoomLabel,
        roomKind: hotelRateCards.roomKind,
        minOccupancy: hotelRateCards.minOccupancy,
        maxOccupancy: hotelRateCards.maxOccupancy,
        pricingBasis: hotelRateCards.pricingBasis,
        mealPlan: hotelRateCards.mealPlan,
        propertyGuarantee: hotelRateCards.propertyGuarantee,
        currency: hotelRateCards.currency,
        vendorPayableAmount: hotelRateCards.vendorPayableAmount,
        taxMode: hotelRateCards.taxMode,
        taxMultiplier: hotelRateCards.taxMultiplier,
        vendorRoePkrPerSar: hotelRateCards.vendorRoePkrPerSar,
        dateScope: hotelRateCards.dateScope,
        validFrom: hotelRateCards.validFrom,
        validUntil: hotelRateCards.validUntil,
        weekdayMask: hotelRateCards.weekdayMask,
        isPeakOverride: hotelRateCards.isPeakOverride,
        hygieneStatus: hotelRateCards.hygieneStatus,
        quarantineReason: hotelRateCards.quarantineReason,
        lastSyncedAt: hotelRateCards.lastSyncedAt,
      })
      .from(hotelRateCards)
      .leftJoin(hotels, eq(hotelRateCards.hotelId, hotels.id))
      .leftJoin(suppliers, eq(hotelRateCards.supplierId, suppliers.id))
      .orderBy(
        asc(hotelRateCards.city),
        asc(hotelRateCards.hygieneStatus),
        desc(hotelRateCards.updatedAt)
      )
      .limit(250),
    db
      .select({
        id: visaRateCards.id,
        supplierId: visaRateCards.supplierId,
        supplierName: suppliers.name,
        vendorRateRef: visaRateCards.vendorRateRef,
        visaBundleType: visaRateCards.visaBundleType,
        durationBand: visaRateCards.durationBand,
        currency: visaRateCards.currency,
        adultPayable: visaRateCards.adultPayable,
        childPayable: visaRateCards.childPayable,
        infantPayable: visaRateCards.infantPayable,
        vendorRoePkrPerSar: visaRateCards.vendorRoePkrPerSar,
        retailStandalonePkr: visaRateCards.retailStandalonePkr,
        dateScope: visaRateCards.dateScope,
        validFrom: visaRateCards.validFrom,
        validUntil: visaRateCards.validUntil,
        isPeakOverride: visaRateCards.isPeakOverride,
        hygieneStatus: visaRateCards.hygieneStatus,
        quarantineReason: visaRateCards.quarantineReason,
        lastSyncedAt: visaRateCards.lastSyncedAt,
      })
      .from(visaRateCards)
      .leftJoin(suppliers, eq(visaRateCards.supplierId, suppliers.id))
      .orderBy(
        asc(visaRateCards.hygieneStatus),
        asc(visaRateCards.durationBand),
        desc(visaRateCards.updatedAt)
      )
      .limit(200),
    db
      .select({
        id: transportRateCards.id,
        supplierId: transportRateCards.supplierId,
        supplierName: suppliers.name,
        vendorRateRef: transportRateCards.vendorRateRef,
        sectorId: transportRateCards.sectorId,
        sectorCode: transportSectors.code,
        serviceKind: transportRateCards.serviceKind,
        routeCode: transportRateCards.routeCode,
        routeLabel: transportRateCards.routeLabel,
        originCity: transportRateCards.originCity,
        destinationCity: transportRateCards.destinationCity,
        isDirected: transportRateCards.isDirected,
        vehicleId: transportRateCards.vehicleId,
        vehicleName: vehicles.name,
        bookingMode: transportRateCards.bookingMode,
        currency: transportRateCards.currency,
        vendorPayableAmount: transportRateCards.vendorPayableAmount,
        vendorRoePkrPerSar: transportRateCards.vendorRoePkrPerSar,
        dateScope: transportRateCards.dateScope,
        validFrom: transportRateCards.validFrom,
        validUntil: transportRateCards.validUntil,
        isPeakOverride: transportRateCards.isPeakOverride,
        hygieneStatus: transportRateCards.hygieneStatus,
        quarantineReason: transportRateCards.quarantineReason,
        lastSyncedAt: transportRateCards.lastSyncedAt,
      })
      .from(transportRateCards)
      .innerJoin(vehicles, eq(transportRateCards.vehicleId, vehicles.id))
      .leftJoin(
        transportSectors,
        eq(transportRateCards.sectorId, transportSectors.id)
      )
      .leftJoin(suppliers, eq(transportRateCards.supplierId, suppliers.id))
      .orderBy(
        asc(transportRateCards.hygieneStatus),
        asc(transportRateCards.routeLabel),
        desc(transportRateCards.updatedAt)
      )
      .limit(250),
    db
      .select({ id: hotels.id, name: hotels.name, city: hotels.city })
      .from(hotels)
      .where(eq(hotels.isActive, true))
      .orderBy(asc(hotels.city), asc(hotels.name))
      .limit(300),
    db
      .select({ id: vehicles.id, name: vehicles.name })
      .from(vehicles)
      .where(eq(vehicles.isActive, true))
      .orderBy(asc(vehicles.sortOrder), asc(vehicles.name)),
    db
      .select({
        id: transportSectors.id,
        code: transportSectors.code,
        label: transportSectors.label,
      })
      .from(transportSectors)
      .where(eq(transportSectors.isActive, true))
      .orderBy(asc(transportSectors.sortOrder), asc(transportSectors.label)),
    params.isSuperAdmin
      ? db
          .select({
            id: suppliers.id,
            name: suppliers.name,
            slug: suppliers.slug,
            vendorAdapter: suppliers.vendorAdapter,
          })
          .from(suppliers)
          .orderBy(asc(suppliers.priorityRank), asc(suppliers.name))
      : Promise.resolve([]),
  ])

  const hotelCards: RedactedHotelRateCardRow[] = hotelRows.map((row) => {
    const base: RedactedHotelRateCardRow = {
      id: row.id,
      hotelId: row.hotelId,
      hotelName: row.hotelName
        ? params.isSuperAdmin
          ? row.hotelName
          : scrubAdminTextForStaff(row.hotelName)
        : null,
      city: row.city,
      poolLabel: row.poolLabel
        ? params.isSuperAdmin
          ? row.poolLabel
          : scrubAdminTextForStaff(row.poolLabel)
        : null,
      zoneDistanceMaxMeters: row.zoneDistanceMaxMeters,
      vendorRoomLabel: row.vendorRoomLabel
        ? params.isSuperAdmin
          ? row.vendorRoomLabel
          : scrubAdminTextForStaff(row.vendorRoomLabel)
        : null,
      roomKind: row.roomKind,
      minOccupancy: row.minOccupancy,
      maxOccupancy: row.maxOccupancy,
      pricingBasis: row.pricingBasis,
      mealPlan: row.mealPlan,
      propertyGuarantee: row.propertyGuarantee,
      currency: row.currency,
      taxMode: row.taxMode,
      taxMultiplier: Number(row.taxMultiplier),
      dateScope: row.dateScope,
      validFrom: row.validFrom,
      validUntil: row.validUntil,
      weekdayMask: row.weekdayMask,
      isPeakOverride: row.isPeakOverride,
      hygieneStatus: row.hygieneStatus,
      quarantineReason: row.quarantineReason
        ? params.isSuperAdmin
          ? row.quarantineReason
          : scrubAdminTextForStaff(row.quarantineReason)
        : null,
      lastSyncedAtIso: row.lastSyncedAt.toISOString(),
    }
    if (!params.isSuperAdmin) {
      return base
    }
    return {
      ...base,
      supplierId: row.supplierId,
      supplierName: row.supplierName ?? "Unknown Supplier",
      vendorRateRef: row.vendorRateRef,
      vendorPayableAmount: Number(row.vendorPayableAmount),
      vendorRoePkrPerSar:
        row.vendorRoePkrPerSar !== null ? Number(row.vendorRoePkrPerSar) : null,
    }
  })

  const visaCards: RedactedVisaRateCardRow[] = visaRows.map((row) => {
    const base: RedactedVisaRateCardRow = {
      id: row.id,
      visaBundleType: row.visaBundleType,
      durationBand: row.durationBand,
      currency: row.currency,
      retailStandalonePkr: row.retailStandalonePkr,
      dateScope: row.dateScope,
      validFrom: row.validFrom,
      validUntil: row.validUntil,
      isPeakOverride: row.isPeakOverride,
      hygieneStatus: row.hygieneStatus,
      quarantineReason: row.quarantineReason
        ? params.isSuperAdmin
          ? row.quarantineReason
          : scrubAdminTextForStaff(row.quarantineReason)
        : null,
      lastSyncedAtIso: row.lastSyncedAt.toISOString(),
    }
    if (!params.isSuperAdmin) {
      return base
    }
    return {
      ...base,
      supplierId: row.supplierId,
      supplierName: row.supplierName ?? "Unknown Supplier",
      vendorRateRef: row.vendorRateRef,
      adultPayable: Number(row.adultPayable),
      childPayable: row.childPayable !== null ? Number(row.childPayable) : null,
      infantPayable:
        row.infantPayable !== null ? Number(row.infantPayable) : null,
      vendorRoePkrPerSar:
        row.vendorRoePkrPerSar !== null ? Number(row.vendorRoePkrPerSar) : null,
    }
  })

  const transportCards: RedactedTransportRateCardRow[] = transportRows.map(
    (row) => {
      const base: RedactedTransportRateCardRow = {
        id: row.id,
        sectorId: row.sectorId,
        sectorCode: row.sectorCode,
        serviceKind: row.serviceKind,
        routeCode: row.routeCode,
        routeLabel: params.isSuperAdmin
          ? row.routeLabel
          : scrubAdminTextForStaff(row.routeLabel),
        originCity: row.originCity,
        destinationCity: row.destinationCity,
        isDirected: row.isDirected,
        vehicleId: row.vehicleId,
        vehicleName: row.vehicleName,
        bookingMode: row.bookingMode,
        currency: row.currency,
        dateScope: row.dateScope,
        validFrom: row.validFrom,
        validUntil: row.validUntil,
        isPeakOverride: row.isPeakOverride,
        hygieneStatus: row.hygieneStatus,
        quarantineReason: row.quarantineReason
          ? params.isSuperAdmin
            ? row.quarantineReason
            : scrubAdminTextForStaff(row.quarantineReason)
          : null,
        lastSyncedAtIso: row.lastSyncedAt.toISOString(),
      }
      if (!params.isSuperAdmin) {
        return base
      }
      return {
        ...base,
        supplierId: row.supplierId,
        supplierName: row.supplierName ?? "Unknown Supplier",
        vendorRateRef: row.vendorRateRef,
        vendorPayableAmount: Number(row.vendorPayableAmount),
        vendorRoePkrPerSar:
          row.vendorRoePkrPerSar !== null
            ? Number(row.vendorRoePkrPerSar)
            : null,
      }
    }
  )

  const quarantinedHotels = hotelCards.filter(
    (r) => r.hygieneStatus === "quarantined"
  ).length
  const quarantinedVisas = visaCards.filter(
    (r) => r.hygieneStatus === "quarantined"
  ).length
  const quarantinedTransport = transportCards.filter(
    (r) => r.hygieneStatus === "quarantined"
  ).length

  return {
    hotels: hotelCards,
    visas: visaCards,
    transport: transportCards,
    counts: {
      hotels: hotelCards.length,
      visas: visaCards.length,
      transport: transportCards.length,
      quarantinedHotels,
      quarantinedVisas,
      quarantinedTransport,
      totalQuarantined:
        quarantinedHotels + quarantinedVisas + quarantinedTransport,
    },
    options: {
      hotels: hotelOptions,
      vehicles: vehicleOptions,
      sectors: sectorOptions,
      ...(params.isSuperAdmin ? { suppliers: supplierOptions } : {}),
    },
  }
}

// ==========================================
// 7. `super_admin` 12-DAEMON SYNC HEALTH DB LOADER
// ==========================================

function extractStagedItemTitle(
  payloadJson: unknown,
  fallbackRef: string
): string {
  if (payloadJson && typeof payloadJson === "object") {
    const record = payloadJson as Record<string, unknown>
    if (typeof record.title === "string" && record.title.trim().length > 0) {
      return record.title.trim()
    }
    if (typeof record.sector === "string" && record.sector.trim().length > 0) {
      return record.sector.trim()
    }
  }
  return fallbackRef
}

export async function queryTwelveDaemonSyncHealth(params?: {
  readonly nowMs?: number
}): Promise<TwelveDaemonSyncHealthSnapshot> {
  const nowMs = params?.nowMs ?? Date.now()

  const [
    settingsRows,
    supplierRows,
    rateLimitRows,
    runRows,
    quarantinedCountRows,
    stagedItemRows,
    quarantinedItemRows,
    walletRows,
  ] = await Promise.all([
    db
      .select()
      .from(vendorSyncSettings)
      .where(eq(vendorSyncSettings.id, "default"))
      .limit(1),
    db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        slug: suppliers.slug,
        codePrefix: suppliers.codePrefix,
        vendorAdapter: suppliers.vendorAdapter,
        isActive: suppliers.isActive,
        requiresPortal2fa: suppliers.requiresPortal2fa,
        autoPublishPackages: suppliers.autoPublishPackages,
        autoPublishTickets: suppliers.autoPublishTickets,
        commissionDeductionPkr: suppliers.commissionDeductionPkr,
        ticketUmrahCommissionDeductionPkr:
          suppliers.ticketUmrahCommissionDeductionPkr,
        ticketOtherCommissionDeductionPkr:
          suppliers.ticketOtherCommissionDeductionPkr,
        umrahMarkupMode: suppliers.umrahMarkupMode,
        umrahMarkupValue: suppliers.umrahMarkupValue,
        ticketMarkupMode: suppliers.ticketMarkupMode,
        ticketMarkupValue: suppliers.ticketMarkupValue,
        supplyRoleByVerticalJson: suppliers.supplyRoleByVerticalJson,
        d17RatePolicyJson: suppliers.d17RatePolicyJson,
      })
      .from(suppliers),
    db.select().from(vendorRateLimitState),
    db
      .select({
        supplierId: vendorSyncRuns.supplierId,
        runId: vendorSyncRuns.runId,
        phase: vendorSyncRuns.phase,
        status: vendorSyncRuns.status,
        startedAt: vendorSyncRuns.startedAt,
        finishedAt: vendorSyncRuns.finishedAt,
        httpStatus: vendorSyncRuns.httpStatus,
        itemsFetched: vendorSyncRuns.itemsFetched,
        itemsChanged: vendorSyncRuns.itemsChanged,
        itemsPublished: vendorSyncRuns.itemsPublished,
        itemsStaged: vendorSyncRuns.itemsStaged,
        itemsQuarantined: vendorSyncRuns.itemsQuarantined,
        itemsClosed: vendorSyncRuns.itemsClosed,
        dropRatioPrev: vendorSyncRuns.dropRatioPrev,
        dropRatioCurr: vendorSyncRuns.dropRatioCurr,
        errorSummary: vendorSyncRuns.errorSummary,
        failureKind: vendorSyncRuns.failureKind,
      })
      .from(vendorSyncRuns)
      .orderBy(desc(vendorSyncRuns.startedAt))
      .limit(120),
    db
      .select({
        supplierId: vendorSyncItems.supplierId,
        count: sql<number>`count(*)::int`,
      })
      .from(vendorSyncItems)
      .where(eq(vendorSyncItems.status, "quarantined"))
      .groupBy(vendorSyncItems.supplierId),
    db
      .select({
        id: vendorSyncItems.id,
        supplierId: vendorSyncItems.supplierId,
        supplierName: suppliers.name,
        vendorExternalRef: vendorSyncItems.vendorExternalRef,
        itemKind: vendorSyncItems.itemKind,
        flightGroupKey: vendorSyncItems.flightGroupKey,
        payloadJson: vendorSyncItems.payloadJson,
        lastSyncedAt: vendorSyncItems.lastSyncedAt,
      })
      .from(vendorSyncItems)
      .leftJoin(suppliers, eq(vendorSyncItems.supplierId, suppliers.id))
      .where(eq(vendorSyncItems.status, "staged"))
      .orderBy(desc(vendorSyncItems.lastSyncedAt))
      .limit(100),
    db
      .select({
        id: vendorSyncItems.id,
        supplierId: vendorSyncItems.supplierId,
        supplierName: suppliers.name,
        itemKind: vendorSyncItems.itemKind,
        vendorExternalRef: vendorSyncItems.vendorExternalRef,
        flightGroupKey: vendorSyncItems.flightGroupKey,
        upstreamSource: vendorSyncItems.upstreamSource,
        status: vendorSyncItems.status,
        lastSyncedAt: vendorSyncItems.lastSyncedAt,
      })
      .from(vendorSyncItems)
      .leftJoin(suppliers, eq(vendorSyncItems.supplierId, suppliers.id))
      .where(eq(vendorSyncItems.status, "quarantined"))
      .orderBy(desc(vendorSyncItems.lastSyncedAt))
      .limit(100),
    db
      .select({
        supplierId: supplierPayments.supplierId,
        unallocatedPkr: sql<number>`coalesce(sum(${supplierPayments.unallocatedPkr}), 0)::bigint`,
      })
      .from(supplierPayments)
      .where(isNull(supplierPayments.voidedAt))
      .groupBy(supplierPayments.supplierId),
  ])

  const settingsRow = settingsRows[0]
  const globalSettings: SyncGlobalSettingsView = settingsRow
    ? {
        id: settingsRow.id,
        globalEnabled: settingsRow.globalEnabled,
        windowStartPkt: settingsRow.windowStartPkt,
        windowEndPkt: settingsRow.windowEndPkt,
        cadenceMinutes: settingsRow.cadenceMinutes,
        dropBreakerRatio: Number(settingsRow.dropBreakerRatio),
        dropBreakerConfirmations: settingsRow.dropBreakerConfirmations,
        updatedByUserId: settingsRow.updatedByUserId,
        updatedAtIso: settingsRow.updatedAt.toISOString(),
      }
    : DEFAULT_SYNC_GLOBAL_SETTINGS

  const quarantinedCountsBySupplierId: Record<string, number> = {}
  for (const row of quarantinedCountRows) {
    quarantinedCountsBySupplierId[row.supplierId] = Number(row.count)
  }

  const walletCreditBySupplierId: Record<string, number> = {}
  for (const row of walletRows) {
    walletCreditBySupplierId[row.supplierId] = Number(row.unallocatedPkr)
  }

  const stagedItems: StagedSyncItemView[] = stagedItemRows.map((row) => ({
    id: row.id,
    supplierId: row.supplierId,
    supplierName: row.supplierName ?? "Unknown Supplier",
    vendorExternalRef: row.vendorExternalRef,
    itemKind: row.itemKind,
    flightGroupKey: row.flightGroupKey,
    title: extractStagedItemTitle(row.payloadJson, row.vendorExternalRef),
    lastSyncedAtIso: row.lastSyncedAt.toISOString(),
  }))

  const quarantinedItems: QuarantinedSyncItemView[] = quarantinedItemRows.map(
    (row) => ({
      id: row.id,
      supplierId: row.supplierId,
      supplierName: row.supplierName ?? "Unknown Supplier",
      itemKind: row.itemKind,
      vendorExternalRef: row.vendorExternalRef,
      flightGroupKey: row.flightGroupKey,
      upstreamSource: row.upstreamSource,
      status: row.status,
      lastSyncedAtIso: row.lastSyncedAt.toISOString(),
    })
  )

  return buildTwelveDaemonHealthSnapshot({
    globalSettings,
    suppliers: supplierRows,
    rateLimitStates: rateLimitRows,
    latestRuns: runRows,
    quarantinedCountsBySupplierId,
    walletCreditBySupplierId,
    stagedItems,
    quarantinedItems,
    nowMs,
  })
}
