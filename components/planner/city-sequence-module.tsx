"use client"

import React from "react"
import {
  PlaneTakeoff,
  PlaneLanding,
  Check,
  CalendarDays,
  Minus,
  Plus,
  ArrowRight,
  Info,
} from "lucide-react"
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group"
import { useIsDesktopCalendar } from "@/components/ui/calendar"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { type CitySequence } from "@/lib/domain/date-chaining"
import { getTodayPktIso } from "@/lib/domain/date-formatters"
import { cn } from "@/lib/utils"
import { usePlanner, addDaysToDateString } from "./planner-context"
import { PlannerDatePicker, formatDisplayDate } from "./planner-date-picker"

interface SequenceOption {
  id: CitySequence
  label: string
  description: string
}

const SEQUENCES: SequenceOption[] = [
  {
    id: "makkah_madinah",
    label: "Makkah → Madinah",
    description:
      "Land at Jeddah Airport, perform Umrah in Makkah, travel to Madinah, and return from Madinah Airport",
  },
  {
    id: "madinah_makkah",
    label: "Madinah → Makkah",
    description:
      "Land at Madinah Airport, visit Madinah first, travel to Makkah for Umrah, and return from Jeddah Airport",
  },
  {
    id: "madinah_makkah_madinah",
    label: "Madinah → Makkah → Madinah",
    description:
      "Land at Madinah Airport, visit Madinah first, perform Umrah in Makkah, return to Madinah, and depart from Madinah Airport",
  },
  {
    id: "makkah_madinah_makkah",
    label: "Makkah → Madinah → Makkah",
    description:
      "Land at Jeddah Airport, perform Umrah in Makkah, visit Madinah, return to Makkah, and depart from Jeddah Airport",
  },
  {
    id: "makkah_madinah_jeddah",
    label: "Makkah → Madinah → Jeddah",
    description:
      "Land at Jeddah Airport, perform Umrah in Makkah, travel to Madinah, and return from Jeddah Airport",
  },
  {
    id: "makkah_only",
    label: "Makkah Only",
    description:
      "Land at Jeddah Airport, stay in Makkah, and depart from Jeddah Airport",
  },
  {
    id: "madinah_only",
    label: "Madinah Only",
    description:
      "Land at Madinah Airport, stay in Madinah, and depart from Madinah Airport",
  },
]

export interface CitySequenceModuleProps {
  headingLevel?: "h2" | "h3"
}

export function CitySequenceModule({
  headingLevel = "h2",
}: CitySequenceModuleProps) {
  const {
    pillars,
    hasCityLegs,
    dates,
    itinerary,
    setCitySequence,
    setArrivalDate,
    updateStay,
    togglePillar,
  } = usePlanner()

  const isDesktop = useIsDesktopCalendar()
  const todayPktIso = React.useMemo(() => getTodayPktIso(), [])
  const { citySequence, entryAirport, exitAirport } = itinerary

  if (!hasCityLegs) {
    return null
  }

  const MainHeadingTag = headingLevel
  const SubHeadingTag = headingLevel === "h2" ? "h3" : "h4"
  const StayLegTag = headingLevel === "h2" ? "h4" : "span"

  const startsInMakkah = citySequence.startsWith("makkah")
  const showSelfTransferNotice = startsInMakkah && !pillars.transport

  return (
    <div className="flex w-full flex-col gap-6">
      {/* Section 1: Sacred City Sequence & Stay Schedule */}
      <div className="w-full border-b border-border pb-6">
        <div className="mb-4">
          <MainHeadingTag className="font-heading text-base leading-snug font-bold text-primary sm:text-lg">
            Sacred City Sequence &amp; Stay Schedule
          </MainHeadingTag>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            Choose your pilgrimage flow (including single-city Makkah or Madinah
            stays). Hotel stays and city transfers chain back-to-back.
          </p>
        </div>

        {/* Sequence Options — OD-09a: All 7 sequences remain selectable even when Visa is ON */}
        <ToggleGroup
          multiple={false}
          value={[citySequence]}
          onValueChange={(vals) => {
            const next = vals[0]
            if (next) {
              setCitySequence(next as CitySequence)
            }
          }}
          className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {SEQUENCES.map((seq) => {
            const isSelected = citySequence === seq.id
            return (
              <ToggleGroupItem
                key={seq.id}
                value={seq.id}
                className={cn(
                  "group relative flex h-auto w-full flex-col items-start justify-between rounded-xl border p-3 text-left whitespace-normal transition-colors focus-visible:ring-2 focus-visible:ring-ring active:opacity-95 motion-reduce:transition-none",
                  isSelected
                    ? "border-primary bg-primary/5 ring-1 ring-primary/20 aria-pressed:bg-primary/5"
                    : "border-border bg-card hover:border-gold-border hover:bg-secondary/60"
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-xs leading-snug font-bold tracking-tight",
                      isSelected ? "text-primary" : "text-foreground"
                    )}
                  >
                    {seq.label}
                  </span>
                  <div
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors motion-reduce:transition-none",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card group-hover:border-gold-border"
                    )}
                  >
                    {isSelected && (
                      <Check
                        className="size-2.5 stroke-[3]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </div>
                <p className="mt-1 text-xs leading-snug font-normal text-muted-foreground">
                  {seq.description}
                </p>
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>

        {/* Read-Only Entry & Exit Airport Bar (Invariant #3: Makkah-first locks Entry Airport to JED) */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl bg-secondary/80 px-3.5 py-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-gold">
              <PlaneTakeoff className="size-4" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-xs leading-snug font-semibold text-gold-text">
                Entry Airport{" "}
                {startsInMakkah ? "(Makkah-First Locked)" : ""}
              </span>
              <div className="text-xs leading-snug font-bold text-primary sm:text-sm">
                {entryAirport === "JED"
                  ? "Jeddah Airport (JED)"
                  : "Madinah Airport (MED)"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-secondary/80 px-3.5 py-3">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-gold">
              <PlaneLanding className="size-4" aria-hidden="true" />
            </div>
            <div>
              <span className="block text-xs leading-snug font-semibold text-gold-text">
                Exit Airport
              </span>
              <div className="text-xs leading-snug font-bold text-primary sm:text-sm">
                {exitAirport === "MED"
                  ? "Madinah Airport (MED)"
                  : "Jeddah Airport (JED)"}
              </div>
            </div>
          </div>
        </div>

        {/* OD-09c: Explicit self-transfer advisory when Makkah-first and Ground Transport is disabled */}
        {showSelfTransferNotice && (
          <Alert
            role="status"
            className="mt-4 rounded-xl border-gold-border bg-secondary p-3.5 pr-3.5 sm:pr-44"
          >
            <Info className="size-4 text-gold-text" aria-hidden="true" />
            <AlertTitle className="text-xs leading-snug font-bold text-primary">
              Jeddah (JED) → Makkah Self-Transfer Notice
            </AlertTitle>
            <AlertDescription className="text-xs leading-snug text-foreground">
              Makkah has no commercial airport, so Entry Airport remains locked
              to <strong>Jeddah (JED)</strong>. Because Ground Transport is
              currently turned off, you will arrange your own Jeddah Airport →
              Makkah transfer.
            </AlertDescription>
            <AlertAction className="static mt-2 sm:absolute sm:top-3 sm:right-3 sm:mt-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => togglePillar("transport")}
                className="border-primary bg-card text-xs font-bold text-primary hover:bg-primary hover:text-primary-foreground"
              >
                + Add Ground Transfer
              </Button>
            </AlertAction>
          </Alert>
        )}

        {/* City Stay Dates & Duration Schedule */}
        {itinerary.stays.length > 0 && (
          <div className="mt-5 border-t border-border pt-5">
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-gold">
                <CalendarDays className="size-3.5" aria-hidden="true" />
              </div>
              <div>
                <SubHeadingTag className="text-sm leading-snug font-bold text-primary">
                  City Stay Dates &amp; Duration Schedule
                </SubHeadingTag>
                <p className="text-xs leading-snug text-muted-foreground">
                  Check-out of each leg chains directly to check-in of the next
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {itinerary.stays.map((stay, idx) => {
                const isFirst = idx === 0
                const prevStay = idx > 0 ? itinerary.stays[idx - 1] : null

                return (
                  <div
                    key={stay.stayOrder}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 md:flex-row md:items-center"
                  >
                    {/* Left: Stay Title & City */}
                    <div className="flex min-w-[160px] items-center gap-2.5">
                      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">
                        {stay.stayOrder}
                      </div>
                      <div>
                        <span className="block text-xs leading-snug font-semibold text-gold-text tabular-nums">
                          Stay {stay.stayOrder}
                        </span>
                        <StayLegTag className="block text-xs leading-snug font-bold text-primary">
                          {stay.city === "makkah" ? "Makkah" : "Madinah"}
                        </StayLegTag>
                      </div>
                    </div>

                    {/* Center: Check-In & Check-Out Date Pickers (satisfies AC-10) */}
                    <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                      <PlannerDatePicker
                        label="Check-In Date"
                        value={stay.checkInDate}
                        minDate={
                          isFirst
                            ? todayPktIso
                            : addDaysToDateString(prevStay!.checkInDate, 1)
                        }
                        rangeStart={stay.checkInDate}
                        rangeEnd={stay.checkOutDate}
                        numberOfMonths={isDesktop ? 2 : 1}
                        onChange={(iso) => {
                          if (isFirst) {
                            setArrivalDate(iso)
                          } else {
                            updateStay(stay.stayOrder, { checkInDate: iso })
                          }
                        }}
                      />

                      <PlannerDatePicker
                        label="Check-Out Date"
                        value={stay.checkOutDate}
                        minDate={addDaysToDateString(stay.checkInDate, 1)}
                        rangeStart={stay.checkInDate}
                        rangeEnd={stay.checkOutDate}
                        numberOfMonths={isDesktop ? 2 : 1}
                        onChange={(iso) =>
                          updateStay(stay.stayOrder, { checkOutDate: iso })
                        }
                      />
                    </div>

                    {/* Right: Nights Adjuster */}
                    <div className="flex shrink-0 items-center gap-2 border-t border-border pt-2 md:border-t-0 md:border-l md:pt-0 md:pl-3">
                      <span className="text-xs font-medium text-muted-foreground md:hidden">
                        Nights:
                      </span>
                      <ButtonGroup>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          disabled={stay.nights <= 1}
                          onClick={() =>
                            updateStay(stay.stayOrder, {
                              nights: Math.max(1, stay.nights - 1),
                            })
                          }
                          title="Decrease nights"
                          aria-label="Decrease nights"
                          className="bg-secondary"
                        >
                          <Minus className="size-3" aria-hidden="true" />
                        </Button>

                        <ButtonGroupText className="w-20 justify-center border-border bg-card px-1 text-xs font-bold text-primary tabular-nums">
                          {stay.nights}{" "}
                          {stay.nights === 1 ? "Night" : "Nights"}
                        </ButtonGroupText>

                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          onClick={() =>
                            updateStay(stay.stayOrder, {
                              nights: stay.nights + 1,
                            })
                          }
                          title="Increase nights"
                          aria-label="Increase nights"
                          className="bg-secondary"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                        </Button>
                      </ButtonGroup>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Travel Window */}
      <div className="w-full border-b border-border pb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <MainHeadingTag className="flex items-center gap-2 font-heading text-base leading-snug font-bold text-primary sm:text-lg">
            <CalendarDays className="size-4 text-gold-text" aria-hidden="true" />
            <span>Travel Window</span>
          </MainHeadingTag>
          <Badge
            variant="outline"
            className="border-gold-border/60 bg-secondary px-3 py-0.5 text-xs font-semibold text-gold-text tabular-nums"
          >
            {dates.totalKsaDays} {dates.totalKsaDays === 1 ? "Day" : "Days"}{" "}
            Total
          </Badge>
        </div>

        <div className="flex flex-col gap-2.5 rounded-xl border border-gold-border/40 bg-secondary/70 p-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-primary tabular-nums sm:text-base">
              {formatDisplayDate(dates.arrivalDate)}
            </span>
            <ArrowRight
              className="size-4 text-gold-text"
              aria-hidden="true"
            />
            <span className="text-sm font-bold text-primary tabular-nums sm:text-base">
              {formatDisplayDate(dates.departureDate)}
            </span>
          </div>
          <p className="border-t border-border pt-2 text-xs leading-snug text-muted-foreground">
            Calculated automatically from your chained city stay dates.
          </p>
        </div>
      </div>
    </div>
  )
}
