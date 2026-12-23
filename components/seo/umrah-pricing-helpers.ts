import type { Metadata } from "next"
import { formatPkr } from "@/components/public/public-utils"
export { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import { ORGANIZATION_JSONLD_ID, WEBSITE_JSONLD_ID } from "@/lib/seo/json-ld"
import {
  buildPublicMetadata,
  CANONICAL_ORIGIN,
  clampSeoDescription,
  clampSeoTitle,
} from "@/lib/seo/metadata"
import type { PublicGroupPackageDto } from "@/lib/seo/public-queries"
import {
  resolveUmrahGatewayCity,
  UMRAH_GATEWAY_CITY_SLUGS,
  type UmrahGatewayCityInfo,
  type UmrahGatewayCitySlug,
} from "@/lib/seo/slugs"
import {
  resolveWholeRoomMultipleValidation,
  type RoomOccupancyRules,
} from "@/lib/umrah/vendor-winner-comparator"

export interface FormattedPriceTier {
  label: string
  isBookable: boolean
  numericPrice: number | null
}

/**
 * Enforces `OD-09b`: any `<= 0`, `null`, `undefined`, or non-finite PKR tier
 * renders `"On Request"` and is excluded from checkout selection & `AggregateOffer` schema.
 */
export function formatTierPriceOrOnRequest(
  pricePkr: number | null | undefined
): FormattedPriceTier {
  if (
    typeof pricePkr === "number" &&
    Number.isFinite(pricePkr) &&
    pricePkr > 0
  ) {
    const rounded = Math.round(pricePkr)
    return {
      label: formatPkr(rounded),
      isBookable: true,
      numericPrice: rounded,
    }
  }
  return {
    label: "On Request",
    isBookable: false,
    numericPrice: null,
  }
}

/**
 * Computes the lowest positive (`> 0`) adult occupancy tier in PKR for a package,
 * or returns `null` when every room tier is `"On Request"` (`<= 0`).
 */
export function computeLowestPositivePackagePrice(
  pkg: Pick<
    PublicGroupPackageDto,
    "sharingPricePkr" | "quadPricePkr" | "triplePricePkr" | "doublePricePkr"
  > & { quintPricePkr?: number | null }
): number | null {
  const candidates = [
    pkg.sharingPricePkr,
    pkg.quintPricePkr,
    pkg.quadPricePkr,
    pkg.triplePricePkr,
    pkg.doublePricePkr,
  ].filter(
    (val): val is number =>
      typeof val === "number" && Number.isFinite(val) && val > 0
  )

  if (candidates.length === 0) {
    return null
  }
  return Math.min(...candidates)
}

export const TIER_DISPLAY_LABELS: Record<
  PublicGroupPackageDto["tier"],
  string
> = {
  vip_5star: "VIP 5-Star Courtyard",
  gold: "Executive Gold",
  silver: "Classic Family Silver",
  bronze: "Long-Stay Bronze",
  economy: "Value Saver Economy",
}

/**
 * Strictly resolves a URL segment (`"lahore"`, `"from-lahore"`, etc.) ONLY if the underlying
 * city slug is one of the 3 whitelisted Tier-1 gateways (`lahore`, `karachi`, `islamabad`).
 * Rejects airport codes like `"lhe"` or non-Tier-1 cities like `"peshawar"` (`404` per `GB-03`).
 */
export function resolveStrictGatewayCityRouteSlug(
  rawSegment: string | null | undefined
): UmrahGatewayCityInfo | null {
  const cleaned = (rawSegment ?? "")
    .trim()
    .toLowerCase()
    .replace(/^from-/, "")

  if (!(UMRAH_GATEWAY_CITY_SLUGS as readonly string[]).includes(cleaned)) {
    return null
  }
  return resolveUmrahGatewayCity(cleaned)
}

/**
 * Spec `0025` §3 `#2` metadata for `/umrah-packages` (`57`c title, `150`c description).
 */
export function buildUmrahHubMetadata(): Metadata {
  return buildPublicMetadata({
    path: "/umrah-packages",
    title: "Group Umrah Packages 2026–2027 in PKR | Al Ramlah Travels",
    description:
      "Compare fixed-departure Umrah packages from Pakistan with Sharing, Quint, Quad, Triple & Double PKR rates, steps-from-Haram hotels & Ziyarat tours.",
  })
}

/**
 * Spec `0025` §3 `#3` dynamic metadata for `/umrah-packages/[slug]`.
 * Guarantees rendered `<title>` is strictly `50–60` characters and `<meta name="description">` is `150–160` characters
 * across short, medium, and long CMS package titles.
 */
export function buildUmrahPackageSlugMetadata(
  pkg: Pick<
    PublicGroupPackageDto,
    | "slug"
    | "title"
    | "durationDays"
    | "makkahNights"
    | "madinahNights"
    | "makkahHotel"
    | "madinahHotel"
  >
): Metadata {
  const cleanTitle = pkg.title.replace(/\s+/g, " ").trim()
  const days = Math.max(1, Math.round(pkg.durationDays))

  // Build deterministic core candidates ordered from concise to descriptive so final branded title lands in 50..60 chars
  const suffixFull = " | Al Ramlah Travels" // 20 chars -> core needs 30..40 chars
  const suffixShort = " | Al Ramlah" // 12 chars -> core needs 38..48 chars

  const baseCore = `${cleanTitle} (${days}D Umrah)`
  let finalBrandedTitle: string

  if (
    baseCore.length + suffixFull.length >= 50 &&
    baseCore.length + suffixFull.length <= 60
  ) {
    finalBrandedTitle = `${baseCore}${suffixFull}`
  } else if (
    baseCore.length + suffixShort.length >= 50 &&
    baseCore.length + suffixShort.length <= 60
  ) {
    finalBrandedTitle = `${baseCore}${suffixShort}`
  } else if (baseCore.length + suffixFull.length < 50) {
    const expandedCandidates = [
      `${cleanTitle} (${days}-Day Umrah PKR)`,
      `${cleanTitle} — ${days}-Day Pakistan Umrah`,
      `${cleanTitle} (${days}-Day Group Umrah in PKR)`,
    ]
    const matched = expandedCandidates.find(
      (c) =>
        c.length + suffixFull.length >= 50 && c.length + suffixFull.length <= 60
    )
    if (matched) {
      finalBrandedTitle = `${matched}${suffixFull}`
    } else {
      const paddedCore = `${cleanTitle} — ${days}-Day Pakistan Group Umrah`
      const clamped = clampSeoTitle(paddedCore, 60 - suffixShort.length)
      finalBrandedTitle = `${clamped}${suffixShort}`
    }
  } else {
    // baseCore is long (> 48 chars): clamp core to 38..48 chars + " | Al Ramlah" (12 chars) => 50..60 chars
    const maxCore = 60 - suffixShort.length // 48
    let clampedCore = clampSeoTitle(baseCore, maxCore)
    if (clampedCore.length + suffixShort.length < 50) {
      clampedCore = clampSeoTitle(`${clampedCore} PKR`, maxCore)
    }
    finalBrandedTitle = `${clampedCore}${suffixShort}`
  }

  const rawDescription = clampSeoDescription(
    `Book ${cleanTitle} from Pakistan: ${days}-day Umrah group (${pkg.makkahNights}N Makkah, ${pkg.madinahNights}N Madinah) with verified Haramain hotels, Saudi visa & PKR tiers.`,
    150,
    160
  )

  return buildPublicMetadata({
    path: `/umrah-packages/${pkg.slug}`,
    title: finalBrandedTitle,
    description: rawDescription,
  })
}

const CITY_METADATA_MAP: Record<
  UmrahGatewayCitySlug,
  { title: string; description: string; h1: string }
> = {
  lahore: {
    title: "15 & 21 Days Umrah from Lahore (LHE) | Al Ramlah Travels",
    description:
      "Compare 15 & 21 days Umrah packages from Lahore (LHE) to Jeddah & Madinah with verified Haramain hotels, Askari 10 support, Saudi visa & fixed PKR fares.",
    h1: "Umrah Packages from Lahore (Allama Iqbal International Airport — LHE)",
  },
  karachi: {
    title: "15 & 21 Days Umrah from Karachi (KHI) | Al Ramlah Travels",
    description:
      "Explore 15 & 21 days Umrah packages from Karachi (KHI) with Saudia, PIA & Gulf carriers, Haramain courtyard hotels, Saudi e-visa & transparent PKR tiers.",
    h1: "Umrah Packages from Karachi (Jinnah International Airport — KHI)",
  },
  islamabad: {
    title: "15 & 21 Days Umrah from Islamabad (ISB) | Al Ramlah Travels",
    description:
      "Book 15 & 21 days Umrah packages from Islamabad International (ISB) with direct flights, Madinah-first or Jeddah routes, Haramain stays & fixed PKR rates.",
    h1: "Umrah Packages from Islamabad & Rawalpindi (ISB Gateway)",
  },
}

/**
 * Spec `0025` §3 `#4`–`#6` metadata for `/umrah-packages/from-lahore|from-karachi|from-islamabad`.
 */
export function buildUmrahCitySpokeMetadata(
  citySlug: UmrahGatewayCitySlug
): Metadata {
  const entry = CITY_METADATA_MAP[citySlug]
  return buildPublicMetadata({
    path: `/umrah-packages/from-${citySlug}`,
    title: entry.title,
    description: entry.description,
  })
}

export function getUmrahCityPrimaryHeading(
  citySlug: UmrahGatewayCitySlug
): string {
  return CITY_METADATA_MAP[citySlug].h1
}

/**
 * Builds `CollectionPage` + `ItemList` JSON-LD for `/umrah-packages` (`Spec 0025` §3 `#2`).
 * Strictly omits `AggregateRating` and `<= 0` PKR offers (`OD-09b`, `OD-10`).
 */
export function buildUmrahHubJsonLd(
  packages: ReadonlyArray<
    Pick<
      PublicGroupPackageDto,
      "slug" | "title" | "durationDays" | "makkahNights" | "madinahNights"
    >
  >
): ReadonlyArray<Record<string, unknown>> {
  const hubUrl = `${CANONICAL_ORIGIN}/umrah-packages`
  const listId = `${hubUrl}#itemlist`

  const collectionPage: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${hubUrl}#collection`,
    url: hubUrl,
    name: "Fixed-Departure Group Umrah Packages from Pakistan (2026–2027)",
    description:
      "Compare fixed-departure group Umrah itineraries from Lahore (LHE), Karachi (KHI), and Islamabad (ISB) with transparent PKR occupancy rates, Haramain hotels, and Saudi e-visa processing.",
    inLanguage: "en-PK",
    isPartOf: {
      "@id": WEBSITE_JSONLD_ID,
    },
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    mainEntity: {
      "@id": listId,
    },
  }

  const itemList: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": listId,
    name: "Active Group Umrah Packages in PKR",
    url: hubUrl,
    numberOfItems: packages.length,
    itemListElement: packages.map((pkg, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: `${pkg.title} (${pkg.durationDays} Days — ${pkg.makkahNights}N Makkah, ${pkg.madinahNights}N Madinah)`,
      url: `${CANONICAL_ORIGIN}/umrah-packages/${encodeURIComponent(pkg.slug)}`,
    })),
  }

  return [collectionPage, itemList]
}

/**
 * Builds `CollectionPage` JSON-LD for `/umrah-packages/from-[city]` (`Spec 0025` §3 `#4`–`#6`).
 */
export function buildUmrahCityCollectionJsonLd(
  gateway: UmrahGatewayCityInfo,
  packages: ReadonlyArray<Pick<PublicGroupPackageDto, "slug" | "title">>
): Record<string, unknown> {
  const spokeUrl = `${CANONICAL_ORIGIN}/umrah-packages/${gateway.routeSegment}`

  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${spokeUrl}#collection`,
    url: spokeUrl,
    name: getUmrahCityPrimaryHeading(gateway.slug),
    description: CITY_METADATA_MAP[gateway.slug].description,
    inLanguage: "en-PK",
    isPartOf: {
      "@id": WEBSITE_JSONLD_ID,
    },
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: packages.length,
      itemListElement: packages.map((pkg, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: pkg.title,
        url: `${CANONICAL_ORIGIN}/umrah-packages/${encodeURIComponent(pkg.slug)}`,
      })),
    },
  }
}

/**
 * Computes word-level `n`-gram Jaccard similarity (`0..1`) and uniqueness (`1 - similarity`)
 * between two text/HTML documents (`GB-03` `>= 50%` differentiation metric).
 */
export function computeWordNgramUniqueness(
  rawA: string,
  rawB: string,
  n = 4
): { similarity: number; uniqueness: number } {
  const extractShingles = (raw: string): Set<string> => {
    const plain = raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim()

    const tokens = plain.split(" ").filter((t) => t.length > 0)
    const shingles = new Set<string>()
    if (tokens.length < n) {
      if (tokens.length > 0) shingles.add(tokens.join(" "))
      return shingles
    }
    for (let i = 0; i <= tokens.length - n; i += 1) {
      shingles.add(tokens.slice(i, i + n).join(" "))
    }
    return shingles
  }

  const setA = extractShingles(rawA)
  const setB = extractShingles(rawB)

  if (setA.size === 0 && setB.size === 0) {
    return { similarity: 1, uniqueness: 0 }
  }

  let intersection = 0
  for (const item of setA) {
    if (setB.has(item)) {
      intersection += 1
    }
  }
  const union = setA.size + setB.size - intersection
  const similarity = union === 0 ? 0 : intersection / union
  return {
    similarity,
    uniqueness: 1 - similarity,
  }
}

const OPTIMIZED_IMAGE_EXACT_HOSTS = new Set([
  "r2.alramlahtravels.com",
  "assets.alramlahtravels.com",
  "images.unsplash.com",
  "plus.unsplash.com",
  "lh3.googleusercontent.com",
  "avatars.githubusercontent.com",
])

const OPTIMIZED_IMAGE_WILDCARD_SUFFIXES = [
  ".r2.dev",
  ".r2.cloudflarestorage.com",
  ".public.blob.vercel-storage.com",
] as const

/**
 * Determines whether `<Image>` must set `unoptimized={true}` for a given `src`.
 * Returns `false` for local `/` paths and `https://` URLs matching `next.config.ts`
 * `images.remotePatterns`, and `true` for arbitrary external supplier or `data:` URLs
 * so Next.js image optimization optimizes configured hosts without throwing on unknown ones.
 */
export function shouldBypassNextImageOptimization(src: string): boolean {
  const trimmed = src.trim()
  if (!trimmed) {
    return true
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return false
  }

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:") {
      return true
    }

    const hostname = parsed.hostname.toLowerCase()
    if (OPTIMIZED_IMAGE_EXACT_HOSTS.has(hostname)) {
      return false
    }

    if (
      OPTIMIZED_IMAGE_WILDCARD_SUFFIXES.some(
        (suffix) => hostname.endsWith(suffix) && hostname.length > suffix.length
      )
    ) {
      return false
    }

    return true
  } catch {
    return true
  }
}

export type PublicUmrahRoomTierKey =
  | "sharing"
  | "quint"
  | "quad"
  | "triple"
  | "double"

export interface PricedUmrahRoomTierInput {
  readonly key: PublicUmrahRoomTierKey
  readonly price: number
}

/**
 * Resolves a smart default room tier (`FLOW-04`):
 * 1. Honors an explicit priced `preferredRoomType` if `price > 0`.
 * 2. Otherwise chooses the lowest positive (`> 0`) priced tier (skipping `0`/`null` `"On Request"` tiers,
 *    e.g. zero-sharing Markazia/SAER/Rahimia packages).
 * 3. Falls back to `"quad"` only if every tier is `"On Request"`.
 */
export function resolveSmartDefaultUmrahRoomTier(
  tiers: ReadonlyArray<PricedUmrahRoomTierInput>,
  preferredRoomType?: PublicUmrahRoomTierKey | null
): PublicUmrahRoomTierKey {
  if (preferredRoomType) {
    const matched = tiers.find(
      (t) => t.key === preferredRoomType && Number.isFinite(t.price) && t.price > 0
    )
    if (matched) return matched.key
  }

  const priced = tiers.filter(
    (t) => Number.isFinite(t.price) && t.price > 0
  )
  if (priced.length === 0) {
    return preferredRoomType ?? "quad"
  }

  let best = priced[0]!
  for (const candidate of priced) {
    if (candidate.price < best.price) {
      best = candidate
    }
  }
  return best.key
}

/**
 * Snaps an adult passenger count so `adults + childrenWithBed` ALWAYS satisfies
 * both minimum beds AND whole-room multiple rules (`FLOW-04`, `resolveWholeRoomMultipleValidation`).
 */
export function snapAdultsForUmrahRoomTier(params: {
  roomType: PublicUmrahRoomTierKey
  desiredAdults: number
  childrenWithBed?: number
  roomOccupancyRules?: Partial<RoomOccupancyRules> | null
  maxSeats?: number | null
}): number {
  const children = Math.max(0, Math.floor(params.childrenWithBed ?? 0))
  const rawAdults = Number.isFinite(params.desiredAdults)
    ? Math.max(1, Math.min(30, Math.floor(params.desiredAdults)))
    : 2
  const validation = resolveWholeRoomMultipleValidation(
    params.roomType,
    rawAdults + children,
    params.roomOccupancyRules
  )
  const requiredMinBeds = Math.max(validation.minBeds, validation.requiredMultiple)
  const multiple = Math.max(1, validation.requiredMultiple)
  const maxAllowedBeds =
    typeof params.maxSeats === "number" &&
    Number.isFinite(params.maxSeats) &&
    params.maxSeats > 0
      ? Math.min(30 + children, Math.floor(params.maxSeats))
      : 30 + children

  // Never auto-snap above open seats when remaining capacity cannot fill even 1 whole room.
  if (
    typeof params.maxSeats === "number" &&
    Number.isFinite(params.maxSeats) &&
    params.maxSeats > 0 &&
    maxAllowedBeds < requiredMinBeds
  ) {
    return Math.max(1, Math.min(rawAdults, Math.max(1, maxAllowedBeds - children)))
  }

  let targetBeds = Math.max(requiredMinBeds, rawAdults + children)
  if (multiple > 1 && targetBeds % multiple !== 0) {
    const roundedUp = Math.ceil(targetBeds / multiple) * multiple
    if (roundedUp <= maxAllowedBeds) {
      targetBeds = roundedUp
    } else {
      const roundedDown = Math.floor(maxAllowedBeds / multiple) * multiple
      targetBeds =
        roundedDown >= requiredMinBeds ? roundedDown : roundedUp
    }
  }

  return Math.max(1, Math.min(30, targetBeds - children))
}

/**
 * Computes both the smart default room tier AND a guaranteed-valid initial adult count
 * so no Umrah booking modal, drawer, CTA, or showcase ever opens broken (`2 < 4`).
 */
export function resolveInitialUmrahRoomAndAdults(params: {
  tiers: ReadonlyArray<PricedUmrahRoomTierInput>
  preferredRoomType?: PublicUmrahRoomTierKey | null
  preferredAdults?: number | null
  childrenWithBed?: number
  roomOccupancyRules?: Partial<RoomOccupancyRules> | null
  maxSeats?: number | null
}): { roomType: PublicUmrahRoomTierKey; adults: number } {
  const roomType = resolveSmartDefaultUmrahRoomTier(
    params.tiers,
    params.preferredRoomType
  )
  const desiredAdults =
    typeof params.preferredAdults === "number" &&
    Number.isFinite(params.preferredAdults) &&
    params.preferredAdults >= 1
      ? Math.floor(params.preferredAdults)
      : 2
  const adults = snapAdultsForUmrahRoomTier({
    roomType,
    desiredAdults,
    childrenWithBed: params.childrenWithBed ?? 0,
    roomOccupancyRules: params.roomOccupancyRules,
    maxSeats: params.maxSeats,
  })
  return { roomType, adults }
}

/**
 * Tri-state in-flight meal label (`FLOW-23`): never labels `null` as `"No Meal Included"`.
 */
export function formatTriStateMealLabel(
  mealIncluded: boolean | null | undefined
): string {
  if (mealIncluded === true) return "In-Flight Meal Included"
  if (mealIncluded === false) return "Meal Optional / Excluded"
  return "Airline Meal Policy / On Request"
}

export function formatTriStateMealShortLabel(
  mealIncluded: boolean | null | undefined
): string {
  if (mealIncluded === true) return "Meal Included"
  if (mealIncluded === false) return "No Meal"
  return "Meal Policy / On Request"
}

export function formatHotelMealPlanLabel(
  plan: string | null | undefined
): string | null {
  const normalized = (plan ?? "").trim().toLowerCase()
  if (!normalized || normalized === "room_only") return "Room Only"
  if (normalized === "breakfast") return "Daily Breakfast (BB)"
  if (normalized === "half_board") return "Half Board (HB)"
  if (normalized === "full_board") return "Full Board (FB)"
  return normalized.replace(/_/g, " ")
}

export interface NormalizedFlightLegDisplay {
  readonly from: string
  readonly to: string
  readonly flightNumber: string | null
  readonly departureTime: string | null
  readonly arrivalTime: string | null
  readonly departureDate: string | null
}

export interface FlightStopSummaryDisplay {
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly viaCode: string | null
  readonly badgeLabel: string
  readonly outboundLegs: readonly NormalizedFlightLegDisplay[]
  readonly returnLegs: readonly NormalizedFlightLegDisplay[]
}

interface RawFlightSegmentLike {
  readonly originCode?: string | null
  readonly destinationCode?: string | null
  readonly departureAirportCode?: string | null
  readonly arrivalAirportCode?: string | null
  readonly origin?: string | null
  readonly destination?: string | null
  readonly from?: string | null
  readonly to?: string | null
  readonly flightNumber?: string | null
  readonly departureTime?: string | null
  readonly arrivalTime?: string | null
  readonly departureDate?: string | null
}

function normalizeRawSegmentList(
  legs: ReadonlyArray<RawFlightSegmentLike> | null | undefined
): NormalizedFlightLegDisplay[] {
  if (!Array.isArray(legs)) return []
  const normalized: NormalizedFlightLegDisplay[] = []
  for (const leg of legs) {
    if (!leg) continue
    const from = (
      leg.originCode?.trim() ||
      leg.departureAirportCode?.trim() ||
      leg.origin?.trim() ||
      leg.from?.trim() ||
      ""
    ).toUpperCase()
    const to = (
      leg.destinationCode?.trim() ||
      leg.arrivalAirportCode?.trim() ||
      leg.destination?.trim() ||
      leg.to?.trim() ||
      ""
    ).toUpperCase()
    if (!from || !to) continue
    normalized.push({
      from,
      to,
      flightNumber: leg.flightNumber?.trim() || null,
      departureTime: leg.departureTime?.trim() || null,
      arrivalTime: leg.arrivalTime?.trim() || null,
      departureDate: leg.departureDate?.trim() || null,
    })
  }
  return normalized
}

/**
 * Formats truthful direct vs 1-stop connecting flight metadata (`FLOW-19`).
 */
export function formatFlightStopSummary(params: {
  isDirect?: boolean | null
  stopsCount?: number | null
  viaAirportCode?: string | null
  segments?: {
    readonly outbound?: ReadonlyArray<RawFlightSegmentLike> | null
    readonly return?: ReadonlyArray<RawFlightSegmentLike> | null
  } | null
}): FlightStopSummaryDisplay {
  const outboundLegs = normalizeRawSegmentList(params.segments?.outbound)
  const returnLegs = normalizeRawSegmentList(params.segments?.return)

  const inferredStops =
    typeof params.stopsCount === "number" && Number.isFinite(params.stopsCount)
      ? Math.max(0, Math.floor(params.stopsCount))
      : outboundLegs.length > 1
        ? outboundLegs.length - 1
        : params.isDirect === false
          ? 1
          : 0

  const isDirect = inferredStops === 0 && params.isDirect !== false
  const explicitVia = (params.viaAirportCode ?? "").trim().toUpperCase()
  const segmentVia =
    outboundLegs.length > 1 ? (outboundLegs[0]?.to ?? "") : ""
  const viaCode =
    !isDirect && /^[A-Z]{3}$/.test(explicitVia)
      ? explicitVia
      : !isDirect && /^[A-Z]{3}$/.test(segmentVia)
        ? segmentVia
        : null

  const stopWord = inferredStops > 1 ? `${inferredStops}-Stops` : "1-Stop"
  const badgeLabel = isDirect
    ? "Non-stop"
    : viaCode
      ? `${stopWord} via ${viaCode}`
      : stopWord

  return {
    isDirect,
    stopsCount: isDirect ? 0 : Math.max(1, inferredStops),
    viaCode,
    badgeLabel,
    outboundLegs,
    returnLegs,
  }
}

export interface OrderedHaramainStayDisplay {
  readonly startsInMadinah: boolean
  readonly cityOrder: readonly ("makkah" | "madinah")[]
  readonly sequencePill: string
  readonly arrivalAirportCode: string | null
  readonly arrivalAirportLabel: string | null
}

/**
 * Resolves truthful Makkah-first vs Madinah-first (`MAD -> MAK` / `MAD -> MAK -> MAD`) display ordering (`FLOW-20`).
 */
export function resolveOrderedHaramainStayDisplay(params: {
  arrivalAirportCode?: string | null
  citySequence?: string | null
  stays?: ReadonlyArray<{ readonly city: "makkah" | "madinah"; readonly nights: number }> | null
  makkahNights?: number
  madinahNights?: number
  packageMode?: "with_flight" | "land_only" | null
}): OrderedHaramainStayDisplay {
  const normalizedArrival = (params.arrivalAirportCode ?? "").trim().toUpperCase()
  const validStays = (params.stays ?? []).filter(
    (s) => s && Number.isFinite(s.nights) && s.nights > 0
  )
  const firstStayCity = validStays[0]?.city ?? null
  const startsInMadinah =
    firstStayCity === "madinah" ||
    normalizedArrival === "MED" ||
    Boolean(params.citySequence?.trim().toLowerCase().startsWith("madinah")) ||
    ((params.madinahNights ?? 0) > 0 && (params.makkahNights ?? 0) === 0)

  const arrivalAirportCode =
    params.packageMode === "land_only"
      ? null
      : normalizedArrival || (startsInMadinah ? "MED" : "JED")
  const arrivalAirportLabel =
    arrivalAirportCode === "MED"
      ? "Madinah (MED)"
      : arrivalAirportCode === "JED"
        ? "Jeddah (JED)"
        : arrivalAirportCode

  let sequencePill: string
  if (validStays.length >= 2) {
    sequencePill = validStays
      .map((s) => (s.city === "madinah" ? "MAD" : "MAK"))
      .join(" → ")
  } else if (startsInMadinah) {
    sequencePill =
      (params.makkahNights ?? 0) > 0 ? "MAD → MAK" : "MAD Only"
  } else {
    sequencePill =
      (params.madinahNights ?? 0) > 0 ? "MAK → MAD" : "MAK Only"
  }

  return {
    startsInMadinah,
    cityOrder: startsInMadinah ? ["madinah", "makkah"] : ["makkah", "madinah"],
    sequencePill,
    arrivalAirportCode,
    arrivalAirportLabel,
  }
}

export interface PublicPassengerManifestSummary {
  readonly adults: number
  readonly childrenTotal: number
  readonly childrenWithBed: number
  readonly childrenWithoutBed: number
  readonly infants: number
  readonly totalPassports: number
  readonly hotelBeds: number
  readonly flightOrCoachSeats: number
  readonly isTicketBooking: boolean
  readonly isLandOnly: boolean
  readonly partyBreakdownText: string
  readonly capacitySummaryText: string
}

/**
 * Computes non-double-counted pilgrim counts (`applications.children` already
 * includes `childrenWithoutBed`) and separates Hotel Beds (`adults + childrenWithBed`)
 * from Flight/Coach Seats (`adults + children`, omitted for Land-Only bookings)
 * across public QR vouchers and status tracker views (`FLOW-04` / `FLOW-12`).
 */
export function buildPublicPassengerManifestSummary(input: {
  adults: number
  children: number
  childrenWithoutBed?: number | null
  infants: number
  totalPassportCount?: number | null
  source?: string | null
  includeFlights?: boolean | null
  includeHotels?: boolean | null
  packageMode?: "with_flight" | "land_only" | null
  hasGroupTicket?: boolean | null
}): PublicPassengerManifestSummary {
  const adults = Math.max(0, Math.floor(input.adults))
  const childrenTotal = Math.max(0, Math.floor(input.children))
  const childrenWithoutBed = Math.max(
    0,
    Math.min(childrenTotal, Math.floor(input.childrenWithoutBed ?? 0))
  )
  const childrenWithBed = Math.max(0, childrenTotal - childrenWithoutBed)
  const infants = Math.max(0, Math.floor(input.infants))
  const totalPassports =
    typeof input.totalPassportCount === "number" && input.totalPassportCount > 0
      ? Math.floor(input.totalPassportCount)
      : adults + childrenTotal + infants

  const isTicketBooking =
    input.source === "group_ticket" || input.hasGroupTicket === true
  const isLandOnly =
    !isTicketBooking &&
    (input.packageMode === "land_only" || input.includeFlights === false)
  const hasHotels = !isTicketBooking && input.includeHotels !== false

  const hotelBeds = hasHotels ? adults + childrenWithBed : 0
  const flightOrCoachSeats = isLandOnly ? 0 : adults + childrenTotal

  const partyParts: string[] = [
    `${adults} ${adults === 1 ? "Adult" : "Adults"}`,
  ]
  if (isTicketBooking) {
    if (childrenTotal > 0) {
      partyParts.push(
        `${childrenTotal} ${childrenTotal === 1 ? "Child" : "Children"}`
      )
    }
  } else {
    if (childrenWithBed > 0) {
      partyParts.push(
        childrenWithoutBed > 0
          ? `${childrenWithBed} ${childrenWithBed === 1 ? "Child" : "Children"} w/ Bed`
          : `${childrenWithBed} ${childrenWithBed === 1 ? "Child" : "Children"}`
      )
    }
    if (childrenWithoutBed > 0) {
      partyParts.push(
        `${childrenWithoutBed} ${childrenWithoutBed === 1 ? "Child" : "Children"} w/o Bed`
      )
    }
  }
  if (infants > 0) {
    partyParts.push(`${infants} ${infants === 1 ? "Infant" : "Infants"}`)
  }

  const capacityParts: string[] = []
  if (isTicketBooking) {
    capacityParts.push(
      `${flightOrCoachSeats} ${flightOrCoachSeats === 1 ? "Flight Seat" : "Flight Seats"}`
    )
  } else {
    if (hasHotels) {
      capacityParts.push(
        `${hotelBeds} ${hotelBeds === 1 ? "Hotel Bed" : "Hotel Beds"}`
      )
    }
    if (!isLandOnly && input.includeFlights !== false) {
      capacityParts.push(
        `${flightOrCoachSeats} ${flightOrCoachSeats === 1 ? "Flight/Coach Seat" : "Flight/Coach Seats"}`
      )
    }
  }

  return {
    adults,
    childrenTotal,
    childrenWithBed,
    childrenWithoutBed,
    infants,
    totalPassports,
    hotelBeds,
    flightOrCoachSeats,
    isTicketBooking,
    isLandOnly,
    partyBreakdownText: partyParts.join(", "),
    capacitySummaryText: capacityParts.join(" · "),
  }
}
