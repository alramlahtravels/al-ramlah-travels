"use client"

import * as React from "react"
import Link from "next/link"
import {
  DndContext,
  DragOverlay,
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor,
  closestCorners,
  useDroppable,
  type Announcements,
  type DraggableAttributes,
  type DragEndEvent,
  type DragStartEvent,
  type DragOverEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  arrayMove,
} from "@dnd-kit/sortable"
import type { SyntheticListenerMap } from "@dnd-kit/core/dist/hooks/utilities"
import { CSS } from "@dnd-kit/utilities"
import {
  Clock,
  CheckCircle2,
  XCircle,
  Ban,
  Send,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  FileEdit,
  Printer,
  Users,
  Plane,
  Phone,
  ArrowUpRight,
  Eye,
  X,
  GripVertical,
} from "lucide-react"

import { ApplicationQuickDrawer } from "@/components/admin/applications/application-quick-drawer"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { toast } from "@/components/ui/toast"
import { TabularPrice } from "@/components/layout/status-badge"
import { updateApplicationStatus } from "@/app/actions/quotes"
import { formatWhatsAppPhone } from "@/lib/phone"
import { cn } from "@/lib/utils"

export const KANBAN_COLUMN_IDS = [
  "pending_quote",
  "quoted",
  "revision_requested",
  "approved",
  "rejected",
  "cancelled",
] as const

export type KanbanColumnId = (typeof KANBAN_COLUMN_IDS)[number]

export type KanbanApplicationStatus =
  | "pending_quote"
  | "quoted"
  | "revision_requested"
  | "approved"
  | "rejected"
  | "cancelled"

export interface KanbanApplicationItem {
  id: string
  referenceNumber: string
  source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
  status: KanbanApplicationStatus
  presetMode?: string
  customerName: string
  customerPhone: string
  customerWhatsapp?: string
  customerCity?: string
  adults: number
  children: number
  childrenWithoutBed?: number
  infants: number
  totalPassportCount?: number
  bedAndSeatCount?: number
  includeVisa?: boolean
  includeFlights?: boolean
  includeHotels?: boolean
  includeTransport?: boolean
  includeZiyarat?: boolean
  agreedTotalPkr?: number
  amountPaidPkr?: number
  paymentStatus?: string
  ksaArrivalDate?: string | null
  ksaDepartureDate?: string | null
  totalKsaDays?: number | null
  createdAt: Date | string
  quotes?: {
    id: string
    grandTotalPkr: number
    paymentStatus: string
    quotedAt?: Date | null
  }[]
  departureCity?: {
    cityName: string
    airportCode: string
  } | null
  groupPackage?: {
    title: string
  } | null
  groupTicket?: {
    ticketCode: string
    sector: string
  } | null
}

export interface ColumnConfig {
  id: KanbanColumnId
  title: string
  subtitle: string
  icon: React.ComponentType<{ className?: string }>
  badgeClass: string
  columnClass: string
  headerBg: string
}

export const KANBAN_COLUMNS: ColumnConfig[] = [
  {
    id: "pending_quote",
    title: "Pending Quote",
    subtitle: "Fresh inquiries & active costing",
    icon: Clock,
    badgeClass:
      "bg-status-warning-bg text-status-warning border-status-warning-border",
    columnClass: "bg-status-warning-bg/45",
    headerBg: "bg-status-warning-bg text-status-warning",
  },
  {
    id: "quoted",
    title: "Quoted",
    subtitle: "Formal proposal dispatched",
    icon: Send,
    badgeClass: "bg-status-info-bg text-status-info border-status-info-border",
    columnClass: "bg-status-info-bg/45",
    headerBg: "bg-status-info-bg text-status-info",
  },
  {
    id: "revision_requested",
    title: "Revision Requested",
    subtitle: "Pilgrim requested changes",
    icon: RotateCcw,
    badgeClass: "bg-accent text-gold-text border-gold-border",
    columnClass: "bg-accent/40",
    headerBg: "bg-accent/75 text-gold-text",
  },
  {
    id: "approved",
    title: "Approved",
    subtitle: "Confirmed & seats reserved",
    icon: CheckCircle2,
    badgeClass:
      "bg-status-success-bg text-status-success border-status-success-border",
    columnClass: "bg-status-success-bg/45",
    headerBg: "bg-status-success-bg text-status-success",
  },
  {
    id: "rejected",
    title: "Rejected",
    subtitle: "Declined proposals",
    icon: XCircle,
    badgeClass:
      "bg-status-danger-bg text-status-danger border-status-danger-border",
    columnClass: "bg-status-danger-bg/40",
    headerBg: "bg-status-danger-bg text-status-danger",
  },
  {
    id: "cancelled",
    title: "Cancelled",
    subtitle: "Cancelled bookings",
    icon: Ban,
    badgeClass: "bg-secondary text-muted-foreground border-border",
    columnClass: "bg-secondary/60",
    headerBg: "bg-secondary text-foreground",
  },
]

/**
 * Maps an application status 1-to-1 to its canonical Kanban column (`T-059`):
 * - `pending_quote` unifies fresh (`new`) and active costing inquiries so dragging never no-ops
 * - `revision_requested` gets its own dedicated column
 * - `cancelled` and `rejected` remain strictly distinct
 */
export function mapAppToColumn(
  app: Pick<KanbanApplicationItem, "status">
): KanbanColumnId {
  switch (app.status) {
    case "quoted":
      return "quoted"
    case "revision_requested":
      return "revision_requested"
    case "approved":
      return "approved"
    case "rejected":
      return "rejected"
    case "cancelled":
      return "cancelled"
    case "pending_quote":
    default:
      return "pending_quote"
  }
}

export function groupApplicationsByKanbanColumn<
  T extends Pick<KanbanApplicationItem, "id" | "status">,
>(apps: readonly T[]): Record<KanbanColumnId, string[]> {
  const grouped: Record<KanbanColumnId, string[]> = {
    pending_quote: [],
    quoted: [],
    revision_requested: [],
    approved: [],
    rejected: [],
    cancelled: [],
  }
  for (const app of apps) {
    const col = mapAppToColumn(app)
    grouped[col].push(app.id)
  }
  return grouped
}

function cloneColumnsRecord(
  source: Record<KanbanColumnId, string[]>
): Record<KanbanColumnId, string[]> {
  return {
    pending_quote: [...source.pending_quote],
    quoted: [...source.quoted],
    revision_requested: [...source.revision_requested],
    approved: [...source.approved],
    rejected: [...source.rejected],
    cancelled: [...source.cancelled],
  }
}

interface ApplicationsKanbanBoardProps {
  applications: KanbanApplicationItem[]
  slaHours?: number
  initialNowMs?: number
  isSuperAdmin?: boolean
}

export function ApplicationsKanbanBoard({
  applications,
  slaHours = 24,
  initialNowMs,
  isSuperAdmin = false,
}: ApplicationsKanbanBoardProps) {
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

  const baseItemsMap = React.useMemo(() => {
    const map = new Map<string, KanbanApplicationItem>()
    for (const app of applications) {
      map.set(app.id, app)
    }
    return map
  }, [applications])

  const baseColumns = React.useMemo(
    () => groupApplicationsByKanbanColumn(applications),
    [applications]
  )

  const [overrideState, setOverrideState] = React.useState<{
    forApplications: KanbanApplicationItem[]
    columns: Record<KanbanColumnId, string[]>
    statusOverrides: Record<string, KanbanApplicationStatus>
  } | null>(null)

  const columns = React.useMemo(
    () =>
      overrideState && overrideState.forApplications === applications
        ? overrideState.columns
        : baseColumns,
    [applications, baseColumns, overrideState]
  )

  const itemsMap = React.useMemo(() => {
    if (
      !overrideState ||
      overrideState.forApplications !== applications ||
      Object.keys(overrideState.statusOverrides).length === 0
    ) {
      return baseItemsMap
    }
    const next = new Map(baseItemsMap)
    for (const [id, status] of Object.entries(overrideState.statusOverrides)) {
      const current = next.get(id)
      if (current) {
        next.set(id, { ...current, status })
      }
    }
    return next
  }, [applications, baseItemsMap, overrideState])

  const setColumns = React.useCallback(
    (
      updater:
        | Record<KanbanColumnId, string[]>
        | ((
            prev: Record<KanbanColumnId, string[]>
          ) => Record<KanbanColumnId, string[]>)
    ) => {
      setOverrideState((prev) => {
        const currentCols =
          prev && prev.forApplications === applications
            ? prev.columns
            : baseColumns
        const currentStatuses =
          prev && prev.forApplications === applications
            ? prev.statusOverrides
            : {}
        const nextCols =
          typeof updater === "function" ? updater(currentCols) : updater
        return {
          forApplications: applications,
          columns: nextCols,
          statusOverrides: currentStatuses,
        }
      })
    },
    [applications, baseColumns]
  )

  const [activeId, setActiveId] = React.useState<string | null>(null)
  const [preDragSnapshot, setPreDragSnapshot] = React.useState<Record<
    KanbanColumnId,
    string[]
  > | null>(null)
  const [errorBanner, setErrorBanner] = React.useState<{
    message: string
    cardRef?: string
    applicationId?: string
    isVendorDrift?: boolean
  } | null>(null)
  const [quickPreviewCard, setQuickPreviewCard] =
    React.useState<KanbanApplicationItem | null>(null)
  const [isTransitioning, startTransition] = React.useTransition()

  const pointerSensor = useSensor(PointerSensor, {
    activationConstraint: {
      distance: 5,
    },
  })
  const keyboardSensor = useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
  })
  const sensors = useSensors(pointerSensor, keyboardSensor)

  const findContainer = React.useCallback(
    (id: string): KanbanColumnId | null => {
      if (id in columns) return id as KanbanColumnId
      for (const colId of KANBAN_COLUMN_IDS) {
        if (columns[colId].includes(id)) {
          return colId
        }
      }
      return null
    },
    [columns]
  )

  const commitColumnMove = React.useCallback(
    (
      movedAppId: string,
      targetStatus: KanbanColumnId,
      snapshotToRevert: Record<KanbanColumnId, string[]>
    ) => {
      const app = itemsMap.get(movedAppId)
      startTransition(async () => {
        try {
          const res = await updateApplicationStatus({
            applicationId: movedAppId,
            status: targetStatus,
          })

          if (!res.success) {
            const isVendorDrift =
              "code" in res && res.code === "VENDOR_DRIFT_CONFIRMATION_REQUIRED"
            const message =
              res.error ||
              "Status transition was rejected. Please review quote worksheet and seat allocations."
            setColumns(snapshotToRevert)
            setErrorBanner({
              message,
              cardRef: app?.referenceNumber,
              applicationId: movedAppId,
              isVendorDrift,
            })
            toast.add({
              title: isVendorDrift
                ? `Vendor drift blocked approval for ${app?.referenceNumber ?? "booking"}`
                : app?.referenceNumber
                  ? `Action blocked for ${app.referenceNumber}`
                  : "Status move blocked",
              description: isVendorDrift
                ? `${message} Open the booking dossier to review live vendor drift and confirm.`
                : message,
              type: "error",
            })
          } else {
            setErrorBanner(null)
            setOverrideState((prev) => {
              if (!prev || prev.forApplications !== applications) {
                return prev
              }
              return {
                ...prev,
                statusOverrides: {
                  ...prev.statusOverrides,
                  [movedAppId]: targetStatus,
                },
              }
            })
            toast.add({
              title: "Stage updated",
              description: `${app?.referenceNumber ?? "Application"} moved to ${
                KANBAN_COLUMNS.find((c) => c.id === targetStatus)?.title ??
                targetStatus
              }.`,
              type: "success",
            })
          }
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : "Failed to execute column transition."
          setColumns(snapshotToRevert)
          setErrorBanner({
            message,
            cardRef: app?.referenceNumber,
            applicationId: movedAppId,
            isVendorDrift: false,
          })
          toast.add({
            title: "Status update failed",
            description: message,
            type: "error",
          })
        } finally {
          setPreDragSnapshot(null)
        }
      })
    },
    [applications, itemsMap, setColumns]
  )

  const handleSelectStatusChange = React.useCallback(
    (appId: string, targetCol: KanbanColumnId) => {
      const currentCol = findContainer(appId)
      if (!currentCol || currentCol === targetCol) return

      const snapshot = cloneColumnsRecord(columns)
      setColumns((prev) => ({
        ...prev,
        [currentCol]: prev[currentCol].filter((id) => id !== appId),
        [targetCol]: [appId, ...prev[targetCol].filter((id) => id !== appId)],
      }))
      commitColumnMove(appId, targetCol, snapshot)
    },
    [columns, commitColumnMove, findContainer, setColumns]
  )

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id)
    setActiveId(id)
    setPreDragSnapshot(cloneColumnsRecord(columns))
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) return

    const activeItemId = String(active.id)
    const overItemId = String(over.id)
    const activeContainer = findContainer(activeItemId)
    const overContainer = findContainer(overItemId)

    if (
      !activeContainer ||
      !overContainer ||
      activeContainer === overContainer
    ) {
      return
    }

    setColumns((prev) => {
      const activeItems = prev[activeContainer]
      const overItems = prev[overContainer]
      const activeIndex = activeItems.indexOf(activeItemId)
      if (activeIndex === -1) {
        return prev
      }
      const overIndex = overItems.indexOf(overItemId)

      let newIndex: number
      if (overItemId in prev) {
        newIndex = overItems.length
      } else {
        const isBelowOverItem =
          Boolean(active.rect.current.translated) &&
          (active.rect.current.translated?.top ?? 0) >
            over.rect.top + over.rect.height
        const modifier = isBelowOverItem ? 1 : 0
        newIndex = overIndex >= 0 ? overIndex + modifier : overItems.length
      }

      const movedId = activeItems[activeIndex]
      const deduplicatedOver = overItems.filter((id) => id !== movedId)
      const clampedIndex = Math.min(newIndex, deduplicatedOver.length)

      return {
        ...prev,
        [activeContainer]: activeItems.filter((item) => item !== activeItemId),
        [overContainer]: [
          ...deduplicatedOver.slice(0, clampedIndex),
          movedId,
          ...deduplicatedOver.slice(clampedIndex),
        ],
      }
    })
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)

    if (!over) {
      if (preDragSnapshot) setColumns(preDragSnapshot)
      setPreDragSnapshot(null)
      return
    }

    const activeItemId = String(active.id)
    const overItemId = String(over.id)
    const originContainer = preDragSnapshot
      ? KANBAN_COLUMN_IDS.find((col) =>
          preDragSnapshot[col].includes(activeItemId)
        ) ?? findContainer(activeItemId)
      : findContainer(activeItemId)
    const overContainer = findContainer(overItemId)

    if (!originContainer || !overContainer) {
      if (preDragSnapshot) setColumns(preDragSnapshot)
      setPreDragSnapshot(null)
      return
    }

    if (originContainer === overContainer) {
      const currentContainer = findContainer(activeItemId)
      if (currentContainer) {
        const activeIndex = columns[currentContainer].indexOf(activeItemId)
        const overIndex = columns[currentContainer].indexOf(overItemId)
        if (activeIndex !== -1 && overIndex !== -1 && activeIndex !== overIndex) {
          setColumns((prev) => ({
            ...prev,
            [currentContainer]: arrayMove(
              prev[currentContainer],
              activeIndex,
              overIndex
            ),
          }))
        }
      }
      setPreDragSnapshot(null)
      return
    }

    const snapshotToRevert = preDragSnapshot ?? cloneColumnsRecord(columns)
    commitColumnMove(activeItemId, overContainer, snapshotToRevert)
  }

  const announcements: Announcements = React.useMemo(
    () => ({
      onDragStart({ active }) {
        const card = itemsMap.get(String(active.id))
        return `Picked up application ${card?.referenceNumber ?? String(active.id)}.`
      },
      onDragOver({ active, over }) {
        const card = itemsMap.get(String(active.id))
        if (!over) {
          return `Application ${card?.referenceNumber ?? String(active.id)} is no longer over a droppable column.`
        }
        const colId = findContainer(String(over.id))
        const colTitle =
          KANBAN_COLUMNS.find((c) => c.id === colId)?.title ?? String(over.id)
        return `Application ${card?.referenceNumber ?? String(active.id)} moved over ${colTitle} column.`
      },
      onDragEnd({ active, over }) {
        const card = itemsMap.get(String(active.id))
        if (!over) {
          return `Dropped application ${card?.referenceNumber ?? String(active.id)} without changing status.`
        }
        const colId = findContainer(String(over.id))
        const colTitle =
          KANBAN_COLUMNS.find((c) => c.id === colId)?.title ?? String(over.id)
        return `Dropped application ${card?.referenceNumber ?? String(active.id)} into ${colTitle}.`
      },
      onDragCancel({ active }) {
        const card = itemsMap.get(String(active.id))
        return `Cancelled dragging application ${card?.referenceNumber ?? String(active.id)}.`
      },
    }),
    [findContainer, itemsMap]
  )

  const activeCard = activeId ? itemsMap.get(activeId) : null

  return (
    <div className="flex flex-col gap-4">
      {/* Inline Rollback Error Banner */}
      {errorBanner && (
        <Alert
          variant="destructive"
          className="rounded-xl border-status-danger-border bg-status-danger-bg p-3.5 text-xs text-status-danger shadow-sm animate-in fade-in-50 duration-200 motion-reduce:animate-none"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-status-danger">
            <div>
              <span className="font-semibold text-status-danger">
                {errorBanner.cardRef
                  ? `Action Blocked for [${errorBanner.cardRef}]: `
                  : "Action Blocked: "}
              </span>
              <span>{errorBanner.message}</span>
            </div>
            {errorBanner.applicationId && (
              <Button
                size="xs"
                variant="outline"
                className="border-status-danger-border bg-card text-xs font-semibold text-primary no-underline hover:bg-secondary hover:text-primary"
                render={
                  <Link
                    href={`/admin/applications/${errorBanner.applicationId}`}
                  />
                }
                nativeButton={false}
              >
                <span>
                  {errorBanner.isVendorDrift
                    ? "Review Drift & Confirm in Dossier"
                    : "Open Booking Dossier"}
                </span>
                <ArrowUpRight data-icon="inline-end" aria-hidden="true" />
              </Button>
            )}
          </AlertDescription>
          <AlertAction>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded-md p-1 text-status-danger transition-colors hover:bg-background/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
              aria-label="Dismiss alert"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </AlertAction>
        </Alert>
      )}

      {/* DndContext & Board Columns */}
      <DndContext
        id="desk-kanban-dnd"
        sensors={sensors}
        collisionDetection={closestCorners}
        accessibility={{ announcements }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div
          tabIndex={0}
          aria-label="Applications pipeline Kanban board"
          className="w-full overflow-x-auto rounded-xl pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 xl:gap-4">
            {KANBAN_COLUMNS.map((col) => {
              const itemIds = columns[col.id] || []
              const columnApps = itemIds
                .map((id) => itemsMap.get(id))
                .filter((a): a is KanbanApplicationItem => Boolean(a))

              const columnTotalPkr = columnApps.reduce((acc, app) => {
                const total =
                  app.agreedTotalPkr && app.agreedTotalPkr > 0
                    ? app.agreedTotalPkr
                    : (app.quotes?.[0]?.grandTotalPkr ?? 0)
                return acc + total
              }, 0)

              return (
                <KanbanColumn
                  key={col.id}
                  config={col}
                  apps={columnApps}
                  totalPkr={columnTotalPkr}
                  slaHours={slaHours}
                  nowMs={nowMs}
                  isTransitioning={isTransitioning}
                  onSelectStatusChange={handleSelectStatusChange}
                  onQuickView={setQuickPreviewCard}
                />
              )
            })}
          </div>
        </div>

        {/* Drag Overlay */}
        <DragOverlay>
          {activeCard ? (
            <div className="w-72 rotate-1 scale-102 opacity-95 shadow-2xl ring-2 ring-primary">
              <KanbanCardItem
                card={activeCard}
                slaHours={slaHours}
                nowMs={nowMs}
                isOverlay
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <ApplicationQuickDrawer
        application={quickPreviewCard}
        open={Boolean(quickPreviewCard)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setQuickPreviewCard(null)
        }}
        slaHours={slaHours}
        nowMs={nowMs}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  )
}

// ==========================================
// KANBAN COLUMN COMPONENT
// ==========================================

interface KanbanColumnProps {
  config: ColumnConfig
  apps: KanbanApplicationItem[]
  totalPkr: number
  slaHours: number
  nowMs: number
  isTransitioning: boolean
  onSelectStatusChange: (appId: string, targetCol: KanbanColumnId) => void
  onQuickView: (card: KanbanApplicationItem) => void
}

function KanbanColumn({
  config,
  apps,
  totalPkr,
  slaHours,
  nowMs,
  isTransitioning,
  onSelectStatusChange,
  onQuickView,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: config.id,
  })

  const Icon = config.icon

  return (
    <section
      ref={setNodeRef}
      aria-label={`${config.title} column (${apps.length} applications)`}
      className={cn(
        "flex min-h-[580px] flex-col rounded-2xl p-2.5 transition-colors duration-200 motion-reduce:transition-none",
        config.columnClass,
        isOver && "bg-secondary/70 ring-2 ring-primary ring-offset-2"
      )}
    >
      {/* Column Header */}
      <div
        className={cn(
          "mb-3 flex flex-col gap-1.5 rounded-xl p-3",
          config.headerBg
        )}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="font-display text-sm font-bold tracking-tight">
              {config.title}
            </span>
          </div>
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums",
              config.badgeClass
            )}
          >
            {apps.length}
          </span>
        </div>
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="truncate">{config.subtitle}</span>
          {totalPkr > 0 && (
            <span className="shrink-0 font-mono font-semibold tabular-nums text-foreground">
              <TabularPrice amount={totalPkr} />
            </span>
          )}
        </div>
      </div>

      {/* Cards List with SortableContext */}
      <SortableContext
        items={apps.map((a) => a.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto">
          {apps.map((app) => (
            <SortableKanbanCard
              key={app.id}
              card={app}
              slaHours={slaHours}
              nowMs={nowMs}
              isTransitioning={isTransitioning}
              onSelectStatusChange={onSelectStatusChange}
              onQuickView={onQuickView}
            />
          ))}

          {apps.length === 0 && (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/80 p-6 text-center text-xs text-muted-foreground">
              Drop inquiries here
            </div>
          )}
        </div>
      </SortableContext>
    </section>
  )
}

// ==========================================
// SORTABLE CARD ITEM WRAPPER
// ==========================================

function SortableKanbanCard({
  card,
  slaHours,
  nowMs,
  isTransitioning,
  onSelectStatusChange,
  onQuickView,
}: {
  card: KanbanApplicationItem
  slaHours: number
  nowMs: number
  isTransitioning: boolean
  onSelectStatusChange: (appId: string, targetCol: KanbanColumnId) => void
  onQuickView: (card: KanbanApplicationItem) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id })

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <KanbanCardItem
        card={card}
        slaHours={slaHours}
        nowMs={nowMs}
        dragHandleRef={setActivatorNodeRef}
        dragAttributes={attributes}
        dragListeners={listeners}
        isTransitioning={isTransitioning}
        onSelectStatusChange={onSelectStatusChange}
        onQuickView={onQuickView}
      />
    </div>
  )
}

// ==========================================
// LUXURY KANBAN CARD ITEM (WCAG SEPARATED DRAG HANDLE)
// ==========================================

function KanbanCardItem({
  card,
  slaHours,
  nowMs,
  isOverlay = false,
  dragHandleRef,
  dragAttributes,
  dragListeners,
  isTransitioning = false,
  onSelectStatusChange,
  onQuickView,
}: {
  card: KanbanApplicationItem
  slaHours: number
  nowMs: number
  isOverlay?: boolean
  dragHandleRef?: (element: HTMLElement | null) => void
  dragAttributes?: DraggableAttributes
  dragListeners?: SyntheticListenerMap
  isTransitioning?: boolean
  onSelectStatusChange?: (appId: string, targetCol: KanbanColumnId) => void
  onQuickView?: (card: KanbanApplicationItem) => void
}) {
  const latestQuote = card.quotes?.[0]
  const grandTotal =
    card.agreedTotalPkr && card.agreedTotalPkr > 0
      ? card.agreedTotalPkr
      : (latestQuote?.grandTotalPkr ?? 0)
  const paymentStatus =
    card.paymentStatus ?? latestQuote?.paymentStatus ?? "unpaid"

  const voucherReady =
    card.status === "approved" &&
    grandTotal > 0 &&
    (paymentStatus === "deposit_paid" || paymentStatus === "paid_in_full")

  const createdMs = React.useMemo(
    () => new Date(card.createdAt).getTime(),
    [card.createdAt]
  )

  const elapsedMs =
    nowMs > 0 && Number.isFinite(createdMs)
      ? Math.max(0, nowMs - createdMs)
      : 0
  const hoursElapsed = Math.floor(elapsedMs / (1000 * 60 * 60))
  const isFreshInquiry =
    card.status === "pending_quote" && grandTotal <= 0 && hoursElapsed < 2
  const isOverdue =
    card.status === "pending_quote" &&
    elapsedMs > slaHours * 60 * 60 * 1000

  const cleanPhone = formatWhatsAppPhone(
    card.customerWhatsapp || card.customerPhone
  )
  const waUrl = `https://wa.me/${cleanPhone}`
  const currentColumn = mapAppToColumn(card)

  return (
    <article
      aria-label={`Application ${card.referenceNumber} for ${card.customerName}`}
      className={cn(
        "group relative flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3 shadow-xs transition-colors hover:border-primary/50 hover:shadow-md motion-reduce:transition-none",
        isOverlay && "border-primary bg-card/95 shadow-xl",
        isOverdue &&
          "border-status-danger-border bg-status-danger-bg/35 hover:border-status-danger"
      )}
    >
      {/* Top Meta Strip: Dedicated Drag Handle + Reference + Source + SLA Indicator */}
      <div className="flex items-center justify-between gap-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            ref={dragHandleRef}
            type="button"
            aria-label={`Drag application ${card.referenceNumber}`}
            className="inline-flex size-7 min-h-7 min-w-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:cursor-grabbing active:opacity-80"
            {...(dragAttributes ?? {})}
            {...(dragListeners ?? {})}
          >
            <GripVertical className="size-3.5" aria-hidden="true" />
          </button>

          <Link
            href={`/admin/applications/${card.id}`}
            className="inline-flex min-h-7 min-w-6 items-center gap-1 truncate font-mono font-bold tracking-tight text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="truncate">{card.referenceNumber}</span>
            <ArrowUpRight
              className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {isFreshInquiry && (
            <Badge
              variant="outline"
              className="inline-flex h-4 items-center gap-0.5 border-status-warning-border bg-status-warning-bg px-1.5 py-0 text-[11px] text-status-warning"
            >
              <Sparkles className="size-2.5" aria-hidden="true" />
              <span>New</span>
            </Badge>
          )}

          {card.source === "custom_builder" ? (
            <Badge
              variant="outline"
              className="h-4 border-status-success-border bg-secondary px-1.5 py-0 text-[11px] text-primary"
            >
              Builder
            </Badge>
          ) : card.source === "group_booking" ? (
            <Badge
              variant="outline"
              className="h-4 border-status-info-border bg-status-info-bg px-1.5 py-0 text-[11px] text-status-info"
            >
              Group
            </Badge>
          ) : card.source === "group_ticket" ? (
            <Badge
              variant="outline"
              className="h-4 border-status-info-border bg-status-info-bg px-1.5 py-0 text-[11px] text-status-info"
            >
              Ticket
            </Badge>
          ) : (
            <Badge
              variant="outline"
              className="h-4 border-gold-border bg-secondary px-1.5 py-0 text-[11px] text-gold-text"
            >
              Hajj
            </Badge>
          )}

          {isOverdue && (
            <span
              title={`Inquiry has exceeded ${slaHours}h quoting SLA (${hoursElapsed}h elapsed)`}
              className="inline-flex select-none items-center gap-1 rounded-full border border-status-danger-border bg-status-danger-bg px-1.5 py-0 text-[11px] font-bold text-status-danger shadow-2xs"
            >
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-status-danger motion-reduce:animate-none" />
              <span>{hoursElapsed}h+</span>
            </span>
          )}
        </div>
      </div>

      {/* Pilgrim Header */}
      <div className="flex flex-col gap-1.5">
        <Link
          href={`/admin/applications/${card.id}`}
          dir="auto"
          className="inline-flex min-h-7 min-w-6 w-fit max-w-full items-center font-display text-sm font-bold leading-snug text-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
        >
          {card.customerName}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
          <span dir="auto" className="truncate">
            {card.customerCity || "Pakistan"}
          </span>
          <span className="text-border" aria-hidden="true">
            /
          </span>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-7 min-w-6 items-center gap-1.5 rounded-md font-mono text-[11px] text-status-success hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            title="Chat on WhatsApp"
          >
            <Phone className="size-2.5 shrink-0" aria-hidden="true" />
            <span>{card.customerPhone}</span>
          </a>
        </div>
      </div>

      {/* Pilgrim Party Breakdown & Flight City */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-secondary/40 p-1.5 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-1 font-medium text-foreground">
          <Users className="size-3 shrink-0 text-primary" aria-hidden="true" />
          <span className="tabular-nums">
            {card.adults}A,{" "}
            {(card.childrenWithoutBed ?? 0) > 0
              ? `${Math.max(0, card.children - (card.childrenWithoutBed ?? 0))}CWB, ${card.childrenWithoutBed}CNB`
              : `${card.children}C`}
            , {card.infants}I
          </span>
        </div>
        {card.departureCity && (
          <>
            <span className="text-border" aria-hidden="true">
              /
            </span>
            <div className="flex items-center gap-1 truncate">
              <Plane
                className="size-3 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span>{card.departureCity.airportCode}</span>
            </div>
          </>
        )}
        {card.groupPackage && (
          <>
            <span className="text-border" aria-hidden="true">
              /
            </span>
            <span
              className="max-w-[120px] truncate"
              title={card.groupPackage.title}
            >
              {card.groupPackage.title}
            </span>
          </>
        )}
      </div>

      {/* Keyboard-Accessible Column Status Mover (`T-086` WCAG keyboard parity) */}
      {!isOverlay && onSelectStatusChange && (
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`kanban-move-${card.id}`}
            className="text-[11px] font-semibold text-muted-foreground"
          >
            Stage
          </label>
          <NativeSelect
            id={`kanban-move-${card.id}`}
            size="sm"
            aria-label={`Move application ${card.referenceNumber} to status`}
            value={currentColumn}
            disabled={isTransitioning}
            onChange={(e) =>
              onSelectStatusChange(
                card.id,
                e.target.value as KanbanColumnId
              )
            }
            className="[&_select]:h-7 [&_select]:min-h-7 [&_select]:min-w-6 [&_select]:bg-background [&_select]:px-1.5 [&_select]:text-[11px] [&_select]:font-medium"
          >
            {KANBAN_COLUMNS.map((col) => (
              <NativeSelectOption key={col.id} value={col.id}>
                {col.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      )}

      {/* Quoted PKR Amount & Primary Action Links */}
      <div className="mt-0.5 flex items-center justify-between border-t border-border/60 pt-2 text-xs">
        <div>
          {grandTotal > 0 ? (
            <div className="flex flex-col">
              <span className="text-[11px] font-semibold text-muted-foreground">
                Quoted Total
              </span>
              <TabularPrice
                amount={grandTotal}
                className="text-sm font-bold text-primary"
              />
            </div>
          ) : (
            <Badge
              variant="outline"
              className="border-status-warning-border bg-status-warning-bg text-[11px] font-medium text-status-warning"
            >
              Rate Pending
            </Badge>
          )}
        </div>

        {/* 1-Click Action Buttons */}
        <div className="flex items-center gap-1.5">
          {!isOverlay && onQuickView && (
            <Button
              type="button"
              variant="outline"
              size="icon-xs"
              aria-label={`Quick view application ${card.referenceNumber}`}
              title="Quick dossier preview"
              onClick={() => onQuickView(card)}
              className="h-7 min-h-7 min-w-6 cursor-pointer border-border/80 text-muted-foreground hover:border-primary/50 hover:text-primary disabled:opacity-50"
            >
              <Eye className="size-3.5" aria-hidden="true" />
            </Button>
          )}

          {voucherReady && (
            <Button
              variant="outline"
              size="xs"
              className="h-7 min-h-7 min-w-6 border-status-success-border bg-status-success-bg text-status-success hover:bg-status-success-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80"
              render={
                <Link
                  href={`/admin/applications/${card.id}/voucher`}
                  target="_blank"
                  title="Print Official Umrah Luxury Voucher"
                />
              }
              nativeButton={false}
            >
              <Printer className="size-3" aria-hidden="true" />
              <span>Voucher</span>
            </Button>
          )}

          <Button
            variant="secondary"
            size="xs"
            className="h-7 min-h-7 min-w-6 border border-border/80 font-medium text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80"
            render={
              <Link
                href={`/admin/applications/${card.id}`}
                title="Open Booking Dossier"
              />
            }
            nativeButton={false}
          >
            <FileEdit className="size-3" aria-hidden="true" />
            <span>Dossier</span>
          </Button>
        </div>
      </div>
    </article>
  )
}
