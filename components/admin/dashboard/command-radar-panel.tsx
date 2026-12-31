"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  FileWarning,
  MessageCircle,
  Percent,
  PlaneTakeoff,
  ShieldAlert,
  Wallet,
} from "lucide-react"

import { acknowledgeFlightScheduleAlertAction } from "@/app/actions/fulfillment-payables"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { TabularPrice } from "@/components/layout/status-badge"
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
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import type { ScheduleSnapshotJson } from "@/db/schema/jsonb-parsers"
import type { CommandRadarData } from "@/lib/domain/v2-admin-ops"
import { cn } from "@/lib/utils"

export interface CommandRadarPanelProps {
  data: CommandRadarData
  isSuperAdmin: boolean
  initialNowMs: number
}

const LINE_KIND_LABELS: Record<string, string> = {
  umrah_package: "Umrah Package",
  flight_group: "Flight Group",
  flight_gds: "Live GDS",
  hotel_makkah: "Hotel Makkah",
  hotel_madinah: "Hotel Madinah",
  visa: "Visa",
  transport: "Transport",
  ziyarat: "Ziyarat",
}

function formatScheduleSnapshot(snap: ScheduleSnapshotJson): string {
  const parts: string[] = []
  if (snap.outboundFlightNumber) parts.push(snap.outboundFlightNumber)
  if (snap.departureDate) parts.push(snap.departureDate)
  if (snap.outboundTime) {
    parts.push(
      snap.outboundArrivalTime
        ? `${snap.outboundTime} to ${snap.outboundArrivalTime}`
        : snap.outboundTime
    )
  }
  return parts.length > 0 ? parts.join(", ") : "Schedule updated"
}

function formatHoldRemaining(iso: string, nowMs: number): {
  label: string
  isExpired: boolean
  isCritical: boolean
} {
  const targetMs = Date.parse(iso)
  if (Number.isNaN(targetMs)) {
    return { label: "Invalid expiry", isExpired: false, isCritical: false }
  }
  const diffHours = (targetMs - nowMs) / 3_600_000
  if (diffHours <= 0) {
    const overdue = Math.abs(diffHours)
    const label =
      overdue >= 24
        ? `Expired ${Math.floor(overdue / 24)}d ago`
        : overdue >= 1
          ? `Expired ${overdue.toFixed(1)}h ago`
          : `Expired ${Math.max(1, Math.round(overdue * 60))}m ago`
    return { label, isExpired: true, isCritical: true }
  }
  if (diffHours < 1) {
    return {
      label: `${Math.max(1, Math.round(diffHours * 60))}m left`,
      isExpired: false,
      isCritical: true,
    }
  }
  if (diffHours < 24) {
    return {
      label: `${diffHours.toFixed(1)}h left`,
      isExpired: false,
      isCritical: diffHours <= 6,
    }
  }
  const days = Math.floor(diffHours / 24)
  const remHours = Math.round(diffHours - days * 24)
  return {
    label: remHours > 0 ? `${days}d ${remHours}h left` : `${days}d left`,
    isExpired: false,
    isCritical: false,
  }
}

export function CommandRadarPanel({
  data,
  isSuperAdmin,
  initialNowMs,
}: CommandRadarPanelProps) {
  const router = useRouter()
  const { showWholesale: contextShowWholesale } = useClientSafeMode()
  const showWholesale = isSuperAdmin && contextShowWholesale

  const [nowMs, setNowMs] = React.useState(initialNowMs)
  const [dismissedAlertIds, setDismissedAlertIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [pendingAlertId, setPendingAlertId] = React.useState<string | null>(null)

  React.useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now())
    }, 60_000)
    return () => window.clearInterval(id)
  }, [])

  const activeScheduleAlerts = React.useMemo(
    () => data.scheduleAlerts.filter((a) => !dismissedAlertIds.has(a.id)),
    [data.scheduleAlerts, dismissedAlertIds]
  )

  const pendingDiscounts = showWholesale ? (data.pendingDiscounts ?? []) : []
  const supplierSummary = showWholesale ? data.supplierSummary : undefined

  const totalUrgentCount =
    activeScheduleAlerts.length +
    data.expiringHolds.length +
    data.overdueBalances.length +
    data.passportAlerts.length +
    data.unverifiedPaymentCount +
    pendingDiscounts.length

  const handleAcknowledgeAlert = async (
    alertId: string,
    markCustomersNotified: boolean
  ) => {
    setPendingAlertId(alertId)
    try {
      const result = await acknowledgeFlightScheduleAlertAction({
        alertId,
        markCustomersNotified,
      })
      if (!result.ok) {
        toast.add({
          title: "Acknowledgement failed",
          description: result.error,
          type: "error",
        })
        return
      }
      setDismissedAlertIds((prev) => {
        const next = new Set(prev)
        next.add(alertId)
        return next
      })
      toast.add({
        title: markCustomersNotified
          ? "Alert acknowledged and marked notified"
          : "Schedule alert acknowledged",
        type: "success",
      })
      router.refresh()
    } catch {
      toast.add({
        title: "Network error",
        description: "Unable to acknowledge alert right now. Please retry.",
        type: "error",
      })
    } finally {
      setPendingAlertId(null)
    }
  }

  if (totalUrgentCount === 0) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-status-success-border bg-status-success-bg px-4 py-3 text-sm text-status-success"
      >
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span className="font-semibold">
            All clear: 0 urgent radar alerts
          </span>
          <span className="hidden text-xs text-status-success/90 sm:inline">
            No unacknowledged schedule changes, expiring holds, overdue balances,
            or 180d passport flags.
          </span>
        </div>

        {showWholesale && supplierSummary && (
          <Button
            variant="outline"
            size="xs"
            className="whitespace-nowrap border-status-success-border bg-card text-foreground hover:bg-secondary"
            render={<Link href="/admin/desk/payables" />}
            nativeButton={false}
          >
            <Wallet data-icon="inline-start" aria-hidden="true" />
            <span>
              Payables:{" "}
              <TabularPrice amount={supplierSummary.totalPayableDuePkr} />
            </span>
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
        )}
      </div>
    )
  }

  return (
    <Card className="border-border bg-card shadow-xs">
      <CardHeader className="border-b border-border/80 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-status-warning-border bg-status-warning-bg text-status-warning">
              <BellRing className="size-4" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="font-heading text-base font-bold text-foreground">
                Command Radar
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Live departure risks, airline schedule changes, expiring holds,
                and document compliance flags.
              </CardDescription>
            </div>
          </div>

          <Badge
            variant="outline"
            className="border-status-warning-border bg-status-warning-bg text-status-warning tabular-nums"
          >
            {totalUrgentCount} Active{" "}
            {totalUrgentCount === 1 ? "Alert" : "Alerts"}
          </Badge>
        </div>

        {/* Priority Action Strip */}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              activeScheduleAlerts.length > 0
                ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                : "border-border bg-secondary/40 text-muted-foreground"
            )}
          >
            <span className="truncate font-medium">Schedule Alerts</span>
            <span className="font-bold tabular-nums">
              {activeScheduleAlerts.length}
            </span>
          </div>

          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              data.expiringHolds.length > 0
                ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                : "border-border bg-secondary/40 text-muted-foreground"
            )}
          >
            <span className="truncate font-medium">Expiring Holds</span>
            <span className="font-bold tabular-nums">
              {data.expiringHolds.length}
            </span>
          </div>

          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              data.overdueBalances.length > 0
                ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                : "border-border bg-secondary/40 text-muted-foreground"
            )}
          >
            <span className="truncate font-medium">Overdue Balances</span>
            <span className="font-bold tabular-nums">
              {data.overdueBalances.length}
            </span>
          </div>

          <div
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
              data.passportAlerts.length > 0
                ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                : "border-border bg-secondary/40 text-muted-foreground"
            )}
          >
            <span className="truncate font-medium">180d Passports</span>
            <span className="font-bold tabular-nums">
              {data.passportAlerts.length}
            </span>
          </div>

          <Link
            href="/admin/desk?tab=pipeline"
            className={cn(
              "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              data.unverifiedPaymentCount > 0
                ? "border-status-info-border bg-status-info-bg text-status-info"
                : "border-border bg-secondary/40 text-muted-foreground"
            )}
          >
            <span className="truncate font-medium">Unverified Receipts</span>
            <span className="font-bold tabular-nums">
              {data.unverifiedPaymentCount}
            </span>
          </Link>

          {showWholesale && (
            <Link
              href="/admin/desk/quotes?tab=discounts"
              className={cn(
                "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors hover:border-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                pendingDiscounts.length > 0
                  ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                  : "border-border bg-secondary/40 text-muted-foreground"
              )}
            >
              <span className="truncate font-medium">Pending Discounts</span>
              <span className="font-bold tabular-nums">
                {pendingDiscounts.length}
              </span>
            </Link>
          )}
        </div>

        {showWholesale && supplierSummary && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Wallet
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>Supplier Payables Due:</span>
                <TabularPrice
                  amount={supplierSummary.totalPayableDuePkr}
                  className="font-bold text-foreground"
                />
                <span className="text-muted-foreground tabular-nums">
                  ({supplierSummary.unpaidLineCount} open)
                </span>
              </span>

              {supplierSummary.unallocatedWalletCreditPkr > 0 && (
                <span className="flex items-center gap-1.5 text-status-success">
                  <span>Unallocated Wallet Credit:</span>
                  <TabularPrice
                    amount={supplierSummary.unallocatedWalletCreditPkr}
                    className="font-semibold"
                  />
                  <span className="tabular-nums">
                    ({supplierSummary.activeWalletTransferCount} active)
                  </span>
                </span>
              )}
            </div>

            <Button
              variant="outline"
              size="xs"
              className="whitespace-nowrap bg-card"
              render={<Link href="/admin/desk/payables" />}
              nativeButton={false}
            >
              <span>Open Supplier Payables</span>
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </div>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-5 pt-4">
        {/* 1. Airline Schedule Change Alerts (SAER-WIN-01) */}
        {activeScheduleAlerts.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <PlaneTakeoff
                className="size-4 text-status-danger"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-foreground">
                Airline Schedule Change Alerts
              </h3>
              <Badge
                variant="outline"
                className="border-status-danger-border bg-status-danger-bg text-status-danger tabular-nums"
              >
                {activeScheduleAlerts.length}
              </Badge>
            </div>

            <div className="flex flex-col gap-2.5">
              {activeScheduleAlerts.map((alertItem) => {
                const isBusy = pendingAlertId === alertItem.id
                return (
                  <Alert
                    key={alertItem.id}
                    variant="destructive"
                    className="flex flex-col gap-3 border-status-warning-border bg-status-warning-bg p-3.5 text-status-warning"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <AlertTitle className="flex items-center gap-1.5 text-xs font-semibold text-status-danger">
                          <AlertTriangle
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Flight schedule changed: notify pilgrims</span>
                        </AlertTitle>
                        <AlertDescription className="flex flex-col gap-0.5 text-xs text-foreground">
                          <span>
                            Previous:{" "}
                            <span className="font-mono font-medium tabular-nums">
                              {formatScheduleSnapshot(alertItem.oldSchedule)}
                            </span>
                          </span>
                          <span>
                            Updated:{" "}
                            <span className="font-mono font-semibold text-status-danger tabular-nums">
                              {formatScheduleSnapshot(alertItem.newSchedule)}
                            </span>
                          </span>
                        </AlertDescription>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={isBusy}
                          onClick={() =>
                            handleAcknowledgeAlert(alertItem.id, false)
                          }
                          className="whitespace-nowrap border-status-warning-border bg-card text-foreground hover:bg-secondary"
                        >
                          {isBusy ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <Check
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                          )}
                          <span>Acknowledge</span>
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          disabled={isBusy}
                          onClick={() =>
                            handleAcknowledgeAlert(alertItem.id, true)
                          }
                          className="whitespace-nowrap"
                        >
                          {isBusy ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <CheckCircle2
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                          )}
                          <span>Mark Notified</span>
                        </Button>
                      </div>
                    </div>

                    {alertItem.affectedApplications.length > 0 && (
                      <div className="flex flex-col divide-y divide-status-warning-border/50 border-t border-status-warning-border/60 pt-2">
                        {alertItem.affectedApplications.map((app) => (
                          <div
                            key={app.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={`/admin/applications/${app.id}`}
                                className="font-mono font-bold text-primary hover:underline"
                              >
                                {app.referenceNumber}
                              </Link>
                              <span
                                dir="auto"
                                className="font-medium text-foreground"
                              >
                                {app.customerName}
                              </span>
                            </div>

                            <Button
                              variant="outline"
                              size="xs"
                              className="whitespace-nowrap border-status-success-border bg-card text-status-success hover:bg-status-success-bg"
                              render={
                                <a
                                  href={app.waMeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                />
                              }
                              nativeButton={false}
                            >
                              <MessageCircle
                                data-icon="inline-start"
                                aria-hidden="true"
                              />
                              <span>WhatsApp Notify</span>
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Alert>
                )
              })}
            </div>
          </section>
        )}

        {/* 2. Expiring Supplier Holds (RT-04) */}
        {data.expiringHolds.length > 0 && (
          <section className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-status-warning" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-foreground">
                Expiring Supplier Holds
              </h3>
              <Badge
                variant="outline"
                className="border-status-warning-border bg-status-warning-bg text-status-warning tabular-nums"
              >
                {data.expiringHolds.length}
              </Badge>
            </div>

            <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
              {data.expiringHolds.map((hold) => {
                const timing = formatHoldRemaining(hold.holdExpiresAtIso, nowMs)
                return (
                  <div
                    key={hold.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-card px-3 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/applications/${hold.applicationId}`}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {hold.referenceNumber}
                      </Link>
                      <Badge
                        variant="outline"
                        className="border-border bg-secondary text-foreground"
                      >
                        {LINE_KIND_LABELS[hold.lineKind] ?? hold.lineKind}
                      </Badge>
                      <span className="min-w-0 truncate text-foreground">
                        {hold.description}
                      </span>
                      {hold.seatFulfillmentMode === "prepaid_unheld" && (
                        <Badge
                          variant="outline"
                          className="border-status-warning-border bg-status-warning-bg text-status-warning"
                        >
                          <ShieldAlert aria-hidden="true" />
                          <span>Unheld: confirm before paying</span>
                        </Badge>
                      )}
                      {showWholesale && hold.supplierName && (
                        <span className="text-muted-foreground">
                          Supplier: {hold.supplierName}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      {showWholesale &&
                        typeof hold.balanceDuePkr === "number" && (
                          <TabularPrice
                            amount={hold.balanceDuePkr}
                            className="font-semibold text-foreground"
                          />
                        )}
                      <Badge
                        variant="outline"
                        className={cn(
                          "tabular-nums",
                          timing.isExpired
                            ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                            : timing.isCritical
                              ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                              : "border-status-info-border bg-status-info-bg text-status-info"
                        )}
                      >
                        {timing.label}
                      </Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* 3. Lower Grid: Overdue Balances (RT-15), 180d Passport Flags (RT-14), Pending Discounts (D-09) */}
        {(data.overdueBalances.length > 0 ||
          data.passportAlerts.length > 0 ||
          pendingDiscounts.length > 0) && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Overdue Customer Balances */}
            {data.overdueBalances.length > 0 && (
              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Wallet
                    className="size-4 text-status-warning"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-foreground">
                    Overdue Customer Balances
                  </h3>
                  <Badge
                    variant="outline"
                    className="border-status-warning-border bg-status-warning-bg text-status-warning tabular-nums"
                  >
                    {data.overdueBalances.length}
                  </Badge>
                </div>

                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {data.overdueBalances.map((item) => (
                    <div
                      key={item.applicationId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-card px-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/applications/${item.applicationId}`}
                            className="font-mono font-bold text-primary hover:underline"
                          >
                            {item.referenceNumber}
                          </Link>
                          <span
                            dir="auto"
                            className="truncate font-medium text-foreground"
                          >
                            {item.customerName}
                          </span>
                          <Badge
                            variant="outline"
                            className={
                              item.isPastDue
                                ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                                : "border-status-warning-border bg-status-warning-bg text-status-warning"
                            }
                          >
                            {item.isPastDue ? "Past Due" : "Due Soon"}
                          </Badge>
                        </div>
                        <span className="text-muted-foreground tabular-nums">
                          Due:{" "}
                          {item.nextPaymentDueDate ??
                            item.ksaArrivalDate ??
                            "Pending"}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <TabularPrice
                          amount={item.balanceDuePkr}
                          className="font-bold text-foreground"
                        />
                        <Button
                          variant="outline"
                          size="xs"
                          className="whitespace-nowrap border-status-success-border bg-card text-status-success hover:bg-status-success-bg"
                          render={
                            <a
                              href={item.waMeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                            />
                          }
                          nativeButton={false}
                        >
                          <MessageCircle
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          <span>Remind</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 180d Passport Expiry Warnings */}
            {data.passportAlerts.length > 0 && (
              <section className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <FileWarning
                    className="size-4 text-status-danger"
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-semibold text-foreground">
                    180d Passport Expiry Warnings
                  </h3>
                  <Badge
                    variant="outline"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger tabular-nums"
                  >
                    {data.passportAlerts.length}
                  </Badge>
                </div>

                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {data.passportAlerts.map((item) => (
                    <div
                      key={item.travellerId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-card px-3 py-2.5 text-xs"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/applications/${item.applicationId}`}
                            className="font-mono font-bold text-primary hover:underline"
                          >
                            {item.referenceNumber}
                          </Link>
                          <span
                            dir="auto"
                            className="truncate font-medium text-foreground"
                          >
                            {item.fullName || "Unnamed Traveller"}
                          </span>
                        </div>
                        <span className="text-muted-foreground tabular-nums">
                          Expiry: {item.passportExpiryDate} (travel anchor{" "}
                          {item.anchorDateIso})
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={cn(
                            "tabular-nums",
                            item.status === "expired"
                              ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                              : "border-status-warning-border bg-status-warning-bg text-status-warning"
                          )}
                        >
                          {item.status === "expired"
                            ? "Expired"
                            : `${item.daysRemaining ?? 0}d left`}
                        </Badge>
                        {item.expiryOverrideByStaff && (
                          <Badge
                            variant="outline"
                            className="border-border bg-secondary text-muted-foreground"
                          >
                            Override
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Pending Discount Approvals (D-09, super_admin && !clientSafeMode ONLY) */}
            {showWholesale && pendingDiscounts.length > 0 && (
              <section className="flex flex-col gap-2 lg:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Percent
                      className="size-4 text-status-warning"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-foreground">
                      Pending Discount Approvals
                    </h3>
                    <Badge
                      variant="outline"
                      className="border-status-warning-border bg-status-warning-bg text-status-warning tabular-nums"
                    >
                      {pendingDiscounts.length}
                    </Badge>
                  </div>

                  <Button
                    variant="outline"
                    size="xs"
                    className="whitespace-nowrap"
                    render={<Link href="/admin/desk/quotes?tab=discounts" />}
                    nativeButton={false}
                  >
                    <span>Review All</span>
                    <ArrowRight data-icon="inline-end" aria-hidden="true" />
                  </Button>
                </div>

                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border">
                  {pendingDiscounts.map((quote) => (
                    <div
                      key={quote.quoteId}
                      className="flex flex-wrap items-center justify-between gap-2 bg-card px-3 py-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-primary">
                          {quote.quoteCode}
                        </span>
                        <span
                          dir="auto"
                          className="font-medium text-foreground"
                        >
                          {quote.customerName}
                        </span>
                        <span className="text-muted-foreground">
                          {quote.title}
                        </span>
                        <Badge
                          variant="outline"
                          className="border-status-warning-border bg-status-warning-bg text-status-warning tabular-nums"
                        >
                          {quote.flaggedOptionCount} below floor
                        </Badge>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="text-muted-foreground">
                          Max shortfall:{" "}
                          <TabularPrice
                            amount={quote.maxShortfallPkr}
                            className="font-semibold text-status-danger"
                          />
                        </span>
                        <Button
                          variant="outline"
                          size="xs"
                          className="whitespace-nowrap"
                          render={
                            <Link href="/admin/desk/quotes?tab=discounts" />
                          }
                          nativeButton={false}
                        >
                          <span>Review</span>
                          <ArrowRight
                            data-icon="inline-end"
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
