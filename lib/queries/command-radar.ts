import { and, asc, desc, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm"
import { db } from "@/db"
import {
  applications,
  applicationPayments,
  applicationTravellers,
} from "@/db/schema/applications"
import { customerQuoteOptions, customerQuotes, customers } from "@/db/schema/crm-quotes"
import {
  bookingFulfillmentLines,
  flightScheduleAlerts,
  supplierPayments,
} from "@/db/schema/fulfillment"
import { parseScheduleSnapshotJsonb, parseStringArrayJsonb } from "@/db/schema/jsonb-parsers"
import { suppliers } from "@/db/schema/suppliers"
import {
  buildCustomerWhatsAppScheduleAlertHref,
  evaluatePassport180DayRule,
  redactCommandRadarForRole,
  type CommandRadarData,
  type RadarExpiringHoldItem,
  type RadarOverdueBalanceItem,
  type RadarPassportExpiryItem,
  type RadarPendingDiscountItem,
  type RadarScheduleAlertItem,
  type RadarSupplierSummary,
} from "@/lib/domain/v2-admin-ops"
import { toWaMeUrl } from "@/lib/phone"

const MS_PER_HOUR = 3_600_000
const MS_PER_DAY = 86_400_000

function toUtcIsoDate(ms: number): string {
  const d = new Date(ms)
  const y = String(d.getUTCFullYear()).padStart(4, "0")
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function buildOverdueWaMeHref(params: {
  phone: string
  customerName: string
  referenceNumber: string
  balanceDuePkr: number
  dueDate: string | null
}): string {
  const message = [
    `Assalam-o-Alaikum ${params.customerName},`,
    `Friendly reminder from Al Ramlah Travels regarding booking ${params.referenceNumber}.`,
    `Pending balance: PKR ${params.balanceDuePkr.toLocaleString("en-US")}${params.dueDate ? ` (due ${params.dueDate})` : ""}.`,
    "Please share your bank transfer receipt once sent so we can keep your booking confirmed.",
  ].join("\n")
  return toWaMeUrl(params.phone, message)
}

export interface QueryCommandRadarOptions {
  readonly isSuperAdmin: boolean
  readonly nowMs?: number
}

/**
 * Loads actionable live Command Radar feeds for `/admin` (`Spec 0083`, `AC-1`).
 * Each slice fails gracefully to empty defaults if an additive V2 table has not
 * been migrated/seeded yet in an isolated environment, and passes the final
 * payload through `redactCommandRadarForRole` (`T-061`).
 */
export async function queryCommandRadarData(
  options: QueryCommandRadarOptions
): Promise<CommandRadarData> {
  const nowMs = options.nowMs ?? Date.now()
  const todayIso = toUtcIsoDate(nowMs)
  const plus14Iso = toUtcIsoDate(nowMs + 14 * MS_PER_DAY)

  const [
    scheduleAlerts,
    expiringHolds,
    overdueBalances,
    passportAlerts,
    unverifiedPaymentCount,
    pendingDiscounts,
    supplierSummary,
  ] = await Promise.all([
    // 1. Unacknowledged flight schedule alerts (`SAER-WIN-01`)
    (async (): Promise<RadarScheduleAlertItem[]> => {
      try {
        const alertRows = await db
          .select({
            id: flightScheduleAlerts.id,
            flightGroupId: flightScheduleAlerts.flightGroupId,
            groupTicketId: flightScheduleAlerts.groupTicketId,
            oldScheduleJson: flightScheduleAlerts.oldScheduleJson,
            newScheduleJson: flightScheduleAlerts.newScheduleJson,
            affectedApplicationIdsJson:
              flightScheduleAlerts.affectedApplicationIdsJson,
            customersNotifiedAt: flightScheduleAlerts.customersNotifiedAt,
            createdAt: flightScheduleAlerts.createdAt,
          })
          .from(flightScheduleAlerts)
          .where(isNull(flightScheduleAlerts.acknowledgedAt))
          .orderBy(desc(flightScheduleAlerts.createdAt))
          .limit(25)

        if (alertRows.length === 0) return []

        const allAppIds = Array.from(
          new Set(
            alertRows.flatMap((row) =>
              parseStringArrayJsonb(row.affectedApplicationIdsJson)
            )
          )
        )

        const appMap = new Map<
          string,
          {
            id: string
            referenceNumber: string
            customerName: string
            customerWhatsapp: string
            status: string
          }
        >()

        if (allAppIds.length > 0) {
          const appRows = await db
            .select({
              id: applications.id,
              referenceNumber: applications.referenceNumber,
              customerName: applications.customerName,
              customerWhatsapp: applications.customerWhatsapp,
              status: applications.status,
            })
            .from(applications)
            .where(inArray(applications.id, allAppIds))

          for (const app of appRows) {
            appMap.set(app.id, app)
          }
        }

        return alertRows.map((row) => {
          const oldSchedule = parseScheduleSnapshotJsonb(row.oldScheduleJson) ?? {}
          const newSchedule = parseScheduleSnapshotJsonb(row.newScheduleJson) ?? {}
          const affectedIds = parseStringArrayJsonb(row.affectedApplicationIdsJson)

          const affectedApplications = affectedIds
            .map((appId) => appMap.get(appId))
            .filter((app): app is NonNullable<typeof app> => Boolean(app))
            .map((app) => ({
              ...app,
              waMeHref: buildCustomerWhatsAppScheduleAlertHref({
                customerPhone: app.customerWhatsapp,
                customerName: app.customerName,
                referenceNumber: app.referenceNumber,
                oldSchedule,
                newSchedule,
              }),
            }))

          return {
            id: row.id,
            flightGroupId: row.flightGroupId,
            groupTicketId: row.groupTicketId,
            oldSchedule,
            newSchedule,
            createdAtIso: row.createdAt.toISOString(),
            customersNotifiedAtIso: row.customersNotifiedAt?.toISOString() ?? null,
            affectedApplications,
          }
        })
      } catch (err) {
        console.error("[command-radar] scheduleAlerts query failed:", err)
        return []
      }
    })(),

    // 2. Expiring supplier seat/hotel holds (`RT-04`)
    (async (): Promise<RadarExpiringHoldItem[]> => {
      try {
        const rows = await db
          .select({
            id: bookingFulfillmentLines.id,
            applicationId: bookingFulfillmentLines.applicationId,
            referenceNumber: applications.referenceNumber,
            customerName: applications.customerName,
            supplierId: bookingFulfillmentLines.supplierId,
            supplierName: suppliers.name,
            lineKind: bookingFulfillmentLines.lineKind,
            description: bookingFulfillmentLines.description,
            seatFulfillmentMode: bookingFulfillmentLines.seatFulfillmentMode,
            holdExpiresAt: bookingFulfillmentLines.holdExpiresAt,
            payableStatus: bookingFulfillmentLines.payableStatus,
            netPayablePkr: bookingFulfillmentLines.netPayablePkr,
            paidToSupplierPkr: bookingFulfillmentLines.paidToSupplierPkr,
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
          .where(
            and(
              sql`${bookingFulfillmentLines.holdExpiresAt} IS NOT NULL`,
              inArray(bookingFulfillmentLines.payableStatus, [
                "unpaid",
                "partial_paid",
              ])
            )
          )
          .orderBy(asc(bookingFulfillmentLines.holdExpiresAt))
          .limit(25)

        return rows
          .filter((row) => row.holdExpiresAt !== null)
          .map((row) => {
            const expiryMs = row.holdExpiresAt!.getTime()
            const hoursRemaining =
              Math.round(((expiryMs - nowMs) / MS_PER_HOUR) * 10) / 10
            return {
              id: row.id,
              applicationId: row.applicationId,
              referenceNumber: row.referenceNumber,
              customerName: row.customerName,
              supplierId: row.supplierId,
              supplierName: row.supplierName,
              lineKind: row.lineKind,
              description: row.description,
              seatFulfillmentMode: row.seatFulfillmentMode,
              holdExpiresAtIso: row.holdExpiresAt!.toISOString(),
              payableStatus: row.payableStatus,
              hoursRemaining,
              isExpired: expiryMs <= nowMs,
              balanceDuePkr: Math.max(
                0,
                row.netPayablePkr - row.paidToSupplierPkr
              ),
            }
          })
      } catch (err) {
        console.error("[command-radar] expiringHolds query failed:", err)
        return []
      }
    })(),

    // 3. Overdue / pre-departure unpaid customer balances (`RT-15`)
    (async (): Promise<RadarOverdueBalanceItem[]> => {
      try {
        const rows = await db
          .select({
            id: applications.id,
            referenceNumber: applications.referenceNumber,
            customerName: applications.customerName,
            customerWhatsapp: applications.customerWhatsapp,
            status: applications.status,
            agreedTotalPkr: applications.agreedTotalPkr,
            amountPaidPkr: applications.amountPaidPkr,
            nextPaymentDueDate: applications.nextPaymentDueDate,
            ksaArrivalDate: applications.ksaArrivalDate,
          })
          .from(applications)
          .where(
            and(
              inArray(applications.status, ["quoted", "approved"]),
              gt(applications.agreedTotalPkr, applications.amountPaidPkr),
              or(
                lte(applications.nextPaymentDueDate, todayIso),
                lte(applications.ksaArrivalDate, plus14Iso)
              )
            )
          )
          .orderBy(
            asc(sql`COALESCE(${applications.nextPaymentDueDate}, ${applications.ksaArrivalDate})`)
          )
          .limit(25)

        return rows.map((row) => {
          const balanceDuePkr = Math.max(
            0,
            row.agreedTotalPkr - row.amountPaidPkr
          )
          const isPastDue = Boolean(
            (row.nextPaymentDueDate && row.nextPaymentDueDate < todayIso) ||
              (row.ksaArrivalDate && row.ksaArrivalDate < todayIso)
          )
          return {
            applicationId: row.id,
            referenceNumber: row.referenceNumber,
            customerName: row.customerName,
            customerWhatsapp: row.customerWhatsapp,
            status: row.status,
            agreedTotalPkr: row.agreedTotalPkr,
            amountPaidPkr: row.amountPaidPkr,
            balanceDuePkr,
            nextPaymentDueDate: row.nextPaymentDueDate,
            ksaArrivalDate: row.ksaArrivalDate,
            isPastDue,
            waMeHref: buildOverdueWaMeHref({
              phone: row.customerWhatsapp,
              customerName: row.customerName,
              referenceNumber: row.referenceNumber,
              balanceDuePkr,
              dueDate: row.nextPaymentDueDate ?? row.ksaArrivalDate,
            }),
          }
        })
      } catch (err) {
        console.error("[command-radar] overdueBalances query failed:", err)
        return []
      }
    })(),

    // 4. 180-day passport expiry alerts (`RT-14`)
    (async (): Promise<RadarPassportExpiryItem[]> => {
      try {
        const rows = await db
          .select({
            travellerId: applicationTravellers.id,
            applicationId: applicationTravellers.applicationId,
            referenceNumber: applications.referenceNumber,
            fullName: applicationTravellers.fullName,
            passportExpiryDate: applicationTravellers.passportExpiryDate,
            expiryOverrideByStaff: applicationTravellers.expiryOverrideByStaff,
            ksaDepartureDate: applications.ksaDepartureDate,
            ksaArrivalDate: applications.ksaArrivalDate,
          })
          .from(applicationTravellers)
          .innerJoin(
            applications,
            eq(applicationTravellers.applicationId, applications.id)
          )
          .where(
            and(
              eq(applicationTravellers.travellerStatus, "active"),
              sql`${applicationTravellers.passportExpiryDate} IS NOT NULL`,
              inArray(applications.status, [
                "pending_quote",
                "quoted",
                "revision_requested",
                "approved",
              ])
            )
          )
          .orderBy(asc(applicationTravellers.passportExpiryDate))
          .limit(100)

        const flagged: RadarPassportExpiryItem[] = []
        for (const row of rows) {
          if (!row.passportExpiryDate) continue
          const anchor = row.ksaDepartureDate ?? row.ksaArrivalDate ?? null
          const evalResult = evaluatePassport180DayRule(
            row.passportExpiryDate,
            anchor,
            nowMs
          )
          if (evalResult.requiresOverride) {
            flagged.push({
              travellerId: row.travellerId,
              applicationId: row.applicationId,
              referenceNumber: row.referenceNumber,
              fullName: row.fullName,
              passportExpiryDate: row.passportExpiryDate,
              anchorDateIso: evalResult.anchorDateIso,
              status: evalResult.status,
              daysRemaining: evalResult.daysRemaining,
              expiryOverrideByStaff: row.expiryOverrideByStaff,
              warningMessage: evalResult.warningMessage,
            })
          }
          if (flagged.length >= 25) break
        }
        return flagged
      } catch (err) {
        console.error("[command-radar] passportAlerts query failed:", err)
        return []
      }
    })(),

    // 5. Unverified customer payment receipts count
    (async (): Promise<number> => {
      try {
        const [row] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(applicationPayments)
          .where(
            and(
              isNull(applicationPayments.verifiedAt),
              isNull(applicationPayments.voidedAt)
            )
          )
        return row?.count ?? 0
      } catch (err) {
        console.error("[command-radar] unverifiedPayments query failed:", err)
        return 0
      }
    })(),

    // 6a. `super_admin` ONLY: Pending below-min-margin quote discount approvals (`D-09`)
    options.isSuperAdmin
      ? (async (): Promise<RadarPendingDiscountItem[]> => {
          try {
            const rows = await db
              .select({
                quoteId: customerQuotes.id,
                quoteCode: customerQuotes.quoteCode,
                title: customerQuotes.title,
                customerName: customers.fullName,
                flaggedOptionCount: sql<number>`count(${customerQuoteOptions.id})::int`,
                maxShortfallPkr: sql<number>`COALESCE(max(GREATEST(0, COALESCE(${customerQuoteOptions.minAllowedRetailPkr}, 0) - ${customerQuoteOptions.totalRetailPkr})), 0)::bigint`,
                createdAt: customerQuotes.createdAt,
              })
              .from(customerQuotes)
              .innerJoin(customers, eq(customerQuotes.customerId, customers.id))
              .innerJoin(
                customerQuoteOptions,
                eq(customerQuoteOptions.quoteId, customerQuotes.id)
              )
              .where(
                and(
                  eq(customerQuoteOptions.belowMinMargin, true),
                  isNull(customerQuotes.approvedDiscountAt)
                )
              )
              .groupBy(
                customerQuotes.id,
                customerQuotes.quoteCode,
                customerQuotes.title,
                customers.fullName,
                customerQuotes.createdAt
              )
              .orderBy(desc(customerQuotes.createdAt))
              .limit(20)

            return rows.map((row) => ({
              quoteId: row.quoteId,
              quoteCode: row.quoteCode,
              title: row.title,
              customerName: row.customerName,
              flaggedOptionCount: row.flaggedOptionCount,
              maxShortfallPkr: Number(row.maxShortfallPkr ?? 0),
              createdAtIso: row.createdAt.toISOString(),
            }))
          } catch (err) {
            console.error("[command-radar] pendingDiscounts query failed:", err)
            return []
          }
        })()
      : Promise.resolve(undefined),

    // 6b. `super_admin` ONLY: Supplier payable & unallocated wallet credit rollup
    options.isSuperAdmin
      ? (async (): Promise<RadarSupplierSummary | undefined> => {
          try {
            const [[payableRow], [walletRow]] = await Promise.all([
              db
                .select({
                  totalPayableDuePkr: sql<number>`COALESCE(sum(GREATEST(0, ${bookingFulfillmentLines.netPayablePkr} - ${bookingFulfillmentLines.paidToSupplierPkr})), 0)::bigint`,
                  unpaidLineCount: sql<number>`count(*)::int`,
                })
                .from(bookingFulfillmentLines)
                .where(
                  inArray(bookingFulfillmentLines.payableStatus, [
                    "unpaid",
                    "partial_paid",
                  ])
                ),
              db
                .select({
                  unallocatedWalletCreditPkr: sql<number>`COALESCE(sum(${supplierPayments.unallocatedPkr}), 0)::bigint`,
                  activeWalletTransferCount: sql<number>`count(*)::int`,
                })
                .from(supplierPayments)
                .where(
                  and(
                    isNull(supplierPayments.voidedAt),
                    gt(supplierPayments.unallocatedPkr, 0)
                  )
                ),
            ])

            return {
              totalPayableDuePkr: Number(payableRow?.totalPayableDuePkr ?? 0),
              unpaidLineCount: payableRow?.unpaidLineCount ?? 0,
              unallocatedWalletCreditPkr: Number(
                walletRow?.unallocatedWalletCreditPkr ?? 0
              ),
              activeWalletTransferCount:
                walletRow?.activeWalletTransferCount ?? 0,
            }
          } catch (err) {
            console.error("[command-radar] supplierSummary query failed:", err)
            return undefined
          }
        })()
      : Promise.resolve(undefined),
  ])

  const rawRadar: CommandRadarData = {
    generatedAtIso: new Date(nowMs).toISOString(),
    scheduleAlerts,
    expiringHolds,
    overdueBalances,
    passportAlerts,
    unverifiedPaymentCount,
    ...(options.isSuperAdmin && pendingDiscounts !== undefined
      ? { pendingDiscounts }
      : {}),
    ...(options.isSuperAdmin && supplierSummary !== undefined
      ? { supplierSummary }
      : {}),
  }

  return redactCommandRadarForRole(
    rawRadar,
    options.isSuperAdmin ? "super_admin" : "staff"
  )
}
