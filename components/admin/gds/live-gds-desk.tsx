"use client"

import * as React from "react"
import {
  AlertTriangle,
  BookmarkCheck,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  EyeOff,
  FileText,
  Plane,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react"

import {
  fetchLiveGdsCalendarAction,
  saveLiveGdsQuoteAction,
  searchLiveGdsFlightsAction,
  type SavedLiveGdsQuoteSummary,
} from "@/app/actions/live-gds"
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type {
  FlightSegmentJson,
  GdsFareRulesJson,
} from "@/db/schema/jsonb-parsers"
import type { CabinClass } from "@/db/schema/shared-enums"
import type {
  LiveGdsCalendarResponse,
  LiveGdsEngineStatusCode,
  LiveGdsFareRulesLookup,
  LiveGdsOffer,
  LiveGdsOfferBase,
  LiveGdsTripType,
  RedactedLiveGdsSearchResponse,
} from "@/lib/gds/types"
import { cn } from "@/lib/utils"
import { LiveFareRulesDrawer } from "./live-fare-rules-drawer"

export interface LiveGdsDeskProps {
  readonly isSuperAdmin: boolean
  readonly initialNowMs: number
  readonly onSelectForQuote?: (savedQuote: SavedLiveGdsQuoteSummary) => void
  readonly recentSavedQuotes?: readonly SavedLiveGdsQuoteSummary[]
}

const ORIGIN_PRESETS = ["LHE", "ISB", "KHI", "MUX", "PEW", "SKT", "LYP"] as const
const DEST_PRESETS = ["JED", "MED", "RUH", "DXB"] as const

const CABIN_LABELS: Readonly<Record<CabinClass, string>> = {
  economy: "Economy",
  premium_economy: "Premium Economy",
  business: "Business",
  first: "First Class",
}

const STOP_FILTER_LABELS: Readonly<Record<string, string>> = {
  any: "Any stops",
  "0": "Non-stop",
  "1": "Up to 1 stop",
  "2": "Up to 2 stops",
}

const STALE_QUOTE_THRESHOLD_MS = 30 * 60 * 1_000

interface LegDraft {
  readonly from: string
  readonly to: string
  readonly date: string
}

interface ActiveRulesDrawerState {
  readonly open: boolean
  readonly lookup: LiveGdsFareRulesLookup | null
  readonly airlineLabel: string
  readonly routeLabel: string
  readonly brandLabel: string | null
}

function addDaysIso(baseMs: number, offsetDays: number): string {
  const date = new Date(baseMs + offsetDays * 86_400_000)
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function formatPkr(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "-"
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function formatDuration(mins: number | null | undefined): string {
  if (typeof mins !== "number" || !Number.isFinite(mins) || mins <= 0) return "-"
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

function formatStopsLabel(stops: number): string {
  if (stops <= 0) return "Direct"
  if (stops === 1) return "1 stop"
  return `${stops} stops`
}

function isFullOffer(
  offer: LiveGdsOfferBase | LiveGdsOffer
): offer is LiveGdsOffer {
  return "netPayablePkr" in offer && "providerAdapter" in offer
}

function engineStatusBadgeClass(status: LiveGdsEngineStatusCode): string {
  switch (status) {
    case "ok":
      return "border-status-success-border bg-status-success-bg text-status-success"
    case "cooldown":
    case "timeout":
      return "border-status-warning-border bg-status-warning-bg text-status-warning"
    case "error":
      return "border-status-danger-border bg-status-danger-bg text-status-danger"
    default:
      return "border-border bg-secondary text-muted-foreground"
  }
}

function engineStatusText(status: LiveGdsEngineStatusCode): string {
  switch (status) {
    case "ok":
      return "OK"
    case "cooldown":
      return "Cooldown"
    case "timeout":
      return "Timeout"
    case "offline":
      return "Offline"
    case "skipped":
      return "Skipped"
    case "error":
      return "Error"
  }
}

function formatElapsedLabel(ms: number): string {
  const safeMs = Math.max(0, ms)
  const mins = Math.floor(safeMs / 60_000)
  if (mins < 1) return "Just now"
  if (mins === 1) return "1 min ago"
  return `${mins} mins ago`
}

function makeLookupKey(lookup: LiveGdsFareRulesLookup): string {
  return `${lookup.countId}-${lookup.bin}-${lookup.itIdx}-${lookup.fareId}`
}

function summarizeLeg(segments: readonly FlightSegmentJson[]): {
  readonly depCode: string
  readonly depTime: string
  readonly depDate: string
  readonly arrCode: string
  readonly arrTime: string
  readonly nextDay: boolean
  readonly flightNos: string
} | null {
  if (segments.length === 0) return null
  const first = segments[0]!
  const last = segments[segments.length - 1]!
  return {
    depCode: first.originCode,
    depTime: first.departureTime ?? "--:--",
    depDate: first.departureDate,
    arrCode: last.destinationCode,
    arrTime: last.arrivalTime ?? "--:--",
    nextDay: Boolean(last.arrivesNextDay),
    flightNos: segments.map((s) => s.flightNumber).join(" / "),
  }
}

function CalendarFareStrip({
  calendar,
  selectedDate,
  onSelectDate,
  onClose,
}: {
  readonly calendar: LiveGdsCalendarResponse
  readonly selectedDate: string
  readonly onSelectDate: (isoDate: string) => void
  readonly onClose: () => void
}) {
  const entries = Object.entries(calendar.fares).sort(([a], [b]) =>
    a.localeCompare(b)
  )

  return (
    <Card className="border border-border bg-card shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <div className="flex flex-col gap-0.5">
          <CardTitle className="font-heading text-sm font-semibold text-foreground">
            31-Day Fare Strip ({calendar.origin} to {calendar.destination})
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Month {calendar.month}
            {calendar.minPricePkr
              ? ` | Lowest fare ${formatPkr(calendar.minPricePkr)}`
              : ""}
          </CardDescription>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Hide strip
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {calendar.unavailableReason && (
          <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
            <AlertTriangle aria-hidden="true" />
            <AlertDescription className="text-status-warning">
              {calendar.unavailableReason}
            </AlertDescription>
          </Alert>
        )}

        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No calendar fares returned for this month.
          </p>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-2">
            {entries.map(([isoDate, pricePkr]) => {
              const isCheapest =
                calendar.minPricePkr !== null &&
                pricePkr === calendar.minPricePkr
              const isSelected = isoDate === selectedDate
              return (
                <button
                  key={isoDate}
                  type="button"
                  onClick={() => onSelectDate(isoDate)}
                  className={cn(
                    "flex shrink-0 cursor-pointer flex-col items-center gap-1 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : isCheapest
                        ? "border-status-success-border bg-status-success-bg text-status-success hover:bg-status-success-bg/80"
                        : "border-border bg-card text-foreground hover:bg-muted"
                  )}
                >
                  <span className="font-mono text-xs tabular-nums">
                    {isoDate.slice(5)}
                  </span>
                  <span className="inline-flex items-baseline gap-0.5 text-xs font-semibold">
                    <span className="font-mono tabular-nums">
                      {Math.round(pricePkr / 1000)}
                    </span>
                    <span>k</span>
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function FlightResultRow({
  offer,
  showWholesale,
  loadedRules,
  onOpenRules,
  onSavedQuote,
}: {
  readonly offer: LiveGdsOfferBase | LiveGdsOffer
  readonly showWholesale: boolean
  readonly loadedRules?: GdsFareRulesJson
  readonly onOpenRules: (offer: LiveGdsOfferBase | LiveGdsOffer) => void
  readonly onSavedQuote: (saved: SavedLiveGdsQuoteSummary) => void
}) {
  const [showCompare, setShowCompare] = React.useState(false)
  const [saveOpen, setSaveOpen] = React.useState(false)
  const [retailInput, setRetailInput] = React.useState(
    String(offer.suggestedRetailPkr)
  )
  const [holdPnr, setHoldPnr] = React.useState("")
  const [isSaving, setIsSaving] = React.useState(false)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [needsBelowMarginConfirm, setNeedsBelowMarginConfirm] =
    React.useState(false)
  const [savedSuccessId, setSavedSuccessId] = React.useState<string | null>(
    null
  )

  const outbound = summarizeLeg(offer.segmentsJson.outbound)
  const ret = summarizeLeg(offer.segmentsJson.return)
  const full = showWholesale && isFullOffer(offer) ? offer : null
  const baggageText =
    offer.baggageJson.label ??
    offer.baggageJson.outbound ??
    (offer.baggageJson.handCarryKg
      ? `Hand carry ${offer.baggageJson.handCarryKg} kg`
      : "Check baggage")

  const handleSave = async (allowBelowMinMargin: boolean) => {
    setSaveError(null)
    const parsedRetail = Number.parseInt(retailInput.replace(/,/g, ""), 10)
    if (!Number.isFinite(parsedRetail) || parsedRetail < 0) {
      setSaveError("Enter a valid non-negative PKR retail fare.")
      return
    }

    setIsSaving(true)
    try {
      const res = await saveLiveGdsQuoteAction({
        offerToken: offer.offerToken,
        suggestedRetailPkr: parsedRetail,
        allowBelowMinMargin,
        ...(loadedRules ? { fareRulesOverride: loadedRules } : {}),
        ...(holdPnr.trim() ? { holdPnr: holdPnr.trim() } : {}),
      })
      if (!res.ok) {
        if (res.requiresBelowMarginConfirm) {
          setNeedsBelowMarginConfirm(true)
        }
        setSaveError(res.error)
        return
      }
      setNeedsBelowMarginConfirm(false)
      setSaveOpen(false)
      setSavedSuccessId(res.data.id)
      onSavedQuote(res.data)
    } catch {
      setSaveError("Unable to save quote right now. Please try again.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
        {/* Flight Identity + Itinerary */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-sm font-semibold text-foreground">
              {offer.airlineName}
            </span>
            <Badge variant="outline" className="font-mono tabular-nums">
              {offer.airlineIata}
            </Badge>
            {offer.source && (
              <Badge
                variant="outline"
                className={
                  offer.source === "ndc"
                    ? "border-gold-border bg-accent text-accent-foreground"
                    : "border-status-info-border bg-status-info-bg text-status-info"
                }
              >
                {offer.source.toUpperCase()}
              </Badge>
            )}
            <Badge variant="secondary">{CABIN_LABELS[offer.cabinClass]}</Badge>
            {offer.brand && <Badge variant="outline">{offer.brand}</Badge>}
            {offer.holdTtlMinutes && (
              <Badge
                variant="outline"
                className="border-status-info-border bg-status-info-bg font-mono tabular-nums text-status-info"
              >
                {offer.holdTtlMinutes}m hold
              </Badge>
            )}
            {offer.portalLabelMismatched && (
              <Badge
                variant="outline"
                className="border-status-warning-border bg-status-warning-bg text-status-warning"
              >
                Verify cabin/baggage
              </Badge>
            )}
          </div>

          {/* Segments */}
          <div className="flex flex-col gap-2">
            {outbound && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="min-w-20 font-mono text-muted-foreground tabular-nums">
                  {outbound.flightNos}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {outbound.depCode} {outbound.depTime}
                  </span>
                  <span className="text-muted-foreground">to</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {outbound.arrCode} {outbound.arrTime}
                    {outbound.nextDay ? " (+1d)" : ""}
                  </span>
                </div>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {outbound.depDate}
                </span>
                <span className="text-muted-foreground">
                  {formatStopsLabel(offer.totalStops)}
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {formatDuration(offer.totalDurationMins)}
                </span>
              </div>
            )}
            {ret && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="min-w-20 font-mono text-muted-foreground tabular-nums">
                  {ret.flightNos}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {ret.depCode} {ret.depTime}
                  </span>
                  <span className="text-muted-foreground">to</span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {ret.arrCode} {ret.arrTime}
                    {ret.nextDay ? " (+1d)" : ""}
                  </span>
                </div>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {ret.depDate}
                </span>
                <span className="text-muted-foreground">Return leg</span>
              </div>
            )}
          </div>

          {/* Baggage, Refundability & Super-Admin Wholesale Metadata */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="outline" className="font-normal text-muted-foreground">
              Baggage: {baggageText}
            </Badge>
            <Badge
              variant="outline"
              className={
                offer.refundable === true
                  ? "border-status-success-border bg-status-success-bg text-status-success"
                  : offer.refundable === false
                    ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                    : "border-status-warning-border bg-status-warning-bg text-status-warning"
              }
            >
              {offer.refundable === true
                ? "Refundable"
                : offer.refundable === false
                  ? "Non-refundable"
                  : "Check rules"}
            </Badge>
            {full && (
              <>
                <Badge
                  variant="outline"
                  className="border-gold-border bg-accent text-accent-foreground"
                >
                  {full.providerLabel}
                  {full.providerTag ? ` (${full.providerTag})` : ""}
                </Badge>
                {full.commissionDeductionPkr > 0 && (
                  <Badge
                    variant="outline"
                    className="border-status-success-border bg-status-success-bg font-mono tabular-nums text-status-success"
                  >
                    -{full.commissionPercent}% {offer.airlineIata} (-
                    {formatPkr(full.commissionDeductionPkr)})
                  </Badge>
                )}
                {full.cheapestEngineSavingsPkr &&
                  full.cheapestEngineSavingsPkr > 0 && (
                    <Badge
                      variant="outline"
                      className="border-status-success-border bg-status-success-bg font-mono tabular-nums text-status-success"
                    >
                      Save {formatPkr(full.cheapestEngineSavingsPkr)} vs
                      runner-up
                    </Badge>
                  )}
              </>
            )}
          </div>
        </div>

        {/* Price & Row Actions */}
        <div className="flex shrink-0 flex-col items-start justify-between gap-3 border-t border-border pt-3 lg:min-w-60 lg:items-end lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
          <div className="flex flex-col items-start gap-0.5 lg:items-end">
            <span className="text-xs text-muted-foreground">Retail fare</span>
            <span className="font-mono text-lg font-bold tabular-nums text-foreground">
              {formatPkr(offer.suggestedRetailPkr)}
            </span>
            {full && (
              <div className="flex flex-col items-start gap-0.5 text-xs lg:items-end">
                <span className="text-muted-foreground">
                  Net:{" "}
                  <span className="font-mono tabular-nums">
                    {formatPkr(full.netPayablePkr)}
                  </span>
                </span>
                <span className="font-medium text-gold-text">
                  Margin:{" "}
                  <span className="font-mono tabular-nums">
                    {formatPkr(full.marginPkr)}
                  </span>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            {offer.fareRulesLookup && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenRules(offer)}
              >
                <FileText data-icon="inline-start" aria-hidden="true" />
                Fare Rules
              </Button>
            )}
            <Button
              type="button"
              variant={savedSuccessId ? "secondary" : "default"}
              size="sm"
              onClick={() => {
                setSaveOpen((prev) => !prev)
                setSaveError(null)
              }}
            >
              <BookmarkCheck data-icon="inline-start" aria-hidden="true" />
              {savedSuccessId ? "Saved" : "Save Quote"}
            </Button>
          </div>
        </div>
      </div>

      {/* Super Admin Cross-Engine Comparator */}
      {full && full.alternativeEngineOffers.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setShowCompare((prev) => !prev)}
            className="flex w-fit cursor-pointer items-center gap-1 whitespace-nowrap text-xs font-medium text-gold-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {showCompare ? (
              <ChevronUp className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            )}
            Compare engines ({full.alternativeEngineOffers.length + 1} quotes)
          </button>

          {showCompare && (
            <div className="rounded-lg border border-border bg-secondary/30">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Engine
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Gross
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Commission
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Net payable
                    </TableHead>
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Hold
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow className="bg-status-success-bg/50">
                    <TableCell className="text-xs font-semibold text-foreground">
                      {full.providerLabel} (Best)
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {formatPkr(full.grossFarePkr)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {full.commissionDeductionPkr > 0
                        ? `-${formatPkr(full.commissionDeductionPkr)}`
                        : "-"}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-status-success">
                      {formatPkr(full.netPayablePkr)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {full.holdTtlMinutes ? `${full.holdTtlMinutes}m` : "-"}
                    </TableCell>
                  </TableRow>
                  {full.alternativeEngineOffers.map((alt, idx) => (
                    <TableRow key={`${alt.providerAdapter}-${idx}`}>
                      <TableCell className="text-xs text-foreground">
                        {alt.providerLabel}
                        {alt.providerTag ? ` (${alt.providerTag})` : ""}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {formatPkr(alt.grossFarePkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {alt.commissionDeductionPkr > 0
                          ? `-${formatPkr(alt.commissionDeductionPkr)}`
                          : "-"}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {formatPkr(alt.netPayablePkr)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {alt.holdTtlMinutes ? `${alt.holdTtlMinutes}m` : "-"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* Inline Save Quote Controls */}
      {saveOpen && (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/40 p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor={`retail-${offer.offerToken}`}>
                Quoted retail fare (PKR)
              </FieldLabel>
              <Input
                id={`retail-${offer.offerToken}`}
                type="number"
                inputMode="numeric"
                value={retailInput}
                onChange={(e) => {
                  setRetailInput(e.target.value)
                  setNeedsBelowMarginConfirm(false)
                }}
                className="bg-card font-mono tabular-nums"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`pnr-${offer.offerToken}`}>
                Hold PNR (optional)
              </FieldLabel>
              <Input
                id={`pnr-${offer.offerToken}`}
                type="text"
                maxLength={64}
                placeholder="e.g. ABC123"
                value={holdPnr}
                onChange={(e) => setHoldPnr(e.target.value.toUpperCase())}
                className="bg-card font-mono uppercase tabular-nums"
              />
            </Field>
            <div className="flex items-end gap-2">
              <Button
                type="button"
                size="default"
                onClick={() => handleSave(false)}
                disabled={isSaving}
              >
                {isSaving && <Spinner data-icon="inline-start" />}
                Confirm Save
              </Button>
              <Button
                type="button"
                variant="outline"
                size="default"
                onClick={() => setSaveOpen(false)}
                disabled={isSaving}
              >
                Cancel
              </Button>
            </div>
          </div>

          {saveError && (
            <Alert
              variant="destructive"
              className="border-status-danger-border bg-status-danger-bg text-status-danger"
            >
              <AlertTriangle aria-hidden="true" />
              <AlertDescription className="text-status-danger">
                {saveError}
              </AlertDescription>
            </Alert>
          )}

          {needsBelowMarginConfirm && showWholesale && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs text-status-warning">
              <span>
                Super Admin override required to save below the minimum margin
                floor.
              </span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => handleSave(true)}
                disabled={isSaving}
              >
                Override Margin &amp; Save
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function LiveGdsDesk({
  isSuperAdmin,
  initialNowMs,
  onSelectForQuote,
  recentSavedQuotes = [],
}: LiveGdsDeskProps) {
  const defaultDep = React.useMemo(
    () => addDaysIso(initialNowMs, 14),
    [initialNowMs]
  )
  const defaultRet = React.useMemo(
    () => addDaysIso(initialNowMs, 28),
    [initialNowMs]
  )

  const [clientSafeMode, setClientSafeMode] = React.useState(false)
  const [nowMs, setNowMs] = React.useState(initialNowMs)

  // Search form state
  const [tripType, setTripType] = React.useState<LiveGdsTripType>("round_trip")
  const [origin, setOrigin] = React.useState("LHE")
  const [destination, setDestination] = React.useState("JED")
  const [departureDate, setDepartureDate] = React.useState(defaultDep)
  const [returnDate, setReturnDate] = React.useState(defaultRet)
  const [legs, setLegs] = React.useState<LegDraft[]>([
    { from: "LHE", to: "JED", date: defaultDep },
    { from: "MED", to: "LHE", date: defaultRet },
  ])
  const [cabin, setCabin] = React.useState<CabinClass>("business")
  const [adults, setAdults] = React.useState(1)
  const [children, setChildren] = React.useState(0)
  const [infants, setInfants] = React.useState(0)
  const [directOnly, setDirectOnly] = React.useState(false)
  const [maxStops, setMaxStops] = React.useState<string>("any")
  const [airline, setAirline] = React.useState("")
  const [includeKpt, setIncludeKpt] = React.useState(false)

  // Async state
  const [isSearching, setIsSearching] = React.useState(false)
  const [searchError, setSearchError] = React.useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = React.useState<
    Readonly<Record<string, string[]>>
  >({})
  const [searchResult, setSearchResult] =
    React.useState<RedactedLiveGdsSearchResponse | null>(null)

  const [isLoadingCalendar, setIsLoadingCalendar] = React.useState(false)
  const [calendarData, setCalendarData] =
    React.useState<LiveGdsCalendarResponse | null>(null)
  const [calendarError, setCalendarError] = React.useState<string | null>(null)

  const [loadedRulesByKey, setLoadedRulesByKey] = React.useState<
    Readonly<Record<string, GdsFareRulesJson>>
  >({})
  const [rulesDrawer, setRulesDrawer] = React.useState<ActiveRulesDrawerState>({
    open: false,
    lookup: null,
    airlineLabel: "",
    routeLabel: "",
    brandLabel: null,
  })
  const [savedQuotes, setSavedQuotes] =
    React.useState<readonly SavedLiveGdsQuoteSummary[]>(recentSavedQuotes)

  // Update clock every 30s for `UX-RT-02` 30-minute stale banner without hydration mismatch
  React.useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now())
    }, 30_000)
    return () => window.clearInterval(id)
  }, [])

  const showWholesale = isSuperAdmin && !clientSafeMode
  const capturedMs = searchResult
    ? Date.parse(searchResult.capturedAtIso)
    : null
  const elapsedMs = capturedMs !== null ? Math.max(0, nowMs - capturedMs) : 0
  const isStaleQuote =
    capturedMs !== null && elapsedMs >= STALE_QUOTE_THRESHOLD_MS

  const runSearch = async (forceRefresh: boolean) => {
    setSearchError(null)
    setFieldErrors({})
    setIsSearching(true)

    const payload = {
      tripType,
      ...(tripType === "multi_city"
        ? {
            legs: legs.map((leg) => ({
              from: leg.from.trim().toUpperCase(),
              to: leg.to.trim().toUpperCase(),
              date: leg.date,
            })),
          }
        : {
            origin: origin.trim().toUpperCase(),
            destination: destination.trim().toUpperCase(),
            departureDate,
            ...(tripType === "round_trip" ? { returnDate } : {}),
          }),
      adults,
      children,
      infants,
      cabin,
      directOnly,
      ...(maxStops !== "any" ? { maxStops: Number.parseInt(maxStops, 10) } : {}),
      ...(airline.trim() ? { airline: airline.trim().toUpperCase() } : {}),
      includeKpt: showWholesale ? includeKpt : false,
      forceRefresh,
    }

    try {
      const res = await searchLiveGdsFlightsAction(payload)
      if (!res.ok) {
        setSearchError(res.error)
        setFieldErrors(res.fieldErrors ?? {})
        return
      }
      setSearchResult(res.data)
      setNowMs(Date.now())
    } catch {
      setSearchError("Live flight search failed unexpectedly. Please try again.")
    } finally {
      setIsSearching(false)
    }
  }

  const handleLoadCalendar = async () => {
    setCalendarError(null)
    setIsLoadingCalendar(true)
    const activeDep =
      tripType === "multi_city" ? (legs[0]?.date ?? defaultDep) : departureDate
    const activeOrig =
      tripType === "multi_city" ? (legs[0]?.from ?? "LHE") : origin
    const activeDest =
      tripType === "multi_city" ? (legs[0]?.to ?? "JED") : destination
    const month = activeDep.slice(0, 7)

    try {
      const res = await fetchLiveGdsCalendarAction({
        origin: activeOrig,
        destination: activeDest,
        tripType: tripType === "one_way" ? "one_way" : "round_trip",
        stage: "dep",
        month,
        depDateIso: activeDep,
        stayDays: 14,
        cabin,
      })
      if (!res.ok) {
        setCalendarError(res.error)
        return
      }
      setCalendarData(res.data)
    } catch {
      setCalendarError("Unable to load 31-day fare strip right now.")
    } finally {
      setIsLoadingCalendar(false)
    }
  }

  const handleOpenRules = (offer: LiveGdsOfferBase | LiveGdsOffer) => {
    if (!offer.fareRulesLookup) return
    setRulesDrawer({
      open: true,
      lookup: offer.fareRulesLookup,
      airlineLabel: `${offer.airlineName} (${offer.airlineIata})`,
      routeLabel: `${offer.originCode} to ${offer.destinationCode}`,
      brandLabel: offer.brand,
    })
  }

  const handleRulesLoaded = React.useCallback(
    (lookup: LiveGdsFareRulesLookup, rulesJson: GdsFareRulesJson) => {
      const key = makeLookupKey(lookup)
      setLoadedRulesByKey((prev) => ({ ...prev, [key]: rulesJson }))
    },
    []
  )

  const handleSavedQuote = React.useCallback(
    (saved: SavedLiveGdsQuoteSummary) => {
      setSavedQuotes((prev) => [saved, ...prev].slice(0, 20))
      onSelectForQuote?.(saved)
    },
    [onSelectForQuote]
  )

  return (
    <div className="flex flex-col gap-5">
      {/* Header + `UX-RT-01` Client-Safe Mode Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Live GDS &amp; NDC Search Desk
          </h1>
          <p className="text-sm text-muted-foreground">
            Read-only live Economy, Business, and First-Class comparison across
            connected booking engines.
          </p>
        </div>

        {isSuperAdmin && (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2">
            <div className="flex items-center gap-2">
              {clientSafeMode ? (
                <EyeOff className="size-4 text-gold-text" aria-hidden="true" />
              ) : (
                <ShieldCheck
                  className="size-4 text-primary"
                  aria-hidden="true"
                />
              )}
              <Label
                htmlFor="client-safe-mode-switch"
                className="cursor-pointer text-xs font-medium text-foreground"
              >
                Client-Safe Mode
              </Label>
            </div>
            <Switch
              id="client-safe-mode-switch"
              checked={clientSafeMode}
              onCheckedChange={setClientSafeMode}
            />
            {clientSafeMode && (
              <Badge
                variant="outline"
                className="border-gold-border bg-accent text-accent-foreground"
              >
                Masking wholesale
              </Badge>
            )}
          </div>
        )}
      </div>

      {/* `UX-RT-02` 30-Minute Stale Quote Amber Banner */}
      {isStaleQuote && searchResult && (
        <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>Fares are over 30 minutes old</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-status-warning">
            <span>
              These live quotes were captured{" "}
              <strong className="font-mono tabular-nums">
                {formatElapsedLabel(elapsedMs)}
              </strong>
              . Refresh before confirming prices with a pilgrim.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => runSearch(true)}
              disabled={isSearching}
              className="border-status-warning-border bg-card text-status-warning hover:bg-status-warning-bg"
            >
              <RefreshCw data-icon="inline-start" aria-hidden="true" />
              Refresh Live Fares
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Search Workbench */}
      <Card className="border border-border bg-card shadow-none">
        <CardContent className="flex flex-col gap-4 pt-4">
          {/* Trip Type & Quick Presets */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <ToggleGroup
              variant="outline"
              spacing={0}
              value={[tripType]}
              onValueChange={(nextValues) => {
                const picked = nextValues[0] as LiveGdsTripType | undefined
                if (picked) setTripType(picked)
              }}
              aria-label="Trip type"
            >
              <ToggleGroupItem value="round_trip">Round Trip</ToggleGroupItem>
              <ToggleGroupItem value="one_way">One Way</ToggleGroupItem>
              <ToggleGroupItem value="multi_city">Multi-City</ToggleGroupItem>
            </ToggleGroup>

            {tripType !== "multi_city" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-muted-foreground">
                  Origin:
                </span>
                {ORIGIN_PRESETS.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setOrigin(code)}
                    className={cn(
                      "cursor-pointer rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                      origin === code
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-secondary text-foreground hover:bg-muted"
                    )}
                  >
                    {code}
                  </button>
                ))}
                <Separator
                  orientation="vertical"
                  className="mx-1 hidden h-4 sm:block"
                />
                <span className="mr-1 text-xs text-muted-foreground">To:</span>
                {DEST_PRESETS.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setDestination(code)}
                    className={cn(
                      "cursor-pointer rounded-md border px-2 py-0.5 font-mono text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                      destination === code
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-secondary text-foreground hover:bg-muted"
                    )}
                  >
                    {code}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Separator />

          {/* Standard vs Multi-City Inputs */}
          <FieldGroup className="gap-4">
            {tripType === "multi_city" ? (
              <div className="flex flex-col gap-3">
                {legs.map((leg, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_1.2fr_auto]"
                  >
                    <Field>
                      <FieldLabel htmlFor={`leg-from-${idx}`}>
                        Leg {idx + 1} Origin
                      </FieldLabel>
                      <Input
                        id={`leg-from-${idx}`}
                        maxLength={3}
                        value={leg.from}
                        onChange={(e) => {
                          const value = e.target.value.toUpperCase()
                          setLegs((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, from: value } : item
                            )
                          )
                        }}
                        className="font-mono uppercase tabular-nums"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`leg-to-${idx}`}>
                        Leg {idx + 1} Destination
                      </FieldLabel>
                      <Input
                        id={`leg-to-${idx}`}
                        maxLength={3}
                        value={leg.to}
                        onChange={(e) => {
                          const value = e.target.value.toUpperCase()
                          setLegs((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, to: value } : item
                            )
                          )
                        }}
                        className="font-mono uppercase tabular-nums"
                      />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`leg-date-${idx}`}>Date</FieldLabel>
                      <Input
                        id={`leg-date-${idx}`}
                        type="date"
                        value={leg.date}
                        onChange={(e) => {
                          const value = e.target.value
                          setLegs((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, date: value } : item
                            )
                          )
                        }}
                        className="font-mono tabular-nums"
                      />
                    </Field>
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={legs.length <= 2}
                        aria-label={`Remove leg ${idx + 1}`}
                        onClick={() =>
                          setLegs((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ))}
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={legs.length >= 6}
                    onClick={() => {
                      const last = legs[legs.length - 1]
                      setLegs((prev) => [
                        ...prev,
                        {
                          from: last?.to ?? "JED",
                          to: "LHE",
                          date: last?.date ?? defaultRet,
                        },
                      ])
                    }}
                  >
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    Add Leg
                  </Button>
                </div>
                {fieldErrors.legs && <FieldError errors={fieldErrors.legs.map((m) => ({ message: m }))} />}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field data-invalid={Boolean(fieldErrors.origin)}>
                  <FieldLabel htmlFor="gds-origin">Origin (IATA)</FieldLabel>
                  <Input
                    id="gds-origin"
                    maxLength={3}
                    value={origin}
                    aria-invalid={Boolean(fieldErrors.origin)}
                    onChange={(e) => setOrigin(e.target.value.toUpperCase())}
                    className="font-mono uppercase tabular-nums"
                  />
                  {fieldErrors.origin && (
                    <FieldError
                      errors={fieldErrors.origin.map((m) => ({ message: m }))}
                    />
                  )}
                </Field>
                <Field data-invalid={Boolean(fieldErrors.destination)}>
                  <FieldLabel htmlFor="gds-dest">Destination (IATA)</FieldLabel>
                  <Input
                    id="gds-dest"
                    maxLength={3}
                    value={destination}
                    aria-invalid={Boolean(fieldErrors.destination)}
                    onChange={(e) =>
                      setDestination(e.target.value.toUpperCase())
                    }
                    className="font-mono uppercase tabular-nums"
                  />
                  {fieldErrors.destination && (
                    <FieldError
                      errors={fieldErrors.destination.map((m) => ({
                        message: m,
                      }))}
                    />
                  )}
                </Field>
                <Field data-invalid={Boolean(fieldErrors.departureDate)}>
                  <FieldLabel htmlFor="gds-dep">Departure date</FieldLabel>
                  <Input
                    id="gds-dep"
                    type="date"
                    value={departureDate}
                    aria-invalid={Boolean(fieldErrors.departureDate)}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="font-mono tabular-nums"
                  />
                  {fieldErrors.departureDate && (
                    <FieldError
                      errors={fieldErrors.departureDate.map((m) => ({
                        message: m,
                      }))}
                    />
                  )}
                </Field>
                {tripType === "round_trip" && (
                  <Field data-invalid={Boolean(fieldErrors.returnDate)}>
                    <FieldLabel htmlFor="gds-ret">Return date</FieldLabel>
                    <Input
                      id="gds-ret"
                      type="date"
                      value={returnDate}
                      aria-invalid={Boolean(fieldErrors.returnDate)}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className="font-mono tabular-nums"
                    />
                    {fieldErrors.returnDate && (
                      <FieldError
                        errors={fieldErrors.returnDate.map((m) => ({
                          message: m,
                        }))}
                      />
                    )}
                  </Field>
                )}
              </div>
            )}

            {/* Cabin, Pax & Filter Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Field>
                <FieldLabel htmlFor="gds-cabin">Cabin</FieldLabel>
                <Select
                  value={cabin}
                  onValueChange={(value) => {
                    if (value) setCabin(value as CabinClass)
                  }}
                >
                  <SelectTrigger id="gds-cabin" className="w-full">
                    <SelectValue>{CABIN_LABELS[cabin]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="economy">Economy</SelectItem>
                      <SelectItem value="premium_economy">
                        Premium Economy
                      </SelectItem>
                      <SelectItem value="business">Business</SelectItem>
                      <SelectItem value="first">First Class</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="gds-adults">Adults</FieldLabel>
                <Input
                  id="gds-adults"
                  type="number"
                  min={1}
                  max={9}
                  value={adults}
                  onChange={(e) =>
                    setAdults(
                      Math.min(9, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                  className="font-mono tabular-nums"
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="gds-children">Children (2-11)</FieldLabel>
                <Input
                  id="gds-children"
                  type="number"
                  min={0}
                  max={8}
                  value={children}
                  onChange={(e) =>
                    setChildren(
                      Math.min(8, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="font-mono tabular-nums"
                />
              </Field>

              <Field data-invalid={Boolean(fieldErrors.infants) || infants > adults}>
                <FieldLabel htmlFor="gds-infants">Infants (&lt;2)</FieldLabel>
                <Input
                  id="gds-infants"
                  type="number"
                  min={0}
                  max={9}
                  value={infants}
                  aria-invalid={Boolean(fieldErrors.infants) || infants > adults}
                  onChange={(e) =>
                    setInfants(
                      Math.min(9, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="font-mono tabular-nums"
                />
                {infants > adults ? (
                  <FieldError>Infants cannot exceed adults.</FieldError>
                ) : fieldErrors.infants ? (
                  <FieldError
                    errors={fieldErrors.infants.map((m) => ({ message: m }))}
                  />
                ) : null}
              </Field>

              <Field>
                <FieldLabel htmlFor="gds-max-stops">Max stops</FieldLabel>
                <Select
                  value={maxStops}
                  onValueChange={(value) => {
                    if (value) setMaxStops(value)
                  }}
                >
                  <SelectTrigger id="gds-max-stops" className="w-full">
                    <SelectValue>{STOP_FILTER_LABELS[maxStops]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="any">Any stops</SelectItem>
                      <SelectItem value="0">Non-stop</SelectItem>
                      <SelectItem value="1">Up to 1 stop</SelectItem>
                      <SelectItem value="2">Up to 2 stops</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Field data-invalid={Boolean(fieldErrors.airline)}>
                <FieldLabel htmlFor="gds-airline">Airline IATA</FieldLabel>
                <Input
                  id="gds-airline"
                  maxLength={3}
                  placeholder="SV, PK, EK"
                  value={airline}
                  onChange={(e) => setAirline(e.target.value.toUpperCase())}
                  className="font-mono uppercase tabular-nums"
                />
                {fieldErrors.airline && (
                  <FieldError
                    errors={fieldErrors.airline.map((m) => ({ message: m }))}
                  />
                )}
              </Field>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="gds-direct-only"
                    checked={directOnly}
                    onCheckedChange={(checked) =>
                      setDirectOnly(checked === true)
                    }
                  />
                  <Label
                    htmlFor="gds-direct-only"
                    className="cursor-pointer text-xs font-medium text-foreground"
                  >
                    Direct flights only
                  </Label>
                </div>

                {showWholesale && (
                  <div className="flex items-center gap-2">
                    <Switch
                      id="gds-include-kpt"
                      size="sm"
                      checked={includeKpt}
                      onCheckedChange={setIncludeKpt}
                    />
                    <Label
                      htmlFor="gds-include-kpt"
                      className="cursor-pointer text-xs font-medium text-foreground"
                    >
                      Include KPT 2FA backup
                    </Label>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleLoadCalendar}
                  disabled={isLoadingCalendar || isSearching}
                >
                  {isLoadingCalendar ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <CalendarDays
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                  )}
                  31-Day Fare Strip
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => runSearch(true)}
                  disabled={isSearching}
                >
                  <RefreshCw data-icon="inline-start" aria-hidden="true" />
                  Force Refresh
                </Button>
                <Button
                  type="button"
                  onClick={() => runSearch(false)}
                  disabled={isSearching || infants > adults}
                >
                  {isSearching ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Search data-icon="inline-start" aria-hidden="true" />
                  )}
                  Search Live Fares
                </Button>
              </div>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      {searchError && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>Search error</AlertTitle>
          <AlertDescription className="text-status-danger">
            {searchError}
          </AlertDescription>
        </Alert>
      )}

      {calendarError && (
        <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-warning">
            {calendarError}
          </AlertDescription>
        </Alert>
      )}

      {calendarData && (
        <CalendarFareStrip
          calendar={calendarData}
          selectedDate={departureDate}
          onSelectDate={(iso) => {
            if (tripType === "multi_city") {
              setLegs((prev) =>
                prev.map((leg, i) => (i === 0 ? { ...leg, date: iso } : leg))
              )
            } else {
              setDepartureDate(iso)
            }
          }}
          onClose={() => setCalendarData(null)}
        />
      )}

      {/* Per-Engine Status Strip */}
      {searchResult && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {searchResult.engineStatuses.map((status, idx) => {
              const displayLabel = showWholesale
                ? status.label
                : `Live Engine #${idx + 1}`
              const retryMins =
                status.retryAfterMs && status.retryAfterMs > 0
                  ? Math.ceil(status.retryAfterMs / 60_000)
                  : null
              return (
                <Badge
                  key={`${displayLabel}-${idx}`}
                  variant="outline"
                  className={cn(
                    "font-normal",
                    engineStatusBadgeClass(status.status)
                  )}
                  title={status.reason}
                >
                  <span className="font-medium">{displayLabel}:</span>{" "}
                  <span>{engineStatusText(status.status)}</span>
                  {status.status === "ok" && (
                    <span className="font-mono tabular-nums">
                      ({status.offerCount})
                    </span>
                  )}
                  {status.status === "cooldown" && retryMins && (
                    <span className="font-mono tabular-nums">
                      ({retryMins}m)
                    </span>
                  )}
                </Badge>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {searchResult.fromCache && (
              <Badge variant="secondary">Cached (90s)</Badge>
            )}
            <span>
              <span className="font-mono tabular-nums">
                {searchResult.offers.length}
              </span>{" "}
              offers
            </span>
            <span className="font-mono tabular-nums">
              {formatElapsedLabel(elapsedMs)}
            </span>
          </div>
        </div>
      )}

      {/* Search Results */}
      {searchResult ? (
        searchResult.offers.length === 0 ? (
          <Card className="border border-border bg-card shadow-none">
            <CardContent className="py-10">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Plane aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No live fares matched this search</EmptyTitle>
                  <EmptyDescription>
                    Adjust cabin, dates, or stop filters and re-run the search.
                    Check the engine status pills above if a feed is in cooldown
                    or offline.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </CardContent>
          </Card>
        ) : (
          <Card className="border border-border bg-card shadow-none">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="font-heading text-sm font-semibold text-foreground">
                Live Fare Results ({searchResult.offers.length})
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Sorted by lowest retail fare.
                {searchResult.refundabilityNote
                  ? ` ${searchResult.refundabilityNote}`
                  : ""}
              </CardDescription>
            </CardHeader>
            <div className="divide-y divide-border">
              {searchResult.offers.map((offer) => {
                const lookupKey = offer.fareRulesLookup
                  ? makeLookupKey(offer.fareRulesLookup)
                  : null
                return (
                  <FlightResultRow
                    key={offer.offerToken}
                    offer={offer}
                    showWholesale={showWholesale}
                    loadedRules={
                      lookupKey ? loadedRulesByKey[lookupKey] : undefined
                    }
                    onOpenRules={handleOpenRules}
                    onSavedQuote={handleSavedQuote}
                  />
                )
              })}
            </div>
          </Card>
        )
      ) : (
        <Card className="border border-border bg-card shadow-none">
          <CardContent className="py-10">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Plane aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>Ready for live GDS/NDC search</EmptyTitle>
                <EmptyDescription>
                  Select an origin, destination, dates, and cabin above to pull
                  live read-only fares from connected booking engines.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      )}

      {/* Recent Saved Live GDS Quotes */}
      <Card className="border border-border bg-card shadow-none">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="font-heading text-sm font-semibold text-foreground">
            Recent Saved Live Quotes ({savedQuotes.length})
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Saved snapshots ready to reference during quoting and booking
            follow-up.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {savedQuotes.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-muted-foreground">
              No saved live GDS quotes yet. Click Save Quote on any result row
              above.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                    Route
                  </TableHead>
                  <TableHead className="text-xs font-medium text-muted-foreground">
                    Dates
                  </TableHead>
                  <TableHead className="text-xs font-medium text-muted-foreground">
                    Airline
                  </TableHead>
                  <TableHead className="text-xs font-medium text-muted-foreground">
                    Cabin
                  </TableHead>
                  {showWholesale && (
                    <TableHead className="text-xs font-medium text-muted-foreground">
                      Source
                    </TableHead>
                  )}
                  {showWholesale && (
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Net payable
                    </TableHead>
                  )}
                  <TableHead className="text-right text-xs font-medium text-muted-foreground">
                    Retail fare
                  </TableHead>
                  {showWholesale && (
                    <TableHead className="text-right text-xs font-medium text-muted-foreground">
                      Margin
                    </TableHead>
                  )}
                  <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                    Hold
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {savedQuotes.map((quote) => (
                  <TableRow key={quote.id}>
                    <TableCell className="px-4 font-mono text-xs font-semibold tabular-nums text-foreground">
                      {quote.originCode} - {quote.destinationCode}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                      {quote.departureDate}
                      {quote.returnDate ? ` to ${quote.returnDate}` : ""}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">
                      {quote.airlineNameSnapshot ?? quote.airlineIata ?? "-"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {CABIN_LABELS[quote.cabinClass as CabinClass] ??
                        quote.cabinClass}
                    </TableCell>
                    {showWholesale && (
                      <TableCell className="text-xs text-muted-foreground">
                        {quote.providerAdapter ?? "-"}
                      </TableCell>
                    )}
                    {showWholesale && (
                      <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {formatPkr(quote.netPayablePkr)}
                      </TableCell>
                    )}
                    <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-foreground">
                      {formatPkr(quote.suggestedRetailPkr)}
                    </TableCell>
                    {showWholesale && (
                      <TableCell className="text-right font-mono text-xs tabular-nums text-gold-text">
                        {formatPkr(quote.marginPkr)}
                      </TableCell>
                    )}
                    <TableCell className="px-4 text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {quote.holdTtlMinutes ? `${quote.holdTtlMinutes}m` : "-"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Lazy Fare Rules Drawer */}
      <LiveFareRulesDrawer
        open={rulesDrawer.open}
        onOpenChange={(open) => setRulesDrawer((prev) => ({ ...prev, open }))}
        lookup={rulesDrawer.lookup}
        airlineLabel={rulesDrawer.airlineLabel}
        routeLabel={rulesDrawer.routeLabel}
        brandLabel={rulesDrawer.brandLabel}
        onRulesLoaded={handleRulesLoaded}
      />
    </div>
  )
}
