"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Image as ImageIcon,
  Layers,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  X,
} from "lucide-react"

import {
  loadFlightGroupOptionsAction,
  overridePackageOptionPricesAction,
  setRateCardHygieneStatusAction,
  togglePackageOptionPublishAction,
  updateGroupTicketFlashDealAction,
  updatePackageOptionFlashDealAction,
  upsertHotelRateCardAction,
  upsertTransportRateCardAction,
  upsertVisaRateCardAction,
} from "@/app/actions/v2-inventory"
import { useClientSafeMode } from "@/components/admin/shell/client-safe-mode-context"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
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
import type { GroupTicketCategory } from "@/db/schema/packages"
import type {
  DateScope,
  HotelPricingBasis,
  HotelRoomKind,
  HotelTaxMode,
  HygieneStatus,
  PropertyGuarantee,
  RateCurrency,
  TransportRateBookingMode,
  TransportServiceKind,
  UmrahPackageMode,
  VisaBundleType,
  VisaDurationBand,
} from "@/db/schema/shared-enums"
import type {
  D10RateCardsSnapshot,
  GroupedFlightGroupSummary,
  GroupedUmrahInventoryResult,
  RedactedGroupTicketRow,
  RedactedHotelRateCardRow,
  RedactedPackageOptionRow,
  RedactedTransportRateCardRow,
  RedactedVisaRateCardRow,
  V2GroupTicketsResult,
} from "@/lib/queries/v2-inventory-sync"
import { cn } from "@/lib/utils"

export type InventoryTabKey = "packages" | "tickets" | "rates"
type RateSubFilterKey = "hotels" | "visas" | "transport" | "quarantined"

const MAX_STUDIO_SELECTION = 10
const KSA_TAX_DEFAULT_MULTIPLIER = 1.2075
const MIN_RETAIL_PRICE_PKR = 5_000

export interface InventoryWorkspaceClientProps {
  readonly isSuperAdmin: boolean
  readonly initialTab: InventoryTabKey
  readonly initialNowMs: number
  readonly initialFilters: {
    readonly page: number
    readonly packageMode: UmrahPackageMode | "all"
    readonly search: string
    readonly gatewayId: string
  }
  readonly inventory: GroupedUmrahInventoryResult
  readonly ticketsData: V2GroupTicketsResult
  readonly rateCards: D10RateCardsSnapshot
  readonly gateways: ReadonlyArray<{
    readonly id: string
    readonly cityName: string
    readonly airportCode: string
  }>
}

function formatPkr(amount: number): string {
  return `PKR ${Math.round(amount).toLocaleString("en-PK")}`
}

function formatCurrency(amount: number, currency: RateCurrency): string {
  if (currency === "SAR") {
    return `SAR ${amount.toLocaleString("en-US", {
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    })}`
  }
  return formatPkr(amount)
}

function formatTierPrice(value: number | null): string {
  if (value === null || value === undefined) return "N/A"
  if (value === 0) return "On Request"
  return `PKR ${Math.round(value).toLocaleString("en-PK")}`
}

function formatDateShort(isoDate: string | null): string {
  if (!isoDate) return "TBD"
  const [y, m, d] = isoDate.split("-")
  if (!y || !m || !d) return isoDate
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ]
  const monthIdx = Number.parseInt(m, 10) - 1
  const label = months[monthIdx] ?? m
  return `${d} ${label} ${y}`
}

function isoToDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ""
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function datetimeLocalToIso(localVal: string): string | null {
  const trimmed = localVal.trim()
  if (!trimmed) return null
  const date = new Date(trimmed)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

function formatMealPlan(
  plan: "room_only" | "breakfast" | "half_board" | "full_board"
): string {
  switch (plan) {
    case "breakfast":
      return "Breakfast"
    case "half_board":
      return "Half Board"
    case "full_board":
      return "Full Board"
    default:
      return "Room Only"
  }
}

function formatTicketCategory(category: GroupTicketCategory): string {
  switch (category) {
    case "umrah":
      return "Umrah"
    case "ksa_one_way":
      return "KSA One-Way"
    case "uae_one_way":
      return "UAE One-Way"
    case "gulf_other":
      return "Gulf Other"
    default:
      return "UK Other"
  }
}

function formatVisaBundle(bundle: VisaBundleType): string {
  switch (bundle) {
    case "visa_with_transport":
      return "Visa + Transport"
    case "visa_with_accommodation":
      return "Visa + Accommodation"
    default:
      return "Visa Only"
  }
}

function formatDurationBand(band: VisaDurationBand): string {
  switch (band) {
    case "short_term_30d":
      return "Short Term (30d)"
    case "long_term_90d":
      return "Long Term (90d)"
    case "masar_10d":
      return "Masar 10d"
    case "masar_15d":
      return "Masar 15d"
    case "masar_21d":
      return "Masar 21d"
    case "masar_28d":
      return "Masar 28d"
  }
}

function formatServiceKind(kind: TransportServiceKind): string {
  switch (kind) {
    case "roundtrip_circuit":
      return "Roundtrip Circuit"
    case "ziyarat_tour":
      return "Ziyarat Tour"
    case "via_detour":
      return "Via Detour"
    default:
      return "Point to Point"
  }
}

function getDepartureStatusBadgeClass(status: string): string {
  switch (status) {
    case "open":
      return "border-status-success-border bg-status-success-bg text-status-success"
    case "filling_fast":
      return "border-status-warning-border bg-status-warning-bg text-status-warning"
    case "sold_out":
      return "border-status-danger-border bg-status-danger-bg text-status-danger"
    default:
      return "border-border bg-muted text-muted-foreground"
  }
}

function getHygieneBadgeClass(status: HygieneStatus): string {
  switch (status) {
    case "active":
      return "border-status-success-border bg-status-success-bg text-status-success"
    case "quarantined":
      return "border-status-warning-border bg-status-warning-bg text-status-warning"
    default:
      return "border-border bg-muted text-muted-foreground"
  }
}

function getLeadNetCost(opt: RedactedPackageOptionRow): number | null {
  const candidates = [
    opt.netSharingPkr,
    opt.netQuintPkr,
    opt.netQuadPkr,
    opt.netTriplePkr,
    opt.netDoublePkr,
  ].filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0)
  return candidates.length > 0 ? Math.min(...candidates) : null
}

function buildStudioHref(optionIds: ReadonlyArray<string>): string {
  const template =
    optionIds.length === 1 ? "single_spotlight" : "multi_package_sheet"
  return `/admin/inventory/studio?template=${template}&optionIds=${encodeURIComponent(
    optionIds.join(",")
  )}`
}

// ==========================================
// FLASH DEAL DIALOG BODY (PACKAGE OR TICKET)
// ==========================================

function FlashDealFormBody({
  entityLabel,
  currentDiscountPkr,
  currentEndsAtIso,
  isPublished,
  showPublishToggle,
  onSave,
  onClose,
}: {
  entityLabel: string
  currentDiscountPkr: number | null
  currentEndsAtIso: string | null
  isPublished?: boolean
  showPublishToggle?: boolean
  onSave: (payload: {
    promoDiscountPkr: number | null
    promoEndsAtIso: string | null
    isPublished?: boolean
  }) => Promise<{ ok: true } | { ok: false; error: string }>
  onClose: () => void
}) {
  const [discountInput, setDiscountInput] = React.useState(
    currentDiscountPkr !== null && currentDiscountPkr > 0
      ? String(currentDiscountPkr)
      : ""
  )
  const [endsAtInput, setEndsAtInput] = React.useState(
    isoToDatetimeLocalValue(currentEndsAtIso)
  )
  const [published, setPublished] = React.useState(isPublished ?? true)
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const trimmed = discountInput.trim()
    let promoDiscountPkr: number | null = null
    if (trimmed !== "") {
      const parsed = Number.parseInt(trimmed, 10)
      if (!Number.isFinite(parsed) || parsed < 0) {
        setError("Enter a valid non-negative whole PKR discount.")
        return
      }
      promoDiscountPkr = parsed
    }
    const promoEndsAtIso =
      promoDiscountPkr && promoDiscountPkr > 0
        ? datetimeLocalToIso(endsAtInput)
        : null

    setSaving(true)
    try {
      const res = await onSave({
        promoDiscountPkr,
        promoEndsAtIso,
        ...(showPublishToggle ? { isPublished: published } : {}),
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="text-xs text-muted-foreground">{entityLabel}</div>
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="flash-discount-pkr">
            Flash discount (PKR per person)
          </FieldLabel>
          <Input
            id="flash-discount-pkr"
            type="number"
            min={0}
            step={500}
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            placeholder="0 or empty to clear deal"
            className="font-mono tabular-nums"
          />
          <FieldDescription>
            Leave blank or enter 0 to clear the active flash promotion.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="flash-ends-at">
            Promotion ends at (optional)
          </FieldLabel>
          <Input
            id="flash-ends-at"
            type="datetime-local"
            value={endsAtInput}
            onChange={(e) => setEndsAtInput(e.target.value)}
          />
          <FieldDescription>
            Clear to keep the promo open until manually removed.
          </FieldDescription>
        </Field>
        {showPublishToggle && (
          <Field orientation="horizontal" className="items-center justify-between">
            <FieldLabel htmlFor="flash-ticket-publish">
              Published on storefront
            </FieldLabel>
            <Switch
              id="flash-ticket-publish"
              checked={published}
              onCheckedChange={setPublished}
            />
          </Field>
        )}
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          Save Flash Deal
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// EDIT PACKAGE OPTION RETAIL PRICES DIALOG BODY (`P-10`)
// ==========================================

function EditOptionPricesFormBody({
  option,
  onSaved,
  onClose,
}: {
  option: RedactedPackageOptionRow
  onSaved: (updated: {
    lockRetailPrices: boolean
    sharingPkr: number | null
    quintPkr: number | null
    quadPkr: number | null
    triplePkr: number | null
    doublePkr: number | null
    cwbPkr: number | null
    infantPkr: number | null
    leadPricePkr: number | null
  }) => void
  onClose: () => void
}) {
  const [lockRetailPrices, setLockRetailPrices] = React.useState(
    option.lockRetailPrices
  )
  const [tiers, setTiers] = React.useState({
    sharingPkr: option.sharingPkr !== null ? String(option.sharingPkr) : "",
    quintPkr: option.quintPkr !== null ? String(option.quintPkr) : "",
    quadPkr: option.quadPkr !== null ? String(option.quadPkr) : "",
    triplePkr: option.triplePkr !== null ? String(option.triplePkr) : "",
    doublePkr: option.doublePkr !== null ? String(option.doublePkr) : "",
    cwbPkr: option.cwbPkr !== null ? String(option.cwbPkr) : "",
    infantPkr: option.infantPkr !== null ? String(option.infantPkr) : "",
  })
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const parseTier = (
    raw: string,
    label: string
  ): { ok: true; value: number | null } | { ok: false; error: string } => {
    const trimmed = raw.trim()
    if (trimmed === "") return { ok: true, value: null }
    const parsed = Number.parseInt(trimmed, 10)
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { ok: false, error: `${label} must be a whole non-negative number.` }
    }
    if (parsed !== 0 && parsed < MIN_RETAIL_PRICE_PKR) {
      return {
        ok: false,
        error: `${label} must be empty (N/A), 0 (On Request), or at least PKR 5,000.`,
      }
    }
    return { ok: true, value: parsed }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const keys = [
      ["sharingPkr", "Sharing"],
      ["quintPkr", "Quint"],
      ["quadPkr", "Quad"],
      ["triplePkr", "Triple"],
      ["doublePkr", "Double"],
      ["cwbPkr", "Child Without Bed"],
      ["infantPkr", "Infant"],
    ] as const

    const parsedValues: Record<string, number | null> = {}
    for (const [key, label] of keys) {
      const res = parseTier(tiers[key], label)
      if (!res.ok) {
        setError(res.error)
        return
      }
      parsedValues[key] = res.value
    }

    setSaving(true)
    try {
      const res = await overridePackageOptionPricesAction({
        optionId: option.id,
        lockRetailPrices,
        sharingPkr: parsedValues.sharingPkr,
        quintPkr: parsedValues.quintPkr,
        quadPkr: parsedValues.quadPkr,
        triplePkr: parsedValues.triplePkr,
        doublePkr: parsedValues.doublePkr,
        cwbPkr: parsedValues.cwbPkr,
        infantPkr: parsedValues.infantPkr,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onSaved(res.data)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="text-xs text-muted-foreground">{option.title}</div>
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {(
            [
              ["sharingPkr", "Sharing PKR"],
              ["quintPkr", "Quint PKR"],
              ["quadPkr", "Quad PKR"],
              ["triplePkr", "Triple PKR"],
              ["doublePkr", "Double PKR"],
              ["cwbPkr", "CWB PKR"],
              ["infantPkr", "Infant PKR"],
            ] as const
          ).map(([fieldKey, label]) => (
            <Field key={fieldKey}>
              <FieldLabel htmlFor={`price-${fieldKey}`}>{label}</FieldLabel>
              <Input
                id={`price-${fieldKey}`}
                type="number"
                min={0}
                step={500}
                value={tiers[fieldKey]}
                onChange={(e) =>
                  setTiers((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                }
                placeholder="N/A"
                className="font-mono tabular-nums"
              />
            </Field>
          ))}
        </div>
        <FieldDescription>
          Enter 0 for On Request, leave blank for N/A, or enter at least PKR
          5,000.
        </FieldDescription>
        <Field
          orientation="horizontal"
          className="items-center justify-between rounded-lg border border-border px-3 py-2.5"
        >
          <div className="flex flex-col gap-0.5">
            <FieldLabel htmlFor="lock-retail-prices">
              Lock retail prices against sync overwrites
            </FieldLabel>
            <FieldDescription>
              Prevents automated vendor sync from replacing manual PKR tariffs.
            </FieldDescription>
          </div>
          <Switch
            id="lock-retail-prices"
            checked={lockRetailPrices}
            onCheckedChange={setLockRetailPrices}
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          Save Retail Prices
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// QUARANTINE REASON DIALOG BODY
// ==========================================

function QuarantineRateFormBody({
  cardKind,
  label,
  onConfirm,
  onClose,
}: {
  cardKind: "hotel" | "visa" | "transport"
  label: string
  onConfirm: (reason: string) => Promise<{ ok: true } | { ok: false; error: string }>
  onClose: () => void
}) {
  const [reason, setReason] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res = await onConfirm(reason.trim())
      if (!res.ok) {
        setError(res.error)
        return
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Quarantine this {cardKind} rate card ({label}) so automated quote math
        excludes it until reviewed.
      </p>
      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertTriangle aria-hidden="true" />
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="quarantine-reason">
            Quarantine reason (optional)
          </FieldLabel>
          <Textarea
            id="quarantine-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Suspected SAR/PKR currency mismatch or Ramadan spike"
            rows={3}
            maxLength={300}
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button
          type="submit"
          variant="destructive"
          disabled={saving}
          className="whitespace-nowrap"
        >
          {saving && <Spinner data-icon="inline-start" />}
          Confirm Quarantine
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// HOTEL RATE CARD DIALOG BODY (`RT-01`, `RT-18`)
// ==========================================

function HotelRateCardFormBody({
  initial,
  suppliers,
  hotels,
  onSaved,
  onClose,
}: {
  initial: RedactedHotelRateCardRow | null
  suppliers: NonNullable<D10RateCardsSnapshot["options"]["suppliers"]>
  hotels: D10RateCardsSnapshot["options"]["hotels"]
  onSaved: () => void
  onClose: () => void
}) {
  const [supplierId, setSupplierId] = React.useState(
    initial?.supplierId ?? suppliers[0]?.id ?? ""
  )
  const [city, setCity] = React.useState<"makkah" | "madinah">(
    initial?.city ?? "makkah"
  )
  const [propertyGuarantee, setPropertyGuarantee] =
    React.useState<PropertyGuarantee>(initial?.propertyGuarantee ?? "exact")
  const [hotelId, setHotelId] = React.useState(initial?.hotelId ?? "")
  const [poolLabel, setPoolLabel] = React.useState(initial?.poolLabel ?? "")
  const [vendorRateRef, setVendorRateRef] = React.useState(
    initial?.vendorRateRef ?? ""
  )
  const [vendorRoomLabel, setVendorRoomLabel] = React.useState(
    initial?.vendorRoomLabel ?? ""
  )
  const [roomKind, setRoomKind] = React.useState<HotelRoomKind>(
    initial?.roomKind ?? "private_room"
  )
  const [minOccupancy, setMinOccupancy] = React.useState(
    String(initial?.minOccupancy ?? 2)
  )
  const [maxOccupancy, setMaxOccupancy] = React.useState(
    String(initial?.maxOccupancy ?? 4)
  )
  const [pricingBasis, setPricingBasis] = React.useState<HotelPricingBasis>(
    initial?.pricingBasis ?? "per_room_night"
  )
  const [mealPlan, setMealPlan] = React.useState<
    "room_only" | "breakfast" | "half_board" | "full_board"
  >(initial?.mealPlan ?? "room_only")
  const [currency, setCurrency] = React.useState<RateCurrency>(
    initial?.currency ?? "SAR"
  )
  const [vendorPayableAmount, setVendorPayableAmount] = React.useState(
    initial?.vendorPayableAmount !== undefined
      ? String(initial.vendorPayableAmount)
      : ""
  )
  const [taxMode, setTaxMode] = React.useState<HotelTaxMode>(
    initial?.taxMode ?? "inclusive"
  )
  const [taxMultiplier, setTaxMultiplier] = React.useState(
    String(initial?.taxMultiplier ?? 1)
  )
  const [vendorRoePkrPerSar, setVendorRoePkrPerSar] = React.useState(
    initial?.vendorRoePkrPerSar !== null &&
      initial?.vendorRoePkrPerSar !== undefined
      ? String(initial.vendorRoePkrPerSar)
      : ""
  )
  const [dateScope, setDateScope] = React.useState<DateScope>(
    initial?.dateScope ?? "dated_slab"
  )
  const [validFrom, setValidFrom] = React.useState(initial?.validFrom ?? "")
  const [validUntil, setValidUntil] = React.useState(initial?.validUntil ?? "")
  const [isPeakOverride, setIsPeakOverride] = React.useState(
    initial?.isPeakOverride ?? false
  )
  const [hygieneStatus, setHygieneStatus] = React.useState<HygieneStatus>(
    initial?.hygieneStatus ?? "active"
  )
  const [error, setError] = React.useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>(
    {}
  )
  const [saving, setSaving] = React.useState(false)

  const cityHotels = React.useMemo(
    () => hotels.filter((h) => h.city === city),
    [hotels, city]
  )

  const handleTaxModeChange = (nextMode: HotelTaxMode) => {
    setTaxMode(nextMode)
    setTaxMultiplier(
      nextMode === "exclusive_ksa_vat_muni"
        ? String(KSA_TAX_DEFAULT_MULTIPLIER)
        : "1"
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})
    const payable = Number(vendorPayableAmount)
    if (!Number.isFinite(payable) || payable <= 0) {
      setError("Enter a positive payable rate amount.")
      return
    }
    setSaving(true)
    try {
      const res = await upsertHotelRateCardAction({
        ...(initial?.id ? { id: initial.id } : {}),
        supplierId,
        city,
        propertyGuarantee,
        hotelId: propertyGuarantee === "exact" ? hotelId || null : null,
        poolLabel:
          propertyGuarantee === "or_similar_pool" ? poolLabel.trim() || null : null,
        vendorRateRef: vendorRateRef.trim(),
        vendorRoomLabel: vendorRoomLabel.trim() || null,
        roomKind,
        minOccupancy: Number.parseInt(minOccupancy, 10) || 1,
        maxOccupancy: Number.parseInt(maxOccupancy, 10) || 1,
        pricingBasis,
        mealPlan,
        currency,
        vendorPayableAmount: payable,
        taxMode,
        taxMultiplier: Number(taxMultiplier) || undefined,
        vendorRoePkrPerSar:
          currency === "SAR" && vendorRoePkrPerSar.trim()
            ? Number(vendorRoePkrPerSar)
            : null,
        dateScope,
        validFrom: dateScope === "dated_slab" ? validFrom || null : null,
        validUntil: dateScope === "dated_slab" ? validUntil || null : null,
        isPeakOverride,
        hygieneStatus,
      })
      if (!res.ok) {
        setError(res.error)
        if (res.fieldErrors) setFieldErrors({ ...res.fieldErrors })
        return
      }
      onSaved()
      onClose()
    } finally {
      setSaving(false)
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
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>Supplier</FieldLabel>
            <Select
              value={supplierId}
              onValueChange={(v) => setSupplierId(v ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select supplier">
                  {suppliers.find((s) => s.id === supplierId)?.name ??
                    "Select supplier"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="hrc-ref">Vendor rate ref</FieldLabel>
            <Input
              id="hrc-ref"
              value={vendorRateRef}
              onChange={(e) => setVendorRateRef(e.target.value)}
              placeholder="e.g. SAER-MAK-SWISS-QUAD"
              className="font-mono"
              required
            />
          </Field>
          <Field>
            <FieldLabel>City</FieldLabel>
            <Select
              value={city}
              onValueChange={(v) => {
                const nextCity = v === "madinah" ? "madinah" : "makkah"
                setCity(nextCity)
                setHotelId("")
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{city === "madinah" ? "Madinah" : "Makkah"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="makkah">Makkah</SelectItem>
                  <SelectItem value="madinah">Madinah</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Property guarantee (RT-01)</FieldLabel>
            <Select
              value={propertyGuarantee}
              onValueChange={(v) =>
                setPropertyGuarantee(
                  v === "or_similar_pool" ? "or_similar_pool" : "exact"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {propertyGuarantee === "or_similar_pool"
                    ? "Or-Similar Pool"
                    : "Exact Hotel"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="exact">Exact Hotel</SelectItem>
                  <SelectItem value="or_similar_pool">
                    Or-Similar Pool
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        {propertyGuarantee === "exact" ? (
          <Field data-invalid={Boolean(fieldErrors.hotelId)}>
            <FieldLabel>Canonical hotel</FieldLabel>
            <Select value={hotelId} onValueChange={(v) => setHotelId(v ?? "")}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose canonical hotel">
                  {cityHotels.find((h) => h.id === hotelId)?.name ??
                    "Choose canonical hotel"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {cityHotels.map((h) => (
                    <SelectItem key={h.id} value={h.id}>
                      {h.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {fieldErrors.hotelId && (
              <FieldError>{fieldErrors.hotelId[0]}</FieldError>
            )}
          </Field>
        ) : (
          <Field data-invalid={Boolean(fieldErrors.poolLabel)}>
            <FieldLabel htmlFor="hrc-pool-label">Pool label</FieldLabel>
            <Input
              id="hrc-pool-label"
              value={poolLabel}
              onChange={(e) => setPoolLabel(e.target.value)}
              placeholder="e.g. Makkah 3-Star Shuttle Pool (1.5 km)"
            />
            {fieldErrors.poolLabel && (
              <FieldError>{fieldErrors.poolLabel[0]}</FieldError>
            )}
          </Field>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Room kind</FieldLabel>
            <Select
              value={roomKind}
              onValueChange={(v) =>
                setRoomKind(v === "sharing_bed" ? "sharing_bed" : "private_room")
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {roomKind === "sharing_bed" ? "Sharing Bed" : "Private Room"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="private_room">Private Room</SelectItem>
                  <SelectItem value="sharing_bed">Sharing Bed</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Pricing basis</FieldLabel>
            <Select
              value={pricingBasis}
              onValueChange={(v) =>
                setPricingBasis(
                  v === "per_bed_night" ? "per_bed_night" : "per_room_night"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {pricingBasis === "per_bed_night"
                    ? "Per Bed / Night"
                    : "Per Room / Night"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="per_room_night">Per Room / Night</SelectItem>
                  <SelectItem value="per_bed_night">Per Bed / Night</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Meal plan</FieldLabel>
            <Select
              value={mealPlan}
              onValueChange={(v) => {
                if (
                  v === "room_only" ||
                  v === "breakfast" ||
                  v === "half_board" ||
                  v === "full_board"
                ) {
                  setMealPlan(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{formatMealPlan(mealPlan)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="room_only">Room Only</SelectItem>
                  <SelectItem value="breakfast">Breakfast</SelectItem>
                  <SelectItem value="half_board">Half Board</SelectItem>
                  <SelectItem value="full_board">Full Board</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field>
            <FieldLabel htmlFor="hrc-min-occ">Min occ</FieldLabel>
            <Input
              id="hrc-min-occ"
              type="number"
              min={1}
              max={8}
              value={minOccupancy}
              onChange={(e) => setMinOccupancy(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="hrc-max-occ">Max occ</FieldLabel>
            <Input
              id="hrc-max-occ"
              type="number"
              min={1}
              max={8}
              value={maxOccupancy}
              onChange={(e) => setMaxOccupancy(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel>Currency</FieldLabel>
            <Select
              value={currency}
              onValueChange={(v) => setCurrency(v === "PKR" ? "PKR" : "SAR")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{currency}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="SAR">SAR</SelectItem>
                  <SelectItem value="PKR">PKR</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="hrc-payable">Payable</FieldLabel>
            <Input
              id="hrc-payable"
              type="number"
              step="0.01"
              min="0.01"
              value={vendorPayableAmount}
              onChange={(e) => setVendorPayableAmount(e.target.value)}
              className="font-mono tabular-nums"
              required
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Tax mode (RT-18)</FieldLabel>
            <Select
              value={taxMode}
              onValueChange={(v) =>
                handleTaxModeChange(
                  v === "exclusive_ksa_vat_muni"
                    ? "exclusive_ksa_vat_muni"
                    : "inclusive"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {taxMode === "exclusive_ksa_vat_muni"
                    ? "Excl. VAT + Muni (1.2075×)"
                    : "Inclusive"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="inclusive">Inclusive</SelectItem>
                  <SelectItem value="exclusive_ksa_vat_muni">
                    Excl. VAT + Muni (1.2075×)
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="hrc-mult">Tax multiplier</FieldLabel>
            <Input
              id="hrc-mult"
              type="number"
              step="0.0001"
              min="1"
              value={taxMultiplier}
              onChange={(e) => setTaxMultiplier(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          {currency === "SAR" && (
            <Field>
              <FieldLabel htmlFor="hrc-roe">Vendor ROE (PKR/SAR)</FieldLabel>
              <Input
                id="hrc-roe"
                type="number"
                step="0.01"
                value={vendorRoePkrPerSar}
                onChange={(e) => setVendorRoePkrPerSar(e.target.value)}
                placeholder="Agency default"
                className="font-mono tabular-nums"
              />
            </Field>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Date scope</FieldLabel>
            <Select
              value={dateScope}
              onValueChange={(v) =>
                setDateScope(
                  v === "unbounded_base" ? "unbounded_base" : "dated_slab"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {dateScope === "unbounded_base"
                    ? "Unbounded Base"
                    : "Dated Slab"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="dated_slab">Dated Slab</SelectItem>
                  <SelectItem value="unbounded_base">Unbounded Base</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {dateScope === "dated_slab" && (
            <>
              <Field data-invalid={Boolean(fieldErrors.validFrom)}>
                <FieldLabel htmlFor="hrc-from">Valid from</FieldLabel>
                <Input
                  id="hrc-from"
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                />
              </Field>
              <Field data-invalid={Boolean(fieldErrors.validUntil)}>
                <FieldLabel htmlFor="hrc-until">Valid until</FieldLabel>
                <Input
                  id="hrc-until"
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
              </Field>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="hrc-room-label">
              Vendor room label (optional)
            </FieldLabel>
            <Input
              id="hrc-room-label"
              value={vendorRoomLabel}
              onChange={(e) => setVendorRoomLabel(e.target.value)}
              placeholder="e.g. Quad Haram View"
            />
          </Field>
          <Field>
            <FieldLabel>Hygiene status</FieldLabel>
            <Select
              value={hygieneStatus}
              onValueChange={(v) => {
                if (v === "active" || v === "quarantined" || v === "ignored") {
                  setHygieneStatus(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{hygieneStatus}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="quarantined">Quarantined</SelectItem>
                  <SelectItem value="ignored">Ignored</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <Field
          orientation="horizontal"
          className="items-center justify-between rounded-lg border border-border px-3 py-2"
        >
          <FieldLabel htmlFor="hrc-peak">
            Ramadan / Peak season override
          </FieldLabel>
          <Switch
            id="hrc-peak"
            checked={isPeakOverride}
            onCheckedChange={setIsPeakOverride}
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          {initial ? "Update Hotel Rate" : "Add Hotel Rate"}
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// VISA RATE CARD DIALOG BODY
// ==========================================

function VisaRateCardFormBody({
  initial,
  suppliers,
  onSaved,
  onClose,
}: {
  initial: RedactedVisaRateCardRow | null
  suppliers: NonNullable<D10RateCardsSnapshot["options"]["suppliers"]>
  onSaved: () => void
  onClose: () => void
}) {
  const [supplierId, setSupplierId] = React.useState(
    initial?.supplierId ?? suppliers[0]?.id ?? ""
  )
  const [vendorRateRef, setVendorRateRef] = React.useState(
    initial?.vendorRateRef ?? ""
  )
  const [visaBundleType, setVisaBundleType] = React.useState<VisaBundleType>(
    initial?.visaBundleType ?? "visa_only"
  )
  const [durationBand, setDurationBand] = React.useState<VisaDurationBand>(
    initial?.durationBand ?? "short_term_30d"
  )
  const [currency, setCurrency] = React.useState<RateCurrency>(
    initial?.currency ?? "SAR"
  )
  const [adultPayable, setAdultPayable] = React.useState(
    initial?.adultPayable !== undefined ? String(initial.adultPayable) : ""
  )
  const [childPayable, setChildPayable] = React.useState(
    initial?.childPayable !== null && initial?.childPayable !== undefined
      ? String(initial.childPayable)
      : ""
  )
  const [infantPayable, setInfantPayable] = React.useState(
    initial?.infantPayable !== null && initial?.infantPayable !== undefined
      ? String(initial.infantPayable)
      : ""
  )
  const [retailStandalonePkr, setRetailStandalonePkr] = React.useState(
    initial?.retailStandalonePkr !== null &&
      initial?.retailStandalonePkr !== undefined
      ? String(initial.retailStandalonePkr)
      : ""
  )
  const [vendorRoePkrPerSar, setVendorRoePkrPerSar] = React.useState(
    initial?.vendorRoePkrPerSar !== null &&
      initial?.vendorRoePkrPerSar !== undefined
      ? String(initial.vendorRoePkrPerSar)
      : ""
  )
  const [dateScope, setDateScope] = React.useState<DateScope>(
    initial?.dateScope ?? "unbounded_base"
  )
  const [validFrom, setValidFrom] = React.useState(initial?.validFrom ?? "")
  const [validUntil, setValidUntil] = React.useState(initial?.validUntil ?? "")
  const [isPeakOverride, setIsPeakOverride] = React.useState(
    initial?.isPeakOverride ?? false
  )
  const [hygieneStatus, setHygieneStatus] = React.useState<HygieneStatus>(
    initial?.hygieneStatus ?? "active"
  )
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const adultVal = Number(adultPayable)
    if (!Number.isFinite(adultVal) || adultVal < 0) {
      setError("Enter a valid non-negative adult payable amount.")
      return
    }
    setSaving(true)
    try {
      const res = await upsertVisaRateCardAction({
        ...(initial?.id ? { id: initial.id } : {}),
        supplierId,
        vendorRateRef: vendorRateRef.trim(),
        visaBundleType,
        durationBand,
        currency,
        adultPayable: adultVal,
        childPayable: childPayable.trim() ? Number(childPayable) : null,
        infantPayable: infantPayable.trim() ? Number(infantPayable) : null,
        vendorRoePkrPerSar:
          currency === "SAR" && vendorRoePkrPerSar.trim()
            ? Number(vendorRoePkrPerSar)
            : null,
        retailStandalonePkr: retailStandalonePkr.trim()
          ? Number.parseInt(retailStandalonePkr, 10)
          : null,
        dateScope,
        validFrom: dateScope === "dated_slab" ? validFrom || null : null,
        validUntil: dateScope === "dated_slab" ? validUntil || null : null,
        isPeakOverride,
        hygieneStatus,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onSaved()
      onClose()
    } finally {
      setSaving(false)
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
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>Supplier</FieldLabel>
            <Select
              value={supplierId}
              onValueChange={(v) => setSupplierId(v ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {suppliers.find((s) => s.id === supplierId)?.name ??
                    "Select supplier"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="vrc-ref">Vendor rate ref</FieldLabel>
            <Input
              id="vrc-ref"
              value={vendorRateRef}
              onChange={(e) => setVendorRateRef(e.target.value)}
              placeholder="e.g. TFC-VISA-30D"
              className="font-mono"
              required
            />
          </Field>
          <Field>
            <FieldLabel>Bundle type</FieldLabel>
            <Select
              value={visaBundleType}
              onValueChange={(v) => {
                if (
                  v === "visa_only" ||
                  v === "visa_with_transport" ||
                  v === "visa_with_accommodation"
                ) {
                  setVisaBundleType(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{formatVisaBundle(visaBundleType)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="visa_only">Visa Only</SelectItem>
                  <SelectItem value="visa_with_transport">
                    Visa + Transport
                  </SelectItem>
                  <SelectItem value="visa_with_accommodation">
                    Visa + Accommodation
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Duration band</FieldLabel>
            <Select
              value={durationBand}
              onValueChange={(v) => {
                if (
                  v === "short_term_30d" ||
                  v === "long_term_90d" ||
                  v === "masar_10d" ||
                  v === "masar_15d" ||
                  v === "masar_21d" ||
                  v === "masar_28d"
                ) {
                  setDurationBand(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{formatDurationBand(durationBand)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="short_term_30d">Short Term (30d)</SelectItem>
                  <SelectItem value="long_term_90d">Long Term (90d)</SelectItem>
                  <SelectItem value="masar_10d">Masar 10d</SelectItem>
                  <SelectItem value="masar_15d">Masar 15d</SelectItem>
                  <SelectItem value="masar_21d">Masar 21d</SelectItem>
                  <SelectItem value="masar_28d">Masar 28d</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field>
            <FieldLabel>Currency</FieldLabel>
            <Select
              value={currency}
              onValueChange={(v) => setCurrency(v === "PKR" ? "PKR" : "SAR")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{currency}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="SAR">SAR</SelectItem>
                  <SelectItem value="PKR">PKR</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="vrc-adult">Adult payable</FieldLabel>
            <Input
              id="vrc-adult"
              type="number"
              step="0.01"
              min="0"
              value={adultPayable}
              onChange={(e) => setAdultPayable(e.target.value)}
              className="font-mono tabular-nums"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="vrc-child">Child payable</FieldLabel>
            <Input
              id="vrc-child"
              type="number"
              step="0.01"
              min="0"
              value={childPayable}
              onChange={(e) => setChildPayable(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="vrc-infant">Infant payable</FieldLabel>
            <Input
              id="vrc-infant"
              type="number"
              step="0.01"
              min="0"
              value={infantPayable}
              onChange={(e) => setInfantPayable(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
        </div>
        <FieldDescription>
          Typo cap on Active cards: SAR 2,500 or PKR 200,000 max per person.
        </FieldDescription>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="vrc-retail">
              Standalone retail (PKR)
            </FieldLabel>
            <Input
              id="vrc-retail"
              type="number"
              min="0"
              value={retailStandalonePkr}
              onChange={(e) => setRetailStandalonePkr(e.target.value)}
              className="font-mono tabular-nums"
            />
          </Field>
          {currency === "SAR" && (
            <Field>
              <FieldLabel htmlFor="vrc-roe">Vendor ROE (PKR/SAR)</FieldLabel>
              <Input
                id="vrc-roe"
                type="number"
                step="0.01"
                value={vendorRoePkrPerSar}
                onChange={(e) => setVendorRoePkrPerSar(e.target.value)}
                className="font-mono tabular-nums"
              />
            </Field>
          )}
          <Field>
            <FieldLabel>Hygiene status</FieldLabel>
            <Select
              value={hygieneStatus}
              onValueChange={(v) => {
                if (v === "active" || v === "quarantined" || v === "ignored") {
                  setHygieneStatus(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{hygieneStatus}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="quarantined">Quarantined</SelectItem>
                  <SelectItem value="ignored">Ignored</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Date scope</FieldLabel>
            <Select
              value={dateScope}
              onValueChange={(v) =>
                setDateScope(
                  v === "unbounded_base" ? "unbounded_base" : "dated_slab"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {dateScope === "unbounded_base"
                    ? "Unbounded Base"
                    : "Dated Slab"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="unbounded_base">Unbounded Base</SelectItem>
                  <SelectItem value="dated_slab">Dated Slab</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {dateScope === "dated_slab" && (
            <>
              <Field>
                <FieldLabel htmlFor="vrc-from">Valid from</FieldLabel>
                <Input
                  id="vrc-from"
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="vrc-until">Valid until</FieldLabel>
                <Input
                  id="vrc-until"
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
              </Field>
            </>
          )}
        </div>

        <Field
          orientation="horizontal"
          className="items-center justify-between rounded-lg border border-border px-3 py-2"
        >
          <FieldLabel htmlFor="vrc-peak">
            Ramadan / Peak season override
          </FieldLabel>
          <Switch
            id="vrc-peak"
            checked={isPeakOverride}
            onCheckedChange={setIsPeakOverride}
          />
        </Field>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          {initial ? "Update Visa Rate" : "Add Visa Rate"}
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// TRANSPORT RATE CARD DIALOG BODY
// ==========================================

function TransportRateCardFormBody({
  initial,
  suppliers,
  vehicles,
  sectors,
  onSaved,
  onClose,
}: {
  initial: RedactedTransportRateCardRow | null
  suppliers: NonNullable<D10RateCardsSnapshot["options"]["suppliers"]>
  vehicles: D10RateCardsSnapshot["options"]["vehicles"]
  sectors: D10RateCardsSnapshot["options"]["sectors"]
  onSaved: () => void
  onClose: () => void
}) {
  const [supplierId, setSupplierId] = React.useState(
    initial?.supplierId ?? suppliers[0]?.id ?? ""
  )
  const [vendorRateRef, setVendorRateRef] = React.useState(
    initial?.vendorRateRef ?? ""
  )
  const [sectorId, setSectorId] = React.useState(initial?.sectorId ?? "")
  const [serviceKind, setServiceKind] = React.useState<TransportServiceKind>(
    initial?.serviceKind ?? "point_to_point"
  )
  const [routeCode, setRouteCode] = React.useState(initial?.routeCode ?? "")
  const [routeLabel, setRouteLabel] = React.useState(initial?.routeLabel ?? "")
  const [originCity, setOriginCity] = React.useState(initial?.originCity ?? "")
  const [destinationCity, setDestinationCity] = React.useState(
    initial?.destinationCity ?? ""
  )
  const [isDirected, setIsDirected] = React.useState(initial?.isDirected ?? true)
  const [vehicleId, setVehicleId] = React.useState(
    initial?.vehicleId ?? vehicles[0]?.id ?? ""
  )
  const [bookingMode, setBookingMode] = React.useState<TransportRateBookingMode>(
    initial?.bookingMode ?? "private_vehicle"
  )
  const [currency, setCurrency] = React.useState<RateCurrency>(
    initial?.currency ?? "SAR"
  )
  const [vendorPayableAmount, setVendorPayableAmount] = React.useState(
    initial?.vendorPayableAmount !== undefined
      ? String(initial.vendorPayableAmount)
      : ""
  )
  const [vendorRoePkrPerSar, setVendorRoePkrPerSar] = React.useState(
    initial?.vendorRoePkrPerSar !== null &&
      initial?.vendorRoePkrPerSar !== undefined
      ? String(initial.vendorRoePkrPerSar)
      : ""
  )
  const [dateScope, setDateScope] = React.useState<DateScope>(
    initial?.dateScope ?? "unbounded_base"
  )
  const [validFrom, setValidFrom] = React.useState(initial?.validFrom ?? "")
  const [validUntil, setValidUntil] = React.useState(initial?.validUntil ?? "")
  const [isPeakOverride, setIsPeakOverride] = React.useState(
    initial?.isPeakOverride ?? false
  )
  const [hygieneStatus, setHygieneStatus] = React.useState<HygieneStatus>(
    initial?.hygieneStatus ?? "active"
  )
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const payable = Number(vendorPayableAmount)
    if (!Number.isFinite(payable) || payable <= 0) {
      setError("Enter a positive payable rate amount.")
      return
    }
    setSaving(true)
    try {
      const res = await upsertTransportRateCardAction({
        ...(initial?.id ? { id: initial.id } : {}),
        supplierId,
        vendorRateRef: vendorRateRef.trim(),
        sectorId: sectorId || null,
        serviceKind,
        routeCode: routeCode.trim() || null,
        routeLabel: routeLabel.trim(),
        originCity: originCity.trim() || null,
        destinationCity: destinationCity.trim() || null,
        isDirected,
        vehicleId,
        bookingMode,
        currency,
        vendorPayableAmount: payable,
        vendorRoePkrPerSar:
          currency === "SAR" && vendorRoePkrPerSar.trim()
            ? Number(vendorRoePkrPerSar)
            : null,
        dateScope,
        validFrom: dateScope === "dated_slab" ? validFrom || null : null,
        validUntil: dateScope === "dated_slab" ? validUntil || null : null,
        isPeakOverride,
        hygieneStatus,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      onSaved()
      onClose()
    } finally {
      setSaving(false)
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
          <AlertDescription className="text-status-danger">
            {error}
          </AlertDescription>
        </Alert>
      )}
      <FieldGroup>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel>Supplier</FieldLabel>
            <Select
              value={supplierId}
              onValueChange={(v) => setSupplierId(v ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {suppliers.find((s) => s.id === supplierId)?.name ??
                    "Select supplier"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="trc-ref">Vendor rate ref</FieldLabel>
            <Input
              id="trc-ref"
              value={vendorRateRef}
              onChange={(e) => setVendorRateRef(e.target.value)}
              placeholder="e.g. JIN-JED-MAK-HYACE"
              className="font-mono"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="trc-label">Route label</FieldLabel>
            <Input
              id="trc-label"
              value={routeLabel}
              onChange={(e) => setRouteLabel(e.target.value)}
              placeholder="Jeddah Airport to Makkah Hotel"
              required
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="trc-code">Route code (optional)</FieldLabel>
            <Input
              id="trc-code"
              value={routeCode}
              onChange={(e) => setRouteCode(e.target.value)}
              placeholder="JED-MAK"
              className="font-mono"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Vehicle</FieldLabel>
            <Select
              value={vehicleId}
              onValueChange={(v) => setVehicleId(v ?? "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {vehicles.find((v) => v.id === vehicleId)?.name ??
                    "Select vehicle"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {vehicles.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Service kind</FieldLabel>
            <Select
              value={serviceKind}
              onValueChange={(v) => {
                if (
                  v === "point_to_point" ||
                  v === "roundtrip_circuit" ||
                  v === "ziyarat_tour" ||
                  v === "via_detour"
                ) {
                  setServiceKind(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{formatServiceKind(serviceKind)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="point_to_point">Point to Point</SelectItem>
                  <SelectItem value="roundtrip_circuit">
                    Roundtrip Circuit
                  </SelectItem>
                  <SelectItem value="ziyarat_tour">Ziyarat Tour</SelectItem>
                  <SelectItem value="via_detour">Via Detour</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Booking mode</FieldLabel>
            <Select
              value={bookingMode}
              onValueChange={(v) =>
                setBookingMode(
                  v === "shared_per_pax" ? "shared_per_pax" : "private_vehicle"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {bookingMode === "shared_per_pax"
                    ? "Shared / Pax"
                    : "Private Vehicle"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="private_vehicle">
                    Private Vehicle
                  </SelectItem>
                  <SelectItem value="shared_per_pax">Shared / Pax</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Catalog sector (optional)</FieldLabel>
            <Select
              value={sectorId || "__none__"}
              onValueChange={(v) => setSectorId(v === "__none__" ? "" : (v ?? ""))}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {sectorId
                    ? (sectors.find((s) => s.id === sectorId)?.label ?? sectorId)
                    : "Unlinked"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="__none__">Unlinked</SelectItem>
                  {sectors.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="trc-origin">Origin city</FieldLabel>
            <Input
              id="trc-origin"
              value={originCity}
              onChange={(e) => setOriginCity(e.target.value)}
              placeholder="Jeddah"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="trc-dest">Destination city</FieldLabel>
            <Input
              id="trc-dest"
              value={destinationCity}
              onChange={(e) => setDestinationCity(e.target.value)}
              placeholder="Makkah"
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field>
            <FieldLabel>Currency</FieldLabel>
            <Select
              value={currency}
              onValueChange={(v) => setCurrency(v === "PKR" ? "PKR" : "SAR")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{currency}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="SAR">SAR</SelectItem>
                  <SelectItem value="PKR">PKR</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="trc-payable">Payable</FieldLabel>
            <Input
              id="trc-payable"
              type="number"
              step="0.01"
              min="0.01"
              value={vendorPayableAmount}
              onChange={(e) => setVendorPayableAmount(e.target.value)}
              className="font-mono tabular-nums"
              required
            />
          </Field>
          {currency === "SAR" && (
            <Field>
              <FieldLabel htmlFor="trc-roe">ROE (PKR/SAR)</FieldLabel>
              <Input
                id="trc-roe"
                type="number"
                step="0.01"
                value={vendorRoePkrPerSar}
                onChange={(e) => setVendorRoePkrPerSar(e.target.value)}
                className="font-mono tabular-nums"
              />
            </Field>
          )}
          <Field>
            <FieldLabel>Hygiene</FieldLabel>
            <Select
              value={hygieneStatus}
              onValueChange={(v) => {
                if (v === "active" || v === "quarantined" || v === "ignored") {
                  setHygieneStatus(v)
                }
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>{hygieneStatus}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="quarantined">Quarantined</SelectItem>
                  <SelectItem value="ignored">Ignored</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field>
            <FieldLabel>Date scope</FieldLabel>
            <Select
              value={dateScope}
              onValueChange={(v) =>
                setDateScope(
                  v === "unbounded_base" ? "unbounded_base" : "dated_slab"
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {dateScope === "unbounded_base"
                    ? "Unbounded Base"
                    : "Dated Slab"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="unbounded_base">Unbounded Base</SelectItem>
                  <SelectItem value="dated_slab">Dated Slab</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {dateScope === "dated_slab" && (
            <>
              <Field>
                <FieldLabel htmlFor="trc-from">Valid from</FieldLabel>
                <Input
                  id="trc-from"
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="trc-until">Valid until</FieldLabel>
                <Input
                  id="trc-until"
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
              </Field>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            orientation="horizontal"
            className="items-center justify-between rounded-lg border border-border px-3 py-2"
          >
            <FieldLabel htmlFor="trc-directed">Directed route</FieldLabel>
            <Switch
              id="trc-directed"
              checked={isDirected}
              onCheckedChange={setIsDirected}
            />
          </Field>
          <Field
            orientation="horizontal"
            className="items-center justify-between rounded-lg border border-border px-3 py-2"
          >
            <FieldLabel htmlFor="trc-peak">Peak override</FieldLabel>
            <Switch
              id="trc-peak"
              checked={isPeakOverride}
              onCheckedChange={setIsPeakOverride}
            />
          </Field>
        </div>
      </FieldGroup>
      <DialogFooter>
        <DialogClose
          render={
            <Button type="button" variant="outline" className="whitespace-nowrap">
              Cancel
            </Button>
          }
        />
        <Button type="submit" disabled={saving} className="whitespace-nowrap">
          {saving && <Spinner data-icon="inline-start" />}
          {initial ? "Update Transport Rate" : "Add Transport Rate"}
        </Button>
      </DialogFooter>
    </form>
  )
}

// ==========================================
// MAIN GROUPED INVENTORY WORKSPACE COMPONENT
// ==========================================

export function InventoryWorkspaceClient({
  isSuperAdmin,
  initialTab,
  initialNowMs,
  initialFilters,
  inventory,
  ticketsData,
  rateCards,
  gateways,
}: InventoryWorkspaceClientProps) {
  const router = useRouter()
  const pathname = usePathname()
  const { showWholesale } = useClientSafeMode()

  const [activeTab, setActiveTab] = React.useState<InventoryTabKey>(initialTab)
  const [banner, setBanner] = React.useState<{
    kind: "success" | "error"
    text: string
  } | null>(null)

  // Flight-group filter inputs (server-driven via URL params)
  const [searchInput, setSearchInput] = React.useState(initialFilters.search)
  const [modeFilter, setModeFilter] = React.useState<UmrahPackageMode | "all">(
    initialFilters.packageMode
  )
  const [gatewayFilter, setGatewayFilter] = React.useState(
    initialFilters.gatewayId
  )

  // Lazy expansion state for flight-group children (`UX-RT-04`)
  const [expandedGroupIds, setExpandedGroupIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [optionsByGroupId, setOptionsByGroupId] = React.useState<
    Record<string, RedactedPackageOptionRow[]>
  >({})
  const [loadingGroupIds, setLoadingGroupIds] = React.useState<Set<string>>(
    () => new Set()
  )
  const [groupLoadErrors, setGroupLoadErrors] = React.useState<
    Record<string, string>
  >({})

  // Multi-select package option checkboxes for Poster Studio
  const [selectedOptionIds, setSelectedOptionIds] = React.useState<string[]>([])

  // Mutation busy state
  const [busyOptionId, setBusyOptionId] = React.useState<string | null>(null)
  const [busyTicketId, setBusyTicketId] = React.useState<string | null>(null)
  const [busyRateCardId, setBusyRateCardId] = React.useState<string | null>(null)

  // Group tickets client state & filters
  const [ticketCategoryFilter, setTicketCategoryFilter] = React.useState<
    GroupTicketCategory | "all"
  >("all")
  const [ticketSearch, setTicketSearch] = React.useState("")
  const [ticketsOverride, setTicketsOverride] = React.useState<
    Record<string, Partial<RedactedGroupTicketRow>>
  >({})

  // D-10 Rate cards sub-filter
  const [rateSubFilter, setRateSubFilter] =
    React.useState<RateSubFilterKey>("hotels")

  // Dialog states (unkeyed <Dialog> wrapper + keyed inner *FormBody)
  const [flashDealTarget, setFlashDealTarget] = React.useState<
    | {
        kind: "option"
        flightGroupId: string
        option: RedactedPackageOptionRow
      }
    | {
        kind: "ticket"
        ticket: RedactedGroupTicketRow
      }
    | null
  >(null)
  const [flashDealOpen, setFlashDealOpen] = React.useState(false)
  const [flashDealSession, setFlashDealSession] = React.useState(0)

  const [editPriceOption, setEditPriceOption] =
    React.useState<RedactedPackageOptionRow | null>(null)
  const [editPriceOpen, setEditPriceOpen] = React.useState(false)
  const [editPriceSession, setEditPriceSession] = React.useState(0)

  const [quarantineTarget, setQuarantineTarget] = React.useState<{
    cardKind: "hotel" | "visa" | "transport"
    cardId: string
    label: string
  } | null>(null)
  const [quarantineOpen, setQuarantineOpen] = React.useState(false)
  const [quarantineSession, setQuarantineSession] = React.useState(0)

  const [hotelDialogOpen, setHotelDialogOpen] = React.useState(false)
  const [hotelDialogInitial, setHotelDialogInitial] =
    React.useState<RedactedHotelRateCardRow | null>(null)
  const [hotelDialogSession, setHotelDialogSession] = React.useState(0)

  const [visaDialogOpen, setVisaDialogOpen] = React.useState(false)
  const [visaDialogInitial, setVisaDialogInitial] =
    React.useState<RedactedVisaRateCardRow | null>(null)
  const [visaDialogSession, setVisaDialogSession] = React.useState(0)

  const [transportDialogOpen, setTransportDialogOpen] = React.useState(false)
  const [transportDialogInitial, setTransportDialogInitial] =
    React.useState<RedactedTransportRateCardRow | null>(null)
  const [transportDialogSession, setTransportDialogSession] = React.useState(0)

  const supplierOptions = rateCards.options.suppliers ?? []

  const navigateWithFilters = (next: {
    tab?: InventoryTabKey
    page?: number
    mode?: UmrahPackageMode | "all"
    q?: string
    gatewayId?: string
  }) => {
    const params = new URLSearchParams()
    const targetTab = next.tab ?? activeTab
    if (targetTab !== "packages") params.set("tab", targetTab)
    const targetPage = next.page ?? 1
    if (targetPage > 1) params.set("page", String(targetPage))
    const targetMode = next.mode ?? modeFilter
    if (targetMode !== "all") params.set("mode", targetMode)
    const targetQ = (next.q ?? searchInput).trim()
    if (targetQ) params.set("q", targetQ)
    const targetGateway = next.gatewayId ?? gatewayFilter
    if (targetGateway !== "all") params.set("gatewayId", targetGateway)
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const handleTabChange = (value: string) => {
    const nextTab: InventoryTabKey =
      value === "tickets" || value === "rates" ? value : "packages"
    setActiveTab(nextTab)
    const params = new URLSearchParams()
    if (nextTab !== "packages") params.set("tab", nextTab)
    if (initialFilters.page > 1) params.set("page", String(initialFilters.page))
    if (modeFilter !== "all") params.set("mode", modeFilter)
    if (searchInput.trim()) params.set("q", searchInput.trim())
    if (gatewayFilter !== "all") params.set("gatewayId", gatewayFilter)
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  const fetchGroupOptions = async (groupId: string) => {
    setLoadingGroupIds((prev) => {
      const next = new Set(prev)
      next.add(groupId)
      return next
    })
    setGroupLoadErrors((prev) => {
      const next = { ...prev }
      delete next[groupId]
      return next
    })
    try {
      const res = await loadFlightGroupOptionsAction({ flightGroupId: groupId })
      if (!res.ok) {
        setGroupLoadErrors((prev) => ({ ...prev, [groupId]: res.error }))
        return
      }
      setOptionsByGroupId((prev) => ({ ...prev, [groupId]: res.data }))
    } catch {
      setGroupLoadErrors((prev) => ({
        ...prev,
        [groupId]: "Failed to load package options.",
      }))
    } finally {
      setLoadingGroupIds((prev) => {
        const next = new Set(prev)
        next.delete(groupId)
        return next
      })
    }
  }

  const toggleGroupExpand = (group: GroupedFlightGroupSummary) => {
    const isCurrentlyOpen = expandedGroupIds.has(group.id)
    setExpandedGroupIds((prev) => {
      const next = new Set(prev)
      if (isCurrentlyOpen) {
        next.delete(group.id)
      } else {
        next.add(group.id)
      }
      return next
    })
    if (!isCurrentlyOpen && !optionsByGroupId[group.id]) {
      void fetchGroupOptions(group.id)
    }
  }

  const toggleOptionSelection = (optionId: string) => {
    setSelectedOptionIds((prev) => {
      if (prev.includes(optionId)) {
        return prev.filter((id) => id !== optionId)
      }
      if (prev.length >= MAX_STUDIO_SELECTION) {
        return prev
      }
      return [...prev, optionId]
    })
  }

  const patchCachedOption = (
    flightGroupId: string,
    optionId: string,
    patch: Partial<RedactedPackageOptionRow>
  ) => {
    setOptionsByGroupId((prev) => {
      const existing = prev[flightGroupId]
      if (!existing) return prev
      return {
        ...prev,
        [flightGroupId]: existing.map((item) =>
          item.id === optionId ? { ...item, ...patch } : item
        ),
      }
    })
  }

  const handleToggleOptionPublish = async (
    flightGroupId: string,
    option: RedactedPackageOptionRow,
    nextPublished: boolean,
    nextFeatured?: boolean
  ) => {
    setBusyOptionId(option.id)
    setBanner(null)
    try {
      const res = await togglePackageOptionPublishAction({
        optionId: option.id,
        isPublished: nextPublished,
        ...(nextFeatured !== undefined ? { isFeatured: nextFeatured } : {}),
      })
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error })
        return
      }
      patchCachedOption(flightGroupId, option.id, {
        isPublished: res.data.isPublished,
        isFeatured: res.data.isFeatured,
      })
      setBanner({
        kind: "success",
        text: `Updated publish status for ${option.title}.`,
      })
      router.refresh()
    } finally {
      setBusyOptionId(null)
    }
  }

  const handleToggleTicketPublish = async (
    ticket: RedactedGroupTicketRow,
    nextPublished: boolean
  ) => {
    setBusyTicketId(ticket.id)
    setBanner(null)
    try {
      const res = await updateGroupTicketFlashDealAction({
        ticketId: ticket.id,
        isPublished: nextPublished,
      })
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error })
        return
      }
      setTicketsOverride((prev) => ({
        ...prev,
        [ticket.id]: {
          ...prev[ticket.id],
          isPublished: res.data.isPublished ?? nextPublished,
          isActive: res.data.isPublished ?? nextPublished,
        },
      }))
      setBanner({
        kind: "success",
        text: `Updated ticket ${ticket.ticketCode} visibility.`,
      })
      router.refresh()
    } finally {
      setBusyTicketId(null)
    }
  }

  const handleQuickHygieneChange = async (
    cardKind: "hotel" | "visa" | "transport",
    cardId: string,
    hygieneStatus: HygieneStatus,
    reason?: string
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    setBusyRateCardId(cardId)
    setBanner(null)
    try {
      const res = await setRateCardHygieneStatusAction({
        cardKind,
        cardId,
        hygieneStatus,
        ...(reason ? { quarantineReason: reason } : {}),
      })
      if (!res.ok) {
        setBanner({ kind: "error", text: res.error })
        return { ok: false, error: res.error }
      }
      setBanner({
        kind: "success",
        text: `Rate card moved to ${hygieneStatus}.`,
      })
      router.refresh()
      return { ok: true }
    } finally {
      setBusyRateCardId(null)
    }
  }

  // Derived ticket list with optimistic overrides & client filtering
  const visibleTickets = React.useMemo(() => {
    const q = ticketSearch.trim().toLowerCase()
    return ticketsData.tickets
      .map((t) => ({ ...t, ...ticketsOverride[t.id] }))
      .filter((t) => {
        if (
          ticketCategoryFilter !== "all" &&
          t.category !== ticketCategoryFilter
        ) {
          return false
        }
        if (!q) return true
        return (
          t.ticketCode.toLowerCase().includes(q) ||
          t.sector.toLowerCase().includes(q) ||
          t.airlineName.toLowerCase().includes(q) ||
          t.originCode.toLowerCase().includes(q) ||
          t.destinationCode.toLowerCase().includes(q) ||
          t.outboundFlightNumber.toLowerCase().includes(q)
        )
      })
  }, [ticketsData.tickets, ticketsOverride, ticketCategoryFilter, ticketSearch])

  const totalPages = Math.max(
    1,
    Math.ceil(inventory.totalGroups / inventory.pageSize)
  )

  const quarantinedHotelRows = React.useMemo(
    () => rateCards.hotels.filter((r) => r.hygieneStatus === "quarantined"),
    [rateCards.hotels]
  )
  const quarantinedVisaRows = React.useMemo(
    () => rateCards.visas.filter((r) => r.hygieneStatus === "quarantined"),
    [rateCards.visas]
  )
  const quarantinedTransportRows = React.useMemo(
    () => rateCards.transport.filter((r) => r.hygieneStatus === "quarantined"),
    [rateCards.transport]
  )

  return (
    <div className="flex flex-col gap-5 pb-20">
      {/* Page Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-foreground">
            Grouped Inventory and D-10 Rate Cards
          </h1>
          <p className="text-sm text-muted-foreground">
            Flight-group Umrah batches with lazy hotel expansion, standalone
            group air tickets, and unified D-10 rate cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            render={<Link href="/admin/catalog" />}
            nativeButton={false}
            className="whitespace-nowrap"
          >
            <Layers data-icon="inline-start" aria-hidden="true" />
            Canonical Catalog
          </Button>
          <Button
            size="sm"
            render={<Link href="/admin/inventory/studio" />}
            nativeButton={false}
            className="whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <ImageIcon data-icon="inline-start" aria-hidden="true" />
            Poster &amp; PDF Studio
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <Alert
          variant={banner.kind === "error" ? "destructive" : "default"}
          className={cn(
            banner.kind === "success"
              ? "border-status-success-border bg-status-success-bg text-status-success"
              : "border-status-danger-border bg-status-danger-bg text-status-danger"
          )}
        >
          {banner.kind === "success" ? (
            <CheckCircle2 aria-hidden="true" />
          ) : (
            <AlertTriangle aria-hidden="true" />
          )}
          <AlertDescription
            className={cn(
              "flex items-center justify-between gap-3",
              banner.kind === "success"
                ? "text-status-success"
                : "text-status-danger"
            )}
          >
            <span>{banner.text}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setBanner(null)}
              className="whitespace-nowrap"
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Primary Workspace Tabs */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 bg-muted p-1 sm:w-fit">
          <TabsTrigger value="packages" className="gap-1.5 px-3 py-1.5">
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>Umrah Packages (Flight-Group Grouped)</span>
            <Badge
              variant="outline"
              className="font-mono text-[11px] tabular-nums"
            >
              {inventory.totalGroups}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="tickets" className="gap-1.5 px-3 py-1.5">
            <Ticket className="size-3.5" aria-hidden="true" />
            <span>Group Tickets</span>
            <Badge
              variant="outline"
              className="font-mono text-[11px] tabular-nums"
            >
              {ticketsData.totalTickets}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="rates" className="gap-1.5 px-3 py-1.5">
            <Layers className="size-3.5" aria-hidden="true" />
            <span>D-10 Rate Cards</span>
            {rateCards.counts.totalQuarantined > 0 && (
              <Badge
                variant="outline"
                className="gap-1 border-status-warning-border bg-status-warning-bg text-[11px] text-status-warning"
              >
                <span className="font-mono tabular-nums">
                  {rateCards.counts.totalQuarantined}
                </span>
                <span>quarantined</span>
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: GROUPED UMRAH PACKAGES (`UX-RT-04`) */}
        <TabsContent value="packages" className="flex flex-col gap-4 pt-2">
          {/* Filter Bar */}
          <Card className="border border-border bg-card shadow-none">
            <CardContent className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  navigateWithFilters({
                    page: 1,
                    mode: modeFilter,
                    q: searchInput,
                    gatewayId: gatewayFilter,
                  })
                }}
                className="flex flex-col gap-3 lg:flex-row lg:items-end"
              >
                <div className="flex flex-1 flex-col gap-1.5">
                  <label
                    htmlFor="inv-search"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Search batch code, airline, or flight number
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      id="inv-search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="e.g. ART-SV, Saudia, SV-737, JED"
                      className="pl-8"
                    />
                  </div>
                </div>

                <div className="flex w-full flex-col gap-1.5 sm:w-44">
                  <label
                    htmlFor="inv-mode-filter"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Package mode
                  </label>
                  <Select
                    value={modeFilter}
                    onValueChange={(v) => {
                      const nextMode: UmrahPackageMode | "all" =
                        v === "with_flight" || v === "land_only" ? v : "all"
                      setModeFilter(nextMode)
                      navigateWithFilters({ page: 1, mode: nextMode })
                    }}
                  >
                    <SelectTrigger
                      id="inv-mode-filter"
                      aria-label="Package mode"
                      className="w-full"
                    >
                      <SelectValue>
                        {modeFilter === "with_flight"
                          ? "With Flight"
                          : modeFilter === "land_only"
                            ? "Land Only"
                            : "All Modes"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="all">All Modes</SelectItem>
                        <SelectItem value="with_flight">With Flight</SelectItem>
                        <SelectItem value="land_only">Land Only</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex w-full flex-col gap-1.5 sm:w-52">
                  <label
                    htmlFor="inv-gateway-filter"
                    className="text-xs font-medium text-muted-foreground"
                  >
                    Departure gateway
                  </label>
                  <Select
                    value={gatewayFilter}
                    onValueChange={(v) => {
                      const nextGw = v ?? "all"
                      setGatewayFilter(nextGw)
                      navigateWithFilters({ page: 1, gatewayId: nextGw })
                    }}
                  >
                    <SelectTrigger
                      id="inv-gateway-filter"
                      aria-label="Departure gateway"
                      className="w-full"
                    >
                      <SelectValue>
                        {gatewayFilter === "all"
                          ? "All Gateways"
                          : (() => {
                              const gw = gateways.find(
                                (g) => g.id === gatewayFilter
                              )
                              return gw
                                ? `${gw.cityName} (${gw.airportCode})`
                                : "Gateway"
                            })()}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="all">All Gateways</SelectItem>
                        {gateways.map((gw) => (
                          <SelectItem key={gw.id} value={gw.id}>
                            {gw.cityName} ({gw.airportCode})
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center gap-2">
                  <Button type="submit" size="sm" className="whitespace-nowrap">
                    Apply
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="whitespace-nowrap"
                    onClick={() => {
                      setSearchInput("")
                      setModeFilter("all")
                      setGatewayFilter("all")
                      navigateWithFilters({
                        page: 1,
                        mode: "all",
                        q: "",
                        gatewayId: "all",
                      })
                    }}
                  >
                    <RotateCcw data-icon="inline-start" aria-hidden="true" />
                    Reset
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Grouped Flight-Group Table */}
          <Card className="border border-border bg-card shadow-none">
            <CardHeader className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-0.5">
                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                  Flight-Group Departures
                </CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Expand any batch to load hotel combinations lazily and tick up
                  to 10 options for Poster Studio.
                </CardDescription>
              </div>
              <div className="text-xs text-muted-foreground">
                Page{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {inventory.page}
                </span>{" "}
                of{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {totalPages}
                </span>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {inventory.groups.length === 0 ? (
                <div className="p-10">
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Layers aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No flight groups matched</EmptyTitle>
                      <EmptyDescription>
                        Adjust the search query, gateway, or package mode filter
                        to view Umrah departures.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-border">
                  {inventory.groups.map((group) => {
                    const isExpanded = expandedGroupIds.has(group.id)
                    const isLoading = loadingGroupIds.has(group.id)
                    const loadedOptions = optionsByGroupId[group.id]
                    const loadError = groupLoadErrors[group.id]

                    return (
                      <div key={group.id} className="flex flex-col">
                        {/* Flight-Group Header Row */}
                        <div className="flex flex-col gap-3 px-4 py-3 hover:bg-muted/30 xl:flex-row xl:items-center xl:justify-between">
                          <div className="flex min-w-0 items-start gap-3 xl:items-center">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-expanded={isExpanded}
                              aria-label={
                                isExpanded
                                  ? `Collapse batch ${group.batchCode}`
                                  : `Expand batch ${group.batchCode}`
                              }
                              onClick={() => toggleGroupExpand(group)}
                              className="mt-0.5 shrink-0 xl:mt-0"
                            >
                              {isExpanded ? (
                                <ChevronDown aria-hidden="true" />
                              ) : (
                                <ChevronRight aria-hidden="true" />
                              )}
                            </Button>

                            <div className="flex min-w-0 flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                                  {group.batchCode}
                                </span>
                                <Badge variant="outline" className="text-[11px]">
                                  {group.packageMode === "land_only"
                                    ? "Land Only"
                                    : "With Flight"}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[11px]",
                                    getDepartureStatusBadgeClass(group.status)
                                  )}
                                >
                                  {group.status.replace(/_/g, " ")}
                                </Badge>
                                {group.flashDealCount > 0 && (
                                  <Badge
                                    variant="outline"
                                    className="gap-1 border-gold-border bg-accent text-[11px] text-gold-text"
                                  >
                                    <Flame className="size-3" aria-hidden="true" />
                                    {group.flashDealCount} flash
                                  </Badge>
                                )}
                                {showWholesale && group.supplierName && (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] text-muted-foreground"
                                  >
                                    {group.supplierName}
                                  </Badge>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span className="font-medium text-foreground">
                                  {group.airlineName ?? "Land Package"}
                                </span>
                                {group.packageMode === "with_flight" && (
                                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                    <span>{group.gatewayCode ?? "PK"}</span>
                                    <ArrowRight
                                      className="size-3"
                                      aria-hidden="true"
                                    />
                                    <span>
                                      {group.arrivalAirportCode ?? "JED"}
                                    </span>
                                  </span>
                                )}
                                <span className="font-mono tabular-nums">
                                  {formatDateShort(group.departureDate)}
                                  {group.returnDate
                                    ? ` to ${formatDateShort(group.returnDate)}`
                                    : ""}
                                </span>
                                {group.durationDays && (
                                  <span>
                                    <span className="font-mono tabular-nums">
                                      {group.durationDays}
                                    </span>{" "}
                                    days
                                  </span>
                                )}
                                {group.packageMode === "with_flight" && (
                                  <Badge
                                    variant="outline"
                                    className="px-1.5 py-0 text-[11px]"
                                  >
                                    {group.isDirect
                                      ? "Direct"
                                      : `${Math.max(1, group.stopsCount)} Via`}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 pl-10 text-xs xl:shrink-0 xl:pl-0">
                            <div className="flex flex-col xl:items-end">
                              <span className="text-[11px] text-muted-foreground">
                                Seats
                              </span>
                              <span className="font-mono font-semibold text-foreground tabular-nums">
                                {group.seatsRemaining}
                                {group.seatsPlus ? "+" : ""} /{" "}
                                {group.totalSeats}
                              </span>
                            </div>
                            <div className="flex flex-col xl:items-end">
                              <span className="text-[11px] text-muted-foreground">
                                Options
                              </span>
                              <span className="font-mono font-semibold text-foreground tabular-nums">
                                {group.publishedOptionCount} /{" "}
                                {group.optionCount}
                              </span>
                            </div>
                            <div className="flex flex-col xl:items-end">
                              <span className="text-[11px] text-muted-foreground">
                                Lead Price
                              </span>
                              <span className="font-mono font-bold text-primary tabular-nums">
                                {group.minLeadPricePkr !== null
                                  ? formatPkr(group.minLeadPricePkr)
                                  : "On Request"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Expanded Hotel Combos Panel */}
                        {isExpanded && (
                          <div className="border-t border-border bg-secondary/40 px-4 py-3">
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-muted-foreground">
                                Hotel combinations for{" "}
                                <span className="font-mono text-foreground">
                                  {group.batchCode}
                                </span>
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={isLoading}
                                onClick={() => void fetchGroupOptions(group.id)}
                                className="whitespace-nowrap"
                              >
                                <RefreshCw
                                  data-icon="inline-start"
                                  className={cn(
                                    isLoading &&
                                      "animate-spin motion-reduce:animate-none"
                                  )}
                                  aria-hidden="true"
                                />
                                Refresh Options
                              </Button>
                            </div>

                            {isLoading && !loadedOptions && (
                              <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
                                <Spinner />
                                <span>Loading hotel combinations…</span>
                              </div>
                            )}

                            {loadError && (
                              <Alert
                                variant="destructive"
                                className="border-status-danger-border bg-status-danger-bg text-status-danger"
                              >
                                <AlertTriangle aria-hidden="true" />
                                <AlertDescription className="text-status-danger">
                                  {loadError}
                                </AlertDescription>
                              </Alert>
                            )}

                            {loadedOptions && loadedOptions.length === 0 && (
                              <div className="py-4 text-xs text-muted-foreground">
                                No active package options linked to this flight
                                batch.
                              </div>
                            )}

                            {loadedOptions && loadedOptions.length > 0 && (
                              <div className="overflow-x-auto rounded-lg border border-border bg-card">
                                <Table>
                                  <TableHeader>
                                    <TableRow>
                                      <TableHead className="w-10 px-3">
                                        Pick
                                      </TableHead>
                                      <TableHead className="min-w-64">
                                        Option &amp; Stay Legs
                                      </TableHead>
                                      <TableHead className="text-right">
                                        Sharing
                                      </TableHead>
                                      <TableHead className="text-right">
                                        Quint
                                      </TableHead>
                                      <TableHead className="text-right">
                                        Quad
                                      </TableHead>
                                      <TableHead className="text-right">
                                        Triple
                                      </TableHead>
                                      <TableHead className="text-right">
                                        Double
                                      </TableHead>
                                      <TableHead className="text-right">
                                        CWB
                                      </TableHead>
                                      <TableHead className="text-right">
                                        Infant
                                      </TableHead>
                                      {showWholesale && (
                                        <TableHead className="text-right">
                                          Net / Comm
                                        </TableHead>
                                      )}
                                      <TableHead className="min-w-44 text-right">
                                        Actions
                                      </TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {loadedOptions.map((opt) => {
                                      const isSelected =
                                        selectedOptionIds.includes(opt.id)
                                      const disableSelect =
                                        !isSelected &&
                                        selectedOptionIds.length >=
                                          MAX_STUDIO_SELECTION
                                      const showZiyaratPill =
                                        opt.includesZiyarat ||
                                        opt.giftedInclusions.length > 0
                                      const leadNet = showWholesale
                                        ? getLeadNetCost(opt)
                                        : null

                                      return (
                                        <TableRow key={opt.id}>
                                          <TableCell className="px-3 align-top">
                                            <Checkbox
                                              checked={isSelected}
                                              disabled={disableSelect}
                                              aria-label={`Select ${opt.title} for Poster Studio`}
                                              onCheckedChange={() =>
                                                toggleOptionSelection(opt.id)
                                              }
                                            />
                                          </TableCell>
                                          <TableCell className="align-top">
                                            <div className="flex flex-col gap-1.5">
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-xs font-semibold text-foreground">
                                                  {opt.title}
                                                </span>
                                                <span className="font-mono text-[11px] text-muted-foreground">
                                                  {opt.optionCode}
                                                </span>
                                                {opt.lockRetailPrices && (
                                                  <Badge
                                                    variant="outline"
                                                    className="gap-1 px-1.5 py-0 text-[11px]"
                                                  >
                                                    <Lock
                                                      className="size-3"
                                                      aria-hidden="true"
                                                    />
                                                    Locked
                                                  </Badge>
                                                )}
                                                {opt.promoActive &&
                                                  opt.promoDiscountPkr !==
                                                    null && (
                                                    <Badge
                                                      variant="outline"
                                                      className="gap-1 border-gold-border bg-accent px-1.5 py-0 text-[11px] text-gold-text tabular-nums"
                                                    >
                                                      <Flame
                                                        className="size-3"
                                                        aria-hidden="true"
                                                      />
                                                      -{formatPkr(opt.promoDiscountPkr)}
                                                    </Badge>
                                                  )}
                                              </div>

                                              {/* Stay legs (2-leg & 3-leg MAK -> MED -> MAK) */}
                                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                                {opt.stayLegs.map((leg, idx) => (
                                                  <React.Fragment key={leg.id}>
                                                    {idx > 0 && (
                                                      <ArrowRight
                                                        className="size-3 text-muted-foreground"
                                                        aria-hidden="true"
                                                      />
                                                    )}
                                                    <span className="inline-flex flex-wrap items-center gap-1 rounded border border-border bg-secondary/60 px-1.5 py-0.5">
                                                      <span className="font-mono font-semibold text-foreground">
                                                        {leg.city === "makkah"
                                                          ? "MAK"
                                                          : "MED"}
                                                      </span>
                                                      <span className="text-foreground">
                                                        {leg.hotelNameSnapshot}
                                                      </span>
                                                      <span>
                                                        <span className="font-mono tabular-nums">
                                                          {leg.nights}
                                                        </span>
                                                        N
                                                      </span>
                                                      {leg.distanceMetersSnapshot !==
                                                        null && (
                                                        <span>
                                                          <span className="font-mono tabular-nums">
                                                            {
                                                              leg.distanceMetersSnapshot
                                                            }
                                                          </span>{" "}
                                                          m
                                                        </span>
                                                      )}
                                                      {leg.isShuttle && (
                                                        <span className="text-gold-text">
                                                          Shuttle
                                                        </span>
                                                      )}
                                                      {leg.propertyGuarantee ===
                                                        "or_similar_pool" && (
                                                        <span>or similar</span>
                                                      )}
                                                    </span>
                                                  </React.Fragment>
                                                ))}
                                              </div>

                                              {/* D-20 honest inclusion pills */}
                                              <div className="flex flex-wrap items-center gap-1">
                                                <Badge
                                                  variant="outline"
                                                  className="px-1.5 py-0 text-[11px]"
                                                >
                                                  {formatMealPlan(
                                                    opt.hotelMealPlan
                                                  )}
                                                </Badge>
                                                {opt.includesVisa && (
                                                  <Badge
                                                    variant="outline"
                                                    className="border-status-info-border bg-status-info-bg px-1.5 py-0 text-[11px] text-status-info"
                                                  >
                                                    Visa
                                                  </Badge>
                                                )}
                                                {opt.includesTransport && (
                                                  <Badge
                                                    variant="outline"
                                                    className="border-status-info-border bg-status-info-bg px-1.5 py-0 text-[11px] text-status-info"
                                                  >
                                                    Transport
                                                  </Badge>
                                                )}
                                                {showZiyaratPill && (
                                                  <Badge
                                                    variant="outline"
                                                    className="border-status-success-border bg-status-success-bg px-1.5 py-0 text-[11px] text-status-success"
                                                  >
                                                    Ziyarat
                                                  </Badge>
                                                )}
                                                {opt.giftedInclusions.map(
                                                  (gift) => (
                                                    <Badge
                                                      key={gift}
                                                      variant="outline"
                                                      className="border-gold-border bg-accent px-1.5 py-0 text-[11px] text-gold-text"
                                                    >
                                                      {gift}
                                                    </Badge>
                                                  )
                                                )}
                                              </div>
                                            </div>
                                          </TableCell>

                                          {(
                                            [
                                              opt.sharingPkr,
                                              opt.quintPkr,
                                              opt.quadPkr,
                                              opt.triplePkr,
                                              opt.doublePkr,
                                              opt.cwbPkr,
                                              opt.infantPkr,
                                            ] as const
                                          ).map((tierVal, tierIdx) => (
                                            <TableCell
                                              key={tierIdx}
                                              className="text-right align-top font-mono text-xs whitespace-nowrap tabular-nums"
                                            >
                                              {formatTierPrice(tierVal)}
                                            </TableCell>
                                          ))}

                                          {showWholesale && (
                                            <TableCell className="text-right align-top whitespace-nowrap">
                                              <div className="flex flex-col items-end gap-0.5 text-[11px]">
                                                <span className="font-mono text-foreground tabular-nums">
                                                  {leadNet !== null
                                                    ? formatPkr(leadNet)
                                                    : "N/A"}
                                                </span>
                                                <span className="text-muted-foreground">
                                                  Comm:{" "}
                                                  <span className="font-mono tabular-nums">
                                                    {formatPkr(
                                                      opt.commissionDeductionPkr ??
                                                        0
                                                    )}
                                                  </span>
                                                </span>
                                                {opt.supplierName && (
                                                  <span className="text-muted-foreground">
                                                    {opt.supplierName}
                                                  </span>
                                                )}
                                              </div>
                                            </TableCell>
                                          )}

                                          <TableCell className="text-right align-top">
                                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                                              {showWholesale && (
                                                <>
                                                  <Switch
                                                    checked={opt.isPublished}
                                                    disabled={
                                                      busyOptionId === opt.id
                                                    }
                                                    aria-label={`Publish ${opt.title}`}
                                                    onCheckedChange={(checked) =>
                                                      void handleToggleOptionPublish(
                                                        group.id,
                                                        opt,
                                                        checked
                                                      )
                                                    }
                                                  />
                                                  <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon-sm"
                                                    disabled={
                                                      busyOptionId === opt.id
                                                    }
                                                    aria-label={
                                                      opt.isFeatured
                                                        ? `Unfeature ${opt.title}`
                                                        : `Feature ${opt.title}`
                                                    }
                                                    onClick={() =>
                                                      void handleToggleOptionPublish(
                                                        group.id,
                                                        opt,
                                                        opt.isPublished,
                                                        !opt.isFeatured
                                                      )
                                                    }
                                                    className={cn(
                                                      opt.isFeatured
                                                        ? "text-gold-text"
                                                        : "text-muted-foreground"
                                                    )}
                                                  >
                                                    <Star
                                                      className={cn(
                                                        opt.isFeatured &&
                                                          "fill-current"
                                                      )}
                                                      aria-hidden="true"
                                                    />
                                                  </Button>
                                                  <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                      setFlashDealTarget({
                                                        kind: "option",
                                                        flightGroupId: group.id,
                                                        option: opt,
                                                      })
                                                      setFlashDealSession(
                                                        (s) => s + 1
                                                      )
                                                      setFlashDealOpen(true)
                                                    }}
                                                    className="whitespace-nowrap"
                                                  >
                                                    <Flame
                                                      data-icon="inline-start"
                                                      aria-hidden="true"
                                                    />
                                                    Flash
                                                  </Button>
                                                  <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => {
                                                      setEditPriceOption(opt)
                                                      setEditPriceSession(
                                                        (s) => s + 1
                                                      )
                                                      setEditPriceOpen(true)
                                                    }}
                                                    className="whitespace-nowrap"
                                                  >
                                                    <Pencil
                                                      data-icon="inline-start"
                                                      aria-hidden="true"
                                                    />
                                                    Edit Prices
                                                  </Button>
                                                </>
                                              )}
                                              <Button
                                                variant="outline"
                                                size="sm"
                                                render={
                                                  <Link
                                                    href={buildStudioHref([
                                                      opt.id,
                                                    ])}
                                                  />
                                                }
                                                nativeButton={false}
                                                className="whitespace-nowrap"
                                              >
                                                <ImageIcon
                                                  data-icon="inline-start"
                                                  aria-hidden="true"
                                                />
                                                Single Poster
                                              </Button>
                                            </div>
                                          </TableCell>
                                        </TableRow>
                                      )
                                    })}
                                  </TableBody>
                                </Table>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                Showing {inventory.groups.length} of{" "}
                <span className="font-mono tabular-nums">
                  {inventory.totalGroups}
                </span>{" "}
                flight batches
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={inventory.page <= 1}
                  onClick={() =>
                    navigateWithFilters({ page: inventory.page - 1 })
                  }
                  className="whitespace-nowrap"
                >
                  <ChevronLeft data-icon="inline-start" aria-hidden="true" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={inventory.page >= totalPages}
                  onClick={() =>
                    navigateWithFilters({ page: inventory.page + 1 })
                  }
                  className="whitespace-nowrap"
                >
                  Next
                  <ChevronRight data-icon="inline-end" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        {/* TAB 2: GROUP TICKETS */}
        <TabsContent value="tickets" className="flex flex-col gap-4 pt-2">
          <Card className="border border-border bg-card shadow-none">
            <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "All"],
                    ["umrah", "Umrah"],
                    ["ksa_one_way", "KSA One-Way"],
                    ["uae_one_way", "UAE One-Way"],
                    ["gulf_other", "Gulf Other"],
                    ["uk_other", "UK Other"],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    variant={
                      ticketCategoryFilter === key ? "default" : "outline"
                    }
                    onClick={() => setTicketCategoryFilter(key)}
                    className="whitespace-nowrap"
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="relative w-full lg:w-72">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder="Filter sector, airline, flight…"
                  className="pl-8"
                  aria-label="Filter group tickets"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="border border-border bg-card shadow-none">
            <CardContent className="p-0">
              {visibleTickets.length === 0 ? (
                <div className="p-10">
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <Ticket aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No group tickets found</EmptyTitle>
                      <EmptyDescription>
                        Try clearing the category or search filter.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="px-4">Ticket &amp; Sector</TableHead>
                        <TableHead>Airline &amp; Dates</TableHead>
                        <TableHead>Baggage</TableHead>
                        <TableHead className="text-right">Seats</TableHead>
                        <TableHead className="text-right">
                          Adult / Child / Infant
                        </TableHead>
                        {showWholesale && (
                          <TableHead className="text-right">
                            Net / Supplier
                          </TableHead>
                        )}
                        {showWholesale && (
                          <TableHead className="px-4 text-right">
                            Controls
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleTickets.map((ticket) => (
                        <TableRow key={ticket.id}>
                          <TableCell className="px-4 align-top">
                            <div className="flex flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-semibold text-foreground">
                                  {ticket.ticketCode}
                                </span>
                                <Badge variant="outline" className="text-[11px]">
                                  {formatTicketCategory(ticket.category)}
                                </Badge>
                                {ticket.promoActive &&
                                  ticket.promoDiscountPkr !== null && (
                                    <Badge
                                      variant="outline"
                                      className="gap-1 border-gold-border bg-accent text-[11px] text-gold-text tabular-nums"
                                    >
                                      <Flame
                                        className="size-3"
                                        aria-hidden="true"
                                      />
                                      -{formatPkr(ticket.promoDiscountPkr)}
                                    </Badge>
                                  )}
                              </div>
                              <div className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                                <span>{ticket.originCode}</span>
                                <ArrowRight
                                  className="size-3"
                                  aria-hidden="true"
                                />
                                <span>{ticket.destinationCode}</span>
                                <span className="font-sans">
                                  ({ticket.isRoundTrip ? "Return" : "One-Way"})
                                </span>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="align-top text-xs">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-medium text-foreground">
                                {ticket.airlineName}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                OB{" "}
                                <span className="font-mono tabular-nums">
                                  {ticket.outboundFlightNumber}
                                </span>{" "}
                                {formatDateShort(ticket.outboundDate)}
                              </span>
                              {ticket.returnDate && (
                                <span className="text-[11px] text-muted-foreground">
                                  IB{" "}
                                  <span className="font-mono tabular-nums">
                                    {ticket.returnFlightNumber ?? "TBD"}
                                  </span>{" "}
                                  {formatDateShort(ticket.returnDate)}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="align-top text-xs text-muted-foreground">
                            {ticket.baggageAllowance ?? "Check fare"}
                          </TableCell>
                          <TableCell className="text-right align-top font-mono text-xs tabular-nums">
                            <span className="font-semibold text-foreground">
                              {ticket.seatsRemaining}
                              {ticket.seatsPlus ? "+" : ""}
                            </span>{" "}
                            <span className="text-muted-foreground">
                              / {ticket.totalSeats}
                            </span>
                          </TableCell>
                          <TableCell className="text-right align-top text-xs whitespace-nowrap">
                            <div className="flex flex-col items-end gap-0.5">
                              <span className="font-mono font-semibold text-foreground tabular-nums">
                                {formatPkr(ticket.adultPricePkr)}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                Child:{" "}
                                <span className="font-mono tabular-nums">
                                  {formatPkr(ticket.childPricePkr)}
                                </span>
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                Infant:{" "}
                                <span className="font-mono tabular-nums">
                                  {formatPkr(ticket.infantPricePkr)}
                                </span>
                              </span>
                            </div>
                          </TableCell>
                          {showWholesale && (
                            <TableCell className="text-right align-top text-xs whitespace-nowrap">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="font-mono text-foreground tabular-nums">
                                  {typeof ticket.netAdultPkr === "number"
                                    ? formatPkr(ticket.netAdultPkr)
                                    : "N/A"}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {ticket.supplierName ?? "Manual"}
                                </span>
                              </div>
                            </TableCell>
                          )}
                          {showWholesale && (
                            <TableCell className="px-4 text-right align-top">
                              <div className="flex items-center justify-end gap-2">
                                <Switch
                                  checked={ticket.isPublished}
                                  disabled={busyTicketId === ticket.id}
                                  aria-label={`Publish ticket ${ticket.ticketCode}`}
                                  onCheckedChange={(checked) =>
                                    void handleToggleTicketPublish(
                                      ticket,
                                      checked
                                    )
                                  }
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setFlashDealTarget({ kind: "ticket", ticket })
                                    setFlashDealSession((s) => s + 1)
                                    setFlashDealOpen(true)
                                  }}
                                  className="whitespace-nowrap"
                                >
                                  <Flame
                                    data-icon="inline-start"
                                    aria-hidden="true"
                                  />
                                  Flash Deal
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: D-10 RATE CARDS */}
        <TabsContent value="rates" className="flex flex-col gap-4 pt-2">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={rateSubFilter === "hotels" ? "default" : "outline"}
                onClick={() => setRateSubFilter("hotels")}
                className="gap-1.5 whitespace-nowrap"
              >
                <span>Hotels</span>
                <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                  {rateCards.counts.hotels}
                </Badge>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={rateSubFilter === "visas" ? "default" : "outline"}
                onClick={() => setRateSubFilter("visas")}
                className="gap-1.5 whitespace-nowrap"
              >
                <span>Visas</span>
                <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                  {rateCards.counts.visas}
                </Badge>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={rateSubFilter === "transport" ? "default" : "outline"}
                onClick={() => setRateSubFilter("transport")}
                className="gap-1.5 whitespace-nowrap"
              >
                <span>Transport</span>
                <Badge variant="outline" className="font-mono text-[11px] tabular-nums">
                  {rateCards.counts.transport}
                </Badge>
              </Button>
              <Button
                type="button"
                size="sm"
                variant={
                  rateSubFilter === "quarantined" ? "default" : "outline"
                }
                onClick={() => setRateSubFilter("quarantined")}
                className="gap-1.5 whitespace-nowrap"
              >
                <span>Quarantined Only</span>
                <Badge
                  variant="outline"
                  className="border-status-warning-border bg-status-warning-bg font-mono text-[11px] text-status-warning tabular-nums"
                >
                  {rateCards.counts.totalQuarantined}
                </Badge>
              </Button>
            </div>

            {showWholesale && supplierOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setHotelDialogInitial(null)
                    setHotelDialogSession((s) => s + 1)
                    setHotelDialogOpen(true)
                  }}
                  className="whitespace-nowrap"
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  Add Hotel Rate
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setVisaDialogInitial(null)
                    setVisaDialogSession((s) => s + 1)
                    setVisaDialogOpen(true)
                  }}
                  className="whitespace-nowrap"
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  Add Visa Rate
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTransportDialogInitial(null)
                    setTransportDialogSession((s) => s + 1)
                    setTransportDialogOpen(true)
                  }}
                  className="whitespace-nowrap"
                >
                  <Plus data-icon="inline-start" aria-hidden="true" />
                  Add Transport Rate
                </Button>
              </div>
            )}
          </div>

          {/* Hotel Rate Cards Table */}
          {(rateSubFilter === "hotels" ||
            (rateSubFilter === "quarantined" &&
              quarantinedHotelRows.length > 0)) && (
            <Card className="border border-border bg-card shadow-none">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                  Hotel Rate Cards
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="px-4">Property / Pool</TableHead>
                        <TableHead>Room &amp; Tax</TableHead>
                        <TableHead>Date Scope</TableHead>
                        <TableHead>Hygiene</TableHead>
                        {showWholesale && (
                          <TableHead className="text-right">
                            Payable / Supplier
                          </TableHead>
                        )}
                        {showWholesale && (
                          <TableHead className="px-4 text-right">
                            Actions
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(rateSubFilter === "quarantined"
                        ? quarantinedHotelRows
                        : rateCards.hotels
                      ).map((row) => {
                        const displayLabel =
                          row.hotelName ?? row.poolLabel ?? "Unnamed Property"
                        return (
                          <TableRow key={row.id}>
                            <TableCell className="px-4 align-top">
                              <div className="flex flex-col gap-1">
                                <span className="text-xs font-semibold text-foreground">
                                  {displayLabel}
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  <Badge
                                    variant="outline"
                                    className="px-1.5 py-0 text-[11px]"
                                  >
                                    {row.city === "makkah"
                                      ? "Makkah"
                                      : "Madinah"}
                                  </Badge>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "px-1.5 py-0 text-[11px]",
                                      row.propertyGuarantee ===
                                        "or_similar_pool"
                                        ? "border-gold-border bg-accent text-gold-text"
                                        : "border-status-success-border bg-status-success-bg text-status-success"
                                    )}
                                  >
                                    {row.propertyGuarantee === "or_similar_pool"
                                      ? "Or-Similar Pool"
                                      : "Exact"}
                                  </Badge>
                                  {row.isPeakOverride && (
                                    <Badge
                                      variant="outline"
                                      className="border-gold-border bg-accent px-1.5 py-0 text-[11px] text-gold-text"
                                    >
                                      Peak
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="align-top text-xs">
                              <div className="flex flex-col gap-1">
                                <span className="text-foreground">
                                  {row.roomKind === "sharing_bed"
                                    ? "Sharing Bed"
                                    : "Private Room"}{" "}
                                  ({row.minOccupancy}-{row.maxOccupancy} pax)
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  <Badge
                                    variant="outline"
                                    className="px-1.5 py-0 text-[11px]"
                                  >
                                    {formatMealPlan(row.mealPlan)}
                                  </Badge>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "px-1.5 py-0 text-[11px]",
                                      row.taxMode === "exclusive_ksa_vat_muni"
                                        ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                                        : ""
                                    )}
                                  >
                                    {row.taxMode === "exclusive_ksa_vat_muni"
                                      ? `Excl. VAT+Muni ${row.taxMultiplier}×`
                                      : "Tax Inclusive"}
                                  </Badge>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="align-top font-mono text-[11px] text-muted-foreground tabular-nums">
                              {row.dateScope === "dated_slab"
                                ? `${row.validFrom ?? "TBD"} to ${row.validUntil ?? "TBD"}`
                                : "Unbounded Base"}
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="flex flex-col gap-1">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "w-fit text-[11px]",
                                    getHygieneBadgeClass(row.hygieneStatus)
                                  )}
                                >
                                  {row.hygieneStatus}
                                </Badge>
                                {row.quarantineReason && (
                                  <span className="max-w-48 text-[11px] text-muted-foreground">
                                    {row.quarantineReason}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            {showWholesale && (
                              <TableCell className="text-right align-top text-xs whitespace-nowrap">
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="font-mono font-semibold text-foreground tabular-nums">
                                    {formatCurrency(
                                      row.vendorPayableAmount ?? 0,
                                      row.currency
                                    )}
                                  </span>
                                  {row.vendorRoePkrPerSar && (
                                    <span className="text-[11px] text-muted-foreground">
                                      ROE{" "}
                                      <span className="font-mono tabular-nums">
                                        {row.vendorRoePkrPerSar}
                                      </span>
                                    </span>
                                  )}
                                  <span className="text-[11px] text-muted-foreground">
                                    {row.supplierName ?? "Unknown"}
                                  </span>
                                </div>
                              </TableCell>
                            )}
                            {showWholesale && (
                              <TableCell className="px-4 text-right align-top">
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Edit ${displayLabel}`}
                                    onClick={() => {
                                      setHotelDialogInitial(row)
                                      setHotelDialogSession((s) => s + 1)
                                      setHotelDialogOpen(true)
                                    }}
                                  >
                                    <Pencil aria-hidden="true" />
                                  </Button>
                                  {row.hygieneStatus !== "active" && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={busyRateCardId === row.id}
                                      onClick={() =>
                                        void handleQuickHygieneChange(
                                          "hotel",
                                          row.id,
                                          "active"
                                        )
                                      }
                                      className="whitespace-nowrap"
                                    >
                                      <ShieldCheck
                                        data-icon="inline-start"
                                        aria-hidden="true"
                                      />
                                      Approve
                                    </Button>
                                  )}
                                  {row.hygieneStatus !== "quarantined" && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={busyRateCardId === row.id}
                                      onClick={() => {
                                        setQuarantineTarget({
                                          cardKind: "hotel",
                                          cardId: row.id,
                                          label: displayLabel,
                                        })
                                        setQuarantineSession((s) => s + 1)
                                        setQuarantineOpen(true)
                                      }}
                                      className="whitespace-nowrap"
                                    >
                                      <ShieldAlert
                                        data-icon="inline-start"
                                        aria-hidden="true"
                                      />
                                      Quarantine
                                    </Button>
                                  )}
                                  {row.hygieneStatus !== "ignored" && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyRateCardId === row.id}
                                      onClick={() =>
                                        void handleQuickHygieneChange(
                                          "hotel",
                                          row.id,
                                          "ignored"
                                        )
                                      }
                                      className="whitespace-nowrap"
                                    >
                                      Ignore
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Visa Rate Cards Table */}
          {(rateSubFilter === "visas" ||
            (rateSubFilter === "quarantined" &&
              quarantinedVisaRows.length > 0)) && (
            <Card className="border border-border bg-card shadow-none">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                  Visa Rate Cards
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="px-4">Bundle &amp; Band</TableHead>
                        <TableHead className="text-right">
                          Standalone Retail
                        </TableHead>
                        <TableHead>Date Scope</TableHead>
                        <TableHead>Hygiene</TableHead>
                        {showWholesale && (
                          <TableHead className="text-right">
                            Payable / Supplier
                          </TableHead>
                        )}
                        {showWholesale && (
                          <TableHead className="px-4 text-right">
                            Actions
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(rateSubFilter === "quarantined"
                        ? quarantinedVisaRows
                        : rateCards.visas
                      ).map((row) => {
                        const label = `${formatVisaBundle(row.visaBundleType)} (${formatDurationBand(row.durationBand)})`
                        return (
                          <TableRow key={row.id}>
                            <TableCell className="px-4 align-top">
                              <div className="flex flex-col gap-1">
                                <span className="text-xs font-semibold text-foreground">
                                  {formatVisaBundle(row.visaBundleType)}
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  <Badge
                                    variant="outline"
                                    className="px-1.5 py-0 text-[11px]"
                                  >
                                    {formatDurationBand(row.durationBand)}
                                  </Badge>
                                  {row.isPeakOverride && (
                                    <Badge
                                      variant="outline"
                                      className="border-gold-border bg-accent px-1.5 py-0 text-[11px] text-gold-text"
                                    >
                                      Peak
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="text-right align-top font-mono text-xs tabular-nums">
                              {row.retailStandalonePkr !== null
                                ? formatPkr(row.retailStandalonePkr)
                                : "N/A"}
                            </TableCell>
                            <TableCell className="align-top font-mono text-[11px] text-muted-foreground tabular-nums">
                              {row.dateScope === "dated_slab"
                                ? `${row.validFrom ?? "TBD"} to ${row.validUntil ?? "TBD"}`
                                : "Unbounded Base"}
                            </TableCell>
                            <TableCell className="align-top">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[11px]",
                                  getHygieneBadgeClass(row.hygieneStatus)
                                )}
                              >
                                {row.hygieneStatus}
                              </Badge>
                            </TableCell>
                            {showWholesale && (
                              <TableCell className="text-right align-top text-xs whitespace-nowrap">
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="text-foreground">
                                    Adult:{" "}
                                    <span className="font-mono font-semibold tabular-nums">
                                      {formatCurrency(
                                        row.adultPayable ?? 0,
                                        row.currency
                                      )}
                                    </span>
                                  </span>
                                  {row.childPayable !== null &&
                                    row.childPayable !== undefined && (
                                      <span className="text-[11px] text-muted-foreground">
                                        Child:{" "}
                                        <span className="font-mono tabular-nums">
                                          {formatCurrency(
                                            row.childPayable,
                                            row.currency
                                          )}
                                        </span>
                                      </span>
                                    )}
                                  <span className="text-[11px] text-muted-foreground">
                                    {row.supplierName ?? "Unknown"}
                                  </span>
                                </div>
                              </TableCell>
                            )}
                            {showWholesale && (
                              <TableCell className="px-4 text-right align-top">
                                <div className="flex flex-wrap items-center justify-end gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Edit ${label}`}
                                    onClick={() => {
                                      setVisaDialogInitial(row)
                                      setVisaDialogSession((s) => s + 1)
                                      setVisaDialogOpen(true)
                                    }}
                                  >
                                    <Pencil aria-hidden="true" />
                                  </Button>
                                  {row.hygieneStatus !== "active" && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={busyRateCardId === row.id}
                                      onClick={() =>
                                        void handleQuickHygieneChange(
                                          "visa",
                                          row.id,
                                          "active"
                                        )
                                      }
                                      className="whitespace-nowrap"
                                    >
                                      Approve
                                    </Button>
                                  )}
                                  {row.hygieneStatus !== "quarantined" && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={busyRateCardId === row.id}
                                      onClick={() => {
                                        setQuarantineTarget({
                                          cardKind: "visa",
                                          cardId: row.id,
                                          label,
                                        })
                                        setQuarantineSession((s) => s + 1)
                                        setQuarantineOpen(true)
                                      }}
                                      className="whitespace-nowrap"
                                    >
                                      Quarantine
                                    </Button>
                                  )}
                                  {row.hygieneStatus !== "ignored" && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyRateCardId === row.id}
                                      onClick={() =>
                                        void handleQuickHygieneChange(
                                          "visa",
                                          row.id,
                                          "ignored"
                                        )
                                      }
                                      className="whitespace-nowrap"
                                    >
                                      Ignore
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Transport Rate Cards Table */}
          {(rateSubFilter === "transport" ||
            (rateSubFilter === "quarantined" &&
              quarantinedTransportRows.length > 0)) && (
            <Card className="border border-border bg-card shadow-none">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="font-heading text-sm font-semibold text-foreground">
                  Transport Rate Cards
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="px-4">Route &amp; Vehicle</TableHead>
                        <TableHead>Service &amp; Mode</TableHead>
                        <TableHead>Date Scope</TableHead>
                        <TableHead>Hygiene</TableHead>
                        {showWholesale && (
                          <TableHead className="text-right">
                            Payable / Supplier
                          </TableHead>
                        )}
                        {showWholesale && (
                          <TableHead className="px-4 text-right">
                            Actions
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(rateSubFilter === "quarantined"
                        ? quarantinedTransportRows
                        : rateCards.transport
                      ).map((row) => (
                        <TableRow key={row.id}>
                          <TableCell className="px-4 align-top">
                            <div className="flex flex-col gap-1">
                              <span className="text-xs font-semibold text-foreground">
                                {row.routeLabel}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="text-foreground">
                                  {row.vehicleName}
                                </span>
                                {row.routeCode && (
                                  <span className="font-mono">
                                    {row.routeCode}
                                  </span>
                                )}
                                {row.isPeakOverride && (
                                  <Badge
                                    variant="outline"
                                    className="border-gold-border bg-accent px-1.5 py-0 text-[11px] text-gold-text"
                                  >
                                    Peak
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="align-top text-xs">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className="text-[11px]">
                                {formatServiceKind(row.serviceKind)}
                              </Badge>
                              <Badge variant="outline" className="text-[11px]">
                                {row.bookingMode === "shared_per_pax"
                                  ? "Shared / Pax"
                                  : "Private Vehicle"}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell className="align-top font-mono text-[11px] text-muted-foreground tabular-nums">
                            {row.dateScope === "dated_slab"
                              ? `${row.validFrom ?? "TBD"} to ${row.validUntil ?? "TBD"}`
                              : "Unbounded Base"}
                          </TableCell>
                          <TableCell className="align-top">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[11px]",
                                getHygieneBadgeClass(row.hygieneStatus)
                              )}
                            >
                              {row.hygieneStatus}
                            </Badge>
                          </TableCell>
                          {showWholesale && (
                            <TableCell className="text-right align-top text-xs whitespace-nowrap">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="font-mono font-semibold text-foreground tabular-nums">
                                  {formatCurrency(
                                    row.vendorPayableAmount ?? 0,
                                    row.currency
                                  )}
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {row.supplierName ?? "Unknown"}
                                </span>
                              </div>
                            </TableCell>
                          )}
                          {showWholesale && (
                            <TableCell className="px-4 text-right align-top">
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Edit ${row.routeLabel}`}
                                  onClick={() => {
                                    setTransportDialogInitial(row)
                                    setTransportDialogSession((s) => s + 1)
                                    setTransportDialogOpen(true)
                                  }}
                                >
                                  <Pencil aria-hidden="true" />
                                </Button>
                                {row.hygieneStatus !== "active" && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={busyRateCardId === row.id}
                                    onClick={() =>
                                      void handleQuickHygieneChange(
                                        "transport",
                                        row.id,
                                        "active"
                                      )
                                    }
                                    className="whitespace-nowrap"
                                  >
                                    Approve
                                  </Button>
                                )}
                                {row.hygieneStatus !== "quarantined" && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled={busyRateCardId === row.id}
                                    onClick={() => {
                                      setQuarantineTarget({
                                        cardKind: "transport",
                                        cardId: row.id,
                                        label: row.routeLabel,
                                      })
                                      setQuarantineSession((s) => s + 1)
                                      setQuarantineOpen(true)
                                    }}
                                    className="whitespace-nowrap"
                                  >
                                    Quarantine
                                  </Button>
                                )}
                                {row.hygieneStatus !== "ignored" && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={busyRateCardId === row.id}
                                    onClick={() =>
                                      void handleQuickHygieneChange(
                                        "transport",
                                        row.id,
                                        "ignored"
                                      )
                                    }
                                    className="whitespace-nowrap"
                                  >
                                    Ignore
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          )}

          {rateSubFilter === "quarantined" &&
            rateCards.counts.totalQuarantined === 0 && (
              <Card className="border border-border bg-card shadow-none">
                <CardContent className="p-10">
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <ShieldCheck aria-hidden="true" />
                      </EmptyMedia>
                      <EmptyTitle>No quarantined rate cards</EmptyTitle>
                      <EmptyDescription>
                        All hotel, visa, and transport rate cards are currently
                        active or ignored.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </CardContent>
              </Card>
            )}
        </TabsContent>
      </Tabs>

      {/* Sticky Selection Action Bar for Poster Studio */}
      {selectedOptionIds.length > 0 && (
        <div
          role="region"
          aria-label="Poster Studio selection actions"
          className="fixed right-6 bottom-5 z-40 flex flex-wrap items-center gap-3 rounded-xl border border-gold-border bg-primary px-4 py-3 text-primary-foreground shadow-lg"
        >
          <span className="text-sm font-semibold">
            <span className="font-mono tabular-nums">
              {selectedOptionIds.length}
            </span>{" "}
            selected
          </span>
          {selectedOptionIds.length >= MAX_STUDIO_SELECTION && (
            <span className="text-xs text-gold">Max 10 reached</span>
          )}
          <Button
            size="sm"
            variant="secondary"
            render={<Link href={buildStudioHref(selectedOptionIds)} />}
            nativeButton={false}
            className="whitespace-nowrap"
          >
            <ImageIcon data-icon="inline-start" aria-hidden="true" />
            Open in Poster Studio
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelectedOptionIds([])}
            className="whitespace-nowrap text-primary-foreground hover:bg-primary-hover hover:text-primary-foreground"
          >
            <X data-icon="inline-start" aria-hidden="true" />
            Clear
          </Button>
        </div>
      )}

      {/* Hidden usage guard so initialNowMs stays active in client metadata */}
      <span className="sr-only" data-snapshot-ts={initialNowMs}>
        {isSuperAdmin ? "Super Admin view" : "Staff redacted view"}
      </span>

      {/* Unkeyed Dialog: Flash Deal */}
      <Dialog open={flashDealOpen} onOpenChange={setFlashDealOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manage Flash Deal</DialogTitle>
            <DialogDescription>
              Apply or clear a per-person promotional PKR discount.
            </DialogDescription>
          </DialogHeader>
          {flashDealTarget && (
            <FlashDealFormBody
              key={`flash-${flashDealSession}`}
              entityLabel={
                flashDealTarget.kind === "option"
                  ? flashDealTarget.option.title
                  : `${flashDealTarget.ticket.ticketCode} (${flashDealTarget.ticket.sector})`
              }
              currentDiscountPkr={
                flashDealTarget.kind === "option"
                  ? flashDealTarget.option.promoDiscountPkr
                  : (ticketsOverride[flashDealTarget.ticket.id]
                      ?.promoDiscountPkr ??
                    flashDealTarget.ticket.promoDiscountPkr)
              }
              currentEndsAtIso={
                flashDealTarget.kind === "option"
                  ? flashDealTarget.option.promoEndsAtIso
                  : (ticketsOverride[flashDealTarget.ticket.id]
                      ?.promoEndsAtIso ?? flashDealTarget.ticket.promoEndsAtIso)
              }
              isPublished={
                flashDealTarget.kind === "ticket"
                  ? (ticketsOverride[flashDealTarget.ticket.id]?.isPublished ??
                    flashDealTarget.ticket.isPublished)
                  : undefined
              }
              showPublishToggle={flashDealTarget.kind === "ticket"}
              onClose={() => setFlashDealOpen(false)}
              onSave={async (payload) => {
                if (flashDealTarget.kind === "option") {
                  const res = await updatePackageOptionFlashDealAction({
                    optionId: flashDealTarget.option.id,
                    promoDiscountPkr: payload.promoDiscountPkr,
                    promoEndsAtIso: payload.promoEndsAtIso,
                  })
                  if (!res.ok) return { ok: false, error: res.error }
                  patchCachedOption(
                    flashDealTarget.flightGroupId,
                    flashDealTarget.option.id,
                    {
                      promoDiscountPkr: res.data.promoDiscountPkr,
                      promoEndsAtIso: res.data.promoEndsAtIso,
                      promoActive:
                        res.data.promoDiscountPkr !== null &&
                        res.data.promoDiscountPkr > 0,
                    }
                  )
                  setBanner({
                    kind: "success",
                    text: "Updated package option flash deal.",
                  })
                  router.refresh()
                  return { ok: true }
                }

                const res = await updateGroupTicketFlashDealAction({
                  ticketId: flashDealTarget.ticket.id,
                  ...(payload.isPublished !== undefined
                    ? { isPublished: payload.isPublished }
                    : {}),
                  promoDiscountPkr: payload.promoDiscountPkr,
                  promoEndsAtIso: payload.promoEndsAtIso,
                })
                if (!res.ok) return { ok: false, error: res.error }
                setTicketsOverride((prev) => ({
                  ...prev,
                  [flashDealTarget.ticket.id]: {
                    ...prev[flashDealTarget.ticket.id],
                    promoDiscountPkr: res.data.promoDiscountPkr,
                    promoEndsAtIso: res.data.promoEndsAtIso,
                    promoActive:
                      res.data.promoDiscountPkr !== null &&
                      res.data.promoDiscountPkr > 0,
                    isPublished:
                      res.data.isPublished ?? flashDealTarget.ticket.isPublished,
                    isActive:
                      res.data.isPublished ?? flashDealTarget.ticket.isActive,
                  },
                }))
                setBanner({
                  kind: "success",
                  text: "Updated group ticket flash deal.",
                })
                router.refresh()
                return { ok: true }
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Unkeyed Dialog: Edit Retail Prices (`P-10`) */}
      <Dialog open={editPriceOpen} onOpenChange={setEditPriceOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Retail Tier Prices</DialogTitle>
            <DialogDescription>
              Override PKR room tiers and lock them against vendor sync updates.
            </DialogDescription>
          </DialogHeader>
          {editPriceOption && (
            <EditOptionPricesFormBody
              key={`price-${editPriceSession}`}
              option={editPriceOption}
              onClose={() => setEditPriceOpen(false)}
              onSaved={(updated) => {
                patchCachedOption(
                  editPriceOption.flightGroupId,
                  editPriceOption.id,
                  updated
                )
                setBanner({
                  kind: "success",
                  text: `Saved retail prices for ${editPriceOption.title}.`,
                })
                router.refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Unkeyed Dialog: Quarantine Reason */}
      <Dialog open={quarantineOpen} onOpenChange={setQuarantineOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Quarantine Rate Card</DialogTitle>
            <DialogDescription>
              Hold this tariff out of live quote pricing until verified.
            </DialogDescription>
          </DialogHeader>
          {quarantineTarget && (
            <QuarantineRateFormBody
              key={`quarantine-${quarantineSession}`}
              cardKind={quarantineTarget.cardKind}
              label={quarantineTarget.label}
              onClose={() => setQuarantineOpen(false)}
              onConfirm={(reason) =>
                handleQuickHygieneChange(
                  quarantineTarget.cardKind,
                  quarantineTarget.cardId,
                  "quarantined",
                  reason
                )
              }
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Unkeyed Dialog: Hotel Rate Card */}
      <Dialog open={hotelDialogOpen} onOpenChange={setHotelDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {hotelDialogInitial ? "Edit Hotel Rate Card" : "Add Hotel Rate Card"}
            </DialogTitle>
            <DialogDescription>
              Exact property or or-similar pool tariff with RT-18 tax treatment.
            </DialogDescription>
          </DialogHeader>
          <HotelRateCardFormBody
            key={`hrc-${hotelDialogInitial?.id ?? "new"}-${hotelDialogSession}`}
            initial={hotelDialogInitial}
            suppliers={supplierOptions}
            hotels={rateCards.options.hotels}
            onClose={() => setHotelDialogOpen(false)}
            onSaved={() => {
              setBanner({ kind: "success", text: "Hotel rate card saved." })
              router.refresh()
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Unkeyed Dialog: Visa Rate Card */}
      <Dialog open={visaDialogOpen} onOpenChange={setVisaDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {visaDialogInitial ? "Edit Visa Rate Card" : "Add Visa Rate Card"}
            </DialogTitle>
            <DialogDescription>
              Duration band tariff enforcing active PKR/SAR typo safety caps.
            </DialogDescription>
          </DialogHeader>
          <VisaRateCardFormBody
            key={`vrc-${visaDialogInitial?.id ?? "new"}-${visaDialogSession}`}
            initial={visaDialogInitial}
            suppliers={supplierOptions}
            onClose={() => setVisaDialogOpen(false)}
            onSaved={() => {
              setBanner({ kind: "success", text: "Visa rate card saved." })
              router.refresh()
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Unkeyed Dialog: Transport Rate Card */}
      <Dialog
        open={transportDialogOpen}
        onOpenChange={setTransportDialogOpen}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {transportDialogInitial
                ? "Edit Transport Rate Card"
                : "Add Transport Rate Card"}
            </DialogTitle>
            <DialogDescription>
              Directed or circuit ground transport rate card for D-10 quotes.
            </DialogDescription>
          </DialogHeader>
          <TransportRateCardFormBody
            key={`trc-${transportDialogInitial?.id ?? "new"}-${transportDialogSession}`}
            initial={transportDialogInitial}
            suppliers={supplierOptions}
            vehicles={rateCards.options.vehicles}
            sectors={rateCards.options.sectors}
            onClose={() => setTransportDialogOpen(false)}
            onSaved={() => {
              setBanner({ kind: "success", text: "Transport rate card saved." })
              router.refresh()
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}
