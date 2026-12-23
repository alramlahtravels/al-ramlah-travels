"use client"

import * as React from "react"
import { useMemo, useState } from "react"
import Link from "next/link"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { Controller, useForm, useWatch } from "react-hook-form"
import { z } from "zod"
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileUp,
  Luggage,
  MessageCircle,
  Minus,
  Plane,
  Plus,
  Search,
  Utensils,
} from "lucide-react"
import { createInstantCatalogBookingAction } from "@/app/actions/public-booking"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import {
  formatPkr,
  normalizePublicPhone,
  toWaMeUrl,
} from "@/components/public/public-utils"
import {
  formatFlightStopSummary,
  formatTriStateMealLabel,
} from "@/components/seo/umrah-pricing-helpers"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import { formatDisplayDate } from "@/lib/domain/date-formatters"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import { readStoredAttribution } from "@/lib/seo/utm"
import { resolveMatchedTicketOffer } from "@/lib/umrah/display-formatters"

export interface GroupTicketBookingModalProps {
  ticket: PublicGroupTicketDto
  initialPassengers?: {
    adults: number
    children: number
    infants: number
  }
  trigger?: React.ReactNode
  agencyWhatsapp?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  hideTrigger?: boolean
}

/**
 * Clamps optional URL-prefilled passenger counts safely against the live
 * remaining seats AND Adult-Only child/infant eligibility (`FLOW-01`, `FLOW-02`).
 */
export function clampGroupTicketInitialPassengers(
  initial:
    | {
        adults: number
        children: number
        infants: number
      }
    | undefined,
  seatsRemaining: number,
  eligibility?: {
    allowsChildren?: boolean
    allowsInfants?: boolean
  }
): { adults: number; children: number; infants: number } {
  const remaining = Math.max(0, Math.floor(seatsRemaining))
  const rawAdults = Number.isFinite(initial?.adults)
    ? Math.floor(initial!.adults)
    : 1
  const rawChildren = Number.isFinite(initial?.children)
    ? Math.floor(initial!.children)
    : 0
  const rawInfants = Number.isFinite(initial?.infants)
    ? Math.floor(initial!.infants)
    : 0

  const maxSeated = remaining > 0 ? Math.min(30, remaining) : 1
  const adults = Math.max(1, Math.min(maxSeated, rawAdults))
  const maxChildrenForSeats =
    remaining > 0 ? Math.max(0, remaining - adults) : 0
  const children =
    eligibility?.allowsChildren === false
      ? 0
      : Math.max(0, Math.min(20, maxChildrenForSeats, rawChildren))
  const infants =
    eligibility?.allowsInfants === false
      ? 0
      : Math.max(0, Math.min(10, adults, rawInfants))

  return { adults, children, infants }
}

function createSubmissionKey(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

const groupTicketFormSchema = z
  .object({
    adults: z.number().int().min(1).max(30),
    children: z.number().int().min(0).max(20),
    infants: z.number().int().min(0).max(10),
    customerName: z
      .string()
      .trim()
      .min(2, "Please enter the lead passenger name.")
      .max(120, "Lead passenger name is too long."),
    customerCity: z
      .string()
      .trim()
      .min(2, "Please enter your city of residence.")
      .max(100, "City name is too long."),
    customerPhone: z
      .string()
      .trim()
      .refine((val) => normalizePublicPhone(val) !== null, {
        message: "Please enter a valid mobile or landline number.",
      }),
    customerWhatsapp: z
      .string()
      .trim()
      .refine((val) => normalizePublicPhone(val) !== null, {
        message:
          "Please enter a valid WhatsApp number for PNR and ticket confirmation.",
      }),
    customerEmail: z
      .string()
      .trim()
      .refine(
        (val) => val.length === 0 || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
        "Please enter a valid email address or leave blank."
      ),
    specialRequests: z
      .string()
      .max(1500, "Special requests must be 1,500 characters or fewer."),
    honeypot: z.string(),
  })
  .refine((data) => data.infants <= data.adults, {
    message: "Number of infants cannot exceed accompanying adults.",
    path: ["infants"],
  })

type GroupTicketFormValues = z.infer<typeof groupTicketFormSchema>

export function GroupTicketBookingModal({
  ticket,
  initialPassengers,
  trigger,
  agencyWhatsapp = DEFAULT_COMPANY_INFO.primaryWhatsapp,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  hideTrigger = false,
}: GroupTicketBookingModalProps): React.ReactElement {
  const queryClient = useSafeQueryClient()
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false)
  const isControlled = controlledOpen !== undefined
  const open = isControlled ? controlledOpen : uncontrolledOpen

  const setOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen)
      }
      controlledOnOpenChange?.(nextOpen)
    },
    [controlledOnOpenChange, isControlled]
  )

  const maxAvailableBlockSeats = useMemo(() => {
    let maxSeats = Math.max(0, ticket.seatsRemaining)
    for (const backup of ticket.backupOffers ?? []) {
      maxSeats = Math.max(maxSeats, Math.max(0, backup.seatsRemaining))
    }
    return maxSeats
  }, [ticket.seatsRemaining, ticket.backupOffers])

  const canEverBookChildren = useMemo(
    () =>
      ticket.allowsChildren !== false ||
      (ticket.backupOffers ?? []).some(
        (b) => b.allowsChildren !== false && b.seatsRemaining > 0
      ),
    [ticket.allowsChildren, ticket.backupOffers]
  )
  const canEverBookInfants = useMemo(
    () =>
      ticket.allowsInfants !== false ||
      (ticket.backupOffers ?? []).some(
        (b) => b.allowsInfants !== false && b.seatsRemaining > 0
      ),
    [ticket.allowsInfants, ticket.backupOffers]
  )

  const clampedInitial = useMemo(
    () =>
      clampGroupTicketInitialPassengers(
        initialPassengers,
        maxAvailableBlockSeats,
        {
          allowsChildren: canEverBookChildren,
          allowsInfants: canEverBookInfants,
        }
      ),
    [
      initialPassengers,
      maxAvailableBlockSeats,
      canEverBookChildren,
      canEverBookInfants,
    ]
  )

  const form = useForm<GroupTicketFormValues>({
    resolver: zodResolver(groupTicketFormSchema),
    defaultValues: {
      adults: clampedInitial.adults,
      children: clampedInitial.children,
      infants: clampedInitial.infants,
      customerName: "",
      customerPhone: "",
      customerWhatsapp: "",
      customerCity: "Lahore",
      customerEmail: "",
      specialRequests: "",
      honeypot: "",
    },
  })

  const [serverError, setServerError] = useState<string | null>(null)
  const [submissionKey, setSubmissionKey] = useState(() =>
    createSubmissionKey("tkt")
  )
  const [copiedRef, setCopiedRef] = useState(false)
  const [successResult, setSuccessResult] = useState<{
    referenceNumber: string
    agreedTotalPkr: number
    statusPath?: string
    documentPortalPath?: string
    whatsappHref?: string
  } | null>(null)

  const adults = useWatch({ control: form.control, name: "adults" })
  const children = useWatch({ control: form.control, name: "children" })
  const infants = useWatch({ control: form.control, name: "infants" })

  const carrierName = ticket.airline?.name ?? ticket.airlineNameSnapshot
  const totalSeatsNeeded = adults + children
  const activeOffer = useMemo(
    () =>
      resolveMatchedTicketOffer(ticket, totalSeatsNeeded, {
        children,
        infants,
      }),
    [ticket, totalSeatsNeeded, children, infants]
  )
  const stopInfo = useMemo(
    () =>
      formatFlightStopSummary({
        isDirect: activeOffer.isDirect,
        stopsCount: activeOffer.stopsCount,
        viaAirportCode: activeOffer.viaAirportCode,
        segments: activeOffer.segments,
      }),
    [
      activeOffer.isDirect,
      activeOffer.stopsCount,
      activeOffer.viaAirportCode,
      activeOffer.segments,
    ]
  )

  const initialKey = `${ticket.id}:${clampedInitial.adults}:${clampedInitial.children}:${clampedInitial.infants}`
  const prevOpenRef = React.useRef(open)
  const prevInitialKeyRef = React.useRef(initialKey)

  React.useEffect(() => {
    const justOpened = open && !prevOpenRef.current
    const initialChanged = initialKey !== prevInitialKeyRef.current
    prevOpenRef.current = open
    prevInitialKeyRef.current = initialKey

    if (justOpened && !successResult) {
      const openedOffer =
        !initialChanged &&
        adults === clampedInitial.adults &&
        children === clampedInitial.children
          ? activeOffer
          : resolveMatchedTicketOffer(
              ticket,
              clampedInitial.adults + clampedInitial.children,
              {
                children: clampedInitial.children,
                infants: clampedInitial.infants,
              }
            )
      trackPublicEvent("booking_drawer_opened", {
        booking_source: "group_ticket",
        ticket_code: openedOffer.ticketCode,
        retail_price_pkr: openedOffer.adultPricePkr,
      })
    }

    if ((justOpened || (open && initialChanged)) && !successResult) {
      form.setValue("adults", clampedInitial.adults, { shouldValidate: true })
      form.setValue("children", clampedInitial.children, {
        shouldValidate: true,
      })
      form.setValue("infants", clampedInitial.infants, { shouldValidate: true })
      setSubmissionKey(createSubmissionKey("tkt"))
    }
  }, [
    open,
    initialKey,
    clampedInitial.adults,
    clampedInitial.children,
    clampedInitial.infants,
    form,
    successResult,
    activeOffer,
    adults,
    children,
    ticket,
  ])
  const remainingSeats = activeOffer.seatsRemaining
  const partySeatCount = totalSeatsNeeded
  const totalPassports = adults + children + infants
  const isSoldOut =
    remainingSeats <= 0 || (!activeOffer.isBackup && ticket.status === "sold_out")
  const isOverCapacity =
    partySeatCount > remainingSeats ||
    activeOffer.ineligibilityReason === "insufficient_seats"
  const isAdultOnlyBlocked =
    activeOffer.ineligibilityReason === "adult_only_children" ||
    activeOffer.ineligibilityReason === "adult_only_infants"
  const isAdultOnlyBlock = !canEverBookChildren || !canEverBookInfants

  const adultFare =
    activeOffer.adultPricePkr > 0 ? activeOffer.adultPricePkr : 0
  const effectiveChildFare =
    !activeOffer.allowsChildren
      ? 0
      : activeOffer.childPricePkr > 0
        ? activeOffer.childPricePkr
        : adultFare
  const effectiveInfantFare =
    !activeOffer.allowsInfants
      ? 0
      : activeOffer.infantPricePkr > 0
        ? activeOffer.infantPricePkr
        : 0
  const hasUnpricedInfant =
    infants > 0 && activeOffer.allowsInfants && effectiveInfantFare <= 0

  const isPriceAvailable = adultFare > 0
  const estimatedTotal = useMemo(() => {
    if (!isPriceAvailable) return 0
    return (
      adults * adultFare +
      children * effectiveChildFare +
      infants * effectiveInfantFare
    )
  }, [
    adults,
    children,
    infants,
    adultFare,
    effectiveChildFare,
    effectiveInfantFare,
    isPriceAvailable,
  ])

  function updateAdults(delta: number) {
    const nextAdults = Math.max(1, Math.min(30, adults + delta))
    form.setValue("adults", nextAdults, { shouldValidate: true })
    if (infants > nextAdults) {
      form.setValue("infants", nextAdults, { shouldValidate: true })
    }
    setSubmissionKey(createSubmissionKey("tkt"))
  }

  function updateChildren(delta: number) {
    if (!canEverBookChildren && delta > 0) return
    const next = Math.max(0, Math.min(20, children + delta))
    form.setValue("children", next, { shouldValidate: true })
    setSubmissionKey(createSubmissionKey("tkt"))
  }

  function updateInfants(delta: number) {
    if (!canEverBookInfants && delta > 0) return
    const next = Math.max(0, Math.min(10, adults, infants + delta))
    form.setValue("infants", next, { shouldValidate: true })
    setSubmissionKey(createSubmissionKey("tkt"))
  }

  const bookingMutation = useMutation(
    {
      mutationFn: async (values: GroupTicketFormValues) => {
        const attribution = readStoredAttribution()
        return createInstantCatalogBookingAction({
          kind: "group_ticket",
          ticketId: activeOffer.ticketId,
          adults: values.adults,
          children: values.children,
          infants: values.infants,
          customerName: values.customerName.trim(),
          customerPhone: values.customerPhone.trim(),
          customerWhatsapp: (
            values.customerWhatsapp || values.customerPhone
          ).trim(),
          customerCity: values.customerCity.trim(),
          customerEmail: values.customerEmail.trim() || undefined,
          specialRequests: values.specialRequests.trim() || undefined,
          clientSubmissionId: submissionKey,
          honeypot: values.honeypot,
          ...attribution,
        })
      },
      onSuccess: (res) => {
        if (!res.success || !res.referenceNumber) {
          if (res.fieldErrors) {
            for (const [key, msg] of Object.entries(res.fieldErrors)) {
              if (
                key === "customerName" ||
                key === "customerCity" ||
                key === "customerPhone" ||
                key === "customerWhatsapp" ||
                key === "customerEmail" ||
                key === "specialRequests"
              ) {
                form.setError(key, { message: msg })
              }
            }
          }
          const message =
            res.error ||
            "Unable to hold flight seats right now. Please verify passenger details or contact our ticketing desk."
          setServerError(message)
          toast.add({
            title: "Seat Hold Failed",
            description: message,
            type: "error",
          })
          return
        }

        setServerError(null)
        const submittedValues = form.getValues()
        const resolvedTotalPkr = res.agreedTotalPkr ?? estimatedTotal
        trackPublicEvent("booking_submitted", {
          booking_source: "group_ticket",
          ticket_code: activeOffer.ticketCode,
          adults: submittedValues.adults,
          children: submittedValues.children,
          infants: submittedValues.infants,
          agreed_total_pkr: resolvedTotalPkr,
        })
        setSuccessResult({
          referenceNumber: res.referenceNumber,
          agreedTotalPkr: resolvedTotalPkr,
          statusPath: res.statusPath || undefined,
          documentPortalPath: res.documentPortalPath || undefined,
          whatsappHref: res.whatsappHref || undefined,
        })
        toast.add({
          title: "Flight Seat Hold Logged",
          description: `Provisional hold reference ${res.referenceNumber} logged for ${activeOffer.ticketCode}.`,
          type: "success",
        })
      },
      onError: (err) => {
        const message =
          err instanceof Error
            ? err.message
            : "Failed to submit group ticket reservation. Please try again."
        setServerError(message)
        toast.add({
          title: "Submission Error",
          description: message,
          type: "error",
        })
      },
    },
    queryClient
  )

  const onSubmit = form.handleSubmit((values) => {
    if (
      bookingMutation.isPending ||
      isSoldOut ||
      isOverCapacity ||
      isAdultOnlyBlocked ||
      !activeOffer.eligible ||
      !isPriceAvailable
    ) {
      return
    }
    setServerError(null)
    bookingMutation.mutate(values)
  })

  function handleResetAndClose() {
    setSuccessResult(null)
    setServerError(null)
    form.clearErrors()
    setCopiedRef(false)
    setSubmissionKey(createSubmissionKey("tkt"))
    setOpen(false)
  }

  async function handleCopyReference(referenceNumber: string) {
    try {
      await navigator.clipboard.writeText(referenceNumber)
      setCopiedRef(true)
      toast.add({
        title: "Reference copied",
        description: `${referenceNumber} copied to clipboard.`,
        type: "success",
      })
      setTimeout(() => setCopiedRef(false), 2200)
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  const maskedOfferRef = activeOffer.ticketCode || ticket.slug
  const fallbackWhatsappUrl = toWaMeUrl(
    agencyWhatsapp,
    successResult
      ? `Assalam-o-Alaikum Al Ramlah Travels, my Group Ticket seat hold reference is ${successResult.referenceNumber} (${ticket.originCode} to ${ticket.destinationCode}, ${adults} Adult${adults > 1 ? "s" : ""}, ${children} Child, ${infants} Infant). [Ref: ${maskedOfferRef}] Please confirm PNR issuance.`
      : `Assalam-o-Alaikum Al Ramlah Travels, please confirm availability on group ticket (${ticket.originCode} to ${ticket.destinationCode}, ${partySeatCount} seat${partySeatCount === 1 ? "" : "s"}). [Ref: ${maskedOfferRef}]`
  )
  const finalWhatsappUrl = successResult?.whatsappHref || fallbackWhatsappUrl

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) {
          setServerError(null)
          form.clearErrors()
          setCopiedRef(false)
        }
      }}
    >
      {!hideTrigger ? (
        <DialogTrigger
          render={
            trigger && React.isValidElement(trigger) ? (
              trigger
            ) : (
              <Button
                type="button"
                disabled={isSoldOut || !isPriceAvailable}
                className="min-h-10 bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {isSoldOut ? "Sold Out" : "Reserve Flight Seats"}
              </Button>
            )
          }
        />
      ) : null}

      <DialogContent className="max-h-[92vh] overflow-y-auto overscroll-contain sm:max-w-xl">
        {successResult ? (
          <div className="flex flex-col gap-5 py-2">
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
                <CheckCircle2 className="size-8" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-1">
                <DialogTitle className="font-heading text-2xl font-bold text-primary">
                  Flight Seat Hold Logged
                </DialogTitle>
                <DialogDescription className="text-sm text-muted-foreground">
                  Our Askari 10 ticketing desk has logged your seat hold for{" "}
                  <strong className="text-foreground">
                    {activeOffer.ticketCode}
                  </strong>{" "}
                  ({ticket.originCode} to {ticket.destinationCode}).
                </DialogDescription>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-2xl bg-secondary/75 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <span className="font-semibold text-muted-foreground">
                  Booking Reference
                </span>
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-background px-3 py-1 font-mono text-sm font-bold text-primary tabular-nums">
                    {successResult.referenceNumber}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void handleCopyReference(successResult.referenceNumber)
                    }
                    aria-label="Copy booking reference number"
                    className="min-h-8 bg-background text-xs font-semibold text-primary"
                  >
                    {copiedRef ? (
                      <Check data-icon="inline-start" aria-hidden="true" />
                    ) : (
                      <Copy data-icon="inline-start" aria-hidden="true" />
                    )}
                    <span>{copiedRef ? "Copied" : "Copy"}</span>
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  Carrier &amp; Sector
                </span>
                <span className="font-semibold text-foreground">
                  {carrierName} ({ticket.originCode} to {ticket.destinationCode}
                  )
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  Outbound Departure
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  <span className="font-mono">
                    {ticket.outboundFlightNumber}
                  </span>{" "}
                  on{" "}
                  <span className="font-mono">
                    {formatDisplayDate(ticket.outboundDate, "TBA")}
                  </span>
                  {ticket.outboundTime ? (
                    <>
                      {" "}
                      at{" "}
                      <span className="font-mono">{ticket.outboundTime}</span>
                    </>
                  ) : null}
                </span>
              </div>

              {ticket.isRoundTrip && ticket.returnDate ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Return Flight</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    <span className="font-mono">
                      {ticket.returnFlightNumber || "Return Leg"}
                    </span>{" "}
                    on{" "}
                    <span className="font-mono">
                      {formatDisplayDate(ticket.returnDate, "TBA")}
                    </span>
                    {ticket.returnTime ? (
                      <>
                        {" "}
                        at{" "}
                        <span className="font-mono">{ticket.returnTime}</span>
                      </>
                    ) : null}
                  </span>
                </div>
              ) : null}

              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Passenger Summary</span>
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {partySeatCount} Seat{partySeatCount === 1 ? "" : "s"} (
                  {adults}A, {children}C{infants > 0 ? `, ${infants}I` : ""})
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                <span className="font-semibold text-foreground">
                  {hasUnpricedInfant
                    ? "Est. Base Total (Excl. Infant)"
                    : "Payable Total (PKR)"}
                </span>
                <span className="font-mono text-base font-bold text-primary tabular-nums">
                  {formatPkr(successResult.agreedTotalPkr)}
                </span>
              </div>
              {hasUnpricedInfant ? (
                <p className="font-semibold text-gold-text">
                  Excl. On-Request Infant Fare: Pending Concierge Quote before
                  deposit.
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              {finalWhatsappUrl ? (
                <a
                  href={finalWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-wa-surface="group_ticket_modal_confirmed"
                  data-wa-city={ticket.originCode || undefined}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:text-sm"
                >
                  <MessageCircle className="size-4" aria-hidden="true" />
                  <span>Confirm PNR on WhatsApp</span>
                </a>
              ) : null}

              <Link
                href={
                  successResult.statusPath ||
                  `/track?trackRef=${encodeURIComponent(successResult.referenceNumber)}`
                }
                onClick={() => setOpen(false)}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs font-semibold text-primary transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-85 motion-reduce:transition-none sm:text-sm"
              >
                <Search className="size-4" aria-hidden="true" />
                <span>Track Booking &amp; Deposit Instructions</span>
              </Link>
            </div>

            {successResult.documentPortalPath ? (
              <Link
                href={successResult.documentPortalPath}
                onClick={() => setOpen(false)}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-gold-border bg-accent/40 px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-accent/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
              >
                <FileUp className="size-4 text-gold-text" aria-hidden="true" />
                <span>Upload Passenger Passports &amp; CNIC Now</span>
              </Link>
            ) : (
              <p className="rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 text-center text-xs leading-relaxed text-muted-foreground">
                Passport upload opens once our desk verifies your deposit.
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleResetAndClose}
                className="w-full sm:w-auto"
              >
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant="outline"
                  className="border-gold-border bg-secondary font-mono text-xs font-bold text-gold-text"
                >
                  {activeOffer.ticketCode}
                </Badge>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">
                  {ticket.isRoundTrip ? "Round-Trip Block" : "One-Way Block"}
                </span>
              </div>
              <DialogTitle className="font-heading text-xl font-bold text-primary">
                Reserve Group Air Seats: {ticket.originCode} to{" "}
                {ticket.destinationCode}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {carrierName}
                {ticket.airline?.iataCode
                  ? ` (${ticket.airline.iataCode})`
                  : ""}{" "}
                with outbound {ticket.outboundFlightNumber} on{" "}
                <span className="tabular-nums">
                  {formatDisplayDate(ticket.outboundDate, "TBA")}
                </span>{" "}
                (
                <span className="font-mono font-semibold text-primary tabular-nums">
                  {remainingSeats}
                </span>{" "}
                seats available).
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={onSubmit}
              className="flex flex-col gap-4"
              noValidate
            >
              {/* Accessible Honeypot */}
              <Controller
                name="honeypot"
                control={form.control}
                render={({ field }) => (
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor={`gt-website-${ticket.id}`}>Website</label>
                    <input
                      id={`gt-website-${ticket.id}`}
                      type="text"
                      name="website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={field.value}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  </div>
                )}
              />

              {serverError ? (
                <Alert
                  variant="destructive"
                  className="border-status-danger-border bg-status-danger-bg text-status-danger"
                >
                  <AlertCircle aria-hidden="true" />
                  <AlertTitle>Booking Notice</AlertTitle>
                  <AlertDescription>{serverError}</AlertDescription>
                </Alert>
              ) : null}

              {/* Flight Leg Specification Well */}
              <div className="flex flex-col gap-2.5 rounded-xl bg-secondary/70 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                    <Plane className="size-3.5" aria-hidden="true" />
                    <span className="tabular-nums">
                      {ticket.outboundFlightNumber}:{" "}
                      {formatDisplayDate(ticket.outboundDate, "TBA")}
                      {ticket.outboundTime ? ` (${ticket.outboundTime})` : ""}
                    </span>
                  </span>
                  {ticket.isRoundTrip && ticket.returnDate ? (
                    <span className="font-semibold text-foreground tabular-nums">
                      Return{" "}
                      {ticket.returnFlightNumber ? (
                        <span className="font-mono">
                          {ticket.returnFlightNumber}
                        </span>
                      ) : null}
                      :{" "}
                      <span className="font-mono">
                        {formatDisplayDate(ticket.returnDate, "TBA")}
                      </span>
                      {ticket.returnTime ? (
                        <>
                          {" "}
                          (
                          <span className="font-mono">{ticket.returnTime}</span>
                          )
                        </>
                      ) : null}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Luggage
                      className="size-3.5 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>
                      {activeOffer.baggageAllowance ||
                        "Standard Airline Baggage"}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Utensils
                      className="size-3.5 text-gold-text"
                      aria-hidden="true"
                    />
                    <span>
                      {formatTriStateMealLabel(activeOffer.mealIncluded)}
                    </span>
                  </span>
                  {!stopInfo.isDirect ? (
                    <span className="inline-flex items-center rounded-md border border-gold-border/60 bg-accent/60 px-2 py-0.5 font-mono font-semibold text-primary tabular-nums">
                      {stopInfo.badgeLabel}
                    </span>
                  ) : null}
                  {isAdultOnlyBlock ? (
                    <span className="inline-flex items-center rounded-md border border-status-warning-border bg-status-warning-bg px-2 py-0.5 font-semibold text-status-warning">
                      Adults Only (12+)
                    </span>
                  ) : null}
                </div>
                {!stopInfo.isDirect && stopInfo.outboundLegs.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/60 pt-2 text-xs text-muted-foreground tabular-nums">
                    {stopInfo.outboundLegs.map((leg, legIdx) => (
                      <span key={`modal-leg-${legIdx}`}>
                        Leg {legIdx + 1}:{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {leg.from} → {leg.to}
                        </span>
                        {leg.flightNumber ? (
                          <>
                            {" "}
                            (
                            <span className="font-mono">
                              {leg.flightNumber}
                            </span>
                            )
                          </>
                        ) : null}
                        {leg.departureTime && leg.arrivalTime ? (
                          <>
                            {" "}
                            <span className="font-mono">
                              {leg.departureTime}
                            </span>{" "}
                            to{" "}
                            <span className="font-mono">{leg.arrivalTime}</span>
                          </>
                        ) : null}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {isAdultOnlyBlock ? (
                <Alert className="border-status-warning-border bg-status-warning-bg text-foreground">
                  <AlertCircle
                    className="text-status-warning"
                    aria-hidden="true"
                  />
                  <AlertTitle className="text-status-warning">
                    Adults Only Group Allotment (12+ Years)
                  </AlertTitle>
                  <AlertDescription className="text-xs text-foreground">
                    This carrier seat block only accepts adult passengers aged
                    12 and above.{" "}
                    {!canEverBookChildren
                      ? "Child seats (2–11 yrs) are not permitted on this allotment. "
                      : ""}
                    {!canEverBookInfants
                      ? "Lap infants (<2 yrs) are not permitted on this allotment. "
                      : ""}
                    Contact our ticketing desk on WhatsApp for family-eligible
                    alternatives on this route.
                  </AlertDescription>
                </Alert>
              ) : null}

              {activeOffer.isBackup ? (
                <Alert className="border-gold-border bg-accent/55 text-primary">
                  <AlertCircle className="text-gold-text" aria-hidden="true" />
                  <AlertTitle>
                    {ticket.allowsChildren === false ||
                    ticket.allowsInfants === false
                      ? "Matched Family-Eligible Seat Block"
                      : "Matched Open Seat Block"}
                  </AlertTitle>
                  <AlertDescription className="text-xs text-foreground">
                    For{" "}
                    <span className="font-mono font-semibold tabular-nums">
                      {partySeatCount}
                    </span>{" "}
                    seated passengers
                    {children > 0 || infants > 0
                      ? " (including children/infants)"
                      : ""}
                    , we matched an eligible seat block with{" "}
                    <span className="font-mono font-semibold tabular-nums">
                      {activeOffer.seatsRemaining}
                    </span>{" "}
                    seats available at{" "}
                    <span className="font-mono font-semibold tabular-nums">
                      {formatPkr(adultFare)}
                    </span>{" "}
                    per adult.
                  </AlertDescription>
                </Alert>
              ) : null}

              {/* Passenger Steppers (Adults + Children = Seats; Infants = 0 Seats) */}
              <div className="flex flex-col gap-3 rounded-xl bg-secondary/55 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-muted-foreground tabular-nums">
                  <span>Passenger Seats</span>
                  <span>
                    Seats Required: {partySeatCount} of {remainingSeats} open
                    (Total Passports: {totalPassports})
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {/* Adults Stepper */}
                  <div className="flex flex-col justify-between gap-2 rounded-lg bg-card p-3">
                    <div>
                      <span className="block text-xs font-semibold text-foreground">
                        Adults (12+ yrs)
                      </span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {adultFare > 0 ? formatPkr(adultFare) : "On Request"}
                      </span>
                    </div>
                    <ButtonGroup
                      aria-label="Adults count"
                      className="w-full justify-between"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Decrease adults"
                        disabled={adults <= 1}
                        onClick={() => updateAdults(-1)}
                        className="min-h-9 min-w-9"
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                        {adults}
                      </ButtonGroupText>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Increase adults"
                        disabled={adults >= 30}
                        onClick={() => updateAdults(1)}
                        className="min-h-9 min-w-9"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </ButtonGroup>
                  </div>

                  {/* Children Stepper */}
                  <div className="flex flex-col justify-between gap-2 rounded-lg bg-card p-3">
                    <div>
                      <span className="block text-xs font-semibold text-foreground">
                        Children (2 to 11)
                      </span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {!canEverBookChildren
                          ? "Not Eligible (Adults Only)"
                          : effectiveChildFare > 0
                            ? formatPkr(effectiveChildFare)
                            : "On Request"}
                      </span>
                    </div>
                    <ButtonGroup
                      aria-label="Children count"
                      className="w-full justify-between"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Decrease children"
                        disabled={children <= 0}
                        onClick={() => updateChildren(-1)}
                        className="min-h-9 min-w-9"
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                        {children}
                      </ButtonGroupText>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Increase children"
                        disabled={!canEverBookChildren || children >= 20}
                        onClick={() => updateChildren(1)}
                        className="min-h-9 min-w-9"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </ButtonGroup>
                  </div>

                  {/* Infants Stepper */}
                  <div className="flex flex-col justify-between gap-2 rounded-lg bg-card p-3">
                    <div>
                      <span className="block text-xs font-semibold text-foreground">
                        Infants (0 seats)
                      </span>
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">
                        {!canEverBookInfants
                          ? "Not Eligible (Adults Only)"
                          : effectiveInfantFare > 0
                            ? formatPkr(effectiveInfantFare)
                            : "On Request"}
                      </span>
                    </div>
                    <ButtonGroup
                      aria-label="Infants count"
                      className="w-full justify-between"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Decrease infants"
                        disabled={infants <= 0}
                        onClick={() => updateInfants(-1)}
                        className="min-h-9 min-w-9"
                      >
                        <Minus aria-hidden="true" />
                      </Button>
                      <ButtonGroupText className="flex-1 justify-center bg-card font-mono text-sm font-bold text-primary tabular-nums">
                        {infants}
                      </ButtonGroupText>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label="Increase infants"
                        disabled={
                          !canEverBookInfants ||
                          infants >= Math.min(10, adults)
                        }
                        onClick={() => updateInfants(1)}
                        className="min-h-9 min-w-9"
                      >
                        <Plus aria-hidden="true" />
                      </Button>
                    </ButtonGroup>
                  </div>
                </div>

                {isAdultOnlyBlocked ? (
                  <Alert
                    variant="destructive"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger"
                  >
                    <AlertCircle aria-hidden="true" />
                    <AlertTitle>Adults-Only Fare Policy</AlertTitle>
                    <AlertDescription>
                      {activeOffer.ineligibilityReason === "adult_only_children"
                        ? "No open seat block on this flight permits children (2–11 yrs) for the selected party size. Reduce children to 0 or message our ticketing desk for a family-eligible flight."
                        : "No open seat block on this flight permits lap infants (<2 yrs) for the selected party size. Reduce infants to 0 or message our ticketing desk for a family-eligible flight."}
                    </AlertDescription>
                  </Alert>
                ) : null}

                {isOverCapacity ? (
                  <Alert
                    variant="destructive"
                    className="border-status-danger-border bg-status-danger-bg text-status-danger"
                  >
                    <AlertCircle aria-hidden="true" />
                    <AlertTitle>Capacity Limit Reached</AlertTitle>
                    <AlertDescription>
                      Requested {partySeatCount} seat
                      {partySeatCount === 1 ? "" : "s"} exceeds the{" "}
                      {remainingSeats} remaining on this block (infants travel
                      on lap with 0 seats).
                    </AlertDescription>
                  </Alert>
                ) : null}
              </div>

              {/* Lead Traveler Contact Fields */}
              <FieldGroup className="gap-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Controller
                    name="customerName"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`gt-name-${ticket.id}`}>
                          Lead Traveler Name *
                        </FieldLabel>
                        <Input
                          {...field}
                          id={`gt-name-${ticket.id}`}
                          placeholder="e.g. Muhammad Usman"
                          aria-invalid={fieldState.invalid}
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />

                  <Controller
                    name="customerCity"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`gt-city-${ticket.id}`}>
                          City of Residence *
                        </FieldLabel>
                        <Input
                          {...field}
                          id={`gt-city-${ticket.id}`}
                          placeholder="e.g. Lahore / Karachi"
                          aria-invalid={fieldState.invalid}
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Controller
                    name="customerPhone"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`gt-phone-${ticket.id}`}>
                          Phone Number *
                        </FieldLabel>
                        <Input
                          {...field}
                          id={`gt-phone-${ticket.id}`}
                          type="tel"
                          placeholder="0327 4029701"
                          aria-invalid={fieldState.invalid}
                          onChange={(e) => {
                            const nextPhone = e.target.value
                            const prevPhone = form.getValues("customerPhone")
                            const prevWa = form.getValues("customerWhatsapp")
                            field.onChange(nextPhone)
                            if (!prevWa || prevWa === prevPhone) {
                              form.setValue("customerWhatsapp", nextPhone)
                            }
                          }}
                          className="font-mono tabular-nums"
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />

                  <Controller
                    name="customerWhatsapp"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor={`gt-wa-${ticket.id}`}>
                          WhatsApp Number *
                        </FieldLabel>
                        <Input
                          {...field}
                          id={`gt-wa-${ticket.id}`}
                          type="tel"
                          placeholder="0327 4029701"
                          aria-invalid={fieldState.invalid}
                          className="font-mono tabular-nums"
                          required
                        />
                        <FieldError errors={[fieldState.error]} />
                      </Field>
                    )}
                  />
                </div>

                <Controller
                  name="customerEmail"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`gt-email-${ticket.id}`}>
                        Email Address (Optional)
                      </FieldLabel>
                      <Input
                        {...field}
                        id={`gt-email-${ticket.id}`}
                        type="email"
                        placeholder="traveler@example.com"
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />

                <Controller
                  name="specialRequests"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor={`gt-notes-${ticket.id}`}>
                        Special Requests (Passport Notes, Wheelchair, Family
                        PNR)
                      </FieldLabel>
                      <Textarea
                        {...field}
                        id={`gt-notes-${ticket.id}`}
                        rows={2}
                        placeholder="Seat grouping, wheelchair assistance, or pairing with a Land-Only Umrah package..."
                        aria-invalid={fieldState.invalid}
                      />
                      <FieldError errors={[fieldState.error]} />
                    </Field>
                  )}
                />
              </FieldGroup>

              {/* Live Estimated Fare Summary */}
              <div className="flex flex-col justify-between gap-2 rounded-xl border border-gold-border bg-accent/45 p-3.5 text-xs sm:flex-row sm:items-center">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground tabular-nums">
                    {isPriceAvailable
                      ? `${hasUnpricedInfant ? "Est. Base Total (Excl. Infant): " : ""}${adults} Adult x ${formatPkr(adultFare)}${
                          children > 0
                            ? ` + ${children} Child x ${formatPkr(effectiveChildFare)}`
                            : ""
                        }${
                          infants > 0
                            ? hasUnpricedInfant
                              ? ` + ${infants} Infant${infants > 1 ? "s" : ""} (Excl. On-Request Infant Fare)`
                              : ` + ${infants} Infant x ${formatPkr(effectiveInfantFare)}`
                            : ""
                        }`
                      : "Fare quoted by Askari 10 ticketing desk upon review:"}
                  </span>
                  <span className="font-mono text-base font-bold text-primary tabular-nums">
                    {isPriceAvailable
                      ? formatPkr(estimatedTotal)
                      : "On Request"}
                  </span>
                  {hasUnpricedInfant && isPriceAvailable ? (
                    <span className="mt-0.5 block font-semibold text-gold-text">
                      Excl. On-Request Infant Fare (concierge confirmation
                      required)
                    </span>
                  ) : null}
                </div>
                <Badge
                  variant="outline"
                  className="self-start border-gold-border bg-card text-xs font-semibold text-foreground sm:self-auto"
                >
                  {hasUnpricedInfant
                    ? "Pending Concierge Quote"
                    : "Live Soft Seat Hold"}
                </Badge>
              </div>

              <DialogFooter className="pt-2">
                <DialogClose
                  render={
                    <Button
                      variant="outline"
                      type="button"
                      className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    />
                  }
                >
                  Cancel
                </DialogClose>
                <Button
                  type="submit"
                  disabled={
                    bookingMutation.isPending ||
                    isSoldOut ||
                    isOverCapacity ||
                    isAdultOnlyBlocked ||
                    !activeOffer.eligible ||
                    !isPriceAvailable
                  }
                  className="bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {bookingMutation.isPending ? (
                    <Spinner data-icon="inline-start" aria-hidden="true" />
                  ) : (
                    <ArrowRight data-icon="inline-start" aria-hidden="true" />
                  )}
                  <span>Confirm Seat Hold</span>
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
