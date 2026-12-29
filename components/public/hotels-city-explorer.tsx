"use client"

import * as React from "react"
import { useMemo, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import {
  Building2,
  Filter,
  Images,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react"
import { QuickHotelQuoteDrawer } from "@/components/public/quick-hotel-quote-drawer"
import {
  buildHotelDetailPath,
  collectSafeHotelGalleryUrls,
  formatCuratedSpokeHotelName,
  sanitizeGoogleMapsUrl,
  sanitizeSafeHotelPhotoUrl,
  slugifyHotelName,
} from "@/lib/domain/hotel-canonical"
import { toWaMeUrl } from "@/components/public/public-utils"
import {
  formatMealPlansSummary,
  formatRoomTypesSummary,
  type HotelSpokeCity,
} from "@/components/seo/guides-hotels-data"
import { shouldBypassNextImageOptimization } from "@/components/seo/umrah-pricing-helpers"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import type { PublicHotelDto } from "@/lib/seo/public-queries"
import { cn } from "@/lib/utils"

type AccessFilterKey = "all" | "courtyard" | "walking" | "shuttle"
type StarFilterKey = "all" | "5" | "4" | "3_or_less"
type SortKey = "closest" | "star_desc" | "featured"

const SORT_OPTIONS: ReadonlyArray<{ value: SortKey; label: string }> = [
  { value: "closest", label: "Closest to Haram" },
  { value: "star_desc", label: "Star Class (5 to 3)" },
  { value: "featured", label: "Curated Picks First" },
]

function isCourtyardHotel(hotel: PublicHotelDto): boolean {
  return (
    hotel.accessType === "walking" &&
    typeof hotel.distanceMeters === "number" &&
    hotel.distanceMeters <= 250
  )
}

function distanceSortKey(distanceMeters: number | null): number {
  return typeof distanceMeters === "number"
    ? distanceMeters
    : Number.MAX_SAFE_INTEGER
}

function starSortKey(starRating: number | null): number {
  return typeof starRating === "number" ? starRating : -1
}

function hasCustomHotelPhoto(
  imageUrl: string | null | undefined
): string | null {
  return sanitizeSafeHotelPhotoUrl(imageUrl)
}

export interface HotelsCityExplorerProps {
  city: HotelSpokeCity
  hotels: ReadonlyArray<PublicHotelDto>
  whatsappNumber: string
}

export function HotelsCityExplorer({
  city,
  hotels,
  whatsappNumber,
}: HotelsCityExplorerProps): React.ReactElement {
  const cityLabel = city === "makkah" ? "Makkah" : "Madinah"
  const mosqueTarget =
    city === "makkah" ? "Masjid al-Haram" : "Masjid an-Nabawi"

  const [searchQuery, setSearchQuery] = useState("")
  const [accessFilter, setAccessFilter] = useState<AccessFilterKey>("all")
  const [starFilter, setStarFilter] = useState<StarFilterKey>("all")
  const [sharedOnly, setSharedOnly] = useState(false)
  const [diningOnly, setDiningOnly] = useState(false)
  const [sortBy, setSortBy] = useState<SortKey>("closest")
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const facetCounts = useMemo(() => {
    let courtyard = 0
    let walking = 0
    let shuttle = 0
    let fiveStar = 0
    let fourStar = 0
    let economyStar = 0
    let shared = 0
    let dining = 0

    for (const hotel of hotels) {
      if (isCourtyardHotel(hotel)) courtyard += 1
      if (hotel.accessType === "walking") walking += 1
      if (hotel.accessType === "shuttle") shuttle += 1

      if (hotel.starRating !== null) {
        if (hotel.starRating >= 5) fiveStar += 1
        else if (hotel.starRating === 4) fourStar += 1
        else economyStar += 1
      }

      if (hotel.allowsSharedRooms) shared += 1
      if (hotel.offersDining) dining += 1
    }

    return {
      access: {
        all: hotels.length,
        courtyard,
        walking,
        shuttle,
      },
      stars: {
        all: hotels.length,
        5: fiveStar,
        4: fourStar,
        "3_or_less": economyStar,
      },
      shared,
      dining,
    }
  }, [hotels])

  const filteredHotels = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()

    const matches = hotels.filter((hotel) => {
      if (accessFilter === "courtyard" && !isCourtyardHotel(hotel)) {
        return false
      }
      if (accessFilter === "walking" && hotel.accessType !== "walking") {
        return false
      }
      if (accessFilter === "shuttle" && hotel.accessType !== "shuttle") {
        return false
      }

      if (
        starFilter === "5" &&
        (hotel.starRating === null || hotel.starRating < 5)
      ) {
        return false
      }
      if (starFilter === "4" && hotel.starRating !== 4) {
        return false
      }
      if (
        starFilter === "3_or_less" &&
        (hotel.starRating === null || hotel.starRating > 3)
      ) {
        return false
      }

      if (sharedOnly && !hotel.allowsSharedRooms) {
        return false
      }
      if (diningOnly && !hotel.offersDining) {
        return false
      }

      if (query) {
        const displayName = formatCuratedSpokeHotelName(hotel.name)
        const haystack = [
          displayName,
          hotel.name,
          hotel.distanceLabel,
          hotel.locationNotes ?? "",
          hotel.amenities.join(" "),
        ]
          .join(" ")
          .toLowerCase()
        if (!haystack.includes(query)) {
          return false
        }
      }

      return true
    })

    const sorted = [...matches]
    if (sortBy === "star_desc") {
      sorted.sort(
        (a, b) =>
          starSortKey(b.starRating) - starSortKey(a.starRating) ||
          distanceSortKey(a.distanceMeters) -
            distanceSortKey(b.distanceMeters) ||
          Number(b.isFeatured) - Number(a.isFeatured) ||
          a.sortOrder - b.sortOrder
      )
    } else if (sortBy === "featured") {
      sorted.sort(
        (a, b) =>
          Number(b.isFeatured) - Number(a.isFeatured) ||
          distanceSortKey(a.distanceMeters) -
            distanceSortKey(b.distanceMeters) ||
          starSortKey(b.starRating) - starSortKey(a.starRating) ||
          a.sortOrder - b.sortOrder
      )
    } else {
      sorted.sort(
        (a, b) =>
          distanceSortKey(a.distanceMeters) -
            distanceSortKey(b.distanceMeters) ||
          Number(b.isFeatured) - Number(a.isFeatured) ||
          starSortKey(b.starRating) - starSortKey(a.starRating) ||
          a.sortOrder - b.sortOrder
      )
    }

    return sorted
  }, [
    hotels,
    searchQuery,
    accessFilter,
    starFilter,
    sharedOnly,
    diningOnly,
    sortBy,
  ])

  const activeFilterCount =
    (searchQuery.trim().length > 0 ? 1 : 0) +
    (accessFilter !== "all" ? 1 : 0) +
    (starFilter !== "all" ? 1 : 0) +
    (sharedOnly ? 1 : 0) +
    (diningOnly ? 1 : 0)

  const hasActiveFilters = activeFilterCount > 0 || sortBy !== "closest"

  const resetFilters = () => {
    setSearchQuery("")
    setAccessFilter("all")
    setStarFilter("all")
    setSharedOnly(false)
    setDiningOnly(false)
    setSortBy("closest")
  }

  const whatsappInquiryHref = toWaMeUrl(
    whatsappNumber,
    `Assalam o Alaikum Al Ramlah Travels, please share Live Rate options for ${cityLabel} hotels near ${mosqueTarget}.`
  )

  const accessOptions: ReadonlyArray<{
    key: AccessFilterKey
    label: string
    count: number
    title: string
  }> = [
    {
      key: "all",
      label: "All Properties",
      count: facetCounts.access.all,
      title: `All verified ${cityLabel} hotels`,
    },
    {
      key: "courtyard",
      label: "Courtyard & Steps",
      count: facetCounts.access.courtyard,
      title: "Walking distance within 0 to 250 m",
    },
    {
      key: "walking",
      label: "Pedestrian Walk",
      count: facetCounts.access.walking,
      title: "Direct pedestrian walking access",
    },
    {
      key: "shuttle",
      label: "24/7 Haram Shuttle",
      count: facetCounts.access.shuttle,
      title: "Dedicated 24/7 shuttle bus service",
    },
  ]

  const starOptions: ReadonlyArray<{
    key: StarFilterKey
    label: string
    count: number
  }> = [
    { key: "all", label: "All Stars", count: facetCounts.stars.all },
    { key: "5", label: "5-Star", count: facetCounts.stars[5] },
    { key: "4", label: "4-Star", count: facetCounts.stars[4] },
    {
      key: "3_or_less",
      label: "3-Star & Economy",
      count: facetCounts.stars["3_or_less"],
    },
  ]

  const renderFilterControls = (idPrefix: "desktop" | "mobile") => {
    const searchInputId = `hotel-explorer-search-${idPrefix}`
    const accessHeadingId = `hotel-access-heading-${idPrefix}`
    const starHeadingId = `hotel-star-heading-${idPrefix}`
    const sharedCheckboxId = `hotel-filter-shared-${idPrefix}`
    const diningCheckboxId = `hotel-filter-dining-${idPrefix}`

    return (
      <>
        {/* Instant Search */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={searchInputId}
            className="text-xs font-bold text-foreground"
          >
            Search {cityLabel} Hotels
          </label>
          <InputGroup className="h-10 bg-background">
            <InputGroupAddon align="inline-start">
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              id={searchInputId}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
              }}
              placeholder={
                city === "makkah"
                  ? "Clock Tower, Ajyad, Swissotel…"
                  : "Markaziyah, Gate 25, Hilton…"
              }
              className="text-xs"
            />
            {searchQuery ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery("")
                  }}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </div>

        {/* Haram Access & Proximity */}
        <div className="flex flex-col gap-2 border-t border-border pt-3.5">
          <span
            id={accessHeadingId}
            className="text-xs font-bold text-foreground"
          >
            {mosqueTarget} Access
          </span>
          <ToggleGroup
            multiple={false}
            orientation="vertical"
            spacing={1}
            value={[accessFilter]}
            onValueChange={(vals) => {
              const next = vals[0] as AccessFilterKey | undefined
              if (next) {
                setAccessFilter(next)
              }
            }}
            aria-labelledby={accessHeadingId}
            className="w-full"
          >
            {accessOptions.map((option) => (
              <ToggleGroupItem
                key={option.key}
                value={option.key}
                title={option.title}
                className="flex min-h-9 w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:font-semibold data-pressed:text-primary-foreground motion-reduce:transition-none"
              >
                <span>{option.label}</span>
                <span className="font-mono text-xs font-bold tabular-nums opacity-85">
                  {option.count}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* Star Rating */}
        <div className="flex flex-col gap-2 border-t border-border pt-3.5">
          <span
            id={starHeadingId}
            className="text-xs font-bold text-foreground"
          >
            Star Rating
          </span>
          <ToggleGroup
            multiple={false}
            orientation="vertical"
            spacing={1}
            value={[starFilter]}
            onValueChange={(vals) => {
              const next = vals[0] as StarFilterKey | undefined
              if (next) {
                setStarFilter(next)
              }
            }}
            aria-labelledby={starHeadingId}
            className="w-full"
          >
            {starOptions.map((option) => (
              <ToggleGroupItem
                key={option.key}
                value={option.key}
                className="flex min-h-9 w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:font-semibold data-pressed:text-primary-foreground motion-reduce:transition-none"
              >
                <span>{option.label}</span>
                <span className="font-mono text-xs font-bold tabular-nums opacity-85">
                  {option.count}
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* Room & Dining Checkboxes */}
        <div className="flex flex-col gap-2.5 border-t border-border pt-3.5">
          <span className="text-xs font-bold text-foreground">
            Room &amp; Dining Options
          </span>
          <label
            htmlFor={sharedCheckboxId}
            className="flex cursor-pointer items-center justify-between gap-2 text-xs text-foreground"
          >
            <span className="flex items-center gap-2">
              <Checkbox
                id={sharedCheckboxId}
                checked={sharedOnly}
                onCheckedChange={(checked) => {
                  setSharedOnly(checked === true)
                }}
              />
              <span className="font-medium">Shared Bed Available</span>
            </span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {facetCounts.shared}
            </span>
          </label>

          <label
            htmlFor={diningCheckboxId}
            className="flex cursor-pointer items-center justify-between gap-2 text-xs text-foreground"
          >
            <span className="flex items-center gap-2">
              <Checkbox
                id={diningCheckboxId}
                checked={diningOnly}
                onCheckedChange={(checked) => {
                  setDiningOnly(checked === true)
                }}
              />
              <span className="font-medium">Buffet / Dining Offered</span>
            </span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {facetCounts.dining}
            </span>
          </label>
        </div>
      </>
    )
  }

  return (
    <section
      aria-label={`${cityLabel} hotel directory and filters`}
      className="flex flex-col gap-5"
    >
      {/* Top Control Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <nav
            aria-label="Switch Haramain hotel city"
            className="inline-flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-border bg-secondary p-1"
          >
            <Link
              href="/hotels/makkah"
              prefetch={false}
              aria-current={city === "makkah" ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none",
                city === "makkah"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-foreground hover:text-primary"
              )}
            >
              Makkah Hotels
            </Link>
            <Link
              href="/hotels/madinah"
              prefetch={false}
              aria-current={city === "madinah" ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none",
                city === "madinah"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-foreground hover:text-primary"
              )}
            >
              Madinah Hotels
            </Link>
          </nav>

          <span
            aria-live="polite"
            className="text-xs font-semibold text-muted-foreground tabular-nums"
          >
            Showing{" "}
            <span className="font-mono font-bold text-primary">
              {filteredHotels.length}
            </span>{" "}
            of{" "}
            <span className="font-mono font-bold text-foreground">
              {hotels.length}
            </span>{" "}
            verified {cityLabel} properties
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
          <InputGroup className="h-10 min-w-[160px] flex-1 bg-card sm:w-64 sm:flex-initial lg:hidden">
            <InputGroupAddon align="inline-start">
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              aria-label={`Search ${cityLabel} hotels`}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
              }}
              placeholder={
                city === "makkah"
                  ? "Swissotel, Clock Tower…"
                  : "Dar Al Taqwa, Gate 25…"
              }
              className="text-xs"
            />
            {searchQuery ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchQuery("")
                  }}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>

          <div className="flex shrink-0 items-center gap-2">
            <Select
              items={SORT_OPTIONS}
              value={sortBy}
              onValueChange={(value) => {
                if (value !== null) {
                  setSortBy(value as SortKey)
                }
              }}
            >
              <SelectTrigger
                aria-label={`Sort ${cityLabel} hotels`}
                className="min-h-10 rounded-xl border-input bg-card px-3 py-1.5 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[size=default]:h-10"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* 2-Column Explorer Layout */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Desktop Sticky Left Sidebar Filters */}
        <aside
          aria-label={`Filter ${cityLabel} hotels`}
          className="hidden lg:sticky lg:top-24 lg:col-span-3 lg:block"
        >
          <Card className="gap-4 rounded-2xl border border-border bg-card p-4 shadow-2xs ring-0">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
                <Filter className="size-4 text-gold-text" aria-hidden="true" />
                <span>Filter {cityLabel}</span>
              </span>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-7 items-center rounded-md px-1.5 text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Reset
                </button>
              ) : null}
            </div>

            {renderFilterControls("desktop")}

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="outline"
                onClick={resetFilters}
                className="min-h-10 w-full rounded-xl border-border bg-secondary text-xs font-semibold text-primary hover:border-primary"
              >
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                <span>Reset Filters</span>
              </Button>
            ) : null}
          </Card>
        </aside>

        {/* Right Property Cards List (all matching properties rendered in SSR) */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-9">
          <h2 className="sr-only">Verified {cityLabel} Hotels Directory</h2>
          {filteredHotels.length > 0 ? (
            <div className="flex flex-col gap-3.5">
              {filteredHotels.map((hotel, idx) => {
                const displayName = formatCuratedSpokeHotelName(hotel.name)
                const hotelSlug = slugifyHotelName(hotel.name)
                const detailHref = buildHotelDetailPath(city, hotel.name)
                const realPhotoUrl = hasCustomHotelPhoto(hotel.imageUrl)
                const sanitizedGallery = collectSafeHotelGalleryUrls(
                  realPhotoUrl,
                  hotel.galleryUrls
                )
                const cardPhotoUrl = realPhotoUrl ?? sanitizedGallery[0] ?? null
                const photoCount = sanitizedGallery.length
                const showPhotoBadge =
                  hotel.galleryUrls.length > 0 && photoCount > 1
                const safeMapsUrl = sanitizeGoogleMapsUrl(hotel.googleMapsUrl)
                const walkMinutes =
                  typeof hotel.distanceMeters === "number"
                    ? Math.max(1, Math.round(hotel.distanceMeters / 80))
                    : null
                const accessSummaryText =
                  hotel.accessType === "shuttle"
                    ? "24/7 Shuttle"
                    : walkMinutes !== null
                      ? `~${walkMinutes} min walk`
                      : "Walking access"
                const hasVerifiedStars =
                  typeof hotel.starRating === "number" && hotel.starRating >= 1
                const plannerHref = `/custom-umrah?preset=hotels_only&hotelId=${encodeURIComponent(
                  hotel.id
                )}`
                const packagesHref = `/umrah-packages?q=${encodeURIComponent(
                  displayName
                )}`

                return (
                  <article
                    key={hotel.id}
                    className={cn(
                      "rounded-2xl border border-border bg-card p-4 shadow-2xs transition-colors hover:border-gold-border motion-reduce:transition-none sm:p-5",
                      idx >= 4 &&
                        "[contain-intrinsic-size:auto_220px] [content-visibility:auto]"
                    )}
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      {cardPhotoUrl ? (
                        <div className="relative h-32 w-full shrink-0 overflow-hidden rounded-xl bg-secondary sm:h-28 sm:w-40">
                          <Image
                            src={cardPhotoUrl}
                            alt={`${displayName} in ${cityLabel}`}
                            fill
                            sizes="(max-width: 640px) 100vw, 160px"
                            preload={idx === 0}
                            fetchPriority={idx === 0 ? "high" : undefined}
                            className="object-cover"
                            unoptimized={shouldBypassNextImageOptimization(
                              cardPhotoUrl
                            )}
                          />
                          {showPhotoBadge ? (
                            <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-primary/90 px-2 py-0.5 text-xs font-semibold text-primary-foreground tabular-nums shadow-sm">
                              <Images className="size-3" aria-hidden="true" />
                              <span>{photoCount} photos</span>
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {/* Property Details */}
                      <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-heading text-base leading-snug font-bold tracking-[-0.015em] text-primary sm:text-lg">
                            <Link
                              href={detailHref}
                              prefetch={false}
                              className="underline decoration-transparent underline-offset-4 transition-colors hover:text-gold-text hover:decoration-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                            >
                              {displayName}
                            </Link>
                          </h3>
                          {hotel.isFeatured ? (
                            <Badge
                              variant="secondary"
                              className="h-auto rounded-md px-2 py-0.5 text-xs font-semibold text-gold-text"
                            >
                              Curated Pick
                            </Badge>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {hasVerifiedStars && hotel.starRating !== null ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-gold-text tabular-nums">
                              <Star
                                className="size-3.5 fill-current"
                                aria-hidden="true"
                              />
                              <span>{hotel.starRating}-Star</span>
                            </span>
                          ) : null}
                          <span className="font-medium text-foreground tabular-nums">
                            {hotel.distanceLabel}
                          </span>
                          <span className="tabular-nums">
                            {accessSummaryText}
                          </span>
                          {safeMapsUrl ? (
                            <a
                              href={safeMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Map — Open ${displayName} on Google Maps`}
                              className="inline-flex min-h-6 items-center gap-1 font-semibold text-primary underline decoration-gold-text/60 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                            >
                              <MapPin
                                className="size-3 shrink-0 text-gold-text"
                                aria-hidden="true"
                              />
                              <span>Map</span>
                            </a>
                          ) : null}
                        </div>

                        {hotel.locationNotes ? (
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {hotel.locationNotes}
                          </p>
                        ) : null}

                        <p className="text-xs leading-relaxed text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            Occupancy:
                          </span>{" "}
                          {formatRoomTypesSummary(
                            hotel.availableRoomTypes,
                            hotel.allowsSharedRooms
                          )}{" "}
                          <span aria-hidden="true">|</span>{" "}
                          <span className="font-semibold text-foreground">
                            Dining:
                          </span>{" "}
                          {hotel.offersDining
                            ? formatMealPlansSummary(hotel.availableMealPlans)
                            : "Room Only"}
                        </p>

                        {hotel.amenities.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {hotel.amenities.slice(0, 3).map((amenity) => (
                              <span
                                key={amenity}
                                className="rounded-md bg-secondary/75 px-2 py-0.5 text-xs text-muted-foreground"
                              >
                                {amenity}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {/* Right Action & Tariff Column */}
                      <div className="flex flex-col justify-between gap-2.5 border-t border-border/70 pt-3 sm:w-52 sm:shrink-0 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                        <div className="flex flex-col gap-0.5">
                          <p className="text-xs font-semibold text-gold-text">
                            {LIVE_RATE_CONFIRMATION_LABEL}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            Adults + Children beds (Infants ={" "}
                            <span className="font-mono font-semibold">0</span>{" "}
                            beds)
                          </p>
                        </div>

                        <div className="flex flex-col gap-2">
                          <QuickHotelQuoteDrawer
                            hotelName={displayName}
                            hotelSlug={hotelSlug}
                            city={city}
                            distanceLabel={hotel.distanceLabel}
                            whatsappNumber={whatsappNumber}
                            triggerLabel="Request Room Rate"
                            triggerVariant="default"
                            triggerSize="default"
                            triggerClassName="min-h-11 w-full rounded-xl px-4 py-2.5 text-xs font-bold sm:text-sm"
                          />
                          <Link
                            href={packagesHref}
                            prefetch={false}
                            rel="nofollow"
                            className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                          >
                            View Packages
                          </Link>
                          <Link
                            href={plannerHref}
                            prefetch={false}
                            rel="nofollow"
                            className="inline-flex min-h-7 items-center justify-center text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            Customize in Builder
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-2xs sm:p-8">
              <div className="flex flex-col gap-2">
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-secondary text-gold-text">
                  <Building2 className="size-5" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-bold tracking-[-0.015em] text-primary">
                  No {cityLabel} Properties Match These Filters
                </h3>
                <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Clear one or more proximity, star rating, or dining filters to
                  compare all verified {cityLabel} hotels near {mosqueTarget}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    onClick={resetFilters}
                    className="min-h-10 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary/90"
                  >
                    <RotateCcw data-icon="inline-start" aria-hidden="true" />
                    <span>Reset Filters</span>
                  </Button>
                ) : null}
                <a
                  href={whatsappInquiryHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="hotels_explorer_empty_state"
                  data-wa-city={city}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-gold-border bg-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  <span>WhatsApp Hotel Desk</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile & Tablet Floating Filter Pill */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 lg:hidden print:hidden">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          aria-label={
            activeFilterCount > 0
              ? `Open ${cityLabel} hotel filters (${activeFilterCount} active)`
              : `Open ${cityLabel} hotel filters`
          }
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground shadow-xl transition-transform hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-95 motion-reduce:transform-none motion-reduce:transition-none sm:text-sm"
        >
          <SlidersHorizontal className="size-4 text-gold" aria-hidden="true" />
          <span>Filters</span>
          {activeFilterCount > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-gold px-1.5 py-0.5 font-mono text-xs leading-none font-bold text-primary tabular-nums">
              {activeFilterCount}
            </span>
          ) : null}
        </button>
      </div>

      {/* Mobile & Tablet Filters Sheet Drawer (mounted only when opened) */}
      {mobileFiltersOpen ? (
        <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
          <SheetContent
            side="left"
            className="flex w-full max-w-sm flex-col gap-0 overflow-y-auto bg-card p-0 lg:hidden"
          >
            <SheetHeader className="border-b border-border px-5 pt-5 pr-12 pb-3.5 text-left">
              <SheetTitle className="font-heading text-base font-bold text-primary">
                Filter {cityLabel} Hotels
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                Narrow properties by {mosqueTarget} access, star rating, and
                room options.
              </SheetDescription>
            </SheetHeader>
            <div
              data-lenis-prevent
              className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4"
            >
              {renderFilterControls("mobile")}
            </div>
            <div className="flex items-center gap-2.5 border-t border-border bg-card px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetFilters}
                  className="min-h-11 shrink-0 rounded-xl border-border bg-secondary px-4 text-xs font-semibold text-primary hover:border-primary"
                >
                  <RotateCcw data-icon="inline-start" aria-hidden="true" />
                  <span>Reset</span>
                </Button>
              ) : null}
              <Button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="min-h-11 flex-1 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary-hover sm:text-sm"
              >
                Show {filteredHotels.length}{" "}
                {filteredHotels.length === 1 ? "Hotel" : "Hotels"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </section>
  )
}
