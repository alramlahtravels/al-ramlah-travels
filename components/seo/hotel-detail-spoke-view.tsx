import * as React from "react"
import Link from "next/link"
import {
  ArrowLeft,
  ArrowRight,
  Bus,
  CheckCircle2,
  ExternalLink,
  Footprints,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
} from "lucide-react"
import { ArabicText } from "@/components/public/arabic-text"
import { HotelGalleryLightbox } from "@/components/public/hotel-gallery-lightbox"
import { QuickHotelQuoteDrawer } from "@/components/public/quick-hotel-quote-drawer"
import { formatPkr } from "@/components/public/public-utils"
import { HotelSpokeFlightCards } from "@/components/public/umrah/hotel-spoke-flight-cards"
import {
  formatMealPlansSummary,
  formatRoomTypesSummary,
} from "@/components/seo/guides-hotels-data"
import {
  DEFAULT_COMPANY_INFO,
  formatPkPhoneDisplay,
  toTelHref,
  type CompanyInfo,
} from "@/lib/company-info"
import {
  BRAND_ARABIC_NAME,
  LIVE_RATE_CONFIRMATION_LABEL,
} from "@/lib/constants/brand"
import {
  collectSafeHotelGalleryUrls,
  formatHotelDistanceFromMosque,
  sanitizeGoogleMapsUrl,
} from "@/lib/domain/hotel-canonical"
import type { HotelDetailSpokeData } from "@/lib/seo/hotel-spokes"
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld"

export interface HotelDetailSpokeViewProps {
  data: HotelDetailSpokeData
  companyInfo?: Partial<CompanyInfo> | null
}

function formatHotelLocationClause(formattedDistance: string): string {
  const trimmed = formattedDistance.trim()
  if (!trimmed) return ""
  if (
    !/^24\/7\b/i.test(trimmed) &&
    (/^\d/.test(trimmed) ||
      /^(?:near|steps|adjacent|opposite|across|next)\b/i.test(trimmed))
  ) {
    return `located ${trimmed}`
  }
  const normalized = trimmed
    .replace(/^Shuttle Service\b/i, "shuttle service")
    .replace(/^Walking Access\b/i, "walking access")
    .replace(/^Direct Access\b/i, "direct access")
    .replace(/^Courtyard Access\b/i, "courtyard access")
    .replace(/^Distance on request\b/i, "distance on request")
  const shouldLowercaseFirst =
    /^[A-Z][a-z]+\b/.test(normalized) &&
    !/^(?:Haram|Masjid|Makkah|Madinah|Abraj|Clock|Markaziyah|Jabal|Ajyad|Kudai|King)\b/.test(
      normalized
    )
  const finalPhrase = shouldLowercaseFirst
    ? `${normalized.charAt(0).toLowerCase()}${normalized.slice(1)}`
    : normalized
  return `with ${finalPhrase}`
}

function buildHotelJsonLd(data: HotelDetailSpokeData): Record<string, unknown> {
  const { hotel, cityLabel, canonicalUrl, displayName, sacredMosqueName } = data
  const galleryImages = collectSafeHotelGalleryUrls(
    hotel.imageUrl,
    hotel.galleryUrls
  )
  const httpsImages = galleryImages.filter((url) => url.startsWith("https://"))

  const safeMapsUrl = sanitizeGoogleMapsUrl(hotel.googleMapsUrl)
  const hasGeoCoordinates =
    typeof hotel.latitude === "number" &&
    Number.isFinite(hotel.latitude) &&
    typeof hotel.longitude === "number" &&
    Number.isFinite(hotel.longitude)

  const starRating = hotel.starRating ?? 0
  const distanceMetricDisplay =
    hotel.distanceMeters === null
      ? hotel.distanceLabel || "Distance on request"
      : data.distanceMetricLabel
  const formattedDistance = formatHotelDistanceFromMosque(
    distanceMetricDisplay,
    sacredMosqueName
  )
  const locationClause = formatHotelLocationClause(formattedDistance)

  const alternateNames = data.alternateNames ?? []

  return {
    "@context": "https://schema.org",
    "@type": "Hotel",
    "@id": `${canonicalUrl}#hotel`,
    name: displayName,
    ...(alternateNames.length > 0
      ? {
          alternateName:
            alternateNames.length === 1 ? alternateNames[0] : alternateNames,
        }
      : {}),
    url: canonicalUrl,
    description:
      starRating >= 1
        ? `${starRating}-star ${cityLabel} pilgrimage hotel ${locationClause} (${data.accessSummary}).`
        : `${cityLabel} pilgrimage hotel ${locationClause} (${data.accessSummary}).`,
    address: {
      "@type": "PostalAddress",
      addressLocality: cityLabel,
      addressCountry: "SA",
    },
    ...(galleryImages.length > 0 && httpsImages.length === 1
      ? { image: httpsImages[0] }
      : galleryImages.length > 0 && httpsImages.length > 1
        ? { image: httpsImages }
        : {}),
    ...(safeMapsUrl ? { hasMap: safeMapsUrl } : {}),
    ...(hasGeoCoordinates
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: hotel.latitude,
            longitude: hotel.longitude,
          },
        }
      : {}),
    ...(starRating >= 1
      ? {
          starRating: {
            "@type": "Rating",
            ratingValue: starRating,
            bestRating: 5,
          },
        }
      : {}),
    ...(hotel.amenities.length > 0
      ? {
          amenityFeature: hotel.amenities.map((amenity) => ({
            "@type": "LocationFeatureSpecification",
            name: amenity,
            value: true,
          })),
        }
      : {}),
  }
}

export function HotelDetailSpokeView({
  data,
  companyInfo,
}: HotelDetailSpokeViewProps): React.ReactElement {
  const { hotel, city, cityLabel, displayName } = data
  const starRating = hotel.starRating ?? 0
  const distanceMetricDisplay =
    hotel.distanceMeters === null
      ? hotel.distanceLabel || "Distance on request"
      : data.distanceMetricLabel
  const formattedDistance = formatHotelDistanceFromMosque(
    distanceMetricDisplay,
    data.sacredMosqueName
  )
  const primaryWhatsapp =
    companyInfo?.primaryWhatsapp ?? DEFAULT_COMPANY_INFO.primaryWhatsapp
  const secondaryPhone =
    companyInfo?.secondaryPhone ?? DEFAULT_COMPANY_INFO.secondaryPhone
  const customBuilderHref = `/custom-umrah?preset=hotels_only&hotelId=${encodeURIComponent(hotel.id)}`

  const hotelJsonLd = buildHotelJsonLd(data)
  const faqJsonLd = buildFaqPageJsonLd(data.faqs)
  const safeMapsUrl = sanitizeGoogleMapsUrl(hotel.googleMapsUrl)
  const galleryImages = collectSafeHotelGalleryUrls(
    hotel.imageUrl,
    hotel.galleryUrls
  )
  const nearbyAlternatives = data.nearbyPricedAlternatives ?? []
  const alternateNames = data.alternateNames ?? []

  return (
    <div className="min-h-screen bg-background text-foreground">
      <JsonLd data={hotelJsonLd} />
      {faqJsonLd ? <JsonLd data={faqJsonLd} /> : null}
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { label: "Home", href: "/" },
          { label: `${cityLabel} Hotels`, href: `/hotels/${city}` },
          { label: displayName, href: data.canonicalPath },
        ])}
      />

      {/* 1-Band Flat Editorial Header */}
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <Link
            href={`/hotels/${city}`}
            prefetch={false}
            className="inline-flex min-h-8 w-fit items-center gap-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
          >
            <ArrowLeft className="size-3.5 text-gold-text" aria-hidden="true" />
            <span>{cityLabel} Hotels</span>
          </Link>

          <div
            className={
              galleryImages.length > 0
                ? "grid grid-cols-1 items-start gap-8 lg:grid-cols-12"
                : "flex max-w-4xl flex-col"
            }
          >
            <div
              className={
                galleryImages.length > 0
                  ? "flex min-w-0 flex-col gap-4 lg:col-span-7"
                  : "flex min-w-0 flex-col gap-4"
              }
            >
              <div className="flex flex-col gap-2.5">
                <h1 className="font-heading text-2xl font-bold tracking-[-0.025em] text-balance text-primary sm:text-3xl lg:text-4xl">
                  {displayName}
                </h1>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
                  {starRating >= 1 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-gold-text tabular-nums">
                      <Star
                        className="size-3.5 fill-current"
                        aria-hidden="true"
                      />
                      <span>{starRating}-Star</span>
                    </span>
                  ) : null}

                  <span className="font-medium text-foreground tabular-nums">
                    {formattedDistance}
                  </span>

                  {safeMapsUrl ? (
                    <a
                      href={safeMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-7 items-center gap-1 font-semibold text-primary underline decoration-gold-text/60 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                    >
                      <MapPin
                        className="size-3.5 shrink-0 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>Open in Google Maps</span>
                      <ExternalLink
                        className="size-3 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </a>
                  ) : null}
                </div>
              </div>

              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Verified {cityLabel} stay{" "}
                {formatHotelLocationClause(formattedDistance)} (
                {data.accessSummary}).
              </p>

              {alternateNames.length > 0 ? (
                <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  Also searched as:{" "}
                  <span className="font-medium text-foreground">
                    {alternateNames.join(" · ")}
                  </span>
                </p>
              ) : null}

              {hotel.locationNotes ? (
                <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {hotel.locationNotes}
                </p>
              ) : null}

              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border py-4 sm:grid-cols-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Distance
                  </dt>
                  <dd className="text-xs font-semibold text-foreground tabular-nums sm:text-sm">
                    {formattedDistance}
                  </dd>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Access
                  </dt>
                  <dd className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground sm:text-sm">
                    {hotel.accessType === "shuttle" ? (
                      <Bus
                        className="size-3.5 shrink-0 text-gold-text"
                        aria-hidden="true"
                      />
                    ) : (
                      <Footprints
                        className="size-3.5 shrink-0 text-gold-text"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {hotel.accessType === "shuttle"
                        ? "24/7 Shuttle"
                        : "Walking Access"}
                    </span>
                  </dd>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    City
                  </dt>
                  <dd className="flex flex-wrap items-baseline gap-2 text-xs font-semibold text-foreground sm:text-sm">
                    <span>{cityLabel}</span>
                    <ArabicText className="text-xs font-medium text-muted-foreground">
                      {data.arabicCity}
                    </ArabicText>
                  </dd>
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    Room Pricing
                  </dt>
                  <dd className="text-xs font-semibold text-primary sm:text-sm">
                    {LIVE_RATE_CONFIRMATION_LABEL}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-3 pt-1 sm:gap-4">
                <QuickHotelQuoteDrawer
                  hotelName={displayName}
                  hotelSlug={data.hotelSlug}
                  city={data.city}
                  distanceLabel={distanceMetricDisplay}
                  whatsappNumber={primaryWhatsapp}
                  triggerLabel="Request Room Rate"
                  triggerSize="default"
                  triggerClassName="min-h-11 w-full rounded-xl px-6 py-3 text-sm font-bold shadow-xs sm:min-h-12 sm:w-auto"
                />
                <Link
                  href={customBuilderHref}
                  prefetch={false}
                  rel="nofollow"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:min-h-12 sm:w-auto"
                >
                  <span>Customize in full builder</span>
                  <ArrowRight
                    className="size-4 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>

            {galleryImages.length > 0 ? (
              <div className="min-w-0 lg:col-span-5">
                <HotelGalleryLightbox
                  hotelName={displayName}
                  cityLabel={cityLabel}
                  imageUrl={hotel.imageUrl}
                  galleryUrls={hotel.galleryUrls}
                  googleMapsUrl={safeMapsUrl}
                />
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* Promoted Section 1: Active Group Umrah Packages Featuring This Hotel */}
        <section
          aria-labelledby="hotel-packages-heading"
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-col gap-1">
              <h2
                id="hotel-packages-heading"
                className="font-heading text-xl font-bold tracking-[-0.02em] text-balance text-primary sm:text-2xl"
              >
                Active Umrah Packages Featuring {displayName}
              </h2>
              <p className="text-xs text-muted-foreground sm:text-sm">
                Published fixed-departure group packages including stays at{" "}
                {displayName} with confirmed PKR room fares.
              </p>
            </div>
            <Link
              href={`/umrah-packages?q=${encodeURIComponent(displayName)}`}
              prefetch={false}
              rel="nofollow"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 self-start text-xs font-semibold text-primary underline decoration-gold-text/60 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:self-auto"
            >
              <span>Browse full package board</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>

          {(data.matchingFlightCards && data.matchingFlightCards.length > 0) ||
          data.matchingPackages.length > 0 ? (
            <HotelSpokeFlightCards
              hotelDisplayName={displayName}
              city={city}
              flightCards={data.matchingFlightCards}
              fallbackPackages={data.matchingPackages}
              totalMatchingCount={
                data.totalMatchingFlightsCount ??
                (data.matchingFlightCards?.length ||
                  data.matchingPackages.length)
              }
              agencyWhatsapp={primaryWhatsapp}
              browseAllHref={`/umrah-packages?q=${encodeURIComponent(displayName)}`}
            />
          ) : (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col items-start justify-between gap-3 border-y border-border py-5 sm:flex-row sm:items-center">
                <p className="text-sm text-muted-foreground">
                  No fixed-departure group batch currently lists {displayName};
                  request a live room rate or pair exact dates in the builder.
                </p>
                <QuickHotelQuoteDrawer
                  hotelName={displayName}
                  hotelSlug={data.hotelSlug}
                  city={data.city}
                  distanceLabel={distanceMetricDisplay}
                  whatsappNumber={primaryWhatsapp}
                  triggerLabel="Request Room Rate"
                  triggerVariant="outline"
                  triggerSize="default"
                  triggerClassName="min-h-11 shrink-0 rounded-xl px-5 py-2.5 text-sm font-bold"
                />
              </div>

              {nearbyAlternatives.length > 0 ? (
                <div className="flex flex-col gap-4">
                  <h3 className="font-heading text-lg font-bold tracking-[-0.015em] text-balance text-primary">
                    Nearby Priced {cityLabel} Alternatives
                  </h3>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                    {nearbyAlternatives.map((alt) => (
                      <div
                        key={alt.id}
                        className="flex items-start justify-between gap-4 border-b border-border pb-4"
                      >
                        <div className="flex min-w-0 flex-col gap-1">
                          <Link
                            href={`/hotels/${alt.city}/${alt.slug}`}
                            prefetch={false}
                            className="font-heading text-sm font-bold text-primary underline decoration-border underline-offset-4 transition-colors hover:text-gold-text hover:decoration-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none sm:text-base"
                          >
                            {alt.name}
                          </Link>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                            {alt.starRating !== null && alt.starRating >= 1 ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-gold-text">
                                <Star
                                  className="size-3 fill-current"
                                  aria-hidden="true"
                                />
                                <span>{alt.starRating}-Star</span>
                              </span>
                            ) : null}
                            <span>{alt.distanceLabel}</span>
                            <span>
                              {alt.activePackageCount}{" "}
                              {alt.activePackageCount === 1
                                ? "package"
                                : "packages"}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right text-xs tabular-nums sm:text-sm">
                          <span className="font-medium text-muted-foreground">
                            From{" "}
                          </span>
                          <span className="font-mono font-bold text-primary">
                            {formatPkr(alt.lowestPricePkr)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>

        {/* Section 2: Property Amenities & Room Options (omitted when empty) */}
        {hotel.amenities.length > 0 ? (
          <section
            aria-labelledby="hotel-amenities-heading"
            className="flex flex-col gap-4 border-t border-border pt-8"
          >
            <h2
              id="hotel-amenities-heading"
              className="font-heading text-xl font-bold tracking-[-0.02em] text-balance text-primary"
            >
              Property Amenities &amp; Room Options
            </h2>
            <p className="text-xs text-muted-foreground sm:text-sm">
              Rooms:{" "}
              <span className="font-medium text-foreground">
                {formatRoomTypesSummary(
                  hotel.availableRoomTypes,
                  hotel.allowsSharedRooms
                )}
              </span>{" "}
              (
              {hotel.offersDining
                ? formatMealPlansSummary(hotel.availableMealPlans)
                : "Room Only"}
              )
            </p>
            <ul className="flex flex-wrap gap-2">
              {hotel.amenities.map((amenity) => (
                <li
                  key={amenity}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground"
                >
                  <CheckCircle2
                    className="size-3.5 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>{amenity}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Section 3: Hotel FAQs (1:1 Parity with FAQPage JSON-LD) */}
        {data.faqs.length > 0 ? (
          <section
            aria-labelledby="hotel-faq-heading"
            className="flex flex-col gap-5 border-t border-border pt-8"
          >
            <h2
              id="hotel-faq-heading"
              className="font-heading text-xl font-bold tracking-[-0.02em] text-balance text-primary sm:text-2xl"
            >
              Frequently Asked Questions: {displayName}
            </h2>

            <dl className="divide-y divide-border">
              {data.faqs.map((faq) => (
                <div
                  key={faq.question}
                  className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0"
                >
                  <dt className="text-sm font-bold text-primary sm:text-base">
                    {faq.question}
                  </dt>
                  <dd className="text-xs leading-relaxed text-pretty text-muted-foreground sm:text-sm">
                    {faq.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {/* Section 4: Other Hotels in This City & Direct Desk Cross-Links */}
        <footer className="flex flex-col gap-5 border-t border-border pt-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-lg font-bold tracking-[-0.02em] text-balance text-primary">
                More {cityLabel} Hotels Near {data.sacredMosqueName}
              </h2>
              <p className="text-xs text-muted-foreground">
                Al Ramlah Travels (<ArabicText>{BRAND_ARABIC_NAME}</ArabicText>
                ), Askari 10, Lahore Cantt. Desk lines:{" "}
                <a
                  href={toTelHref(primaryWhatsapp)}
                  className="inline-flex min-h-6 items-center font-mono font-semibold text-primary tabular-nums underline decoration-gold-text/60 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
                >
                  {formatPkPhoneDisplay(primaryWhatsapp)}
                </a>{" "}
                or{" "}
                <a
                  href={toTelHref(secondaryPhone)}
                  className="inline-flex min-h-6 items-center font-mono font-semibold text-primary tabular-nums underline decoration-gold-text/60 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
                >
                  {formatPkPhoneDisplay(secondaryPhone)}
                </a>
                .
              </p>
            </div>
            <Link
              href={`/hotels/${city === "makkah" ? "madinah" : "makkah"}`}
              prefetch={false}
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 self-start rounded-xl border border-gold-border bg-secondary px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:self-auto"
            >
              <ShieldCheck
                className="size-3.5 text-gold-text"
                aria-hidden="true"
              />
              <span>
                Compare {city === "makkah" ? "Madinah" : "Makkah"} Hotels
              </span>
            </Link>
          </div>

          {data.siblingHotels.length > 0 ? (
            <nav
              aria-label={`Other ${cityLabel} Haramain hotels`}
              className="flex flex-wrap gap-2"
            >
              {data.siblingHotels.map((sib) => (
                <Link
                  key={sib.slug}
                  href={sib.href}
                  prefetch={false}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                >
                  <span>
                    {sib.starRating !== null && sib.starRating >= 1
                      ? `${sib.name} (${sib.starRating} Star)`
                      : sib.name}
                  </span>
                </Link>
              ))}
            </nav>
          ) : null}

          <nav
            aria-label={`${cityLabel} hotel spoke navigation`}
            className="flex flex-wrap gap-2 border-t border-border pt-4"
          >
            <Link
              href={`/hotels/${city}`}
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              {cityLabel} Hotels Guide
            </Link>
            <Link
              href="/umrah-packages"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              Umrah Packages Hub
            </Link>
            <Link
              href="/umrah-packages/from-lahore"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              Umrah Packages from Lahore
            </Link>
            <Link
              href="/umrah-packages/10-days"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              10 Days Umrah Packages
            </Link>
            <Link
              href="/umrah-packages/15-days"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              15 Days Umrah Packages
            </Link>
            <Link
              href="/umrah-packages/from-lahore/15-days"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              15 Days Umrah from Lahore
            </Link>
            <Link
              href="/umrah-visa"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              Saudi Umrah Visa PKR Rates
            </Link>
            <Link
              href="/group-tickets/lahore-to-jeddah"
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              Lahore to Jeddah Group Tickets
            </Link>
            <Link
              href={`/ziyarat/${city}`}
              prefetch={false}
              className="inline-flex min-h-8 items-center rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              {cityLabel} Ziyarat Sites
            </Link>
            <Link
              href="/contact"
              prefetch={false}
              className="inline-flex min-h-8 items-center gap-1 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
            >
              <Phone className="size-3.5 text-gold-text" aria-hidden="true" />
              <span>Contact Lahore Desk</span>
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  )
}
