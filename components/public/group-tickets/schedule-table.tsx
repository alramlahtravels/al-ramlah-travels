"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowLeftRight, ArrowRight, Ticket } from "lucide-react"
import { AirlineLogo } from "@/components/public/airline-logo"
import { formatPkr } from "@/components/public/public-utils"
import { formatTriStateMealShortLabel } from "@/components/seo/umrah-pricing-helpers"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type {
  GroupTicketPartyCounts,
  ScheduleTableGroup,
} from "@/lib/domain/group-ticket-display"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import { buildValidCorridorRouteSlug } from "@/lib/seo/slugs"

export interface GroupTicketsScheduleTableProps {
  readonly groups: ReadonlyArray<ScheduleTableGroup>
  readonly party: GroupTicketPartyCounts
  readonly lockedOrigin?: string
  readonly lockedDestination?: string
  readonly onBookSeats: (ticket: PublicGroupTicketDto) => void
}

export function GroupTicketsScheduleTable({
  groups,
  party,
  lockedOrigin,
  lockedDestination,
  onBookSeats,
}: GroupTicketsScheduleTableProps): React.ReactElement {
  const isCorridorLocked = Boolean(lockedOrigin && lockedDestination)
  const totalTravelers = party.adults + party.children + party.infants

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const corridorSlug = !isCorridorLocked
          ? buildValidCorridorRouteSlug(group.originCode, group.destinationCode)
          : null

        return (
          <div
            key={group.groupKey}
            className="overflow-hidden rounded-2xl border border-border bg-card"
          >
            {/* Group Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/50 px-4 py-3">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <AirlineLogo
                  iataCode={group.carrierIataCode}
                  airlineName={group.carrierShortName}
                  logoUrl={group.carrierLogoUrl}
                  size="xs"
                />
                <span className="text-sm font-bold text-foreground">
                  {group.carrierShortName}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                  <span>{group.originCityName}</span>
                  <span className="font-mono text-primary tabular-nums">
                    ({group.originCode})
                  </span>
                  {group.isRoundTrip ? (
                    <ArrowLeftRight
                      className="size-3 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                  ) : (
                    <ArrowRight
                      className="size-3 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                  )}
                  <span>{group.destinationCityName}</span>
                  <span className="font-mono text-primary tabular-nums">
                    ({group.destinationCode})
                  </span>
                </span>
                <Badge variant="secondary" className="tabular-nums">
                  {group.totalGroupCount}{" "}
                  {group.totalGroupCount === 1 ? "departure" : "departures"}
                </Badge>
              </div>

              <div className="flex items-center gap-3">
                {group.lowestAdultPkr !== null && group.lowestAdultPkr > 0 ? (
                  <span className="text-xs font-bold text-primary tabular-nums">
                    from {formatPkr(group.lowestAdultPkr)}
                  </span>
                ) : null}

                {corridorSlug ? (
                  <Link
                    href={`/group-tickets/${corridorSlug}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-gold-text hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
                  >
                    <span>
                      All {group.originCode} to {group.destinationCode} flights
                    </span>
                    <ArrowRight className="size-3" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            </div>

            {/* Horizontally Scrollable Schedule Table */}
            <div className="overflow-x-auto">
              <Table className="min-w-[680px]">
                <TableHeader>
                  <TableRow className="bg-background/80 hover:bg-background/80">
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Flight
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Outbound
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      {group.isRoundTrip ? "Return & Stay" : "Routing"}
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Baggage &amp; Meal
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Seats
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                      Adult Fare
                    </TableHead>
                    <TableHead className="text-right text-xs font-semibold text-muted-foreground">
                      Book
                    </TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {group.rows.map((item) => {
                    const seats = item.effectiveOffer.seatsRemaining
                    const canBook =
                      item.eligible && item.effectiveOffer.adultPricePkr > 0

                    return (
                      <TableRow key={item.ticket.id}>
                        <TableCell className="align-middle">
                          <div className="flex flex-col">
                            <span className="font-mono text-xs font-bold text-primary tabular-nums">
                              {item.outboundLeg.flightNumber ?? "TBA"}
                              {item.returnLeg?.flightNumber
                                ? ` / ${item.returnLeg.flightNumber}`
                                : ""}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground tabular-nums">
                              {item.maskedTicketCode}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="align-middle">
                          <div className="flex flex-col text-xs tabular-nums">
                            <span className="font-semibold text-foreground">
                              {item.outboundLeg.departureDateLabel}
                            </span>
                            <span className="font-mono text-muted-foreground">
                              {item.outboundLeg.departureTime ?? "Time TBA"}
                              {item.outboundLeg.arrivalTime
                                ? ` to ${item.outboundLeg.arrivalTime}${item.outboundLeg.arrivesNextDay ? " (+1)" : ""}`
                                : ""}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="align-middle">
                          {item.returnLeg ? (
                            <div className="flex flex-col text-xs tabular-nums">
                              <span className="font-semibold text-foreground">
                                {item.returnLeg.departureDateLabel}
                                {item.stayDays !== null
                                  ? ` (${item.stayDays}d)`
                                  : ""}
                              </span>
                              <span className="font-mono text-muted-foreground">
                                {item.outboundLeg.stopBadgeLabel}
                              </span>
                            </div>
                          ) : (
                            <span className="font-mono text-xs text-foreground tabular-nums">
                              {item.outboundLeg.stopBadgeLabel}
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="align-middle">
                          <div className="flex flex-col text-xs">
                            <span className="font-medium text-foreground">
                              {item.baggage.summaryLabel}
                            </span>
                            <span className="text-muted-foreground">
                              {formatTriStateMealShortLabel(
                                item.effectiveOffer.mealIncluded
                              )}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell className="align-middle">
                          {item.isSoldOut ? (
                            <span className="inline-flex rounded-full bg-status-danger-bg px-2.5 py-0.5 text-xs font-bold text-status-danger">
                              Sold Out
                            </span>
                          ) : item.isScarcityWarning ? (
                            <span className="inline-flex rounded-full bg-status-warning-bg px-2.5 py-0.5 text-xs font-bold text-status-warning tabular-nums">
                              {seats} {seats === 1 ? "Seat" : "Seats"} Left
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-status-success-bg px-2.5 py-0.5 text-xs font-bold text-status-success tabular-nums">
                              {seats} {seats === 1 ? "Seat" : "Seats"} Open
                            </span>
                          )}
                        </TableCell>

                        <TableCell className="text-right align-middle">
                          <div className="flex flex-col items-end">
                            <span className="font-mono text-sm font-bold text-primary tabular-nums">
                              {item.effectiveOffer.adultPricePkr > 0
                                ? formatPkr(item.effectiveOffer.adultPricePkr)
                                : "On Request"}
                            </span>
                            {item.showPartyTotal ? (
                              <span className="text-xs font-semibold text-gold-text tabular-nums">
                                Est. {formatPkr(item.estimatedPartyTotalPkr)} (
                                {totalTravelers})
                              </span>
                            ) : null}
                          </div>
                        </TableCell>

                        <TableCell className="text-right align-middle">
                          <Button
                            type="button"
                            size="sm"
                            disabled={!canBook}
                            onClick={() => onBookSeats(item.ticket)}
                            className="min-h-9 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
                          >
                            <Ticket
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            <span>Book Seats</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )
      })}
    </div>
  )
}
