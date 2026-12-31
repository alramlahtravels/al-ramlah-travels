// covers: AC-1, AC-2, AC-3, AC-4, AC-5
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import * as schema from "@/db/schema"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

// ---------------------------------------------------------------------------
// Hoisted Mock Controls (strictly reset after each test)
// ---------------------------------------------------------------------------
interface RecordedDbWrite {
  table: unknown
  payload?: unknown
}

const mockControls = vi.hoisted(() => ({
  currentUserRole: "super_admin" as "super_admin" | "staff",
  currentUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  docPortalCookieValue: undefined as string | undefined,
  findFirstApplication: null as Record<string, unknown> | null,
  selectHandler: null as
    | ((
        table: unknown,
        columns: Record<string, unknown> | undefined
      ) => unknown[])
    | null,
  executeQueue: [] as Array<{ rows: Array<Record<string, unknown>> }>,
  queriedTables: [] as unknown[],
  inserts: [] as RecordedDbWrite[],
  updates: [] as RecordedDbWrite[],
  deletes: [] as RecordedDbWrite[],
  auditLogCalls: [] as Array<Record<string, unknown>>,
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/admin/applications/550e8400-e29b-41d4-a716-446655440000",
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.77" }),
  cookies: async () => ({
    getAll: () => [],
    get: (name: string) =>
      name === "art_doc_sess" && mockControls.docPortalCookieValue
        ? { name, value: mockControls.docPortalCookieValue }
        : undefined,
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

vi.mock("@/lib/rate-limit", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit")
  return {
    ...actual,
    enforceRateLimit: vi.fn(async (_ns: string, _id: string, opts: { max: number; windowSec: number }) => ({
      allowed: true,
      remaining: Math.max(0, opts.max - 1),
      retryAfterSec: 0,
      resetAtEpochMs: Date.now() + opts.windowSec * 1000,
    })),
  }
})

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({
    user: {
      id: mockControls.currentUserId,
      name: mockControls.currentUserRole === "super_admin" ? "Mock Super Admin" : "Mock Desk Staff",
      email:
        mockControls.currentUserRole === "super_admin"
          ? "super@alramlahtravels.com"
          : "staff@alramlahtravels.com",
      role: mockControls.currentUserRole,
      mustChangePassword: false,
      isActive: true,
    },
  })),
  requireSuperAdmin: vi.fn(async () => {
    if (mockControls.currentUserRole !== "super_admin") {
      throw new Error(
        "Forbidden: Super Administrator privileges are required for this action."
      )
    }
    return {
      user: {
        id: mockControls.currentUserId,
        name: "Mock Super Admin",
        email: "super@alramlahtravels.com",
        role: "super_admin",
        mustChangePassword: false,
        isActive: true,
      },
    }
  }),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockControls.auditLogCalls.push(entry)
  }),
}))

vi.mock("@/lib/security/mailer", () => ({
  sendQuotationEmail: vi.fn(async () => ({
    providerMessageId: "mock-quote-mail-01",
    dryRun: true,
  })),
  sendPilgrimDocumentPortalEmail: vi.fn(async () => ({
    providerMessageId: "mock-portal-mail-01",
    dryRun: true,
  })),
  sendApplicationNotificationEmail: vi.fn(async () => ({
    providerMessageId: "mock-notif-mail-01",
    dryRun: true,
  })),
}))

vi.mock("@/db", async () => {
  const createSelectChain = (
    table: unknown,
    columns: Record<string, unknown> | undefined
  ) => {
    mockControls.queriedTables.push(table)
    const resolveRows = (): unknown[] => {
      if (mockControls.selectHandler) {
        return mockControls.selectHandler(table, columns)
      }
      return []
    }

    const chain = {
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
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
        findFirst: vi.fn(async () => mockControls.findFirstApplication),
      },
    },
    select: (cols?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, cols),
    }),
    insert: (table: unknown) => ({
      values: (payload: unknown) => {
        mockControls.inserts.push({ table, payload })
        const items = Array.isArray(payload) ? payload : [payload]
        const insertedRows = items.map((item, idx) => ({
          id: `99999999-9999-4999-8999-99999999999${idx}`,
          ...(typeof item === "object" && item !== null ? item : {}),
        }))
        const chain = {
          returning: async () => insertedRows,
          onConflictDoNothing: () => chain,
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
        return {
          where: async () => [],
        }
      },
    }),
    delete: (table: unknown) => ({
      where: async () => {
        mockControls.deletes.push({ table })
        return []
      },
    }),
    execute: vi.fn(async () => mockControls.executeQueue.shift() ?? { rows: [] }),
  }

  const dbMock = {
    ...txClient,
    transaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
  }

  return {
    db: dbMock,
    activeDbDriver: "node-postgres",
    withTransaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
    closeDatabasePool: async () => {},
  }
})

// ---------------------------------------------------------------------------
// Real Modules Under Test (after mocks)
// ---------------------------------------------------------------------------
import { submitGroupTicketApplication } from "@/app/actions/applications"
import { deleteSupplier } from "@/app/actions/catalog"
import {
  savePilgrimTravellerDetailsAction,
  updateApplicationTravellerCountsAction,
} from "@/app/actions/pilgrim-documents"
import {
  exportApplicationsCsvAction,
  recordApplicationPaymentAction,
  recordApplicationRefundAction,
  verifyApplicationPaymentAction,
  voidApplicationPaymentAction,
} from "@/app/actions/quotes"
import { BookingPricingAndPaymentCard } from "@/components/admin/applications/booking-pricing-and-payment-card"
import { evaluateAdminVoucherGate } from "@/components/admin/applications/voucher-gate"
import {
  PaymentStatusBadge,
  StatusBadge,
} from "@/components/layout/status-badge"
import {
  applicationStatusEnum,
  paymentEntryTypeEnum,
  paymentStatusEnum,
} from "@/db/schema/applications"
import { normalizeWhatsappNumber } from "@/lib/company-info"
import {
  computeDefaultDepositRequiredPkr,
  computeDeterministicPaymentStatus,
  summarizeLedgerEntries,
} from "@/lib/domain/payment-ledger"
import {
  hashDocumentPortalToken,
  signDocumentPortalSessionCookie,
} from "@/lib/domain/pilgrim-documents"
import { calculateApplicationRateHints } from "@/lib/domain/quote-hints"
import { computeInventorySeatStatus } from "@/lib/domain/seat-status"
import { calculateVisaTierAndCost } from "@/lib/domain/visa-calc"
import { groupPackageSchema, groupTicketSchema } from "@/lib/validations/catalog"
import { QUOTE_PAYMENT_STATUSES } from "@/lib/validations/quote"

const APP_ID = "550e8400-e29b-41d4-a716-446655440010"
const PAYMENT_ID = "550e8400-e29b-41d4-a716-446655440020"
const SUPPLIER_ID = "550e8400-e29b-41d4-a716-446655440030"
const BATCH_ID = "550e8400-e29b-41d4-a716-446655440040"
const PACKAGE_ID = "550e8400-e29b-41d4-a716-446655440050"
const TICKET_ID = "550e8400-e29b-41d4-a716-446655440060"
const TRAVELLER_ID = "550e8400-e29b-41d4-a716-446655440070"

function makeBaseBookingProps(
  overrides?: Partial<
    React.ComponentProps<typeof BookingPricingAndPaymentCard>["application"]
  >
): React.ComponentProps<typeof BookingPricingAndPaymentCard>["application"] {
  return {
    id: APP_ID,
    referenceNumber: "ART-20270110-SLICEC",
    source: "custom_builder",
    status: "approved",
    customerName: "Haji Muhammad Bilal",
    customerPhone: "+923274029701",
    customerWhatsapp: "+923274029701",
    customerEmail: "bilal@example.com",
    ksaArrivalDate: "2027-01-10",
    ksaDepartureDate: "2027-01-24",
    totalPassportCount: 2,
    totalKsaDays: 15,
    agreedTotalPkr: 500_000,
    depositRequiredPkr: 125_000,
    amountPaidPkr: 125_000,
    paymentStatus: "deposit_paid",
    supplierId: SUPPLIER_ID,
    supplierNetCostPkr: 410_000,
    commissionPkr: 90_000,
    customerPriceNotes: "Direct package total confirmed.",
    internalAdminNotes: "Internal desk reference.",
    voucherToken: null,
    ...overrides,
  }
}

afterEach(() => {
  mockControls.currentUserRole = "super_admin"
  mockControls.currentUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  mockControls.docPortalCookieValue = undefined
  mockControls.findFirstApplication = null
  mockControls.selectHandler = null
  mockControls.executeQueue = []
  mockControls.queriedTables = []
  mockControls.inserts = []
  mockControls.updates = []
  mockControls.deletes = []
  mockControls.auditLogCalls = []
})

// ===========================================================================
// AC-1: Schema Sync, Migration 0009, Validations & Supplier ON DELETE RESTRICT
// ===========================================================================
describe("Spec 0035 AC-1: Schema Sync, Migration 0009 & Supplier ON DELETE RESTRICT", () => {
  it("synchronizes Drizzle enums, Migration 0009 SQL + _journal.json idx 9, and strict Zod catalog/payment schemas", () => {
    expect(applicationStatusEnum.enumValues).toContain("revision_requested")
    expect(paymentStatusEnum.enumValues).toContain("deposit_paid")
    expect(paymentStatusEnum.enumValues).toContain("refund_pending")
    expect(paymentStatusEnum.enumValues).toContain("refunded")
    expect(paymentEntryTypeEnum.enumValues).toEqual(["payment", "refund"])

    expect(QUOTE_PAYMENT_STATUSES).toEqual([
      "unpaid",
      "deposit_paid",
      "partially_paid",
      "paid_in_full",
      "refund_pending",
      "refunded",
    ])

    const migrationPath = path.join(
      WEB_ROOT,
      "drizzle/0009_financial_ledger_and_schema_hardening.sql"
    )
    expect(fs.existsSync(migrationPath)).toBe(true)
    const migrationSql = fs.readFileSync(migrationPath, "utf8")

    expect(migrationSql).toContain("--> statement-breakpoint")
    expect(migrationSql).toContain("'refund_pending'")
    expect(migrationSql).toContain("'refunded'")
    expect(migrationSql).toContain("payment_entry_type")
    expect(migrationSql).toContain("hajj_package_id")
    expect(migrationSql).toContain("chk_applications_single_inventory_target")
    expect(migrationSql).toContain("chk_group_tickets_seats_and_prices")
    expect(migrationSql).toContain("chk_app_doc_uploaded_storage_key")
    expect(migrationSql).toContain("uq_app_travellers_passport_per_booking")

    for (const tableName of [
      "applications",
      "group_packages",
      "group_tickets",
      "vendor_sync_items",
    ]) {
      const fkRegex = new RegExp(
        `ALTER TABLE "${tableName}" ADD CONSTRAINT "[^"]*supplier_id[^"]*" FOREIGN KEY \\("supplier_id"\\) REFERENCES "public"\\."suppliers"\\("id"\\) ON DELETE restrict`
      )
      expect(migrationSql).toMatch(fkRegex)
    }

    const journalPath = path.join(WEB_ROOT, "drizzle/meta/_journal.json")
    const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string }>
    }
    expect(journal.entries).toContainEqual(
      expect.objectContaining({
        idx: 9,
        tag: "0009_financial_ledger_and_schema_hardening",
      })
    )

    // groupPackageSchema accepts makkahStars 1..5 / null and rejects 0 / 6 / 7 (chk_group_packages_net_non_negative)
    const basePkg = {
      title: "15 Days Gold Umrah",
      slug: "15-days-gold-umrah",
      tier: "gold" as const,
      durationDays: 15,
      makkahNights: 7,
      madinahNights: 7,
      quadPricePkr: 280_000,
      triplePricePkr: 310_000,
      doublePricePkr: 350_000,
    }
    for (const stars of [null, 1, 3, 5]) {
      expect(
        groupPackageSchema.safeParse({ ...basePkg, makkahStars: stars }).success
      ).toBe(true)
    }
    for (const invalidStars of [0, 6, 7]) {
      expect(
        groupPackageSchema.safeParse({ ...basePkg, makkahStars: invalidStars })
          .success
      ).toBe(false)
    }

    // groupTicketSchema rejects isRoundTrip=true without returnDate or with returnDate < outboundDate
    const baseTicket = {
      ticketCode: "SV-739-LHE",
      category: "umrah" as const,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineNameSnapshot: "Saudia",
      outboundFlightNumber: "SV-739",
      outboundDate: "2027-02-10",
      totalSeats: 40,
      adultPricePkr: 175_000,
    }
    expect(
      groupTicketSchema.safeParse({
        ...baseTicket,
        isRoundTrip: true,
        returnDate: null,
      }).success
    ).toBe(false)
    expect(
      groupTicketSchema.safeParse({
        ...baseTicket,
        isRoundTrip: true,
        returnDate: "2027-02-05",
      }).success
    ).toBe(false)
    expect(
      groupTicketSchema.safeParse({
        ...baseTicket,
        isRoundTrip: true,
        returnDate: "2027-02-24",
      }).success
    ).toBe(true)
    expect(
      groupTicketSchema.safeParse({
        ...baseTicket,
        isRoundTrip: false,
        returnDate: null,
      }).success
    ).toBe(true)
  })

  it("pre-counts vendorSyncItems, groupPackages, groupTickets, and applications in deleteSupplier and soft-deactivates when referenced", async () => {
    mockControls.selectHandler = (table) => {
      if (table === schema.vendorSyncItems) return [{ value: 3 }]
      return [{ value: 0 }]
    }

    const softRes = await deleteSupplier(SUPPLIER_ID)
    expect(softRes).toMatchObject({
      success: false,
      softDeleted: true,
    })
    expect(mockControls.queriedTables).toContain(schema.vendorSyncItems)
    expect(mockControls.queriedTables).toContain(schema.umrahFlightGroups)
    expect(mockControls.queriedTables).toContain(schema.umrahPackageOptions)
    expect(mockControls.queriedTables).toContain(schema.groupTickets)
    expect(mockControls.queriedTables).toContain(schema.applications)
    expect(
      mockControls.updates.some((u) => u.table === schema.suppliers)
    ).toBe(true)
    expect(
      mockControls.deletes.some((d) => d.table === schema.suppliers)
    ).toBe(false)

    // Unreferenced supplier proceeds to db.delete(suppliers)
    mockControls.queriedTables = []
    mockControls.updates = []
    mockControls.deletes = []
    mockControls.selectHandler = () => [{ value: 0 }]

    const hardRes = await deleteSupplier(SUPPLIER_ID)
    expect(hardRes).toEqual({ success: true, softDeleted: false })
    expect(
      mockControls.deletes.some((d) => d.table === schema.suppliers)
    ).toBe(true)
  })
})

// ===========================================================================
// AC-2: 25% Default Deposit, Zero-Deposit Fix & Voucher Gate
// ===========================================================================
describe("Spec 0035 AC-2: 25% Default Deposit, Ledger Aggregation & Voucher Gate", () => {
  it("computes exact 25% default deposit with ceiling rounding", () => {
    expect(computeDefaultDepositRequiredPkr(400_000)).toBe(100_000)
    expect(computeDefaultDepositRequiredPkr(101)).toBe(26)
    expect(computeDefaultDepositRequiredPkr(0)).toBe(0)
  })

  it("aggregates verified payments minus verified refunds while excluding voided rows and tracking unverified payments", () => {
    const summary = summarizeLedgerEntries([
      {
        amountPkr: 150_000,
        entryType: "payment",
        verifiedAt: new Date("2027-01-01T10:00:00Z"),
        voidedAt: null,
      },
      {
        amountPkr: 50_000,
        entryType: "payment",
        verifiedAt: new Date("2027-01-02T10:00:00Z"),
        voidedAt: new Date("2027-01-03T10:00:00Z"), // voided -> ignored
      },
      {
        amountPkr: 75_000,
        entryType: "payment",
        verifiedAt: null,
        voidedAt: null, // pending verification -> unverified
      },
      {
        amountPkr: 30_000,
        entryType: "refund",
        verifiedAt: new Date("2027-01-04T10:00:00Z"),
        voidedAt: null,
      },
    ])

    expect(summary).toEqual({
      verifiedPaymentsPkr: 150_000,
      verifiedRefundsPkr: 30_000,
      netVerifiedPaidPkr: 120_000,
      pendingUnverifiedPkr: 75_000,
      voidedEntriesCount: 1,
    })
  })

  it("enforces deterministic paymentStatus transitions and closes zero-deposit partial bypass in voucher gate", () => {
    expect(
      computeDeterministicPaymentStatus({
        agreedTotalPkr: 500_000,
        depositRequiredPkr: 0,
        netVerifiedPaidPkr: 1,
      })
    ).toBe("partially_paid")

    expect(
      computeDeterministicPaymentStatus({
        agreedTotalPkr: 500_000,
        depositRequiredPkr: 125_000,
        netVerifiedPaidPkr: 125_000,
      })
    ).toBe("deposit_paid")

    expect(
      computeDeterministicPaymentStatus({
        agreedTotalPkr: 500_000,
        depositRequiredPkr: 125_000,
        netVerifiedPaidPkr: 500_000,
      })
    ).toBe("paid_in_full")

    expect(
      computeDeterministicPaymentStatus({
        agreedTotalPkr: 500_000,
        depositRequiredPkr: 125_000,
        netVerifiedPaidPkr: 125_000,
        applicationStatus: "cancelled",
      })
    ).toBe("refund_pending")

    expect(
      computeDeterministicPaymentStatus({
        agreedTotalPkr: 500_000,
        depositRequiredPkr: 125_000,
        netVerifiedPaidPkr: 0,
        verifiedRefundsPkr: 125_000,
        applicationStatus: "cancelled",
      })
    ).toBe("refunded")

    // Stale amountPaidPkr=250_000 MUST NOT override explicit verifiedPaymentsSumPkr=0
    const staleGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 500_000,
      depositRequiredPkr: 125_000,
      amountPaidPkr: 250_000,
      paymentStatus: "deposit_paid",
      verifiedPaymentsSumPkr: 0,
    })
    expect(staleGate.allowed).toBe(false)
    if (!staleGate.allowed) {
      expect(staleGate.reason).toBe("awaiting_verified_deposit")
    }

    // Zero-deposit partial payment (PKR 1 of 500,000) MUST stay locked
    const zeroDepositGate = evaluateAdminVoucherGate({
      applicationStatus: "approved",
      agreedTotalPkr: 500_000,
      depositRequiredPkr: 0,
      amountPaidPkr: 1,
      paymentStatus: "partially_paid",
      verifiedPaymentsSumPkr: 1,
    })
    expect(zeroDepositGate.allowed).toBe(false)
    if (!zeroDepositGate.allowed) {
      expect(zeroDepositGate.reason).toBe("awaiting_verified_deposit")
    }
  })
})

// ===========================================================================
// AC-3: Dual-Role Verification, Non-Cash Receipts, Voids, Refunds & UI
// ===========================================================================
describe("Spec 0035 AC-3: Dual-Role Payments, Receipts, Voids, Refunds & Payment Card UI", () => {
  it("renders BookingPricingAndPaymentCard receipt links, role-gated controls, overpayment alert, and refund badges", () => {
    const receiptKey = `receipts/${APP_ID}/meezan-slip.pdf`
    const payments: React.ComponentProps<
      typeof BookingPricingAndPaymentCard
    >["paymentsHistory"] = [
      {
        id: PAYMENT_ID,
        entryType: "payment",
        amountPkr: 125_000,
        paymentMethod: "bank_transfer",
        bankReference: "MZN-778811",
        receiptR2Key: receiptKey,
        notes: "Initial IBFT slip",
        verifiedAt: null,
        voidedAt: null,
        createdAt: "2027-01-05T10:00:00Z",
      },
      {
        id: "550e8400-e29b-41d4-a716-446655440021",
        entryType: "payment",
        amountPkr: 450_000,
        paymentMethod: "cash_lahore_hq",
        bankReference: null,
        receiptR2Key: null,
        notes: "Verified cash top-up",
        verifiedAt: "2027-01-06T10:00:00Z",
        voidedAt: null,
        createdAt: "2027-01-06T10:00:00Z",
      },
      {
        id: "550e8400-e29b-41d4-a716-446655440022",
        entryType: "payment",
        amountPkr: 100_000,
        paymentMethod: "bank_transfer",
        bankReference: "MZN-OVERPAY",
        receiptR2Key: null,
        receiptProxyUrl: "/api/media/receipts/proxy-slip.png?exp=999&sig=abc",
        notes: "Verified extra installment causing overpayment",
        verifiedAt: "2027-01-07T10:00:00Z",
        voidedAt: null,
        createdAt: "2027-01-07T10:00:00Z",
      },
    ]

    const staffHtml = renderToStaticMarkup(
      <BookingPricingAndPaymentCard
        application={makeBaseBookingProps({ agreedTotalPkr: 500_000 })}
        paymentsHistory={payments}
        currentUserRole="staff"
        rateHints={null}
        sarToPkrRate={75}
        suppliers={[]}
        portalPath={null}
      />
    )
    expect(staffHtml).toContain("View Receipt")
    expect(staffHtml).toContain(`/api/media/receipts/${APP_ID}/meezan-slip.pdf`)
    expect(staffHtml).toContain("/api/media/receipts/proxy-slip.png?exp=999&amp;sig=abc")
    expect(staffHtml).toContain("Submit Payment for Verification")
    expect(staffHtml).not.toContain("Record &amp; Verify Payment")
    expect(staffHtml).not.toContain("Verify Receipt")
    expect(staffHtml).not.toContain("<span>Void</span>")
    expect(staffHtml).not.toContain("Record Refund")
    expect(staffHtml).toContain("Overpayment / Refund Due:")

    const superHtml = renderToStaticMarkup(
      <BookingPricingAndPaymentCard
        application={makeBaseBookingProps({ agreedTotalPkr: 500_000 })}
        paymentsHistory={payments}
        currentUserRole="super_admin"
        rateHints={null}
        sarToPkrRate={75}
        suppliers={[{ id: SUPPLIER_ID, name: "UpSky", codePrefix: "UPS" }]}
        portalPath={null}
      />
    )
    expect(superHtml).toContain("Record &amp; Verify Payment")
    expect(superHtml).toContain("Verify Receipt")
    expect(superHtml).toContain("<span>Void</span>")
    expect(superHtml).toContain("Record Refund")
    expect(superHtml).toContain("View Receipt")
    expect(superHtml).toContain("Overpayment / Refund Due:")

    const refundBadgeHtml = renderToStaticMarkup(
      <>
        <StatusBadge status="refund_pending" showSlaWarning={false} />
        <StatusBadge status="refunded" showSlaWarning={false} />
        <PaymentStatusBadge status="refund_pending" />
        <PaymentStatusBadge status="refunded" />
      </>
    )
    expect(refundBadgeHtml).toContain("Refund Pending")
    expect(refundBadgeHtml).toContain("Refunded")
  })

  it("enforces non-cash receipt proof, closed-booking rejection, staff unverified vs super_admin auto-verify, and super_admin verify/void/refund guards", async () => {
    // 1. bank_transfer without receiptR2Key rejected
    const missingReceipt = await recordApplicationPaymentAction({
      applicationId: APP_ID,
      amountPkr: 100_000,
      paymentMethod: "bank_transfer",
    })
    expect(missingReceipt).toMatchObject({
      success: false,
      code: "RECEIPT_REQUIRED_FOR_NON_CASH",
    })

    // 2. Closed booking (cancelled / rejected) rejected
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "cancelled",
            agreed_total_pkr: 500_000,
            deposit_required_pkr: 125_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            voucher_token: null,
          },
        ],
      },
    ]
    const closedBooking = await recordApplicationPaymentAction({
      applicationId: APP_ID,
      amountPkr: 100_000,
      paymentMethod: "cash_lahore_hq",
    })
    expect(closedBooking).toMatchObject({
      success: false,
      code: "PAYMENT_ON_CLOSED_BOOKING_FORBIDDEN",
    })

    // 3. Staff submits bank_transfer with receipt -> inserted unverified (verifiedAt: null)
    mockControls.currentUserRole = "staff"
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "approved",
            agreed_total_pkr: 500_000,
            deposit_required_pkr: 125_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            voucher_token: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        return []
      }
      return []
    }
    const staffPay = await recordApplicationPaymentAction({
      applicationId: APP_ID,
      amountPkr: 125_000,
      paymentMethod: "bank_transfer",
      receiptR2Key: `receipts/${APP_ID}/staff-slip.pdf`,
    })
    expect(staffPay).toMatchObject({
      success: true,
      verified: false,
      amountPaidPkr: 0,
      paymentStatus: "unpaid",
    })
    const staffInsertedPayment = mockControls.inserts.find(
      (i) => i.table === schema.applicationPayments
    )?.payload as { verifiedAt?: unknown } | undefined
    expect(staffInsertedPayment?.verifiedAt).toBeNull()

    // 4. staff cannot call verify / void / record refund
    await expect(
      verifyApplicationPaymentAction({
        applicationId: APP_ID,
        paymentId: PAYMENT_ID,
      })
    ).rejects.toThrow(/Forbidden/i)
    await expect(
      voidApplicationPaymentAction({
        applicationId: APP_ID,
        paymentId: PAYMENT_ID,
        reason: "Duplicate slip entered in error",
      })
    ).rejects.toThrow(/Forbidden/i)
    await expect(
      recordApplicationRefundAction({
        applicationId: APP_ID,
        amountPkr: 125_000,
        paymentMethod: "bank_transfer",
        notes: "Customer requested full cancellation refund",
      })
    ).rejects.toThrow(/Forbidden/i)

    // 5. super_admin auto-verifies new payment and can void / record refund
    mockControls.currentUserRole = "super_admin"
    mockControls.inserts = []
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "approved",
            agreed_total_pkr: 500_000,
            deposit_required_pkr: 125_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            voucher_token: null,
          },
        ],
      },
    ]
    let ledgerCallCount = 0
    mockControls.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        ledgerCallCount += 1
        return ledgerCallCount === 1
          ? []
          : [
              {
                amountPkr: 125_000,
                entryType: "payment",
                verifiedAt: new Date("2027-01-10T09:00:00Z"),
                voidedAt: null,
              },
            ]
      }
      if (table === schema.applications) {
        return [
          {
            id: APP_ID,
            referenceNumber: "ART-20270110-SLICEC",
            source: "custom_builder",
            status: "approved",
            customerName: "Haji Muhammad Bilal",
            customerEmail: null,
            agreedTotalPkr: 500_000,
            depositRequiredPkr: 125_000,
            documentPortalTokenHash: null,
            documentPortalTokenEncrypted: null,
          },
        ]
      }
      return []
    }

    const superPay = await recordApplicationPaymentAction({
      applicationId: APP_ID,
      amountPkr: 125_000,
      paymentMethod: "bank_transfer",
      receiptR2Key: `receipts/${APP_ID}/super-slip.pdf`,
    })
    expect(superPay).toMatchObject({
      success: true,
      verified: true,
      amountPaidPkr: 125_000,
      paymentStatus: "deposit_paid",
    })
    const superInsertedPayment = mockControls.inserts.find(
      (i) => i.table === schema.applicationPayments
    )?.payload as { verifiedAt?: unknown } | undefined
    expect(superInsertedPayment?.verifiedAt).toBeInstanceOf(Date)

    // 6. super_admin verifyApplicationPaymentAction, voidApplicationPaymentAction & recordApplicationRefundAction
    let verifyStage = 0
    mockControls.updates = []
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "approved",
            agreed_total_pkr: 500_000,
            deposit_required_pkr: 125_000,
            amount_paid_pkr: 0,
            payment_status: "unpaid",
            voucher_token: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = (table, cols) => {
      if (table === schema.applicationPayments) {
        if (!cols) {
          return [
            {
              id: PAYMENT_ID,
              applicationId: APP_ID,
              entryType: "payment",
              amountPkr: 125_000,
              verifiedAt: null,
              voidedAt: null,
            },
          ]
        }
        verifyStage += 1
        return verifyStage === 1
          ? [
              {
                amountPkr: 125_000,
                entryType: "payment",
                verifiedAt: null,
                voidedAt: null,
              },
            ]
          : [
              {
                amountPkr: 125_000,
                entryType: "payment",
                verifiedAt: new Date("2027-01-10T10:00:00Z"),
                voidedAt: null,
              },
            ]
      }
      if (table === schema.applications) {
        return [
          {
            id: APP_ID,
            referenceNumber: "ART-20270110-SLICEC",
            source: "custom_builder",
            status: "approved",
            customerName: "Haji Muhammad Bilal",
            customerEmail: null,
            agreedTotalPkr: 500_000,
            depositRequiredPkr: 125_000,
            documentPortalTokenHash: null,
            documentPortalTokenEncrypted: null,
          },
        ]
      }
      return []
    }
    const verifyRes = await verifyApplicationPaymentAction({
      applicationId: APP_ID,
      paymentId: PAYMENT_ID,
    })
    expect(verifyRes).toMatchObject({
      success: true,
      amountPaidPkr: 125_000,
      paymentStatus: "deposit_paid",
    })

    // Voiding the deposit revokes voucherToken and drops status back to unpaid
    let voidStage = 0
    mockControls.updates = []
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "approved",
            agreed_total_pkr: 500_000,
            deposit_required_pkr: 125_000,
            amount_paid_pkr: 125_000,
            payment_status: "deposit_paid",
            voucher_token: "voucher-to-revoke-123",
          },
        ],
      },
    ]
    mockControls.selectHandler = (table, cols) => {
      if (table === schema.applicationPayments) {
        if (!cols) {
          return [
            {
              id: PAYMENT_ID,
              applicationId: APP_ID,
              entryType: "payment",
              amountPkr: 125_000,
              verifiedAt: new Date("2027-01-10T10:00:00Z"),
              voidedAt: null,
            },
          ]
        }
        voidStage += 1
        return voidStage === 1
          ? [
              {
                amountPkr: 125_000,
                entryType: "payment",
                verifiedAt: new Date("2027-01-10T10:00:00Z"),
                voidedAt: null,
              },
            ]
          : [
              {
                amountPkr: 125_000,
                entryType: "payment",
                verifiedAt: new Date("2027-01-10T10:00:00Z"),
                voidedAt: new Date("2027-01-11T10:00:00Z"),
              },
            ]
      }
      return []
    }
    const voidRes = await voidApplicationPaymentAction({
      applicationId: APP_ID,
      paymentId: PAYMENT_ID,
      reason: "Duplicate receipt reference entered by mistake",
    })
    expect(voidRes).toMatchObject({
      success: true,
      amountPaidPkr: 0,
      paymentStatus: "unpaid",
      voucherToken: null,
    })

    // Recording full refund on cancelled booking transitions status from refund_pending to refunded
    let refundStage = 0
    mockControls.inserts = []
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "cancelled",
            agreed_total_pkr: 500_000,
            deposit_required_pkr: 125_000,
            amount_paid_pkr: 125_000,
            payment_status: "refund_pending",
            voucher_token: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        refundStage += 1
        const rows = [
          {
            amountPkr: 125_000,
            entryType: "payment",
            verifiedAt: new Date("2027-01-10T10:00:00Z"),
            voidedAt: null,
          },
        ]
        if (refundStage > 1) {
          rows.push({
            amountPkr: 125_000,
            entryType: "refund",
            verifiedAt: new Date("2027-01-12T10:00:00Z"),
            voidedAt: null,
          })
        }
        return rows
      }
      return []
    }
    const refundRes = await recordApplicationRefundAction({
      applicationId: APP_ID,
      amountPkr: 125_000,
      paymentMethod: "bank_transfer",
      notes: "Full cancellation refund sent via Meezan IBFT",
    })
    expect(refundRes).toMatchObject({
      success: true,
      amountPaidPkr: 0,
      paymentStatus: "refunded",
      voucherToken: null,
    })
  })
})

// ===========================================================================
// AC-4: Traveller Repricing, Closed-Batch Guard & Unified Seat Status
// ===========================================================================
describe("Spec 0035 AC-4: Seat Status Formula & Traveller Repricing / Closed-Batch Guard", () => {
  it("unifies computeInventorySeatStatus across closed preservation, sold_out, <=5 remaining, >=80% occupancy, and 75% open", () => {
    expect(
      computeInventorySeatStatus({
        totalSeats: 40,
        bookedSeats: 40,
        currentStatus: "closed",
        preserveClosed: true,
      })
    ).toBe("closed")

    expect(
      computeInventorySeatStatus({
        totalSeats: 40,
        bookedSeats: 10,
        currentStatus: "open",
        forceClosed: true,
      })
    ).toBe("closed")

    expect(
      computeInventorySeatStatus({
        totalSeats: 40,
        bookedSeats: 40,
        currentStatus: "open",
      })
    ).toBe("sold_out")

    expect(
      computeInventorySeatStatus({
        totalSeats: 50,
        bookedSeats: 45,
        currentStatus: "open",
      })
    ).toBe("filling_fast")

    // 32/40 = 80% occupancy with 8 remaining (>5) -> filling_fast
    expect(
      computeInventorySeatStatus({
        totalSeats: 40,
        bookedSeats: 32,
        currentStatus: "open",
      })
    ).toBe("filling_fast")

    // 30/40 = 75% occupancy with 10 remaining (>5) -> open (old 75% threshold removed)
    expect(
      computeInventorySeatStatus({
        totalSeats: 40,
        bookedSeats: 30,
        currentStatus: "open",
      })
    ).toBe("open")
  })

  it("blocks seat increases on closed departure batches, requires repricing on custom bookings, and clears voucherToken when balance drops to partially_paid", async () => {
    // 1. seatDelta > 0 on "closed" batch -> BATCH_CLOSED
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            source: "group_booking",
            preset_mode: "group_package",
            status: "approved",
            adults: 1,
            children: 0,
            infants: 0,
            package_option_id: PACKAGE_ID,
            flight_group_id: BATCH_ID,
            group_ticket_id: null,
            selected_room_type: "quad",
            selected_hotel_option_code: null,
            locked_visa_rate_per_person_pkr: null,
            calculated_visa_total_pkr: null,
            agreed_total_pkr: 300_000,
            deposit_required_pkr: 75_000,
            amount_paid_pkr: 75_000,
            payment_status: "deposit_paid",
            supplier_net_cost_pkr: 240_000,
            commission_pkr: 60_000,
            voucher_token: "existing-voucher-token-1234",
            document_portal_token_encrypted: null,
          },
        ],
      },
      {
        rows: [
          {
            id: BATCH_ID,
            total_seats: 20,
            booked_seats: 5,
            status: "closed",
            archived_at: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = (table) => {
      if (table === schema.umrahPackageOptions) {
        return [{ isPublished: true, archivedAt: null }]
      }
      return []
    }
    const closedBatchRes = await updateApplicationTravellerCountsAction({
      applicationId: APP_ID,
      adults: 2,
      children: 0,
      infants: 0,
    })
    expect(closedBatchRes).toMatchObject({
      success: false,
      statusCode: 409,
      code: "BATCH_CLOSED",
    })

    // 2. Approved custom_builder pax increase without updatedAgreedTotalPkr -> REPRICING_REQUIRED
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            source: "custom_builder",
            preset_mode: "complete_umrah",
            status: "approved",
            adults: 1,
            children: 0,
            infants: 0,
            group_package_id: null,
            group_departure_id: null,
            group_ticket_id: null,
            selected_room_type: null,
            selected_hotel_option_code: null,
            locked_visa_rate_per_person_pkr: null,
            calculated_visa_total_pkr: null,
            agreed_total_pkr: 250_000,
            deposit_required_pkr: 62_500,
            amount_paid_pkr: 250_000,
            payment_status: "paid_in_full",
            supplier_net_cost_pkr: 200_000,
            commission_pkr: 50_000,
            voucher_token: "active-voucher-token-1234",
            document_portal_token_encrypted: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = () => []
    const repriceRequiredRes = await updateApplicationTravellerCountsAction({
      applicationId: APP_ID,
      adults: 2,
      children: 0,
      infants: 0,
    })
    expect(repriceRequiredRes).toMatchObject({
      success: false,
      statusCode: 422,
      code: "REPRICING_REQUIRED",
    })

    // 3. Repricing upward beyond paid balance (250k paid vs new 1,000k deposit? Let's raise to 1,200k => 25% deposit = 300k > 250k paid -> partially_paid + voucherToken = null!)
    mockControls.updates = []
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            source: "custom_builder",
            preset_mode: "complete_umrah",
            status: "approved",
            adults: 1,
            children: 0,
            infants: 0,
            group_package_id: null,
            group_departure_id: null,
            group_ticket_id: null,
            selected_room_type: null,
            selected_hotel_option_code: null,
            locked_visa_rate_per_person_pkr: null,
            calculated_visa_total_pkr: null,
            agreed_total_pkr: 250_000,
            deposit_required_pkr: 62_500,
            amount_paid_pkr: 250_000,
            payment_status: "paid_in_full",
            supplier_net_cost_pkr: 200_000,
            commission_pkr: 50_000,
            voucher_token: "active-voucher-token-1234",
            document_portal_token_encrypted: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 250_000,
            entryType: "payment",
            verifiedAt: new Date("2027-01-01T09:00:00Z"),
            voidedAt: null,
          },
        ]
      }
      return []
    }
    const repricedPartialRes = await updateApplicationTravellerCountsAction({
      applicationId: APP_ID,
      adults: 4,
      children: 0,
      infants: 0,
      updatedAgreedTotalPkr: 1_200_000,
    })
    expect(repricedPartialRes).toMatchObject({
      success: true,
      agreedTotalPkr: 1_200_000,
      depositRequiredPkr: 300_000,
      paymentStatus: "partially_paid",
    })
    const appUpdatePayload = mockControls.updates.find(
      (u) => u.table === schema.applications
    )?.payload as { voucherToken?: string | null; paymentStatus?: string } | undefined
    expect(appUpdatePayload?.paymentStatus).toBe("partially_paid")
    expect(appUpdatePayload?.voucherToken).toBeNull()
  })
})

// ===========================================================================
// AC-5: Rate Hints, <=90d Visa Guard, CSV Export, Duplicate Passport & Phone
// ===========================================================================
describe("Spec 0035 AC-5: Rate Hints, <=90d Visa Guard, CSV Export, Duplicate Passport & Phone SSOT", () => {
  it("computes per-bed sharedRoomType rates, supports quint, and honors lockedVisaRatePerPersonPkr when !includeHotels", () => {
    const hotelId = "550e8400-e29b-41d4-a716-446655440099"
    const catalog = {
      hotels: [
        {
          id: hotelId,
          name: "Swissotel Makkah",
          city: "makkah" as const,
        },
      ],
      hotelTariffHints: {
        [hotelId]: {
          sharingPriceSar: 45,
          roomPriceSar: 400,
          doublePriceSar: 400,
          triplePriceSar: 450,
          quadPriceSar: 480,
          breakfastPriceSarPerPax: 0,
          halfBoardPriceSarPerPax: 0,
          fullBoardPriceSarPerPax: 0,
        },
      },
      visaRateCards: [
        {
          tier: "short_term" as const,
          pricePkr: 42_500,
          withMasar15DaysSar: 515,
        },
      ],
    }

    const doubleHints = calculateApplicationRateHints(
      {
        includeVisa: true,
        includeHotels: true,
        ksaArrivalDate: "2027-01-01",
        ksaDepartureDate: "2027-01-10",
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        hotelStays: [
          {
            city: "makkah",
            hotelId,
            nights: 4,
            roomCategory: "shared",
            sharedRoomType: "double",
          },
        ],
      },
      catalog,
      75
    )
    // 400 / 2 = 200 SAR/bed * 2 beds * 4 nights = 1,600 SAR
    expect(doubleHints.makkahHotelHint.totalSar).toBe(1_600)

    const tripleHints = calculateApplicationRateHints(
      {
        includeVisa: true,
        includeHotels: true,
        ksaArrivalDate: "2027-01-01",
        ksaDepartureDate: "2027-01-10",
        totalPassportCount: 3,
        bedAndSeatCount: 3,
        hotelStays: [
          {
            city: "makkah",
            hotelId,
            nights: 2,
            roomCategory: "shared",
            sharedRoomType: "triple",
          },
        ],
      },
      catalog,
      75
    )
    // 450 / 3 = 150 SAR/bed * 3 beds * 2 nights = 900 SAR
    expect(tripleHints.makkahHotelHint.totalSar).toBe(900)

    const quadAndQuintHints = calculateApplicationRateHints(
      {
        includeVisa: true,
        includeHotels: true,
        ksaArrivalDate: "2027-01-01",
        ksaDepartureDate: "2027-01-10",
        totalPassportCount: 5,
        bedAndSeatCount: 5,
        hotelStays: [
          {
            city: "makkah",
            hotelId,
            nights: 2,
            roomCategory: "shared",
            sharedRoomType: "quad",
          },
          {
            city: "makkah",
            hotelId,
            nights: 1,
            roomCategory: "shared",
            sharedRoomType: "quint",
          },
        ],
      },
      catalog,
      75
    )
    // quad: (480/4)=120 * 5 * 2 = 1,200; quint: fallback 45 * 5 * 1 = 225 -> 1,425 SAR
    expect(quadAndQuintHints.makkahHotelHint.totalSar).toBe(1_425)

    const lockedVisaHints = calculateApplicationRateHints(
      {
        includeVisa: true,
        includeHotels: false,
        totalKsaDays: 14,
        totalPassportCount: 3,
        bedAndSeatCount: 3,
        lockedVisaRatePerPersonPkr: 39_500,
      },
      catalog,
      75
    )
    expect(lockedVisaHints.visaHint.totalSar).toBe(0)
    expect(lockedVisaHints.visaHint.totalPkr).toBe(118_500)
  })

  it("enforces <=90d visa duration cap and supports allowOverMaxDays UI escape hatch", () => {
    const rates = { shortTermPricePkr: 42_500, longTermPricePkr: 68_000 }
    expect(() =>
      calculateVisaTierAndCost("2027-01-01", "2027-04-05", 2, rates)
    ).toThrow(RangeError)

    const uiPreview = calculateVisaTierAndCost(
      "2027-01-01",
      "2027-04-05",
      2,
      rates,
      { allowOverMaxDays: true }
    )
    expect(uiPreview.totalKsaDays).toBe(95)
    expect(uiPreview.totalVisaCostPkr).toBe(0)
    expect(uiPreview.bracketLabel).toBe("Exceeds 90-Day Visa Cap")
  })

  it("delegates normalizeWhatsappNumber cleanly to E.164 WhatsApp phone SSOT", () => {
    expect(normalizeWhatsappNumber("+44 (0) 7911 123456")).toBe("447911123456")
    expect(normalizeWhatsappNumber("0300-1234567")).toBe("923001234567")
  })

  it("exports strict agreedTotalPkr in CSV, keeps ksa*Dates null on non-Saudi tickets, and blocks duplicate passports per booking", async () => {
    mockControls.currentUserRole = "super_admin"
    mockControls.selectHandler = (table) => {
      if (table === schema.applications) {
        return [
          {
            referenceNumber: "ART-CSV-001",
            customerName: "Tariq",
            customerPhone: "+923001234567",
            customerCity: "Lahore",
            source: "custom_builder",
            status: "approved",
            ksaArrivalDate: "2027-02-01",
            ksaDepartureDate: "2027-02-15",
            totalPassportCount: 2,
            agreedTotalPkr: 480_000,
            amountPaidPkr: 120_000,
            paymentStatus: "deposit_paid",
            createdAt: new Date("2027-01-10T08:00:00Z"),
            utmSource: null,
            utmMedium: null,
            utmCampaign: null,
            utmContent: null,
            utmTerm: null,
            landingPage: null,
            httpReferrer: null,
          },
        ]
      }
      return []
    }
    const csvRes = await exportApplicationsCsvAction({})
    expect(csvRes.success).toBe(true)
    if (csvRes.success) {
      expect(csvRes.csvContent).toContain('"Agreed Total (PKR)"')
      expect(csvRes.csvContent).toContain('"480000"')
    }

    // Non-Saudi UAE One-Way group ticket stores null KSA dates
    mockControls.inserts = []
    mockControls.selectHandler = (table) => {
      if (table === schema.groupTickets) {
        return [
          {
            id: TICKET_ID,
            category: "uae_one_way",
            sector: "LHE-DXB",
            airlineNameSnapshot: "Emirates",
            outboundFlightNumber: "EK-625",
            outboundDate: "2099-03-01",
            returnFlightNumber: null,
            returnDate: null,
            isRoundTrip: false,
            destinationCode: "DXB",
            departureCityId: null,
            airlineId: null,
            supplierId: null,
            totalSeats: 20,
            bookedSeats: 0,
            status: "open",
            isActive: true,
            adultPricePkr: 95_000,
            childPricePkr: 85_000,
            infantPricePkr: 25_000,
            netAdultPkr: 80_000,
            netChildPkr: 70_000,
            netInfantPkr: 20_000,
          },
        ]
      }
      return []
    }
    const ticketBookingRes = await submitGroupTicketApplication({
      groupTicketId: TICKET_ID,
      passengers: { adults: 1, children: 0, infants: 0 },
      contact: {
        customerName: "DXB Traveller",
        customerPhone: "03001234567",
        customerWhatsapp: "03001234567",
        customerCity: "Lahore",
      },
    })
    expect(ticketBookingRes.success).toBe(true)
    const insertedTicketApp = mockControls.inserts.find(
      (i) => i.table === schema.applications
    )?.payload as
      | { ksaArrivalDate?: unknown; ksaDepartureDate?: unknown; totalKsaDays?: unknown }
      | undefined
    expect(insertedTicketApp?.ksaArrivalDate).toBeNull()
    expect(insertedTicketApp?.ksaDepartureDate).toBeNull()
    expect(insertedTicketApp?.totalKsaDays).toBeNull()

    // Duplicate passport guard inside savePilgrimTravellerDetailsAction
    const rawPortalToken = "a_valid_test_portal_token_0123456789_abcdef"
    const portalHash = hashDocumentPortalToken(rawPortalToken)
    mockControls.docPortalCookieValue = signDocumentPortalSessionCookie({
      applicationId: APP_ID,
      tokenHash: portalHash,
    })
    mockControls.findFirstApplication = {
      id: APP_ID,
      referenceNumber: "ART-DUP-PASS",
      source: "custom_builder",
      status: "approved",
      customerName: "Family Lead",
      customerCity: "Lahore",
      customerPhone: "+923001234567",
      customerWhatsapp: "+923001234567",
      customerEmail: null,
      adults: 2,
      children: 0,
      infants: 0,
      totalPassportCount: 2,
      ksaArrivalDate: "2027-01-10",
      ksaDepartureDate: "2027-01-24",
      totalKsaDays: 15,
      paymentStatus: "deposit_paid",
      documentPortalTokenHash: portalHash,
      documentPortalTokenEncrypted: null,
      groupDeparture: null,
      groupTicket: null,
    }
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: TRAVELLER_ID,
            application_id: APP_ID,
            slot_index: 2,
            category: "adult",
            category_ordinal: 2,
            full_name: null,
            passport_number: null,
            passport_expiry_date: null,
            national_id_number: null,
            expiry_override_by_staff: false,
            expiry_override_reason: null,
            pii_purged_at: null,
          },
        ],
      },
    ]
    mockControls.selectHandler = (table, cols) => {
      if (table === schema.applications) {
        return [{ paymentStatus: "deposit_paid" }]
      }
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 125_000,
            entryType: "payment",
            verifiedAt: new Date("2027-01-05T10:00:00Z"),
            voidedAt: null,
          },
        ]
      }
      if (table === schema.applicationDocuments) {
        return []
      }
      if (table === schema.applicationTravellers && cols && "id" in cols) {
        return [{ id: "550e8400-e29b-41d4-a716-446655440071" }]
      }
      return []
    }

    const dupPassportRes = await savePilgrimTravellerDetailsAction({
      token: rawPortalToken,
      travellerId: TRAVELLER_ID,
      fullName: "Second Pilgrim",
      passportNumber: "ab123456",
      passportExpiryDate: "2029-05-01",
      nationalIdNumber: null,
    })
    expect(dupPassportRes).toMatchObject({
      success: false,
      statusCode: 422,
      code: "DUPLICATE_PASSPORT_NUMBER",
    })
  })
})
