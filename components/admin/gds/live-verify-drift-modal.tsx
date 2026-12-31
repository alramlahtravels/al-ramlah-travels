"use client"

import * as React from "react"
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  ShieldAlert,
} from "lucide-react"

import { verifyLiveInventoryOfferAction } from "@/app/actions/live-gds"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { McpDaemonAdapter } from "@/lib/gds/types"
import type {
  LiveVerifyRoomTier,
  RedactedLiveVerifyResult,
} from "@/lib/v2-engine/live-verify"

export interface VerifyModalTarget {
  readonly label: string
  readonly targetKind: "umrah_package_option" | "group_ticket"
  readonly recordId?: string
  readonly roomTier?: LiveVerifyRoomTier
  readonly tolerancePkr?: number
  readonly adapter?: McpDaemonAdapter
  readonly vendorExternalRef?: string
  readonly pkgCode?: string
  readonly ticketCode?: string
  readonly flightNumber?: string
  readonly departureDate?: string
  readonly originCode?: string
  readonly destinationCode?: string
  readonly snapshotNetPkr?: number
  readonly snapshotRetailPkr?: number | null
  readonly snapshotSeats?: number | null
}

export interface LiveVerifyDriftModalProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly isSuperAdmin: boolean
  readonly clientSafeMode?: boolean
  readonly target: VerifyModalTarget | null
  readonly onVerified?: (result: RedactedLiveVerifyResult) => void
}

type VerifyState =
  | { readonly status: "loading" }
  | { readonly status: "done"; readonly result: RedactedLiveVerifyResult }
  | { readonly status: "error"; readonly message: string }

function formatPkr(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "-"
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function makeTargetKey(target: VerifyModalTarget | null): string {
  if (!target) return "empty"
  return [
    target.targetKind,
    target.recordId ?? "adhoc",
    target.roomTier ?? "",
    target.adapter ?? "",
    target.vendorExternalRef ?? "",
    target.ticketCode ?? "",
  ].join("|")
}

function renderStatusBadge(result: RedactedLiveVerifyResult) {
  switch (result.status) {
    case "verified_unchanged":
      return (
        <Badge
          variant="outline"
          className="border-status-success-border bg-status-success-bg text-status-success"
        >
          <CheckCircle2 data-icon="inline-start" aria-hidden="true" />
          Verified unchanged
        </Badge>
      )
    case "sold_out":
      return (
        <Badge
          variant="outline"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <ShieldAlert data-icon="inline-start" aria-hidden="true" />
          Sold out
        </Badge>
      )
    case "price_changed":
      return (
        <Badge
          variant="outline"
          className="border-status-warning-border bg-status-warning-bg text-status-warning"
        >
          <AlertTriangle data-icon="inline-start" aria-hidden="true" />
          Price changed
        </Badge>
      )
    case "seats_changed":
      return (
        <Badge
          variant="outline"
          className="border-status-warning-border bg-status-warning-bg text-status-warning"
        >
          <AlertTriangle data-icon="inline-start" aria-hidden="true" />
          Seats changed
        </Badge>
      )
    case "not_found":
      return (
        <Badge
          variant="outline"
          className="border-status-warning-border bg-status-warning-bg text-status-warning"
        >
          <AlertTriangle data-icon="inline-start" aria-hidden="true" />
          Not found live
        </Badge>
      )
    default:
      return (
        <Badge variant="secondary">
          <Info data-icon="inline-start" aria-hidden="true" />
          Unavailable
        </Badge>
      )
  }
}

function VerifyModalBody({
  target,
  isSuperAdmin,
  clientSafeMode,
  onVerified,
}: {
  readonly target: VerifyModalTarget
  readonly isSuperAdmin: boolean
  readonly clientSafeMode: boolean
  readonly onVerified?: (result: RedactedLiveVerifyResult) => void
}) {
  const [state, setState] = React.useState<VerifyState>({ status: "loading" })
  const [isReverifying, setIsReverifying] = React.useState(false)
  const onVerifiedRef = React.useRef(onVerified)

  React.useEffect(() => {
    onVerifiedRef.current = onVerified
  }, [onVerified])

  const buildPayload = React.useCallback(
    () => ({
      targetKind: target.targetKind,
      ...(target.recordId ? { recordId: target.recordId } : {}),
      ...(target.roomTier ? { roomTier: target.roomTier } : {}),
      tolerancePkr: target.tolerancePkr ?? 0,
      ...(target.recordId
        ? {}
        : {
            adapter: target.adapter,
            vendorExternalRef: target.vendorExternalRef,
            pkgCode: target.pkgCode,
            ticketCode: target.ticketCode,
            flightNumber: target.flightNumber,
            departureDate: target.departureDate,
            originCode: target.originCode,
            destinationCode: target.destinationCode,
            snapshotNetPkr: target.snapshotNetPkr,
            snapshotRetailPkr: target.snapshotRetailPkr,
            snapshotSeats: target.snapshotSeats,
          }),
    }),
    [target]
  )

  React.useEffect(() => {
    let cancelled = false
    verifyLiveInventoryOfferAction(buildPayload())
      .then((res) => {
        if (cancelled) return
        if (!res.ok) {
          setState({ status: "error", message: res.error })
          return
        }
        setState({ status: "done", result: res.data })
        onVerifiedRef.current?.(res.data)
      })
      .catch(() => {
        if (cancelled) return
        setState({
          status: "error",
          message: "Live verification failed unexpectedly. Please try again.",
        })
      })

    return () => {
      cancelled = true
    }
  }, [buildPayload])

  const handleReverify = async () => {
    setIsReverifying(true)
    try {
      const res = await verifyLiveInventoryOfferAction(buildPayload())
      if (!res.ok) {
        setState({ status: "error", message: res.error })
      } else {
        setState({ status: "done", result: res.data })
        onVerifiedRef.current?.(res.data)
      }
    } catch {
      setState({
        status: "error",
        message: "Live verification failed unexpectedly. Please try again.",
      })
    } finally {
      setIsReverifying(false)
    }
  }

  const showWholesale =
    isSuperAdmin &&
    !clientSafeMode &&
    state.status === "done" &&
    !state.result.redacted

  return (
    <>
      <div className="flex flex-col gap-4 py-1">
        {state.status === "loading" && (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-secondary/50 px-4 py-10 text-sm text-muted-foreground">
            <Spinner />
            <span>Checking live seat count and tariff with supplier…</span>
          </div>
        )}

        {state.status === "error" && (
          <Alert
            variant="destructive"
            className="border-status-danger-border bg-status-danger-bg text-status-danger"
          >
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>Verification failed</AlertTitle>
            <AlertDescription className="text-status-danger">
              {state.message}
            </AlertDescription>
          </Alert>
        )}

        {state.status === "done" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {renderStatusBadge(state.result)}
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {new Date(state.result.verifiedAtIso).toLocaleTimeString(
                  "en-PK"
                )}
              </span>
            </div>

            {showWholesale && !state.result.redacted && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant="outline">
                  {state.result.supplierName ?? state.result.adapter}
                </Badge>
                {state.result.matchedRef && (
                  <span>
                    Ref:{" "}
                    <span className="font-mono tabular-nums">
                      {state.result.matchedRef}
                    </span>
                  </span>
                )}
              </div>
            )}

            <div className="rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Metric
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Was
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Now
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Delta
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-xs font-medium text-foreground">
                      Retail fare
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {formatPkr(state.result.snapshotRetailPkr)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                      {formatPkr(state.result.liveSuggestedRetailPkr)}
                    </TableCell>
                    <TableCell className="text-right">
                      {typeof state.result.retailDriftPkr === "number" ? (
                        <Badge
                          variant="outline"
                          className={
                            state.result.retailDriftPkr > 0
                              ? "border-status-danger-border bg-status-danger-bg font-mono tabular-nums text-status-danger"
                              : state.result.retailDriftPkr < 0
                                ? "border-status-success-border bg-status-success-bg font-mono tabular-nums text-status-success"
                                : "font-mono tabular-nums text-muted-foreground"
                          }
                        >
                          {state.result.retailDriftPkr > 0 ? "+" : ""}
                          {formatPkr(state.result.retailDriftPkr)}
                        </Badge>
                      ) : (
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          -
                        </span>
                      )}
                    </TableCell>
                  </TableRow>

                  <TableRow>
                    <TableCell className="text-xs font-medium text-foreground">
                      Seats available
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {state.result.snapshotSeats ?? "-"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                      {state.result.soldOut ? (
                        <Badge
                          variant="outline"
                          className="border-status-danger-border bg-status-danger-bg font-mono tabular-nums text-status-danger"
                        >
                          0 (Sold out)
                        </Badge>
                      ) : (
                        (state.result.liveSeats ?? "-")
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {typeof state.result.seatsDelta === "number" ? (
                        <Badge
                          variant="outline"
                          className={
                            state.result.seatsDelta < 0
                              ? "border-status-warning-border bg-status-warning-bg font-mono tabular-nums text-status-warning"
                              : state.result.seatsDelta > 0
                                ? "border-status-success-border bg-status-success-bg font-mono tabular-nums text-status-success"
                                : "font-mono tabular-nums text-muted-foreground"
                          }
                        >
                          {state.result.seatsDelta > 0 ? "+" : ""}
                          {state.result.seatsDelta}
                        </Badge>
                      ) : (
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          -
                        </span>
                      )}
                    </TableCell>
                  </TableRow>

                  {showWholesale && !state.result.redacted && (
                    <TableRow className="bg-secondary/30">
                      <TableCell className="text-xs font-medium text-foreground">
                        Wholesale net (internal)
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {formatPkr(state.result.snapshotNetPkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                        {formatPkr(state.result.liveNetPkr)}
                      </TableCell>
                      <TableCell className="text-right">
                        {typeof state.result.netDriftPkr === "number" ? (
                          <Badge
                            variant="outline"
                            className={
                              state.result.netDriftPkr > 0
                                ? "border-status-danger-border bg-status-danger-bg font-mono tabular-nums text-status-danger"
                                : state.result.netDriftPkr < 0
                                  ? "border-status-success-border bg-status-success-bg font-mono tabular-nums text-status-success"
                                  : "font-mono tabular-nums text-muted-foreground"
                            }
                          >
                            {state.result.netDriftPkr > 0 ? "+" : ""}
                            {formatPkr(state.result.netDriftPkr)}
                            {typeof state.result.netDriftPercent === "number"
                              ? ` (${state.result.netDriftPercent > 0 ? "+" : ""}${state.result.netDriftPercent.toFixed(1)}%)`
                              : ""}
                          </Badge>
                        ) : (
                          <span className="font-mono text-xs tabular-nums text-muted-foreground">
                            -
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {state.result.reason && (
              <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                <AlertTriangle aria-hidden="true" />
                <AlertTitle>Check details</AlertTitle>
                <AlertDescription className="text-status-warning">
                  {state.result.reason}
                </AlertDescription>
              </Alert>
            )}

            {state.result.advisories.length > 0 && (
              <div className="flex flex-col gap-2">
                {state.result.advisories.map((adv, idx) => (
                  <Alert
                    key={`${adv.code}-${idx}`}
                    className={
                      adv.severity === "danger"
                        ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                        : adv.severity === "warning"
                          ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                          : "border-status-info-border bg-status-info-bg text-status-info"
                    }
                  >
                    {adv.severity === "danger" ? (
                      <ShieldAlert aria-hidden="true" />
                    ) : adv.severity === "warning" ? (
                      <AlertTriangle aria-hidden="true" />
                    ) : (
                      <Info aria-hidden="true" />
                    )}
                    <AlertDescription
                      className={
                        adv.severity === "danger"
                          ? "text-status-danger"
                          : adv.severity === "warning"
                            ? "text-status-warning"
                            : "text-status-info"
                      }
                    >
                      {adv.message}
                    </AlertDescription>
                  </Alert>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={handleReverify}
          disabled={isReverifying || state.status === "loading"}
        >
          {isReverifying ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
          )}
          Re-Verify Live
        </Button>
        <DialogClose render={<Button type="button" variant="default" />}>
          Close
        </DialogClose>
      </DialogFooter>
    </>
  )
}

export function LiveVerifyDriftModal({
  open,
  onOpenChange,
  isSuperAdmin,
  clientSafeMode = false,
  target,
  onVerified,
}: LiveVerifyDriftModalProps) {
  const targetKey = makeTargetKey(target)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-heading text-base font-semibold text-foreground">
            Live Seat and Price Verification
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {target
              ? `Was vs Now live comparison for ${target.label}.`
              : "Compare quoted snapshot pricing and seats against the live supplier feed."}
          </DialogDescription>
        </DialogHeader>

        {target ? (
          <VerifyModalBody
            key={targetKey}
            target={target}
            isSuperAdmin={isSuperAdmin}
            clientSafeMode={clientSafeMode}
            onVerified={onVerified}
          />
        ) : (
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="default" />}>
              Close
            </DialogClose>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
