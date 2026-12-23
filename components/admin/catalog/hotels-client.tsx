"use client"

import * as React from "react"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { HotelData, HotelDialog } from "./hotel-dialog"
import {
  deleteHotel,
  mergeHotelsAction,
  swapCatalogEntityOrderAction,
  toggleHotelActive,
} from "@/app/actions/catalog"
import { shouldBypassNextImageOptimization } from "@/components/seo/umrah-pricing-helpers"
import {
  canonicalizeHotelName,
  isAllowedGoogleMapsUrl,
} from "@/lib/domain/hotel-canonical"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Alert, AlertDescription } from "@/components/ui/alert"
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { toast } from "@/components/ui/toast"
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Bus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Edit2,
  ExternalLink,
  Footprints,
  GitMerge,
  Images,
  Loader2,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  X,
  XCircle,
} from "lucide-react"

const PAGE_SIZE = 24

type PropertyFilterValue =
  | "all"
  | "walking"
  | "shuttle"
  | "featured"
  | "missing_photo"
  | "unverified"
  | "duplicates"

function isRenderableHotelImage(raw: string | null | undefined): boolean {
  const trimmed = raw?.trim() ?? ""
  if (!trimmed) return false
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\")
  }
  try {
    const parsed = new URL(trimmed)
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      Boolean(parsed.hostname)
    )
  } catch {
    return false
  }
}

export type CatalogHotelRecord = HotelData

export interface SyncedHotelNightlyRateSummary {
  currency: "SAR" | "PKR"
  supplierName: string
  supplierCodePrefix: string
  roePkrPerSar: number | null
  sharing: number | null
  quad: number | null
  triple: number | null
  double: number | null
  room: number | null
  primaryNet: number | null
  secondaryNet: number | null
  lastSyncedAt: string
}

interface DuplicateAnalysis {
  duplicateHotelIds: Set<string>
  matchPartnersById: Map<string, Set<string>>
}

function extractNumericTokens(tokens: readonly string[]): Set<string> {
  const nums = new Set<string>()
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      nums.add(tok)
    } else {
      const matches = tok.match(/\d+/g)
      if (matches) {
        for (const m of matches) {
          nums.add(m)
        }
      }
    }
  }
  return nums
}

function numericTokenSetsEqual(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>
): boolean {
  if (a.size !== b.size) return false
  for (const val of a) {
    if (!b.has(val)) return false
  }
  return true
}

function normalizedLevenshteinSimilarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  const maxLen = Math.max(a.length, b.length)
  if (maxLen === 0) return 1
  if (Math.abs(a.length - b.length) / maxLen > 0.25) return 0

  const lenA = a.length
  const lenB = b.length
  let prev = new Array<number>(lenB + 1)
  let curr = new Array<number>(lenB + 1)
  for (let j = 0; j <= lenB; j++) {
    prev[j] = j
  }

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i
    const chA = a.charCodeAt(i - 1)
    for (let j = 1; j <= lenB; j++) {
      const cost = chA === b.charCodeAt(j - 1) ? 0 : 1
      const del = prev[j]! + 1
      const ins = curr[j - 1]! + 1
      const sub = prev[j - 1]! + cost
      curr[j] = Math.min(del, ins, sub)
    }
    const tmp = prev
    prev = curr
    curr = tmp
  }

  return 1 - prev[lenB]! / maxLen
}

function computePotentialDuplicateHotels(
  hotels: readonly CatalogHotelRecord[]
): DuplicateAnalysis {
  const duplicateHotelIds = new Set<string>()
  const matchPartnersById = new Map<string, Set<string>>()

  const byCity: Record<
    "makkah" | "madinah",
    Array<{
      id: string
      canonicalKey: string
      tokens: string[]
      tokenSet: Set<string>
      numericTokens: Set<string>
      joined: string
    }>
  > = {
    makkah: [],
    madinah: [],
  }

  for (const hotel of hotels) {
    if (!hotel.id) continue
    const canonical = canonicalizeHotelName(hotel.city, hotel.name)
    if (canonical.tokens.length === 0) continue
    byCity[hotel.city].push({
      id: hotel.id,
      canonicalKey: canonical.canonicalKey,
      tokens: canonical.tokens,
      tokenSet: new Set(canonical.tokens),
      numericTokens: extractNumericTokens(canonical.tokens),
      joined: canonical.tokens.join(" "),
    })
  }

  for (const cityList of [byCity.makkah, byCity.madinah]) {
    for (let i = 0; i < cityList.length; i++) {
      const a = cityList[i]!

      for (let j = i + 1; j < cityList.length; j++) {
        const b = cityList[j]!

        // Strict numeric-token parity prevents flagging numbered branches (e.g. "Hiba Hijrah 1" vs "6")
        if (!numericTokenSetsEqual(a.numericTokens, b.numericTokens)) {
          continue
        }

        const sameCanonicalKey = Boolean(
          a.canonicalKey && a.canonicalKey === b.canonicalKey
        )

        let isPotentialDuplicate = sameCanonicalKey
        if (!isPotentialDuplicate) {
          let intersection = 0
          for (const tok of a.tokenSet) {
            if (b.tokenSet.has(tok)) intersection += 1
          }
          const union = a.tokenSet.size + b.tokenSet.size - intersection
          const jaccard = union > 0 ? intersection / union : 0

          if (jaccard >= 0.65) {
            isPotentialDuplicate = true
          } else if (Math.min(a.joined.length, b.joined.length) >= 5) {
            const charSimilarity = normalizedLevenshteinSimilarity(
              a.joined,
              b.joined
            )
            isPotentialDuplicate = charSimilarity >= 0.82
          }
        }

        if (isPotentialDuplicate) {
          duplicateHotelIds.add(a.id)
          duplicateHotelIds.add(b.id)

          let partnersA = matchPartnersById.get(a.id)
          if (!partnersA) {
            partnersA = new Set<string>()
            matchPartnersById.set(a.id, partnersA)
          }
          partnersA.add(b.id)

          let partnersB = matchPartnersById.get(b.id)
          if (!partnersB) {
            partnersB = new Set<string>()
            matchPartnersById.set(b.id, partnersB)
          }
          partnersB.add(a.id)
        }
      }
    }
  }

  return { duplicateHotelIds, matchPartnersById }
}

function MergeHotelDialogBody({
  source,
  allHotels,
  duplicatePartnerIds,
  isBusy,
  onBusyChange,
  onMerged,
}: {
  source: CatalogHotelRecord
  allHotels: readonly CatalogHotelRecord[]
  duplicatePartnerIds: ReadonlySet<string>
  isBusy: boolean
  onBusyChange: (busy: boolean) => void
  onMerged: (mergedTarget: CatalogHotelRecord, removedSourceId: string) => void
}) {
  const [targetSearch, setTargetSearch] = useState("")
  const [selectedTargetId, setSelectedTargetId] = useState<string>("")
  const [mergeError, setMergeError] = useState<string | null>(null)

  const candidates = React.useMemo(() => {
    const q = targetSearch.trim().toLowerCase()
    return allHotels
      .filter((candidate) => {
        if (!candidate.id || candidate.id === source.id) return false
        if (candidate.city !== source.city) return false
        if (!q) return true
        return (
          candidate.name.toLowerCase().includes(q) ||
          (candidate.canonicalKey?.toLowerCase().includes(q) ?? false) ||
          candidate.distanceLabel.toLowerCase().includes(q)
        )
      })
      .sort((a, b) => {
        const aIsMatch = Boolean(a.id && duplicatePartnerIds.has(a.id))
        const bIsMatch = Boolean(b.id && duplicatePartnerIds.has(b.id))
        const aVerified = a.isVerified !== false
        const bVerified = b.isVerified !== false

        const priorityA = (aIsMatch ? 4 : 0) + (aVerified ? 2 : 0)
        const priorityB = (bIsMatch ? 4 : 0) + (bVerified ? 2 : 0)
        if (priorityA !== priorityB) return priorityB - priorityA
        return a.name.localeCompare(b.name)
      })
  }, [allHotels, source.id, source.city, targetSearch, duplicatePartnerIds])

  const selectedTarget =
    candidates.find((c) => c.id === selectedTargetId) ??
    allHotels.find((h) => h.id === selectedTargetId) ??
    null

  async function handleConfirmMerge() {
    if (!source.id || !selectedTargetId) return
    setMergeError(null)
    onBusyChange(true)

    try {
      const res = await mergeHotelsAction({
        sourceHotelId: source.id,
        targetHotelId: selectedTargetId,
      })

      if (!res.success || !res.data) {
        const msg = res.error || "Failed to merge duplicate hotels."
        setMergeError(msg)
        toast.add({
          title: "Merge failed",
          description: msg,
          type: "error",
        })
        return
      }

      const migratedSummary = `${res.stats.vendorCatalogRatesMigrated} vendor rates, ${res.stats.applicationStaysMigrated} stays, and ${res.stats.makkahPackagesMigrated + res.stats.madinahPackagesMigrated} packages migrated`
      toast.add({
        title: "Duplicate hotel merged",
        description: `${source.name} merged into ${res.data.name} (${migratedSummary}).`,
        type: "success",
      })
      onMerged(res.data, source.id)
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to merge duplicate hotels."
      setMergeError(msg)
      toast.add({
        title: "Merge failed",
        description: msg,
        type: "error",
      })
    } finally {
      onBusyChange(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Merge Duplicate Hotel</DialogTitle>
        <DialogDescription>
          Choose the canonical {source.city === "makkah" ? "Makkah" : "Madinah"}{" "}
          hotel to keep. All references from the duplicate will migrate
          atomically.
        </DialogDescription>
      </DialogHeader>

      {mergeError && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertDescription className="text-xs text-status-danger">
            {mergeError}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-4 py-1">
        {/* Source Duplicate */}
        <div className="flex flex-col gap-1.5 rounded-xl border border-status-danger-border bg-status-danger-bg/45 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-status-danger">
              Source (Duplicate to Remove)
            </span>
            <Badge
              variant="outline"
              className="border-status-danger-border bg-background text-xs text-status-danger"
            >
              {source.isVerified === false ? "Unverified" : "Verified"}
            </Badge>
          </div>
          <p className="text-sm font-semibold text-foreground">{source.name}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="capitalize">{source.city}</span>
            <span>
              {source.starRating !== null
                ? `${source.starRating} Stars`
                : "Unrated"}
            </span>
            <span>{source.distanceLabel}</span>
          </div>
        </div>

        {/* Target Canonical Selection */}
        <div className="flex flex-col gap-2">
          <Label
            htmlFor="merge-target-search"
            className="text-xs font-semibold"
          >
            Target (Canonical Hotel to Keep)
          </Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="merge-target-search"
              type="text"
              value={targetSearch}
              onChange={(e) => setTargetSearch(e.target.value)}
              placeholder={`Search ${source.city === "makkah" ? "Makkah" : "Madinah"} target hotels...`}
              className="h-8 bg-background pl-8 text-xs"
            />
          </div>

          {candidates.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No same-city target hotel candidates match your search.
            </div>
          ) : (
            <div
              role="radiogroup"
              aria-label="Target canonical hotel"
              className="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-lg border border-border bg-background p-1.5"
            >
              {candidates.map((candidate) => {
                if (!candidate.id) return null
                const isSelected = selectedTargetId === candidate.id
                const isMatch = duplicatePartnerIds.has(candidate.id)
                const isCandidateVerified = candidate.isVerified !== false

                return (
                  <button
                    key={candidate.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={isBusy}
                    onClick={() => setSelectedTargetId(candidate.id!)}
                    className={`flex w-full cursor-pointer items-start justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-transparent hover:bg-muted/60"
                    }`}
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {candidate.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>
                          {candidate.starRating !== null
                            ? `${candidate.starRating} Stars`
                            : "Unrated"}
                        </span>
                        <span>{candidate.distanceLabel}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isMatch && (
                        <Badge
                          variant="outline"
                          className="border-status-warning-border bg-status-warning-bg text-xs text-status-warning"
                        >
                          Match
                        </Badge>
                      )}
                      <Badge
                        variant="outline"
                        className={
                          isCandidateVerified
                            ? "border-status-success-border bg-status-success-bg text-xs text-status-success"
                            : "border-border bg-muted text-xs text-muted-foreground"
                        }
                      >
                        {isCandidateVerified ? "Verified" : "Unverified"}
                      </Badge>
                      {isSelected && (
                        <Check
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Transaction Summary */}
        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-secondary/45 p-3 text-xs text-muted-foreground">
          <p className="font-semibold text-foreground">
            What this atomic merge does:
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-4">
            <li>
              Migrates all{" "}
              <code className="font-mono text-foreground">hotel_aliases</code>,{" "}
              <code className="font-mono text-foreground">group_packages</code>{" "}
              references,{" "}
              <code className="font-mono text-foreground">
                application_hotel_stays
              </code>
              , and{" "}
              <code className="font-mono text-foreground">
                vendor_catalog_rates
              </code>{" "}
              to{" "}
              <span className="font-medium text-foreground">
                {selectedTarget ? selectedTarget.name : "the Target hotel"}
              </span>
              .
            </li>
            <li>
              Merges unique R2{" "}
              <code className="font-mono text-foreground">galleryUrls</code> and
              fills missing cover photo, Google Maps URL, and coordinates on
              Target.
            </li>
            <li>
              Permanently deletes{" "}
              <span className="font-medium text-foreground">{source.name}</span>{" "}
              after migrating all linked records.
            </li>
          </ul>
        </div>
      </div>

      <DialogFooter>
        <DialogClose
          render={<Button variant="outline" type="button" disabled={isBusy} />}
        >
          Cancel
        </DialogClose>
        <Button
          type="button"
          variant="destructive"
          disabled={!selectedTargetId || isBusy}
          onClick={handleConfirmMerge}
          className="cursor-pointer"
        >
          {isBusy ? (
            <Loader2
              data-icon="inline-start"
              className="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <GitMerge data-icon="inline-start" aria-hidden="true" />
          )}
          <span>{isBusy ? "Merging..." : "Confirm Merge"}</span>
        </Button>
      </DialogFooter>
    </>
  )
}

interface HotelsClientProps {
  initialHotels: CatalogHotelRecord[]
  syncedRatesByHotelId?: Record<string, SyncedHotelNightlyRateSummary>
  canManageCatalog?: boolean
}

export function HotelsClient({
  initialHotels,
  syncedRatesByHotelId,
  canManageCatalog = false,
}: HotelsClientProps) {
  const router = useRouter()
  const [hotels, setHotels] = useState<CatalogHotelRecord[]>(initialHotels)
  const [prevInitialHotels, setPrevInitialHotels] = useState(initialHotels)
  if (prevInitialHotels !== initialHotels) {
    setPrevInitialHotels(initialHotels)
    setHotels(initialHotels)
  }

  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCity, setSelectedCity] = useState<
    "all" | "makkah" | "madinah"
  >("all")
  const [selectedRating, setSelectedRating] = useState<string>("all")
  const [selectedPropertyFilter, setSelectedPropertyFilter] =
    useState<PropertyFilterValue>("all")
  const [currentPage, setCurrentPage] = useState(1)
  const [notice, setNotice] = useState<{
    tone: "error" | "info"
    text: string
  } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string
    name: string
  } | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [mergeSource, setMergeSource] = useState<CatalogHotelRecord | null>(
    null
  )
  const [isMerging, setIsMerging] = useState(false)
  const [, startTransition] = useTransition()

  const duplicateAnalysis = React.useMemo(
    () => computePotentialDuplicateHotels(hotels),
    [hotels]
  )
  const unverifiedCount = hotels.filter((h) => h.isVerified === false).length
  const potentialDuplicateCount = duplicateAnalysis.duplicateHotelIds.size

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const isFiltered =
    normalizedQuery.length > 0 ||
    selectedCity !== "all" ||
    selectedRating !== "all" ||
    selectedPropertyFilter !== "all"

  const filteredHotels = hotels.filter((h) => {
    const matchesCity = selectedCity === "all" || h.city === selectedCity
    const matchesRating =
      selectedRating === "all" ||
      (selectedRating === "unrated"
        ? h.starRating === null
        : h.starRating !== null && h.starRating.toString() === selectedRating)
    const matchesSearch =
      normalizedQuery.length === 0 ||
      h.name.toLowerCase().includes(normalizedQuery) ||
      h.distanceLabel.toLowerCase().includes(normalizedQuery) ||
      (h.locationNotes &&
        h.locationNotes.toLowerCase().includes(normalizedQuery))

    let matchesPropertyFilter = true
    if (selectedPropertyFilter === "walking") {
      matchesPropertyFilter = h.accessType === "walking"
    } else if (selectedPropertyFilter === "shuttle") {
      matchesPropertyFilter = h.accessType === "shuttle"
    } else if (selectedPropertyFilter === "featured") {
      matchesPropertyFilter = h.isFeatured
    } else if (selectedPropertyFilter === "missing_photo") {
      matchesPropertyFilter = !h.imageUrl || h.imageUrl.trim().length === 0
    } else if (selectedPropertyFilter === "unverified") {
      matchesPropertyFilter = h.isVerified === false
    } else if (selectedPropertyFilter === "duplicates") {
      matchesPropertyFilter = Boolean(
        h.id && duplicateAnalysis.duplicateHotelIds.has(h.id)
      )
    }

    return (
      matchesCity && matchesRating && matchesSearch && matchesPropertyFilter
    )
  })

  const totalFiltered = filteredHotels.length
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * PAGE_SIZE
  const paginatedHotels = filteredHotels.slice(startIdx, startIdx + PAGE_SIZE)
  const showingFrom = totalFiltered === 0 ? 0 : startIdx + 1
  const showingTo = Math.min(startIdx + PAGE_SIZE, totalFiltered)

  const makkahCount = hotels.filter((h) => h.city === "makkah").length
  const madinahCount = hotels.filter((h) => h.city === "madinah").length

  function handleToggle(id: string, currentStatus: boolean) {
    const nextStatus = !currentStatus
    setNotice(null)
    startTransition(async () => {
      const res = await toggleHotelActive(id, nextStatus)
      if (res.success) {
        setHotels((prev) =>
          prev.map((h) => (h.id === id ? { ...h, isActive: nextStatus } : h))
        )
        toast.add({
          title: nextStatus ? "Hotel activated" : "Hotel hidden",
          type: "success",
        })
        router.refresh()
      } else {
        const msg = res.error || "Unable to update hotel visibility."
        setNotice({ tone: "error", text: msg })
        toast.add({
          title: "Status update failed",
          description: msg,
          type: "error",
        })
      }
    })
  }

  function handleMove(hotelId: string, direction: -1 | 1) {
    const idx = hotels.findIndex((h) => h.id === hotelId)
    const targetIdx = idx + direction
    if (idx < 0 || targetIdx < 0 || targetIdx >= hotels.length) return

    const currentHotel = hotels[idx]
    const adjacentHotel = hotels[targetIdx]
    if (!currentHotel?.id || !adjacentHotel?.id) return

    const firstId = currentHotel.id
    const secondId = adjacentHotel.id
    const previousHotels = hotels

    const nextList = [...hotels]
    nextList[idx] = adjacentHotel
    nextList[targetIdx] = currentHotel
    setHotels(nextList)
    setNotice(null)

    startTransition(async () => {
      const res = await swapCatalogEntityOrderAction({
        entity: "hotels",
        firstId,
        secondId,
      })
      if (!res.success) {
        setHotels(previousHotels)
        const msg = res.error || "Failed to reorder hotels."
        setNotice({ tone: "error", text: msg })
        toast.add({ title: "Reorder failed", description: msg, type: "error" })
        return
      }
      if (res.data) {
        const updatedPair = res.data
        setHotels((prev) =>
          prev.map((h) => {
            if (h.id === updatedPair.firstId) {
              return { ...h, sortOrder: updatedPair.firstSortOrder }
            }
            if (h.id === updatedPair.secondId) {
              return { ...h, sortOrder: updatedPair.secondSortOrder }
            }
            return h
          })
        )
      }
      router.refresh()
    })
  }

  function requestDelete(id: string, name: string) {
    setDeleteTarget({ id, name })
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    const target = deleteTarget
    setIsDeleting(true)
    setNotice(null)

    try {
      const res = await deleteHotel(target.id)
      if (res.softDeleted) {
        setHotels((prev) =>
          prev.map((h) => (h.id === target.id ? { ...h, isActive: false } : h))
        )
        const msg =
          res.error ||
          "Hotel is referenced by packages or applications, so it was deactivated instead."
        setNotice({ tone: "info", text: msg })
        toast.add({
          title: "Hotel deactivated",
          description: msg,
          type: "info",
        })
      } else if (!res.success) {
        const msg = res.error || "Failed to delete hotel."
        setNotice({ tone: "error", text: msg })
        toast.add({ title: "Delete failed", description: msg, type: "error" })
        return
      } else {
        setHotels((prev) => prev.filter((h) => h.id !== target.id))
        toast.add({
          title: "Hotel deleted",
          description: target.name,
          type: "success",
        })
      }
      setDeleteTarget(null)
      router.refresh()
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Quick Stats */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Hotels Catalog
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage luxury pilgrim accommodations in Makkah Al-Mukarramah and
            Madinah Al-Munawwarah.
          </p>
        </div>
        {canManageCatalog && <HotelDialog />}
      </div>

      {notice && (
        <Alert
          variant={notice.tone === "error" ? "destructive" : "default"}
          className={
            notice.tone === "error"
              ? "border-status-danger-border bg-status-danger-bg text-status-danger"
              : "border-status-warning-border bg-status-warning-bg text-status-warning"
          }
        >
          <AlertDescription className="text-xs font-medium text-current">
            {notice.text}
          </AlertDescription>
        </Alert>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            value={selectedCity}
            onValueChange={(v) => {
              setSelectedCity(v as "all" | "makkah" | "madinah")
              setCurrentPage(1)
            }}
          >
            <TabsList className="h-auto flex-wrap rounded-lg bg-muted p-1 text-xs">
              <TabsTrigger
                value="all"
                className="h-auto flex-none cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium tabular-nums data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground data-active:shadow-xs"
              >
                All Cities ({hotels.length})
              </TabsTrigger>
              <TabsTrigger
                value="makkah"
                className="h-auto flex-none cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium tabular-nums data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground data-active:shadow-xs"
              >
                Makkah ({makkahCount})
              </TabsTrigger>
              <TabsTrigger
                value="madinah"
                className="h-auto flex-none cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium tabular-nums data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground data-active:shadow-xs"
              >
                Madinah ({madinahCount})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="h-9 w-full bg-background sm:w-56">
              <InputGroupAddon align="inline-start">
                <Search
                  className="size-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
              </InputGroupAddon>
              <InputGroupInput
                type="text"
                placeholder="Search hotel or landmark"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
                className="text-xs"
              />
              {searchQuery && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    aria-label="Clear hotel search"
                    onClick={() => {
                      setSearchQuery("")
                      setCurrentPage(1)
                    }}
                  >
                    <X className="size-3" aria-hidden="true" />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>

            <Select
              items={[
                { value: "all", label: "All Stars" },
                { value: "5", label: "5 Stars" },
                { value: "4", label: "4 Stars" },
                { value: "3", label: "3 Stars" },
                { value: "2", label: "2 Stars" },
                { value: "1", label: "Economy" },
                { value: "unrated", label: "Unrated" },
              ]}
              value={selectedRating}
              onValueChange={(v) => {
                if (v !== null) {
                  setSelectedRating(v)
                  setCurrentPage(1)
                }
              }}
            >
              <SelectTrigger
                aria-label="Filter hotels by star rating"
                className="min-w-[110px] bg-background text-xs font-medium data-[size=default]:h-9"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All Stars</SelectItem>
                  <SelectItem value="5">5 Stars</SelectItem>
                  <SelectItem value="4">4 Stars</SelectItem>
                  <SelectItem value="3">3 Stars</SelectItem>
                  <SelectItem value="2">2 Stars</SelectItem>
                  <SelectItem value="1">Economy</SelectItem>
                  <SelectItem value="unrated">Unrated</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>

            <Select
              items={[
                { value: "all", label: "All Properties" },
                { value: "walking", label: "Walking Only" },
                { value: "shuttle", label: "Shuttle Only" },
                { value: "featured", label: "Featured Only" },
                { value: "missing_photo", label: "Missing Cover Photo" },
                {
                  value: "unverified",
                  label: `Unverified (${unverifiedCount})`,
                },
                {
                  value: "duplicates",
                  label: `Potential Duplicates (${potentialDuplicateCount})`,
                },
              ]}
              value={selectedPropertyFilter}
              onValueChange={(v) => {
                if (v !== null) {
                  setSelectedPropertyFilter(v as PropertyFilterValue)
                  setCurrentPage(1)
                }
              }}
            >
              <SelectTrigger
                aria-label="Filter hotels by verification, duplicates, access, or cover photo status"
                className="min-w-[180px] bg-background text-xs font-medium data-[size=default]:h-9"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All Properties</SelectItem>
                  <SelectItem value="walking">Walking Only</SelectItem>
                  <SelectItem value="shuttle">Shuttle Only</SelectItem>
                  <SelectItem value="featured">Featured Only</SelectItem>
                  <SelectItem value="missing_photo">
                    Missing Cover Photo
                  </SelectItem>
                  <SelectItem value="unverified">
                    Unverified ({unverifiedCount})
                  </SelectItem>
                  <SelectItem value="duplicates">
                    Potential Duplicates ({potentialDuplicateCount})
                  </SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Live Verification & Duplicate Triage Badges */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={selectedPropertyFilter === "unverified"}
              onClick={() => {
                setSelectedPropertyFilter((prev) =>
                  prev === "unverified" ? "all" : "unverified"
                )
                setCurrentPage(1)
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${
                selectedPropertyFilter === "unverified"
                  ? "border-primary bg-primary text-primary-foreground"
                  : unverifiedCount > 0
                    ? "border-status-warning-border bg-status-warning-bg text-status-warning hover:opacity-90"
                    : "border-border bg-secondary text-muted-foreground hover:text-foreground"
              }`}
            >
              <ShieldAlert className="size-3.5" aria-hidden="true" />
              <span>Unverified</span>
              <span className="rounded-full bg-background/85 px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {unverifiedCount}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={selectedPropertyFilter === "duplicates"}
              onClick={() => {
                setSelectedPropertyFilter((prev) =>
                  prev === "duplicates" ? "all" : "duplicates"
                )
                setCurrentPage(1)
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${
                selectedPropertyFilter === "duplicates"
                  ? "border-primary bg-primary text-primary-foreground"
                  : potentialDuplicateCount > 0
                    ? "border-status-info-border bg-status-info-bg text-status-info hover:opacity-90"
                    : "border-border bg-secondary text-muted-foreground hover:text-foreground"
              }`}
            >
              <GitMerge className="size-3.5" aria-hidden="true" />
              <span>Potential Duplicates</span>
              <span className="rounded-full bg-background/85 px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {potentialDuplicateCount}
              </span>
            </button>
          </div>

          {isFiltered && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setSearchQuery("")
                setSelectedCity("all")
                setSelectedRating("all")
                setSelectedPropertyFilter("all")
                setCurrentPage(1)
              }}
              className="cursor-pointer text-xs text-muted-foreground hover:text-foreground"
            >
              <X data-icon="inline-start" aria-hidden="true" />
              <span>Clear Filters</span>
            </Button>
          )}
        </div>
      </div>

      {/* Grid of Hotels */}
      {totalFiltered === 0 ? (
        <Empty className="rounded-2xl border border-dashed border-border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Building2
                className="size-6 text-muted-foreground"
                aria-hidden="true"
              />
            </EmptyMedia>
            <EmptyTitle>No hotels found</EmptyTitle>
            <EmptyDescription className="text-xs">
              {canManageCatalog
                ? "Try adjusting your search criteria or add a new property to the inventory."
                : "Try adjusting your search criteria."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {paginatedHotels.map((hotel) => {
              const globalIdx = hotels.findIndex((h) => h.id === hotel.id)
              const trimmedImageUrl = hotel.imageUrl?.trim() ?? ""
              const hasImage =
                trimmedImageUrl.length > 0 &&
                isRenderableHotelImage(trimmedImageUrl)

              return (
                <div
                  key={hotel.id}
                  className={`flex flex-col justify-between overflow-hidden rounded-xl border bg-card shadow-xs transition-shadow hover:shadow-md motion-reduce:transition-none ${
                    hotel.isActive
                      ? "border-border hover:border-gold-border"
                      : "border-border/60 bg-muted/30"
                  }`}
                >
                  <div className="flex flex-col">
                    <div
                      className={`relative h-44 w-full ${
                        hasImage
                          ? "bg-muted"
                          : "flex flex-col items-center justify-center gap-1.5 border-b border-border/60 bg-secondary/80 pb-5 text-muted-foreground"
                      }`}
                    >
                      {hasImage ? (
                        <>
                          <Image
                            src={trimmedImageUrl}
                            alt={hotel.name}
                            fill
                            unoptimized={shouldBypassNextImageOptimization(
                              trimmedImageUrl
                            )}
                            className="object-cover"
                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-primary/85 via-transparent to-primary/25" />
                        </>
                      ) : (
                        <>
                          <Building2
                            className="size-7 text-primary/40"
                            aria-hidden="true"
                          />
                          <span className="text-xs font-medium text-muted-foreground">
                            No Cover Photo
                          </span>
                        </>
                      )}

                      <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                        <Badge
                          className={`text-xs font-semibold capitalize ${
                            hotel.city === "makkah"
                              ? "border border-gold-border bg-primary text-primary-foreground"
                              : "border border-status-warning-border bg-status-warning-bg text-status-warning"
                          }`}
                        >
                          <MapPin className="mr-1 size-3" aria-hidden="true" />
                          {hotel.city}
                        </Badge>
                        {hotel.isFeatured && (
                          <Badge className="border border-gold-border bg-gold text-xs font-semibold text-foreground">
                            Featured
                          </Badge>
                        )}
                        {hotel.galleryUrls && hotel.galleryUrls.length > 0 && (
                          <Badge className="bg-primary text-xs text-primary-foreground tabular-nums">
                            <Images
                              className="mr-1 size-3"
                              aria-hidden="true"
                            />
                            <span className="font-mono tabular-nums">
                              {hotel.galleryUrls.length}
                            </span>
                          </Badge>
                        )}
                        {hotel.isVerified === false && (
                          <Badge
                            variant="outline"
                            className="border-status-warning-border bg-status-warning-bg text-xs font-semibold text-status-warning"
                          >
                            Unverified
                          </Badge>
                        )}
                        {hotel.id &&
                          duplicateAnalysis.duplicateHotelIds.has(hotel.id) && (
                            <Badge
                              variant="outline"
                              className="border-status-info-border bg-status-info-bg text-xs font-semibold text-status-info"
                            >
                              Potential Duplicate
                            </Badge>
                          )}
                      </div>

                      <div className="absolute top-2.5 right-2.5 flex items-center gap-0.5 rounded-full bg-primary/95 px-2 py-0.5 text-[11px] font-medium text-primary-foreground">
                        {hotel.starRating !== null && hotel.starRating > 0 ? (
                          Array.from({ length: hotel.starRating }).map(
                            (_, i) => (
                              <Star
                                key={i}
                                className="size-3 fill-gold text-gold"
                                aria-hidden="true"
                              />
                            )
                          )
                        ) : (
                          <span>Unrated</span>
                        )}
                      </div>

                      <div
                        className={`absolute right-2.5 bottom-2 left-2.5 flex items-center justify-between gap-2 text-xs font-medium ${
                          hasImage
                            ? "text-primary-foreground"
                            : "text-foreground"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1">
                          {hotel.accessType === "walking" ? (
                            <Footprints
                              className={`size-3.5 shrink-0 ${
                                hasImage ? "text-gold" : "text-gold-text"
                              }`}
                              aria-hidden="true"
                            />
                          ) : (
                            <Bus
                              className={`size-3.5 shrink-0 ${
                                hasImage ? "text-gold" : "text-gold-text"
                              }`}
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">
                            {hotel.distanceLabel}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 text-xs tabular-nums ${
                            hasImage
                              ? "text-primary-foreground/90"
                              : "text-muted-foreground"
                          }`}
                        >
                          {hotel.distanceMeters !== null ? (
                            <>
                              <span className="font-mono tabular-nums">
                                {hotel.distanceMeters}
                              </span>
                              {" m"}
                            </>
                          ) : (
                            <span>Distance TBD</span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base leading-snug font-semibold text-foreground">
                          {hotel.name}
                        </h3>
                      </div>

                      {hotel.locationNotes && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin
                            className="size-3 shrink-0 text-gold-text"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {hotel.locationNotes}
                          </span>
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        {hotel.googleMapsUrl &&
                          isAllowedGoogleMapsUrl(hotel.googleMapsUrl) && (
                            <a
                              href={hotel.googleMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                              <ExternalLink
                                className="size-3"
                                aria-hidden="true"
                              />
                              <span>Google Maps</span>
                            </a>
                          )}
                        {hotel.isVerified !== false && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-status-success">
                            <ShieldCheck
                              className="size-3"
                              aria-hidden="true"
                            />
                            <span>Verified</span>
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {hotel.allowsPrivateRooms && (
                          <span className="rounded bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                            Private
                          </span>
                        )}
                        {hotel.allowsSharedRooms && (
                          <span className="rounded bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                            Shared
                          </span>
                        )}
                        {hotel.availableRoomTypes.map((rt) => (
                          <span
                            key={rt}
                            className="rounded bg-secondary px-2 py-0.5 text-xs text-foreground/80 capitalize"
                          >
                            {rt}
                          </span>
                        ))}
                      </div>

                      {canManageCatalog &&
                        (() => {
                          const syncedRate = hotel.id
                            ? syncedRatesByHotelId?.[hotel.id]
                            : undefined
                          const hasManualRates = Boolean(
                            hotel.roomPriceSar ||
                              hotel.sharingPriceSar ||
                              hotel.quadPriceSar ||
                              hotel.triplePriceSar ||
                              hotel.doublePriceSar
                          )
                          const useSyncedPrimary =
                            !hasManualRates && Boolean(syncedRate)
                          const displayCurrency = useSyncedPrimary
                            ? syncedRate!.currency
                            : "SAR"
                          const syncedSameCurrency =
                            syncedRate && syncedRate.currency === "SAR"
                              ? syncedRate
                              : undefined

                          const hasSyncedTierBreakdown = Boolean(
                            syncedRate &&
                              (syncedRate.sharing ||
                                syncedRate.quad ||
                                syncedRate.triple ||
                                syncedRate.double)
                          )

                          const roomVal = hotel.roomPriceSar
                            ? hotel.roomPriceSar
                            : useSyncedPrimary
                              ? (syncedRate?.room ??
                                (!hasSyncedTierBreakdown
                                  ? syncedRate?.secondaryNet
                                  : null) ??
                                null)
                              : (syncedSameCurrency?.room ?? null)
                          const shareVal = hotel.sharingPriceSar
                            ? hotel.sharingPriceSar
                            : useSyncedPrimary
                              ? (syncedRate?.sharing ??
                                (!hasSyncedTierBreakdown
                                  ? syncedRate?.primaryNet
                                  : null) ??
                                null)
                              : (syncedSameCurrency?.sharing ?? null)
                          const quadVal = hotel.quadPriceSar
                            ? hotel.quadPriceSar
                            : useSyncedPrimary
                              ? (syncedRate?.quad ?? null)
                              : (syncedSameCurrency?.quad ?? null)
                          const tripleVal = hotel.triplePriceSar
                            ? hotel.triplePriceSar
                            : useSyncedPrimary
                              ? (syncedRate?.triple ?? null)
                              : (syncedSameCurrency?.triple ?? null)
                          const doubleVal = hotel.doublePriceSar
                            ? hotel.doublePriceSar
                            : useSyncedPrimary
                              ? (syncedRate?.double ?? null)
                              : (syncedSameCurrency?.double ?? null)

                          const anySyncedValueShown =
                            useSyncedPrimary ||
                            Boolean(
                              syncedSameCurrency &&
                                ((!hotel.roomPriceSar &&
                                  syncedSameCurrency.room) ||
                                  (!hotel.sharingPriceSar &&
                                    syncedSameCurrency.sharing) ||
                                  (!hotel.quadPriceSar &&
                                    syncedSameCurrency.quad) ||
                                  (!hotel.triplePriceSar &&
                                    syncedSameCurrency.triple) ||
                                  (!hotel.doublePriceSar &&
                                    syncedSameCurrency.double))
                            )

                          return (
                            <div className="flex flex-col gap-2 rounded-lg bg-secondary/45 p-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border/50 pb-1 font-semibold text-foreground">
                                <span className="flex flex-wrap items-center gap-1.5 text-gold-text">
                                  <Coins
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>{`Rates (${displayCurrency} / Night)`}</span>
                                  {anySyncedValueShown && syncedRate && (
                                    <Badge
                                      variant="outline"
                                      title={`Synced from ${syncedRate.supplierName} (${syncedRate.supplierCodePrefix})`}
                                      className="h-4 border-gold-border/70 bg-accent/40 px-1.5 text-[10px] font-semibold text-gold-text"
                                    >
                                      {`Synced · ${syncedRate.supplierCodePrefix}`}
                                    </Badge>
                                  )}
                                </span>
                                {roomVal ? (
                                  <span className="font-normal text-muted-foreground tabular-nums">
                                    {`Room: ${displayCurrency} `}
                                    <span className="font-mono font-semibold text-foreground tabular-nums">
                                      {roomVal.toLocaleString("en-PK")}
                                    </span>
                                  </span>
                                ) : null}
                              </div>
                              <div className="grid grid-cols-4 gap-1.5 text-center text-xs">
                                <div className="flex flex-col gap-0.5 rounded bg-background p-1.5">
                                  <span className="font-sans text-xs text-muted-foreground">
                                    Share
                                  </span>
                                  <span className="font-mono font-bold text-foreground tabular-nums">
                                    {shareVal
                                      ? shareVal.toLocaleString("en-PK")
                                      : "-"}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 rounded bg-background p-1.5">
                                  <span className="font-sans text-xs text-muted-foreground">
                                    Quad
                                  </span>
                                  <span className="font-mono font-bold text-foreground tabular-nums">
                                    {quadVal
                                      ? quadVal.toLocaleString("en-PK")
                                      : "-"}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 rounded bg-background p-1.5">
                                  <span className="font-sans text-xs text-muted-foreground">
                                    Triple
                                  </span>
                                  <span className="font-mono font-bold text-foreground tabular-nums">
                                    {tripleVal
                                      ? tripleVal.toLocaleString("en-PK")
                                      : "-"}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 rounded bg-background p-1.5">
                                  <span className="font-sans text-xs text-muted-foreground">
                                    Double
                                  </span>
                                  <span className="font-mono font-bold text-foreground tabular-nums">
                                    {doubleVal
                                      ? doubleVal.toLocaleString("en-PK")
                                      : "-"}
                                  </span>
                                </div>
                              </div>
                              {hasManualRates &&
                                syncedRate &&
                                syncedRate.currency === "PKR" &&
                                syncedRate.primaryNet && (
                                  <p className="text-[10px] text-muted-foreground">
                                    Synced ({syncedRate.supplierCodePrefix}): PKR{" "}
                                    <span className="font-mono font-semibold text-foreground tabular-nums">
                                      {syncedRate.primaryNet.toLocaleString(
                                        "en-PK"
                                      )}
                                    </span>{" "}
                                    / night
                                  </p>
                                )}
                            </div>
                          )
                        })()}
                    </div>
                  </div>

                  {/* Bottom Actions Bar */}
                  <div className="flex flex-col gap-2 border-t border-border/80 bg-muted/10 px-4 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      {canManageCatalog ? (
                        <button
                          type="button"
                          onClick={() =>
                            hotel.id && handleToggle(hotel.id, hotel.isActive)
                          }
                          className="flex cursor-pointer items-center gap-1.5 rounded font-medium transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:opacity-75 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none"
                        >
                          {hotel.isActive ? (
                            <>
                              <CheckCircle2
                                className="size-4 text-status-success"
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-status-success">
                                Active
                              </span>
                            </>
                          ) : (
                            <>
                              <XCircle
                                className="size-4 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="text-muted-foreground">
                                Hidden
                              </span>
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 font-medium">
                          {hotel.isActive ? (
                            <>
                              <CheckCircle2
                                className="size-4 text-status-success"
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-status-success">
                                Active
                              </span>
                            </>
                          ) : (
                            <>
                              <XCircle
                                className="size-4 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="text-muted-foreground">
                                Hidden
                              </span>
                            </>
                          )}
                        </div>
                      )}

                      {canManageCatalog && (
                        <div className="flex items-center gap-1">
                          {hotel.id && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                disabled={isFiltered || globalIdx <= 0}
                                onClick={() =>
                                  hotel.id && handleMove(hotel.id, -1)
                                }
                                aria-label={`Move ${hotel.name} earlier`}
                                className="size-7 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                title={
                                  isFiltered
                                    ? "Clear filters to reorder"
                                    : "Move Earlier"
                                }
                              >
                                <ArrowUp
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                disabled={
                                  isFiltered || globalIdx >= hotels.length - 1
                                }
                                onClick={() =>
                                  hotel.id && handleMove(hotel.id, 1)
                                }
                                aria-label={`Move ${hotel.name} later`}
                                className="size-7 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                title={
                                  isFiltered
                                    ? "Clear filters to reorder"
                                    : "Move Later"
                                }
                              >
                                <ArrowDown
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                            </>
                          )}
                          <HotelDialog
                            hotel={hotel}
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                aria-label={`Edit ${hotel.name}`}
                                className="size-7 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                title="Edit Hotel"
                              >
                                <Edit2
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                              </Button>
                            }
                          />
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Delete ${hotel.name}`}
                            onClick={() =>
                              hotel.id && requestDelete(hotel.id, hotel.name)
                            }
                            className="size-7 cursor-pointer text-status-danger hover:bg-status-danger-bg hover:text-status-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            title="Delete Hotel"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </div>

                    {canManageCatalog && hotel.id && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setMergeSource(hotel)}
                        className="w-full cursor-pointer justify-center bg-background text-xs"
                      >
                        <GitMerge data-icon="inline-start" aria-hidden="true" />
                        <span>Merge Duplicate</span>
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Pagination Bar */}
          <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground shadow-2xs sm:flex-row">
            <span className="tabular-nums">
              Showing{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {showingFrom}-{showingTo}
              </span>{" "}
              of{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {totalFiltered}
              </span>{" "}
              {totalFiltered === 1 ? "property" : "properties"}
            </span>

            <div className="flex items-center gap-2">
              <span className="tabular-nums">
                Page{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {safePage}
                </span>{" "}
                of{" "}
                <span className="font-mono font-semibold text-foreground tabular-nums">
                  {totalPages}
                </span>
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer bg-background"
                >
                  <ChevronLeft data-icon="inline-start" aria-hidden="true" />
                  <span>Previous</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="cursor-pointer bg-background"
                >
                  <span>Next</span>
                  <ChevronRight data-icon="inline-end" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {canManageCatalog && (
        <>
          <Dialog
            open={Boolean(mergeSource)}
            onOpenChange={(open) => {
              if (!open && !isMerging) setMergeSource(null)
            }}
          >
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
              {mergeSource && (
                <MergeHotelDialogBody
                  key={mergeSource.id ?? mergeSource.name}
                  source={mergeSource}
                  allHotels={hotels}
                  duplicatePartnerIds={
                    (mergeSource.id &&
                      duplicateAnalysis.matchPartnersById.get(
                        mergeSource.id
                      )) ||
                    new Set<string>()
                  }
                  isBusy={isMerging}
                  onBusyChange={setIsMerging}
                  onMerged={(mergedTarget, removedSourceId) => {
                    setHotels((prev) =>
                      prev
                        .filter((h) => h.id !== removedSourceId)
                        .map((h) =>
                          h.id === mergedTarget.id ? mergedTarget : h
                        )
                    )
                    setMergeSource(null)
                    router.refresh()
                  }}
                />
              )}
            </DialogContent>
          </Dialog>

          <AlertDialog
            open={Boolean(deleteTarget)}
            onOpenChange={(open) => {
              if (!open && !isDeleting) setDeleteTarget(null)
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-status-danger-bg text-status-danger">
                  <Trash2 className="size-5" aria-hidden="true" />
                </AlertDialogMedia>
                <AlertDialogTitle>Remove hotel from catalog?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes{" "}
                  <span className="font-semibold text-foreground">
                    &ldquo;{deleteTarget?.name}&rdquo;
                  </span>{" "}
                  from your hotel inventory. Referenced properties are safely
                  deactivated.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeleting}>
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={isDeleting}
                  onClick={confirmDelete}
                >
                  {isDeleting ? "Removing..." : "Remove Hotel"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  )
}
