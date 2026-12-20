import * as React from "react"
import Link from "next/link"
import {
  ArrowRight,
  Building2,
  Calendar,
  Compass,
  HelpCircle,
  Phone,
  Plane,
  ShieldCheck,
} from "lucide-react"
import { HaramainSectionReveal } from "@/components/motion"
import { AirlineLogo } from "@/components/public/airline-logo"
import { ArabicText } from "@/components/public/arabic-text"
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
  buildFaqPageJsonLd,
  JsonLd,
  ORGANIZATION_JSONLD_ID,
} from "@/lib/seo/json-ld"
import { CANONICAL_ORIGIN } from "@/lib/seo/metadata"
import {
  isNationalUmrahDurationSlug,
  type UmrahFacetPageData,
} from "@/lib/seo/umrah-facets"

export interface UmrahFacetSpokeViewProps {
  data: UmrahFacetPageData
  company: ResolvedCompanyInfo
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
}: UmrahFacetSpokeViewProps): React.ReactElement {
  const { gateway, facet, stats } = data
  const customBuilderHref = `/custom-umrah?departureCity=${gateway.airportCode}&nights=${facet.plannerNights}`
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
        actions={
          <>
            <Link
              href={
                stats.matchingFlightsCount > 0
                  ? "#facet-live-board"
                  : customBuilderHref
              }
              rel={stats.matchingFlightsCount > 0 ? undefined : "nofollow"}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
            >
              <span>
                {stats.matchingFlightsCount > 0
                  ? `Compare ${stats.matchingFlightsCount} Live Departure${stats.matchingFlightsCount === 1 ? "" : "s"}`
                  : `Customize ${facet.label} ${gateway.airportCode} Trip`}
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
            {facet.kind === "duration" &&
            isNationalUmrahDurationSlug(facet.slug) ? (
              <Link
                href={`/umrah-packages/${facet.slug}`}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold whitespace-nowrap text-primary transition-colors hover:border-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
              >
                <span>All Pakistan {facet.label}</span>
              </Link>
            ) : null}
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
                  {gateway.airportCode} {facet.label} Snapshot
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
                  Starting Quad Fare
                </dt>
                <dd className="flex flex-col gap-0.5">
                  <span className="font-mono text-base font-bold text-primary tabular-nums">
                    {stats.lowestQuadPkr !== null && stats.lowestQuadPkr > 0
                      ? formatPkr(stats.lowestQuadPkr)
                      : "Live PKR Quote"}
                  </span>
                  <span className="text-xs leading-snug text-muted-foreground">
                    Lowest fare across matching hotels &middot; varies by
                    distance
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
                    Closest hotel on this route &middot; priced separately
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
        {/* 1. Live Interactive Flight-Matrix Board OR Custom Fallback */}
        <section id="facet-live-board" aria-label="Filtered departure schedule">
          {stats.matchingFlightsCount > 0 ? (
            <UmrahFlightBoard
              initialBoard={data.boardData}
              initialFilters={data.boardFilters}
              agencyWhatsapp={company.primaryWhatsapp}
              lockedGatewayCode={gateway.airportCode}
              lockedGatewayName={gateway.cityName}
              basePath={data.canonicalPath}
            />
          ) : (
            <Card className="gap-5 rounded-2xl border border-gold-border bg-secondary/50 p-6 shadow-2xs ring-0 sm:p-8">
              <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-bold tracking-[-0.02em] text-primary">
                  Custom {facet.label} Umrah Departure from {gateway.cityName} (
                  {gateway.airportCode})
                </h2>
                <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                  No pre-allotted fixed airline group block is open for{" "}
                  {facet.label} from {gateway.cityName} ({gateway.airportCode})
                  right now. Use our prefilled Custom Umrah Builder locked to{" "}
                  {gateway.airportName} ({gateway.airportCode}) for{" "}
                  {facet.plannerNights} nights to request exact flight dates,
                  Makkah &amp; Madinah courtyard hotels, and Saudi Umrah e-visas
                  at live PKR rates.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
                  <p className="text-xs font-bold text-primary">
                    Night Split &amp; Entry Lock
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {data.nightSplitSummary}. Makkah-first bookings from{" "}
                    {gateway.airportCode} enter via Jeddah (JED), while
                    Madinah-first routes arrive at MED.
                  </p>
                </div>
                <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
                  <p className="text-xs font-bold text-primary">
                    Saudi E-Visa &amp; Rate Transparency
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {data.visaGuidance}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={customBuilderHref}
                  rel="nofollow"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
                >
                  <Compass className="size-4" aria-hidden="true" />
                  <span>
                    Build {facet.plannerNights}-Night {gateway.airportCode}{" "}
                    Custom Plan
                  </span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link
                  href={`/umrah-packages/from-${gateway.slug}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none sm:text-sm"
                >
                  <span>View All {gateway.cityName} Departures</span>
                </Link>
              </div>
            </Card>
          )}
        </section>

        {/* 2. Below-the-fold Persuade Editorial & Carrier Matrix */}
        <HaramainSectionReveal>
          <div className="flex flex-col gap-8">
            {/* Airline Comparison Table when carriers exist */}
            {data.airlineBreakdown.length > 0 ? (
              <section aria-labelledby="facet-airlines-heading">
                <Card className="gap-0 rounded-2xl border border-border py-0 shadow-2xs ring-0">
                  <div className="border-b border-border px-5 py-4 sm:px-6">
                    <h2
                      id="facet-airlines-heading"
                      className="text-xl font-bold tracking-[-0.02em] text-primary"
                    >
                      Carriers Operating {facet.label} Departures From{" "}
                      {gateway.cityName} ({gateway.airportCode})
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                      Lowest published Quad-occupancy PKR fares per adult bed
                      across active {gateway.airportCode} inventory.
                    </p>
                  </div>

                  <ResponsiveDataTable
                    className="md:min-w-[540px]"
                    caption={`Airlines operating ${facet.label} Umrah packages from ${gateway.cityName} (${gateway.airportCode})`}
                  >
                    <ResponsiveTableHeader>
                      <ResponsiveTableRow className="border-border hover:bg-secondary">
                        <ResponsiveTableHead className="md:px-5">
                          Airline Carrier
                        </ResponsiveTableHead>
                        <ResponsiveTableHead>
                          Matching Departures
                        </ResponsiveTableHead>
                        <ResponsiveTableHead align="right" className="md:px-5">
                          Starting Quad Fare
                        </ResponsiveTableHead>
                      </ResponsiveTableRow>
                    </ResponsiveTableHeader>
                    <ResponsiveTableBody>
                      {data.airlineBreakdown.map((row) => (
                        <ResponsiveTableRow
                          key={`${row.airlineName}-${row.airlineIata ?? ""}`}
                          className="border-border hover:bg-secondary/40"
                        >
                          <ResponsiveDataCell isRowHeader className="md:px-5">
                            <div className="flex items-center gap-2.5">
                              <AirlineLogo
                                iataCode={row.airlineIata}
                                airlineName={row.airlineName}
                                size="sm"
                              />
                              <span className="font-semibold text-foreground">
                                {row.airlineName}
                              </span>
                            </div>
                          </ResponsiveDataCell>
                          <ResponsiveDataCell
                            label="Matching Departures"
                            mobileLayout="inline"
                            valueClassName="font-mono text-muted-foreground tabular-nums"
                          >
                            {row.flightsCount} batch
                            {row.flightsCount === 1 ? "" : "es"}
                          </ResponsiveDataCell>
                          <ResponsiveDataCell
                            label="Starting Quad Fare"
                            mobileLayout="inline"
                            align="right"
                            className="md:px-5"
                            valueClassName="font-mono font-bold text-primary tabular-nums"
                          >
                            {row.lowestPkr !== null && row.lowestPkr > 0
                              ? formatPkr(row.lowestPkr)
                              : "On Request"}
                          </ResponsiveDataCell>
                        </ResponsiveTableRow>
                      ))}
                    </ResponsiveTableBody>
                  </ResponsiveDataTable>
                </Card>
              </section>
            ) : null}

            {/* 3 Facet-Specific Editorial Columns (Heading BEFORE Badge per Gate 54) */}
            <section
              aria-labelledby="facet-planning-guide-heading"
              className="flex flex-col gap-5"
            >
              <div className="flex flex-col gap-2">
                <h2
                  id="facet-planning-guide-heading"
                  className="text-2xl font-bold tracking-[-0.02em] text-foreground"
                >
                  {gateway.cityName} ({gateway.airportCode}) {facet.label}{" "}
                  Itinerary &amp; Miqat Guide
                </h2>
                <p className="max-w-4xl text-sm leading-relaxed text-muted-foreground">
                  {data.gatewayBriefing}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {data.editorialSections.map((section) => (
                  <Card
                    key={section.heading}
                    className="min-w-0 gap-2.5 rounded-2xl border border-border p-5 shadow-2xs ring-0"
                  >
                    <h3 className="text-base font-bold text-primary">
                      {section.heading}
                    </h3>
                    <Badge
                      variant="outline"
                      className="h-auto self-start border-gold-border bg-secondary px-2.5 py-0.5 text-xs font-semibold text-gold-text"
                    >
                      {section.badge}
                    </Badge>
                    <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {section.body}
                    </p>
                  </Card>
                ))}
              </div>
            </section>

            {/* 1:1 Visible FAQs matching FAQPage JSON-LD */}
            <section aria-labelledby="facet-faqs-heading">
              <Card className="gap-5 rounded-2xl border border-border px-6 py-6 shadow-2xs ring-0 sm:px-8 sm:py-8">
                <div className="flex items-start gap-2">
                  <HelpCircle
                    className="mt-1 size-5 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                  <h2
                    id="facet-faqs-heading"
                    className="text-2xl font-bold tracking-[-0.02em] text-foreground"
                  >
                    Frequently Asked Questions: {facet.label} Umrah From{" "}
                    {gateway.cityName} ({gateway.airportCode})
                  </h2>
                </div>

                <dl className="divide-y divide-border">
                  {data.faqs.map((faq) => (
                    <div
                      key={faq.question}
                      className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0"
                    >
                      <dt className="text-sm font-bold text-primary sm:text-base">
                        {faq.question}
                      </dt>
                      <dd className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                        {faq.answer}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </section>

            {/* Sibling Facets & Gateway Navigation */}
            <footer>
              <Card className="gap-5 rounded-2xl border border-border px-6 py-6 shadow-2xs ring-0 sm:px-8">
                <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
                  <div className="flex flex-col gap-1">
                    <h2 className="text-lg font-bold tracking-[-0.02em] text-foreground">
                      Explore Other {gateway.cityName} ({gateway.airportCode}){" "}
                      Umrah Durations, Months &amp; Hotel Tiers
                    </h2>
                    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                      <ShieldCheck
                        className="mt-0.5 size-3.5 shrink-0 text-gold-text"
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        Al Ramlah Travels (
                        <ArabicText>{BRAND_ARABIC_NAME}</ArabicText>
                        ), canonical reference:{" "}
                        <span className="font-mono">{CANONICAL_ORIGIN}</span>
                      </span>
                    </p>
                  </div>

                  <Link
                    href={`/umrah-packages/from-${gateway.slug}`}
                    className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
                  >
                    <span>All {gateway.cityName} Packages</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <nav
                  aria-label={`${gateway.cityName} Umrah facet navigation`}
                  className="flex flex-col gap-4"
                >
                  {durationSiblings.length > 0 ? (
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
                            className="inline-flex min-h-8 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                          >
                            {link.anchorText}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {tierSiblings.length > 0 ? (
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
                            className="inline-flex min-h-8 items-center rounded-xl border border-border bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                          >
                            {link.anchorText}
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {monthSiblings.length > 0 ? (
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
                            className="inline-flex min-h-8 items-center rounded-xl border border-gold-border bg-accent/45 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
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
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      All Pakistan Umrah Packages
                    </Link>
                    <Link
                      href={`/group-tickets/${gateway.slug}-to-jeddah`}
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      {gateway.cityName} to Jeddah Group Air Tickets
                    </Link>
                    <Link
                      href="/hotels/makkah"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      Makkah Haram Hotels
                    </Link>
                    <Link
                      href="/hotels/madinah"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      Madinah Markaziyah Hotels
                    </Link>
                    <Link
                      href="/umrah-visa"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      Saudi Umrah Visa PKR Rates
                    </Link>
                    <Link
                      href="/custom-umrah"
                      className="inline-flex min-h-8 items-center rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                    >
                      Custom 5-Pillar Umrah
                    </Link>
                  </div>
                </nav>
              </Card>
            </footer>
          </div>
        </HaramainSectionReveal>
      </div>
    </div>
  )
}
