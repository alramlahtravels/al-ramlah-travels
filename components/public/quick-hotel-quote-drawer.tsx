"use client"

import * as React from "react"
import { useId, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  MapPin,
  MessageCircle,
} from "lucide-react"
import { submitPublicContactInquiryAction } from "@/app/actions/applications"
import {
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"

const LazyThemedDatePicker = dynamic(
  () =>
    import("@/components/ui/themed-date-picker").then(
      (mod) => mod.ThemedDatePicker
    ),
  { ssr: false }
)
import { LIVE_RATE_CONFIRMATION_LABEL } from "@/lib/constants/brand"
import { formatDisplayDate, getTodayPktIso } from "@/lib/domain/date-formatters"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import { readStoredAttribution } from "@/lib/seo/utm"
import { cn } from "@/lib/utils"

export interface QuickHotelQuoteDrawerProps {
  hotelName: string
  hotelSlug: string
  city: "makkah" | "madinah"
  distanceLabel?: string | null
  whatsappNumber?: string
  triggerLabel?: string
  triggerVariant?: "default" | "outline" | "secondary" | "ghost"
  triggerSize?: "default" | "sm" | "lg"
  triggerClassName?: string
  defaultOpen?: boolean
}

interface SubmittedQuoteSummary {
  inquiryId: string | null
  checkInDate: string
  nights: number
  adults: number
  children: number
  infants: number
}

function clampNumericInput(
  raw: string,
  min: number,
  max: number,
  fallback: number
): number {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

export function QuickHotelQuoteDrawer({
  hotelName,
  hotelSlug,
  city,
  distanceLabel,
  whatsappNumber = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  triggerLabel = "Request Live Room Quote",
  triggerVariant = "default",
  triggerSize = "default",
  triggerClassName,
  defaultOpen = false,
}: QuickHotelQuoteDrawerProps): React.ReactElement {
  const uid = useId()
  const cityLabel = city === "makkah" ? "Makkah" : "Madinah"
  const cleanDistance = distanceLabel?.trim() || null

  const [open, setOpen] = useState(defaultOpen)
  const minCheckInDate = useMemo(() => getTodayPktIso(), [])

  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [sameAsPhone, setSameAsPhone] = useState(true)
  const [whatsapp, setWhatsapp] = useState("")
  const [checkInDate, setCheckInDate] = useState("")
  const [nightsInput, setNightsInput] = useState("5")
  const [adultsInput, setAdultsInput] = useState("2")
  const [childrenInput, setChildrenInput] = useState("0")
  const [infantsInput, setInfantsInput] = useState("0")
  const [notes, setNotes] = useState("")
  const [honeypot, setHoneypot] = useState("")

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [serverErrorCode, setServerErrorCode] = useState<
    "VALIDATION_ERROR" | "RATE_LIMITED" | null
  >(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submittedSummary, setSubmittedSummary] =
    useState<SubmittedQuoteSummary | null>(null)

  const resetTransientErrors = () => {
    setServerError(null)
    setServerErrorCode(null)
    setFieldErrors({})
  }

  const resetFormFields = () => {
    setName("")
    setPhone("")
    setSameAsPhone(true)
    setWhatsapp("")
    setCheckInDate("")
    setNightsInput("5")
    setAdultsInput("2")
    setChildrenInput("0")
    setInfantsInput("0")
    setNotes("")
    setHoneypot("")
  }

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (nextOpen) {
      setSubmittedSummary(null)
      resetTransientErrors()
      trackPublicEvent("hotel_quote_drawer_opened", {
        hotel_slug: hotelSlug,
        city,
      })
    }
  }

  const parsedNights = clampNumericInput(nightsInput, 1, 60, 5)
  const parsedAdults = clampNumericInput(adultsInput, 1, 30, 2)
  const parsedChildren = clampNumericInput(childrenInput, 0, 20, 0)
  const parsedInfants = clampNumericInput(infantsInput, 0, 10, 0)

  const compactHotelRef = `${city.toUpperCase()}/${hotelSlug}`

  const preSubmitWaHref = useMemo(() => {
    const formattedCheckIn = checkInDate.trim()
      ? formatDisplayDate(checkInDate.trim(), checkInDate.trim())
      : "Flexible"
    return toWaMeUrl(
      whatsappNumber,
      `Assalamu Alaikum Al Ramlah Travels, please share a live room rate for ${hotelName} (${cityLabel}). Check-in: ${formattedCheckIn}, ${parsedNights} ${parsedNights === 1 ? "night" : "nights"}, ${parsedAdults} Adults, ${parsedChildren} Children, ${parsedInfants} Infants. [Ref: ${compactHotelRef}]`
    )
  }, [
    checkInDate,
    cityLabel,
    compactHotelRef,
    hotelName,
    parsedAdults,
    parsedChildren,
    parsedInfants,
    parsedNights,
    whatsappNumber,
  ])

  const confirmationWaHref = useMemo(() => {
    if (!submittedSummary) return ""
    const formattedCheckIn = submittedSummary.checkInDate
      ? formatDisplayDate(
          submittedSummary.checkInDate,
          submittedSummary.checkInDate
        )
      : "Flexible"
    const lines = [
      `Assalamu Alaikum Al Ramlah Travels, I just requested a room rate for ${hotelName} (${cityLabel}).`,
      `Check-in: ${formattedCheckIn}, ${submittedSummary.nights} ${submittedSummary.nights === 1 ? "night" : "nights"}, ${submittedSummary.adults} Adults, ${submittedSummary.children} Children, ${submittedSummary.infants} Infants.`,
      `[Ref: ${compactHotelRef}${submittedSummary.inquiryId ? ` | Inquiry: ${submittedSummary.inquiryId}` : ""}]`,
    ]
      .filter((item): item is string => Boolean(item))
      .join(" ")

    return toWaMeUrl(whatsappNumber, lines)
  }, [submittedSummary, whatsappNumber, hotelName, cityLabel, compactHotelRef])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isSubmitting) return

    resetTransientErrors()

    const trimmedName = name.trim()
    const trimmedPhone = phone.trim()
    const trimmedWhatsapp = whatsapp.trim()
    const nextFieldErrors: Record<string, string> = {}

    if (trimmedName.length < 2) {
      nextFieldErrors.name = "Full name must be at least 2 characters."
    } else if (trimmedName.length > 120) {
      nextFieldErrors.name = "Full name is too long."
    }

    if (!normalizePublicPhone(trimmedPhone)) {
      nextFieldErrors.phone =
        "Enter a valid Pakistani (03XX XXXXXXX) or international phone number."
    }

    if (
      !sameAsPhone &&
      trimmedWhatsapp.length > 0 &&
      !normalizePublicPhone(trimmedWhatsapp)
    ) {
      nextFieldErrors.whatsapp = "Enter a valid WhatsApp phone number."
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors)
      setServerErrorCode("VALIDATION_ERROR")
      setServerError(
        Object.values(nextFieldErrors)[0] ??
          "Please review the highlighted fields."
      )
      return
    }

    const safeNights = clampNumericInput(nightsInput, 1, 60, 5)
    const safeAdults = clampNumericInput(adultsInput, 1, 30, 2)
    const safeChildren = clampNumericInput(childrenInput, 0, 20, 0)
    const safeInfants = clampNumericInput(infantsInput, 0, 10, 0)
    const effectiveWhatsapp = sameAsPhone ? trimmedPhone : trimmedWhatsapp
    const trimmedNotes = notes.trim()
    const cleanCheckIn = checkInDate.trim()

    const subject = `Hotel Room Rate: ${hotelName} (${cityLabel})`.slice(0, 160)
    const messageLines = [
      `[Ref: ${compactHotelRef}]`,
      `Hotel: ${hotelName} (${cityLabel})`,
      `Hotel Slug: ${hotelSlug}`,
      cleanDistance ? `Distance: ${cleanDistance}` : null,
      `Preferred Check-in: ${cleanCheckIn || "Flexible"}`,
      `Nights: ${safeNights}`,
      `Travellers: ${safeAdults} Adults, ${safeChildren} Children, ${safeInfants} Infants`,
      trimmedNotes ? `Notes: ${trimmedNotes}` : null,
    ].filter((line): line is string => Boolean(line))

    const message = messageLines.join("\n").slice(0, 2000)

    setIsSubmitting(true)
    try {
      const res = await submitPublicContactInquiryAction({
        name: trimmedName,
        phone: trimmedPhone,
        whatsapp: effectiveWhatsapp,
        subject,
        message,
        honeypot,
        attribution: readStoredAttribution() ?? undefined,
      })

      if (!res.success) {
        setServerErrorCode(res.code ?? "VALIDATION_ERROR")
        setServerError(
          res.error ?? "Unable to send room rate request. Please try again."
        )
        if (res.fieldErrors) {
          setFieldErrors(res.fieldErrors)
        }
        return
      }

      trackPublicEvent("hotel_quote_submitted", {
        hotel_slug: hotelSlug,
        city,
        nights: safeNights,
        travellers: safeAdults + safeChildren + safeInfants,
      })

      setSubmittedSummary({
        inquiryId: res.id ?? null,
        checkInDate: cleanCheckIn,
        nights: safeNights,
        adults: safeAdults,
        children: safeChildren,
        infants: safeInfants,
      })
      resetFormFields()
    } catch (err: unknown) {
      setServerErrorCode(null)
      setServerError(
        err instanceof Error
          ? err.message
          : "Network error while sending request. Please try again."
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger
        render={
          <Button
            type="button"
            variant={triggerVariant}
            size={triggerSize}
            className={cn("gap-2 font-semibold", triggerClassName)}
          />
        }
      >
        <Building2 className="size-4 shrink-0" aria-hidden="true" />
        <span>{triggerLabel}</span>
      </SheetTrigger>

      {open ? (
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto bg-card p-0 sm:max-w-md"
        >
          {submittedSummary ? (
            <div className="flex min-h-full flex-col">
              <SheetHeader className="border-b border-border px-6 pt-6 pr-12 pb-4 text-left">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-status-success-bg text-status-success">
                    <CheckCircle2 className="size-5" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col gap-1">
                    <SheetTitle className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                      Room Rate Request Sent
                    </SheetTitle>
                    <SheetDescription className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      Our Lahore desk has received your stay details and will
                      respond within 24 hours with confirmed PKR room
                      availability.
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <dl className="divide-y divide-border px-6 text-xs sm:text-sm">
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <dt className="font-medium text-muted-foreground">
                    Property
                  </dt>
                  <dd className="text-right font-semibold text-primary">
                    {hotelName} ({cityLabel})
                  </dd>
                </div>
                {cleanDistance ? (
                  <div className="flex items-start justify-between gap-4 py-3.5">
                    <dt className="font-medium text-muted-foreground">
                      Proximity
                    </dt>
                    <dd className="text-right font-medium text-foreground">
                      {cleanDistance}
                    </dd>
                  </div>
                ) : null}
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <dt className="font-medium text-muted-foreground">
                    Preferred Check-in
                  </dt>
                  <dd className="text-right font-semibold text-foreground tabular-nums">
                    {submittedSummary.checkInDate
                      ? formatDisplayDate(
                          submittedSummary.checkInDate,
                          submittedSummary.checkInDate
                        )
                      : "Flexible"}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <dt className="font-medium text-muted-foreground">
                    Stay Duration
                  </dt>
                  <dd className="text-right font-semibold text-foreground tabular-nums">
                    {submittedSummary.nights}{" "}
                    {submittedSummary.nights === 1 ? "Night" : "Nights"}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <dt className="font-medium text-muted-foreground">
                    Travellers
                  </dt>
                  <dd className="text-right font-semibold text-foreground tabular-nums">
                    {submittedSummary.adults} Adults,{" "}
                    {submittedSummary.children} Children,{" "}
                    {submittedSummary.infants} Infants
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <dt className="font-medium text-muted-foreground">
                    Rate Policy
                  </dt>
                  <dd className="text-right font-semibold text-gold-text">
                    {LIVE_RATE_CONFIRMATION_LABEL}
                  </dd>
                </div>
              </dl>

              <div className="mt-auto flex flex-col gap-2.5 border-t border-border px-6 py-5">
                {confirmationWaHref ? (
                  <a
                    href={confirmationWaHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-wa-surface="quick_hotel_quote_success"
                    data-wa-city={city}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-secondary px-4 py-2.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:opacity-90 motion-reduce:transition-none sm:text-sm"
                  >
                    <MessageCircle
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Send Summary on WhatsApp</span>
                  </a>
                ) : null}

                <Button
                  type="button"
                  variant="default"
                  onClick={() => setOpen(false)}
                  className="min-h-11 w-full rounded-xl font-bold"
                >
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="flex min-h-full flex-col"
              noValidate
            >
              <SheetHeader className="border-b border-border px-6 pt-6 pr-12 pb-4 text-left">
                <SheetTitle className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                  Request Live Room Rate
                </SheetTitle>
                <SheetDescription className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Share your preferred dates and party size. Our Lahore desk
                  confirms live Saudi room rates within 24 hours.
                </SheetDescription>
              </SheetHeader>

              {/* Compact Hotel Summary Strip */}
              <div className="flex flex-col gap-1 border-b border-border bg-secondary/45 px-6 py-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-primary">{hotelName}</p>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {cityLabel}
                  </span>
                </div>
                {cleanDistance ? (
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin
                      className="size-3.5 shrink-0 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>{cleanDistance}</span>
                  </p>
                ) : null}
                <p className="text-xs font-semibold text-gold-text">
                  {LIVE_RATE_CONFIRMATION_LABEL}
                </p>
              </div>

              {/* Honeypot Field */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor={`${uid}-honeypot`}>Website</label>
                <input
                  id={`${uid}-honeypot`}
                  type="text"
                  name="honeypot"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              <div className="flex flex-1 flex-col gap-4 px-6 py-5">
                {serverError ? (
                  <Alert
                    variant="destructive"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger"
                  >
                    <AlertCircle aria-hidden="true" />
                    <AlertTitle>
                      {serverErrorCode === "RATE_LIMITED"
                        ? "Too Many Requests"
                        : "Please Check Your Details"}
                    </AlertTitle>
                    <AlertDescription className="text-status-danger">
                      {serverError}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor={`${uid}-name`}
                    className="text-xs font-semibold"
                  >
                    Full Name
                  </Label>
                  <Input
                    id={`${uid}-name`}
                    name="name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    placeholder="Enter your full name"
                    value={name}
                    aria-invalid={Boolean(fieldErrors.name)}
                    onChange={(e) => {
                      setName(e.target.value)
                      if (fieldErrors.name) {
                        setFieldErrors((prev) => ({ ...prev, name: "" }))
                      }
                    }}
                    className="h-10 bg-background"
                  />
                  {fieldErrors.name ? (
                    <p
                      className="text-xs font-medium text-destructive"
                      role="alert"
                    >
                      {fieldErrors.name}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label
                    htmlFor={`${uid}-phone`}
                    className="text-xs font-semibold"
                  >
                    Phone Number
                  </Label>
                  <Input
                    id={`${uid}-phone`}
                    name="phone"
                    type="tel"
                    required
                    autoComplete="tel"
                    placeholder="e.g. 0300 1234567"
                    value={phone}
                    aria-invalid={Boolean(fieldErrors.phone)}
                    onChange={(e) => {
                      setPhone(e.target.value)
                      if (fieldErrors.phone) {
                        setFieldErrors((prev) => ({ ...prev, phone: "" }))
                      }
                    }}
                    className="h-10 bg-background font-mono tabular-nums"
                  />
                  {fieldErrors.phone ? (
                    <p
                      className="text-xs font-medium text-destructive"
                      role="alert"
                    >
                      {fieldErrors.phone}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2.5 py-0.5">
                  <Checkbox
                    id={`${uid}-same-wa`}
                    checked={sameAsPhone}
                    onCheckedChange={(checked) => {
                      const next = Boolean(checked)
                      setSameAsPhone(next)
                      if (next && fieldErrors.whatsapp) {
                        setFieldErrors((prev) => ({ ...prev, whatsapp: "" }))
                      }
                    }}
                  />
                  <Label
                    htmlFor={`${uid}-same-wa`}
                    className="cursor-pointer text-xs font-medium text-foreground"
                  >
                    WhatsApp is same as phone
                  </Label>
                </div>

                {!sameAsPhone ? (
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor={`${uid}-whatsapp`}
                      className="text-xs font-semibold"
                    >
                      WhatsApp Number (Optional)
                    </Label>
                    <Input
                      id={`${uid}-whatsapp`}
                      name="whatsapp"
                      type="tel"
                      placeholder="e.g. +92 300 1234567"
                      value={whatsapp}
                      aria-invalid={Boolean(fieldErrors.whatsapp)}
                      onChange={(e) => {
                        setWhatsapp(e.target.value)
                        if (fieldErrors.whatsapp) {
                          setFieldErrors((prev) => ({ ...prev, whatsapp: "" }))
                        }
                      }}
                      className="h-10 bg-background font-mono tabular-nums"
                    />
                    {fieldErrors.whatsapp ? (
                      <p
                        className="text-xs font-medium text-destructive"
                        role="alert"
                      >
                        {fieldErrors.whatsapp}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* Hairline Section: Stay Dates & Party Size (satisfies AC-4) */}
                <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor={`${uid}-checkin`}
                      className="text-xs font-semibold"
                    >
                      Preferred Check-in
                    </Label>
                    <LazyThemedDatePicker
                      id={`${uid}-checkin`}
                      name="checkInDate"
                      value={checkInDate}
                      onChange={setCheckInDate}
                      minDate={minCheckInDate}
                      defaultMonth={checkInDate || minCheckInDate}
                      clearable
                      placeholder="Select date"
                      aria-label={
                        checkInDate
                          ? `Preferred Check-in: ${formatDisplayDate(checkInDate, checkInDate)}`
                          : "Preferred Check-in"
                      }
                      triggerClassName="bg-background"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor={`${uid}-nights`}
                      className="text-xs font-semibold"
                    >
                      Nights
                    </Label>
                    <Input
                      id={`${uid}-nights`}
                      name="nights"
                      type="number"
                      min={1}
                      max={60}
                      value={nightsInput}
                      onChange={(e) => setNightsInput(e.target.value)}
                      onBlur={() => setNightsInput(String(parsedNights))}
                      className="h-11 bg-background font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor={`${uid}-adults`}
                      className="text-xs font-semibold"
                    >
                      Adults
                    </Label>
                    <Input
                      id={`${uid}-adults`}
                      name="adults"
                      type="number"
                      min={1}
                      max={30}
                      value={adultsInput}
                      onChange={(e) => setAdultsInput(e.target.value)}
                      onBlur={() => setAdultsInput(String(parsedAdults))}
                      className="h-10 bg-background font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor={`${uid}-children`}
                      className="text-xs font-semibold"
                    >
                      Children
                    </Label>
                    <Input
                      id={`${uid}-children`}
                      name="children"
                      type="number"
                      min={0}
                      max={20}
                      value={childrenInput}
                      onChange={(e) => setChildrenInput(e.target.value)}
                      onBlur={() => setChildrenInput(String(parsedChildren))}
                      className="h-10 bg-background font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label
                      htmlFor={`${uid}-infants`}
                      className="text-xs font-semibold"
                    >
                      Infants
                    </Label>
                    <Input
                      id={`${uid}-infants`}
                      name="infants"
                      type="number"
                      min={0}
                      max={10}
                      value={infantsInput}
                      onChange={(e) => setInfantsInput(e.target.value)}
                      onBlur={() => setInfantsInput(String(parsedInfants))}
                      className="h-10 bg-background font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 border-t border-border pt-4">
                  <Label
                    htmlFor={`${uid}-notes`}
                    className="text-xs font-semibold"
                  >
                    Room or Stay Notes (Optional)
                  </Label>
                  <Textarea
                    id={`${uid}-notes`}
                    name="notes"
                    rows={3}
                    maxLength={600}
                    placeholder="Room preference (Quad/Triple/Double), elderly-accessible floor, or meal plan notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="min-h-20 bg-background"
                  />
                </div>
              </div>

              <div className="mt-auto flex flex-col gap-2 border-t border-border px-6 py-4">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-11 w-full rounded-xl font-bold disabled:pointer-events-none disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                      <span>Sending Request…</span>
                    </>
                  ) : (
                    <span>Send Room Rate Request</span>
                  )}
                </Button>
                <a
                  href={preSubmitWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="quick_hotel_quote_drawer"
                  data-wa-city={city}
                  className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:opacity-90 motion-reduce:transition-none"
                >
                  <MessageCircle
                    className="size-4 shrink-0 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>Ask on WhatsApp Instead</span>
                </a>
              </div>
            </form>
          )}
        </SheetContent>
      ) : null}
    </Sheet>
  )
}
