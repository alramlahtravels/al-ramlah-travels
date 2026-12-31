"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Package,
  Plane,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
} from "lucide-react"

import {
  addCustomerQuoteOptionAction,
  approveCustomerQuoteDiscountAction,
  createCustomerQuoteAction,
  removeCustomerQuoteOptionAction,
  resolveD10CustomRateEstimateAction,
  sendCustomerQuoteAction,
  type RedactedD10Estimate,
} from "@/app/actions/customer-quotes"
import type { SavedLiveGdsQuoteSummary } from "@/app/actions/live-gds"
import {
  LiveGdsDesk,
  LiveVerifyDriftModal,
  type VerifyModalTarget,
} from "@/components/admin/gds"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import type {
  CustomerQuoteStatus,
  UmrahOptionTier,
  UmrahPackageMode,
} from "@/db/schema/shared-enums"
import type {
  RedactedCustomerQuote,
  RedactedQuoteOption,
} from "@/lib/domain/v2-admin-ops"
import { toWaMeUrl } from "@/lib/phone"
import { cn } from "@/lib/utils"

export interface QuoteCustomerOption {
  readonly id: string
  readonly customerCode: string
  readonly fullName: string
  readonly phoneE164: string
  readonly whatsappE164: string | null
}

export interface QuotePackageOptionItem {
  readonly id: string
  readonly optionCode: string
  readonly title: string
  readonly tier: UmrahOptionTier
  readonly totalMakkahNights: number
  readonly totalMadinahNights: number
  readonly sharingPkr: number | null
  readonly quintPkr: number | null
  readonly quadPkr: number | null
  readonly triplePkr: number | null
  readonly doublePkr: number | null
  readonly cwbPkr: number | null
  readonly infantPkr: number | null
  readonly leadPricePkr: number | null
  readonly packageMode: UmrahPackageMode
  readonly departureDate: string | null
  readonly returnDate: string | null
  readonly airlineNameSnapshot: string | null
  readonly outboundFlightNo: string | null
  readonly departureCityLabel: string | null
}

export interface QuoteGroupTicketOption {
  readonly id: string
  readonly ticketCode: string
  readonly sector: string
  readonly originCode: string
  readonly destinationCode: string
  readonly airlineNameSnapshot: string
  readonly outboundFlightNumber: string
  readonly outboundDate: string
  readonly returnDate: string | null
  readonly adultPricePkr: number
  readonly childPricePkr: number
  readonly infantPricePkr: number
  readonly availableSeats: number
}

export interface QuoteHotelOption {
  readonly id: string
  readonly name: string
  readonly city: "makkah" | "madinah"
  readonly starRating: number | null
}

export interface QuoteTransportSectorOption {
  readonly id: string
  readonly code: string
  readonly label: string
  readonly originCity: string
  readonly destinationCity: string
}

export interface QuoteVehicleOption {
  readonly id: string
  readonly name: string
  readonly seatCapacity: number
}

export interface QuoteBuilderClientProps {
  readonly initialQuotes: readonly RedactedCustomerQuote[]
  readonly customers: readonly QuoteCustomerOption[]
  readonly packageOptions: readonly QuotePackageOptionItem[]
  readonly groupTickets: readonly QuoteGroupTicketOption[]
  readonly hotels: readonly QuoteHotelOption[]
  readonly transportSectors: readonly QuoteTransportSectorOption[]
  readonly vehicles: readonly QuoteVehicleOption[]
  readonly initialSavedGdsQuotes: readonly SavedLiveGdsQuoteSummary[]
  readonly isSuperAdmin: boolean
  readonly initialNowMs: number
  readonly initialCustomerId?: string
  readonly initialQuoteId?: string
  readonly initialTab?: "builder" | "discounts"
}

type RoomTierChoice = "sharing" | "quint" | "quad" | "triple" | "double"
type MealPlanChoice = "room_only" | "breakfast" | "half_board" | "full_board"

const QUOTE_STATUS_LABELS: Readonly<Record<CustomerQuoteStatus, string>> = {
  draft: "Draft",
  pending_discount_approval: "Needs Approval",
  sent: "Sent",
  viewed: "Viewed",
  accepted: "Accepted",
  expired: "Expired",
  archived: "Archived",
}

const QUOTE_STATUS_CLASSES: Readonly<Record<CustomerQuoteStatus, string>> = {
  draft: "border-border bg-secondary text-foreground",
  pending_discount_approval:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  sent: "border-status-info-border bg-status-info-bg text-status-info",
  viewed: "border-status-info-border bg-status-info-bg text-status-info",
  accepted:
    "border-status-success-border bg-status-success-bg text-status-success",
  expired: "border-status-danger-border bg-status-danger-bg text-status-danger",
  archived: "border-border bg-muted text-muted-foreground",
}

const SOURCE_KIND_LABELS: Readonly<Record<string, string>> = {
  umrah_package: "Umrah Package",
  group_ticket: "Group Ticket",
  live_gds: "Live GDS",
  hotels_only: "Hotels-Only",
  custom_mix: "Custom Mix",
}

const ROOM_TIER_LABELS: Readonly<Record<RoomTierChoice, string>> = {
  sharing: "Sharing",
  quint: "Quint",
  quad: "Quad",
  triple: "Triple",
  double: "Double",
}

function formatPkr(amount: number | null | undefined): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "-"
  return `PKR ${Math.round(amount).toLocaleString("en-US")}`
}

function addDaysIso(baseMs: number, offsetDays: number): string {
  const date = new Date(baseMs + offsetDays * 86_400_000)
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function toDateTimeLocalDefault(baseMs: number, offsetHours: number): string {
  const date = new Date(baseMs + offsetHours * 3_600_000)
  return date.toISOString().slice(0, 16)
}

function quoteNeedsDiscountApproval(quote: RedactedCustomerQuote): boolean {
  return (
    quote.options.some((opt) => opt.belowMinMargin) &&
    quote.approvedDiscountAtIso === null
  )
}

function pickPackageTierPrice(
  pkg: QuotePackageOptionItem,
  tier: RoomTierChoice
): number | null {
  switch (tier) {
    case "sharing":
      return pkg.sharingPkr
    case "quint":
      return pkg.quintPkr
    case "quad":
      return pkg.quadPkr
    case "triple":
      return pkg.triplePkr
    case "double":
      return pkg.doublePkr
  }
}

function computePackageDefaultRetail(
  pkg: QuotePackageOptionItem | undefined,
  tier: RoomTierChoice,
  quote: RedactedCustomerQuote
): number {
  if (!pkg) return 0
  const bedPax = quote.adults + Math.max(0, quote.children - quote.childrenWithoutBed)
  const unit = pickPackageTierPrice(pkg, tier) ?? pkg.leadPricePkr ?? 0
  const cwbUnit = pkg.cwbPkr ?? 0
  const infantUnit = pkg.infantPkr ?? 0
  return (
    unit * bedPax +
    quote.childrenWithoutBed * cwbUnit +
    quote.infants * infantUnit
  )
}

function computeTicketDefaultRetail(
  ticket: QuoteGroupTicketOption | undefined,
  quote: RedactedCustomerQuote
): number {
  if (!ticket) return 0
  const childUnit =
    ticket.childPricePkr > 0 ? ticket.childPricePkr : ticket.adultPricePkr
  return (
    quote.adults * ticket.adultPricePkr +
    quote.children * childUnit +
    quote.infants * ticket.infantPricePkr
  )
}

function buildVerifyTarget(option: RedactedQuoteOption): VerifyModalTarget | null {
  if (option.sourceKind === "umrah_package" && option.sourcePackageOptionId) {
    const tier = option.primaryRoomTier
    const safeTier =
      tier === "sharing" ||
      tier === "quint" ||
      tier === "quad" ||
      tier === "triple" ||
      tier === "double"
        ? tier
        : undefined
    return {
      label: option.label,
      targetKind: "umrah_package_option",
      recordId: option.sourcePackageOptionId,
      ...(safeTier ? { roomTier: safeTier } : {}),
      snapshotRetailPkr: option.totalRetailPkr,
    }
  }
  if (option.sourceKind === "group_ticket" && option.sourceGroupTicketId) {
    return {
      label: option.label,
      targetKind: "group_ticket",
      recordId: option.sourceGroupTicketId,
      snapshotRetailPkr: option.totalRetailPkr,
    }
  }
  return null
}

function NewQuoteFormBody({
  customers,
  initialCustomerId,
  initialNowMs,
  onCreated,
}: {
  readonly customers: readonly QuoteCustomerOption[]
  readonly initialCustomerId?: string
  readonly initialNowMs: number
  readonly onCreated: (quote: RedactedCustomerQuote) => void
}) {
  const defaultCustomerId =
    initialCustomerId && customers.some((c) => c.id === initialCustomerId)
      ? initialCustomerId
      : (customers[0]?.id ?? "")

  const [customerId, setCustomerId] = React.useState(defaultCustomerId)
  const [title, setTitle] = React.useState("")
  const [adults, setAdults] = React.useState("2")
  const [children, setChildren] = React.useState("0")
  const [childrenWithoutBed, setChildrenWithoutBed] = React.useState("0")
  const [infants, setInfants] = React.useState("0")
  const [validUntil, setValidUntil] = React.useState(() =>
    toDateTimeLocalDefault(initialNowMs, 48)
  )
  const [customerNotes, setCustomerNotes] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = React.useState<
    Readonly<Record<string, string[]>> | undefined
  >(undefined)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors(undefined)
    if (!customerId) {
      setError("Select a customer before creating a quote.")
      return
    }
    const parsedAdults = Number.parseInt(adults, 10)
    const parsedChildren = Number.parseInt(children, 10)
    const parsedCwb = Number.parseInt(childrenWithoutBed, 10)
    const parsedInfants = Number.parseInt(infants, 10)
    const isoValidUntil = validUntil
      ? new Date(validUntil).toISOString()
      : null

    setIsSubmitting(true)
    try {
      const res = await createCustomerQuoteAction({
        customerId,
        title: title.trim(),
        adults: Number.isFinite(parsedAdults) ? parsedAdults : 1,
        children: Number.isFinite(parsedChildren) ? parsedChildren : 0,
        childrenWithoutBed: Number.isFinite(parsedCwb) ? parsedCwb : 0,
        infants: Number.isFinite(parsedInfants) ? parsedInfants : 0,
        validUntil: isoValidUntil,
        customerNotes: customerNotes.trim() ? customerNotes.trim() : null,
      })
      if (!res.ok) {
        setError(res.error)
        setFieldErrors(res.fieldErrors)
        return
      }
      onCreated(res.data)
    } catch {
      setError("Unable to create quote right now. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertTitle>Unable to create quote</AlertTitle>
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="nq-customer">Customer</FieldLabel>
          <Select
            value={customerId}
            onValueChange={(value) => setCustomerId(value ?? "")}
          >
            <SelectTrigger id="nq-customer" className="w-full">
              <SelectValue placeholder="Select customer…" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.fullName} ({c.phoneE164})
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field data-invalid={Boolean(fieldErrors?.title)}>
          <FieldLabel htmlFor="nq-title">Quote Title</FieldLabel>
          <Input
            id="nq-title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. February Family Umrah Options (14 Nights)"
            aria-invalid={Boolean(fieldErrors?.title)}
          />
          <FieldError
            errors={(fieldErrors?.title ?? []).map((message) => ({ message }))}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field>
            <FieldLabel htmlFor="nq-adults">Adults</FieldLabel>
            <Input
              id="nq-adults"
              type="number"
              min={1}
              max={60}
              value={adults}
              onChange={(e) => setAdults(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="nq-children">Children</FieldLabel>
            <Input
              id="nq-children"
              type="number"
              min={0}
              max={40}
              value={children}
              onChange={(e) => setChildren(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="nq-cwb">No Bed</FieldLabel>
            <Input
              id="nq-cwb"
              type="number"
              min={0}
              max={40}
              value={childrenWithoutBed}
              onChange={(e) => setChildrenWithoutBed(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="nq-infants">Infants</FieldLabel>
            <Input
              id="nq-infants"
              type="number"
              min={0}
              max={20}
              value={infants}
              onChange={(e) => setInfants(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="nq-valid-until">Valid Until</FieldLabel>
          <Input
            id="nq-valid-until"
            type="datetime-local"
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
            className="font-mono tabular-nums"
          />
          <FieldDescription>
            Defaults to 48 hours from creation.
          </FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor="nq-notes">Customer-Facing Notes</FieldLabel>
          <Textarea
            id="nq-notes"
            rows={2}
            value={customerNotes}
            onChange={(e) => setCustomerNotes(e.target.value)}
            placeholder="Optional notes shown on the customer quote sheet…"
          />
        </Field>
      </FieldGroup>

      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" disabled={isSubmitting} />
          }
        >
          Cancel
        </DialogClose>
        <Button type="submit" disabled={isSubmitting || customers.length === 0}>
          {isSubmitting && <Spinner data-icon="inline-start" />}
          Create Quote
        </Button>
      </DialogFooter>
    </form>
  )
}

export function QuoteBuilderClient({
  initialQuotes,
  customers,
  packageOptions,
  groupTickets,
  hotels,
  transportSectors,
  vehicles,
  initialSavedGdsQuotes,
  isSuperAdmin,
  initialNowMs,
  initialCustomerId,
  initialQuoteId,
  initialTab = "builder",
}: QuoteBuilderClientProps) {
  const router = useRouter()
  const { showWholesale } = useClientSafeMode()
  const effectiveWholesale = isSuperAdmin && showWholesale

  const [quotes, setQuotes] =
    React.useState<readonly RedactedCustomerQuote[]>(initialQuotes)
  const [activeTab, setActiveTab] = React.useState<"builder" | "discounts">(
    initialTab
  )
  const [selectedQuoteId, setSelectedQuoteId] = React.useState<string>(() => {
    if (initialQuoteId && initialQuotes.some((q) => q.id === initialQuoteId)) {
      return initialQuoteId
    }
    if (initialCustomerId) {
      const match = initialQuotes.find((q) => q.customerId === initialCustomerId)
      if (match) return match.id
    }
    return initialQuotes[0]?.id ?? ""
  })

  const [statusBanner, setStatusBanner] = React.useState<{
    readonly tone: "success" | "danger" | "warning"
    readonly text: string
  } | null>(null)
  const [sentShareMeta, setSentShareMeta] = React.useState<{
    readonly quoteId: string
    readonly sharePath: string
    readonly waMeHref: string
  } | null>(null)
  const [copiedTokenId, setCopiedTokenId] = React.useState<string | null>(null)

  // New Quote Dialog
  const [newQuoteOpen, setNewQuoteOpen] = React.useState(false)
  const [newQuoteSession, setNewQuoteSession] = React.useState(0)

  // Verify Live Modal (Slice 5 reuse)
  const [verifyTarget, setVerifyTarget] =
    React.useState<VerifyModalTarget | null>(null)
  const [verifyOpen, setVerifyOpen] = React.useState(false)

  // Action busy flags
  const [isSending, setIsSending] = React.useState(false)
  const [approvingQuoteId, setApprovingQuoteId] = React.useState<string | null>(
    null
  )
  const [removingOptionId, setRemovingOptionId] = React.useState<string | null>(
    null
  )
  const [isAddingOption, setIsAddingOption] = React.useState(false)

  // Option Source Tab 1: Umrah Package
  const [pkgId, setPkgId] = React.useState(packageOptions[0]?.id ?? "")
  const [pkgTier, setPkgTier] = React.useState<RoomTierChoice>("quad")
  const [pkgLabel, setPkgLabel] = React.useState("")
  const [pkgRetailOverride, setPkgRetailOverride] = React.useState("")
  const [pkgRecommended, setPkgRecommended] = React.useState(false)

  // Option Source Tab 2: Group Ticket
  const [ticketId, setTicketId] = React.useState(groupTickets[0]?.id ?? "")
  const [ticketLabel, setTicketLabel] = React.useState("")
  const [ticketRetailOverride, setTicketRetailOverride] = React.useState("")

  // Option Source Tab 3: Hotels-Only / Custom (`D-10`)
  const makkahHotels = React.useMemo(
    () => hotels.filter((h) => h.city === "makkah"),
    [hotels]
  )
  const madinahHotels = React.useMemo(
    () => hotels.filter((h) => h.city === "madinah"),
    [hotels]
  )
  const defaultMakkahIn = React.useMemo(
    () => addDaysIso(initialNowMs, 14),
    [initialNowMs]
  )
  const defaultMakkahOut = React.useMemo(
    () => addDaysIso(initialNowMs, 21),
    [initialNowMs]
  )
  const defaultMadinahOut = React.useMemo(
    () => addDaysIso(initialNowMs, 28),
    [initialNowMs]
  )

  const [d10SourceKind, setD10SourceKind] = React.useState<
    "hotels_only" | "custom_mix"
  >("custom_mix")
  const [includeMakkah, setIncludeMakkah] = React.useState(true)
  const [makkahHotelId, setMakkahHotelId] = React.useState(
    makkahHotels[0]?.id ?? "any"
  )
  const [makkahCheckIn, setMakkahCheckIn] = React.useState(defaultMakkahIn)
  const [makkahCheckOut, setMakkahCheckOut] = React.useState(defaultMakkahOut)
  const [makkahMealPlan, setMakkahMealPlan] =
    React.useState<MealPlanChoice>("room_only")

  const [includeMadinah, setIncludeMadinah] = React.useState(true)
  const [madinahHotelId, setMadinahHotelId] = React.useState(
    madinahHotels[0]?.id ?? "any"
  )
  const [madinahCheckIn, setMadinahCheckIn] = React.useState(defaultMakkahOut)
  const [madinahCheckOut, setMadinahCheckOut] =
    React.useState(defaultMadinahOut)
  const [madinahMealPlan, setMadinahMealPlan] =
    React.useState<MealPlanChoice>("room_only")

  const [ksaArrivalTime, setKsaArrivalTime] = React.useState("")
  const [includeVisa, setIncludeVisa] = React.useState(true)
  const [includeTransport, setIncludeTransport] = React.useState(false)
  const [transportSectorId, setTransportSectorId] = React.useState(
    transportSectors[0]?.id ?? ""
  )
  const [transportVehicleId, setTransportVehicleId] = React.useState(
    vehicles[0]?.id ?? ""
  )
  const [transportBookingMode, setTransportBookingMode] = React.useState<
    "private_vehicle" | "shared_per_pax"
  >("private_vehicle")
  const [preferPrivateRooms, setPreferPrivateRooms] = React.useState(false)
  const [d10Label, setD10Label] = React.useState("Custom Haramain Stay")
  const [d10Estimate, setD10Estimate] =
    React.useState<RedactedD10Estimate | null>(null)
  const [d10RetailInput, setD10RetailInput] = React.useState("")
  const [d10AllowUnpriced, setD10AllowUnpriced] = React.useState(false)
  const [isResolvingD10, setIsResolvingD10] = React.useState(false)

  // Option Source Tab 4: Live GDS
  const [savedGdsQuotes, setSavedGdsQuotes] = React.useState<
    readonly SavedLiveGdsQuoteSummary[]
  >(initialSavedGdsQuotes)
  const [selectedGdsQuoteId, setSelectedGdsQuoteId] = React.useState(
    initialSavedGdsQuotes[0]?.id ?? ""
  )

  const selectedQuote =
    quotes.find((q) => q.id === selectedQuoteId) ?? null
  const pendingDiscountQuotes = React.useMemo(
    () => quotes.filter(quoteNeedsDiscountApproval),
    [quotes]
  )
  const visibleTab = effectiveWholesale ? activeTab : "builder"

  const selectedPkg = packageOptions.find((p) => p.id === pkgId)
  const selectedTicket = groupTickets.find((t) => t.id === ticketId)

  const pkgSuggestedRetail = selectedQuote
    ? computePackageDefaultRetail(selectedPkg, pkgTier, selectedQuote)
    : 0
  const ticketSuggestedRetail = selectedQuote
    ? computeTicketDefaultRetail(selectedTicket, selectedQuote)
    : 0

  const appendOptionToQuote = React.useCallback(
    (option: RedactedQuoteOption) => {
      setQuotes((prev) =>
        prev.map((q) => {
          if (q.id !== option.quoteId) return q
          const nextOptions = [...q.options, option].sort(
            (a, b) => a.optionOrder - b.optionOrder
          )
          const nextStatus: CustomerQuoteStatus =
            option.belowMinMargin && q.status === "draft"
              ? "pending_discount_approval"
              : q.status
          return {
            ...q,
            status: nextStatus,
            approvedDiscountAtIso: option.belowMinMargin
              ? null
              : q.approvedDiscountAtIso,
            options: nextOptions,
          }
        })
      )
    },
    []
  )

  const handleOpenNewQuote = () => {
    setNewQuoteSession((prev) => prev + 1)
    setNewQuoteOpen(true)
  }

  const handleQuoteCreated = (created: RedactedCustomerQuote) => {
    setQuotes((prev) => [created, ...prev])
    setSelectedQuoteId(created.id)
    setNewQuoteOpen(false)
    setStatusBanner({
      tone: "success",
      text: `Created draft quote ${created.quoteCode}. Add options below to compare side by side.`,
    })
    router.refresh()
  }

  const handleAddPackageOption = async () => {
    if (!selectedQuote || !selectedPkg) return
    setStatusBanner(null)
    const manualRetail = pkgRetailOverride.trim()
      ? Number.parseInt(pkgRetailOverride.replace(/,/g, ""), 10)
      : pkgSuggestedRetail
    if (!Number.isFinite(manualRetail) || manualRetail < 0) {
      setStatusBanner({
        tone: "danger",
        text: "Enter a valid non-negative PKR retail total.",
      })
      return
    }
    setIsAddingOption(true)
    try {
      const res = await addCustomerQuoteOptionAction({
        quoteId: selectedQuote.id,
        label: pkgLabel.trim() || `${selectedPkg.title} (${ROOM_TIER_LABELS[pkgTier]})`,
        sourceKind: "umrah_package",
        sourceRecordId: selectedPkg.id,
        primaryRoomTier: pkgTier,
        totalRetailPkr: manualRetail,
        isRecommended: pkgRecommended,
      })
      if (!res.ok) {
        setStatusBanner({ tone: "danger", text: res.error })
        return
      }
      appendOptionToQuote(res.data)
      setPkgLabel("")
      setPkgRetailOverride("")
      setPkgRecommended(false)
      setStatusBanner({
        tone: res.data.belowMinMargin ? "warning" : "success",
        text: res.data.belowMinMargin
          ? "Option added below agency margin floor. Super Admin discount approval is required before sending."
          : `Added ${res.data.label} to ${selectedQuote.quoteCode}.`,
      })
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to add package option right now.",
      })
    } finally {
      setIsAddingOption(false)
    }
  }

  const handleAddTicketOption = async () => {
    if (!selectedQuote || !selectedTicket) return
    setStatusBanner(null)
    const manualRetail = ticketRetailOverride.trim()
      ? Number.parseInt(ticketRetailOverride.replace(/,/g, ""), 10)
      : ticketSuggestedRetail
    if (!Number.isFinite(manualRetail) || manualRetail < 0) {
      setStatusBanner({
        tone: "danger",
        text: "Enter a valid non-negative PKR retail total.",
      })
      return
    }
    setIsAddingOption(true)
    try {
      const res = await addCustomerQuoteOptionAction({
        quoteId: selectedQuote.id,
        label:
          ticketLabel.trim() ||
          `${selectedTicket.originCode}-${selectedTicket.destinationCode} (${selectedTicket.airlineNameSnapshot})`,
        sourceKind: "group_ticket",
        sourceRecordId: selectedTicket.id,
        totalRetailPkr: manualRetail,
      })
      if (!res.ok) {
        setStatusBanner({ tone: "danger", text: res.error })
        return
      }
      appendOptionToQuote(res.data)
      setTicketLabel("")
      setTicketRetailOverride("")
      setStatusBanner({
        tone: res.data.belowMinMargin ? "warning" : "success",
        text: res.data.belowMinMargin
          ? "Group ticket option added below margin floor. Super Admin approval required."
          : `Added ${res.data.label} to ${selectedQuote.quoteCode}.`,
      })
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to add group ticket option right now.",
      })
    } finally {
      setIsAddingOption(false)
    }
  }

  const buildD10Payload = (quote: RedactedCustomerQuote) => {
    const cityStays: Array<{
      city: "makkah" | "madinah"
      hotelId: string | null
      checkIn: string
      checkOut: string
      mealPlan: MealPlanChoice
      includePools: boolean
    }> = []

    if (includeMakkah) {
      cityStays.push({
        city: "makkah",
        hotelId: makkahHotelId !== "any" ? makkahHotelId : null,
        checkIn: makkahCheckIn,
        checkOut: makkahCheckOut,
        mealPlan: makkahMealPlan,
        includePools: true,
      })
    }
    if (includeMadinah) {
      cityStays.push({
        city: "madinah",
        hotelId: madinahHotelId !== "any" ? madinahHotelId : null,
        checkIn: madinahCheckIn,
        checkOut: madinahCheckOut,
        mealPlan: madinahMealPlan,
        includePools: true,
      })
    }

    const activeSector = transportSectors.find((s) => s.id === transportSectorId)
    const transportLegs =
      includeTransport && transportVehicleId && cityStays.length > 0
        ? [
            {
              serviceKind: "point_to_point" as const,
              vehicleId: transportVehicleId,
              bookingMode: transportBookingMode,
              targetDate: cityStays[0]!.checkIn,
              sectorId: transportSectorId || null,
              routeCode: activeSector?.code ?? null,
              originCity: activeSector?.originCity ?? null,
              destinationCity: activeSector?.destinationCity ?? null,
              paxCount: quote.adults + quote.children,
            },
          ]
        : []

    return {
      cityStays,
      adults: quote.adults,
      children: quote.children,
      childrenWithoutBed: quote.childrenWithoutBed,
      infants: quote.infants,
      includeVisa: d10SourceKind === "hotels_only" ? false : includeVisa,
      includeTransport:
        d10SourceKind === "hotels_only" ? false : includeTransport,
      transportLegs,
      ksaArrivalTime: ksaArrivalTime.trim() ? ksaArrivalTime.trim() : null,
      preferPrivateRooms,
    }
  }

  const handleResolveD10 = async () => {
    if (!selectedQuote) return
    setStatusBanner(null)
    const payload = buildD10Payload(selectedQuote)
    if (payload.cityStays.length === 0) {
      setStatusBanner({
        tone: "danger",
        text: "Enable at least one Makkah or Madinah stay to resolve D-10 rates.",
      })
      return
    }
    setIsResolvingD10(true)
    try {
      const res = await resolveD10CustomRateEstimateAction(payload)
      if (!res.ok) {
        setStatusBanner({ tone: "danger", text: res.error })
        return
      }
      setD10Estimate(res.data)
      setD10RetailInput(String(res.data.suggestedRetailPkr))
      setD10AllowUnpriced(false)
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to resolve D-10 rate cards right now.",
      })
    } finally {
      setIsResolvingD10(false)
    }
  }

  const handleAddD10Option = async () => {
    if (!selectedQuote) return
    setStatusBanner(null)
    const payload = buildD10Payload(selectedQuote)
    if (payload.cityStays.length === 0) {
      setStatusBanner({
        tone: "danger",
        text: "Enable at least one city stay before adding this custom option.",
      })
      return
    }
    const retailVal = Number.parseInt(d10RetailInput.replace(/,/g, ""), 10)
    if (!Number.isFinite(retailVal) || retailVal < 0) {
      setStatusBanner({
        tone: "danger",
        text: "Resolve rates or enter a valid non-negative PKR retail total.",
      })
      return
    }

    setIsAddingOption(true)
    try {
      const res = await addCustomerQuoteOptionAction({
        quoteId: selectedQuote.id,
        label:
          d10Label.trim() ||
          (d10SourceKind === "hotels_only"
            ? "Hotels-Only Stay"
            : "Custom Haramain Mix"),
        sourceKind: d10SourceKind,
        customD10Input: payload,
        totalRetailPkr: retailVal,
        allowManualUnpricedQuote: d10AllowUnpriced,
      })
      if (!res.ok) {
        setStatusBanner({
          tone: "danger",
          text: res.missingComponents?.length
            ? `${res.error} (${res.missingComponents.join(" ")})`
            : res.error,
        })
        return
      }
      appendOptionToQuote(res.data)
      setD10Estimate(null)
      setStatusBanner({
        tone: res.data.belowMinMargin ? "warning" : "success",
        text: res.data.belowMinMargin
          ? "Custom option added below agency floor. Super Admin approval required."
          : `Added ${res.data.label} to ${selectedQuote.quoteCode}.`,
      })
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to add custom option right now.",
      })
    } finally {
      setIsAddingOption(false)
    }
  }

  const activeQuoteId = selectedQuote?.id ?? null
  const activeQuoteCode = selectedQuote?.quoteCode ?? ""

  const handleAttachLiveGdsQuote = async (saved: SavedLiveGdsQuoteSummary) => {
    setSavedGdsQuotes((prev) => {
      if (prev.some((q) => q.id === saved.id)) return prev
      return [saved, ...prev].slice(0, 20)
    })
    setSelectedGdsQuoteId(saved.id)

    if (!activeQuoteId) return
    setStatusBanner(null)
    setIsAddingOption(true)
    try {
      const res = await addCustomerQuoteOptionAction({
        quoteId: activeQuoteId,
        label: `${saved.originCode}-${saved.destinationCode} ${saved.airlineNameSnapshot ?? saved.airlineIata ?? "GDS"} (${saved.cabinClass})`,
        sourceKind: "live_gds",
        sourceRecordId: saved.id,
        totalRetailPkr: saved.suggestedRetailPkr,
      })
      if (!res.ok) {
        setStatusBanner({ tone: "danger", text: res.error })
        return
      }
      appendOptionToQuote(res.data)
      setStatusBanner({
        tone: res.data.belowMinMargin ? "warning" : "success",
        text: `Attached Live GDS option ${res.data.label} to ${activeQuoteCode}.`,
      })
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to attach Live GDS quote right now.",
      })
    } finally {
      setIsAddingOption(false)
    }
  }

  const handleRemoveOption = async (optionId: string) => {
    setRemovingOptionId(optionId)
    setStatusBanner(null)
    try {
      const res = await removeCustomerQuoteOptionAction({ optionId })
      if (!res.ok) {
        setStatusBanner({ tone: "danger", text: res.error })
        return
      }
      setQuotes((prev) =>
        prev.map((q) => ({
          ...q,
          options: q.options.filter((opt) => opt.id !== optionId),
        }))
      )
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to remove quote option right now.",
      })
    } finally {
      setRemovingOptionId(null)
    }
  }

  const handleSendQuote = async (quoteId: string) => {
    setIsSending(true)
    setStatusBanner(null)
    try {
      const res = await sendCustomerQuoteAction({ quoteId })
      if (!res.ok) {
        setStatusBanner({
          tone: res.status === 403 ? "warning" : "danger",
          text: res.error,
        })
        return
      }
      setQuotes((prev) =>
        prev.map((q) => (q.id === quoteId ? { ...q, status: res.data.status } : q))
      )
      setSentShareMeta({
        quoteId,
        sharePath: res.data.sharePath,
        waMeHref: res.data.waMeHref,
      })
      setStatusBanner({
        tone: "success",
        text: "Quote marked as sent. Share link and WhatsApp summary are ready.",
      })
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to send quote right now. Please try again.",
      })
    } finally {
      setIsSending(false)
    }
  }

  const handleApproveDiscount = async (quoteId: string) => {
    setApprovingQuoteId(quoteId)
    setStatusBanner(null)
    try {
      const res = await approveCustomerQuoteDiscountAction({
        quoteId,
        approvalNote: "Approved from Quote Builder desk.",
      })
      if (!res.ok) {
        setStatusBanner({ tone: "danger", text: res.error })
        return
      }
      setQuotes((prev) =>
        prev.map((q) =>
          q.id === quoteId
            ? {
                ...q,
                approvedDiscountAtIso: res.data.approvedDiscountAtIso,
                status:
                  q.status === "pending_discount_approval" ? "draft" : q.status,
              }
            : q
        )
      )
      setStatusBanner({
        tone: "success",
        text: "Discount approved. Staff may now dispatch this quote to the customer.",
      })
      router.refresh()
    } catch {
      setStatusBanner({
        tone: "danger",
        text: "Unable to approve discount right now.",
      })
    } finally {
      setApprovingQuoteId(null)
    }
  }

  const handleCopyShareLink = async (quote: RedactedCustomerQuote) => {
    const sharePath = `/quote/${quote.publicShareToken}`
    const absoluteUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${sharePath}`
        : `https://alramlahtravels.com${sharePath}`
    try {
      await navigator.clipboard.writeText(absoluteUrl)
      setCopiedTokenId(quote.id)
      window.setTimeout(() => setCopiedTokenId(null), 2000)
    } catch {
      setStatusBanner({
        tone: "warning",
        text: `Copy manually: ${absoluteUrl}`,
      })
    }
  }

  const buildFallbackWaHref = (quote: RedactedCustomerQuote): string => {
    if (sentShareMeta && sentShareMeta.quoteId === quote.id) {
      return sentShareMeta.waMeHref
    }
    const sharePath = `/quote/${quote.publicShareToken}`
    const optionLines = quote.options
      .slice(0, 3)
      .map(
        (opt, idx) =>
          `Option ${String.fromCharCode(65 + idx)}: ${opt.label} — PKR ${opt.totalRetailPkr.toLocaleString("en-US")}`
      )
    const msg = [
      `Assalam-o-Alaikum ${quote.customerName ?? "valued pilgrim"},`,
      `Your customized Al Ramlah Travels quote (${quote.quoteCode}) is ready:`,
      ...optionLines,
      `View quote details: https://alramlahtravels.com${sharePath}`,
    ].join("\n")
    return toWaMeUrl(quote.customerWhatsapp, msg)
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Multi-Option Quote Builder
          </h1>
          <p className="text-sm text-muted-foreground">
            Compare Umrah packages, group tickets, D-10 custom stays, and live
            GDS fares side by side for families.
          </p>
        </div>

        <Button
          type="button"
          onClick={handleOpenNewQuote}
          className="whitespace-nowrap"
        >
          <Plus data-icon="inline-start" aria-hidden="true" />
          New Quote
        </Button>
      </div>

      {statusBanner && (
        <Alert
          variant={statusBanner.tone === "danger" ? "destructive" : "default"}
          className={cn(
            statusBanner.tone === "success" &&
              "border-status-success-border bg-status-success-bg text-status-success",
            statusBanner.tone === "warning" &&
              "border-status-warning-border bg-status-warning-bg text-status-warning",
            statusBanner.tone === "danger" &&
              "border-status-danger-border bg-status-danger-bg text-status-danger"
          )}
        >
          {statusBanner.tone === "success" ? (
            <CheckCircle2 aria-hidden="true" />
          ) : (
            <AlertTriangle aria-hidden="true" />
          )}
          <AlertDescription
            className={cn(
              "flex items-center justify-between gap-3",
              statusBanner.tone === "success" && "text-status-success",
              statusBanner.tone === "warning" && "text-status-warning",
              statusBanner.tone === "danger" && "text-status-danger"
            )}
          >
            <span>{statusBanner.text}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setStatusBanner(null)}
              className="whitespace-nowrap"
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Tabs
        value={visibleTab}
        onValueChange={(value) => {
          if (value === "builder" || value === "discounts") {
            setActiveTab(value)
          }
        }}
      >
        <TabsList>
          <TabsTrigger value="builder">Quote Workbench</TabsTrigger>
          {effectiveWholesale && (
            <TabsTrigger value="discounts">
              Discount Approvals
              {pendingDiscountQuotes.length > 0 && (
                <Badge
                  variant="outline"
                  className="ml-1 border-status-warning-border bg-status-warning-bg font-mono tabular-nums text-status-warning"
                >
                  {pendingDiscountQuotes.length}
                </Badge>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="builder" className="pt-2">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left Quote Queue Rail */}
            <Card className="border border-border bg-card shadow-none lg:col-span-4 xl:col-span-3">
              <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border pb-3">
                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                  Quotes ({quotes.length})
                </CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenNewQuote}
                  className="whitespace-nowrap"
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  New
                </Button>
              </CardHeader>
              <CardContent className="max-h-[42rem] overflow-y-auto p-2">
                {quotes.length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs text-muted-foreground">
                    No quotes created yet. Click New Quote to begin.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {quotes.map((quote) => {
                      const isSelected = quote.id === selectedQuoteId
                      const needsApproval = quoteNeedsDiscountApproval(quote)
                      return (
                        <button
                          key={quote.id}
                          type="button"
                          onClick={() => {
                            setSelectedQuoteId(quote.id)
                            setStatusBanner(null)
                          }}
                          className={cn(
                            "flex w-full cursor-pointer flex-col gap-1.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                            isSelected
                              ? "border-primary bg-secondary"
                              : "border-border bg-card hover:bg-secondary/50"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                              {quote.quoteCode}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                "whitespace-nowrap text-xs",
                                QUOTE_STATUS_CLASSES[quote.status]
                              )}
                            >
                              {QUOTE_STATUS_LABELS[quote.status]}
                            </Badge>
                          </div>
                          <span className="truncate text-sm font-medium text-foreground">
                            {quote.title}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {quote.customerName ?? "Customer"}
                          </span>
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                            <span className="whitespace-nowrap tabular-nums">
                              {quote.adults}A / {quote.children}C /{" "}
                              {quote.infants}I
                            </span>
                            <span className="whitespace-nowrap tabular-nums">
                              {quote.options.length} opt
                            </span>
                          </div>
                          {needsApproval && (
                            <Badge
                              variant="outline"
                              className="w-fit border-status-warning-border bg-status-warning-bg text-xs text-status-warning"
                            >
                              Needs Approval
                            </Badge>
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Right Active Quote Workbench */}
            <div className="flex min-w-0 flex-col gap-5 lg:col-span-8 xl:col-span-9">
              {!selectedQuote ? (
                <Card className="border border-border bg-card shadow-none">
                  <CardContent className="py-16">
                    <Empty>
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <FileSpreadsheet aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>Select or create a quote</EmptyTitle>
                        <EmptyDescription>
                          Choose a draft quote from the left rail or start a new
                          multi-option family quote.
                        </EmptyDescription>
                      </EmptyHeader>
                      <Button type="button" onClick={handleOpenNewQuote}>
                        <Plus data-icon="inline-start" aria-hidden="true" />
                        New Quote
                      </Button>
                    </Empty>
                  </CardContent>
                </Card>
              ) : (
                <>
                  {/* Quote Header Card */}
                  <Card className="border border-border bg-card shadow-none">
                    <CardHeader className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold tabular-nums text-gold-text">
                            {selectedQuote.quoteCode}
                          </span>
                          <Badge
                            variant="outline"
                            className={QUOTE_STATUS_CLASSES[selectedQuote.status]}
                          >
                            {QUOTE_STATUS_LABELS[selectedQuote.status]}
                          </Badge>
                          {quoteNeedsDiscountApproval(selectedQuote) && (
                            <Badge
                              variant="outline"
                              className="border-status-warning-border bg-status-warning-bg text-status-warning"
                            >
                              <ShieldAlert
                                data-icon="inline-start"
                                aria-hidden="true"
                              />
                              Below Floor
                            </Badge>
                          )}
                        </div>
                        <CardTitle className="font-heading text-lg font-bold text-foreground">
                          {selectedQuote.title}
                        </CardTitle>
                        <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span>{selectedQuote.customerName ?? "Customer"}</span>
                          <span className="tabular-nums">
                            {selectedQuote.adults} Adults
                          </span>
                          <span className="tabular-nums">
                            {selectedQuote.children} Children (
                            {selectedQuote.childrenWithoutBed} no bed)
                          </span>
                          <span className="tabular-nums">
                            {selectedQuote.infants} Infants
                          </span>
                          {selectedQuote.validUntilIso && (
                            <span className="tabular-nums">
                              Valid until{" "}
                              <span className="font-mono">
                                {selectedQuote.validUntilIso.slice(0, 10)}
                              </span>
                            </span>
                          )}
                        </CardDescription>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {effectiveWholesale &&
                          quoteNeedsDiscountApproval(selectedQuote) && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                handleApproveDiscount(selectedQuote.id)
                              }
                              disabled={approvingQuoteId === selectedQuote.id}
                              className="whitespace-nowrap border-status-warning-border text-status-warning"
                            >
                              {approvingQuoteId === selectedQuote.id ? (
                                <Spinner data-icon="inline-start" />
                              ) : (
                                <ShieldCheck
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                              )}
                              Approve Discount
                            </Button>
                          )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleCopyShareLink(selectedQuote)}
                          className="whitespace-nowrap"
                        >
                          {copiedTokenId === selectedQuote.id ? (
                            <Check
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                          )}
                          {copiedTokenId === selectedQuote.id
                            ? "Copied Link"
                            : "Copy Link"}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="whitespace-nowrap"
                          nativeButton={false}
                          render={
                            <Link
                              href={`/admin/inventory/studio?template=luxury_quote_pdf&quoteId=${encodeURIComponent(selectedQuote.id)}`}
                            />
                          }
                        >
                          <FileText
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          Open in PDF Studio
                        </Button>
                        {buildFallbackWaHref(selectedQuote) && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="whitespace-nowrap"
                            render={
                              <a
                                href={buildFallbackWaHref(selectedQuote)}
                                target="_blank"
                                rel="noopener noreferrer"
                              />
                            }
                          >
                            <MessageCircle
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            WhatsApp
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleSendQuote(selectedQuote.id)}
                          disabled={
                            isSending || selectedQuote.options.length === 0
                          }
                          className="whitespace-nowrap"
                        >
                          {isSending ? (
                            <Spinner data-icon="inline-start" />
                          ) : (
                            <Send
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                          )}
                          Send Quote
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-muted-foreground">
                      <span>
                        Share path:{" "}
                        <span className="font-mono text-foreground">
                          /quote/{selectedQuote.publicShareToken}
                        </span>
                      </span>
                      {selectedQuote.approvedDiscountAtIso && (
                        <Badge
                          variant="outline"
                          className="border-status-success-border bg-status-success-bg text-status-success"
                        >
                          Discount approved
                        </Badge>
                      )}
                    </CardContent>
                  </Card>

                  {/* Side-by-Side Options Matrix */}
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-heading text-sm font-semibold text-foreground">
                        Comparison Options ({selectedQuote.options.length})
                      </h2>
                    </div>

                    {selectedQuote.options.length === 0 ? (
                      <Card className="border border-dashed border-border bg-card shadow-none">
                        <CardContent className="py-8 text-center text-xs text-muted-foreground">
                          No options added yet. Use the 4-source switcher below
                          to add Umrah Packages, Group Tickets, D-10 Custom
                          Stays, or Live GDS Flights.
                        </CardContent>
                      </Card>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {selectedQuote.options.map((option, idx) => {
                          const letter = String.fromCharCode(65 + idx)
                          const verifyMeta = buildVerifyTarget(option)
                          return (
                            <Card
                              key={option.id}
                              className={cn(
                                "flex flex-col border bg-card shadow-none",
                                option.isRecommended
                                  ? "border-gold-border"
                                  : "border-border"
                              )}
                            >
                              <CardHeader className="pb-2">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <Badge
                                    variant="secondary"
                                    className="text-xs whitespace-nowrap tabular-nums"
                                  >
                                    Option {letter}
                                  </Badge>
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Badge variant="outline" className="text-xs">
                                      {SOURCE_KIND_LABELS[option.sourceKind] ??
                                        option.sourceKind}
                                    </Badge>
                                    {option.isRecommended && (
                                      <Badge
                                        variant="outline"
                                        className="border-gold-border bg-accent text-xs text-accent-foreground"
                                      >
                                        Recommended
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                                  {option.label}
                                </CardTitle>
                              </CardHeader>

                              <CardContent className="flex flex-1 flex-col gap-3 pb-3">
                                <div>
                                  <p className="text-xs text-muted-foreground">
                                    Total Retail
                                  </p>
                                  <p className="font-mono text-lg font-bold tabular-nums text-foreground">
                                    {formatPkr(option.totalRetailPkr)}
                                  </p>
                                </div>

                                {option.roomMixJson.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5">
                                    {option.roomMixJson.map((mix, mixIdx) => (
                                      <Badge
                                        key={`${option.id}-mix-${mixIdx}`}
                                        variant="outline"
                                        className="font-mono text-xs tabular-nums text-muted-foreground"
                                      >
                                        {mix.roomCount ?? 1}x {mix.roomTier} (
                                        {mix.paxCount} pax)
                                      </Badge>
                                    ))}
                                  </div>
                                )}

                                {option.belowMinMargin && (
                                  <Badge
                                    variant="outline"
                                    className="w-fit border-status-warning-border bg-status-warning-bg text-xs text-status-warning"
                                  >
                                    Below margin floor
                                  </Badge>
                                )}

                                {effectiveWholesale && (
                                  <div className="grid grid-cols-3 gap-2 border-t border-border pt-2 text-xs">
                                    <div>
                                      <p className="text-muted-foreground">Net</p>
                                      <p className="font-mono font-medium tabular-nums text-foreground">
                                        {formatPkr(option.totalNetCostPkr)}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-muted-foreground">
                                        Margin
                                      </p>
                                      <p className="font-mono font-medium tabular-nums text-gold-text">
                                        {formatPkr(option.marginPkr)}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-muted-foreground">
                                        Floor
                                      </p>
                                      <p className="font-mono font-medium tabular-nums text-muted-foreground">
                                        {formatPkr(option.minAllowedRetailPkr)}
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </CardContent>

                              <CardFooter className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                {verifyMeta ? (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setVerifyTarget(verifyMeta)
                                      setVerifyOpen(true)
                                    }}
                                    className="whitespace-nowrap"
                                  >
                                    <Sparkles
                                      data-icon="inline-start"
                                      aria-hidden="true"
                                    />
                                    Verify Live
                                  </Button>
                                ) : (
                                  <span className="text-xs text-muted-foreground">
                                    Snapshot locked
                                  </span>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRemoveOption(option.id)}
                                  disabled={removingOptionId === option.id}
                                  className="whitespace-nowrap text-muted-foreground hover:text-destructive"
                                >
                                  {removingOptionId === option.id ? (
                                    <Spinner data-icon="inline-start" />
                                  ) : (
                                    <Trash2
                                      data-icon="inline-start"
                                      aria-hidden="true"
                                    />
                                  )}
                                  Remove
                                </Button>
                              </CardFooter>
                            </Card>
                          )
                        })}
                      </div>
                    )}
                  </div>

                  {/* + Add Option 4-Source Switcher */}
                  <Card className="border border-border bg-card shadow-none">
                    <CardHeader className="border-b border-border pb-3">
                      <CardTitle className="font-heading text-sm font-semibold text-foreground">
                        Add Comparison Option
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground">
                        Pull from synced Umrah packages, group tickets, D-10
                        custom hotels-only resolver, or live GDS search.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4">
                      <Tabs defaultValue="packages">
                        <TabsList className="mb-4 flex flex-wrap">
                          <TabsTrigger value="packages">
                            <Package
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            Umrah Packages
                          </TabsTrigger>
                          <TabsTrigger value="tickets">
                            <Ticket
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            Group Tickets
                          </TabsTrigger>
                          <TabsTrigger value="custom">
                            <Building2
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            Hotels-Only / Custom
                          </TabsTrigger>
                          <TabsTrigger value="gds">
                            <Plane
                              data-icon="inline-start"
                              aria-hidden="true"
                            />
                            Live GDS Flight
                          </TabsTrigger>
                        </TabsList>

                        {/* Tab 1: Umrah Packages */}
                        <TabsContent value="packages">
                          {packageOptions.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No active Umrah package options available.
                            </p>
                          ) : (
                            <FieldGroup>
                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Field>
                                  <FieldLabel htmlFor="opt-pkg-select">
                                    Package Option
                                  </FieldLabel>
                                  <Select
                                    value={pkgId}
                                    onValueChange={(value) => {
                                      setPkgId(value ?? "")
                                      setPkgRetailOverride("")
                                    }}
                                  >
                                    <SelectTrigger
                                      id="opt-pkg-select"
                                      className="w-full"
                                    >
                                      <SelectValue placeholder="Choose package…">
                                        {selectedPkg
                                          ? `${selectedPkg.title} (${selectedPkg.totalMakkahNights}M/${selectedPkg.totalMadinahNights}Md)`
                                          : "Choose package…"}
                                      </SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        {packageOptions.map((pkg) => (
                                          <SelectItem
                                            key={pkg.id}
                                            value={pkg.id}
                                          >
                                            {pkg.title} ({pkg.totalMakkahNights}M
                                            /{pkg.totalMadinahNights}Md)
                                          </SelectItem>
                                        ))}
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>

                                <Field>
                                  <FieldLabel htmlFor="opt-pkg-tier">
                                    Room Tier
                                  </FieldLabel>
                                  <Select
                                    value={pkgTier}
                                    onValueChange={(value) => {
                                      if (
                                        value === "sharing" ||
                                        value === "quint" ||
                                        value === "quad" ||
                                        value === "triple" ||
                                        value === "double"
                                      ) {
                                        setPkgTier(value)
                                        setPkgRetailOverride("")
                                      }
                                    }}
                                  >
                                    <SelectTrigger
                                      id="opt-pkg-tier"
                                      className="w-full"
                                    >
                                      <SelectValue>
                                        {ROOM_TIER_LABELS[pkgTier]}
                                      </SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        {(
                                          [
                                            "sharing",
                                            "quint",
                                            "quad",
                                            "triple",
                                            "double",
                                          ] as const
                                        ).map((tier) => (
                                          <SelectItem key={tier} value={tier}>
                                            {ROOM_TIER_LABELS[tier]} (
                                            {formatPkr(
                                              selectedPkg
                                                ? pickPackageTierPrice(
                                                    selectedPkg,
                                                    tier
                                                  )
                                                : null
                                            )}
                                            )
                                          </SelectItem>
                                        ))}
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>
                              </div>

                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Field>
                                  <FieldLabel htmlFor="opt-pkg-label">
                                    Option Label (optional)
                                  </FieldLabel>
                                  <Input
                                    id="opt-pkg-label"
                                    value={pkgLabel}
                                    onChange={(e) => setPkgLabel(e.target.value)}
                                    placeholder={
                                      selectedPkg
                                        ? `${selectedPkg.title} (${ROOM_TIER_LABELS[pkgTier]})`
                                        : "Option A"
                                    }
                                  />
                                </Field>

                                <Field>
                                  <FieldLabel htmlFor="opt-pkg-retail">
                                    Total Retail PKR
                                  </FieldLabel>
                                  <Input
                                    id="opt-pkg-retail"
                                    type="number"
                                    min={0}
                                    value={
                                      pkgRetailOverride ||
                                      String(pkgSuggestedRetail)
                                    }
                                    onChange={(e) =>
                                      setPkgRetailOverride(e.target.value)
                                    }
                                    className="font-mono tabular-nums"
                                  />
                                  <FieldDescription>
                                    Calculated default:{" "}
                                    <span className="font-mono tabular-nums">
                                      {formatPkr(pkgSuggestedRetail)}
                                    </span>
                                  </FieldDescription>
                                </Field>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                  <Switch
                                    id="opt-pkg-recommended"
                                    size="sm"
                                    checked={pkgRecommended}
                                    onCheckedChange={setPkgRecommended}
                                  />
                                  <Label
                                    htmlFor="opt-pkg-recommended"
                                    className="cursor-pointer text-xs font-medium text-foreground"
                                  >
                                    Highlight as recommended option
                                  </Label>
                                </div>

                                <Button
                                  type="button"
                                  onClick={handleAddPackageOption}
                                  disabled={isAddingOption || !selectedPkg}
                                  className="whitespace-nowrap"
                                >
                                  {isAddingOption ? (
                                    <Spinner data-icon="inline-start" />
                                  ) : (
                                    <Plus
                                      data-icon="inline-start"
                                      aria-hidden="true"
                                    />
                                  )}
                                  Add Package Option
                                </Button>
                              </div>
                            </FieldGroup>
                          )}
                        </TabsContent>

                        {/* Tab 2: Group Tickets */}
                        <TabsContent value="tickets">
                          {groupTickets.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No active group tickets available.
                            </p>
                          ) : (
                            <FieldGroup>
                              <Field>
                                <FieldLabel htmlFor="opt-ticket-select">
                                  Group Ticket
                                </FieldLabel>
                                <Select
                                  value={ticketId}
                                  onValueChange={(value) => {
                                    setTicketId(value ?? "")
                                    setTicketRetailOverride("")
                                  }}
                                >
                                  <SelectTrigger
                                    id="opt-ticket-select"
                                    className="w-full"
                                  >
                                    <SelectValue placeholder="Choose group ticket…" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectGroup>
                                      {groupTickets.map((ticket) => (
                                        <SelectItem
                                          key={ticket.id}
                                          value={ticket.id}
                                        >
                                          {ticket.originCode}-
                                          {ticket.destinationCode} ·{" "}
                                          {ticket.airlineNameSnapshot} (
                                          {ticket.outboundDate}) —{" "}
                                          {ticket.availableSeats} seats
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  </SelectContent>
                                </Select>
                              </Field>

                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <Field>
                                  <FieldLabel htmlFor="opt-ticket-label">
                                    Option Label (optional)
                                  </FieldLabel>
                                  <Input
                                    id="opt-ticket-label"
                                    value={ticketLabel}
                                    onChange={(e) =>
                                      setTicketLabel(e.target.value)
                                    }
                                    placeholder={
                                      selectedTicket
                                        ? `${selectedTicket.originCode}-${selectedTicket.destinationCode} (${selectedTicket.airlineNameSnapshot})`
                                        : "Group Flight Option"
                                    }
                                  />
                                </Field>

                                <Field>
                                  <FieldLabel htmlFor="opt-ticket-retail">
                                    Total Retail PKR
                                  </FieldLabel>
                                  <Input
                                    id="opt-ticket-retail"
                                    type="number"
                                    min={0}
                                    value={
                                      ticketRetailOverride ||
                                      String(ticketSuggestedRetail)
                                    }
                                    onChange={(e) =>
                                      setTicketRetailOverride(e.target.value)
                                    }
                                    className="font-mono tabular-nums"
                                  />
                                  <FieldDescription>
                                    Default for {selectedQuote.adults}A/
                                    {selectedQuote.children}C/
                                    {selectedQuote.infants}I:{" "}
                                    <span className="font-mono tabular-nums">
                                      {formatPkr(ticketSuggestedRetail)}
                                    </span>
                                  </FieldDescription>
                                </Field>
                              </div>

                              <div className="flex justify-end">
                                <Button
                                  type="button"
                                  onClick={handleAddTicketOption}
                                  disabled={isAddingOption || !selectedTicket}
                                  className="whitespace-nowrap"
                                >
                                  {isAddingOption ? (
                                    <Spinner data-icon="inline-start" />
                                  ) : (
                                    <Plus
                                      data-icon="inline-start"
                                      aria-hidden="true"
                                    />
                                  )}
                                  Add Ticket Option
                                </Button>
                              </div>
                            </FieldGroup>
                          )}
                        </TabsContent>

                        {/* Tab 3: Hotels-Only / Custom (`D-10`) */}
                        <TabsContent value="custom">
                          <FieldGroup>
                            <div className="flex flex-wrap items-center gap-4">
                              <div className="flex items-center gap-2">
                                <Switch
                                  id="d10-makkah-toggle"
                                  size="sm"
                                  checked={includeMakkah}
                                  onCheckedChange={setIncludeMakkah}
                                />
                                <Label
                                  htmlFor="d10-makkah-toggle"
                                  className="text-xs font-medium text-foreground"
                                >
                                  Makkah Stay
                                </Label>
                              </div>
                              <div className="flex items-center gap-2">
                                <Switch
                                  id="d10-madinah-toggle"
                                  size="sm"
                                  checked={includeMadinah}
                                  onCheckedChange={setIncludeMadinah}
                                />
                                <Label
                                  htmlFor="d10-madinah-toggle"
                                  className="text-xs font-medium text-foreground"
                                >
                                  Madinah Stay
                                </Label>
                              </div>
                              <Select
                                value={d10SourceKind}
                                onValueChange={(value) => {
                                  if (
                                    value === "hotels_only" ||
                                    value === "custom_mix"
                                  ) {
                                    setD10SourceKind(value)
                                  }
                                }}
                              >
                                <SelectTrigger className="w-40">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    <SelectItem value="custom_mix">
                                      Custom Mix
                                    </SelectItem>
                                    <SelectItem value="hotels_only">
                                      Hotels-Only
                                    </SelectItem>
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </div>

                            {includeMakkah && (
                              <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-secondary/30 p-3 sm:grid-cols-4">
                                <Field className="sm:col-span-2">
                                  <FieldLabel htmlFor="d10-makkah-hotel">
                                    Makkah Hotel
                                  </FieldLabel>
                                  <Select
                                    value={makkahHotelId}
                                    onValueChange={(value) =>
                                      setMakkahHotelId(value ?? "any")
                                    }
                                  >
                                    <SelectTrigger
                                      id="d10-makkah-hotel"
                                      className="w-full bg-card"
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        <SelectItem value="any">
                                          Best matching Makkah rate card
                                        </SelectItem>
                                        {makkahHotels.map((h) => (
                                          <SelectItem key={h.id} value={h.id}>
                                            {h.name}
                                            {h.starRating
                                              ? ` (${h.starRating}*)`
                                              : ""}
                                          </SelectItem>
                                        ))}
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>
                                <Field>
                                  <FieldLabel htmlFor="d10-makkah-in">
                                    Check-in
                                  </FieldLabel>
                                  <Input
                                    id="d10-makkah-in"
                                    type="date"
                                    value={makkahCheckIn}
                                    onChange={(e) =>
                                      setMakkahCheckIn(e.target.value)
                                    }
                                    className="bg-card font-mono tabular-nums"
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel htmlFor="d10-makkah-out">
                                    Check-out
                                  </FieldLabel>
                                  <Input
                                    id="d10-makkah-out"
                                    type="date"
                                    value={makkahCheckOut}
                                    onChange={(e) =>
                                      setMakkahCheckOut(e.target.value)
                                    }
                                    className="bg-card font-mono tabular-nums"
                                  />
                                </Field>
                                <Field className="sm:col-span-2">
                                  <FieldLabel htmlFor="d10-makkah-meal">
                                    Meal Plan
                                  </FieldLabel>
                                  <Select
                                    value={makkahMealPlan}
                                    onValueChange={(value) => {
                                      if (
                                        value === "room_only" ||
                                        value === "breakfast" ||
                                        value === "half_board" ||
                                        value === "full_board"
                                      ) {
                                        setMakkahMealPlan(value)
                                      }
                                    }}
                                  >
                                    <SelectTrigger
                                      id="d10-makkah-meal"
                                      className="w-full bg-card"
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        <SelectItem value="room_only">
                                          Room Only
                                        </SelectItem>
                                        <SelectItem value="breakfast">
                                          Breakfast
                                        </SelectItem>
                                        <SelectItem value="half_board">
                                          Half Board
                                        </SelectItem>
                                        <SelectItem value="full_board">
                                          Full Board
                                        </SelectItem>
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>
                              </div>
                            )}

                            {includeMadinah && (
                              <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-secondary/30 p-3 sm:grid-cols-4">
                                <Field className="sm:col-span-2">
                                  <FieldLabel htmlFor="d10-madinah-hotel">
                                    Madinah Hotel
                                  </FieldLabel>
                                  <Select
                                    value={madinahHotelId}
                                    onValueChange={(value) =>
                                      setMadinahHotelId(value ?? "any")
                                    }
                                  >
                                    <SelectTrigger
                                      id="d10-madinah-hotel"
                                      className="w-full bg-card"
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        <SelectItem value="any">
                                          Best matching Madinah rate card
                                        </SelectItem>
                                        {madinahHotels.map((h) => (
                                          <SelectItem key={h.id} value={h.id}>
                                            {h.name}
                                            {h.starRating
                                              ? ` (${h.starRating}*)`
                                              : ""}
                                          </SelectItem>
                                        ))}
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>
                                <Field>
                                  <FieldLabel htmlFor="d10-madinah-in">
                                    Check-in
                                  </FieldLabel>
                                  <Input
                                    id="d10-madinah-in"
                                    type="date"
                                    value={madinahCheckIn}
                                    onChange={(e) =>
                                      setMadinahCheckIn(e.target.value)
                                    }
                                    className="bg-card font-mono tabular-nums"
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel htmlFor="d10-madinah-out">
                                    Check-out
                                  </FieldLabel>
                                  <Input
                                    id="d10-madinah-out"
                                    type="date"
                                    value={madinahCheckOut}
                                    onChange={(e) =>
                                      setMadinahCheckOut(e.target.value)
                                    }
                                    className="bg-card font-mono tabular-nums"
                                  />
                                </Field>
                                <Field className="sm:col-span-2">
                                  <FieldLabel htmlFor="d10-madinah-meal">
                                    Meal Plan
                                  </FieldLabel>
                                  <Select
                                    value={madinahMealPlan}
                                    onValueChange={(value) => {
                                      if (
                                        value === "room_only" ||
                                        value === "breakfast" ||
                                        value === "half_board" ||
                                        value === "full_board"
                                      ) {
                                        setMadinahMealPlan(value)
                                      }
                                    }}
                                  >
                                    <SelectTrigger
                                      id="d10-madinah-meal"
                                      className="w-full bg-card"
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectGroup>
                                        <SelectItem value="room_only">
                                          Room Only
                                        </SelectItem>
                                        <SelectItem value="breakfast">
                                          Breakfast
                                        </SelectItem>
                                        <SelectItem value="half_board">
                                          Half Board
                                        </SelectItem>
                                        <SelectItem value="full_board">
                                          Full Board
                                        </SelectItem>
                                      </SelectGroup>
                                    </SelectContent>
                                  </Select>
                                </Field>
                              </div>
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                              <Field>
                                <FieldLabel htmlFor="d10-arrival-time">
                                  KSA Arrival Time (optional)
                                </FieldLabel>
                                <Input
                                  id="d10-arrival-time"
                                  type="time"
                                  value={ksaArrivalTime}
                                  onChange={(e) =>
                                    setKsaArrivalTime(e.target.value)
                                  }
                                  className="font-mono tabular-nums"
                                />
                                <FieldDescription>
                                  Checks early-arrival hotel trap (RT-16).
                                </FieldDescription>
                              </Field>

                              <Field className="sm:col-span-2">
                                <FieldLabel htmlFor="d10-option-label">
                                  Custom Option Label
                                </FieldLabel>
                                <Input
                                  id="d10-option-label"
                                  value={d10Label}
                                  onChange={(e) => setD10Label(e.target.value)}
                                  placeholder="Custom Haramain Stay"
                                />
                              </Field>
                            </div>

                            {d10SourceKind === "custom_mix" && (
                              <div className="flex flex-wrap items-center gap-5">
                                <div className="flex items-center gap-2">
                                  <Switch
                                    id="d10-visa"
                                    size="sm"
                                    checked={includeVisa}
                                    onCheckedChange={setIncludeVisa}
                                  />
                                  <Label
                                    htmlFor="d10-visa"
                                    className="text-xs font-medium text-foreground"
                                  >
                                    Include Visa
                                  </Label>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Switch
                                    id="d10-transport"
                                    size="sm"
                                    checked={includeTransport}
                                    onCheckedChange={setIncludeTransport}
                                  />
                                  <Label
                                    htmlFor="d10-transport"
                                    className="text-xs font-medium text-foreground"
                                  >
                                    Include Transport
                                  </Label>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Switch
                                    id="d10-private-rooms"
                                    size="sm"
                                    checked={preferPrivateRooms}
                                    onCheckedChange={setPreferPrivateRooms}
                                  />
                                  <Label
                                    htmlFor="d10-private-rooms"
                                    className="text-xs font-medium text-foreground"
                                  >
                                    Prefer private rooms
                                  </Label>
                                </div>
                              </div>
                            )}

                            {d10SourceKind === "custom_mix" &&
                              includeTransport && (
                                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-secondary/30 p-3 sm:grid-cols-3">
                                  <Field>
                                    <FieldLabel htmlFor="d10-sector">
                                      Sector
                                    </FieldLabel>
                                    <Select
                                      value={transportSectorId}
                                      onValueChange={(value) =>
                                        setTransportSectorId(value ?? "")
                                      }
                                    >
                                      <SelectTrigger
                                        id="d10-sector"
                                        className="w-full bg-card"
                                      >
                                        <SelectValue placeholder="Choose sector…" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectGroup>
                                          {transportSectors.map((sector) => (
                                            <SelectItem
                                              key={sector.id}
                                              value={sector.id}
                                            >
                                              {sector.label}
                                            </SelectItem>
                                          ))}
                                        </SelectGroup>
                                      </SelectContent>
                                    </Select>
                                  </Field>
                                  <Field>
                                    <FieldLabel htmlFor="d10-vehicle">
                                      Vehicle
                                    </FieldLabel>
                                    <Select
                                      value={transportVehicleId}
                                      onValueChange={(value) =>
                                        setTransportVehicleId(value ?? "")
                                      }
                                    >
                                      <SelectTrigger
                                        id="d10-vehicle"
                                        className="w-full bg-card"
                                      >
                                        <SelectValue placeholder="Choose vehicle…" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectGroup>
                                          {vehicles.map((vehicle) => (
                                            <SelectItem
                                              key={vehicle.id}
                                              value={vehicle.id}
                                            >
                                              {vehicle.name} (
                                              {vehicle.seatCapacity} seats)
                                            </SelectItem>
                                          ))}
                                        </SelectGroup>
                                      </SelectContent>
                                    </Select>
                                  </Field>
                                  <Field>
                                    <FieldLabel htmlFor="d10-booking-mode">
                                      Mode
                                    </FieldLabel>
                                    <Select
                                      value={transportBookingMode}
                                      onValueChange={(value) => {
                                        if (
                                          value === "private_vehicle" ||
                                          value === "shared_per_pax"
                                        ) {
                                          setTransportBookingMode(value)
                                        }
                                      }}
                                    >
                                      <SelectTrigger
                                        id="d10-booking-mode"
                                        className="w-full bg-card"
                                      >
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectGroup>
                                          <SelectItem value="private_vehicle">
                                            Private Vehicle
                                          </SelectItem>
                                          <SelectItem value="shared_per_pax">
                                            Shared per Pax
                                          </SelectItem>
                                        </SelectGroup>
                                      </SelectContent>
                                    </Select>
                                  </Field>
                                </div>
                              )}

                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={handleResolveD10}
                                disabled={isResolvingD10}
                                className="whitespace-nowrap"
                              >
                                {isResolvingD10 ? (
                                  <Spinner data-icon="inline-start" />
                                ) : (
                                  <Sparkles
                                    data-icon="inline-start"
                                    aria-hidden="true"
                                  />
                                )}
                                Resolve Best D-10 Rate
                              </Button>
                            </div>

                            {d10Estimate && (
                              <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/40 p-4">
                                {d10Estimate.earlyArrivalCheck.isEarlyArrivalTrap && (
                                  <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                                    <AlertTriangle aria-hidden="true" />
                                    <AlertTitle>
                                      Early-Arrival Hotel Advisory (RT-16)
                                    </AlertTitle>
                                    <AlertDescription className="text-status-warning">
                                      {d10Estimate.earlyArrivalCheck.warning}
                                    </AlertDescription>
                                  </Alert>
                                )}

                                {d10Estimate.missingComponents.length > 0 && (
                                  <Alert className="border-status-warning-border bg-status-warning-bg text-status-warning">
                                    <AlertTriangle aria-hidden="true" />
                                    <AlertTitle>
                                      Missing Rate Cards
                                    </AlertTitle>
                                    <AlertDescription className="text-status-warning">
                                      <ul className="list-disc pl-4">
                                        {d10Estimate.missingComponents.map(
                                          (item, idx) => (
                                            <li key={idx}>{item}</li>
                                          )
                                        )}
                                      </ul>
                                    </AlertDescription>
                                  </Alert>
                                )}

                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                  <div>
                                    <p className="text-xs text-muted-foreground">
                                      Suggested Retail
                                    </p>
                                    <p className="font-mono text-base font-bold tabular-nums text-foreground">
                                      {formatPkr(d10Estimate.suggestedRetailPkr)}
                                    </p>
                                  </div>
                                  {effectiveWholesale && (
                                    <>
                                      <div>
                                        <p className="text-xs text-muted-foreground">
                                          Total Net
                                        </p>
                                        <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                                          {formatPkr(d10Estimate.totalNetCostPkr)}
                                        </p>
                                      </div>
                                      <div>
                                        <p className="text-xs text-muted-foreground">
                                          Min Floor
                                        </p>
                                        <p className="font-mono text-sm font-semibold tabular-nums text-muted-foreground">
                                          {formatPkr(
                                            d10Estimate.minAllowedRetailPkr
                                          )}
                                        </p>
                                      </div>
                                      <div>
                                        <p className="text-xs text-muted-foreground">
                                          Margin
                                        </p>
                                        <p className="font-mono text-sm font-semibold tabular-nums text-gold-text">
                                          {formatPkr(d10Estimate.marginPkr)}
                                        </p>
                                      </div>
                                    </>
                                  )}
                                </div>

                                {d10Estimate.roomMixSuggestion &&
                                  d10Estimate.roomMixSuggestion.roomMix.length >
                                    0 && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-medium text-muted-foreground">
                                        Smart Room Mix:
                                      </span>
                                      {d10Estimate.roomMixSuggestion.roomMix.map(
                                        (mix, idx) => (
                                          <Badge
                                            key={idx}
                                            variant="outline"
                                            className="bg-card font-mono text-xs tabular-nums"
                                          >
                                            {mix.roomCount ?? 1}x {mix.roomTier}{" "}
                                            ({mix.paxCount} pax)
                                          </Badge>
                                        )
                                      )}
                                    </div>
                                  )}

                                {effectiveWholesale && (
                                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                                    {d10Estimate.stays.map((stay, idx) => (
                                      <Badge
                                        key={idx}
                                        variant="outline"
                                        className="bg-card text-xs"
                                      >
                                        {stay.city}:{" "}
                                        {stay.matched
                                          ? `${stay.supplierName ?? "Supplier"} (${formatPkr(stay.stayTotalNetPkr)})`
                                          : "No rate card"}
                                      </Badge>
                                    ))}
                                  </div>
                                )}

                                <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-end sm:justify-between">
                                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                                    <Field>
                                      <FieldLabel htmlFor="d10-retail-final">
                                        Final Retail PKR
                                      </FieldLabel>
                                      <Input
                                        id="d10-retail-final"
                                        type="number"
                                        min={0}
                                        value={d10RetailInput}
                                        onChange={(e) =>
                                          setD10RetailInput(e.target.value)
                                        }
                                        className="w-48 bg-card font-mono tabular-nums"
                                      />
                                    </Field>
                                    {d10Estimate.missingComponents.length > 0 && (
                                      <div className="flex items-center gap-2 pb-2">
                                        <Checkbox
                                          id="d10-allow-unpriced"
                                          checked={d10AllowUnpriced}
                                          onCheckedChange={(checked) =>
                                            setD10AllowUnpriced(checked === true)
                                          }
                                        />
                                        <Label
                                          htmlFor="d10-allow-unpriced"
                                          className="cursor-pointer text-xs text-foreground"
                                        >
                                          Allow manual unpriced option
                                        </Label>
                                      </div>
                                    )}
                                  </div>

                                  <Button
                                    type="button"
                                    onClick={handleAddD10Option}
                                    disabled={isAddingOption}
                                    className="whitespace-nowrap"
                                  >
                                    {isAddingOption ? (
                                      <Spinner data-icon="inline-start" />
                                    ) : (
                                      <Plus
                                        data-icon="inline-start"
                                        aria-hidden="true"
                                      />
                                    )}
                                    Add Custom Option
                                  </Button>
                                </div>
                              </div>
                            )}
                          </FieldGroup>
                        </TabsContent>

                        {/* Tab 4: Embedded Slice 5 Live GDS Desk */}
                        <TabsContent value="gds" className="flex flex-col gap-4">
                          {savedGdsQuotes.length > 0 && (
                            <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/30 p-3 sm:flex-row sm:items-end">
                              <Field className="flex-1">
                                <FieldLabel htmlFor="saved-gds-attach">
                                  Attach Existing Saved Live GDS Quote
                                </FieldLabel>
                                <Select
                                  value={selectedGdsQuoteId}
                                  onValueChange={(value) =>
                                    setSelectedGdsQuoteId(value ?? "")
                                  }
                                >
                                  <SelectTrigger
                                    id="saved-gds-attach"
                                    className="w-full bg-card"
                                  >
                                    <SelectValue placeholder="Choose saved GDS quote…" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectGroup>
                                      {savedGdsQuotes.map((gq) => (
                                        <SelectItem key={gq.id} value={gq.id}>
                                          {gq.originCode}-{gq.destinationCode} ·{" "}
                                          {gq.airlineNameSnapshot ??
                                            gq.airlineIata ??
                                            "GDS"}{" "}
                                          ({gq.departureDate}) —{" "}
                                          {formatPkr(gq.suggestedRetailPkr)}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  </SelectContent>
                                </Select>
                              </Field>
                              <Button
                                type="button"
                                onClick={() => {
                                  const match = savedGdsQuotes.find(
                                    (gq) => gq.id === selectedGdsQuoteId
                                  )
                                  if (match) {
                                    void handleAttachLiveGdsQuote(match)
                                  }
                                }}
                                disabled={isAddingOption || !selectedGdsQuoteId}
                                className="whitespace-nowrap"
                              >
                                <Plus
                                  data-icon="inline-start"
                                  aria-hidden="true"
                                />
                                Attach to Quote
                              </Button>
                            </div>
                          )}

                          <LiveGdsDesk
                            isSuperAdmin={effectiveWholesale}
                            initialNowMs={initialNowMs}
                            recentSavedQuotes={savedGdsQuotes}
                            onSelectForQuote={handleAttachLiveGdsQuote}
                          />
                        </TabsContent>
                      </Tabs>
                    </CardContent>
                  </Card>
                </>
              )}
            </div>
          </div>
        </TabsContent>

        {/* Discount Approvals Tab (Super Admin + Wholesale View ONLY) */}
        {effectiveWholesale && (
          <TabsContent value="discounts" className="pt-2">
            <Card className="border border-border bg-card shadow-none">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                  Pending Discount Approvals (D-09)
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Quotes containing at least one option priced below agency
                  margin floor awaiting Super Admin sign-off.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {pendingDiscountQuotes.length === 0 ? (
                  <div className="py-12">
                    <Empty>
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <ShieldCheck aria-hidden="true" />
                        </EmptyMedia>
                        <EmptyTitle>All quotes meet margin floor</EmptyTitle>
                        <EmptyDescription>
                          No quotes currently require discount approval before
                          sending.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="px-4 text-xs font-medium text-muted-foreground">
                            Quote
                          </TableHead>
                          <TableHead className="text-xs font-medium text-muted-foreground">
                            Customer
                          </TableHead>
                          <TableHead className="text-right text-xs font-medium text-muted-foreground">
                            Flagged Options
                          </TableHead>
                          <TableHead className="text-right text-xs font-medium text-muted-foreground">
                            Retail Total
                          </TableHead>
                          <TableHead className="text-right text-xs font-medium text-muted-foreground">
                            Net Total
                          </TableHead>
                          <TableHead className="text-right text-xs font-medium text-muted-foreground">
                            Floor Total
                          </TableHead>
                          <TableHead className="text-right text-xs font-medium text-muted-foreground">
                            Margin Gap
                          </TableHead>
                          <TableHead className="px-4 text-right text-xs font-medium text-muted-foreground">
                            Action
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pendingDiscountQuotes.map((quote) => {
                          const flagged = quote.options.filter(
                            (opt) => opt.belowMinMargin
                          )
                          const retailSum = flagged.reduce(
                            (acc, opt) => acc + opt.totalRetailPkr,
                            0
                          )
                          const netSum = flagged.reduce(
                            (acc, opt) => acc + (opt.totalNetCostPkr ?? 0),
                            0
                          )
                          const floorSum = flagged.reduce(
                            (acc, opt) => acc + (opt.minAllowedRetailPkr ?? 0),
                            0
                          )
                          const gapSum = Math.max(0, floorSum - retailSum)
                          return (
                            <TableRow key={quote.id}>
                              <TableCell className="px-4">
                                <div className="flex flex-col gap-0.5">
                                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                                    {quote.quoteCode}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {quote.title}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="text-xs text-foreground">
                                {quote.customerName ?? "-"}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums text-status-warning">
                                {flagged.length}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums text-foreground">
                                {formatPkr(retailSum)}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                {formatPkr(netSum)}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                                {formatPkr(floorSum)}
                              </TableCell>
                              <TableCell className="text-right font-mono text-xs font-semibold tabular-nums text-status-danger">
                                -{formatPkr(gapSum)}
                              </TableCell>
                              <TableCell className="px-4 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() =>
                                    handleApproveDiscount(quote.id)
                                  }
                                  disabled={approvingQuoteId === quote.id}
                                  className="whitespace-nowrap"
                                >
                                  {approvingQuoteId === quote.id ? (
                                    <Spinner data-icon="inline-start" />
                                  ) : (
                                    <ShieldCheck
                                      data-icon="inline-start"
                                      aria-hidden="true"
                                    />
                                  )}
                                  Approve Discount
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* Unkeyed New Quote Dialog with Keyed Inner Form */}
      <Dialog open={newQuoteOpen} onOpenChange={setNewQuoteOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-base font-semibold text-foreground">
              New Customer Quote
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Set pax counts and expiry to assemble side-by-side comparison
              options.
            </DialogDescription>
          </DialogHeader>

          <NewQuoteFormBody
            key={`new-quote-${newQuoteSession}`}
            customers={customers}
            initialCustomerId={initialCustomerId}
            initialNowMs={initialNowMs}
            onCreated={handleQuoteCreated}
          />
        </DialogContent>
      </Dialog>

      {/* Slice 5 Live Seat & Price Verification Modal */}
      <LiveVerifyDriftModal
        open={verifyOpen}
        onOpenChange={setVerifyOpen}
        isSuperAdmin={isSuperAdmin}
        clientSafeMode={!showWholesale}
        target={verifyTarget}
      />
    </div>
  )
}
