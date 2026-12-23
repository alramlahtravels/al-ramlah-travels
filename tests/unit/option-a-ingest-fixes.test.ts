import "../setup/hermetic-env"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as schema from "../../db/schema"
import type { TransactionClient } from "../../db"
import { ingestVendorSyncPayloadTx } from "../../lib/domain/vendor-sync"
import type { AlRamlahVendorSyncPayloadV2 } from "../../lib/validations/vendor-sync"

const mockBumpRevision = vi.hoisted(() => vi.fn(async () => 2))

vi.mock("@/lib/domain/inventory-revision", () => ({
  getCurrentInventoryRevision: vi.fn(async () => 1),
  bumpInventoryRevisionTx: mockBumpRevision,
}))

const pgDialect = new PgDialect()

function extractWhereParams(expr: unknown): unknown[] {
  if (!expr) return []
  try {
    return pgDialect.sqlToQuery(expr as SQL).params
  } catch {
    return []
  }
}

interface MockSyncRow {
  id: string
  itemKind: "umrah_package" | "group_ticket"
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  status:
    | "staged"
    | "published"
    | "dismissed"
    | "removed_upstream"
    | "quarantined"
  publishedPackageId: string | null
  publishedDepartureId: string | null
  publishedTicketId: string | null
  payloadJson: Record<string, unknown> | null
}

function makeSupplierRow(
  overrides: Partial<typeof schema.suppliers.$inferSelect> & {
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: (typeof schema.suppliers.$inferSelect)["vendorAdapter"]
  }
): typeof schema.suppliers.$inferSelect {
  const now = new Date("2026-12-23T06:00:00.000Z")
  return {
    supplierTier: "direct",
    priorityRank: 20,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    cwbMarkupValue: null,
    infantMarkupMode: null,
    infantMarkupValue: null,
    commissionDeductionPkr: 0,
    autoUpdatePublishedOnSync: true,
    autoPublishNewItems: true,
    autoPublishPackages: true,
    autoPublishTickets: true,
    contactPerson: null,
    whatsappNumber: null,
    phone: null,
    notes: null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function buildMockTx(params: {
  supplier: typeof schema.suppliers.$inferSelect
  syncItems?: MockSyncRow[]
  groupPackages?: Array<Record<string, unknown>>
  groupDepartures?: Array<Record<string, unknown>>
  groupTickets?: Array<Record<string, unknown>>
}) {
  const syncItems = params.syncItems ?? []
  const groupPackages = params.groupPackages ?? []
  const groupDepartures = params.groupDepartures ?? []
  const groupTickets = params.groupTickets ?? []

  const syncUpserts: Array<Record<string, unknown>> = []
  const syncStatusUpdates: Array<{
    patch: Record<string, unknown>
    whereParams: unknown[]
  }> = []
  const packageUpdates: Array<{
    patch: Record<string, unknown>
    whereParams: unknown[]
  }> = []
  const departureUpdates: Array<{
    patch: Record<string, unknown>
    whereParams: unknown[]
  }> = []
  const ticketUpdates: Array<{
    patch: Record<string, unknown>
    whereParams: unknown[]
  }> = []
  const insertedPackages: Array<Record<string, unknown>> = []
  const executedSql: string[] = []

  const makeSelectChain = (rows: unknown[]) => {
    let filtered = rows
    const chain = {
      where: (expr: unknown) => {
        // Respect inArray(vendorSyncItems.id, ids) when hydrating payloadJson
        const p = extractWhereParams(expr)
        if (
          rows === syncItems &&
          p.length > 0 &&
          p.every((v) => typeof v === "string" && v.startsWith("vsi-"))
        ) {
          const idSet = new Set(p as string[])
          filtered = syncItems.filter((r) => idSet.has(r.id))
        }
        return chain
      },
      orderBy: () => chain,
      limit: async (n: number) => filtered.slice(0, n),
      then: (resolve: (val: unknown[]) => void) => resolve(filtered),
    }
    return chain
  }

  const tx = {
    execute: async (query: unknown) => {
      if (query) {
        try {
          executedSql.push(pgDialect.sqlToQuery(query as SQL).sql)
        } catch {
          executedSql.push(String(query))
        }
      }
      return { rows: [] }
    },
    select: () => ({
      from: (table: unknown) => {
        if (table === schema.suppliers) {
          return makeSelectChain([params.supplier])
        }
        if (table === schema.vendorSyncItems) {
          return makeSelectChain(syncItems)
        }
        if (table === schema.groupPackages) {
          return makeSelectChain(groupPackages)
        }
        if (table === schema.groupDepartures) {
          return makeSelectChain(groupDepartures)
        }
        if (table === schema.groupTickets) {
          return makeSelectChain(groupTickets)
        }
        if (table === schema.departureCities) {
          return makeSelectChain([
            {
              id: "city-lhe-1",
              cityName: "Lahore",
              airportCode: "LHE",
              airportName: "Allama Iqbal International Airport",
              isActive: true,
              sortOrder: 1,
            },
          ])
        }
        if (table === schema.airlines) {
          return makeSelectChain([
            {
              id: "air-sv-1",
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
        return makeSelectChain([])
      },
    }),
    insert: (table: unknown) => ({
      values: (vals: unknown) => {
        const rows = (
          Array.isArray(vals) ? vals : [vals]
        ) as Array<Record<string, unknown>>
        if (table === schema.vendorSyncItems) {
          syncUpserts.push(...rows)
        } else if (table === schema.groupPackages) {
          insertedPackages.push(...rows)
        }
        return {
          onConflictDoNothing: async () => [],
          onConflictDoUpdate: async () => [],
          returning: async () =>
            table === schema.suppliers ? [params.supplier] : rows,
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }
      },
    }),
    update: (table: unknown) => ({
      set: (patch: Record<string, unknown>) => ({
        where: (expr: unknown) => {
          const whereParams = extractWhereParams(expr)
          if (table === schema.vendorSyncItems) {
            syncStatusUpdates.push({ patch, whereParams })
          } else if (table === schema.groupPackages) {
            packageUpdates.push({ patch, whereParams })
          } else if (table === schema.groupDepartures) {
            departureUpdates.push({ patch, whereParams })
          } else if (table === schema.groupTickets) {
            ticketUpdates.push({ patch, whereParams })
          }
          return {
            returning: async () => [],
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
    }),
  }

  return {
    tx: tx as unknown as TransactionClient,
    syncUpserts,
    syncStatusUpdates,
    packageUpdates,
    departureUpdates,
    ticketUpdates,
    insertedPackages,
    executedSql,
  }
}

describe("Option A Ingest & Reconciliation Fixes (Audit #315 MAJOR-1 & MAJOR-3)", () => {
  beforeEach(() => {
    mockBumpRevision.mockClear()
  })

  it("reconciles missing staged SkyPass packages as removed_upstream when effectiveAutoPublishPackages === false without touching live tables", async () => {
    const skypassSupplier = makeSupplierRow({
      id: "sup-skypass-1",
      name: "SkyPass Travels",
      slug: "skypass",
      codePrefix: "SKY",
      vendorAdapter: "skypass_mcp",
      autoPublishPackages: false,
      autoPublishTickets: true,
    })

    const mock = buildMockTx({
      supplier: skypassSupplier,
      syncItems: [
        {
          id: "vsi-sky-keep",
          itemKind: "umrah_package",
          vendorExternalRef: "skypass:pkg:keep",
          flightGroupKey: "SV-739-KEEP",
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: { packageMode: "with_flight" },
        },
        {
          id: "vsi-sky-stale",
          itemKind: "umrah_package",
          vendorExternalRef: "skypass:pkg:stale",
          flightGroupKey: "SV-741-STALE",
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: { packageMode: "with_flight" },
        },
        {
          id: "vsi-sky-dismissed",
          itemKind: "umrah_package",
          vendorExternalRef: "skypass:pkg:dismissed",
          flightGroupKey: "SV-743-DISM",
          upstreamSource: null,
          status: "dismissed",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: { packageMode: "with_flight" },
        },
      ],
      groupPackages: [
        {
          id: "gp-sky-manual-1",
          supplierId: skypassSupplier.id,
          vendorExternalRef: "skypass:pkg:manual-live",
          slug: "skypass-manual-live",
          packageMode: "with_flight",
          isCuratedInStudio: false,
          isActive: true,
          multiHotelOptions: [],
        },
      ],
      groupDepartures: [
        {
          id: "dep-sky-manual-1",
          packageId: "gp-sky-manual-1",
          batchCode: "ART-UF-SKY1",
          vendorExternalRef: "skypass:pkg:manual-live",
          bookedSeats: 0,
          totalSeats: 12,
          vendorReportedSeats: 12,
          status: "open",
        },
      ],
    })

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "skypass",
      exportedAtIso: "2026-12-23T09:00:00Z",
      packages: [],
      tickets: [],
      reconciliation: {
        activePackageRefs: ["skypass:pkg:keep"],
        reconcileWithFlight: true,
        reconcileLandOnly: true,
      },
    }

    const summary = await ingestVendorSyncPayloadTx(mock.tx, payload, {
      todayPktIso: "2026-12-23",
    })

    expect(summary.autoPublishPackages).toBe(false)
    expect(summary.autoPublishTickets).toBe(true)
    expect(summary.closedMissingPackages).toBe(1)
    expect(summary.closedMissingDepartures).toBe(0)

    // Missing staged row marked removed_upstream; active & dismissed rows untouched
    expect(mock.syncStatusUpdates).toHaveLength(1)
    expect(mock.syncStatusUpdates[0]?.patch).toMatchObject({
      status: "removed_upstream",
    })
    expect(mock.syncStatusUpdates[0]?.whereParams).toEqual(["vsi-sky-stale"])

    // Live group_packages and group_departures MUST NOT be mutated when autoPublishPackages === false
    expect(mock.packageUpdates).toHaveLength(0)
    expect(mock.departureUpdates).toHaveLength(0)
    expect(
      mock.executedSql.some((s) => /UPDATE\s+group_departures/i.test(s))
    ).toBe(false)
    // Live inventory did not change -> revision bump not triggered
    expect(mockBumpRevision).not.toHaveBeenCalled()
  })

  it("preserves the 0-item mass-wipe guard and land_only isolation during staged package reconciliation", async () => {
    const skypassSupplier = makeSupplierRow({
      id: "sup-skypass-2",
      name: "SkyPass Travels",
      slug: "skypass",
      codePrefix: "SKY",
      vendorAdapter: "skypass_mcp",
      autoPublishPackages: false,
      autoPublishTickets: true,
    })

    const syncItems: MockSyncRow[] = [
      {
        id: "vsi-sky-wf-missing",
        itemKind: "umrah_package",
        vendorExternalRef: "skypass:pkg:wf-missing",
        flightGroupKey: "SV-739-WF",
        upstreamSource: null,
        status: "staged",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: { packageMode: "with_flight" },
      },
      {
        id: "vsi-sky-land-staged",
        itemKind: "umrah_package",
        vendorExternalRef: "skypass:pkg:land-1",
        flightGroupKey: "LAND-SKY-1",
        upstreamSource: null,
        status: "staged",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: { packageMode: "land_only" },
      },
    ]

    // 1. Empty activePackageRefs WITHOUT explicitEmptyPackageScope must wipe NOTHING
    const emptyGuardMock = buildMockTx({ supplier: skypassSupplier, syncItems })
    const emptyGuardSummary = await ingestVendorSyncPayloadTx(
      emptyGuardMock.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "skypass",
        exportedAtIso: "2026-12-23T09:10:00Z",
        packages: [],
        tickets: [],
        reconciliation: {
          activePackageRefs: [],
        },
      },
      { todayPktIso: "2026-12-23" }
    )
    expect(emptyGuardSummary.closedMissingPackages).toBe(0)
    expect(emptyGuardMock.syncStatusUpdates).toHaveLength(0)

    // 2. with_flight-only reconciliation must NOT wipe staged land_only sync items
    const modeMock = buildMockTx({ supplier: skypassSupplier, syncItems })
    const modeSummary = await ingestVendorSyncPayloadTx(
      modeMock.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "skypass",
        exportedAtIso: "2026-12-23T09:15:00Z",
        packages: [],
        tickets: [],
        reconciliation: {
          activePackageRefs: ["skypass:pkg:other-active"],
          reconcileWithFlight: true,
          reconcileLandOnly: false,
        },
      },
      { todayPktIso: "2026-12-23" }
    )
    expect(modeSummary.closedMissingPackages).toBe(1)
    expect(modeMock.syncStatusUpdates).toHaveLength(1)
    expect(modeMock.syncStatusUpdates[0]?.whereParams).toEqual([
      "vsi-sky-wf-missing",
    ])

    // 3. explicitEmptyPackageScope: true marks all staged packages removed_upstream
    const explicitEmptyMock = buildMockTx({
      supplier: skypassSupplier,
      syncItems,
    })
    const explicitEmptySummary = await ingestVendorSyncPayloadTx(
      explicitEmptyMock.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "skypass",
        exportedAtIso: "2026-12-23T09:20:00Z",
        packages: [],
        tickets: [],
        reconciliation: {
          activePackageRefs: [],
          explicitEmptyPackageScope: true,
          reconcileWithFlight: true,
          reconcileLandOnly: true,
        },
      },
      { todayPktIso: "2026-12-23" }
    )
    expect(explicitEmptySummary.closedMissingPackages).toBe(2)
    expect(explicitEmptyMock.syncStatusUpdates).toHaveLength(1)
    expect(explicitEmptyMock.syncStatusUpdates[0]?.whereParams).toEqual([
      "vsi-sky-wf-missing",
      "vsi-sky-land-staged",
    ])
  })

  it("does not double-count closedMissingPackages when autoPublishPackages === true closes a live package and its linked sync item", async () => {
    const kptSupplier = makeSupplierRow({
      id: "sup-kpt-rec-1",
      name: "KPT Travels",
      slug: "kpttravels",
      codePrefix: "KPT",
      vendorAdapter: "kpt_mcp",
      autoPublishPackages: true,
      autoPublishTickets: true,
    })

    const mock = buildMockTx({
      supplier: kptSupplier,
      syncItems: [
        {
          id: "vsi-kpt-live-gone",
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:pkg:live-gone",
          flightGroupKey: "PK-741-GONE",
          upstreamSource: null,
          status: "published",
          publishedPackageId: "gp-kpt-live-gone",
          publishedDepartureId: "dep-kpt-live-gone",
          publishedTicketId: null,
          payloadJson: { packageMode: "with_flight" },
        },
        {
          id: "vsi-kpt-staged-gone",
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:pkg:staged-gone",
          flightGroupKey: "PK-742-STAGED",
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: { packageMode: "with_flight" },
        },
      ],
      groupPackages: [
        {
          id: "gp-kpt-live-gone",
          supplierId: kptSupplier.id,
          vendorExternalRef: "kpt:pkg:live-gone",
          slug: "kpt-live-gone",
          packageMode: "with_flight",
          isCuratedInStudio: false,
          isActive: true,
          multiHotelOptions: [],
        },
      ],
      groupDepartures: [
        {
          id: "dep-kpt-live-gone",
          packageId: "gp-kpt-live-gone",
          batchCode: "ART-UF-KPT1",
          vendorExternalRef: "kpt:pkg:live-gone",
          bookedSeats: 0,
          totalSeats: 10,
          vendorReportedSeats: 10,
          status: "open",
        },
      ],
    })

    const summary = await ingestVendorSyncPayloadTx(
      mock.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "kpttravels",
        exportedAtIso: "2026-12-23T09:25:00Z",
        packages: [],
        tickets: [],
        reconciliation: {
          activePackageRefs: ["kpt:pkg:other-live"],
        },
      },
      { todayPktIso: "2026-12-23" }
    )

    // 1 live package closed (not double-counted with its linked sync item) + 1 unlinked staged sync item removed = 2
    expect(summary.closedMissingPackages).toBe(2)
    expect(summary.closedMissingDepartures).toBe(1)
    expect(mock.packageUpdates).toHaveLength(1)
    expect(mock.syncStatusUpdates).toHaveLength(1)
    expect(mock.syncStatusUpdates[0]?.whereParams).toEqual([
      "vsi-kpt-live-gone",
      "vsi-kpt-staged-gone",
    ])
    expect(mockBumpRevision).toHaveBeenCalledTimes(1)
  })

  it("persists MCP-emitted payload.quarantinedItems[] into vendor_sync_items (status='quarantined') cleanly, redacting secrets and avoiding removed_upstream overwrite", async () => {
    const kptSupplier = makeSupplierRow({
      id: "sup-kpt-q-1",
      name: "KPT Travels",
      slug: "kpttravels",
      codePrefix: "KPT",
      vendorAdapter: "kpt_mcp",
      autoPublishPackages: true,
      autoPublishTickets: true,
    })

    const mock = buildMockTx({
      supplier: kptSupplier,
      syncItems: [
        {
          id: "vsi-kpt-dismissed-q",
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:pkg:dismissed-bad",
          flightGroupKey: null,
          upstreamSource: null,
          status: "dismissed",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: null,
        },
      ],
    })

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "kpttravels",
      exportedAtIso: "2026-12-23T10:00:00Z",
      quarantinedItems: [
        {
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:pkg:953",
          reason:
            "Broken tariff date with Bearer super-secret-jwt-token and api_key=leak123",
        },
        {
          itemKind: "group_ticket",
          vendorExternalRef: "kpt:tkt:AG-915",
          reason: "Missing return segment on round-trip ticket",
        },
        {
          itemKind: "catalog_rate",
          vendorExternalRef: "kpt:rate:904",
          reason: "Negative SAR nightly rate rejected",
        },
        // Duplicate entry must be deduplicated cleanly
        {
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:pkg:953",
          reason: "Duplicate reason ignored",
        },
        // Previously dismissed ref must NOT overwrite dismissed status
        {
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:pkg:dismissed-bad",
          reason: "Already dismissed by admin",
        },
      ],
      packages: [],
      tickets: [],
      reconciliation: {
        activePackageRefs: ["kpt:pkg:healthy-1"],
        activeTicketRefs: ["kpt:tkt:healthy-1"],
      },
    }

    const summary = await ingestVendorSyncPayloadTx(mock.tx, payload, {
      todayPktIso: "2026-12-23",
    })

    // 4 unique quarantined refs reported (duplicate kpt:pkg:953 collapsed)
    expect(summary.quarantinedCount).toBe(4)
    expect(summary.quarantinedRefs).toEqual([
      "kpt:pkg:953",
      "kpt:tkt:AG-915",
      "kpt:rate:904",
      "kpt:pkg:dismissed-bad",
    ])
    expect(summary.quarantinedSamples?.length).toBe(4)

    // 3 non-dismissed rows upserted into vendor_sync_items with status = "quarantined"
    expect(mock.syncUpserts).toHaveLength(3)

    const pkgRow = mock.syncUpserts.find(
      (r) => r.vendorExternalRef === "kpt:pkg:953"
    )
    expect(pkgRow).toMatchObject({
      supplierId: kptSupplier.id,
      itemKind: "umrah_package",
      status: "quarantined",
      publishedPackageId: null,
      publishedDepartureId: null,
      publishedTicketId: null,
    })
    const pkgPayload = pkgRow?.payloadJson as Record<string, unknown>
    expect(pkgPayload.source).toBe("vendor_mcp")
    expect(pkgPayload.mcpItemKind).toBe("umrah_package")
    expect(String(pkgPayload.quarantineReason)).toContain("Bearer [REDACTED]")
    expect(String(pkgPayload.quarantineReason)).toContain("api_key=[REDACTED]")
    expect(String(pkgPayload.quarantineReason)).not.toContain(
      "super-secret-jwt-token"
    )
    expect(String(pkgPayload.quarantineReason)).not.toContain("leak123")
    expect(pkgPayload.trueNetPkr).toBeUndefined()

    const tktRow = mock.syncUpserts.find(
      (r) => r.vendorExternalRef === "kpt:tkt:AG-915"
    )
    expect(tktRow).toMatchObject({
      supplierId: kptSupplier.id,
      itemKind: "group_ticket",
      status: "quarantined",
    })
    expect(
      (tktRow?.payloadJson as Record<string, unknown>).quarantineReason
    ).toBe("Missing return segment on round-trip ticket")

    // catalog_rate maps safely to valid PostgreSQL enum itemKind = "umrah_package"
    const rateRow = mock.syncUpserts.find(
      (r) => r.vendorExternalRef === "kpt:rate:904"
    )
    expect(rateRow).toMatchObject({
      supplierId: kptSupplier.id,
      itemKind: "umrah_package",
      status: "quarantined",
    })
    const ratePayload = rateRow?.payloadJson as Record<string, unknown>
    expect(ratePayload.mcpItemKind).toBe("catalog_rate")
    expect(ratePayload.quarantineReason).toBe(
      "[catalog_rate] Negative SAR nightly rate rejected"
    )

    // Reconciliation must NOT flip newly quarantined items to removed_upstream
    expect(mock.syncStatusUpdates).toHaveLength(0)
  })

  it("handles empty or omitted payload.quarantinedItems without crashing and prevents quarantined refs from publishing", async () => {
    const kptSupplier = makeSupplierRow({
      id: "sup-kpt-q-2",
      name: "KPT Travels",
      slug: "kpttravels",
      codePrefix: "KPT",
      vendorAdapter: "kpt_mcp",
      autoPublishPackages: true,
      autoPublishTickets: true,
    })

    // 1. Omitted quarantinedItems
    const mockOmitted = buildMockTx({ supplier: kptSupplier })
    const summaryOmitted = await ingestVendorSyncPayloadTx(
      mockOmitted.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "kpttravels",
        exportedAtIso: "2026-12-23T10:05:00Z",
        packages: [],
        tickets: [],
      },
      { todayPktIso: "2026-12-23" }
    )
    expect(summaryOmitted.quarantinedCount).toBe(0)
    expect(summaryOmitted.quarantinedRefs).toEqual([])
    expect(mockOmitted.syncUpserts).toHaveLength(0)

    // 2. Empty quarantinedItems: []
    const mockEmpty = buildMockTx({ supplier: kptSupplier })
    const summaryEmpty = await ingestVendorSyncPayloadTx(
      mockEmpty.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "kpttravels",
        exportedAtIso: "2026-12-23T10:06:00Z",
        quarantinedItems: [],
        packages: [],
        tickets: [],
      },
      { todayPktIso: "2026-12-23" }
    )
    expect(summaryEmpty.quarantinedCount).toBe(0)
    expect(mockEmpty.syncUpserts).toHaveLength(0)

    // 3. Ref listed in BOTH quarantinedItems and packages stays quarantined (not published)
    const mockOverlap = buildMockTx({ supplier: kptSupplier })
    const summaryOverlap = await ingestVendorSyncPayloadTx(
      mockOverlap.tx,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "kpttravels",
        exportedAtIso: "2026-12-23T10:07:00Z",
        quarantinedItems: [
          {
            itemKind: "umrah_package",
            vendorExternalRef: "kpt:pkg:overlap-1",
            reason: "MCP flagged inconsistent hotel nights",
          },
        ],
        packages: [
          {
            vendorExternalRef: "kpt:pkg:overlap-1",
            flightGroupKey: "PK-741-OVERLAP",
            packageMode: "with_flight",
            title: "14D Overlap Package",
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
              flightNumber: "739",
              departureDate: "2027-04-10",
              departureTime: "04:00",
              arrivalTime: "08:00",
              arrivesNextDay: false,
              baggage: "46 KG",
              baggageKg: 46,
              mealIncluded: true,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "738",
              departureDate: "2027-04-23",
              departureTime: "14:00",
              arrivalTime: "21:00",
              arrivesNextDay: false,
              baggage: "46 KG",
              baggageKg: 46,
            },
            seatsAvailable: 10,
            makkahHotel: {
              name: "Al Kiswah Towers",
              stars: 4,
              distanceMeters: 750,
              isShuttle: true,
              road: null,
            },
            madinahHotel: {
              name: "Saja Al Madinah",
              stars: 4,
              distanceMeters: 280,
              isShuttle: false,
              road: null,
            },
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: true,
            trueNetPkr: {
              sharing: 230_000,
              quint: 240_000,
              quad: 250_000,
              triple: 270_000,
              double: 300_000,
              childWithoutBed: 120_000,
              infant: 55_000,
            },
          },
        ],
        tickets: [],
      },
      { todayPktIso: "2026-12-23" }
    )
    expect(summaryOverlap.autoPublishedPackages).toBe(0)
    expect(summaryOverlap.quarantinedCount).toBe(1)
    expect(mockOverlap.insertedPackages).toHaveLength(0)
    expect(mockOverlap.syncUpserts).toHaveLength(1)
    expect(mockOverlap.syncUpserts[0]?.status).toBe("quarantined")
  })
})
