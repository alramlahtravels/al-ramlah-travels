"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Package, Plane, SlidersHorizontal } from "lucide-react"
import type {
  QuarantinedVendorSyncPageResult,
  StagedVendorSyncItemSummary,
  StudioPaginationMeta,
  StudioSyncControlPlaneDto,
} from "@/app/actions/studio-queries"
import {
  GroupTicketsWorkbenchClient,
  type GroupTicketRecord,
} from "@/components/admin/studio/group-tickets-workbench-client"
import type { StudioHotelOption } from "@/components/admin/studio/package-builder-sheet"
import {
  PackageWorkbenchClient,
  type StudioPackageRecord,
} from "@/components/admin/studio/package-workbench-client"
import {
  VendorSyncInboxClient,
  type SupplierStudioSummary,
  type VendorSyncItemRecord,
} from "@/components/admin/studio/vendor-sync-inbox-client"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { VENDOR_REGISTRY } from "@/lib/domain/vendor-registry"
import { cn } from "@/lib/utils"

const REGISTRY_VENDOR_NAMES_LABEL = VENDOR_REGISTRY.map((entry) => entry.name).join(
  ", "
)
const REGISTRY_VENDOR_PREFIXES_FALLBACK = VENDOR_REGISTRY.map(
  (entry) => entry.codePrefix
).join(" · ")

export type StudioTabKey = "packages" | "tickets" | "sync"

export function resolveStudioTab(rawTab?: string | null): StudioTabKey {
  const normalized = (rawTab ?? "").trim().toLowerCase()
  switch (normalized) {
    case "tickets":
    case "group-tickets":
    case "group_tickets":
      return "tickets"
    case "sync":
    case "vendor-sync":
    case "vendor_sync":
    case "inbox":
      return "sync"
    default:
      return "packages"
  }
}

export interface StudioHubClientProps {
  initialTab?: string
  todayPktIso: string
  isSuperAdmin: boolean
  groupPackages: StudioPackageRecord[]
  groupTickets: GroupTicketRecord[]
  suppliers?: SupplierStudioSummary[]
  totalHotelCombinations?: number
  vendorSyncItems?: VendorSyncItemRecord[]
  packagesPagination?: StudioPaginationMeta
  ticketsPagination?: StudioPaginationMeta
  stagedSyncItems?: StagedVendorSyncItemSummary[]
  stagedSyncPagination?: StudioPaginationMeta
  totalActivePackages?: number
  totalPackages?: number
  totalActiveTickets?: number
  totalTickets?: number
  totalStagedSyncItems?: number
  syncControlPlane?: StudioSyncControlPlaneDto | null
  initialQuarantinedPage?: QuarantinedVendorSyncPageResult | null
  airlines: { id: string; name: string; iataCode: string }[]
  hotels: StudioHotelOption[]
  departureCities: { id: string; cityName: string; airportCode: string }[]
}

const TAB_CONFIG: Array<{
  key: StudioTabKey
  label: string
  icon: React.ComponentType<{ className?: string }>
  description: string
  superAdminOnly?: boolean
}> = [
  {
    key: "packages",
    label: "Umrah Flights & Packages",
    icon: Package,
    description: `Auto-published Umrah Packages, departure batches, and hotel combination matrices across ${REGISTRY_VENDOR_NAMES_LABEL}`,
  },
  {
    key: "tickets",
    label: "Group Air Tickets",
    icon: Plane,
    description:
      "Confirmed Group Tickets & airline seat blocks across Umrah, KSA, UAE, Gulf & UK sectors",
  },
  {
    key: "sync",
    label: "Supplier Markup & Sync",
    icon: SlidersHorizontal,
    description: `Supplier markup recalculation, staged Vendor Sync Inbox review queue, and feed telemetry for ${REGISTRY_VENDOR_NAMES_LABEL}`,
    superAdminOnly: true,
  },
]

export function StudioHubClient({
  initialTab = "packages",
  todayPktIso,
  isSuperAdmin,
  groupPackages,
  groupTickets,
  suppliers = [],
  totalHotelCombinations,
  vendorSyncItems = [],
  packagesPagination,
  ticketsPagination,
  stagedSyncItems,
  stagedSyncPagination,
  totalActivePackages,
  totalPackages,
  totalActiveTickets,
  totalTickets,
  totalStagedSyncItems,
  syncControlPlane = null,
  initialQuarantinedPage = null,
  airlines,
  hotels,
  departureCities,
}: StudioHubClientProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const activeTab = React.useMemo(() => {
    const urlTab = searchParams.get("tab")
    const resolved = resolveStudioTab(urlTab || initialTab)
    if (resolved === "sync" && !isSuperAdmin) {
      return "packages"
    }
    return resolved
  }, [searchParams, initialTab, isSuperAdmin])

  function handleTabChange(nextTab: StudioTabKey) {
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", nextTab)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  const visibleTabs = React.useMemo(
    () => TAB_CONFIG.filter((t) => !t.superAdminOnly || isSuperAdmin),
    [isSuperAdmin]
  )

  const liveFlightsCount = React.useMemo(
    () =>
      typeof totalActivePackages === "number"
        ? totalActivePackages
        : groupPackages.filter((pkg) => pkg.isActive).length,
    [totalActivePackages, groupPackages]
  )

  const allPackagesCount = React.useMemo(
    () =>
      typeof totalPackages === "number" ? totalPackages : groupPackages.length,
    [totalPackages, groupPackages.length]
  )

  const liveTicketsCount = React.useMemo(
    () =>
      typeof totalActiveTickets === "number"
        ? totalActiveTickets
        : groupTickets.filter((ticket) => ticket.isActive).length,
    [totalActiveTickets, groupTickets]
  )

  const allTicketsCount = React.useMemo(
    () =>
      typeof totalTickets === "number" ? totalTickets : groupTickets.length,
    [totalTickets, groupTickets.length]
  )

  const stagedCount = React.useMemo(() => {
    if (!isSuperAdmin) return 0
    if (typeof totalStagedSyncItems === "number") return totalStagedSyncItems
    if (stagedSyncPagination) return stagedSyncPagination.totalCount
    if (stagedSyncItems) return stagedSyncItems.length
    return vendorSyncItems.filter((item) => item.status === "staged").length
  }, [
    isSuperAdmin,
    totalStagedSyncItems,
    stagedSyncPagination,
    stagedSyncItems,
    vendorSyncItems,
  ])

  const computedTotalCombinations = React.useMemo(() => {
    if (typeof totalHotelCombinations === "number") {
      return totalHotelCombinations
    }
    return groupPackages.reduce(
      (sum, pkg) =>
        sum +
        (pkg.optionsCount ??
          (pkg.multiHotelOptions?.length
            ? 1 + pkg.multiHotelOptions.length
            : 1)),
      0
    )
  }, [totalHotelCombinations, groupPackages])

  const connectedFeedsCount = React.useMemo(() => {
    if (!isSuperAdmin) return 0
    return suppliers.filter(
      (s) => s.vendorAdapter !== "manual" && s.isActive !== false
    ).length
  }, [isSuperAdmin, suppliers])

  const totalNonManualFeedsCount = React.useMemo(() => {
    if (!isSuperAdmin) return 0
    return suppliers.filter((s) => s.vendorAdapter !== "manual").length
  }, [isSuperAdmin, suppliers])

  const syncAlertsCount = isSuperAdmin
    ? (syncControlPlane?.activeAlerts.length ?? 0)
    : 0
  const quarantinedCount = isSuperAdmin
    ? (initialQuarantinedPage?.totalCount ?? 0)
    : 0

  const activeGatewaysCount = React.useMemo(() => {
    const codes = new Set<string>()
    for (const pkg of groupPackages) {
      if (!pkg.isActive) continue
      for (const dep of pkg.departures) {
        if (dep.departureCity?.airportCode) {
          codes.add(dep.departureCity.airportCode.toUpperCase())
        }
      }
    }
    for (const ticket of groupTickets) {
      if (ticket.isActive && ticket.originCode) {
        codes.add(ticket.originCode.toUpperCase())
      }
    }
    return codes.size > 0 ? codes.size : departureCities.length
  }, [groupPackages, groupTickets, departureCities.length])

  const tabCounts: Record<StudioTabKey, number> = {
    packages: allPackagesCount,
    tickets: allTicketsCount,
    sync: suppliers.length,
  }

  const supplierSelectList = React.useMemo(
    () => suppliers.map((s) => ({ id: s.id, name: s.name })),
    [suppliers]
  )

  const activeMeta =
    TAB_CONFIG.find((t) => t.key === activeTab) ?? TAB_CONFIG[0]!

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => {
        if (typeof value === "string") {
          handleTabChange(resolveStudioTab(value))
        }
      }}
      className="flex flex-col gap-5"
    >
      {/* Clean Operate Hub Header */}
      <div className="flex flex-col gap-4 border-b border-border/80 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Inventory &amp; Pricing Studio
          </h1>
          <p className="mt-1 max-w-3xl text-xs text-muted-foreground sm:text-sm">
            {isSuperAdmin
              ? `Manage synced Umrah flights, hotel matrices, and group tickets across ${REGISTRY_VENDOR_NAMES_LABEL} with supplier markup rules.`
              : "Read-only overview of live Umrah flights, hotel combination matrices, and group airline ticket blocks across Pakistan gateways."}
          </p>
        </div>

        {/* 4 Crisp Pure-White KPI Stat Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-2xs">
            <span className="font-sans text-xs font-medium text-muted-foreground">
              Live Umrah Flights
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-primary tabular-nums">
                {liveFlightsCount.toLocaleString("en-PK")}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                / {allPackagesCount.toLocaleString("en-PK")}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-2xs">
            <span className="font-sans text-xs font-medium text-muted-foreground">
              Total Hotel Combinations
            </span>
            <div className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
              {computedTotalCombinations.toLocaleString("en-PK")}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-2xs">
            <span className="font-sans text-xs font-medium text-muted-foreground">
              Live Group Ticket Blocks
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-status-success tabular-nums">
                {liveTicketsCount.toLocaleString("en-PK")}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                / {allTicketsCount.toLocaleString("en-PK")}
              </span>
            </div>
          </div>

          {isSuperAdmin ? (
            <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-2xs">
              <span className="font-sans text-xs font-medium text-muted-foreground">
                Connected Vendor Feeds
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-gold-text tabular-nums">
                  {connectedFeedsCount.toLocaleString("en-PK")}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  /{" "}
                  <span className="font-mono tabular-nums">
                    {totalNonManualFeedsCount.toLocaleString("en-PK")}
                  </span>{" "}
                  active
                </span>
                <span className="truncate font-mono text-[11px] text-muted-foreground">
                  {suppliers.some((s) => s.vendorAdapter !== "manual")
                    ? suppliers
                        .filter((s) => s.vendorAdapter !== "manual")
                        .map((s) => s.codePrefix)
                        .join(" · ")
                    : REGISTRY_VENDOR_PREFIXES_FALLBACK}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card px-4 py-3 shadow-2xs">
              <span className="font-sans text-xs font-medium text-muted-foreground">
                Active Gateways
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-gold-text tabular-nums">
                  {activeGatewaysCount.toLocaleString("en-PK")}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Pakistan departure hubs
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Navigation Pill Bar (3 Official Base UI Tabs) */}
        <TabsList
          aria-label="Studio inventory views"
          className="no-scrollbar h-auto min-h-11 w-full flex-nowrap justify-start gap-1.5 overflow-x-auto rounded-xl border border-border/80 bg-secondary/60 p-1.5 sm:w-fit"
        >
          {visibleTabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.key
            const count = tabCounts[tab.key]

            return (
              <TabsTrigger
                key={tab.key}
                value={tab.key}
                className={cn(
                  "flex-none shrink-0 cursor-pointer gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors select-none motion-reduce:transition-none",
                  isActive
                    ? "border border-gold-border bg-card text-primary shadow-2xs"
                    : "text-muted-foreground hover:bg-background/60 hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0 transition-colors motion-reduce:transition-none",
                    isActive ? "text-gold-text" : "text-muted-foreground"
                  )}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                <Badge
                  variant={isActive ? "default" : "secondary"}
                  className="ml-0.5 h-5 px-1.5 font-mono text-[10px] font-bold tabular-nums"
                >
                  {count.toLocaleString("en-PK")}
                </Badge>
                {tab.key === "sync" && isSuperAdmin && stagedCount > 0 && (
                  <Badge
                    variant="outline"
                    className="h-5 gap-1 border-status-warning-border bg-status-warning-bg px-1.5 font-sans text-[10px] font-bold text-status-warning"
                  >
                    <span className="font-mono tabular-nums">
                      {stagedCount.toLocaleString("en-PK")}
                    </span>
                    <span>staged</span>
                  </Badge>
                )}
                {tab.key === "sync" && isSuperAdmin && quarantinedCount > 0 && (
                  <Badge
                    variant="outline"
                    className="h-5 gap-1 border-status-danger-border bg-status-danger-bg px-1.5 font-sans text-[10px] font-bold text-status-danger"
                  >
                    <span className="font-mono tabular-nums">
                      {quarantinedCount.toLocaleString("en-PK")}
                    </span>
                    <span>quarantined</span>
                  </Badge>
                )}
                {tab.key === "sync" && isSuperAdmin && syncAlertsCount > 0 && (
                  <Badge
                    variant="outline"
                    className="h-5 gap-1 border-status-danger-border bg-status-danger-bg px-1.5 font-sans text-[10px] font-bold text-status-danger"
                  >
                    <span className="font-mono tabular-nums">
                      {syncAlertsCount}
                    </span>
                    <span>{syncAlertsCount === 1 ? "alert" : "alerts"}</span>
                  </Badge>
                )}
              </TabsTrigger>
            )
          })}
        </TabsList>

        <p className="text-xs text-muted-foreground">
          {activeMeta.description}
        </p>
      </div>

      {/* Active View */}
      <TabsContent value="packages" className="mt-0">
        {activeTab === "packages" && (
          <PackageWorkbenchClient
            initialPackages={groupPackages}
            initialPagination={packagesPagination}
            initialStatusFilter={packagesPagination ? "active" : "all"}
            suppliers={supplierSelectList}
            airlines={airlines}
            hotels={hotels}
            departureCities={departureCities}
            todayPktIso={todayPktIso}
            isSuperAdmin={isSuperAdmin}
            onSwitchToSync={
              isSuperAdmin ? () => handleTabChange("sync") : undefined
            }
          />
        )}
      </TabsContent>

      <TabsContent value="tickets" className="mt-0">
        {activeTab === "tickets" && (
          <GroupTicketsWorkbenchClient
            initialTickets={groupTickets}
            initialPagination={ticketsPagination}
            initialStatusFilter={ticketsPagination ? "active" : "all"}
            suppliers={supplierSelectList}
            airlines={airlines}
            departureCities={departureCities}
            todayPktIso={todayPktIso}
            isSuperAdmin={isSuperAdmin}
          />
        )}
      </TabsContent>

      {isSuperAdmin && (
        <TabsContent value="sync" className="mt-0">
          {activeTab === "sync" && (
            <VendorSyncInboxClient
              suppliers={suppliers}
              initialItems={vendorSyncItems}
              initialStagedItems={stagedSyncItems}
              initialStagedPagination={stagedSyncPagination}
              syncControlPlane={syncControlPlane}
              initialQuarantinedPage={initialQuarantinedPage}
              isSuperAdmin={isSuperAdmin}
            />
          )}
        </TabsContent>
      )}
    </Tabs>
  )
}
