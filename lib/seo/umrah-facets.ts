import { cache } from "react"
import type { Metadata } from "next"
import { formatAirlineShortName } from "@/lib/umrah/display-formatters"
import type { FaqJsonLdItem } from "@/lib/seo/json-ld"
import { buildPublicMetadata, CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  getPublicGroupPackagesSummary,
  type PublicGroupPackageDto,
} from "@/lib/seo/public-queries"
import {
  ALL_PAKISTAN_GATEWAY_CITIES,
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
  type PakistanGatewayCityInfo,
  type PakistanGatewayCitySlug,
} from "@/lib/seo/slugs"
import {
  getPublicUmrahMatrixIndexEntries,
  getPublicUmrahMatrixSnapshot,
  queryPublicUmrahFlightBoard,
  type PublicFlightGroupCardDto,
  type PublicFlightHotelOptionDto,
  type UmrahBoardDateStripItem,
  type UmrahBoardFacetItem,
  type UmrahBoardFilterInput,
  type UmrahBoardResultDto,
  type UmrahBoardSort,
  type UmrahRoomOccupancyKey,
} from "@/lib/umrah/flight-matrix-engine"

export type UmrahDurationFacetSlug =
  "7-days" | "10-days" | "15-days" | "21-days" | "28-days"

export const NATIONAL_UMRAH_DURATION_SLUGS = [
  "7-days",
  "10-days",
  "15-days",
  "21-days",
  "28-days",
] as const

export type NationalUmrahDurationSlug =
  (typeof NATIONAL_UMRAH_DURATION_SLUGS)[number]

export interface NationalUmrahGatewayBreakdownRow {
  citySlug: PakistanGatewayCitySlug
  cityName: string
  airportCode: string
  href: string
  flightsCount: number
  lowestPkr: number | null
}

export interface NationalUmrahDurationPageData {
  facet: UmrahDurationFacetDefinition
  canonicalPath: string
  canonicalUrl: string
  h1: string
  heroLead: string
  nightSplitSummary: string
  visaGuidance: string
  editorialSections: UmrahFacetEditorialSection[]
  faqs: FaqJsonLdItem[]
  stats: UmrahFacetStats
  boardData: UmrahBoardResultDto
  boardFilters: UmrahBoardFilterInput
  gatewayBreakdown: NationalUmrahGatewayBreakdownRow[]
  airlineBreakdown: UmrahFacetAirlineRow[]
  siblingDurations: ReadonlyArray<{
    slug: NationalUmrahDurationSlug
    label: string
    href: string
    flightsCount: number
  }>
}

export type UmrahTierFacetSlug = "economy" | "3-star" | "4-star" | "5-star"

export type UmrahFacetKind = "duration" | "month" | "tier"

export interface UmrahDurationFacetDefinition {
  kind: "duration"
  slug: UmrahDurationFacetSlug
  label: string
  shortLabel: string
  minDays: number
  maxDays: number
  plannerNights: number
  makkahNights: number
  madinahNights: number
}

export interface UmrahMonthFacetDefinition {
  kind: "month"
  slug: string
  label: string
  shortLabel: string
  year: number
  monthIndex: number
  monthName: string
  monthSlug: string
  monthKey: string
  monthStartIso: string
  monthEndIso: string
  plannerNights: number
}

export interface UmrahTierFacetDefinition {
  kind: "tier"
  slug: UmrahTierFacetSlug
  label: string
  shortLabel: string
  plannerNights: number
}

export type UmrahFacetDefinition =
  | UmrahDurationFacetDefinition
  | UmrahMonthFacetDefinition
  | UmrahTierFacetDefinition

export interface UmrahFacetStats {
  matchingFlightsCount: number
  matchingCombinationsCount: number
  lowestQuadPkr: number | null
  highestPkr: number | null
  carrierNames: string[]
  closestMakkahMeters: number | null
}

export interface UmrahFacetEditorialSection {
  heading: string
  badge: string
  body: string
}

export interface UmrahFacetAirlineRow {
  airlineName: string
  airlineIata: string | null
  flightsCount: number
  lowestPkr: number | null
}

export interface UmrahFacetNavLink {
  slug: string
  label: string
  kind: UmrahFacetKind
  href: string
  anchorText: string
  flightsCount?: number
}

export interface UmrahFacetPageData {
  gateway: PakistanGatewayCityInfo
  facet: UmrahFacetDefinition
  canonicalPath: string
  canonicalUrl: string
  shouldIndex: boolean
  h1: string
  heroLead: string
  nightSplitSummary: string
  visaGuidance: string
  gatewayBriefing: string
  editorialSections: UmrahFacetEditorialSection[]
  faqs: FaqJsonLdItem[]
  stats: UmrahFacetStats
  boardData: UmrahBoardResultDto
  boardFilters: UmrahBoardFilterInput
  airlineBreakdown: UmrahFacetAirlineRow[]
  siblingFacets: UmrahFacetNavLink[]
}

export const UMRAH_DURATION_FACETS: readonly UmrahDurationFacetDefinition[] = [
  {
    kind: "duration",
    slug: "7-days",
    label: "7 Days",
    shortLabel: "7D",
    minDays: 5,
    maxDays: 8,
    plannerNights: 7,
    makkahNights: 4,
    madinahNights: 3,
  },
  {
    kind: "duration",
    slug: "10-days",
    label: "10 Days",
    shortLabel: "10D",
    minDays: 9,
    maxDays: 12,
    plannerNights: 10,
    makkahNights: 5,
    madinahNights: 5,
  },
  {
    kind: "duration",
    slug: "15-days",
    label: "15 Days",
    shortLabel: "15D",
    minDays: 13,
    maxDays: 18,
    plannerNights: 14,
    makkahNights: 7,
    madinahNights: 7,
  },
  {
    kind: "duration",
    slug: "21-days",
    label: "21 Days",
    shortLabel: "21D",
    minDays: 19,
    maxDays: 24,
    plannerNights: 21,
    makkahNights: 11,
    madinahNights: 10,
  },
  {
    kind: "duration",
    slug: "28-days",
    label: "28 Days",
    shortLabel: "28D",
    minDays: 25,
    maxDays: 30,
    plannerNights: 28,
    makkahNights: 14,
    madinahNights: 14,
  },
] as const

export const UMRAH_TIER_FACETS: readonly UmrahTierFacetDefinition[] = [
  {
    kind: "tier",
    slug: "economy",
    label: "Economy",
    shortLabel: "Economy",
    plannerNights: 14,
  },
  {
    kind: "tier",
    slug: "3-star",
    label: "3-Star",
    shortLabel: "3-Star",
    plannerNights: 14,
  },
  {
    kind: "tier",
    slug: "4-star",
    label: "4-Star",
    shortLabel: "4-Star",
    plannerNights: 14,
  },
  {
    kind: "tier",
    slug: "5-star",
    label: "5-Star",
    shortLabel: "5-Star",
    plannerNights: 14,
  },
] as const

const EVERGREEN_TIER_1_GATEWAY_SLUGS: ReadonlySet<PakistanGatewayCitySlug> =
  new Set<PakistanGatewayCitySlug>(["lahore", "karachi", "islamabad"])

/**
 * Core Tier-1 gateway duration & hotel-tier spokes (`from-lahore/15-days`, etc.)
 * carry 800+ words of unique editorial + prefilled Custom Builder + 308 expired-package
 * redirect targets, so they remain indexable even between fixed airline group blocks.
 * Ephemeral monthly facets and Tier-2 regional airports still require >= 1 active flight.
 */
export function isEvergreenCoreUmrahFacet(
  gatewaySlug: PakistanGatewayCitySlug,
  facet: Pick<UmrahFacetDefinition, "kind">
): boolean {
  return (
    EVERGREEN_TIER_1_GATEWAY_SLUGS.has(gatewaySlug) &&
    (facet.kind === "duration" || facet.kind === "tier")
  )
}

const MONTH_FACET_REGEX =
  /^(january|february|march|april|may|june|july|august|september|october|november|december)-20(2[6-9]|3[0-5])$/

const CALENDAR_MONTHS = [
  { slug: "january", name: "January", short: "Jan" },
  { slug: "february", name: "February", short: "Feb" },
  { slug: "march", name: "March", short: "Mar" },
  { slug: "april", name: "April", short: "Apr" },
  { slug: "may", name: "May", short: "May" },
  { slug: "june", name: "June", short: "Jun" },
  { slug: "july", name: "July", short: "Jul" },
  { slug: "august", name: "August", short: "Aug" },
  { slug: "september", name: "September", short: "Sep" },
  { slug: "october", name: "October", short: "Oct" },
  { slug: "november", name: "November", short: "Nov" },
  { slug: "december", name: "December", short: "Dec" },
] as const

function getCurrentPktYearMonth(now: Date = new Date()): {
  year: number
  monthIndex: number
} {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
  }).format(now)
  const match = /^(\d{4})-(\d{2})$/.exec(formatted.trim())
  if (match) {
    return {
      year: Number.parseInt(match[1]!, 10),
      monthIndex: Number.parseInt(match[2]!, 10) - 1,
    }
  }
  const utc = new Date(now.getTime() + 5 * 60 * 60 * 1000)
  return { year: utc.getUTCFullYear(), monthIndex: utc.getUTCMonth() }
}

function daysInGregorianMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
}

export function getRollingMonthFacets(
  now: Date = new Date(),
  count = 12
): UmrahMonthFacetDefinition[] {
  const { year: startYear, monthIndex: startMonth } =
    getCurrentPktYearMonth(now)
  const safeCount = Math.max(1, Math.min(12, Math.floor(count)))
  const list: UmrahMonthFacetDefinition[] = []

  for (let offset = 0; offset < safeCount; offset += 1) {
    const totalMonths = startYear * 12 + startMonth + offset
    const year = Math.floor(totalMonths / 12)
    const monthIndex = totalMonths % 12
    const monthMeta = CALENDAR_MONTHS[monthIndex]!
    const monthNumber = String(monthIndex + 1).padStart(2, "0")
    const endDay = String(daysInGregorianMonth(year, monthIndex)).padStart(
      2,
      "0"
    )
    const slug = `${monthMeta.slug}-${year}`
    if (!MONTH_FACET_REGEX.test(slug)) continue

    list.push({
      kind: "month",
      slug,
      label: `${monthMeta.name} ${year}`,
      shortLabel: `${monthMeta.short} ${year}`,
      year,
      monthIndex,
      monthName: monthMeta.name,
      monthSlug: monthMeta.slug,
      monthKey: `${year}-${monthNumber}`,
      monthStartIso: `${year}-${monthNumber}-01`,
      monthEndIso: `${year}-${monthNumber}-${endDay}`,
      plannerNights: 14,
    })
  }

  return list
}

export function resolveUmrahFacetGatewayCity(
  rawCity: string | null | undefined
): PakistanGatewayCityInfo | null {
  const cleaned = (rawCity ?? "")
    .trim()
    .toLowerCase()
    .replace(/^from-/, "")
  if (
    !(ALL_PAKISTAN_GATEWAY_CITY_SLUGS as readonly string[]).includes(cleaned)
  ) {
    return null
  }
  return ALL_PAKISTAN_GATEWAY_CITIES[cleaned as PakistanGatewayCitySlug]
}

export function parseUmrahFacetSlug(
  rawFacet: string | null | undefined,
  now: Date = new Date()
): UmrahFacetDefinition | null {
  const cleaned = (rawFacet ?? "").trim().toLowerCase()
  if (!cleaned) return null

  const durationMatch = UMRAH_DURATION_FACETS.find((d) => d.slug === cleaned)
  if (durationMatch) return durationMatch

  const tierMatch = UMRAH_TIER_FACETS.find((t) => t.slug === cleaned)
  if (tierMatch) return tierMatch

  if (!MONTH_FACET_REGEX.test(cleaned)) {
    return null
  }

  const rollingMonths = getRollingMonthFacets(now, 12)
  return rollingMonths.find((m) => m.slug === cleaned) ?? null
}

const LEGACY_FACET_SLUG_ALIASES: Readonly<Record<string, string>> = {
  "7-day": "7-days",
  "10-day": "10-days",
  "14-day": "15-days",
  "14-days": "15-days",
  "15-day": "15-days",
  "20-day": "21-days",
  "20-days": "21-days",
  "21-day": "21-days",
  "28-day": "28-days",
  "30-day": "28-days",
  "30-days": "28-days",
}

/**
 * Resolves non-canonical or legacy Umrah facet route combinations (e.g. `economy-Economy`,
 * `3-star-3-Star`, `14-days`, or uppercase gateway/facet segments) to their canonical
 * `/umrah-packages/from-{gateway}/{facet}` target for a clean `308 Permanent Redirect`.
 */
export function resolveLegacyUmrahFacetRedirectPath(
  rawGatewaySegment: string | null | undefined,
  rawFacetSegment: string | null | undefined,
  now: Date = new Date()
): string | null {
  const trimmedGateway = (rawGatewaySegment ?? "").trim()
  const trimmedFacet = (rawFacetSegment ?? "").trim()
  if (!trimmedGateway || !trimmedFacet) return null
  if (!/^from-/i.test(trimmedGateway)) return null

  const gateway = resolveUmrahFacetGatewayCity(trimmedGateway)
  if (!gateway) return null

  let candidateFacet = trimmedFacet.toLowerCase()
  const duplicatedHalf = /^([a-z0-9-]+)-\1$/.exec(candidateFacet)
  if (duplicatedHalf?.[1]) {
    candidateFacet = duplicatedHalf[1]
  }
  candidateFacet = LEGACY_FACET_SLUG_ALIASES[candidateFacet] ?? candidateFacet

  const parsedFacet = parseUmrahFacetSlug(candidateFacet, now)
  if (!parsedFacet) return null

  const canonicalGatewaySeg = `from-${gateway.slug}`
  if (
    trimmedGateway === canonicalGatewaySeg &&
    trimmedFacet === parsedFacet.slug
  ) {
    return null
  }

  return `/umrah-packages/${canonicalGatewaySeg}/${parsedFacet.slug}`
}

function getDurationBoundsArray(d: UmrahDurationFacetDefinition): number[] {
  const days: number[] = []
  for (let day = d.minDays; day <= d.maxDays; day += 1) {
    days.push(day)
  }
  return days
}

export function doesHotelOptionMatchTierFacet(
  opt: PublicFlightHotelOptionDto | null | undefined,
  tierSlug: UmrahTierFacetSlug
): boolean {
  if (!opt) return false
  const makkahStars = opt.makkahStars ?? null
  const madinahStars = opt.madinahStars ?? null
  const isShuttle = Boolean(opt.makkahIsShuttle)
  const meters = opt.makkahDistanceMeters ?? null

  if (tierSlug === "economy") {
    return (
      isShuttle ||
      (meters !== null && meters >= 900) ||
      (makkahStars !== null && makkahStars <= 2)
    )
  }

  if (tierSlug === "3-star") {
    return makkahStars === 3 || madinahStars === 3
  }

  if (tierSlug === "4-star") {
    return makkahStars === 4 || madinahStars === 4
  }

  return makkahStars === 5 || madinahStars === 5
}

function doesLeadCardMatchTierFacet(
  card: PublicFlightGroupCardDto,
  tierSlug: UmrahTierFacetSlug,
  pkg: PublicGroupPackageDto | undefined
): boolean {
  const opt = card.previewOption
  const makkahStars =
    opt?.makkahStars ?? pkg?.makkahHotel?.starRating ?? pkg?.makkahStars ?? null
  const madinahStars =
    opt?.madinahStars ??
    pkg?.madinahHotel?.starRating ??
    pkg?.madinahStars ??
    null
  const isShuttle = Boolean(
    opt?.makkahIsShuttle ||
    pkg?.makkahIsShuttle ||
    pkg?.makkahHotel?.accessType === "shuttle"
  )
  const meters = card.closestMakkahMeters ?? opt?.makkahDistanceMeters ?? null

  if (tierSlug === "economy") {
    return (
      card.tier === "economy" ||
      card.tier === "bronze" ||
      isShuttle ||
      (meters !== null && meters >= 900) ||
      (makkahStars !== null && makkahStars <= 2)
    )
  }

  if (tierSlug === "3-star") {
    return (
      makkahStars === 3 ||
      madinahStars === 3 ||
      (card.tier === "silver" && (makkahStars === null || makkahStars === 3))
    )
  }

  if (tierSlug === "4-star") {
    return (
      makkahStars === 4 ||
      madinahStars === 4 ||
      (card.tier === "gold" && makkahStars === 4)
    )
  }

  // 5-star courtyard walking luxury
  return (
    card.tier === "vip_5star" ||
    makkahStars === 5 ||
    madinahStars === 5 ||
    (card.tier === "gold" &&
      (makkahStars === null || makkahStars >= 5) &&
      (meters === null || meters <= 350))
  )
}

export function doesFlightMatchTierFacet(
  card: PublicFlightGroupCardDto,
  tierSlug: UmrahTierFacetSlug,
  pkg: PublicGroupPackageDto | undefined,
  options?: readonly PublicFlightHotelOptionDto[]
): boolean {
  if (doesLeadCardMatchTierFacet(card, tierSlug, pkg)) {
    return true
  }
  if (options && options.length > 0) {
    return options.some((opt) => doesHotelOptionMatchTierFacet(opt, tierSlug))
  }
  return false
}

function doesFlightMatchFacet(
  card: PublicFlightGroupCardDto,
  facet: UmrahFacetDefinition,
  pkgById: ReadonlyMap<string, PublicGroupPackageDto>,
  options?: readonly PublicFlightHotelOptionDto[]
): boolean {
  if (facet.kind === "duration") {
    return (
      card.durationDays >= facet.minDays && card.durationDays <= facet.maxDays
    )
  }
  if (facet.kind === "month") {
    return Boolean(card.outboundDate?.startsWith(`${facet.monthKey}-`))
  }
  return doesFlightMatchTierFacet(
    card,
    facet.slug,
    pkgById.get(card.packageId),
    options
  )
}

function buildFlightOptionLookupKey(
  card: Pick<PublicFlightGroupCardDto, "packageId" | "departureId">
): string {
  return `${card.packageId}::${card.departureId ?? ""}`
}

function projectCardOntoMatchingOptions(
  baseFlight: PublicFlightGroupCardDto,
  matchingOptions: readonly PublicFlightHotelOptionDto[],
  roomType: UmrahBoardFilterInput["roomType"]
): PublicFlightGroupCardDto {
  let lowestMatchingPkr: number | null = null
  let lowestMatchingRoomType: UmrahRoomOccupancyKey | null = null
  let previewOption: PublicFlightHotelOptionDto | null = null
  let bestSortKey = Number.MAX_SAFE_INTEGER
  let closestMakkahMeters: number | null = null

  for (const opt of matchingOptions) {
    if (opt.makkahDistanceMeters !== null) {
      if (
        closestMakkahMeters === null ||
        opt.makkahDistanceMeters < closestMakkahMeters
      ) {
        closestMakkahMeters = opt.makkahDistanceMeters
      }
    }
    const optPrice = getOptionPriceForRoomFilter(opt, roomType)
    const effectiveRoom: UmrahRoomOccupancyKey | null =
      roomType === "any" ? opt.lowestPositiveRoomType : roomType
    const score = optPrice ?? Number.MAX_SAFE_INTEGER
    if (
      previewOption === null ||
      score < bestSortKey ||
      (score === bestSortKey &&
        (opt.makkahDistanceMeters ?? 999_999) <
          (previewOption.makkahDistanceMeters ?? 999_999))
    ) {
      bestSortKey = score
      previewOption = opt
      if (optPrice !== null && optPrice > 0) {
        lowestMatchingPkr = optPrice
        lowestMatchingRoomType = effectiveRoom
      }
    }
  }

  return {
    ...baseFlight,
    matchingOptionsCount: matchingOptions.length,
    lowestMatchingPkr,
    lowestMatchingRoomType,
    previewOption,
    closestMakkahMeters,
  }
}

function computeFacetStats(
  flights: ReadonlyArray<PublicFlightGroupCardDto>
): UmrahFacetStats {
  let lowestQuadPkr: number | null = null
  let highestPkr: number | null = null
  let closestMakkahMeters: number | null = null
  let matchingCombinationsCount = 0
  const carrierSet = new Set<string>()

  for (const flight of flights) {
    matchingCombinationsCount += flight.matchingOptionsCount

    const opt = flight.previewOption
    const quadCandidate =
      opt && opt.quadPricePkr > 0 ? opt.quadPricePkr : flight.lowestMatchingPkr
    if (quadCandidate !== null && quadCandidate > 0) {
      if (lowestQuadPkr === null || quadCandidate < lowestQuadPkr) {
        lowestQuadPkr = quadCandidate
      }
    }

    const highCandidates = [
      opt?.doublePricePkr ?? 0,
      opt?.triplePricePkr ?? 0,
      opt?.quadPricePkr ?? 0,
      flight.lowestMatchingPkr ?? 0,
    ].filter((n) => n > 0)
    for (const val of highCandidates) {
      if (highestPkr === null || val > highestPkr) {
        highestPkr = val
      }
    }

    if (flight.closestMakkahMeters !== null) {
      if (
        closestMakkahMeters === null ||
        flight.closestMakkahMeters < closestMakkahMeters
      ) {
        closestMakkahMeters = flight.closestMakkahMeters
      }
    }

    if (flight.airlineName) {
      carrierSet.add(
        formatAirlineShortName(flight.airlineName, flight.airlineIataCode)
      )
    }
  }

  return {
    matchingFlightsCount: flights.length,
    matchingCombinationsCount,
    lowestQuadPkr,
    highestPkr,
    carrierNames: Array.from(carrierSet).sort(),
    closestMakkahMeters,
  }
}

function computeAirlineBreakdown(
  flights: ReadonlyArray<PublicFlightGroupCardDto>
): UmrahFacetAirlineRow[] {
  const map = new Map<string, UmrahFacetAirlineRow>()
  for (const flight of flights) {
    if (!flight.airlineName) continue
    const shortName = formatAirlineShortName(
      flight.airlineName,
      flight.airlineIataCode
    )
    const key = (flight.airlineIataCode ?? shortName).toUpperCase()
    const price =
      flight.previewOption && flight.previewOption.quadPricePkr > 0
        ? flight.previewOption.quadPricePkr
        : flight.lowestMatchingPkr

    const existing = map.get(key)
    if (existing) {
      existing.flightsCount += 1
      if (
        price !== null &&
        price > 0 &&
        (existing.lowestPkr === null || price < existing.lowestPkr)
      ) {
        existing.lowestPkr = price
      }
    } else {
      map.set(key, {
        airlineName: shortName,
        airlineIata: flight.airlineIataCode,
        flightsCount: 1,
        lowestPkr: price !== null && price > 0 ? price : null,
      })
    }
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      (a.lowestPkr ?? Number.MAX_SAFE_INTEGER) -
        (b.lowestPkr ?? Number.MAX_SAFE_INTEGER) ||
      b.flightsCount - a.flightsCount
  )
}

function formatPkrCompact(amount: number): string {
  const grouped = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `PKR ${grouped}`
}

const CITY_SEASONAL_WEATHER_AND_HUB_FLAVOR: Record<
  PakistanGatewayCitySlug,
  {
    miqatProtocol: string
    corridorHighlight: string
    regionalCatchmentNote: string
    intakeDispatchNote: string
    airportReportingTip: string
  }
> = {
  lahore: {
    miqatProtocol:
      "Lahore departures enter Qarn al-Manazil or Yalamlam roughly 45 minutes before Jeddah arrival. Askari 10 Lahore Cantt pilgrims can complete Ihram preparation inside the Allama Iqbal Terminal ablution lounge.",
    corridorHighlight:
      "Direct wide-body Saudia (SV-735 / SV-739) and PIA (PK-759) schedules depart ten minutes from our Askari 10 headquarters on Airport Road.",
    regionalCatchmentNote:
      "Central Punjab households arriving via Lahore Ring Road (L-20), M-11 Sialkot Motorway, and GT Road N-5 consolidate smoothly into LHE group departures.",
    intakeDispatchNote:
      "Lahore travelers can drop in at Office No. 38, Sector C, Askari 10, Lahore Cantt for face-to-face passport screening, Saudi Visa Bio lighting support, and printed luggage tags.",
    airportReportingTip:
      "Report at Allama Iqbal International (LHE) via the Ring Road Airport Exit 4 hours before takeoff with ANF and FIA check-in buffers.",
  },
  karachi: {
    miqatProtocol:
      "Karachi flights cross the Arabian Sea and enter Miqat Yalamlam in just over 3 hours 25 minutes. Because cabin queues tighten before descent, put on Ihram at Jinnah International Satellite Concourse before boarding.",
    corridorHighlight:
      "Coastal departures from Karachi (KHI) deliver Pakistan's shortest airborne journey to Jeddah (~4h 10m) and Madinah (~4h 15m) with remote WhatsApp passport processing across Sindh.",
    regionalCatchmentNote:
      "Families traveling down the M-9 Motorway from Hyderabad, Sukkur, interior Sindh, and Quetta feeder flights converge directly at Jinnah International Terminal.",
    intakeDispatchNote:
      "Sindh households from Clifton, DHA Karachi, Gulshan, and Hyderabad finish e-visa screening 100% over WhatsApp with optional insured TCS kit courier delivery.",
    airportReportingTip:
      "Leave Shahrah-e-Faisal traffic margin ahead of evening Jinnah International (KHI) Satellite Concourse pushbacks.",
  },
  islamabad: {
    miqatProtocol:
      "Northern wide-body services from Islamabad International (ISB) cross Miqat Qarn al-Manazil ahead of Jeddah landing. Senior pilgrims choosing Madinah-first ISB to MED itineraries fly in normal clothing and enter Ihram later at Abyar Ali.",
    corridorHighlight:
      "Greenfield aerobridge boarding at Fateh Jang serves Rawalpindi, Potohar, Azad Kashmir, Hazara, and Khyber Pakhtunkhwa groups with coordinated November to February motorway fog buffers.",
    regionalCatchmentNote:
      "Dual-national UK and Gulf relatives frequently synchronize arrivals with Rawalpindi, Chakwal, Jhelum, and Mirpur AJK elders using ISB wide-body seats.",
    intakeDispatchNote:
      "Twin-city Islamabad, Rawalpindi, and AJK diaspora families verify passports digitally and receive high-resolution Nusuk vouchers before Fateh Jang departure.",
    airportReportingTip:
      "Plan M-1 / Srinagar Highway travel early to reach Islamabad International (ISB) terminal 4 hours ahead of winter-morning fog windows.",
  },
  multan: {
    miqatProtocol:
      "Southern Punjab flights out of Multan (MUX) connect directly or via Gulf carriers across Miqat Yalamlam. Pilgrims bound for Makkah first prepare Ihram inside Multan International departure halls prior to pushback.",
    corridorHighlight:
      "Multan International Airport saves Southern Punjab elders an overnight road trip to Lahore, pairing direct Saudia and PIA services with Flydubai and SalamAir Umrah blocks.",
    regionalCatchmentNote:
      "Pilgrims from Bahawalpur, Muzaffargarh, Khanewal, Vehari, Lodhran, and Dera Ghazi Khan check in locally at MUX with full Askari 10 digital e-visa support.",
    intakeDispatchNote:
      "Southern Punjab families coordinate B-Forms, passports, and Saudi Visa Bio scans remotely without driving six hours north for paperwork.",
    airportReportingTip:
      "Clear Multan International (MUX) compact concourse desks smoothly 3.5 hours before departure with senior wheelchair requests locked ahead.",
  },
  sialkot: {
    miqatProtocol:
      "Sialkot (SKT) departures crossing Gulf hubs or flying direct into Jeddah align Niyyah at the airborne Miqat announced by flight deck crew, with Ihram donned at Sialkot private terminal or during Dubai/Sharjah transit.",
    corridorHighlight:
      "Built by Sialkot's business community, SKT International delivers swift counter turnaround for industrial-belt families across Gujranwala, Gujrat, Wazirabad, and Narowal.",
    regionalCatchmentNote:
      "Overseas diaspora families from Sialkot and Daska pair local SKT departures with confirmed Haramain hotel vouchers via WhatsApp.",
    intakeDispatchNote:
      "Industrial-belt entrepreneurs from Sialkot, Gujranwala, and Wazirabad verify corporate or family dossiers digitally in under an hour.",
    airportReportingTip:
      "Check in at Sialkot International (SKT) 3.5 hours early via Sambrial road with fast private-terminal baggage handling.",
  },
  faisalabad: {
    miqatProtocol:
      "Faisalabad (LYP) departures connecting through Gulf carriers or seasonal direct blocks enter Ihram cleanly before the final leg into Jeddah (JED), preserving calm transit comfort for parents.",
    corridorHighlight:
      "Central Punjab textile-belt pilgrims depart close to home from Faisalabad International Airport without the extra M-3 highway commute into Lahore.",
    regionalCatchmentNote:
      "Families from Jhang, Sargodha, Toba Tek Singh, Chiniot, and Gojra coordinate passports digitally and collect printed travel kits before departure.",
    intakeDispatchNote:
      "Faisalabad and Sargodha families finalize Saudi e-visas over WhatsApp or drop by our Askari 10 Lahore Cantt desk only 90 minutes via M-3/M-2.",
    airportReportingTip:
      "Arrive at Faisalabad International Airport (LYP) off Jhang Road 3.5 to 4 hours ahead for GCC hub connections.",
  },
  peshawar: {
    miqatProtocol:
      "Bacha Khan International Airport (PEW) departures into Jeddah pass over Miqat Qarn al-Manazil prior to Red Sea descent; male travelers wear stitched-free Ihram in Peshawar before boarding unless landing at Madinah (MED) first.",
    corridorHighlight:
      "Peshawar (PEW) offers frequent Khyber Pakhtunkhwa direct and 1-stop connections via Saudia, PIA, Airblue, SalamAir, Emirates, and Qatar Airways.",
    regionalCatchmentNote:
      "Extended Pashtun households from Mardan, Swat, Nowshera, Charsadda, Kohat, and Swabi travel together on consolidated multi-bed Quad and Quint group manifests.",
    intakeDispatchNote:
      "Peshawar and Swat families coordinate multi-generational male and female passport groups seamlessly through our Pashto/Urdu concierge desk.",
    airportReportingTip:
      "Report at Bacha Khan International (PEW) Mall Road approach 4 hours early for wide-body and GCC Umrah bag tagging.",
  },
  quetta: {
    miqatProtocol:
      "Quetta (UET) Umrah travelers heading first to Makkah prepare Ihram before boarding their Saudi-bound sector so Niyyah and Talbiyah coincide smoothly with the airborne Miqat boundary.",
    corridorHighlight:
      "Quetta International Airport connects Balochistan pilgrims into Jeddah and Madinah through PIA, Flydubai, and SalamAir schedules without requiring surface travel across provinces.",
    regionalCatchmentNote:
      "Pilgrims from Quetta, Chaman, Pishin, Mastung, Zhob, and Kalat complete Saudi Visa Bio digitally from home with Askari 10 verification.",
    intakeDispatchNote:
      "Balochistan travelers complete biometric checks over WhatsApp video support and receive high-DPI printable visa & hotel vouchers by email.",
    airportReportingTip:
      "Plan Samungli Road arrival at Quetta International (UET) 3.5 to 4 hours early for smooth Umrah boarding.",
  },
  "dera-ghazi-khan": {
    miqatProtocol:
      "Dera Ghazi Khan (DGK) travelers flying via UAE hubs or seasonal Saudi sectors prepare Ihram prior to their Jeddah-bound leg unless arriving directly at Madinah (MED) first.",
    corridorHighlight:
      "Dera Ghazi Khan International Airport gives Rajanpur, Layyah, and Taunsa Sharif families a close regional departure point without driving hours north to Lahore.",
    regionalCatchmentNote:
      "Households across Dera Ghazi Khan, Taunsa Sharif, Jampur, Kot Addu, and Rajanpur share consolidated family passport handling with our Askari 10 Lahore desk.",
    intakeDispatchNote:
      "Families verify passports and Saudi Visa Bio digitally over WhatsApp and receive finalized Nusuk hotel vouchers and tickets ahead of departure.",
    airportReportingTip:
      "Reach Dera Ghazi Khan International Airport (DGK) 3.5 hours before departure with printed visa, hotel voucher, and baggage allowances ready.",
  },
  "rahim-yar-khan": {
    miqatProtocol:
      "Rahim Yar Khan (RYK) departures connecting through Abu Dhabi, Dubai, or seasonal direct sectors align Ihram Niyyah ahead of the Jeddah-bound Miqat crossing.",
    corridorHighlight:
      "Shaikh Zayed International Airport (RYK) offers convenient regional departures for Southern Punjab and upper-Sindh border families seeking calm airport transfers.",
    regionalCatchmentNote:
      "Pilgrims from Rahim Yar Khan, Sadiqabad, Khanpur, Liaquatpur, and Ghotki book fixed PKR group departures and custom stays remotely over WhatsApp.",
    intakeDispatchNote:
      "Passports, family B-Forms, and biometric instructions are verified remotely by our Lahore operations team with insured courier delivery if needed.",
    airportReportingTip:
      "Arrive at Shaikh Zayed International Airport (RYK) 3.5 hours early for international check-in and smooth boarding.",
  },
}

const DURATION_EDITORIAL_PROFILES: Record<
  UmrahDurationFacetSlug,
  {
    nightSplitSummary: string
    briefingAngle: string
    pacingTitle: string
    pacingNarrative: string
    splitBadge: string
    splitHeadingSuffix: string
    splitNarrative: string
    visaHeadingSuffix: string
    visaRule: string
    operationalDetail: string
    faqAngleHotel: string
    faqAngleRefundAndSwap: string
  }
> = {
  "7-days": {
    nightSplitSummary: "4 Nights Makkah + 3 Nights Madinah",
    briefingAngle:
      "Seven-day trips fit neatly into one work week plus a weekend, pairing direct flights with close Makkah and Madinah hotels to maximize time at both mosques.",
    pacingTitle: "7-Day Schedule for Short Work Leave",
    pacingNarrative:
      "Built for working professionals and quick family breaks, this seven-day plan skips long shuttle waits by focusing on close Jabal Omar, Clock Tower, and Northern Markaziyah hotels.",
    splitBadge: "Close to Both Harams",
    splitHeadingSuffix: "Flight & Haramain Train Plan",
    splitNarrative:
      "Stay 4 nights in Makkah for your arrival Umrah and Friday prayer, then travel 3 nights to Madinah by Haramain High-Speed Train to save nearly 3 hours on the road.",
    visaHeadingSuffix: "Saudi 30-Day E-Visa & Baggage",
    visaRule:
      "Covered by the standard short-term Saudi Umrah e-visa (up to 30 days) with required medical insurance included.",
    operationalDetail:
      "Pack light with a cabin bag and one compact suitcase, and check the Nusuk app for Rawdah slots as soon as hotel vouchers are issued.",
    faqAngleHotel:
      "On a 7-day trip, hotels within 200m of King Abdulaziz Gate and Ladies Gate 25 save far more prayer and rest time than outer shuttle hotels.",
    faqAngleRefundAndSwap:
      "Use our Custom Umrah Builder to match Thursday or Friday departures with your exact return date and hotel preference.",
  },
  "10-days": {
    nightSplitSummary: "5 Nights Makkah + 5 Nights Madinah",
    briefingAngle:
      "Ten-day itineraries suit couples and school-holiday families who want unhurried prayers, guided Ziyarat, and comfortable hotel nights without taking two full weeks off work.",
    pacingTitle: "10-Day Plan for Families and Couples",
    pacingNarrative:
      "Ten days give you calm mornings for Tawaf, a relaxed visit to Cave Hira and Quba Mosque, and enough time in Madinah for scheduled Rawdah prayers.",
    splitBadge: "Balanced Two-City Split",
    splitHeadingSuffix: "Makkah & Madinah Travel Flow",
    splitNarrative:
      "Most plans cover 5 nights in Makkah and 5 nights in Madinah (or 5N + 4N on 9-night flight blocks). Jeddah-in, Madinah-out flights avoid the 5-hour return drive.",
    visaHeadingSuffix: "Saudi 30-Day E-Visa & Room Choices",
    visaRule:
      "Processed under the standard short-term Saudi Umrah e-visa (up to 30 days inclusive stay in Saudi Arabia) with medical insurance.",
    operationalDetail:
      "Plan one early morning in Makkah for Mina and Jabal al-Nour, plus an unhurried evening walk down Quba Walkway in Madinah.",
    faqAngleHotel:
      "Walkable 3-star to 5-star hotels between 100m and 500m in Ajyad, Jabal Omar, and Markaziyah offer strong value and comfort for 10-day family stays.",
    faqAngleRefundAndSwap:
      "Open the Custom Umrah Builder to compare Double, Triple, or Quad rooms with private car transfers or Haramain Train seats.",
  },
  "15-days": {
    nightSplitSummary: "7 Nights Makkah + 7 Nights Madinah",
    briefingAngle:
      "Fifteen-day departures (14 hotel nights) are Pakistan's most popular Umrah option, covering one Friday prayer in Makkah and a second Friday prayer in Madinah.",
    pacingTitle: "Why 15-Day Packages Are Most Popular in Pakistan",
    pacingNarrative:
      "Airline group blocks run cleanly on 14-night rotations, giving families two unhurried Fridays across Masjid al-Haram and Masjid an-Nabawi without rushing elderly parents.",
    splitBadge: "Two Friday Prayers",
    splitHeadingSuffix: "7N Makkah & 7N Madinah Plan",
    splitNarrative:
      "Seven nights in Makkah allow multiple Tawafs and Ziyarat at your own pace, followed by seven nights in Madinah for Rawdah visits, Masjid Quba, and Mount Uhud.",
    visaHeadingSuffix: "Saudi 30-Day E-Visa & Baggage",
    visaRule:
      "Fits easily within the 30-day short-term Saudi Umrah e-visa limit with no long-stay surcharge and full medical cover included.",
    operationalDetail:
      "Two-week group flights typically include 30kg to 46kg checked baggage plus a 5L Zamzam allowance on return sectors, with laundry shops near Ajyad and Ibrahim Al Khalil.",
    faqAngleHotel:
      "With seven nights per city, both walkable towers (0m to 450m) and reliable 24/7 shuttle hotels in Kudai or At-Taysir work well depending on budget and mobility.",
    faqAngleRefundAndSwap:
      "If a fixed 15-day group sells out of your room type, build a matching 14-night package with live flights and hotels in our Custom Umrah Builder.",
  },
  "21-days": {
    nightSplitSummary: "11 Nights Makkah + 10 Nights Madinah",
    briefingAngle:
      "Three-week trips suit retired parents and joint families who prefer midday rest between prayers, unhurried Ziyarat, and calm weekday worship well under the 30-day visa cap.",
    pacingTitle: "21-Day Plan for Seniors and Extended Families",
    pacingNarrative:
      "Three weeks let older pilgrims rest comfortably between Dhuhr and Asr while completing daily prayers, extra Umrahs, and guided visits across both holy cities without fatigue.",
    splitBadge: "Unhurried Family Pace",
    splitHeadingSuffix: "21-Day Two-City Stay & Ziyarat",
    splitNarrative:
      "Plans split 11 nights in Makkah and 10 nights in Madinah (or 10N + 10N on 20-night group blocks), leaving room for Badr or Taif day trips.",
    visaHeadingSuffix: "Saudi 30-Day E-Visa & Meal Options",
    visaRule:
      "All 21 days stay inside the standard 30-day short-term Saudi Umrah e-visa tier, avoiding long-stay visa fees.",
    operationalDetail:
      "For three-week stays, breakfast or half-board plans and nearby Pakistani dining along Misfalah and Markaziyah help families manage daily meal costs comfortably.",
    faqAngleHotel:
      "Many 21-day families pick spacious 3-star or 4-star Quad rooms on flat Ajyad or Ibrahim Al Khalil roads, upgrading Makkah nights only when wheelchair access is needed.",
    faqAngleRefundAndSwap:
      "Request wheelchair-friendly rooms, private family vans, or flexible travel dates in our Custom Umrah Builder.",
  },
  "28-days": {
    nightSplitSummary: "14 Nights Makkah + 14 Nights Madinah",
    briefingAngle:
      "Four-week Umrah stays spread round-trip airfare across nearly a month of hotel nights, giving long-stay seniors and Ramadan travelers the lowest daily cost.",
    pacingTitle: "28-Day Long-Stay Value Across Both Cities",
    pacingNarrative:
      "Spreading round-trip flight cost over four weeks lowers the average cost per day, making 28-day trips practical for seniors, winter travelers, and full-month Ramadan worshippers.",
    splitBadge: "Lowest Cost Per Day",
    splitHeadingSuffix: "14N Makkah & 14N Madinah Routine",
    splitNarrative:
      "With 14 nights in Makkah and 14 nights in Madinah, you attend four Friday prayers in calm daily comfort with plenty of recovery time after travel.",
    visaHeadingSuffix: "28-Day vs 31 to 90 Day E-Visa Rules",
    visaRule:
      "Stays up to 30 inclusive days use the short-term Saudi e-visa. Trips extending past day 30 automatically require the 31 to 90 day long-term visa tier.",
    operationalDetail:
      "Bring a full month of regular medications and avoid extending return flights past day 30 unless booked under the long-term Umrah visa rate.",
    faqAngleHotel:
      "Long-stay guests usually choose Sharing, Quint, or flat 3-star walking rooms to keep 28-night hotel costs reasonable outside peak Ramadan dates.",
    faqAngleRefundAndSwap:
      "Check exact arrival and return dates in the Custom Umrah Builder to verify your Saudi e-visa tier automatically.",
  },
}

const MONTH_SEASONAL_PROFILES: Record<
  string,
  {
    weatherNote: string
    crowdNote: string
    bookingAdvice: string
    hijriSeasonCue: string
    hotelStrategyNote: string
    packingAndRitualTip: string
  }
> = {
  january: {
    weatherNote:
      "January delivers crisp winter mornings in Madinah (11C to 21C) and comfortable sunny afternoons in Makkah (22C to 29C), ideal for daytime walking and Mount Uhud Ziyarat.",
    crowdNote:
      "Post-December winter school holiday crowds ease after the first week, opening cleaner Haramain courtyard access and stronger 4-star and 5-star hotel room availability.",
    bookingAdvice:
      "Mid-January through late January often brings softer winter fares once overseas school holidays wrap up, rewarding flexible families with courtyard room upgrades.",
    hijriSeasonCue: "Winter Cool-Air Window",
    hotelStrategyNote:
      "Crisp Madinah Fajr temperatures make Northern Markaziyah stays within 150m of Gate 25 and flat Ajyad lanes especially appealing before sunrise.",
    packingAndRitualTip:
      "Pack a light knit fleece over unstitched winter Ihram shawls for chill Madinah dawns and verify Punjab/KP motorway fog alerts ahead of airport departure.",
  },
  february: {
    weatherNote:
      "Mild, dry desert sunshine dominates February in both Makkah (20C to 30C) and Madinah (13C to 25C), with gentle evening breezes ideal for elderly Tawaf.",
    crowdNote:
      "Late Rajab and Sha'ban gatherings steadily raise hotel occupancy around Clock Tower and Northern Markaziyah as pre-Ramadan pilgrims arrive.",
    bookingAdvice:
      "Lock group Quad and Triple rooms 3 to 4 weeks early whenever February overlaps Sha'ban or early Ramadan moon-sighting expectations.",
    hijriSeasonCue: "Sha'ban & Early Spring Demand",
    hotelStrategyNote:
      "Prioritize Clock Tower or Jabal Omar towers before Sha'ban rates climb into pre-Ramadan tiers, pairing them with Southern Markaziyah walking stays.",
    packingAndRitualTip:
      "Moderate desert humidity makes midday Tawaf and outdoor Masjid Quba walks comfortable without heavy woolens or intense sun shields.",
  },
  march: {
    weatherNote:
      "Warm days (25C to 33C in Makkah) and pleasant Suhoor nights let worshippers linger comfortably on shaded mosque rooftops and marble courtyards.",
    crowdNote:
      "Ramadan Ashra waves and Eid al-Fitr transitions make March one of the highest-demand seasons of the Hijri calendar for Abraj Al Bait and Markaziyah hotels.",
    bookingAdvice:
      "Confirm exact hotel tower names, Suhoor/Iftar dining inclusions, and shuttle headways upfront well before peak Ramadan Ashra surcharges hit.",
    hijriSeasonCue: "Ramadan & Peak Spiritual Season",
    hotelStrategyNote:
      "Courtyard walking rooms (0m to 300m) save invaluable Tarawih and Qiyam al-Layl stamina when dense Ramadan pedestrian diversions close outer vehicle roads.",
    packingAndRitualTip:
      "Carry compact hydration flasks, pocket prayer mats for rooftop Qiyam overflow, and confirm child/infant fast-breaking dining plans.",
  },
  april: {
    weatherNote:
      "Post-Ramadan April offers dry skies around 27C to 35C in Makkah and mild 19C to 31C evenings in Madinah before mid-summer heat builds.",
    crowdNote:
      "Following Eid al-Fitr departures, Shawwal courtyard density drops noticeably, allowing calm Hajr al-Aswad approaches and relaxed Nusuk Rawdah slots.",
    bookingAdvice:
      "Post-Eid April batches frequently yield strong 4-star and 5-star value upgrades compared to peak Ramadan tariffs, especially mid-week.",
    hijriSeasonCue: "Post-Eid Shawwal Calm",
    hotelStrategyNote:
      "Shawwal's lighter occupancy opens generous interconnecting Triple and Quad suites inside Jabal Omar and Central Markaziyah properties.",
    packingAndRitualTip:
      "Light breathable cotton Ihram towels and UV sunglasses help on sunlit Taif and Jabal al-Nour excursions after Eid al-Fitr.",
  },
  may: {
    weatherNote:
      "Daytime temperatures climb into the mid-to-upper 30s Celsius, making shaded courtyards, indoor air-conditioned prayer halls, and dawn Ziyarat essential.",
    crowdNote:
      "Dhul Qi'dah brings pre-Hajj logistical cutoffs for Umrah visa issuance, narrowing departure windows toward early May before seasonal Hajj closures.",
    bookingAdvice:
      "Verify exact Saudi Ministry of Hajj and Umrah last-entry and exit cutoff dates when booking May Umrah itineraries.",
    hijriSeasonCue: "Pre-Hajj Dhul Qi'dah Cutoff",
    hotelStrategyNote:
      "Connected Clock Tower mall tunnels and close Northern Markaziyah properties minimize midday outdoor walking as summer temperatures climb.",
    packingAndRitualTip:
      "Carry electrolyte sachets, unscented moisturizer, and wide-brimmed sun caps for outdoor walking between prayers prior to pre-Hajj closure.",
  },
  june: {
    weatherNote:
      "Early summer sunlight makes air-conditioned Clock Tower tunnels, Jabal Omar walkways, and shaded Markaziyah boulevards especially valuable for families.",
    crowdNote:
      "Umrah operations follow official annual Saudi Hajj-season transitions, reopening promptly after Dhul Hijjah pilgrims depart Mina and Makkah.",
    bookingAdvice:
      "Confirm post-Hajj Umrah reopening visa dates and early airline seat allocations through our Lahore concierge before locking leave.",
    hijriSeasonCue: "Post-Hajj Umrah Reopening",
    hotelStrategyNote:
      "Direct tunnel access at Swissotel, Fairmont, or Safwa Towers plus shaded Madinah umbrellas shields elders from peak noon sun.",
    packingAndRitualTip:
      "Schedule Sa'i and voluntary Tawaf between Maghrib and post-Fajr hours when marble courtyards stay coolest across Makkah and Madinah.",
  },
  july: {
    weatherNote:
      "July brings hot desert afternoons (36C to 42C) balanced by cooled mosque interiors, chilled Zamzam dispensers, and vibrant post-Isha night prayers.",
    crowdNote:
      "Muharram inaugurates the new Hijri Umrah calendar with peaceful Mataf space and brisk digital e-visa turnaround times.",
    bookingAdvice:
      "Choose shorter courtyard walking distances (0m to 350m) for seniors and arrange all outdoor Ziyarat coaching immediately after Fajr.",
    hijriSeasonCue: "Muharram New Umrah Season",
    hotelStrategyNote:
      "Off-peak summer inventory lets Muharram pilgrims step into 4-star and 5-star Haram-view properties near off-season PKR prices.",
    packingAndRitualTip:
      "Bring lightweight breathable sandals for quick mosque shoe-bag storage and stay hydrated between Asr and Isha indoor sessions.",
  },
  august: {
    weatherNote:
      "Warm August afternoons shift daily Tawaf and Sa'i rhythms toward Fajr, Maghrib, and late-night hours inside cooled Haram extensions.",
    crowdNote:
      "Safar mid-summer batches combine spacious hotel inventory with attractive PKR group rates before autumn school breaks begin.",
    bookingAdvice:
      "Pakistani families taking August summer university breaks can secure 5-star Clock Tower upgrades near mid-tier off-peak PKR tariffs.",
    hijriSeasonCue: "Safar Value Family Window",
    hotelStrategyNote:
      "Look for air-conditioned Abraj Al Bait elevators or close Markaziyah towers where elders remain indoors between Dhuhr and Asr.",
    packingAndRitualTip:
      "Carry soft unscented cooling wipes, cotton Ihram belts, and lightweight linen kurta sets tailored for late-summer Hejaz warmth.",
  },
  september: {
    weatherNote:
      "Late September begins softening afternoon warmth in Madinah and Taif while nights across both Holy Cities stay serene for outdoor prayer.",
    crowdNote:
      "Rabi' al-Awwal spiritual visits bring brisk weekend demand to Masjid an-Nabawi's Markaziyah ring, especially Thursday through Saturday.",
    bookingAdvice:
      "Reserve Ladies Gate 25 Northern Markaziyah rooms at least three weeks early for Rabi' al-Awwal family group departures.",
    hijriSeasonCue: "Rabi' al-Awwal Spiritual Travel",
    hotelStrategyNote:
      "Madinah-first routings shine in Rabi' al-Awwal, letting groups settle immediately near Masjid an-Nabawi before traveling south to Makkah.",
    packingAndRitualTip:
      "Bring comfortable cushioned walking shoes for longer evening strolls from Masjid an-Nabawi along the sunlit Quba Avenue.",
  },
  october: {
    weatherNote:
      "October marks the welcome transition to comfortable 26C to 34C days and cool twilight walks along Madinah's Quba Pedestrian Avenue.",
    crowdNote:
      "Balanced autumn visitor flow keeps Mataf lines orderly and lets families book connecting Quad and Triple rooms cleanly.",
    bookingAdvice:
      "Combine 7 nights Makkah and 7 nights Madinah in October to enjoy outdoor Jabal al-Nour and Taif day excursions in crisp autumn air.",
    hijriSeasonCue: "Autumn Courtyard Comfort",
    hotelStrategyNote:
      "Walkable Ibrahim Al Khalil, Ajyad, and Western Markaziyah towers (350m to 750m) feel effortless once harsh summer midday heat fades.",
    packingAndRitualTip:
      "Ideal autumn weather lets seniors walk directly from hotels to outer Ziyarat coaches at dawn without extreme heat fatigue.",
  },
  november: {
    weatherNote:
      "Crisp 18C to 28C Madinah weather and gentle Makkah nights make November one of Pakistan's favorite months for senior-friendly Umrah.",
    crowdNote:
      "Rising winter bookings fill direct weekend Saudia and PIA group seats quickly across Punjab and Sindh.",
    bookingAdvice:
      "Account for early-morning Punjab motorway fog buffers in late November and finalize passport scans three weeks ahead.",
    hijriSeasonCue: "Early Winter Comfort Wave",
    hotelStrategyNote:
      "Book early to secure family Quad rooms in Jabal Omar or Markaziyah as winter pilgrim arrivals accelerate across November.",
    packingAndRitualTip:
      "Include a light shawl for cool post-Fajr prayers on Madinah's marble piazza and cushioned socks for extended marble courtyard walks.",
  },
  december: {
    weatherNote:
      "December brings mild 23C to 28C afternoons in Makkah and refreshing 14C to 23C jacket evenings in Madinah across shaded umbrella courtyards.",
    crowdNote:
      "Pakistan's December school winter holidays drive peak family demand for Quad rooms, Clock Tower suites, and direct weekend flights.",
    bookingAdvice:
      "Book December departures 4 to 6 weeks prior to winter vacations to lock preferred airlines and infant e-visa allocations.",
    hijriSeasonCue: "Winter School Vacation Peak",
    hotelStrategyNote:
      "With children out of school, Quad and Quint configurations near Clock Tower escalators and Markaziyah Gate 25 sell out earliest.",
    packingAndRitualTip:
      "Carry warm hoodies for pre-dawn Madinah Fajr temperatures dipping to 13C and extra layers for children during Jeddah-to-Madinah rail travel.",
  },
}

const TIER_EDITORIAL_PROFILES: Record<
  UmrahTierFacetSlug,
  {
    headlineTerm: string
    zoneSummary: string
    mobilityTitle: string
    mobilityBadge: string
    mobilityBody: string
    valueTitle: string
    valueBadge: string
    valueBody: string
    plannerNote: string
    occupancyAndVisaDetail: string
    hotelChecklistNote: string
  }
> = {
  economy: {
    headlineTerm: "Economy & 24/7 Shuttle Umrah",
    zoneSummary:
      "Kudai, Misfalah & At-Taysir 24/7 Shuttle Towers + Outer Ring Value Stays",
    mobilityTitle: "How Economy Shuttle Logistics Work Around Haram Cordons",
    mobilityBadge: "Value PKR Saver",
    mobilityBody:
      "Economy Umrah packages lower total PKR costs by utilizing modern high-rise properties along Kudai, Misfalah, or At-Taysir equipped with 24/7 air-conditioned shuttle coaches running every 10 to 15 minutes to official Haram bus terminals. In Madinah, budget properties still sit in walkable Western Markaziyah or Masjid Bilal neighborhoods.",
    valueTitle:
      "Maximizing Sharing & Quad Bed Value Without Hidden Compromises",
    valueBadge: "Transparent Inclusions",
    valueBody:
      "Every economy package retains confirmed Saudi Umrah e-visa issuance, mandatory medical insurance, airport-hotel-airport ground transport, and guided Makkah/Madinah Ziyarat where listed. Sharing and Quad occupancy options keep family budgets predictable while children under 2 pay only the fixed infant tariff.",
    plannerNote:
      "Suited to budget-conscious groups, long-stay 21 to 28 day travelers, and agile adults comfortable with short shuttle rides.",
    occupancyAndVisaDetail:
      "Economy batches prioritize Sharing, Quint, and Quad bed rates for families optimizing budget per head. Infants under 2 years occupy 0 beds and 0 shuttle seats at fixed visa tariff.",
    hotelChecklistNote:
      "Always check whether Kudai or At-Taysir shuttle buses pause briefly 15 minutes prior to Jumu'ah Adhan so agile travelers leave slightly ahead of rush hour.",
  },
  "3-star": {
    headlineTerm: "3-Star Walking & Family Umrah",
    zoneSummary:
      "Flat Ibrahim Al Khalil Rd, Lower Ajyad & Western Markaziyah (400m to 850m)",
    mobilityTitle:
      "Level Street Walking With Authentic Pakistani Dining Nearby",
    mobilityBadge: "Balanced Walk Band",
    mobilityBody:
      "Three-star Umrah packages bridge budget affordability and direct walking independence. Rather than waiting on prayer-rush shuttle queues, properties along flat Ibrahim Al Khalil Road in Makkah and Western Markaziyah in Madinah allow families to walk directly to the mosque plaza in 6 to 11 minutes.",
    valueTitle:
      "Practical Quad & Triple Rooms Built for Extended Pakistani Families",
    valueBadge: "Family Favorite",
    valueBody:
      "Three-star towers along Hijra Road, Ajyad, and Bilal Souq are surrounded by familiar Pakistani restaurants, pharmacies, currency counters, and laundromats, keeping daily out-of-pocket spending modest alongside fixed PKR package fares.",
    plannerNote:
      "Ideal for 14 to 21 day families wanting zero shuttle dependency at sensible mid-tier PKR pricing.",
    occupancyAndVisaDetail:
      "Three-star stays shine for Quad and Triple private family bedrooms where parents, grandparents, and children share one self-contained unit without separate bus schedules.",
    hotelChecklistNote:
      "Confirm flat-street gradient rather than steep hillside slopes around upper Ajyad whenever traveling with knee-pain elders in 3-star properties.",
  },
  "4-star": {
    headlineTerm: "4-Star Executive Comfort Umrah",
    zoneSummary:
      "Jabal Omar Approach, Ajyad Courtyard & Central/Southern Markaziyah",
    mobilityTitle: "Refined Four-Star Hospitality Steps From Mosque Plazas",
    mobilityBadge: "Upgraded Rooms",
    mobilityBody:
      "Four-star Umrah packages pair international hotel chain service (modern elevators, generous Quad/Triple floorplans, and rich breakfast buffets) with short, manageable approaches to Masjid al-Haram and Masjid an-Nabawi. Selected 4-star towers also sit right along King Fahad Extension or Southern Qiblah Markaziyah.",
    valueTitle: "Half-Board & Breakfast Options With Coordinated Transfers",
    valueBadge: "Senior Friendly",
    valueBody:
      "Travelers stepping up from 3-star economy gain quieter rooms, quicker multi-bank elevator access after Isha and Fajr, and optional daily breakfast buffets that save families morning meal coordination.",
    plannerNote:
      "Strong match for multi-generational households balancing elder comfort, dining convenience, and fair PKR value.",
    occupancyAndVisaDetail:
      "Four-star itineraries feature Triple and Double private bedrooms alongside spacious Quad family options, optional half-board buffets, and faster private coach boarding.",
    hotelChecklistNote:
      "Check breakfast dining inclusions and high-speed elevator capacity between Fajr and Dhuhr when upgrading parents to 4-star hospitality.",
  },
  "5-star": {
    headlineTerm: "5-Star Courtyard Luxury Umrah",
    zoneSummary:
      "Abraj Al Bait Clock Tower, Jabal Omar Plaza & Northern Markaziyah Gate 25",
    mobilityTitle: "Zero-Step Haram Elevators & Ladies Gate 25 Doorstep Access",
    mobilityBadge: "0m to 150m Courtyard",
    mobilityBody:
      "Five-star Umrah packages place pilgrims directly inside the Abraj Al Bait Clock Tower complex, Jabal Omar Western Piazza (0m to 150m from King Abdulaziz or King Fahad Gate), and Northern Markaziyah opposite Masjid an-Nabawi Ladies Gate 25. Zero-step mall escalators and wheelchair-friendly marble plazas make every prayer effortless for elderly parents.",
    valueTitle:
      "Executive Double & Triple Suites, Buffet Dining & Rail Upgrades",
    valueBadge: "Premier Haramain Stays",
    valueBody:
      "Pair flagship international suites (Fairmont, Swissotel Al Maqam, Hyatt Regency, Dar Al Taqwa, The Biltmore Al Madinah, Hilton) with direct wide-body Saudia flights and optional Haramain High-Speed Rail intercity upgrades.",
    plannerNote:
      "Recommended for seniors, wheelchair pilgrims, mothers prioritizing Ladies Gate 25, and executive 7 to 15 day trips.",
    occupancyAndVisaDetail:
      "Five-star luxury focuses on Double and Triple courtyard suites (plus select Quad suites), priority Haramain Train transfers, and concierge check-in handling.",
    hotelChecklistNote:
      "Verify Kaaba-view or courtyard-facing room categories and elevator bank access to King Abdulaziz Gate before finalizing 5-star luxury dates.",
  },
}

function buildFacetTitleAndDescription(
  gateway: PakistanGatewayCityInfo,
  facet: UmrahFacetDefinition,
  stats: UmrahFacetStats
): { title: string; description: string } {
  const hasLivePrice = stats.lowestQuadPkr !== null && stats.lowestQuadPkr > 0
  const pricePhrase = hasLivePrice
    ? `from ${formatPkrCompact(stats.lowestQuadPkr!)}`
    : "at live PKR rates"

  let titleCandidates: string[] = []
  let rawDescription = ""

  if (facet.kind === "duration") {
    titleCandidates = [
      `${facet.label} Umrah Package from ${gateway.cityName} Price | Al Ramlah`,
      `${facet.label} Umrah Packages from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah`,
      `${facet.label} Umrah from ${gateway.cityName} (${gateway.airportCode}) Price | Al Ramlah`,
      `${facet.label} Umrah from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah Travels`,
      `${facet.label} Umrah from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah`,
    ]
    rawDescription = `Compare ${facet.label.toLowerCase()} Umrah packages from ${gateway.cityName} (${gateway.airportCode}) ${pricePhrase} with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah Haramain hotels & Saudi e-visa.`
  } else if (facet.kind === "month") {
    titleCandidates = [
      `${facet.label} Umrah Packages from ${gateway.cityName} | Al Ramlah`,
      `${facet.label} Umrah from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah`,
      `${facet.shortLabel} Umrah Packages from ${gateway.cityName} | Al Ramlah Travels`,
      `${facet.shortLabel} Umrah from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah`,
    ]
    rawDescription = `Book ${facet.label} Umrah packages from ${gateway.cityName} (${gateway.airportCode}) ${pricePhrase} with confirmed flights, verified Haramain hotels & Saudi e-visa.`
  } else {
    titleCandidates = [
      `${facet.label} Umrah Package from ${gateway.cityName} Price | Al Ramlah`,
      `${facet.label} Umrah Packages from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah`,
      `${facet.label} Umrah Packages from ${gateway.cityName} | Al Ramlah Travels`,
      `${facet.label} Umrah from ${gateway.cityName} (${gateway.airportCode}) | Al Ramlah`,
    ]
    rawDescription = `Explore ${facet.label.toLowerCase()} Umrah packages from ${gateway.cityName} (${gateway.airportCode}) ${pricePhrase} with verified Makkah & Madinah hotels and Saudi e-visa.`
  }

  const bestTitle =
    titleCandidates.find((t) => t.length >= 50 && t.length <= 60) ??
    titleCandidates.find((t) => t.length <= 60) ??
    titleCandidates[titleCandidates.length - 1]!

  return {
    title: bestTitle,
    description: rawDescription,
  }
}

export function buildUmrahFacetSeoMetadata(
  data: Pick<
    UmrahFacetPageData,
    "gateway" | "facet" | "stats" | "canonicalPath" | "shouldIndex"
  >
): Metadata {
  const { title, description } = buildFacetTitleAndDescription(
    data.gateway,
    data.facet,
    data.stats
  )
  return buildPublicMetadata({
    path: data.canonicalPath,
    title,
    description,
    noIndex: !data.shouldIndex,
  })
}

function buildFacetCopyAndFaqs(
  gateway: PakistanGatewayCityInfo,
  facet: UmrahFacetDefinition,
  stats: UmrahFacetStats
): {
  h1: string
  heroLead: string
  nightSplitSummary: string
  visaGuidance: string
  gatewayBriefing: string
  editorialSections: UmrahFacetEditorialSection[]
  faqs: FaqJsonLdItem[]
} {
  const cityFlavor = CITY_SEASONAL_WEATHER_AND_HUB_FLAVOR[gateway.slug]
  const lowFarePhrase =
    stats.lowestQuadPkr !== null && stats.lowestQuadPkr > 0
      ? `starting from ${formatPkrCompact(stats.lowestQuadPkr)} per adult`
      : "with tailored PKR quotes for your travel dates"
  const carrierPhrase =
    stats.carrierNames.length > 0
      ? `Operated on ${stats.carrierNames.join(", ")}`
      : gateway.directCarriersSummary.replace(/\.+$/, "")

  if (facet.kind === "duration") {
    const dur = DURATION_EDITORIAL_PROFILES[facet.slug]
    const durationAdjective = facet.slug.replace("-days", "-day")
    const h1 = `${facet.label} Umrah Packages from ${gateway.cityName} (${gateway.airportCode})`
    const heroLead =
      stats.matchingFlightsCount > 0 &&
      stats.lowestQuadPkr !== null &&
      stats.lowestQuadPkr > 0
        ? `Compare ${stats.matchingFlightsCount} confirmed ${durationAdjective} Umrah packages from ${gateway.cityName} (${gateway.airportCode}) starting from ${formatPkrCompact(stats.lowestQuadPkr)} per adult, with ${facet.makkahNights}N Makkah and ${facet.madinahNights}N Madinah stays.`
        : stats.matchingFlightsCount > 0
          ? `Compare ${stats.matchingFlightsCount} confirmed ${durationAdjective} Umrah packages from ${gateway.cityName} (${gateway.airportCode}) with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels, and Saudi e-visa.`
          : `Customize a ${durationAdjective} Umrah package from ${gateway.cityName} (${gateway.airportCode}) on daily commercial flights with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels, and Saudi e-visa.`
    const gatewayBriefing = `${cityFlavor.intakeDispatchNote} ${dur.briefingAngle}`

    const editorialSections: UmrahFacetEditorialSection[] = [
      {
        heading: dur.pacingTitle,
        badge: `${gateway.cityName} (${gateway.airportCode})`,
        body: `From ${gateway.cityName} (${gateway.airportCode}), ${dur.pacingNarrative.charAt(0).toLowerCase()}${dur.pacingNarrative.slice(1)} Families from ${gateway.catchmentCities.slice(0, 3).join(", ")} can coordinate flights and e-visas together.`,
      },
      {
        heading: `${facet.label} ${dur.splitHeadingSuffix}`,
        badge: `${facet.makkahNights}N Makkah + ${facet.madinahNights}N Madinah`,
        body: `${dur.splitNarrative} ${dur.operationalDetail}`,
      },
      {
        heading: `${dur.visaHeadingSuffix} (${gateway.airportCode})`,
        badge: `${gateway.province}`,
        body: `${dur.visaRule} ${cityFlavor.airportReportingTip} ${carrierPhrase}.`,
      },
    ]

    const faqs: FaqJsonLdItem[] = [
      {
        question: `How does ${facet.label.toLowerCase()} flight timing work from ${gateway.cityName} (${gateway.airportCode})?`,
        answer: `From ${gateway.airportName} (${gateway.airportCode}), ${dur.briefingAngle} Our ${facet.label.toLowerCase()} filter shows ${facet.minDays} to ${facet.maxDays} day round-trip schedules.`,
      },
      {
        question: `Which hotel zones fit best for ${gateway.cityName} pilgrims booking ${facet.label.toLowerCase()}?`,
        answer: `For ${gateway.cityName} (${gateway.airportCode}) groups, ${dur.faqAngleHotel} Recommended split: ${dur.nightSplitSummary}.`,
      },
      {
        question: `How do visa rules and luggage work for ${gateway.cityName} ${facet.label.toLowerCase()} stays?`,
        answer: `${dur.visaRule} ${cityFlavor.intakeDispatchNote} ${dur.operationalDetail}`,
      },
      {
        question: `Can ${gateway.cityName} households tailor rooms on ${facet.label.toLowerCase()} departures?`,
        answer: `${dur.faqAngleRefundAndSwap} Every ${gateway.cityName} (${gateway.airportCode}) option shows confirmed PKR fares or live builder quotes upfront.`,
      },
    ]

    return {
      h1,
      heroLead,
      nightSplitSummary: dur.nightSplitSummary,
      visaGuidance: dur.visaRule,
      gatewayBriefing,
      editorialSections,
      faqs,
    }
  }

  if (facet.kind === "month") {
    const seasonal =
      MONTH_SEASONAL_PROFILES[facet.monthSlug] ??
      MONTH_SEASONAL_PROFILES.december!
    const h1 = `${facet.label} Umrah Packages from ${gateway.cityName} (${gateway.airportCode})`
    const heroLead =
      stats.matchingFlightsCount > 0
        ? `Compare ${stats.matchingFlightsCount} confirmed ${facet.label} Umrah departures from ${gateway.cityName} (${gateway.airportCode}) ${lowFarePhrase}, with verified Makkah and Madinah hotels.`
        : `Plan a ${facet.label} Umrah trip from ${gateway.cityName} (${gateway.airportCode}) ${lowFarePhrase}, including daily flights, verified hotels, and Saudi e-visa.`
    const nightSplitSummary = `7 Nights Makkah + 7 Nights Madinah`
    const visaGuidance = `Early ${facet.monthName} passport screening from ${gateway.cityName} recommended 2 to 3 weeks ahead for Saudi Visa Bio & e-visa issuance.`
    const gatewayBriefing = `${facet.label} planning from ${gateway.cityName} (${gateway.airportCode}): ${seasonal.weatherNote} ${seasonal.hotelStrategyNote} ${cityFlavor.corridorHighlight}`

    const editorialSections: UmrahFacetEditorialSection[] = [
      {
        heading: `${facet.label} Haramain Climate & ${gateway.cityName} Crowd Pace`,
        badge: `${facet.monthName} · ${seasonal.hijriSeasonCue}`,
        body: `Departing ${gateway.cityName} (${gateway.airportCode}) during ${facet.monthName} ${facet.year}, ${seasonal.weatherNote} ${seasonal.crowdNote}`,
      },
      {
        heading: `${facet.monthName} ${gateway.cityName} Hotel Zones & Packing Prep`,
        badge: `${gateway.airportCode} ${facet.monthName} Strategy`,
        body: `${seasonal.hotelStrategyNote} ${seasonal.packingAndRitualTip}`,
      },
      {
        heading: `Securing ${facet.monthName} ${facet.year} Departures Out of ${gateway.airportCode}`,
        badge: `${gateway.province} Month Lead`,
        body: `${seasonal.bookingAdvice} ${cityFlavor.miqatProtocol} ${cityFlavor.airportReportingTip}`,
      },
    ]

    const faqs: FaqJsonLdItem[] = [
      {
        question: `How far ahead should ${gateway.cityName} travelers book ${facet.label} Umrah seats?`,
        answer: `${seasonal.bookingAdvice} Earlier holds out of ${gateway.cityName} (${gateway.airportCode}) preserve direct carrier options and family Quad beds.`,
      },
      {
        question: `Which Makkah and Madinah hotel zones suit ${facet.monthName} weather from ${gateway.cityName}?`,
        answer: `${seasonal.hotelStrategyNote} Expect ${seasonal.weatherNote}`,
      },
      {
        question: `What should ${gateway.cityName} pilgrims pack for ${facet.label} prayers and Ihram?`,
        answer: `${seasonal.packingAndRitualTip} Check baggage limits inside each ${gateway.airportCode} ${facet.monthName} flight card.`,
      },
      {
        question: `How can ${gateway.cityName} families lock ${facet.monthName} dates if group flights shift?`,
        answer: `${seasonal.crowdNote} Use our ${gateway.airportCode} custom planner for ${facet.label} private dates or WhatsApp concierge confirmation.`,
      },
    ]

    return {
      h1,
      heroLead,
      nightSplitSummary,
      visaGuidance,
      gatewayBriefing,
      editorialSections,
      faqs,
    }
  }

  // Tier facet
  const tier = TIER_EDITORIAL_PROFILES[facet.slug]
  const h1 = `${facet.label} Umrah Packages from ${gateway.cityName} (${gateway.airportCode})`
  const article = facet.slug === "economy" ? "an" : "a"
  const heroLead =
    stats.matchingFlightsCount > 0
      ? `Compare ${stats.matchingFlightsCount} confirmed ${facet.label} Umrah departures from ${gateway.cityName} (${gateway.airportCode}) ${lowFarePhrase}, with verified hotels and Saudi e-visa.`
      : `Plan ${article} ${facet.label} Umrah package from ${gateway.cityName} (${gateway.airportCode}) ${lowFarePhrase}, with verified Haramain hotels and Saudi e-visa.`
  const nightSplitSummary = `10, 15, or 21 Days (Flexible Splits)`
  const visaGuidance = `${tier.plannerNote} All ${gateway.cityName} packages display transparent PKR rates or On Request without hidden charges.`
  const gatewayBriefing = `${gateway.cityName} (${gateway.airportCode}) ${facet.label} briefing: ${tier.hotelChecklistNote} ${cityFlavor.corridorHighlight}`

  const editorialSections: UmrahFacetEditorialSection[] = [
    {
      heading: `${tier.mobilityTitle} (${gateway.airportCode})`,
      badge: `${gateway.cityName} · ${tier.mobilityBadge}`,
      body: `Out of ${gateway.cityName} (${gateway.airportCode}), ${facet.label} packages focus on access: ${tier.mobilityBody}`,
    },
    {
      heading: `${gateway.cityName} ${tier.valueTitle}`,
      badge: `${facet.label} · ${tier.valueBadge}`,
      body: `${tier.valueBody} ${tier.occupancyAndVisaDetail}`,
    },
    {
      heading: `${facet.label} ${gateway.cityName} Checklists & Miqat Arrival`,
      badge: `${gateway.airportCode} ${facet.label}`,
      body: `${tier.hotelChecklistNote} ${cityFlavor.miqatProtocol} Pilgrims from ${gateway.catchmentCities.slice(0, 3).join(", ")} clear ${gateway.airportCode} check-in calmly.`,
    },
  ]

  const faqs: FaqJsonLdItem[] = [
    {
      question: `Where are ${facet.label} Makkah and Madinah hotels located from ${gateway.cityName}?`,
      answer: `${facet.label} itineraries departing ${gateway.cityName} (${gateway.airportCode}) anchor around ${tier.zoneSummary}, displaying verified meters and walking vs shuttle status upfront.`,
    },
    {
      question: `How do room occupancies work on ${gateway.cityName} ${facet.label} Umrah packages?`,
      answer: `${tier.occupancyAndVisaDetail} Unpublished room types across ${gateway.airportCode} packages honestly display On Request.`,
    },
    {
      question: `What should ${gateway.cityName} elders inspect before picking ${facet.label} hotels?`,
      answer: `${tier.hotelChecklistNote} Makkah-first flights land via Jeddah (JED) while Madinah-first services arrive directly at MED.`,
    },
    {
      question: `Can ${gateway.cityName} families customize ${facet.label} stays with private transport?`,
      answer: `${tier.plannerNote} Launch the ${gateway.cityName} (${gateway.airportCode}) builder to pair ${facet.label.toLowerCase()} stays with private sedans, Yukon SUVs, or Haramain High-Speed Rail.`,
    },
  ]

  return {
    h1,
    heroLead,
    nightSplitSummary,
    visaGuidance,
    gatewayBriefing,
    editorialSections,
    faqs,
  }
}

export function getGatewayNavigationFacets(
  gateway: PakistanGatewayCityInfo,
  now: Date = new Date()
): UmrahFacetNavLink[] {
  const durations: UmrahFacetNavLink[] = UMRAH_DURATION_FACETS.map((d) => ({
    slug: d.slug,
    label: d.label,
    kind: "duration",
    href: `/umrah-packages/from-${gateway.slug}/${d.slug}`,
    anchorText: `${d.label} Umrah from ${gateway.cityName}`,
  }))

  const months: UmrahFacetNavLink[] = getRollingMonthFacets(now, 4).map(
    (m) => ({
      slug: m.slug,
      label: m.label,
      kind: "month",
      href: `/umrah-packages/from-${gateway.slug}/${m.slug}`,
      anchorText: `${m.label} ${gateway.cityName} Umrah`,
    })
  )

  const tiers: UmrahFacetNavLink[] = UMRAH_TIER_FACETS.map((t) => ({
    slug: t.slug,
    label: t.label,
    kind: "tier",
    href: `/umrah-packages/from-${gateway.slug}/${t.slug}`,
    anchorText: `${t.label} ${gateway.cityName} Umrah`,
  }))

  return [...durations, ...months, ...tiers]
}

function sortUmrahBoardCards(
  cards: PublicFlightGroupCardDto[],
  sort: UmrahBoardSort
): PublicFlightGroupCardDto[] {
  return cards.sort((a, b) => {
    if (sort === "price_asc") {
      const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
      const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
      if (pa !== pb) return pa - pb
    } else if (sort === "distance_asc") {
      const da = a.closestMakkahMeters ?? Number.MAX_SAFE_INTEGER
      const db = b.closestMakkahMeters ?? Number.MAX_SAFE_INTEGER
      if (da !== db) return da - db
    } else if (sort === "duration_asc") {
      if (a.durationDays !== b.durationDays) {
        return a.durationDays - b.durationDays
      }
    } else {
      const da = a.outboundDate ?? "9999-12-31"
      const db = b.outboundDate ?? "9999-12-31"
      if (da !== db) return da.localeCompare(db)
    }

    const pa = a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    const pb = b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER
    if (pa !== pb) return pa - pb
    return (a.outboundDate ?? "9999-12-31").localeCompare(
      b.outboundDate ?? "9999-12-31"
    )
  })
}

function getDateWindowKey(
  outboundDate: string | null,
  returnDate: string | null
): string | null {
  if (!outboundDate) return null
  return returnDate ? `${outboundDate}::${returnDate}` : outboundDate
}

function doesCardMatchFlightFilters(
  b: PublicFlightGroupCardDto,
  f: UmrahBoardFilterInput
): boolean {
  if (f.packageMode !== "all" && b.packageMode !== f.packageMode) {
    return false
  }
  if (
    f.departureCities.length > 0 &&
    !f.departureCities.includes(b.gatewayCode)
  ) {
    return false
  }
  if (f.dateWindow) {
    const win = f.dateWindow.trim()
    const key = getDateWindowKey(b.outboundDate, b.returnDate)
    const pipeKey = b.outboundDate
      ? b.returnDate
        ? `${b.outboundDate}|${b.returnDate}`
        : b.outboundDate
      : null
    const isMonthMatch =
      /^\d{4}-\d{2}$/.test(win) &&
      Boolean(b.outboundDate?.startsWith(`${win}-`))
    if (
      key !== win &&
      pipeKey !== win &&
      b.outboundDate !== win &&
      !isMonthMatch
    ) {
      return false
    }
  }
  if (
    f.departureDateFrom &&
    (!b.outboundDate || b.outboundDate < f.departureDateFrom)
  ) {
    return false
  }
  if (
    f.departureDateTo &&
    (!b.outboundDate || b.outboundDate > f.departureDateTo)
  ) {
    return false
  }
  if (f.airlines.length > 0) {
    const airlineKey = (b.airlineIataCode ?? b.airlineName ?? "").toUpperCase()
    if (!airlineKey || !f.airlines.includes(airlineKey)) {
      return false
    }
  }
  if (f.arrivalAirports.length > 0) {
    if (
      !b.arrivalAirportCode ||
      !f.arrivalAirports.includes(b.arrivalAirportCode)
    ) {
      return false
    }
  }
  if (f.departureTimes.length > 0) {
    if (
      !b.outboundTimeWindow ||
      !f.departureTimes.includes(b.outboundTimeWindow)
    ) {
      return false
    }
  }
  if (f.durations.length > 0 && !f.durations.includes(b.durationDays)) {
    return false
  }
  return true
}

function getOptionPriceForRoomFilter(
  opt: PublicFlightHotelOptionDto,
  roomType: UmrahBoardFilterInput["roomType"]
): number | null {
  if (roomType === "any") {
    return opt.lowestPositivePricePkr
  }
  const raw =
    roomType === "sharing"
      ? opt.sharingPricePkr
      : roomType === "quint"
        ? opt.quintPricePkr
        : roomType === "quad"
          ? opt.quadPricePkr
          : roomType === "triple"
            ? opt.triplePricePkr
            : opt.doublePricePkr
  return raw > 0 ? raw : null
}

function doesOptionMatchBoardCriteria(
  opt: PublicFlightHotelOptionDto,
  f: UmrahBoardFilterInput
): boolean {
  if (f.roomType !== "any") {
    const p = getOptionPriceForRoomFilter(opt, f.roomType)
    if (p === null || p <= 0) return false
    if (f.maxPricePkr !== null && p > f.maxPricePkr) return false
  } else if (f.maxPricePkr !== null) {
    if (
      opt.lowestPositivePricePkr === null ||
      opt.lowestPositivePricePkr > f.maxPricePkr
    ) {
      return false
    }
  }

  if (
    f.makkahDistanceBands.length > 0 &&
    !f.makkahDistanceBands.includes(opt.makkahDistanceBand)
  ) {
    return false
  }
  if (f.makkahRoads.length > 0) {
    const road = (opt.makkahRoad ?? "").trim().toLowerCase()
    const allowed = new Set(f.makkahRoads.map((r) => r.trim().toLowerCase()))
    if (!road || !allowed.has(road)) return false
  }
  if (f.makkahHotels.length > 0) {
    const allowed = new Set(f.makkahHotels.map((h) => h.trim().toLowerCase()))
    if (!allowed.has(opt.makkahHotelName.trim().toLowerCase())) return false
  }

  if (f.madinahDistanceBands.length > 0) {
    if (
      !opt.madinahDistanceBand ||
      !f.madinahDistanceBands.includes(opt.madinahDistanceBand)
    ) {
      return false
    }
  }
  if (f.madinahRoads.length > 0) {
    const road = (opt.madinahRoad ?? "").trim().toLowerCase()
    const allowed = new Set(f.madinahRoads.map((r) => r.trim().toLowerCase()))
    if (!road || !allowed.has(road)) return false
  }
  if (f.madinahHotels.length > 0) {
    const name = (opt.madinahHotelName ?? "").trim().toLowerCase()
    const allowed = new Set(f.madinahHotels.map((h) => h.trim().toLowerCase()))
    if (!name || !allowed.has(name)) return false
  }

  if (f.hotelSearch) {
    const q = f.hotelSearch.trim().toLowerCase()
    const hay = [
      opt.makkahHotelName,
      opt.makkahRoad ?? "",
      opt.madinahHotelName ?? "",
      opt.madinahRoad ?? "",
    ]
      .join(" ")
      .toLowerCase()
    if (!hay.includes(q)) return false
  }

  return true
}

function buildFallbackFacetsFromFlights(
  flights: ReadonlyArray<PublicFlightGroupCardDto>
): UmrahBoardResultDto["facets"] {
  const depCities = new Map<string, { label: string; count: number }>()
  const airlines = new Map<string, { label: string; count: number }>()
  const arrivals = new Map<string, { label: string; count: number }>()
  const durations = new Map<number, number>()

  for (const b of flights) {
    const curCity = depCities.get(b.gatewayCode)
    if (curCity) curCity.count += 1
    else {
      depCities.set(b.gatewayCode, {
        label:
          b.gatewayCode === "KSA"
            ? "Land-Only"
            : `${b.gatewayCityName} (${b.gatewayCode})`,
        count: 1,
      })
    }

    if (b.airlineName) {
      const aVal = (b.airlineIataCode ?? b.airlineName).toUpperCase()
      const aLabel = b.airlineIataCode
        ? `${b.airlineName} (${b.airlineIataCode})`
        : b.airlineName
      const curAir = airlines.get(aVal)
      if (curAir) curAir.count += 1
      else airlines.set(aVal, { label: aLabel, count: 1 })
    }

    if (b.arrivalAirportCode) {
      const curArr = arrivals.get(b.arrivalAirportCode)
      if (curArr) curArr.count += 1
      else {
        arrivals.set(b.arrivalAirportCode, {
          label:
            b.arrivalAirportCode === "JED"
              ? "Jeddah (JED)"
              : b.arrivalAirportCode === "MED"
                ? "Madinah (MED)"
                : b.arrivalAirportCode,
          count: 1,
        })
      }
    }

    durations.set(b.durationDays, (durations.get(b.durationDays) ?? 0) + 1)
  }

  const toList = (
    m: Map<string, { label: string; count: number }>
  ): UmrahBoardFacetItem[] =>
    Array.from(m.entries())
      .map(([value, info]) => ({ value, label: info.label, count: info.count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

  return {
    departureCities: toList(depCities),
    makkahDistanceBands: [],
    makkahRoads: [],
    makkahHotels: [],
    madinahDistanceBands: [],
    madinahRoads: [],
    madinahHotels: [],
    airlines: toList(airlines),
    arrivalAirports: toList(arrivals),
    departureTimes: [],
    durations: Array.from(durations.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([days, count]) => ({
        value: String(days),
        label: `${days} Days`,
        count,
      })),
  }
}

function buildFilteredBoardDto(
  facets: UmrahBoardResultDto["facets"],
  matchedFlights: PublicFlightGroupCardDto[],
  totalAllFlights: number,
  updatedAtIso: string,
  page: number,
  pageSize: number
): UmrahBoardResultDto {
  const safePage = Math.max(1, page)
  const safePageSize = Math.max(1, pageSize)
  const start = (safePage - 1) * safePageSize
  const pagedFlights = matchedFlights.slice(start, start + safePageSize)

  const dateMap = new Map<string, UmrahBoardDateStripItem>()
  for (const flight of matchedFlights) {
    if (!flight.outboundDate) continue
    const key = flight.returnDate
      ? `${flight.outboundDate}::${flight.returnDate}`
      : flight.outboundDate
    const existing = dateMap.get(key)
    if (existing) {
      existing.flightCount += 1
      if (
        flight.lowestMatchingPkr !== null &&
        (existing.lowestPkr === null ||
          flight.lowestMatchingPkr < existing.lowestPkr)
      ) {
        existing.lowestPkr = flight.lowestMatchingPkr
      }
    } else {
      dateMap.set(key, {
        key,
        label: flight.outboundDate,
        departureDate: flight.outboundDate,
        returnDate: flight.returnDate,
        flightCount: 1,
        lowestPkr: flight.lowestMatchingPkr,
      })
    }
  }

  return {
    dateStrip: Array.from(dateMap.values()).sort((a, b) =>
      a.departureDate.localeCompare(b.departureDate)
    ),
    facets,
    flights: pagedFlights,
    totalFlights: matchedFlights.length,
    totalMatchingCombinations: matchedFlights.reduce(
      (sum, f) => sum + f.matchingOptionsCount,
      0
    ),
    totalAllFlights,
    page: safePage,
    pageSize: safePageSize,
    hasMore: start + pagedFlights.length < matchedFlights.length,
    updatedAtIso,
  }
}

export const getUmrahFacetPageData = cache(
  async (
    rawCity: string,
    rawFacet: string,
    searchFilterOverrides?: Partial<UmrahBoardFilterInput>
  ): Promise<UmrahFacetPageData | null> => {
    const gateway = resolveUmrahFacetGatewayCity(rawCity)
    const facet = parseUmrahFacetSlug(rawFacet)
    if (!gateway || !facet) {
      return null
    }

    const canonicalPath = `/umrah-packages/from-${gateway.slug}/${facet.slug}`
    const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`

    const baseFilter: Partial<UmrahBoardFilterInput> = {
      departureCities: [gateway.airportCode],
      ...(facet.kind === "duration"
        ? { durations: getDurationBoundsArray(facet) }
        : {}),
      ...(facet.kind === "month"
        ? {
            departureDateFrom: facet.monthStartIso,
            departureDateTo: facet.monthEndIso,
          }
        : {}),
    }

    const [snapshot, cityPackages, tierIndexEntries] = await Promise.all([
      getPublicUmrahMatrixSnapshot().catch(() => ({
        flights: [],
        totalFlights: 0,
        generatedAtIso: "1970-01-01T00:00:00.000Z",
        isSlimFallback: true,
        isDegradedFallback: true,
      })),
      facet.kind === "tier"
        ? getPublicGroupPackagesSummary()
        : Promise.resolve([] as PublicGroupPackageDto[]),
      facet.kind === "tier"
        ? getPublicUmrahMatrixIndexEntries().catch(() => [])
        : Promise.resolve(
            [] as Awaited<ReturnType<typeof getPublicUmrahMatrixIndexEntries>>
          ),
    ])

    const pkgById = new Map(cityPackages.map((p) => [p.id, p]))
    const optionsByFlightKey = new Map<string, PublicFlightHotelOptionDto[]>()
    const optionsByPkgId = new Map<string, PublicFlightHotelOptionDto[]>()
    for (const entry of tierIndexEntries) {
      optionsByFlightKey.set(
        buildFlightOptionLookupKey(entry.flight),
        entry.options
      )
      if (!optionsByPkgId.has(entry.flight.packageId)) {
        optionsByPkgId.set(entry.flight.packageId, entry.options)
      }
    }

    const resolveHydratedOptionsForCard = (
      card: PublicFlightGroupCardDto
    ): PublicFlightHotelOptionDto[] | undefined =>
      optionsByFlightKey.get(buildFlightOptionLookupKey(card)) ??
      optionsByPkgId.get(card.packageId)

    const matchedCanonicalCards: PublicFlightGroupCardDto[] = []
    for (const card of snapshot.flights) {
      if (card.gatewayCode !== gateway.airportCode) continue
      const flightOptions = resolveHydratedOptionsForCard(card)
      if (!doesFlightMatchFacet(card, facet, pkgById, flightOptions)) continue

      if (facet.kind === "tier" && flightOptions && flightOptions.length > 0) {
        const tierMatchingOptions = flightOptions.filter((opt) =>
          doesHotelOptionMatchTierFacet(opt, facet.slug)
        )
        if (tierMatchingOptions.length > 0) {
          matchedCanonicalCards.push(
            projectCardOntoMatchingOptions(card, tierMatchingOptions, "any")
          )
          continue
        }
      }
      matchedCanonicalCards.push(card)
    }

    const canonicalMatchedFlights = sortUmrahBoardCards(
      matchedCanonicalCards,
      "date_asc"
    )

    const stats = computeFacetStats(canonicalMatchedFlights)
    const shouldIndex =
      isEvergreenCoreUmrahFacet(gateway.slug, facet) ||
      Boolean(snapshot.isDegradedFallback) ||
      stats.matchingFlightsCount >= 1
    const airlineBreakdown = computeAirlineBreakdown(canonicalMatchedFlights)

    const intrinsicDurations =
      facet.kind === "duration" ? getDurationBoundsArray(facet) : []
    const uniqueOverrideDurations = Array.from(
      new Set(searchFilterOverrides?.durations ?? [])
    )
    const hasDurationOverride =
      uniqueOverrideDurations.length > 0 &&
      !(
        facet.kind === "duration" &&
        uniqueOverrideDurations.length === intrinsicDurations.length &&
        uniqueOverrideDurations.every((d) => intrinsicDurations.includes(d))
      )
    const hasPackageModeOverride = Boolean(
      searchFilterOverrides?.packageMode &&
      searchFilterOverrides.packageMode !== "all"
    )
    const hasDepartureDateRangeOverride = Boolean(
      searchFilterOverrides?.departureDateFrom ||
      searchFilterOverrides?.departureDateTo
    )
    const hasPageSizeOverride = Boolean(
      typeof searchFilterOverrides?.pageSize === "number" &&
      searchFilterOverrides.pageSize > 0 &&
      searchFilterOverrides.pageSize !== 20
    )

    const hasInteractiveOverride = Boolean(
      searchFilterOverrides &&
      ((searchFilterOverrides.roomType &&
        searchFilterOverrides.roomType !== "any") ||
        (searchFilterOverrides.makkahDistanceBands?.length ?? 0) > 0 ||
        (searchFilterOverrides.makkahRoads?.length ?? 0) > 0 ||
        (searchFilterOverrides.makkahHotels?.length ?? 0) > 0 ||
        (searchFilterOverrides.madinahDistanceBands?.length ?? 0) > 0 ||
        (searchFilterOverrides.madinahRoads?.length ?? 0) > 0 ||
        (searchFilterOverrides.madinahHotels?.length ?? 0) > 0 ||
        (searchFilterOverrides.airlines?.length ?? 0) > 0 ||
        (searchFilterOverrides.arrivalAirports?.length ?? 0) > 0 ||
        (searchFilterOverrides.departureTimes?.length ?? 0) > 0 ||
        hasDurationOverride ||
        hasPackageModeOverride ||
        hasDepartureDateRangeOverride ||
        searchFilterOverrides.dateWindow ||
        searchFilterOverrides.hotelSearch ||
        (searchFilterOverrides.maxPricePkr !== undefined &&
          searchFilterOverrides.maxPricePkr !== null) ||
        (searchFilterOverrides.sort &&
          searchFilterOverrides.sort !== "date_asc") ||
        (searchFilterOverrides.page && searchFilterOverrides.page > 1) ||
        hasPageSizeOverride)
    )

    const effectiveFilter: UmrahBoardFilterInput = {
      departureCities: [gateway.airportCode],
      dateWindow: searchFilterOverrides?.dateWindow ?? null,
      departureDateFrom:
        facet.kind === "month"
          ? searchFilterOverrides?.departureDateFrom &&
            searchFilterOverrides.departureDateFrom > facet.monthStartIso
            ? searchFilterOverrides.departureDateFrom
            : facet.monthStartIso
          : (searchFilterOverrides?.departureDateFrom ?? null),
      departureDateTo:
        facet.kind === "month"
          ? searchFilterOverrides?.departureDateTo &&
            searchFilterOverrides.departureDateTo < facet.monthEndIso
            ? searchFilterOverrides.departureDateTo
            : facet.monthEndIso
          : (searchFilterOverrides?.departureDateTo ?? null),
      roomType: searchFilterOverrides?.roomType ?? "any",
      makkahDistanceBands: searchFilterOverrides?.makkahDistanceBands ?? [],
      makkahRoads: searchFilterOverrides?.makkahRoads ?? [],
      makkahHotels: searchFilterOverrides?.makkahHotels ?? [],
      madinahDistanceBands: searchFilterOverrides?.madinahDistanceBands ?? [],
      madinahRoads: searchFilterOverrides?.madinahRoads ?? [],
      madinahHotels: searchFilterOverrides?.madinahHotels ?? [],
      airlines: searchFilterOverrides?.airlines ?? [],
      arrivalAirports: searchFilterOverrides?.arrivalAirports ?? [],
      departureTimes: searchFilterOverrides?.departureTimes ?? [],
      durations: hasDurationOverride
        ? uniqueOverrideDurations
        : facet.kind === "duration"
          ? intrinsicDurations
          : [],
      packageMode: searchFilterOverrides?.packageMode ?? "all",
      hotelSearch: searchFilterOverrides?.hotelSearch ?? "",
      maxPricePkr: searchFilterOverrides?.maxPricePkr ?? null,
      sort: searchFilterOverrides?.sort ?? "date_asc",
      page: searchFilterOverrides?.page ?? 1,
      pageSize: searchFilterOverrides?.pageSize ?? 20,
    }

    const hasHotelLevelOverride = Boolean(
      hasInteractiveOverride &&
      (effectiveFilter.roomType !== "any" ||
        effectiveFilter.makkahDistanceBands.length > 0 ||
        effectiveFilter.makkahRoads.length > 0 ||
        effectiveFilter.makkahHotels.length > 0 ||
        effectiveFilter.madinahDistanceBands.length > 0 ||
        effectiveFilter.madinahRoads.length > 0 ||
        effectiveFilter.madinahHotels.length > 0 ||
        effectiveFilter.hotelSearch.trim().length > 0 ||
        effectiveFilter.maxPricePkr !== null)
    )

    let matchedInteractiveFlights: PublicFlightGroupCardDto[]
    if (!hasInteractiveOverride) {
      matchedInteractiveFlights = canonicalMatchedFlights
    } else if (!hasHotelLevelOverride) {
      matchedInteractiveFlights = sortUmrahBoardCards(
        canonicalMatchedFlights.filter((card) =>
          doesCardMatchFlightFilters(card, effectiveFilter)
        ),
        effectiveFilter.sort
      )
    } else {
      const indexEntries =
        tierIndexEntries.length > 0
          ? tierIndexEntries
          : await getPublicUmrahMatrixIndexEntries()
      const rebuiltCards: PublicFlightGroupCardDto[] = []
      for (const entry of indexEntries) {
        if (!doesCardMatchFlightFilters(entry.flight, effectiveFilter)) continue
        if (
          !doesFlightMatchFacet(entry.flight, facet, pkgById, entry.options)
        ) {
          continue
        }
        const criteriaMatched = entry.options.filter((opt) =>
          doesOptionMatchBoardCriteria(opt, effectiveFilter)
        )
        const hasExplicitTierOptions =
          facet.kind === "tier" &&
          entry.options.some((opt) =>
            doesHotelOptionMatchTierFacet(opt, facet.slug)
          )
        const matchingOptions =
          facet.kind === "tier" && hasExplicitTierOptions
            ? criteriaMatched.filter((opt) =>
                doesHotelOptionMatchTierFacet(opt, facet.slug)
              )
            : criteriaMatched
        if (matchingOptions.length === 0) continue

        rebuiltCards.push(
          projectCardOntoMatchingOptions(
            entry.flight,
            matchingOptions,
            effectiveFilter.roomType
          )
        )
      }
      matchedInteractiveFlights = sortUmrahBoardCards(
        rebuiltCards,
        effectiveFilter.sort
      )
    }

    let resolvedFacets: UmrahBoardResultDto["facets"]
    try {
      const facetBoard = await queryPublicUmrahFlightBoard({
        ...(hasInteractiveOverride ? effectiveFilter : baseFilter),
        page: 1,
        pageSize: 1,
      })
      resolvedFacets = facetBoard.facets
    } catch {
      resolvedFacets = buildFallbackFacetsFromFlights(matchedInteractiveFlights)
    }

    const boardData = buildFilteredBoardDto(
      resolvedFacets,
      matchedInteractiveFlights,
      snapshot.totalFlights,
      snapshot.generatedAtIso,
      hasInteractiveOverride ? effectiveFilter.page : 1,
      hasInteractiveOverride ? effectiveFilter.pageSize : 20
    )

    const copy = buildFacetCopyAndFaqs(gateway, facet, stats)
    const cityFlights = snapshot.flights.filter(
      (card) => card.gatewayCode === gateway.airportCode
    )
    const siblingFacets = getGatewayNavigationFacets(gateway)
      .filter((link) => link.slug !== facet.slug)
      .map((link) => {
        if (link.kind === "duration") {
          const def = UMRAH_DURATION_FACETS.find((d) => d.slug === link.slug)
          if (def) {
            return {
              ...link,
              flightsCount: cityFlights.filter(
                (card) =>
                  card.durationDays >= def.minDays &&
                  card.durationDays <= def.maxDays
              ).length,
            }
          }
        } else if (link.kind === "month") {
          const monthDef = parseUmrahFacetSlug(link.slug)
          if (monthDef?.kind === "month") {
            return {
              ...link,
              flightsCount: cityFlights.filter((card) =>
                Boolean(card.outboundDate?.startsWith(`${monthDef.monthKey}-`))
              ).length,
            }
          }
        }
        return link
      })

    return {
      gateway,
      facet,
      canonicalPath,
      canonicalUrl,
      shouldIndex,
      ...copy,
      stats,
      boardData,
      boardFilters: effectiveFilter,
      airlineBreakdown,
      siblingFacets,
    }
  }
)

export async function getAllIndexableUmrahFacetSitemapEntries(): Promise<
  Array<{ url: string; lastModified: Date; priority: number }>
> {
  try {
    const [snapshot, allPackages, indexEntries] = await Promise.all([
      getPublicUmrahMatrixSnapshot(),
      getPublicGroupPackagesSummary(),
      getPublicUmrahMatrixIndexEntries().catch(() => []),
    ])

    const pkgById = new Map(allPackages.map((p) => [p.id, p]))
    const optionsByFlightKey = new Map<string, PublicFlightHotelOptionDto[]>()
    const optionsByPkgId = new Map<string, PublicFlightHotelOptionDto[]>()
    for (const entry of indexEntries) {
      optionsByFlightKey.set(
        buildFlightOptionLookupKey(entry.flight),
        entry.options
      )
      if (!optionsByPkgId.has(entry.flight.packageId)) {
        optionsByPkgId.set(entry.flight.packageId, entry.options)
      }
    }
    const rollingMonths = getRollingMonthFacets(new Date(), 12)
    const allFacets: UmrahFacetDefinition[] = [
      ...UMRAH_DURATION_FACETS,
      ...rollingMonths,
      ...UMRAH_TIER_FACETS,
    ]

    let latestUpdated = new Date("2026-11-15T00:00:00.000Z")
    for (const pkg of allPackages) {
      if (pkg.updatedAt && pkg.updatedAt.getTime() > latestUpdated.getTime()) {
        latestUpdated = pkg.updatedAt
      }
    }

    const flightsByGateway = new Map<string, PublicFlightGroupCardDto[]>()
    for (const flight of snapshot.flights) {
      const list = flightsByGateway.get(flight.gatewayCode) ?? []
      list.push(flight)
      flightsByGateway.set(flight.gatewayCode, list)
    }

    const entries: Array<{
      url: string
      lastModified: Date
      priority: number
    }> = []

    for (const citySlug of ALL_PAKISTAN_GATEWAY_CITY_SLUGS) {
      const gateway = ALL_PAKISTAN_GATEWAY_CITIES[citySlug]
      const cityFlights = flightsByGateway.get(gateway.airportCode) ?? []

      for (const facet of allFacets) {
        const hasActiveMatch =
          cityFlights.length > 0 &&
          cityFlights.some((flight) =>
            doesFlightMatchFacet(
              flight,
              facet,
              pkgById,
              optionsByFlightKey.get(buildFlightOptionLookupKey(flight)) ??
                optionsByPkgId.get(flight.packageId)
            )
          )
        if (
          !hasActiveMatch &&
          !isEvergreenCoreUmrahFacet(gateway.slug, facet)
        ) {
          continue
        }

        entries.push({
          url: `${CANONICAL_ORIGIN}/umrah-packages/from-${gateway.slug}/${facet.slug}`,
          lastModified: latestUpdated,
          priority:
            facet.kind === "duration"
              ? 0.88
              : facet.kind === "tier"
                ? 0.85
                : 0.82,
        })
      }
    }

    return entries
  } catch {
    const fallbackEntries: Array<{
      url: string
      lastModified: Date
      priority: number
    }> = []
    const fallbackDate = new Date("2026-12-08T00:00:00.000Z")
    const evergreenFacets: UmrahFacetDefinition[] = [
      ...UMRAH_DURATION_FACETS,
      ...UMRAH_TIER_FACETS,
    ]
    for (const citySlug of ALL_PAKISTAN_GATEWAY_CITY_SLUGS) {
      const gateway = ALL_PAKISTAN_GATEWAY_CITIES[citySlug]
      for (const facet of evergreenFacets) {
        if (!isEvergreenCoreUmrahFacet(gateway.slug, facet)) continue
        fallbackEntries.push({
          url: `${CANONICAL_ORIGIN}/umrah-packages/from-${gateway.slug}/${facet.slug}`,
          lastModified: fallbackDate,
          priority: facet.kind === "duration" ? 0.88 : 0.85,
        })
      }
    }
    return fallbackEntries
  }
}

const LEGACY_NATIONAL_DURATION_ALIASES: Readonly<
  Record<string, NationalUmrahDurationSlug>
> = {
  "7-day": "7-days",
  "10-day": "10-days",
  "14-day": "15-days",
  "14-days": "15-days",
  "15-day": "15-days",
  "17-day": "15-days",
  "17-days": "15-days",
  "18-day": "15-days",
  "18-days": "15-days",
  "20-day": "21-days",
  "20-days": "21-days",
  "21-day": "21-days",
  "24-day": "21-days",
  "24-days": "21-days",
  "28-day": "28-days",
  "29-day": "28-days",
  "29-days": "28-days",
  "30-day": "28-days",
  "30-days": "28-days",
}

export function isNationalUmrahDurationSlug(
  rawSlug: string | null | undefined
): rawSlug is NationalUmrahDurationSlug {
  const cleaned = (rawSlug ?? "").trim()
  return (NATIONAL_UMRAH_DURATION_SLUGS as readonly string[]).includes(cleaned)
}

/**
 * Resolves singular, near-duration (`14-days` -> `15-days`, `20-days` -> `21-days`),
 * or mixed-case national duration URLs under `/umrah-packages/{slug}` to their canonical
 * `/umrah-packages/{7|10|15|21}-days` target for a `308 Permanent Redirect`.
 */
export function resolveLegacyNationalUmrahDurationRedirectPath(
  rawSlug: string | null | undefined
): string | null {
  const trimmed = (rawSlug ?? "").trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()
  const mapped =
    LEGACY_NATIONAL_DURATION_ALIASES[lower] ??
    ((NATIONAL_UMRAH_DURATION_SLUGS as readonly string[]).includes(lower)
      ? (lower as NationalUmrahDurationSlug)
      : null)
  if (!mapped) return null
  if (trimmed === mapped) return null
  return `/umrah-packages/${mapped}`
}

export function buildNationalUmrahDurationSeoMetadata(
  data: Pick<NationalUmrahDurationPageData, "facet" | "stats" | "canonicalPath">
): Metadata {
  const { facet, stats, canonicalPath } = data
  const hasLivePrice = stats.lowestQuadPkr !== null && stats.lowestQuadPkr > 0
  const pricePhrase = hasLivePrice
    ? `from ${formatPkrCompact(stats.lowestQuadPkr!)}`
    : "at live PKR rates"

  const titleCandidates = [
    `${facet.label} Umrah Package from Pakistan Price | Al Ramlah`,
    `${facet.label} Umrah Packages from Pakistan | Al Ramlah Travels`,
    `${facet.label} Umrah Packages Pakistan (PKR) | Al Ramlah`,
  ]
  const title =
    titleCandidates.find((c) => c.length >= 50 && c.length <= 60) ??
    titleCandidates[0]!

  const description = `Compare ${facet.label.toLowerCase()} Umrah packages from Pakistan (Lahore, Karachi & Islamabad) ${pricePhrase} with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels & Saudi e-visa.`

  return buildPublicMetadata({
    path: canonicalPath,
    title,
    description,
  })
}

export const getNationalUmrahDurationPageData = cache(
  async (rawSlug: string): Promise<NationalUmrahDurationPageData | null> => {
    const cleaned = (rawSlug ?? "").trim().toLowerCase()
    if (!isNationalUmrahDurationSlug(cleaned)) {
      return null
    }
    const facet = UMRAH_DURATION_FACETS.find((d) => d.slug === cleaned)
    if (!facet) {
      return null
    }

    const canonicalPath = `/umrah-packages/${facet.slug}`
    const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`
    const durationDaysList = getDurationBoundsArray(facet)

    const snapshot = await getPublicUmrahMatrixSnapshot().catch(() => ({
      flights: [],
      totalFlights: 0,
      generatedAtIso: "1970-01-01T00:00:00.000Z",
      isSlimFallback: true,
      isDegradedFallback: true,
    }))

    const matchedFlights = sortUmrahBoardCards(
      snapshot.flights.filter(
        (card) =>
          card.durationDays >= facet.minDays &&
          card.durationDays <= facet.maxDays
      ),
      "date_asc"
    )

    const stats = computeFacetStats(matchedFlights)
    const airlineBreakdown = computeAirlineBreakdown(matchedFlights)

    const gatewayBreakdown: NationalUmrahGatewayBreakdownRow[] =
      ALL_PAKISTAN_GATEWAY_CITY_SLUGS.map((citySlug) => {
        const gateway = ALL_PAKISTAN_GATEWAY_CITIES[citySlug]
        const cityCards = matchedFlights.filter(
          (c) => c.gatewayCode === gateway.airportCode
        )
        let lowestPkr: number | null = null
        for (const c of cityCards) {
          if (
            c.lowestMatchingPkr !== null &&
            c.lowestMatchingPkr > 0 &&
            (lowestPkr === null || c.lowestMatchingPkr < lowestPkr)
          ) {
            lowestPkr = Math.round(c.lowestMatchingPkr)
          }
        }
        return {
          citySlug,
          cityName: gateway.cityName,
          airportCode: gateway.airportCode,
          href: `/umrah-packages/from-${citySlug}/${facet.slug}`,
          flightsCount: cityCards.length,
          lowestPkr,
        }
      }).filter(
        (row) =>
          row.flightsCount > 0 ||
          row.citySlug === "lahore" ||
          row.citySlug === "karachi" ||
          row.citySlug === "islamabad"
      )

    const boardFilters: UmrahBoardFilterInput = {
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
      durations: durationDaysList,
      packageMode: "all",
      hotelSearch: "",
      maxPricePkr: null,
      sort: "date_asc",
      page: 1,
      pageSize: 20,
    }

    let resolvedFacets: UmrahBoardResultDto["facets"]
    try {
      const facetBoard = await queryPublicUmrahFlightBoard({
        durations: durationDaysList,
        page: 1,
        pageSize: 1,
      })
      resolvedFacets = facetBoard.facets
    } catch {
      resolvedFacets = buildFallbackFacetsFromFlights(matchedFlights)
    }

    const boardData = buildFilteredBoardDto(
      resolvedFacets,
      matchedFlights,
      snapshot.totalFlights,
      snapshot.generatedAtIso,
      1,
      20
    )

    const dur = DURATION_EDITORIAL_PROFILES[facet.slug]
    const durationAdjective = facet.slug.replace("-days", "-day")
    const h1 = `${facet.label} Umrah Packages from Pakistan`
    const heroLead =
      stats.matchingFlightsCount > 0 &&
      stats.lowestQuadPkr !== null &&
      stats.lowestQuadPkr > 0
        ? `Compare ${stats.matchingFlightsCount} confirmed ${durationAdjective} Umrah departures from Pakistan starting from ${formatPkrCompact(stats.lowestQuadPkr)} per adult, with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels, and Saudi e-visa.`
        : stats.matchingFlightsCount > 0
          ? `Compare ${stats.matchingFlightsCount} confirmed ${durationAdjective} Umrah departures from Pakistan with ${facet.makkahNights}N Makkah, ${facet.madinahNights}N Madinah hotels, and Saudi e-visa.`
          : `Plan a ${durationAdjective} Umrah package from Lahore, Karachi, or Islamabad with ${facet.makkahNights} nights in Makkah, ${facet.madinahNights} nights in Madinah, verified Haramain hotels, and Saudi e-visa.`

    const editorialSections: UmrahFacetEditorialSection[] = [
      {
        heading: dur.pacingTitle,
        badge: dur.splitBadge,
        body: `${dur.pacingNarrative} Compare live departures from Lahore, Karachi, Islamabad, Multan, Sialkot, and Peshawar in one PKR list.`,
      },
      {
        heading: `${facet.label} ${dur.splitHeadingSuffix}`,
        badge: `${facet.makkahNights}N Makkah + ${facet.madinahNights}N Madinah`,
        body: `${dur.splitNarrative} ${dur.operationalDetail}`,
      },
      {
        heading: dur.visaHeadingSuffix,
        badge: "Saudi E-Visa & Baggage",
        body: `${dur.visaRule} Every adult and child gets a dedicated bed and seat; infants under 2 pay only the fixed infant airfare and visa rate.`,
      },
    ]

    const faqs: FaqJsonLdItem[] = [
      {
        question: `What is the ${facet.label.toLowerCase()} Umrah package price in Pakistan?`,
        answer:
          stats.lowestQuadPkr !== null && stats.lowestQuadPkr > 0
            ? `Confirmed ${facet.label.toLowerCase()} Umrah group packages from Pakistan currently start from ${formatPkrCompact(stats.lowestQuadPkr)} per adult in shared/quad occupancy across ${stats.matchingFlightsCount} live airline departures, varying by departure city and Makkah/Madinah hotel distance.`
            : `${facet.label} Umrah package tariffs from Pakistan depend on airline seat inventory and Hijri hotel season; request a tailored ${facet.plannerNights}-night PKR quote from our Askari 10 Lahore desk.`,
      },
      {
        question: `How are Makkah and Madinah nights split on a ${facet.label.toLowerCase()} Umrah trip?`,
        answer: `${dur.splitNarrative} Recommended split: ${dur.nightSplitSummary}.`,
      },
      {
        question: `Which Pakistani cities offer ${facet.label.toLowerCase()} Umrah departures?`,
        answer: `Al Ramlah Travels coordinates ${facet.label.toLowerCase()} Umrah flights from Lahore (LHE), Karachi (KHI), and Islamabad (ISB), plus regional blocks from Multan (MUX), Sialkot (SKT), Faisalabad (LYP), and Peshawar (PEW) with digital WhatsApp e-visa processing nationwide.`,
      },
      {
        question: `Which Haramain hotels suit ${facet.label.toLowerCase()} Pakistani families best?`,
        answer: `${dur.faqAngleHotel} ${dur.faqAngleRefundAndSwap}`,
      },
    ]

    const siblingDurations = NATIONAL_UMRAH_DURATION_SLUGS.map((slug) => {
      const def = UMRAH_DURATION_FACETS.find((d) => d.slug === slug)!
      const flightsCount = snapshot.flights.filter(
        (card) =>
          card.durationDays >= def.minDays && card.durationDays <= def.maxDays
      ).length
      return {
        slug,
        label: def.label,
        href: `/umrah-packages/${slug}`,
        flightsCount,
      }
    })

    return {
      facet,
      canonicalPath,
      canonicalUrl,
      h1,
      heroLead,
      nightSplitSummary: dur.nightSplitSummary,
      visaGuidance: dur.visaRule,
      editorialSections,
      faqs,
      stats,
      boardData,
      boardFilters,
      gatewayBreakdown,
      airlineBreakdown,
      siblingDurations,
    }
  }
)
