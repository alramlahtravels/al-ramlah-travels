import { and, asc, eq, sql } from "drizzle-orm"
import {
  computeLiveGdsOfferPricing,
  computePackageOptionPricing,
} from "../lib/v2-engine/pricing-commission"
import {
  ALL_V2_VENDOR_ADAPTERS,
  V2_VENDOR_POLICIES,
} from "../lib/v2-engine/vendor-policy"
import type { Database } from "./index"
import * as schema from "./schema"
import type { SupplierTier, VendorAdapter } from "./schema/shared-enums"

export const V2_SEED_SHARE_TOKEN_ACTIVE =
  "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6"
export const V2_SEED_SHARE_TOKEN_DISCOUNT =
  "f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3b2a1"

export const V2_SEED_BANK_REF = "IBFT-SEED-2026-0001"

export interface V2SeedSummary {
  suppliersEnsured: number
  rateLimitStatesEnsured: number
  flightGroupsEnsured: number
  packageOptionsEnsured: number
  stayLegsEnsured: number
  hotelRateCardsEnsured: number
  visaRateCardsEnsured: number
  transportRateCardsEnsured: number
  vehicleAliasesEnsured: number
  customersEnsured: number
  quotesEnsured: number
  quoteOptionsEnsured: number
  liveGdsQuotesEnsured: number
  fulfillmentLinesEnsured: number
  supplierPaymentsEnsured: number
  allocationsEnsured: number
  scheduleAlertsEnsured: number
}

const SUPPLIER_TIER_BY_ADAPTER: Readonly<Record<VendorAdapter, SupplierTier>> = {
  manual: "direct",
  upsky_mcp: "direct",
  travelnetwork_mcp: "direct",
  travelsnetwork_gds: "consolidator",
  rahimia_mcp: "direct",
  skypass_mcp: "direct",
  kpt_mcp: "direct",
  jinnah_mcp: "direct",
  alsaboor_mcp: "direct",
  mct_mcp: "consolidator",
  amaarshoaib_mcp: "consolidator",
  alhaider_mcp: "direct",
  saer_mcp: "consolidator",
  tfc_mcp: "reseller",
}

const DEFAULT_ACTIVE_ADAPTERS: ReadonlySet<VendorAdapter> = new Set([
  "manual",
  "upsky_mcp",
  "jinnah_mcp",
  "saer_mcp",
  "tfc_mcp",
])

export function buildV2SupplierSeedRows(): Array<
  typeof schema.suppliers.$inferInsert
> {
  return ALL_V2_VENDOR_ADAPTERS.map((adapter) => {
    const policy = V2_VENDOR_POLICIES[adapter]
    const supportsCommission =
      policy.commission.umrahPackagePkr > 0 ||
      policy.commission.groupTicketUmrahPkr > 0 ||
      policy.commission.groupTicketOtherPkr > 0 ||
      policy.commission.liveGdsBaseCommissionPercent > 0

    return {
      name: policy.displayName,
      slug: policy.slug,
      codePrefix: policy.codePrefix,
      vendorAdapter: policy.adapter,
      supplierTier: SUPPLIER_TIER_BY_ADAPTER[adapter],
      priorityRank: policy.priorityRank,
      defaultPriceBasis: policy.defaultPriceBasis,
      supportsCommissionDeduction: supportsCommission,
      seatFulfillmentMode: policy.seatFulfillmentMode,
      bankSettlementReady: policy.bankSettlementReady,
      holdPolicySummary: policy.holdPolicySummary,
      requiresPortal2fa: policy.requiresPortal2fa,
      supplyRoleByVerticalJson: { ...policy.supplyRoleByVertical },
      d17RatePolicyJson: {
        enabledVerticals: [...policy.d17.enabledVerticals],
        minDelayMs: policy.d17.minDelayMs,
        maxDelayMs: policy.d17.maxDelayMs,
        maxCallsPerHour: policy.d17.maxCallsPerHour,
        cadenceMinutes: policy.d17.cadenceMinutes,
        dailyOnly: policy.d17.dailyOnly,
        ...(policy.d17.skipMinutesOfHour
          ? { skipMinutesOfHour: [...policy.d17.skipMinutesOfHour] }
          : {}),
      },
      autoPublishPackages:
        policy.d17.enabledVerticals.includes("packages_with_flight") ||
        policy.d17.enabledVerticals.includes("packages_land_only"),
      autoPublishTickets: policy.d17.enabledVerticals.includes("group_tickets"),
      autoPublishNewItems:
        policy.d17.enabledVerticals.length > 0 && adapter !== "manual",
      infantMarkupMode: "fixed_pkr",
      infantMarkupValue: policy.defaultInfantMarkupValue,
      cwbMarkupValue: policy.defaultCwbMarkupValue,
      umrahMarkupMode: policy.defaultUmrahMarkupMode,
      umrahMarkupValue: policy.defaultUmrahMarkupValue,
      ticketMarkupMode: policy.defaultTicketMarkupMode,
      ticketMarkupValue: policy.defaultTicketMarkupValue,
      commissionDeductionPkr: policy.commission.umrahPackagePkr,
      ticketUmrahCommissionDeductionPkr: policy.commission.groupTicketUmrahPkr,
      ticketOtherCommissionDeductionPkr: policy.commission.groupTicketOtherPkr,
      autoUpdatePublishedOnSync: true,
      notes:
        adapter === "manual"
          ? "Direct manual contracts and negotiated rate cards."
          : `V2 Pure-HTTP adapter (${policy.slug}${policy.defaultPort ? ` :${policy.defaultPort}` : ""}).`,
      isActive: DEFAULT_ACTIVE_ADAPTERS.has(adapter),
    }
  })
}

function getTodayPktIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

function addPktDaysIso(baseIso: string, daysOffset: number): string {
  const [y, m, d] = baseIso.split("-").map((part) => Number(part))
  const utcNoon = Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0)
  const shifted = new Date(utcNoon + daysOffset * 86_400_000)
  const year = shifted.getUTCFullYear()
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0")
  const day = String(shifted.getUTCDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

async function upsertHotelRateCard(
  database: Database,
  row: typeof schema.hotelRateCards.$inferInsert
): Promise<void> {
  const existing = await database.query.hotelRateCards.findFirst({
    where: and(
      eq(schema.hotelRateCards.supplierId, row.supplierId),
      eq(schema.hotelRateCards.vendorRateRef, row.vendorRateRef)
    ),
    columns: { id: true },
  })
  if (existing) {
    await database
      .update(schema.hotelRateCards)
      .set({
        hotelId: row.hotelId ?? null,
        city: row.city,
        poolLabel: row.poolLabel ?? null,
        zoneDistanceMaxMeters: row.zoneDistanceMaxMeters ?? null,
        vendorRoomLabel: row.vendorRoomLabel ?? null,
        roomKind: row.roomKind,
        minOccupancy: row.minOccupancy,
        maxOccupancy: row.maxOccupancy,
        pricingBasis: row.pricingBasis,
        mealPlan: row.mealPlan,
        propertyGuarantee: row.propertyGuarantee,
        currency: row.currency,
        vendorPayableAmount: row.vendorPayableAmount,
        taxMode: row.taxMode,
        taxMultiplier: row.taxMultiplier,
        vendorRoePkrPerSar: row.vendorRoePkrPerSar ?? null,
        dateScope: row.dateScope,
        validFrom: row.validFrom ?? null,
        validUntil: row.validUntil ?? null,
        weekdayMask: row.weekdayMask ?? 127,
        isPeakOverride: row.isPeakOverride ?? false,
        hygieneStatus: row.hygieneStatus ?? "active",
        quarantineReason: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.hotelRateCards.id, existing.id))
    return
  }
  await database.insert(schema.hotelRateCards).values(row).onConflictDoNothing()
}

async function upsertVisaRateCard(
  database: Database,
  row: typeof schema.visaRateCards.$inferInsert
): Promise<void> {
  const existing = await database.query.visaRateCards.findFirst({
    where: and(
      eq(schema.visaRateCards.supplierId, row.supplierId),
      eq(schema.visaRateCards.vendorRateRef, row.vendorRateRef)
    ),
    columns: { id: true },
  })
  if (existing) {
    await database
      .update(schema.visaRateCards)
      .set({
        visaBundleType: row.visaBundleType,
        durationBand: row.durationBand,
        currency: row.currency,
        adultPayable: row.adultPayable,
        childPayable: row.childPayable ?? null,
        infantPayable: row.infantPayable ?? null,
        vendorRoePkrPerSar: row.vendorRoePkrPerSar ?? null,
        retailStandalonePkr: row.retailStandalonePkr ?? null,
        dateScope: row.dateScope,
        validFrom: row.validFrom ?? null,
        validUntil: row.validUntil ?? null,
        isPeakOverride: row.isPeakOverride ?? false,
        hygieneStatus: row.hygieneStatus ?? "active",
        quarantineReason: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.visaRateCards.id, existing.id))
    return
  }
  await database.insert(schema.visaRateCards).values(row).onConflictDoNothing()
}

async function upsertTransportRateCard(
  database: Database,
  row: typeof schema.transportRateCards.$inferInsert
): Promise<void> {
  const existing = await database.query.transportRateCards.findFirst({
    where: and(
      eq(schema.transportRateCards.supplierId, row.supplierId),
      eq(schema.transportRateCards.vendorRateRef, row.vendorRateRef)
    ),
    columns: { id: true },
  })
  if (existing) {
    await database
      .update(schema.transportRateCards)
      .set({
        sectorId: row.sectorId ?? null,
        serviceKind: row.serviceKind,
        routeCode: row.routeCode ?? null,
        routeLabel: row.routeLabel,
        originCity: row.originCity ?? null,
        destinationCity: row.destinationCity ?? null,
        isDirected: row.isDirected ?? true,
        vehicleId: row.vehicleId,
        bookingMode: row.bookingMode,
        currency: row.currency,
        vendorPayableAmount: row.vendorPayableAmount,
        vendorRoePkrPerSar: row.vendorRoePkrPerSar ?? null,
        dateScope: row.dateScope,
        validFrom: row.validFrom ?? null,
        validUntil: row.validUntil ?? null,
        isPeakOverride: row.isPeakOverride ?? false,
        hygieneStatus: row.hygieneStatus ?? "active",
        quarantineReason: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.transportRateCards.id, existing.id))
    return
  }
  await database
    .insert(schema.transportRateCards)
    .values(row)
    .onConflictDoNothing()
}

/**
 * Idempotent `2×`-safe V2 seed populating all 14 `V2_VENDOR_POLICIES` suppliers,
 * sync settings (paused), rate-limit state, V2 flight groups/options/stay legs,
 * `D-10` rate cards, CRM customers, multi-option quotes (share link + `D-09`
 * discount queue), live GDS quote, fulfillment lines, supplier payments, and
 * 1 unacknowledged schedule alert (`SAER-WIN-01`).
 *
 * Caller (`runSeed`) is responsible for enforcing `assertSafeScriptTarget` (`CONST-SEC-08`).
 */
export async function seedV2PlatformData(
  database: Database
): Promise<V2SeedSummary> {
  const summary: V2SeedSummary = {
    suppliersEnsured: 0,
    rateLimitStatesEnsured: 0,
    flightGroupsEnsured: 0,
    packageOptionsEnsured: 0,
    stayLegsEnsured: 0,
    hotelRateCardsEnsured: 0,
    visaRateCardsEnsured: 0,
    transportRateCardsEnsured: 0,
    vehicleAliasesEnsured: 0,
    customersEnsured: 0,
    quotesEnsured: 0,
    quoteOptionsEnsured: 0,
    liveGdsQuotesEnsured: 0,
    fulfillmentLinesEnsured: 0,
    supplierPaymentsEnsured: 0,
    allocationsEnsured: 0,
    scheduleAlertsEnsured: 0,
  }

  const todayPktIso = getTodayPktIso()
  const now = new Date()
  const nowIso = now.toISOString()

  // ==========================================
  // 1. ALL 14 V2_VENDOR_POLICIES SUPPLIERS, SETTINGS & RATE-LIMIT STATE
  // ==========================================
  console.log("🧩 Seeding V2 suppliers (all 14 adapters), settings & rate-limit state...")
  const supplierIdByAdapter = new Map<VendorAdapter, string>()

  for (const row of buildV2SupplierSeedRows()) {
    const adapter = row.vendorAdapter as VendorAdapter
    const existing = await database.query.suppliers.findFirst({
      where:
        adapter === "manual"
          ? eq(schema.suppliers.slug, row.slug)
          : eq(schema.suppliers.vendorAdapter, adapter),
      columns: { id: true },
    })

    if (existing) {
      await database
        .update(schema.suppliers)
        .set({
          priorityRank: row.priorityRank,
          defaultPriceBasis: row.defaultPriceBasis,
          supportsCommissionDeduction: row.supportsCommissionDeduction,
          seatFulfillmentMode: row.seatFulfillmentMode,
          bankSettlementReady: row.bankSettlementReady,
          holdPolicySummary: row.holdPolicySummary,
          requiresPortal2fa: row.requiresPortal2fa,
          supplyRoleByVerticalJson: row.supplyRoleByVerticalJson,
          d17RatePolicyJson: row.d17RatePolicyJson,
          infantMarkupMode: row.infantMarkupMode,
          infantMarkupValue: row.infantMarkupValue,
          cwbMarkupValue: row.cwbMarkupValue,
          commissionDeductionPkr: row.commissionDeductionPkr,
          ticketUmrahCommissionDeductionPkr:
            row.ticketUmrahCommissionDeductionPkr,
          ticketOtherCommissionDeductionPkr:
            row.ticketOtherCommissionDeductionPkr,
          updatedAt: now,
        })
        .where(eq(schema.suppliers.id, existing.id))
      supplierIdByAdapter.set(adapter, existing.id)
    } else {
      const [inserted] = await database
        .insert(schema.suppliers)
        .values(row)
        .onConflictDoNothing()
        .returning({ id: schema.suppliers.id })
      if (inserted) {
        supplierIdByAdapter.set(adapter, inserted.id)
      } else {
        const refetched = await database.query.suppliers.findFirst({
          where:
            adapter === "manual"
              ? eq(schema.suppliers.slug, row.slug)
              : eq(schema.suppliers.vendorAdapter, adapter),
          columns: { id: true },
        })
        if (refetched) {
          supplierIdByAdapter.set(adapter, refetched.id)
        }
      }
    }
    summary.suppliersEnsured += 1
  }

  await database
    .insert(schema.vendorSyncSettings)
    .values({
      id: "default",
      globalEnabled: false,
      windowStartPkt: "09:00",
      windowEndPkt: "23:00",
      cadenceMinutes: 45,
      dropBreakerRatio: 0.5,
      dropBreakerConfirmations: 2,
    })
    .onConflictDoNothing({ target: schema.vendorSyncSettings.id })

  for (const supplierId of supplierIdByAdapter.values()) {
    await database
      .insert(schema.vendorRateLimitState)
      .values({
        supplierId,
        rollingHourTimestampsJson: [],
        dailyCallCount: 0,
        dailyBucketPktDate: todayPktIso,
      })
      .onConflictDoNothing({ target: schema.vendorRateLimitState.supplierId })
    summary.rateLimitStatesEnsured += 1
  }

  const getSupplierId = (adapter: VendorAdapter): string => {
    const id = supplierIdByAdapter.get(adapter)
    if (!id) {
      throw new Error(`V2 seed missing supplier row for adapter "${adapter}"`)
    }
    return id
  }

  const jinnahId = getSupplierId("jinnah_mcp")
  const upskyId = getSupplierId("upsky_mcp")
  const saerId = getSupplierId("saer_mcp")
  const tfcId = getSupplierId("tfc_mcp")
  const amaarId = getSupplierId("amaarshoaib_mcp")
  const travelsNetworkGdsId = getSupplierId("travelsnetwork_gds")

  // Load reference catalog rows seeded earlier in `seed.ts`
  const [allCities, allAirlines, allHotels, allSectors, allVehicles] =
    await Promise.all([
      database.select().from(schema.departureCities),
      database.select().from(schema.airlines),
      database.select().from(schema.hotels),
      database.select().from(schema.transportSectors),
      database.select().from(schema.vehicles),
    ])

  const cityByCode = new Map(allCities.map((c) => [c.airportCode, c]))
  const airlineByIata = new Map(allAirlines.map((a) => [a.iataCode, a]))
  const hotelByName = new Map(allHotels.map((h) => [h.name, h]))
  const sectorByCode = new Map(allSectors.map((s) => [s.code, s]))
  const vehicleByName = new Map(allVehicles.map((v) => [v.name, v]))

  const lhe = cityByCode.get("LHE") ?? allCities[0]
  const isb = cityByCode.get("ISB") ?? allCities[0]
  const sv = airlineByIata.get("SV") ?? allAirlines[0]
  const pa = airlineByIata.get("PA") ?? allAirlines[0]

  const makkahHotels = allHotels.filter((h) => h.city === "makkah")
  const madinahHotels = allHotels.filter((h) => h.city === "madinah")
  const fairmont =
    hotelByName.get("Fairmont Makkah Clock Royal Tower") ?? makkahHotels[0]
  const swissotel =
    hotelByName.get("Swissôtel Al Maqam Makkah") ?? makkahHotels[0]
  const hyatt =
    hotelByName.get("Jabal Omar Hyatt Regency Makkah") ?? makkahHotels[0]
  const kiswah = hotelByName.get("Al Kiswah Towers Hotel") ?? makkahHotels[0]
  const biltmore =
    hotelByName.get("The Biltmore Al Madinah") ?? madinahHotels[0]
  const hilton = hotelByName.get("Madinah Hilton Hotel") ?? madinahHotels[0]
  const emaarMed =
    hotelByName.get("Emaar Elite Hotel Madinah") ?? madinahHotels[0]

  // ==========================================
  // 2. V2 NORMALIZED PACKAGES (`umrah_flight_groups`, options, stay legs)
  // ==========================================
  console.log("📦 Seeding V2 flight groups, options & stay legs...")
  const fg1DepDate = addPktDaysIso(todayPktIso, 45)
  const fg1RetDate = addPktDaysIso(todayPktIso, 59)
  const fg2DepDate = addPktDaysIso(todayPktIso, 55)
  const fg2RetDate = addPktDaysIso(todayPktIso, 69)

  const flightGroupDefs: Array<typeof schema.umrahFlightGroups.$inferInsert> = [
    {
      batchCode: "ART-V2-FG-LHE-01",
      supplierId: jinnahId,
      vendorExternalRef: "seed-v2-fg-lhe-sv-15d",
      upstreamSource: "jinnah",
      canonicalFlightKey: `LHE:JED:${fg1DepDate}:${fg1RetDate}:SV:SV737:SV734:0S`,
      packageMode: "with_flight",
      departureCityId: lhe?.id ?? null,
      arrivalAirportCode: "JED",
      airlineId: sv?.id ?? null,
      airlineNameSnapshot: sv?.name ?? "Saudia (Saudi Arabian Airlines)",
      departureDate: fg1DepDate,
      returnDate: fg1RetDate,
      durationDays: 15,
      outboundFlightNo: "SV-737",
      outboundDepTime: "04:00",
      outboundArrTime: "07:20",
      outboundArrivesNextDay: false,
      returnFlightNo: "SV-734",
      returnDepTime: "16:00",
      returnArrTime: "22:45",
      returnArrivesNextDay: false,
      isDirect: true,
      stopsCount: 0,
      viaAirportCode: null,
      outboundBaggageKg: 23,
      returnBaggageKg: 46,
      handCarryKg: 7,
      baggageLabel: "23 KG Outbound / 46 KG Return + 5L Zamzam",
      inFlightMealIncluded: true,
      totalSeats: 35,
      bookedSeats: 8,
      vendorAvailableSeats: 27,
      localUnconfirmedHolds: 0,
      vendorReportedSeats: 27,
      seatsPlus: false,
      status: "open",
      visibilityMode: "live",
      lastSyncedAt: now,
    },
    {
      batchCode: "ART-V2-FG-ISB-02",
      supplierId: upskyId,
      vendorExternalRef: "seed-v2-fg-isb-pa-15d",
      upstreamSource: "upsky",
      canonicalFlightKey: `ISB:MED:${fg2DepDate}:${fg2RetDate}:PA:PA474:PA475:0S`,
      packageMode: "with_flight",
      departureCityId: isb?.id ?? null,
      arrivalAirportCode: "MED",
      airlineId: pa?.id ?? null,
      airlineNameSnapshot: pa?.name ?? "Airblue",
      departureDate: fg2DepDate,
      returnDate: fg2RetDate,
      durationDays: 15,
      outboundFlightNo: "PA-474",
      outboundDepTime: "02:30",
      outboundArrTime: "06:15",
      outboundArrivesNextDay: false,
      returnFlightNo: "PA-475",
      returnDepTime: "19:40",
      returnArrTime: "02:20",
      returnArrivesNextDay: true,
      isDirect: true,
      stopsCount: 0,
      viaAirportCode: null,
      outboundBaggageKg: 30,
      returnBaggageKg: 40,
      handCarryKg: 7,
      baggageLabel: "30 KG Outbound / 40 KG Return",
      inFlightMealIncluded: true,
      totalSeats: 30,
      bookedSeats: 6,
      vendorAvailableSeats: 24,
      localUnconfirmedHolds: 0,
      vendorReportedSeats: 24,
      seatsPlus: true,
      status: "open",
      visibilityMode: "live",
      lastSyncedAt: now,
    },
    {
      batchCode: "ART-V2-FG-LAND-03",
      supplierId: saerId,
      vendorExternalRef: "seed-v2-fg-land-saer",
      upstreamSource: "saer",
      canonicalFlightKey: null,
      packageMode: "land_only",
      departureCityId: null,
      arrivalAirportCode: null,
      airlineId: null,
      airlineNameSnapshot: null,
      departureDate: null,
      returnDate: null,
      durationDays: 14,
      outboundFlightNo: null,
      outboundDepTime: null,
      outboundArrTime: null,
      outboundArrivesNextDay: false,
      returnFlightNo: null,
      returnDepTime: null,
      returnArrTime: null,
      returnArrivesNextDay: false,
      isDirect: true,
      stopsCount: 0,
      viaAirportCode: null,
      outboundBaggageKg: null,
      returnBaggageKg: null,
      handCarryKg: null,
      baggageLabel: null,
      inFlightMealIncluded: null,
      totalSeats: 0,
      bookedSeats: 0,
      vendorAvailableSeats: null,
      localUnconfirmedHolds: 0,
      vendorReportedSeats: null,
      seatsPlus: false,
      status: "open",
      visibilityMode: "live",
      lastSyncedAt: now,
    },
  ]

  const fgIdByBatchCode = new Map<string, string>()
  for (const fg of flightGroupDefs) {
    const [upserted] = await database
      .insert(schema.umrahFlightGroups)
      .values(fg)
      .onConflictDoUpdate({
        target: schema.umrahFlightGroups.batchCode,
        set: {
          departureDate: fg.departureDate,
          returnDate: fg.returnDate,
          durationDays: fg.durationDays,
          canonicalFlightKey: fg.canonicalFlightKey,
          totalSeats: fg.totalSeats,
          vendorAvailableSeats: fg.vendorAvailableSeats,
          status: fg.status,
          visibilityMode: fg.visibilityMode,
          lastSyncedAt: now,
          updatedAt: now,
        },
      })
      .returning({ id: schema.umrahFlightGroups.id })
    fgIdByBatchCode.set(fg.batchCode, upserted.id)
    summary.flightGroupsEnsured += 1
  }

  const fg1Id = fgIdByBatchCode.get("ART-V2-FG-LHE-01")!
  const fg2Id = fgIdByBatchCode.get("ART-V2-FG-ISB-02")!
  const fgLandId = fgIdByBatchCode.get("ART-V2-FG-LAND-03")!

  const promoEndsAt = new Date(now.getTime() + 7 * 86_400_000)

  const opt1Pricing = computePackageOptionPricing({
    adapter: "jinnah_mcp",
    rawSharingPkr: 278_000,
    rawQuintPkr: 282_000,
    rawQuadPkr: 288_000,
    rawTriplePkr: 298_000,
    rawDoublePkr: 318_000,
    rawCwbPkr: 175_000,
    rawInfantPkr: 62_000,
    nowMs: now.getTime(),
  })
  const opt2Pricing = computePackageOptionPricing({
    adapter: "upsky_mcp",
    comTypeFlag: 1,
    rawSharingPkr: 468_000,
    rawQuintPkr: 482_000,
    rawQuadPkr: 505_000,
    rawTriplePkr: 545_000,
    rawDoublePkr: 625_000,
    rawCwbPkr: 225_000,
    rawInfantPkr: 72_000,
    promoDiscountPkr: 15_000,
    promoEndsAt,
    nowMs: now.getTime(),
  })
  const opt3Pricing = computePackageOptionPricing({
    adapter: "saer_mcp",
    rawSharingPkr: 112_000,
    rawQuintPkr: 118_000,
    rawQuadPkr: 126_000,
    rawTriplePkr: 138_000,
    rawDoublePkr: 162_000,
    rawCwbPkr: 68_000,
    rawInfantPkr: 18_000,
    nowMs: now.getTime(),
  })
  const opt4Pricing = computePackageOptionPricing({
    adapter: "saer_mcp",
    rawSharingPkr: 315_000,
    rawQuintPkr: 332_000,
    rawQuadPkr: 356_000,
    rawTriplePkr: 398_000,
    rawDoublePkr: 472_000,
    rawCwbPkr: 125_000,
    rawInfantPkr: 24_000,
    nowMs: now.getTime(),
  })

  interface OptionSeedSpec {
    readonly option: typeof schema.umrahPackageOptions.$inferInsert
    readonly stays: Array<
      Omit<typeof schema.umrahPackageStayLegs.$inferInsert, "packageOptionId">
    >
  }

  const optionSpecs: readonly OptionSeedSpec[] = [
    {
      option: {
        flightGroupId: fg1Id,
        slug: "seed-v2-jinnah-economy-15d-lhe-jed",
        optionCode: "ART-OPT-ECO-01",
        title: "Economy 15-Day Saudia Direct Umrah (LHE → JED)",
        tier: "economy",
        supplierId: jinnahId,
        vendorExternalRef: "seed-v2-opt-jinnah-eco-01",
        rawOptionRef: "JNH-ECO-15D",
        upstreamSource: "jinnah",
        priceBasis: "public_retail",
        commissionDeductionPkr: opt1Pricing.commissionDeductionPkr,
        totalMakkahNights: 8,
        totalMadinahNights: 6,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions: [
          "Gifted Taif & Makkah Ziyarat",
          "Gifted Madinah Ziyarat",
        ],
        isLeadOption: true,
        isFeatured: true,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        netSharingPkr: opt1Pricing.netSharingPkr,
        netQuintPkr: opt1Pricing.netQuintPkr,
        netQuadPkr: opt1Pricing.netQuadPkr,
        netTriplePkr: opt1Pricing.netTriplePkr,
        netDoublePkr: opt1Pricing.netDoublePkr,
        netCwbPkr: opt1Pricing.netCwbPkr,
        netInfantPkr: opt1Pricing.netInfantPkr,
        sharingPkr: opt1Pricing.sharingPkr,
        quintPkr: opt1Pricing.quintPkr,
        quadPkr: opt1Pricing.quadPkr,
        triplePkr: opt1Pricing.triplePkr,
        doublePkr: opt1Pricing.doublePkr,
        cwbPkr: opt1Pricing.cwbPkr,
        infantPkr: opt1Pricing.infantPkr,
        leadPricePkr: opt1Pricing.leadPricePkr,
        promoDiscountPkr: null,
        promoEndsAt: null,
        lastSyncedAt: now,
      },
      stays: [
        {
          legOrder: 1,
          city: "makkah",
          hotelId: kiswah?.id ?? null,
          hotelNameSnapshot: kiswah?.name ?? "Al Kiswah Towers Hotel",
          starsSnapshot: kiswah?.starRating ?? 2,
          distanceMetersSnapshot: 1500,
          isShuttle: true,
          propertyGuarantee: "or_similar_pool",
          nights: 8,
          checkInDate: fg1DepDate,
          checkOutDate: addPktDaysIso(fg1DepDate, 8),
        },
        {
          legOrder: 2,
          city: "madinah",
          hotelId: emaarMed?.id ?? null,
          hotelNameSnapshot: emaarMed?.name ?? "Emaar Elite Hotel Madinah",
          starsSnapshot: emaarMed?.starRating ?? 3,
          distanceMetersSnapshot: 450,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 6,
          checkInDate: addPktDaysIso(fg1DepDate, 8),
          checkOutDate: fg1RetDate,
        },
      ],
    },
    {
      option: {
        flightGroupId: fg2Id,
        slug: "seed-v2-deluxe-3leg-15d-isb-med",
        optionCode: "ART-OPT-DLX-02",
        title: "5-Star Deluxe 3-Leg Umrah Flash Deal (ISB → MED)",
        tier: "5_star",
        supplierId: upskyId,
        vendorExternalRef: "seed-v2-opt-upsky-dlx-02",
        rawOptionRef: "UPK-DLX-3LEG",
        upstreamSource: "upsky",
        priceBasis: "commission_gross",
        comTypeFlag: 1,
        commissionDeductionPkr: opt2Pricing.commissionDeductionPkr,
        totalMakkahNights: 8,
        totalMadinahNights: 6,
        hotelMealPlan: "breakfast",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        isLeadOption: true,
        isFeatured: true,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        netSharingPkr: opt2Pricing.netSharingPkr,
        netQuintPkr: opt2Pricing.netQuintPkr,
        netQuadPkr: opt2Pricing.netQuadPkr,
        netTriplePkr: opt2Pricing.netTriplePkr,
        netDoublePkr: opt2Pricing.netDoublePkr,
        netCwbPkr: opt2Pricing.netCwbPkr,
        netInfantPkr: opt2Pricing.netInfantPkr,
        sharingPkr: opt2Pricing.sharingPkr,
        quintPkr: opt2Pricing.quintPkr,
        quadPkr: opt2Pricing.quadPkr,
        triplePkr: opt2Pricing.triplePkr,
        doublePkr: opt2Pricing.doublePkr,
        cwbPkr: opt2Pricing.cwbPkr,
        infantPkr: opt2Pricing.infantPkr,
        leadPricePkr: opt2Pricing.leadPricePkr,
        promoDiscountPkr: 15_000,
        promoEndsAt,
        lastSyncedAt: now,
      },
      stays: [
        {
          legOrder: 1,
          city: "makkah",
          hotelId: fairmont?.id ?? null,
          hotelNameSnapshot:
            fairmont?.name ?? "Fairmont Makkah Clock Royal Tower",
          starsSnapshot: 5,
          distanceMetersSnapshot: 50,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 5,
          checkInDate: fg2DepDate,
          checkOutDate: addPktDaysIso(fg2DepDate, 5),
        },
        {
          legOrder: 2,
          city: "madinah",
          hotelId: biltmore?.id ?? null,
          hotelNameSnapshot: biltmore?.name ?? "The Biltmore Al Madinah",
          starsSnapshot: 5,
          distanceMetersSnapshot: 50,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 6,
          checkInDate: addPktDaysIso(fg2DepDate, 5),
          checkOutDate: addPktDaysIso(fg2DepDate, 11),
        },
        {
          legOrder: 3,
          city: "makkah",
          hotelId: swissotel?.id ?? null,
          hotelNameSnapshot: swissotel?.name ?? "Swissôtel Al Maqam Makkah",
          starsSnapshot: 5,
          distanceMetersSnapshot: 50,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 3,
          checkInDate: addPktDaysIso(fg2DepDate, 11),
          checkOutDate: fg2RetDate,
        },
      ],
    },
    {
      option: {
        flightGroupId: fgLandId,
        slug: "seed-v2-saer-land-only-economy-14n",
        optionCode: "ART-OPT-LND-03",
        title: "Land-Only Economy 14-Night Umrah (Visa + Hotels + Transfers)",
        tier: "economy",
        supplierId: saerId,
        vendorExternalRef: "seed-v2-opt-saer-land-eco-03",
        rawOptionRef: "SAR-LND-ECO",
        upstreamSource: "saer",
        priceBasis: "b2b_net",
        commissionDeductionPkr: 0,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        isLeadOption: true,
        isFeatured: false,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        netSharingPkr: opt3Pricing.netSharingPkr,
        netQuintPkr: opt3Pricing.netQuintPkr,
        netQuadPkr: opt3Pricing.netQuadPkr,
        netTriplePkr: opt3Pricing.netTriplePkr,
        netDoublePkr: opt3Pricing.netDoublePkr,
        netCwbPkr: opt3Pricing.netCwbPkr,
        netInfantPkr: opt3Pricing.netInfantPkr,
        sharingPkr: opt3Pricing.sharingPkr,
        quintPkr: opt3Pricing.quintPkr,
        quadPkr: opt3Pricing.quadPkr,
        triplePkr: opt3Pricing.triplePkr,
        doublePkr: opt3Pricing.doublePkr,
        cwbPkr: opt3Pricing.cwbPkr,
        infantPkr: opt3Pricing.infantPkr,
        leadPricePkr: opt3Pricing.leadPricePkr,
        promoDiscountPkr: null,
        promoEndsAt: null,
        lastSyncedAt: now,
      },
      stays: [
        {
          legOrder: 1,
          city: "makkah",
          hotelId: kiswah?.id ?? null,
          hotelNameSnapshot: kiswah?.name ?? "Al Kiswah Towers Hotel",
          starsSnapshot: 2,
          distanceMetersSnapshot: 1500,
          isShuttle: true,
          propertyGuarantee: "or_similar_pool",
          nights: 7,
          checkInDate: null,
          checkOutDate: null,
        },
        {
          legOrder: 2,
          city: "madinah",
          hotelId: emaarMed?.id ?? null,
          hotelNameSnapshot: emaarMed?.name ?? "Emaar Elite Hotel Madinah",
          starsSnapshot: 3,
          distanceMetersSnapshot: 450,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 7,
          checkInDate: null,
          checkOutDate: null,
        },
      ],
    },
    {
      option: {
        flightGroupId: fgLandId,
        slug: "seed-v2-saer-land-only-5star-courtyard-14n",
        optionCode: "ART-OPT-LND-04",
        title: "Land-Only 5-Star Courtyard 14-Night Umrah (Breakfast Included)",
        tier: "5_star",
        supplierId: saerId,
        vendorExternalRef: "seed-v2-opt-saer-land-5s-04",
        rawOptionRef: "SAR-LND-5S",
        upstreamSource: "saer",
        priceBasis: "b2b_net",
        commissionDeductionPkr: 0,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        hotelMealPlan: "breakfast",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        isLeadOption: false,
        isFeatured: true,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        netSharingPkr: opt4Pricing.netSharingPkr,
        netQuintPkr: opt4Pricing.netQuintPkr,
        netQuadPkr: opt4Pricing.netQuadPkr,
        netTriplePkr: opt4Pricing.netTriplePkr,
        netDoublePkr: opt4Pricing.netDoublePkr,
        netCwbPkr: opt4Pricing.netCwbPkr,
        netInfantPkr: opt4Pricing.netInfantPkr,
        sharingPkr: opt4Pricing.sharingPkr,
        quintPkr: opt4Pricing.quintPkr,
        quadPkr: opt4Pricing.quadPkr,
        triplePkr: opt4Pricing.triplePkr,
        doublePkr: opt4Pricing.doublePkr,
        cwbPkr: opt4Pricing.cwbPkr,
        infantPkr: opt4Pricing.infantPkr,
        leadPricePkr: opt4Pricing.leadPricePkr,
        promoDiscountPkr: null,
        promoEndsAt: null,
        lastSyncedAt: now,
      },
      stays: [
        {
          legOrder: 1,
          city: "makkah",
          hotelId: hyatt?.id ?? null,
          hotelNameSnapshot: hyatt?.name ?? "Jabal Omar Hyatt Regency Makkah",
          starsSnapshot: 5,
          distanceMetersSnapshot: 100,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 7,
          checkInDate: null,
          checkOutDate: null,
        },
        {
          legOrder: 2,
          city: "madinah",
          hotelId: hilton?.id ?? null,
          hotelNameSnapshot: hilton?.name ?? "Madinah Hilton Hotel",
          starsSnapshot: 5,
          distanceMetersSnapshot: 100,
          isShuttle: false,
          propertyGuarantee: "exact",
          nights: 7,
          checkInDate: null,
          checkOutDate: null,
        },
      ],
    },
  ]

  const optionIdBySlug = new Map<string, string>()
  for (const spec of optionSpecs) {
    const [upsertedOpt] = await database
      .insert(schema.umrahPackageOptions)
      .values(spec.option)
      .onConflictDoUpdate({
        target: schema.umrahPackageOptions.slug,
        set: {
          flightGroupId: spec.option.flightGroupId,
          title: spec.option.title,
          tier: spec.option.tier,
          includesVisa: spec.option.includesVisa,
          includesTransport: spec.option.includesTransport,
          includesZiyarat: spec.option.includesZiyarat,
          giftedInclusions: spec.option.giftedInclusions,
          hotelMealPlan: spec.option.hotelMealPlan,
          netSharingPkr: spec.option.netSharingPkr,
          netQuintPkr: spec.option.netQuintPkr,
          netQuadPkr: spec.option.netQuadPkr,
          netTriplePkr: spec.option.netTriplePkr,
          netDoublePkr: spec.option.netDoublePkr,
          netCwbPkr: spec.option.netCwbPkr,
          netInfantPkr: spec.option.netInfantPkr,
          sharingPkr: spec.option.sharingPkr,
          quintPkr: spec.option.quintPkr,
          quadPkr: spec.option.quadPkr,
          triplePkr: spec.option.triplePkr,
          doublePkr: spec.option.doublePkr,
          cwbPkr: spec.option.cwbPkr,
          infantPkr: spec.option.infantPkr,
          leadPricePkr: spec.option.leadPricePkr,
          promoDiscountPkr: spec.option.promoDiscountPkr ?? null,
          promoEndsAt: spec.option.promoEndsAt ?? null,
          isPublished: true,
          visibilityMode: "live",
          seoIndexable: true,
          lastSyncedAt: now,
          updatedAt: now,
        },
      })
      .returning({ id: schema.umrahPackageOptions.id })

    optionIdBySlug.set(spec.option.slug, upsertedOpt.id)
    summary.packageOptionsEnsured += 1

    for (const leg of spec.stays) {
      await database
        .insert(schema.umrahPackageStayLegs)
        .values({ ...leg, packageOptionId: upsertedOpt.id })
        .onConflictDoUpdate({
          target: [
            schema.umrahPackageStayLegs.packageOptionId,
            schema.umrahPackageStayLegs.legOrder,
          ],
          set: {
            city: leg.city,
            hotelId: leg.hotelId ?? null,
            hotelNameSnapshot: leg.hotelNameSnapshot,
            starsSnapshot: leg.starsSnapshot ?? null,
            distanceMetersSnapshot: leg.distanceMetersSnapshot ?? null,
            isShuttle: leg.isShuttle ?? false,
            propertyGuarantee: leg.propertyGuarantee ?? "or_similar_pool",
            nights: leg.nights,
            checkInDate: leg.checkInDate ?? null,
            checkOutDate: leg.checkOutDate ?? null,
          },
        })
      summary.stayLegsEnsured += 1
    }
  }

  // ==========================================
  // 3. `D-10` HOTEL, VISA & TRANSPORT RATE CARDS + VEHICLE ALIASES
  // ==========================================
  console.log("💰 Seeding D-10 hotel, visa & transport rate cards...")
  const hotelCards: Array<typeof schema.hotelRateCards.$inferInsert> = [
    {
      supplierId: saerId,
      hotelId: hyatt?.id ?? null,
      city: "makkah",
      poolLabel: null,
      zoneDistanceMaxMeters: null,
      vendorRateRef: "seed-v2-hrc-makkah-exact",
      vendorRoomLabel: "King Haram View (BB, Taxes Included)",
      roomKind: "private_room",
      minOccupancy: 2,
      maxOccupancy: 4,
      pricingBasis: "per_room_night",
      mealPlan: "breakfast",
      propertyGuarantee: "exact",
      currency: "SAR",
      vendorPayableAmount: 850,
      taxMode: "inclusive",
      taxMultiplier: 1,
      vendorRoePkrPerSar: 75,
      dateScope: "dated_slab",
      validFrom: addPktDaysIso(todayPktIso, 30),
      validUntil: addPktDaysIso(todayPktIso, 90),
      weekdayMask: 127,
      isPeakOverride: false,
      hygieneStatus: "active",
    },
    {
      supplierId: tfcId,
      hotelId: hilton?.id ?? null,
      city: "madinah",
      poolLabel: null,
      zoneDistanceMaxMeters: null,
      vendorRateRef: "seed-v2-hrc-madinah-exact-peak",
      vendorRoomLabel: "Twin Markaziyah Peak (Excl. 20.75% KSA VAT/Muni)",
      roomKind: "private_room",
      minOccupancy: 2,
      maxOccupancy: 2,
      pricingBasis: "per_room_night",
      mealPlan: "breakfast",
      propertyGuarantee: "exact",
      currency: "SAR",
      vendorPayableAmount: 920,
      taxMode: "exclusive_ksa_vat_muni",
      taxMultiplier: 1.2075,
      vendorRoePkrPerSar: 75,
      dateScope: "dated_slab",
      validFrom: addPktDaysIso(todayPktIso, 40),
      validUntil: addPktDaysIso(todayPktIso, 60),
      weekdayMask: 127,
      isPeakOverride: true,
      hygieneStatus: "active",
    },
    {
      supplierId: saerId,
      hotelId: null,
      city: "makkah",
      poolLabel: "Economy Shuttle Pool (Aziziyah / At-Taysir)",
      zoneDistanceMaxMeters: 1500,
      vendorRateRef: "seed-v2-hrc-makkah-pool",
      vendorRoomLabel: "Or-Similar Economy Shuttle Bed",
      roomKind: "sharing_bed",
      minOccupancy: 1,
      maxOccupancy: 1,
      pricingBasis: "per_bed_night",
      mealPlan: "room_only",
      propertyGuarantee: "or_similar_pool",
      currency: "SAR",
      vendorPayableAmount: 55,
      taxMode: "inclusive",
      taxMultiplier: 1,
      vendorRoePkrPerSar: 75,
      dateScope: "unbounded_base",
      validFrom: null,
      validUntil: null,
      weekdayMask: 127,
      isPeakOverride: false,
      hygieneStatus: "active",
    },
  ]

  for (const card of hotelCards) {
    if (card.propertyGuarantee === "exact" && !card.hotelId) continue
    await upsertHotelRateCard(database, card)
    summary.hotelRateCardsEnsured += 1
  }

  const visaCards: Array<typeof schema.visaRateCards.$inferInsert> = [
    {
      supplierId: saerId,
      vendorRateRef: "seed-v2-vrc-saer-30d",
      visaBundleType: "visa_only",
      durationBand: "short_term_30d",
      currency: "SAR",
      adultPayable: 470,
      childPayable: 470,
      infantPayable: 420,
      vendorRoePkrPerSar: 75,
      retailStandalonePkr: 42_500,
      dateScope: "unbounded_base",
      validFrom: null,
      validUntil: null,
      isPeakOverride: false,
      hygieneStatus: "active",
    },
    {
      supplierId: saerId,
      vendorRateRef: "seed-v2-vrc-saer-90d",
      visaBundleType: "visa_only",
      durationBand: "long_term_90d",
      currency: "SAR",
      adultPayable: 750,
      childPayable: 750,
      infantPayable: 690,
      vendorRoePkrPerSar: 75,
      retailStandalonePkr: 68_000,
      dateScope: "unbounded_base",
      validFrom: null,
      validUntil: null,
      isPeakOverride: false,
      hygieneStatus: "active",
    },
  ]

  for (const card of visaCards) {
    await upsertVisaRateCard(database, card)
    summary.visaRateCardsEnsured += 1
  }

  const gmc =
    vehicleByName.get("GMC Yukon XL") ??
    allVehicles.find((v) => v.category === "suv") ??
    allVehicles[0]
  const staria =
    vehicleByName.get("Hyundai Staria") ??
    allVehicles.find((v) => v.category === "van") ??
    allVehicles[0]
  const bus =
    vehicleByName.get("Bus Service (Full-size Coach Bus)") ??
    allVehicles.find((v) => v.category === "bus") ??
    allVehicles[0]
  const jedMak = sectorByCode.get("JED_MAK") ?? allSectors[0]
  const makMed = sectorByCode.get("MAK_MED") ?? allSectors[0]

  if (gmc && jedMak) {
    await upsertTransportRateCard(database, {
      supplierId: tfcId,
      vendorRateRef: "seed-v2-trc-tfc-gmc-jed-mak",
      sectorId: jedMak.id,
      serviceKind: "point_to_point",
      routeCode: "JED_MAK",
      routeLabel: "Jeddah Airport (JED) → Makkah Hotel (Private GMC Yukon XL)",
      originCity: "Jeddah",
      destinationCity: "Makkah",
      isDirected: true,
      vehicleId: gmc.id,
      bookingMode: "private_vehicle",
      currency: "SAR",
      vendorPayableAmount: 400,
      vendorRoePkrPerSar: 75,
      dateScope: "unbounded_base",
      hygieneStatus: "active",
    })
    summary.transportRateCardsEnsured += 1
  }
  if (bus && makMed) {
    await upsertTransportRateCard(database, {
      supplierId: amaarId,
      vendorRateRef: "seed-v2-trc-amaar-bus-mak-med",
      sectorId: makMed.id,
      serviceKind: "point_to_point",
      routeCode: "MAK_MED",
      routeLabel: "Makkah → Madinah (Shared AC Coach Seat)",
      originCity: "Makkah",
      destinationCity: "Madinah",
      isDirected: true,
      vehicleId: bus.id,
      bookingMode: "shared_per_pax",
      currency: "SAR",
      vendorPayableAmount: 25,
      vendorRoePkrPerSar: 75,
      dateScope: "unbounded_base",
      hygieneStatus: "active",
    })
    summary.transportRateCardsEnsured += 1
  }

  const aliasDefs: Array<{
    vehicleId: string | undefined
    supplierId: string | null
    rawLabel: string
    normalizedLabel: string
  }> = [
    {
      vehicleId: gmc?.id,
      supplierId: null,
      rawLabel: "GMC Yukon XL 2025 VIP",
      normalizedLabel: "gmc yukon xl 2025 vip",
    },
    {
      vehicleId: staria?.id,
      supplierId: null,
      rawLabel: "Hyundai Staria Executive Van",
      normalizedLabel: "hyundai staria executive van",
    },
    {
      vehicleId: bus?.id,
      supplierId: amaarId,
      rawLabel: "Sharing Bus Seat (AC Coach)",
      normalizedLabel: "sharing bus seat ac coach",
    },
  ]

  for (const alias of aliasDefs) {
    if (!alias.vehicleId) continue
    await database
      .insert(schema.vehicleAliases)
      .values({
        vehicleId: alias.vehicleId,
        supplierId: alias.supplierId,
        rawLabel: alias.rawLabel,
        normalizedLabel: alias.normalizedLabel,
      })
      .onConflictDoNothing()
    summary.vehicleAliasesEnsured += 1
  }

  // ==========================================
  // 4. CRM CUSTOMERS, MULTI-OPTION QUOTES & LIVE GDS QUOTE
  // ==========================================
  console.log("👥 Seeding V2 CRM customers, quotes & live GDS quote...")
  const [cust1] = await database
    .insert(schema.customers)
    .values({
      customerCode: "ART-CUS-SEED-001",
      fullName: "Barrister Salman Qureshi",
      phoneE164: "+923001112233",
      whatsappE164: "+923001112233",
      email: "salman.qureshi@example.pk",
      city: "Lahore",
      country: "Pakistan",
      customerType: "family",
      preferredGatewayId: lhe?.id ?? null,
      utmSource: "google",
      utmMedium: "cpc",
      utmCampaign: "umrah-lahore-family",
      landingPage: "/umrah-packages",
    })
    .onConflictDoUpdate({
      target: schema.customers.customerCode,
      set: {
        fullName: "Barrister Salman Qureshi",
        city: "Lahore",
        utmSource: "google",
        utmCampaign: "umrah-lahore-family",
        updatedAt: now,
      },
    })
    .returning({ id: schema.customers.id })
  summary.customersEnsured += 1

  const [cust2] = await database
    .insert(schema.customers)
    .values({
      customerCode: "ART-CUS-SEED-002",
      fullName: "Dr. Ayesha Mahmood",
      phoneE164: "+447700900123",
      whatsappE164: "+447700900123",
      email: "ayesha.mahmood@example.co.uk",
      city: "Birmingham",
      country: "United Kingdom",
      customerType: "family",
      utmSource: "instagram",
      utmMedium: "social",
      utmCampaign: "diaspora-land-only",
      landingPage: "/umrah-packages/land-only",
    })
    .onConflictDoUpdate({
      target: schema.customers.customerCode,
      set: {
        fullName: "Dr. Ayesha Mahmood",
        city: "Birmingham",
        country: "United Kingdom",
        utmSource: "instagram",
        utmCampaign: "diaspora-land-only",
        updatedAt: now,
      },
    })
    .returning({ id: schema.customers.id })
  summary.customersEnsured += 1

  const [quote1] = await database
    .insert(schema.customerQuotes)
    .values({
      quoteCode: "ART-QT-SEED-001",
      customerId: cust1.id,
      title: "Qureshi Family 15-Day Umrah Options (2 Adults, 1 Child)",
      status: "sent",
      publicShareToken: V2_SEED_SHARE_TOKEN_ACTIVE,
      adults: 2,
      children: 1,
      childrenWithoutBed: 0,
      infants: 0,
      validUntil: new Date(now.getTime() + 72 * 3_600_000),
      customerNotes:
        "Compare our Economy Saudia Direct option with our 5-Star Clock Tower Flash Deal.",
      internalNotes: "Follow up on WhatsApp 24h after viewing.",
    })
    .onConflictDoUpdate({
      target: schema.customerQuotes.quoteCode,
      set: {
        status: "sent",
        publicShareToken: V2_SEED_SHARE_TOKEN_ACTIVE,
        validUntil: new Date(now.getTime() + 72 * 3_600_000),
        updatedAt: now,
      },
    })
    .returning({ id: schema.customerQuotes.id })
  summary.quotesEnsured += 1

  const [quote2] = await database
    .insert(schema.customerQuotes)
    .values({
      quoteCode: "ART-QT-SEED-002",
      customerId: cust2.id,
      title: "Mahmood Family UK Land-Only 5-Star Courtyard (Pending D-09 Approval)",
      status: "draft",
      publicShareToken: V2_SEED_SHARE_TOKEN_DISCOUNT,
      adults: 2,
      children: 0,
      childrenWithoutBed: 0,
      infants: 0,
      validUntil: new Date(now.getTime() + 48 * 3_600_000),
      customerNotes: "Requested repeat-pilgrim family courtesy adjustment.",
      internalNotes: "Below min margin — requires Super Admin D-09 sign-off.",
      approvedDiscountAt: null,
    })
    .onConflictDoUpdate({
      target: schema.customerQuotes.quoteCode,
      set: {
        status: "draft",
        publicShareToken: V2_SEED_SHARE_TOKEN_DISCOUNT,
        validUntil: new Date(now.getTime() + 48 * 3_600_000),
        approvedDiscountAt: null,
        updatedAt: now,
      },
    })
    .returning({ id: schema.customerQuotes.id })
  summary.quotesEnsured += 1

  const opt1Id = optionIdBySlug.get("seed-v2-jinnah-economy-15d-lhe-jed")!
  const opt2Id = optionIdBySlug.get("seed-v2-deluxe-3leg-15d-isb-med")!
  const opt4Id = optionIdBySlug.get(
    "seed-v2-saer-land-only-5star-courtyard-14n"
  )!

  const q1Opt1Retail = (opt1Pricing.triplePkr ?? 298_000) * 3
  const q1Opt1Net = (opt1Pricing.netTriplePkr ?? 258_000) * 3
  const q1Opt2Retail = (opt2Pricing.triplePkr ?? 528_000) * 3
  const q1Opt2Net = (opt2Pricing.netTriplePkr ?? 446_000) * 3

  const q2StdRetail = (opt4Pricing.doublePkr ?? 492_000) * 2
  const q2Net = (opt4Pricing.netDoublePkr ?? 472_000) * 2
  const q2DiscountedRetail = q2StdRetail - 25_000

  const quoteOptionDefs: Array<
    typeof schema.customerQuoteOptions.$inferInsert
  > = [
    {
      quoteId: quote1.id,
      optionOrder: 1,
      label: "Option A — Economy 15-Day Saudia Direct",
      sourceKind: "umrah_package",
      sourcePackageOptionId: opt1Id,
      primaryRoomTier: "triple",
      roomMixJson: [
        {
          roomTier: "triple",
          paxCount: 3,
          roomCount: 1,
          unitRetailPkr: opt1Pricing.triplePkr ?? 298_000,
          unitNetPkr: opt1Pricing.netTriplePkr ?? 258_000,
        },
      ],
      immutableSnapshotJson: {
        schemaVersion: 1,
        capturedAtIso: nowIso,
        sourceKind: "umrah_package",
        title: "Economy 15-Day Saudia Direct Umrah (LHE → JED)",
        packageMode: "with_flight",
        optionCode: "ART-OPT-ECO-01",
        stays: [],
        inclusions: {
          visa: true,
          transport: true,
          ziyarat: true,
          giftedInclusions: [
            "Gifted Taif & Makkah Ziyarat",
            "Gifted Madinah Ziyarat",
          ],
          hotelMealPlan: "room_only",
        },
      },
      totalRetailPkr: q1Opt1Retail,
      totalNetCostPkr: q1Opt1Net,
      marginPkr: q1Opt1Retail - q1Opt1Net,
      minAllowedRetailPkr: q1Opt1Net + 30_000,
      belowMinMargin: false,
      isRecommended: false,
    },
    {
      quoteId: quote1.id,
      optionOrder: 2,
      label: "Option B — 5-Star Deluxe 3-Leg Flash Deal",
      sourceKind: "umrah_package",
      sourcePackageOptionId: opt2Id,
      primaryRoomTier: "triple",
      roomMixJson: [
        {
          roomTier: "triple",
          paxCount: 3,
          roomCount: 1,
          unitRetailPkr: opt2Pricing.triplePkr ?? 528_000,
          unitNetPkr: opt2Pricing.netTriplePkr ?? 446_000,
        },
      ],
      immutableSnapshotJson: {
        schemaVersion: 1,
        capturedAtIso: nowIso,
        sourceKind: "umrah_package",
        title: "5-Star Deluxe 3-Leg Umrah Flash Deal (ISB → MED)",
        packageMode: "with_flight",
        optionCode: "ART-OPT-DLX-02",
        stays: [],
        inclusions: {
          visa: true,
          transport: true,
          ziyarat: false,
          giftedInclusions: [],
          hotelMealPlan: "breakfast",
        },
      },
      totalRetailPkr: q1Opt2Retail,
      totalNetCostPkr: q1Opt2Net,
      marginPkr: q1Opt2Retail - q1Opt2Net,
      minAllowedRetailPkr: q1Opt2Net + 10_000,
      belowMinMargin: false,
      isRecommended: true,
    },
    {
      quoteId: quote2.id,
      optionOrder: 1,
      label: "Option A — Land-Only 5-Star Courtyard (Discount Requested)",
      sourceKind: "umrah_package",
      sourcePackageOptionId: opt4Id,
      primaryRoomTier: "double",
      roomMixJson: [
        {
          roomTier: "double",
          paxCount: 2,
          roomCount: 1,
          unitRetailPkr: Math.round(q2DiscountedRetail / 2),
          unitNetPkr: opt4Pricing.netDoublePkr ?? 472_000,
        },
      ],
      immutableSnapshotJson: {
        schemaVersion: 1,
        capturedAtIso: nowIso,
        sourceKind: "umrah_package",
        title: "Land-Only 5-Star Courtyard 14-Night Umrah (Breakfast Included)",
        packageMode: "land_only",
        optionCode: "ART-OPT-LND-04",
        stays: [],
        inclusions: {
          visa: true,
          transport: true,
          ziyarat: false,
          giftedInclusions: [],
          hotelMealPlan: "breakfast",
        },
      },
      totalRetailPkr: q2DiscountedRetail,
      totalNetCostPkr: q2Net,
      marginPkr: q2DiscountedRetail - q2Net,
      minAllowedRetailPkr: q2StdRetail,
      belowMinMargin: true,
      isRecommended: true,
    },
  ]

  for (const qo of quoteOptionDefs) {
    await database
      .insert(schema.customerQuoteOptions)
      .values(qo)
      .onConflictDoUpdate({
        target: [
          schema.customerQuoteOptions.quoteId,
          schema.customerQuoteOptions.optionOrder,
        ],
        set: {
          label: qo.label,
          sourcePackageOptionId: qo.sourcePackageOptionId,
          totalRetailPkr: qo.totalRetailPkr,
          totalNetCostPkr: qo.totalNetCostPkr,
          marginPkr: qo.marginPkr,
          minAllowedRetailPkr: qo.minAllowedRetailPkr,
          belowMinMargin: qo.belowMinMargin,
          isRecommended: qo.isRecommended,
          updatedAt: now,
        },
      })
    summary.quoteOptionsEnsured += 1
  }

  const gdsPricing = computeLiveGdsOfferPricing({
    adapter: "travelsnetwork_gds",
    carrierCode: "SV",
    baseFarePkr: 380_000,
    taxesAndFeesPkr: 95_000,
    markupMode: "fixed_pkr",
    markupValue: 18_000,
  })

  const existingGds = await database.query.liveGdsQuotes.findFirst({
    where: and(
      eq(schema.liveGdsQuotes.supplierId, travelsNetworkGdsId),
      eq(schema.liveGdsQuotes.providerAdapter, "travelsnetwork_gds"),
      eq(schema.liveGdsQuotes.originCode, "LHE"),
      eq(schema.liveGdsQuotes.destinationCode, "JED"),
      eq(schema.liveGdsQuotes.cabinClass, "business")
    ),
    columns: { id: true },
  })
  if (!existingGds) {
    await database.insert(schema.liveGdsQuotes).values({
      supplierId: travelsNetworkGdsId,
      providerAdapter: "travelsnetwork_gds",
      cabinClass: "business",
      isRoundTrip: true,
      isMultiCity: false,
      originCode: "LHE",
      destinationCode: "JED",
      departureDate: fg1DepDate,
      returnDate: fg1RetDate,
      airlineIata: "SV",
      airlineNameSnapshot: "Saudia (Saudi Arabian Airlines)",
      segmentsJson: {
        outbound: [
          {
            leg: 1,
            carrierIata: "SV",
            flightNumber: "SV737",
            originCode: "LHE",
            destinationCode: "JED",
            departureDate: fg1DepDate,
            departureTime: "04:00",
            arrivalDate: fg1DepDate,
            arrivalTime: "07:20",
            arrivesNextDay: false,
            equipment: "B777-300ER",
          },
        ],
        return: [
          {
            leg: 1,
            carrierIata: "SV",
            flightNumber: "SV734",
            originCode: "JED",
            destinationCode: "LHE",
            departureDate: fg1RetDate,
            departureTime: "16:00",
            arrivalDate: fg1RetDate,
            arrivalTime: "22:45",
            arrivesNextDay: false,
            equipment: "B777-300ER",
          },
        ],
      },
      baggageJson: {
        outbound: "32kg x 2",
        return: "32kg x 2",
        handCarryKg: 12,
        label: "Business Class 2PC (32kg each) + Al Fursan Lounge",
      },
      fareRulesJson: {
        refundable: true,
        changeable: true,
        noShowAllowed: false,
        changePenaltyPkr: 22_000,
        refundPenaltyPkr: 45_000,
        rulesText: "Saudia Business Saver (SV -3% base commission applied).",
      },
      currency: "PKR",
      grossFarePkr: gdsPricing.grossFarePkr,
      commissionDeductionPkr: gdsPricing.commissionPkr,
      netPayablePkr: gdsPricing.netPayablePkr,
      suggestedRetailPkr: gdsPricing.suggestedRetailPkr,
      holdTtlMinutes: 10,
      expiresAt: new Date(now.getTime() + 10 * 60_000),
    })
  }
  summary.liveGdsQuotesEnsured += 1

  // ==========================================
  // 5. FULFILLMENT LINES, SUPPLIER PAYMENTS & SCHEDULE ALERT (`SAER-WIN-01`)
  // ==========================================
  console.log("🚨 Seeding V2 fulfillment lines (if app exists) & schedule alert...")
  const [firstApp] = await database
    .select({ id: schema.applications.id })
    .from(schema.applications)
    .orderBy(asc(schema.applications.createdAt))
    .limit(1)

  if (firstApp) {
    const existingLine1 =
      await database.query.bookingFulfillmentLines.findFirst({
        where: and(
          eq(schema.bookingFulfillmentLines.applicationId, firstApp.id),
          eq(
            schema.bookingFulfillmentLines.supplierBookingRef,
            "SEED-V2-BFL-FLT-01"
          )
        ),
        columns: { id: true },
      })
    if (!existingLine1) {
      await database.insert(schema.bookingFulfillmentLines).values({
        applicationId: firstApp.id,
        supplierId: upskyId,
        lineKind: "flight_group",
        description: "Group Flight Seat Hold — LHE → JED (SV-737)",
        supplierBookingRef: "SEED-V2-BFL-FLT-01",
        seatFulfillmentMode: "held_allotment",
        holdExpiresAt: new Date(now.getTime() + 6 * 3_600_000),
        currency: "PKR",
        netPayableAmount: 316_000,
        roeAtBooking: 1,
        netPayablePkr: 316_000,
        paidToSupplierPkr: 0,
        payableStatus: "unpaid",
        notes: "Seeded expiring seat hold timer for Command Radar.",
      })
    }
    summary.fulfillmentLinesEnsured += 1

    let line2 = await database.query.bookingFulfillmentLines.findFirst({
      where: and(
        eq(schema.bookingFulfillmentLines.applicationId, firstApp.id),
        eq(
          schema.bookingFulfillmentLines.supplierBookingRef,
          "SEED-V2-BFL-HTL-02"
        )
      ),
      columns: { id: true },
    })
    if (!line2) {
      const [insertedLine2] = await database
        .insert(schema.bookingFulfillmentLines)
        .values({
          applicationId: firstApp.id,
          supplierId: saerId,
          lineKind: "hotel_makkah",
          description: "SAER Prepaid Unheld Hotel Allocation (Makkah 7 Nights)",
          supplierBookingRef: "SEED-V2-BFL-HTL-02",
          seatFulfillmentMode: "prepaid_unheld",
          holdExpiresAt: null,
          currency: "SAR",
          netPayableAmount: 4_200,
          roeAtBooking: 75,
          netPayablePkr: 315_000,
          paidToSupplierPkr: 150_000,
          payableStatus: "partial_paid",
          notes: "Confirm live room availability on SAER WhatsApp before full settlement (UX-RT-03).",
        })
        .returning({ id: schema.bookingFulfillmentLines.id })
      line2 = insertedLine2
    }
    summary.fulfillmentLinesEnsured += 1

    let supPayment = await database.query.supplierPayments.findFirst({
      where: eq(schema.supplierPayments.bankReference, V2_SEED_BANK_REF),
      columns: { id: true },
    })
    if (!supPayment) {
      const [insertedPayment] = await database
        .insert(schema.supplierPayments)
        .values({
          supplierId: saerId,
          entryType: "payment",
          amountPkr: 500_000,
          unallocatedPkr: 350_000,
          paymentMethod: "bank_transfer",
          bankReference: V2_SEED_BANK_REF,
          notes: "Lump-sum IBFT transfer leaving PKR 350,000 wallet credit (RT-03).",
        })
        .returning({ id: schema.supplierPayments.id })
      supPayment = insertedPayment
    }
    summary.supplierPaymentsEnsured += 1

    if (supPayment && line2) {
      await database
        .insert(schema.supplierPaymentAllocations)
        .values({
          supplierPaymentId: supPayment.id,
          fulfillmentLineId: line2.id,
          allocatedPkr: 150_000,
        })
        .onConflictDoNothing({
          target: [
            schema.supplierPaymentAllocations.supplierPaymentId,
            schema.supplierPaymentAllocations.fulfillmentLineId,
          ],
        })
      summary.allocationsEnsured += 1
    }
  }

  const existingAlert = await database.query.flightScheduleAlerts.findFirst({
    where: and(
      eq(schema.flightScheduleAlerts.flightGroupId, fg1Id),
      sql`${schema.flightScheduleAlerts.oldScheduleJson}->>'outboundFlightNumber' = 'SV-737'`
    ),
    columns: { id: true },
  })
  if (!existingAlert) {
    await database.insert(schema.flightScheduleAlerts).values({
      flightGroupId: fg1Id,
      oldScheduleJson: {
        departureDate: fg1DepDate,
        returnDate: fg1RetDate,
        outboundFlightNumber: "SV-737",
        outboundTime: "04:00",
        outboundArrivalTime: "07:20",
        returnFlightNumber: "SV-734",
        returnTime: "16:00",
        returnArrivalTime: "22:45",
      },
      newScheduleJson: {
        departureDate: fg1DepDate,
        returnDate: fg1RetDate,
        outboundFlightNumber: "SV-737",
        outboundTime: "05:15",
        outboundArrivalTime: "08:35",
        returnFlightNumber: "SV-734",
        returnTime: "16:00",
        returnArrivalTime: "22:45",
      },
      affectedApplicationIdsJson: firstApp ? [firstApp.id] : [],
      acknowledgedAt: null,
    })
  }
  summary.scheduleAlertsEnsured += 1

  console.log(
    `   ✅ V2 seed complete (${summary.suppliersEnsured} suppliers, ${summary.flightGroupsEnsured} flight groups, ${summary.packageOptionsEnsured} options, ${summary.quotesEnsured} quotes, ${summary.scheduleAlertsEnsured} alert).`
  )

  return summary
}
