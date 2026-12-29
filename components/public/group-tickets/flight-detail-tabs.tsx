"use client"

import * as React from "react"
import { Clock, Luggage, Plane, ShieldCheck, Utensils } from "lucide-react"
import { formatPkr } from "@/components/public/public-utils"
import { formatTriStateMealLabel } from "@/components/seo/umrah-pricing-helpers"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { formatFlightDate } from "@/lib/domain/group-ticket-display"
import type {
  DerivedFlightDirectionLeg,
  DerivedGroupTicketItem,
  GroupTicketPartyCounts,
} from "@/lib/domain/group-ticket-display"

export interface FlightDetailTabsProps {
  readonly item: DerivedGroupTicketItem
  readonly party: GroupTicketPartyCounts
  readonly defaultTab?: "itinerary" | "fare" | "baggage"
}

function LegTimelinePanel({
  title,
  leg,
}: {
  readonly title: string
  readonly leg: DerivedFlightDirectionLeg
}): React.ReactElement {
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex items-center gap-2">
          <Plane className="size-3.5 text-gold-text" aria-hidden="true" />
          <span className="text-xs font-bold text-foreground">{title}</span>
          <span className="rounded-md bg-secondary px-2 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
            {leg.stopBadgeLabel}
          </span>
        </div>
        {leg.durationLabel ? (
          <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums">
            <Clock className="size-3 text-gold-text" aria-hidden="true" />
            <span>{leg.durationLabel}</span>
          </span>
        ) : null}
      </div>

      <ol className="flex flex-col gap-3">
        {leg.segments.map((seg, idx) => (
          <li key={`${seg.leg}-${seg.flightNumber}`} className="flex flex-col gap-2">
            {idx > 0 ? (
              <div className="rounded-lg border border-gold-border/50 bg-accent/45 px-2.5 py-1.5 text-xs font-medium text-foreground">
                <span>
                  Connection in {seg.originCityName} (
                  <span className="font-mono font-semibold text-primary tabular-nums">
                    {seg.originCode}
                  </span>
                  )
                </span>
                {seg.layoverLabelBefore ? (
                  <span className="ml-1.5 font-semibold text-gold-text tabular-nums">
                    ({seg.layoverLabelBefore} layover)
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-primary">
                  Flight{" "}
                  <span className="font-mono tabular-nums">
                    {seg.flightNumber}
                  </span>
                </span>
                {seg.durationLabel ? (
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {seg.durationLabel}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="flex flex-col">
                  <span className="text-muted-foreground">Departs</span>
                  <span className="font-semibold text-foreground">
                    {seg.originCityName} (
                    <span className="font-mono text-primary tabular-nums">
                      {seg.originCode}
                    </span>
                    )
                  </span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {formatFlightDate(seg.departureDate)}
                    {seg.departureTime ? ` at ${seg.departureTime}` : ""}
                  </span>
                </div>

                <div className="flex flex-col">
                  <span className="text-muted-foreground">Arrives</span>
                  <span className="font-semibold text-foreground">
                    {seg.destinationCityName} (
                    <span className="font-mono text-primary tabular-nums">
                      {seg.destinationCode}
                    </span>
                    )
                  </span>
                  {seg.arrivalTime ? (
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground tabular-nums">
                      <span className="font-mono">
                        {seg.arrivalDate
                          ? `${formatFlightDate(seg.arrivalDate)} at `
                          : ""}
                        {seg.arrivalTime}
                      </span>
                      {seg.arrivesNextDay ? (
                        <span className="rounded bg-accent/80 px-1.5 py-0.5 text-xs font-bold text-gold-text tabular-nums">
                          +1
                        </span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">
                      Arrival time confirmed on PNR ticket copy
                    </span>
                  )}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function FlightDetailTabs({
  item,
  party,
  defaultTab = "itinerary",
}: FlightDetailTabsProps): React.ReactElement {
  const hasFamilyBackup = Boolean(
    item.ticket.hasChildFriendlyBackup ||
      (item.ticket.backupOffers ?? []).some(
        (b) => b.allowsChildren !== false && b.allowsInfants !== false
      )
  )

  const adultRateLabel =
    item.effectiveOffer.adultPricePkr > 0
      ? formatPkr(item.effectiveOffer.adultPricePkr)
      : "On Request"

  const childRateLabel =
    item.effectiveOffer.allowsChildren === false
      ? hasFamilyBackup && !item.effectiveOffer.isBackup
        ? "Available on Family Block"
        : "Not Eligible (Adults Only)"
      : item.childUnitRatePkr > 0
        ? formatPkr(item.childUnitRatePkr)
        : "On Request"

  const infantRateLabel =
    item.effectiveOffer.allowsInfants === false
      ? hasFamilyBackup && !item.effectiveOffer.isBackup
        ? "Available on Family Block"
        : "Not Eligible (Adults Only)"
      : item.effectiveOffer.infantPricePkr > 0
        ? formatPkr(item.effectiveOffer.infantPricePkr)
        : "On Request"

  const totalTravelers = party.adults + party.children + party.infants

  return (
    <div className="border-t border-border bg-secondary/35 px-4 py-3.5 sm:px-5">
      <Tabs defaultValue={defaultTab} className="w-full">
        <TabsList
          variant="line"
          className="w-full justify-start gap-2 border-b border-border pb-1"
        >
          <TabsTrigger value="itinerary" className="text-xs font-semibold">
            Itinerary
          </TabsTrigger>
          <TabsTrigger value="fare" className="text-xs font-semibold">
            Fare Breakdown
          </TabsTrigger>
          <TabsTrigger value="baggage" className="text-xs font-semibold">
            Baggage &amp; Rules
          </TabsTrigger>
        </TabsList>

        <TabsContent value="itinerary" className="pt-3">
          <div
            className={
              item.returnLeg
                ? "grid grid-cols-1 gap-3 md:grid-cols-2"
                : "grid grid-cols-1 gap-3"
            }
          >
            <LegTimelinePanel
              title={item.returnLeg ? "Outbound journey" : "One-way journey"}
              leg={item.outboundLeg}
            />
            {item.returnLeg ? (
              <LegTimelinePanel title="Return journey" leg={item.returnLeg} />
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="fare" className="pt-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-background p-3">
              <span className="block text-xs text-muted-foreground">
                Adult Fare (12+ yrs)
              </span>
              <span className="mt-0.5 block font-mono text-sm font-bold text-foreground tabular-nums">
                {adultRateLabel}
              </span>
            </div>

            <div className="rounded-xl border border-border bg-background p-3">
              <span className="block text-xs text-muted-foreground">
                Child Fare (2 to 11 yrs)
              </span>
              <span className="mt-0.5 block font-mono text-sm font-bold text-foreground tabular-nums">
                {childRateLabel}
              </span>
            </div>

            <div className="rounded-xl border border-border bg-background p-3">
              <span className="block text-xs text-muted-foreground">
                Infant Fare (Under 2 yrs, 0 seat)
              </span>
              <span className="mt-0.5 block font-mono text-sm font-bold text-foreground tabular-nums">
                {infantRateLabel}
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">Ticket reference:</span>
              <span className="font-mono font-bold text-primary tabular-nums">
                {item.maskedTicketCode}
              </span>
              <span className="text-muted-foreground">
                ({item.ticket.sector})
              </span>
            </div>

            {item.showPartyTotal ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-gold-text tabular-nums">
                  Est. {formatPkr(item.estimatedPartyTotalPkr)} total (
                  {totalTravelers}{" "}
                  {totalTravelers === 1 ? "traveler" : "travelers"})
                </span>
                {item.hasUnpricedInfant ? (
                  <span className="text-muted-foreground">
                    Excl. on request infant fare
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </TabsContent>

        <TabsContent value="baggage" className="pt-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-foreground">
                <Luggage
                  className="size-4 text-gold-text"
                  aria-hidden="true"
                />
                <span>Checked &amp; Cabin Baggage</span>
              </div>

              <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2">
                <div>
                  <span className="block text-muted-foreground">
                    Outbound checked
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {item.baggage.outboundCheckedLabel}
                  </span>
                </div>
                {item.baggage.returnCheckedLabel ? (
                  <div>
                    <span className="block text-muted-foreground">
                      Return checked
                    </span>
                    <span className="font-semibold text-foreground tabular-nums">
                      {item.baggage.returnCheckedLabel}
                    </span>
                  </div>
                ) : null}
                <div>
                  <span className="block text-muted-foreground">
                    Cabin allowance
                  </span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {item.baggage.cabinLabel}
                  </span>
                </div>
                <div>
                  <span className="block text-muted-foreground">
                    In-flight meal
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                    <Utensils
                      className="size-3 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>
                      {formatTriStateMealLabel(
                        item.effectiveOffer.mealIncluded
                      )}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3.5 text-xs">
              <div className="flex items-center gap-2 font-bold text-foreground">
                <ShieldCheck
                  className="size-4 text-gold-text"
                  aria-hidden="true"
                />
                <span>Corridor &amp; Group PNR Policy</span>
              </div>
              <p className="leading-relaxed text-muted-foreground">
                {item.isSaudiCorridor
                  ? "5L sealed Zamzam water allowance follows Saudi carrier rules and requires valid Umrah visa verification at airport check in."
                  : "Standard international carrier baggage rules apply. Please verify visa status and 6+ months passport validity before seat issuance."}
              </p>
              <p className="leading-relaxed text-muted-foreground">
                Group PNR seats are fixed economy blocks; seat locks confirm
                upon Al Ramlah ticketing desk approval and verified payment.
              </p>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
