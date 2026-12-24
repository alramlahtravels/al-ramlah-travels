"use client"

import * as React from "react"
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import {
  Building2,
  FileCheck,
  Car,
  ChevronLeft,
  ChevronRight,
  Compass,
  Plane,
  Coins,
  Globe,
  Plus,
  Search,
  MessageCircle,
  Edit2,
  Loader2,
  Sparkles,
  Server,
  ShieldAlert,
  TrendingUp,
  X,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select"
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
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { toast } from "@/components/ui/toast"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  HotelsClient,
  type CatalogHotelRecord,
  type SyncedHotelNightlyRateSummary,
} from "@/components/admin/catalog/hotels-client"
import {
  VisaClient,
  type VisaRateData,
} from "@/components/admin/catalog/visa-client"
import {
  TransportClient,
  type TransportRateData,
} from "@/components/admin/catalog/transport-client"
import { ZiyaratClient } from "@/components/admin/catalog/ziyarat-client"
import { FlightsClient } from "@/components/admin/catalog/flights-client"
import {
  ContentClient,
  type CmsSubTab,
} from "@/components/admin/catalog/content-client"
import {
  HajjClient,
  type HajjPackageData,
} from "@/components/admin/catalog/hajj-client"
import type { HotelData } from "@/components/admin/catalog/hotel-dialog"
import type { VehicleData } from "@/components/admin/catalog/vehicle-dialog"
import type { SectorData } from "@/components/admin/catalog/sector-dialog"
import type { ZiyaratData } from "@/components/admin/catalog/ziyarat-dialog"
import type { AirlineData } from "@/components/admin/catalog/airline-dialog"
import type { DepartureCityData } from "@/components/admin/catalog/departure-city-dialog"
import type {
  HeroSlideData,
  TestimonialData,
  FaqData,
} from "@/components/admin/catalog/content-dialogs"
import type { VendorCatalogRatesJson } from "@/db/schema/jsonb-parsers"
import type {
  SeatFulfillmentMode,
  SupplierTier,
  VendorAdapter,
  VendorCatalogRateKind,
} from "@/db/schema/suppliers"
import { upsertSupplier } from "@/app/actions/catalog"
import { toggleSupplierSyncFlagsAction } from "@/app/actions/vendor-sync"
import {
  VENDOR_BY_ADAPTER,
  VENDOR_REGISTRY,
  getSupplierCommissionScope,
  getVendorAdapterLabel,
  supportsSupplierCommission,
  supportsSupplierTicketCommission,
} from "@/lib/domain/vendor-registry"
import { toWaMeUrl } from "@/lib/phone"
import { cn } from "@/lib/utils"

export interface SupplierRecord {
  id: string
  name: string
  slug: string
  codePrefix: string
  vendorAdapter: VendorAdapter
  supplierTier?: SupplierTier
  seatFulfillmentMode?: SeatFulfillmentMode
  requiresPortal2fa?: boolean
  holdPolicySummary?: string | null
  autoPublishPackages?: boolean
  autoPublishTickets?: boolean
  autoPublishNewItems?: boolean
  umrahMarkupMode: "fixed_pkr" | "percent"
  umrahMarkupValue: number
  ticketMarkupMode: "fixed_pkr" | "percent"
  ticketMarkupValue: number
  commissionDeductionPkr: number
  upskyCommissionDeductionPkr?: number
  ticketUmrahCommissionDeductionPkr?: number
  ticketOtherCommissionDeductionPkr?: number
  autoUpdatePublishedOnSync: boolean
  contactPerson: string | null
  whatsappNumber: string | null
  phone: string | null
  notes: string | null
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

export interface WholesaleBenchmarkRecord {
  id: string
  supplierId: string
  supplierName: string
  supplierCodePrefix: string
  vendorAdapter: VendorAdapter
  rateKind: VendorCatalogRateKind
  vendorRef: string
  hotelId: string | null
  hotelName: string | null
  hotelCity: "makkah" | "madinah" | null
  city: "makkah" | "madinah" | null
  title: string
  routeOrVehicle: string | null
  primaryNetPkr: number
  secondaryNetPkr: number | null
  tertiaryNetPkr: number | null
  currency?: "PKR" | "SAR"
  roePkrPerSar?: number | null
  validFrom?: string | null
  validUntil?: string | null
  mealPlan?: string | null
  ratesJsonb?: VendorCatalogRatesJson | null
  includesTransport: boolean | null
  lastSyncedAt: string
}

export type CatalogTabKey =
  | "hotels"
  | "visa"
  | "transport"
  | "ziyarat"
  | "flights"
  | "hajj"
  | "suppliers"
  | "benchmarks"
  | "cms"

export function resolveCatalogTab(rawTab?: string | null): {
  tab: CatalogTabKey
  cmsSubTab?: CmsSubTab
} {
  const normalized = (rawTab ?? "").trim().toLowerCase()
  switch (normalized) {
    case "hotels":
    case "hotel":
      return { tab: "hotels" }
    case "visa":
    case "visas":
      return { tab: "visa" }
    case "transport":
    case "vehicles":
      return { tab: "transport" }
    case "ziyarat":
      return { tab: "ziyarat" }
    case "flights":
    case "airlines":
      return { tab: "flights" }
    case "hajj":
    case "hajj-2027":
    case "hajj_packages":
      return { tab: "hajj" }
    case "suppliers":
    case "supplier":
      return { tab: "suppliers" }
    case "benchmarks":
    case "benchmark":
    case "wholesale-benchmarks":
    case "wholesale_benchmarks":
      return { tab: "benchmarks" }
    case "cms":
    case "content":
      return { tab: "cms" }
    case "gallery":
      return { tab: "cms", cmsSubTab: "gallery" }
    default:
      return { tab: "hotels" }
  }
}

export interface CatalogHubClientProps {
  initialTab?: string
  hotels: CatalogHotelRecord[]
  syncedHotelRatesByHotelId?: Record<string, SyncedHotelNightlyRateSummary>
  visaRates: VisaRateData[]
  sarToPkrRate?: number
  vehicles: VehicleData[]
  transportSectors: SectorData[]
  transportRates: TransportRateData[]
  ziyaratPlaces: ZiyaratData[]
  airlines: AirlineData[]
  departureCities: DepartureCityData[]
  hajjPackages?: HajjPackageData[]
  suppliers: SupplierRecord[]
  wholesaleBenchmarks?: WholesaleBenchmarkRecord[]
  heroSlides: HeroSlideData[]
  testimonials: TestimonialData[]
  faqs: FaqData[]
  canManageCms?: boolean
  isSuperAdmin?: boolean
}

const ADAPTER_LABELS: Record<SupplierRecord["vendorAdapter"], string> = {
  manual: "Manual Inventory",
  ...(Object.fromEntries(
    VENDOR_REGISTRY.map((entry) => [
      entry.adapter,
      getVendorAdapterLabel(entry.adapter),
    ])
  ) as Record<Exclude<SupplierRecord["vendorAdapter"], "manual">, string>),
}

const ADAPTER_FILTER_ITEMS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All Adapters" },
  { value: "manual", label: "Manual" },
  ...VENDOR_REGISTRY.map((entry) => ({
    value: entry.adapter,
    label: entry.shortLabel,
  })),
]

function getCommissionVendorName(
  adapter: SupplierRecord["vendorAdapter"]
): string {
  if (adapter === "manual") return "Supplier"
  return VENDOR_BY_ADAPTER[adapter].shortLabel.replace(/\s+MCP$/i, "")
}

const TAB_CONFIG: Array<{
  key: CatalogTabKey
  label: string
  icon: React.ComponentType<{ className?: string }>
  description: string
}> = [
  {
    key: "hotels",
    label: "Hotels Catalog",
    icon: Building2,
    description:
      "Makkah & Madinah hotel properties, distance bands, galleries & SAR tariffs",
  },
  {
    key: "visa",
    label: "Visa Pricing",
    icon: FileCheck,
    description:
      "Short-term & long-term Umrah visa tariffs, Masar fees, and SAR-PKR conversion",
  },
  {
    key: "transport",
    label: "Transport & Vehicles",
    icon: Car,
    description:
      "Vehicle fleet capacities, inter-city ground transfer sectors & route matrices",
  },
  {
    key: "ziyarat",
    label: "Ziyarat Places",
    icon: Compass,
    description:
      "Holy ziyarat sites across Makkah & Madinah with Arabic descriptions",
  },
  {
    key: "flights",
    label: "Airlines & Cities",
    icon: Plane,
    description:
      "Authorized flight carriers, IATA codes, and Pakistan origin departure cities",
  },
  {
    key: "hajj",
    label: "Hajj 2027",
    icon: Sparkles,
    description:
      "Indicative 2027 Pre-Registration Maktab tiers, hotel bands & regulatory disclaimers",
  },
  {
    key: "suppliers",
    label: "B2B Suppliers",
    icon: Coins,
    description:
      "MCP vendor adapters, Umrah & Group Ticket markup rules, and commission deductions",
  },
  {
    key: "benchmarks",
    label: "Wholesale Benchmarks",
    icon: TrendingUp,
    description:
      "Super Admin-only vendor catalog net rates across nightly hotels, Umrah visas, and ground transport routes",
  },
  {
    key: "cms",
    label: "Website CMS",
    icon: Globe,
    description:
      "Hero landing slides, pilgrim testimonials, FAQs, and property galleries",
  },
]

export function CatalogHubClient({
  initialTab = "hotels",
  hotels,
  syncedHotelRatesByHotelId,
  visaRates,
  sarToPkrRate = 75,
  vehicles,
  transportSectors,
  transportRates,
  ziyaratPlaces,
  airlines,
  departureCities,
  hajjPackages = [],
  suppliers: initialSuppliers,
  wholesaleBenchmarks = [],
  heroSlides,
  testimonials,
  faqs,
  canManageCms = true,
  isSuperAdmin = canManageCms,
}: CatalogHubClientProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  React.useEffect(() => {
    const rawUrlTab = (searchParams.get("tab") ?? "").trim().toLowerCase()
    if (
      rawUrlTab === "messages" ||
      rawUrlTab === "inquiries" ||
      rawUrlTab === "inbox"
    ) {
      router.replace("/admin/desk?tab=inquiries")
    }
  }, [searchParams, router])

  const resolvedTab = React.useMemo(() => {
    const urlTab = searchParams.get("tab")
    if (urlTab) {
      return resolveCatalogTab(urlTab)
    }
    return resolveCatalogTab(initialTab)
  }, [searchParams, initialTab])

  const activeTab = resolvedTab.tab

  const handleTabChange = (key: CatalogTabKey) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", key)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  const legacyHotelsForCms = React.useMemo<HotelData[]>(
    () =>
      hotels.map((h) => ({
        ...h,
        starRating: h.starRating ?? 0,
        distanceMeters: h.distanceMeters ?? 0,
      })),
    [hotels]
  )

  const tabCounts: Record<CatalogTabKey, number> = {
    hotels: hotels.length,
    visa: visaRates.length || 2,
    transport: vehicles.length,
    ziyarat: ziyaratPlaces.length,
    flights: airlines.length,
    hajj: hajjPackages.length,
    suppliers: initialSuppliers.length,
    benchmarks: wholesaleBenchmarks.length,
    cms: heroSlides.length + testimonials.length + faqs.length,
  }

  const activeMeta =
    TAB_CONFIG.find((t) => t.key === activeTab) || TAB_CONFIG[0]

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => handleTabChange(v as CatalogTabKey)}
      className="flex flex-col gap-6"
    >
      {/* Hub Header */}
      <div className="flex flex-col gap-2 border-b border-border/80 pb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Catalog &amp; Dynamic Inventory
            </h1>
            <p className="mt-1 max-w-3xl text-xs text-muted-foreground sm:text-sm">
              Unified administrative workspace for master tariffs, vehicle
              fleets, holy ziyarat sites, flight schedules, Indicative 2027 Hajj
              pre-registration tiers, B2B MCP suppliers, and public CMS content.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="border-gold-border bg-accent/40 text-[11px] font-medium text-gold-text"
              >
                Hub 4: Operations &amp; Dynamic Inventory
              </Badge>
              <Badge
                variant="outline"
                className="border-primary/25 bg-primary/5 text-[11px] text-primary"
              >
                <span className="font-mono font-semibold tabular-nums">
                  {hotels.length}
                </span>{" "}
                Hotels
              </Badge>
              <Badge
                variant="outline"
                className="border-primary/25 bg-primary/5 text-[11px] text-primary"
              >
                <span className="font-mono font-semibold tabular-nums">
                  {hajjPackages.length}
                </span>{" "}
                Hajj Tiers
              </Badge>
              {isSuperAdmin && (
                <Badge
                  variant="outline"
                  className="border-primary/25 bg-primary/5 text-[11px] text-primary"
                >
                  <span className="font-mono font-semibold tabular-nums">
                    {initialSuppliers.length}
                  </span>{" "}
                  Suppliers
                </Badge>
              )}
              <Badge
                variant="outline"
                className="border-primary/25 bg-primary/5 text-[11px] text-primary"
              >
                <span className="font-mono font-semibold tabular-nums">
                  {airlines.length}
                </span>{" "}
                Airlines
              </Badge>
            </div>
          </div>
        </div>

        {/* Official Base UI Tab Navigation */}
        <TabsList className="mt-3 no-scrollbar flex h-auto w-full justify-start gap-1.5 overflow-x-auto rounded-xl border border-border/80 bg-muted/40 p-1.5">
          {TAB_CONFIG.filter(
            (tab) =>
              (tab.key !== "suppliers" && tab.key !== "benchmarks") ||
              isSuperAdmin
          ).map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.key
            const count = tabCounts[tab.key]

            return (
              <TabsTrigger
                key={tab.key}
                value={tab.key}
                className="flex h-auto flex-none shrink-0 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold data-active:border data-active:border-gold-border data-active:bg-card data-active:text-primary data-active:shadow-xs"
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0 transition-colors motion-reduce:transition-none",
                    isActive ? "text-gold-text" : "text-muted-foreground"
                  )}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "ml-0.5 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  {count}
                </span>
              </TabsTrigger>
            )
          })}
        </TabsList>
      </div>

      {/* Tab Context Banner */}
      <div className="flex items-center justify-between rounded-lg border border-border/60 bg-card px-4 py-2.5 shadow-2xs">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-foreground">
            {activeMeta.label}:
          </span>
          <span className="hidden text-muted-foreground sm:inline">
            {activeMeta.description}
          </span>
        </div>
        <Badge
          variant="outline"
          className="font-mono text-[11px] text-muted-foreground"
        >
          ?tab={activeTab}
        </Badge>
      </div>

      {/* Tab Views */}
      <div className="min-h-[500px]">
        <TabsContent value="hotels" className="mt-0">
          {activeTab === "hotels" && (
            <HotelsClient
              initialHotels={hotels}
              syncedRatesByHotelId={syncedHotelRatesByHotelId}
              canManageCatalog={isSuperAdmin}
            />
          )}
        </TabsContent>

        <TabsContent value="visa" className="mt-0">
          {activeTab === "visa" && (
            <VisaClient
              initialRates={visaRates}
              initialSarToPkrRate={sarToPkrRate}
              canManageCatalog={isSuperAdmin}
            />
          )}
        </TabsContent>

        <TabsContent value="transport" className="mt-0">
          {activeTab === "transport" && (
            <TransportClient
              initialVehicles={vehicles}
              initialSectors={transportSectors}
              initialRates={transportRates}
              canManageCatalog={isSuperAdmin}
            />
          )}
        </TabsContent>

        <TabsContent value="ziyarat" className="mt-0">
          {activeTab === "ziyarat" && (
            <ZiyaratClient
              initialPlaces={ziyaratPlaces}
              canManageCatalog={isSuperAdmin}
            />
          )}
        </TabsContent>

        <TabsContent value="flights" className="mt-0">
          {activeTab === "flights" && (
            <FlightsClient
              initialAirlines={airlines}
              initialCities={departureCities}
              canManageCatalog={isSuperAdmin}
            />
          )}
        </TabsContent>

        <TabsContent value="hajj" className="mt-0">
          {activeTab === "hajj" && (
            <HajjClient
              initialPackages={hajjPackages}
              canManageCatalog={isSuperAdmin}
            />
          )}
        </TabsContent>

        {isSuperAdmin || activeTab === "suppliers" ? (
          <TabsContent value="suppliers" className="mt-0">
            {activeTab === "suppliers" &&
              (isSuperAdmin ? (
                <B2BSuppliersTab initialSuppliers={initialSuppliers} />
              ) : (
                <Empty className="border border-border bg-card p-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ShieldAlert
                        className="size-6 text-status-warning"
                        aria-hidden="true"
                      />
                    </EmptyMedia>
                    <EmptyTitle>Super Administrator Access Required</EmptyTitle>
                    <EmptyDescription>
                      B2B supplier wholesale markup rules and MCP feed adapters
                      are restricted to Super Administrators.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ))}
          </TabsContent>
        ) : null}

        {isSuperAdmin || activeTab === "benchmarks" ? (
          <TabsContent value="benchmarks" className="mt-0">
            {activeTab === "benchmarks" &&
              (isSuperAdmin ? (
                <WholesaleBenchmarksTab benchmarks={wholesaleBenchmarks} />
              ) : (
                <Empty className="border border-border bg-card p-10">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ShieldAlert
                        className="size-6 text-status-warning"
                        aria-hidden="true"
                      />
                    </EmptyMedia>
                    <EmptyTitle>Super Administrator Access Required</EmptyTitle>
                    <EmptyDescription>
                      Wholesale vendor catalog rate benchmarks are restricted to
                      Super Administrators.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ))}
          </TabsContent>
        ) : null}

        <TabsContent value="cms" className="mt-0">
          {activeTab === "cms" && (
            <ContentClient
              initialSlides={heroSlides}
              initialTestimonials={testimonials}
              initialFaqs={faqs}
              initialHotels={legacyHotelsForCms}
              initialSubTab={resolvedTab.cmsSubTab ?? "slides"}
              canManageCms={canManageCms}
            />
          )}
        </TabsContent>
      </div>
    </Tabs>
  )
}

// ==========================================
// B2B SUPPLIERS MANAGER TAB
// ==========================================

function SupplierFormBody({
  supplier,
  onCancel,
  onSaved,
}: {
  supplier: SupplierRecord | null
  onCancel: () => void
  onSaved: () => void
}) {
  const [name, setName] = React.useState(supplier?.name ?? "")
  const [slug, setSlug] = React.useState(supplier?.slug ?? "")
  const [codePrefix, setCodePrefix] = React.useState(supplier?.codePrefix ?? "")
  const initialAdapter: SupplierRecord["vendorAdapter"] =
    supplier?.vendorAdapter ?? "manual"
  const [vendorAdapter, setVendorAdapter] =
    React.useState<SupplierRecord["vendorAdapter"]>(initialAdapter)
  const [umrahMarkupMode, setUmrahMarkupMode] = React.useState<
    "fixed_pkr" | "percent"
  >(supplier?.umrahMarkupMode ?? "fixed_pkr")
  const [umrahMarkupValue, setUmrahMarkupValue] = React.useState(
    supplier?.umrahMarkupValue ?? 20000
  )
  const [ticketMarkupMode, setTicketMarkupMode] = React.useState<
    "fixed_pkr" | "percent"
  >(supplier?.ticketMarkupMode ?? "fixed_pkr")
  const [ticketMarkupValue, setTicketMarkupValue] = React.useState(
    supplier?.ticketMarkupValue ?? 4000
  )
  const [commissionDeductionPkr, setCommissionDeductionPkr] = React.useState(
    supplier
      ? (supplier.commissionDeductionPkr ??
          supplier.upskyCommissionDeductionPkr ??
          (supplier.vendorAdapter === "upsky_mcp" ? 22000 : 0))
      : 0
  )
  const [
    ticketUmrahCommissionDeductionPkr,
    setTicketUmrahCommissionDeductionPkr,
  ] = React.useState(supplier?.ticketUmrahCommissionDeductionPkr ?? 0)
  const [
    ticketOtherCommissionDeductionPkr,
    setTicketOtherCommissionDeductionPkr,
  ] = React.useState(supplier?.ticketOtherCommissionDeductionPkr ?? 0)
  const supportsCommissionInput = supportsSupplierCommission(vendorAdapter)
  const commissionScope = getSupplierCommissionScope(vendorAdapter)
  const supportsTicketCommissionInput =
    supportsSupplierTicketCommission(vendorAdapter)
  const [autoUpdatePublishedOnSync, setAutoUpdatePublishedOnSync] =
    React.useState(supplier?.autoUpdatePublishedOnSync ?? true)
  const [autoPublishPackages, setAutoPublishPackages] = React.useState(
    supplier
      ? typeof supplier.autoPublishPackages === "boolean"
        ? supplier.autoPublishPackages
        : supplier.autoPublishNewItems !== false
      : true
  )
  const [autoPublishTickets, setAutoPublishTickets] = React.useState(
    supplier
      ? typeof supplier.autoPublishTickets === "boolean"
        ? supplier.autoPublishTickets
        : supplier.autoPublishNewItems !== false
      : true
  )
  const [contactPerson, setContactPerson] = React.useState(
    supplier?.contactPerson ?? ""
  )
  const [whatsappNumber, setWhatsappNumber] = React.useState(
    supplier?.whatsappNumber ?? ""
  )
  const [phone, setPhone] = React.useState(supplier?.phone ?? "")
  const [notes, setNotes] = React.useState(supplier?.notes ?? "")
  const [isActive, setIsActive] = React.useState(supplier?.isActive ?? true)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)

  const handleNameChange = (val: string) => {
    setName(val)
    if (!supplier) {
      const derivedSlug = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
      setSlug(derivedSlug)

      const parts = val.trim().split(/\s+/)
      const derivedPrefix =
        parts.length > 1 && parts[0]?.[0] && parts[1]?.[0]
          ? (parts[0][0] + parts[1][0]).toUpperCase()
          : val.slice(0, 3).toUpperCase()
      setCodePrefix(derivedPrefix.slice(0, 4))
    }
  }

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !slug.trim() || !codePrefix.trim()) {
      setFormError("Supplier Name, Slug, and Code Prefix are required.")
      return
    }

    setIsSubmitting(true)
    setFormError(null)

    try {
      const res = await upsertSupplier({
        id: supplier?.id,
        name: name.trim(),
        slug: slug.trim(),
        codePrefix: codePrefix.trim().toUpperCase(),
        vendorAdapter,
        umrahMarkupMode,
        umrahMarkupValue: Math.max(0, umrahMarkupValue),
        ticketMarkupMode,
        ticketMarkupValue: Math.max(0, ticketMarkupValue),
        commissionDeductionPkr: supportsCommissionInput
          ? Math.max(0, commissionDeductionPkr)
          : 0,
        ticketUmrahCommissionDeductionPkr: supportsTicketCommissionInput
          ? Math.max(0, ticketUmrahCommissionDeductionPkr)
          : 0,
        ticketOtherCommissionDeductionPkr: supportsTicketCommissionInput
          ? Math.max(0, ticketOtherCommissionDeductionPkr)
          : 0,
        autoUpdatePublishedOnSync,
        autoPublishPackages,
        autoPublishTickets,
        contactPerson: contactPerson.trim() || null,
        whatsappNumber: whatsappNumber.trim() || null,
        phone: phone.trim() || null,
        notes: notes.trim() || null,
        isActive,
      })

      if (res.success && res.supplier) {
        const savedSupplier = res.supplier
        const needsSplitFlagSync =
          savedSupplier.autoPublishPackages !== autoPublishPackages ||
          savedSupplier.autoPublishTickets !== autoPublishTickets
        if (needsSplitFlagSync) {
          const flagRes = await toggleSupplierSyncFlagsAction({
            supplierId: savedSupplier.id,
            autoPublishPackages,
            autoPublishTickets,
          })
          if (!flagRes.success) {
            const msg =
              flagRes.error ||
              "Supplier saved, but failed to update split auto-publish flags."
            setFormError(msg)
            toast.add({
              title: "Auto-publish flags not saved",
              description: msg,
              type: "error",
            })
            return
          }
        }
        toast.add({
          title: supplier ? "Supplier updated" : "Supplier created",
          description: savedSupplier.name,
          type: "success",
        })
        onSaved()
      } else {
        const msg = res.error || "Failed to save supplier."
        setFormError(msg)
        toast.add({ title: "Save failed", description: msg, type: "error" })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error saving supplier"
      setFormError(msg)
      toast.add({ title: "Save failed", description: msg, type: "error" })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSaveSupplier}>
      <DialogHeader>
        <DialogTitle>
          {supplier ? `Edit ${supplier.name}` : "Add New B2B Supplier"}
        </DialogTitle>
        <DialogDescription>
          Configure MCP vendor adapter, Umrah and Group Ticket retail markup
          rules, and supplier desk contacts.
        </DialogDescription>
      </DialogHeader>

      {formError && (
        <Alert
          variant="destructive"
          className="mt-3 border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertDescription className="text-xs font-medium text-status-danger">
            {formError}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-3 py-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="sup-name" className="text-xs font-semibold">
            Supplier Name *
          </Label>
          <Input
            id="sup-name"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="e.g. UpSky Group of Travels"
            className="mt-1 h-8 text-xs"
            required
          />
        </div>

        <div>
          <Label htmlFor="sup-slug" className="text-xs font-semibold">
            Slug *
          </Label>
          <Input
            id="sup-slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="upsky"
            className="mt-1 h-8 font-mono text-xs"
            required
          />
        </div>

        <div>
          <Label htmlFor="sup-prefix" className="text-xs font-semibold">
            Code Prefix (1-12 chars) *
          </Label>
          <Input
            id="sup-prefix"
            value={codePrefix}
            onChange={(e) => setCodePrefix(e.target.value.toUpperCase())}
            placeholder="UPK"
            maxLength={12}
            className="mt-1 h-8 font-mono text-xs font-bold"
            required
          />
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="sup-adapter" className="text-xs font-semibold">
            Vendor MCP Feed Adapter
          </Label>
          <NativeSelect
            id="sup-adapter"
            value={vendorAdapter}
            onChange={(e) => {
              const nextAdapter = e.target
                .value as SupplierRecord["vendorAdapter"]
              setVendorAdapter(nextAdapter)
              const registryEntry =
                nextAdapter !== "manual"
                  ? VENDOR_BY_ADAPTER[nextAdapter]
                  : undefined
              if (!supplier && registryEntry) {
                setAutoPublishPackages(registryEntry.defaultAutoPublishPackages)
                setAutoPublishTickets(registryEntry.defaultAutoPublishTickets)
              }
              if (registryEntry?.supportsCommissionDeduction) {
                setCommissionDeductionPkr((prev) =>
                  prev > 0 ? prev : registryEntry.defaultCommissionDeductionPkr
                )
              } else {
                setCommissionDeductionPkr(0)
              }
              if (
                registryEntry &&
                supportsSupplierTicketCommission(nextAdapter)
              ) {
                setTicketUmrahCommissionDeductionPkr((prev) =>
                  prev > 0
                    ? prev
                    : registryEntry.defaultTicketUmrahCommissionDeductionPkr
                )
                setTicketOtherCommissionDeductionPkr((prev) =>
                  prev > 0
                    ? prev
                    : registryEntry.defaultTicketOtherCommissionDeductionPkr
                )
              } else {
                setTicketUmrahCommissionDeductionPkr(0)
                setTicketOtherCommissionDeductionPkr(0)
              }
            }}
            className="mt-1 w-full [&_select]:h-8 [&_select]:bg-background [&_select]:text-xs"
          >
            <NativeSelectOption value="manual">
              Manual Inventory
            </NativeSelectOption>
            {VENDOR_REGISTRY.map((entry) => (
              <NativeSelectOption key={entry.adapter} value={entry.adapter}>
                {getVendorAdapterLabel(entry.adapter)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        <div>
          <Label htmlFor="sup-umrah-mode" className="text-xs font-semibold">
            Umrah Markup Mode
          </Label>
          <NativeSelect
            id="sup-umrah-mode"
            value={umrahMarkupMode}
            onChange={(e) =>
              setUmrahMarkupMode(e.target.value as "fixed_pkr" | "percent")
            }
            className="mt-1 w-full [&_select]:h-8 [&_select]:bg-background [&_select]:text-xs"
          >
            <NativeSelectOption value="fixed_pkr">
              Fixed PKR / Pax
            </NativeSelectOption>
            <NativeSelectOption value="percent">
              Percent (%)
            </NativeSelectOption>
          </NativeSelect>
        </div>

        <div>
          <Label htmlFor="sup-umrah-val" className="text-xs font-semibold">
            Umrah Markup Value ({umrahMarkupMode === "percent" ? "%" : "PKR"})
          </Label>
          <Input
            id="sup-umrah-val"
            type="number"
            min={0}
            value={umrahMarkupValue}
            onChange={(e) =>
              setUmrahMarkupValue(Math.max(0, Number(e.target.value) || 0))
            }
            className="mt-1 h-8 font-mono text-xs tabular-nums"
          />
        </div>

        <div>
          <Label htmlFor="sup-ticket-mode" className="text-xs font-semibold">
            Ticket Markup Mode
          </Label>
          <NativeSelect
            id="sup-ticket-mode"
            value={ticketMarkupMode}
            onChange={(e) =>
              setTicketMarkupMode(e.target.value as "fixed_pkr" | "percent")
            }
            className="mt-1 w-full [&_select]:h-8 [&_select]:bg-background [&_select]:text-xs"
          >
            <NativeSelectOption value="fixed_pkr">
              Fixed PKR / Seat
            </NativeSelectOption>
            <NativeSelectOption value="percent">
              Percent (%)
            </NativeSelectOption>
          </NativeSelect>
        </div>

        <div>
          <Label htmlFor="sup-ticket-val" className="text-xs font-semibold">
            Ticket Markup Value ({ticketMarkupMode === "percent" ? "%" : "PKR"})
          </Label>
          <Input
            id="sup-ticket-val"
            type="number"
            min={0}
            value={ticketMarkupValue}
            onChange={(e) =>
              setTicketMarkupValue(Math.max(0, Number(e.target.value) || 0))
            }
            className="mt-1 h-8 font-mono text-xs tabular-nums"
          />
        </div>

        {supportsCommissionInput && (
          <div className="sm:col-span-2">
            <Label htmlFor="sup-commission-ded" className="text-xs font-semibold">
              {commissionScope === "upsky_commission_tab_only"
                ? `${getCommissionVendorName(vendorAdapter)} Package Commission Deduction (PKR · comtype=1 only)`
                : `${getCommissionVendorName(vendorAdapter)} Package Commission Deduction (PKR)`}
            </Label>
            <Input
              id="sup-commission-ded"
              type="number"
              min={0}
              max={500000}
              value={commissionDeductionPkr}
              onChange={(e) =>
                setCommissionDeductionPkr(
                  Math.max(0, Number(e.target.value) || 0)
                )
              }
              className="mt-1 h-8 font-mono text-xs tabular-nums"
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              {commissionScope === "upsky_commission_tab_only"
                ? "Applied strictly to UpSky comtype=1 (Commission tab) bed tiers; comtype=0, CWB & infant stay 0."
                : "Applied to complete-package bed tiers (0 on land-only, CWB & infant)."}
            </span>
          </div>
        )}

        {supportsTicketCommissionInput && (
          <>
            <div>
              <Label
                htmlFor="sup-tkt-umrah-comm"
                className="text-xs font-semibold"
              >
                Umrah Ticket Commission (PKR)
              </Label>
              <Input
                id="sup-tkt-umrah-comm"
                type="number"
                min={0}
                max={500000}
                value={ticketUmrahCommissionDeductionPkr}
                onChange={(e) =>
                  setTicketUmrahCommissionDeductionPkr(
                    Math.max(0, Number(e.target.value) || 0)
                  )
                }
                className="mt-1 h-8 font-mono text-xs tabular-nums"
              />
            </div>

            <div>
              <Label
                htmlFor="sup-tkt-other-comm"
                className="text-xs font-semibold"
              >
                Other Ticket Commission (PKR)
              </Label>
              <Input
                id="sup-tkt-other-comm"
                type="number"
                min={0}
                max={500000}
                value={ticketOtherCommissionDeductionPkr}
                onChange={(e) =>
                  setTicketOtherCommissionDeductionPkr(
                    Math.max(0, Number(e.target.value) || 0)
                  )
                }
                className="mt-1 h-8 font-mono text-xs tabular-nums"
              />
            </div>

            <span className="-mt-1 text-[11px] text-muted-foreground sm:col-span-2">
              Deducted from group ticket adult/child net fares by category
              (Umrah vs KSA/UAE/Gulf/UK; 0 on infant).
            </span>
          </>
        )}

        <div>
          <Label htmlFor="sup-contact" className="text-xs font-semibold">
            Contact Person
          </Label>
          <Input
            id="sup-contact"
            value={contactPerson}
            onChange={(e) => setContactPerson(e.target.value)}
            placeholder="e.g. Sheikh Zahoor"
            className="mt-1 h-8 text-xs"
          />
        </div>

        <div>
          <Label htmlFor="sup-wa" className="text-xs font-semibold">
            WhatsApp Number
          </Label>
          <Input
            id="sup-wa"
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            placeholder="+923214567890"
            className="mt-1 h-8 font-mono text-xs"
          />
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="sup-phone" className="text-xs font-semibold">
            Desk Landline / Phone
          </Label>
          <Input
            id="sup-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+924235761234"
            className="mt-1 h-8 font-mono text-xs"
          />
        </div>

        <div className="sm:col-span-2">
          <Label htmlFor="sup-notes" className="text-xs font-semibold">
            Notes / Office Address
          </Label>
          <Textarea
            id="sup-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Wholesale ticketing desk notes, payment terms, or bank accounts…"
            className="mt-1 min-h-[60px] text-xs"
          />
        </div>

        <div className="flex flex-col gap-2 pt-1 sm:col-span-2">
          <div className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2">
            <Label
              htmlFor="sup-auto-update"
              className="cursor-pointer text-xs font-medium"
            >
              Auto-update published retail prices &amp; seats on vendor sync
            </Label>
            <Switch
              id="sup-auto-update"
              checked={autoUpdatePublishedOnSync}
              onCheckedChange={setAutoUpdatePublishedOnSync}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2">
            <div className="flex flex-col gap-0.5 pr-2">
              <Label
                htmlFor="sup-auto-publish-packages"
                className="cursor-pointer text-xs font-medium"
              >
                Auto-publish new Umrah packages
              </Label>
              <span className="text-[11px] text-muted-foreground">
                {autoPublishPackages
                  ? "New Umrah packages publish live on sync"
                  : "New Umrah packages wait in Studio Staged Queue"}
              </span>
            </div>
            <Switch
              id="sup-auto-publish-packages"
              checked={autoPublishPackages}
              onCheckedChange={setAutoPublishPackages}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2">
            <div className="flex flex-col gap-0.5 pr-2">
              <Label
                htmlFor="sup-auto-publish-tickets"
                className="cursor-pointer text-xs font-medium"
              >
                Auto-publish new Group Tickets
              </Label>
              <span className="text-[11px] text-muted-foreground">
                {autoPublishTickets
                  ? "New group tickets publish live on sync"
                  : "New group tickets wait in Studio Staged Queue"}
              </span>
            </div>
            <Switch
              id="sup-auto-publish-tickets"
              checked={autoPublishTickets}
              onCheckedChange={setAutoPublishTickets}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg bg-secondary/50 px-3 py-2">
            <Label
              htmlFor="supplier-active"
              className="cursor-pointer text-xs font-medium"
            >
              Supplier is active
            </Label>
            <Switch
              id="supplier-active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </div>
        </div>
      </div>

      <DialogFooter className="pt-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onCancel}
          disabled={isSubmitting}
          className="cursor-pointer text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={isSubmitting}
          className="cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {isSubmitting ? (
            <>
              <Loader2
                className="size-3.5 animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>Saving…</span>
            </>
          ) : (
            <span>{supplier ? "Update Supplier" : "Create Supplier"}</span>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}

interface B2BSuppliersTabProps {
  initialSuppliers: SupplierRecord[]
}

function B2BSuppliersTab({ initialSuppliers }: B2BSuppliersTabProps) {
  const router = useRouter()
  const [suppliersList, setSuppliersList] =
    React.useState<SupplierRecord[]>(initialSuppliers)
  const [prevInitialSuppliers, setPrevInitialSuppliers] =
    React.useState(initialSuppliers)
  if (prevInitialSuppliers !== initialSuppliers) {
    setPrevInitialSuppliers(initialSuppliers)
    setSuppliersList(initialSuppliers)
  }
  const [searchQuery, setSearchQuery] = React.useState("")
  const [adapterFilter, setAdapterFilter] = React.useState<string>("all")
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [bannerError, setBannerError] = React.useState<string | null>(null)

  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editingSupplier, setEditingSupplier] =
    React.useState<SupplierRecord | null>(null)
  const [dialogSession, setDialogSession] = React.useState(0)

  const filteredSuppliers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return suppliersList.filter((s) => {
      if (adapterFilter !== "all" && s.vendorAdapter !== adapterFilter)
        return false
      if (statusFilter === "active" && !s.isActive) return false
      if (statusFilter === "inactive" && s.isActive) return false
      if (!q) return true

      return (
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.codePrefix.toLowerCase().includes(q) ||
        (s.contactPerson && s.contactPerson.toLowerCase().includes(q)) ||
        (s.whatsappNumber && s.whatsappNumber.includes(q))
      )
    })
  }, [suppliersList, searchQuery, adapterFilter, statusFilter])

  const openAddDialog = () => {
    setEditingSupplier(null)
    setDialogSession((n) => n + 1)
    setDialogOpen(true)
  }

  const openEditDialog = (s: SupplierRecord) => {
    setEditingSupplier(s)
    setDialogSession((n) => n + 1)
    setDialogOpen(true)
  }

  const handleToggleActive = async (s: SupplierRecord) => {
    const nextStatus = !s.isActive
    setBannerError(null)
    setSuppliersList((prev) =>
      prev.map((item) =>
        item.id === s.id ? { ...item, isActive: nextStatus } : item
      )
    )

    try {
      const res = await upsertSupplier({
        id: s.id,
        name: s.name,
        slug: s.slug,
        codePrefix: s.codePrefix,
        vendorAdapter: s.vendorAdapter,
        umrahMarkupMode: s.umrahMarkupMode,
        umrahMarkupValue: s.umrahMarkupValue,
        ticketMarkupMode: s.ticketMarkupMode,
        ticketMarkupValue: s.ticketMarkupValue,
        commissionDeductionPkr: supportsSupplierCommission(s.vendorAdapter)
          ? (s.commissionDeductionPkr ?? s.upskyCommissionDeductionPkr ?? 0)
          : 0,
        ticketUmrahCommissionDeductionPkr: supportsSupplierTicketCommission(
          s.vendorAdapter
        )
          ? (s.ticketUmrahCommissionDeductionPkr ?? 0)
          : 0,
        ticketOtherCommissionDeductionPkr: supportsSupplierTicketCommission(
          s.vendorAdapter
        )
          ? (s.ticketOtherCommissionDeductionPkr ?? 0)
          : 0,
        autoUpdatePublishedOnSync: s.autoUpdatePublishedOnSync,
        contactPerson: s.contactPerson,
        whatsappNumber: s.whatsappNumber,
        phone: s.phone,
        notes: s.notes,
        isActive: nextStatus,
      })
      if (!res.success) {
        setSuppliersList((prev) =>
          prev.map((item) =>
            item.id === s.id ? { ...item, isActive: s.isActive } : item
          )
        )
        const msg = res.error || "Failed to update supplier status."
        setBannerError(msg)
        toast.add({ title: "Status update failed", description: msg, type: "error" })
        return
      }
      toast.add({
        title: nextStatus ? "Supplier activated" : "Supplier deactivated",
        description: s.name,
        type: "success",
      })
      router.refresh()
    } catch (err: unknown) {
      setSuppliersList((prev) =>
        prev.map((item) =>
          item.id === s.id ? { ...item, isActive: s.isActive } : item
        )
      )
      const msg =
        err instanceof Error ? err.message : "Failed to update supplier status."
      setBannerError(msg)
      toast.add({ title: "Status update failed", description: msg, type: "error" })
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {bannerError && (
        <Alert
          variant="destructive"
          className="border-status-danger-border bg-status-danger-bg text-status-danger"
        >
          <AlertDescription className="text-xs font-medium text-status-danger">
            {bannerError}
          </AlertDescription>
        </Alert>
      )}

      {/* Search & Actions Header */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="flex max-w-md flex-1 items-center gap-2">
          <InputGroup className="h-9 bg-background">
            <InputGroupAddon align="inline-start">
              <Search className="size-4 text-muted-foreground" aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search suppliers by name, slug, prefix…"
              className="text-xs"
            />
            {searchQuery && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label="Clear supplier search"
                  onClick={() => setSearchQuery("")}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            items={ADAPTER_FILTER_ITEMS}
            value={adapterFilter}
            onValueChange={(v) => {
              if (v !== null) setAdapterFilter(v)
            }}
          >
            <SelectTrigger
              aria-label="Filter by MCP adapter"
              className="data-[size=default]:h-9 min-w-[140px] bg-background text-xs font-medium"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {ADAPTER_FILTER_ITEMS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            items={[
              { value: "all", label: "All Status" },
              { value: "active", label: "Active Only" },
              { value: "inactive", label: "Inactive Only" },
            ]}
            value={statusFilter}
            onValueChange={(v) => {
              if (v !== null) setStatusFilter(v)
            }}
          >
            <SelectTrigger
              aria-label="Filter by status"
              className="data-[size=default]:h-9 min-w-[125px] bg-background text-xs font-medium"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active Only</SelectItem>
                <SelectItem value="inactive">Inactive Only</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Button
            onClick={openAddDialog}
            className="h-9 cursor-pointer gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add Supplier</span>
          </Button>
        </div>
      </div>

      {/* Supplier Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filteredSuppliers.map((s) => {
          const waHref = toWaMeUrl(s.whatsappNumber)
          const registryEntry =
            s.vendorAdapter !== "manual"
              ? VENDOR_BY_ADAPTER[s.vendorAdapter]
              : undefined
          const supplierTier = s.supplierTier ?? registryEntry?.supplierTier
          const seatFulfillmentMode =
            s.seatFulfillmentMode ?? registryEntry?.seatFulfillmentMode
          const requiresPortal2fa =
            s.requiresPortal2fa ?? registryEntry?.requiresPortal2fa ?? false
          const holdPolicySummary =
            s.holdPolicySummary !== undefined
              ? s.holdPolicySummary
              : (registryEntry?.holdPolicySummary ?? null)
          const pkgAutoPublish =
            typeof s.autoPublishPackages === "boolean"
              ? s.autoPublishPackages
              : s.autoPublishNewItems !== false
          const tktAutoPublish =
            typeof s.autoPublishTickets === "boolean"
              ? s.autoPublishTickets
              : s.autoPublishNewItems !== false
          const autoPublishSummary =
            pkgAutoPublish && tktAutoPublish
              ? "Packages & Tickets: Auto-Publish"
              : !pkgAutoPublish && !tktAutoPublish
                ? "Packages & Tickets: Staged"
                : `Packages: ${pkgAutoPublish ? "Auto-Publish" : "Staged"} · Tickets: ${tktAutoPublish ? "Auto-Publish" : "Staged"}`
          const autoPublishToneClass =
            pkgAutoPublish && tktAutoPublish
              ? "text-status-success"
              : !pkgAutoPublish && !tktAutoPublish
                ? "text-status-warning"
                : "text-gold-text"
          const tierLabel =
            supplierTier === "direct"
              ? "Direct"
              : supplierTier === "consolidator"
                ? "Consolidator"
                : supplierTier === "reseller"
                  ? "Reseller"
                  : null
          const tierBadgeClass =
            supplierTier === "direct"
              ? "border-status-success-border bg-status-success-bg text-status-success"
              : supplierTier === "consolidator"
                ? "border-status-info-border bg-status-info-bg text-status-info"
                : "border-border bg-secondary text-muted-foreground"
          const fulfillmentLabel =
            seatFulfillmentMode === "prepaid_unheld"
              ? "Prepaid / Unheld"
              : seatFulfillmentMode === "on_request"
                ? "On-Request"
                : null
          const fulfillmentBadgeClass =
            seatFulfillmentMode === "prepaid_unheld"
              ? "border-status-warning-border bg-status-warning-bg text-status-warning"
              : "border-status-info-border bg-status-info-bg text-status-info"

          return (
            <div
              key={s.id}
              className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-gold-border hover:shadow-sm motion-reduce:transition-none"
            >
              <div>
                {/* Card Header */}
                <div className="flex flex-col gap-2 border-b border-border/60 pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/60 font-mono text-sm font-bold text-gold-text">
                        {s.codePrefix}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-foreground">
                          {s.name}
                        </h3>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          @{s.slug}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleActive(s)}
                      title="Click to toggle active status"
                      className={cn(
                        "shrink-0 cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none",
                        s.isActive
                          ? "border-status-success-border bg-status-success-bg text-status-success hover:bg-status-success-bg/80"
                          : "border-border bg-muted text-muted-foreground hover:bg-muted/80"
                      )}
                    >
                      {s.isActive ? "Active" : "Inactive"}
                    </button>
                  </div>

                  {(tierLabel || fulfillmentLabel || requiresPortal2fa) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tierLabel && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-5 px-1.5 text-[10px] font-semibold",
                            tierBadgeClass
                          )}
                        >
                          {tierLabel}
                        </Badge>
                      )}
                      {fulfillmentLabel && (
                        <Badge
                          variant="outline"
                          title={holdPolicySummary ?? undefined}
                          className={cn(
                            "h-5 px-1.5 text-[10px] font-semibold",
                            fulfillmentBadgeClass
                          )}
                        >
                          {fulfillmentLabel}
                        </Badge>
                      )}
                      {requiresPortal2fa && (
                        <Badge
                          variant="outline"
                          title={
                            holdPolicySummary ??
                            "Portal requires 2FA verification before issuing seats."
                          }
                          className="h-5 gap-1 border-status-warning-border bg-status-warning-bg px-1.5 text-[10px] font-semibold text-status-warning"
                        >
                          <ShieldAlert className="size-2.5" aria-hidden="true" />
                          <span>2FA</span>
                        </Badge>
                      )}
                    </div>
                  )}
                </div>

                {/* Adapter & Markup Rules */}
                <div className="flex flex-col gap-2 py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Adapter:</span>
                    <Badge
                      variant="outline"
                      className="gap-1 text-[11px] font-medium"
                    >
                      <Server
                        className="size-3 text-gold-text"
                        aria-hidden="true"
                      />
                      <span>{ADAPTER_LABELS[s.vendorAdapter]}</span>
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Umrah Markup:</span>
                    <span className="font-mono text-xs font-bold text-gold-text tabular-nums">
                      {s.umrahMarkupMode === "percent"
                        ? `+${s.umrahMarkupValue}%`
                        : `+PKR ${s.umrahMarkupValue.toLocaleString("en-PK")}`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      Ticket Markup:
                    </span>
                    <span className="font-mono text-xs font-bold text-foreground tabular-nums">
                      {s.ticketMarkupMode === "percent"
                        ? `+${s.ticketMarkupValue}%`
                        : `+PKR ${s.ticketMarkupValue.toLocaleString("en-PK")}`}
                    </span>
                  </div>

                  {supportsSupplierCommission(s.vendorAdapter) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {getSupplierCommissionScope(s.vendorAdapter) ===
                        "upsky_commission_tab_only"
                          ? "Pkg Commission (comtype=1):"
                          : "Pkg Commission:"}
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        PKR{" "}
                        <span className="font-mono tabular-nums">
                          {(
                            s.commissionDeductionPkr ??
                            s.upskyCommissionDeductionPkr ??
                            0
                          ).toLocaleString("en-PK")}
                        </span>
                      </span>
                    </div>
                  )}

                  {supportsSupplierTicketCommission(s.vendorAdapter) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        Ticket Commission:
                      </span>
                      <span className="text-right text-[11px] font-semibold text-muted-foreground">
                        Umrah{" "}
                        <span className="font-mono tabular-nums">
                          {(
                            s.ticketUmrahCommissionDeductionPkr ?? 0
                          ).toLocaleString("en-PK")}
                        </span>{" "}
                        · Other{" "}
                        <span className="font-mono tabular-nums">
                          {(
                            s.ticketOtherCommissionDeductionPkr ?? 0
                          ).toLocaleString("en-PK")}
                        </span>
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Auto-Update:</span>
                    <span className="text-[11px] font-semibold text-foreground">
                      {s.autoUpdatePublishedOnSync ? "Enabled" : "Manual Only"}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <span className="shrink-0 text-muted-foreground">
                      New Items:
                    </span>
                    <span
                      className={cn(
                        "text-right text-[11px] font-semibold",
                        autoPublishToneClass
                      )}
                    >
                      {autoPublishSummary}
                    </span>
                  </div>

                  {s.contactPerson && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Contact:</span>
                      <span className="font-medium text-foreground">
                        {s.contactPerson}
                      </span>
                    </div>
                  )}

                  {waHref && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">WhatsApp:</span>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-status-success hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <MessageCircle
                          className="size-3 text-status-success"
                          aria-hidden="true"
                        />
                        <span>{s.whatsappNumber}</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-3">
                <span className="text-[11px] text-muted-foreground">
                  Updated{" "}
                  <span className="font-mono tabular-nums">
                    {new Date(s.updatedAt).toLocaleDateString()}
                  </span>
                </span>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => openEditDialog(s)}
                  className="cursor-pointer gap-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Edit2 className="size-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </Button>
              </div>
            </div>
          )
        })}

        {filteredSuppliers.length === 0 && (
          <Empty className="col-span-full border border-border bg-card py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Coins className="size-5 text-muted-foreground" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>No suppliers found</EmptyTitle>
              <EmptyDescription className="text-xs">
                Try adjusting your search query or add a new wholesale supplier.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>

      {/* Add / Edit Supplier Modal (keyed inner body inside unkeyed Dialog) */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl border border-gold-border bg-card shadow-md sm:max-w-lg">
          <SupplierFormBody
            key={`${editingSupplier?.id ?? "new"}-${dialogSession}`}
            supplier={editingSupplier}
            onCancel={() => setDialogOpen(false)}
            onSaved={() => {
              setDialogOpen(false)
              router.refresh()
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ==========================================
// WHOLESALE BENCHMARKS TAB (SUPER ADMIN ONLY)
// ==========================================

type BenchmarkKindFilter = "all" | VendorCatalogRateKind

const BENCHMARK_KIND_PILLS: Array<{
  value: BenchmarkKindFilter
  label: string
}> = [
  { value: "all", label: "All" },
  { value: "hotel_nightly", label: "Hotel Nightly" },
  { value: "umrah_visa", label: "Umrah Visa" },
  { value: "transport_route", label: "Transport Route" },
]

const BENCHMARKS_PAGE_SIZE = 50

const BENCHMARK_KIND_LABELS: Record<VendorCatalogRateKind, string> = {
  hotel_nightly: "Hotel Nightly",
  umrah_visa: "Umrah Visa",
  transport_route: "Transport Route",
}

function positiveFiniteNumber(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null
  }
  return value
}

function pickLowestPositiveSarFromRatesJson(
  rates: VendorCatalogRatesJson | null | undefined
): number | null {
  if (!rates) return null
  const vals = [
    rates.sharing,
    rates.quint,
    rates.quad,
    rates.triple,
    rates.double,
    rates.room,
    rates.hexa,
  ].filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
  )
  return vals.length > 0 ? Math.min(...vals) : null
}

function formatBenchmarkSlotRate(
  row: WholesaleBenchmarkRecord,
  slot: "primary" | "secondary" | "tertiary"
): { primaryLabel: string; pkrHint: string | null } {
  const rawVal =
    slot === "primary"
      ? row.primaryNetPkr
      : slot === "secondary"
        ? row.secondaryNetPkr
        : row.tertiaryNetPkr
  const currency: "PKR" | "SAR" = row.currency === "SAR" ? "SAR" : "PKR"
  const roe = positiveFiniteNumber(row.roePkrPerSar)

  if (currency === "PKR") {
    if (rawVal === null || !Number.isFinite(rawVal)) {
      return { primaryLabel: "—", pkrHint: null }
    }
    return {
      primaryLabel: `PKR ${Math.round(rawVal).toLocaleString("en-PK")}`,
      pkrHint: null,
    }
  }

  let nativeSar: number | null = null
  const rates = row.ratesJsonb
  if (rates) {
    if (row.rateKind === "hotel_nightly") {
      if (slot === "primary") {
        nativeSar = pickLowestPositiveSarFromRatesJson(rates)
      } else if (slot === "secondary") {
        if (rawVal !== null && Number.isFinite(rawVal) && rawVal > 0 && roe) {
          nativeSar = Math.round(rawVal / roe)
        } else {
          nativeSar =
            positiveFiniteNumber(rates.room) ??
            positiveFiniteNumber(rates.double)
        }
      } else if (rawVal !== null && Number.isFinite(rawVal) && rawVal > 0 && roe) {
        nativeSar = Math.round(rawVal / roe)
      }
    } else if (row.rateKind === "umrah_visa") {
      if (slot === "primary") {
        nativeSar = positiveFiniteNumber(rates.adultNetSar)
      } else if (slot === "secondary") {
        nativeSar = positiveFiniteNumber(rates.childNetSar)
      } else {
        nativeSar = positiveFiniteNumber(rates.infantNetSar)
      }
    } else if (row.rateKind === "transport_route" && slot === "primary") {
      nativeSar = positiveFiniteNumber(rates.netSar)
    }
  }

  if (nativeSar !== null) {
    const pkrEq =
      rawVal !== null && Number.isFinite(rawVal) && rawVal > 0
        ? Math.round(rawVal)
        : roe
          ? Math.round(nativeSar * roe)
          : null
    return {
      primaryLabel: `SAR ${Math.round(nativeSar).toLocaleString("en-PK")}`,
      pkrHint:
        pkrEq !== null ? `≈ PKR ${pkrEq.toLocaleString("en-PK")}` : null,
    }
  }

  if (rawVal === null || !Number.isFinite(rawVal)) {
    return { primaryLabel: "—", pkrHint: null }
  }
  return {
    primaryLabel: `SAR ${Math.round(rawVal).toLocaleString("en-PK")}`,
    pkrHint: roe
      ? `≈ PKR ${Math.round(rawVal * roe).toLocaleString("en-PK")}`
      : null,
  }
}

function formatBenchmarkPktTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return "—"
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

function WholesaleBenchmarksTab({
  benchmarks,
}: {
  benchmarks: WholesaleBenchmarkRecord[]
}) {
  const [kindFilter, setKindFilter] =
    React.useState<BenchmarkKindFilter>("all")
  const [supplierFilter, setSupplierFilter] = React.useState<string>("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [currentPage, setCurrentPage] = React.useState(1)

  const supplierOptions = React.useMemo(() => {
    const map = new Map<string, { id: string; label: string }>()
    for (const row of benchmarks) {
      if (!map.has(row.supplierId)) {
        map.set(row.supplierId, {
          id: row.supplierId,
          label: `${row.supplierName} (${row.supplierCodePrefix})`,
        })
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.label.localeCompare(b.label)
    )
  }, [benchmarks])

  const kindCounts = React.useMemo(() => {
    const counts: Record<BenchmarkKindFilter, number> = {
      all: benchmarks.length,
      hotel_nightly: 0,
      umrah_visa: 0,
      transport_route: 0,
    }
    for (const row of benchmarks) {
      counts[row.rateKind] += 1
    }
    return counts
  }, [benchmarks])

  const filteredBenchmarks = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return benchmarks.filter((row) => {
      if (kindFilter !== "all" && row.rateKind !== kindFilter) return false
      if (supplierFilter !== "all" && row.supplierId !== supplierFilter) {
        return false
      }
      if (!q) return true
      return (
        row.title.toLowerCase().includes(q) ||
        row.supplierName.toLowerCase().includes(q) ||
        row.supplierCodePrefix.toLowerCase().includes(q) ||
        row.vendorRef.toLowerCase().includes(q) ||
        (row.hotelName ?? "").toLowerCase().includes(q) ||
        (row.city ?? "").toLowerCase().includes(q) ||
        (row.routeOrVehicle ?? "").toLowerCase().includes(q) ||
        (row.mealPlan ?? "").toLowerCase().includes(q)
      )
    })
  }, [benchmarks, kindFilter, supplierFilter, searchQuery])

  const totalPages = Math.max(
    1,
    Math.ceil(filteredBenchmarks.length / BENCHMARKS_PAGE_SIZE)
  )
  const safePage = Math.min(currentPage, totalPages)
  const pageStartIdx = (safePage - 1) * BENCHMARKS_PAGE_SIZE
  const paginatedBenchmarks = filteredBenchmarks.slice(
    pageStartIdx,
    pageStartIdx + BENCHMARKS_PAGE_SIZE
  )
  const showingFrom = filteredBenchmarks.length === 0 ? 0 : pageStartIdx + 1
  const showingTo = Math.min(
    pageStartIdx + BENCHMARKS_PAGE_SIZE,
    filteredBenchmarks.length
  )

  return (
    <div className="flex flex-col gap-4">
      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter wholesale benchmarks by category"
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-secondary/70 p-1"
          >
            {BENCHMARK_KIND_PILLS.map((pill) => {
              const active = kindFilter === pill.value
              return (
                <Button
                  key={pill.value}
                  type="button"
                  size="xs"
                  variant={active ? "default" : "ghost"}
                  aria-pressed={active}
                  onClick={() => {
                    setKindFilter(pill.value)
                    setCurrentPage(1)
                  }}
                  className={cn(
                    "h-7 cursor-pointer gap-1.5 px-2.5 text-xs font-semibold",
                    active
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-foreground hover:bg-background/80"
                  )}
                >
                  <span>{pill.label}</span>
                  <span
                    className={cn(
                      "font-mono text-[10px] tabular-nums",
                      active ? "text-gold" : "text-muted-foreground"
                    )}
                  >
                    {kindCounts[pill.value]}
                  </span>
                </Button>
              )
            })}
          </div>

          {supplierOptions.length > 0 && (
            <NativeSelect
              aria-label="Filter wholesale benchmarks by supplier"
              value={supplierFilter}
              onChange={(e) => {
                setSupplierFilter(e.target.value)
                setCurrentPage(1)
              }}
              className="w-52 [&_select]:h-9 [&_select]:cursor-pointer [&_select]:bg-background [&_select]:text-xs [&_select]:font-medium"
            >
              <NativeSelectOption value="all">
                All Suppliers
              </NativeSelectOption>
              {supplierOptions.map((opt) => (
                <NativeSelectOption key={opt.id} value={opt.id}>
                  {opt.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </div>

        <InputGroup className="h-9 w-full bg-background lg:w-72">
          <InputGroupAddon align="inline-start">
            <Search
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search wholesale benchmarks"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setCurrentPage(1)
            }}
            placeholder="Search hotel, route, supplier, ref…"
            className="text-xs"
          />
          {searchQuery && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                aria-label="Clear wholesale benchmarks search"
                onClick={() => {
                  setSearchQuery("")
                  setCurrentPage(1)
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      </div>

      {/* Table */}
      {filteredBenchmarks.length === 0 ? (
        <Empty className="border border-dashed border-border bg-card p-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TrendingUp
                className="size-5 text-muted-foreground"
                aria-hidden="true"
              />
            </EmptyMedia>
            <EmptyTitle className="text-sm font-semibold text-foreground">
              No wholesale benchmark rates found
            </EmptyTitle>
            <EmptyDescription className="text-xs">
              Synced vendor nightly hotel, Umrah visa, and transport route
              wholesale benchmarks will appear here once ingested.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
            <span>
              Showing{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {showingFrom.toLocaleString("en-PK")}
              </strong>{" "}
              to{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {showingTo.toLocaleString("en-PK")}
              </strong>{" "}
              of{" "}
              <strong className="font-mono text-foreground tabular-nums">
                {filteredBenchmarks.length.toLocaleString("en-PK")}
              </strong>{" "}
              filtered benchmark rate(s) (
              <span className="font-mono tabular-nums">
                {benchmarks.length.toLocaleString("en-PK")}
              </span>{" "}
              loaded)
            </span>
            <span>
              Strictly internal net SAR/PKR references. Never exposed to Staff
              or public pages.
            </span>
          </div>

          <div
            tabIndex={0}
            className="overflow-x-auto rounded-xl border border-border bg-card shadow-2xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Table className="min-w-[920px] text-xs">
              <TableHeader>
                <TableRow className="bg-secondary/50 text-[11px] font-semibold text-muted-foreground hover:bg-secondary/50">
                  <TableHead className="px-3 py-2.5">Supplier</TableHead>
                  <TableHead className="px-3 py-2.5">Category</TableHead>
                  <TableHead className="px-3 py-2.5">Title &amp; Ref</TableHead>
                  <TableHead className="px-3 py-2.5">City / Route</TableHead>
                  <TableHead className="px-3 py-2.5 text-right">
                    Primary Net
                  </TableHead>
                  <TableHead className="px-3 py-2.5 text-right">
                    Secondary Net
                  </TableHead>
                  <TableHead className="px-3 py-2.5 text-right">
                    Tertiary Net
                  </TableHead>
                  <TableHead className="px-3 py-2.5 text-center">
                    Transport
                  </TableHead>
                  <TableHead className="px-3 py-2.5">Last Synced</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedBenchmarks.map((row) => {
                  const cityOrRoute =
                    row.routeOrVehicle ||
                    (row.city
                      ? row.city.charAt(0).toUpperCase() + row.city.slice(1)
                      : row.hotelCity
                        ? row.hotelCity.charAt(0).toUpperCase() +
                          row.hotelCity.slice(1)
                        : "—")
                  const primaryRate = formatBenchmarkSlotRate(row, "primary")
                  const secondaryRate = formatBenchmarkSlotRate(
                    row,
                    "secondary"
                  )
                  const tertiaryRate = formatBenchmarkSlotRate(row, "tertiary")
                  const currencyLabel = row.currency === "SAR" ? "SAR" : "PKR"
                  const validityRange =
                    row.validFrom || row.validUntil
                      ? `${row.validFrom ?? "Open"} → ${row.validUntil ?? "Open"}`
                      : null

                  return (
                    <TableRow key={row.id}>
                      <TableCell className="max-w-[180px] whitespace-normal break-words px-3 py-2.5 align-top">
                        <div className="flex flex-col gap-0.5">
                          <Badge className="w-fit bg-primary font-mono text-[10px] font-bold text-primary-foreground">
                            {row.supplierCodePrefix}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground">
                            {row.supplierName}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-2.5 align-top">
                        <div className="flex flex-col gap-1">
                          <Badge
                            variant="outline"
                            className={cn(
                              "w-fit whitespace-nowrap text-[10px] font-semibold",
                              row.rateKind === "hotel_nightly"
                                ? "border-gold-border bg-accent/40 text-gold-text"
                                : row.rateKind === "umrah_visa"
                                  ? "border-status-info-border bg-status-info-bg text-status-info"
                                  : "border-border bg-secondary text-foreground"
                            )}
                          >
                            {BENCHMARK_KIND_LABELS[row.rateKind]}
                          </Badge>
                          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                            {currencyLabel}
                            {currencyLabel === "SAR" &&
                            typeof row.roePkrPerSar === "number" &&
                            row.roePkrPerSar > 0
                              ? ` · ROE ${row.roePkrPerSar}`
                              : ""}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[300px] whitespace-normal break-words px-3 py-2.5 align-top">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-foreground">
                            {row.title}
                          </span>
                          {row.hotelName && (
                            <span className="text-[11px] text-muted-foreground">
                              Linked hotel: {row.hotelName}
                            </span>
                          )}
                          {(row.mealPlan || validityRange) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] text-muted-foreground">
                              {row.mealPlan && (
                                <span className="rounded bg-secondary px-1.5 py-0.5 font-medium text-foreground">
                                  {row.mealPlan}
                                </span>
                              )}
                              {validityRange && (
                                <span className="font-mono tabular-nums">
                                  {validityRange}
                                </span>
                              )}
                            </div>
                          )}
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {row.vendorRef}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[200px] whitespace-normal break-words px-3 py-2.5 align-top text-foreground">
                        {cityOrRoute}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-right align-top font-mono font-semibold text-primary tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span>{primaryRate.primaryLabel}</span>
                          {primaryRate.pkrHint && (
                            <span className="text-[10px] font-normal text-muted-foreground">
                              {primaryRate.pkrHint}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-right align-top font-mono text-foreground tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span>{secondaryRate.primaryLabel}</span>
                          {secondaryRate.pkrHint && (
                            <span className="text-[10px] font-normal text-muted-foreground">
                              {secondaryRate.pkrHint}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-right align-top font-mono text-foreground tabular-nums">
                        <div className="flex flex-col items-end gap-0.5">
                          <span>{tertiaryRate.primaryLabel}</span>
                          {tertiaryRate.pkrHint && (
                            <span className="text-[10px] font-normal text-muted-foreground">
                              {tertiaryRate.pkrHint}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-2.5 text-center align-top">
                        {row.includesTransport === null ? (
                          <span className="text-muted-foreground">N/A</span>
                        ) : row.includesTransport ? (
                          <Badge
                            variant="outline"
                            className="border-status-success-border bg-status-success-bg text-[10px] font-semibold text-status-success"
                          >
                            Included
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-border bg-secondary text-[10px] font-medium text-muted-foreground"
                          >
                            Excluded
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="px-3 py-2.5 align-top whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatBenchmarkPktTime(row.lastSyncedAt)}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
              <span>
                Page{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  {safePage}
                </strong>{" "}
                of{" "}
                <strong className="font-mono text-foreground tabular-nums">
                  {totalPages}
                </strong>
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="cursor-pointer gap-1 text-xs active:scale-[0.99] disabled:opacity-50"
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="cursor-pointer gap-1 text-xs active:scale-[0.99] disabled:opacity-50"
                >
                  <span>Next</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
