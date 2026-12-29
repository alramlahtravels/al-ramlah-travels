"use client"

import * as React from "react"
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Lock,
  Minus,
  PlaneLanding,
  PlaneTakeoff,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import { InputGroupAddon, InputGroupButton } from "@/components/ui/input-group"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  FLIGHT_CABIN_CLASS_DEFINITIONS,
  formatPassengersAndCabinSummary,
  type FlightCabinClassKey,
  type FlightMultiCityLeg,
  type FlightSearchTripMode,
  type GroupTicketPartyCounts,
} from "@/lib/domain/group-ticket-display"

export interface AirportComboboxOption {
  readonly value: string
  readonly label: string
  readonly cityName: string
  readonly airportName: string
  readonly country: string
  readonly count: number
}

export type GuidedSearchStepKey =
  | "origin"
  | "destination"
  | "departure"
  | "return"
  | "passengers"
  | `leg-${number}-origin`
  | `leg-${number}-destination`
  | `leg-${number}-departure`
  | null

export interface GroupTicketsSearchBarProps {
  readonly tripMode: FlightSearchTripMode
  readonly onTripModeChange: (next: FlightSearchTripMode) => void
  readonly activeStep: GuidedSearchStepKey
  readonly onOpenStep: (step: Exclude<GuidedSearchStepKey, null>) => void
  readonly onCloseStep: (step?: Exclude<GuidedSearchStepKey, null>) => void
  readonly originOptions: ReadonlyArray<AirportComboboxOption>
  readonly destinationOptions: ReadonlyArray<AirportComboboxOption>
  readonly allAirportOptions: ReadonlyArray<AirportComboboxOption>
  readonly selectedOrigin: string | null
  readonly selectedDestination: string | null
  readonly lockedOrigin?: string
  readonly lockedDestination?: string
  readonly lockedOriginLabel?: string
  readonly lockedDestinationLabel?: string
  readonly canSwapRoute: boolean
  readonly swapDisabledReason: string | null
  readonly onOriginChange: (
    code: string | null,
    options?: { readonly advance?: boolean }
  ) => void
  readonly onDestinationChange: (
    code: string | null,
    options?: { readonly advance?: boolean }
  ) => void
  readonly onSwapRoute: () => void
  readonly departureDateSlot: React.ReactNode
  readonly returnDateSlot?: React.ReactNode
  readonly multiCityLegs: ReadonlyArray<FlightMultiCityLeg>
  readonly onUpdateMultiCityLeg: (
    index: number,
    patch: Partial<Omit<FlightMultiCityLeg, "id">>,
    options?: { readonly advanceFrom?: "origin" | "destination" | "departure" }
  ) => void
  readonly onAddMultiCityLeg: () => void
  readonly onRemoveMultiCityLeg: (index: number) => void
  readonly renderMultiCityDateSlot: (
    leg: FlightMultiCityLeg,
    index: number
  ) => React.ReactNode
  readonly travelers: GroupTicketPartyCounts
  readonly onTravelersChange: (next: GroupTicketPartyCounts) => void
  readonly cabinClass: FlightCabinClassKey
  readonly onCabinClassChange: (next: FlightCabinClassKey) => void
  readonly onSearchSubmit: () => void
}

const TRIP_MODE_PILLS: ReadonlyArray<{
  readonly key: FlightSearchTripMode
  readonly label: string
}> = [
  { key: "oneway", label: "One-way" },
  { key: "return", label: "Return" },
  { key: "multicity", label: "Multi-city" },
]

interface AirportComboboxFieldProps {
  readonly id: string
  readonly label: string
  readonly placeholder: string
  readonly emptyMessage: string
  readonly icon: "origin" | "destination"
  readonly options: ReadonlyArray<AirportComboboxOption>
  readonly selectedCode: string | null
  readonly lockedLabel?: string
  readonly open: boolean
  readonly onOpenChange: (nextOpen: boolean) => void
  readonly onSelectCode: (
    code: string | null,
    options?: { readonly advance?: boolean }
  ) => void
}

function AirportComboboxField({
  id,
  label,
  placeholder,
  emptyMessage,
  icon,
  options,
  selectedCode,
  lockedLabel,
  open,
  onOpenChange,
  onSelectCode,
}: AirportComboboxFieldProps): React.ReactElement {
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  const selectedOption = React.useMemo(
    () =>
      selectedCode
        ? (options.find((opt) => opt.value === selectedCode) ?? null)
        : null,
    [options, selectedCode]
  )

  React.useEffect(() => {
    if (!open) return
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open])

  const IconComponent = icon === "origin" ? PlaneTakeoff : PlaneLanding

  if (lockedLabel) {
    return (
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xs font-semibold text-muted-foreground">
          {label}
        </span>
        <div
          role="group"
          aria-label={`${label}: ${lockedLabel} (locked to corridor)`}
          className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-secondary/65 px-3 text-sm font-semibold text-foreground"
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <IconComponent
              className="size-4 shrink-0 text-gold-text"
              aria-hidden="true"
            />
            <span className="truncate">{lockedLabel}</span>
          </span>
          <Lock
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <label
        htmlFor={id}
        className="text-xs font-semibold text-muted-foreground"
      >
        {label}
      </label>
      <Combobox
        items={options}
        value={selectedOption}
        open={open}
        onOpenChange={onOpenChange}
        autoHighlight
        itemToStringLabel={(item) => item.label}
        isItemEqualToValue={(a, b) => a.value === b.value}
        onValueChange={(next) => {
          if (next) {
            onSelectCode(next.value, { advance: true })
          } else {
            onSelectCode(null, { advance: false })
          }
        }}
      >
        <ComboboxInput
          ref={inputRef}
          id={id}
          placeholder={placeholder}
          showTrigger={false}
          showClear={false}
          onFocus={() => {
            if (!open) onOpenChange(true)
          }}
          className="min-h-11 w-full rounded-xl bg-background px-2.5 text-sm"
        >
          <InputGroupAddon align="inline-start">
            <IconComponent
              className="size-4 shrink-0 text-gold-text"
              aria-hidden="true"
            />
          </InputGroupAddon>
          <InputGroupAddon align="inline-end">
            {selectedOption ? (
              <InputGroupButton
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`Clear ${label.toLowerCase()} airport`}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectCode(null, { advance: false })
                }}
              >
                <X aria-hidden="true" />
              </InputGroupButton>
            ) : null}
            <InputGroupButton
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Open ${label.toLowerCase()} airport options`}
              render={<ComboboxTrigger />}
            />
          </InputGroupAddon>
        </ComboboxInput>

        <ComboboxContent className="max-h-72 min-w-68">
          <ComboboxEmpty>{emptyMessage}</ComboboxEmpty>
          <ComboboxList>
            {(item: AirportComboboxOption) => (
              <ComboboxItem
                key={item.value}
                value={item}
                className="flex items-center justify-between gap-2 py-2"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {item.cityName}{" "}
                    <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                      ({item.value})
                    </span>
                  </span>
                  {item.airportName && item.airportName !== item.value ? (
                    <span className="truncate text-xs text-muted-foreground">
                      {item.airportName}
                    </span>
                  ) : null}
                </div>
                {item.count > 0 ? (
                  <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground tabular-nums">
                    {item.count}
                  </span>
                ) : null}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}

export function GroupTicketsSearchBar({
  tripMode,
  onTripModeChange,
  activeStep,
  onOpenStep,
  onCloseStep,
  originOptions,
  destinationOptions,
  allAirportOptions,
  selectedOrigin,
  selectedDestination,
  lockedOrigin,
  lockedDestination,
  lockedOriginLabel,
  lockedDestinationLabel,
  canSwapRoute,
  swapDisabledReason,
  onOriginChange,
  onDestinationChange,
  onSwapRoute,
  departureDateSlot,
  returnDateSlot,
  multiCityLegs,
  onUpdateMultiCityLeg,
  onAddMultiCityLeg,
  onRemoveMultiCityLeg,
  renderMultiCityDateSlot,
  travelers,
  onTravelersChange,
  cabinClass,
  onCabinClassChange,
  onSearchSubmit,
}: GroupTicketsSearchBarProps): React.ReactElement {
  const isCorridorLocked = Boolean(lockedOrigin && lockedDestination)
  const passengersOpen = activeStep === "passengers"

  const updateAdults = (delta: number) => {
    const nextAdults = Math.max(1, Math.min(30, travelers.adults + delta))
    const nextInfants = Math.min(nextAdults, travelers.infants)
    onTravelersChange({
      adults: nextAdults,
      children: travelers.children,
      infants: nextInfants,
    })
  }

  const updateChildren = (delta: number) => {
    const nextChildren = Math.max(0, Math.min(20, travelers.children + delta))
    onTravelersChange({
      ...travelers,
      children: nextChildren,
    })
  }

  const updateInfants = (delta: number) => {
    const maxInfants = Math.min(10, travelers.adults)
    const nextInfants = Math.max(
      0,
      Math.min(maxInfants, travelers.infants + delta)
    )
    onTravelersChange({
      ...travelers,
      infants: nextInfants,
    })
  }

  const paxAndCabinSummary = formatPassengersAndCabinSummary(
    travelers,
    cabinClass
  )

  const passengersAndCabinPopover = (
    <div className="flex min-w-0 flex-col gap-1 lg:w-60 lg:shrink-0">
      <span className="text-xs font-semibold text-muted-foreground">
        Passengers &amp; Cabin
      </span>
      <Popover
        open={passengersOpen}
        onOpenChange={(open) =>
          open ? onOpenStep("passengers") : onCloseStep("passengers")
        }
      >
        <PopoverTrigger
          render={
            <button
              type="button"
              id="explorer-passengers-cabin"
              aria-label={`Passengers and cabin: ${paxAndCabinSummary}`}
              className={cn(
                "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
                passengersOpen || cabinClass !== "economy"
                  ? "border-primary/60 bg-accent/45 text-foreground"
                  : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-secondary/50"
              )}
            />
          }
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <Users
              className="size-4 shrink-0 text-gold-text"
              aria-hidden="true"
            />
            <span className="truncate tabular-nums">{paxAndCabinSummary}</span>
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </PopoverTrigger>

        <PopoverContent align="end" className="w-84 p-4">
          <PopoverHeader className="mb-3">
            <PopoverTitle>Passengers &amp; Cabin</PopoverTitle>
            <PopoverDescription>
              Infants under 2 travel on an adult lap without occupying a seat.
            </PopoverDescription>
          </PopoverHeader>

          <div className="flex flex-col gap-3">
            {/* Adults */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">
                  Adults
                </span>
                <span className="text-xs text-muted-foreground">
                  Age 12+ years
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={travelers.adults <= 1}
                  aria-label="Decrease adults"
                  onClick={() => updateAdults(-1)}
                >
                  <Minus aria-hidden="true" />
                </Button>
                <span className="w-7 text-center font-mono text-sm font-bold text-foreground tabular-nums">
                  {travelers.adults}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={travelers.adults >= 30}
                  aria-label="Increase adults"
                  onClick={() => updateAdults(1)}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Children */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">
                  Children
                </span>
                <span className="text-xs text-muted-foreground">
                  2 to 11 years (seated)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={travelers.children <= 0}
                  aria-label="Decrease children"
                  onClick={() => updateChildren(-1)}
                >
                  <Minus aria-hidden="true" />
                </Button>
                <span className="w-7 text-center font-mono text-sm font-bold text-foreground tabular-nums">
                  {travelers.children}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={travelers.children >= 20}
                  aria-label="Increase children"
                  onClick={() => updateChildren(1)}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Infants */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="text-sm font-semibold text-foreground">
                  Infants
                </span>
                <span className="text-xs text-muted-foreground">
                  Under 2 years (max {travelers.adults})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={travelers.infants <= 0}
                  aria-label="Decrease infants"
                  onClick={() => updateInfants(-1)}
                >
                  <Minus aria-hidden="true" />
                </Button>
                <span className="w-7 text-center font-mono text-sm font-bold text-foreground tabular-nums">
                  {travelers.infants}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  disabled={travelers.infants >= Math.min(10, travelers.adults)}
                  aria-label="Increase infants"
                  onClick={() => updateInfants(1)}
                >
                  <Plus aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>

          {/* Cabin Class Selection */}
          <div className="mt-4 border-t border-border pt-3">
            <span className="mb-2 block text-xs font-bold text-foreground">
              Cabin class
            </span>
            <div
              role="radiogroup"
              aria-label="Cabin class"
              className="grid grid-cols-2 gap-1.5"
            >
              {FLIGHT_CABIN_CLASS_DEFINITIONS.map((cabin) => {
                const isSelected = cabinClass === cabin.key
                return (
                  <button
                    key={cabin.key}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onCabinClassChange(cabin.key)}
                    className={cn(
                      "flex min-h-10 items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none",
                      isSelected
                        ? "border-primary bg-accent/70 font-bold text-primary"
                        : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-secondary/60"
                    )}
                  >
                    <span className="truncate">{cabin.label}</span>
                    {isSelected ? (
                      <Check
                        className="size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3">
            <span className="text-xs text-muted-foreground tabular-nums">
              {travelers.adults + travelers.children}{" "}
              {travelers.adults + travelers.children === 1 ? "seat" : "seats"}
              {travelers.infants > 0 ? ` + ${travelers.infants} lap` : ""}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onCloseStep()
                onSearchSubmit()
              }}
              className="font-semibold"
            >
              Done
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onCloseStep()
        onSearchSubmit()
      }}
      aria-label="Flight search"
      className="w-full max-w-full min-w-0 rounded-2xl border border-border bg-card p-3.5 sm:p-5"
    >
      {/* Top Row: Clean Airline Trip Mode Pills (One-way | Return | Multi-city) */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 sm:mb-3.5">
        <div
          role="tablist"
          aria-label="Trip type"
          className="flex flex-wrap items-center gap-1.5"
        >
          {TRIP_MODE_PILLS.map((pill) => {
            const isActive = tripMode === pill.key
            const isDisabled = isCorridorLocked && pill.key === "multicity"
            return (
              <button
                key={pill.key}
                type="button"
                role="tab"
                disabled={isDisabled}
                aria-selected={isActive}
                onClick={() => onTripModeChange(pill.key)}
                className={cn(
                  "inline-flex min-h-9 items-center rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none sm:text-sm",
                  isActive
                    ? "border-primary bg-accent/70 font-bold text-primary"
                    : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                )}
              >
                {pill.label}
              </button>
            )
          })}
        </div>

        {tripMode === "multicity" || cabinClass !== "economy" ? (
          <span className="text-xs font-medium text-gold-text">
            {tripMode === "multicity"
              ? "Multi-city open-jaw & custom routing"
              : `${FLIGHT_CABIN_CLASS_DEFINITIONS.find((c) => c.key === cabinClass)?.label ?? "Premium"} live GDS desk tariff`}
          </span>
        ) : null}
      </div>

      {/* Main Search Fields */}
      {tripMode !== "multicity" ? (
        <div className="grid grid-cols-1 gap-2 lg:flex lg:items-end lg:gap-2">
          {/* From + Swap + To */}
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:gap-2 lg:min-w-0 lg:flex-[2.2]">
            <AirportComboboxField
              id="explorer-origin-combobox"
              label="From"
              placeholder="City or airport"
              emptyMessage="No matching departure airports"
              icon="origin"
              options={originOptions}
              selectedCode={selectedOrigin}
              lockedLabel={lockedOrigin ? lockedOriginLabel : undefined}
              open={activeStep === "origin"}
              onOpenChange={(open) =>
                open ? onOpenStep("origin") : onCloseStep("origin")
              }
              onSelectCode={onOriginChange}
            />

            <div className="z-10 -my-2 flex items-center justify-end pr-3 sm:my-0 sm:justify-center sm:pr-0 sm:pb-0.5">
              <button
                type="button"
                onClick={onSwapRoute}
                disabled={!canSwapRoute}
                aria-label={
                  swapDisabledReason
                    ? `Swap origin and destination (${swapDisabledReason})`
                    : "Swap origin and destination airports"
                }
                title={swapDisabledReason ?? "Swap origin and destination"}
                className={cn(
                  "inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-2xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:size-10 sm:shadow-none",
                  canSwapRoute
                    ? "hover:border-primary/50 hover:bg-secondary"
                    : "cursor-not-allowed opacity-45"
                )}
              >
                <ArrowLeftRight className="size-4" aria-hidden="true" />
              </button>
            </div>

            <AirportComboboxField
              id="explorer-dest-combobox"
              label="To"
              placeholder="City or airport"
              emptyMessage="No matching arrival airports"
              icon="destination"
              options={destinationOptions}
              selectedCode={selectedDestination}
              lockedLabel={
                lockedDestination ? lockedDestinationLabel : undefined
              }
              open={activeStep === "destination"}
              onOpenChange={(open) =>
                open ? onOpenStep("destination") : onCloseStep("destination")
              }
              onSelectCode={onDestinationChange}
            />
          </div>

          {/* Departure & Return Dates (2-column pair on mobile when Return mode is active) */}
          <div
            className={cn(
              "grid gap-2 lg:contents",
              tripMode === "return" && returnDateSlot
                ? "grid-cols-2"
                : "grid-cols-1"
            )}
          >
            <div className="flex min-w-0 flex-col gap-1 lg:flex-1">
              <span className="text-xs font-semibold text-muted-foreground">
                Departure
              </span>
              {departureDateSlot}
            </div>

            {tripMode === "return" && returnDateSlot ? (
              <div className="flex min-w-0 flex-col gap-1 lg:flex-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  Return
                </span>
                {returnDateSlot}
              </div>
            ) : null}
          </div>

          {/* Passengers & Cabin + Search Submit */}
          <div className="grid grid-cols-[1fr_auto] items-end gap-2 lg:contents">
            {passengersAndCabinPopover}

            <button
              type="submit"
              aria-label="Search flights"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-gold/55 bg-accent px-4 text-sm font-bold text-primary transition-colors hover:bg-gold/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none lg:w-12 lg:px-0"
            >
              <Search className="size-4 shrink-0" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only lg:sr-only">
                Search flights
              </span>
            </button>
          </div>
        </div>
      ) : (
        /* Multi-city Leg Builder (2 to 5 legs) */
        <div className="flex flex-col gap-3">
          {multiCityLegs.map((leg, index) => {
            const originStepKey = `leg-${index}-origin` as const
            const destStepKey = `leg-${index}-destination` as const
            const filteredDestForLeg = leg.originCode
              ? allAirportOptions.filter((opt) => opt.value !== leg.originCode)
              : allAirportOptions

            return (
              <div
                key={leg.id}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-border/80 bg-background/60 p-3 lg:flex lg:items-end lg:gap-2.5"
              >
                <div className="flex items-center justify-between lg:pb-3">
                  <span className="text-xs font-bold text-gold-text tabular-nums">
                    Flight {index + 1}
                  </span>
                  {multiCityLegs.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => onRemoveMultiCityLeg(index)}
                      aria-label={`Remove Flight ${index + 1}`}
                      className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 lg:hidden"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <AirportComboboxField
                  id={`multicity-leg-${index}-origin`}
                  label="From"
                  placeholder="City or airport"
                  emptyMessage="No matching airports"
                  icon="origin"
                  options={allAirportOptions}
                  selectedCode={leg.originCode}
                  open={activeStep === originStepKey}
                  onOpenChange={(open) =>
                    open
                      ? onOpenStep(originStepKey)
                      : onCloseStep(originStepKey)
                  }
                  onSelectCode={(code, opts) =>
                    onUpdateMultiCityLeg(
                      index,
                      { originCode: code },
                      opts?.advance ? { advanceFrom: "origin" } : undefined
                    )
                  }
                />

                <AirportComboboxField
                  id={`multicity-leg-${index}-dest`}
                  label="To"
                  placeholder="City or airport"
                  emptyMessage="No matching airports"
                  icon="destination"
                  options={filteredDestForLeg}
                  selectedCode={leg.destinationCode}
                  open={activeStep === destStepKey}
                  onOpenChange={(open) =>
                    open ? onOpenStep(destStepKey) : onCloseStep(destStepKey)
                  }
                  onSelectCode={(code, opts) =>
                    onUpdateMultiCityLeg(
                      index,
                      { destinationCode: code },
                      opts?.advance ? { advanceFrom: "destination" } : undefined
                    )
                  }
                />

                <div className="flex min-w-0 flex-col gap-1 lg:w-48 lg:shrink-0">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Departure
                  </span>
                  {renderMultiCityDateSlot(leg, index)}
                </div>

                {multiCityLegs.length > 2 ? (
                  <button
                    type="button"
                    onClick={() => onRemoveMultiCityLeg(index)}
                    aria-label={`Remove Flight ${index + 1}`}
                    className="hidden size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 lg:inline-flex"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            )
          })}

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-end sm:justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={multiCityLegs.length >= 5}
              onClick={onAddMultiCityLeg}
              className="min-h-10 self-start font-semibold"
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              Add another flight
            </Button>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
              {passengersAndCabinPopover}
              <button
                type="submit"
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-gold/55 bg-accent px-5 text-sm font-bold text-primary transition-colors hover:bg-gold/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none"
              >
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span>Continue to Quote</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  )
}
