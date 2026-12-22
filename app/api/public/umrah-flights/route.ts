import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"
import { isValidIsoCalendarDate } from "@/lib/domain/date-formatters"
import { logger } from "@/lib/logger"
import {
  parseUmrahBoardSearchParams,
  queryPublicUmrahFlightBoard,
  type UmrahDistanceBand,
} from "@/lib/umrah/flight-matrix-engine"

// satisfies AC-7: Zod-validated read-only public flight matrix search & pagination API

const MAX_QUERY_PARAMS = 40
const MAX_PARAM_KEY_LENGTH = 64
const MAX_PARAM_VALUE_LENGTH = 500
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"])

const VALID_BANDS = new Set<UmrahDistanceBand>([
  "up_to_300m",
  "300_to_600m",
  "600m_to_1km",
  "1_to_2km",
  "over_2km",
  "shuttle",
  "unknown",
])

const VALID_TIMES = new Set(["night", "morning", "afternoon", "evening"])

const YEAR_MONTH_RE = /^(\d{4})-(\d{2})$/
const STRICT_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DATE_PAIR_RE = /^(\d{4}-\d{2}-\d{2})(?:\||::)(\d{4}-\d{2}-\d{2})$/
const SAFE_CSV_TEXT_RE = /^[\p{L}\p{N}\s,._'()/&+:-]+$/u

function isValidDateWindowParam(raw: string): boolean {
  const trimmed = raw.trim()
  const ymMatch = YEAR_MONTH_RE.exec(trimmed)
  if (ymMatch) {
    const year = Number(ymMatch[1])
    const month = Number(ymMatch[2])
    return year >= 2000 && year <= 2100 && month >= 1 && month <= 12
  }
  if (STRICT_ISO_DATE_RE.test(trimmed)) {
    return isValidIsoCalendarDate(trimmed)
  }
  const pairMatch = DATE_PAIR_RE.exec(trimmed)
  if (pairMatch) {
    return (
      isValidIsoCalendarDate(pairMatch[1]!) &&
      isValidIsoCalendarDate(pairMatch[2]!)
    )
  }
  return false
}

function areValidCsvTokens(
  raw: string,
  predicate: (token: string) => boolean
): boolean {
  const parts = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0 || parts.length > 30) return false
  return parts.every(predicate)
}

const isoCalendarDateSchema = z
  .string()
  .trim()
  .regex(STRICT_ISO_DATE_RE, "Date must be formatted as YYYY-MM-DD.")
  .refine(isValidIsoCalendarDate, "Invalid calendar date.")

const distanceBandCsvSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (val) =>
      areValidCsvTokens(val, (token) =>
        VALID_BANDS.has(token as UmrahDistanceBand)
      ),
    "Invalid distance band filter."
  )

const departureTimeCsvSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (val) =>
      areValidCsvTokens(val, (token) =>
        VALID_TIMES.has(token.toLowerCase())
      ),
    "Invalid departure time filter."
  )

const durationCsvSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (val) =>
      areValidCsvTokens(val, (token) => {
        if (!/^\d{1,2}$/.test(token)) return false
        const n = Number.parseInt(token, 10)
        return n >= 1 && n <= 90
      }),
    "Invalid package duration filter."
  )

const airportOrCityCsvSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (val) => areValidCsvTokens(val, (token) => /^[a-zA-Z0-9\s-]{2,40}$/.test(token)),
    "Invalid city or airport filter."
  )

const safeTextFilterCsvSchema = z
  .string()
  .trim()
  .min(1)
  .max(400)
  .regex(SAFE_CSV_TEXT_RE, "Invalid text filter characters.")

const roomTypeSchema = z
  .string()
  .trim()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(["any", "sharing", "quad", "triple", "double", "quint"]))

const packageModeSchema = z
  .string()
  .trim()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(["all", "with_flight", "land_only"]))

const sortSchema = z
  .string()
  .trim()
  .transform((v) => v.toLowerCase())
  .pipe(z.enum(["date_asc", "price_asc", "distance_asc", "duration_asc"]))

const umrahBoardQuerySchema = z.object({
  departureCities: airportOrCityCsvSchema.optional(),
  city: airportOrCityCsvSchema.optional(),
  cities: airportOrCityCsvSchema.optional(),
  dateWindow: z
    .string()
    .trim()
    .max(40)
    .refine(isValidDateWindowParam, "Invalid dateWindow format.")
    .optional(),
  date: z
    .string()
    .trim()
    .max(40)
    .refine(isValidDateWindowParam, "Invalid date format.")
    .optional(),
  departureDateFrom: isoCalendarDateSchema.optional(),
  from: isoCalendarDateSchema.optional(),
  departureDateTo: isoCalendarDateSchema.optional(),
  to: isoCalendarDateSchema.optional(),
  roomType: roomTypeSchema.optional(),
  room: roomTypeSchema.optional(),
  makkahDistanceBands: distanceBandCsvSchema.optional(),
  makkahBand: distanceBandCsvSchema.optional(),
  makkahRoads: safeTextFilterCsvSchema.optional(),
  makkahRoad: safeTextFilterCsvSchema.optional(),
  makkahHotels: safeTextFilterCsvSchema.optional(),
  makkahHotel: safeTextFilterCsvSchema.optional(),
  madinahDistanceBands: distanceBandCsvSchema.optional(),
  madinahBand: distanceBandCsvSchema.optional(),
  madinahRoads: safeTextFilterCsvSchema.optional(),
  madinahRoad: safeTextFilterCsvSchema.optional(),
  madinahHotels: safeTextFilterCsvSchema.optional(),
  madinahHotel: safeTextFilterCsvSchema.optional(),
  airlines: safeTextFilterCsvSchema.optional(),
  airline: safeTextFilterCsvSchema.optional(),
  arrivalAirports: airportOrCityCsvSchema.optional(),
  arrival: airportOrCityCsvSchema.optional(),
  departureTimes: departureTimeCsvSchema.optional(),
  time: departureTimeCsvSchema.optional(),
  durations: durationCsvSchema.optional(),
  duration: durationCsvSchema.optional(),
  packageMode: packageModeSchema.optional(),
  mode: packageModeSchema.optional(),
  hotelSearch: z.string().trim().max(160).optional(),
  q: z.string().trim().max(160).optional(),
  maxPricePkr: z.coerce
    .number()
    .int()
    .min(1, "maxPricePkr must be positive.")
    .max(100_000_000, "maxPricePkr exceeds supported maximum.")
    .optional(),
  maxPrice: z.coerce
    .number()
    .int()
    .min(1, "maxPrice must be positive.")
    .max(100_000_000, "maxPrice exceeds supported maximum.")
    .optional(),
  sort: sortSchema.optional(),
  page: z.coerce
    .number()
    .int()
    .min(1, "page must be at least 1.")
    .max(1000, "page exceeds supported maximum.")
    .optional(),
  pageSize: z.coerce
    .number()
    .int()
    .finite()
    .transform((n) => Math.min(50, Math.max(1, n)))
    .optional(),
})

const BOARD_QUERY_HEADERS = {
  "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
} as const

const ERROR_NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const

function collectRawSearchParams(
  searchParams: URLSearchParams
): { ok: true; record: Record<string, string> } | { ok: false; error: string } {
  const record: Record<string, string> = {}
  let entryCount = 0

  for (const [key, value] of searchParams.entries()) {
    entryCount += 1
    if (entryCount > MAX_QUERY_PARAMS) {
      return { ok: false, error: "Too many query parameters." }
    }
    if (
      FORBIDDEN_KEYS.has(key) ||
      key.length === 0 ||
      key.length > MAX_PARAM_KEY_LENGTH
    ) {
      return { ok: false, error: "Invalid query parameter key." }
    }
    if (value.length > MAX_PARAM_VALUE_LENGTH) {
      return { ok: false, error: `Query parameter "${key}" is too long.` }
    }

    const trimmed = value.trim()
    if (!trimmed) continue

    const existing = record[key]
    record[key] = existing ? `${existing},${trimmed}` : trimmed
  }

  return { ok: true, record }
}

/**
 * Public read-only Umrah flight matrix search & pagination endpoint (`AC-7`).
 * Preserves static Edge ISR on `/umrah-packages` RSC routes while hydrating
 * filtered/paginated queries across the full flight inventory without leaking
 * wholesale SAR or vendor-net fields (`CONST-SEO-03`).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const searchParams = (request.nextUrl ?? new URL(request.url)).searchParams
  const collected = collectRawSearchParams(searchParams)
  if (!collected.ok) {
    return NextResponse.json(
      { error: collected.error },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const parsed = umrahBoardQuerySchema.safeParse(collected.record)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid query parameters.",
      },
      { status: 400, headers: ERROR_NO_STORE_HEADERS }
    )
  }

  const validatedRecord: Record<string, string> = {}
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined) continue
    validatedRecord[key] = typeof value === "number" ? String(value) : value
  }

  try {
    const filters = parseUmrahBoardSearchParams(validatedRecord)
    const board = await queryPublicUmrahFlightBoard(filters)
    return NextResponse.json(board, {
      status: 200,
      headers: BOARD_QUERY_HEADERS,
    })
  } catch (err: unknown) {
    logger.error("Public Umrah flight board API query failed", { error: err })
    return NextResponse.json(
      { error: "Unable to load Umrah flight departures right now." },
      { status: 500, headers: ERROR_NO_STORE_HEADERS }
    )
  }
}
