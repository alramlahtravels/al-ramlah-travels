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
} from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Luggage,
  MessageCircle,
  Plane,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Ticket,
  Utensils,
  X,
} from "lucide-react"
import { AirlineLogo } from "@/components/public/airline-logo"
import { ArabicText } from "@/components/public/arabic-text"
import { formatPkr } from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  formatTriStateMealLabel,
} from "@/components/seo/umrah-pricing-helpers"
import { useTrackedWaMeUrl } from "@/components/seo/utm-tracker"
import { resolveMatchedTicketOffer } from "@/lib/umrah/display-formatters"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Calendar,
  type CalendarDayMeta,
  useIsDesktopCalendar,
} from "@/components/ui/calendar"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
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
import { CalendarFooterBar } from "@/components/ui/themed-date-picker"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  formatCompactPkrFare,
  formatDisplayDate,
  formatRibbonDayLabel,
  getTodayPktDate,
  getTodayPktIso,
  parseIsoCalendarDate,
  toIsoCalendarDate,
} from "@/lib/domain/date-formatters"
import type {
  PublicGroupTicketCategory,
  PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import {
  buildValidCorridorRouteSlug,
  resolveAirportDirectoryEntry,
} from "@/lib/seo/slugs"
import { formatAirlineShortName } from "@/lib/umrah/display-formatters"
import { cn } from "@/lib/utils"

const LazyGroupTicketBookingModal = dynamic(() =>
  import("@/components/public/group-ticket-booking-modal").then(
    (mod) => mod.GroupTicketBookingModal
  )
)

export type CategoryFilterKey = "all" | PublicGroupTicketCategory
export type TripTypeFilterKey = "all" | "return" | "oneway"
export type SortKey = "lowest_fare" | "earliest" | "most_seats"

const PAGE_BATCH_SIZE = 20

const CATEGORY_FILTERS: ReadonlyArray<{
  key: CategoryFilterKey
  label: string
}> = [
  { key: "all", label: "All Sectors" },
  { key: "umrah", label: "Umrah Return" },
  { key: "ksa_one_way", label: "KSA One-Way" },
  { key: "uae_one_way", label: "UAE One-Way" },
  { key: "gulf_other", label: "Gulf" },
  { key: "uk_other", label: "UK" },
]

const CATEGORY_BADGE_LABELS: Record<PublicGroupTicketCategory, string> = {
  umrah: "Umrah Return",
  ksa_one_way: "KSA One-Way",
  uae_one_way: "UAE One-Way",
  gulf_other: "Gulf",
  uk_other: "UK",
}

const STANDARD_ORIGIN_ORDER = [
  "LHE",
  "KHI",
  "ISB",
  "MUX",
  "SKT",
  "LYP",
  "PEW",
  "UET",
  "DGK",
  "RYK",
  "GWD",
  "SKZ",
  "BHV",
]
const STANDARD_DEST_ORDER = [
  "JED",
  "MED",
  "RUH",
  "DMM",
  "ELQ",
  "TUU",
  "TIF",
  "YNB",
  "GIZ",
  "AHB",
  "HAS",
  "ABT",
  "DXB",
  "SHJ",
  "AUH",
  "RKT",
  "AAN",
  "FJR",
  "MCT",
  "SLL",
  "OHS",
  "BAH",
  "DOH",
  "KWI",
  "IST",
  "LHR",
  "MAN",
  "BHX",
  "EDI",
]

function compareAsciiAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function formatFlightTime(rawTime: string | null | undefined): string {
  const trimmed = (rawTime ?? "").trim()
  if (!trimmed) return ""
  return trimmed.replace(/(\b\d{1,2}:\d{2}):00\b/g, "$1")
}

function formatFlightDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "Schedule pending"
  const trimmed = isoDate.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatDisplayDate(trimmed, "Schedule pending")
  }
  const dmyMatch =
    /^(\d{1,2})-([A-Za-z]{3})-(\d{4})(?:\s+(\d{1,2}:\d{2})(?::00)?)?$/.exec(
      trimmed
    )
  if (dmyMatch) {
    const day = dmyMatch[1]!.padStart(2, "0")
    const month = dmyMatch[2]!
    const year = dmyMatch[3]!
    const time = dmyMatch[4]
    return time
      ? `${day} ${month} ${year} (${time})`
      : `${day} ${month} ${year}`
  }
  return trimmed.replace(/(\b\d{1,2}:\d{2}):00\b/g, "$1")
}

function formatSingleLegBaggage(first: number, second: number): string {
  if (second <= 10) {
    return `${first} kg checked + ${second} kg cabin`
  }
  return `${first} + ${second} kg`
}

function formatTicketBaggageLabel(
  allowance: string | null | undefined
): string {
  const trimmed = (allowance ?? "").trim()
  if (!trimmed) return "Standard Baggage"
  const singleMatch = /^\s*(\d+)\s*\+\s*(\d+)\s*(?:kg)?\s*$/i.exec(trimmed)
  if (singleMatch) {
    const first = Number(singleMatch[1])
    const second = Number(singleMatch[2])
    if (Number.isFinite(first) && Number.isFinite(second)) {
      return formatSingleLegBaggage(first, second)
    }
  }
  const dualMatch =
    /^\s*(\d+)\s*\+\s*(\d+)\s*(?:kg)?[\s,/]+(\d+)\s*\+\s*(\d+)\s*(?:kg)?\s*$/i.exec(
      trimmed
    )
  if (dualMatch) {
    const a1 = Number(dualMatch[1])
    const a2 = Number(dualMatch[2])
    const b1 = Number(dualMatch[3])
    const b2 = Number(dualMatch[4])
    if (
      Number.isFinite(a1) &&
      Number.isFinite(a2) &&
      Number.isFinite(b1) &&
      Number.isFinite(b2)
    ) {
      if (a1 === b1 && a2 === b2) {
        return formatSingleLegBaggage(a1, a2)
      }
      return `Out ${a1}+${a2} kg / Ret ${b1}+${b2} kg`
    }
  }
  return trimmed
}

export function hasCheckedBaggageIncluded(
  allowance: string | null | undefined
): boolean {
  const text = (allowance ?? "").trim().toLowerCase()
  if (!text) return false
  if (
    text === "-" ||
    text.startsWith("-kg") ||
    text.startsWith("- kg") ||
    /^[-–—]+\s*kg\b/.test(text) ||
    text === "0 kg" ||
    text === "0kg" ||
    text === "no bag" ||
    text === "no baggage" ||
    text.includes("hand carry only") ||
    text.includes("cabin only") ||
    text.includes("no checked")
  ) {
    return false
  }
  const plusMatch = /^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)/.exec(text)
  if (plusMatch) {
    const checkedKg = Number(plusMatch[1])
    return Number.isFinite(checkedKg) && checkedKg > 0
  }
  const leadingNumMatch = /^(\d+(?:\.\d+)?)\s*k?g\b/.exec(text)
  if (leadingNumMatch) {
    const kg = Number(leadingNumMatch[1])
    return Number.isFinite(kg) && kg > 0
  }
  const anyPositiveNum = /(\d+(?:\.\d+)?)/.exec(text)
  if (anyPositiveNum) {
    const kg = Number(anyPositiveNum[1])
    return Number.isFinite(kg) && kg > 0
  }
  return false
}

function isTicketFamilyEligible(ticket: PublicGroupTicketDto): boolean {
  if (ticket.allowsChildren !== false && ticket.allowsInfants !== false) {
    return true
  }
  if (ticket.hasChildFriendlyBackup) return true
  return (ticket.backupOffers ?? []).some(
    (b) => b.allowsChildren !== false && b.allowsInfants !== false
  )
}

function toggleCode(list: string[], code: string): string[] {
  return list.includes(code)
    ? list.filter((item) => item !== code)
    : [...list, code]
}

interface HydratedUrlFilters {
  origin?: string
  dest?: string
  category?: CategoryFilterKey
  trip?: TripTypeFilterKey
  date?: string
  adults?: number
  children?: number
  infants?: number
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

function normalizeCategoryParam(
  raw: string | null
): CategoryFilterKey | undefined {
  if (!raw) return undefined
  const val = raw.trim().toLowerCase()
  if (
    val === "all" ||
    val === "umrah" ||
    val === "ksa_one_way" ||
    val === "uae_one_way" ||
    val === "gulf_other" ||
    val === "uk_other"
  ) {
    return val
  }
  return undefined
}

function normalizeTripParam(raw: string | null): TripTypeFilterKey | undefined {
  if (!raw) return undefined
  const val = raw.trim().toLowerCase()
  if (val === "return" || val === "round_trip") return "return"
  if (val === "oneway" || val === "one_way") return "oneway"
  if (val === "all") return "all"
  return undefined
}

function GroupTicketsUrlHydrator({
  onHydrate,
}: {
  onHydrate: (filters: HydratedUrlFilters) => void
}): null {
  const searchParams = useSearchParams()
  const serialized = searchParams?.toString() ?? ""

  useEffect(() => {
    if (!serialized) return
    const params = new URLSearchParams(serialized)
    const originRaw = params.get("origin")?.trim().toUpperCase()
    const destRaw = params.get("dest")?.trim().toUpperCase()
    const dateRaw = params.get("date")?.trim()
    const parsedAdults = parseBoundedIntParam(params.get("adults"), 1, 30)
    const parsedChildren = parseBoundedIntParam(params.get("children"), 0, 20)
    const rawInfants = parseBoundedIntParam(params.get("infants"), 0, 10)
    const parsedInfants =
      rawInfants !== undefined && parsedAdults !== undefined
        ? Math.min(rawInfants, parsedAdults)
        : rawInfants

    onHydrate({
      origin: originRaw && /^[A-Z]{3}$/.test(originRaw) ? originRaw : undefined,
      dest: destRaw && /^[A-Z]{3}$/.test(destRaw) ? destRaw : undefined,
      category: normalizeCategoryParam(params.get("category")),
      trip: normalizeTripParam(params.get("trip")),
      date:
        dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : undefined,
      adults: parsedAdults,
      children: parsedChildren,
      infants: parsedInfants,
    })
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
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:gap-7 sm:px-6 sm:py-8 lg:px-8">
        <div className="flex flex-col gap-3 border-b border-border pb-5">
          {showBackLink ? <Skeleton className="h-4 w-36 rounded-md" /> : null}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9 w-72 sm:h-10 sm:w-96" />
              <Skeleton className="h-4 w-full max-w-xl" />
            </div>
            <Skeleton className="h-6 w-28" />
          </div>
        </div>

        {/* Route, Sector & Date Bar Skeleton */}
        <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/80 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-10 w-44 rounded-xl" />
              <Skeleton className="h-10 w-44 rounded-xl" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-10 w-52 rounded-xl" />
              <Skeleton className="h-10 w-56 rounded-xl" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/80 py-2.5">
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-28 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-hidden">
              <Skeleton className="h-8 w-24 shrink-0 rounded-full" />
              <Skeleton className="h-8 w-24 shrink-0 rounded-full" />
              <Skeleton className="h-8 w-24 shrink-0 rounded-full" />
            </div>
            <Skeleton className="h-8 w-28 shrink-0 rounded-full" />
          </div>

          <div className="mt-2.5 flex items-stretch gap-2 overflow-hidden">
            {Array.from({ length: 7 }, (_, idx) => (
              <Skeleton
                key={idx}
                className="h-16 min-w-[132px] shrink-0 rounded-xl"
              />
            ))}
          </div>
        </div>

        {/* Split Sidebar + Feed Skeleton */}
        <div className="flex flex-col items-start gap-5 lg:flex-row">
          <div className="hidden w-[272px] shrink-0 rounded-2xl border border-border bg-card p-4 lg:flex lg:flex-col lg:gap-4">
            <Skeleton className="h-5 w-28" />
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-full rounded-xl" />
              <Skeleton className="h-8 w-full rounded-xl" />
              <Skeleton className="h-8 w-full rounded-xl" />
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-5/6" />
              <Skeleton className="h-5 w-4/5" />
            </div>
          </div>

          <div className="flex w-full min-w-0 flex-1 flex-col gap-3.5">
            <Skeleton className="h-5 w-40" />
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-border bg-card p-1.5">
              <Skeleton className="h-11 rounded-xl" />
              <Skeleton className="h-11 rounded-xl" />
              <Skeleton className="h-11 rounded-xl" />
            </div>

            {Array.from({ length: 4 }, (_, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5 md:grid-cols-12"
              >
                <div className="flex flex-col gap-2 md:col-span-3">
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-8 w-12 shrink-0 rounded-lg" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>

                <div className="flex flex-col gap-2.5 md:col-span-6">
                  <Skeleton className="h-6 w-full" />
                  <div className="flex gap-2">
                    <Skeleton className="h-6 w-24 rounded-full" />
                    <Skeleton className="h-6 w-32 rounded-lg" />
                  </div>
                </div>

                <div className="flex flex-col gap-2 border-t border-border pt-3 md:col-span-3 md:items-end md:border-t-0 md:pt-0">
                  <Skeleton className="h-6 w-28" />
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-10 w-32 rounded-xl" />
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

export function GroupTicketsExplorer({
  tickets,
  agencyWhatsapp,
  lockedOrigin,
  lockedDestination,
  quickCorridors,
  initialOrigin,
  initialDestination,
  initialCategory = "all",
  initialTripType = "all",
  initialDate = "",
}: GroupTicketsExplorerProps): React.ReactElement {
  const todayPkt = useMemo(() => getTodayPktIso(), [])
  const todayPktDate = useMemo(() => getTodayPktDate(), [])
  const isDesktopCalendar = useIsDesktopCalendar()

  const normalizedLockedOrigin = lockedOrigin?.trim().toUpperCase() || undefined
  const normalizedLockedDest =
    lockedDestination?.trim().toUpperCase() || undefined
  const isCorridorLocked = Boolean(
    normalizedLockedOrigin && normalizedLockedDest
  )

  const [categoryFilter, setCategoryFilter] =
    useState<CategoryFilterKey>(initialCategory)
  const [tripTypeFilter, setTripTypeFilter] =
    useState<TripTypeFilterKey>(initialTripType)
  const [selectedOrigins, setSelectedOrigins] = useState<string[]>(() => {
    if (normalizedLockedOrigin) return [normalizedLockedOrigin]
    const clean = initialOrigin?.trim().toUpperCase()
    return clean && clean !== "ALL" ? [clean] : []
  })
  const [selectedDestinations, setSelectedDestinations] = useState<string[]>(
    () => {
      if (normalizedLockedDest) return [normalizedLockedDest]
      const clean = initialDestination?.trim().toUpperCase()
      return clean && clean !== "ALL" ? [clean] : []
    }
  )
  const [selectedDate, setSelectedDate] = useState<string>(initialDate)
  const [ribbonDatePopoverOpen, setRibbonDatePopoverOpen] =
    useState<boolean>(false)
  const [activeRibbonMonth, setActiveRibbonMonth] = useState<string | null>(
    null
  )
  const dateStripRef = useRef<HTMLDivElement | null>(null)
  const cardsContainerRef = useRef<HTMLDivElement | null>(null)
  const [stripScrollState, setStripScrollState] = useState({
    left: false,
    right: false,
  })
  const [searchQuery, setSearchQuery] = useState<string>("")
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([])
  const [baggageOnly, setBaggageOnly] = useState<boolean>(false)
  const [mealOnly, setMealOnly] = useState<boolean>(false)
  const [familyFriendlyOnly, setFamilyFriendlyOnly] = useState<boolean>(false)
  const [sortBy, setSortBy] = useState<SortKey>("lowest_fare")
  const [visibleLimit, setVisibleLimit] = useState<number>(PAGE_BATCH_SIZE)
  const [expandedTicketIds, setExpandedTicketIds] = useState<
    Record<string, boolean>
  >({})
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false)

  const [selectedTicket, setSelectedTicket] =
    useState<PublicGroupTicketDto | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [requestedPassengers, setRequestedPassengers] = useState<{
    adults: number
    children: number
    infants: number
    hasUrlOverride: boolean
  }>({ adults: 1, children: 0, infants: 0, hasUrlOverride: false })

  const deferredCategoryFilter = useDeferredValue(categoryFilter)
  const deferredTripTypeFilter = useDeferredValue(tripTypeFilter)
  const deferredSelectedOrigins = useDeferredValue(selectedOrigins)
  const deferredSelectedDestinations = useDeferredValue(selectedDestinations)
  const deferredSelectedDate = useDeferredValue(selectedDate)
  const deferredSearchQuery = useDeferredValue(searchQuery)
  const deferredSelectedAirlines = useDeferredValue(selectedAirlines)
  const deferredBaggageOnly = useDeferredValue(baggageOnly)
  const deferredMealOnly = useDeferredValue(mealOnly)
  const deferredFamilyFriendlyOnly = useDeferredValue(familyFriendlyOnly)
  const deferredSortBy = useDeferredValue(sortBy)
  const deferredVisibleLimit = useDeferredValue(visibleLimit)
  const deferredRequestedPassengers = useDeferredValue(requestedPassengers)

  const requestedSeatCount =
    requestedPassengers.adults + requestedPassengers.children
  const deferredRequestedSeatCount =
    deferredRequestedPassengers.adults + deferredRequestedPassengers.children

  const selectedDateObj = useMemo(
    () => (selectedDate ? parseIsoCalendarDate(selectedDate) : undefined),
    [selectedDate]
  )

  const handleHydrateFromUrl = useCallback(
    (hydrated: HydratedUrlFilters) => {
      React.startTransition(() => {
        if (!normalizedLockedOrigin && hydrated.origin) {
          setSelectedOrigins([hydrated.origin])
        }
        if (!normalizedLockedDest && hydrated.dest) {
          setSelectedDestinations([hydrated.dest])
        }
        if (hydrated.category) {
          setCategoryFilter(hydrated.category)
        }
        if (hydrated.trip) {
          setTripTypeFilter(hydrated.trip)
        }
        if (hydrated.date) {
          setSelectedDate(hydrated.date)
        }
        if (
          hydrated.adults !== undefined ||
          hydrated.children !== undefined ||
          hydrated.infants !== undefined
        ) {
          const nextAdults = hydrated.adults ?? 1
          const nextChildren = hydrated.children ?? 0
          const nextInfants = Math.min(nextAdults, hydrated.infants ?? 0)
          setRequestedPassengers({
            adults: nextAdults,
            children: nextChildren,
            infants: nextInfants,
            hasUrlOverride: true,
          })
        }
        setVisibleLimit(PAGE_BATCH_SIZE)
      })
    },
    [normalizedLockedOrigin, normalizedLockedDest]
  )

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilterKey, number> = {
      all: tickets.length,
      umrah: 0,
      ksa_one_way: 0,
      uae_one_way: 0,
      gulf_other: 0,
      uk_other: 0,
    }
    for (const t of tickets) {
      counts[t.category] += 1
    }
    return counts
  }, [tickets])

  const originFacets = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of tickets) {
      const code = t.originCode.trim().toUpperCase()
      if (!code) continue
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => {
      const idxA = STANDARD_ORIGIN_ORDER.indexOf(a[0])
      const idxB = STANDARD_ORIGIN_ORDER.indexOf(b[0])
      if (idxA !== -1 && idxB !== -1) return idxA - idxB
      if (idxA !== -1) return -1
      if (idxB !== -1) return 1
      return b[1] - a[1] || a[0].localeCompare(b[0])
    })
  }, [tickets])

  const destinationFacets = useMemo(() => {
    const counts = new Map<string, number>()
    for (const t of tickets) {
      const code = t.destinationCode.trim().toUpperCase()
      if (!code) continue
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => {
      const idxA = STANDARD_DEST_ORDER.indexOf(a[0])
      const idxB = STANDARD_DEST_ORDER.indexOf(b[0])
      if (idxA !== -1 && idxB !== -1) return idxA - idxB
      if (idxA !== -1) return -1
      if (idxB !== -1) return 1
      return b[1] - a[1] || a[0].localeCompare(b[0])
    })
  }, [tickets])

  const originSelectItems = useMemo(
    () => [
      { value: "ALL", label: "All Pakistan Origins" },
      ...originFacets.map(([code]) => {
        const entry = resolveAirportDirectoryEntry(code)
        return {
          value: code,
          label: entry ? `${entry.cityName} (${code})` : code,
        }
      }),
    ],
    [originFacets]
  )

  const destSelectItems = useMemo(
    () => [
      { value: "ALL", label: "All Destinations" },
      ...destinationFacets.map(([code]) => {
        const entry = resolveAirportDirectoryEntry(code)
        return {
          value: code,
          label: entry ? `${entry.cityName} (${code})` : code,
        }
      }),
    ],
    [destinationFacets]
  )

  const airlineFacets = useMemo(() => {
    const map = new Map<
      string,
      {
        label: string
        iataCode: string | null
        logoUrl: string | null
        count: number
        lowestPkr: number
      }
    >()
    for (const t of tickets) {
      const carrier = (t.airline?.name ?? t.airlineNameSnapshot).trim()
      if (!carrier) continue
      const existing = map.get(carrier)
      const candidatePrice =
        t.adultPricePkr > 0 ? t.adultPricePkr : Number.MAX_SAFE_INTEGER
      if (existing) {
        existing.count += 1
        if (candidatePrice < existing.lowestPkr) {
          existing.lowestPkr = candidatePrice
        }
      } else {
        map.set(carrier, {
          label: formatAirlineShortName(carrier, t.airline?.iataCode),
          iataCode: t.airline?.iataCode ?? null,
          logoUrl: t.airline?.logoUrl ?? null,
          count: 1,
          lowestPkr: candidatePrice,
        })
      }
    }
    return Array.from(map.entries()).sort(
      (a, b) => a[1].lowestPkr - b[1].lowestPkr || a[0].localeCompare(b[0])
    )
  }, [tickets])

  const searchableTickets = useMemo(
    () =>
      tickets.map((ticket) => {
        const carrierName = ticket.airline?.name ?? ticket.airlineNameSnapshot
        return {
          ticket,
          originCode: ticket.originCode.trim().toUpperCase(),
          destCode: ticket.destinationCode.trim().toUpperCase(),
          carrier: carrierName.trim(),
          hasBaggage: hasCheckedBaggageIncluded(ticket.baggageAllowance),
          hay: [
            carrierName,
            ticket.airline?.iataCode ?? "",
            ticket.ticketCode,
            ticket.sector,
            ticket.originCode,
            ticket.destinationCode,
            ticket.outboundFlightNumber,
            ticket.returnFlightNumber ?? "",
          ]
            .join(" ")
            .toLowerCase(),
        }
      }),
    [tickets]
  )

  // satisfies AC-8: filter-aware date ribbon across all active filters (excluding only selectedDate) + outboundDate >= todayPkt
  const dateStripOptions = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase()
    const map = new Map<string, { count: number; lowestPkr: number }>()
    for (const item of searchableTickets) {
      const { ticket, originCode, destCode, carrier, hasBaggage, hay } = item
      if (categoryFilter !== "all" && ticket.category !== categoryFilter) {
        continue
      }
      if (tripTypeFilter === "return" && !ticket.isRoundTrip) {
        continue
      }
      if (tripTypeFilter === "oneway" && ticket.isRoundTrip) {
        continue
      }
      if (normalizedLockedOrigin && originCode !== normalizedLockedOrigin) {
        continue
      }
      if (
        !normalizedLockedOrigin &&
        selectedOrigins.length > 0 &&
        !selectedOrigins.includes(originCode)
      ) {
        continue
      }
      if (normalizedLockedDest && destCode !== normalizedLockedDest) {
        continue
      }
      if (
        !normalizedLockedDest &&
        selectedDestinations.length > 0 &&
        !selectedDestinations.includes(destCode)
      ) {
        continue
      }
      if (selectedAirlines.length > 0 && !selectedAirlines.includes(carrier)) {
        continue
      }
      if (baggageOnly && !hasBaggage) {
        continue
      }
      if (mealOnly && ticket.mealIncluded !== true) {
        continue
      }
      if (familyFriendlyOnly && !isTicketFamilyEligible(ticket)) {
        continue
      }
      if (deferredRequestedPassengers.hasUrlOverride) {
        const matched = resolveMatchedTicketOffer(
          ticket,
          Math.max(1, deferredRequestedSeatCount),
          {
            children: deferredRequestedPassengers.children,
            infants: deferredRequestedPassengers.infants,
          }
        )
        if (!matched.eligible) {
          continue
        }
      }
      if (normalizedQuery && !hay.includes(normalizedQuery)) {
        continue
      }
      if (!ticket.outboundDate || ticket.outboundDate < todayPkt) {
        continue
      }
      const existing = map.get(ticket.outboundDate)
      const price =
        ticket.adultPricePkr > 0
          ? ticket.adultPricePkr
          : Number.MAX_SAFE_INTEGER
      if (existing) {
        existing.count += 1
        if (price < existing.lowestPkr) existing.lowestPkr = price
      } else {
        map.set(ticket.outboundDate, { count: 1, lowestPkr: price })
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [
    searchableTickets,
    categoryFilter,
    tripTypeFilter,
    normalizedLockedOrigin,
    normalizedLockedDest,
    selectedOrigins,
    selectedDestinations,
    selectedAirlines,
    baggageOnly,
    mealOnly,
    familyFriendlyOnly,
    deferredRequestedPassengers.hasUrlOverride,
    deferredRequestedPassengers.children,
    deferredRequestedPassengers.infants,
    deferredRequestedSeatCount,
    searchQuery,
    todayPkt,
  ])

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
  }, [dateStripItems])

  const availableRibbonDateSet = useMemo(
    () => new Set(dateStripItems.map((item) => item.isoDate)),
    [dateStripItems]
  )

  const { calendarDayMeta, nextAvailableIso } = useMemo(() => {
    let globalLowestPkr = Number.MAX_SAFE_INTEGER
    for (const item of dateStripItems) {
      if (
        item.lowestPkr !== null &&
        item.lowestPkr > 0 &&
        item.lowestPkr < globalLowestPkr
      ) {
        globalLowestPkr = item.lowestPkr
      }
    }
    const hasGlobalLowest = globalLowestPkr < Number.MAX_SAFE_INTEGER
    const meta: Record<string, CalendarDayMeta> = {}
    for (const item of dateStripItems) {
      const isLowest = Boolean(
        hasGlobalLowest &&
        item.lowestPkr !== null &&
        item.lowestPkr === globalLowestPkr
      )
      const compactLabel =
        item.lowestPkr !== null && item.lowestPkr > 0
          ? formatCompactPkrFare(item.lowestPkr)
          : undefined
      const fareHint =
        item.lowestPkr !== null && item.lowestPkr > 0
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
  }, [dateStripItems])

  const defaultCalendarMonth = useMemo(
    () =>
      selectedDateObj ??
      (nextAvailableIso ? parseIsoCalendarDate(nextAvailableIso) : undefined) ??
      todayPktDate,
    [nextAvailableIso, selectedDateObj, todayPktDate]
  )

  const ribbonMonths = useMemo(() => {
    const months = new Map<
      string,
      { key: string; label: string; dateCount: number; flightCount: number }
    >()
    for (const item of dateStripItems) {
      const existing = months.get(item.monthKey)
      if (existing) {
        existing.dateCount += 1
        existing.flightCount += item.count
      } else {
        months.set(item.monthKey, {
          key: item.monthKey,
          label: item.monthLabel,
          dateCount: 1,
          flightCount: item.count,
        })
      }
    }
    return Array.from(months.values())
  }, [dateStripItems])

  const effectiveRibbonMonth =
    activeRibbonMonth && ribbonMonths.some((m) => m.key === activeRibbonMonth)
      ? activeRibbonMonth
      : null

  const visibleDateStripItems = useMemo(
    () =>
      effectiveRibbonMonth
        ? dateStripItems.filter(
            (item) => item.monthKey === effectiveRibbonMonth
          )
        : dateStripItems,
    [dateStripItems, effectiveRibbonMonth]
  )

  const selectedRibbonItem = useMemo(
    () =>
      selectedDate
        ? (dateStripItems.find((item) => item.isoDate === selectedDate) ?? null)
        : null,
    [dateStripItems, selectedDate]
  )

  const cheapestRibbonMaxPkr = useMemo(() => {
    const prices: number[] = []
    for (const item of visibleDateStripItems) {
      if (item.lowestPkr !== null && item.lowestPkr > 0) {
        prices.push(item.lowestPkr)
      }
    }
    if (prices.length < 3) return null
    const min = Math.min(...prices)
    const max = Math.max(...prices)
    if (max <= min) return null
    return min * 1.05
  }, [visibleDateStripItems])

  const [ribbonCalendarMonth, setRibbonCalendarMonth] = useState<Date>(
    () => defaultCalendarMonth
  )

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
    visibleDateStripItems.length,
    effectiveRibbonMonth,
  ])

  const scrollDateStrip = (direction: -1 | 1) => {
    const el = dateStripRef.current
    if (!el) return
    const step = Math.max(240, Math.round(el.clientWidth * 0.65))
    el.scrollBy({
      left: direction * step,
      behavior: "smooth",
    })
  }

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
    (iso: string, closePopover: () => void) => {
      if (!iso || iso < todayPkt || !availableRibbonDateSet.has(iso)) return
      const parsed = parseIsoCalendarDate(iso)
      if (parsed) {
        setRibbonCalendarMonth(parsed)
      }
      const pickedMonth = iso.slice(0, 7)
      React.startTransition(() => {
        if (
          effectiveRibbonMonth !== null &&
          effectiveRibbonMonth !== pickedMonth
        ) {
          setActiveRibbonMonth(pickedMonth)
        }
        setSelectedDate(iso)
        setVisibleLimit(PAGE_BATCH_SIZE)
      })
      closePopover()
      scrollDateCardIntoView(iso)
    },
    [
      availableRibbonDateSet,
      effectiveRibbonMonth,
      scrollDateCardIntoView,
      todayPkt,
    ]
  )

  const clearRibbonDate = useCallback((closePopover?: () => void) => {
    React.startTransition(() => {
      setSelectedDate("")
      setVisibleLimit(PAGE_BATCH_SIZE)
    })
    closePopover?.()
  }, [])

  const isCalendarDayDisabled = useCallback(
    (date: Date) => {
      const iso = toIsoCalendarDate(date)
      return !iso || iso < todayPkt || !availableRibbonDateSet.has(iso)
    },
    [availableRibbonDateSet, todayPkt]
  )

  const matchingTickets = useMemo(() => {
    const normalizedQuery = deferredSearchQuery.trim().toLowerCase()
    const matching: PublicGroupTicketDto[] = []
    for (const item of searchableTickets) {
      const { ticket, originCode, destCode, carrier, hasBaggage, hay } = item
      if (
        deferredCategoryFilter !== "all" &&
        ticket.category !== deferredCategoryFilter
      ) {
        continue
      }
      if (deferredTripTypeFilter === "return" && !ticket.isRoundTrip) {
        continue
      }
      if (deferredTripTypeFilter === "oneway" && ticket.isRoundTrip) {
        continue
      }
      if (normalizedLockedOrigin && originCode !== normalizedLockedOrigin) {
        continue
      }
      if (
        !normalizedLockedOrigin &&
        deferredSelectedOrigins.length > 0 &&
        !deferredSelectedOrigins.includes(originCode)
      ) {
        continue
      }
      if (normalizedLockedDest && destCode !== normalizedLockedDest) {
        continue
      }
      if (
        !normalizedLockedDest &&
        deferredSelectedDestinations.length > 0 &&
        !deferredSelectedDestinations.includes(destCode)
      ) {
        continue
      }
      if (
        deferredSelectedDate &&
        ticket.outboundDate !== deferredSelectedDate
      ) {
        continue
      }
      if (
        deferredSelectedAirlines.length > 0 &&
        !deferredSelectedAirlines.includes(carrier)
      ) {
        continue
      }
      if (deferredBaggageOnly && !hasBaggage) {
        continue
      }
      if (deferredMealOnly && ticket.mealIncluded !== true) {
        continue
      }
      if (deferredFamilyFriendlyOnly && !isTicketFamilyEligible(ticket)) {
        continue
      }
      if (deferredRequestedPassengers.hasUrlOverride) {
        const matched = resolveMatchedTicketOffer(
          ticket,
          Math.max(1, deferredRequestedSeatCount),
          {
            children: deferredRequestedPassengers.children,
            infants: deferredRequestedPassengers.infants,
          }
        )
        if (!matched.eligible) {
          continue
        }
      }
      if (normalizedQuery && !hay.includes(normalizedQuery)) {
        continue
      }
      matching.push(ticket)
    }
    return matching
  }, [
    searchableTickets,
    deferredSearchQuery,
    deferredCategoryFilter,
    deferredTripTypeFilter,
    normalizedLockedOrigin,
    normalizedLockedDest,
    deferredSelectedOrigins,
    deferredSelectedDestinations,
    deferredSelectedDate,
    deferredSelectedAirlines,
    deferredBaggageOnly,
    deferredMealOnly,
    deferredFamilyFriendlyOnly,
    deferredRequestedPassengers.hasUrlOverride,
    deferredRequestedPassengers.children,
    deferredRequestedPassengers.infants,
    deferredRequestedSeatCount,
  ])

  const filteredTickets = useMemo(() => {
    const sorted = [...matchingTickets]
    if (deferredSortBy === "earliest") {
      sorted.sort(
        (a, b) =>
          compareAsciiAsc(a.outboundDate, b.outboundDate) ||
          compareAsciiAsc(a.outboundTime ?? "", b.outboundTime ?? "")
      )
    } else if (deferredSortBy === "most_seats") {
      sorted.sort((a, b) => b.seatsRemaining - a.seatsRemaining)
    } else {
      sorted.sort((a, b) => {
        const priceA =
          a.adultPricePkr > 0 ? a.adultPricePkr : Number.MAX_SAFE_INTEGER
        const priceB =
          b.adultPricePkr > 0 ? b.adultPricePkr : Number.MAX_SAFE_INTEGER
        return (
          priceA - priceB || compareAsciiAsc(a.outboundDate, b.outboundDate)
        )
      })
    }
    return sorted
  }, [matchingTickets, deferredSortBy])

  const lowestFilteredAdultPkr = useMemo(() => {
    let min = Number.MAX_SAFE_INTEGER
    for (const t of filteredTickets) {
      if (t.adultPricePkr > 0 && t.adultPricePkr < min) {
        min = t.adultPricePkr
      }
    }
    return min < Number.MAX_SAFE_INTEGER ? min : null
  }, [filteredTickets])

  const earliestDateSummary = useMemo(() => {
    if (filteredTickets.length === 0) return null
    let min = filteredTickets[0]?.outboundDate ?? ""
    for (const t of filteredTickets) {
      if (t.outboundDate && t.outboundDate < min) {
        min = t.outboundDate
      }
    }
    return min || null
  }, [filteredTickets])

  const mostSeatsCount = useMemo(() => {
    let max = 0
    for (const t of filteredTickets) {
      if (t.seatsRemaining > max) max = t.seatsRemaining
    }
    return max
  }, [filteredTickets])

  const activeFiltersCount = useMemo(() => {
    let count = 0
    if (categoryFilter !== "all") count += 1
    if (tripTypeFilter !== "all") count += 1
    if (!normalizedLockedOrigin && selectedOrigins.length > 0) count += 1
    if (!normalizedLockedDest && selectedDestinations.length > 0) count += 1
    if (selectedDate) count += 1
    if (searchQuery.trim()) count += 1
    if (selectedAirlines.length > 0) count += 1
    if (baggageOnly) count += 1
    if (mealOnly) count += 1
    if (familyFriendlyOnly) count += 1
    if (requestedPassengers.hasUrlOverride && requestedSeatCount > 1) {
      count += 1
    }
    return count
  }, [
    categoryFilter,
    tripTypeFilter,
    normalizedLockedOrigin,
    normalizedLockedDest,
    selectedOrigins,
    selectedDestinations,
    selectedDate,
    searchQuery,
    selectedAirlines,
    baggageOnly,
    mealOnly,
    familyFriendlyOnly,
    requestedPassengers.hasUrlOverride,
    requestedSeatCount,
  ])

  const hasActiveFilters = activeFiltersCount > 0 || sortBy !== "lowest_fare"

  const resetFilters = () => {
    React.startTransition(() => {
      setCategoryFilter("all")
      setTripTypeFilter("all")
      if (!normalizedLockedOrigin) setSelectedOrigins([])
      if (!normalizedLockedDest) setSelectedDestinations([])
      setSelectedDate("")
      setActiveRibbonMonth(null)
      setSearchQuery("")
      setSelectedAirlines([])
      setBaggageOnly(false)
      setMealOnly(false)
      setFamilyFriendlyOnly(false)
      setRequestedPassengers({
        adults: 1,
        children: 0,
        infants: 0,
        hasUrlOverride: false,
      })
      setSortBy("lowest_fare")
      setVisibleLimit(PAGE_BATCH_SIZE)
    })
  }

  const activeFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = []
    if (categoryFilter !== "all") {
      chips.push({
        key: `cat:${categoryFilter}`,
        label: CATEGORY_BADGE_LABELS[categoryFilter],
        onRemove: () =>
          React.startTransition(() => {
            setCategoryFilter("all")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (tripTypeFilter !== "all") {
      chips.push({
        key: `trip:${tripTypeFilter}`,
        label: tripTypeFilter === "return" ? "Return" : "One-Way",
        onRemove: () =>
          React.startTransition(() => {
            setTripTypeFilter("all")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (!normalizedLockedOrigin) {
      for (const code of selectedOrigins) {
        const entry = resolveAirportDirectoryEntry(code)
        chips.push({
          key: `orig:${code}`,
          label: entry ? `From ${entry.cityName} (${code})` : `From ${code}`,
          onRemove: () =>
            React.startTransition(() => {
              setSelectedOrigins((prev) => prev.filter((item) => item !== code))
              setVisibleLimit(PAGE_BATCH_SIZE)
            }),
        })
      }
    }
    if (!normalizedLockedDest) {
      for (const code of selectedDestinations) {
        const entry = resolveAirportDirectoryEntry(code)
        chips.push({
          key: `dest:${code}`,
          label: entry ? `To ${entry.cityName} (${code})` : `To ${code}`,
          onRemove: () =>
            React.startTransition(() => {
              setSelectedDestinations((prev) =>
                prev.filter((item) => item !== code)
              )
              setVisibleLimit(PAGE_BATCH_SIZE)
            }),
        })
      }
    }
    if (selectedDate) {
      chips.push({
        key: `date:${selectedDate}`,
        label: formatDisplayDate(selectedDate, selectedDate),
        onRemove: () =>
          React.startTransition(() => {
            setSelectedDate("")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    for (const airline of selectedAirlines) {
      chips.push({
        key: `air:${airline}`,
        label: formatAirlineShortName(airline),
        onRemove: () =>
          React.startTransition(() => {
            setSelectedAirlines((prev) =>
              prev.filter((item) => item !== airline)
            )
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (baggageOnly) {
      chips.push({
        key: "baggage",
        label: "Checked Baggage",
        onRemove: () =>
          React.startTransition(() => {
            setBaggageOnly(false)
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (mealOnly) {
      chips.push({
        key: "meal",
        label: "Meal Included",
        onRemove: () =>
          React.startTransition(() => {
            setMealOnly(false)
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (familyFriendlyOnly) {
      chips.push({
        key: "family",
        label: "Family-Friendly (Children & Infants)",
        onRemove: () =>
          React.startTransition(() => {
            setFamilyFriendlyOnly(false)
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (searchQuery.trim()) {
      chips.push({
        key: "query",
        label: `Search: "${searchQuery.trim()}"`,
        onRemove: () =>
          React.startTransition(() => {
            setSearchQuery("")
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    if (requestedPassengers.hasUrlOverride && requestedSeatCount > 1) {
      chips.push({
        key: "pax",
        label: `${requestedSeatCount} seats requested`,
        onRemove: () =>
          React.startTransition(() => {
            setRequestedPassengers({
              adults: 1,
              children: 0,
              infants: 0,
              hasUrlOverride: false,
            })
            setVisibleLimit(PAGE_BATCH_SIZE)
          }),
      })
    }
    return chips
  }, [
    baggageOnly,
    categoryFilter,
    familyFriendlyOnly,
    mealOnly,
    normalizedLockedDest,
    normalizedLockedOrigin,
    requestedPassengers.hasUrlOverride,
    requestedSeatCount,
    searchQuery,
    selectedAirlines,
    selectedDate,
    selectedDestinations,
    selectedOrigins,
    tripTypeFilter,
  ])

  const visibleCards = useMemo(
    () => filteredTickets.slice(0, deferredVisibleLimit),
    [filteredTickets, deferredVisibleLimit]
  )
  const remainingCount = Math.max(
    0,
    filteredTickets.length - visibleCards.length
  )

  const waUrl = useTrackedWaMeUrl(
    agencyWhatsapp,
    requestedPassengers.hasUrlOverride
      ? `Assalam-o-Alaikum Al Ramlah Travels, please share confirmed group air ticket fares for ${requestedPassengers.adults} Adults${requestedPassengers.children > 0 ? `, ${requestedPassengers.children} Children` : ""}${requestedPassengers.infants > 0 ? `, ${requestedPassengers.infants} Infants` : ""}.`
      : "Assalam-o-Alaikum Al Ramlah Travels, please share today's confirmed group air ticket inventory and PKR seat fares."
  )

  const renderSidebarFilters = (idPrefix: string) => (
    <div className="flex flex-col gap-5">
      {/* Sector Category */}
      <div className="flex flex-col gap-2">
        <span
          id={`${idPrefix}-sector-category-heading`}
          className="text-xs font-bold text-foreground"
        >
          Sector Category
        </span>
        <ToggleGroup
          multiple={false}
          orientation="vertical"
          spacing={1}
          value={[categoryFilter]}
          onValueChange={(vals) => {
            const next = vals[0] as CategoryFilterKey | undefined
            if (next) {
              React.startTransition(() => {
                setCategoryFilter(next)
                setVisibleLimit(PAGE_BATCH_SIZE)
              })
            }
          }}
          aria-labelledby={`${idPrefix}-sector-category-heading`}
          className="w-full"
        >
          {CATEGORY_FILTERS.map((cat) => (
            <ToggleGroupItem
              key={cat.key}
              value={cat.key}
              className="flex min-h-9 w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:font-semibold data-pressed:text-primary-foreground motion-reduce:transition-none"
            >
              <span>{cat.label}</span>
              <span className="text-xs font-bold tabular-nums opacity-85">
                {categoryCounts[cat.key]}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {/* Trip Type */}
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <span
          id={`${idPrefix}-trip-type-heading`}
          className="text-xs font-bold text-foreground"
        >
          Trip Type
        </span>
        <ToggleGroup
          multiple={false}
          spacing={1}
          value={[tripTypeFilter]}
          onValueChange={(vals) => {
            const next = vals[0] as TripTypeFilterKey | undefined
            if (next) {
              React.startTransition(() => {
                setTripTypeFilter(next)
                setVisibleLimit(PAGE_BATCH_SIZE)
              })
            }
          }}
          aria-labelledby={`${idPrefix}-trip-type-heading`}
          className="inline-grid w-full auto-cols-fr grid-flow-col rounded-xl bg-secondary/70 p-1"
        >
          <ToggleGroupItem
            value="all"
            className="min-h-8 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:font-semibold data-pressed:text-primary-foreground motion-reduce:transition-none"
          >
            All Trips
          </ToggleGroupItem>
          <ToggleGroupItem
            value="return"
            className="min-h-8 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:font-semibold data-pressed:text-primary-foreground motion-reduce:transition-none"
          >
            Return
          </ToggleGroupItem>
          <ToggleGroupItem
            value="oneway"
            className="min-h-8 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:font-semibold data-pressed:text-primary-foreground motion-reduce:transition-none"
          >
            One-Way
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {/* Departing From (mobile sheet only — desktop uses the top Origin dropdown) */}
      {idPrefix === "mobile" &&
      !normalizedLockedOrigin &&
      originFacets.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <span className="text-xs font-bold text-foreground">
            Departing From
          </span>
          <div className="flex flex-col gap-2">
            {originFacets.map(([code, count]) => {
              const entry = resolveAirportDirectoryEntry(code)
              const checkboxId = `${idPrefix}-origin-${code}`
              const checked = selectedOrigins.includes(code)
              return (
                <label
                  key={code}
                  htmlFor={checkboxId}
                  className="flex cursor-pointer items-center justify-between gap-2 text-xs text-foreground"
                >
                  <span className="flex items-center gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onCheckedChange={() => {
                        React.startTransition(() => {
                          setSelectedOrigins((prev) => toggleCode(prev, code))
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }}
                    />
                    <span className="font-medium">
                      {entry ? `${entry.cityName} (${code})` : code}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {count}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ) : null}

      {/* Destination (mobile sheet only — desktop uses the top Destination dropdown) */}
      {idPrefix === "mobile" &&
      !normalizedLockedDest &&
      destinationFacets.length > 0 ? (
        <details
          open={selectedDestinations.length > 0}
          className="group border-t border-border pt-4"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <span>Destination</span>
              {selectedDestinations.length > 0 ? (
                <span className="rounded-full bg-primary px-1.5 py-0.5 font-mono text-xs leading-none font-bold text-primary-foreground tabular-nums">
                  {selectedDestinations.length}
                </span>
              ) : null}
            </span>
            <ChevronDown
              className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-2.5 flex flex-col gap-2">
            {destinationFacets.map(([code, count]) => {
              const entry = resolveAirportDirectoryEntry(code)
              const checkboxId = `${idPrefix}-dest-${code}`
              const checked = selectedDestinations.includes(code)
              return (
                <label
                  key={code}
                  htmlFor={checkboxId}
                  className="flex cursor-pointer items-center justify-between gap-2 text-xs text-foreground"
                >
                  <span className="flex items-center gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onCheckedChange={() => {
                        React.startTransition(() => {
                          setSelectedDestinations((prev) =>
                            toggleCode(prev, code)
                          )
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }}
                    />
                    <span className="font-medium">
                      {entry ? `${entry.cityName} (${code})` : code}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {count}
                  </span>
                </label>
              )
            })}
          </div>
        </details>
      ) : null}

      {/* Fare Includes */}
      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <span className="text-xs font-bold text-foreground">Fare Includes</span>
        <div className="flex flex-col gap-2">
          <label
            htmlFor={`${idPrefix}-baggage-only`}
            className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
          >
            <Checkbox
              id={`${idPrefix}-baggage-only`}
              checked={baggageOnly}
              onCheckedChange={(checked) => {
                React.startTransition(() => {
                  setBaggageOnly(checked === true)
                  setVisibleLimit(PAGE_BATCH_SIZE)
                })
              }}
            />
            <span className="font-medium">Checked Baggage</span>
          </label>
          <label
            htmlFor={`${idPrefix}-meal-only`}
            className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
          >
            <Checkbox
              id={`${idPrefix}-meal-only`}
              checked={mealOnly}
              onCheckedChange={(checked) => {
                React.startTransition(() => {
                  setMealOnly(checked === true)
                  setVisibleLimit(PAGE_BATCH_SIZE)
                })
              }}
            />
            <span className="font-medium">Meal Included</span>
          </label>
          <label
            htmlFor={`${idPrefix}-family-only`}
            className="flex cursor-pointer items-center gap-2 text-xs text-foreground"
          >
            <Checkbox
              id={`${idPrefix}-family-only`}
              checked={familyFriendlyOnly}
              onCheckedChange={(checked) => {
                React.startTransition(() => {
                  setFamilyFriendlyOnly(checked === true)
                  setVisibleLimit(PAGE_BATCH_SIZE)
                })
              }}
            />
            <span className="font-medium">
              Family-Friendly (Children &amp; Infants)
            </span>
          </label>
        </div>
      </div>

      {/* Airlines (collapsible when > 5 carriers so sticky sidebar stays compact) */}
      {airlineFacets.length > 0 ? (
        <details
          open={airlineFacets.length <= 6 || selectedAirlines.length > 0}
          className="group border-t border-border pt-4"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5">
              <span>Airlines</span>
              {selectedAirlines.length > 0 ? (
                <span className="rounded-full bg-primary px-1.5 py-0.5 font-mono text-xs leading-none font-bold text-primary-foreground tabular-nums">
                  {selectedAirlines.length}
                </span>
              ) : null}
            </span>
            <ChevronDown
              className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </summary>
          <div className="mt-2.5 flex flex-col gap-2">
            {airlineFacets.map(([carrier, info]) => {
              const checkboxId = `${idPrefix}-air-${carrier.replace(/\s+/g, "-")}`
              const checked = selectedAirlines.includes(carrier)
              return (
                <label
                  key={carrier}
                  htmlFor={checkboxId}
                  className="flex cursor-pointer items-center justify-between gap-2 text-xs text-foreground"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onCheckedChange={() => {
                        React.startTransition(() => {
                          setSelectedAirlines((prev) =>
                            toggleCode(prev, carrier)
                          )
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }}
                    />
                    <AirlineLogo
                      iataCode={info.iataCode}
                      airlineName={info.label}
                      logoUrl={info.logoUrl}
                      size="xs"
                    />
                    <span className="truncate font-medium">{info.label}</span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-primary tabular-nums">
                    {info.lowestPkr < Number.MAX_SAFE_INTEGER
                      ? formatPkr(info.lowestPkr)
                      : String(info.count)}
                  </span>
                </label>
              )
            })}
          </div>
        </details>
      ) : null}
    </div>
  )

  return (
    <section
      aria-label="Confirmed group flight schedule and PKR fares"
      className="flex flex-col gap-4 pb-16 lg:pb-0"
    >
      <Suspense fallback={null}>
        <GroupTicketsUrlHydrator onHydrate={handleHydrateFromUrl} />
      </Suspense>

      {/* Direct Route & Date Ribbon Card (2 clean non-duplicated rows) */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {/* Row 1: Direct Origin / Destination (or Quick Route Switcher) + Airline Search */}
        <div
          className={cn(
            "bg-secondary/30 px-3.5 py-2.5 sm:px-4",
            dateStripItems.length > 0 && "border-b border-border/80"
          )}
        >
          {!isCorridorLocked ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-1 sm:items-center sm:gap-2">
                {!normalizedLockedOrigin ? (
                  <Select
                    items={originSelectItems}
                    value={selectedOrigins[0] ?? "ALL"}
                    onValueChange={(v) => {
                      if (v !== null) {
                        React.startTransition(() => {
                          setSelectedOrigins(v === "ALL" ? [] : [v])
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="Origin airport"
                      className="h-10 w-full rounded-xl bg-background px-3 text-xs font-semibold text-foreground data-[size=default]:h-10 sm:max-w-[230px]"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {originSelectItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : null}

                {!normalizedLockedOrigin && !normalizedLockedDest ? (
                  <ArrowRight
                    className="hidden size-4 shrink-0 self-center text-gold-text sm:block"
                    aria-hidden="true"
                  />
                ) : null}

                {!normalizedLockedDest ? (
                  <Select
                    items={destSelectItems}
                    value={selectedDestinations[0] ?? "ALL"}
                    onValueChange={(v) => {
                      if (v !== null) {
                        React.startTransition(() => {
                          setSelectedDestinations(v === "ALL" ? [] : [v])
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="Destination airport"
                      className="h-10 w-full rounded-xl bg-background px-3 text-xs font-semibold text-foreground data-[size=default]:h-10 sm:max-w-[230px]"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {destSelectItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : null}
              </div>

              <InputGroup className="h-10 w-full rounded-xl bg-background sm:w-64">
                <InputGroupAddon align="inline-start">
                  <Search aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  aria-label="Search airline, flight code, or airport"
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value
                    setSearchQuery(val)
                    React.startTransition(() => {
                      setVisibleLimit(PAGE_BATCH_SIZE)
                    })
                  }}
                  placeholder="Search airline or flight code…"
                  className="text-xs"
                />
                {searchQuery ? (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      aria-label="Clear flight search"
                      onClick={() => {
                        setSearchQuery("")
                        React.startTransition(() => {
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }}
                    >
                      <X aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {quickCorridors && quickCorridors.length > 0 ? (
                <nav
                  aria-label="Switch flight route"
                  className="flex min-w-0 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden"
                >
                  <span className="shrink-0 text-xs font-medium text-muted-foreground">
                    Switch route:
                  </span>
                  {quickCorridors.slice(0, 4).map((corridor) => (
                    <Link
                      key={corridor.routeSlug}
                      href={`/group-tickets/${corridor.routeSlug}`}
                      className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-3 py-1 font-mono text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                    >
                      <span>{corridor.originCode}</span>
                      <ArrowRight
                        className="size-3 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>{corridor.destCode}</span>
                    </Link>
                  ))}
                  <Link
                    href="/group-tickets"
                    className="inline-flex min-h-8 shrink-0 items-center rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                  >
                    All Routes
                  </Link>
                </nav>
              ) : (
                <Link
                  href="/group-tickets"
                  className="inline-flex min-h-8 w-fit items-center rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  Browse all flight routes
                </Link>
              )}

              <InputGroup className="h-10 w-full rounded-xl bg-background sm:w-64">
                <InputGroupAddon align="inline-start">
                  <Search aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  aria-label="Search airline, flight code, or airport"
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value
                    setSearchQuery(val)
                    React.startTransition(() => {
                      setVisibleLimit(PAGE_BATCH_SIZE)
                    })
                  }}
                  placeholder="Search airline or flight code…"
                  className="text-xs"
                />
                {searchQuery ? (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      aria-label="Clear flight search"
                      onClick={() => {
                        setSearchQuery("")
                        React.startTransition(() => {
                          setVisibleLimit(PAGE_BATCH_SIZE)
                        })
                      }}
                    >
                      <X aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
            </div>
          )}
        </div>

        {/* Row 2: Month Pills + Single Pick Date 2-Month Calendar + Date Fare Cards Strip */}
        {dateStripItems.length > 0 ? (
          <div className="flex flex-col gap-2.5 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="relative min-w-0 flex-1">
                <div
                  role="group"
                  aria-label="Jump to departure month"
                  className="flex min-w-0 flex-1 [scrollbar-width:none] items-center gap-1.5 overflow-x-auto pr-7 [&::-webkit-scrollbar]:hidden"
                >
                  <button
                    type="button"
                    aria-pressed={effectiveRibbonMonth === null}
                    onClick={() => {
                      setActiveRibbonMonth(null)
                      dateStripRef.current?.scrollTo({
                        left: 0,
                        behavior: "smooth",
                      })
                    }}
                    className={cn(
                      "inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none",
                      effectiveRibbonMonth === null
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/70 text-foreground hover:bg-secondary"
                    )}
                  >
                    <span>All Months</span>
                    <span className="text-xs tabular-nums opacity-80">
                      ({dateStripItems.length})
                    </span>
                  </button>

                  {ribbonMonths.map((month) => {
                    const isMonthActive = effectiveRibbonMonth === month.key
                    return (
                      <button
                        key={month.key}
                        type="button"
                        aria-pressed={isMonthActive}
                        onClick={() => {
                          setActiveRibbonMonth(month.key)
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
                  className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-card via-card/85 to-transparent"
                />
              </div>

              <div className="flex shrink-0 items-center justify-end gap-1.5 border-l border-border/75 pl-2 sm:pl-2.5">
                <Popover
                  open={ribbonDatePopoverOpen}
                  onOpenChange={(nextOpen) => {
                    if (nextOpen) {
                      const targetIso =
                        selectedDate ||
                        visibleDateStripItems[0]?.isoDate ||
                        nextAvailableIso ||
                        todayPkt
                      const parsed = parseIsoCalendarDate(targetIso)
                      if (parsed) {
                        setRibbonCalendarMonth(parsed)
                      }
                    }
                    setRibbonDatePopoverOpen(nextOpen)
                  }}
                >
                  <PopoverTrigger
                    render={
                      <Button
                        id="explorer-quick-date"
                        type="button"
                        variant={selectedDate ? "default" : "outline"}
                        size="sm"
                        aria-label={
                          selectedDate
                            ? `Selected departure date ${selectedRibbonItem ? selectedRibbonItem.dayMonthLabel : formatFlightDate(selectedDate)}`
                            : "Pick Date — choose departure date from calendar"
                        }
                        className={cn(
                          "min-h-8 rounded-full px-3 text-xs font-semibold whitespace-nowrap",
                          selectedDate
                            ? "bg-primary text-primary-foreground hover:bg-primary/90"
                            : "border-border bg-background text-foreground hover:bg-secondary"
                        )}
                      />
                    }
                  >
                    <CalendarDays
                      data-icon="inline-start"
                      className={selectedDate ? undefined : "text-gold-text"}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">
                      {selectedRibbonItem
                        ? selectedRibbonItem.dayMonthLabel
                        : selectedDate
                          ? formatFlightDate(selectedDate)
                          : "Pick Date"}
                    </span>
                  </PopoverTrigger>
                  <PopoverContent
                    side="bottom"
                    align="end"
                    className="w-auto rounded-2xl bg-popover p-0 shadow-2xl"
                  >
                    {/* satisfies AC-8: single unified fares calendar with disabled past/empty dates and Jump to next available */}
                    <Calendar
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
                          clearRibbonDate(() => setRibbonDatePopoverOpen(false))
                          return
                        }
                        selectRibbonDate(toIsoCalendarDate(day), () =>
                          setRibbonDatePopoverOpen(false)
                        )
                      }}
                      footer={
                        nextAvailableIso || selectedDate ? (
                          <CalendarFooterBar
                            nextAvailableIso={nextAvailableIso}
                            onJumpToNextAvailable={(iso) =>
                              selectRibbonDate(iso, () =>
                                setRibbonDatePopoverOpen(false)
                              )
                            }
                            clearable
                            hasValue={Boolean(selectedDate)}
                            clearLabel="Clear date filter"
                            onClear={() =>
                              clearRibbonDate(() =>
                                setRibbonDatePopoverOpen(false)
                              )
                            }
                            className="border-t-0 p-0"
                          />
                        ) : undefined
                      }
                    />
                  </PopoverContent>
                </Popover>

                {selectedDate ? (
                  <button
                    type="button"
                    aria-label="Clear selected date"
                    onClick={() => {
                      React.startTransition(() => {
                        setSelectedDate("")
                        setVisibleLimit(PAGE_BATCH_SIZE)
                      })
                    }}
                    className="flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80 motion-reduce:transition-none"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Scrollbar-Free Fare Cards Track */}
            <div className="flex items-center gap-1.5">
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

              <div
                ref={dateStripRef}
                onScroll={updateStripScrollState}
                className="min-w-0 flex-1 snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto scroll-smooth py-0.5 [&::-webkit-scrollbar]:hidden"
              >
                <ToggleGroup
                  multiple={false}
                  spacing={2}
                  value={[selectedDate || "__ALL__"]}
                  onValueChange={(vals) => {
                    const next = vals[0]
                    React.startTransition(() => {
                      if (vals.length === 0 || next === "__ALL__") {
                        setSelectedDate("")
                      } else if (next) {
                        setSelectedDate(next)
                      }
                      setVisibleLimit(PAGE_BATCH_SIZE)
                    })
                  }}
                  aria-label="Filter departure dates"
                  className="flex w-max items-stretch gap-2"
                >
                  <ToggleGroupItem
                    value="__ALL__"
                    className={cn(
                      "flex h-auto min-w-[116px] shrink-0 snap-start flex-col items-stretch justify-between gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none",
                      selectedDate === ""
                        ? "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:text-primary-foreground"
                        : "border-border/80 bg-background text-foreground hover:border-primary/40 hover:bg-secondary/50 hover:text-foreground"
                    )}
                  >
                    <span className="text-xs font-bold whitespace-nowrap">
                      All dates
                    </span>
                    <span
                      className={cn(
                        "font-mono text-xs font-bold whitespace-nowrap tabular-nums sm:text-sm",
                        selectedDate === ""
                          ? "text-primary-foreground"
                          : "text-primary"
                      )}
                    >
                      {minRibbonPkr !== null
                        ? formatPkr(minRibbonPkr)
                        : `${dateStripTotalFlights} ${dateStripTotalFlights === 1 ? "flight" : "flights"}`}
                    </span>
                    <span
                      className={cn(
                        "text-xs whitespace-nowrap tabular-nums",
                        selectedDate === ""
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground"
                      )}
                    >
                      {dateStripItems.length}{" "}
                      {dateStripItems.length === 1 ? "date" : "dates"}
                    </span>
                  </ToggleGroupItem>

                  {visibleDateStripItems.map((item) => {
                    const isSelected = selectedDate === item.isoDate
                    const isBestFare =
                      cheapestRibbonMaxPkr !== null &&
                      item.lowestPkr !== null &&
                      item.lowestPkr > 0 &&
                      item.lowestPkr <= cheapestRibbonMaxPkr

                    return (
                      <ToggleGroupItem
                        key={item.isoDate}
                        value={item.isoDate}
                        data-date-card={item.isoDate}
                        className={cn(
                          "flex h-auto min-w-[132px] shrink-0 snap-start flex-col items-stretch justify-between gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:text-primary-foreground"
                            : "border-border/80 bg-background text-foreground hover:border-primary/40 hover:bg-secondary/50 hover:text-foreground"
                        )}
                      >
                        <span className="text-xs font-semibold whitespace-nowrap">
                          {item.weekdayShort
                            ? `${item.weekdayShort}, ${item.dayMonthLabel}`
                            : item.dayMonthLabel}
                        </span>

                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={cn(
                              "font-mono text-xs font-bold whitespace-nowrap tabular-nums sm:text-sm",
                              isSelected
                                ? "text-primary-foreground"
                                : isBestFare
                                  ? "text-status-success"
                                  : "text-foreground"
                            )}
                          >
                            {item.lowestPkr !== null
                              ? formatPkr(item.lowestPkr)
                              : "Check fares"}
                          </span>
                          {isBestFare ? (
                            <span
                              className={cn(
                                "rounded px-1 py-0.5 text-xs leading-none font-semibold whitespace-nowrap",
                                isSelected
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
                            isSelected
                              ? "text-primary-foreground/80"
                              : "text-muted-foreground"
                          )}
                        >
                          {item.count} {item.count === 1 ? "flight" : "flights"}
                        </span>
                      </ToggleGroupItem>
                    )
                  })}
                </ToggleGroup>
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
          </div>
        ) : null}
      </div>

      {/* Main Split Workspace: Sticky Left Faceted Sidebar + Right Schedule Feed */}
      <div className="flex flex-col items-start gap-5 lg:flex-row">
        {/* Desktop Sticky Faceted Sidebar */}
        <aside
          aria-label="Filter confirmed flights"
          data-lenis-prevent
          className="hidden w-[272px] shrink-0 rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
        >
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-border pb-3">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
              <SlidersHorizontal
                className="size-4 text-gold-text"
                aria-hidden="true"
              />
              <span>Filter Flights</span>
            </span>
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={resetFilters}
                className="h-auto px-1 py-0 text-xs font-semibold text-primary"
              >
                Reset all
              </Button>
            ) : null}
          </div>
          {renderSidebarFilters("desktop")}
        </aside>

        {/* Mobile & Tablet Rounded Bottom Filter Sheet */}
        <Sheet open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="flex max-h-[85dvh] flex-col gap-0 rounded-t-3xl border-t border-border bg-card p-0 lg:hidden"
          >
            <div
              aria-hidden="true"
              className="mx-auto mt-3 h-1.5 w-12 shrink-0 rounded-full bg-border"
            />
            <SheetHeader className="flex flex-row items-center justify-between gap-3 border-b border-border px-5 py-4 text-left">
              <div className="min-w-0">
                <SheetTitle className="text-base font-bold tracking-[-0.02em] text-foreground">
                  Filter Flights
                </SheetTitle>
                <SheetDescription className="sr-only">
                  Filter group air tickets by sector, airport, baggage, meal, or
                  airline.
                </SheetDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="link"
                    size="xs"
                    onClick={resetFilters}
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
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {mobileFiltersOpen ? renderSidebarFilters("mobile") : null}
            </div>
            <div className="border-t border-border bg-card px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
              <Button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="min-h-11 w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground hover:bg-primary-hover"
              >
                Show {filteredTickets.length}{" "}
                {filteredTickets.length === 1 ? "Flight" : "Flights"}
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* Right Feed: Count, Active Chips, 3-Tab Sort Bar & Schedule Cards */}
        <div className="flex w-full min-w-0 flex-1 flex-col gap-3.5">
          {/* Live Route-Scoped Results Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <span
              aria-live="polite"
              className="text-sm font-bold text-foreground tabular-nums"
            >
              {activeFiltersCount > 0
                ? `${filteredTickets.length} of ${tickets.length} ${tickets.length === 1 ? "flight" : "flights"}`
                : `${tickets.length} confirmed ${tickets.length === 1 ? "flight" : "flights"}`}
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-primary underline-offset-4 transition-colors hover:bg-secondary/60 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                <span>Reset all</span>
              </button>
            ) : null}
          </div>

          {/* Dismissible Active Filter Chips */}
          {activeFilterChips.length > 0 ? (
            <div
              aria-label="Active filters"
              className="flex flex-wrap items-center gap-1.5"
            >
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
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
            </div>
          ) : null}

          {/* 3-Tab Quick Sort Bar */}
          <ToggleGroup
            multiple={false}
            spacing={2}
            value={[sortBy]}
            onValueChange={(vals) => {
              const next = vals[0] as SortKey | undefined
              if (!next || next === sortBy) {
                cardsContainerRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "nearest",
                })
                return
              }
              React.startTransition(() => {
                setSortBy(next)
                setVisibleLimit(PAGE_BATCH_SIZE)
              })
            }}
            aria-label="Sort confirmed group air tickets"
            className="grid w-full grid-cols-3 gap-1 rounded-2xl border border-border bg-card p-1 sm:gap-1.5 sm:p-1.5"
          >
            {(
              [
                {
                  key: "lowest_fare",
                  label: "Lowest Fare",
                  summary:
                    lowestFilteredAdultPkr !== null
                      ? formatPkr(lowestFilteredAdultPkr)
                      : "On Request",
                },
                {
                  key: "earliest",
                  label: "Earliest",
                  summary: earliestDateSummary
                    ? formatFlightDate(earliestDateSummary)
                    : "Any Date",
                },
                {
                  key: "most_seats",
                  label: "Most Seats",
                  summary:
                    mostSeatsCount > 0 ? `${mostSeatsCount} seats` : "Check",
                },
              ] as const
            ).map((option) => {
              const isSelected = sortBy === option.key
              return (
                <ToggleGroupItem
                  key={option.key}
                  value={option.key}
                  className={cn(
                    "flex h-auto min-h-11 min-w-0 flex-col items-start justify-center gap-0.5 rounded-xl border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:px-3.5",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground data-pressed:bg-primary data-pressed:text-primary-foreground"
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
                        ? "text-primary-foreground/85"
                        : "text-muted-foreground"
                    )}
                  >
                    {option.summary}
                  </span>
                </ToggleGroupItem>
              )
            })}
          </ToggleGroup>

          <div ref={cardsContainerRef} className="flex flex-col gap-3.5">
            {visibleCards.length > 0 ? (
              <>
                {visibleCards.map((ticket) => {
                  const carrierName =
                    ticket.airline?.name ?? ticket.airlineNameSnapshot
                  const shortCarrier = formatAirlineShortName(
                    carrierName,
                    ticket.airline?.iataCode
                  )
                  const isSoldOut =
                    ticket.seatsRemaining <= 0 || ticket.status === "sold_out"
                  const isFillingFast =
                    !isSoldOut &&
                    (ticket.status === "filling_fast" ||
                      ticket.seatsRemaining <= 5)
                  const adultRateText =
                    ticket.adultPricePkr > 0
                      ? formatPkr(ticket.adultPricePkr)
                      : "On Request"
                  const primaryAdultsOnly =
                    ticket.allowsChildren === false ||
                    ticket.allowsInfants === false
                  const hasFamilyBackup = Boolean(
                    ticket.hasChildFriendlyBackup ||
                    (ticket.backupOffers ?? []).some(
                      (b) =>
                        b.allowsChildren !== false && b.allowsInfants !== false
                    )
                  )
                  const childRate =
                    ticket.allowsChildren === false
                      ? 0
                      : ticket.childPricePkr > 0
                        ? ticket.childPricePkr
                        : ticket.adultPricePkr
                  const childRateText =
                    ticket.allowsChildren === false
                      ? hasFamilyBackup
                        ? "Available on Family Block"
                        : "Not Eligible (Adults Only)"
                      : childRate > 0
                        ? formatPkr(childRate)
                        : "On Request"
                  const infantRateText =
                    ticket.allowsInfants === false
                      ? hasFamilyBackup
                        ? "Available on Family Block"
                        : "Not Eligible (Adults Only)"
                      : ticket.infantPricePkr > 0
                        ? formatPkr(ticket.infantPricePkr)
                        : "On Request"
                  const stopInfo = formatFlightStopSummary({
                    isDirect: ticket.isDirect,
                    stopsCount: ticket.stopsCount,
                    viaAirportCode: ticket.viaAirportCode,
                    segments: ticket.segments,
                  })
                  const canBook = !isSoldOut && ticket.adultPricePkr > 0
                  const isCheapest =
                    lowestFilteredAdultPkr !== null &&
                    ticket.adultPricePkr === lowestFilteredAdultPkr
                  const isExpanded = Boolean(expandedTicketIds[ticket.id])
                  // satisfies AC-5
                  const corridorSlug = buildValidCorridorRouteSlug(
                    ticket.originCode,
                    ticket.destinationCode
                  )
                  const outboundTimeLabel = formatFlightTime(
                    ticket.outboundTime
                  )
                  const returnTimeLabel = formatFlightTime(ticket.returnTime)
                  const estimatedGroupTotalPkr =
                    requestedPassengers.hasUrlOverride &&
                    ticket.adultPricePkr > 0
                      ? ticket.adultPricePkr * requestedPassengers.adults +
                        childRate * requestedPassengers.children +
                        (ticket.infantPricePkr > 0
                          ? ticket.infantPricePkr
                          : 0) *
                          requestedPassengers.infants
                      : 0

                  return (
                    <article
                      key={ticket.id}
                      className="overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/40 motion-reduce:transition-none"
                    >
                      <div className="grid grid-cols-1 items-center gap-4 p-4 sm:p-5 md:grid-cols-12">
                        {/* Col 1: Carrier, Flight Number & Sector Badges */}
                        <div className="flex min-w-0 flex-col gap-1.5 md:col-span-3">
                          <div className="flex items-center gap-2.5">
                            <AirlineLogo
                              iataCode={ticket.airline?.iataCode}
                              airlineName={shortCarrier}
                              logoUrl={ticket.airline?.logoUrl}
                              size="sm"
                            />
                            <div className="flex min-w-0 flex-col">
                              <span className="truncate text-sm font-bold text-foreground">
                                {shortCarrier}
                              </span>
                              <span className="truncate font-mono text-xs font-semibold text-primary tabular-nums">
                                {ticket.outboundFlightNumber}
                                {ticket.isRoundTrip && ticket.returnFlightNumber
                                  ? ` / ${ticket.returnFlightNumber}`
                                  : ""}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <Badge variant="secondary">
                              {CATEGORY_BADGE_LABELS[ticket.category]}
                            </Badge>
                            {isCheapest ? (
                              <Badge className="bg-status-success-bg text-status-success">
                                Lowest Fare
                              </Badge>
                            ) : null}
                            {primaryAdultsOnly ? (
                              <Badge
                                variant="outline"
                                className="border-status-warning-border bg-status-warning-bg text-status-warning"
                              >
                                Adults Only (12+)
                              </Badge>
                            ) : null}
                          </div>
                          {primaryAdultsOnly && hasFamilyBackup ? (
                            <span className="text-xs font-medium text-gold-text">
                              Family-eligible block available in checkout
                            </span>
                          ) : null}
                        </div>

                        {/* Col 2: Visual Route Timeline, Seats & Inclusions */}
                        <div className="flex min-w-0 flex-col gap-2.5 md:col-span-6 md:border-x md:border-border md:px-5">
                          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-3">
                            <div className="flex min-w-[76px] flex-col">
                              <span className="font-mono text-base font-bold text-primary tabular-nums sm:text-lg">
                                {ticket.originCode}
                              </span>
                              <span className="text-xs font-medium text-foreground tabular-nums">
                                {formatFlightDate(ticket.outboundDate)}
                              </span>
                              {outboundTimeLabel ? (
                                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                  {outboundTimeLabel}
                                </span>
                              ) : null}
                            </div>

                            <div className="flex min-w-0 flex-col items-center gap-1 px-1 text-center">
                              <span className="text-xs font-medium text-muted-foreground">
                                {ticket.isRoundTrip ? "Return" : "One-Way"}
                              </span>
                              <div className="flex w-full items-center gap-1.5">
                                <span className="h-px flex-1 bg-border" />
                                {ticket.isRoundTrip ? (
                                  <ArrowLeftRight
                                    className="size-3.5 shrink-0 text-gold-text"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Plane
                                    className="size-3.5 shrink-0 text-gold-text"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="h-px flex-1 bg-border" />
                              </div>
                              {!stopInfo.isDirect ? (
                                <span className="rounded-md border border-gold-border/60 bg-accent/55 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                                  {stopInfo.badgeLabel}
                                </span>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  Non-stop
                                </span>
                              )}
                            </div>

                            <div className="flex min-w-[76px] flex-col items-end text-right">
                              <span className="font-mono text-base font-bold text-primary tabular-nums sm:text-lg">
                                {ticket.destinationCode}
                              </span>
                              {ticket.isRoundTrip ? (
                                <>
                                  <span className="text-xs font-medium text-foreground tabular-nums">
                                    {formatFlightDate(ticket.returnDate)}
                                  </span>
                                  {returnTimeLabel ? (
                                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                      {returnTimeLabel}
                                    </span>
                                  ) : null}
                                </>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  Single sector
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {isSoldOut ? (
                              <span className="rounded-full bg-status-danger-bg px-2.5 py-0.5 font-bold text-status-danger">
                                Sold Out
                              </span>
                            ) : isFillingFast ? (
                              <span className="rounded-full bg-status-warning-bg px-2.5 py-0.5 font-bold text-status-warning tabular-nums">
                                {ticket.seatsRemaining}{" "}
                                {ticket.seatsRemaining === 1 ? "Seat" : "Seats"}{" "}
                                Left
                              </span>
                            ) : (
                              <span className="rounded-full bg-status-success-bg px-2.5 py-0.5 font-bold text-status-success tabular-nums">
                                {ticket.seatsRemaining}{" "}
                                {ticket.seatsRemaining === 1 ? "Seat" : "Seats"}{" "}
                                Open
                              </span>
                            )}

                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-secondary/75 px-2.5 py-1 font-medium text-foreground">
                              <Luggage
                                className="size-3.5 text-gold-text"
                                aria-hidden="true"
                              />
                              <span>
                                {formatTicketBaggageLabel(
                                  ticket.baggageAllowance
                                )}
                              </span>
                            </span>

                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-secondary/75 px-2.5 py-1 font-medium text-foreground">
                              <Utensils
                                className="size-3.5 text-gold-text"
                                aria-hidden="true"
                              />
                              <span>
                                {formatTriStateMealLabel(ticket.mealIncluded)}
                              </span>
                            </span>
                          </div>
                        </div>

                        {/* Col 3: Adult PKR Fare & Primary CTA */}
                        <div className="flex flex-row items-center justify-between gap-3 border-t border-border pt-3 md:col-span-3 md:flex-col md:items-end md:border-t-0 md:pt-0">
                          <div className="flex flex-col md:items-end">
                            <span className="font-mono text-lg font-bold text-primary tabular-nums sm:text-xl">
                              {adultRateText}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              per adult
                            </span>
                            {estimatedGroupTotalPkr > 0 ? (
                              <span className="text-xs font-semibold text-gold-text tabular-nums">
                                Est. {formatPkr(estimatedGroupTotalPkr)} total
                              </span>
                            ) : null}
                          </div>

                          <Button
                            type="button"
                            disabled={!canBook}
                            onClick={() => {
                              setSelectedTicket(ticket)
                              setModalOpen(true)
                            }}
                            className="min-h-10 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                          >
                            <Ticket
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            <span>{isSoldOut ? "Sold Out" : "Book Seats"}</span>
                          </Button>
                        </div>
                      </div>

                      {/* Expandable Bottom Details via Collapsible */}
                      <Collapsible
                        open={isExpanded}
                        onOpenChange={(nextOpen) =>
                          setExpandedTicketIds((prev) => ({
                            ...prev,
                            [ticket.id]: nextOpen,
                          }))
                        }
                        className="border-t border-border bg-secondary/45 px-4 py-2.5 sm:px-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <CollapsibleTrigger
                            render={
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-8 px-1 text-xs font-semibold text-primary hover:bg-transparent hover:underline"
                              />
                            }
                          >
                            <span>Flight details</span>
                            {isExpanded ? (
                              <ChevronUp
                                data-icon="inline-end"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronDown
                                data-icon="inline-end"
                                aria-hidden="true"
                              />
                            )}
                          </CollapsibleTrigger>

                          {isCorridorLocked &&
                          normalizedLockedOrigin ===
                            ticket.originCode.trim().toUpperCase() &&
                          normalizedLockedDest ===
                            ticket.destinationCode.trim().toUpperCase() ? (
                            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                              {ticket.ticketCode}
                            </span>
                          ) : corridorSlug ? (
                            <Link
                              href={`/group-tickets/${corridorSlug}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-gold-text hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-80"
                            >
                              <span>
                                All {ticket.originCode} to{" "}
                                {ticket.destinationCode} flights
                              </span>
                              <ArrowRight
                                className="size-3"
                                aria-hidden="true"
                              />
                            </Link>
                          ) : (
                            <span className="text-xs font-medium text-muted-foreground">
                              {ticket.originCode} to {ticket.destinationCode}{" "}
                              flights
                            </span>
                          )}
                        </div>

                        <CollapsibleContent
                          keepMounted
                          className="mt-3 grid grid-cols-1 gap-2.5 border-t border-border pt-3 text-xs data-[closed]:hidden sm:grid-cols-3"
                        >
                          <div className="px-1 py-1">
                            <span className="block text-muted-foreground">
                              Child Fare (2 to 11 yrs)
                            </span>
                            <span className="font-bold text-foreground tabular-nums">
                              {childRateText}
                            </span>
                          </div>
                          <div className="px-1 py-1">
                            <span className="block text-muted-foreground">
                              Infant Fare (&lt;2 yrs, 0 seat)
                            </span>
                            <span className="font-bold text-foreground tabular-nums">
                              {infantRateText}
                            </span>
                          </div>
                          <div className="px-1 py-1">
                            <span className="block text-muted-foreground">
                              Reference &amp; Sector
                            </span>
                            <span className="font-semibold text-primary">
                              <span className="font-mono tabular-nums">
                                {ticket.ticketCode}
                              </span>{" "}
                              ({ticket.sector})
                            </span>
                          </div>
                          {!stopInfo.isDirect &&
                          (stopInfo.outboundLegs.length > 0 ||
                            stopInfo.viaCode) ? (
                            <div className="rounded-lg bg-background/80 px-2.5 py-2 sm:col-span-3">
                              <span className="block text-xs font-semibold text-primary">
                                Connecting Flight Routing ({stopInfo.badgeLabel})
                              </span>
                              {stopInfo.outboundLegs.length > 0 ? (
                                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                                  {stopInfo.outboundLegs.map((leg, legIdx) => (
                                    <span
                                      key={`${ticket.id}-out-${legIdx}`}
                                    >
                                      Leg {legIdx + 1}:{" "}
                                      <span className="font-mono font-semibold text-foreground">
                                        {leg.from} → {leg.to}
                                      </span>
                                      {leg.flightNumber ? (
                                        <>
                                          {" "}
                                          (
                                          <span className="font-mono">
                                            {leg.flightNumber}
                                          </span>
                                          )
                                        </>
                                      ) : null}
                                      {leg.departureTime && leg.arrivalTime ? (
                                        <>
                                          {" "}
                                          <span className="font-mono">
                                            {leg.departureTime}
                                          </span>{" "}
                                          to{" "}
                                          <span className="font-mono">
                                            {leg.arrivalTime}
                                          </span>
                                        </>
                                      ) : null}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </CollapsibleContent>
                      </Collapsible>
                    </article>
                  )
                })}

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
            ) : (
              <Empty className="border bg-card p-7 sm:p-9">
                <EmptyHeader className="max-w-xl">
                  <EmptyMedia variant="icon">
                    <Plane aria-hidden="true" />
                  </EmptyMedia>
                  <ArabicText className="text-lg font-semibold text-gold-text">
                    بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                  </ArabicText>
                  <EmptyTitle className="text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">
                    {tickets.length === 0
                      ? "Confirmed Group Flights Updating Shortly"
                      : "No Group Tickets Match Your Selected Filters"}
                  </EmptyTitle>
                  <EmptyDescription>
                    {tickets.length === 0
                      ? "Our Askari 10, Lahore Cantt ticketing desk is currently confirming fresh Umrah, KSA, UAE, Gulf, and UK seat allotments. Request bespoke fares via the Custom Umrah Builder or message our ticketing team on WhatsApp."
                      : "Clear one or more sector, airport, or airline filters to view all active departures, or message our ticketing desk directly on WhatsApp."}
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent className="max-w-xl">
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {hasActiveFilters ? (
                      <Button
                        type="button"
                        onClick={resetFilters}
                        className="min-h-11 bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
                      >
                        <RotateCcw
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                        <span>Reset Filters</span>
                      </Button>
                    ) : null}
                    <Button
                      nativeButton={false}
                      render={<Link href="/custom-umrah" />}
                      className="min-h-11 border border-primary/30 bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:text-sm"
                    >
                      <Compass data-icon="inline-start" aria-hidden="true" />
                      <span>Request Custom Flight Quote</span>
                    </Button>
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
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Floating Filter Pill */}
      <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 -translate-x-1/2 lg:hidden print:hidden">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          aria-label={
            activeFiltersCount > 0
              ? `Open filters (${activeFiltersCount} active)`
              : "Open filters"
          }
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground shadow-xl transition-transform hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-95 motion-reduce:transform-none motion-reduce:transition-none sm:text-sm"
        >
          <SlidersHorizontal className="size-4 text-gold" aria-hidden="true" />
          <span>Filters</span>
          {activeFiltersCount > 0 ? (
            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-gold px-1.5 py-0.5 font-mono text-xs leading-none font-bold text-primary tabular-nums">
              {activeFiltersCount}
            </span>
          ) : null}
        </button>
      </div>

      {selectedTicket ? (
        <LazyGroupTicketBookingModal
          key={selectedTicket.id}
          ticket={selectedTicket}
          initialPassengers={{
            adults: requestedPassengers.adults,
            children: requestedPassengers.children,
            infants: requestedPassengers.infants,
          }}
          agencyWhatsapp={agencyWhatsapp}
          open={modalOpen}
          onOpenChange={setModalOpen}
          hideTrigger
        />
      ) : null}
    </section>
  )
}
