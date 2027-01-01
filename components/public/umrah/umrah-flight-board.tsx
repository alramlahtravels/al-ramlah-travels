"use client"

import * as React from "react"
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { motion, useReducedMotion } from "motion/react"
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Gift,
  Luggage,
  MapPin,
  MessageCircle,
  Minus,
  Plane,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { AirlineLogo } from "@/components/public/airline-logo"
import { UmrahOptionBookingDrawer } from "@/components/public/booking/umrah-option-booking-drawer"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  resolveOrderedHaramainStayDisplay,
} from "@/components/seo/umrah-pricing-helpers"
import {
  KaabaIcon,
  MadinahDomeIcon,
  SanctuaryHotelThumb,
} from "@/components/public/umrah/haramain-sanctuary-icons"
import { addDays } from "@/lib/domain/date-chaining"
import { sanitizeGoogleMapsUrl } from "@/lib/domain/hotel-canonical"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import {
  isEphemeralDateHashPackageSlug,
  resolveAnyPakistanGatewayCity,
} from "@/lib/seo/slugs"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Calendar,
  useIsDesktopCalendar,
  type CalendarDayMeta,
} from "@/components/ui/calendar"
import { CalendarFooterBar } from "@/components/ui/themed-date-picker"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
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
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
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
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  PublicTierWinnerAttributionDto,
  UmrahBoardDateStripItem,
  UmrahBoardFilterInput,
  UmrahBoardResultDto,
  UmrahBoardSort,
  UmrahDepartureTimeWindow,
  UmrahDistanceBand,
  UmrahRoomOccupancyKey,
  UmrahRoomTypeFilter,
} from "@/lib/umrah/flight-matrix-engine"
import {
  formatAirlineShortName,
  formatHotelDisplayName,
  formatPublicHotelDistanceLabel,
  formatPublicUmrahTitle,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"
import type { PublicFlightHotelStayLegDto } from "@/lib/umrah/vendor-winner-comparator"
import {
  diffDaysIso,
  formatCompactPkrFare,
  formatDisplayDate,
  formatRibbonDayLabel,
  getTodayPktDate,
  getTodayPktIso,
  parseIsoCalendarDate,
  toIsoCalendarDate,
} from "@/lib/domain/date-formatters"
import { cn } from "@/lib/utils"

const ROOM_TYPE_PILLS: ReadonlyArray<{
  key: UmrahRoomTypeFilter
  label: string
}> = [
  { key: "any", label: "Any" },
  { key: "sharing", label: "Sharing" },
  { key: "quad", label: "Quad" },
  { key: "triple", label: "Triple" },
  { key: "double", label: "Double" },
  { key: "quint", label: "Quint" },
]

const SHORT_BAND_LABELS: Readonly<Record<UmrahDistanceBand, string>> = {
  up_to_300m: "Up to 300 m",
  "300_to_600m": "300 to 600 m",
  "600m_to_1km": "600 m to 1 km",
  "1_to_2km": "1 to 2 km",
  over_2km: "Over 2 km",
  shuttle: "Shuttle",
  unknown: "Distance TBD",
}

const EXPANDED_MATRIX_BATCH_SIZE = 100
const EXPANDED_PANEL_VISIBLE_STEP = 20
const DETAIL_MATRIX_PAGE_SIZE = 25

function compareAsciiAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function sanitizeAirlineIataBadge(
  iataCode: string | null | undefined,
  airlineName: string | null | undefined
): string | null {
  const cleaned = (iataCode ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
  if (cleaned.length >= 2 && cleaned.length <= 3) {
    return cleaned
  }
  const tokens = (airlineName ?? "").trim().split(/\s+/).filter(Boolean)
  if (tokens.length >= 2) {
    return `${tokens[0]![0] ?? ""}${tokens[1]![0] ?? ""}`.toUpperCase() || null
  }
  const fallback = (airlineName ?? "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 2)
    .toUpperCase()
  return fallback.length >= 2 ? fallback : null
}

const TIME_PENDING_LABEL = "Time confirmed on ticket"

function formatArrivalTimeDisplay(
  rawTime: string | null | undefined,
  arrivesNextDay?: boolean
): { timeText: string; isNextDay: boolean; isPending: boolean } {
  const trimmed = (rawTime ?? "").trim()
  if (!trimmed) {
    return { timeText: TIME_PENDING_LABEL, isNextDay: false, isPending: true }
  }
  const hasPlusOneText = /\(\s*\+1\s*\)|\+1\b/.test(trimmed)
  const cleanTime = trimmed.replace(/\s*\(?\s*\+1\s*\)?/g, "").trim()
  if (!cleanTime || /^tba$/i.test(cleanTime)) {
    return { timeText: TIME_PENDING_LABEL, isNextDay: false, isPending: true }
  }
  return {
    timeText: cleanTime,
    isNextDay: Boolean(arrivesNextDay || hasPlusOneText),
    isPending: false,
  }
}

function buildShareOptionHref(
  flight: Pick<PublicFlightGroupCardDto, "slug" | "departureId">,
  opt: Pick<PublicFlightHotelOptionDto, "optionCode">
): string {
  const sp = new URLSearchParams()
  sp.set("opt", opt.optionCode)
  if (flight.departureId) {
    sp.set("departureId", flight.departureId)
  }
  return `/umrah-packages/${encodeURIComponent(flight.slug)}?${sp.toString()}`
}

interface HotelCellSummaryProps {
  city: "makkah" | "madinah"
  hotelName: string
  nights: number
  stars: number | null
  distanceLabel: string | null
  hotelSlug?: string | null
  hotelImageUrl?: string | null
  googleMapsUrl?: string | null
  orSimilar?: boolean
  isPinned?: boolean
}

const HotelCellSummary = React.memo(function HotelCellSummary({
  city,
  hotelName,
  nights,
  stars,
  distanceLabel,
  hotelSlug,
  hotelImageUrl,
  googleMapsUrl,
  orSimilar,
  isPinned,
}: HotelCellSummaryProps): React.ReactElement {
  const displayName = formatHotelDisplayName(hotelName)
  const safeMapUrl = sanitizeGoogleMapsUrl(googleMapsUrl)
  const cleanSlug = hotelSlug?.trim()
  const cleanDistanceLabel = formatPublicHotelDistanceLabel(distanceLabel)

  return (
    <div className="flex items-start gap-2.5">
      <SanctuaryHotelThumb
        city={city}
        hotelName={displayName}
        imageUrl={hotelImageUrl}
      />

      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-col items-start gap-1">
          {cleanSlug ? (
            <Link
              href={`/hotels/${city}/${encodeURIComponent(cleanSlug)}`}
              className="line-clamp-2 text-xs leading-snug font-semibold text-primary underline decoration-gold-text/45 underline-offset-2 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:text-sm"
            >
              {displayName}
            </Link>
          ) : (
            <span className="line-clamp-2 text-xs leading-snug font-semibold text-primary sm:text-sm">
              {displayName}
            </span>
          )}
          {orSimilar || isPinned ? (
            <div className="flex flex-wrap items-center gap-1">
              {orSimilar ? (
                <span className="rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  or similar
                </span>
              ) : null}
              {isPinned ? (
                <Badge className="bg-primary text-xs font-semibold text-primary-foreground">
                  Selected
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center rounded-md bg-secondary px-1.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
            <span className="font-mono">{nights}</span>N
          </span>
          {typeof stars === "number" && stars >= 1 ? (
            <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-gold-text tabular-nums">
              <Star className="size-3 fill-current" aria-hidden="true" />
              {stars}
            </span>
          ) : null}
          {cleanDistanceLabel ? (
            <span className="text-xs font-medium text-muted-foreground">
              {cleanDistanceLabel}
            </span>
          ) : null}
          {safeMapUrl ? (
            <a
              href={safeMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Map — Open ${displayName} on Google Maps`}
              className="inline-flex min-h-6 items-center gap-0.5 rounded-md border border-border bg-secondary/60 px-1.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
            >
              <MapPin
                className="size-3 shrink-0 text-gold-text"
                aria-hidden="true"
              />
              <span>Map</span>
            </a>
          ) : null}
        </div>
      </div>
    </div>
  )
})
interface MobileFlightOptionCardProps {
  flight: PublicFlightGroupCardDto
  option: PublicFlightHotelOptionDto
  focusRoom: UmrahRoomTypeFilter
  agencyWhatsapp: string
  isPinned?: boolean
  isPreviewSelected?: boolean
  shareHref?: string
  onPreviewOption?: (option: PublicFlightHotelOptionDto) => void
  onSelectRoom: (
    option: PublicFlightHotelOptionDto,
    room: UmrahRoomOccupancyKey
  ) => void
}

function formatSplitStaySummary(
  stays: ReadonlyArray<PublicFlightHotelStayLegDto> | undefined
): string | null {
  if (!stays || stays.length <= 2) return null
  return `Split Stay · ${stays
    .map(
      (leg) => `${leg.nights}N ${leg.city === "makkah" ? "Makkah" : "Madinah"}`
    )
    .join(" → ")}`
}

function resolveOptionTierWinner(
  option: PublicFlightHotelOptionDto,
  room: UmrahRoomTypeFilter | UmrahRoomOccupancyKey | undefined
): PublicTierWinnerAttributionDto | null {
  if (!room || room === "any") return null
  return option.tierWinners?.[room] ?? null
}

function formatMaskedOptionRef(
  flight: Pick<PublicFlightGroupCardDto, "batchCode" | "slug">,
  option: Pick<PublicFlightHotelOptionDto, "optionCode">
): string {
  const maskedBatch = maskPublicVendorCode(flight.batchCode) || flight.slug
  return option.optionCode ? `${maskedBatch} / ${option.optionCode}` : maskedBatch
}

function getOptionScopedMeta(
  flight: PublicFlightGroupCardDto,
  option: PublicFlightHotelOptionDto,
  focusRoom: UmrahRoomTypeFilter
): {
  seatsRemaining: number
  inclusionsLabel: string | null
  splitStaySummary: string | null
} {
  const winner = resolveOptionTierWinner(option, focusRoom)
  const seatsRemaining =
    winner?.seatsRemaining ?? option.seatsRemaining ?? flight.seatsRemaining
  const includesVisa = winner?.includesVisa ?? option.includesVisa
  const includesTransport =
    winner?.includesTransport ?? option.includesTransport
  const includesZiyarat = winner?.includesZiyarat ?? option.includesZiyarat
  const mealIncluded =
    winner?.mealIncluded !== undefined
      ? winner.mealIncluded
      : option.mealIncluded
  const gifted =
    winner?.giftedInclusions !== undefined
      ? winner.giftedInclusions
      : option.giftedInclusions

  const parts: string[] = []
  if (includesVisa === true) parts.push("Visa")
  if (includesTransport === true) parts.push("Transfers")
  if (includesZiyarat === true) parts.push("Ziyarat")
  if (mealIncluded === true) parts.push("Meal")
  if (gifted && gifted.length > 0) {
    parts.push(...gifted.slice(0, 2).map((g) => g.trim()).filter(Boolean))
  }

  return {
    seatsRemaining,
    inclusionsLabel: parts.length > 0 ? Array.from(new Set(parts)).join(" · ") : null,
    splitStaySummary: formatSplitStaySummary(option.stays),
  }
}

const MobileFlightOptionCard = React.memo(function MobileFlightOptionCard({
  flight,
  option,
  focusRoom,
  agencyWhatsapp,
  isPinned = false,
  isPreviewSelected = false,
  shareHref,
  onPreviewOption,
  onSelectRoom,
}: MobileFlightOptionCardProps): React.ReactElement {
  const isLandOnly = flight.packageMode === "land_only"
  const cheapestTier = option.lowestPositiveRoomType
  const optionMeta = getOptionScopedMeta(flight, option, focusRoom)
  const preferredBookingRoom: UmrahRoomOccupancyKey =
    focusRoom !== "any" && getRoomPrice(option, focusRoom) > 0
      ? focusRoom
      : (option.lowestPositiveRoomType ?? "quad")
  const makkahDisplay = formatHotelDisplayName(option.makkahHotelName)
  const displayTitle = formatPublicUmrahTitle({
    title: flight.title,
    durationDays: flight.durationDays,
    gatewayCityName: flight.gatewayCityName,
    packageMode: flight.packageMode,
  })
  const activeMobileColumns = ROOM_OCCUPANCY_COLUMNS.filter(
    (col) =>
      col.key !== "quint" ||
      getRoomPrice(option, "quint") > 0 ||
      focusRoom === "quint"
  )

  const orderedStay = resolveOrderedHaramainStayDisplay({
    arrivalAirportCode: flight.arrivalAirportCode,
    citySequence: flight.citySequence,
    stays: option.stays,
    makkahNights: option.makkahNights,
    madinahNights: option.madinahNights,
    packageMode: flight.packageMode,
  })
  const activeWinner = resolveOptionTierWinner(option, focusRoom)
  const mobileMakkahOrSimilar =
    activeWinner?.makkahOrSimilar !== undefined
      ? activeWinner.makkahOrSimilar
      : (option.makkahOrSimilar ?? option.orSimilar)
  const mobileMadinahOrSimilar =
    activeWinner?.madinahOrSimilar !== undefined
      ? activeWinner.madinahOrSimilar
      : (option.madinahOrSimilar ?? option.orSimilar)

  return (
    <article
      className={cn(
        "flex flex-col gap-3.5 rounded-2xl border p-4 shadow-2xs transition-colors motion-reduce:transition-none",
        isPinned ? "border-gold-border bg-accent/35" : "border-border bg-card"
      )}
    >
      <div className="flex flex-col gap-3 border-b border-border pb-3">
        {orderedStay.cityOrder.map((cityKey, idx) =>
          cityKey === "makkah" ? (
            <div
              key="mobile-makkah"
              className={cn(
                "flex min-w-0 flex-col gap-1.5",
                idx > 0 && "border-t border-dashed border-border pt-2.5"
              )}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <KaabaIcon
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>Makkah Hotel</span>
              </span>
              <HotelCellSummary
                city="makkah"
                hotelName={option.makkahHotelName}
                nights={option.makkahNights}
                stars={option.makkahStars}
                distanceLabel={option.makkahDistanceLabel}
                hotelSlug={option.makkahHotelSlug}
                hotelImageUrl={option.makkahHotelImageUrl}
                googleMapsUrl={option.makkahGoogleMapsUrl}
                orSimilar={mobileMakkahOrSimilar}
                isPinned={isPinned}
              />
            </div>
          ) : (
            <div
              key="mobile-madinah"
              className={cn(
                "flex min-w-0 flex-col gap-1.5",
                idx > 0 && "border-t border-dashed border-border pt-2.5"
              )}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                <MadinahDomeIcon
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>Madinah Hotel</span>
              </span>
              {option.madinahHotelName ? (
                <HotelCellSummary
                  city="madinah"
                  hotelName={option.madinahHotelName}
                  nights={option.madinahNights}
                  stars={option.madinahStars}
                  distanceLabel={option.madinahDistanceLabel}
                  hotelSlug={option.madinahHotelSlug}
                  hotelImageUrl={option.madinahHotelImageUrl}
                  googleMapsUrl={option.madinahGoogleMapsUrl}
                  orSimilar={mobileMadinahOrSimilar}
                />
              ) : (
                <span className="text-xs text-muted-foreground">
                  Makkah Only
                </span>
              )}
            </div>
          )
        )}

        {optionMeta.splitStaySummary ||
        !isLandOnly ||
        optionMeta.inclusionsLabel ? (
          <div className="flex flex-col gap-1.5 border-t border-dashed border-border pt-2 text-xs">
            {optionMeta.splitStaySummary ? (
              <span className="inline-flex w-fit rounded-md bg-secondary px-2 py-0.5 font-medium text-primary tabular-nums">
                {optionMeta.splitStaySummary}
              </span>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-muted-foreground">
              {!isLandOnly ? (
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    optionMeta.seatsRemaining <= 0
                      ? "text-status-danger"
                      : optionMeta.seatsRemaining <= 5
                        ? "text-status-warning"
                        : "text-status-success"
                  )}
                >
                  {optionMeta.seatsRemaining <= 0
                    ? "Sold out"
                    : `${optionMeta.seatsRemaining} ${optionMeta.seatsRemaining === 1 ? "seat" : "seats"} left`}
                </span>
              ) : null}
              {optionMeta.inclusionsLabel ? (
                <span>{optionMeta.inclusionsLabel}</span>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {activeMobileColumns.map((col, idx) => {
          const val = getRoomPrice(option, col.key)
          const isPositive = val > 0
          const isHighlighted =
            focusRoom === col.key ||
            (focusRoom === "any" && cheapestTier === col.key)
          const isLastOdd =
            activeMobileColumns.length % 2 === 1 &&
            idx === activeMobileColumns.length - 1

          if (isPositive) {
            return (
              <button
                key={col.key}
                type="button"
                onClick={() => onSelectRoom(option, col.key)}
                className={cn(
                  "flex min-h-12 flex-col items-start justify-between gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                  isHighlighted
                    ? "border-primary bg-primary/8 text-primary"
                    : "border-border bg-background text-foreground",
                  isLastOdd && "col-span-2"
                )}
              >
                <span className="flex w-full items-center justify-between gap-1 text-xs font-medium text-muted-foreground">
                  <span>{col.label}</span>
                  {cheapestTier === col.key ? (
                    <span className="rounded bg-accent px-1.5 py-0.5 text-xs leading-none font-bold text-gold-text">
                      Lowest
                    </span>
                  ) : null}
                </span>
                <span className="font-mono text-xs font-bold tabular-nums sm:text-sm">
                  {formatPkr(val)}
                </span>
              </button>
            )
          }

          return (
            <div
              key={col.key}
              className={cn(
                "flex min-h-12 flex-col items-start justify-between gap-0.5 rounded-xl border border-border/70 bg-secondary/45 px-3 py-2 text-left",
                isLastOdd && "col-span-2"
              )}
            >
              <span className="text-xs font-medium text-muted-foreground">
                {col.label}
              </span>
              <span className="text-xs font-semibold text-gold-text">
                On Request
              </span>
            </div>
          )
        })}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          {onPreviewOption ? (
            <Button
              type="button"
              variant={isPreviewSelected ? "secondary" : "outline"}
              aria-pressed={isPreviewSelected}
              onClick={() => onPreviewOption(option)}
              className={cn(
                "min-h-11 flex-1 rounded-xl px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50",
                isPreviewSelected
                  ? "border-gold-border bg-accent/70 text-primary"
                  : "border-border bg-background text-foreground hover:border-primary hover:text-primary"
              )}
            >
              {isPreviewSelected ? "Selected" : "Preview"}
            </Button>
          ) : null}

          {option.lowestPositiveRoomType ? (
            <Button
              type="button"
              onClick={() => onSelectRoom(option, preferredBookingRoom)}
              className="min-h-11 flex-1 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-50"
            >
              Reserve
            </Button>
          ) : (
            <a
              href={toWaMeUrl(
                agencyWhatsapp,
                `Assalam-o-Alaikum, please quote ${displayTitle} (${makkahDisplay}). [Ref: ${formatMaskedOptionRef(flight, option)}]`
              )}
              target="_blank"
              rel="noopener noreferrer"
              data-wa-surface="flight_board_mobile_card"
              data-wa-city={flight.gatewayCode || undefined}
              data-wa-package={flight.slug}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-gold-border bg-secondary px-4 py-2 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
            >
              <MessageCircle
                className="size-3.5 shrink-0 text-gold-text"
                aria-hidden="true"
              />
              <span>WhatsApp</span>
            </a>
          )}
        </div>

        {shareHref ? (
          <Link
            href={shareHref}
            aria-label={`Share Combination — ${option.title}`}
            className="inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
          >
            <span>Share Combination</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </article>
  )
})
const TIME_WINDOW_TILES: ReadonlyArray<{
  key: UmrahDepartureTimeWindow
  title: string
  hours: string
}> = [
  { key: "night", title: "Night", hours: "00-06" },
  { key: "morning", title: "Morning", hours: "06-12" },
  { key: "afternoon", title: "Afternoon", hours: "12-18" },
  { key: "evening", title: "Evening", hours: "18-24" },
]

const ROOM_OCCUPANCY_COLUMNS: ReadonlyArray<{
  key: UmrahRoomOccupancyKey
  label: string
}> = [
  { key: "sharing", label: "Sharing" },
  { key: "quint", label: "Quint" },
  { key: "quad", label: "Quad" },
  { key: "triple", label: "Triple" },
  { key: "double", label: "Double" },
]

const BOARD_SORT_PILLS: ReadonlyArray<{
  value: UmrahBoardSort
  label: string
}> = [
  { value: "date_asc", label: "Earliest" },
  { value: "price_asc", label: "Lowest Price" },
  { value: "distance_asc", label: "Closest Haram" },
  { value: "duration_asc", label: "Duration" },
]

type MatrixSortKey = "price_asc" | "makkah_distance_asc" | "stars_desc"

const MATRIX_SORT_ITEMS: ReadonlyArray<{
  value: MatrixSortKey
  label: string
}> = [
  { value: "price_asc", label: "Lowest Price" },
  { value: "makkah_distance_asc", label: "Closest to Haram" },
  { value: "stars_desc", label: "Highest Stars" },
]

interface GroupedDepartureDateItem {
  departureDate: string
  monthKey: string
  monthLabel: string
  weekdayShort: string
  dayMonthLabel: string
  lowestPkr: number | null
  flightCount: number
  durationRangeLabel: string | null
  windowKeys: string[]
}

function groupDateStripByDeparture(
  dateStrip: ReadonlyArray<UmrahBoardDateStripItem>
): GroupedDepartureDateItem[] {
  const buckets = new Map<
    string,
    {
      departureDate: string
      lowestPkr: number | null
      flightCount: number
      minNights: number | null
      maxNights: number | null
      windowKeys: string[]
    }
  >()

  for (const item of dateStrip) {
    const dep = item.departureDate.trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dep) || !parseIsoCalendarDate(dep)) {
      continue
    }
    const rawNights = item.returnDate ? diffDaysIso(dep, item.returnDate) : null
    const nights =
      rawNights !== null && rawNights > 0 && rawNights <= 90 ? rawNights : null
    const pipeKey = item.returnDate ? `${dep}|${item.returnDate}` : dep

    const existing = buckets.get(dep)
    if (existing) {
      existing.flightCount += item.flightCount
      if (
        item.lowestPkr !== null &&
        item.lowestPkr > 0 &&
        (existing.lowestPkr === null || item.lowestPkr < existing.lowestPkr)
      ) {
        existing.lowestPkr = item.lowestPkr
      }
      if (nights !== null) {
        existing.minNights =
          existing.minNights === null
            ? nights
            : Math.min(existing.minNights, nights)
        existing.maxNights =
          existing.maxNights === null
            ? nights
            : Math.max(existing.maxNights, nights)
      }
      if (!existing.windowKeys.includes(item.key)) {
        existing.windowKeys.push(item.key)
      }
      if (!existing.windowKeys.includes(pipeKey)) {
        existing.windowKeys.push(pipeKey)
      }
    } else {
      const windowKeys = [item.key]
      if (pipeKey !== item.key) windowKeys.push(pipeKey)
      buckets.set(dep, {
        departureDate: dep,
        lowestPkr:
          item.lowestPkr !== null && item.lowestPkr > 0 ? item.lowestPkr : null,
        flightCount: item.flightCount,
        minNights: nights,
        maxNights: nights,
        windowKeys,
      })
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => compareAsciiAsc(a.departureDate, b.departureDate))
    .map((bucket) => {
      const { monthKey, monthLabel, weekdayShort, dayMonthLabel } =
        formatRibbonDayLabel(bucket.departureDate)
      const durationRangeLabel =
        bucket.minNights !== null && bucket.maxNights !== null
          ? bucket.minNights === bucket.maxNights
            ? `${bucket.minNights}N`
            : `${bucket.minNights}N-${bucket.maxNights}N`
          : null

      return {
        departureDate: bucket.departureDate,
        monthKey,
        monthLabel,
        weekdayShort,
        dayMonthLabel,
        lowestPkr: bucket.lowestPkr,
        flightCount: bucket.flightCount,
        durationRangeLabel,
        windowKeys: bucket.windowKeys,
      }
    })
}

function formatAirportLabel(code: string | null | undefined): string {
  if (!code) return "Saudi Arabia"
  const upper = code.toUpperCase()
  if (upper === "JED") return "Jeddah (JED)"
  if (upper === "MED") return "Madinah (MED)"
  if (upper === "RUH") return "Riyadh (RUH)"
  return upper
}

function toggleStringInList(list: string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value]
}

function getRoomPrice(
  opt: PublicFlightHotelOptionDto,
  room: UmrahRoomOccupancyKey
): number {
  const winnerPrice = opt.tierWinners?.[room]?.retailPkr
  if (typeof winnerPrice === "number" && winnerPrice > 0) {
    return Math.round(winnerPrice)
  }
  if (room === "sharing") return opt.sharingPricePkr
  if (room === "quint") return opt.quintPricePkr
  if (room === "quad") return opt.quadPricePkr
  if (room === "triple") return opt.triplePricePkr
  return opt.doublePricePkr
}

function normalizeLockedDurations(
  lockedDurations?: ReadonlyArray<number>
): number[] {
  if (!lockedDurations || lockedDurations.length === 0) return []
  const unique = new Set<number>()
  for (const raw of lockedDurations) {
    if (Number.isFinite(raw) && raw > 0) {
      unique.add(Math.trunc(raw))
    }
  }
  return Array.from(unique).sort((a, b) => a - b)
}

function serializeBoardFiltersToQueryString(
  filters: UmrahBoardFilterInput,
  lockedGatewayCode?: string,
  lockedDurations?: ReadonlyArray<number>
): string {
  const params = new URLSearchParams()
  const hasLockedDurations = Boolean(
    lockedDurations && lockedDurations.length > 0
  )

  if (!lockedGatewayCode && filters.departureCities.length > 0) {
    params.set("departureCities", filters.departureCities.join(","))
  }
  if (filters.dateWindow) {
    params.set("dateWindow", filters.dateWindow)
  }
  if (filters.departureDateFrom) {
    params.set("departureDateFrom", filters.departureDateFrom)
  }
  if (filters.departureDateTo) {
    params.set("departureDateTo", filters.departureDateTo)
  }
  if (filters.roomType !== "any") {
    params.set("roomType", filters.roomType)
  }
  if (filters.makkahDistanceBands.length > 0) {
    params.set("makkahDistanceBands", filters.makkahDistanceBands.join(","))
  }
  if (filters.makkahRoads.length > 0) {
    params.set("makkahRoads", filters.makkahRoads.join(","))
  }
  if (filters.makkahHotels.length > 0) {
    params.set("makkahHotels", filters.makkahHotels.join(","))
  }
  if (filters.madinahDistanceBands.length > 0) {
    params.set("madinahDistanceBands", filters.madinahDistanceBands.join(","))
  }
  if (filters.madinahRoads.length > 0) {
    params.set("madinahRoads", filters.madinahRoads.join(","))
  }
  if (filters.madinahHotels.length > 0) {
    params.set("madinahHotels", filters.madinahHotels.join(","))
  }
  if (filters.airlines.length > 0) {
    params.set("airlines", filters.airlines.join(","))
  }
  if (filters.arrivalAirports.length > 0) {
    params.set("arrivalAirports", filters.arrivalAirports.join(","))
  }
  if (filters.departureTimes.length > 0) {
    params.set("departureTimes", filters.departureTimes.join(","))
  }
  if (!hasLockedDurations && filters.durations.length > 0) {
    params.set("durations", filters.durations.join(","))
  }
  if (filters.packageMode !== "all") {
    params.set("packageMode", filters.packageMode)
  }
  if (filters.hotelSearch.trim()) {
    params.set("hotelSearch", filters.hotelSearch.trim())
  }
  if (filters.maxPricePkr && filters.maxPricePkr > 0) {
    params.set("maxPricePkr", String(filters.maxPricePkr))
  }
  if (filters.sort !== "date_asc") {
    params.set("sort", filters.sort)
  }
  if (filters.page > 1) {
    params.set("page", String(filters.page))
  }
  if (filters.pageSize && filters.pageSize !== 20) {
    params.set("pageSize", String(filters.pageSize))
  }
  return params.toString()
}

function buildOptionsApiQueryString(
  filters: UmrahBoardFilterInput,
  localSearch: string,
  localSort: MatrixSortKey,
  offset: number,
  limit = 100,
  departureId?: string | null
): string {
  const params = new URLSearchParams()
  if (departureId) {
    params.set("departureId", departureId)
  }
  if (filters.roomType !== "any") {
    params.set("roomType", filters.roomType)
  }
  const effectiveSearch = localSearch.trim() || filters.hotelSearch.trim()
  if (effectiveSearch) {
    params.set("hotelSearch", effectiveSearch)
  }
  if (filters.maxPricePkr && filters.maxPricePkr > 0) {
    params.set("maxPricePkr", String(filters.maxPricePkr))
  }
  if (filters.makkahDistanceBands.length > 0) {
    params.set("makkahDistanceBands", filters.makkahDistanceBands.join(","))
  }
  if (filters.makkahRoads.length > 0) {
    params.set("makkahRoads", filters.makkahRoads.join(","))
  }
  if (filters.makkahHotels.length > 0) {
    params.set("makkahHotels", filters.makkahHotels.join(","))
  }
  if (filters.madinahDistanceBands.length > 0) {
    params.set("madinahDistanceBands", filters.madinahDistanceBands.join(","))
  }
  if (filters.madinahRoads.length > 0) {
    params.set("madinahRoads", filters.madinahRoads.join(","))
  }
  if (filters.madinahHotels.length > 0) {
    params.set("madinahHotels", filters.madinahHotels.join(","))
  }
  params.set("sort", localSort)
  params.set("offset", String(offset))
  params.set("limit", String(limit))
  return params.toString()
}

function buildPageNumbers(
  currentPage: number,
  totalPages: number
): Array<number | "ellipsis"> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const pages: Array<number | "ellipsis"> = [1]
  const start = Math.max(2, currentPage - 1)
  const end = Math.min(totalPages - 1, currentPage + 1)
  if (start > 2) pages.push("ellipsis")
  for (let p = start; p <= end; p++) {
    pages.push(p)
  }
  if (end < totalPages - 1) pages.push("ellipsis")
  pages.push(totalPages)
  return pages
}

interface SecondaryFilterDisclosureProps {
  title: string
  activeCount: number
  headingId?: string
  children: React.ReactNode
}

function SecondaryFilterDisclosure({
  title,
  activeCount,
  headingId,
  children,
}: SecondaryFilterDisclosureProps): React.ReactElement {
  const hasActive = activeCount > 0
  const [userOverride, setUserOverride] = useState<{
    forActive: boolean
    open: boolean
  } | null>(null)
  const isOpen =
    userOverride !== null && userOverride.forActive === hasActive
      ? userOverride.open
      : hasActive

  return (
    <details
      open={isOpen}
      onToggle={(e) => {
        const nextOpen = e.currentTarget.open
        setUserOverride((prev) => {
          if (!prev && nextOpen === hasActive) return null
          return { forActive: hasActive, open: nextOpen }
        })
      }}
      className="group py-3.5"
    >
      <summary
        id={headingId}
        className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-xs font-semibold text-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"
      >
        <span className="truncate">{title}</span>
        <span className="flex shrink-0 items-center gap-1.5">
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs leading-none font-bold text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          ) : null}
          <ChevronDown
            className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </span>
      </summary>
      <div className="mt-2.5 flex flex-col gap-2">{children}</div>
    </details>
  )
}

interface ExpandableCheckboxGroupProps {
  title: string
  items: ReadonlyArray<{ value: string; label: string; count: number }>
  selectedValues: ReadonlyArray<string>
  onToggle: (val: string) => void
  limit?: number
  hideTitle?: boolean
}

function ExpandableCheckboxGroup({
  title,
  items,
  selectedValues,
  onToggle,
  limit = 6,
  hideTitle = false,
}: ExpandableCheckboxGroupProps): React.ReactElement | null {
  const [expanded, setExpanded] = useState(false)
  if (items.length === 0) return null

  const visibleItems = expanded ? items : items.slice(0, limit)
  const remaining = items.length - limit

  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        !hideTitle && "py-3.5 first:pt-0 last:pb-0"
      )}
    >
      {!hideTitle ? (
        <h3 className="text-xs font-semibold text-foreground">{title}</h3>
      ) : null}
      <div className="flex flex-col gap-1.5">
        {visibleItems.map((item) => {
          const checked = selectedValues.includes(item.value)
          return (
            <label
              key={item.value}
              className="flex min-h-7 cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-xs transition-colors hover:bg-secondary/60 motion-reduce:transition-none"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Checkbox
                  checked={checked}
                  onCheckedChange={() => onToggle(item.value)}
                />
                <span className="truncate text-foreground">{item.label}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {item.count}
              </span>
            </label>
          )
        })}
      </div>
      {remaining > 0 ? (
        <Button
          type="button"
          variant="link"
          size="xs"
          onClick={() => setExpanded((prev) => !prev)}
          className="h-auto self-start px-1 py-0.5 text-xs font-semibold text-primary"
        >
          {expanded ? "Show fewer" : `Show all ${items.length}`}
        </Button>
      ) : null}
    </div>
  )
}

interface FlightOptionsApiResponse {
  success: boolean
  totalMatching: number
  options: PublicFlightHotelOptionDto[]
  error?: string
}

export interface ExpandedFlightMatrixPanelProps {
  flight: PublicFlightGroupCardDto
  filters: UmrahBoardFilterInput
  agencyWhatsapp: string
  onOpenBookingDrawer: (
    flight: PublicFlightGroupCardDto,
    option: PublicFlightHotelOptionDto,
    room?: UmrahRoomOccupancyKey
  ) => void
}

export function ExpandedFlightMatrixPanel({
  flight,
  filters,
  agencyWhatsapp,
  onOpenBookingDrawer,
}: ExpandedFlightMatrixPanelProps): React.ReactElement {
  const queryClient = useSafeQueryClient()
  const prefersReducedMotion = useReducedMotion()
  const [, startPanelTransition] = useTransition()
  const [localSearch, setLocalSearch] = useState("")
  const [localSort, setLocalSort] = useState<MatrixSortKey>("price_asc")
  const [visibleLimit, setVisibleLimit] = useState(EXPANDED_PANEL_VISIBLE_STEP)
  const deferredLocalSearch = useDeferredValue(localSearch)
  const deferredLocalSort = useDeferredValue(localSort)
  const [extraPagesState, setExtraPagesState] = useState<{
    baseKey: string
    options: PublicFlightHotelOptionDto[]
  }>({ baseKey: "", options: [] })
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)

  const optionsQueryString = useMemo(
    () =>
      buildOptionsApiQueryString(
        filters,
        deferredLocalSearch,
        deferredLocalSort,
        0,
        EXPANDED_MATRIX_BATCH_SIZE,
        flight.departureId
      ),
    [filters, deferredLocalSearch, deferredLocalSort, flight.departureId]
  )

  const matrixQuery = useQuery<FlightOptionsApiResponse, Error>(
    {
      queryKey: [
        "public",
        "umrah-flight-options",
        flight.slug,
        flight.departureId ?? "default",
        optionsQueryString,
      ],
      staleTime: 60_000,
      placeholderData: keepPreviousData,
      queryFn: async ({ signal }) => {
        const res = await fetch(
          `/api/public/umrah-flights/${encodeURIComponent(flight.slug)}/options?${optionsQueryString}`,
          { method: "GET", signal }
        )
        const json = (await res.json()) as {
          success: boolean
          totalMatching?: number
          options?: PublicFlightHotelOptionDto[]
          error?: string
        }
        if (!res.ok || !json.success) {
          throw new Error(
            json.error ?? "Unable to load hotel combinations right now."
          )
        }
        return {
          success: true,
          totalMatching: json.totalMatching ?? 0,
          options: json.options ?? [],
        }
      },
    },
    queryClient
  )

  const options = useMemo(() => {
    const base = matrixQuery.data?.options ?? []
    const extra =
      extraPagesState.baseKey === optionsQueryString
        ? extraPagesState.options
        : []
    if (extra.length === 0) return base
    const seen = new Set(base.map((opt) => opt.optionCode))
    const merged = [...base]
    for (const opt of extra) {
      if (!seen.has(opt.optionCode)) {
        seen.add(opt.optionCode)
        merged.push(opt)
      }
    }
    return merged
  }, [matrixQuery.data?.options, extraPagesState, optionsQueryString])

  const totalMatching = matrixQuery.data?.totalMatching ?? 0
  const visibleOptions = useMemo(
    () => options.slice(0, visibleLimit),
    [options, visibleLimit]
  )
  const activeRoomColumns = useMemo(
    () =>
      ROOM_OCCUPANCY_COLUMNS.filter(
        (col) =>
          col.key !== "quint" ||
          visibleOptions.some((o) => o.quintPricePkr > 0) ||
          filters.roomType === "quint"
      ),
    [visibleOptions, filters.roomType]
  )

  const handleLoadMoreOptions = useCallback(async () => {
    if (isLoadingMore || options.length >= totalMatching) return
    setIsLoadingMore(true)
    setLoadMoreError(null)
    const requestKey = optionsQueryString
    try {
      const nextQs = buildOptionsApiQueryString(
        filters,
        localSearch,
        localSort,
        options.length,
        EXPANDED_MATRIX_BATCH_SIZE,
        flight.departureId
      )
      const res = await fetch(
        `/api/public/umrah-flights/${encodeURIComponent(flight.slug)}/options?${nextQs}`,
        { method: "GET" }
      )
      const json = (await res.json()) as {
        success?: boolean
        options?: PublicFlightHotelOptionDto[]
        error?: string
      }
      if (!res.ok || !json.success || !Array.isArray(json.options)) {
        throw new Error(json.error ?? "Unable to load additional combinations.")
      }
      setExtraPagesState((prev) => ({
        baseKey: requestKey,
        options:
          prev.baseKey === requestKey
            ? [...prev.options, ...json.options!]
            : json.options!,
      }))
    } catch (err) {
      setLoadMoreError(
        err instanceof Error
          ? err.message
          : "Unable to load additional combinations."
      )
    } finally {
      setIsLoadingMore(false)
    }
  }, [
    isLoadingMore,
    options.length,
    totalMatching,
    optionsQueryString,
    filters,
    localSearch,
    localSort,
    flight.departureId,
    flight.slug,
  ])

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="border-t border-border bg-secondary/35 p-4 sm:p-5"
    >
      {/* Local Filter Bar */}
      <div className="mb-3 flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
        <InputGroup className="h-9 w-full bg-background sm:max-w-xs">
          <InputGroupAddon align="inline-start">
            <Search aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Filter hotels in this flight"
            value={localSearch}
            onChange={(e) => {
              const nextVal = e.target.value
              setLocalSearch(nextVal)
              startPanelTransition(() => {
                setVisibleLimit(EXPANDED_PANEL_VISIBLE_STEP)
                setLoadMoreError(null)
              })
            }}
            placeholder="Filter hotels in this flight…"
            className="text-xs"
          />
          {localSearch ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                aria-label="Clear flight hotel filter"
                onClick={() => {
                  setLocalSearch("")
                  startPanelTransition(() => {
                    setVisibleLimit(EXPANDED_PANEL_VISIBLE_STEP)
                    setLoadMoreError(null)
                  })
                }}
              >
                <X aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">
            <span className="font-semibold text-foreground">
              {totalMatching}
            </span>{" "}
            hotel options
          </span>
          {matrixQuery.isFetching && !matrixQuery.isPending ? (
            <Spinner
              className="text-primary"
              aria-label="Refreshing combinations"
            />
          ) : null}
          <Select
            items={MATRIX_SORT_ITEMS}
            value={localSort}
            onValueChange={(nextVal) => {
              if (
                nextVal === "price_asc" ||
                nextVal === "makkah_distance_asc" ||
                nextVal === "stars_desc"
              ) {
                startPanelTransition(() => {
                  setLocalSort(nextVal)
                  setVisibleLimit(EXPANDED_PANEL_VISIBLE_STEP)
                  setLoadMoreError(null)
                })
              }
            }}
          >
            <SelectTrigger
              aria-label="Sort hotel combinations"
              className="min-h-9 rounded-lg bg-background px-2.5 text-xs font-semibold text-foreground data-[size=default]:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {MATRIX_SORT_ITEMS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Link
            href={`/umrah-packages/${flight.slug}`}
            rel={
              isEphemeralDateHashPackageSlug(flight.slug)
                ? "nofollow"
                : undefined
            }
            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-primary hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
          >
            <span>Full package &amp; calculator</span>
            <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {matrixQuery.isPending ? (
        <div
          aria-busy="true"
          aria-label="Loading hotel combinations"
          className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4"
        >
          {Array.from({ length: 4 }, (_, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 items-center gap-3 border-b border-border/60 pb-3 last:border-b-0 last:pb-0 sm:grid-cols-12"
            >
              <div className="flex flex-col gap-1.5 sm:col-span-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-3">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
              <div className="grid grid-cols-5 gap-2 sm:col-span-4">
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
                <Skeleton className="h-7 w-full" />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-8 w-14" />
              </div>
            </div>
          ))}
        </div>
      ) : matrixQuery.isError ? (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Unable to load hotel options</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{matrixQuery.error.message}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void matrixQuery.refetch()}
              className="border-border bg-background text-foreground"
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : options.length === 0 ? (
        <Empty className="border bg-background py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Building2 aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No Hotel Combinations Match</EmptyTitle>
            <EmptyDescription>
              No hotel combinations match your filter on this departure flight.
            </EmptyDescription>
          </EmptyHeader>
          {localSearch ? (
            <EmptyContent>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setLocalSearch("")
                  setLoadMoreError(null)
                  setExtraPagesState({ baseKey: "", options: [] })
                }}
              >
                <RotateCcw data-icon="inline-start" aria-hidden="true" />
                <span>Reset local search</span>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {visibleOptions.map((opt) => (
              <MobileFlightOptionCard
                key={opt.optionCode}
                flight={flight}
                option={opt}
                focusRoom={filters.roomType}
                agencyWhatsapp={agencyWhatsapp}
                shareHref={buildShareOptionHref(flight, opt)}
                onSelectRoom={(selectedOpt, room) =>
                  onOpenBookingDrawer(flight, selectedOpt, room)
                }
              />
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-xl border border-border bg-background lg:block">
            <Table className="w-full table-fixed text-xs">
              <caption className="sr-only">
                Hotel room combination matrix for {flight.title}
              </caption>
              <colgroup>
                <col className="w-[24%]" />
                <col className="w-[21%]" />
                {activeRoomColumns.map((col) => (
                  <col key={col.key} />
                ))}
                <col className="w-[88px]" />
              </colgroup>
              <TableHeader className="bg-secondary text-primary">
                <TableRow className="hover:bg-secondary">
                  {(resolveOrderedHaramainStayDisplay({
                    arrivalAirportCode: flight.arrivalAirportCode,
                    citySequence: flight.citySequence,
                    stays: visibleOptions[0]?.stays,
                    makkahNights: flight.makkahNights,
                    madinahNights: flight.madinahNights,
                    packageMode: flight.packageMode,
                  }).cityOrder).map((cityKey) =>
                    cityKey === "makkah" ? (
                      <TableHead
                        key="hdr-makkah"
                        scope="col"
                        className="px-2.5 py-2.5 font-bold"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <KaabaIcon
                            className="size-3.5 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>Makkah Hotel</span>
                        </span>
                      </TableHead>
                    ) : (
                      <TableHead
                        key="hdr-madinah"
                        scope="col"
                        className="px-2.5 py-2.5 font-bold"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <MadinahDomeIcon
                            className="size-3.5 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>Madinah Hotel</span>
                        </span>
                      </TableHead>
                    )
                  )}
                  {activeRoomColumns.map((col) => (
                    <TableHead
                      key={col.key}
                      scope="col"
                      className={cn(
                        "px-1.5 py-2.5 text-right font-bold",
                        filters.roomType === col.key &&
                          "bg-primary/10 text-primary"
                      )}
                    >
                      {col.label}
                    </TableHead>
                  ))}
                  <TableHead
                    scope="col"
                    className="px-2 py-2.5 text-right font-bold"
                  >
                    Reserve
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleOptions.map((opt) => {
                  const cheapestTier = opt.lowestPositiveRoomType
                  const optionMeta = getOptionScopedMeta(
                    flight,
                    opt,
                    filters.roomType
                  )
                  const rowWinner = resolveOptionTierWinner(
                    opt,
                    filters.roomType
                  )
                  const rowOrdered = resolveOrderedHaramainStayDisplay({
                    arrivalAirportCode: flight.arrivalAirportCode,
                    citySequence: flight.citySequence,
                    stays: opt.stays,
                    makkahNights: opt.makkahNights,
                    madinahNights: opt.madinahNights,
                    packageMode: flight.packageMode,
                  })
                  const preferredBookingRoom: UmrahRoomOccupancyKey =
                    filters.roomType !== "any" &&
                    getRoomPrice(opt, filters.roomType) > 0
                      ? filters.roomType
                      : (opt.lowestPositiveRoomType ?? "quad")
                  return (
                    <TableRow
                      key={opt.optionCode}
                      className="transition-colors hover:bg-secondary/35 motion-reduce:transition-none"
                    >
                      {rowOrdered.cityOrder.map((cityKey, cityIdx) =>
                        cityKey === "makkah" ? (
                          <TableCell
                            key="cell-makkah"
                            className="px-2.5 py-2.5 align-top whitespace-normal"
                          >
                            <HotelCellSummary
                              city="makkah"
                              hotelName={opt.makkahHotelName}
                              nights={opt.makkahNights}
                              stars={opt.makkahStars}
                              distanceLabel={opt.makkahDistanceLabel}
                              hotelSlug={opt.makkahHotelSlug}
                              hotelImageUrl={opt.makkahHotelImageUrl}
                              googleMapsUrl={opt.makkahGoogleMapsUrl}
                              orSimilar={
                                rowWinner?.makkahOrSimilar ??
                                opt.makkahOrSimilar ??
                                opt.orSimilar
                              }
                            />
                            {cityIdx === 0 && optionMeta.splitStaySummary ? (
                              <div className="mt-1.5 inline-flex rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                                {optionMeta.splitStaySummary}
                              </div>
                            ) : null}
                            {cityIdx === 0 &&
                            (flight.packageMode !== "land_only" ||
                              optionMeta.inclusionsLabel) ? (
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                {flight.packageMode !== "land_only" ? (
                                  <span
                                    className={cn(
                                      "font-mono font-semibold tabular-nums",
                                      optionMeta.seatsRemaining <= 0
                                        ? "text-status-danger"
                                        : optionMeta.seatsRemaining <= 5
                                          ? "text-status-warning"
                                          : "text-status-success"
                                    )}
                                  >
                                    {optionMeta.seatsRemaining <= 0
                                      ? "Sold out"
                                      : `${optionMeta.seatsRemaining} ${optionMeta.seatsRemaining === 1 ? "seat" : "seats"}`}
                                  </span>
                                ) : null}
                                {optionMeta.inclusionsLabel ? (
                                  <span>{optionMeta.inclusionsLabel}</span>
                                ) : null}
                              </div>
                            ) : null}
                          </TableCell>
                        ) : (
                          <TableCell
                            key="cell-madinah"
                            className="px-2.5 py-2.5 align-top whitespace-normal"
                          >
                            {opt.madinahHotelName ? (
                              <HotelCellSummary
                                city="madinah"
                                hotelName={opt.madinahHotelName}
                                nights={opt.madinahNights}
                                stars={opt.madinahStars}
                                distanceLabel={opt.madinahDistanceLabel}
                                hotelSlug={opt.madinahHotelSlug}
                                hotelImageUrl={opt.madinahHotelImageUrl}
                                googleMapsUrl={opt.madinahGoogleMapsUrl}
                                orSimilar={
                                  rowWinner?.madinahOrSimilar ??
                                  opt.madinahOrSimilar ??
                                  opt.orSimilar
                                }
                              />
                            ) : (
                              <span className="text-muted-foreground">
                                Makkah Only
                              </span>
                            )}
                            {cityIdx === 0 && optionMeta.splitStaySummary ? (
                              <div className="mt-1.5 inline-flex rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                                {optionMeta.splitStaySummary}
                              </div>
                            ) : null}
                            {cityIdx === 0 &&
                            (flight.packageMode !== "land_only" ||
                              optionMeta.inclusionsLabel) ? (
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                {flight.packageMode !== "land_only" ? (
                                  <span
                                    className={cn(
                                      "font-mono font-semibold tabular-nums",
                                      optionMeta.seatsRemaining <= 0
                                        ? "text-status-danger"
                                        : optionMeta.seatsRemaining <= 5
                                          ? "text-status-warning"
                                          : "text-status-success"
                                    )}
                                  >
                                    {optionMeta.seatsRemaining <= 0
                                      ? "Sold out"
                                      : `${optionMeta.seatsRemaining} ${optionMeta.seatsRemaining === 1 ? "seat" : "seats"}`}
                                  </span>
                                ) : null}
                                {optionMeta.inclusionsLabel ? (
                                  <span>{optionMeta.inclusionsLabel}</span>
                                ) : null}
                              </div>
                            ) : null}
                          </TableCell>
                        )
                      )}

                      {activeRoomColumns.map((col) => {
                        const val = getRoomPrice(opt, col.key)
                        const isPositive = val > 0
                        const isHighlighted =
                          filters.roomType === col.key ||
                          (filters.roomType === "any" &&
                            cheapestTier === col.key)
                        return (
                          <TableCell
                            key={col.key}
                            className={cn(
                              "px-1 py-2 text-right align-middle whitespace-nowrap",
                              filters.roomType === col.key && "bg-primary/5"
                            )}
                          >
                            {isPositive ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenBookingDrawer(flight, opt, col.key)
                                }
                                className={cn(
                                  "inline-flex min-h-8 items-center justify-end rounded-lg border px-1.5 py-1 text-right font-mono text-xs font-bold whitespace-nowrap tabular-nums transition-colors hover:border-primary hover:bg-primary/8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
                                  isHighlighted
                                    ? "border-primary/35 bg-primary/6 text-primary"
                                    : "border-transparent text-foreground"
                                )}
                              >
                                {formatPkr(val)}
                              </button>
                            ) : (
                              <span className="inline-flex min-h-8 items-center justify-end text-xs text-muted-foreground">
                                <Minus
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                <span className="sr-only">On Request</span>
                              </span>
                            )}
                          </TableCell>
                        )
                      })}

                      <TableCell className="px-1.5 py-2 text-right align-middle">
                        <div className="flex items-center justify-end gap-1">
                          {opt.lowestPositiveRoomType ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                onOpenBookingDrawer(
                                  flight,
                                  opt,
                                  preferredBookingRoom
                                )
                              }
                              className="min-h-8 bg-primary px-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50"
                            >
                              Book
                            </Button>
                          ) : (
                            <a
                              href={toWaMeUrl(
                                agencyWhatsapp,
                                `Assalam-o-Alaikum, please quote ${formatPublicUmrahTitle(
                                  {
                                    title: flight.title,
                                    durationDays: flight.durationDays,
                                    gatewayCityName: flight.gatewayCityName,
                                    packageMode: flight.packageMode,
                                  }
                                )} (${formatHotelDisplayName(opt.makkahHotelName)}). [Ref: ${formatMaskedOptionRef(flight, opt)}]`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-wa-surface="flight_board_table_row"
                              data-wa-city={flight.gatewayCode || undefined}
                              data-wa-package={flight.slug}
                              className="inline-flex min-h-8 items-center rounded-lg border border-border bg-secondary px-1.5 py-1 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                            >
                              Inquire
                            </a>
                          )}

                          <Link
                            href={buildShareOptionHref(flight, opt)}
                            aria-label={`Open details for ${opt.title}`}
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            <ArrowUpRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {loadMoreError ? (
            <p className="mt-2 text-center text-xs text-status-danger">
              {loadMoreError}
            </p>
          ) : null}

          {visibleOptions.length < options.length ? (
            <div className="mt-3 flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  startPanelTransition(() =>
                    setVisibleLimit(
                      (prev) => prev + EXPANDED_PANEL_VISIBLE_STEP
                    )
                  )
                }
                className="min-h-9 border-border bg-background px-4 text-xs font-semibold text-primary"
              >
                <span className="tabular-nums">
                  Show{" "}
                  {Math.min(
                    EXPANDED_PANEL_VISIBLE_STEP,
                    options.length - visibleOptions.length
                  )}{" "}
                  more combinations ({options.length - visibleOptions.length}{" "}
                  loaded)
                </span>
              </Button>
            </div>
          ) : options.length < totalMatching ? (
            <div className="mt-3 flex justify-center">
              <Button
                type="button"
                variant="outline"
                disabled={matrixQuery.isFetching || isLoadingMore}
                onClick={() => void handleLoadMoreOptions()}
                className="min-h-9 border-border bg-background px-4 text-xs font-semibold text-primary"
              >
                {matrixQuery.isFetching || isLoadingMore ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : null}
                <span className="tabular-nums">
                  Load More Options ({totalMatching - options.length} remaining)
                </span>
              </Button>
            </div>
          ) : null}
        </>
      )}
    </motion.div>
  )
}

const VALID_UMRAH_BANDS = new Set<UmrahDistanceBand>([
  "up_to_300m",
  "300_to_600m",
  "600m_to_1km",
  "1_to_2km",
  "over_2km",
  "shuttle",
  "unknown",
])
const VALID_UMRAH_TIMES = new Set<UmrahDepartureTimeWindow>([
  "night",
  "morning",
  "afternoon",
  "evening",
])
const VALID_UMRAH_ROOMS = new Set<UmrahRoomTypeFilter>([
  "any",
  "sharing",
  "quad",
  "triple",
  "double",
  "quint",
])
const VALID_UMRAH_SORTS = new Set<UmrahBoardSort>([
  "date_asc",
  "price_asc",
  "distance_asc",
  "duration_asc",
])

const BOARD_URL_PARAM_KEYS = [
  "departureCities",
  "city",
  "cities",
  "dateWindow",
  "date",
  "departureDateFrom",
  "from",
  "departureDateTo",
  "to",
  "roomType",
  "room",
  "makkahDistanceBands",
  "makkahBand",
  "makkahRoads",
  "makkahRoad",
  "makkahHotels",
  "makkahHotel",
  "madinahDistanceBands",
  "madinahBand",
  "madinahRoads",
  "madinahRoad",
  "madinahHotels",
  "madinahHotel",
  "airlines",
  "airline",
  "arrivalAirports",
  "arrival",
  "departureTimes",
  "time",
  "durations",
  "duration",
  "packageMode",
  "mode",
  "hotelSearch",
  "q",
  "maxPricePkr",
  "maxPrice",
  "sort",
  "page",
  "pageSize",
] as const

function readClientParamArray(
  raw: Record<string, string | string[] | undefined>,
  keys: readonly string[]
): string[] {
  const values: string[] = []
  for (const key of keys) {
    const val = raw[key]
    if (!val) continue
    const arr = Array.isArray(val) ? val : [val]
    for (const item of arr) {
      for (const part of item.split(",")) {
        const trimmed = part.trim()
        if (trimmed) values.push(trimmed)
      }
    }
  }
  return Array.from(new Set(values))
}

function readClientSingleParam(
  raw: Record<string, string | string[] | undefined>,
  keys: readonly string[]
): string | null {
  for (const key of keys) {
    const val = raw[key]
    if (!val) continue
    const str = Array.isArray(val) ? val[0] : val
    if (str && str.trim()) {
      return str.trim()
    }
  }
  return null
}

function parseUmrahBoardSearchParams(
  rawParams: Record<string, string | string[] | undefined>
): UmrahBoardFilterInput {
  const roomRaw = (
    readClientSingleParam(rawParams, ["roomType", "room"]) ?? "any"
  ).toLowerCase() as UmrahRoomTypeFilter
  const sortRaw = (
    readClientSingleParam(rawParams, ["sort"]) ?? "date_asc"
  ).toLowerCase() as UmrahBoardSort
  const modeRaw = (
    readClientSingleParam(rawParams, ["packageMode", "mode"]) ?? "all"
  ).toLowerCase()

  const makkahBands = readClientParamArray(rawParams, [
    "makkahDistanceBands",
    "makkahBand",
  ]).filter((b): b is UmrahDistanceBand =>
    VALID_UMRAH_BANDS.has(b as UmrahDistanceBand)
  )
  const madinahBands = readClientParamArray(rawParams, [
    "madinahDistanceBands",
    "madinahBand",
  ]).filter((b): b is UmrahDistanceBand =>
    VALID_UMRAH_BANDS.has(b as UmrahDistanceBand)
  )
  const depTimes = readClientParamArray(rawParams, [
    "departureTimes",
    "time",
  ]).filter((t): t is UmrahDepartureTimeWindow =>
    VALID_UMRAH_TIMES.has(t as UmrahDepartureTimeWindow)
  )
  const durations = readClientParamArray(rawParams, ["durations", "duration"])
    .map((d) => Number.parseInt(d, 10))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 90)

  const maxPriceRaw = readClientSingleParam(rawParams, [
    "maxPricePkr",
    "maxPrice",
  ])
  const maxPriceNum = maxPriceRaw ? Number.parseInt(maxPriceRaw, 10) : NaN
  const pageNum = Number.parseInt(
    readClientSingleParam(rawParams, ["page"]) ?? "1",
    10
  )
  const pageSizeNum = Number.parseInt(
    readClientSingleParam(rawParams, ["pageSize"]) ?? "20",
    10
  )

  return {
    departureCities: readClientParamArray(rawParams, [
      "departureCities",
      "city",
      "cities",
    ]).map((c) => {
      const gw = resolveAnyPakistanGatewayCity(c)
      return gw ? gw.airportCode : c.toUpperCase()
    }),
    dateWindow: readClientSingleParam(rawParams, ["dateWindow", "date"]),
    departureDateFrom: readClientSingleParam(rawParams, [
      "departureDateFrom",
      "from",
    ]),
    departureDateTo: readClientSingleParam(rawParams, [
      "departureDateTo",
      "to",
    ]),
    roomType: VALID_UMRAH_ROOMS.has(roomRaw) ? roomRaw : "any",
    makkahDistanceBands: makkahBands,
    makkahRoads: readClientParamArray(rawParams, ["makkahRoads", "makkahRoad"]),
    makkahHotels: readClientParamArray(rawParams, [
      "makkahHotels",
      "makkahHotel",
    ]),
    madinahDistanceBands: madinahBands,
    madinahRoads: readClientParamArray(rawParams, [
      "madinahRoads",
      "madinahRoad",
    ]),
    madinahHotels: readClientParamArray(rawParams, [
      "madinahHotels",
      "madinahHotel",
    ]),
    airlines: readClientParamArray(rawParams, ["airlines", "airline"]).map(
      (a) => a.toUpperCase()
    ),
    arrivalAirports: readClientParamArray(rawParams, [
      "arrivalAirports",
      "arrival",
    ]).map((a) => a.toUpperCase()),
    departureTimes: depTimes,
    durations,
    packageMode:
      modeRaw === "with_flight" || modeRaw === "land_only" ? modeRaw : "all",
    hotelSearch: readClientSingleParam(rawParams, ["hotelSearch", "q"]) ?? "",
    maxPricePkr:
      Number.isFinite(maxPriceNum) && maxPriceNum > 0 ? maxPriceNum : null,
    sort: VALID_UMRAH_SORTS.has(sortRaw) ? sortRaw : "date_asc",
    page: Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : 1,
    pageSize:
      Number.isFinite(pageSizeNum) && pageSizeNum >= 1
        ? Math.min(200, pageSizeNum)
        : 20,
  }
}

function searchParamsToRecord(
  sp: Pick<URLSearchParams, "forEach">
): Record<string, string | string[] | undefined> {
  const record: Record<string, string | string[] | undefined> = {}
  sp.forEach((value, key) => {
    const existing = record[key]
    if (existing === undefined) {
      record[key] = value
    } else if (Array.isArray(existing)) {
      existing.push(value)
    } else {
      record[key] = [existing, value]
    }
  })
  return record
}

function hasAnyParamKey(
  raw: Record<string, string | string[] | undefined>,
  keys: readonly string[]
): boolean {
  return keys.some((k) => raw[k] !== undefined)
}

function areStringArraysEqual(
  a: ReadonlyArray<string>,
  b: ReadonlyArray<string>
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function areNumberArraysEqual(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function areBoardFiltersEqualExceptPage(
  a: UmrahBoardFilterInput,
  b: UmrahBoardFilterInput
): boolean {
  return (
    a.dateWindow === b.dateWindow &&
    a.departureDateFrom === b.departureDateFrom &&
    a.departureDateTo === b.departureDateTo &&
    a.roomType === b.roomType &&
    a.packageMode === b.packageMode &&
    a.hotelSearch === b.hotelSearch &&
    a.maxPricePkr === b.maxPricePkr &&
    a.sort === b.sort &&
    a.pageSize === b.pageSize &&
    areStringArraysEqual(a.departureCities, b.departureCities) &&
    areStringArraysEqual(a.makkahDistanceBands, b.makkahDistanceBands) &&
    areStringArraysEqual(a.makkahRoads, b.makkahRoads) &&
    areStringArraysEqual(a.makkahHotels, b.makkahHotels) &&
    areStringArraysEqual(a.madinahDistanceBands, b.madinahDistanceBands) &&
    areStringArraysEqual(a.madinahRoads, b.madinahRoads) &&
    areStringArraysEqual(a.madinahHotels, b.madinahHotels) &&
    areStringArraysEqual(a.airlines, b.airlines) &&
    areStringArraysEqual(a.arrivalAirports, b.arrivalAirports) &&
    areStringArraysEqual(a.departureTimes, b.departureTimes) &&
    areNumberArraysEqual(a.durations, b.durations)
  )
}

function areBoardFiltersEqual(
  a: UmrahBoardFilterInput,
  b: UmrahBoardFilterInput
): boolean {
  return a.page === b.page && areBoardFiltersEqualExceptPage(a, b)
}

function isUmrahBoardResultDto(val: unknown): val is UmrahBoardResultDto {
  if (!val || typeof val !== "object") return false
  const rec = val as Record<string, unknown>
  return (
    Array.isArray(rec.flights) &&
    Array.isArray(rec.dateStrip) &&
    typeof rec.totalFlights === "number" &&
    typeof rec.totalAllFlights === "number"
  )
}

function extractBoardResult(rawJson: unknown): UmrahBoardResultDto | null {
  if (isUmrahBoardResultDto(rawJson)) return rawJson
  if (rawJson && typeof rawJson === "object" && "board" in rawJson) {
    const wrapped = (rawJson as { board?: unknown }).board
    if (isUmrahBoardResultDto(wrapped)) return wrapped
  }
  return null
}

export function filterAndSortBoardFlights(
  initialBoard: UmrahBoardResultDto,
  initialFilters: UmrahBoardFilterInput,
  activeFilters: UmrahBoardFilterInput
): {
  flights: PublicFlightGroupCardDto[]
  totalFlights: number
  totalPages: number
  hasMore: boolean
} {
  if (areBoardFiltersEqual(activeFilters, initialFilters)) {
    return {
      flights: initialBoard.flights,
      totalFlights: initialBoard.totalFlights,
      totalPages: Math.max(
        1,
        Math.ceil(
          initialBoard.totalFlights / Math.max(1, initialBoard.pageSize)
        )
      ),
      hasMore: initialBoard.hasMore,
    }
  }

  if (
    areBoardFiltersEqualExceptPage(activeFilters, initialFilters) &&
    initialBoard.totalFlights > initialBoard.flights.length &&
    activeFilters.page > 1
  ) {
    const pageSize = Math.max(1, activeFilters.pageSize || 20)
    const totalPages = Math.max(
      1,
      Math.ceil(initialBoard.totalFlights / pageSize)
    )
    return {
      flights: [],
      totalFlights: initialBoard.totalFlights,
      totalPages,
      hasMore: activeFilters.page < totalPages,
    }
  }

  const normalizedQuery = activeFilters.hotelSearch.trim().toLowerCase()
  const makkahRoadsLower = new Set(
    activeFilters.makkahRoads.map((r) => r.trim().toLowerCase())
  )
  const makkahHotelsLower = new Set(
    activeFilters.makkahHotels.map((h) => h.trim().toLowerCase())
  )
  const madinahRoadsLower = new Set(
    activeFilters.madinahRoads.map((r) => r.trim().toLowerCase())
  )
  const madinahHotelsLower = new Set(
    activeFilters.madinahHotels.map((h) => h.trim().toLowerCase())
  )

  const matched: PublicFlightGroupCardDto[] = []
  for (const flight of initialBoard.flights) {
    if (
      activeFilters.departureCities.length > 0 &&
      !activeFilters.departureCities.includes(flight.gatewayCode.toUpperCase())
    ) {
      continue
    }
    if (
      activeFilters.packageMode !== "all" &&
      flight.packageMode !== activeFilters.packageMode
    ) {
      continue
    }
    // satisfies AC-7: match YYYY-MM month windows and date ranges identically to server engine
    if (activeFilters.dateWindow) {
      const win = activeFilters.dateWindow.trim()
      const depDate = flight.outboundDate ?? ""
      const keyPipe = `${depDate}|${flight.returnDate ?? ""}`
      const keyColons = `${depDate}::${flight.returnDate ?? ""}`
      const isMonthMatch =
        /^\d{4}-\d{2}$/.test(win) && depDate.startsWith(`${win}-`)
      const dateMatch =
        isMonthMatch ||
        depDate === win ||
        keyPipe === win ||
        keyColons === win ||
        (/^\d{4}-\d{2}-\d{2}/.test(win) && depDate === win.slice(0, 10))
      if (!dateMatch) continue
    }
    if (
      activeFilters.departureDateFrom &&
      (!flight.outboundDate ||
        flight.outboundDate < activeFilters.departureDateFrom)
    ) {
      continue
    }
    if (
      activeFilters.departureDateTo &&
      (!flight.outboundDate ||
        flight.outboundDate > activeFilters.departureDateTo)
    ) {
      continue
    }
    if (activeFilters.airlines.length > 0) {
      const iata = (flight.airlineIataCode ?? "").toUpperCase()
      const name = (flight.airlineName ?? "").toUpperCase()
      if (
        !activeFilters.airlines.includes(iata) &&
        !activeFilters.airlines.includes(name)
      ) {
        continue
      }
    }
    if (
      activeFilters.arrivalAirports.length > 0 &&
      !activeFilters.arrivalAirports.includes(
        (flight.arrivalAirportCode ?? "").toUpperCase()
      )
    ) {
      continue
    }
    if (
      activeFilters.departureTimes.length > 0 &&
      (!flight.outboundTimeWindow ||
        !activeFilters.departureTimes.includes(flight.outboundTimeWindow))
    ) {
      continue
    }
    if (
      activeFilters.durations.length > 0 &&
      !activeFilters.durations.includes(flight.durationDays)
    ) {
      continue
    }

    const opt = flight.previewOption
    if (opt) {
      if (
        activeFilters.makkahDistanceBands.length > 0 &&
        !activeFilters.makkahDistanceBands.includes(opt.makkahDistanceBand)
      ) {
        continue
      }
      if (
        makkahRoadsLower.size > 0 &&
        (!opt.makkahRoad ||
          !makkahRoadsLower.has(opt.makkahRoad.trim().toLowerCase()))
      ) {
        continue
      }
      if (
        makkahHotelsLower.size > 0 &&
        !makkahHotelsLower.has(opt.makkahHotelName.trim().toLowerCase())
      ) {
        continue
      }
      if (
        activeFilters.madinahDistanceBands.length > 0 &&
        (!opt.madinahDistanceBand ||
          !activeFilters.madinahDistanceBands.includes(opt.madinahDistanceBand))
      ) {
        continue
      }
      if (
        madinahRoadsLower.size > 0 &&
        (!opt.madinahRoad ||
          !madinahRoadsLower.has(opt.madinahRoad.trim().toLowerCase()))
      ) {
        continue
      }
      if (
        madinahHotelsLower.size > 0 &&
        (!opt.madinahHotelName ||
          !madinahHotelsLower.has(opt.madinahHotelName.trim().toLowerCase()))
      ) {
        continue
      }
    }

    if (normalizedQuery) {
      const hay = [
        flight.title,
        flight.airlineName ?? "",
        flight.gatewayCityName,
        opt?.makkahHotelName ?? "",
        opt?.makkahRoad ?? "",
        opt?.madinahHotelName ?? "",
        opt?.madinahRoad ?? "",
      ]
        .join(" ")
        .toLowerCase()
      if (!hay.includes(normalizedQuery)) {
        continue
      }
    }

    let projectedCard = flight
    if (activeFilters.roomType !== "any") {
      if (!opt) {
        continue
      }
      const roomPkr = getRoomPrice(opt, activeFilters.roomType)
      if (roomPkr <= 0) {
        continue
      }
      projectedCard = {
        ...flight,
        lowestMatchingPkr: roomPkr,
        lowestMatchingRoomType: activeFilters.roomType,
      }
    }

    if (
      activeFilters.maxPricePkr &&
      activeFilters.maxPricePkr > 0 &&
      (projectedCard.lowestMatchingPkr === null ||
        projectedCard.lowestMatchingPkr <= 0 ||
        projectedCard.lowestMatchingPkr > activeFilters.maxPricePkr)
    ) {
      continue
    }

    matched.push(projectedCard)
  }

  matched.sort((a, b) => {
    if (activeFilters.sort === "price_asc") {
      const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
      const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb
    } else if (activeFilters.sort === "distance_asc") {
      const da = a.closestMakkahMeters ?? Number.MAX_SAFE_INTEGER
      const db = b.closestMakkahMeters ?? Number.MAX_SAFE_INTEGER
      if (da !== db) return da - db
    } else if (activeFilters.sort === "duration_asc") {
      if (a.durationDays !== b.durationDays) {
        return a.durationDays - b.durationDays
      }
    } else {
      const cmp = compareAsciiAsc(
        a.outboundDate ?? "9999-12-31",
        b.outboundDate ?? "9999-12-31"
      )
      if (cmp !== 0) return cmp
    }

    const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return compareAsciiAsc(
      a.outboundDate ?? "9999-12-31",
      b.outboundDate ?? "9999-12-31"
    )
  })

  const pageSize = Math.max(1, activeFilters.pageSize || 20)
  const totalFlights = matched.length
  const totalPages = Math.max(1, Math.ceil(totalFlights / pageSize))
  const safePage = Math.min(Math.max(1, activeFilters.page), totalPages)
  const start = (safePage - 1) * pageSize
  const pagedFlights = matched.slice(start, start + pageSize)

  return {
    flights: pagedFlights,
    totalFlights,
    totalPages,
    hasMore: start + pagedFlights.length < totalFlights,
  }
}

export interface UmrahFlightBoardPresetWindow {
  key: string
  label: string
  sublabel?: string
  departureDateFrom: string | null
  departureDateTo: string | null
}

function UmrahBoardUrlHydrator({
  baseFilters,
  lockedGatewayCode,
  lockedDurations,
  presetDateWindows,
  lastSyncedQsRef,
  onHydrate,
}: {
  baseFilters: UmrahBoardFilterInput
  lockedGatewayCode?: string
  lockedDurations?: ReadonlyArray<number>
  presetDateWindows?: ReadonlyArray<UmrahFlightBoardPresetWindow>
  lastSyncedQsRef: React.RefObject<string | null>
  onHydrate: (hydrated: UmrahBoardFilterInput) => void
}): null {
  const searchParams = useSearchParams()
  const serialized = searchParams?.toString() ?? ""
  const didHydrateInitialRef = useRef(false)
  const lastHandledExternalQsRef = useRef<string | null>(null)
  const lockedDurationsKey = normalizeLockedDurations(lockedDurations).join(",")
  const normalizedLockedDurations = useMemo(
    () =>
      lockedDurationsKey
        ? lockedDurationsKey.split(",").map((v) => Number.parseInt(v, 10))
        : [],
    [lockedDurationsKey]
  )
  const hasLockedDurations = normalizedLockedDurations.length > 0

  useEffect(() => {
    const wasHydrated = didHydrateInitialRef.current
    const windowQs =
      !wasHydrated && typeof window !== "undefined"
        ? window.location.search.replace(/^\?/, "")
        : ""
    const effectiveQs = serialized || windowQs

    if (
      wasHydrated &&
      (effectiveQs === lastSyncedQsRef.current ||
        effectiveQs === lastHandledExternalQsRef.current)
    ) {
      return
    }
    didHydrateInitialRef.current = true
    lastHandledExternalQsRef.current = effectiveQs

    const effectiveParams = serialized
      ? searchParams
      : new URLSearchParams(effectiveQs)
    const rawRecord = effectiveParams
      ? searchParamsToRecord(effectiveParams)
      : {}
    if (!effectiveQs || !hasAnyParamKey(rawRecord, BOARD_URL_PARAM_KEYS)) {
      if (wasHydrated && lastSyncedQsRef.current) {
        onHydrate(
          hasLockedDurations
            ? { ...baseFilters, durations: [...normalizedLockedDurations] }
            : baseFilters
        )
      }
      return
    }

    const parsed = parseUmrahBoardSearchParams(rawRecord)
    const hasExplicitDateRangeParam =
      hasAnyParamKey(rawRecord, ["departureDateFrom", "from"]) ||
      hasAnyParamKey(rawRecord, ["departureDateTo", "to"])
    const matchesPresetWindow = Boolean(
      hasExplicitDateRangeParam &&
      presetDateWindows?.some(
        (preset) =>
          (preset.departureDateFrom ?? null) ===
            (parsed.departureDateFrom ?? null) &&
          (preset.departureDateTo ?? null) === (parsed.departureDateTo ?? null)
      )
    )
    const resolvedDepartureDateFrom = matchesPresetWindow
      ? parsed.departureDateFrom
      : baseFilters.departureDateFrom
        ? parsed.departureDateFrom &&
          parsed.departureDateFrom > baseFilters.departureDateFrom
          ? parsed.departureDateFrom
          : baseFilters.departureDateFrom
        : hasAnyParamKey(rawRecord, ["departureDateFrom", "from"])
          ? parsed.departureDateFrom
          : baseFilters.departureDateFrom
    const resolvedDepartureDateTo = matchesPresetWindow
      ? parsed.departureDateTo
      : baseFilters.departureDateTo
        ? parsed.departureDateTo &&
          parsed.departureDateTo < baseFilters.departureDateTo
          ? parsed.departureDateTo
          : baseFilters.departureDateTo
        : hasAnyParamKey(rawRecord, ["departureDateTo", "to"])
          ? parsed.departureDateTo
          : baseFilters.departureDateTo

    const hydrated: UmrahBoardFilterInput = {
      departureCities: lockedGatewayCode
        ? [lockedGatewayCode]
        : hasAnyParamKey(rawRecord, ["departureCities", "city", "cities"])
          ? parsed.departureCities
          : baseFilters.departureCities,
      dateWindow: hasAnyParamKey(rawRecord, ["dateWindow", "date"])
        ? parsed.dateWindow
        : baseFilters.dateWindow,
      departureDateFrom: resolvedDepartureDateFrom,
      departureDateTo: resolvedDepartureDateTo,
      roomType: hasAnyParamKey(rawRecord, ["roomType", "room"])
        ? parsed.roomType
        : baseFilters.roomType,
      makkahDistanceBands: hasAnyParamKey(rawRecord, [
        "makkahDistanceBands",
        "makkahBand",
      ])
        ? parsed.makkahDistanceBands
        : baseFilters.makkahDistanceBands,
      makkahRoads: hasAnyParamKey(rawRecord, ["makkahRoads", "makkahRoad"])
        ? parsed.makkahRoads
        : baseFilters.makkahRoads,
      makkahHotels: hasAnyParamKey(rawRecord, ["makkahHotels", "makkahHotel"])
        ? parsed.makkahHotels
        : baseFilters.makkahHotels,
      madinahDistanceBands: hasAnyParamKey(rawRecord, [
        "madinahDistanceBands",
        "madinahBand",
      ])
        ? parsed.madinahDistanceBands
        : baseFilters.madinahDistanceBands,
      madinahRoads: hasAnyParamKey(rawRecord, ["madinahRoads", "madinahRoad"])
        ? parsed.madinahRoads
        : baseFilters.madinahRoads,
      madinahHotels: hasAnyParamKey(rawRecord, [
        "madinahHotels",
        "madinahHotel",
      ])
        ? parsed.madinahHotels
        : baseFilters.madinahHotels,
      airlines: hasAnyParamKey(rawRecord, ["airlines", "airline"])
        ? parsed.airlines
        : baseFilters.airlines,
      arrivalAirports: hasAnyParamKey(rawRecord, ["arrivalAirports", "arrival"])
        ? parsed.arrivalAirports
        : baseFilters.arrivalAirports,
      departureTimes: hasAnyParamKey(rawRecord, ["departureTimes", "time"])
        ? parsed.departureTimes
        : baseFilters.departureTimes,
      durations: hasLockedDurations
        ? [...normalizedLockedDurations]
        : baseFilters.durations.length > 0
          ? baseFilters.durations
          : hasAnyParamKey(rawRecord, ["durations", "duration"])
            ? parsed.durations
            : baseFilters.durations,
      packageMode: hasAnyParamKey(rawRecord, ["packageMode", "mode"])
        ? parsed.packageMode
        : baseFilters.packageMode,
      hotelSearch: hasAnyParamKey(rawRecord, ["hotelSearch", "q"])
        ? parsed.hotelSearch
        : baseFilters.hotelSearch,
      maxPricePkr: hasAnyParamKey(rawRecord, ["maxPricePkr", "maxPrice"])
        ? parsed.maxPricePkr
        : baseFilters.maxPricePkr,
      sort: hasAnyParamKey(rawRecord, ["sort"])
        ? parsed.sort
        : baseFilters.sort,
      page: hasAnyParamKey(rawRecord, ["page"])
        ? parsed.page
        : baseFilters.page,
      pageSize: hasAnyParamKey(rawRecord, ["pageSize"])
        ? parsed.pageSize
        : baseFilters.pageSize,
    }

    onHydrate(hydrated)
  }, [
    baseFilters,
    hasLockedDurations,
    lastSyncedQsRef,
    lockedGatewayCode,
    normalizedLockedDurations,
    onHydrate,
    presetDateWindows,
    searchParams,
    serialized,
  ])

  return null
}

export function createDefaultUmrahBoardFilters(
  hotelSearch = ""
): UmrahBoardFilterInput {
  return {
    departureCities: [],
    dateWindow: null,
    departureDateFrom: null,
    departureDateTo: null,
    roomType: "any",
    makkahDistanceBands: [],
    makkahRoads: [],
    makkahHotels: [],
    madinahDistanceBands: [],
    madinahRoads: [],
    madinahHotels: [],
    airlines: [],
    arrivalAirports: [],
    departureTimes: [],
    durations: [],
    packageMode: "all",
    hotelSearch,
    maxPricePkr: null,
    sort: "price_asc",
    page: 1,
    pageSize: 20,
  }
}

export interface UmrahFlightBoardCardProps {
  flight: PublicFlightGroupCardDto
  isExpanded: boolean
  onToggleExpand: (flight: PublicFlightGroupCardDto) => void
  filters: UmrahBoardFilterInput
  agencyWhatsapp: string
  onOpenBookingDrawer: (
    flight: PublicFlightGroupCardDto,
    option: PublicFlightHotelOptionDto,
    room?: UmrahRoomOccupancyKey
  ) => void
}

export function UmrahFlightBoardCard({
  flight,
  isExpanded,
  onToggleExpand,
  filters,
  agencyWhatsapp,
  onOpenBookingDrawer,
}: UmrahFlightBoardCardProps): React.ReactElement {
  const flightKey = flight.departureId ?? flight.packageId
  const isLandOnly = flight.packageMode === "land_only"
  const isSoldOut =
    !isLandOnly &&
    (flight.departureStatus === "sold_out" || flight.seatsRemaining <= 0)
  const carrierDisplayName = isLandOnly
    ? "Land-Only Arrangement"
    : formatAirlineShortName(flight.airlineName, flight.airlineIataCode)
  const safeAirlineIata = sanitizeAirlineIataBadge(
    flight.airlineIataCode,
    carrierDisplayName
  )
  const outboundArrival = formatArrivalTimeDisplay(
    flight.outboundArrivalTime,
    flight.outboundArrivesNextDay
  )
  const returnArrival = formatArrivalTimeDisplay(
    flight.returnArrivalTime,
    flight.returnArrivesNextDay
  )
  const hasScopedGifts = Boolean(flight.hasOptionScopedGiftedInclusions)
  const serviceInclusions = [
    flight.includesVisa ? "Saudi E-Visa" : null,
    flight.includesTransport ? "Ground Transfers" : null,
    !hasScopedGifts && flight.includesZiyarat ? "Ziyarat" : null,
  ].filter((item): item is string => Boolean(item))
  const giftedInclusions = hasScopedGifts
    ? []
    : (flight.giftedInclusions ?? [])
        .map((item) => item.trim())
        .filter(Boolean)
  const combinedInclusions = [
    ...serviceInclusions.map((label) => ({
      key: `svc:${label}`,
      label,
      isGift: false,
    })),
    ...(hasScopedGifts
      ? [
          {
            key: "gift:scoped",
            label: "Free Ziyarat on select hotels",
            isGift: true,
          },
        ]
      : giftedInclusions.map((label) => ({
          key: `gift:${label}`,
          label,
          isGift: true,
        }))),
  ]
  const visibleInclusions = combinedInclusions.slice(0, 3)
  const extraInclusionCount = Math.max(0, combinedInclusions.length - 3)
  const outboundDepTrimmed = (flight.outboundDepartureTime ?? "").trim()
  const hasOutboundDepTime = Boolean(
    outboundDepTrimmed && !/^tba$/i.test(outboundDepTrimmed)
  )
  const returnDepTrimmed = (flight.returnDepartureTime ?? "").trim()
  const hasReturnDepTime = Boolean(
    returnDepTrimmed && !/^tba$/i.test(returnDepTrimmed)
  )
  const previewOption = flight.previewOption
  const previewMakkahStars =
    previewOption &&
    typeof previewOption.makkahStars === "number" &&
    previewOption.makkahStars >= 1
      ? previewOption.makkahStars
      : null
  const previewMakkahDistance = previewOption
    ? formatPublicHotelDistanceLabel(previewOption.makkahDistanceLabel)
    : null
  const flightStopInfo = formatFlightStopSummary({
    isDirect: flight.isDirect,
    stopsCount: flight.stopsCount,
    viaAirportCode: flight.viaAirportCode,
    segments: flight.segments,
  })
  const orderedStay = resolveOrderedHaramainStayDisplay({
    arrivalAirportCode: flight.arrivalAirportCode,
    citySequence: flight.citySequence,
    stays: previewOption?.stays,
    makkahNights: previewOption?.makkahNights ?? flight.makkahNights,
    madinahNights: previewOption?.madinahNights ?? flight.madinahNights,
    packageMode: flight.packageMode,
  })
  const previewWinningRoom =
    filters.roomType !== "any"
      ? filters.roomType
      : (previewOption?.lowestPositiveRoomType ??
        flight.lowestMatchingRoomType ??
        "quad")
  const previewWinnerInfantPkr =
    previewOption?.tierWinners?.[previewWinningRoom]?.infantPricePkr
  const displayInfantPricePkr =
    typeof previewWinnerInfantPkr === "number" && previewWinnerInfantPkr > 0
      ? previewWinnerInfantPkr
      : typeof previewOption?.infantPricePkr === "number" &&
          previewOption.infantPricePkr > 0
        ? previewOption.infantPricePkr
        : flight.infantPricePkr

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/40 motion-reduce:transition-none">
      {/* 3-Column Flight Card (Horizontal from md/tablet upward) */}
      <div className="grid grid-cols-1 items-center gap-4 p-4 sm:p-5 md:grid-cols-12">
        {/* Col 1: Airline & Seats */}
        <div className="flex items-start gap-3 md:col-span-3">
          {isLandOnly ? (
            <div className="flex h-10 w-16 shrink-0 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
              <Building2 className="size-4" aria-hidden="true" />
            </div>
          ) : (
            <AirlineLogo
              iataCode={safeAirlineIata}
              airlineName={carrierDisplayName}
              logoUrl={flight.airlineLogoUrl}
              size="md"
            />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-semibold text-foreground">
              {carrierDisplayName}
            </span>
            <span className="truncate font-mono text-xs text-muted-foreground tabular-nums">
              {isLandOnly
                ? `${flight.durationDays} Days Ground Stay`
                : [flight.outboundFlightNumber, flight.returnFlightNumber]
                    .filter(Boolean)
                    .join(" / ") || flight.sectorSummary}
            </span>
            {isLandOnly ? (
              <span className="text-xs font-semibold text-primary">
                Flexible Land-Only
              </span>
            ) : isSoldOut ? (
              <span className="text-xs font-semibold text-status-danger">
                Sold out
              </span>
            ) : (
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums",
                  flight.seatsRemaining <= 5
                    ? "text-status-danger"
                    : "text-status-success"
                )}
              >
                {flight.seatsRemaining}{" "}
                {flight.seatsRemaining === 1 ? "seat" : "seats"} left
              </span>
            )}
          </div>
        </div>

        {/* Col 2: Outbound + Return Timeline OR Land-Only Stay Summary */}
        <div className="flex min-w-0 flex-col gap-2.5 md:col-span-6">
          {!isLandOnly ? (
            <>
              {/* Outbound Row */}
              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-3">
                <div className="flex min-w-[72px] flex-col sm:min-w-[90px]">
                  {hasOutboundDepTime ? (
                    <span className="font-mono text-base font-bold text-foreground tabular-nums">
                      {outboundDepTrimmed}
                    </span>
                  ) : (
                    <span className="max-w-[105px] text-xs leading-snug font-medium text-muted-foreground sm:max-w-[140px]">
                      {TIME_PENDING_LABEL}
                    </span>
                  )}
                  <span className="text-xs font-medium text-foreground">
                    {flight.gatewayCityName} (
                    <span className="font-mono">{flight.gatewayCode}</span>)
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDisplayDate(flight.outboundDate, "Flexible")}
                  </span>
                </div>

                <div className="flex min-w-0 flex-col items-center gap-1 px-1 text-center">
                  <span
                    className={cn(
                      "text-xs font-medium",
                      !flightStopInfo.isDirect
                        ? "rounded-md border border-gold-border/60 bg-accent/60 px-1.5 py-0.5 font-mono font-semibold text-primary tabular-nums"
                        : "text-muted-foreground"
                    )}
                  >
                    {flightStopInfo.badgeLabel}
                  </span>
                  <div className="flex w-full items-center gap-1">
                    <span className="h-px flex-1 bg-border" />
                    <Plane
                      className="size-3 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  {orderedStay.startsInMadinah ? (
                    <span className="rounded bg-accent/60 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                      {orderedStay.sequencePill}
                    </span>
                  ) : null}
                  {flight.baggageAllowance ? (
                    <span className="inline-flex max-w-full items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                      <Luggage className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {flight.baggageAllowance}
                      </span>
                    </span>
                  ) : null}
                </div>

                <div className="flex min-w-[72px] flex-col items-end text-right sm:min-w-[90px]">
                  {outboundArrival.isPending ? (
                    <span className="max-w-[105px] text-xs leading-snug font-medium text-muted-foreground sm:max-w-[140px]">
                      {outboundArrival.timeText}
                    </span>
                  ) : (
                    <span className="font-mono text-base font-bold text-foreground tabular-nums">
                      {outboundArrival.timeText}
                      {outboundArrival.isNextDay ? (
                        <span className="ml-1 rounded bg-accent px-1 py-0.5 font-mono text-xs font-bold text-gold-text tabular-nums">
                          (+1)
                        </span>
                      ) : null}
                    </span>
                  )}
                  <span className="text-xs font-medium text-foreground">
                    {formatAirportLabel(flight.arrivalAirportCode)}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDisplayDate(
                      outboundArrival.isNextDay &&
                        flight.outboundDate &&
                        /^\d{4}-\d{2}-\d{2}$/.test(flight.outboundDate.trim())
                        ? addDays(flight.outboundDate.trim(), 1)
                        : flight.outboundDate,
                      "Flexible"
                    )}
                  </span>
                </div>
              </div>

              {/* Return Row */}
              {flight.returnDate ? (
                <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 border-t border-dashed border-border pt-2.5 sm:gap-3">
                  <div className="flex min-w-[72px] flex-col sm:min-w-[90px]">
                    {hasReturnDepTime ? (
                      <span className="font-mono text-base font-bold text-foreground tabular-nums">
                        {returnDepTrimmed}
                      </span>
                    ) : (
                      <span className="max-w-[105px] text-xs leading-snug font-medium text-muted-foreground sm:max-w-[140px]">
                        {TIME_PENDING_LABEL}
                      </span>
                    )}
                    <span className="text-xs font-medium text-foreground">
                      {formatAirportLabel(
                        flight.returnAirportCode ?? flight.arrivalAirportCode
                      )}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatDisplayDate(flight.returnDate, "Flexible")}
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-col items-center gap-1 px-1 text-center">
                    <span className="text-xs font-medium text-muted-foreground">
                      Return
                    </span>
                    <div className="flex w-full items-center gap-1">
                      <span className="h-px flex-1 bg-border" />
                      <Plane
                        className="size-3 shrink-0 rotate-180 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  </div>

                  <div className="flex min-w-[72px] flex-col items-end text-right sm:min-w-[90px]">
                    {returnArrival.isPending ? (
                      <span className="max-w-[105px] text-xs leading-snug font-medium text-muted-foreground sm:max-w-[140px]">
                        {returnArrival.timeText}
                      </span>
                    ) : (
                      <span className="font-mono text-base font-bold text-foreground tabular-nums">
                        {returnArrival.timeText}
                        {returnArrival.isNextDay ? (
                          <span className="ml-1 rounded bg-accent px-1 py-0.5 font-mono text-xs font-bold text-gold-text tabular-nums">
                            (+1)
                          </span>
                        ) : null}
                      </span>
                    )}
                    <span className="text-xs font-medium text-foreground">
                      {flight.gatewayCityName} (
                      <span className="font-mono">{flight.gatewayCode}</span>)
                    </span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatDisplayDate(
                        returnArrival.isNextDay &&
                          flight.returnDate &&
                          /^\d{4}-\d{2}-\d{2}$/.test(flight.returnDate.trim())
                          ? addDays(flight.returnDate.trim(), 1)
                          : flight.returnDate,
                        "Flexible"
                      )}
                    </span>
                  </div>
                </div>
              ) : null}

              {previewOption ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-dashed border-border pt-2 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">
                    {orderedStay.startsInMadinah &&
                    previewOption.madinahHotelName ? (
                      <>
                        <span className="font-medium text-foreground">
                          {formatHotelDisplayName(
                            previewOption.madinahHotelName
                          )}
                        </span>
                        {` & ${formatHotelDisplayName(previewOption.makkahHotelName)}`}
                      </>
                    ) : (
                      <>
                        <span className="font-medium text-foreground">
                          {formatHotelDisplayName(previewOption.makkahHotelName)}
                        </span>
                        {previewOption.madinahHotelName
                          ? ` & ${formatHotelDisplayName(
                              previewOption.madinahHotelName
                            )}`
                          : ""}
                      </>
                    )}
                  </span>
                  {previewMakkahStars !== null ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-xs font-semibold text-gold-text tabular-nums">
                      <Star
                        className="size-3 fill-current"
                        aria-hidden="true"
                      />
                      <span>
                        <span className="font-mono">{previewMakkahStars}</span>
                        -Star
                      </span>
                    </span>
                  ) : null}
                  {previewMakkahDistance ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-secondary/75 px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                      <MapPin
                        className="size-3 shrink-0 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>{previewMakkahDistance}</span>
                    </span>
                  ) : null}
                  {formatSplitStaySummary(previewOption.stays) ? (
                    <span className="inline-flex shrink-0 items-center rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                      {formatSplitStaySummary(previewOption.stays)}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-col gap-1.5 rounded-xl bg-secondary/55 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                {orderedStay.startsInMadinah ? (
                  <>
                    {flight.madinahNights > 0 ? (
                      <span className="text-primary tabular-nums">
                        {flight.madinahNights}N Madinah
                      </span>
                    ) : null}
                    <span className="text-primary tabular-nums">
                      {flight.makkahNights}N Makkah
                    </span>
                  </>
                ) : (
                  <>
                    <span className="text-primary tabular-nums">
                      {flight.makkahNights}N Makkah
                    </span>
                    {flight.madinahNights > 0 ? (
                      <span className="text-primary tabular-nums">
                        {flight.madinahNights}N Madinah
                      </span>
                    ) : null}
                  </>
                )}
                <span className="text-muted-foreground">
                  {serviceInclusions.length > 0
                    ? serviceInclusions.join(" & ")
                    : "Hotels Only (Flexible Arrival)"}
                </span>
              </div>
              {previewOption ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                  <span className="min-w-0 truncate">
                    From{" "}
                    {orderedStay.startsInMadinah &&
                    previewOption.madinahHotelName ? (
                      <>
                        <span className="font-medium text-foreground">
                          {formatHotelDisplayName(
                            previewOption.madinahHotelName
                          )}
                        </span>
                        {` & ${formatHotelDisplayName(previewOption.makkahHotelName)}`}
                      </>
                    ) : (
                      <>
                        <span className="font-medium text-foreground">
                          {formatHotelDisplayName(previewOption.makkahHotelName)}
                        </span>
                        {previewOption.madinahHotelName
                          ? ` & ${formatHotelDisplayName(
                              previewOption.madinahHotelName
                            )}`
                          : ""}
                      </>
                    )}
                  </span>
                  {previewMakkahStars !== null ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-background px-1.5 py-0.5 text-xs font-semibold text-gold-text tabular-nums">
                      <Star
                        className="size-3 fill-current"
                        aria-hidden="true"
                      />
                      <span>
                        <span className="font-mono">{previewMakkahStars}</span>
                        -Star
                      </span>
                    </span>
                  ) : null}
                  {previewMakkahDistance ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-background px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                      <MapPin
                        className="size-3 shrink-0 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>{previewMakkahDistance}</span>
                    </span>
                  ) : null}
                  {formatSplitStaySummary(previewOption.stays) ? (
                    <span className="inline-flex shrink-0 items-center rounded bg-background px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                      {formatSplitStaySummary(previewOption.stays)}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {visibleInclusions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleInclusions.map((item) =>
                item.isGift ? (
                  <span
                    key={item.key}
                    className="inline-flex items-center gap-1 rounded-md border border-gold-border/60 bg-accent/65 px-2 py-0.5 text-xs font-semibold text-primary"
                  >
                    <Gift
                      className="size-3 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </span>
                ) : (
                  <span
                    key={item.key}
                    className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-foreground"
                  >
                    {item.label}
                  </span>
                )
              )}
              {extraInclusionCount > 0 ? (
                <span className="rounded-md bg-secondary/75 px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
                  +{extraInclusionCount} more
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Col 3: Lowest PKR Fare + View Hotel Options */}
        <div className="flex flex-col justify-between gap-2 border-t border-border pt-3 md:col-span-3 md:items-end md:border-t-0 md:border-l md:pt-0 md:pl-4 md:text-right">
          <div className="flex flex-col md:items-end">
            {flight.lowestMatchingPkr !== null &&
            flight.lowestMatchingPkr > 0 ? (
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-muted-foreground">from</span>
                <span className="text-xl font-bold text-primary tabular-nums">
                  {formatPkr(flight.lowestMatchingPkr)}
                </span>
              </div>
            ) : (
              <span className="text-base font-bold text-gold-text">
                On Request
              </span>
            )}
            <span className="text-xs text-muted-foreground tabular-nums">
              per adult, {flight.durationDays} days
              {flight.lowestMatchingRoomType
                ? ` (${flight.lowestMatchingRoomType})`
                : ""}
            </span>
            <span className="text-xs font-medium text-gold-text tabular-nums">
              {displayInfantPricePkr > 0
                ? `Infant ${formatPkr(displayInfantPricePkr)}`
                : "Infant on request"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:justify-end">
            <Button
              type="button"
              variant={isExpanded ? "outline" : "default"}
              aria-expanded={isExpanded}
              onClick={() => onToggleExpand(flight)}
              className={cn(
                "min-h-10 rounded-xl px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                isExpanded
                  ? "border-primary/30 bg-secondary text-primary hover:bg-secondary/80"
                  : "bg-primary text-primary-foreground hover:bg-primary/90"
              )}
            >
              <span>
                {isExpanded ? "Hide Hotel Options" : "View Hotel Options"}
              </span>
              {isExpanded ? (
                <ChevronUp data-icon="inline-end" aria-hidden="true" />
              ) : (
                <ChevronDown data-icon="inline-end" aria-hidden="true" />
              )}
            </Button>

            <Link
              href={`/umrah-packages/${flight.slug}`}
              rel={
                isEphemeralDateHashPackageSlug(flight.slug)
                  ? "nofollow"
                  : undefined
              }
              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
            >
              <span>Details</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      {/* Inline Expandable Hotel-Combination Matrix (`@tanstack/react-query` cached) */}
      {isExpanded ? (
        <ExpandedFlightMatrixPanel
          key={flightKey}
          flight={flight}
          filters={filters}
          agencyWhatsapp={agencyWhatsapp}
          onOpenBookingDrawer={onOpenBookingDrawer}
        />
      ) : null}
    </article>
  )
}

export interface UmrahFlightBoardProps {
  initialBoard: UmrahBoardResultDto
  initialFilters: UmrahBoardFilterInput
  agencyWhatsapp: string
  lockedGatewayCode?: string
  lockedGatewayName?: string
  lockedDurations?: ReadonlyArray<number>
  basePath?: string
  presetDateWindows?: ReadonlyArray<UmrahFlightBoardPresetWindow>
}

export function UmrahFlightBoard({
  initialBoard,
  initialFilters,
  agencyWhatsapp,
  lockedGatewayCode,
  lockedGatewayName,
  lockedDurations,
  basePath = "/umrah-packages",
  presetDateWindows,
}: UmrahFlightBoardProps): React.ReactElement {
  const [isPending, startTransition] = useTransition()
  const lastSyncedQsRef = useRef<string | null>(null)

  const lockedDurationsKey = normalizeLockedDurations(lockedDurations).join(",")
  const normalizedLockedDurations = useMemo(
    () =>
      lockedDurationsKey
        ? lockedDurationsKey.split(",").map((v) => Number.parseInt(v, 10))
        : [],
    [lockedDurationsKey]
  )
  const hasLockedDurations = normalizedLockedDurations.length > 0

  const effectiveInitialFilters = useMemo<UmrahBoardFilterInput>(
    () =>
      hasLockedDurations
        ? { ...initialFilters, durations: normalizedLockedDurations }
        : initialFilters,
    [hasLockedDurations, initialFilters, normalizedLockedDurations]
  )

  const baseRouteKey = useMemo(
    () =>
      `${basePath}|${lockedGatewayCode ?? ""}|${lockedDurationsKey}|${serializeBoardFiltersToQueryString(
        effectiveInitialFilters,
        lockedGatewayCode,
        hasLockedDurations ? normalizedLockedDurations : undefined
      )}`,
    [
      basePath,
      effectiveInitialFilters,
      hasLockedDurations,
      lockedDurationsKey,
      lockedGatewayCode,
      normalizedLockedDurations,
    ]
  )

  const [filterState, setFilterState] = useState<{
    baseKey: string
    filters: UmrahBoardFilterInput
  }>(() => ({
    baseKey: baseRouteKey,
    filters: effectiveInitialFilters,
  }))
  const rawFilters =
    filterState.baseKey === baseRouteKey
      ? filterState.filters
      : effectiveInitialFilters
  const filters = useMemo<UmrahBoardFilterInput>(
    () =>
      hasLockedDurations
        ? { ...rawFilters, durations: normalizedLockedDurations }
        : rawFilters,
    [hasLockedDurations, normalizedLockedDurations, rawFilters]
  )

  const [hotelInputState, setHotelInputState] = useState<{
    baseKey: string
    value: string
  }>(() => ({
    baseKey: baseRouteKey,
    value: initialFilters.hotelSearch,
  }))
  const hotelSearchInput =
    hotelInputState.baseKey === baseRouteKey
      ? hotelInputState.value
      : initialFilters.hotelSearch

  const setHotelSearchInput = useCallback(
    (value: string) => {
      setHotelInputState({ baseKey: baseRouteKey, value })
    },
    [baseRouteKey]
  )

  const deferredFilters = useDeferredValue(filters)

  const isDesktopCalendar = useIsDesktopCalendar()
  const todayPktIso = useMemo(() => getTodayPktIso(), [])
  const todayPktDate = useMemo(() => getTodayPktDate(), [])

  const [serverBoardState, setServerBoardState] = useState<{
    requestKey: string
    board: UmrahBoardResultDto
  } | null>(null)
  const [syncStatus, setSyncStatus] = useState<{
    requestKey: string
    state: "ready" | "error"
  }>({ requestKey: "", state: "ready" })

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  const dateStripRef = useRef<HTMLDivElement | null>(null)
  const [activeMonthKey, setActiveMonthKey] = useState<string | null>(null)
  const [calendarMonth, setCalendarMonth] = useState<Date | undefined>(
    undefined
  )
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [stripScrollState, setStripScrollState] = useState({
    left: false,
    right: false,
  })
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

  const buildPageHref = useCallback(
    (nextFilters: UmrahBoardFilterInput) => {
      const enforcedFilters = hasLockedDurations
        ? { ...nextFilters, durations: normalizedLockedDurations }
        : nextFilters
      const qs = serializeBoardFiltersToQueryString(
        enforcedFilters,
        lockedGatewayCode,
        hasLockedDurations ? normalizedLockedDurations : undefined
      )
      return qs ? `${basePath}?${qs}` : basePath
    },
    [basePath, hasLockedDurations, lockedGatewayCode, normalizedLockedDurations]
  )

  const pushFilterUpdate = useCallback(
    (nextFilters: UmrahBoardFilterInput) => {
      const enforcedFilters = hasLockedDurations
        ? { ...nextFilters, durations: normalizedLockedDurations }
        : nextFilters
      const qs = serializeBoardFiltersToQueryString(
        enforcedFilters,
        lockedGatewayCode,
        hasLockedDurations ? normalizedLockedDurations : undefined
      )
      const target = qs ? `${basePath}?${qs}` : basePath
      lastSyncedQsRef.current = qs
      if (
        typeof window !== "undefined" &&
        typeof window.history?.replaceState === "function"
      ) {
        window.history.replaceState(null, "", target)
      }
      startTransition(() => {
        setFilterState({ baseKey: baseRouteKey, filters: enforcedFilters })
      })
    },
    [
      basePath,
      baseRouteKey,
      hasLockedDurations,
      lockedGatewayCode,
      normalizedLockedDurations,
    ]
  )

  const handleHydrateFromUrl = useCallback(
    (hydrated: UmrahBoardFilterInput) => {
      const enforcedHydrated = hasLockedDurations
        ? { ...hydrated, durations: normalizedLockedDurations }
        : hydrated
      setHotelInputState({
        baseKey: baseRouteKey,
        value: enforcedHydrated.hotelSearch,
      })
      setActiveMonthKey(null)
      setCalendarMonth(undefined)
      startTransition(() => {
        setFilterState({ baseKey: baseRouteKey, filters: enforcedHydrated })
      })
    },
    [baseRouteKey, hasLockedDurations, normalizedLockedDurations]
  )

  const updateFilters = useCallback(
    (updater: (prev: UmrahBoardFilterInput) => UmrahBoardFilterInput) => {
      const updated = updater(filters)
      pushFilterUpdate({ ...updated, page: 1 })
    },
    [filters, pushFilterUpdate]
  )

  // Debounce hotelSearch input without triggering initial mount navigation
  useEffect(() => {
    const trimmedInput = hotelSearchInput.trim()
    const trimmedCurrent = filters.hotelSearch.trim()
    if (trimmedInput === trimmedCurrent) return

    const timer = window.setTimeout(() => {
      pushFilterUpdate({
        ...filters,
        hotelSearch: trimmedInput,
        page: 1,
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [hotelSearchInput, filters, pushFilterUpdate])

  const handleToggleExpandFlight = useCallback(
    (flight: PublicFlightGroupCardDto) => {
      const flightKey = flight.departureId ?? flight.packageId
      startTransition(() => {
        setExpandedFlightKey((prev) => (prev === flightKey ? null : flightKey))
      })
    },
    []
  )

  const needsFullInventorySync = useMemo(() => {
    if (
      deferredFilters.roomType !== "any" &&
      deferredFilters.roomType !== effectiveInitialFilters.roomType &&
      initialBoard.flights.some((f) => f.totalOptionsCount > 1)
    ) {
      return true
    }
    if (initialBoard.totalAllFlights <= initialBoard.flights.length) {
      return false
    }
    return (
      !areBoardFiltersEqual(deferredFilters, effectiveInitialFilters) ||
      deferredFilters.page > 1
    )
  }, [
    initialBoard.totalAllFlights,
    initialBoard.flights,
    deferredFilters,
    effectiveInitialFilters,
  ])

  const activeApiQueryString = useMemo(() => {
    const baseApiFilters: UmrahBoardFilterInput = hasLockedDurations
      ? { ...deferredFilters, durations: normalizedLockedDurations }
      : deferredFilters
    const apiFilters: UmrahBoardFilterInput =
      baseApiFilters.pageSize > 50 || baseApiFilters.pageSize < 1
        ? {
            ...baseApiFilters,
            pageSize: Math.min(50, Math.max(1, baseApiFilters.pageSize)),
          }
        : baseApiFilters
    return serializeBoardFiltersToQueryString(apiFilters)
  }, [deferredFilters, hasLockedDurations, normalizedLockedDurations])

  const activeSyncKey = `${baseRouteKey}::${activeApiQueryString}`

  // satisfies AC-7: fetch full paginated/filtered inventory on demand without extra SSR load calls
  useEffect(() => {
    if (!needsFullInventorySync) {
      return
    }
    if (
      serverBoardState?.requestKey === activeSyncKey ||
      (syncStatus.requestKey === activeSyncKey && syncStatus.state === "error")
    ) {
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const apiUrl = activeApiQueryString
        ? `/api/public/umrah-flights?${activeApiQueryString}`
        : "/api/public/umrah-flights"

      void fetch(apiUrl, {
        method: "GET",
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`)
          }
          const json: unknown = await res.json()
          const nextBoard = extractBoardResult(json)
          if (!nextBoard) {
            throw new Error("Invalid Umrah flight board payload")
          }
          if (!controller.signal.aborted) {
            setServerBoardState({
              requestKey: activeSyncKey,
              board: nextBoard,
            })
            setSyncStatus({
              requestKey: activeSyncKey,
              state: "ready",
            })
          }
        })
        .catch((err: unknown) => {
          if (
            controller.signal.aborted ||
            (err instanceof DOMException && err.name === "AbortError")
          ) {
            return
          }
          setSyncStatus({
            requestKey: activeSyncKey,
            state: "error",
          })
        })
    }, 40)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [
    needsFullInventorySync,
    activeSyncKey,
    activeApiQueryString,
    serverBoardState?.requestKey,
    syncStatus.requestKey,
    syncStatus.state,
  ])

  const activeServerBoard =
    needsFullInventorySync && serverBoardState?.requestKey === activeSyncKey
      ? serverBoardState.board
      : null

  const syncError =
    needsFullInventorySync &&
    syncStatus.requestKey === activeSyncKey &&
    syncStatus.state === "error"

  const isSyncPending =
    needsFullInventorySync && activeServerBoard === null && !syncError

  const optimisticBoard = useMemo(
    () =>
      filterAndSortBoardFlights(
        initialBoard,
        effectiveInitialFilters,
        deferredFilters
      ),
    [initialBoard, effectiveInitialFilters, deferredFilters]
  )

  const displayedBoard = useMemo(() => {
    if (activeServerBoard) {
      const pageSize = Math.max(1, activeServerBoard.pageSize || 20)
      return {
        flights: activeServerBoard.flights,
        totalFlights: activeServerBoard.totalFlights,
        totalPages: Math.max(
          1,
          Math.ceil(activeServerBoard.totalFlights / pageSize)
        ),
        hasMore: activeServerBoard.hasMore,
      }
    }
    return optimisticBoard
  }, [activeServerBoard, optimisticBoard])

  const activeTotalAllFlights =
    activeServerBoard?.totalAllFlights ?? initialBoard.totalAllFlights
  const isRouteScoped = Boolean(
    lockedGatewayCode ||
    hasLockedDurations ||
    effectiveInitialFilters.departureDateFrom ||
    effectiveInitialFilters.departureDateTo ||
    effectiveInitialFilters.durations.length > 0
  )
  const routeBaselineFlights = isRouteScoped
    ? initialBoard.totalFlights
    : activeTotalAllFlights

  const makkahHotelFacetItems = useMemo(
    () =>
      initialBoard.facets.makkahHotels.map((item) => ({
        ...item,
        label: formatHotelDisplayName(item.label),
      })),
    [initialBoard.facets.makkahHotels]
  )

  const madinahHotelFacetItems = useMemo(
    () =>
      initialBoard.facets.madinahHotels.map((item) => ({
        ...item,
        label: formatHotelDisplayName(item.label),
      })),
    [initialBoard.facets.madinahHotels]
  )

  const activeDateStripSource = activeServerBoard
    ? activeServerBoard.dateStrip
    : initialBoard.dateStrip

  const groupedDateStrip = useMemo(() => {
    const grouped = groupDateStripByDeparture(activeDateStripSource)
    if (!filters.departureDateFrom && !filters.departureDateTo) {
      return grouped
    }
    return grouped.filter((item) => {
      if (
        filters.departureDateFrom &&
        item.departureDate < filters.departureDateFrom
      ) {
        return false
      }
      if (
        filters.departureDateTo &&
        item.departureDate > filters.departureDateTo
      ) {
        return false
      }
      return true
    })
  }, [
    activeDateStripSource,
    filters.departureDateFrom,
    filters.departureDateTo,
  ])

  const nextAvailableIso = useMemo(
    () =>
      groupedDateStrip.find((item) => item.departureDate >= todayPktIso)
        ?.departureDate ?? null,
    [groupedDateStrip, todayPktIso]
  )

  const dayMeta = useMemo<Readonly<Record<string, CalendarDayMeta>>>(() => {
    let minPkr = Number.POSITIVE_INFINITY
    for (const item of groupedDateStrip) {
      if (
        item.lowestPkr !== null &&
        item.lowestPkr > 0 &&
        item.lowestPkr < minPkr
      ) {
        minPkr = item.lowestPkr
      }
    }
    const hasLowest = Number.isFinite(minPkr)
    const map: Record<string, CalendarDayMeta> = {}
    for (const item of groupedDateStrip) {
      const hasFare = item.lowestPkr !== null && item.lowestPkr > 0
      const compactFare = hasFare ? formatCompactPkrFare(item.lowestPkr!) : ""
      const isLowest = Boolean(
        hasFare && hasLowest && item.lowestPkr === minPkr
      )
      const countLabel = `${item.flightCount} ${item.flightCount === 1 ? "departure" : "departures"}`
      const ariaHint = hasFare
        ? `${isLowest ? "lowest fare " : ""}from ${formatPkr(item.lowestPkr!)}, ${countLabel}`
        : countLabel
      map[item.departureDate] = {
        ...(compactFare ? { label: compactFare } : { dot: true }),
        count: item.flightCount,
        isLowest,
        ariaHint,
      }
    }
    return map
  }, [groupedDateStrip])

  const availableDateSet = useMemo(
    () => new Set(groupedDateStrip.map((d) => d.departureDate)),
    [groupedDateStrip]
  )

  const ribbonMonths = useMemo(() => {
    const months = new Map<
      string,
      { key: string; label: string; dateCount: number; flightCount: number }
    >()
    for (const item of groupedDateStrip) {
      const existing = months.get(item.monthKey)
      if (existing) {
        existing.dateCount += 1
        existing.flightCount += item.flightCount
      } else {
        months.set(item.monthKey, {
          key: item.monthKey,
          label: item.monthLabel,
          dateCount: 1,
          flightCount: item.flightCount,
        })
      }
    }
    return Array.from(months.values())
  }, [groupedDateStrip])

  const urlMonthWindow = useMemo(() => {
    const win = filters.dateWindow?.trim() ?? ""
    return /^\d{4}-\d{2}$/.test(win) ? win : null
  }, [filters.dateWindow])

  const effectiveMonthKey = useMemo(() => {
    const candidate = activeMonthKey ?? urlMonthWindow
    if (!candidate) return null
    return ribbonMonths.some((m) => m.key === candidate) ? candidate : null
  }, [activeMonthKey, ribbonMonths, urlMonthWindow])

  const visibleDateBuckets = useMemo(
    () =>
      effectiveMonthKey
        ? groupedDateStrip.filter((d) => d.monthKey === effectiveMonthKey)
        : groupedDateStrip,
    [groupedDateStrip, effectiveMonthKey]
  )

  const selectedDepartureDate = useMemo(() => {
    const win = filters.dateWindow?.trim()
    if (!win) return null
    if (/^\d{4}-\d{2}-\d{2}$/.test(win)) return win
    const matched = groupedDateStrip.find((bucket) =>
      bucket.windowKeys.includes(win)
    )
    if (matched) return matched.departureDate
    const prefixMatch = /^(\d{4}-\d{2}-\d{2})(?:::|\|)/.exec(win)
    return prefixMatch ? prefixMatch[1] : null
  }, [filters.dateWindow, groupedDateStrip])

  const defaultCalendarMonth = useMemo(() => {
    const anchorIso =
      selectedDepartureDate ??
      (effectiveMonthKey ? `${effectiveMonthKey}-01` : null) ??
      nextAvailableIso ??
      groupedDateStrip[0]?.departureDate ??
      todayPktIso
    return parseIsoCalendarDate(anchorIso) ?? todayPktDate
  }, [
    selectedDepartureDate,
    effectiveMonthKey,
    nextAvailableIso,
    groupedDateStrip,
    todayPktIso,
    todayPktDate,
  ])

  const activePresetKey = useMemo(() => {
    if (!presetDateWindows || presetDateWindows.length === 0) return null
    const matched = presetDateWindows.find(
      (preset) =>
        (preset.departureDateFrom ?? null) ===
          (filters.departureDateFrom ?? null) &&
        (preset.departureDateTo ?? null) === (filters.departureDateTo ?? null)
    )
    return matched?.key ?? null
  }, [presetDateWindows, filters.departureDateFrom, filters.departureDateTo])

  const activeFilterChips = useMemo(() => {
    type ActiveBoardFilterChip =
      | { key: string; label: string; kind: "city"; value: string }
      | { key: string; label: string; kind: "packageMode" }
      | { key: string; label: string; kind: "dateWindow" }
      | { key: string; label: string; kind: "dateRange" }
      | { key: string; label: string; kind: "roomType" }
      | { key: string; label: string; kind: "duration"; value: number }
      | { key: string; label: string; kind: "durationsReset" }
      | { key: string; label: string; kind: "hotelSearch" }
      | { key: string; label: string; kind: "maxPrice" }
      | {
          key: string
          label: string
          kind: "makkahBand"
          value: UmrahDistanceBand
        }
      | { key: string; label: string; kind: "makkahRoad"; value: string }
      | { key: string; label: string; kind: "makkahHotel"; value: string }
      | {
          key: string
          label: string
          kind: "madinahBand"
          value: UmrahDistanceBand
        }
      | { key: string; label: string; kind: "madinahRoad"; value: string }
      | { key: string; label: string; kind: "madinahHotel"; value: string }
      | { key: string; label: string; kind: "airline"; value: string }
      | { key: string; label: string; kind: "arrivalAirport"; value: string }
      | {
          key: string
          label: string
          kind: "departureTime"
          value: UmrahDepartureTimeWindow
        }

    const chips: ActiveBoardFilterChip[] = []

    if (!lockedGatewayCode && filters.departureCities.length > 0) {
      for (const cityCode of filters.departureCities) {
        const facetLabel =
          initialBoard.facets.departureCities.find((c) => c.value === cityCode)
            ?.label ?? cityCode
        chips.push({
          key: `city:${cityCode}`,
          label: facetLabel,
          kind: "city",
          value: cityCode,
        })
      }
    }

    if (filters.packageMode === "land_only") {
      chips.push({
        key: "mode:land_only",
        label: "Land only (no flight)",
        kind: "packageMode",
      })
    }

    if (filters.dateWindow) {
      const dateLabel = selectedDepartureDate
        ? formatDisplayDate(selectedDepartureDate, filters.dateWindow)
        : urlMonthWindow
          ? (ribbonMonths.find((m) => m.key === urlMonthWindow)?.label ??
            filters.dateWindow)
          : filters.dateWindow
      chips.push({
        key: `dateWindow:${filters.dateWindow}`,
        label: dateLabel,
        kind: "dateWindow",
      })
    }

    const hasCustomDateRange =
      (filters.departureDateFrom ?? null) !==
        (initialFilters.departureDateFrom ?? null) ||
      (filters.departureDateTo ?? null) !==
        (initialFilters.departureDateTo ?? null)
    if (hasCustomDateRange) {
      const matchedPreset = activePresetKey
        ? presetDateWindows?.find((p) => p.key === activePresetKey)
        : undefined
      const rangeLabel = matchedPreset
        ? matchedPreset.label
        : filters.departureDateFrom && filters.departureDateTo
          ? `${formatDisplayDate(filters.departureDateFrom)} to ${formatDisplayDate(filters.departureDateTo)}`
          : filters.departureDateFrom
            ? `From ${formatDisplayDate(filters.departureDateFrom)}`
            : filters.departureDateTo
              ? `Until ${formatDisplayDate(filters.departureDateTo)}`
              : "All dates"
      chips.push({
        key: "dateRange",
        label: rangeLabel,
        kind: "dateRange",
      })
    }

    if (filters.roomType !== "any") {
      const roomLabel =
        ROOM_TYPE_PILLS.find((p) => p.key === filters.roomType)?.label ??
        filters.roomType
      chips.push({
        key: `room:${filters.roomType}`,
        label: `Room: ${roomLabel}`,
        kind: "roomType",
      })
    }

    if (
      !hasLockedDurations &&
      !areNumberArraysEqual(
        filters.durations,
        effectiveInitialFilters.durations
      )
    ) {
      if (effectiveInitialFilters.durations.length === 0) {
        for (const dur of filters.durations) {
          chips.push({
            key: `dur:${dur}`,
            label: `${dur} days`,
            kind: "duration",
            value: dur,
          })
        }
      } else {
        chips.push({
          key: "durations:reset",
          label:
            filters.durations.length > 0
              ? `Length: ${filters.durations.map((d) => `${d}d`).join(", ")}`
              : "Length: Any",
          kind: "durationsReset",
        })
      }
    }

    if (filters.hotelSearch.trim()) {
      const q = filters.hotelSearch.trim()
      chips.push({
        key: `hotelSearch:${q}`,
        label: `Hotel: ${q}`,
        kind: "hotelSearch",
      })
    }

    if (filters.maxPricePkr && filters.maxPricePkr > 0) {
      chips.push({
        key: `maxPrice:${filters.maxPricePkr}`,
        label: `Max ${formatPkr(filters.maxPricePkr)}`,
        kind: "maxPrice",
      })
    }

    for (const band of filters.makkahDistanceBands) {
      chips.push({
        key: `makkahBand:${band}`,
        label: `Makkah: ${SHORT_BAND_LABELS[band] ?? band}`,
        kind: "makkahBand",
        value: band,
      })
    }

    for (const road of filters.makkahRoads) {
      chips.push({
        key: `makkahRoad:${road}`,
        label: `Makkah road: ${road}`,
        kind: "makkahRoad",
        value: road,
      })
    }

    for (const hotel of filters.makkahHotels) {
      chips.push({
        key: `makkahHotel:${hotel}`,
        label: `Makkah: ${formatHotelDisplayName(hotel)}`,
        kind: "makkahHotel",
        value: hotel,
      })
    }

    for (const band of filters.madinahDistanceBands) {
      chips.push({
        key: `madinahBand:${band}`,
        label: `Madinah: ${SHORT_BAND_LABELS[band] ?? band}`,
        kind: "madinahBand",
        value: band,
      })
    }

    for (const road of filters.madinahRoads) {
      chips.push({
        key: `madinahRoad:${road}`,
        label: `Madinah road: ${road}`,
        kind: "madinahRoad",
        value: road,
      })
    }

    for (const hotel of filters.madinahHotels) {
      chips.push({
        key: `madinahHotel:${hotel}`,
        label: `Madinah: ${formatHotelDisplayName(hotel)}`,
        kind: "madinahHotel",
        value: hotel,
      })
    }

    for (const airline of filters.airlines) {
      const facet = initialBoard.facets.airlines.find(
        (a) => a.value === airline
      )
      const cleanName = facet
        ? facet.label.replace(/\s*\([^)]+\)\s*$/, "")
        : airline
      chips.push({
        key: `airline:${airline}`,
        label: formatAirlineShortName(cleanName, airline),
        kind: "airline",
        value: airline,
      })
    }

    for (const airport of filters.arrivalAirports) {
      chips.push({
        key: `arrival:${airport}`,
        label: `Arrival: ${airport}`,
        kind: "arrivalAirport",
        value: airport,
      })
    }

    for (const depTime of filters.departureTimes) {
      const tile = TIME_WINDOW_TILES.find((t) => t.key === depTime)
      chips.push({
        key: `depTime:${depTime}`,
        label: tile ? `${tile.title} (${tile.hours})` : depTime,
        kind: "departureTime",
        value: depTime,
      })
    }

    return chips
  }, [
    activePresetKey,
    filters.airlines,
    filters.arrivalAirports,
    filters.dateWindow,
    filters.departureCities,
    filters.departureDateFrom,
    filters.departureDateTo,
    filters.departureTimes,
    filters.durations,
    filters.hotelSearch,
    filters.madinahDistanceBands,
    filters.madinahHotels,
    filters.madinahRoads,
    filters.makkahDistanceBands,
    filters.makkahHotels,
    filters.makkahRoads,
    filters.maxPricePkr,
    filters.packageMode,
    filters.roomType,
    effectiveInitialFilters.durations,
    hasLockedDurations,
    initialBoard.facets.airlines,
    initialBoard.facets.departureCities,
    initialFilters.departureDateFrom,
    initialFilters.departureDateTo,
    lockedGatewayCode,
    presetDateWindows,
    ribbonMonths,
    selectedDepartureDate,
    urlMonthWindow,
  ])

  const handleRemoveFilterChip = (chip: (typeof activeFilterChips)[number]) => {
    switch (chip.kind) {
      case "city":
        updateFilters((prev) => ({
          ...prev,
          departureCities: prev.departureCities.filter((c) => c !== chip.value),
        }))
        return
      case "packageMode":
        updateFilters((prev) => ({ ...prev, packageMode: "all" }))
        return
      case "dateWindow":
        setActiveMonthKey(null)
        updateFilters((prev) => ({ ...prev, dateWindow: null }))
        return
      case "dateRange":
        setActiveMonthKey(null)
        setCalendarMonth(undefined)
        updateFilters((prev) => ({
          ...prev,
          departureDateFrom: initialFilters.departureDateFrom,
          departureDateTo: initialFilters.departureDateTo,
        }))
        return
      case "roomType":
        updateFilters((prev) => ({ ...prev, roomType: "any" }))
        return
      case "duration":
        if (hasLockedDurations) return
        updateFilters((prev) => ({
          ...prev,
          durations: prev.durations.filter((d) => d !== chip.value),
        }))
        return
      case "durationsReset":
        updateFilters((prev) => ({
          ...prev,
          durations: hasLockedDurations
            ? [...normalizedLockedDurations]
            : effectiveInitialFilters.durations,
        }))
        return
      case "hotelSearch":
        setHotelSearchInput("")
        pushFilterUpdate({ ...filters, hotelSearch: "", page: 1 })
        return
      case "maxPrice":
        updateFilters((prev) => ({ ...prev, maxPricePkr: null }))
        return
      case "makkahBand":
        updateFilters((prev) => ({
          ...prev,
          makkahDistanceBands: prev.makkahDistanceBands.filter(
            (b) => b !== chip.value
          ),
        }))
        return
      case "makkahRoad":
        updateFilters((prev) => ({
          ...prev,
          makkahRoads: prev.makkahRoads.filter((r) => r !== chip.value),
        }))
        return
      case "makkahHotel":
        updateFilters((prev) => ({
          ...prev,
          makkahHotels: prev.makkahHotels.filter((h) => h !== chip.value),
        }))
        return
      case "madinahBand":
        updateFilters((prev) => ({
          ...prev,
          madinahDistanceBands: prev.madinahDistanceBands.filter(
            (b) => b !== chip.value
          ),
        }))
        return
      case "madinahRoad":
        updateFilters((prev) => ({
          ...prev,
          madinahRoads: prev.madinahRoads.filter((r) => r !== chip.value),
        }))
        return
      case "madinahHotel":
        updateFilters((prev) => ({
          ...prev,
          madinahHotels: prev.madinahHotels.filter((h) => h !== chip.value),
        }))
        return
      case "airline":
        updateFilters((prev) => ({
          ...prev,
          airlines: prev.airlines.filter((a) => a !== chip.value),
        }))
        return
      case "arrivalAirport":
        updateFilters((prev) => ({
          ...prev,
          arrivalAirports: prev.arrivalAirports.filter((a) => a !== chip.value),
        }))
        return
      case "departureTime":
        updateFilters((prev) => ({
          ...prev,
          departureTimes: prev.departureTimes.filter((t) => t !== chip.value),
        }))
        return
    }
  }

  const activeFilterCount = activeFilterChips.length

  const clearAllFilters = () => {
    setHotelSearchInput("")
    setActiveMonthKey(null)
    setCalendarMonth(undefined)
    setSyncStatus({ requestKey: "", state: "ready" })
    setServerBoardState(null)
    pushFilterUpdate({
      departureCities: lockedGatewayCode ? [lockedGatewayCode] : [],
      dateWindow: null,
      departureDateFrom: initialFilters.departureDateFrom,
      departureDateTo: initialFilters.departureDateTo,
      roomType: "any",
      makkahDistanceBands: [],
      makkahRoads: [],
      makkahHotels: [],
      madinahDistanceBands: [],
      madinahRoads: [],
      madinahHotels: [],
      airlines: [],
      arrivalAirports: [],
      departureTimes: [],
      durations: hasLockedDurations
        ? [...normalizedLockedDurations]
        : effectiveInitialFilters.durations,
      packageMode: "all",
      hotelSearch: "",
      maxPricePkr: null,
      sort: "date_asc",
      page: 1,
      pageSize: filters.pageSize,
    })
  }

  const openBookingDrawer = useCallback(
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

  const cheapestTierMaxPkr = useMemo(() => {
    const prices: number[] = []
    for (const item of visibleDateBuckets) {
      if (item.lowestPkr !== null && item.lowestPkr > 0) {
        prices.push(item.lowestPkr)
      }
    }
    if (prices.length < 3) return null
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    if (max <= min) return null
    return min * 1.05
  }, [visibleDateBuckets])

  const lowestOverallStripPkr = useMemo(() => {
    let min = Number.POSITIVE_INFINITY
    for (const item of groupedDateStrip) {
      if (
        item.lowestPkr !== null &&
        item.lowestPkr > 0 &&
        item.lowestPkr < min
      ) {
        min = item.lowestPkr
      }
    }
    return Number.isFinite(min) ? min : null
  }, [groupedDateStrip])

  const updateStripScrollState = useCallback(() => {
    const el = dateStripRef.current
    if (!el) return
    const nextLeft = el.scrollLeft > 4
    const nextRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    setStripScrollState((prev) =>
      prev.left === nextLeft && prev.right === nextRight
        ? prev
        : { left: nextLeft, right: nextRight }
    )
  }, [])

  useEffect(() => {
    const el = dateStripRef.current
    if (!el) return
    const rafId = window.requestAnimationFrame(updateStripScrollState)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        updateStripScrollState()
      })
      ro.observe(el)
    }
    window.addEventListener("resize", updateStripScrollState)
    return () => {
      window.cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener("resize", updateStripScrollState)
    }
  }, [
    updateStripScrollState,
    visibleDateBuckets.length,
    effectiveMonthKey,
    filters.packageMode,
  ])

  const scrollDateCardIntoView = useCallback((isoDate: string) => {
    window.requestAnimationFrame(() => {
      const container = dateStripRef.current
      if (!container) return
      const target = container.querySelector<HTMLElement>(
        `[data-date-card="${isoDate}"]`
      )
      target?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
        inline: "center",
      })
    })
  }, [])

  const scrollDateStrip = (direction: -1 | 1) => {
    const el = dateStripRef.current
    if (!el) return
    const step = Math.max(240, Math.round(el.clientWidth * 0.65))
    el.scrollBy({
      left: direction * step,
      behavior: "smooth",
    })
  }

  const totalPages = displayedBoard.totalPages
  const pageNumbers = useMemo(
    () => buildPageNumbers(filters.page, totalPages),
    [filters.page, totalPages]
  )

  const waFallbackHref = toWaMeUrl(
    agencyWhatsapp,
    lockedGatewayCode
      ? `Assalam-o-Alaikum Al Ramlah Travels, please share upcoming Umrah packages departing from ${lockedGatewayName ?? lockedGatewayCode} (${lockedGatewayCode}).`
      : "Assalam-o-Alaikum Al Ramlah Travels, please help me find a suitable Umrah flight and hotel combination in PKR."
  )

  const showDateControls =
    filters.packageMode !== "land_only" && groupedDateStrip.length > 0
  const showPresetWindows =
    filters.packageMode !== "land_only" &&
    Boolean(presetDateWindows && presetDateWindows.length > 0)

  const renderFilterSidebarContent = (sidebarOpts?: {
    hideHeader?: boolean
  }) => {
    const hideHeader = sidebarOpts?.hideHeader ?? false
    return (
      <div className="flex flex-col divide-y divide-border">
        {/* Header */}
        {!hideHeader ? (
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-foreground">Filters</h2>
              {activeFilterCount > 0 ? (
                <Badge
                  variant="secondary"
                  className="bg-primary/10 text-xs font-bold text-primary tabular-nums"
                >
                  {activeFilterCount}
                </Badge>
              ) : null}
            </div>
            {activeFilterCount > 0 ? (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={clearAllFilters}
                className="h-auto px-1.5 py-0.5 text-xs font-semibold text-primary"
              >
                Clear all
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* 1. Departing from */}
        <div className={cn("flex flex-col gap-2 py-3.5", hideHeader && "pt-0")}>
          <h3 className="text-xs font-semibold text-foreground">
            Departing from
          </h3>
          {lockedGatewayCode ? (
            <div className="flex flex-col gap-2">
              <span className="inline-flex items-center gap-1.5 self-start rounded-lg bg-primary/10 px-2.5 py-1.5 text-xs font-semibold text-primary">
                <MapPin className="size-3.5" aria-hidden="true" />
                <span>
                  {lockedGatewayName ?? lockedGatewayCode} ({lockedGatewayCode})
                </span>
              </span>
              <Link
                href="/umrah-packages"
                className="inline-flex min-h-6 items-center gap-1 text-xs font-semibold text-primary underline decoration-gold-text/50 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <span>View all departure cities</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {initialBoard.facets.departureCities.map((city) => {
                const checked = filters.departureCities.includes(city.value)
                return (
                  <label
                    key={city.value}
                    className="flex min-h-7 cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-xs transition-colors hover:bg-secondary/60 motion-reduce:transition-none"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          updateFilters((prev) => ({
                            ...prev,
                            departureCities: toggleStringInList(
                              prev.departureCities,
                              city.value
                            ),
                          }))
                        }
                      />
                      <span className="truncate text-foreground">
                        {city.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {city.count}
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        {/* 2. Room type */}
        <div className="flex flex-col gap-2 py-3.5">
          <h3
            id="umrah-board-room-heading"
            className="text-xs font-semibold text-foreground"
          >
            Room type
          </h3>
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[filters.roomType]}
            onValueChange={(vals) => {
              const next = vals[0] as UmrahRoomTypeFilter | undefined
              if (next) {
                updateFilters((prev) => ({ ...prev, roomType: next }))
              }
            }}
            aria-labelledby="umrah-board-room-heading"
            className="w-full flex-wrap"
          >
            {ROOM_TYPE_PILLS.map((pill) => (
              <ToggleGroupItem
                key={pill.key}
                value={pill.key}
                className="min-h-8 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
              >
                {pill.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* Core 3. Package length (Always open unless locked by spoke route) */}
        {!hasLockedDurations && initialBoard.facets.durations.length > 0 ? (
          <div className="flex flex-col gap-2 py-3.5">
            <h3
              id="umrah-package-length-heading"
              className="text-xs font-semibold text-foreground"
            >
              Package length
            </h3>
            <ToggleGroup
              multiple
              spacing={1}
              value={filters.durations.map(String)}
              onValueChange={(vals) =>
                updateFilters((prev) => ({
                  ...prev,
                  durations: vals
                    .map((v) => Number.parseInt(v, 10))
                    .filter((n) => Number.isFinite(n) && n > 0),
                }))
              }
              aria-labelledby="umrah-package-length-heading"
              className="w-full flex-wrap"
            >
              {initialBoard.facets.durations.map((dur) => {
                const daysNum = Number.parseInt(dur.value, 10)
                const active = filters.durations.includes(daysNum)
                return (
                  <ToggleGroupItem
                    key={dur.value}
                    value={String(daysNum)}
                    className="min-h-8 gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
                  >
                    <span className="tabular-nums">{daysNum} days</span>
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        active
                          ? "text-primary-foreground/90"
                          : "text-muted-foreground"
                      )}
                    >
                      {dur.count}
                    </span>
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          </div>
        ) : null}

        {/* Core 4. Hotel search (Always open) */}
        <div className="flex flex-col gap-2 py-3.5">
          <label
            htmlFor="umrah-board-hotel-search"
            className="text-xs font-semibold text-foreground"
          >
            Hotel
          </label>
          <InputGroup className="h-9 bg-background">
            <InputGroupAddon align="inline-start">
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              id="umrah-board-hotel-search"
              value={hotelSearchInput}
              onChange={(e) => setHotelSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  pushFilterUpdate({
                    ...filters,
                    hotelSearch: hotelSearchInput.trim(),
                    page: 1,
                  })
                }
              }}
              placeholder="Name, road or landmark"
              className="text-xs"
            />
            {hotelSearchInput ? (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear hotel search"
                  onClick={() => {
                    setHotelSearchInput("")
                    pushFilterUpdate({ ...filters, hotelSearch: "", page: 1 })
                  }}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
        </div>

        {/* Secondary 1. Makkah: distance to Haram */}
        {initialBoard.facets.makkahDistanceBands.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Makkah: distance to Haram"
            headingId="umrah-makkah-band-heading"
            activeCount={filters.makkahDistanceBands.length}
          >
            <ToggleGroup
              multiple
              spacing={1}
              value={filters.makkahDistanceBands}
              onValueChange={(vals) =>
                updateFilters((prev) => ({
                  ...prev,
                  makkahDistanceBands: vals as UmrahDistanceBand[],
                }))
              }
              aria-labelledby="umrah-makkah-band-heading"
              className="w-full flex-wrap"
            >
              {initialBoard.facets.makkahDistanceBands.map((band) => {
                const bandKey = band.value as UmrahDistanceBand
                const active = filters.makkahDistanceBands.includes(bandKey)
                return (
                  <ToggleGroupItem
                    key={band.value}
                    value={bandKey}
                    className="min-h-8 gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
                  >
                    <span>{SHORT_BAND_LABELS[bandKey] ?? band.label}</span>
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        active
                          ? "text-primary-foreground/90"
                          : "text-muted-foreground"
                      )}
                    >
                      {band.count}
                    </span>
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 2. Makkah: road or side */}
        {initialBoard.facets.makkahRoads.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Makkah: road or side"
            activeCount={filters.makkahRoads.length}
          >
            <ExpandableCheckboxGroup
              title="Makkah: road or side"
              hideTitle
              items={initialBoard.facets.makkahRoads}
              selectedValues={filters.makkahRoads}
              onToggle={(val) =>
                updateFilters((prev) => ({
                  ...prev,
                  makkahRoads: toggleStringInList(prev.makkahRoads, val),
                }))
              }
            />
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 3. Makkah hotel */}
        {makkahHotelFacetItems.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Makkah hotel"
            activeCount={filters.makkahHotels.length}
          >
            <ExpandableCheckboxGroup
              title="Makkah hotel"
              hideTitle
              items={makkahHotelFacetItems}
              selectedValues={filters.makkahHotels}
              onToggle={(val) =>
                updateFilters((prev) => ({
                  ...prev,
                  makkahHotels: toggleStringInList(prev.makkahHotels, val),
                }))
              }
            />
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 4. Madinah: distance to Haram */}
        {initialBoard.facets.madinahDistanceBands.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Madinah: distance to Haram"
            headingId="umrah-madinah-band-heading"
            activeCount={filters.madinahDistanceBands.length}
          >
            <ToggleGroup
              multiple
              spacing={1}
              value={filters.madinahDistanceBands}
              onValueChange={(vals) =>
                updateFilters((prev) => ({
                  ...prev,
                  madinahDistanceBands: vals as UmrahDistanceBand[],
                }))
              }
              aria-labelledby="umrah-madinah-band-heading"
              className="w-full flex-wrap"
            >
              {initialBoard.facets.madinahDistanceBands.map((band) => {
                const bandKey = band.value as UmrahDistanceBand
                const active = filters.madinahDistanceBands.includes(bandKey)
                return (
                  <ToggleGroupItem
                    key={band.value}
                    value={bandKey}
                    className="min-h-8 gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
                  >
                    <span>{SHORT_BAND_LABELS[bandKey] ?? band.label}</span>
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        active
                          ? "text-primary-foreground/90"
                          : "text-muted-foreground"
                      )}
                    >
                      {band.count}
                    </span>
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 5. Madinah: road or side */}
        {initialBoard.facets.madinahRoads.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Madinah: road or side"
            activeCount={filters.madinahRoads.length}
          >
            <ExpandableCheckboxGroup
              title="Madinah: road or side"
              hideTitle
              items={initialBoard.facets.madinahRoads}
              selectedValues={filters.madinahRoads}
              onToggle={(val) =>
                updateFilters((prev) => ({
                  ...prev,
                  madinahRoads: toggleStringInList(prev.madinahRoads, val),
                }))
              }
            />
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 6. Madinah hotel */}
        {madinahHotelFacetItems.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Madinah hotel"
            activeCount={filters.madinahHotels.length}
          >
            <ExpandableCheckboxGroup
              title="Madinah hotel"
              hideTitle
              items={madinahHotelFacetItems}
              selectedValues={filters.madinahHotels}
              onToggle={(val) =>
                updateFilters((prev) => ({
                  ...prev,
                  madinahHotels: toggleStringInList(prev.madinahHotels, val),
                }))
              }
            />
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 7. Airlines */}
        {initialBoard.facets.airlines.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Airlines"
            activeCount={filters.airlines.length}
          >
            <div className="flex flex-col gap-1.5">
              {initialBoard.facets.airlines.map((airline) => {
                const checked = filters.airlines.includes(airline.value)
                const cleanName = airline.label.replace(/\s*\([^)]+\)\s*$/, "")
                return (
                  <label
                    key={airline.value}
                    className="flex min-h-7 cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-xs transition-colors hover:bg-secondary/60 motion-reduce:transition-none"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() =>
                          updateFilters((prev) => ({
                            ...prev,
                            airlines: toggleStringInList(
                              prev.airlines,
                              airline.value
                            ),
                          }))
                        }
                      />
                      <AirlineLogo
                        iataCode={sanitizeAirlineIataBadge(
                          airline.value,
                          cleanName
                        )}
                        airlineName={cleanName}
                        size="xs"
                      />
                      <span className="truncate text-foreground">
                        {formatAirlineShortName(cleanName, airline.value)}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {airline.count}
                    </span>
                  </label>
                )
              })}
            </div>
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 8. Arrival airport */}
        {initialBoard.facets.arrivalAirports.length > 0 ? (
          <SecondaryFilterDisclosure
            title="Arrival airport"
            headingId="umrah-arrival-airport-heading"
            activeCount={filters.arrivalAirports.length}
          >
            <ToggleGroup
              multiple
              spacing={1}
              value={
                filters.arrivalAirports.length === 0
                  ? ["ANY"]
                  : filters.arrivalAirports
              }
              onValueChange={(vals) => {
                const hadAnyBefore = filters.arrivalAirports.length === 0
                if (vals.includes("ANY") && !hadAnyBefore) {
                  updateFilters((prev) => ({ ...prev, arrivalAirports: [] }))
                  return
                }
                const concrete = vals.filter((v) => v !== "ANY")
                updateFilters((prev) => ({
                  ...prev,
                  arrivalAirports: concrete,
                }))
              }}
              aria-labelledby="umrah-arrival-airport-heading"
              className="w-full flex-wrap"
            >
              <ToggleGroupItem
                value="ANY"
                className="min-h-8 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
              >
                Any
              </ToggleGroupItem>
              {initialBoard.facets.arrivalAirports.map((ap) => {
                const active = filters.arrivalAirports.includes(ap.value)
                return (
                  <ToggleGroupItem
                    key={ap.value}
                    value={ap.value}
                    className="min-h-8 gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:border-primary data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
                  >
                    <span>{ap.label}</span>
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        active
                          ? "text-primary-foreground/90"
                          : "text-muted-foreground"
                      )}
                    >
                      {ap.count}
                    </span>
                  </ToggleGroupItem>
                )
              })}
            </ToggleGroup>
          </SecondaryFilterDisclosure>
        ) : null}

        {/* Secondary 9. Departure time */}
        <SecondaryFilterDisclosure
          title="Departure time"
          headingId="umrah-departure-time-heading"
          activeCount={filters.departureTimes.length}
        >
          <ToggleGroup
            multiple
            spacing={1}
            value={filters.departureTimes}
            onValueChange={(vals) =>
              updateFilters((prev) => ({
                ...prev,
                departureTimes: vals as UmrahDepartureTimeWindow[],
              }))
            }
            aria-labelledby="umrah-departure-time-heading"
            className="grid w-full grid-cols-2 gap-1.5"
          >
            {TIME_WINDOW_TILES.map((tile) => {
              const facetCount =
                initialBoard.facets.departureTimes.find(
                  (t) => t.value === tile.key
                )?.count ?? 0
              const active = filters.departureTimes.includes(tile.key)
              return (
                <ToggleGroupItem
                  key={tile.key}
                  value={tile.key}
                  disabled={facetCount === 0 && !active}
                  className="flex h-auto min-h-12 flex-col items-start justify-center rounded-lg border border-border bg-background px-2.5 py-1.5 text-left text-foreground transition-colors hover:border-primary/40 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-45 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary data-pressed:border-primary data-pressed:bg-primary/10 data-pressed:text-primary motion-reduce:transition-none"
                >
                  <span className="text-xs font-semibold">{tile.title}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {tile.hours} ({facetCount})
                  </span>
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>
        </SecondaryFilterDisclosure>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 pb-16 lg:pb-0">
      <Suspense fallback={null}>
        <UmrahBoardUrlHydrator
          baseFilters={effectiveInitialFilters}
          lockedGatewayCode={lockedGatewayCode}
          lockedDurations={
            hasLockedDurations ? normalizedLockedDurations : undefined
          }
          presetDateWindows={presetDateWindows}
          lastSyncedQsRef={lastSyncedQsRef}
          onHydrate={handleHydrateFromUrl}
        />
      </Suspense>

      {/* Consolidated Date & Mode Card */}
      <section
        aria-label="Filter Umrah departures by mode and date"
        className="overflow-hidden rounded-2xl border border-border bg-card"
      >
        {/* Top Bar: Mode Toggle + Month Quick-Jump Pills + Calendar Date Picker */}
        <div
          className={cn(
            "flex flex-col gap-2.5 bg-secondary/30 px-3 py-2.5 sm:flex-row sm:items-center sm:px-4",
            (showDateControls || showPresetWindows) &&
              "border-b border-border/80"
          )}
        >
          {/* Segmented Toggle: All packages | Land only (no flight) */}
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[filters.packageMode === "land_only" ? "land_only" : "all"]}
            onValueChange={(vals) => {
              const next = vals[0]
              if (next === "all" || next === "land_only") {
                updateFilters((prev) => ({
                  ...prev,
                  packageMode: next,
                  dateWindow: next === "land_only" ? null : prev.dateWindow,
                }))
              }
            }}
            aria-label="Flight inclusion mode"
            className="grid w-full shrink-0 grid-cols-2 rounded-xl border border-border bg-background p-1 sm:inline-flex sm:w-auto"
          >
            <ToggleGroupItem
              value="all"
              className="min-h-8 justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
            >
              <Plane data-icon="inline-start" aria-hidden="true" />
              <span>All packages</span>
            </ToggleGroupItem>
            <ToggleGroupItem
              value="land_only"
              className="min-h-8 justify-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
            >
              <Building2 data-icon="inline-start" aria-hidden="true" />
              <span>Land only (no flight)</span>
            </ToggleGroupItem>
          </ToggleGroup>

          {showDateControls ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div
                aria-hidden="true"
                className="hidden h-5 w-px shrink-0 bg-border sm:block"
              />
              <div className="relative min-w-0 flex-1">
                <div
                  role="group"
                  aria-label="Jump to departure month"
                  className="flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto pr-7 [&::-webkit-scrollbar]:hidden"
                >
                  <button
                    type="button"
                    aria-pressed={
                      effectiveMonthKey === null &&
                      filters.dateWindow === null &&
                      (filters.departureDateFrom ?? null) ===
                        (initialFilters.departureDateFrom ?? null) &&
                      (filters.departureDateTo ?? null) ===
                        (initialFilters.departureDateTo ?? null)
                    }
                    onClick={() => {
                      setActiveMonthKey(null)
                      const resetMonthDate = parseIsoCalendarDate(
                        nextAvailableIso ??
                          groupedDateStrip[0]?.departureDate ??
                          todayPktIso
                      )
                      if (resetMonthDate) {
                        setCalendarMonth(resetMonthDate)
                      }
                      const hasCustomDateRange =
                        (filters.departureDateFrom ?? null) !==
                          (initialFilters.departureDateFrom ?? null) ||
                        (filters.departureDateTo ?? null) !==
                          (initialFilters.departureDateTo ?? null)
                      if (filters.dateWindow !== null || hasCustomDateRange) {
                        updateFilters((prev) => ({
                          ...prev,
                          dateWindow: null,
                          departureDateFrom: initialFilters.departureDateFrom,
                          departureDateTo: initialFilters.departureDateTo,
                        }))
                      }
                      dateStripRef.current?.scrollTo({
                        left: 0,
                        behavior: "smooth",
                      })
                    }}
                    className={cn(
                      "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none",
                      effectiveMonthKey === null &&
                        filters.dateWindow === null &&
                        (filters.departureDateFrom ?? null) ===
                          (initialFilters.departureDateFrom ?? null) &&
                        (filters.departureDateTo ?? null) ===
                          (initialFilters.departureDateTo ?? null)
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/70 text-foreground hover:bg-secondary"
                    )}
                  >
                    <span>All Months</span>
                    <span className="text-xs tabular-nums opacity-80">
                      ({groupedDateStrip.length})
                    </span>
                  </button>

                  {ribbonMonths.map((month) => {
                    const isMonthActive = effectiveMonthKey === month.key
                    return (
                      <button
                        key={month.key}
                        type="button"
                        aria-pressed={isMonthActive}
                        onClick={() => {
                          setActiveMonthKey(month.key)
                          const firstInMonth = groupedDateStrip.find(
                            (d) => d.monthKey === month.key
                          )
                          const nextCalMonth = parseIsoCalendarDate(
                            firstInMonth?.departureDate ?? `${month.key}-01`
                          )
                          if (nextCalMonth) {
                            setCalendarMonth(nextCalMonth)
                          }
                          if (urlMonthWindow && urlMonthWindow !== month.key) {
                            updateFilters((prev) => ({
                              ...prev,
                              dateWindow: month.key,
                            }))
                          }
                          dateStripRef.current?.scrollTo({
                            left: 0,
                            behavior: "smooth",
                          })
                        }}
                        className={cn(
                          "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none",
                          isMonthActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary/70 text-foreground hover:bg-secondary"
                        )}
                      >
                        <span>{month.label}</span>
                        <span className="text-xs tabular-nums opacity-80">
                          ({month.dateCount})
                        </span>
                      </button>
                    )
                  })}
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-card via-card/80 to-transparent"
                />
              </div>

              <div className="flex shrink-0 items-center gap-1 border-l border-border/75 pl-2">
                <Popover
                  open={datePickerOpen}
                  onOpenChange={(nextOpen) => {
                    if (nextOpen) {
                      const targetIso =
                        selectedDepartureDate ??
                        (effectiveMonthKey
                          ? (visibleDateBuckets[0]?.departureDate ??
                            `${effectiveMonthKey}-01`)
                          : null) ??
                        nextAvailableIso ??
                        groupedDateStrip[0]?.departureDate
                      const parsedTarget = targetIso
                        ? parseIsoCalendarDate(targetIso)
                        : undefined
                      setCalendarMonth(parsedTarget ?? defaultCalendarMonth)
                    }
                    setDatePickerOpen(nextOpen)
                  }}
                >
                  <PopoverTrigger
                    render={
                      <Button
                        type="button"
                        variant={selectedDepartureDate ? "default" : "outline"}
                        size="sm"
                        aria-label={
                          selectedDepartureDate
                            ? `Selected departure date ${formatDisplayDate(selectedDepartureDate, "Pick Date")}`
                            : "Pick Date — choose departure date from calendar"
                        }
                        className={cn(
                          "min-h-8 rounded-full px-3 text-xs font-semibold whitespace-nowrap",
                          selectedDepartureDate
                            ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                            : "border-border bg-background text-foreground hover:bg-secondary"
                        )}
                      />
                    }
                  >
                    <CalendarDays data-icon="inline-start" aria-hidden="true" />
                    <span className="tabular-nums">
                      {selectedDepartureDate
                        ? formatDisplayDate(selectedDepartureDate, "Pick Date")
                        : "Pick Date"}
                    </span>
                  </PopoverTrigger>
                  <PopoverContent
                    side="bottom"
                    align="end"
                    className="w-auto rounded-2xl bg-popover p-0 shadow-xl"
                  >
                    <Calendar
                      mode="single"
                      density="fares"
                      dayMeta={dayMeta}
                      numberOfMonths={isDesktopCalendar ? 2 : 1}
                      today={todayPktDate}
                      defaultMonth={defaultCalendarMonth}
                      month={calendarMonth ?? defaultCalendarMonth}
                      onMonthChange={setCalendarMonth}
                      selected={
                        selectedDepartureDate
                          ? parseIsoCalendarDate(selectedDepartureDate)
                          : undefined
                      }
                      disabled={(date) => {
                        const iso = toIsoCalendarDate(date)
                        if (!iso || iso < todayPktIso) return true
                        const meta = dayMeta[iso]
                        return (
                          !availableDateSet.has(iso) ||
                          !meta ||
                          (meta.count ?? 0) <= 0
                        )
                      }}
                      onSelect={(day) => {
                        if (!day) {
                          updateFilters((prev) => ({
                            ...prev,
                            dateWindow: null,
                          }))
                          setDatePickerOpen(false)
                          return
                        }
                        const iso = toIsoCalendarDate(day)
                        if (
                          !iso ||
                          iso < todayPktIso ||
                          !availableDateSet.has(iso)
                        ) {
                          return
                        }
                        const pickedMonth = iso.slice(0, 7)
                        if (
                          effectiveMonthKey !== null &&
                          effectiveMonthKey !== pickedMonth
                        ) {
                          setActiveMonthKey(pickedMonth)
                        }
                        updateFilters((prev) => ({ ...prev, dateWindow: iso }))
                        setDatePickerOpen(false)
                        scrollDateCardIntoView(iso)
                      }}
                      footer={
                        nextAvailableIso || selectedDepartureDate ? (
                          <CalendarFooterBar
                            nextAvailableIso={nextAvailableIso}
                            onJumpToNextAvailable={(iso) => {
                              const target = parseIsoCalendarDate(iso)
                              if (target) {
                                setCalendarMonth(target)
                              }
                            }}
                            clearable
                            hasValue={Boolean(selectedDepartureDate)}
                            clearLabel="Clear"
                            onClear={() => {
                              updateFilters((prev) => ({
                                ...prev,
                                dateWindow: null,
                              }))
                              setDatePickerOpen(false)
                            }}
                            className="border-t-0 p-0"
                          />
                        ) : undefined
                      }
                    />
                  </PopoverContent>
                </Popover>

                {selectedDepartureDate ? (
                  <button
                    type="button"
                    aria-label="Clear selected date"
                    onClick={() =>
                      updateFilters((prev) => ({ ...prev, dateWindow: null }))
                    }
                    className="flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {/* Optional Seasonal Campaign Preset Date Windows (e.g., Ramadan Ashra Quick-Filters) */}
        {showPresetWindows && presetDateWindows ? (
          <div
            role="group"
            aria-label="Seasonal departure windows"
            className={cn(
              "flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto bg-secondary/15 px-3 py-2 sm:px-4 [&::-webkit-scrollbar]:hidden",
              showDateControls && "border-b border-border/80"
            )}
          >
            {presetDateWindows.map((preset) => {
              const isPresetActive = activePresetKey === preset.key
              return (
                <button
                  key={preset.key}
                  type="button"
                  aria-pressed={isPresetActive}
                  onClick={() => {
                    setActiveMonthKey(null)
                    setCalendarMonth(
                      preset.departureDateFrom
                        ? parseIsoCalendarDate(preset.departureDateFrom)
                        : undefined
                    )
                    updateFilters((prev) => ({
                      ...prev,
                      departureDateFrom: preset.departureDateFrom,
                      departureDateTo: preset.departureDateTo,
                      dateWindow: null,
                    }))
                  }}
                  className={cn(
                    "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none",
                    isPresetActive
                      ? "border-primary bg-primary font-semibold text-primary-foreground"
                      : "border-border bg-background font-medium text-foreground hover:border-primary/40 hover:bg-secondary/60"
                  )}
                >
                  <span>{preset.label}</span>
                  {preset.sublabel ? (
                    <span
                      className={cn(
                        "font-mono text-xs tabular-nums",
                        isPresetActive
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground"
                      )}
                    >
                      {preset.sublabel}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : null}

        {/* Scrollbar-Free Fare Cards Track */}
        {showDateControls ? (
          <div className="flex items-center gap-1.5 px-2.5 py-2.5 sm:px-3">
            {stripScrollState.left ? (
              <button
                type="button"
                aria-label="Scroll dates left"
                onClick={() => scrollDateStrip(-1)}
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-primary/40 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
            ) : null}

            <div className="relative min-w-0 flex-1">
              {stripScrollState.left ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-card via-card/75 to-transparent"
                />
              ) : null}

              <div
                ref={dateStripRef}
                onScroll={updateStripScrollState}
                className="flex min-w-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] items-stretch gap-2 overflow-x-auto scroll-smooth py-0.5 [&::-webkit-scrollbar]:hidden"
              >
                <button
                  type="button"
                  aria-pressed={filters.dateWindow === null}
                  onClick={() =>
                    updateFilters((prev) => ({ ...prev, dateWindow: null }))
                  }
                  className={cn(
                    "flex min-w-[116px] shrink-0 snap-start flex-col justify-between gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none",
                    filters.dateWindow === null
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/80 bg-background/50 text-foreground hover:border-primary/40 hover:bg-secondary/50"
                  )}
                >
                  <span className="text-xs font-bold whitespace-nowrap">
                    All dates
                  </span>
                  <span
                    className={cn(
                      "font-mono text-xs font-bold whitespace-nowrap tabular-nums sm:text-sm",
                      filters.dateWindow === null
                        ? "text-primary-foreground"
                        : "text-primary"
                    )}
                  >
                    {lowestOverallStripPkr !== null
                      ? formatPkr(lowestOverallStripPkr)
                      : "All fares"}
                  </span>
                  <span
                    className={cn(
                      "text-xs whitespace-nowrap tabular-nums",
                      filters.dateWindow === null
                        ? "text-primary-foreground/80"
                        : "text-muted-foreground"
                    )}
                  >
                    {groupedDateStrip.length}{" "}
                    {groupedDateStrip.length === 1 ? "date" : "dates"}
                  </span>
                </button>

                {visibleDateBuckets.map((item) => {
                  const active = selectedDepartureDate === item.departureDate
                  const isBestFare =
                    cheapestTierMaxPkr !== null &&
                    item.lowestPkr !== null &&
                    item.lowestPkr > 0 &&
                    item.lowestPkr <= cheapestTierMaxPkr

                  return (
                    <button
                      key={item.departureDate}
                      type="button"
                      data-date-card={item.departureDate}
                      aria-pressed={active}
                      onClick={() =>
                        updateFilters((prev) => ({
                          ...prev,
                          dateWindow: active ? null : item.departureDate,
                        }))
                      }
                      className={cn(
                        "flex min-w-[144px] shrink-0 snap-start flex-col justify-between gap-1 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/80 bg-background/50 text-foreground hover:border-primary/40 hover:bg-secondary/50"
                      )}
                    >
                      <span className="text-xs font-semibold whitespace-nowrap tabular-nums">
                        {item.weekdayShort}, {item.dayMonthLabel}
                      </span>

                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={cn(
                            "font-mono text-xs font-bold whitespace-nowrap tabular-nums sm:text-sm",
                            active
                              ? "text-primary-foreground"
                              : isBestFare
                                ? "text-status-success"
                                : "text-foreground"
                          )}
                        >
                          {item.lowestPkr !== null
                            ? formatPkr(item.lowestPkr)
                            : "Check rates"}
                        </span>
                        {isBestFare ? (
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.5 text-xs leading-none font-semibold whitespace-nowrap",
                              active
                                ? "bg-gold/20 text-gold"
                                : "bg-status-success-bg text-status-success"
                            )}
                          >
                            Best
                          </span>
                        ) : null}
                      </div>

                      <span
                        className={cn(
                          "text-xs whitespace-nowrap tabular-nums",
                          active
                            ? "text-primary-foreground/80"
                            : "text-muted-foreground"
                        )}
                      >
                        {item.flightCount}{" "}
                        {item.flightCount === 1 ? "departure" : "departures"}
                        {item.durationRangeLabel
                          ? ` · ${item.durationRangeLabel}`
                          : ""}
                      </span>
                    </button>
                  )
                })}
              </div>

              {stripScrollState.right ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-card via-card/75 to-transparent"
                />
              ) : null}
            </div>

            {stripScrollState.right ? (
              <button
                type="button"
                aria-label="Scroll dates right"
                onClick={() => scrollDateStrip(1)}
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-primary/40 hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Main 2-Column Layout: Sticky Left Facets + Right Sort/Chips/Flight Cards */}
      <div className="flex flex-col items-start gap-5 lg:flex-row">
        {/* Sticky Desktop Facet Sidebar */}
        <aside
          aria-label="Filter Umrah flights and hotels"
          data-lenis-prevent
          className="hidden w-[272px] shrink-0 rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
        >
          {renderFilterSidebarContent()}
        </aside>

        {/* Rounded Bottom Mobile Filter Sheet */}
        <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="flex h-[85dvh] max-h-[85dvh] w-full flex-col gap-0 rounded-t-3xl border-t border-border bg-card p-0 data-[side=bottom]:h-[85dvh] lg:hidden"
          >
            <div
              aria-hidden="true"
              className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-border"
            />
            <SheetHeader className="flex flex-row items-center justify-between gap-3 border-b border-border px-5 pt-3 pb-3.5 text-left">
              <div className="min-w-0">
                <SheetTitle className="text-base font-bold tracking-[-0.02em] text-foreground">
                  Filter Packages
                </SheetTitle>
                <SheetDescription className="sr-only">
                  Refine flights, hotels, distances, and room tiers.
                </SheetDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {activeFilterCount > 0 ? (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={clearAllFilters}
                    className="h-auto px-1.5 py-1 text-xs font-semibold text-primary"
                  >
                    Reset all
                  </Button>
                ) : null}
                <SheetClose
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Close filters"
                      className="text-muted-foreground hover:text-foreground"
                    />
                  }
                >
                  <X className="size-4" aria-hidden="true" />
                </SheetClose>
              </div>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto px-5 py-3">
              {mobileFiltersOpen
                ? renderFilterSidebarContent({ hideHeader: true })
                : null}
            </div>
            <div className="border-t border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <Button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="min-h-11 w-full rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-primary-hover sm:text-sm"
              >
                Show {displayedBoard.totalFlights}{" "}
                {displayedBoard.totalFlights === 1 ? "Departure" : "Departures"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* Flight Group Cards Column */}
        <div className="flex w-full min-w-0 flex-1 flex-col gap-3.5">
          {/* 1-Click Horizontal Results & Sort Bar */}
          <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2.5 sm:flex-row sm:items-center sm:px-4">
            <div
              aria-live="polite"
              className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
            >
              <span className="text-sm font-bold text-foreground tabular-nums">
                {activeFilterCount > 0 ||
                displayedBoard.totalFlights !== routeBaselineFlights
                  ? `${displayedBoard.totalFlights} of ${routeBaselineFlights} ${routeBaselineFlights === 1 ? "departure" : "departures"}`
                  : `${displayedBoard.totalFlights} ${displayedBoard.totalFlights === 1 ? "departure" : "departures"}`}
              </span>
              {isPending || isSyncPending ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-primary">
                  <Spinner
                    className="size-3 text-primary motion-reduce:animate-none"
                    aria-label="Updating flight board"
                  />
                  <span>Updating…</span>
                </span>
              ) : syncError ? (
                <span className="text-xs text-muted-foreground">
                  (showing loaded departures)
                </span>
              ) : null}
            </div>

            <div
              role="group"
              aria-label="Sort Umrah departures"
              className="flex max-w-full [scrollbar-width:none] items-center gap-1 overflow-x-auto rounded-xl border border-border bg-secondary/50 p-1 [&::-webkit-scrollbar]:hidden"
            >
              {BOARD_SORT_PILLS.map((opt) => {
                const isSortActive = filters.sort === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isSortActive}
                    onClick={() =>
                      updateFilters((prev) => ({ ...prev, sort: opt.value }))
                    }
                    className={cn(
                      "min-h-8 shrink-0 rounded-lg px-2.5 py-1 text-xs whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                      isSortActive
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "font-medium text-muted-foreground hover:bg-secondary/70 hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Active Filter Chips */}
          {activeFilterCount > 0 ? (
            <div
              aria-label="Active filters"
              className="flex flex-wrap items-center gap-1.5"
            >
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleRemoveFilterChip(chip)}
                  aria-label={`Remove ${chip.label} filter`}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/45 hover:bg-secondary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <span>{chip.label}</span>
                  <X
                    className="size-3 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>
              ))}
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex min-h-8 items-center rounded-full px-2.5 py-1 text-xs font-semibold text-primary underline-offset-4 transition-colors hover:bg-secondary/60 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                Clear all
              </button>
            </div>
          ) : null}

          {displayedBoard.flights.length === 0 && isSyncPending ? (
            <div
              aria-busy="true"
              aria-label="Loading matching Umrah departures"
              className="flex flex-col gap-3.5"
            >
              {Array.from({ length: 4 }, (_, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5 md:grid-cols-12"
                >
                  <div className="flex items-center gap-3 md:col-span-3">
                    <Skeleton className="h-10 w-16 shrink-0 rounded-xl" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <Skeleton className="h-4 w-28" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 md:col-span-6">
                    <Skeleton className="h-5 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                  </div>
                  <div className="flex flex-col gap-2 border-t border-border pt-3 md:col-span-3 md:items-end md:border-t-0 md:border-l md:pt-0 md:pl-4">
                    <Skeleton className="h-6 w-28" />
                    <Skeleton className="h-10 w-36 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : displayedBoard.flights.length === 0 && syncError ? (
            <Empty className="border bg-card p-7 sm:p-9">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <RotateCcw aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle className="text-xl font-bold tracking-[-0.02em] text-foreground">
                  Unable to load updated departures right now
                </EmptyTitle>
                <EmptyDescription>
                  We hit a temporary connection issue fetching filtered Umrah
                  departures. Try again now, or clear your filters to return to
                  the loaded schedule.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="max-w-lg">
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <Button
                    type="button"
                    onClick={() =>
                      setSyncStatus({ requestKey: "", state: "ready" })
                    }
                    className="min-h-11 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10"
                  >
                    <RotateCcw data-icon="inline-start" aria-hidden="true" />
                    <span>Try Again</span>
                  </Button>
                  {activeFilterCount > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={clearAllFilters}
                      className="min-h-11 border-border bg-background px-4 text-xs font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10"
                    >
                      <span>Clear all filters</span>
                    </Button>
                  ) : null}
                  <Button
                    nativeButton={false}
                    variant="secondary"
                    render={
                      <a
                        href={waFallbackHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-wa-surface="flight_board_sync_error"
                        data-wa-city={lockedGatewayCode ?? undefined}
                      />
                    }
                    className="min-h-11 border border-border px-4 text-xs font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10"
                  >
                    <MessageCircle
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                    <span>WhatsApp Desk</span>
                  </Button>
                </div>
              </EmptyContent>
            </Empty>
          ) : displayedBoard.flights.length === 0 ? (
            <Empty className="border bg-card p-7 sm:p-9">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Compass aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle className="text-xl font-bold tracking-[-0.02em] text-foreground">
                  No Umrah Flights Match Your Current Filters
                </EmptyTitle>
                <EmptyDescription>
                  Clear one or more hotel, road, airline, or distance filters to
                  restore matching departures, or build a custom flexible-date
                  itinerary with our Askari 10 desk.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent className="max-w-lg">
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {activeFilterCount > 0 ? (
                    <Button
                      type="button"
                      onClick={clearAllFilters}
                      className="min-h-10 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                    >
                      <RotateCcw data-icon="inline-start" aria-hidden="true" />
                      <span>Clear all filters</span>
                    </Button>
                  ) : null}
                  <Button
                    nativeButton={false}
                    variant="outline"
                    render={<Link href="/custom-umrah" />}
                    className="min-h-10 border-border bg-background px-4 text-xs font-semibold text-primary"
                  >
                    <Compass data-icon="inline-start" aria-hidden="true" />
                    <span>Build Custom Umrah</span>
                  </Button>
                  <Button
                    nativeButton={false}
                    variant="secondary"
                    render={
                      <a
                        href={waFallbackHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-wa-surface="flight_board_empty_state"
                        data-wa-city={lockedGatewayCode ?? undefined}
                      />
                    }
                    className="min-h-10 border border-border px-4 text-xs font-semibold text-primary"
                  >
                    <MessageCircle
                      data-icon="inline-start"
                      aria-hidden="true"
                    />
                    <span>WhatsApp Desk</span>
                  </Button>
                </div>
              </EmptyContent>
            </Empty>
          ) : (
            <div
              className={cn(
                "flex flex-col gap-3.5 transition-opacity motion-reduce:transition-none",
                isSyncPending && "opacity-75"
              )}
            >
              {displayedBoard.flights.map((flight) => {
                const flightKey = flight.departureId ?? flight.packageId
                return (
                  <UmrahFlightBoardCard
                    key={flightKey}
                    flight={flight}
                    isExpanded={expandedFlightKey === flightKey}
                    onToggleExpand={handleToggleExpandFlight}
                    filters={filters}
                    agencyWhatsapp={agencyWhatsapp}
                    onOpenBookingDrawer={openBookingDrawer}
                  />
                )
              })}
            </div>
          )}

          {/* Bottom Pagination */}
          {totalPages > 1 ? (
            <div className="mt-2 rounded-2xl border border-border bg-card px-4 py-3">
              <Pagination>
                <PaginationContent className="w-full justify-between gap-2">
                  <PaginationItem>
                    <PaginationPrevious
                      href={buildPageHref({
                        ...filters,
                        page: Math.max(1, filters.page - 1),
                      })}
                      aria-disabled={filters.page <= 1 ? true : undefined}
                      onClick={(e) => {
                        e.preventDefault()
                        if (filters.page <= 1) return
                        pushFilterUpdate({
                          ...filters,
                          page: Math.max(1, filters.page - 1),
                        })
                      }}
                      className={cn(
                        filters.page <= 1 && "pointer-events-none opacity-50"
                      )}
                    />
                  </PaginationItem>

                  <div className="flex flex-wrap items-center justify-center gap-1">
                    {pageNumbers.map((pageToken, idx) =>
                      pageToken === "ellipsis" ? (
                        <PaginationItem key={`ellipsis-${idx}`}>
                          <PaginationEllipsis />
                        </PaginationItem>
                      ) : (
                        <PaginationItem key={pageToken}>
                          <PaginationLink
                            href={buildPageHref({
                              ...filters,
                              page: pageToken,
                            })}
                            isActive={filters.page === pageToken}
                            onClick={(e) => {
                              e.preventDefault()
                              if (pageToken === filters.page) return
                              pushFilterUpdate({
                                ...filters,
                                page: pageToken,
                              })
                            }}
                            className="tabular-nums"
                          >
                            {pageToken}
                          </PaginationLink>
                        </PaginationItem>
                      )
                    )}
                  </div>

                  <PaginationItem>
                    <PaginationNext
                      href={buildPageHref({
                        ...filters,
                        page: Math.min(totalPages, filters.page + 1),
                      })}
                      aria-disabled={
                        !displayedBoard.hasMore && filters.page >= totalPages
                          ? true
                          : undefined
                      }
                      onClick={(e) => {
                        e.preventDefault()
                        if (
                          !displayedBoard.hasMore &&
                          filters.page >= totalPages
                        ) {
                          return
                        }
                        pushFilterUpdate({
                          ...filters,
                          page: Math.min(totalPages, filters.page + 1),
                        })
                      }}
                      className={cn(
                        !displayedBoard.hasMore &&
                          filters.page >= totalPages &&
                          "pointer-events-none opacity-50"
                      )}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          ) : null}
        </div>
      </div>

      {/* Mobile Floating Filter Pill */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 lg:hidden print:hidden">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground shadow-xl transition-transform hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-95 motion-reduce:transform-none motion-reduce:transition-none sm:text-sm"
        >
          <SlidersHorizontal className="size-4 text-gold" aria-hidden="true" />
          <span>Filters</span>
          {activeFilterCount > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-gold px-1.5 py-0.5 font-mono text-xs leading-none font-bold text-primary tabular-nums">
              {activeFilterCount}
              <span className="sr-only"> active</span>
            </span>
          ) : null}
        </button>
      </div>

      {/* Booking Slide-Over Drawer */}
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

export interface UmrahFlightOptionsMatrixProps {
  flight: PublicFlightGroupCardDto
  options: ReadonlyArray<PublicFlightHotelOptionDto>
  totalMatching: number
  highlightedOptionCode?: string | null
  agencyWhatsapp: string
}

const DEPARTURE_ID_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function OptionCodeQueryHydrator({
  onResolveOpt,
  onResolveDepartureId,
}: {
  onResolveOpt: (optCode: string | null) => void
  onResolveDepartureId: (departureId: string | null) => void
}): null {
  const searchParams = useSearchParams()
  const optCode = searchParams?.get("opt")?.trim() || null
  const rawDepId = searchParams?.get("departureId")?.trim() || ""
  const departureId = DEPARTURE_ID_UUID_RE.test(rawDepId) ? rawDepId : null

  useEffect(() => {
    onResolveOpt(optCode)
  }, [onResolveOpt, optCode])

  useEffect(() => {
    if (departureId) {
      onResolveDepartureId(departureId)
    }
  }, [onResolveDepartureId, departureId])

  return null
}

/**
 * Interactive hotel combination matrix for `/umrah-packages/[slug]` detail pages (`Spec 0032` / `Spec 0034`).
 * Supports instant local filtering, room-tier column emphasis, `<Suspense>` `?opt=` highlighting,
 * live `art:select-batch` switching via `/api/public/umrah-flights/[slug]/options?departureId=...`,
 * and clicking any positive PKR cell to launch `<UmrahOptionBookingDrawer />`.
 */
export function UmrahFlightOptionsMatrix({
  flight,
  options,
  totalMatching,
  highlightedOptionCode,
  agencyWhatsapp,
}: UmrahFlightOptionsMatrixProps): React.ReactElement {
  const propsBaseKey = `${flight.packageId}:${flight.departureId ?? ""}`
  const [batchState, setBatchState] = useState<{
    baseKey: string
    flight: PublicFlightGroupCardDto
    options: ReadonlyArray<PublicFlightHotelOptionDto>
    totalMatching: number
  }>({
    baseKey: propsBaseKey,
    flight,
    options,
    totalMatching,
  })

  const activeFlight =
    batchState.baseKey === propsBaseKey ? batchState.flight : flight
  const activeOptions =
    batchState.baseKey === propsBaseKey ? batchState.options : options
  const activeTotalMatching =
    batchState.baseKey === propsBaseKey
      ? batchState.totalMatching
      : totalMatching

  const [isBatchLoading, setIsBatchLoading] = useState(false)
  const [batchSwitchError, setBatchSwitchError] = useState<string | null>(null)
  const [hydratedOptCode, setHydratedOptCode] = useState<string | null>(null)
  const [selectedPreviewOptionCode, setSelectedPreviewOptionCode] = useState<
    string | null
  >(null)

  const handleResolveOpt = useCallback((optCode: string | null) => {
    setHydratedOptCode(optCode)
  }, [])

  const effectiveHighlightedOptionCode =
    hydratedOptCode ?? highlightedOptionCode ?? null

  const currentSlugRef = useRef(activeFlight.slug)
  const currentDepartureIdRef = useRef(activeFlight.departureId)
  const propsBaseKeyRef = useRef(propsBaseKey)
  const batchAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    currentSlugRef.current = activeFlight.slug
    currentDepartureIdRef.current = activeFlight.departureId
    propsBaseKeyRef.current = propsBaseKey
  }, [activeFlight.slug, activeFlight.departureId, propsBaseKey])

  const loadBatchById = useCallback((batchId: string | null) => {
    if (!batchId || batchId === currentDepartureIdRef.current) {
      return
    }

    batchAbortRef.current?.abort()
    const controller = new AbortController()
    batchAbortRef.current = controller
    setIsBatchLoading(true)
    setBatchSwitchError(null)

    const url = `/api/public/umrah-flights/${encodeURIComponent(
      currentSlugRef.current
    )}/options?departureId=${encodeURIComponent(batchId)}&limit=600`

    void fetch(url, { method: "GET", signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json()) as {
          success?: boolean
          flight?: PublicFlightGroupCardDto
          totalMatching?: number
          options?: PublicFlightHotelOptionDto[]
          error?: string
        }
        if (!res.ok || !json.success || !json.flight || !json.options) {
          throw new Error(
            json.error ?? "Unable to load selected departure batch."
          )
        }
        setBatchState({
          baseKey: propsBaseKeyRef.current,
          flight: json.flight,
          options: json.options,
          totalMatching: json.totalMatching ?? json.options.length,
        })
        setSelectedPreviewOptionCode(null)
        setIsBatchLoading(false)
        window.dispatchEvent(
          new CustomEvent("art:batch-changed", {
            detail: { batchId: json.flight.departureId ?? batchId },
          })
        )
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return
        }
        setIsBatchLoading(false)
        setBatchSwitchError(
          err instanceof Error
            ? err.message
            : "Unable to load selected departure batch."
        )
      })
  }, [])

  useEffect(() => {
    const handleSelectBatch = (ev: Event) => {
      const batchId = (ev as CustomEvent<{ batchId?: string }>).detail?.batchId
      if (batchId) {
        loadBatchById(batchId)
      }
    }

    window.addEventListener("art:select-batch", handleSelectBatch)
    return () => {
      window.removeEventListener("art:select-batch", handleSelectBatch)
      batchAbortRef.current?.abort()
    }
  }, [loadBatchById])

  const [, startMatrixTransition] = useTransition()
  const [searchQuery, setSearchQuery] = useState("")
  const [focusRoom, setFocusRoom] = useState<UmrahRoomTypeFilter>("any")
  const [sortBy, setSortBy] = useState<MatrixSortKey>("price_asc")
  const deferredSearchQuery = useDeferredValue(searchQuery)
  const deferredFocusRoom = useDeferredValue(focusRoom)
  const deferredSortBy = useDeferredValue(sortBy)
  const [extraOptionsState, setExtraOptionsState] = useState<{
    baseKey: string
    options: PublicFlightHotelOptionDto[]
  }>({ baseKey: "", options: [] })
  const [isLoadingMoreServer, setIsLoadingMoreServer] = useState(false)
  const [loadMoreServerError, setLoadMoreServerError] = useState<string | null>(
    null
  )

  const currentBatchKey = `${activeFlight.packageId}:${activeFlight.departureId ?? ""}`
  const activeDisplayTitle = useMemo(
    () =>
      formatPublicUmrahTitle({
        title: activeFlight.title,
        durationDays: activeFlight.durationDays,
        gatewayCityName: activeFlight.gatewayCityName,
        packageMode: activeFlight.packageMode,
      }),
    [
      activeFlight.title,
      activeFlight.durationDays,
      activeFlight.gatewayCityName,
      activeFlight.packageMode,
    ]
  )
  const combinedOptions = useMemo(() => {
    const extra =
      extraOptionsState.baseKey === currentBatchKey
        ? extraOptionsState.options
        : []
    if (extra.length === 0) return activeOptions
    const seen = new Set(activeOptions.map((o) => o.optionCode))
    const out = [...activeOptions]
    for (const opt of extra) {
      if (!seen.has(opt.optionCode)) {
        seen.add(opt.optionCode)
        out.push(opt)
      }
    }
    return out
  }, [activeOptions, extraOptionsState, currentBatchKey])

  const indexedOptions = useMemo(
    () =>
      combinedOptions.map((opt) => ({
        opt,
        searchHay: [
          opt.title,
          opt.makkahHotelName,
          opt.makkahRoad ?? "",
          opt.makkahDistanceLabel,
          opt.madinahHotelName ?? "",
          opt.madinahRoad ?? "",
          opt.madinahDistanceLabel ?? "",
        ]
          .join(" ")
          .toLowerCase(),
      })),
    [combinedOptions]
  )

  const matrixFilterKey = `${currentBatchKey}|${deferredSearchQuery.trim()}|${deferredFocusRoom}|${deferredSortBy}|${effectiveHighlightedOptionCode ?? ""}`
  const [pageState, setPageState] = useState<{
    key: string
    page: number
  }>({ key: matrixFilterKey, page: 1 })
  const currentPage = pageState.key === matrixFilterKey ? pageState.page : 1
  const setCurrentPage = useCallback(
    (nextPage: number) => {
      startMatrixTransition(() => {
        setPageState({ key: matrixFilterKey, page: nextPage })
      })
    },
    [matrixFilterKey]
  )

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [selectedOption, setSelectedOption] =
    useState<PublicFlightHotelOptionDto | null>(null)
  const [selectedRoom, setSelectedRoom] = useState<
    UmrahRoomOccupancyKey | undefined
  >(undefined)
  const [drawerPassengers, setDrawerPassengers] = useState<
    | {
        adults?: number
        children?: number
        childrenWithoutBed?: number
        infants?: number
      }
    | undefined
  >(undefined)

  const combinedOptionsRef = useRef(combinedOptions)
  const activeOptionsRef = useRef(activeOptions)
  const activeFlightRef = useRef(activeFlight)
  useEffect(() => {
    combinedOptionsRef.current = combinedOptions
    activeOptionsRef.current = activeOptions
    activeFlightRef.current = activeFlight
  }, [combinedOptions, activeOptions, activeFlight])

  useEffect(() => {
    const handleSelectOption = (ev: Event) => {
      const code = (ev as CustomEvent<{ optionCode?: string }>).detail
        ?.optionCode
      if (!code) return
      const matched = combinedOptionsRef.current.find(
        (o) => o.optionCode === code
      )
      if (matched) {
        setSelectedPreviewOptionCode(matched.optionCode)
      }
    }

    const handleOpenMatrixDrawer = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          optionCode?: string
          roomType?: UmrahRoomOccupancyKey
          adults?: number
          children?: number
          childrenWithoutBed?: number
          infants?: number
        }>
      ).detail
      const targetOpt =
        (detail?.optionCode
          ? combinedOptionsRef.current.find(
              (o) => o.optionCode === detail.optionCode
            )
          : undefined) ??
        combinedOptionsRef.current[0] ??
        activeOptionsRef.current[0]
      if (!targetOpt) return

      const resolvedRoom =
        detail?.roomType ?? targetOpt.lowestPositiveRoomType ?? "quad"
      const currentFlight = activeFlightRef.current
      trackPublicEvent("flight_option_selected", {
        package_slug: currentFlight.slug,
        departure_id: currentFlight.departureId ?? null,
        option_code: targetOpt.optionCode,
        room_type: resolvedRoom,
        retail_price_pkr: getRoomPrice(targetOpt, resolvedRoom),
      })

      const hasPassengers =
        detail?.adults !== undefined ||
        detail?.children !== undefined ||
        detail?.childrenWithoutBed !== undefined ||
        detail?.infants !== undefined
      setDrawerPassengers(
        hasPassengers
          ? {
              adults: detail?.adults,
              children: detail?.children,
              childrenWithoutBed: detail?.childrenWithoutBed,
              infants: detail?.infants,
            }
          : undefined
      )
      setSelectedOption(targetOpt)
      setSelectedRoom(resolvedRoom)
      setDrawerOpen(true)
    }

    window.addEventListener("art:select-option", handleSelectOption)
    window.addEventListener("art:open-matrix-drawer", handleOpenMatrixDrawer)
    return () => {
      window.removeEventListener("art:select-option", handleSelectOption)
      window.removeEventListener(
        "art:open-matrix-drawer",
        handleOpenMatrixDrawer
      )
    }
  }, [])

  const filteredAndSorted = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase()
    const filtered: PublicFlightHotelOptionDto[] = []
    for (const entry of indexedOptions) {
      const opt = entry.opt
      if (
        deferredFocusRoom !== "any" &&
        getRoomPrice(opt, deferredFocusRoom) <= 0
      ) {
        continue
      }
      if (q && !entry.searchHay.includes(q)) {
        continue
      }
      filtered.push(opt)
    }

    filtered.sort((a, b) => {
      if (effectiveHighlightedOptionCode) {
        const aHit = a.optionCode === effectiveHighlightedOptionCode
        const bHit = b.optionCode === effectiveHighlightedOptionCode
        if (aHit !== bHit) return aHit ? -1 : 1
      }
      if (deferredSortBy === "makkah_distance_asc") {
        if (a.makkahIsShuttle !== b.makkahIsShuttle) {
          return a.makkahIsShuttle ? 1 : -1
        }
        const ma = a.makkahDistanceMeters ?? 999_999
        const mb = b.makkahDistanceMeters ?? 999_999
        if (ma !== mb) return ma - mb
      } else if (deferredSortBy === "stars_desc") {
        const sa = a.makkahStars ?? 0
        const sb = b.makkahStars ?? 0
        if (sb !== sa) return sb - sa
      }

      const pa =
        deferredFocusRoom === "any"
          ? (a.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER)
          : getRoomPrice(a, deferredFocusRoom) || Number.MAX_SAFE_INTEGER
      const pb =
        deferredFocusRoom === "any"
          ? (b.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER)
          : getRoomPrice(b, deferredFocusRoom) || Number.MAX_SAFE_INTEGER
      return pa - pb
    })

    return filtered
  }, [
    indexedOptions,
    deferredSearchQuery,
    deferredFocusRoom,
    deferredSortBy,
    effectiveHighlightedOptionCode,
  ])

  const activePreviewOptionCode =
    selectedPreviewOptionCode ??
    effectiveHighlightedOptionCode ??
    filteredAndSorted[0]?.optionCode ??
    null

  const hasAnyQuintPrice = useMemo(
    () => combinedOptions.some((o) => o.quintPricePkr > 0),
    [combinedOptions]
  )
  const activeRoomColumns = useMemo(
    () =>
      ROOM_OCCUPANCY_COLUMNS.filter(
        (col) =>
          col.key !== "quint" ||
          hasAnyQuintPrice ||
          deferredFocusRoom === "quint"
      ),
    [hasAnyQuintPrice, deferredFocusRoom]
  )

  const handlePreviewOption = useCallback((opt: PublicFlightHotelOptionDto) => {
    setSelectedPreviewOptionCode(opt.optionCode)
    window.dispatchEvent(
      new CustomEvent("art:option-selected", {
        detail: { option: opt },
      })
    )
    const showcaseEl = document.getElementById("package-detail-showcase")
    if (showcaseEl) {
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      showcaseEl.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "start",
      })
    }
  }, [])

  const totalMatrixPages = Math.max(
    1,
    Math.ceil(filteredAndSorted.length / DETAIL_MATRIX_PAGE_SIZE)
  )
  const safeCurrentPage = Math.min(currentPage, totalMatrixPages)
  const pageStartIndex = (safeCurrentPage - 1) * DETAIL_MATRIX_PAGE_SIZE
  const pagedOptions = useMemo(
    () =>
      filteredAndSorted.slice(
        pageStartIndex,
        pageStartIndex + DETAIL_MATRIX_PAGE_SIZE
      ),
    [filteredAndSorted, pageStartIndex]
  )

  const handleLoadMoreServerOptions = useCallback(async () => {
    if (isLoadingMoreServer || combinedOptions.length >= activeTotalMatching) {
      return
    }
    setIsLoadingMoreServer(true)
    setLoadMoreServerError(null)
    const reqBatchKey = currentBatchKey
    try {
      const sp = new URLSearchParams()
      if (activeFlight.departureId) {
        sp.set("departureId", activeFlight.departureId)
      }
      sp.set("offset", String(combinedOptions.length))
      sp.set("limit", "200")
      const res = await fetch(
        `/api/public/umrah-flights/${encodeURIComponent(activeFlight.slug)}/options?${sp.toString()}`,
        { method: "GET" }
      )
      const json = (await res.json()) as {
        success?: boolean
        options?: PublicFlightHotelOptionDto[]
        error?: string
      }
      if (!res.ok || !json.success || !Array.isArray(json.options)) {
        throw new Error(json.error ?? "Unable to load more hotel options.")
      }
      setExtraOptionsState((prev) => ({
        baseKey: reqBatchKey,
        options:
          prev.baseKey === reqBatchKey
            ? [...prev.options, ...json.options!]
            : json.options!,
      }))
    } catch (err) {
      setLoadMoreServerError(
        err instanceof Error
          ? err.message
          : "Unable to load more hotel options."
      )
    } finally {
      setIsLoadingMoreServer(false)
    }
  }, [
    isLoadingMoreServer,
    combinedOptions.length,
    activeTotalMatching,
    currentBatchKey,
    activeFlight.departureId,
    activeFlight.slug,
  ])

  useEffect(() => {
    trackPublicEvent("umrah_package_viewed", {
      package_slug: activeFlight.slug,
      tier: activeFlight.tier,
      package_mode: activeFlight.packageMode,
      departure_city: activeFlight.gatewayCode ?? null,
    })
  }, [
    activeFlight.slug,
    activeFlight.tier,
    activeFlight.packageMode,
    activeFlight.gatewayCode,
  ])

  const openDrawer = (
    opt: PublicFlightHotelOptionDto,
    room?: UmrahRoomOccupancyKey
  ) => {
    const resolvedRoom = room ?? opt.lowestPositiveRoomType ?? "quad"
    trackPublicEvent("flight_option_selected", {
      package_slug: activeFlight.slug,
      departure_id: activeFlight.departureId ?? null,
      option_code: opt.optionCode,
      room_type: resolvedRoom,
      retail_price_pkr: getRoomPrice(opt, resolvedRoom),
    })
    setDrawerPassengers(undefined)
    setSelectedOption(opt)
    setSelectedRoom(resolvedRoom)
    setDrawerOpen(true)
  }

  return (
    <section
      id="reserve-seats"
      aria-labelledby="all-hotel-combinations-heading"
      className="flex scroll-mt-20 flex-col gap-4"
    >
      <Suspense fallback={null}>
        <OptionCodeQueryHydrator
          onResolveOpt={handleResolveOpt}
          onResolveDepartureId={loadBatchById}
        />
      </Suspense>

      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <h2
            id="all-hotel-combinations-heading"
            className="text-2xl font-bold tracking-[-0.02em] text-foreground"
          >
            Available Hotel Combinations on This Departure
          </h2>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Click any published PKR room price to calculate your family total
            and reserve online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeFlight.packageMode !== "land_only" &&
          (activeFlight.batchCode || activeFlight.outboundDate) ? (
            <Badge
              variant="outline"
              className="border-gold-border bg-secondary font-mono text-xs font-semibold text-primary tabular-nums"
            >
              {maskPublicVendorCode(activeFlight.batchCode) ||
                activeFlight.gatewayCode}
              {activeFlight.outboundDate
                ? ` (${formatDisplayDate(activeFlight.outboundDate)})`
                : ""}
            </Badge>
          ) : null}
          {isBatchLoading ? (
            <Spinner
              className="text-primary"
              aria-label="Loading selected batch prices"
            />
          ) : null}
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {filteredAndSorted.length > 0
              ? `Showing ${pageStartIndex + 1}–${pageStartIndex + pagedOptions.length} of ${filteredAndSorted.length} combinations`
              : `0 of ${activeTotalMatching > 0 ? activeTotalMatching : combinedOptions.length} combinations`}
          </span>
        </div>
      </div>

      {batchSwitchError ? (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertCircle aria-hidden="true" />
          <AlertTitle>Batch Price Lookup Error</AlertTitle>
          <AlertDescription>{batchSwitchError}</AlertDescription>
        </Alert>
      ) : null}

      {/* Controls Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xs lg:flex-row lg:items-center">
        <InputGroup className="h-10 w-full bg-background lg:max-w-sm">
          <InputGroupAddon align="inline-start">
            <Search aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search Makkah or Madinah hotel, road, or distance"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search Makkah or Madinah hotel, road, distance…"
            className="text-xs sm:text-sm"
          />
          {searchQuery ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                aria-label="Clear hotel search"
                onClick={() => setSearchQuery("")}
              >
                <X aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          ) : null}
        </InputGroup>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[focusRoom]}
            onValueChange={(vals) => {
              const next = vals[0] as UmrahRoomTypeFilter | undefined
              if (next) {
                startMatrixTransition(() => {
                  setFocusRoom(next)
                })
              }
            }}
            aria-label="Highlight room occupancy tier"
            className="flex-wrap rounded-xl border border-border bg-secondary/60 p-1"
          >
            {ROOM_TYPE_PILLS.map((pill) => (
              <ToggleGroupItem
                key={pill.key}
                value={pill.key}
                className="min-h-8 rounded-lg px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:text-primary-foreground motion-reduce:transition-none"
              >
                {pill.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <Select
            items={MATRIX_SORT_ITEMS}
            value={sortBy}
            onValueChange={(nextVal) => {
              if (
                nextVal === "price_asc" ||
                nextVal === "makkah_distance_asc" ||
                nextVal === "stars_desc"
              ) {
                startMatrixTransition(() => {
                  setSortBy(nextVal)
                })
              }
            }}
          >
            <SelectTrigger
              aria-label="Sort hotel combinations"
              className="min-h-10 rounded-xl bg-background px-3 text-xs font-semibold text-foreground data-[size=default]:h-10"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {MATRIX_SORT_ITEMS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    Sort: {opt.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Mobile & Tablet Combination Cards (<lg) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
        {filteredAndSorted.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card shadow-2xs md:col-span-2">
            <Empty className="border-0 py-8">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Building2 aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>No Matching Hotel Combinations</EmptyTitle>
                <EmptyDescription>
                  No hotel combinations match your filter. Clear the search box
                  or switch room tier to view all available stays.
                </EmptyDescription>
              </EmptyHeader>
              {searchQuery || focusRoom !== "any" ? (
                <EmptyContent>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      startMatrixTransition(() => {
                        setSearchQuery("")
                        setFocusRoom("any")
                      })
                    }}
                  >
                    <RotateCcw data-icon="inline-start" aria-hidden="true" />
                    <span>Reset filters</span>
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          </div>
        ) : (
          pagedOptions.map((opt) => {
            const isPinned = Boolean(
              activePreviewOptionCode &&
              opt.optionCode === activePreviewOptionCode
            )
            return (
              <MobileFlightOptionCard
                key={opt.optionCode}
                flight={activeFlight}
                option={opt}
                focusRoom={deferredFocusRoom}
                agencyWhatsapp={agencyWhatsapp}
                isPinned={isPinned}
                isPreviewSelected={isPinned}
                onPreviewOption={handlePreviewOption}
                onSelectRoom={openDrawer}
              />
            )
          })
        )}
      </div>

      {/* Desktop Matrix Table (lg+) */}
      <div className="hidden overflow-hidden rounded-2xl border border-border bg-card shadow-2xs lg:block">
        <Table className="w-full table-fixed text-xs">
          <caption className="sr-only">
            Makkah and Madinah hotel combinations and PKR room prices for{" "}
            {activeFlight.title}
          </caption>
          <colgroup>
            <col className="w-[25%]" />
            <col className="w-[23%]" />
            {activeRoomColumns.map((col) => (
              <col key={col.key} />
            ))}
            <col className="w-[152px]" />
          </colgroup>
          <TableHeader className="bg-secondary text-primary">
            <TableRow className="hover:bg-secondary">
              {resolveOrderedHaramainStayDisplay({
                arrivalAirportCode: activeFlight.arrivalAirportCode,
                citySequence: activeFlight.citySequence,
                stays: pagedOptions[0]?.stays,
                makkahNights: activeFlight.makkahNights,
                madinahNights: activeFlight.madinahNights,
                packageMode: activeFlight.packageMode,
              }).cityOrder.map((cityKey) =>
                cityKey === "makkah" ? (
                  <TableHead
                    key="detail-hdr-makkah"
                    scope="col"
                    className="px-2.5 py-3 font-bold lg:px-3.5"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <KaabaIcon
                        className="size-3.5 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>Makkah Hotel</span>
                    </span>
                  </TableHead>
                ) : (
                  <TableHead
                    key="detail-hdr-madinah"
                    scope="col"
                    className="px-2.5 py-3 font-bold lg:px-3.5"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <MadinahDomeIcon
                        className="size-3.5 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>Madinah Hotel</span>
                    </span>
                  </TableHead>
                )
              )}
              {activeRoomColumns.map((col) => (
                <TableHead
                  key={col.key}
                  scope="col"
                  className={cn(
                    "px-1.5 py-3 text-right font-bold lg:px-2.5",
                    deferredFocusRoom === col.key &&
                      "bg-primary/10 text-primary"
                  )}
                >
                  {col.label}
                </TableHead>
              ))}
              <TableHead
                scope="col"
                className="px-2.5 py-3 text-right font-bold lg:px-3.5"
              >
                Reserve
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredAndSorted.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={3 + activeRoomColumns.length}
                  className="p-0"
                >
                  <Empty className="border-0 py-8">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Building2 aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No Matching Hotel Combinations</EmptyTitle>
                      <EmptyDescription>
                        No hotel combinations match your filter. Clear the
                        search box or switch room tier to view all available
                        stays.
                      </EmptyDescription>
                    </EmptyHeader>
                    {searchQuery || focusRoom !== "any" ? (
                      <EmptyContent>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            startMatrixTransition(() => {
                              setSearchQuery("")
                              setFocusRoom("any")
                            })
                          }}
                        >
                          <RotateCcw
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          <span>Reset filters</span>
                        </Button>
                      </EmptyContent>
                    ) : null}
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              pagedOptions.map((opt) => {
                const isPinned = Boolean(
                  activePreviewOptionCode &&
                  opt.optionCode === activePreviewOptionCode
                )
                const cheapestTier = opt.lowestPositiveRoomType
                const optionMeta = getOptionScopedMeta(
                  activeFlight,
                  opt,
                  deferredFocusRoom
                )
                const preferredBookingRoom: UmrahRoomOccupancyKey =
                  deferredFocusRoom !== "any" &&
                  getRoomPrice(opt, deferredFocusRoom) > 0
                    ? deferredFocusRoom
                    : (opt.lowestPositiveRoomType ?? "quad")
                const makkahDisplay = formatHotelDisplayName(
                  opt.makkahHotelName
                )
                const detailRowWinner = resolveOptionTierWinner(
                  opt,
                  deferredFocusRoom
                )
                const detailOrdered = resolveOrderedHaramainStayDisplay({
                  arrivalAirportCode: activeFlight.arrivalAirportCode,
                  citySequence: activeFlight.citySequence,
                  stays: opt.stays,
                  makkahNights: opt.makkahNights,
                  madinahNights: opt.madinahNights,
                  packageMode: activeFlight.packageMode,
                })
                return (
                  <TableRow
                    key={opt.optionCode}
                    className={cn(
                      "transition-colors motion-reduce:transition-none",
                      isPinned
                        ? "bg-accent/45 hover:bg-accent/60"
                        : "hover:bg-secondary/40"
                    )}
                  >
                    {detailOrdered.cityOrder.map((cityKey, cityIdx) =>
                      cityKey === "makkah" ? (
                        <TableCell
                          key="detail-makkah"
                          className="px-2.5 py-3 align-top whitespace-normal lg:px-3.5"
                        >
                          <HotelCellSummary
                            city="makkah"
                            hotelName={opt.makkahHotelName}
                            nights={opt.makkahNights}
                            stars={opt.makkahStars}
                            distanceLabel={opt.makkahDistanceLabel}
                            hotelSlug={opt.makkahHotelSlug}
                            hotelImageUrl={opt.makkahHotelImageUrl}
                            googleMapsUrl={opt.makkahGoogleMapsUrl}
                            orSimilar={
                              detailRowWinner?.makkahOrSimilar ??
                              opt.makkahOrSimilar ??
                              opt.orSimilar
                            }
                            isPinned={isPinned}
                          />
                          {cityIdx === 0 && optionMeta.splitStaySummary ? (
                            <div className="mt-1.5 inline-flex rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                              {optionMeta.splitStaySummary}
                            </div>
                          ) : null}
                          {cityIdx === 0 &&
                          (activeFlight.packageMode !== "land_only" ||
                            optionMeta.inclusionsLabel) ? (
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              {activeFlight.packageMode !== "land_only" ? (
                                <span
                                  className={cn(
                                    "font-mono font-semibold tabular-nums",
                                    optionMeta.seatsRemaining <= 0
                                      ? "text-status-danger"
                                      : optionMeta.seatsRemaining <= 5
                                        ? "text-status-warning"
                                        : "text-status-success"
                                  )}
                                >
                                  {optionMeta.seatsRemaining <= 0
                                    ? "Sold out"
                                    : `${optionMeta.seatsRemaining} ${optionMeta.seatsRemaining === 1 ? "seat" : "seats"}`}
                                </span>
                              ) : null}
                              {optionMeta.inclusionsLabel ? (
                                <span>{optionMeta.inclusionsLabel}</span>
                              ) : null}
                            </div>
                          ) : null}
                        </TableCell>
                      ) : (
                        <TableCell
                          key="detail-madinah"
                          className="px-2.5 py-3 align-top whitespace-normal lg:px-3.5"
                        >
                          {opt.madinahHotelName ? (
                            <HotelCellSummary
                              city="madinah"
                              hotelName={opt.madinahHotelName}
                              nights={opt.madinahNights}
                              stars={opt.madinahStars}
                              distanceLabel={opt.madinahDistanceLabel}
                              hotelSlug={opt.madinahHotelSlug}
                              hotelImageUrl={opt.madinahHotelImageUrl}
                              googleMapsUrl={opt.madinahGoogleMapsUrl}
                              orSimilar={
                                detailRowWinner?.madinahOrSimilar ??
                                opt.madinahOrSimilar ??
                                opt.orSimilar
                              }
                            />
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Makkah Only
                            </span>
                          )}
                          {cityIdx === 0 && optionMeta.splitStaySummary ? (
                            <div className="mt-1.5 inline-flex rounded-md bg-secondary px-1.5 py-0.5 text-xs font-medium text-primary tabular-nums">
                              {optionMeta.splitStaySummary}
                            </div>
                          ) : null}
                          {cityIdx === 0 &&
                          (activeFlight.packageMode !== "land_only" ||
                            optionMeta.inclusionsLabel) ? (
                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              {activeFlight.packageMode !== "land_only" ? (
                                <span
                                  className={cn(
                                    "font-mono font-semibold tabular-nums",
                                    optionMeta.seatsRemaining <= 0
                                      ? "text-status-danger"
                                      : optionMeta.seatsRemaining <= 5
                                        ? "text-status-warning"
                                        : "text-status-success"
                                  )}
                                >
                                  {optionMeta.seatsRemaining <= 0
                                    ? "Sold out"
                                    : `${optionMeta.seatsRemaining} ${optionMeta.seatsRemaining === 1 ? "seat" : "seats"}`}
                                </span>
                              ) : null}
                              {optionMeta.inclusionsLabel ? (
                                <span>{optionMeta.inclusionsLabel}</span>
                              ) : null}
                            </div>
                          ) : null}
                        </TableCell>
                      )
                    )}

                    {activeRoomColumns.map((col) => {
                      const val = getRoomPrice(opt, col.key)
                      const isPositive = val > 0
                      const isHighlighted =
                        deferredFocusRoom === col.key ||
                        (deferredFocusRoom === "any" &&
                          cheapestTier === col.key)
                      return (
                        <TableCell
                          key={col.key}
                          className={cn(
                            "px-1.5 py-2.5 text-right align-middle whitespace-normal lg:px-2",
                            deferredFocusRoom === col.key && "bg-primary/5"
                          )}
                        >
                          {isPositive ? (
                            <button
                              type="button"
                              onClick={() => openDrawer(opt, col.key)}
                              className={cn(
                                "inline-flex min-h-9 items-center justify-end rounded-lg border px-1.5 py-1 text-right font-mono text-xs font-bold tabular-nums transition-colors hover:border-primary hover:bg-primary/8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none lg:px-2",
                                isHighlighted
                                  ? "border-primary/35 bg-primary/6 text-primary"
                                  : "border-transparent text-foreground"
                              )}
                            >
                              {formatPkr(val)}
                            </button>
                          ) : (
                            <span className="inline-flex min-h-9 items-center justify-end text-xs text-muted-foreground">
                              <Minus className="size-3.5" aria-hidden="true" />
                              <span className="sr-only">On Request</span>
                            </span>
                          )}
                        </TableCell>
                      )
                    })}

                    <TableCell className="px-2 py-2.5 text-right align-middle lg:px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant={isPinned ? "secondary" : "outline"}
                          size="sm"
                          aria-pressed={isPinned}
                          onClick={() => handlePreviewOption(opt)}
                          className={cn(
                            "min-h-8 px-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50",
                            isPinned
                              ? "border-gold-border bg-accent/70 text-primary"
                              : "border-border bg-background text-foreground hover:border-primary hover:text-primary"
                          )}
                        >
                          {isPinned ? "Selected" : "Preview"}
                        </Button>

                        {opt.lowestPositiveRoomType ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() =>
                              openDrawer(opt, preferredBookingRoom)
                            }
                            className="min-h-8 bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50"
                          >
                            Book
                          </Button>
                        ) : (
                          <a
                            href={toWaMeUrl(
                              agencyWhatsapp,
                              `Assalam-o-Alaikum, please quote ${activeDisplayTitle} (${makkahDisplay}). [Ref: ${formatMaskedOptionRef(activeFlight, opt)}]`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-wa-surface="package_detail_matrix_row"
                            data-wa-city={activeFlight.gatewayCode || undefined}
                            data-wa-package={activeFlight.slug}
                            className="inline-flex min-h-8 items-center rounded-lg border border-border bg-secondary px-2 py-1 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {totalMatrixPages > 1 || combinedOptions.length < activeTotalMatching ? (
        <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-2xs sm:flex-row">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            Showing {pageStartIndex + 1} to{" "}
            {pageStartIndex + pagedOptions.length} of {filteredAndSorted.length}{" "}
            combinations
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {totalMatrixPages > 1 ? (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safeCurrentPage <= 1}
                  onClick={() =>
                    setCurrentPage(Math.max(1, safeCurrentPage - 1))
                  }
                  className="min-h-9 border-border bg-background px-3 text-xs font-semibold text-primary"
                >
                  <ChevronLeft data-icon="inline-start" aria-hidden="true" />
                  <span>Previous</span>
                </Button>
                <span className="px-2 text-xs font-semibold text-foreground tabular-nums">
                  Page {safeCurrentPage} of {totalMatrixPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safeCurrentPage >= totalMatrixPages}
                  onClick={() =>
                    setCurrentPage(
                      Math.min(totalMatrixPages, safeCurrentPage + 1)
                    )
                  }
                  className="min-h-9 border-border bg-background px-3 text-xs font-semibold text-primary"
                >
                  <span>Next</span>
                  <ChevronRight data-icon="inline-end" aria-hidden="true" />
                </Button>
              </div>
            ) : null}

            {combinedOptions.length < activeTotalMatching ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoadingMoreServer}
                onClick={() => void handleLoadMoreServerOptions()}
                className="min-h-9 border-border bg-secondary px-3 text-xs font-semibold text-primary"
              >
                {isLoadingMoreServer ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : null}
                <span className="tabular-nums">
                  Load More Options (
                  {activeTotalMatching - combinedOptions.length} remaining)
                </span>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {loadMoreServerError ? (
        <p className="text-center text-xs text-status-danger">
          {loadMoreServerError}
        </p>
      ) : null}

      <UmrahOptionBookingDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        flight={activeFlight}
        option={selectedOption}
        initialRoomType={selectedRoom}
        initialPassengers={drawerPassengers}
        agencyWhatsapp={agencyWhatsapp}
      />
    </section>
  )
}
