import { beforeEach, describe, expect, it, vi } from "vitest"

const mockSession = {
  user: {
    id: "user-super-1",
    name: "Admin User",
    email: "admin@alramlahtravels.com",
    role: "super_admin" as "super_admin" | "staff",
    isActive: true,
    mustChangePassword: false,
  },
}

const mockRequireAdmin = vi.fn(async () => mockSession)
const mockRequireSuperAdmin = vi.fn(async () => {
  if (mockSession.user.role !== "super_admin") {
    throw new Error("Forbidden: Super Administrator privilege required")
  }
  return mockSession
})

const selectResultsQueue: unknown[] = []
const updateResultsQueue: unknown[] = []
const insertResultsQueue: unknown[] = []
const insertedValues: Array<{ table: unknown; values: unknown }> = []
const updatedValues: Array<{ table: unknown; values: unknown }> = []
let insertError: unknown = null

function makeSelectChain(result: unknown) {
  const promise = Promise.resolve(result)
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    groupBy: () => chain,
    limit: () => promise,
    for: () => promise,
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  }
  return chain
}

function makeUpdateChain(result: unknown) {
  const promise = Promise.resolve(result)
  const chain = {
    set: (values: unknown) => {
      updatedValues.push({ table: "update", values })
      return chain
    },
    where: () => chain,
    returning: () => promise,
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  }
  return chain
}

function makeInsertChain(table: unknown, result: unknown) {
  const chain = {
    values: (values: unknown) => {
      if (insertError) {
        const err = insertError
        insertError = null
        return {
          returning: () => Promise.reject(err),
          then: (_onFulfilled: unknown, onRejected?: (e: unknown) => unknown) =>
            Promise.reject(err).catch(onRejected),
        }
      }
      insertedValues.push({ table, values })
      const promise = Promise.resolve(result)
      return {
        returning: () => promise,
        then: promise.then.bind(promise),
        catch: promise.catch.bind(promise),
      }
    },
  }
  return chain
}

const mockDb = {
  select: () => makeSelectChain(selectResultsQueue.shift() ?? []),
  update: () => makeUpdateChain(updateResultsQueue.shift() ?? []),
  insert: (table: unknown) =>
    makeInsertChain(table, insertResultsQueue.shift() ?? []),
  delete: () => ({
    where: () => ({
      returning: () => Promise.resolve([]),
    }),
  }),
}

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: () => mockRequireAdmin(),
  requireSuperAdmin: () => mockRequireSuperAdmin(),
}))

vi.mock("@/db", () => ({
  db: mockDb,
  withTransaction: async <T>(fn: (tx: typeof mockDb) => Promise<T>) =>
    fn(mockDb),
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

const SOURCE_ID = "11111111-1111-4111-8111-111111111111"
const TARGET_ID = "22222222-2222-4222-8222-222222222222"
const QUOTE_ID = "33333333-3333-4333-8333-333333333333"
const SUPPLIER_ID = "44444444-4444-4444-8444-444444444444"
const LINE_ID = "55555555-5555-4555-8555-555555555555"
const TRAVELLER_ID = "66666666-6666-4666-8666-666666666666"
const ALERT_ID = "77777777-7777-4777-8777-777777777777"

describe("V2 Admin OS Server Actions (covers: AC-1, AC-2, AC-3, AC-4)", () => {
  beforeEach(() => {
    selectResultsQueue.length = 0
    updateResultsQueue.length = 0
    insertResultsQueue.length = 0
    insertedValues.length = 0
    updatedValues.length = 0
    insertError = null
    mockSession.user.role = "super_admin"
    vi.clearAllMocks()
  })

  it("mergeCustomersAction rejects staff (403), rejects same ID (422), and merges multi-SIM phones for super_admin", async () => {
    const { mergeCustomersAction } = await import("@/app/actions/customers")

    // Staff rejected with 403
    mockSession.user.role = "staff"
    const denied = await mergeCustomersAction({
      sourceCustomerId: SOURCE_ID,
      targetCustomerId: TARGET_ID,
    })
    expect(denied.ok).toBe(false)
    if (!denied.ok) expect(denied.status).toBe(403)

    // Same ID rejected with 422
    mockSession.user.role = "super_admin"
    const same = await mergeCustomersAction({
      sourceCustomerId: SOURCE_ID,
      targetCustomerId: SOURCE_ID,
    })
    expect(same.ok).toBe(false)
    if (!same.ok) expect(same.status).toBe(422)

    // Valid merge succeeds
    selectResultsQueue.push(
      [
        {
          id: SOURCE_ID,
          phoneE164: "+923001111111",
          whatsappE164: "+923002222222",
          secondaryPhonesJson: ["+923003333333"],
          mergedIntoCustomerId: null,
        },
      ],
      [
        {
          id: TARGET_ID,
          phoneE164: "+923274029701",
          whatsappE164: "+923274029701",
          secondaryPhonesJson: ["+923003333333"],
          mergedIntoCustomerId: null,
        },
      ]
    )
    updateResultsQueue.push(
      [{ id: "app-1" }, { id: "app-2" }], // applications
      [{ id: "q-1" }], // customer_quotes
      [], // generated_documents
      [{ id: "msg-1" }], // contact_messages
      [], // target secondary phones update
      [] // source mergedIntoCustomerId update
    )
    insertResultsQueue.push([]) // audit_logs

    const merged = await mergeCustomersAction({
      sourceCustomerId: SOURCE_ID,
      targetCustomerId: TARGET_ID,
    })
    expect(merged.ok).toBe(true)
    if (merged.ok) {
      expect(merged.data.repointedApplications).toBe(2)
      expect(merged.data.repointedQuotes).toBe(1)
      expect(merged.data.repointedMessages).toBe(1)
      expect(merged.data.mergedSecondaryPhones).toEqual([
        "+923003333333",
        "+923001111111",
        "+923002222222",
      ])
    }
  })

  it("sendCustomerQuoteAction blocks staff (403, zero net leak) on unapproved belowMinMargin option, then allows super_admin or approved quote", async () => {
    const { sendCustomerQuoteAction } = await import(
      "@/app/actions/customer-quotes"
    )

    // Staff blocked when belowMinMargin && !approvedDiscountAt
    mockSession.user.role = "staff"
    selectResultsQueue.push(
      [
        {
          quote: {
            id: QUOTE_ID,
            quoteCode: "ART-QT-20261230-1111",
            publicShareToken: "tok123",
            approvedDiscountAt: null,
            version: 1,
          },
          customerName: "Zainab Ali",
          customerWhatsapp: "+923274029701",
          customerPhone: "+923274029701",
        },
      ],
      [
        {
          id: "opt-1",
          label: "Option A",
          totalRetailPkr: 240_000,
          totalNetCostPkr: 235_000,
          belowMinMargin: true,
        },
      ]
    )

    const blocked = await sendCustomerQuoteAction({ quoteId: QUOTE_ID })
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) {
      expect(blocked.status).toBe(403)
      expect(JSON.stringify(blocked)).not.toContain("235000")
      expect(JSON.stringify(blocked)).not.toContain("net")
    }

    // Super admin auto-approves & sends
    mockSession.user.role = "super_admin"
    selectResultsQueue.push(
      [
        {
          quote: {
            id: QUOTE_ID,
            quoteCode: "ART-QT-20261230-1111",
            publicShareToken: "tok123",
            approvedDiscountAt: null,
            version: 1,
          },
          customerName: "Zainab Ali",
          customerWhatsapp: "+923274029701",
          customerPhone: "+923274029701",
        },
      ],
      [
        {
          id: "opt-1",
          label: "Option A",
          totalRetailPkr: 240_000,
          totalNetCostPkr: 235_000,
          belowMinMargin: true,
        },
      ]
    )
    updateResultsQueue.push([])
    insertResultsQueue.push([])

    const sent = await sendCustomerQuoteAction({ quoteId: QUOTE_ID })
    expect(sent.ok).toBe(true)
    if (sent.ok) {
      expect(sent.data.status).toBe("sent")
      expect(sent.data.sharePath).toBe("/quote/tok123")
      expect(sent.data.waMeHref).toContain("https://wa.me/923274029701")
    }
  })

  it("recordSupplierPaymentAction enforces super_admin (403), blocks over-allocation (422), maps duplicate TRN 23505 (409), and records unallocated wallet credit", async () => {
    const { recordSupplierPaymentAction } = await import(
      "@/app/actions/fulfillment-payables"
    )

    // Staff blocked with 403
    mockSession.user.role = "staff"
    const denied = await recordSupplierPaymentAction({
      supplierId: SUPPLIER_ID,
      amountPkr: 500_000,
      allocations: [],
    })
    expect(denied.ok).toBe(false)
    if (!denied.ok) expect(denied.status).toBe(403)

    // Over-allocation blocked with 422
    mockSession.user.role = "super_admin"
    const over = await recordSupplierPaymentAction({
      supplierId: SUPPLIER_ID,
      amountPkr: 100_000,
      allocations: [{ fulfillmentLineId: LINE_ID, allocatedPkr: 150_000 }],
    })
    expect(over.ok).toBe(false)
    if (!over.ok) expect(over.status).toBe(422)

    // Duplicate TRN mapped to 409 duplicateBankReference: true
    insertError = {
      code: "23505",
      constraint: "uq_supplier_payments_non_voided_bank_ref",
      message: "duplicate bank ref",
    }
    const dup = await recordSupplierPaymentAction({
      supplierId: SUPPLIER_ID,
      amountPkr: 200_000,
      bankReference: "TRN-9988",
      allocations: [],
    })
    expect(dup.ok).toBe(false)
    if (!dup.ok) {
      expect(dup.status).toBe(409)
      expect(dup.duplicateBankReference).toBe(true)
    }

    // Valid lump-sum with unallocated wallet credit remainder
    selectResultsQueue.push([
      {
        id: LINE_ID,
        supplierId: SUPPLIER_ID,
        netPayableAmount: 300_000,
        roeAtBooking: 1,
        paidToSupplierPkr: 0,
        supplierCancellationFeePkr: 0,
        supplierRefundReceivedPkr: 0,
        fxVariancePkr: 0,
        payableStatus: "unpaid",
        version: 1,
      },
    ])
    insertResultsQueue.push(
      [
        {
          id: "sp-1",
          supplierId: SUPPLIER_ID,
          entryType: "payment",
          amountPkr: 500_000,
          unallocatedPkr: 200_000,
          bankReference: "TRN-NEW-1",
          duplicateBankRefOverrideById: null,
          createdAt: new Date("2026-12-30T10:00:00.000Z"),
        },
      ],
      [], // supplier_payment_allocations
      [] // audit_logs
    )
    updateResultsQueue.push([]) // fulfillment line update

    const saved = await recordSupplierPaymentAction({
      supplierId: SUPPLIER_ID,
      amountPkr: 500_000,
      bankReference: "TRN-NEW-1",
      allocations: [{ fulfillmentLineId: LINE_ID, allocatedPkr: 300_000 }],
    })
    expect(saved.ok).toBe(true)
    if (saved.ok) {
      expect(saved.data.totalAllocatedPkr).toBe(300_000)
      expect(saved.data.unallocatedPkr).toBe(200_000)
    }
  })

  it("updateApplicationTravellerOpsAction enforces 180d passport expiry warning and allows explicit override with reason", async () => {
    const { updateApplicationTravellerOpsAction } = await import(
      "@/app/actions/fulfillment-payables"
    )

    // Without override -> 422 requiresPassportOverride: true
    selectResultsQueue.push([
      {
        traveller: {
          id: TRAVELLER_ID,
          applicationId: "app-1",
          passportExpiryDate: "2029-01-01",
          expiryOverrideByStaff: false,
          expiryOverrideReason: null,
        },
        ksaDepartureDate: "2027-01-10",
        ksaArrivalDate: "2027-01-01",
      },
    ])

    const rejected = await updateApplicationTravellerOpsAction({
      travellerId: TRAVELLER_ID,
      passportExpiryDate: "2027-04-01", // ~81 days from 2027-01-10
      visaStatus: "pending_docs",
      expiryOverrideByStaff: false,
    })
    expect(rejected.ok).toBe(false)
    if (!rejected.ok) {
      expect(rejected.status).toBe(422)
      expect(rejected.requiresPassportOverride).toBe(true)
      expect(rejected.passportCheck?.status).toBe("under_180_days")
    }

    // With override flag + empty reason -> Zod 422
    const missingReason = await updateApplicationTravellerOpsAction({
      travellerId: TRAVELLER_ID,
      passportExpiryDate: "2027-04-01",
      visaStatus: "pending_docs",
      expiryOverrideByStaff: true,
      expiryOverrideReason: "   ",
    })
    expect(missingReason.ok).toBe(false)
    if (!missingReason.ok) expect(missingReason.status).toBe(422)

    // With override + valid reason -> succeeds
    selectResultsQueue.push([
      {
        traveller: {
          id: TRAVELLER_ID,
          applicationId: "app-1",
          passportExpiryDate: "2029-01-01",
          expiryOverrideByStaff: false,
          expiryOverrideReason: null,
        },
        ksaDepartureDate: "2027-01-10",
        ksaArrivalDate: "2027-01-01",
      },
    ])
    updateResultsQueue.push([
      {
        id: TRAVELLER_ID,
        applicationId: "app-1",
        fullName: "Bilal Ahmed",
        passportNumber: "AB1234567",
        passportExpiryDate: "2027-04-01",
        expiryOverrideByStaff: true,
        expiryOverrideReason: "Passport renewal appointment booked at NADRA.",
        travellerStatus: "active",
        visaStatus: "pending_docs",
        eVisaNumber: null,
        eTicketNumber: null,
        roomGroupLabel: "Quad Room 1",
      },
    ])
    insertResultsQueue.push([])

    const approved = await updateApplicationTravellerOpsAction({
      travellerId: TRAVELLER_ID,
      passportExpiryDate: "2027-04-01",
      visaStatus: "pending_docs",
      expiryOverrideByStaff: true,
      expiryOverrideReason: "Passport renewal appointment booked at NADRA.",
      roomGroupLabel: "Quad Room 1",
    })
    expect(approved.ok).toBe(true)
    if (approved.ok) {
      expect(approved.data.expiryOverrideByStaff).toBe(true)
      expect(approved.data.roomGroupLabel).toBe("Quad Room 1")
    }
  })

  it("acknowledgeFlightScheduleAlertAction succeeds for both staff and super_admin", async () => {
    const { acknowledgeFlightScheduleAlertAction } = await import(
      "@/app/actions/fulfillment-payables"
    )

    for (const role of ["staff", "super_admin"] as const) {
      mockSession.user.role = role
      const now = new Date("2026-12-30T11:00:00.000Z")
      updateResultsQueue.push([
        {
          id: ALERT_ID,
          acknowledgedAt: now,
          customersNotifiedAt: now,
        },
      ])
      insertResultsQueue.push([])

      const res = await acknowledgeFlightScheduleAlertAction({
        alertId: ALERT_ID,
        markCustomersNotified: true,
      })
      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.data.alertId).toBe(ALERT_ID)
        expect(res.data.customersNotifiedAtIso).toBe(now.toISOString())
      }
    }
  })
})
