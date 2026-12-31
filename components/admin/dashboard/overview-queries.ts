import { asc, desc, eq, gte, and, isNotNull, isNull, ne, sql, inArray } from "drizzle-orm"

import { db } from "@/db"
import * as schema from "@/db/schema"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import type { ApplicationRowItem } from "@/components/admin/applications/applications-table"
import type { ExecutiveKpiData } from "./executive-kpi-cards"
import type { GroupDepartureOccupancyItem } from "./group-occupancy-card"
import type {
  LeadSourceBreakdownItem,
  MonthlyRevenueTrajectoryItem,
  PillarDemandItem,
  StatusDistributionItem,
} from "./dashboard-charts"
import type { SmartInsightItem } from "./smart-insights-banner"
import {
  buildExecutiveSmartInsights,
  buildTrailingPktMonthKeys,
  computeSafeOccupancyPercent,
  formatPktMonthShortLabel,
  resolveOverviewRangeBoundsPkt,
  type OverviewRangeKey,
} from "./overview-metrics"

export interface QueryAdminOverviewOptions {
  range?: string
  now?: Date
  applicationIdsFilter?: readonly string[]
  isSuperAdmin?: boolean
}

export interface InventoryOccupancySummary {
  departuresTotalSeats: number
  departuresBookedSeats: number
  ticketsTotalSeats: number
  ticketsBookedSeats: number
  totalSeats: number
  bookedSeats: number
  availableSeats: number
  occupancyPercent: number
}

export interface AdminOverviewQueryResult {
  rangeKey: OverviewRangeKey
  fromDatePkt?: string
  todayPktDate: string
  slaOverdueHours: number
  sarToPkrRate: number
  kpiData: ExecutiveKpiData
  pendingEstimatePkr: number
  inventoryOccupancy: InventoryOccupancySummary
  smartInsights: SmartInsightItem[]
  statusChartData: StatusDistributionItem[]
  pillarChartData: PillarDemandItem[]
  monthlyTrajectoryData: MonthlyRevenueTrajectoryItem[]
  leadSourceData: LeadSourceBreakdownItem[]
  recentApplications: ApplicationRowItem[]
  groupDepartures: GroupDepartureOccupancyItem[]
}

function parseSqlBigInt(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0
  if (typeof val === "bigint") return Number(val)
  if (typeof val === "string") {
    const n = Number(val)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

function computeInclusiveCalendarDays(
  startIso: string,
  endIso: string | null | undefined
): number {
  if (!endIso) return 1
  const t1 = Date.parse(`${startIso}T00:00:00Z`)
  const t2 = Date.parse(`${endIso}T00:00:00Z`)
  if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 < t1) return 1
  return Math.max(1, Math.round((t2 - t1) / 86_400_000) + 1)
}

export async function queryAdminOverviewMetrics(
  options?: QueryAdminOverviewOptions
): Promise<AdminOverviewQueryResult> {
  const now = options?.now ?? new Date()
  const isSuperAdmin = options?.isSuperAdmin === true
  const { rangeKey, startUtc, todayPktDate } = resolveOverviewRangeBoundsPkt(
    options?.range,
    now
  )

  const scopedIds =
    options?.applicationIdsFilter && options.applicationIdsFilter.length > 0
      ? [...options.applicationIdsFilter]
      : null

  // 1. Load live agency operational settings (`slaOverdueHours`, `sarToPkrRate`)
  const [settingsRow] = await db
    .select({
      slaOverdueHours: schema.agencySettings.slaOverdueHours,
      sarToPkrRate: schema.agencySettings.sarToPkrRate,
    })
    .from(schema.agencySettings)
    .where(eq(schema.agencySettings.id, "default"))
    .limit(1)

  const slaOverdueHours =
    settingsRow?.slaOverdueHours && settingsRow.slaOverdueHours >= 1
      ? settingsRow.slaOverdueHours
      : 24
  const sarToPkrRate =
    settingsRow?.sarToPkrRate && Number(settingsRow.sarToPkrRate) > 0
      ? Number(settingsRow.sarToPkrRate)
      : 75

  const slaCutoffUtc = new Date(
    now.getTime() - slaOverdueHours * 60 * 60 * 1000
  )

  const idScopeClause = scopedIds
    ? sql`AND a.id IN (${sql.join(
        scopedIds.map((id) => sql`${id}::uuid`),
        sql`, `
      )})`
    : sql``

  const createdRangeClause = startUtc
    ? sql`AND a.created_at >= ${startUtc.toISOString()}::timestamptz`
    : sql``

  const decisionRangeClause = startUtc
    ? sql`AND COALESCE(a.decision_at, a.approved_at, a.created_at) >= ${startUtc.toISOString()}::timestamptz`
    : sql``

  const paymentRangeClause = startUtc
    ? sql`AND COALESCE(ap.verified_at, ap.created_at) >= ${startUtc.toISOString()}::timestamptz`
    : sql``

  const trailingMonthKeys = buildTrailingPktMonthKeys(6, now)
  const oldestMonthKey = trailingMonthKeys[0] ?? todayPktDate.slice(0, 7)
  const trajectoryStartUtc = new Date(`${oldestMonthKey}-01T00:00:00+05:00`)

  // 2. Execute bounded SQL aggregations directly on the `applications` & `application_payments` ledger (`OD-12`, `Spec 0036`)
  const [
    pipelineAggResult,
    approvedAggResult,
    paymentsAggResult,
    monthlyPaymentsResult,
    monthlyApprovedResult,
    monthlyQuotedResult,
    topHotelResult,
    topCityResult,
    recentAppsRaw,
    activeDeparturesRaw,
    activeTicketsRaw,
    departureOccupancyTotals,
    ticketOccupancyTotals,
  ] = await Promise.all([
    db.execute(sql`
      SELECT
        COUNT(*)::int AS total_count,
        COUNT(*) FILTER (WHERE a.source = 'custom_builder')::int AS custom_count,
        COUNT(*) FILTER (WHERE a.source = 'group_booking')::int AS group_count,
        COUNT(*) FILTER (WHERE a.source = 'group_ticket')::int AS group_ticket_count,
        COUNT(*) FILTER (WHERE a.source = 'hajj_inquiry')::int AS hajj_count,
        COUNT(*) FILTER (WHERE a.status IN ('pending_quote', 'revision_requested'))::int AS pending_action_count,
        COUNT(*) FILTER (WHERE a.status = 'pending_quote' AND a.created_at < ${slaCutoffUtc.toISOString()}::timestamptz)::int AS overdue_sla_count,
        COUNT(*) FILTER (WHERE a.status = 'quoted')::int AS quoted_count,
        COUNT(*) FILTER (WHERE a.status = 'revision_requested')::int AS revision_count,
        COUNT(*) FILTER (WHERE a.status = 'approved')::int AS cohort_approved_count,
        COUNT(*) FILTER (WHERE a.status = 'rejected')::int AS rejected_count,
        COUNT(*) FILTER (WHERE a.status = 'cancelled')::int AS cancelled_count,
        COUNT(*) FILTER (WHERE a.source = 'custom_builder' AND a.status = 'approved')::int AS custom_approved_count,
        COUNT(*) FILTER (WHERE a.source = 'group_booking' AND a.status = 'approved')::int AS group_approved_count,
        COUNT(*) FILTER (WHERE a.source = 'group_ticket' AND a.status = 'approved')::int AS group_ticket_approved_count,
        COUNT(*) FILTER (WHERE a.source = 'hajj_inquiry' AND a.status = 'approved')::int AS hajj_approved_count,
        COALESCE(SUM(COALESCE(NULLIF(a.agreed_total_pkr, 0), a.calculated_visa_total_pkr, 0)) FILTER (WHERE a.status IN ('pending_quote', 'revision_requested')), 0)::bigint AS pending_estimate_pkr,
        COALESCE(SUM(a.agreed_total_pkr) FILTER (WHERE a.status = 'quoted' AND a.agreed_total_pkr > 0), 0)::bigint AS quoted_only_pkr,
        COALESCE(SUM(a.agreed_total_pkr) FILTER (WHERE a.status IN ('quoted', 'approved') AND a.agreed_total_pkr > 0), 0)::bigint AS quoted_pipeline_pkr,
        COALESCE(SUM(COALESCE(NULLIF(a.agreed_total_pkr, 0), a.calculated_visa_total_pkr, 0)) FILTER (WHERE a.status = 'approved'), 0)::bigint AS cohort_approved_pkr,
        COUNT(*) FILTER (WHERE a.include_visa = true)::int AS visa_pillar_count,
        COUNT(*) FILTER (WHERE a.include_flights = true)::int AS flight_pillar_count,
        COUNT(*) FILTER (WHERE a.include_hotels = true)::int AS hotel_pillar_count,
        COUNT(*) FILTER (WHERE a.include_transport = true)::int AS transport_pillar_count,
        COUNT(*) FILTER (WHERE a.include_ziyarat = true)::int AS ziyarat_pillar_count
      FROM applications a
      WHERE 1 = 1
      ${createdRangeClause}
      ${idScopeClause}
    `),
    db.execute(sql`
      SELECT
        COUNT(*)::int AS approved_count,
        COALESCE(SUM(a.total_passport_count), 0)::bigint AS approved_pilgrims_count,
        COALESCE(SUM(COALESCE(NULLIF(a.agreed_total_pkr, 0), a.calculated_visa_total_pkr, 0)), 0)::bigint AS approved_revenue_pkr,
        COALESCE(SUM(GREATEST(0, COALESCE(NULLIF(a.agreed_total_pkr, 0), a.calculated_visa_total_pkr, 0) - COALESCE(a.amount_paid_pkr, 0))), 0)::bigint AS unpaid_approved_pkr
      FROM applications a
      WHERE a.status = 'approved'
      ${decisionRangeClause}
      ${idScopeClause}
    `),
    db.execute(sql`
      SELECT
        COALESCE(
          SUM(
            CASE
              WHEN ap.entry_type = 'refund' THEN -ap.amount_pkr
              ELSE ap.amount_pkr
            END
          ),
          0
        )::bigint AS collected_revenue_pkr
      FROM application_payments ap
      INNER JOIN applications a ON a.id = ap.application_id
      WHERE ap.verified_at IS NOT NULL
        AND ap.voided_at IS NULL
        AND a.status NOT IN ('cancelled', 'rejected')
        ${paymentRangeClause}
        ${idScopeClause}
    `),
    db.execute(sql`
      SELECT
        TO_CHAR(COALESCE(ap.verified_at, ap.created_at) AT TIME ZONE 'Asia/Karachi', 'YYYY-MM') AS month_key,
        COALESCE(
          SUM(
            CASE
              WHEN ap.entry_type = 'refund' THEN -ap.amount_pkr
              ELSE ap.amount_pkr
            END
          ),
          0
        )::bigint AS collected_pkr
      FROM application_payments ap
      INNER JOIN applications a ON a.id = ap.application_id
      WHERE ap.verified_at IS NOT NULL
        AND ap.voided_at IS NULL
        AND a.status NOT IN ('cancelled', 'rejected')
        AND COALESCE(ap.verified_at, ap.created_at) >= ${trajectoryStartUtc.toISOString()}::timestamptz
        ${idScopeClause}
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT
        TO_CHAR(COALESCE(a.decision_at, a.approved_at, a.created_at) AT TIME ZONE 'Asia/Karachi', 'YYYY-MM') AS month_key,
        COALESCE(SUM(COALESCE(NULLIF(a.agreed_total_pkr, 0), a.calculated_visa_total_pkr, 0)), 0)::bigint AS approved_pkr
      FROM applications a
      WHERE a.status = 'approved'
        AND COALESCE(a.decision_at, a.approved_at, a.created_at) >= ${trajectoryStartUtc.toISOString()}::timestamptz
        ${idScopeClause}
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT
        TO_CHAR(COALESCE(a.quote_sent_at, a.created_at) AT TIME ZONE 'Asia/Karachi', 'YYYY-MM') AS month_key,
        COALESCE(SUM(a.agreed_total_pkr), 0)::bigint AS quoted_pkr
      FROM applications a
      WHERE a.status IN ('quoted', 'approved')
        AND a.agreed_total_pkr > 0
        AND COALESCE(a.quote_sent_at, a.created_at) >= ${trajectoryStartUtc.toISOString()}::timestamptz
        ${idScopeClause}
      GROUP BY 1
    `),
    db.execute(sql`
      SELECT h.name AS hotel_name, COUNT(*)::int AS stay_count
      FROM application_hotel_stays ahs
      INNER JOIN applications a ON a.id = ahs.application_id
      INNER JOIN hotels h ON h.id = ahs.hotel_id
      WHERE 1 = 1
        ${createdRangeClause}
        ${idScopeClause}
      GROUP BY h.id, h.name
      ORDER BY stay_count DESC
      LIMIT 1
    `),
    db.execute(sql`
      SELECT dc.city_name AS city_name, COUNT(*)::int AS inquiry_count
      FROM applications a
      INNER JOIN departure_cities dc ON dc.id = a.departure_city_id
      WHERE 1 = 1
        ${createdRangeClause}
        ${idScopeClause}
      GROUP BY dc.id, dc.city_name
      ORDER BY inquiry_count DESC
      LIMIT 1
    `),
    db.query.applications.findMany({
      where: and(
        startUtc ? gte(schema.applications.createdAt, startUtc) : undefined,
        scopedIds ? inArray(schema.applications.id, scopedIds) : undefined
      ),
      with: {
        departureCity: {
          columns: { cityName: true, airportCode: true },
        },
        packageOption: {
          columns: { title: true },
        },
        groupTicket: {
          columns: { ticketCode: true, sector: true },
        },
      },
      orderBy: [desc(schema.applications.createdAt)],
      limit: 6,
    }),
    db
      .select({
        id: schema.umrahFlightGroups.id,
        batchCode: schema.umrahFlightGroups.batchCode,
        departureDate: schema.umrahFlightGroups.departureDate,
        returnDate: schema.umrahFlightGroups.returnDate,
        totalSeats: schema.umrahFlightGroups.totalSeats,
        bookedSeats: schema.umrahFlightGroups.bookedSeats,
        status: schema.umrahFlightGroups.status,
        durationDays: schema.umrahFlightGroups.durationDays,
        airlineNameSnapshot: schema.umrahFlightGroups.airlineNameSnapshot,
        leadOptionTitle: schema.umrahPackageOptions.title,
        leadOptionTier: schema.umrahPackageOptions.tier,
      })
      .from(schema.umrahFlightGroups)
      .leftJoin(
        schema.umrahPackageOptions,
        and(
          eq(schema.umrahPackageOptions.flightGroupId, schema.umrahFlightGroups.id),
          eq(schema.umrahPackageOptions.isLeadOption, true),
          isNull(schema.umrahPackageOptions.archivedAt)
        )
      )
      .where(
        and(
          isNull(schema.umrahFlightGroups.archivedAt),
          eq(schema.umrahFlightGroups.visibilityMode, "live"),
          eq(schema.umrahFlightGroups.packageMode, "with_flight"),
          ne(schema.umrahFlightGroups.status, "closed"),
          isNotNull(schema.umrahFlightGroups.departureDate),
          gte(schema.umrahFlightGroups.departureDate, todayPktDate)
        )
      )
      .orderBy(asc(schema.umrahFlightGroups.departureDate))
      .limit(5),
    db
      .select({
        id: schema.groupTickets.id,
        ticketCode: schema.groupTickets.ticketCode,
        sector: schema.groupTickets.sector,
        category: schema.groupTickets.category,
        airlineNameSnapshot: schema.groupTickets.airlineNameSnapshot,
        outboundDate: schema.groupTickets.outboundDate,
        returnDate: schema.groupTickets.returnDate,
        totalSeats: schema.groupTickets.totalSeats,
        bookedSeats: schema.groupTickets.bookedSeats,
        status: schema.groupTickets.status,
      })
      .from(schema.groupTickets)
      .where(
        and(
          eq(schema.groupTickets.isActive, true),
          gte(schema.groupTickets.outboundDate, todayPktDate)
        )
      )
      .orderBy(asc(schema.groupTickets.outboundDate))
      .limit(5),
    db
      .select({
        totalSeats: sql<number>`COALESCE(SUM(${schema.umrahFlightGroups.totalSeats}), 0)::bigint`,
        bookedSeats: sql<number>`COALESCE(SUM(${schema.umrahFlightGroups.bookedSeats}), 0)::bigint`,
      })
      .from(schema.umrahFlightGroups)
      .where(
        and(
          isNull(schema.umrahFlightGroups.archivedAt),
          eq(schema.umrahFlightGroups.visibilityMode, "live"),
          eq(schema.umrahFlightGroups.packageMode, "with_flight"),
          ne(schema.umrahFlightGroups.status, "closed"),
          isNotNull(schema.umrahFlightGroups.departureDate),
          gte(schema.umrahFlightGroups.departureDate, todayPktDate)
        )
      ),
    db
      .select({
        totalSeats: sql<number>`COALESCE(SUM(${schema.groupTickets.totalSeats}), 0)::bigint`,
        bookedSeats: sql<number>`COALESCE(SUM(${schema.groupTickets.bookedSeats}), 0)::bigint`,
      })
      .from(schema.groupTickets)
      .where(
        and(
          eq(schema.groupTickets.isActive, true),
          gte(schema.groupTickets.outboundDate, todayPktDate)
        )
      ),
  ])

  const pRow =
    (
      pipelineAggResult as unknown as {
        rows?: Array<Record<string, unknown>>
      }
    ).rows?.[0] ?? {}
  const aRow =
    (
      approvedAggResult as unknown as {
        rows?: Array<Record<string, unknown>>
      }
    ).rows?.[0] ?? {}
  const payRow =
    (
      paymentsAggResult as unknown as {
        rows?: Array<Record<string, unknown>>
      }
    ).rows?.[0] ?? {}

  const totalApplicationsCount = parseSqlBigInt(pRow.total_count)
  const customCount = parseSqlBigInt(pRow.custom_count)
  const groupCount = parseSqlBigInt(pRow.group_count)
  const groupTicketCount = parseSqlBigInt(pRow.group_ticket_count)
  const hajjCount = parseSqlBigInt(pRow.hajj_count)
  const pendingActionCount = parseSqlBigInt(pRow.pending_action_count)
  const overdueSlaCount = parseSqlBigInt(pRow.overdue_sla_count)
  const quotedCount = parseSqlBigInt(pRow.quoted_count)
  const cohortApprovedCount = parseSqlBigInt(pRow.cohort_approved_count)
  const rejectedCount = parseSqlBigInt(pRow.rejected_count)
  const cancelledCount = parseSqlBigInt(pRow.cancelled_count)

  // Strictly separate unquoted pending estimates from confirmed quoted proposals (`AUD-19`)
  const pendingEstimatePkr = parseSqlBigInt(pRow.pending_estimate_pkr)
  const quotedOnlyPkr = parseSqlBigInt(pRow.quoted_only_pkr)
  const quotedPipelinePkr = parseSqlBigInt(pRow.quoted_pipeline_pkr)
  const cohortApprovedRevenuePkr = parseSqlBigInt(pRow.cohort_approved_pkr)

  const approvedPilgrimsCount = parseSqlBigInt(aRow.approved_pilgrims_count)
  const approvedRevenuePkr = parseSqlBigInt(aRow.approved_revenue_pkr)
  const unpaidRevenuePkr = parseSqlBigInt(aRow.unpaid_approved_pkr)
  const collectedRevenuePkr = parseSqlBigInt(payRow.collected_revenue_pkr)

  // Cohort-aligned approval rate: numerator and denominator share the same `created_at` window
  const totalDecidedCount = cohortApprovedCount + rejectedCount + cancelledCount
  const approvalRatePercent =
    totalDecidedCount > 0 ? (cohortApprovedCount / totalDecidedCount) * 100 : 0

  const kpiData: ExecutiveKpiData = {
    collectedRevenuePkr,
    approvedRevenuePkr,
    paidRevenuePkr: collectedRevenuePkr,
    unpaidRevenuePkr,
    quotedPipelinePkr,
    totalApplicationsCount,
    customCount,
    groupCount: groupCount + groupTicketCount,
    hajjCount,
    whatsappIntakeCount: 0,
    pendingActionCount,
    overdueSlaCount,
    slaOverdueHours,
    approvalRatePercent,
    totalDecidedCount,
    approvedPilgrimsCount,
  }

  // Build 6-Month PKT Revenue Trajectory (cash by verified_at, approved by decision_at/approved_at, quoted by quote_sent_at)
  const cashByMonth = new Map<string, number>()
  for (const r of (
    monthlyPaymentsResult as unknown as {
      rows?: Array<{ month_key: string; collected_pkr: unknown }>
    }
  ).rows ?? []) {
    if (r.month_key) {
      cashByMonth.set(r.month_key, parseSqlBigInt(r.collected_pkr))
    }
  }

  const approvedByMonth = new Map<string, number>()
  for (const r of (
    monthlyApprovedResult as unknown as {
      rows?: Array<{ month_key: string; approved_pkr: unknown }>
    }
  ).rows ?? []) {
    if (r.month_key) {
      approvedByMonth.set(r.month_key, parseSqlBigInt(r.approved_pkr))
    }
  }

  const quotedByMonth = new Map<string, number>()
  for (const r of (
    monthlyQuotedResult as unknown as {
      rows?: Array<{ month_key: string; quoted_pkr: unknown }>
    }
  ).rows ?? []) {
    if (r.month_key) {
      quotedByMonth.set(r.month_key, parseSqlBigInt(r.quoted_pkr))
    }
  }

  const monthlyTrajectoryData: MonthlyRevenueTrajectoryItem[] =
    trailingMonthKeys.map((monthKey) => ({
      monthKey,
      monthLabel: formatPktMonthShortLabel(monthKey),
      collectedPkr: cashByMonth.get(monthKey) ?? 0,
      approvedPkr: approvedByMonth.get(monthKey) ?? 0,
      quotedPkr: quotedByMonth.get(monthKey) ?? 0,
    }))

  const leadSourceData: LeadSourceBreakdownItem[] = [
    {
      source: "Custom Builder",
      inquiries: customCount,
      approvedCount: parseSqlBigInt(pRow.custom_approved_count),
      fillColor: "var(--chart-1)",
    },
    {
      source: "Group Batches",
      inquiries: groupCount,
      approvedCount: parseSqlBigInt(pRow.group_approved_count),
      fillColor: "var(--chart-2)",
    },
    {
      source: "Group Tickets",
      inquiries: groupTicketCount,
      approvedCount: parseSqlBigInt(pRow.group_ticket_approved_count),
      fillColor: "var(--status-success)",
    },
    {
      source: "Hajj Inquiry",
      inquiries: hajjCount,
      approvedCount: parseSqlBigInt(pRow.hajj_approved_count),
      fillColor: "var(--chart-3)",
    },
  ]

  const statusChartData: StatusDistributionItem[] = [
    {
      name: "Pending",
      count: pendingActionCount,
      pkrValue: pendingEstimatePkr,
      color: "var(--chart-4)",
    },
    {
      name: "Quoted",
      count: quotedCount,
      pkrValue: quotedOnlyPkr,
      color: "var(--chart-3)",
    },
    {
      name: "Approved",
      count: cohortApprovedCount,
      pkrValue: cohortApprovedRevenuePkr,
      color: "var(--status-success)",
    },
    {
      name: "Declined",
      count: rejectedCount + cancelledCount,
      pkrValue: 0,
      color: "var(--chart-5)",
    },
  ]

  const pillarChartData: PillarDemandItem[] = [
    {
      pillar: "Umrah Visa",
      inquiries: parseSqlBigInt(pRow.visa_pillar_count),
      fillColor: "var(--chart-1)",
    },
    {
      pillar: "Hotels",
      inquiries: parseSqlBigInt(pRow.hotel_pillar_count),
      fillColor: "var(--chart-2)",
    },
    {
      pillar: "Flights",
      inquiries: parseSqlBigInt(pRow.flight_pillar_count),
      fillColor: "var(--chart-3)",
    },
    {
      pillar: "Transport",
      inquiries: parseSqlBigInt(pRow.transport_pillar_count),
      fillColor: "var(--status-success)",
    },
    {
      pillar: "Ziyarat",
      inquiries: parseSqlBigInt(pRow.ziyarat_pillar_count),
      fillColor: "var(--chart-4)",
    },
  ]

  const taggedInventoryItems: Array<{
    kind: "group_departure" | "group_ticket"
    item: GroupDepartureOccupancyItem
  }> = [
    ...activeDeparturesRaw.map((d) => ({
      kind: "group_departure" as const,
      item: {
        id: d.id,
        batchCode: isSuperAdmin
          ? d.batchCode
          : maskPublicVendorCode(d.batchCode),
        departureDate: d.departureDate ?? todayPktDate,
        returnDate: d.returnDate ?? d.departureDate ?? todayPktDate,
        totalSeats: d.totalSeats,
        bookedSeats: d.bookedSeats,
        status: d.status,
        package: {
          title:
            d.leadOptionTitle ??
            d.airlineNameSnapshot ??
            (isSuperAdmin ? d.batchCode : maskPublicVendorCode(d.batchCode)),
          tier: d.leadOptionTier ?? "economy",
          durationDays:
            d.durationDays ??
            computeInclusiveCalendarDays(
              d.departureDate ?? todayPktDate,
              d.returnDate
            ),
        },
      },
    })),
    ...activeTicketsRaw.map((t) => ({
      kind: "group_ticket" as const,
      item: {
        id: t.id,
        batchCode: isSuperAdmin
          ? t.ticketCode
          : maskPublicVendorCode(t.ticketCode),
        departureDate: t.outboundDate,
        returnDate: t.returnDate ?? t.outboundDate,
        totalSeats: t.totalSeats,
        bookedSeats: t.bookedSeats,
        status: t.status,
        package: {
          title: `Group Ticket: ${t.sector} (${t.airlineNameSnapshot})`,
          tier: t.category,
          durationDays: computeInclusiveCalendarDays(
            t.outboundDate,
            t.returnDate
          ),
        },
      },
    })),
  ].sort((a, b) => a.item.departureDate.localeCompare(b.item.departureDate))

  const groupDepartures: GroupDepartureOccupancyItem[] = taggedInventoryItems
    .slice(0, 6)
    .map((entry) => entry.item)

  const departuresTotalSeats = parseSqlBigInt(
    departureOccupancyTotals[0]?.totalSeats
  )
  const departuresBookedSeats = parseSqlBigInt(
    departureOccupancyTotals[0]?.bookedSeats
  )
  const ticketsTotalSeats = parseSqlBigInt(ticketOccupancyTotals[0]?.totalSeats)
  const ticketsBookedSeats = parseSqlBigInt(
    ticketOccupancyTotals[0]?.bookedSeats
  )
  const combinedTotalSeats = departuresTotalSeats + ticketsTotalSeats
  const combinedBookedSeats = departuresBookedSeats + ticketsBookedSeats
  const inventoryOccupancy: InventoryOccupancySummary = {
    departuresTotalSeats,
    departuresBookedSeats,
    ticketsTotalSeats,
    ticketsBookedSeats,
    totalSeats: combinedTotalSeats,
    bookedSeats: combinedBookedSeats,
    availableSeats: Math.max(0, combinedTotalSeats - combinedBookedSeats),
    occupancyPercent: computeSafeOccupancyPercent(
      combinedBookedSeats,
      combinedTotalSeats
    ),
  }

  const nearFullCandidate = taggedInventoryItems.find(
    (entry) =>
      entry.item.totalSeats > 0 &&
      entry.item.status !== "closed" &&
      entry.item.bookedSeats / entry.item.totalSeats >= 0.8
  )

  const topHotelRow = (
    topHotelResult as unknown as {
      rows?: Array<{ hotel_name: string; stay_count: unknown }>
    }
  ).rows?.[0]
  const topCityRow = (
    topCityResult as unknown as {
      rows?: Array<{ city_name: string; inquiry_count: unknown }>
    }
  ).rows?.[0]

  const smartInsights = buildExecutiveSmartInsights({
    overdueSlaCount,
    slaOverdueHours,
    sarToPkrRate,
    nearFullBatch: nearFullCandidate
      ? {
          batchCode: nearFullCandidate.item.batchCode,
          packageTitle: nearFullCandidate.item.package.title,
          bookedSeats: nearFullCandidate.item.bookedSeats,
          totalSeats: nearFullCandidate.item.totalSeats,
          departureDate: nearFullCandidate.item.departureDate,
          kind: nearFullCandidate.kind,
        }
      : null,
    topHotel: topHotelRow
      ? {
          name: topHotelRow.hotel_name,
          count: parseSqlBigInt(topHotelRow.stay_count),
        }
      : null,
    topCity: topCityRow
      ? {
          cityName: topCityRow.city_name,
          count: parseSqlBigInt(topCityRow.inquiry_count),
        }
      : null,
    now,
  })

  const fromDatePkt = startUtc
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(startUtc)
    : undefined

  const recentApplications: ApplicationRowItem[] = recentAppsRaw.map((app) => ({
    id: app.id,
    referenceNumber: app.referenceNumber,
    source: app.source,
    status: app.status,
    presetMode: app.presetMode,
    customerName: app.customerName,
    customerPhone: app.customerPhone,
    customerWhatsapp: app.customerWhatsapp,
    customerCity: app.customerCity,
    adults: app.adults,
    children: app.children,
    infants: app.infants,
    totalPassportCount: app.totalPassportCount,
    bedAndSeatCount: app.bedAndSeatCount,
    includeVisa: app.includeVisa,
    includeFlights: app.includeFlights,
    includeHotels: app.includeHotels,
    includeTransport: app.includeTransport,
    includeZiyarat: app.includeZiyarat,
    ksaArrivalDate: app.ksaArrivalDate,
    ksaDepartureDate: app.ksaDepartureDate,
    totalKsaDays: app.totalKsaDays,
    calculatedVisaTotalPkr: app.calculatedVisaTotalPkr,
    agreedTotalPkr: app.agreedTotalPkr,
    amountPaidPkr: app.amountPaidPkr,
    paymentStatus: app.paymentStatus,
    createdAt: app.createdAt,
    quotes:
      app.agreedTotalPkr > 0
        ? [
            {
              id: app.id,
              grandTotalPkr: app.agreedTotalPkr,
              paymentStatus: app.paymentStatus,
              quotedAt: app.quoteSentAt,
            },
          ]
        : [],
    departureCity: app.departureCity
      ? {
          cityName: app.departureCity.cityName,
          airportCode: app.departureCity.airportCode,
        }
      : null,
    groupPackage: app.packageOption
      ? {
          title: app.packageOption.title,
        }
      : null,
    groupTicket: app.groupTicket
      ? {
          ticketCode: isSuperAdmin
            ? app.groupTicket.ticketCode
            : maskPublicVendorCode(app.groupTicket.ticketCode),
          sector: app.groupTicket.sector,
        }
      : null,
  }))

  return {
    rangeKey,
    fromDatePkt,
    todayPktDate,
    slaOverdueHours,
    sarToPkrRate,
    kpiData,
    pendingEstimatePkr,
    inventoryOccupancy,
    smartInsights,
    statusChartData,
    pillarChartData,
    monthlyTrajectoryData,
    leadSourceData,
    recentApplications,
    groupDepartures,
  }
}
