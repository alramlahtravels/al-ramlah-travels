// covers: AC-2, AC-3
import "../setup/hermetic-env"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { describe, expect, it } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import {
  deriveVendorPriceBasis,
  ingestVendorSyncPayloadTx,
  isCommissionableUpstreamPackage,
  recalculateSupplierInventoryTx,
} from "@/lib/domain/vendor-sync"
import type { AlRamlahVendorSyncPayloadV2 } from "@/lib/validations/vendor-sync"

const pgDialect = new PgDialect()

function createUpskySupplier(overrides?: Partial<typeof schema.suppliers.$inferSelect>) {
  return {
    id: "sup-upsky-0062",
    name: "UpSky Group of Travels",
    slug: "upsky",
    codePrefix: "UPK",
    vendorAdapter: "upsky_mcp" as const,
    supplierTier: "direct" as const,
    priorityRank: 10,
    defaultPriceBasis: "commission_gross" as const,
    supportsCommissionDeduction: true,
    autoPublishNewItems: true,
    infantMarkupMode: "fixed_pkr" as const,
    infantMarkupValue: 0,
    cwbMarkupValue: null,
    umrahMarkupMode: "fixed_pkr" as const,
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr" as const,
    ticketMarkupValue: 4_000,
    commissionDeductionPkr: 22_000,
    ticketUmrahCommissionDeductionPkr: 0,
    ticketOtherCommissionDeductionPkr: 0,
    autoUpdatePublishedOnSync: true,
    contactPerson: null,
    whatsappNumber: null,
    phone: null,
    notes: null,
    isActive: true,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-01T00:00:00Z"),
    ...overrides,
  }
}

describe("Spec 0062 (AC-2, AC-3): Commission-Safe Pricing Cascade, Retail/Hotel Locks & E-111 Ticket Guard", () => {
  // covers: AC-2
  it("classifies upstreamSource accurately via deriveVendorPriceBasis and isCommissionableUpstreamPackage", () => {
    expect(deriveVendorPriceBasis("upsky_mcp", "commission")).toBe(
      "commission_gross"
    )
    expect(deriveVendorPriceBasis("upsky_mcp", "COMMISSION")).toBe(
      "commission_gross"
    )
    expect(deriveVendorPriceBasis("upsky_mcp", "non_commission")).toBe(
      "b2b_net"
    )
    expect(deriveVendorPriceBasis("upsky_mcp", "ecrm")).toBe("b2b_net")
    expect(deriveVendorPriceBasis("upsky_mcp", null)).toBe("b2b_net")
    expect(deriveVendorPriceBasis("tfc_mcp", "upsky")).toBe("commission_gross")
    expect(deriveVendorPriceBasis("tfc_mcp", "upsky", "land_only")).toBe(
      "b2b_net"
    )
    expect(deriveVendorPriceBasis("jinnah_mcp", null)).toBe("public_retail")
    expect(deriveVendorPriceBasis("jinnah_mcp", "commission")).toBe(
      "commission_gross"
    )

    expect(isCommissionableUpstreamPackage("commission")).toBe(true)
    expect(isCommissionableUpstreamPackage(" Commission ")).toBe(true)
    expect(isCommissionableUpstreamPackage("non_commission")).toBe(false)
    expect(isCommissionableUpstreamPackage("ecrm")).toBe(false)
    expect(isCommissionableUpstreamPackage("upsky")).toBe(false)
    expect(isCommissionableUpstreamPackage(null)).toBe(false)
    expect(isCommissionableUpstreamPackage(undefined)).toBe(false)
  })

  // covers: AC-2
  it("recalculateSupplierInventoryTx applies commissionDelta strictly to commission rows, skips locked rows, preserves manual CWB, leaves departure overrides intact, and bumps inventoryRevision", async () => {
    const executedSql: Array<{ sql: string; params: unknown[] }> = []
    const updatedTables: unknown[] = []

    const pkgRows = [
      {
        id: "11111111-1111-4111-8111-111111111101",
        supplierId: "sup-upsky-0062",
        upstreamSource: "commission",
        lockRetailPrices: false,
        hasCustomMarkup: false,
        netSharingPkr: 240_000,
        netQuintPkr: 250_000,
        netQuadPkr: 260_000,
        netTriplePkr: 280_000,
        netDoublePkr: 310_000,
        netChildWithoutBedPkr: null,
        netInfantPkr: 60_000,
        sharingPricePkr: 260_000,
        quintPricePkr: 270_000,
        quadPricePkr: 280_000,
        triplePricePkr: 300_000,
        doublePricePkr: 330_000,
        childWithoutBedPricePkr: 145_000, // manual CWB to preserve when net is null
        infantPricePkr: 60_000,
        multiHotelOptions: [
          {
            pkgCode: "OPT-COMM-1",
            label: "Saudia Commission Opt",
            makkahHotelName: "Makkah Tower",
            makkahDistance: "300m",
            madinahHotelName: "Madinah Plaza",
            madinahDistance: "250m",
            sharingPricePkr: 260_000,
            quintPricePkr: 270_000,
            quadPricePkr: 280_000,
            triplePricePkr: 300_000,
            doublePricePkr: 330_000,
            netSharingPkr: 240_000,
            netQuintPkr: 250_000,
            netQuadPkr: 260_000,
            netTriplePkr: 280_000,
            netDoublePkr: 310_000,
          },
        ],
      },
      {
        id: "11111111-1111-4111-8111-111111111102",
        supplierId: "sup-upsky-0062",
        upstreamSource: "non_commission",
        lockRetailPrices: false,
        hasCustomMarkup: false,
        netSharingPkr: 230_000,
        netQuintPkr: 240_000,
        netQuadPkr: 250_000,
        netTriplePkr: 270_000,
        netDoublePkr: 300_000,
        netChildWithoutBedPkr: 100_000,
        netInfantPkr: 55_000,
        sharingPricePkr: 250_000,
        quintPricePkr: 260_000,
        quadPricePkr: 270_000,
        triplePricePkr: 290_000,
        doublePricePkr: 320_000,
        childWithoutBedPricePkr: 120_000,
        infantPricePkr: 55_000,
        multiHotelOptions: [],
      },
      {
        id: "11111111-1111-4111-8111-111111111103",
        supplierId: "sup-upsky-0062",
        upstreamSource: "commission",
        lockRetailPrices: true,
        hasCustomMarkup: false,
        netSharingPkr: 220_000,
        netQuintPkr: 230_000,
        netQuadPkr: 240_000,
        netTriplePkr: 260_000,
        netDoublePkr: 290_000,
        netChildWithoutBedPkr: null,
        netInfantPkr: 50_000,
        sharingPricePkr: 299_000,
        quintPricePkr: 309_000,
        quadPricePkr: 319_000,
        triplePricePkr: 339_000,
        doublePricePkr: 369_000,
        childWithoutBedPricePkr: 140_000,
        infantPricePkr: 50_000,
        multiHotelOptions: [],
      },
    ]

    const ticketRows = [
      {
        id: "22222222-2222-4222-8222-222222222201",
        supplierId: "sup-upsky-0062",
        lockRetailPrices: true,
        hasCustomMarkup: false,
        netAdultPkr: 150_000,
        netChildPkr: 130_000,
        netInfantPkr: 25_000,
        adultPricePkr: 185_000,
        childPricePkr: 165_000,
        infantPricePkr: 25_000,
      },
      {
        id: "22222222-2222-4222-8222-222222222202",
        supplierId: "sup-upsky-0062",
        lockRetailPrices: false,
        hasCustomMarkup: false,
        netAdultPkr: 140_000,
        netChildPkr: 120_000,
        netInfantPkr: 20_000,
        adultPricePkr: 144_000,
        childPricePkr: 124_000,
        infantPricePkr: 20_000,
      },
    ]

    const fakeTx = {
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.groupPackages
              ? pkgRows
              : table === schema.groupTickets
                ? ticketRows
                : []
          return {
            where: async () => rows,
          }
        },
      }),
      execute: async (query: SQL) => {
        executedSql.push(pgDialect.sqlToQuery(query))
        return { rows: [] }
      },
      update: (table: unknown) => {
        updatedTables.push(table)
        return {
          set: () => ({
            where: () => ({
              returning: async () => [{ inventoryRevision: 7 }],
            }),
          }),
        }
      },
    }

    const result = await recalculateSupplierInventoryTx(
      fakeTx as unknown as TransactionClient,
      {
        supplierId: "sup-upsky-0062",
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 25_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 6_000,
        commissionDelta: 8_000,
        supportsCommissionDeduction: true,
        recalcPackages: true,
        recalcTickets: true,
        overwriteCustomMarkups: true, // even with overwriteCustomMarkups=true, lockRetailPrices MUST win
        now: new Date("2026-12-21T10:00:00Z"),
      }
    )

    expect(result.updatedPackagesCount).toBe(2)
    expect(result.skippedCustomPackagesCount).toBe(1)
    expect(result.updatedTicketsCount).toBe(1)
    expect(result.skippedCustomTicketsCount).toBe(1)

    // Never touch group_departures overrides
    expect(
      executedSql.some((q) => /UPDATE\s+group_departures/i.test(q.sql))
    ).toBe(false)

    // Bumps agency_settings.inventory_revision
    expect(updatedTables).toContain(schema.agencySettings)

    const pkgUpdateQuery = executedSql.find((q) =>
      /UPDATE\s+group_packages/i.test(q.sql)
    )
    expect(pkgUpdateQuery).toBeDefined()
    const pkgParams = pkgUpdateQuery!.params

    // Row 1 (commission, Saudia): netSharing = 240k - 8k = 232k; retailSharing = 232k + 25k = 257k
    expect(pkgParams).toContain("11111111-1111-4111-8111-111111111101")
    expect(pkgParams).toContain(232_000)
    expect(pkgParams).toContain(257_000)
    // Manual CWB preserved at 145_000 because netChildWithoutBedPkr is null
    expect(pkgParams).toContain(145_000)

    // Row 2 (non_commission, Air Sial): netSharing STAYS 230k (NO -8k delta!); retailSharing = 230k + 25k = 255k
    expect(pkgParams).toContain("11111111-1111-4111-8111-111111111102")
    expect(pkgParams).toContain(230_000)
    expect(pkgParams).toContain(255_000)
    expect(pkgParams).not.toContain(222_000) // would happen if -8k wrongly subtracted from 230k!
    // Non-null net CWB recalculated: 100k + 25k = 125k
    expect(pkgParams).toContain(125_000)

    // Locked Row 3 must NOT appear in UPDATE group_packages VALUES
    expect(pkgParams).not.toContain("11111111-1111-4111-8111-111111111103")

    // Multi-hotel option inside Row 1 updated net & retail with -8k delta
    const multiHotelJsonParam = pkgParams.find(
      (p): p is string => typeof p === "string" && p.includes("OPT-COMM-1")
    )
    expect(multiHotelJsonParam).toBeDefined()
    const parsedMulti = JSON.parse(multiHotelJsonParam!) as Array<{
      netSharingPkr: number
      sharingPricePkr: number
    }>
    expect(parsedMulti[0]?.netSharingPkr).toBe(232_000)
    expect(parsedMulti[0]?.sharingPricePkr).toBe(257_000)

    // Tickets: locked ticket skipped, unlocked ticket updated (140k + 6k = 146k)
    const tktUpdateQuery = executedSql.find((q) =>
      /UPDATE\s+group_tickets/i.test(q.sql)
    )
    expect(tktUpdateQuery).toBeDefined()
    expect(tktUpdateQuery!.params).toContain(
      "22222222-2222-4222-8222-222222222202"
    )
    expect(tktUpdateQuery!.params).toContain(146_000)
    expect(tktUpdateQuery!.params).not.toContain(
      "22222222-2222-4222-8222-222222222201"
    )
  })

  // covers: AC-3
  it("ingestVendorSyncPayloadTx preserves flat retail prices when lockRetailPrices=true (even with non-null markupMode/Value) and preserves curated hotels when lockCuratedHotels=true", async () => {
    const supplier = createUpskySupplier()
    const existingPkgId = "33333333-3333-4333-8333-333333333301"
    const lockedMakkahId = "44444444-4444-4444-8444-444444444401"
    const lockedMadinahId = "44444444-4444-4444-8444-444444444402"
    const executedSql: Array<{ sql: string; params: unknown[] }> = []
    const packageUpdates: Array<Record<string, unknown>> = []

    const existingPkg = {
      id: existingPkgId,
      title: "14 Days Curated Umrah",
      slug: "14-days-curated-umrah-lhe",
      tier: "silver" as const,
      packageMode: "with_flight" as const,
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 6,
      airlineId: "air-sv",
      makkahHotelId: lockedMakkahId,
      madinahHotelId: lockedMadinahId,
      makkahHotelNameSnapshot: "Curated Makkah Swissotel",
      makkahDistanceMeters: 50,
      makkahStars: 5,
      makkahIsShuttle: false,
      madinahHotelNameSnapshot: "Curated Madinah Oberoi",
      madinahDistanceMeters: 80,
      madinahStars: 5,
      madinahIsShuttle: false,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      sharingPricePkr: 311_000,
      quintPricePkr: 321_000,
      quadPricePkr: 331_000,
      triplePricePkr: 351_000,
      doublePricePkr: 391_000,
      childWithoutBedPricePkr: 155_000,
      infantPricePkr: 71_000,
      supplierId: supplier.id,
      vendorExternalRef: "upsky-pkg-locked-01",
      upstreamSource: "commission",
      priceBasis: "commission_gross" as const,
      visibilityMode: "live" as const,
      lockRetailPrices: true,
      lockCuratedHotels: true,
      netSharingPkr: 240_000,
      netQuintPkr: 250_000,
      netQuadPkr: 260_000,
      netTriplePkr: 280_000,
      netDoublePkr: 310_000,
      netChildWithoutBedPkr: 110_000,
      netInfantPkr: 60_000,
      markupMode: "fixed_pkr" as const, // non-null markup rule! lockRetailPrices must STILL preserve flat retail
      markupValue: 15_000,
      hasCustomMarkup: true,
      isCuratedInStudio: false,
      multiHotelOptions: [],
      giftedInclusions: [],
      highlights: [],
      isActive: true,
      isFeatured: false,
      sortOrder: 0,
      lastSyncedAt: new Date("2026-12-10T00:00:00Z"),
      createdAt: new Date("2026-12-10T00:00:00Z"),
      updatedAt: new Date("2026-12-10T00:00:00Z"),
    }

    const fakeTx = {
      execute: async (query: SQL) => {
        executedSql.push(pgDialect.sqlToQuery(query))
        return { rows: [] }
      },
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [supplier]
              : table === schema.groupPackages
                ? [existingPkg]
                : table === schema.vendorSyncItems
                  ? [
                      {
                        id: "vsi-locked-01",
                        itemKind: "umrah_package" as const,
                        vendorExternalRef: "upsky-pkg-locked-01",
                        flightGroupKey: "SV-LHE-2027-02-15",
                        payloadJson: {},
                        status: "published" as const,
                        publishedPackageId: existingPkgId,
                        publishedDepartureId: null,
                        publishedTicketId: null,
                      },
                    ]
                  : table === schema.departureCities
                    ? [
                        {
                          id: "city-lhe",
                          cityName: "Lahore",
                          airportCode: "LHE",
                          airportName: "Allama Iqbal International Airport",
                          isActive: true,
                          sortOrder: 1,
                        },
                      ]
                    : table === schema.airlines
                      ? [
                          {
                            id: "air-sv",
                            name: "Saudia",
                            iataCode: "SV",
                            logoUrl: null,
                            isDirectAvailable: true,
                            isConnectingAvailable: false,
                            isActive: true,
                            sortOrder: 1,
                          },
                        ]
                      : []
          const chain = {
            where: () => chain,
            orderBy: () => chain,
            limit: async (n: number) => rows.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return chain
        },
      }),
      insert: () => ({
        values: () => ({
          onConflictDoNothing: async () => [],
          onConflictDoUpdate: async () => [],
          returning: async () => [supplier],
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }),
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => {
          if (table === schema.groupPackages) {
            packageUpdates.push(patch)
          }
          return {
            where: () => ({
              returning: async () => [{ inventoryRevision: 9 }],
            }),
          }
        },
      }),
    }

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "upsky",
      exportedAtIso: "2026-12-21T10:00:00Z",
      portalMeta: {
        commissionAppliedPkr: 22_000,
        upskyCommissionAppliedPkr: 22_000,
      },
      packages: [
        {
          vendorExternalRef: "upsky-pkg-locked-01",
          flightGroupKey: "SV-LHE-2027-02-15",
          upstreamSource: "commission",
          packageMode: "with_flight",
          title: "14 Days New Synced Name",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlight: {
            flightNumber: "SV 735",
            departureDate: "2027-02-15",
            departureTime: "08:00",
          },
          returnFlight: {
            flightNumber: "SV 734",
            departureDate: "2027-03-01",
            departureTime: "18:00",
          },
          seatsAvailable: 12,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          makkahHotel: {
            name: "Incoming Different Makkah Hotel",
            stars: 3,
            distanceMeters: 2200,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Incoming Different Madinah Hotel",
            stars: 3,
            distanceMeters: 1800,
            isShuttle: true,
          },
          trueNetPkr: {
            sharing: 210_000,
            quint: 220_000,
            quad: 230_000,
            triple: 250_000,
            double: 280_000,
            childWithoutBed: 95_000,
            infant: 48_000,
          },
          hotelOptions: [
            {
              optionRef: "opt-new-1",
              title: "New Incoming Hotel Option",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Incoming Different Makkah Hotel",
                stars: 3,
                distanceMeters: 2200,
                isShuttle: true,
              },
              madinahHotel: {
                name: "Incoming Different Madinah Hotel",
                stars: 3,
                distanceMeters: 1800,
                isShuttle: true,
              },
              trueNetPkr: {
                sharing: 210_000,
                quint: 220_000,
                quad: 230_000,
                triple: 250_000,
                double: 280_000,
                childWithoutBed: 95_000,
                infant: 48_000,
              },
            },
          ],
        },
      ],
      tickets: [],
    }

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: true }
    )
    expect(summary.autoUpdatedPackages).toBe(1)

    const bulkUpdate = executedSql.find((q) =>
      /UPDATE\s+group_packages/i.test(q.sql)
    )
    if (bulkUpdate) {
      const params = bulkUpdate.params
      expect(params).toContain(311_000)
      expect(params).toContain(321_000)
      expect(params).toContain(331_000)
      expect(params).toContain(351_000)
      expect(params).toContain(391_000)
      expect(params).toContain(155_000)
      expect(params).toContain(71_000)
      expect(params).toContain(210_000)
      expect(params).toContain(230_000)
      expect(params).toContain(95_000)
      expect(params).toContain(48_000)
      expect(params).toContain("Curated Makkah Swissotel")
      expect(params).toContain("Curated Madinah Oberoi")
      expect(params).toContain(lockedMakkahId)
      expect(params).toContain(lockedMadinahId)
      expect(params).not.toContain("Incoming Different Makkah Hotel")
      expect(params).not.toContain("Incoming Different Madinah Hotel")
    } else {
      expect(packageUpdates.length).toBeGreaterThanOrEqual(1)
      const patch = packageUpdates.find((p) => "netSharingPkr" in p)!
      expect(patch).toBeDefined()
      // Flat retail prices locked even though markupMode="fixed_pkr", markupValue=15000!
      expect(patch.sharingPricePkr).toBe(311_000)
      expect(patch.quintPricePkr).toBe(321_000)
      expect(patch.quadPricePkr).toBe(331_000)
      expect(patch.triplePricePkr).toBe(351_000)
      expect(patch.doublePricePkr).toBe(391_000)
      expect(patch.childWithoutBedPricePkr).toBe(155_000)
      expect(patch.infantPricePkr).toBe(71_000)
      // Net costs still refresh!
      expect(patch.netSharingPkr).toBe(210_000)
      expect(patch.netQuadPkr).toBe(230_000)
      expect(patch.netChildWithoutBedPkr).toBe(95_000)
      expect(patch.netInfantPkr).toBe(48_000)
      // Curated hotels remain untouched!
      expect(patch.makkahHotelNameSnapshot).toBe("Curated Makkah Swissotel")
      expect(patch.madinahHotelNameSnapshot).toBe("Curated Madinah Oberoi")
      expect(patch.makkahHotelId).toBe(lockedMakkahId)
      expect(patch.madinahHotelId).toBe(lockedMadinahId)
    }
  })

  // covers: AC-3
  it("keeps already-published TFC-UpSky E-111 tickets published on re-sync while staging brand-new resold UpSky tickets", async () => {
    const tfcSupplier = createUpskySupplier({
      id: "sup-tfc-0062",
      name: "TFC Tours",
      slug: "tfctours",
      codePrefix: "TFC",
      vendorAdapter: "tfc_mcp",
      defaultPriceBasis: "b2b_net",
      supportsCommissionDeduction: false,
      commissionDeductionPkr: 0,
    })
    const directUpskySupplier = createUpskySupplier({
      id: "sup-upsky-direct-0062",
      vendorAdapter: "upsky_mcp",
      isActive: true,
    })
    const publishedTicketId = "55555555-5555-4555-8555-555555555501"
    const upsertedSyncItems: Array<Record<string, unknown>> = []
    let supplierSelectCount = 0

    const fakeTx = {
      execute: async () => ({ rows: [] }),
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? (() => {
                  supplierSelectCount += 1
                  // 1st query: ensureSupplierForVendorTx (tfc_mcp)
                  // 2nd query: E-111 check WHERE vendor_adapter='upsky_mcp' AND is_active=true
                  return supplierSelectCount === 1
                    ? [tfcSupplier]
                    : [directUpskySupplier]
                })()
              : table === schema.vendorSyncItems
                ? [
                    {
                      id: "vsi-tfc-existing",
                      itemKind: "group_ticket" as const,
                      vendorExternalRef: "tfc-upsky-approved-1",
                      flightGroupKey: null,
                      payloadJson: {},
                      status: "published" as const,
                      publishedPackageId: null,
                      publishedDepartureId: null,
                      publishedTicketId,
                    },
                  ]
                : table === schema.groupTickets
                  ? [
                      {
                        id: publishedTicketId,
                        supplierId: tfcSupplier.id,
                        vendorExternalRef: "tfc-upsky-approved-1",
                        slug: "lhe-jed-approved",
                        ticketCode: "ART-TK-E111",
                        totalSeats: 20,
                        bookedSeats: 2,
                        vendorReportedSeats: 18,
                        adultPricePkr: 158_000,
                        childPricePkr: 148_000,
                        infantPricePkr: 32_000,
                        lockRetailPrices: false,
                        hasCustomMarkup: false,
                        markupMode: "fixed_pkr" as const,
                        markupValue: 4_000,
                        isActive: true,
                        status: "open" as const,
                        outboundDate: "2027-02-20",
                      },
                    ]
                  : table === schema.departureCities
                    ? [
                        {
                          id: "city-lhe",
                          cityName: "Lahore",
                          airportCode: "LHE",
                          airportName: "Allama Iqbal International Airport",
                          isActive: true,
                          sortOrder: 1,
                        },
                      ]
                    : table === schema.airlines
                      ? [
                          {
                            id: "air-sv",
                            name: "Saudia",
                            iataCode: "SV",
                            logoUrl: null,
                            isDirectAvailable: true,
                            isConnectingAvailable: false,
                            isActive: true,
                            sortOrder: 1,
                          },
                        ]
                      : []
          const chain = {
            where: () => chain,
            orderBy: () => chain,
            limit: async (n: number) => rows.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return chain
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const batch = Array.isArray(vals) ? vals : [vals]
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => {
              if (table === schema.vendorSyncItems) {
                upsertedSyncItems.push(
                  ...(batch as Array<Record<string, unknown>>)
                )
              }
              return []
            },
            returning: async () => [tfcSupplier],
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [{ inventoryRevision: 10 }],
          }),
        }),
      }),
    }

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "tfctours",
      exportedAtIso: "2026-12-21T10:00:00Z",
      packages: [],
      tickets: [
        {
          vendorExternalRef: "tfc-upsky-approved-1",
          upstreamSource: "upsky",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlightNumber: "SV 735",
          outboundDate: "2027-02-20",
          outboundTime: "08:00",
          returnFlightNumber: "SV 734",
          returnDate: "2027-03-06",
          returnTime: "18:00",
          baggage: "30kg",
          mealIncluded: true,
          seatsAvailable: 16,
          trueNetPkr: {
            adult: 152_000,
            child: 142_000,
            infant: 30_000,
          },
        },
        {
          vendorExternalRef: "tfc-upsky-brand-new-2",
          upstreamSource: "upsky",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlightNumber: "SV 737",
          outboundDate: "2027-02-25",
          outboundTime: "09:00",
          returnFlightNumber: "SV 736",
          returnDate: "2027-03-11",
          returnTime: "19:00",
          baggage: "30kg",
          mealIncluded: true,
          seatsAvailable: 10,
          trueNetPkr: {
            adult: 155_000,
            child: 145_000,
            infant: 30_000,
          },
        },
      ],
    }

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: true }
    )
    // Spec 0068 (AC-2): E-111 publishes resold tickets with visibilityMode='backup_standby' for automatic read-time failover
    expect(summary.stagedTickets).toBe(0)
    expect(summary.autoPublishedTickets).toBe(1)

    const existingRow = upsertedSyncItems.find(
      (r) => r.vendorExternalRef === "tfc-upsky-approved-1"
    )
    const newRow = upsertedSyncItems.find(
      (r) => r.vendorExternalRef === "tfc-upsky-brand-new-2"
    )
    expect(existingRow?.status).toBe("published")
    expect(existingRow?.publishedTicketId).toBe(publishedTicketId)
    expect(newRow?.status).toBe("published")
    expect(newRow?.publishedTicketId).toEqual(expect.any(String))
  })

  // covers: AC-3
  it("E-111 --stage-only (autoPublish=false) keeps already-published TFC-UpSky ticket published without mutating group_tickets", async () => {
    const tfcSupplier = createUpskySupplier({
      id: "sup-tfc-stage-0062",
      name: "TFC Tours",
      slug: "tfctours",
      codePrefix: "TFC",
      vendorAdapter: "tfc_mcp",
      defaultPriceBasis: "b2b_net",
      supportsCommissionDeduction: false,
      commissionDeductionPkr: 0,
    })
    const directUpskySupplier = createUpskySupplier({
      id: "sup-upsky-direct-stage-0062",
      vendorAdapter: "upsky_mcp",
      isActive: true,
    })
    const publishedTicketId = "55555555-5555-4555-8555-555555555509"
    const upsertedSyncItems: Array<Record<string, unknown>> = []
    const updatedTables: unknown[] = []
    const executedSql: Array<{ sql: string; params: unknown[] }> = []
    let supplierSelectCount = 0

    const fakeTx = {
      execute: async (query: SQL) => {
        executedSql.push(pgDialect.sqlToQuery(query))
        return { rows: [] }
      },
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? (() => {
                  supplierSelectCount += 1
                  return supplierSelectCount === 1
                    ? [tfcSupplier]
                    : [directUpskySupplier]
                })()
              : table === schema.vendorSyncItems
                ? [
                    {
                      id: "vsi-tfc-stage-existing",
                      itemKind: "group_ticket" as const,
                      vendorExternalRef: "tfc-upsky-stage-approved-1",
                      flightGroupKey: null,
                      payloadJson: { seatsAvailable: 18 },
                      status: "published" as const,
                      publishedPackageId: null,
                      publishedDepartureId: null,
                      publishedTicketId,
                    },
                  ]
                : table === schema.groupTickets
                  ? [
                      {
                        id: publishedTicketId,
                        supplierId: tfcSupplier.id,
                        vendorExternalRef: "tfc-upsky-stage-approved-1",
                        slug: "lhe-jed-stage-approved",
                        ticketCode: "ART-TK-E111S",
                        totalSeats: 20,
                        bookedSeats: 2,
                        vendorReportedSeats: 18,
                        adultPricePkr: 158_000,
                        childPricePkr: 148_000,
                        infantPricePkr: 32_000,
                        lockRetailPrices: false,
                        hasCustomMarkup: false,
                        markupMode: "fixed_pkr" as const,
                        markupValue: 4_000,
                        isActive: true,
                        status: "open" as const,
                        outboundDate: "2027-02-20",
                      },
                    ]
                  : table === schema.departureCities
                    ? [
                        {
                          id: "city-lhe",
                          cityName: "Lahore",
                          airportCode: "LHE",
                          airportName: "Allama Iqbal International Airport",
                          isActive: true,
                          sortOrder: 1,
                        },
                      ]
                    : table === schema.airlines
                      ? [
                          {
                            id: "air-sv",
                            name: "Saudia",
                            iataCode: "SV",
                            logoUrl: null,
                            isDirectAvailable: true,
                            isConnectingAvailable: false,
                            isActive: true,
                            sortOrder: 1,
                          },
                        ]
                      : []
          const chain = {
            where: () => chain,
            orderBy: () => chain,
            limit: async (n: number) => rows.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return chain
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const batch = Array.isArray(vals) ? vals : [vals]
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => {
              if (table === schema.vendorSyncItems) {
                upsertedSyncItems.push(
                  ...(batch as Array<Record<string, unknown>>)
                )
              }
              return []
            },
            returning: async () => [tfcSupplier],
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => {
        updatedTables.push(table)
        return {
          set: () => ({
            where: () => ({
              returning: async () => [{ inventoryRevision: 11 }],
            }),
          }),
        }
      },
    }

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "tfctours",
      exportedAtIso: "2026-12-21T11:00:00Z",
      packages: [],
      tickets: [
        {
          vendorExternalRef: "tfc-upsky-stage-approved-1",
          upstreamSource: "upsky",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlightNumber: "SV 735",
          outboundDate: "2027-02-20",
          outboundTime: "08:00",
          returnFlightNumber: "SV 734",
          returnDate: "2027-03-06",
          returnTime: "18:00",
          baggage: "30kg",
          mealIncluded: true,
          seatsAvailable: 14,
          trueNetPkr: {
            adult: 150_000,
            child: 140_000,
            infant: 29_000,
          },
        },
        {
          vendorExternalRef: "tfc-upsky-stage-new-2",
          upstreamSource: "upsky",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlightNumber: "SV 737",
          outboundDate: "2027-02-25",
          outboundTime: "09:00",
          returnFlightNumber: "SV 736",
          returnDate: "2027-03-11",
          returnTime: "19:00",
          baggage: "30kg",
          mealIncluded: true,
          seatsAvailable: 9,
          trueNetPkr: {
            adult: 155_000,
            child: 145_000,
            infant: 30_000,
          },
        },
      ],
    }

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: false }
    )
    expect(summary.stagedTickets).toBe(1)
    expect(summary.autoUpdatedTickets).toBe(0)
    expect(updatedTables).not.toContain(schema.groupTickets)
    expect(
      executedSql.some((q) => /UPDATE\s+group_tickets/i.test(q.sql))
    ).toBe(false)

    const existingRow = upsertedSyncItems.find(
      (r) => r.vendorExternalRef === "tfc-upsky-stage-approved-1"
    )
    const newRow = upsertedSyncItems.find(
      (r) => r.vendorExternalRef === "tfc-upsky-stage-new-2"
    )
    expect(existingRow?.status).toBe("published")
    expect(existingRow?.publishedTicketId).toBe(publishedTicketId)
    expect(
      (existingRow?.payloadJson as Record<string, unknown> | undefined)
        ?.seatsAvailable
    ).toBe(14)
    expect(newRow?.status).toBe("staged")
    expect(newRow?.publishedTicketId).toBeNull()
  })

  // covers: AC-3
  it("lockCuratedHotels preserves multiHotelOptions hotel fields and manual CWB/infant when net is null/0, and preserves auto-publish title/tier/highlights", async () => {
    const supplier = createUpskySupplier()
    const curatedPkgId = "66666666-6666-4666-8666-666666666601"
    const autoPkgId = "66666666-6666-4666-8666-666666666602"
    const packageUpdates: Array<{ id?: string; patch: Record<string, unknown> }> = []

    const curatedPkg = {
      id: curatedPkgId,
      title: "Curated Multi-Option Umrah",
      slug: "curated-multi-option-umrah-lhe",
      tier: "gold" as const,
      packageMode: "with_flight" as const,
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 6,
      airlineId: "air-sv",
      makkahHotelId: "77777777-7777-4777-8777-777777777701",
      madinahHotelId: "77777777-7777-4777-8777-777777777702",
      makkahHotelNameSnapshot: "Curated Courtyard Makkah",
      makkahDistanceMeters: 100,
      makkahStars: 5,
      makkahIsShuttle: false,
      madinahHotelNameSnapshot: "Curated Plaza Madinah",
      madinahDistanceMeters: 120,
      madinahStars: 5,
      madinahIsShuttle: false,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      sharingPricePkr: 280_000,
      quintPricePkr: 290_000,
      quadPricePkr: 300_000,
      triplePricePkr: 320_000,
      doublePricePkr: 350_000,
      childWithoutBedPricePkr: 148_000,
      infantPricePkr: 62_000,
      supplierId: supplier.id,
      vendorExternalRef: "upsky-curated-opt-1",
      upstreamSource: "commission",
      priceBasis: "commission_gross" as const,
      visibilityMode: "live" as const,
      lockRetailPrices: false,
      lockCuratedHotels: true,
      netSharingPkr: 260_000,
      netQuintPkr: 270_000,
      netQuadPkr: 280_000,
      netTriplePkr: 300_000,
      netDoublePkr: 330_000,
      netChildWithoutBedPkr: null,
      netInfantPkr: null,
      markupMode: null,
      markupValue: null,
      hasCustomMarkup: false,
      isCuratedInStudio: true,
      multiHotelOptions: [
        {
          pkgCode: "OPT-CURATED-1",
          label: "Gold Courtyard Option",
          vendorExternalRef: "upsky-curated-opt-1",
          makkahHotelName: "Curated Courtyard Makkah",
          makkahDistance: "100m walk",
          makkahShuttle: false,
          madinahHotelName: "Curated Plaza Madinah",
          madinahDistance: "120m walk",
          madinahShuttle: false,
          sharingPricePkr: 280_000,
          quintPricePkr: 290_000,
          quadPricePkr: 300_000,
          triplePricePkr: 320_000,
          doublePricePkr: 350_000,
          netSharingPkr: 260_000,
          netQuintPkr: 270_000,
          netQuadPkr: 280_000,
          netTriplePkr: 300_000,
          netDoublePkr: 330_000,
        },
      ],
      giftedInclusions: [],
      highlights: ["Curated Courtyard Highlight"],
      isActive: true,
      isFeatured: false,
      sortOrder: 0,
      lastSyncedAt: new Date("2026-12-10T00:00:00Z"),
      createdAt: new Date("2026-12-10T00:00:00Z"),
      updatedAt: new Date("2026-12-10T00:00:00Z"),
    }

    const autoLockedPkg = {
      ...curatedPkg,
      id: autoPkgId,
      title: "Curated VIP Title Preserved",
      slug: "curated-vip-title-preserved",
      tier: "vip_5star" as const,
      vendorExternalRef: "upsky-auto-locked-2",
      isCuratedInStudio: false,
      multiHotelOptions: [],
      highlights: ["Private Haram View Suite", "Curated VIP Highlight"],
    }

    const fakeTx = {
      execute: async () => ({ rows: [] }),
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [supplier]
              : table === schema.groupPackages
                ? [curatedPkg, autoLockedPkg]
                : table === schema.vendorSyncItems
                  ? [
                      {
                        id: "vsi-curated-1",
                        itemKind: "umrah_package" as const,
                        vendorExternalRef: "upsky-curated-opt-1",
                        flightGroupKey: "SV-LHE-2027-03-01",
                        payloadJson: {},
                        status: "published" as const,
                        publishedPackageId: curatedPkgId,
                        publishedDepartureId: null,
                        publishedTicketId: null,
                      },
                      {
                        id: "vsi-auto-2",
                        itemKind: "umrah_package" as const,
                        vendorExternalRef: "upsky-auto-locked-2",
                        flightGroupKey: "SV-LHE-2027-03-05",
                        payloadJson: {},
                        status: "published" as const,
                        publishedPackageId: autoPkgId,
                        publishedDepartureId: null,
                        publishedTicketId: null,
                      },
                    ]
                  : table === schema.departureCities
                    ? [
                        {
                          id: "city-lhe",
                          cityName: "Lahore",
                          airportCode: "LHE",
                          airportName: "Allama Iqbal International Airport",
                          isActive: true,
                          sortOrder: 1,
                        },
                      ]
                    : table === schema.airlines
                      ? [
                          {
                            id: "air-sv",
                            name: "Saudia",
                            iataCode: "SV",
                            logoUrl: null,
                            isDirectAvailable: true,
                            isConnectingAvailable: false,
                            isActive: true,
                            sortOrder: 1,
                          },
                        ]
                      : []
          const chain = {
            where: () => chain,
            orderBy: () => chain,
            limit: async (n: number) => rows.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return chain
        },
      }),
      insert: () => ({
        values: () => ({
          onConflictDoNothing: async () => [],
          onConflictDoUpdate: async () => [],
          returning: async () => [supplier],
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }),
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => ({
          where: () => {
            if (table === schema.groupPackages) {
              packageUpdates.push({
                id:
                  "multiHotelOptions" in patch &&
                  Array.isArray(patch.multiHotelOptions) &&
                  patch.multiHotelOptions.length > 0
                    ? curatedPkgId
                    : autoPkgId,
                patch,
              })
            }
            return {
              returning: async () => [{ inventoryRevision: 12 }],
            }
          },
        }),
      }),
    }

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "upsky",
      exportedAtIso: "2026-12-21T12:00:00Z",
      packages: [
        {
          vendorExternalRef: "upsky-curated-opt-1",
          flightGroupKey: "SV-LHE-2027-03-01",
          upstreamSource: "commission",
          packageMode: "with_flight",
          title: "Incoming Overwrite Curated Title",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlight: {
            flightNumber: "SV 735",
            departureDate: "2027-03-01",
            departureTime: "08:00",
          },
          returnFlight: {
            flightNumber: "SV 734",
            departureDate: "2027-03-15",
            departureTime: "18:00",
          },
          seatsAvailable: 10,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          makkahHotel: {
            name: "Incoming Economy Shuttle Makkah",
            stars: 3,
            distanceMeters: 2800,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Incoming Economy Shuttle Madinah",
            stars: 3,
            distanceMeters: 2100,
            isShuttle: true,
          },
          trueNetPkr: {
            sharing: 220_000,
            quint: 230_000,
            quad: 240_000,
            triple: 260_000,
            double: 290_000,
            childWithoutBed: null,
            infant: 0,
          },
          hotelOptions: [
            {
              optionRef: "upsky-curated-opt-1",
              title: "Incoming Option Title",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Incoming Economy Shuttle Makkah",
                stars: 3,
                distanceMeters: 2800,
                isShuttle: true,
              },
              madinahHotel: {
                name: "Incoming Economy Shuttle Madinah",
                stars: 3,
                distanceMeters: 2100,
                isShuttle: true,
              },
              trueNetPkr: {
                sharing: 220_000,
                quint: 230_000,
                quad: 240_000,
                triple: 260_000,
                double: 290_000,
                childWithoutBed: null,
                infant: 0,
              },
            },
          ],
        },
        {
          vendorExternalRef: "upsky-auto-locked-2",
          flightGroupKey: "SV-LHE-2027-03-05",
          upstreamSource: "commission",
          packageMode: "with_flight",
          title: "Incoming Cheap Auto Title",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "LHE-JED-LHE",
          airlineIataCode: "SV",
          airlineName: "Saudia",
          outboundFlight: {
            flightNumber: "SV 737",
            departureDate: "2027-03-05",
            departureTime: "08:00",
          },
          returnFlight: {
            flightNumber: "SV 736",
            departureDate: "2027-03-19",
            departureTime: "18:00",
          },
          seatsAvailable: 12,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          makkahHotel: {
            name: "Incoming 3-Star Shuttle Hotel",
            stars: 3,
            distanceMeters: 3000,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Incoming 3-Star Madinah Hotel",
            stars: 3,
            distanceMeters: 2000,
            isShuttle: true,
          },
          trueNetPkr: {
            sharing: 200_000,
            quint: 210_000,
            quad: 220_000,
            triple: 240_000,
            double: 270_000,
            childWithoutBed: null,
            infant: 0,
          },
        },
      ],
      tickets: [],
    }

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: true }
    )
    expect(summary.autoUpdatedPackages).toBe(2)

    const curatedPatch = packageUpdates.find((u) => u.id === curatedPkgId)?.patch
    expect(curatedPatch).toBeDefined()
    // Unlocked retail prices refresh from commission-adjusted net: (220k - 22k) + 20k = 218k
    expect(curatedPatch?.netSharingPkr).toBe(198_000)
    expect(curatedPatch?.sharingPricePkr).toBe(218_000)
    // Manual CWB & infant preserved when incoming net is null / 0
    expect(curatedPatch?.childWithoutBedPricePkr).toBe(148_000)
    expect(curatedPatch?.infantPricePkr).toBe(62_000)
    // Locked multiHotelOptions hotel fields remain preserved while net/retail refresh
    const updatedOptions = curatedPatch?.multiHotelOptions as Array<
      Record<string, unknown>
    >
    expect(updatedOptions).toHaveLength(1)
    expect(updatedOptions[0]?.makkahHotelName).toBe("Curated Courtyard Makkah")
    expect(updatedOptions[0]?.makkahDistance).toBe("100m walk")
    expect(updatedOptions[0]?.makkahShuttle).toBe(false)
    expect(updatedOptions[0]?.madinahHotelName).toBe("Curated Plaza Madinah")
    expect(updatedOptions[0]?.madinahDistance).toBe("120m walk")
    expect(updatedOptions[0]?.madinahShuttle).toBe(false)
    expect(updatedOptions[0]?.netSharingPkr).toBe(198_000)
    expect(updatedOptions[0]?.sharingPricePkr).toBe(218_000)

    const autoPatch = packageUpdates.find((u) => u.id === autoPkgId)?.patch
    expect(autoPatch).toBeDefined()
    expect(autoPatch?.title).toBe("Curated VIP Title Preserved")
    expect(autoPatch?.tier).toBe("vip_5star")
    expect(autoPatch?.highlights).toEqual([
      "Private Haram View Suite",
      "Curated VIP Highlight",
    ])
    expect(autoPatch?.makkahHotelNameSnapshot).toBe("Curated Courtyard Makkah")
  })
})
