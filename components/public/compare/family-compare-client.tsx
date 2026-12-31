"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowRight,
  Building2,
  Bus,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Footprints,
  Gift,
  MessageCircle,
  Minus,
  Plane,
  Plus,
  Scale,
  Search,
  Share2,
  Star,
  X,
} from "lucide-react"
import { useFamilyCompare } from "@/components/public/compare/compare-context"
import { formatPkr } from "@/components/public/public-utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { formatShortDisplayDate } from "@/lib/domain/date-formatters"
import {
  buildFamilyCompareMatrix,
  clampFamilyComparePax,
  MAX_COMPARE_FINALISTS,
  type FamilyCompareMatrixEntry,
  type FamilyComparePax,
  type PublicCompareCandidate,
  type PublicCompareHotelSummary,
} from "@/lib/public/family-compare"
import { cn } from "@/lib/utils"

export interface FamilyCompareClientProps {
  readonly initialCandidates: PublicCompareCandidate[]
  readonly pickerPool: PublicCompareCandidate[]
  readonly initialPax: FamilyComparePax
  readonly agencyWhatsapp: string
  readonly initialNowMs: number
}

const MEAL_PLAN_LABELS: Readonly<Record<string, string>> = {
  room_only: "Room Only",
  bed_and_breakfast: "Breakfast Included",
  breakfast: "Breakfast Included",
  half_board: "Half Board",
  full_board: "Full Board",
  all_inclusive: "All Inclusive",
}

function formatMealPlan(raw: string): string {
  const key = raw.trim().toLowerCase()
  if (key in MEAL_PLAN_LABELS) {
    return MEAL_PLAN_LABELS[key]!
  }
  return key
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function formatTierName(raw: string): string {
  const key = raw.trim().toLowerCase()
  if (key === "vip_5star" || key === "five_star") return "VIP 5-Star"
  if (key === "gold") return "Gold"
  if (key === "silver") return "Silver"
  if (key === "economy") return "Economy"
  if (key === "economy_plus") return "Economy Plus"
  return key
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

function formatHotelDistance(hotel: PublicCompareHotelSummary): string {
  if (hotel.isShuttle) {
    return hotel.distanceMeters !== null && hotel.distanceMeters > 0
      ? `${hotel.distanceMeters}m`
      : "24/7 Service"
  }
  if (hotel.distanceMeters === null) {
    return "Distance TBC"
  }
  if (hotel.distanceMeters === 0) {
    return "0m Courtyard"
  }
  return `${hotel.distanceMeters}m Walk`
}

function toStub(candidate: PublicCompareCandidate) {
  return {
    id: candidate.id,
    slug: candidate.slug,
    title: candidate.title,
    leadPricePkr:
      candidate.leadPricePkr !== null && candidate.leadPricePkr > 0
        ? candidate.leadPricePkr
        : null,
    packageMode: candidate.packageMode,
    durationDays: candidate.durationDays,
  }
}

interface PaxStepperProps {
  readonly label: string
  readonly hint: string
  readonly value: number
  readonly min: number
  readonly max: number
  readonly onChange: (nextValue: number) => void
}

function PaxStepper({
  label,
  hint,
  value,
  min,
  max,
  onChange,
}: PaxStepperProps): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/55 px-3 py-2">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-xs font-semibold text-foreground">
          {label}
        </span>
        <span className="truncate text-xs text-muted-foreground">{hint}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
          className="size-9 border-input bg-card text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:opacity-40 sm:size-8"
        >
          <Minus aria-hidden="true" />
        </Button>
        <span
          aria-live="polite"
          className="min-w-6 text-center font-mono text-sm font-bold text-primary tabular-nums"
        >
          {value}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
          className="size-9 border-input bg-card text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:opacity-40 sm:size-8"
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}

function HotelCellContent({
  hotel,
}: {
  readonly hotel: PublicCompareHotelSummary | null
}): React.ReactElement {
  if (!hotel) {
    return <span className="text-xs text-muted-foreground">To be confirmed</span>
  }
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-sm font-semibold text-foreground">
          {hotel.name}
          {hotel.orSimilar ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              (or similar)
            </span>
          ) : null}
        </span>
        {hotel.stars !== null && hotel.stars > 0 ? (
          <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-xs font-semibold text-gold-text tabular-nums">
            <Star
              className="size-3 fill-gold text-gold-text"
              aria-hidden="true"
            />
            <span>{hotel.stars}</span>
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-foreground tabular-nums">
          <span className="font-mono">{hotel.nights}</span>N
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
            hotel.isShuttle
              ? "bg-accent text-gold-text"
              : "bg-status-success-bg text-status-success"
          )}
        >
          {hotel.isShuttle ? (
            <Bus className="size-3" aria-hidden="true" />
          ) : (
            <Footprints className="size-3" aria-hidden="true" />
          )}
          <span>{hotel.isShuttle ? "Shuttle" : "Walk"}</span>
          <span className="font-mono">{formatHotelDistance(hotel)}</span>
        </span>
      </div>
    </div>
  )
}

function FlightCellContent({
  candidate,
}: {
  readonly candidate: PublicCompareCandidate
}): React.ReactElement {
  if (candidate.packageMode === "land_only") {
    return (
      <div className="flex flex-col gap-1.5">
        <Badge
          variant="outline"
          className="border-gold-border bg-accent text-gold-text"
        >
          <Compass aria-hidden="true" />
          <span>Land-Only Ground Package</span>
        </Badge>
        <span className="text-xs text-muted-foreground">
          Flights excluded. Book with your own ticket.
        </span>
      </div>
    )
  }

  const dest = candidate.arrivalAirportCode || "JED"
  const isDirectFlight = candidate.isDirect || candidate.stopsCount <= 0
  const stopText = isDirectFlight
    ? `Direct ${dest}`
    : `${candidate.stopsCount} ${candidate.stopsCount === 1 ? "Stop" : "Stops"}${
        candidate.viaAirportCode ? ` via ${candidate.viaAirportCode}` : ""
      }`

  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
          <Plane className="size-3.5 text-primary" aria-hidden="true" />
          <span>{candidate.airlineName || "Group Airline"}</span>
        </span>
        {candidate.airlineIata ? (
          <span className="rounded-sm bg-secondary px-1.5 py-0.5 font-mono text-xs font-semibold text-primary">
            {candidate.airlineIata}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 font-semibold",
            isDirectFlight
              ? "bg-status-success-bg text-status-success"
              : "bg-status-warning-bg text-status-warning"
          )}
        >
          {stopText}
        </span>
        {candidate.gatewayCode ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-mono font-semibold text-primary tabular-nums">
            <span>{candidate.gatewayCode}</span>
            <ArrowRight className="size-3" aria-hidden="true" />
            <span>{dest}</span>
          </span>
        ) : null}
      </div>

      {candidate.departureDate ? (
        <span className="font-mono text-muted-foreground tabular-nums">
          {formatShortDisplayDate(candidate.departureDate)}
          {candidate.returnDate
            ? ` to ${formatShortDisplayDate(candidate.returnDate)}`
            : ""}
        </span>
      ) : null}

      <span className="text-muted-foreground">
        Baggage: {candidate.baggageLabel || "Per airline group policy"}
      </span>
    </div>
  )
}

function InclusionsCellContent({
  entry,
}: {
  readonly entry: FamilyCompareMatrixEntry
}): React.ReactElement {
  const { candidate, ziyaratSummary } = entry
  const hasRealZiyarat =
    candidate.includesZiyarat || candidate.giftedInclusions.length > 0

  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap gap-1.5">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
            candidate.includesVisa
              ? "border-status-success-border bg-status-success-bg text-status-success"
              : "border-border bg-secondary text-muted-foreground"
          )}
        >
          {candidate.includesVisa ? (
            <Check className="size-3" aria-hidden="true" />
          ) : null}
          <span>Visa: {candidate.includesVisa ? "Yes" : "No"}</span>
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium",
            candidate.includesTransport
              ? "border-status-success-border bg-status-success-bg text-status-success"
              : "border-border bg-secondary text-muted-foreground"
          )}
        >
          {candidate.includesTransport ? (
            <Check className="size-3" aria-hidden="true" />
          ) : null}
          <span>Transport: {candidate.includesTransport ? "Yes" : "No"}</span>
        </span>
        <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 font-medium text-foreground">
          {formatMealPlan(candidate.hotelMealPlan)}
        </span>
      </div>

      <div
        className={cn(
          "inline-flex w-fit max-w-full items-start gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium",
          hasRealZiyarat
            ? "border-status-success-border bg-status-success-bg text-status-success"
            : "border-border bg-secondary/70 text-muted-foreground"
        )}
      >
        {hasRealZiyarat ? (
          <Gift className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        ) : null}
        <span>Ziyarat: {ziyaratSummary}</span>
      </div>
    </div>
  )
}

function PricingCellContent({
  entry,
  totalComparedCount,
}: {
  readonly entry: FamilyCompareMatrixEntry
  readonly totalComparedCount: number
}): React.ReactElement {
  const { pricing, isCheapest, deltaFromCheapestPkr } = entry
  const [breakdownOpen, setBreakdownOpen] = React.useState(false)

  return (
    <div className="flex flex-col gap-2">
      {pricing.isOnRequest ? (
        <div className="flex flex-col gap-1">
          <span className="text-xl font-bold text-gold-text">On Request</span>
          {pricing.onRequestReason ? (
            <span className="text-xs text-muted-foreground">
              {pricing.onRequestReason}
            </span>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <span className="font-mono text-2xl font-extrabold tracking-[-0.02em] text-primary tabular-nums">
            {formatPkr(pricing.totalFamilyPkr!)}
          </span>
          {pricing.perBedEquivalentPkr !== null ? (
            <span className="text-xs text-muted-foreground">
              Approx.{" "}
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {formatPkr(pricing.perBedEquivalentPkr)}
              </span>{" "}
              per bed
            </span>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {isCheapest && totalComparedCount >= 2 ? (
          <Badge className="border-gold-border bg-accent text-gold-text">
            Cheapest Choice
          </Badge>
        ) : deltaFromCheapestPkr !== null && deltaFromCheapestPkr > 0 ? (
          <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
            +{formatPkr(deltaFromCheapestPkr)}
          </span>
        ) : null}

        {pricing.activePromoSavingsPkr > 0 ? (
          <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success tabular-nums">
            Flash Deal: Save&nbsp;
            <span className="font-mono">
              {formatPkr(pricing.activePromoSavingsPkr)}
            </span>
            &nbsp;per bed
          </span>
        ) : null}
      </div>

      {pricing.roomMixSummary.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {pricing.roomMixSummary.map((mixLabel) => (
            <span
              key={mixLabel}
              className="inline-flex items-center rounded-md border border-border bg-secondary/75 px-2 py-0.5 text-xs font-medium text-primary tabular-nums"
            >
              {mixLabel}
            </span>
          ))}
        </div>
      ) : null}

      {pricing.breakdownLines.length > 0 ? (
        <Collapsible open={breakdownOpen} onOpenChange={setBreakdownOpen}>
          <CollapsibleTrigger
            render={
              <button
                type="button"
                className="inline-flex min-h-8 items-center gap-1 rounded-md text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              />
            }
          >
            <span>
              {breakdownOpen ? "Hide Price Breakdown" : "Show Price Breakdown"}
            </span>
            <ChevronDown
              className={cn(
                "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
                breakdownOpen && "rotate-180"
              )}
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 rounded-xl border border-border bg-secondary/50 p-2.5">
            <ul className="flex flex-col gap-1.5 text-xs">
              {pricing.breakdownLines.map((line) => (
                <li
                  key={line.label}
                  className="flex items-start justify-between gap-2"
                >
                  <span className="text-muted-foreground">
                    {line.label}{" "}
                    <span className="font-mono tabular-nums">
                      ({line.quantity} x {formatPkr(line.unitPkr)})
                    </span>
                  </span>
                  <span className="shrink-0 font-mono font-semibold text-foreground tabular-nums">
                    {formatPkr(line.subtotalPkr)}
                  </span>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  )
}

function SeatsBadge({
  candidate,
}: {
  readonly candidate: PublicCompareCandidate
}): React.ReactElement {
  if (candidate.packageMode === "land_only") {
    return (
      <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">
        Year-Round Dates
      </span>
    )
  }
  const seats = candidate.seatsRemaining
  if (seats === null) {
    return (
      <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-gold-text">
        Live Confirmation
      </span>
    )
  }
  if (seats <= 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-status-danger-bg px-2.5 py-0.5 text-xs font-semibold text-status-danger">
        Sold Out
      </span>
    )
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
        seats <= 5
          ? "bg-status-danger-bg text-status-danger"
          : seats <= 10
            ? "bg-status-warning-bg text-status-warning"
            : "bg-status-success-bg text-status-success"
      )}
    >
      <span className="font-mono">{seats}</span>&nbsp;
      {seats === 1 ? "seat left" : "seats left"}
    </span>
  )
}

export function FamilyCompareClient({
  initialCandidates,
  pickerPool,
  initialPax,
  agencyWhatsapp,
  initialNowMs,
}: FamilyCompareClientProps): React.ReactElement {
  const { finalists, toggleFinalist, removeFinalist } = useFamilyCompare()
  const [explicitSelection, setExplicitSelection] = React.useState<
    PublicCompareCandidate[] | null
  >(() =>
    initialCandidates.length > 0
      ? initialCandidates.slice(0, MAX_COMPARE_FINALISTS)
      : null
  )
  const [pax, setPax] = React.useState<FamilyComparePax>(() =>
    clampFamilyComparePax(initialPax)
  )
  const [searchQuery, setSearchQuery] = React.useState("")
  const [modeFilter, setModeFilter] = React.useState<
    "all" | "with_flight" | "land_only"
  >("all")
  const [copyState, setCopyState] = React.useState<"idle" | "copied" | "error">(
    "idle"
  )
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  const selectedCandidates = React.useMemo<PublicCompareCandidate[]>(() => {
    if (explicitSelection !== null) {
      return explicitSelection
    }
    if (finalists.length === 0) {
      return []
    }
    const lookup = new Map<string, PublicCompareCandidate>()
    for (const item of pickerPool) {
      lookup.set(item.id.toLowerCase(), item)
      lookup.set(item.slug.toLowerCase(), item)
    }
    const hydrated: PublicCompareCandidate[] = []
    const seen = new Set<string>()
    for (const stub of finalists) {
      const matched =
        lookup.get(stub.slug.toLowerCase()) ?? lookup.get(stub.id.toLowerCase())
      if (matched && !seen.has(matched.id)) {
        seen.add(matched.id)
        hydrated.push(matched)
      }
      if (hydrated.length >= MAX_COMPARE_FINALISTS) break
    }
    return hydrated
  }, [explicitSelection, finalists, pickerPool])

  const matrix = React.useMemo(
    () =>
      buildFamilyCompareMatrix(selectedCandidates, pax, {
        agencyWhatsapp,
        originUrl: "https://alramlahtravels.com",
        nowMs: initialNowMs,
      }),
    [selectedCandidates, pax, agencyWhatsapp, initialNowMs]
  )

  const replaceUrlPath = React.useCallback(
    (nextCandidates: readonly PublicCompareCandidate[], nextPax: FamilyComparePax) => {
      if (typeof window === "undefined") return
      const params = new URLSearchParams()
      if (nextCandidates.length > 0) {
        params.set(
          "ids",
          nextCandidates.map((item) => item.slug || item.id).join(",")
        )
      }
      params.set("a", String(nextPax.adults))
      params.set("c", String(nextPax.childrenWithBed))
      params.set("cwb", String(nextPax.childrenWithoutBed))
      params.set("i", String(nextPax.infants))
      window.history.replaceState(null, "", `/compare?${params.toString()}`)
    },
    []
  )

  const updatePax = React.useCallback(
    (patch: Partial<FamilyComparePax>) => {
      setPax((prev) => {
        const next = clampFamilyComparePax({ ...prev, ...patch })
        replaceUrlPath(selectedCandidates, next)
        return next
      })
    },
    [replaceUrlPath, selectedCandidates]
  )

  const handleAddCandidate = React.useCallback(
    (candidate: PublicCompareCandidate) => {
      if (selectedCandidates.some((item) => item.id === candidate.id)) {
        return
      }
      if (selectedCandidates.length >= MAX_COMPARE_FINALISTS) {
        return
      }
      const next = [...selectedCandidates, candidate]
      setExplicitSelection(next)
      if (!finalists.some((item) => item.id === candidate.id)) {
        toggleFinalist(toStub(candidate))
      }
      replaceUrlPath(next, pax)
    },
    [selectedCandidates, finalists, toggleFinalist, replaceUrlPath, pax]
  )

  const handleRemoveCandidate = React.useCallback(
    (candidate: PublicCompareCandidate) => {
      const next = selectedCandidates.filter((item) => item.id !== candidate.id)
      setExplicitSelection(next)
      removeFinalist(candidate.id)
      replaceUrlPath(next, pax)
    },
    [selectedCandidates, removeFinalist, replaceUrlPath, pax]
  )

  const handleCopyShareLink = React.useCallback(async () => {
    const shareUrl = `https://alramlahtravels.com${matrix.compareSharePath}`
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(shareUrl)
        setCopyState("copied")
      } else {
        setCopyState("error")
      }
    } catch {
      setCopyState("error")
    }
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = setTimeout(() => setCopyState("idle"), 2200)
  }, [matrix.compareSharePath])

  const selectedIds = React.useMemo(
    () => new Set(selectedCandidates.map((item) => item.id)),
    [selectedCandidates]
  )

  const filteredPool = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return pickerPool.filter((item) => {
      if (modeFilter !== "all" && item.packageMode !== modeFilter) {
        return false
      }
      if (!q) return true
      const haystack = [
        item.title,
        item.code,
        item.airlineName ?? "",
        item.gatewayCode ?? "",
        item.arrivalAirportCode ?? "",
        item.makkahHotel?.name ?? "",
        item.madinahHotel?.name ?? "",
      ]
        .join(" ")
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [pickerPool, modeFilter, searchQuery])

  const totalTravellers =
    pax.adults + pax.childrenWithBed + pax.childrenWithoutBed + pax.infants

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {/* Sticky Family Headcount Bar */}
      <section
        aria-label="Family headcount calculator"
        className="rounded-2xl border border-border bg-card p-3.5 shadow-sm shadow-primary/5 md:sticky md:top-20 md:z-20 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="font-heading text-base font-bold text-primary">
              Your Family Headcount
            </h2>
            <p className="text-xs text-muted-foreground">
              Totals recalculate instantly with smart room splitting (at least 1
              adult per room).
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-gold-border bg-accent px-3 py-1 text-xs font-semibold text-gold-text tabular-nums">
            <span className="font-mono">{totalTravellers}</span>&nbsp;
            {totalTravellers === 1 ? "Pilgrim" : "Pilgrims"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <PaxStepper
            label="Adults"
            hint="12+ yrs, full bed"
            value={pax.adults}
            min={1}
            max={12}
            onChange={(next) => updatePax({ adults: next })}
          />
          <PaxStepper
            label="Children w/ Bed"
            hint="Private family room"
            value={pax.childrenWithBed}
            min={0}
            max={10}
            onChange={(next) => updatePax({ childrenWithBed: next })}
          />
          <PaxStepper
            label="Children No Bed"
            hint="CWB reduced rate"
            value={pax.childrenWithoutBed}
            min={0}
            max={10}
            onChange={(next) => updatePax({ childrenWithoutBed: next })}
          />
          <PaxStepper
            label="Infants"
            hint="Under 2 yrs (max = adults)"
            value={pax.infants}
            min={0}
            max={pax.adults}
            onChange={(next) => updatePax({ infants: next })}
          />
        </div>
      </section>

      {/* Comparison Matrix or Empty Prompt */}
      {selectedCandidates.length === 0 ? (
        <Empty className="border border-dashed border-gold-border bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="size-11 bg-accent text-gold-text">
              <Scale className="size-5" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="text-lg font-bold text-primary">
              Pick 2 to 3 Umrah Packages to Compare for Your Family
            </EmptyTitle>
            <EmptyDescription>
              Choose finalists from the live package list below to see exact
              family totals, smart room splits, walking distances, and honest
              Ziyarat inclusions side by side.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              nativeButton={false}
              render={<Link href="/umrah-packages" />}
              variant="outline"
              className="min-h-11 whitespace-nowrap"
            >
              Browse All Umrah Packages
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <section
          aria-label="Side-by-side Umrah package comparison"
          className="flex flex-col gap-5"
        >
          {selectedCandidates.length === 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold-border/70 bg-accent/60 px-4 py-3 text-xs text-primary">
              <span>
                Add 1 or 2 more packages from the picker below to see
                side-by-side <strong>+PKR</strong> difference comparisons.
              </span>
              <a
                href="#compare-picker"
                className="font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Add Packages
              </a>
            </div>
          ) : null}

          {/* Mobile Card Stack (< md) */}
          <div className="flex flex-col gap-4 md:hidden">
            {matrix.entries.map((entry) => (
              <article
                key={entry.candidate.id}
                className={cn(
                  "flex flex-col overflow-hidden rounded-2xl border bg-card",
                  entry.isCheapest && matrix.entries.length >= 2
                    ? "border-gold-border"
                    : "border-border"
                )}
              >
                <div className="flex items-start justify-between gap-3 bg-primary p-4 text-primary-foreground">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-gold tabular-nums">
                        {entry.candidate.code}
                      </span>
                      <span className="text-xs font-medium text-primary-foreground/85">
                        {formatTierName(entry.candidate.tier)}
                      </span>
                    </div>
                    <Link
                      href={`/umrah-packages/${entry.candidate.slug}`}
                      className="text-base leading-snug font-bold text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                    >
                      {entry.candidate.title}
                    </Link>
                    <span className="text-xs text-primary-foreground/85 tabular-nums">
                      <span className="font-mono">
                        {entry.candidate.durationDays}
                      </span>{" "}
                      Days
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${entry.candidate.title}`}
                    onClick={() => handleRemoveCandidate(entry.candidate)}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <dl className="divide-y divide-border text-sm">
                  <div className="p-4">
                    <dt className="mb-2 text-xs font-semibold text-muted-foreground">
                      Total Family Cost &amp; Smart Room Split
                    </dt>
                    <dd>
                      <PricingCellContent
                        entry={entry}
                        totalComparedCount={matrix.entries.length}
                      />
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="mb-2 text-xs font-semibold text-muted-foreground">
                      Flight, Route &amp; Baggage
                    </dt>
                    <dd>
                      <FlightCellContent candidate={entry.candidate} />
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="mb-2 text-xs font-semibold text-muted-foreground">
                      Makkah Hotel
                    </dt>
                    <dd>
                      <HotelCellContent hotel={entry.candidate.makkahHotel} />
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="mb-2 text-xs font-semibold text-muted-foreground">
                      Madinah Hotel
                    </dt>
                    <dd>
                      <HotelCellContent hotel={entry.candidate.madinahHotel} />
                    </dd>
                  </div>
                  <div className="p-4">
                    <dt className="mb-2 text-xs font-semibold text-muted-foreground">
                      Included Services &amp; Ziyarat
                    </dt>
                    <dd>
                      <InclusionsCellContent entry={entry} />
                    </dd>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-secondary/45 p-4">
                    <SeatsBadge candidate={entry.candidate} />
                    <div className="flex items-center gap-2">
                      <Button
                        nativeButton={false}
                        render={
                          <Link
                            href={`/umrah-packages/${entry.candidate.slug}`}
                          />
                        }
                        size="sm"
                        className="min-h-10 whitespace-nowrap bg-primary px-3 text-xs font-semibold text-primary-foreground"
                      >
                        View Details
                      </Button>
                    </div>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          {/* Desktop Side-by-Side Matrix (>= md) */}
          <div className="hidden overflow-x-auto rounded-2xl border border-border bg-card md:block">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Side-by-side comparison of selected Umrah packages for your
                family
              </caption>
              <thead>
                <tr className="border-b border-border bg-primary text-primary-foreground">
                  <th
                    scope="col"
                    className="w-48 p-4 align-top text-xs font-semibold text-gold"
                  >
                    Comparison Row
                  </th>
                  {matrix.entries.map((entry) => (
                    <th
                      key={entry.candidate.id}
                      scope="col"
                      className={cn(
                        "p-4 align-top border-l border-white/10",
                        entry.isCheapest &&
                          matrix.entries.length >= 2 &&
                          "bg-primary-hover"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-gold tabular-nums">
                              {entry.candidate.code}
                            </span>
                            <span className="text-xs font-medium text-primary-foreground/85">
                              {formatTierName(entry.candidate.tier)}
                            </span>
                          </div>
                          <Link
                            href={`/umrah-packages/${entry.candidate.slug}`}
                            className="text-sm leading-snug font-bold text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                          >
                            {entry.candidate.title}
                          </Link>
                          <span className="text-xs font-normal text-primary-foreground/85 tabular-nums">
                            <span className="font-mono">
                              {entry.candidate.durationDays}
                            </span>{" "}
                            Days
                          </span>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${entry.candidate.title}`}
                          onClick={() => handleRemoveCandidate(entry.candidate)}
                          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th
                    scope="row"
                    className="bg-secondary/45 p-4 align-top text-xs font-semibold text-primary"
                  >
                    Total Family Cost &amp; Room Split
                  </th>
                  {matrix.entries.map((entry) => (
                    <td
                      key={entry.candidate.id}
                      className={cn(
                        "border-l border-border p-4 align-top",
                        entry.isCheapest &&
                          matrix.entries.length >= 2 &&
                          "bg-accent/25"
                      )}
                    >
                      <PricingCellContent
                        entry={entry}
                        totalComparedCount={matrix.entries.length}
                      />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="bg-secondary/45 p-4 align-top text-xs font-semibold text-primary"
                  >
                    Flight, Airline &amp; Baggage
                  </th>
                  {matrix.entries.map((entry) => (
                    <td
                      key={entry.candidate.id}
                      className="border-l border-border p-4 align-top"
                    >
                      <FlightCellContent candidate={entry.candidate} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="bg-secondary/45 p-4 align-top text-xs font-semibold text-primary"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="size-3.5" aria-hidden="true" />
                      <span>Makkah Hotel</span>
                    </span>
                  </th>
                  {matrix.entries.map((entry) => (
                    <td
                      key={entry.candidate.id}
                      className="border-l border-border p-4 align-top"
                    >
                      <HotelCellContent hotel={entry.candidate.makkahHotel} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="bg-secondary/45 p-4 align-top text-xs font-semibold text-primary"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="size-3.5" aria-hidden="true" />
                      <span>Madinah Hotel</span>
                    </span>
                  </th>
                  {matrix.entries.map((entry) => (
                    <td
                      key={entry.candidate.id}
                      className="border-l border-border p-4 align-top"
                    >
                      <HotelCellContent hotel={entry.candidate.madinahHotel} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="bg-secondary/45 p-4 align-top text-xs font-semibold text-primary"
                  >
                    Included Services &amp; Ziyarat
                  </th>
                  {matrix.entries.map((entry) => (
                    <td
                      key={entry.candidate.id}
                      className="border-l border-border p-4 align-top"
                    >
                      <InclusionsCellContent entry={entry} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="bg-secondary/45 p-4 align-top text-xs font-semibold text-primary"
                  >
                    Live Seats &amp; Actions
                  </th>
                  {matrix.entries.map((entry) => (
                    <td
                      key={entry.candidate.id}
                      className="border-l border-border bg-secondary/20 p-4 align-top"
                    >
                      <div className="flex flex-col gap-3">
                        <div>
                          <SeatsBadge candidate={entry.candidate} />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            nativeButton={false}
                            render={
                              <Link
                                href={`/umrah-packages/${entry.candidate.slug}`}
                              />
                            }
                            size="sm"
                            className="min-h-9 whitespace-nowrap bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            <span>View Details</span>
                            <ArrowRight
                              data-icon="inline-end"
                              aria-hidden="true"
                            />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              handleRemoveCandidate(entry.candidate)
                            }
                            className="min-h-9 whitespace-nowrap border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          >
                            Remove
                          </Button>
                        </div>
                      </div>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* 1-Tap Share & Booking Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-gold-border/60 bg-accent/45 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5">
              <h3 className="font-heading text-sm font-bold text-primary">
                Share This Shortlist with Your Family
              </h3>
              <p className="text-xs text-muted-foreground">
                Send the exact totals and room mix to your family group or ask
                our Lahore desk to confirm live seats.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                nativeButton={false}
                render={
                  <a
                    href={matrix.familyWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-wa-surface="compare_family_share"
                  />
                }
                variant="outline"
                className="min-h-11 whitespace-nowrap border-border bg-card px-3.5 text-xs font-semibold text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Share2 data-icon="inline-start" aria-hidden="true" />
                <span>Share to Family WhatsApp</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleCopyShareLink}
                className="min-h-11 whitespace-nowrap border-border bg-card px-3.5 text-xs font-semibold text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {copyState === "copied" ? (
                  <Check data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <Copy data-icon="inline-start" aria-hidden="true" />
                )}
                <span>
                  {copyState === "copied"
                    ? "Copied"
                    : copyState === "error"
                      ? "Copy Failed"
                      : "Copy Compare Link"}
                </span>
              </Button>

              <Button
                nativeButton={false}
                render={
                  <a
                    href={matrix.agencyWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-wa-surface="compare_agency_inquiry"
                  />
                }
                className="min-h-11 whitespace-nowrap bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <MessageCircle data-icon="inline-start" aria-hidden="true" />
                <span>Ask Al Ramlah on WhatsApp</span>
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Searchable Add / Swap Finalist Picker */}
      <section
        id="compare-picker"
        aria-label="Add or swap Umrah packages"
        className="flex flex-col gap-4 border-t border-border pt-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-xl font-bold text-primary">
              Add or Swap Finalists ({selectedCandidates.length}/
              {MAX_COMPARE_FINALISTS})
            </h2>
            <p className="text-sm text-muted-foreground">
              Select up to 3 active Umrah packages (with flights or Land-Only).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: "All Modes" },
                { key: "with_flight", label: "With Flight" },
                { key: "land_only", label: "Land-Only" },
              ] as const
            ).map((opt) => (
              <Button
                key={opt.key}
                type="button"
                size="sm"
                variant={modeFilter === opt.key ? "default" : "outline"}
                aria-pressed={modeFilter === opt.key}
                onClick={() => setModeFilter(opt.key)}
                className="min-h-9 whitespace-nowrap text-xs font-semibold"
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="relative max-w-md">
          <label htmlFor="compare-picker-search" className="sr-only">
            Search Umrah packages by title, hotel, airline, or city
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="compare-picker-search"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search hotel, airline, city, or code…"
            className="h-11 border-input bg-card pl-9 text-sm"
          />
        </div>

        {filteredPool.length === 0 ? (
          <p className="rounded-xl border border-border bg-secondary/45 px-4 py-6 text-center text-sm text-muted-foreground">
            No matching packages found. Try clearing your search filter.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPool.map((item) => {
              const isInMatrix = selectedIds.has(item.id)
              const matrixFull =
                !isInMatrix && selectedCandidates.length >= MAX_COMPARE_FINALISTS
              return (
                <article
                  key={item.id}
                  className={cn(
                    "flex flex-col justify-between gap-3 rounded-xl border bg-card p-4",
                    isInMatrix ? "border-primary" : "border-border"
                  )}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono text-xs font-semibold text-gold-text tabular-nums">
                        {item.code}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-primary">
                        {item.packageMode === "land_only"
                          ? "Land-Only"
                          : item.gatewayCode || "With Flight"}
                      </span>
                    </div>
                    <h3 className="text-sm leading-snug font-bold text-foreground">
                      {item.title}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {item.makkahHotel?.name || "Makkah hotel TBC"} /{" "}
                      {item.madinahHotel?.name || "Madinah hotel TBC"}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex flex-col">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {item.durationDays} Days
                      </span>
                      {item.leadPricePkr !== null && item.leadPricePkr > 0 ? (
                        <span className="font-mono text-sm font-bold text-primary tabular-nums">
                          {formatPkr(item.leadPricePkr)}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-gold-text">
                          On Request
                        </span>
                      )}
                    </div>

                    {isInMatrix ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleRemoveCandidate(item)}
                        className="min-h-10 whitespace-nowrap border-primary bg-primary/5 text-xs font-semibold text-primary hover:bg-secondary"
                      >
                        <Check data-icon="inline-start" aria-hidden="true" />
                        <span>Selected</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={matrixFull}
                        title={
                          matrixFull ? "Compare list full (max 3)" : undefined
                        }
                        onClick={() => handleAddCandidate(item)}
                        className="min-h-10 whitespace-nowrap border-border bg-background text-xs font-semibold text-primary hover:border-gold-border hover:bg-secondary disabled:opacity-50"
                      >
                        <Plus data-icon="inline-start" aria-hidden="true" />
                        <span>{matrixFull ? "Full (3/3)" : "Add"}</span>
                      </Button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
