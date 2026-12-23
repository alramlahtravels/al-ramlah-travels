import * as React from "react"
import {
  BRAND_ALTERNATE_NAMES,
  BRAND_GEO,
  BRAND_MAPS_EMBED_URL,
  normalizeCanonicalAgencySocialUrls,
} from "@/lib/constants/brand"
import {
  DEFAULT_COMPANY_INFO,
  normalizeWhatsappNumber,
  type CompanyInfo,
} from "@/lib/company-info"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import { normalizeRouteSlug } from "@/lib/seo/slugs"
import { formatHotelDisplayName } from "@/lib/umrah/display-formatters"
import type { PublicFlightHotelStayLegDto } from "@/lib/umrah/vendor-winner-comparator"

export const ORGANIZATION_JSONLD_ID = `${CANONICAL_ORIGIN}/#organization`
export const WEBSITE_JSONLD_ID = `${CANONICAL_ORIGIN}/#website`

function stripUndefinedDeep(value: unknown): unknown {
  if (value === undefined) {
    return undefined
  }
  if (value === null || typeof value !== "object") {
    return value
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => stripUndefinedDeep(entry))
      .filter((entry) => entry !== undefined)
  }
  const output: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key === "aggregateRating" || key === "review") {
      // OD-10 hard rich-result safety guard: never emit unverified AggregateRating/Review markup
      continue
    }
    const cleaned = stripUndefinedDeep(entry)
    if (cleaned !== undefined) {
      output[key] = cleaned
    }
  }
  return output
}

/**
 * XSS-safe Schema.org JSON-LD serializer (`SEO-009`, `S09-001`).
 * Escapes `<` as `\u003c` and line separators so CMS text can never break out of `<script type="application/ld+json">`.
 */
export function serializeJsonLd(data: unknown): string {
  const cleaned = stripUndefinedDeep(data)
  return JSON.stringify(cleaned)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029")
}

export interface JsonLdProps {
  data:
    | Record<string, unknown>
    | ReadonlyArray<Record<string, unknown>>
    | null
    | undefined
}

/**
 * Server-rendered `<script type="application/ld+json">` component.
 */
export function JsonLd({ data }: JsonLdProps): React.ReactElement | null {
  if (!data) {
    return null
  }
  if (Array.isArray(data) && data.length === 0) {
    return null
  }
  return React.createElement("script", {
    type: "application/ld+json",
    dangerouslySetInnerHTML: {
      __html: serializeJsonLd(data),
    },
  })
}

function toE164Phone(phone: string | null | undefined): string {
  const digits = normalizeWhatsappNumber(phone ?? "")
  return digits ? `+${digits}` : "+923274029701"
}

function isHttpsUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== "string") return false
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === "https:"
  } catch {
    return false
  }
}

function getTodayPktIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
}

/**
 * Canonical `TravelAgency` entity graph (`OD-10`, `S09-002`).
 * Strictly gates regulatory license identifiers on non-null DB fields and bans `AggregateRating`.
 */
export function buildTravelAgencyJsonLd(
  companyInfo?: Partial<CompanyInfo> | null
): Record<string, unknown> {
  const info = {
    ...DEFAULT_COMPANY_INFO,
    ...(companyInfo ?? {}),
  }

  const primaryE164 = toE164Phone(info.primaryWhatsapp)
  const secondaryE164 = info.secondaryPhone
    ? toE164Phone(info.secondaryPhone)
    : null

  const normalizedLinks = normalizeCanonicalAgencySocialUrls({
    facebookUrl: info.facebookUrl,
    instagramUrl: info.instagramUrl,
    youtubeUrl: info.youtubeUrl,
    tiktokUrl: info.tiktokUrl,
    mapsEmbedUrl: info.mapsEmbedUrl,
  })

  const sameAs = Array.from(
    new Set(
      [
        normalizedLinks.facebookUrl,
        normalizedLinks.instagramUrl,
        normalizedLinks.youtubeUrl,
        normalizedLinks.tiktokUrl,
        BRAND_MAPS_EMBED_URL,
      ].filter(isHttpsUrl)
    )
  )

  const identifiers: Array<Record<string, string>> = []
  const pushIdentifier = (name: string, val: string | null | undefined) => {
    const trimmed = typeof val === "string" ? val.trim() : ""
    if (trimmed.length > 0) {
      identifiers.push({
        "@type": "PropertyValue",
        name,
        value: trimmed,
      })
    }
  }

  pushIdentifier("DTS License", info.dtsLicense)
  pushIdentifier("MORA Hajj & Umrah Organizer License", info.moraLicense)
  pushIdentifier("IATA Accreditation Code", info.iataCode)
  pushIdentifier("FBR NTN", info.ntnNumber ?? info.ntn)

  const streetAddress = (
    info.officeAddress || DEFAULT_COMPANY_INFO.officeAddress
  )
    .replace(/,\s*Pakistan$/i, "")
    .trim()

  return stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "TravelAgency",
    "@id": ORGANIZATION_JSONLD_ID,
    name: info.agencyName || DEFAULT_COMPANY_INFO.agencyName,
    alternateName: [...BRAND_ALTERNATE_NAMES],
    legalName:
      info.legalEntityName ||
      info.agencyName ||
      DEFAULT_COMPANY_INFO.legalEntityName,
    slogan: info.tagline || DEFAULT_COMPANY_INFO.tagline,
    url: CANONICAL_ORIGIN,
    logo: {
      "@type": "ImageObject",
      url: `${CANONICAL_ORIGIN}/logo.jpg`,
    },
    image: `${CANONICAL_ORIGIN}/logo.jpg`,
    telephone: primaryE164,
    email: info.supportEmail || DEFAULT_COMPANY_INFO.supportEmail,
    priceRange: "PKR",
    currenciesAccepted: "PKR",
    areaServed: [
      { "@type": "Country", name: "Pakistan" },
      { "@type": "Country", name: "United Kingdom" },
      { "@type": "Country", name: "United States" },
      { "@type": "Country", name: "Canada" },
      { "@type": "Country", name: "United Arab Emirates" },
    ],
    address: {
      "@type": "PostalAddress",
      streetAddress,
      addressLocality: "Lahore",
      addressRegion: "Punjab",
      postalCode: "54810",
      addressCountry: "PK",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: BRAND_GEO.latitude,
      longitude: BRAND_GEO.longitude,
    },
    hasMap: normalizedLinks.mapsEmbedUrl,
    openingHoursSpecification: [
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: [
          "Monday",
          "Tuesday",
          "Wednesday",
          "Thursday",
          "Friday",
          "Saturday",
        ],
        opens: "09:00",
        closes: "20:00",
      },
    ],
    contactPoint: [
      {
        "@type": "ContactPoint",
        telephone: primaryE164,
        contactType: "customer service",
        areaServed: ["PK", "GB", "US", "CA", "AE"],
        availableLanguage: ["English", "Urdu"],
      },
      ...(secondaryE164 && secondaryE164 !== primaryE164
        ? [
            {
              "@type": "ContactPoint",
              telephone: secondaryE164,
              contactType: "reservations",
              areaServed: ["PK", "GB", "US", "CA", "AE"],
              availableLanguage: ["English", "Urdu"],
            },
          ]
        : []),
    ],
    ...(sameAs.length > 0 ? { sameAs } : {}),
    ...(identifiers.length > 0 ? { identifier: identifiers } : {}),
  }) as Record<string, unknown>
}

/**
 * Root `WebSite` entity graph (`S09-002`).
 * Omits `SearchAction` unless a dedicated indexable query search route exists.
 */
export function buildWebSiteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_JSONLD_ID,
    url: CANONICAL_ORIGIN,
    name: DEFAULT_COMPANY_INFO.agencyName,
    alternateName: [...BRAND_ALTERNATE_NAMES],
    inLanguage: "en-PK",
    publisher: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
  }
}

export interface BreadcrumbJsonLdInput {
  label?: string
  name?: string
  href?: string
  path?: string
}

/**
 * Builds a `BreadcrumbList` Schema.org graph with absolute canonical item URLs (`S09-005`).
 */
export function buildBreadcrumbJsonLd(
  items: ReadonlyArray<BreadcrumbJsonLdInput>
): Record<string, unknown> {
  const normalized = items
    .map((entry) => {
      const name = (entry.label ?? entry.name ?? "").trim()
      const rawPath = (entry.href ?? entry.path ?? "/").trim()
      if (!name) return null
      const absoluteItem = rawPath.startsWith("http")
        ? rawPath
        : rawPath === "/" || rawPath === ""
          ? CANONICAL_ORIGIN
          : `${CANONICAL_ORIGIN}${rawPath.startsWith("/") ? rawPath : `/${rawPath}`}`
      return { name, item: absoluteItem }
    })
    .filter((entry): entry is { name: string; item: string } => entry !== null)

  const leafName = normalized[normalized.length - 1]?.name

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    name: leafName ? `${leafName} Breadcrumbs` : "Breadcrumb Navigation",
    itemListElement: normalized.map((entry, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: entry.name,
      item: entry.item,
    })),
  }
}

export interface FaqJsonLdItem {
  question: string
  answer: string
}

/**
 * Builds a `FAQPage` Schema.org graph strictly from visibly rendered Q&As (`S09-004`).
 * Returns `null` when no valid Q&A pairs are provided.
 */
export function buildFaqPageJsonLd(
  faqs: ReadonlyArray<FaqJsonLdItem>
): Record<string, unknown> | null {
  const validFaqs = faqs
    .map((item) => ({
      question: (item.question || "").trim(),
      answer: (item.answer || "").trim(),
    }))
    .filter((item) => item.question.length > 0 && item.answer.length > 0)

  if (validFaqs.length === 0) {
    return null
  }

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: validFaqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  }
}

export interface UmrahDepartureJsonLdInput {
  departureDate: string
  returnDate?: string | null
  totalSeats: number
  bookedSeats: number
  status: string
  sharingPriceOverridePkr?: number | null
  quintPriceOverridePkr?: number | null
  quadPriceOverridePkr?: number | null
  triplePriceOverridePkr?: number | null
  doublePriceOverridePkr?: number | null
}

export interface UmrahMatrixPriceRangeJsonLdInput {
  lowPricePkr: number
  highPricePkr: number
  offerCount: number
}

export interface UmrahPackageJsonLdInput {
  slug: string
  title: string
  description?: string | null
  durationDays: number
  makkahNights: number
  madinahNights: number
  makkahHotelName?: string | null
  madinahHotelName?: string | null
  sharingPricePkr?: number | null
  quintPricePkr?: number | null
  quadPricePkr?: number | null
  triplePricePkr?: number | null
  doublePricePkr?: number | null
  isActive?: boolean
  departures?: ReadonlyArray<UmrahDepartureJsonLdInput>
  matrixPriceRange?: UmrahMatrixPriceRangeJsonLdInput | null
  stays?: readonly PublicFlightHotelStayLegDto[]
  arrivalAirportCode?: string | null
  citySequence?: string | null
}

/**
 * Builds truthful `TouristTrip` + `AggregateOffer` JSON-LD for `/umrah-packages/[slug]` (`OD-09`, `OD-10`, `S09-003`).
 * Filters `price > 0`, derives `InStock`/`SoldOut` from future PKT departures, and omits `offers` if no positive PKR prices exist.
 */
export function buildUmrahPackageJsonLd(
  pkg: UmrahPackageJsonLdInput,
  departuresOverride?: ReadonlyArray<UmrahDepartureJsonLdInput>
): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/umrah-packages/${encodeURIComponent(pkg.slug)}`
  const departures = departuresOverride ?? pkg.departures ?? []
  const todayPkt = getTodayPktIsoDate()

  const futureDepartures = departures.filter(
    (dep) =>
      dep.departureDate >= todayPkt &&
      dep.status !== "closed" &&
      dep.status !== "cancelled"
  )

  const hasOpenFutureSeat = futureDepartures.some(
    (dep) =>
      (dep.status === "open" || dep.status === "filling_fast") &&
      dep.totalSeats - dep.bookedSeats > 0
  )

  const tierEntries: Array<{ name: string; price: number }> = [
    { name: "Sharing Occupancy", price: Number(pkg.sharingPricePkr ?? 0) },
    { name: "Quint Room Occupancy", price: Number(pkg.quintPricePkr ?? 0) },
    { name: "Quad Room Occupancy", price: Number(pkg.quadPricePkr ?? 0) },
    { name: "Triple Room Occupancy", price: Number(pkg.triplePricePkr ?? 0) },
    { name: "Double Room Occupancy", price: Number(pkg.doublePricePkr ?? 0) },
  ].filter((tier) => Number.isFinite(tier.price) && tier.price > 0)

  const overridePrices: number[] = []
  for (const dep of futureDepartures) {
    for (const candidate of [
      dep.sharingPriceOverridePkr,
      dep.quintPriceOverridePkr,
      dep.quadPriceOverridePkr,
      dep.triplePriceOverridePkr,
      dep.doublePriceOverridePkr,
    ]) {
      const value = Number(candidate ?? 0)
      if (Number.isFinite(value) && value > 0) {
        overridePrices.push(Math.round(value))
      }
    }
  }

  const isActive = pkg.isActive !== false
  const availabilityUrl =
    hasOpenFutureSeat || departures.length === 0
      ? "https://schema.org/InStock"
      : "https://schema.org/SoldOut"

  const earliestUpcomingDate = futureDepartures
    .map((d) => d.departureDate)
    .sort()[0]

  const hasValidMatrixRange =
    pkg.matrixPriceRange != null &&
    Number.isFinite(pkg.matrixPriceRange.lowPricePkr) &&
    pkg.matrixPriceRange.lowPricePkr > 0

  const fallbackPositivePrices = [
    ...tierEntries.map((t) => t.price),
    ...overridePrices,
  ]

  let offersBlock: Record<string, unknown> | undefined
  if (isActive && (hasValidMatrixRange || fallbackPositivePrices.length > 0)) {
    const lowPrice = hasValidMatrixRange
      ? Math.round(pkg.matrixPriceRange!.lowPricePkr)
      : Math.min(...fallbackPositivePrices)
    const rawHigh = hasValidMatrixRange
      ? Number.isFinite(pkg.matrixPriceRange!.highPricePkr) &&
        pkg.matrixPriceRange!.highPricePkr > 0
        ? Math.round(pkg.matrixPriceRange!.highPricePkr)
        : lowPrice
      : Math.max(...fallbackPositivePrices)
    const highPrice = Math.max(lowPrice, rawHigh)
    const offerCount = hasValidMatrixRange
      ? Number.isFinite(pkg.matrixPriceRange!.offerCount) &&
        pkg.matrixPriceRange!.offerCount > 0
        ? Math.round(pkg.matrixPriceRange!.offerCount)
        : Math.max(tierEntries.length, 1)
      : tierEntries.length > 0
        ? tierEntries.length
        : overridePrices.length

    offersBlock = {
      "@type": "AggregateOffer",
      priceCurrency: "PKR",
      lowPrice,
      highPrice,
      offerCount,
      availability: availabilityUrl,
      url: canonicalUrl,
      ...(tierEntries.length > 0
        ? {
            offers: tierEntries.map((tier) => ({
              "@type": "Offer",
              name: tier.name,
              price: tier.price,
              priceCurrency: "PKR",
              availability: availabilityUrl,
              url: canonicalUrl,
              ...(earliestUpcomingDate
                ? { validThrough: earliestUpcomingDate }
                : {}),
            })),
          }
        : {}),
    }
  }

  const startsInMadinah =
    pkg.arrivalAirportCode?.trim().toUpperCase() === "MED" ||
    Boolean(pkg.citySequence?.trim().toLowerCase().startsWith("madinah")) ||
    (pkg.madinahNights > 0 && pkg.makkahNights === 0)

  const descriptionText =
    pkg.description?.trim() ||
    (startsInMadinah
      ? `${pkg.durationDays}-day guided Umrah group package (${pkg.madinahNights} nights Madinah, ${pkg.makkahNights} nights Makkah) curated by Al Ramlah Travels Lahore.`
      : `${pkg.durationDays}-day guided Umrah group package (${pkg.makkahNights} nights Makkah, ${pkg.madinahNights} nights Madinah) curated by Al Ramlah Travels Lahore.`)

  const dynamicStays = (pkg.stays ?? []).filter(
    (leg) => leg && Number.isFinite(leg.nights) && leg.nights > 0
  )

  const fallbackStops: Array<{
    city: "makkah" | "madinah"
    nights: number
    hotelName?: string | null
  }> = startsInMadinah
    ? [
        ...(pkg.madinahNights > 0 || pkg.makkahNights <= 0
          ? [
              {
                city: "madinah" as const,
                nights: pkg.madinahNights,
                hotelName: pkg.madinahHotelName,
              },
            ]
          : []),
        ...(pkg.makkahNights > 0
          ? [
              {
                city: "makkah" as const,
                nights: pkg.makkahNights,
                hotelName: pkg.makkahHotelName,
              },
            ]
          : []),
      ]
    : [
        ...(pkg.makkahNights > 0 || pkg.madinahNights <= 0
          ? [
              {
                city: "makkah" as const,
                nights: pkg.makkahNights,
                hotelName: pkg.makkahHotelName,
              },
            ]
          : []),
        ...(pkg.madinahNights > 0
          ? [
              {
                city: "madinah" as const,
                nights: pkg.madinahNights,
                hotelName: pkg.madinahHotelName,
              },
            ]
          : []),
      ]

  const itineraryElement =
    dynamicStays.length > 0
      ? dynamicStays.map((leg, idx) => {
          const cityLabel = leg.city === "madinah" ? "Madinah" : "Makkah"
          const hotelLabel = leg.hotelName?.trim()
          const orSimilarSuffix = leg.orSimilar ? " (or similar)" : ""
          return {
            "@type": "ListItem",
            position: idx + 1,
            item: {
              "@type": "TouristDestination",
              name: hotelLabel
                ? `${leg.nights} Nights in ${cityLabel} — ${hotelLabel}${orSimilarSuffix}`
                : `${leg.nights} Nights in ${cityLabel}`,
            },
          }
        })
      : fallbackStops.map((stop, idx) => {
          const cityLabel = stop.city === "madinah" ? "Madinah" : "Makkah"
          return {
            "@type": "ListItem",
            position: idx + 1,
            item: {
              "@type": "TouristDestination",
              name: stop.hotelName
                ? `${cityLabel} Stay (${stop.nights} Nights — ${stop.hotelName})`
                : `${cityLabel} Stay (${stop.nights} Nights)`,
            },
          }
        })

  return stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "TouristTrip",
    "@id": `${canonicalUrl}#trip`,
    name: pkg.title,
    description: descriptionText,
    url: canonicalUrl,
    touristType: "Umrah Pilgrims",
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    itinerary: {
      "@type": "ItemList",
      numberOfItems: itineraryElement.length,
      itemListElement: itineraryElement,
    },
    offers: offersBlock,
  }) as Record<string, unknown>
}

export const buildTouristTripJsonLd = buildUmrahPackageJsonLd

export interface HajjServiceJsonLdInput {
  slug: string
  title: string
  maktabTier: string
  durationDays: number
  regulatoryDisclaimer?: string | null
}

/**
 * Builds truthful `Service` JSON-LD for `/hajj-2027` pre-registration (`OD-09e`).
 * Strictly omits binding `Offer.price` and `InStock` availability on indicative pre-registration tiers.
 */
export function buildHajjServiceJsonLd(
  packages?: ReadonlyArray<HajjServiceJsonLdInput>
): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/hajj-2027`
  const activeTiers = packages ?? []

  return stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${canonicalUrl}#service`,
    name: "Hajj 2027 Pre-Registration & Maktab Advisory",
    serviceType: "Hajj Pilgrimage Pre-Registration & Consultation",
    url: canonicalUrl,
    description:
      "Indicative Hajj 2027 Maktab A+, A, B & C pre-registration and scholar-guided consultation for Pakistani and overseas diaspora pilgrims, subject to Saudi Ministry of Hajj & Umrah and Pakistan MORA quota announcements.",
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    areaServed: [
      { "@type": "Country", name: "Pakistan" },
      { "@type": "Country", name: "United Kingdom" },
      { "@type": "Country", name: "United States" },
      { "@type": "Country", name: "Canada" },
      { "@type": "Country", name: "United Arab Emirates" },
    ],
    ...(activeTiers.length > 0
      ? {
          hasOfferCatalog: {
            "@type": "OfferCatalog",
            name: "Hajj 2027 Indicative Maktab Tiers (Pre-Registration Only)",
            itemListElement: activeTiers.map((tier, idx) => ({
              "@type": "ListItem",
              position: idx + 1,
              name: `${tier.title} (Maktab ${tier.maktabTier}, ${tier.durationDays} Days — Indicative Pre-Registration)`,
            })),
          },
        }
      : {}),
  }) as Record<string, unknown>
}

export interface VisaRateJsonLdInput {
  tier: string
  label: string
  fixedAdultPkr: number
  minDays: number
  maxDays: number
}

/**
 * Builds `Service` JSON-LD for `/umrah-visa` (`OD-09b`).
 * Only emits fixed `Offer` items when `fixedAdultPkr > 0` for standalone Visa-Only processing.
 */
export function buildVisaServiceJsonLd(
  rates?: ReadonlyArray<VisaRateJsonLdInput>
): Record<string, unknown> {
  const canonicalUrl = `${CANONICAL_ORIGIN}/umrah-visa`
  const validRates = (rates ?? []).filter(
    (rate) => Number.isFinite(rate.fixedAdultPkr) && rate.fixedAdultPkr > 0
  )

  return stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${canonicalUrl}#service`,
    name: "Saudi Arabia Umrah E-Visa Processing from Pakistan",
    serviceType: "Umrah E-Visa & Mandatory Medical Insurance Processing",
    url: canonicalUrl,
    description:
      "Official Saudi Arabia short-term (up to 30 days) and long-term (31 to 90 days) Umrah e-visa processing in PKR with mandatory Saudi health insurance and Saudi Visa Bio app guidance.",
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    areaServed: {
      "@type": "Country",
      name: "Pakistan",
    },
    ...(validRates.length > 0
      ? {
          offers: validRates.map((rate) => ({
            "@type": "Offer",
            name: `${rate.label} (${rate.minDays}–${rate.maxDays} Days KSA Stay — Adult Visa-Only)`,
            price: rate.fixedAdultPkr,
            priceCurrency: "PKR",
            url: canonicalUrl,
          })),
        }
      : {}),
  }) as Record<string, unknown>
}

export interface HotelJsonLdInput {
  name: string
  starRating?: number | null
  distanceLabel: string
  slug?: string | null
  googleMapsUrl?: string | null
  latitude?: number | null
  longitude?: number | null
  accessType?: string | null
  imageUrl?: string | null
  amenities?: ReadonlyArray<string> | null
}

function deriveHotelSpokeSlugForJsonLd(
  name: string,
  explicitSlug?: string | null
): string {
  const explicit = explicitSlug?.trim()
  if (explicit) return explicit
  const formatted = formatHotelDisplayName(name)
  return (
    normalizeRouteSlug(formatted, 100) ||
    normalizeRouteSlug(name, 100) ||
    "haramain-hotel"
  )
}

/**
 * Builds `ItemList` of `LodgingBusiness` entities for `/hotels/makkah` & `/hotels/madinah` (`OD-09c`, `OD-10`, `E-063`).
 * Capped at 50 items, omits volatile `Offer.price`, unverified `AggregateRating`, and `"0-star"` / `"null-star"` strings.
 */
export function buildHotelItemListJsonLd(
  city: "makkah" | "madinah",
  hotels: ReadonlyArray<HotelJsonLdInput>
): Record<string, unknown> {
  const cityLabel = city === "makkah" ? "Makkah" : "Madinah"
  const canonicalUrl = `${CANONICAL_ORIGIN}/hotels/${city}`
  const cappedHotels = hotels.slice(0, 50)

  return stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${cityLabel} Haramain Hotels Curated by Al Ramlah Travels`,
    url: canonicalUrl,
    numberOfItems: cappedHotels.length,
    itemListElement: cappedHotels.map((hotel, idx) => {
      const validStars =
        typeof hotel.starRating === "number" &&
        Number.isFinite(hotel.starRating) &&
        hotel.starRating > 0
          ? Math.round(hotel.starRating)
          : null
      const resolvedSlug = deriveHotelSpokeSlugForJsonLd(hotel.name, hotel.slug)
      const spokeUrl = `${CANONICAL_ORIGIN}/hotels/${city}/${encodeURIComponent(resolvedSlug)}`
      const hasValidCoords =
        typeof hotel.latitude === "number" &&
        Number.isFinite(hotel.latitude) &&
        typeof hotel.longitude === "number" &&
        Number.isFinite(hotel.longitude) &&
        (hotel.latitude !== 0 || hotel.longitude !== 0)

      return {
        "@type": "ListItem",
        position: idx + 1,
        item: {
          "@type": "LodgingBusiness",
          name: hotel.name,
          url: spokeUrl,
          description:
            validStars !== null
              ? `${validStars}-star ${cityLabel} pilgrimage accommodation (${hotel.distanceLabel}).`
              : `${cityLabel} pilgrimage accommodation (${hotel.distanceLabel}).`,
          ...(isHttpsUrl(hotel.imageUrl) ? { image: hotel.imageUrl } : {}),
          ...(isHttpsUrl(hotel.googleMapsUrl)
            ? { hasMap: hotel.googleMapsUrl.trim() }
            : {}),
          ...(hasValidCoords
            ? {
                geo: {
                  "@type": "GeoCoordinates",
                  latitude: hotel.latitude,
                  longitude: hotel.longitude,
                },
              }
            : {}),
          ...(validStars !== null
            ? {
                starRating: {
                  "@type": "Rating",
                  ratingValue: validStars,
                  bestRating: 5,
                },
              }
            : {}),
          address: {
            "@type": "PostalAddress",
            addressLocality: cityLabel,
            addressCountry: "SA",
          },
          ...(hotel.amenities && hotel.amenities.length > 0
            ? {
                amenityFeature: hotel.amenities.map((amenity) => ({
                  "@type": "LocationFeatureSpecification",
                  name: amenity,
                  value: true,
                })),
              }
            : {}),
        },
      }
    }),
  }) as Record<string, unknown>
}

export interface TouristAttractionJsonLdInput {
  name: string
  arabicName?: string | null
  description?: string | null
  city: "makkah" | "madinah"
  imageUrl?: string | null
}

/**
 * Builds `ItemList` of `TouristAttraction` sacred Ziyarat sites (`OD-09`, `OD-10`).
 * Strictly omits fabricated `Offer.price` and `AggregateRating`.
 */
export function buildTouristAttractionListJsonLd(
  city: "makkah" | "madinah" | "all",
  places: ReadonlyArray<TouristAttractionJsonLdInput>
): Record<string, unknown> {
  const canonicalUrl =
    city === "all"
      ? `${CANONICAL_ORIGIN}/ziyarat`
      : `${CANONICAL_ORIGIN}/ziyarat/${city}`
  const listTitle =
    city === "all"
      ? "Sacred Ziyarat Landmarks of Makkah & Madinah"
      : `Sacred ${city === "makkah" ? "Makkah" : "Madinah"} Ziyarat Landmarks`

  return stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listTitle,
    url: canonicalUrl,
    numberOfItems: places.length,
    itemListElement: places.map((place, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      item: {
        "@type": "TouristAttraction",
        name: place.name,
        ...(place.arabicName?.trim()
          ? { alternateName: place.arabicName.trim() }
          : {}),
        ...(place.description?.trim()
          ? { description: place.description.trim() }
          : {}),
        ...(isHttpsUrl(place.imageUrl) ? { image: place.imageUrl } : {}),
        address: {
          "@type": "PostalAddress",
          addressLocality: place.city === "makkah" ? "Makkah" : "Madinah",
          addressCountry: "SA",
        },
      },
    })),
  }) as Record<string, unknown>
}

export const buildZiyaratItemListJsonLd = buildTouristAttractionListJsonLd

export interface GroupTicketJsonLdInput {
  ticketCode: string
  category: string
  isRoundTrip: boolean
  originCode: string
  destinationCode: string
  sector: string
  airlineNameSnapshot: string
  airline?: { name: string; iataCode: string } | null
  outboundFlightNumber: string
  outboundDate: string
  outboundTime?: string | null
  returnFlightNumber?: string | null
  returnDate?: string | null
  totalSeats: number
  bookedSeats: number
  seatsRemaining?: number
  status: string
  adultPricePkr: number
  isDirect?: boolean
  stopsCount?: number
  viaAirportCode?: string | null
}

/**
 * Formats an ISO date (`YYYY-MM-DD`) and optional PKT clock string (`HH:MM` or `HH:MM:SS`)
 * into a strictly valid ISO-8601 datetime (`YYYY-MM-DDTHH:MM:SS+05:00`) without duplicating `:00`
 * seconds (`DEDUP-15`). Falls back cleanly to the date string when time is absent or unparseable.
 */
export function formatPktIsoDateTime(
  dateIso: string | null | undefined,
  timeStr?: string | null
): string {
  const cleanDate = (dateIso ?? "").trim()
  if (!cleanDate) {
    return ""
  }
  const rawTime = (timeStr ?? "").trim()
  if (!rawTime || /^tba$/i.test(rawTime)) {
    return cleanDate
  }
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(rawTime)
  if (!match) {
    return cleanDate
  }
  const hh = match[1]!.padStart(2, "0")
  const mm = match[2]!.padStart(2, "0")
  const ss = (match[3] ?? "00").padStart(2, "0")
  return `${cleanDate}T${hh}:${mm}:${ss}+05:00`
}

const GROUP_TICKETS_JSON_LD_CAP = 40

function selectRepresentativeTicketsForJsonLd(
  validTickets: ReadonlyArray<GroupTicketJsonLdInput>
): GroupTicketJsonLdInput[] {
  if (validTickets.length <= GROUP_TICKETS_JSON_LD_CAP) {
    return [...validTickets]
  }

  const sortedByPrice = [...validTickets].sort(
    (a, b) =>
      a.adultPricePkr - b.adultPricePkr ||
      (a.outboundDate < b.outboundDate
        ? -1
        : a.outboundDate > b.outboundDate
          ? 1
          : 0) ||
      (a.ticketCode < b.ticketCode ? -1 : a.ticketCode > b.ticketCode ? 1 : 0)
  )

  const selected: GroupTicketJsonLdInput[] = []
  const selectedRefs = new Set<GroupTicketJsonLdInput>()
  const seenCorridors = new Set<string>()

  // Prioritize the cheapest ticket per distinct originCode->destCode corridor first
  for (const ticket of sortedByPrice) {
    if (selected.length >= GROUP_TICKETS_JSON_LD_CAP) break
    const corridorKey = `${ticket.originCode.trim().toUpperCase()}->${ticket.destinationCode.trim().toUpperCase()}`
    if (!seenCorridors.has(corridorKey)) {
      seenCorridors.add(corridorKey)
      selected.push(ticket)
      selectedRefs.add(ticket)
    }
  }

  // Fill remaining slots up to 40 sorted by lowest adultPricePkr
  if (selected.length < GROUP_TICKETS_JSON_LD_CAP) {
    for (const ticket of sortedByPrice) {
      if (selected.length >= GROUP_TICKETS_JSON_LD_CAP) break
      if (!selectedRefs.has(ticket)) {
        selected.push(ticket)
        selectedRefs.add(ticket)
      }
    }
  }

  return selected
}

/**
 * Builds `CollectionPage` + `ItemList` of fixed-PKR group air ticket `Offer`s for `/group-tickets` (`Spec 0032`, `CONST-SEO-03`, `Spec 0052`).
 * Caps `itemListElement` at `<= 40` representative/cheapest-per-corridor tickets while keeping `numberOfItems` truthful.
 * Strictly omits wholesale net tariffs, vendor identifiers, and fabricated `AggregateRating` / `Review`.
 */
export function buildGroupTicketsHubJsonLd(
  tickets: ReadonlyArray<GroupTicketJsonLdInput>,
  companyInfo?: Partial<CompanyInfo> | null
): ReadonlyArray<Record<string, unknown>> {
  const info = {
    ...DEFAULT_COMPANY_INFO,
    ...(companyInfo ?? {}),
  }
  const agencyName = info.agencyName || DEFAULT_COMPANY_INFO.agencyName
  const hubUrl = `${CANONICAL_ORIGIN}/group-tickets`
  const listId = `${hubUrl}#itemlist`

  const validTickets = tickets.filter(
    (t) => Number.isFinite(t.adultPricePkr) && t.adultPricePkr > 0
  )
  const representativeTickets =
    selectRepresentativeTicketsForJsonLd(validTickets)

  const collectionPage = stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${hubUrl}#collection`,
    url: hubUrl,
    name: `Confirmed Group Air Tickets from Pakistan | ${agencyName}`,
    description:
      "Confirmed Umrah, KSA, UAE, Gulf, and UK group air ticket blocks from Lahore, Karachi, and Islamabad in Pakistani Rupees (PKR).",
    inLanguage: "en-PK",
    isPartOf: {
      "@id": WEBSITE_JSONLD_ID,
    },
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    mainEntity: {
      "@id": listId,
    },
  }) as Record<string, unknown>

  const itemList = stripUndefinedDeep({
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": listId,
    name: "Confirmed Group Air Tickets Inventory in PKR",
    url: hubUrl,
    numberOfItems: validTickets.length,
    itemListElement: representativeTickets.map((ticket, index) => {
      const remaining =
        typeof ticket.seatsRemaining === "number"
          ? ticket.seatsRemaining
          : Math.max(0, ticket.totalSeats - ticket.bookedSeats)
      const isBookable =
        (ticket.status === "open" || ticket.status === "filling_fast") &&
        remaining > 0
      const itemUrl = `${hubUrl}#${encodeURIComponent(ticket.ticketCode)}`
      const departureTimestamp = formatPktIsoDateTime(
        ticket.outboundDate,
        ticket.outboundTime
      )
      const isConnecting =
        ticket.isDirect === false ||
        (typeof ticket.stopsCount === "number" && ticket.stopsCount > 0)
      const viaCode = (ticket.viaAirportCode ?? "").trim().toUpperCase()
      const stopDescriptor = isConnecting
        ? viaCode
          ? `, ${ticket.stopsCount && ticket.stopsCount > 1 ? `${ticket.stopsCount}-Stop` : "1-Stop"} via ${viaCode}`
          : `, ${ticket.stopsCount && ticket.stopsCount > 1 ? `${ticket.stopsCount}-Stop` : "1-Stop"}`
        : ""

      return {
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Offer",
          name: `${ticket.airlineNameSnapshot} ${ticket.sector} (${ticket.isRoundTrip ? "Round-Trip" : "One-Way"}${stopDescriptor} — ${ticket.outboundFlightNumber})`,
          price: Math.round(ticket.adultPricePkr),
          priceCurrency: "PKR",
          availability: isBookable
            ? "https://schema.org/InStock"
            : "https://schema.org/SoldOut",
          url: itemUrl,
          validThrough: ticket.outboundDate,
          seller: {
            "@id": ORGANIZATION_JSONLD_ID,
          },
          itemOffered: {
            "@type": "Flight",
            name: `${ticket.sector}${stopDescriptor ? ` (${stopDescriptor.slice(2)})` : ""} (${ticket.outboundFlightNumber})`,
            flightNumber: ticket.outboundFlightNumber,
            provider: {
              "@type": "Airline",
              name: ticket.airline?.name ?? ticket.airlineNameSnapshot,
              ...(ticket.airline?.iataCode
                ? { iataCode: ticket.airline.iataCode }
                : {}),
            },
            departureAirport: {
              "@type": "Airport",
              iataCode: ticket.originCode,
            },
            arrivalAirport: {
              "@type": "Airport",
              iataCode: ticket.destinationCode,
            },
            departureTime: departureTimestamp,
          },
        },
      }
    }),
  }) as Record<string, unknown>

  return [collectionPage, itemList]
}
