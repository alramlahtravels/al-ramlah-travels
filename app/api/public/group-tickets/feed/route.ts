import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { logger } from "@/lib/logger"
import {
  collectPublicSearchParams,
  ERROR_NO_STORE_HEADERS,
  PUBLIC_API_CACHE_HEADERS,
} from "@/lib/seo/public-api-schemas"
import { getPublicGroupTickets } from "@/lib/seo/public-queries"

const emptyQuerySchema = z.object({}).strict()

/**
 * Lightweight cached JSON catalog feed for deferred client hydration on `/group-tickets`.
 * Keeps initial SSR HTML under ~50 KiB gzipped while preserving 100% wholesale-stripped
 * `PublicGroupTicketDto` parity (`CONST-SEO-03`, `CONST-SEC-02`).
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

  const parsed = emptyQuerySchema.safeParse(collected.record)
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Unexpected query parameters." },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  try {
    const tickets = await getPublicGroupTickets()
    const compactTickets = tickets.map((ticket) => ({
      ...ticket,
      departureCity: null,
    }))
    return NextResponse.json(
      { tickets: compactTickets },
      { status: 200, headers: PUBLIC_API_CACHE_HEADERS }
    )
  } catch (err: unknown) {
    logger.error("Public group tickets catalog feed failed", { error: err })
    return NextResponse.json(
      { error: "Unable to load group air tickets feed." },
      { status: 500, headers: ERROR_NO_STORE_HEADERS }
    )
  }
}
