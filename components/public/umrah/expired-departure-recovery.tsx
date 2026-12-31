import * as React from "react"
import Link from "next/link"
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Bus,
  Calendar,
  Compass,
  Footprints,
  MessageCircle,
  Plane,
} from "lucide-react"
import { CompareToggleButton } from "@/components/public/compare/compare-toggle-button"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { formatDisplayDate } from "@/lib/domain/date-formatters"
import type { PublicCompareCandidate } from "@/lib/public/family-compare"
import type { PublicV2ExpiredReason } from "@/lib/public/v2-storefront-queries"
import { formatHotelDisplayName } from "@/lib/umrah/display-formatters"

export interface ExpiredDepartureRecoveryProps {
  expiredOption: PublicCompareCandidate
  expiredReason: PublicV2ExpiredReason
  replacements: PublicCompareCandidate[]
  agencyWhatsapp: string
}

function getRecoveryHeading(reason: PublicV2ExpiredReason): string {
  if (reason === "departed") return "This Flight Date Has Departed"
  if (reason === "sold_out") return "This Departure Is Sold Out"
  return "This Departure Is Currently Unavailable"
}

function getRecoveryBody(reason: PublicV2ExpiredReason): string {
  if (reason === "departed") {
    return "You reached the right agency: the original flight batch below has already departed. Pick one of our live upcoming dates on similar flights and verified Haramain hotels."
  }
  if (reason === "sold_out") {
    return "All confirmed seats on the original departure below are now booked. Explore our next live departure dates with transparent PKR rates."
  }
  return "The departure below is no longer open for booking. Choose an active upcoming departure or ask our Lahore Cantt desk for the latest allotment."
}

function formatRouteSummary(option: PublicCompareCandidate): string {
  if (option.packageMode === "land_only") {
    return "Land-Only (Own Flight Ticket)"
  }
  const origin = option.gatewayCode || "PAK"
  const dest = option.arrivalAirportCode || "JED"
  const airline = option.airlineName || option.airlineIata || ""
  const base = `${origin} to ${dest}`
  return airline ? `${airline} (${base})` : base
}

export function ExpiredDepartureRecovery({
  expiredOption,
  expiredReason,
  replacements,
  agencyWhatsapp,
}: ExpiredDepartureRecoveryProps): React.ReactElement {
  const heading = getRecoveryHeading(expiredReason)
  const body = getRecoveryBody(expiredReason)
  const waInquiryHref = toWaMeUrl(
    agencyWhatsapp,
    [
      `Assalam-o-Alaikum, I opened ${expiredOption.title} [${expiredOption.code}] but it shows unavailable.`,
      "Please share the next available Umrah dates with similar hotels.",
    ].join("\n")
  )

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Recovery Banner */}
      <section
        aria-labelledby="expired-recovery-heading"
        className="flex flex-col gap-5 rounded-2xl border border-status-warning-border bg-card p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex max-w-3xl flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="border-status-warning-border bg-status-warning-bg text-status-warning">
                <AlertTriangle aria-hidden="true" />
                {expiredReason === "departed"
                  ? "Departed"
                  : expiredReason === "sold_out"
                    ? "Sold Out"
                    : "Closed"}
              </Badge>
              <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                {expiredOption.code}
              </span>
            </div>

            <h1
              id="expired-recovery-heading"
              className="font-heading text-2xl font-bold tracking-[-0.025em] text-primary sm:text-3xl"
            >
              {heading}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              {body}
            </p>
          </div>
        </div>

        {/* Original Package Context Recap */}
        <div className="grid grid-cols-1 gap-3 rounded-xl bg-secondary/65 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground">Original package</span>
            <span className="font-semibold text-foreground">
              {expiredOption.title}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground">Route</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Plane className="size-3.5 text-primary" aria-hidden="true" />
              <span>{formatRouteSummary(expiredOption)}</span>
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground">Makkah hotel</span>
            <span className="font-semibold text-foreground">
              {expiredOption.makkahHotel
                ? formatHotelDisplayName(expiredOption.makkahHotel.name)
                : "TBC"}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-muted-foreground">Madinah hotel</span>
            <span className="font-semibold text-foreground">
              {expiredOption.madinahHotel
                ? formatHotelDisplayName(expiredOption.madinahHotel.name)
                : "TBC"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            size="lg"
            render={<Link href="/umrah-packages" />}
            nativeButton={false}
            className="h-10 whitespace-nowrap"
          >
            Browse All Umrah Packages
            <ArrowRight data-icon="inline-end" aria-hidden="true" />
          </Button>
          <Button
            size="lg"
            variant="outline"
            render={<Link href="/custom-umrah" />}
            nativeButton={false}
            className="h-10 whitespace-nowrap"
          >
            <Compass data-icon="inline-start" aria-hidden="true" />
            Build Custom Umrah
          </Button>
          <Button
            size="lg"
            variant="secondary"
            render={
              <a
                href={waInquiryHref}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="expired-departure-recovery"
              />
            }
            nativeButton={false}
            className="h-10 whitespace-nowrap"
          >
            <MessageCircle data-icon="inline-start" aria-hidden="true" />
            Ask on WhatsApp
          </Button>
        </div>
      </section>

      {/* Live Replacement Departures */}
      <section
        aria-labelledby="replacement-dates-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2
            id="replacement-dates-heading"
            className="font-heading text-xl font-bold tracking-[-0.02em] text-primary sm:text-2xl"
          >
            Next Available Dates on Similar Flights &amp; Hotels
          </h2>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {replacements.length}
            </span>{" "}
            live alternatives
          </span>
        </div>

        {replacements.length === 0 ? (
          <Empty className="border border-border bg-card py-10">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Calendar aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No matching dates open right now</EmptyTitle>
              <EmptyDescription>
                Browse our full Umrah schedule or design a custom trip with your
                preferred dates and Haramain hotels.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button
                render={<Link href="/umrah-packages" />}
                nativeButton={false}
                className="whitespace-nowrap"
              >
                All Umrah Packages
              </Button>
              <Button
                variant="outline"
                render={<Link href="/custom-umrah" />}
                nativeButton={false}
                className="whitespace-nowrap"
              >
                Custom Umrah Builder
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {replacements.map((item) => {
              const hasPrice =
                typeof item.leadPricePkr === "number" && item.leadPricePkr > 0
              return (
                <article
                  key={item.id}
                  className="flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-gold-border motion-reduce:transition-none"
                >
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                        {item.code}
                      </span>
                      {item.packageMode === "land_only" ? (
                        <Badge className="border-gold-border bg-accent text-gold-text">
                          Land-Only
                        </Badge>
                      ) : item.seatsRemaining !== null ? (
                        <Badge
                          className={
                            item.seatsRemaining <= 5
                              ? "border-status-danger-border bg-status-danger-bg text-status-danger tabular-nums"
                              : "border-status-success-border bg-status-success-bg text-status-success tabular-nums"
                          }
                        >
                          {item.seatsRemaining}{" "}
                          {item.seatsRemaining === 1 ? "seat" : "seats"} left
                        </Badge>
                      ) : null}
                    </div>

                    <h3 className="font-heading text-lg leading-snug font-bold text-foreground">
                      <Link
                        href={`/umrah-packages/${item.slug}`}
                        className="rounded-sm hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        {item.title}
                      </Link>
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {item.departureDate ? (
                        <span className="inline-flex items-center gap-1 font-mono font-medium text-foreground tabular-nums">
                          <Calendar
                            className="size-3.5 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>{formatDisplayDate(item.departureDate)}</span>
                        </span>
                      ) : null}
                      <span>{formatRouteSummary(item)}</span>
                    </div>

                    <div className="flex flex-col divide-y divide-border/80 rounded-xl bg-secondary/60 text-xs">
                      {item.makkahHotel ? (
                        <div className="flex items-center justify-between gap-2 p-2.5">
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                            <Building2
                              className="size-3.5 shrink-0 text-primary"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {formatHotelDisplayName(item.makkahHotel.name)}
                            </span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                            {item.makkahHotel.isShuttle ? (
                              <Bus className="size-3" aria-hidden="true" />
                            ) : (
                              <Footprints
                                className="size-3"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-mono tabular-nums">
                              {item.makkahHotel.isShuttle
                                ? "Shuttle"
                                : item.makkahHotel.distanceMeters !== null
                                  ? `${item.makkahHotel.distanceMeters}m`
                                  : "Walk"}
                            </span>
                          </span>
                        </div>
                      ) : null}
                      {item.madinahHotel ? (
                        <div className="flex items-center justify-between gap-2 p-2.5">
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                            <Building2
                              className="size-3.5 shrink-0 text-gold-text"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {formatHotelDisplayName(item.madinahHotel.name)}
                            </span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground">
                            {item.madinahHotel.isShuttle ? (
                              <Bus className="size-3" aria-hidden="true" />
                            ) : (
                              <Footprints
                                className="size-3"
                                aria-hidden="true"
                              />
                            )}
                            <span className="font-mono tabular-nums">
                              {item.madinahHotel.isShuttle
                                ? "Shuttle"
                                : item.madinahHotel.distanceMeters !== null
                                  ? `${item.madinahHotel.distanceMeters}m`
                                  : "Walk"}
                            </span>
                          </span>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <span className="text-xs text-muted-foreground">
                        Starting from
                      </span>
                      <span className="font-mono text-lg font-bold text-primary tabular-nums">
                        {hasPrice
                          ? formatPkr(item.leadPricePkr!)
                          : "On Request"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-secondary/40 p-4">
                    <CompareToggleButton
                      size="sm"
                      item={{
                        id: item.id,
                        slug: item.slug,
                        title: item.title,
                        leadPricePkr: item.leadPricePkr,
                        packageMode: item.packageMode,
                        durationDays: item.durationDays,
                      }}
                    />
                    <Button
                      size="sm"
                      render={<Link href={`/umrah-packages/${item.slug}`} />}
                      nativeButton={false}
                      className="whitespace-nowrap"
                    >
                      View Package
                      <ArrowRight data-icon="inline-end" aria-hidden="true" />
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
