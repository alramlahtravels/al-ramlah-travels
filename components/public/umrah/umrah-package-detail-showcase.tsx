"use client"

import * as React from "react"
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Gift,
  Luggage,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plane,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import { AirlineLogo } from "@/components/public/airline-logo"
import { ArabicText } from "@/components/public/arabic-text"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  formatHotelMealPlanLabel,
  formatTriStateMealShortLabel,
  resolveInitialUmrahRoomAndAdults,
  resolveOrderedHaramainStayDisplay,
  snapAdultsForUmrahRoomTier,
} from "@/components/seo/umrah-pricing-helpers"
import {
  KaabaIcon,
  MadinahDomeIcon,
  SanctuaryHotelBanner,
} from "@/components/public/umrah/haramain-sanctuary-icons"
import { Button } from "@/components/ui/button"
import { formatPkPhoneDisplay, toTelHref } from "@/lib/company-info"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import { addDays } from "@/lib/domain/date-chaining"
import { sanitizeGoogleMapsUrl } from "@/lib/domain/hotel-canonical"
import {
  formatAirlineShortName,
  formatHotelDisplayName,
  formatPublicHotelDistanceLabel,
  maskPublicVendorCode,
  normalizePublicCityCasing,
} from "@/lib/umrah/display-formatters"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  PublicTierWinnerAttributionDto,
  UmrahRoomOccupancyKey,
} from "@/lib/umrah/flight-matrix-engine"
import {
  MIN_HOTEL_BEDS_BY_ROOM_TYPE,
  resolveWholeRoomMultipleValidation,
  type PublicFlightHotelStayLegDto,
} from "@/lib/umrah/vendor-winner-comparator"
import { cn } from "@/lib/utils"

export interface UmrahPackageDetailShowcaseProps {
  pkgTitle: string
  tierLabel: string
  initialFlight: PublicFlightGroupCardDto
  options: ReadonlyArray<PublicFlightHotelOptionDto>
  dynamicServiceInclusions: ReadonlyArray<string>
  giftedInclusions: ReadonlyArray<string>
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  agencyWhatsapp: string
  agencyPhone: string
  backHubHref: string
  backHubLabel: string
  initialSeatsLabel?: string
}

interface RoomTierMeta {
  key: UmrahRoomOccupancyKey
  shortLabel: string
  fullLabel: string
  bedsHint: string
}

const PRIMARY_ROOM_TIERS: ReadonlyArray<RoomTierMeta> = [
  {
    key: "sharing",
    shortLabel: "Sharing",
    fullLabel: "Sharing",
    bedsHint: "Shared room",
  },
  {
    key: "quad",
    shortLabel: "Quad",
    fullLabel: "Quad (4 Beds)",
    bedsHint: "4 beds",
  },
  {
    key: "triple",
    shortLabel: "Triple",
    fullLabel: "Triple (3 Beds)",
    bedsHint: "3 beds",
  },
  {
    key: "double",
    shortLabel: "Double",
    fullLabel: "Double (2 Beds)",
    bedsHint: "2 beds",
  },
]

const QUINT_ROOM_TIER: RoomTierMeta = {
  key: "quint",
  shortLabel: "Quint",
  fullLabel: "Quint (5 Beds)",
  bedsHint: "5 beds",
}

const ROOM_LABEL_MAP: Readonly<Record<UmrahRoomOccupancyKey, string>> = {
  sharing: "Sharing",
  quint: "Quint (5 Beds)",
  quad: "Quad (4 Beds)",
  triple: "Triple (3 Beds)",
  double: "Double (2 Beds)",
}

const SAUDI_AIRPORT_CITY_MAP: Readonly<Record<string, string>> = {
  JED: "Jeddah (King Abdulaziz)",
  MED: "Madinah (Prince Mohammad)",
  RUH: "Riyadh",
  DMM: "Dammam",
}

function getRoomPrice(
  option: PublicFlightHotelOptionDto | null | undefined,
  room: UmrahRoomOccupancyKey
): number {
  if (!option) return 0
  const tierWinnerPrice = option.tierWinners?.[room]?.retailPkr
  if (typeof tierWinnerPrice === "number" && tierWinnerPrice > 0) {
    return Math.round(tierWinnerPrice)
  }
  switch (room) {
    case "sharing":
      return Math.max(0, Math.round(option.sharingPricePkr))
    case "quint":
      return Math.max(0, Math.round(option.quintPricePkr))
    case "quad":
      return Math.max(0, Math.round(option.quadPricePkr))
    case "triple":
      return Math.max(0, Math.round(option.triplePricePkr))
    case "double":
      return Math.max(0, Math.round(option.doublePricePkr))
  }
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

function sanitizeAirlineIata(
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

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "Flexible"
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!match) return iso
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)
  )
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt)
}

function resolveArrivalDateIso(
  departureIso: string | null | undefined,
  isNextDay: boolean
): string | null | undefined {
  if (!departureIso || !isNextDay) return departureIso
  const trimmed = departureIso.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return departureIso
  return addDays(trimmed, 1)
}

function formatArrivalTimeDisplay(
  rawTime: string | null | undefined,
  arrivesNextDay?: boolean
): { timeText: string | null; isNextDay: boolean } {
  const trimmed = (rawTime ?? "").trim()
  if (!trimmed) {
    return { timeText: null, isNextDay: Boolean(arrivesNextDay) }
  }
  const hasPlusOne = /\(\s*\+1\s*\)|\+1\b/.test(trimmed)
  const cleanTime = trimmed.replace(/\s*\(?\s*\+1\s*\)?/g, "").trim()
  return {
    timeText: cleanTime && !/^tba$/i.test(cleanTime) ? cleanTime : null,
    isNextDay: Boolean(arrivesNextDay || hasPlusOne),
  }
}

function formatSeatsCountCopy(
  flight: PublicFlightGroupCardDto,
  seatsRemaining: number,
  overrideLabel?: string
): string {
  if (overrideLabel) return overrideLabel
  if (flight.packageMode === "land_only") {
    return "Land-Only Flexible Arrival"
  }
  if (seatsRemaining <= 0) {
    return "Sold Out"
  }
  return `${seatsRemaining} ${seatsRemaining === 1 ? "seat" : "seats"} left`
}

function OptionQueryHydrator({
  onResolveOptCode,
}: {
  onResolveOptCode: (optCode: string | null) => void
}): null {
  const searchParams = useSearchParams()
  const optCode = searchParams?.get("opt")?.trim() || null

  useEffect(() => {
    onResolveOptCode(optCode)
  }, [onResolveOptCode, optCode])

  return null
}

/**
 * Interactive Haramain Sanctuary detail showcase for `/umrah-packages/[slug]`.
 * Renders the Boarding-Pass hero card, 4 Sanctuary icon tiles, Flight legs,
 * Makkah/Madinah hotel showcase cards, synchronized Inline Family Price Calculator,
 * Sticky Booking Rail, Services/Pilgrimage Notes, and Documents Checklist.
 */
export function UmrahPackageDetailShowcase({
  pkgTitle,
  tierLabel,
  initialFlight,
  options,
  dynamicServiceInclusions,
  giftedInclusions,
  includesVisa,
  includesTransport,
  includesZiyarat,
  agencyWhatsapp,
  agencyPhone,
  backHubHref,
  backHubLabel,
  initialSeatsLabel,
}: UmrahPackageDetailShowcaseProps): React.ReactElement {
  const propsBaseKey = `${initialFlight.packageId}:${initialFlight.departureId ?? ""}`

  const [batchState, setBatchState] = useState<{
    baseKey: string
    flight: PublicFlightGroupCardDto
    options: ReadonlyArray<PublicFlightHotelOptionDto>
  }>({
    baseKey: propsBaseKey,
    flight: initialFlight,
    options,
  })

  const activeFlight =
    batchState.baseKey === propsBaseKey ? batchState.flight : initialFlight
  const activeOptions =
    batchState.baseKey === propsBaseKey ? batchState.options : options

  const [selectedOptionCode, setSelectedOptionCode] = useState<string | null>(
    () =>
      options[0]?.optionCode ?? initialFlight.previewOption?.optionCode ?? null
  )
  const [optionOverride, setOptionOverride] =
    useState<PublicFlightHotelOptionDto | null>(null)

  const activeOption = useMemo<PublicFlightHotelOptionDto | null>(() => {
    if (selectedOptionCode) {
      const fromList = activeOptions.find(
        (opt) => opt.optionCode === selectedOptionCode
      )
      if (fromList) return fromList
      if (optionOverride && optionOverride.optionCode === selectedOptionCode) {
        return optionOverride
      }
    }
    return activeOptions[0] ?? activeFlight.previewOption ?? null
  }, [
    activeOptions,
    activeFlight.previewOption,
    optionOverride,
    selectedOptionCode,
  ])

  const initialRoomSetup = useMemo(() => {
    const leadOpt = options[0] ?? initialFlight.previewOption ?? null
    const leadTiers: Array<{ key: UmrahRoomOccupancyKey; price: number }> = [
      { key: "sharing", price: getRoomPrice(leadOpt, "sharing") },
      { key: "quint", price: getRoomPrice(leadOpt, "quint") },
      { key: "quad", price: getRoomPrice(leadOpt, "quad") },
      { key: "triple", price: getRoomPrice(leadOpt, "triple") },
      { key: "double", price: getRoomPrice(leadOpt, "double") },
    ]
    const preferredRoom = leadOpt?.lowestPositiveRoomType ?? "quad"
    const preferredAdults =
      initialFlight.packageMode === "with_flight" &&
      initialFlight.seatsRemaining === 1
        ? 1
        : 2
    const leadRules =
      leadOpt?.tierWinners?.[preferredRoom]?.roomOccupancyRules ??
      leadOpt?.roomOccupancyRules
    return resolveInitialUmrahRoomAndAdults({
      tiers: leadTiers,
      preferredRoomType: preferredRoom,
      preferredAdults,
      childrenWithBed: 0,
      roomOccupancyRules: leadRules,
      maxSeats:
        initialFlight.packageMode === "with_flight" &&
        initialFlight.seatsRemaining > 0
          ? initialFlight.seatsRemaining
          : null,
    })
  }, [initialFlight.packageMode, initialFlight.previewOption, initialFlight.seatsRemaining, options])

  const [selectedRoom, setSelectedRoom] = useState<UmrahRoomOccupancyKey>(
    () => initialRoomSetup.roomType
  )
  const [adults, setAdults] = useState<number>(() => initialRoomSetup.adults)
  const [children, setChildren] = useState<number>(0)
  const [childrenWithoutBed, setChildrenWithoutBed] = useState<number>(0)
  const [infants, setInfants] = useState<number>(0)

  const currentFlightRef = useRef(activeFlight)
  const propsBaseKeyRef = useRef(propsBaseKey)
  const batchAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    currentFlightRef.current = activeFlight
    propsBaseKeyRef.current = propsBaseKey
  }, [activeFlight, propsBaseKey])

  const handleResolveOptCode = useCallback(
    (optCode: string | null) => {
      if (!optCode) return
      const matched = activeOptions.find((opt) => opt.optionCode === optCode)
      if (matched) {
        setSelectedOptionCode(matched.optionCode)
        setOptionOverride(matched)
        if (
          getRoomPrice(matched, selectedRoom) <= 0 &&
          matched.lowestPositiveRoomType
        ) {
          setSelectedRoom(matched.lowestPositiveRoomType)
        }
      }
    },
    [activeOptions, selectedRoom]
  )

  useEffect(() => {
    const handleOptionSelected = (ev: Event) => {
      const option = (
        ev as CustomEvent<{ option?: PublicFlightHotelOptionDto }>
      ).detail?.option
      if (!option) return
      setOptionOverride(option)
      setSelectedOptionCode(option.optionCode)
      setSelectedRoom((prev) =>
        getRoomPrice(option, prev) > 0
          ? prev
          : (option.lowestPositiveRoomType ?? prev)
      )
      document
        .getElementById("package-detail-showcase")
        ?.scrollIntoView({ behavior: "smooth", block: "start" })
    }

    const handleBatchChanged = (ev: Event) => {
      const batchId = (ev as CustomEvent<{ batchId?: string }>).detail?.batchId
      const current = currentFlightRef.current
      if (!batchId || batchId === current.departureId) {
        return
      }
      batchAbortRef.current?.abort()
      const controller = new AbortController()
      batchAbortRef.current = controller

      const url = `/api/public/umrah-flights/${encodeURIComponent(
        current.slug
      )}/options?departureId=${encodeURIComponent(batchId)}&limit=60`

      void fetch(url, { method: "GET", signal: controller.signal })
        .then(async (res) => {
          const json = (await res.json()) as {
            success?: boolean
            flight?: PublicFlightGroupCardDto
            options?: PublicFlightHotelOptionDto[]
          }
          if (!res.ok || !json.success || !json.flight || !json.options) {
            return
          }
          setBatchState({
            baseKey: propsBaseKeyRef.current,
            flight: json.flight,
            options: json.options,
          })
          setOptionOverride(null)
        })
        .catch(() => {
          // Ignore abort or transient batch sync failure; matrix displays error alert
        })
    }

    window.addEventListener("art:option-selected", handleOptionSelected)
    window.addEventListener("art:batch-changed", handleBatchChanged)
    return () => {
      window.removeEventListener("art:option-selected", handleOptionSelected)
      window.removeEventListener("art:batch-changed", handleBatchChanged)
      batchAbortRef.current?.abort()
    }
  }, [])

  const activeTierWinner: PublicTierWinnerAttributionDto | null =
    activeOption?.tierWinners?.[selectedRoom] ?? null
  const activeSeatsRemaining =
    activeTierWinner?.seatsRemaining ??
    activeOption?.seatsRemaining ??
    activeFlight.seatsRemaining
  const activeIncludesVisa =
    activeTierWinner?.includesVisa ??
    activeOption?.includesVisa ??
    includesVisa
  const activeIncludesTransport =
    activeTierWinner?.includesTransport ??
    activeOption?.includesTransport ??
    includesTransport
  const activeIncludesZiyarat =
    activeTierWinner?.includesZiyarat ??
    activeOption?.includesZiyarat ??
    includesZiyarat
  const activeGiftedInclusions: ReadonlyArray<string> =
    activeTierWinner?.giftedInclusions !== undefined
      ? activeTierWinner.giftedInclusions
      : activeOption?.giftedInclusions !== undefined
        ? activeOption.giftedInclusions
        : giftedInclusions
  const activeMealIncluded: boolean | null =
    activeTierWinner?.mealIncluded !== undefined
      ? activeTierWinner.mealIncluded
      : activeOption?.mealIncluded !== undefined
        ? activeOption.mealIncluded
        : activeFlight.mealIncluded ?? null
  const activeMakkahOrSimilar = Boolean(
    activeTierWinner?.makkahOrSimilar !== undefined
      ? activeTierWinner.makkahOrSimilar
      : (activeOption?.makkahOrSimilar ?? activeOption?.orSimilar)
  )
  const activeMadinahOrSimilar = Boolean(
    activeTierWinner?.madinahOrSimilar !== undefined
      ? activeTierWinner.madinahOrSimilar
      : (activeOption?.madinahOrSimilar ?? activeOption?.orSimilar)
  )
  const activeHotelMealPlanRaw =
    activeTierWinner?.hotelMealPlan !== undefined
      ? activeTierWinner.hotelMealPlan
      : (activeOption?.hotelMealPlan ?? null)
  const activeHotelMealPlanLabel = activeHotelMealPlanRaw
    ? formatHotelMealPlanLabel(activeHotelMealPlanRaw)
    : null
  const activeBaggageAllowance =
    activeTierWinner?.baggageAllowance ??
    activeOption?.baggageAllowance ??
    activeFlight.baggageAllowance
  const activeStayLegs =
    activeOption?.stays && activeOption.stays.length > 2
      ? activeOption.stays
      : null
  const splitStaySummary = useMemo(
    () => formatSplitStaySummary(activeOption?.stays),
    [activeOption?.stays]
  )
  const activeDynamicServiceInclusions = useMemo(() => {
    const derived = [
      activeIncludesVisa ? "Saudi E-Visa" : null,
      activeIncludesTransport ? "Ground Transfers" : null,
      activeIncludesZiyarat ? "Ziyarat Tours" : null,
      activeHotelMealPlanLabel && activeHotelMealPlanLabel !== "Room Only"
        ? `Hotel: ${activeHotelMealPlanLabel}`
        : null,
      activeMealIncluded === true ? "In-Flight Meal" : null,
      ...activeGiftedInclusions,
    ].filter((item): item is string => Boolean(item && item.trim()))
    if (derived.length > 0) {
      return Array.from(new Set(derived))
    }
    if (
      activeTierWinner === null &&
      activeOption?.includesVisa === undefined &&
      activeOption?.includesTransport === undefined &&
      activeOption?.includesZiyarat === undefined
    ) {
      return Array.from(new Set(dynamicServiceInclusions))
    }
    return []
  }, [
    activeGiftedInclusions,
    activeHotelMealPlanLabel,
    activeIncludesTransport,
    activeIncludesVisa,
    activeIncludesZiyarat,
    activeMealIncluded,
    activeOption?.includesTransport,
    activeOption?.includesVisa,
    activeOption?.includesZiyarat,
    activeTierWinner,
    dynamicServiceInclusions,
  ])

  const isLandOnly = activeFlight.packageMode === "land_only"
  const isSoldOut = Boolean(
    !isLandOnly &&
      (activeTierWinner
        ? activeTierWinner.seatsRemaining <= 0
        : activeSeatsRemaining <= 0 ||
          activeFlight.departureStatus === "sold_out")
  )
  const isInitialOptionContext =
    batchState.baseKey === propsBaseKey &&
    activeFlight.departureId === initialFlight.departureId &&
    activeOption?.optionCode === options[0]?.optionCode &&
    activeTierWinner === null
  const seatsLabel = formatSeatsCountCopy(
    activeFlight,
    activeSeatsRemaining,
    isInitialOptionContext ? initialSeatsLabel : undefined
  )

  const handleSelectRoom = useCallback(
    (room: UmrahRoomOccupancyKey) => {
      setSelectedRoom(room)
      const nextWinner = activeOption?.tierWinners?.[room] ?? null
      const nextRules =
        nextWinner?.roomOccupancyRules ?? activeOption?.roomOccupancyRules
      const nextSeats = !isLandOnly
        ? (nextWinner?.seatsRemaining ??
          activeOption?.seatsRemaining ??
          activeFlight.seatsRemaining)
        : null
      const snappedAdults = snapAdultsForUmrahRoomTier({
        roomType: room,
        desiredAdults: adults,
        childrenWithBed: children,
        roomOccupancyRules: nextRules,
        maxSeats: nextSeats,
      })
      if (snappedAdults !== adults) {
        setAdults(snappedAdults)
        if (infants > snappedAdults) {
          setInfants(snappedAdults)
        }
      }
    },
    [
      activeFlight.seatsRemaining,
      activeOption?.roomOccupancyRules,
      activeOption?.seatsRemaining,
      activeOption?.tierWinners,
      adults,
      children,
      infants,
      isLandOnly,
    ]
  )

  const maxSeatedLimit = !isLandOnly
    ? Math.max(1, Math.min(30, activeSeatsRemaining))
    : 30

  const effectiveRoomOccupancyRules =
    activeTierWinner?.roomOccupancyRules ?? activeOption?.roomOccupancyRules
  const effectiveChildWithoutBedPricePkr = Math.max(
    0,
    Math.round(
      activeTierWinner?.childWithoutBedPricePkr ??
        activeOption?.childWithoutBedPricePkr ??
        0
    )
  )
  const effectiveChildrenWithoutBed =
    effectiveChildWithoutBedPricePkr > 0 ? childrenWithoutBed : 0

  const adjustAdults = useCallback(
    (delta: number) => {
      const next = Math.max(
        1,
        Math.min(
          Math.max(1, maxSeatedLimit - children - effectiveChildrenWithoutBed),
          adults + delta
        )
      )
      setAdults(next)
      if (infants > next) {
        setInfants(next)
      }
    },
    [adults, children, effectiveChildrenWithoutBed, infants, maxSeatedLimit]
  )

  const adjustChildren = useCallback(
    (delta: number) => {
      const next = Math.max(
        0,
        Math.min(
          Math.max(
            0,
            Math.min(
              20 - effectiveChildrenWithoutBed,
              maxSeatedLimit - adults - effectiveChildrenWithoutBed
            )
          ),
          children + delta
        )
      )
      setChildren(next)
    },
    [adults, children, effectiveChildrenWithoutBed, maxSeatedLimit]
  )

  const adjustChildrenWithoutBed = useCallback(
    (delta: number) => {
      if (effectiveChildWithoutBedPricePkr <= 0) return
      const next = Math.max(
        0,
        Math.min(
          Math.max(
            0,
            Math.min(20 - children, maxSeatedLimit - adults - children)
          ),
          childrenWithoutBed + delta
        )
      )
      setChildrenWithoutBed(next)
    },
    [
      adults,
      children,
      childrenWithoutBed,
      effectiveChildWithoutBedPricePkr,
      maxSeatedLimit,
    ]
  )

  const adjustInfants = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(10, adults, infants + delta))
      setInfants(next)
    },
    [adults, infants]
  )

  const roomTiers = useMemo(() => {
    const quintPrice = getRoomPrice(activeOption, "quint")
    return quintPrice > 0
      ? [...PRIMARY_ROOM_TIERS, QUINT_ROOM_TIER]
      : [...PRIMARY_ROOM_TIERS]
  }, [activeOption])

  const effectiveInfantPricePkr =
    activeTierWinner?.infantPricePkr ??
    activeOption?.infantPricePkr ??
    activeFlight.infantPricePkr ??
    0

  const adultUnitPkr = getRoomPrice(activeOption, selectedRoom)
  const bedTravellers = adults + children
  const seatedTravellers = adults + children + effectiveChildrenWithoutBed
  const infantUnitPkr = Math.max(0, effectiveInfantPricePkr)
  const hasUnpricedInfant = infants > 0 && infantUnitPkr <= 0
  const bedsSubtotalPkr = adultUnitPkr > 0 ? bedTravellers * adultUnitPkr : 0
  const childrenNoBedSubtotalPkr =
    effectiveChildrenWithoutBed * effectiveChildWithoutBedPricePkr
  const infantsSubtotalPkr =
    infantUnitPkr > 0 ? infants * Math.round(infantUnitPkr) : 0
  const estimatedTotalPkr =
    bedsSubtotalPkr + childrenNoBedSubtotalPkr + infantsSubtotalPkr
  const minBedsForRoom = MIN_HOTEL_BEDS_BY_ROOM_TYPE[selectedRoom]
  const roomValidation = useMemo(
    () =>
      resolveWholeRoomMultipleValidation(
        selectedRoom,
        bedTravellers,
        effectiveRoomOccupancyRules
      ),
    [selectedRoom, bedTravellers, effectiveRoomOccupancyRules]
  )
  const isOverOptionSeats =
    !isLandOnly && seatedTravellers > activeSeatsRemaining

  const heroRoomKey =
    activeOption?.lowestPositiveRoomType ??
    activeFlight.lowestMatchingRoomType ??
    "sharing"
  const heroRoomLabel = ROOM_LABEL_MAP[heroRoomKey]
  const heroLowestPkr =
    (activeOption
      ? (activeOption.lowestPositivePricePkr ??
        getRoomPrice(activeOption, heroRoomKey))
      : activeFlight.lowestMatchingPkr) ?? 0
  const hasAnyBookableRate = roomTiers.some(
    (tier) => getRoomPrice(activeOption, tier.key) > 0
  )

  const shortAirlineName = formatAirlineShortName(
    activeFlight.airlineName,
    activeFlight.airlineIataCode
  )
  const safeAirlineIata = sanitizeAirlineIata(
    activeFlight.airlineIataCode,
    shortAirlineName
  )
  const activeMakkahNights =
    activeOption?.makkahNights ?? activeFlight.makkahNights
  const activeMadinahNights =
    activeOption?.madinahNights ?? activeFlight.madinahNights
  const orderedStay = useMemo(
    () =>
      resolveOrderedHaramainStayDisplay({
        arrivalAirportCode: activeFlight.arrivalAirportCode,
        citySequence: activeFlight.citySequence,
        stays: activeOption?.stays,
        makkahNights: activeMakkahNights,
        madinahNights: activeMadinahNights,
        packageMode: activeFlight.packageMode,
      }),
    [
      activeFlight.arrivalAirportCode,
      activeFlight.citySequence,
      activeFlight.packageMode,
      activeMadinahNights,
      activeMakkahNights,
      activeOption?.stays,
    ]
  )
  const flightStopInfo = useMemo(
    () =>
      formatFlightStopSummary({
        isDirect: activeFlight.isDirect,
        stopsCount: activeFlight.stopsCount,
        viaAirportCode: activeFlight.viaAirportCode,
        segments: activeFlight.segments,
      }),
    [
      activeFlight.isDirect,
      activeFlight.segments,
      activeFlight.stopsCount,
      activeFlight.viaAirportCode,
    ]
  )
  const arrivalCode = orderedStay.arrivalAirportCode ?? "JED"
  const returnCode = activeFlight.returnAirportCode ?? arrivalCode
  const arrivalCityLabel = SAUDI_AIRPORT_CITY_MAP[arrivalCode] ?? arrivalCode
  const outboundArrival = formatArrivalTimeDisplay(
    activeFlight.outboundArrivalTime,
    activeFlight.outboundArrivesNextDay
  )
  const returnArrival = formatArrivalTimeDisplay(
    activeFlight.returnArrivalTime,
    activeFlight.returnArrivesNextDay
  )

  const makkahName = formatHotelDisplayName(
    activeOption?.makkahHotelName ?? "Verified Makkah Hotel"
  )
  const madinahRawName = activeOption?.madinahHotelName
  const madinahName = madinahRawName
    ? formatHotelDisplayName(madinahRawName)
    : null
  const hasMadinahHotel = Boolean(madinahName && activeMadinahNights > 0)

  const makkahDistanceLabel =
    formatPublicHotelDistanceLabel(activeOption?.makkahDistanceLabel) ??
    (activeOption?.makkahDistanceMeters
      ? `${activeOption.makkahDistanceMeters} m from Masjid al-Haram`
      : "Verified Haram access")
  const madinahDistanceLabel =
    formatPublicHotelDistanceLabel(activeOption?.madinahDistanceLabel) ??
    (activeOption?.madinahDistanceMeters
      ? `${activeOption.madinahDistanceMeters} m from Masjid an-Nabawi`
      : "Verified Markazia access")

  const makkahMapUrl = sanitizeGoogleMapsUrl(activeOption?.makkahGoogleMapsUrl)
  const madinahMapUrl = sanitizeGoogleMapsUrl(
    activeOption?.madinahGoogleMapsUrl
  )

  const inclusionsSummary = useMemo(() => {
    const parts: string[] = []
    if (activeIncludesVisa) parts.push("Visa")
    if (activeIncludesTransport) parts.push("Transfers")
    if (activeIncludesZiyarat) parts.push("Ziyarat")
    if (activeMealIncluded === true) parts.push("Meal")
    if (parts.length === 0) return "Verified Hotels"
    if (parts.length === 1) return parts[0]!
    if (parts.length === 2) return `${parts[0]} & ${parts[1]}`
    return `${parts[0]}, ${parts[1]} & ${parts[2]}`
  }, [
    activeIncludesTransport,
    activeIncludesVisa,
    activeIncludesZiyarat,
    activeMealIncluded,
  ])

  const handleOpenBookingDrawer = useCallback(() => {
    if (typeof window === "undefined" || !activeOption) return
    window.dispatchEvent(
      new CustomEvent("art:open-matrix-drawer", {
        detail: {
          optionCode: activeOption.optionCode,
          roomType: selectedRoom,
          adults,
          children,
          childrenWithoutBed: effectiveChildrenWithoutBed,
          infants,
        },
      })
    )
  }, [
    activeOption,
    adults,
    children,
    effectiveChildrenWithoutBed,
    infants,
    selectedRoom,
  ])

  const quoteSummaryMessage = useMemo(() => {
    const maskedBatch = maskPublicVendorCode(activeFlight.batchCode)
    const optionRef =
      activeTierWinner?.optionCode ?? activeOption?.optionCode ?? null
    const compactRef = [
      maskedBatch || activeFlight.slug,
      optionRef,
      selectedRoom,
    ]
      .filter(Boolean)
      .join(" / ")
    const hotelPart = madinahName
      ? `${makkahName} (${activeMakkahNights}N Makkah) + ${madinahName} (${activeMadinahNights}N Madinah)`
      : `${makkahName} (${activeMakkahNights}N Makkah)`
    const staySplitPart = splitStaySummary ? ` | ${splitStaySummary}` : ""
    const flightPart = isLandOnly
      ? "Land-Only Ground Package"
      : `${activeFlight.gatewayCode} to ${arrivalCode} (${formatDateShort(activeFlight.outboundDate)})`
    const partyPart = `${adults} Adults, ${children} Children${effectiveChildrenWithoutBed > 0 ? `, ${effectiveChildrenWithoutBed} Children (No Bed)` : ""}, ${infants} Infants`
    const totalPart =
      adultUnitPkr > 0
        ? `${formatPkr(estimatedTotalPkr)}${hasUnpricedInfant ? " + Infant rate on request" : ""}`
        : "On Request"
    return `Assalam-o-Alaikum Al Ramlah Travels, please confirm availability for ${pkgTitle} [${flightPart} | Hotels: ${hotelPart}${staySplitPart} | Room: ${ROOM_LABEL_MAP[selectedRoom]} | Guests: ${partyPart} | Estimated Total: ${totalPart} | Ref: ${compactRef}].`
  }, [
    activeFlight.batchCode,
    activeFlight.gatewayCode,
    activeFlight.outboundDate,
    activeFlight.slug,
    activeMadinahNights,
    activeMakkahNights,
    activeOption?.optionCode,
    activeTierWinner?.optionCode,
    adultUnitPkr,
    adults,
    arrivalCode,
    children,
    effectiveChildrenWithoutBed,
    estimatedTotalPkr,
    hasUnpricedInfant,
    infants,
    isLandOnly,
    madinahName,
    makkahName,
    pkgTitle,
    selectedRoom,
    splitStaySummary,
  ])

  const quoteWhatsappUrl = useMemo(
    () => toWaMeUrl(agencyWhatsapp, quoteSummaryMessage),
    [agencyWhatsapp, quoteSummaryMessage]
  )

  const phoneDisplay = formatPkPhoneDisplay(agencyPhone)
  const telHref = toTelHref(agencyPhone)

  return (
    <div
      id="package-detail-showcase"
      className="flex scroll-mt-20 flex-col gap-6"
    >
      <Suspense fallback={null}>
        <OptionQueryHydrator onResolveOptCode={handleResolveOptCode} />
      </Suspense>

      {/* 1. Clean Top Header + Signature Boarding-Pass Hero Card */}
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={backHubHref}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{backHubLabel}</span>
            </Link>

            <span className="inline-flex min-h-8 items-center rounded-full border border-gold-border/60 bg-accent px-3 py-1 text-xs font-semibold text-primary">
              {tierLabel}
            </span>

            <span
              className={cn(
                "inline-flex min-h-8 items-center rounded-full px-3 py-1 font-mono text-xs font-bold tabular-nums",
                isLandOnly
                  ? "border border-border bg-secondary text-primary"
                  : isSoldOut || activeSeatsRemaining <= 5
                    ? "bg-status-danger-bg text-status-danger"
                    : "bg-status-success-bg text-status-success"
              )}
            >
              {seatsLabel}
            </span>
            {splitStaySummary ? (
              <span className="inline-flex min-h-8 items-center rounded-full border border-gold-border/60 bg-secondary px-3 py-1 text-xs font-semibold text-primary tabular-nums">
                {splitStaySummary}
              </span>
            ) : null}
          </div>

          <ArabicText className="text-base font-semibold text-gold-text sm:text-lg">
            {BRAND_ARABIC_NAME}
          </ArabicText>
        </div>

        <h1 className="font-heading text-2xl font-bold tracking-[-0.02em] text-balance text-primary sm:text-3xl lg:text-4xl">
          {normalizePublicCityCasing(pkgTitle)}
        </h1>

        {/* Signature Boarding-Pass Card */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs sm:p-6">
          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
            {!isLandOnly ? (
              <>
                {/* Origin Box */}
                <div className="flex flex-col justify-between gap-2 rounded-xl bg-primary p-4 text-primary-foreground lg:col-span-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-gold">
                      Departure
                    </span>
                    <span className="font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                      {activeFlight.gatewayCode}
                    </span>
                    <span className="text-sm font-semibold">
                      {activeFlight.gatewayCityName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2 border-t border-primary-foreground/15 pt-2 text-xs text-primary-foreground/90">
                    {activeFlight.outboundDepartureTime ? (
                      <span className="font-mono font-bold text-gold tabular-nums">
                        {activeFlight.outboundDepartureTime}
                      </span>
                    ) : null}
                    <span className="font-mono tabular-nums">
                      {formatDateShort(
                        resolveArrivalDateIso(
                          activeFlight.outboundDate,
                          outboundArrival.isNextDay
                        )
                      )}
                    </span>
                  </div>
                </div>

                {/* Flight Connector */}
                <div className="flex flex-col items-center justify-center gap-2.5 rounded-xl bg-secondary/45 px-3 py-4 text-center lg:col-span-3">
                  <div className="flex items-center gap-2">
                    <AirlineLogo
                      iataCode={safeAirlineIata}
                      airlineName={shortAirlineName}
                      logoUrl={activeFlight.airlineLogoUrl}
                      size="sm"
                    />
                    <div className="text-left">
                      <div className="text-xs font-bold text-primary">
                        {shortAirlineName}
                      </div>
                      {activeFlight.outboundFlightNumber ? (
                        <div className="font-mono text-xs text-muted-foreground tabular-nums">
                          {activeFlight.outboundFlightNumber}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex w-full items-center gap-2 px-2">
                    <span
                      className="h-px flex-1 bg-border"
                      aria-hidden="true"
                    />
                    <span className="inline-flex size-7 items-center justify-center rounded-full border border-gold-border/60 bg-accent text-primary">
                      <Plane className="size-3.5" aria-hidden="true" />
                    </span>
                    <span
                      className="h-px flex-1 bg-border"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
                    <span className="rounded-full bg-background px-2.5 py-0.5 font-semibold text-primary">
                      {flightStopInfo.badgeLabel}
                    </span>
                    <span className="rounded-full border border-gold-border/60 bg-accent/65 px-2.5 py-0.5 font-mono font-semibold text-primary tabular-nums">
                      {orderedStay.sequencePill}
                    </span>
                    {activeBaggageAllowance ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-background px-2.5 py-0.5 font-medium text-muted-foreground">
                        <Luggage
                          className="size-3 text-gold-text"
                          aria-hidden="true"
                        />
                        <span>{activeBaggageAllowance}</span>
                      </span>
                    ) : null}
                    <span className="rounded-full bg-background px-2.5 py-0.5 font-medium text-muted-foreground">
                      {formatTriStateMealShortLabel(activeMealIncluded)}
                    </span>
                  </div>
                </div>

                {/* Destination Box */}
                <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-secondary/70 p-4 text-primary lg:col-span-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-semibold text-gold-text">
                      Arrival
                    </span>
                    <span className="font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                      {arrivalCode}
                    </span>
                    <span className="text-sm font-semibold">
                      {arrivalCityLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
                    {outboundArrival.timeText ? (
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {outboundArrival.timeText}
                        {outboundArrival.isNextDay ? " (+1)" : ""}
                      </span>
                    ) : null}
                    <span className="font-mono tabular-nums">
                      {formatDateShort(
                        resolveArrivalDateIso(
                          activeFlight.outboundDate,
                          outboundArrival.isNextDay
                        )
                      )}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col justify-center gap-2 rounded-xl border border-border bg-secondary/55 p-5 lg:col-span-9">
                <span className="text-xs font-semibold text-gold-text">
                  Land-Only Sanctuary Stay
                </span>
                <p className="text-base font-bold text-primary sm:text-lg">
                  Flexible KSA Arrival ({activeMakkahNights}N Makkah
                  {activeMadinahNights > 0
                    ? `, ${activeMadinahNights}N Madinah`
                    : ""}
                  )
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Includes{" "}
                  {activeDynamicServiceInclusions.join(", ") ||
                    "verified Haramain hotel accommodation"}{" "}
                  without bundled return airfare.
                </p>
              </div>
            )}

            {/* Starting Fare & Primary CTA Box */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-border/55 bg-accent/55 p-4 lg:col-span-3">
              <div>
                <span className="text-xs font-semibold text-gold-text">
                  From ({heroRoomLabel})
                </span>
                <div className="mt-1 font-mono text-xl font-bold text-primary tabular-nums sm:text-2xl">
                  {heroLowestPkr > 0 ? formatPkr(heroLowestPkr) : "On Request"}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                  <span>per adult</span>
                  <span className="font-mono font-semibold text-primary tabular-nums">
                    {seatsLabel}
                  </span>
                </div>
              </div>

              <Button
                type="button"
                onClick={handleOpenBookingDrawer}
                disabled={isSoldOut || !hasAnyBookableRate}
                className="min-h-11 w-full rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {isSoldOut ? "Batch Sold Out" : "Book Now"}
              </Button>
            </div>
          </div>

          {/* Row B — 4 Sanctuary Icon Stat Tiles */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {orderedStay.cityOrder.map((cityKey) =>
              cityKey === "makkah" ? (
                <div
                  key="tile-makkah"
                  className="flex flex-col justify-between gap-1 rounded-xl border border-border/70 bg-secondary/50 p-3.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                    <KaabaIcon className="size-4" />
                    <span>Makkah Stay</span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-xl font-bold text-primary tabular-nums">
                      {activeMakkahNights}
                    </span>
                    <span className="text-xs font-semibold text-primary">
                      Nights in Makkah
                    </span>
                  </div>
                  <span className="truncate text-xs text-muted-foreground">
                    {makkahName} ({makkahDistanceLabel})
                  </span>
                </div>
              ) : (
                <div
                  key="tile-madinah"
                  className="flex flex-col justify-between gap-1 rounded-xl border border-border/70 bg-secondary/50 p-3.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                    <MadinahDomeIcon className="size-4" />
                    <span>Madinah Stay</span>
                  </div>
                  {hasMadinahHotel && madinahName ? (
                    <>
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-xl font-bold text-primary tabular-nums">
                          {activeMadinahNights}
                        </span>
                        <span className="text-xs font-semibold text-primary">
                          Nights in Madinah
                        </span>
                      </div>
                      <span className="truncate text-xs text-muted-foreground">
                        {madinahName} ({madinahDistanceLabel})
                      </span>
                    </>
                  ) : (
                    <>
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-xl font-bold text-primary tabular-nums">
                          0
                        </span>
                        <span className="text-xs font-semibold text-primary">
                          Makkah-Only Stay
                        </span>
                      </div>
                      <span className="truncate text-xs text-muted-foreground">
                        Direct Makkah sanctuary focus
                      </span>
                    </>
                  )}
                </div>
              )
            )}

            <div className="flex flex-col justify-between gap-1 rounded-xl border border-border/70 bg-secondary/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                <Plane className="size-4 rotate-180" aria-hidden="true" />
                <span>Return Flight</span>
              </div>
              {!isLandOnly ? (
                <>
                  <div className="text-sm font-bold text-primary">
                    {activeFlight.returnDepartureTime ? (
                      <span className="font-mono tabular-nums">
                        {activeFlight.returnDepartureTime}{" "}
                      </span>
                    ) : null}
                    <span className="font-mono tabular-nums">{returnCode}</span>{" "}
                    <span className="font-normal text-muted-foreground">
                      to
                    </span>{" "}
                    <span className="font-mono tabular-nums">
                      {activeFlight.gatewayCode}
                    </span>
                  </div>
                  <span className="truncate font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDateShort(activeFlight.returnDate)}
                    {activeFlight.returnFlightNumber
                      ? ` (${activeFlight.returnFlightNumber})`
                      : ""}
                  </span>
                </>
              ) : (
                <>
                  <div className="text-sm font-bold text-primary">
                    Flexible Check-out
                  </div>
                  <span className="truncate text-xs text-muted-foreground">
                    Return airport transfer optional
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-col justify-between gap-1 rounded-xl border border-border/70 bg-secondary/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-gold-text">
                <CalendarDays className="size-4" aria-hidden="true" />
                <span>Duration &amp; Services</span>
              </div>
              <div className="text-sm font-bold text-primary">
                <span className="font-mono tabular-nums">
                  {activeFlight.durationDays}
                </span>{" "}
                Days /{" "}
                <span className="font-mono tabular-nums">
                  {activeMakkahNights + activeMadinahNights}
                </span>{" "}
                Nights
              </div>
              <span className="truncate text-xs text-muted-foreground">
                {inclusionsSummary}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Main 2-Column Content Grid */}
      <div className="mt-2 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left Story Column */}
        <div className="flex flex-col gap-8 lg:col-span-8">
          {/* A. Flights Card */}
          {!isLandOnly ? (
            <section
              aria-labelledby="flights-card-heading"
              className="rounded-2xl border border-border bg-card p-5 shadow-2xs sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="flights-card-heading"
                  className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
                >
                  Flights
                </h2>
                {activeFlight.batchCode ? (
                  <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-primary">
                    Batch{" "}
                    <span className="font-mono tabular-nums">
                      {maskPublicVendorCode(activeFlight.batchCode) ||
                        activeFlight.batchCode}
                    </span>
                  </span>
                ) : null}
              </div>

              <div className="mt-4 flex flex-col gap-3">
                {/* Outbound Leg */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-secondary/45 p-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <AirlineLogo
                      iataCode={safeAirlineIata}
                      airlineName={shortAirlineName}
                      logoUrl={activeFlight.airlineLogoUrl}
                      size="sm"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-gold-text">
                        Outbound
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {shortAirlineName}
                        {activeFlight.outboundFlightNumber ? (
                          <span className="ml-1.5 font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                            {activeFlight.outboundFlightNumber}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    <div className="flex flex-col">
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {activeFlight.outboundDepartureTime ?? "Confirmed"}{" "}
                        {activeFlight.gatewayCode}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatDateShort(activeFlight.outboundDate)}
                      </span>
                    </div>

                    <ArrowRight
                      className="size-4 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />

                    <div className="flex flex-col">
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {outboundArrival.timeText ?? "Confirmed"} {arrivalCode}
                        {outboundArrival.isNextDay ? " (+1)" : ""}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {arrivalCityLabel}
                      </span>
                    </div>
                  </div>

                  {activeBaggageAllowance ? (
                    <span className="inline-flex items-center gap-1 self-start rounded-lg bg-background px-2.5 py-1 text-xs font-semibold text-primary sm:self-center">
                      <Luggage
                        className="size-3.5 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>{activeBaggageAllowance}</span>
                    </span>
                  ) : null}
                </div>

                {!flightStopInfo.isDirect &&
                (flightStopInfo.outboundLegs.length > 0 ||
                  flightStopInfo.viaCode) ? (
                  <div className="flex flex-col gap-1 rounded-xl border border-gold-border/60 bg-accent/40 px-4 py-2.5 text-xs">
                    <span className="font-semibold text-primary">
                      Connecting Flight Routing ({flightStopInfo.badgeLabel})
                    </span>
                    {flightStopInfo.outboundLegs.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
                        {flightStopInfo.outboundLegs.map((leg, idx) => (
                          <span key={`show-out-${idx}`}>
                            Outbound Leg {idx + 1}:{" "}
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
                    {flightStopInfo.returnLegs.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
                        {flightStopInfo.returnLegs.map((leg, idx) => (
                          <span key={`show-ret-${idx}`}>
                            Return Leg {idx + 1}:{" "}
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

                {/* Return Leg */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-border/70 bg-secondary/45 p-4 sm:flex-row sm:items-center">
                  <div className="flex items-center gap-3">
                    <AirlineLogo
                      iataCode={safeAirlineIata}
                      airlineName={shortAirlineName}
                      logoUrl={activeFlight.airlineLogoUrl}
                      size="sm"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-gold-text">
                        Return
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {shortAirlineName}
                        {activeFlight.returnFlightNumber ? (
                          <span className="ml-1.5 font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                            {activeFlight.returnFlightNumber}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    <div className="flex flex-col">
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {activeFlight.returnDepartureTime ?? "Confirmed"}{" "}
                        {returnCode}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatDateShort(activeFlight.returnDate)}
                      </span>
                    </div>

                    <ArrowRight
                      className="size-4 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />

                    <div className="flex flex-col">
                      <span className="font-mono text-sm font-bold text-primary tabular-nums">
                        {returnArrival.timeText ?? "Confirmed"}{" "}
                        {activeFlight.gatewayCode}
                        {returnArrival.isNextDay ? " (+1)" : ""}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {activeFlight.gatewayCityName}
                      </span>
                    </div>
                  </div>

                  {activeBaggageAllowance ? (
                    <span className="inline-flex items-center gap-1 self-start rounded-lg bg-background px-2.5 py-1 text-xs font-semibold text-primary sm:self-center">
                      <Luggage
                        className="size-3.5 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>{activeBaggageAllowance}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}

          {/* B. Hotels Showcase */}
          <section
            aria-labelledby="hotels-showcase-heading"
            className="flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="hotels-showcase-heading"
                className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
              >
                Hotels
              </h2>

              {activeOptions.length > 1 ? (
                <a
                  href="#reserve-seats"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <span>Compare {activeOptions.length} other hotel pairs</span>
                  <ArrowDown className="size-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>

            <div
              className={cn(
                "grid grid-cols-1 gap-4",
                hasMadinahHotel ? "md:grid-cols-2" : ""
              )}
            >
              {orderedStay.cityOrder.map((cityKey) =>
                cityKey === "makkah" ? (
                  <article
                    key="card-makkah"
                    className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xs"
                  >
                    <SanctuaryHotelBanner
                      city="makkah"
                      hotelName={makkahName}
                      nights={activeMakkahNights}
                      imageUrl={activeOption?.makkahHotelImageUrl}
                      stars={activeOption?.makkahStars}
                    />

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {activeOption?.makkahHotelSlug ? (
                            <Link
                              href={`/hotels/makkah/${encodeURIComponent(activeOption.makkahHotelSlug)}`}
                              className="text-base font-bold text-primary underline decoration-gold-text/45 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                            >
                              {makkahName}
                            </Link>
                          ) : (
                            <h3 className="text-base font-bold text-primary">
                              {makkahName}
                            </h3>
                          )}

                          {activeMakkahOrSimilar ? (
                            <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              or similar
                            </span>
                          ) : null}

                          {activeHotelMealPlanLabel &&
                          activeHotelMealPlanLabel !== "Room Only" ? (
                            <span className="rounded-md border border-gold-border/60 bg-accent/55 px-2 py-0.5 text-xs font-semibold text-primary">
                              {activeHotelMealPlanLabel}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-start gap-2 text-xs text-muted-foreground sm:text-sm">
                          <MapPin
                            className="mt-0.5 size-4 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>
                            {makkahDistanceLabel}
                            {activeOption?.makkahIsShuttle &&
                            !/shuttle/i.test(makkahDistanceLabel)
                              ? " (Dedicated Shuttle)"
                              : ""}
                          </span>
                        </div>

                        {activeOption?.makkahRoad ? (
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {activeOption.makkahRoad}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                        {activeOption?.makkahHotelSlug ? (
                          <Link
                            href={`/hotels/makkah/${encodeURIComponent(activeOption.makkahHotelSlug)}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            <span>View Hotel Profile</span>
                          </Link>
                        ) : null}

                        {makkahMapUrl ? (
                          <a
                            href={makkahMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            <MapPin
                              className="size-3.5 text-gold-text"
                              aria-hidden="true"
                            />
                            <span>Open in Google Maps</span>
                            <ExternalLink
                              className="size-3"
                              aria-hidden="true"
                            />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ) : hasMadinahHotel && madinahName ? (
                  <article
                    key="card-madinah"
                    className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xs"
                  >
                    <SanctuaryHotelBanner
                      city="madinah"
                      hotelName={madinahName}
                      nights={activeMadinahNights}
                      imageUrl={activeOption?.madinahHotelImageUrl}
                      stars={activeOption?.madinahStars}
                    />

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {activeOption?.madinahHotelSlug ? (
                            <Link
                              href={`/hotels/madinah/${encodeURIComponent(activeOption.madinahHotelSlug)}`}
                              className="text-base font-bold text-primary underline decoration-gold-text/45 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                            >
                              {madinahName}
                            </Link>
                          ) : (
                            <h3 className="text-base font-bold text-primary">
                              {madinahName}
                            </h3>
                          )}

                          {activeMadinahOrSimilar ? (
                            <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground">
                              or similar
                            </span>
                          ) : null}

                          {activeHotelMealPlanLabel &&
                          activeHotelMealPlanLabel !== "Room Only" ? (
                            <span className="rounded-md border border-gold-border/60 bg-accent/55 px-2 py-0.5 text-xs font-semibold text-primary">
                              {activeHotelMealPlanLabel}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-start gap-2 text-xs text-muted-foreground sm:text-sm">
                          <MapPin
                            className="mt-0.5 size-4 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>
                            {madinahDistanceLabel}
                            {activeOption?.madinahIsShuttle &&
                            !/shuttle/i.test(madinahDistanceLabel ?? "")
                              ? " (Dedicated Shuttle)"
                              : ""}
                          </span>
                        </div>

                        {activeOption?.madinahRoad ? (
                          <p className="text-xs leading-relaxed text-muted-foreground">
                            {activeOption.madinahRoad}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                        {activeOption?.madinahHotelSlug ? (
                          <Link
                            href={`/hotels/madinah/${encodeURIComponent(activeOption.madinahHotelSlug)}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            <span>View Hotel Profile</span>
                          </Link>
                        ) : null}

                        {madinahMapUrl ? (
                          <a
                            href={madinahMapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                          >
                            <MapPin
                              className="size-3.5 text-gold-text"
                              aria-hidden="true"
                            />
                            <span>Open in Google Maps</span>
                            <ExternalLink
                              className="size-3"
                              aria-hidden="true"
                            />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ) : null
              )}
            </div>

            {activeStayLegs ? (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-gold-border/60 bg-secondary/55 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-primary">
                    Split-Stay Check-In Schedule ({activeStayLegs.length} legs)
                  </h3>
                  <span className="text-xs font-medium text-muted-foreground">
                    Includes mid-trip hotel re-check-in
                  </span>
                </div>
                <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {activeStayLegs.map((leg) => (
                    <li
                      key={`${leg.leg}-${leg.city}-${leg.hotelName}`}
                      className="flex flex-col gap-0.5 rounded-xl border border-border bg-card px-3 py-2.5 text-xs"
                    >
                      <span className="font-semibold text-gold-text tabular-nums">
                        Leg {leg.leg} · {leg.nights}N{" "}
                        {leg.city === "makkah" ? "Makkah" : "Madinah"}
                      </span>
                      <span className="font-semibold text-primary">
                        {formatHotelDisplayName(leg.hotelName)}
                        {leg.orSimilar ? " (or similar)" : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </section>

          {/* C. Inline Family Price Calculator */}
          <section
            id="family-calculator"
            aria-labelledby="family-calculator-heading"
            className="scroll-mt-24 rounded-2xl border border-border bg-card p-5 shadow-2xs sm:p-6"
          >
            <div className="flex flex-col gap-1">
              <h2
                id="family-calculator-heading"
                className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
              >
                Family Price Calculator
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Select room occupancy and party counts for {makkahName}
                {hasMadinahHotel && madinahName ? ` and ${madinahName}` : ""}.
              </p>
            </div>

            {/* Room Occupancy Tier Cards */}
            <div
              role="group"
              aria-label="Room occupancy tiers"
              className={cn(
                "mt-4 grid grid-cols-2 gap-2.5",
                roomTiers.length === 5 ? "sm:grid-cols-5" : "sm:grid-cols-4"
              )}
            >
              {roomTiers.map((tier) => {
                const price = getRoomPrice(activeOption, tier.key)
                const isPriced = price > 0
                const isSelected = selectedRoom === tier.key
                return (
                  <button
                    key={tier.key}
                    type="button"
                    disabled={!isPriced}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectRoom(tier.key)}
                    className={cn(
                      "flex min-h-20 flex-col justify-between gap-1 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-secondary/45 text-primary hover:border-primary/60"
                    )}
                  >
                    <span className="text-xs font-semibold">
                      {tier.fullLabel}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-sm font-bold tabular-nums sm:text-base",
                        isSelected
                          ? "text-gold"
                          : isPriced
                            ? "text-primary"
                            : "text-muted-foreground"
                      )}
                    >
                      {isPriced ? formatPkr(price) : "On Request"}
                    </span>
                    <span
                      className={cn(
                        "text-xs",
                        isSelected
                          ? "text-primary-foreground/80"
                          : "text-muted-foreground"
                      )}
                    >
                      {isPriced ? "per adult" : tier.bedsHint}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Passenger Steppers + Live Itemized Breakdown */}
            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-12">
              <div className="flex flex-col gap-3 md:col-span-5">
                {/* Adults Stepper */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/45 px-3.5 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-primary">
                      Adults
                    </span>
                    <span className="text-xs text-muted-foreground">
                      12+ years
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease adults"
                      disabled={adults <= 1}
                      onClick={() => adjustAdults(-1)}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Minus className="size-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-7 text-center font-mono text-sm font-bold text-primary tabular-nums">
                      {adults}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase adults"
                      disabled={seatedTravellers >= maxSeatedLimit}
                      onClick={() => adjustAdults(1)}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Children Stepper */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/45 px-3.5 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-primary">
                      Children (With Bed)
                    </span>
                    <span className="text-xs text-muted-foreground">
                      2 to 11 yrs, full bed
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease children"
                      disabled={children <= 0}
                      onClick={() => adjustChildren(-1)}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Minus className="size-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-7 text-center font-mono text-sm font-bold text-primary tabular-nums">
                      {children}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase children"
                      disabled={
                        children + effectiveChildrenWithoutBed >= 20 ||
                        seatedTravellers >= maxSeatedLimit
                      }
                      onClick={() => adjustChildren(1)}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {effectiveChildWithoutBedPricePkr > 0 ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/45 px-3.5 py-2.5">
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold text-primary">
                        Children (No Bed)
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {isLandOnly
                          ? "2 to 11 yrs, 0 beds"
                          : "2 to 11 yrs, 0 beds, 1 seat"}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {formatPkr(effectiveChildWithoutBedPricePkr)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Decrease children without bed"
                        disabled={childrenWithoutBed <= 0}
                        onClick={() => adjustChildrenWithoutBed(-1)}
                        className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                      >
                        <Minus className="size-4" aria-hidden="true" />
                      </button>
                      <span className="min-w-7 text-center font-mono text-sm font-bold text-primary tabular-nums">
                        {childrenWithoutBed}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase children without bed"
                        disabled={
                          children + effectiveChildrenWithoutBed >= 20 ||
                          seatedTravellers >= maxSeatedLimit
                        }
                        onClick={() => adjustChildrenWithoutBed(1)}
                        className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Infants Stepper */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-secondary/45 px-3.5 py-2.5">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-primary">
                      Infants
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Under 2 yrs, 0 beds
                    </span>
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {infantUnitPkr > 0
                        ? formatPkr(infantUnitPkr)
                        : "On Request"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease infants"
                      disabled={infants <= 0}
                      onClick={() => adjustInfants(-1)}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Minus className="size-4" aria-hidden="true" />
                    </button>
                    <span className="min-w-7 text-center font-mono text-sm font-bold text-primary tabular-nums">
                      {infants}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase infants"
                      disabled={infants >= adults || infants >= 10}
                      onClick={() => adjustInfants(1)}
                      className="inline-flex size-9 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Live Itemized Breakdown */}
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-secondary/45 p-4 md:col-span-7">
                <div className="flex flex-col gap-2 text-xs sm:text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-muted-foreground">
                      {bedTravellers}{" "}
                      {bedTravellers === 1
                        ? "Adult/Child bed"
                        : "Adult & Child beds"}{" "}
                      x{" "}
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {adultUnitPkr > 0
                          ? formatPkr(adultUnitPkr)
                          : "On Request"}
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-primary tabular-nums">
                      {adultUnitPkr > 0
                        ? formatPkr(bedsSubtotalPkr)
                        : "On Request"}
                    </span>
                  </div>

                  {effectiveChildrenWithoutBed > 0 ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-muted-foreground">
                        {effectiveChildrenWithoutBed}{" "}
                        {effectiveChildrenWithoutBed === 1
                          ? "Child (No Bed)"
                          : "Children (No Bed)"}{" "}
                        x{" "}
                        <span className="font-mono font-semibold text-primary tabular-nums">
                          {formatPkr(effectiveChildWithoutBedPricePkr)}
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {formatPkr(childrenNoBedSubtotalPkr)}
                      </span>
                    </div>
                  ) : null}

                  {infants > 0 ? (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-muted-foreground">
                        {infants} {infants === 1 ? "Infant" : "Infants"} (0
                        beds{isLandOnly ? "" : ", 0 seats"}) x{" "}
                        <span className="font-mono font-semibold text-primary tabular-nums">
                          {infantUnitPkr > 0
                            ? formatPkr(infantUnitPkr)
                            : "On Request"}
                        </span>
                      </span>
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {infantUnitPkr > 0
                          ? formatPkr(infantsSubtotalPkr)
                          : "On Request"}
                      </span>
                    </div>
                  ) : null}

                  {adultUnitPkr > 0 && !roomValidation.valid ? (
                    <p
                      role="alert"
                      className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-medium text-status-warning"
                    >
                      {roomValidation.message ||
                        `${ROOM_LABEL_MAP[selectedRoom]} requires at least ${minBedsForRoom} beds.`}
                    </p>
                  ) : null}

                  {isOverOptionSeats ? (
                    <p
                      role="alert"
                      className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs font-medium text-status-danger"
                    >
                      {seatedTravellers} seated guests exceeds the{" "}
                      {activeSeatsRemaining} seat(s) available for this room
                      option.
                    </p>
                  ) : null}

                  {hasUnpricedInfant ? (
                    <p className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-primary">
                      Infant airline tariff is confirmed on request via our
                      WhatsApp concierge desk.
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-3 border-t border-border pt-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-primary">
                      Estimated Family Total
                    </span>
                    <span className="font-mono text-xl font-bold text-primary tabular-nums">
                      {adultUnitPkr > 0
                        ? formatPkr(estimatedTotalPkr)
                        : "On Request"}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <Button
                      type="button"
                      onClick={handleOpenBookingDrawer}
                      disabled={
                        isSoldOut ||
                        adultUnitPkr <= 0 ||
                        !roomValidation.valid ||
                        isOverOptionSeats
                      }
                      className="min-h-10 flex-1 rounded-xl bg-primary px-3.5 text-xs font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary-hover"
                    >
                      Reserve Online
                    </Button>

                    <a
                      href={quoteWhatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-wa-surface="package_detail_calculator"
                      data-wa-package={activeFlight.slug}
                      data-wa-city={activeFlight.gatewayCode || undefined}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      <MessageCircle
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Share Quote on WhatsApp</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* D. Side-by-Side Included Services & Pilgrimage Notes + Documents Checklist */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Card 1: Included Services & Pilgrimage Notes */}
            <section
              aria-labelledby="inclusions-notes-heading"
              className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-2xs"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className="size-5 shrink-0 text-gold-text"
                  aria-hidden="true"
                />
                <h2
                  id="inclusions-notes-heading"
                  className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl"
                >
                  Included Services &amp; Pilgrimage Notes
                </h2>
              </div>

              {activeDynamicServiceInclusions.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {activeDynamicServiceInclusions.map((inc) => (
                    <span
                      key={inc}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-secondary/70 px-2.5 py-1 text-xs font-semibold text-primary"
                    >
                      <CheckCircle2
                        className="size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <span>{inc}</span>
                    </span>
                  ))}
                </div>
              ) : null}

              <ul className="flex flex-col gap-2.5 text-xs leading-relaxed text-foreground sm:text-sm">
                <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    {orderedStay.startsInMadinah ? (
                      <>
                        <strong className="text-primary">
                          Madinah-First Entry via Madinah (MED):
                        </strong>{" "}
                        This itinerary begins in Madinah al-Munawwarah via
                        Prince Mohammad bin Abdulaziz Airport (MED) before
                        traveling south to Makkah al-Mukarramah.
                      </>
                    ) : (
                      <>
                        <strong className="text-primary">
                          Makkah Entry via Jeddah (JED):
                        </strong>{" "}
                        Makkah has no airport; Makkah-first itineraries arrive
                        at Jeddah (JED) with ground or Haramain rail transfer.
                      </>
                    )}
                  </span>
                </li>

                <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-primary">
                      Infant (&lt;2 yrs) Rule:
                    </strong>{" "}
                    Infants pay only the published infant PKR tariff and occupy{" "}
                    0 hotel beds and 0 vehicle seats.
                  </span>
                </li>

                <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <span>
                    <strong className="text-primary">
                      Room &amp; On Request Tiers:
                    </strong>{" "}
                    Adults and Children count toward room beds. Any unpublished
                    tier displays On Request and can be quoted via WhatsApp.
                  </span>
                </li>
              </ul>

              {activeGiftedInclusions.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gold-text">
                    <Gift className="size-4" aria-hidden="true" />
                    <span>Complimentary Pilgrim Kit:</span>
                  </span>
                  {activeGiftedInclusions.map((gift) => (
                    <span
                      key={gift}
                      className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-primary"
                    >
                      {gift}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>

            {/* Card 2: Documents Checklist */}
            <section
              aria-labelledby="documents-checklist-heading"
              className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-2xs"
            >
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <FileCheck2
                    className="size-5 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                  <h2
                    id="documents-checklist-heading"
                    className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl"
                  >
                    Documents Checklist
                  </h2>
                </div>

                <ul className="flex flex-col gap-2.5 text-xs leading-relaxed text-foreground sm:text-sm">
                  <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>
                      Machine-readable Pakistani passport valid at least 6
                      months beyond your travel date.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>
                      Valid NADRA CNIC copy for adults, or NADRA CRC / B-Form
                      for children.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>
                      Recent passport-size photograph with a clean white
                      background.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 rounded-xl bg-secondary/50 p-3">
                    <CheckCircle2
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span>
                      Saudi Visa Bio smartphone biometric verification prior to
                      visa issuance.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <Link
                  href="/custom-umrah"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
                >
                  <Sparkles className="size-3.5 text-gold" aria-hidden="true" />
                  <span>Customize Dates</span>
                </Link>
                <a
                  href={quoteWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="package_detail_notes"
                  data-wa-package={activeFlight.slug}
                  data-wa-city={activeFlight.gatewayCode || undefined}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  <span>WhatsApp Desk</span>
                </a>
              </div>
            </section>
          </div>
        </div>

        {/* Right Sticky Booking & Summary Rail */}
        <aside
          aria-label="Booking summary and reservation"
          className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:sticky lg:top-24 lg:col-span-4"
        >
          <div className="flex flex-col gap-4">
            {/* Top Price Header */}
            <div className="flex flex-col gap-1 border-b border-border pb-3">
              <span className="text-xs font-semibold text-gold-text">
                Selected Package Rate
              </span>
              <div className="flex flex-wrap items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold text-primary tabular-nums">
                  {adultUnitPkr > 0 ? formatPkr(adultUnitPkr) : "On Request"}
                </span>
                <span className="text-xs text-muted-foreground">
                  per adult ({ROOM_LABEL_MAP[selectedRoom]})
                </span>
              </div>
            </div>

            {/* Compact Selected Hotel Summary Box */}
            <div className="flex flex-col gap-2 rounded-xl bg-secondary/55 p-3 text-xs">
              {orderedStay.cityOrder.map((cityKey) =>
                cityKey === "makkah" ? (
                  <div key="sticky-makkah" className="flex items-start gap-2">
                    <KaabaIcon className="mt-0.5 size-4 shrink-0 text-gold-text" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-primary">
                        <span className="font-mono tabular-nums">
                          {activeMakkahNights}
                        </span>{" "}
                        Nights
                      </span>{" "}
                      <span className="font-semibold text-foreground">
                        {makkahName}
                      </span>
                    </div>
                  </div>
                ) : hasMadinahHotel && madinahName ? (
                  <div key="sticky-madinah" className="flex items-start gap-2">
                    <MadinahDomeIcon className="mt-0.5 size-4 shrink-0 text-gold-text" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-primary">
                        <span className="font-mono tabular-nums">
                          {activeMadinahNights}
                        </span>{" "}
                        Nights
                      </span>{" "}
                      <span className="font-semibold text-foreground">
                        {madinahName}
                      </span>
                    </div>
                  </div>
                ) : null
              )}

              {activeOptions.length > 1 ? (
                <a
                  href="#reserve-seats"
                  className="inline-flex items-center gap-1 self-start font-semibold text-primary underline decoration-gold-text/50 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <span>Change hotels</span>
                  <ArrowDown className="size-3" aria-hidden="true" />
                </a>
              ) : null}
            </div>

            {/* Quick Room Tier Segmented Pills */}
            <div
              role="group"
              aria-label="Quick room tier selector"
              className="grid grid-cols-2 gap-1.5 rounded-xl bg-secondary/55 p-1.5"
            >
              {roomTiers.map((tier) => {
                const price = getRoomPrice(activeOption, tier.key)
                const isPriced = price > 0
                const isSelected = selectedRoom === tier.key
                return (
                  <button
                    key={tier.key}
                    type="button"
                    disabled={!isPriced}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectRoom(tier.key)}
                    className={cn(
                      "min-h-9 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "bg-background text-primary hover:bg-accent"
                    )}
                  >
                    {tier.shortLabel}
                  </button>
                )
              })}
            </div>

            {/* Compact Party Steppers */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/45 px-3 py-2 text-xs">
                <span className="font-semibold text-primary">Adults</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Sticky decrease adults"
                    disabled={adults <= 1}
                    onClick={() => adjustAdults(-1)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-6 text-center font-mono text-xs font-bold text-primary tabular-nums">
                    {adults}
                  </span>
                  <button
                    type="button"
                    aria-label="Sticky increase adults"
                    disabled={adults + children >= maxSeatedLimit}
                    onClick={() => adjustAdults(1)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/45 px-3 py-2 text-xs">
                <span className="font-semibold text-primary">Children</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Sticky decrease children"
                    disabled={children <= 0}
                    onClick={() => adjustChildren(-1)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-6 text-center font-mono text-xs font-bold text-primary tabular-nums">
                    {children}
                  </span>
                  <button
                    type="button"
                    aria-label="Sticky increase children"
                    disabled={
                      children + effectiveChildrenWithoutBed >= 20 ||
                      seatedTravellers >= maxSeatedLimit
                    }
                    onClick={() => adjustChildren(1)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {effectiveChildWithoutBedPricePkr > 0 ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/45 px-3 py-2 text-xs">
                  <span className="font-semibold text-primary">
                    Child (No Bed)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Sticky decrease children without bed"
                      disabled={childrenWithoutBed <= 0}
                      onClick={() => adjustChildrenWithoutBed(-1)}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Minus className="size-3.5" aria-hidden="true" />
                    </button>
                    <span className="min-w-6 text-center font-mono text-xs font-bold text-primary tabular-nums">
                      {childrenWithoutBed}
                    </span>
                    <button
                      type="button"
                      aria-label="Sticky increase children without bed"
                      disabled={
                        children + effectiveChildrenWithoutBed >= 20 ||
                        seatedTravellers >= maxSeatedLimit
                      }
                      onClick={() => adjustChildrenWithoutBed(1)}
                      className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/45 px-3 py-2 text-xs">
                <span className="font-semibold text-primary">Infants</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Sticky decrease infants"
                    disabled={infants <= 0}
                    onClick={() => adjustInfants(-1)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <Minus className="size-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-6 text-center font-mono text-xs font-bold text-primary tabular-nums">
                    {infants}
                  </span>
                  <button
                    type="button"
                    aria-label="Sticky increase infants"
                    disabled={infants >= adults || infants >= 10}
                    onClick={() => adjustInfants(1)}
                    className="inline-flex size-8 items-center justify-center rounded-lg border border-border bg-background text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* Highlighted Estimated Total */}
            <div className="flex items-center justify-between gap-2 rounded-xl border border-gold-border/55 bg-accent/55 px-3.5 py-2.5">
              <span className="text-xs font-semibold text-primary">
                Estimated Total
              </span>
              <span className="font-mono text-lg font-bold text-primary tabular-nums">
                {adultUnitPkr > 0 ? formatPkr(estimatedTotalPkr) : "On Request"}
              </span>
            </div>

            {/* Sticky Booking Actions */}
            {adultUnitPkr > 0 && !roomValidation.valid ? (
              <p
                role="alert"
                className="rounded-lg border border-status-warning-border bg-status-warning-bg px-3 py-2 text-xs font-medium text-status-warning"
              >
                {roomValidation.message}
              </p>
            ) : null}
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                onClick={handleOpenBookingDrawer}
                disabled={
                  isSoldOut ||
                  adultUnitPkr <= 0 ||
                  !roomValidation.valid ||
                  isOverOptionSeats
                }
                className="min-h-11 w-full rounded-xl bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                {isSoldOut ? "Batch Sold Out" : "Reserve Package Online"}
              </Button>

              <a
                href={quoteWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="package_detail_sticky"
                data-wa-package={activeFlight.slug}
                data-wa-city={activeFlight.gatewayCode || undefined}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:text-sm"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                <span>Chat on WhatsApp</span>
              </a>
            </div>

            {/* Askari 10 Phone + Custom Builder Footer */}
            <div className="flex flex-col gap-2 border-t border-border pt-3 text-xs">
              <a
                href={telHref}
                className="inline-flex items-center gap-1.5 font-semibold text-primary transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <Phone className="size-3.5 text-gold-text" aria-hidden="true" />
                <span>Askari 10 Lahore Desk:</span>
                <span className="font-mono tabular-nums">{phoneDisplay}</span>
              </a>

              <Link
                href="/custom-umrah"
                className="inline-flex items-center gap-1 font-semibold text-primary underline decoration-gold-text/50 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                <span>Need flexible dates? Plan Custom Umrah</span>
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
