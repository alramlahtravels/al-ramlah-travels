import { z } from "zod"

export const GROUP_TICKETS_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
} as const

export const PUBLIC_API_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=1800",
} as const

export const DISCOVERY_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
} as const

export const ERROR_NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const

const MAX_QUERY_PARAMS = 40
const MAX_PARAM_KEY_LENGTH = 64
const MAX_PARAM_VALUE_LENGTH = 500
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"])

export function collectPublicSearchParams(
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

const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const STRICT_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const SAFE_AIRPORT_OR_CITY_RE = /^[A-Za-z0-9\s-]{2,40}$/
const SAFE_TEXT_FILTER_RE = /^[\p{L}\p{N}\s,._'()/&+:-]+$/u

export const PUBLIC_VISA_AND_HAJJ_TOPICS = [
  "all",
  "visa_30d",
  "visa_90d",
  "hajj_2027",
  "ziyarat",
  "office_contact",
] as const

export type PublicVisaAndHajjTopic = (typeof PUBLIC_VISA_AND_HAJJ_TOPICS)[number]

/**
 * Pure structural Zod v4 schemas safe for `z.toJSONSchema(schema, { io: "input" })`.
 * No `.transform()`, `.pipe()`, or `.refine()` inside OpenAPI-exported schemas.
 */
export const publicUmrahFlightsOpenApiQuerySchema = z.object({
  departureCities: z
    .string()
    .min(1)
    .max(200)
    .describe("Comma-separated Pakistan gateway airport codes or cities (e.g. LHE,KHI,ISB).")
    .optional(),
  dateWindow: z
    .string()
    .max(40)
    .describe("Departure window as YYYY-MM, YYYY-MM-DD, or YYYY-MM-DD|YYYY-MM-DD.")
    .optional(),
  departureDateFrom: z
    .string()
    .regex(STRICT_ISO_DATE_RE)
    .describe("Inclusive earliest departure date (YYYY-MM-DD).")
    .optional(),
  departureDateTo: z
    .string()
    .regex(STRICT_ISO_DATE_RE)
    .describe("Inclusive latest departure date (YYYY-MM-DD).")
    .optional(),
  durations: z
    .string()
    .min(1)
    .max(80)
    .describe("Comma-separated package durations in days (1-90), e.g. 14,15,21.")
    .optional(),
  roomType: z
    .enum(["any", "sharing", "quad", "triple", "double", "quint"])
    .describe("Occupancy price filter for retail PKR sorting and caps.")
    .optional(),
  makkahDistanceBands: z
    .string()
    .min(1)
    .max(200)
    .describe("Comma-separated Makkah distance bands: up_to_300m,300_to_600m,600m_to_1km,1_to_2km,over_2km,shuttle.")
    .optional(),
  madinahDistanceBands: z
    .string()
    .min(1)
    .max(200)
    .describe("Comma-separated Madinah distance bands: up_to_300m,300_to_600m,600m_to_1km,1_to_2km,over_2km,shuttle.")
    .optional(),
  airlines: z
    .string()
    .min(1)
    .max(400)
    .describe("Comma-separated airline names or IATA codes.")
    .optional(),
  arrivalAirports: z
    .string()
    .min(1)
    .max(200)
    .describe("Comma-separated Saudi arrival airport codes (JED,MED).")
    .optional(),
  departureTimes: z
    .string()
    .min(1)
    .max(80)
    .describe("Comma-separated departure windows: night,morning,afternoon,evening.")
    .optional(),
  packageMode: z
    .enum(["all", "with_flight", "land_only"])
    .describe("Filter between flight-inclusive packages and land-only packages.")
    .optional(),
  hotelSearch: z
    .string()
    .max(160)
    .describe("Case-insensitive Makkah or Madinah hotel name substring.")
    .optional(),
  maxPricePkr: z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000_000)
    .describe("Maximum retail PKR fare per pilgrim.")
    .optional(),
  sort: z
    .enum(["date_asc", "price_asc", "distance_asc", "duration_asc"])
    .describe("Sort order for matching Umrah flight departures.")
    .optional(),
  page: z.coerce
    .number()
    .int()
    .min(1)
    .max(1000)
    .describe("1-based result page index.")
    .optional(),
  pageSize: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .describe("Results per page (capped at 50).")
    .optional(),
})

export const publicUmrahFlightOptionsOpenApiQuerySchema = z.object({
  departureId: z
    .string()
    .uuid()
    .describe("Optional specific departure UUID to narrow hotel combinations.")
    .optional(),
  roomType: z
    .enum(["any", "sharing", "quad", "triple", "double", "quint"])
    .default("any")
    .describe("Occupancy type used for filtering and sorting PKR fares."),
  hotelSearch: z
    .string()
    .max(160)
    .describe("Case-insensitive substring match against Makkah or Madinah hotel names.")
    .optional(),
  maxPricePkr: z.coerce
    .number()
    .int()
    .min(1)
    .max(50_000_000)
    .describe("Maximum retail PKR package fare for the selected occupancy.")
    .optional(),
  makkahDistanceBands: z
    .string()
    .min(1)
    .max(200)
    .describe("Comma-separated Makkah distance bands.")
    .optional(),
  madinahDistanceBands: z
    .string()
    .min(1)
    .max(200)
    .describe("Comma-separated Madinah distance bands.")
    .optional(),
  sort: z
    .enum(["price_asc", "makkah_distance_asc", "stars_desc"])
    .default("price_asc")
    .describe("Sort order for hotel tier combinations."),
  offset: z.coerce
    .number()
    .int()
    .min(0)
    .max(5000)
    .default(0)
    .describe("Zero-based offset into matching options."),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(600)
    .default(50)
    .describe("Maximum number of hotel options to return."),
})

export const publicGroupTicketsQuerySchema = z.object({
  origin: z
    .string()
    .regex(SAFE_AIRPORT_OR_CITY_RE)
    .describe("Origin airport code or city name (e.g. LHE or Lahore).")
    .optional(),
  destination: z
    .string()
    .regex(SAFE_AIRPORT_OR_CITY_RE)
    .describe("Destination airport code or city name (e.g. JED or Jeddah).")
    .optional(),
  sector: z
    .string()
    .min(2)
    .max(80)
    .regex(SAFE_TEXT_FILTER_RE)
    .describe("Case-insensitive sector substring match (e.g. LHE-JED).")
    .optional(),
  month: z
    .string()
    .regex(YEAR_MONTH_RE)
    .describe("Outbound departure month in YYYY-MM format.")
    .optional(),
  maxPricePkr: z.coerce
    .number()
    .int()
    .min(1)
    .max(100_000_000)
    .describe("Maximum Economy adult group fare in PKR.")
    .optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(10)
    .describe("Maximum group ticket blocks to return (1-50, default 10)."),
})

export const publicHotelsQuerySchema = z.object({
  city: z
    .enum(["makkah", "madinah"])
    .describe("Filter verified Haramain hotels by holy city.")
    .optional(),
  q: z
    .string()
    .min(1)
    .max(160)
    .describe("Case-insensitive substring search across hotel name, location notes, and distance label.")
    .optional(),
  accessType: z
    .enum(["walking", "shuttle"])
    .describe("Filter by direct pedestrian walking corridor or 24/7 shuttle loop.")
    .optional(),
  maxDistanceMeters: z.coerce
    .number()
    .int()
    .min(0)
    .max(50_000)
    .describe("Maximum distance in meters from Masjid al-Haram or Masjid an-Nabawi.")
    .optional(),
  starRating: z.coerce
    .number()
    .int()
    .min(1)
    .max(5)
    .describe("Exact hotel star rating (1-5).")
    .optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(10)
    .describe("Maximum verified hotels to return (1-50, default 10)."),
})

export const publicVisaAndHajjQuerySchema = z.object({
  topic: z
    .enum(PUBLIC_VISA_AND_HAJJ_TOPICS)
    .default("all")
    .describe("Optional topic filter for Umrah e-visa brackets, Hajj 2027, Ziyarat sites, or office NAP."),
})
