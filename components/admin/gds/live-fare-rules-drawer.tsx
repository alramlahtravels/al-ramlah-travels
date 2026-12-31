"use client"

import * as React from "react"
import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react"

import { fetchLiveGdsFareRulesAction } from "@/app/actions/live-gds"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { GdsFareRulesJson } from "@/db/schema/jsonb-parsers"
import type {
  LiveGdsFareRulesLookup,
  LiveGdsFareRulesResponse,
} from "@/lib/gds/types"

export interface LiveFareRulesDrawerProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly lookup: LiveGdsFareRulesLookup | null
  readonly airlineLabel?: string
  readonly routeLabel?: string
  readonly brandLabel?: string | null
  readonly onRulesLoaded?: (
    lookup: LiveGdsFareRulesLookup,
    rulesJson: GdsFareRulesJson
  ) => void
}

type RulesLoadState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "loaded"; readonly data: LiveGdsFareRulesResponse }
  | { readonly status: "error"; readonly message: string }

function makeLookupKey(lookup: LiveGdsFareRulesLookup | null): string {
  if (!lookup) return "empty"
  return `${lookup.countId}-${lookup.bin}-${lookup.itIdx}-${lookup.fareId}`
}

function formatBooleanRule(
  value: boolean | null | undefined,
  yesLabel: string,
  noLabel: string
): { label: string; className: string } {
  if (value === true) {
    return {
      label: yesLabel,
      className:
        "border-status-success-border bg-status-success-bg text-status-success",
    }
  }
  if (value === false) {
    return {
      label: noLabel,
      className:
        "border-status-danger-border bg-status-danger-bg text-status-danger",
    }
  }
  return {
    label: "Check rules",
    className:
      "border-status-warning-border bg-status-warning-bg text-status-warning",
  }
}

function FareRulesDrawerBody({
  lookup,
  onRulesLoaded,
}: {
  readonly lookup: LiveGdsFareRulesLookup
  readonly onRulesLoaded?: (
    lookup: LiveGdsFareRulesLookup,
    rulesJson: GdsFareRulesJson
  ) => void
}) {
  const [state, setState] = React.useState<RulesLoadState>({
    status: "loading",
  })
  const [isRefreshing, setIsRefreshing] = React.useState(false)
  const onRulesLoadedRef = React.useRef(onRulesLoaded)

  React.useEffect(() => {
    onRulesLoadedRef.current = onRulesLoaded
  }, [onRulesLoaded])

  React.useEffect(() => {
    let cancelled = false
    fetchLiveGdsFareRulesAction({
      countId: lookup.countId,
      bin: lookup.bin,
      itIdx: lookup.itIdx,
      fareId: lookup.fareId,
      forceLive: false,
    })
      .then((res) => {
        if (cancelled) return
        if (!res.ok) {
          setState({ status: "error", message: res.error })
          return
        }
        setState({ status: "loaded", data: res.data })
        if (!res.data.unavailableReason) {
          onRulesLoadedRef.current?.(lookup, res.data.fareRulesJson)
        }
      })
      .catch(() => {
        if (cancelled) return
        setState({
          status: "error",
          message: "Unable to load live fare rules right now.",
        })
      })

    return () => {
      cancelled = true
    }
  }, [lookup])

  const handleRefresh = async () => {
    setIsRefreshing(true)
    try {
      const res = await fetchLiveGdsFareRulesAction({
        countId: lookup.countId,
        bin: lookup.bin,
        itIdx: lookup.itIdx,
        fareId: lookup.fareId,
        forceLive: true,
      })
      if (!res.ok) {
        setState({ status: "error", message: res.error })
      } else {
        setState({ status: "loaded", data: res.data })
        if (!res.data.unavailableReason) {
          onRulesLoadedRef.current?.(lookup, res.data.fareRulesJson)
        }
      }
    } catch {
      setState({
        status: "error",
        message: "Unable to refresh live fare rules right now.",
      })
    } finally {
      setIsRefreshing(false)
    }
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        {state.status === "loading" && (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-secondary/50 px-4 py-12 text-sm text-muted-foreground">
            <Spinner />
            <span>Fetching live fare rules from airline feed…</span>
          </div>
        )}

        {state.status === "error" && (
          <Alert variant="destructive" className="border-status-danger-border bg-status-danger-bg text-status-danger">
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>Fare rules unavailable</AlertTitle>
            <AlertDescription className="text-status-danger">
              {state.message}
            </AlertDescription>
          </Alert>
        )}

        {state.status === "loaded" && (
          <>
            {state.data.unavailableReason && (
              <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                <AlertTriangle aria-hidden="true" />
                <AlertTitle>Live rules could not be retrieved</AlertTitle>
                <AlertDescription className="text-status-warning">
                  {state.data.unavailableReason}
                </AlertDescription>
              </Alert>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const badge = formatBooleanRule(
                  state.data.fareRulesJson.refundable,
                  "Refundable",
                  "Non-refundable"
                )
                return (
                  <Badge variant="outline" className={badge.className}>
                    {badge.label}
                  </Badge>
                )
              })()}
              {(() => {
                const badge = formatBooleanRule(
                  state.data.fareRulesJson.changeable,
                  "Changeable",
                  "No changes"
                )
                return (
                  <Badge variant="outline" className={badge.className}>
                    {badge.label}
                  </Badge>
                )
              })()}
              {state.data.fareRulesJson.noShowAllowed !== null &&
                state.data.fareRulesJson.noShowAllowed !== undefined && (
                  <Badge
                    variant="outline"
                    className={
                      state.data.fareRulesJson.noShowAllowed
                        ? "border-status-info-border bg-status-info-bg text-status-info"
                        : "border-status-warning-border bg-status-warning-bg text-status-warning"
                    }
                  >
                    {state.data.fareRulesJson.noShowAllowed
                      ? "No-show permitted"
                      : "No-show restricted"}
                  </Badge>
                )}
              {state.data.isNdc === true && (
                <Badge
                  variant="outline"
                  className="border-gold-border bg-accent text-accent-foreground"
                >
                  NDC fare
                </Badge>
              )}
            </div>

            {(state.data.fareRulesJson.changePenaltyPkr !== null &&
              state.data.fareRulesJson.changePenaltyPkr !== undefined) ||
            (state.data.fareRulesJson.refundPenaltyPkr !== null &&
              state.data.fareRulesJson.refundPenaltyPkr !== undefined) ? (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-secondary/40 p-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    Change penalty
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {typeof state.data.fareRulesJson.changePenaltyPkr ===
                    "number"
                      ? `PKR ${state.data.fareRulesJson.changePenaltyPkr.toLocaleString("en-US")}`
                      : "See rules"}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-muted-foreground">
                    Refund penalty
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                    {typeof state.data.fareRulesJson.refundPenaltyPkr ===
                    "number"
                      ? `PKR ${state.data.fareRulesJson.refundPenaltyPkr.toLocaleString("en-US")}`
                      : "See rules"}
                  </span>
                </div>
              </div>
            ) : null}

            {state.data.penalties.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="font-heading text-sm font-semibold text-foreground">
                  Before and after departure penalties
                </h3>
                <div className="rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs font-medium text-muted-foreground">
                          Rule
                        </TableHead>
                        <TableHead className="text-xs font-medium text-muted-foreground">
                          Phase
                        </TableHead>
                        <TableHead className="text-right text-xs font-medium text-muted-foreground">
                          Charge
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.data.penalties.map((penalty, idx) => (
                        <TableRow key={`${penalty.label}-${idx}`}>
                          <TableCell className="text-xs font-medium whitespace-normal text-foreground">
                            {penalty.label}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {penalty.phase ?? "Anytime"}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                            {penalty.amountText}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </section>
            )}

            {state.data.baggageText.length > 0 && (
              <section className="flex flex-col gap-1.5">
                <h3 className="font-heading text-sm font-semibold text-foreground">
                  Baggage allowance
                </h3>
                <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3 text-xs text-foreground">
                  {state.data.baggageText.map((item, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {item}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {(state.data.brands.length > 0 ||
              state.data.fareBasis.length > 0 ||
              state.data.rbds.length > 0) && (
              <section className="flex flex-col gap-2">
                <h3 className="font-heading text-sm font-semibold text-foreground">
                  Fare basis and booking classes
                </h3>
                <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 text-xs">
                  {state.data.brands.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted-foreground">Brands:</span>
                      {state.data.brands.map((brand) => (
                        <Badge key={brand} variant="secondary">
                          {brand}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {state.data.fareBasis.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted-foreground">Fare basis:</span>
                      {state.data.fareBasis.map((code) => (
                        <Badge
                          key={code}
                          variant="outline"
                          className="font-mono tabular-nums"
                        >
                          {code}
                        </Badge>
                      ))}
                    </div>
                  )}
                  {state.data.rbds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-muted-foreground">RBD:</span>
                      {state.data.rbds.map((rbd) => (
                        <Badge
                          key={rbd}
                          variant="outline"
                          className="font-mono tabular-nums"
                        >
                          {rbd}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {state.data.fareRulesJson.rulesText && (
              <section className="flex flex-col gap-1.5">
                <h3 className="font-heading text-sm font-semibold text-foreground">
                  Airline fare conditions
                </h3>
                <pre className="max-h-72 overflow-y-auto rounded-lg border border-border bg-secondary/40 p-3 font-sans text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                  {state.data.fareRulesJson.rulesText}
                </pre>
              </section>
            )}

            <p className="text-xs text-muted-foreground">
              Captured{" "}
              <span className="font-mono tabular-nums">
                {new Date(state.data.capturedAtIso).toLocaleString("en-PK")}
              </span>
            </p>
          </>
        )}
      </div>

      <Separator />
      <SheetFooter className="flex-row items-center justify-end gap-2 bg-muted/40">
        <Button
          type="button"
          variant="outline"
          onClick={handleRefresh}
          disabled={isRefreshing || state.status === "loading"}
          className="active:opacity-90 disabled:opacity-50"
        >
          {isRefreshing ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
          )}
          Refresh Live Rules
        </Button>
      </SheetFooter>
    </>
  )
}

export function LiveFareRulesDrawer({
  open,
  onOpenChange,
  lookup,
  airlineLabel,
  routeLabel,
  brandLabel,
  onRulesLoaded,
}: LiveFareRulesDrawerProps) {
  const lookupKey = makeLookupKey(lookup)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden bg-card p-0 sm:max-w-lg"
      >
        <SheetHeader className="border-b border-border p-4 pr-12">
          <SheetTitle className="font-heading text-base font-semibold text-foreground">
            Live Fare Rules
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {[airlineLabel, routeLabel, brandLabel].filter(Boolean).join(" - ") ||
              "Review airline change, refund, and baggage conditions before quoting."}
          </SheetDescription>
        </SheetHeader>

        {lookup ? (
          <FareRulesDrawerBody
            key={lookupKey}
            lookup={lookup}
            onRulesLoaded={onRulesLoaded}
          />
        ) : (
          <div className="p-6 text-sm text-muted-foreground">
            Select a fare with live rules lookup to view conditions.
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
