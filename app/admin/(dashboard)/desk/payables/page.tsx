import Link from "next/link"
import { redirect } from "next/navigation"
import { asc, desc, eq, inArray } from "drizzle-orm"

import {
  SupplierPayablesClient,
  type PayableFulfillmentLineRow,
  type PayableSupplierOption,
  type SupplierPaymentRow,
} from "@/components/admin/desk/supplier-payables-client"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { db } from "@/db"
import { applications } from "@/db/schema/applications"
import {
  bookingFulfillmentLines,
  supplierPaymentAllocations,
  supplierPayments,
} from "@/db/schema/fulfillment"
import { suppliers } from "@/db/schema/suppliers"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { computeFulfillmentLinePayableState } from "@/lib/domain/v2-admin-ops"

export const metadata = {
  title: "Supplier Payables Ledger | Al Ramlah Travels Admin",
}

export default async function AdminSupplierPayablesPage() {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  // Strict `CONST-SEC-04` / `T-061`: supplier payables are `super_admin`-only.
  if (session.user.role !== "super_admin") {
    redirect("/admin/desk")
  }

  const [supplierRows, lineRows, paymentRows] = await Promise.all([
    db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        adapter: suppliers.vendorAdapter,
        seatFulfillmentMode: suppliers.seatFulfillmentMode,
      })
      .from(suppliers)
      .where(eq(suppliers.isActive, true))
      .orderBy(asc(suppliers.name))
      .catch((err) => {
        console.error("[payables-page] Failed loading suppliers:", err)
        return []
      }),
    db
      .select({
        line: bookingFulfillmentLines,
        applicationRef: applications.referenceNumber,
        customerName: applications.customerName,
        supplierName: suppliers.name,
      })
      .from(bookingFulfillmentLines)
      .innerJoin(
        applications,
        eq(bookingFulfillmentLines.applicationId, applications.id)
      )
      .innerJoin(
        suppliers,
        eq(bookingFulfillmentLines.supplierId, suppliers.id)
      )
      .orderBy(desc(bookingFulfillmentLines.createdAt))
      .limit(200)
      .catch((err) => {
        console.error("[payables-page] Failed loading fulfillment lines:", err)
        return []
      }),
    db
      .select({
        payment: supplierPayments,
        supplierName: suppliers.name,
      })
      .from(supplierPayments)
      .innerJoin(suppliers, eq(supplierPayments.supplierId, suppliers.id))
      .orderBy(desc(supplierPayments.createdAt))
      .limit(150)
      .catch((err) => {
        console.error("[payables-page] Failed loading supplier payments:", err)
        return []
      }),
  ])

  const paymentIds = paymentRows.map((row) => row.payment.id)
  const allocationRows =
    paymentIds.length > 0
      ? await db
          .select({
            id: supplierPaymentAllocations.id,
            supplierPaymentId: supplierPaymentAllocations.supplierPaymentId,
            fulfillmentLineId: supplierPaymentAllocations.fulfillmentLineId,
            allocatedPkr: supplierPaymentAllocations.allocatedPkr,
          })
          .from(supplierPaymentAllocations)
          .where(
            inArray(supplierPaymentAllocations.supplierPaymentId, paymentIds)
          )
          .catch((err) => {
            console.error("[payables-page] Failed loading allocations:", err)
            return []
          })
      : []

  const allocationsByPayment = new Map<
    string,
    Array<{ id: string; fulfillmentLineId: string; allocatedPkr: number }>
  >()
  for (const alloc of allocationRows) {
    const entry = {
      id: alloc.id,
      fulfillmentLineId: alloc.fulfillmentLineId,
      allocatedPkr: alloc.allocatedPkr,
    }
    const existing = allocationsByPayment.get(alloc.supplierPaymentId)
    if (existing) {
      existing.push(entry)
    } else {
      allocationsByPayment.set(alloc.supplierPaymentId, [entry])
    }
  }

  const supplierOptions: PayableSupplierOption[] = supplierRows

  const fulfillmentLines: PayableFulfillmentLineRow[] = lineRows.map((row) => {
    const payable = computeFulfillmentLinePayableState({
      netPayableAmount: Number(row.line.netPayableAmount),
      roeAtBooking: Number(row.line.roeAtBooking),
      paidToSupplierPkr: row.line.paidToSupplierPkr,
      supplierCancellationFeePkr: row.line.supplierCancellationFeePkr,
      supplierRefundReceivedPkr: row.line.supplierRefundReceivedPkr,
      fxVariancePkr: row.line.fxVariancePkr,
      isCancelled: row.line.payableStatus === "cancelled",
    })

    return {
      id: row.line.id,
      applicationId: row.line.applicationId,
      applicationRef: row.applicationRef,
      customerName: row.customerName,
      supplierId: row.line.supplierId,
      supplierName: row.supplierName,
      lineKind: row.line.lineKind,
      description: row.line.description,
      supplierBookingRef: row.line.supplierBookingRef,
      seatFulfillmentMode: row.line.seatFulfillmentMode,
      currency: row.line.currency,
      netPayablePkr: row.line.netPayablePkr,
      paidToSupplierPkr: row.line.paidToSupplierPkr,
      balanceDuePkr: payable.balanceDuePkr,
      payableStatus: row.line.payableStatus,
      refundPending: payable.refundPending,
      refundDuePkr: payable.refundDuePkr,
      createdAtIso: row.line.createdAt.toISOString(),
    }
  })

  const payments: SupplierPaymentRow[] = paymentRows.map((row) => ({
    id: row.payment.id,
    supplierId: row.payment.supplierId,
    supplierName: row.supplierName,
    entryType: row.payment.entryType,
    amountPkr: row.payment.amountPkr,
    unallocatedPkr: row.payment.unallocatedPkr,
    paymentMethod: row.payment.paymentMethod,
    bankReference: row.payment.bankReference,
    notes: row.payment.notes,
    duplicateBankRefOverride: row.payment.duplicateBankRefOverrideById !== null,
    voidedAtIso: row.payment.voidedAt?.toISOString() ?? null,
    voidReason: row.payment.voidReason,
    createdAtIso: row.payment.createdAt.toISOString(),
    allocations: allocationsByPayment.get(row.payment.id) ?? [],
  }))

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin" />}>
              Admin
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/admin/desk" />}>
              Bookings &amp; Inquiries Desk
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Supplier Payables</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <SupplierPayablesClient
        suppliers={supplierOptions}
        initialLines={fulfillmentLines}
        initialPayments={payments}
      />
    </div>
  )
}
