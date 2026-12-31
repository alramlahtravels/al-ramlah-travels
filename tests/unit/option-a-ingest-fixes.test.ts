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
  supplierId?: string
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
  otherSuppliers?: Array<typeof schema.suppliers.$inferSelect>
  syncItems?: MockSyncRow[]
  groupPackages?: Array<Record<string, unknown>>
  groupDepartures?: Array<Record<string, unknown>>
  groupTickets?: Array<Record<string, unknown>>
}) {
  const allSuppliers = [params.supplier, ...(params.otherSuppliers ?? [])]
  const allSupplierIds = new Set(allSuppliers.map((s) => s.id))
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
  const insertedTickets: Array<Record<string, unknown>> = []
  const executedSql: string[] = []

  const makeSelectChain = (rows: unknown[], table: unknown) => {
    let filtered = rows
    const chain = {
      where: (expr: unknown) => {
        const p = extractWhereParams(expr)
        if (table === schema.suppliers && p.length > 0) {
          filtered = allSuppliers.filter(
            (s) =>
              p.includes(s.vendorAdapter) ||
              p.includes(s.slug) ||
              p.includes(s.id)
          )
        } else if (table === schema.vendorSyncItems && p.length > 0) {
          if (
            p.every((v) => typeof v === "string" && v.startsWith("vsi-"))
          ) {
            const idSet = new Set(p as string[])
            filtered = syncItems.filter((r) => idSet.has(r.id))
          } else {
            const supParams = p.filter(
              (v): v is string =>
                typeof v === "string" && allSupplierIds.has(v)
            )
            if (supParams.length > 0) {
              const supSet = new Set(supParams)
              filtered = filtered.filter((raw) => {
                const row = raw as MockSyncRow
                return row.supplierId === undefined || supSet.has(row.supplierId)
              })
            }
            if (p.includes("group_ticket") && !p.includes("umrah_package")) {
              filtered = filtered.filter(
                (raw) => (raw as MockSyncRow).itemKind === "group_ticket"
              )
            } else if (
              p.includes("umrah_package") &&
              !p.includes("group_ticket")
            ) {
              filtered = filtered.filter(
                (raw) => (raw as MockSyncRow).itemKind === "umrah_package"
              )
            }
          }
        } else if (
          (table === schema.umrahPackageOptions ||
            table === schema.umrahFlightGroups ||
            table === schema.groupTickets) &&
          p.length > 0
        ) {
          const supParams = p.filter(
            (v): v is string => typeof v === "string" && allSupplierIds.has(v)
          )
          if (supParams.length > 0) {
            const supSet = new Set(supParams)
            filtered = filtered.filter((raw) => {
              const rec = raw as Record<string, unknown>
              return (
                typeof rec.supplierId !== "string" || supSet.has(rec.supplierId)
              )
            })
          }
          const knownIds = new Set(
            rows
              .map((r) => (r as Record<string, unknown>).id)
              .filter((id): id is string => typeof id === "string")
          )
          const idParams = p.filter(
            (v): v is string => typeof v === "string" && knownIds.has(v)
          )
          if (idParams.length > 0) {
            const idSet = new Set(idParams)
            filtered = filtered.filter((raw) =>
              idSet.has(String((raw as Record<string, unknown>).id ?? ""))
            )
          }
        }
        return chain
      },
      orderBy: () => chain,
      limit: async (n: number) => filtered.slice(0, n),
      then: (resolve: (val: unknown[]) => void) => resolve(filtered),
    }
    return chain
  }

  const normalizedSyncItems = syncItems.map((s) => ({
    ...s,
    publishedFlightGroupId:
      (s as unknown as Record<string, unknown>).publishedFlightGroupId ??
      s.publishedPackageId ??
      s.publishedDepartureId ??
      null,
    publishedOptionId:
      (s as unknown as Record<string, unknown>).publishedOptionId ??
      s.publishedPackageId ??
      null,
  }))

  const normalizedFlightGroups = groupPackages.map((p) => {
    const dep = groupDepartures.find((d) => d.packageId === p.id)
    return {
      ...dep,
      ...p,
      id: p.id,
      supplierId: p.supplierId,
      vendorExternalRef: p.vendorExternalRef,
      packageMode: p.packageMode ?? "with_flight",
      bookedSeats: dep?.bookedSeats ?? p.bookedSeats ?? 0,
      status: dep?.status ?? p.status ?? "open",
      closedReason: null,
    }
  })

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
          return makeSelectChain(allSuppliers, table)
        }
        if (table === schema.vendorSyncItems) {
          return makeSelectChain(normalizedSyncItems, table)
        }
        if (table === schema.umrahPackageOptions) {
          return makeSelectChain(groupPackages, table)
        }
        if (table === schema.umrahFlightGroups) {
          return makeSelectChain(normalizedFlightGroups, table)
        }
        if (table === schema.groupTickets) {
          return makeSelectChain(groupTickets, table)
        }
        if (table === schema.departureCities) {
          return makeSelectChain(
            [
              {
                id: "city-lhe-1",
                cityName: "Lahore",
                airportCode: "LHE",
                airportName: "Allama Iqbal International Airport",
                isActive: true,
                sortOrder: 1,
              },
            ],
            table
          )
        }
        if (table === schema.airlines) {
          return makeSelectChain(
            [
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
            ],
            table
          )
        }
        return makeSelectChain([], table)
      },
    }),
    insert: (table: unknown) => ({
      values: (vals: unknown) => {
        const rows = (
          Array.isArray(vals) ? vals : [vals]
        ) as Array<Record<string, unknown>>
        if (table === schema.vendorSyncItems) {
          syncUpserts.push(...rows)
        } else if (table === schema.umrahPackageOptions) {
          insertedPackages.push(...rows)
        } else if (table === schema.groupTickets) {
          insertedTickets.push(...rows)
        }
        return {
          onConflictDoNothing: async () => [],
          onConflictDoUpdate: async () => [],
          returning: async () =>
            table === schema.suppliers
              ? [params.supplier]
              : rows.map((row, idx) => ({
                  id:
                    typeof row.id === "string"
                      ? row.id
                      : `ins-${idx + 1}`,
                  ...row,
                })),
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
          } else if (table === schema.umrahPackageOptions) {
            packageUpdates.push({ patch, whereParams })
          } else if (table === schema.umrahFlightGroups) {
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
    delete: () => ({
      where: async () => [],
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
    insertedTickets,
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
      publishedFlightGroupId: null,
      publishedOptionId: null,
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

  it("auto-triggers supersedeResoldGroupTicketsTx on SkyPass ticket ingest, flipping SAER Portal #2 & TFC tickets to backup_standby while keeping SAER Umrah packages live", async () => {
    const skypassSupplier = makeSupplierRow({
      id: "sup-skypass-auto-1",
      name: "SkyPass Travels",
      slug: "skypass",
      codePrefix: "SKY",
      vendorAdapter: "skypass_mcp",
      supplierTier: "direct",
      priorityRank: 16,
      autoPublishPackages: false,
      autoPublishTickets: true,
      isActive: true,
    })
    const saerSupplier = makeSupplierRow({
      id: "sup-saer-auto-1",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      supplierTier: "consolidator",
      priorityRank: 35,
      isActive: true,
    })
    const tfcSupplier = makeSupplierRow({
      id: "sup-tfc-auto-1",
      name: "The Flight Centre (TFC Tours)",
      slug: "tfctours",
      codePrefix: "TFC",
      vendorAdapter: "tfc_mcp",
      supplierTier: "reseller",
      priorityRank: 50,
      isActive: true,
    })

    const mock = buildMockTx({
      supplier: skypassSupplier,
      otherSuppliers: [saerSupplier, tfcSupplier],
      syncItems: [
        {
          id: "vsi-saer-p2-tkt",
          supplierId: saerSupplier.id,
          itemKind: "group_ticket",
          vendorExternalRef: "saer:tkt:p2-001",
          flightGroupKey: "SV-739-LHE",
          upstreamSource: "portal_6a47f3cfcb7e30814815e0c8",
          status: "published",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: "gt-saer-p2-1",
          payloadJson: null,
        },
        {
          id: "vsi-saer-p2-pkg",
          supplierId: saerSupplier.id,
          itemKind: "umrah_package",
          vendorExternalRef: "saer:pkg:p2-001",
          flightGroupKey: "SV-739-LHE",
          upstreamSource: "portal_6a47f3cfcb7e30814815e0c8",
          status: "published",
          publishedPackageId: "gp-saer-p2-1",
          publishedDepartureId: "dep-saer-p2-1",
          publishedTicketId: null,
          payloadJson: null,
        },
        {
          id: "vsi-saer-own-tkt",
          supplierId: saerSupplier.id,
          itemKind: "group_ticket",
          vendorExternalRef: "saer:tkt:own-001",
          flightGroupKey: "SV-741-LHE",
          upstreamSource: "portal_saer_unrelated",
          status: "published",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: "gt-saer-own-1",
          payloadJson: null,
        },
        {
          id: "vsi-tfc-sky-tkt",
          supplierId: tfcSupplier.id,
          itemKind: "group_ticket",
          vendorExternalRef: "tfc:tkt:sky-001",
          flightGroupKey: "SV-739-LHE",
          upstreamSource: "skypass",
          status: "published",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: "gt-tfc-sky-1",
          payloadJson: null,
        },
      ],
      groupTickets: [
        {
          id: "gt-saer-p2-1",
          supplierId: saerSupplier.id,
          visibilityMode: "live",
        },
        {
          id: "gt-saer-own-1",
          supplierId: saerSupplier.id,
          visibilityMode: "live",
        },
        {
          id: "gt-tfc-sky-1",
          supplierId: tfcSupplier.id,
          visibilityMode: "live",
        },
      ],
      groupPackages: [
        {
          id: "gp-saer-p2-1",
          supplierId: saerSupplier.id,
          isCuratedInStudio: false,
          multiHotelOptions: [],
          visibilityMode: "live",
        },
      ],
    })

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "skypass",
      exportedAtIso: "2026-12-23T11:00:00Z",
      packages: [],
      tickets: [
        {
          vendorExternalRef: "skypass:tkt:lhe-jed-001",
          upstreamSource: null,
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlightNumber: "SV-739",
          outboundDate: "2027-04-10",
          outboundTime: "04:00",
          returnFlightNumber: "SV-738",
          returnDate: "2027-04-23",
          returnTime: "15:00",
          baggage: "46 KG",
          mealIncluded: true,
          seatsAvailable: 14,
          trueNetPkr: {
            adult: 158_000,
            child: 148_000,
            infant: 42_000,
          },
        },
      ],
    }

    const summary = await ingestVendorSyncPayloadTx(mock.tx, payload, {
      todayPktIso: "2026-12-23",
    })

    expect(summary.autoPublishedTickets).toBe(1)
    expect(summary.autoPublishedPackages).toBe(0)
    expect(mock.insertedTickets).toHaveLength(1)
    expect(mock.insertedTickets[0]?.visibilityMode).toBe("live")

    // SAER Portal #2 & TFC SkyPass resold tickets flip automatically to backup_standby
    const standbyTicketUpdates = mock.ticketUpdates.filter(
      (u) => u.patch.visibilityMode === "backup_standby"
    )
    expect(standbyTicketUpdates).toHaveLength(1)
    expect(standbyTicketUpdates[0]?.whereParams).toEqual([
      "gt-saer-p2-1",
      "gt-tfc-sky-1",
    ])
    expect(standbyTicketUpdates[0]?.whereParams).not.toContain("gt-saer-own-1")

    // SAER Portal #2 Umrah packages MUST stay live (zero groupPackages updates)
    expect(mock.packageUpdates).toHaveLength(0)
    // Single unified inventory revision bump for the whole transaction
    expect(mockBumpRevision).toHaveBeenCalledTimes(1)
  })

  it("auto-triggers scoped supersedeResoldUmrahPackagesTx on direct originator package publish ONLY for tfc_mcp, never touching saer_mcp packages", async () => {
    const upskySupplier = makeSupplierRow({
      id: "sup-upsky-auto-2",
      name: "UpSky Travels",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
      supplierTier: "direct",
      priorityRank: 10,
      autoPublishPackages: true,
      autoPublishTickets: true,
      isActive: true,
    })
    const saerSupplier = makeSupplierRow({
      id: "sup-saer-auto-2",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      supplierTier: "consolidator",
      priorityRank: 35,
      isActive: true,
    })
    const tfcSupplier = makeSupplierRow({
      id: "sup-tfc-auto-2",
      name: "The Flight Centre (TFC Tours)",
      slug: "tfctours",
      codePrefix: "TFC",
      vendorAdapter: "tfc_mcp",
      supplierTier: "reseller",
      priorityRank: 50,
      isActive: true,
    })

    const mock = buildMockTx({
      supplier: upskySupplier,
      otherSuppliers: [saerSupplier, tfcSupplier],
      syncItems: [
        {
          id: "vsi-saer-p1-pkg",
          supplierId: saerSupplier.id,
          itemKind: "umrah_package",
          vendorExternalRef: "saer:pkg:p1-upsky",
          flightGroupKey: "SV-739-P1",
          upstreamSource: "portal_6a47f347cb7e30814815e0c6",
          status: "published",
          publishedPackageId: "gp-saer-p1-1",
          publishedDepartureId: "dep-saer-p1-1",
          publishedTicketId: null,
          payloadJson: null,
        },
        {
          id: "vsi-tfc-upsky-pkg",
          supplierId: tfcSupplier.id,
          itemKind: "umrah_package",
          vendorExternalRef: "tfc:pkg:upsky-001",
          flightGroupKey: "SV-739-P1",
          upstreamSource: "upsky",
          status: "published",
          publishedPackageId: "gp-tfc-upsky-1",
          publishedDepartureId: "dep-tfc-upsky-1",
          publishedTicketId: null,
          payloadJson: null,
        },
        {
          id: "vsi-saer-p1-tkt",
          supplierId: saerSupplier.id,
          itemKind: "group_ticket",
          vendorExternalRef: "saer:tkt:p1-upsky",
          flightGroupKey: "SV-739-P1",
          upstreamSource: "portal_6a47f347cb7e30814815e0c6",
          status: "published",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: "gt-saer-p1-1",
          payloadJson: null,
        },
      ],
      groupPackages: [
        {
          id: "gp-saer-p1-1",
          supplierId: saerSupplier.id,
          isCuratedInStudio: false,
          multiHotelOptions: [],
          visibilityMode: "live",
        },
        {
          id: "gp-tfc-upsky-1",
          supplierId: tfcSupplier.id,
          isCuratedInStudio: false,
          multiHotelOptions: [],
          visibilityMode: "live",
        },
      ],
      groupTickets: [
        {
          id: "gt-saer-p1-1",
          supplierId: saerSupplier.id,
          visibilityMode: "live",
        },
      ],
    })

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "upsky",
      exportedAtIso: "2026-12-23T11:30:00Z",
      packages: [
        {
          vendorExternalRef: "upsky:pkg:lhe-jed-001",
          flightGroupKey: "SV-739-UPK",
          packageMode: "with_flight",
          title: "14D UpSky Saudia Umrah",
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
            flightNumber: "SV-738",
            departureDate: "2027-04-23",
            departureTime: "14:00",
            arrivalTime: "21:00",
            arrivesNextDay: false,
            baggage: "46 KG",
            baggageKg: 46,
          },
          seatsAvailable: 12,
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
      tickets: [
        {
          vendorExternalRef: "upsky:tkt:lhe-jed-001",
          upstreamSource: null,
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlightNumber: "SV-739",
          outboundDate: "2027-04-10",
          outboundTime: "04:00",
          returnFlightNumber: "SV-738",
          returnDate: "2027-04-23",
          returnTime: "15:00",
          baggage: "46 KG",
          mealIncluded: true,
          seatsAvailable: 12,
          trueNetPkr: {
            adult: 155_000,
            child: 145_000,
            infant: 40_000,
          },
        },
      ],
    }

    const summary = await ingestVendorSyncPayloadTx(mock.tx, payload, {
      todayPktIso: "2026-12-23",
    })

    expect(summary.autoPublishedPackages).toBe(1)
    expect(summary.autoPublishedTickets).toBe(1)

    // Only TFC's resold package flips to backup_standby; SAER's Umrah package stays live!
    const standbyPkgUpdates = mock.packageUpdates.filter(
      (u) => u.patch.visibilityMode === "backup_standby"
    )
    expect(standbyPkgUpdates).toHaveLength(1)
    expect(standbyPkgUpdates[0]?.whereParams).toContain("gp-tfc-upsky-1")
    expect(standbyPkgUpdates[0]?.whereParams).not.toContain("gp-saer-p1-1")

    // SAER Portal #1 ticket flips to backup_standby
    const standbyTktUpdates = mock.ticketUpdates.filter(
      (u) => u.patch.visibilityMode === "backup_standby"
    )
    expect(standbyTktUpdates).toHaveLength(1)
    expect(standbyTktUpdates[0]?.whereParams).toEqual(["gt-saer-p1-1"])
    expect(mockBumpRevision).toHaveBeenCalledTimes(1)
  })
})
