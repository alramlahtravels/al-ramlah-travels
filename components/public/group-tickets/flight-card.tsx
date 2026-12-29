"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import {
  ChevronDown,
  ChevronUp,
  Luggage,
  Plane,
  Ticket,
  Utensils,
} from "lucide-react"
import { cn } from "cn"
import { AirlineLogo } from "@/components/public/airline-logo"
import { formatPkr } from "@/components/public/public-utils"

const LazyFlightDetailTabs = dynamic(() =>
  import("@/components/public/group-tickets/flight-detail-tabs").then(
    (mod) => mod.FlightDetailTabs
  )
)
import { formatTriStateMealLabel } from "@/components/seo/umrah-pricing-helpers"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  TICKET_CATEGORY_BADGE_LABELS,
  type DerivedFlightDirectionLeg,
  type DerivedGroupTicketItem,
  type GroupTicketPartyCounts,
} from "@/lib/domain/group-ticket-display"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import { buildValidCorridorRouteSlug } from "@/lib/seo/slugs"

export interface GroupTicketFlightCardProps {
  readonly item: DerivedGroupTicketItem
  readonly party: GroupTicketPartyCounts
  readonly isLowestFare: boolean
  readonly isExpanded: boolean
  readonly dimmedUnavailable?: boolean
  readonly hideCorridorLink?: boolean
  readonly deferOffscreen?: boolean
  readonly onToggleExpand: (ticketId: string) => void
  readonly onBookSeats: (ticket: PublicGroupTicketDto) => void
}

function StackedLegRow({
  directionLabel,
  leg,
}: {
  readonly directionLabel: string
  readonly leg: DerivedFlightDirectionLeg
}): React.ReactElement {
  return (
    <div className="grid grid-cols-1 items-center gap-2.5 sm:grid-cols-12 sm:gap-3">
      {/* Direction + Flight Number */}
      <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:flex-col sm:items-start sm:justify-center sm:gap-0.5">
        <span className="text-xs font-semibold text-muted-foreground">
          {directionLabel}
        </span>
        {leg.flightNumber ? (
          <span className="truncate font-mono text-xs font-bold text-primary tabular-nums">
            {leg.flightNumber}
          </span>
        ) : null}
      </div>

      {/* Origin -> Duration/Stops -> Destination */}
      <div className="grid grid-cols-[minmax(76px,auto)_1fr_minmax(76px,auto)] items-center gap-2 sm:col-span-9 sm:gap-3">
        <div className="flex flex-col">
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-base font-bold text-primary tabular-nums sm:text-lg">
              {leg.originCode}
            </span>
            {leg.departureTime ? (
              <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                {leg.departureTime}
              </span>
            ) : null}
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {leg.departureDateLabel}
          </span>
        </div>

        <div className="flex min-w-0 flex-col items-center gap-1 px-1 text-center">
          {leg.durationLabel ? (
            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {leg.durationLabel}
            </span>
          ) : null}
          <div className="flex w-full items-center gap-1.5">
            <span className="h-px flex-1 bg-border" />
            <Plane
              className="size-3.5 shrink-0 text-gold-text"
              aria-hidden="true"
            />
            <span className="h-px flex-1 bg-border" />
          </div>
          {!leg.isDirect ? (
            <span className="rounded-md border border-gold-border/60 bg-accent/55 px-1.5 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
              {leg.stopBadgeLabel}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Non-stop</span>
          )}
        </div>

        <div className="flex flex-col items-end text-right">
          <div className="flex items-baseline justify-end gap-1.5">
            {leg.arrivalTime ? (
              <span className="inline-flex items-baseline gap-1">
                <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                  {leg.arrivalTime}
                </span>
                {leg.arrivesNextDay ? (
                  <span
                    title="Arrives next calendar day"
                    className="rounded bg-accent/80 px-1 py-0.5 font-mono text-xs font-bold text-gold-text tabular-nums"
                  >
                    +1
                  </span>
                ) : null}
              </span>
            ) : null}
            <span className="font-mono text-base font-bold text-primary tabular-nums sm:text-lg">
              {leg.destinationCode}
            </span>
          </div>
          <span className="truncate text-xs text-muted-foreground">
            {leg.destinationCityName}
          </span>
        </div>
      </div>
    </div>
  )
}

export function GroupTicketFlightCard({
  item,
  party,
  isLowestFare,
  isExpanded,
  dimmedUnavailable = false,
  hideCorridorLink = false,
  deferOffscreen = false,
  onToggleExpand,
  onBookSeats,
}: GroupTicketFlightCardProps): React.ReactElement {
  const validCorridorSlug = !hideCorridorLink
    ? buildValidCorridorRouteSlug(
        item.originCode,
        item.outboundLeg.destinationCode || item.destinationCode
      )
    : null
  const seats = item.effectiveOffer.seatsRemaining
  const adultRateText =
    item.effectiveOffer.adultPricePkr > 0
      ? formatPkr(item.effectiveOffer.adultPricePkr)
      : "On Request"

  const primaryAdultsOnly =
    item.ticket.allowsChildren === false || item.ticket.allowsInfants === false
  const effectiveAdultsOnly =
    item.effectiveOffer.allowsChildren === false ||
    item.effectiveOffer.allowsInfants === false
  const hasFamilyBackup = Boolean(
    item.ticket.hasChildFriendlyBackup ||
    (item.ticket.backupOffers ?? []).some(
      (b) => b.allowsChildren !== false && b.allowsInfants !== false
    )
  )

  const canBook = item.eligible && item.effectiveOffer.adultPricePkr > 0
  const totalTravelers = party.adults + party.children + party.infants

  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl border bg-card transition-colors motion-reduce:transition-none",
        deferOffscreen &&
          "[contain-intrinsic-size:auto_220px] [content-visibility:auto]",
        dimmedUnavailable
          ? "border-border/80 opacity-80"
          : "border-border hover:border-primary/40"
      )}
    >
      <div className="grid grid-cols-1 gap-4 p-4 sm:p-5 md:grid-cols-12">
        {/* Left & Center: Carrier Header + Stacked Legs + Inline Meta/Details Trigger */}
        <div className="flex min-w-0 flex-col gap-3 md:col-span-9 md:border-r md:border-border md:pr-5">
          {/* Top Carrier & Badge Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <AirlineLogo
                iataCode={item.carrierIataCode}
                airlineName={item.carrierShortName}
                logoUrl={item.carrierLogoUrl}
                size="sm"
              />
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-bold text-foreground">
                  {item.carrierShortName}
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {item.maskedTicketCode}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary">
                {TICKET_CATEGORY_BADGE_LABELS[item.ticket.category]}
              </Badge>
              {item.stayDays !== null ? (
                <Badge
                  variant="outline"
                  className="border-border bg-background font-mono text-foreground tabular-nums"
                >
                  {item.stayDays} {item.stayDays === 1 ? "Day" : "Days"}
                </Badge>
              ) : null}
              {isLowestFare && item.eligible ? (
                <Badge className="bg-status-success-bg text-status-success">
                  Lowest Fare
                </Badge>
              ) : null}
              {item.effectiveOffer.isBackup ? (
                <Badge
                  variant="outline"
                  className="border-gold-border bg-accent/65 font-semibold text-gold-text"
                >
                  Family Block Available
                </Badge>
              ) : primaryAdultsOnly && hasFamilyBackup ? (
                <Badge
                  variant="outline"
                  className="border-gold-border bg-accent/55 font-semibold text-gold-text"
                >
                  Family Block Available
                </Badge>
              ) : null}
              {effectiveAdultsOnly ? (
                <Badge
                  variant="outline"
                  className="border-status-warning-border bg-status-warning-bg text-status-warning"
                >
                  Adults Only (12+)
                </Badge>
              ) : null}
            </div>
          </div>

          {/* Stacked Flight Legs */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-background/65 px-3.5 py-3">
            <StackedLegRow
              directionLabel={item.returnLeg ? "Outbound" : "One-Way"}
              leg={item.outboundLeg}
            />
            {item.returnLeg ? (
              <div className="border-t border-border/80 pt-2.5">
                <StackedLegRow directionLabel="Return" leg={item.returnLeg} />
              </div>
            ) : null}
          </div>

          {/* Bottom Inline Meta Strip + Flight Details Toggle (Zero 44px Grey Footer) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {item.isSoldOut ? (
                <span className="rounded-full bg-status-danger-bg px-2.5 py-0.5 font-bold text-status-danger">
                  Sold Out
                </span>
              ) : !item.eligible && item.unavailableReasonLabel ? (
                <span className="rounded-full border border-status-warning-border bg-status-warning-bg px-2.5 py-0.5 font-bold text-status-warning tabular-nums">
                  {item.unavailableReasonLabel}
                </span>
              ) : item.isScarcityWarning ? (
                <span className="rounded-full bg-status-warning-bg px-2.5 py-0.5 font-bold text-status-warning tabular-nums">
                  {seats} {seats === 1 ? "Seat" : "Seats"} Left
                </span>
              ) : (
                <span className="rounded-full bg-status-success-bg px-2.5 py-0.5 font-bold text-status-success tabular-nums">
                  {seats} {seats === 1 ? "Seat" : "Seats"} Open
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 rounded-lg bg-secondary/75 px-2.5 py-1 font-medium text-foreground">
                <Luggage
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>{item.baggage.summaryLabel}</span>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-lg bg-secondary/75 px-2.5 py-1 font-medium text-foreground">
                <Utensils
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>
                  {formatTriStateMealLabel(item.effectiveOffer.mealIncluded)}
                </span>
              </span>

              {effectiveAdultsOnly && !hasFamilyBackup ? (
                <span className="rounded-lg bg-secondary/75 px-2.5 py-1 font-medium text-muted-foreground">
                  Children: Not Eligible (Adults Only)
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!hideCorridorLink ? (
                validCorridorSlug ? (
                  <Link
                    href={`/group-tickets/${validCorridorSlug}`}
                    prefetch={false}
                    className="text-xs font-medium text-muted-foreground tabular-nums underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {item.originCityName} ({item.originCode}) to{" "}
                    {item.destinationCityName} ({item.destinationCode})
                  </Link>
                ) : (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {item.originCityName} ({item.originCode}) to{" "}
                    {item.destinationCityName === item.destinationCode
                      ? item.destinationCode
                      : `${item.destinationCityName} (${item.destinationCode})`}
                  </span>
                )
              ) : null}

              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={isExpanded}
                onClick={() => onToggleExpand(item.ticket.id)}
                className="min-h-8 px-2 text-xs font-semibold text-primary hover:bg-secondary/80"
              >
                <span>Flight details</span>
                {isExpanded ? (
                  <ChevronUp data-icon="inline-end" aria-hidden="true" />
                ) : (
                  <ChevronDown data-icon="inline-end" aria-hidden="true" />
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Right Column: Fare & Book Seats Primary CTA */}
        <div className="flex flex-row items-center justify-between gap-3 border-t border-border pt-3 md:col-span-3 md:flex-col md:items-end md:justify-center md:border-t-0 md:pt-0">
          <div className="flex flex-col md:items-end md:text-right">
            <span className="font-mono text-lg font-bold text-primary tabular-nums sm:text-xl">
              {adultRateText}
            </span>
            <span className="text-xs text-muted-foreground">per adult</span>
            {item.showPartyTotal ? (
              <span className="mt-0.5 text-xs font-bold text-gold-text tabular-nums">
                Est. {formatPkr(item.estimatedPartyTotalPkr)} total (
                {totalTravelers}{" "}
                {totalTravelers === 1 ? "traveler" : "travelers"})
              </span>
            ) : null}
            {item.showPartyTotal && item.hasUnpricedInfant ? (
              <span className="text-xs text-muted-foreground">
                Excl. on request infant fare
              </span>
            ) : null}
          </div>

          <Button
            type="button"
            disabled={!canBook}
            onClick={() => onBookSeats(item.ticket)}
            className="min-h-11 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <Ticket data-icon="inline-start" aria-hidden="true" />
            <span>
              {item.isSoldOut
                ? "Sold Out"
                : !item.eligible
                  ? "Unavailable"
                  : "Book Seats"}
            </span>
          </Button>
        </div>
      </div>

      {isExpanded ? <LazyFlightDetailTabs item={item} party={party} /> : null}
    </article>
  )
}
