"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { useMutation } from "@tanstack/react-query"
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Loader2,
  Luggage,
  Plus,
  Search,
  Trash2,
  Utensils,
  X,
} from "lucide-react"
import { deleteGroupTicket, upsertGroupTicket } from "@/app/actions/groups"
import {
  queryStudioTicketsPageAction,
  type StudioPackageStatusFilter,
  type StudioPaginationMeta,
  type StudioTicketCategoryFilter,
  type StudioTicketSeatStatusFilter,
} from "@/app/actions/studio-queries"
import { toggleInventoryActiveAction } from "@/app/actions/vendor-sync"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DataTable,
  DataTableColumnHeader,
  createDataTableColumnHelper,
  type DataTableColumnDef,
} from "@/components/ui/data-table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import { cn } from "@/lib/utils"

export interface GroupTicketRecord {
  id: string
  slug: string
  ticketCode: string
  category: "umrah" | "ksa_one_way" | "uae_one_way" | "gulf_other" | "uk_other"
  isRoundTrip: boolean
  departureCityId: string | null
  originCode: string
  destinationCode: string
  sector: string
  airlineId: string | null
  airlineNameSnapshot: string
  outboundFlightNumber: string
  outboundDate: string
  outboundTime: string | null
  returnFlightNumber: string | null
  returnDate: string | null
  returnTime: string | null
  baggageAllowance: string | null
  mealIncluded: boolean
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  adultPricePkr: number
  childPricePkr: number
  infantPricePkr: number
  supplierId?: string | null
  vendorExternalRef?: string | null
  upstreamSource?: string | null
  netAdultPkr?: number | null
  netChildPkr?: number | null
  netInfantPkr?: number | null
  markupMode?: "fixed_pkr" | "percent" | null
  markupValue?: number | null
  hasCustomMarkup?: boolean
  lastSyncedAt?: Date | string | null
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  airline?: { id: string; name: string; iataCode: string } | null
  departureCity?: { id: string; cityName: string; airportCode: string } | null
  supplier?: {
    id: string
    name: string
    codePrefix: string
    vendorAdapter: string
  } | null
}

export interface GroupTicketsWorkbenchClientProps {
  initialTickets: GroupTicketRecord[]
  airlines: { id: string; name: string; iataCode: string }[]
  departureCities: { id: string; cityName: string; airportCode: string }[]
  todayPktIso: string
  isSuperAdmin?: boolean
  initialPagination?: StudioPaginationMeta
  initialStatusFilter?: StudioPackageStatusFilter
  suppliers?: Array<{ id: string; name: string }>
}

const TICKETS_PER_PAGE = 50

const CATEGORY_LABELS: Record<GroupTicketRecord["category"], string> = {
  umrah: "Umrah",
  ksa_one_way: "KSA One-Way",
  uae_one_way: "UAE",
  gulf_other: "Gulf",
  uk_other: "UK",
}

const CATEGORY_TABS: Array<{ key: string; label: string }> = [
  { key: "all", label: "All Categories" },
  { key: "umrah", label: "Umrah" },
  { key: "ksa_one_way", label: "KSA One-Way" },
  { key: "uae_one_way", label: "UAE" },
  { key: "gulf_other", label: "Gulf" },
  { key: "uk_other", label: "UK" },
]

const STATUS_FILTER_ITEMS = [
  { value: "all", label: "All Statuses" },
  { value: "open", label: "Open" },
  { value: "filling_fast", label: "Filling Fast" },
  { value: "sold_out", label: "Sold Out" },
  { value: "closed", label: "Closed" },
]

type TicketVisibilityFilter = "live" | "hidden" | "all"

const TICKET_STATUS_PILLS: Array<{
  value: TicketVisibilityFilter
  label: string
}> = [
  { value: "live", label: "Active" },
  { value: "hidden", label: "Hidden" },
  { value: "all", label: "All" },
]

function toTicketServerStatusFilter(
  v: TicketVisibilityFilter
): StudioPackageStatusFilter {
  if (v === "live") return "active"
  if (v === "hidden") return "inactive"
  return "all"
}

function fromTicketServerStatusFilter(
  s: StudioPackageStatusFilter | undefined,
  fallback: TicketVisibilityFilter
): TicketVisibilityFilter {
  if (s === "active") return "live"
  if (s === "inactive") return "hidden"
  if (s === "all") return "all"
  return fallback
}

const ticketColumnHelper = createDataTableColumnHelper<GroupTicketRecord>()

const STATUS_BADGE_MAP: Record<GroupTicketRecord["status"], string> = {
  open: "border-status-success-border bg-status-success-bg text-status-success",
  filling_fast:
    "border-status-warning-border bg-status-warning-bg text-status-warning",
  sold_out:
    "border-status-danger-border bg-status-danger-bg text-status-danger",
  closed: "border-border bg-secondary text-muted-foreground",
}

function addDaysToIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map((p) => Number.parseInt(p, 10))
  const utc = new Date(
    Date.UTC(parts[0] || 2026, (parts[1] || 1) - 1, (parts[2] || 1) + days)
  )
  return [
    String(utc.getUTCFullYear()).padStart(4, "0"),
    String(utc.getUTCMonth() + 1).padStart(2, "0"),
    String(utc.getUTCDate()).padStart(2, "0"),
  ].join("-")
}

function GroupTicketFormBody({
  ticket,
  airlines,
  departureCities,
  todayPktIso,
  isSuperAdmin,
  onCancel,
  onSaved,
}: {
  ticket: GroupTicketRecord | null
  airlines: { id: string; name: string; iataCode: string }[]
  departureCities: { id: string; cityName: string; airportCode: string }[]
  todayPktIso: string
  isSuperAdmin: boolean
  onCancel: () => void
  onSaved: (savedTicket: GroupTicketRecord) => void
}) {
  const [ticketCode, setTicketCode] = React.useState(
    ticket?.ticketCode ?? `ART-TKT-${todayPktIso.replace(/-/g, "").slice(2, 6)}`
  )
  const [slug, setSlug] = React.useState(ticket?.slug ?? "")
  const [category, setCategory] = React.useState<GroupTicketRecord["category"]>(
    ticket?.category ?? "umrah"
  )
  const [isRoundTrip, setIsRoundTrip] = React.useState(
    ticket?.isRoundTrip ?? true
  )
  const [departureCityId, setDepartureCityId] = React.useState(
    ticket?.departureCityId ?? departureCities[0]?.id ?? ""
  )
  const [originCode, setOriginCode] = React.useState(
    ticket?.originCode ?? departureCities[0]?.airportCode ?? "LHE"
  )
  const [destinationCode, setDestinationCode] = React.useState(
    ticket?.destinationCode ?? "JED"
  )
  const [sector, setSector] = React.useState(
    ticket?.sector ?? "LHE-JED / JED-LHE"
  )
  const [airlineId, setAirlineId] = React.useState(
    ticket?.airlineId ?? airlines[0]?.id ?? ""
  )
  const [airlineNameSnapshot, setAirlineNameSnapshot] = React.useState(
    ticket?.airlineNameSnapshot ?? airlines[0]?.name ?? "Saudia Airlines"
  )
  const [outboundFlightNumber, setOutboundFlightNumber] = React.useState(
    ticket?.outboundFlightNumber ?? "SV-739"
  )
  const [outboundDate, setOutboundDate] = React.useState(
    ticket?.outboundDate ?? addDaysToIso(todayPktIso, 20)
  )
  const [outboundTime, setOutboundTime] = React.useState(
    ticket?.outboundTime ?? "04:15"
  )
  const [returnFlightNumber, setReturnFlightNumber] = React.useState(
    ticket?.returnFlightNumber ?? "SV-738"
  )
  const [returnDate, setReturnDate] = React.useState(
    ticket?.returnDate ?? addDaysToIso(todayPktIso, 34)
  )
  const [returnTime, setReturnTime] = React.useState(
    ticket?.returnTime ?? "18:20"
  )
  const [baggageAllowance, setBaggageAllowance] = React.useState(
    ticket?.baggageAllowance ?? "23 KG x 2 + 7 KG Cabin"
  )
  const [mealIncluded, setMealIncluded] = React.useState(
    ticket?.mealIncluded ?? true
  )
  const [totalSeats, setTotalSeats] = React.useState(ticket?.totalSeats ?? 30)
  const [bookedSeats, setBookedSeats] = React.useState(ticket?.bookedSeats ?? 0)
  const [status, setStatus] = React.useState<GroupTicketRecord["status"]>(
    ticket?.status ?? "open"
  )
  const [adultPricePkr, setAdultPricePkr] = React.useState(
    ticket?.adultPricePkr ?? 155000
  )
  const [childPricePkr, setChildPricePkr] = React.useState(
    ticket?.childPricePkr ?? 130000
  )
  const [infantPricePkr, setInfantPricePkr] = React.useState(
    ticket?.infantPricePkr ?? 38000
  )
  const [netAdultPkr, setNetAdultPkr] = React.useState<string>(
    ticket?.netAdultPkr ? String(ticket.netAdultPkr) : ""
  )
  const [isFeatured, setIsFeatured] = React.useState(
    ticket?.isFeatured ?? false
  )
  const [isActive, setIsActive] = React.useState(ticket?.isActive ?? true)
  const [sortOrder, setSortOrder] = React.useState(ticket?.sortOrder ?? 0)
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaving(true)

    try {
      const parsedNetAdult =
        isSuperAdmin && netAdultPkr.trim()
          ? Math.max(0, Number.parseInt(netAdultPkr.trim(), 10) || 0)
          : undefined

      const res = await upsertGroupTicket({
        id: ticket?.id,
        slug: slug.trim() || undefined,
        ticketCode: ticketCode.trim().toUpperCase(),
        category,
        isRoundTrip,
        departureCityId: departureCityId || null,
        originCode: originCode.trim().toUpperCase(),
        destinationCode: destinationCode.trim().toUpperCase(),
        sector: sector.trim(),
        airlineId: airlineId || null,
        airlineNameSnapshot: airlineNameSnapshot.trim() || "Airline TBA",
        outboundFlightNumber: outboundFlightNumber.trim().toUpperCase(),
        outboundDate,
        outboundTime: outboundTime.trim() || null,
        returnFlightNumber: isRoundTrip
          ? returnFlightNumber.trim().toUpperCase() || null
          : null,
        returnDate: isRoundTrip ? returnDate || null : null,
        returnTime: isRoundTrip ? returnTime.trim() || null : null,
        baggageAllowance: baggageAllowance.trim() || null,
        mealIncluded,
        totalSeats: Math.max(1, totalSeats),
        bookedSeats: Math.max(0, bookedSeats),
        status,
        adultPricePkr: Math.max(1, adultPricePkr),
        childPricePkr: Math.max(0, childPricePkr),
        infantPricePkr: Math.max(0, infantPricePkr),
        ...(parsedNetAdult !== undefined
          ? { netAdultPkr: parsedNetAdult }
          : {}),
        isFeatured,
        isActive,
        sortOrder,
      })

      if (!res.success || !res.data) {
        setError(res.error || "Failed to save group ticket.")
        return
      }

      const selectedCity =
        departureCities.find((c) => c.id === res.data.departureCityId) ?? null
      const selectedAirline =
        airlines.find((a) => a.id === res.data.airlineId) ?? null

      onSaved({
        ...res.data,
        mealIncluded: res.data.mealIncluded ?? false,
        airline: selectedAirline,
        departureCity: selectedCity,
        supplier: ticket?.supplier ?? null,
      })
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to save group ticket."
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="font-sans text-base font-bold text-foreground">
          {ticket
            ? `Edit Ticket ${ticket.ticketCode}`
            : "Add Group Ticket Block"}
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          Manage confirmed airline seat blocks for Umrah, KSA one-way, UAE, or
          international group sectors.
        </DialogDescription>
      </DialogHeader>

      {error && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg p-2.5 text-xs font-medium text-status-danger"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <AlertDescription className="text-xs text-current">
            {error}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-code" className="text-xs font-semibold">
            Ticket Code *
          </Label>
          <Input
            id="gt-code"
            value={ticketCode}
            onChange={(e) => setTicketCode(e.target.value.toUpperCase())}
            placeholder="ART-TKT-LHE-JED-01"
            className="h-8 font-mono text-xs font-bold"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-category" className="text-xs font-semibold">
            Sector Category
          </Label>
          <NativeSelect
            id="gt-category"
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as GroupTicketRecord["category"])
            }
            className="w-full [&_select]:h-8 [&_select]:bg-card [&_select]:text-xs"
          >
            <NativeSelectOption value="umrah">Umrah Sectors</NativeSelectOption>
            <NativeSelectOption value="ksa_one_way">
              KSA One-Way
            </NativeSelectOption>
            <NativeSelectOption value="uae_one_way">
              UAE One-Way
            </NativeSelectOption>
            <NativeSelectOption value="gulf_other">
              Gulf Sectors
            </NativeSelectOption>
            <NativeSelectOption value="uk_other">
              UK &amp; Other
            </NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-slug" className="text-xs font-semibold">
            Slug (optional)
          </Label>
          <Input
            id="gt-slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            placeholder="auto-generated-from-code"
            className="h-8 font-mono text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-city" className="text-xs font-semibold">
            Gateway City
          </Label>
          <NativeSelect
            id="gt-city"
            value={departureCityId}
            onChange={(e) => {
              const nextId = e.target.value
              setDepartureCityId(nextId)
              const matched = departureCities.find((c) => c.id === nextId)
              if (matched) {
                setOriginCode(matched.airportCode)
                setSector(
                  isRoundTrip
                    ? `${matched.airportCode}-${destinationCode} / ${destinationCode}-${matched.airportCode}`
                    : `${matched.airportCode}-${destinationCode}`
                )
              }
            }}
            className="w-full [&_select]:h-8 [&_select]:bg-card [&_select]:text-xs"
          >
            <NativeSelectOption value="">Custom Origin</NativeSelectOption>
            {departureCities.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>
                {c.cityName} ({c.airportCode})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-origin" className="text-xs font-semibold">
            Origin IATA *
          </Label>
          <Input
            id="gt-origin"
            value={originCode}
            onChange={(e) => setOriginCode(e.target.value.toUpperCase())}
            maxLength={8}
            className="h-8 font-mono text-xs"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-dest" className="text-xs font-semibold">
            Dest IATA *
          </Label>
          <Input
            id="gt-dest"
            value={destinationCode}
            onChange={(e) => setDestinationCode(e.target.value.toUpperCase())}
            maxLength={8}
            className="h-8 font-mono text-xs"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-sector" className="text-xs font-semibold">
            Sector Label *
          </Label>
          <Input
            id="gt-sector"
            value={sector}
            onChange={(e) => setSector(e.target.value.toUpperCase())}
            placeholder="LHE-JED / JED-LHE"
            className="h-8 font-mono text-xs"
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-airline" className="text-xs font-semibold">
            Airline Partner
          </Label>
          <NativeSelect
            id="gt-airline"
            value={airlineId}
            onChange={(e) => {
              const nextId = e.target.value
              setAirlineId(nextId)
              const matched = airlines.find((a) => a.id === nextId)
              if (matched) setAirlineNameSnapshot(matched.name)
            }}
            className="w-full [&_select]:h-8 [&_select]:bg-card [&_select]:text-xs"
          >
            <NativeSelectOption value="">
              Custom / Snapshot Carrier
            </NativeSelectOption>
            {airlines.map((a) => (
              <NativeSelectOption key={a.id} value={a.id}>
                {a.name} ({a.iataCode})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-airline-name" className="text-xs font-semibold">
            Display Airline Name *
          </Label>
          <Input
            id="gt-airline-name"
            value={airlineNameSnapshot}
            onChange={(e) => setAirlineNameSnapshot(e.target.value)}
            className="h-8 text-xs"
            required
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-secondary/50 px-3 py-2">
        <div className="flex items-center gap-2">
          <Switch
            id="gt-roundtrip"
            checked={isRoundTrip}
            onCheckedChange={setIsRoundTrip}
          />
          <Label
            htmlFor="gt-roundtrip"
            className="cursor-pointer text-xs font-semibold"
          >
            Round-Trip Sector
          </Label>
        </div>

        <div className="flex items-center gap-2">
          <Switch
            id="gt-meal"
            checked={mealIncluded}
            onCheckedChange={setMealIncluded}
          />
          <Label
            htmlFor="gt-meal"
            className="cursor-pointer text-xs font-semibold"
          >
            Meal Included
          </Label>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-lg bg-secondary/40 p-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-out-flt" className="text-xs font-semibold">
            Outbound Flight *
          </Label>
          <Input
            id="gt-out-flt"
            value={outboundFlightNumber}
            onChange={(e) =>
              setOutboundFlightNumber(e.target.value.toUpperCase())
            }
            className="h-8 bg-card font-mono text-xs"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-out-date" className="text-xs font-semibold">
            Outbound Date *
          </Label>
          <Input
            id="gt-out-date"
            type="date"
            value={outboundDate}
            onChange={(e) => setOutboundDate(e.target.value)}
            className="h-8 bg-card font-mono text-xs"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-out-time" className="text-xs font-semibold">
            Departure Time
          </Label>
          <Input
            id="gt-out-time"
            value={outboundTime}
            onChange={(e) => setOutboundTime(e.target.value)}
            placeholder="04:15"
            className="h-8 bg-card font-mono text-xs"
          />
        </div>

        {isRoundTrip && (
          <>
            <div className="flex flex-col gap-1">
              <Label htmlFor="gt-ret-flt" className="text-xs font-semibold">
                Return Flight
              </Label>
              <Input
                id="gt-ret-flt"
                value={returnFlightNumber}
                onChange={(e) =>
                  setReturnFlightNumber(e.target.value.toUpperCase())
                }
                className="h-8 bg-card font-mono text-xs"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="gt-ret-date" className="text-xs font-semibold">
                Return Date
              </Label>
              <Input
                id="gt-ret-date"
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                className="h-8 bg-card font-mono text-xs"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="gt-ret-time" className="text-xs font-semibold">
                Return Time
              </Label>
              <Input
                id="gt-ret-time"
                value={returnTime}
                onChange={(e) => setReturnTime(e.target.value)}
                placeholder="18:20"
                className="h-8 bg-card font-mono text-xs"
              />
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor="gt-baggage" className="text-xs font-semibold">
            Baggage Allowance
          </Label>
          <Input
            id="gt-baggage"
            value={baggageAllowance}
            onChange={(e) => setBaggageAllowance(e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-total-seats" className="text-xs font-semibold">
            Total Seats *
          </Label>
          <Input
            id="gt-total-seats"
            type="number"
            min={Math.max(1, bookedSeats)}
            value={totalSeats}
            onChange={(e) =>
              setTotalSeats(
                Math.max(1, Number.parseInt(e.target.value, 10) || 1)
              )
            }
            className="h-8 font-mono text-xs tabular-nums"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-status" className="text-xs font-semibold">
            Status
          </Label>
          <NativeSelect
            id="gt-status"
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as GroupTicketRecord["status"])
            }
            className="w-full [&_select]:h-8 [&_select]:bg-card [&_select]:text-xs"
          >
            <NativeSelectOption value="open">Open</NativeSelectOption>
            <NativeSelectOption value="filling_fast">
              Filling Fast
            </NativeSelectOption>
            <NativeSelectOption value="sold_out">Sold Out</NativeSelectOption>
            <NativeSelectOption value="closed">Closed</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>

      {ticket && (
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-booked-seats" className="text-xs font-semibold">
            Booked Seats (Locked)
          </Label>
          <Input
            id="gt-booked-seats"
            type="number"
            readOnly
            value={bookedSeats}
            onChange={(e) => setBookedSeats(Number(e.target.value) || 0)}
            className="h-8 w-32 bg-secondary/60 font-mono text-xs tabular-nums"
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 rounded-lg bg-secondary/50 p-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-adult-pkr" className="text-xs font-semibold">
            Adult Retail (PKR) *
          </Label>
          <Input
            id="gt-adult-pkr"
            type="number"
            min={1}
            value={adultPricePkr}
            onChange={(e) =>
              setAdultPricePkr(
                Math.max(1, Number.parseInt(e.target.value, 10) || 1)
              )
            }
            className="h-8 bg-card font-mono text-xs font-bold tabular-nums"
            required
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-child-pkr" className="text-xs font-semibold">
            Child Retail (PKR)
          </Label>
          <Input
            id="gt-child-pkr"
            type="number"
            min={0}
            value={childPricePkr}
            onChange={(e) =>
              setChildPricePkr(
                Math.max(0, Number.parseInt(e.target.value, 10) || 0)
              )
            }
            className="h-8 bg-card font-mono text-xs tabular-nums"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="gt-infant-pkr" className="text-xs font-semibold">
            Infant Retail (PKR)
          </Label>
          <Input
            id="gt-infant-pkr"
            type="number"
            min={0}
            value={infantPricePkr}
            onChange={(e) =>
              setInfantPricePkr(
                Math.max(0, Number.parseInt(e.target.value, 10) || 0)
              )
            }
            className="h-8 bg-card font-mono text-xs tabular-nums"
          />
        </div>
      </div>

      {isSuperAdmin && (
        <div className="flex flex-col gap-1 rounded-lg border border-dashed border-gold-border bg-accent/30 p-3">
          <Label htmlFor="gt-net-adult" className="text-xs font-semibold">
            Super Admin · Vendor Net Adult Cost (PKR, optional)
          </Label>
          <Input
            id="gt-net-adult"
            type="number"
            min={0}
            value={netAdultPkr}
            onChange={(e) => setNetAdultPkr(e.target.value)}
            placeholder="e.g. 148000"
            className="h-8 bg-card font-mono text-xs tabular-nums"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Switch
              id="gt-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
            <Label htmlFor="gt-active" className="cursor-pointer text-xs">
              Live on Website
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="gt-featured"
              checked={isFeatured}
              onCheckedChange={setIsFeatured}
            />
            <Label htmlFor="gt-featured" className="cursor-pointer text-xs">
              Featured
            </Label>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Label htmlFor="gt-sort" className="text-xs">
            Sort:
          </Label>
          <Input
            id="gt-sort"
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
            className="h-8 w-16 font-mono text-xs tabular-nums"
          />
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={onCancel}
          className="cursor-pointer text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={saving}
          className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {saving && (
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span>{ticket ? "Save Ticket Changes" : "Publish Group Ticket"}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function GroupTicketsWorkbenchClient({
  initialTickets,
  airlines,
  departureCities,
  todayPktIso,
  isSuperAdmin = false,
  initialPagination,
  initialStatusFilter,
  suppliers: supplierOptionsProp = [],
}: GroupTicketsWorkbenchClientProps) {
  const queryClient = useSafeQueryClient()
  const router = useRouter()
  const isServerPaginated = Boolean(initialPagination)

  const [tickets, setTickets] =
    React.useState<GroupTicketRecord[]>(initialTickets)
  const [prevInitial, setPrevInitial] = React.useState(initialTickets)
  if (prevInitial !== initialTickets) {
    setPrevInitial(initialTickets)
    setTickets(initialTickets)
  }

  const [serverMeta, setServerMeta] = React.useState<StudioPaginationMeta>(
    () =>
      initialPagination ?? {
        page: 1,
        pageSize: TICKETS_PER_PAGE,
        totalCount: initialTickets.length,
        totalPages: Math.max(
          1,
          Math.ceil(initialTickets.length / TICKETS_PER_PAGE)
        ),
      }
  )
  const [prevInitialPagination, setPrevInitialPagination] =
    React.useState(initialPagination)
  if (prevInitialPagination !== initialPagination) {
    setPrevInitialPagination(initialPagination)
    if (initialPagination) {
      setServerMeta(initialPagination)
    }
  }

  const defaultVisibility: TicketVisibilityFilter = isServerPaginated
    ? "live"
    : "all"

  const [searchQuery, setSearchQuery] = React.useState("")
  const [categoryFilter, setCategoryFilter] = React.useState<string>("all")
  const [originFilter, setOriginFilter] = React.useState<string>("all")
  const [airlineFilter, setAirlineFilter] = React.useState<string>("all")
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [visibilityFilter, setVisibilityFilter] =
    React.useState<TicketVisibilityFilter>(() =>
      fromTicketServerStatusFilter(initialStatusFilter, defaultVisibility)
    )
  const [supplierFilter, setSupplierFilter] = React.useState<string>("all")
  const [isFetchingPage, setIsFetchingPage] = React.useState(false)
  const fetchRequestIdRef = React.useRef(0)
  const searchDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null
  )

  React.useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current)
      }
    }
  }, [])

  const runServerQuery = React.useCallback(
    async (params: {
      page: number
      search: string
      category: string
      originCode: string
      airlineName: string
      ticketStatus: string
      visibility: TicketVisibilityFilter
      supplierId: string
    }) => {
      if (!isServerPaginated) return
      const reqId = ++fetchRequestIdRef.current
      setIsFetchingPage(true)
      try {
        const res = await queryStudioTicketsPageAction({
          page: params.page,
          pageSize: serverMeta.pageSize,
          search: params.search,
          category: params.category as StudioTicketCategoryFilter,
          originCode: params.originCode,
          airlineName: params.airlineName,
          ticketStatus: params.ticketStatus as StudioTicketSeatStatusFilter,
          statusFilter: toTicketServerStatusFilter(params.visibility),
          supplierId: isSuperAdmin ? params.supplierId : "all",
        })
        if (reqId !== fetchRequestIdRef.current) return
        if (!res.success) {
          toast.add({
            title: "Failed to load group tickets",
            description: res.error,
            type: "error",
          })
          return
        }
        setTickets(res.items)
        setServerMeta({
          page: res.page,
          pageSize: res.pageSize,
          totalCount: res.totalCount,
          totalPages: res.totalPages,
        })
      } catch (err: unknown) {
        if (reqId !== fetchRequestIdRef.current) return
        toast.add({
          title: "Failed to load group tickets",
          description:
            err instanceof Error
              ? err.message
              : "Network error loading group tickets.",
          type: "error",
        })
      } finally {
        if (reqId === fetchRequestIdRef.current) {
          setIsFetchingPage(false)
        }
      }
    },
    [isServerPaginated, isSuperAdmin, serverMeta.pageSize]
  )

  const [notice, setNotice] = React.useState<{
    type: "success" | "info" | "error"
    text: string
  } | null>(null)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editingTicket, setEditingTicket] =
    React.useState<GroupTicketRecord | null>(null)
  const [dialogSession, setDialogSession] = React.useState(0)
  const [deleteTarget, setDeleteTarget] =
    React.useState<GroupTicketRecord | null>(null)

  const originOptions = React.useMemo(() => {
    const codes = new Set<string>()
    for (const c of departureCities) {
      if (c.airportCode) codes.add(c.airportCode.toUpperCase())
    }
    for (const t of tickets) {
      if (t.originCode) codes.add(t.originCode.toUpperCase())
    }
    return Array.from(codes).sort((a, b) => a.localeCompare(b))
  }, [tickets, departureCities])

  const originSelectItems = React.useMemo(
    () => [
      { value: "all", label: "All Origins" },
      ...originOptions.map((code) => ({ value: code, label: code })),
    ],
    [originOptions]
  )

  const airlineOptions = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const t of tickets) {
      const name = t.airline?.name ?? t.airlineNameSnapshot
      if (name) {
        map.set(name.toLowerCase(), name)
      }
    }
    for (const a of airlines) {
      if (a.name && !map.has(a.name.toLowerCase())) {
        map.set(a.name.toLowerCase(), a.name)
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [tickets, airlines])

  const airlineSelectItems = React.useMemo(
    () => [
      { value: "all", label: "All Airlines" },
      ...airlineOptions.map((name) => ({ value: name, label: name })),
    ],
    [airlineOptions]
  )

  const supplierOptions = React.useMemo(() => {
    if (!isSuperAdmin) return []
    const map = new Map<string, { id: string; name: string }>()
    for (const s of supplierOptionsProp) {
      map.set(s.id, { id: s.id, name: s.name })
    }
    for (const t of tickets) {
      if (t.supplier) {
        map.set(t.supplier.id, {
          id: t.supplier.id,
          name: t.supplier.name,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [supplierOptionsProp, tickets, isSuperAdmin])

  const supplierSelectItems = React.useMemo(
    () => [
      { value: "all", label: "All Suppliers" },
      ...supplierOptions.map((s) => ({ value: s.id, label: s.name })),
      { value: "manual", label: "Manual" },
    ],
    [supplierOptions]
  )

  const filteredTickets = React.useMemo(() => {
    if (isServerPaginated) {
      return tickets
    }
    return tickets.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) {
        return false
      }
      if (
        originFilter !== "all" &&
        t.originCode.toUpperCase() !== originFilter
      ) {
        return false
      }
      if (airlineFilter !== "all") {
        const ticketAirline = (
          t.airline?.name ??
          t.airlineNameSnapshot ??
          ""
        ).toLowerCase()
        if (ticketAirline !== airlineFilter.toLowerCase()) {
          return false
        }
      }
      if (statusFilter !== "all" && t.status !== statusFilter) {
        return false
      }
      if (visibilityFilter === "live" && !t.isActive) return false
      if (visibilityFilter === "hidden" && t.isActive) return false

      if (isSuperAdmin && supplierFilter !== "all") {
        if (supplierFilter === "manual") {
          if (t.supplierId || t.supplier) return false
        } else if (
          t.supplier?.id !== supplierFilter &&
          t.supplierId !== supplierFilter
        ) {
          return false
        }
      }

      return true
    })
  }, [
    isServerPaginated,
    tickets,
    categoryFilter,
    originFilter,
    airlineFilter,
    statusFilter,
    visibilityFilter,
    supplierFilter,
    isSuperAdmin,
  ])

  const totalDisplayCount = isServerPaginated
    ? serverMeta.totalCount
    : filteredTickets.length

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    categoryFilter !== "all" ||
    originFilter !== "all" ||
    airlineFilter !== "all" ||
    statusFilter !== "all" ||
    visibilityFilter !== defaultVisibility ||
    supplierFilter !== "all"

  const resetAllFilters = React.useCallback(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }
    setSearchQuery("")
    setCategoryFilter("all")
    setOriginFilter("all")
    setAirlineFilter("all")
    setStatusFilter("all")
    setVisibilityFilter(defaultVisibility)
    setSupplierFilter("all")
    if (isServerPaginated) {
      void runServerQuery({
        page: 1,
        search: "",
        category: "all",
        originCode: "all",
        airlineName: "all",
        ticketStatus: "all",
        visibility: defaultVisibility,
        supplierId: "all",
      })
    }
  }, [defaultVisibility, isServerPaginated, runServerQuery])

  function handleSearchChange(nextVal: string) {
    setSearchQuery(nextVal)
    if (!isServerPaginated) return
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }
    searchDebounceRef.current = setTimeout(() => {
      void runServerQuery({
        page: 1,
        search: nextVal,
        category: categoryFilter,
        originCode: originFilter,
        airlineName: airlineFilter,
        ticketStatus: statusFilter,
        visibility: visibilityFilter,
        supplierId: supplierFilter,
      })
    }, 280)
  }

  const toggleMutation = useMutation(
    {
      mutationFn: async ({
        ticket,
        nextActive,
      }: {
        ticket: GroupTicketRecord
        nextActive: boolean
      }) => {
        const res = await toggleInventoryActiveAction({
          itemType: "group_ticket",
          id: ticket.id,
          isActive: nextActive,
        })
        if (!res.success) {
          throw new Error(res.error || "Failed to toggle ticket visibility.")
        }
        return { ticket, nextActive }
      },
      onMutate: () => {
        setNotice(null)
      },
      onSuccess: ({ ticket, nextActive }) => {
        setTickets((prev) =>
          prev.map((item) =>
            item.id === ticket.id ? { ...item, isActive: nextActive } : item
          )
        )
        const text = `Group ticket ${ticket.ticketCode} (${ticket.sector}) is now ${nextActive ? "Live on Website" : "Hidden"}.`
        setNotice({ type: "info", text })
        toast.add({
          title: nextActive ? "Ticket block published" : "Ticket block hidden",
          description: text,
          type: "success",
        })
        if (isServerPaginated) {
          void runServerQuery({
            page: serverMeta.page,
            search: searchQuery,
            category: categoryFilter,
            originCode: originFilter,
            airlineName: airlineFilter,
            ticketStatus: statusFilter,
            visibility: visibilityFilter,
            supplierId: supplierFilter,
          })
        }
        router.refresh()
      },
      onError: (err) => {
        const text =
          err instanceof Error
            ? err.message
            : "Failed to toggle ticket visibility."
        setNotice({ type: "error", text })
        toast.add({
          title: "Visibility toggle failed",
          description: text,
          type: "error",
        })
      },
    },
    queryClient
  )

  const deleteMutation = useMutation(
    {
      mutationFn: async (target: GroupTicketRecord) => {
        const res = await deleteGroupTicket(target.id)
        return { target, res }
      },
      onMutate: () => {
        setNotice(null)
      },
      onSuccess: ({ target, res }) => {
        if (res.softDeleted) {
          setTickets((prev) =>
            prev.map((item) =>
              item.id === target.id
                ? { ...item, isActive: false, status: "closed" }
                : item
            )
          )
          setNotice({ type: "info", text: res.error })
          toast.add({
            title: "Ticket block archived",
            description: res.error,
            type: "info",
          })
          setDeleteTarget(null)
          if (isServerPaginated) {
            void runServerQuery({
              page: serverMeta.page,
              search: searchQuery,
              category: categoryFilter,
              originCode: originFilter,
              airlineName: airlineFilter,
              ticketStatus: statusFilter,
              visibility: visibilityFilter,
              supplierId: supplierFilter,
            })
          }
          router.refresh()
          return
        }
        if (!res.success) {
          const text = res.error || "Failed to delete ticket."
          setNotice({ type: "error", text })
          toast.add({ title: "Delete failed", description: text, type: "error" })
          setDeleteTarget(null)
          return
        }
        setTickets((prev) => prev.filter((item) => item.id !== target.id))
        const text = `Deleted group ticket ${target.ticketCode}.`
        setNotice({ type: "success", text })
        toast.add({
          title: "Ticket block deleted",
          description: text,
          type: "success",
        })
        setDeleteTarget(null)
        if (isServerPaginated) {
          void runServerQuery({
            page: serverMeta.page,
            search: searchQuery,
            category: categoryFilter,
            originCode: originFilter,
            airlineName: airlineFilter,
            ticketStatus: statusFilter,
            visibility: visibilityFilter,
            supplierId: supplierFilter,
          })
        }
        router.refresh()
      },
      onError: (err) => {
        const text =
          err instanceof Error ? err.message : "Failed to delete ticket."
        setNotice({ type: "error", text })
        toast.add({ title: "Delete failed", description: text, type: "error" })
        setDeleteTarget(null)
      },
    },
    queryClient
  )

  const columns = React.useMemo<DataTableColumnDef<GroupTicketRecord>[]>(
    () => [
      ticketColumnHelper.accessor(
        (row): unknown =>
          `${row.outboundDate} ${row.returnDate ?? ""} ${
            isSuperAdmin ? row.ticketCode : maskPublicVendorCode(row.ticketCode)
          }`,
        {
          id: "outboundDate",
          sortFn: (rowA, rowB) =>
            rowA.original.outboundDate.localeCompare(
              rowB.original.outboundDate
            ),
          header: ({ column }) => (
            <DataTableColumnHeader column={column} title="Date & Trip" />
          ),
          cell: ({ row }) => {
            const t = row.original
            const displayTicketCode = isSuperAdmin
              ? t.ticketCode
              : maskPublicVendorCode(t.ticketCode)
            return (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-bold text-foreground tabular-nums">
                    {t.outboundDate}
                  </span>
                  <Badge
                    variant="outline"
                    className="border-border bg-secondary/50 text-[10px] font-semibold text-foreground"
                  >
                    {t.isRoundTrip ? "Round-Trip" : "One-Way"}
                  </Badge>
                </div>
                {t.isRoundTrip && t.returnDate && (
                  <span className="text-[11px] text-muted-foreground">
                    Return:{" "}
                    <span className="font-mono tabular-nums">
                      {t.returnDate}
                    </span>
                  </span>
                )}
                <span className="font-mono text-[10px] text-muted-foreground">
                  {displayTicketCode}
                </span>
              </div>
            )
          },
        }
      ),
      ticketColumnHelper.accessor(
        (row): unknown =>
          `${row.airline?.name ?? row.airlineNameSnapshot} ${row.airline?.iataCode ?? ""} ${row.outboundFlightNumber} ${row.returnFlightNumber ?? ""}`,
        {
          id: "airline",
          sortFn: (rowA, rowB) =>
            (
              rowA.original.airline?.name ?? rowA.original.airlineNameSnapshot
            ).localeCompare(
              rowB.original.airline?.name ?? rowB.original.airlineNameSnapshot
            ),
          header: ({ column }) => (
            <DataTableColumnHeader column={column} title="Airline & Flight #" />
          ),
          cell: ({ row }) => {
            const t = row.original
            return (
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {t.airline?.iataCode && (
                    <span className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                      {t.airline.iataCode}
                    </span>
                  )}
                  <span className="font-semibold text-foreground">
                    {t.airline?.name ?? t.airlineNameSnapshot}
                  </span>
                  {isSuperAdmin && t.supplier && (
                    <Badge
                      variant="outline"
                      className="border-gold-border/70 bg-accent/35 font-mono text-[10px] font-semibold text-gold-text"
                    >
                      {t.supplier.codePrefix}
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                  {t.outboundFlightNumber}
                  {t.outboundTime ? ` (${t.outboundTime})` : ""}
                  {t.isRoundTrip && t.returnFlightNumber
                    ? ` / ${t.returnFlightNumber}${t.returnTime ? ` (${t.returnTime})` : ""}`
                    : ""}
                </span>
              </div>
            )
          },
        }
      ),
      ticketColumnHelper.accessor(
        (row): unknown =>
          `${row.originCode} ${row.destinationCode} ${row.sector} ${CATEGORY_LABELS[row.category]}`,
        {
          id: "sector",
          sortFn: (rowA, rowB) =>
            rowA.original.sector.localeCompare(rowB.original.sector),
          header: ({ column }) => (
            <DataTableColumnHeader column={column} title="Sector" />
          ),
          cell: ({ row }) => {
            const t = row.original
            return (
              <div className="flex flex-col gap-1">
                <span className="font-mono font-bold text-primary">
                  {t.originCode} → {t.destinationCode}
                </span>
                <Badge
                  variant="outline"
                  className="w-fit text-[10px] font-medium text-muted-foreground"
                >
                  {CATEGORY_LABELS[t.category]}
                </Badge>
              </div>
            )
          },
        }
      ),
      ticketColumnHelper.display({
        id: "baggageMeal",
        header: "Baggage & Meal",
        cell: ({ row }) => {
          const t = row.original
          return (
            <div className="flex flex-col gap-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Luggage className="size-3 shrink-0" aria-hidden="true" />
                <span>{t.baggageAllowance || "Standard"}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Utensils className="size-3 shrink-0" aria-hidden="true" />
                <span>{t.mealIncluded ? "Meal Included" : "No Meal"}</span>
              </span>
            </div>
          )
        },
      }),
      ticketColumnHelper.accessor(
        (row): unknown => Math.max(0, row.totalSeats - row.bookedSeats),
        {
          id: "seatsLeft",
          sortFn: (rowA, rowB) =>
            Math.max(0, rowA.original.totalSeats - rowA.original.bookedSeats) -
            Math.max(0, rowB.original.totalSeats - rowB.original.bookedSeats),
          header: ({ column }) => (
            <DataTableColumnHeader column={column} title="Seats Left" />
          ),
          cell: ({ row }) => {
            const t = row.original
            const remaining = Math.max(0, t.totalSeats - t.bookedSeats)
            return (
              <div className="flex flex-col gap-1">
                <span className="font-mono tabular-nums">
                  <strong className="font-bold text-foreground">
                    {remaining}
                  </strong>{" "}
                  <span className="text-muted-foreground">
                    / {t.totalSeats}
                  </span>
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "w-fit text-[10px] font-semibold capitalize",
                    STATUS_BADGE_MAP[t.status]
                  )}
                >
                  {t.status.replace("_", " ")}
                </Badge>
              </div>
            )
          },
        }
      ),
      ticketColumnHelper.accessor((row): unknown => row.adultPricePkr, {
        id: "adultPricePkr",
        sortFn: (rowA, rowB) =>
          rowA.original.adultPricePkr - rowB.original.adultPricePkr,
        header: ({ column }) => (
          <div className="flex justify-end">
            <DataTableColumnHeader column={column} title="Pricing" />
          </div>
        ),
        cell: ({ row }) => {
          const t = row.original
          const netAdult = t.netAdultPkr ?? null
          const hasNet = isSuperAdmin && netAdult !== null && netAdult > 0
          const profit = hasNet ? t.adultPricePkr - netAdult : null
          return (
            <div className="flex flex-col items-end gap-0.5">
              {hasNet && profit !== null ? (
                <>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-muted-foreground">
                      Net{" "}
                      <span className="font-mono tabular-nums">
                        {netAdult.toLocaleString("en-PK")}
                      </span>
                    </span>
                    <span className="text-muted-foreground">→</span>
                    <span className="text-xs font-bold text-primary">
                      PKR{" "}
                      <span className="font-mono tabular-nums">
                        {t.adultPricePkr.toLocaleString("en-PK")}
                      </span>
                    </span>
                  </div>
                  <span className="rounded-full border border-status-success-border bg-status-success-bg px-1.5 py-0.5 text-[10px] font-semibold text-status-success">
                    <span className="font-mono tabular-nums">
                      +{profit.toLocaleString("en-PK")}
                    </span>{" "}
                    profit
                  </span>
                </>
              ) : (
                <span className="text-xs font-bold text-primary">
                  Adt: PKR{" "}
                  <span className="font-mono tabular-nums">
                    {t.adultPricePkr.toLocaleString("en-PK")}
                  </span>
                </span>
              )}
              <span className="text-[10px] text-muted-foreground">
                Chd:{" "}
                {t.childPricePkr > 0 ? (
                  <span className="font-mono tabular-nums">
                    {t.childPricePkr.toLocaleString("en-PK")}
                  </span>
                ) : (
                  "Adult"
                )}{" "}
                · Inf:{" "}
                {t.infantPricePkr > 0 ? (
                  <span className="font-mono tabular-nums">
                    {t.infantPricePkr.toLocaleString("en-PK")}
                  </span>
                ) : (
                  "On Req"
                )}
              </span>
            </div>
          )
        },
      }),
      ticketColumnHelper.accessor((row): unknown => row.isActive, {
        id: "isActive",
        sortFn: (rowA, rowB) =>
          Number(rowB.original.isActive) - Number(rowA.original.isActive),
        header: ({ column }) => (
          <div className="flex justify-center">
            <DataTableColumnHeader column={column} title="Live / Hidden" />
          </div>
        ),
        cell: ({ row }) => {
          const t = row.original
          const isToggleBusy =
            toggleMutation.isPending &&
            toggleMutation.variables?.ticket.id === t.id
          return (
            <div className="flex justify-center">
              {isSuperAdmin ? (
                <div className="inline-flex items-center gap-2">
                  <Switch
                    checked={t.isActive}
                    disabled={isToggleBusy}
                    aria-label={`Toggle ${t.ticketCode} visibility`}
                    onCheckedChange={() =>
                      toggleMutation.mutate({
                        ticket: t,
                        nextActive: !t.isActive,
                      })
                    }
                  />
                  <span
                    className={cn(
                      "text-[11px] font-semibold",
                      t.isActive
                        ? "text-status-success"
                        : "text-muted-foreground"
                    )}
                  >
                    {t.isActive ? "Live" : "Hidden"}
                  </span>
                </div>
              ) : (
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[11px] font-semibold",
                    t.isActive
                      ? "border-status-success-border bg-status-success-bg text-status-success"
                      : "border-border bg-secondary text-muted-foreground"
                  )}
                >
                  {t.isActive ? "Live" : "Hidden"}
                </Badge>
              )}
            </div>
          )
        },
      }),
      ...(isSuperAdmin
        ? [
            ticketColumnHelper.display({
              id: "actions",
              header: () => <div className="text-right font-medium">Edit</div>,
              cell: ({ row }) => {
                const t = row.original
                return (
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Edit ticket ${t.ticketCode}`}
                      onClick={() => {
                        setEditingTicket(t)
                        setDialogSession((n) => n + 1)
                        setDialogOpen(true)
                      }}
                      className="cursor-pointer text-muted-foreground hover:text-foreground active:bg-secondary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Edit2 className="size-3.5" aria-hidden="true" />
                    </Button>

                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Delete ticket ${t.ticketCode}`}
                      onClick={() => setDeleteTarget(t)}
                      className="cursor-pointer text-status-danger hover:bg-status-danger-bg hover:text-status-danger active:bg-status-danger-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                )
              },
            }),
          ]
        : []),
    ],
    [isSuperAdmin, toggleMutation]
  )

  return (
    <div className="flex flex-col gap-4">
      {notice && (
        <Alert
          variant={notice.type === "error" ? "destructive" : "default"}
          className={cn(
            "px-4 py-2.5 text-xs font-medium",
            notice.type === "error"
              ? "border-status-danger-border bg-status-danger-bg text-status-danger"
              : notice.type === "info"
                ? "border-status-info-border bg-status-info-bg text-status-info"
                : "border-status-success-border bg-status-success-bg text-status-success"
          )}
        >
          {notice.type === "error" ? (
            <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          )}
          <AlertDescription className="text-xs text-current">
            {notice.text}
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setNotice(null)}
              className="cursor-pointer text-xs font-semibold underline"
            >
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* Sector Category Tabs & Meta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-2xs">
        <Tabs
          value={categoryFilter}
          onValueChange={(value) => {
            if (typeof value === "string") {
              setCategoryFilter(value)
              if (isServerPaginated) {
                void runServerQuery({
                  page: 1,
                  search: searchQuery,
                  category: value,
                  originCode: originFilter,
                  airlineName: airlineFilter,
                  ticketStatus: statusFilter,
                  visibility: visibilityFilter,
                  supplierId: supplierFilter,
                })
              }
            }
          }}
        >
          <TabsList
            aria-label="Filter group tickets by category"
            className="no-scrollbar h-auto flex-nowrap overflow-x-auto bg-secondary/70 p-1"
          >
            {CATEGORY_TABS.map((cat) => (
              <TabsTrigger
                key={cat.key}
                value={cat.key}
                className={cn(
                  "flex-none cursor-pointer px-2.5 py-1 text-xs font-medium",
                  categoryFilter === cat.key &&
                    "bg-primary font-semibold text-primary-foreground"
                )}
              >
                {cat.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {isFetchingPage && (
            <Loader2
              className="size-3.5 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          <span>
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {totalDisplayCount.toLocaleString("en-PK")}
            </span>{" "}
            blocks
          </span>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={resetAllFilters}
              className="cursor-pointer px-1 text-xs font-semibold text-primary underline"
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* TanStack DataTable */}
      <DataTable
        data={filteredTickets}
        columns={columns}
        getRowId={(row) => row.id}
        enableSearch={!isServerPaginated}
        enablePagination={!isServerPaginated}
        searchPlaceholder="Search flight #, sector, ticket code, airline…"
        defaultPageSize={20}
        pageSizeOptions={[20, 50, 100]}
        initialSorting={[{ id: "outboundDate", desc: false }]}
        emptyTitle="No group ticket blocks match your filters"
        emptyDescription="Switch status (Active / Hidden / All), clear active filters, or add a manual airline seat block."
        emptyAction={
          hasActiveFilters ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={resetAllFilters}
              className="cursor-pointer text-xs"
            >
              Clear Filters
            </Button>
          ) : undefined
        }
        toolbarSlot={
          <div className="flex flex-wrap items-center gap-2">
            {isServerPaginated && (
              <InputGroup className="h-8 w-full bg-card sm:w-64">
                <InputGroupAddon align="inline-start">
                  <Search aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Search flight #, sector, ticket code…"
                  aria-label="Search flight #, sector, ticket code, airline"
                  className="text-xs"
                />
                {searchQuery && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      aria-label="Clear ticket search"
                      onClick={() => handleSearchChange("")}
                    >
                      <X aria-hidden="true" />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
            )}

            <div
              role="group"
              aria-label="Filter tickets by status"
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-border bg-secondary/70 p-0.5"
            >
              {TICKET_STATUS_PILLS.map((opt) => {
                const active = visibilityFilter === opt.value
                return (
                  <Button
                    key={opt.value}
                    type="button"
                    size="xs"
                    variant={active ? "default" : "ghost"}
                    aria-pressed={active}
                    disabled={isFetchingPage}
                    onClick={() => {
                      setVisibilityFilter(opt.value)
                      if (isServerPaginated) {
                        void runServerQuery({
                          page: 1,
                          search: searchQuery,
                          category: categoryFilter,
                          originCode: originFilter,
                          airlineName: airlineFilter,
                          ticketStatus: statusFilter,
                          visibility: opt.value,
                          supplierId: supplierFilter,
                        })
                      }
                    }}
                    className={cn(
                      "h-6.5 cursor-pointer px-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50",
                      active
                        ? "bg-primary text-primary-foreground shadow-2xs active:bg-primary/85"
                        : "text-foreground hover:bg-background/80 active:bg-background/60"
                    )}
                  >
                    {opt.label}
                  </Button>
                )
              })}
            </div>

            <Select
              items={originSelectItems}
              value={originFilter}
              onValueChange={(value) => {
                if (value !== null) {
                  setOriginFilter(value)
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: 1,
                      search: searchQuery,
                      category: categoryFilter,
                      originCode: value,
                      airlineName: airlineFilter,
                      ticketStatus: statusFilter,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                }
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="Filter by origin airport"
                className="cursor-pointer bg-card text-xs font-medium"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {originSelectItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              items={airlineSelectItems}
              value={airlineFilter}
              onValueChange={(value) => {
                if (value !== null) {
                  setAirlineFilter(value)
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: 1,
                      search: searchQuery,
                      category: categoryFilter,
                      originCode: originFilter,
                      airlineName: value,
                      ticketStatus: statusFilter,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                }
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="Filter by airline"
                className="max-w-[170px] cursor-pointer bg-card text-xs font-medium"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {airlineSelectItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              items={STATUS_FILTER_ITEMS}
              value={statusFilter}
              onValueChange={(value) => {
                if (value !== null) {
                  setStatusFilter(value)
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: 1,
                      search: searchQuery,
                      category: categoryFilter,
                      originCode: originFilter,
                      airlineName: airlineFilter,
                      ticketStatus: value,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                }
              }}
            >
              <SelectTrigger
                size="sm"
                aria-label="Filter by seat status"
                className="cursor-pointer bg-card text-xs font-medium"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {STATUS_FILTER_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            {isSuperAdmin && (
              <Select
                items={supplierSelectItems}
                value={supplierFilter}
                onValueChange={(value) => {
                  if (value !== null) {
                    setSupplierFilter(value)
                    if (isServerPaginated) {
                      void runServerQuery({
                        page: 1,
                        search: searchQuery,
                        category: categoryFilter,
                        originCode: originFilter,
                        airlineName: airlineFilter,
                        ticketStatus: statusFilter,
                        visibility: visibilityFilter,
                        supplierId: value,
                      })
                    }
                  }
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Filter by supplier"
                  className="cursor-pointer bg-card text-xs font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {supplierSelectItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </div>
        }
        toolbarActionsSlot={
          isSuperAdmin ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingTicket(null)
                setDialogSession((n) => n + 1)
                setDialogOpen(true)
              }}
              className="h-8 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:bg-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="size-3.5 text-gold" aria-hidden="true" />
              <span>New Ticket Block</span>
            </Button>
          ) : undefined
        }
      />

      {isServerPaginated && serverMeta.totalCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs shadow-2xs">
          <span className="text-muted-foreground">
            Page{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {serverMeta.page}
            </span>{" "}
            of{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {serverMeta.totalPages}
            </span>{" "}
            · Showing{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {((serverMeta.page - 1) * serverMeta.pageSize + 1).toLocaleString(
                "en-PK"
              )}
            </span>{" "}
            to{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {Math.min(
                serverMeta.page * serverMeta.pageSize,
                serverMeta.totalCount
              ).toLocaleString("en-PK")}
            </span>{" "}
            of{" "}
            <span className="font-mono font-semibold text-foreground tabular-nums">
              {serverMeta.totalCount.toLocaleString("en-PK")}
            </span>{" "}
            ticket blocks
          </span>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={serverMeta.page <= 1 || isFetchingPage}
              onClick={() =>
                void runServerQuery({
                  page: Math.max(1, serverMeta.page - 1),
                  search: searchQuery,
                  category: categoryFilter,
                  originCode: originFilter,
                  airlineName: airlineFilter,
                  ticketStatus: statusFilter,
                  visibility: visibilityFilter,
                  supplierId: supplierFilter,
                })
              }
              className="cursor-pointer gap-1 text-xs active:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              <span>Prev</span>
            </Button>
            <span className="text-xs font-semibold text-foreground">
              <span className="font-mono tabular-nums">{serverMeta.page}</span>{" "}
              /{" "}
              <span className="font-mono tabular-nums">
                {serverMeta.totalPages}
              </span>
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={
                serverMeta.page >= serverMeta.totalPages || isFetchingPage
              }
              onClick={() =>
                void runServerQuery({
                  page: Math.min(serverMeta.totalPages, serverMeta.page + 1),
                  search: searchQuery,
                  category: categoryFilter,
                  originCode: originFilter,
                  airlineName: airlineFilter,
                  ticketStatus: statusFilter,
                  visibility: visibilityFilter,
                  supplierId: supplierFilter,
                })
              }
              className="cursor-pointer gap-1 text-xs active:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>Next</span>
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <>
          {/* Add / Edit Dialog */}
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
              <GroupTicketFormBody
                key={`${editingTicket?.id ?? "new"}-${dialogSession}`}
                ticket={editingTicket}
                airlines={airlines}
                departureCities={departureCities}
                todayPktIso={todayPktIso}
                isSuperAdmin={isSuperAdmin}
                onCancel={() => setDialogOpen(false)}
                onSaved={(saved) => {
                  setTickets((prev) => {
                    const exists = prev.some((item) => item.id === saved.id)
                    if (exists) {
                      return prev.map((item) =>
                        item.id === saved.id ? saved : item
                      )
                    }
                    return [saved, ...prev]
                  })
                  setDialogOpen(false)
                  const savedText = `Saved group ticket ${saved.ticketCode} (${saved.sector}).`
                  setNotice({ type: "success", text: savedText })
                  toast.add({
                    title: "Group ticket saved",
                    description: savedText,
                    type: "success",
                  })
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: serverMeta.page,
                      search: searchQuery,
                      category: categoryFilter,
                      originCode: originFilter,
                      airlineName: airlineFilter,
                      ticketStatus: statusFilter,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                  router.refresh()
                }}
              />
            </DialogContent>
          </Dialog>

          {/* Delete Confirmation AlertDialog */}
          <AlertDialog
            open={Boolean(deleteTarget)}
            onOpenChange={(open) => {
              if (!open && !deleteMutation.isPending) {
                setDeleteTarget(null)
              }
            }}
          >
            <AlertDialogContent className="sm:max-w-md">
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-status-danger-bg text-status-danger">
                  <AlertTriangle aria-hidden="true" />
                </AlertDialogMedia>
                <AlertDialogTitle className="text-base font-bold text-status-danger">
                  Delete Group Ticket
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-muted-foreground">
                  {deleteTarget
                    ? `Delete group ticket "${deleteTarget.ticketCode}" (${deleteTarget.sector})? Tickets linked to existing bookings are deactivated and closed safely instead.`
                    : ""}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel
                  disabled={deleteMutation.isPending}
                  className="cursor-pointer text-xs"
                >
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (deleteTarget) {
                      deleteMutation.mutate(deleteTarget)
                    }
                  }}
                  className="cursor-pointer gap-1.5 text-xs font-semibold"
                >
                  {deleteMutation.isPending && (
                    <Loader2
                      className="size-3.5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  )}
                  <span>Confirm Delete</span>
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  )
}
