"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
  Activity,
  ArrowRight,
  Boxes,
  Building2,
  Check,
  Copy,
  Image as ImageIcon,
  Inbox,
  Layers,
  LayoutDashboard,
  Plane,
  Settings,
  Sparkles,
  UserPlus,
  X,
} from "lucide-react"

import {
  convertCommandLookupToApplicationAction,
  searchPostPackagesCommandAction,
  type CommandLookupItem,
} from "@/app/actions/command-lookup"
import { useSafeQueryClient } from "@/components/providers/query-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { formatCmdkPassengerSummary } from "@/lib/constants/admin-labels"
import { cn } from "@/lib/utils"

export const COMMAND_PALETTE_OPEN_EVENTS = [
  "open-command-palette",
  "open-post-lookup",
] as const

export function isCommandPaletteShortcut(
  e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey">
): boolean {
  return (e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)
}

export interface CommandPaletteProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  userRole?: string | null
}

function LookupSearchParamBridge({
  onTriggerLookup,
}: {
  onTriggerLookup: (lookupQuery: string) => void
}) {
  const searchParams = useSearchParams()
  const lastHandledRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    const lookupVal =
      searchParams.get("lookup")?.trim() ||
      searchParams.get("openLookup")?.trim() ||
      ""
    if (lookupVal && lastHandledRef.current !== lookupVal) {
      lastHandledRef.current = lookupVal
      onTriggerLookup(lookupVal)
    }
  }, [searchParams, onTriggerLookup])

  return null
}

type PaletteRoomTier = "sharing" | "quint" | "quad" | "triple" | "double"

function firstAvailableTier(item: CommandLookupItem): PaletteRoomTier {
  if (item.retailSharingPkr > 0) return "sharing"
  if ((item.quintPricePkr ?? 0) > 0) return "quint"
  if (item.retailQuadPkr > 0) return "quad"
  if (item.retailTriplePkr > 0) return "triple"
  return "double"
}

function tierPriceForItem(
  item: CommandLookupItem,
  tier: PaletteRoomTier
): number {
  switch (tier) {
    case "sharing":
      return item.retailSharingPkr
    case "quint":
      return item.quintPricePkr ?? 0
    case "quad":
      return item.retailQuadPkr
    case "triple":
      return item.retailTriplePkr
    case "double":
      return item.retailDoublePkr
  }
}

const QUICK_HUB_ROUTES: ReadonlyArray<{
  label: string
  href: string
  shortcut: string
  icon: React.ComponentType<{ className?: string }>
  superAdminOnly?: boolean
}> = [
  {
    label: "Executive Dashboard",
    href: "/admin",
    shortcut: "G D",
    icon: LayoutDashboard,
  },
  {
    label: "Inventory & D-10 Rates",
    href: "/admin/inventory",
    shortcut: "G S",
    icon: Layers,
  },
  {
    label: "Poster & PDF Studio",
    href: "/admin/inventory/studio",
    shortcut: "G P",
    icon: ImageIcon,
  },
  {
    label: "Sync Control Plane",
    href: "/admin/sync",
    shortcut: "G Y",
    icon: Activity,
    superAdminOnly: true,
  },
  {
    label: "Bookings & Quote Desk",
    href: "/admin/desk",
    shortcut: "G B",
    icon: Inbox,
  },
  {
    label: "Catalog & Suppliers",
    href: "/admin/catalog",
    shortcut: "G I",
    icon: Boxes,
  },
  {
    label: "Settings & Access",
    href: "/admin/settings",
    shortcut: "G ,",
    icon: Settings,
    superAdminOnly: true,
  },
]

export function CommandPalette({
  open: controlledOpen,
  onOpenChange,
  userRole,
}: CommandPaletteProps) {
  const isSuperAdmin = userRole === "super_admin"
  const visibleHubRoutes = React.useMemo(
    () =>
      QUICK_HUB_ROUTES.filter(
        (route) => !route.superAdminOnly || isSuperAdmin
      ),
    [isSuperAdmin]
  )
  const router = useRouter()
  const queryClient = useSafeQueryClient()
  const [internalOpen, setInternalOpen] = React.useState(false)
  const isOpen = controlledOpen !== undefined ? controlledOpen : internalOpen

  const [query, setQuery] = React.useState("")
  const [debouncedQuery, setDebouncedQuery] = React.useState("")
  const [selectedItem, setSelectedItem] =
    React.useState<CommandLookupItem | null>(null)
  const selectedItemIdRef = React.useRef<string | null>(null)
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null)

  // Quick 1-Click Conversion Form State
  const [showConvertForm, setShowConvertForm] = React.useState(false)
  const [customerName, setCustomerName] = React.useState("")
  const [customerPhone, setCustomerPhone] = React.useState("")
  const [customerCity, setCustomerCity] = React.useState("Lahore")
  const [roomType, setRoomType] = React.useState<PaletteRoomTier>("sharing")
  const [adults, setAdults] = React.useState(2)
  const [childrenCount, setChildrenCount] = React.useState(0)
  const [infantsCount, setInfantsCount] = React.useState(0)
  const [isConverting, setIsConverting] = React.useState(false)
  const [convertError, setConvertError] = React.useState<string | null>(null)

  const resetFormState = React.useCallback(() => {
    setShowConvertForm(false)
    setCustomerName("")
    setCustomerPhone("")
    setCustomerCity("Lahore")
    setAdults(2)
    setChildrenCount(0)
    setInfantsCount(0)
    setConvertError(null)
  }, [])

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (onOpenChange) onOpenChange(next)
      else setInternalOpen(next)
      if (!next) {
        resetFormState()
      }
    },
    [onOpenChange, resetFormState]
  )

  const handleUrlLookup = React.useCallback(
    (lookupVal: string) => {
      if (lookupVal !== "1" && lookupVal !== "true") {
        setQuery(lookupVal)
      }
      setOpen(true)
    },
    [setOpen]
  )

  // Global Cmd+K / Ctrl+K listener + custom open events (`open-command-palette`, `open-post-lookup`)
  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isCommandPaletteShortcut(e)) {
        e.preventDefault()
        setOpen(!isOpen)
      }
    }

    const handleOpen = (e: Event) => {
      const customEvent = e as CustomEvent<{ query?: string } | undefined>
      if (customEvent.detail?.query) {
        setQuery(customEvent.detail.query)
      }
      setOpen(true)
    }

    document.addEventListener("keydown", down)
    for (const evt of COMMAND_PALETTE_OPEN_EVENTS) {
      window.addEventListener(evt, handleOpen)
    }
    return () => {
      document.removeEventListener("keydown", down)
      for (const evt of COMMAND_PALETTE_OPEN_EVENTS) {
        window.removeEventListener(evt, handleOpen)
      }
    }
  }, [isOpen, setOpen])

  // Debounce search query (180ms) before triggering React Query server action
  React.useEffect(() => {
    if (!isOpen) return
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim())
    }, 180)
    return () => clearTimeout(timer)
  }, [query, isOpen])

  const searchQuery = useQuery(
    {
      queryKey: ["admin", "command-lookup", debouncedQuery],
      queryFn: () => searchPostPackagesCommandAction(debouncedQuery),
      enabled: isOpen,
      staleTime: 30_000,
    },
    queryClient
  )

  const results = React.useMemo(
    () => searchQuery.data ?? [],
    [searchQuery.data]
  )
  const isLoading =
    isOpen && (searchQuery.isFetching || query.trim() !== debouncedQuery)

  React.useEffect(() => {
    if (!isOpen) return
    const prevSelectedId = selectedItemIdRef.current
    const nextSel =
      results.find((it) => it.id === prevSelectedId) ?? results[0] ?? null
    selectedItemIdRef.current = nextSel?.id ?? null
    setSelectedItem(nextSel)
    if (nextSel && nextSel.id !== prevSelectedId) {
      setRoomType(firstAvailableTier(nextSel))
    }
  }, [results, isOpen])

  const handleCopyDetails = (item: CommandLookupItem) => {
    const isTicket = item.sourceKind === "group_ticket"
    const ticketAdultRate =
      (item.adultPricePkr ?? 0) > 0
        ? (item.adultPricePkr ?? 0)
        : item.retailSharingPkr
    const rawTicketChildRate =
      (item.childPricePkr ?? 0) > 0
        ? (item.childPricePkr ?? 0)
        : item.retailTriplePkr
    const ticketChildRate =
      rawTicketChildRate > 0 ? rawTicketChildRate : ticketAdultRate
    const msg = isTicket
      ? `*AL RAMLAH TRAVELS — CONFIRMED GROUP TICKET*\n📌 *Code:* ${item.postCode}\n✈️ *Carrier:* ${item.airlineName} (${item.outboundRoute})\n🗓 *Outbound:* ${item.outboundFlightNo} · ${item.outboundDateLabel}\n🔄 *Return:* ${item.returnFlightNo} · ${item.returnDateLabel}\n🧳 *Baggage:* ${item.makkahDistanceLabel} (${item.madinahHotelName})\n\n💰 *Adult:* PKR ${ticketAdultRate.toLocaleString()}\n💰 *Child:* PKR ${ticketChildRate.toLocaleString()}\n💰 *Infant:* PKR ${(item.infantPricePkr ?? 0).toLocaleString()}\n\n📞 Call / WhatsApp: 03274029701`
      : `*AL RAMLAH TRAVELS — ${item.durationDays} DAYS UMRAH*\n📌 *Ref:* ${item.postCode}\n✈️ *Airline:* ${item.airlineName} (${item.outboundRoute})\n🗓 *Dates:* ${item.outboundDateLabel} — ${item.returnDateLabel}\n🕋 *Makkah (${item.makkahNights}):* ${item.makkahHotelName} (${item.makkahDistanceLabel})\n🕌 *Madinah (${item.madinahNights}):* ${item.madinahHotelName} (${item.madinahDistanceLabel})\n\n💰 *Sharing:* ${item.retailSharingPkr > 0 ? `PKR ${item.retailSharingPkr.toLocaleString()}` : "On Request"}\n💰 *Quint:* ${(item.quintPricePkr ?? 0) > 0 ? `PKR ${(item.quintPricePkr ?? 0).toLocaleString()}` : "On Request"}\n💰 *Quad:* ${item.retailQuadPkr > 0 ? `PKR ${item.retailQuadPkr.toLocaleString()}` : "On Request"}\n💰 *Triple:* ${item.retailTriplePkr > 0 ? `PKR ${item.retailTriplePkr.toLocaleString()}` : "On Request"}\n💰 *Double:* ${item.retailDoublePkr > 0 ? `PKR ${item.retailDoublePkr.toLocaleString()}` : "On Request"}\n\n📞 Call / WhatsApp: 03274029701`
    navigator.clipboard.writeText(msg)
    setCopiedCode(item.postCode)
    toast.add({
      title: "Copied WhatsApp Reply",
      description: `${item.postCode} retail summary copied to clipboard.`,
      type: "success",
    })
    setTimeout(() => setCopiedCode(null), 2000)
  }

  const handleOneClickConvert = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedItem || !customerName.trim() || !customerPhone.trim()) return

    setIsConverting(true)
    setConvertError(null)

    try {
      const res = await convertCommandLookupToApplicationAction({
        packageItemId: selectedItem.id,
        sourceKind:
          selectedItem.sourceKind === "group_ticket"
            ? "group_ticket"
            : "group_departure",
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerCity: customerCity.trim() || "Lahore",
        selectedRoomType: roomType,
        adults: Math.max(1, Math.floor(adults)),
        children: Math.max(0, Math.floor(childrenCount)),
        infants: Math.max(0, Math.floor(infantsCount)),
      })

      if (res.success && res.applicationId) {
        toast.add({
          title: "Quotation dossier created",
          description: `Opening worksheet for ${customerName.trim()}.`,
          type: "success",
        })
        resetFormState()
        setOpen(false)
        router.push(`/admin/applications/${res.applicationId}`)
      } else {
        setConvertError(res.error || "Failed to convert package to quotation")
      }
    } catch (err) {
      setConvertError(err instanceof Error ? err.message : "Conversion failed")
    } finally {
      setIsConverting(false)
    }
  }

  const safeAdults = Math.max(1, adults)
  const safeChildren = Math.max(0, childrenCount)
  const safeInfants = Math.max(0, infantsCount)
  const bedAndSeatCount = safeAdults + safeChildren
  const totalPassportCount = bedAndSeatCount + safeInfants
  const selectedTierRate = selectedItem
    ? tierPriceForItem(selectedItem, roomType)
    : 0
  const isSelectedGroupTicket = selectedItem?.sourceKind === "group_ticket"
  const ticketAdultPrice =
    (selectedItem?.adultPricePkr ?? 0) > 0
      ? (selectedItem?.adultPricePkr ?? 0)
      : (selectedItem?.retailSharingPkr ?? 0)
  const rawTicketChildPrice =
    (selectedItem?.childPricePkr ?? 0) > 0
      ? (selectedItem?.childPricePkr ?? 0)
      : (selectedItem?.retailTriplePkr ?? 0)
  const ticketChildPrice =
    rawTicketChildPrice > 0 ? rawTicketChildPrice : ticketAdultPrice
  const estimatedInfantRate = isSelectedGroupTicket
    ? Math.max(0, selectedItem?.infantPricePkr ?? 0)
    : Math.max(0, selectedItem?.infantPricePkr ?? 65000)
  const estimatedGrandTotalPkr = isSelectedGroupTicket
    ? safeAdults * ticketAdultPrice +
      safeChildren * ticketChildPrice +
      safeInfants * estimatedInfantRate
    : bedAndSeatCount * Math.max(0, selectedTierRate) +
      safeInfants * estimatedInfantRate

  return (
    <>
      <React.Suspense fallback={null}>
        <LookupSearchParamBridge onTriggerLookup={handleUrlLookup} />
      </React.Suspense>

      <CommandDialog
        open={isOpen}
        onOpenChange={setOpen}
        title="Inventory & Rate Lookup"
        description="Search batch codes, group tickets, hotels, airlines, PKR prices, or jump to operational hubs."
        showCloseButton={false}
        className="top-[8vh] max-h-[82vh] ring-gold-border/60 sm:top-[10vh] sm:max-w-4xl"
      >
        <Command
          shouldFilter={false}
          className="flex h-full max-h-[80vh] flex-col rounded-none! bg-card p-0 text-foreground"
        >
          {/* Command Search Input Header */}
          <div className="flex items-center gap-2 border-b border-border bg-secondary/45 px-3 py-2">
            <div className="min-w-0 flex-1">
              <CommandInput
                autoFocus
                value={query}
                onValueChange={(val) => {
                  setQuery(val)
                  setShowConvertForm(false)
                  setConvertError(null)
                }}
                placeholder="Lookup Batch/Ticket Code (LHE-1226-01, TKT-...), hotel, sector, airline, or PKR price…"
              />
            </div>
            {isLoading && <Spinner className="text-gold-text" />}
            <Kbd className="hidden border border-border bg-card text-[10px] font-semibold text-muted-foreground sm:inline-flex">
              ESC
            </Kbd>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => setOpen(false)}
              aria-label="Close Reverse-Lookup Modal"
              className="text-muted-foreground hover:text-foreground"
            >
              <X aria-hidden="true" />
            </Button>
          </div>

          {/* Split Master-Detail Results */}
          <div className="grid min-h-[380px] flex-1 grid-cols-1 divide-y divide-border overflow-hidden md:grid-cols-12 md:divide-x md:divide-y-0">
            {/* Left List (5 cols) */}
            <CommandList className="max-h-[340px] p-1 md:col-span-5 md:max-h-[64vh]">
              <CommandEmpty className="py-12 text-center text-xs text-muted-foreground">
                {isLoading
                  ? "Searching active group packages & group tickets…"
                  : "No matching batch codes, tickets, or packages found."}
              </CommandEmpty>

              {results.length > 0 && (
                <CommandGroup heading="Matching Packages & Tickets">
                  {results.map((item) => {
                    const isSelected = selectedItem?.id === item.id
                    const isTicket = item.sourceKind === "group_ticket"
                    const leadPrice =
                      item.retailSharingPkr ||
                      item.quintPricePkr ||
                      item.retailQuadPkr ||
                      item.retailTriplePkr ||
                      item.retailDoublePkr ||
                      0
                    return (
                      <CommandItem
                        key={item.id}
                        value={`${item.postCode}-${item.id}`}
                        onSelect={() => {
                          selectedItemIdRef.current = item.id
                          setSelectedItem(item)
                          setRoomType(firstAvailableTier(item))
                          setShowConvertForm(false)
                          setConvertError(null)
                        }}
                        className={cn(
                          "mb-1 flex cursor-pointer flex-col items-stretch gap-1 rounded-xl border p-2.5 text-left transition-colors motion-reduce:transition-none",
                          isSelected
                            ? "border-gold-border bg-primary/8 shadow-2xs"
                            : "border-transparent"
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-primary tabular-nums">
                            {item.postCode}
                          </span>
                          <span className="text-xs font-bold text-foreground tabular-nums">
                            PKR{" "}
                            <span className="font-mono">
                              {leadPrice.toLocaleString()}
                            </span>
                          </span>
                        </div>
                        <div className="w-full truncate text-xs font-medium text-foreground">
                          {isTicket
                            ? `${item.outboundRoute} (${item.returnDateLabel})`
                            : `${item.makkahHotelName} • ${item.madinahHotelName}`}
                        </div>
                        <div className="flex w-full items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            {isTicket
                              ? `${item.airlineName} • ${item.availableSeats ?? 0} seats`
                              : `${item.airlineName} (${item.durationDays}D)`}
                          </span>
                          <span>{item.outboundDateLabel}</span>
                        </div>
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              )}

              <CommandSeparator />

              <CommandGroup heading="Quick Hub Navigation">
                {visibleHubRoutes.map((route) => (
                  <CommandItem
                    key={route.href}
                    value={`nav-${route.label}`}
                    onSelect={() => {
                      setOpen(false)
                      router.push(route.href)
                    }}
                    className="cursor-pointer"
                  >
                    <route.icon aria-hidden="true" />
                    <span>{route.label}</span>
                    <CommandShortcut>{route.shortcut}</CommandShortcut>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>

            {/* Right Detail & 1-Click Quote Conversion (7 cols) */}
            <div className="flex flex-col justify-between overflow-y-auto bg-background/60 p-4 md:col-span-7 md:max-h-[64vh]">
              {selectedItem ? (
                <>
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="bg-primary font-mono text-xs text-primary-foreground tabular-nums">
                            {selectedItem.postCode}
                          </Badge>
                          {isSuperAdmin && (
                            <Badge
                              variant="outline"
                              className="border-gold-border/60 bg-accent/60 text-[11px] font-semibold text-foreground"
                            >
                              {selectedItem.supplierName}
                            </Badge>
                          )}
                          {selectedItem.availableSeats !== undefined &&
                            selectedItem.availableSeats !== null && (
                              <Badge
                                variant="outline"
                                className="border-primary/25 bg-primary/5 text-[11px] font-semibold text-primary tabular-nums"
                              >
                                <span className="font-mono">
                                  {selectedItem.availableSeats}
                                </span>{" "}
                                Seats Open
                              </Badge>
                            )}
                        </div>
                        <h4 className="mt-1.5 font-display text-base font-bold text-foreground">
                          {selectedItem.flyerTitle}
                        </h4>
                      </div>
                    </div>

                    {/* Flights & Hotels / Baggage Grid */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="rounded-xl border border-border bg-card p-3">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                          <Plane
                            className="size-3.5 text-primary"
                            aria-hidden="true"
                          />
                          <span>Flight Schedule</span>
                        </div>
                        <p className="mt-1 text-xs font-bold text-foreground">
                          {selectedItem.airlineName} (
                          {selectedItem.outboundRoute})
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Out: {selectedItem.outboundFlightNo} •{" "}
                          {selectedItem.outboundDateLabel}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Ret: {selectedItem.returnFlightNo} •{" "}
                          {selectedItem.returnDateLabel}
                        </p>
                      </div>

                      <div className="rounded-xl border border-border bg-card p-3">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                          <Building2
                            className="size-3.5 text-gold-text"
                            aria-hidden="true"
                          />
                          <span>
                            {selectedItem.sourceKind === "group_ticket"
                              ? "Baggage & Service"
                              : "Haramain Hotels"}
                          </span>
                        </div>
                        {selectedItem.sourceKind === "group_ticket" ? (
                          <>
                            <p className="mt-1 truncate text-xs font-bold text-foreground">
                              {selectedItem.makkahDistanceLabel}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {selectedItem.madinahHotelName}
                            </p>
                            <p className="mt-1 text-[11px] font-medium text-primary">
                              {selectedItem.madinahDistanceLabel}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="mt-1 truncate text-xs font-bold text-foreground">
                              Makkah ({selectedItem.makkahNights}):{" "}
                              {selectedItem.makkahHotelName}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {selectedItem.makkahDistanceLabel}
                            </p>
                            <p className="mt-1 truncate text-xs font-bold text-foreground">
                              Madinah ({selectedItem.madinahNights}):{" "}
                              {selectedItem.madinahHotelName}
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Retail Pricing Matrix */}
                    {selectedItem.sourceKind === "group_ticket" ? (
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-xl border border-primary bg-primary/8 p-2 text-center ring-1 ring-primary/30">
                          <div className="text-[11px] font-semibold text-muted-foreground">
                            Adult
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-bold text-foreground tabular-nums">
                            {ticketAdultPrice > 0
                              ? ticketAdultPrice.toLocaleString()
                              : "N/A"}
                          </div>
                        </div>
                        <div className="rounded-xl border border-border bg-card p-2 text-center">
                          <div className="text-[11px] font-semibold text-muted-foreground">
                            Child
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-bold text-foreground tabular-nums">
                            {ticketChildPrice > 0
                              ? ticketChildPrice.toLocaleString()
                              : "N/A"}
                          </div>
                        </div>
                        <div className="rounded-xl border border-border bg-card p-2 text-center">
                          <div className="text-[11px] font-semibold text-muted-foreground">
                            Infant
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-bold text-foreground tabular-nums">
                            {(selectedItem.infantPricePkr ?? 0) > 0
                              ? (
                                  selectedItem.infantPricePkr ?? 0
                                ).toLocaleString()
                              : "N/A"}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <ToggleGroup
                        multiple={false}
                        variant="outline"
                        spacing={2}
                        value={[roomType]}
                        onValueChange={(vals) => {
                          const next = vals[0] as PaletteRoomTier | undefined
                          if (next) setRoomType(next)
                        }}
                        aria-label="Select room sharing tier"
                        className="grid w-full grid-cols-5"
                      >
                        {(
                          [
                            {
                              key: "sharing",
                              label: "Sharing",
                              val: selectedItem.retailSharingPkr,
                            },
                            {
                              key: "quint",
                              label: "Quint",
                              val: selectedItem.quintPricePkr ?? 0,
                            },
                            {
                              key: "quad",
                              label: "Quad",
                              val: selectedItem.retailQuadPkr,
                            },
                            {
                              key: "triple",
                              label: "Triple",
                              val: selectedItem.retailTriplePkr,
                            },
                            {
                              key: "double",
                              label: "Double",
                              val: selectedItem.retailDoublePkr,
                            },
                          ] as const
                        ).map((tier) => {
                          const isUnpriced = !tier.val || tier.val <= 0
                          return (
                            <ToggleGroupItem
                              key={tier.key}
                              value={tier.key}
                              disabled={isUnpriced}
                              className="h-auto flex-col gap-0.5 rounded-xl bg-card px-2 py-2 text-center aria-pressed:border-primary aria-pressed:bg-primary/8 aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-primary/30"
                            >
                              <span className="text-[11px] font-semibold text-muted-foreground">
                                {tier.label}
                              </span>
                              <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                                {isUnpriced ? "N/A" : tier.val.toLocaleString()}
                              </span>
                            </ToggleGroupItem>
                          )
                        })}
                      </ToggleGroup>
                    )}

                    {/* Internal Supplier Net & Margin Strip (super_admin only; zeroed for staff) */}
                    {(selectedItem.netSharingPkr > 0 ||
                      selectedItem.commissionPkr > 0) && (
                      <div className="flex items-center justify-between rounded-lg border border-dashed border-gold-border/60 bg-accent/40 px-3 py-1.5 text-[11px]">
                        <span className="text-muted-foreground">
                          Wholesale Net (Sharing):{" "}
                          <strong className="text-foreground tabular-nums">
                            PKR{" "}
                            <span className="font-mono">
                              {selectedItem.netSharingPkr.toLocaleString()}
                            </span>
                          </strong>
                        </span>
                        <span className="font-semibold text-status-success tabular-nums">
                          Margin: PKR{" "}
                          {selectedItem.commissionPkr.toLocaleString()}/pax
                        </span>
                      </div>
                    )}

                    {/* Optional Inline 1-Click Quote Conversion Form */}
                    {showConvertForm && (
                      <form
                        onSubmit={handleOneClickConvert}
                        className="flex flex-col gap-2.5 rounded-xl border border-primary/25 bg-card p-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                            <Sparkles
                              className="size-3.5 text-gold-text"
                              aria-hidden="true"
                            />
                            <span>
                              1-Click Convert to Official Quotation (
                              {roomType.charAt(0).toUpperCase() +
                                roomType.slice(1)}
                              )
                            </span>
                          </div>
                          <span className="text-[11px] font-bold text-foreground tabular-nums">
                            Est: PKR{" "}
                            <span className="font-mono">
                              {estimatedGrandTotalPkr.toLocaleString()}
                            </span>
                          </span>
                        </div>

                        <FieldGroup className="gap-2.5">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <Input
                              required
                              placeholder="Pilgrim Full Name *"
                              value={customerName}
                              onChange={(e) => setCustomerName(e.target.value)}
                              className="h-8 text-xs"
                            />
                            <Input
                              required
                              placeholder="WhatsApp / Phone *"
                              value={customerPhone}
                              onChange={(e) => setCustomerPhone(e.target.value)}
                              className="h-8 text-xs"
                            />
                            <Input
                              placeholder="City (e.g. Lahore)"
                              value={customerCity}
                              onChange={(e) => setCustomerCity(e.target.value)}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <Field className="gap-1">
                              <FieldLabel
                                htmlFor="cmd-adults"
                                className="text-[11px] text-muted-foreground"
                              >
                                Adults (12+ yrs)
                              </FieldLabel>
                              <Input
                                id="cmd-adults"
                                type="number"
                                min={1}
                                max={50}
                                value={adults}
                                onChange={(e) =>
                                  setAdults(
                                    Math.max(1, Number(e.target.value) || 1)
                                  )
                                }
                                className="h-8 font-mono text-xs tabular-nums"
                              />
                            </Field>
                            <Field className="gap-1">
                              <FieldLabel
                                htmlFor="cmd-children"
                                className="text-[11px] text-muted-foreground"
                              >
                                Children (2-11 yrs)
                              </FieldLabel>
                              <Input
                                id="cmd-children"
                                type="number"
                                min={0}
                                max={50}
                                value={childrenCount}
                                onChange={(e) =>
                                  setChildrenCount(
                                    Math.max(0, Number(e.target.value) || 0)
                                  )
                                }
                                className="h-8 font-mono text-xs tabular-nums"
                              />
                            </Field>
                            <Field className="gap-1">
                              <FieldLabel
                                htmlFor="cmd-infants"
                                className="text-[11px] text-muted-foreground"
                              >
                                Infants (&lt;2 yrs)
                              </FieldLabel>
                              <Input
                                id="cmd-infants"
                                type="number"
                                min={0}
                                max={20}
                                value={infantsCount}
                                onChange={(e) =>
                                  setInfantsCount(
                                    Math.max(0, Number(e.target.value) || 0)
                                  )
                                }
                                className="h-8 font-mono text-xs tabular-nums"
                              />
                            </Field>
                          </div>
                        </FieldGroup>

                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            {formatCmdkPassengerSummary(
                              bedAndSeatCount,
                              totalPassportCount
                            )}
                          </span>
                          {infantsCount > 0 && (
                            <span className="tabular-nums">
                              Infant Visa/Ticket: PKR{" "}
                              {estimatedInfantRate.toLocaleString()}/inf
                            </span>
                          )}
                        </div>

                        {convertError && (
                          <p
                            role="alert"
                            className="text-[11px] font-medium text-status-danger"
                          >
                            {convertError}
                          </p>
                        )}

                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowConvertForm(false)}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            size="sm"
                            disabled={isConverting || selectedTierRate <= 0}
                          >
                            {isConverting ? (
                              <Spinner data-icon="inline-start" />
                            ) : (
                              <ArrowRight
                                data-icon="inline-start"
                                aria-hidden="true"
                              />
                            )}
                            <span>Create Dossier &amp; Open Quote</span>
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Footer Action Bar */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyDetails(selectedItem)}
                    >
                      {copiedCode === selectedItem.postCode ? (
                        <>
                          <Check
                            data-icon="inline-start"
                            className="text-status-success"
                            aria-hidden="true"
                          />
                          <span>Copied WhatsApp Reply!</span>
                        </>
                      ) : (
                        <>
                          <Copy data-icon="inline-start" aria-hidden="true" />
                          <span>Copy WhatsApp Reply</span>
                        </>
                      )}
                    </Button>

                    {!showConvertForm && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={selectedTierRate <= 0}
                        onClick={() => setShowConvertForm(true)}
                      >
                        <UserPlus data-icon="inline-start" aria-hidden="true" />
                        <span>1-Click Convert to Quote</span>
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                  Select a package code from the left list to inspect rates and
                  convert to a pilgrim quotation.
                </div>
              )}
            </div>
          </div>
        </Command>
      </CommandDialog>
    </>
  )
}
