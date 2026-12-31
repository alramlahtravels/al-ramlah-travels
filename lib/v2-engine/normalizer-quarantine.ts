import {
  canonicalizeHotelName,
  decodeHotelHtmlEntities,
  isQaPlaceholderHotelName,
} from "@/lib/domain/hotel-canonical"
import {
  buildStopToken,
  getCanonicalVendorNameScrubRegex,
  normalizeCanonicalFlightCodeToken,
} from "@/lib/domain/vendor-registry"
import {
  addCalendarDaysIso,
  diffCalendarDaysIso,
  getPktDateIso,
} from "./d17-rate-guard"
import type {
  FlightSegmentJson,
  FlightSegmentsJson,
  HotelTaxMode,
  InfantPolicy,
  NormalizedFlightGroup,
  NormalizedGroupTicket,
  NormalizedHotelRateCard,
  NormalizedPackageOption,
  NormalizedStayLeg,
  NormalizedTransportRateCard,
  NormalizedVisaRateCard,
  PropertyGuarantee,
  QuarantineResult,
  RawVendorFlightGroup,
  RawVendorFlightLeg,
  RawVendorGroupTicket,
  RawVendorHotelRateCard,
  RawVendorPackageOption,
  RawVendorTransportRateCard,
  RawVendorVisaRateCard,
  RoomOccupancyRules,
  UmrahOptionTier,
  VendorAdapter,
} from "./types"

export const MIN_VALID_PKR_PRICE = 5_000
export const MAX_VALID_CWB_PKR = 500_000
export const MAX_VALID_VISA_PKR = 200_000
export const MAX_VALID_VISA_SAR = 2_500
export const MIN_SUSPICIOUS_DISTANCE_METERS = 30
export const MAX_HARAM_DISTANCE_METERS = 50_000

const MONGO_OBJECT_ID_RE = /^[0-9a-f]{24}$/i
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DOTNET_DATE_RE = /\/Date\((-?\d+)(?:[+-]\d{4})?\)\//
const BROKEN_YOUTUBE_URL_RE =
  /youtube\.com\/results\?|[?&]v=YOUR_LINK(?:&|$)/i
const SHUTTLE_NAME_RE = /\b(?:shuttle|al\s+kiswah|kiswah\s+towers?)\b/i
const ANY_HOTEL_PLACEHOLDER_RE = /\bany\b.*\bhotel\b/i
const OR_SIMILAR_POOL_RE =
  /\bor\s+simil[ae]r\b|\bsimil[ae]r\s+hotel\b|\bany\s+hotel\b/i
const POOL_ONLY_ADAPTERS: ReadonlySet<VendorAdapter> = new Set<VendorAdapter>([
  "jinnah_mcp",
  "upsky_mcp",
  "travelnetwork_mcp",
  "mct_mcp",
])

const SENSITIVE_KEY_EXACT = new Set([
  "bookings",
  "passengers",
  "paxlist",
  "purchaseprice",
  "adultpkr",
  "pnr",
  "pnr1",
  "requestip",
  "glaccounts",
  "zipaccounts",
])

const SENSITIVE_KEY_PREFIXES = ["passport", "cnic", "buying"]

const AIRLINE_NAME_TO_IATA: Readonly<Record<string, string>> = Object.freeze({
  "saudi arabian airlines": "SV",
  "saudi airlines": "SV",
  saudia: "SV",
  "pakistan international airlines": "PK",
  pia: "PK",
  airblue: "PA",
  "air blue": "PA",
  airsial: "PF",
  "air sial": "PF",
  "fly jinnah": "9P",
  flyjinnah: "9P",
  flynas: "XY",
  flyadeal: "F3",
  flydubai: "FZ",
  "air arabia": "G9",
  salamair: "OV",
  "salam air": "OV",
  "riyadh air": "RX",
  emirates: "EK",
  "qatar airways": "QR",
  "qatar ailine": "QR",
  etihad: "EY",
  "etihad airways": "EY",
  "gulf air": "GF",
  "oman air": "WY",
  "kuwait airways": "KU",
})

const IATA_TO_AIRLINE_NAME: Readonly<Record<string, string>> = Object.freeze({
  SV: "Saudia",
  PK: "PIA",
  PA: "AirBlue",
  PF: "AirSial",
  "9P": "Fly Jinnah",
  XY: "Flynas",
  F3: "flyadeal",
  FZ: "flydubai",
  G9: "Air Arabia",
  OV: "SalamAir",
  RX: "Riyadh Air",
  EK: "Emirates",
  QR: "Qatar Airways",
  EY: "Etihad Airways",
  GF: "Gulf Air",
  WY: "Oman Air",
  KU: "Kuwait Airways",
})

// ==========================================
// BOLA PII & LEAKED INTERNAL SCRUBBING (`P-24`, `P-37`)
// ==========================================

function isSensitiveVendorKey(rawKey: string): boolean {
  const normalized = rawKey.toLowerCase().replace(/^data[-_]/, "").replace(/[-_\s]/g, "")
  if (SENSITIVE_KEY_EXACT.has(normalized)) return true
  return SENSITIVE_KEY_PREFIXES.some((prefix) => normalized.startsWith(prefix))
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

export function sanitizeVideoUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (BROKEN_YOUTUBE_URL_RE.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null
    return trimmed
  } catch {
    return null
  }
}

/**
 * Recursively strips third-party BOLA PII (`bookings`, `passengers`, `passport*`,
 * `cnic*`), leaked wholesale internals (`buying*`, `purchasePrice`, `adult_pkr`,
 * `pnr`), and broken YouTube placeholder URLs (`P-24`, `P-37`).
 */
export function stripBolaAndLeakedInternals<T>(raw: T): T {
  const visit = (value: unknown): unknown => {
    if (typeof value === "string") {
      return BROKEN_YOUTUBE_URL_RE.test(value) ? null : value
    }
    if (Array.isArray(value)) {
      return value.map((item) => visit(item))
    }
    if (!isPlainObject(value)) {
      return value
    }
    const clean: Record<string, unknown> = {}
    for (const [key, entryVal] of Object.entries(value)) {
      if (isSensitiveVendorKey(key)) {
        continue
      }
      clean[key] = visit(entryVal)
    }
    return clean
  }
  return visit(raw) as T
}

// ==========================================
// DATE, ID, AIRLINE & BAGGAGE HELPERS
// ==========================================

/**
 * Converts a Rahimia `.NET` `/Date(ms)/` epoch string strictly into PKT (`UTC+5`)
 * `YYYY-MM-DD` (`P-18`).
 */
export function parseRahimiaDotNetDateToPktIso(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (ISO_DATE_RE.test(trimmed)) return trimmed
  const match = DOTNET_DATE_RE.exec(trimmed)
  if (!match?.[1]) return null
  const ms = Number.parseInt(match[1], 10)
  if (!Number.isFinite(ms)) return null
  return getPktDateIso(ms)
}

/**
 * Strict 24-hex MongoDB ObjectId guard (`P-36`) preventing TFC `500 CastError` spam.
 */
export function isValidMongoObjectId(id: string | null | undefined): boolean {
  if (typeof id !== "string") return false
  return MONGO_OBJECT_ID_RE.test(id.trim())
}

function normalizeIsoDate(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (DOTNET_DATE_RE.test(trimmed)) {
    return parseRahimiaDotNetDateToPktIso(trimmed)
  }
  const isoPrefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed)
  if (isoPrefix?.[1]) return isoPrefix[1]
  return null
}

/**
 * Normalizes airline names/codes (e.g. `"SAUDI ARABIAN AIRLINES"` -> `"SV"`).
 */
export function normalizeAirlineCode(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase().replace(/\s+/g, " ")
  const mapped = AIRLINE_NAME_TO_IATA[lower]
  if (mapped) return mapped
  const upper = trimmed.toUpperCase()
  if (/^(?:[A-Z]{2}|[A-Z][0-9]|[0-9][A-Z])$/.test(upper)) {
    return upper
  }
  return null
}

function resolveAirlineName(
  code: string | null,
  rawName: string | null | undefined
): string | null {
  if (typeof rawName === "string") {
    const cleaned = rawName.trim()
    if (cleaned && cleaned.toLowerCase() !== "qatar ailine") {
      return cleaned
    }
  }
  if (code && IATA_TO_AIRLINE_NAME[code]) {
    return IATA_TO_AIRLINE_NAME[code]!
  }
  return code
}

function extractCarrierFromFlightNo(flightNo: string | null): string | null {
  if (!flightNo) return null
  const firstLeg = flightNo.split("+")[0]?.trim() ?? ""
  const match = /^([A-Z]{2}|[A-Z][0-9]|[0-9][A-Z])[0-9]/.exec(firstLeg)
  return match?.[1] ?? null
}

export interface NormalizedBaggageResult {
  readonly baggageAllowance: string | null
  readonly outboundBaggageKg: number | null
  readonly returnBaggageKg: number | null
  readonly handCarryKg: number | null
}

function parsePieceOrWeightToKg(segment: string): number | null {
  const pcMatch = /(\d+)\s*(?:PCS?|PIECES?)\s*[X×]\s*(\d+)\s*(?:I?KG)?/i.exec(
    segment
  )
  if (pcMatch?.[1] && pcMatch[2]) {
    const pcs = Number.parseInt(pcMatch[1], 10)
    const perPc = Number.parseInt(pcMatch[2], 10)
    if (pcs > 0 && perPc > 0) return pcs * perPc
  }
  const inPcsMatch = /(\d+)\s*(?:I?KG)?\s*(?:IN|\/)\s*(\d+)\s*(?:PCS?|PIECES?)/i.exec(
    segment
  )
  if (inPcsMatch?.[1]) {
    const total = Number.parseInt(inPcsMatch[1], 10)
    if (total > 0) return total
  }
  const kgMatch = /(\d+)\s*(?:I?KG|KGS?)\b/i.exec(segment)
  if (kgMatch?.[1]) {
    const kg = Number.parseInt(kgMatch[1], 10)
    if (kg >= 0) return kg
  }
  const bareMatch = /^\s*(\d+)\s*$/.exec(segment)
  if (bareMatch?.[1]) {
    const val = Number.parseInt(bareMatch[1], 10)
    if (val >= 7) return val
  }
  return null
}

/**
 * Normalizes messy vendor baggage strings (`"IKG"` -> `"KG"`, `"20+07 kg KG"` ->
 * `"20+07 KG"`, `"OB 20 / IB 30 IN 02 PCS + 10 KG HAND CARRY"`, and MCT `SV` `"1"`
 * header bug fallback to `legs[].baggage`).
 */
export function normalizeBaggageAllowance(
  raw: string | null | undefined,
  options?: {
    readonly outboundLegs?: readonly RawVendorFlightLeg[] | null
    readonly returnLegs?: readonly RawVendorFlightLeg[] | null
    readonly outboundBaggageKg?: number | null
    readonly returnBaggageKg?: number | null
    readonly handCarryKg?: number | null
  }
): NormalizedBaggageResult {
  let effectiveRaw = typeof raw === "string" ? raw.trim() : ""
  // MCT SV header bug: header literal `"1"` means fall back to `details[].baggage`.
  if (effectiveRaw === "1" || !effectiveRaw) {
    const obLegBag = options?.outboundLegs
      ?.map((l) => l.baggage?.trim() ?? "")
      .find((b) => Boolean(b) && b !== "1")
    const ibLegBag = options?.returnLegs
      ?.map((l) => l.baggage?.trim() ?? "")
      .find((b) => Boolean(b) && b !== "1")
    if (obLegBag || ibLegBag) {
      effectiveRaw = [obLegBag, ibLegBag].filter(Boolean).join(" / ")
    } else if (effectiveRaw === "1") {
      effectiveRaw = ""
    }
  }

  let cleaned = effectiveRaw
    .replace(/\bI?KGS?\b/gi, "KG")
    .replace(/(?:\bKG\s+){2,}/gi, "KG ")
    .replace(/\bKG\s+KG\b/gi, "KG")
    .replace(/\s+/g, " ")
    .trim()

  let outboundBaggageKg =
    typeof options?.outboundBaggageKg === "number" &&
    Number.isFinite(options.outboundBaggageKg) &&
    options.outboundBaggageKg >= 0
      ? Math.round(options.outboundBaggageKg)
      : null
  let returnBaggageKg =
    typeof options?.returnBaggageKg === "number" &&
    Number.isFinite(options.returnBaggageKg) &&
    options.returnBaggageKg >= 0
      ? Math.round(options.returnBaggageKg)
      : null
  let handCarryKg =
    typeof options?.handCarryKg === "number" &&
    Number.isFinite(options.handCarryKg) &&
    options.handCarryKg >= 0
      ? Math.round(options.handCarryKg)
      : null

  if (cleaned) {
    const hcMatch = /\+?\s*(\d+)\s*KG\s*HAND\s*CARRY\b/i.exec(cleaned)
    if (hcMatch?.[1] && handCarryKg === null) {
      handCarryKg = Number.parseInt(hcMatch[1], 10)
    }
    const withoutHandCarry = cleaned.replace(
      /\+?\s*\d+\s*KG\s*HAND\s*CARRY\b/gi,
      ""
    )

    const obIbMatch = /\bOB\s+([^/]+?)\s*\/\s*IB\s+(.+)/i.exec(withoutHandCarry)
    if (obIbMatch?.[1] && obIbMatch?.[2]) {
      outboundBaggageKg =
        outboundBaggageKg ?? parsePieceOrWeightToKg(obIbMatch[1])
      returnBaggageKg =
        returnBaggageKg ?? parsePieceOrWeightToKg(obIbMatch[2])
    } else if (/^\d+\s*\/\s*\d+\s*KG$/i.test(withoutHandCarry.trim())) {
      const pairMatch = /^(\d+)\s*\/\s*(\d+)\s*KG$/i.exec(
        withoutHandCarry.trim()
      )
      if (pairMatch?.[1] && pairMatch?.[2]) {
        outboundBaggageKg =
          outboundBaggageKg ?? Number.parseInt(pairMatch[1], 10)
        returnBaggageKg = returnBaggageKg ?? Number.parseInt(pairMatch[2], 10)
      }
    } else if (withoutHandCarry.includes("/")) {
      const parts = withoutHandCarry
        .split("/")
        .map((p) => p.trim())
        .filter(Boolean)
      if (parts.length >= 2) {
        outboundBaggageKg =
          outboundBaggageKg ?? parsePieceOrWeightToKg(parts[0]!)
        returnBaggageKg = returnBaggageKg ?? parsePieceOrWeightToKg(parts[1]!)
      }
    } else if (withoutHandCarry.includes("+")) {
      const parts = withoutHandCarry
        .split("+")
        .map((p) => p.trim())
        .filter(Boolean)
      const first = parsePieceOrWeightToKg(parts[0] ?? "")
      const second = parsePieceOrWeightToKg(parts[1] ?? "")
      if (first !== null && outboundBaggageKg === null) {
        outboundBaggageKg = first
      }
      if (second !== null && second <= 12 && handCarryKg === null) {
        handCarryKg = second
      } else if (second !== null && returnBaggageKg === null) {
        returnBaggageKg = second
      }
    } else {
      const single = parsePieceOrWeightToKg(withoutHandCarry)
      if (single !== null && outboundBaggageKg === null) {
        outboundBaggageKg = single
      }
    }
  }

  if (!cleaned && (outboundBaggageKg !== null || returnBaggageKg !== null)) {
    const ob = outboundBaggageKg ?? 0
    const ib = returnBaggageKg ?? ob
    cleaned = `${ob}/${ib} KG${handCarryKg ? ` + ${handCarryKg} KG HC` : ""}`
  }

  return {
    baggageAllowance: cleaned || null,
    outboundBaggageKg,
    returnBaggageKg,
    handCarryKg,
  }
}

// ==========================================
// `D-20` ZERO-ASSUMPTION INCLUSIONS
// ==========================================

const JINNAH_ZIYARAT_PATTERNS: ReadonlyArray<{
  readonly regex: RegExp
  readonly canonicalLabel: string
}> = [
  { regex: /\btaif\s+ziy?arat\b/i, canonicalLabel: "Taif Ziyarat" },
  { regex: /\bumrah\s+from\s+taif\b/i, canonicalLabel: "Umrah from Taif" },
  { regex: /\bmakk?ah\s+ziy?arat\b/i, canonicalLabel: "Makkah Ziyarat" },
  { regex: /\bmadinah?\s+ziy?arat\b/i, canonicalLabel: "Madina Ziyarat" },
]

export interface ResolvedPackageInclusions {
  readonly includesZiyarat: boolean
  readonly giftedInclusions: readonly string[]
  readonly hotelMealPlan: "room_only" | "breakfast" | "half_board" | "full_board"
  readonly includesZamzam: false
  readonly includesVisa: boolean
  readonly includesTransport: boolean
  readonly inFlightMealIncluded: boolean | null
}

function parseOptionalMealBoolean(
  raw: boolean | string | null | undefined
): boolean | null {
  if (typeof raw === "boolean") return raw
  if (typeof raw !== "string") return null
  const normalized = raw.trim().toLowerCase()
  if (!normalized) return null
  if (["yes", "true", "meal included", "included", "1"].includes(normalized)) {
    return true
  }
  if (["no", "false", "0", "none", "n/a"].includes(normalized)) {
    return false
  }
  return null
}

/**
 * Enforces **`D-20` Fail-Closed Per-Package Inclusions**:
 * - Default: `includesZiyarat: false`, `giftedInclusions: []`, `hotelMealPlan: "room_only"`, `includesZamzam: false`.
 * - `jinnah_mcp`: parses ONLY explicit per-row complimentary Ziyarat gifts.
 * - `mct_mcp`: ONLY sets `includesZiyarat: true` when `raw.ziarat === true`,
 *   labeled strictly `"Ziyarat Included"` (never fabricating city names!).
 * - ALL other adapters: ALWAYS `includesZiyarat: false`, `giftedInclusions: []`.
 */
export function resolvePackageInclusions(
  adapter: VendorAdapter,
  raw: {
    readonly ziarat?: boolean | null
    readonly giftedInclusions?: readonly string[] | null
    readonly inclusions?: readonly string[] | null
    readonly freeGifts?: readonly string[] | null
    readonly includesVisa?: boolean | null
    readonly includesTransport?: boolean | null
    readonly visaType?: string | null
    readonly visaRoute?: string | null
    readonly inFlightMealIncluded?: boolean | string | null
  }
): ResolvedPackageInclusions {
  let includesZiyarat = false
  let giftedInclusions: string[] = []

  if (adapter === "jinnah_mcp") {
    const rawItems = [
      ...(raw.giftedInclusions ?? []),
      ...(raw.freeGifts ?? []),
      ...(raw.inclusions ?? []),
    ]
    const matched = new Set<string>()
    for (const item of rawItems) {
      if (typeof item !== "string") continue
      const decoded = decodeHotelHtmlEntities(item).trim()
      for (const rule of JINNAH_ZIYARAT_PATTERNS) {
        if (rule.regex.test(decoded)) {
          matched.add(rule.canonicalLabel)
        }
      }
    }
    if (matched.size > 0) {
      includesZiyarat = true
      giftedInclusions = [...matched]
    }
  } else if (adapter === "mct_mcp" && raw.ziarat === true) {
    includesZiyarat = true
    giftedInclusions = ["Ziyarat Included"]
  }

  // `P-08`: UpSky Shirkah Visa (`visa_type="transport"` / `JED-MAK-MED...`) bundles shared bus
  const bundledVisaTransport =
    adapter === "upsky_mcp" &&
    ((typeof raw.visaType === "string" &&
      raw.visaType.trim().toLowerCase() === "transport") ||
      (typeof raw.visaRoute === "string" &&
        /\b(?:mak|med)\b/i.test(raw.visaRoute)))
  const includesTransport =
    bundledVisaTransport || (raw.includesTransport ?? true)
  const includesVisa = raw.includesVisa ?? true

  // MCT Umrah `meal: "No"` is unreliable; TravelsNetwork UI hardcodes `'Meal included'`
  const inFlightMealIncluded =
    adapter === "mct_mcp" || adapter === "travelsnetwork_gds"
      ? null
      : parseOptionalMealBoolean(raw.inFlightMealIncluded)

  return {
    includesZiyarat,
    giftedInclusions,
    hotelMealPlan: "room_only",
    includesZamzam: false,
    includesVisa,
    includesTransport,
    inFlightMealIncluded,
  }
}

// ==========================================
// HOTEL SHUTTLE, GUARANTEE, DISTANCE & SYNTHETIC GUARDS
// ==========================================

/**
 * Matches shuttle strictly by explicit flag or hotel-name regex (catches
 * `Kiswah Tower` at `1000m`, NOT `Anwar Al Rayan` at `1200m`).
 */
export function detectShuttleByHotelNameOrFlag(
  hotelName: string,
  rawShuttleFlag: boolean | null | undefined,
  distanceMeters: number | null | undefined
): boolean {
  void distanceMeters
  if (rawShuttleFlag === true) return true
  const decoded = decodeHotelHtmlEntities(hotelName)
  return SHUTTLE_NAME_RE.test(decoded)
}

/**
 * Detects `or_similar_pool` vs `exact` property guarantee (`D-10` Law #3, `RT-01`).
 */
export function detectPropertyGuarantee(
  adapter: VendorAdapter,
  hotelName: string,
  rawOrSimilar: boolean | null | undefined,
  city: "makkah" | "madinah" = "makkah"
): PropertyGuarantee {
  if (rawOrSimilar === true) return "or_similar_pool"
  if (POOL_ONLY_ADAPTERS.has(adapter)) return "or_similar_pool"
  const decoded = decodeHotelHtmlEntities(hotelName)
  if (OR_SIMILAR_POOL_RE.test(decoded) || decoded.includes("/")) {
    return "or_similar_pool"
  }
  const canonical = canonicalizeHotelName(city, decoded)
  return canonical.orSimilar ? "or_similar_pool" : "exact"
}

export function sanitizeDistanceMeters(
  rawDistanceMeters: number | null | undefined,
  hotelName: string,
  warnings: string[],
  isVerifiedHaramFront = false
): number | null {
  if (
    typeof rawDistanceMeters !== "number" ||
    !Number.isFinite(rawDistanceMeters) ||
    rawDistanceMeters <= 0
  ) {
    return null
  }
  const rounded = Math.round(rawDistanceMeters)
  if (rounded > MAX_HARAM_DISTANCE_METERS) {
    warnings.push(
      `Distance ${rounded}m on "${hotelName}" exceeded 50km bound; coerced to null.`
    )
    return null
  }
  if (rounded < MIN_SUSPICIOUS_DISTANCE_METERS && !isVerifiedHaramFront) {
    warnings.push(
      `Suspicious ${rounded}m distance typo on "${hotelName}" (<30m); coerced to null.`
    )
    return null
  }
  return rounded
}

export function isSyntheticOrQaHotelName(
  rawName: string | null | undefined
): boolean {
  if (typeof rawName !== "string") return true
  const decoded = decodeHotelHtmlEntities(rawName).trim()
  if (!decoded) return true
  if (isQaPlaceholderHotelName(decoded)) return true
  return ANY_HOTEL_PLACEHOLDER_RE.test(decoded)
}

// ==========================================
// LEG-DERIVED FLIGHT & CANONICAL KEY BUILDERS
// ==========================================

function toNormalizedSegment(
  leg: RawVendorFlightLeg,
  index: number,
  fallbackCarrier: string | null
): FlightSegmentJson | null {
  const origin = (leg.originCode ?? "").trim().toUpperCase()
  const dest = (leg.destinationCode ?? "").trim().toUpperCase()
  const depDate = normalizeIsoDate(leg.departureDate)
  const carrier =
    normalizeAirlineCode(leg.carrierIata ?? leg.carrierName) ?? fallbackCarrier
  const rawFno = (leg.flightNumber ?? "").trim()
  const flightNumber = normalizeCanonicalFlightCodeToken(rawFno, carrier)
  if (
    !/^[A-Z]{3}$/.test(origin) ||
    !/^[A-Z]{3}$/.test(dest) ||
    !depDate ||
    !flightNumber
  ) {
    return null
  }
  return {
    leg: leg.leg ?? index + 1,
    carrierIata: carrier ?? extractCarrierFromFlightNo(flightNumber),
    flightNumber,
    originCode: origin,
    destinationCode: dest,
    departureDate: depDate,
    departureTime: leg.departureTime?.trim() || null,
    arrivalDate: normalizeIsoDate(leg.arrivalDate),
    arrivalTime: leg.arrivalTime?.trim() || null,
    arrivesNextDay: Boolean(leg.arrivesNextDay),
    equipment: leg.equipment?.trim() || null,
  }
}

export function buildCanonicalFlightKey(input: {
  readonly airlineCode: string | null
  readonly originCode: string | null
  readonly arrivalAirportCode: string | null
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly outboundFlightNo: string | null
  readonly returnFlightNo: string | null
  readonly stopsCount: number
  readonly viaAirportCode: string | null
}): string | null {
  if (
    !input.airlineCode ||
    !input.originCode ||
    !input.arrivalAirportCode ||
    !input.departureDate ||
    !input.returnDate ||
    !input.outboundFlightNo
  ) {
    return null
  }
  const ob = normalizeCanonicalFlightCodeToken(
    input.outboundFlightNo,
    input.airlineCode
  )
  const ib = normalizeCanonicalFlightCodeToken(
    input.returnFlightNo ?? "",
    input.airlineCode
  )
  const stopTok = buildStopToken(input.stopsCount, input.viaAirportCode)
  return [
    input.airlineCode.toUpperCase(),
    input.originCode.toUpperCase(),
    input.arrivalAirportCode.toUpperCase(),
    input.departureDate,
    input.returnDate,
    ob,
    ib || "NA",
    stopTok,
  ].join(":")
}

export function buildCanonicalTicketKey(input: {
  readonly airlineCode: string
  readonly originCode: string
  readonly destinationCode: string
  readonly outboundDate: string
  readonly isRoundTrip: boolean
  readonly returnDate: string | null
  readonly outboundFlightNo: string
  readonly returnFlightNo: string | null
  readonly stopsCount: number
  readonly viaAirportCode: string | null
}): string {
  const ob = normalizeCanonicalFlightCodeToken(
    input.outboundFlightNo,
    input.airlineCode
  )
  const ib = input.isRoundTrip
    ? normalizeCanonicalFlightCodeToken(
        input.returnFlightNo ?? "",
        input.airlineCode
      ) || "NA"
    : "OW"
  const stopTok = buildStopToken(input.stopsCount, input.viaAirportCode)
  return [
    input.airlineCode.toUpperCase(),
    input.originCode.toUpperCase(),
    input.destinationCode.toUpperCase(),
    input.outboundDate,
    input.isRoundTrip ? (input.returnDate ?? "NA") : "OW",
    ob,
    ib,
    stopTok,
  ].join(":")
}

interface DerivedFlightMetrics {
  readonly originCode: string | null
  readonly destinationCode: string | null
  readonly arrivalAirportCode: string | null
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly outboundFlightNo: string | null
  readonly returnFlightNo: string | null
  readonly outboundDepTime: string | null
  readonly outboundArrTime: string | null
  readonly outboundArrivesNextDay: boolean
  readonly returnDepTime: string | null
  readonly returnArrTime: string | null
  readonly returnArrivesNextDay: boolean
  readonly isRoundTrip: boolean
  readonly stopsCount: number
  readonly viaAirportCode: string | null
  readonly isDirect: boolean
  readonly segmentsJson: FlightSegmentsJson | null
}

function deriveFlightMetrics(input: {
  readonly airlineCode: string | null
  readonly outboundLegs?: readonly RawVendorFlightLeg[] | null
  readonly returnLegs?: readonly RawVendorFlightLeg[] | null
  readonly originCode?: string | null
  readonly destinationCode?: string | null
  readonly arrivalAirportCode?: string | null
  readonly departureDate?: string | null
  readonly returnDate?: string | null
  readonly outboundFlightNo?: string | null
  readonly returnFlightNo?: string | null
  readonly outboundDepTime?: string | null
  readonly outboundArrTime?: string | null
  readonly outboundArrivesNextDay?: boolean | null
  readonly returnDepTime?: string | null
  readonly returnArrTime?: string | null
  readonly returnArrivesNextDay?: boolean | null
  readonly isRoundTrip?: boolean | null
  readonly stopsCount?: number | null
  readonly viaAirportCode?: string | null
}): DerivedFlightMetrics {
  const obSegs = (input.outboundLegs ?? [])
    .map((leg, idx) => toNormalizedSegment(leg, idx, input.airlineCode))
    .filter((s): s is FlightSegmentJson => s !== null)
  const retSegs = (input.returnLegs ?? [])
    .map((leg, idx) => toNormalizedSegment(leg, idx, input.airlineCode))
    .filter((s): s is FlightSegmentJson => s !== null)

  const hasLegData = obSegs.length > 0 || retSegs.length > 0
  const firstOb = obSegs[0] ?? null
  const lastOb = obSegs.length > 0 ? obSegs[obSegs.length - 1]! : null
  const firstRet = retSegs[0] ?? null
  const lastRet = retSegs.length > 0 ? retSegs[retSegs.length - 1]! : null

  const originCode =
    firstOb?.originCode ?? (input.originCode?.trim().toUpperCase() || null)
  const destinationCode =
    lastOb?.destinationCode ??
    (input.destinationCode?.trim().toUpperCase() ||
      input.arrivalAirportCode?.trim().toUpperCase() ||
      null)
  const arrivalAirportCode =
    lastOb?.destinationCode ??
    (input.arrivalAirportCode?.trim().toUpperCase() || destinationCode)

  const departureDate =
    firstOb?.departureDate ?? normalizeIsoDate(input.departureDate)

  // `P-31`: Derive round-trip truth strictly from return legs returning to origin
  const returnsToOrigin =
    firstRet !== null &&
    lastRet !== null &&
    originCode !== null &&
    lastRet.destinationCode === originCode
  const isRoundTrip = hasLegData
    ? retSegs.length > 0 && (returnsToOrigin || input.isRoundTrip !== false)
    : Boolean(input.isRoundTrip && normalizeIsoDate(input.returnDate))

  const returnDate = isRoundTrip
    ? (firstRet?.departureDate ?? normalizeIsoDate(input.returnDate))
    : null

  const outboundFlightNo =
    obSegs.length > 0
      ? normalizeCanonicalFlightCodeToken(
          obSegs.map((s) => s.flightNumber).join("+"),
          input.airlineCode
        )
      : normalizeCanonicalFlightCodeToken(
          input.outboundFlightNo ?? "",
          input.airlineCode
        ) || null

  const returnFlightNo = isRoundTrip
    ? retSegs.length > 0
      ? normalizeCanonicalFlightCodeToken(
          retSegs.map((s) => s.flightNumber).join("+"),
          input.airlineCode
        )
      : normalizeCanonicalFlightCodeToken(
          input.returnFlightNo ?? "",
          input.airlineCode
        ) || null
    : null

  const obStops = Math.max(0, obSegs.length - 1)
  const retStops = Math.max(0, retSegs.length - 1)
  const derivedStops = hasLegData
    ? Math.min(3, Math.max(obStops, retStops))
    : Math.min(3, Math.max(0, input.stopsCount ?? 0))

  const viaAirportCode = hasLegData
    ? obSegs.length > 1
      ? obSegs[0]!.destinationCode
      : retSegs.length > 1
        ? retSegs[0]!.destinationCode
        : null
    : derivedStops > 0
      ? input.viaAirportCode?.trim().toUpperCase() || null
      : null

  return {
    originCode,
    destinationCode,
    arrivalAirportCode,
    departureDate,
    returnDate,
    outboundFlightNo,
    returnFlightNo,
    outboundDepTime:
      firstOb?.departureTime ?? (input.outboundDepTime?.trim() || null),
    outboundArrTime:
      lastOb?.arrivalTime ?? (input.outboundArrTime?.trim() || null),
    outboundArrivesNextDay:
      lastOb?.arrivesNextDay ?? Boolean(input.outboundArrivesNextDay),
    returnDepTime: isRoundTrip
      ? (firstRet?.departureTime ?? (input.returnDepTime?.trim() || null))
      : null,
    returnArrTime: isRoundTrip
      ? (lastRet?.arrivalTime ?? (input.returnArrTime?.trim() || null))
      : null,
    returnArrivesNextDay: isRoundTrip
      ? (lastRet?.arrivesNextDay ?? Boolean(input.returnArrivesNextDay))
      : false,
    isRoundTrip,
    stopsCount: derivedStops,
    viaAirportCode,
    isDirect: derivedStops === 0,
    segmentsJson: hasLegData ? { outbound: obSegs, return: retSegs } : null,
  }
}

function checkCommonRowRejects(
  adapter: VendorAdapter,
  row: {
    readonly gmsId?: number | string | null
    readonly internalStatus?: string | null
    readonly mongoId?: string | null
  },
  warnings: string[]
): QuarantineResult<never> | null {
  if (
    adapter === "mct_mcp" &&
    row.gmsId !== null &&
    row.gmsId !== undefined &&
    String(row.gmsId).trim() !== ""
  ) {
    return {
      ok: false,
      code: "MCT_GMS_RESOLD",
      reason: `MCT row rejected: gms_id=${String(row.gmsId)} is a GMS resale (must be null, P-25).`,
      warnings,
    }
  }
  if (
    typeof row.internalStatus === "string" &&
    row.internalStatus.trim().toLowerCase() === "private"
  ) {
    return {
      ok: false,
      code: "PRIVATE_OR_FORBIDDEN_ROW",
      reason: "Private internal vendor block must never be ingested (P-37).",
      warnings,
    }
  }
  if (row.mongoId !== undefined && row.mongoId !== null) {
    if (!isValidMongoObjectId(row.mongoId)) {
      return {
        ok: false,
        code: "INVALID_MONGO_OBJECT_ID",
        reason: `Invalid MongoDB ObjectId "${row.mongoId}" rejected before API detail lookup (P-36).`,
        warnings,
      }
    }
  }
  return null
}

function sanitizePackageTierPrice(
  rawPrice: number | null | undefined,
  label: string,
  warnings: string[],
  options?: { readonly isCwb?: boolean }
): number | null {
  if (rawPrice === null || rawPrice === undefined) return null
  if (!Number.isFinite(rawPrice)) return null
  if (rawPrice <= 0) {
    return rawPrice === 0 ? 0 : null
  }
  const rounded = Math.round(rawPrice)
  if (options?.isCwb && rounded > MAX_VALID_CWB_PKR) {
    warnings.push(
      `CWB typo ${rounded} PKR exceeds ${MAX_VALID_CWB_PKR} cap; coerced to null.`
    )
    return null
  }
  if (rounded < MIN_VALID_PKR_PRICE) {
    warnings.push(
      `${label} price ${rounded} PKR is below ${MIN_VALID_PKR_PRICE} sentinel floor (P-10/P-11); coerced to null.`
    )
    return null
  }
  return rounded
}

// ==========================================
// 6 NORMALIZER-QUARANTINE PIPELINES (`AC-2`)
// ==========================================

export function normalizeAndQuarantineFlightGroup(
  rawInput: RawVendorFlightGroup,
  nowMs = Date.now()
): QuarantineResult<NormalizedFlightGroup> {
  const warnings: string[] = []
  const raw = stripBolaAndLeakedInternals(rawInput)
  const commonReject = checkCommonRowRejects(raw.adapter, raw, warnings)
  if (commonReject) return commonReject

  const ref = raw.vendorExternalRef?.trim()
  if (!ref) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Missing vendorExternalRef on flight group.",
      warnings,
    }
  }

  if (raw.videoUrl && sanitizeVideoUrl(raw.videoUrl) === null) {
    warnings.push("Stripped broken placeholder video URL.")
  }

  const packageMode = raw.packageMode ?? "with_flight"
  const todayPkt = getPktDateIso(nowMs)
  const minUmrahDeparture = addCalendarDaysIso(todayPkt, 2)

  if (packageMode === "land_only") {
    return {
      ok: true,
      warnings,
      value: {
        adapter: raw.adapter,
        vendorExternalRef: ref,
        upstreamSource: raw.upstreamSource?.trim().toLowerCase() || null,
        canonicalFlightKey: null,
        packageMode: "land_only",
        airlineCode: null,
        airlineNameSnapshot: null,
        originCode: null,
        arrivalAirportCode: null,
        departureDate: null,
        returnDate: null,
        durationDays: raw.durationDays ?? null,
        outboundFlightNo: null,
        outboundDepTime: null,
        outboundArrTime: null,
        outboundArrivesNextDay: false,
        returnFlightNo: null,
        returnDepTime: null,
        returnArrTime: null,
        returnArrivesNextDay: false,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        segmentsJson: null,
        outboundBaggageKg: null,
        returnBaggageKg: null,
        handCarryKg: null,
        baggageLabel: null,
        inFlightMealIncluded: null,
        totalSeats: Math.max(0, Math.round(raw.totalSeats ?? 0)),
        vendorAvailableSeats:
          typeof raw.vendorAvailableSeats === "number"
            ? Math.max(0, Math.round(raw.vendorAvailableSeats))
            : null,
        seatsPlus: Boolean(raw.seatsPlus),
      },
    }
  }

  const labeledAirlineCode = normalizeAirlineCode(
    raw.airlineCode ?? raw.airlineName
  )
  const metrics = deriveFlightMetrics({
    airlineCode: labeledAirlineCode,
    outboundLegs: raw.outboundLegs,
    returnLegs: raw.returnLegs,
    originCode: raw.originCode,
    arrivalAirportCode: raw.arrivalAirportCode,
    departureDate: raw.departureDate,
    returnDate: raw.returnDate,
    outboundFlightNo: raw.outboundFlightNo,
    returnFlightNo: raw.returnFlightNo,
    outboundDepTime: raw.outboundDepTime,
    outboundArrTime: raw.outboundArrTime,
    outboundArrivesNextDay: raw.outboundArrivesNextDay,
    returnDepTime: raw.returnDepTime,
    returnArrTime: raw.returnArrTime,
    returnArrivesNextDay: raw.returnArrivesNextDay,
    isRoundTrip: true,
    stopsCount: raw.stopsCount,
    viaAirportCode: raw.viaAirportCode,
  })

  const flightPrefixCarrier = extractCarrierFromFlightNo(
    metrics.outboundFlightNo
  )
  if (
    labeledAirlineCode &&
    flightPrefixCarrier &&
    labeledAirlineCode !== flightPrefixCarrier
  ) {
    return {
      ok: false,
      code: "CARRIER_PREFIX_MISMATCH",
      reason: `Carrier "${labeledAirlineCode}" disagrees with flight prefix "${flightPrefixCarrier}" (${metrics.outboundFlightNo}, P-05).`,
      warnings,
    }
  }

  const effectiveAirlineCode = labeledAirlineCode ?? flightPrefixCarrier
  if (!metrics.departureDate || !metrics.returnDate) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "with_flight group requires valid departureDate and returnDate.",
      warnings,
    }
  }
  if (metrics.departureDate < todayPkt) {
    return {
      ok: false,
      code: "PAST_DEPARTURE_DATE",
      reason: `Departure ${metrics.departureDate} is before PKT today ${todayPkt}.`,
      warnings,
    }
  }
  if (metrics.departureDate < minUmrahDeparture) {
    return {
      ok: false,
      code: "TOO_SOON_DEPARTURE",
      reason: `Umrah departure ${metrics.departureDate} is < 2 PKT days from ${todayPkt}.`,
      warnings,
    }
  }
  if (metrics.returnDate <= metrics.departureDate) {
    return {
      ok: false,
      code: "INVERTED_DATES",
      reason: `Return ${metrics.returnDate} must be after departure ${metrics.departureDate} (SAER 3797).`,
      warnings,
    }
  }

  const calendarSpanDays = diffCalendarDaysIso(
    metrics.departureDate,
    metrics.returnDate
  )
  const durationDays =
    typeof raw.durationDays === "number" && raw.durationDays >= 1
      ? Math.round(raw.durationDays)
      : Math.max(1, calendarSpanDays)

  const bag = normalizeBaggageAllowance(raw.baggageRaw, {
    outboundLegs: raw.outboundLegs,
    returnLegs: raw.returnLegs,
    outboundBaggageKg: raw.outboundBaggageKg,
    returnBaggageKg: raw.returnBaggageKg,
    handCarryKg: raw.handCarryKg,
  })
  const inFlightMealIncluded =
    raw.adapter === "mct_mcp" || raw.adapter === "travelsnetwork_gds"
      ? null
      : parseOptionalMealBoolean(raw.inFlightMealIncluded)

  const canonicalFlightKey = buildCanonicalFlightKey({
    airlineCode: effectiveAirlineCode,
    originCode: metrics.originCode,
    arrivalAirportCode: metrics.arrivalAirportCode,
    departureDate: metrics.departureDate,
    returnDate: metrics.returnDate,
    outboundFlightNo: metrics.outboundFlightNo,
    returnFlightNo: metrics.returnFlightNo,
    stopsCount: metrics.stopsCount,
    viaAirportCode: metrics.viaAirportCode,
  })

  return {
    ok: true,
    warnings,
    value: {
      adapter: raw.adapter,
      vendorExternalRef: ref,
      upstreamSource: raw.upstreamSource?.trim().toLowerCase() || null,
      canonicalFlightKey,
      packageMode: "with_flight",
      airlineCode: effectiveAirlineCode,
      airlineNameSnapshot: resolveAirlineName(
        effectiveAirlineCode,
        raw.airlineName
      ),
      originCode: metrics.originCode,
      arrivalAirportCode: metrics.arrivalAirportCode,
      departureDate: metrics.departureDate,
      returnDate: metrics.returnDate,
      durationDays,
      outboundFlightNo: metrics.outboundFlightNo,
      outboundDepTime: metrics.outboundDepTime,
      outboundArrTime: metrics.outboundArrTime,
      outboundArrivesNextDay: metrics.outboundArrivesNextDay,
      returnFlightNo: metrics.returnFlightNo,
      returnDepTime: metrics.returnDepTime,
      returnArrTime: metrics.returnArrTime,
      returnArrivesNextDay: metrics.returnArrivesNextDay,
      isDirect: metrics.isDirect,
      stopsCount: metrics.stopsCount,
      viaAirportCode: metrics.viaAirportCode,
      segmentsJson: metrics.segmentsJson,
      outboundBaggageKg: bag.outboundBaggageKg,
      returnBaggageKg: bag.returnBaggageKg,
      handCarryKg: bag.handCarryKg,
      baggageLabel: bag.baggageAllowance,
      inFlightMealIncluded,
      totalSeats: Math.max(0, Math.round(raw.totalSeats ?? 0)),
      vendorAvailableSeats:
        typeof raw.vendorAvailableSeats === "number"
          ? Math.max(0, Math.round(raw.vendorAvailableSeats))
          : null,
      seatsPlus: Boolean(raw.seatsPlus),
    },
  }
}

export function normalizeAndQuarantinePackageOption(
  rawInput: RawVendorPackageOption,
  nowMs = Date.now()
): QuarantineResult<NormalizedPackageOption> {
  const warnings: string[] = []
  const raw = stripBolaAndLeakedInternals(rawInput)
  const commonReject = checkCommonRowRejects(raw.adapter, raw, warnings)
  if (commonReject) return commonReject

  const ref = raw.vendorExternalRef?.trim()
  if (!ref || !raw.title?.trim()) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Package option requires vendorExternalRef and title.",
      warnings,
    }
  }

  const packageMode = raw.packageMode ?? "with_flight"
  const depIso = normalizeIsoDate(raw.departureDate)
  const retIso = normalizeIsoDate(raw.returnDate)
  const todayPkt = getPktDateIso(nowMs)
  const minUmrahDeparture = addCalendarDaysIso(todayPkt, 2)

  if (packageMode === "with_flight" && depIso) {
    if (depIso < todayPkt) {
      return {
        ok: false,
        code: "PAST_DEPARTURE_DATE",
        reason: `Package departure ${depIso} is in the past (PKT ${todayPkt}).`,
        warnings,
      }
    }
    if (depIso < minUmrahDeparture) {
      return {
        ok: false,
        code: "TOO_SOON_DEPARTURE",
        reason: `Package departure ${depIso} is < 2 PKT days from ${todayPkt}.`,
        warnings,
      }
    }
  }

  if (depIso && retIso && retIso <= depIso) {
    return {
      ok: false,
      code: "INVERTED_DATES",
      reason: `Package return ${retIso} must be after departure ${depIso}.`,
      warnings,
    }
  }

  if (!Array.isArray(raw.stayLegs) || raw.stayLegs.length === 0) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Package option requires at least one stay leg.",
      warnings,
    }
  }

  const scrubRe = getCanonicalVendorNameScrubRegex()
  const normalizedLegs: NormalizedStayLeg[] = []
  let totalMakkahNights = 0
  let totalMadinahNights = 0

  for (let idx = 0; idx < raw.stayLegs.length; idx += 1) {
    const leg = raw.stayLegs[idx]!
    if (isSyntheticOrQaHotelName(leg.hotelName)) {
      return {
        ok: false,
        code: "SYNTHETIC_HOTEL_NAME",
        reason: `Synthetic/QA hotel name "${leg.hotelName}" quarantined.`,
        warnings,
      }
    }
    if (!Number.isFinite(leg.nights) || leg.nights <= 0) {
      return {
        ok: false,
        code: "STAY_NIGHTS_SPAN_MISMATCH",
        reason: `Stay leg "${leg.hotelName}" has invalid nights=${String(leg.nights)}.`,
        warnings,
      }
    }
    const nights = Math.round(leg.nights)
    const canonical = canonicalizeHotelName(leg.city, leg.hotelName)
    if (canonical.isPlaceholder) {
      return {
        ok: false,
        code: "SYNTHETIC_HOTEL_NAME",
        reason: `Placeholder hotel name "${leg.hotelName}" quarantined.`,
        warnings,
      }
    }

    const dist = sanitizeDistanceMeters(
      leg.distanceMeters ?? canonical.extractedDistanceMeters,
      leg.hotelName,
      warnings,
      Boolean(leg.isVerifiedHaramFront)
    )
    const isShuttle = detectShuttleByHotelNameOrFlag(
      leg.hotelName,
      leg.isShuttle,
      dist
    )
    const propertyGuarantee = detectPropertyGuarantee(
      raw.adapter,
      leg.hotelName,
      leg.orSimilar,
      leg.city
    )

    const checkIn = normalizeIsoDate(leg.checkInDate)
    const checkOut = normalizeIsoDate(leg.checkOutDate)
    if (checkIn && checkOut && checkOut <= checkIn) {
      return {
        ok: false,
        code: "INVERTED_DATES",
        reason: `Stay leg "${leg.hotelName}" checkOut ${checkOut} <= checkIn ${checkIn}.`,
        warnings,
      }
    }

    if (leg.city === "makkah") totalMakkahNights += nights
    if (leg.city === "madinah") totalMadinahNights += nights

    normalizedLegs.push({
      legOrder: leg.legOrder ?? idx + 1,
      city: leg.city,
      hotelNameSnapshot: canonical.displayName || leg.hotelName.trim(),
      canonicalHotelKey: canonical.canonicalKey,
      vendorHotelRef: leg.vendorHotelRef?.trim() || null,
      starsSnapshot:
        typeof leg.stars === "number" && leg.stars >= 1 && leg.stars <= 5
          ? Math.round(leg.stars)
          : null,
      distanceMetersSnapshot: dist,
      isShuttle,
      propertyGuarantee,
      nights,
      checkInDate: checkIn,
      checkOutDate: checkOut,
    })
  }

  const totalNights = totalMakkahNights + totalMadinahNights
  if (
    typeof raw.durationDays === "number" &&
    Number.isFinite(raw.durationDays) &&
    raw.durationDays >= 1
  ) {
    const durationNights = Math.round(raw.durationDays)
    if (Math.abs(totalNights - durationNights) > 2) {
      return {
        ok: false,
        code: "STAY_NIGHTS_SPAN_MISMATCH",
        reason: `Stay nights (${totalNights}) disagree with duration (${durationNights}d) by > 2 nights (P-06).`,
        warnings,
      }
    }
  }
  if (depIso && retIso) {
    const tripDays = diffCalendarDaysIso(depIso, retIso)
    if (Number.isFinite(tripDays) && Math.abs(tripDays - totalNights) > 2) {
      return {
        ok: false,
        code: "STAY_NIGHTS_SPAN_MISMATCH",
        reason: `Calendar span (${tripDays}d) disagrees with stay nights (${totalNights}N) by > 2 nights (P-20).`,
        warnings,
      }
    }
  }

  const rawSharingPkr = sanitizePackageTierPrice(
    raw.sharingPkr,
    "sharing",
    warnings
  )
  const rawQuintPkr = sanitizePackageTierPrice(raw.quintPkr, "quint", warnings)
  const rawQuadPkr = sanitizePackageTierPrice(raw.quadPkr, "quad", warnings)
  const rawTriplePkr = sanitizePackageTierPrice(
    raw.triplePkr,
    "triple",
    warnings
  )
  const rawDoublePkr = sanitizePackageTierPrice(
    raw.doublePkr,
    "double",
    warnings
  )
  const rawCwbPkr = sanitizePackageTierPrice(raw.cwbPkr, "cwb", warnings, {
    isCwb: true,
  })
  const rawInfantPkr = sanitizePackageTierPrice(
    raw.infantPkr,
    "infant",
    warnings
  )

  const adultTiers = [
    rawSharingPkr,
    rawQuintPkr,
    rawQuadPkr,
    rawTriplePkr,
    rawDoublePkr,
  ]
  const hasAnyPositiveAdultTier = adultTiers.some(
    (price) => price !== null && price >= MIN_VALID_PKR_PRICE
  )
  const hadRawPositiveBelowMin = [
    raw.sharingPkr,
    raw.quintPkr,
    raw.quadPkr,
    raw.triplePkr,
    raw.doublePkr,
  ].some(
    (p) =>
      typeof p === "number" &&
      Number.isFinite(p) &&
      p > 0 &&
      Math.round(p) < MIN_VALID_PKR_PRICE
  )
  if (!hasAnyPositiveAdultTier && hadRawPositiveBelowMin) {
    return {
      ok: false,
      code: "PRICE_BELOW_MIN_5000",
      reason: `All positive adult tiers fell below ${MIN_VALID_PKR_PRICE} PKR sentinel floor (P-10).`,
      warnings,
    }
  }
  if (!hasAnyPositiveAdultTier && !adultTiers.some((price) => price === 0)) {
    return {
      ok: false,
      code: "ALL_TIERS_INVALID",
      reason: "Package option has no valid adult pricing tiers.",
      warnings,
    }
  }

  const inclusions = resolvePackageInclusions(raw.adapter, raw)
  const cleanTitle = decodeHotelHtmlEntities(raw.title)
    .replace(scrubRe, " ")
    .replace(/\s{2,}/g, " ")
    .trim()

  const tier: UmrahOptionTier = raw.tier ?? "economy"
  const roomOccupancyRules: RoomOccupancyRules = {
    doubleMultiple: Math.max(1, raw.roomOccupancyRules?.doubleMultiple ?? 1),
    tripleMultiple: Math.max(1, raw.roomOccupancyRules?.tripleMultiple ?? 1),
    quadMultiple: Math.max(1, raw.roomOccupancyRules?.quadMultiple ?? 1),
    quintMultiple: Math.max(1, raw.roomOccupancyRules?.quintMultiple ?? 1),
  }

  return {
    ok: true,
    warnings,
    value: {
      adapter: raw.adapter,
      vendorExternalRef: ref,
      rawOptionRef: raw.rawOptionRef?.trim() || null,
      optionCode: raw.optionCode?.trim() || null,
      title: cleanTitle || raw.title.trim(),
      tier,
      upstreamSource: raw.upstreamSource?.trim().toLowerCase() || null,
      packageMode,
      comTypeFlag:
        typeof raw.comTypeFlag === "number" && Number.isFinite(raw.comTypeFlag)
          ? Math.round(raw.comTypeFlag)
          : null,
      totalMakkahNights,
      totalMadinahNights,
      hotelMealPlan: inclusions.hotelMealPlan,
      includesVisa: inclusions.includesVisa,
      includesTransport: inclusions.includesTransport,
      includesZiyarat: inclusions.includesZiyarat,
      includesZamzam: false,
      giftedInclusions: inclusions.giftedInclusions,
      inFlightMealIncluded: inclusions.inFlightMealIncluded,
      rawSharingPkr,
      rawQuintPkr,
      rawQuadPkr,
      rawTriplePkr,
      rawDoublePkr,
      rawCwbPkr,
      rawInfantPkr,
      stayLegs: normalizedLegs.sort((a, b) => a.legOrder - b.legOrder),
      roomOccupancyRules,
    },
  }
}

export function normalizeAndQuarantineGroupTicket(
  rawInput: RawVendorGroupTicket,
  nowMs = Date.now()
): QuarantineResult<NormalizedGroupTicket> {
  const warnings: string[] = []
  const raw = stripBolaAndLeakedInternals(rawInput)
  const commonReject = checkCommonRowRejects(raw.adapter, raw, warnings)
  if (commonReject) return commonReject

  const ref = raw.vendorExternalRef?.trim()
  if (!ref) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Group ticket requires vendorExternalRef.",
      warnings,
    }
  }

  if (
    typeof raw.adultPricePkr !== "number" ||
    !Number.isFinite(raw.adultPricePkr)
  ) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Group ticket requires finite adultPricePkr.",
      warnings,
    }
  }
  const adultPrice = Math.round(raw.adultPricePkr)
  if (adultPrice < MIN_VALID_PKR_PRICE) {
    return {
      ok: false,
      code: "PRICE_BELOW_MIN_5000",
      reason: `Ticket adult price ${adultPrice} PKR < ${MIN_VALID_PKR_PRICE} sentinel floor (P-10).`,
      warnings,
    }
  }

  const labeledAirlineCode = normalizeAirlineCode(
    raw.airlineCode ?? raw.airlineName
  )
  const metrics = deriveFlightMetrics({
    airlineCode: labeledAirlineCode,
    outboundLegs: raw.outboundLegs,
    returnLegs: raw.returnLegs,
    originCode: raw.originCode,
    destinationCode: raw.destinationCode,
    departureDate: raw.outboundDate,
    returnDate: raw.returnDate,
    outboundFlightNo: raw.outboundFlightNo,
    returnFlightNo: raw.returnFlightNo,
    outboundDepTime: raw.outboundDepTime,
    outboundArrTime: raw.outboundArrTime,
    outboundArrivesNextDay: raw.outboundArrivesNextDay,
    returnDepTime: raw.returnDepTime,
    returnArrTime: raw.returnArrTime,
    returnArrivesNextDay: raw.returnArrivesNextDay,
    isRoundTrip: raw.isRoundTrip,
  })

  const flightPrefixCarrier = extractCarrierFromFlightNo(
    metrics.outboundFlightNo
  )
  if (
    labeledAirlineCode &&
    flightPrefixCarrier &&
    labeledAirlineCode !== flightPrefixCarrier
  ) {
    return {
      ok: false,
      code: "CARRIER_PREFIX_MISMATCH",
      reason: `Ticket carrier "${labeledAirlineCode}" disagrees with flight prefix "${flightPrefixCarrier}" (${metrics.outboundFlightNo}, P-05).`,
      warnings,
    }
  }

  const airlineCode = labeledAirlineCode ?? flightPrefixCarrier
  if (
    !airlineCode ||
    !metrics.originCode ||
    !metrics.destinationCode ||
    !metrics.outboundFlightNo ||
    !metrics.departureDate
  ) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason:
        "Group ticket requires airlineCode, originCode, destinationCode, outboundFlightNo, and outboundDate.",
      warnings,
    }
  }

  const todayPkt = getPktDateIso(nowMs)
  if (metrics.departureDate < todayPkt) {
    return {
      ok: false,
      code: "PAST_DEPARTURE_DATE",
      reason: `Ticket departure ${metrics.departureDate} is before PKT today ${todayPkt}.`,
      warnings,
    }
  }
  if (metrics.isRoundTrip) {
    if (!metrics.returnDate || metrics.returnDate <= metrics.departureDate) {
      return {
        ok: false,
        code: "INVERTED_DATES",
        reason: `Round-trip ticket returnDate ${String(metrics.returnDate)} must be after ${metrics.departureDate}.`,
        warnings,
      }
    }
  }

  // `P-11` Al-Saboor 1 PKR sentinel -> null; `P-16` Amaar child > adult -> clamp
  let childPrice = sanitizePackageTierPrice(
    raw.childPricePkr,
    "child",
    warnings
  )
  if (childPrice === 0) childPrice = null
  if (childPrice !== null && childPrice > adultPrice) {
    warnings.push(
      `Child ticket price ${childPrice} PKR > adult ${adultPrice} PKR; clamped to adult (P-16).`
    )
    childPrice = adultPrice
  }

  let infantPrice = sanitizePackageTierPrice(
    raw.infantPricePkr,
    "infant",
    warnings
  )
  // MCT direct ticket UI hardcodes 0 PKR infant bug -> treat as `null` ("On Request")
  if (infantPrice === 0) {
    infantPrice = null
  }
  const infantPolicy: InfantPolicy =
    raw.allowsInfants === false
      ? "not_allowed"
      : infantPrice !== null
        ? "priced"
        : "on_call"

  const bag = normalizeBaggageAllowance(raw.baggageRaw, {
    outboundLegs: raw.outboundLegs,
    returnLegs: raw.returnLegs,
    outboundBaggageKg: raw.outboundBaggageKg,
    returnBaggageKg: raw.returnBaggageKg,
    handCarryKg: raw.handCarryKg,
  })
  const sector = metrics.isRoundTrip
    ? `${metrics.originCode}-${metrics.destinationCode}-${metrics.originCode}`
    : `${metrics.originCode}-${metrics.destinationCode}`

  const canonicalTicketKey = buildCanonicalTicketKey({
    airlineCode,
    originCode: metrics.originCode,
    destinationCode: metrics.destinationCode,
    outboundDate: metrics.departureDate,
    isRoundTrip: metrics.isRoundTrip,
    returnDate: metrics.returnDate,
    outboundFlightNo: metrics.outboundFlightNo,
    returnFlightNo: metrics.returnFlightNo,
    stopsCount: metrics.stopsCount,
    viaAirportCode: metrics.viaAirportCode,
  })

  return {
    ok: true,
    warnings,
    value: {
      adapter: raw.adapter,
      vendorExternalRef: ref,
      ticketCode: raw.ticketCode?.trim() || null,
      category: raw.category ?? "umrah",
      upstreamSource: raw.upstreamSource?.trim().toLowerCase() || null,
      canonicalTicketKey,
      isRoundTrip: metrics.isRoundTrip,
      airlineCode,
      airlineNameSnapshot:
        resolveAirlineName(airlineCode, raw.airlineName) ?? airlineCode,
      originCode: metrics.originCode,
      destinationCode: metrics.destinationCode,
      sector,
      outboundFlightNo: metrics.outboundFlightNo,
      outboundDate: metrics.departureDate,
      outboundDepTime: metrics.outboundDepTime,
      outboundArrTime: metrics.outboundArrTime,
      outboundArrivesNextDay: metrics.outboundArrivesNextDay,
      returnFlightNo: metrics.returnFlightNo,
      returnDate: metrics.returnDate,
      returnDepTime: metrics.returnDepTime,
      returnArrTime: metrics.returnArrTime,
      returnArrivesNextDay: metrics.returnArrivesNextDay,
      isDirect: metrics.isDirect,
      stopsCount: metrics.stopsCount,
      viaAirportCode: metrics.viaAirportCode,
      segmentsJson: metrics.segmentsJson,
      baggageAllowance: bag.baggageAllowance,
      outboundBaggageKg: bag.outboundBaggageKg,
      returnBaggageKg: bag.returnBaggageKg,
      handCarryKg: bag.handCarryKg,
      mealIncluded:
        raw.adapter === "travelsnetwork_gds"
          ? null
          : parseOptionalMealBoolean(raw.mealIncluded),
      allowsChildren: raw.allowsChildren ?? true,
      allowsInfants: raw.allowsInfants ?? true,
      infantPolicy,
      rawAdultPricePkr: adultPrice,
      rawChildPricePkr: childPrice,
      rawInfantPricePkr: infantPrice,
      totalSeats: Math.max(1, Math.round(raw.totalSeats ?? 1)),
      vendorAvailableSeats:
        typeof raw.vendorAvailableSeats === "number"
          ? Math.max(0, Math.round(raw.vendorAvailableSeats))
          : null,
      seatsPlus: Boolean(raw.seatsPlus),
      airlineValidationFlags: raw.airlineValidationFlags ?? null,
    },
  }
}

export function normalizeAndQuarantineHotelRateCard(
  rawInput: RawVendorHotelRateCard
): QuarantineResult<NormalizedHotelRateCard> {
  const warnings: string[] = []
  const raw = stripBolaAndLeakedInternals(rawInput)
  const ref = raw.vendorRateRef?.trim()
  if (!ref || !raw.hotelName?.trim()) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Hotel rate card requires vendorRateRef and hotelName.",
      warnings,
    }
  }
  if (isSyntheticOrQaHotelName(raw.hotelName)) {
    return {
      ok: false,
      code: "SYNTHETIC_HOTEL_NAME",
      reason: `Synthetic/QA hotel rate "${raw.hotelName}" quarantined.`,
      warnings,
    }
  }
  if (
    !Number.isFinite(raw.vendorPayableAmount) ||
    raw.vendorPayableAmount <= 0
  ) {
    return {
      ok: false,
      code: "ALL_TIERS_INVALID",
      reason: "Hotel rate card vendorPayableAmount must be positive.",
      warnings,
    }
  }
  if (raw.currency === "SAR" && raw.vendorPayableAmount > 15_000) {
    return {
      ok: false,
      code: "CURRENCY_ANOMALY",
      reason: `Suspicious SAR nightly hotel amount ${raw.vendorPayableAmount} (> 15,000 SAR) — likely PKR mislabeled as SAR.`,
      warnings,
    }
  }
  if (raw.currency === "PKR" && raw.vendorPayableAmount < 2_000) {
    return {
      ok: false,
      code: "CURRENCY_ANOMALY",
      reason: `Suspicious PKR nightly hotel amount ${raw.vendorPayableAmount} (< 2,000 PKR) — likely SAR mislabeled as PKR.`,
      warnings,
    }
  }

  const canonical = canonicalizeHotelName(raw.city, raw.hotelName)
  if (canonical.isPlaceholder) {
    return {
      ok: false,
      code: "SYNTHETIC_HOTEL_NAME",
      reason: `Placeholder hotel rate "${raw.hotelName}" quarantined.`,
      warnings,
    }
  }

  const propertyGuarantee = detectPropertyGuarantee(
    raw.adapter,
    raw.hotelName,
    raw.orSimilar,
    raw.city
  )
  const validFrom = normalizeIsoDate(raw.validFrom)
  const validUntil = normalizeIsoDate(raw.validUntil)
  const dateScope =
    raw.dateScope ?? (validFrom && validUntil ? "dated_slab" : "unbounded_base")
  if (dateScope === "dated_slab") {
    if (!validFrom || !validUntil) {
      return {
        ok: false,
        code: "MISSING_REQUIRED_FIELD",
        reason: "dated_slab hotel rate card requires validFrom and validUntil.",
        warnings,
      }
    }
    if (validUntil < validFrom) {
      return {
        ok: false,
        code: "INVERTED_DATES",
        reason: `Hotel rate validUntil ${validUntil} < validFrom ${validFrom}.`,
        warnings,
      }
    }
  }

  const dist = sanitizeDistanceMeters(
    raw.zoneDistanceMaxMeters ?? canonical.extractedDistanceMeters,
    raw.hotelName,
    warnings,
    Boolean(raw.isVerifiedHaramFront)
  )
  const taxMode: HotelTaxMode = raw.taxMode ?? "inclusive"
  const taxMultiplier =
    typeof raw.taxMultiplier === "number" &&
    Number.isFinite(raw.taxMultiplier) &&
    raw.taxMultiplier > 0
      ? raw.taxMultiplier
      : taxMode === "exclusive_ksa_vat_muni"
        ? 1.2075
        : 1

  const minOccupancy = Math.min(8, Math.max(1, Math.round(raw.minOccupancy ?? 1)))
  const maxOccupancy = Math.min(
    8,
    Math.max(minOccupancy, Math.round(raw.maxOccupancy ?? minOccupancy))
  )
  const weekdayMask =
    typeof raw.weekdayMask === "number" &&
    raw.weekdayMask >= 1 &&
    raw.weekdayMask <= 127
      ? Math.round(raw.weekdayMask)
      : 127

  return {
    ok: true,
    warnings,
    value: {
      adapter: raw.adapter,
      vendorRateRef: ref,
      city: raw.city,
      hotelName: canonical.displayName || raw.hotelName.trim(),
      canonicalHotelKey: canonical.canonicalKey,
      poolLabel:
        propertyGuarantee === "or_similar_pool"
          ? raw.poolLabel?.trim() || raw.hotelName.trim()
          : null,
      zoneDistanceMaxMeters: dist,
      isShuttle: detectShuttleByHotelNameOrFlag(
        raw.hotelName,
        raw.isShuttle,
        dist
      ),
      vendorRoomLabel: raw.vendorRoomLabel?.trim() || null,
      roomKind: raw.roomKind,
      minOccupancy,
      maxOccupancy,
      pricingBasis: raw.pricingBasis,
      mealPlan: raw.mealPlan ?? "room_only",
      propertyGuarantee,
      currency: raw.currency,
      vendorPayableAmount: Number(raw.vendorPayableAmount.toFixed(2)),
      taxMode,
      taxMultiplier,
      vendorRoePkrPerSar:
        typeof raw.vendorRoePkrPerSar === "number" &&
        raw.vendorRoePkrPerSar > 0
          ? raw.vendorRoePkrPerSar
          : null,
      dateScope,
      validFrom: dateScope === "dated_slab" ? validFrom : null,
      validUntil: dateScope === "dated_slab" ? validUntil : null,
      weekdayMask,
      isPeakOverride: Boolean(raw.isPeakOverride),
    },
  }
}

export function normalizeAndQuarantineVisaRateCard(
  rawInput: RawVendorVisaRateCard
): QuarantineResult<NormalizedVisaRateCard> {
  const warnings: string[] = []
  const raw = stripBolaAndLeakedInternals(rawInput)
  const ref = raw.vendorRateRef?.trim()
  if (!ref) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason: "Visa rate card requires vendorRateRef.",
      warnings,
    }
  }
  if (
    typeof raw.label === "string" &&
    /\btesting\s+visa\b|\bqa\s+test\b/i.test(raw.label)
  ) {
    return {
      ok: false,
      code: "SYNTHETIC_HOTEL_NAME",
      reason: `QA placeholder visa "${raw.label}" quarantined.`,
      warnings,
    }
  }

  const maxAllowed =
    raw.currency === "SAR" ? MAX_VALID_VISA_SAR : MAX_VALID_VISA_PKR
  const amounts: Array<{ label: string; value: number | null | undefined }> = [
    { label: "adult", value: raw.adultPayable },
    { label: "child", value: raw.childPayable },
    { label: "infant", value: raw.infantPayable },
  ]
  for (const item of amounts) {
    if (item.value === null || item.value === undefined) continue
    if (!Number.isFinite(item.value) || item.value < 0) {
      return {
        ok: false,
        code: "ALL_TIERS_INVALID",
        reason: `Visa ${item.label} payable must be non-negative.`,
        warnings,
      }
    }
    if (item.value > maxAllowed) {
      return {
        ok: false,
        code: "VISA_PRICE_TYPO_CAP",
        reason: `Visa ${item.label} payable ${item.value} ${raw.currency} exceeds ${maxAllowed} ${raw.currency} typo cap (P-38).`,
        warnings,
      }
    }
  }

  const validFrom = normalizeIsoDate(raw.validFrom)
  const validUntil = normalizeIsoDate(raw.validUntil)
  const dateScope = raw.dateScope ?? "unbounded_base"
  if (dateScope === "dated_slab" && (!validFrom || !validUntil || validUntil < validFrom)) {
    return {
      ok: false,
      code: "INVERTED_DATES",
      reason: "dated_slab visa rate card requires validFrom <= validUntil.",
      warnings,
    }
  }

  return {
    ok: true,
    warnings,
    value: {
      adapter: raw.adapter,
      vendorRateRef: ref,
      visaBundleType: raw.visaBundleType ?? "visa_only",
      durationBand: raw.durationBand,
      currency: raw.currency,
      adultPayable: Number(raw.adultPayable.toFixed(2)),
      childPayable:
        raw.childPayable !== null && raw.childPayable !== undefined
          ? Number(raw.childPayable.toFixed(2))
          : null,
      infantPayable:
        raw.infantPayable !== null && raw.infantPayable !== undefined
          ? Number(raw.infantPayable.toFixed(2))
          : null,
      vendorRoePkrPerSar:
        typeof raw.vendorRoePkrPerSar === "number" &&
        raw.vendorRoePkrPerSar > 0
          ? raw.vendorRoePkrPerSar
          : null,
      retailStandalonePkr:
        typeof raw.retailStandalonePkr === "number" &&
        raw.retailStandalonePkr >= 0
          ? Math.round(raw.retailStandalonePkr)
          : null,
      dateScope,
      validFrom: dateScope === "dated_slab" ? validFrom : null,
      validUntil: dateScope === "dated_slab" ? validUntil : null,
      isPeakOverride: Boolean(raw.isPeakOverride),
    },
  }
}

export function normalizeAndQuarantineTransportRateCard(
  rawInput: RawVendorTransportRateCard
): QuarantineResult<NormalizedTransportRateCard> {
  const warnings: string[] = []
  const raw = stripBolaAndLeakedInternals(rawInput)
  const ref = raw.vendorRateRef?.trim()
  if (!ref || !raw.routeLabel?.trim() || !raw.vehicleLabel?.trim()) {
    return {
      ok: false,
      code: "MISSING_REQUIRED_FIELD",
      reason:
        "Transport rate card requires vendorRateRef, routeLabel, and vehicleLabel.",
      warnings,
    }
  }
  if (
    !Number.isFinite(raw.vendorPayableAmount) ||
    raw.vendorPayableAmount <= 0
  ) {
    return {
      ok: false,
      code: "ALL_TIERS_INVALID",
      reason: "Transport rate card vendorPayableAmount must be positive.",
      warnings,
    }
  }
  // UpSky mixed-currency `trate.php` trap (`PKR 25,000` labeled `SAR` or `SAR 350` labeled `PKR`)
  if (raw.currency === "SAR" && raw.vendorPayableAmount > 15_000) {
    return {
      ok: false,
      code: "CURRENCY_ANOMALY",
      reason: `Suspicious SAR transport amount ${raw.vendorPayableAmount} (> 15,000 SAR) — possible unflagged PKR mix.`,
      warnings,
    }
  }
  if (raw.currency === "PKR" && raw.vendorPayableAmount < 2_000) {
    return {
      ok: false,
      code: "CURRENCY_ANOMALY",
      reason: `Suspicious PKR transport amount ${raw.vendorPayableAmount} (< 2,000 PKR) — possible unflagged SAR mix.`,
      warnings,
    }
  }

  const routeText = raw.routeLabel.trim()
  let serviceKind = raw.serviceKind ?? "point_to_point"
  if (!raw.serviceKind) {
    if (/\b(?:ziy?arat|jurana|taif\s+visit|badar)\b/i.test(routeText)) {
      serviceKind = /\bvia\s+badar\b/i.test(routeText)
        ? "via_detour"
        : "ziyarat_tour"
    }
  }

  const validFrom = normalizeIsoDate(raw.validFrom)
  const validUntil = normalizeIsoDate(raw.validUntil)
  const dateScope = raw.dateScope ?? "unbounded_base"
  if (dateScope === "dated_slab" && (!validFrom || !validUntil || validUntil < validFrom)) {
    return {
      ok: false,
      code: "INVERTED_DATES",
      reason: "dated_slab transport rate card requires validFrom <= validUntil.",
      warnings,
    }
  }

  return {
    ok: true,
    warnings,
    value: {
      adapter: raw.adapter,
      vendorRateRef: ref,
      serviceKind,
      routeCode: raw.routeCode?.trim() || null,
      routeLabel: routeText,
      originCity: raw.originCity?.trim() || null,
      destinationCity: raw.destinationCity?.trim() || null,
      isDirected: raw.isDirected ?? true,
      vehicleLabel: raw.vehicleLabel.trim(),
      normalizedVehicleLabel: raw.vehicleLabel
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim(),
      bookingMode: raw.bookingMode ?? "private_vehicle",
      currency: raw.currency,
      vendorPayableAmount: Number(raw.vendorPayableAmount.toFixed(2)),
      vendorRoePkrPerSar:
        typeof raw.vendorRoePkrPerSar === "number" &&
        raw.vendorRoePkrPerSar > 0
          ? raw.vendorRoePkrPerSar
          : null,
      dateScope,
      validFrom: dateScope === "dated_slab" ? validFrom : null,
      validUntil: dateScope === "dated_slab" ? validUntil : null,
      isPeakOverride: Boolean(raw.isPeakOverride),
    },
  }
}

export { ISO_DATE_RE }
