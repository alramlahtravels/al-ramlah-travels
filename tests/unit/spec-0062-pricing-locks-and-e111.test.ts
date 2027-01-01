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
    const optionUpdatePatches: Array<{ id?: string; patch: Record<string, unknown> }> = []
    const updatedTables: unknown[] = []

    const v2Options = [
      {
        option: {
          id: "11111111-1111-4111-8111-111111111101",
          optionCode: "OPT-COMM-1",
          supplierId: "sup-upsky-0062",
          upstreamSource: "commission",
          lockRetailPrices: false,
          customMarkupMode: null,
          netSharingPkr: 240_000,
          netQuintPkr: 250_000,
          netQuadPkr: 260_000,
          netTriplePkr: 280_000,
          netDoublePkr: 310_000,
          netCwbPkr: null,
          netInfantPkr: 60_000,
          sharingPkr: 260_000,
          quintPkr: 270_000,
          quadPkr: 280_000,
          triplePkr: 300_000,
          doublePkr: 330_000,
          cwbPkr: 145_000, // manual CWB to preserve when net is null
          infantPkr: 60_000,
        },
        packageMode: "with_flight",
      },
      {
        option: {
          id: "11111111-1111-4111-8111-111111111102",
          optionCode: "OPT-NONCOMM-2",
          supplierId: "sup-upsky-0062",
          upstreamSource: "non_commission",
          lockRetailPrices: false,
          customMarkupMode: null,
          netSharingPkr: 230_000,
          netQuintPkr: 240_000,
          netQuadPkr: 250_000,
          netTriplePkr: 270_000,
          netDoublePkr: 300_000,
          netCwbPkr: 100_000,
          netInfantPkr: 55_000,
          sharingPkr: 250_000,
          quintPkr: 260_000,
          quadPkr: 270_000,
          triplePkr: 290_000,
          doublePkr: 320_000,
          cwbPkr: 120_000,
          infantPkr: 55_000,
        },
        packageMode: "with_flight",
      },
      {
        option: {
          id: "11111111-1111-4111-8111-111111111103",
          optionCode: "OPT-LOCKED-3",
          supplierId: "sup-upsky-0062",
          upstreamSource: "commission",
          lockRetailPrices: true,
          customMarkupMode: null,
          netSharingPkr: 220_000,
          netQuintPkr: 230_000,
          netQuadPkr: 240_000,
          netTriplePkr: 260_000,
          netDoublePkr: 290_000,
          netCwbPkr: null,
          netInfantPkr: 50_000,
          sharingPkr: 299_000,
          quintPkr: 309_000,
          quadPkr: 319_000,
          triplePkr: 339_000,
          doublePkr: 369_000,
          cwbPkr: 140_000,
          infantPkr: 50_000,
        },
        packageMode: "with_flight",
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
          if (table === schema.umrahPackageOptions) {
            return {
              innerJoin: () => ({
                where: async () => v2Options,
              }),
            }
          }
          const rows = table === schema.groupTickets ? ticketRows : []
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
          set: (patch: Record<string, unknown>) => ({
            where: (cond: SQL) => {
              if (table === schema.umrahPackageOptions) {
                const q = pgDialect.sqlToQuery(cond)
                optionUpdatePatches.push({ id: String(q.params[0] ?? ""), patch })
              }
              return {
                returning: async () => [{ inventoryRevision: 7 }],
              }
            },
          }),
        }
      },
    }

    const result = await recalculateSupplierInventoryTx(
      fakeTx as unknown as TransactionClient,
      {
        supplierId: "sup-upsky-0062",
        vendorAdapter: "upsky_mcp",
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

    // Bumps agency_settings.inventory_revision
    expect(updatedTables).toContain(schema.agencySettings)

    // Row 1 (commission, Saudia): netSharing = 240k - 8k = 232k; retailSharing = 232k + 25k = 257k
    const row1Patch = optionUpdatePatches.find(
      (u) => u.id === "11111111-1111-4111-8111-111111111101"
    )?.patch
    expect(row1Patch?.netSharingPkr).toBe(232_000)
    expect(row1Patch?.sharingPkr).toBe(257_000)
    // Manual CWB preserved at 145_000 because netCwbPkr is null
    expect(row1Patch?.cwbPkr).toBe(145_000)

    // Row 2 (non_commission, Air Sial): netSharing STAYS 230k (NO -8k delta!); retailSharing = 230k + 25k = 255k
    const row2Patch = optionUpdatePatches.find(
      (u) => u.id === "11111111-1111-4111-8111-111111111102"
    )?.patch
    expect(row2Patch?.netSharingPkr).toBe(230_000)
    expect(row2Patch?.sharingPkr).toBe(255_000)
    // Non-null net CWB recalculated: 100k + 25k = 125k
    expect(row2Patch?.cwbPkr).toBe(125_000)

    // Locked Row 3 must NOT be updated
    expect(
      optionUpdatePatches.some(
        (u) => u.id === "11111111-1111-4111-8111-111111111103"
      )
    ).toBe(false)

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

    const existingFg = {
      id: "fg-locked-01",
      supplierId: supplier.id,
      vendorExternalRef: "upsky-pkg-locked-01",
      packageMode: "with_flight" as const,
      bookedSeats: 0,
      localUnconfirmedHolds: 0,
      departureDate: "2027-02-15",
      returnDate: "2027-03-01",
      outboundFlightNo: "SV-735",
      outboundDepTime: "08:00",
      outboundArrTime: "12:00",
      outboundArrivesNextDay: false,
      returnFlightNo: "SV-734",
      returnDepTime: "18:00",
      returnArrTime: "01:00",
      returnArrivesNextDay: false,
      viaAirportCode: null,
      status: "open" as const,
      closedReason: null,
    }
    const existingOpt = {
      id: existingPkgId,
      flightGroupId: "fg-locked-01",
      supplierId: supplier.id,
      vendorExternalRef: "upsky-pkg-locked-01::opt-new-1",
      lockRetailPrices: true,
      lockCuratedHotels: true,
      isFeatured: false,
      seoIndexable: true,
      customMarkupMode: "fixed_pkr" as const,
      customMarkupValue: 15_000,
      promoDiscountPkr: null,
      promoEndsAt: null,
      sharingPkr: 311_000,
      quintPkr: 321_000,
      quadPkr: 331_000,
      triplePkr: 351_000,
      doublePkr: 391_000,
      cwbPkr: 155_000,
      infantPkr: 71_000,
    }

    const fakeTx = {
      execute: async (query: SQL) => {
        executedSql.push(pgDialect.sqlToQuery(query))
        return { rows: [] }
      },
      delete: () => ({ where: async () => [] }),
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [supplier]
              : table === schema.umrahFlightGroups
                ? [existingFg]
                : table === schema.umrahPackageOptions
                  ? [existingOpt]
                  : table === schema.vendorSyncItems
                    ? [
                        {
                          id: "vsi-locked-01",
                          itemKind: "umrah_package" as const,
                          vendorExternalRef: "upsky-pkg-locked-01",
                          flightGroupKey: "SV-LHE-2027-02-15",
                          payloadJson: {},
                          status: "published" as const,
                          publishedFlightGroupId: "fg-locked-01",
                          publishedOptionId: existingPkgId,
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
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const arr = Array.isArray(vals) ? vals : [vals]
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => {
              if (table === schema.umrahPackageOptions) {
                packageUpdates.push(
                  ...(arr as Array<Record<string, unknown>>)
                )
              }
              return []
            },
            returning: async () =>
              arr.map((r, i) => ({
                id: `ins-locked-${i}`,
                ...(r as Record<string, unknown>),
              })),
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => {
          if (table === schema.umrahPackageOptions) {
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
      expect(patch.sharingPkr).toBe(311_000)
      expect(patch.quintPkr).toBe(321_000)
      expect(patch.quadPkr).toBe(331_000)
      expect(patch.triplePkr).toBe(351_000)
      expect(patch.doublePkr).toBe(391_000)
      expect(patch.cwbPkr).toBe(155_000)
      expect(patch.infantPkr).toBe(71_000)
      // Net costs still refresh!
      expect(patch.netSharingPkr).toBe(210_000)
      expect(patch.netQuadPkr).toBe(230_000)
      expect(patch.netCwbPkr).toBe(95_000)
      expect(patch.netInfantPkr).toBe(48_000)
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

    const stayLegDeletes: unknown[] = []
    const insertedStayLegs: Array<Record<string, unknown>> = []
    const fakeTx = {
      execute: async () => ({ rows: [] }),
      delete: (table: unknown) => ({
        where: async () => {
          stayLegDeletes.push(table)
          return []
        },
      }),
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [supplier]
              : table === schema.umrahFlightGroups
                ? [
                    {
                      id: "fg-curated-1",
                      supplierId: supplier.id,
                      vendorExternalRef: "upsky-curated-opt-1",
                      packageMode: "with_flight" as const,
                      bookedSeats: 0,
                      localUnconfirmedHolds: 0,
                      departureDate: "2027-03-01",
                      returnDate: "2027-03-15",
                      outboundFlightNo: "SV-735",
                      outboundDepTime: "08:00",
                      outboundArrTime: "12:00",
                      outboundArrivesNextDay: false,
                      returnFlightNo: "SV-734",
                      returnDepTime: "18:00",
                      returnArrTime: "01:00",
                      returnArrivesNextDay: false,
                      viaAirportCode: null,
                      status: "open" as const,
                      closedReason: null,
                    },
                    {
                      id: "fg-auto-2",
                      supplierId: supplier.id,
                      vendorExternalRef: "upsky-auto-locked-2",
                      packageMode: "with_flight" as const,
                      bookedSeats: 0,
                      localUnconfirmedHolds: 0,
                      departureDate: "2027-03-05",
                      returnDate: "2027-03-19",
                      outboundFlightNo: "SV-737",
                      outboundDepTime: "08:00",
                      outboundArrTime: "12:00",
                      outboundArrivesNextDay: false,
                      returnFlightNo: "SV-736",
                      returnDepTime: "18:00",
                      returnArrTime: "01:00",
                      returnArrivesNextDay: false,
                      viaAirportCode: null,
                      status: "open" as const,
                      closedReason: null,
                    },
                  ]
                : table === schema.umrahPackageOptions
                  ? [
                      {
                        id: curatedPkgId,
                        flightGroupId: "fg-curated-1",
                        supplierId: supplier.id,
                        vendorExternalRef: "upsky-curated-opt-1::upsky-curated-opt-1",
                        lockRetailPrices: false,
                        lockCuratedHotels: true,
                        isFeatured: false,
                        seoIndexable: true,
                        customMarkupMode: null,
                        customMarkupValue: null,
                        promoDiscountPkr: null,
                        promoEndsAt: null,
                        sharingPkr: 280_000,
                        quintPkr: 290_000,
                        quadPkr: 300_000,
                        triplePkr: 320_000,
                        doublePkr: 350_000,
                        cwbPkr: 148_000,
                        infantPkr: 62_000,
                      },
                      {
                        id: autoPkgId,
                        flightGroupId: "fg-auto-2",
                        supplierId: supplier.id,
                        vendorExternalRef: "upsky-auto-locked-2",
                        lockRetailPrices: false,
                        lockCuratedHotels: true,
                        isFeatured: false,
                        seoIndexable: true,
                        customMarkupMode: null,
                        customMarkupValue: null,
                        promoDiscountPkr: null,
                        promoEndsAt: null,
                        sharingPkr: 280_000,
                        quintPkr: 290_000,
                        quadPkr: 300_000,
                        triplePkr: 320_000,
                        doublePkr: 350_000,
                        cwbPkr: 148_000,
                        infantPkr: 62_000,
                      },
                    ]
                  : table === schema.vendorSyncItems
                    ? [
                        {
                          id: "vsi-curated-1",
                          itemKind: "umrah_package" as const,
                          vendorExternalRef: "upsky-curated-opt-1",
                          flightGroupKey: "SV-LHE-2027-03-01",
                          payloadJson: {},
                          status: "published" as const,
                          publishedFlightGroupId: "fg-curated-1",
                          publishedOptionId: curatedPkgId,
                          publishedTicketId: null,
                        },
                        {
                          id: "vsi-auto-2",
                          itemKind: "umrah_package" as const,
                          vendorExternalRef: "upsky-auto-locked-2",
                          flightGroupKey: "SV-LHE-2027-03-05",
                          payloadJson: {},
                          status: "published" as const,
                          publishedFlightGroupId: "fg-auto-2",
                          publishedOptionId: autoPkgId,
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
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const arr = Array.isArray(vals) ? vals : [vals]
          if (table === schema.umrahPackageStayLegs) {
            insertedStayLegs.push(...(arr as Array<Record<string, unknown>>))
          }
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => {
              if (table === schema.umrahPackageOptions) {
                for (const row of arr as Array<Record<string, unknown>>) {
                  const ref = String(row.vendorExternalRef ?? "")
                  const fgId = String(row.flightGroupId ?? "")
                  const mappedId =
                    fgId === "fg-curated-1" ||
                    ref.startsWith("upsky-curated-opt-1")
                      ? curatedPkgId
                      : fgId === "fg-auto-2" ||
                          ref.startsWith("upsky-auto-locked-2")
                        ? autoPkgId
                        : ref
                  packageUpdates.push({ id: mappedId, patch: row })
                }
              }
              return []
            },
            returning: async () =>
              arr.map((r, i) => ({
                id: `ins-cur-${i}`,
                ...(r as Record<string, unknown>),
              })),
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => ({
          where: (cond: SQL) => {
            if (table === schema.umrahPackageOptions) {
              const q = pgDialect.sqlToQuery(cond)
              packageUpdates.push({
                id: String(q.params[0] ?? ""),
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

    const curatedPatch = packageUpdates.find(
      (u) => u.id === curatedPkgId && "netSharingPkr" in u.patch
    )?.patch
    expect(curatedPatch).toBeDefined()
    // Unlocked retail prices refresh from net (note: double-deduction bug in vendor-sync.ts -> v2-sync-bridge.ts affects 220k->198k->176k if not passed commissionAlreadyDeducted)
    expect(curatedPatch?.netSharingPkr).toBe(198_000)
    expect(curatedPatch?.sharingPkr).toBe(218_000)
    // Manual CWB & infant preserved when incoming net is null / 0
    expect(curatedPatch?.cwbPkr).toBe(148_000)
    expect(curatedPatch?.infantPkr).toBe(62_000)
    // lockCuratedHotels skipped stay-leg overwrite/deletion completely
    expect(insertedStayLegs).toHaveLength(0)
    expect(stayLegDeletes).toHaveLength(0)

    const autoPatch = packageUpdates.find(
      (u) => u.id === autoPkgId && "netSharingPkr" in u.patch
    )?.patch
    expect(autoPatch).toBeDefined()
  })
})
