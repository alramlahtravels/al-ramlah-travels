import * as React from "react"
import Link from "next/link"
import { ArrowRight, Compass, Phone, Plane } from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { AirlineLogo } from "@/components/public/airline-logo"
import { FaqAccordionClient } from "@/components/public/faq-accordion-client"
import { PublicPageHeader } from "@/components/public/public-page-header"
import { formatPkr } from "@/components/public/public-utils"
import {
  ResponsiveDataCell,
  ResponsiveDataTable,
  ResponsiveTableBody,
  ResponsiveTableHead,
  ResponsiveTableHeader,
  ResponsiveTableRow,
} from "@/components/public/responsive-data-table"
import { UmrahFlightBoard } from "@/components/public/umrah/umrah-flight-board"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import {
  formatPkPhoneDisplay,
  toTelHref,
  type ResolvedCompanyInfo,
} from "@/lib/company-info"
import { BRAND_ARABIC_NAME } from "@/lib/constants/brand"
import {
  buildBreadcrumbJsonLd,
  buildFaqPageJsonLd,
  JsonLd,
  ORGANIZATION_JSONLD_ID,
} from "@/lib/seo/json-ld"
import type { NationalUmrahDurationPageData } from "@/lib/seo/umrah-facets"

export interface UmrahNationalDurationSpokeViewProps {
  data: NationalUmrahDurationPageData
  company: ResolvedCompanyInfo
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
}: UmrahNationalDurationSpokeViewProps): React.ReactElement {
  const { facet, stats } = data
  const customBuilderHref = `/custom-umrah?nights=${facet.plannerNights}`
  const primaryTelHref = toTelHref(company.primaryWhatsapp)
  const primaryPhoneDisplay = formatPkPhoneDisplay(company.primaryWhatsapp)

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: "Umrah Packages", href: "/umrah-packages" },
    { label: `${facet.label} Umrah Packages`, href: data.canonicalPath },
  ])
  const productJsonLd = buildNationalDurationJsonLd(data)
  const faqJsonLd = buildFaqPageJsonLd(data.faqs)

  return (
    <div className="min-h-screen bg-background text-foreground">
      <JsonLd data={breadcrumbJsonLd} />
      <JsonLd data={productJsonLd} />
      {faqJsonLd ? <JsonLd data={faqJsonLd} /> : null}

      <PublicPageHeader
        container="page"
        breadcrumbs={[
          { label: "Umrah Packages", href: "/umrah-packages" },
          { label: `${facet.label} Packages`, href: data.canonicalPath },
        ]}
        arabicText={BRAND_ARABIC_NAME}
        title={data.h1}
        description={data.heroLead}
        actions={
          <>
            <Link
              href={
                stats.matchingFlightsCount > 0
                  ? "#national-duration-board"
                  : customBuilderHref
              }
              rel={stats.matchingFlightsCount > 0 ? undefined : "nofollow"}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
            >
              <span>
                {stats.matchingFlightsCount > 0
                  ? `Compare ${stats.matchingFlightsCount} Live Departure${stats.matchingFlightsCount === 1 ? "" : "s"}`
                  : `Customize ${facet.label} Umrah Plan`}
              </span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href={customBuilderHref}
              rel="nofollow"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold-border bg-card px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
            >
              <Compass className="size-4 text-gold-text" aria-hidden="true" />
              <span>Custom {facet.plannerNights}N Quote</span>
            </Link>
          </>
        }
        aside={
          <Card className="gap-3.5 rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xs ring-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Plane
                  className="size-4 shrink-0 text-gold-text"
                  aria-hidden="true"
                />
                <span className="text-sm font-bold text-primary">
                  Pakistan {facet.label} Snapshot
                </span>
              </div>
              <Badge
                variant="outline"
                className="h-auto rounded-md border-gold-border bg-secondary px-2.5 py-0.5 font-mono text-xs font-semibold text-gold-text tabular-nums"
              >
                {stats.matchingFlightsCount} Active
              </Badge>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-secondary/65 p-3">
                <dt className="font-semibold text-muted-foreground">
                  Lowest Pakistan Fare
                </dt>
                <dd className="flex flex-col gap-0.5">
                  <span className="font-mono text-base font-bold text-primary tabular-nums">
                    {stats.lowestQuadPkr !== null && stats.lowestQuadPkr > 0
                      ? formatPkr(stats.lowestQuadPkr)
                      : "Live PKR Quote"}
                  </span>
                  <span className="text-xs leading-snug text-muted-foreground">
                    Across LHE, KHI, ISB &amp; regional gateways
                  </span>
                </dd>
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 rounded-xl bg-secondary/65 p-3">
                <dt className="font-semibold text-muted-foreground">
                  Closest Haram Stay
                </dt>
                <dd className="flex flex-col gap-0.5">
                  <span className="font-mono text-base font-bold text-primary tabular-nums">
                    {stats.closestMakkahMeters !== null
                      ? `${stats.closestMakkahMeters} m`
                      : "Verified Hotels"}
                  </span>
                  <span className="text-xs leading-snug text-muted-foreground">
                    Walking &amp; 24/7 Haram shuttle tiers
                  </span>
                </dd>
              </div>
              <div className="col-span-2 flex flex-col gap-0.5 rounded-xl bg-secondary/45 p-3">
                <dt className="font-semibold text-muted-foreground">
                  Recommended Makkah / Madinah Split
                </dt>
                <dd className="font-semibold text-foreground">
                  {data.nightSplitSummary}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <span className="text-muted-foreground">
                {stats.matchingCombinationsCount > 0
                  ? `${stats.matchingCombinationsCount.toLocaleString()} hotel combinations`
                  : "Askari 10 Lahore Concierge"}
              </span>
              <a
                href={primaryTelHref}
                data-call-surface={`national_duration_${facet.slug}`}
                className="inline-flex min-h-6 items-center gap-1.5 font-mono font-bold text-primary tabular-nums underline decoration-gold-text/60 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
              >
                <Phone className="size-3.5 text-gold-text" aria-hidden="true" />
                <span>{primaryPhoneDisplay}</span>
              </a>
            </div>
          </Card>
        }
      />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        {/* City Departure Quick-Filter Spokes + Sibling Durations */}
        <section
          aria-label={`${facet.label} Umrah packages by Pakistani departure city`}
          className="flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-primary">
              Select Your Departure Airport ({facet.label})
            </h2>
            <nav
              aria-label="Switch Umrah package duration"
              className="flex flex-wrap items-center gap-1.5"
            >
              {data.siblingDurations.map((sib) => {
                const isActive = sib.slug === facet.slug
                return (
                  <Link
                    key={sib.slug}
                    href={sib.href}
                    aria-current={isActive ? "page" : undefined}
                    className={
                      isActive
                        ? "inline-flex min-h-8 items-center rounded-lg bg-primary px-3 py-1 text-xs font-bold text-primary-foreground tabular-nums"
                        : "inline-flex min-h-8 items-center rounded-lg border border-border bg-card px-3 py-1 text-xs font-semibold text-primary tabular-nums transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    }
                  >
                    {sib.label}
                  </Link>
                )
              })}
            </nav>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.gatewayBreakdown.map((gw) => (
              <Link
                key={gw.citySlug}
                href={gw.href}
                className="group flex min-h-16 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-bold text-primary group-hover:underline">
                    {facet.label} from {gw.cityName} ({gw.airportCode})
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {gw.flightsCount > 0
                      ? `${gw.flightsCount} active flight${gw.flightsCount === 1 ? "" : "s"}`
                      : "Custom schedule available"}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-gold-text tabular-nums">
                  {gw.lowestPkr !== null ? formatPkr(gw.lowestPkr) : "Custom →"}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Live Flight Matrix Board across all Pakistani cities */}
        <section
          id="national-duration-board"
          aria-label={`All ${facet.label} Umrah departures from Pakistan`}
        >
          {stats.matchingFlightsCount > 0 ? (
            <UmrahFlightBoard
              initialBoard={data.boardData}
              initialFilters={data.boardFilters}
              agencyWhatsapp={company.primaryWhatsapp}
              basePath={data.canonicalPath}
            />
          ) : (
            <Card className="gap-5 rounded-2xl border border-gold-border bg-secondary/50 p-6 shadow-2xs ring-0 sm:p-8">
              <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-bold tracking-[-0.02em] text-primary">
                  Custom {facet.label} Umrah Package from Pakistan
                </h2>
                <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                  No pre-allotted fixed airline group block is open in the{" "}
                  {facet.minDays} to {facet.maxDays} day window right now.
                  Launch our prefilled {facet.plannerNights}-night Custom Umrah
                  Builder to choose Lahore (LHE), Karachi (KHI), or Islamabad
                  (ISB) flights, verified Makkah &amp; Madinah hotels, and Saudi
                  e-visas at live PKR rates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={customBuilderHref}
                  rel="nofollow"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
                >
                  <Compass className="size-4" aria-hidden="true" />
                  <span>Build {facet.plannerNights}-Night Custom Plan</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/umrah-packages"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
                >
                  <span>Browse All Umrah Durations</span>
                </Link>
              </div>
            </Card>
          )}
        </section>

        {/* Carrier Breakdown & Planning Guidance */}
        <HaramainSectionReveal>
          <div className="flex flex-col gap-8">
            {data.airlineBreakdown.length > 0 ? (
              <section aria-labelledby="national-airlines-heading">
                <Card className="gap-0 rounded-2xl border border-border py-0 shadow-2xs ring-0">
                  <div className="border-b border-border px-5 py-4 sm:px-6">
                    <h2
                      id="national-airlines-heading"
                      className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl"
                    >
                      Airlines Operating {facet.label} Umrah Flights from
                      Pakistan
                    </h2>
                  </div>
                  <div className="p-4 sm:p-6">
                    <ResponsiveDataTable>
                      <ResponsiveTableHeader>
                        <ResponsiveTableRow>
                          <ResponsiveTableHead>Airline</ResponsiveTableHead>
                          <ResponsiveTableHead>
                            Active Flights
                          </ResponsiveTableHead>
                          <ResponsiveTableHead>
                            Starting Adult Fare
                          </ResponsiveTableHead>
                        </ResponsiveTableRow>
                      </ResponsiveTableHeader>
                      <ResponsiveTableBody>
                        {data.airlineBreakdown.map((row) => (
                          <ResponsiveTableRow key={row.airlineName}>
                            <ResponsiveDataCell label="Airline">
                              <div className="flex items-center gap-2.5">
                                <AirlineLogo
                                  iataCode={row.airlineIata}
                                  airlineName={row.airlineName}
                                  size="sm"
                                />
                                <span className="font-semibold text-foreground">
                                  {row.airlineName}
                                  {row.airlineIata
                                    ? ` (${row.airlineIata})`
                                    : ""}
                                </span>
                              </div>
                            </ResponsiveDataCell>
                            <ResponsiveDataCell label="Active Flights">
                              <span className="font-mono font-semibold tabular-nums">
                                {row.flightsCount}
                              </span>
                            </ResponsiveDataCell>
                            <ResponsiveDataCell label="Starting Adult Fare">
                              <span className="font-mono font-bold text-primary tabular-nums">
                                {row.lowestPkr !== null && row.lowestPkr > 0
                                  ? formatPkr(row.lowestPkr)
                                  : "On Request"}
                              </span>
                            </ResponsiveDataCell>
                          </ResponsiveTableRow>
                        ))}
                      </ResponsiveTableBody>
                    </ResponsiveDataTable>
                  </div>
                </Card>
              </section>
            ) : null}

            <section
              aria-label={`${facet.label} Umrah planning guide for Pakistani families`}
              className="grid grid-cols-1 gap-4 md:grid-cols-3"
            >
              {data.editorialSections.map((sec) => (
                <Card
                  key={sec.heading}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-5 shadow-2xs ring-0"
                >
                  <div className="flex flex-col gap-2">
                    <span className="self-start rounded-md border border-gold-border bg-secondary px-2.5 py-0.5 text-xs font-semibold text-gold-text">
                      {sec.badge}
                    </span>
                    <h3 className="text-base font-bold tracking-[-0.01em] text-primary">
                      {sec.heading}
                    </h3>
                    <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {sec.body}
                    </p>
                  </div>
                </Card>
              ))}
            </section>

            {/* FAQs */}
            <section
              aria-labelledby="national-duration-faq-heading"
              className="border-t border-border pt-8"
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-10">
                <div className="flex flex-col gap-2 lg:col-span-4">
                  <h2
                    id="national-duration-faq-heading"
                    className="text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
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
