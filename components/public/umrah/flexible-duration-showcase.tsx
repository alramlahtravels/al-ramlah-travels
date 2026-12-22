"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import {
  ArrowRight,
  MapPin,
  Minus,
  Plane,
  Plus,
  ShieldCheck,
  Star,
} from "lucide-react"
import type { PlannerGatewayCode } from "@/components/planner/planner-context"
import { toWaMeUrl } from "@/components/public/public-utils"
import {
  KaabaIcon,
  MadinahDomeIcon,
} from "@/components/public/umrah/haramain-sanctuary-icons"
import { shouldBypassNextImageOptimization } from "@/components/seo/umrah-pricing-helpers"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ThemedDatePicker } from "@/components/ui/themed-date-picker"
import { addDaysIso, getTodayPktIso } from "@/lib/domain/date-formatters"
import {
  formatCuratedSpokeHotelName,
  formatHotelDistanceFromMosque,
  sanitizeSafeHotelPhotoUrl,
  slugifyHotelName,
} from "@/lib/domain/hotel-canonical"
import type { PublicHotelDto } from "@/lib/seo/public-queries"
import {
  ALL_PAKISTAN_GATEWAY_CITIES,
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
} from "@/lib/seo/slugs"
import { cn } from "@/lib/utils"

export interface FlexibleDurationShowcaseProps {
  /** Human label for the requested duration or facet, e.g. "7 Days" or "5-Star Luxury". */
  durationLabel: string
  /** Total nights prefilled into the Custom Umrah Builder URL (`1..89`). */
  plannerNights: number
  /** Suggested nights in Makkah for the itinerary split strip. */
  makkahNights: number
  /** Suggested nights in Madinah for the itinerary split strip. */
  madinahNights: number
  /** Optional locked departure gateway on city facet spokes. */
  lockedGateway?: {
    airportCode: string
    cityName: string
  } | null
  /** Optional verified Makkah hotel catalog candidates. */
  makkahHotels?: ReadonlyArray<PublicHotelDto>
  /** Optional verified Madinah hotel catalog candidates. */
  madinahHotels?: ReadonlyArray<PublicHotelDto>
  /** Optional agency WhatsApp number for a calm inline help link. */
  agencyWhatsapp?: string
}

type HotelFilterTab = "recommended" | "makkah" | "madinah"

interface VerifiedHotelCardItem {
  hotel: PublicHotelDto
  imageUrl: string
  displayName: string
  hotelHref: string
  distanceText: string
}

const MIN_ADULTS = 1
const MAX_ADULTS = 16

const GATEWAY_SELECT_ITEMS = ALL_PAKISTAN_GATEWAY_CITY_SLUGS.map((slug) => {
  const info = ALL_PAKISTAN_GATEWAY_CITIES[slug]
  return {
    value: info.airportCode as PlannerGatewayCode,
    label: `${info.cityName} (${info.airportCode})`,
  }
})

function normalizeGatewayOption(
  raw: string | null | undefined
): PlannerGatewayCode {
  const upper = (raw ?? "").trim().toUpperCase()
  const matched = GATEWAY_SELECT_ITEMS.find((item) => item.value === upper)
  return matched ? matched.value : "LHE"
}

function buildCustomUmrahHref(params: {
  airportCode: string
  nights: number
  adults: number
  arrivalDate?: string
  hotelId?: string
}): string {
  const search = new URLSearchParams()
  search.set("preset", "complete_umrah")
  search.set("departureCity", params.airportCode)
  search.set(
    "nights",
    String(Math.max(1, Math.min(89, Math.round(params.nights))))
  )
  search.set(
    "adults",
    String(Math.max(MIN_ADULTS, Math.min(30, Math.round(params.adults))))
  )
  if (params.arrivalDate && /^\d{4}-\d{2}-\d{2}$/.test(params.arrivalDate)) {
    search.set("arrivalDate", params.arrivalDate)
  }
  if (params.hotelId && params.hotelId.trim().length > 0) {
    search.set("hotelId", params.hotelId.trim())
  }
  return `/custom-umrah?${search.toString()}`
}

function prepareVerifiedHotels(
  hotels: ReadonlyArray<PublicHotelDto> | undefined,
  city: "makkah" | "madinah"
): VerifiedHotelCardItem[] {
  if (!hotels || hotels.length === 0) return []
  const mosqueName = city === "makkah" ? "Masjid al-Haram" : "Masjid an-Nabawi"

  return hotels
    .filter((hotel) => hotel.city === city)
    .map((hotel) => {
      const safeImageUrl = sanitizeSafeHotelPhotoUrl(hotel.imageUrl)
      if (!safeImageUrl) return null
      const displayName = formatCuratedSpokeHotelName(hotel.name)
      const hotelSlug = slugifyHotelName(hotel.name)
      const rawDistance =
        hotel.distanceLabel.trim().length > 0
          ? hotel.distanceLabel.trim()
          : typeof hotel.distanceMeters === "number" && hotel.distanceMeters > 0
            ? `${hotel.distanceMeters} m`
            : ""
      const distanceText = formatHotelDistanceFromMosque(
        rawDistance,
        mosqueName
      )

      return {
        hotel,
        imageUrl: safeImageUrl,
        displayName,
        hotelHref: `/hotels/${hotel.city}/${hotelSlug}`,
        distanceText,
      }
    })
    .filter((item): item is VerifiedHotelCardItem => item !== null)
    .sort((a, b) => {
      if (a.hotel.isFeatured !== b.hotel.isFeatured) {
        return a.hotel.isFeatured ? -1 : 1
      }
      const starDiff = (b.hotel.starRating ?? 0) - (a.hotel.starRating ?? 0)
      if (starDiff !== 0) return starDiff
      const distA = a.hotel.distanceMeters ?? Number.POSITIVE_INFINITY
      const distB = b.hotel.distanceMeters ?? Number.POSITIVE_INFINITY
      if (distA !== distB) return distA - distB
      return a.displayName.localeCompare(b.displayName)
    })
}

function buildRecommendedSplit(
  makkahList: ReadonlyArray<VerifiedHotelCardItem>,
  madinahList: ReadonlyArray<VerifiedHotelCardItem>
): VerifiedHotelCardItem[] {
  const picked: VerifiedHotelCardItem[] = []
  const initialMakkah = makkahList.slice(0, 2)
  const initialMadinah = madinahList.slice(0, 2)
  picked.push(...initialMakkah, ...initialMadinah)

  if (picked.length < 4) {
    for (const item of makkahList.slice(2)) {
      if (picked.length >= 4) break
      picked.push(item)
    }
    for (const item of madinahList.slice(2)) {
      if (picked.length >= 4) break
      picked.push(item)
    }
  }
  return picked
}

/**
 * Interactive daily-departure configurator and photo-verified Haramain hotel showcase
 * displayed on duration and facet spokes whenever zero fixed airline group blocks exist.
 */
export function FlexibleDurationShowcase({
  durationLabel,
  plannerNights,
  makkahNights,
  madinahNights,
  lockedGateway = null,
  makkahHotels,
  madinahHotels,
  agencyWhatsapp,
}: FlexibleDurationShowcaseProps): React.ReactElement {
  const baseId = React.useId()
  const airportFieldId = `${baseId}-airport`
  const dateFieldId = `${baseId}-departure-date`
  const travelersLabelId = `${baseId}-travelers`

  const safeNights = Math.max(1, Math.min(89, Math.round(plannerNights)))
  const safeMakkahNights = Math.max(0, Math.round(makkahNights))
  const safeMadinahNights = Math.max(0, Math.round(madinahNights))
  const visaTierHeading =
    safeNights <= 30 ? "30-Day Saudi Umrah E-Visa" : "90-Day Saudi Umrah E-Visa"

  const [selectedGateway, setSelectedGateway] =
    React.useState<PlannerGatewayCode>(() =>
      normalizeGatewayOption(lockedGateway?.airportCode)
    )
  const [selectedDateIso, setSelectedDateIso] = React.useState("")
  const [adults, setAdults] = React.useState(2)
  const [hotelFilter, setHotelFilter] =
    React.useState<HotelFilterTab>("recommended")

  const tomorrowPktIso = React.useMemo(
    () => addDaysIso(getTodayPktIso(), 1),
    []
  )

  const activeAirportCode = lockedGateway
    ? lockedGateway.airportCode.trim().toUpperCase() || "LHE"
    : selectedGateway

  const builderHref = React.useMemo(
    () =>
      buildCustomUmrahHref({
        airportCode: activeAirportCode,
        nights: safeNights,
        adults,
        arrivalDate: selectedDateIso || undefined,
      }),
    [activeAirportCode, safeNights, adults, selectedDateIso]
  )

  const verifiedMakkah = React.useMemo(
    () => prepareVerifiedHotels(makkahHotels, "makkah"),
    [makkahHotels]
  )
  const verifiedMadinah = React.useMemo(
    () => prepareVerifiedHotels(madinahHotels, "madinah"),
    [madinahHotels]
  )
  const recommendedSplit = React.useMemo(
    () => buildRecommendedSplit(verifiedMakkah, verifiedMadinah),
    [verifiedMakkah, verifiedMadinah]
  )

  const hasBothCities = verifiedMakkah.length > 0 && verifiedMadinah.length > 0
  const hasAnyVerifiedHotels =
    verifiedMakkah.length > 0 || verifiedMadinah.length > 0

  const effectiveFilter: HotelFilterTab = hasBothCities
    ? hotelFilter
    : "recommended"

  const visibleHotels =
    effectiveFilter === "makkah"
      ? verifiedMakkah.slice(0, 3)
      : effectiveFilter === "madinah"
        ? verifiedMadinah.slice(0, 3)
        : recommendedSplit

  const hotelGridClassName =
    visibleHotels.length === 4
      ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      : visibleHotels.length === 3
        ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        : "grid grid-cols-1 gap-4 sm:grid-cols-2"

  const whatsappHelpUrl =
    agencyWhatsapp && agencyWhatsapp.trim().length > 0
      ? toWaMeUrl(
          agencyWhatsapp,
          `Assalam-o-Alaikum, I would like a custom ${durationLabel} Umrah quote from ${activeAirportCode} for ${adults} ${adults === 1 ? "adult" : "adults"}${selectedDateIso ? ` departing ${selectedDateIso}` : ""}.`
        )
      : null

  return (
    <div className="flex flex-col gap-10">
      {/* Interactive Daily-Departure Configurator */}
      <section
        aria-label={`Configure ${durationLabel} flexible Umrah package`}
        className="rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-heading text-lg font-bold tracking-tight wrap-break-word text-foreground sm:text-xl">
              Build Your {durationLabel} Flexible Umrah Package
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Choose your departure airport, preferred travel date, and number
              of adults to build a daily schedule on commercial airlines
              (Saudia, PIA, Emirates, Qatar Airways, or Flynas) instead of
              waiting for fixed group blocks.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary">
            <Plane className="size-3.5 text-gold-text" aria-hidden="true" />
            <span>Daily departures</span>
          </span>
        </div>

        {/* 4-field horizontal configurator bar */}
        <div className="mt-5 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-12">
          {/* Departure airport */}
          <div className="flex min-w-0 flex-col gap-1.5 lg:col-span-3">
            <label
              htmlFor={airportFieldId}
              className="text-xs font-semibold text-foreground"
            >
              Departure airport
            </label>
            {lockedGateway ? (
              <div
                id={airportFieldId}
                className="flex h-11 min-h-11 items-center gap-2 rounded-lg border border-border bg-secondary px-3 text-sm font-medium text-foreground"
              >
                <MapPin
                  className="size-4 shrink-0 text-gold-text"
                  aria-hidden="true"
                />
                <span className="truncate">
                  {lockedGateway.cityName}{" "}
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    ({activeAirportCode})
                  </span>
                </span>
              </div>
            ) : (
              <Select
                items={GATEWAY_SELECT_ITEMS}
                value={selectedGateway}
                onValueChange={(next) => {
                  if (next !== null) {
                    setSelectedGateway(normalizeGatewayOption(next))
                  }
                }}
              >
                <SelectTrigger
                  id={airportFieldId}
                  aria-label="Departure airport"
                  className="h-11 min-h-11 w-full rounded-lg border-input bg-background px-3 text-sm font-medium text-foreground transition-colors hover:border-gold-border hover:bg-card focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:bg-card data-[size=default]:h-11"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {GATEWAY_SELECT_ITEMS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Preferred departure date */}
          <div className="flex min-w-0 flex-col gap-1.5 lg:col-span-3">
            <label
              htmlFor={dateFieldId}
              className="text-xs font-semibold text-foreground"
            >
              Preferred departure date
            </label>
            <ThemedDatePicker
              id={dateFieldId}
              value={selectedDateIso}
              onChange={setSelectedDateIso}
              minDate={tomorrowPktIso}
              defaultMonth={tomorrowPktIso}
              placeholder="Any upcoming date"
              clearable
              clearLabel="Clear date"
              ariaLabel="Preferred departure date"
              triggerClassName="h-11 min-h-11 border-input bg-background hover:border-gold-border hover:bg-card"
            />
          </div>

          {/* Travelers stepper */}
          <div className="flex min-w-0 flex-col gap-1.5 lg:col-span-2">
            <span
              id={travelersLabelId}
              className="text-xs font-semibold text-foreground"
            >
              Adults
            </span>
            <div
              role="group"
              aria-labelledby={travelersLabelId}
              className="flex h-11 min-h-11 items-center justify-between gap-1 rounded-lg border border-input bg-background px-1"
            >
              <button
                type="button"
                aria-label="Decrease adults"
                disabled={adults <= MIN_ADULTS}
                onClick={() =>
                  setAdults((prev) => Math.max(MIN_ADULTS, prev - 1))
                }
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px active:bg-secondary/80 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none"
              >
                <Minus className="size-4" aria-hidden="true" />
              </button>
              <span
                aria-live="polite"
                className="min-w-8 text-center font-mono text-sm font-semibold text-foreground tabular-nums"
              >
                {adults}
              </span>
              <button
                type="button"
                aria-label="Increase adults"
                disabled={adults >= MAX_ADULTS}
                onClick={() =>
                  setAdults((prev) => Math.min(MAX_ADULTS, prev + 1))
                }
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px active:bg-secondary/80 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none"
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Primary Builder CTA */}
          <div className="min-w-0 lg:col-span-4">
            <Button
              render={<Link href={builderHref} rel="nofollow" />}
              className="h-11 min-h-11 w-full gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px active:bg-primary-hover disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none"
            >
              <span className="truncate">
                Continue to {safeNights}-Night Quote
              </span>
              <ArrowRight
                className="size-4 shrink-0"
                aria-hidden="true"
                data-icon="inline-end"
              />
            </Button>
          </div>
        </div>

        {/* Hairline night-split & inclusion footer strip */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <KaabaIcon className="mt-0.5 size-4 shrink-0 text-gold-text" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                <span className="font-mono tabular-nums">
                  {safeMakkahNights}
                </span>{" "}
                {safeMakkahNights === 1 ? "Night" : "Nights"} Makkah
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Arrival via Jeddah (JED), Haram prayers &amp; Umrah.
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-start gap-2.5">
            <MadinahDomeIcon className="mt-0.5 size-4 shrink-0 text-gold-text" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                <span className="font-mono tabular-nums">
                  {safeMadinahNights}
                </span>{" "}
                {safeMadinahNights === 1 ? "Night" : "Nights"} Madinah
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                High-speed Haramain Train or private car transfer.
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-start gap-2.5">
            <ShieldCheck
              className="mt-0.5 size-4 shrink-0 text-gold-text"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                {visaTierHeading}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Health insurance &amp; verified hotel vouchers included.
              </p>
            </div>
          </div>
        </div>

        {whatsappHelpUrl ? (
          <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
            Need help choosing travel dates or hotels?{" "}
            <a
              href={whatsappHelpUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-wa-surface="flexible_duration_showcase"
              className="font-semibold text-primary underline underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Chat with our Umrah desk on WhatsApp
            </a>
          </p>
        ) : null}
      </section>

      {/* Photo-Verified Haramain Hotels Showcase */}
      {hasAnyVerifiedHotels ? (
        <section
          aria-labelledby={`${baseId}-hotels-heading`}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2
                id={`${baseId}-hotels-heading`}
                className="font-heading text-xl font-bold tracking-tight wrap-break-word text-foreground sm:text-2xl"
              >
                Verified Hotels for Your {durationLabel} Stay
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Real catalog properties in Makkah and Madinah with confirmed
                Haram distances. Select any hotel to prefill your {safeNights}
                -night quote.
              </p>
            </div>

            {hasBothCities ? (
              <div
                role="group"
                aria-label="Filter verified hotels by city"
                className="flex flex-wrap items-center gap-1.5"
              >
                {(
                  [
                    {
                      id: "recommended",
                      label: `Recommended split (${recommendedSplit.length})`,
                    },
                    {
                      id: "makkah",
                      label: `Makkah (${verifiedMakkah.length})`,
                    },
                    {
                      id: "madinah",
                      label: `Madinah (${verifiedMadinah.length})`,
                    },
                  ] as const
                ).map((tab) => {
                  const isActive = effectiveFilter === tab.id
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setHotelFilter(tab.id)}
                      className={cn(
                        "min-h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px disabled:pointer-events-none disabled:opacity-50 motion-reduce:transform-none motion-reduce:transition-none",
                        isActive
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-foreground hover:border-gold-border hover:bg-secondary"
                      )}
                    >
                      {tab.label}
                    </button>
                  )
                })}
              </div>
            ) : null}
          </div>

          <div className={hotelGridClassName}>
            {visibleHotels.map((item) => {
              const isMakkah = item.hotel.city === "makkah"
              const hotelBuilderHref = buildCustomUmrahHref({
                airportCode: activeAirportCode,
                nights: safeNights,
                adults,
                arrivalDate: selectedDateIso || undefined,
                hotelId: item.hotel.id,
              })

              return (
                <article
                  key={item.hotel.id}
                  className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-gold-border"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-secondary">
                    <Image
                      src={item.imageUrl}
                      alt={item.displayName}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                      unoptimized={shouldBypassNextImageOptimization(
                        item.imageUrl
                      )}
                      className="object-cover"
                    />
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-card/95 px-2.5 py-1 text-xs font-semibold text-primary">
                      {isMakkah ? (
                        <KaabaIcon className="size-3.5 text-gold-text" />
                      ) : (
                        <MadinahDomeIcon className="size-3.5 text-gold-text" />
                      )}
                      <span>{isMakkah ? "Makkah" : "Madinah"}</span>
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="min-w-0">
                      <h3 className="font-heading text-base leading-snug font-bold wrap-break-word text-foreground">
                        <Link
                          href={item.hotelHref}
                          className="rounded-sm transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                        >
                          {item.displayName}
                        </Link>
                      </h3>

                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {typeof item.hotel.starRating === "number" &&
                        item.hotel.starRating >= 1 ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-gold-text">
                            <Star
                              className="size-3.5 fill-gold text-gold"
                              aria-hidden="true"
                            />
                            <span>
                              <span className="font-mono tabular-nums">
                                {item.hotel.starRating}
                              </span>
                              -star
                            </span>
                          </span>
                        ) : null}

                        {item.distanceText ? (
                          <span className="inline-flex items-center gap-1">
                            <MapPin
                              className="size-3.5 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <span>{item.distanceText}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <Link
                        href={item.hotelHref}
                        className="inline-flex min-h-9 items-center rounded-sm text-xs font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Hotel details
                      </Link>
                      <Link
                        href={hotelBuilderHref}
                        rel="nofollow"
                        className="inline-flex min-h-9 items-center justify-center rounded-lg bg-secondary px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px active:bg-primary-hover active:text-primary-foreground motion-reduce:transform-none motion-reduce:transition-none"
                      >
                        <span>
                          Select for{" "}
                          <span className="font-mono tabular-nums">
                            {safeNights}N
                          </span>
                        </span>
                      </Link>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      ) : null}
    </div>
  )
}
