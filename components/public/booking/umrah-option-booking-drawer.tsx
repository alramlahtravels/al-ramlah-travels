"use client"

import * as React from "react"
import { useMemo, useState } from "react"
import Link from "next/link"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileUp,
  Gift,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Search,
  Star,
} from "lucide-react"
import {
  createInstantCatalogBookingAction,
  type InstantCatalogBookingResult,
} from "@/app/actions/public-booking"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import { AirlineLogo } from "@/components/public/airline-logo"
import {
  formatPkr,
  getTodayPktIso,
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  formatHotelMealPlanLabel,
  resolveInitialUmrahRoomAndAdults,
  resolveOrderedHaramainStayDisplay,
  snapAdultsForUmrahRoomTier,
} from "@/components/seo/umrah-pricing-helpers"
import {
  KaabaIcon,
  MadinahDomeIcon,
  SanctuaryHotelThumb,
} from "@/components/public/umrah/haramain-sanctuary-icons"
import { formatWeekdayShortDate } from "@/lib/domain/date-formatters"
import { sanitizeGoogleMapsUrl } from "@/lib/domain/hotel-canonical"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { MIN_HOTEL_BEDS_BY_ROOM_TYPE } from "@/lib/domain/vendor-sync"
import { readStoredAttribution } from "@/lib/seo/utm"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  PublicTierWinnerAttributionDto,
  UmrahRoomOccupancyKey,
} from "@/lib/umrah/flight-matrix-engine"
import {
  formatAirlineShortName,
  formatHotelDisplayName,
  formatPublicHotelDistanceLabel,
  maskPublicVendorCode,
} from "@/lib/umrah/display-formatters"
import {
  resolveWholeRoomMultipleValidation,
  type PublicFlightHotelStayLegDto,
} from "@/lib/umrah/vendor-winner-comparator"
import { cn } from "@/lib/utils"

export interface UmrahOptionBookingDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  flight: PublicFlightGroupCardDto | null
  option: PublicFlightHotelOptionDto | null
  initialRoomType?: UmrahRoomOccupancyKey
  initialPassengers?: {
    adults?: number
    children?: number
    childrenWithoutBed?: number
    infants?: number
  }
  agencyWhatsapp?: string
}

interface RoomTierConfig {
  key: UmrahRoomOccupancyKey
  label: string
  bedsLabel: string
  pricePkr: number
}

const ROOM_TIER_META: ReadonlyArray<{
  key: UmrahRoomOccupancyKey
  label: string
  bedsLabel: string
}> = [
  { key: "sharing", label: "Sharing", bedsLabel: "Shared Bed" },
  { key: "quint", label: "Quint", bedsLabel: "5-Bed Room" },
  { key: "quad", label: "Quad", bedsLabel: "4-Bed Room" },
  { key: "triple", label: "Triple", bedsLabel: "3-Bed Room" },
  { key: "double", label: "Double", bedsLabel: "2-Bed Room" },
]

function sanitizeDrawerAirlineIata(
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

interface DrawerHotelSummaryProps {
  city: "makkah" | "madinah"
  cityLabel: "Makkah" | "Madinah"
  hotelName: string
  nights: number
  stars: number | null
  distanceLabel: string | null
  hotelSlug?: string | null
  hotelImageUrl?: string | null
  googleMapsUrl?: string | null
  orSimilar?: boolean
}

function DrawerHotelSummary({
  city,
  cityLabel,
  hotelName,
  nights,
  stars,
  distanceLabel,
  hotelSlug,
  hotelImageUrl,
  googleMapsUrl,
  orSimilar,
}: DrawerHotelSummaryProps): React.ReactElement {
  const safeMapUrl = sanitizeGoogleMapsUrl(googleMapsUrl)
  const cleanSlug = hotelSlug?.trim()
  const cleanDistanceLabel = formatPublicHotelDistanceLabel(distanceLabel)

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 font-semibold text-primary">
        {city === "makkah" ? (
          <KaabaIcon className="size-4 text-gold-text" aria-hidden="true" />
        ) : (
          <MadinahDomeIcon
            className="size-4 text-gold-text"
            aria-hidden="true"
          />
        )}
        <span>{cityLabel}</span>
        <span className="font-mono text-muted-foreground tabular-nums">
          ({nights}N)
        </span>
      </div>
      <div className="flex items-start gap-2.5">
        <SanctuaryHotelThumb
          city={city}
          hotelName={hotelName}
          imageUrl={hotelImageUrl}
        />
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {cleanSlug ? (
              <Link
                href={`/hotels/${city}/${encodeURIComponent(cleanSlug)}`}
                className="inline-flex min-h-6 items-center font-semibold text-primary underline decoration-gold-text/45 underline-offset-2 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              >
                {hotelName}
              </Link>
            ) : (
              <span className="font-semibold text-foreground">{hotelName}</span>
            )}
            {orSimilar ? (
              <span className="rounded bg-card px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                or similar
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
            {stars ? (
              <span className="inline-flex items-center gap-0.5 font-mono text-gold-text tabular-nums">
                <Star className="size-3 fill-current" aria-hidden="true" />
                {stars}
              </span>
            ) : null}
            {cleanDistanceLabel ? <span>{cleanDistanceLabel}</span> : null}
            {safeMapUrl ? (
              <a
                href={safeMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Map — Open ${hotelName} on Google Maps`}
                className="inline-flex min-h-6 items-center gap-0.5 rounded px-1 font-semibold text-primary transition-colors hover:bg-card hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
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
    </div>
  )
}

function createSubmissionId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `uopt_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`
  }
  return `uopt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

function getOptionTiers(
  option: PublicFlightHotelOptionDto | null
): RoomTierConfig[] {
  if (!option) {
    return ROOM_TIER_META.map((m) => ({ ...m, pricePkr: 0 }))
  }
  const map: Record<UmrahRoomOccupancyKey, number> = {
    sharing: option.sharingPricePkr,
    quint: option.quintPricePkr,
    quad: option.quadPricePkr,
    triple: option.triplePricePkr,
    double: option.doublePricePkr,
  }
  return ROOM_TIER_META.map((m) => {
    const winnerPrice = option.tierWinners?.[m.key]?.retailPkr
    const rawPrice =
      typeof winnerPrice === "number" && winnerPrice > 0
        ? winnerPrice
        : (map[m.key] ?? 0)
    return {
      ...m,
      pricePkr: Math.max(0, Math.round(rawPrice)),
    }
  })
}

function formatSplitStayLabel(
  stays: ReadonlyArray<PublicFlightHotelStayLegDto> | undefined
): string | null {
  if (!stays || stays.length <= 2) return null
  return `Split Stay · ${stays
    .map(
      (leg) => `${leg.nights}N ${leg.city === "makkah" ? "Makkah" : "Madinah"}`
    )
    .join(" → ")}`
}

function resolveDefaultRoomTier(
  tiers: ReadonlyArray<RoomTierConfig>,
  preferred?: UmrahRoomOccupancyKey,
  defaultAdults?: number
): UmrahRoomOccupancyKey {
  if (preferred) {
    const found = tiers.find((t) => t.key === preferred && t.pricePkr > 0)
    if (found) return found.key
  }
  if (defaultAdults === 1) {
    const sharing = tiers.find((t) => t.key === "sharing" && t.pricePkr > 0)
    if (sharing) return sharing.key
  }
  const cheapest = tiers
    .filter((t) => t.pricePkr > 0)
    .sort((a, b) => a.pricePkr - b.pricePkr)[0]
  return cheapest?.key ?? preferred ?? "quad"
}

const umrahOptionBookingFormSchema = z
  .object({
    roomType: z.enum(["sharing", "quint", "quad", "triple", "double"]),
    adults: z.number().int().min(1).max(30),
    children: z.number().int().min(0).max(20),
    childrenWithoutBed: z.number().int().min(0).max(20),
    infants: z.number().int().min(0).max(10),
    preferredArrivalDate: z
      .string()
      .trim()
      .refine(
        (v) => v.length === 0 || /^\d{4}-\d{2}-\d{2}$/.test(v),
        "Select a valid arrival date (YYYY-MM-DD)."
      ),
    ownFlightDetails: z
      .string()
      .max(300, "Own-flight details must be 300 characters or fewer."),
    customerName: z
      .string()
      .trim()
      .min(2, "Full name is required (at least 2 characters).")
      .max(120, "Full name must not exceed 120 characters."),
    customerCity: z
      .string()
      .trim()
      .min(2, "City is required.")
      .max(100, "City cannot exceed 100 characters."),
    customerPhone: z
      .string()
      .trim()
      .refine((val) => normalizePublicPhone(vOrEmpty(val)) !== null, {
        message: "Enter a valid Pakistani or international phone number.",
      }),
    sameAsPhone: z.boolean(),
    customerWhatsapp: z.string().trim(),
    customerEmail: z
      .string()
      .trim()
      .refine(
        (v) => v.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        "Enter a valid email address or leave blank."
      ),
    specialRequests: z
      .string()
      .max(1500, "Special requests must be 1,500 characters or fewer."),
    honeypot: z.string(),
  })
  .superRefine((val, ctx) => {
    const effectiveWa = val.sameAsPhone
      ? val.customerPhone
      : val.customerWhatsapp
    if (normalizePublicPhone(effectiveWa) === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [val.sameAsPhone ? "customerPhone" : "customerWhatsapp"],
        message: "Enter a valid WhatsApp number.",
      })
    }
    if (val.infants > val.adults) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["infants"],
        message: "Number of infants cannot exceed accompanying adults.",
      })
    }
    if (val.children + val.childrenWithoutBed > 20) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["childrenWithoutBed"],
        message: "Total children (with and without bed) cannot exceed 20.",
      })
    }
    const minBeds = MIN_HOTEL_BEDS_BY_ROOM_TYPE[val.roomType]
    if (val.adults + val.children < minBeds) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["roomType"],
        message: `Requires at least ${minBeds} bed-occupying travellers.`,
      })
    }
  })

function vOrEmpty(value: string): string {
  return value
}

type UmrahOptionBookingFormValues = z.infer<typeof umrahOptionBookingFormSchema>

interface SharedContactDraft {
  customerName: string
  setCustomerName: React.Dispatch<React.SetStateAction<string>>
  customerPhone: string
  setCustomerPhone: React.Dispatch<React.SetStateAction<string>>
  sameAsPhone: boolean
  setSameAsPhone: React.Dispatch<React.SetStateAction<boolean>>
  customerWhatsapp: string
  setCustomerWhatsapp: React.Dispatch<React.SetStateAction<string>>
  customerCity: string
  setCustomerCity: React.Dispatch<React.SetStateAction<string>>
  customerEmail: string
  setCustomerEmail: React.Dispatch<React.SetStateAction<string>>
  specialRequests: string
  setSpecialRequests: React.Dispatch<React.SetStateAction<string>>
  honeypot: string
  setHoneypot: React.Dispatch<React.SetStateAction<string>>
}

export function UmrahOptionBookingDrawer({
  open,
  onOpenChange,
  flight,
  option,
  initialRoomType,
  initialPassengers,
  agencyWhatsapp = DEFAULT_COMPANY_INFO.primaryWhatsapp,
}: UmrahOptionBookingDrawerProps): React.ReactElement {
  const [customerName, setCustomerName] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [sameAsPhone, setSameAsPhone] = useState(true)
  const [customerWhatsapp, setCustomerWhatsapp] = useState("")
  const [customerCity, setCustomerCity] = useState("Lahore")
  const [customerEmail, setCustomerEmail] = useState("")
  const [specialRequests, setSpecialRequests] = useState("")
  const [honeypot, setHoneypot] = useState("")

  const formResetKey = `${open ? "1" : "0"}:${option?.sourcePackageId ?? flight?.packageId ?? ""}:${option?.sourceDepartureId ?? flight?.departureId ?? ""}:${option?.optionCode ?? ""}:${initialRoomType ?? ""}:${initialPassengers?.adults ?? ""}:${initialPassengers?.children ?? ""}:${initialPassengers?.childrenWithoutBed ?? ""}:${initialPassengers?.infants ?? ""}`

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto overscroll-contain border-l border-border bg-card p-0 data-[side=right]:sm:max-w-lg"
      >
        {!flight || !option ? (
          <div className="p-6 text-sm text-muted-foreground">
            Select a hotel combination to continue booking.
          </div>
        ) : (
          <UmrahOptionBookingForm
            key={formResetKey}
            flight={flight}
            option={option}
            initialRoomType={initialRoomType}
            initialPassengers={initialPassengers}
            agencyWhatsapp={agencyWhatsapp}
            contact={{
              customerName,
              setCustomerName,
              customerPhone,
              setCustomerPhone,
              sameAsPhone,
              setSameAsPhone,
              customerWhatsapp,
              setCustomerWhatsapp,
              customerCity,
              setCustomerCity,
              customerEmail,
              setCustomerEmail,
              specialRequests,
              setSpecialRequests,
              honeypot,
              setHoneypot,
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

interface UmrahOptionBookingFormProps {
  flight: PublicFlightGroupCardDto
  option: PublicFlightHotelOptionDto
  initialRoomType?: UmrahRoomOccupancyKey
  initialPassengers?: {
    adults?: number
    children?: number
    childrenWithoutBed?: number
    infants?: number
  }
  agencyWhatsapp: string
  contact: SharedContactDraft
}

function UmrahOptionBookingForm({
  flight,
  option,
  initialRoomType,
  initialPassengers,
  agencyWhatsapp,
  contact,
}: UmrahOptionBookingFormProps): React.ReactElement {
  const queryClient = useSafeQueryClient()
  const tiers = useMemo(() => getOptionTiers(option), [option])

  const initialOptionSeats = option.seatsRemaining ?? flight.seatsRemaining
  const defaultAdults =
    flight.packageMode === "with_flight" && initialOptionSeats === 1 ? 1 : 2
  const hasInitialPassengers = Boolean(
    initialPassengers &&
    (initialPassengers.adults !== undefined ||
      initialPassengers.children !== undefined ||
      initialPassengers.childrenWithoutBed !== undefined ||
      initialPassengers.infants !== undefined)
  )
  const rawPreferredAdults =
    typeof initialPassengers?.adults === "number" &&
    Number.isFinite(initialPassengers.adults)
      ? Math.trunc(initialPassengers.adults)
      : defaultAdults
  const initialChildren = hasInitialPassengers
    ? Math.max(
        0,
        Math.min(
          20,
          typeof initialPassengers?.children === "number" &&
            Number.isFinite(initialPassengers.children)
            ? Math.trunc(initialPassengers.children)
            : 0
        )
      )
    : 0
  const initialChildrenWithoutBed = hasInitialPassengers
    ? Math.max(
        0,
        Math.min(
          20 - initialChildren,
          typeof initialPassengers?.childrenWithoutBed === "number" &&
            Number.isFinite(initialPassengers.childrenWithoutBed)
            ? Math.trunc(initialPassengers.childrenWithoutBed)
            : 0
        )
      )
    : 0
  const preResolvedRoom = resolveDefaultRoomTier(
    tiers,
    initialRoomType,
    hasInitialPassengers ? rawPreferredAdults : defaultAdults
  )
  const initialRulesForRoom =
    option.tierWinners?.[preResolvedRoom]?.roomOccupancyRules ??
    option.roomOccupancyRules
  const hasExplicitInitialAdults =
    typeof initialPassengers?.adults === "number" &&
    Number.isFinite(initialPassengers.adults)
  const { roomType: resolvedRoom, adults: smartInitialAdults } =
    resolveInitialUmrahRoomAndAdults({
      tiers: tiers.map((t) => ({ key: t.key, price: t.pricePkr })),
      preferredRoomType: preResolvedRoom,
      preferredAdults: hasExplicitInitialAdults
        ? rawPreferredAdults
        : defaultAdults,
      childrenWithBed: initialChildren,
      roomOccupancyRules: initialRulesForRoom,
      maxSeats:
        flight.packageMode === "with_flight" && initialOptionSeats > 0
          ? initialOptionSeats
          : null,
    })
  const initialAdults = hasExplicitInitialAdults
    ? Math.max(1, Math.min(20, rawPreferredAdults))
    : smartInitialAdults
  const initialInfants = hasInitialPassengers
    ? Math.max(
        0,
        Math.min(
          10,
          initialAdults,
          typeof initialPassengers?.infants === "number" &&
            Number.isFinite(initialPassengers.infants)
            ? Math.trunc(initialPassengers.infants)
            : 0
        )
      )
    : 0

  const form = useForm<UmrahOptionBookingFormValues>({
    resolver: zodResolver(umrahOptionBookingFormSchema),
    defaultValues: {
      roomType: resolvedRoom,
      adults: initialAdults,
      children: initialChildren,
      childrenWithoutBed: initialChildrenWithoutBed,
      infants: initialInfants,
      preferredArrivalDate: "",
      ownFlightDetails: "",
      customerName: contact.customerName,
      customerPhone: contact.customerPhone,
      sameAsPhone: contact.sameAsPhone,
      customerWhatsapp: contact.customerWhatsapp,
      customerCity: contact.customerCity,
      customerEmail: contact.customerEmail,
      specialRequests: contact.specialRequests,
      honeypot: contact.honeypot,
    },
  })

  const [submissionId, setSubmissionId] = useState<string>(() =>
    createSubmissionId()
  )
  const [serverError, setServerError] = useState<string | null>(null)
  const [copiedRef, setCopiedRef] = useState(false)
  const [confirmation, setConfirmation] =
    useState<InstantCatalogBookingResult | null>(null)

  const roomType = useWatch({ control: form.control, name: "roomType" })
  const adults = useWatch({ control: form.control, name: "adults" })
  const children = useWatch({ control: form.control, name: "children" })
  const childrenWithoutBed = useWatch({
    control: form.control,
    name: "childrenWithoutBed",
  })
  const infants = useWatch({ control: form.control, name: "infants" })
  const sameAsPhone = useWatch({ control: form.control, name: "sameAsPhone" })

  const activeTier = tiers.find((t) => t.key === roomType) ?? tiers[2]!
  const activeTierWinner: PublicTierWinnerAttributionDto | null =
    option.tierWinners?.[roomType] ?? null
  const sharingTier = tiers.find((t) => t.key === "sharing")
  const hasBookableTier = tiers.some((t) => t.pricePkr > 0)
  const isTierBookable = activeTier.pricePkr > 0
  const isLandOnly = flight.packageMode === "land_only"
  const seatsRemaining =
    activeTierWinner?.seatsRemaining ??
    option.seatsRemaining ??
    flight.seatsRemaining

  React.useEffect(() => {
    trackPublicEvent("booking_drawer_opened", {
      booking_source: "umrah_package",
      package_slug: flight.slug,
      room_type: activeTier.key,
      retail_price_pkr: activeTier.pricePkr,
    })
    // Fire once per mounted drawer session (`flight.packageId` + `option.optionCode`)
  }, [flight.slug, option.optionCode, activeTier.key, activeTier.pricePkr])
  const isSoldOut = Boolean(
    !isLandOnly &&
      (activeTierWinner
        ? activeTierWinner.seatsRemaining <= 0
        : seatsRemaining <= 0 || flight.departureStatus === "sold_out")
  )

  const effectiveRoomOccupancyRules =
    activeTierWinner?.roomOccupancyRules ?? option.roomOccupancyRules
  const effectiveChildWithoutBedPricePkr =
    activeTierWinner?.childWithoutBedPricePkr ??
    option.childWithoutBedPricePkr
  const effectiveInfantPricePkr =
    activeTierWinner?.infantPricePkr ??
    option.infantPricePkr ??
    flight.infantPricePkr ??
    0

  const childWithoutBedUnitPkr = Math.max(
    0,
    Math.round(effectiveChildWithoutBedPricePkr ?? 0)
  )
  const effectiveChildrenWithoutBed =
    childWithoutBedUnitPkr > 0 ? childrenWithoutBed : 0

  const hotelBedCount = adults + children
  const bedAndSeatCount = adults + children + effectiveChildrenWithoutBed
  const isOverCapacity = Boolean(
    !isLandOnly && bedAndSeatCount > seatsRemaining
  )

  const minBedsForRoom = MIN_HOTEL_BEDS_BY_ROOM_TYPE[roomType]
  const roomValidation = resolveWholeRoomMultipleValidation(
    roomType,
    hotelBedCount,
    effectiveRoomOccupancyRules
  )
  const isUnderMinRoomOccupancy =
    isTierBookable && hotelBedCount < minBedsForRoom
  const isInvalidRoomMultiple =
    isTierBookable && !isUnderMinRoomOccupancy && !roomValidation.valid
  const canSwitchToSharing = Boolean(
    sharingTier && sharingTier.pricePkr > 0 && roomType !== "sharing"
  )
  const targetAdultsForMinBeds = Math.max(1, minBedsForRoom - children)
  const canBumpToMinBeds =
    isLandOnly ||
    targetAdultsForMinBeds + children + effectiveChildrenWithoutBed <=
      seatsRemaining

  const infantUnitPkr = Math.max(0, effectiveInfantPricePkr)
  const hasUnpricedInfant = infants > 0 && infantUnitPkr <= 0
  const bedsSubtotalPkr = isTierBookable
    ? hotelBedCount * activeTier.pricePkr
    : 0
  const childrenNoBedSubtotalPkr =
    effectiveChildrenWithoutBed * childWithoutBedUnitPkr
  const infantsSubtotalPkr = infants * Math.max(0, infantUnitPkr)
  const totalAgreedPkr = isTierBookable
    ? bedsSubtotalPkr + childrenNoBedSubtotalPkr + infantsSubtotalPkr
    : 0

  const maxSeatedLimit = !isLandOnly
    ? Math.max(1, Math.min(30, seatsRemaining))
    : 30

  function adjustAdults(delta: number) {
    const next = Math.max(
      1,
      Math.min(
        maxSeatedLimit - children - effectiveChildrenWithoutBed,
        adults + delta
      )
    )
    form.setValue("adults", next, { shouldValidate: true })
    if (infants > next) {
      form.setValue("infants", next, { shouldValidate: true })
    }
    setSubmissionId(createSubmissionId())
  }

  function adjustChildren(delta: number) {
    const next = Math.max(
      0,
      Math.min(
        20 - effectiveChildrenWithoutBed,
        maxSeatedLimit - adults - effectiveChildrenWithoutBed,
        children + delta
      )
    )
    form.setValue("children", next, { shouldValidate: true })
    setSubmissionId(createSubmissionId())
  }

  function adjustChildrenWithoutBed(delta: number) {
    if (childWithoutBedUnitPkr <= 0) return
    const next = Math.max(
      0,
      Math.min(
        20 - children,
        maxSeatedLimit - adults - children,
        childrenWithoutBed + delta
      )
    )
    form.setValue("childrenWithoutBed", next, { shouldValidate: true })
    setSubmissionId(createSubmissionId())
  }

  function adjustInfants(delta: number) {
    const next = Math.max(0, Math.min(10, adults, infants + delta))
    form.setValue("infants", next, { shouldValidate: true })
    setSubmissionId(createSubmissionId())
  }

  async function handleCopyReference(refCode: string) {
    if (typeof navigator === "undefined" || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(refCode)
      setCopiedRef(true)
      toast.add({
        title: "Reference copied",
        description: `${refCode} copied to clipboard.`,
        type: "success",
      })
      window.setTimeout(() => setCopiedRef(false), 2000)
    } catch {
      setCopiedRef(false)
    }
  }

  const targetPackageId =
    activeTierWinner?.sourcePackageId ??
    option.sourcePackageId ??
    flight.packageId
  const targetDepartureId = activeTierWinner
    ? activeTierWinner.sourceDepartureId
    : option.sourcePackageId && option.sourcePackageId !== flight.packageId
      ? (option.sourceDepartureId ?? null)
      : (option.sourceDepartureId ?? flight.departureId)
  const targetOptionCode = activeTierWinner?.optionCode ?? option.optionCode

  const bookingMutation = useMutation(
    {
      mutationFn: async (values: UmrahOptionBookingFormValues) => {
        const effectiveWa = values.sameAsPhone
          ? values.customerPhone
          : values.customerWhatsapp
        const attribution = readStoredAttribution()
        return createInstantCatalogBookingAction({
          kind: "umrah_package",
          packageId: targetPackageId,
          departureId: targetDepartureId,
          optionCode: targetOptionCode,
          roomType: values.roomType,
          adults: values.adults,
          children: values.children,
          childrenWithoutBed:
            childWithoutBedUnitPkr > 0 ? values.childrenWithoutBed : 0,
          infants: values.infants,
          ...(isLandOnly
            ? {
                preferredArrivalDate:
                  values.preferredArrivalDate.trim() || null,
                ownFlightDetails: values.ownFlightDetails.trim() || null,
              }
            : {}),
          customerName: values.customerName.trim(),
          customerPhone: values.customerPhone.trim(),
          customerWhatsapp: effectiveWa.trim(),
          customerCity: values.customerCity.trim(),
          customerEmail: values.customerEmail.trim() || undefined,
          specialRequests: values.specialRequests.trim() || undefined,
          clientSubmissionId: submissionId,
          honeypot: values.honeypot,
          ...attribution,
        })
      },
      onSuccess: (res) => {
        if (!res.success || !res.referenceNumber) {
          const message =
            res.error ??
            "Unable to submit reservation. Please review your details and try again."
          setServerError(message)
          if (res.fieldErrors) {
            for (const [key, msg] of Object.entries(res.fieldErrors)) {
              if (
                key === "customerName" ||
                key === "customerPhone" ||
                key === "customerWhatsapp" ||
                key === "customerCity" ||
                key === "customerEmail" ||
                key === "specialRequests" ||
                key === "childrenWithoutBed" ||
                key === "roomType"
              ) {
                form.setError(key, { message: msg })
              }
            }
          }
          toast.add({
            title: "Could not complete booking",
            description: message,
            type: "error",
          })
          return
        }

        setServerError(null)
        const submittedValues = form.getValues()
        trackPublicEvent("booking_submitted", {
          booking_source: "umrah_package",
          package_slug: flight.slug,
          room_type: submittedValues.roomType,
          adults: submittedValues.adults,
          children:
            submittedValues.children +
            (childWithoutBedUnitPkr > 0
              ? submittedValues.childrenWithoutBed
              : 0),
          infants: submittedValues.infants,
          agreed_total_pkr: res.agreedTotalPkr ?? 0,
        })
        setConfirmation(res)
        toast.add({
          title: "Umrah Booking Hold Created",
          description: `Reference ${res.referenceNumber} has been logged with our desk.`,
          type: "success",
        })
      },
      onError: (err) => {
        const message =
          err instanceof Error
            ? err.message
            : "Network error submitting booking. Please retry."
        setServerError(message)
        toast.add({
          title: "Network error",
          description: message,
          type: "error",
        })
      },
    },
    queryClient
  )

  const onSubmit = form.handleSubmit((values) => {
    if (
      bookingMutation.isPending ||
      isSoldOut ||
      isOverCapacity ||
      !roomValidation.valid ||
      !isTierBookable
    ) {
      return
    }
    setServerError(null)
    bookingMutation.mutate(values)
  })

  const makkahHotelLabel = formatHotelDisplayName(option.makkahHotelName)
  const madinahHotelLabel = option.madinahHotelName
    ? formatHotelDisplayName(option.madinahHotelName)
    : ""
  const shortAirline = formatAirlineShortName(
    flight.airlineName,
    flight.airlineIataCode
  )
  const safeAirlineIata = sanitizeDrawerAirlineIata(
    flight.airlineIataCode,
    shortAirline
  )
  const drawerIncludesVisa =
    activeTierWinner?.includesVisa ?? option.includesVisa ?? flight.includesVisa
  const drawerIncludesTransport =
    activeTierWinner?.includesTransport ??
    option.includesTransport ??
    flight.includesTransport
  const drawerIncludesZiyarat =
    activeTierWinner?.includesZiyarat ??
    option.includesZiyarat ??
    flight.includesZiyarat
  const drawerMealIncluded =
    activeTierWinner?.mealIncluded !== undefined
      ? activeTierWinner.mealIncluded
      : option.mealIncluded !== undefined
        ? option.mealIncluded
        : null
  const drawerMakkahOrSimilar =
    activeTierWinner?.makkahOrSimilar !== undefined
      ? activeTierWinner.makkahOrSimilar
      : (option.makkahOrSimilar ?? option.orSimilar)
  const drawerMadinahOrSimilar =
    activeTierWinner?.madinahOrSimilar !== undefined
      ? activeTierWinner.madinahOrSimilar
      : (option.madinahOrSimilar ?? option.orSimilar)
  const drawerHotelMealPlanRaw =
    activeTierWinner?.hotelMealPlan !== undefined
      ? activeTierWinner.hotelMealPlan
      : (option.hotelMealPlan ?? null)
  const drawerHotelMealPlanLabel = drawerHotelMealPlanRaw
    ? formatHotelMealPlanLabel(drawerHotelMealPlanRaw)
    : null
  const drawerBaggageAllowance =
    activeTierWinner?.baggageAllowance ??
    option.baggageAllowance ??
    flight.baggageAllowance
  const drawerServiceInclusions = [
    drawerIncludesVisa ? "Saudi E-Visa" : null,
    drawerIncludesTransport ? "Ground Transfers" : null,
    drawerIncludesZiyarat ? "Ziyarat" : null,
    drawerHotelMealPlanLabel && drawerHotelMealPlanLabel !== "Room Only"
      ? `Hotel: ${drawerHotelMealPlanLabel}`
      : null,
    !isLandOnly
      ? drawerMealIncluded === true
        ? "In-Flight Meal"
        : drawerMealIncluded === false
          ? "No Meal Included"
          : null
      : null,
  ].filter((item): item is string => Boolean(item))
  const flightStopInfo = formatFlightStopSummary({
    isDirect: flight.isDirect,
    stopsCount: flight.stopsCount,
    viaAirportCode: flight.viaAirportCode,
    segments: flight.segments,
  })
  const orderedStay = resolveOrderedHaramainStayDisplay({
    arrivalAirportCode: flight.arrivalAirportCode,
    citySequence: flight.citySequence,
    stays: option.stays,
    makkahNights: option.makkahNights,
    madinahNights: option.madinahNights,
    packageMode: flight.packageMode,
  })
  const todayPktIso = useMemo(() => getTodayPktIso(), [])
  const rawDrawerGifts =
    activeTierWinner?.giftedInclusions !== undefined
      ? activeTierWinner.giftedInclusions
      : option.giftedInclusions !== undefined
        ? option.giftedInclusions
        : (flight.giftedInclusions ?? [])
  const drawerGiftedInclusions = rawDrawerGifts
    .map((item) => item.trim())
    .filter(Boolean)
  const splitStaySummary = formatSplitStayLabel(option.stays)
  const splitStayLegs =
    option.stays && option.stays.length > 2 ? option.stays : null

  const inquiryWhatsappHref = useMemo(() => {
    const hotelLabel = madinahHotelLabel
      ? `${makkahHotelLabel} & ${madinahHotelLabel}`
      : makkahHotelLabel
    const maskedBatch = maskPublicVendorCode(flight.batchCode) || flight.slug
    const compactRef = [maskedBatch, targetOptionCode, roomType]
      .filter(Boolean)
      .join(" / ")
    return toWaMeUrl(
      agencyWhatsapp,
      `Assalam-o-Alaikum Al Ramlah Travels! I would like a live PKR rate for ${flight.title} (${hotelLabel}, ${activeTier.label} tier) for ${adults} Adults, ${children} Children, ${infants} Infants. [Ref: ${compactRef}]`
    )
  }, [
    agencyWhatsapp,
    flight.batchCode,
    flight.slug,
    flight.title,
    makkahHotelLabel,
    madinahHotelLabel,
    activeTier.label,
    adults,
    children,
    infants,
    roomType,
    targetOptionCode,
  ])

  return (
    <>
      {confirmation && confirmation.success && confirmation.referenceNumber ? (
        <div className="flex flex-col gap-5 p-6">
          <SheetHeader className="border-b border-border p-0 pb-4 text-left">
            <div className="flex items-center gap-2.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-status-success-bg text-status-success">
                <CheckCircle2 className="size-5" aria-hidden="true" />
              </span>
              <div>
                <SheetTitle className="text-xl font-bold tracking-[-0.02em] text-primary">
                  Booking Confirmed
                </SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground">
                  {confirmation.documentPortalPath
                    ? "Soft hold created. Upload passports or verify on WhatsApp."
                    : "Provisional booking logged. Track deposit instructions or confirm on WhatsApp."}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="flex flex-col gap-3 rounded-2xl border border-gold-border bg-secondary/70 p-4">
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div>
                <span className="block text-xs font-medium text-muted-foreground">
                  Booking Reference
                </span>
                <span className="font-mono text-lg font-bold text-primary tabular-nums">
                  {confirmation.referenceNumber}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  void handleCopyReference(confirmation.referenceNumber!)
                }
                className="min-h-8 border-border bg-card text-xs font-semibold text-primary"
              >
                {copiedRef ? (
                  <>
                    <Check data-icon="inline-start" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy data-icon="inline-start" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </Button>
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  Package &amp; Room
                </span>
                <span className="text-right font-semibold text-foreground">
                  {activeTier.label} ({activeTier.bedsLabel})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Hotels</span>
                <span className="text-right font-medium text-foreground">
                  {makkahHotelLabel}
                  {madinahHotelLabel ? ` / ${madinahHotelLabel}` : ""}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Travellers</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {adults}A {children}C
                  {effectiveChildrenWithoutBed > 0
                    ? ` ${effectiveChildrenWithoutBed}CNB`
                    : ""}{" "}
                  {infants}I ({hotelBedCount} beds, {bedAndSeatCount} seats)
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                <span className="font-semibold text-foreground">
                  {hasUnpricedInfant
                    ? "Est. Base Total (Excl. Infant)"
                    : "Agreed Total (PKR)"}
                </span>
                <span className="font-mono text-lg font-bold text-primary tabular-nums">
                  {formatPkr(confirmation.agreedTotalPkr ?? totalAgreedPkr)}
                </span>
              </div>
              {hasUnpricedInfant ? (
                <p className="font-semibold text-gold-text">
                  Excl. On-Request Infant Fare: Pending Concierge Quote before
                  deposit.
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {confirmation.documentPortalPath ? (
              <Button
                nativeButton={false}
                render={<Link href={confirmation.documentPortalPath} />}
                className="min-h-11 w-full bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover sm:text-sm"
              >
                <FileUp data-icon="inline-start" aria-hidden="true" />
                <span>Upload Passports</span>
              </Button>
            ) : (
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={
                      confirmation.statusPath ||
                      `/track?trackRef=${encodeURIComponent(confirmation.referenceNumber)}`
                    }
                  />
                }
                className="min-h-11 w-full bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary-hover sm:text-sm"
              >
                <Search data-icon="inline-start" aria-hidden="true" />
                <span>Track Booking &amp; Deposit Instructions</span>
              </Button>
            )}

            {confirmation.whatsappHref ? (
              <a
                href={confirmation.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="booking_drawer_confirmed"
                data-wa-city={flight.gatewayCode || undefined}
                data-wa-package={flight.slug}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary bg-primary/10 px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                <span>Send Booking Reference on WhatsApp</span>
              </a>
            ) : null}

            {confirmation.documentPortalPath ? (
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <Link
                    href={
                      confirmation.statusPath ||
                      `/track?trackRef=${encodeURIComponent(confirmation.referenceNumber)}`
                    }
                  />
                }
                className="min-h-10 w-full border-border bg-background text-xs font-semibold text-foreground hover:bg-secondary"
              >
                <Search
                  data-icon="inline-start"
                  className="text-gold-text"
                  aria-hidden="true"
                />
                <span>Track Booking &amp; Deposit Instructions</span>
              </Button>
            ) : (
              <p className="rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                Passport upload opens once our desk verifies your deposit.
              </p>
            )}
          </div>
        </div>
      ) : (
        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-5 p-5 sm:p-6"
          noValidate
        >
          {/* Header */}
          <SheetHeader className="border-b border-border p-0 pr-8 pb-4 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-gold-border bg-secondary text-xs font-bold text-gold-text"
              >
                <span className="font-mono tabular-nums">
                  {flight.durationDays}
                </span>{" "}
                Days
              </Badge>
              {isLandOnly ? (
                <Badge className="bg-secondary text-xs font-semibold text-primary">
                  Land-Only
                </Badge>
              ) : (
                <Badge
                  className={cn(
                    "font-mono text-xs font-semibold tabular-nums",
                    isSoldOut
                      ? "bg-status-danger-bg text-status-danger"
                      : seatsRemaining <= 5
                        ? "bg-status-warning-bg text-status-warning"
                        : "bg-status-success-bg text-status-success"
                  )}
                >
                  {isSoldOut
                    ? "Sold Out"
                    : `${seatsRemaining} ${seatsRemaining === 1 ? "seat" : "seats"} left`}
                </Badge>
              )}
            </div>
            <SheetTitle className="mt-1 text-xl font-bold tracking-[-0.02em] text-primary">
              Reserve Umrah Package
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {flight.title}
            </SheetDescription>
          </SheetHeader>

          {/* Hidden Honeypot */}
          <Controller
            name="honeypot"
            control={form.control}
            render={({ field }) => (
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="uopt-website">Website</label>
                <input
                  id="uopt-website"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={field.value}
                  onChange={(e) => {
                    field.onChange(e.target.value)
                    contact.setHoneypot(e.target.value)
                  }}
                />
              </div>
            )}
          />

          {serverError ? (
            <Alert
              variant="destructive"
              className="border-status-danger-border bg-status-danger-bg text-status-danger"
            >
              <AlertCircle aria-hidden="true" />
              <AlertTitle>Booking Notice</AlertTitle>
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}

          {/* Compact Flight & Hotel Summary */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-secondary/55 p-3.5 text-xs">
            {!isLandOnly ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <AirlineLogo
                    iataCode={safeAirlineIata}
                    airlineName={shortAirline}
                    logoUrl={flight.airlineLogoUrl}
                    size="xs"
                  />
                  <span>
                    {flight.airlineName || flight.airlineIataCode
                      ? shortAirline
                      : "Group Flight"}
                  </span>
                  {flight.outboundFlightNumber ? (
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {flight.outboundFlightNumber}
                      {flight.returnFlightNumber
                        ? ` / ${flight.returnFlightNumber}`
                        : ""}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-primary tabular-nums">
                  <span>{flight.gatewayCode}</span>
                  <ArrowRight className="size-3" aria-hidden="true" />
                  <span>{orderedStay.arrivalAirportCode ?? "JED"}</span>
                  {!flightStopInfo.isDirect ? (
                    <span className="rounded border border-gold-border/60 bg-accent/65 px-1.5 py-0.5 text-xs font-semibold text-primary">
                      {flightStopInfo.badgeLabel}
                    </span>
                  ) : null}
                  <span className="text-muted-foreground">
                    ({formatWeekdayShortDate(flight.outboundDate, "Flexible")}
                    {flight.returnDate
                      ? ` - ${formatWeekdayShortDate(flight.returnDate, "Flexible")}`
                      : ""}
                    )
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <span className="font-semibold text-primary">
                  Land-Only Ground Package (Flexible Arrival)
                </span>
                <span className="rounded-md bg-card px-2 py-0.5 font-mono text-xs font-semibold text-gold-text tabular-nums">
                  {orderedStay.sequencePill}
                </span>
              </div>
            )}

            {!isLandOnly &&
            !flightStopInfo.isDirect &&
            flightStopInfo.outboundLegs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-background/80 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                {flightStopInfo.outboundLegs.map((leg, idx) => (
                  <span key={`drawer-leg-${idx}`}>
                    Leg {idx + 1}:{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {leg.from} → {leg.to}
                    </span>
                    {leg.flightNumber ? (
                      <>
                        {" "}
                        (<span className="font-mono">{leg.flightNumber}</span>)
                      </>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {orderedStay.cityOrder.map((cityKey) =>
                cityKey === "makkah" ? (
                  <DrawerHotelSummary
                    key="makkah"
                    city="makkah"
                    cityLabel="Makkah"
                    hotelName={makkahHotelLabel}
                    nights={option.makkahNights}
                    stars={option.makkahStars}
                    distanceLabel={option.makkahDistanceLabel}
                    hotelSlug={option.makkahHotelSlug}
                    hotelImageUrl={option.makkahHotelImageUrl}
                    googleMapsUrl={option.makkahGoogleMapsUrl}
                    orSimilar={drawerMakkahOrSimilar}
                  />
                ) : option.madinahHotelName ? (
                  <DrawerHotelSummary
                    key="madinah"
                    city="madinah"
                    cityLabel="Madinah"
                    hotelName={madinahHotelLabel}
                    nights={option.madinahNights}
                    stars={option.madinahStars}
                    distanceLabel={option.madinahDistanceLabel}
                    hotelSlug={option.madinahHotelSlug}
                    hotelImageUrl={option.madinahHotelImageUrl}
                    googleMapsUrl={option.madinahGoogleMapsUrl}
                    orSimilar={drawerMadinahOrSimilar}
                  />
                ) : null
              )}
            </div>

            {splitStayLegs && splitStaySummary ? (
              <div className="flex flex-col gap-1.5 rounded-xl border border-gold-border/60 bg-card px-3 py-2 text-xs">
                <span className="font-semibold text-primary tabular-nums">
                  {splitStaySummary}
                </span>
                <ol className="flex flex-col gap-0.5 text-muted-foreground">
                  {splitStayLegs.map((leg) => (
                    <li key={`${leg.leg}-${leg.city}-${leg.hotelName}`}>
                      Leg {leg.leg}: {leg.nights}N{" "}
                      {leg.city === "makkah" ? "Makkah" : "Madinah"}:{" "}
                      {formatHotelDisplayName(leg.hotelName)}
                      {leg.orSimilar ? " (or similar)" : ""}
                    </li>
                  ))}
                </ol>
                <span className="font-medium text-gold-text">
                  Includes mid-trip hotel re-check-in.
                </span>
              </div>
            ) : null}

            {drawerBaggageAllowance ? (
              <div className="text-xs font-medium text-muted-foreground">
                Baggage: {drawerBaggageAllowance}
              </div>
            ) : null}

            {drawerServiceInclusions.length > 0 ||
            drawerGiftedInclusions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/80 pt-2">
                {drawerServiceInclusions.map((inc) => (
                  <span
                    key={inc}
                    className="rounded-md bg-card px-2 py-0.5 text-xs font-medium text-foreground"
                  >
                    {inc}
                  </span>
                ))}
                {drawerGiftedInclusions.map((gift) => (
                  <span
                    key={gift}
                    className="inline-flex items-center gap-1 rounded-md border border-gold-border/60 bg-accent/65 px-2 py-0.5 text-xs font-semibold text-primary"
                  >
                    <Gift
                      className="size-3 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>{gift}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {/* Room Tier Selector Pills */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label
                id="uopt-room-tier-label"
                className="text-xs font-semibold text-foreground"
              >
                Select Room Occupancy Tier
              </Label>
              <span className="text-xs text-muted-foreground">
                PKR per adult/child bed
              </span>
            </div>

            <Controller
              name="roomType"
              control={form.control}
              render={({ field }) => (
                <ToggleGroup
                  multiple={false}
                  spacing={2}
                  value={[field.value]}
                  onValueChange={(vals) => {
                    const next = vals[0] as UmrahRoomOccupancyKey | undefined
                    if (next) {
                      const matched = tiers.find((t) => t.key === next)
                      if (matched && matched.pricePkr > 0) {
                        field.onChange(next)
                        const nextWinner = option.tierWinners?.[next] ?? null
                        const nextRules =
                          nextWinner?.roomOccupancyRules ??
                          option.roomOccupancyRules
                        const nextSeats =
                          !isLandOnly
                            ? (nextWinner?.seatsRemaining ??
                              option.seatsRemaining ??
                              flight.seatsRemaining)
                            : null
                        const snappedAdults = snapAdultsForUmrahRoomTier({
                          roomType: next,
                          desiredAdults: adults,
                          childrenWithBed: children,
                          roomOccupancyRules: nextRules,
                          maxSeats: nextSeats,
                        })
                        if (snappedAdults !== adults) {
                          form.setValue("adults", snappedAdults, {
                            shouldValidate: true,
                          })
                          if (infants > snappedAdults) {
                            form.setValue("infants", snappedAdults, {
                              shouldValidate: true,
                            })
                          }
                        }
                        setSubmissionId(createSubmissionId())
                      }
                    }
                  }}
                  aria-labelledby="uopt-room-tier-label"
                  className="grid w-full grid-cols-2 sm:grid-cols-3"
                >
                  {tiers.map((tier) => {
                    const disabled = tier.pricePkr <= 0
                    return (
                      <ToggleGroupItem
                        key={tier.key}
                        value={tier.key}
                        disabled={disabled}
                        className="flex h-auto min-h-14 flex-col items-start justify-center rounded-xl border border-border bg-card px-3 py-2 text-left transition-colors hover:border-gold-border hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-secondary/50 disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary/8 data-pressed:border-primary data-pressed:bg-primary/8 data-pressed:ring-1 data-pressed:ring-primary/30 motion-reduce:transition-none"
                      >
                        <span className="text-xs font-semibold text-foreground">
                          {tier.label}
                        </span>
                        <span
                          className={cn(
                            "font-mono text-xs font-bold tabular-nums",
                            disabled ? "text-gold-text" : "text-primary"
                          )}
                        >
                          {disabled ? "On Request" : formatPkr(tier.pricePkr)}
                        </span>
                      </ToggleGroupItem>
                    )
                  })}
                </ToggleGroup>
              )}
            />

            {tiers.some((t) => t.pricePkr <= 0) ? (
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Need an On Request room tier?</span>
                <a
                  href={inquiryWhatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="booking_drawer_tier_request"
                  data-wa-city={flight.gatewayCode || undefined}
                  data-wa-package={flight.slug}
                  className="inline-flex min-h-6 items-center gap-1 font-semibold text-primary underline decoration-gold-text/50 underline-offset-4 hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  <span>Ask on WhatsApp</span>
                </a>
              </div>
            ) : null}
          </div>

          {/* Traveller Steppers */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">Travellers</span>
              <span className="text-muted-foreground">
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {hotelBedCount}
                </span>{" "}
                bed{hotelBedCount === 1 ? "" : "s"}
                {effectiveChildrenWithoutBed > 0 ? (
                  <>
                    {" "}
                    (
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {bedAndSeatCount}
                    </span>{" "}
                    {isLandOnly ? "guests" : "seats"})
                  </>
                ) : null}
                {!isLandOnly ? (
                  <>
                    {" "}
                    of{" "}
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {seatsRemaining}
                    </span>{" "}
                    seats
                  </>
                ) : (
                  " · Ground stay only"
                )}
              </span>
            </div>

            <div
              className={cn(
                "grid grid-cols-1 gap-2",
                childWithoutBedUnitPkr > 0 ? "sm:grid-cols-2" : "sm:grid-cols-3"
              )}
            >
              <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 sm:flex-col sm:items-stretch sm:gap-2">
                <div>
                  <span className="block text-xs font-semibold text-foreground">
                    Adults (12+)
                  </span>
                  <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                    {isTierBookable
                      ? formatPkr(activeTier.pricePkr)
                      : "On Request"}
                  </span>
                </div>
                <ButtonGroup
                  aria-label="Adults count"
                  className="w-full justify-between"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Decrease Adults"
                    disabled={adults <= 1}
                    onClick={() => adjustAdults(-1)}
                    className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                  <ButtonGroupText className="flex-1 justify-center border-border bg-card font-mono text-sm font-bold text-foreground tabular-nums">
                    {adults}
                  </ButtonGroupText>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Increase Adults"
                    disabled={
                      adults + children + effectiveChildrenWithoutBed >=
                      maxSeatedLimit
                    }
                    onClick={() => adjustAdults(1)}
                    className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </ButtonGroup>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 sm:flex-col sm:items-stretch sm:gap-2">
                <div>
                  <span className="block text-xs font-semibold text-foreground">
                    {childWithoutBedUnitPkr > 0
                      ? "Children (Bed, 2-11)"
                      : "Children (2-11)"}
                  </span>
                  <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                    {isTierBookable
                      ? formatPkr(activeTier.pricePkr)
                      : "On Request"}
                  </span>
                  {childWithoutBedUnitPkr > 0 ? (
                    <span className="block text-xs text-muted-foreground">
                      1 bed, 1 seat
                    </span>
                  ) : null}
                </div>
                <ButtonGroup
                  aria-label="Children count"
                  className="w-full justify-between"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Decrease Children"
                    disabled={children <= 0}
                    onClick={() => adjustChildren(-1)}
                    className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                  <ButtonGroupText className="flex-1 justify-center border-border bg-card font-mono text-sm font-bold text-foreground tabular-nums">
                    {children}
                  </ButtonGroupText>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Increase Children"
                    disabled={
                      adults + children + effectiveChildrenWithoutBed >=
                        maxSeatedLimit ||
                      children + effectiveChildrenWithoutBed >= 20
                    }
                    onClick={() => adjustChildren(1)}
                    className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </ButtonGroup>
              </div>

              {childWithoutBedUnitPkr > 0 ? (
                <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 sm:flex-col sm:items-stretch sm:gap-2">
                  <div>
                    <span className="block text-xs font-semibold text-foreground">
                      Children (No Bed, 2-11 yrs)
                    </span>
                    <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                      {formatPkr(childWithoutBedUnitPkr)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {isLandOnly ? "0 beds, ground package" : "0 beds, 1 seat"}
                    </span>
                  </div>
                  <ButtonGroup
                    aria-label="Children without bed count"
                    className="w-full justify-between"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Decrease Children Without Bed"
                      disabled={childrenWithoutBed <= 0}
                      onClick={() => adjustChildrenWithoutBed(-1)}
                      className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                    >
                      <Minus aria-hidden="true" />
                    </Button>
                    <ButtonGroupText className="flex-1 justify-center border-border bg-card font-mono text-sm font-bold text-foreground tabular-nums">
                      {childrenWithoutBed}
                    </ButtonGroupText>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="Increase Children Without Bed"
                      disabled={
                        adults + children + effectiveChildrenWithoutBed >=
                          maxSeatedLimit ||
                        children + effectiveChildrenWithoutBed >= 20
                      }
                      onClick={() => adjustChildrenWithoutBed(1)}
                      className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                    >
                      <Plus aria-hidden="true" />
                    </Button>
                  </ButtonGroup>
                </div>
              ) : null}

              <div className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2 sm:flex-col sm:items-stretch sm:gap-2">
                <div>
                  <span className="block text-xs font-semibold text-foreground">
                    Infants (&lt;2, lap)
                  </span>
                  <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                    {infantUnitPkr > 0
                      ? formatPkr(infantUnitPkr)
                      : "On Request"}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {isLandOnly ? "0 beds, lap infant" : "0 beds, 0 seats"}
                  </span>
                </div>
                <ButtonGroup
                  aria-label="Infants count"
                  className="w-full justify-between"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Decrease Infants"
                    disabled={infants <= 0}
                    onClick={() => adjustInfants(-1)}
                    className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                  >
                    <Minus aria-hidden="true" />
                  </Button>
                  <ButtonGroupText className="flex-1 justify-center border-border bg-card font-mono text-sm font-bold text-foreground tabular-nums">
                    {infants}
                  </ButtonGroupText>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label="Increase Infants"
                    disabled={infants >= adults || infants >= 10}
                    onClick={() => adjustInfants(1)}
                    className="min-h-8 min-w-8 border-border bg-card disabled:opacity-50"
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </ButtonGroup>
              </div>
            </div>

            {isUnderMinRoomOccupancy ? (
              <Alert className="border-gold-border bg-secondary/80 text-foreground">
                <AlertCircle className="text-gold-text" aria-hidden="true" />
                <AlertTitle className="text-primary">
                  {activeTier.label} Room Requires {minBedsForRoom}+ Bed
                  Travellers
                </AlertTitle>
                <AlertDescription className="flex flex-col gap-2.5 text-xs text-muted-foreground">
                  <span>
                    {activeTier.label} room requires {minBedsForRoom}+ bed
                    travellers (currently {hotelBedCount}). Increase travellers,
                    switch to Sharing, or request a custom private room.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!canBumpToMinBeds}
                      onClick={() => {
                        form.setValue("adults", targetAdultsForMinBeds, {
                          shouldValidate: true,
                        })
                        setSubmissionId(createSubmissionId())
                      }}
                      className="min-h-8 border-primary/40 bg-card text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                    >
                      {children > 0
                        ? `Set to ${targetAdultsForMinBeds} Adult${targetAdultsForMinBeds === 1 ? "" : "s"} (${minBedsForRoom} Beds)`
                        : `Set to ${minBedsForRoom} Adults`}
                    </Button>
                    {canSwitchToSharing ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          form.setValue("roomType", "sharing", {
                            shouldValidate: true,
                          })
                          setSubmissionId(createSubmissionId())
                        }}
                        className="min-h-8 border-border bg-card text-xs font-semibold text-foreground hover:border-primary"
                      >
                        Switch to Sharing
                      </Button>
                    ) : null}
                    <Link
                      href="/custom-umrah"
                      className="inline-flex min-h-8 items-center rounded-lg border border-gold-border bg-accent/50 px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                    >
                      Request Custom Private Room
                    </Link>
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            {isInvalidRoomMultiple ? (
              <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                <AlertCircle aria-hidden="true" />
                <AlertTitle>Room Occupancy Multiple Required</AlertTitle>
                <AlertDescription className="flex flex-col gap-2 text-xs text-status-warning">
                  <span>{roomValidation.message}</span>
                  {canSwitchToSharing ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          form.setValue("roomType", "sharing", {
                            shouldValidate: true,
                          })
                          setSubmissionId(createSubmissionId())
                        }}
                        className="min-h-8 border-border bg-card text-xs font-semibold text-foreground hover:border-primary"
                      >
                        Switch to Sharing
                      </Button>
                    </div>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}

            {isOverCapacity ? (
              <Alert
                variant="destructive"
                className="border-status-danger-border bg-status-danger-bg text-status-danger"
              >
                <AlertCircle aria-hidden="true" />
                <AlertTitle>Exceeds Seat Allotment</AlertTitle>
                <AlertDescription>
                  {bedAndSeatCount} seated travellers exceeds the{" "}
                  {seatsRemaining} seat(s) remaining on this departure.
                </AlertDescription>
              </Alert>
            ) : null}
          </div>

          {/* Live PKR Breakdown */}
          <div className="flex flex-col gap-1.5 rounded-2xl border border-gold-border bg-accent/45 p-3.5 text-xs">
            {isTierBookable ? (
              <>
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span>
                    ({adults} Adult{adults === 1 ? "" : "s"}
                    {children > 0
                      ? ` + ${children} Child${children === 1 ? "" : "ren"} (Bed)`
                      : ""}
                    ) × {formatPkr(activeTier.pricePkr)}
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {formatPkr(bedsSubtotalPkr)}
                  </span>
                </div>
                {effectiveChildrenWithoutBed > 0 ? (
                  <div className="flex items-center justify-between gap-2 text-muted-foreground">
                    <span>
                      {effectiveChildrenWithoutBed} Child
                      {effectiveChildrenWithoutBed === 1 ? "" : "ren"} (No Bed)
                      × {formatPkr(childWithoutBedUnitPkr)}
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {formatPkr(childrenNoBedSubtotalPkr)}
                    </span>
                  </div>
                ) : null}
                {infants > 0 ? (
                  <div className="flex items-center justify-between gap-2 text-muted-foreground">
                    <span>
                      {infants} Infant{infants === 1 ? "" : "s"} (0 beds){" "}
                      {hasUnpricedInfant
                        ? "(Excl. On-Request Infant Fare)"
                        : `× ${formatPkr(infantUnitPkr)}`}
                    </span>
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {infantUnitPkr > 0
                        ? formatPkr(infantsSubtotalPkr)
                        : "On Request"}
                    </span>
                  </div>
                ) : null}
                <div className="mt-1 flex items-center justify-between gap-2 border-t border-gold-border/60 pt-2">
                  <span className="font-bold text-primary">
                    {hasUnpricedInfant
                      ? "Est. Base Total (Excl. Infant)"
                      : "Total Agreed PKR"}
                  </span>
                  <span className="font-mono text-lg font-bold text-primary tabular-nums">
                    {formatPkr(totalAgreedPkr)}
                  </span>
                </div>
                {hasUnpricedInfant ? (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-semibold text-gold-text">
                      Excl. On-Request Infant Fare (concierge confirmation
                      required)
                    </span>
                    <Badge
                      variant="outline"
                      className="border-gold-border bg-card text-xs font-semibold text-foreground"
                    >
                      Pending Concierge Quote
                    </Badge>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Selected Package Rate
                </span>
                <span className="font-semibold text-gold-text">On Request</span>
              </div>
            )}
          </div>

          {/* Customer Form */}
          {hasBookableTier && !isSoldOut ? (
            <FieldGroup className="gap-3.5">
              {isLandOnly ? (
                <div className="flex flex-col gap-3 rounded-xl border border-gold-border/60 bg-secondary/55 p-3.5">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-bold text-primary">
                      Land-Only Arrival &amp; Own-Flight Schedule
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Flights are arranged separately. Share your planned KSA
                      arrival date so we lock hotel check-in and transfers.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Controller
                      name="preferredArrivalDate"
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel htmlFor="uopt-arrival-date">
                            Preferred Arrival Date
                          </FieldLabel>
                          <Input
                            {...field}
                            id="uopt-arrival-date"
                            type="date"
                            min={todayPktIso}
                            aria-invalid={fieldState.invalid}
                            className="min-h-10 bg-card font-mono tabular-nums"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    <Controller
                      name="ownFlightDetails"
                      control={form.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel htmlFor="uopt-own-flight">
                            Own-Flight Details (Optional)
                          </FieldLabel>
                          <Input
                            {...field}
                            id="uopt-own-flight"
                            placeholder="e.g. SV-735 arriving JED 08:15"
                            aria-invalid={fieldState.invalid}
                            className="min-h-10 bg-card"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Controller
                  name="customerName"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="uopt-name">Full Name *</FieldLabel>
                      <Input
                        {...field}
                        id="uopt-name"
                        placeholder="e.g. Muhammad Ahmed"
                        aria-invalid={fieldState.invalid}
                        onChange={(e) => {
                          field.onChange(e.target.value)
                          contact.setCustomerName(e.target.value)
                        }}
                        className="min-h-10 bg-card"
                        required
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />

                <Controller
                  name="customerCity"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="uopt-city">City *</FieldLabel>
                      <Input
                        {...field}
                        id="uopt-city"
                        placeholder="e.g. Lahore"
                        aria-invalid={fieldState.invalid}
                        onChange={(e) => {
                          field.onChange(e.target.value)
                          contact.setCustomerCity(e.target.value)
                        }}
                        className="min-h-10 bg-card"
                        required
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </div>

              <Controller
                name="customerPhone"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="uopt-phone">Phone Number *</FieldLabel>
                    <Input
                      {...field}
                      id="uopt-phone"
                      type="tel"
                      placeholder="0300 1234567"
                      aria-invalid={fieldState.invalid}
                      onChange={(e) => {
                        const val = e.target.value
                        field.onChange(val)
                        contact.setCustomerPhone(val)
                        if (sameAsPhone) {
                          form.setValue("customerWhatsapp", val)
                          contact.setCustomerWhatsapp(val)
                        }
                      }}
                      className="min-h-10 bg-card font-mono tabular-nums"
                      required
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <div className="flex flex-col gap-2">
                <Controller
                  name="sameAsPhone"
                  control={form.control}
                  render={({ field }) => (
                    <label className="inline-flex min-h-6 cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          const boolChecked = checked === true
                          field.onChange(boolChecked)
                          contact.setSameAsPhone(boolChecked)
                          if (boolChecked) {
                            const phoneNow = form.getValues("customerPhone")
                            form.setValue("customerWhatsapp", phoneNow, {
                              shouldValidate: true,
                            })
                            contact.setCustomerWhatsapp(phoneNow)
                          }
                        }}
                      />
                      <span>WhatsApp number is the same as phone</span>
                    </label>
                  )}
                />

                {!sameAsPhone ? (
                  <Controller
                    name="customerWhatsapp"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="uopt-whatsapp">
                          WhatsApp Number *
                        </FieldLabel>
                        <Input
                          {...field}
                          id="uopt-whatsapp"
                          type="tel"
                          placeholder="0300 1234567"
                          aria-invalid={fieldState.invalid}
                          onChange={(e) => {
                            field.onChange(e.target.value)
                            contact.setCustomerWhatsapp(e.target.value)
                          }}
                          className="min-h-10 bg-card font-mono tabular-nums"
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                ) : null}
              </div>

              <Controller
                name="customerEmail"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="uopt-email">
                      Email (Optional)
                    </FieldLabel>
                    <Input
                      {...field}
                      id="uopt-email"
                      type="email"
                      placeholder="pilgrim@example.com"
                      aria-invalid={fieldState.invalid}
                      onChange={(e) => {
                        field.onChange(e.target.value)
                        contact.setCustomerEmail(e.target.value)
                      }}
                      className="min-h-10 bg-card"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Controller
                name="specialRequests"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="uopt-notes">
                      Notes (Optional)
                    </FieldLabel>
                    <Textarea
                      {...field}
                      id="uopt-notes"
                      rows={2}
                      placeholder="Wheelchair support, adjoining family rooms, or special requests..."
                      aria-invalid={fieldState.invalid}
                      onChange={(e) => {
                        field.onChange(e.target.value)
                        contact.setSpecialRequests(e.target.value)
                      }}
                      className="bg-card"
                    />
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />

              <Button
                type="submit"
                disabled={
                  bookingMutation.isPending ||
                  isOverCapacity ||
                  !roomValidation.valid ||
                  !isTierBookable ||
                  isSoldOut
                }
                className="min-h-11 w-full bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {bookingMutation.isPending ? (
                  <>
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                    <span>Confirming Booking…</span>
                  </>
                ) : (
                  <span>
                    {hasUnpricedInfant
                      ? `Request Concierge Quote (${formatPkr(totalAgreedPkr)} Excl. Infant)`
                      : `Confirm Reservation (${formatPkr(totalAgreedPkr)})`}
                  </span>
                )}
              </Button>
            </FieldGroup>
          ) : (
            <a
              href={inquiryWhatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              data-wa-surface="booking_drawer_inquiry"
              data-wa-city={flight.gatewayCode || undefined}
              data-wa-package={flight.slug}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              <span>Inquire on WhatsApp</span>
            </a>
          )}
        </form>
      )}
    </>
  )
}
