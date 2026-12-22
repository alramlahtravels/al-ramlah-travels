import * as React from "react"
import Link from "next/link"
import { ArrowRight, Building2, Calendar, Compass, Phone } from "lucide-react"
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
import {
  isNationalUmrahDurationSlug,
  UMRAH_DURATION_FACETS,
  UMRAH_TIER_FACETS,
  type UmrahFacetNavLink,
  type UmrahFacetPageData,
} from "@/lib/seo/umrah-facets"

export interface UmrahFacetSpokeViewProps {
  data: UmrahFacetPageData
  company: ResolvedCompanyInfo
  makkahHotels?: ReadonlyArray<PublicHotelDto>
  madinahHotels?: ReadonlyArray<PublicHotelDto>
}

interface SwitcherPillItem {
  slug: string
  label: string
  href: string
  flightsCount: number
  isActive: boolean
}

const MONTH_INDEX_BY_SLUG: Readonly<Record<string, number>> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
}

function getMonthSlugSortValue(slug: string): number {
  const match = /^([a-z]+)-(\d{4})$/.exec(slug.trim().toLowerCase())
  if (!match) return Number.MAX_SAFE_INTEGER
  const monthIdx = MONTH_INDEX_BY_SLUG[match[1] ?? ""]
  const year = Number.parseInt(match[2] ?? "", 10)
  if (monthIdx === undefined || !Number.isFinite(year)) {
    return Number.MAX_SAFE_INTEGER
  }
  return year * 12 + monthIdx
}

function buildTopSwitcherItems(
  data: UmrahFacetPageData,
  monthSiblings: ReadonlyArray<UmrahFacetNavLink>
): SwitcherPillItem[] {
  const { gateway, facet, stats, siblingFacets } = data
  const siblingBySlug = new Map<string, UmrahFacetNavLink>()
  for (const link of siblingFacets) {
    siblingBySlug.set(link.slug, link)
  }

  if (facet.kind === "duration") {
    return UMRAH_DURATION_FACETS.map((item) => {
      const isActive = item.slug === facet.slug
      const sibling = siblingBySlug.get(item.slug)
      return {
        slug: item.slug,
        label: item.label,
        href: isActive
          ? data.canonicalPath
          : (sibling?.href ??
            `/umrah-packages/from-${gateway.slug}/${item.slug}`),
        flightsCount: isActive
          ? stats.matchingFlightsCount
          : (sibling?.flightsCount ?? 0),
        isActive,
      }
    })
  }

  if (facet.kind === "tier") {
    return UMRAH_TIER_FACETS.map((item) => {
      const isActive = item.slug === facet.slug
      const sibling = siblingBySlug.get(item.slug)
      return {
        slug: item.slug,
        label: item.label,
        href: isActive
          ? data.canonicalPath
          : (sibling?.href ??
            `/umrah-packages/from-${gateway.slug}/${item.slug}`),
        flightsCount: isActive
          ? stats.matchingFlightsCount
          : (sibling?.flightsCount ?? 0),
        isActive,
      }
    })
  }

  const monthItems: SwitcherPillItem[] = [
    {
      slug: facet.slug,
      label: facet.label,
      href: data.canonicalPath,
      flightsCount: stats.matchingFlightsCount,
      isActive: true,
    },
    ...monthSiblings.map((item) => ({
      slug: item.slug,
      label: item.label,
      href: item.href,
      flightsCount: item.flightsCount ?? 0,
      isActive: false,
    })),
  ]

  return monthItems.sort(
    (a, b) => getMonthSlugSortValue(a.slug) - getMonthSlugSortValue(b.slug)
  )
}

export function buildProductJsonLd(
  data: UmrahFacetPageData
): Record<string, unknown> {
  const lowPrice =
    data.stats.lowestQuadPkr !== null && data.stats.lowestQuadPkr > 0
      ? Math.round(data.stats.lowestQuadPkr)
      : null

  const hasValidOffer =
    data.stats.matchingFlightsCount > 0 && lowPrice !== null && lowPrice > 0

  if (hasValidOffer) {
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
      "@type": "City",
      name: data.gateway.cityName,
    },
  }
}

export function UmrahFacetSpokeView({
  data,
  company,
  makkahHotels,
  madinahHotels,
}: UmrahFacetSpokeViewProps): React.ReactElement {
  const { gateway, facet, stats } = data
  const customBuilderHref = `/custom-umrah?preset=complete_umrah&departureCity=${gateway.airportCode}&nights=${facet.plannerNights}`
  const primaryTelHref = toTelHref(company.primaryWhatsapp)
  const primaryPhoneDisplay = formatPkPhoneDisplay(company.primaryWhatsapp)

  const productJsonLd = buildProductJsonLd(data)
  const faqJsonLd = buildFaqPageJsonLd(data.faqs)

  const durationSiblings = data.siblingFacets.filter(
    (link) => link.kind === "duration"
  )
  const monthSiblings = data.siblingFacets.filter(
    (link) => link.kind === "month"
  )
  const tierSiblings = data.siblingFacets.filter((link) => link.kind === "tier")

  const topSwitcherItems = buildTopSwitcherItems(data, monthSiblings)

  const makkahNights =
    facet.kind === "duration"
      ? facet.makkahNights
      : Math.ceil(facet.plannerNights / 2)
  const madinahNights =
    facet.kind === "duration"
      ? facet.madinahNights
      : Math.floor(facet.plannerNights / 2)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <JsonLd data={productJsonLd} />
      {faqJsonLd ? <JsonLd data={faqJsonLd} /> : null}

      <PublicPageHeader
        container="page"
        breadcrumbs={[
          { label: "Umrah Packages", href: "/umrah-packages" },
          {
            label: `From ${gateway.cityName} (${gateway.airportCode})`,
            href: `/umrah-packages/from-${gateway.slug}`,
          },
          { label: facet.label, href: data.canonicalPath },
        ]}
        arabicText={BRAND_ARABIC_NAME}
        title={data.h1}
        description={data.heroLead}
      />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 pt-3.5 pb-10 sm:px-6 sm:pt-4 sm:pb-12 lg:px-8">
        {/* Compact Inline Gateway Facet Switcher */}
        <nav
          aria-label={`${gateway.cityName} Umrah package filters`}
          className="flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={`/umrah-packages/from-${gateway.slug}`}
              className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
            >
              All {gateway.cityName} ({gateway.airportCode})
            </Link>
            {topSwitcherItems.map((item) => (
              <Link
                key={item.slug}
                href={item.href}
                aria-current={item.isActive ? "page" : undefined}
                className={
                  item.isActive
                    ? "inline-flex min-h-9 items-center gap-1 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90"
                    : "inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary tabular-nums transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                }
              >
                <span>{item.label}</span>
                {item.flightsCount > 0 ? (
                  <span
                    className={
                      item.isActive
                        ? "font-mono text-primary-foreground/85 tabular-nums"
                        : "font-mono text-muted-foreground tabular-nums"
                    }
                  >
                    ({item.flightsCount})
                  </span>
                ) : null}
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {facet.kind === "duration" &&
            isNationalUmrahDurationSlug(facet.slug) ? (
              <Link
                href={`/umrah-packages/${facet.slug}`}
                className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
              >
                All Pakistan {facet.label}
              </Link>
            ) : null}
            {stats.matchingFlightsCount > 0 ? (
              <Link
                href={customBuilderHref}
                rel="nofollow"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-gold-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
              >
                <Compass
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>Custom {facet.plannerNights}N Quote</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </nav>

        {/* Results-First Live Board OR Flexible Daily-Departure Showcase */}
        <section
          id="facet-live-board"
          aria-label={
            stats.matchingFlightsCount > 0
              ? `Filtered departure schedule from ${gateway.cityName}`
              : `Flexible ${facet.label} Umrah package configurator from ${gateway.cityName}`
          }
        >
          {stats.matchingFlightsCount > 0 ? (
            <UmrahFlightBoard
              initialBoard={data.boardData}
              initialFilters={data.boardFilters}
              agencyWhatsapp={company.primaryWhatsapp}
              lockedGatewayCode={gateway.airportCode}
              lockedGatewayName={gateway.cityName}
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
              makkahNights={makkahNights}
              madinahNights={madinahNights}
              lockedGateway={{
                airportCode: gateway.airportCode,
                cityName: gateway.cityName,
              }}
              makkahHotels={makkahHotels}
              madinahHotels={madinahHotels}
              agencyWhatsapp={company.primaryWhatsapp}
            />
          )}
        </section>

        {/* Below-the-Fold Trip/Airline Summary, FAQs & Related Links */}
        <HaramainSectionReveal>
          <div className="flex flex-col gap-8">
            {/* Compact 2-Column Trip & Airline Summary */}
            <section
              aria-label={`${gateway.cityName} ${facet.label} trip guide and airline options`}
              className="grid grid-cols-1 gap-6 border-t border-border pt-8 lg:grid-cols-12"
            >
              <div className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-6 lg:col-span-7">
                <h2 className="font-heading text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                  {gateway.cityName} ({gateway.airportCode}) {facet.label} Trip
                  Guide
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {data.gatewayBriefing}
                </p>
                <div className="mt-2 divide-y divide-border">
                  {data.editorialSections.map((section) => (
                    <div
                      key={section.heading}
                      className="flex flex-col gap-1.5 py-4 first:pt-3 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-primary sm:text-base">
                          {section.heading}
                        </h3>
                        <span className="shrink-0 rounded-md border border-gold-border bg-secondary px-2.5 py-0.5 text-xs font-semibold text-gold-text">
                          {section.badge}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {section.body}
                      </p>
                    </div>
                  ))}
                  {stats.matchingFlightsCount > 0 ? (
                    <div className="flex flex-col gap-1.5 py-4 last:pb-0">
                      <h3 className="text-sm font-bold text-primary sm:text-base">
                        Price and Distance Notes
                      </h3>
                      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        Lowest fare across matching hotels varies by walking
                        distance and room sharing.{" "}
                        {stats.closestMakkahMeters !== null
                          ? `Closest hotel on this route sits ${stats.closestMakkahMeters} m from Masjid al-Haram and is priced separately by room category.`
                          : "Closest hotel on this route is priced separately by room category and shuttle tier."}
                      </p>
                    </div>
                  ) : null}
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
                            data-call-surface={`facet_${gateway.slug}_${facet.slug}`}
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

            {/* Unified 2-Column FAQs matching FAQPage JSON-LD 1:1 */}
            <section
              aria-labelledby="facet-faqs-heading"
              className="border-t border-border pt-8"
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-10">
                <div className="flex flex-col gap-2 lg:col-span-4">
                  <h2
                    id="facet-faqs-heading"
                    className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
                  >
                    {facet.label} Umrah FAQs from {gateway.cityName}
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    Answers on {gateway.airportCode} departures, room-sharing
                    PKR fares, Makkah and Madinah night splits, and Saudi e-visa
                    rules.
                  </p>
                </div>
                <div className="min-w-0 lg:col-span-8">
                  <FaqAccordionClient
                    faqs={data.faqs.map((faq, idx) => ({
                      id: `facet-${gateway.slug}-${facet.slug}-faq-${idx}`,
                      question: faq.question,
                      answer: faq.answer,
                    }))}
                  />
                </div>
              </div>
            </section>

            {/* Clean Related Haramain Links Strip */}
            <footer className="border-t border-border pt-8">
              <div className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6">
                <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
                  <h2 className="font-heading text-lg font-bold tracking-[-0.02em] text-foreground">
                    More {gateway.cityName} ({gateway.airportCode}) Umrah
                    Options &amp; Related Guides
                  </h2>
                  <Link
                    href={`/umrah-packages/from-${gateway.slug}`}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                  >
                    <span>All {gateway.cityName} Packages</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <nav
                  aria-label={`${gateway.cityName} Umrah facet navigation`}
                  className="flex flex-col gap-4"
                >
                  {facet.kind !== "duration" && durationSiblings.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Calendar
                          className="size-3.5 text-gold-text"
                          aria-hidden="true"
                        />
                        <span>By Trip Duration</span>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {durationSiblings.map((link) => (
                          <Link
                            key={link.slug}
                            href={link.href}
                            className="inline-flex min-h-8 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                          >
                            {link.anchorText}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {facet.kind !== "tier" && tierSiblings.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Building2
                          className="size-3.5 text-gold-text"
                          aria-hidden="true"
                        />
                        <span>By Hotel Tier</span>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {tierSiblings.map((link) => (
                          <Link
                            key={link.slug}
                            href={link.href}
                            className="inline-flex min-h-8 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                          >
                            {link.anchorText}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {facet.kind !== "month" && monthSiblings.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Calendar
                          className="size-3.5 text-gold-text"
                          aria-hidden="true"
                        />
                        <span>Upcoming Departure Months</span>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {monthSiblings.map((link) => (
                          <Link
                            key={link.slug}
                            href={link.href}
                            className="inline-flex min-h-8 items-center rounded-xl border border-gold-border bg-accent/45 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                          >
                            {link.anchorText}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2 border-t border-border pt-4">
                    <Link
                      href="/umrah-packages"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      All Pakistan Umrah Packages
                    </Link>
                    <Link
                      href={`/group-tickets/${gateway.slug}-to-jeddah`}
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      {gateway.cityName} to Jeddah Group Air Tickets
                    </Link>
                    <Link
                      href="/hotels/makkah"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      Makkah Haram Hotels
                    </Link>
                    <Link
                      href="/hotels/madinah"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      Madinah Markaziyah Hotels
                    </Link>
                    <Link
                      href="/umrah-visa"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      Saudi Umrah Visa PKR Rates
                    </Link>
                    <Link
                      href="/custom-umrah"
                      rel="nofollow"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px motion-reduce:transform-none motion-reduce:transition-none"
                    >
                      Custom Umrah Builder
                    </Link>
                  </div>
                </nav>
              </div>
            </footer>
          </div>
        </HaramainSectionReveal>
      </div>
    </div>
  )
}
