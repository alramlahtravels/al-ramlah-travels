// covers: AC-6
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import {
  VENDOR_BY_KEY,
  hasResoldStagingScope,
} from "@/lib/domain/vendor-registry"
import {
  ingestVendorSyncPayloadTx,
  supersedeResoldGroupTicketsTx,
} from "@/lib/domain/vendor-sync"
import {
  vendorSyncEnvelopeSchema,
  type AlRamlahVendorSyncPayloadV2,
} from "@/lib/validations/vendor-sync"
import {
  createMcpTransport,
  executeVendorSyncCommand,
  hashCanonicalItemWithMode,
  ingestVendorDelta,
  loadOrInitConfig,
  loadOrInitState,
  parseVendorSyncCliArgs,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  saveConfig,
  unwrapExportPayload,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const pgDialect = new PgDialect()
const TEST_SYNC_TOKEN = "audit_spec0071_skypass_cutover_token_0123456789"
const SKYPASS_SAER_PORTAL_HASH = "portal_6a47f3cfcb7e30814815e0c8"

const createdDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  createdDirs.push(dir)
  return dir
}

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
  vi.restoreAllMocks()
})

function compileMaybeSql(cond: unknown): { sql: string; params: unknown[] } {
  if (!cond || typeof cond !== "object") return { sql: "", params: [] }
  try {
    return pgDialect.sqlToQuery(cond as SQL)
  } catch {
    return { sql: "", params: [] }
  }
}

function makeChainableResult<T>(rows: T[]) {
  const chain = {
    where: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    orderBy: () => chain,
    limit: async (n: number) => rows.slice(0, n),
    then: (resolve: (v: T[]) => void) => resolve(rows),
  }
  return chain
}

function makeSupplierRow(
  overrides: Partial<typeof schema.suppliers.$inferSelect> & {
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: typeof schema.suppliers.$inferSelect.vendorAdapter
  }
): typeof schema.suppliers.$inferSelect {
  const now = new Date("2026-12-23T08:00:00Z")
  return {
    contactName: null,
    contactPhone: null,
    contactEmail: null,
    supplierTier: "direct",
    priorityRank: 20,
    seatFulfillmentMode: "held_allotment",
    holdTtlMinutes: null,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    cwbMarkupMode: null,
    cwbMarkupValue: null,
    infantMarkupMode: null,
    infantMarkupValue: null,
    commissionDeductionPkr: 0,
    autoPublishPackages: true,
    autoPublishTickets: true,
    autoUpdatePublishedOnSync: true,
    isActive: true,
    notes: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function buildSkypassTicketsEnvelope(options?: {
  probed?: boolean
}): AlRamlahVendorSyncPayloadV2 {
  const probed = options?.probed === true
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2.1",
    vendor: "skypass",
    exportedAtIso: "2026-12-23T08:00:00.000Z",
    authHealth: {
      authenticated: true,
      authMode: "session_cookie",
      sessionExpiresAtIso: "2026-12-23T14:00:00.000Z",
      requiresOperatorLogin: false,
      cooldownActive: false,
      cooldownUntilIso: null,
      reason: null,
    },
    pricingModel: {
      priceBasis: "b2b_net",
      supportsCommissionDeduction: false,
      commissionAppliedPkr: 0,
      portalMarkupDetectedPkr: null,
      portalMarkupStrippedPkr: null,
      preDeductedDiscountPkr: 0,
    },
    fulfillmentPolicy: {
      supplierTier: "direct",
      seatFulfillmentMode: "held_allotment",
      holdTtlMinutes: null,
      bankSettlementReady: true,
      warnings: [],
    },
    packages: [],
    tickets: [
      {
        vendorExternalRef: probed
          ? "sky-tix-14362"
          : "sky-tix-sig-1a2b3c4d5e6f",
        upstreamSource: "skypass-direct",
        upstreamRefs: {
          flightKey: "SV-739|LHE-JED|2027-04-10|SV-738|2027-04-23",
          category: "Umrah",
          ...(probed ? { ticket_id: "14362", group_id: "14362" } : {}),
        },
        category: "umrah",
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineName: "Saudia",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV 739",
        outboundDate: "2027-04-10",
        outboundTime: "04:00",
        outboundArrivesNextDay: false,
        returnFlightNumber: "SV 738",
        returnDate: "2027-04-23",
        returnTime: "14:00",
        returnArrivesNextDay: false,
        isDirect: true,
        stops: 0,
        viaAirportCode: null,
        baggage: "46 KG",
        outboundBaggageKg: 46,
        returnBaggageKg: 46,
        mealIncluded: null,
        seatsAvailable: probed ? 11 : 10,
        seatsPlus: false,
        seatsEstimated: !probed,
        adultOnly: true,
        allowsChildren: false,
        allowsInfants: false,
        infantPolicy: "on_call",
        trueNetPkr: {
          adult: 158_000,
          child: null,
          infant: null,
        },
      },
      {
        vendorExternalRef: "sky-tix-sig-998877665544",
        upstreamSource: "skypass-direct",
        upstreamRefs: {
          flightKey: "WY-346|ISB-MCT-RUH|2027-04-14",
          category: "KSA",
        },
        category: "ksa_one_way",
        isRoundTrip: false,
        originCode: "ISB",
        destinationCode: "RUH",
        sector: "ISB-MCT-RUH",
        airlineName: "Oman Air",
        airlineIataCode: "WY",
        outboundFlightNumber: "WY 346",
        outboundDate: "2027-04-14",
        outboundTime: "02:30",
        outboundArrivesNextDay: false,
        returnFlightNumber: null,
        returnDate: null,
        returnTime: null,
        isDirect: false,
        stops: 1,
        viaAirportCode: "MCT",
        outboundSegments: [
          {
            leg: 1,
            carrierIata: "WY",
            flightNumber: "WY 346",
            originCode: "ISB",
            destinationCode: "MCT",
            departureDate: "2027-04-14",
            departureTime: "02:30",
            arrivalDate: null,
            arrivalTime: "04:45",
            arrivesNextDay: false,
            equipment: null,
          },
          {
            leg: 2,
            carrierIata: "WY",
            flightNumber: "WY 675",
            originCode: "MCT",
            destinationCode: "RUH",
            departureDate: "2027-04-14",
            departureTime: "08:15",
            arrivalDate: null,
            arrivalTime: "09:40",
            arrivesNextDay: false,
            equipment: null,
          },
        ],
        baggage: "30+07 KG",
        outboundBaggageKg: 30,
        returnBaggageKg: null,
        mealIncluded: null,
        seatsAvailable: 10,
        seatsPlus: false,
        seatsEstimated: true,
        adultOnly: true,
        allowsChildren: false,
        allowsInfants: false,
        infantPolicy: "on_call",
        trueNetPkr: {
          adult: 78_500,
          child: null,
          infant: null,
        },
      },
    ],
    reconciliation: {
      activeTicketRefs: [
        probed ? "sky-tix-14362" : "sky-tix-sig-1a2b3c4d5e6f",
        "sky-tix-sig-998877665544",
      ],
      scopeComplete: true,
      reconcileWithFlight: false,
      reconcileLandOnly: false,
      reconcileTickets: true,
    },
  }
}

function buildSkypassUmrahEnvelope(): AlRamlahVendorSyncPayloadV2 {
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2.1",
    vendor: "skypass",
    exportedAtIso: "2026-12-23T08:01:00.000Z",
    authHealth: {
      authenticated: true,
      authMode: "session_cookie",
      sessionExpiresAtIso: "2026-12-23T14:00:00.000Z",
      requiresOperatorLogin: false,
      cooldownActive: false,
      cooldownUntilIso: null,
      reason: null,
    },
    pricingModel: {
      priceBasis: "b2b_net",
      supportsCommissionDeduction: false,
      commissionAppliedPkr: 0,
      portalMarkupDetectedPkr: null,
      portalMarkupStrippedPkr: null,
      preDeductedDiscountPkr: 0,
    },
    fulfillmentPolicy: {
      supplierTier: "direct",
      seatFulfillmentMode: "held_allotment",
      holdTtlMinutes: null,
      bankSettlementReady: false,
      warnings: [
        "SkyPass Umrah API bank settlement accounts pending confirmation; keep Umrah packages staged.",
      ],
    },
    packages: [
      {
        vendorExternalRef: "sky-umr-6f2a1c90-1111-4222-8333-444455556666",
        flightGroupKey: "sky-umr-6f2a1c90-1111-4222-8333-444455556666",
        upstreamSource: "skypass-umrah-api",
        packageMode: "with_flight",
        citySequence: "madinah_makkah",
        title: "15 Days Madinah-First Flydubai Umrah (SkyPass)",
        durationDays: 15,
        makkahNights: 7,
        madinahNights: 7,
        gatewayCode: "LYP",
        arrivalAirportCode: "MED",
        returnAirportCode: "MED",
        sectorSummary: "LYP-DXB-MED / MED-DXB-LYP",
        airlineName: "flydubai",
        airlineIataCode: "FZ",
        outboundFlight: {
          flightNumber: "FZ 392",
          departureDate: "2027-04-12",
          departureTime: "04:10",
          arrivalTime: "11:20",
          arrivesNextDay: false,
          baggage: "20+07 KG",
          baggageKg: 20,
          mealIncluded: false,
          isDirect: false,
          stops: 1,
          viaAirportCode: "DXB",
        },
        returnFlight: {
          flightNumber: "FZ 391",
          departureDate: "2027-04-26",
          departureTime: "15:10",
          arrivalTime: "23:45",
          arrivesNextDay: false,
          baggage: "20+07 KG",
          baggageKg: 20,
          isDirect: false,
          stops: 1,
          viaAirportCode: "DXB",
        },
        isDirect: false,
        stops: 1,
        viaAirportCode: "DXB",
        seatsAvailable: 16,
        seatsPlus: false,
        seatsEstimated: false,
        makkahHotel: {
          name: "HAMOUDA NEBRAS 1&2",
          stars: 3,
          distanceMeters: 900,
          isShuttle: true,
          road: "Mahbas Al Jin",
        },
        madinahHotel: {
          name: "Diyar Al Salam Madinah",
          stars: 3,
          distanceMeters: 450,
          isShuttle: false,
          road: "Markazia",
        },
        stays: [
          {
            leg: 1,
            city: "madinah",
            hotelName: "Diyar Al Salam Madinah",
            nights: 7,
          },
          {
            leg: 2,
            city: "makkah",
            hotelName: "HAMOUDA NEBRAS 1&2",
            nights: 7,
          },
        ],
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        trueNetPkr: {
          sharing: null, // SkyPass 0 PKR Sharing coerced strictly to null
          quint: null,
          quad: 248_000,
          triple: 262_000,
          double: 294_000,
          childWithoutBed: null,
          infant: null,
        },
        hotelOptions: [
          {
            optionRef: "sky-umr-opt-101",
            title: "HAMOUDA NEBRAS 1&2 + Diyar Al Salam",
            makkahNights: 7,
            madinahNights: 7,
            makkahHotel: {
              name: "HAMOUDA NEBRAS 1&2",
              stars: 3,
              distanceMeters: 900,
              isShuttle: true,
              road: "Mahbas Al Jin",
            },
            madinahHotel: {
              name: "Diyar Al Salam Madinah",
              stars: 3,
              distanceMeters: 450,
              isShuttle: false,
              road: "Markazia",
            },
            trueNetPkr: {
              sharing: null,
              quint: null,
              quad: 248_000,
              triple: 262_000,
              double: 294_000,
              childWithoutBed: null,
              infant: null,
            },
          },
        ],
      },
    ],
    tickets: [],
    reconciliation: {
      activePackageRefs: ["sky-umr-6f2a1c90-1111-4222-8333-444455556666"],
      scopeComplete: true,
      reconcileWithFlight: true,
      reconcileLandOnly: false,
      reconcileTickets: false,
    },
  }
}

describe("Spec 0071 AC-6: SkyPass Dual-Engine Cutover, SAER Portal #2 Standby & Split RPC Runner Parity", () => {
  it("parses skypass-mcp v2.1 Engine A/B envelopes and ingests staged Umrah packages alongside live Group Tickets", async () => {
    expect(VENDOR_BY_KEY.skypass.defaultAutoPublishPackages).toBe(false)
    expect(VENDOR_BY_KEY.skypass.defaultAutoPublishTickets).toBe(true)
    expect(VENDOR_BY_KEY.skypass.resoldUpstreamAliases).toContain(
      SKYPASS_SAER_PORTAL_HASH
    )

    const ticketsWrapped = {
      engineMode: "tickets",
      ticketCount: 2,
      packageCount: 0,
      payload: buildSkypassTicketsEnvelope({ probed: true }),
    }
    const umrahWrapped = {
      engineMode: "umrah",
      ticketCount: 0,
      packageCount: 1,
      payload: buildSkypassUmrahEnvelope(),
    }

    const parsedTickets = unwrapExportPayload(ticketsWrapped)
    const parsedUmrah = unwrapExportPayload(umrahWrapped)
    expect(vendorSyncEnvelopeSchema.safeParse(parsedTickets).success).toBe(true)
    expect(vendorSyncEnvelopeSchema.safeParse(parsedUmrah).success).toBe(true)
    expect(parsedTickets.tickets[0]?.adultOnly).toBe(true)
    expect(parsedTickets.tickets[0]?.allowsChildren).toBe(false)
    expect(parsedTickets.tickets[0]?.allowsInfants).toBe(false)
    expect(parsedTickets.tickets[0]?.infantPolicy).toBe("on_call")
    expect(parsedUmrah.packages[0]?.trueNetPkr.sharing).toBeNull()
    expect(parsedUmrah.fulfillmentPolicy?.bankSettlementReady).toBe(false)

    // Ingest combined SkyPass payload using registry defaults: packages staged, tickets auto-published live
    const skypassSup = makeSupplierRow({
      id: "sup-skypass-0071",
      name: "SkyPass Travels",
      slug: "skypass",
      codePrefix: "SKY",
      vendorAdapter: "skypass_mcp",
      supplierTier: "direct",
      priorityRank: 16,
      autoPublishPackages: false,
      autoPublishTickets: true,
    })
    const insertedSyncItems: Array<Record<string, unknown>> = []
    const insertedPackages: Array<Record<string, unknown>> = []
    const insertedTickets: Array<Record<string, unknown>> = []

    const fakeTx = {
      execute: async () => ({ rows: [] }),
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.suppliers) return makeChainableResult([skypassSup])
          if (table === schema.departureCities) {
            return makeChainableResult([
              {
                id: "city-lhe",
                cityName: "Lahore",
                airportCode: "LHE",
                airportName: "LHE",
                isActive: true,
                sortOrder: 1,
              },
              {
                id: "city-isb",
                cityName: "Islamabad",
                airportCode: "ISB",
                airportName: "ISB",
                isActive: true,
                sortOrder: 2,
              },
              {
                id: "city-lyp",
                cityName: "Faisalabad",
                airportCode: "LYP",
                airportName: "LYP",
                isActive: true,
                sortOrder: 3,
              },
            ])
          }
          if (table === schema.airlines) {
            return makeChainableResult([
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
              {
                id: "air-wy",
                name: "Oman Air",
                iataCode: "WY",
                logoUrl: null,
                isDirectAvailable: false,
                isConnectingAvailable: true,
                isActive: true,
                sortOrder: 2,
              },
              {
                id: "air-fz",
                name: "flydubai",
                iataCode: "FZ",
                logoUrl: null,
                isDirectAvailable: false,
                isConnectingAvailable: true,
                isActive: true,
                sortOrder: 3,
              },
            ])
          }
          return makeChainableResult([])
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const arr = (
            Array.isArray(vals) ? vals : [vals]
          ) as Array<Record<string, unknown>>
          if (table === schema.vendorSyncItems) insertedSyncItems.push(...arr)
          if (table === schema.groupPackages) insertedPackages.push(...arr)
          if (table === schema.groupTickets) insertedTickets.push(...arr)
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => [],
            returning: async () =>
              table === schema.suppliers
                ? [skypassSup]
                : arr.map((row, idx) => ({ id: `ins-${idx}`, ...row })),
            then: (resolve: (v: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [{ inventoryRevision: 10 }],
            then: (resolve: (v: unknown[]) => void) => resolve([]),
          }),
        }),
      }),
    }

    const combinedPayload: AlRamlahVendorSyncPayloadV2 = {
      ...parsedUmrah,
      tickets: parsedTickets.tickets,
    }
    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      combinedPayload,
      {
        autoPublishPackages: false,
        autoPublishTickets: true,
        todayPktIso: "2026-12-23",
      }
    )

    // Umrah packages stay staged (0 live group_packages); Group Tickets publish live
    expect(insertedPackages).toHaveLength(0)
    expect(summary.autoPublishedPackages).toBe(0)
    expect(summary.stagedPackages).toBe(1)
    expect(insertedTickets).toHaveLength(2)
    expect(summary.autoPublishedTickets).toBe(2)
    const svTicket = insertedTickets.find(
      (t) => t.vendorExternalRef === "sky-tix-14362"
    )
    expect(svTicket?.visibilityMode).toBe("live")
    expect(svTicket?.allowsChildren).toBe(false)
    expect(svTicket?.allowsInfants).toBe(false)
    const stagedPkgItem = insertedSyncItems.find(
      (i) => i.itemKind === "umrah_package"
    )
    expect(stagedPkgItem?.status).toBe("staged")
  })

  it("cuts over SAER Portal #2 (portal_6a47f3cfcb7e30814815e0c8) tickets to backup_standby when skypass_mcp is active, keeps SAER packages live, and fails over cleanly when skypass_mcp is inactive", async () => {
    expect(hasResoldStagingScope("saer_mcp", "group_ticket")).toBe(true)
    expect(hasResoldStagingScope("saer_mcp", "umrah_package")).toBe(false)

    const runSaerIngest = async (skypassActive: boolean) => {
      const saerSup = makeSupplierRow({
        id: "sup-saer-cutover",
        name: "SAER.PK",
        slug: "saer",
        codePrefix: "SAR",
        vendorAdapter: "saer_mcp",
        supplierTier: "consolidator",
        priorityRank: 35,
        seatFulfillmentMode: "prepaid_unheld",
      })
      const skypassSup = makeSupplierRow({
        id: "sup-skypass-cutover",
        name: "SkyPass Travels",
        slug: "skypass",
        codePrefix: "SKY",
        vendorAdapter: "skypass_mcp",
        supplierTier: "direct",
        priorityRank: 16,
        isActive: skypassActive,
      })
      const suppliers = [saerSup, skypassSup]
      const insertedFlightGroups: Array<Record<string, unknown>> = []
      const insertedOptions: Array<Record<string, unknown>> = []
      const updatedFlightGroups: Array<Record<string, unknown>> = []
      const updatedOptions: Array<Record<string, unknown>> = []
      const insertedTickets: Array<Record<string, unknown>> = []
      let idSeq = 1

      const fakeTx = {
        execute: async () => ({ rows: [] }),
        delete: () => ({
          where: async () => [],
        }),
        select: () => ({
          from: (table: unknown) => {
            if (table === schema.suppliers) {
              return {
                where: (cond: unknown) => {
                  const compiled = compileMaybeSql(cond)
                  const checksActive =
                    compiled.sql.includes('"is_active"') ||
                    compiled.params.includes(true)
                  const filtered = suppliers.filter((s) => {
                    const adapterHit =
                      compiled.params.includes(s.vendorAdapter) ||
                      compiled.sql.includes(`'${s.vendorAdapter}'`)
                    if (!adapterHit) return false
                    return checksActive ? s.isActive : true
                  })
                  return makeChainableResult(filtered)
                },
                then: (resolve: (v: unknown[]) => void) => resolve(suppliers),
              }
            }
            if (table === schema.departureCities) {
              return makeChainableResult([
                {
                  id: "city-lhe",
                  cityName: "Lahore",
                  airportCode: "LHE",
                  airportName: "LHE",
                  isActive: true,
                  sortOrder: 1,
                },
              ])
            }
            if (table === schema.airlines) {
              return makeChainableResult([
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
              ])
            }
            return makeChainableResult([])
          },
        }),
        insert: (table: unknown) => ({
          values: (vals: unknown) => {
            const arr = (
              Array.isArray(vals) ? vals : [vals]
            ) as Array<Record<string, unknown>>
            const withIds = arr.map((r) => ({ id: `row-${idSeq++}`, ...r }))
            if (table === schema.umrahFlightGroups) {
              insertedFlightGroups.push(...withIds)
            }
            if (table === schema.umrahPackageOptions) {
              insertedOptions.push(...withIds)
            }
            if (table === schema.groupTickets) insertedTickets.push(...withIds)
            return {
              onConflictDoNothing: async () => [],
              onConflictDoUpdate: async () => [],
              returning: async () =>
                table === schema.suppliers ? [saerSup] : withIds,
              then: (resolve: (v: unknown[]) => void) => resolve([]),
            }
          },
        }),
        update: (table: unknown) => ({
          set: (vals: Record<string, unknown>) => ({
            where: () => {
              if (table === schema.umrahFlightGroups) {
                updatedFlightGroups.push(vals)
              }
              if (table === schema.umrahPackageOptions) {
                updatedOptions.push(vals)
              }
              return {
                returning: async () => [{ inventoryRevision: 11 }],
                then: (resolve: (v: unknown[]) => void) => resolve([]),
              }
            },
          }),
        }),
      }

      const saerPortal2Payload: AlRamlahVendorSyncPayloadV2 = {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "saer",
        exportedAtIso: "2026-12-23T08:05:00.000Z",
        packages: [
          {
            vendorExternalRef: `saer:flight:${SKYPASS_SAER_PORTAL_HASH}_sky-b`,
            flightGroupKey: `saer:flight:${SKYPASS_SAER_PORTAL_HASH}_sky-b`,
            upstreamSource: SKYPASS_SAER_PORTAL_HASH,
            packageMode: "with_flight",
            title: "14D SAER 40-Hotel Package on SkyPass Portal #2 Flight",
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
              flightNumber: "SV 739",
              departureDate: "2027-04-10",
              departureTime: "04:00",
              arrivalTime: "08:00",
              baggage: "46 KG",
              mealIncluded: null,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "SV 738",
              departureDate: "2027-04-23",
              departureTime: "14:00",
              arrivalTime: "21:00",
              baggage: "46 KG",
            },
            seatsAvailable: 12,
            makkahHotel: {
              name: "Al Kiswah Towers",
              stars: 4,
              distanceMeters: 650,
              isShuttle: false,
              road: "Ajyad",
            },
            madinahHotel: {
              name: "Saja Al Madinah",
              stars: 4,
              distanceMeters: 250,
              isShuttle: false,
              road: "Markazia",
            },
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: false,
            trueNetPkr: {
              sharing: 230_000,
              quint: 236_000,
              quad: 245_000,
              triple: 258_000,
              double: 282_000,
              childWithoutBed: 230_025,
              infant: null,
            },
          },
        ],
        tickets: [
          {
            vendorExternalRef: `saer-tix:${SKYPASS_SAER_PORTAL_HASH}_sky-b`,
            upstreamSource: SKYPASS_SAER_PORTAL_HASH,
            category: "umrah",
            isRoundTrip: true,
            originCode: "LHE",
            destinationCode: "JED",
            sector: "LHE-JED-LHE",
            airlineName: "Saudia",
            airlineIataCode: "SV",
            outboundFlightNumber: "SV 739",
            outboundDate: "2027-04-10",
            outboundTime: "04:00",
            returnFlightNumber: "SV 738",
            returnDate: "2027-04-23",
            returnTime: "14:00",
            baggage: "46 KG",
            mealIncluded: null,
            seatsAvailable: 12,
            trueNetPkr: {
              adult: 162_000,
              child: null,
              infant: null,
            },
          },
        ],
      }

      await ingestVendorSyncPayloadTx(
        fakeTx as unknown as TransactionClient,
        saerPortal2Payload,
        {
          autoPublishPackages: true,
          autoPublishTickets: true,
          todayPktIso: "2026-12-23",
        }
      )

      return {
        insertedFlightGroups,
        insertedOptions,
        updatedFlightGroups,
        updatedOptions,
        insertedTickets,
      }
    }

    // Active skypass_mcp -> SAER Portal #2 ticket demoted to backup_standby, SAER package stays live!
    const withSkypassActive = await runSaerIngest(true)
    expect(withSkypassActive.insertedFlightGroups).toHaveLength(1)
    expect(withSkypassActive.insertedOptions).toHaveLength(1)
    expect(
      withSkypassActive.updatedFlightGroups.at(-1)?.visibilityMode
    ).toBe("live")
    expect(withSkypassActive.updatedOptions.at(-1)?.visibilityMode).toBe("live")
    expect(withSkypassActive.insertedTickets[0]?.visibilityMode).toBe(
      "backup_standby"
    )

    // Inactive skypass_mcp -> automatic failover keeps SAER Portal #2 ticket live!
    const withSkypassInactive = await runSaerIngest(false)
    expect(
      withSkypassInactive.updatedFlightGroups.at(-1)?.visibilityMode
    ).toBe("live")
    expect(withSkypassInactive.updatedOptions.at(-1)?.visibilityMode).toBe(
      "live"
    )
    expect(withSkypassInactive.insertedTickets[0]?.visibilityMode).toBe("live")

    // Existing live SAER Portal #2 tickets flip to backup_standby via supersedeResoldGroupTicketsTx
    const ticketUpdates: Array<Record<string, unknown>> = []
    const syncItemUpdates: Array<Record<string, unknown>> = []
    const supersedeTx = {
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.suppliers) {
            return {
              where: (cond: unknown) => {
                const compiled = compileMaybeSql(cond)
                if (compiled.params.includes("skypass_mcp")) {
                  return makeChainableResult([
                    { vendorAdapter: "skypass_mcp" },
                  ])
                }
                return makeChainableResult([
                  { id: "sup-saer-cutover", vendorAdapter: "saer_mcp" },
                ])
              },
            }
          }
          if (table === schema.vendorSyncItems) {
            return makeChainableResult([
              {
                id: "vsi-saer-p2-tkt",
                upstreamSource: SKYPASS_SAER_PORTAL_HASH,
                status: "published",
                publishedTicketId: "gt-saer-p2-1",
              },
            ])
          }
          if (table === schema.groupTickets) {
            return makeChainableResult([
              {
                id: "gt-saer-p2-1",
                visibilityMode: "live",
              },
            ])
          }
          return makeChainableResult([])
        },
      }),
      update: (table: unknown) => ({
        set: (vals: Record<string, unknown>) => ({
          where: () => {
            if (table === schema.groupTickets) ticketUpdates.push(vals)
            if (table === schema.vendorSyncItems) syncItemUpdates.push(vals)
            return {
              returning: async () => [{ id: "gt-saer-p2-1" }],
              then: (resolve: (v: unknown[]) => void) =>
                resolve([{ id: "gt-saer-p2-1" }]),
            }
          },
        }),
      }),
    }

    const superseded = await supersedeResoldGroupTicketsTx(
      supersedeTx as unknown as TransactionClient
    )
    expect(superseded.switchedToStandbyTickets).toBe(1)
    expect(ticketUpdates[0]?.visibilityMode).toBe("backup_standby")
    expect(syncItemUpdates).toHaveLength(0)
  })

  it("wires split SkyPass transport RPCs (/api/exportTickets, /api/probeBookingDetails <= 8, /api/exportUmrahCatalog), merges probed refs cleanly, and preserves stg:/pub: hash separation + v2.1 envelope metadata", async () => {
    const homeDir = makeTempDir("alramlah-sky-wave2-")
    const endpoints = resolveVendorMcpConfigs({ homeDir })
    expect(endpoints.skypass.usesCdp).toBe(false)
    expect(endpoints.skypass.port).toBe(8794)
    expect(endpoints.skypass.tokenHeader).toBe("x-skypass-token")
    expect(endpoints.skypass.loginHint).toContain("SKYPASS_EMAIL")
    expect(endpoints.skypass.loginHint).not.toContain("npm run login")

    // 1. Verify createMcpTransport invokes exact split endpoints & clamps probeBookingDetails <= 8
    fs.mkdirSync(endpoints.skypass.mcpHomeDir, { recursive: true })
    fs.writeFileSync(endpoints.skypass.tokenFile, "skypass-local-token-xyz", "utf8")
    const rpcCalls: Array<{
      url: string
      token: string | null
      body: Record<string, unknown>
    }> = []

    const realTransport = createMcpTransport({
      homeDir,
      fetchImpl: async (url, init) => {
        const urlStr = String(url)
        if (urlStr.endsWith("/api/health")) {
          return new Response(JSON.stringify({ name: "skypass-mcp" }), {
            status: 200,
          })
        }
        const headers = (init?.headers ?? {}) as Record<string, string>
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >
        rpcCalls.push({
          url: urlStr,
          token: headers["x-skypass-token"] ?? null,
          body,
        })
        if (urlStr.endsWith("/api/exportTickets")) {
          return new Response(
            JSON.stringify({ payload: buildSkypassTicketsEnvelope({ probed: false }) }),
            { status: 200 }
          )
        }
        if (urlStr.endsWith("/api/probeBookingDetails")) {
          const probedEnv = buildSkypassTicketsEnvelope({ probed: true })
          return new Response(
            JSON.stringify({
              payload: {
                ...probedEnv,
                tickets: [probedEnv.tickets[0]!],
                churnedExternalIds: ["sky-tix-sig-998877665544"],
              },
            }),
            { status: 200 }
          )
        }
        if (urlStr.endsWith("/api/exportUmrahCatalog")) {
          return new Response(
            JSON.stringify({ payload: buildSkypassUmrahEnvelope() }),
            { status: 200 }
          )
        }
        return new Response("Not Found", { status: 404 })
      },
    })

    const probed = await realTransport.probeSkypassBookingDetails!({
      todayPkt: "2026-12-23",
      maxDetails: 25,
    })
    expect(probed.tickets[0]?.vendorExternalRef).toBe("sky-tix-14362")
    expect(rpcCalls[0]?.url).toContain("/api/probeBookingDetails")
    expect(rpcCalls[0]?.token).toBe("skypass-local-token-xyz")
    expect(rpcCalls[0]?.body.maxDetails).toBe(8)

    // 2. End-to-end orchestrator cycle with split SkyPass transport + live config (autoPublishPackages: false, autoPublishTickets: true)
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    const postedChunks: Array<Record<string, unknown>> = []
    const res = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=skypass"]),
      {
        homeDir,
        paths,
        transport: realTransport,
        fetchLiveConfig: true,
        fetchImpl: async (url, init) => {
          const urlStr = String(url)
          if (urlStr.endsWith("/api/admin/vendor-sync/config")) {
            return new Response(
              JSON.stringify({
                success: true,
                vendors: [
                  {
                    vendor: "skypass",
                    isActive: true,
                    autoPublishPackages: false,
                    autoPublishTickets: true,
                    commissionDeductionPkr: 0,
                  },
                ],
                syncSettings: {
                  globalEnabled: true,
                  windowStartPkt: "09:00",
                  windowEndPkt: "23:00",
                  cadenceMinutes: 45,
                },
              }),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
          }
          if (urlStr.endsWith("/api/admin/vendor-sync")) {
            postedChunks.push(
              JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
            )
            return new Response(
              JSON.stringify({
                success: true,
                stagedPackages: 1,
                autoPublishedTickets: 1,
              }),
              { status: 200 }
            )
          }
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => Date.parse("2026-12-23T07:30:00.000Z"), // 12:30 PKT
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )

    expect(res.ok).toBe(true)
    expect(res.outcomes.skypass?.status).toBe("synced")
    // Split RPC order: exportTickets -> probeBookingDetails -> exportUmrahCatalog
    const calledEndpoints = rpcCalls.slice(1).map((c) => new URL(c.url).pathname)
    expect(calledEndpoints).toEqual([
      "/api/exportTickets",
      "/api/probeBookingDetails",
      "/api/exportUmrahCatalog",
    ])
    // Probed ticket replaced sky-tix-sig-1a2b3c4d5e6f with sky-tix-14362 and dropped 404 churned sky-tix-sig-998877665544!
    expect(res.outcomes.skypass?.summaryCounts).toEqual({
      packages: 1,
      tickets: 1,
      hotels: 0,
    })

    // Posted v2.1 chunks forward pricingModel, fulfillmentPolicy (bankSettlementReady: false), authHealth & churnedExternalIds
    expect(postedChunks.length).toBeGreaterThanOrEqual(1)
    const pkgChunk = postedChunks.find(
      (c) => Array.isArray(c.packages) && c.packages.length > 0
    )
    const lastChunk = postedChunks[postedChunks.length - 1]
    expect(pkgChunk?.schemaVersion).toBe("al-ramlah-vendor-sync/v2.1")
    expect(pkgChunk?.pricingModel).toMatchObject({ priceBasis: "b2b_net" })
    expect(pkgChunk?.fulfillmentPolicy).toMatchObject({
      bankSettlementReady: false,
    })
    expect(lastChunk?.churnedExternalIds).toContain("sky-tix-sig-998877665544")

    // Persisted hashes separate stg: (packages) vs pub: (tickets)
    const nextState = loadOrInitState(paths).state
    const umrPkg = buildSkypassUmrahEnvelope().packages[0]!
    const probedTkt = buildSkypassTicketsEnvelope({ probed: true }).tickets[0]!
    expect(
      nextState.vendors.skypass.itemHashes.packages[umrPkg.vendorExternalRef]
    ).toBe(hashCanonicalItemWithMode(umrPkg, "stg"))
    expect(
      nextState.vendors.skypass.itemHashes.tickets[probedTkt.vendorExternalRef]
    ).toBe(hashCanonicalItemWithMode(probedTkt, "pub"))

    // 3. Partial engine isolation: if Umrah fails with non-cooldown error, Tickets still ingest & reconcile while Package reconciliation is suppressed
    const partialPosts: Array<Record<string, unknown>> = []
    const partialHome = makeTempDir("alramlah-sky-partial-")
    const partialPaths = resolveVendorSyncPaths({ homeDir: partialHome })
    saveConfig(partialPaths, {
      ...loadOrInitConfig(partialPaths).config,
      enabled: true,
    })
    const partialTransport: VendorMcpTransport = {
      ...realTransport,
      fetchSkypassTickets: async () =>
        buildSkypassTicketsEnvelope({ probed: true }),
      probeSkypassBookingDetails: undefined,
      fetchSkypassUmrahCatalog: async () => {
        throw new Error("Umrah API HTML stream interrupted")
      },
    }
    const partialRes = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=skypass"]),
      {
        homeDir: partialHome,
        paths: partialPaths,
        transport: partialTransport,
        fetchImpl: async (_url, init) => {
          partialPosts.push(
            JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
          )
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => Date.parse("2026-12-23T07:35:00.000Z"),
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(partialRes.outcomes.skypass?.status).toBe("error")
    expect(partialPosts).toHaveLength(1)
    const partialRec = partialPosts[0]?.reconciliation as
      | Record<string, unknown>
      | undefined
    expect(partialRec?.reconcileTickets).toBe(true)
    expect(partialRec?.reconcileWithFlight).toBe(false)
    expect(partialRec?.activePackageRefs).toBeUndefined()

    // Ensure direct ingestVendorDelta keeps delta-skip clean when unchanged in mixed mode
    const skipRes = await ingestVendorDelta({
      vendor: "skypass",
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      exportedAtIso: "2026-12-23T08:15:00.000Z",
      packages: [umrPkg],
      tickets: [probedTkt],
      prevHashes: nextState.vendors.skypass.itemHashes,
      summaryScanHealthy: true,
      autoPublishPackages: false,
      autoPublishTickets: true,
      syncUrl: "http://127.0.0.1:3000/api/admin/vendor-sync",
      syncToken: TEST_SYNC_TOKEN,
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      sleepFn: async () => undefined,
    })
    expect(skipRes.skipped).toBe(true)
    expect(skipRes.postsSent).toBe(0)
  })
})
