import { NextResponse, type NextRequest } from "next/server"
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import { buildHotelDetailPath } from "@/lib/domain/hotel-canonical"
import { logger } from "@/lib/logger"
import { deduplicateVerifiedHotels } from "@/lib/seo/hotel-spokes"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  collectPublicSearchParams,
  ERROR_NO_STORE_HEADERS,
  PUBLIC_API_CACHE_HEADERS,
  publicHotelsQuerySchema,
} from "@/lib/seo/public-api-schemas"
import { getPublicHotelsCatalog } from "@/lib/seo/public-queries"

/**
 * Public read-only verified Haramain hotels search API (`Spec 0075`, `AC-1`).
 * Excludes unverified properties and wholesale SAR tariffs (`CONST-SEO-03`).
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

  const normalizedRecord: Record<string, string> = { ...collected.record }
  if (normalizedRecord.city) {
    normalizedRecord.city = normalizedRecord.city.toLowerCase()
  }
  if (normalizedRecord.accessType) {
    normalizedRecord.accessType = normalizedRecord.accessType.toLowerCase()
  }

  const parsed = publicHotelsQuerySchema.safeParse(normalizedRecord)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
      },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const { city, q, accessType, maxDistanceMeters, starRating, limit } =
    parsed.data
  const searchTerm = q?.trim().toLowerCase() ?? null

  try {
    const rawHotels = await getPublicHotelsCatalog(city)
    const verifiedHotels = deduplicateVerifiedHotels(rawHotels)

    const matching = verifiedHotels.filter((h) => {
      if (city && h.city !== city) {
        return false
      }
      if (accessType && h.accessType !== accessType) {
        return false
      }
      if (
        maxDistanceMeters !== undefined &&
        (h.distanceMeters === null || h.distanceMeters > maxDistanceMeters)
      ) {
        return false
      }
      if (starRating !== undefined && h.starRating !== starRating) {
        return false
      }
      if (searchTerm) {
        const haystack = `${h.name} ${h.locationNotes ?? ""} ${h.distanceLabel}`.toLowerCase()
        if (!haystack.includes(searchTerm)) {
          return false
        }
      }
      return true
    })

    const hotels = matching.slice(0, limit).map((h) => ({
      id: h.id,
      name: h.name,
      city: h.city,
      starRating: h.starRating,
      distanceMeters: h.distanceMeters,
      distanceLabel: h.distanceLabel,
      accessType: h.accessType,
      locationNotes: h.locationNotes,
      googleMapsUrl: h.googleMapsUrl,
      imageUrl: h.imageUrl,
      canonicalUrl: `${CANONICAL_ORIGIN}${buildHotelDetailPath(h.city, h.name)}`,
    }))

    return NextResponse.json(
      {
        hotels,
        totalMatching: matching.length,
        standaloneRateNotice: LIVE_RATE_CONFIRMATION_LABEL,
      },
      { status: 200, headers: PUBLIC_API_CACHE_HEADERS }
    )
  } catch (err: unknown) {
    logger.error("Public hotels API query failed", { error: err })
    return NextResponse.json(
      { error: "Unable to load verified Haramain hotels right now." },
      { status: 500, headers: ERROR_NO_STORE_HEADERS }
    )
  }
}
