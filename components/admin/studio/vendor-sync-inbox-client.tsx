"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  FileJson,
  Inbox,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldX,
  SlidersHorizontal,
  Star,
  Terminal,
  Trash2,
  Upload,
  X,
} from "lucide-react"
import {
  loadQuarantinedVendorSyncItemsPageAction,
  queryStagedVendorSyncItemsAction,
  type QuarantinedVendorSyncItemDto,
  type QuarantinedVendorSyncPageResult,
  type StagedVendorSyncItemSummary,
  type StudioPaginationMeta,
  type StudioSyncAlertDto,
  type StudioSyncControlPlaneDto,
  type VendorSyncRunSummaryDto,
  type VendorSyncSettingsDto,
} from "@/app/actions/studio-queries"
import {
  curateAndPublishStagedFlightGroupAction,
  dismissVendorSyncItemsAction,
  getFlightGroupHotelOptionsAction,
  importVendorSyncPayloadAction,
  publishStagedGroupTicketsAction,
  toggleSupplierSyncFlagsAction,
  updateSupplierMarkupAndRecalculateAction,
  updateVendorSyncSettingsAction,
} from "@/app/actions/vendor-sync"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import type {
  SeatFulfillmentMode,
  SupplierTier,
  VendorAdapter,
} from "@/db/schema/suppliers"
import {
  VENDOR_BY_ADAPTER,
  VENDOR_REGISTRY,
  findVendorRegistryEntry,
  getSupplierCommissionScope,
  supportsSupplierCommission,
  supportsSupplierTicketCommission,
} from "@/lib/domain/vendor-registry"
import type { AlRamlahVendorSyncHotelOptionV2 } from "@/lib/validations/vendor-sync"
import { cn } from "@/lib/utils"

export interface VendorSyncItemRecord {
  id: string
  supplierId: string
  itemKind: "umrah_package" | "group_ticket"
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  payloadJson: Record<string, unknown>
  totalHotelOptionsCount?: number
  status: "staged" | "published" | "dismissed"
  publishedFlightGroupId: string | null
  publishedOptionId: string | null
  publishedTicketId: string | null
  lastSyncedAt: Date | string
  supplier: {
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: VendorAdapter
    umrahMarkupMode: "fixed_pkr" | "percent"
    umrahMarkupValue: number
    ticketMarkupMode: "fixed_pkr" | "percent"
    ticketMarkupValue: number
  }
}

export interface SupplierStudioSummary {
  id: string
  name: string
  slug: string
  codePrefix: string
  vendorAdapter: VendorAdapter
  umrahMarkupMode: "fixed_pkr" | "percent"
  umrahMarkupValue: number
  ticketMarkupMode: "fixed_pkr" | "percent"
  ticketMarkupValue: number
  commissionDeductionPkr?: number
  upskyCommissionDeductionPkr?: number
  ticketUmrahCommissionDeductionPkr?: number
  ticketOtherCommissionDeductionPkr?: number
  autoUpdatePublishedOnSync: boolean
  autoPublishNewItems?: boolean
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
  supplierTier?: SupplierTier
  seatFulfillmentMode?: SeatFulfillmentMode
  requiresPortal2fa?: boolean
  holdPolicySummary?: string | null
  isActive?: boolean
  liveFlightsCount: number
  totalFlightsCount: number
  liveTicketsCount: number
  totalTicketsCount: number
  totalCombinationsCount: number
  lastSyncedAt: string | null
  updatedAt: string
}

export interface VendorSyncInboxClientProps {
  suppliers?: SupplierStudioSummary[]
  initialItems?: VendorSyncItemRecord[]
  initialStagedItems?: StagedVendorSyncItemSummary[]
  initialStagedPagination?: StudioPaginationMeta
  syncControlPlane?: StudioSyncControlPlaneDto | null
  initialQuarantinedPage?: QuarantinedVendorSyncPageResult | null
  isSuperAdmin: boolean
}

type MarkupModeValue = "fixed_pkr" | "percent"
type StagedKindFilter = "all" | "umrah_package" | "group_ticket"

interface SupplierDraftState {
  umrahMarkupMode: MarkupModeValue
  umrahMarkupValue: number
  ticketMarkupMode: MarkupModeValue
  ticketMarkupValue: number
  commissionDeductionPkr: number
  ticketUmrahCommissionDeductionPkr: number
  ticketOtherCommissionDeductionPkr: number
  overwriteCustomMarkups: boolean
}

const STAGED_QUEUE_PAGE_SIZE = 50
const QUARANTINED_PAGE_SIZE = 20

const RUN_STATUS_STYLES: Record<string, string> = {
  succeeded:
    "border-status-success-border bg-status-success-bg text-status-success",
  running: "border-status-info-border bg-status-info-bg text-status-info",
  partial:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  cooldown:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  drop_breaker:
    "border-status-danger-border bg-status-danger-bg text-status-danger",
  failed:
    "border-status-danger-border bg-status-danger-bg text-status-danger",
}

const ALERT_KIND_LABELS: Record<StudioSyncAlertDto["kind"], string> = {
  cooldown: "Cooldown",
  drop_breaker: "Drop Breaker",
  failed: "Failed Run",
  auth_expired: "Auth Expired",
  totp_required: "2FA / TOTP Required",
  waf_cooldown: "WAF Cooldown",
  discount_canary: "Discount Canary Drift",
  partial_chunk_failure: "Partial Chunk Failure",
  runner_stale: "Runner Stale",
}

const ALERT_KIND_BADGE_STYLES: Record<StudioSyncAlertDto["kind"], string> = {
  cooldown:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  drop_breaker:
    "border-status-danger-border bg-status-danger-bg text-status-danger",
  failed: "border-status-danger-border bg-status-danger-bg text-status-danger",
  auth_expired:
    "border-status-danger-border bg-status-danger-bg text-status-danger",
  totp_required:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  waf_cooldown:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  discount_canary:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  partial_chunk_failure:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  runner_stale:
    "border-status-danger-border bg-status-danger-bg text-status-danger",
}

function formatFailureKindLabel(failureKind: string): string {
  switch (failureKind) {
    case "auth_expired":
      return "Auth Expired"
    case "totp_required":
      return "2FA Required"
    case "waf_cooldown":
      return "WAF Cooldown"
    case "transient_reload":
      return "Transient Reload"
    case "rpc_timeout":
      return "RPC Timeout"
    case "partial_chunk_failure":
      return "Partial Chunk"
    case "discount_canary":
      return "Canary Drift"
    case "drop_breaker":
      return "Drop Breaker"
    default:
      return failureKind
  }
}

function formatRunStatusLabel(status: string): string {
  switch (status) {
    case "drop_breaker":
      return "Drop Breaker"
    case "succeeded":
      return "Succeeded"
    case "partial":
      return "Partial"
    case "cooldown":
      return "Cooldown"
    case "running":
      return "Running"
    case "failed":
      return "Failed"
    default:
      return status
  }
}

function formatNetPkrOrDash(val: number | null | undefined): string {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return "—"
  return `PKR ${Math.round(val).toLocaleString("en-PK")}`
}

function formatHotelDistanceChip(hotel: {
  distanceMeters: number | null
  isShuttle: boolean
  road?: string | null
}): string {
  if (hotel.isShuttle) {
    return hotel.distanceMeters !== null
      ? `Shuttle (${hotel.distanceMeters} m)`
      : "Shuttle"
  }
  if (hotel.distanceMeters !== null) {
    return `${hotel.distanceMeters.toLocaleString("en-PK")} m`
  }
  return hotel.road?.trim() || "Distance TBA"
}

function GlobalSyncControlPlaneCard({
  controlPlane,
  onSettingsUpdated,
}: {
  controlPlane: StudioSyncControlPlaneDto
  onSettingsUpdated: (next: VendorSyncSettingsDto) => void
}) {
  const router = useRouter()
  const [settings, setSettings] = React.useState<VendorSyncSettingsDto>(
    controlPlane.settings
  )
  const [prevPropSettings, setPrevPropSettings] = React.useState(
    controlPlane.settings
  )
  if (prevPropSettings !== controlPlane.settings) {
    setPrevPropSettings(controlPlane.settings)
    setSettings(controlPlane.settings)
  }

  const [globalEnabled, setGlobalEnabled] = React.useState(
    controlPlane.settings.globalEnabled
  )
  const [windowStartPkt, setWindowStartPkt] = React.useState(
    controlPlane.settings.windowStartPkt
  )
  const [windowEndPkt, setWindowEndPkt] = React.useState(
    controlPlane.settings.windowEndPkt
  )
  const [cadenceMinutes, setCadenceMinutes] = React.useState(
    String(controlPlane.settings.cadenceMinutes)
  )
  const [dropBreakerRatio, setDropBreakerRatio] = React.useState(
    String(controlPlane.settings.dropBreakerRatio)
  )
  const [dropBreakerConfirmations, setDropBreakerConfirmations] =
    React.useState(String(controlPlane.settings.dropBreakerConfirmations))
  const [isSaving, setIsSaving] = React.useState(false)
  const [isTogglingQuick, setIsTogglingQuick] = React.useState(false)

  const [prevSyncedId, setPrevSyncedId] = React.useState(
    controlPlane.settings.updatedAt
  )
  if (prevSyncedId !== controlPlane.settings.updatedAt) {
    setPrevSyncedId(controlPlane.settings.updatedAt)
    setGlobalEnabled(controlPlane.settings.globalEnabled)
    setWindowStartPkt(controlPlane.settings.windowStartPkt)
    setWindowEndPkt(controlPlane.settings.windowEndPkt)
    setCadenceMinutes(String(controlPlane.settings.cadenceMinutes))
    setDropBreakerRatio(String(controlPlane.settings.dropBreakerRatio))
    setDropBreakerConfirmations(
      String(controlPlane.settings.dropBreakerConfirmations)
    )
  }

  async function persistSettings(nextPayload: {
    globalEnabled: boolean
    windowStartPkt: string
    windowEndPkt: string
    cadenceMinutes: number
    dropBreakerRatio: number
    dropBreakerConfirmations: number
  }) {
    const res = await updateVendorSyncSettingsAction(nextPayload)
    if (!res.success) {
      toast.add({
        title: "Failed to update sync policy",
        description: res.error,
        type: "error",
      })
      return false
    }
    setSettings(res.settings)
    setGlobalEnabled(res.settings.globalEnabled)
    setWindowStartPkt(res.settings.windowStartPkt)
    setWindowEndPkt(res.settings.windowEndPkt)
    setCadenceMinutes(String(res.settings.cadenceMinutes))
    setDropBreakerRatio(String(res.settings.dropBreakerRatio))
    setDropBreakerConfirmations(String(res.settings.dropBreakerConfirmations))
    onSettingsUpdated(res.settings)
    toast.add({
      title: res.settings.globalEnabled
        ? "Global drip sync policy saved (Enabled)"
        : "Global drip sync policy saved (Paused)",
      description: `Window ${res.settings.windowStartPkt}–${res.settings.windowEndPkt} PKT · Every ${res.settings.cadenceMinutes}m`,
      type: "success",
    })
    router.refresh()
    return true
  }

  async function handleQuickToggle() {
    setIsTogglingQuick(true)
    try {
      await persistSettings({
        globalEnabled: !settings.globalEnabled,
        windowStartPkt: settings.windowStartPkt,
        windowEndPkt: settings.windowEndPkt,
        cadenceMinutes: settings.cadenceMinutes,
        dropBreakerRatio: settings.dropBreakerRatio,
        dropBreakerConfirmations: settings.dropBreakerConfirmations,
      })
    } finally {
      setIsTogglingQuick(false)
    }
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault()
    const parsedCadence = Number.parseInt(cadenceMinutes, 10)
    const parsedRatio = Number.parseFloat(dropBreakerRatio)
    const parsedConfirmations = Number.parseInt(dropBreakerConfirmations, 10)

    if (
      !Number.isFinite(parsedCadence) ||
      parsedCadence < 15 ||
      parsedCadence > 720
    ) {
      toast.add({
        title: "Invalid cadence",
        description: "Cadence minutes must be between 15 and 720.",
        type: "error",
      })
      return
    }
    if (
      !Number.isFinite(parsedRatio) ||
      parsedRatio <= 0 ||
      parsedRatio > 1
    ) {
      toast.add({
        title: "Invalid drop-breaker ratio",
        description: "Ratio must be greater than 0 and at most 1.00.",
        type: "error",
      })
      return
    }
    if (
      !Number.isFinite(parsedConfirmations) ||
      parsedConfirmations < 1 ||
      parsedConfirmations > 5
    ) {
      toast.add({
        title: "Invalid confirmations count",
        description: "Confirmations must be between 1 and 5.",
        type: "error",
      })
      return
    }

    setIsSaving(true)
    try {
      await persistSettings({
        globalEnabled,
        windowStartPkt: windowStartPkt.trim(),
        windowEndPkt: windowEndPkt.trim(),
        cadenceMinutes: parsedCadence,
        dropBreakerRatio: parsedRatio,
        dropBreakerConfirmations: parsedConfirmations,
      })
    } finally {
      setIsSaving(false)
    }
  }

  const recentRuns: VendorSyncRunSummaryDto[] = controlPlane.recentRuns

  return (
    <section
      aria-label="Global Drip Sync Control Plane"
      className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-2xs"
    >
      {/* Header Row */}
      <div className="flex flex-col gap-3 border-b border-border/80 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal
              className="size-4 text-gold-text"
              aria-hidden="true"
            />
            <h2 className="font-heading text-sm font-bold text-foreground sm:text-base">
              Global Drip Sync Control Plane
            </h2>
            <Badge
              variant="outline"
              className={cn(
                "text-[11px] font-semibold",
                settings.globalEnabled
                  ? "border-status-success-border bg-status-success-bg text-status-success"
                  : "border-status-warning-border bg-status-warning-bg text-status-warning"
              )}
            >
              {settings.globalEnabled ? "Global Sync Enabled" : "Global Sync Paused"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Controls the single-runner anti-burst drip sync schedule across all
            active non-manual suppliers. Policy changes take effect on the next
            runner config fetch.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant={settings.globalEnabled ? "outline" : "default"}
          disabled={isTogglingQuick || isSaving}
          onClick={() => void handleQuickToggle()}
          className={cn(
            "shrink-0 cursor-pointer gap-1.5 text-xs font-semibold",
            settings.globalEnabled
              ? "border-status-warning-border text-status-warning hover:bg-status-warning-bg"
              : "bg-primary text-primary-foreground hover:bg-primary/90"
          )}
        >
          {isTogglingQuick ? (
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : settings.globalEnabled ? (
            <PauseCircle className="size-3.5" aria-hidden="true" />
          ) : (
            <PlayCircle className="size-3.5 text-gold" aria-hidden="true" />
          )}
          <span>
            {settings.globalEnabled ? "Pause Global Sync" : "Resume Global Sync"}
          </span>
        </Button>
      </div>

      {/* Active Alerts Banner */}
      {controlPlane.activeAlerts.length > 0 && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle
            className="size-4 shrink-0 text-status-danger"
            aria-hidden="true"
          />
          <AlertTitle className="text-xs font-bold text-status-danger">
            {controlPlane.activeAlerts.length} Active Vendor Sync Alert
            {controlPlane.activeAlerts.length === 1 ? "" : "s"}
          </AlertTitle>
          <AlertDescription className="mt-1.5 flex flex-col gap-1.5 text-xs text-status-danger">
            {controlPlane.activeAlerts.map((alert) => (
              <div
                key={`${alert.supplierId}-${alert.kind}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <Badge
                  variant="outline"
                  className={cn(
                    "font-mono text-[10px] font-bold",
                    ALERT_KIND_BADGE_STYLES[alert.kind]
                  )}
                >
                  {ALERT_KIND_LABELS[alert.kind]}
                </Badge>
                <span className="font-semibold">{alert.supplierName}:</span>
                <span>{alert.message}</span>
                {alert.untilIso && (
                  <span className="inline-flex items-center gap-1 text-[11px]">
                    <Clock className="size-3" aria-hidden="true" />
                    <span>Until</span>
                    <span className="font-mono tabular-nums">
                      {formatPktTimestamp(alert.untilIso)}
                    </span>
                    <span>PKT</span>
                  </span>
                )}
              </div>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {/* Editable Policy Form */}
      <form
        onSubmit={(e) => void handleSavePolicy(e)}
        className="grid grid-cols-1 gap-3 rounded-lg border border-border/80 bg-secondary/40 p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <div className="flex items-center justify-between gap-2 py-1 sm:col-span-2 lg:col-span-2">
          <div className="min-w-0">
            <Label
              htmlFor="sync-global-enabled"
              className="cursor-pointer text-xs font-semibold text-foreground"
            >
              Global Enabled
            </Label>
            <p className="text-[11px] text-muted-foreground">
              Allow scheduled runner execution
            </p>
          </div>
          <Switch
            id="sync-global-enabled"
            checked={globalEnabled}
            onCheckedChange={setGlobalEnabled}
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label
            htmlFor="sync-window-start"
            className="text-xs font-semibold text-foreground"
          >
            Window Start (PKT)
          </Label>
          <Input
            id="sync-window-start"
            type="time"
            value={windowStartPkt}
            onChange={(e) => setWindowStartPkt(e.target.value)}
            className="h-9 bg-card font-mono text-xs tabular-nums"
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label
            htmlFor="sync-window-end"
            className="text-xs font-semibold text-foreground"
          >
            Window End (PKT)
          </Label>
          <Input
            id="sync-window-end"
            type="time"
            value={windowEndPkt}
            onChange={(e) => setWindowEndPkt(e.target.value)}
            className="h-9 bg-card font-mono text-xs tabular-nums"
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label
            htmlFor="sync-cadence-min"
            className="text-xs font-semibold text-foreground"
          >
            Cadence (min)
          </Label>
          <Input
            id="sync-cadence-min"
            type="number"
            min={15}
            max={720}
            value={cadenceMinutes}
            onChange={(e) => setCadenceMinutes(e.target.value)}
            className="h-9 bg-card font-mono text-xs tabular-nums"
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label
            htmlFor="sync-drop-ratio"
            className="text-xs font-semibold text-foreground"
          >
            Drop Ratio (0–1)
          </Label>
          <Input
            id="sync-drop-ratio"
            type="number"
            step="0.05"
            min="0.05"
            max="1"
            value={dropBreakerRatio}
            onChange={(e) => setDropBreakerRatio(e.target.value)}
            className="h-9 bg-card font-mono text-xs tabular-nums"
            required
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-1 lg:col-span-2">
          <Label
            htmlFor="sync-drop-confirm"
            className="text-xs font-semibold text-foreground"
          >
            Drop-Breaker Confirmations (1–5 scans)
          </Label>
          <Input
            id="sync-drop-confirm"
            type="number"
            min={1}
            max={5}
            value={dropBreakerConfirmations}
            onChange={(e) => setDropBreakerConfirmations(e.target.value)}
            className="h-9 bg-card font-mono text-xs tabular-nums"
            required
          />
        </div>

        <div className="flex items-end justify-between gap-3 sm:col-span-2 lg:col-span-4">
          <span className="text-[11px] text-muted-foreground">
            {settings.updatedAt
              ? `Last updated ${formatPktTimestamp(settings.updatedAt)} PKT`
              : "Using default runner safety bounds"}
          </span>
          <Button
            type="submit"
            size="sm"
            disabled={isSaving || isTogglingQuick}
            className="h-9 shrink-0 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
          >
            {isSaving && (
              <Loader2
                className="size-3.5 animate-spin text-gold motion-reduce:animate-none"
                aria-hidden="true"
              />
            )}
            <span>Save Sync Policy</span>
          </Button>
        </div>
      </form>

      {/* Recent Sync Runs Table */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="size-3.5 text-gold-text" aria-hidden="true" />
            <h3 className="text-xs font-bold text-foreground">
              Recent Sync Runs
            </h3>
            <Badge
              variant="secondary"
              className="font-mono text-[10px] tabular-nums"
            >
              {recentRuns.length}
            </Badge>
          </div>
          <span className="text-[11px] text-muted-foreground">
            Latest telemetry logged in PostgreSQL
          </span>
        </div>

        {recentRuns.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-background px-4 py-5 text-center text-xs text-muted-foreground">
            No vendor sync runs recorded yet.
          </div>
        ) : (
          <div
            tabIndex={0}
            className="overflow-x-auto rounded-lg border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Table className="min-w-[920px] text-xs">
              <TableHeader>
                <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                  <TableHead className="px-3 py-2">Supplier</TableHead>
                  <TableHead className="px-3 py-2">Phase</TableHead>
                  <TableHead className="px-3 py-2">Status</TableHead>
                  <TableHead className="px-3 py-2 text-right">Fetched</TableHead>
                  <TableHead className="px-3 py-2 text-right">Changed</TableHead>
                  <TableHead className="px-3 py-2 text-right">
                    Published
                  </TableHead>
                  <TableHead className="px-3 py-2 text-right">Staged</TableHead>
                  <TableHead className="px-3 py-2 text-right">
                    Quarantined
                  </TableHead>
                  <TableHead className="px-3 py-2 text-right">Closed</TableHead>
                  <TableHead className="px-3 py-2">HTTP / Cooldown</TableHead>
                  <TableHead className="px-3 py-2">Started (PKT)</TableHead>
                  <TableHead className="px-3 py-2">Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="px-3 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Badge className="bg-primary font-mono text-[10px] font-bold text-primary-foreground">
                          {run.supplierCodePrefix}
                        </Badge>
                        <span className="font-medium text-foreground">
                          {run.supplierName}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                      {run.phase}
                    </TableCell>
                    <TableCell className="px-3 py-2 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-semibold",
                            RUN_STATUS_STYLES[run.status] ??
                              "border-border bg-secondary text-muted-foreground"
                          )}
                        >
                          {formatRunStatusLabel(run.status)}
                        </Badge>
                        {run.failureKind && (
                          <Badge
                            variant="outline"
                            className="border-status-warning-border bg-status-warning-bg font-mono text-[10px] font-semibold text-status-warning"
                          >
                            {formatFailureKindLabel(run.failureKind)}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                      {run.itemsFetched.toLocaleString("en-PK")}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                      {run.itemsChanged.toLocaleString("en-PK")}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right font-mono tabular-nums text-status-success">
                      {run.itemsPublished.toLocaleString("en-PK")}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                      {run.itemsStaged.toLocaleString("en-PK")}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right font-mono tabular-nums text-status-danger">
                      {run.itemsQuarantined.toLocaleString("en-PK")}
                    </TableCell>
                    <TableCell className="px-3 py-2 text-right font-mono tabular-nums text-muted-foreground">
                      {run.itemsClosed.toLocaleString("en-PK")}
                    </TableCell>
                    <TableCell className="px-3 py-2 font-mono text-[11px] tabular-nums whitespace-nowrap text-muted-foreground">
                      {run.httpStatus ? `HTTP ${run.httpStatus}` : "—"}
                      {run.cooldownUntil
                        ? ` · cd ${formatPktTimestamp(run.cooldownUntil)}`
                        : ""}
                    </TableCell>
                    <TableCell className="px-3 py-2 font-mono text-[11px] tabular-nums whitespace-nowrap text-muted-foreground">
                      {formatPktTimestamp(run.startedAt)}
                    </TableCell>
                    <TableCell
                      className="max-w-[200px] truncate px-3 py-2 text-[11px] text-status-danger"
                      title={run.errorSummary ?? undefined}
                    >
                      {run.errorSummary || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </section>
  )
}

function StagedOptionsInspectorSheet({
  item,
  open,
  onOpenChange,
  onPublished,
}: {
  item: StagedVendorSyncItemSummary | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onPublished: (itemId: string) => void
}) {
  const [options, setOptions] = React.useState<
    AlRamlahVendorSyncHotelOptionV2[]
  >([])
  const [loading, setLoading] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [search, setSearch] = React.useState("")
  const [selectedRefs, setSelectedRefs] = React.useState<Set<string>>(
    () => new Set()
  )
  const [primaryRef, setPrimaryRef] = React.useState<string | null>(null)
  const [isPublishing, setIsPublishing] = React.useState(false)
  const [retryNonce, setRetryNonce] = React.useState(0)

  const activeKey = open && item ? item.id : ""
  const [prevActiveKey, setPrevActiveKey] = React.useState(activeKey)
  if (prevActiveKey !== activeKey) {
    setPrevActiveKey(activeKey)
    setSearch("")
    setOptions([])
    setLoadError(null)
    setSelectedRefs(new Set())
    setPrimaryRef(null)
    setLoading(Boolean(activeKey))
    setRetryNonce(0)
  }

  const handleRetryLoad = React.useCallback(() => {
    if (!activeKey) return
    setLoading(true)
    setLoadError(null)
    setRetryNonce((prev) => prev + 1)
  }, [activeKey])

  React.useEffect(() => {
    if (!activeKey) return
    let cancelled = false
    void getFlightGroupHotelOptionsAction(activeKey)
      .then((res) => {
        if (cancelled) return
        if (!res.success) {
          setOptions([])
          setLoadError(res.error)
          setLoading(false)
          return
        }
        setOptions(res.hotelOptions)
        setSelectedRefs(new Set(res.hotelOptions.map((o) => o.optionRef)))
        setPrimaryRef(res.hotelOptions[0]?.optionRef ?? null)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setOptions([])
        setLoadError(
          err instanceof Error
            ? err.message
            : "Failed to load hotel options for this flight group."
        )
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeKey, retryNonce])

  const filteredOptions = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (opt) =>
        opt.title.toLowerCase().includes(q) ||
        opt.optionRef.toLowerCase().includes(q) ||
        opt.makkahHotel.name.toLowerCase().includes(q) ||
        (opt.madinahHotel?.name ?? "").toLowerCase().includes(q)
    )
  }, [options, search])

  function toggleOption(optionRef: string, checked: boolean) {
    setSelectedRefs((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(optionRef)
      } else {
        next.delete(optionRef)
      }
      return next
    })
    if (!checked && primaryRef === optionRef) {
      setPrimaryRef(null)
    }
  }

  function handleSelectAllVisible() {
    setSelectedRefs((prev) => {
      const next = new Set(prev)
      for (const opt of filteredOptions) {
        next.add(opt.optionRef)
      }
      return next
    })
    if (!primaryRef && filteredOptions[0]) {
      setPrimaryRef(filteredOptions[0].optionRef)
    }
  }

  function handleSelectNone() {
    setSelectedRefs(new Set())
    setPrimaryRef(null)
  }

  async function handlePublishSelected() {
    if (!item || selectedRefs.size === 0) return
    setIsPublishing(true)
    try {
      const selectedArray = Array.from(selectedRefs)
      const resolvedPrimary =
        primaryRef && selectedRefs.has(primaryRef)
          ? primaryRef
          : selectedArray[0]
      const res = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [item.id],
        selectedOptionRefs: selectedArray,
        primaryOptionRef: resolvedPrimary,
        isActive: true,
        isFeatured: false,
      })
      if (!res.success) {
        toast.add({
          title: "Publish failed",
          description: res.error,
          type: "error",
        })
        return
      }
      toast.add({
        title: "Staged options published",
        description: `Published ${selectedArray.length.toLocaleString("en-PK")} hotel combination(s) for ${item.title}.`,
        type: "success",
      })
      onPublished(item.id)
      onOpenChange(false)
    } catch (err: unknown) {
      toast.add({
        title: "Publish failed",
        description:
          err instanceof Error
            ? err.message
            : "Error publishing selected options.",
        type: "error",
      })
    } finally {
      setIsPublishing(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 border-l border-gold-border bg-card p-0 sm:max-w-3xl"
      >
        <SheetHeader className="border-b border-border bg-secondary/40 px-5 py-4 pr-12">
          <div className="flex flex-wrap items-center gap-1.5">
            {item && (
              <Badge className="bg-primary font-mono text-[10px] font-bold text-primary-foreground">
                {item.supplierCodePrefix}
              </Badge>
            )}
            <SheetTitle className="font-heading text-base font-bold text-foreground">
              {item ? item.title : "Inspect Hotel Options"}
            </SheetTitle>
          </div>
          <SheetDescription className="text-xs text-muted-foreground">
            {item ? (
              <span className="flex flex-wrap items-center gap-2">
                <span>{item.supplierName}</span>
                {item.sectorSummary && (
                  <span className="font-mono">{item.sectorSummary}</span>
                )}
                {item.departureDate && (
                  <span className="font-mono tabular-nums">
                    {item.departureDate}
                    {item.returnDate ? ` → ${item.returnDate}` : ""}
                  </span>
                )}
                <span className="font-mono text-[11px]">
                  {item.vendorExternalRef}
                </span>
              </span>
            ) : (
              "Review and select hotel combinations to publish live."
            )}
          </SheetDescription>
        </SheetHeader>

        {/* Toolbar */}
        <div className="flex flex-col gap-2.5 border-b border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <InputGroup className="h-8 w-full bg-background sm:w-72">
            <InputGroupAddon align="inline-start">
              <Search
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Filter hotel options"
              placeholder="Filter Makkah, Madinah, or option ref…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="text-xs"
            />
            {search && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Clear options search"
                  onClick={() => setSearch("")}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {selectedRefs.size.toLocaleString("en-PK")}
              </span>{" "}
              /{" "}
              <span className="font-mono tabular-nums">
                {options.length.toLocaleString("en-PK")}
              </span>{" "}
              selected
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={loading || filteredOptions.length === 0}
              onClick={handleSelectAllVisible}
              className="cursor-pointer text-xs"
            >
              Select All
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={loading || selectedRefs.size === 0}
              onClick={handleSelectNone}
              className="cursor-pointer text-xs"
            >
              Clear
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-muted-foreground">
              <Loader2
                className="size-6 animate-spin text-primary motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>Loading all hotel combinations…</span>
            </div>
          ) : loadError ? (
            <Alert
              variant="destructive"
              className="border-status-danger-border bg-status-danger-bg text-status-danger"
            >
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <AlertDescription className="text-xs">
                {loadError}
              </AlertDescription>
              {item && (
                <AlertAction>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={handleRetryLoad}
                    className="cursor-pointer text-xs"
                  >
                    Retry
                  </Button>
                </AlertAction>
              )}
            </Alert>
          ) : filteredOptions.length === 0 ? (
            <Empty className="border border-dashed border-border bg-background p-8">
              <EmptyHeader>
                <EmptyTitle className="text-sm font-semibold">
                  No matching hotel combinations
                </EmptyTitle>
                <EmptyDescription className="text-xs">
                  Clear the search filter to view all{" "}
                  {options.length.toLocaleString("en-PK")} option(s).
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-background">
              <Table className="min-w-[760px] text-xs">
                <TableHeader>
                  <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                    <TableHead className="w-10 px-2.5 py-2" />
                    <TableHead className="px-2.5 py-2">
                      Makkah &amp; Madinah Hotels
                    </TableHead>
                    <TableHead className="px-2.5 py-2 text-right">
                      Nights
                    </TableHead>
                    <TableHead className="px-2.5 py-2 text-right">
                      Sharing
                    </TableHead>
                    <TableHead className="px-2.5 py-2 text-right">
                      Quint
                    </TableHead>
                    <TableHead className="px-2.5 py-2 text-right">
                      Quad
                    </TableHead>
                    <TableHead className="px-2.5 py-2 text-right">
                      Triple
                    </TableHead>
                    <TableHead className="px-2.5 py-2 text-right">
                      Double
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredOptions.map((opt) => {
                    const checked = selectedRefs.has(opt.optionRef)
                    const isPrimary = primaryRef === opt.optionRef && checked
                    return (
                      <TableRow
                        key={opt.optionRef}
                        className={cn(checked ? "bg-card" : "bg-secondary/20")}
                      >
                        <TableCell className="px-2.5 py-2.5 align-top">
                          <Checkbox
                            aria-label={`Select option ${opt.title}`}
                            checked={checked}
                            onCheckedChange={(c) =>
                              toggleOption(opt.optionRef, Boolean(c))
                            }
                          />
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 align-top">
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-foreground">
                                {opt.makkahHotel.name}
                              </span>
                              {opt.makkahHotel.stars !== null &&
                                opt.makkahHotel.stars > 0 && (
                                  <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-gold-text tabular-nums">
                                    <Star
                                      className="size-2.5 fill-gold text-gold"
                                      aria-hidden="true"
                                    />
                                    {opt.makkahHotel.stars}
                                  </span>
                                )}
                              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                                {formatHotelDistanceChip(opt.makkahHotel)}
                              </span>
                              {opt.makkahHotel.orSimilar && (
                                <Badge
                                  variant="outline"
                                  className="h-4 px-1 text-[9px] font-semibold text-muted-foreground"
                                >
                                  or similar
                                </Badge>
                              )}
                            </div>

                            {opt.madinahHotel && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="font-medium text-foreground">
                                  {opt.madinahHotel.name}
                                </span>
                                {opt.madinahHotel.stars !== null &&
                                  opt.madinahHotel.stars > 0 && (
                                    <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-gold-text tabular-nums">
                                      <Star
                                        className="size-2.5 fill-gold text-gold"
                                        aria-hidden="true"
                                      />
                                      {opt.madinahHotel.stars}
                                    </span>
                                  )}
                                <span className="font-mono text-[10px] tabular-nums">
                                  {formatHotelDistanceChip(opt.madinahHotel)}
                                </span>
                                {opt.madinahHotel.orSimilar && (
                                  <Badge
                                    variant="outline"
                                    className="h-4 px-1 text-[9px] font-semibold text-muted-foreground"
                                  >
                                    or similar
                                  </Badge>
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {opt.optionRef}
                              </span>
                              {isPrimary ? (
                                <Badge
                                  variant="outline"
                                  className="h-4 border-gold-border bg-accent/40 px-1.5 text-[9px] font-bold text-gold-text"
                                >
                                  Primary
                                </Badge>
                              ) : (
                                checked && (
                                  <button
                                    type="button"
                                    onClick={() => setPrimaryRef(opt.optionRef)}
                                    className="cursor-pointer text-[10px] font-semibold text-primary hover:underline"
                                  >
                                    Set as primary
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 text-right align-top text-[11px] whitespace-nowrap text-muted-foreground">
                          <span className="font-mono tabular-nums">
                            {opt.makkahNights}
                          </span>
                          M /{" "}
                          <span className="font-mono tabular-nums">
                            {opt.madinahNights}
                          </span>
                          Md
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 text-right align-top font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums text-primary">
                          {formatNetPkrOrDash(opt.trueNetPkr.sharing)}
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 text-right align-top font-mono text-[11px] whitespace-nowrap tabular-nums text-foreground">
                          {formatNetPkrOrDash(opt.trueNetPkr.quint)}
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 text-right align-top font-mono text-[11px] whitespace-nowrap tabular-nums text-foreground">
                          {formatNetPkrOrDash(opt.trueNetPkr.quad)}
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 text-right align-top font-mono text-[11px] whitespace-nowrap tabular-nums text-foreground">
                          {formatNetPkrOrDash(opt.trueNetPkr.triple)}
                        </TableCell>
                        <TableCell className="px-2.5 py-2.5 text-right align-top font-mono text-[11px] whitespace-nowrap tabular-nums text-foreground">
                          {formatNetPkrOrDash(opt.trueNetPkr.double)}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        <SheetFooter className="flex-row items-center justify-between gap-3 border-t border-border bg-secondary/40 px-5 py-3">
          <span className="text-xs text-muted-foreground">
            Net wholesale PKR shown; supplier markup applies automatically on
            publish.
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPublishing}
              onClick={() => onOpenChange(false)}
              className="cursor-pointer text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={
                loading || isPublishing || !item || selectedRefs.size === 0
              }
              onClick={() => void handlePublishSelected()}
              className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              {isPublishing ? (
                <Loader2
                  className="size-3.5 animate-spin text-gold motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Upload className="size-3.5 text-gold" aria-hidden="true" />
              )}
              <span>
                Publish Selected (
                <span className="font-mono tabular-nums">
                  {selectedRefs.size.toLocaleString("en-PK")}
                </span>
                )
              </span>
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

function QuarantinedItemsPanel({
  suppliers,
  pageData,
  loading,
  supplierFilter,
  kindFilter,
  onFilterChange,
  onPageChange,
  onRefresh,
}: {
  suppliers: SupplierStudioSummary[]
  pageData: QuarantinedVendorSyncPageResult
  loading: boolean
  supplierFilter: string
  kindFilter: StagedKindFilter
  onFilterChange: (next: {
    supplierId: string
    itemKind: StagedKindFilter
  }) => void
  onPageChange: (nextPage: number) => void
  onRefresh: () => void
}) {
  const items: QuarantinedVendorSyncItemDto[] = pageData.items
  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter quarantined items by kind"
            className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-border bg-secondary/70 p-1"
          >
            {STAGED_KIND_PILLS.map((pill) => {
              const active = kindFilter === pill.value
              return (
                <Button
                  key={pill.value}
                  type="button"
                  size="xs"
                  variant={active ? "default" : "ghost"}
                  aria-pressed={active}
                  disabled={loading}
                  onClick={() =>
                    onFilterChange({
                      supplierId: supplierFilter,
                      itemKind: pill.value,
                    })
                  }
                  className={cn(
                    "h-7 cursor-pointer px-2.5 text-xs font-semibold",
                    active
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-foreground hover:bg-background/80"
                  )}
                >
                  {pill.label}
                </Button>
              )
            })}
          </div>

          {suppliers.length > 0 && (
            <NativeSelect
              aria-label="Filter quarantined items by supplier"
              value={supplierFilter}
              disabled={loading}
              onChange={(e) =>
                onFilterChange({
                  supplierId: e.target.value,
                  itemKind: kindFilter,
                })
              }
              className="w-48 [&_select]:h-9 [&_select]:cursor-pointer [&_select]:bg-background [&_select]:text-xs [&_select]:font-medium"
            >
              <NativeSelectOption value="all">All Suppliers</NativeSelectOption>
              {suppliers.map((sup) => (
                <NativeSelectOption key={sup.id} value={sup.id}>
                  {sup.name} ({sup.codePrefix})
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </div>

        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={loading}
          onClick={onRefresh}
          className="h-8 cursor-pointer gap-1.5 text-xs"
        >
          <RefreshCw
            className={cn(
              "size-3.5 motion-reduce:animate-none",
              loading && "animate-spin"
            )}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </Button>
      </div>

      {items.length === 0 ? (
        <Empty className="border border-dashed border-border bg-background p-8">
          <EmptyHeader>
            <EmptyMedia
              variant="icon"
              className="size-10 rounded-lg bg-secondary text-muted-foreground"
            >
              <ShieldX className="size-5" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="text-sm font-semibold text-foreground">
              No quarantined vendor items
            </EmptyTitle>
            <EmptyDescription className="text-xs">
              Rows rejected for expired dates, inverted returns, QA placeholder
              hotels, or schema errors appear here with exact reasons.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          <div
            tabIndex={0}
            className="overflow-x-auto rounded-lg border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Table className="min-w-[820px] text-xs">
              <TableHeader>
                <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                  <TableHead className="px-3 py-2.5">Supplier</TableHead>
                  <TableHead className="px-3 py-2.5">Kind</TableHead>
                  <TableHead className="px-3 py-2.5">External Ref</TableHead>
                  <TableHead className="px-3 py-2.5">Title</TableHead>
                  <TableHead className="px-3 py-2.5">
                    Quarantine Reason
                  </TableHead>
                  <TableHead className="px-3 py-2.5">Last Synced</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="px-3 py-2.5 align-top whitespace-nowrap">
                      <div className="flex flex-col gap-0.5">
                        <Badge className="w-fit bg-primary font-mono text-[10px] font-bold text-primary-foreground">
                          {row.supplierCodePrefix}
                        </Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {row.supplierName}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 align-top whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className="border-border bg-secondary/50 text-[10px] font-semibold text-foreground"
                      >
                        {row.itemKind === "umrah_package"
                          ? "Umrah Package"
                          : "Group Ticket"}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-[220px] whitespace-normal break-words px-3 py-2.5 align-top font-mono text-[11px] text-muted-foreground">
                      {row.vendorExternalRef}
                    </TableCell>
                    <TableCell className="max-w-[260px] whitespace-normal break-words px-3 py-2.5 align-top font-semibold text-foreground">
                      {row.title}
                    </TableCell>
                    <TableCell className="max-w-[340px] whitespace-normal break-words px-3 py-2.5 align-top">
                      <div className="max-w-[340px] whitespace-normal break-words rounded-md border border-status-danger-border bg-status-danger-bg px-2 py-1 text-[11px] font-medium text-status-danger">
                        {row.quarantineReason}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 align-top font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatPktTimestamp(row.lastSyncedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Page{" "}
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {pageData.page}
              </span>{" "}
              of{" "}
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {pageData.totalPages}
              </span>{" "}
              ·{" "}
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {pageData.totalCount.toLocaleString("en-PK")}
              </span>{" "}
              quarantined item(s)
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={pageData.page <= 1 || loading}
                onClick={() => onPageChange(Math.max(1, pageData.page - 1))}
                className="cursor-pointer gap-1 text-xs"
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
                <span>Prev</span>
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={pageData.page >= pageData.totalPages || loading}
                onClick={() =>
                  onPageChange(
                    Math.min(pageData.totalPages, pageData.page + 1)
                  )
                }
                className="cursor-pointer gap-1 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const ADAPTER_BADGE_LABELS: Record<
  SupplierStudioSummary["vendorAdapter"],
  string
> = {
  saer_mcp: VENDOR_BY_ADAPTER.saer_mcp.shortLabel,
  upsky_mcp: VENDOR_BY_ADAPTER.upsky_mcp.shortLabel,
  tfc_mcp: VENDOR_BY_ADAPTER.tfc_mcp.shortLabel,
  jinnah_mcp: VENDOR_BY_ADAPTER.jinnah_mcp.shortLabel,
  rahimia_mcp: VENDOR_BY_ADAPTER.rahimia_mcp.shortLabel,
  skypass_mcp: VENDOR_BY_ADAPTER.skypass_mcp.shortLabel,
  kpt_mcp: VENDOR_BY_ADAPTER.kpt_mcp.shortLabel,
  travelnetwork_mcp: VENDOR_BY_ADAPTER.travelnetwork_mcp.shortLabel,
  travelsnetwork_gds: "TravelsNetwork GDS",
  alhaider_mcp: "Al-Haider MCP",
  alsaboor_mcp: "Al-Saboor MCP",
  mct_mcp: "MCT Travels MCP",
  amaarshoaib_mcp: "Amaar Shoaib MCP",
  manual: "Manual Feed",
}

const STAGED_KIND_PILLS: Array<{ value: StagedKindFilter; label: string }> = [
  { value: "all", label: "All Types" },
  { value: "umrah_package", label: "Umrah Packages" },
  { value: "group_ticket", label: "Group Tickets" },
]

function formatPktTimestamp(raw: string | null | undefined): string {
  if (!raw) return "Never synced"
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return "Recently synced"
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

function formatUpstreamSourceBadge(
  upstreamSource: string | null | undefined,
  vendorAdapter: SupplierStudioSummary["vendorAdapter"]
): string | null {
  const clean = (upstreamSource ?? "").trim()
  if (!clean) return null
  if (
    (/upsky|portal_6a47f347/i.test(clean) && vendorAdapter !== "upsky_mcp")
  ) {
    return "Resold via UpSky"
  }
  if (/saer/i.test(clean) && vendorAdapter !== "saer_mcp") {
    return "Resold via SAER.PK"
  }
  if (/tfc/i.test(clean) && vendorAdapter !== "tfc_mcp") {
    return "Resold via TFC"
  }
  if (/jinnah/i.test(clean) && vendorAdapter !== "jinnah_mcp") {
    return "Resold via Jinnah"
  }
  if (/^ecrm$|rahimia/i.test(clean) && vendorAdapter !== "rahimia_mcp") {
    return "Resold via Rahimia (eCRM)"
  }
  if (
    /skypass|portal_6a47f3cf/i.test(clean) &&
    vendorAdapter !== "skypass_mcp"
  ) {
    return "Resold via SkyPass"
  }
  if (/^kpt$|kpttravels/i.test(clean) && vendorAdapter !== "kpt_mcp") {
    return "Resold via KPT Travels"
  }
  if (
    /travel[-_\s]?network|portal_6a64a79de34569f29b78f454/i.test(clean) &&
    vendorAdapter !== "travelnetwork_mcp"
  ) {
    return "Resold via Travel Network"
  }
  return `Source: ${clean}`
}

function adaptLegacyItemsToStagedSummaries(
  items: VendorSyncItemRecord[]
): StagedVendorSyncItemSummary[] {
  return items
    .filter((item) => item.status === "staged")
    .map((item) => {
      const payload = item.payloadJson ?? {}
      const isTicket = item.itemKind === "group_ticket"
      const outboundObj =
        payload.outboundFlight && typeof payload.outboundFlight === "object"
          ? (payload.outboundFlight as Record<string, unknown>)
          : null
      const returnObj =
        payload.returnFlight && typeof payload.returnFlight === "object"
          ? (payload.returnFlight as Record<string, unknown>)
          : null
      const makkahObj =
        payload.makkahHotel && typeof payload.makkahHotel === "object"
          ? (payload.makkahHotel as Record<string, unknown>)
          : null
      const madinahObj =
        payload.madinahHotel && typeof payload.madinahHotel === "object"
          ? (payload.madinahHotel as Record<string, unknown>)
          : null
      const netObj =
        payload.trueNetPkr && typeof payload.trueNetPkr === "object"
          ? (payload.trueNetPkr as Record<string, unknown>)
          : null

      let leadNetPkr: number | null = null
      if (netObj) {
        const keys = isTicket
          ? ["adult"]
          : ["sharing", "quint", "quad", "triple", "double"]
        for (const k of keys) {
          const val = netObj[k]
          if (typeof val === "number" && Number.isFinite(val) && val > 0) {
            const rounded = Math.round(val)
            if (leadNetPkr === null || rounded < leadNetPkr) {
              leadNetPkr = rounded
            }
          }
        }
      }

      const rawOptions = Array.isArray(payload.hotelOptions)
        ? payload.hotelOptions.length
        : Array.isArray(payload.compactOptions)
          ? payload.compactOptions.length
          : 1
      const optionCount = isTicket
        ? 1
        : Math.max(1, item.totalHotelOptionsCount ?? rawOptions)

      return {
        id: item.id,
        supplierId: item.supplierId,
        supplierName: item.supplier.name,
        supplierCodePrefix: item.supplier.codePrefix,
        vendorAdapter: item.supplier.vendorAdapter,
        itemKind: item.itemKind,
        vendorExternalRef: item.vendorExternalRef,
        flightGroupKey: item.flightGroupKey,
        upstreamSource: item.upstreamSource,
        title:
          typeof payload.title === "string" && payload.title.trim()
            ? payload.title.trim()
            : typeof payload.sector === "string" && payload.sector.trim()
              ? payload.sector.trim()
              : item.vendorExternalRef,
        packageMode:
          payload.packageMode === "land_only" ||
          payload.packageMode === "with_flight"
            ? payload.packageMode
            : null,
        gatewayCode: isTicket
          ? typeof payload.originCode === "string"
            ? payload.originCode.toUpperCase()
            : null
          : typeof payload.gatewayCode === "string"
            ? payload.gatewayCode.toUpperCase()
            : null,
        sectorSummary: isTicket
          ? typeof payload.sector === "string"
            ? payload.sector
            : null
          : typeof payload.sectorSummary === "string"
            ? payload.sectorSummary
            : null,
        airlineName:
          typeof payload.airlineName === "string" ? payload.airlineName : null,
        airlineIataCode:
          typeof payload.airlineIataCode === "string"
            ? payload.airlineIataCode
            : null,
        outboundFlightNumber: isTicket
          ? typeof payload.outboundFlightNumber === "string"
            ? payload.outboundFlightNumber
            : null
          : outboundObj && typeof outboundObj.flightNumber === "string"
            ? outboundObj.flightNumber
            : null,
        returnFlightNumber: isTicket
          ? typeof payload.returnFlightNumber === "string"
            ? payload.returnFlightNumber
            : null
          : returnObj && typeof returnObj.flightNumber === "string"
            ? returnObj.flightNumber
            : null,
        departureDate: isTicket
          ? typeof payload.outboundDate === "string"
            ? payload.outboundDate
            : null
          : outboundObj && typeof outboundObj.departureDate === "string"
            ? outboundObj.departureDate
            : null,
        returnDate: isTicket
          ? typeof payload.returnDate === "string"
            ? payload.returnDate
            : null
          : returnObj && typeof returnObj.departureDate === "string"
            ? returnObj.departureDate
            : null,
        seatsAvailable:
          typeof payload.seatsAvailable === "number"
            ? payload.seatsAvailable
            : null,
        optionCount,
        leadNetPkr,
        makkahHotelName:
          !isTicket && makkahObj && typeof makkahObj.name === "string"
            ? makkahObj.name
            : null,
        madinahHotelName:
          !isTicket && madinahObj && typeof madinahObj.name === "string"
            ? madinahObj.name
            : null,
        lastSyncedAt:
          item.lastSyncedAt instanceof Date
            ? item.lastSyncedAt.toISOString()
            : String(item.lastSyncedAt),
      }
    })
}

function SupplierMarkupCard({
  supplier,
  busyId,
  onSave,
  onFlagToggled,
}: {
  supplier: SupplierStudioSummary
  busyId: string | null
  onSave: (supplier: SupplierStudioSummary, draft: SupplierDraftState) => void
  onFlagToggled: (
    supplierId: string,
    patch: {
      isActive: boolean
      autoUpdatePublishedOnSync: boolean
      autoPublishNewItems: boolean
      autoPublishPackages: boolean
      autoPublishTickets: boolean
    }
  ) => void
}) {
  const [umrahMarkupMode, setUmrahMarkupMode] = React.useState<MarkupModeValue>(
    supplier.umrahMarkupMode
  )
  const [umrahMarkupValue, setUmrahMarkupValue] = React.useState<number>(
    supplier.umrahMarkupValue
  )
  const [ticketMarkupMode, setTicketMarkupMode] =
    React.useState<MarkupModeValue>(supplier.ticketMarkupMode)
  const [ticketMarkupValue, setTicketMarkupValue] = React.useState<number>(
    supplier.ticketMarkupValue
  )
  const resolvedInitialCommission =
    supplier.commissionDeductionPkr ??
    supplier.upskyCommissionDeductionPkr ??
    0
  const resolvedInitialTicketUmrahCommission =
    supplier.ticketUmrahCommissionDeductionPkr ?? 0
  const resolvedInitialTicketOtherCommission =
    supplier.ticketOtherCommissionDeductionPkr ?? 0
  const [commissionDeductionPkr, setCommissionDeductionPkr] =
    React.useState<number>(resolvedInitialCommission)
  const [
    ticketUmrahCommissionDeductionPkr,
    setTicketUmrahCommissionDeductionPkr,
  ] = React.useState<number>(resolvedInitialTicketUmrahCommission)
  const [
    ticketOtherCommissionDeductionPkr,
    setTicketOtherCommissionDeductionPkr,
  ] = React.useState<number>(resolvedInitialTicketOtherCommission)
  const [overwriteCustomMarkups, setOverwriteCustomMarkups] =
    React.useState(false)
  const [isActive, setIsActive] = React.useState(supplier.isActive !== false)
  const [autoUpdatePublishedOnSync, setAutoUpdatePublishedOnSync] =
    React.useState(supplier.autoUpdatePublishedOnSync !== false)
  const initialAutoPublishPackages =
    typeof supplier.autoPublishPackages === "boolean"
      ? supplier.autoPublishPackages
      : supplier.autoPublishNewItems !== false
  const initialAutoPublishTickets =
    typeof supplier.autoPublishTickets === "boolean"
      ? supplier.autoPublishTickets
      : supplier.autoPublishNewItems !== false
  const [autoPublishPackages, setAutoPublishPackages] = React.useState(
    initialAutoPublishPackages
  )
  const [autoPublishTickets, setAutoPublishTickets] = React.useState(
    initialAutoPublishTickets
  )
  const [busyFlag, setBusyFlag] = React.useState<
    | null
    | "isActive"
    | "autoUpdatePublishedOnSync"
    | "autoPublishPackages"
    | "autoPublishTickets"
  >(null)

  const [prevSupplier, setPrevSupplier] = React.useState(supplier)
  if (prevSupplier !== supplier) {
    setPrevSupplier(supplier)
    setUmrahMarkupMode(supplier.umrahMarkupMode)
    setUmrahMarkupValue(supplier.umrahMarkupValue)
    setTicketMarkupMode(supplier.ticketMarkupMode)
    setTicketMarkupValue(supplier.ticketMarkupValue)
    setCommissionDeductionPkr(resolvedInitialCommission)
    setTicketUmrahCommissionDeductionPkr(resolvedInitialTicketUmrahCommission)
    setTicketOtherCommissionDeductionPkr(resolvedInitialTicketOtherCommission)
    setIsActive(supplier.isActive !== false)
    setAutoUpdatePublishedOnSync(supplier.autoUpdatePublishedOnSync !== false)
    setAutoPublishPackages(initialAutoPublishPackages)
    setAutoPublishTickets(initialAutoPublishTickets)
  }

  async function handleToggleFlag(
    flag:
      | "isActive"
      | "autoUpdatePublishedOnSync"
      | "autoPublishPackages"
      | "autoPublishTickets",
    nextValue: boolean
  ) {
    const prevActive = isActive
    const prevAutoUpdate = autoUpdatePublishedOnSync
    const prevAutoPubPkg = autoPublishPackages
    const prevAutoPubTkt = autoPublishTickets

    if (flag === "isActive") setIsActive(nextValue)
    if (flag === "autoUpdatePublishedOnSync")
      setAutoUpdatePublishedOnSync(nextValue)
    if (flag === "autoPublishPackages") setAutoPublishPackages(nextValue)
    if (flag === "autoPublishTickets") setAutoPublishTickets(nextValue)

    setBusyFlag(flag)
    try {
      const res = await toggleSupplierSyncFlagsAction({
        supplierId: supplier.id,
        ...(flag === "isActive" ? { isActive: nextValue } : {}),
        ...(flag === "autoUpdatePublishedOnSync"
          ? { autoUpdatePublishedOnSync: nextValue }
          : {}),
        ...(flag === "autoPublishPackages"
          ? { autoPublishPackages: nextValue }
          : {}),
        ...(flag === "autoPublishTickets"
          ? { autoPublishTickets: nextValue }
          : {}),
      })
      if (!res.success) {
        setIsActive(prevActive)
        setAutoUpdatePublishedOnSync(prevAutoUpdate)
        setAutoPublishPackages(prevAutoPubPkg)
        setAutoPublishTickets(prevAutoPubTkt)
        toast.add({
          title: "Flag update failed",
          description: res.error,
          type: "error",
        })
        return
      }
      const returnedSupplier = res.supplier as {
        id: string
        isActive: boolean
        autoUpdatePublishedOnSync: boolean
        autoPublishNewItems: boolean
        autoPublishPackages?: boolean
        autoPublishTickets?: boolean
      }
      const nextPkg =
        typeof returnedSupplier.autoPublishPackages === "boolean"
          ? returnedSupplier.autoPublishPackages
          : flag === "autoPublishPackages"
            ? nextValue
            : prevAutoPubPkg
      const nextTkt =
        typeof returnedSupplier.autoPublishTickets === "boolean"
          ? returnedSupplier.autoPublishTickets
          : flag === "autoPublishTickets"
            ? nextValue
            : prevAutoPubTkt
      setIsActive(returnedSupplier.isActive)
      setAutoUpdatePublishedOnSync(returnedSupplier.autoUpdatePublishedOnSync)
      setAutoPublishPackages(nextPkg)
      setAutoPublishTickets(nextTkt)
      onFlagToggled(supplier.id, {
        isActive: returnedSupplier.isActive,
        autoUpdatePublishedOnSync: returnedSupplier.autoUpdatePublishedOnSync,
        autoPublishNewItems: returnedSupplier.autoPublishNewItems,
        autoPublishPackages: nextPkg,
        autoPublishTickets: nextTkt,
      })
      toast.add({
        title: `${supplier.name} updated`,
        description:
          flag === "isActive"
            ? returnedSupplier.isActive
              ? "Supplier resumed for scheduled sync."
              : "Supplier paused from scheduled sync."
            : flag === "autoUpdatePublishedOnSync"
              ? returnedSupplier.autoUpdatePublishedOnSync
                ? "Existing published packages/tickets will auto-update on sync."
                : "Existing published packages/tickets will NOT auto-update on sync."
              : flag === "autoPublishPackages"
                ? nextPkg
                  ? "New Umrah packages will auto-publish live."
                  : "New Umrah packages will land in the Staged Review Queue."
                : nextTkt
                  ? "New group tickets will auto-publish live."
                  : "New group tickets will land in the Staged Review Queue.",
        type: "success",
      })
    } catch (err: unknown) {
      setIsActive(prevActive)
      setAutoUpdatePublishedOnSync(prevAutoUpdate)
      setAutoPublishPackages(prevAutoPubPkg)
      setAutoPublishTickets(prevAutoPubTkt)
      toast.add({
        title: "Flag update failed",
        description:
          err instanceof Error
            ? err.message
            : "Failed to toggle supplier sync flag.",
        type: "error",
      })
    } finally {
      setBusyFlag(null)
    }
  }

  const supportsCommissionDeduction = supportsSupplierCommission(
    supplier.vendorAdapter
  )
  const commissionScope = getSupplierCommissionScope(supplier.vendorAdapter)
  const supportsTicketCommission = supportsSupplierTicketCommission(
    supplier.vendorAdapter
  )
  const registryEntry =
    supplier.vendorAdapter !== "manual"
      ? (findVendorRegistryEntry(supplier.vendorAdapter) ?? undefined)
      : undefined
  const supplierTier = supplier.supplierTier ?? registryEntry?.supplierTier
  const seatFulfillmentMode =
    supplier.seatFulfillmentMode ?? registryEntry?.seatFulfillmentMode
  const requiresPortal2fa =
    supplier.requiresPortal2fa ?? registryEntry?.requiresPortal2fa ?? false
  const holdPolicySummary =
    supplier.holdPolicySummary !== undefined
      ? supplier.holdPolicySummary
      : (registryEntry?.holdPolicySummary ?? null)
  const isSplitPublish = autoPublishPackages !== autoPublishTickets
  const tierLabel =
    supplierTier === "direct"
      ? "Direct"
      : supplierTier === "consolidator"
        ? "Consolidator"
        : supplierTier === "reseller"
          ? "Reseller"
          : null
  const tierBadgeClass =
    supplierTier === "direct"
      ? "border-status-success-border bg-status-success-bg text-status-success"
      : supplierTier === "consolidator"
        ? "border-status-info-border bg-status-info-bg text-status-info"
        : "border-border bg-secondary text-muted-foreground"
  const fulfillmentLabel =
    seatFulfillmentMode === "prepaid_unheld"
      ? "Prepaid / Unheld"
      : seatFulfillmentMode === "on_request"
        ? "On-Request"
        : null
  const fulfillmentBadgeClass =
    seatFulfillmentMode === "prepaid_unheld"
      ? "border-status-warning-border bg-status-warning-bg text-status-warning"
      : "border-status-info-border bg-status-info-bg text-status-info"
  const commissionAdapterLabel =
    supplier.vendorAdapter === "manual"
      ? supplier.name
      : (findVendorRegistryEntry(supplier.vendorAdapter)?.shortLabel.replace(
          /\s+MCP$/i,
          ""
        ) ?? supplier.name)
  const isBusy = busyId === `save-${supplier.id}`

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    onSave(supplier, {
      umrahMarkupMode,
      umrahMarkupValue,
      ticketMarkupMode,
      ticketMarkupValue,
      commissionDeductionPkr,
      ticketUmrahCommissionDeductionPkr,
      ticketOtherCommissionDeductionPkr,
      overwriteCustomMarkups,
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        "flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 shadow-2xs",
        isActive
          ? "border-border"
          : "border-dashed border-status-warning-border"
      )}
    >
      <div className="flex flex-col gap-4">
        {/* Card Header */}
        <div className="flex flex-col gap-2 border-b border-border/80 pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge className="bg-primary font-mono text-[11px] font-bold text-primary-foreground">
                  {supplier.codePrefix}
                </Badge>
                <Badge
                  variant="outline"
                  className="border-gold-border bg-accent/40 text-[11px] font-medium text-gold-text"
                >
                  {ADAPTER_BADGE_LABELS[supplier.vendorAdapter]}
                </Badge>
              </div>
              <h3 className="mt-2 truncate font-sans text-base font-bold text-foreground">
                {supplier.name}
              </h3>
            </div>

            <Badge
              variant="outline"
              className={cn(
                "shrink-0 text-[11px] font-semibold",
                isActive
                  ? "border-status-success-border bg-status-success-bg text-status-success"
                  : "border-status-warning-border bg-status-warning-bg text-status-warning"
              )}
            >
              {isActive ? "Active" : "Paused"}
            </Badge>
          </div>

          {(tierLabel ||
            fulfillmentLabel ||
            requiresPortal2fa ||
            isSplitPublish ||
            (!autoPublishPackages && !autoPublishTickets)) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {tierLabel && (
                <Badge
                  variant="outline"
                  className={cn("h-5 px-1.5 text-[10px] font-semibold", tierBadgeClass)}
                >
                  {tierLabel}
                </Badge>
              )}
              {fulfillmentLabel && (
                <Badge
                  variant="outline"
                  title={holdPolicySummary ?? undefined}
                  className={cn(
                    "h-5 px-1.5 text-[10px] font-semibold",
                    fulfillmentBadgeClass
                  )}
                >
                  {fulfillmentLabel}
                </Badge>
              )}
              {requiresPortal2fa && (
                <Badge
                  variant="outline"
                  title={
                    holdPolicySummary ??
                    "Portal requires 2FA verification before issuing seats."
                  }
                  className="h-5 gap-1 border-status-warning-border bg-status-warning-bg px-1.5 text-[10px] font-semibold text-status-warning"
                >
                  <ShieldAlert className="size-2.5" aria-hidden="true" />
                  <span>2FA</span>
                </Badge>
              )}
              {isSplitPublish ? (
                <Badge
                  variant="outline"
                  className="h-5 border-gold-border bg-accent/40 px-1.5 text-[10px] font-semibold text-gold-text"
                >
                  {`Packages: ${autoPublishPackages ? "Live" : "Staged"} · Tickets: ${autoPublishTickets ? "Live" : "Staged"}`}
                </Badge>
              ) : !autoPublishPackages && !autoPublishTickets ? (
                <Badge
                  variant="outline"
                  className="h-5 border-status-warning-border bg-status-warning-bg px-1.5 text-[10px] font-semibold text-status-warning"
                >
                  Packages &amp; Tickets: Staged
                </Badge>
              ) : null}
            </div>
          )}

          {holdPolicySummary && (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {holdPolicySummary}
            </p>
          )}
        </div>

        {/* Sync Automation Flags (ADM-08) */}
        <div className="flex flex-col gap-2 rounded-lg border border-border/80 bg-secondary/40 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <Label
                htmlFor={`sup-active-${supplier.id}`}
                className="cursor-pointer text-[11px] font-semibold text-foreground"
              >
                Supplier Active
              </Label>
              <span className="block text-[10px] text-muted-foreground">
                {isActive
                  ? "Included in scheduled drip sync"
                  : "Paused — skipped during sync"}
              </span>
            </div>
            <Switch
              id={`sup-active-${supplier.id}`}
              size="sm"
              checked={isActive}
              disabled={busyFlag !== null}
              onCheckedChange={(checked) =>
                void handleToggleFlag("isActive", Boolean(checked))
              }
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            <div className="min-w-0">
              <Label
                htmlFor={`sup-autoupdate-${supplier.id}`}
                className="cursor-pointer text-[11px] font-semibold text-foreground"
              >
                Auto-Update Published
              </Label>
              <span className="block text-[10px] text-muted-foreground">
                Refresh live prices &amp; seats on sync
              </span>
            </div>
            <Switch
              id={`sup-autoupdate-${supplier.id}`}
              size="sm"
              checked={autoUpdatePublishedOnSync}
              disabled={busyFlag !== null}
              onCheckedChange={(checked) =>
                void handleToggleFlag(
                  "autoUpdatePublishedOnSync",
                  Boolean(checked)
                )
              }
            />
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-2">
            <span className="text-[11px] font-semibold text-foreground">
              Auto-Publish New Items
            </span>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <Label
                  htmlFor={`sup-autopublish-packages-${supplier.id}`}
                  className="cursor-pointer text-[11px] font-medium text-foreground"
                >
                  Packages
                </Label>
                <span className="block text-[10px] text-muted-foreground">
                  {autoPublishPackages
                    ? "New packages publish live"
                    : "Held in Staged Queue"}
                </span>
              </div>
              <Switch
                id={`sup-autopublish-packages-${supplier.id}`}
                size="sm"
                checked={autoPublishPackages}
                disabled={busyFlag !== null}
                onCheckedChange={(checked) =>
                  void handleToggleFlag("autoPublishPackages", Boolean(checked))
                }
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <Label
                  htmlFor={`sup-autopublish-tickets-${supplier.id}`}
                  className="cursor-pointer text-[11px] font-medium text-foreground"
                >
                  Tickets
                </Label>
                <span className="block text-[10px] text-muted-foreground">
                  {autoPublishTickets
                    ? "New tickets publish live"
                    : "Held in Staged Queue"}
                </span>
              </div>
              <Switch
                id={`sup-autopublish-tickets-${supplier.id}`}
                size="sm"
                checked={autoPublishTickets}
                disabled={busyFlag !== null}
                onCheckedChange={(checked) =>
                  void handleToggleFlag("autoPublishTickets", Boolean(checked))
                }
              />
            </div>
          </div>
        </div>

        {/* Telemetry Grid */}
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-secondary/40 p-2.5">
          <div>
            <span className="block text-[11px] font-medium text-muted-foreground">
              Last Synced
            </span>
            <span className="mt-0.5 block font-mono text-xs font-semibold text-foreground tabular-nums">
              {formatPktTimestamp(supplier.lastSyncedAt)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-muted-foreground">
              Live Flights
            </span>
            <span className="mt-0.5 block font-mono text-xs font-bold text-primary tabular-nums">
              {supplier.liveFlightsCount.toLocaleString("en-PK")}
              {supplier.totalFlightsCount > supplier.liveFlightsCount && (
                <span className="font-normal text-muted-foreground">
                  /{supplier.totalFlightsCount}
                </span>
              )}
            </span>
          </div>
          <div>
            <span className="block text-[11px] font-medium text-muted-foreground">
              Live Tickets
            </span>
            <span className="mt-0.5 block font-mono text-xs font-bold text-foreground tabular-nums">
              {supplier.liveTicketsCount.toLocaleString("en-PK")}
              {supplier.totalTicketsCount > supplier.liveTicketsCount && (
                <span className="font-normal text-muted-foreground">
                  /{supplier.totalTicketsCount}
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Umrah Markup Controls */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <Label
              htmlFor={`umrah-mode-${supplier.id}`}
              className="text-xs font-semibold text-foreground"
            >
              Umrah Markup Mode
            </Label>
            <NativeSelect
              id={`umrah-mode-${supplier.id}`}
              value={umrahMarkupMode}
              onChange={(e) =>
                setUmrahMarkupMode(e.target.value as MarkupModeValue)
              }
              className="w-full [&_select]:h-9 [&_select]:cursor-pointer [&_select]:bg-background [&_select]:text-xs [&_select]:font-medium"
            >
              <NativeSelectOption value="fixed_pkr">
                Fixed PKR (+PKR)
              </NativeSelectOption>
              <NativeSelectOption value="percent">
                Percent (+%)
              </NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1">
            <Label
              htmlFor={`umrah-val-${supplier.id}`}
              className="text-xs font-semibold text-foreground"
            >
              Umrah Markup Value
            </Label>
            <Input
              id={`umrah-val-${supplier.id}`}
              type="number"
              min={0}
              value={umrahMarkupValue}
              onChange={(e) =>
                setUmrahMarkupValue(
                  Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                )
              }
              className="h-9 bg-card font-mono text-xs font-bold tabular-nums"
              required
            />
          </div>
        </div>

        {/* Ticket Markup Controls */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1">
            <Label
              htmlFor={`tkt-mode-${supplier.id}`}
              className="text-xs font-semibold text-foreground"
            >
              Ticket Markup Mode
            </Label>
            <NativeSelect
              id={`tkt-mode-${supplier.id}`}
              value={ticketMarkupMode}
              onChange={(e) =>
                setTicketMarkupMode(e.target.value as MarkupModeValue)
              }
              className="w-full [&_select]:h-9 [&_select]:cursor-pointer [&_select]:bg-background [&_select]:text-xs [&_select]:font-medium"
            >
              <NativeSelectOption value="fixed_pkr">
                Fixed PKR (+PKR)
              </NativeSelectOption>
              <NativeSelectOption value="percent">
                Percent (+%)
              </NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1">
            <Label
              htmlFor={`tkt-val-${supplier.id}`}
              className="text-xs font-semibold text-foreground"
            >
              Ticket Markup Value
            </Label>
            <Input
              id={`tkt-val-${supplier.id}`}
              type="number"
              min={0}
              value={ticketMarkupValue}
              onChange={(e) =>
                setTicketMarkupValue(
                  Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                )
              }
              className="h-9 bg-card font-mono text-xs font-bold tabular-nums"
              required
            />
          </div>
        </div>

        {/* Package Commission Deduction (all 6 commission-capable adapters) */}
        {supportsCommissionDeduction && (
          <div className="flex flex-col gap-1 rounded-lg border border-gold-border/70 bg-accent/25 p-3">
            <Label
              htmlFor={`commission-ded-${supplier.id}`}
              className="text-xs font-semibold text-gold-text"
            >
              {commissionScope === "upsky_commission_tab_only"
                ? `${commissionAdapterLabel} Package Commission Deduction (PKR · comtype=1 only)`
                : `${commissionAdapterLabel} Package Commission Deduction (PKR)`}
            </Label>
            <Input
              id={`commission-ded-${supplier.id}`}
              type="number"
              min={0}
              max={500000}
              value={commissionDeductionPkr}
              onChange={(e) =>
                setCommissionDeductionPkr(
                  Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                )
              }
              className="h-9 bg-card font-mono text-xs font-bold tabular-nums"
              required
            />
            <span className="text-[11px] text-muted-foreground">
              {commissionScope === "upsky_commission_tab_only"
                ? `Deducted strictly from ${commissionAdapterLabel} comtype=1 (Commission tab) bed tiers; comtype=0, CWB & infant stay 0.`
                : `Deducted from ${commissionAdapterLabel} complete-package bed tiers to isolate net cost (0 on land-only, CWB & infant).`}
            </span>
          </div>
        )}

        {/* Per-Category Ticket Commission Deduction (registry-gated ticket-commission adapters) */}
        {supportsTicketCommission && (
          <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-gold-border/70 bg-accent/25 p-3">
            <div className="flex flex-col gap-1">
              <Label
                htmlFor={`tkt-umrah-comm-${supplier.id}`}
                className="text-xs font-semibold text-gold-text"
              >
                Umrah Ticket Commission (PKR)
              </Label>
              <Input
                id={`tkt-umrah-comm-${supplier.id}`}
                type="number"
                min={0}
                max={500000}
                value={ticketUmrahCommissionDeductionPkr}
                onChange={(e) =>
                  setTicketUmrahCommissionDeductionPkr(
                    Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                  )
                }
                className="h-9 bg-card font-mono text-xs font-bold tabular-nums"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label
                htmlFor={`tkt-other-comm-${supplier.id}`}
                className="text-xs font-semibold text-gold-text"
              >
                Other Ticket Commission (PKR)
              </Label>
              <Input
                id={`tkt-other-comm-${supplier.id}`}
                type="number"
                min={0}
                max={500000}
                value={ticketOtherCommissionDeductionPkr}
                onChange={(e) =>
                  setTicketOtherCommissionDeductionPkr(
                    Math.max(0, Number.parseInt(e.target.value, 10) || 0)
                  )
                }
                className="h-9 bg-card font-mono text-xs font-bold tabular-nums"
                required
              />
            </div>
            <span className="col-span-2 text-[11px] text-muted-foreground">
              Deducted from group ticket adult/child net fares by category
              (Umrah vs KSA/UAE/Gulf/UK; 0 on infant).
            </span>
          </div>
        )}

        {/* Opt-in Overwrite Custom Markups Checkbox */}
        <label
          htmlFor={`overwrite-custom-${supplier.id}`}
          className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/80 bg-secondary/40 px-3 py-2 text-xs text-foreground"
        >
          <Checkbox
            id={`overwrite-custom-${supplier.id}`}
            checked={overwriteCustomMarkups}
            onCheckedChange={(checked) =>
              setOverwriteCustomMarkups(Boolean(checked))
            }
          />
          <span className="font-medium select-none">
            Overwrite custom package markups
          </span>
        </label>
      </div>

      {/* Save & Recalculate */}
      <Button
        type="submit"
        size="sm"
        disabled={Boolean(busyId)}
        className="h-10 w-full cursor-pointer gap-2 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {isBusy ? (
          <Loader2
            className="size-4 animate-spin text-gold motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <RefreshCw className="size-4 text-gold" aria-hidden="true" />
        )}
        <span>Save &amp; Recalculate All Live Prices</span>
      </Button>
    </form>
  )
}

export function VendorSyncInboxClient({
  suppliers = [],
  initialItems = [],
  initialStagedItems,
  initialStagedPagination,
  syncControlPlane = null,
  initialQuarantinedPage = null,
  isSuperAdmin,
}: VendorSyncInboxClientProps) {
  const router = useRouter()
  const [notice, setNotice] = React.useState<{
    type: "success" | "info" | "error"
    text: string
  } | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [importExpanded, setImportExpanded] = React.useState(false)
  const [importJsonText, setImportJsonText] = React.useState("")
  const [inboxSubTab, setInboxSubTab] = React.useState<"staged" | "quarantined">(
    "staged"
  )
  const [inspectingItem, setInspectingItem] =
    React.useState<StagedVendorSyncItemSummary | null>(null)
  const hydratedSuppliers = React.useMemo(() => {
    const policyById = new Map(
      (syncControlPlane?.suppliers ?? []).map((entry) => [entry.id, entry])
    )
    return suppliers.map((sup) => {
      const policy = policyById.get(sup.id)
      const registryEntry =
        sup.vendorAdapter !== "manual"
          ? (findVendorRegistryEntry(sup.vendorAdapter) ?? undefined)
          : undefined
      return {
        ...sup,
        autoPublishPackages:
          typeof sup.autoPublishPackages === "boolean"
            ? sup.autoPublishPackages
            : policy
              ? policy.autoPublishPackages
              : sup.autoPublishNewItems !== false,
        autoPublishTickets:
          typeof sup.autoPublishTickets === "boolean"
            ? sup.autoPublishTickets
            : policy
              ? policy.autoPublishTickets
              : sup.autoPublishNewItems !== false,
        supplierTier: sup.supplierTier ?? registryEntry?.supplierTier,
        seatFulfillmentMode:
          sup.seatFulfillmentMode ??
          policy?.seatFulfillmentMode ??
          registryEntry?.seatFulfillmentMode,
        requiresPortal2fa:
          sup.requiresPortal2fa ??
          policy?.requiresPortal2fa ??
          registryEntry?.requiresPortal2fa ??
          false,
        holdPolicySummary:
          sup.holdPolicySummary !== undefined
            ? sup.holdPolicySummary
            : (registryEntry?.holdPolicySummary ?? null),
      }
    })
  }, [suppliers, syncControlPlane?.suppliers])

  const [localSuppliers, setLocalSuppliers] =
    React.useState<SupplierStudioSummary[]>(hydratedSuppliers)
  const [prevSuppliersProp, setPrevSuppliersProp] =
    React.useState(hydratedSuppliers)
  if (prevSuppliersProp !== hydratedSuppliers) {
    setPrevSuppliersProp(hydratedSuppliers)
    setLocalSuppliers(hydratedSuppliers)
  }
  const [bulkPublishProgress, setBulkPublishProgress] = React.useState<
    string | null
  >(null)

  const [controlPlaneState, setControlPlaneState] =
    React.useState<StudioSyncControlPlaneDto | null>(syncControlPlane)
  const [prevControlPlaneProp, setPrevControlPlaneProp] =
    React.useState(syncControlPlane)
  if (prevControlPlaneProp !== syncControlPlane) {
    setPrevControlPlaneProp(syncControlPlane)
    setControlPlaneState(syncControlPlane)
  }

  const emptyQuarantinedFallback =
    React.useMemo<QuarantinedVendorSyncPageResult>(
      () => ({
        items: [],
        page: 1,
        pageSize: QUARANTINED_PAGE_SIZE,
        totalCount: 0,
        totalPages: 1,
      }),
      []
    )
  const [quarantinedPage, setQuarantinedPage] =
    React.useState<QuarantinedVendorSyncPageResult>(
      initialQuarantinedPage ?? emptyQuarantinedFallback
    )
  const [prevQuarantinedProp, setPrevQuarantinedProp] = React.useState(
    initialQuarantinedPage
  )
  if (prevQuarantinedProp !== initialQuarantinedPage) {
    setPrevQuarantinedProp(initialQuarantinedPage)
    if (initialQuarantinedPage) {
      setQuarantinedPage(initialQuarantinedPage)
    }
  }
  const [quarantinedSupplierFilter, setQuarantinedSupplierFilter] =
    React.useState<string>("all")
  const [quarantinedKindFilter, setQuarantinedKindFilter] =
    React.useState<StagedKindFilter>("all")
  const [isFetchingQuarantined, setIsFetchingQuarantined] =
    React.useState(false)
  const quarantinedReqIdRef = React.useRef(0)

  const runQuarantinedQuery = React.useCallback(
    async (params: {
      page: number
      supplierId: string
      itemKind: StagedKindFilter
    }) => {
      const reqId = ++quarantinedReqIdRef.current
      setIsFetchingQuarantined(true)
      try {
        const res = await loadQuarantinedVendorSyncItemsPageAction({
          page: params.page,
          pageSize: QUARANTINED_PAGE_SIZE,
          supplierId: params.supplierId,
          itemKind: params.itemKind,
        })
        if (reqId !== quarantinedReqIdRef.current) return
        if (!res.success) {
          toast.add({
            title: "Failed to load quarantined items",
            description: res.error,
            type: "error",
          })
          return
        }
        setQuarantinedPage(res.data)
      } catch (err: unknown) {
        if (reqId !== quarantinedReqIdRef.current) return
        toast.add({
          title: "Failed to load quarantined items",
          description:
            err instanceof Error
              ? err.message
              : "Network error loading quarantined items.",
          type: "error",
        })
      } finally {
        if (reqId === quarantinedReqIdRef.current) {
          setIsFetchingQuarantined(false)
        }
      }
    },
    []
  )

  function handleSupplierFlagToggled(
    supplierId: string,
    patch: {
      isActive: boolean
      autoUpdatePublishedOnSync: boolean
      autoPublishNewItems: boolean
      autoPublishPackages: boolean
      autoPublishTickets: boolean
    }
  ) {
    setLocalSuppliers((prev) =>
      prev.map((sup) => (sup.id === supplierId ? { ...sup, ...patch } : sup))
    )
    router.refresh()
  }

  const fallbackAdaptedStaged = React.useMemo(
    () =>
      initialStagedItems ?? adaptLegacyItemsToStagedSummaries(initialItems),
    [initialStagedItems, initialItems]
  )
  const isStagedServerBacked = Boolean(initialStagedPagination)

  const [stagedItems, setStagedItems] =
    React.useState<StagedVendorSyncItemSummary[]>(fallbackAdaptedStaged)
  const [prevFallbackStaged, setPrevFallbackStaged] = React.useState(
    fallbackAdaptedStaged
  )
  if (prevFallbackStaged !== fallbackAdaptedStaged) {
    setPrevFallbackStaged(fallbackAdaptedStaged)
    setStagedItems(fallbackAdaptedStaged)
  }

  const [stagedMeta, setStagedMeta] = React.useState<StudioPaginationMeta>(
    () =>
      initialStagedPagination ?? {
        page: 1,
        pageSize: STAGED_QUEUE_PAGE_SIZE,
        totalCount: fallbackAdaptedStaged.length,
        totalPages: Math.max(
          1,
          Math.ceil(fallbackAdaptedStaged.length / STAGED_QUEUE_PAGE_SIZE)
        ),
      }
  )
  const [prevInitialStagedPagination, setPrevInitialStagedPagination] =
    React.useState(initialStagedPagination)
  if (prevInitialStagedPagination !== initialStagedPagination) {
    setPrevInitialStagedPagination(initialStagedPagination)
    if (initialStagedPagination) {
      setStagedMeta(initialStagedPagination)
    }
  }

  const [stagedSupplierFilter, setStagedSupplierFilter] =
    React.useState<string>("all")
  const [stagedKindFilter, setStagedKindFilter] =
    React.useState<StagedKindFilter>("all")
  const [stagedSearch, setStagedSearch] = React.useState("")
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [isFetchingStaged, setIsFetchingStaged] = React.useState(false)
  const stagedReqIdRef = React.useRef(0)
  const stagedDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  )

  React.useEffect(() => {
    return () => {
      if (stagedDebounceRef.current) {
        clearTimeout(stagedDebounceRef.current)
      }
    }
  }, [])

  const runStagedQuery = React.useCallback(
    async (params: {
      page: number
      supplierId: string
      itemKind: StagedKindFilter
      search: string
    }) => {
      const reqId = ++stagedReqIdRef.current
      setIsFetchingStaged(true)
      try {
        const res = await queryStagedVendorSyncItemsAction({
          page: params.page,
          pageSize: stagedMeta.pageSize,
          supplierId: params.supplierId,
          itemKind: params.itemKind,
          search: params.search,
        })
        if (reqId !== stagedReqIdRef.current) return
        if (!res.success) {
          toast.add({
            title: "Failed to load staged items",
            description: res.error,
            type: "error",
          })
          return
        }
        setStagedItems(res.items)
        setStagedMeta({
          page: res.page,
          pageSize: res.pageSize,
          totalCount: res.totalCount,
          totalPages: res.totalPages,
        })
        setSelectedIds([])
      } catch (err: unknown) {
        if (reqId !== stagedReqIdRef.current) return
        toast.add({
          title: "Failed to load staged items",
          description:
            err instanceof Error
              ? err.message
              : "Network error loading staged items.",
          type: "error",
        })
      } finally {
        if (reqId === stagedReqIdRef.current) {
          setIsFetchingStaged(false)
        }
      }
    },
    [stagedMeta.pageSize]
  )

  const visibleStagedItems = React.useMemo(() => {
    if (isStagedServerBacked) {
      return stagedItems
    }
    const q = stagedSearch.trim().toLowerCase()
    return stagedItems.filter((item) => {
      if (
        stagedSupplierFilter !== "all" &&
        item.supplierId !== stagedSupplierFilter
      ) {
        return false
      }
      if (stagedKindFilter !== "all" && item.itemKind !== stagedKindFilter) {
        return false
      }
      if (!q) return true
      return (
        item.title.toLowerCase().includes(q) ||
        item.vendorExternalRef.toLowerCase().includes(q) ||
        (item.sectorSummary ?? "").toLowerCase().includes(q) ||
        (item.gatewayCode ?? "").toLowerCase().includes(q) ||
        (item.outboundFlightNumber ?? "").toLowerCase().includes(q) ||
        (item.upstreamSource ?? "").toLowerCase().includes(q) ||
        item.supplierName.toLowerCase().includes(q)
      )
    })
  }, [
    isStagedServerBacked,
    stagedItems,
    stagedSupplierFilter,
    stagedKindFilter,
    stagedSearch,
  ])

  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds])
  const allVisibleSelected =
    visibleStagedItems.length > 0 &&
    visibleStagedItems.every((item) => selectedSet.has(item.id))

  function toggleSelectAllVisible(checked: boolean) {
    if (checked) {
      setSelectedIds(visibleStagedItems.map((i) => i.id))
    } else {
      setSelectedIds([])
    }
  }

  function toggleSelectRow(id: string, checked: boolean) {
    setSelectedIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)
    )
  }

  function handleStagedSearchChange(nextVal: string) {
    setStagedSearch(nextVal)
    if (!isStagedServerBacked) return
    if (stagedDebounceRef.current) {
      clearTimeout(stagedDebounceRef.current)
    }
    stagedDebounceRef.current = setTimeout(() => {
      void runStagedQuery({
        page: 1,
        supplierId: stagedSupplierFilter,
        itemKind: stagedKindFilter,
        search: nextVal,
      })
    }, 280)
  }

  async function handlePublishStagedItems(itemsToPublish: StagedVendorSyncItemSummary[]) {
    if (itemsToPublish.length === 0) return
    const actionKey =
      itemsToPublish.length === 1
        ? `publish-${itemsToPublish[0]!.id}`
        : "publish-selected"
    setBusyId(actionKey)
    setNotice(null)

    try {
      const packageItems = itemsToPublish.filter(
        (item) => item.itemKind === "umrah_package"
      )
      const ticketItems = itemsToPublish.filter(
        (item) => item.itemKind === "group_ticket"
      )

      let publishedPackagesCount = 0
      let publishedTicketsCount = 0
      const succeededIds = new Set<string>()
      const errors: string[] = []

      for (const pkgItem of packageItems) {
        const res = await curateAndPublishStagedFlightGroupAction({
          syncItemIds: [pkgItem.id],
          isActive: true,
          isFeatured: false,
        })
        if (res.success) {
          publishedPackagesCount += 1
          succeededIds.add(pkgItem.id)
        } else {
          errors.push(`${pkgItem.title}: ${res.error}`)
        }
      }

      if (ticketItems.length > 0) {
        const ticketRes = await publishStagedGroupTicketsAction({
          syncItemIds: ticketItems.map((t) => t.id),
          isActive: true,
          isFeatured: false,
        })
        if (ticketRes.success) {
          publishedTicketsCount += ticketRes.publishedCount
          if (ticketRes.publishedCount === ticketItems.length) {
            for (const ticketItem of ticketItems) {
              succeededIds.add(ticketItem.id)
            }
          } else if (ticketRes.publishedCount < ticketItems.length) {
            errors.push(
              `${ticketItems.length - ticketRes.publishedCount} group ticket(s) were skipped during publish.`
            )
          }
        } else {
          errors.push(ticketRes.error)
        }
      }

      if (errors.length > 0 && publishedPackagesCount === 0 && publishedTicketsCount === 0) {
        const errMsg = errors[0] ?? "Failed to publish staged vendor items."
        setNotice({ type: "error", text: errMsg })
        toast.add({
          title: "Publish failed",
          description: errMsg,
          type: "error",
        })
        return
      }

      if (!isStagedServerBacked && succeededIds.size > 0) {
        setStagedItems((prev) => prev.filter((item) => !succeededIds.has(item.id)))
      }
      if (succeededIds.size > 0) {
        setSelectedIds((prev) => prev.filter((id) => !succeededIds.has(id)))
      }

      const parts: string[] = []
      if (publishedPackagesCount > 0) {
        parts.push(
          `${publishedPackagesCount.toLocaleString("en-PK")} Umrah package(s)`
        )
      }
      if (publishedTicketsCount > 0) {
        parts.push(
          `${publishedTicketsCount.toLocaleString("en-PK")} group ticket(s)`
        )
      }
      const okMsg =
        errors.length > 0
          ? `Published ${parts.join(" and ")}. ${errors.length} item(s) failed: ${errors[0]}`
          : `Published ${parts.join(" and ")} from the staged review queue.`

      setNotice({
        type: errors.length > 0 ? "info" : "success",
        text: okMsg,
      })
      toast.add({
        title: "Staged inventory published",
        description: okMsg,
        type: errors.length > 0 ? "info" : "success",
      })

      if (isStagedServerBacked) {
        await runStagedQuery({
          page: stagedMeta.page,
          supplierId: stagedSupplierFilter,
          itemKind: stagedKindFilter,
          search: stagedSearch,
        })
      }
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  async function handlePublishAllStagedBatches() {
    if (stagedSearch.trim().length > 0) {
      return
    }
    setBusyId("publish-all-staged")
    setBulkPublishProgress("Starting batch 1…")
    setNotice(null)

    let totalPublished = 0
    let batchesCompleted = 0
    let cursor: string | undefined
    const maxBatches = 50

    try {
      for (let batch = 0; batch < maxBatches; batch += 1) {
        setBulkPublishProgress(
          `Batch ${batch + 1} (${totalPublished.toLocaleString("en-PK")} published)…`
        )
        const payload: Record<string, unknown> = {
          maxItems: 100,
          normalizeExistingPrefixes: batch === 0,
          ...(cursor ? { cursor } : {}),
          ...(stagedSupplierFilter !== "all"
            ? { supplierId: stagedSupplierFilter }
            : {}),
          ...(stagedKindFilter !== "all"
            ? { itemKind: stagedKindFilter }
            : {}),
        }
        const res = await fetch("/api/admin/vendor-sync/publish-staged", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
        const json = (await res.json().catch(() => ({}))) as {
          success?: boolean
          error?: string
          published?: number
          hasMore?: boolean
          nextCursor?: string | null
        }

        if (!res.ok || !json.success) {
          const errMsg =
            json.error ||
            `Bulk staged publish failed on batch ${batch + 1} (HTTP ${res.status}).`
          setNotice({ type: "error", text: errMsg })
          toast.add({
            title: "Bulk publish interrupted",
            description:
              totalPublished > 0
                ? `${totalPublished.toLocaleString("en-PK")} published before error: ${errMsg}`
                : errMsg,
            type: "error",
          })
          break
        }

        batchesCompleted += 1
        totalPublished +=
          typeof json.published === "number" && Number.isFinite(json.published)
            ? json.published
            : 0

        if (json.hasMore === true && typeof json.nextCursor === "string" && json.nextCursor) {
          cursor = json.nextCursor
          continue
        }
        break
      }

      if (batchesCompleted > 0) {
        const msg = `Published ${totalPublished.toLocaleString("en-PK")} staged item(s) across ${batchesCompleted} batch${batchesCompleted === 1 ? "" : "es"}.`
        setNotice({ type: "success", text: msg })
        toast.add({
          title: "Bulk staged publish complete",
          description: msg,
          type: "success",
        })
        if (isStagedServerBacked) {
          await runStagedQuery({
            page: 1,
            supplierId: stagedSupplierFilter,
            itemKind: stagedKindFilter,
            search: stagedSearch,
          })
        }
        router.refresh()
      }
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Network error during bulk staged publish."
      setNotice({ type: "error", text: errMsg })
      toast.add({
        title: "Bulk publish failed",
        description: errMsg,
        type: "error",
      })
    } finally {
      setBulkPublishProgress(null)
      setBusyId(null)
    }
  }

  async function handleDismissStagedItems(itemIds: string[]) {
    if (itemIds.length === 0) return
    const actionKey =
      itemIds.length === 1 ? `dismiss-${itemIds[0]!}` : "dismiss-selected"
    setBusyId(actionKey)
    setNotice(null)

    try {
      const res = await dismissVendorSyncItemsAction({
        syncItemIds: itemIds,
      })
      if (!res.success) {
        const errMsg = res.error || "Failed to dismiss staged items."
        setNotice({ type: "error", text: errMsg })
        toast.add({
          title: "Dismiss failed",
          description: errMsg,
          type: "error",
        })
        return
      }

      const dismissedSet = new Set(itemIds)
      if (!isStagedServerBacked) {
        setStagedItems((prev) => prev.filter((item) => !dismissedSet.has(item.id)))
      }
      setSelectedIds((prev) => prev.filter((id) => !dismissedSet.has(id)))

      const okMsg = `Dismissed ${res.dismissedCount.toLocaleString("en-PK")} staged vendor item(s).`
      setNotice({ type: "info", text: okMsg })
      toast.add({
        title: "Staged items dismissed",
        description: okMsg,
        type: "info",
      })

      if (isStagedServerBacked) {
        await runStagedQuery({
          page: stagedMeta.page,
          supplierId: stagedSupplierFilter,
          itemKind: stagedKindFilter,
          search: stagedSearch,
        })
      }
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  async function handleSaveMarkup(
    supplier: SupplierStudioSummary,
    draft: SupplierDraftState
  ) {
    setBusyId(`save-${supplier.id}`)
    setNotice(null)
    try {
      const supportsCommissionDeduction = supportsSupplierCommission(
        supplier.vendorAdapter
      )
      const supportsTicketCommission = supportsSupplierTicketCommission(
        supplier.vendorAdapter
      )

      const res = await updateSupplierMarkupAndRecalculateAction({
        supplierId: supplier.id,
        umrahMarkupMode: draft.umrahMarkupMode,
        umrahMarkupValue: draft.umrahMarkupValue,
        ticketMarkupMode: draft.ticketMarkupMode,
        ticketMarkupValue: draft.ticketMarkupValue,
        overwriteCustomMarkups: draft.overwriteCustomMarkups,
        ...(supportsCommissionDeduction
          ? { commissionDeductionPkr: draft.commissionDeductionPkr }
          : {}),
        ...(supportsTicketCommission
          ? {
              ticketUmrahCommissionDeductionPkr:
                draft.ticketUmrahCommissionDeductionPkr,
              ticketOtherCommissionDeductionPkr:
                draft.ticketOtherCommissionDeductionPkr,
            }
          : {}),
      })

      if (!res.success) {
        const errMsg =
          res.error || `Failed to recalculate ${supplier.name} prices.`
        setNotice({
          type: "error",
          text: errMsg,
        })
        toast.add({
          title: "Markup update failed",
          description: errMsg,
          type: "error",
        })
        return
      }

      const skippedPkg = res.skippedCustomPackagesCount ?? 0
      const skippedTkt = res.skippedCustomTicketsCount ?? 0
      const totalSkipped = skippedPkg + skippedTkt
      const skippedNote =
        totalSkipped > 0
          ? ` (${skippedPkg.toLocaleString("en-PK")} custom-markup package(s) and ${skippedTkt.toLocaleString("en-PK")} custom-markup ticket(s) skipped).`
          : "."

      const okMsg = `Saved markup rules for ${supplier.name} and recalculated ${res.updatedPackagesCount.toLocaleString("en-PK")} Umrah package(s) and ${res.updatedTicketsCount.toLocaleString("en-PK")} group ticket block(s)${skippedNote}`
      setNotice({
        type: "success",
        text: okMsg,
      })
      toast.add({
        title: `${supplier.name} prices recalculated`,
        description: okMsg,
        type: "success",
      })
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  async function handleImportJson(e: React.FormEvent) {
    e.preventDefault()
    if (!importJsonText.trim()) return
    setBusyId("import-json")
    setNotice(null)
    try {
      const res = await importVendorSyncPayloadAction(importJsonText.trim())
      if (!res.success || !res.summary) {
        const errMsg =
          res.error || "Failed to import vendor sync JSON payload."
        setNotice({
          type: "error",
          text: errMsg,
        })
        toast.add({
          title: "Vendor payload import failed",
          description: errMsg,
          type: "error",
        })
        return
      }

      setImportJsonText("")
      setImportExpanded(false)
      const okMsg = `Synced ${res.summary.supplierName}: ${res.summary.autoPublishedPackages} new flight(s), ${res.summary.autoUpdatedPackages} updated flight(s), ${res.summary.autoPublishedTickets} new ticket(s), ${res.summary.autoUpdatedTickets} updated ticket(s), ${res.summary.syncedHotels} new hotel(s).`
      setNotice({
        type: "success",
        text: okMsg,
      })
      toast.add({
        title: "Vendor inventory imported",
        description: okMsg,
        type: "success",
      })
      if (isStagedServerBacked) {
        await runStagedQuery({
          page: 1,
          supplierId: stagedSupplierFilter,
          itemKind: stagedKindFilter,
          search: stagedSearch,
        })
      }
      router.refresh()
    } finally {
      setBusyId(null)
    }
  }

  if (!isSuperAdmin) {
    return (
      <Empty className="border border-border bg-card p-12 shadow-2xs">
        <EmptyHeader>
          <EmptyMedia
            variant="icon"
            className="size-12 rounded-xl bg-status-warning-bg text-status-warning"
          >
            <ShieldAlert className="size-6" aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle className="text-base font-bold text-foreground">
            Super Administrator Access Required
          </EmptyTitle>
          <EmptyDescription className="text-xs">
            Supplier markup controls, wholesale net costs, and MCP feed
            ingestion are restricted to Super Administrators.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const totalStagedCount = isStagedServerBacked
    ? stagedMeta.totalCount
    : visibleStagedItems.length
  const hasStagedSearch = stagedSearch.trim().length > 0

  return (
    <div className="flex flex-col gap-5">
      {notice && (
        <Alert
          variant={notice.type === "error" ? "destructive" : "default"}
          className={cn(
            "px-4 py-2.5 text-xs font-medium",
            notice.type === "error"
              ? "border-status-danger-border bg-status-danger-bg text-status-danger"
              : notice.type === "info"
                ? "border-status-info-border bg-status-info-bg text-status-info"
                : "border-status-success-border bg-status-success-bg text-status-success"
          )}
        >
          {notice.type === "error" ? (
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          )}
          <AlertDescription className="text-xs text-current">
            {notice.text}
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setNotice(null)}
              className="cursor-pointer text-xs font-semibold underline"
            >
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* Global Drip Sync Control Plane (ADM-08, super_admin only) */}
      {controlPlaneState && (
        <GlobalSyncControlPlaneCard
          controlPlane={controlPlaneState}
          onSettingsUpdated={(nextSettings) =>
            setControlPlaneState((prev) =>
              prev ? { ...prev, settings: nextSettings } : prev
            )
          }
        />
      )}

      {/* Supplier Cards Grid (registry-driven 8-vendor layout, active & paused) */}
      {localSuppliers.length === 0 ? (
        <Empty className="border border-dashed border-border bg-card p-10">
          <EmptyHeader>
            <EmptyMedia
              variant="icon"
              className="size-11 rounded-xl bg-accent/50 text-gold-text"
            >
              <Server className="size-6" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="text-sm font-bold text-foreground">
              No B2B suppliers loaded
            </EmptyTitle>
            <EmptyDescription className="text-xs">
              Run <code className="font-mono">npm run vendor:sync</code> or
              import a JSON payload below to register{" "}
              {VENDOR_REGISTRY.map((entry) => entry.name).join(", ")}.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {localSuppliers.map((supplier) => (
            <SupplierMarkupCard
              key={supplier.id}
              supplier={supplier}
              busyId={busyId}
              onSave={handleSaveMarkup}
              onFlagToggled={handleSupplierFlagToggled}
            />
          ))}
        </div>
      )}

      {/* Staged & Quarantined Review Queue (E-058, ADM-08) */}
      <section
        aria-label="Staged Review Queue"
        className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-2xs"
      >
        <Tabs
          value={inboxSubTab}
          onValueChange={(val) => {
            const nextTab = val === "quarantined" ? "quarantined" : "staged"
            setInboxSubTab(nextTab)
            if (nextTab === "quarantined" && !initialQuarantinedPage) {
              void runQuarantinedQuery({
                page: 1,
                supplierId: quarantinedSupplierFilter,
                itemKind: quarantinedKindFilter,
              })
            }
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-3 border-b border-border/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Inbox className="size-4 text-gold-text" aria-hidden="true" />
                <h2 className="font-sans text-sm font-bold text-foreground sm:text-base">
                  Staged Review Queue
                </h2>
                <TabsList className="h-9 rounded-lg border border-border bg-secondary/60 p-1">
                  <TabsTrigger
                    value="staged"
                    className="h-7 cursor-pointer gap-1.5 rounded-md px-2.5 text-xs font-semibold data-active:border data-active:border-gold-border data-active:bg-card data-active:text-primary"
                  >
                    <span>Staged Review</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "h-4 px-1 font-mono text-[10px] font-bold tabular-nums",
                        totalStagedCount > 0
                          ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                          : "border-border bg-secondary text-muted-foreground"
                      )}
                    >
                      {totalStagedCount.toLocaleString("en-PK")}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="quarantined"
                    className="h-7 cursor-pointer gap-1.5 rounded-md px-2.5 text-xs font-semibold data-active:border data-active:border-gold-border data-active:bg-card data-active:text-primary"
                  >
                    <span>Quarantined</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "h-4 px-1 font-mono text-[10px] font-bold tabular-nums",
                        quarantinedPage.totalCount > 0
                          ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                          : "border-border bg-secondary text-muted-foreground"
                      )}
                    >
                      {quarantinedPage.totalCount.toLocaleString("en-PK")}
                    </Badge>
                  </TabsTrigger>
                </TabsList>
                {(isFetchingStaged || isFetchingQuarantined) && (
                  <Loader2
                    className="size-3.5 animate-spin text-primary motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {inboxSubTab === "staged"
                  ? "Review staged vendor items before publishing live or dismissing from future sync queues. Inspect full hotel combinations before publishing Umrah flight groups."
                  : "Rows quarantined by vendor sync validation with exact rejection reasons (expired dates, inverted returns, QA placeholder hotels, or schema mismatches)."}
              </p>
            </div>

            {inboxSubTab === "staged" &&
              (selectedIds.length > 0 || totalStagedCount > 0) && (
                <div className="flex flex-wrap items-center gap-2">
                  {totalStagedCount > 0 && (
                    <span
                      title={
                        hasStagedSearch
                          ? "Clear search filter to publish all staged"
                          : undefined
                      }
                      className="inline-flex"
                    >
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={
                          Boolean(busyId) || isFetchingStaged || hasStagedSearch
                        }
                        title={
                          hasStagedSearch
                            ? "Clear search filter to publish all staged"
                            : undefined
                        }
                        onClick={() => void handlePublishAllStagedBatches()}
                        className="h-8 cursor-pointer gap-1.5 border-gold-border bg-accent/25 text-xs font-semibold text-foreground hover:bg-accent/50 active:scale-[0.99] disabled:opacity-50"
                      >
                        {busyId === "publish-all-staged" ? (
                          <Loader2
                            className="size-3.5 animate-spin text-gold-text motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : (
                          <Upload
                            className="size-3.5 text-gold-text"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {bulkPublishProgress
                            ? bulkPublishProgress
                            : hasStagedSearch
                              ? "Publish All Staged (clear search)"
                              : `Publish All Staged (${totalStagedCount.toLocaleString("en-PK")})`}
                        </span>
                      </Button>
                    </span>
                  )}
                  {selectedIds.length > 0 && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        disabled={Boolean(busyId) || isFetchingStaged}
                        onClick={() =>
                          void handlePublishStagedItems(
                            visibleStagedItems.filter((item) =>
                              selectedSet.has(item.id)
                            )
                          )
                        }
                        className="h-8 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        {busyId === "publish-selected" ? (
                          <Loader2
                            className="size-3.5 animate-spin text-gold motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : (
                          <Upload
                            className="size-3.5 text-gold"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          Publish Selected (
                          <span className="font-mono tabular-nums">
                            {selectedIds.length}
                          </span>
                          )
                        </span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(busyId) || isFetchingStaged}
                        onClick={() =>
                          void handleDismissStagedItems(selectedIds)
                        }
                        className="h-8 cursor-pointer gap-1.5 border-status-danger-border text-xs font-semibold text-status-danger hover:bg-status-danger-bg"
                      >
                        {busyId === "dismiss-selected" ? (
                          <Loader2
                            className="size-3.5 animate-spin motion-reduce:animate-none"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        )}
                        <span>
                          Dismiss Selected (
                          <span className="font-mono tabular-nums">
                            {selectedIds.length}
                          </span>
                          )
                        </span>
                      </Button>
                    </>
                  )}
                </div>
              )}
          </div>

          <TabsContent value="staged" className="mt-0 flex flex-col gap-4">

        {/* Staged Queue Filters */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-9 w-full bg-background sm:w-72">
              <InputGroupAddon align="inline-start">
                <Search aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                id="staged-queue-search"
                aria-label="Search staged vendor items"
                placeholder="Search title, flight #, sector, ref…"
                value={stagedSearch}
                onChange={(e) => handleStagedSearchChange(e.target.value)}
                className="text-xs"
              />
              {stagedSearch && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Clear staged search"
                    onClick={() => handleStagedSearchChange("")}
                  >
                    <X aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            <div
              role="group"
              aria-label="Filter staged items by kind"
              className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-border bg-secondary/70 p-1"
            >
              {STAGED_KIND_PILLS.map((pill) => {
                const active = stagedKindFilter === pill.value
                return (
                  <Button
                    key={pill.value}
                    type="button"
                    size="xs"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    disabled={isFetchingStaged}
                    onClick={() => {
                      setStagedKindFilter(pill.value)
                      if (isStagedServerBacked) {
                        void runStagedQuery({
                          page: 1,
                          supplierId: stagedSupplierFilter,
                          itemKind: pill.value,
                          search: stagedSearch,
                        })
                      }
                    }}
                    className={cn(
                      "h-7 cursor-pointer px-2.5 text-xs font-semibold",
                      active
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "text-foreground hover:bg-background/80"
                    )}
                  >
                    {pill.label}
                  </Button>
                )
              })}
            </div>

            {suppliers.length > 0 && (
              <NativeSelect
                aria-label="Filter staged items by supplier"
                value={stagedSupplierFilter}
                onChange={(e) => {
                  const nextSup = e.target.value
                  setStagedSupplierFilter(nextSup)
                  if (isStagedServerBacked) {
                    void runStagedQuery({
                      page: 1,
                      supplierId: nextSup,
                      itemKind: stagedKindFilter,
                      search: stagedSearch,
                    })
                  }
                }}
                className="w-48 [&_select]:h-9 [&_select]:cursor-pointer [&_select]:bg-background [&_select]:text-xs [&_select]:font-medium"
              >
                <NativeSelectOption value="all">
                  All Suppliers
                </NativeSelectOption>
                {suppliers.map((sup) => (
                  <NativeSelectOption key={sup.id} value={sup.id}>
                    {sup.name} ({sup.codePrefix})
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </div>
        </div>

        {visibleStagedItems.length === 0 ? (
          <Empty className="border border-dashed border-border bg-background p-8">
            <EmptyHeader>
              <EmptyMedia
                variant="icon"
                className="size-10 rounded-lg bg-secondary text-muted-foreground"
              >
                <Inbox className="size-5" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle className="text-sm font-semibold text-foreground">
                No staged vendor items waiting for review
              </EmptyTitle>
              <EmptyDescription className="text-xs">
                When a sync is ingested in staged mode (or held for curation),
                pending Umrah packages and group tickets appear here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-3">
            <div
              tabIndex={0}
              className="overflow-x-auto rounded-lg border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Table className="min-w-[920px] text-xs">
                <TableHeader>
                  <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                    <TableHead className="w-10 px-3 py-2.5">
                      <Checkbox
                        aria-label="Select all staged items on page"
                        checked={allVisibleSelected}
                        onCheckedChange={(checked) =>
                          toggleSelectAllVisible(Boolean(checked))
                        }
                      />
                    </TableHead>
                    <TableHead className="px-3 py-2.5">
                      Vendor &amp; Item
                    </TableHead>
                    <TableHead className="px-3 py-2.5">
                      Route &amp; Dates
                    </TableHead>
                    <TableHead className="px-3 py-2.5 text-right">
                      Seats / Options
                    </TableHead>
                    <TableHead className="px-3 py-2.5 text-right">
                      Lead Net PKR
                    </TableHead>
                    <TableHead className="px-3 py-2.5">Synced</TableHead>
                    <TableHead className="px-3 py-2.5 text-right">
                      Review Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleStagedItems.map((item) => {
                    const checked = selectedSet.has(item.id)
                    const upstreamLabel = formatUpstreamSourceBadge(
                      item.upstreamSource,
                      item.vendorAdapter
                    )
                    const isRowPublishing = busyId === `publish-${item.id}`
                    const isRowDismissing = busyId === `dismiss-${item.id}`
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="px-3 py-2.5 align-top">
                          <Checkbox
                            aria-label={`Select ${item.title}`}
                            checked={checked}
                            onCheckedChange={(c) =>
                              toggleSelectRow(item.id, Boolean(c))
                            }
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2.5 align-top">
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge className="bg-primary font-mono text-[10px] font-bold text-primary-foreground">
                                {item.supplierCodePrefix}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="border-border bg-secondary/50 text-[10px] font-semibold text-foreground"
                              >
                                {item.itemKind === "umrah_package"
                                  ? "Umrah Package"
                                  : "Group Ticket"}
                              </Badge>
                              {upstreamLabel && (
                                <Badge
                                  variant="outline"
                                  className="border-status-warning-border bg-status-warning-bg text-[10px] font-semibold text-status-warning"
                                >
                                  {upstreamLabel}
                                </Badge>
                              )}
                            </div>
                            <span className="font-semibold text-foreground">
                              {item.title}
                            </span>
                            {(item.makkahHotelName || item.madinahHotelName) && (
                              <span className="text-[11px] text-muted-foreground">
                                {[item.makkahHotelName, item.madinahHotelName]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-muted-foreground">
                              {item.vendorExternalRef}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 align-top">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono font-semibold text-primary">
                              {item.gatewayCode ||
                                (item.packageMode === "land_only"
                                  ? "LAND"
                                  : "PK")}{" "}
                              {item.sectorSummary
                                ? `· ${item.sectorSummary}`
                                : ""}
                            </span>
                            {item.outboundFlightNumber && (
                              <span className="font-mono text-[11px] text-foreground tabular-nums">
                                {item.outboundFlightNumber}
                                {item.returnFlightNumber
                                  ? ` / ${item.returnFlightNumber}`
                                  : ""}
                              </span>
                            )}
                            {item.departureDate && (
                              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                {item.departureDate}
                                {item.returnDate ? ` → ${item.returnDate}` : ""}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right align-top">
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                              {item.seatsAvailable !== null
                                ? `${item.seatsAvailable} seats`
                                : "TBA"}
                            </span>
                            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                              {item.itemKind === "umrah_package"
                                ? `${item.optionCount.toLocaleString("en-PK")} ${item.optionCount === 1 ? "option" : "options"}`
                                : "1 block"}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right align-top">
                          {item.leadNetPkr !== null && item.leadNetPkr > 0 ? (
                            <span className="font-mono font-bold text-primary tabular-nums">
                              PKR {item.leadNetPkr.toLocaleString("en-PK")}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              On Request
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 align-top font-mono text-[11px] text-muted-foreground tabular-nums">
                          {formatPktTimestamp(item.lastSyncedAt)}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right align-top">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {item.itemKind === "umrah_package" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={Boolean(busyId) || isFetchingStaged}
                                onClick={() => setInspectingItem(item)}
                                className="cursor-pointer gap-1 border-gold-border bg-accent/25 text-[11px] font-semibold text-gold-text hover:bg-accent/50"
                              >
                                <Eye className="size-3" aria-hidden="true" />
                                <span>Inspect Options</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="xs"
                              disabled={Boolean(busyId) || isFetchingStaged}
                              onClick={() =>
                                void handlePublishStagedItems([item])
                              }
                              className="cursor-pointer gap-1 bg-primary text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
                            >
                              {isRowPublishing ? (
                                <Loader2
                                  className="size-3 animate-spin text-gold motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Upload
                                  className="size-3 text-gold"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Publish</span>
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={Boolean(busyId) || isFetchingStaged}
                              onClick={() =>
                                void handleDismissStagedItems([item.id])
                              }
                              className="cursor-pointer text-[11px] font-semibold text-status-danger hover:bg-status-danger-bg"
                            >
                              {isRowDismissing ? (
                                <Loader2
                                  className="size-3 animate-spin motion-reduce:animate-none"
                                  aria-hidden="true"
                                />
                              ) : (
                                "Dismiss"
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            {isStagedServerBacked && stagedMeta.totalCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Page{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {stagedMeta.page}
                  </span>{" "}
                  of{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {stagedMeta.totalPages}
                  </span>{" "}
                  · Showing{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {(
                      (stagedMeta.page - 1) * stagedMeta.pageSize +
                      1
                    ).toLocaleString("en-PK")}
                  </span>{" "}
                  to{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {Math.min(
                      stagedMeta.page * stagedMeta.pageSize,
                      stagedMeta.totalCount
                    ).toLocaleString("en-PK")}
                  </span>{" "}
                  of{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {stagedMeta.totalCount.toLocaleString("en-PK")}
                  </span>{" "}
                  staged items
                </span>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={stagedMeta.page <= 1 || isFetchingStaged}
                    onClick={() =>
                      void runStagedQuery({
                        page: Math.max(1, stagedMeta.page - 1),
                        supplierId: stagedSupplierFilter,
                        itemKind: stagedKindFilter,
                        search: stagedSearch,
                      })
                    }
                    className="cursor-pointer gap-1 text-xs"
                  >
                    <ChevronLeft className="size-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={
                      stagedMeta.page >= stagedMeta.totalPages ||
                      isFetchingStaged
                    }
                    onClick={() =>
                      void runStagedQuery({
                        page: Math.min(
                          stagedMeta.totalPages,
                          stagedMeta.page + 1
                        ),
                        supplierId: stagedSupplierFilter,
                        itemKind: stagedKindFilter,
                        search: stagedSearch,
                      })
                    }
                    className="cursor-pointer gap-1 text-xs"
                  >
                    <span>Next</span>
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
          </TabsContent>

          <TabsContent value="quarantined" className="mt-0">
            <QuarantinedItemsPanel
              suppliers={localSuppliers}
              pageData={quarantinedPage}
              loading={isFetchingQuarantined}
              supplierFilter={quarantinedSupplierFilter}
              kindFilter={quarantinedKindFilter}
              onFilterChange={({ supplierId, itemKind }) => {
                setQuarantinedSupplierFilter(supplierId)
                setQuarantinedKindFilter(itemKind)
                void runQuarantinedQuery({
                  page: 1,
                  supplierId,
                  itemKind,
                })
              }}
              onPageChange={(nextPage) =>
                void runQuarantinedQuery({
                  page: nextPage,
                  supplierId: quarantinedSupplierFilter,
                  itemKind: quarantinedKindFilter,
                })
              }
              onRefresh={() =>
                void runQuarantinedQuery({
                  page: quarantinedPage.page,
                  supplierId: quarantinedSupplierFilter,
                  itemKind: quarantinedKindFilter,
                })
              }
            />
          </TabsContent>
        </Tabs>
      </section>

      <StagedOptionsInspectorSheet
        item={inspectingItem}
        open={Boolean(inspectingItem)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setInspectingItem(null)
        }}
        onPublished={(publishedId) => {
          if (!isStagedServerBacked) {
            setStagedItems((prev) => prev.filter((row) => row.id !== publishedId))
          } else {
            void runStagedQuery({
              page: stagedMeta.page,
              supplierId: stagedSupplierFilter,
              itemKind: stagedKindFilter,
              search: stagedSearch,
            })
          }
          setSelectedIds((prev) => prev.filter((id) => id !== publishedId))
          router.refresh()
        }}
      />

      {/* How Live Sync Works + Collapsible Manual Payload Import */}
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-2xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Terminal className="size-4 text-gold-text" aria-hidden="true" />
              <h2 className="font-sans text-sm font-bold text-foreground">
                How Live Vendor Auto-Sync Works
              </h2>
            </div>
            <ol className="flex flex-col gap-1 text-xs text-muted-foreground">
              <li>
                1. Run{" "}
                <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">
                  npm run vendor:sync
                </code>{" "}
                from the operator station (or push{" "}
                <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">
                  al-ramlah-vendor-sync/v2
                </code>{" "}
                to{" "}
                <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-foreground">
                  /api/admin/vendor-sync
                </code>
                ).
              </li>
              <li>
                2. Newly discovered items auto-publish live per vertical when{" "}
                <code className="font-mono text-foreground">
                  autoPublishPackages
                </code>{" "}
                or{" "}
                <code className="font-mono text-foreground">
                  autoPublishTickets
                </code>{" "}
                is enabled on a supplier, or land in the Staged Review Queue
                when paused. Existing published packages and tickets refresh
                prices and seats automatically when{" "}
                <code className="font-mono text-foreground">
                  autoUpdatePublishedOnSync
                </code>{" "}
                is enabled; suppliers with{" "}
                <code className="font-mono text-foreground">isActive</code>{" "}
                paused are skipped during scheduled sync runs. Invalid rows are
                held in the Quarantined tab with exact rejection reasons, and
                0-priced tiers stay &ldquo;On Request&rdquo;.
              </li>
              <li>
                3. Editing any supplier&apos;s markup above and clicking{" "}
                <strong className="font-semibold text-foreground">
                  Save &amp; Recalculate All Live Prices
                </strong>{" "}
                updates every linked package, hotel matrix tier, and ticket
                block immediately while preserving custom-markup items unless
                overwrite is explicitly checked.
              </li>
            </ol>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={importExpanded}
            onClick={() => setImportExpanded((prev) => !prev)}
            className="shrink-0 cursor-pointer gap-1.5 border-gold-border bg-background text-xs font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <FileJson className="size-3.5 text-gold-text" aria-hidden="true" />
            <span>Manual Payload Import (JSON)</span>
            {importExpanded ? (
              <ChevronUp className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>

        {importExpanded && (
          <form
            onSubmit={handleImportJson}
            className="flex flex-col gap-3 border-t border-border pt-4"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Label
                htmlFor="manual-sync-json-input"
                className="text-xs font-semibold text-foreground"
              >
                Paste or upload{" "}
                <code className="font-mono">al-ramlah-vendor-sync/v2</code> JSON
              </Label>
              <Input
                type="file"
                accept="application/json,.json"
                aria-label="Upload vendor sync JSON file"
                className="h-8 w-full cursor-pointer text-xs sm:w-64"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  const text = await file.text()
                  setImportJsonText(text)
                }}
              />
            </div>

            <Textarea
              id="manual-sync-json-input"
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder='{"schemaVersion": "al-ramlah-vendor-sync/v2", "vendor": "saer", ...}'
              className="min-h-[180px] bg-background font-mono text-xs"
              required
            />

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setImportExpanded(false)}
                className="cursor-pointer text-xs"
              >
                Close
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={busyId === "import-json" || !importJsonText.trim()}
                className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {busyId === "import-json" && (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                <span>Ingest &amp; Auto-Publish Payload</span>
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
