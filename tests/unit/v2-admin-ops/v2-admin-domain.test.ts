import { describe, expect, it } from "vitest"
import {
  buildCustomerWhatsAppScheduleAlertHref,
  computeFulfillmentLinePayableState,
  computePaymentAllocationPlan,
  evaluatePassport180DayRule,
  evaluateQuoteMarginFloor,
  generateCustomerCode,
  generateCustomerQuoteCode,
  generatePublicShareToken,
  isDuplicateBankReferenceError,
  redactCommandRadarForRole,
  redactCustomerQuoteForRole,
  redactFulfillmentLinesForRole,
  type CommandRadarData,
  type CustomerQuoteRecord,
  type FulfillmentLineRecord,
} from "@/lib/domain/v2-admin-ops"

describe("V2 Admin OS Domain Helpers (covers: AC-1, AC-2, AC-3, AC-4)", () => {
  describe("evaluatePassport180DayRule (RT-14, SAER-WIN-07)", () => {
    it("returns missing when expiry is null or blank", () => {
      const res = evaluatePassport180DayRule(null, "2026-12-01")
      expect(res).toEqual({
        status: "missing",
        daysRemaining: null,
        anchorDateIso: "2026-12-01",
        requiresOverride: false,
        warningMessage: null,
      })

      const blank = evaluatePassport180DayRule("   ", "2026-12-01")
      expect(blank.status).toBe("missing")
      expect(blank.requiresOverride).toBe(false)
    })

    it("falls back to today UTC when anchorTravelDate is absent", () => {
      const fixedNow = Date.UTC(2026, 5, 1) // 2026-06-01
      const res = evaluatePassport180DayRule("2026-11-28", null, fixedNow)
      expect(res.anchorDateIso).toBe("2026-06-01")
      expect(res.daysRemaining).toBe(180)
      expect(res.status).toBe("valid")
      expect(res.requiresOverride).toBe(false)
    })

    it("flags expired passports (< 0 days)", () => {
      const res = evaluatePassport180DayRule("2026-11-30", "2026-12-01")
      expect(res.status).toBe("expired")
      expect(res.daysRemaining).toBe(-1)
      expect(res.requiresOverride).toBe(true)
      expect(res.warningMessage).toContain("expired")
    })

    it("flags exact 179-day warning boundary and passes exact 180-day valid boundary", () => {
      // 2026-12-01 + 179 days = 2027-05-29
      const d179 = evaluatePassport180DayRule("2027-05-29", "2026-12-01")
      expect(d179.daysRemaining).toBe(179)
      expect(d179.status).toBe("under_180_days")
      expect(d179.requiresOverride).toBe(true)
      expect(d179.warningMessage).toContain("179 days")

      // 2026-12-01 + 180 days = 2027-05-30
      const d180 = evaluatePassport180DayRule("2027-05-30", "2026-12-01")
      expect(d180.daysRemaining).toBe(180)
      expect(d180.status).toBe("valid")
      expect(d180.requiresOverride).toBe(false)
      expect(d180.warningMessage).toBeNull()
    })
  })

  describe("computeFulfillmentLinePayableState (D-05, RT-03)", () => {
    it("computes unpaid, partial_paid, and settled with SAR × ROE rounding", () => {
      // 1250.5 SAR * 75.33 = 94200.165 -> 94200 PKR
      const unpaid = computeFulfillmentLinePayableState({
        netPayableAmount: 1250.5,
        roeAtBooking: 75.33,
        paidToSupplierPkr: 0,
      })
      expect(unpaid.netPayablePkr).toBe(94_200)
      expect(unpaid.balanceDuePkr).toBe(94_200)
      expect(unpaid.payableStatus).toBe("unpaid")
      expect(unpaid.refundPending).toBe(false)

      const partial = computeFulfillmentLinePayableState({
        netPayableAmount: 1250.5,
        roeAtBooking: 75.33,
        paidToSupplierPkr: 50_000,
      })
      expect(partial.balanceDuePkr).toBe(44_200)
      expect(partial.payableStatus).toBe("partial_paid")

      const settled = computeFulfillmentLinePayableState({
        netPayableAmount: 1250.5,
        roeAtBooking: 75.33,
        paidToSupplierPkr: 94_200,
        fxVariancePkr: 450,
      })
      expect(settled.balanceDuePkr).toBe(0)
      expect(settled.fxVariancePkr).toBe(450)
      expect(settled.payableStatus).toBe("settled")
    })

    it("tracks refundPending and refunded on cancelled lines with cancellation fees", () => {
      const pending = computeFulfillmentLinePayableState({
        netPayableAmount: 200_000,
        roeAtBooking: 1,
        paidToSupplierPkr: 150_000,
        supplierCancellationFeePkr: 30_000,
        supplierRefundReceivedPkr: 20_000,
        isCancelled: true,
      })
      expect(pending.refundDuePkr).toBe(120_000)
      expect(pending.refundPending).toBe(true)
      expect(pending.balanceDuePkr).toBe(0)
      expect(pending.payableStatus).toBe("cancelled")

      const refunded = computeFulfillmentLinePayableState({
        netPayableAmount: 200_000,
        roeAtBooking: 1,
        paidToSupplierPkr: 150_000,
        supplierCancellationFeePkr: 30_000,
        supplierRefundReceivedPkr: 120_000,
        isCancelled: true,
      })
      expect(refunded.refundDuePkr).toBe(120_000)
      expect(refunded.refundPending).toBe(false)
      expect(refunded.payableStatus).toBe("refunded")
    })
  })

  describe("computePaymentAllocationPlan (RT-03)", () => {
    it("handles exact split and unallocated wallet credit remainder", () => {
      const exact = computePaymentAllocationPlan(300_000, [
        { fulfillmentLineId: "line-1", allocatedPkr: 180_000 },
        { fulfillmentLineId: "line-2", allocatedPkr: 120_000 },
      ])
      expect(exact).toEqual({
        ok: true,
        totalAllocatedPkr: 300_000,
        unallocatedPkr: 0,
      })

      const withCredit = computePaymentAllocationPlan(500_000, [
        { fulfillmentLineId: "line-1", allocatedPkr: 225_000 },
      ])
      expect(withCredit).toEqual({
        ok: true,
        totalAllocatedPkr: 225_000,
        unallocatedPkr: 275_000,
      })
    })

    it("rejects over-allocation, duplicate lines, and non-positive amounts", () => {
      const over = computePaymentAllocationPlan(100_000, [
        { fulfillmentLineId: "line-1", allocatedPkr: 60_000 },
        { fulfillmentLineId: "line-2", allocatedPkr: 50_000 },
      ])
      expect(over.ok).toBe(false)

      const dup = computePaymentAllocationPlan(100_000, [
        { fulfillmentLineId: "line-1", allocatedPkr: 30_000 },
        { fulfillmentLineId: "line-1", allocatedPkr: 20_000 },
      ])
      expect(dup.ok).toBe(false)

      const zero = computePaymentAllocationPlan(0, [])
      expect(zero.ok).toBe(false)
    })
  })

  describe("evaluateQuoteMarginFloor (D-09)", () => {
    it("passes through nulls when totalNetCostPkr is null", () => {
      expect(
        evaluateQuoteMarginFloor({
          totalRetailPkr: 250_000,
          totalNetCostPkr: null,
          minMarginPkr: 20_000,
        })
      ).toEqual({
        marginPkr: null,
        minAllowedRetailPkr: null,
        belowMinMargin: false,
      })
    })

    it("flags quotes strictly below net + minMarginPkr", () => {
      expect(
        evaluateQuoteMarginFloor({
          totalRetailPkr: 219_999,
          totalNetCostPkr: 200_000,
          minMarginPkr: 20_000,
        })
      ).toEqual({
        marginPkr: 19_999,
        minAllowedRetailPkr: 220_000,
        belowMinMargin: true,
      })

      expect(
        evaluateQuoteMarginFloor({
          totalRetailPkr: 220_000,
          totalNetCostPkr: 200_000,
          minMarginPkr: 20_000,
        })
      ).toEqual({
        marginPkr: 20_000,
        minAllowedRetailPkr: 220_000,
        belowMinMargin: false,
      })
    })
  })

  describe("isDuplicateBankReferenceError (SAER-WIN-07)", () => {
    it("detects direct and nested Drizzle cause 23505 constraint errors", () => {
      expect(
        isDuplicateBankReferenceError({
          code: "23505",
          constraint: "uq_supplier_payments_non_voided_bank_ref",
        })
      ).toBe(true)

      expect(
        isDuplicateBankReferenceError({
          message: "Failed query",
          cause: {
            code: "23505",
            message:
              'duplicate key value violates unique constraint "uq_app_payments_non_voided_bank_ref"',
          },
        })
      ).toBe(true)

      expect(
        isDuplicateBankReferenceError({
          code: "23503",
          message: "foreign key violation",
        })
      ).toBe(false)
    })
  })

  describe("buildCustomerWhatsAppScheduleAlertHref (SAER-WIN-01)", () => {
    it("creates sanitized wa.me link with ART reference and zero vendor leakage", () => {
      const href = buildCustomerWhatsAppScheduleAlertHref({
        customerPhone: "0327-4029701",
        customerName: "Tariq Mehmood",
        referenceNumber: "UPK-202612-ABCD",
        oldSchedule: {
          outboundFlightNumber: "SV-733",
          departureDate: "2027-01-10",
          outboundTime: "04:00",
        },
        newSchedule: {
          outboundFlightNumber: "SV-733",
          departureDate: "2027-01-10",
          outboundTime: "06:30",
        },
      })
      expect(href.startsWith("https://wa.me/923274029701?text=")).toBe(true)
      const decoded = decodeURIComponent(href.split("?text=")[1] ?? "")
      expect(decoded).toContain("ART-202612-ABCD")
      expect(decoded).not.toContain("UPK-")
      expect(decoded).toContain("04:00")
      expect(decoded).toContain("06:30")
      expect(decoded.toLowerCase()).not.toContain("upsky")
      expect(decoded.toLowerCase()).not.toContain("saer")
    })
  })

  describe("Code & token generators", () => {
    it("generates ART-CUS, ART-QT codes and 48-char hex share tokens", () => {
      const fixedDate = new Date("2026-12-30T10:00:00.000Z")
      expect(generateCustomerCode(fixedDate)).toMatch(/^ART-CUS-20261230-[A-Z0-9]{4}$/)
      expect(generateCustomerQuoteCode(fixedDate)).toMatch(/^ART-QT-20261230-[A-Z0-9]{4}$/)
      expect(generatePublicShareToken()).toMatch(/^[0-9a-f]{48}$/)
    })
  })

  describe("Strict T-061 Server-Side Redactors", () => {
    it("strips all wholesale net cost, margin, and supplier identity keys from quotes for staff", () => {
      const quote: CustomerQuoteRecord = {
        id: "q-1",
        quoteCode: "ART-QT-20261230-AB12",
        customerId: "c-1",
        customerName: "Amina Khan",
        customerWhatsapp: "+923001234567",
        title: "Family Umrah via UpSky Travels",
        status: "pending_discount_approval",
        publicShareToken: "abc123",
        adults: 4,
        children: 1,
        childrenWithoutBed: 0,
        infants: 0,
        validUntilIso: null,
        customerNotes: "Near Haram gate",
        internalNotes: "Quoted via SAER.PK backup",
        approvedDiscountByUserId: null,
        approvedDiscountAtIso: null,
        version: 1,
        createdAtIso: "2026-12-30T00:00:00.000Z",
        updatedAtIso: "2026-12-30T00:00:00.000Z",
        options: [
          {
            id: "o-1",
            quoteId: "q-1",
            optionOrder: 1,
            label: "Option A · UpSky 4-Star",
            sourceKind: "umrah_package",
            sourcePackageOptionId: "pkg-1",
            sourceGroupTicketId: null,
            sourceLiveGdsQuoteId: null,
            primaryRoomTier: "quad",
            roomMixJson: [
              {
                roomTier: "quad",
                paxCount: 5,
                roomCount: 1,
                unitRetailPkr: 280_000,
                unitNetPkr: 255_000,
              },
            ],
            immutableSnapshotJson: {
              schemaVersion: 1,
              capturedAtIso: "2026-12-30T00:00:00.000Z",
              sourceKind: "umrah_package",
              supplierId: "sup-upsky-id",
              vendorExternalRef: "UPK-SECRET-99",
              optionCode: "UPK-OPT-12",
              stays: [
                {
                  leg: 1,
                  city: "makkah",
                  name: "Pullman Zamzam",
                  isShuttle: false,
                  orSimilar: false,
                  nights: 7,
                },
              ],
              pricing: {
                totalRetailPkr: 1_400_000,
                totalNetCostPkr: 1_275_000,
                commissionDeductionPkr: 22_000,
              },
            },
            totalRetailPkr: 1_400_000,
            totalNetCostPkr: 1_275_000,
            marginPkr: 125_000,
            minAllowedRetailPkr: 1_450_000,
            belowMinMargin: true,
            isRecommended: true,
            isSelectedByCustomer: false,
            createdAtIso: "2026-12-30T00:00:00.000Z",
            updatedAtIso: "2026-12-30T00:00:00.000Z",
          },
        ],
      }

      const staffSerialized = JSON.stringify(
        redactCustomerQuoteForRole(quote, "staff")
      )
      expect(staffSerialized).not.toContain("totalNetCostPkr")
      expect(staffSerialized).not.toContain("marginPkr")
      expect(staffSerialized).not.toContain("minAllowedRetailPkr")
      expect(staffSerialized).not.toContain("unitNetPkr")
      expect(staffSerialized).not.toContain("commissionDeductionPkr")
      expect(staffSerialized).not.toContain("sup-upsky-id")
      expect(staffSerialized).not.toContain("UPK-SECRET-99")
      expect(staffSerialized).not.toContain("UpSky")
      expect(staffSerialized).not.toContain("SAER.PK")
      expect(staffSerialized).toContain("ART-OPT-12")
      expect(staffSerialized).toContain('"belowMinMargin":true')

      const superAdminView = redactCustomerQuoteForRole(quote, "super_admin")
      expect(superAdminView.options[0]?.totalNetCostPkr).toBe(1_275_000)
    })

    it("strips wholesale & supplier fields from fulfillment lines for staff while keeping SAER warning mode", () => {
      const lines: FulfillmentLineRecord[] = [
        {
          id: "bfl-1",
          applicationId: "app-1",
          supplierId: "sup-saer",
          supplierName: "SAER.PK",
          lineKind: "umrah_package",
          description: "SAER.PK Makkah Hotel Block",
          supplierBookingRef: "SR-9988",
          seatFulfillmentMode: "prepaid_unheld",
          holdExpiresAtIso: "2026-12-31T12:00:00.000Z",
          currency: "SAR",
          netPayableAmount: 1000,
          roeAtBooking: 75,
          netPayablePkr: 75_000,
          paidToSupplierPkr: 25_000,
          balanceDuePkr: 50_000,
          payableStatus: "partial_paid",
          refundPending: false,
          refundDuePkr: 0,
          quoteDriftPkr: 2_500,
          supplierCancellationFeePkr: 0,
          supplierRefundReceivedPkr: 0,
          fxVariancePkr: 500,
          version: 2,
          notes: "Pay via UpSky portal backup",
          createdAtIso: "2026-12-30T00:00:00.000Z",
          updatedAtIso: "2026-12-30T00:00:00.000Z",
        },
      ]

      const staffSerialized = JSON.stringify(
        redactFulfillmentLinesForRole(lines, "staff")
      )
      expect(staffSerialized).not.toContain("supplierName")
      expect(staffSerialized).not.toContain("supplierId")
      expect(staffSerialized).not.toContain("netPayable")
      expect(staffSerialized).not.toContain("paidToSupplier")
      expect(staffSerialized).not.toContain("balanceDuePkr")
      expect(staffSerialized).not.toContain("roeAtBooking")
      expect(staffSerialized).not.toContain("fxVariance")
      expect(staffSerialized).not.toContain("SAER.PK")
      expect(staffSerialized).not.toContain("UpSky")
      expect(staffSerialized).toContain('"seatFulfillmentMode":"prepaid_unheld"')
    })

    it("strips supplierSummary, pendingDiscounts, and hold supplierName from Command Radar for staff", () => {
      const radar: CommandRadarData = {
        generatedAtIso: "2026-12-30T00:00:00.000Z",
        scheduleAlerts: [],
        expiringHolds: [
          {
            id: "h-1",
            applicationId: "app-1",
            referenceNumber: "ART-1001",
            customerName: "Usman",
            supplierId: "sup-1",
            supplierName: "Travel Network & Tours",
            lineKind: "flight_group",
            description: "Travel Network SV-733 Hold",
            seatFulfillmentMode: "held_allotment",
            holdExpiresAtIso: "2026-12-31T00:00:00.000Z",
            payableStatus: "unpaid",
            hoursRemaining: 24,
            isExpired: false,
            balanceDuePkr: 350_000,
          },
        ],
        overdueBalances: [],
        passportAlerts: [],
        unverifiedPaymentCount: 2,
        pendingDiscounts: [
          {
            quoteId: "q-1",
            quoteCode: "ART-QT-1",
            title: "Discounted Quote",
            customerName: "Ali",
            flaggedOptionCount: 1,
            maxShortfallPkr: 15_000,
            createdAtIso: "2026-12-30T00:00:00.000Z",
          },
        ],
        supplierSummary: {
          totalPayableDuePkr: 1_200_000,
          unpaidLineCount: 4,
          unallocatedWalletCreditPkr: 350_000,
          activeWalletTransferCount: 1,
        },
      }

      const staffSerialized = JSON.stringify(
        redactCommandRadarForRole(radar, "staff")
      )
      expect(staffSerialized).not.toContain("supplierSummary")
      expect(staffSerialized).not.toContain("pendingDiscounts")
      expect(staffSerialized).not.toContain("supplierName")
      expect(staffSerialized).not.toContain("balanceDuePkr")
      expect(staffSerialized).not.toContain("Travel Network")
      expect(staffSerialized).toContain('"unverifiedPaymentCount":2')
    })
  })
})
