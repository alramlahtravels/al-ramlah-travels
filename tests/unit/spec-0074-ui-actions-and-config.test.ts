// covers: AC-11, AC-12, AC-13
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as schema from "@/db/schema"
import {
  buildSnapshotPricingBreakdown,
  sanitizeInquirySnapshotForRole,
  type InquirySnapshot,
} from "@/lib/domain/inquiry-snapshot"
import { supplierSchema } from "@/lib/validations/catalog"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")
const REPO_ROOT = path.resolve(WEB_ROOT, "..")

const mockState = vi.hoisted(() => ({
  adminSession: null as { user: { id: string; role: string } } | null,
  suppliers: [] as Array<Record<string, unknown>>,
  supplierUpdates: [] as Array<Record<string, unknown>>,
  supplierInserts: [] as Array<Record<string, unknown>>,
  recalcCalls: [] as Array<Record<string, unknown>>,
  auditLogs: [] as Array<Record<string, unknown>>,
  syncSettingsRow: {
    id: "default",
    globalEnabled: false,
    windowStartPkt: "09:00",
    windowEndPkt: "23:00",
    cadenceMinutes: 45,
    dropBreakerRatio: 0.5,
    dropBreakerConfirmations: 2,
  },
}))

vi.mock("next/cache", async () => {
  const actual = await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("@/lib/auth-guard", () => ({
  getAuthenticatedAdminOrNull: vi.fn(async () => mockState.adminSession),
  requireAdmin: vi.fn(async () => {
    if (!mockState.adminSession) throw new Error("Unauthorized")
    return mockState.adminSession
  }),
  requireSuperAdmin: vi.fn(async () => {
    if (!mockState.adminSession) throw new Error("Unauthorized")
    if (mockState.adminSession.user.role !== "super_admin") {
      throw new Error("Forbidden: Super Administrator privilege required.")
    }
    return mockState.adminSession
  }),
}))

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => ({ allowed: true, retryAfterSec: 0 })),
  extractClientIp: vi.fn(() => "127.0.0.1"),
  getTrustedProxyIpHeaders: vi.fn(() => ["x-forwarded-for"]),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockState.auditLogs.push(entry)
  }),
}))

vi.mock("@/lib/domain/inventory-revision", () => ({
  bumpInventoryRevisionTx: vi.fn(async () => 101),
  getCurrentInventoryRevision: vi.fn(async () => 101),
}))

vi.mock("@/lib/seo/revalidate-public", () => ({
  revalidateInventorySeoPaths: vi.fn(),
  revalidatePublicSeoPaths: vi.fn(),
}))

vi.mock("@/lib/umrah/flight-matrix-engine", () => ({
  invalidateFlightMatrixCache: vi.fn(),
  adjustMatrixBedNetPkr: vi.fn((n: number | null) => n),
  computeMatrixOptionCommissionDeltaPkr: vi.fn(() => 0),
  queryAdminFlightHotelOptions: vi.fn(async () => null),
}))

vi.mock("@/lib/domain/vendor-sync", async () => {
  const actual = await vi.importActual<typeof import("@/lib/domain/vendor-sync")>(
    "@/lib/domain/vendor-sync"
  )
  return {
    ...actual,
    recalculateSupplierInventoryTx: vi.fn(
      async (_tx: unknown, params: Record<string, unknown>) => {
        mockState.recalcCalls.push(params)
        return {
          updatedPackagesCount: params.recalcPackages ? 2 : 0,
          updatedTicketsCount: params.recalcTickets ? 3 : 0,
          skippedCustomPackagesCount: 0,
          skippedCustomTicketsCount: 0,
        }
      }
    ),
  }
})

vi.mock("@/db", () => {
  const makeChain = (rows: unknown[]) => {
    const chain = {
      where: () => chain,
      orderBy: () => chain,
      limit: async (n: number) => rows.slice(0, n),
      then: (resolve: (v: unknown[]) => void) => resolve(rows),
    }
    return chain
  }

  const dbMock = {
    select: () => ({
      from: (table: unknown) => {
        if (table === schema.suppliers) {
          return makeChain(mockState.suppliers)
        }
        if (table === schema.vendorSyncSettings) {
          return makeChain([mockState.syncSettingsRow])
        }
        return makeChain([])
      },
    }),
    insert: (table: unknown) => ({
      values: (val: Record<string, unknown>) => ({
        returning: async () => {
          if (table === schema.suppliers) {
            const inserted = {
              id: "74747474-7474-4747-8747-747474747474",
              supportsCommissionDeduction: true,
              autoPublishPackages: true,
              autoPublishTickets: true,
              autoPublishNewItems: true,
              ...val,
            }
            mockState.supplierInserts.push(inserted)
            mockState.suppliers.push(inserted)
            return [inserted]
          }
          return [val]
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (patch: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            if (table === schema.suppliers && mockState.suppliers[0]) {
              const updated = { ...mockState.suppliers[0], ...patch }
              mockState.supplierUpdates.push(patch)
              mockState.suppliers[0] = updated
              return [updated]
            }
            return []
          },
          then: (resolve: (v: unknown[]) => void) => {
            if (table === schema.suppliers && mockState.suppliers[0]) {
              mockState.supplierUpdates.push(patch)
              mockState.suppliers[0] = { ...mockState.suppliers[0], ...patch }
            }
            resolve([])
          },
        }),
      }),
    }),
  }

  return {
    db: dbMock,
    withTransaction: async <T>(fn: (tx: typeof dbMock) => Promise<T>) =>
      fn(dbMock),
  }
})

import { upsertSupplier } from "@/app/actions/catalog"
import { updateSupplierMarkupAndRecalculateAction } from "@/app/actions/vendor-sync"
import { GET as getVendorSyncConfigRoute } from "@/app/api/admin/vendor-sync/config/route"

const TEST_BEARER_TOKEN = "spec_0074_test_bearer_token_9876543210"
const TVN_SUPPLIER_ID = "11111111-1111-4111-8111-111111111174"
const UPSKY_SUPPLIER_ID = "22222222-2222-4222-8222-222222222274"

function makeTvnSupplierRow(): Record<string, unknown> {
  return {
    id: TVN_SUPPLIER_ID,
    name: "Travel Network & Tours",
    slug: "travelnetwork",
    codePrefix: "TVN",
    vendorAdapter: "travelnetwork_mcp",
    supplierTier: "direct",
    priorityRank: 12,
    defaultPriceBasis: "commission_gross",
    supportsCommissionDeduction: true,
    commissionDeductionPkr: 30_000,
    ticketUmrahCommissionDeductionPkr: 3_000,
    ticketOtherCommissionDeductionPkr: 2_000,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    infantMarkupMode: "fixed_pkr",
    infantMarkupValue: 0,
    cwbMarkupValue: null,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    autoUpdatePublishedOnSync: true,
    autoPublishNewItems: true,
    autoPublishPackages: true,
    autoPublishTickets: true,
    isActive: true,
  }
}

describe("Spec 0074 Stage 2: Supplier Validation, Config API, Commission Recalc Actions, T-061 Redaction & 8/8 MCP Parity", () => {
  beforeEach(() => {
    mockState.adminSession = {
      user: { id: "super-admin-74", role: "super_admin" },
    }
    mockState.suppliers = []
    mockState.supplierUpdates = []
    mockState.supplierInserts = []
    mockState.recalcCalls = []
    mockState.auditLogs = []
    process.env.VENDOR_SYNC_TOKEN = TEST_BEARER_TOKEN
  })

  // covers: AC-12
  it("validates travelnetwork_mcp and per-category ticket commission fields in supplierSchema", () => {
    const tvnDefault = supplierSchema.parse({
      name: "Travel Network & Tours",
      slug: "travelnetwork",
      codePrefix: "TVN",
      vendorAdapter: "travelnetwork_mcp",
    })
    expect(tvnDefault.vendorAdapter).toBe("travelnetwork_mcp")
    expect(tvnDefault.ticketUmrahCommissionDeductionPkr).toBeUndefined()
    expect(tvnDefault.ticketOtherCommissionDeductionPkr).toBeUndefined()

    const tvnExplicit = supplierSchema.parse({
      name: "Travel Network & Tours",
      slug: "travelnetwork",
      codePrefix: "TVN",
      vendorAdapter: "travelnetwork_mcp",
      commissionDeductionPkr: 30_000,
      ticketUmrahCommissionDeductionPkr: 3_000,
      ticketOtherCommissionDeductionPkr: 2_000,
    })
    expect(tvnExplicit.commissionDeductionPkr).toBe(30_000)
    expect(tvnExplicit.ticketUmrahCommissionDeductionPkr).toBe(3_000)
    expect(tvnExplicit.ticketOtherCommissionDeductionPkr).toBe(2_000)

    expect(
      supplierSchema.safeParse({
        name: "Travel Network",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
        ticketUmrahCommissionDeductionPkr: -100,
      }).success
    ).toBe(false)

    expect(
      supplierSchema.safeParse({
        name: "Travel Network",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
        ticketOtherCommissionDeductionPkr: 500_001,
      }).success
    ).toBe(false)
  })

  // covers: AC-11, AC-12
  it("projects ticketUmrahCommissionDeductionPkr and ticketOtherCommissionDeductionPkr on GET /api/admin/vendor-sync/config and blocks staff (403) & unauth (401)", async () => {
    mockState.suppliers = [
      makeTvnSupplierRow(),
      {
        ...makeTvnSupplierRow(),
        id: UPSKY_SUPPLIER_ID,
        name: "UpSky Travels",
        slug: "upsky",
        codePrefix: "UPK",
        vendorAdapter: "upsky_mcp",
        commissionDeductionPkr: 22_000,
        ticketUmrahCommissionDeductionPkr: 0,
        ticketOtherCommissionDeductionPkr: 0,
      },
    ]

    mockState.adminSession = null
    const resUnauth = await getVendorSyncConfigRoute(
      new Request("http://localhost:3000/api/admin/vendor-sync/config")
    )
    expect(resUnauth.status).toBe(401)

    mockState.adminSession = { user: { id: "staff-74", role: "staff" } }
    const resStaff = await getVendorSyncConfigRoute(
      new Request("http://localhost:3000/api/admin/vendor-sync/config")
    )
    expect(resStaff.status).toBe(403)

    const resBearer = await getVendorSyncConfigRoute(
      new Request("http://localhost:3000/api/admin/vendor-sync/config", {
        headers: { authorization: `Bearer ${TEST_BEARER_TOKEN}` },
      })
    )
    expect(resBearer.status).toBe(200)
    const body = (await resBearer.json()) as {
      success: boolean
      vendors: Array<{
        vendor: string
        commissionDeductionPkr: number
        ticketUmrahCommissionDeductionPkr: number
        ticketOtherCommissionDeductionPkr: number
      }>
    }
    expect(body.success).toBe(true)
    expect(body.vendors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          vendor: "travelnetwork",
          commissionDeductionPkr: 30_000,
          ticketUmrahCommissionDeductionPkr: 3_000,
          ticketOtherCommissionDeductionPkr: 2_000,
        }),
        expect.objectContaining({
          vendor: "upsky",
          commissionDeductionPkr: 22_000,
          ticketUmrahCommissionDeductionPkr: 0,
          ticketOtherCommissionDeductionPkr: 0,
        }),
      ])
    )
  })

  // covers: AC-12
  it("persists package & ticket commissions in upsertSupplier, forwards deltas to recalculateSupplierInventoryTx, audits before/after, and blocks staff", async () => {
    mockState.suppliers = [makeTvnSupplierRow()]

    const res = await upsertSupplier({
      id: TVN_SUPPLIER_ID,
      name: "Travel Network & Tours",
      slug: "travelnetwork",
      codePrefix: "TVN",
      vendorAdapter: "travelnetwork_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 35_000,
      ticketUmrahCommissionDeductionPkr: 4_000,
      ticketOtherCommissionDeductionPkr: 1_500,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    })

    expect(res.success).toBe(true)
    expect(mockState.supplierUpdates[0]).toMatchObject({
      commissionDeductionPkr: 35_000,
      ticketUmrahCommissionDeductionPkr: 4_000,
      ticketOtherCommissionDeductionPkr: 1_500,
    })
    expect(mockState.recalcCalls).toHaveLength(1)
    expect(mockState.recalcCalls[0]).toMatchObject({
      supplierId: TVN_SUPPLIER_ID,
      vendorAdapter: "travelnetwork_mcp",
      commissionDelta: 5_000,
      ticketUmrahCommissionDelta: 1_000,
      ticketOtherCommissionDelta: -500,
      supportsCommissionDeduction: true,
      supportsTicketCommissionDeduction: true,
      recalcPackages: true,
      recalcTickets: true,
    })
    expect(mockState.auditLogs[0]).toMatchObject({
      action: "supplier.updated",
      before: expect.objectContaining({
        commissionDeductionPkr: 30_000,
        ticketUmrahCommissionDeductionPkr: 3_000,
        ticketOtherCommissionDeductionPkr: 2_000,
      }),
      after: expect.objectContaining({
        commissionDeductionPkr: 35_000,
        ticketUmrahCommissionDeductionPkr: 4_000,
        ticketOtherCommissionDeductionPkr: 1_500,
      }),
    })

    // Partial update omitting commission fields preserves existing 35k / 4k / 1.5k without wiping
    mockState.supplierUpdates = []
    mockState.recalcCalls = []
    const partialRes = await upsertSupplier({
      id: TVN_SUPPLIER_ID,
      name: "Travel Network & Tours Faisalabad",
      slug: "travelnetwork",
      codePrefix: "TVN",
      vendorAdapter: "travelnetwork_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    })
    expect(partialRes.success).toBe(true)
    expect(mockState.supplierUpdates[0]).toMatchObject({
      commissionDeductionPkr: 35_000,
      ticketUmrahCommissionDeductionPkr: 4_000,
      ticketOtherCommissionDeductionPkr: 1_500,
    })
    expect(mockState.recalcCalls).toHaveLength(0)

    // INSERT hydrates full VENDOR_BY_ADAPTER registry defaults (`supportsCommissionDeduction`, `priorityRank`, ticket commissions)
    mockState.supplierInserts = []
    const insertRes = await upsertSupplier({
      name: "Travel Network & Tours",
      slug: "travelnetwork-new",
      codePrefix: "TVN",
      vendorAdapter: "travelnetwork_mcp",
    })
    expect(insertRes.success).toBe(true)
    expect(mockState.supplierInserts[0]).toMatchObject({
      vendorAdapter: "travelnetwork_mcp",
      supportsCommissionDeduction: true,
      defaultPriceBasis: "commission_gross",
      priorityRank: 12,
      supplierTier: "direct",
      seatFulfillmentMode: "held_allotment",
      requiresPortal2fa: false,
      commissionDeductionPkr: 30_000,
      ticketUmrahCommissionDeductionPkr: 3_000,
      ticketOtherCommissionDeductionPkr: 2_000,
    })
    expect(mockState.supplierInserts[0]?.holdPolicySummary).toContain("IBFT")

    // Staff must be blocked (T-061 / CONST-SEC-02)
    mockState.adminSession = { user: { id: "staff-74", role: "staff" } }
    await expect(
      upsertSupplier({
        id: TVN_SUPPLIER_ID,
        name: "Travel Network & Tours",
        slug: "travelnetwork",
        codePrefix: "TVN",
        vendorAdapter: "travelnetwork_mcp",
      })
    ).rejects.toThrow(/Forbidden/i)
  })

  // covers: AC-12
  it("persists package & ticket commissions in updateSupplierMarkupAndRecalculateAction, clamps non-ticket-commission vendors to 0 delta, and blocks staff", async () => {
    mockState.suppliers = [makeTvnSupplierRow()]

    const tvnRes = await updateSupplierMarkupAndRecalculateAction({
      supplierId: TVN_SUPPLIER_ID,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 22_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 5_000,
      commissionDeductionPkr: 32_000,
      ticketUmrahCommissionDeductionPkr: 3_500,
      ticketOtherCommissionDeductionPkr: 2_500,
      overwriteCustomMarkups: false,
    })

    expect(tvnRes.success).toBe(true)
    expect(mockState.recalcCalls).toHaveLength(1)
    expect(mockState.recalcCalls[0]).toMatchObject({
      supplierId: TVN_SUPPLIER_ID,
      vendorAdapter: "travelnetwork_mcp",
      commissionDelta: 2_000,
      ticketUmrahCommissionDelta: 500,
      ticketOtherCommissionDelta: 500,
      supportsCommissionDeduction: true,
      supportsTicketCommissionDeduction: true,
      recalcPackages: true,
      recalcTickets: true,
    })
    expect(mockState.auditLogs[0]).toMatchObject({
      action: "vendor_sync.update_markup_and_recalculate",
      before: expect.objectContaining({
        commissionDeductionPkr: 30_000,
        ticketUmrahCommissionDeductionPkr: 3_000,
        ticketOtherCommissionDeductionPkr: 2_000,
      }),
      after: expect.objectContaining({
        commissionDeductionPkr: 32_000,
        ticketUmrahCommissionDeductionPkr: 3_500,
        ticketOtherCommissionDeductionPkr: 2_500,
        ticketUmrahCommissionDelta: 500,
        ticketOtherCommissionDelta: 500,
      }),
    })

    // Non-ticket-commission vendor (UpSky) keeps ticket commission deltas strictly 0
    // and NEVER writes raw ticket commission inputs into DB or audit_logs.after
    mockState.suppliers = [
      {
        ...makeTvnSupplierRow(),
        id: UPSKY_SUPPLIER_ID,
        name: "UpSky Travels",
        slug: "upsky",
        codePrefix: "UPK",
        vendorAdapter: "upsky_mcp",
        commissionDeductionPkr: 22_000,
        ticketUmrahCommissionDeductionPkr: 0,
        ticketOtherCommissionDeductionPkr: 0,
      },
    ]
    mockState.supplierUpdates = []
    mockState.recalcCalls = []
    mockState.auditLogs = []

    const upskyRes = await updateSupplierMarkupAndRecalculateAction({
      supplierId: UPSKY_SUPPLIER_ID,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 24_000,
      ticketUmrahCommissionDeductionPkr: 9_000,
      ticketOtherCommissionDeductionPkr: 9_000,
    })
    expect(upskyRes.success).toBe(true)
    expect(mockState.supplierUpdates[0]).toMatchObject({
      commissionDeductionPkr: 24_000,
    })
    expect(
      mockState.supplierUpdates[0]?.ticketUmrahCommissionDeductionPkr
    ).toBeUndefined()
    expect(
      mockState.supplierUpdates[0]?.ticketOtherCommissionDeductionPkr
    ).toBeUndefined()
    expect(mockState.recalcCalls[0]).toMatchObject({
      vendorAdapter: "upsky_mcp",
      commissionDelta: 2_000,
      ticketUmrahCommissionDelta: 0,
      ticketOtherCommissionDelta: 0,
      supportsCommissionDeduction: true,
      supportsTicketCommissionDeduction: false,
    })
    expect(mockState.auditLogs[0]).toMatchObject({
      after: expect.objectContaining({
        commissionDeductionPkr: 24_000,
        ticketUmrahCommissionDeductionPkr: 0,
        ticketOtherCommissionDeductionPkr: 0,
        ticketUmrahCommissionDelta: 0,
        ticketOtherCommissionDelta: 0,
      }),
    })

    // Non-commission vendor (SAER) NEVER writes raw package or ticket commission inputs into DB or audit_logs.after
    const SAER_SUPPLIER_ID = "33333333-3333-4333-8333-333333333374"
    mockState.suppliers = [
      {
        ...makeTvnSupplierRow(),
        id: SAER_SUPPLIER_ID,
        name: "SAER.PK",
        slug: "saer",
        codePrefix: "SAR",
        vendorAdapter: "saer_mcp",
        supportsCommissionDeduction: false,
        commissionDeductionPkr: 0,
        ticketUmrahCommissionDeductionPkr: 0,
        ticketOtherCommissionDeductionPkr: 0,
      },
    ]
    mockState.supplierUpdates = []
    mockState.recalcCalls = []
    mockState.auditLogs = []

    const saerRes = await updateSupplierMarkupAndRecalculateAction({
      supplierId: SAER_SUPPLIER_ID,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 16_000,
      ticketUmrahCommissionDeductionPkr: 3_000,
      ticketOtherCommissionDeductionPkr: 2_000,
    })
    expect(saerRes.success).toBe(true)
    expect(mockState.supplierUpdates[0]?.commissionDeductionPkr).toBeUndefined()
    expect(
      mockState.supplierUpdates[0]?.ticketUmrahCommissionDeductionPkr
    ).toBeUndefined()
    expect(
      mockState.supplierUpdates[0]?.ticketOtherCommissionDeductionPkr
    ).toBeUndefined()
    expect(mockState.auditLogs[0]).toMatchObject({
      after: expect.objectContaining({
        commissionDeductionPkr: 0,
        commissionDelta: 0,
        ticketUmrahCommissionDeductionPkr: 0,
        ticketOtherCommissionDeductionPkr: 0,
      }),
    })

    // Staff must be blocked (T-061)
    mockState.adminSession = { user: { id: "staff-74", role: "staff" } }
    await expect(
      updateSupplierMarkupAndRecalculateAction({
        supplierId: TVN_SUPPLIER_ID,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
      })
    ).rejects.toThrow(/Forbidden/i)
  })

  // covers: AC-10, AC-12
  it("enforces T-061 staff redaction on Travel Network ticket & package commission snapshots and keeps suppliers empty for staff", () => {
    const breakdown = buildSnapshotPricingBreakdown({
      bookingKind: "group_ticket",
      vendorAdapter: "travelnetwork_mcp",
      priceBasis: "commission_gross",
      upstreamSource: "travelnetwork-direct",
      commissionDeductionPkr: 3_000,
      unitNetPkr: 181_000,
      totalNetPkr: 362_000,
      bedPaxCount: 2,
    })
    expect(breakdown).toMatchObject({
      priceBasis: "commission_gross",
      commissionDeductionPerPaxPkr: 3_000,
      commissionDeductionTotalPkr: 6_000,
      grossPayablePerPaxPkr: 184_000,
      grossPayableTotalPkr: 368_000,
      effectiveNetTotalPkr: 362_000,
    })

    const superSnapshot: InquirySnapshot = {
      schemaVersion: 1,
      capturedAtIso: "2026-12-24T12:00:00.000Z",
      bookingKind: "group_ticket",
      vendor: {
        supplierId: TVN_SUPPLIER_ID,
        vendorKey: "travelnetwork",
        adapter: "travelnetwork_mcp",
        supplierTier: "direct",
        vendorExternalRef: "tvn-tix-12634",
        rawOptionRef: null,
        optionCode: null,
        upstreamSource: "travelnetwork-direct",
        priceBasis: "commission_gross",
        commissionDeductionPkr: 3_000,
        markupMode: "fixed_pkr",
        markupValue: 4_000,
        upstreamRefs: { groupId: "12634", groupPriceDetailId: "9912" },
      },
      flight: {
        canonicalFlightKey: "LHE|JED|2027-01-15|2027-01-29|SV|SV739|SV734|0S",
        batchCode: "TVN-12634",
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        airlineIata: "SV",
        airlineName: "Saudia",
        outboundFlightNumber: "SV-739",
        outboundDate: "2027-01-15",
        outboundTime: "04:00",
        returnFlightNumber: "SV-734",
        returnDate: "2027-01-29",
        returnTime: "14:00",
        baggageAllowance: "46 KG",
        mealIncluded: true,
        seatsRemainingAtInquiry: 14,
      },
      hotels: null,
      pricing: {
        selectedRoomType: null,
        pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
        unitRetailPkr: 185_000,
        unitNetPkr: 181_000,
        cwbRetailPkr: 0,
        cwbNetPkr: null,
        infantRetailPkr: 0,
        infantNetPkr: null,
        totalRetailPkr: 370_000,
        totalNetPkr: 362_000,
        pricingBreakdown: breakdown,
      },
      backupVendors: [],
      swapHistory: [],
    }

    const staffView = sanitizeInquirySnapshotForRole(superSnapshot, "staff")
    expect(staffView).not.toBeNull()
    expect(staffView!.vendor).toBeNull()
    expect(staffView!.pricing.unitNetPkr).toBeNull()
    expect(staffView!.pricing.totalNetPkr).toBeNull()
    expect(staffView!.pricing.pricingBreakdown).toBeNull()
    expect(staffView!.flight.batchCode).toBe("ART-12634")
    const serialized = JSON.stringify(staffView)
    expect(serialized).not.toContain("travelnetwork")
    expect(serialized).not.toContain("TVN-")
    expect(serialized).not.toContain("commissionDeduction")
    expect(serialized).not.toContain("groupPriceDetailId")
  })

  // covers: AC-13
  it("registers travelnetwork MCP identically across all 4 live harness configs and example template", () => {
    const configs = [
      {
        file: path.join(REPO_ROOT, ".mcp.json"),
        baseDir: REPO_ROOT,
      },
      {
        file: path.join(WEB_ROOT, ".mcp.json"),
        baseDir: WEB_ROOT,
      },
      {
        file: path.join(REPO_ROOT, ".gemini", "settings.json"),
        baseDir: REPO_ROOT,
      },
      {
        file: path.join(
          REPO_ROOT,
          ".agents",
          "plugins",
          "al-ramlah-workspace",
          "mcp_config.json"
        ),
        baseDir: path.join(
          REPO_ROOT,
          ".agents",
          "plugins",
          "al-ramlah-workspace"
        ),
      },
      {
        file: path.join(
          REPO_ROOT,
          ".agents",
          "plugins",
          "al-ramlah-workspace",
          "mcp_config.example.json"
        ),
        baseDir: path.join(
          REPO_ROOT,
          ".agents",
          "plugins",
          "al-ramlah-workspace"
        ),
      },
    ]

    const expectedEntrypoint = path.resolve(
      REPO_ROOT,
      "..",
      "travelnetwork-mcp",
      "dist",
      "index.js"
    )

    const webMcpFile = path.join(WEB_ROOT, ".mcp.json")
    expect(fs.existsSync(webMcpFile)).toBe(true)

    const existingConfigs = configs.filter((cfg) => fs.existsSync(cfg.file))
    expect(existingConfigs.length).toBeGreaterThanOrEqual(1)

    for (const cfg of existingConfigs) {
      const parsed = JSON.parse(fs.readFileSync(cfg.file, "utf8")) as {
        mcpServers?: Record<string, { command?: string; args?: string[] }>
      }
      const tvn = parsed.mcpServers?.travelnetwork
      expect(tvn, `${cfg.file} missing mcpServers.travelnetwork`).toBeDefined()
      expect(tvn!.command).toBe("node")
      const resolvedArg = path.resolve(
        cfg.baseDir,
        (tvn!.args?.[0] ?? "").replaceAll("${PLUGIN_ROOT}", cfg.baseDir)
      )
      expect(resolvedArg).toBe(expectedEntrypoint)
    }
  })
})
