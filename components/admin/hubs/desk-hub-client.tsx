"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  AlertTriangle,
  FileText,
  Inbox,
  Kanban,
  ListFilter,
  Search,
  Table as TableIcon,
  X,
} from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

import { ApplicationsKpiStrip } from "@/components/admin/applications/applications-kpi-strip"
import {
  ApplicationsTable,
  type ApplicationRowItem,
} from "@/components/admin/applications/applications-table"
import {
  MessagesClient,
  type ContactMessageData,
} from "@/components/admin/catalog/messages-client"
import {
  ApplicationsKanbanBoard,
  type KanbanApplicationItem,
} from "@/components/admin/hubs/applications-kanban-board"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

// ==========================================
// TYPES & HELPERS
// ==========================================

export interface DeskApplicationItem extends ApplicationRowItem {
  bookedHotelsSummary?: string | null
  bookedRoomType?: string | null
  supplierName?: string | null
  vendorAdapter?: string | null
}

export type DeskTabKey = "pipeline" | "inquiries"

export function resolveSimplifiedDeskTab(
  rawTab: string | null | undefined,
  fallbackTab: DeskTabKey = "pipeline"
): DeskTabKey {
  const cleaned = (rawTab || "").trim().toLowerCase()
  if (
    cleaned === "inquiries" ||
    cleaned === "web_messages" ||
    cleaned === "messages"
  ) {
    return "inquiries"
  }
  if (
    cleaned === "pipeline" ||
    cleaned === "kanban" ||
    cleaned === "table"
  ) {
    return "pipeline"
  }
  return fallbackTab
}

export interface DeskHubClientProps {
  initialTab?: string
  initialView?: "kanban" | "table"
  initialQuery?: string
  initialStatus?: string
  initialSource?: string
  initialFilter?: string
  initialNowMs?: number
  applications: DeskApplicationItem[]
  totalApplicationsCount?: number
  terminalApplicationsTotalCount?: number
  loadedTerminalCount?: number
  slaHours?: number
  contactMessages: ContactMessageData[]
  messagesPage?: number
  messagesPageSize?: number
  totalMessagesCount?: number
  unreadMessagesTotalCount?: number
  isSuperAdmin?: boolean
  loadError?: string | null
}

const SOURCE_FILTER_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "all", label: "All Sources" },
  { key: "custom_builder", label: "Custom Builder" },
  { key: "group_booking", label: "Group Packages" },
  { key: "group_ticket", label: "Group Tickets" },
  { key: "hajj_inquiry", label: "Hajj Inquiry" },
]

const STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All Statuses" },
  { value: "pending_quote", label: "Pending Quote" },
  { value: "quoted", label: "Quoted" },
  { value: "revision_requested", label: "Revision Requested" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
]

function UnreadInquiriesBadge({
  count,
  isActive,
}: {
  count: number
  isActive: boolean
}) {
  if (count <= 0) return null
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums",
        isActive
          ? "bg-primary-foreground/20 text-primary-foreground"
          : "border border-status-info-border bg-status-info-bg text-status-info"
      )}
    >
      {count}
    </span>
  )
}

export function DeskHubClient({
  initialTab = "pipeline",
  initialView = "kanban",
  initialQuery = "",
  initialStatus = "all",
  initialSource = "all",
  initialFilter = "",
  initialNowMs,
  applications,
  totalApplicationsCount,
  terminalApplicationsTotalCount,
  loadedTerminalCount,
  slaHours = 24,
  contactMessages,
  messagesPage = 1,
  messagesPageSize = 50,
  totalMessagesCount,
  unreadMessagesTotalCount,
  isSuperAdmin = false,
  loadError = null,
}: DeskHubClientProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [nowMs, setNowMs] = React.useState<number>(() => initialNowMs ?? 0)

  React.useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      setNowMs(Date.now())
    }, 0)
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now())
    }, 60_000)
    return () => {
      window.clearTimeout(syncTimer)
      window.clearInterval(intervalId)
    }
  }, [])

  const urlTab = searchParams.get("tab")
  const activeTab: DeskTabKey = React.useMemo(
    () =>
      resolveSimplifiedDeskTab(
        urlTab,
        resolveSimplifiedDeskTab(initialTab, "pipeline")
      ),
    [urlTab, initialTab]
  )

  const [pipelineViewMode, setPipelineViewMode] = React.useState<
    "kanban" | "table"
  >(() => {
    const rawView = (searchParams.get("view") || urlTab || "").toLowerCase()
    if (rawView === "table") return "table"
    return initialView
  })
  const [searchQuery, setSearchQuery] = React.useState(
    () => searchParams.get("q") || initialQuery
  )
  const [sourceFilter, setSourceFilter] = React.useState(
    () => searchParams.get("source") || initialSource || "all"
  )
  const [statusFilter, setStatusFilter] = React.useState(
    () => searchParams.get("status") || initialStatus || "all"
  )
  const [onlyOverdue, setOnlyOverdue] = React.useState(
    () => (searchParams.get("filter") || initialFilter) === "overdue"
  )

  const switchTab = (tab: DeskTabKey) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", tab)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  const pendingCount = React.useMemo(
    () => applications.filter((a) => a.status === "pending_quote").length,
    [applications]
  )
  const unreadContactMessages = React.useMemo(
    () => contactMessages.filter((m) => m.status === "unread").length,
    [contactMessages]
  )

  const filteredApplications = React.useMemo(() => {
    const effectiveNow = nowMs > 0 ? nowMs : (initialNowMs ?? 0)
    const slaMs = Math.max(1, slaHours) * 3600 * 1000

    return applications.filter((app) => {
      if (sourceFilter !== "all" && app.source !== sourceFilter) {
        return false
      }
      if (statusFilter !== "all" && app.status !== statusFilter) {
        return false
      }
      if (onlyOverdue) {
        if (app.status !== "pending_quote" || effectiveNow <= 0) return false
        const createdMs = new Date(app.createdAt).getTime()
        if (effectiveNow - createdMs <= slaMs) return false
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchRef = app.referenceNumber.toLowerCase().includes(q)
        const matchName = app.customerName.toLowerCase().includes(q)
        const matchPhone = app.customerPhone.includes(q)
        const matchWa = app.customerWhatsapp.includes(q)
        const matchCity = app.customerCity.toLowerCase().includes(q)
        const matchPkg =
          app.groupPackage?.title.toLowerCase().includes(q) ?? false
        const matchTicket =
          (app.groupTicket?.ticketCode.toLowerCase().includes(q) ||
            app.groupTicket?.sector.toLowerCase().includes(q)) ??
          false
        const matchHotels =
          app.bookedHotelsSummary?.toLowerCase().includes(q) ?? false
        if (
          !matchRef &&
          !matchName &&
          !matchPhone &&
          !matchWa &&
          !matchCity &&
          !matchPkg &&
          !matchTicket &&
          !matchHotels
        ) {
          return false
        }
      }
      return true
    })
  }, [
    applications,
    sourceFilter,
    statusFilter,
    onlyOverdue,
    searchQuery,
    nowMs,
    initialNowMs,
    slaHours,
  ])

  const effectiveTotalApplications =
    typeof totalApplicationsCount === "number" && totalApplicationsCount >= 0
      ? totalApplicationsCount
      : applications.length
  const archivedTerminalCount =
    typeof terminalApplicationsTotalCount === "number" &&
    typeof loadedTerminalCount === "number"
      ? Math.max(0, terminalApplicationsTotalCount - loadedTerminalCount)
      : 0
  const effectiveUnreadMessages =
    typeof unreadMessagesTotalCount === "number" && unreadMessagesTotalCount >= 0
      ? unreadMessagesTotalCount
      : unreadContactMessages

  const kpiData = React.useMemo(() => {
    const effectiveNow = nowMs > 0 ? nowMs : (initialNowMs ?? 0)
    const totalCount = effectiveTotalApplications
    const pending = applications.filter(
      (a) => a.status === "pending_quote"
    ).length
    const overdue = applications.filter(
      (a) =>
        a.status === "pending_quote" &&
        effectiveNow > 0 &&
        effectiveNow - new Date(a.createdAt).getTime() > slaHours * 3600 * 1000
    ).length

    const resolveTotal = (a: DeskApplicationItem) =>
      a.agreedTotalPkr && a.agreedTotalPkr > 0
        ? a.agreedTotalPkr
        : (a.quotes?.[0]?.grandTotalPkr ?? 0)

    const quotedPipelinePkr = applications
      .filter((a) => a.status === "quoted")
      .reduce((sum, a) => sum + resolveTotal(a), 0)
    const approvedRevenuePkr = applications
      .filter((a) => a.status === "approved")
      .reduce((sum, a) => sum + resolveTotal(a), 0)

    return {
      totalCount,
      pendingCount: pending,
      overdueCount: overdue,
      quotedPipelinePkr,
      approvedRevenuePkr,
    }
  }, [
    applications,
    effectiveTotalApplications,
    nowMs,
    initialNowMs,
    slaHours,
  ])

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    sourceFilter !== "all" ||
    statusFilter !== "all" ||
    onlyOverdue

  const resetFilters = () => {
    setSearchQuery("")
    setSourceFilter("all")
    setStatusFilter("all")
    setOnlyOverdue(false)
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-border/80 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
            <Inbox className="size-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
              Bookings &amp; Inquiries Desk
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage custom Umrah builders, group packages, group tickets, direct PKR ledgers, and website contact messages.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/admin/applications" />}
            nativeButton={false}
            className="gap-1.5 border-border bg-card text-xs font-semibold text-foreground hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ListFilter className="size-3.5 text-primary" aria-hidden="true" />
            <span>Full Paginated Queue</span>
          </Button>
        </div>
      </div>

      {loadError && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle
            className="size-4 text-status-danger"
            aria-hidden="true"
          />
          <AlertTitle className="text-xs font-bold text-status-danger">
            Database Read Error
          </AlertTitle>
          <AlertDescription className="text-xs text-status-danger">
            {loadError} Please refresh or inspect database connectivity before
            making status transitions.
          </AlertDescription>
        </Alert>
      )}

      {/* 2-Tab Navigation Bar */}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (typeof value === "string") {
            switchTab(resolveSimplifiedDeskTab(value))
          }
        }}
        className="flex flex-col gap-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <TabsList
            aria-label="Bookings and inquiries sections"
            className="h-auto gap-2 overflow-x-auto bg-transparent p-0"
          >
            <TabsTrigger
              value="pipeline"
              className={cn(
                "flex-none cursor-pointer gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shadow-2xs transition-colors motion-reduce:transition-none",
                activeTab === "pipeline"
                  ? "bg-primary text-primary-foreground shadow-xs data-active:bg-primary data-active:text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              <Kanban className="size-4" aria-hidden="true" />
              <span>Bookings Pipeline</span>
              {pendingCount > 0 && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums",
                    activeTab === "pipeline"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "border border-status-warning-border bg-status-warning-bg text-status-warning"
                  )}
                >
                  {pendingCount}
                </span>
              )}
            </TabsTrigger>

            <TabsTrigger
              value="inquiries"
              className={cn(
                "flex-none cursor-pointer gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap shadow-2xs transition-colors motion-reduce:transition-none",
                activeTab === "inquiries"
                  ? "bg-primary text-primary-foreground shadow-xs data-active:bg-primary data-active:text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              <FileText className="size-4" aria-hidden="true" />
              <span>Contact Messages</span>{" "}
              <UnreadInquiriesBadge
                count={effectiveUnreadMessages}
                isActive={activeTab === "inquiries"}
              />
            </TabsTrigger>
          </TabsList>
        </div>

        {/* TAB 1: BOOKINGS PIPELINE (KANBAN BOARD & TABLE VIEW) */}
        <TabsContent value="pipeline" className="mt-0 flex flex-col gap-6">
          <ApplicationsKpiStrip data={kpiData} slaOverdueHours={slaHours} />

          {/* Controls Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex-1 lg:max-w-md">
                <label htmlFor="desk-pipeline-search" className="sr-only">
                  Search booking reference, pilgrim name, phone, city, package, or ticket sector
                </label>
                <InputGroup className="h-9 bg-background">
                  <InputGroupAddon align="inline-start">
                    <Search aria-hidden="true" />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="desk-pipeline-search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search ART- ref, pilgrim name, phone, city, package…"
                    className="text-sm"
                  />
                  {searchQuery && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        aria-label="Clear search query"
                        onClick={() => setSearchQuery("")}
                      >
                        <X aria-hidden="true" />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="desk-status-filter"
                    className="text-xs font-semibold text-muted-foreground"
                  >
                    Status:
                  </label>
                  <Select
                    items={STATUS_FILTER_OPTIONS}
                    value={statusFilter}
                    onValueChange={(value) => {
                      if (value !== null) setStatusFilter(value)
                    }}
                  >
                    <SelectTrigger
                      id="desk-status-filter"
                      size="default"
                      className="cursor-pointer bg-background text-xs font-medium"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {STATUS_FILTER_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <label
                  htmlFor="desk-overdue-checkbox"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground"
                >
                  <Checkbox
                    id="desk-overdue-checkbox"
                    checked={onlyOverdue}
                    onCheckedChange={(checked) =>
                      setOnlyOverdue(Boolean(checked))
                    }
                  />
                  <span>Overdue ({slaHours}h+)</span>
                </label>

                <ToggleGroup
                  multiple={false}
                  value={[pipelineViewMode]}
                  onValueChange={(vals) => {
                    const next = vals[0]
                    if (next === "kanban" || next === "table") {
                      setPipelineViewMode(next)
                    }
                  }}
                  variant="outline"
                  size="sm"
                  spacing={0}
                  aria-label="Pipeline display mode"
                  className="bg-secondary/40"
                >
                  <ToggleGroupItem
                    value="kanban"
                    className="cursor-pointer gap-1.5 px-3 text-xs font-semibold data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                  >
                    <Kanban className="size-3.5" aria-hidden="true" />
                    <span>Kanban Board</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="table"
                    className="cursor-pointer gap-1.5 px-3 text-xs font-semibold data-[pressed]:bg-primary data-[pressed]:text-primary-foreground"
                  >
                    <TableIcon className="size-3.5" aria-hidden="true" />
                    <span>Table View</span>
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-semibold text-muted-foreground">
                  Source:
                </span>
                {SOURCE_FILTER_OPTIONS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setSourceFilter(s.key)}
                    className={cn(
                      "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 active:opacity-80 motion-reduce:transition-none",
                      sourceFilter === s.key
                        ? "bg-primary font-semibold text-primary-foreground focus-visible:outline-gold"
                        : "bg-secondary text-muted-foreground hover:bg-secondary/80 hover:text-foreground focus-visible:outline-primary"
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-mono tabular-nums">
                  {filteredApplications.length} / {effectiveTotalApplications}{" "}
                  dossiers
                </span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="cursor-pointer font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          </div>

          {archivedTerminalCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary/40 px-4 py-2 text-xs text-muted-foreground">
              <span>
                All active pipeline dossiers are loaded alongside the latest{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {loadedTerminalCount}
                </span>{" "}
                closed bookings.{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {archivedTerminalCount}
                </span>{" "}
                older cancelled/rejected records are available in the paginated
                queue.
              </span>
              <Link
                href="/admin/applications"
                className="font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Browse Full Archive
              </Link>
            </div>
          )}

          {pipelineViewMode === "kanban" ? (
            <ApplicationsKanbanBoard
              applications={
                filteredApplications as unknown as KanbanApplicationItem[]
              }
              slaHours={slaHours}
              initialNowMs={nowMs > 0 ? nowMs : initialNowMs}
              isSuperAdmin={isSuperAdmin}
            />
          ) : (
            <ApplicationsTable
              applications={filteredApplications}
              isSuperAdmin={isSuperAdmin}
            />
          )}
        </TabsContent>

        {/* TAB 2: CONSOLIDATED CONTACT MESSAGES INBOX */}
        <TabsContent value="inquiries" className="mt-0 flex flex-col gap-4">
          <MessagesClient
            initialMessages={contactMessages}
            isSuperAdmin={isSuperAdmin}
            currentPage={messagesPage}
            pageSize={messagesPageSize}
            totalCount={totalMessagesCount}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
