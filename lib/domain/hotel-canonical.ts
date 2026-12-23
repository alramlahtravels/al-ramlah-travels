/**
 * Canonical Haramain hotel normalization, vendor-brand scrubbing, geo-distance calculation,
 * and safe Google Maps URL validation (`Spec 0046`).
 */

import { getCanonicalVendorNameScrubRegex } from "@/lib/domain/vendor-registry"
import { normalizeRouteSlug } from "@/lib/seo/slugs"
import { formatHotelDisplayName as formatDisplayHotelName } from "@/lib/umrah/display-formatters"

export type HaramainCity = "makkah" | "madinah"

export const HARAM_COORDINATES: Readonly<
  Record<HaramainCity, { readonly lat: number; readonly lng: number }>
> = {
  makkah: { lat: 21.4225, lng: 39.8262 },
  madinah: { lat: 24.4672, lng: 39.6112 },
} as const

/**
 * Strips B2B vendor brand names & portal domains from raw synced hotel/package text while
 * explicitly preserving `"Rahimia Al Palace"`, `"Fly Jinnah"`, and `"Jinnah International Airport"`.
 */
export const CANONICAL_VENDOR_NAME_SCRUB_RE = getCanonicalVendorNameScrubRegex()

const EXTRA_HOTEL_VENDOR_SCRUB_RE = /\b(?:sei|anas|afg|ard)\b/gi

/**
 * Decodes common HTML entities (including double-encoded `&amp;amp;`) in raw portal
 * hotel labels before vendor scrubbing, placeholder detection, or canonicalization (`Spec 0068`, `AC-3`).
 */
export function decodeHotelHtmlEntities(raw: string): string {
  if (typeof raw !== "string" || !raw.includes("&")) return raw
  let current = raw
  for (let pass = 0; pass < 2; pass += 1) {
    const decoded = current
      .replace(/&nbsp;|&#160;|&#x0*a0;/gi, " ")
      .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'")
      .replace(/&quot;|&#0*34;|&#x0*22;/gi, '"')
      .replace(/&#(\d+);/g, (full, codeStr: string) => {
        const code = Number.parseInt(codeStr, 10)
        return code >= 32 && code <= 126 ? String.fromCharCode(code) : full
      })
      .replace(/&#x([0-9a-f]+);/gi, (full, hexStr: string) => {
        const code = Number.parseInt(hexStr, 16)
        return code >= 32 && code <= 126 ? String.fromCharCode(code) : full
      })
      .replace(/&amp;|&#0*38;|&#x0*26;/gi, "&")
    if (decoded === current) break
    current = decoded
  }
  return current
}

export const QA_PLACEHOLDER_HOTEL_REGEX =
  /^(?:abc|xyz)\b|\b(?:testing|test\s+hotel|on\s+cash|out\s*source|kpt\s+special|apna\s+hotel)\b|^(?:(?:makkah|madinah|mecca|medina)\s+)?(?:transport|ziy?arat)(?:\s+only)?$|^(?:(?:makkah|madinah|mecca|medina)\s+)?markaziy?ah?(?:\s+hotel)?$/i

/**
 * Returns `true` for obvious QA/test/non-hotel placeholder names
 * (`abc`, `xyz`, `testing`, `test hotel`, `on cash`, `out source`, `kpt special`,
 * `apna hotel`, `transport`, `ziarat`, and bare/city-prefixed `markazia`).
 */
export function isQaPlaceholderHotelName(
  name: string | null | undefined
): boolean {
  if (typeof name !== "string") return false
  const trimmed = decodeHotelHtmlEntities(name).trim()
  if (!trimmed) return false
  return QA_PLACEHOLDER_HOTEL_REGEX.test(trimmed)
}

const OR_SIMILAR_RE =
  /(?:\bor\s+simil[ae]r(?:\s*(?:\\n|n\b))?|\bsimil[ae]r\s+hotel\b|(?<=^|[\s(/,-])simil[ae]r(?:\s*(?:\\n|n\b))?(?=$|[\s)/,-]))/gi

const STRAY_NEWLINE_TOKEN_RE =
  /(?:\\n|(?<=\S)\s+n)(?=\s*(?:[/+|,;-]|\bx\b|$))/gi
const PAREN_OR_BRACKET_METADATA_RE = /\([^)]*\)|\[[^\]]*\]/g
const SLASH_OLD_OR_EX_NAME_RE =
  /\s*\/\s*(?:old(?:\s+name(?:\s+(?:is|was))?)?|ex\.?)\b[^/]*/gi
const EX_OR_OLD_NAME_RE =
  /(?:\s+[-–—,:]?\s*|\s*[-–—,:]\s*)\b(?:ex\.?|old\s+name(?:\s+(?:is|was))?)\b[:\s-]*[^/]*(?=\s*\/|$)/gi
const STAR_RATING_RE = /(?:^|\s)[1-7]\s*(?:[*★☆]|-?\s*stars?\b)/gi
const INLINE_DISTANCE_EXTRACT_RE =
  /\b(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(km|m|met(?:er|re)s?|merters?|mtrs?)\b/i
const INLINE_DISTANCE_RE =
  /\b\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*(?:k?m|met(?:er|re)s?|merters?|mtrs?)\b(?:\s+(?:from|to)\s+(?:haram|masjid\s+al[-\s]?haram|masjid\s+nabawi))?/gi
const SHUTTLE_NOISE_RE =
  /\b(?:free\s+|dedicated\s+)?shutt?le\s+(?:services?|bus(?:es)?|\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?\s*(?:k?m|met(?:er|re)s?|merters?|mtrs?)?)\b/gi
const TRAILING_SHUTTLE_RE =
  /(?:\s+[-–—,:]?\s*|\s*[-–—,:]\s*)\b(?:free\s+|dedicated\s+)?shutt?le\b(?=\s*\/|$)/gi
const TRAILING_IBRAHIM_KHALIL_ROAD_RE =
  /(?:\s+[-–—,:]?\s*|\s*[-–—,:]\s*)\bibrahim\s+khalil\s+(?:road|rd\.?|st\.?|street)\b(?=\s*\/|$)/gi
const AL_HYPHEN_SPACING_RE = /\b(al|el|ul)\s*-\s*/gi
const HYPHEN_NUMBER_SPACING_RE = /\s*-\s*(\d+)\b/g
const CONTROL_OR_ZW_RE = /[\u0000-\u0020\u007F-\u009F\u200B-\u200D\uFEFF]+/g

const ALLOWED_GOOGLE_MAPS_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
  "maps.app.goo.gl",
  "goo.gl",
])

const MAPS_PATH_REQUIRED_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "goo.gl",
])

const EARTH_RADIUS_METERS = 6_371_000
const MAX_HARAM_DISTANCE_METERS = 50_000
const MAX_CANONICAL_TEXT_LEN = 160
const TOKEN_JACCARD_THRESHOLD = 0.85

const TRANSLITERATION_MAP: Readonly<Record<string, string>> = {
  mukaram: "makarem",
  makaram: "makarem",
  makarem: "makarem",
  mathar: "mather",
  maather: "mather",
  mather: "mather",
  jiwar: "jewar",
  jawar: "jewar",
  jewar: "jewar",
  ritaj: "retaj",
  retaj: "retaj",
  kiswa: "kiswah",
  kiswah: "kiswah",
  madina: "madinah",
  medina: "madinah",
  madinah: "madinah",
  makka: "makkah",
  mecca: "makkah",
  makkah: "makkah",
  maisan: "maysan",
  maysan: "maysan",
  nazil: "nazeel",
  nazeel: "nazeel",
  mashair: "mashaer",
  mashaer: "mashaer",
  fundaq: "hotel",
  funduq: "hotel",
  fubdaq: "hotel",
  fndaq: "hotel",
  vocco: "voco",
  voco: "voco",
  premiuam: "premium",
  primum: "premium",
  premium: "premium",
  qilla: "qila",
  qila: "qila",
  ajayad: "ajyad",
  ajiyad: "ajyad",
  ajyad: "ajyad",
  lolo: "lulu",
  lulu: "lulu",
  hiujra: "hijrah",
  hijra: "hijrah",
  hijrah: "hijrah",
  tabah: "taibah",
  taibah: "taibah",
  taiba: "taibah",
  taybah: "taibah",
  rou: "rua",
  roua: "rua",
  roaa: "rua",
  rua: "rua",
  zehbi: "zahbi",
  zahbi: "zahbi",
  ajiyal: "ajyal",
  ajyal: "ajyal",
  qasar: "qasr",
  qasr: "qasr",
  markaziyah: "markazia",
  markaziah: "markazia",
  markaziya: "markazia",
  markazia: "markazia",
  madain: "madinah",
  johra: "jawhara",
  jawhara: "jawhara",
  shutle: "shuttle",
  towers: "tower",
  suites: "suite",
  hotels: "hotel",
  residences: "residence",
  anwaar: "anwar",
  anwar: "anwar",
  ehsan: "ihsan",
  ihsan: "ihsan",
  dallah: "dallah",
  dalah: "dallah",
  eylaf: "elaf",
  elaf: "elaf",
  pulman: "pullman",
  pullman: "pullman",
  moevenpick: "movenpick",
  movenpick: "movenpick",
  swissotel: "swissotel",
  ergwan: "arjwan",
  arjwan: "arjwan",
  munawara: "munawra",
  munawwara: "munawra",
  munawra: "munawra",
  marjhaan: "marjan",
  marjan: "marjan",
  tauheed: "toheed",
  toheed: "toheed",
}

const CANONICAL_STOPWORDS = new Set([
  "hotel",
  "tower",
  "suite",
  "resort",
  "inn",
  "plaza",
  "residence",
  "shuttle",
  "markazia",
  "markaziyah",
  "makkah",
  "madinah",
  "al",
  "by",
  "the",
  "in",
  "and",
])

/**
 * Property-type disambiguators retained whenever stopword stripping leaves <= 1
 * non-stopword token (`Spec 0068`, `AC-3`; byte-aligned with Migration `0016`).
 */
const PROPERTY_TYPE_DISAMBIGUATORS = new Set([
  "tower",
  "plaza",
  "suite",
  "residence",
  "convention",
])

const ARTICLE_STOPWORDS = new Set(["al", "by", "the", "in", "and"])
const TITLE_LOWERCASE_WORDS = new Set([
  "by",
  "in",
  "of",
  "and",
  "at",
  "on",
  "the",
])

export interface CanonicalHotelResult {
  rawName: string
  displayName: string
  primaryCandidateName: string
  canonicalKey: string
  normalizedAlias: string
  tokens: string[]
  orSimilar: boolean
  isPlaceholder: boolean
  extractedDistanceMeters: number | null
}

export interface CanonicalHotelMatchCandidate {
  id: string
  city: HaramainCity
  canonicalKey: string
  name: string
}

export interface CanonicalHotelAliasEntry {
  hotelId: string
  city: HaramainCity
  normalizedAlias: string
}

export interface CanonicalHotelMatchResult {
  hotelId: string
  matchTier: "alias" | "canonical_key" | "token_similarity"
}

function trimEdgePunctuation(raw: string): string {
  return raw
    .replace(/^[\s\-–—/|,:;.*]+/, "")
    .replace(/[\s\-–—/|,:;]+$/, "")
    .trim()
}

function collapseWhitespace(raw: string): string {
  return raw
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.)])/g, "$1")
    .trim()
}

/**
 * Extracts an inline distance from a raw hotel label (e.g. `"550m"`, `"1.2 km"`, `"850 MERTER"`),
 * returning rounded meters in `[50, 50_000]` or `null` when absent or implausible (`< 50m`).
 */
export function extractInlineDistanceMeters(
  raw: string | null | undefined
): number | null {
  if (typeof raw !== "string") return null
  const decoded = decodeHotelHtmlEntities(raw)
  const match = INLINE_DISTANCE_EXTRACT_RE.exec(decoded)
  if (!match?.[1] || !match[3]) return null
  const low = Number.parseFloat(match[1])
  if (!Number.isFinite(low) || low <= 0) return null
  const high = match[2] ? Number.parseFloat(match[2]) : low
  const avg = Number.isFinite(high) && high > 0 ? (low + high) / 2 : low
  const unit = match[3].toLowerCase()
  const meters = Math.round(unit === "km" ? avg * 1000 : avg)
  if (meters < 50 || meters > MAX_HARAM_DISTANCE_METERS) return null
  return meters
}

/**
 * Strips B2B vendor brand names and portal domains while leaving legitimate airline,
 * airport, and Haramain hotel names intact.
 */
export function scrubVendorBrandNames(raw: string): string {
  if (typeof raw !== "string") return ""
  const decoded = decodeHotelHtmlEntities(raw)
  const withoutVendors = decoded
    .replace(CANONICAL_VENDOR_NAME_SCRUB_RE, " ")
    .replace(EXTRA_HOTEL_VENDOR_SCRUB_RE, " ")
  return trimEdgePunctuation(collapseWhitespace(withoutVendors))
}

/**
 * Computes great-circle Haversine distance in rounded non-negative meters to Masjid al-Haram
 * (`makkah`) or Al-Masjid an-Nabawi (`madinah`), clamped to `[0, 50_000]`.
 */
export function computeHaramDistanceMeters(
  city: HaramainCity,
  lat: number,
  lng: number
): number {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return 0
  }
  const target = HARAM_COORDINATES[city]
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat - target.lat)
  const dLng = toRad(lng - target.lng)
  const lat1 = toRad(target.lat)
  const lat2 = toRad(lat)

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  const meters = Math.round(EARTH_RADIUS_METERS * c)
  return Math.min(MAX_HARAM_DISTANCE_METERS, Math.max(0, meters))
}

/**
 * Strict allowlist validator for Google Maps links:
 * accepts only `https://` URLs on `google.com`, `www.google.com`, `maps.google.com`,
 * `maps.app.goo.gl`, or `goo.gl` (requiring `/maps` pathname on root Google/goo.gl hosts).
 */
export function isAllowedGoogleMapsUrl(raw: string): boolean {
  if (typeof raw !== "string") return false
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 2048) return false

  const compact = trimmed.replace(CONTROL_OR_ZW_RE, "")
  if (!compact.toLowerCase().startsWith("https://")) return false

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:") return false
    if (parsed.username !== "" || parsed.password !== "") return false

    const host = parsed.hostname.toLowerCase()
    if (!ALLOWED_GOOGLE_MAPS_HOSTS.has(host)) return false

    if (MAPS_PATH_REQUIRED_HOSTS.has(host)) {
      return parsed.pathname === "/maps" || parsed.pathname.startsWith("/maps/")
    }
    return true
  } catch {
    return false
  }
}

/**
 * Returns a trimmed Google Maps URL if it passes `isAllowedGoogleMapsUrl`, otherwise `null`.
 */
export function sanitizeGoogleMapsUrl(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed || !isAllowedGoogleMapsUrl(trimmed)) return null
  return trimmed
}

/**
 * Builds an official Google Maps search fallback URL scoped to Makkah or Madinah, Saudi Arabia.
 */
export function buildFallbackGoogleMapsUrl(
  hotelName: string,
  city: HaramainCity
): string {
  const cleanName = scrubVendorBrandNames(hotelName) || hotelName.trim()
  const cityLabel = city === "makkah" ? "Makkah" : "Madinah"
  const query = `${cleanName}, ${cityLabel}, Saudi Arabia`
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

function foldAscii(raw: string): string {
  return raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

function stripParentheticalMetadata(raw: string): string {
  const stripped = collapseWhitespace(
    raw.replace(PAREN_OR_BRACKET_METADATA_RE, " ")
  )
  if (stripped.length > 0) return stripped
  return collapseWhitespace(raw.replace(/[()[\]]/g, " "))
}

function cleanHotelPhrase(raw: string): string {
  let current = raw
    .replace(SLASH_OLD_OR_EX_NAME_RE, " ")
    .replace(OR_SIMILAR_RE, " ")
  for (let pass = 0; pass < 3; pass += 1) {
    const next = trimEdgePunctuation(
      collapseWhitespace(
        current
          .replace(SLASH_OLD_OR_EX_NAME_RE, " ")
          .replace(EX_OR_OLD_NAME_RE, " ")
          .replace(STAR_RATING_RE, " ")
          .replace(SHUTTLE_NOISE_RE, " ")
          .replace(INLINE_DISTANCE_RE, " ")
          .replace(TRAILING_SHUTTLE_RE, " ")
          .replace(TRAILING_IBRAHIM_KHALIL_ROAD_RE, " ")
          .replace(STRAY_NEWLINE_TOKEN_RE, " ")
          .replace(AL_HYPHEN_SPACING_RE, "$1 ")
          .replace(HYPHEN_NUMBER_SPACING_RE, " $1")
      )
    )
    if (next === current) break
    current = next
  }
  return current
}

function isPlaceholderSegment(rawSegment: string): boolean {
  if (isQaPlaceholderHotelName(rawSegment)) {
    return true
  }
  const cleaned = cleanHotelPhrase(stripParentheticalMetadata(rawSegment))
  if (isQaPlaceholderHotelName(cleaned)) {
    return true
  }
  const normalized = foldAscii(cleaned)
    .toLowerCase()
    .replace(/[^\w\s/]/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  if (!normalized || /^[-–—_.*\\/|]+$/.test(normalized)) {
    return true
  }

  if (
    /^(?:n(?:\s*\/\s*|\s+)?a|nil|none|null|tba|tbd|tbc|to\s+be\s+(?:advised|announced|confirmed|decided)|unknown|not\s+specified|same|similar)$/i.test(
      normalized
    )
  ) {
    return true
  }

  if (
    /^any\b.*\bhotel\b/i.test(normalized) ||
    /^any\s+(?:\d\s*[-]?\s*star\b|hotel\b|standard\b|economy\b|budget\b|makkah\b|madinah\b)/i.test(
      normalized
    )
  ) {
    return true
  }

  // Note: "Makkah Hotel" (real 5-star Haram-facing hotel in Makkah) is explicitly unblocked (`Spec 0068`, `AC-3`).
  if (
    /^(?:standard|economy|budget|deluxe|normal|regular|basic|shuttle|shared|private|group|madinah|medina|that|this|same|other|selected|chosen)\s+hotel$/i.test(
      normalized
    )
  ) {
    return true
  }

  if (
    /^hotel\s+in\s+(?:markazia|markaziyah|aziziyah|aziziya|makkah|madinah|jarwal|ajyad|kudai|misfalah|shisha|haram)$/i.test(
      normalized
    )
  ) {
    return true
  }

  if (/^(?:makkah|madinah)\s+shuttle\s+hotel$/i.test(normalized)) {
    return true
  }

  return /^(?:hotel|accommodation|stay)$/i.test(normalized)
}

function formatHotelDisplayName(cleaned: string): string {
  const trimmed = trimEdgePunctuation(collapseWhitespace(cleaned))
  if (!trimmed) return ""

  const hasUpper = /[A-Z]/.test(trimmed)
  const hasLower = /[a-z]/.test(trimmed)

  // Preserve intentional mixed-case brand names (e.g., "Voco Makkah An IHG Hotel")
  if (hasUpper && hasLower) {
    return trimmed.slice(0, MAX_CANONICAL_TEXT_LEN).trim()
  }

  const words = trimmed.split(/\s+/)
  const titled = words
    .map((word, idx) => {
      const lower = word.toLowerCase()
      if (lower === "ihg" || lower === "vip") {
        return lower.toUpperCase()
      }
      if (idx > 0 && TITLE_LOWERCASE_WORDS.has(lower)) {
        return lower
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(" ")

  return titled.slice(0, MAX_CANONICAL_TEXT_LEN).trim()
}

function splitSlashSegments(cleanedFull: string): string[] {
  const guarded = cleanedFull.replace(/\bn\/a\b/gi, "NA_PLACEHOLDER_TOKEN")
  return guarded
    .split(/\s*\/\s*|\s+\+\s+|\s+x\s+/i)
    .map((part) => part.replace(/NA_PLACEHOLDER_TOKEN/g, "N/A").trim())
    .filter(Boolean)
}

function tokenizeCanonicalName(name: string): string[] {
  const normalizedAl = foldAscii(name).replace(AL_HYPHEN_SPACING_RE, "$1 ")
  const rawTokens = normalizedAl.toLowerCase().match(/[a-z0-9]+/g) ?? []
  if (rawTokens.length === 0) return []

  const transliterated = rawTokens.map((tok) => TRANSLITERATION_MAP[tok] ?? tok)
  const filtered = transliterated.filter((tok) => !CANONICAL_STOPWORDS.has(tok))
  if (filtered.length > 1) return filtered

  if (filtered.length === 1) {
    const withDisambiguators: string[] = []
    for (const tok of transliterated) {
      if (
        (!CANONICAL_STOPWORDS.has(tok) ||
          PROPERTY_TYPE_DISAMBIGUATORS.has(tok)) &&
        !withDisambiguators.includes(tok)
      ) {
        withDisambiguators.push(tok)
      }
    }
    return withDisambiguators
  }

  const nonArticle = transliterated.filter((tok) => !ARTICLE_STOPWORDS.has(tok))
  return nonArticle.length > 0 ? nonArticle : transliterated
}

function clampCanonicalKey(tokens: readonly string[]): string {
  if (tokens.length === 0) return ""
  let acc = ""
  for (const tok of tokens) {
    const next = acc ? `${acc}-${tok}` : tok
    if (next.length > MAX_CANONICAL_TEXT_LEN) {
      break
    }
    acc = next
  }
  return acc || tokens[0]!.slice(0, MAX_CANONICAL_TEXT_LEN)
}

function buildNormalizedAlias(cleanedFull: string): string {
  const normalized = foldAscii(cleanedFull)
    .replace(AL_HYPHEN_SPACING_RE, "$1 ")
    .toLowerCase()
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s{2,}/g, " ")
  return trimEdgePunctuation(normalized).slice(0, MAX_CANONICAL_TEXT_LEN).trim()
}

/**
 * Canonicalizes a raw vendor Makkah/Madinah hotel label into a normalized display name,
 * primary candidate segment, alias string, token array, and deterministic `canonicalKey`.
 */
export function canonicalizeHotelName(
  city: HaramainCity,
  rawName: string
): CanonicalHotelResult {
  void city
  const safeRaw =
    typeof rawName === "string" ? decodeHotelHtmlEntities(rawName).trim() : ""
  if (!safeRaw) {
    return {
      rawName: "",
      displayName: "",
      primaryCandidateName: "",
      canonicalKey: "",
      normalizedAlias: "",
      tokens: [],
      orSimilar: false,
      isPlaceholder: true,
      extractedDistanceMeters: null,
    }
  }

  const extractedDistanceMeters = extractInlineDistanceMeters(safeRaw)

  // Check raw segments BEFORE vendor brand scrubbing so placeholders like "KPT Special"
  // are rejected cleanly before "KPT" is scrubbed away.
  const rawWithoutOld = safeRaw.replace(SLASH_OLD_OR_EX_NAME_RE, " ")
  const rawSegmentsPreScrub = splitSlashSegments(
    stripParentheticalMetadata(rawWithoutOld)
  )
  if (
    rawSegmentsPreScrub.length > 0 &&
    rawSegmentsPreScrub.every((seg) => isQaPlaceholderHotelName(seg))
  ) {
    const cleanedPreview = cleanHotelPhrase(
      stripParentheticalMetadata(scrubVendorBrandNames(safeRaw))
    )
    return {
      rawName: safeRaw,
      displayName: formatHotelDisplayName(cleanedPreview),
      primaryCandidateName: "",
      canonicalKey: "",
      normalizedAlias: buildNormalizedAlias(cleanedPreview),
      tokens: [],
      orSimilar:
        OR_SIMILAR_RE.test(safeRaw) || rawSegmentsPreScrub.length > 1,
      isPlaceholder: true,
      extractedDistanceMeters,
    }
  }
  OR_SIMILAR_RE.lastIndex = 0

  const scrubbed = scrubVendorBrandNames(safeRaw)
  const orSimilarFromText = OR_SIMILAR_RE.test(scrubbed)
  OR_SIMILAR_RE.lastIndex = 0

  const withoutParens = stripParentheticalMetadata(scrubbed)
  const withoutParensAndOld = withoutParens.replace(
    SLASH_OLD_OR_EX_NAME_RE,
    " "
  )
  // Split compound `/` / `+` / `x` segments BEFORE OR_SIMILAR_RE runs so labels like
  // "ARJWAN AL MADINAH /SIMILER MARKAZIA" isolate "ARJWAN AL MADINAH" cleanly.
  const segments = splitSlashSegments(withoutParensAndOld)
  const cleanedFull = cleanHotelPhrase(withoutParens)
  const normalizedAlias = buildNormalizedAlias(cleanedFull)

  const orSimilar = orSimilarFromText || segments.length > 1
  let primarySegment = ""
  for (let idx = 0; idx < segments.length; idx += 1) {
    const seg = segments[idx]!
    const rawSegForQa = rawSegmentsPreScrub[idx]
    if (rawSegForQa && isQaPlaceholderHotelName(rawSegForQa)) {
      continue
    }
    const cleanSeg = cleanHotelPhrase(seg)
    if (cleanSeg && !isPlaceholderSegment(cleanSeg)) {
      primarySegment = cleanSeg
      break
    }
  }

  if (!primarySegment || isPlaceholderSegment(primarySegment)) {
    return {
      rawName: safeRaw,
      displayName: formatHotelDisplayName(cleanedFull),
      primaryCandidateName: "",
      canonicalKey: "",
      normalizedAlias,
      tokens: [],
      orSimilar,
      isPlaceholder: true,
      extractedDistanceMeters,
    }
  }

  const primaryCandidateName = formatHotelDisplayName(primarySegment)
  const tokens = tokenizeCanonicalName(primaryCandidateName)
  const canonicalKey = clampCanonicalKey(tokens)

  return {
    rawName: safeRaw,
    displayName: primaryCandidateName,
    primaryCandidateName,
    canonicalKey,
    normalizedAlias,
    tokens,
    orSimilar,
    isPlaceholder: false,
    extractedDistanceMeters,
  }
}

function extractNumericTokens(tokens: readonly string[]): Set<string> {
  const nums = new Set<string>()
  for (const tok of tokens) {
    if (/\d/.test(tok)) {
      nums.add(tok)
    }
  }
  return nums
}

function setsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const item of a) {
    if (!b.has(item)) return false
  }
  return true
}

function computeJaccardSimilarity(
  a: readonly string[],
  b: readonly string[]
): number {
  const setA = new Set(a)
  const setB = new Set(b)
  let intersection = 0
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1
  }
  const union = setA.size + setB.size - intersection
  return union > 0 ? intersection / union : 0
}

/**
 * Matches a canonicalized hotel candidate against existing city-scoped aliases and hotels using
 * 3 deterministic tiers: (1) exact alias, (2) exact `canonicalKey`, (3) Jaccard >= 0.85 with
 * strict numeric-token parity.
 */
export function findBestCanonicalHotelMatch(
  city: HaramainCity,
  candidate: CanonicalHotelResult,
  existingHotels: ReadonlyArray<CanonicalHotelMatchCandidate>,
  existingAliases: ReadonlyArray<CanonicalHotelAliasEntry>
): CanonicalHotelMatchResult | null {
  if (candidate.isPlaceholder) return null
  if (!candidate.canonicalKey && !candidate.normalizedAlias) return null

  // Tier 1: Exact normalizedAlias match in same city (full alias first, then canonicalKey fallback)
  if (candidate.normalizedAlias) {
    const exactAlias = existingAliases.find(
      (alias) =>
        alias.city === city &&
        alias.normalizedAlias === candidate.normalizedAlias
    )
    if (exactAlias) {
      return { hotelId: exactAlias.hotelId, matchTier: "alias" }
    }
  }
  if (candidate.canonicalKey) {
    const keyAlias = existingAliases.find(
      (alias) =>
        alias.city === city && alias.normalizedAlias === candidate.canonicalKey
    )
    if (keyAlias) {
      return { hotelId: keyAlias.hotelId, matchTier: "alias" }
    }
  }

  const recomputedByHotelId = new Map<string, CanonicalHotelResult>()
  const getRecomputedHotel = (
    hotel: CanonicalHotelMatchCandidate
  ): CanonicalHotelResult => {
    const cached = recomputedByHotelId.get(hotel.id)
    if (cached) return cached
    const computed = canonicalizeHotelName(city, hotel.name)
    recomputedByHotelId.set(hotel.id, computed)
    return computed
  }

  // Tier 2: Exact canonicalKey match on existingHotels in same city
  // Always compare fresh `canonicalizeHotelName(city, hotel.name).canonicalKey`
  // alongside stored `hotel.canonicalKey` so stale DB keys never create duplicates.
  if (candidate.canonicalKey) {
    const exactHotel = existingHotels.find((hotel) => {
      if (hotel.city !== city) return false
      const storedKey = hotel.canonicalKey.trim()
      if (storedKey && storedKey === candidate.canonicalKey) {
        return true
      }
      const recomputedKey = getRecomputedHotel(hotel).canonicalKey
      return Boolean(recomputedKey) && recomputedKey === candidate.canonicalKey
    })
    if (exactHotel) {
      return { hotelId: exactHotel.id, matchTier: "canonical_key" }
    }
  }

  // Tier 3: High-confidence Jaccard similarity (>= 0.85, >= 2 tokens on both sides, matching numeric tokens)
  if (candidate.tokens.length < 2) {
    return null
  }
  const candidateNums = extractNumericTokens(candidate.tokens)
  let bestHotelId: string | null = null
  let bestScore = 0

  for (const hotel of existingHotels) {
    if (hotel.city !== city) continue
    const tokenSets: string[][] = []
    const recomputedTokens = getRecomputedHotel(hotel).tokens
    if (recomputedTokens.length >= 2) {
      tokenSets.push(recomputedTokens)
    }
    const storedTokens = hotel.canonicalKey.trim()
      ? hotel.canonicalKey.trim().split("-").filter(Boolean)
      : []
    if (
      storedTokens.length >= 2 &&
      storedTokens.join("-") !== recomputedTokens.join("-")
    ) {
      tokenSets.push(storedTokens)
    }

    for (const hotelTokens of tokenSets) {
      const hotelNums = extractNumericTokens(hotelTokens)
      if (!setsEqual(candidateNums, hotelNums)) continue

      const score = computeJaccardSimilarity(candidate.tokens, hotelTokens)
      if (score >= TOKEN_JACCARD_THRESHOLD && score > bestScore) {
        bestScore = score
        bestHotelId = hotel.id
      }
    }
  }

  return bestHotelId
    ? { hotelId: bestHotelId, matchTier: "token_similarity" }
    : null
}

const PLACEHOLDER_STOCK_PHOTO_HOSTS = new Set([
  "images.unsplash.com",
  "plus.unsplash.com",
  "source.unsplash.com",
])

const MAX_HOTEL_PHOTO_URL_LEN = 2048

const NON_PROPERTY_BRAND_PATH_RE =
  /^\/(?:brand\/|airlines\/|logo|icon|apple-icon|opengraph-image)/i

const OG_SHARE_URL_RE = /og-share/i

export function isPlaceholderStockHotelPhotoUrl(
  raw: string | null | undefined
): boolean {
  if (typeof raw !== "string") return false
  const trimmed = raw.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return PLACEHOLDER_STOCK_PHOTO_HOSTS.has(parsed.hostname.toLowerCase())
  } catch {
    return false
  }
}

export function sanitizeSafeHotelPhotoUrl(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > MAX_HOTEL_PHOTO_URL_LEN) return null
  if (OG_SHARE_URL_RE.test(trimmed)) return null
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/\\")
  ) {
    if (NON_PROPERTY_BRAND_PATH_RE.test(trimmed)) {
      return null
    }
    return trimmed
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "https:") return null
    const host = parsed.hostname.toLowerCase()
    if (PLACEHOLDER_STOCK_PHOTO_HOSTS.has(host)) {
      return null
    }
    if (
      (host === "alramlahtravels.com" || host === "www.alramlahtravels.com") &&
      NON_PROPERTY_BRAND_PATH_RE.test(parsed.pathname)
    ) {
      return null
    }
    return trimmed
  } catch {
    return null
  }
}

/**
 * Formats a hotel distance label relative to its sacred mosque without duplicating
 * prepositions or mosque references already present in the raw label.
 */
export function formatHotelDistanceFromMosque(
  distanceText: string | null | undefined,
  mosqueName: string
): string {
  const clean = (distanceText ?? "").trim().replace(/\s+/g, " ")
  const mosque = mosqueName.trim()
  if (!clean) return mosque ? `near ${mosque}` : ""
  if (!mosque) return clean
  const lower = clean.toLowerCase()
  const lowerMosque = mosque.toLowerCase()
  if (
    lower.includes(lowerMosque) ||
    /\b(from|to)\s+(masjid|al[- ]?haram|haram|al[- ]?nabawi|nabawi|the\s+haram)\b/i.test(
      clean
    ) ||
    /\b(haram|nabawi)\b/i.test(clean)
  ) {
    return clean
  }
  return `${clean} from ${mosque}`
}

const CURATED_SPOKE_HOTEL_OVERRIDES: Readonly<
  Record<string, { readonly displayName: string; readonly slug: string }>
> = {
  "rawafed-al-asmiah-shuttle-hotel": {
    displayName: "Rawafed Al Asimah Hotel",
    slug: "rawafed-al-asimah-hotel",
  },
  "hotel-number-one-3": {
    displayName: "Number One Hotel 3",
    slug: "number-one-hotel-3",
  },
  "fundaq-haris-mohad-ba-haris": {
    displayName: "Haris Mohammed Baharith Hotel",
    slug: "haris-mohammed-baharith-hotel",
  },
}

/**
 * Formats a hotel name for public spoke cards, titles, and JSON-LD, applying
 * curated real-world Google Maps names for noisy B2B vendor strings while keeping
 * `formatDisplayHotelName` pure for low-level string formatting callers.
 */
export function formatCuratedSpokeHotelName(name: string): string {
  const rawSlug = normalizeRouteSlug(name, 100)
  const curated = CURATED_SPOKE_HOTEL_OVERRIDES[rawSlug]
  if (curated) {
    return curated.displayName
  }
  return formatDisplayHotelName(name)
}

/**
 * Normalizes a hotel display name into its canonical URL spoke slug.
 * Isomorphic helper safe for both React Server Components and Client Components.
 */
export function slugifyHotelName(name: string): string {
  const rawSlug = normalizeRouteSlug(name, 100)
  const curated = CURATED_SPOKE_HOTEL_OVERRIDES[rawSlug]
  if (curated) {
    return curated.slug
  }
  const formatted = formatDisplayHotelName(name)
  return normalizeRouteSlug(formatted, 100) || rawSlug || "haramain-hotel"
}

/**
 * Builds the canonical verified `/hotels/{city}/{hotelSlug}` path for a hotel.
 * Isomorphic helper safe for both React Server Components and Client Components.
 */
export function buildHotelDetailPath(
  city: HaramainCity,
  hotelName: string
): string {
  return `/hotels/${city}/${slugifyHotelName(hotelName)}`
}

/**
 * Deduplicates safe HTTPS or root-relative hotel image URLs (`imageUrl` first, then `galleryUrls`).
 * Isomorphic helper safe for both React Server Components and Client Components.
 */
export function collectSafeHotelGalleryUrls(
  imageUrl?: string | null,
  galleryUrls?: ReadonlyArray<string> | null
): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  const pushCandidate = (candidate: string | null | undefined) => {
    const safe = sanitizeSafeHotelPhotoUrl(candidate)
    if (!safe || seen.has(safe)) return
    seen.add(safe)
    result.push(safe)
  }

  pushCandidate(imageUrl)
  if (Array.isArray(galleryUrls)) {
    for (const url of galleryUrls) {
      pushCandidate(url)
    }
  }

  return result
}
