import "../setup/hermetic-env"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"

interface MatrixMockState {
  departures: unknown[]
  packages: unknown[]
  airlines: unknown[]
  cities: unknown[]
  hotels: unknown[]
  hotelAliases: unknown[]
  suppliers: unknown[]
  syncRows: Array<{ publishedPackageId: string; payloadJson: unknown }>
}

const matrixMockState: MatrixMockState = {
  departures: [],
  packages: [],
  airlines: [],
  cities: [],
  hotels: [],
  hotelAliases: [],
  suppliers: [],
  syncRows: [],
}

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  const createSelectChain = (table: unknown) => {
    const resolveRows = (): unknown[] => {
      if (table === mockedSchema.groupDepartures) return matrixMockState.departures
      if (table === mockedSchema.groupPackages) return matrixMockState.packages
      if (table === mockedSchema.airlines) return matrixMockState.airlines
      if (table === mockedSchema.departureCities) return matrixMockState.cities
      if (table === mockedSchema.hotels) return matrixMockState.hotels
      if (table === mockedSchema.hotelAliases) return matrixMockState.hotelAliases
      if (table === mockedSchema.suppliers) return matrixMockState.suppliers
      if (table === mockedSchema.vendorSyncItems) return matrixMockState.syncRows
      return []
    }
    const chain = {
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      innerJoin: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => Promise.resolve(resolveRows()).then(onfulfilled, onrejected),
    }
    return chain
  }

  return {
    db: {
      select: () => ({
        from: (table: unknown) => createSelectChain(table),
      }),
    },
    activeDbDriver: "node-postgres",
  }
})

import {
  autoPublishStagedSyncItemsTx,
  buildHaramainHotelHighlight,
  extractNormalizedAirlineNameTokens,
  formatFlightBaggageAllowance,
  ingestVendorSyncPayloadTx,
  normalizeAirlineCodeToIata,
  resolveAirlineId,
  sanitizeVendorFreeText,
} from "@/lib/domain/vendor-sync"
import {
  compactVendorPackagePayloadForStorage,
  expandVendorPayloadHotelOptions,
} from "@/lib/domain/vendor-sync-compact"
import { logger } from "@/lib/logger"
import {
  adjustMatrixBedNetPkr,
  computeMatrixOptionCommissionDeltaPkr,
  invalidateFlightMatrixCache,
  loadSinglePackageEntries,
  queryPublicUmrahFlightBoard,
} from "@/lib/umrah/flight-matrix-engine"
import {
  groupDepartureSchema,
  groupPackageBatchInputSchema,
  groupPackageSchema,
  groupTicketSchema,
} from "@/lib/validations/catalog"
import {
  alRamlahVendorSyncCalculatorCatalogV2Schema,
  alRamlahVendorSyncHotelV2Schema,
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  curateAndPublishStagedFlightGroupSchema,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
  type AlRamlahVendorSyncTicketV2,
} from "@/lib/validations/vendor-sync"

function makePackageFixture(
  overrides: Partial<AlRamlahVendorSyncPackageV2> = {}
): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "pkg-ref-01",
    flightGroupKey: "SV-739-LHE-2027-02-10",
    upstreamSource: null,
    packageMode: "with_flight",
    title: "14 Days Saudia Umrah",
    durationDays: 14,
    makkahNights: 7,
    madinahNights: 6,
    gatewayCode: "LHE",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "LHE-JED / MED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlight: {
      flightNumber: "SV-739",
      departureDate: "2027-02-10",
      departureTime: "04:00",
      arrivalTime: "08:00",
      baggage: "23 kg",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: "2027-02-23",
      departureTime: "15:00",
      arrivalTime: "21:30",
      baggage: "46 kg",
    },
    seatsAvailable: 14,
    makkahHotel: {
      name: "Swissotel Makkah",
      stars: 5,
      distanceMeters: 120,
      isShuttle: false,
      road: "Clock Tower Courtyard",
    },
    madinahHotel: {
      name: "Anwar Al Madinah Movenpick",
      stars: 5,
      distanceMeters: 80,
      isShuttle: false,
      road: "Northern Markaziyah",
    },
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: {
      sharing: 230_000,
      quint: 245_000,
      quad: 260_000,
      triple: 285_000,
      double: 320_000,
      childWithoutBed: 130_000,
      infant: 55_000,
    },
    ...overrides,
  }
}

function makeTicketFixture(
  overrides: Partial<AlRamlahVendorSyncTicketV2> = {}
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: "tkt-ref-01",
    upstreamSource: null,
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlightNumber: "SV-739",
    outboundDate: "2027-02-10",
    outboundTime: "04:00",
    returnFlightNumber: "SV-738",
    returnDate: "2027-02-23",
    returnTime: "15:00",
    baggage: "46 kg",
    mealIncluded: true,
    seatsAvailable: 12,
    trueNetPkr: {
      adult: 165_000,
      child: 145_000,
      infant: 48_000,
    },
    ...overrides,
  }
}

function buildIngestionMockTx(params: {
  suppliers: Array<Record<string, unknown>>
  syncItems?: Array<Record<string, unknown>>
  groupPackages?: Array<Record<string, unknown>>
  groupDepartures?: Array<Record<string, unknown>>
  groupTickets?: Array<Record<string, unknown>>
  hotels?: Array<Record<string, unknown>>
  departureCities?: Array<Record<string, unknown>>
  airlines?: Array<Record<string, unknown>>
}) {
  const syncUpserts: Array<Record<string, unknown>> = []
  const packageInserts: Array<Record<string, unknown>> = []
  const packageUpdates: Array<Record<string, unknown>> = []
  const departureInserts: Array<Record<string, unknown>> = []
  const departureUpdates: Array<Record<string, unknown>> = []
  const ticketInserts: Array<Record<string, unknown>> = []
  const ticketUpdates: Array<Record<string, unknown>> = []
  const hotelInserts: Array<Record<string, unknown>> = []
  let supplierSelectCalls = 0
  let syncSelectServedOnce = false

  const defaultCities = params.departureCities ?? [
    {
      id: "city-lhe",
      cityName: "Lahore",
      airportCode: "LHE",
      airportName: "Allama Iqbal International Airport",
      isActive: true,
      sortOrder: 1,
    },
  ]
  const defaultAirlines = params.airlines ?? [
    {
      id: "air-sv",
      name: "Saudia (Saudi Arabian Airlines)",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: false,
      isActive: true,
      sortOrder: 1,
    },
  ]

  const tx = {
    select: () => ({
      from: (table: unknown) => {
        let rows: unknown[] = []
        if (table === schema.suppliers) {
          supplierSelectCalls += 1
          rows =
            supplierSelectCalls === 1
              ? [params.suppliers[0]!]
              : params.suppliers.slice(1).length > 0
                ? params.suppliers.slice(1)
                : params.suppliers
        } else if (table === schema.vendorSyncItems) {
          rows = syncSelectServedOnce ? [] : (params.syncItems ?? [])
          if (params.syncItems && params.syncItems.length > 0) {
            // Allow keyset pagination in autoPublishStagedSyncItemsTx to terminate cleanly on 2nd read
            syncSelectServedOnce = true
          }
        } else if (table === schema.groupPackages) {
          rows = params.groupPackages ?? []
        } else if (table === schema.groupDepartures) {
          rows = params.groupDepartures ?? []
        } else if (table === schema.groupTickets) {
          rows = params.groupTickets ?? []
        } else if (table === schema.hotels) {
          rows = params.hotels ?? []
        } else if (table === schema.departureCities) {
          rows = defaultCities
        } else if (table === schema.airlines) {
          rows = defaultAirlines
        }

        const chain = {
          where: () => chain,
          orderBy: () => chain,
          for: () => chain,
          limit: (n?: number) => ({
            then: (resolve: (val: unknown[]) => void) =>
              resolve(typeof n === "number" ? rows.slice(0, n) : rows),
          }),
          then: (resolve: (val: unknown[]) => void) => resolve(rows),
        }
        return chain
      },
    }),
    insert: (table: unknown) => ({
      values: (batch: unknown) => {
        const arr = Array.isArray(batch)
          ? (batch as Array<Record<string, unknown>>)
          : [batch as Record<string, unknown>]
        if (table === schema.vendorSyncItems) syncUpserts.push(...arr)
        if (table === schema.groupPackages) packageInserts.push(...arr)
        if (table === schema.groupDepartures) departureInserts.push(...arr)
        if (table === schema.groupTickets) ticketInserts.push(...arr)
        if (table === schema.hotels) hotelInserts.push(...arr)

        const chain = {
          onConflictDoUpdate: async () => [],
          onConflictDoNothing: () => chain,
          returning: async () => arr,
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }
        return chain
      },
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          if (table === schema.groupPackages) packageUpdates.push(values)
          if (table === schema.groupDepartures) departureUpdates.push(values)
          if (table === schema.groupTickets) ticketUpdates.push(values)
          return []
        },
      }),
    }),
  }

  return {
    tx: tx as unknown as TransactionClient,
    syncUpserts,
    packageInserts,
    packageUpdates,
    departureInserts,
    departureUpdates,
    ticketInserts,
    ticketUpdates,
    hotelInserts,
  }
}

describe("Wave 2 Remediation: Ingestion & Flight Matrix (E-001, E-010, E-013, E-014, E-021, E-023, E-025)", () => {
  beforeEach(() => {
    invalidateFlightMatrixCache()
    vi.restoreAllMocks()
  })

  it("E-001: --stage-only (!autoPublish) never mutates live packages, departures, tickets, hotels, or matrix cache, and forceStageResoldUpsky stages already-published non-curated TFC resold-UpSky packages", async () => {
    const saerSupplier = {
      id: "sup-saer-e001",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    }

    const g = globalThis as { __alRamlahFlightMatrixCache?: unknown }
    const sentinelCache = { builtAtMs: 123456 }
    g.__alRamlahFlightMatrixCache = sentinelCache

    const stageOnlyDb = buildIngestionMockTx({
      suppliers: [saerSupplier],
      syncItems: [
        {
          id: "vsi-curated-1",
          itemKind: "umrah_package",
          vendorExternalRef: "saer-curated-fg",
          flightGroupKey: "SV-739-LHE-2027-02-10",
          status: "published",
          publishedPackageId: "gp-curated-1",
          publishedDepartureId: "dep-curated-1",
          publishedTicketId: null,
          payloadJson: {},
        },
        {
          id: "vsi-auto-1",
          itemKind: "umrah_package",
          vendorExternalRef: "saer-auto-fg",
          flightGroupKey: "SV-741-LHE-2027-02-12",
          status: "published",
          publishedPackageId: "gp-auto-1",
          publishedDepartureId: "dep-auto-1",
          publishedTicketId: null,
          payloadJson: {},
        },
        {
          id: "vsi-tkt-1",
          itemKind: "group_ticket",
          vendorExternalRef: "saer-tkt-live-1",
          flightGroupKey: null,
          status: "published",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: "gt-live-1",
          payloadJson: {},
        },
      ],
      groupPackages: [
        {
          id: "gp-curated-1",
          supplierId: saerSupplier.id,
          vendorExternalRef: "saer-curated-fg",
          slug: "curated-saer-1",
          packageMode: "with_flight",
          isCuratedInStudio: true,
          isActive: true,
          multiHotelOptions: [],
          makkahHotelId: "h-mak-1",
          madinahHotelId: "h-mad-1",
        },
        {
          id: "gp-auto-1",
          supplierId: saerSupplier.id,
          vendorExternalRef: "saer-auto-fg",
          slug: "auto-saer-1",
          packageMode: "with_flight",
          isCuratedInStudio: false,
          isActive: true,
          multiHotelOptions: [],
          makkahHotelId: "h-mak-1",
          madinahHotelId: "h-mad-1",
        },
      ],
      groupDepartures: [
        {
          id: "dep-curated-1",
          packageId: "gp-curated-1",
          batchCode: "ART-UF-0001",
          vendorExternalRef: "saer-curated-fg",
          bookedSeats: 0,
          totalSeats: 15,
          vendorReportedSeats: 15,
          status: "open",
        },
        {
          id: "dep-auto-1",
          packageId: "gp-auto-1",
          batchCode: "ART-UF-0002",
          vendorExternalRef: "saer-auto-fg",
          bookedSeats: 0,
          totalSeats: 15,
          vendorReportedSeats: 15,
          status: "open",
        },
      ],
      groupTickets: [
        {
          id: "gt-live-1",
          supplierId: saerSupplier.id,
          vendorExternalRef: "saer-tkt-live-1",
          slug: "lahore-to-jeddah-sv-739-2027-02-10-aaaaaa",
          ticketCode: "ART-TK-0001",
          bookedSeats: 0,
          totalSeats: 10,
          vendorReportedSeats: 10,
          status: "open",
          isActive: true,
        },
      ],
    })

    const stagePayload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-12-09T10:00:00Z",
      packages: [
        makePackageFixture({ vendorExternalRef: "saer-curated-fg" }),
        makePackageFixture({
          vendorExternalRef: "saer-auto-fg",
          flightGroupKey: "SV-741-LHE-2027-02-12",
        }),
        makePackageFixture({
          vendorExternalRef: "saer-brand-new-stage-fg",
          flightGroupKey: "SV-743-LHE-2027-02-19",
        }),
      ],
      tickets: [
        makeTicketFixture({ vendorExternalRef: "saer-tkt-live-1" }),
        makeTicketFixture({ vendorExternalRef: "saer-tkt-brand-new-stage-1" }),
      ],
      reconciliation: {
        activePackageRefs: ["saer-curated-fg"],
        activeTicketRefs: [],
        scopeComplete: true,
      },
    }

    const stageSummary = await ingestVendorSyncPayloadTx(
      stageOnlyDb.tx,
      stagePayload,
      { autoPublish: false }
    )

    // Spec 0068 (BUG-6 / E-001): --stage-only preserves already-published sync links without mutating live tables,
    // and stages brand-new unpublished packages/tickets.
    expect(stageSummary.stagedPackages).toBe(1)
    expect(stageSummary.stagedTickets).toBe(1)
    expect(stageSummary.autoPublishedPackages).toBe(0)
    expect(stageSummary.autoUpdatedPackages).toBe(0)
    expect(stageSummary.autoPublishedTickets).toBe(0)
    expect(stageSummary.autoUpdatedTickets).toBe(0)
    expect(stageSummary.closedMissingPackages).toBe(0)
    expect(stageSummary.closedMissingDepartures).toBe(0)
    expect(stageSummary.closedMissingTickets).toBe(0)
    expect(stageSummary.syncedHotels).toBe(0)
    expect(stageOnlyDb.packageInserts).toHaveLength(0)
    expect(stageOnlyDb.packageUpdates).toHaveLength(0)
    expect(stageOnlyDb.departureInserts).toHaveLength(0)
    expect(stageOnlyDb.departureUpdates).toHaveLength(0)
    expect(stageOnlyDb.ticketInserts).toHaveLength(0)
    expect(stageOnlyDb.ticketUpdates).toHaveLength(0)
    expect(stageOnlyDb.hotelInserts).toHaveLength(0)
    expect(stageOnlyDb.syncUpserts).toHaveLength(5)
    expect(
      stageOnlyDb.syncUpserts.find(
        (r) => r.vendorExternalRef === "saer-brand-new-stage-fg"
      )?.status
    ).toBe("staged")
    expect(
      stageOnlyDb.syncUpserts.find(
        (r) => r.vendorExternalRef === "saer-tkt-brand-new-stage-1"
      )?.status
    ).toBe("staged")
    expect(
      stageOnlyDb.syncUpserts.find(
        (r) => r.vendorExternalRef === "saer-curated-fg"
      )?.status
    ).toBe("published")
    // Live matrix cache MUST remain untouched when no live inventory was mutated
    expect(g.__alRamlahFlightMatrixCache).toBe(sentinelCache)

    // Part B: forceStageResoldUpsky stages already-published non-curated TFC packages & tickets consistently
    const tfcSupplier = {
      id: "sup-tfc-e001",
      name: "The Flight Centre",
      slug: "tfctours",
      codePrefix: "TFC",
      vendorAdapter: "tfc_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    }
    const activeUpskySupplier = {
      id: "sup-upsky-direct",
      name: "UpSky Group of Travels",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 22_000,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    }

    const resoldDb = buildIngestionMockTx({
      suppliers: [tfcSupplier, activeUpskySupplier],
      syncItems: [
        {
          id: "vsi-tfc-resold-pkg",
          itemKind: "umrah_package",
          vendorExternalRef: "tfc:resold-upsky-pkg",
          flightGroupKey: "SV-739-LHE-2027-02-10",
          status: "published",
          publishedPackageId: "gp-tfc-resold-1",
          publishedDepartureId: "dep-tfc-resold-1",
          publishedTicketId: null,
          payloadJson: {},
        },
        {
          id: "vsi-tfc-resold-tkt",
          itemKind: "group_ticket",
          vendorExternalRef: "tfc:resold-upsky-tkt",
          flightGroupKey: null,
          status: "published",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: "gt-tfc-resold-1",
          payloadJson: {},
        },
      ],
      groupPackages: [
        {
          id: "gp-tfc-resold-1",
          supplierId: tfcSupplier.id,
          vendorExternalRef: "tfc:resold-upsky-pkg",
          slug: "14-day-umrah-lahore-sv-739-2027-02-10-111111",
          packageMode: "with_flight",
          isCuratedInStudio: false,
          isActive: true,
          multiHotelOptions: [],
        },
      ],
      groupDepartures: [
        {
          id: "dep-tfc-resold-1",
          packageId: "gp-tfc-resold-1",
          batchCode: "ART-UF-22222222",
          vendorExternalRef: "tfc:resold-upsky-pkg",
          bookedSeats: 0,
          totalSeats: 14,
          vendorReportedSeats: 14,
          status: "open",
        },
      ],
      groupTickets: [
        {
          id: "gt-tfc-resold-1",
          supplierId: tfcSupplier.id,
          vendorExternalRef: "tfc:resold-upsky-tkt",
          slug: "lahore-to-jeddah-sv-739-2027-02-10-333333",
          ticketCode: "ART-TK-33333333",
          bookedSeats: 0,
          totalSeats: 12,
          vendorReportedSeats: 12,
          status: "open",
          isActive: true,
        },
      ],
    })

    const tfcResoldSummary = await ingestVendorSyncPayloadTx(
      resoldDb.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "tfctours",
        exportedAtIso: "2026-12-09T10:05:00Z",
        packages: [
          makePackageFixture({
            vendorExternalRef: "tfc:resold-upsky-pkg",
            upstreamSource: "upsky",
          }),
          makePackageFixture({
            vendorExternalRef: "tfc:resold-upsky-brand-new-pkg",
            flightGroupKey: "SV-742-LHE-2027-02-18",
            upstreamSource: "upsky",
          }),
          makePackageFixture({
            vendorExternalRef: "tfc:native-pkg",
            flightGroupKey: "SV-741-LHE-2027-02-15",
            upstreamSource: null,
          }),
        ],
        tickets: [
          makeTicketFixture({
            vendorExternalRef: "tfc:resold-upsky-tkt",
            upstreamSource: "upsky",
          }),
          makeTicketFixture({
            vendorExternalRef: "tfc:resold-upsky-brand-new-tkt",
            upstreamSource: "upsky",
          }),
        ],
      },
      { autoPublish: true }
    )

    // Spec 0068 (AC-2, E-111): resold TFC-UpSky packages & tickets publish with visibilityMode='backup_standby' for read-time failover when direct UpSky sells out
    expect(tfcResoldSummary.stagedPackages).toBe(0)
    expect(tfcResoldSummary.autoPublishedPackages).toBe(2)
    expect(tfcResoldSummary.autoUpdatedPackages).toBe(1)
    expect(tfcResoldSummary.stagedTickets).toBe(0)
    expect(tfcResoldSummary.autoPublishedTickets).toBe(1)
    expect(tfcResoldSummary.autoUpdatedTickets).toBe(1)
    expect(resoldDb.packageUpdates).toHaveLength(1)
    expect(resoldDb.packageUpdates[0]?.visibilityMode).toBe("backup_standby")
    expect(resoldDb.ticketUpdates).toHaveLength(1)
    const preservedResoldPkgRow = resoldDb.syncUpserts.find(
      (r) => r.vendorExternalRef === "tfc:resold-upsky-pkg"
    )
    expect(preservedResoldPkgRow?.status).toBe("published")
    expect(preservedResoldPkgRow?.publishedPackageId).toBe("gp-tfc-resold-1")
    const standbyNewResoldPkgRow = resoldDb.syncUpserts.find(
      (r) => r.vendorExternalRef === "tfc:resold-upsky-brand-new-pkg"
    )
    expect(standbyNewResoldPkgRow?.status).toBe("published")
    expect(standbyNewResoldPkgRow?.publishedPackageId).toEqual(expect.any(String))
    const insertedResoldPkg = resoldDb.packageInserts.find(
      (p) => p.vendorExternalRef === "tfc:resold-upsky-brand-new-pkg"
    )
    expect(insertedResoldPkg?.visibilityMode).toBe("backup_standby")
    const insertedNativePkg = resoldDb.packageInserts.find(
      (p) => p.vendorExternalRef === "tfc:native-pkg"
    )
    expect(insertedNativePkg?.visibilityMode).toBe("live")
    const approvedResoldTktRow = resoldDb.syncUpserts.find(
      (r) => r.vendorExternalRef === "tfc:resold-upsky-tkt"
    )
    expect(approvedResoldTktRow?.status).toBe("published")
    expect(approvedResoldTktRow?.publishedTicketId).toBe("gt-tfc-resold-1")
    const standbyNewResoldTktRow = resoldDb.syncUpserts.find(
      (r) => r.vendorExternalRef === "tfc:resold-upsky-brand-new-tkt"
    )
    expect(standbyNewResoldTktRow?.status).toBe("published")
    expect(standbyNewResoldTktRow?.publishedTicketId).toEqual(expect.any(String))
  })

  it("E-010: dynamically applies live supplier commissionDeductionPkr delta across #1..#512 matrix options on UpSky commission packages (never non-commission/Jinnah/SAER/TFC) in both board and single-package hydration", async () => {
    // 1. Pure helper checks (Spec 0068 BUG-8: strictly upstreamSource === "commission" on commission-supporting vendors)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "upsky_mcp", slug: "upsky", commissionDeductionPkr: 30_000 },
        { upstreamSource: "commission", commissionNormalizedPkr: 22_000 }
      )
    ).toBe(8_000)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "upsky_mcp", slug: "upsky", commissionDeductionPkr: 10_000 },
        { upstreamSource: "commission", commissionNormalizedPkr: 22_000 }
      )
    ).toBe(-12_000)
    // Non-commission UpSky packages MUST return 0 delta (BUG-8)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "upsky_mcp", slug: "upsky", commissionDeductionPkr: 30_000 },
        { upstreamSource: null, commissionNormalizedPkr: 0 }
      )
    ).toBe(0)
    // Spec 0074: Jinnah & TFC use all_complete_packages scope (while respecting b2b_net & land_only guards)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "jinnah_mcp", slug: "jinnah", commissionDeductionPkr: 12_000 },
        { upstreamSource: "commission", commissionNormalizedPkr: 0 }
      )
    ).toBe(12_000)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "jinnah_mcp", slug: "jinnah", commissionDeductionPkr: 15_000 },
        { portalMeta: { priceBasis: "public_retail", commissionAppliedPkr: 5_000 } }
      )
    ).toBe(10_000)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "jinnah_mcp", slug: "jinnah", commissionDeductionPkr: 15_000 },
        { portalMeta: { priceBasis: "b2b_net" } }
      )
    ).toBe(0)
    // SAER and SkyPass MUST NEVER deduct commission (commissionScope: "none")
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "saer_mcp", slug: "saer", commissionDeductionPkr: 25_000 },
        { commissionNormalizedPkr: 0 }
      )
    ).toBe(0)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "skypass_mcp", slug: "skypass", commissionDeductionPkr: 25_000 },
        { commissionNormalizedPkr: 0 }
      )
    ).toBe(0)
    // TFC complete packages deduct delta; TFC land_only stays 0
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "tfc_mcp", slug: "tfctours", commissionDeductionPkr: 15_000 },
        { commissionNormalizedPkr: 0 },
        "with_flight"
      )
    ).toBe(15_000)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        { vendorAdapter: "tfc_mcp", slug: "tfctours", commissionDeductionPkr: 15_000 },
        { commissionNormalizedPkr: 0 },
        "land_only"
      )
    ).toBe(0)
    // Clamp >= 0 and preserve null/0
    expect(adjustMatrixBedNetPkr(10_000, 25_000)).toBe(0)
    expect(adjustMatrixBedNetPkr(null, 8_000)).toBeNull()
    expect(adjustMatrixBedNetPkr(0, 8_000)).toBe(0)

    // 2. End-to-end flight-matrix-engine hydration (both board compact path & loadSinglePackageEntries path)
    const cityId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
    const airlineId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"
    const upskySupId = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1"
    const saerSupId = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2"
    const upskyPkgId = "11111111-1111-4111-8111-000000000001"
    const saerPkgId = "11111111-1111-4111-8111-000000000002"

    const upskyCompacted = {
      ...compactVendorPackagePayloadForStorage(
        makePackageFixture({
          vendorExternalRef: "upk:fg:1",
          upstreamSource: "commission",
          hotelOptions: [
            {
              optionRef: "upk-opt-1",
              title: "Swissotel Makkah & Anwar Al Madinah",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Swissotel Makkah",
                stars: 5,
                distanceMeters: 100,
                isShuttle: false,
                road: "Clock Tower",
              },
              madinahHotel: {
                name: "Anwar Al Madinah Movenpick",
                stars: 5,
                distanceMeters: 80,
                isShuttle: false,
                road: "Markaziyah",
              },
              trueNetPkr: {
                sharing: 200_000, // Normalized at commission 22k
                quint: null,
                quad: 220_000,
                triple: 240_000,
                double: 270_000,
                childWithoutBed: 120_000,
                infant: 55_000,
              },
            },
          ],
        })
      ),
      commissionNormalizedPkr: 22_000,
    }

    const saerCompacted = {
      ...compactVendorPackagePayloadForStorage(
        makePackageFixture({
          vendorExternalRef: "saer:fg:1",
          flightGroupKey: "PK-759-LHE-2027-02-15",
          outboundFlight: {
            flightNumber: "PK-759",
            departureDate: "2027-02-15",
            departureTime: "06:00",
            arrivalTime: "10:00",
            baggage: "30 kg",
            mealIncluded: true,
            isDirect: true,
          },
          hotelOptions: [
            {
              optionRef: "saer-opt-1",
              title: "Al Kiswah Towers",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Al Kiswah Towers",
                stars: 3,
                distanceMeters: 1400,
                isShuttle: true,
                road: "Jarwal",
              },
              madinahHotel: null,
              trueNetPkr: {
                sharing: 210_000,
                quint: null,
                quad: 230_000,
                triple: 250_000,
                double: 280_000,
                childWithoutBed: 115_000,
                infant: 50_000,
              },
            },
          ],
        })
      ),
      commissionNormalizedPkr: 0,
    }

    matrixMockState.airlines = [
      {
        id: airlineId,
        name: "Saudia",
        iataCode: "SV",
        logoUrl: null,
        isDirectAvailable: true,
      },
    ]
    matrixMockState.cities = [
      { id: cityId, cityName: "Lahore", airportCode: "LHE" },
    ]
    matrixMockState.hotels = []
    matrixMockState.hotelAliases = []
    // Admin edited UpSky commissionDeductionPkr from 22,000 -> 30,000 (+8,000 delta)
    // SAER has bogus non-zero 25,000 to verify saer_mcp NEVER deducts
    matrixMockState.suppliers = [
      {
        id: upskySupId,
        slug: "upsky",
        vendorAdapter: "upsky_mcp",
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        commissionDeductionPkr: 30_000,
      },
      {
        id: saerSupId,
        slug: "saer",
        vendorAdapter: "saer_mcp",
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        commissionDeductionPkr: 25_000,
      },
    ]
    matrixMockState.packages = [
      {
        id: upskyPkgId,
        slug: "upsky-14d-e010",
        title: "14D UpSky Umrah",
        tier: "gold",
        packageMode: "with_flight",
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        airlineId,
        makkahHotelId: null,
        madinahHotelId: null,
        makkahHotelNameSnapshot: "Swissotel Makkah",
        makkahDistanceMeters: 100,
        makkahStars: 5,
        makkahIsShuttle: false,
        madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
        madinahDistanceMeters: 80,
        madinahStars: 5,
        madinahIsShuttle: false,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        sharingPricePkr: 212_000, // 200k - 8k + 20k
        quintPricePkr: 0,
        quadPricePkr: 232_000,
        triplePricePkr: 252_000,
        doublePricePkr: 282_000,
        childWithoutBedPricePkr: 140_000,
        infantPricePkr: 60_000,
        vendorExternalRef: "upk:fg:1",
        supplierId: upskySupId,
        isCuratedInStudio: false,
        netSharingPkr: 192_000,
        netQuintPkr: null,
        netQuadPkr: 212_000,
        netTriplePkr: 232_000,
        netDoublePkr: 262_000,
        netChildWithoutBedPkr: 120_000,
        netInfantPkr: 55_000,
        markupMode: "fixed_pkr",
        markupValue: 20_000,
        multiHotelOptions: [],
        isFeatured: false,
        sortOrder: 1,
      },
      {
        id: saerPkgId,
        slug: "saer-14d-e010",
        title: "14D SAER Umrah",
        tier: "bronze",
        packageMode: "with_flight",
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        airlineId,
        makkahHotelId: null,
        madinahHotelId: null,
        makkahHotelNameSnapshot: "Al Kiswah Towers",
        makkahDistanceMeters: 1400,
        makkahStars: 3,
        makkahIsShuttle: true,
        madinahHotelNameSnapshot: null,
        madinahDistanceMeters: null,
        madinahStars: null,
        madinahIsShuttle: false,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        sharingPricePkr: 230_000,
        quintPricePkr: 0,
        quadPricePkr: 250_000,
        triplePricePkr: 270_000,
        doublePricePkr: 300_000,
        childWithoutBedPricePkr: 135_000,
        infantPricePkr: 55_000,
        vendorExternalRef: "saer:fg:1",
        supplierId: saerSupId,
        isCuratedInStudio: false,
        netSharingPkr: 210_000,
        netQuintPkr: null,
        netQuadPkr: 230_000,
        netTriplePkr: 250_000,
        netDoublePkr: 280_000,
        netChildWithoutBedPkr: 115_000,
        netInfantPkr: 50_000,
        markupMode: "fixed_pkr",
        markupValue: 20_000,
        multiHotelOptions: [],
        isFeatured: false,
        sortOrder: 2,
      },
    ]
    matrixMockState.departures = [
      {
        id: "22222222-2222-4222-8222-000000000001",
        packageId: upskyPkgId,
        batchCode: "ART-UF-1001",
        departureCityId: cityId,
        departureDate: "2027-02-10",
        returnDate: "2027-02-23",
        totalSeats: 20,
        bookedSeats: 0,
        status: "open",
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        sharingPriceOverridePkr: null,
        quintPriceOverridePkr: null,
        outboundFlightNumber: "SV-739",
        returnFlightNumber: "SV-738",
        flightScheduleSummary: "04:00 - 08:00",
        routingNote: null,
        baggageAllowance: "46 kg",
      },
      {
        id: "22222222-2222-4222-8222-000000000002",
        packageId: saerPkgId,
        batchCode: "ART-UF-1002",
        departureCityId: cityId,
        departureDate: "2027-02-15",
        returnDate: "2027-02-28",
        totalSeats: 20,
        bookedSeats: 0,
        status: "open",
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        sharingPriceOverridePkr: null,
        quintPriceOverridePkr: null,
        outboundFlightNumber: "PK-759",
        returnFlightNumber: "PK-760",
        flightScheduleSummary: "06:00 - 10:00",
        routingNote: null,
        baggageAllowance: "30 kg",
      },
    ]
    matrixMockState.syncRows = [
      { publishedPackageId: upskyPkgId, payloadJson: upskyCompacted },
      { publishedPackageId: saerPkgId, payloadJson: saerCompacted },
    ]

    const board = await queryPublicUmrahFlightBoard()
    const upskyCard = board.flights.find((f) => f.packageId === upskyPkgId)
    const saerCard = board.flights.find((f) => f.packageId === saerPkgId)

    // UpSky board option reflects live 30k commission (-8k delta -> 192k net + 20k markup = 212k)
    expect(upskyCard?.lowestMatchingPkr).toBe(212_000)
    expect(upskyCard?.previewOption?.sharingPricePkr).toBe(212_000)
    expect(upskyCard?.previewOption?.quadPricePkr).toBe(232_000)
    expect(upskyCard?.previewOption?.childWithoutBedPricePkr).toBe(140_000) // CWB NOT deducted
    expect(upskyCard?.previewOption?.infantPricePkr).toBe(60_000) // Infant NOT deducted

    // SAER board option NEVER deducts
    expect(saerCard?.lowestMatchingPkr).toBe(230_000)
    expect(saerCard?.previewOption?.quadPricePkr).toBe(250_000)

    // Single-package hydration (detail page, Admin Studio expansion & booking resolver)
    matrixMockState.packages = [matrixMockState.packages[0]!]
    matrixMockState.departures = [matrixMockState.departures[0]!]
    matrixMockState.suppliers = [matrixMockState.suppliers[0]!]
    matrixMockState.syncRows = [matrixMockState.syncRows[0]!]

    const entries = await loadSinglePackageEntries({ packageId: upskyPkgId })
    expect(entries).toHaveLength(1)
    const opt = entries[0]?.options[0]
    expect(opt?.netSharingPkr).toBe(192_000)
    expect(opt?.netQuadPkr).toBe(212_000)
    expect(opt?.netChildWithoutBedPkr).toBe(120_000)
    expect(opt?.netInfantPkr).toBe(55_000)
    expect(opt?.publicDto.sharingPricePkr).toBe(212_000)
    expect(opt?.publicDto.quadPricePkr).toBe(232_000)
    expect(opt?.publicDto.doublePricePkr).toBe(282_000)
    expect(opt?.publicDto.childWithoutBedPricePkr).toBe(140_000)
  })

  it("E-013 domain: sets makkahHotelId & madinahHotelId to null (never stale old FK) when incoming hotel is an unresolved placeholder", async () => {
    const supplier = {
      id: "sup-saer-e013",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    }

    const dbMock = buildIngestionMockTx({
      suppliers: [supplier],
      groupPackages: [
        {
          id: "gp-curated-stale",
          supplierId: supplier.id,
          vendorExternalRef: "saer-curated-placeholder",
          slug: "curated-stale-1",
          packageMode: "with_flight",
          isCuratedInStudio: true,
          isActive: true,
          multiHotelOptions: [],
          makkahHotelId: "stale-makkah-hotel-uuid",
          madinahHotelId: "stale-madinah-hotel-uuid",
        },
        {
          id: "gp-auto-stale",
          supplierId: supplier.id,
          vendorExternalRef: "saer-auto-placeholder",
          slug: "auto-stale-1",
          packageMode: "with_flight",
          isCuratedInStudio: false,
          isActive: true,
          multiHotelOptions: [],
          makkahHotelId: "stale-makkah-hotel-uuid",
          madinahHotelId: "stale-madinah-hotel-uuid",
        },
      ],
      groupDepartures: [
        {
          id: "dep-cur-1",
          packageId: "gp-curated-stale",
          batchCode: "ART-UF-11111111",
          vendorExternalRef: "saer-curated-placeholder",
          bookedSeats: 0,
          totalSeats: 10,
          vendorReportedSeats: 10,
          status: "open",
        },
        {
          id: "dep-auto-1",
          packageId: "gp-auto-stale",
          batchCode: "ART-UF-22222222",
          vendorExternalRef: "saer-auto-placeholder",
          bookedSeats: 0,
          totalSeats: 10,
          vendorReportedSeats: 10,
          status: "open",
        },
      ],
    })

    const placeholderMakkah = {
      name: "Economy Hotel",
      stars: null,
      distanceMeters: null,
      isShuttle: false,
      road: null,
    }
    const placeholderMadinah = {
      name: "TBA",
      stars: null,
      distanceMeters: null,
      isShuttle: false,
      road: null,
    }

    const summary = await ingestVendorSyncPayloadTx(
      dbMock.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-09T10:15:00Z",
        packages: [
          makePackageFixture({
            vendorExternalRef: "saer-curated-placeholder",
            makkahHotel: placeholderMakkah,
            madinahHotel: placeholderMadinah,
          }),
          makePackageFixture({
            vendorExternalRef: "saer-auto-placeholder",
            flightGroupKey: "SV-741-LHE-2027-02-12",
            makkahHotel: placeholderMakkah,
            madinahHotel: placeholderMadinah,
          }),
        ],
        tickets: [],
      },
      { autoPublish: true }
    )

    expect(summary.autoUpdatedPackages).toBe(2)
    expect(dbMock.packageUpdates).toHaveLength(2)
    for (const patch of dbMock.packageUpdates) {
      expect(patch.makkahHotelId).toBeNull()
      expect(patch.madinahHotelId).toBeNull()
    }
  })

  it("E-014: emits neutral hotel accommodation highlight on null distance, enforces makkahStars/madinahStars >= 1, and aligns hotel name max length to 160 chars", async () => {
    // (a) Highlight helper + live ingestion + staged backfill
    expect(buildHaramainHotelHighlight("makkah", true, null)).toBe(
      "24/7 Haram Shuttle Hotel"
    )
    expect(buildHaramainHotelHighlight("makkah", false, 350)).toBe(
      "Walking Distance Makkah Accommodation"
    )
    expect(buildHaramainHotelHighlight("makkah", false, null)).toBe(
      "Makkah Hotel Accommodation"
    )
    expect(buildHaramainHotelHighlight("madinah", false, 200)).toBe(
      "Walking Distance Madinah Accommodation"
    )
    expect(buildHaramainHotelHighlight("madinah", false, null)).toBe(
      "Madinah Hotel Accommodation"
    )

    const supplier = {
      id: "sup-jinnah-e014",
      name: "Jinnah International Travel & Tours",
      slug: "jinnah",
      codePrefix: "JNH",
      vendorAdapter: "jinnah_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 0,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    }

    const unknownDistPkg = makePackageFixture({
      vendorExternalRef: "jnh-null-dist",
      makkahHotel: {
        name: "Zad Al Bait",
        stars: null,
        distanceMeters: null,
        isShuttle: false,
        road: null,
      },
    })
    const walkingPkg = makePackageFixture({
      vendorExternalRef: "jnh-known-dist",
      flightGroupKey: "SV-741-LHE-2027-02-12",
      makkahHotel: {
        name: "Swissotel Makkah",
        stars: 5,
        distanceMeters: 150,
        isShuttle: false,
        road: "Clock Tower",
      },
    })

    const ingestMock = buildIngestionMockTx({ suppliers: [supplier] })
    await ingestVendorSyncPayloadTx(
      ingestMock.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "jinnah",
        exportedAtIso: "2026-12-09T10:20:00Z",
        packages: [unknownDistPkg, walkingPkg],
        tickets: [],
      },
      { autoPublish: true }
    )

    const insertedUnknown = ingestMock.packageInserts.find(
      (p) => p.vendorExternalRef === "jnh-null-dist"
    )
    const insertedWalking = ingestMock.packageInserts.find(
      (p) => p.vendorExternalRef === "jnh-known-dist"
    )
    expect(insertedUnknown?.highlights).toContain("Makkah Hotel Accommodation")
    expect(insertedUnknown?.highlights).not.toContain(
      "Walking Distance Makkah Accommodation"
    )
    expect(insertedWalking?.highlights).toContain(
      "Walking Distance Makkah Accommodation"
    )

    // Staged backfill (`autoPublishStagedSyncItemsTx`) also emits neutral highlight for null distance
    const backfillMock = buildIngestionMockTx({
      suppliers: [supplier],
      syncItems: [
        {
          id: "vsi-staged-e014",
          supplierId: supplier.id,
          itemKind: "umrah_package",
          vendorExternalRef: "jnh-null-dist",
          flightGroupKey: "SV-739-LHE-2027-02-10",
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: unknownDistPkg,
        },
      ],
    })
    await autoPublishStagedSyncItemsTx(backfillMock.tx, {
      supplierId: supplier.id,
      normalizeExistingPrefixes: false,
    })
    expect(backfillMock.packageInserts[0]?.highlights).toContain(
      "Makkah Hotel Accommodation"
    )
    expect(backfillMock.packageInserts[0]?.highlights).not.toContain(
      "Walking Distance Makkah Accommodation"
    )

    // (b) catalog.ts makkahStars & madinahStars .min(1) (nullable/optional)
    const baseCatalogPkg = {
      title: "14D Umrah",
      slug: "14d-umrah-test",
      tier: "gold" as const,
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 6,
      quadPricePkr: 250_000,
      triplePricePkr: 275_000,
      doublePricePkr: 310_000,
    }
    expect(
      groupPackageSchema.safeParse({ ...baseCatalogPkg, makkahStars: 0 }).success
    ).toBe(false)
    expect(
      groupPackageSchema.safeParse({ ...baseCatalogPkg, madinahStars: 0 }).success
    ).toBe(false)
    expect(
      groupPackageSchema.safeParse({
        ...baseCatalogPkg,
        makkahStars: null,
        madinahStars: null,
      }).success
    ).toBe(true)
    expect(
      groupPackageSchema.safeParse({
        ...baseCatalogPkg,
        makkahStars: 1,
        madinahStars: 5,
      }).success
    ).toBe(true)

    // (c) vendor-sync.ts hotel name max 160 chars
    const name160 = "A".repeat(160)
    const name161 = "A".repeat(161)
    expect(
      alRamlahVendorSyncHotelV2Schema.safeParse({
        name: name160,
        stars: 4,
        distanceMeters: 400,
        isShuttle: false,
      }).success
    ).toBe(true)
    expect(
      alRamlahVendorSyncHotelV2Schema.safeParse({
        name: name161,
        stars: 4,
        distanceMeters: 400,
        isShuttle: false,
      }).success
    ).toBe(false)
    expect(
      alRamlahVendorSyncCalculatorCatalogV2Schema.safeParse({
        hotels: [
          {
            vendorHotelRef: "h-160",
            name: name160,
            city: "makkah",
            stars: 4,
            distanceMeters: 400,
            isShuttle: false,
          },
        ],
      }).success
    ).toBe(true)
    expect(
      alRamlahVendorSyncCalculatorCatalogV2Schema.safeParse({
        hotels: [
          {
            vendorHotelRef: "h-161",
            name: name161,
            city: "makkah",
            stars: 4,
            distanceMeters: 400,
            isShuttle: false,
          },
        ],
      }).success
    ).toBe(false)
  })

  it("E-021 validations: aligns 50-option caps, 2000-seat caps, 160-char baggage, and 2-3 char airline/airport codes across catalog & vendor-sync schemas", () => {
    const sampleOption = (idx: number) => ({
      pkgCode: `ART-OPT-${String(idx).padStart(4, "0")}`,
      label: `Option ${idx}`,
      makkahHotelName: `Makkah Hotel ${idx}`,
      makkahDistance: "300m Haram",
      madinahHotelName: `Madinah Hotel ${idx}`,
      madinahDistance: "250m Haram",
      sharingPricePkr: 240_000,
      quadPricePkr: 260_000,
      triplePricePkr: 280_000,
      doublePricePkr: 310_000,
    })

    // 50 options accepted in groupPackageSchema, 51 rejected
    expect(
      groupPackageSchema.safeParse({
        title: "50-Option Curated Package",
        slug: "50-option-curated",
        tier: "gold",
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        quadPricePkr: 260_000,
        triplePricePkr: 280_000,
        doublePricePkr: 310_000,
        multiHotelOptions: Array.from({ length: 50 }, (_, i) => sampleOption(i)),
      }).success
    ).toBe(true)
    expect(
      groupPackageSchema.safeParse({
        title: "51-Option Curated Package",
        slug: "51-option-curated",
        tier: "gold",
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        quadPricePkr: 260_000,
        triplePricePkr: 280_000,
        doublePricePkr: 310_000,
        multiHotelOptions: Array.from({ length: 51 }, (_, i) => sampleOption(i)),
      }).success
    ).toBe(false)

    // 2000-seat caps aligned across groupDepartureSchema, groupPackageBatchInputSchema, groupTicketSchema, curateAndPublishStagedFlightGroupSchema
    const uuidA = "11111111-1111-4111-8111-111111111111"
    const uuidB = "22222222-2222-4222-8222-222222222222"
    expect(
      groupDepartureSchema.safeParse({
        packageId: uuidA,
        batchCode: "ART-UF-2000",
        departureCityId: uuidB,
        departureDate: "2027-02-10",
        returnDate: "2027-02-23",
        totalSeats: 2000,
        bookedSeats: 0,
        baggageAllowance: "Out: 23 kg Checked + 7 kg Hand · Ret: 46 kg (2x23 kg) Checked + 7 kg Hand + 5L Zamzam",
      }).success
    ).toBe(true)
    expect(
      groupPackageBatchInputSchema.safeParse({
        batchCode: "ART-UF-2001",
        departureCityId: uuidB,
        departureDate: "2027-02-10",
        returnDate: "2027-02-23",
        totalSeats: 2001,
        bookedSeats: 0,
      }).success
    ).toBe(false)
    expect(
      groupTicketSchema.safeParse({
        ticketCode: "ART-TK-2000",
        originCode: "LH",
        destinationCode: "JD",
        sector: "LH-JD-LH",
        airlineNameSnapshot: "Saudia",
        outboundFlightNumber: "SV-739",
        outboundDate: "2027-02-10",
        returnDate: "2027-02-23",
        isRoundTrip: true,
        totalSeats: 2000,
        bookedSeats: 0,
        adultPricePkr: 170_000,
      }).success
    ).toBe(true)
    expect(
      curateAndPublishStagedFlightGroupSchema.safeParse({
        syncItemIds: [uuidA],
        totalSeatsOverride: 2000,
      }).success
    ).toBe(true)
    expect(
      curateAndPublishStagedFlightGroupSchema.safeParse({
        syncItemIds: [uuidA],
        totalSeatsOverride: 2001,
      }).success
    ).toBe(false)

    // 2-3 char airline code validation on packages & tickets
    expect(
      alRamlahVendorSyncPackageV2Schema.safeParse(
        makePackageFixture({ airlineIataCode: "SVA" })
      ).success
    ).toBe(true)
    expect(
      alRamlahVendorSyncPackageV2Schema.safeParse(
        makePackageFixture({ airlineIataCode: "9P" })
      ).success
    ).toBe(true)
    expect(
      alRamlahVendorSyncPackageV2Schema.safeParse(
        makePackageFixture({ airlineIataCode: "S" })
      ).success
    ).toBe(false)
    const emptyCodeParsed = alRamlahVendorSyncTicketV2Schema.safeParse(
      makeTicketFixture({ airlineIataCode: "  " })
    )
    expect(emptyCodeParsed.success).toBe(true)
    if (emptyCodeParsed.success) {
      expect(emptyCodeParsed.data.airlineIataCode).toBeNull()
    }
  })

  it("E-023: emits structured logger.warn for out-of-bounds makkahIdx and madinahIdx while staying silent for valid madinahIdx === -1", () => {
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => "")

    const expanded = expandVendorPayloadHotelOptions({
      vendorExternalRef: "saer:fg:oob-test",
      compactHotels: [["Swissotel Makkah", 5, 100, 0, "Clock Tower"]],
      compactOptions: [
        ["opt-valid-no-madinah", 0, -1, 7, 0, 220_000, null, 240_000, 260_000, 290_000, null, null],
        ["opt-oob-makkah", 99, 0, 7, 6, 220_000, null, 240_000, 260_000, 290_000, null, null],
        ["opt-oob-madinah", 0, 42, 7, 6, 225_000, null, 245_000, 265_000, 295_000, null, null],
      ],
    })

    expect(expanded.map((o) => o.optionRef)).toEqual([
      "opt-valid-no-madinah",
      "opt-oob-madinah",
    ])
    expect(expanded[0]?.madinahHotel).toBeNull()
    expect(expanded[1]?.madinahHotel).toBeNull()

    expect(warnSpy).toHaveBeenCalledTimes(2)
    expect(warnSpy).toHaveBeenNthCalledWith(
      1,
      "vendor_sync_compact_makkah_idx_out_of_bounds",
      expect.objectContaining({
        vendorExternalRef: "saer:fg:oob-test",
        optionRef: "opt-oob-makkah",
        makkahIdx: 99,
        compactHotelsLength: 1,
      })
    )
    expect(warnSpy).toHaveBeenNthCalledWith(
      2,
      "vendor_sync_compact_madinah_idx_out_of_bounds",
      expect.objectContaining({
        vendorExternalRef: "saer:fg:oob-test",
        optionRef: "opt-oob-madinah",
        madinahIdx: 42,
        compactHotelsLength: 1,
      })
    )
  })

  it("E-025 domain: matches seeded parenthetical airline names when iataCode is null + bare numeric flight number and preserves required vendor-sync exports", () => {
    const svAirline = {
      id: "air-sv-seeded",
      name: "Saudia (Saudi Arabian Airlines)",
      iataCode: "SV",
      logoUrl: "/airlines/sv.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
      isActive: true,
      sortOrder: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const pkAirline = {
      id: "air-pk-seeded",
      name: "Pakistan International Airlines (PIA)",
      iataCode: "PK",
      logoUrl: "/airlines/pk.png",
      isDirectAvailable: true,
      isConnectingAvailable: true,
      isActive: true,
      sortOrder: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const airlineByCode = new Map([
      ["SV", svAirline],
      ["PK", pkAirline],
    ])
    const airlineByNameLower = new Map([
      [svAirline.name.toLowerCase(), svAirline],
      [pkAirline.name.toLowerCase(), pkAirline],
    ])
    const emptyCodeMap = new Map<string, typeof svAirline>()

    expect(
      extractNormalizedAirlineNameTokens("Saudia (Saudi Arabian Airlines)")
    ).toEqual(
      expect.arrayContaining([
        "saudia (saudi arabian airlines)",
        "saudia",
        "saudi arabian airlines",
      ])
    )

    // Bare numeric flight numbers + null iataCode match both stripped outer & inner parenthetical tokens
    expect(
      resolveAirlineId(emptyCodeMap, airlineByNameLower, null, "Saudia", "739")
    ).toBe("air-sv-seeded")
    expect(
      resolveAirlineId(
        emptyCodeMap,
        airlineByNameLower,
        null,
        "Saudi Arabian Airlines",
        "739"
      )
    ).toBe("air-sv-seeded")
    expect(
      resolveAirlineId(emptyCodeMap, airlineByNameLower, null, "PIA", "759")
    ).toBe("air-pk-seeded")
    expect(
      resolveAirlineId(
        emptyCodeMap,
        airlineByNameLower,
        null,
        "Pakistan International Airlines",
        "759"
      )
    ).toBe("air-pk-seeded")
    expect(
      resolveAirlineId(
        airlineByCode,
        airlineByNameLower,
        null,
        "Saudia (SV)",
        "739"
      )
    ).toBe("air-sv-seeded")
    expect(
      resolveAirlineId(
        airlineByCode,
        airlineByNameLower,
        null,
        "Unknown Mystery Carrier",
        "999"
      )
    ).toBeNull()

    // Sibling-worker export contract checks
    expect(normalizeAirlineCodeToIata("SVA")).toBe("SV")
    expect(formatFlightBaggageAllowance("23 kg", "46 kg")).toBe(
      "Out: 23 kg · Ret: 46 kg"
    )
    expect(sanitizeVendorFreeText("Fly Jinnah via UpSky Group of Travels")).toBe(
      "Fly Jinnah via"
    )
  })
})
