import * as React from "react"
import Link from "next/link"
import { ArrowRight, Building2, Plane } from "lucide-react"
import {
  ResponsiveDataCell,
  ResponsiveDataTable,
  ResponsiveTableBody,
  ResponsiveTableHead,
  ResponsiveTableHeader,
  ResponsiveTableRow,
} from "@/components/public/responsive-data-table"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { formatDisplayDate } from "@/lib/domain/date-formatters"
import type { PublicGroupPackageDto } from "@/lib/seo/public-queries"
import { isEphemeralDateHashPackageSlug } from "@/lib/seo/slugs"
import {
  formatTierPriceOrOnRequest,
  TIER_DISPLAY_LABELS,
} from "@/components/seo/umrah-pricing-helpers"

export interface UmrahPackageComparisonTableProps {
  packages: ReadonlyArray<PublicGroupPackageDto>
  caption?: string
}

/**
 * Server-rendered semantic HTML `<table>` comparing all active fixed-departure Umrah packages
 * across `Sharing`, `Quad`, `Triple`, `Double`, and `Infant (<2 yrs)` PKR tiers (`Spec 0025` §3 `#2`, `OD-09b`, `OD-09d`).
 */
export function UmrahPackageComparisonTable({
  packages,
  caption = "2026–2027 Fixed-Departure Group Umrah Packages in Pakistani Rupees (PKR) — Adult Occupancy & Infant Tariffs",
}: UmrahPackageComparisonTableProps): React.ReactElement {
  return (
    <Card className="gap-0 overflow-hidden rounded-2xl border border-border py-0 shadow-xs ring-0">
      <div
        tabIndex={0}
        className="min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-md:overflow-hidden md:overflow-x-auto"
      >
        <ResponsiveDataTable className="caption-top md:min-w-[920px]">
          <caption className="mt-0 block border-b border-border bg-secondary/65 px-4 py-3 text-left text-xs font-medium text-muted-foreground md:table-caption">
            {caption}
          </caption>
          <ResponsiveTableHeader className="bg-secondary">
            <tr className="border-b border-border">
              <ResponsiveTableHead className="md:px-4 md:py-3.5">
                Package &amp; Duration
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-4 md:py-3.5">
                Haramain Hotels &amp; Airline
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-3.5 md:py-3.5">
                Sharing
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-3.5 md:py-3.5">
                Quint (5-Bed)
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-3.5 md:py-3.5">
                Quad (4-Bed)
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-3.5 md:py-3.5">
                Triple (3-Bed)
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-3.5 md:py-3.5">
                Double (2-Bed)
              </ResponsiveTableHead>
              <ResponsiveTableHead className="md:px-3.5 md:py-3.5">
                Infant (&lt;2 yrs)
              </ResponsiveTableHead>
              <ResponsiveTableHead align="right" className="md:px-4 md:py-3.5">
                Next Departure
              </ResponsiveTableHead>
            </tr>
          </ResponsiveTableHeader>
          <ResponsiveTableBody
            mobileInitialRows={8}
            mobileItemLabel="packages"
            className="text-foreground"
          >
            {packages.length === 0 ? (
              <ResponsiveTableRow className="hover:bg-transparent">
                <td
                  colSpan={9}
                  className="block px-4 py-8 text-center text-sm whitespace-normal text-muted-foreground md:table-cell"
                >
                  Seasonal fixed-departure group seat blocks are currently
                  refreshing.{" "}
                  <Link
                    href="/?preset=complete_umrah#journey-builder"
                    rel="nofollow"
                    className="inline-flex min-h-6 items-center rounded-sm font-semibold text-primary underline decoration-gold-text/50 underline-offset-4 transition-colors hover:text-gold-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none"
                  >
                    Configure a custom flexible-date Umrah itinerary
                  </Link>{" "}
                  for a live PKR quotation.
                </td>
              </ResponsiveTableRow>
            ) : (
              packages.map((pkg) => {
                const sharing = formatTierPriceOrOnRequest(pkg.sharingPricePkr)
                const quint = formatTierPriceOrOnRequest(pkg.quintPricePkr)
                const quad = formatTierPriceOrOnRequest(pkg.quadPricePkr)
                const triple = formatTierPriceOrOnRequest(pkg.triplePricePkr)
                const double = formatTierPriceOrOnRequest(pkg.doublePricePkr)
                const infant = formatTierPriceOrOnRequest(pkg.infantPricePkr)
                const makkahName =
                  pkg.makkahHotel?.name ?? pkg.makkahHotelNameSnapshot ?? null
                const makkahDist =
                  pkg.makkahHotel?.distanceLabel ??
                  (pkg.makkahIsShuttle
                    ? "Haram Shuttle"
                    : typeof pkg.makkahDistanceMeters === "number"
                      ? `${pkg.makkahDistanceMeters}m Walk`
                      : null)
                const madinahName =
                  pkg.madinahHotel?.name ?? pkg.madinahHotelNameSnapshot ?? null
                const madinahDist =
                  pkg.madinahHotel?.distanceLabel ??
                  (pkg.madinahIsShuttle
                    ? "Markaziyah Shuttle"
                    : typeof pkg.madinahDistanceMeters === "number"
                      ? `${pkg.madinahDistanceMeters}m Walk`
                      : null)
                const nextBatch =
                  pkg.departures.find(
                    (dep) =>
                      (dep.status === "open" ||
                        dep.status === "filling_fast") &&
                      dep.seatsRemaining > 0
                  ) ?? pkg.departures[0]

                return (
                  <ResponsiveTableRow
                    key={pkg.id}
                    className="hover:bg-secondary/50"
                  >
                    <ResponsiveDataCell isRowHeader className="md:px-4 md:py-4">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-semibold text-gold-text">
                          {TIER_DISPLAY_LABELS[pkg.tier]}
                        </span>
                        <Link
                          href={`/umrah-packages/${pkg.slug}`}
                          rel={
                            isEphemeralDateHashPackageSlug(pkg.slug)
                              ? "nofollow"
                              : undefined
                          }
                          className="inline-flex min-h-6 items-center rounded-sm font-heading text-sm font-bold text-primary transition-colors hover:text-gold-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:text-base"
                        >
                          {pkg.title}
                        </Link>
                        <span className="text-xs font-normal text-muted-foreground tabular-nums">
                          <span className="font-mono font-semibold text-foreground">
                            {pkg.durationDays}
                          </span>{" "}
                          Days (
                          <span className="font-mono">{pkg.makkahNights}</span>N
                          Makkah,{" "}
                          <span className="font-mono">{pkg.madinahNights}</span>
                          N Madinah)
                        </span>
                        {pkg.packageMode === "land_only" ? (
                          <Badge
                            variant="secondary"
                            className="h-auto w-fit rounded-md px-2 py-0.5 text-xs font-semibold text-primary"
                          >
                            Land-Only
                          </Badge>
                        ) : null}
                      </div>
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Haramain Hotels & Airline"
                      mobileLayout="stacked"
                      className="md:px-4 md:py-4 md:text-xs"
                      valueClassName="text-muted-foreground"
                    >
                      <div className="flex flex-col gap-1.5">
                        <span className="inline-flex items-start gap-1.5">
                          <Building2
                            className="mt-0.5 size-3.5 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="text-foreground">Makkah:</strong>{" "}
                            {makkahName
                              ? makkahDist
                                ? `${makkahName} (${makkahDist})`
                                : makkahName
                              : "Verified Haramain Contract Hotel"}
                          </span>
                        </span>
                        <span className="inline-flex items-start gap-1.5">
                          <Building2
                            className="mt-0.5 size-3.5 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="text-foreground">
                              Madinah:
                            </strong>{" "}
                            {madinahName
                              ? madinahDist
                                ? `${madinahName} (${madinahDist})`
                                : madinahName
                              : "Verified Markaziyah Hotel"}
                          </span>
                        </span>
                        {pkg.packageMode === "land_only" ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-gold-text">
                            Ground Package (Flights Excluded)
                          </span>
                        ) : pkg.airline ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                            <Plane
                              className="size-3.5 shrink-0 text-primary"
                              aria-hidden="true"
                            />
                            <span>
                              {pkg.airline.name} (
                              <span className="font-mono tabular-nums">
                                {pkg.airline.iataCode}
                              </span>
                              )
                            </span>
                          </span>
                        ) : null}
                      </div>
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Sharing"
                      mobileLayout="inline"
                      className="font-semibold md:px-3.5 md:py-4 md:align-top"
                    >
                      {sharing.isBookable ? (
                        <span className="font-mono text-primary tabular-nums">
                          {sharing.label}
                        </span>
                      ) : (
                        <span className="text-gold-text">On Request</span>
                      )}
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Quint (5-Bed)"
                      mobileLayout="inline"
                      className="font-semibold md:px-3.5 md:py-4 md:align-top"
                    >
                      {quint.isBookable ? (
                        <span className="font-mono text-primary tabular-nums">
                          {quint.label}
                        </span>
                      ) : (
                        <span className="text-gold-text">On Request</span>
                      )}
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Quad (4-Bed)"
                      mobileLayout="inline"
                      className="font-bold md:px-3.5 md:py-4 md:align-top"
                    >
                      {quad.isBookable ? (
                        <span className="font-mono text-primary tabular-nums">
                          {quad.label}
                        </span>
                      ) : (
                        <span className="font-semibold text-gold-text">
                          On Request
                        </span>
                      )}
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Triple (3-Bed)"
                      mobileLayout="inline"
                      className="font-semibold md:px-3.5 md:py-4 md:align-top"
                    >
                      {triple.isBookable ? (
                        <span className="font-mono text-primary tabular-nums">
                          {triple.label}
                        </span>
                      ) : (
                        <span className="text-gold-text">On Request</span>
                      )}
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Double (2-Bed)"
                      mobileLayout="inline"
                      className="font-semibold md:px-3.5 md:py-4 md:align-top"
                    >
                      {double.isBookable ? (
                        <span className="font-mono text-primary tabular-nums">
                          {double.label}
                        </span>
                      ) : (
                        <span className="text-gold-text">On Request</span>
                      )}
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Infant (<2 yrs)"
                      mobileLayout="inline"
                      className="md:px-3.5 md:py-4 md:align-top"
                    >
                      <div className="flex flex-col items-end gap-0.5 md:items-start">
                        {infant.isBookable ? (
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {infant.label}
                          </span>
                        ) : (
                          <span className="font-semibold text-gold-text">
                            On Request
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground">
                          0 bed · 0 seat
                        </span>
                      </div>
                    </ResponsiveDataCell>

                    <ResponsiveDataCell
                      label="Next Departure"
                      mobileLayout="inline"
                      align="right"
                      className="md:px-4 md:py-4 md:align-top"
                    >
                      <div className="flex flex-col items-end gap-1.5">
                        {nextBatch ? (
                          <>
                            <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                              {formatDisplayDate(nextBatch.departureDate)}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {nextBatch.departureCity?.airportCode ?? "PAK"} ·{" "}
                              {nextBatch.seatsRemaining > 0
                                ? `${nextBatch.seatsRemaining} seats`
                                : "Sold Out"}
                            </span>
                          </>
                        ) : pkg.packageMode === "land_only" ? (
                          <span className="text-xs font-medium text-primary">
                            Flexible Arrival
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-gold-text">
                            Dates Releasing Soon
                          </span>
                        )}
                        <Link
                          href={`/umrah-packages/${pkg.slug}`}
                          rel={
                            isEphemeralDateHashPackageSlug(pkg.slug)
                              ? "nofollow"
                              : undefined
                          }
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-primary/25 bg-secondary px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none md:min-h-7 md:px-2.5 md:py-1"
                        >
                          <span>Details</span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </ResponsiveDataCell>
                  </ResponsiveTableRow>
                )
              })
            )}
          </ResponsiveTableBody>
        </ResponsiveDataTable>
      </div>
    </Card>
  )
}
