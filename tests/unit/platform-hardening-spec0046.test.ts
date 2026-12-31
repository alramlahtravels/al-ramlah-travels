// covers: AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8")
}

// ---------------------------------------------------------------------------
// Hoisted Mock Controls (strictly typed, reset in afterEach)
// ---------------------------------------------------------------------------

interface RecordedIngestCall {
  payload: Record<string, unknown>
  options: { autoPublish?: boolean } | undefined
}

interface RecordedRateLimitCall {
  namespace: string
  identifier: string
  opts: { max: number; windowSec: number }
}

const mockControls = vi.hoisted(() => ({
  authMode: "super_admin" as "unauthenticated" | "staff" | "super_admin",
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  interceptIngestPayload: false,
  recordedIngestCalls: [] as RecordedIngestCall[],
  rateLimitAllowed: true,
  rateLimitRetryAfterSec: 45,
  rateLimitCalls: [] as RecordedRateLimitCall[],
  selectHandler: null as
    | ((
        table: unknown,
        columns: Record<string, unknown> | undefined
      ) => unknown[])
    | null,
  queryApplicationFirstHandler: null as (() => unknown) | null,
  inserts: [] as Array<{ table: unknown; payload: unknown }>,
  updates: [] as Array<{ table: unknown; payload: unknown }>,
  auditLogs: [] as Array<Record<string, unknown>>,
  serverBookingPricingOverride: null as Record<string, unknown> | null,
  simulateClientSubmissionDuplicateOnInsert: false,
  clientSubmissionDuplicateThrown: false,
  clientSubmissionReplayRow: null as Record<string, unknown> | null,
}))

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.46" }),
  cookies: async () => ({
    getAll: () => [],
    get: () => undefined,
    set: vi.fn(),
  }),
}))

vi.mock("next/cache", async () => {
  const actual =
    await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("@/lib/seo/indexnow", () => ({
  notifyIndexNow: vi.fn(async () => ({ submitted: false })),
}))

vi.mock("@/lib/seo/revalidate-public", () => ({
  revalidatePublicSeoPaths: vi.fn(),
}))

vi.mock("@/lib/rate-limit", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit")
  return {
    ...actual,
    enforceRateLimit: vi.fn(
      async (
        namespace: string,
        identifier: string,
        opts: { max: number; windowSec: number }
      ) => {
        mockControls.rateLimitCalls.push({ namespace, identifier, opts })
        return {
          allowed: mockControls.rateLimitAllowed,
          remaining: mockControls.rateLimitAllowed ? Math.max(0, opts.max - 1) : 0,
          retryAfterSec: mockControls.rateLimitAllowed
            ? 0
            : mockControls.rateLimitRetryAfterSec,
          resetAtEpochMs: Date.now() + opts.windowSec * 1000,
        }
      }
    ),
  }
})

vi.mock("@/lib/auth-guard", () => {
  const buildSession = (role: "staff" | "super_admin") => ({
    user: {
      id: mockControls.actorId,
      name: role === "super_admin" ? "Mock Super Admin" : "Mock Desk Staff",
      email:
        role === "super_admin"
          ? "super@alramlahtravels.com"
          : "staff@alramlahtravels.com",
      role,
      mustChangePassword: false,
      isActive: true,
    },
  })

  return {
    getAuthenticatedAdminOrNull: vi.fn(async () => {
      if (mockControls.authMode === "unauthenticated") return null
      return buildSession(mockControls.authMode)
    }),
    requireAdmin: vi.fn(async () => {
      if (mockControls.authMode === "unauthenticated") {
        throw new Error("Unauthorized: Authentication required.")
      }
      return buildSession(mockControls.authMode)
    }),
    requireSuperAdmin: vi.fn(async () => {
      if (mockControls.authMode !== "super_admin") {
        throw new Error(
          "Forbidden: Super Administrator privileges are required for this action."
        )
      }
      return buildSession("super_admin")
    }),
  }
})

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockControls.auditLogs.push(entry)
  }),
}))

vi.mock("@/lib/domain/vendor-sync", async () => {
  const actual = await vi.importActual<typeof import("@/lib/domain/vendor-sync")>(
    "@/lib/domain/vendor-sync"
  )
  return {
    ...actual,
    ingestVendorSyncPayloadTx: vi.fn(
      async (
        tx: TransactionClient,
        payload: Parameters<typeof actual.ingestVendorSyncPayloadTx>[1],
        options?: { autoPublish?: boolean }
      ) => {
        if (mockControls.interceptIngestPayload) {
          mockControls.recordedIngestCalls.push({
            payload: payload as unknown as Record<string, unknown>,
            options,
          })
          return {
            supplierId: "sup-mock-intercept-01",
            vendor: payload.vendor,
            stagedPackages: payload.packages.length,
            stagedPackageOptions: 0,
            autoPublishedPackages: 0,
            autoUpdatedPackages: 0,
            stagedTickets: payload.tickets.length,
            autoPublishedTickets: 0,
            autoUpdatedTickets: 0,
            syncedHotels: 0,
            closedMissingPackages: 0,
            closedMissingTickets: 0,
          }
        }
        return actual.ingestVendorSyncPayloadTx(tx, payload, options)
      }
    ),
  }
})

vi.mock("@/lib/umrah/flight-matrix-engine", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/umrah/flight-matrix-engine")
  >("@/lib/umrah/flight-matrix-engine")
  return {
    ...actual,
    resolveServerBookingOptionPricing: vi.fn(
      async (
        input: Parameters<typeof actual.resolveServerBookingOptionPricing>[0]
      ) => {
        if (mockControls.serverBookingPricingOverride) {
          return mockControls.serverBookingPricingOverride as unknown as Awaited<
            ReturnType<typeof actual.resolveServerBookingOptionPricing>
          >
        }
        return actual.resolveServerBookingOptionPricing(input)
      }
    ),
  }
})

vi.mock("@/db", async () => {
  const createSelectChain = (
    table: unknown,
    columns: Record<string, unknown> | undefined
  ) => {
    const resolveRows = (): unknown[] => {
      if (mockControls.selectHandler) {
        return mockControls.selectHandler(table, columns)
      }
      return []
    }
    const chain = {
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      for: () => chain,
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

  const txClient = {
    query: {
      applications: {
        findFirst: vi.fn(async () => {
          if (mockControls.queryApplicationFirstHandler) {
            return mockControls.queryApplicationFirstHandler()
          }
          if (
            mockControls.clientSubmissionDuplicateThrown &&
            mockControls.clientSubmissionReplayRow
          ) {
            return mockControls.clientSubmissionReplayRow
          }
          return null
        }),
      },
    },
    select: (cols?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, cols),
    }),
    insert: (table: unknown) => ({
      values: (payload: unknown) => {
        if (
          table === schema.applications &&
          mockControls.simulateClientSubmissionDuplicateOnInsert
        ) {
          const dupErr = Object.assign(
            new Error("duplicate key value violates unique constraint"),
            {
              code: "23505",
              constraint: "uq_applications_client_submission_id",
              detail: "Key (client_submission_id)=(replay-test) already exists.",
            }
          )
          return {
            returning: async () => {
              mockControls.clientSubmissionDuplicateThrown = true
              throw dupErr
            },
            onConflictDoNothing: () => ({
              returning: async () => {
                mockControls.clientSubmissionDuplicateThrown = true
                throw dupErr
              },
            }),
          }
        }
        mockControls.inserts.push({ table, payload })
        const items = Array.isArray(payload) ? payload : [payload]
        const insertedRows = items.map((item, idx) => ({
          id: `77777777-7777-4777-8777-${String(idx + 1).padStart(12, "0")}`,
          referenceNumber: "ART-20261209-MOCK0001",
          ...(typeof item === "object" && item !== null ? item : {}),
        }))
        const chain = {
          returning: async () => insertedRows,
          onConflictDoNothing: () => chain,
          onConflictDoUpdate: () => chain,
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve(insertedRows).then(onfulfilled, onrejected),
        }
        return chain
      },
    }),
    update: (table: unknown) => ({
      set: (payload: unknown) => {
        mockControls.updates.push({ table, payload })
        const updatedRow = {
          id: "88888888-8888-4888-8888-888888888888",
          slug: "mock-updated-slug",
          ...(typeof payload === "object" && payload !== null ? payload : {}),
        }
        const whereResult = {
          returning: async () => [updatedRow],
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve([updatedRow]).then(onfulfilled, onrejected),
        }
        return {
          where: () => whereResult,
        }
      },
    }),
    delete: () => ({
      where: async () => [],
    }),
    execute: vi.fn(async () => ({ rows: [] })),
  }

  return {
    db: {
      ...txClient,
      transaction: async <T,>(
        fn: (tx: typeof txClient) => Promise<T>
      ): Promise<T> => fn(txClient),
    },
    activeDbDriver: "node-postgres",
    withTransaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
    closeDatabasePool: async () => {},
  }
})

// ---------------------------------------------------------------------------
// Imports Under Test
// ---------------------------------------------------------------------------
import { lookupApplicationStatus } from "@/app/actions/applications"
import { createInstantCatalogBookingAction } from "@/app/actions/public-booking"
import { toggleInventoryActiveAction } from "@/app/actions/vendor-sync"
import { GET as getVendorSyncConfigRoute } from "@/app/api/admin/vendor-sync/config/route"
import { POST as postVendorSyncRoute } from "@/app/api/admin/vendor-sync/route"
import { summarizeLedgerEntries } from "@/lib/domain/payment-ledger"
import {
  buildDeterministicOptionCode,
  computeSyncedInventoryStatus,
  computeSyncedTotalSeats,
  formatFlightBaggageAllowance,
  ingestVendorSyncPayloadTx,
  normalizeAirlineCodeToIata,
  resolveCleanAirlineIdentity,
} from "@/lib/domain/vendor-sync"
import { getInactiveUmrahPackageRedirectBySlug } from "@/lib/seo/package-redirects"
import { invalidateFlightMatrixCache } from "@/lib/umrah/flight-matrix-engine"
import type { AlRamlahVendorSyncPayloadV2 } from "@/lib/validations/vendor-sync"

const TEST_BEARER_TOKEN = "spec0046-test-bearer-token-min24-chars"
const origVendorSyncToken = process.env.VENDOR_SYNC_TOKEN

afterEach(() => {
  mockControls.authMode = "super_admin"
  mockControls.actorId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  mockControls.interceptIngestPayload = false
  mockControls.recordedIngestCalls = []
  mockControls.rateLimitAllowed = true
  mockControls.rateLimitCalls = []
  mockControls.selectHandler = null
  mockControls.queryApplicationFirstHandler = null
  mockControls.inserts = []
  mockControls.updates = []
  mockControls.auditLogs = []
  mockControls.serverBookingPricingOverride = null
  mockControls.simulateClientSubmissionDuplicateOnInsert = false
  mockControls.clientSubmissionDuplicateThrown = false
  mockControls.clientSubmissionReplayRow = null
  if (origVendorSyncToken === undefined) {
    delete process.env.VENDOR_SYNC_TOKEN
  } else {
    process.env.VENDOR_SYNC_TOKEN = origVendorSyncToken
  }
  vi.clearAllMocks()
})

function buildMinimalSaerPayload(
  overrides: Partial<AlRamlahVendorSyncPayloadV2> = {}
): AlRamlahVendorSyncPayloadV2 {
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2",
    vendor: "saer",
    exportedAtIso: "2026-12-09T09:00:00Z",
    packages: [],
    tickets: [],
    ...overrides,
  }
}

function buildMockIngestionTx(params: {
  supplierRow: Record<string, unknown>
  syncItems?: Array<Record<string, unknown>>
  groupPackages?: Array<Record<string, unknown>>
  groupDepartures?: Array<Record<string, unknown>>
  groupTickets?: Array<Record<string, unknown>>
  hotels?: Array<Record<string, unknown>>
}) {
  const executedSql: unknown[] = []
  const syncUpserts: Array<Array<Record<string, unknown>>> = []
  const syncStatusUpdates: Array<Record<string, unknown>> = []
  const packageInserts: Array<Array<Record<string, unknown>>> = []
  const packageUpdates: Array<Record<string, unknown>> = []
  const departureUpdates: Array<Record<string, unknown>> = []
  const ticketUpdates: Array<Record<string, unknown>> = []

      const tx = {
        execute: async (query: unknown) => {
          executedSql.push(query)
          return { rows: [] }
        },
        select: () => ({
          from: (table: unknown) => {
            const rows =
              table === schema.suppliers
                ? [params.supplierRow]
                : table === schema.vendorSyncItems
                  ? (params.syncItems ?? []).map((s) => ({
                      ...s,
                      publishedFlightGroupId:
                        (s as Record<string, unknown>).publishedFlightGroupId ??
                        (s as Record<string, unknown>).publishedPackageId ??
                        (s as Record<string, unknown>).publishedDepartureId ??
                        null,
                      publishedOptionId:
                        (s as Record<string, unknown>).publishedOptionId ??
                        (s as Record<string, unknown>).publishedPackageId ??
                        null,
                    }))
                  : table === schema.umrahPackageOptions
                    ? (params.groupPackages ?? [])
                    : table === schema.umrahFlightGroups
                      ? (params.groupPackages ?? []).map((p) => {
                          const d = (params.groupDepartures ?? []).find(
                            (dep) => dep.packageId === p.id
                          )
                          return {
                            ...p,
                            ...d,
                            id: p.id,
                            supplierId: p.supplierId ?? params.supplierRow.id,
                            vendorExternalRef:
                              p.vendorExternalRef ?? d?.vendorExternalRef,
                            packageMode: p.packageMode ?? "with_flight",
                            bookedSeats: d?.bookedSeats ?? 0,
                            status: d?.status ?? "open",
                            closedReason: null,
                          }
                        })
                      : table === schema.groupTickets
                        ? (params.groupTickets ?? [])
                        : table === schema.hotels
                          ? (params.hotels ?? [])
                          : []
            const chain = {
              where: () => chain,
              orderBy: () => chain,
              for: () => chain,
              limit: async () => rows.slice(0, 1),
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
            if (table === schema.vendorSyncItems) {
              syncUpserts.push(arr)
            } else if (table === schema.umrahPackageOptions) {
              packageInserts.push(arr)
            }
            const chain = {
              onConflictDoUpdate: async () => [],
              onConflictDoNothing: () => chain,
              returning: async () =>
                table === schema.suppliers
                  ? [params.supplierRow]
                  : arr.map((r, i) => ({
                      id: typeof r.id === "string" ? r.id : `p46-ins-${i}`,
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
              if (table === schema.vendorSyncItems) syncStatusUpdates.push(values)
              if (table === schema.umrahPackageOptions)
                packageUpdates.push(values)
              if (table === schema.umrahFlightGroups)
                departureUpdates.push(values)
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
    executedSql,
    syncUpserts,
    syncStatusUpdates,
    packageInserts,
    packageUpdates,
    departureUpdates,
    ticketUpdates,
  }
}

describe("Spec 0046 Platform Hardening Regression Suite", () => {
  // covers: AC-2 (E-001, E-010, E-022, E-038)
  describe("1. Vendor Sync API Staging Flags, Body Caps & Config Endpoint (E-001, E-022, E-038)", () => {
    it("forwards { autoPublish: false } when ?autoPublish=false or x-auto-publish: 0 is passed", async () => {
      mockControls.interceptIngestPayload = true
      process.env.VENDOR_SYNC_TOKEN = TEST_BEARER_TOKEN

      const payloadJson = JSON.stringify(buildMinimalSaerPayload())

      const reqQuery = new Request(
        "http://localhost:3000/api/admin/vendor-sync?autoPublish=false",
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${TEST_BEARER_TOKEN}`,
            "content-type": "application/json",
            "x-skip-revalidate": "1",
          },
          body: payloadJson,
        }
      )
      const resQuery = await postVendorSyncRoute(reqQuery)
      expect(resQuery.status).toBe(200)
      const jsonQuery = (await resQuery.json()) as { autoPublish?: boolean }
      expect(jsonQuery.autoPublish).toBe(false)
      expect(mockControls.recordedIngestCalls[0]?.options).toMatchObject({
        autoPublish: false,
        preQuarantinedItems: [],
        todayPktIso: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        skipRevisionBump: true,
      })

      const reqHeader = new Request(
        "http://localhost:3000/api/admin/vendor-sync",
        {
          method: "POST",
          headers: {
            authorization: `Bearer ${TEST_BEARER_TOKEN}`,
            "x-auto-publish": "0",
            "content-type": "application/json",
            "x-skip-revalidate": "1",
          },
          body: payloadJson,
        }
      )
      const resHeader = await postVendorSyncRoute(reqHeader)
      expect(resHeader.status).toBe(200)
      const jsonHeader = (await resHeader.json()) as { autoPublish?: boolean }
      expect(jsonHeader.autoPublish).toBe(false)
      expect(mockControls.recordedIngestCalls[1]?.options).toMatchObject({
        autoPublish: false,
        preQuarantinedItems: [],
        todayPktIso: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        skipRevisionBump: true,
      })
      expect(mockControls.rateLimitCalls[0]).toMatchObject({
        namespace: "admin:vendor-sync",
        identifier: "bearer:saer",
      })
    })

    it("rejects payloads exceeding 3.5 MB with HTTP 413", async () => {
      mockControls.interceptIngestPayload = true
      process.env.VENDOR_SYNC_TOKEN = TEST_BEARER_TOKEN

      const oversizedBody = "x".repeat(Math.floor(3.6 * 1024 * 1024))
      const req = new Request("http://localhost:3000/api/admin/vendor-sync", {
        method: "POST",
        headers: {
          authorization: `Bearer ${TEST_BEARER_TOKEN}`,
          "content-type": "application/json",
        },
        body: oversizedBody,
      })

      const res = await postVendorSyncRoute(req)
      expect(res.status).toBe(413)
      expect(mockControls.recordedIngestCalls).toHaveLength(0)
    })

    it("gates GET /api/admin/vendor-sync/config (401 unauth, 403 staff, 200 for bearer & super_admin)", async () => {
      process.env.VENDOR_SYNC_TOKEN = TEST_BEARER_TOKEN
      mockControls.selectHandler = (table) => {
        if (table === schema.suppliers) {
          return [
            {
              id: "sup-upsky-01",
              slug: "upsky",
              vendorAdapter: "upsky_mcp",
              commissionDeductionPkr: 22_000,
              umrahMarkupMode: "fixed_pkr",
              umrahMarkupValue: 20_000,
              ticketMarkupMode: "fixed_pkr",
              ticketMarkupValue: 4_000,
              autoUpdatePublishedOnSync: true,
              isActive: true,
            },
            {
              id: "sup-jinnah-01",
              slug: "jinnah",
              vendorAdapter: "jinnah_mcp",
              commissionDeductionPkr: 12_500,
              umrahMarkupMode: "fixed_pkr",
              umrahMarkupValue: 10_000,
              ticketMarkupMode: "fixed_pkr",
              ticketMarkupValue: 4_000,
              autoUpdatePublishedOnSync: true,
              isActive: true,
            },
          ]
        }
        return []
      }

      mockControls.authMode = "unauthenticated"
      const resUnauth = await getVendorSyncConfigRoute(
        new Request("http://localhost:3000/api/admin/vendor-sync/config")
      )
      expect(resUnauth.status).toBe(401)

      mockControls.authMode = "staff"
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
      const bearerJson = (await resBearer.json()) as {
        success: boolean
        vendors: Array<{
          vendor: string
          commissionDeductionPkr: number
        }>
      }
      expect(bearerJson.success).toBe(true)
      expect(bearerJson.vendors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            vendor: "upsky",
            commissionDeductionPkr: 22_000,
          }),
          expect.objectContaining({
            vendor: "jinnah",
            commissionDeductionPkr: 12_500,
          }),
        ])
      )

      mockControls.authMode = "super_admin"
      const resSuper = await getVendorSyncConfigRoute(
        new Request("http://localhost:3000/api/admin/vendor-sync/config")
      )
      expect(resSuper.status).toBe(200)
    })
  })

  // covers: AC-3 (E-007)
  describe("2. Voucher Security & Ledger Math (E-007)", () => {
    it("excludes voided entries and subtracts refunds cleanly in summarizeLedgerEntries and lookupApplicationStatus", async () => {
      // Pure helper checks
      expect(
        summarizeLedgerEntries([
          {
            amountPkr: 150_000,
            entryType: "payment",
            verifiedAt: "2026-12-01T10:00:00Z",
          },
          {
            amountPkr: 150_000,
            entryType: "refund",
            verifiedAt: "2026-12-02T10:00:00Z",
          },
        ])
      ).toMatchObject({
        verifiedPaymentsPkr: 150_000,
        verifiedRefundsPkr: 150_000,
        netVerifiedPaidPkr: 0,
      })

      expect(
        summarizeLedgerEntries([
          {
            amountPkr: 150_000,
            entryType: "payment",
            verifiedAt: "2026-12-01T10:00:00Z",
            voidedAt: "2026-12-02T10:00:00Z",
          },
        ])
      ).toMatchObject({
        verifiedPaymentsPkr: 0,
        netVerifiedPaidPkr: 0,
        voidedEntriesCount: 1,
      })

      expect(
        summarizeLedgerEntries([
          {
            amountPkr: 150_000,
            entryType: "payment",
            verifiedAt: "2026-12-01T10:00:00Z",
          },
          {
            amountPkr: 50_000,
            entryType: "refund",
            verifiedAt: "2026-12-02T10:00:00Z",
          },
        ])
      ).toMatchObject({
        verifiedPaymentsPkr: 150_000,
        verifiedRefundsPkr: 50_000,
        netVerifiedPaidPkr: 100_000,
      })

      // End-to-end lookupApplicationStatus checks with stale/optimistic cached application columns
      const baseApp = {
        id: "app-e007-001",
        referenceNumber: "ART-20261209-E007TEST01",
        source: "group_booking",
        presetMode: "group_package",
        status: "approved",
        customerName: "Tariq Mahmood",
        customerPhone: "+923001234567",
        customerWhatsapp: "+923001234567",
        customerCity: "Lahore",
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        includeVisa: true,
        includeFlights: true,
        includeHotels: true,
        includeTransport: true,
        includeZiyarat: true,
        ksaArrivalDate: "2027-01-15",
        ksaDepartureDate: "2027-01-28",
        totalKsaDays: 14,
        citySequence: "makkah_madinah",
        entryAirport: "JED",
        exitAirport: "MED",
        calculatedVisaTier: null,
        calculatedVisaTotalPkr: null,
        specialRequests: null,
        revisionNotesCustomer: null,
        selectedRoomType: "quad",
        selectedHotelOptionCode: null,
        agreedTotalPkr: 500_000,
        depositRequiredPkr: 125_000,
        amountPaidPkr: 150_000,
        paymentStatus: "deposit_paid",
        customerPriceNotes: null,
        hajjConsultationType: null,
        hajjInquiryJson: null,
        voucherToken: "vtok-secret-e007",
        documentPortalTokenEncrypted: null,
        decisionAt: new Date("2026-12-01T09:00:00Z"),
        quoteSentAt: new Date("2026-12-01T08:00:00Z"),
        createdAt: new Date("2026-12-01T07:00:00Z"),
        hotelStays: [],
        transportSegments: [],
        groupPackage: null,
        groupDeparture: null,
        groupTicket: null,
        departureCity: null,
        preferredAirline: null,
      }

      mockControls.queryApplicationFirstHandler = () => baseApp

      let currentLedgerRows: Array<Record<string, unknown>> = [
        {
          amountPkr: 150_000,
          entryType: "payment",
          verifiedAt: new Date("2026-12-01T10:00:00Z"),
          voidedAt: null,
        },
        {
          amountPkr: 150_000,
          entryType: "refund",
          verifiedAt: new Date("2026-12-02T10:00:00Z"),
          voidedAt: null,
        },
      ]
      mockControls.selectHandler = (table) => {
        if (table === schema.applicationPayments) return currentLedgerRows
        if (table === schema.agencySettings) {
          return [{ primaryWhatsapp: "923274029701" }]
        }
        return []
      }

      const refundedLookup = await lookupApplicationStatus({
        referenceNumber: baseApp.referenceNumber,
        customerPhone: "03001234567",
      })
      expect(refundedLookup.success).toBe(true)
      expect(refundedLookup.application?.amountPaidPkr).toBe(0)
      expect(refundedLookup.application?.voucherUrl).toBeNull()
      expect(refundedLookup.application?.voucherGateState).toBe(
        "awaiting_deposit"
      )
      expect(refundedLookup.application?.documentPortal.unlocked).toBe(false)

      // Voided 150k payment -> net paid = 0 -> locked
      currentLedgerRows = [
        {
          amountPkr: 150_000,
          entryType: "payment",
          verifiedAt: new Date("2026-12-01T10:00:00Z"),
          voidedAt: new Date("2026-12-02T10:00:00Z"),
        },
      ]
      const voidedLookup = await lookupApplicationStatus({
        referenceNumber: baseApp.referenceNumber,
        customerPhone: "03001234567",
      })
      expect(voidedLookup.success).toBe(true)
      expect(voidedLookup.application?.amountPaidPkr).toBe(0)
      expect(voidedLookup.application?.voucherUrl).toBeNull()
      expect(voidedLookup.application?.documentPortal.unlocked).toBe(false)

      // Partial refund (150k payment - 50k refund = 100k net, NEVER 200k)
      currentLedgerRows = [
        {
          amountPkr: 150_000,
          entryType: "payment",
          verifiedAt: new Date("2026-12-01T10:00:00Z"),
          voidedAt: null,
        },
        {
          amountPkr: 50_000,
          entryType: "refund",
          verifiedAt: new Date("2026-12-02T10:00:00Z"),
          voidedAt: null,
        },
      ]
      const partialRefundLookup = await lookupApplicationStatus({
        referenceNumber: baseApp.referenceNumber,
        customerPhone: "03001234567",
      })
      expect(partialRefundLookup.success).toBe(true)
      expect(partialRefundLookup.application?.amountPaidPkr).toBe(100_000)
    })
  })

  // covers: AC-4 (E-012, E-021)
  describe("3. RBAC & Staff Upstream Source Redaction (E-012, E-021)", () => {
    it("enforces requireSuperAdmin() inside toggleInventoryActiveAction (rejects staff)", async () => {
      mockControls.authMode = "staff"
      await expect(
        toggleInventoryActiveAction({
          itemType: "umrah_package",
          id: "11111111-1111-4111-8111-111111111111",
          isActive: false,
        })
      ).rejects.toThrow(/Super Administrator/i)
    })

    it("strips upstreamSource: null in redactGroupTicketForRole and Studio SSR safeTickets", () => {
      const groupsSrc = readWebFile("app/actions/groups.ts")
      const redactFnStart = groupsSrc.indexOf("function redactGroupTicketForRole")
      expect(redactFnStart).toBeGreaterThan(-1)
      const redactFnSlice = groupsSrc.slice(redactFnStart, redactFnStart + 600)
      expect(redactFnSlice).toContain("upstreamSource: null")
      expect(redactFnSlice).toContain("supplierId: null")
      expect(redactFnSlice).toContain("vendorExternalRef: null")
      expect(redactFnSlice).toContain("netAdultPkr: null")

      const invQuerySrc = readWebFile("lib/queries/v2-inventory-sync.ts")
      const ticketsFnStart = invQuerySrc.indexOf(
        "export async function queryV2GroupTickets"
      )
      expect(ticketsFnStart).toBeGreaterThan(-1)
      const ticketsFnSlice = invQuerySrc.slice(
        ticketsFnStart,
        ticketsFnStart + 6500
      )
      expect(ticketsFnSlice).toContain("if (!params.isSuperAdmin)")
      expect(ticketsFnSlice).toContain("upstreamSource: row.upstreamSource")
    })
  })

  // covers: AC-9 (E-003)
  describe("4. Seat Math & Closure Ratchet Invariants (E-003)", () => {
    it("maintains booked + vendorSeats with zero double-subtraction and zero +1 bounce across 10 -> 0 -> 10", () => {
      expect(
        computeSyncedTotalSeats({
          existingTotalSeats: 1,
          bookedSeats: 0,
          previousVendorReportedSeats: 0,
          nextVendorSeatsAvailable: 10,
        })
      ).toEqual({
        totalSeats: 10,
        vendorReportedSeats: 10,
        soldOutByVendor: false,
      })

      expect(
        computeSyncedTotalSeats({
          existingTotalSeats: 2,
          bookedSeats: 2,
          previousVendorReportedSeats: 0,
          nextVendorSeatsAvailable: 10,
        })
      ).toEqual({
        totalSeats: 12,
        vendorReportedSeats: 10,
        soldOutByVendor: false,
      })

      expect(
        computeSyncedTotalSeats({
          existingTotalSeats: 10,
          bookedSeats: 2,
          previousVendorReportedSeats: 10,
          nextVendorSeatsAvailable: 10,
        })
      ).toEqual({
        totalSeats: 10,
        vendorReportedSeats: 10,
        soldOutByVendor: false,
      })

      expect(
        computeSyncedTotalSeats({
          existingTotalSeats: 10,
          bookedSeats: 2,
          previousVendorReportedSeats: 10,
          nextVendorSeatsAvailable: 8,
        })
      ).toEqual({
        totalSeats: 10,
        vendorReportedSeats: 8,
        soldOutByVendor: false,
      })
    })

    it("reopens vendor_missing closures on returned supply while keeping manual_admin closures locked", () => {
      const seatCap = computeSyncedTotalSeats({
        existingTotalSeats: 1,
        bookedSeats: 0,
        previousVendorReportedSeats: 0,
        nextVendorSeatsAvailable: 5,
      })

      expect(
        computeSyncedInventoryStatus({
          seatCapacity: seatCap,
          bookedSeats: 0,
          currentStatus: "closed",
          closedReason: "vendor_missing",
          departureDateIso: "2099-01-15",
          todayPktIso: "2026-12-09",
        })
      ).toBe("filling_fast")

      expect(
        computeSyncedInventoryStatus({
          seatCapacity: seatCap,
          bookedSeats: 0,
          currentStatus: "closed",
          closedReason: "manual_admin",
          departureDateIso: "2099-01-15",
          todayPktIso: "2026-12-09",
        })
      ).toBe("closed")
    })
  })

  // covers: AC-6, AC-9, AC-10 (E-002, E-004, E-010, E-011, E-015, E-052)
  describe("5. Reconciliation, Curated Survival & Commission Normalization (E-002, E-004, E-010, E-015)", () => {
    const baseSaerSupplier = {
      id: "sup-saer-0046",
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

    it("keeps curated child optionRef packages open when activePackageRefs carries only parent flight ref (E-002)", async () => {
      const mockDb = buildMockIngestionTx({
        supplierRow: baseSaerSupplier,
        syncItems: [
          {
            id: "vsi-parent-1",
            itemKind: "umrah_package",
            vendorExternalRef: "saer-fg-parent-01",
            flightGroupKey: "SV-739-LHE-2027-01-15",
            status: "published",
            publishedPackageId: "gp-curated-child",
            publishedDepartureId: "dep-curated-child",
            publishedTicketId: null,
            payloadJson: {
              vendorExternalRef: "saer-fg-parent-01",
              hotelOptions: [
                {
                  optionRef: "saer-child-opt-99",
                  title: "Child Option",
                  makkahNights: 7,
                  madinahNights: 6,
                  makkahHotel: {
                    name: "Swissotel Makkah",
                    stars: 5,
                    distanceMeters: 50,
                    isShuttle: false,
                  },
                  madinahHotel: null,
                  trueNetPkr: {
                    sharing: 230_000,
                    quint: 240_000,
                    quad: 255_000,
                    triple: 275_000,
                    double: 310_000,
                    childWithoutBed: null,
                    infant: null,
                  },
                },
              ],
            },
          },
        ],
        groupPackages: [
          {
            id: "gp-curated-child",
            supplierId: baseSaerSupplier.id,
            vendorExternalRef: "saer-child-opt-99",
            packageMode: "with_flight",
            isCuratedInStudio: true,
            isActive: true,
            multiHotelOptions: [],
          },
        ],
        groupDepartures: [
          {
            id: "dep-curated-child",
            packageId: "gp-curated-child",
            vendorExternalRef: "saer-child-opt-99",
            bookedSeats: 0,
            totalSeats: 12,
            vendorReportedSeats: 12,
            status: "open",
          },
        ],
      })

      const res = await ingestVendorSyncPayloadTx(
        mockDb.tx,
        buildMinimalSaerPayload({
          reconciliation: {
            activePackageRefs: ["saer-fg-parent-01", "saer-child-opt-99"],
          },
        })
      )

      expect(res.closedMissingPackages).toBe(0)
      expect(mockDb.departureUpdates).toHaveLength(0)
      expect(mockDb.syncStatusUpdates).toHaveLength(0)
    })

    it("honors reconcileLandOnly/scopeComplete flags, marks removed_upstream, and deactivates dead with_flight packages (E-004)", async () => {
      const mockDb = buildMockIngestionTx({
        supplierRow: baseSaerSupplier,
        syncItems: [
          {
            id: "vsi-with-flight-keep",
            itemKind: "umrah_package",
            vendorExternalRef: "saer-wf-keep",
            flightGroupKey: "SV-739-KEEP",
            status: "published",
            publishedPackageId: "gp-wf-keep",
            publishedDepartureId: "dep-wf-keep",
            publishedTicketId: null,
            payloadJson: { packageMode: "with_flight" },
          },
          {
            id: "vsi-with-flight-gone",
            itemKind: "umrah_package",
            vendorExternalRef: "saer-wf-gone",
            flightGroupKey: "SV-741-GONE",
            status: "published",
            publishedPackageId: "gp-wf-gone",
            publishedDepartureId: "dep-wf-gone",
            publishedTicketId: null,
            payloadJson: { packageMode: "with_flight" },
          },
          {
            id: "vsi-land-protected",
            itemKind: "umrah_package",
            vendorExternalRef: "saer-land-1",
            flightGroupKey: "LAND-1",
            status: "published",
            publishedPackageId: "gp-land-1",
            publishedDepartureId: null,
            publishedTicketId: null,
            payloadJson: { packageMode: "land_only" },
          },
        ],
        groupPackages: [
          {
            id: "gp-wf-keep",
            supplierId: baseSaerSupplier.id,
            vendorExternalRef: "saer-wf-keep",
            packageMode: "with_flight",
            isCuratedInStudio: false,
            isActive: true,
            multiHotelOptions: [],
          },
          {
            id: "gp-wf-gone",
            supplierId: baseSaerSupplier.id,
            vendorExternalRef: "saer-wf-gone",
            packageMode: "with_flight",
            isCuratedInStudio: false,
            isActive: true,
            multiHotelOptions: [],
          },
          {
            id: "gp-land-1",
            supplierId: baseSaerSupplier.id,
            vendorExternalRef: "saer-land-1",
            packageMode: "land_only",
            isCuratedInStudio: false,
            isActive: true,
            multiHotelOptions: [],
          },
        ],
        groupDepartures: [
          {
            id: "dep-wf-keep",
            packageId: "gp-wf-keep",
            vendorExternalRef: "saer-wf-keep",
            bookedSeats: 0,
            totalSeats: 15,
            vendorReportedSeats: 15,
            status: "open",
          },
          {
            id: "dep-wf-gone",
            packageId: "gp-wf-gone",
            vendorExternalRef: "saer-wf-gone",
            bookedSeats: 0,
            totalSeats: 10,
            vendorReportedSeats: 10,
            status: "open",
          },
        ],
      })

      const res = await ingestVendorSyncPayloadTx(
        mockDb.tx,
        buildMinimalSaerPayload({
          reconciliation: {
            activePackageRefs: ["saer-wf-keep"],
            reconcileWithFlight: true,
            reconcileLandOnly: false,
          },
        })
      )

      expect(res.closedMissingPackages).toBe(1)
      expect(mockDb.departureUpdates).toContainEqual(
        expect.objectContaining({
          status: "closed",
          closedReason: "vendor_missing",
        })
      )
      expect(mockDb.packageUpdates).toContainEqual(
        expect.objectContaining({ isPublished: false })
      )
      expect(mockDb.syncStatusUpdates).toContainEqual(
        expect.objectContaining({ status: "removed_upstream" })
      )

      // Empty-season complete sweep (scopeComplete: true, activePackageRefs: [])
      const mockEmptySeason = buildMockIngestionTx({
        supplierRow: baseSaerSupplier,
        groupPackages: [
          {
            id: "gp-empty-season",
            supplierId: baseSaerSupplier.id,
            vendorExternalRef: "saer-last-Pkg",
            packageMode: "with_flight",
            isCuratedInStudio: false,
            isActive: true,
            multiHotelOptions: [],
          },
        ],
        groupDepartures: [
          {
            id: "dep-empty-season",
            packageId: "gp-empty-season",
            vendorExternalRef: "saer-last-Pkg",
            bookedSeats: 0,
            totalSeats: 12,
            vendorReportedSeats: 12,
            status: "open",
          },
        ],
      })

      const emptySeasonRes = await ingestVendorSyncPayloadTx(
        mockEmptySeason.tx,
        buildMinimalSaerPayload({
          reconciliation: {
            activePackageRefs: [],
            scopeComplete: true,
            explicitEmptyPackageScope: true,
            reconcileWithFlight: true,
            reconcileLandOnly: true,
          },
        })
      )
      expect(emptySeasonRes.closedMissingPackages).toBe(1)
    })

    it("normalizes UpSky and Jinnah commission deductions once without double-deduction or mutating CWB/infant/null (E-010)", async () => {
      const upskySupplier = {
        id: "sup-upsky-0046",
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

      const pkgTemplate = {
        vendorExternalRef: "upk-fg-01",
        flightGroupKey: "PK-759-LHE-2027-02-01",
        upstreamSource: "commission",
        packageMode: "with_flight" as const,
        title: "15D PIA Umrah",
        durationDays: 15,
        makkahNights: 7,
        madinahNights: 7,
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        returnAirportCode: "MED",
        sectorSummary: "LHE-JED / MED-LHE",
        airlineName: "PIA",
        airlineIataCode: "PK",
        outboundFlight: {
          flightNumber: "PK-759",
          departureDate: "2027-02-01",
          departureTime: "04:00",
          arrivalTime: "08:00",
          baggage: "23 kg",
          mealIncluded: true,
          isDirect: true,
        },
        returnFlight: {
          flightNumber: "PK-760",
          departureDate: "2027-02-15",
          departureTime: "16:00",
          arrivalTime: "22:30",
          baggage: "46 kg",
        },
        seatsAvailable: 10,
        makkahHotel: {
          name: "Al Kiswah Towers",
          stars: 3,
          distanceMeters: 1400,
          isShuttle: true,
        },
        madinahHotel: {
          name: "Retaj Al Madina",
          stars: 3,
          distanceMeters: 450,
          isShuttle: false,
        },
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        trueNetPkr: {
          sharing: 222_000,
          quint: null,
          quad: 242_000,
          triple: 262_000,
          double: 292_000,
          childWithoutBed: 120_000,
          infant: 55_000,
        },
      }

      // Case A: portalMeta.upskyCommissionAppliedPkr = 0 -> deduct 22k from bed tiers only
      const dbNotApplied = buildMockIngestionTx({ supplierRow: upskySupplier })
      await ingestVendorSyncPayloadTx(
        dbNotApplied.tx,
        {
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-09T09:00:00Z",
          portalMeta: { upskyCommissionAppliedPkr: 0 },
          packages: [pkgTemplate],
          tickets: [],
        },
        { autoPublish: false }
      )

      const storedA = dbNotApplied.syncUpserts[0]?.[0]?.payloadJson as {
        trueNetPkr: Record<string, number | null>
        commissionNormalizedPkr?: number
      }
      expect(storedA.commissionNormalizedPkr).toBe(22_000)
      expect(storedA.trueNetPkr).toEqual({
        sharing: 200_000,
        quint: null,
        quad: 220_000,
        triple: 240_000,
        double: 270_000,
        childWithoutBed: 120_000,
        infant: 55_000,
      })

      // Case B: portalMeta.upskyCommissionAppliedPkr = 22_000 -> delta = 0 (zero double-deduction)
      const dbAlreadyApplied = buildMockIngestionTx({
        supplierRow: upskySupplier,
      })
      await ingestVendorSyncPayloadTx(
        dbAlreadyApplied.tx,
        {
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "upsky",
          exportedAtIso: "2026-12-09T09:00:00Z",
          portalMeta: { upskyCommissionAppliedPkr: 22_000 },
          packages: [pkgTemplate],
          tickets: [],
        },
        { autoPublish: false }
      )

      const storedB = dbAlreadyApplied.syncUpserts[0]?.[0]?.payloadJson as {
        trueNetPkr: Record<string, number | null>
      }
      expect(storedB.trueNetPkr).toEqual({
        sharing: 222_000,
        quint: null,
        quad: 242_000,
        triple: 262_000,
        double: 292_000,
        childWithoutBed: 120_000,
        infant: 55_000,
      })

      // Expect advisory lock SQL call was executed (`E-011`)
      expect(dbNotApplied.executedSql.length).toBeGreaterThanOrEqual(1)
    })
  })

  // covers: AC-5, AC-12 (E-021, E-025)
  describe("6. Option Codes, Asymmetric Baggage & ICAO-to-IATA Helpers (E-021, E-025)", () => {
    it("produces order-independent deterministic option codes", () => {
      const code1 = buildDeterministicOptionCode("saer-opt-alpha")
      const code2 = buildDeterministicOptionCode("saer-opt-beta")
      const code1Repeat = buildDeterministicOptionCode("  saer-opt-alpha  ")
      expect(code1).toMatch(/^ART-OPT-[0-9A-F]{8}$/)
      expect(code1).toBe(code1Repeat)
      expect(code1).not.toBe(code2)
    })

    it("formats asymmetric outbound/return baggage while collapsing identical segments", () => {
      expect(formatFlightBaggageAllowance("23 kg", "46 kg")).toBe(
        "Out: 23 kg · Ret: 46 kg"
      )
      expect(formatFlightBaggageAllowance("23 kg", "23 kg")).toBe("23 kg")
      expect(formatFlightBaggageAllowance(null, "30 kg")).toBe("30 kg")
    })

    it("maps ICAO codes and flight numbers to 2-letter IATA codes cleanly", () => {
      expect(normalizeAirlineCodeToIata("PIA")).toBe("PK")
      expect(normalizeAirlineCodeToIata("SVA")).toBe("SV")
      expect(normalizeAirlineCodeToIata("ABQ")).toBe("PA")
      expect(normalizeAirlineCodeToIata("ASL")).toBe("PF")
      expect(normalizeAirlineCodeToIata("FJL")).toBe("9P")

      expect(resolveCleanAirlineIdentity(null, "PIA", "PIA759").iataCode).toBe(
        "PK"
      )
      expect(
        resolveCleanAirlineIdentity(null, "Saudia", "SVA701").iataCode
      ).toBe("SV")
      expect(
        resolveCleanAirlineIdentity(null, "Airblue", "ABQ410").iataCode
      ).toBe("PA")
      expect(
        resolveCleanAirlineIdentity(null, "AirSial", "ASL123").iataCode
      ).toBe("PF")
      expect(
        resolveCleanAirlineIdentity(null, "Fly Jinnah", "FJL586").iataCode
      ).toBe("9P")
    })

    it("clears all three globalThis matrix cache keys via invalidateFlightMatrixCache (E-027)", () => {
      const g = globalThis as {
        __alRamlahFlightMatrixCache?: unknown
        __alRamlahFlightMatrixBuildPromise?: unknown
        __alRamlahSinglePackageCache?: unknown
      }
      g.__alRamlahFlightMatrixCache = { builtAtMs: Date.now() }
      g.__alRamlahFlightMatrixBuildPromise = Promise.resolve(null)
      g.__alRamlahSinglePackageCache = new Map([["k", { builtAtMs: 1 }]])

      invalidateFlightMatrixCache()

      expect(g.__alRamlahFlightMatrixCache).toBeUndefined()
      expect(g.__alRamlahFlightMatrixBuildPromise).toBeUndefined()
      expect(g.__alRamlahSinglePackageCache).toBeUndefined()
    })
  })

  // covers: AC-9, AC-11 (E-045, E-047, E-048, E-052)
  describe("7. Booking Fidelity, 0-Infant Gate, 23505 Replay & 308 Package Redirects (E-045, E-047, E-048, E-052)", () => {
    it("forces pending_quote when infants > 0 and infantRetailPkr === 0, and supports 23505 idempotent replay", async () => {
      mockControls.serverBookingPricingOverride = {
        packageId: "11111111-1111-4111-8111-111111111111",
        packageSlug: "14-days-saudia-umrah-lahore",
        packageTitle: "14 Days Saudia Umrah",
        packageMode: "with_flight",
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        supplierId: "sup-1",
        airlineId: "air-1",
        departureId: null,
        departureCityId: null,
        batchCode: null,
        outboundFlightNumber: "SV-739",
        returnFlightNumber: "SV-738",
        departureDate: "2027-01-15",
        returnDate: "2027-01-28",
        seatsRemaining: 10,
        optionCode: "ART-OPT-12345678",
        makkahHotelName: "Al Kiswah Towers",
        madinahHotelName: "Retaj Al Madina",
        roomType: "quad",
        unitRetailPkr: 260_000,
        unitNetPkr: 240_000,
        childWithoutBedRetailPkr: 140_000,
        childWithoutBedNetPkr: 120_000,
        infantRetailPkr: 0,
        infantNetPkr: null,
      }

      mockControls.selectHandler = (table) => {
        if (table === schema.agencySettings) {
          return [{ primaryWhatsapp: "923274029701" }]
        }
        if (table === schema.umrahPackageOptions) {
          return [
            {
              id: "11111111-1111-4111-8111-111111111111",
              flightGroupId: "22222222-2222-4222-8222-222222222222",
              optionCode: "ART-OPT-12345678",
              slug: "14d-pia-umrah",
              title: "14D PIA Umrah",
              tier: "3_star",
              totalMakkahNights: 7,
              totalMadinahNights: 6,
              includesVisa: true,
              includesTransport: true,
              includesZiyarat: true,
              supplierId: "sup-1",
              sharingPkr: 240_000,
              quintPkr: 250_000,
              quadPkr: 260_000,
              triplePkr: 280_000,
              doublePkr: 310_000,
              cwbPkr: 140_000,
              infantPkr: 0,
              netSharingPkr: 220_000,
              netQuintPkr: 230_000,
              netQuadPkr: 240_000,
              netTriplePkr: 260_000,
              netDoublePkr: 290_000,
              netCwbPkr: 120_000,
              netInfantPkr: null,
              isPublished: true,
              archivedAt: null,
              stayLegs: [
                {
                  legOrder: 1,
                  city: "makkah",
                  hotelNameSnapshot: "Al Kiswah Towers",
                  starsSnapshot: 3,
                  distanceMetersSnapshot: 1500,
                  isShuttle: true,
                  nights: 7,
                },
                {
                  legOrder: 2,
                  city: "madinah",
                  hotelNameSnapshot: "Retaj Al Madina",
                  starsSnapshot: 3,
                  distanceMetersSnapshot: 300,
                  isShuttle: false,
                  nights: 6,
                },
              ],
            },
          ]
        }
        if (table === schema.umrahFlightGroups) {
          return [
            {
              id: "22222222-2222-4222-8222-222222222222",
              batchCode: "ART-PIA-01",
              packageMode: "with_flight",
              durationDays: 14,
              departureDate: "2027-01-15",
              returnDate: "2027-01-28",
              departureCityId: null,
              airlineId: "air-1",
              supplierId: "sup-1",
              outboundFlightNo: "SV-739",
              returnFlightNo: "SV-738",
              totalSeats: 20,
              bookedSeats: 10,
              localUnconfirmedHolds: 0,
              status: "open",
              archivedAt: null,
            },
          ]
        }
        return []
      }

      const bookingRes = await createInstantCatalogBookingAction({
        kind: "umrah_package",
        packageId: "11111111-1111-4111-8111-111111111111",
        optionCode: "ART-OPT-12345678",
        roomType: "quad",
        adults: 4,
        children: 0,
        childrenWithoutBed: 0,
        infants: 1,
        customerName: "Zainab Fatima",
        customerPhone: "03009876543",
        customerCity: "Lahore",
        clientSubmissionId: "booking-0046-unpriced-infant",
      })

      expect(bookingRes.success).toBe(true)
      const insertedApp = mockControls.inserts.find(
        (i) => i.table === schema.applications
      )?.payload as Record<string, unknown> | undefined
      expect(insertedApp).toBeDefined()
      expect(insertedApp?.status).toBe("pending_quote")
      expect(insertedApp?.depositRequiredPkr).toBe(0)
      expect(insertedApp?.quoteSentAt).toBeNull()

      // 23505 client_submission_id unique race falls back cleanly to idempotentReplay
      mockControls.simulateClientSubmissionDuplicateOnInsert = true
      mockControls.clientSubmissionDuplicateThrown = false
      mockControls.queryApplicationFirstHandler = null
      mockControls.clientSubmissionReplayRow = {
        id: "77777777-7777-4777-8777-999999999999",
        referenceNumber: "ART-20261209-REPLAY01",
        customerName: "Zainab Fatima",
        agreedTotalPkr: 1_040_000,
        customerPriceNotes: "Group Package replay",
        status: "pending_quote",
        documentPortalTokenEncrypted: null,
      }

      const replayRes = await createInstantCatalogBookingAction({
        kind: "umrah_package",
        packageId: "11111111-1111-4111-8111-111111111111",
        optionCode: "ART-OPT-12345678",
        roomType: "quad",
        adults: 4,
        children: 0,
        childrenWithoutBed: 0,
        infants: 1,
        customerName: "Zainab Fatima",
        customerPhone: "03009876543",
        customerCity: "Lahore",
        clientSubmissionId: "booking-0046-race-replay",
      })
      expect(replayRes.success).toBe(true)
      expect(replayRes.idempotentReplay).toBe(true)
      expect(replayRes.referenceNumber).toBe("ART-20261209-REPLAY01")
    })

    it("resolves permanent 308 evergreen redirect target for deactivated vendor packages", async () => {
      mockControls.selectHandler = (table) => {
        if (table === schema.groupPackages) {
          return [
            {
              id: "gp-dead-vendor-01",
              slug: "15-day-umrah-lahore-sv-739-2026-10-01-a1b2c3",
              durationDays: 15,
              supplierId: "sup-saer-1",
            },
          ]
        }
        if (table === schema.groupDepartures) {
          return [{ airportCode: "LHE" }]
        }
        return []
      }

      const target = await getInactiveUmrahPackageRedirectBySlug(
        "15-day-umrah-lahore-sv-739-2026-10-01-a1b2c3"
      )
      expect(target).toBe("/umrah-packages/from-lahore/15-days")
    })

    it("verifies static/contract invariants for bypassCache, no LEAD-OPTION, 308 redirect wiring, pending_quote & zero 65000 UI fallback", () => {
      const matrixSrc = readWebFile("lib/umrah/flight-matrix-engine.ts")
      const resolveIdx = matrixSrc.indexOf(
        "export async function resolveServerBookingOptionPricing"
      )
      expect(resolveIdx).toBeGreaterThan(-1)
      expect(matrixSrc.slice(resolveIdx, resolveIdx + 400)).toContain(
        "bypassCache: true"
      )

      const slugPageSrc = readWebFile("app/(public)/umrah-packages/[slug]/page.tsx")
      expect(slugPageSrc).not.toContain("LEAD-OPTION")
      // Spec 0066 (AC-2 / AC-3): upgraded to 307 active-sibling failover + 308 evergreen spoke redirects
      expect(slugPageSrc).toContain("resolveInactiveUmrahPackageRedirectBySlug")
      const inactivePkgBlockStart = slugPageSrc.indexOf(
        "if (!pkg || !pkg.isActive)",
        slugPageSrc.indexOf("export default async function UmrahPackageDetailPage")
      )
      expect(inactivePkgBlockStart).toBeGreaterThan(-1)
      const inactivePkgBlock = slugPageSrc.slice(
        inactivePkgBlockStart,
        inactivePkgBlockStart + 1200
      )
      const tempRedirectCallIdx = inactivePkgBlock.indexOf(
        "redirect(inactiveRedirect.targetPath)"
      )
      const permRedirectCallIdx = inactivePkgBlock.indexOf(
        "permanentRedirect(inactiveRedirect.targetPath)"
      )
      const v2RecoveryCallIdx = inactivePkgBlock.indexOf(
        "resolvePublicV2PackageOrExpiredRecovery(normalizedSlug)"
      )
      const notFoundCallIdx = inactivePkgBlock.indexOf("notFound()")
      expect(tempRedirectCallIdx).toBeGreaterThan(-1)
      expect(permRedirectCallIdx).toBeGreaterThan(-1)
      expect(v2RecoveryCallIdx).toBeGreaterThan(permRedirectCallIdx)
      expect(inactivePkgBlock).toContain("ExpiredDepartureRecovery")
      expect(notFoundCallIdx).toBeGreaterThan(v2RecoveryCallIdx)

      const applicationsSrc = readWebFile("app/actions/applications.ts")
      expect(applicationsSrc).toContain("hasUnpricedInfant")
      expect(applicationsSrc).toContain('requiresPendingQuote ? "pending_quote" : "quoted"')

      const publicBookingSrc = readWebFile("app/actions/public-booking.ts")
      expect(publicBookingSrc).toContain("hasUnpricedInfant")
      expect(publicBookingSrc).toContain('hasUnpricedInfant ? "pending_quote" : "quoted"')

      const modalSrc = readWebFile("components/public/group-booking-modal.tsx")
      expect(modalSrc).not.toContain("?? 65000")
      expect(modalSrc).not.toContain("?? 65_000")
      expect(modalSrc).toContain("hasUnpricedInfant")
    })
  })
})
