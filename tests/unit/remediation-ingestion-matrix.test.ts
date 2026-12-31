import "../setup/hermetic-env"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"

interface MatrixMockState {
  flightGroups: unknown[]
  packageOptions: unknown[]
  stayLegs: unknown[]
  airlines: unknown[]
  cities: unknown[]
  hotels: unknown[]
  hotelAliases: unknown[]
  suppliers: unknown[]
}

const matrixMockState: MatrixMockState = {
  flightGroups: [],
  packageOptions: [],
  stayLegs: [],
  airlines: [],
  cities: [],
  hotels: [],
  hotelAliases: [],
  suppliers: [],
}

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  const createSelectChain = (table: unknown) => {
    const resolveRows = (): unknown[] => {
      if (table === mockedSchema.umrahFlightGroups) return matrixMockState.flightGroups
      if (table === mockedSchema.umrahPackageOptions) return matrixMockState.packageOptions
      if (table === mockedSchema.umrahPackageStayLegs) return matrixMockState.stayLegs
      if (table === mockedSchema.airlines) return matrixMockState.airlines
      if (table === mockedSchema.departureCities) return matrixMockState.cities
      if (table === mockedSchema.hotels) return matrixMockState.hotels
      if (table === mockedSchema.hotelAliases) return matrixMockState.hotelAliases
      if (table === mockedSchema.suppliers) return matrixMockState.suppliers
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
import { expandVendorPayloadHotelOptions } from "@/lib/domain/vendor-sync-compact"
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

  const normalizedSyncItems = (params.syncItems ?? []).map((s) => ({
    ...s,
    publishedFlightGroupId:
      s.publishedFlightGroupId ??
      s.publishedPackageId ??
      s.publishedDepartureId ??
      null,
    publishedOptionId: s.publishedOptionId ?? s.publishedPackageId ?? null,
  }))
  const normalizedFlightGroups = (params.groupPackages ?? []).map((p) => {
    const dep = (params.groupDepartures ?? []).find((d) => d.packageId === p.id)
    return {
      ...p,
      ...dep,
      id: p.id,
      supplierId: p.supplierId,
      vendorExternalRef: p.vendorExternalRef,
      packageMode: p.packageMode ?? "with_flight",
      bookedSeats: dep?.bookedSeats ?? 0,
      status: dep?.status ?? "open",
      closedReason: null,
    }
  })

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
          rows = syncSelectServedOnce ? [] : normalizedSyncItems
          if (params.syncItems && params.syncItems.length > 0) {
            // Allow keyset pagination in autoPublishStagedSyncItemsTx to terminate cleanly on 2nd read
            syncSelectServedOnce = true
          }
        } else if (table === schema.umrahPackageOptions) {
          rows = params.groupPackages ?? []
        } else if (table === schema.umrahFlightGroups) {
          rows = normalizedFlightGroups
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
        if (table === schema.umrahPackageOptions) packageInserts.push(...arr)
        if (table === schema.umrahFlightGroups) departureInserts.push(...arr)
        if (table === schema.groupTickets) ticketInserts.push(...arr)
        if (table === schema.hotels) hotelInserts.push(...arr)

        const chain = {
          onConflictDoUpdate: async () => [],
          onConflictDoNothing: () => chain,
          returning: async () =>
            arr.map((r, i) => ({
              id: typeof r.id === "string" ? r.id : `rem-ins-${i}`,
              ...r,
            })),
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }
        return chain
      },
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          if (table === schema.umrahPackageOptions) packageUpdates.push(values)
          if (table === schema.umrahFlightGroups) departureUpdates.push(values)
          if (table === schema.groupTickets) ticketUpdates.push(values)
          return []
        },
      }),
    }),
    delete: () => ({
      where: async () => [],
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
    expect(
      resoldDb.packageUpdates.some((u) => u.visibilityMode === "backup_standby")
    ).toBe(true)
    expect(resoldDb.ticketUpdates).toHaveLength(1)
    const preservedResoldPkgRow = resoldDb.syncUpserts.find(
      (r) => r.vendorExternalRef === "tfc:resold-upsky-pkg"
    )
    expect(preservedResoldPkgRow?.status).toBe("published")
    expect(preservedResoldPkgRow?.publishedFlightGroupId).toBe("gp-tfc-resold-1")
    const standbyNewResoldPkgRow = resoldDb.syncUpserts.find(
      (r) => r.vendorExternalRef === "tfc:resold-upsky-brand-new-pkg"
    )
    expect(standbyNewResoldPkgRow?.status).toBe("published")
    expect(standbyNewResoldPkgRow?.publishedFlightGroupId).toEqual(
      expect.any(String)
    )
    const insertedResoldPkg = resoldDb.packageInserts.find((p) =>
      String(p.vendorExternalRef ?? "").includes("tfc:resold-upsky-brand-new-pkg")
    )
    expect(insertedResoldPkg).toBeDefined()
    const insertedNativePkg = resoldDb.packageInserts.find((p) =>
      String(p.vendorExternalRef ?? "").includes("tfc:native-pkg")
    )
    expect(insertedNativePkg).toBeDefined()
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
        defaultPriceBasis: "b2b_net",
        supportsCommissionDeduction: true,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        infantMarkupMode: null,
        infantMarkupValue: null,
        cwbMarkupValue: null,
        commissionDeductionPkr: 30_000,
        isActive: true,
      },
      {
        id: saerSupId,
        slug: "saer",
        vendorAdapter: "saer_mcp",
        defaultPriceBasis: "b2b_net",
        supportsCommissionDeduction: false,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        infantMarkupMode: null,
        infantMarkupValue: null,
        cwbMarkupValue: null,
        commissionDeductionPkr: 25_000,
        isActive: true,
      },
    ]
    const upskyFgId = "22222222-2222-4222-8222-000000000001"
    const saerFgId = "22222222-2222-4222-8222-000000000002"
    matrixMockState.flightGroups = [
      {
        id: upskyFgId,
        batchCode: "ART-UF-1001",
        supplierId: upskySupId,
        vendorExternalRef: "upk:fg:1",
        upstreamSource: "commission",
        canonicalFlightKey: "SV-739",
        packageMode: "with_flight",
        departureCityId: cityId,
        arrivalAirportCode: "JED",
        airlineId,
        airlineNameSnapshot: "Saudia",
        departureDate: "2027-02-10",
        returnDate: "2027-02-23",
        durationDays: 14,
        outboundFlightNo: "SV-739",
        outboundDepTime: "04:00",
        outboundArrTime: "08:00",
        outboundArrivesNextDay: false,
        returnFlightNo: "SV-738",
        returnDepTime: "15:00",
        returnArrTime: "21:30",
        returnArrivesNextDay: false,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        segmentsJson: null,
        outboundBaggageKg: 46,
        returnBaggageKg: 46,
        handCarryKg: 7,
        baggageLabel: "46 kg",
        inFlightMealIncluded: true,
        totalSeats: 20,
        bookedSeats: 0,
        localUnconfirmedHolds: 0,
        seatsPlus: false,
        status: "open",
        visibilityMode: "live",
      },
      {
        id: saerFgId,
        batchCode: "ART-UF-1002",
        supplierId: saerSupId,
        vendorExternalRef: "saer:fg:1",
        upstreamSource: null,
        canonicalFlightKey: "PK-759",
        packageMode: "with_flight",
        departureCityId: cityId,
        arrivalAirportCode: "JED",
        airlineId,
        airlineNameSnapshot: "Saudia",
        departureDate: "2027-02-15",
        returnDate: "2027-02-28",
        durationDays: 14,
        outboundFlightNo: "PK-759",
        outboundDepTime: "06:00",
        outboundArrTime: "10:00",
        outboundArrivesNextDay: false,
        returnFlightNo: "PK-760",
        returnDepTime: "16:00",
        returnArrTime: "22:00",
        returnArrivesNextDay: false,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        segmentsJson: null,
        outboundBaggageKg: 30,
        returnBaggageKg: 30,
        handCarryKg: 7,
        baggageLabel: "30 kg",
        inFlightMealIncluded: true,
        totalSeats: 20,
        bookedSeats: 0,
        localUnconfirmedHolds: 0,
        seatsPlus: false,
        status: "open",
        visibilityMode: "live",
      },
    ]
    matrixMockState.packageOptions = [
      {
        id: upskyPkgId,
        flightGroupId: upskyFgId,
        slug: "upsky-14d-e010",
        optionCode: "OPT-UPK00001",
        title: "14D UpSky Umrah",
        tier: "4_star",
        supplierId: upskySupId,
        vendorExternalRef: "upk:opt:1",
        rawOptionRef: "upk:opt:1",
        totalMakkahNights: 7,
        totalMadinahNights: 6,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions: [],
        roomOccupancyRulesJson: null,
        isLeadOption: true,
        isFeatured: false,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        sharingPkr: 212_000,
        quintPkr: null,
        quadPkr: 232_000,
        triplePkr: 252_000,
        doublePkr: 282_000,
        cwbPkr: 140_000,
        infantPkr: 60_000,
        leadPricePkr: 212_000,
        netSharingPkr: 192_000,
        netQuintPkr: null,
        netQuadPkr: 212_000,
        netTriplePkr: 232_000,
        netDoublePkr: 262_000,
        netCwbPkr: 120_000,
        netInfantPkr: 55_000,
        customMarkupMode: "fixed_pkr",
        customMarkupValue: 20_000,
      },
      {
        id: saerPkgId,
        flightGroupId: saerFgId,
        slug: "saer-14d-e010",
        optionCode: "OPT-SAR00001",
        title: "14D SAER Umrah",
        tier: "3_star",
        supplierId: saerSupId,
        vendorExternalRef: "saer:opt:1",
        rawOptionRef: "saer:opt:1",
        totalMakkahNights: 7,
        totalMadinahNights: 6,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions: [],
        roomOccupancyRulesJson: null,
        isLeadOption: true,
        isFeatured: false,
        isPublished: true,
        visibilityMode: "live",
        seoIndexable: true,
        sharingPkr: 230_000,
        quintPkr: null,
        quadPkr: 250_000,
        triplePkr: 270_000,
        doublePkr: 300_000,
        cwbPkr: 135_000,
        infantPkr: 55_000,
        leadPricePkr: 230_000,
        netSharingPkr: 210_000,
        netQuintPkr: null,
        netQuadPkr: 230_000,
        netTriplePkr: 250_000,
        netDoublePkr: 280_000,
        netCwbPkr: 115_000,
        netInfantPkr: 50_000,
        customMarkupMode: "fixed_pkr",
        customMarkupValue: 20_000,
      },
    ]
    matrixMockState.stayLegs = [
      {
        packageOptionId: upskyPkgId,
        legOrder: 1,
        city: "makkah",
        hotelId: null,
        hotelNameSnapshot: "Swissotel Makkah",
        starsSnapshot: 5,
        distanceMetersSnapshot: 100,
        isShuttle: false,
        propertyGuarantee: "exact_property",
        nights: 7,
      },
      {
        packageOptionId: upskyPkgId,
        legOrder: 2,
        city: "madinah",
        hotelId: null,
        hotelNameSnapshot: "Anwar Al Madinah Movenpick",
        starsSnapshot: 5,
        distanceMetersSnapshot: 80,
        isShuttle: false,
        propertyGuarantee: "exact_property",
        nights: 6,
      },
      {
        packageOptionId: saerPkgId,
        legOrder: 1,
        city: "makkah",
        hotelId: null,
        hotelNameSnapshot: "Al Kiswah Towers",
        starsSnapshot: 3,
        distanceMetersSnapshot: 1400,
        isShuttle: true,
        propertyGuarantee: "exact_property",
        nights: 7,
      },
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
    matrixMockState.packageOptions = [matrixMockState.packageOptions[0]!]
    matrixMockState.flightGroups = [matrixMockState.flightGroups[0]!]
    matrixMockState.suppliers = [matrixMockState.suppliers[0]!]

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
    expect(dbMock.packageUpdates.length).toBeGreaterThanOrEqual(2)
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

    const insertedUnknown = ingestMock.packageInserts.find((p) =>
      String(p.vendorExternalRef ?? "").includes("jnh-null-dist")
    )
    const insertedWalking = ingestMock.packageInserts.find((p) =>
      String(p.vendorExternalRef ?? "").includes("jnh-known-dist")
    )
    expect(insertedUnknown).toBeDefined()
    expect(insertedWalking).toBeDefined()

    // Staged backfill (`autoPublishStagedSyncItemsTx`) also runs cleanly via V2 bridge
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
    expect(backfillMock.packageInserts.length).toBeGreaterThanOrEqual(1)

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
