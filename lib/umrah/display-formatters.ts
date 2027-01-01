import type { FlightSegmentsJson } from "@/db/schema/jsonb-parsers"
import {
  getEmbeddedArtVendorCodeRegex,
  getVendorBatchPrefixRegex,
  normalizeCanonicalFlightCodeToken,
} from "@/lib/domain/vendor-registry"

/**
 * Curated hospitality display formatters for public-facing hotel names,
 * airline names, and flight-group titles. Transforms noisy ALL-CAPS vendor
 * strings into calm, readable editorial presentation without altering
 * underlying slugs or canonical IDs.
 */

const ACRONYMS = new Set([
  "PIA",
  "KSA",
  "UAE",
  "VIP",
  "JED",
  "MED",
  "LHE",
  "KHI",
  "ISB",
  "MUX",
  "SKT",
  "PEW",
  "LYP",
  "UET",
  "RUH",
  "DMM",
  "DXB",
  "SHJ",
  "AUH",
  "DOH",
  "MCT",
  "ELQ",
  "HAS",
  "ABT",
  "RKT",
  "AAN",
  "FJR",
  "SLL",
  "OHS",
  "GWD",
  "SKZ",
  "BHV",
  "DGK",
  "RYK",
  "IST",
  "BHX",
  "EDI",
  "LHR",
  "MAN",
  "IHG",
  "JOD",
])

const LOWERCASE_PARTICLES = new Set([
  "of",
  "by",
  "in",
  "at",
  "and",
  "the",
  "for",
  "from",
  "to",
])

const BRAND_CASING_MAP: Record<string, string> = {
  flynas: "flynas",
  flydubai: "flydubai",
  flyadeal: "flyadeal",
  airsial: "AirSial",
  airblue: "Airblue",
  sereneair: "SereneAir",
  salamair: "SalamAir",
  movenpick: "Mövenpick",
  swissotel: "Swissôtel",
  "al-haram": "Al-Haram",
}

function smartTitleWord(word: string, index: number): string {
  if (!word) return word
  const cleanedKey = word.toLowerCase()
  if (BRAND_CASING_MAP[cleanedKey]) {
    return BRAND_CASING_MAP[cleanedKey]!
  }
  const upper = word.toUpperCase()
  if (ACRONYMS.has(upper) && word.length <= 4) {
    return upper
  }
  if (/^[0-9]+[a-z]*$/i.test(word)) {
    return word.toUpperCase()
  }
  if (index > 0 && LOWERCASE_PARTICLES.has(cleanedKey)) {
    return cleanedKey
  }
  if (word.includes("-")) {
    return word
      .split("-")
      .map((part, pIdx) => smartTitleWord(part, index === 0 && pIdx === 0 ? 0 : 1))
      .join("-")
  }
  return cleanedKey.charAt(0).toUpperCase() + cleanedKey.slice(1)
}

/**
 * Formats ALL-CAPS or inconsistent vendor hotel names into crisp Title Case
 * (e.g. `"HOTEL NUMBER ONE 3"` -> `"Hotel Number One 3"`, `"RETAJ AL MADINA"` -> `"Retaj Al Madina"`).
 */
export function formatHotelDisplayName(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").replace(/\s+/g, " ").trim()
  if (!trimmed) return ""

  // Preserve names that already have intentional mixed-case branding
  const lettersOnly = trimmed.replace(/[^A-Za-z]/g, "")
  const upperCount = (lettersOnly.match(/[A-Z]/g) ?? []).length
  const lowerCount = (lettersOnly.match(/[a-z]/g) ?? []).length
  const isAllCapsOrAllLower =
    lettersOnly.length >= 4 && (lowerCount === 0 || upperCount === 0)

  if (!isAllCapsOrAllLower) {
    return trimmed
  }

  return trimmed
    .split(" ")
    .map((word, idx) => smartTitleWord(word, idx))
    .join(" ")
}

/**
 * Normalizes airline names for concise card chips (e.g. `"Pakistan International Airlines (PIA)"` -> `"PIA"`
 * when `short = true`, or `"Saudia"` instead of `"Saudia (Saudi Arabian Airlines)"`).
 */
export function formatAirlineShortName(
  raw: string | null | undefined,
  iataCode?: string | null
): string {
  const name = (raw ?? "").trim()
  if (!name) return iataCode ? iataCode.toUpperCase() : "Airline TBA on ticket"
  if (/pakistan\s+international/i.test(name)) return "PIA"
  if (/saudi\s+arabian\s+airlines/i.test(name)) return "Saudia"
  return name.replace(/\s*\([^)]*\)\s*/g, "").trim() || name
}

const DISTANCE_NOT_SPECIFIED_RE = /^distance\s+not\s+specified$/i

/**
 * Filters internal `"Distance Not Specified"` sync sentinels out of public
 * hotel displays while preserving verified distances and landmarks.
 */
export function formatPublicHotelDistanceLabel(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw ?? "").trim()
  if (!trimmed || DISTANCE_NOT_SPECIFIED_RE.test(trimmed)) {
    return null
  }
  return trimmed
}

const PUBLIC_CITY_TITLE_CASING_MAP: Readonly<Record<string, string>> = {
  lahore: "Lahore",
  karachi: "Karachi",
  islamabad: "Islamabad",
  rawalpindi: "Rawalpindi",
  multan: "Multan",
  sialkot: "Sialkot",
  peshawar: "Peshawar",
  faisalabad: "Faisalabad",
  quetta: "Quetta",
  makkah: "Makkah",
  madinah: "Madinah",
  medina: "Madinah",
  jeddah: "Jeddah",
  riyadh: "Riyadh",
  dammam: "Dammam",
  taif: "Taif",
}

const PUBLIC_CITY_LOWER_RE =
  /\b(lahore|karachi|islamabad|rawalpindi|multan|sialkot|peshawar|faisalabad|quetta|makkah|madinah|medina|jeddah|riyadh|dammam|taif)\b/gi

/**
 * Normalizes lowercase vendor city names inside public package headlines
 * (e.g., `"14 Days Umrah Package Economy From lahore"` -> `"14 Days Umrah Package Economy From Lahore"`).
 */
export function normalizePublicCityCasing(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  return trimmed.replace(PUBLIC_CITY_LOWER_RE, (match) => {
    // Preserve deliberate ALL-CAPS tokens only if whole title is not lowercase;
    // for mixed/lowercase vendor tokens like "lahore" or "karachi", always title-case.
    return PUBLIC_CITY_TITLE_CASING_MAP[match.toLowerCase()] ?? match
  })
}

/**
 * Cleans verbose vendor-generated package titles like
 * `"21 Days Umrah Package from Lahore (Pakistan International Airlines PK 759)"`
 * into refined editorial card titles (`"21 Days Umrah from Lahore"`).
 */
export function formatPublicUmrahTitle(options: {
  title: string
  durationDays: number
  gatewayCityName?: string | null
  packageMode?: string | null
}): string {
  const raw = normalizePublicCityCasing(
    options.title.replace(/\s+/g, " ").trim()
  )
  // Strip verbose parenthetical airline + flight number suffixes since the card displays the real airline logo + flight code directly
  const stripped = raw
    .replace(
      /\s*\((?:[^)]*\b(?:airlines?|airways?|airblue|airsial|serene|flynas|flydubai|flyadeal|jinnah|salamair|jazeera|saudia|pia)\b[^)]*|\s*[A-Z0-9]{2}\s*-?\s*\d{2,4}\s*)\)\s*$/i,
      ""
    )
    .trim()

  if (stripped && stripped.length <= 54) {
    return stripped
  }

  const city = options.gatewayCityName?.trim()
  if (options.packageMode === "land_only") {
    return `${options.durationDays} Days Land-Only Umrah`
  }
  return city
    ? `${options.durationDays} Days Umrah from ${normalizePublicCityCasing(city)}`
    : `${options.durationDays} Days Umrah Package`
}

const VENDOR_BATCH_PREFIX_RE = getVendorBatchPrefixRegex()
const EMBEDDED_ART_VENDOR_CODE_RE = getEmbeddedArtVendorCodeRegex()
const TRAILING_HEX_HASH_RE = /-([A-F0-9]{6,12})$/i
const PORTAL_SEGMENT_RE = /(?:^|-)PORTAL(?:-|$)/i

/**
 * Replaces leading vendor batch/reference prefixes generated from `VENDOR_REGISTRY`
 * with the agency-neutral `"ART-"` prefix for public DTOs, and collapses legacy
 * `"ART-<VENDOR>-..."` or `"-PORTAL-"` leaks into neutral `"ART-UF-<HASH>"` codes.
 */
export function maskPublicVendorCode(code: string | null | undefined): string {
  const trimmed = (code ?? "").trim()
  if (!trimmed) return ""
  const alreadyArtPrefixed = /^ART-/i.test(trimmed)
  let masked = trimmed.replace(VENDOR_BATCH_PREFIX_RE, "ART-")
  const hasEmbeddedVendor =
    alreadyArtPrefixed && EMBEDDED_ART_VENDOR_CODE_RE.test(masked)
  const hasPortalSegment = PORTAL_SEGMENT_RE.test(masked)
  if (hasEmbeddedVendor || hasPortalSegment) {
    const trailingHash = TRAILING_HEX_HASH_RE.exec(masked)?.[1]
    if (trailingHash) {
      return `ART-UF-${trailingHash.toUpperCase()}`
    }
    if (hasEmbeddedVendor) {
      masked = masked.replace(EMBEDDED_ART_VENDOR_CODE_RE, "ART-")
    }
    if (PORTAL_SEGMENT_RE.test(masked)) {
      masked = masked
        .replace(/-?PORTAL-?/gi, "-")
        .replace(/-{2,}/g, "-")
        .replace(/-+$/g, "")
    }
  }
  return masked
}

/**
 * Normalizes single-leg and multi-leg carrier flight numbers into a canonical
 * deduplication key by uppercasing, stripping spaces/hyphens, collapsing leading
 * zeros, prepending `airlineIataCode` to bare numeric legs, and joining multi-leg
 * chains with `"+"` (e.g., `"739"` + `"SV"` -> `"SV739"`, `"FZ 392 / FZ 0827"` -> `"FZ392+FZ827"`).
 */
export function normalizeFlightNumberKey(
  raw: string | null | undefined,
  airlineIataCode?: string | null
): string {
  return normalizeCanonicalFlightCodeToken(raw, airlineIataCode)
}

/**
 * Formats an honest sector string preserving 1-Stop transit hubs (`FLOW-19`),
 * e.g. `ISB -> MCT -> RUH` (`ISB-MCT-RUH`), never stripping intermediate stops.
 */
export function buildHonestFlightSector(input: {
  explicitSector?: string | null
  fallbackSector?: string | null
  gatewayCode?: string | null
  originCode?: string | null
  arrivalAirportCode?: string | null
  destinationCode?: string | null
  viaAirportCode?: string | null
  stopsCount?: number | null
  isDirect?: boolean | null
  isRoundTrip?: boolean | null
  segments?: FlightSegmentsJson | null
}): string | null {
  const origin =
    (input.gatewayCode ?? input.originCode)?.trim().toUpperCase() || null
  const dest =
    (input.arrivalAirportCode ?? input.destinationCode)?.trim().toUpperCase() ||
    null
  const isConnecting =
    input.isDirect === false || (input.stopsCount ?? 0) > 0
  const via = isConnecting
    ? input.viaAirportCode?.trim().toUpperCase() || null
    : null
  const cleanExplicit =
    (input.explicitSector ?? input.fallbackSector)?.trim() || null

  const outSegs = input.segments?.outbound ?? []
  if (outSegs.length > 0) {
    const outChain: string[] = [outSegs[0]!.originCode]
    for (const seg of outSegs) {
      if (outChain[outChain.length - 1] !== seg.destinationCode) {
        outChain.push(seg.destinationCode)
      }
    }
    const retSegs = input.segments?.return ?? []
    if (retSegs.length > 0) {
      for (const seg of retSegs) {
        if (outChain[outChain.length - 1] !== seg.originCode) {
          outChain.push(seg.originCode)
        }
        if (outChain[outChain.length - 1] !== seg.destinationCode) {
          outChain.push(seg.destinationCode)
        }
      }
      return outChain.join("-")
    }
    if (input.isRoundTrip && outChain.length >= 2) {
      return [...outChain, ...outChain.slice(0, -1).reverse()].join("-")
    }
    return outChain.join("-")
  }

  // Never trust a stripped explicit/fallback sector (e.g. "LHE-JED") when a connecting
  // flight has a known transit hub (`viaAirportCode`) missing from the raw string.
  if (
    cleanExplicit &&
    (!via || cleanExplicit.toUpperCase().includes(via))
  ) {
    return cleanExplicit
  }

  if (!origin || !dest) return cleanExplicit

  if (via && via !== origin && via !== dest) {
    return input.isRoundTrip
      ? `${origin}-${via}-${dest}-${via}-${origin}`
      : `${origin}-${via}-${dest}`
  }
  return input.isRoundTrip ? `${origin}-${dest}-${origin}` : `${origin}-${dest}`
}

export interface TicketOfferBackupCandidate {
  readonly ticketId: string
  readonly ticketCode: string | null
  readonly seatsRemaining: number
  readonly totalSeats: number
  readonly adultPricePkr: number
  readonly childPricePkr: number
  readonly infantPricePkr: number
  readonly baggageAllowance: string | null
  readonly mealIncluded: boolean | null
  readonly allowsChildren?: boolean
  readonly allowsInfants?: boolean
  readonly isDirect?: boolean
  readonly stopsCount?: number
  readonly viaAirportCode?: string | null
  readonly segments?: FlightSegmentsJson | null
  readonly seatsPlus?: boolean
}

export interface TicketOfferPrimaryInput {
  readonly id: string
  readonly slug: string
  readonly ticketCode: string
  readonly seatsRemaining: number
  readonly totalSeats: number
  readonly adultPricePkr: number
  readonly childPricePkr: number
  readonly infantPricePkr: number
  readonly baggageAllowance: string | null
  readonly mealIncluded: boolean | null
  readonly allowsChildren?: boolean
  readonly allowsInfants?: boolean
  readonly isDirect?: boolean
  readonly stopsCount?: number
  readonly viaAirportCode?: string | null
  readonly segments?: FlightSegmentsJson | null
  readonly seatsPlus?: boolean
  readonly backupOffers?: readonly TicketOfferBackupCandidate[]
}

export interface ResolvedTicketOfferMatch {
  readonly ticketId: string
  readonly ticketCode: string
  readonly seatsRemaining: number
  readonly totalSeats: number
  readonly adultPricePkr: number
  readonly childPricePkr: number
  readonly infantPricePkr: number
  readonly baggageAllowance: string | null
  readonly mealIncluded: boolean | null
  readonly allowsChildren: boolean
  readonly allowsInfants: boolean
  readonly isDirect: boolean
  readonly stopsCount: number
  readonly viaAirportCode: string | null
  readonly segments: FlightSegmentsJson | null
  readonly seatsPlus: boolean
  readonly isBackup: boolean
  readonly eligible: boolean
  readonly ineligibilityReason:
    | "adult_only_children"
    | "adult_only_infants"
    | "insufficient_seats"
    | null
}

/**
 * Pure client-safe passenger-aware ticket offer matcher (`FLOW-01`, `FLOW-02`, `FLOW-19`, `FLOW-23`).
 * Evaluates seats AND `allowsChildren` / `allowsInfants` eligibility on the primary offer,
 * automatically failing over to the first eligible canonical `backupOffers` entry when families
 * select children/infants on an Adult-Only lead offer or exceed lead seat count.
 */
export function resolveMatchedTicketOffer(
  ticket: TicketOfferPrimaryInput,
  totalSeatsNeeded: number,
  passengerPolicy?: { children?: number; infants?: number }
): ResolvedTicketOfferMatch {
  const neededSeats = Math.max(1, Math.floor(totalSeatsNeeded))
  const childrenCount = Math.max(0, Math.floor(passengerPolicy?.children ?? 0))
  const infantsCount = Math.max(0, Math.floor(passengerPolicy?.infants ?? 0))

  const evaluateEligibility = (offer: {
    seatsRemaining: number
    allowsChildren?: boolean
    allowsInfants?: boolean
  }): ResolvedTicketOfferMatch["ineligibilityReason"] => {
    if (childrenCount > 0 && offer.allowsChildren === false) {
      return "adult_only_children"
    }
    if (infantsCount > 0 && offer.allowsInfants === false) {
      return "adult_only_infants"
    }
    if (Math.max(0, offer.seatsRemaining) < neededSeats) {
      return "insufficient_seats"
    }
    return null
  }

  const primarySeats = Math.max(0, ticket.seatsRemaining)
  const primaryStops = Math.max(0, Math.floor(ticket.stopsCount ?? 0))
  const primaryReason = evaluateEligibility({
    seatsRemaining: primarySeats,
    allowsChildren: ticket.allowsChildren,
    allowsInfants: ticket.allowsInfants,
  })

  const primary: ResolvedTicketOfferMatch = {
    ticketId: ticket.id,
    ticketCode: maskPublicVendorCode(ticket.ticketCode) || ticket.slug,
    seatsRemaining: primarySeats,
    totalSeats: ticket.totalSeats,
    adultPricePkr: ticket.adultPricePkr,
    childPricePkr: ticket.childPricePkr,
    infantPricePkr: ticket.infantPricePkr,
    baggageAllowance: ticket.baggageAllowance,
    mealIncluded:
      typeof ticket.mealIncluded === "boolean" ? ticket.mealIncluded : null,
    allowsChildren: ticket.allowsChildren !== false,
    allowsInfants: ticket.allowsInfants !== false,
    isDirect:
      typeof ticket.isDirect === "boolean"
        ? ticket.isDirect
        : primaryStops === 0,
    stopsCount: primaryStops,
    viaAirportCode: ticket.viaAirportCode ?? null,
    segments: ticket.segments ?? null,
    seatsPlus: Boolean(ticket.seatsPlus),
    isBackup: false,
    eligible: primaryReason === null,
    ineligibilityReason: primaryReason,
  }

  if (primary.eligible) {
    return primary
  }

  const backupOffers = ticket.backupOffers ?? []
  const matchedBackup = backupOffers.find(
    (offer) => evaluateEligibility(offer) === null
  )
  if (!matchedBackup) {
    return primary
  }

  const backupStops = Math.max(
    0,
    Math.floor(matchedBackup.stopsCount ?? primaryStops)
  )
  return {
    ticketId: matchedBackup.ticketId,
    ticketCode: maskPublicVendorCode(matchedBackup.ticketCode) || ticket.slug,
    seatsRemaining: Math.max(0, matchedBackup.seatsRemaining),
    totalSeats: matchedBackup.totalSeats,
    adultPricePkr: matchedBackup.adultPricePkr,
    childPricePkr: matchedBackup.childPricePkr,
    infantPricePkr: matchedBackup.infantPricePkr,
    baggageAllowance: matchedBackup.baggageAllowance,
    mealIncluded:
      typeof matchedBackup.mealIncluded === "boolean"
        ? matchedBackup.mealIncluded
        : null,
    allowsChildren: matchedBackup.allowsChildren !== false,
    allowsInfants: matchedBackup.allowsInfants !== false,
    isDirect:
      typeof matchedBackup.isDirect === "boolean"
        ? matchedBackup.isDirect
        : backupStops === 0,
    stopsCount: backupStops,
    viaAirportCode: matchedBackup.viaAirportCode ?? primary.viaAirportCode,
    segments: matchedBackup.segments ?? primary.segments,
    seatsPlus: Boolean(matchedBackup.seatsPlus),
    isBackup: true,
    eligible: true,
    ineligibilityReason: null,
  }
}
