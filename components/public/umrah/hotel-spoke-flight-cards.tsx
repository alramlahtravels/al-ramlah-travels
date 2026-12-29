"use client"

import * as React from "react"
import { useCallback, useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { ArrowRight, ArrowUpRight, ChevronDown, Plane } from "lucide-react"
import { UmrahOptionBookingDrawer } from "@/components/public/booking/umrah-option-booking-drawer"
import { formatPkr } from "@/components/public/public-utils"
import {
  createDefaultUmrahBoardFilters,
  UmrahFlightBoardCard,
} from "@/components/public/umrah/umrah-flight-board"
import { Button } from "@/components/ui/button"
import { formatDisplayDate } from "@/lib/domain/date-formatters"
import type { HotelMatchedPackageItem } from "@/lib/seo/hotel-spokes"
import { isEphemeralDateHashPackageSlug } from "@/lib/seo/slugs"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  UmrahRoomOccupancyKey,
} from "@/lib/umrah/flight-matrix-engine"
import { cn } from "@/lib/utils"

const INITIAL_CARD_LIMIT = 6
const LOAD_MORE_STEP = 6

export interface HotelSpokeFlightCardsProps {
  hotelDisplayName: string
  city: "makkah" | "madinah"
  flightCards?: ReadonlyArray<PublicFlightGroupCardDto>
  fallbackPackages: ReadonlyArray<HotelMatchedPackageItem>
  totalMatchingCount: number
  agencyWhatsapp: string
  browseAllHref: string
}

interface CityFilterOption {
  code: string
  label: string
  count: number
}

function getFlightCityKey(flight: PublicFlightGroupCardDto): {
  code: string
  label: string
} {
  if (flight.packageMode === "land_only" || flight.gatewayCode === "KSA") {
    return { code: "LAND", label: "Land Only" }
  }
  const code = (flight.gatewayCode || "LHE").trim().toUpperCase()
  const cityName = (flight.gatewayCityName || code).trim()
  const label = cityName.toUpperCase().includes(code)
    ? cityName
    : `${cityName} ${code}`
  return { code, label }
}

export function HotelSpokeFlightCards({
  hotelDisplayName,
  city,
  flightCards,
  fallbackPackages,
  totalMatchingCount,
  agencyWhatsapp,
  browseAllHref,
}: HotelSpokeFlightCardsProps): React.ReactElement | null {
  const [, startTransition] = useTransition()
  const [selectedCity, setSelectedCity] = useState<string>("ALL")
  const [visibleLimit, setVisibleLimit] = useState<number>(INITIAL_CARD_LIMIT)
  const [expandedFlightKey, setExpandedFlightKey] = useState<string | null>(
    null
  )

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerFlight, setDrawerFlight] =
    useState<PublicFlightGroupCardDto | null>(null)
  const [drawerOption, setDrawerOption] =
    useState<PublicFlightHotelOptionDto | null>(null)
  const [drawerRoomType, setDrawerRoomType] = useState<
    UmrahRoomOccupancyKey | undefined
  >(undefined)

  const hasFlightCards = Boolean(flightCards && flightCards.length > 0)

  const cityOptions = useMemo<CityFilterOption[]>(() => {
    if (!flightCards || flightCards.length === 0) return []
    const counts = new Map<string, CityFilterOption>()
    for (const flight of flightCards) {
      const { code, label } = getFlightCityKey(flight)
      const existing = counts.get(code)
      if (existing) {
        existing.count += 1
      } else {
        counts.set(code, { code, label, count: 1 })
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count)
  }, [flightCards])

  const activeCity =
    selectedCity === "ALL" || cityOptions.some((c) => c.code === selectedCity)
      ? selectedCity
      : "ALL"

  const filteredFlights = useMemo(() => {
    if (!flightCards || flightCards.length === 0) return []
    if (activeCity === "ALL") return flightCards
    return flightCards.filter(
      (flight) => getFlightCityKey(flight).code === activeCity
    )
  }, [flightCards, activeCity])

  const visibleFlights = useMemo(
    () => filteredFlights.slice(0, visibleLimit),
    [filteredFlights, visibleLimit]
  )

  const boardFilters = useMemo(
    () => createDefaultUmrahBoardFilters(hotelDisplayName),
    [hotelDisplayName]
  )

  const handleSelectCity = useCallback((nextCity: string) => {
    startTransition(() => {
      setSelectedCity(nextCity)
      setVisibleLimit(INITIAL_CARD_LIMIT)
      setExpandedFlightKey(null)
    })
  }, [])

  const handleToggleExpandFlight = useCallback(
    (flight: PublicFlightGroupCardDto) => {
      const flightKey = flight.departureId ?? flight.packageId
      startTransition(() => {
        setExpandedFlightKey((prev) => (prev === flightKey ? null : flightKey))
      })
    },
    []
  )

  const handleOpenBookingDrawer = useCallback(
    (
      flight: PublicFlightGroupCardDto,
      option: PublicFlightHotelOptionDto,
      room?: UmrahRoomOccupancyKey
    ) => {
      setDrawerFlight(flight)
      setDrawerOption(option)
      setDrawerRoomType(room ?? option.lowestPositiveRoomType ?? "quad")
      setDrawerOpen(true)
    },
    []
  )

  if (hasFlightCards && flightCards) {
    const effectiveTotalCount =
      activeCity === "ALL"
        ? Math.max(totalMatchingCount, flightCards.length)
        : filteredFlights.length
    const hasMoreInSubset = visibleFlights.length < filteredFlights.length
    const showFooterActions =
      hasMoreInSubset || effectiveTotalCount > visibleFlights.length

    return (
      <div
        data-slot="hotel-spoke-flight-cards"
        data-city={city}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          {cityOptions.length >= 2 ? (
            <div
              role="group"
              aria-label="Filter departures by Pakistan city"
              className="flex max-w-full flex-wrap items-center gap-1.5"
            >
              <button
                type="button"
                aria-pressed={activeCity === "ALL"}
                onClick={() => handleSelectCity("ALL")}
                className={cn(
                  "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                  activeCity === "ALL"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:border-primary/45 hover:bg-secondary/60"
                )}
              >
                <span>All Cities</span>
                <span className="font-mono tabular-nums opacity-85">
                  ({flightCards.length})
                </span>
              </button>

              {cityOptions.map((opt) => {
                const isSelected = activeCity === opt.code
                return (
                  <button
                    key={opt.code}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectCity(opt.code)}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:border-primary/45 hover:bg-secondary/60"
                    )}
                  >
                    <span>{opt.label}</span>
                    <span className="font-mono tabular-nums opacity-85">
                      ({opt.count})
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div />
          )}

          <p className="text-xs font-semibold text-muted-foreground tabular-nums sm:text-right">
            Showing {visibleFlights.length} of {effectiveTotalCount}{" "}
            {effectiveTotalCount === 1 ? "departure" : "departures"}
          </p>
        </div>

        <div className="flex flex-col gap-3.5">
          {visibleFlights.map((flight) => {
            const flightKey = flight.departureId ?? flight.packageId
            return (
              <UmrahFlightBoardCard
                key={flightKey}
                flight={flight}
                isExpanded={expandedFlightKey === flightKey}
                onToggleExpand={handleToggleExpandFlight}
                filters={boardFilters}
                agencyWhatsapp={agencyWhatsapp}
                onOpenBookingDrawer={handleOpenBookingDrawer}
              />
            )
          })}
        </div>

        {showFooterActions ? (
          <div className="flex flex-col items-stretch justify-between gap-3 pt-1 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-3">
              {hasMoreInSubset ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    startTransition(() =>
                      setVisibleLimit((prev) => prev + LOAD_MORE_STEP)
                    )
                  }
                  className="min-h-11 rounded-xl border-border bg-card px-5 text-xs font-bold text-primary hover:border-primary sm:text-sm"
                >
                  <span>Show More Departures</span>
                  <ChevronDown data-icon="inline-end" aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            <Link
              href={browseAllHref}
              rel={browseAllHref.includes("?") ? "nofollow" : undefined}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gold-border bg-secondary px-5 py-2.5 text-xs font-bold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:text-sm"
            >
              <span className="tabular-nums">
                Browse all {effectiveTotalCount} departures on Umrah Packages
              </span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        ) : null}

        <UmrahOptionBookingDrawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          flight={drawerFlight}
          option={drawerOption}
          initialRoomType={drawerRoomType}
          agencyWhatsapp={agencyWhatsapp}
        />
      </div>
    )
  }

  if (fallbackPackages.length === 0) {
    return null
  }

  const visibleFallbackPackages = fallbackPackages.slice(0, visibleLimit)
  const hasMoreFallback =
    visibleFallbackPackages.length < fallbackPackages.length

  return (
    <div
      data-slot="hotel-spoke-flight-cards"
      data-city={city}
      className="flex flex-col gap-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground tabular-nums">
          Showing {visibleFallbackPackages.length} of {fallbackPackages.length}{" "}
          {fallbackPackages.length === 1 ? "package" : "packages"}
        </p>
      </div>

      <div className="flex flex-col gap-3.5">
        {visibleFallbackPackages.map((pkg) => {
          const displayFare = pkg.quadPricePkr ?? pkg.lowestPricePkr
          const isEphemeral = isEphemeralDateHashPackageSlug(pkg.slug)
          const carrierLabel =
            pkg.airlineName ??
            (pkg.packageMode === "land_only"
              ? "Land-Only Arrangement"
              : "Scheduled Carrier")

          return (
            <article
              key={pkg.id}
              className="rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/40 motion-reduce:transition-none sm:p-5"
            >
              <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-12">
                <div className="flex items-start gap-3 md:col-span-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                    <Plane className="size-4" aria-hidden="true" />
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {carrierLabel}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {pkg.gatewayCodes.length > 0
                        ? pkg.gatewayCodes.join(", ")
                        : "All Gateways"}
                    </span>
                    <span className="text-xs font-medium text-gold-text">
                      {pkg.tierLabel}
                    </span>
                  </div>
                </div>

                <div className="flex min-w-0 flex-col gap-1.5 md:col-span-6">
                  <Link
                    href={`/umrah-packages/${pkg.slug}`}
                    rel={isEphemeral ? "nofollow" : undefined}
                    className="font-heading text-base font-bold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {pkg.title}
                  </Link>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                    <span className="font-semibold text-foreground">
                      <span className="font-mono">{pkg.durationDays}</span> Days
                      (<span className="font-mono">{pkg.makkahNights}</span>N
                      Makkah +{" "}
                      <span className="font-mono">{pkg.madinahNights}</span>N
                      Madinah)
                    </span>
                    {pkg.nextDepartureDate ? (
                      <span>
                        Departs{" "}
                        <span className="font-mono">
                          {formatDisplayDate(pkg.nextDepartureDate)}
                        </span>
                      </span>
                    ) : null}
                    {pkg.matchedOptionLabel ? (
                      <span>{pkg.matchedOptionLabel}</span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2 border-t border-border pt-3 md:col-span-3 md:items-end md:border-t-0 md:border-l md:pt-0 md:pl-4 md:text-right">
                  <div className="flex flex-col md:items-end">
                    {displayFare !== null && displayFare > 0 ? (
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          from
                        </span>
                        <span className="text-xl font-bold text-primary tabular-nums">
                          {formatPkr(displayFare)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-base font-bold text-gold-text">
                        On Request
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      Quad room per adult
                    </span>
                  </div>

                  <Link
                    href={`/umrah-packages/${pkg.slug}`}
                    rel={isEphemeral ? "nofollow" : undefined}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none md:w-auto"
                  >
                    <span>View Package</span>
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {hasMoreFallback ? (
        <div className="flex flex-col items-stretch justify-between gap-3 pt-1 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              startTransition(() =>
                setVisibleLimit((prev) => prev + LOAD_MORE_STEP)
              )
            }
            className="min-h-11 rounded-xl border-border bg-card px-5 text-xs font-bold text-primary hover:border-primary sm:text-sm"
          >
            <span>Show More Departures</span>
            <ChevronDown data-icon="inline-end" aria-hidden="true" />
          </Button>

          <Link
            href={browseAllHref}
            rel={browseAllHref.includes("?") ? "nofollow" : undefined}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-gold-border bg-secondary px-5 py-2.5 text-xs font-bold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:text-sm"
          >
            <span className="tabular-nums">
              Browse all {fallbackPackages.length} departures on Umrah Packages
            </span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      ) : null}
    </div>
  )
}
