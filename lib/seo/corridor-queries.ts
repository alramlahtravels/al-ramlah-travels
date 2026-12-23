import { cache } from "react"
import { createPublicCachedLoader } from "@/lib/cache/safe-unstable-cache"
import {
  getPublicGroupTickets,
  type PublicGroupTicketCategory,
  type PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import { PUBLIC_CACHE_TAGS } from "@/lib/seo/cache-tags"
import {
  ALL_PAKISTAN_GATEWAY_CITIES,
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
  buildCorridorRouteSlug,
  parseCorridorRouteSlug,
  resolveAirportDirectoryEntry,
  resolveAnyPakistanGatewayCity,
  type PakistanGatewayCityInfo,
  type ParsedCorridorRouteSlug,
} from "@/lib/seo/slugs"
import {
  getPublicUmrahMatrixSnapshot,
  queryPublicUmrahFlightBoard,
  type PublicFlightGroupCardDto,
  type UmrahBoardDateStripItem,
  type UmrahBoardFacetItem,
  type UmrahBoardResultDto,
} from "@/lib/umrah/flight-matrix-engine"

export interface PopularTicketCorridorDto {
  routeSlug: string
  originCode: string
  originCityName: string
  destCode: string
  destCityName: string
  lowestAdultPkr: number
  flightBlocksCount: number
  totalOpenSeats: number
  isDirectAvailable: boolean
  airlines: string[]
  categories: PublicGroupTicketCategory[]
}

export interface TicketCorridorDateBreakdown {
  date: string
  lowestAdultPkr: number
  flightsCount: number
  seatsCount: number
  isCheapest: boolean
}

export interface TicketCorridorAirlineBreakdown {
  airlineName: string
  airlineIata: string | null
  flightsCount: number
  baggageSummary: string | null
  lowestAdultPkr: number
}

export interface TicketCorridorPageData {
  corridor: ParsedCorridorRouteSlug
  stats: {
    lowestAdultPkr: number | null
    flightBlocksCount: number
    totalOpenSeats: number
    airlinesCount: number
    earliestDate: string | null
  }
  tickets: PublicGroupTicketDto[]
  priceByDate: TicketCorridorDateBreakdown[]
  priceByAirline: TicketCorridorAirlineBreakdown[]
  relatedFromOrigin: PopularTicketCorridorDto[]
  relatedToDestination: PopularTicketCorridorDto[]
}

export interface UmrahGatewayCorridorDateBreakdown {
  date: string
  returnDate: string | null
  lowestPackagePkr: number
  flightsCount: number
  seatsCount: number
  isCheapest: boolean
}

export interface UmrahGatewayCorridorAirlineBreakdown {
  airlineName: string
  airlineIata: string | null
  flightsCount: number
  lowestPackagePkr: number
  durations: number[]
}

export interface UmrahGatewayCorridorPageData {
  gateway: PakistanGatewayCityInfo
  stats: {
    lowestPackagePkr: number | null
    upcomingFlightsCount: number
    totalCombinationsCount: number
    closestHaramMeters: number | null
  }
  priceByDate: UmrahGatewayCorridorDateBreakdown[]
  priceByAirline: UmrahGatewayCorridorAirlineBreakdown[]
  boardInitialData: UmrahBoardResultDto
  otherGateways: PakistanGatewayCityInfo[]
}

interface TicketSegmentSummary {
  readonly destinationCode?: string | null
  readonly arrivalAirportCode?: string | null
  readonly arrivalCode?: string | null
  readonly to?: string | null
}

function resolveFinalTicketDestinationCode(ticket: PublicGroupTicketDto): string {
  const rawDest = ticket.destinationCode.trim().toUpperCase()
  const rawSegments: ReadonlyArray<TicketSegmentSummary> | undefined =
    ticket.segments?.outbound
  if (Array.isArray(rawSegments) && rawSegments.length > 1) {
    const lastSeg = rawSegments[rawSegments.length - 1]
    const lastArrival = (
      lastSeg?.destinationCode?.trim() ||
      lastSeg?.arrivalAirportCode?.trim() ||
      lastSeg?.arrivalCode?.trim() ||
      lastSeg?.to?.trim() ||
      ""
    ).toUpperCase()
    if (/^[A-Z]{3}$/.test(lastArrival)) {
      return lastArrival
    }
  }
  return rawDest
}

function resolveTicketIsDirect(ticket: PublicGroupTicketDto): boolean {
  const extended = ticket as PublicGroupTicketDto & {
    isDirect?: boolean
    stopsCount?: number
    segments?: { outbound?: ReadonlyArray<unknown> } | null
  }
  if (typeof extended.isDirect === "boolean") {
    return extended.isDirect
  }
  if (
    typeof extended.stopsCount === "number" &&
    Number.isFinite(extended.stopsCount)
  ) {
    return extended.stopsCount <= 0
  }
  if (
    Array.isArray(extended.segments?.outbound) &&
    extended.segments.outbound.length > 1
  ) {
    return false
  }
  return true
}

export function buildPopularCorridorsFromTickets(
  tickets: readonly PublicGroupTicketDto[]
): PopularTicketCorridorDto[] {
  const grouped = new Map<
    string,
    {
      routeSlug: string
      originCode: string
      originCityName: string
      originResolved: boolean
      destCode: string
      destCityName: string
      destResolved: boolean
      lowestAdultPkr: number
      flightBlocksCount: number
      totalOpenSeats: number
      isDirectAvailable: boolean
      airlines: Set<string>
      categories: Set<PublicGroupTicketCategory>
    }
  >()

  for (const ticket of tickets) {
    const rawOriginCode = ticket.originCode.trim().toUpperCase()
    const rawDestCode = resolveFinalTicketDestinationCode(ticket)
    if (!rawOriginCode || !rawDestCode) continue

    const routeSlug = buildCorridorRouteSlug(rawOriginCode, rawDestCode).trim()
    if (!routeSlug) continue

    const originEntry = resolveAirportDirectoryEntry(rawOriginCode)
    const destEntry = resolveAirportDirectoryEntry(rawDestCode)
    const canonicalOriginCode = originEntry?.code ?? rawOriginCode
    const canonicalDestCode = destEntry?.code ?? rawDestCode
    const originCityName =
      originEntry?.cityName ?? ticket.departureCity?.cityName ?? rawOriginCode
    const destCityName = destEntry?.cityName ?? rawDestCode

    const airlineLabel = ticket.airline?.name ?? ticket.airlineNameSnapshot
    const openSeats =
      ticket.status === "sold_out" || ticket.status === "closed"
        ? 0
        : Math.max(0, ticket.seatsRemaining)
    const isDirect = resolveTicketIsDirect(ticket)

    const existing = grouped.get(routeSlug)
    if (existing) {
      existing.flightBlocksCount += 1
      existing.totalOpenSeats += openSeats
      if (!existing.originResolved && originEntry) {
        existing.originCode = canonicalOriginCode
        existing.originCityName = originCityName
        existing.originResolved = true
      }
      if (!existing.destResolved && destEntry) {
        existing.destCode = canonicalDestCode
        existing.destCityName = destCityName
        existing.destResolved = true
      }
      if (
        ticket.adultPricePkr > 0 &&
        ticket.adultPricePkr < existing.lowestAdultPkr
      ) {
        existing.lowestAdultPkr = ticket.adultPricePkr
      }
      if (isDirect) existing.isDirectAvailable = true
      if (airlineLabel) existing.airlines.add(airlineLabel)
      existing.categories.add(ticket.category)
    } else {
      grouped.set(routeSlug, {
        routeSlug,
        originCode: canonicalOriginCode,
        originCityName,
        originResolved: Boolean(originEntry),
        destCode: canonicalDestCode,
        destCityName,
        destResolved: Boolean(destEntry),
        lowestAdultPkr:
          ticket.adultPricePkr > 0
            ? ticket.adultPricePkr
            : Number.MAX_SAFE_INTEGER,
        flightBlocksCount: 1,
        totalOpenSeats: openSeats,
        isDirectAvailable: isDirect,
        airlines: new Set(airlineLabel ? [airlineLabel] : []),
        categories: new Set([ticket.category]),
      })
    }
  }

  return Array.from(grouped.values())
    .filter((g) => g.lowestAdultPkr < Number.MAX_SAFE_INTEGER)
    .map((g) => ({
      routeSlug: g.routeSlug,
      originCode: g.originCode,
      originCityName: g.originCityName,
      destCode: g.destCode,
      destCityName: g.destCityName,
      lowestAdultPkr: g.lowestAdultPkr,
      flightBlocksCount: g.flightBlocksCount,
      totalOpenSeats: g.totalOpenSeats,
      isDirectAvailable: g.isDirectAvailable,
      airlines: Array.from(g.airlines).sort(),
      categories: Array.from(g.categories),
    }))
    .sort(
      (a, b) =>
        b.flightBlocksCount - a.flightBlocksCount ||
        b.totalOpenSeats - a.totalOpenSeats ||
        a.lowestAdultPkr - b.lowestAdultPkr
    )
}

const loadAllPopularTicketCorridorsCached = createPublicCachedLoader(
  async (): Promise<PopularTicketCorridorDto[]> => {
    const tickets = await getPublicGroupTickets()
    return buildPopularCorridorsFromTickets(tickets)
  },
  ["public-popular-ticket-corridors-v1"],
  {
    revalidate: 1800,
    tags: [PUBLIC_CACHE_TAGS.tickets],
  }
)

export const getPopularPublicTicketCorridors = cache(
  async (limit = 24): Promise<PopularTicketCorridorDto[]> => {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)))
    try {
      const corridors = await loadAllPopularTicketCorridorsCached()
      // satisfies AC-4
      return corridors
        .filter((corridor) => parseCorridorRouteSlug(corridor.routeSlug) !== null)
        .slice(0, safeLimit)
    } catch {
      return []
    }
  }
)

export const getTicketCorridorPageData = cache(
  async (routeSlug: string): Promise<TicketCorridorPageData | null> => {
    const parsed = parseCorridorRouteSlug(routeSlug)
    if (!parsed) {
      return null
    }

    const allTickets = await getPublicGroupTickets()
    const allCorridors = buildPopularCorridorsFromTickets(allTickets)

    const matchingTickets = allTickets
      .filter((t) => {
        const ticketOrigin = t.originCode.trim().toUpperCase()
        const ticketDest = resolveFinalTicketDestinationCode(t)
        return (
          (ticketOrigin === parsed.originCode &&
            ticketDest === parsed.destCode) ||
          buildCorridorRouteSlug(ticketOrigin, ticketDest) === parsed.routeSlug
        )
      })
      .sort(
        (a, b) =>
          a.outboundDate.localeCompare(b.outboundDate) ||
          a.adultPricePkr - b.adultPricePkr
      )

    let lowestAdultPkr: number | null = null
    let totalOpenSeats = 0
    const dateMap = new Map<
      string,
      { lowestAdultPkr: number; flightsCount: number; seatsCount: number }
    >()
    const airlineMap = new Map<
      string,
      {
        airlineName: string
        airlineIata: string | null
        flightsCount: number
        baggageSummary: string | null
        lowestAdultPkr: number
      }
    >()

    for (const t of matchingTickets) {
      const openSeats =
        t.status === "sold_out" || t.status === "closed"
          ? 0
          : Math.max(0, t.seatsRemaining)
      totalOpenSeats += openSeats

      if (
        t.adultPricePkr > 0 &&
        (lowestAdultPkr === null || t.adultPricePkr < lowestAdultPkr)
      ) {
        lowestAdultPkr = t.adultPricePkr
      }

      const existingDate = dateMap.get(t.outboundDate)
      if (existingDate) {
        existingDate.flightsCount += 1
        existingDate.seatsCount += openSeats
        if (
          t.adultPricePkr > 0 &&
          t.adultPricePkr < existingDate.lowestAdultPkr
        ) {
          existingDate.lowestAdultPkr = t.adultPricePkr
        }
      } else {
        dateMap.set(t.outboundDate, {
          lowestAdultPkr: t.adultPricePkr,
          flightsCount: 1,
          seatsCount: openSeats,
        })
      }

      const airlineName = t.airline?.name ?? t.airlineNameSnapshot
      const airlineIata = t.airline?.iataCode ?? null
      const airlineKey = (airlineIata ?? airlineName).trim().toUpperCase()
      const existingAirline = airlineMap.get(airlineKey)
      if (existingAirline) {
        existingAirline.flightsCount += 1
        if (!existingAirline.baggageSummary && t.baggageAllowance) {
          existingAirline.baggageSummary = t.baggageAllowance
        }
        if (
          t.adultPricePkr > 0 &&
          t.adultPricePkr < existingAirline.lowestAdultPkr
        ) {
          existingAirline.lowestAdultPkr = t.adultPricePkr
        }
      } else {
        airlineMap.set(airlineKey, {
          airlineName,
          airlineIata,
          flightsCount: 1,
          baggageSummary: t.baggageAllowance ?? null,
          lowestAdultPkr: t.adultPricePkr,
        })
      }
    }

    const priceByDate: TicketCorridorDateBreakdown[] = Array.from(
      dateMap.entries()
    )
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, info]) => ({
        date,
        lowestAdultPkr: info.lowestAdultPkr,
        flightsCount: info.flightsCount,
        seatsCount: info.seatsCount,
        isCheapest:
          lowestAdultPkr !== null && info.lowestAdultPkr === lowestAdultPkr,
      }))

    const priceByAirline: TicketCorridorAirlineBreakdown[] = Array.from(
      airlineMap.values()
    ).sort((a, b) => a.lowestAdultPkr - b.lowestAdultPkr)

    // satisfies AC-4
    const relatedFromOrigin = allCorridors
      .filter(
        (c) =>
          c.originCode === parsed.originCode &&
          c.routeSlug !== parsed.routeSlug &&
          parseCorridorRouteSlug(c.routeSlug) !== null
      )
      .slice(0, 8)

    const relatedToDestination = allCorridors
      .filter(
        (c) =>
          c.destCode === parsed.destCode &&
          c.routeSlug !== parsed.routeSlug &&
          parseCorridorRouteSlug(c.routeSlug) !== null
      )
      .slice(0, 8)

    return {
      corridor: parsed,
      stats: {
        lowestAdultPkr,
        flightBlocksCount: matchingTickets.length,
        totalOpenSeats,
        airlinesCount: priceByAirline.length,
        earliestDate: matchingTickets[0]?.outboundDate ?? null,
      },
      tickets: matchingTickets,
      priceByDate,
      priceByAirline,
      relatedFromOrigin,
      relatedToDestination,
    }
  }
)

function buildFallbackCorridorFacets(
  gateway: PakistanGatewayCityInfo,
  cityFlights: ReadonlyArray<PublicFlightGroupCardDto>
): UmrahBoardResultDto["facets"] {
  const airlines = new Map<string, { label: string; count: number }>()
  const arrivals = new Map<string, { label: string; count: number }>()
  const durations = new Map<number, number>()

  for (const b of cityFlights) {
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
    departureCities: [
      {
        value: gateway.airportCode,
        label: `${gateway.cityName} (${gateway.airportCode})`,
        count: cityFlights.length,
      },
    ],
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

export const getUmrahGatewayCorridorPageData = cache(
  async (
    citySlugOrFromSegment: string
  ): Promise<UmrahGatewayCorridorPageData | null> => {
    const gateway = resolveAnyPakistanGatewayCity(citySlugOrFromSegment)
    if (!gateway) {
      return null
    }

    const snapshot = await getPublicUmrahMatrixSnapshot()
    const cityFlights = snapshot.flights
      .filter((flight) => flight.gatewayCode === gateway.airportCode)
      .sort(
        (a, b) =>
          (a.outboundDate ?? "9999-12-31").localeCompare(
            b.outboundDate ?? "9999-12-31"
          ) ||
          (a.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER) -
            (b.lowestMatchingPkr ?? Number.MAX_SAFE_INTEGER)
      )

    let lowestPackagePkr: number | null = null
    let closestHaramMeters: number | null = null
    let totalMatchingCombinations = 0
    const dateMap = new Map<
      string,
      {
        returnDate: string | null
        lowestPackagePkr: number
        flightsCount: number
        seatsCount: number
      }
    >()
    const dateStripMap = new Map<string, UmrahBoardDateStripItem>()
    const airlineMap = new Map<
      string,
      {
        airlineName: string
        airlineIata: string | null
        flightsCount: number
        lowestPackagePkr: number
        durations: Set<number>
      }
    >()

    for (const flight of cityFlights) {
      totalMatchingCombinations += flight.matchingOptionsCount

      const price = flight.lowestMatchingPkr
      if (price !== null && price > 0) {
        if (lowestPackagePkr === null || price < lowestPackagePkr) {
          lowestPackagePkr = price
        }
      }

      if (flight.closestMakkahMeters !== null) {
        if (
          closestHaramMeters === null ||
          flight.closestMakkahMeters < closestHaramMeters
        ) {
          closestHaramMeters = flight.closestMakkahMeters
        }
      }

      const openSeats =
        flight.departureStatus === "sold_out"
          ? 0
          : Math.max(0, flight.seatsRemaining)

      if (flight.outboundDate) {
        const stripKey = flight.returnDate
          ? `${flight.outboundDate}::${flight.returnDate}`
          : flight.outboundDate
        const existingStrip = dateStripMap.get(stripKey)
        if (existingStrip) {
          existingStrip.flightCount += 1
          if (
            price !== null &&
            (existingStrip.lowestPkr === null ||
              price < existingStrip.lowestPkr)
          ) {
            existingStrip.lowestPkr = price
          }
        } else {
          dateStripMap.set(stripKey, {
            key: stripKey,
            label: flight.outboundDate,
            departureDate: flight.outboundDate,
            returnDate: flight.returnDate,
            flightCount: 1,
            lowestPkr: price,
          })
        }
      }

      if (flight.outboundDate && price !== null && price > 0) {
        const existingDate = dateMap.get(flight.outboundDate)
        if (existingDate) {
          existingDate.flightsCount += 1
          existingDate.seatsCount += openSeats
          if (price < existingDate.lowestPackagePkr) {
            existingDate.lowestPackagePkr = price
          }
        } else {
          dateMap.set(flight.outboundDate, {
            returnDate: flight.returnDate,
            lowestPackagePkr: price,
            flightsCount: 1,
            seatsCount: openSeats,
          })
        }
      }

      if (flight.airlineName && price !== null && price > 0) {
        const aKey = (flight.airlineIataCode ?? flight.airlineName)
          .trim()
          .toUpperCase()
        const existingAirline = airlineMap.get(aKey)
        if (existingAirline) {
          existingAirline.flightsCount += 1
          existingAirline.durations.add(flight.durationDays)
          if (price < existingAirline.lowestPackagePkr) {
            existingAirline.lowestPackagePkr = price
          }
        } else {
          airlineMap.set(aKey, {
            airlineName: flight.airlineName,
            airlineIata: flight.airlineIataCode,
            flightsCount: 1,
            lowestPackagePkr: price,
            durations: new Set([flight.durationDays]),
          })
        }
      }
    }

    const priceByDate: UmrahGatewayCorridorDateBreakdown[] = Array.from(
      dateMap.entries()
    )
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, info]) => ({
        date,
        returnDate: info.returnDate,
        lowestPackagePkr: info.lowestPackagePkr,
        flightsCount: info.flightsCount,
        seatsCount: info.seatsCount,
        isCheapest:
          lowestPackagePkr !== null &&
          info.lowestPackagePkr === lowestPackagePkr,
      }))

    const priceByAirline: UmrahGatewayCorridorAirlineBreakdown[] = Array.from(
      airlineMap.values()
    )
      .map((a) => ({
        airlineName: a.airlineName,
        airlineIata: a.airlineIata,
        flightsCount: a.flightsCount,
        lowestPackagePkr: a.lowestPackagePkr,
        durations: Array.from(a.durations).sort((x, y) => x - y),
      }))
      .sort((a, b) => a.lowestPackagePkr - b.lowestPackagePkr)

    let facets: UmrahBoardResultDto["facets"]
    try {
      const facetBoard = await queryPublicUmrahFlightBoard({
        departureCities: [gateway.airportCode],
        page: 1,
        pageSize: 1,
      })
      facets = facetBoard.facets
    } catch {
      facets = buildFallbackCorridorFacets(gateway, cityFlights)
    }

    const initialFlights = cityFlights.slice(0, 20)
    const boardInitialData: UmrahBoardResultDto = {
      dateStrip: Array.from(dateStripMap.values()).sort((a, b) =>
        a.departureDate.localeCompare(b.departureDate)
      ),
      facets,
      flights: initialFlights,
      totalFlights: cityFlights.length,
      totalMatchingCombinations,
      totalAllFlights: snapshot.totalFlights,
      page: 1,
      pageSize: 20,
      hasMore: cityFlights.length > 20,
      updatedAtIso: snapshot.generatedAtIso,
    }

    const otherGateways = ALL_PAKISTAN_GATEWAY_CITY_SLUGS.filter(
      (s) => s !== gateway.slug
    ).map((s) => ALL_PAKISTAN_GATEWAY_CITIES[s])

    return {
      gateway,
      stats: {
        lowestPackagePkr,
        upcomingFlightsCount: cityFlights.length,
        totalCombinationsCount: totalMatchingCombinations,
        closestHaramMeters,
      },
      priceByDate,
      priceByAirline,
      boardInitialData,
      otherGateways,
    }
  }
)
