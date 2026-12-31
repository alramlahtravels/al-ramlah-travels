"use client"

import * as React from "react"
import {
  AlertTriangle,
  Building2,
  Bus,
  CalendarClock,
  CheckCircle2,
  Clock,
  Footprints,
  MessageCircle,
  Minus,
  Plane,
  Send,
  Sparkles,
  Star,
  Users,
} from "lucide-react"
import {
  requestPublicQuoteRevisionAction,
  selectPublicQuoteOptionAction,
} from "@/app/actions/public-quote-portal"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import { formatHotelMealPlanLabel } from "@/components/seo/umrah-pricing-helpers"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { formatPktTimestampDisplayDate } from "@/lib/domain/date-formatters"
import type {
  PublicSharedQuoteDto,
  PublicSharedQuoteOptionDto,
} from "@/lib/public/v2-storefront-queries"
import { formatHotelDisplayName } from "@/lib/umrah/display-formatters"
import { cn } from "@/lib/utils"

export interface SharedQuotePortalClientProps {
  quote: PublicSharedQuoteDto
  token: string
  agencyWhatsapp: string
  agencyPhone: string
  initialNowMs: number
}

const SOURCE_KIND_LABELS: Readonly<Record<string, string>> = {
  umrah_package: "Umrah Package",
  group_ticket: "Group Ticket",
  live_gds: "Live Flight",
  custom_mix: "Custom Umrah",
  hotels_only: "Hotels Only",
}

const ROOM_TIER_SHORT_LABELS: Readonly<Record<string, string>> = {
  sharing: "Sharing",
  quint: "Quint",
  quad: "Quad",
  triple: "Triple",
  double: "Double",
}

function formatStatusLabel(status: string, isExpired: boolean): {
  label: string
  className: string
} {
  if (isExpired || status === "expired" || status === "superseded" || status === "archived") {
    return {
      label: "Expired",
      className:
        "border-status-danger-border bg-status-danger-bg text-status-danger",
    }
  }
  if (status === "accepted") {
    return {
      label: "Accepted",
      className:
        "border-status-success-border bg-status-success-bg text-status-success",
    }
  }
  if (status === "viewed") {
    return {
      label: "Viewed",
      className: "border-status-info-border bg-status-info-bg text-status-info",
    }
  }
  return {
    label: "Active",
    className: "border-gold-border bg-accent text-gold-text",
  }
}

function formatRemainingCountdown(validUntilMs: number, nowMs: number): string {
  const diffMs = Math.max(0, validUntilMs - nowMs)
  const totalMinutes = Math.floor(diffMs / 60_000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h remaining`
  if (hours > 0) return `${hours}h ${minutes}m remaining`
  return minutes > 1 ? `${minutes}m remaining` : "Less than 1m remaining"
}

function readFlightSummaryLines(
  flight: Record<string, unknown> | null | undefined
): string[] {
  if (!flight) return []
  const lines: string[] = []
  const airline =
    typeof flight.airlineName === "string"
      ? flight.airlineName.trim()
      : typeof flight.airline === "string"
        ? flight.airline.trim()
        : ""
  const sector =
    typeof flight.sector === "string"
      ? flight.sector.trim()
      : typeof flight.route === "string"
        ? flight.route.trim()
        : ""
  const outboundFlight =
    typeof flight.outboundFlightNumber === "string"
      ? flight.outboundFlightNumber.trim()
      : ""
  const outboundDate =
    typeof flight.outboundDate === "string"
      ? flight.outboundDate.trim()
      : typeof flight.departureDate === "string"
        ? flight.departureDate.trim()
        : ""
  const returnDate =
    typeof flight.returnDate === "string" ? flight.returnDate.trim() : ""
  const baggage =
    typeof flight.baggageAllowance === "string"
      ? flight.baggageAllowance.trim()
      : typeof flight.baggageLabel === "string"
        ? flight.baggageLabel.trim()
        : ""

  const headline = [airline, sector, outboundFlight].filter(Boolean).join(" ")
  if (headline) lines.push(headline)
  if (outboundDate && returnDate) {
    lines.push(`${outboundDate} to ${returnDate}`)
  } else if (outboundDate) {
    lines.push(`Departure ${outboundDate}`)
  }
  if (baggage) lines.push(`Baggage: ${baggage}`)
  return lines
}

function formatRoomMixPill(
  item: PublicSharedQuoteOptionDto["roomMix"][number]
): string {
  const label = ROOM_TIER_SHORT_LABELS[item.roomTier] ?? item.roomTier
  if (item.roomCount && item.roomCount > 0) {
    return `${item.roomCount} ${label}`
  }
  return `${item.paxCount} ${label}`
}

export function SharedQuotePortalClient({
  quote,
  token,
  agencyWhatsapp,
  agencyPhone,
  initialNowMs,
}: SharedQuotePortalClientProps): React.ReactElement {
  const initialSelectedOption =
    quote.options.find((opt) => opt.isSelectedByCustomer) ?? null

  const [nowMs, setNowMs] = React.useState(initialNowMs)
  const [localStatus, setLocalStatus] = React.useState(quote.status)
  const [selectedOptionId, setSelectedOptionId] = React.useState<string | null>(
    initialSelectedOption?.id ?? null
  )
  const [selectedWaHref, setSelectedWaHref] = React.useState<string | null>(
    initialSelectedOption
      ? toWaMeUrl(
          agencyWhatsapp,
          [
            `Assalam-o-Alaikum, I selected an option on quotation ${quote.quoteCode}:`,
            `Option: ${initialSelectedOption.label}`,
            `Total: ${formatPkr(initialSelectedOption.totalRetailPkr)}`,
            "Please guide me on the next steps for seat confirmation.",
          ].join("\n")
        )
      : null
  )
  const [selectingId, setSelectingId] = React.useState<string | null>(null)
  const [selectionError, setSelectionError] = React.useState<string | null>(null)

  const [revisionNote, setRevisionNote] = React.useState("")
  const [isSubmittingRevision, setIsSubmittingRevision] = React.useState(false)
  const [revisionError, setRevisionError] = React.useState<string | null>(null)
  const [revisionSuccessAtIso, setRevisionSuccessAtIso] = React.useState<
    string | null
  >(null)

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const validUntilMs = quote.validUntilIso ? Date.parse(quote.validUntilIso) : null
  const isExpiredLive =
    quote.isExpired ||
    (validUntilMs !== null &&
      Number.isFinite(validUntilMs) &&
      validUntilMs < nowMs)

  const statusMeta = formatStatusLabel(localStatus, isExpiredLive)
  const selectedOption =
    quote.options.find((opt) => opt.id === selectedOptionId) ?? null

  const refreshQuoteWaHref = toWaMeUrl(
    agencyWhatsapp,
    [
      `Assalam-o-Alaikum, my family quotation ${quote.quoteCode} (${quote.title}) has expired.`,
      `Travelers: ${quote.adults} Adults, ${quote.children} Children, ${quote.childrenWithoutBed} CWB, ${quote.infants} Infants.`,
      "Please share refreshed live airline and hotel rates.",
    ].join("\n")
  )

  async function handleSelectOption(option: PublicSharedQuoteOptionDto) {
    if (isExpiredLive || localStatus === "accepted" || selectingId !== null) {
      return
    }
    setSelectionError(null)
    setSelectingId(option.id)
    try {
      const result = await selectPublicQuoteOptionAction({
        token,
        optionId: option.id,
      })
      if (!result.ok) {
        setSelectionError(result.error)
        return
      }
      setSelectedOptionId(result.data.selectedOptionId)
      setSelectedWaHref(result.data.waMeHref)
      setLocalStatus("accepted")
    } catch {
      setSelectionError(
        "Unable to save your selection right now. Please try again or confirm on WhatsApp."
      )
    } finally {
      setSelectingId(null)
    }
  }

  async function handleRevisionSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = revisionNote.trim()
    if (trimmed.length < 5) {
      setRevisionError(
        "Please share at least 5 characters describing your preferred changes."
      )
      return
    }
    setRevisionError(null)
    setIsSubmittingRevision(true)
    try {
      const result = await requestPublicQuoteRevisionAction({
        token,
        revisionNote: trimmed,
      })
      if (!result.ok) {
        setRevisionError(result.error)
        return
      }
      setRevisionSuccessAtIso(result.data.recordedAtIso)
      setRevisionNote("")
    } catch {
      setRevisionError(
        "Unable to submit your revision request right now. Please message us on WhatsApp."
      )
    } finally {
      setIsSubmittingRevision(false)
    }
  }

  const optionsGridCols =
    quote.options.length <= 1
      ? "grid-cols-1 max-w-xl"
      : quote.options.length === 2
        ? "grid-cols-1 lg:grid-cols-2"
        : "grid-cols-1 lg:grid-cols-3"

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Luxury Haramain Read Header */}
      <header className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md border border-gold-border bg-accent px-2.5 py-1 font-mono text-xs font-bold text-gold-text tabular-nums">
              {quote.quoteCode}
            </span>
            <Badge className={statusMeta.className}>{statusMeta.label}</Badge>
          </div>

          {!isExpiredLive && validUntilMs !== null && quote.validUntilIso ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-gold-border bg-accent px-3 py-1 text-xs font-semibold text-primary tabular-nums">
              <Clock
                className="size-3.5 shrink-0 text-gold-text"
                aria-hidden="true"
              />
              <span>
                Valid until{" "}
                <span className="font-mono">
                  {formatPktTimestampDisplayDate(quote.validUntilIso)}
                </span>
              </span>
              <span className="text-gold-text">
                ({formatRemainingCountdown(validUntilMs, nowMs)})
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-2xl font-bold tracking-[-0.025em] text-primary sm:text-3xl">
            {quote.title}
          </h1>
          <p className="text-sm text-muted-foreground sm:text-base">
            Prepared For:{" "}
            <span className="font-semibold text-foreground">
              {quote.customerName}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs sm:text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
            <Users className="size-4 text-gold-text" aria-hidden="true" />
            <span>Travelers</span>
          </span>
          <span className="rounded-full bg-secondary px-3 py-1 font-medium text-foreground">
            <span className="font-mono font-semibold tabular-nums">
              {quote.adults}
            </span>{" "}
            {quote.adults === 1 ? "Adult" : "Adults"}
          </span>
          {quote.children > 0 ? (
            <span className="rounded-full bg-secondary px-3 py-1 font-medium text-foreground">
              <span className="font-mono font-semibold tabular-nums">
                {quote.children}
              </span>{" "}
              {quote.children === 1 ? "Child" : "Children"}
            </span>
          ) : null}
          {quote.childrenWithoutBed > 0 ? (
            <span className="rounded-full bg-secondary px-3 py-1 font-medium text-foreground">
              <span className="font-mono font-semibold tabular-nums">
                {quote.childrenWithoutBed}
              </span>{" "}
              CWB
            </span>
          ) : null}
          {quote.infants > 0 ? (
            <span className="rounded-full bg-secondary px-3 py-1 font-medium text-foreground">
              <span className="font-mono font-semibold tabular-nums">
                {quote.infants}
              </span>{" "}
              {quote.infants === 1 ? "Infant" : "Infants"}
            </span>
          ) : null}
        </div>
      </header>

      {/* RT-17 Expired Validity Banner */}
      {isExpiredLive ? (
        <Alert className="flex flex-col gap-3 border-status-danger-border bg-status-danger-bg p-5 text-status-danger sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0 text-status-danger"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <AlertTitle className="text-base font-bold text-status-danger">
                This Quotation Has Expired
              </AlertTitle>
              <AlertDescription className="text-sm text-status-danger">
                Live airline and hotel rates require fresh confirmation before
                booking.
              </AlertDescription>
            </div>
          </div>

          <Button
            size="lg"
            render={
              <a
                href={refreshQuoteWaHref}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="quote-expired-refresh"
              />
            }
            nativeButton={false}
            className="h-10 shrink-0 whitespace-nowrap"
          >
            <MessageCircle data-icon="inline-start" aria-hidden="true" />
            Request Refreshed Quote on WhatsApp
          </Button>
        </Alert>
      ) : null}

      {/* Accepted Confirmation Banner */}
      {selectedOption && selectedWaHref ? (
        <Alert className="flex flex-col gap-3 border-status-success-border bg-status-success-bg p-5 text-status-success sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 size-5 shrink-0 text-status-success"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <AlertTitle className="text-base font-bold text-status-success">
                Option Selected: {selectedOption.label}
              </AlertTitle>
              <AlertDescription className="text-sm text-status-success">
                Total family amount{" "}
                <span className="font-mono font-bold tabular-nums">
                  {selectedOption.totalRetailPkr > 0
                    ? formatPkr(selectedOption.totalRetailPkr)
                    : "On Request"}
                </span>
                . Confirm your selection on WhatsApp to finalize seats.
              </AlertDescription>
            </div>
          </div>

          <Button
            size="lg"
            render={
              <a
                href={selectedWaHref}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="quote-confirm-whatsapp"
              />
            }
            nativeButton={false}
            className="h-10 shrink-0 whitespace-nowrap"
          >
            <MessageCircle data-icon="inline-start" aria-hidden="true" />
            Confirm Selection on WhatsApp
          </Button>
        </Alert>
      ) : null}

      {selectionError ? (
        <Alert variant="destructive" className="border-status-danger-border bg-status-danger-bg p-4 text-status-danger">
          <AlertTriangle aria-hidden="true" />
          <AlertTitle className="font-semibold text-status-danger">
            Could not select option
          </AlertTitle>
          <AlertDescription className="text-status-danger">
            {selectionError}
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Side-by-Side Option A / B / C Cards */}
      <section aria-labelledby="quote-options-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="quote-options-heading"
            className="font-heading text-xl font-bold tracking-[-0.02em] text-primary"
          >
            Compare Your Quotation Options
          </h2>
          <p className="text-xs text-muted-foreground">
            Prices shown are transparent retail PKR totals for your full family.
          </p>
        </div>

        <div className={cn("grid gap-5", optionsGridCols)}>
          {quote.options.map((opt) => {
            const isSelected = selectedOptionId === opt.id
            const isThisSelecting = selectingId === opt.id
            const isDisabled =
              isExpiredLive ||
              localStatus === "accepted" ||
              selectingId !== null
            const sourceLabel =
              SOURCE_KIND_LABELS[opt.sourceKind] ?? "Custom Umrah"
            const flightLines = readFlightSummaryLines(opt.snapshot.flight)
            const inclusions = opt.snapshot.inclusions
            const mealLabel = inclusions
              ? formatHotelMealPlanLabel(inclusions.hotelMealPlan)
              : null
            const giftedItems = (inclusions?.giftedInclusions ?? [])
              .map((entry) => entry.trim())
              .filter((entry) => entry.length > 0)
            const hasZiyarat = Boolean(inclusions?.ziyarat)

            return (
              <Card
                key={opt.id}
                className={cn(
                  "flex h-full flex-col justify-between rounded-2xl border bg-card ring-0",
                  isSelected
                    ? "border-primary ring-1 ring-primary"
                    : opt.isCheapest || opt.isRecommended
                      ? "border-gold-border"
                      : "border-border"
                )}
              >
                <CardHeader className="gap-3 border-b border-border pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="secondary">{sourceLabel}</Badge>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {opt.isRecommended ? (
                        <Badge className="border-primary/25 bg-primary/10 text-primary">
                          <Sparkles aria-hidden="true" />
                          Recommended
                        </Badge>
                      ) : null}
                      {opt.isCheapest && opt.totalRetailPkr > 0 ? (
                        <Badge className="border-gold-border bg-accent text-gold-text">
                          Lowest Total
                        </Badge>
                      ) : typeof opt.deltaFromCheapestPkr === "number" &&
                        opt.deltaFromCheapestPkr > 0 ? (
                        <Badge variant="outline" className="font-mono tabular-nums">
                          +{formatPkr(opt.deltaFromCheapestPkr)}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <CardTitle className="text-lg font-bold text-foreground">
                      {opt.label}
                    </CardTitle>
                    {opt.snapshot.title ? (
                      <CardDescription>{opt.snapshot.title}</CardDescription>
                    ) : null}
                  </div>

                  <div className="flex flex-col gap-1 pt-1">
                    <span className="text-xs text-muted-foreground">
                      Total family cost
                    </span>
                    <span className="font-mono text-2xl font-bold text-primary tabular-nums">
                      {opt.totalRetailPkr > 0
                        ? formatPkr(opt.totalRetailPkr)
                        : "On Request"}
                    </span>
                  </div>

                  {opt.roomMix.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {opt.roomMix.map((mix, idx) => (
                        <span
                          key={`${opt.id}-mix-${idx}`}
                          className="inline-flex items-center rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums"
                        >
                          {formatRoomMixPill(mix)}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-4 py-4">
                  {/* Stay Legs */}
                  {opt.snapshot.stays.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        Hotel stays
                      </span>
                      <div className="flex flex-col divide-y divide-border/80 rounded-xl bg-secondary/60">
                        {opt.snapshot.stays.map((stay) => (
                          <div
                            key={`${opt.id}-stay-${stay.leg}-${stay.city}`}
                            className="flex flex-col gap-1 p-3 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 font-semibold text-primary">
                                <Building2
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {stay.city === "madinah"
                                    ? "Madinah"
                                    : "Makkah"}{" "}
                                  (
                                  <span className="font-mono tabular-nums">
                                    {stay.nights}
                                  </span>
                                  N)
                                </span>
                              </span>
                              {stay.stars && stay.stars > 0 ? (
                                <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-gold-text tabular-nums">
                                  <Star
                                    className="size-3 fill-gold text-gold-text"
                                    aria-hidden="true"
                                  />
                                  <span>{stay.stars}</span>
                                </span>
                              ) : null}
                            </div>

                            <p className="text-sm font-semibold text-foreground">
                              {formatHotelDisplayName(stay.name)}
                              {stay.orSimilar ? " (or similar)" : ""}
                            </p>

                            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                              {stay.isShuttle ? (
                                <span className="inline-flex items-center gap-1 text-gold-text">
                                  <Bus className="size-3" aria-hidden="true" />
                                  <span>Shuttle service</span>
                                </span>
                              ) : stay.distanceMeters !== null &&
                                stay.distanceMeters !== undefined ? (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Footprints
                                    className="size-3 text-primary"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    <span className="font-mono font-medium">
                                      {stay.distanceMeters}
                                    </span>
                                    m walk
                                  </span>
                                </span>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Flight Summary */}
                  {flightLines.length > 0 ? (
                    <div className="flex flex-col gap-1.5 rounded-xl bg-secondary/45 p-3 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                        <Plane className="size-3.5" aria-hidden="true" />
                        <span>Flight summary</span>
                      </span>
                      {flightLines.map((line) => (
                        <p key={line} className="text-foreground">
                          {line}
                        </p>
                      ))}
                    </div>
                  ) : null}

                  {/* D-20 Honest Inclusions Checklist */}
                  <div className="flex flex-col gap-1.5 border-t border-border pt-3 text-xs">
                    <span className="font-semibold text-foreground">
                      Included services
                    </span>
                    <ul className="flex flex-col gap-1.5">
                      <li className="flex items-center gap-2">
                        {inclusions?.visa ? (
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-status-success"
                            aria-hidden="true"
                          />
                        ) : (
                          <Minus
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            inclusions?.visa
                              ? "text-foreground"
                              : "text-muted-foreground"
                          }
                        >
                          {inclusions?.visa
                            ? "Saudi Umrah e-visa included"
                            : "Saudi Umrah e-visa not included"}
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        {inclusions?.transport ? (
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-status-success"
                            aria-hidden="true"
                          />
                        ) : (
                          <Minus
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            inclusions?.transport
                              ? "text-foreground"
                              : "text-muted-foreground"
                          }
                        >
                          {inclusions?.transport
                            ? "Ground transfers included"
                            : "Ground transfers not included"}
                        </span>
                      </li>
                      {mealLabel ? (
                        <li className="flex items-center gap-2">
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span className="text-foreground">
                            Meals: {mealLabel}
                          </span>
                        </li>
                      ) : null}
                      <li className="flex items-center gap-2">
                        {hasZiyarat ? (
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                        ) : (
                          <Minus
                            className="size-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={
                            hasZiyarat
                              ? "font-medium text-foreground"
                              : "text-muted-foreground"
                          }
                        >
                          {hasZiyarat
                            ? "Ziyarat tours included"
                            : "Ziyarat tours not included"}
                        </span>
                      </li>
                      {giftedItems.map((gift) => (
                        <li key={gift} className="flex items-center gap-2">
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span className="font-medium text-foreground">
                            {gift}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </CardContent>

                <CardFooter className="border-t border-border bg-secondary/35 p-4">
                  <Button
                    type="button"
                    size="lg"
                    variant={isSelected ? "secondary" : "default"}
                    disabled={isDisabled}
                    onClick={() => handleSelectOption(opt)}
                    className="h-10 w-full whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
                  >
                    {isThisSelecting ? (
                      <>
                        <Spinner data-icon="inline-start" aria-hidden="true" />
                        Saving Selection…
                      </>
                    ) : isSelected ? (
                      <>
                        <CheckCircle2
                          data-icon="inline-start"
                          aria-hidden="true"
                        />
                        Selected Option
                      </>
                    ) : (
                      "Select This Option"
                    )}
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      </section>

      {/* Request Changes / Revision Card */}
      <Card className="rounded-2xl border border-border bg-card ring-0">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-lg font-bold text-primary">
              <CalendarClock
                className="size-5 text-gold-text"
                aria-hidden="true"
              />
              <span>Need a Change or Different Hotel?</span>
            </CardTitle>
            <a
              href={toWaMeUrl(
                agencyPhone,
                `Assalam-o-Alaikum, I have a question about quotation ${quote.quoteCode}.`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85"
              data-wa-surface="quote-revision-help"
            >
              Chat directly on WhatsApp
            </a>
          </div>
          <CardDescription>
            Send a note to our Lahore Cantt desk to adjust dates, rooms, or
            hotels without altering the locked rates above.
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-4">
          {revisionSuccessAtIso ? (
            <Alert className="mb-4 border-status-success-border bg-status-success-bg p-4 text-status-success">
              <CheckCircle2 aria-hidden="true" />
              <AlertTitle className="font-semibold text-status-success">
                Revision request received
              </AlertTitle>
              <AlertDescription className="text-status-success">
                Our desk logged your note on{" "}
                <span className="font-mono">
                  {formatPktTimestampDisplayDate(revisionSuccessAtIso)}
                </span>{" "}
                and will send an updated quote shortly.
              </AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleRevisionSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <Field data-invalid={Boolean(revisionError)}>
                <FieldLabel htmlFor="quote-revision-note">
                  Requested adjustments
                </FieldLabel>
                <Textarea
                  id="quote-revision-note"
                  rows={3}
                  maxLength={1000}
                  value={revisionNote}
                  onChange={(event) => setRevisionNote(event.target.value)}
                  placeholder="Example: Please price Option B with breakfast in Madinah and an extra night in Makkah…"
                  aria-invalid={Boolean(revisionError)}
                  className="bg-background"
                />
                <FieldDescription>
                  Between 5 and 1,000 characters. Our team responds on WhatsApp.
                </FieldDescription>
                {revisionError ? (
                  <FieldError>{revisionError}</FieldError>
                ) : null}
              </Field>
            </FieldGroup>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <Button
                type="submit"
                size="lg"
                disabled={isSubmittingRevision}
                className="h-10 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 disabled:opacity-50"
              >
                {isSubmittingRevision ? (
                  <>
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                    Sending…
                  </>
                ) : (
                  <>
                    <Send data-icon="inline-start" aria-hidden="true" />
                    Send Revision Request
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
