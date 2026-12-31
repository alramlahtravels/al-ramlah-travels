"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowRight,
  Building2,
  Bus,
  CheckCircle2,
  Clock,
  Compass,
  Footprints,
  MessageCircle,
  RotateCcw,
  Search,
  Star,
  UtensilsCrossed,
} from "lucide-react"
import { CompareToggleButton } from "@/components/public/compare/compare-toggle-button"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import { formatHotelMealPlanLabel } from "@/components/seo/umrah-pricing-helpers"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  PublicCompareCandidate,
  PublicCompareHotelSummary,
} from "@/lib/public/family-compare"
import { formatHotelDisplayName } from "@/lib/umrah/display-formatters"

export interface LandOnlyExplorerProps {
  packages: PublicCompareCandidate[]
  agencyWhatsapp: string
}

type TierFilter = "all" | "economy" | "standard" | "deluxe" | "premium" | "vip"
type AccessFilter = "all" | "walking" | "shuttle"
type MealPlanFilter =
  | "all"
  | "room_only"
  | "breakfast"
  | "half_board"
  | "full_board"
type SortKey = "price_asc" | "nights_asc" | "distance_asc"

const TIER_FILTER_OPTIONS: ReadonlyArray<{ value: TierFilter; label: string }> =
  [
    { value: "all", label: "All Tiers" },
    { value: "economy", label: "Economy" },
    { value: "standard", label: "Standard" },
    { value: "deluxe", label: "Deluxe" },
    { value: "premium", label: "Premium" },
    { value: "vip", label: "VIP 5-Star" },
  ]

const ACCESS_FILTER_OPTIONS: ReadonlyArray<{
  value: AccessFilter
  label: string
}> = [
  { value: "all", label: "Any Makkah Access" },
  { value: "walking", label: "Walking Distance" },
  { value: "shuttle", label: "Shuttle Service" },
]

const MEAL_FILTER_OPTIONS: ReadonlyArray<{
  value: MealPlanFilter
  label: string
}> = [
  { value: "all", label: "Any Meal Plan" },
  { value: "room_only", label: "Room Only" },
  { value: "breakfast", label: "Breakfast" },
  { value: "half_board", label: "Half Board" },
  { value: "full_board", label: "Full Board" },
]

const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
  { value: "price_asc", label: "Lowest PKR First" },
  { value: "nights_asc", label: "Shortest Stay First" },
  { value: "distance_asc", label: "Closest to Haram" },
]

const OCCUPANCY_ROWS: ReadonlyArray<{
  key: "sharingPkr" | "quintPkr" | "quadPkr" | "triplePkr" | "doublePkr"
  label: string
}> = [
  { key: "sharingPkr", label: "Sharing" },
  { key: "quintPkr", label: "Quint" },
  { key: "quadPkr", label: "Quad" },
  { key: "triplePkr", label: "Triple" },
  { key: "doublePkr", label: "Double" },
]

function normalizeTierBucket(rawTier: string): TierFilter | "other" {
  const lower = rawTier.trim().toLowerCase()
  if (lower === "economy") return "economy"
  if (lower === "standard" || lower === "bronze") return "standard"
  if (lower === "deluxe" || lower === "silver") return "deluxe"
  if (lower === "premium" || lower === "gold") return "premium"
  if (lower === "vip" || lower === "vip_5star" || lower === "five_star") {
    return "vip"
  }
  return "other"
}

function formatTierDisplayLabel(rawTier: string): string {
  const lower = rawTier.trim().toLowerCase()
  if (lower === "vip" || lower === "vip_5star" || lower === "five_star") {
    return "VIP 5-Star"
  }
  if (lower === "premium" || lower === "gold") return "Premium"
  if (lower === "deluxe" || lower === "silver") return "Deluxe"
  if (lower === "standard" || lower === "bronze") return "Standard"
  if (lower === "economy") return "Economy"
  return rawTier.replace(/_/g, " ")
}

function getTotalNights(pkg: PublicCompareCandidate): number {
  if (pkg.stayLegs.length > 0) {
    return pkg.stayLegs.reduce((sum, leg) => sum + leg.nights, 0)
  }
  return (pkg.makkahHotel?.nights ?? 0) + (pkg.madinahHotel?.nights ?? 0)
}

function formatHotelDistance(hotel: PublicCompareHotelSummary | null): string {
  if (!hotel) return "Distance TBC"
  if (hotel.isShuttle) {
    return hotel.distanceMeters !== null && hotel.distanceMeters > 0
      ? `${hotel.distanceMeters}m Shuttle`
      : "Shuttle Service"
  }
  if (hotel.distanceMeters !== null && hotel.distanceMeters >= 0) {
    return hotel.distanceMeters === 0
      ? "0m Courtyard"
      : `${hotel.distanceMeters}m Walk`
  }
  return "Haram Vicinity"
}

function buildLandOnlyWhatsappHref(
  agencyWhatsapp: string,
  pkg: PublicCompareCandidate
): string {
  const priceText =
    typeof pkg.leadPricePkr === "number" && pkg.leadPricePkr > 0
      ? `Starting from ${formatPkr(pkg.leadPricePkr)}`
      : "On Request"
  const lines = [
    "Assalam-o-Alaikum, I would like to book this Land-Only Umrah package (without flights):",
    `Package: ${pkg.title} [${pkg.code}]`,
    `Duration: ${pkg.durationDays} Days (${pkg.makkahHotel?.nights ?? 0}N Makkah, ${pkg.madinahHotel?.nights ?? 0}N Madinah)`,
    `Rate: ${priceText}`,
    "I am arranging my own flight ticket. Please confirm hotel availability and visa steps.",
  ]
  return toWaMeUrl(agencyWhatsapp, lines.join("\n"))
}

export function LandOnlyExplorer({
  packages,
  agencyWhatsapp,
}: LandOnlyExplorerProps): React.ReactElement {
  const [searchQuery, setSearchQuery] = React.useState("")
  const [tierFilter, setTierFilter] = React.useState<TierFilter>("all")
  const [maxBudgetInput, setMaxBudgetInput] = React.useState("")
  const [accessFilter, setAccessFilter] = React.useState<AccessFilter>("all")
  const [mealFilter, setMealFilter] = React.useState<MealPlanFilter>("all")
  const [sortBy, setSortBy] = React.useState<SortKey>("price_asc")

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    tierFilter !== "all" ||
    maxBudgetInput.trim().length > 0 ||
    accessFilter !== "all" ||
    mealFilter !== "all" ||
    sortBy !== "price_asc"

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setTierFilter("all")
    setMaxBudgetInput("")
    setAccessFilter("all")
    setMealFilter("all")
    setSortBy("price_asc")
  }, [])

  const filteredPackages = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const parsedBudget = Number(maxBudgetInput.replace(/[^0-9]/g, ""))
    const maxBudgetPkr =
      maxBudgetInput.trim().length > 0 &&
      Number.isFinite(parsedBudget) &&
      parsedBudget > 0
        ? parsedBudget
        : null

    const matching = packages.filter((pkg) => {
      if (tierFilter !== "all" && normalizeTierBucket(pkg.tier) !== tierFilter) {
        return false
      }
      if (
        mealFilter !== "all" &&
        pkg.hotelMealPlan.trim().toLowerCase() !== mealFilter
      ) {
        return false
      }
      if (accessFilter === "walking") {
        if (!pkg.makkahHotel || pkg.makkahHotel.isShuttle) {
          return false
        }
      } else if (accessFilter === "shuttle") {
        if (!pkg.makkahHotel || !pkg.makkahHotel.isShuttle) {
          return false
        }
      }
      if (maxBudgetPkr !== null) {
        if (pkg.leadPricePkr === null || pkg.leadPricePkr <= 0) return false
        if (pkg.leadPricePkr > maxBudgetPkr) return false
      }
      if (query.length > 0) {
        const haystack = [
          pkg.title,
          pkg.code,
          pkg.makkahHotel?.name ?? "",
          pkg.madinahHotel?.name ?? "",
          ...pkg.stayLegs.map((leg) => leg.hotelName),
        ]
          .join(" ")
          .toLowerCase()
        if (!haystack.includes(query)) return false
      }
      return true
    })

    return [...matching].sort((a, b) => {
      if (sortBy === "nights_asc") {
        const diff = getTotalNights(a) - getTotalNights(b)
        if (diff !== 0) return diff
      } else if (sortBy === "distance_asc") {
        const aShuttle = a.makkahHotel?.isShuttle ? 1 : 0
        const bShuttle = b.makkahHotel?.isShuttle ? 1 : 0
        if (aShuttle !== bShuttle) return aShuttle - bShuttle
        const aDist = a.makkahHotel?.distanceMeters ?? Number.POSITIVE_INFINITY
        const bDist = b.makkahHotel?.distanceMeters ?? Number.POSITIVE_INFINITY
        if (aDist !== bDist) return aDist - bDist
      }

      const aPrice =
        a.leadPricePkr !== null && a.leadPricePkr > 0
          ? a.leadPricePkr
          : Number.POSITIVE_INFINITY
      const bPrice =
        b.leadPricePkr !== null && b.leadPricePkr > 0
          ? b.leadPricePkr
          : Number.POSITIVE_INFINITY
      if (aPrice !== bPrice) return aPrice - bPrice
      return a.title.localeCompare(b.title)
    })
  }, [
    packages,
    searchQuery,
    tierFilter,
    maxBudgetInput,
    accessFilter,
    mealFilter,
    sortBy,
  ])

  const selectedTierLabel =
    TIER_FILTER_OPTIONS.find((item) => item.value === tierFilter)?.label ??
    "All Tiers"
  const selectedAccessLabel =
    ACCESS_FILTER_OPTIONS.find((item) => item.value === accessFilter)?.label ??
    "Any Makkah Access"
  const selectedMealLabel =
    MEAL_FILTER_OPTIONS.find((item) => item.value === mealFilter)?.label ??
    "Any Meal Plan"
  const selectedSortLabel =
    SORT_OPTIONS.find((item) => item.value === sortBy)?.label ??
    "Lowest PKR First"

  return (
    <div className="flex flex-col gap-6">
      {/* Interactive Client Filter Toolbar */}
      <section
        aria-label="Filter land-only Umrah packages"
        className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <Field className="sm:col-span-2 lg:col-span-2">
            <FieldLabel htmlFor="land-only-search">
              Search hotel or package
            </FieldLabel>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="land-only-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search Makkah or Madinah hotel…"
                className="h-10 bg-background pl-9"
              />
            </div>
          </Field>

          <Field>
            <FieldLabel htmlFor="land-only-tier">Package tier</FieldLabel>
            <Select
              value={tierFilter}
              onValueChange={(value) =>
                setTierFilter((value as TierFilter | null) ?? "all")
              }
            >
              <SelectTrigger
                id="land-only-tier"
                className="h-10 w-full bg-background"
              >
                <SelectValue>{selectedTierLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {TIER_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="land-only-max-budget">
              Max budget (PKR)
            </FieldLabel>
            <Input
              id="land-only-max-budget"
              type="number"
              min={0}
              step={10000}
              inputMode="numeric"
              value={maxBudgetInput}
              onChange={(event) => setMaxBudgetInput(event.target.value)}
              placeholder="e.g. 250000"
              className="h-10 bg-background font-mono tabular-nums"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="land-only-access">Makkah access</FieldLabel>
            <Select
              value={accessFilter}
              onValueChange={(value) =>
                setAccessFilter((value as AccessFilter | null) ?? "all")
              }
            >
              <SelectTrigger
                id="land-only-access"
                className="h-10 w-full bg-background"
              >
                <SelectValue>{selectedAccessLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {ACCESS_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="land-only-meal">Meal plan</FieldLabel>
            <Select
              value={mealFilter}
              onValueChange={(value) =>
                setMealFilter((value as MealPlanFilter | null) ?? "all")
              }
            >
              <SelectTrigger
                id="land-only-meal"
                className="h-10 w-full bg-background"
              >
                <SelectValue>{selectedMealLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {MEAL_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm text-muted-foreground">
            Showing{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {filteredPackages.length}
            </span>{" "}
            of{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {packages.length}
            </span>{" "}
            land-only Umrah packages
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor="land-only-sort"
                className="text-xs font-medium text-muted-foreground"
              >
                Sort
              </label>
              <Select
                value={sortBy}
                onValueChange={(value) =>
                  setSortBy((value as SortKey | null) ?? "price_asc")
                }
              >
                <SelectTrigger
                  id="land-only-sort"
                  size="sm"
                  className="h-9 min-w-40 bg-background"
                >
                  <SelectValue>{selectedSortLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {SORT_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
              >
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                Reset Filters
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Results Grid or Calm Empty State */}
      {filteredPackages.length === 0 ? (
        <Empty className="border border-border bg-card py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Compass aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No land-only packages match these filters</EmptyTitle>
            <EmptyDescription>
              Try widening your budget or clearing the hotel search, or request
              a custom hotels, visa, and ground transfer quotation.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                onClick={resetFilters}
                className="whitespace-nowrap"
              >
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                Reset Filters
              </Button>
            ) : null}
            <Button
              render={<Link href="/custom-umrah?preset=hotels_only" />}
              nativeButton={false}
              className="whitespace-nowrap"
            >
              Build Custom Hotels-Only Plan
              <ArrowRight data-icon="inline-end" aria-hidden="true" />
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredPackages.map((pkg) => {
            const visibleOccupancyRows = OCCUPANCY_ROWS.filter(
              (row) => pkg[row.key] !== null
            )
            const makkahNights = pkg.makkahHotel?.nights ?? 0
            const madinahNights = pkg.madinahHotel?.nights ?? 0
            const mealLabel = formatHotelMealPlanLabel(pkg.hotelMealPlan)
            const cleanedGifted = pkg.giftedInclusions
              .map((item) => item.trim())
              .filter((item) => item.length > 0)
            const showZiyaratPill =
              pkg.includesZiyarat && cleanedGifted.length === 0
            const waHref = buildLandOnlyWhatsappHref(agencyWhatsapp, pkg)

            return (
              <article
                key={pkg.id}
                className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-gold-border motion-reduce:transition-none"
              >
                <div className="flex flex-1 flex-col">
                  {/* Top Petrol Header Band */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-primary px-4 py-3 text-primary-foreground">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-sidebar/75 px-2.5 py-0.5 text-xs font-semibold text-gold">
                      <Compass className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>Land-Only (No Flight)</span>
                    </span>

                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary-foreground/90">
                      <Clock
                        className="size-3.5 shrink-0 text-gold"
                        aria-hidden="true"
                      />
                      <span className="font-mono font-semibold tabular-nums">
                        {pkg.durationDays}
                      </span>
                      <span>Days</span>
                      <span className="text-primary-foreground/80 tabular-nums">
                        <span className="font-mono">{makkahNights}</span>M /{" "}
                        <span className="font-mono">{madinahNights}</span>D
                      </span>
                    </span>
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col gap-3.5 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge className="border-gold-border bg-accent text-gold-text">
                        {formatTierDisplayLabel(pkg.tier)}
                      </Badge>
                      <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                        {pkg.code}
                      </span>
                    </div>

                    <h2 className="font-heading text-lg leading-snug font-bold tracking-[-0.02em] text-foreground">
                      <Link
                        href={`/umrah-packages/${pkg.slug}`}
                        className="rounded-sm transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                      >
                        {pkg.title}
                      </Link>
                    </h2>

                    {/* Makkah & Madinah Hotels Strip (flat well, no nested bordered card) */}
                    <div className="grid grid-cols-1 divide-y divide-border/80 rounded-xl bg-secondary/65 text-xs sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                      {(
                        [
                          { city: "Makkah", hotel: pkg.makkahHotel },
                          { city: "Madinah", hotel: pkg.madinahHotel },
                        ] as const
                      ).map(({ city, hotel }) => (
                        <div
                          key={city}
                          className="flex min-w-0 flex-col justify-between gap-1.5 p-3"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="inline-flex items-center gap-1 font-semibold text-primary">
                              <Building2
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {city} (
                                <span className="font-mono tabular-nums">
                                  {hotel?.nights ?? 0}
                                </span>
                                N)
                              </span>
                            </span>
                            {hotel?.stars && hotel.stars > 0 ? (
                              <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-gold-text tabular-nums">
                                <Star
                                  className="size-3 fill-gold text-gold-text"
                                  aria-hidden="true"
                                />
                                <span>{hotel.stars}</span>
                              </span>
                            ) : null}
                          </div>

                          <p className="line-clamp-2 text-sm font-semibold text-foreground">
                            {hotel
                              ? formatHotelDisplayName(hotel.name)
                              : `${city} Hotel TBC`}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {formatHotelDistance(hotel)}
                            </span>
                            {hotel ? (
                              <span
                                className={
                                  hotel.isShuttle
                                    ? "inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-gold-text"
                                    : "inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-primary"
                                }
                              >
                                {hotel.isShuttle ? (
                                  <Bus className="size-3" aria-hidden="true" />
                                ) : (
                                  <Footprints
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {hotel.isShuttle ? "Shuttle" : "Walk"}
                                </span>
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* D-20 Honest Inclusions Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {pkg.includesVisa ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
                          <CheckCircle2
                            className="size-3 text-primary"
                            aria-hidden="true"
                          />
                          <span>Saudi E-Visa</span>
                        </span>
                      ) : null}
                      {pkg.includesTransport ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
                          <CheckCircle2
                            className="size-3 text-primary"
                            aria-hidden="true"
                          />
                          <span>Ground Transfers</span>
                        </span>
                      ) : null}
                      {mealLabel ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-foreground">
                          <UtensilsCrossed
                            className="size-3 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>{mealLabel}</span>
                        </span>
                      ) : null}
                      {showZiyaratPill ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-gold-text">
                          <CheckCircle2
                            className="size-3 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>Ziyarat Included</span>
                        </span>
                      ) : null}
                      {cleanedGifted.map((gift) => (
                        <span
                          key={gift}
                          className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-gold-text"
                        >
                          <CheckCircle2
                            className="size-3 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>{gift}</span>
                        </span>
                      ))}
                    </div>

                    {/* 5-Tier Retail PKR Strip */}
                    {visibleOccupancyRows.length > 0 ? (
                      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                        <span className="text-xs font-medium text-muted-foreground">
                          Per-person retail rate (flights excluded)
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {visibleOccupancyRows.map((row) => {
                            const amount = pkg[row.key]
                            const isPriced =
                              typeof amount === "number" && amount > 0
                            return (
                              <div
                                key={row.key}
                                className="flex flex-col rounded-lg bg-background px-2.5 py-1.5"
                              >
                                <span className="text-xs text-muted-foreground">
                                  {row.label}
                                </span>
                                <span
                                  className={
                                    isPriced
                                      ? "font-mono text-xs font-bold text-primary tabular-nums"
                                      : "text-xs font-medium text-muted-foreground"
                                  }
                                >
                                  {isPriced ? formatPkr(amount) : "On Request"}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="flex flex-col gap-2 border-t border-border bg-secondary/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CompareToggleButton
                      size="sm"
                      item={{
                        id: pkg.id,
                        slug: pkg.slug,
                        title: pkg.title,
                        leadPricePkr: pkg.leadPricePkr,
                        packageMode: pkg.packageMode,
                        durationDays: pkg.durationDays,
                      }}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      render={<Link href={`/umrah-packages/${pkg.slug}`} />}
                      nativeButton={false}
                      className="whitespace-nowrap"
                    >
                      View Details
                      <ArrowRight data-icon="inline-end" aria-hidden="true" />
                    </Button>
                  </div>

                  <Button
                    size="lg"
                    render={
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-wa-surface="land-only-card"
                      />
                    }
                    nativeButton={false}
                    className="h-10 w-full whitespace-nowrap"
                  >
                    <MessageCircle
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                    Book on WhatsApp
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
