// covers: AC-3
import "../setup/hermetic-env"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"

const TEST_SYNC_TOKEN = "spec0063_quarantine_and_locks_token_0123456789"
const pgDialect = new PgDialect()

const mockDbState = vi.hoisted(() => ({
  suppliers: [] as Array<Record<string, unknown>>,
  syncItems: [] as Array<Record<string, unknown>>,
  groupPackages: [] as Array<Record<string, unknown>>,
  groupDepartures: [] as Array<Record<string, unknown>>,
  groupTickets: [] as Array<Record<string, unknown>>,
  departureCities: [] as Array<Record<string, unknown>>,
  airlines: [] as Array<Record<string, unknown>>,
  syncSettings: [] as Array<Record<string, unknown>>,
  inventoryRevision: 11,
  executedQueries: [] as Array<{ sql: string; params: unknown[] }>,
  syncUpserts: [] as Array<Record<string, unknown>>,
  packageInserts: [] as Array<Record<string, unknown>>,
  packageUpdates: [] as Array<Record<string, unknown>>,
  departureInserts: [] as Array<Record<string, unknown>>,
  ticketInserts: [] as Array<Record<string, unknown>>,
  ticketUpdates: [] as Array<Record<string, unknown>>,
  agencySettingsUpdates: 0,
  runInserts: [] as Array<Record<string, unknown>>,
  nextRunId: "99999999-9999-4999-8999-000000000001",
}))

function createMockDbOrTx(): TransactionClient {
  const selectChain = (table: unknown) => {
    let filterCond: { sql: string; params: unknown[] } | null = null
    const resolveRows = (): unknown[] => {
      if (table === schema.suppliers) {
        if (filterCond) {
          const idMatch = /"suppliers"\."id"\s*=\s*\$(\d+)/i.exec(
            filterCond.sql
          )
          if (idMatch) {
            const targetId = String(filterCond.params[Number(idMatch[1]) - 1])
            return mockDbState.suppliers.filter(
              (r) => String(r.id) === targetId
            )
          }
          const adapterMatch =
            /"suppliers"\."vendor_adapter"\s*=\s*\$(\d+)/i.exec(filterCond.sql)
          if (adapterMatch) {
            const targetAdapter = String(
              filterCond.params[Number(adapterMatch[1]) - 1]
            )
            return mockDbState.suppliers.filter(
              (r) => String(r.vendorAdapter) === targetAdapter
            )
          }
        }
        return mockDbState.suppliers
      }
      if (table === schema.vendorSyncItems) {
        if (filterCond) {
          const statusMatch = /"vendor_sync_items"\."status"\s*=\s*\$(\d+)/i.exec(
            filterCond.sql
          )
          if (statusMatch) {
            const targetStatus = String(
              filterCond.params[Number(statusMatch[1]) - 1]
            )
            return mockDbState.syncItems.filter(
              (r) => String(r.status) === targetStatus
            )
          }
        }
        return mockDbState.syncItems
      }
      if (table === schema.umrahFlightGroups) return mockDbState.groupDepartures
      if (table === schema.umrahPackageOptions) return mockDbState.groupPackages
      if (table === schema.groupTickets) return mockDbState.groupTickets
      if (table === schema.departureCities) return mockDbState.departureCities
      if (table === schema.airlines) return mockDbState.airlines
      if (table === schema.vendorSyncSettings) return mockDbState.syncSettings
      if (table === schema.agencySettings) {
        return [{ inventoryRevision: mockDbState.inventoryRevision }]
      }
      return []
    }
    const chain = {
      where: (cond?: SQL) => {
        if (cond) {
          filterCond = pgDialect.sqlToQuery(cond)
        }
        return chain
      },
      orderBy: () => chain,
      for: () => chain,
      limit: (n?: number) => ({
        then: <T1 = unknown[], T2 = never>(
          onfulfilled?: ((v: unknown[]) => T1 | PromiseLike<T1>) | null,
          onrejected?: ((e: unknown) => T2 | PromiseLike<T2>) | null
        ) =>
          Promise.resolve(
            typeof n === "number" ? resolveRows().slice(0, n) : resolveRows()
          ).then(onfulfilled, onrejected),
      }),
      then: <T1 = unknown[], T2 = never>(
        onfulfilled?: ((v: unknown[]) => T1 | PromiseLike<T1>) | null,
        onrejected?: ((e: unknown) => T2 | PromiseLike<T2>) | null
      ) => Promise.resolve(resolveRows()).then(onfulfilled, onrejected),
    }
    return chain
  }

  return {
    execute: async (query: SQL) => {
      const compiled = pgDialect.sqlToQuery(query)
      mockDbState.executedQueries.push({
        sql: compiled.sql,
        params: compiled.params,
      })
      return { rows: [] }
    },
    delete: () => ({
      where: async () => [],
    }),
    select: () => ({
      from: (table: unknown) => selectChain(table),
    }),
    insert: (table: unknown) => ({
      values: (batch: unknown) => {
        const arr = Array.isArray(batch)
          ? (batch as Array<Record<string, unknown>>)
          : [batch as Record<string, unknown>]
        if (table === schema.vendorSyncItems) mockDbState.syncUpserts.push(...arr)
        if (table === schema.umrahPackageOptions) {
          mockDbState.packageInserts.push(...arr)
        }
        if (table === schema.umrahFlightGroups) {
          mockDbState.departureInserts.push(...arr)
        }
        if (table === schema.groupTickets) mockDbState.ticketInserts.push(...arr)
        if (table === schema.vendorSyncRuns) mockDbState.runInserts.push(...arr)

        const withIds = arr.map((r, idx) => ({
          id:
            typeof r.id === "string"
              ? r.id
              : `mock-ins-${mockDbState.packageInserts.length + mockDbState.departureInserts.length + idx}`,
          ...r,
        }))

        const chain = {
          onConflictDoUpdate: async () => [],
          onConflictDoNothing: () => chain,
          returning: async () =>
            table === schema.vendorSyncRuns
              ? [{ id: mockDbState.nextRunId }]
              : withIds,
          then: (resolve: (v: unknown[]) => void) => resolve([]),
        }
        return chain
      },
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: () => {
          if (table === schema.umrahPackageOptions) {
            mockDbState.packageUpdates.push(values)
          }
          if (table === schema.groupTickets) {
            mockDbState.ticketUpdates.push(values)
          }
          if (table === schema.agencySettings) {
            mockDbState.agencySettingsUpdates += 1
            mockDbState.inventoryRevision += 1
          }
          const result = Promise.resolve([])
          return Object.assign(result, {
            returning: async () =>
              table === schema.agencySettings
                ? [{ inventoryRevision: mockDbState.inventoryRevision }]
                : [],
          })
        },
      }),
    }),
  } as unknown as TransactionClient
}

vi.mock("@/db", () => ({
  get db() {
    return createMockDbOrTx()
  },
  withTransaction: vi.fn(
    async <T,>(cb: (tx: TransactionClient) => Promise<T>): Promise<T> =>
      cb(createMockDbOrTx())
  ),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async () => undefined),
}))

vi.mock("@/lib/auth-guard", () => ({
  getAuthenticatedAdminOrNull: vi.fn(async () => null),
}))

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 59,
    retryAfterSec: 0,
  })),
  extractClientIp: vi.fn(() => "127.0.0.1"),
}))

import * as vendorSyncRoute from "@/app/api/admin/vendor-sync/route"
import * as vendorSyncConfigRoute from "@/app/api/admin/vendor-sync/config/route"
import * as vendorSyncPublishRoute from "@/app/api/admin/vendor-sync/publish-staged/route"
import * as vendorSyncRunsRoute from "@/app/api/admin/vendor-sync/runs/route"
import { getAuthenticatedAdminOrNull } from "@/lib/auth-guard"
import {
  autoPublishStagedSyncItemsTx,
  ingestVendorSyncPayloadTx,
} from "@/lib/domain/vendor-sync"
import { enforceRateLimit } from "@/lib/rate-limit"
import {
  evaluatePackageQuarantineReason,
  evaluateTicketQuarantineReason,
  sanitizeQuarantineReason,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncTicketV2,
} from "@/lib/validations/vendor-sync"

function makeValidPackage(
  overrides: Partial<AlRamlahVendorSyncPackageV2> = {}
): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "saer:valid-pkg-1",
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
      baggage: "30 kg",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: "2027-02-23",
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: "30 kg",
    },
    seatsAvailable: 16,
    makkahHotel: {
      name: "Al Kiswah Towers",
      stars: 4,
      distanceMeters: 600,
      isShuttle: false,
      road: "Ajyad",
    },
    madinahHotel: {
      name: "Anwar Al Madinah Movenpick",
      stars: 5,
      distanceMeters: 150,
      isShuttle: false,
      road: "Markazia",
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

function makeValidTicket(
  overrides: Partial<AlRamlahVendorSyncTicketV2> = {}
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: "saer:valid-tkt-1",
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
    returnTime: "14:00",
    baggage: "30 kg",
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

beforeEach(() => {
  vi.stubEnv("VENDOR_SYNC_TOKEN", TEST_SYNC_TOKEN)
  mockDbState.suppliers = [
    {
      id: "11111111-1111-4111-8111-000000000001",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    },
  ]
  mockDbState.syncItems = []
  mockDbState.groupPackages = []
  mockDbState.groupDepartures = []
  mockDbState.groupTickets = []
  mockDbState.departureCities = [
    {
      id: "city-lhe",
      cityName: "Lahore",
      airportCode: "LHE",
      airportName: "Allama Iqbal International Airport",
      isActive: true,
      sortOrder: 1,
    },
  ]
  mockDbState.airlines = [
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
  mockDbState.syncSettings = [
    {
      id: "default",
      globalEnabled: false,
      windowStartPkt: "09:00",
      windowEndPkt: "23:00",
      cadenceMinutes: 45,
      dropBreakerRatio: 0.5,
      dropBreakerConfirmations: 2,
    },
  ]
  mockDbState.inventoryRevision = 11
  mockDbState.executedQueries = []
  mockDbState.syncUpserts = []
  mockDbState.packageInserts = []
  mockDbState.packageUpdates = []
  mockDbState.departureInserts = []
  mockDbState.ticketInserts = []
  mockDbState.ticketUpdates = []
  mockDbState.agencySettingsUpdates = 0
  mockDbState.runInserts = []
  vi.mocked(getAuthenticatedAdminOrNull).mockResolvedValue(null)
  vi.mocked(enforceRateLimit).mockResolvedValue({
    allowed: true,
    remaining: 59,
    retryAfterSec: 0,
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("Spec 0063 (AC-3): maxDuration=60, Per-Row Quarantine, Advisory Locks, Ticket Closure & Telemetry Routes", () => {
  // covers: AC-3
  it("exports maxDuration = 60 across all four vendor-sync route handlers", () => {
    expect(vendorSyncRoute.maxDuration).toBe(60)
    expect(vendorSyncConfigRoute.maxDuration).toBe(60)
    expect(vendorSyncPublishRoute.maxDuration).toBe(60)
    expect(vendorSyncRunsRoute.maxDuration).toBe(60)
  })

  // covers: AC-3
  it("evaluates expired, inverted, duration-mismatch (>2d vs <=2d), and QA placeholder hotel quarantine rules", () => {
    const todayPkt = "2026-12-21"

    // Expired package & ticket
    expect(
      evaluatePackageQuarantineReason(
        { outboundFlight: { departureDate: "2026-12-20" } },
        todayPkt
      )
    ).toMatch(/Expired departureDate/i)
    expect(
      evaluateTicketQuarantineReason({ outboundDate: "2026-12-20" }, todayPkt)
    ).toMatch(/Expired ticket outboundDate/i)

    // Inverted return dates
    expect(
      evaluatePackageQuarantineReason(
        {
          outboundFlight: { departureDate: "2027-02-15" },
          returnFlight: { departureDate: "2027-02-10" },
        },
        todayPkt
      )
    ).toMatch(/Inverted returnDate/i)
    expect(
      evaluateTicketQuarantineReason(
        { outboundDate: "2027-02-15", returnDate: "2027-02-10" },
        todayPkt
      )
    ).toMatch(/Inverted ticket returnDate/i)

    // Duration mismatch: >2 days quarantined, <=2 days (e.g. 20N/21D) passes
    expect(
      evaluatePackageQuarantineReason(
        {
          outboundFlight: { departureDate: "2027-02-01" },
          returnFlight: { departureDate: "2027-02-20" },
          makkahNights: 7,
          madinahNights: 6,
        },
        todayPkt
      )
    ).toMatch(/Duration mismatch/i)
    expect(
      evaluatePackageQuarantineReason(
        {
          outboundFlight: { departureDate: "2027-02-01" },
          returnFlight: { departureDate: "2027-02-22" },
          durationNights: 20,
        },
        todayPkt
      )
    ).toBeNull()

    // QA placeholder hotel names in primary and multiHotelOptions vs real name
    expect(
      evaluatePackageQuarantineReason(
        { makkahHotel: { name: "ABC Hotel" } },
        todayPkt
      )
    ).toMatch(/QA placeholder/i)
    expect(
      evaluatePackageQuarantineReason(
        { madinahHotel: { name: "XYZ Tower" } },
        todayPkt
      )
    ).toMatch(/QA placeholder/i)
    expect(
      evaluatePackageQuarantineReason(
        {
          makkahHotel: { name: "Al Kiswah Towers" },
          multiHotelOptions: [{ makkahHotelName: "Makkah Testing Hotel" }],
        },
        todayPkt
      )
    ).toMatch(/QA placeholder/i)
    expect(
      evaluatePackageQuarantineReason(
        {
          outboundFlight: { departureDate: "2027-02-01" },
          returnFlight: { departureDate: "2027-02-14" },
          makkahNights: 7,
          madinahNights: 6,
          makkahHotel: { name: "Al Kiswah Towers" },
          madinahHotel: { name: "Anwar Al Madinah Movenpick" },
        },
        todayPkt
      )
    ).toBeNull()

    // Redaction & length bounding
    const redacted = sanitizeQuarantineReason(
      `Upstream failed with Bearer super_secret_token_xyz Basic basic_pw_123 token=tok_abc access_token=acc_def refresh_token=ref_ghi password=pw_jkl secret=sec_mno api_key=ak_pqr apikey=ak_stu authorization=auth_vwx cookie=ck_yz x-saer-token: xs_999 ${"a".repeat(400)}`
    )
    expect(redacted).not.toContain("super_secret_token_xyz")
    expect(redacted).not.toContain("basic_pw_123")
    expect(redacted).not.toContain("tok_abc")
    expect(redacted).not.toContain("acc_def")
    expect(redacted).not.toContain("ref_ghi")
    expect(redacted).not.toContain("pw_jkl")
    expect(redacted).not.toContain("sec_mno")
    expect(redacted).not.toContain("ak_pqr")
    expect(redacted).not.toContain("ak_stu")
    expect(redacted).not.toContain("auth_vwx")
    expect(redacted).not.toContain("ck_yz")
    expect(redacted).not.toContain("xs_999")
    expect(redacted).toContain("Bearer [REDACTED]")
    expect(redacted).toContain("Basic [REDACTED]")
    expect(redacted.length).toBeLessThanOrEqual(300)
  })

  // covers: AC-3
  it("isolates 1 invalid-Zod row + 1 expired row while staging/publishing 2 valid sibling rows via POST /api/admin/vendor-sync", async () => {
    const req = new Request("http://localhost:3000/api/admin/vendor-sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
      },
      body: JSON.stringify({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-21T08:00:00.000Z",
        packages: [
          makeValidPackage({
            vendorExternalRef: "saer:good-pkg-1",
            flightGroupKey: "SV-739-LHE-2027-02-10",
          }),
          {
            vendorExternalRef: "saer:bad-zod-pkg",
            title: "Broken Bearer secret_tok_leaked_12345",
            durationDays: -5,
          },
          makeValidPackage({
            vendorExternalRef: "saer:expired-pkg",
            outboundFlight: {
              flightNumber: "SV-739",
              departureDate: "2020-01-01",
              departureTime: "04:00",
              arrivalTime: "08:00",
              baggage: "30 kg",
              mealIncluded: true,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "SV-738",
              departureDate: "2020-01-14",
              departureTime: "14:00",
              arrivalTime: "21:00",
              baggage: "30 kg",
            },
          }),
        ],
        tickets: [makeValidTicket({ vendorExternalRef: "saer:good-tkt-1" })],
      }),
    })

    const res = await vendorSyncRoute.POST(req)
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      success: boolean
      autoPublishedPackages: number
      autoPublishedTickets: number
      quarantinedCount: number
      quarantinedSamples?: Array<{ ref: string; reason: string }>
    }

    expect(body.success).toBe(true)
    expect(body.autoPublishedPackages).toBe(1)
    expect(body.autoPublishedTickets).toBe(1)
    expect(body.quarantinedCount).toBe(2)

    const quarantinedRows = mockDbState.syncUpserts.filter(
      (r) => r.status === "quarantined"
    )
    expect(quarantinedRows).toHaveLength(2)
    for (const row of quarantinedRows) {
      const payload = row.payloadJson as { quarantineReason?: string }
      expect(typeof payload.quarantineReason).toBe("string")
      expect(payload.quarantineReason!.length).toBeLessThanOrEqual(300)
      expect(payload.quarantineReason).not.toContain("secret_tok_leaked_12345")
    }
    expect(mockDbState.packageInserts).toHaveLength(1)
    expect(mockDbState.ticketInserts).toHaveLength(1)
  })

  // covers: AC-3
  it("acquires per-supplier pg_advisory_xact_lock and skips quarantined rows in autoPublishStagedSyncItemsTx", async () => {
    mockDbState.syncItems = [
      {
        id: "22222222-2222-4222-8222-000000000001",
        supplierId: "11111111-1111-4111-8111-000000000001",
        itemKind: "umrah_package",
        vendorExternalRef: "saer:quarantined-pkg",
        flightGroupKey: "SV-739-LHE-2027-02-10",
        upstreamSource: null,
        status: "quarantined",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: makeValidPackage({
          vendorExternalRef: "saer:quarantined-pkg",
        }),
      },
    ]

    const summary = await autoPublishStagedSyncItemsTx(createMockDbOrTx(), {
      supplierId: "11111111-1111-4111-8111-000000000001",
      normalizeExistingPrefixes: false,
    })

    const lockQueries = mockDbState.executedQueries.filter((q) =>
      q.sql.includes("pg_advisory_xact_lock(hashtext(")
    )
    expect(lockQueries.map((q) => q.params)).toEqual([
      ["alramlah:vendor-sync:hotels"],
      ["alramlah:vendor-sync:saer"],
    ])
    expect(summary.publishedPackages).toBe(0)
    expect(mockDbState.packageInserts).toHaveLength(0)
  })

  // covers: AC-3
  it("quarantines corrupt updates over already-published items while preserving publishedPackageId and scrubbing nested secrets", async () => {
    mockDbState.syncItems = [
      {
        id: "22222222-2222-4222-8222-000000000099",
        supplierId: "11111111-1111-4111-8111-000000000001",
        itemKind: "umrah_package",
        vendorExternalRef: "saer:published-pkg-1",
        flightGroupKey: "SV-739-LHE-2027-02-10",
        upstreamSource: null,
        status: "published",
        publishedOptionId: "pkg-live-1",
        publishedFlightGroupId: "dep-live-1",
        publishedTicketId: null,
        payloadJson: makeValidPackage({
          vendorExternalRef: "saer:published-pkg-1",
        }),
      },
    ]
    mockDbState.groupPackages = [
      {
        id: "pkg-live-1",
        supplierId: "11111111-1111-4111-8111-000000000001",
        vendorExternalRef: "saer:published-pkg-1",
        slug: "live-published-pkg",
        title: "14 Days Live Package",
        quadPricePkr: 280_000,
        isActive: true,
      },
    ]

    const summary = await ingestVendorSyncPayloadTx(
      createMockDbOrTx(),
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-21T08:00:00.000Z",
        packages: [
          {
            vendorExternalRef: "saer:published-pkg-1",
            title:
              "Broken upstream token=inline_tok_leaked password=inline_pw_leaked x-saer-token: saer_hdr_leaked",
            durationDays: -2,
            access_token: "acc_tok_leaked",
            refresh_token: "ref_tok_leaked",
            "x-custom-token": "custom_hdr_leaked",
          } as unknown as AlRamlahVendorSyncPackageV2,
        ],
        tickets: [],
      },
      { autoPublish: true, validateItemsWithZod: true }
    )

    expect(summary.quarantinedCount).toBe(1)
    expect(mockDbState.packageInserts).toHaveLength(0)
    expect(mockDbState.packageUpdates).toHaveLength(0)

    const quarantinedRow = mockDbState.syncUpserts.find(
      (r) => r.vendorExternalRef === "saer:published-pkg-1"
    )
    expect(quarantinedRow).toBeDefined()
    expect(quarantinedRow?.status).toBe("quarantined")
    expect(quarantinedRow?.publishedOptionId).toBe("pkg-live-1")
    expect(quarantinedRow?.publishedFlightGroupId).toBe("dep-live-1")

    const payloadJson = quarantinedRow?.payloadJson as Record<string, unknown>
    expect(payloadJson.access_token).toBe("[REDACTED]")
    expect(payloadJson.refresh_token).toBe("[REDACTED]")
    expect(payloadJson["x-custom-token"]).toBe("[REDACTED]")
    const serialized = JSON.stringify(payloadJson)
    expect(serialized).not.toContain("inline_tok_leaked")
    expect(serialized).not.toContain("inline_pw_leaked")
    expect(serialized).not.toContain("saer_hdr_leaked")
    expect(serialized).not.toContain("acc_tok_leaked")
    expect(serialized).not.toContain("ref_tok_leaked")
    expect(serialized).not.toContain("custom_hdr_leaked")
  })

  // covers: AC-3
  it("sets status=closed AND isActive=false and bumps inventory_revision when reconciliation closes group_tickets", async () => {
    mockDbState.groupTickets = [
      {
        id: "gt-missing-1",
        supplierId: "11111111-1111-4111-8111-000000000001",
        vendorExternalRef: "saer:vanished-tkt",
        slug: "lahore-to-jeddah-vanished",
        ticketCode: "ART-TK-9999",
        bookedSeats: 0,
        totalSeats: 10,
        vendorReportedSeats: 10,
        status: "open",
        isActive: true,
      },
    ]

    const summary = await ingestVendorSyncPayloadTx(
      createMockDbOrTx(),
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-21T08:00:00.000Z",
        packages: [],
        tickets: [],
        reconciliation: {
          activeTicketRefs: [],
          scopeComplete: true,
          reconcileTickets: true,
          explicitEmptyTicketScope: true,
        },
      },
      { autoPublish: true }
    )

    expect(summary.closedMissingTickets).toBe(1)
    // Spec 0068 AC-4: bulk UPDATE group_tickets via VALUES executes via tx.execute when supported
    const bulkTicketClose = mockDbState.executedQueries.find((q) =>
      q.sql.includes("UPDATE group_tickets AS gt")
    )
    expect(bulkTicketClose).toBeDefined()
    expect(bulkTicketClose?.params).toEqual(
      expect.arrayContaining(["gt-missing-1", "closed", "vendor_missing", false])
    )
    expect(mockDbState.agencySettingsUpdates).toBe(1)
  })

  // covers: AC-3
  it("protects POST /api/admin/vendor-sync/publish-staged (401/403/413/404/200)", async () => {
    // 401 unauthenticated
    const unauthRes = await vendorSyncPublishRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    )
    expect(unauthRes.status).toBe(401)

    // 403 staff session
    vi.mocked(getAuthenticatedAdminOrNull).mockResolvedValueOnce({
      user: {
        id: "staff-1",
        role: "staff",
        email: "staff@alramlahtravels.com",
        name: "Staff",
      },
      session: { id: "sess-staff" },
    } as Awaited<ReturnType<typeof getAuthenticatedAdminOrNull>>)
    const staffRes = await vendorSyncPublishRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    )
    expect(staffRes.status).toBe(403)

    // 413 oversized content-length pre-check
    const tooLargeRes = await vendorSyncPublishRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "content-length": String(65 * 1024),
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: "{}",
      })
    )
    expect(tooLargeRes.status).toBe(413)

    // 404 unknown explicit supplierId UUID
    const missingSupplierRes = await vendorSyncPublishRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({
          supplierId: "99999999-9999-4999-8999-999999999999",
        }),
      })
    )
    expect(missingSupplierRes.status).toBe(404)
    expect(await missingSupplierRes.json()).toEqual({
      success: false,
      error: "Supplier not found.",
    })

    // 200 happy path with existing supplierId
    const okRes = await vendorSyncPublishRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/publish-staged", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({
          supplierId: "11111111-1111-4111-8111-000000000001",
          normalizeExistingPrefixes: false,
        }),
      })
    )
    expect(okRes.status).toBe(200)
    const okBody = (await okRes.json()) as {
      success: boolean
      published: number
      summary: { publishedPackages: number; publishedTickets: number }
    }
    expect(okBody.success).toBe(true)
    expect(okBody.published).toBe(0)
    expect(okBody.summary).toMatchObject({
      publishedPackages: 0,
      publishedTickets: 0,
    })
  })

  // covers: AC-3
  it("protects POST /api/admin/vendor-sync/runs (401/403/413/429/422/200 + PKT offset + secret scrub) and enriches GET /api/admin/vendor-sync/config", async () => {
    // 401 unauthenticated
    const unauthRes = await vendorSyncRunsRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    )
    expect(unauthRes.status).toBe(401)

    // 403 staff session
    vi.mocked(getAuthenticatedAdminOrNull).mockResolvedValueOnce({
      user: {
        id: "staff-1",
        role: "staff",
        email: "staff@alramlahtravels.com",
        name: "Staff",
      },
      session: { id: "sess-staff" },
    } as Awaited<ReturnType<typeof getAuthenticatedAdminOrNull>>)
    const staffRes = await vendorSyncRunsRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
    )
    expect(staffRes.status).toBe(403)

    // 413 oversized content-length (>128KB)
    const tooLargeRes = await vendorSyncRunsRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/runs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "content-length": String(129 * 1024),
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: "{}",
      })
    )
    expect(tooLargeRes.status).toBe(413)

    // 422 invalid payload
    const invalidRes = await vendorSyncRunsRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/runs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({ runId: "", vendor: "unknown_vendor" }),
      })
    )
    expect(invalidRes.status).toBe(422)

    // 429 rate limit exceeded
    vi.mocked(enforceRateLimit).mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterSec: 42,
    })
    const rlRes = await vendorSyncRunsRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/runs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({
          runId: "run-rl-test",
          vendor: "saer",
          triggerKind: "scheduled",
          phase: "phase1_fast",
          status: "succeeded",
        }),
      })
    )
    expect(rlRes.status).toBe(429)
    expect(rlRes.headers.get("Retry-After")).toBe("42")

    // 200 valid payload with +05:00 PKT offset timestamps and scrubbed errorSummary
    const okRes = await vendorSyncRunsRoute.POST(
      new Request("http://localhost:3000/api/admin/vendor-sync/runs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
        body: JSON.stringify({
          runId: "run-0063-test",
          vendor: "saer",
          triggerKind: "scheduled",
          phase: "phase1_fast",
          status: "cooldown",
          startedAtIso: "2026-12-21T14:00:00+05:00",
          finishedAtIso: "2026-12-21T14:02:00+05:00",
          cooldownUntilIso: "2026-12-21T15:02:00+05:00",
          itemsFetched: 25,
          itemsChanged: 2,
          itemsPublished: 2,
          itemsStaged: 0,
          itemsQuarantined: 0,
          itemsClosed: 0,
          errorSummary:
            "Upstream 429 Bearer bearer_tok_123 Basic basic_pw_456 token=inline_tok_789 access_token=acc_111 refresh_token=ref_222 password=pw_333 api_key=ak_444 apikey=ak_555 cookie=ck_666 x-saer-token: saer_tok_777",
        }),
      })
    )
    expect(okRes.status).toBe(200)
    const okJson = (await okRes.json()) as { success: boolean; id: string }
    expect(okJson).toEqual({
      success: true,
      id: mockDbState.nextRunId,
    })
    expect(mockDbState.runInserts).toHaveLength(1)
    const savedError = String(mockDbState.runInserts[0]?.errorSummary ?? "")
    expect(savedError).toContain("Bearer [REDACTED]")
    expect(savedError).toContain("Basic [REDACTED]")
    for (const leaked of [
      "bearer_tok_123",
      "basic_pw_456",
      "inline_tok_789",
      "acc_111",
      "ref_222",
      "pw_333",
      "ak_444",
      "ak_555",
      "ck_666",
      "saer_tok_777",
    ]) {
      expect(savedError).not.toContain(leaked)
    }

    // GET /api/admin/vendor-sync/config includes serverPktNowIso, inventoryRevision, and syncSettings
    const cfgRes = await vendorSyncConfigRoute.GET(
      new Request("http://localhost:3000/api/admin/vendor-sync/config", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${TEST_SYNC_TOKEN}`,
        },
      })
    )
    expect(cfgRes.status).toBe(200)
    const cfgJson = (await cfgRes.json()) as {
      success: boolean
      serverPktNowIso: string
      inventoryRevision: number
      syncSettings: { globalEnabled: boolean; cadenceMinutes: number }
    }
    expect(cfgJson.success).toBe(true)
    expect(cfgJson.serverPktNowIso).toMatch(/\+05:00$/)
    expect(cfgJson.inventoryRevision).toBe(11)
    expect(cfgJson.syncSettings).toMatchObject({
      globalEnabled: false,
      cadenceMinutes: 45,
    })
  })
})
