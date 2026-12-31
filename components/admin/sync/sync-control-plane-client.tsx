"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react"

import {
  clearSupplierCooldownAction,
  resolveQuarantinedSyncItemAction,
  updateGlobalSyncSettingsAction,
  updateSupplierSyncPolicyAction,
} from "@/app/actions/v2-sync-control"
import {
  curateAndPublishStagedFlightGroupAction,
  dismissVendorSyncItemsAction,
  publishStagedGroupTicketsAction,
} from "@/app/actions/vendor-sync"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type {
  SupplyRoleByVerticalJson,
  SupplyRoleLevel,
} from "@/db/schema/jsonb-parsers"
import type { MarkupMode } from "@/db/schema/shared-enums"
import type {
  DaemonHealthCard,
  DaemonHealthState,
  StagedSyncItemView,
  TwelveDaemonSyncHealthSnapshot,
} from "@/lib/queries/v2-inventory-sync"
import { cn } from "@/lib/utils"

export interface SyncControlPlaneClientProps {
  readonly initialData: TwelveDaemonSyncHealthSnapshot
  readonly initialNowMs: number
}

const VERTICAL_LABELS: ReadonlyArray<
  readonly [keyof SupplyRoleByVerticalJson, string]
> = [
  ["packages_with_flight", "Packages (With Flight)"],
  ["packages_land_only", "Packages (Land Only)"],
  ["group_tickets", "Group Tickets"],
  ["hotel_rates", "Hotel Rates"],
  ["visa_rates", "Visa Rates"],
  ["transport_rates", "Transport Rates"],
  ["live_gds", "Live GDS"],
]

const SUPPLY_ROLE_OPTIONS: ReadonlyArray<{
  value: SupplyRoleLevel
  label: string
}> = [
  { value: "direct", label: "Direct" },
  { value: "consolidator", label: "Consolidator" },
  { value: "reseller", label: "Reseller" },
  { value: "none", label: "None" },
]

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`
}

function formatDurationRemaining(untilIso: string | null, nowMs: number): string {
  if (!untilIso) return "Active"
  const targetMs = new Date(untilIso).getTime()
  if (Number.isNaN(targetMs)) return "Active"
  const diffMin = Math.ceil((targetMs - nowMs) / 60_000)
  if (diffMin <= 0) return "Expiring"
  if (diffMin >= 60) {
    const hrs = Math.floor(diffMin / 60)
    const mins = diffMin % 60
    return `${hrs}h ${mins}m left`
  }
  return `${diffMin}m left`
}

function formatTimestampShort(iso: string | null): string {
  if (!iso) return "Never"
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
}

function formatMarkupSummary(mode: MarkupMode, value: number): string {
  if (mode === "percent") return `${value}%`
  return formatPkr(value)
}

function getHealthBadgeMeta(state: DaemonHealthState): {
  label: string
  className: string
} {
  switch (state) {
    case "healthy":
      return {
        label: "Healthy",
        className:
          "border-status-success-border bg-status-success-bg text-status-success",
      }
    case "cooldown":
      return {
        label: "Cooldown",
        className:
          "border-status-danger-border bg-status-danger-bg text-status-danger",
      }
    case "lease_busy":
      return {
        label: "Lease Busy",
        className: "border-status-info-border bg-status-info-bg text-status-info",
      }
    case "degraded":
      return {
        label: "Degraded",
        className:
          "border-status-warning-border bg-status-warning-bg text-status-warning",
      }
    case "unseeded":
      return {
        label: "Unseeded",
        className: "border-border bg-muted text-muted-foreground",
      }
    default:
      return {
        label: "Paused",
        className: "border-border bg-secondary text-muted-foreground",
      }
  }
}

// ==========================================
// CLEAR COOLDOWN DIALOG BODY
// ==========================================

function ClearCooldownFormBody({
  daemon,
  onCleared,
  onClose,
}: {
  daemon: DaemonHealthCard
  onCleared: () => void
  onClose: () => void
}) {
  const [reason, setReason] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!daemon.supplierId) {
      setError("Supplier is not seeded in the database yet.")
      return
    }
    if (reason.trim().length < 3) {
      setError("Provide a short reason (at least 3 characters).")
      return
    }
    setSaving(true)
    try {
      const res = await clearSupplierCooldownAction({
        supplierId: daemon.supplierId,
        reason: reason.trim(),
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onCleared()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Clearing the circuit-breaker cooldown for {daemon.displayName} (
        <span className="font-mono">:{daemon.port}</span>) allows the next
        scheduled drip tick to resume immediately.
      </p>
      {daemon.cooldownReason && (
        <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
          <ShieldAlert aria-hidden="true" />
          <AlertTitle>Current cooldown reason</AlertTitle>
          <AlertDescription className="text-status-warning">
            {daemon.cooldownReason}
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="clear-cooldown-reason">
            Operator reason (recorded in audit log)
          </FieldLabel>
          <Input
            id="clear-cooldown-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Vendor portal restored and verified"
            minLength={3}
            maxLength={200}
            required
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          Clear Cooldown
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// SUPPLIER SYNC POLICY DIALOG BODY
// ==========================================

function SupplierPolicyFormBody({
  daemon,
  onSaved,
  onClose,
}: {
  daemon: DaemonHealthCard
  onSaved: () => void
  onClose: () => void
}) {
  const [isActive, setIsActive] = React.useState(daemon.isActive)
  const [autoPublishPackages, setAutoPublishPackages] = React.useState(
    daemon.autoPublishPackages
  )
  const [autoPublishTickets, setAutoPublishTickets] = React.useState(
    daemon.autoPublishTickets
  )
  const [commissionDeductionPkr, setCommissionDeductionPkr] = React.useState(
    String(daemon.commissionDeductionPkr)
  )
  const [ticketUmrahCommission, setTicketUmrahCommission] = React.useState(
    String(daemon.ticketUmrahCommissionDeductionPkr)
  )
  const [ticketOtherCommission, setTicketOtherCommission] = React.useState(
    String(daemon.ticketOtherCommissionDeductionPkr)
  )
  const [umrahMarkupMode, setUmrahMarkupMode] = React.useState<MarkupMode>(
    daemon.umrahMarkupMode
  )
  const [umrahMarkupValue, setUmrahMarkupValue] = React.useState(
    String(daemon.umrahMarkupValue)
  )
  const [ticketMarkupMode, setTicketMarkupMode] = React.useState<MarkupMode>(
    daemon.ticketMarkupMode
  )
  const [ticketMarkupValue, setTicketMarkupValue] = React.useState(
    String(daemon.ticketMarkupValue)
  )
  const [maxCallsPerHour, setMaxCallsPerHour] = React.useState(
    String(daemon.maxCallsPerHour)
  )
  const [verticalRoles, setVerticalRoles] =
    React.useState<SupplyRoleByVerticalJson>(() => ({
      ...daemon.supplyRoleByVertical,
    }))
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!daemon.supplierId) {
      setError("Supplier must be seeded in PostgreSQL before saving policy.")
      return
    }
    setSaving(true)
    try {
      const res = await updateSupplierSyncPolicyAction({
        supplierId: daemon.supplierId,
        isActive,
        autoPublishPackages,
        autoPublishTickets,
        commissionDeductionPkr: Number.parseInt(commissionDeductionPkr, 10) || 0,
        ticketUmrahCommissionDeductionPkr:
          Number.parseInt(ticketUmrahCommission, 10) || 0,
        ticketOtherCommissionDeductionPkr:
          Number.parseInt(ticketOtherCommission, 10) || 0,
        umrahMarkupMode,
        umrahMarkupValue: Number.parseInt(umrahMarkupValue, 10) || 0,
        ticketMarkupMode,
        ticketMarkupValue: Number.parseInt(ticketMarkupValue, 10) || 0,
        maxCallsPerHour: Number.parseInt(maxCallsPerHour, 10) || 15,
        supplyRoleByVerticalJson: verticalRoles,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onSaved()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field
            orientation="horizontal"
            className="items-center justify-between rounded-lg border border-border px-3 py-2"
          >
            <FieldLabel htmlFor="pol-active">Daemon active</FieldLabel>
            <Switch
              id="pol-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </Field>
          <Field
            orientation="horizontal"
            className="items-center justify-between rounded-lg border border-border px-3 py-2"
          >
            <FieldLabel htmlFor="pol-auto-pkg">Auto-pub pkgs</FieldLabel>
            <Switch
              id="pol-auto-pkg"
              checked={autoPublishPackages}
              onCheckedChange={setAutoPublishPackages}
            />
          </Field>
          <Field
            orientation="horizontal"
            className="items-center justify-between rounded-lg border border-border px-3 py-2"
          >
            <FieldLabel htmlFor="pol-auto-tkt">Auto-pub tickets</FieldLabel>
            <Switch
              id="pol-auto-tkt"
              checked={autoPublishTickets}
              onCheckedChange={setAutoPublishTickets}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="pol-max-hr">
              D-17 max calls per hour (1 to 60)
            </FieldLabel>
            <Input
              id="pol-max-hr"
              type="number"
              min={1}
              max={60}
              value={maxCallsPerHour}
              onChange={(e) => setMaxCallsPerHour(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="pol-comm-pkg">
              Umrah package commission deduction (PKR)
            </FieldLabel>
            <Input
              id="pol-comm-pkg"
              type="number"
              min={0}
              value={commissionDeductionPkr}
              onChange={(e) => setCommissionDeductionPkr(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="pol-comm-tu">
              Umrah ticket commission deduction (PKR)
            </FieldLabel>
            <Input
              id="pol-comm-tu"
              type="number"
              min={0}
              value={ticketUmrahCommission}
              onChange={(e) => setTicketUmrahCommission(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="pol-comm-to">
              Other ticket commission deduction (PKR)
            </FieldLabel>
            <Input
              id="pol-comm-to"
              type="number"
              min={0}
              value={ticketOtherCommission}
              onChange={(e) => setTicketOtherCommission(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field>
            <FieldLabel htmlFor="pol-um-mode">Umrah markup mode</FieldLabel>
            <Select
              value={umrahMarkupMode}
              onValueChange={(v) =>
                setUmrahMarkupMode(v === "percent" ? "percent" : "fixed_pkr")
              }
            >
              <SelectTrigger
                id="pol-um-mode"
                aria-label="Umrah markup mode"
                className="w-full"
              >
                <SelectValue>
                  {umrahMarkupMode === "percent" ? "Percent" : "Fixed PKR"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="fixed_pkr">Fixed PKR</SelectItem>
                  <SelectItem value="percent">Percent</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="pol-um-val">Umrah markup</FieldLabel>
            <Input
              id="pol-um-val"
              type="number"
              min={0}
              value={umrahMarkupValue}
              onChange={(e) => setUmrahMarkupValue(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="pol-tk-mode">Ticket markup mode</FieldLabel>
            <Select
              value={ticketMarkupMode}
              onValueChange={(v) =>
                setTicketMarkupMode(v === "percent" ? "percent" : "fixed_pkr")
              }
            >
              <SelectTrigger
                id="pol-tk-mode"
                aria-label="Ticket markup mode"
                className="w-full"
              >
                <SelectValue>
                  {ticketMarkupMode === "percent" ? "Percent" : "Fixed PKR"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="fixed_pkr">Fixed PKR</SelectItem>
                  <SelectItem value="percent">Percent</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="pol-tk-val">Ticket markup</FieldLabel>
            <Input
              id="pol-tk-val"
              type="number"
              min={0}
              value={ticketMarkupValue}
              onChange={(e) => setTicketMarkupValue(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-foreground">
            Per-vertical supply role matrix
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {VERTICAL_LABELS.map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
              >
                <label
                  htmlFor={`pol-role-${key}`}
                  className="text-xs text-foreground"
                >
                  {label}
                </label>
                <Select
                  value={verticalRoles[key]}
                  onValueChange={(v) => {
                    if (
                      v === "direct" ||
                      v === "consolidator" ||
                      v === "reseller" ||
                      v === "none"
                    ) {
                      setVerticalRoles((prev) => ({ ...prev, [key]: v }))
                    }
                  }}
                >
                  <SelectTrigger
                    id={`pol-role-${key}`}
                    aria-label={`${label} supply role`}
                    size="sm"
                    className="w-32"
                  >
                    <SelectValue>
                      {SUPPLY_ROLE_OPTIONS.find(
                        (opt) => opt.value === verticalRoles[key]
                      )?.label ?? verticalRoles[key]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {SUPPLY_ROLE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </div>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          Save Supplier Policy
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// MAIN 12-DAEMON SYNC CONTROL PLANE CLIENT
// ==========================================

export function SyncControlPlaneClient({
  initialData,
  initialNowMs,
}: SyncControlPlaneClientProps) {
  const router = useRouter()
  const { showWholesale, setClientSafeMode } = useClientSafeMode()

  // Global sync settings form state
  const [globalEnabled, setGlobalEnabled] = React.useState(
    initialData.globalSettings.globalEnabled
  )
  const [windowStartPkt, setWindowStartPkt] = React.useState(
    initialData.globalSettings.windowStartPkt
  )
  const [windowEndPkt, setWindowEndPkt] = React.useState(
    initialData.globalSettings.windowEndPkt
  )
  const [cadenceMinutes, setCadenceMinutes] = React.useState(
    String(initialData.globalSettings.cadenceMinutes)
  )
  const [dropBreakerRatio, setDropBreakerRatio] = React.useState(
    String(initialData.globalSettings.dropBreakerRatio)
  )
  const [dropBreakerConfirmations, setDropBreakerConfirmations] =
    React.useState(String(initialData.globalSettings.dropBreakerConfirmations))
  const [savingGlobal, setSavingGlobal] = React.useState(false)

  const [banner, setBanner] = React.useState<{
    kind: "success" | "error"
    text: string
  } | null>(null)
  const [busyItemId, setBusyItemId] = React.useState<string | null>(null)
  const [resolvedItemIds, setResolvedItemIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [resolvedStagedItemIds, setResolvedStagedItemIds] = React.useState<
    Set<string>
  >(() => new Set())

  // Unkeyed dialogs
  const [policyDaemon, setPolicyDaemon] =
    React.useState<DaemonHealthCard | null>(null)
  const [policyOpen, setPolicyOpen] = React.useState(false)
  const [policySession, setPolicySession] = React.useState(0)

  const [cooldownDaemon, setCooldownDaemon] =
    React.useState<DaemonHealthCard | null>(null)
  const [cooldownOpen, setCooldownOpen] = React.useState(false)
  const [cooldownSession, setCooldownSession] = React.useState(0)

  // Privacy curtain (`UX-RT-01`)
  if (!showWholesale) {
    return (
      <Card className="border border-gold-border bg-card shadow-none">
        <CardContent className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full border border-gold-border bg-accent text-gold-text">
            <EyeOff className="size-5" aria-hidden="true" />
          </div>
          <div className="flex max-w-md flex-col gap-1.5">
            <h1 className="font-heading text-xl font-bold text-foreground">
              Client-Safe Mode Is Active
            </h1>
            <p className="text-sm text-muted-foreground">
              Client-Safe Mode is active: B2B supplier daemon metrics,
              commissions, and wallet credits are hidden.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setClientSafeMode(false)}
            className="whitespace-nowrap"
          >
            <Eye data-icon="inline-start" aria-hidden="true" />
            Disable Client-Safe Mode
          </Button>
        </CardContent>
      </Card>
    )
  }

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    setBanner(null)
    setSavingGlobal(true)
    try {
      const res = await updateGlobalSyncSettingsAction({
        globalEnabled,
        windowStartPkt: windowStartPkt.trim(),
        windowEndPkt: windowEndPkt.trim(),
        cadenceMinutes: Number.parseInt(cadenceMinutes, 10) || 45,
        dropBreakerRatio: Number.parseFloat(dropBreakerRatio) || 0.5,
        dropBreakerConfirmations:
          Number.parseInt(dropBreakerConfirmations, 10) || 2,
      })
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error })
        return
      }
      setBanner({
        kind: "success",
        text: res.data.globalEnabled
          ? "Global scheduled drip sync enabled."
          : "Global sync paused (safe default).",
      })
      router.refresh()
    } finally {
      setSavingGlobal(false)
    }
  }

  const handlePublishStagedItem = async (item: StagedSyncItemView) => {
    setBusyItemId(item.id)
    setBanner(null)
    try {
      const res =
        item.itemKind === "umrah_package"
          ? await curateAndPublishStagedFlightGroupAction({
              syncItemIds: [item.id],
              isActive: true,
              isFeatured: false,
            })
          : await publishStagedGroupTicketsAction({
              syncItemIds: [item.id],
              isActive: true,
              isFeatured: false,
            })
      if (!res.success) {
        setBanner({ kind: "error", text: res.error })
        return
      }
      setResolvedStagedItemIds((prev) => {
        const next = new Set(prev)
        next.add(item.id)
        return next
      })
      setBanner({ kind: "success", text: "Staged inventory published." })
      router.refresh()
    } finally {
      setBusyItemId(null)
    }
  }

  const handleDismissStagedItem = async (itemId: string) => {
    setBusyItemId(itemId)
    setBanner(null)
    try {
      const res = await dismissVendorSyncItemsAction({ syncItemIds: [itemId] })
      if (!res.success) {
        setBanner({ kind: "error", text: res.error })
        return
      }
      setResolvedStagedItemIds((prev) => {
        const next = new Set(prev)
        next.add(itemId)
        return next
      })
      setBanner({ kind: "success", text: "Staged sync item dismissed." })
      router.refresh()
    } finally {
      setBusyItemId(null)
    }
  }

  const handleResolveQuarantinedItem = async (
    itemId: string,
    resolution: "staged" | "dismissed"
  ) => {
    setBusyItemId(itemId)
    setBanner(null)
    try {
      const res = await resolveQuarantinedSyncItemAction({ itemId, resolution })
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error })
        return
      }
      setResolvedItemIds((prev) => {
        const next = new Set(prev)
        next.add(itemId)
        return next
      })
      if (resolution === "staged") {
        setResolvedStagedItemIds((prev) => {
          if (!prev.has(itemId)) return prev
          const next = new Set(prev)
          next.delete(itemId)
          return next
        })
      }
      setBanner({
        kind: "success",
        text: `Quarantined item marked as ${resolution}.`,
      })
      router.refresh()
    } finally {
      setBusyItemId(null)
    }
  }

  const visibleStagedItems = initialData.stagedItems.filter(
    (item) => !resolvedStagedItemIds.has(item.id)
  )
  const visibleQuarantinedItems = initialData.quarantinedItems.filter(
    (item) => !resolvedItemIds.has(item.id)
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            12-Daemon Sync Control Plane
          </h1>
          <p className="text-sm text-muted-foreground">
            Pure-HTTP MCP daemon telemetry (:8788 to :8799), D-17 rolling hourly
            guards, cooldown controls, and quarantined item review.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.refresh()}
          className="whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          <RefreshCw data-icon="inline-start" aria-hidden="true" />
          Refresh Telemetry
        </Button>
      </div>

      {banner && (
        <Alert
          variant={banner.kind === "error" ? "destructive" : "default"}
          className={cn(
            banner.kind === "success"
              ? "border-status-success-border bg-status-success-bg text-status-success"
              : "border-status-danger-border bg-status-danger-bg text-status-danger"
          )}
        >
          {banner.kind === "success" ? (
            <CheckCircle2 aria-hidden="true" />
          ) : (
            <AlertTriangle aria-hidden="true" />
          )}
          <AlertDescription
            className={cn(
              "flex items-center justify-between gap-3",
              banner.kind === "success"
                ? "text-status-success"
                : "text-status-danger"
            )}
          >
            <span>{banner.text}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setBanner(null)}
              className="whitespace-nowrap"
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Total Daemons
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold text-foreground tabular-nums">
              {initialData.summary.totalDaemons}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Healthy
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold text-status-success tabular-nums">
              {initialData.summary.healthyCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Cooldown / Degraded
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold text-status-danger tabular-nums">
              {initialData.summary.cooldownCount +
                initialData.summary.degradedCount}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="border border-border bg-card shadow-none">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Quarantined Items
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold text-status-warning tabular-nums">
              {visibleQuarantinedItems.length}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card className="col-span-2 border border-border bg-card shadow-none lg:col-span-1">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs text-muted-foreground">
              Wallet Credit Pool
            </CardDescription>
            <CardTitle className="font-mono text-xl font-bold text-gold-text tabular-nums">
              {formatPkr(initialData.summary.totalWalletCreditPkr)}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Global Master Control Card (`vendor_sync_settings`) */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5">
              <CardTitle className="font-heading text-sm font-semibold text-foreground">
                Global Sync Master Control
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Master pause switch, PKT business window, drip cadence, and
                2-scan drop-ratio circuit breaker.
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "w-fit gap-1.5 px-2.5 py-1 text-xs font-semibold",
                globalEnabled
                  ? "border-status-success-border bg-status-success-bg text-status-success"
                  : "border-status-warning-border bg-status-warning-bg text-status-warning"
              )}
            >
              {globalEnabled ? (
                <PlayCircle className="size-3.5" aria-hidden="true" />
              ) : (
                <PauseCircle className="size-3.5" aria-hidden="true" />
              )}
              {globalEnabled
                ? "Active Scheduled Drip"
                : "Paused (Safe Default)"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-4">
          <form
            onSubmit={handleSaveGlobalSettings}
            className="flex flex-col gap-4"
          >
            <FieldGroup>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
                <Field
                  orientation="horizontal"
                  className="items-center justify-between rounded-lg border border-border px-3 py-2 xl:col-span-2"
                >
                  <div className="flex flex-col gap-0.5">
                    <FieldLabel htmlFor="global-sync-switch">
                      Global Sync Switch
                    </FieldLabel>
                    <FieldDescription>
                      {globalEnabled
                        ? "Active Scheduled Drip"
                        : "Paused (Safe Default)"}
                    </FieldDescription>
                  </div>
                  <Switch
                    id="global-sync-switch"
                    checked={globalEnabled}
                    onCheckedChange={setGlobalEnabled}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="sync-win-start">
                    PKT window start
                  </FieldLabel>
                  <Input
                    id="sync-win-start"
                    value={windowStartPkt}
                    onChange={(e) => setWindowStartPkt(e.target.value)}
                    placeholder="09:00"
                    className="font-mono tabular-nums"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="sync-win-end">PKT window end</FieldLabel>
                  <Input
                    id="sync-win-end"
                    value={windowEndPkt}
                    onChange={(e) => setWindowEndPkt(e.target.value)}
                    placeholder="23:00"
                    className="font-mono tabular-nums"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="sync-cadence">Cadence (min)</FieldLabel>
                  <Input
                    id="sync-cadence"
                    type="number"
                    min={15}
                    max={720}
                    value={cadenceMinutes}
                    onChange={(e) => setCadenceMinutes(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                </Field>

                <div className="grid grid-cols-2 gap-2">
                  <Field>
                    <FieldLabel htmlFor="sync-drop-ratio">Drop ratio</FieldLabel>
                    <Input
                      id="sync-drop-ratio"
                      type="number"
                      step="0.05"
                      min="0.1"
                      max="1"
                      value={dropBreakerRatio}
                      onChange={(e) => setDropBreakerRatio(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="sync-drop-conf">Scans</FieldLabel>
                    <Input
                      id="sync-drop-conf"
                      type="number"
                      min={1}
                      max={5}
                      value={dropBreakerConfirmations}
                      onChange={(e) =>
                        setDropBreakerConfirmations(e.target.value)
                      }
                      className="font-mono tabular-nums"
                    />
                  </Field>
                </div>
              </div>
            </FieldGroup>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                Last updated:{" "}
                <span className="font-mono tabular-nums">
                  {formatTimestampShort(
                    initialData.globalSettings.updatedAtIso
                  )}
                </span>
              </span>
              <Button
                type="submit"
                size="sm"
                disabled={savingGlobal}
                className="whitespace-nowrap"
              >
                {savingGlobal && <Spinner data-icon="inline-start" />}
                Save Global Settings
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 12 Pure-HTTP Daemon Status Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {initialData.daemons.map((daemon) => {
          const healthMeta = getHealthBadgeMeta(daemon.healthState)
          const usagePct =
            daemon.maxCallsPerHour > 0
              ? Math.min(
                  100,
                  Math.round(
                    (daemon.rollingHourUsed / daemon.maxCallsPerHour) * 100
                  )
                )
              : 0

          return (
            <Card
              key={daemon.adapter}
              className="flex flex-col border border-border bg-card shadow-none"
            >
              <CardHeader className="border-b border-border pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CardTitle className="font-heading text-sm font-semibold text-foreground">
                        {daemon.displayName}
                      </CardTitle>
                      <Badge
                        variant="outline"
                        className="font-mono text-[11px] tabular-nums"
                      >
                        :{daemon.port}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge variant="outline" className="px-1.5 py-0 text-[11px]">
                        Pure-HTTP
                      </Badge>
                      {daemon.requiresPortal2fa && (
                        <Badge
                          variant="outline"
                          className="border-status-warning-border bg-status-warning-bg px-1.5 py-0 text-[11px] text-status-warning"
                        >
                          2FA
                        </Badge>
                      )}
                      {daemon.autoPublishPackages && (
                        <Badge
                          variant="outline"
                          className="px-1.5 py-0 text-[11px]"
                        >
                          Auto-Pub Pkgs
                        </Badge>
                      )}
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn("shrink-0 text-[11px]", healthMeta.className)}
                  >
                    {healthMeta.label}
                  </Badge>
                </div>

                {daemon.sharedLiveGdsNote && (
                  <div className="mt-2 rounded-md border border-status-info-border bg-status-info-bg px-2.5 py-1.5 text-[11px] font-medium text-status-info">
                    {daemon.sharedLiveGdsNote}
                  </div>
                )}
              </CardHeader>

              <CardContent className="flex flex-1 flex-col gap-3 p-4 text-xs">
                {/* D-17 Rolling Hourly Meter */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      D-17 rolling hourly meter
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {daemon.rollingHourUsed} / {daemon.maxCallsPerHour} req/hr
                    </span>
                  </div>
                  <Progress
                    value={usagePct}
                    aria-label={`${daemon.displayName} rolling hourly rate usage`}
                    className={cn(
                      usagePct >= 90
                        ? "[&_[data-slot=progress-indicator]]:bg-status-danger"
                        : usagePct >= 75
                          ? "[&_[data-slot=progress-indicator]]:bg-status-warning"
                          : ""
                    )}
                  />
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      Daily calls:{" "}
                      <span className="font-mono text-foreground tabular-nums">
                        {daemon.dailyCallCount}
                      </span>
                    </span>
                    <span>
                      Last:{" "}
                      <span className="font-mono tabular-nums">
                        {formatTimestampShort(daemon.lastCallAtIso)}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Active Lease / GDS Yield Indicator */}
                {(daemon.leaseActive || daemon.gdsYieldActive) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {daemon.leaseActive && (
                      <Badge
                        variant="outline"
                        className="gap-1 border-status-info-border bg-status-info-bg text-[11px] text-status-info"
                      >
                        <Lock className="size-3" aria-hidden="true" />
                        Lease: {daemon.inFlightOwner ?? "busy"}
                      </Badge>
                    )}
                    {daemon.gdsYieldActive && (
                      <Badge
                        variant="outline"
                        className="gap-1 border-gold-border bg-accent text-[11px] text-gold-text"
                      >
                        <Activity className="size-3" aria-hidden="true" />
                        GDS yield until{" "}
                        {formatTimestampShort(daemon.activeGdsLockUntilIso)}
                      </Badge>
                    )}
                  </div>
                )}

                {/* Cooldown Banner + 1-Click Clear */}
                {daemon.cooldownActive && (
                  <div className="flex flex-col gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg p-2.5 text-status-danger">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock className="size-3.5" aria-hidden="true" />
                        {formatDurationRemaining(
                          daemon.cooldownUntilIso,
                          initialNowMs
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setCooldownDaemon(daemon)
                          setCooldownSession((s) => s + 1)
                          setCooldownOpen(true)
                        }}
                        className="h-7 whitespace-nowrap border-status-danger-border bg-card text-status-danger hover:bg-status-danger-bg"
                      >
                        Clear Cooldown
                      </Button>
                    </div>
                    {daemon.cooldownReason && (
                      <p className="text-[11px]">{daemon.cooldownReason}</p>
                    )}
                  </div>
                )}

                {/* Latest Run Telemetry */}
                <div className="flex flex-col gap-1 border-t border-border pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Latest run</span>
                    <span className="font-mono text-[11px] text-foreground">
                      {daemon.latestRun ? daemon.latestRun.status : "No runs"}
                    </span>
                  </div>
                  {daemon.latestRun && (
                    <div className="grid grid-cols-4 gap-1 text-[11px] text-muted-foreground">
                      <span>
                        Fetched:{" "}
                        <span className="font-mono text-foreground tabular-nums">
                          {daemon.latestRun.itemsFetched}
                        </span>
                      </span>
                      <span>
                        Pub:{" "}
                        <span className="font-mono text-foreground tabular-nums">
                          {daemon.latestRun.itemsPublished}
                        </span>
                      </span>
                      <span>
                        Staged:{" "}
                        <span className="font-mono text-foreground tabular-nums">
                          {daemon.latestRun.itemsStaged}
                        </span>
                      </span>
                      <span>
                        Quar:{" "}
                        <span className="font-mono text-foreground tabular-nums">
                          {daemon.latestRun.itemsQuarantined}
                        </span>
                      </span>
                    </div>
                  )}
                  {daemon.latestRun?.latestDropRatio !== null &&
                    daemon.latestRun?.latestDropRatio !== undefined && (
                      <div className="text-[11px] text-muted-foreground">
                        2-scan drop ratio:{" "}
                        <span className="font-mono font-semibold text-foreground tabular-nums">
                          {Math.round(daemon.latestRun.latestDropRatio * 100)}%
                        </span>
                      </div>
                    )}
                </div>

                {/* Wallet Credit + Commission/Markup Summary */}
                <div className="mt-auto flex flex-col gap-1.5 border-t border-border pt-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Wallet className="size-3.5" aria-hidden="true" />
                      Wallet credit
                    </span>
                    <span className="font-mono font-semibold text-gold-text tabular-nums">
                      {formatPkr(daemon.walletCreditPkr)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      Pkg comm:{" "}
                      <span className="font-mono text-foreground tabular-nums">
                        {formatPkr(daemon.commissionDeductionPkr)}
                      </span>
                    </span>
                    <span>
                      Markup:{" "}
                      <span className="font-mono text-foreground tabular-nums">
                        {formatMarkupSummary(
                          daemon.umrahMarkupMode,
                          daemon.umrahMarkupValue
                        )}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-muted-foreground">
                      Quarantined:{" "}
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {daemon.quarantinedItemCount}
                      </span>
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!daemon.isSeeded}
                      onClick={() => {
                        setPolicyDaemon(daemon)
                        setPolicySession((s) => s + 1)
                        setPolicyOpen(true)
                      }}
                      className="whitespace-nowrap"
                    >
                      <Settings2 data-icon="inline-start" aria-hidden="true" />
                      Configure Policy
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {/* Staged Sync Items Review Queue */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="font-heading text-sm font-semibold text-foreground">
                Staged Sync Items Review Queue
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Validated vendor inventory awaiting approval before publishing
                live to the storefront.
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className="font-mono text-xs text-foreground tabular-nums"
            >
              {visibleStagedItems.length} staged
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {visibleStagedItems.length === 0 ? (
            <div className="p-10">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CheckCircle2 aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>Staged review queue is clear</EmptyTitle>
                  <EmptyDescription>
                    No staged vendor sync items are waiting to be published.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4">Supplier</TableHead>
                    <TableHead>External Ref</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Title / Flight Group Key</TableHead>
                    <TableHead>Synced At</TableHead>
                    <TableHead className="px-4 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleStagedItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="px-4 text-xs font-medium text-foreground">
                        {item.supplierName}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-foreground">
                        {item.vendorExternalRef}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {item.itemKind === "umrah_package"
                            ? "Umrah Package"
                            : "Group Ticket"}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-xs text-xs">
                        <div className="truncate font-medium text-foreground">
                          {item.title}
                        </div>
                        {item.flightGroupKey && (
                          <div className="truncate font-mono text-[11px] text-muted-foreground">
                            {item.flightGroupKey}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatTimestampShort(item.lastSyncedAtIso)}
                      </TableCell>
                      <TableCell className="px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyItemId === item.id}
                            onClick={() => void handlePublishStagedItem(item)}
                            className="whitespace-nowrap"
                          >
                            {busyItemId === item.id && (
                              <Spinner data-icon="inline-start" />
                            )}
                            Publish
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busyItemId === item.id}
                            onClick={() =>
                              void handleDismissStagedItem(item.id)
                            }
                            className="whitespace-nowrap"
                          >
                            Dismiss
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quarantined Sync Items Review Table */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="font-heading text-sm font-semibold text-foreground">
            Quarantined Sync Items Review Queue
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Items held back by anomaly or tariff checks. Move safe items to
            staged or dismiss stale records.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {visibleQuarantinedItems.length === 0 ? (
            <div className="p-10">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ShieldCheck aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>Quarantine queue is clear</EmptyTitle>
                  <EmptyDescription>
                    No vendor sync items are awaiting quarantine resolution.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-4">Supplier</TableHead>
                    <TableHead>External Ref</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead>Flight Group Key</TableHead>
                    <TableHead>Synced At</TableHead>
                    <TableHead className="px-4 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleQuarantinedItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="px-4 text-xs font-medium text-foreground">
                        {item.supplierName}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-foreground">
                        {item.vendorExternalRef}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {item.itemKind === "umrah_package"
                            ? "Umrah Package"
                            : "Group Ticket"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {item.flightGroupKey ?? "N/A"}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatTimestampShort(item.lastSyncedAtIso)}
                      </TableCell>
                      <TableCell className="px-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyItemId === item.id}
                            onClick={() =>
                              void handleResolveQuarantinedItem(
                                item.id,
                                "staged"
                              )
                            }
                            className="whitespace-nowrap"
                          >
                            Move to Staged
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busyItemId === item.id}
                            onClick={() =>
                              void handleResolveQuarantinedItem(
                                item.id,
                                "dismissed"
                              )
                            }
                            className="whitespace-nowrap"
                          >
                            Dismiss
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Unkeyed Dialog: Clear Cooldown */}
      <Dialog open={cooldownOpen} onOpenChange={setCooldownOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Clear Daemon Cooldown</DialogTitle>
            <DialogDescription>
              Reset the D-17 circuit-breaker timer with an audited reason.
            </DialogDescription>
          </DialogHeader>
          {cooldownDaemon && (
            <ClearCooldownFormBody
              key={`cd-${cooldownDaemon.adapter}-${cooldownSession}`}
              daemon={cooldownDaemon}
              onClose={() => setCooldownOpen(false)}
              onCleared={() => {
                setBanner({
                  kind: "success",
                  text: `Cooldown cleared for ${cooldownDaemon.displayName}.`,
                })
                router.refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Unkeyed Dialog: Configure Supplier Policy */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {policyDaemon
                ? `Configure Policy: ${policyDaemon.displayName}`
                : "Configure Supplier Policy"}
            </DialogTitle>
            <DialogDescription>
              Control auto-publish flags, commissions, markups, D-17 hourly
              caps, and per-vertical supply roles.
            </DialogDescription>
          </DialogHeader>
          {policyDaemon && (
            <SupplierPolicyFormBody
              key={`pol-${policyDaemon.adapter}-${policySession}`}
              daemon={policyDaemon}
              onClose={() => setPolicyOpen(false)}
              onSaved={() => {
                setBanner({
                  kind: "success",
                  text: `Updated sync policy for ${policyDaemon.displayName}.`,
                })
                router.refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
