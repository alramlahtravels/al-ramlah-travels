import { cache } from "react"
import type { Metadata } from "next"
import { and, eq } from "drizzle-orm"
import {
  FALLBACK_PUBLIC_HOTELS_BY_CITY,
  isValidHotelSpokeCity,
  type HotelSpokeCity,
} from "@/components/seo/guides-hotels-data"
import {
  computeLowestPositivePackagePrice,
  TIER_DISPLAY_LABELS,
} from "@/components/seo/umrah-pricing-helpers"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { createPublicCachedLoader } from "@/lib/cache/safe-unstable-cache"
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import {
  buildHotelDetailPath,
  canonicalizeHotelName,
  formatCuratedSpokeHotelName,
  formatHotelDistanceFromMosque,
  slugifyHotelName,
} from "@/lib/domain/hotel-canonical"
import { PUBLIC_CACHE_TAGS } from "@/lib/seo/cache-tags"
import type { FaqJsonLdItem } from "@/lib/seo/json-ld"
import {
  buildPublicMetadata,
  CANONICAL_ORIGIN,
  clampSeoDescription,
  clampSeoTitle,
} from "@/lib/seo/metadata"
import {
  getPublicGroupPackagesSummary,
  getPublicHotelsCatalog,
  type PublicGroupPackageDto,
  type PublicHotelDto,
} from "@/lib/seo/public-queries"
import { HARAMAIN_CITIES, normalizeRouteSlug } from "@/lib/seo/slugs"
import { formatAirlineShortName } from "@/lib/umrah/display-formatters"
import {
  findMatrixFlightsForHotel,
  getCityMatrixHotelPricingIndex,
  type MatrixCityHotelPricingIndex,
  type PublicFlightGroupCardDto,
} from "@/lib/umrah/flight-matrix-engine"

export { buildHotelDetailPath, slugifyHotelName }

export interface HotelMatchedPackageItem {
  id: string
  slug: string
  title: string
  tier: PublicGroupPackageDto["tier"]
  tierLabel: string
  durationDays: number
  makkahNights: number
  madinahNights: number
  packageMode: PublicGroupPackageDto["packageMode"]
  airlineName: string | null
  quadPricePkr: number | null
  lowestPricePkr: number | null
  matchedOptionLabel: string | null
  nextDepartureDate: string | null
  gatewayCodes: string[]
}

export interface HotelSiblingLink {
  name: string
  slug: string
  href: string
  starRating: number | null
  distanceLabel: string
  accessType: "walking" | "shuttle"
}

export interface HotelNearbyPricedAlternative {
  id: string
  slug: string
  name: string
  city: "makkah" | "madinah"
  starRating: number | null
  distanceMeters: number | null
  distanceLabel: string
  lowestPricePkr: number
  activePackageCount: number
}

export interface HotelDetailSpokeData {
  city: HotelSpokeCity
  cityLabel: "Makkah" | "Madinah"
  arabicCity: string
  arabicMosque: string
  sacredMosqueName: string
  hotelSlug: string
  canonicalPath: string
  canonicalUrl: string
  displayName: string
  distanceMetricLabel: string
  accessSummary: string
  hotel: PublicHotelDto
  matchingPackages: HotelMatchedPackageItem[]
  matchingFlightCards?: ReadonlyArray<PublicFlightGroupCardDto>
  totalMatchingFlightsCount?: number
  nearbyPricedAlternatives?: ReadonlyArray<HotelNearbyPricedAlternative>
  alternateNames?: ReadonlyArray<string>
  siblingHotels: HotelSiblingLink[]
  faqs: FaqJsonLdItem[]
}

function stripCitySuffixSlug(slug: string): string {
  return slug
    .replace(/-(?:in-)?(?:makkah|mecca|madinah|medina)(?:-saudi-arabia)?$/i, "")
    .replace(/-(?:hotel|tower|towers|suites|resort)$/i, "")
    .trim()
}

function doesHotelNameMatch(
  hotelSlug: string,
  candidateName: string | null | undefined
): boolean {
  if (!candidateName) return false
  const candidateSlug = slugifyHotelName(candidateName)
  if (!candidateSlug) return false
  if (candidateSlug === hotelSlug) return true

  const baseHotel = stripCitySuffixSlug(hotelSlug)
  const baseCandidate = stripCitySuffixSlug(candidateSlug)
  if (baseHotel.length >= 6 && baseHotel === baseCandidate) {
    return true
  }
  if (
    baseHotel.length >= 10 &&
    baseCandidate.length >= 10 &&
    (candidateSlug.includes(baseHotel) || hotelSlug.includes(baseCandidate))
  ) {
    return true
  }
  return false
}

function buildMatchedPackageItem(
  pkg: PublicGroupPackageDto,
  city: HotelSpokeCity,
  hotel: PublicHotelDto,
  hotelSlug: string
): HotelMatchedPackageItem | null {
  const directCityHotel = city === "makkah" ? pkg.makkahHotel : pkg.madinahHotel
  const snapshotName =
    city === "makkah"
      ? pkg.makkahHotelNameSnapshot
      : pkg.madinahHotelNameSnapshot

  const matchesBaseHotel =
    directCityHotel?.id === hotel.id ||
    doesHotelNameMatch(hotelSlug, directCityHotel?.name) ||
    doesHotelNameMatch(hotelSlug, snapshotName)

  const matchingOptions = (pkg.multiHotelOptions ?? []).filter((opt) =>
    doesHotelNameMatch(
      hotelSlug,
      city === "makkah" ? opt.makkahHotelName : opt.madinahHotelName
    )
  )

  if (!matchesBaseHotel && matchingOptions.length === 0) {
    return null
  }

  let bestOption: (typeof matchingOptions)[number] | null = null
  let bestOptionLowest: number | null = null
  for (const opt of matchingOptions) {
    const lowest = computeLowestPositivePackagePrice(opt)
    if (
      lowest !== null &&
      (bestOptionLowest === null || lowest < bestOptionLowest)
    ) {
      bestOptionLowest = lowest
      bestOption = opt
    }
  }
  if (!bestOption && matchingOptions.length > 0) {
    bestOption = matchingOptions[0]!
  }

  const quadSource =
    bestOption && bestOption.quadPricePkr > 0
      ? bestOption.quadPricePkr
      : pkg.quadPricePkr > 0
        ? pkg.quadPricePkr
        : null

  const lowestPricePkr =
    bestOptionLowest ?? computeLowestPositivePackagePrice(pkg)

  const openDepartures = pkg.departures.filter(
    (d) =>
      (d.status === "open" || d.status === "filling_fast") &&
      d.seatsRemaining > 0
  )
  const relevantDepartures =
    openDepartures.length > 0 ? openDepartures : pkg.departures

  const nextDepartureDate =
    relevantDepartures
      .map((d) => d.departureDate)
      .sort((a, b) => a.localeCompare(b))[0] ?? null

  const gatewayCodes = Array.from(
    new Set(
      pkg.departures
        .map((d) => d.departureCity?.airportCode?.toUpperCase())
        .filter((code): code is string => Boolean(code))
    )
  ).sort()

  return {
    id: pkg.id,
    slug: pkg.slug,
    title: pkg.title,
    tier: pkg.tier,
    tierLabel: TIER_DISPLAY_LABELS[pkg.tier],
    durationDays: pkg.durationDays,
    makkahNights: pkg.makkahNights,
    madinahNights: pkg.madinahNights,
    packageMode: pkg.packageMode,
    airlineName: pkg.airline
      ? formatAirlineShortName(pkg.airline.name, pkg.airline.iataCode)
      : null,
    quadPricePkr:
      quadSource !== null && quadSource > 0 ? Math.round(quadSource) : null,
    lowestPricePkr:
      lowestPricePkr !== null && lowestPricePkr > 0
        ? Math.round(lowestPricePkr)
        : null,
    matchedOptionLabel:
      !matchesBaseHotel && bestOption ? bestOption.label : null,
    nextDepartureDate,
    gatewayCodes,
  }
}

function buildHotelFaqs(
  city: HotelSpokeCity,
  displayName: string,
  hotel: PublicHotelDto,
  distanceMetricLabel: string,
  matchingPackagesCount: number
): FaqJsonLdItem[] {
  const cityInfo = HARAMAIN_CITIES[city]
  const formattedDistance = formatHotelDistanceFromMosque(
    distanceMetricLabel,
    cityInfo.sacredMosqueName
  )
  const accessPhrase =
    hotel.accessType === "shuttle"
      ? `24/7 dedicated Haram shuttle loop (${formattedDistance})`
      : `direct pedestrian walking corridor (${formattedDistance})`
  const hasNumericOrLocation =
    !/^24\/7\b/i.test(formattedDistance) &&
    (/^\d/.test(formattedDistance) ||
      /^(?:near|steps|adjacent|opposite|across|next)\b/i.test(
        formattedDistance
      ))
  const firstSentence = hasNumericOrLocation
    ? `${displayName} sits ${formattedDistance} with ${accessPhrase}.`
    : hotel.accessType === "shuttle"
      ? `${displayName} connects pilgrims via a ${accessPhrase}.`
      : `${displayName} offers ${accessPhrase}.`

  return [
    {
      question: `How far is ${displayName} from ${cityInfo.sacredMosqueName} in ${cityInfo.cityName}?`,
      answer: `${firstSentence}${hotel.locationNotes ? ` ${hotel.locationNotes}` : ""}`,
    },
    {
      question: `How are standalone ${displayName} room bookings priced in PKR?`,
      answer: `Standalone ${cityInfo.cityName} hotel tariffs adjust hourly by Hijri season and Saudi supplier inventory, so standalone bookings display "${LIVE_RATE_CONFIRMATION_LABEL}" inside our Custom Umrah Builder before payment.`,
    },
    {
      question: `Which Umrah group packages include ${displayName}?`,
      answer:
        matchingPackagesCount > 0
          ? `Al Ramlah Travels currently features ${matchingPackagesCount} active Umrah group package${matchingPackagesCount === 1 ? "" : "s"} offering ${displayName} with fixed retail Quad, Triple, and Double occupancy fares in PKR.`
          : `When fixed seasonal groups rotate, you can pair ${displayName} on custom Umrah dates using our Hotels-Only or Complete Umrah planner pre-selected to this hotel.`,
    },
    {
      question: `Where do Pakistani pilgrims land in Saudi Arabia for ${displayName}?`,
      answer: cityInfo.entryAirportNote,
    },
  ]
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Filters strictly to `hotel.isVerified === true` and deduplicates by canonical city + slug
 * so unverified vendor rows and duplicate names never enter hotel directory listings,
 * `generateStaticParams`, or `sitemap.xml` (`E-055`).
 */
export function deduplicateVerifiedHotels(
  hotels: ReadonlyArray<PublicHotelDto>
): PublicHotelDto[] {
  const seen = new Set<string>()
  const unique: PublicHotelDto[] = []
  for (const hotel of hotels) {
    if (hotel.isVerified !== true) continue
    const slug = slugifyHotelName(hotel.name)
    const key = `${hotel.city}:${slug}`
    if (!slug || seen.has(key)) continue
    seen.add(key)
    unique.push(hotel)
  }
  return unique
}

function buildMatchedItemFromMatrixFlight(
  card: PublicFlightGroupCardDto
): HotelMatchedPackageItem {
  const opt = card.previewOption
  const quadPricePkr =
    opt && opt.quadPricePkr > 0 ? Math.round(opt.quadPricePkr) : null
  const rawLowest =
    card.lowestMatchingPkr ?? opt?.lowestPositivePricePkr ?? null
  const lowestPricePkr =
    rawLowest !== null && rawLowest > 0 ? Math.round(rawLowest) : null

  return {
    id: card.packageId,
    slug: card.slug,
    title: card.title,
    tier: card.tier,
    tierLabel: TIER_DISPLAY_LABELS[card.tier],
    durationDays: card.durationDays,
    makkahNights: opt?.makkahNights ?? card.makkahNights,
    madinahNights: opt?.madinahNights ?? card.madinahNights,
    packageMode: card.packageMode,
    airlineName: card.airlineName
      ? formatAirlineShortName(card.airlineName, card.airlineIataCode)
      : null,
    quadPricePkr,
    lowestPricePkr,
    matchedOptionLabel: opt?.title ?? null,
    nextDepartureDate: card.outboundDate ?? null,
    gatewayCodes:
      card.gatewayCode && card.gatewayCode !== "KSA"
        ? [card.gatewayCode.toUpperCase()]
        : [],
  }
}

function mergeHotelMatchedPackageItem(
  existing: HotelMatchedPackageItem,
  incoming: HotelMatchedPackageItem
): void {
  if (incoming.gatewayCodes.length > 0) {
    existing.gatewayCodes = Array.from(
      new Set([...existing.gatewayCodes, ...incoming.gatewayCodes])
    ).sort()
  }
  if (
    incoming.quadPricePkr !== null &&
    incoming.quadPricePkr > 0 &&
    (existing.quadPricePkr === null ||
      incoming.quadPricePkr < existing.quadPricePkr)
  ) {
    existing.quadPricePkr = incoming.quadPricePkr
  }
  if (
    incoming.lowestPricePkr !== null &&
    incoming.lowestPricePkr > 0 &&
    (existing.lowestPricePkr === null ||
      incoming.lowestPricePkr < existing.lowestPricePkr)
  ) {
    existing.lowestPricePkr = incoming.lowestPricePkr
  }
  if (
    incoming.nextDepartureDate &&
    (!existing.nextDepartureDate ||
      incoming.nextDepartureDate.localeCompare(existing.nextDepartureDate) < 0)
  ) {
    existing.nextDepartureDate = incoming.nextDepartureDate
  }
  if (!existing.matchedOptionLabel && incoming.matchedOptionLabel) {
    existing.matchedOptionLabel = incoming.matchedOptionLabel
  }
  if (!existing.airlineName && incoming.airlineName) {
    existing.airlineName = incoming.airlineName
  }
}

const loadHotelMatrixLookupFromDbCached = createPublicCachedLoader(
  async (
    hotelId: string
  ): Promise<{
    canonicalKey: string | null
    aliases: string[]
  }> => {
    const hotelRows = await db
      .select({ canonicalKey: schema.hotels.canonicalKey })
      .from(schema.hotels)
      .where(eq(schema.hotels.id, hotelId))
      .limit(1)
    const aliasRows = await db
      .select({
        aliasName: schema.hotelAliases.aliasName,
        normalizedAlias: schema.hotelAliases.normalizedAlias,
      })
      .from(schema.hotelAliases)
      .where(eq(schema.hotelAliases.hotelId, hotelId))

    const aliases: string[] = []
    for (const row of aliasRows) {
      if (row.aliasName.trim()) aliases.push(row.aliasName.trim())
      if (row.normalizedAlias.trim()) aliases.push(row.normalizedAlias.trim())
    }
    return {
      canonicalKey: hotelRows[0]?.canonicalKey?.trim() || null,
      aliases,
    }
  },
  ["public-hotel-matrix-lookup-v1"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.hotels],
  }
)

async function resolveHotelMatrixLookupIdentifiers(
  city: HotelSpokeCity,
  hotel: PublicHotelDto,
  displayName: string
): Promise<{
  canonicalKey: string
  aliases: string[]
}> {
  const canonical = canonicalizeHotelName(city, hotel.name)
  let dbCanonicalKey: string | null = null
  const aliases = new Set<string>([
    hotel.name,
    displayName,
    ...(canonical.normalizedAlias ? [canonical.normalizedAlias] : []),
    ...(canonical.primaryCandidateName ? [canonical.primaryCandidateName] : []),
  ])

  if (UUID_RE.test(hotel.id)) {
    try {
      const dbLookup = await loadHotelMatrixLookupFromDbCached(hotel.id)
      if (dbLookup.canonicalKey) dbCanonicalKey = dbLookup.canonicalKey
      for (const alias of dbLookup.aliases) {
        aliases.add(alias)
      }
    } catch {
      // Safe fallback to in-memory canonicalization outside DB runtime
    }
  }

  return {
    canonicalKey: dbCanonicalKey ?? canonical.canonicalKey,
    aliases: Array.from(aliases),
  }
}

function buildCleanHotelAlternateNames(
  displayName: string,
  rawHotelName: string,
  rawAliases: ReadonlyArray<string>
): string[] {
  const normKey = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "")
      .trim()

  const seen = new Set<string>([normKey(displayName), normKey(rawHotelName)])
  const cleanList: string[] = []

  for (const raw of rawAliases) {
    const trimmed = raw.trim()
    if (trimmed.length < 4 || trimmed.length > 56) continue
    if (/[_|/\\]|\d{4,}/.test(trimmed)) continue
    if (!/[a-zA-Z]{3,}/.test(trimmed)) continue

    const formatted = formatCuratedSpokeHotelName(trimmed)
    if (formatted.length < 4 || formatted.length > 52) continue
    const key = normKey(formatted)
    if (!key || seen.has(key)) continue
    seen.add(key)
    cleanList.push(formatted)
    if (cleanList.length >= 4) break
  }

  return cleanList
}

function selectDiversifiedHotelFlightCards(
  flights: ReadonlyArray<PublicFlightGroupCardDto>,
  limit = 36
): PublicFlightGroupCardDto[] {
  if (flights.length === 0) return []

  const sorted = [...flights].sort((a, b) => {
    const aPrice =
      a.lowestMatchingPkr !== null && a.lowestMatchingPkr > 0
        ? a.lowestMatchingPkr
        : Number.MAX_SAFE_INTEGER
    const bPrice =
      b.lowestMatchingPkr !== null && b.lowestMatchingPkr > 0
        ? b.lowestMatchingPkr
        : Number.MAX_SAFE_INTEGER
    if (aPrice !== bPrice) return aPrice - bPrice
    const dateCmp = (a.outboundDate ?? "9999-12-31").localeCompare(
      b.outboundDate ?? "9999-12-31"
    )
    if (dateCmp !== 0) return dateCmp
    return (a.departureId ?? a.packageId).localeCompare(
      b.departureId ?? b.packageId
    )
  })

  if (sorted.length <= limit) {
    return sorted
  }

  const buckets = new Map<string, PublicFlightGroupCardDto[]>()
  for (const flight of sorted) {
    const gatewayKey =
      flight.packageMode === "land_only"
        ? "LAND"
        : (flight.gatewayCode || "KSA").trim().toUpperCase()
    const bucket = buckets.get(gatewayKey)
    if (bucket) {
      bucket.push(flight)
    } else {
      buckets.set(gatewayKey, [flight])
    }
  }

  const picked: PublicFlightGroupCardDto[] = []
  const cursors = new Map<string, number>()
  const gatewayKeys = Array.from(buckets.keys())

  while (picked.length < limit) {
    let addedInRound = false
    for (const key of gatewayKeys) {
      const bucket = buckets.get(key)!
      const idx = cursors.get(key) ?? 0
      if (idx < bucket.length) {
        picked.push(bucket[idx]!)
        cursors.set(key, idx + 1)
        addedInRound = true
        if (picked.length >= limit) break
      }
    }
    if (!addedInRound) break
  }

  picked.sort((a, b) => {
    const aPrice =
      a.lowestMatchingPkr !== null && a.lowestMatchingPkr > 0
        ? a.lowestMatchingPkr
        : Number.MAX_SAFE_INTEGER
    const bPrice =
      b.lowestMatchingPkr !== null && b.lowestMatchingPkr > 0
        ? b.lowestMatchingPkr
        : Number.MAX_SAFE_INTEGER
    if (aPrice !== bPrice) return aPrice - bPrice
    return (a.outboundDate ?? "9999-12-31").localeCompare(
      b.outboundDate ?? "9999-12-31"
    )
  })

  return picked
}

export const getHotelDetailSpokeData = cache(
  async (
    rawCity: string,
    rawHotelSlug: string
  ): Promise<HotelDetailSpokeData | null> => {
    const cleanedCity = (rawCity ?? "").trim().toLowerCase()
    if (!isValidHotelSpokeCity(cleanedCity)) {
      return null
    }

    const normalizedSlug = normalizeRouteSlug(rawHotelSlug, 120)
    if (!normalizedSlug) {
      return null
    }

    const [catalogHotels, allPackages] = await Promise.all([
      getPublicHotelsCatalog(cleanedCity),
      getPublicGroupPackagesSummary(),
    ])

    const verifiedCatalog = deduplicateVerifiedHotels(catalogHotels)
    const effectiveHotels =
      verifiedCatalog.length > 0
        ? verifiedCatalog
        : FALLBACK_PUBLIC_HOTELS_BY_CITY[cleanedCity]

    const matchedHotel = effectiveHotels.find(
      (h) => slugifyHotelName(h.name) === normalizedSlug
    )
    if (!matchedHotel || matchedHotel.isVerified !== true) {
      return null
    }

    const hotelSlug = slugifyHotelName(matchedHotel.name)
    const displayName = formatCuratedSpokeHotelName(matchedHotel.name)
    const cityInfo = HARAMAIN_CITIES[cleanedCity]
    const canonicalPath = `/hotels/${cleanedCity}/${hotelSlug}`
    const canonicalUrl = `${CANONICAL_ORIGIN}${canonicalPath}`

    const distanceMetricLabel =
      matchedHotel.distanceMeters === null
        ? matchedHotel.distanceLabel || "Distance on request"
        : matchedHotel.distanceMeters === 0
          ? "0 m (Direct Courtyard)"
          : `${matchedHotel.distanceMeters.toLocaleString()} m`

    const accessSummary =
      matchedHotel.accessType === "shuttle"
        ? "24/7 Haram Shuttle Service"
        : matchedHotel.distanceMeters !== null &&
            matchedHotel.distanceMeters <= 250
          ? "Zero-Step Haram Courtyard Access"
          : "Direct Walking Corridor"

    let matrixFlights: PublicFlightGroupCardDto[] = []
    let alternateNames: string[] = []
    try {
      const lookupIds = await resolveHotelMatrixLookupIdentifiers(
        cleanedCity,
        matchedHotel,
        displayName
      )
      alternateNames = buildCleanHotelAlternateNames(
        displayName,
        matchedHotel.name,
        lookupIds.aliases
      )
      matrixFlights = await findMatrixFlightsForHotel(
        cleanedCity,
        matchedHotel.id,
        lookupIds.canonicalKey,
        lookupIds.aliases
      )
    } catch {
      matrixFlights = []
    }

    const matchingPackages: HotelMatchedPackageItem[] = []
    const itemByPkgId = new Map<string, HotelMatchedPackageItem>()
    const itemBySlug = new Map<string, HotelMatchedPackageItem>()

    for (const card of matrixFlights) {
      const candidate = buildMatchedItemFromMatrixFlight(card)
      const slugKey = card.slug.toLowerCase()
      const contributorIds = card.contributingPackageIds ?? [card.packageId]
      let existing = itemByPkgId.get(card.packageId) ?? itemBySlug.get(slugKey)
      if (!existing) {
        for (const cid of contributorIds) {
          const hit = itemByPkgId.get(cid)
          if (hit) {
            existing = hit
            break
          }
        }
      }

      if (existing) {
        mergeHotelMatchedPackageItem(existing, candidate)
        itemByPkgId.set(card.packageId, existing)
        itemBySlug.set(slugKey, existing)
        for (const cid of contributorIds) {
          itemByPkgId.set(cid, existing)
        }
      } else {
        matchingPackages.push(candidate)
        itemByPkgId.set(card.packageId, candidate)
        itemBySlug.set(slugKey, candidate)
        for (const cid of contributorIds) {
          itemByPkgId.set(cid, candidate)
        }
      }
    }

    for (const pkg of allPackages) {
      const directItem = buildMatchedPackageItem(
        pkg,
        cleanedCity,
        matchedHotel,
        hotelSlug
      )
      if (!directItem) continue

      const slugKey = directItem.slug.toLowerCase()
      const existing = itemByPkgId.get(directItem.id) ?? itemBySlug.get(slugKey)
      if (existing) {
        mergeHotelMatchedPackageItem(existing, directItem)
      } else {
        matchingPackages.push(directItem)
        itemByPkgId.set(directItem.id, directItem)
        itemBySlug.set(slugKey, directItem)
      }
    }

    matchingPackages.sort(
      (a, b) =>
        (a.lowestPricePkr ?? Number.MAX_SAFE_INTEGER) -
          (b.lowestPricePkr ?? Number.MAX_SAFE_INTEGER) ||
        a.durationDays - b.durationDays ||
        (a.nextDepartureDate ?? "9999-12-31").localeCompare(
          b.nextDepartureDate ?? "9999-12-31"
        )
    )

    const siblingHotels: HotelSiblingLink[] = effectiveHotels
      .filter(
        (h) => h.isVerified === true && slugifyHotelName(h.name) !== hotelSlug
      )
      .slice(0, 8)
      .map((h) => ({
        name: formatCuratedSpokeHotelName(h.name),
        slug: slugifyHotelName(h.name),
        href: buildHotelDetailPath(cleanedCity, h.name),
        starRating: h.starRating,
        distanceLabel: h.distanceLabel,
        accessType: h.accessType,
      }))

    const faqs = buildHotelFaqs(
      cleanedCity,
      displayName,
      matchedHotel,
      distanceMetricLabel,
      matchingPackages.length
    )

    let nearbyPricedAlternatives: HotelNearbyPricedAlternative[] = []
    if (matchingPackages.length === 0) {
      let matrixPricingIndex: MatrixCityHotelPricingIndex | null = null
      if (typeof getCityMatrixHotelPricingIndex === "function") {
        try {
          matrixPricingIndex = await getCityMatrixHotelPricingIndex(cleanedCity)
        } catch {
          matrixPricingIndex = null
        }
      }

      nearbyPricedAlternatives = deriveNearbyPricedAlternatives(
        cleanedCity,
        matchedHotel,
        hotelSlug,
        effectiveHotels,
        allPackages,
        matrixPricingIndex
      )
    }

    const matchingFlightCards = selectDiversifiedHotelFlightCards(
      matrixFlights,
      36
    )
    const totalMatchingFlightsCount =
      matrixFlights.length > 0 ? matrixFlights.length : matchingPackages.length

    return {
      city: cleanedCity,
      cityLabel: cityInfo.cityName,
      arabicCity: cityInfo.arabicName,
      arabicMosque:
        cleanedCity === "makkah" ? "المسجد الحرام" : "المسجد النبوي",
      sacredMosqueName: cityInfo.sacredMosqueName,
      hotelSlug,
      canonicalPath,
      canonicalUrl,
      displayName,
      distanceMetricLabel,
      accessSummary,
      hotel: matchedHotel,
      matchingPackages,
      matchingFlightCards,
      totalMatchingFlightsCount,
      nearbyPricedAlternatives,
      alternateNames,
      siblingHotels,
      faqs,
    }
  }
)

function deriveNearbyPricedAlternatives(
  city: HotelSpokeCity,
  matchedHotel: PublicHotelDto,
  currentHotelSlug: string,
  effectiveHotels: ReadonlyArray<PublicHotelDto>,
  allPackages: ReadonlyArray<PublicGroupPackageDto>,
  matrixPricingIndex: MatrixCityHotelPricingIndex | null
): HotelNearbyPricedAlternative[] {
  const candidates: HotelNearbyPricedAlternative[] = []

  for (const candidate of effectiveHotels) {
    if (candidate.isVerified !== true) continue
    const candidateSlug = slugifyHotelName(candidate.name)
    if (
      !candidateSlug ||
      candidate.id === matchedHotel.id ||
      candidateSlug === currentHotelSlug
    ) {
      continue
    }

    const displayName = formatCuratedSpokeHotelName(candidate.name)
    const canonical = canonicalizeHotelName(city, candidate.name)
    const matchedKeys = new Set<string>()
    let lowestPricePkr: number | null = null

    const mergePrice = (price: number, key: string) => {
      if (!(price > 0)) return
      const rounded = Math.round(price)
      if (lowestPricePkr === null || rounded < lowestPricePkr) {
        lowestPricePkr = rounded
      }
      matchedKeys.add(key)
    }

    if (matrixPricingIndex) {
      const buckets = [
        candidate.id
          ? matrixPricingIndex.byHotelId.get(candidate.id)
          : undefined,
        canonical.canonicalKey
          ? matrixPricingIndex.byCanonicalKey.get(canonical.canonicalKey)
          : undefined,
        matrixPricingIndex.byNameLower.get(candidate.name.trim().toLowerCase()),
        matrixPricingIndex.byNameLower.get(displayName.trim().toLowerCase()),
        canonical.normalizedAlias
          ? matrixPricingIndex.byNormalizedAlias.get(canonical.normalizedAlias)
          : undefined,
      ]
      for (const bucket of buckets) {
        if (!bucket) continue
        if (
          bucket.lowestPricePkr > 0 &&
          (lowestPricePkr === null || bucket.lowestPricePkr < lowestPricePkr)
        ) {
          lowestPricePkr = bucket.lowestPricePkr
        }
        for (const fk of bucket.flightKeys) {
          matchedKeys.add(fk)
        }
      }
    }

    for (const pkg of allPackages) {
      const directItem = buildMatchedPackageItem(
        pkg,
        city,
        candidate,
        candidateSlug
      )
      if (
        !directItem ||
        directItem.lowestPricePkr === null ||
        directItem.lowestPricePkr <= 0
      ) {
        continue
      }
      mergePrice(
        directItem.lowestPricePkr,
        `p:${directItem.slug.toLowerCase()}`
      )
    }

    if (
      lowestPricePkr === null ||
      !(lowestPricePkr > 0) ||
      matchedKeys.size === 0
    ) {
      continue
    }

    const rawDist = candidate.distanceLabel.trim()
    const cleanDistanceLabel =
      rawDist && !/^distance not specified$/i.test(rawDist)
        ? rawDist
        : candidate.distanceMeters === null
          ? "Distance on request"
          : candidate.distanceMeters === 0
            ? "0 m (Direct Courtyard)"
            : `${candidate.distanceMeters.toLocaleString("en-US")} m`

    candidates.push({
      id: candidate.id,
      slug: candidateSlug,
      name: displayName,
      city,
      starRating: candidate.starRating ?? null,
      distanceMeters: candidate.distanceMeters ?? null,
      distanceLabel: cleanDistanceLabel,
      lowestPricePkr,
      activePackageCount: matchedKeys.size,
    })
  }

  const currentDistance = matchedHotel.distanceMeters
  candidates.sort((a, b) => {
    const distA =
      currentDistance !== null
        ? Math.abs((a.distanceMeters ?? 99_999) - currentDistance)
        : (a.distanceMeters ?? 99_999)
    const distB =
      currentDistance !== null
        ? Math.abs((b.distanceMeters ?? 99_999) - currentDistance)
        : (b.distanceMeters ?? 99_999)
    if (distA !== distB) return distA - distB
    return a.lowestPricePkr - b.lowestPricePkr
  })

  return candidates.slice(0, 4)
}

interface VerifiedHotelAliasMatcher {
  hotel: PublicHotelDto
  aliasSlug: string
  rawAliasSlug: string
  normAliasSlug: string
  rawNormalizedAlias: string
  aliasCanonicalKey: string
}

const COMPOUND_ARTICLE_STOPWORDS = new Set([
  "al",
  "el",
  "ul",
  "by",
  "the",
  "in",
  "and",
  "of",
  "at",
  "on",
  "for",
  "an",
])

const COMPOUND_MODIFIER_HEADS = new Set([
  "maqam",
  "courtyard",
  "wing",
  "phase",
  "block",
  "north",
  "south",
  "east",
  "west",
])

function isValidCompoundTailSlug(
  city: HotelSpokeCity,
  tailSlug: string
): boolean {
  const cleanTail = tailSlug.trim().toLowerCase()
  if (!cleanTail) return false
  if (canonicalizeHotelName(city, cleanTail.replace(/-/g, " ")).isPlaceholder) {
    return true
  }
  const tokens = cleanTail.split("-").filter(Boolean)
  if (tokens.length < 2 || cleanTail.length < 6) {
    return false
  }
  if (/^\d+$/.test(tokens[0]!)) {
    return false
  }
  if (/^(?:phase|wing|tower|block|building)-\d+$/i.test(cleanTail)) {
    return false
  }
  return tokens.some((tok) => !/^\d+$/.test(tok))
}

const EXPLICIT_CITY_TOKEN_RE: Record<HotelSpokeCity, RegExp> = {
  makkah: /(?:^|[\s-])(?:makkah|mecca|makka)(?:$|[\s-])/i,
  madinah: /(?:^|[\s-])(?:madinah|medina|madina|medinah)(?:$|[\s-])/i,
}

function foldRedirectCanonicalKey(key: string): string {
  return key
    .replace(/\b(?:taibah|taiba|taybah|tayba|tabah|taba)\b/g, "tabah")
    .replace(/\b(?:zahabi|zahbi|zehbi|dhahabi)\b/g, "zahbi")
    .replace(/\b(?:fiddi|fidi|fidhi)\b/g, "fiddi")
    .replace(/\b(?:alkiram|alkeram)\b/g, "alkeram")
}

/**
 * Resolves a legacy, alias, compound, or shuttle/noise-suffixed hotel spoke URL to its
 * canonical verified `/hotels/{city}/{canonicalSlug}` path for a clean `308 Permanent Redirect`.
 * Falls back cross-city only for deactivated misplaced duplicate rows (or explicit cross-city
 * alias links) without explicit source-city qualifiers, keeping `hotel_aliases.city === hotels.city`.
 * Rejects placeholder slugs (e.g., `that-hotel`, `any-hotel-in-markazia`) with `null` so
 * they stay `404 Not Found`.
 */
export const resolveHotelSpokeRedirectPath = cache(
  async (rawCity: string, rawHotelSlug: string): Promise<string | null> => {
    const cleanedCity = (rawCity ?? "").trim().toLowerCase()
    if (!isValidHotelSpokeCity(cleanedCity)) {
      return null
    }

    const normalizedSlug = normalizeRouteSlug(rawHotelSlug, 120)
    if (!normalizedSlug) {
      return null
    }

    const rawSpaceSlug = normalizedSlug.replace(/-/g, " ")
    const parsedSlug = canonicalizeHotelName(cleanedCity, rawSpaceSlug)
    if (parsedSlug.isPlaceholder) {
      return null
    }

    const catalogHotels = await getPublicHotelsCatalog(cleanedCity)
    const verifiedCatalog = deduplicateVerifiedHotels(catalogHotels)
    const effectiveHotels =
      verifiedCatalog.length > 0
        ? verifiedCatalog
        : FALLBACK_PUBLIC_HOTELS_BY_CITY[cleanedCity]

    const selfPath = `/hotels/${cleanedCity}/${normalizedSlug}`
    if (
      effectiveHotels.some((h) => slugifyHotelName(h.name) === normalizedSlug)
    ) {
      return null
    }

    const verifiedHotels = effectiveHotels.filter((h) => h.isVerified === true)
    const legacyRawSlugMatch = verifiedHotels.find(
      (h) => normalizeRouteSlug(h.name, 120) === normalizedSlug
    )
    if (legacyRawSlugMatch) {
      const targetPath = buildHotelDetailPath(
        cleanedCity,
        legacyRawSlugMatch.name
      )
      return targetPath !== selfPath ? targetPath : null
    }

    const verifiedById = new Map<string, PublicHotelDto>(
      verifiedHotels.map((h) => [h.id, h])
    )
    const hotelByCanonicalKey = new Map<string, PublicHotelDto>()
    const hotelByFoldedCanonicalKey = new Map<string, PublicHotelDto>()
    for (const hotel of verifiedHotels) {
      const key = canonicalizeHotelName(cleanedCity, hotel.name).canonicalKey
      if (key && !hotelByCanonicalKey.has(key)) {
        hotelByCanonicalKey.set(key, hotel)
      }
      if (key) {
        const folded = foldRedirectCanonicalKey(key)
        if (folded && !hotelByFoldedCanonicalKey.has(folded)) {
          hotelByFoldedCanonicalKey.set(folded, hotel)
        }
      }
    }

    const parsedAliasSlug =
      parsedSlug.normalizedAlias.length >= 4
        ? normalizeRouteSlug(parsedSlug.normalizedAlias, 120)
        : ""

    const verifiedAliases: VerifiedHotelAliasMatcher[] = []
    const aliasByCanonicalKey = new Map<string, PublicHotelDto>()
    const unmatchedAliasRows: Array<{
      hotelId: string
      aliasName: string
      normalizedAlias: string
    }> = []

    const doesAliasRowMatchRequest = (
      aliasName: string,
      normalizedAlias: string
    ): {
      matches: boolean
      aliasSlug: string
      rawAliasSlug: string
      normAliasSlug: string
      rawNormalizedAlias: string
      aliasCanonicalKey: string
    } => {
      const aliasSlug = slugifyHotelName(aliasName)
      const rawAliasSlug = normalizeRouteSlug(aliasName, 120)
      const normAliasSlug = normalizeRouteSlug(normalizedAlias, 120)
      const rawNormalizedAlias = normalizedAlias.trim().toLowerCase()
      const aliasCanonicalKey = canonicalizeHotelName(
        cleanedCity,
        aliasName
      ).canonicalKey

      const matchesDirect =
        aliasSlug === normalizedSlug ||
        rawAliasSlug === normalizedSlug ||
        normAliasSlug === normalizedSlug ||
        (rawNormalizedAlias.length >= 4 && rawNormalizedAlias === rawSpaceSlug)
      const matchesParsedAlias =
        (parsedAliasSlug.length >= 4 &&
          (normAliasSlug === parsedAliasSlug ||
            aliasSlug === parsedAliasSlug ||
            rawAliasSlug === parsedAliasSlug ||
            rawNormalizedAlias === parsedSlug.normalizedAlias)) ||
        (Boolean(parsedSlug.canonicalKey) &&
          (rawNormalizedAlias === parsedSlug.canonicalKey ||
            (Boolean(aliasCanonicalKey) &&
              aliasCanonicalKey === parsedSlug.canonicalKey)))

      return {
        matches: matchesDirect || matchesParsedAlias,
        aliasSlug,
        rawAliasSlug,
        normAliasSlug,
        rawNormalizedAlias,
        aliasCanonicalKey,
      }
    }

    // Tier 1: Explicit hotel_aliases lookup (preserves equity for merged names, road/shuttle suffixes, transliterations)
    try {
      const aliasRows = await db
        .select({
          hotelId: schema.hotelAliases.hotelId,
          aliasName: schema.hotelAliases.aliasName,
          normalizedAlias: schema.hotelAliases.normalizedAlias,
        })
        .from(schema.hotelAliases)
        .where(eq(schema.hotelAliases.city, cleanedCity))

      for (const row of aliasRows) {
        const targetHotel = verifiedById.get(row.hotelId)
        if (!targetHotel) {
          unmatchedAliasRows.push(row)
          continue
        }

        const evaluated = doesAliasRowMatchRequest(
          row.aliasName,
          row.normalizedAlias
        )

        verifiedAliases.push({
          hotel: targetHotel,
          aliasSlug: evaluated.aliasSlug,
          rawAliasSlug: evaluated.rawAliasSlug,
          normAliasSlug: evaluated.normAliasSlug,
          rawNormalizedAlias: evaluated.rawNormalizedAlias,
          aliasCanonicalKey: evaluated.aliasCanonicalKey,
        })
        if (
          evaluated.aliasCanonicalKey &&
          !aliasByCanonicalKey.has(evaluated.aliasCanonicalKey)
        ) {
          aliasByCanonicalKey.set(evaluated.aliasCanonicalKey, targetHotel)
        }
        if (
          evaluated.rawNormalizedAlias &&
          !evaluated.rawNormalizedAlias.includes(" ") &&
          !aliasByCanonicalKey.has(evaluated.rawNormalizedAlias)
        ) {
          aliasByCanonicalKey.set(evaluated.rawNormalizedAlias, targetHotel)
        }

        if (evaluated.matches) {
          const targetPath = buildHotelDetailPath(cleanedCity, targetHotel.name)
          return targetPath !== selfPath ? targetPath : null
        }
      }
    } catch {
      // Safe fallback to in-memory canonical key matching outside DB runtime
    }

    // Tier 2: Canonical key match across verified hotels in the same city
    if (parsedSlug.canonicalKey) {
      const matchedHotel =
        hotelByCanonicalKey.get(parsedSlug.canonicalKey) ??
        (parsedSlug.tokens.length >= 2
          ? hotelByFoldedCanonicalKey.get(
              foldRedirectCanonicalKey(parsedSlug.canonicalKey)
            )
          : undefined)
      if (matchedHotel) {
        const targetPath = buildHotelDetailPath(cleanedCity, matchedHotel.name)
        return targetPath !== selfPath ? targetPath : null
      }
    }

    // Tier 3: Multi-hotel compound slug resolution against verified hotels & aliases
    const resolveSingleSegmentToPath = (segmentSlug: string): string | null => {
      const cleanSeg = normalizeRouteSlug(segmentSlug, 120)
      if (cleanSeg.length < 4) return null

      const segSpace = cleanSeg.replace(/-/g, " ")
      const segCanonical = canonicalizeHotelName(cleanedCity, segSpace)
      if (segCanonical.isPlaceholder) return null

      const segAliasSlug =
        segCanonical.normalizedAlias.length >= 4
          ? normalizeRouteSlug(segCanonical.normalizedAlias, 120)
          : ""

      for (const alias of verifiedAliases) {
        if (
          alias.aliasSlug === cleanSeg ||
          alias.rawAliasSlug === cleanSeg ||
          alias.normAliasSlug === cleanSeg ||
          alias.rawNormalizedAlias === segSpace ||
          (segAliasSlug.length >= 4 &&
            (alias.normAliasSlug === segAliasSlug ||
              alias.aliasSlug === segAliasSlug ||
              alias.rawAliasSlug === segAliasSlug ||
              alias.rawNormalizedAlias === segCanonical.normalizedAlias)) ||
          (segCanonical.canonicalKey &&
            (alias.rawNormalizedAlias === segCanonical.canonicalKey ||
              alias.aliasCanonicalKey === segCanonical.canonicalKey))
        ) {
          const targetPath = buildHotelDetailPath(cleanedCity, alias.hotel.name)
          if (targetPath !== selfPath) return targetPath
        }
      }

      for (const hotel of verifiedHotels) {
        const hSlug = slugifyHotelName(hotel.name)
        if (hSlug === cleanSeg || (segAliasSlug && hSlug === segAliasSlug)) {
          const targetPath = buildHotelDetailPath(cleanedCity, hotel.name)
          if (targetPath !== selfPath) return targetPath
        }
      }

      if (segCanonical.canonicalKey) {
        const matched =
          hotelByCanonicalKey.get(segCanonical.canonicalKey) ??
          (segCanonical.tokens.length >= 2
            ? hotelByFoldedCanonicalKey.get(
                foldRedirectCanonicalKey(segCanonical.canonicalKey)
              )
            : undefined)
        if (matched) {
          const targetPath = buildHotelDetailPath(cleanedCity, matched.name)
          if (targetPath !== selfPath) return targetPath
        }
      }

      return null
    }

    const candidateSources = Array.from(
      new Set([parsedAliasSlug, normalizedSlug].filter((s) => s.length >= 4))
    )

    // 3a: Explicit compound separators (`-or-`, `-x-`, `-and-`)
    for (const sourceSlug of candidateSources) {
      const parts = sourceSlug.split(/-(?:or|x|and)-/).filter(Boolean)
      if (parts.length < 2) continue
      for (const part of parts) {
        const hit = resolveSingleSegmentToPath(part)
        if (hit) return hit
      }
    }

    // 3b: Slash-flattened compound slugs (hyphen-boundary prefix / suffix against verified hotels & aliases)
    const slugMatchers: Array<{ slug: string; hotel: PublicHotelDto }> = []
    const seenMatchers = new Set<string>()
    const addMatcher = (slug: string, hotel: PublicHotelDto) => {
      if (slug.length < 6) return
      if (
        canonicalizeHotelName(cleanedCity, slug.replace(/-/g, " "))
          .isPlaceholder
      ) {
        return
      }
      const dedupKey = `${hotel.id}:${slug}`
      if (seenMatchers.has(dedupKey)) return
      seenMatchers.add(dedupKey)
      slugMatchers.push({ slug, hotel })
    }

    for (const hotel of verifiedHotels) {
      addMatcher(slugifyHotelName(hotel.name), hotel)
    }
    for (const alias of verifiedAliases) {
      addMatcher(alias.aliasSlug, alias.hotel)
      addMatcher(alias.rawAliasSlug, alias.hotel)
      addMatcher(alias.normAliasSlug, alias.hotel)
    }
    slugMatchers.sort((a, b) => b.slug.length - a.slug.length)

    for (const sourceSlug of candidateSources) {
      for (const matcher of slugMatchers) {
        if (!sourceSlug.startsWith(`${matcher.slug}-`)) continue
        const remainder = sourceSlug.slice(matcher.slug.length + 1)
        if (!isValidCompoundTailSlug(cleanedCity, remainder)) continue
        const targetPath = buildHotelDetailPath(cleanedCity, matcher.hotel.name)
        if (targetPath !== selfPath) return targetPath
      }

      for (const matcher of slugMatchers) {
        if (!sourceSlug.endsWith(`-${matcher.slug}`)) continue
        const prefix = sourceSlug.slice(
          0,
          sourceSlug.length - matcher.slug.length - 1
        )
        if (!isValidCompoundTailSlug(cleanedCity, prefix)) continue
        const targetPath = buildHotelDetailPath(cleanedCity, matcher.hotel.name)
        if (targetPath !== selfPath) return targetPath
      }
    }

    // 3c: Token-slice canonicalKey fallback for transliterated slash-flattened compounds
    for (const sourceSlug of candidateSources) {
      const slugTokens = sourceSlug.split("-").filter(Boolean)
      if (slugTokens.length < 4) continue
      for (let splitIdx = slugTokens.length - 2; splitIdx >= 2; splitIdx -= 1) {
        const prefixTokens = slugTokens.slice(0, splitIdx)
        const remainderTokens = slugTokens.slice(splitIdx)
        const lastPrefixTok = prefixTokens[prefixTokens.length - 1]!
        if (COMPOUND_ARTICLE_STOPWORDS.has(lastPrefixTok)) continue
        if (COMPOUND_MODIFIER_HEADS.has(remainderTokens[0]!)) continue
        const remainderSlug = remainderTokens.join("-")
        if (!isValidCompoundTailSlug(cleanedCity, remainderSlug)) continue

        const prefixCanonical = canonicalizeHotelName(
          cleanedCity,
          prefixTokens.join(" ")
        )
        if (prefixCanonical.isPlaceholder || !prefixCanonical.canonicalKey) {
          continue
        }
        if (prefixCanonical.tokens.length < 2 && prefixTokens.length < 3) {
          continue
        }

        const matchedHotel =
          hotelByCanonicalKey.get(prefixCanonical.canonicalKey) ??
          aliasByCanonicalKey.get(prefixCanonical.canonicalKey)
        if (matchedHotel) {
          const targetPath = buildHotelDetailPath(
            cleanedCity,
            matchedHotel.name
          )
          if (targetPath !== selfPath) return targetPath
        }
      }
    }

    // Tier 4: Cross-city 308 fallback for deactivated misplaced duplicate rows (or explicit
    // cross-city alias links). Never falls back to static hotels or redirects arbitrary 404s.
    try {
      const matchedUnmatchedHotelIds = new Set<string>()
      for (const row of unmatchedAliasRows) {
        if (
          doesAliasRowMatchRequest(row.aliasName, row.normalizedAlias).matches
        ) {
          matchedUnmatchedHotelIds.add(row.hotelId)
        }
      }

      const matchedInactiveCanonicalKeys = new Set<string>()
      if (!EXPLICIT_CITY_TOKEN_RE[cleanedCity].test(normalizedSlug)) {
        const inactiveRows = await db
          .select({
            id: schema.hotels.id,
            city: schema.hotels.city,
            name: schema.hotels.name,
            canonicalKey: schema.hotels.canonicalKey,
            isActive: schema.hotels.isActive,
          })
          .from(schema.hotels)
          .where(
            and(
              eq(schema.hotels.city, cleanedCity),
              eq(schema.hotels.isActive, false)
            )
          )

        for (const row of inactiveRows) {
          if (row.isActive || row.city !== cleanedCity) continue
          if (EXPLICIT_CITY_TOKEN_RE[cleanedCity].test(row.name)) continue

          const rowCanonicalKey =
            row.canonicalKey?.trim().toLowerCase() ||
            canonicalizeHotelName(cleanedCity, row.name).canonicalKey
          if (!rowCanonicalKey) continue

          const matchesInactive =
            matchedUnmatchedHotelIds.has(row.id) ||
            slugifyHotelName(row.name) === normalizedSlug ||
            (Boolean(parsedSlug.canonicalKey) &&
              rowCanonicalKey === parsedSlug.canonicalKey)

          if (matchesInactive) {
            matchedInactiveCanonicalKeys.add(rowCanonicalKey)
          }
        }
      }

      if (
        matchedUnmatchedHotelIds.size > 0 ||
        matchedInactiveCanonicalKeys.size > 0
      ) {
        const otherCity: HotelSpokeCity =
          cleanedCity === "makkah" ? "madinah" : "makkah"
        const otherVerifiedHotels = deduplicateVerifiedHotels(
          await getPublicHotelsCatalog(otherCity)
        ).filter((h) => h.isVerified === true)

        for (const hotel of otherVerifiedHotels) {
          if (matchedUnmatchedHotelIds.has(hotel.id)) {
            const targetPath = buildHotelDetailPath(otherCity, hotel.name)
            return targetPath !== selfPath ? targetPath : null
          }
        }

        for (const hotel of otherVerifiedHotels) {
          const otherKey = canonicalizeHotelName(
            otherCity,
            hotel.name
          ).canonicalKey
          if (otherKey && matchedInactiveCanonicalKeys.has(otherKey)) {
            const targetPath = buildHotelDetailPath(otherCity, hotel.name)
            return targetPath !== selfPath ? targetPath : null
          }
        }
      }
    } catch {
      // Fail closed to 404 when DB is unavailable
    }

    return null
  }
)

export function buildHotelDetailSeoMetadata(
  data: HotelDetailSpokeData
): Metadata {
  const name = data.displayName
  const cityLabel = data.cityLabel
  const shortMosque = data.city === "makkah" ? "Haram" : "Masjid Nabawi"
  const ultraShortMosque = data.city === "makkah" ? "Haram" : "Nabawi"
  const meters = data.hotel.distanceMeters
  const isShuttle = data.hotel.accessType === "shuttle"

  const distTagFull =
    meters === 0
      ? `0m ${ultraShortMosque} Courtyard`
      : meters !== null && isShuttle
        ? `${meters}m, 24/7 Shuttle`
        : meters !== null
          ? `${meters}m from ${shortMosque}`
          : isShuttle
            ? `24/7 ${ultraShortMosque} Shuttle`
            : null

  const distTagShort =
    meters === 0
      ? `0m ${ultraShortMosque}`
      : meters !== null && isShuttle
        ? `${meters}m Shuttle`
        : meters !== null
          ? `${meters}m ${ultraShortMosque}`
          : isShuttle
            ? "24/7 Shuttle"
            : null

  const candidates = [
    ...(distTagFull ? [`${name} (${distTagFull}) | Al Ramlah Travels`] : []),
    ...(distTagShort
      ? [`${name} ${cityLabel} (${distTagShort}) | Al Ramlah Travels`]
      : []),
    ...(distTagFull ? [`${name} (${distTagFull}) | Al Ramlah`] : []),
    ...(distTagShort
      ? [
          `${name} ${cityLabel} (${distTagShort}) | Al Ramlah`,
          `${name} (${distTagShort}, Umrah Packages) | Al Ramlah`,
        ]
      : []),
    `${name} Distance & Umrah Packages | Al Ramlah Travels`,
    `${name} ${cityLabel} Distance & Packages | Al Ramlah`,
    `${name} (${cityLabel} Umrah Stay) | Al Ramlah Travels`,
    `${name} (${cityLabel} Umrah Hotel) | Al Ramlah`,
  ]

  let title = candidates.find((c) => c.length >= 50 && c.length <= 60)
  if (!title) {
    const shortest = candidates[candidates.length - 1]!
    if (shortest.length < 50) {
      title = `${name} (${cityLabel} Haramain Umrah Hotel) | Al Ramlah`
      if (title.length < 50) {
        title = `${name} ${cityLabel} Haram Distance Guide | Al Ramlah`
      }
      if (title.length > 60) {
        title = `${clampSeoTitle(`${name} ${cityLabel} Umrah Hotel`, 48)} | Al Ramlah`
      }
    } else {
      let core = clampSeoTitle(`${name} ${cityLabel} Hotel`, 48)
      const fillers = [`${cityLabel} Stay`, "Umrah Guide", "Guide", "Stay"]
      for (const filler of fillers) {
        if (`${core} | Al Ramlah`.length >= 50) break
        const nextCandidate = `${core.replace(/…$/, "")} ${filler}`.trim()
        if (`${nextCandidate} | Al Ramlah`.length <= 60) {
          core = nextCandidate
        }
      }
      if (`${core} | Al Ramlah`.length < 50) {
        core = clampSeoTitle(`${name} Haramain Umrah Hotel Guide`, 48)
      }
      title = `${core} | Al Ramlah`
    }
  }

  const cleanDist =
    data.hotel.distanceMeters === null
      ? data.hotel.distanceLabel || "distance on request"
      : data.hotel.distanceMeters === 0
        ? "0m courtyard"
        : `${data.hotel.distanceMeters}m`
  const accessWord =
    data.hotel.accessType === "shuttle" ? "24/7 shuttle" : "walking"
  const starSummary =
    data.hotel.starRating !== null && data.hotel.starRating > 0
      ? `${data.hotel.starRating}-star stay`
      : "Haramain stay"

  const positivePkgFares = data.matchingPackages
    .map((pkg) => pkg.lowestPricePkr)
    .filter((p): p is number => typeof p === "number" && p > 0)
  const lowestMatchedPkr =
    positivePkgFares.length > 0 ? Math.min(...positivePkgFares) : null
  const offerTail =
    lowestMatchedPkr !== null
      ? `PKR ${lowestMatchedPkr.toLocaleString("en-PK")}+ Umrah packages & map.`
      : "View PKR Umrah packages, map & live room rates."

  const formattedSeoDist = formatHotelDistanceFromMosque(
    cleanDist,
    data.sacredMosqueName
  )
  const rawDesc = `${name} in ${cityLabel}: ${starSummary}, ${formattedSeoDist} (${accessWord}). ${offerTail}`

  return buildPublicMetadata({
    path: data.canonicalPath,
    title,
    description: clampSeoDescription(rawDesc, 150, 160),
  })
}

export async function getAllIndexableHotelSpokeSitemapEntries(): Promise<
  Array<{ url: string; lastModified: Date; priority: number }>
> {
  try {
    const [makkahHotels, madinahHotels] = await Promise.all([
      getPublicHotelsCatalog("makkah"),
      getPublicHotelsCatalog("madinah"),
    ])

    const seenUrls = new Set<string>()
    const entries: Array<{
      url: string
      lastModified: Date
      priority: number
    }> = []

    for (const [city, list] of [
      ["makkah", deduplicateVerifiedHotels(makkahHotels)],
      ["madinah", deduplicateVerifiedHotels(madinahHotels)],
    ] as const) {
      for (const hotel of list) {
        if (hotel.isVerified !== true) continue
        const path = buildHotelDetailPath(city, hotel.name)
        const url = `${CANONICAL_ORIGIN}${path}`
        if (seenUrls.has(url)) continue
        seenUrls.add(url)
        entries.push({
          url,
          lastModified: hotel.updatedAt ?? new Date("2026-11-15T00:00:00.000Z"),
          priority: hotel.isFeatured ? 0.78 : 0.72,
        })
      }
    }

    return entries
  } catch {
    return []
  }
}
