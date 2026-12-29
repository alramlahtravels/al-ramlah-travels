"use client"

import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  MessageCircle,
  Minus,
  Plus,
} from "lucide-react"
import type { Matcher } from "react-day-picker"
import { formatPkr } from "@/components/public/public-utils"
import { useTrackedWaMeUrl } from "@/components/seo/utm-tracker"
import {
  VISA_BUILDER_FALLBACK_RATE_LABEL,
  type NormalizedVisaTierRow,
} from "@/components/seo/guides-visa-data"
import { Button } from "@/components/ui/button"
import {
  Calendar,
  useIsDesktopCalendar,
  type CalendarStayWindow,
} from "@/components/ui/calendar"
import { FieldLabel } from "@/components/ui/field"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { CalendarFooterBar } from "@/components/ui/themed-date-picker"
import {
  addDaysIso,
  formatDisplayDate,
  getTodayPktDate,
  getTodayPktIso,
  parseIsoCalendarDate,
  toIsoCalendarDate,
} from "@/lib/domain/date-formatters"
import {
  calculateVisaTierAndCost,
  departureDateFromDurationDays,
} from "@/lib/domain/visa-calc"

export interface VisaEstimatorCardProps {
  tierRows: ReadonlyArray<NormalizedVisaTierRow>
  whatsappNumber: string
  selectedTierOverride?: {
    tier: "short_term" | "long_term"
    nonce: number
  } | null
  onDerivedTierChange?: (
    tier: "short_term" | "long_term",
    totalDays: number
  ) => void
}

const MAX_ADULTS = 20
const MAX_CHILDREN = 15
/** Maximum inclusive Saudi Umrah visa duration (`totalKsaDays = stayNights + 1` in `visa-calc.ts`; not exported there). */
const MAX_UMRAH_VISA_DAYS = 90
/** Maximum stay nights (`90 - 1 = 89`) matching `departureDateFromDurationDays(arrivalDate, 90)`. */
const MAX_UMRAH_STAY_NIGHTS = MAX_UMRAH_VISA_DAYS - 1
const DEFAULT_START_OFFSET_DAYS = 10
const DEFAULT_STAY_DAYS = 14

interface VisaDateFieldProps {
  id: string
  label: string
  value: string
  minDate: string
  maxDate?: string
  stayWindow?: CalendarStayWindow
  numberOfMonths?: number
  footerHint?: string
  todayPktDate: Date
  onChange: (nextIso: string) => void
}

function VisaDateField({
  id,
  label,
  value,
  minDate,
  maxDate,
  stayWindow,
  numberOfMonths = 1,
  footerHint,
  todayPktDate,
  onChange,
}: VisaDateFieldProps): React.ReactElement {
  const [open, setOpen] = React.useState(false)

  const selectedDate = React.useMemo(() => parseIsoCalendarDate(value), [value])
  const minDateObj = React.useMemo(
    () => parseIsoCalendarDate(minDate),
    [minDate]
  )
  const maxDateObj = React.useMemo(
    () => parseIsoCalendarDate(maxDate),
    [maxDate]
  )

  const anchorMonth = React.useMemo(
    () => selectedDate ?? minDateObj ?? todayPktDate,
    [selectedDate, minDateObj, todayPktDate]
  )
  const anchorKey = toIsoCalendarDate(anchorMonth)
  const [monthState, setMonthState] = React.useState<{
    anchorKey: string
    month: Date
  }>(() => ({
    anchorKey,
    month: anchorMonth,
  }))
  const displayedMonth =
    monthState.anchorKey === anchorKey ? monthState.month : anchorMonth

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        setMonthState({ anchorKey, month: anchorMonth })
      }
      setOpen(nextOpen)
    },
    [anchorKey, anchorMonth]
  )

  const disabledMatcher = React.useMemo<Matcher | Matcher[] | undefined>(() => {
    const matchers: Matcher[] = []
    if (minDateObj) matchers.push({ before: minDateObj })
    if (maxDateObj) matchers.push({ after: maxDateObj })
    return matchers.length > 0 ? matchers : undefined
  }, [minDateObj, maxDateObj])

  return (
    <div className="flex w-full flex-col gap-1.5">
      <FieldLabel
        htmlFor={id}
        className="text-xs font-semibold text-foreground"
      >
        {label}
      </FieldLabel>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              className="min-h-11 w-full justify-between gap-2 rounded-xl border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none sm:text-sm"
            />
          }
        >
          <span className="truncate tabular-nums">
            {formatDisplayDate(value, value)}
          </span>
          <CalendarDays
            className="size-4 shrink-0 text-gold-text"
            aria-hidden="true"
          />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-auto rounded-2xl border border-border bg-popover p-0"
        >
          {/* satisfies AC-11: linked stayWindow, PKT today, and no today <td> collision */}
          <Calendar
            mode="single"
            selected={selectedDate}
            defaultMonth={anchorMonth}
            month={displayedMonth}
            onMonthChange={(nextMonth) =>
              setMonthState({ anchorKey, month: nextMonth })
            }
            today={todayPktDate}
            numberOfMonths={numberOfMonths}
            stayWindow={stayWindow}
            onSelect={(day) => {
              if (!day) return
              const nextIso = toIsoCalendarDate(day)
              if (nextIso) {
                onChange(nextIso)
                setOpen(false)
              }
            }}
            disabled={disabledMatcher}
            autoFocus
          />
          <CalendarFooterBar hint={footerHint} />
        </PopoverContent>
      </Popover>
    </div>
  )
}

interface TravellerStepperProps {
  label: string
  hint: string
  value: number
  min: number
  max: number
  decrementLabel: string
  incrementLabel: string
  onDecrement: () => void
  onIncrement: () => void
}

function TravellerStepper({
  label,
  hint,
  value,
  min,
  max,
  decrementLabel,
  incrementLabel,
  onDecrement,
  onIncrement,
}: TravellerStepperProps): React.ReactElement {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={value <= min}
          onClick={onDecrement}
          aria-label={decrementLabel}
          className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none"
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span className="w-8 text-center font-mono text-sm font-bold text-primary tabular-nums">
          {value}
        </span>
        <button
          type="button"
          disabled={value >= max}
          onClick={onIncrement}
          aria-label={incrementLabel}
          className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export function VisaEstimatorCard({
  tierRows,
  whatsappNumber,
  selectedTierOverride,
  onDerivedTierChange,
}: VisaEstimatorCardProps): React.ReactElement {
  const isDesktop = useIsDesktopCalendar()
  const todayPktIso = React.useMemo(() => getTodayPktIso(), [])
  const todayPktDate = React.useMemo(() => getTodayPktDate(), [])
  const [arrivalDate, setArrivalDate] = React.useState<string>(() =>
    addDaysIso(todayPktIso, DEFAULT_START_OFFSET_DAYS)
  )
  const [departureState, setDepartureState] = React.useState<{
    value: string
    overrideNonce: number | null
  }>(() => ({
    value: departureDateFromDurationDays(
      addDaysIso(todayPktIso, DEFAULT_START_OFFSET_DAYS),
      DEFAULT_STAY_DAYS
    ),
    overrideNonce: null,
  }))
  const activeOverrideNonce = selectedTierOverride?.nonce ?? null
  const departureDate =
    selectedTierOverride && activeOverrideNonce !== departureState.overrideNonce
      ? departureDateFromDurationDays(
          arrivalDate,
          selectedTierOverride.tier === "short_term" ? 14 : 45
        )
      : departureState.value
  const setDepartureDate = React.useCallback(
    (nextValue: string) => {
      setDepartureState({
        value: nextValue,
        overrideNonce: activeOverrideNonce,
      })
    },
    [activeOverrideNonce]
  )

  const maxDepartureDate = React.useMemo(
    () => addDaysIso(arrivalDate, MAX_UMRAH_STAY_NIGHTS),
    [arrivalDate]
  )
  const stayWindow = React.useMemo<CalendarStayWindow>(
    () => ({ from: arrivalDate, to: departureDate }),
    [arrivalDate, departureDate]
  )

  const [adults, setAdults] = React.useState(1)
  const [children, setChildren] = React.useState(0)
  const [infants, setInfants] = React.useState(0)

  const totalPassports = adults + children + infants

  const shortRow = tierRows.find((r) => r.tier === "short_term")
  const longRow = tierRows.find((r) => r.tier === "long_term")

  const calc = React.useMemo(
    () =>
      calculateVisaTierAndCost(
        arrivalDate,
        departureDate,
        totalPassports,
        {
          shortTermPricePkr: shortRow?.pricePkr ?? 0,
          longTermPricePkr: longRow?.pricePkr ?? 0,
        },
        { withMasar: false, allowOverMaxDays: true }
      ),
    [
      arrivalDate,
      departureDate,
      totalPassports,
      shortRow?.pricePkr,
      longRow?.pricePkr,
    ]
  )

  React.useEffect(() => {
    onDerivedTierChange?.(calc.tier, calc.totalKsaDays)
  }, [calc.tier, calc.totalKsaDays, onDerivedTierChange])

  const exceedsNinetyDayCap =
    calc.isValidDateRange && calc.totalKsaDays > MAX_UMRAH_VISA_DAYS
  const activeTierRow = calc.tier === "short_term" ? shortRow : longRow
  const perPassportPkr =
    !exceedsNinetyDayCap && activeTierRow?.pricePkr !== undefined
      ? activeTierRow.pricePkr
      : null
  const estimatedTotalPkr =
    perPassportPkr !== null ? perPassportPkr * totalPassports : null

  const handleArrivalChange = (nextArrival: string) => {
    const priorSpanDays = Math.min(
      MAX_UMRAH_VISA_DAYS,
      Math.max(1, calc.totalKsaDays)
    )
    setArrivalDate(nextArrival)
    if (departureDate < nextArrival) {
      setDepartureDate(
        departureDateFromDurationDays(nextArrival, priorSpanDays)
      )
    } else {
      setDepartureDate(departureDate)
    }
  }

  const handleDepartureChange = (nextDeparture: string) => {
    if (nextDeparture < arrivalDate) {
      setDepartureDate(arrivalDate)
      return
    }
    if (maxDepartureDate && nextDeparture > maxDepartureDate) {
      setDepartureDate(maxDepartureDate)
      return
    }
    setDepartureDate(nextDeparture)
  }

  const handleAdultsChange = (nextAdults: number) => {
    const clamped = Math.max(1, Math.min(MAX_ADULTS, nextAdults))
    setAdults(clamped)
    if (infants > clamped) {
      setInfants(clamped)
    }
  }

  const tierSummaryLabel = exceedsNinetyDayCap
    ? "Exceeds 90-Day Visa Cap"
    : calc.tier === "short_term"
      ? "Short-Term Visa"
      : "Long-Term Visa"

  const waMessage = React.useMemo(() => {
    const tierNote = exceedsNinetyDayCap
      ? "Exceeds 90-day cap (needs adjustment)"
      : calc.tier === "short_term"
        ? "Short-Term (1 to 30 days)"
        : "Long-Term (31 to 90 days)"
    const totalNote =
      estimatedTotalPkr !== null
        ? formatPkr(estimatedTotalPkr)
        : "Live PKR Tariff Confirmation"
    return [
      "Assalam o Alaikum Al Ramlah Travels, I would like a Saudi Umrah e-Visa quote.",
      `KSA Dates: ${formatDisplayDate(arrivalDate)} to ${formatDisplayDate(departureDate)} (${calc.totalKsaDays} inclusive days, ${tierNote})`,
      `Passports: ${adults} Adults, ${children} Children, ${infants} Infants (${totalPassports} total)`,
      `Estimated Visa Total: ${totalNote}`,
    ].join("\n")
  }, [
    adults,
    arrivalDate,
    calc.tier,
    calc.totalKsaDays,
    children,
    departureDate,
    estimatedTotalPkr,
    exceedsNinetyDayCap,
    infants,
    totalPassports,
  ])

  const whatsappHref = useTrackedWaMeUrl(whatsappNumber, waMessage)

  const builderHref = React.useMemo(() => {
    const params = new URLSearchParams()
    params.set("preset", "visa_only")
    const effectiveDep = exceedsNinetyDayCap
      ? departureDateFromDurationDays(arrivalDate, MAX_UMRAH_VISA_DAYS)
      : departureDate > arrivalDate
        ? departureDate
        : addDaysIso(arrivalDate, 1)
    if (arrivalDate) {
      params.set("arrivalDate", arrivalDate)
    }
    if (effectiveDep) {
      params.set("departureDate", effectiveDep)
    }
    params.set("adults", String(adults))
    if (children > 0) {
      params.set("children", String(children))
    }
    if (infants > 0) {
      params.set("infants", String(infants))
    }
    return `/custom-umrah?${params.toString()}`
  }, [
    adults,
    arrivalDate,
    children,
    departureDate,
    exceedsNinetyDayCap,
    infants,
  ])

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 text-foreground">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold tracking-[-0.015em] text-primary">
          Instant Visa PKR Estimator
        </h2>
        <p className="text-sm text-muted-foreground">
          Pick your travel dates to see your exact passport total.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <VisaDateField
          id="visa-calc-arrival-date"
          label="KSA Arrival"
          value={arrivalDate}
          minDate={todayPktIso}
          stayWindow={stayWindow}
          numberOfMonths={isDesktop ? 2 : 1}
          todayPktDate={todayPktDate}
          onChange={handleArrivalChange}
        />
        <VisaDateField
          id="visa-calc-departure-date"
          label="KSA Departure"
          value={departureDate}
          minDate={arrivalDate}
          maxDate={maxDepartureDate}
          stayWindow={stayWindow}
          numberOfMonths={isDesktop ? 2 : 1}
          footerHint="90 inclusive KSA days maximum"
          todayPktDate={todayPktDate}
          onChange={handleDepartureChange}
        />
      </div>

      <div className="divide-y divide-border border-y border-border">
        <TravellerStepper
          label="Adults"
          hint="12+ years"
          value={adults}
          min={1}
          max={MAX_ADULTS}
          decrementLabel="Decrease adults"
          incrementLabel="Increase adults"
          onDecrement={() => handleAdultsChange(adults - 1)}
          onIncrement={() => handleAdultsChange(adults + 1)}
        />
        <TravellerStepper
          label="Children"
          hint="2–11 years"
          value={children}
          min={0}
          max={MAX_CHILDREN}
          decrementLabel="Decrease children"
          incrementLabel="Increase children"
          onDecrement={() => setChildren((c) => Math.max(0, c - 1))}
          onIncrement={() =>
            setChildren((c) => Math.min(MAX_CHILDREN, c + 1))
          }
        />
        <TravellerStepper
          label="Infants"
          hint="Under 2 years"
          value={infants}
          min={0}
          max={adults}
          decrementLabel="Decrease infants"
          incrementLabel="Increase infants"
          onDecrement={() => setInfants((n) => Math.max(0, n - 1))}
          onIncrement={() => setInfants((n) => Math.min(adults, n + 1))}
        />
      </div>

      {exceedsNinetyDayCap ? (
        <div
          role="status"
          className="flex flex-col gap-2.5 rounded-xl border border-status-warning-border bg-status-warning-bg p-3.5 text-xs text-status-warning"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <p className="leading-relaxed">
              Saudi Umrah visas cap at{" "}
              <strong className="tabular-nums">90 inclusive days</strong> in
              KSA. Shorten your departure date to 90 days or fewer for an exact
              PKR quote.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setDepartureDate(
                departureDateFromDurationDays(arrivalDate, MAX_UMRAH_VISA_DAYS)
              )
            }
            className="w-fit rounded-lg border-status-warning-border bg-background text-xs font-semibold text-status-warning hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50"
          >
            Adjust Stay to 90 Days
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 rounded-xl border border-gold-border/45 bg-accent/35 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-gold-text">
            {tierSummaryLabel}
          </span>
          <span className="text-xs font-semibold text-primary tabular-nums">
            <span className="font-mono">{calc.totalKsaDays}</span>{" "}
            {calc.totalKsaDays === 1 ? "day" : "days"} in Saudi Arabia
          </span>
        </div>

        <p className="text-sm text-muted-foreground tabular-nums">
          {exceedsNinetyDayCap
            ? "90-day maximum exceeded"
            : perPassportPkr !== null
              ? `${formatPkr(perPassportPkr)} × ${totalPassports} ${totalPassports === 1 ? "passport" : "passports"}`
              : VISA_BUILDER_FALLBACK_RATE_LABEL}
        </p>

        <div className="flex items-baseline justify-between gap-3 border-t border-gold-border/35 pt-2">
          <span className="text-sm font-bold text-primary">
            Estimated Total
          </span>
          <span className="font-mono text-2xl font-bold text-primary tabular-nums">
            {exceedsNinetyDayCap
              ? "Adjust Dates"
              : estimatedTotalPkr !== null
                ? formatPkr(estimatedTotalPkr)
                : "Check Builder"}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2.5">
        <Button
          nativeButton={false}
          render={<Link href={builderHref} rel="nofollow" />}
          className="min-h-11 w-full justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-50"
        >
          <span>Apply for Visa Online</span>
          <ArrowRight
            className="size-4"
            data-icon="inline-end"
            aria-hidden="true"
          />
        </Button>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          data-wa-surface="visa_estimator"
          className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
        >
          <MessageCircle
            className="size-3.5 shrink-0 text-gold-text"
            aria-hidden="true"
          />
          <span>Ask on WhatsApp</span>
        </a>
      </div>
    </div>
  )
}
