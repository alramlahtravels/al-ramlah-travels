"use client"

import * as React from "react"
import { Suspense, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation } from "@tanstack/react-query"
import { AnimatePresence, motion } from "motion/react"
import { Controller, useForm } from "react-hook-form"
import { z } from "zod"
import {
  AlertCircle,
  Building,
  Car,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  FileUp,
  FolderCheck,
  Gift,
  MessageCircle,
  Plane,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react"
import {
  lookupApplicationStatus,
  respondToApplicationQuoteAction,
  type StatusLookupResult,
} from "@/app/actions/applications"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import { HARAMAIN_EASE } from "@/components/motion"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { formatPkr, toWaMeUrl } from "@/components/public/public-utils"
import {
  buildPublicPassengerManifestSummary,
  formatFlightStopSummary,
  formatTriStateMealLabel,
  resolveOrderedHaramainStayDisplay,
} from "@/components/seo/umrah-pricing-helpers"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  ResponsiveDataCell,
  ResponsiveDataTable,
  ResponsiveTableBody,
  ResponsiveTableHead,
  ResponsiveTableHeader,
  ResponsiveTableRow,
} from "@/components/public/responsive-data-table"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/components/ui/toast"
import { DEFAULT_COMPANY_INFO } from "@/lib/company-info"
import {
  formatDisplayDate,
  formatPktTimestampDisplayDate,
} from "@/lib/domain/date-formatters"
import { formatCitySequence } from "@/lib/domain"
import { cn } from "@/lib/utils"

export interface StatusTrackerProps {
  agencyWhatsapp?: string
  surfaceClassName?: string
  variant?: "section" | "standalone"
}

export function sanitizeTrackRefParam(raw: string | null | undefined): string {
  if (!raw) return ""
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
  if (!cleaned.startsWith("ART-")) return ""
  return cleaned.slice(0, 32)
}

function StatusTrackerUrlHydrator({
  onPrefillRef,
  scrollOnPrefill = true,
}: {
  onPrefillRef: (refCode: string) => void
  scrollOnPrefill?: boolean
}): null {
  const searchParams = useSearchParams()
  const trackRefRaw = searchParams.get("trackRef") || searchParams.get("ref")

  useEffect(() => {
    const cleanRef = sanitizeTrackRefParam(trackRefRaw)
    if (!cleanRef) return
    onPrefillRef(cleanRef)
    if (scrollOnPrefill && typeof document !== "undefined") {
      document
        .getElementById("track-status")
        ?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [onPrefillRef, scrollOnPrefill, trackRefRaw])

  return null
}

function StatusActionIcon({
  loading,
  mode,
}: {
  loading: boolean
  mode: "search" | "check"
}) {
  if (loading) {
    return (
      <Spinner
        data-icon="inline-start"
        className="text-gold motion-reduce:animate-none"
        aria-hidden="true"
      />
    )
  }
  return mode === "search" ? (
    <Search data-icon="inline-start" className="text-gold" aria-hidden="true" />
  ) : (
    <CheckCircle2
      data-icon="inline-start"
      className="text-gold"
      aria-hidden="true"
    />
  )
}

const lookupFormSchema = z.object({
  referenceNumber: z
    .string()
    .trim()
    .min(8, "Enter your ART reference code (e.g. ART-20261114-…).")
    .max(32, "Reference code is too long."),
  customerPhone: z
    .string()
    .trim()
    .min(7, "Enter the matching registered phone or WhatsApp number.")
    .max(32, "Phone number is too long."),
})

type LookupFormValues = z.infer<typeof lookupFormSchema>

const revisionFormSchema = z.object({
  revisionNotes: z
    .string()
    .trim()
    .min(5, "Please describe the changes you want (at least 5 characters).")
    .max(1000, "Revision notes must be 1,000 characters or fewer."),
})

type RevisionFormValues = z.infer<typeof revisionFormSchema>

export function StatusTracker({
  agencyWhatsapp: propWhatsapp,
  surfaceClassName = "bg-background",
  variant = "section",
}: StatusTrackerProps = {}) {
  const queryClient = useSafeQueryClient()
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [lookupData, setLookupData] = useState<StatusLookupResult | null>(null)

  const [showRevisionForm, setShowRevisionForm] = useState(false)
  const [decisionMessage, setDecisionMessage] = useState<string | null>(null)
  const [decisionError, setDecisionError] = useState<string | null>(null)
  const [expiredScheduleCode, setExpiredScheduleCode] = useState<
    "DEPARTURE_EXPIRED" | "TICKET_EXPIRED" | null
  >(null)

  const lookupForm = useForm<LookupFormValues>({
    resolver: zodResolver(lookupFormSchema),
    defaultValues: {
      referenceNumber: "",
      customerPhone: "",
    },
  })

  const revisionForm = useForm<RevisionFormValues>({
    resolver: zodResolver(revisionFormSchema),
    defaultValues: {
      revisionNotes: "",
    },
  })

  const handlePrefillRef = useCallback(
    (refCode: string) => {
      const current = lookupForm.getValues("referenceNumber")
      if (current.trim().length === 0) {
        lookupForm.setValue("referenceNumber", refCode)
      }
    },
    [lookupForm]
  )

  useEffect(() => {
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<{ referenceNumber?: string }>
      const clean = sanitizeTrackRefParam(custom.detail?.referenceNumber)
      if (clean) {
        lookupForm.setValue("referenceNumber", clean)
      }
    }
    window.addEventListener("alramlah:prefill-tracker", handler)
    return () => window.removeEventListener("alramlah:prefill-tracker", handler)
  }, [lookupForm])

  const lookupMutation = useMutation(
    {
      mutationFn: async (values: LookupFormValues) =>
        lookupApplicationStatus({
          referenceNumber: values.referenceNumber.trim(),
          customerPhone: values.customerPhone.trim(),
        }),
      onSuccess: (res) => {
        if (res.success && res.application) {
          trackPublicEvent("booking_status_tracked", {
            found: true,
            application_status: res.application.status,
            source: res.application.source,
          })
          setLookupError(null)
          setExpiredScheduleCode(null)
          setLookupData(res)
          revisionForm.reset({
            revisionNotes: res.application.revisionNotesCustomer ?? "",
          })
          return
        }
        trackPublicEvent("booking_status_tracked", {
          found: false,
        })
        const msg =
          res.error ||
          "Unable to verify inquiry with the provided reference number and phone number."
        setLookupError(msg)
        setLookupData(null)
        toast.add({
          title: "Verification Failed",
          description: msg,
          type: "error",
        })
      },
      onError: (err) => {
        const msg = err instanceof Error ? err.message : "Lookup failed."
        setLookupError(msg)
        setLookupData(null)
        toast.add({
          title: "Lookup Error",
          description: msg,
          type: "error",
        })
      },
    },
    queryClient
  )

  const onLookupSubmit = lookupForm.handleSubmit((values) => {
    if (lookupMutation.isPending) return
    setLookupError(null)
    setDecisionMessage(null)
    setDecisionError(null)
    setShowRevisionForm(false)
    lookupMutation.mutate(values)
  })

  const decisionMutation = useMutation(
    {
      mutationFn: async (input: {
        decision: "accept" | "request_revision"
        revisionNotes?: string
      }) => {
        if (!lookupData?.application) {
          throw new Error("No active application loaded.")
        }
        const activePhone = lookupForm.getValues("customerPhone").trim()
        const displayedGrandTotal =
          lookupData.quote?.grandTotalPkr ??
          lookupData.application.latestQuote?.grandTotalPkr
        const res = await respondToApplicationQuoteAction({
          referenceNumber: lookupData.application.referenceNumber,
          customerPhone: activePhone,
          decision: input.decision,
          expectedAgreedTotalPkr:
            input.decision === "accept" &&
            typeof displayedGrandTotal === "number" &&
            displayedGrandTotal > 0
              ? displayedGrandTotal
              : undefined,
          revisionNotes:
            input.decision === "request_revision"
              ? input.revisionNotes?.trim()
              : undefined,
        })
        return {
          res,
          decision: input.decision,
          notes: input.revisionNotes?.trim(),
          referenceNumber: lookupData.application.referenceNumber,
          activePhone,
        }
      },
      onSuccess: async ({
        res,
        decision,
        notes,
        referenceNumber,
        activePhone,
      }) => {
        if (!res.success) {
          const msg = res.error || "Unable to record your quotation response."
          setDecisionError(msg)
          const resCode = (
            res as { code?: "DEPARTURE_EXPIRED" | "TICKET_EXPIRED" | string }
          ).code
          if (
            resCode === "DEPARTURE_EXPIRED" ||
            resCode === "TICKET_EXPIRED"
          ) {
            setExpiredScheduleCode(resCode)
          } else {
            setExpiredScheduleCode(null)
          }
          toast.add({
            title:
              resCode === "DEPARTURE_EXPIRED" || resCode === "TICKET_EXPIRED"
                ? "Departure Date Passed"
                : "Response Not Recorded",
            description: msg,
            type: "error",
          })
          return
        }
        setExpiredScheduleCode(null)

        const nextStatus =
          res.status ??
          (decision === "accept" ? "quoted" : "revision_requested")
        const nextQuoteAccepted =
          decision === "accept"
            ? Boolean(res.quoteAcceptedByCustomer ?? true)
            : false

        setLookupData((prev) => {
          if (!prev?.application) return prev
          return {
            ...prev,
            application: {
              ...prev.application,
              status: nextStatus,
              quoteAcceptedByCustomer: nextQuoteAccepted,
              revisionNotesCustomer:
                decision === "request_revision"
                  ? (notes ?? null)
                  : prev.application.revisionNotesCustomer,
              voucherUrl:
                res.voucherUrl !== undefined
                  ? res.voucherUrl
                  : prev.application.voucherUrl,
              voucherGateState:
                res.voucherGateState ?? prev.application.voucherGateState,
            },
          }
        })

        setDecisionError(null)
        setShowRevisionForm(false)

        if (decision === "accept") {
          const isFullyApproved = nextStatus === "approved"
          const isAwaitingIssuance =
            res.voucherGateState === "awaiting_supplier_issuance"
          const msg =
            isFullyApproved && res.voucherGateState === "unlocked"
              ? "Alhamdulillah. Your quotation is approved and your QR-signed Travel Confirmation Voucher is ready below."
              : isFullyApproved && isAwaitingIssuance
                ? "Alhamdulillah. Your booking is approved and payment is verified. Our operations desk is finalizing airline and hotel voucher issuance — your QR-signed voucher will unlock here automatically."
                : "Alhamdulillah. Your quotation confirmation has been recorded. Please share your deposit transfer receipt with our Concierge on WhatsApp to lock your seats and open passport uploads."
          setDecisionMessage(msg)
          toast.add({
            title: isFullyApproved
              ? "Quotation Approved"
              : "Quotation Confirmed",
            description:
              isFullyApproved && res.voucherGateState === "unlocked"
                ? "Signed Travel Confirmation Voucher ready."
                : isFullyApproved && isAwaitingIssuance
                  ? "Confirming airline & hotel issuance with our desk."
                  : "Share deposit receipt with Concierge to lock seats & open passport upload.",
            type: "success",
          })
          if (res.voucherGateState === "unlocked") {
            try {
              const refreshed = await lookupApplicationStatus({
                referenceNumber,
                customerPhone: activePhone,
              })
              if (refreshed.success && refreshed.application) {
                setLookupData(refreshed)
              }
            } catch {
              // Non-fatal refresh for document checklist summary
            }
          }
        } else {
          const msg =
            "Your revision request has been sent to our Lahore booking team. We will notify you on WhatsApp as soon as your updated quote is ready."
          setDecisionMessage(msg)
          toast.add({
            title: "Revision Requested",
            description:
              "Our Lahore booking team has been notified with your notes.",
            type: "success",
          })
        }
      },
      onError: (err) => {
        const msg =
          err instanceof Error
            ? err.message
            : "Unable to record your quotation response."
        setDecisionError(msg)
        toast.add({
          title: "Submission Error",
          description: msg,
          type: "error",
        })
      },
    },
    queryClient
  )

  const onRevisionSubmit = revisionForm.handleSubmit((values) => {
    if (decisionMutation.isPending) return
    decisionMutation.mutate({
      decision: "request_revision",
      revisionNotes: values.revisionNotes,
    })
  })

  const app = lookupData?.application
  const quote = lookupData?.quote ?? app?.latestQuote ?? null
  const agencyWhatsapp =
    lookupData?.agencyWhatsapp ??
    propWhatsapp ??
    DEFAULT_COMPANY_INFO.primaryWhatsapp

  const trackSubmitLabel = lookupMutation.isPending
    ? "Verifying inquiry…"
    : "Track Application Status"

  const isStandalone = variant === "standalone"

  const trackerLookupForm = (
    <form
      onSubmit={onLookupSubmit}
      className="flex flex-col gap-3.5"
      noValidate
    >
      <FieldGroup className="gap-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Controller
            name="referenceNumber"
            control={lookupForm.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel
                  htmlFor="tracker-ref"
                  className="text-xs font-semibold text-primary"
                >
                  Reference Code *
                </FieldLabel>
                <Input
                  {...field}
                  id="tracker-ref"
                  type="text"
                  required
                  placeholder="e.g. ART-20261114-K9P4M2X7Q8"
                  onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                  aria-invalid={fieldState.invalid || Boolean(lookupError)}
                  aria-describedby={
                    lookupError ? "tracker-lookup-error" : undefined
                  }
                  className="h-11 rounded-xl bg-background px-3.5 font-mono text-sm font-medium text-foreground tabular-nums placeholder:text-xs focus-visible:border-ring focus-visible:bg-card focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:placeholder:text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />

          <Controller
            name="customerPhone"
            control={lookupForm.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel
                  htmlFor="tracker-phone"
                  className="text-xs font-semibold text-primary"
                >
                  Registered Phone *
                </FieldLabel>
                <Input
                  {...field}
                  id="tracker-phone"
                  type="tel"
                  required
                  placeholder="0327 4029701 / +44 7911…"
                  aria-invalid={fieldState.invalid || Boolean(lookupError)}
                  aria-describedby={
                    lookupError ? "tracker-lookup-error" : undefined
                  }
                  className="h-11 rounded-xl bg-background px-3.5 font-mono text-sm font-medium text-foreground tabular-nums placeholder:text-xs focus-visible:border-ring focus-visible:bg-card focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:placeholder:text-sm"
                />
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
        </div>

        <AnimatePresence initial={false}>
          {lookupError && (
            <motion.div
              key="tracker-error"
              id="tracker-lookup-error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: HARAMAIN_EASE }}
            >
              <Alert
                role="alert"
                variant="destructive"
                className="border-destructive/30 bg-destructive/10 text-destructive"
              >
                <AlertCircle aria-hidden="true" />
                <AlertTitle>Unable to Verify Inquiry</AlertTitle>
                <AlertDescription className="text-destructive/90">
                  {lookupError}
                </AlertDescription>
              </Alert>
            </motion.div>
          )}
        </AnimatePresence>

        <Button
          type="submit"
          disabled={lookupMutation.isPending}
          className="min-h-11 w-full rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StatusActionIcon loading={lookupMutation.isPending} mode="search" />
          <span>{trackSubmitLabel}</span>
        </Button>
      </FieldGroup>
    </form>
  )

  const dossierContent = app ? (
    <>
      {/* Header details */}
      <div className="mb-6 flex flex-col justify-between gap-3 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-mono text-lg font-bold text-primary tabular-nums">
              {app.referenceNumber}
            </span>
            <span className="text-muted-foreground" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-semibold text-muted-foreground capitalize">
              {app.presetMode.replace(/_/g, " ")}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Registered to{" "}
            <strong className="text-foreground">{app.customerName}</strong> (
            {app.customerCity}), submitted on{" "}
            <span className="tabular-nums">
              {formatPktTimestampDisplayDate(app.createdAt)}
            </span>
          </p>
        </div>

        {/* Status Badge */}
        <div className="self-start sm:self-auto">
          {(app.status === "pending_quote" || app.status === "new") && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-status-warning-border bg-status-warning-bg px-3 py-1 text-xs font-bold text-status-warning">
              <Clock className="size-3.5" aria-hidden="true" />
              Pending Review
            </span>
          )}
          {app.status === "quoted" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-status-info-border bg-status-info-bg px-3 py-1 text-xs font-bold text-status-info">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {app.quoteAcceptedByCustomer
                ? "Quotation Confirmed (Awaiting Deposit)"
                : "Official Quotation Ready"}
            </span>
          )}
          {app.status === "revision_requested" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-status-warning-border bg-status-warning-bg px-3 py-1 text-xs font-bold text-status-warning">
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Revision Requested
            </span>
          )}
          {app.status === "approved" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-status-success-border bg-status-success-bg px-3 py-1 text-xs font-bold text-status-success">
              <CheckCircle2
                className="size-3.5 text-status-success"
                aria-hidden="true"
              />
              Application Approved
            </span>
          )}
          {app.status === "rejected" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/10 px-3 py-1 text-xs font-bold text-destructive">
              <XCircle
                className="size-3.5 text-destructive"
                aria-hidden="true"
              />
              Inquiry Closed
            </span>
          )}
          {app.status === "cancelled" && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">
              Withdrawn by Pilgrim
            </span>
          )}
        </div>
      </div>

      {/* Lifecycle Stepper */}
      <div className="mb-6">
        <span className="mb-2.5 block text-xs font-semibold text-gold-text">
          Inquiry Lifecycle Progress
        </span>

        {app.status === "rejected" ? (
          <Alert
            role="alert"
            variant="destructive"
            className="border-destructive/30 bg-destructive/10 text-destructive"
          >
            <XCircle aria-hidden="true" />
            <AlertTitle>
              Inquiry Closed: Reservation Unable to Proceed
            </AlertTitle>
            <AlertDescription className="text-destructive/90">
              This inquiry could not be confirmed due to seat or allotment
              expiry or consular constraints. Please contact our support team
              via WhatsApp for alternative departure dates.
            </AlertDescription>
          </Alert>
        ) : app.status === "cancelled" ? (
          <Alert className="border-border bg-muted">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Application Withdrawn by Pilgrim</AlertTitle>
            <AlertDescription>
              This inquiry was cancelled at the applicant&apos;s request. You
              can build a new customized journey or request a group package seat
              anytime.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div
              className={cn(
                "flex items-center gap-3 rounded-xl border p-4 transition-colors motion-reduce:transition-none sm:flex-col sm:items-center sm:gap-1 sm:text-center",
                app.status === "pending_quote" || app.status === "new"
                  ? "border-primary bg-background"
                  : "border-border bg-card"
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums",
                  app.status === "pending_quote" || app.status === "new"
                    ? "bg-primary text-primary-foreground"
                    : "bg-primary/10 text-primary"
                )}
              >
                1
              </span>
              <div className="flex flex-col sm:items-center">
                <span className="text-xs font-bold text-primary">Received</span>
                <span className="text-xs text-muted-foreground">
                  Under Review
                </span>
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-3 rounded-xl border p-4 transition-colors motion-reduce:transition-none sm:flex-col sm:items-center sm:gap-1 sm:text-center",
                app.status === "quoted" || app.status === "revision_requested"
                  ? "border-primary bg-background"
                  : "border-border bg-card"
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums",
                  app.status === "quoted" || app.status === "revision_requested"
                    ? "bg-primary text-primary-foreground"
                    : app.status === "approved"
                      ? "bg-primary/10 text-primary"
                      : "bg-surface text-muted-foreground"
                )}
              >
                2
              </span>
              <div className="flex flex-col sm:items-center">
                <span className="text-xs font-bold text-primary">
                  {app.status === "revision_requested"
                    ? "Revising Quote"
                    : app.quoteAcceptedByCustomer
                      ? "Confirmed"
                      : "Quoted"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {app.quoteAcceptedByCustomer && app.status === "quoted"
                    ? "Awaiting Deposit Receipt"
                    : "Rates Finalized"}
                </span>
              </div>
            </div>

            <div
              className={cn(
                "flex items-center gap-3 rounded-xl border p-4 transition-colors motion-reduce:transition-none sm:flex-col sm:items-center sm:gap-1 sm:text-center",
                app.status === "approved"
                  ? "border-primary bg-background"
                  : "border-border bg-card"
              )}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums",
                  app.status === "approved"
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface text-muted-foreground"
                )}
              >
                3
              </span>
              <div className="flex flex-col sm:items-center">
                <span className="text-xs font-bold text-primary">Approved</span>
                <span className="text-xs text-muted-foreground">
                  Confirmed &amp; Booked
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Voucher Gate Banner (`T-017` / `OD-04`) */}
      {app.status === "approved" && (
        <div className="mb-6">
          {app.voucherGateState === "unlocked" && app.voucherUrl ? (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-background p-5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <FileCheck2
                  className="mt-0.5 size-6 shrink-0 text-status-success"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-primary">
                      Confirmation Voucher Ready
                    </h3>
                    <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success">
                      Ready
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Your booking and payment status have been verified. Open or
                    print your official Haramain Travel Voucher anytime.
                  </p>
                </div>
              </div>
              <Link
                href={app.voucherUrl}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
              >
                <ShieldCheck className="size-4 text-gold" aria-hidden="true" />
                <span>View Signed Voucher</span>
                <ExternalLink
                  className="size-3.5 text-gold"
                  aria-hidden="true"
                />
              </Link>
            </div>
          ) : app.voucherGateState === "awaiting_supplier_issuance" ? (
            <div
              role="status"
              className="flex flex-col justify-between gap-4 rounded-2xl border border-gold-border bg-accent/45 p-5 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3">
                <ShieldCheck
                  className="mt-0.5 size-6 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-primary sm:text-base">
                      Approved · Confirming Airline &amp; Hotel Issuance
                    </h3>
                    <span className="inline-flex items-center rounded-full border border-gold-border bg-card px-2.5 py-0.5 text-xs font-semibold text-gold-text">
                      Confirming Issuance
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-foreground">
                    {app.issuanceHoldMessage ||
                      `Your booking ${app.referenceNumber} is approved and payment is verified. Our Lahore operations desk is finalizing airline PNR and Haramain hotel confirmation before releasing your QR-signed Travel Voucher.`}
                  </p>
                </div>
              </div>
              <a
                href={toWaMeUrl(
                  agencyWhatsapp,
                  `Assalam-o-Alaikum Al Ramlah Travels, checking on airline & hotel voucher issuance progress for approved booking ${app.referenceNumber}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="status_tracker_issuance_hold"
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-primary/30 bg-card px-4 py-2 text-xs font-bold whitespace-nowrap text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
              >
                <MessageCircle
                  className="size-3.5 text-gold-text"
                  aria-hidden="true"
                />
                <span>Check With Desk</span>
              </a>
            </div>
          ) : (
            <div
              role="status"
              className="flex items-start gap-3 rounded-2xl border border-border bg-background p-5"
            >
              <Clock
                className="mt-0.5 size-5 shrink-0 text-gold-text"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-primary sm:text-base">
                    Travel Voucher Opens Upon Payment Verification
                  </h3>
                  <span className="inline-flex items-center rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-semibold text-gold-text">
                    Awaiting deposit
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Your acceptance is recorded on booking{" "}
                  <strong className="font-mono text-primary tabular-nums">
                    {app.referenceNumber}
                  </strong>
                  . Share your bank transfer receipt with our Lahore accounts
                  team on WhatsApp to activate your QR-signed Travel
                  Confirmation Voucher.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pilgrim Document Portal Launch CTA (`Spec 0029` `AC-8`) */}
      {app.documentPortal?.unlocked === true &&
        app.documentPortal.portalPath && (
          <div
            data-testid="tracker-document-portal-cta"
            className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-border bg-background p-5 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <FolderCheck
                className="mt-0.5 size-6 shrink-0 text-primary"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-primary">
                    Pilgrim Travel Document Checklist
                  </h3>
                  <span
                    role="status"
                    className={cn(
                      "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums",
                      app.documentPortal.reuploadRequestedCount > 0
                        ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                        : app.documentPortal.totalRequiredCount > 0 &&
                            app.documentPortal.approvedCount ===
                              app.documentPortal.totalRequiredCount
                          ? "border-status-success-border bg-status-success-bg text-status-success"
                          : app.documentPortal.uploadedCount > 0
                            ? "border-status-info-border bg-status-info-bg text-status-info"
                            : "border-border bg-card text-primary"
                    )}
                  >
                    {app.documentPortal.reuploadRequestedCount > 0
                      ? `${app.documentPortal.reuploadRequestedCount} reupload needed`
                      : app.documentPortal.totalRequiredCount > 0 &&
                          app.documentPortal.approvedCount ===
                            app.documentPortal.totalRequiredCount
                        ? `${app.documentPortal.approvedCount}/${app.documentPortal.totalRequiredCount} verified`
                        : app.documentPortal.uploadedCount > 0
                          ? `${app.documentPortal.uploadedCount + app.documentPortal.approvedCount}/${app.documentPortal.totalRequiredCount} uploaded`
                          : `${app.documentPortal.approvedCount}/${app.documentPortal.totalRequiredCount} verified`}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Submit passport details, passport bio scans, CNIC or NADRA
                  B-Forms, and visa photos for{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {app.totalPassportCount}
                  </span>{" "}
                  {app.totalPassportCount === 1 ? "pilgrim" : "pilgrims"}.
                </p>
              </div>
            </div>
            <Button
              render={<Link href={app.documentPortal.portalPath} />}
              nativeButton={false}
              className="min-h-10 shrink-0 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <FileUp
                className="text-gold"
                data-icon="inline-start"
                aria-hidden="true"
              />
              <span>Upload Travel Documents</span>
            </Button>
          </div>
        )}

      {/* Pre-Built Group Package & Flight Block Card */}
      {app.groupPackage &&
        (() => {
          const isLandOnlyPkg =
            app.groupPackage.packageMode === "land_only" ||
            !app.includeFlights
          const depStopInfo = app.groupDeparture
            ? formatFlightStopSummary({
                isDirect: app.groupDeparture.isDirect,
                stopsCount: app.groupDeparture.stopsCount,
                viaAirportCode: app.groupDeparture.viaAirportCode,
                segments: app.groupDeparture.segments,
              })
            : null
          const pkgOrderedStay = resolveOrderedHaramainStayDisplay({
            arrivalAirportCode:
              app.groupDeparture?.arrivalAirportCode ?? app.entryAirport,
            citySequence: app.citySequence,
            stays: app.groupHotelSummary?.stays,
            makkahNights: app.groupPackage.makkahNights,
            madinahNights: app.groupPackage.madinahNights,
            packageMode: isLandOnlyPkg ? "land_only" : "with_flight",
          })
          return (
            <div className="mb-6 rounded-2xl border border-border bg-background p-5 sm:p-6">
              <div className="mb-4 border-b border-border pb-4">
                <h3 className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                  {app.groupPackage.title}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="rounded-md border border-border bg-card px-2 py-0.5 font-semibold text-gold-text">
                    {isLandOnlyPkg
                      ? "Land-Only Ground Package (Flights Excluded)"
                      : "Pre-Built Group Departure"}
                  </span>
                  {pkgOrderedStay.startsInMadinah ? (
                    <span className="rounded-md border border-gold-border/60 bg-accent/55 px-2 py-0.5 font-mono font-semibold text-primary tabular-nums">
                      {pkgOrderedStay.sequencePill}
                    </span>
                  ) : null}
                  {app.groupDeparture?.batchCode && (
                    <span className="text-muted-foreground">
                      Batch{" "}
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {app.groupDeparture.batchCode}
                      </span>
                    </span>
                  )}
                  {app.groupDeparture?.batchCode && (
                    <span className="text-muted-foreground" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span className="font-medium text-muted-foreground capitalize">
                    {app.groupPackage.tier.replace(/_/g, " ")} Tier
                  </span>
                </div>
                {app.selectedRoomType && (
                  <p className="mt-2 text-xs font-medium text-muted-foreground tabular-nums">
                    Room Allocation:{" "}
                    <strong className="text-primary capitalize">
                      {app.groupHotelSummary?.selectedRoomTierLabel ??
                        (app.selectedRoomType === "sharing"
                          ? "Sharing Bed"
                          : app.selectedRoomType === "quint"
                            ? "Quint Bed (5-Bed)"
                            : `${app.selectedRoomType} Room`)}
                    </strong>
                    {app.groupHotelSummary?.hotelsSummaryText
                      ? ` · ${app.groupHotelSummary.hotelsSummaryText}`
                      : ""}{" "}
                    ({app.groupPackage.durationDays} Days Total:{" "}
                    {pkgOrderedStay.startsInMadinah
                      ? `${app.groupPackage.madinahNights} Nights Madinah, ${app.groupPackage.makkahNights} Nights Makkah`
                      : `${app.groupPackage.makkahNights} Nights Makkah, ${app.groupPackage.madinahNights} Nights Madinah`}
                    )
                  </p>
                )}
              </div>

              {/* Flight & Airline Block (or Land-Only Note) */}
              {!isLandOnlyPkg ? (
                <div className="mb-4 grid grid-cols-1 gap-3 border-b border-border pb-4 sm:grid-cols-2 md:grid-cols-3">
                  {app.departureCity && (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        Departure Gateway
                      </span>
                      <span className="text-xs font-bold text-primary">
                        {app.departureCity.cityName} (
                        {app.departureCity.airportCode})
                        {pkgOrderedStay.arrivalAirportCode
                          ? ` → ${pkgOrderedStay.arrivalAirportCode}`
                          : ""}
                      </span>
                    </div>
                  )}
                  {app.preferredAirline && (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        Group Airline
                      </span>
                      <span className="text-xs font-bold text-primary">
                        {app.preferredAirline.name}
                      </span>
                    </div>
                  )}
                  {app.groupDeparture?.baggageAllowance && (
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        Baggage Allowance
                      </span>
                      <span className="text-xs font-bold text-primary">
                        {app.groupDeparture.baggageAllowance}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mb-4 rounded-xl border border-gold-border/50 bg-secondary/50 p-3 text-xs text-muted-foreground">
                  <strong className="text-primary">
                    Land-Only Ground Itinerary:
                  </strong>{" "}
                  International airfare is arranged independently. Hotels,
                  ground transfers, and visa coordination align with your
                  confirmed arrival schedule.
                </div>
              )}

              {/* Flight Numbers & Schedule */}
              {!isLandOnlyPkg &&
                app.groupDeparture &&
                (app.groupDeparture.outboundFlightNumber ||
                  app.groupDeparture.returnFlightNumber ||
                  app.groupDeparture.flightScheduleSummary) && (
                  <div className="mb-4 border-b border-border pb-4 text-xs">
                    <div className="mb-1 flex flex-wrap items-center gap-2 font-bold text-primary">
                      <Plane
                        className="size-4 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>Confirmed Group Flight Block</span>
                      {depStopInfo && !depStopInfo.isDirect ? (
                        <span className="rounded-md border border-gold-border/60 bg-secondary px-2 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                          {depStopInfo.badgeLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {app.groupDeparture.outboundFlightNumber && (
                        <div>
                          <span className="text-xs text-muted-foreground">
                            Outbound Flight:{" "}
                          </span>
                          <strong className="font-mono text-primary tabular-nums">
                            {app.groupDeparture.outboundFlightNumber}
                          </strong>
                        </div>
                      )}
                      {app.groupDeparture.returnFlightNumber && (
                        <div>
                          <span className="text-xs text-muted-foreground">
                            Return Flight:{" "}
                          </span>
                          <strong className="font-mono text-primary tabular-nums">
                            {app.groupDeparture.returnFlightNumber}
                          </strong>
                        </div>
                      )}
                    </div>
                    {depStopInfo &&
                    !depStopInfo.isDirect &&
                    depStopInfo.outboundLegs.length > 0 ? (
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-secondary/50 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                        {depStopInfo.outboundLegs.map((leg, idx) => (
                          <span key={`trk-dep-leg-${idx}`}>
                            Leg {idx + 1}:{" "}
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
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {app.groupDeparture.flightScheduleSummary && (
                      <p className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                        {app.groupDeparture.flightScheduleSummary}
                      </p>
                    )}
                  </div>
                )}

              {/* Gifted Inclusions */}
              {app.groupPackage.giftedInclusions.length > 0 && (
                <div>
                  <span className="mb-2 block text-xs font-semibold text-muted-foreground">
                    Complimentary Gifted Inclusions
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {app.groupPackage.giftedInclusions.map((gift, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground"
                      >
                        <Gift
                          className="size-3 text-gold-text"
                          aria-hidden="true"
                        />
                        <span>{gift}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })()}

      {/* Group Flight Ticket Reservation Card (`Spec 0032`) */}
      {app.groupTicket &&
        (() => {
          const tktStopInfo = formatFlightStopSummary({
            isDirect: app.groupTicket.isDirect,
            stopsCount: app.groupTicket.stopsCount,
            viaAirportCode: app.groupTicket.viaAirportCode,
            segments: app.groupTicket.segments,
          })
          return (
            <div className="mb-6 rounded-2xl border border-border bg-background p-5 sm:p-6">
              <div className="mb-4 border-b border-border pb-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold tracking-[-0.02em] text-primary sm:text-xl">
                    {app.groupTicket.airlineName} ({app.groupTicket.sector})
                  </h3>
                  {!tktStopInfo.isDirect ? (
                    <span className="rounded-md border border-gold-border/60 bg-secondary px-2 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                      {tktStopInfo.badgeLabel}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="font-semibold text-gold-text">
                    Confirmed Group Ticket
                  </span>
                  <span className="text-muted-foreground" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-muted-foreground">
                    Code{" "}
                    <span className="font-mono font-semibold text-primary tabular-nums">
                      {app.groupTicket.ticketCode}
                    </span>
                  </span>
                  <span className="text-muted-foreground" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-muted-foreground">
                    {formatTriStateMealLabel(app.groupTicket.mealIncluded)}
                  </span>
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Outbound Flight
                  </span>
                  <span className="font-mono font-bold text-primary tabular-nums">
                    {app.groupTicket.outboundFlightNumber}
                  </span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {formatDisplayDate(app.groupTicket.outboundDate)}
                    {app.groupTicket.outboundTime
                      ? ` at ${app.groupTicket.outboundTime}`
                      : ""}
                  </span>
                </div>
                {app.groupTicket.returnDate && (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      Return Flight
                    </span>
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {app.groupTicket.returnFlightNumber ?? "Confirmed"}
                    </span>
                    <span className="font-mono text-muted-foreground tabular-nums">
                      {formatDisplayDate(app.groupTicket.returnDate)}
                      {app.groupTicket.returnTime
                        ? ` at ${app.groupTicket.returnTime}`
                        : ""}
                    </span>
                  </div>
                )}
                {app.groupTicket.baggageAllowance && (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs font-medium text-muted-foreground">
                      Baggage Allowance
                    </span>
                    <span className="font-bold text-primary">
                      {app.groupTicket.baggageAllowance}
                    </span>
                  </div>
                )}
              </div>

              {!tktStopInfo.isDirect && tktStopInfo.outboundLegs.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">
                  {tktStopInfo.outboundLegs.map((leg, idx) => (
                    <span key={`trk-tkt-leg-${idx}`}>
                      Leg {idx + 1}:{" "}
                      <span className="font-mono font-semibold text-foreground">
                        {leg.from} → {leg.to}
                      </span>
                      {leg.flightNumber ? (
                        <>
                          {" "}
                          (<span className="font-mono">{leg.flightNumber}</span>)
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
          )
        })()}

      {/* Itinerary Specs Details */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Stay Breakdown */}
        <div className="rounded-xl border border-border bg-background p-4">
          <h4 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-primary">
            <Building className="size-3.5 text-gold-text" aria-hidden="true" />
            <span>
              {app.hotelStays.length > 0
                ? `Courtyard Accommodations (${app.hotelStays.length} ${
                    app.hotelStays.length === 1 ? "Stay" : "Stays"
                  })`
                : app.groupHotelSummary &&
                    app.groupHotelSummary.stays.length > 0
                  ? `Haramain Group Accommodations (${app.groupHotelSummary.stays.length} ${
                      app.groupHotelSummary.stays.length === 1
                        ? "Stay"
                        : "Stays"
                    })`
                  : "Courtyard Accommodations (0 Stays)"}
            </span>
          </h4>
          {app.hotelStays.length > 0 ? (
            <div className="divide-y divide-border">
              {app.hotelStays.map((stay) => (
                <div
                  key={stay.stayOrder}
                  className="py-2.5 text-xs first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between font-bold text-primary">
                    <span>
                      Stay {stay.stayOrder}:{" "}
                      {stay.hotel?.name ?? `${stay.city} Property`}
                      {stay.hotel?.starRating
                        ? ` (${stay.hotel.starRating}★)`
                        : ""}
                    </span>
                    <span className="ml-2 shrink-0 text-xs font-semibold text-gold-text tabular-nums">
                      {stay.nights} Nights
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    <span className="font-mono tabular-nums">
                      {formatDisplayDate(stay.checkInDate)}
                    </span>{" "}
                    to{" "}
                    <span className="font-mono tabular-nums">
                      {formatDisplayDate(stay.checkOutDate)}
                    </span>
                    {stay.hotel?.distanceLabel
                      ? ` (${stay.hotel.distanceLabel})`
                      : ""}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2 text-xs font-medium text-primary">
                    <span className="capitalize">
                      {stay.sharedRoomType
                        ? stay.sharedRoomType === "sharing"
                          ? "Sharing Bed"
                          : `${stay.sharedRoomType} Room Sharing`
                        : `${stay.roomCategory} Room`}
                    </span>
                    {stay.mealPlan && (
                      <span className="rounded border border-border bg-card px-1.5 py-0.5 text-xs font-semibold text-foreground capitalize">
                        {stay.mealPlan.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : app.groupHotelSummary &&
            app.groupHotelSummary.stays.length > 0 ? (
            <div className="divide-y divide-border">
              {app.groupHotelSummary.stays.map((stay, idx) => (
                <div
                  key={`${stay.city}-${idx}`}
                  className="py-2.5 text-xs first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between font-bold text-primary">
                    <span>
                      {stay.city === "makkah" ? "Makkah" : "Madinah"}:{" "}
                      {stay.hotelName}
                      {stay.starRating ? ` (${stay.starRating}★)` : ""}
                    </span>
                    {stay.nights > 0 ? (
                      <span className="ml-2 shrink-0 text-xs font-semibold text-gold-text tabular-nums">
                        {stay.nights} {stay.nights === 1 ? "Night" : "Nights"}
                      </span>
                    ) : null}
                  </div>
                  {stay.distanceLabel ? (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {stay.distanceLabel}
                    </p>
                  ) : null}
                  {app.groupHotelSummary?.selectedRoomTierLabel ? (
                    <div className="mt-1.5 flex items-center gap-2 text-xs font-medium text-primary">
                      <span>{app.groupHotelSummary.selectedRoomTierLabel}</span>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {app.source === "group_ticket" || !app.includeHotels
                ? "Flight-only or non-hotel booking (no hotel nights included)."
                : "No hotel accommodations requested on this custom leg."}
            </p>
          )}
        </div>

        {/* Transport & Excursion Breakdown */}
        <div className="rounded-xl border border-border bg-background p-4">
          <h4 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-primary">
            <Car className="size-3.5 text-gold-text" aria-hidden="true" />
            <span>Transit &amp; Demographics</span>
          </h4>

          <div className="flex flex-col gap-2">
            {(() => {
              const passengerManifest = buildPublicPassengerManifestSummary({
                adults: app.adults,
                children: app.children,
                childrenWithoutBed: app.childrenWithoutBed,
                infants: app.infants,
                totalPassportCount: app.totalPassportCount,
                source: app.source,
                includeFlights: app.includeFlights,
                includeHotels: app.includeHotels,
                packageMode: app.groupPackage?.packageMode ?? null,
                hasGroupTicket: Boolean(app.groupTicket),
              })
              return (
                <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 text-xs">
                  <span className="text-muted-foreground">Pilgrim Count:</span>
                  <span className="text-right font-semibold text-foreground tabular-nums">
                    {passengerManifest.partyBreakdownText} (
                    {passengerManifest.capacitySummaryText ||
                      `${passengerManifest.totalPassports} ${
                        passengerManifest.totalPassports === 1
                          ? "Passport"
                          : "Passports"
                      }`}
                    )
                  </span>
                </div>
              )
            })()}

            {app.ksaArrivalDate ? (
              <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 text-xs">
                <span className="text-muted-foreground">
                  Saudi Arabia Dates:
                </span>
                <span className="text-right font-semibold text-foreground tabular-nums">
                  {app.totalKsaDays ? `${app.totalKsaDays} Days ` : ""}(
                  {formatDisplayDate(app.ksaArrivalDate)}
                  {app.ksaDepartureDate
                    ? ` to ${formatDisplayDate(app.ksaDepartureDate)}`
                    : ""}
                  )
                </span>
              </div>
            ) : app.groupPackage?.packageMode === "land_only" ? (
              <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 text-xs">
                <span className="text-muted-foreground">
                  Land-Only Arrival:
                </span>
                <span className="text-right font-semibold text-foreground">
                  Flexible Arrival (Confirmed with Desk)
                </span>
              </div>
            ) : null}

            {(app.entryAirport || app.exitAirport || app.citySequence) && (
              <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 text-xs">
                <span className="text-muted-foreground">
                  Airports &amp; Routing:
                </span>
                <span className="text-right font-semibold text-foreground">
                  {[
                    app.entryAirport ? `In: ${app.entryAirport}` : "",
                    app.citySequence
                      ? formatCitySequence(app.citySequence)
                      : "",
                    app.exitAirport ? `Out: ${app.exitAirport}` : "",
                  ]
                    .filter(Boolean)
                    .join(" / ")}
                </span>
              </div>
            )}

            {app.transportSegments.map((seg) => (
              <div
                key={seg.segmentOrder}
                className="flex items-center justify-between gap-2 border-b border-border py-2 text-xs last:border-b-0"
              >
                <div>
                  <span className="font-semibold text-primary">
                    Leg {seg.segmentOrder}:{" "}
                    {seg.sector?.label ?? "Ground Sector"}
                  </span>
                  <p className="text-xs text-muted-foreground">
                    {seg.vehicle?.name ?? "Fleet Vehicle"} ({seg.serviceType})
                  </p>
                </div>
                {seg.pickupTime && (
                  <span className="shrink-0 font-mono text-xs font-bold text-primary tabular-nums">
                    {seg.pickupTime}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ================= ITEMIZED QUOTATION TABLE ================= */}
      {quote ? (
        <div className="overflow-hidden rounded-2xl border border-border bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h4 className="text-base font-bold text-primary">
                Itemized PKR Price Breakdown
              </h4>
              <p className="mt-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                Official Financial Quotation · v{quote.version}
              </p>
            </div>
            <span
              className={cn(
                "rounded-full border px-3 py-0.5 text-xs font-semibold capitalize",
                quote.paymentStatus === "paid_in_full"
                  ? "border-status-success-border bg-status-success-bg text-status-success"
                  : quote.paymentStatus === "deposit_paid" ||
                      quote.paymentStatus === "partially_paid"
                    ? "border-gold-border bg-accent text-gold-text"
                    : "border-border bg-background text-foreground"
              )}
            >
              {quote.paymentStatus.replace(/_/g, " ")}
            </span>
          </div>

          <ResponsiveDataTable
            caption={`Itemized PKR quotation breakdown for ${app.referenceNumber}`}
            containerClassName="mb-4 max-md:overflow-hidden rounded-xl border border-border"
            className="text-xs md:text-xs"
          >
            <ResponsiveTableHeader className="bg-surface">
              <tr className="border-b border-border text-left text-xs font-semibold text-muted-foreground">
                <ResponsiveTableHead className="px-3 py-2 text-muted-foreground md:px-3 md:py-2">
                  Service Component
                </ResponsiveTableHead>
                <ResponsiveTableHead
                  align="right"
                  className="px-3 py-2 text-muted-foreground md:px-3 md:py-2"
                >
                  Amount (PKR)
                </ResponsiveTableHead>
              </tr>
            </ResponsiveTableHeader>
            <ResponsiveTableBody>
              {quote.visaTotalPkr > 0 && (
                <ResponsiveTableRow className="p-3 md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                  >
                    KSA Umrah Visas &amp; Medical Insurance (
                    {app.totalPassportCount} Passports)
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-primary tabular-nums"
                  >
                    {formatPkr(quote.visaTotalPkr)}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              {quote.flightsTotalPkr > 0 && (
                <ResponsiveTableRow className="p-3 md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                  >
                    {app.source === "group_ticket"
                      ? "Group Flight Airfare Allocation"
                      : "Return Airfare Tickets"}
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-primary tabular-nums"
                  >
                    {formatPkr(quote.flightsTotalPkr)}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              {typeof quote.consolidatedPackageTotalPkr === "number" &&
                quote.consolidatedPackageTotalPkr > 0 && (
                  <ResponsiveTableRow className="p-3 md:p-0">
                    <ResponsiveDataCell
                      isRowHeader
                      className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                    >
                      {app.source === "group_booking" ||
                      quote.presetMode === "group_package"
                        ? app.includeFlights
                          ? "Group Umrah Package (Hotels, Flights & Bundled Services)"
                          : "Group Umrah Land Package (Hotels & Bundled Services)"
                        : quote.presetMode === "hotels_only"
                          ? "Haramain Hotel Accommodations"
                          : quote.presetMode === "hajj_consultation"
                            ? "Indicative Hajj Package Allocation"
                            : "Consolidated Custom Umrah Package"}
                    </ResponsiveDataCell>
                    <ResponsiveDataCell
                      label="Amount (PKR)"
                      mobileLayout="inline"
                      align="right"
                      className="md:px-3 md:py-2.5 md:text-xs"
                      valueClassName="font-mono font-semibold text-primary tabular-nums"
                    >
                      {formatPkr(quote.consolidatedPackageTotalPkr)}
                    </ResponsiveDataCell>
                  </ResponsiveTableRow>
                )}
              {quote.makkahHotelTotalPkr > 0 && (
                <ResponsiveTableRow className="p-3 md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                  >
                    {app.source === "group_booking"
                      ? "Group Package Accommodations & Bundled Services"
                      : "Makkah Courtyard Accommodations"}
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-primary tabular-nums"
                  >
                    {formatPkr(quote.makkahHotelTotalPkr)}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              {quote.madinahHotelTotalPkr > 0 && (
                <ResponsiveTableRow className="p-3 md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                  >
                    Madinah Accommodations
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-primary tabular-nums"
                  >
                    {formatPkr(quote.madinahHotelTotalPkr)}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              {quote.transportTotalPkr > 0 && (
                <ResponsiveTableRow className="p-3 md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                  >
                    Ground Transport &amp; Private Transfers
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-primary tabular-nums"
                  >
                    {formatPkr(quote.transportTotalPkr)}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              {quote.ziyaratTotalPkr > 0 && (
                <ResponsiveTableRow className="p-3 md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-foreground md:px-3 md:py-2.5 md:text-xs"
                  >
                    Guided Sacred Ziyarat Excursions
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-primary tabular-nums"
                  >
                    {formatPkr(quote.ziyaratTotalPkr)}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              {quote.discountPkr > 0 && (
                <ResponsiveTableRow className="p-3 text-status-success md:p-0">
                  <ResponsiveDataCell
                    isRowHeader
                    className="font-medium text-status-success md:px-3 md:py-2.5 md:text-xs"
                  >
                    Promotional / Loyalty Discount
                  </ResponsiveDataCell>
                  <ResponsiveDataCell
                    label="Amount (PKR)"
                    mobileLayout="inline"
                    align="right"
                    className="md:px-3 md:py-2.5 md:text-xs"
                    valueClassName="font-mono font-semibold text-status-success tabular-nums"
                  >
                    {`- ${formatPkr(quote.discountPkr)}`}
                  </ResponsiveDataCell>
                </ResponsiveTableRow>
              )}
              <ResponsiveTableRow className="border-t border-primary/20 bg-background p-3 hover:bg-background md:bg-background md:p-0 md:hover:bg-background">
                <ResponsiveDataCell
                  isRowHeader
                  className="text-sm font-bold text-primary md:px-3 md:py-3"
                >
                  Grand Total (PKR)
                </ResponsiveDataCell>
                <ResponsiveDataCell
                  label="Amount (PKR)"
                  mobileLayout="inline"
                  align="right"
                  className="md:px-3 md:py-3"
                  valueClassName="font-mono text-base font-bold text-primary tabular-nums sm:text-lg"
                >
                  {formatPkr(quote.grandTotalPkr)}
                </ResponsiveDataCell>
              </ResponsiveTableRow>
            </ResponsiveTableBody>
          </ResponsiveDataTable>

          {quote.quoteNotesCustomer && (
            <div className="mb-4 rounded-xl border border-border bg-background p-3.5 text-xs text-muted-foreground">
              <strong className="text-primary">Note from our team:</strong>{" "}
              {quote.quoteNotesCustomer}
            </div>
          )}

          {decisionMessage && (
            <Alert
              role="status"
              aria-live="polite"
              className="mb-4 border-status-success-border bg-status-success-bg text-status-success"
            >
              <CheckCircle2
                className="text-status-success"
                aria-hidden="true"
              />
              <AlertTitle>Decision Recorded</AlertTitle>
              <AlertDescription className="text-status-success">
                {decisionMessage}
              </AlertDescription>
            </Alert>
          )}

          {decisionError && (
            <Alert
              role="alert"
              variant={expiredScheduleCode ? "default" : "destructive"}
              className={
                expiredScheduleCode
                  ? "mb-4 border-status-warning-border bg-status-warning-bg text-foreground"
                  : "mb-4 border-destructive/30 bg-destructive/10 text-destructive"
              }
            >
              <AlertCircle
                className={
                  expiredScheduleCode ? "text-status-warning" : undefined
                }
                aria-hidden="true"
              />
              <AlertTitle
                className={
                  expiredScheduleCode ? "text-status-warning" : undefined
                }
              >
                {expiredScheduleCode
                  ? "Scheduled Departure Date Has Passed"
                  : "Quotation Action Failed"}
              </AlertTitle>
              <AlertDescription
                className={
                  expiredScheduleCode
                    ? "flex flex-col gap-2.5 text-foreground"
                    : "text-destructive/90"
                }
              >
                <span>{decisionError}</span>
                {expiredScheduleCode ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={toWaMeUrl(
                        agencyWhatsapp,
                        `Assalam-o-Alaikum Al Ramlah Travels, my quoted departure for booking ${app.referenceNumber} has passed. Please share the next available upcoming flight dates and updated PKR quote.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-wa-surface="status_tracker_expired_rebook"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
                    >
                      <MessageCircle
                        className="size-3.5 text-gold"
                        aria-hidden="true"
                      />
                      <span>Rebook on Next Departure (WhatsApp)</span>
                    </a>
                    <Link
                      href={
                        expiredScheduleCode === "TICKET_EXPIRED"
                          ? "/group-tickets"
                          : "/umrah-packages"
                      }
                      className="inline-flex min-h-9 items-center rounded-xl border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:border-primary motion-reduce:transition-none"
                    >
                      Browse Upcoming Departures
                    </Link>
                  </div>
                ) : null}
              </AlertDescription>
            </Alert>
          )}

          {/* Online Pilgrim Quote Decision Bar (`T-017` / `OD-04` / `Spec 0034 AC-1`) */}
          {(app.status === "quoted" || app.status === "revision_requested") && (
            <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-border bg-background p-5">
              {app.status === "quoted" && app.quoteAcceptedByCustomer ? (
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 size-5 shrink-0 text-status-success"
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-primary">
                          Quotation Confirmed by Pilgrim
                        </span>
                        <span className="inline-flex items-center rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-semibold text-status-success">
                          Confirmed
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Quotation Confirmed: share deposit transfer receipt with
                        our team on WhatsApp to lock seats and open passport
                        upload.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={toWaMeUrl(
                        agencyWhatsapp,
                        `Assalam-o-Alaikum Al Ramlah Travels, I have confirmed quotation ${app.referenceNumber} (${formatPkr(quote.grandTotalPkr)}) and am sharing my deposit transfer receipt to lock seats and unlock passport upload.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-wa-surface="status_tracker_deposit_receipt"
                      className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
                    >
                      <MessageCircle
                        className="size-3.5 text-gold"
                        aria-hidden="true"
                      />
                      <span>Share Deposit Receipt on WhatsApp</span>
                      <ExternalLink
                        className="size-3 text-gold"
                        aria-hidden="true"
                      />
                    </a>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={decisionMutation.isPending}
                      onClick={() => setShowRevisionForm((prev) => !prev)}
                      className="min-h-9 rounded-xl border-border bg-card px-3.5 py-2 text-xs font-bold text-primary hover:bg-surface focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw data-icon="inline-start" aria-hidden="true" />
                      <span>Request Revision</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-sm font-bold text-primary">
                      Confirm Official Quotation
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Confirm this official quotation online or request
                      itinerary adjustments.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      disabled={decisionMutation.isPending}
                      onClick={() =>
                        decisionMutation.mutate({ decision: "accept" })
                      }
                      className="min-h-9 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <StatusActionIcon
                        loading={decisionMutation.isPending}
                        mode="check"
                      />
                      <span>Accept Official Quotation</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={decisionMutation.isPending}
                      onClick={() => setShowRevisionForm((prev) => !prev)}
                      className="min-h-9 rounded-xl border-border bg-card px-3.5 py-2 text-xs font-bold text-primary hover:bg-surface focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw data-icon="inline-start" aria-hidden="true" />
                      <span>Request Revision</span>
                    </Button>
                  </div>
                </div>
              )}

              <AnimatePresence initial={false}>
                {showRevisionForm && (
                  <motion.form
                    key="revision-form"
                    onSubmit={onRevisionSubmit}
                    noValidate
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{
                      duration: 0.2,
                      ease: HARAMAIN_EASE,
                    }}
                    className="flex flex-col gap-2.5 border-t border-border pt-3"
                  >
                    <Controller
                      name="revisionNotes"
                      control={revisionForm.control}
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <FieldLabel
                            htmlFor="tracker-revision-notes"
                            className="text-xs font-semibold text-primary"
                          >
                            What adjustments would you like on your hotel,
                            dates, or flights? *
                          </FieldLabel>
                          <Textarea
                            {...field}
                            id="tracker-revision-notes"
                            rows={3}
                            placeholder="e.g. Please upgrade Makkah hotel to Kaaba-view suite or shift arrival by 2 days…"
                            aria-invalid={fieldState.invalid}
                            className="rounded-xl bg-card p-3 text-xs text-foreground focus-visible:border-ring focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                          />
                          <FieldError errors={[fieldState.error]} />
                        </Field>
                      )}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowRevisionForm(false)}
                        className="text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={decisionMutation.isPending}
                        className="min-h-8 rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {decisionMutation.isPending && (
                          <Spinner
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                        )}
                        <span>Submit Revision Request</span>
                      </Button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* WhatsApp Direct Action */}
          <div className="flex flex-col items-center justify-between gap-3 pt-2 sm:flex-row">
            <span className="text-xs text-muted-foreground">
              Questions on payment or passport submission? Connect with our
              Lahore team:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={toWaMeUrl(
                  agencyWhatsapp,
                  `Assalam-o-Alaikum Al Ramlah Travels, I am reviewing Reference Code: ${app.referenceNumber} (Total: ${formatPkr(quote.grandTotalPkr)}). Please guide me on payment verification and passport collection.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                data-wa-surface="status_tracker_concierge"
                className="flex min-h-9 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold whitespace-nowrap text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-90 motion-reduce:transition-none"
              >
                <MessageCircle
                  className="size-4 text-gold"
                  aria-hidden="true"
                />
                <span>Concierge on WhatsApp</span>
                <ExternalLink className="size-3 text-gold" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {app.calculatedVisaTotalPkr ? (
            <div className="rounded-2xl border border-border bg-background p-5">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h4 className="text-base font-bold text-primary">
                    KSA Visa &amp; Medical Insurance Rate
                  </h4>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    Direct Consular Rate
                  </p>
                </div>
                <span className="rounded-full border border-status-success-border bg-status-success-bg px-2.5 py-0.5 text-xs font-bold text-status-success">
                  Official Rate
                </span>
              </div>
              <div className="mb-2 flex items-baseline justify-between">
                <span className="text-xs text-muted-foreground">
                  {app.totalPassportCount} Pilgrim Visa(s) &amp; Medical
                  Insurance
                </span>
                <span className="font-mono text-xl font-bold text-primary tabular-nums">
                  {formatPkr(app.calculatedVisaTotalPkr)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Includes electronic Umrah visa processing with official Nusuk /
                Masar platform clearance and comprehensive health insurance.
              </p>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-background p-5 text-center">
            <Clock
              className="mx-auto mb-2 size-6 text-gold-text"
              aria-hidden="true"
            />
            <h4 className="text-sm font-bold text-primary">
              Preparing Your Quote
            </h4>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
              Our Lahore team is confirming live flight seats and hotel
              availability. We will message you on WhatsApp within 24 hours.
            </p>
          </div>
        </div>
      )}
    </>
  ) : null

  if (isStandalone) {
    return (
      <div id="track-status" className="w-full scroll-mt-24">
        <Suspense fallback={null}>
          <StatusTrackerUrlHydrator
            onPrefillRef={handlePrefillRef}
            scrollOnPrefill={false}
          />
        </Suspense>
        <div className="rounded-2xl border border-border bg-card p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="flex flex-col gap-2.5 lg:col-span-5">
              <h2 className="font-heading text-lg font-bold tracking-tight text-primary sm:text-xl">
                Lookup Reference &amp; Phone
              </h2>
              <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                Enter your ART reference code and registered phone number to
                check live status, review your PKR quote, or open your voucher.
              </p>
              <p className="inline-flex items-center gap-2 pt-0.5 text-xs font-medium text-muted-foreground">
                <ShieldCheck
                  className="size-4 shrink-0 text-gold-text"
                  aria-hidden="true"
                />
                <span>
                  Private lookup matched to your registered phone number
                </span>
              </p>
            </div>

            <div className="lg:col-span-7">{trackerLookupForm}</div>
          </div>

          <AnimatePresence initial={false}>
            {app && (
              <motion.div
                key={app.referenceNumber}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: HARAMAIN_EASE }}
                className="mt-7 border-t border-border pt-6"
              >
                {dossierContent}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    )
  }

  return (
    <section
      id="track-status"
      className={cn(
        "w-full scroll-mt-24 border-t border-border/70 py-16 sm:py-20",
        surfaceClassName
      )}
    >
      <Suspense fallback={null}>
        <StatusTrackerUrlHydrator
          onPrefillRef={handlePrefillRef}
          scrollOnPrefill
        />
      </Suspense>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl border border-primary/15 bg-primary">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="flex flex-col justify-center gap-4 p-7 text-primary-foreground sm:p-10 lg:col-span-5 lg:p-12">
              <h2 className="font-heading text-2xl leading-tight font-extrabold tracking-[-0.025em] text-balance text-white sm:text-3xl">
                Track Your Booking &amp; Quote
              </h2>
              <p className="max-w-md text-sm leading-relaxed text-primary-foreground/85 sm:text-[15px]">
                Enter your ART reference code and registered phone number to
                check live status, review your PKR quote, or open your voucher.
              </p>
              <p className="inline-flex items-center gap-2 pt-1 text-xs font-medium text-gold">
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  Private lookup matched to your registered phone number
                </span>
              </p>
            </div>

            <div
              className={cn(
                "flex flex-col justify-center bg-card p-6 text-foreground sm:p-8 lg:col-span-7 lg:p-10",
                app ? "lg:rounded-tl-[2.25rem]" : "lg:rounded-l-[2.25rem]"
              )}
            >
              {trackerLookupForm}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {app && (
              <motion.div
                key={app.referenceNumber}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: HARAMAIN_EASE }}
                className="border-t border-border bg-card px-6 py-7 text-foreground sm:px-8 sm:py-8 lg:px-10"
              >
                {dossierContent}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  )
}
