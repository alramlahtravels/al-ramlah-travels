"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Plane,
  Sparkles,
} from "lucide-react"
import { createInstantCatalogBookingAction } from "@/app/actions/public-booking"
import {
  formatPkr,
  getTodayPktIso,
} from "@/components/public/public-utils"
import { readStoredAttribution } from "@/lib/seo/utm"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  addDaysIso,
  formatDisplayDate,
} from "@/lib/domain/date-formatters"
import {
  FLIGHT_CABIN_CLASS_DEFINITIONS,
  resolveAirportOptionDisplay,
  type FlightCabinClassKey,
  type FlightMultiCityLeg,
  type FlightSearchTripMode,
  type GroupTicketPartyCounts,
} from "@/lib/domain/group-ticket-display"

export interface CustomFlightQuoteCardProps {
  readonly tripMode: FlightSearchTripMode
  readonly cabinClass: FlightCabinClassKey
  readonly selectedOrigin: string | null
  readonly selectedDestination: string | null
  readonly selectedDate: string
  readonly selectedReturnDate: string
  readonly multiCityLegs: ReadonlyArray<FlightMultiCityLeg>
  readonly travelers: GroupTicketPartyCounts
  readonly reason: "premium_cabin" | "multicity" | "custom_dates"
  readonly economyAlternativeCount?: number
  readonly economyLowestPkr?: number | null
  readonly onSwitchToEconomy?: () => void
  readonly onRequestSelectAirports?: () => void
}

function generateClientSubmissionId(): string {
  const rand = Math.random().toString(36).slice(2, 12)
  return `flt_${Date.now().toString(36)}_${rand}`
}

export function CustomFlightQuoteCard({
  tripMode,
  cabinClass,
  selectedOrigin,
  selectedDestination,
  selectedDate,
  selectedReturnDate,
  multiCityLegs,
  travelers,
  reason,
  economyAlternativeCount = 0,
  economyLowestPkr = null,
  onSwitchToEconomy,
  onRequestSelectAirports,
}: CustomFlightQuoteCardProps): React.ReactElement {
  const [customerName, setCustomerName] = React.useState("")
  const [customerPhone, setCustomerPhone] = React.useState("")
  const [customerCity, setCustomerCity] = React.useState("Lahore")
  const [customerEmail, setCustomerEmail] = React.useState("")
  const [preferredAirline, setPreferredAirline] = React.useState("")
  const [specialRequests, setSpecialRequests] = React.useState("")
  const [honeypot, setHoneypot] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>(
    {}
  )
  const [submissionId] = React.useState(generateClientSubmissionId)
  const [confirmedResult, setConfirmedResult] = React.useState<{
    readonly referenceNumber: string
    readonly summaryLabel: string
    readonly statusPath: string
    readonly whatsappHref: string
  } | null>(null)

  const cabinLabel =
    FLIGHT_CABIN_CLASS_DEFINITIONS.find((c) => c.key === cabinClass)?.label ??
    "Economy"

  const todayIso = getTodayPktIso()
  const fallbackDeparture = selectedDate || addDaysIso(todayIso, 14)
  const fallbackReturn =
    selectedReturnDate && selectedReturnDate >= fallbackDeparture
      ? selectedReturnDate
      : addDaysIso(fallbackDeparture, 14)

  const resolvedSingleOrigin = selectedOrigin
    ? resolveAirportOptionDisplay(selectedOrigin)
    : null
  const resolvedSingleDest = selectedDestination
    ? resolveAirportOptionDisplay(selectedDestination)
    : null

  const normalizedLegs = React.useMemo(() => {
    if (tripMode === "multicity") {
      return multiCityLegs.map((leg, idx) => ({
        originCode: leg.originCode ?? "",
        destinationCode: leg.destinationCode ?? "",
        departureDate:
          leg.departureDate || addDaysIso(todayIso, 14 + idx * 7),
      }))
    }
    return [
      {
        originCode: selectedOrigin ?? "",
        destinationCode: selectedDestination ?? "",
        departureDate: fallbackDeparture,
      },
    ]
  }, [
    fallbackDeparture,
    multiCityLegs,
    selectedDestination,
    selectedOrigin,
    todayIso,
    tripMode,
  ])

  const hasCompleteEndpoints = React.useMemo(() => {
    if (tripMode === "multicity") {
      return (
        normalizedLegs.length >= 2 &&
        normalizedLegs.every(
          (leg) =>
            /^[A-Z]{3}$/.test(leg.originCode) &&
            /^[A-Z]{3}$/.test(leg.destinationCode) &&
            leg.originCode !== leg.destinationCode
        )
      )
    }
    return Boolean(
      selectedOrigin &&
        selectedDestination &&
        selectedOrigin !== selectedDestination
    )
  }, [normalizedLegs, selectedDestination, selectedOrigin, tripMode])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrorMessage(null)
    setFieldErrors({})

    if (!hasCompleteEndpoints) {
      setErrorMessage(
        tripMode === "multicity"
          ? "Please select From and To airports for each flight leg in the search bar above."
          : "Please select both From and To airports in the search bar above."
      )
      onRequestSelectAirports?.()
      return
    }

    setSubmitting(true)
    try {
      const storedAttr = readStoredAttribution()
      const res = await createInstantCatalogBookingAction({
        kind: "custom_flight_quote",
        tripMode,
        cabinClass,
        legs: normalizedLegs,
        returnDate: tripMode === "return" ? fallbackReturn : null,
        preferredAirline: preferredAirline.trim() || null,
        adults: travelers.adults,
        children: travelers.children,
        infants: travelers.infants,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerCity: customerCity.trim(),
        customerEmail: customerEmail.trim() || null,
        specialRequests: specialRequests.trim() || null,
        clientSubmissionId: submissionId,
        honeypot,
        utmSource: storedAttr?.utmSource ?? null,
        utmMedium: storedAttr?.utmMedium ?? null,
        utmCampaign: storedAttr?.utmCampaign ?? null,
        utmContent: storedAttr?.utmContent ?? null,
        utmTerm: storedAttr?.utmTerm ?? null,
        landingPage: storedAttr?.landingPage ?? null,
        httpReferrer: storedAttr?.httpReferrer ?? null,
      })

      if (!res.success || !res.referenceNumber) {
        setErrorMessage(
          res.error ?? "Unable to submit quote request. Please check your details."
        )
        if (res.fieldErrors) {
          setFieldErrors(res.fieldErrors)
        }
        return
      }

      setConfirmedResult({
        referenceNumber: res.referenceNumber,
        summaryLabel: res.summaryLabel ?? `${cabinLabel} Flight Quote`,
        statusPath:
          res.statusPath ??
          `/track?trackRef=${encodeURIComponent(res.referenceNumber)}`,
        whatsappHref: res.whatsappHref ?? "https://wa.me/923274029701",
      })
    } catch {
      setErrorMessage(
        "Network error while submitting your flight request. Please try again."
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (confirmedResult) {
    return (
      <section
        aria-label="Live flight quote request"
        className="rounded-2xl border border-status-success/35 bg-card p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="mt-0.5 size-6 shrink-0 text-status-success"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-bold text-foreground">
                Live Flight Quote Requested
              </h2>
              <p className="text-sm text-muted-foreground">
                Our Lahore Cantt flight desk is checking live GDS and airline
                tariffs for your itinerary.
              </p>
              <div className="mt-2 inline-flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">
                  Reference:
                </span>
                <span className="rounded-lg border border-gold-border/70 bg-accent/60 px-2.5 py-1 font-mono text-sm font-bold text-primary tabular-nums">
                  {confirmedResult.referenceNumber}
                </span>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  Live Rate · Pending Desk Quote
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              render={<Link href={confirmedResult.statusPath} />}
              className="min-h-10 font-semibold"
            >
              <span>Track Status</span>
              <ExternalLink data-icon="inline-end" aria-hidden="true" />
            </Button>
            <Button
              variant="default"
              size="sm"
              render={
                <a
                  href={confirmedResult.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
              className="min-h-10 font-bold"
            >
              <MessageCircle data-icon="inline-start" aria-hidden="true" />
              <span>WhatsApp Flight Desk</span>
            </Button>
          </div>
        </div>
      </section>
    )
  }

  const headingTitle =
    reason === "multicity"
      ? "Request Multi-City Live Flight Quote"
      : reason === "premium_cabin"
        ? `Request ${cabinLabel} Live Flight Fare`
        : "Request Exact-Date Live Flight Fare"

  const headingSubtitle =
    reason === "multicity"
      ? "Open-jaw Umrah routings (such as Lahore to Jeddah, returning from Madinah) and multi-stop itineraries are priced live across our airline GDS desks."
      : reason === "premium_cabin"
        ? `Pre-purchased group blocks are Economy only. Submit your ${cabinLabel.toLowerCase()} request below for a live fare quote from our Lahore desk.`
        : "No pre-purchased group block matches this exact date pair. Request a live airline GDS fare for your exact dates below."

  return (
    <section
      aria-label={headingTitle}
      className="rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 border-b border-border pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-foreground sm:text-lg">
              {headingTitle}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-gold-border/70 bg-accent/65 px-2.5 py-0.5 text-xs font-semibold text-gold-text">
              <Sparkles className="size-3" aria-hidden="true" />
              <span>Live Rate</span>
            </span>
          </div>
          <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
            {headingSubtitle}
          </p>

          {/* Active Itinerary Summary Chips */}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {tripMode === "multicity" ? (
              multiCityLegs.map((leg, idx) => {
                const orig = leg.originCode
                  ? resolveAirportOptionDisplay(leg.originCode)
                  : null
                const dest = leg.destinationCode
                  ? resolveAirportOptionDisplay(leg.destinationCode)
                  : null
                return (
                  <span
                    key={leg.id}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-foreground tabular-nums"
                  >
                    <span className="font-mono font-bold text-gold-text">
                      #{idx + 1}
                    </span>
                    <span>{orig ? `${orig.cityName} (${orig.code})` : "Select From"}</span>
                    <ArrowRight
                      className="size-3 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>{dest ? `${dest.cityName} (${dest.code})` : "Select To"}</span>
                    {leg.departureDate ? (
                      <span className="text-muted-foreground">
                        · {formatDisplayDate(leg.departureDate)}
                      </span>
                    ) : null}
                  </span>
                )
              })
            ) : (
              <span className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1 text-xs font-semibold text-foreground tabular-nums">
                <Plane className="size-3.5 text-gold-text" aria-hidden="true" />
                <span>
                  {resolvedSingleOrigin
                    ? `${resolvedSingleOrigin.cityName} (${resolvedSingleOrigin.code})`
                    : "Select departure city"}
                </span>
                {tripMode === "return" ? (
                  <ArrowLeftRight
                    className="size-3 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowRight
                    className="size-3 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {resolvedSingleDest
                    ? `${resolvedSingleDest.cityName} (${resolvedSingleDest.code})`
                    : "Select arrival city"}
                </span>
                <span className="text-muted-foreground">
                  · {formatDisplayDate(fallbackDeparture)}
                  {tripMode === "return"
                    ? ` to ${formatDisplayDate(fallbackReturn)}`
                    : ""}
                </span>
              </span>
            )}

            <span className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
              {cabinLabel} · {travelers.adults}{" "}
              {travelers.adults === 1 ? "Adult" : "Adults"}
              {travelers.children > 0
                ? `, ${travelers.children} ${travelers.children === 1 ? "Child" : "Children"}`
                : ""}
              {travelers.infants > 0
                ? `, ${travelers.infants} ${travelers.infants === 1 ? "Infant" : "Infants"}`
                : ""}
            </span>
          </div>
        </div>

        {onSwitchToEconomy && economyAlternativeCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onSwitchToEconomy}
            className="min-h-10 shrink-0 font-semibold"
          >
            View {economyAlternativeCount} Economy group{" "}
            {economyAlternativeCount === 1 ? "flight" : "flights"}
            {economyLowestPkr && economyLowestPkr > 0
              ? ` from ${formatPkr(economyLowestPkr)}`
              : ""}
          </Button>
        ) : null}
      </div>

      <form
        onSubmit={handleSubmit}
        data-endpoint="createInstantCatalogBookingAction"
        className="mt-4 flex flex-col gap-3.5"
      >
        {/* Honeypot anti-bot field */}
        <div className="sr-only" aria-hidden="true">
          <label htmlFor="flt-quote-website">Website</label>
          <input
            id="flt-quote-website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs font-semibold text-destructive sm:text-sm"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="flt-quote-name"
              className="text-xs font-semibold text-foreground"
            >
              Full name
            </label>
            <Input
              id="flt-quote-name"
              required
              placeholder="Muhammad Ahmed"
              value={customerName}
              aria-invalid={Boolean(fieldErrors.customerName)}
              onChange={(e) => setCustomerName(e.target.value)}
              className="min-h-10 bg-background"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="flt-quote-phone"
              className="text-xs font-semibold text-foreground"
            >
              Phone / WhatsApp
            </label>
            <Input
              id="flt-quote-phone"
              type="tel"
              required
              placeholder="0327 4029701"
              value={customerPhone}
              aria-invalid={Boolean(fieldErrors.customerPhone)}
              onChange={(e) => setCustomerPhone(e.target.value)}
              className="min-h-10 bg-background tabular-nums"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="flt-quote-city"
              className="text-xs font-semibold text-foreground"
            >
              Your city
            </label>
            <Input
              id="flt-quote-city"
              required
              placeholder="Lahore"
              value={customerCity}
              aria-invalid={Boolean(fieldErrors.customerCity)}
              onChange={(e) => setCustomerCity(e.target.value)}
              className="min-h-10 bg-background"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="flt-quote-airline"
              className="text-xs font-semibold text-foreground"
            >
              Preferred airline (optional)
            </label>
            <Input
              id="flt-quote-airline"
              placeholder="Saudia, Emirates, Qatar..."
              value={preferredAirline}
              onChange={(e) => setPreferredAirline(e.target.value)}
              className="min-h-10 bg-background"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_2fr_auto] lg:items-end">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="flt-quote-email"
              className="text-xs font-semibold text-muted-foreground"
            >
              Email (optional)
            </label>
            <Input
              id="flt-quote-email"
              type="email"
              placeholder="you@example.com"
              value={customerEmail}
              aria-invalid={Boolean(fieldErrors.customerEmail)}
              onChange={(e) => setCustomerEmail(e.target.value)}
              className="min-h-10 bg-background"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="flt-quote-notes"
              className="text-xs font-semibold text-muted-foreground"
            >
              Timing or baggage notes (optional)
            </label>
            <Input
              id="flt-quote-notes"
              placeholder="Morning flight, wheelchair assistance, extra baggage..."
              value={specialRequests}
              onChange={(e) => setSpecialRequests(e.target.value)}
              className="min-h-10 bg-background"
            />
          </div>

          <Button
            type="submit"
            variant="default"
            disabled={submitting}
            className="min-h-10 px-5 font-bold"
          >
            {submitting
              ? "Submitting Request..."
              : hasCompleteEndpoints
                ? "Request Live Flight Quote"
                : "Select Route Above First"}
          </Button>
        </div>
      </form>
    </section>
  )
}
