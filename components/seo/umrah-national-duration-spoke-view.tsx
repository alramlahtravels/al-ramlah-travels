import * as React from "react"
import Link from "next/link"
import { ArrowRight, Compass, Phone } from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { AirlineLogo } from "@/components/public/airline-logo"
import { FaqAccordionClient } from "@/components/public/faq-accordion-client"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { formatPkr } from "@/components/public/public-utils"
import { FlexibleDurationShowcase } from "@/components/public/umrah/flexible-duration-showcase"
import { UmrahFlightBoard } from "@/components/public/umrah/umrah-flight-board"
import {
  formatPkPhoneDisplay,
  toTelHref,
  type ResolvedCompanyInfo,
} from "@/lib/company-info"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import {
  buildFaqPageJsonLd,
  JsonLd,
  ORGANIZATION_JSONLD_ID,
} from "@/lib/seo/json-ld"
import type { PublicHotelDto } from "@/lib/seo/public-queries"
import type { NationalUmrahDurationPageData } from "@/lib/seo/umrah-facets"

export interface UmrahNationalDurationSpokeViewProps {
  data: NationalUmrahDurationPageData
  company: ResolvedCompanyInfo
  makkahHotels?: ReadonlyArray<PublicHotelDto>
  madinahHotels?: ReadonlyArray<PublicHotelDto>
}

export function buildNationalDurationJsonLd(
  data: NationalUmrahDurationPageData
): Record<string, unknown> {
  const lowPrice =
    data.stats.lowestQuadPkr !== null && data.stats.lowestQuadPkr > 0
      ? Math.round(data.stats.lowestQuadPkr)
      : null

  if (data.stats.matchingFlightsCount > 0 && lowPrice !== null) {
    const highCandidate =
      data.stats.highestPkr !== null && data.stats.highestPkr >= lowPrice
        ? Math.round(data.stats.highestPkr)
        : lowPrice

    return {
      "@context": "https://schema.org",
      "@type": "Product",
      "@id": `${data.canonicalUrl}#product`,
      name: data.h1,
      description: data.heroLead,
      url: data.canonicalUrl,
      brand: {
        "@type": "Brand",
        name: "Al Ramlah Travels",
      },
      manufacturer: {
        "@id": ORGANIZATION_JSONLD_ID,
      },
      category: "Umrah Travel Packages",
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "PKR",
        lowPrice,
        highPrice: highCandidate,
        offerCount: data.stats.matchingFlightsCount,
        availability: "https://schema.org/InStock",
        url: data.canonicalUrl,
      },
    }
  }

  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${data.canonicalUrl}#service`,
    name: data.h1,
    description: data.heroLead,
    url: data.canonicalUrl,
    serviceType: "Umrah Travel Packages",
    provider: {
      "@id": ORGANIZATION_JSONLD_ID,
    },
    areaServed: {
      "@type": "Country",
      name: "Pakistan",
    },
  }
}

export function UmrahNationalDurationSpokeView({
  data,
  company,
  makkahHotels,
  madinahHotels,
}: UmrahNationalDurationSpokeViewProps): React.ReactElement {
  const { facet, stats } = data
  const customBuilderHref = `/custom-umrah?preset=complete_umrah&nights=${facet.plannerNights}`
  const primaryTelHref = toTelHref(company.primaryWhatsapp)
  const primaryPhoneDisplay = formatPkPhoneDisplay(company.primaryWhatsapp)

  const productJsonLd = buildNationalDurationJsonLd(data)
  const faqJsonLd = buildFaqPageJsonLd(data.faqs)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <JsonLd data={productJsonLd} />
      {faqJsonLd ? <JsonLd data={faqJsonLd} /> : null}

      <PublicPageHeader
        container="page"
        breadcrumbs={[
          { label: "Umrah Packages", href: "/umrah-packages" },
          { label: `${facet.label} Umrah Packages`, href: data.canonicalPath },
        ]}
        arabicText={BRAND_ARABIC_NAME}
        title={data.h1}
        description={data.heroLead}
      />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 pt-3.5 pb-10 sm:px-6 sm:pt-4 sm:pb-12 lg:px-8">
        {/* Compact Inline Duration Switcher */}
        <nav
          aria-label="Switch Umrah package duration"
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/umrah-packages"
              className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
            >
              All Durations
            </Link>
            {data.siblingDurations.map((sib) => {
              const isActive = sib.slug === facet.slug
              return (
                <Link
                  key={sib.slug}
                  href={sib.href}
                  aria-current={isActive ? "page" : undefined}
                  className={
                    isActive
                      ? "inline-flex min-h-9 items-center gap-1 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
                      : "inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary tabular-nums transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                  }
                >
                  <span>{sib.label}</span>
                  {sib.flightsCount > 0 ? (
                    <span
                      className={
                        isActive
                          ? "font-mono text-primary-foreground/85 tabular-nums"
                          : "font-mono text-muted-foreground tabular-nums"
                      }
                    >
                      ({sib.flightsCount})
                    </span>
                  ) : null}
                </Link>
              )
            })}
          </div>

          {stats.matchingFlightsCount > 0 ? (
            <Link
              href={customBuilderHref}
              rel="nofollow"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-gold-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
            >
              <Compass className="size-3.5 text-gold-text" aria-hidden="true" />
              <span>Custom {facet.plannerNights}N Quote</span>
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </nav>

        {/* Results-First Live Board OR Flexible Daily-Departure Showcase */}
        <section
          id="national-duration-board"
          aria-label={
            stats.matchingFlightsCount > 0
              ? `All ${facet.label} Umrah departures from Pakistan`
              : `Flexible ${facet.label} Umrah package configurator`
          }
        >
          {stats.matchingFlightsCount > 0 ? (
            <UmrahFlightBoard
              initialBoard={data.boardData}
              initialFilters={data.boardFilters}
              agencyWhatsapp={company.primaryWhatsapp}
              basePath={data.canonicalPath}
              lockedDurations={
                data.boardFilters.durations.length > 0
                  ? data.boardFilters.durations
                  : undefined
              }
            />
          ) : (
            <FlexibleDurationShowcase
              durationLabel={facet.label}
              plannerNights={facet.plannerNights}
              makkahNights={facet.makkahNights}
              madinahNights={facet.madinahNights}
              lockedGateway={null}
              makkahHotels={makkahHotels}
              madinahHotels={madinahHotels}
              agencyWhatsapp={company.primaryWhatsapp}
            />
          )}
        </section>

        {/* Below-the-Fold City Directory, Trip/Airline Summary & FAQs */}
        <HaramainSectionReveal>
          <div className="flex flex-col gap-8">
            {/* Smart Non-Dead-End Departure Cities Directory */}
            <section
              aria-labelledby="national-gateways-heading"
              className="flex flex-col gap-4 border-t border-border pt-8"
            >
              <div className="flex flex-col gap-1">
                <h2
                  id="national-gateways-heading"
                  className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
                >
                  {facet.label} Umrah Departures by Pakistani City
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Open a city with active group seats to compare fares, or
                  launch a custom daily departure plan from any Pakistani
                  airport.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.gatewayBreakdown.map((gw) => {
                  const hasFlights = gw.flightsCount > 0
                  const href = hasFlights
                    ? gw.href
                    : `/custom-umrah?preset=complete_umrah&departureCity=${gw.airportCode}&nights=${facet.plannerNights}`

                  return (
                    <Link
                      key={gw.citySlug}
                      href={href}
                      rel={hasFlights ? undefined : "nofollow"}
                      className="group flex min-h-16 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-sm font-bold text-primary group-hover:underline">
                          From {gw.cityName}{" "}
                          <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
                            ({gw.airportCode})
                          </span>
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {hasFlights
                            ? `${gw.flightsCount} active flight${gw.flightsCount === 1 ? "" : "s"}`
                            : "Daily flexible commercial flights"}
                        </span>
                      </div>
                      <span
                        className={
                          hasFlights
                            ? "inline-flex shrink-0 items-center gap-1 font-mono text-xs font-bold text-primary tabular-nums"
                            : "inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-gold-text"
                        }
                      >
                        <span>
                          {hasFlights
                            ? gw.lowestPkr !== null && gw.lowestPkr > 0
                              ? formatPkr(gw.lowestPkr)
                              : "View schedule"
                            : "Custom plan"}
                        </span>
                        <ArrowRight
                          className={
                            hasFlights
                              ? "size-3.5 shrink-0 text-primary"
                              : "size-3.5 shrink-0 text-gold-text"
                          }
                          aria-hidden="true"
                        />
                      </span>
                    </Link>
                  )
                })}
              </div>
            </section>

            {/* Compact 2-Column Trip & Airline Summary */}
            <section
              aria-label={`${facet.label} Umrah trip guide and airline options`}
              className="grid grid-cols-1 gap-6 border-t border-border pt-8 lg:grid-cols-12"
            >
              <div className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-6 lg:col-span-7">
                <h2 className="font-heading text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                  {facet.label} Trip Plan, Visa &amp; Rooming
                </h2>
                <div className="mt-1 divide-y divide-border">
                  {data.editorialSections.map((sec) => (
                    <div
                      key={sec.heading}
                      className="flex flex-col gap-1.5 py-4 first:pt-3 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-primary sm:text-base">
                          {sec.heading}
                        </h3>
                        <span className="shrink-0 rounded-md border border-gold-border bg-secondary px-2.5 py-0.5 text-xs font-semibold text-gold-text">
                          {sec.badge}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {sec.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-5 rounded-2xl border border-border bg-card p-6 lg:col-span-5">
                {data.airlineBreakdown.length > 0 ? (
                  <div className="flex flex-col gap-3">
                    <div>
                      <h2 className="font-heading text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                        Airlines Operating {facet.label} Flights
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        Starting adult PKR fare per carrier across active
                        departures.
                      </p>
                    </div>
                    <ul className="divide-y divide-border">
                      {data.airlineBreakdown.map((row) => (
                        <li
                          key={`${row.airlineName}-${row.airlineIata ?? ""}`}
                          className="flex items-center justify-between gap-3 py-3 first:pt-2 last:pb-0"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <AirlineLogo
                              iataCode={row.airlineIata}
                              airlineName={row.airlineName}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-foreground">
                                {row.airlineName}
                                {row.airlineIata ? ` (${row.airlineIata})` : ""}
                              </p>
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {row.flightsCount} flight
                                {row.flightsCount === 1 ? "" : "s"}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-bold text-primary tabular-nums">
                            {row.lowestPkr !== null && row.lowestPkr > 0
                              ? formatPkr(row.lowestPkr)
                              : "On Request"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    <div>
                      <h2 className="font-heading text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                        Daily Airlines &amp; Direct Desk
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        Flexible {facet.label.toLowerCase()} bookings fly daily
                        on commercial schedules.
                      </p>
                    </div>
                    <div className="divide-y divide-border">
                      <div className="flex flex-col gap-1 py-3 first:pt-2">
                        <h3 className="text-sm font-bold text-primary">
                          Full-Service &amp; Direct Airlines
                        </h3>
                        <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                          Daily departures on Saudia (SV), PIA (PK), Flynas
                          (XY), Emirates (EK), and Qatar Airways (QR).
                        </p>
                      </div>
                      <div className="flex flex-col gap-1 py-3">
                        <h3 className="text-sm font-bold text-primary">
                          Jeddah-In, Madinah-Out Routing
                        </h3>
                        <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                          Land in Jeddah (JED) for Makkah first and fly home
                          from Madinah (MED) to skip the 5-hour return highway
                          drive.
                        </p>
                      </div>
                      <div className="flex flex-col gap-2 pt-3">
                        <h3 className="text-sm font-bold text-primary">
                          Askari 10 Lahore Desk
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm">
                          <a
                            href={primaryTelHref}
                            data-call-surface={`national_duration_${facet.slug}`}
                            className="inline-flex min-h-8 items-center gap-1.5 font-mono font-bold text-primary tabular-nums underline decoration-gold-text/60 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
                          >
                            <Phone
                              className="size-3.5 text-gold-text"
                              aria-hidden="true"
                            />
                            <span>{primaryPhoneDisplay}</span>
                          </a>
                          <Link
                            href="/umrah-packages"
                            className="inline-flex min-h-8 items-center gap-1 font-semibold text-primary underline decoration-border underline-offset-4 transition-colors hover:decoration-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
                          >
                            <span>Browse all group durations</span>
                            <ArrowRight
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Unified 2-Column FAQs */}
            <section
              aria-labelledby="national-duration-faq-heading"
              className="border-t border-border pt-8"
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-10">
                <div className="flex flex-col gap-2 lg:col-span-4">
                  <h2
                    id="national-duration-faq-heading"
                    className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
                  >
                    {facet.label} Umrah FAQs
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Answers on {facet.label.toLowerCase()} PKR pricing, Makkah
                    and Madinah night splits, Saudi e-visa rules, and airport
                    departures from Pakistan.
                  </p>
                </div>
                <div className="min-w-0 lg:col-span-8">
                  <FaqAccordionClient
                    faqs={data.faqs.map((item, idx) => ({
                      id: `national-${facet.slug}-faq-${idx}`,
                      question: item.question,
                      answer: item.answer,
                    }))}
                  />
                </div>
              </div>
            </section>
          </div>
        </HaramainSectionReveal>
      </div>
    </div>
  )
}
