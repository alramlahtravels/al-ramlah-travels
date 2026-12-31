import * as React from "react"
import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight } from "lucide-react"

import { requireAdminPageSession } from "@/lib/auth-guard"
import { Button } from "@/components/ui/button"
import { CommandRadarPanel } from "@/components/admin/dashboard/command-radar-panel"
import { DashboardCharts } from "@/components/admin/dashboard/dashboard-charts"
import { DashboardRangeBar } from "@/components/admin/dashboard/dashboard-range-bar"
import { ExecutiveKpiCards } from "@/components/admin/dashboard/executive-kpi-cards"
import { ExportCsvButton } from "@/components/admin/dashboard/export-csv-button"
import { GroupOccupancyCard } from "@/components/admin/dashboard/group-occupancy-card"
import { queryAdminOverviewMetrics } from "@/components/admin/dashboard/overview-queries"
import { RecentApplicationsTable } from "@/components/admin/dashboard/recent-applications-table"
import { SmartInsightsBanner } from "@/components/admin/dashboard/smart-insights-banner"
import { queryCommandRadarData } from "@/lib/queries/command-radar"

export const metadata: Metadata = {
  title: "Executive Operations Overview | Al Ramlah Travels Admin",
  robots: { index: false, follow: false },
}

interface AdminDashboardPageProps {
  searchParams: Promise<{
    range?: string
  }>
}

function readServerNowMs(): number {
  return Date.now()
}

export default async function AdminDashboardPage({
  searchParams,
}: AdminDashboardPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const params = await searchParams
  const isSuperAdmin = session.user.role === "super_admin"
  const serverNowMs = readServerNowMs()

  const [overview, radarData] = await Promise.all([
    queryAdminOverviewMetrics({
      range: params.range || "all",
      isSuperAdmin,
    }),
    queryCommandRadarData({
      isSuperAdmin,
      nowMs: serverNowMs,
    }),
  ])

  return (
    <div className="flex flex-col gap-6">
      {/* Top Header: Executive Title, PKT Range Filter & Super-Admin Audited Export */}
      <div className="flex flex-col gap-3 border-b border-border/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Executive Operations Dashboard
          </h1>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Asia/Karachi (PKT) business intelligence, verified payment ledger
            telemetry, and SLA queue oversight.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DashboardRangeBar rangeKey={overview.rangeKey} />

          <Button
            variant="outline"
            size="sm"
            className="border-border bg-card text-xs font-semibold hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            render={<Link href="/admin/desk" />}
            nativeButton={false}
          >
            <span>Open Quote Desk</span>
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>

          <ExportCsvButton
            canExport={isSuperAdmin}
            fromDate={overview.fromDatePkt}
          />
        </div>
      </div>

      {/* Command Radar: Schedule Alerts, Expiring Holds, Overdue Balances & 180d Passport Flags */}
      <CommandRadarPanel
        data={radarData}
        isSuperAdmin={isSuperAdmin}
        initialNowMs={serverNowMs}
      />

      {/* 6 Executive KPI Cards (`SectionCards` pattern: Collected Revenue separated from Quoted Pipeline) */}
      <ExecutiveKpiCards data={overview.kpiData} />

      {/* Smart Insights & Operational Alerts (`slaOverdueHours`, `sarToPkrRate`, Occupancy) */}
      <SmartInsightsBanner insights={overview.smartInsights} />

      {/* Recharts Visualizations built on shadcn `<ChartContainer>` */}
      <DashboardCharts
        statusData={overview.statusChartData}
        pillarData={overview.pillarChartData}
        monthlyTrajectoryData={overview.monthlyTrajectoryData}
        leadSourceData={overview.leadSourceData}
      />

      {/* Bottom Grid: Bounded Recent Applications Feed (LIMIT 6) & Upcoming Active Group Departures */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <RecentApplicationsTable
            applications={overview.recentApplications}
            slaOverdueHours={overview.slaOverdueHours}
          />
        </div>
        <div className="lg:col-span-5">
          <GroupOccupancyCard departures={overview.groupDepartures} />
        </div>
      </div>
    </div>
  )
}
