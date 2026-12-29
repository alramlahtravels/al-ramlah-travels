import { NextResponse, type NextRequest } from "next/server"
import { logger } from "@/lib/logger"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  collectPublicSearchParams,
  ERROR_NO_STORE_HEADERS,
  GROUP_TICKETS_CACHE_HEADERS,
  publicGroupTicketsQuerySchema,
} from "@/lib/seo/public-api-schemas"
import {
  getPublicGroupTickets,
  type PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import {
  buildValidCorridorRouteSlug,
  resolveAirportDirectoryEntry,
} from "@/lib/seo/slugs"

const CABIN_NOTE =
  "Synced group blocks are Economy Class only. Business and First Class fares are quoted live by our Askari 10 Lahore desk."

interface TicketSegmentSummary {
  readonly destinationCode?: string | null
  readonly arrivalAirportCode?: string | null
  readonly arrivalCode?: string | null
  readonly to?: string | null
}

function resolveFinalTicketDestinationCode(
  ticket: PublicGroupTicketDto
): string {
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

function resolveAirportCodeFilter(raw: string | undefined): string | null {
  if (!raw) return null
  const entry = resolveAirportDirectoryEntry(raw)
  return (entry?.code ?? raw).trim().toUpperCase()
}

/**
 * Public read-only Economy group air ticket search API (`Spec 0075`, `AC-1`).
 * Strips all wholesale net costs, vendor IDs, and unmasked codes (`CONST-SEO-03`).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = (request.nextUrl ?? new URL(request.url)).searchParams
  const collected = collectPublicSearchParams(searchParams)
  if (!collected.ok) {
    return NextResponse.json(
      { error: collected.error },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const parsed = publicGroupTicketsQuerySchema.safeParse(collected.record)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
      },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const originFilter = resolveAirportCodeFilter(parsed.data.origin)
  const destFilter = resolveAirportCodeFilter(parsed.data.destination)
  const sectorFilter = parsed.data.sector?.trim().toLowerCase() ?? null
  const monthFilter = parsed.data.month ?? null
  const maxPricePkr = parsed.data.maxPricePkr ?? null
  const limit = parsed.data.limit

  try {
    const allTickets = await getPublicGroupTickets()
    const matching = allTickets.filter((t) => {
      const originCode = t.originCode.trim().toUpperCase()
      const finalDestCode = resolveFinalTicketDestinationCode(t)
      if (originFilter && originCode !== originFilter) {
        return false
      }
      if (
        destFilter &&
        finalDestCode !== destFilter &&
        t.destinationCode.trim().toUpperCase() !== destFilter
      ) {
        return false
      }
      if (sectorFilter && !t.sector.toLowerCase().includes(sectorFilter)) {
        return false
      }
      if (monthFilter && !t.outboundDate.startsWith(monthFilter)) {
        return false
      }
      if (
        maxPricePkr !== null &&
        !(t.adultPricePkr > 0 && t.adultPricePkr <= maxPricePkr)
      ) {
        return false
      }
      return true
    })

    matching.sort((a, b) => {
      const aOpen =
        a.seatsRemaining > 0 && a.status !== "sold_out" && a.status !== "closed"
          ? 0
          : 1
      const bOpen =
        b.seatsRemaining > 0 && b.status !== "sold_out" && b.status !== "closed"
          ? 0
          : 1
      if (aOpen !== bOpen) return aOpen - bOpen
      return a.outboundDate.localeCompare(b.outboundDate)
    })

    const tickets = matching.slice(0, limit).map((t) => {
      const finalDestCode = resolveFinalTicketDestinationCode(t)
      const corridorSlug = buildValidCorridorRouteSlug(
        t.originCode,
        finalDestCode
      )
      return {
        ticketCode: t.ticketCode,
        category: t.category,
        sector: t.sector,
        originCode: t.originCode,
        destinationCode: t.destinationCode,
        outboundDate: t.outboundDate,
        outboundTime: t.outboundTime,
        returnDate: t.returnDate,
        returnTime: t.returnTime,
        isRoundTrip: t.isRoundTrip,
        outboundFlightNumber: t.outboundFlightNumber,
        returnFlightNumber: t.returnFlightNumber,
        isDirect: t.isDirect ?? (t.stopsCount ?? 0) <= 0,
        stopsCount: t.stopsCount ?? 0,
        viaAirportCode: t.viaAirportCode ?? null,
        airlineName: t.airline?.name ?? t.airlineNameSnapshot,
        airlineIataCode: t.airline?.iataCode ?? null,
        baggageAllowance: t.baggageAllowance,
        allowsChildren: t.allowsChildren ?? true,
        allowsInfants: t.allowsInfants ?? true,
        adultPricePkr: t.adultPricePkr,
        childPricePkr: t.childPricePkr,
        infantPricePkr: t.infantPricePkr,
        seatsRemaining: t.seatsRemaining,
        status: t.status,
        canonicalUrl: corridorSlug
          ? `${CANONICAL_ORIGIN}/group-tickets/${corridorSlug}`
          : `${CANONICAL_ORIGIN}/group-tickets`,
      }
    })

    return NextResponse.json(
      {
        tickets,
        totalMatching: matching.length,
        generatedAtIso: new Date().toISOString(),
        cabinNote: CABIN_NOTE,
      },
      { status: 200, headers: GROUP_TICKETS_CACHE_HEADERS }
    )
  } catch (err: unknown) {
    logger.error("Public group tickets API query failed", { error: err })
    return NextResponse.json(
      { error: "Unable to load group air tickets right now." },
      { status: 500, headers: ERROR_NO_STORE_HEADERS }
    )
  }
}
