"use client"

import * as React from "react"
import { RotateCcw } from "lucide-react"
import { cn } from "cn"
import { AirlineLogo } from "@/components/public/airline-logo"
import { formatPkr } from "@/components/public/public-utils"
import { Checkbox } from "@/components/ui/checkbox"
import { Slider } from "@/components/ui/slider"
import {
  DEPARTURE_TIME_WINDOW_DEFINITIONS,
  type DepartureTimeWindowKey,
  type GroupTicketStopsFilterKey,
} from "@/lib/domain/group-ticket-display"

export interface FilterRailAirlineOption {
  readonly carrierKey: string
  readonly shortName: string
  readonly iataCode: string | null
  readonly logoUrl: string | null
  readonly count: number
  readonly lowestAdultPkr: number | null
}

export interface GroupTicketsFilterRailProps {
  readonly stopsFilter: GroupTicketStopsFilterKey
  readonly stopsCounts: Readonly<Record<GroupTicketStopsFilterKey, number>>
  readonly onStopsFilterChange: (next: GroupTicketStopsFilterKey) => void
  readonly priceBounds: { readonly min: number; readonly max: number }
  readonly maxPriceFilter: number | null
  readonly onMaxPriceFilterChange: (next: number | null) => void
  readonly selectedTimeWindows: ReadonlyArray<DepartureTimeWindowKey>
  readonly timeWindowCounts: Readonly<Record<DepartureTimeWindowKey, number>>
  readonly onToggleTimeWindow: (key: DepartureTimeWindowKey) => void
  readonly airlineOptions: ReadonlyArray<FilterRailAirlineOption>
  readonly selectedAirlines: ReadonlyArray<string>
  readonly onToggleAirline: (carrierKey: string) => void
  readonly onSelectOnlyAirline: (carrierKey: string) => void
  readonly onClearAirlines: () => void
  readonly hasActiveFilters: boolean
  readonly onResetAllFilters: () => void
  readonly idPrefix?: string
}

export function GroupTicketsFilterRail({
  stopsFilter,
  stopsCounts,
  onStopsFilterChange,
  priceBounds,
  maxPriceFilter,
  onMaxPriceFilterChange,
  selectedTimeWindows,
  timeWindowCounts,
  onToggleTimeWindow,
  airlineOptions,
  selectedAirlines,
  onToggleAirline,
  onSelectOnlyAirline,
  onClearAirlines,
  hasActiveFilters,
  onResetAllFilters,
  idPrefix = "rail",
}: GroupTicketsFilterRailProps): React.ReactElement {
  const stopsOptions = React.useMemo(() => {
    const base: Array<{
      key: GroupTicketStopsFilterKey
      label: string
      count: number
    }> = [
      { key: "any", label: "Any", count: stopsCounts.any },
      { key: "direct", label: "Non-stop", count: stopsCounts.direct },
      { key: "one_stop", label: "1 Stop", count: stopsCounts.one_stop },
    ]
    if (stopsCounts.two_plus > 0 || stopsFilter === "two_plus") {
      base.push({
        key: "two_plus",
        label: "2+ Stops",
        count: stopsCounts.two_plus,
      })
    }
    return base
  }, [stopsCounts, stopsFilter])

  const showPriceSlider =
    priceBounds.max > 0 && priceBounds.max > priceBounds.min
  const effectiveSliderValue =
    maxPriceFilter !== null
      ? Math.max(priceBounds.min, Math.min(priceBounds.max, maxPriceFilter))
      : priceBounds.max

  return (
    <div className="flex flex-col divide-y divide-border/75">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3">
        <span className="text-sm font-bold text-foreground">Filter by</span>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onResetAllFilters}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
        ) : null}
      </div>

      {/* 1. Stops */}
      <div className="py-3.5">
        <span className="mb-2 block text-xs font-bold text-foreground">
          Stops
        </span>
        <div
          role="radiogroup"
          aria-label="Filter by flight stops"
          className="flex flex-wrap gap-1.5"
        >
          {stopsOptions.map((opt) => {
            const isSelected = stopsFilter === opt.key
            return (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onStopsFilterChange(opt.key)}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
                  isSelected
                    ? "border-primary bg-accent/70 font-bold text-primary"
                    : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/60"
                )}
              >
                <span>{opt.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {opt.count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Airlines */}
      {airlineOptions.length > 0 ? (
        <div className="py-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground">Airlines</span>
            {selectedAirlines.length > 0 ? (
              <button
                type="button"
                onClick={onClearAirlines}
                className="text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
              >
                All
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-1">
            {airlineOptions.map((airline) => {
              const isChecked = selectedAirlines.includes(airline.carrierKey)
              const safeKey = airline.carrierKey.replace(
                /[^a-zA-Z0-9_-]/g,
                "-"
              )
              const checkboxId = `${idPrefix}-airline-${safeKey}`

              return (
                <div
                  key={airline.carrierKey}
                  className="group flex min-h-9 items-center justify-between gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-secondary/60"
                >
                  <label
                    htmlFor={checkboxId}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2"
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={isChecked}
                      aria-label={`Filter by ${airline.shortName}`}
                      onCheckedChange={() =>
                        onToggleAirline(airline.carrierKey)
                      }
                    />
                    <AirlineLogo
                      airlineName={airline.shortName}
                      iataCode={airline.iataCode}
                      logoUrl={airline.logoUrl}
                      size="sm"
                    />
                    <span className="truncate text-xs font-semibold text-foreground">
                      {airline.shortName}
                    </span>
                  </label>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectOnlyAirline(airline.carrierKey)}
                      aria-label={`Show only ${airline.shortName} flights`}
                      className="hidden rounded px-1.5 py-0.5 text-xs font-semibold text-primary group-focus-within:inline-flex group-hover:inline-flex hover:bg-accent/70 focus-visible:inline-flex focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
                    >
                      Only
                    </button>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {airline.lowestAdultPkr !== null &&
                      airline.lowestAdultPkr > 0
                        ? formatPkr(airline.lowestAdultPkr)
                        : airline.count}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {/* 3. Departure Time */}
      <div className="py-3.5">
        <span className="mb-2 block text-xs font-bold text-foreground">
          Outbound time
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {DEPARTURE_TIME_WINDOW_DEFINITIONS.map((win) => {
            const isSelected = selectedTimeWindows.includes(win.key)
            const count = timeWindowCounts[win.key] ?? 0
            return (
              <button
                key={win.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggleTimeWindow(win.key)}
                className={cn(
                  "flex min-h-11 flex-col items-start justify-center rounded-xl border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
                  isSelected
                    ? "border-primary bg-accent/70 text-primary"
                    : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/60"
                )}
              >
                <span className="text-xs font-bold">{win.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {win.rangeLabel} ({count})
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 4. Max Price Slider */}
      {showPriceSlider ? (
        <div className="py-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground">
              Max adult fare
            </span>
            <span className="text-xs font-bold text-foreground tabular-nums">
              {formatPkr(effectiveSliderValue)}
            </span>
          </div>
          <label className="block px-1 py-1.5">
            <span className="sr-only">Maximum adult ticket price in PKR</span>
            <Slider
              min={priceBounds.min}
              max={priceBounds.max}
              step={1000}
              value={[effectiveSliderValue]}
              onValueChange={(val) => {
                const numeric = Array.isArray(val) ? val[0] : val
                if (typeof numeric === "number") {
                  onMaxPriceFilterChange(
                    numeric >= priceBounds.max ? null : numeric
                  )
                }
              }}
            />
          </label>
          <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
            <span>{formatPkr(priceBounds.min)}</span>
            <span>{formatPkr(priceBounds.max)}</span>
          </div>
        </div>
      ) : null}
    </div>
  )
}
