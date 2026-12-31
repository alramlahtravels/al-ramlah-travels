"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Edit2,
  ExternalLink,
  Footprints,
  Loader2,
  Luggage,
  Plane,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react"
import {
  cloneGroupDepartureBatch,
  deleteGroupDeparture,
  deleteGroupPackage,
} from "@/app/actions/groups"
import {
  queryStudioPackagesPageAction,
  type StudioPackageStatusFilter,
  type StudioPaginationMeta,
} from "@/app/actions/studio-queries"
import {
  getAdminFlightOptionsAction,
  toggleInventoryActiveAction,
} from "@/app/actions/vendor-sync"
import {
  DepartureBatchDialog,
  type DepartureBatchData,
} from "@/components/admin/catalog/departure-batch-dialog"
import type { PackageWithRelations } from "@/components/admin/catalog/groups-client"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import {
  PackageBuilderSheet,
  type StudioBuilderPackage,
  type StudioHotelOption,
} from "@/components/admin/studio/package-builder-sheet"
import { VENDOR_REGISTRY } from "@/lib/domain/vendor-registry"
import type { AdminFlightHotelOptionDto } from "@/lib/umrah/flight-matrix-engine"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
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
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"

const STUDIO_SYNC_VENDORS_LABEL = (() => {
  const names = VENDOR_REGISTRY.map((entry) => entry.name)
  if (names.length <= 1) return names[0] ?? ""
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`
})()

export interface StudioHotelRecord
  extends Omit<StudioHotelOption, "starRating" | "distanceMeters"> {
  starRating: number | null
  distanceMeters?: number | null
  canonicalKey?: string
  googleMapsUrl?: string | null
  latitude?: number | null
  longitude?: number | null
  isVerified?: boolean
}

export type StudioPackageRecord = Omit<
  PackageWithRelations,
  "makkahHotel" | "madinahHotel" | "departures"
> & {
  optionsCount?: number
  multiOptionsDbCount?: number
  isCuratedInStudio?: boolean
  hasCustomMarkup?: boolean
  departures: Array<
    PackageWithRelations["departures"][number] & {
      arrivalAirportCode?: string | null
      isDirect?: boolean
      stopsCount?: number
      viaAirportCode?: string | null
    }
  >
  makkahHotel?: {
    id: string
    name: string
    city: string
    starRating: number | null
    distanceMeters: number | null
    distanceLabel: string
    accessType?: "walking" | "shuttle"
  } | null
  madinahHotel?: {
    id: string
    name: string
    city: string
    starRating: number | null
    distanceMeters: number | null
    distanceLabel: string
    accessType?: "walking" | "shuttle"
  } | null
}

function toBuilderPackage(pkg: StudioPackageRecord): StudioBuilderPackage {
  return {
    ...pkg,
    makkahHotel: pkg.makkahHotel
      ? {
          ...pkg.makkahHotel,
          starRating: pkg.makkahHotel.starRating ?? 0,
          distanceMeters:
            pkg.makkahHotel.distanceMeters ?? pkg.makkahDistanceMeters ?? 0,
        }
      : null,
    madinahHotel: pkg.madinahHotel
      ? {
          ...pkg.madinahHotel,
          starRating: pkg.madinahHotel.starRating ?? 0,
          distanceMeters:
            pkg.madinahHotel.distanceMeters ?? pkg.madinahDistanceMeters ?? 0,
        }
      : null,
  }
}

export interface PackageWorkbenchClientProps {
  initialPackages: StudioPackageRecord[]
  airlines: { id: string; name: string; iataCode: string }[]
  hotels: StudioHotelRecord[]
  departureCities: { id: string; cityName: string; airportCode: string }[]
  todayPktIso: string
  isSuperAdmin?: boolean
  onSwitchToSync?: () => void
  builderOpen?: boolean
  onBuilderOpenChange?: (open: boolean) => void
  editingPackage?: StudioPackageRecord | null
  onEditingPackageChange?: (pkg: StudioPackageRecord | null) => void
  initialPagination?: StudioPaginationMeta
  initialStatusFilter?: StudioPackageStatusFilter
  suppliers?: Array<{ id: string; name: string }>
}

type VisibilityFilter = "all" | "live" | "hidden"
type ModeFilter = "all" | "with_flight" | "land_only"
type MatrixSortMode = "price_asc" | "distance_asc"

const FLIGHTS_PER_PAGE = 20
const MATRIX_ROWS_PER_PAGE = 25

const GATEWAY_PILLS = [
  { code: "all", label: "All" },
  { code: "LHE", label: "LHE" },
  { code: "ISB", label: "ISB" },
  { code: "KHI", label: "KHI" },
  { code: "MUX", label: "MUX" },
  { code: "SKT", label: "SKT" },
  { code: "LYP", label: "LYP" },
  { code: "PEW", label: "PEW" },
  { code: "UET", label: "UET" },
] as const

const TIER_BADGE_META: Record<
  PackageWithRelations["tier"],
  { label: string; className: string }
> = {
  vip_5star: {
    label: "VIP 5-Star",
    className: "border-gold-border bg-accent text-gold-text",
  },
  gold: {
    label: "Gold",
    className:
      "border-status-warning-border bg-status-warning-bg text-status-warning",
  },
  silver: {
    label: "Silver",
    className: "border-border bg-secondary text-foreground",
  },
  bronze: {
    label: "Bronze",
    className: "border-status-info-border bg-status-info-bg text-status-info",
  },
  economy: {
    label: "Economy",
    className:
      "border-status-success-border bg-status-success-bg text-status-success",
  },
}

const MATRIX_SORT_ITEMS: Array<{ value: MatrixSortMode; label: string }> = [
  { value: "price_asc", label: "Lowest Price" },
  { value: "distance_asc", label: "Closest to Haram" },
]

const MODE_FILTER_ITEMS: Array<{ value: ModeFilter; label: string }> = [
  { value: "all", label: "All Modes" },
  { value: "with_flight", label: "With Flight" },
  { value: "land_only", label: "Without Flight" },
]

const STATUS_FILTER_PILLS: Array<{
  value: VisibilityFilter
  label: string
}> = [
  { value: "live", label: "Active" },
  { value: "hidden", label: "Hidden" },
  { value: "all", label: "All" },
]

function toServerStatusFilter(v: VisibilityFilter): StudioPackageStatusFilter {
  if (v === "live") return "active"
  if (v === "hidden") return "inactive"
  return "all"
}

function fromServerStatusFilter(
  s: StudioPackageStatusFilter | undefined,
  fallback: VisibilityFilter
): VisibilityFilter {
  if (s === "active") return "live"
  if (s === "inactive") return "hidden"
  if (s === "all") return "all"
  return fallback
}

function getOpenFutureBatches(pkg: StudioPackageRecord, todayPktIso: string) {
  return pkg.departures.filter(
    (dep) =>
      (dep.status === "open" || dep.status === "filling_fast") &&
      dep.departureDate >= todayPktIso &&
      dep.totalSeats - dep.bookedSeats > 0
  )
}

function getPrimaryDeparture(pkg: StudioPackageRecord, todayPktIso: string) {
  const open = getOpenFutureBatches(pkg, todayPktIso)
  if (open[0]) return open[0]
  const future = pkg.departures.find((d) => d.departureDate >= todayPktIso)
  return future ?? pkg.departures[0] ?? null
}

function getLowestTierSummary(pkg: StudioPackageRecord): {
  label: string
  retail: number
  net: number | null
} {
  const candidates = [
    {
      label: "Sharing",
      retail: pkg.sharingPricePkr ?? 0,
      net: pkg.netSharingPkr ?? null,
    },
    {
      label: "Quint",
      retail: pkg.quintPricePkr ?? 0,
      net: pkg.netQuintPkr ?? null,
    },
    {
      label: "Quad",
      retail: pkg.quadPricePkr ?? 0,
      net: pkg.netQuadPkr ?? null,
    },
    {
      label: "Triple",
      retail: pkg.triplePricePkr ?? 0,
      net: pkg.netTriplePkr ?? null,
    },
    {
      label: "Double",
      retail: pkg.doublePricePkr ?? 0,
      net: pkg.netDoublePkr ?? null,
    },
  ]

  let best: { label: string; retail: number; net: number | null } | null = null
  for (const item of candidates) {
    if (item.retail > 0 && (!best || item.retail < best.retail)) {
      best = item
    }
  }
  return best ?? { label: "Quad", retail: 0, net: null }
}

function addDaysToIso(isoDate: string, daysOffset: number): string {
  if (daysOffset === 0) return isoDate
  const parts = isoDate.split("-").map((n) => Number.parseInt(n, 10))
  const shifted = new Date(
    Date.UTC(
      parts[0] || 2026,
      (parts[1] || 1) - 1,
      (parts[2] || 1) + daysOffset
    )
  )
  return [
    String(shifted.getUTCFullYear()).padStart(4, "0"),
    String(shifted.getUTCMonth() + 1).padStart(2, "0"),
    String(shifted.getUTCDate()).padStart(2, "0"),
  ].join("-")
}

function formatMatrixCellPrice(
  retail: number,
  net: number | null | undefined,
  showWholesale: boolean
) {
  if (!retail || retail <= 0) {
    return (
      <span className="font-sans text-[11px] font-medium text-muted-foreground">
        On Request
      </span>
    )
  }
  return (
    <div className="flex flex-col items-end">
      <span className="text-xs font-bold text-primary">
        PKR{" "}
        <span className="font-mono tabular-nums">
          {retail.toLocaleString("en-PK")}
        </span>
      </span>
      {showWholesale && net !== null && net !== undefined && net > 0 && (
        <span className="text-[10px] text-muted-foreground">
          Net{" "}
          <span className="font-mono tabular-nums">
            {net.toLocaleString("en-PK")}
          </span>
        </span>
      )}
    </div>
  )
}

function CloneBatchDialogBody({
  pkg,
  sourceBatch,
  cities,
  onCancel,
  onCloned,
}: {
  pkg: StudioPackageRecord
  sourceBatch: StudioPackageRecord["departures"][number]
  cities: { id: string; cityName: string; airportCode: string }[]
  onCancel: () => void
  onCloned: (
    clonedBatches: Array<
      DepartureBatchData & {
        departureCity?: {
          id: string
          cityName: string
          airportCode: string
        } | null
      }
    >
  ) => void
}) {
  const orderedCities = React.useMemo(() => {
    const priority = new Map<string, number>([
      ["LHE", 0],
      ["KHI", 1],
      ["ISB", 2],
    ])
    return [...cities].sort((a, b) => {
      const pa = priority.get(a.airportCode.toUpperCase()) ?? 99
      const pb = priority.get(b.airportCode.toUpperCase()) ?? 99
      if (pa !== pb) return pa - pb
      return a.cityName.localeCompare(b.cityName)
    })
  }, [cities])

  const [selectedCityIds, setSelectedCityIds] = React.useState<string[]>(() => {
    const primaryCodes = new Set(["LHE", "KHI", "ISB"])
    const unscheduled = orderedCities
      .filter((city) => {
        if (!primaryCodes.has(city.airportCode.toUpperCase())) return false
        return !pkg.departures.some(
          (dep) =>
            dep.departureCityId === city.id &&
            dep.departureDate === sourceBatch.departureDate
        )
      })
      .map((city) => city.id)
    if (unscheduled.length > 0) return unscheduled
    return orderedCities
      .filter((city) => city.id !== sourceBatch.departureCityId)
      .slice(0, 2)
      .map((city) => city.id)
  })
  const [offsetDays, setOffsetDays] = React.useState(0)
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const cityById = React.useMemo(
    () => new Map(cities.map((c) => [c.id, c])),
    [cities]
  )

  function toggleCity(cityId: string) {
    setSelectedCityIds((prev) =>
      prev.includes(cityId)
        ? prev.filter((id) => id !== cityId)
        : [...prev, cityId]
    )
  }

  async function handleConfirmClone(e: React.FormEvent) {
    e.preventDefault()
    if (!sourceBatch.id) return
    if (selectedCityIds.length === 0) {
      setError("Select at least one target departure gateway.")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await cloneGroupDepartureBatch({
        sourceBatchId: sourceBatch.id,
        targetCityIds: selectedCityIds,
        departureDateOffsetDays: offsetDays,
      })
      if (!res.success || !res.clonedBatches) {
        setError(res.error || "Failed to clone departure batch.")
        return
      }

      const hydrated = res.clonedBatches.map((b) => {
        const city = b.departureCityId
          ? cityById.get(b.departureCityId)
          : undefined
        return {
          id: b.id,
          packageId: pkg.id ?? "",
          batchCode: b.batchCode,
          departureCityId: b.departureCityId ?? "",
          departureDate: b.departureDate ?? "",
          returnDate: b.returnDate ?? "",
          totalSeats: b.totalSeats,
          bookedSeats: b.bookedSeats,
          status: b.status,
          outboundFlightNumber: b.outboundFlightNo,
          returnFlightNumber: b.returnFlightNo,
          baggageAllowance: b.baggageLabel,
          departureCity: city
            ? {
                id: city.id,
                cityName: city.cityName,
                airportCode: city.airportCode,
              }
            : null,
        }
      })
      onCloned(hydrated)
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Failed to clone departure batch."
      )
    } finally {
      setSubmitting(false)
    }
  }

  const shiftedDep = addDaysToIso(sourceBatch.departureDate, offsetDays)
  const shiftedRet = addDaysToIso(sourceBatch.returnDate, offsetDays)

  return (
    <form onSubmit={handleConfirmClone} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle className="font-sans text-base font-bold text-foreground">
          Clone Batch to Gateways
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          Duplicate{" "}
          <span className="font-mono font-semibold text-foreground">
            {sourceBatch.batchCode}
          </span>{" "}
          into additional Pakistani gateways with 0 booked seats and
          collision-safe batch codes.
        </DialogDescription>
      </DialogHeader>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-status-danger-border bg-status-danger-bg p-2.5 text-xs font-medium text-status-danger"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold text-foreground">
          Target Departure Gateways
        </span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {orderedCities.map((city) => {
            const checked = selectedCityIds.includes(city.id)
            const scheduledSameDate = pkg.departures.some(
              (dep) =>
                dep.departureCityId === city.id &&
                dep.departureDate === shiftedDep
            )
            return (
              <label
                key={city.id}
                htmlFor={`clone-city-${city.id}`}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-2 rounded-lg border p-2.5 text-xs transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary",
                  checked
                    ? "border-primary bg-primary/5"
                    : "border-border bg-secondary/40 hover:border-gold-border"
                )}
              >
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`clone-city-${city.id}`}
                    checked={checked}
                    onCheckedChange={() => toggleCity(city.id)}
                  />
                  <span className="font-semibold text-foreground">
                    {city.cityName} ({city.airportCode})
                  </span>
                </div>
                {scheduledSameDate && (
                  <span className="text-[10px] font-medium text-muted-foreground">
                    Scheduled
                  </span>
                )}
              </label>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5 rounded-lg bg-secondary/50 p-3">
        <div className="flex items-center justify-between gap-3">
          <Label
            htmlFor="clone-date-offset"
            className="text-xs font-semibold text-foreground"
          >
            Departure Date Offset (Days)
          </Label>
          <Input
            id="clone-date-offset"
            type="number"
            min={-365}
            max={365}
            value={offsetDays}
            onChange={(e) =>
              setOffsetDays(Number.parseInt(e.target.value, 10) || 0)
            }
            className="h-8 w-24 bg-card font-mono text-xs tabular-nums"
          />
        </div>
        <p className="text-[11px] text-muted-foreground">
          Resulting dates:{" "}
          <span className="font-mono font-semibold text-foreground tabular-nums">
            {shiftedDep}
          </span>{" "}
          to{" "}
          <span className="font-mono font-semibold text-foreground tabular-nums">
            {shiftedRet}
          </span>
        </p>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={submitting}
          onClick={onCancel}
          className="cursor-pointer text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={submitting || selectedCityIds.length === 0}
          className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {submitting ? (
            <Loader2
              className="size-3.5 animate-spin text-gold motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <Copy className="size-3.5 text-gold" aria-hidden="true" />
          )}
          <span>
            Clone to{" "}
            <span className="font-mono tabular-nums">
              {selectedCityIds.length}
            </span>{" "}
            {selectedCityIds.length === 1 ? "Gateway" : "Gateways"}
          </span>
        </Button>
      </DialogFooter>
    </form>
  )
}

function FlightPackageRowCard({
  pkg,
  todayPktIso,
  isSuperAdmin,
  isExpanded,
  isToggleBusy,
  departureCities,
  onToggleCombinations,
  onToggleActive,
  onEdit,
  onDeletePackage,
  onCloneBatch,
  onDeleteBatch,
  onBatchSaved,
}: {
  pkg: StudioPackageRecord
  todayPktIso: string
  isSuperAdmin: boolean
  isExpanded: boolean
  isToggleBusy: boolean
  departureCities: { id: string; cityName: string; airportCode: string }[]
  onToggleCombinations: () => void
  onToggleActive: () => void
  onEdit: () => void
  onDeletePackage: () => void
  onCloneBatch: (batch: StudioPackageRecord["departures"][number]) => void
  onDeleteBatch: (batchId: string, batchCode: string) => void
  onBatchSaved: () => void
}) {
  const queryClient = useSafeQueryClient()
  const [drawerTab, setDrawerTab] = React.useState<"matrix" | "batches">(
    "matrix"
  )
  const [matrixSearch, setMatrixSearch] = React.useState("")
  const [matrixSort, setMatrixSort] =
    React.useState<MatrixSortMode>("price_asc")
  const [matrixPage, setMatrixPage] = React.useState(1)

  const matrixQuery = useQuery(
    {
      queryKey: ["admin-flight-options", pkg.id ?? pkg.slug, isSuperAdmin],
      queryFn: async () => {
        if (!pkg.id) {
          return {
            success: true as const,
            includeWholesale: isSuperAdmin,
            options: [] as AdminFlightHotelOptionDto[],
          }
        }
        const res = await getAdminFlightOptionsAction(pkg.id)
        if (!res.success) {
          throw new Error(res.error || "Unable to load hotel matrix.")
        }
        return res
      },
      enabled: Boolean(isExpanded && pkg.id),
      staleTime: 60_000,
    },
    queryClient
  )

  const matrixOptions = React.useMemo(
    () => matrixQuery.data?.options ?? [],
    [matrixQuery.data]
  )
  const includeWholesaleMatrix =
    matrixQuery.data?.includeWholesale ?? isSuperAdmin
  const matrixError =
    matrixQuery.error instanceof Error
      ? matrixQuery.error.message
      : matrixQuery.error
        ? "Unable to load hotel matrix."
        : null

  const openBatches = getOpenFutureBatches(pkg, todayPktIso)
  const primaryDep = getPrimaryDeparture(pkg, todayPktIso)
  const isLandOnly = pkg.packageMode === "land_only"
  const tierMeta = TIER_BADGE_META[pkg.tier] ?? TIER_BADGE_META.gold

  const optionsCount =
    pkg.optionsCount ??
    (pkg.multiHotelOptions?.length ? 1 + pkg.multiHotelOptions.length : 1)

  const seatsRemaining = primaryDep
    ? Math.max(0, primaryDep.totalSeats - primaryDep.bookedSeats)
    : 0
  const totalSeats = primaryDep ? primaryDep.totalSeats : 0

  const lowestTier = getLowestTierSummary(pkg)
  const hasLowestNet =
    isSuperAdmin &&
    lowestTier.net !== null &&
    lowestTier.net > 0 &&
    lowestTier.retail > 0
  const lowestProfit = hasLowestNet
    ? lowestTier.retail - (lowestTier.net ?? 0)
    : null

  const makkahName =
    pkg.makkahHotel?.name ?? pkg.makkahHotelNameSnapshot ?? "Makkah Hotel TBA"
  const makkahMeters =
    pkg.makkahHotel?.distanceMeters ?? pkg.makkahDistanceMeters
  const makkahShuttle =
    pkg.makkahHotel?.accessType === "shuttle" || Boolean(pkg.makkahIsShuttle)

  const madinahName =
    pkg.madinahHotel?.name ??
    pkg.madinahHotelNameSnapshot ??
    "Madinah Hotel TBA"
  const madinahMeters =
    pkg.madinahHotel?.distanceMeters ?? pkg.madinahDistanceMeters
  const madinahShuttle =
    pkg.madinahHotel?.accessType === "shuttle" || Boolean(pkg.madinahIsShuttle)

  const filteredMatrixOptions = React.useMemo(() => {
    const q = matrixSearch.trim().toLowerCase()
    const filtered = q
      ? matrixOptions.filter(
          (opt) =>
            opt.makkahHotelName.toLowerCase().includes(q) ||
            (opt.madinahHotelName ?? "").toLowerCase().includes(q) ||
            (opt.makkahRoad ?? "").toLowerCase().includes(q) ||
            (opt.madinahRoad ?? "").toLowerCase().includes(q) ||
            opt.optionCode.toLowerCase().includes(q)
        )
      : matrixOptions

    return [...filtered].sort((a, b) => {
      if (matrixSort === "distance_asc") {
        if (a.makkahIsShuttle !== b.makkahIsShuttle) {
          return a.makkahIsShuttle ? 1 : -1
        }
        const da = a.makkahDistanceMeters ?? 999_999
        const db = b.makkahDistanceMeters ?? 999_999
        if (da !== db) return da - db
      }
      const pa = a.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
      const pb = b.lowestPositivePricePkr ?? Number.MAX_SAFE_INTEGER
      return pa - pb
    })
  }, [matrixOptions, matrixSearch, matrixSort])

  const matrixTotalPages = Math.max(
    1,
    Math.ceil(filteredMatrixOptions.length / MATRIX_ROWS_PER_PAGE)
  )
  const safeMatrixPage = Math.min(matrixPage, matrixTotalPages)
  const paginatedMatrixOptions = filteredMatrixOptions.slice(
    (safeMatrixPage - 1) * MATRIX_ROWS_PER_PAGE,
    safeMatrixPage * MATRIX_ROWS_PER_PAGE
  )

  return (
    <section
      aria-label={pkg.title}
      className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs transition-colors hover:border-gold-border/80 motion-reduce:transition-none"
    >
      {/* Clean Saer-Style Row */}
      <div className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Airline, Flight, Dates & Hotels */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2 py-0.5 font-mono text-xs font-bold text-primary">
              {isLandOnly ? "LAND" : pkg.airline?.iataCode || "AIR"}
            </span>

            {!isLandOnly && primaryDep && (
              <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                {primaryDep.outboundFlightNumber || "Flight TBA"}
                {primaryDep.returnFlightNumber
                  ? ` / ${primaryDep.returnFlightNumber}`
                  : ""}
              </span>
            )}

            <Badge
              variant="outline"
              className={cn("text-[11px] font-semibold", tierMeta.className)}
            >
              {tierMeta.label}
            </Badge>

            <Badge
              variant="outline"
              className="border-border bg-secondary/50 text-[11px] font-medium text-foreground"
            >
              {isLandOnly ? "Land Only" : "With Flight"}
            </Badge>

            {!pkg.isActive ? (
              <Badge
                variant="secondary"
                className="border border-border bg-secondary text-[11px] font-semibold text-muted-foreground"
              >
                Hidden Draft
              </Badge>
            ) : !isLandOnly && openBatches.length === 0 ? (
              <Badge
                variant="outline"
                className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
              >
                Hidden on Site (0 Open Batches)
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-status-success-border bg-status-success-bg text-[11px] font-semibold text-status-success"
              >
                {isLandOnly
                  ? "Live (Land Only)"
                  : `Live (${openBatches.length} Open ${openBatches.length === 1 ? "Batch" : "Batches"})`}
              </Badge>
            )}

            <Badge
              variant="outline"
              className="border-gold-border/80 bg-accent/35 text-[11px] font-semibold text-gold-text"
            >
              <span className="font-mono tabular-nums">
                {optionsCount.toLocaleString("en-PK")}
              </span>{" "}
              {optionsCount === 1 ? "hotel pair" : "hotel pairs"}
            </Badge>

            {isSuperAdmin && pkg.supplier && (
              <Badge
                variant="outline"
                className="border-gold-border/70 bg-accent/25 text-[10px] font-semibold text-gold-text"
              >
                <span className="font-mono">{pkg.supplier.codePrefix}</span> ·{" "}
                <span>{pkg.supplier.name}</span>
              </Badge>
            )}
          </div>

          {/* Title + Slug */}
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="font-sans text-sm font-bold text-foreground sm:text-base">
              {pkg.title}
            </h3>
            <Link
              href={`/umrah-packages/${pkg.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-sm text-xs text-muted-foreground hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="font-mono">/{pkg.slug}</span>
              <span className="sr-only">
                {" "}
                View {pkg.title} on public website
              </span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </Link>
          </div>

          {/* Flight Route, Dates, Seats */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {!isLandOnly && primaryDep ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                  <Plane
                    className="size-3.5 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>
                    <span className="font-mono tabular-nums">
                      {primaryDep.departureCity?.airportCode || "PK"}
                    </span>{" "}
                    →{" "}
                    <span className="font-mono tabular-nums">
                      {primaryDep.arrivalAirportCode || "JED"}
                    </span>
                  </span>
                </span>
                {((primaryDep.stopsCount ?? 0) > 0 ||
                  primaryDep.isDirect === false) && (
                  <Badge
                    variant="outline"
                    className="border-status-warning-border bg-status-warning-bg text-[11px] font-semibold text-status-warning"
                  >
                    {(primaryDep.stopsCount ?? 1) > 1
                      ? `${primaryDep.stopsCount}-Stop`
                      : "1-Stop"}
                    {primaryDep.viaAirportCode
                      ? ` via ${primaryDep.viaAirportCode}`
                      : ""}
                  </Badge>
                )}

                <span className="inline-flex items-center gap-1">
                  <Calendar
                    className="size-3.5 text-primary"
                    aria-hidden="true"
                  />
                  <span className="font-mono tabular-nums">
                    {primaryDep.departureDate} → {primaryDep.returnDate}
                  </span>
                  <span className="font-medium text-foreground">
                    (
                    <span className="font-mono tabular-nums">
                      {pkg.durationDays}
                    </span>
                    d)
                  </span>
                </span>

                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                    seatsRemaining <= 0
                      ? "border-status-danger-border bg-status-danger-bg text-status-danger"
                      : seatsRemaining <= 8
                        ? "border-status-warning-border bg-status-warning-bg text-status-warning"
                        : "border-status-success-border bg-status-success-bg text-status-success"
                  )}
                >
                  <span className="font-mono tabular-nums">
                    {seatsRemaining} / {totalSeats}
                  </span>{" "}
                  <span>seats</span>
                </span>
              </>
            ) : (
              <span className="font-medium text-foreground">
                <span className="font-semibold">
                  <span className="font-mono tabular-nums">
                    {pkg.durationDays}
                  </span>
                  d
                </span>{" "}
                ({pkg.makkahNights}N Makkah, {pkg.madinahNights}N Madinah),
                Flexible Arrival
              </span>
            )}
          </div>

          {/* Base Makkah & Madinah Hotel Preview */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1 text-foreground">
              <Footprints
                className="size-3.5 text-primary"
                aria-hidden="true"
              />
              <span className="font-semibold text-primary">Makkah:</span>{" "}
              <span>{makkahName}</span>
              {makkahMeters !== null && makkahMeters !== undefined ? (
                <span className="font-mono text-muted-foreground tabular-nums">
                  ({makkahMeters}m)
                </span>
              ) : (
                <span className="text-muted-foreground">(Distance TBD)</span>
              )}
              {makkahShuttle && (
                <Badge variant="secondary" className="text-[10px]">
                  Shuttle
                </Badge>
              )}
            </span>

            <span className="inline-flex items-center gap-1 text-foreground">
              <Footprints
                className="size-3.5 text-gold-text"
                aria-hidden="true"
              />
              <span className="font-semibold text-gold-text">Madinah:</span>{" "}
              <span>{madinahName}</span>
              {madinahMeters !== null && madinahMeters !== undefined ? (
                <span className="font-mono text-muted-foreground tabular-nums">
                  ({madinahMeters}m)
                </span>
              ) : (
                <span className="text-muted-foreground">(Distance TBD)</span>
              )}
              {madinahShuttle && (
                <Badge variant="secondary" className="text-[10px]">
                  Shuttle
                </Badge>
              )}
            </span>
          </div>
        </div>

        {/* Right: Pricing, Toggle & Actions */}
        <div className="flex flex-col items-start gap-3 border-t border-border pt-3 lg:w-[340px] lg:shrink-0 lg:items-end lg:border-t-0 lg:pt-0">
          {/* Pricing Readout */}
          <div className="flex flex-col items-start gap-1 lg:items-end">
            {hasLowestNet && lowestProfit !== null ? (
              <div className="flex flex-col items-start gap-0.5 lg:items-end">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground">
                    Net PKR{" "}
                    <span className="font-mono tabular-nums">
                      {(lowestTier.net ?? 0).toLocaleString("en-PK")}
                    </span>
                  </span>
                  <span className="text-muted-foreground">→</span>
                  <span className="text-base font-bold text-primary">
                    Retail PKR{" "}
                    <span className="font-mono tabular-nums">
                      {lowestTier.retail.toLocaleString("en-PK")}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">
                    {lowestTier.label} base
                  </span>
                  <span className="rounded-full border border-status-success-border bg-status-success-bg px-2 py-0.5 text-[10px] font-semibold text-status-success">
                    +PKR{" "}
                    <span className="font-mono tabular-nums">
                      {lowestProfit.toLocaleString("en-PK")}
                    </span>{" "}
                    profit
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-0.5 lg:items-end">
                <span className="text-base font-bold text-primary">
                  {lowestTier.retail > 0 ? (
                    <>
                      Retail PKR{" "}
                      <span className="font-mono tabular-nums">
                        {lowestTier.retail.toLocaleString("en-PK")}
                      </span>
                    </>
                  ) : (
                    "On Request"
                  )}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {lowestTier.label} / Lowest
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground">
              <span>
                Sha:{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {(pkg.sharingPricePkr ?? 0) > 0
                    ? (pkg.sharingPricePkr ?? 0).toLocaleString("en-PK")
                    : "Req"}
                </span>
              </span>
              <span>
                Qui:{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {(pkg.quintPricePkr ?? 0) > 0
                    ? (pkg.quintPricePkr ?? 0).toLocaleString("en-PK")
                    : "Req"}
                </span>
              </span>
              <span>
                Qua:{" "}
                <span className="font-mono font-medium text-foreground tabular-nums">
                  {pkg.quadPricePkr > 0
                    ? pkg.quadPricePkr.toLocaleString("en-PK")
                    : "Req"}
                </span>
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isSuperAdmin ? (
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1">
                <Switch
                  checked={pkg.isActive}
                  disabled={isToggleBusy}
                  aria-label={`Toggle ${pkg.title} live visibility`}
                  onCheckedChange={onToggleActive}
                />
                <span
                  className={cn(
                    "text-[11px] font-semibold",
                    pkg.isActive
                      ? "text-status-success"
                      : "text-muted-foreground"
                  )}
                >
                  {pkg.isActive ? "Live" : "Hidden"}
                </span>
              </div>
            ) : (
              <Badge
                variant="outline"
                className={cn(
                  "text-[11px] font-semibold",
                  pkg.isActive
                    ? "border-status-success-border bg-status-success-bg text-status-success"
                    : "border-border bg-secondary text-muted-foreground"
                )}
              >
                {pkg.isActive ? "Live" : "Hidden"}
              </Badge>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={isExpanded}
              onClick={onToggleCombinations}
              className="cursor-pointer gap-1 border-gold-border bg-background text-xs font-semibold text-primary hover:bg-accent/40 active:bg-accent/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span>
                View{" "}
                <span className="font-mono tabular-nums">
                  {optionsCount.toLocaleString("en-PK")}
                </span>{" "}
                {optionsCount === 1 ? "Combination" : "Combinations"}
              </span>
              {isExpanded ? (
                <ChevronUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
            </Button>

            {isSuperAdmin && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onEdit}
                  className="cursor-pointer gap-1 text-xs font-semibold text-foreground hover:bg-secondary active:bg-secondary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Edit2
                    className="size-3.5 text-gold-text"
                    aria-hidden="true"
                  />
                  <span>Edit</span>
                </Button>

                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Delete ${pkg.title}`}
                  onClick={onDeletePackage}
                  className="cursor-pointer text-status-danger hover:bg-status-danger-bg hover:text-status-danger active:bg-status-danger-bg/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Inline Expanded Unblurred Hotel Matrix & Batches Drawer */}
      {isExpanded && (
        <Tabs
          value={drawerTab}
          onValueChange={(value) => {
            if (value === "matrix" || value === "batches") {
              setDrawerTab(value)
            }
          }}
          className="flex flex-col gap-3 border-t border-border bg-secondary/25 p-4"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <TabsList className="h-auto border border-border bg-card p-1">
              <TabsTrigger
                value="matrix"
                className="flex-none cursor-pointer px-2.5 py-1.5 text-xs font-semibold data-active:bg-primary data-active:text-primary-foreground"
              >
                Hotel Matrix (
                <span className="font-mono tabular-nums">
                  {matrixOptions.length || optionsCount}
                </span>
                )
              </TabsTrigger>
              <TabsTrigger
                value="batches"
                className="flex-none cursor-pointer px-2.5 py-1.5 text-xs font-semibold data-active:bg-primary data-active:text-primary-foreground"
              >
                Departure Batches (
                <span className="font-mono tabular-nums">
                  {pkg.departures.length}
                </span>
                )
              </TabsTrigger>
            </TabsList>

            {drawerTab === "matrix" && (
              <div className="flex flex-wrap items-center gap-2">
                <InputGroup className="h-8 flex-1 bg-background sm:w-64 sm:flex-none">
                  <InputGroupAddon align="inline-start">
                    <Search aria-hidden="true" />
                  </InputGroupAddon>
                  <InputGroupInput
                    value={matrixSearch}
                    onChange={(e) => {
                      setMatrixSearch(e.target.value)
                      setMatrixPage(1)
                    }}
                    placeholder="Search Makkah or Madinah hotel…"
                    aria-label="Search Makkah or Madinah hotel"
                    className="text-xs"
                  />
                  {matrixSearch && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        aria-label="Clear hotel matrix search"
                        onClick={() => {
                          setMatrixSearch("")
                          setMatrixPage(1)
                        }}
                      >
                        <X aria-hidden="true" />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>

                <Select
                  items={MATRIX_SORT_ITEMS}
                  value={matrixSort}
                  onValueChange={(value) => {
                    if (value === "price_asc" || value === "distance_asc") {
                      setMatrixSort(value)
                      setMatrixPage(1)
                    }
                  }}
                >
                  <SelectTrigger
                    aria-label="Sort hotel combinations"
                    className="w-40 cursor-pointer bg-background text-xs font-medium"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {MATRIX_SORT_ITEMS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            )}

            {isSuperAdmin && drawerTab === "batches" && pkg.id && (
              <DepartureBatchDialog
                packageId={pkg.id}
                cities={departureCities}
                todayPktIso={todayPktIso}
                defaultDurationDays={pkg.durationDays}
                onSaved={onBatchSaved}
                trigger={
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="cursor-pointer gap-1.5 bg-background text-xs font-semibold text-foreground hover:bg-secondary"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Add Batch</span>
                  </Button>
                }
              />
            )}
          </div>

          <TabsContent value="matrix" className="mt-0 flex flex-col gap-3">
            {matrixQuery.isPending ? (
              <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-background p-8 text-xs text-muted-foreground">
                <Loader2
                  className="size-4 animate-spin text-primary motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>
                  Loading{" "}
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    {optionsCount.toLocaleString("en-PK")}
                  </span>{" "}
                  hotel combinations…
                </span>
              </div>
            ) : matrixError ? (
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  {matrixError}
                </p>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table className="min-w-[720px] text-xs">
                    <TableHeader>
                      <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                        <TableHead className="px-3 py-2">Makkah Hotel</TableHead>
                        <TableHead className="px-3 py-2">Madinah Hotel</TableHead>
                        <TableHead className="px-3 py-2 text-right">Sharing</TableHead>
                        <TableHead className="px-3 py-2 text-right">Quint</TableHead>
                        <TableHead className="px-3 py-2 text-right">Quad</TableHead>
                        <TableHead className="px-3 py-2 text-right">Triple</TableHead>
                        <TableHead className="px-3 py-2 text-right">Double</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow>
                        <TableCell className="px-3 py-2.5 font-medium text-foreground">
                          {makkahName}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 font-medium text-foreground">
                          {madinahName}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right">
                          {formatMatrixCellPrice(
                            pkg.sharingPricePkr ?? 0,
                            pkg.netSharingPkr,
                            isSuperAdmin
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right">
                          {formatMatrixCellPrice(
                            pkg.quintPricePkr ?? 0,
                            pkg.netQuintPkr,
                            isSuperAdmin
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right">
                          {formatMatrixCellPrice(
                            pkg.quadPricePkr,
                            pkg.netQuadPkr,
                            isSuperAdmin
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right">
                          {formatMatrixCellPrice(
                            pkg.triplePricePkr,
                            pkg.netTriplePkr,
                            isSuperAdmin
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right">
                          {formatMatrixCellPrice(
                            pkg.doublePricePkr,
                            pkg.netDoublePkr,
                            isSuperAdmin
                          )}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : (
              <>
                <div
                  tabIndex={0}
                  className="overflow-x-auto rounded-lg border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Table className="min-w-[820px] text-xs">
                    <TableHeader>
                      <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                        <TableHead className="px-3 py-2.5">
                          Makkah Hotel (Stars, Distance, Shuttle)
                        </TableHead>
                        <TableHead className="px-3 py-2.5">
                          Madinah Hotel (Stars, Distance)
                        </TableHead>
                        <TableHead className="px-3 py-2.5 text-right">Sharing</TableHead>
                        <TableHead className="px-3 py-2.5 text-right">Quint</TableHead>
                        <TableHead className="px-3 py-2.5 text-right">Quad</TableHead>
                        <TableHead className="px-3 py-2.5 text-right">Triple</TableHead>
                        <TableHead className="px-3 py-2.5 text-right">Double</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedMatrixOptions.length === 0 ? (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={7} className="p-4">
                            <Empty className="border-0 py-4">
                              <EmptyHeader>
                                <EmptyTitle className="text-xs font-semibold">
                                  No hotel combinations match &ldquo;{matrixSearch}&rdquo;
                                </EmptyTitle>
                              </EmptyHeader>
                            </Empty>
                          </TableCell>
                        </TableRow>
                      ) : (
                        paginatedMatrixOptions.map((opt) => {
                          const showNet =
                            isSuperAdmin && Boolean(includeWholesaleMatrix)
                          return (
                            <TableRow key={opt.optionCode}>
                              <TableCell className="px-3 py-2.5 align-middle">
                                <div className="flex flex-col gap-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-foreground">
                                      {opt.makkahHotelName}
                                    </span>
                                    {opt.makkahOrSimilar && (
                                      <Badge
                                        variant="outline"
                                        className="border-gold-border bg-accent text-[10px] font-medium text-gold-text"
                                      >
                                        or similar
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                    {opt.makkahStars ? (
                                      <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-gold-text tabular-nums">
                                        <Star
                                          className="size-3 fill-gold text-gold"
                                          aria-hidden="true"
                                        />
                                        {opt.makkahStars}★
                                      </span>
                                    ) : (
                                      <span>Unrated</span>
                                    )}
                                    <span className="font-mono tabular-nums">
                                      {opt.makkahDistanceLabel || "Distance TBD"}
                                    </span>
                                    {opt.makkahIsShuttle && (
                                      <Badge
                                        variant="secondary"
                                        className="text-[10px]"
                                      >
                                        Shuttle
                                      </Badge>
                                    )}
                                    {opt.makkahRoad && (
                                      <span>{opt.makkahRoad}</span>
                                    )}
                                  </div>
                                </div>
                              </TableCell>

                              <TableCell className="px-3 py-2.5 align-middle">
                                <div className="flex flex-col gap-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-semibold text-foreground">
                                      {opt.madinahHotelName ||
                                        "Madinah Hotel TBA"}
                                    </span>
                                    {opt.madinahOrSimilar && (
                                      <Badge
                                        variant="outline"
                                        className="border-gold-border bg-accent text-[10px] font-medium text-gold-text"
                                      >
                                        or similar
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                    {opt.madinahStars ? (
                                      <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-gold-text tabular-nums">
                                        <Star
                                          className="size-3 fill-gold text-gold"
                                          aria-hidden="true"
                                        />
                                        {opt.madinahStars}★
                                      </span>
                                    ) : (
                                      <span>Unrated</span>
                                    )}
                                    <span className="font-mono tabular-nums">
                                      {opt.madinahDistanceLabel || "Distance TBD"}
                                    </span>
                                    {opt.madinahIsShuttle && (
                                      <Badge
                                        variant="secondary"
                                        className="text-[10px]"
                                      >
                                        Shuttle
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              </TableCell>

                              <TableCell className="px-3 py-2.5 text-right align-middle">
                                {formatMatrixCellPrice(
                                  opt.sharingPricePkr,
                                  opt.netSharingPkr,
                                  showNet
                                )}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right align-middle">
                                {formatMatrixCellPrice(
                                  opt.quintPricePkr,
                                  opt.netQuintPkr,
                                  showNet
                                )}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right align-middle">
                                {formatMatrixCellPrice(
                                  opt.quadPricePkr,
                                  opt.netQuadPkr,
                                  showNet
                                )}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right align-middle">
                                {formatMatrixCellPrice(
                                  opt.triplePricePkr,
                                  opt.netTriplePkr,
                                  showNet
                                )}
                              </TableCell>
                              <TableCell className="px-3 py-2.5 text-right align-middle">
                                {formatMatrixCellPrice(
                                  opt.doublePricePkr,
                                  opt.netDoublePkr,
                                  showNet
                                )}
                              </TableCell>
                            </TableRow>
                          )
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>

                {matrixTotalPages > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      Showing{" "}
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {(safeMatrixPage - 1) * MATRIX_ROWS_PER_PAGE + 1}-
                        {Math.min(
                          safeMatrixPage * MATRIX_ROWS_PER_PAGE,
                          filteredMatrixOptions.length
                        )}
                      </span>{" "}
                      of{" "}
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {filteredMatrixOptions.length.toLocaleString("en-PK")}
                      </span>{" "}
                      combinations
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={safeMatrixPage <= 1}
                        onClick={() =>
                          setMatrixPage(Math.max(1, safeMatrixPage - 1))
                        }
                        className="cursor-pointer gap-1 bg-background text-xs"
                      >
                        <ChevronLeft className="size-3.5" aria-hidden="true" />
                        <span>Prev</span>
                      </Button>
                      <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                        {safeMatrixPage} / {matrixTotalPages}
                      </span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={safeMatrixPage >= matrixTotalPages}
                        onClick={() =>
                          setMatrixPage(
                            Math.min(matrixTotalPages, safeMatrixPage + 1)
                          )
                        }
                        className="cursor-pointer gap-1 bg-background text-xs"
                      >
                        <span>Next</span>
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="batches" className="mt-0">
            {pkg.departures.length === 0 ? (
              <Empty className="border border-dashed border-border bg-background p-6">
                <EmptyHeader>
                  <EmptyTitle className="text-xs font-semibold">
                    {isLandOnly
                      ? "Land-Only Package"
                      : "No Departure Batches Scheduled"}
                  </EmptyTitle>
                  <EmptyDescription className="text-xs">
                    {isLandOnly
                      ? "Land-only packages do not require flight departure batches."
                      : isSuperAdmin
                        ? "Use Add Batch above to publish seats."
                        : "Ask a Super Administrator to publish departure batches."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div
                tabIndex={0}
                className="overflow-x-auto rounded-lg border border-border bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Table className="min-w-[740px] text-xs">
                  <TableHeader>
                    <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                      <TableHead className="px-3 py-2">Batch Code</TableHead>
                      <TableHead className="px-3 py-2">Gateway</TableHead>
                      <TableHead className="px-3 py-2">Dates</TableHead>
                      <TableHead className="px-3 py-2">
                        Flights &amp; Baggage
                      </TableHead>
                      <TableHead className="px-3 py-2">Seats</TableHead>
                      {isSuperAdmin && (
                        <TableHead className="px-3 py-2 text-right">
                          Actions
                        </TableHead>
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pkg.departures.map((batch) => {
                      const remaining = Math.max(
                        0,
                        batch.totalSeats - batch.bookedSeats
                      )
                      return (
                        <TableRow key={batch.id ?? batch.batchCode}>
                          <TableCell className="px-3 py-2.5 font-mono font-bold text-foreground tabular-nums">
                            {isSuperAdmin
                              ? batch.batchCode
                              : maskPublicVendorCode(batch.batchCode)}
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            {batch.departureCity?.cityName || "Pakistan"}{" "}
                            <span className="font-mono text-muted-foreground">
                              ({batch.departureCity?.airportCode || "PK"})
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <span className="font-mono tabular-nums">
                              {batch.departureDate}
                            </span>{" "}
                            to{" "}
                            <span className="font-mono tabular-nums">
                              {batch.returnDate}
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono">
                                {batch.outboundFlightNumber || "TBA"} /{" "}
                                {batch.returnFlightNumber || "TBA"}
                              </span>
                              {batch.baggageAllowance && (
                                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                  <Luggage
                                    className="size-3"
                                    aria-hidden="true"
                                  />
                                  <span>{batch.baggageAllowance}</span>
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2.5 font-mono tabular-nums">
                            <strong>{remaining}</strong> / {batch.totalSeats}
                          </TableCell>
                          {isSuperAdmin && (
                            <TableCell className="px-3 py-2.5 text-right">
                              <div className="flex items-center justify-end gap-1">
                                {batch.id && (
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => onCloneBatch(batch)}
                                    className="cursor-pointer gap-1 border-gold-border text-[11px] font-semibold text-primary"
                                  >
                                    <Copy
                                      className="size-3 text-gold-text"
                                      aria-hidden="true"
                                    />
                                    <span>Clone</span>
                                  </Button>
                                )}
                                {pkg.id && (
                                  <DepartureBatchDialog
                                    batch={batch}
                                    packageId={pkg.id}
                                    cities={departureCities}
                                    todayPktIso={todayPktIso}
                                    defaultDurationDays={pkg.durationDays}
                                    onSaved={onBatchSaved}
                                    trigger={
                                      <Button
                                        type="button"
                                        size="icon-xs"
                                        variant="ghost"
                                        aria-label={`Edit batch ${batch.batchCode}`}
                                        className="cursor-pointer text-muted-foreground hover:text-foreground"
                                      >
                                        <Edit2
                                          className="size-3.5"
                                          aria-hidden="true"
                                        />
                                      </Button>
                                    }
                                  />
                                )}
                                {batch.id && (
                                  <Button
                                    type="button"
                                    size="icon-xs"
                                    variant="ghost"
                                    aria-label={`Delete batch ${batch.batchCode}`}
                                    onClick={() =>
                                      onDeleteBatch(batch.id!, batch.batchCode)
                                    }
                                    className="cursor-pointer text-status-danger hover:bg-status-danger-bg"
                                  >
                                    <Trash2
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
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
            )}
          </TabsContent>
        </Tabs>
      )}
    </section>
  )
}

export function PackageWorkbenchClient({
  initialPackages,
  airlines,
  hotels,
  departureCities,
  todayPktIso,
  isSuperAdmin = false,
  builderOpen: controlledBuilderOpen,
  onBuilderOpenChange,
  editingPackage: controlledEditingPackage,
  onEditingPackageChange,
  initialPagination,
  initialStatusFilter,
  suppliers: supplierOptionsProp = [],
}: PackageWorkbenchClientProps) {
  const queryClient = useSafeQueryClient()
  const router = useRouter()
  const isServerPaginated = Boolean(initialPagination)

  const builderHotels = React.useMemo<StudioHotelOption[]>(
    () =>
      hotels.map((h) => ({
        ...h,
        starRating: h.starRating ?? 0,
        distanceMeters: h.distanceMeters ?? undefined,
      })),
    [hotels]
  )

  const [packages, setPackages] =
    React.useState<StudioPackageRecord[]>(initialPackages)
  const [prevInitialPackages, setPrevInitialPackages] =
    React.useState(initialPackages)
  if (prevInitialPackages !== initialPackages) {
    setPrevInitialPackages(initialPackages)
    setPackages(initialPackages)
  }

  const [serverMeta, setServerMeta] = React.useState<StudioPaginationMeta>(
    () =>
      initialPagination ?? {
        page: 1,
        pageSize: FLIGHTS_PER_PAGE,
        totalCount: initialPackages.length,
        totalPages: Math.max(
          1,
          Math.ceil(initialPackages.length / FLIGHTS_PER_PAGE)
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

  const [internalBuilderOpen, setInternalBuilderOpen] = React.useState(false)
  const [internalEditingPkg, setInternalEditingPkg] =
    React.useState<StudioPackageRecord | null>(null)

  const isBuilderControlled =
    controlledBuilderOpen !== undefined && onBuilderOpenChange !== undefined
  const isBuilderOpen = isBuilderControlled
    ? controlledBuilderOpen
    : internalBuilderOpen
  const currentEditingPkg =
    onEditingPackageChange !== undefined
      ? (controlledEditingPackage ?? null)
      : internalEditingPkg

  function openCreateBuilder() {
    if (!isSuperAdmin) return
    if (onEditingPackageChange) {
      onEditingPackageChange(null)
    } else {
      setInternalEditingPkg(null)
    }
    if (onBuilderOpenChange) {
      onBuilderOpenChange(true)
    } else {
      setInternalBuilderOpen(true)
    }
  }

  function openEditBuilder(pkg: StudioPackageRecord) {
    if (!isSuperAdmin) return
    if (onEditingPackageChange) {
      onEditingPackageChange(pkg)
    } else {
      setInternalEditingPkg(pkg)
    }
    if (onBuilderOpenChange) {
      onBuilderOpenChange(true)
    } else {
      setInternalBuilderOpen(true)
    }
  }

  function setBuilderOpenState(nextOpen: boolean) {
    if (onBuilderOpenChange) {
      onBuilderOpenChange(nextOpen)
    } else {
      setInternalBuilderOpen(nextOpen)
    }
  }

  const [searchQuery, setSearchQuery] = React.useState("")
  const [gatewayFilter, setGatewayFilter] = React.useState<string>("all")
  const [airlineFilter, setAirlineFilter] = React.useState<string>("all")
  const [modeFilter, setModeFilter] = React.useState<ModeFilter>("all")
  const [visibilityFilter, setVisibilityFilter] =
    React.useState<VisibilityFilter>(() =>
      fromServerStatusFilter(
        initialStatusFilter,
        isServerPaginated ? "live" : "all"
      )
    )
  const [supplierFilter, setSupplierFilter] = React.useState<string>("all")
  const [currentPage, setCurrentPage] = React.useState(
    initialPagination?.page ?? 1
  )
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
      gateway: string
      airlineId: string
      modeFilter: ModeFilter
      visibility: VisibilityFilter
      supplierId: string
    }) => {
      if (!isServerPaginated) return
      const reqId = ++fetchRequestIdRef.current
      setIsFetchingPage(true)
      try {
        const res = await queryStudioPackagesPageAction({
          page: params.page,
          pageSize: serverMeta.pageSize,
          search: params.search,
          gateway: params.gateway,
          airlineId: params.airlineId,
          modeFilter: params.modeFilter,
          statusFilter: toServerStatusFilter(params.visibility),
          supplierId: isSuperAdmin ? params.supplierId : "all",
        })
        if (reqId !== fetchRequestIdRef.current) return
        if (!res.success) {
          toast.add({
            title: "Failed to load Umrah packages",
            description: res.error,
            type: "error",
          })
          return
        }
        setPackages(res.items)
        setServerMeta({
          page: res.page,
          pageSize: res.pageSize,
          totalCount: res.totalCount,
          totalPages: res.totalPages,
        })
        setCurrentPage(res.page)
      } catch (err: unknown) {
        if (reqId !== fetchRequestIdRef.current) return
        toast.add({
          title: "Failed to load Umrah packages",
          description:
            err instanceof Error
              ? err.message
              : "Network error loading packages.",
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

  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>(
    {}
  )

  const [notice, setNotice] = React.useState<{
    type: "success" | "info" | "error"
    text: string
  } | null>(null)

  const [cloneTarget, setCloneTarget] = React.useState<{
    pkg: StudioPackageRecord
    batch: StudioPackageRecord["departures"][number]
  } | null>(null)

  const [deleteTarget, setDeleteTarget] = React.useState<
    | { kind: "package"; id: string; title: string }
    | { kind: "batch"; id: string; batchCode: string; packageId: string }
    | null
  >(null)

  const airlineFilterOptions = React.useMemo(() => {
    const map = new Map<string, { id: string; label: string }>()
    for (const a of airlines) {
      map.set(a.id, { id: a.id, label: `${a.name} (${a.iataCode})` })
    }
    for (const pkg of packages) {
      if (pkg.airline && !map.has(pkg.airline.id)) {
        map.set(pkg.airline.id, {
          id: pkg.airline.id,
          label: `${pkg.airline.name} (${pkg.airline.iataCode})`,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    )
  }, [airlines, packages])

  const airlineSelectItems = React.useMemo(
    () => [
      { value: "all", label: "All Airlines" },
      ...airlineFilterOptions.map((a) => ({ value: a.id, label: a.label })),
    ],
    [airlineFilterOptions]
  )

  const supplierFilterOptions = React.useMemo(() => {
    if (!isSuperAdmin) return []
    const map = new Map<string, { id: string; name: string }>()
    for (const s of supplierOptionsProp) {
      map.set(s.id, { id: s.id, name: s.name })
    }
    for (const pkg of packages) {
      if (pkg.supplier) {
        map.set(pkg.supplier.id, {
          id: pkg.supplier.id,
          name: pkg.supplier.name,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [supplierOptionsProp, packages, isSuperAdmin])

  const supplierSelectItems = React.useMemo(
    () => [
      { value: "all", label: "All Suppliers" },
      ...supplierFilterOptions.map((s) => ({ value: s.id, label: s.name })),
      { value: "manual", label: "Manual" },
    ],
    [supplierFilterOptions]
  )

  const filteredPackages = React.useMemo(() => {
    if (isServerPaginated) {
      return packages
    }
    const q = searchQuery.trim().toLowerCase()
    return packages.filter((pkg) => {
      if (visibilityFilter === "live" && !pkg.isActive) return false
      if (visibilityFilter === "hidden" && pkg.isActive) return false

      if (
        modeFilter !== "all" &&
        (pkg.packageMode ?? "with_flight") !== modeFilter
      ) {
        return false
      }

      if (airlineFilter !== "all") {
        const pkgAirlineId = pkg.airline?.id ?? pkg.airlineId ?? ""
        if (pkgAirlineId !== airlineFilter) return false
      }

      if (gatewayFilter !== "all") {
        const matchesGateway = pkg.departures.some(
          (dep) =>
            dep.departureCity?.airportCode?.toUpperCase() === gatewayFilter
        )
        if (!matchesGateway) return false
      }

      if (isSuperAdmin && supplierFilter !== "all") {
        if (supplierFilter === "manual") {
          if (pkg.supplierId || pkg.supplier) return false
        } else if (
          pkg.supplier?.id !== supplierFilter &&
          pkg.supplierId !== supplierFilter
        ) {
          return false
        }
      }

      if (!q) return true

      const makkahName =
        pkg.makkahHotel?.name ?? pkg.makkahHotelNameSnapshot ?? ""
      const madinahName =
        pkg.madinahHotel?.name ?? pkg.madinahHotelNameSnapshot ?? ""

      return (
        pkg.title.toLowerCase().includes(q) ||
        pkg.slug.toLowerCase().includes(q) ||
        makkahName.toLowerCase().includes(q) ||
        madinahName.toLowerCase().includes(q) ||
        (pkg.airline?.name ?? "").toLowerCase().includes(q) ||
        (pkg.airline?.iataCode ?? "").toLowerCase().includes(q) ||
        (isSuperAdmin ? (pkg.supplier?.name ?? "").toLowerCase() : "").includes(
          q
        ) ||
        pkg.departures.some(
          (d) =>
            (isSuperAdmin
              ? d.batchCode
              : maskPublicVendorCode(d.batchCode)
            )
              .toLowerCase()
              .includes(q) ||
            (d.outboundFlightNumber ?? "").toLowerCase().includes(q) ||
            (d.returnFlightNumber ?? "").toLowerCase().includes(q) ||
            (d.departureCity?.cityName ?? "").toLowerCase().includes(q) ||
            (d.departureCity?.airportCode ?? "").toLowerCase().includes(q)
        )
      )
    })
  }, [
    isServerPaginated,
    packages,
    searchQuery,
    visibilityFilter,
    modeFilter,
    airlineFilter,
    gatewayFilter,
    supplierFilter,
    isSuperAdmin,
  ])

  const effectivePageSize = isServerPaginated
    ? serverMeta.pageSize
    : FLIGHTS_PER_PAGE
  const totalDisplayCount = isServerPaginated
    ? serverMeta.totalCount
    : filteredPackages.length
  const totalPages = isServerPaginated
    ? serverMeta.totalPages
    : Math.max(1, Math.ceil(filteredPackages.length / FLIGHTS_PER_PAGE))
  const safePage = isServerPaginated
    ? serverMeta.page
    : Math.min(currentPage, totalPages)
  const paginatedPackages = React.useMemo(() => {
    if (isServerPaginated) {
      return packages
    }
    const start = (safePage - 1) * FLIGHTS_PER_PAGE
    return filteredPackages.slice(start, start + FLIGHTS_PER_PAGE)
  }, [isServerPaginated, packages, filteredPackages, safePage])

  const defaultVisibility: VisibilityFilter = isServerPaginated ? "live" : "all"
  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    gatewayFilter !== "all" ||
    airlineFilter !== "all" ||
    modeFilter !== "all" ||
    visibilityFilter !== defaultVisibility ||
    supplierFilter !== "all"

  function resetAllFilters() {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }
    setSearchQuery("")
    setGatewayFilter("all")
    setAirlineFilter("all")
    setModeFilter("all")
    setVisibilityFilter(defaultVisibility)
    setSupplierFilter("all")
    setCurrentPage(1)
    if (isServerPaginated) {
      void runServerQuery({
        page: 1,
        search: "",
        gateway: "all",
        airlineId: "all",
        modeFilter: "all",
        visibility: defaultVisibility,
        supplierId: "all",
      })
    }
  }

  function handleSearchInputChange(nextVal: string) {
    setSearchQuery(nextVal)
    setCurrentPage(1)
    if (!isServerPaginated) return
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }
    searchDebounceRef.current = setTimeout(() => {
      void runServerQuery({
        page: 1,
        search: nextVal,
        gateway: gatewayFilter,
        airlineId: airlineFilter,
        modeFilter,
        visibility: visibilityFilter,
        supplierId: supplierFilter,
      })
    }, 280)
  }

  function handlePageNavigation(targetPage: number) {
    const clamped = Math.max(1, Math.min(totalPages, targetPage))
    if (isServerPaginated) {
      void runServerQuery({
        page: clamped,
        search: searchQuery,
        gateway: gatewayFilter,
        airlineId: airlineFilter,
        modeFilter,
        visibility: visibilityFilter,
        supplierId: supplierFilter,
      })
      return
    }
    setCurrentPage(clamped)
  }

  function handleToggleCombinations(pkg: StudioPackageRecord) {
    const pkgId = pkg.id ?? pkg.slug
    setExpandedIds((prev) => ({ ...prev, [pkgId]: !prev[pkgId] }))
  }

  const toggleVisibilityMutation = useMutation(
    {
      mutationFn: async ({
        pkg,
        nextActive,
      }: {
        pkg: StudioPackageRecord
        nextActive: boolean
      }) => {
        if (!pkg.id) {
          throw new Error("Package ID is missing.")
        }
        const res = await toggleInventoryActiveAction({
          itemType: "umrah_package",
          id: pkg.id,
          isActive: nextActive,
        })
        if (!res.success) {
          throw new Error(res.error || "Failed to toggle package visibility.")
        }
        return { pkg, nextActive }
      },
      onMutate: () => {
        setNotice(null)
      },
      onSuccess: ({ pkg, nextActive }) => {
        setPackages((prev) =>
          prev.map((item) =>
            item.id === pkg.id ? { ...item, isActive: nextActive } : item
          )
        )
        if (pkg.id) {
          void queryClient.invalidateQueries({
            queryKey: ["admin-flight-options", pkg.id],
          })
        }
        const text = nextActive
          ? `"${pkg.title}" is now Live on Website.`
          : `"${pkg.title}" is now Hidden from Website.`
        setNotice({ type: "info", text })
        toast.add({
          title: nextActive ? "Package published live" : "Package hidden",
          description: text,
          type: "success",
        })
        if (isServerPaginated) {
          void runServerQuery({
            page: safePage,
            search: searchQuery,
            gateway: gatewayFilter,
            airlineId: airlineFilter,
            modeFilter,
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
            : "Failed to toggle package visibility."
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
      mutationFn: async (current: NonNullable<typeof deleteTarget>) => {
        if (current.kind === "package") {
          const res = await deleteGroupPackage(current.id)
          return { kind: "package" as const, current, res }
        }
        const res = await deleteGroupDeparture(current.id)
        return { kind: "batch" as const, current, res }
      },
      onMutate: () => {
        setNotice(null)
      },
      onSuccess: ({ kind, current, res }) => {
        if (kind === "package" && current.kind === "package") {
          if (res.softDeleted) {
            setPackages((prev) =>
              prev.map((p) =>
                p.id === current.id
                  ? {
                      ...p,
                      isActive: false,
                      departures: p.departures.map((d) =>
                        d.status === "open" || d.status === "filling_fast"
                          ? { ...d, status: "closed" }
                          : d
                      ),
                    }
                  : p
              )
            )
            void queryClient.invalidateQueries({
              queryKey: ["admin-flight-options", current.id],
            })
            setNotice({ type: "info", text: res.error })
            toast.add({
              title: "Package deactivated safely",
              description: res.error,
              type: "info",
            })
            setDeleteTarget(null)
            if (isServerPaginated) {
              void runServerQuery({
                page: safePage,
                search: searchQuery,
                gateway: gatewayFilter,
                airlineId: airlineFilter,
                modeFilter,
                visibility: visibilityFilter,
                supplierId: supplierFilter,
              })
            }
            router.refresh()
            return
          }
          if (!res.success) {
            const text = res.error || "Failed to delete group package."
            setNotice({ type: "error", text })
            toast.add({ title: "Delete failed", description: text, type: "error" })
            setDeleteTarget(null)
            return
          }
          setPackages((prev) => prev.filter((p) => p.id !== current.id))
          void queryClient.invalidateQueries({
            queryKey: ["admin-flight-options", current.id],
          })
          const text = `Deleted package "${current.title}".`
          setNotice({ type: "success", text })
          toast.add({ title: "Package deleted", description: text, type: "success" })
          setDeleteTarget(null)
          if (isServerPaginated) {
            void runServerQuery({
              page: safePage,
              search: searchQuery,
              gateway: gatewayFilter,
              airlineId: airlineFilter,
              modeFilter,
              visibility: visibilityFilter,
              supplierId: supplierFilter,
            })
          }
          router.refresh()
          return
        }

        if (kind === "batch" && current.kind === "batch") {
          if (res.softDeleted) {
            setPackages((prev) =>
              prev.map((p) =>
                p.id === current.packageId
                  ? {
                      ...p,
                      departures: p.departures.map((d) =>
                        d.id === current.id ? { ...d, status: "closed" } : d
                      ),
                    }
                  : p
              )
            )
            setNotice({ type: "info", text: res.error })
            toast.add({
              title: "Departure batch closed",
              description: res.error,
              type: "info",
            })
            setDeleteTarget(null)
            if (isServerPaginated) {
              void runServerQuery({
                page: safePage,
                search: searchQuery,
                gateway: gatewayFilter,
                airlineId: airlineFilter,
                modeFilter,
                visibility: visibilityFilter,
                supplierId: supplierFilter,
              })
            }
            router.refresh()
            return
          }
          if (!res.success) {
            const text = res.error || "Failed to delete departure batch."
            setNotice({ type: "error", text })
            toast.add({ title: "Delete failed", description: text, type: "error" })
            setDeleteTarget(null)
            return
          }
          setPackages((prev) =>
            prev.map((p) =>
              p.id === current.packageId
                ? {
                    ...p,
                    departures: p.departures.filter((d) => d.id !== current.id),
                  }
                : p
            )
          )
          const text = `Deleted departure batch "${current.batchCode}".`
          setNotice({ type: "success", text })
          toast.add({ title: "Batch deleted", description: text, type: "success" })
          setDeleteTarget(null)
          if (isServerPaginated) {
            void runServerQuery({
              page: safePage,
              search: searchQuery,
              gateway: gatewayFilter,
              airlineId: airlineFilter,
              modeFilter,
              visibility: visibilityFilter,
              supplierId: supplierFilter,
            })
          }
          router.refresh()
        }
      },
      onError: (err) => {
        const text =
          err instanceof Error ? err.message : "Failed to complete deletion."
        setNotice({ type: "error", text })
        toast.add({ title: "Delete failed", description: text, type: "error" })
        setDeleteTarget(null)
      },
    },
    queryClient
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
          ) : notice.type === "info" ? (
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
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
              className="cursor-pointer text-[11px] font-semibold underline"
            >
              Dismiss
            </Button>
          </AlertAction>
        </Alert>
      )}

      {/* Clean Saer-Style Filter & Action Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <InputGroup className="h-9 flex-1 bg-background lg:max-w-md">
            <InputGroupAddon align="inline-start">
              <Search aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              id="workbench-package-search"
              aria-label="Search flight #, city, hotel, slug, or batch"
              placeholder="Flight #, city, hotel, slug…"
              value={searchQuery}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              className="text-xs"
            />
            {searchQuery && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label="Clear package search"
                  onClick={() => handleSearchInputChange("")}
                >
                  <X aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>

          <div className="flex flex-wrap items-center gap-2">
            {/* Active / Hidden / All Status Toggle */}
            <div
              role="group"
              aria-label="Filter packages by status"
              className="inline-flex h-9 items-center gap-0.5 rounded-lg border border-border bg-secondary/70 p-1"
            >
              {STATUS_FILTER_PILLS.map((opt) => {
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
                      setCurrentPage(1)
                      if (isServerPaginated) {
                        void runServerQuery({
                          page: 1,
                          search: searchQuery,
                          gateway: gatewayFilter,
                          airlineId: airlineFilter,
                          modeFilter,
                          visibility: opt.value,
                          supplierId: supplierFilter,
                        })
                      }
                    }}
                    className={cn(
                      "h-7 cursor-pointer px-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50",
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
              items={airlineSelectItems}
              value={airlineFilter}
              onValueChange={(value) => {
                if (value !== null) {
                  setAirlineFilter(value)
                  setCurrentPage(1)
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: 1,
                      search: searchQuery,
                      gateway: gatewayFilter,
                      airlineId: value,
                      modeFilter,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                }
              }}
            >
              <SelectTrigger
                aria-label="Filter by airline"
                className="max-w-[190px] cursor-pointer bg-background text-xs font-medium data-[size=default]:h-9"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {airlineSelectItems.map((a) => (
                    <SelectItem key={a.value} value={a.value}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              items={MODE_FILTER_ITEMS}
              value={modeFilter}
              onValueChange={(value) => {
                if (
                  value === "all" ||
                  value === "with_flight" ||
                  value === "land_only"
                ) {
                  setModeFilter(value)
                  setCurrentPage(1)
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: 1,
                      search: searchQuery,
                      gateway: gatewayFilter,
                      airlineId: airlineFilter,
                      modeFilter: value,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                }
              }}
            >
              <SelectTrigger
                aria-label="Filter by package mode"
                className="cursor-pointer bg-background text-xs font-medium data-[size=default]:h-9"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {MODE_FILTER_ITEMS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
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
                    setCurrentPage(1)
                    if (isServerPaginated) {
                      void runServerQuery({
                        page: 1,
                        search: searchQuery,
                        gateway: gatewayFilter,
                        airlineId: airlineFilter,
                        modeFilter,
                        visibility: visibilityFilter,
                        supplierId: value,
                      })
                    }
                  }
                }}
              >
                <SelectTrigger
                  aria-label="Filter by supplier"
                  className="cursor-pointer bg-background text-xs font-medium data-[size=default]:h-9"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {supplierSelectItems.map((s) => (
                      <SelectItem key={s.value} value={s.value}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}

            {isSuperAdmin && (
              <Button
                type="button"
                size="sm"
                onClick={openCreateBuilder}
                className="h-9 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:bg-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="size-3.5 text-gold" aria-hidden="true" />
                <span>New Manual Package</span>
              </Button>
            )}
          </div>
        </div>

        {/* Gateway City Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-muted-foreground">
              Gateway:
            </span>
            {GATEWAY_PILLS.map((gw) => {
              const active = gatewayFilter === gw.code
              return (
                <Button
                  key={gw.code}
                  type="button"
                  size="xs"
                  variant={active ? "default" : "secondary"}
                  aria-pressed={active}
                  disabled={isFetchingPage}
                  onClick={() => {
                    setGatewayFilter(gw.code)
                    setCurrentPage(1)
                    if (isServerPaginated) {
                      void runServerQuery({
                        page: 1,
                        search: searchQuery,
                        gateway: gw.code,
                        airlineId: airlineFilter,
                        modeFilter,
                        visibility: visibilityFilter,
                        supplierId: supplierFilter,
                      })
                    }
                  }}
                  className={cn(
                    "cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50",
                    gw.code !== "all" && "font-mono",
                    active
                      ? "bg-primary font-semibold text-primary-foreground active:bg-primary/85"
                      : "bg-secondary text-foreground hover:bg-accent active:bg-accent/80"
                  )}
                >
                  {gw.label}
                </Button>
              )
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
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
              flight groups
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
      </div>

      {/* Empty States */}
      {totalDisplayCount === 0 && !hasActiveFilters && visibilityFilter === defaultVisibility && !isServerPaginated ? (
        <Empty className="border border-dashed border-border bg-card p-10">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="size-11 rounded-xl bg-accent/50 text-gold-text">
              <Building2 className="size-6" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="text-base font-bold text-foreground">
              No Umrah Packages Loaded Yet
            </EmptyTitle>
            <EmptyDescription className="text-xs">
              Create a manual Umrah package or sync live flights from{" "}
              {STUDIO_SYNC_VENDORS_LABEL}.
            </EmptyDescription>
          </EmptyHeader>
          {isSuperAdmin && (
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                onClick={openCreateBuilder}
                className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Plus className="size-3.5 text-gold" aria-hidden="true" />
                <span>New Manual Package</span>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : paginatedPackages.length === 0 ? (
        <Empty className="border border-dashed border-border bg-card p-8">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="size-11 rounded-xl bg-accent/50 text-gold-text">
              <Building2 className="size-6" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="text-sm font-semibold text-foreground">
              {hasActiveFilters || isServerPaginated
                ? "No Umrah flight groups match your current filters"
                : "No Umrah Packages Loaded Yet"}
            </EmptyTitle>
            <EmptyDescription className="text-xs">
              {hasActiveFilters
                ? "Switch status (Active / Hidden / All) or clear active search and gateway filters."
                : `Create a manual Umrah package or sync live flights from ${STUDIO_SYNC_VENDORS_LABEL}.`}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {hasActiveFilters ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={resetAllFilters}
                className="cursor-pointer text-xs font-semibold"
              >
                Clear All Filters
              </Button>
            ) : isSuperAdmin ? (
              <Button
                type="button"
                size="sm"
                onClick={openCreateBuilder}
                className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Plus className="size-3.5 text-gold" aria-hidden="true" />
                <span>New Manual Package</span>
              </Button>
            ) : null}
          </EmptyContent>
        </Empty>
      ) : (
        <div
          aria-busy={isFetchingPage}
          className="flex flex-col gap-3"
        >
          {paginatedPackages.map((pkg) => {
            const pkgId = pkg.id ?? pkg.slug
            const isTogglingThis =
              toggleVisibilityMutation.isPending &&
              toggleVisibilityMutation.variables?.pkg.id === pkg.id
            return (
              <FlightPackageRowCard
                key={pkgId}
                pkg={pkg}
                todayPktIso={todayPktIso}
                isSuperAdmin={isSuperAdmin}
                isExpanded={Boolean(expandedIds[pkgId])}
                isToggleBusy={isTogglingThis}
                departureCities={departureCities}
                onToggleCombinations={() => handleToggleCombinations(pkg)}
                onToggleActive={() => {
                  if (!pkg.id) return
                  toggleVisibilityMutation.mutate({
                    pkg,
                    nextActive: !pkg.isActive,
                  })
                }}
                onEdit={() => openEditBuilder(pkg)}
                onDeletePackage={() =>
                  pkg.id &&
                  setDeleteTarget({
                    kind: "package",
                    id: pkg.id,
                    title: pkg.title,
                  })
                }
                onCloneBatch={(batch) => setCloneTarget({ pkg, batch })}
                onDeleteBatch={(batchId, batchCode) =>
                  setDeleteTarget({
                    kind: "batch",
                    id: batchId,
                    batchCode,
                    packageId: pkgId,
                  })
                }
                onBatchSaved={() => {
                  if (pkg.id) {
                    void queryClient.invalidateQueries({
                      queryKey: ["admin-flight-options", pkg.id],
                    })
                  }
                  toast.add({
                    title: "Departure batch saved",
                    description: `Updated departures for "${pkg.title}".`,
                    type: "success",
                  })
                  if (isServerPaginated) {
                    void runServerQuery({
                      page: safePage,
                      search: searchQuery,
                      gateway: gatewayFilter,
                      airlineId: airlineFilter,
                      modeFilter,
                      visibility: visibilityFilter,
                      supplierId: supplierFilter,
                    })
                  }
                  router.refresh()
                }}
              />
            )
          })}

          {/* Pagination Footer */}
          {(isServerPaginated ? totalDisplayCount > 0 : totalPages > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-3 text-xs shadow-2xs">
              <span className="text-muted-foreground">
                Page{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {safePage}
                </span>{" "}
                of{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {totalPages}
                </span>{" "}
                · Showing{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {((safePage - 1) * effectivePageSize + 1).toLocaleString(
                    "en-PK"
                  )}
                </span>{" "}
                to{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {Math.min(
                    safePage * effectivePageSize,
                    totalDisplayCount
                  ).toLocaleString("en-PK")}
                </span>{" "}
                of{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {totalDisplayCount.toLocaleString("en-PK")}
                </span>{" "}
                flight groups
              </span>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={safePage <= 1 || isFetchingPage}
                  onClick={() => handlePageNavigation(safePage - 1)}
                  className="cursor-pointer gap-1 text-xs active:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </Button>
                <span className="text-xs font-semibold text-foreground">
                  <span className="font-mono tabular-nums">{safePage}</span> /{" "}
                  <span className="font-mono tabular-nums">{totalPages}</span>
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={safePage >= totalPages || isFetchingPage}
                  onClick={() => handlePageNavigation(safePage + 1)}
                  className="cursor-pointer gap-1 text-xs active:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>Next</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {isSuperAdmin && (
        <>
          {/* 3-Step Slide-Over Package & Batch Builder */}
          <PackageBuilderSheet
            open={isBuilderOpen}
            onOpenChange={setBuilderOpenState}
            pkg={currentEditingPkg ? toBuilderPackage(currentEditingPkg) : null}
            airlines={airlines}
            hotels={builderHotels}
            departureCities={departureCities}
            todayPktIso={todayPktIso}
            onSaved={(savedPkg) => {
              setPackages((prev) => {
                const exists = prev.some((p) => p.id === savedPkg.id)
                if (exists) {
                  return prev.map((p) =>
                    p.id === savedPkg.id
                      ? {
                          ...savedPkg,
                          optionsCount: savedPkg.multiHotelOptions?.length
                            ? 1 + savedPkg.multiHotelOptions.length
                            : 1,
                        }
                      : p
                  )
                }
                return [
                  {
                    ...savedPkg,
                    optionsCount: savedPkg.multiHotelOptions?.length
                      ? 1 + savedPkg.multiHotelOptions.length
                      : 1,
                  },
                  ...prev,
                ]
              })
              if (savedPkg.id) {
                void queryClient.invalidateQueries({
                  queryKey: ["admin-flight-options", savedPkg.id],
                })
              }
              const savedMsg = `Saved package "${savedPkg.title}" with ${savedPkg.departures.length} departure ${savedPkg.departures.length === 1 ? "batch" : "batches"}.`
              setNotice({ type: "success", text: savedMsg })
              toast.add({
                title: "Umrah package saved",
                description: savedMsg,
                type: "success",
              })
              if (isServerPaginated) {
                void runServerQuery({
                  page: safePage,
                  search: searchQuery,
                  gateway: gatewayFilter,
                  airlineId: airlineFilter,
                  modeFilter,
                  visibility: visibilityFilter,
                  supplierId: supplierFilter,
                })
              }
              router.refresh()
            }}
          />

          {/* Clone Batch to Gateways Dialog */}
          <Dialog
            open={Boolean(cloneTarget)}
            onOpenChange={(open) => {
              if (!open) setCloneTarget(null)
            }}
          >
            <DialogContent className="sm:max-w-md">
              {cloneTarget && (
                <CloneBatchDialogBody
                  key={cloneTarget.batch.id ?? cloneTarget.batch.batchCode}
                  pkg={cloneTarget.pkg}
                  sourceBatch={cloneTarget.batch}
                  cities={departureCities}
                  onCancel={() => setCloneTarget(null)}
                  onCloned={(clonedBatches) => {
                    const targetPkgId = cloneTarget.pkg.id
                    setPackages((prev) =>
                      prev.map((p) =>
                        p.id === targetPkgId
                          ? {
                              ...p,
                              departures: [...p.departures, ...clonedBatches],
                            }
                          : p
                      )
                    )
                    setCloneTarget(null)
                    const cloneMsg = `Cloned ${clonedBatches.map((b) => b.batchCode).join(", ")} cleanly.`
                    setNotice({ type: "success", text: cloneMsg })
                    toast.add({
                      title: "Batches cloned",
                      description: cloneMsg,
                      type: "success",
                    })
                    if (isServerPaginated) {
                      void runServerQuery({
                        page: safePage,
                        search: searchQuery,
                        gateway: gatewayFilter,
                        airlineId: airlineFilter,
                        modeFilter,
                        visibility: visibilityFilter,
                        supplierId: supplierFilter,
                      })
                    }
                    router.refresh()
                  }}
                />
              )}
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
                <AlertDialogTitle className="font-sans text-base font-bold text-status-danger">
                  {deleteTarget?.kind === "package"
                    ? "Delete Group Package"
                    : "Delete Departure Batch"}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-xs text-muted-foreground">
                  {deleteTarget?.kind === "package"
                    ? `Delete "${deleteTarget.title}" and its batches? Packages with active pilgrim applications are deactivated safely instead.`
                    : deleteTarget
                      ? `Delete departure batch "${deleteTarget.batchCode}"? Batches with existing pilgrim applications will be closed instead.`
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
