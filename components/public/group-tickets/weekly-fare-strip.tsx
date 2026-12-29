"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "cn"
import { formatCompactPkrFare } from "@/lib/domain/date-formatters"

export interface WeeklyFareStripDayItem {
  readonly isoDate: string
  readonly monthKey: string
  readonly monthLabel: string
  readonly weekdayShort: string
  readonly dayMonthLabel: string
  readonly count: number
  readonly lowestPkr: number | null
}

export interface WeeklyFareStripProps {
  readonly items: ReadonlyArray<WeeklyFareStripDayItem>
  readonly totalFlightsCount: number
  readonly minOverallPkr: number | null
  readonly cheapestVisibleThresholdPkr: number | null
  readonly selectedDate: string
  readonly showPrices: boolean
  readonly canScrollLeft: boolean
  readonly canScrollRight: boolean
  readonly dateStripRef: React.RefObject<HTMLDivElement | null>
  readonly onStripScroll: () => void
  readonly onScrollByDirection: (direction: -1 | 1) => void
  readonly onSelectDate: (isoDate: string) => void
  readonly onClearDate: () => void
}

export function WeeklyFareStrip({
  items,
  totalFlightsCount,
  minOverallPkr,
  cheapestVisibleThresholdPkr,
  selectedDate,
  showPrices,
  canScrollLeft,
  canScrollRight,
  dateStripRef,
  onStripScroll,
  onScrollByDirection,
  onSelectDate,
  onClearDate,
}: WeeklyFareStripProps): React.ReactElement | null {
  if (items.length === 0 && !selectedDate) return null

  return (
    <div
      className="relative flex min-h-11 w-full max-w-full min-w-0 items-center gap-1.5 overflow-hidden"
      role="region"
      aria-label="Quick departure dates"
    >
      <button
        type="button"
        onClick={() => onScrollByDirection(-1)}
        disabled={!canScrollLeft}
        aria-label="Scroll dates left"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary/50 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-35 motion-reduce:transition-none"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>

      <div
        ref={dateStripRef}
        onScroll={onStripScroll}
        className="relative no-scrollbar flex min-w-0 flex-1 snap-x snap-mandatory items-center gap-1.5 overflow-x-auto py-0.5"
      >
        <button
          type="button"
          onClick={onClearDate}
          aria-pressed={!selectedDate}
          className={cn(
            "inline-flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
            !selectedDate
              ? "border-primary bg-accent/70 font-bold text-primary"
              : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/60"
          )}
        >
          <span className="text-xs font-bold">All dates</span>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {showPrices && minOverallPkr !== null && minOverallPkr > 0
              ? `from ${formatCompactPkrFare(minOverallPkr)}`
              : `${totalFlightsCount}`}
          </span>
        </button>

        {items.map((item) => {
          const isSelected = selectedDate === item.isoDate
          const isLowestDeal = Boolean(
            showPrices &&
            cheapestVisibleThresholdPkr !== null &&
            item.lowestPkr !== null &&
            item.lowestPkr > 0 &&
            item.lowestPkr <= cheapestVisibleThresholdPkr
          )
          const priceLabel =
            showPrices && item.lowestPkr !== null && item.lowestPkr > 0
              ? `PKR ${formatCompactPkrFare(item.lowestPkr)}`
              : `${item.count} ${item.count === 1 ? "flight" : "flights"}`

          return (
            <button
              key={item.isoDate}
              type="button"
              data-date-card={item.isoDate}
              aria-pressed={isSelected}
              onClick={() =>
                isSelected ? onClearDate() : onSelectDate(item.isoDate)
              }
              className={cn(
                "relative inline-flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-xl border px-3 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
                isSelected
                  ? "border-primary bg-accent/70 text-primary"
                  : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-secondary/60"
              )}
            >
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {item.weekdayShort}{" "}
                <span className="font-bold text-foreground">
                  {item.dayMonthLabel}
                </span>
              </span>
              <span
                className={cn(
                  "text-xs font-bold tabular-nums",
                  isSelected
                    ? "text-primary"
                    : isLowestDeal
                      ? "text-status-success"
                      : "text-foreground"
                )}
              >
                {priceLabel}
              </span>
              {showPrices && item.lowestPkr !== null && item.lowestPkr > 0 ? (
                <span className="sr-only">
                  , {item.count} {item.count === 1 ? "flight" : "flights"}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        onClick={() => onScrollByDirection(1)}
        disabled={!canScrollRight}
        aria-label="Scroll dates right"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary/50 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-35 motion-reduce:transition-none"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}
