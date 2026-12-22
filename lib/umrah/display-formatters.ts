import { getVendorBatchPrefixRegex } from "@/lib/domain/vendor-registry"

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
  const raw = options.title.replace(/\s+/g, " ").trim()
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
    ? `${options.durationDays} Days Umrah from ${city}`
    : `${options.durationDays} Days Umrah Package`
}

const VENDOR_BATCH_PREFIX_RE = getVendorBatchPrefixRegex()

/**
 * Replaces leading vendor batch/reference prefixes generated from `VENDOR_REGISTRY`
 * with the agency-neutral `"ART-"` prefix for public DTOs.
 */
export function maskPublicVendorCode(code: string | null | undefined): string {
  const trimmed = (code ?? "").trim()
  if (!trimmed) return ""
  return trimmed.replace(VENDOR_BATCH_PREFIX_RE, "ART-")
}

/**
 * Normalizes carrier flight numbers into a canonical deduplication key by uppercasing,
 * stripping spaces and hyphens, and collapsing leading zeros after a 2-character IATA
 * carrier prefix (e.g., `"SV 0701"`, `"SV-701"`, `"SV701"` -> `"SV701"`).
 */
export function normalizeFlightNumberKey(
  raw: string | null | undefined
): string {
  const compact = (raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "")
  if (!compact) return ""
  return compact.replace(
    /^([A-Z]{2}|[A-Z][0-9]|[0-9][A-Z])0+(\d.*)$/,
    "$1$2"
  )
}
