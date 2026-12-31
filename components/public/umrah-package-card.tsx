"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowRight,
  Building2,
  Bus,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Footprints,
  Gift,
  Sparkles,
  Star,
} from "lucide-react"
import { AirlineLogo } from "@/components/public/airline-logo"
import { CompareToggleButton } from "@/components/public/compare/compare-toggle-button"
import type {
  BookingModalHotelOption,
  GroupRoomOccupancyTier,
} from "@/components/public/group-booking-modal"
import { formatShortDisplayDate } from "@/lib/domain/date-formatters"
import { formatPkr, getTodayPktIso } from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  formatTierPriceOrOnRequest,
  resolveOrderedHaramainStayDisplay,
  TIER_DISPLAY_LABELS,
} from "@/components/seo/umrah-pricing-helpers"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  formatAirlineShortName,
  formatHotelDisplayName,
  formatPublicHotelDistanceLabel,
} from "@/lib/umrah/display-formatters"

const OCCUPANCY_LABELS: Record<GroupRoomOccupancyTier, string> = {
  sharing: "Sharing Bed",
  quint: "Quint (5-Bed)",
  quad: "Quad (4-Bed)",
  triple: "Triple (3-Bed)",
  double: "Double (2-Bed)",
}

const OCCUPANCY_SHORT_LABELS: Record<GroupRoomOccupancyTier, string> = {
  sharing: "Sharing",
  quint: "Quint",
  quad: "Quad",
  triple: "Triple",
  double: "Double",
}

const TIER_MATRIX_ORDER: readonly GroupRoomOccupancyTier[] = [
  "sharing",
  "quint",
  "quad",
  "triple",
  "double",
]

export interface UmrahPackageCardHotelInput {
  name: string
  starRating?: number | null
  distanceLabel?: string | null
  distanceMeters?: number | null
  accessType?: "walking" | "shuttle" | string | null
}

export interface UmrahPackageCardDepartureInput {
  id: string
  batchCode: string
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  seatsRemaining?: number
  status: string
  departureCity?: {
    cityName: string
    airportCode: string
  } | null
  sharingPriceOverridePkr?: number | null
  quintPriceOverridePkr?: number | null
  quadPriceOverridePkr?: number | null
  triplePriceOverridePkr?: number | null
  doublePriceOverridePkr?: number | null
  outboundFlightNumber?: string | null
  returnFlightNumber?: string | null
  flightScheduleSummary?: string | null
  baggageAllowance?: string | null
  routingNote?: string | null
  arrivalAirportCode?: string | null
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
  segments?: {
    readonly outbound?: ReadonlyArray<{
      readonly departureAirportCode?: string | null
      readonly arrivalAirportCode?: string | null
      readonly flightNumber?: string | null
      readonly departureTime?: string | null
      readonly arrivalTime?: string | null
    }> | null
    readonly return?: ReadonlyArray<{
      readonly departureAirportCode?: string | null
      readonly arrivalAirportCode?: string | null
      readonly flightNumber?: string | null
      readonly departureTime?: string | null
      readonly arrivalTime?: string | null
    }> | null
  } | null
}

export interface UmrahPackageCardItem {
  id: string
  slug: string
  title: string
  tier: string
  packageMode?: "with_flight" | "land_only"
  citySequence?: string | null
  stayLegsJson?: ReadonlyArray<{
    readonly city: "makkah" | "madinah"
    readonly nights: number
  }> | null
  durationDays: number
  makkahNights: number
  madinahNights: number
  includesVisa?: boolean
  includesTransport?: boolean
  includesZiyarat?: boolean
  sharingPricePkr?: number | null
  quintPricePkr?: number | null
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr?: number | null
  infantPricePkr?: number | null
  giftedInclusions?: ReadonlyArray<string> | null
  multiHotelOptions?: ReadonlyArray<BookingModalHotelOption> | null
  highlights?: ReadonlyArray<string> | null
  airline?:
    | { name: string; iataCode?: string | null; logoUrl?: string | null }
    | string
    | null
  makkahHotel?: UmrahPackageCardHotelInput | null
  madinahHotel?: UmrahPackageCardHotelInput | null
  makkahHotelNameSnapshot?: string | null
  makkahDistanceMeters?: number | null
  makkahStars?: number | null
  makkahIsShuttle?: boolean | null
  madinahHotelNameSnapshot?: string | null
  madinahDistanceMeters?: number | null
  madinahStars?: number | null
  madinahIsShuttle?: boolean | null
  makkahHotelName?: string | null
  makkahHotelStars?: number | null
  madinahHotelName?: string | null
  madinahHotelStars?: number | null
  departures: ReadonlyArray<UmrahPackageCardDepartureInput>
}

export interface UmrahPackageCardProps<
  T extends UmrahPackageCardItem = UmrahPackageCardItem,
> {
  pkg: T
  activeOccupancy?: GroupRoomOccupancyTier
  activeGatewayCode?: string | null
  linkQuery?: {
    city?: string
    tier?: GroupRoomOccupancyTier
  }
  onQuickReserve?: (pkg: T, batchId?: string) => void
  quickReserveLabel?: string
  detailLabel?: string
  quickReserveFirst?: boolean
  showTierMatrix?: boolean
}

function formatCardTierLabel(tier: string): string {
  if (tier in TIER_DISPLAY_LABELS) {
    return TIER_DISPLAY_LABELS[tier as keyof typeof TIER_DISPLAY_LABELS]
  }
  if (tier === "five_star") return "VIP 5-Star"
  return tier.replace(/_/g, " ")
}

function resolveHotelSummary(
  hotel: UmrahPackageCardHotelInput | null | undefined,
  snapshotName: string | null | undefined,
  snapshotStars: number | null | undefined,
  snapshotMeters: number | null | undefined,
  snapshotShuttle: boolean | null | undefined,
  fallbackName: string
): {
  name: string
  stars: number | null
  distanceText: string
  isShuttle: boolean
} {
  const rawName = hotel?.name?.trim() || snapshotName?.trim() || fallbackName
  const name = formatHotelDisplayName(rawName) || fallbackName
  const stars =
    typeof hotel?.starRating === "number" && hotel.starRating > 0
      ? hotel.starRating
      : typeof snapshotStars === "number" && snapshotStars > 0
        ? snapshotStars
        : null
  const meters =
    typeof hotel?.distanceMeters === "number"
      ? hotel.distanceMeters
      : typeof snapshotMeters === "number"
        ? snapshotMeters
        : null
  const distanceLabel =
    formatPublicHotelDistanceLabel(hotel?.distanceLabel) ?? ""
  const isShuttle =
    hotel?.accessType === "shuttle" ||
    snapshotShuttle === true ||
    /shuttle/i.test(distanceLabel) ||
    (meters !== null && meters > 900)
  const distanceText =
    distanceLabel ||
    (meters !== null && meters >= 0
      ? meters === 0
        ? "0m Courtyard"
        : isShuttle
          ? `${meters}m (Shuttle)`
          : `${meters}m Walk`
      : isShuttle
        ? "24/7 Haram Shuttle"
        : "Haramain Vicinity")

  return { name, stars, distanceText, isShuttle }
}

function getLowestPositiveHotelOptionPrice(
  options: ReadonlyArray<BookingModalHotelOption> | null | undefined
): number {
  if (!options || options.length === 0) return 0
  let lowest = 0
  for (const opt of options) {
    const candidates = [
      opt.sharingPricePkr,
      opt.quintPricePkr ?? 0,
      opt.quadPricePkr,
      opt.triplePricePkr,
      opt.doublePricePkr,
    ]
    for (const val of candidates) {
      if (typeof val === "number" && val > 0) {
        if (lowest === 0 || val < lowest) {
          lowest = val
        }
      }
    }
  }
  return lowest
}

export function resolveEffectivePackageTierPrices(
  pkg: UmrahPackageCardItem,
  batch?: UmrahPackageCardDepartureInput | null
): Record<GroupRoomOccupancyTier, number> {
  const sharing =
    batch?.sharingPriceOverridePkr !== null &&
    batch?.sharingPriceOverridePkr !== undefined
      ? batch.sharingPriceOverridePkr
      : typeof pkg.sharingPricePkr === "number"
        ? pkg.sharingPricePkr
        : pkg.quadPricePkr

  const quint =
    batch?.quintPriceOverridePkr !== null &&
    batch?.quintPriceOverridePkr !== undefined
      ? batch.quintPriceOverridePkr
      : typeof pkg.quintPricePkr === "number"
        ? pkg.quintPricePkr
        : 0

  const quad = batch?.quadPriceOverridePkr ?? pkg.quadPricePkr
  const triple = batch?.triplePriceOverridePkr ?? pkg.triplePricePkr
  const double = batch?.doublePriceOverridePkr ?? pkg.doublePricePkr

  return { sharing, quint, quad, triple, double }
}

function buildPackageDetailHref(
  slug: string,
  linkQuery?: { city?: string; tier?: GroupRoomOccupancyTier }
): string {
  const params = new URLSearchParams()
  if (linkQuery?.city) {
    params.set("city", linkQuery.city.toUpperCase())
  }
  if (linkQuery?.tier) {
    params.set("tier", linkQuery.tier)
  }
  const qs = params.toString()
  return qs ? `/umrah-packages/${slug}?${qs}` : `/umrah-packages/${slug}`
}

export function UmrahPackageCard<T extends UmrahPackageCardItem>({
  pkg,
  activeOccupancy = "quad",
  activeGatewayCode = null,
  linkQuery,
  onQuickReserve,
  quickReserveLabel = "Reserve Seats",
  detailLabel = "Full Itinerary",
  quickReserveFirst = false,
  showTierMatrix = true,
}: UmrahPackageCardProps<T>): React.ReactElement {
  const todayPkt = getTodayPktIso()
  const normalizedGateway = activeGatewayCode?.trim().toUpperCase() || null
  const isLandOnly = pkg.packageMode === "land_only"

  const openUpcomingBatches = pkg.departures.filter((d) => {
    const seats =
      typeof d.seatsRemaining === "number"
        ? d.seatsRemaining
        : Math.max(0, d.totalSeats - d.bookedSeats)
    return (
      (d.status === "open" || d.status === "filling_fast") &&
      d.departureDate >= todayPkt &&
      seats > 0
    )
  })

  const orderedBatches = normalizedGateway
    ? [
        ...openUpcomingBatches.filter(
          (d) =>
            d.departureCity?.airportCode.toUpperCase() === normalizedGateway
        ),
        ...openUpcomingBatches.filter(
          (d) =>
            d.departureCity?.airportCode.toUpperCase() !== normalizedGateway
        ),
      ]
    : openUpcomingBatches

  const primaryBatch = orderedBatches[0] ?? pkg.departures[0] ?? null
  const primarySeatsRemaining = primaryBatch
    ? typeof primaryBatch.seatsRemaining === "number"
      ? primaryBatch.seatsRemaining
      : Math.max(0, primaryBatch.totalSeats - primaryBatch.bookedSeats)
    : 0

  const detailHref = buildPackageDetailHref(pkg.slug, linkQuery)

  const tierPrices = resolveEffectivePackageTierPrices(pkg, primaryBatch)
  const positiveCompareTiers = TIER_MATRIX_ORDER.map(
    (tierKey) => tierPrices[tierKey]
  ).filter(
    (price) => typeof price === "number" && Number.isFinite(price) && price > 0
  )
  const compareLeadPricePkr =
    positiveCompareTiers.length > 0 ? Math.min(...positiveCompareTiers) : null
  const activeFormatted = formatTierPriceOrOnRequest(
    tierPrices[activeOccupancy]
  )
  const infantRate =
    typeof pkg.infantPricePkr === "number" && pkg.infantPricePkr > 0
      ? pkg.infantPricePkr
      : null
  const infantFormatted = formatTierPriceOrOnRequest(infantRate)
  const childNoBedRate =
    typeof pkg.childWithoutBedPricePkr === "number" &&
    pkg.childWithoutBedPricePkr > 0
      ? pkg.childWithoutBedPricePkr
      : null

  const makkah = resolveHotelSummary(
    pkg.makkahHotel,
    pkg.makkahHotelNameSnapshot ?? pkg.makkahHotelName,
    pkg.makkahStars ?? pkg.makkahHotelStars,
    pkg.makkahDistanceMeters,
    pkg.makkahIsShuttle,
    "Contracted Makkah Hotel"
  )
  const madinah = resolveHotelSummary(
    pkg.madinahHotel,
    pkg.madinahHotelNameSnapshot ?? pkg.madinahHotelName,
    pkg.madinahStars ?? pkg.madinahHotelStars,
    pkg.madinahDistanceMeters,
    pkg.madinahIsShuttle,
    "Contracted Madinah Hotel"
  )

  const airlineName =
    typeof pkg.airline === "string" ? pkg.airline : pkg.airline?.name || null
  const airlineIata =
    typeof pkg.airline === "object" && pkg.airline !== null
      ? pkg.airline.iataCode || null
      : null
  const airlineLogoUrl =
    typeof pkg.airline === "object" && pkg.airline !== null
      ? pkg.airline.logoUrl || null
      : null
  const shortAirlineName = formatAirlineShortName(airlineName, airlineIata)

  const hotelOptionsCount = pkg.multiHotelOptions?.length ?? 0
  const lowestOptionPrice = getLowestPositiveHotelOptionPrice(
    pkg.multiHotelOptions
  )

  const visibleBatches = orderedBatches.slice(0, 3)
  const isUrgentSeats =
    primaryBatch !== null &&
    primarySeatsRemaining > 0 &&
    (primarySeatsRemaining <= 10 || primaryBatch.status === "filling_fast")

  const gifts = (pkg.giftedInclusions ?? []).slice(0, 2)
  const inclusionsList = [
    pkg.includesVisa !== false ? "Saudi E-Visa" : null,
    pkg.includesTransport !== false ? "KSA Transfers" : null,
    pkg.includesZiyarat !== false ? "Guided Ziyarat" : null,
  ].filter((item): item is string => Boolean(item))

  const originAirport =
    primaryBatch?.departureCity?.airportCode?.toUpperCase() || null
  const orderedStay = resolveOrderedHaramainStayDisplay({
    arrivalAirportCode: primaryBatch?.arrivalAirportCode,
    citySequence: pkg.citySequence,
    stays: pkg.stayLegsJson,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    packageMode: pkg.packageMode,
  })
  const stopInfo = formatFlightStopSummary({
    isDirect: primaryBatch?.isDirect,
    stopsCount: primaryBatch?.stopsCount,
    viaAirportCode: primaryBatch?.viaAirportCode,
    segments: primaryBatch?.segments,
  })

  return (
    <article className="group @container flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-colors hover:border-gold-border motion-reduce:transition-none">
      <div className="flex flex-1 flex-col">
        {/* Top Specification Header Band (Deep Haramain Emerald, 100% image-free) */}
        <div className="relative overflow-hidden bg-primary px-5 py-3.5 text-primary-foreground">
          <div
            aria-hidden="true"
            className="bg-haramain-dark-pattern pointer-events-none absolute inset-0 opacity-45"
          />
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
            {/* Left: Package Mode & Airline / Route Pill */}
            <div className="flex flex-wrap items-center gap-2">
              {isLandOnly ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-sidebar/70 px-2.5 py-0.5 text-xs font-semibold text-gold">
                  <Compass className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>Land-Only</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-sidebar/70 py-0.5 pr-2.5 pl-1 text-xs font-semibold text-white">
                  <AirlineLogo
                    iataCode={airlineIata}
                    airlineName={shortAirlineName}
                    logoUrl={airlineLogoUrl}
                    size="xs"
                  />
                  <span>
                    {airlineName || airlineIata
                      ? shortAirlineName
                      : "Group Airfare"}
                  </span>
                </span>
              )}

              {!isLandOnly && originAirport ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-gold tabular-nums">
                  <span>{originAirport}</span>
                  <ArrowRight className="size-3" aria-hidden="true" />
                  <span>{orderedStay.arrivalAirportCode ?? "JED"}</span>
                </span>
              ) : isLandOnly ? (
                <span className="text-xs font-medium text-primary-foreground/85">
                  Ground &amp; Sanctuary
                </span>
              ) : null}

              {!isLandOnly && !stopInfo.isDirect ? (
                <span className="inline-flex items-center rounded-full border border-gold/45 bg-sidebar/75 px-2 py-0.5 font-mono text-xs font-semibold text-gold tabular-nums">
                  {stopInfo.badgeLabel}
                </span>
              ) : null}

              {orderedStay.startsInMadinah ? (
                <span className="inline-flex items-center rounded-full border border-gold/45 bg-sidebar/75 px-2 py-0.5 font-mono text-xs font-semibold text-gold tabular-nums">
                  {orderedStay.sequencePill}
                </span>
              ) : null}
            </div>

            {/* Right: Duration & Night Split */}
            <div className="inline-flex items-center gap-2 rounded-full bg-sidebar/75 px-2.5 py-0.5 text-xs font-medium text-white tabular-nums">
              <Clock className="size-3 shrink-0 text-gold" aria-hidden="true" />
              <span className="font-bold">
                <span className="font-mono">{pkg.durationDays}</span> Days
              </span>
              <span className="text-primary-foreground/80">
                {orderedStay.startsInMadinah ? (
                  <>
                    <span className="font-mono">{pkg.madinahNights}</span>N
                    Madinah /{" "}
                    <span className="font-mono">{pkg.makkahNights}</span>N
                    Makkah
                  </>
                ) : (
                  <>
                    <span className="font-mono">{pkg.makkahNights}</span>N
                    Makkah /{" "}
                    <span className="font-mono">{pkg.madinahNights}</span>N
                    Madinah
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="flex flex-1 flex-col gap-3.5 p-5">
          {/* Tier Badge, Mode Tag & Urgent Seat Status */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                className={
                  pkg.tier === "vip_5star" ||
                  pkg.tier === "gold" ||
                  pkg.tier === "five_star"
                    ? "border-gold-border bg-accent text-xs font-semibold text-gold-text"
                    : "border-border bg-secondary text-xs font-semibold text-gold-text"
                }
              >
                <Sparkles
                  className="size-3 text-gold-text"
                  aria-hidden="true"
                />
                <span>{formatCardTierLabel(pkg.tier)}</span>
              </Badge>

              {hotelOptionsCount > 1 ? (
                <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                  +{hotelOptionsCount} Hotel Categories Available
                </span>
              ) : hotelOptionsCount === 1 ? (
                <span className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                  1 Selectable Hotel Tier
                </span>
              ) : null}
            </div>

            {isUrgentSeats ? (
              <span
                className={
                  primarySeatsRemaining <= 5
                    ? "inline-flex items-center gap-1 rounded-full bg-status-danger-bg px-2.5 py-0.5 text-xs font-semibold text-status-danger tabular-nums"
                    : "inline-flex items-center gap-1 rounded-full bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning tabular-nums"
                }
              >
                <span>
                  {primarySeatsRemaining <= 5
                    ? "Filling Fast"
                    : "Limited Seats"}
                </span>
                <span className="font-bold tabular-nums">
                  <span className="font-mono">{primarySeatsRemaining}</span>{" "}
                  left
                </span>
              </span>
            ) : null}
          </div>

          {/* Editorial Package Title */}
          <h3 className="text-xl leading-snug font-bold tracking-[-0.02em] text-foreground">
            <Link
              href={detailHref}
              className="inline-block min-h-6 rounded-sm transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              {pkg.title}
            </Link>
          </h3>

          {/* Dual-Sanctuary Architectural Grid (ordered by true city sequence inside flat bg-secondary/65 well) */}
          <div className="grid grid-cols-1 divide-y divide-border/80 rounded-xl bg-secondary/65 text-xs sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {orderedStay.cityOrder.map((cityKey) =>
              cityKey === "makkah" ? (
                <div
                  key="cell-makkah"
                  className="flex min-w-0 flex-col justify-between gap-2 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href="/hotels/makkah"
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Building2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Makkah (
                        <span className="font-mono tabular-nums">
                          {pkg.makkahNights}
                        </span>
                        N)
                      </span>
                    </Link>
                    {makkah.stars ? (
                      <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-gold-text tabular-nums">
                        <Star
                          className="size-3 fill-gold text-gold-text"
                          aria-hidden="true"
                        />
                        <span>{makkah.stars}</span>
                      </span>
                    ) : null}
                  </div>

                  <span className="line-clamp-2 text-sm font-semibold text-foreground">
                    {makkah.name}
                  </span>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {makkah.distanceText}
                    </span>
                    <span
                      className={
                        makkah.isShuttle
                          ? "inline-flex shrink-0 items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-gold-text"
                          : "inline-flex shrink-0 items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-primary"
                      }
                    >
                      {makkah.isShuttle ? (
                        <Bus className="size-3" aria-hidden="true" />
                      ) : (
                        <Footprints className="size-3" aria-hidden="true" />
                      )}
                      <span>{makkah.isShuttle ? "Shuttle" : "Walk"}</span>
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  key="cell-madinah"
                  className="flex min-w-0 flex-col justify-between gap-2 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href="/hotels/madinah"
                      className="inline-flex items-center gap-1 font-semibold text-gold-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Building2
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Madinah (
                        <span className="font-mono tabular-nums">
                          {pkg.madinahNights}
                        </span>
                        N)
                      </span>
                    </Link>
                    {madinah.stars ? (
                      <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-gold-text tabular-nums">
                        <Star
                          className="size-3 fill-gold text-gold-text"
                          aria-hidden="true"
                        />
                        <span>{madinah.stars}</span>
                      </span>
                    ) : null}
                  </div>

                  <span className="line-clamp-2 text-sm font-semibold text-foreground">
                    {madinah.name}
                  </span>

                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                      {madinah.distanceText}
                    </span>
                    <span
                      className={
                        madinah.isShuttle
                          ? "inline-flex shrink-0 items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-gold-text"
                          : "inline-flex shrink-0 items-center gap-1 rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-primary"
                      }
                    >
                      {madinah.isShuttle ? (
                        <Bus className="size-3" aria-hidden="true" />
                      ) : (
                        <Footprints className="size-3" aria-hidden="true" />
                      )}
                      <span>{madinah.isShuttle ? "Shuttle" : "Walk"}</span>
                    </span>
                  </div>
                </div>
              )
            )}
          </div>

          {/* Primary Departure Strip OR Land-Only Schedule Summary */}
          {primaryBatch ? (
            <div className="flex flex-col gap-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                  <Calendar
                    className="size-3.5 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>
                    Batch{" "}
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {primaryBatch.batchCode}
                    </span>
                    {primaryBatch.outboundFlightNumber
                      ? ` (${primaryBatch.outboundFlightNumber})`
                      : ""}
                  </span>
                </div>

                <span
                  className={
                    primarySeatsRemaining <= 0 ||
                    primaryBatch.status === "sold_out"
                      ? "rounded-full bg-status-danger-bg px-2.5 py-0.5 text-xs font-semibold text-status-danger tabular-nums"
                      : primarySeatsRemaining <= 5
                        ? "rounded-full bg-status-danger-bg px-2.5 py-0.5 text-xs font-semibold text-status-danger tabular-nums"
                        : primarySeatsRemaining <= 10
                          ? "rounded-full bg-status-warning-bg px-2.5 py-0.5 text-xs font-semibold text-status-warning tabular-nums"
                          : "rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums"
                  }
                >
                  {primarySeatsRemaining <= 0 ||
                  primaryBatch.status === "sold_out"
                    ? "Sold Out"
                    : `${primarySeatsRemaining} ${primarySeatsRemaining === 1 ? "seat" : "seats"} left`}
                </span>
              </div>

              {visibleBatches.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {visibleBatches.map((batch) => {
                    const code =
                      batch.departureCity?.airportCode.toUpperCase() || "PAK"
                    const seats =
                      typeof batch.seatsRemaining === "number"
                        ? batch.seatsRemaining
                        : Math.max(0, batch.totalSeats - batch.bookedSeats)
                    const isHighlighted =
                      normalizedGateway !== null && code === normalizedGateway
                    return (
                      <span
                        key={batch.id}
                        className={
                          isHighlighted
                            ? "inline-flex items-center gap-1.5 rounded-lg border border-primary bg-primary/10 px-2 py-1 text-xs font-semibold text-primary tabular-nums"
                            : "inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2 py-1 text-xs font-medium text-foreground tabular-nums"
                        }
                      >
                        <span className="font-mono font-semibold">{code}</span>
                        <span className="text-muted-foreground">
                          {formatShortDisplayDate(batch.departureDate)}
                        </span>
                        <span className="font-semibold text-primary">
                          <span className="font-mono tabular-nums">
                            {seats}
                          </span>{" "}
                          left
                        </span>
                      </span>
                    )
                  })}
                </div>
              ) : null}
            </div>
          ) : isLandOnly ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/55 px-3 py-2 text-xs">
              <span className="font-semibold text-primary">
                Flexible Arrival Dates (Flights Excluded)
              </span>
              <span className="font-medium text-gold-text">
                Year-Round Ground Package
              </span>
            </div>
          ) : null}

          {/* Multi-Hotel Options Starting Price Strip */}
          {hotelOptionsCount > 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-accent/65 px-3 py-1.5 text-xs">
              <span className="font-semibold text-primary tabular-nums">
                {`${hotelOptionsCount} Selectable Hotel ${hotelOptionsCount === 1 ? "Tier" : "Tiers"}`}
              </span>
              {lowestOptionPrice > 0 ? (
                <span className="shrink-0 font-semibold text-primary">
                  From{" "}
                  <span className="font-mono font-bold tabular-nums">
                    {formatPkr(lowestOptionPrice)}
                  </span>
                </span>
              ) : (
                <span className="shrink-0 font-semibold text-gold-text">
                  On Request
                </span>
              )}
            </div>
          ) : null}

          {/* Core Inclusions & Gifted Perks Chips */}
          {inclusionsList.length > 0 || gifts.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {inclusionsList.map((inc) => (
                <span
                  key={inc}
                  className="inline-flex items-center gap-1 rounded-lg bg-secondary/75 px-2.5 py-1 text-xs font-medium text-primary"
                >
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  <span>{inc}</span>
                </span>
              ))}
              {gifts.map((gift) => (
                <span
                  key={gift}
                  className="inline-flex items-center gap-1 rounded-lg bg-accent/55 px-2.5 py-1 text-xs font-medium text-foreground"
                >
                  <Gift className="size-3 text-gold-text" aria-hidden="true" />
                  <span>{gift}</span>
                </span>
              ))}
            </div>
          ) : null}

          {/* 5-Tier Room Rate Matrix (Sharing, Quint, Quad, Triple, Double) */}
          {showTierMatrix ? (
            <div className="mt-auto grid grid-cols-2 gap-1.5 pt-1 text-center @[340px]:grid-cols-3 @[470px]:grid-cols-5">
              {TIER_MATRIX_ORDER.map((tierKey) => {
                const formatted = formatTierPriceOrOnRequest(
                  tierPrices[tierKey]
                )
                const isActiveTier = activeOccupancy === tierKey
                return (
                  <div
                    key={tierKey}
                    className={
                      isActiveTier
                        ? "rounded-lg border border-primary bg-primary/10 px-1.5 py-1.5"
                        : "rounded-lg border border-border/80 bg-secondary/55 px-1.5 py-1.5"
                    }
                  >
                    <span
                      className={
                        isActiveTier
                          ? "block text-xs font-bold text-primary"
                          : "block text-xs font-medium text-muted-foreground"
                      }
                    >
                      {OCCUPANCY_SHORT_LABELS[tierKey]}
                    </span>
                    {formatted.isBookable ? (
                      <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                        {formatted.label}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-gold-text">
                        On Request
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          ) : null}
        </div>
      </div>

      {/* Dynamic Active Occupancy Price & Dual Action Footer */}
      <div className="flex flex-col gap-3 border-t border-border bg-secondary/45 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted-foreground">
            {OCCUPANCY_LABELS[activeOccupancy]} Per Pilgrim
          </span>
          {activeFormatted.isBookable ? (
            <span className="font-mono text-lg font-extrabold text-primary tabular-nums sm:text-xl">
              {activeFormatted.label}
            </span>
          ) : (
            <span className="text-lg font-bold text-gold-text">On Request</span>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span>
              Infant:{" "}
              {infantFormatted.isBookable ? (
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {infantFormatted.label}
                </span>
              ) : (
                <span className="font-semibold text-gold-text">On Request</span>
              )}{" "}
              (0 bed, 0 seat)
            </span>
            {childNoBedRate !== null ? (
              <span>
                Child (No Bed):{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {formatPkr(childNoBedRate)}
                </span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {quickReserveFirst && onQuickReserve ? (
            <>
              <Button
                type="button"
                onClick={() => onQuickReserve(pkg, primaryBatch?.id)}
                className="min-h-11 flex-1 bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:flex-initial"
              >
                {quickReserveLabel}
              </Button>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={detailHref} />}
                className="min-h-11 border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:border-gold-border hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
              >
                <span>{detailLabel}</span>
                <ArrowRight
                  data-icon="inline-end"
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
              </Button>
            </>
          ) : (
            <>
              <Button
                nativeButton={false}
                render={<Link href={detailHref} />}
                className="min-h-11 flex-1 bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:flex-initial"
              >
                <span>{detailLabel}</span>
                <ArrowRight
                  data-icon="inline-end"
                  className="size-3.5"
                  aria-hidden="true"
                />
              </Button>
              {onQuickReserve ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onQuickReserve(pkg, primaryBatch?.id)}
                  className="min-h-11 border-border bg-background px-3.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
                >
                  {quickReserveLabel}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={`${detailHref}#reserve-seats`} />}
                  className="min-h-11 border-border bg-background px-3.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
                >
                  {quickReserveLabel}
                </Button>
              )}
            </>
          )}
          <CompareToggleButton
            size="sm"
            className="min-h-11 px-3 text-xs font-semibold"
            item={{
              id: pkg.id,
              slug: pkg.slug,
              title: pkg.title,
              leadPricePkr: compareLeadPricePkr,
              packageMode: pkg.packageMode ?? "with_flight",
              durationDays: pkg.durationDays,
            }}
          />
        </div>
      </div>
    </article>
  )
}
