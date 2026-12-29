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
  useSyncExternalStore,
} from "react"
import dynamic from "next/dynamic"
import { useSearchParams } from "next/navigation"
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Compass,
  LayoutList,
  MessageCircle,
  RotateCcw,
  SlidersHorizontal,
  Table2,
  X,
} from "lucide-react"
import { cn } from "cn"
import { ArabicText } from "@/components/public/arabic-text"
import {
  GroupTicketsFilterRail,
  type FilterRailAirlineOption,
} from "@/components/public/group-tickets/filter-rail"
import { GroupTicketFlightCard } from "@/components/public/group-tickets/flight-card"
import {
  GroupTicketsSearchBar,
  type AirportComboboxOption,
  type GuidedSearchStepKey,
} from "@/components/public/group-tickets/search-bar"
import { WeeklyFareStrip } from "@/components/public/group-tickets/weekly-fare-strip"
import { formatPkr, getTodayPktIso } from "@/components/public/public-utils"
import { useTrackedWaMeUrl } from "@/components/seo/utm-tracker"
import { Button } from "@/components/ui/button"
import type { CalendarDayMeta } from "@/components/ui/calendar"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  addDaysIso,
  formatCompactPkrFare,
  formatRibbonDayLabel,
  getTodayPktDate,
  parseIsoCalendarDate,
  toIsoCalendarDate,
} from "@/lib/domain/date-formatters"
import {
  buildAirlineInsights,
  buildGroupedScheduleTableSlices,
  buildSortTabSummaries,
  DEPARTURE_TIME_WINDOW_DEFINITIONS,
  deriveGroupTicketDisplay,
  formatFlightDate,
  formatFlightTime,
  formatTicketBaggageLabel,
  hasCheckedBaggageIncluded,
  matchesSectorPreset,
  normalizeCabinClassParam,
  normalizeSectorPresetParam,
  normalizeTripModeParam,
  resolveAirportOptionDisplay,
  resolveDefaultTripMode,
  shouldDisplayDatePrices,
  sortGroupTickets,
  STANDARD_DEST_ORDER,
  STANDARD_ORIGIN_ORDER,
  type DepartureTimeWindowKey,
  type DerivedGroupTicketItem,
  type FlightCabinClassKey,
  type FlightMultiCityLeg,
  type FlightSearchTripMode,
  type GroupTicketPartyCounts,
  type GroupTicketSectorPresetKey,
  type GroupTicketSortKey,
  type GroupTicketStopsFilterKey,
  type GroupTicketTripFilterKey,
  type GroupTicketViewMode,
  type StayDurationBucketKey,
} from "@/lib/domain/group-ticket-display"
import type {
  PublicGroupTicketCategory,
  PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import { buildValidCorridorRouteSlug } from "@/lib/seo/slugs"

export { formatFlightTime, formatTicketBaggageLabel, hasCheckedBaggageIncluded }

export function resolveExplorerCorridorSlug(
  originCode: string,
  destinationCode: string
): string | null {
  return buildValidCorridorRouteSlug(originCode, destinationCode)
}
export type {
  DepartureTimeWindowKey,
  FlightCabinClassKey,
  FlightMultiCityLeg,
  FlightSearchTripMode,
  GroupTicketPartyCounts,
  GroupTicketSectorPresetKey,
  GroupTicketSortKey,
  GroupTicketStopsFilterKey,
  GroupTicketTripFilterKey,
  GroupTicketViewMode,
  StayDurationBucketKey,
}

export type CategoryFilterKey =
  GroupTicketSectorPresetKey | PublicGroupTicketCategory
export type TripTypeFilterKey = GroupTicketTripFilterKey
export type SortKey = GroupTicketSortKey

const PAGE_BATCH_SIZE = 20

const LazyGroupTicketBookingModal = dynamic(() =>
  import("@/components/public/group-ticket-booking-modal").then(
    (mod) => mod.GroupTicketBookingModal
  )
)

const LazyCustomFlightQuoteCard = dynamic(() =>
  import("@/components/public/group-tickets/custom-flight-quote-card").then(
    (mod) => mod.CustomFlightQuoteCard
  )
)

const LazyGroupTicketsScheduleTable = dynamic(() =>
  import("@/components/public/group-tickets/schedule-table").then(
    (mod) => mod.GroupTicketsScheduleTable
  )
)

const LazyCalendar = dynamic(
  () => import("@/components/ui/calendar").then((mod) => mod.Calendar),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="flex h-[320px] w-[280px] flex-col gap-3 p-4 md:w-[560px]"
      >
        <Skeleton className="h-7 w-40 rounded-lg" />
        <Skeleton className="h-full w-full flex-1 rounded-xl" />
      </div>
    ),
  }
)

const CalendarFooterBar = dynamic(
  () =>
    import("@/components/ui/themed-date-picker").then(
      (mod) => mod.CalendarFooterBar
    ),
  { ssr: false }
)

const DESKTOP_CALENDAR_MEDIA = "(min-width: 768px)"

function subscribeDesktopCalendar(onStoreChange: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {}
  }
  const mql = window.matchMedia(DESKTOP_CALENDAR_MEDIA)
  if (typeof mql.addEventListener !== "function") {
    return () => {}
  }
  mql.addEventListener("change", onStoreChange)
  return () => mql.removeEventListener("change", onStoreChange)
}

function getDesktopCalendarSnapshot(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false
  }
  return window.matchMedia(DESKTOP_CALENDAR_MEDIA).matches
}

function useIsDesktopCalendar(): boolean {
  return useSyncExternalStore(
    subscribeDesktopCalendar,
    getDesktopCalendarSnapshot,
    () => false
  )
}

function toggleItem<T extends string>(list: ReadonlyArray<T>, value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value]
}

function parseBoundedIntParam(
  raw: string | null,
  min: number,
  max: number
): number | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const num = Number(trimmed)
  if (!Number.isInteger(num) || num < min || num > max) return undefined
  return num
}

function normalizeStopsParam(
  raw: string | null
): GroupTicketStopsFilterKey | undefined {
  if (!raw) return undefined
  const val = raw.trim().toLowerCase()
  if (
    val === "any" ||
    val === "direct" ||
    val === "one_stop" ||
    val === "two_plus"
  ) {
    return val
  }
  if (val === "nonstop" || val === "0") return "direct"
  if (val === "1") return "one_stop"
  if (val === "2") return "two_plus"
  return undefined
}

function normalizeSortParam(
  raw: string | null
): GroupTicketSortKey | undefined {
  if (!raw) return undefined
  const val = raw.trim().toLowerCase()
  if (
    val === "best_value" ||
    val === "lowest_fare" ||
    val === "earliest" ||
    val === "direct_first"
  ) {
    return val
  }
  return undefined
}

function normalizeViewParam(
  raw: string | null
): GroupTicketViewMode | undefined {
  if (!raw) return undefined
  const val = raw.trim().toLowerCase()
  if (val === "cards" || val === "table") return val
  return undefined
}

const VALID_TIME_WINDOW_KEYS = new Set<DepartureTimeWindowKey>([
  "early_morning",
  "morning",
  "afternoon",
  "evening",
])

interface HydratedUrlFilters {
  origin?: string
  dest?: string
  legacyCategory?: GroupTicketSectorPresetKey
  tripMode?: FlightSearchTripMode
  legacyTripAll?: boolean
  date?: string
  returnDate?: string
  adults?: number
  children?: number
  infants?: number
  cabin?: FlightCabinClassKey
  stops?: GroupTicketStopsFilterKey
  timeWindows?: DepartureTimeWindowKey[]
  airlines?: string[]
  maxPrice?: number
  sort?: GroupTicketSortKey
  view?: GroupTicketViewMode
}

function GroupTicketsUrlHydrator({
  onHydrate,
}: {
  onHydrate: (filters: HydratedUrlFilters, rawSearch: string) => void
}): null {
  const searchParams = useSearchParams()
  const serialized = searchParams?.toString() ?? ""

  useEffect(() => {
    const params = new URLSearchParams(serialized)
    if (!serialized) {
      onHydrate({}, "")
      return
    }
    const originRaw = params.get("origin")?.trim().toUpperCase()
    const destRaw = params.get("dest")?.trim().toUpperCase()
    const dateRaw = params.get("date")?.trim()
    const returnDateRaw = params.get("returnDate")?.trim()
    const rawTripParam = params.get("trip")?.trim().toLowerCase()
    const rawCatParam = params.get("category")

    const parsedAdults = parseBoundedIntParam(params.get("adults"), 1, 30)
    const parsedChildren = parseBoundedIntParam(params.get("children"), 0, 20)
    const rawInfants = parseBoundedIntParam(params.get("infants"), 0, 10)
    const effectiveAdultsForClamp = parsedAdults ?? 1
    const parsedInfants =
      rawInfants !== undefined
        ? Math.min(rawInfants, effectiveAdultsForClamp)
        : undefined

    const rawTimes = params.get("time")
    const timeWindows = rawTimes
      ? rawTimes
          .split(",")
          .map((s) => s.trim().toLowerCase() as DepartureTimeWindowKey)
          .filter((k) => VALID_TIME_WINDOW_KEYS.has(k))
      : undefined

    const rawAirlines = params.get("airline")
    const airlines = rawAirlines
      ? Array.from(
          new Set(
            rawAirlines
              .split(",")
              .map((s) => s.trim().toUpperCase())
              .filter((s) => /^[A-Z0-9 _-]{2,32}$/.test(s))
          )
        )
      : undefined

    const rawCabin = params.get("cabin")

    onHydrate(
      {
        origin:
          originRaw && /^[A-Z]{3}$/.test(originRaw) ? originRaw : undefined,
        dest: destRaw && /^[A-Z]{3}$/.test(destRaw) ? destRaw : undefined,
        legacyCategory: normalizeSectorPresetParam(rawCatParam),
        tripMode: normalizeTripModeParam(rawTripParam, rawCatParam),
        legacyTripAll:
          rawTripParam === "all" || rawCatParam?.trim().toLowerCase() === "all",
        date:
          dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : undefined,
        returnDate:
          returnDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(returnDateRaw)
            ? returnDateRaw
            : undefined,
        adults: parsedAdults,
        children: parsedChildren,
        infants: parsedInfants,
        cabin: rawCabin ? normalizeCabinClassParam(rawCabin) : undefined,
        stops: normalizeStopsParam(params.get("stops")),
        timeWindows:
          timeWindows && timeWindows.length > 0 ? timeWindows : undefined,
        airlines: airlines && airlines.length > 0 ? airlines : undefined,
        maxPrice: parseBoundedIntParam(
          params.get("maxPrice"),
          1000,
          50_000_000
        ),
        sort: normalizeSortParam(params.get("sort")),
        view: normalizeViewParam(params.get("view")),
      },
      serialized
    )
  }, [onHydrate, serialized])

  return null
}

export interface GroupTicketQuickCorridorLink {
  routeSlug: string
  originCode: string
  destCode: string
  originCityName: string
  destCityName: string
  lowestAdultPkr?: number | null
}

export interface GroupTicketsExplorerProps {
  tickets: ReadonlyArray<PublicGroupTicketDto>
  deferFullCatalog?: boolean
  agencyWhatsapp?: string
  lockedOrigin?: string
  lockedDestination?: string
  quickCorridors?: ReadonlyArray<GroupTicketQuickCorridorLink>
  initialOrigin?: string
  initialDestination?: string
  initialCategory?: CategoryFilterKey
  initialTripType?: TripTypeFilterKey
  initialDate?: string
}

export function GroupTicketsExplorerSkeleton({
  showBackLink = false,
}: {
  showBackLink?: boolean
} = {}): React.ReactElement {
  return (
    <div
      aria-busy="true"
      aria-label="Loading confirmed group air tickets"
      className="min-h-screen bg-background"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="flex flex-col gap-3 border-b border-border pb-4">
          {showBackLink ? <Skeleton className="h-4 w-36 rounded-md" /> : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-72 sm:h-10 sm:w-96" />
              <Skeleton className="h-4 w-full max-w-xl" />
            </div>
            <Skeleton className="h-6 w-28" />
          </div>
        </div>

        {/* Clean Single Emirates-Style Search Bar Skeleton */}
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="mb-3.5 flex items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-9 w-24 rounded-full" />
            <Skeleton className="h-9 w-28 rounded-full" />
          </div>
          <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
            <Skeleton className="h-11 rounded-xl lg:col-span-5" />
            <Skeleton className="h-11 rounded-xl lg:col-span-2" />
            <Skeleton className="h-11 rounded-xl lg:col-span-2" />
            <Skeleton className="h-11 rounded-xl lg:col-span-2" />
            <Skeleton className="h-11 rounded-xl lg:col-span-1" />
          </div>
        </div>

        {/* Slim Borderless Single-Row Date Strip Skeleton */}
        <div className="flex items-center gap-1.5 overflow-hidden py-0.5">
          {Array.from({ length: 8 }, (_, idx) => (
            <Skeleton
              key={idx}
              className="h-10 min-w-[116px] shrink-0 rounded-xl"
            />
          ))}
        </div>

        {/* Pared-Down Filter Column + Flight Cards Immediately Above the Fold */}
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <div className="hidden w-60 shrink-0 lg:flex lg:flex-col lg:gap-4">
            <Skeleton className="h-5 w-24" />
            <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
              <Skeleton className="h-8 w-16 rounded-full" />
              <Skeleton className="h-8 w-24 rounded-full" />
              <Skeleton className="h-8 w-20 rounded-full" />
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-5/6" />
              <Skeleton className="h-5 w-4/5" />
            </div>
          </div>

          <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-card p-1.5 sm:grid-cols-4">
              <Skeleton className="h-12 rounded-xl" />
              <Skeleton className="h-12 rounded-xl" />
              <Skeleton className="h-12 rounded-xl" />
              <Skeleton className="h-12 rounded-xl" />
            </div>

            {Array.from({ length: 4 }, (_, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5 md:grid-cols-12"
              >
                <div className="flex flex-col gap-3 md:col-span-9">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Skeleton className="h-8 w-10 rounded-lg" />
                      <Skeleton className="h-4 w-28" />
                    </div>
                    <Skeleton className="h-5 w-24 rounded-full" />
                  </div>
                  <Skeleton className="h-24 w-full rounded-xl" />
                </div>
                <div className="flex flex-col justify-center gap-2 border-t border-border pt-3 md:col-span-3 md:items-end md:border-t-0 md:pt-0">
                  <Skeleton className="h-6 w-28" />
                  <Skeleton className="h-3.5 w-16" />
                  <Skeleton className="h-11 w-32 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

interface ActiveFilterChip {
  key: string
  label: string
  onRemove: () => void
}

function buildInitialMultiCityLegs(
  todayIso: string,
  origin: string | null,
  dest: string | null
): FlightMultiCityLeg[] {
  const firstOrigin = origin || "LHE"
  const firstDest = dest || "JED"
  const secondOrigin = firstDest === "JED" ? "MED" : firstDest
  return [
    {
      id: "mc-leg-1",
      originCode: firstOrigin,
      destinationCode: firstDest,
      departureDate: addDaysIso(todayIso, 14),
    },
    {
      id: "mc-leg-2",
      originCode: secondOrigin,
      destinationCode: firstOrigin,
      departureDate: addDaysIso(todayIso, 28),
    },
  ]
}

export function GroupTicketsExplorer({
  tickets: propTickets,
  deferFullCatalog = false,
  agencyWhatsapp,
  lockedOrigin,
  lockedDestination,
  initialOrigin,
  initialDestination,
  initialCategory,
  initialTripType,
  initialDate = "",
}: GroupTicketsExplorerProps): React.ReactElement {
  const [hydratedCatalog, setHydratedCatalog] =
    useState<ReadonlyArray<PublicGroupTicketDto> | null>(null)
  const catalogFetchStartedRef = useRef(false)
  const tickets = hydratedCatalog ?? propTickets

  const ensureFullCatalogLoaded = useCallback(() => {
    if (!deferFullCatalog || catalogFetchStartedRef.current) return
    catalogFetchStartedRef.current = true
    void fetch("/api/public/group-tickets/feed", {
      method: "GET",
      credentials: "same-origin",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { tickets?: PublicGroupTicketDto[] } | null) => {
        if (
          payload &&
          Array.isArray(payload.tickets) &&
          payload.tickets.length > 0
        ) {
          React.startTransition(() => {
            setHydratedCatalog(payload.tickets!)
          })
        } else {
          catalogFetchStartedRef.current = false
        }
      })
      .catch(() => {
        catalogFetchStartedRef.current = false
      })
  }, [deferFullCatalog])

  useEffect(() => {
    if (!deferFullCatalog || typeof window === "undefined") return
    if (window.location.search.length > 1) {
      ensureFullCatalogLoaded()
      return
    }
    const trigger = () => {
      ensureFullCatalogLoaded()
    }
    window.addEventListener("pointerdown", trigger, {
      once: true,
      passive: true,
    })
    window.addEventListener("focusin", trigger, { once: true, passive: true })
    window.addEventListener("keydown", trigger, { once: true, passive: true })
    window.addEventListener("scroll", trigger, { once: true, passive: true })
    const timer = window.setTimeout(trigger, 4000)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("pointerdown", trigger)
      window.removeEventListener("focusin", trigger)
      window.removeEventListener("keydown", trigger)
      window.removeEventListener("scroll", trigger)
    }
  }, [deferFullCatalog, ensureFullCatalogLoaded])
  const todayPkt = useMemo(() => getTodayPktIso(), [])
  const todayPktDate = useMemo(() => getTodayPktDate(), [])
  const isDesktopCalendar = useIsDesktopCalendar()

  const normalizedLockedOrigin = lockedOrigin?.trim().toUpperCase() || undefined
  const normalizedLockedDest =
    lockedDestination?.trim().toUpperCase() || undefined
  const isCorridorLocked = Boolean(
    normalizedLockedOrigin && normalizedLockedDest
  )

  const defaultTripMode = useMemo(
    () =>
      resolveDefaultTripMode(tickets, {
        initialTrip:
          initialTripType && initialTripType !== "all"
            ? initialTripType
            : undefined,
        initialCategory: initialCategory ?? undefined,
      }),
    [initialCategory, initialTripType, tickets]
  )

  const [tripMode, setTripMode] =
    useState<FlightSearchTripMode>(defaultTripMode)
  const [legacyAllowBothDirections, setLegacyAllowBothDirections] =
    useState<boolean>(() => initialCategory === "all")
  const [legacySectorConstraint, setLegacySectorConstraint] =
    useState<GroupTicketSectorPresetKey | null>(() =>
      initialCategory && initialCategory !== "all"
        ? (normalizeSectorPresetParam(initialCategory) ?? null)
        : null
    )

  const [activeStep, setActiveStep] = useState<GuidedSearchStepKey>(null)
  const stepAdvanceTimerRef = useRef<number | null>(null)

  const openSearchStep = useCallback(
    (step: Exclude<GuidedSearchStepKey, null>) => {
      if (
        stepAdvanceTimerRef.current !== null &&
        typeof window !== "undefined"
      ) {
        window.clearTimeout(stepAdvanceTimerRef.current)
        stepAdvanceTimerRef.current = null
      }
      setActiveStep(step)
    },
    []
  )

  const closeSearchStep = useCallback(
    (expected?: Exclude<GuidedSearchStepKey, null>) => {
      if (!expected) {
        if (
          stepAdvanceTimerRef.current !== null &&
          typeof window !== "undefined"
        ) {
          window.clearTimeout(stepAdvanceTimerRef.current)
          stepAdvanceTimerRef.current = null
        }
        setActiveStep(null)
        return
      }
      setActiveStep((prev) => (prev === expected ? null : prev))
    },
    []
  )

  const advanceSearchStep = useCallback(
    (nextStep: Exclude<GuidedSearchStepKey, null>) => {
      if (typeof window === "undefined") {
        setActiveStep(nextStep)
        return
      }
      if (stepAdvanceTimerRef.current !== null) {
        window.clearTimeout(stepAdvanceTimerRef.current)
      }
      stepAdvanceTimerRef.current = window.setTimeout(() => {
        stepAdvanceTimerRef.current = null
        setActiveStep(nextStep)
      }, 35)
    },
    []
  )

  useEffect(() => {
    return () => {
      if (
        stepAdvanceTimerRef.current !== null &&
        typeof window !== "undefined"
      ) {
        window.clearTimeout(stepAdvanceTimerRef.current)
      }
    }
  }, [])

  const [selectedOrigin, setSelectedOrigin] = useState<string | null>(() => {
    if (normalizedLockedOrigin) return normalizedLockedOrigin
    const clean = initialOrigin?.trim().toUpperCase()
    return clean && clean !== "ALL" ? clean : null
  })
  const [selectedDestination, setSelectedDestination] = useState<string | null>(
    () => {
      if (normalizedLockedDest) return normalizedLockedDest
      const clean = initialDestination?.trim().toUpperCase()
      return clean && clean !== "ALL" ? clean : null
    }
  )
  const [selectedDate, setSelectedDate] = useState<string>(initialDate)
  const [selectedReturnDate, setSelectedReturnDate] = useState<string>("")

  const [multiCityLegs, setMultiCityLegs] = useState<FlightMultiCityLeg[]>(() =>
    buildInitialMultiCityLegs(
      todayPkt,
      normalizedLockedOrigin ?? (initialOrigin?.trim().toUpperCase() || null),
      normalizedLockedDest ?? (initialDestination?.trim().toUpperCase() || null)
    )
  )

  const [travelers, setTravelers] = useState<GroupTicketPartyCounts>({
    adults: 1,
    children: 0,
    infants: 0,
  })
  const [cabinClass, setCabinClass] = useState<FlightCabinClassKey>("economy")
  const [hasUrlPassengerOverride, setHasUrlPassengerOverride] =
    useState<boolean>(false)

  const [stopsFilter, setStopsFilter] =
    useState<GroupTicketStopsFilterKey>("any")
  const [maxPriceFilter, setMaxPriceFilter] = useState<number | null>(null)
  const [selectedTimeWindows, setSelectedTimeWindows] = useState<
    DepartureTimeWindowKey[]
  >([])
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<GroupTicketSortKey>("best_value")
  const [viewMode, setViewMode] = useState<GroupTicketViewMode>("cards")
  const [showUnavailable, setShowUnavailable] = useState<boolean>(false)
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_BATCH_SIZE)
  const [expandedTicketIds, setExpandedTicketIds] = useState<
    Record<string, boolean>
  >({})
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false)
  const [selectedTicket, setSelectedTicket] =
    useState<PublicGroupTicketDto | null>(null)
  const [modalOpen, setModalOpen] = useState<boolean>(false)

  const dateStripRef = useRef<HTMLDivElement | null>(null)
  const cardsContainerRef = useRef<HTMLDivElement | null>(null)
  const urlReadyForWriteRef = useRef<boolean>(false)
  const lastAppliedQueryRef = useRef<string | null>(null)

  const [stripScrollState, setStripScrollState] = useState({
    left: false,
    right: false,
  })

  // Strictly 1 useDeferredValue call in GroupTicketsExplorer for INP discipline
  const deferredAirlinesFilter = useDeferredValue(selectedAirlines)

  const effectiveOrigin = normalizedLockedOrigin ?? selectedOrigin
  const effectiveDestination = normalizedLockedDest ?? selectedDestination

  const selectedDateObj = useMemo(
    () => (selectedDate ? parseIsoCalendarDate(selectedDate) : undefined),
    [selectedDate]
  )
  const selectedReturnDateObj = useMemo(
    () =>
      selectedReturnDate ? parseIsoCalendarDate(selectedReturnDate) : undefined,
    [selectedReturnDate]
  )

  const handleHydrateFromUrl = useCallback(
    (hydrated: HydratedUrlFilters, rawSearch: string) => {
      if (lastAppliedQueryRef.current === rawSearch) {
        urlReadyForWriteRef.current = true
        return
      }
      lastAppliedQueryRef.current = rawSearch
      urlReadyForWriteRef.current = true
      if (!rawSearch) return

      React.startTransition(() => {
        if (!normalizedLockedOrigin && hydrated.origin) {
          setSelectedOrigin(hydrated.origin)
        }
        if (!normalizedLockedDest && hydrated.dest) {
          setSelectedDestination(hydrated.dest)
        }
        if (hydrated.legacyCategory && hydrated.legacyCategory !== "all") {
          setLegacySectorConstraint(hydrated.legacyCategory)
        }
        if (hydrated.legacyTripAll) {
          setLegacyAllowBothDirections(true)
        } else if (hydrated.tripMode) {
          setTripMode(hydrated.tripMode)
          setLegacyAllowBothDirections(false)
        }
        if (hydrated.date && hydrated.date >= todayPkt) {
          setSelectedDate(hydrated.date)
        }
        if (hydrated.returnDate && hydrated.returnDate >= todayPkt) {
          setSelectedReturnDate(hydrated.returnDate)
        }
        if (
          hydrated.adults !== undefined ||
          hydrated.children !== undefined ||
          hydrated.infants !== undefined
        ) {
          const nextAdults = hydrated.adults ?? 1
          const nextChildren = hydrated.children ?? 0
          const nextInfants = Math.min(nextAdults, hydrated.infants ?? 0)
          setTravelers({
            adults: nextAdults,
            children: nextChildren,
            infants: nextInfants,
          })
          setHasUrlPassengerOverride(true)
        }
        if (hydrated.cabin) {
          setCabinClass(hydrated.cabin)
        }
        if (hydrated.stops) {
          setStopsFilter(hydrated.stops)
        }
        if (hydrated.timeWindows) {
          setSelectedTimeWindows(hydrated.timeWindows)
        }
        if (hydrated.airlines) {
          setSelectedAirlines(hydrated.airlines)
        }
        if (hydrated.maxPrice !== undefined) {
          setMaxPriceFilter(hydrated.maxPrice)
        }
        if (hydrated.sort) {
          setSortBy(hydrated.sort)
        }
        if (hydrated.view) {
          setViewMode(hydrated.view)
        }
        setVisibleLimit(PAGE_BATCH_SIZE)
      })
    },
    [normalizedLockedDest, normalizedLockedOrigin, todayPkt]
  )

  // Bidirectional URL synchronization omitting default params
  useEffect(() => {
    if (typeof window === "undefined" || !urlReadyForWriteRef.current) return
    const params = new URLSearchParams()

    if (!normalizedLockedOrigin && selectedOrigin) {
      params.set("origin", selectedOrigin)
    }
    if (!normalizedLockedDest && selectedDestination) {
      params.set("dest", selectedDestination)
    }
    if (legacyAllowBothDirections) {
      params.set("trip", "all")
    } else if (tripMode !== defaultTripMode) {
      params.set("trip", tripMode)
    }
    if (selectedDate) {
      params.set("date", selectedDate)
    }
    if (tripMode === "return" && selectedReturnDate) {
      params.set("returnDate", selectedReturnDate)
    }
    if (travelers.adults > 1) {
      params.set("adults", String(travelers.adults))
    }
    if (travelers.children > 0) {
      params.set("children", String(travelers.children))
    }
    if (travelers.infants > 0) {
      params.set("infants", String(travelers.infants))
    }
    if (cabinClass !== "economy") {
      params.set("cabin", cabinClass)
    }
    if (stopsFilter !== "any") {
      params.set("stops", stopsFilter)
    }
    if (selectedTimeWindows.length > 0) {
      params.set("time", selectedTimeWindows.join(","))
    }
    if (selectedAirlines.length > 0) {
      params.set("airline", selectedAirlines.join(","))
    }
    if (maxPriceFilter !== null) {
      params.set("maxPrice", String(maxPriceFilter))
    }
    if (sortBy !== "best_value") {
      params.set("sort", sortBy)
    }
    if (viewMode !== "cards") {
      params.set("view", viewMode)
    }

    const serialized = params.toString()
    const currentSearch = window.location.search.replace(/^\?/, "")
    if (serialized === currentSearch) {
      lastAppliedQueryRef.current = serialized
      return
    }
    lastAppliedQueryRef.current = serialized
    const nextUrl = serialized
      ? `${window.location.pathname}?${serialized}${window.location.hash}`
      : `${window.location.pathname}${window.location.hash}`
    window.history.replaceState(null, "", nextUrl)
  }, [
    cabinClass,
    defaultTripMode,
    legacyAllowBothDirections,
    maxPriceFilter,
    normalizedLockedDest,
    normalizedLockedOrigin,
    selectedAirlines,
    selectedDate,
    selectedDestination,
    selectedOrigin,
    selectedReturnDate,
    selectedTimeWindows,
    sortBy,
    stopsFilter,
    travelers.adults,
    travelers.children,
    travelers.infants,
    tripMode,
    viewMode,
  ])

  const derivedItems = useMemo(
    () =>
      tickets.map((ticket) =>
        deriveGroupTicketDisplay(ticket, travelers, {
          hasPassengerOverride: hasUrlPassengerOverride,
        })
      ),
    [hasUrlPassengerOverride, tickets, travelers]
  )

  // Airport directories: live inventory airports + standard Pakistan & global GDS hubs
  const allAirportOptions = useMemo<AirportComboboxOption[]>(() => {
    const counts = new Map<string, number>()
    for (const code of STANDARD_ORIGIN_ORDER) counts.set(code, 0)
    for (const code of STANDARD_DEST_ORDER) {
      if (!counts.has(code)) counts.set(code, 0)
    }
    for (const item of derivedItems) {
      counts.set(item.originCode, (counts.get(item.originCode) ?? 0) + 1)
      counts.set(
        item.destinationCode,
        (counts.get(item.destinationCode) ?? 0) + 1
      )
    }
    return Array.from(counts.entries()).map(([code, count]) => {
      const display = resolveAirportOptionDisplay(code)
      return {
        value: display.code,
        label: display.label,
        cityName: display.cityName,
        airportName: display.airportName,
        country: display.country,
        count,
      }
    })
  }, [derivedItems])

  const originOptions = useMemo<AirportComboboxOption[]>(() => {
    const counts = new Map<string, number>()
    for (const code of STANDARD_ORIGIN_ORDER) counts.set(code, 0)
    for (const item of derivedItems) {
      counts.set(item.originCode, (counts.get(item.originCode) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => {
        if (a[1] > 0 !== b[1] > 0) return a[1] > 0 ? -1 : 1
        const idxA = STANDARD_ORIGIN_ORDER.indexOf(a[0])
        const idxB = STANDARD_ORIGIN_ORDER.indexOf(b[0])
        if (idxA !== -1 && idxB !== -1) return idxA - idxB
        if (idxA !== -1) return -1
        if (idxB !== -1) return 1
        return b[1] - a[1] || a[0].localeCompare(b[0])
      })
      .map(([code, count]) => {
        const display = resolveAirportOptionDisplay(code)
        return {
          value: display.code,
          label: display.label,
          cityName: display.cityName,
          airportName: display.airportName,
          country: display.country,
          count,
        }
      })
  }, [derivedItems])

  const destinationOptions = useMemo<AirportComboboxOption[]>(() => {
    const counts = new Map<string, number>()
    for (const code of STANDARD_DEST_ORDER) {
      if (code !== effectiveOrigin) counts.set(code, 0)
    }
    for (const item of derivedItems) {
      if (effectiveOrigin && item.originCode !== effectiveOrigin) continue
      if (item.destinationCode === effectiveOrigin) continue
      counts.set(
        item.destinationCode,
        (counts.get(item.destinationCode) ?? 0) + 1
      )
    }
    return Array.from(counts.entries())
      .sort((a, b) => {
        if (a[1] > 0 !== b[1] > 0) return a[1] > 0 ? -1 : 1
        const idxA = STANDARD_DEST_ORDER.indexOf(a[0])
        const idxB = STANDARD_DEST_ORDER.indexOf(b[0])
        if (idxA !== -1 && idxB !== -1) return idxA - idxB
        if (idxA !== -1) return -1
        if (idxB !== -1) return 1
        return b[1] - a[1] || a[0].localeCompare(b[0])
      })
      .map(([code, count]) => {
        const display = resolveAirportOptionDisplay(code)
        return {
          value: display.code,
          label: display.label,
          cityName: display.cityName,
          airportName: display.airportName,
          country: display.country,
          count,
        }
      })
  }, [derivedItems, effectiveOrigin])

  const canSwapRoute =
    !isCorridorLocked && Boolean(effectiveOrigin && effectiveDestination)

  const swapDisabledReason = useMemo(() => {
    if (isCorridorLocked) return "Route is locked on this corridor page"
    if (!effectiveOrigin || !effectiveDestination) {
      return "Select both origin and destination airports to swap"
    }
    return null
  }, [effectiveDestination, effectiveOrigin, isCorridorLocked])

  const lockedOriginLabel = useMemo(
    () =>
      normalizedLockedOrigin
        ? resolveAirportOptionDisplay(normalizedLockedOrigin).label
        : undefined,
    [normalizedLockedOrigin]
  )
  const lockedDestinationLabel = useMemo(
    () =>
      normalizedLockedDest
        ? resolveAirportOptionDisplay(normalizedLockedDest).label
        : undefined,
    [normalizedLockedDest]
  )

  const matchesStopsChoice = useCallback(
    (item: DerivedGroupTicketItem, choice: GroupTicketStopsFilterKey) => {
      if (choice === "any") return true
      if (choice === "direct") return item.effectiveOffer.isDirect
      if (choice === "one_stop") {
        return (
          !item.effectiveOffer.isDirect && item.effectiveOffer.stopsCount === 1
        )
      }
      return (
        !item.effectiveOffer.isDirect && item.effectiveOffer.stopsCount >= 2
      )
    },
    []
  )

  const matchesCoreWithoutDate = useCallback(
    (
      item: DerivedGroupTicketItem,
      options?: {
        skipAirline?: boolean
        skipMaxPrice?: boolean
        skipStops?: boolean
        skipTime?: boolean
      }
    ): boolean => {
      if (
        legacySectorConstraint &&
        !matchesSectorPreset(item.ticket.category, legacySectorConstraint)
      ) {
        return false
      }
      if (!legacyAllowBothDirections) {
        if (tripMode === "return" && !item.ticket.isRoundTrip) return false
        if (tripMode === "oneway" && item.ticket.isRoundTrip) return false
      }
      if (effectiveOrigin && item.originCode !== effectiveOrigin) return false
      if (
        effectiveDestination &&
        item.destinationCode !== effectiveDestination
      ) {
        return false
      }
      if (!options?.skipStops && !matchesStopsChoice(item, stopsFilter)) {
        return false
      }
      if (
        !options?.skipTime &&
        selectedTimeWindows.length > 0 &&
        (!item.outboundTimeWindow ||
          !selectedTimeWindows.includes(item.outboundTimeWindow))
      ) {
        return false
      }
      if (
        !options?.skipAirline &&
        deferredAirlinesFilter.length > 0 &&
        !deferredAirlinesFilter.includes(item.carrierKey)
      ) {
        return false
      }
      if (
        !options?.skipMaxPrice &&
        maxPriceFilter !== null &&
        (item.effectiveOffer.adultPricePkr <= 0 ||
          item.effectiveOffer.adultPricePkr > maxPriceFilter)
      ) {
        return false
      }
      return true
    },
    [
      deferredAirlinesFilter,
      effectiveDestination,
      effectiveOrigin,
      legacyAllowBothDirections,
      legacySectorConstraint,
      matchesStopsChoice,
      maxPriceFilter,
      selectedTimeWindows,
      stopsFilter,
      tripMode,
    ]
  )

  const matchesReturnDate = useCallback(
    (item: DerivedGroupTicketItem): boolean => {
      if (tripMode !== "return" || !selectedReturnDate) return true
      return item.ticket.returnDate === selectedReturnDate
    },
    [selectedReturnDate, tripMode]
  )

  const showDatePrices = useMemo(
    () =>
      shouldDisplayDatePrices({
        preset: legacyAllowBothDirections ? "all" : undefined,
        tripMode: legacyAllowBothDirections ? undefined : tripMode,
        selectedOrigin,
        selectedDestination,
        lockedOrigin: normalizedLockedOrigin,
        lockedDestination: normalizedLockedDest,
      }),
    [
      legacyAllowBothDirections,
      normalizedLockedDest,
      normalizedLockedOrigin,
      selectedDestination,
      selectedOrigin,
      tripMode,
    ]
  )

  // Departure date strip & calendar day meta
  const dateStripOptions = useMemo(() => {
    const map = new Map<string, { count: number; lowestPkr: number }>()
    for (const item of derivedItems) {
      if (!item.eligible) continue
      if (!item.ticket.outboundDate || item.ticket.outboundDate < todayPkt) {
        continue
      }
      if (!matchesCoreWithoutDate(item)) continue
      if (!matchesReturnDate(item)) continue

      const existing = map.get(item.ticket.outboundDate)
      const price =
        item.effectiveOffer.adultPricePkr > 0
          ? item.effectiveOffer.adultPricePkr
          : Number.MAX_SAFE_INTEGER
      if (existing) {
        existing.count += 1
        if (price < existing.lowestPkr) existing.lowestPkr = price
      } else {
        map.set(item.ticket.outboundDate, { count: 1, lowestPkr: price })
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [derivedItems, matchesCoreWithoutDate, matchesReturnDate, todayPkt])

  const dateStripItems = useMemo(
    () =>
      dateStripOptions.map(([isoDate, info]) => ({
        isoDate,
        ...formatRibbonDayLabel(isoDate),
        count: info.count,
        lowestPkr:
          info.lowestPkr < Number.MAX_SAFE_INTEGER ? info.lowestPkr : null,
      })),
    [dateStripOptions]
  )

  const dateStripTotalFlights = useMemo(
    () => dateStripItems.reduce((sum, item) => sum + item.count, 0),
    [dateStripItems]
  )

  const minRibbonPkr = useMemo(() => {
    if (!showDatePrices) return null
    let min = Number.MAX_SAFE_INTEGER
    for (const item of dateStripItems) {
      if (
        item.lowestPkr !== null &&
        item.lowestPkr > 0 &&
        item.lowestPkr < min
      ) {
        min = item.lowestPkr
      }
    }
    return min < Number.MAX_SAFE_INTEGER ? min : null
  }, [dateStripItems, showDatePrices])

  const availableRibbonDateSet = useMemo(
    () => new Set(dateStripItems.map((item) => item.isoDate)),
    [dateStripItems]
  )

  const { calendarDayMeta, nextAvailableIso } = useMemo(() => {
    let globalLowestPkr = Number.MAX_SAFE_INTEGER
    if (showDatePrices) {
      for (const item of dateStripItems) {
        if (
          item.lowestPkr !== null &&
          item.lowestPkr > 0 &&
          item.lowestPkr < globalLowestPkr
        ) {
          globalLowestPkr = item.lowestPkr
        }
      }
    }
    const hasGlobalLowest =
      showDatePrices && globalLowestPkr < Number.MAX_SAFE_INTEGER
    const meta: Record<string, CalendarDayMeta> = {}
    for (const item of dateStripItems) {
      const isLowest = Boolean(
        hasGlobalLowest &&
        item.lowestPkr !== null &&
        item.lowestPkr === globalLowestPkr
      )
      const compactLabel =
        showDatePrices && item.lowestPkr !== null && item.lowestPkr > 0
          ? formatCompactPkrFare(item.lowestPkr)
          : undefined
      const fareHint =
        showDatePrices && item.lowestPkr !== null && item.lowestPkr > 0
          ? `${isLowest ? "lowest fare from" : "from"} ${formatPkr(item.lowestPkr)}`
          : undefined
      const countHint = `${item.count} ${item.count === 1 ? "departure" : "departures"}`
      meta[item.isoDate] = {
        label: compactLabel,
        count: item.count,
        isLowest,
        dot: !compactLabel,
        ariaHint: fareHint ? `${fareHint}, ${countHint}` : countHint,
      }
    }
    return {
      calendarDayMeta: meta,
      nextAvailableIso: dateStripItems[0]?.isoDate ?? null,
    }
  }, [dateStripItems, showDatePrices])

  // Return calendar day meta highlighting matching group return dates
  const { returnCalendarDayMeta, nextAvailableReturnIso } = useMemo(() => {
    const map = new Map<string, { count: number; lowestPkr: number }>()
    for (const item of derivedItems) {
      if (!item.eligible || !item.ticket.isRoundTrip || !item.ticket.returnDate)
        continue
      if (selectedDate && item.ticket.outboundDate !== selectedDate) continue
      if (selectedDate && item.ticket.returnDate < selectedDate) {
        continue
      }
      if (!matchesCoreWithoutDate(item)) continue

      const existing = map.get(item.ticket.returnDate)
      const price =
        item.effectiveOffer.adultPricePkr > 0
          ? item.effectiveOffer.adultPricePkr
          : Number.MAX_SAFE_INTEGER
      if (existing) {
        existing.count += 1
        if (price < existing.lowestPkr) existing.lowestPkr = price
      } else {
        map.set(item.ticket.returnDate, { count: 1, lowestPkr: price })
      }
    }
    const sorted = Array.from(map.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )
    const meta: Record<string, CalendarDayMeta> = {}
    for (const [iso, info] of sorted) {
      const hasPrice =
        showDatePrices && info.lowestPkr < Number.MAX_SAFE_INTEGER
      meta[iso] = {
        label: hasPrice ? formatCompactPkrFare(info.lowestPkr) : undefined,
        count: info.count,
        dot: !hasPrice,
        ariaHint: `${info.count} matching group return ${info.count === 1 ? "block" : "blocks"}`,
      }
    }
    return {
      returnCalendarDayMeta: meta,
      nextAvailableReturnIso: sorted[0]?.[0] ?? null,
    }
  }, [derivedItems, matchesCoreWithoutDate, selectedDate, showDatePrices])

  const defaultCalendarMonth = useMemo(
    () =>
      selectedDateObj ??
      (nextAvailableIso ? parseIsoCalendarDate(nextAvailableIso) : undefined) ??
      todayPktDate,
    [nextAvailableIso, selectedDateObj, todayPktDate]
  )

  const defaultReturnCalendarMonth = useMemo(
    () =>
      selectedReturnDateObj ??
      (nextAvailableReturnIso
        ? parseIsoCalendarDate(nextAvailableReturnIso)
        : undefined) ??
      selectedDateObj ??
      todayPktDate,
    [
      nextAvailableReturnIso,
      selectedDateObj,
      selectedReturnDateObj,
      todayPktDate,
    ]
  )

  const [ribbonCalendarMonth, setRibbonCalendarMonth] = useState<Date>(
    () => defaultCalendarMonth
  )
  const [returnCalendarMonth, setReturnCalendarMonth] = useState<Date>(
    () => defaultReturnCalendarMonth
  )

  const cheapestRibbonMaxPkr = useMemo(() => {
    if (!showDatePrices) return null
    const prices: number[] = []
    for (const item of dateStripItems) {
      if (item.lowestPkr !== null && item.lowestPkr > 0) {
        prices.push(item.lowestPkr)
      }
    }
    if (prices.length < 3) return null
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    if (max <= min) return null
    return min * 1.05
  }, [dateStripItems, showDatePrices])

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
  }, [dateStripItems.length, updateStripScrollState])

  const scrollDateStrip = useCallback((direction: -1 | 1) => {
    const el = dateStripRef.current
    if (!el) return
    const step = Math.max(240, Math.round(el.clientWidth * 0.65))
    el.scrollBy({
      left: direction * step,
      behavior: "smooth",
    })
  }, [])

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

  const selectRibbonDate = useCallback(
    (iso: string, options?: { readonly advance?: boolean }) => {
      if (!iso || iso < todayPkt) return
      const parsed = parseIsoCalendarDate(iso)
      if (parsed) {
        setRibbonCalendarMonth(parsed)
      }
      React.startTransition(() => {
        setSelectedDate(iso)
        if (selectedReturnDate && selectedReturnDate < iso) {
          setSelectedReturnDate("")
        }
        setVisibleLimit(PAGE_BATCH_SIZE)
      })
      if (options?.advance) {
        if (tripMode === "return") {
          setReturnCalendarMonth(parsed ?? defaultReturnCalendarMonth)
          advanceSearchStep("return")
        } else {
          advanceSearchStep("passengers")
        }
      } else {
        closeSearchStep("departure")
      }
      scrollDateCardIntoView(iso)
    },
    [
      advanceSearchStep,
      closeSearchStep,
      defaultReturnCalendarMonth,
      scrollDateCardIntoView,
      selectedReturnDate,
      todayPkt,
      tripMode,
    ]
  )

  const clearRibbonDate = useCallback(() => {
    React.startTransition(() => {
      setSelectedDate("")
      setVisibleLimit(PAGE_BATCH_SIZE)
    })
    closeSearchStep("departure")
  }, [closeSearchStep])

  const isCalendarDayDisabled = useCallback(
    (date: Date) => {
      const iso = toIsoCalendarDate(date)
      if (!iso || iso < todayPkt) return true
      if (cabinClass === "economy" && availableRibbonDateSet.size > 0) {
        return !availableRibbonDateSet.has(iso)
      }
      return false
    },
    [availableRibbonDateSet, cabinClass, todayPkt]
  )

  // Dynamic Filter Rail facet counts & bounds
  const priceBounds = useMemo(() => {
    let min = Number.MAX_SAFE_INTEGER
    let max = 0
    for (const item of derivedItems) {
      if (!item.eligible) continue
      if (selectedDate && item.ticket.outboundDate !== selectedDate) continue
      if (!matchesReturnDate(item)) continue
      if (!matchesCoreWithoutDate(item, { skipMaxPrice: true })) continue
      const p = item.effectiveOffer.adultPricePkr
      if (p > 0) {
        if (p < min) min = p
        if (p > max) max = p
      }
    }
    if (min === Number.MAX_SAFE_INTEGER || max <= 0) {
      return { min: 0, max: 0 }
    }
    return {
      min: Math.floor(min / 1000) * 1000,
      max: Math.ceil(max / 1000) * 1000,
    }
  }, [derivedItems, matchesCoreWithoutDate, matchesReturnDate, selectedDate])

  const stopsCounts = useMemo(() => {
    const counts: Record<GroupTicketStopsFilterKey, number> = {
      any: 0,
      direct: 0,
      one_stop: 0,
      two_plus: 0,
    }
    for (const item of derivedItems) {
      if (!item.eligible) continue
      if (selectedDate && item.ticket.outboundDate !== selectedDate) continue
      if (!matchesReturnDate(item)) continue
      if (!matchesCoreWithoutDate(item, { skipStops: true })) continue
      counts.any += 1
      if (item.effectiveOffer.isDirect) counts.direct += 1
      else if (item.effectiveOffer.stopsCount === 1) counts.one_stop += 1
      else counts.two_plus += 1
    }
    return counts
  }, [derivedItems, matchesCoreWithoutDate, matchesReturnDate, selectedDate])

  const timeWindowCounts = useMemo(() => {
    const counts: Record<DepartureTimeWindowKey, number> = {
      early_morning: 0,
      morning: 0,
      afternoon: 0,
      evening: 0,
    }
    for (const item of derivedItems) {
      if (!item.eligible) continue
      if (selectedDate && item.ticket.outboundDate !== selectedDate) continue
      if (!matchesReturnDate(item)) continue
      if (!matchesCoreWithoutDate(item, { skipTime: true })) continue
      if (item.outboundTimeWindow) {
        counts[item.outboundTimeWindow] += 1
      }
    }
    return counts
  }, [derivedItems, matchesCoreWithoutDate, matchesReturnDate, selectedDate])

  const poolWithoutAirlineFilter = useMemo(
    () =>
      derivedItems.filter((item) => {
        if (selectedDate && item.ticket.outboundDate !== selectedDate) {
          return false
        }
        if (!matchesReturnDate(item)) return false
        return matchesCoreWithoutDate(item, { skipAirline: true })
      }),
    [derivedItems, matchesCoreWithoutDate, matchesReturnDate, selectedDate]
  )

  const airlineInsights = useMemo(
    () => buildAirlineInsights(poolWithoutAirlineFilter),
    [poolWithoutAirlineFilter]
  )

  const filterRailAirlines = useMemo<FilterRailAirlineOption[]>(
    () =>
      airlineInsights.map((insight) => ({
        carrierKey: insight.carrierKey,
        shortName: insight.shortName,
        iataCode: insight.iataCode,
        logoUrl: insight.logoUrl,
        count: insight.flightCount,
        lowestAdultPkr: insight.lowestAdultPkr,
      })),
    [airlineInsights]
  )

  // Final filtered eligible & unavailable lists (AC-8)
  const { eligibleItems, unavailableItems } = useMemo(() => {
    const eligible: DerivedGroupTicketItem[] = []
    const unavailable: DerivedGroupTicketItem[] = []
    for (const item of derivedItems) {
      if (selectedDate && item.ticket.outboundDate !== selectedDate) continue
      if (!matchesReturnDate(item)) continue
      if (!matchesCoreWithoutDate(item)) continue
      if (item.eligible) {
        eligible.push(item)
      } else {
        unavailable.push(item)
      }
    }
    return {
      eligibleItems: sortGroupTickets(eligible, sortBy),
      unavailableItems: sortGroupTickets(unavailable, "lowest_fare"),
    }
  }, [
    derivedItems,
    matchesCoreWithoutDate,
    matchesReturnDate,
    selectedDate,
    sortBy,
  ])

  // Nearby Economy group alternatives on the same route (for custom_dates or premium_cabin switch)
  const routeEconomyAlternatives = useMemo(() => {
    const matches: DerivedGroupTicketItem[] = []
    for (const item of derivedItems) {
      if (!item.eligible) continue
      if (tripMode === "return" && !item.ticket.isRoundTrip) continue
      if (tripMode === "oneway" && item.ticket.isRoundTrip) continue
      if (effectiveOrigin && item.originCode !== effectiveOrigin) continue
      if (
        effectiveDestination &&
        item.destinationCode !== effectiveDestination
      ) {
        continue
      }
      matches.push(item)
    }
    return sortGroupTickets(matches, "best_value")
  }, [derivedItems, effectiveDestination, effectiveOrigin, tripMode])

  const routeEconomyLowestPkr = useMemo(() => {
    let min = Number.MAX_SAFE_INTEGER
    for (const item of routeEconomyAlternatives) {
      if (
        item.effectiveOffer.adultPricePkr > 0 &&
        item.effectiveOffer.adultPricePkr < min
      ) {
        min = item.effectiveOffer.adultPricePkr
      }
    }
    return min < Number.MAX_SAFE_INTEGER ? min : null
  }, [routeEconomyAlternatives])

  const sortTabSummaries = useMemo(
    () => buildSortTabSummaries(eligibleItems),
    [eligibleItems]
  )

  const lowestEligibleAdultPkr = useMemo(() => {
    let min = Number.MAX_SAFE_INTEGER
    for (const item of eligibleItems) {
      if (
        item.effectiveOffer.adultPricePkr > 0 &&
        item.effectiveOffer.adultPricePkr < min
      ) {
        min = item.effectiveOffer.adultPricePkr
      }
    }
    return min < Number.MAX_SAFE_INTEGER ? min : null
  }, [eligibleItems])

  const visibleEligibleCards = useMemo(
    () => eligibleItems.slice(0, visibleLimit),
    [eligibleItems, visibleLimit]
  )

  const scheduleTableData = useMemo(
    () => buildGroupedScheduleTableSlices(eligibleItems, visibleLimit),
    [eligibleItems, visibleLimit]
  )

  const remainingCount = Math.max(0, eligibleItems.length - visibleLimit)

  const activeFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = []
    if (!normalizedLockedOrigin && selectedOrigin) {
      const label = resolveAirportOptionDisplay(selectedOrigin).label
      chips.push({
        key: `origin-${selectedOrigin}`,
        label: `From: ${label}`,
        onRemove: () =>
          React.startTransition(() => {
            setSelectedOrigin(null)
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (!normalizedLockedDest && selectedDestination) {
      const label = resolveAirportOptionDisplay(selectedDestination).label
      chips.push({
        key: `dest-${selectedDestination}`,
        label: `To: ${label}`,
        onRemove: () =>
          React.startTransition(() => {
            setSelectedDestination(null)
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (selectedDate) {
      chips.push({
        key: `date-${selectedDate}`,
        label: `Depart: ${formatFlightDate(selectedDate)}`,
        onRemove: () =>
          React.startTransition(() => {
            setSelectedDate("")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (tripMode === "return" && selectedReturnDate) {
      chips.push({
        key: `ret-${selectedReturnDate}`,
        label: `Return: ${formatFlightDate(selectedReturnDate)}`,
        onRemove: () =>
          React.startTransition(() => {
            setSelectedReturnDate("")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (stopsFilter !== "any") {
      const labels: Record<GroupTicketStopsFilterKey, string> = {
        any: "Any stops",
        direct: "Non-stop",
        one_stop: "1 Stop",
        two_plus: "2+ Stops",
      }
      chips.push({
        key: `stops-${stopsFilter}`,
        label: labels[stopsFilter],
        onRemove: () =>
          React.startTransition(() => {
            setStopsFilter("any")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (maxPriceFilter !== null) {
      chips.push({
        key: "max-price",
        label: `Up to ${formatPkr(maxPriceFilter)}`,
        onRemove: () =>
          React.startTransition(() => {
            setMaxPriceFilter(null)
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    for (const winKey of selectedTimeWindows) {
      const winDef = DEPARTURE_TIME_WINDOW_DEFINITIONS.find(
        (d) => d.key === winKey
      )
      if (winDef) {
        chips.push({
          key: `time-${winKey}`,
          label: `${winDef.label}`,
          onRemove: () =>
            React.startTransition(() => {
              setSelectedTimeWindows((prev) => prev.filter((k) => k !== winKey))
              setVisibleLimit(PAGE_BATCH_SIZE)
            }),
        })
      }
    }
    for (const carrierKey of selectedAirlines) {
      const found = airlineInsights.find((a) => a.carrierKey === carrierKey)
      chips.push({
        key: `airline-${carrierKey}`,
        label: found?.shortName ?? carrierKey,
        onRemove: () =>
          React.startTransition(() => {
            setSelectedAirlines((prev) => prev.filter((k) => k !== carrierKey))
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    return chips
  }, [
    airlineInsights,
    maxPriceFilter,
    normalizedLockedDest,
    normalizedLockedOrigin,
    selectedAirlines,
    selectedDate,
    selectedDestination,
    selectedOrigin,
    selectedReturnDate,
    selectedTimeWindows,
    stopsFilter,
    tripMode,
  ])

  const hasActiveFilters =
    activeFilterChips.length > 0 ||
    tripMode !== defaultTripMode ||
    cabinClass !== "economy" ||
    travelers.adults > 1 ||
    travelers.children > 0 ||
    travelers.infants > 0

  const activeFiltersCount = activeFilterChips.length

  const resetFilters = useCallback(() => {
    React.startTransition(() => {
      setTripMode(defaultTripMode)
      setLegacyAllowBothDirections(false)
      setLegacySectorConstraint(null)
      setActiveStep(null)
      if (!normalizedLockedOrigin) setSelectedOrigin(null)
      if (!normalizedLockedDest) setSelectedDestination(null)
      setSelectedDate("")
      setSelectedReturnDate("")
      setTravelers({ adults: 1, children: 0, infants: 0 })
      setCabinClass("economy")
      setHasUrlPassengerOverride(false)
      setStopsFilter("any")
      setMaxPriceFilter(null)
      setSelectedTimeWindows([])
      setSelectedAirlines([])
      setSortBy("best_value")
      setShowUnavailable(false)
      setVisibleLimit(PAGE_BATCH_SIZE)
    })
  }, [defaultTripMode, normalizedLockedDest, normalizedLockedOrigin])

  const handleOriginChange = useCallback(
    (code: string | null, opts?: { readonly advance?: boolean }) => {
      React.startTransition(() => {
        setSelectedOrigin(code)
        if (code && selectedDestination && code === selectedDestination) {
          setSelectedDestination(null)
        }
        setVisibleLimit(PAGE_BATCH_SIZE)
      })
      if (opts?.advance && code) {
        advanceSearchStep(normalizedLockedDest ? "departure" : "destination")
      }
    },
    [advanceSearchStep, normalizedLockedDest, selectedDestination]
  )

  const handleDestinationChange = useCallback(
    (code: string | null, opts?: { readonly advance?: boolean }) => {
      React.startTransition(() => {
        setSelectedDestination(code)
        setVisibleLimit(PAGE_BATCH_SIZE)
      })
      if (opts?.advance && code) {
        advanceSearchStep("departure")
      }
    },
    [advanceSearchStep]
  )

  const handleSwapRoute = useCallback(() => {
    if (!canSwapRoute || !selectedOrigin || !selectedDestination) return
    React.startTransition(() => {
      setSelectedOrigin(selectedDestination)
      setSelectedDestination(selectedOrigin)
      setVisibleLimit(PAGE_BATCH_SIZE)
    })
  }, [canSwapRoute, selectedDestination, selectedOrigin])

  const handleUpdateMultiCityLeg = useCallback(
    (
      index: number,
      patch: Partial<Omit<FlightMultiCityLeg, "id">>,
      opts?: { readonly advanceFrom?: "origin" | "destination" | "departure" }
    ) => {
      setMultiCityLegs((prev) => {
        const next = prev.map((leg, idx) =>
          idx === index ? { ...leg, ...patch } : leg
        )
        // Auto-chain next leg origin from this leg's destination (Emirates open-jaw UX)
        if (
          patch.destinationCode &&
          index + 1 < next.length &&
          !next[index + 1]!.originCode
        ) {
          next[index + 1] = {
            ...next[index + 1]!,
            originCode: patch.destinationCode,
          }
        }
        if (patch.departureDate) {
          for (let j = index + 1; j < next.length; j++) {
            const later = next[j]!
            if (
              later.departureDate &&
              later.departureDate < patch.departureDate
            ) {
              next[j] = { ...later, departureDate: patch.departureDate }
            }
          }
        }
        return next
      })

      if (opts?.advanceFrom === "origin" && patch.originCode) {
        advanceSearchStep(`leg-${index}-destination`)
      } else if (opts?.advanceFrom === "destination" && patch.destinationCode) {
        advanceSearchStep(`leg-${index}-departure`)
      } else if (opts?.advanceFrom === "departure" && patch.departureDate) {
        if (index + 1 < multiCityLegs.length) {
          const nextLeg = multiCityLegs[index + 1]
          const willHaveOrigin = Boolean(
            nextLeg?.originCode || patch.destinationCode
          )
          advanceSearchStep(
            willHaveOrigin
              ? `leg-${index + 1}-destination`
              : `leg-${index + 1}-origin`
          )
        } else {
          advanceSearchStep("passengers")
        }
      }
    },
    [advanceSearchStep, multiCityLegs]
  )

  const handleAddMultiCityLeg = useCallback(() => {
    setMultiCityLegs((prev) => {
      if (prev.length >= 5) return prev
      const last = prev[prev.length - 1]
      const baseDate = last?.departureDate || addDaysIso(todayPkt, 21)
      return [
        ...prev,
        {
          id: `mc-leg-${Date.now()}-${prev.length + 1}`,
          originCode: last?.destinationCode ?? null,
          destinationCode: null,
          departureDate: addDaysIso(baseDate, 7),
        },
      ]
    })
  }, [todayPkt])

  const handleRemoveMultiCityLeg = useCallback((index: number) => {
    setMultiCityLegs((prev) =>
      prev.length <= 2 ? prev : prev.filter((_, idx) => idx !== index)
    )
  }, [])

  const handleToggleExpand = useCallback((ticketId: string) => {
    setExpandedTicketIds((prev) => ({
      ...prev,
      [ticketId]: !prev[ticketId],
    }))
  }, [])

  const handleBookSeats = useCallback((ticket: PublicGroupTicketDto) => {
    setSelectedTicket(ticket)
    setModalOpen(true)
  }, [])

  const waUrl = useTrackedWaMeUrl(
    agencyWhatsapp,
    "Assalam o Alaikum Al Ramlah Ticketing Desk, please share live confirmed group flight options for my travel dates."
  )

  const departureOpen = activeStep === "departure"
  const returnOpen = activeStep === "return"

  const departureDatePopoverNode = (
    <Popover
      open={departureOpen}
      onOpenChange={(open) => {
        if (open) {
          setRibbonCalendarMonth(defaultCalendarMonth)
          openSearchStep("departure")
        } else {
          closeSearchStep("departure")
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            id="explorer-quick-date"
            type="button"
            variant="outline"
            className={cn(
              "min-h-11 w-full justify-between rounded-xl border px-3 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:text-sm",
              selectedDate
                ? "border-primary/60 bg-accent/45 text-foreground"
                : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
            )}
          />
        }
      >
        <span className="flex min-w-0 items-center gap-2 truncate tabular-nums">
          <CalendarDays
            className="size-4 shrink-0 text-gold-text"
            aria-hidden="true"
          />
          <span className="truncate">
            {selectedDate ? formatFlightDate(selectedDate) : "Select date"}
          </span>
        </span>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-auto p-3">
        {departureOpen ? (
          <LazyCalendar
            mode="single"
            density="fares"
            dayMeta={calendarDayMeta}
            numberOfMonths={isDesktopCalendar ? 2 : 1}
            today={todayPktDate}
            month={ribbonCalendarMonth}
            defaultMonth={defaultCalendarMonth}
            onMonthChange={setRibbonCalendarMonth}
            selected={selectedDateObj}
            disabled={isCalendarDayDisabled}
            onSelect={(day) => {
              if (!day) {
                clearRibbonDate()
                return
              }
              selectRibbonDate(toIsoCalendarDate(day), { advance: true })
            }}
            footer={
              nextAvailableIso || selectedDate ? (
                <CalendarFooterBar
                  nextAvailableIso={nextAvailableIso}
                  onJumpToNextAvailable={(iso) =>
                    selectRibbonDate(iso, { advance: true })
                  }
                  clearable
                  hasValue={Boolean(selectedDate)}
                  clearLabel="Any departure date"
                  onClear={clearRibbonDate}
                  className="border-t-0 p-0"
                />
              ) : undefined
            }
          />
        ) : null}
      </PopoverContent>
    </Popover>
  )

  const returnDatePopoverNode = (
    <Popover
      open={returnOpen}
      onOpenChange={(open) => {
        if (open) {
          setReturnCalendarMonth(defaultReturnCalendarMonth)
          openSearchStep("return")
        } else {
          closeSearchStep("return")
        }
      }}
    >
      <PopoverTrigger
        render={
          <Button
            id="explorer-return-date"
            type="button"
            variant="outline"
            className={cn(
              "min-h-11 w-full justify-between rounded-xl border px-3 text-left text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:text-sm",
              selectedReturnDate
                ? "border-primary/60 bg-accent/45 text-foreground"
                : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
            )}
          />
        }
      >
        <span className="flex min-w-0 items-center gap-2 truncate tabular-nums">
          <CalendarDays
            className="size-4 shrink-0 text-gold-text"
            aria-hidden="true"
          />
          <span className="truncate">
            {selectedReturnDate
              ? formatFlightDate(selectedReturnDate)
              : "Select date"}
          </span>
        </span>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-auto p-3">
        {returnOpen ? (
          <LazyCalendar
            mode="single"
            density="fares"
            dayMeta={returnCalendarDayMeta}
            numberOfMonths={isDesktopCalendar ? 2 : 1}
            today={todayPktDate}
            month={returnCalendarMonth}
            defaultMonth={defaultReturnCalendarMonth}
            onMonthChange={setReturnCalendarMonth}
            selected={selectedReturnDateObj}
            disabled={(date) => {
              const iso = toIsoCalendarDate(date)
              const floor = selectedDate || todayPkt
              return !iso || iso < floor
            }}
            onSelect={(day) => {
              if (!day) {
                React.startTransition(() => {
                  setSelectedReturnDate("")
                })
                setActiveStep(null)
                return
              }
              const iso = toIsoCalendarDate(day)
              React.startTransition(() => {
                setSelectedReturnDate(iso)
                setVisibleLimit(PAGE_BATCH_SIZE)
              })
              advanceSearchStep("passengers")
            }}
            footer={
              nextAvailableReturnIso || selectedReturnDate ? (
                <CalendarFooterBar
                  nextAvailableIso={nextAvailableReturnIso}
                  onJumpToNextAvailable={(iso) => {
                    React.startTransition(() => {
                      setSelectedReturnDate(iso)
                      setVisibleLimit(PAGE_BATCH_SIZE)
                    })
                    advanceSearchStep("passengers")
                  }}
                  clearable
                  hasValue={Boolean(selectedReturnDate)}
                  clearLabel="Any return date"
                  onClear={() => {
                    React.startTransition(() => {
                      setSelectedReturnDate("")
                      setVisibleLimit(PAGE_BATCH_SIZE)
                    })
                    closeSearchStep("return")
                  }}
                  className="border-t-0 p-0"
                />
              ) : undefined
            }
          />
        ) : null}
      </PopoverContent>
    </Popover>
  )

  const renderMultiCityDateSlot = useCallback(
    (leg: FlightMultiCityLeg, index: number) => {
      const stepKey = `leg-${index}-departure` as const
      const isOpen = activeStep === stepKey
      const legDateObj = leg.departureDate
        ? parseIsoCalendarDate(leg.departureDate)
        : undefined
      const prevFloor =
        index > 0
          ? multiCityLegs[index - 1]?.departureDate || todayPkt
          : todayPkt

      return (
        <Popover
          open={isOpen}
          onOpenChange={(open) =>
            open ? openSearchStep(stepKey) : closeSearchStep(stepKey)
          }
        >
          <PopoverTrigger
            render={
              <Button
                id={`multicity-leg-${index}-date`}
                type="button"
                variant="outline"
                className="min-h-11 w-full justify-between rounded-xl border border-border bg-background px-3 text-left text-xs font-semibold text-foreground sm:text-sm"
              />
            }
          >
            <span className="flex min-w-0 items-center gap-2 truncate tabular-nums">
              <CalendarDays
                className="size-4 shrink-0 text-gold-text"
                aria-hidden="true"
              />
              <span className="truncate">
                {leg.departureDate
                  ? formatFlightDate(leg.departureDate)
                  : "Select date"}
              </span>
            </span>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-3">
            {isOpen ? (
              <LazyCalendar
                mode="single"
                numberOfMonths={isDesktopCalendar ? 2 : 1}
                today={todayPktDate}
                defaultMonth={legDateObj ?? todayPktDate}
                selected={legDateObj}
                disabled={(d) => toIsoCalendarDate(d) < prevFloor}
                onSelect={(day) => {
                  if (!day) return
                  handleUpdateMultiCityLeg(
                    index,
                    { departureDate: toIsoCalendarDate(day) },
                    { advanceFrom: "departure" }
                  )
                }}
              />
            ) : null}
          </PopoverContent>
        </Popover>
      )
    },
    [
      activeStep,
      closeSearchStep,
      handleUpdateMultiCityLeg,
      isDesktopCalendar,
      multiCityLegs,
      openSearchStep,
      todayPkt,
      todayPktDate,
    ]
  )

  const isCustomQuotePrimaryMode =
    tripMode === "multicity" || cabinClass !== "economy"

  const showExactDateCustomQuoteFallback =
    !isCustomQuotePrimaryMode &&
    eligibleItems.length === 0 &&
    Boolean(
      effectiveOrigin &&
      effectiveDestination &&
      (selectedDate ||
        selectedReturnDate ||
        routeEconomyAlternatives.length === 0)
    )

  const filterRailProps = {
    stopsFilter,
    stopsCounts,
    onStopsFilterChange: (next: GroupTicketStopsFilterKey) =>
      React.startTransition(() => {
        setStopsFilter(next)
        setVisibleLimit(PAGE_BATCH_SIZE)
      }),
    priceBounds,
    maxPriceFilter,
    onMaxPriceFilterChange: (next: number | null) =>
      React.startTransition(() => {
        setMaxPriceFilter(next)
        setVisibleLimit(PAGE_BATCH_SIZE)
      }),
    selectedTimeWindows,
    timeWindowCounts,
    onToggleTimeWindow: (key: DepartureTimeWindowKey) =>
      React.startTransition(() => {
        setSelectedTimeWindows((prev) => toggleItem(prev, key))
        setVisibleLimit(PAGE_BATCH_SIZE)
      }),
    airlineOptions: filterRailAirlines,
    selectedAirlines,
    onToggleAirline: (carrierKey: string) =>
      React.startTransition(() => {
        setSelectedAirlines((prev) => toggleItem(prev, carrierKey))
        setVisibleLimit(PAGE_BATCH_SIZE)
      }),
    onSelectOnlyAirline: (carrierKey: string) =>
      React.startTransition(() => {
        setSelectedAirlines([carrierKey])
        setVisibleLimit(PAGE_BATCH_SIZE)
      }),
    onClearAirlines: () =>
      React.startTransition(() => {
        setSelectedAirlines([])
        setVisibleLimit(PAGE_BATCH_SIZE)
      }),
    hasActiveFilters,
    onResetAllFilters: resetFilters,
  }

  return (
    <section
      aria-label="Confirmed group air tickets search and results"
      className="flex w-full max-w-full min-w-0 flex-col gap-4"
    >
      <Suspense fallback={null}>
        <GroupTicketsUrlHydrator onHydrate={handleHydrateFromUrl} />
      </Suspense>

      {/* 1. Single Emirates-Style Guided Flight Search Bar */}
      <GroupTicketsSearchBar
        tripMode={tripMode}
        onTripModeChange={(next) => {
          React.startTransition(() => {
            setTripMode(next)
            setLegacyAllowBothDirections(false)
            setLegacySectorConstraint(null)
            if (next !== "return") {
              setSelectedReturnDate("")
            }
            setVisibleLimit(PAGE_BATCH_SIZE)
          })
          closeSearchStep()
        }}
        activeStep={activeStep}
        onOpenStep={openSearchStep}
        onCloseStep={closeSearchStep}
        originOptions={originOptions}
        destinationOptions={destinationOptions}
        allAirportOptions={allAirportOptions}
        selectedOrigin={selectedOrigin}
        selectedDestination={selectedDestination}
        lockedOrigin={normalizedLockedOrigin}
        lockedDestination={normalizedLockedDest}
        lockedOriginLabel={lockedOriginLabel}
        lockedDestinationLabel={lockedDestinationLabel}
        canSwapRoute={canSwapRoute}
        swapDisabledReason={swapDisabledReason}
        onOriginChange={handleOriginChange}
        onDestinationChange={handleDestinationChange}
        onSwapRoute={handleSwapRoute}
        departureDateSlot={departureDatePopoverNode}
        returnDateSlot={returnDatePopoverNode}
        multiCityLegs={multiCityLegs}
        onUpdateMultiCityLeg={handleUpdateMultiCityLeg}
        onAddMultiCityLeg={handleAddMultiCityLeg}
        onRemoveMultiCityLeg={handleRemoveMultiCityLeg}
        renderMultiCityDateSlot={renderMultiCityDateSlot}
        travelers={travelers}
        onTravelersChange={(next) =>
          React.startTransition(() => {
            setTravelers(next)
            setVisibleLimit(PAGE_BATCH_SIZE)
          })
        }
        cabinClass={cabinClass}
        onCabinClassChange={(next) =>
          React.startTransition(() => {
            setCabinClass(next)
            setVisibleLimit(PAGE_BATCH_SIZE)
          })
        }
        onSearchSubmit={() => {
          cardsContainerRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          })
        }}
      />

      {isCustomQuotePrimaryMode ? (
        /* Hybrid Mode A: Multi-city OR Premium Cabin (Business / First / Premium Economy) */
        <div ref={cardsContainerRef} className="flex flex-col gap-4">
          <LazyCustomFlightQuoteCard
            key={`${tripMode}:${cabinClass}:${effectiveOrigin ?? ""}:${effectiveDestination ?? ""}:${selectedDate}:${selectedReturnDate}:${multiCityLegs.map((l) => `${l.originCode ?? ""}-${l.destinationCode ?? ""}-${l.departureDate}`).join(",")}`}
            tripMode={tripMode}
            cabinClass={cabinClass}
            selectedOrigin={effectiveOrigin ?? null}
            selectedDestination={effectiveDestination ?? null}
            selectedDate={selectedDate}
            selectedReturnDate={selectedReturnDate}
            multiCityLegs={multiCityLegs}
            travelers={travelers}
            reason={tripMode === "multicity" ? "multicity" : "premium_cabin"}
            economyAlternativeCount={
              tripMode !== "multicity" ? routeEconomyAlternatives.length : 0
            }
            economyLowestPkr={routeEconomyLowestPkr}
            onSwitchToEconomy={() =>
              React.startTransition(() => {
                setCabinClass("economy")
              })
            }
            onRequestSelectAirports={() =>
              openSearchStep(
                tripMode === "multicity"
                  ? "leg-0-origin"
                  : !effectiveOrigin
                    ? "origin"
                    : "destination"
              )
            }
          />
        </div>
      ) : (
        /* Hybrid Mode B: Instant PKR Economy Group Flights (Decluttered Above-the-Fold Layout) */
        <>
          {/* 2. Slim Borderless Single-Row Date Strip */}
          <WeeklyFareStrip
            items={dateStripItems}
            totalFlightsCount={dateStripTotalFlights}
            minOverallPkr={minRibbonPkr}
            cheapestVisibleThresholdPkr={cheapestRibbonMaxPkr}
            selectedDate={selectedDate}
            showPrices={showDatePrices}
            canScrollLeft={stripScrollState.left}
            canScrollRight={stripScrollState.right}
            dateStripRef={dateStripRef}
            onStripScroll={updateStripScrollState}
            onScrollByDirection={scrollDateStrip}
            onSelectDate={(iso) => selectRibbonDate(iso)}
            onClearDate={clearRibbonDate}
          />

          {/* 3. Pared-Down 2-Column Workspace (Flight Card #1 Immediately Above the Fold) */}
          <div className="flex flex-col items-start gap-6 lg:flex-row">
            {/* Borderless Sticky Desktop Filter Column (4 High-Signal Controls Only) */}
            <aside
              aria-label="Flight filters"
              className="hidden w-64 shrink-0 lg:sticky lg:top-24 lg:block"
            >
              <GroupTicketsFilterRail {...filterRailProps} idPrefix="desktop" />
            </aside>

            {/* Mobile Bottom Filter Sheet (mounts content only when opened) */}
            {mobileFiltersOpen ? (
              <Sheet
                open={mobileFiltersOpen}
                onOpenChange={setMobileFiltersOpen}
              >
                <SheetContent
                  side="bottom"
                  className="max-h-[85vh] overflow-y-auto rounded-t-3xl p-5"
                >
                  <SheetHeader className="border-b border-border pb-3 text-left">
                    <SheetTitle className="text-base font-bold text-foreground">
                      Filter Flights
                    </SheetTitle>
                    <SheetDescription className="text-xs text-muted-foreground">
                      {eligibleItems.length}{" "}
                      {eligibleItems.length === 1 ? "flight" : "flights"}{" "}
                      available
                    </SheetDescription>
                  </SheetHeader>

                  <div className="py-4">
                    <GroupTicketsFilterRail
                      {...filterRailProps}
                      idPrefix="mobile"
                    />
                  </div>

                  <div className="sticky bottom-0 border-t border-border bg-card pt-3">
                    <Button
                      type="button"
                      onClick={() => setMobileFiltersOpen(false)}
                      className="min-h-11 w-full rounded-xl bg-primary text-xs font-bold text-primary-foreground hover:bg-primary-hover"
                    >
                      Show {eligibleItems.length}{" "}
                      {eligibleItems.length === 1 ? "flight" : "flights"}
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            ) : null}

            {/* Right Results Column */}
            <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
              {/* Compact Results Count + View Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="status"
                  aria-live="polite"
                  className="text-xs font-semibold text-muted-foreground sm:text-sm"
                >
                  <span className="font-bold text-foreground tabular-nums">
                    {eligibleItems.length}
                  </span>{" "}
                  {tripMode === "return" && !legacyAllowBothDirections
                    ? eligibleItems.length === 1
                      ? "return flight"
                      : "return flights"
                    : tripMode === "oneway" && !legacyAllowBothDirections
                      ? eligibleItems.length === 1
                        ? "one-way flight"
                        : "one-way flights"
                      : eligibleItems.length === 1
                        ? "available flight"
                        : "available flights"}
                  {unavailableItems.length > 0 ? (
                    <span className="ml-1 text-xs text-muted-foreground tabular-nums">
                      ({unavailableItems.length} unavailable hidden)
                    </span>
                  ) : null}
                </div>

                <ToggleGroup
                  value={[viewMode]}
                  onValueChange={(vals) => {
                    const picked = vals[0] as GroupTicketViewMode | undefined
                    if (picked) {
                      React.startTransition(() => {
                        setViewMode(picked)
                      })
                    }
                  }}
                  aria-label="Switch results view mode"
                  className="rounded-xl border border-border bg-card p-1"
                >
                  <ToggleGroupItem
                    value="cards"
                    className={cn(
                      "min-h-8 gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                      viewMode === "cards"
                        ? "border-primary bg-accent/65 font-bold text-primary hover:bg-accent/75 hover:text-primary aria-pressed:bg-accent/65 aria-pressed:text-primary data-pressed:bg-accent/65 data-pressed:text-primary"
                        : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                    )}
                  >
                    <LayoutList className="size-3.5" aria-hidden="true" />
                    <span>Cards</span>
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="table"
                    className={cn(
                      "min-h-8 gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                      viewMode === "table"
                        ? "border-primary bg-accent/65 font-bold text-primary hover:bg-accent/75 hover:text-primary aria-pressed:bg-accent/65 aria-pressed:text-primary data-pressed:bg-accent/65 data-pressed:text-primary"
                        : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                    )}
                  >
                    <Table2 className="size-3.5" aria-hidden="true" />
                    <span>Schedule Table</span>
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              {/* 4-Tab Sort Bar */}
              {eligibleItems.length > 0 ? (
                <ToggleGroup
                  value={[sortBy]}
                  onValueChange={(vals) => {
                    const picked = vals[0] as GroupTicketSortKey | undefined
                    if (picked) {
                      React.startTransition(() => {
                        setSortBy(picked)
                        setVisibleLimit(PAGE_BATCH_SIZE)
                      })
                    }
                  }}
                  aria-label="Sort flights"
                  className="grid w-full grid-cols-2 gap-1.5 rounded-2xl border border-border bg-card p-1.5 sm:grid-cols-4"
                >
                  {(
                    [
                      {
                        key: "best_value",
                        label: "Best Value",
                        summary: sortTabSummaries.best_value,
                      },
                      {
                        key: "lowest_fare",
                        label: "Lowest Fare",
                        summary: sortTabSummaries.lowest_fare,
                      },
                      {
                        key: "earliest",
                        label: "Earliest",
                        summary: sortTabSummaries.earliest,
                      },
                      {
                        key: "direct_first",
                        label: "Direct First",
                        summary: sortTabSummaries.direct_first,
                      },
                    ] as const
                  ).map((option) => {
                    const isSelected = sortBy === option.key
                    return (
                      <ToggleGroupItem
                        key={option.key}
                        value={option.key}
                        className={cn(
                          "flex h-auto min-h-11 min-w-0 flex-col items-start justify-center gap-0.5 rounded-xl border px-3 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                          isSelected
                            ? "border-primary bg-accent/65 text-primary hover:bg-accent/75 hover:text-primary aria-pressed:bg-accent/65 aria-pressed:text-primary data-pressed:bg-accent/65 data-pressed:text-primary"
                            : "border-transparent text-foreground hover:bg-secondary/70"
                        )}
                      >
                        <span className="w-full truncate text-xs font-bold whitespace-nowrap">
                          {option.label}
                        </span>
                        <span
                          className={cn(
                            "w-full truncate text-xs tabular-nums",
                            isSelected
                              ? "font-semibold text-primary"
                              : "text-muted-foreground"
                          )}
                        >
                          {option.summary}
                        </span>
                      </ToggleGroupItem>
                    )
                  })}
                </ToggleGroup>
              ) : null}

              {/* Active Filter Chips */}
              {activeFilterChips.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeFilterChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={chip.onRemove}
                      className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-accent/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <span>{chip.label}</span>
                      <X
                        className="size-3 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-2 py-1 text-xs font-semibold text-gold-text hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
                  >
                    Clear all
                  </button>
                </div>
              ) : null}

              {/* Results Stream: Stacked Cards, Grouped Schedule Table, OR Exact-Date GDS Quote Fallback */}
              <div ref={cardsContainerRef} className="flex flex-col gap-3">
                {eligibleItems.length > 0 ? (
                  <>
                    {viewMode === "cards" ? (
                      visibleEligibleCards.map((item, idx) => (
                        <GroupTicketFlightCard
                          key={item.ticket.id}
                          item={item}
                          party={travelers}
                          isLowestFare={
                            lowestEligibleAdultPkr !== null &&
                            item.effectiveOffer.adultPricePkr ===
                              lowestEligibleAdultPkr
                          }
                          isExpanded={Boolean(
                            expandedTicketIds[item.ticket.id]
                          )}
                          hideCorridorLink={isCorridorLocked}
                          deferOffscreen={idx >= 3}
                          onToggleExpand={handleToggleExpand}
                          onBookSeats={handleBookSeats}
                        />
                      ))
                    ) : (
                      <LazyGroupTicketsScheduleTable
                        groups={scheduleTableData.groups}
                        party={travelers}
                        lockedOrigin={normalizedLockedOrigin}
                        lockedDestination={normalizedLockedDest}
                        onBookSeats={handleBookSeats}
                      />
                    )}

                    {remainingCount > 0 ? (
                      <div className="flex justify-center pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            React.startTransition(() => {
                              setVisibleLimit((prev) => prev + PAGE_BATCH_SIZE)
                            })
                          }
                          className="min-h-11 rounded-xl px-6 text-xs font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          Show more flights ({remainingCount} more)
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : showExactDateCustomQuoteFallback ? (
                  <div className="flex flex-col gap-4">
                    <LazyCustomFlightQuoteCard
                      key={`fallback:${tripMode}:${effectiveOrigin ?? ""}:${effectiveDestination ?? ""}:${selectedDate}:${selectedReturnDate}`}
                      tripMode={tripMode}
                      cabinClass={cabinClass}
                      selectedOrigin={effectiveOrigin ?? null}
                      selectedDestination={effectiveDestination ?? null}
                      selectedDate={selectedDate}
                      selectedReturnDate={selectedReturnDate}
                      multiCityLegs={multiCityLegs}
                      travelers={travelers}
                      reason="custom_dates"
                      economyAlternativeCount={routeEconomyAlternatives.length}
                      economyLowestPkr={routeEconomyLowestPkr}
                      onSwitchToEconomy={
                        routeEconomyAlternatives.length > 0
                          ? () =>
                              React.startTransition(() => {
                                setSelectedDate("")
                                setSelectedReturnDate("")
                              })
                          : undefined
                      }
                    />

                    {routeEconomyAlternatives.length > 0 ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-foreground">
                            Closest confirmed Economy group dates on this route
                          </h3>
                          <button
                            type="button"
                            onClick={() =>
                              React.startTransition(() => {
                                setSelectedDate("")
                                setSelectedReturnDate("")
                              })
                            }
                            className="text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
                          >
                            Show all {routeEconomyAlternatives.length} group
                            dates
                          </button>
                        </div>
                        {routeEconomyAlternatives.slice(0, 4).map((item) => (
                          <GroupTicketFlightCard
                            key={item.ticket.id}
                            item={item}
                            party={travelers}
                            isLowestFare={false}
                            isExpanded={Boolean(
                              expandedTicketIds[item.ticket.id]
                            )}
                            hideCorridorLink={isCorridorLocked}
                            onToggleExpand={handleToggleExpand}
                            onBookSeats={handleBookSeats}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <Empty className="border bg-card p-7 sm:p-9">
                    <EmptyHeader className="max-w-xl">
                      <EmptyMedia variant="icon">
                        <Compass aria-hidden="true" />
                      </EmptyMedia>
                      <ArabicText className="text-lg font-semibold text-gold-text">
                        بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                      </ArabicText>
                      <EmptyTitle className="text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
                        {tickets.length === 0
                          ? "Confirmed Group Flights Updating Shortly"
                          : "No Group Tickets Match Your Current Filters"}
                      </EmptyTitle>
                      <EmptyDescription>
                        {tickets.length === 0
                          ? "Our Askari 10, Lahore Cantt ticketing desk is confirming fresh Umrah, KSA, UAE, Gulf, and UK seat allotments."
                          : "Reset your filters below to view active departures, switch trip type, or message our ticketing desk directly on WhatsApp."}
                      </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent className="max-w-xl">
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {hasActiveFilters ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={resetFilters}
                            className="min-h-11 border-primary bg-accent/55 px-4 text-xs font-bold text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
                          >
                            <RotateCcw
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            <span>Reset Filters</span>
                          </Button>
                        ) : null}

                        {selectedDate || selectedReturnDate ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              clearRibbonDate()
                              setSelectedReturnDate("")
                            }}
                            className="min-h-11 px-4 text-xs font-semibold text-foreground hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
                          >
                            <span>Show All Dates</span>
                          </Button>
                        ) : null}

                        <Button
                          nativeButton={false}
                          variant="secondary"
                          render={
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-wa-surface="group_tickets_empty_state"
                            />
                          }
                          className="min-h-11 border border-border px-5 text-xs font-semibold text-primary hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
                        >
                          <MessageCircle
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          <span>WhatsApp Ticketing Desk</span>
                        </Button>
                      </div>
                    </EmptyContent>
                  </Empty>
                )}

                {/* Opt-In Unavailable Flights Disclosure */}
                {unavailableItems.length > 0 ? (
                  <div className="mt-2 flex flex-col gap-3 border-t border-border pt-4">
                    <Button
                      type="button"
                      variant="outline"
                      aria-expanded={showUnavailable}
                      onClick={() => setShowUnavailable((prev) => !prev)}
                      className="min-h-10 w-fit rounded-xl border-border bg-card px-4 text-xs font-semibold text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    >
                      <span>
                        {showUnavailable
                          ? `Hide ${unavailableItems.length} unavailable ${unavailableItems.length === 1 ? "flight" : "flights"}`
                          : `Show ${unavailableItems.length} unavailable ${unavailableItems.length === 1 ? "flight" : "flights"}`}
                      </span>
                      {showUnavailable ? (
                        <ChevronUp data-icon="inline-end" aria-hidden="true" />
                      ) : (
                        <ChevronDown
                          data-icon="inline-end"
                          aria-hidden="true"
                        />
                      )}
                    </Button>

                    {showUnavailable ? (
                      <div className="flex flex-col gap-3">
                        {unavailableItems
                          .slice(0, PAGE_BATCH_SIZE)
                          .map((item) => (
                            <GroupTicketFlightCard
                              key={item.ticket.id}
                              item={item}
                              party={travelers}
                              isLowestFare={false}
                              isExpanded={Boolean(
                                expandedTicketIds[item.ticket.id]
                              )}
                              dimmedUnavailable
                              hideCorridorLink={isCorridorLocked}
                              onToggleExpand={handleToggleExpand}
                              onBookSeats={handleBookSeats}
                            />
                          ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* Mobile Floating Filter Button */}
          <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 lg:hidden print:hidden">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground shadow-lg transition-transform hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-95 disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none sm:text-sm"
            >
              <SlidersHorizontal
                className="size-4 text-gold"
                aria-hidden="true"
              />
              <span>Filters</span>
              {activeFiltersCount > 0 ? (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-gold text-xs font-extrabold text-primary tabular-nums">
                  {activeFiltersCount}
                </span>
              ) : null}
            </button>
          </div>
        </>
      )}

      {/* Lazy-Loaded Booking Modal (Zero Hidden DOM Before Click) */}
      {selectedTicket ? (
        <LazyGroupTicketBookingModal
          ticket={selectedTicket}
          open={modalOpen}
          onOpenChange={(open) => {
            setModalOpen(open)
            if (!open) setSelectedTicket(null)
          }}
          agencyWhatsapp={agencyWhatsapp}
          initialPassengers={travelers}
          hideTrigger
        />
      ) : null}
    </section>
  )
}
