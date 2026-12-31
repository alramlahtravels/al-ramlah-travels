// covers: AC-1, AC-2, AC-3
import "../setup/hermetic-env"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { compactVendorPackagePayloadForStorage } from "@/lib/domain/vendor-sync-compact"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
} from "@/lib/umrah/flight-matrix-engine"
import {
  buildCanonicalFlightClusterMap,
  buildNormalizedCanonicalFlightKey,
  compareVendorCandidatesForTier,
  resolveWholeRoomMultipleValidation,
  type PublicFlightHotelStayLegDto,
  type VendorCandidateOffer,
} from "@/lib/umrah/vendor-winner-comparator"

interface MockSupplierRow {
  id: string
  name: string
  slug: string
  codePrefix: string
  vendorAdapter: "jinnah_mcp" | "upsky_mcp" | "saer_mcp" | "tfc_mcp" | "rahimia_mcp"
  supplierTier: "direct" | "consolidator" | "reseller"
  priorityRank: number
  umrahMarkupMode: "fixed_pkr" | "percent"
  umrahMarkupValue: number
  ticketMarkupMode: "fixed_pkr" | "percent"
  ticketMarkupValue: number
  commissionDeductionPkr: number
  autoUpdatePublishedOnSync: boolean
  isActive: boolean
}

interface MockHotelRow {
  id: string
  name: string
  city: "makkah" | "madinah"
  canonicalKey: string
  starRating: number | null
  distanceMeters: number | null
  distanceLabel: string
  accessType: "walking" | "shuttle"
  locationNotes: string | null
  imageUrl: string | null
  galleryUrls: string[]
  googleMapsUrl: string | null
  latitude: number | null
  longitude: number | null
  isVerified: boolean
  isActive: boolean
  sortOrder: number
  updatedAt: Date
}

interface MockPackageRow {
  id: string
  slug: string
  title: string
  tier: "vip_5star" | "gold" | "silver" | "bronze" | "economy"
  packageMode: "with_flight" | "land_only"
  durationDays: number
  makkahNights: number
  madinahNights: number
  airlineId: string | null
  makkahHotelId: string | null
  madinahHotelId: string | null
  makkahHotelNameSnapshot: string | null
  makkahDistanceMeters: number | null
  makkahStars: number | null
  makkahIsShuttle: boolean
  madinahHotelNameSnapshot: string | null
  madinahDistanceMeters: number | null
  madinahStars: number | null
  madinahIsShuttle: boolean
  makkahOrSimilar: boolean
  madinahOrSimilar: boolean
  stayLegsJson: PublicFlightHotelStayLegDto[] | null
  roomOccupancyRulesJson: {
    doubleMultiple: number
    tripleMultiple: number
    quadMultiple: number
    quintMultiple: number
  } | null
  inFlightMealIncluded: boolean | null
  includesVisa: boolean
  includesTransport: boolean
  includesZiyarat: boolean
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  sharingPricePkr: number
  quintPricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  isFeatured: boolean
  isActive: boolean
  isCuratedInStudio: boolean
  hasCustomMarkup: boolean
  visibilityMode: "live" | "backup_standby"
  sortOrder: number
  supplierId: string | null
  vendorExternalRef: string | null
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  markupMode: "fixed_pkr" | "percent" | null
  markupValue: number | null
  giftedInclusions: string[]
  highlights: string[]
  multiHotelOptions: unknown[]
  lastSyncedAt: Date | null
  updatedAt: Date
  flightGroupIdOverride?: string
}

interface MockDepartureRow {
  id: string
  packageId: string
  batchCode: string
  departureCityId: string
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  quadPriceOverridePkr: number | null
  triplePriceOverridePkr: number | null
  doublePriceOverridePkr: number | null
  sharingPriceOverridePkr: number | null
  quintPriceOverridePkr: number | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
  outboundBaggageKg: number | null
  returnBaggageKg: number | null
  canonicalFlightKey: string | null
  vendorExternalRef: string | null
  lastSyncedAt: Date | null
  updatedAt: Date
  flightGroupIdOverride?: string
}

interface MockSyncItemRow {
  id: string
  supplierId: string
  itemKind: "umrah_package" | "group_ticket"
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  status: "staged" | "published" | "dismissed" | "removed_upstream"
  publishedPackageId: string | null
  publishedDepartureId: string | null
  publishedTicketId: string | null
  payloadJson: Record<string, unknown>
  lastSyncedAt: Date
}

interface MockGroupTicketRow {
  id: string
  slug: string
  ticketCode: string
  category: "umrah" | "hajj" | "general"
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
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  updatedAt: Date
  supplierId: string | null
  visibilityMode: "live" | "backup_standby"
}

const mockState = vi.hoisted(() => ({
  suppliers: [] as MockSupplierRow[],
  airlines: [] as Array<{
    id: string
    name: string
    iataCode: string
    logoUrl: string | null
    isDirectAvailable: boolean
    isConnectingAvailable: boolean
  }>,
  cities: [] as Array<{
    id: string
    cityName: string
    airportCode: string
    airportName?: string
    isActive: boolean
  }>,
  hotels: [] as MockHotelRow[],
  packages: [] as MockPackageRow[],
  departures: [] as MockDepartureRow[],
  groupTickets: [] as MockGroupTicketRow[],
  syncRows: [] as MockSyncItemRow[],
  insertedApplications: [] as Array<Record<string, unknown>>,
  interceptPublicBooking: null as
    | ((input: unknown) => Promise<unknown>)
    | null,
  capturedMutationFn: null as ((values: unknown) => Promise<unknown>) | null,
  redirectHandler: null as
    | ((
        table: unknown,
        selectShape: Record<string, unknown> | undefined,
        whereInfo: { sqlText: string; params: unknown[]; strings: string[] }
      ) => unknown[] | undefined)
    | null,
}))

const pgDialect = new PgDialect()

function inspectWhereParams(whereExpr: unknown): {
  sqlText: string
  params: unknown[]
  strings: string[]
} {
  if (!whereExpr) {
    return { sqlText: "", params: [], strings: [] }
  }
  try {
    const query = pgDialect.sqlToQuery(whereExpr as SQL)
    return {
      sqlText: query.sql,
      params: query.params,
      strings: query.params.filter((p): p is string => typeof p === "string"),
    }
  } catch {
    return { sqlText: "", params: [], strings: [] }
  }
}

vi.mock("next/cache", async () => {
  const actual =
    await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
    unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  }
})

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}))

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:307:${url}`)
  },
  permanentRedirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:308:${url}`)
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

vi.mock("@/lib/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit")>()
  return {
    ...actual,
    enforceRateLimit: vi.fn(async () => ({ allowed: true, remaining: 10 })),
    extractClientIp: vi.fn(() => "127.0.0.1"),
  }
})

vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual<
    typeof import("@tanstack/react-query")
  >("@tanstack/react-query")
  return {
    ...actual,
    useMutation: (options: {
      mutationFn?: (values: unknown) => Promise<unknown>
    }) => {
      if (typeof options?.mutationFn === "function") {
        mockState.capturedMutationFn = options.mutationFn
      }
      return {
        mutate: vi.fn(),
        mutateAsync: options?.mutationFn ?? vi.fn(),
        isPending: false,
        isError: false,
        isSuccess: false,
        error: null,
        data: undefined,
        reset: vi.fn(),
      }
    },
  }
})

vi.mock("@/app/actions/public-booking", async () => {
  const actual = await vi.importActual<
    typeof import("@/app/actions/public-booking")
  >("@/app/actions/public-booking")
  return {
    ...actual,
    createInstantCatalogBookingAction: (input: unknown) => {
      if (mockState.interceptPublicBooking) {
        return mockState.interceptPublicBooking(input)
      }
      return actual.createInstantCatalogBookingAction(input)
    },
  }
})

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({
    open,
    children,
  }: {
    open?: boolean
    children?: React.ReactNode
  }) =>
    React.createElement(
      "div",
      { "data-mock-dialog-open": String(Boolean(open)) },
      open ? children : null
    ),
  DialogTrigger: ({ render }: { render?: React.ReactElement }) =>
    render ?? null,
  DialogContent: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("div", { className }, children),
  DialogHeader: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("div", { className }, children),
  DialogTitle: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("h2", { className }, children),
  DialogDescription: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("p", { className }, children),
  DialogFooter: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("div", { className }, children),
  DialogClose: ({
    render,
    children,
  }: {
    render?: React.ReactElement
    children?: React.ReactNode
  }) =>
    render
      ? React.cloneElement(render, {}, children)
      : (children ?? null),
}))

vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({
    open,
    children,
  }: {
    open?: boolean
    children?: React.ReactNode
  }) =>
    React.createElement(
      "div",
      { "data-mock-sheet-open": String(Boolean(open)) },
      // Always render children so SSR tests can inspect QuickHotelQuoteDrawer's pre-submit form & wa.me CTA
      children
    ),
  SheetTrigger: ({
    render,
    children,
  }: {
    render?: React.ReactElement
    children?: React.ReactNode
  }) =>
    render
      ? children !== undefined
        ? React.cloneElement(render, {}, children)
        : render
      : (children ?? null),
  SheetClose: ({
    render,
    children,
  }: {
    render?: React.ReactElement
    children?: React.ReactNode
  }) =>
    render
      ? children !== undefined
        ? React.cloneElement(render, {}, children)
        : render
      : (children ?? null),
  SheetContent: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("div", { className }, children),
  SheetHeader: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("div", { className }, children),
  SheetTitle: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("h2", { className }, children),
  SheetDescription: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("p", { className }, children),
}))

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  function resolveTableRows(
    table: unknown,
    whereExpr: unknown,
    limitCount: number | null,
    selectShape?: Record<string, unknown>
  ): unknown[] {
    const whereInfo = inspectWhereParams(whereExpr)
    if (mockState.redirectHandler) {
      const override = mockState.redirectHandler(table, selectShape, whereInfo)
      if (override !== undefined) {
        return limitCount !== null ? override.slice(0, limitCount) : override
      }
    }

    const { sqlText, params, strings } = whereInfo

    function getParamAfter(pattern: RegExp): unknown {
      const m = pattern.exec(sqlText)
      if (!m || !m[1]) return undefined
      const idx = Number(m[1]) - 1
      return idx >= 0 && idx < params.length ? params[idx] : undefined
    }

    if (table === mockedSchema.suppliers) {
      let rows = [...mockState.suppliers]
      const singleId = getParamAfter(/"suppliers"\."id" = \$(\d+)/)
      if (typeof singleId === "string") {
        rows = rows.filter((s) => s.id === singleId)
      } else if (
        sqlText.includes('"suppliers"."id" in') &&
        strings.length > 0
      ) {
        const wantedIds = new Set(strings)
        rows = rows.filter((s) => wantedIds.has(s.id))
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }
    if (table === mockedSchema.airlines) {
      let rows = [...mockState.airlines]
      const singleId = getParamAfter(/"airlines"\."id" = \$(\d+)/)
      if (typeof singleId === "string") {
        rows = rows.filter((a) => a.id === singleId)
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }
    if (table === mockedSchema.departureCities) {
      let rows = [...mockState.cities]
      const singleId = getParamAfter(/"departure_cities"\."id" = \$(\d+)/)
      if (typeof singleId === "string") {
        rows = rows.filter((c) => c.id === singleId)
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }
    if (table === mockedSchema.hotels) {
      let rows = [...mockState.hotels]
      const singleId = getParamAfter(/"hotels"\."id" = \$(\d+)/)
      if (typeof singleId === "string") {
        rows = rows.filter((h) => h.id === singleId)
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }
    if (table === mockedSchema.hotelAliases) {
      return []
    }
    if (table === mockedSchema.agencySettings) {
      return [
        {
          id: "00000000-0000-4000-8000-000000000001",
          primaryWhatsapp: "923274029701",
          secondaryPhone: "923274029701",
          inventoryRevision: 1,
        },
      ]
    }
    if (table === mockedSchema.groupTickets) {
      let rows = [...mockState.groupTickets]
      if (sqlText.includes('"is_active" = true')) {
        rows = rows.filter((t) => t.isActive)
      }
      if (sqlText.includes('"status" <>')) {
        const closedParam = getParamAfter(
          /"group_tickets"\."status" <> \$(\d+)/
        )
        if (typeof closedParam === "string") {
          rows = rows.filter((t) => t.status !== closedParam)
        }
      }
      const gteDate = getParamAfter(
        /"group_tickets"\."outbound_date" >= \$(\d+)/
      )
      if (typeof gteDate === "string") {
        rows = rows.filter((t) => t.outboundDate >= gteDate)
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }
    if (table === schema.umrahPackageOptions) {
      let rows = [...mockState.packages]
      if (sqlText.includes('"is_published" = true')) {
        rows = rows.filter((p) => p.isActive)
      }
      const singleId = getParamAfter(/"umrah_package_options"\."id" = \$(\d+)/)
      const singleSlug = getParamAfter(/"umrah_package_options"\."slug" = \$(\d+)/)
      const singleFgId = getParamAfter(
        /"umrah_package_options"\."flight_group_id" = \$(\d+)/
      )
      const fgInMatch =
        /"umrah_package_options"\."flight_group_id" in \(([^)]+)\)/.exec(
          sqlText
        )
      const wantedFgIds = fgInMatch
        ? new Set(
            Array.from(fgInMatch[1]!.matchAll(/\$(\d+)/g))
              .map((m) => params[Number(m[1]) - 1])
              .filter((v): v is string => typeof v === "string")
              .map((s) => s.toLowerCase())
          )
        : null
      const excludedId = getParamAfter(
        /"umrah_package_options"\."id" <> \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((p) => p.id === singleId)
      } else if (typeof singleSlug === "string") {
        rows = rows.filter(
          (p) => p.slug.toLowerCase() === singleSlug.toLowerCase()
        )
      } else if (
        sqlText.includes('"umrah_package_options"."id" in') &&
        strings.length > 0
      ) {
        const wanted = new Set(strings.map((s) => s.toLowerCase()))
        rows = rows.filter((p) => wanted.has(p.id.toLowerCase()))
      }
      if (typeof singleFgId === "string") {
        rows = rows.filter((p) => {
          const dep = mockState.departures.find((d) => d.packageId === p.id)
          const fgId = p.flightGroupIdOverride ?? dep?.id ?? `fg-${p.id}`
          return fgId === singleFgId
        })
      } else if (wantedFgIds && wantedFgIds.size > 0) {
        rows = rows.filter((p) => {
          const dep = mockState.departures.find((d) => d.packageId === p.id)
          const fgId = (p.flightGroupIdOverride ?? dep?.id ?? `fg-${p.id}`).toLowerCase()
          return wantedFgIds.has(fgId)
        })
      }
      if (typeof excludedId === "string") {
        rows = rows.filter((p) => p.id !== excludedId)
      }

      // Joined redirect query (selectCanonicalIndexablePackages / sibling lookup)
      if (
        selectShape &&
        "slug" in selectShape &&
        "packageId" in selectShape
      ) {
        const gteDepDate = getParamAfter(
          /"umrah_flight_groups"\."departure_date" >= \$(\d+)/
        )
        const requireOpen = sqlText.includes('"umrah_flight_groups"."status" in')
        const requirePositiveSeats = sqlText.includes(
          '"umrah_flight_groups"."total_seats" - "umrah_flight_groups"."booked_seats"'
        )
        const likePattern = getParamAfter(
          /"umrah_flight_groups"\."canonical_flight_key" like \$(\d+)/
        )
        const inKeysMatch =
          /"umrah_flight_groups"\."canonical_flight_key" in \(([^)]+)\)/.exec(
            sqlText
          )
        const exactKeySet = inKeysMatch
          ? new Set(
              Array.from(inKeysMatch[1]!.matchAll(/\$(\d+)/g))
                .map((m) => params[Number(m[1]) - 1])
                .filter((v): v is string => typeof v === "string")
            )
          : null

        const joined = rows
          .map((pkg) => {
            const dep = mockState.departures.find((d) => d.packageId === pkg.id)
            return dep ? { pkg, dep } : null
          })
          .filter(
            (pair): pair is { pkg: MockPackageRow; dep: MockDepartureRow } =>
              Boolean(pair)
          )
          .filter(({ pkg, dep }) => {
            if (!pkg.isActive) return false
            if (
              requireOpen &&
              dep.status !== "open" &&
              dep.status !== "filling_fast"
            ) {
              return false
            }
            if (typeof gteDepDate === "string" && dep.departureDate < gteDepDate) {
              return false
            }
            if (requirePositiveSeats && dep.totalSeats - dep.bookedSeats <= 0) {
              return false
            }
            if (exactKeySet) {
              return Boolean(
                dep.canonicalFlightKey &&
                  exactKeySet.has(dep.canonicalFlightKey)
              )
            }
            if (typeof likePattern === "string") {
              const regex = new RegExp(
                `^${likePattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`
              )
              return Boolean(
                dep.canonicalFlightKey && regex.test(dep.canonicalFlightKey)
              )
            }
            return true
          })
          .map(({ pkg, dep }) => ({
            packageId: pkg.id,
            slug: pkg.slug,
            canonicalFlightKey: dep.canonicalFlightKey,
            status: dep.status,
            departureDate: dep.departureDate,
            totalSeats: dep.totalSeats,
            bookedSeats: dep.bookedSeats,
          }))
        return limitCount !== null ? joined.slice(0, limitCount) : joined
      }

      // Joined single-package lookup in resolveInactiveUmrahPackageRedirectBySlug
      if (
        selectShape &&
        "canonicalFlightKey" in selectShape &&
        "slug" in selectShape
      ) {
        const mapped = rows.map((pkg) => {
          const dep = mockState.departures.find((d) => d.packageId === pkg.id)
          const city = dep
            ? mockState.cities.find((c) => c.id === dep.departureCityId)
            : null
          return {
            id: pkg.id,
            slug: pkg.slug,
            supplierId: pkg.supplierId,
            isPublished: pkg.isActive,
            archivedAt: null,
            expiredRedirectSlug: null,
            flightGroupId: dep?.id ?? `fg-${pkg.id}`,
            packageMode: pkg.packageMode,
            durationDays: pkg.durationDays,
            totalMakkahNights: pkg.makkahNights,
            totalMadinahNights: pkg.madinahNights,
            airportCode: city?.airportCode ?? null,
            canonicalFlightKey: dep?.canonicalFlightKey ?? null,
            status: dep?.status ?? "closed",
            departureDate: dep?.departureDate ?? null,
            totalSeats: dep?.totalSeats ?? 0,
            bookedSeats: dep?.bookedSeats ?? 0,
            localUnconfirmedHolds: 0,
            fgArchivedAt: null,
          }
        })
        return limitCount !== null ? mapped.slice(0, limitCount) : mapped
      }

      // Convert MockPackageRow -> V2 umrahPackageOptions shape
      const v2Opts = rows.map((pkg) => {
        const dep = mockState.departures.find((d) => d.packageId === pkg.id)
        const positives = [
          pkg.sharingPricePkr,
          pkg.quintPricePkr,
          pkg.quadPricePkr,
          pkg.triplePricePkr,
          pkg.doublePricePkr,
        ].filter((v) => v >= 5000)
        return {
          id: pkg.id,
          flightGroupId: pkg.flightGroupIdOverride ?? dep?.id ?? `fg-${pkg.id}`,
          slug: pkg.slug,
          optionCode: `OPT-${pkg.id.slice(-8).toUpperCase()}`,
          title: pkg.title,
          tier: pkg.tier,
          supplierId: pkg.supplierId,
          vendorExternalRef: pkg.vendorExternalRef,
          rawOptionRef: pkg.vendorExternalRef,
          upstreamSource: null,
          priceBasis: "b2b_net",
          visibilityMode: pkg.visibilityMode,
          commissionDeductionPkr: 0,
          totalMakkahNights: pkg.makkahNights,
          totalMadinahNights: pkg.madinahNights,
          hotelMealPlan: "room_only",
          includesVisa: pkg.includesVisa,
          includesTransport: pkg.includesTransport,
          includesZiyarat: pkg.includesZiyarat,
          giftedInclusions: pkg.giftedInclusions,
          roomOccupancyRulesJson: pkg.roomOccupancyRulesJson,
          isLeadOption: true,
          isFeatured: pkg.isFeatured,
          isPublished: pkg.isActive,
          seoIndexable: pkg.isCuratedInStudio,
          sharingPkr: pkg.sharingPricePkr > 0 ? pkg.sharingPricePkr : null,
          quintPkr: pkg.quintPricePkr > 0 ? pkg.quintPricePkr : null,
          quadPkr: pkg.quadPricePkr > 0 ? pkg.quadPricePkr : null,
          triplePkr: pkg.triplePricePkr > 0 ? pkg.triplePricePkr : null,
          doublePkr: pkg.doublePricePkr > 0 ? pkg.doublePricePkr : null,
          cwbPkr:
            pkg.childWithoutBedPricePkr > 0 ? pkg.childWithoutBedPricePkr : null,
          infantPkr: pkg.infantPricePkr > 0 ? pkg.infantPricePkr : null,
          leadPricePkr: positives.length > 0 ? Math.min(...positives) : null,
          netSharingPkr: pkg.netSharingPkr,
          netQuintPkr: pkg.netQuintPkr,
          netQuadPkr: pkg.netQuadPkr,
          netTriplePkr: pkg.netTriplePkr,
          netDoublePkr: pkg.netDoublePkr,
          netCwbPkr: pkg.netChildWithoutBedPkr,
          netInfantPkr: pkg.netInfantPkr,
          customMarkupMode: pkg.markupMode,
          customMarkupValue: pkg.markupValue,
          promoDiscountPkr: null,
          promoEndsAt: null,
          lockRetailPrices: false,
          lockCuratedHotels: false,
          archivedAt: null,
          updatedAt: pkg.updatedAt,
        }
      })
      return limitCount !== null ? v2Opts.slice(0, limitCount) : v2Opts
    }
    if (table === mockedSchema.umrahFlightGroups) {
      let rows = [...mockState.departures]
      const singleId = getParamAfter(/"umrah_flight_groups"\."id" = \$(\d+)/)
      if (typeof singleId === "string") {
        rows = rows.filter((d) => d.id === singleId)
      } else if (
        sqlText.includes('"umrah_flight_groups"."id" in') &&
        strings.length > 0
      ) {
        const wanted = new Set(strings.map((s) => s.toLowerCase()))
        rows = rows.filter((d) => wanted.has(d.id.toLowerCase()))
      }
      const v2Fgs = rows.map((dep) => {
        const pkg = mockState.packages.find((p) => p.id === dep.packageId)
        const airline = pkg?.airlineId
          ? mockState.airlines.find((a) => a.id === pkg.airlineId)
          : null
        return {
          id: dep.id,
          batchCode: dep.batchCode,
          supplierId: pkg?.supplierId ?? SUP_JINNAH_ID,
          vendorExternalRef: dep.vendorExternalRef,
          canonicalFlightKey: dep.canonicalFlightKey,
          packageMode: pkg?.packageMode ?? "with_flight",
          visibilityMode: pkg?.visibilityMode ?? "live",
          departureCityId: dep.departureCityId,
          arrivalAirportCode: "JED",
          airlineId: pkg?.airlineId ?? null,
          airlineNameSnapshot: airline?.name ?? "Saudia",
          departureDate: dep.departureDate,
          returnDate: dep.returnDate,
          durationDays: pkg?.durationDays ?? 14,
          outboundFlightNo: dep.outboundFlightNumber,
          outboundDepTime: "02:30",
          outboundArrTime: "06:15",
          outboundArrivesNextDay: false,
          returnFlightNo: dep.returnFlightNumber,
          returnDepTime: "16:15",
          returnArrTime: "23:45",
          returnArrivesNextDay: false,
          isDirect: true,
          stopsCount: 0,
          viaAirportCode: null,
          outboundBaggageKg: dep.outboundBaggageKg,
          returnBaggageKg: dep.returnBaggageKg,
          handCarryKg: null,
          baggageLabel: dep.baggageAllowance,
          inFlightMealIncluded: pkg?.inFlightMealIncluded ?? null,
          totalSeats: dep.totalSeats,
          bookedSeats: dep.bookedSeats,
          localUnconfirmedHolds: 0,
          seatsPlus: false,
          status: dep.status,
          archivedAt: null,
          updatedAt: dep.updatedAt,
        }
      })
      return limitCount !== null ? v2Fgs.slice(0, limitCount) : v2Fgs
    }
    if (table === mockedSchema.umrahPackageStayLegs) {
      const legs: Array<Record<string, unknown>> = []
      for (const pkg of mockState.packages) {
        if (pkg.stayLegsJson && pkg.stayLegsJson.length > 0) {
          pkg.stayLegsJson.forEach((leg, idx) => {
            legs.push({
              id: `${pkg.id}-leg-${idx + 1}`,
              packageOptionId: pkg.id,
              legOrder: leg.leg ?? idx + 1,
              city: leg.city,
              hotelId:
                leg.city === "makkah"
                  ? pkg.makkahHotelId
                  : pkg.madinahHotelId,
              hotelNameSnapshot: leg.hotelName,
              starsSnapshot: leg.stars ?? null,
              distanceMetersSnapshot: leg.distanceMeters ?? null,
              isShuttle: Boolean(leg.isShuttle),
              propertyGuarantee: leg.orSimilar ? "or_similar_pool" : "exact",
              nights: leg.nights,
            })
          })
        } else {
          if (pkg.makkahHotelNameSnapshot) {
            legs.push({
              id: `${pkg.id}-leg-1`,
              packageOptionId: pkg.id,
              legOrder: 1,
              city: "makkah",
              hotelId: pkg.makkahHotelId,
              hotelNameSnapshot: pkg.makkahHotelNameSnapshot,
              starsSnapshot: pkg.makkahStars,
              distanceMetersSnapshot: pkg.makkahDistanceMeters,
              isShuttle: pkg.makkahIsShuttle,
              propertyGuarantee: pkg.makkahOrSimilar ? "or_similar_pool" : "exact",
              nights: pkg.makkahNights,
            })
          }
          if (pkg.madinahHotelNameSnapshot) {
            legs.push({
              id: `${pkg.id}-leg-2`,
              packageOptionId: pkg.id,
              legOrder: 2,
              city: "madinah",
              hotelId: pkg.madinahHotelId,
              hotelNameSnapshot: pkg.madinahHotelNameSnapshot,
              starsSnapshot: pkg.madinahStars,
              distanceMetersSnapshot: pkg.madinahDistanceMeters,
              isShuttle: pkg.madinahIsShuttle,
              propertyGuarantee: pkg.madinahOrSimilar ? "or_similar_pool" : "exact",
              nights: pkg.madinahNights,
            })
          }
        }
      }
      const inMatch =
        /"umrah_package_stay_legs"\."package_option_id" in \(([^)]+)\)/.exec(
          sqlText
        )
      if (inMatch && inMatch[1]) {
        const wanted = new Set(
          Array.from(inMatch[1].matchAll(/\$(\d+)/g))
            .map((m) => params[Number(m[1]) - 1])
            .filter((v): v is string => typeof v === "string")
        )
        return legs.filter((l) => wanted.has(String(l.packageOptionId)))
      }
      const eqOpt = getParamAfter(
        /"umrah_package_stay_legs"\."package_option_id" = \$(\d+)/
      )
      if (typeof eqOpt === "string") {
        return legs.filter((l) => l.packageOptionId === eqOpt)
      }
      return legs
    }
    if (table === mockedSchema.vendorSyncItems) {
      let rows = [...mockState.syncRows]
      if (
        (sqlText.includes('"published_package_id" in') ||
          sqlText.includes('"published_package_id" =')) &&
        strings.length > 0
      ) {
        const pkgSet = new Set(strings)
        rows = rows.filter(
          (r) => r.publishedPackageId && pkgSet.has(r.publishedPackageId)
        )
      }
      if (sqlText.includes('"status" =')) {
        const statusParam = strings.find((s) =>
          ["staged", "published", "dismissed", "removed_upstream"].includes(s)
        )
        if (statusParam) {
          rows = rows.filter((r) => r.status === statusParam)
        }
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }
    if (table === mockedSchema.applications) {
      return []
    }
    return []
  }

  function createSelectChain(
    table: unknown,
    selectShape?: Record<string, unknown>
  ) {
    let whereExpr: unknown = undefined
    let limitCount: number | null = null

    const chain = {
      where: (expr: unknown) => {
        whereExpr = expr
        return chain
      },
      orderBy: () => chain,
      limit: (n: number) => {
        limitCount = n
        return chain
      },
      offset: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      groupBy: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) =>
        Promise.resolve(
          resolveTableRows(table, whereExpr, limitCount, selectShape)
        ).then(onfulfilled, onrejected),
    }
    return chain
  }

  function createInsertChain(table: unknown) {
    return {
      values: (rawValues: Record<string, unknown> | Array<Record<string, unknown>>) => {
        const rows = Array.isArray(rawValues) ? rawValues : [rawValues]
        const executeInsert = async () => {
          if (table === mockedSchema.applications) {
            return rows.map((row, idx) => {
              const inserted = {
                id: `88888888-0000-4000-8000-00000000000${idx + 1}`,
                ...row,
              }
              mockState.insertedApplications.push(inserted)
              return inserted
            })
          }
          if (table === mockedSchema.applicationTravellers) {
            return rows.map((_, idx) => ({
              id: `99999999-0000-4000-8000-00000000000${idx + 1}`,
            }))
          }
          return []
        }
        return {
          onConflictDoNothing: () => ({
            returning: executeInsert,
            then: <TResult1 = unknown[], TResult2 = never>(
              onfulfilled?:
                | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
                | null,
              onrejected?:
                | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
                | null
            ) => executeInsert().then(onfulfilled, onrejected),
          }),
          returning: executeInsert,
        }
      },
    }
  }

  const fakeDb = {
    select: (shape?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, shape),
    }),
    insert: (table: unknown) => createInsertChain(table),
    query: {
      agencySettings: {
        findFirst: async () => ({
          id: "00000000-0000-4000-8000-000000000001",
          primaryWhatsapp: "923274029701",
          secondaryPhone: "923274029701",
          inventoryRevision: 1,
        }),
      },
      applications: {
        findFirst: async () => null,
      },
    },
  }

  return {
    db: fakeDb,
    withTransaction: async <T,>(fn: (tx: unknown) => Promise<T>) => fn(fakeDb),
  }
})

vi.mock("@/lib/observability/analytics-events", () => ({
  trackPublicEvent: vi.fn(),
}))

import * as schema from "@/db/schema"
import UmrahPackageDetailPage from "@/app/(public)/umrah-packages/[slug]/page"
import { submitGroupBookingApplication } from "@/app/actions/applications"
import { createInstantCatalogBookingAction } from "@/app/actions/public-booking"
import { GroupTicketBookingModal } from "@/components/public/group-ticket-booking-modal"
import { QuickHotelQuoteDrawer } from "@/components/public/quick-hotel-quote-drawer"
import { UmrahOptionBookingDrawer } from "@/components/public/booking/umrah-option-booking-drawer"
import {
  UmrahFlightBoardCard,
  UmrahFlightOptionsMatrix,
  createDefaultUmrahBoardFilters,
} from "@/components/public/umrah/umrah-flight-board"
import { trackPublicEvent } from "@/lib/observability/analytics-events"
import { buildUmrahPackageJsonLd } from "@/lib/seo/json-ld"
import { resolveInactiveUmrahPackageRedirectBySlug } from "@/lib/seo/package-redirects"
import {
  deduplicatePublicGroupTickets,
  getPublicGroupTickets,
} from "@/lib/seo/public-queries"
import {
  getPublicUmrahMatrixSnapshot,
  invalidateFlightMatrixCache,
  queryPublicFlightHotelOptions,
} from "@/lib/umrah/flight-matrix-engine"

const AIRLINE_SV_ID = "10000000-0000-4000-8000-000000000066"
const CITY_LHE_ID = "20000000-0000-4000-8000-000000000066"
const SUP_JINNAH_ID = "30000000-0000-4000-8000-000000000001"
const SUP_UPSKY_ID = "30000000-0000-4000-8000-000000000002"
const HOTEL_SWISS_ID = "40000000-0000-4000-8000-000000000001"
const HOTEL_ANWAR_ID = "40000000-0000-4000-8000-000000000002"
const HOTEL_HILTON_ID = "40000000-0000-4000-8000-000000000003"
const HOTEL_PULLMAN_ID = "40000000-0000-4000-8000-000000000004"

const SPLIT_STAYS_3_LEG: PublicFlightHotelStayLegDto[] = [
  {
    leg: 1,
    city: "makkah",
    hotelName: "Swissotel Makkah",
    stars: 5,
    distanceMeters: 150,
    isShuttle: false,
    orSimilar: true,
    nights: 4,
  },
  {
    leg: 2,
    city: "madinah",
    hotelName: "Anwar Al Madinah Movenpick",
    stars: 5,
    distanceMeters: 120,
    isShuttle: false,
    orSimilar: true,
    nights: 7,
  },
  {
    leg: 3,
    city: "makkah",
    hotelName: "Hilton Suites Jabal Omar",
    stars: 5,
    distanceMeters: 110,
    isShuttle: false,
    orSimilar: false,
    nights: 4,
  },
]

function makeCandidate(
  overrides: Partial<VendorCandidateOffer> & { sourcePackageId: string }
): VendorCandidateOffer {
  return {
    sourceDepartureId: `dep-${overrides.sourcePackageId}`,
    optionCode: `OPT-${overrides.sourcePackageId}`,
    supplierTier: "direct",
    priorityRank: 10,
    visibilityMode: "live",
    departureStatus: "open",
    seatsRemaining: 10,
    netByTier: {
      sharing: 300_000,
      quint: 310_000,
      quad: 320_000,
      triple: 360_000,
      double: 420_000,
    },
    retailByTier: {
      sharing: 320_000,
      quint: 330_000,
      quad: 340_000,
      triple: 380_000,
      double: 440_000,
    },
    isCurated: false,
    distanceMeters: 250,
    ...overrides,
  }
}

function seedMatrixWorld(): void {
  mockState.airlines = [
    {
      id: AIRLINE_SV_ID,
      name: "Saudia",
      iataCode: "SV",
      logoUrl: "/airlines/sv.png",
      isDirectAvailable: true,
      isConnectingAvailable: false,
    },
  ]
  mockState.cities = [
    {
      id: CITY_LHE_ID,
      cityName: "Lahore",
      airportCode: "LHE",
      isActive: true,
    },
  ]
  mockState.suppliers = [
    {
      id: SUP_JINNAH_ID,
      name: "Jinnah Travels",
      slug: "jinnah",
      codePrefix: "JNH",
      vendorAdapter: "jinnah_mcp",
      supplierTier: "direct",
      priorityRank: 10,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 0,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: false,
      isActive: true,
    },
    {
      id: SUP_UPSKY_ID,
      name: "UpSky Group",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
      supplierTier: "direct",
      priorityRank: 10,
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 0,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: false,
      isActive: true,
    },
  ]
  mockState.hotels = [
    {
      id: HOTEL_SWISS_ID,
      name: "Swissotel Makkah",
      city: "makkah",
      canonicalKey: "swissotel-makkah",
      starRating: 5,
      distanceMeters: 150,
      distanceLabel: "150 m",
      accessType: "walking",
      locationNotes: "Abraj Al Bait",
      imageUrl: null,
      galleryUrls: [],
      googleMapsUrl: "https://maps.app.goo.gl/swissotel",
      latitude: 21.4189,
      longitude: 39.8256,
      isVerified: true,
      isActive: true,
      sortOrder: 1,
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    },
    {
      id: HOTEL_ANWAR_ID,
      name: "Anwar Al Madinah Movenpick",
      city: "madinah",
      canonicalKey: "anwar-al-madinah-movenpick",
      starRating: 5,
      distanceMeters: 120,
      distanceLabel: "120 m",
      accessType: "walking",
      locationNotes: "Central Area",
      imageUrl: null,
      galleryUrls: [],
      googleMapsUrl: "https://maps.app.goo.gl/anwar",
      latitude: 24.4709,
      longitude: 39.6114,
      isVerified: true,
      isActive: true,
      sortOrder: 2,
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    },
    {
      id: HOTEL_HILTON_ID,
      name: "Hilton Suites Jabal Omar",
      city: "makkah",
      canonicalKey: "hilton-suites-jabal-omar",
      starRating: 5,
      distanceMeters: 110,
      distanceLabel: "110 m",
      accessType: "walking",
      locationNotes: "Jabal Omar",
      imageUrl: null,
      galleryUrls: [],
      googleMapsUrl: "https://maps.app.goo.gl/hilton",
      latitude: 21.4215,
      longitude: 39.823,
      isVerified: true,
      isActive: true,
      sortOrder: 3,
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    },
    {
      id: HOTEL_PULLMAN_ID,
      name: "Pullman Zamzam Makkah",
      city: "makkah",
      canonicalKey: "pullman-zamzam-makkah",
      starRating: 5,
      distanceMeters: 200,
      distanceLabel: "200 m",
      accessType: "walking",
      locationNotes: "Abraj Al Bait",
      imageUrl: null,
      galleryUrls: [],
      googleMapsUrl: "https://maps.app.goo.gl/pullman",
      latitude: 21.4188,
      longitude: 39.8245,
      isVerified: true,
      isActive: true,
      sortOrder: 4,
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    },
  ]
}

describe("Spec 0066: Policy-Compliant Multi-Vendor Dedup, Per-Tier Winners & Public Truthfulness", () => {
  beforeEach(() => {
    mockState.suppliers = []
    mockState.airlines = []
    mockState.cities = []
    mockState.hotels = []
    mockState.packages = []
    mockState.departures = []
    mockState.groupTickets = []
    mockState.syncRows = []
    mockState.insertedApplications = []
    mockState.interceptPublicBooking = null
    mockState.capturedMutationFn = null
    mockState.redirectHandler = null
    vi.mocked(trackPublicEvent).mockClear()
    invalidateFlightMatrixCache()
  })

  afterEach(() => {
    invalidateFlightMatrixCache()
  })

  // -------------------------------------------------------------------------
  // AC-1: Comparator, Canonical Keys, Per-Tier tierWinners & CONST-SEO-03
  // -------------------------------------------------------------------------
  describe("AC-1: Direct-Beats-Reseller Comparator, Canonical Key Normalizer & Option-Scoped Matrix Engine", () => {
    it("orders candidates strictly by open > live/standby > direct/consolidator/reseller > priorityRank > net > retail > seats > curated > distance", () => {
      // 1. Open seats > 0 beats sold-out even if sold-out is cheaper direct live
      const soldOutDirect = makeCandidate({
        sourcePackageId: "pkg-soldout",
        supplierTier: "direct",
        priorityRank: 1,
        departureStatus: "sold_out",
        seatsRemaining: 0,
        netByTier: { sharing: 200_000 },
        retailByTier: { sharing: 210_000 },
      })
      const openReseller = makeCandidate({
        sourcePackageId: "pkg-open-reseller",
        supplierTier: "reseller",
        priorityRank: 90,
        seatsRemaining: 3,
        netByTier: { sharing: 390_000 },
        retailByTier: { sharing: 410_000 },
      })
      expect(
        compareVendorCandidatesForTier(soldOutDirect, openReseller, "sharing")
      ).toBeGreaterThan(0)

      // 2. Live beats backup_standby when open; backup_standby beats live when live is sold-out (hot failover)
      const openLive = makeCandidate({
        sourcePackageId: "pkg-live",
        visibilityMode: "live",
        seatsRemaining: 2,
        netByTier: { sharing: 350_000 },
      })
      const openStandby = makeCandidate({
        sourcePackageId: "pkg-standby",
        visibilityMode: "backup_standby",
        seatsRemaining: 40,
        netByTier: { sharing: 250_000 },
      })
      expect(
        compareVendorCandidatesForTier(openLive, openStandby, "sharing")
      ).toBeLessThan(0)
      const soldOutLive = makeCandidate({
        ...openLive,
        departureStatus: "sold_out",
        seatsRemaining: 0,
      })
      expect(
        compareVendorCandidatesForTier(soldOutLive, openStandby, "sharing")
      ).toBeGreaterThan(0)

      // 3. direct (1) beats consolidator (2) beats reseller (3), then priorityRank ASC (10 < 15 < 20 < 50)
      const direct = makeCandidate({
        sourcePackageId: "pkg-direct",
        supplierTier: "direct",
        priorityRank: 50,
        netByTier: { quad: 360_000 },
      })
      const consolidator = makeCandidate({
        sourcePackageId: "pkg-cons",
        supplierTier: "consolidator",
        priorityRank: 10,
        netByTier: { quad: 300_000 },
      })
      const reseller = makeCandidate({
        sourcePackageId: "pkg-reseller",
        supplierTier: "reseller",
        priorityRank: 1,
        netByTier: { quad: 280_000 },
      })
      const orderedTiers = [reseller, consolidator, direct].sort((a, b) =>
        compareVendorCandidatesForTier(a, b, "quad")
      )
      expect(orderedTiers.map((c) => c.sourcePackageId)).toEqual([
        "pkg-direct",
        "pkg-cons",
        "pkg-reseller",
      ])

      const p10 = makeCandidate({ sourcePackageId: "p10", priorityRank: 10 })
      const p15 = makeCandidate({ sourcePackageId: "p15", priorityRank: 15 })
      const p20 = makeCandidate({ sourcePackageId: "p20", priorityRank: 20 })
      const p50 = makeCandidate({ sourcePackageId: "p50", priorityRank: 50 })
      expect(
        [p50, p20, p15, p10]
          .sort((a, b) => compareVendorCandidatesForTier(a, b, "sharing"))
          .map((c) => c.sourcePackageId)
      ).toEqual(["p10", "p15", "p20", "p50"])

      // 4. Lowest positive netByTier[tier] ASC wins over lower retail on same tier/priority
      const lowerNetHigherRetail = makeCandidate({
        sourcePackageId: "pkg-low-net",
        netByTier: { double: 390_000 },
        retailByTier: { double: 440_000 },
      })
      const higherNetLowerRetail = makeCandidate({
        sourcePackageId: "pkg-high-net",
        netByTier: { double: 410_000 },
        retailByTier: { double: 425_000 },
      })
      expect(
        compareVendorCandidatesForTier(
          lowerNetHigherRetail,
          higherNetLowerRetail,
          "double"
        )
      ).toBeLessThan(0)

      // 5. Same net -> lowest positive retail ASC -> higher seats DESC -> curated -> shorter distance ASC
      const retailA = makeCandidate({
        sourcePackageId: "pkg-r1",
        retailByTier: { triple: 365_000 },
      })
      const retailB = makeCandidate({
        sourcePackageId: "pkg-r2",
        retailByTier: { triple: 375_000 },
      })
      expect(
        compareVendorCandidatesForTier(retailA, retailB, "triple")
      ).toBeLessThan(0)

      const moreSeats = makeCandidate({
        sourcePackageId: "pkg-seats-hi",
        seatsRemaining: 22,
      })
      const fewerSeats = makeCandidate({
        sourcePackageId: "pkg-seats-lo",
        seatsRemaining: 8,
      })
      expect(
        compareVendorCandidatesForTier(moreSeats, fewerSeats, "sharing")
      ).toBeLessThan(0)

      const curated = makeCandidate({
        sourcePackageId: "pkg-curated",
        isCurated: true,
        distanceMeters: 600,
      })
      const uncurated = makeCandidate({
        sourcePackageId: "pkg-uncurated",
        isCurated: false,
        distanceMeters: 100,
      })
      expect(
        compareVendorCandidatesForTier(curated, uncurated, "sharing")
      ).toBeLessThan(0)

      const closer = makeCandidate({
        sourcePackageId: "pkg-closer",
        distanceMeters: 120,
      })
      const farther = makeCandidate({
        sourcePackageId: "pkg-farther",
        distanceMeters: 480,
      })
      expect(
        compareVendorCandidatesForTier(closer, farther, "sharing")
      ).toBeLessThan(0)
    })

    it("normalizes canonical flight keys without durationDays and folds unique ANY return clusters without merging ambiguous returns", () => {
      const key20d = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundDate: "2027-02-10",
        returnDate: "2027-03-02",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV 0735",
        returnFlightNumber: "SV-736",
        durationDays: 20,
      })
      const key21d = buildNormalizedCanonicalFlightKey({
        gatewayCode: "lhe",
        arrivalAirportCode: "jed",
        outboundDate: "2027-02-10",
        returnDate: "2027-03-02",
        airlineIataCode: "sv",
        outboundFlightNumber: "SV735",
        returnFlightNumber: "SV 0736",
        durationDays: 21,
      })
      expect(key20d).toBe(
        "LHE:JED:2027-02-10:2027-03-02:SV:SV735:SV736:with_flight:0S"
      )
      expect(key20d).toBe(key21d)

      const keyAnyReturn = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundDate: "2027-02-10",
        returnDate: "2027-03-02",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV735",
        returnFlightNumber: null,
      })
      expect(keyAnyReturn).toBe(
        "LHE:JED:2027-02-10:2027-03-02:SV:SV735:ANY:with_flight:0S"
      )

      const uniqueCluster = buildCanonicalFlightClusterMap([keyAnyReturn, key20d])
      expect(uniqueCluster.get(keyAnyReturn)).toBe(key20d)
      expect(uniqueCluster.get(key20d)).toBe(key20d)

      const keyOtherReturn = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundDate: "2027-02-10",
        returnDate: "2027-03-02",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV735",
        returnFlightNumber: "SV738",
      })
      const ambiguousCluster = buildCanonicalFlightClusterMap([
        keyAnyReturn,
        key20d,
        keyOtherReturn,
      ])
      expect(ambiguousCluster.get(keyAnyReturn)).toBe(keyAnyReturn)
      expect(ambiguousCluster.get(key20d)).toBe(key20d)
      expect(ambiguousCluster.get(keyOtherReturn)).toBe(keyOtherReturn)
    })

    it("deduplicates merged flights with option-scoped seats/inclusions, per-tier tierWinners, 3-leg stays, no 65000 infant default, stripped legacy baggage, and zero CONST-SEO-03 leakage", async () => {
      seedMatrixWorld()

      const pkgJinnahId = "50000000-0000-4000-8000-000000000001"
      const pkgUpskyId = "50000000-0000-4000-8000-000000000002"
      const depJinnahId = "60000000-0000-4000-8000-000000000001"
      const depUpskyId = "60000000-0000-4000-8000-000000000002"
      const fourZiyarats = [
        "Free Makkah Ziyarat",
        "Free Madinah Ziyarat",
        "Riyaz ul Jannah Permit",
        "Saudi SIM Card",
      ]

      mockState.packages = [
        {
          id: pkgJinnahId,
          slug: "15-days-lahore-sv735-2027-02-10-aaaa1111",
          title: "15 Days Gold Umrah from Lahore",
          tier: "gold",
          packageMode: "with_flight",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 7,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: HOTEL_SWISS_ID,
          madinahHotelId: HOTEL_ANWAR_ID,
          makkahHotelNameSnapshot: "Swissotel Makkah",
          makkahDistanceMeters: 150,
          makkahStars: 5,
          makkahIsShuttle: false,
          madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
          madinahDistanceMeters: 120,
          madinahStars: 5,
          madinahIsShuttle: false,
          makkahOrSimilar: true,
          madinahOrSimilar: true,
          stayLegsJson: SPLIT_STAYS_3_LEG,
          roomOccupancyRulesJson: {
            doubleMultiple: 2,
            tripleMultiple: 3,
            quadMultiple: 4,
            quintMultiple: 5,
          },
          inFlightMealIncluded: true,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          sharingPricePkr: 300_000,
          quintPricePkr: 315_000,
          quadPricePkr: 330_000,
          triplePricePkr: 390_000,
          doublePricePkr: 460_000,
          childWithoutBedPricePkr: 185_000,
          // Missing netInfantPkr + legacy 65000 placeholder -> must NOT leak 65000!
          infantPricePkr: 65_000,
          isFeatured: false,
          isActive: true,
          isCuratedInStudio: false,
          hasCustomMarkup: false,
          visibilityMode: "live",
          sortOrder: 1,
          supplierId: SUP_JINNAH_ID,
          vendorExternalRef: "jinnah:fg:735",
          netSharingPkr: 295_000,
          netQuintPkr: 310_000,
          netQuadPkr: 325_000,
          netTriplePkr: 385_000,
          netDoublePkr: 455_000,
          netChildWithoutBedPkr: 180_000,
          netInfantPkr: null,
          markupMode: "fixed_pkr",
          markupValue: 0,
          giftedInclusions: fourZiyarats,
          highlights: [],
          multiHotelOptions: [],
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
        {
          id: pkgUpskyId,
          slug: "15-days-lahore-sv735-2027-02-10-bbbb2222",
          title: "15 Days Gold Umrah from Lahore",
          tier: "gold",
          packageMode: "with_flight",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 7,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: HOTEL_SWISS_ID,
          madinahHotelId: HOTEL_ANWAR_ID,
          makkahHotelNameSnapshot: "Swissotel Makkah",
          makkahDistanceMeters: 150,
          makkahStars: 5,
          makkahIsShuttle: false,
          madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
          madinahDistanceMeters: 120,
          madinahStars: 5,
          madinahIsShuttle: false,
          makkahOrSimilar: false,
          madinahOrSimilar: false,
          stayLegsJson: SPLIT_STAYS_3_LEG,
          roomOccupancyRulesJson: null,
          inFlightMealIncluded: false,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          sharingPricePkr: 320_000,
          quintPricePkr: 330_000,
          quadPricePkr: 340_000,
          triplePricePkr: 360_000,
          doublePricePkr: 400_000,
          childWithoutBedPricePkr: 170_000,
          infantPricePkr: 0,
          isFeatured: false,
          isActive: true,
          isCuratedInStudio: false,
          hasCustomMarkup: false,
          visibilityMode: "live",
          sortOrder: 2,
          supplierId: SUP_UPSKY_ID,
          vendorExternalRef: "upsky:fg:735",
          netSharingPkr: 320_000,
          netQuintPkr: 330_000,
          netQuadPkr: 340_000,
          netTriplePkr: 360_000,
          netDoublePkr: 400_000,
          netChildWithoutBedPkr: 170_000,
          netInfantPkr: null,
          markupMode: "fixed_pkr",
          markupValue: 0,
          giftedInclusions: [],
          highlights: [],
          multiHotelOptions: [],
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
        {
          id: "50000000-0000-4000-8000-000000000003",
          flightGroupIdOverride: depUpskyId,
          slug: "15-days-lahore-sv735-2027-02-10-pullman",
          title: "Pullman Zamzam Makkah & Anwar Al Madinah Movenpick",
          tier: "gold",
          packageMode: "with_flight",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 7,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: null,
          madinahHotelId: HOTEL_ANWAR_ID,
          makkahHotelNameSnapshot: "Pullman Zamzam Makkah",
          makkahDistanceMeters: 200,
          makkahStars: 5,
          makkahIsShuttle: false,
          madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
          madinahDistanceMeters: 120,
          madinahStars: 5,
          madinahIsShuttle: false,
          makkahOrSimilar: false,
          madinahOrSimilar: false,
          stayLegsJson: null,
          roomOccupancyRulesJson: null,
          inFlightMealIncluded: false,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          sharingPricePkr: 318_000,
          quintPricePkr: 328_000,
          quadPricePkr: 338_000,
          triplePricePkr: 358_000,
          doublePricePkr: 398_000,
          childWithoutBedPricePkr: 170_000,
          infantPricePkr: 0,
          isFeatured: false,
          isActive: true,
          isCuratedInStudio: false,
          hasCustomMarkup: false,
          visibilityMode: "live",
          sortOrder: 3,
          supplierId: SUP_UPSKY_ID,
          vendorExternalRef: "upsky:fg:735:upk-pullman",
          netSharingPkr: 318_000,
          netQuintPkr: 328_000,
          netQuadPkr: 338_000,
          netTriplePkr: 358_000,
          netDoublePkr: 398_000,
          netChildWithoutBedPkr: 170_000,
          netInfantPkr: null,
          markupMode: "fixed_pkr",
          markupValue: 0,
          giftedInclusions: [],
          highlights: [],
          multiHotelOptions: [],
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
      ]

      mockState.departures = [
        {
          id: depJinnahId,
          packageId: pkgJinnahId,
          batchCode: "JNH-735",
          departureCityId: CITY_LHE_ID,
          departureDate: "2027-02-10",
          returnDate: "2027-02-25",
          totalSeats: 20,
          bookedSeats: 18,
          status: "filling_fast",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          outboundFlightNumber: "SV 0735",
          returnFlightNumber: "SV-736",
          flightScheduleSummary: null,
          routingNote: "LHE-JED-LHE",
          // Legacy hardcoded default with zero kg / sync baggage -> must be stripped to null
          baggageAllowance: "23-KG Outbound / 46-KG Return",
          outboundBaggageKg: null,
          returnBaggageKg: null,
          canonicalFlightKey:
            "LHE:JED:2027-02-10:2027-02-25:SV:SV735:SV736:with_flight",
          vendorExternalRef: "jinnah:dep:735",
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
        {
          id: depUpskyId,
          packageId: pkgUpskyId,
          batchCode: "UPK-735",
          departureCityId: CITY_LHE_ID,
          departureDate: "2027-02-10",
          returnDate: "2027-02-25",
          totalSeats: 40,
          bookedSeats: 5,
          status: "open",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          outboundFlightNumber: "SV-735",
          returnFlightNumber: "SV 736",
          flightScheduleSummary: null,
          routingNote: "LHE-JED-LHE",
          baggageAllowance: null,
          outboundBaggageKg: 30,
          returnBaggageKg: 20,
          canonicalFlightKey:
            "LHE:JED:2027-02-10:2027-02-25:SV:SV735:SV736:with_flight",
          vendorExternalRef: "upsky:dep:735",
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
      ]

      mockState.syncRows = [
        {
          id: "70000000-0000-4000-8000-000000000001",
          supplierId: SUP_JINNAH_ID,
          itemKind: "umrah_package",
          vendorExternalRef: "jinnah:fg:735",
          flightGroupKey: "LHE:2027-02-10:SV735",
          upstreamSource: null,
          status: "published",
          publishedPackageId: pkgJinnahId,
          publishedDepartureId: depJinnahId,
          publishedTicketId: null,
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          payloadJson: compactVendorPackagePayloadForStorage({
            vendorExternalRef: "jinnah:fg:735",
            packageMode: "with_flight",
            title: "15 Days Gold Umrah from Lahore",
            durationDays: 15,
            makkahNights: 8,
            madinahNights: 7,
            gatewayCode: "LHE",
            airlineIataCode: "SV",
            outboundFlight: {
              flightNumber: "SV 0735",
              departureDate: "2027-02-10",
              mealIncluded: true,
            },
            returnFlight: {
              flightNumber: "SV-736",
              departureDate: "2027-02-25",
            },
            makkahHotel: {
              name: "Swissotel Makkah",
              stars: 5,
              distanceMeters: 150,
              isShuttle: false,
            },
            madinahHotel: {
              name: "Anwar Al Madinah Movenpick",
              stars: 5,
              distanceMeters: 120,
              isShuttle: false,
            },
            giftedInclusions: fourZiyarats,
            trueNetPkr: {
              sharing: 295_000,
              quint: 310_000,
              quad: 325_000,
              triple: 385_000,
              double: 455_000,
              childWithoutBed: 180_000,
            },
            hotelOptions: [
              {
                optionRef: "jnh-swiss",
                title: "Swissotel Makkah & Anwar Al Madinah Movenpick",
                makkahNights: 8,
                madinahNights: 7,
                makkahHotel: {
                  name: "Swissotel Makkah",
                  stars: 5,
                  distanceMeters: 150,
                  isShuttle: false,
                  orSimilar: true,
                },
                madinahHotel: {
                  name: "Anwar Al Madinah Movenpick",
                  stars: 5,
                  distanceMeters: 120,
                  isShuttle: false,
                  orSimilar: true,
                },
                stays: SPLIT_STAYS_3_LEG,
                trueNetPkr: {
                  sharing: 295_000,
                  quint: 310_000,
                  quad: 325_000,
                  triple: 385_000,
                  double: 455_000,
                  childWithoutBed: 180_000,
                },
              },
              {
                optionRef: "jnh-hilton",
                title: "Hilton Suites Jabal Omar & Anwar Al Madinah Movenpick",
                makkahNights: 8,
                madinahNights: 7,
                makkahHotel: {
                  name: "Hilton Suites Jabal Omar",
                  stars: 5,
                  distanceMeters: 110,
                  isShuttle: false,
                },
                madinahHotel: {
                  name: "Anwar Al Madinah Movenpick",
                  stars: 5,
                  distanceMeters: 120,
                  isShuttle: false,
                },
                trueNetPkr: {
                  sharing: 340_000,
                  quint: 350_000,
                  quad: 365_000,
                  triple: 405_000,
                  double: 465_000,
                  childWithoutBed: 190_000,
                },
              },
            ],
          }),
        },
        {
          id: "70000000-0000-4000-8000-000000000002",
          supplierId: SUP_UPSKY_ID,
          itemKind: "umrah_package",
          vendorExternalRef: "upsky:fg:735",
          flightGroupKey: "LHE:2027-02-10:SV735",
          upstreamSource: null,
          status: "published",
          publishedPackageId: pkgUpskyId,
          publishedDepartureId: depUpskyId,
          publishedTicketId: null,
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          payloadJson: compactVendorPackagePayloadForStorage({
            vendorExternalRef: "upsky:fg:735",
            packageMode: "with_flight",
            title: "15 Days Gold Umrah from Lahore",
            durationDays: 15,
            makkahNights: 8,
            madinahNights: 7,
            gatewayCode: "LHE",
            airlineIataCode: "SV",
            outboundFlight: {
              flightNumber: "SV-735",
              departureDate: "2027-02-10",
              mealIncluded: false,
            },
            returnFlight: {
              flightNumber: "SV 736",
              departureDate: "2027-02-25",
            },
            makkahHotel: {
              name: "Swissotel Makkah",
              stars: 5,
              distanceMeters: 150,
              isShuttle: false,
            },
            madinahHotel: {
              name: "Anwar Al Madinah Movenpick",
              stars: 5,
              distanceMeters: 120,
              isShuttle: false,
            },
            giftedInclusions: [],
            trueNetPkr: {
              sharing: 320_000,
              quint: 330_000,
              quad: 340_000,
              triple: 360_000,
              double: 400_000,
              childWithoutBed: 170_000,
            },
            hotelOptions: [
              {
                optionRef: "upk-swiss",
                title: "Swissotel Makkah & Anwar Al Madinah Movenpick",
                makkahNights: 8,
                madinahNights: 7,
                makkahHotel: {
                  name: "Swissotel Makkah",
                  stars: 5,
                  distanceMeters: 150,
                  isShuttle: false,
                },
                madinahHotel: {
                  name: "Anwar Al Madinah Movenpick",
                  stars: 5,
                  distanceMeters: 120,
                  isShuttle: false,
                },
                stays: SPLIT_STAYS_3_LEG,
                trueNetPkr: {
                  sharing: 320_000,
                  quint: 330_000,
                  quad: 340_000,
                  triple: 360_000,
                  double: 400_000,
                  childWithoutBed: 170_000,
                },
              },
              {
                optionRef: "upk-pullman",
                title: "Pullman Zamzam Makkah & Anwar Al Madinah Movenpick",
                makkahNights: 8,
                madinahNights: 7,
                makkahHotel: {
                  name: "Pullman Zamzam Makkah",
                  stars: 5,
                  distanceMeters: 200,
                  isShuttle: false,
                },
                madinahHotel: {
                  name: "Anwar Al Madinah Movenpick",
                  stars: 5,
                  distanceMeters: 120,
                  isShuttle: false,
                },
                trueNetPkr: {
                  sharing: 318_000,
                  quint: 328_000,
                  quad: 338_000,
                  triple: 358_000,
                  double: 398_000,
                  childWithoutBed: 170_000,
                },
              },
            ],
          }),
        },
      ]

      const snapshot = await getPublicUmrahMatrixSnapshot()
      expect(snapshot.flights).toHaveLength(1)
      const card = snapshot.flights[0]!

      // Primary winner is pkgJinnahId (cheaper netSharing 295k < 320k, same direct/priority=10)
      // ZERO Math.max(2, 35) phantom seat inflation!
      expect(card.packageId).toBe(pkgJinnahId)
      expect(card.seatsRemaining).toBe(2)
      expect(card.totalSeats).toBe(20)
      expect(card.mealIncluded).toBe(true)
      expect(card.hasOptionScopedGiftedInclusions).toBe(true)
      // Legacy "23-KG Outbound / 46-KG Return" stripped because no sync/kg data exists
      expect(card.baggageAllowance).toBeNull()
      // Missing infant net NEVER falls back to 65,000
      expect(card.infantPricePkr).toBe(0)

      const optionsResult = await queryPublicFlightHotelOptions(card.slug)
      expect(optionsResult).not.toBeNull()
      const swissOpt = optionsResult!.options.find((o) =>
        o.makkahHotelName.toLowerCase().includes("swissotel")
      )
      const pullmanOpt = optionsResult!.options.find((o) =>
        o.makkahHotelName.toLowerCase().includes("pullman")
      )
      expect(swissOpt).toBeDefined()
      expect(pullmanOpt).toBeDefined()

      // Lead option preserves Makkah & Madinah orSimilar and 3-leg stays[]
      expect(swissOpt!.makkahOrSimilar).toBe(true)
      expect(swissOpt!.madinahOrSimilar).toBe(true)
      expect(swissOpt!.stays).toHaveLength(3)
      expect(swissOpt!.seatsRemaining).toBe(2)
      expect(swissOpt!.giftedInclusions).toEqual(fourZiyarats)
      expect(swissOpt!.mealIncluded).toBe(true)
      expect(swissOpt!.infantPricePkr).toBe(0)

      // Per-tier winner attribution: pkgUpskyId wins double/triple with its own exact seats/inclusions
      expect(swissOpt!.tierWinners?.sharing?.sourcePackageId).toBe(pkgJinnahId)
      expect(swissOpt!.tierWinners?.double?.sourcePackageId).toBe(pkgUpskyId)
      expect(swissOpt!.tierWinners?.double?.retailPkr).toBe(400_000)
      expect(swissOpt!.tierWinners?.double?.seatsRemaining).toBe(35)
      expect(swissOpt!.tierWinners?.double?.mealIncluded).toBe(false)
      expect(swissOpt!.tierWinners?.double?.giftedInclusions).toEqual([])
      expect(swissOpt!.tierWinners?.double?.baggageAllowance).toContain("30")
      expect(swissOpt!.tierWinners?.triple?.sourcePackageId).toBe(pkgUpskyId)

      // UpSky-only Pullman option must NOT inherit Jinnah's 4 Ziyarats or mealIncluded=true
      expect(pullmanOpt!.sourcePackageId).toBe(
        "50000000-0000-4000-8000-000000000003"
      )
      expect(pullmanOpt!.sourceDepartureId).toBe(depUpskyId)
      expect(pullmanOpt!.seatsRemaining).toBe(35)
      expect(pullmanOpt!.mealIncluded).toBe(false)
      expect(pullmanOpt!.giftedInclusions).toEqual([])

      // CONST-SEO-03: Zero net costs, supplier metadata, or vendor names anywhere in public payloads
      const serialized = JSON.stringify({ snapshot, optionsResult })
      for (const forbidden of [
        "netSharingPkr",
        "netDoublePkr",
        "netQuadPkr",
        "netTriplePkr",
        "netQuintPkr",
        "supplierId",
        "supplierTier",
        "priorityRank",
        "Jinnah",
        "UpSky",
        "SAER",
        "TFC",
        "Rahimia",
      ]) {
        expect(serialized).not.toContain(forbidden)
      }
    })
  })

  // -------------------------------------------------------------------------
  // AC-2: Group Tickets Dedup, Whole-Room Multiples, 307 Failover & N-Leg JSON-LD
  // -------------------------------------------------------------------------
  describe("AC-2: Group Ticket Dedup Truthfulness, Whole-Room Multiples, 307 Sibling Failover & Split-Stay JSON-LD", () => {
    it("deduplicates group tickets with exact winner seats/meal and exposes public-safe backupOffers", () => {
      const baseTicket: PublicGroupTicketDto = {
        id: "tkt-win",
        slug: "lhe-jed-sv735-win",
        ticketCode: "ART-TK-WIN",
        category: "umrah",
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineNameSnapshot: "Saudia",
        airline: {
          id: AIRLINE_SV_ID,
          name: "Saudia",
          iataCode: "SV",
          logoUrl: null,
          isDirectAvailable: true,
          isConnectingAvailable: false,
        },
        departureCity: {
          id: CITY_LHE_ID,
          cityName: "Lahore",
          name: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
        },
        outboundFlightNumber: "SV 0735",
        outboundDate: "2027-02-10",
        outboundTime: "02:30",
        returnFlightNumber: "SV-736",
        returnDate: "2027-02-25",
        returnTime: "16:15",
        baggageAllowance: "30 KG",
        mealIncluded: false,
        totalSeats: 10,
        bookedSeats: 8,
        seatsRemaining: 2,
        status: "filling_fast",
        adultPricePkr: 140_000,
        childPricePkr: 130_000,
        infantPricePkr: 35_000,
        isFeatured: false,
        updatedAt: new Date("2026-12-20T10:00:00.000Z"),
      }
      const backupSibling: PublicGroupTicketDto = {
        ...baseTicket,
        id: "tkt-backup",
        slug: "lhe-jed-sv735-backup",
        ticketCode: "ART-TK-BKP",
        outboundFlightNumber: "SV-735",
        totalSeats: 20,
        bookedSeats: 10,
        seatsRemaining: 10,
        status: "open",
        adultPricePkr: 148_000,
        childPricePkr: 138_000,
        infantPricePkr: 38_000,
        baggageAllowance: "46 KG",
        mealIncluded: true,
      }

      const result = deduplicatePublicGroupTickets([baseTicket, backupSibling])
      expect(result).toHaveLength(1)
      const winner = result[0]!
      expect(winner.id).toBe("tkt-win")
      expect(winner.seatsRemaining).toBe(2)
      expect(winner.totalSeats).toBe(10)
      expect(winner.mealIncluded).toBe(false)
      expect(winner.baggageAllowance).toBe("30 KG")
      expect(winner.backupOffers).toEqual([
        {
          ticketId: "tkt-backup",
          ticketCode: "ART-TK-BKP",
          seatsRemaining: 10,
          totalSeats: 20,
          adultPricePkr: 148_000,
          childPricePkr: 138_000,
          infantPricePkr: 38_000,
          baggageAllowance: "46 KG",
          mealIncluded: true,
        },
      ])

      const serialized = JSON.stringify(winner)
      for (const forbidden of ["netAdult", "supplierId", "supplierTier", "priorityRank"]) {
        expect(serialized).not.toContain(forbidden)
      }
    })

    it("enforces whole-room occupancy multiples while allowing any >= 1 count in sharing", () => {
      const rules = {
        doubleMultiple: 2,
        tripleMultiple: 3,
        quadMultiple: 4,
        quintMultiple: 5,
      }

      // Rejects 1 in Double (minBeds = 2), 3 in Double (multiple 2), 5 in Quad (multiple 4)
      expect(resolveWholeRoomMultipleValidation("double", 1, rules).valid).toBe(false)
      expect(resolveWholeRoomMultipleValidation("double", 3, rules).valid).toBe(false)
      expect(resolveWholeRoomMultipleValidation("quad", 5, rules).valid).toBe(false)

      // Accepts 4 in Double, 6 in Triple, 8 in Quad, and any >= 1 in Sharing
      expect(resolveWholeRoomMultipleValidation("double", 4, rules).valid).toBe(true)
      expect(resolveWholeRoomMultipleValidation("triple", 6, rules).valid).toBe(true)
      expect(resolveWholeRoomMultipleValidation("quad", 8, rules).valid).toBe(true)
      expect(resolveWholeRoomMultipleValidation("sharing", 1, rules).valid).toBe(true)
      expect(resolveWholeRoomMultipleValidation("sharing", 3, rules).valid).toBe(true)
      expect(resolveWholeRoomMultipleValidation("sharing", 7, rules).valid).toBe(true)
    })

    it("resolves 307 active-sibling failover, 308 curated deactivation, and null (404) for unknown non-ephemeral slugs", async () => {
      // Case 1: Inactive package sharing canonicalFlightKey with an active open sibling -> 307
      mockState.redirectHandler = (table, selectShape) => {
        if (
          table === schema.umrahPackageOptions &&
          selectShape &&
          "canonicalFlightKey" in selectShape
        ) {
          return [
            {
              id: "pkg-dead-1",
              slug: "15-day-umrah-lahore-sv735-2027-02-10-dead01",
              supplierId: SUP_JINNAH_ID,
              isPublished: false,
              archivedAt: new Date("2026-12-20T00:00:00Z"),
              expiredRedirectSlug: null,
              flightGroupId: "fg-dead-1",
              packageMode: "with_flight",
              durationDays: 15,
              totalMakkahNights: 7,
              totalMadinahNights: 7,
              airportCode: "LHE",
              canonicalFlightKey:
                "LHE:JED:2027-02-10:2027-02-25:SV:SV735:SV736:with_flight",
              status: "sold_out",
              departureDate: "2027-02-10",
              totalSeats: 20,
              bookedSeats: 20,
              localUnconfirmedHolds: 0,
              fgArchivedAt: null,
            },
          ]
        }
        if (
          table === schema.umrahPackageOptions &&
          selectShape &&
          "packageId" in selectShape &&
          "slug" in selectShape
        ) {
          return [
            {
              packageId: "pkg-live-sibling",
              slug: "15-day-umrah-lahore-sv735-2027-02-10-live02",
            },
          ]
        }
        return undefined
      }

      expect(
        await resolveInactiveUmrahPackageRedirectBySlug(
          "15-day-umrah-lahore-sv735-2027-02-10-dead01"
        )
      ).toEqual({
        statusCode: 307,
        targetPath: "/umrah-packages/15-day-umrah-lahore-sv735-2027-02-10-live02",
      })

      // Case 2: Deactivated curated/manual package (supplierId: null, isActive: false) with no sibling -> 308
      mockState.redirectHandler = (table, selectShape) => {
        if (
          table === schema.umrahPackageOptions &&
          selectShape &&
          "canonicalFlightKey" in selectShape
        ) {
          return [
            {
              id: "pkg-curated-dead",
              slug: "ramadan-signature-lahore-luxury",
              supplierId: null,
              isPublished: false,
              archivedAt: new Date("2026-12-20T00:00:00Z"),
              expiredRedirectSlug: null,
              flightGroupId: "fg-curated-dead",
              packageMode: "with_flight",
              durationDays: 15,
              totalMakkahNights: 7,
              totalMadinahNights: 7,
              airportCode: "LHE",
              canonicalFlightKey: null,
              status: "closed",
              departureDate: "2027-03-01",
              totalSeats: 20,
              bookedSeats: 20,
              localUnconfirmedHolds: 0,
              fgArchivedAt: null,
            },
          ]
        }
        return undefined
      }

      expect(
        await resolveInactiveUmrahPackageRedirectBySlug(
          "ramadan-signature-lahore-luxury"
        )
      ).toEqual({
        statusCode: 308,
        targetPath: "/umrah-packages/from-lahore/15-days",
      })

      // Case 3: Unknown non-ephemeral garbage slug -> null (404)
      mockState.redirectHandler = (table) => {
        if (table === schema.umrahPackageOptions) {
          return []
        }
        return undefined
      }

      expect(
        await resolveInactiveUmrahPackageRedirectBySlug(
          "totally-random-nonexistent-slug"
        )
      ).toBeNull()
    })

    it("emits dynamic 3-leg MAK->MAD->MAK split stays with (or similar) in buildUmrahPackageJsonLd and keeps 2 legs when stays is absent", () => {
      const splitLd = buildUmrahPackageJsonLd({
        slug: "15-day-split-stay",
        title: "15-Day Split Stay Umrah",
        durationDays: 15,
        makkahNights: 8,
        madinahNights: 7,
        sharingPricePkr: 310_000,
        stays: SPLIT_STAYS_3_LEG,
      }) as {
        itinerary: {
          numberOfItems: number
          itemListElement: Array<{ position: number; item: { name: string } }>
        }
      }

      expect(splitLd.itinerary.numberOfItems).toBe(3)
      expect(splitLd.itinerary.itemListElement.map((el) => el.position)).toEqual([
        1, 2, 3,
      ])
      expect(splitLd.itinerary.itemListElement[0]?.item.name).toContain("(or similar)")
      expect(splitLd.itinerary.itemListElement[1]?.item.name).toContain("(or similar)")
      expect(splitLd.itinerary.itemListElement[2]?.item.name).toContain(
        "Hilton Suites Jabal Omar"
      )
      expect(splitLd.itinerary.itemListElement[2]?.item.name).not.toContain(
        "(or similar)"
      )

      const standardLd = buildUmrahPackageJsonLd({
        slug: "15-day-standard",
        title: "15-Day Standard Umrah",
        durationDays: 15,
        makkahNights: 8,
        madinahNights: 7,
        makkahHotelName: "Swissotel Makkah",
        madinahHotelName: "Anwar Al Madinah Movenpick",
        sharingPricePkr: 310_000,
      }) as { itinerary: { numberOfItems: number } }
      expect(standardLd.itinerary.numberOfItems).toBe(2)
    })
  })

  // -------------------------------------------------------------------------
  // AC-3: Public Storefront UI Component Truthfulness
  // -------------------------------------------------------------------------
  describe("AC-3: Storefront Drawer & Modal Truthfulness (orSimilar, Split Stays, Multiples, Backups & Masked wa.me Refs)", () => {
    const sampleFlight: PublicFlightGroupCardDto = {
      packageId: "pkg-ui-1",
      departureId: "dep-ui-1",
      slug: "15-day-umrah-lahore-ui",
      batchCode: "ART-UF-9901",
      title: "15 Days Gold Umrah from Lahore",
      tier: "gold",
      packageMode: "with_flight",
      durationDays: 15,
      makkahNights: 8,
      madinahNights: 7,
      gatewayCode: "LHE",
      gatewayCityName: "Lahore",
      arrivalAirportCode: "JED",
      returnAirportCode: "JED",
      sectorSummary: "LHE-JED-LHE",
      airlineName: "Saudia",
      airlineIataCode: "SV",
      airlineLogoUrl: "/airlines/sv.png",
      outboundFlightNumber: "SV-735",
      outboundDate: "2027-02-10",
      outboundDepartureTime: "02:30",
      outboundArrivalTime: "06:15",
      outboundTimeWindow: "night",
      returnFlightNumber: "SV-736",
      returnDate: "2027-02-25",
      returnDepartureTime: "16:15",
      returnArrivalTime: "23:45",
      baggageAllowance: "30 KG Outbound / 20 KG Return",
      mealIncluded: false,
      isDirect: true,
      seatsRemaining: 12,
      totalSeats: 25,
      departureStatus: "open",
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: false,
      giftedInclusions: [],
      totalOptionsCount: 2,
      matchingOptionsCount: 2,
      lowestMatchingPkr: 310_000,
      lowestMatchingRoomType: "quad",
      previewOption: null,
      closestMakkahMeters: 150,
      infantPricePkr: 55_000,
      isFeatured: false,
    }

    const sampleOption: PublicFlightHotelOptionDto = {
      optionCode: "OPT-SWISS001",
      title: "Swissotel Makkah & Anwar Al Madinah Movenpick",
      makkahNights: 8,
      madinahNights: 7,
      makkahHotelName: "Swissotel Makkah",
      makkahStars: 5,
      makkahDistanceMeters: 150,
      makkahDistanceLabel: "150 m",
      makkahDistanceBand: "up_to_300m",
      makkahRoad: "Abraj Al Bait",
      makkahIsShuttle: false,
      madinahHotelName: "Anwar Al Madinah Movenpick",
      madinahStars: 5,
      madinahDistanceMeters: 120,
      madinahDistanceLabel: "120 m",
      madinahDistanceBand: "up_to_300m",
      madinahRoad: "Central Area",
      madinahIsShuttle: false,
      makkahOrSimilar: true,
      madinahOrSimilar: true,
      stays: SPLIT_STAYS_3_LEG,
      seatsRemaining: 2,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: false,
      giftedInclusions: [],
      mealIncluded: false,
      baggageAllowance: "30 KG Outbound / 20 KG Return",
      roomOccupancyRules: {
        doubleMultiple: 2,
        tripleMultiple: 3,
        quadMultiple: 4,
        quintMultiple: 5,
      },
      tierWinners: {
        double: {
          sourcePackageId: "pkg-ui-win-double",
          sourceDepartureId: "dep-ui-win-double",
          optionCode: "OPT-DBL-WIN",
          retailPkr: 395_000,
          seatsRemaining: 8,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          giftedInclusions: ["Free Makkah Ziyarat"],
          mealIncluded: true,
          baggageAllowance: "46 KG",
          roomOccupancyRules: {
            doubleMultiple: 2,
            tripleMultiple: 3,
            quadMultiple: 4,
            quintMultiple: 5,
          },
          childWithoutBedPricePkr: 185_000,
          infantPricePkr: 55_000,
        },
      },
      sharingPricePkr: 0,
      quintPricePkr: 315_000,
      quadPricePkr: 330_000,
      triplePricePkr: 375_000,
      doublePricePkr: 440_000,
      childWithoutBedPricePkr: 185_000,
      infantPricePkr: 55_000,
      lowestPositivePricePkr: 315_000,
      lowestPositiveRoomType: "quint",
    }

    it("UmrahOptionBookingDrawer renders both Makkah & Madinah or similar badges, 3-leg split stays, inline multiple warning + disabled submit, tierWinners.double pricing, and compact masked wa.me ref", () => {
      const html = renderToStaticMarkup(
        React.createElement(UmrahOptionBookingDrawer, {
          open: true,
          onOpenChange: vi.fn(),
          flight: sampleFlight,
          option: sampleOption,
          initialRoomType: "double",
          initialPassengers: { adults: 3, children: 0, infants: 0 },
        })
      )

      // Both Makkah and Madinah "or similar" badges render
      const orSimilarCount = (html.match(/>or similar</g) ?? []).length
      expect(orSimilarCount).toBeGreaterThanOrEqual(2)

      // 3-leg split stay breakdown renders
      expect(html).toContain("Split Stay · 4N Makkah → 7N Madinah → 4N Makkah")
      expect(html).toContain("Leg 1: 4N Makkah")
      expect(html).toContain("Leg 2: 7N Madinah")
      expect(html).toContain("Leg 3: 4N Makkah")
      expect(html).toContain("Includes mid-trip hotel re-check-in.")

      // tierWinners.double overrides price (395,000), seats (8), and inclusions (Free Makkah Ziyarat)
      expect(html).toContain("395,000")
      expect(html).toContain("8 seats left")
      expect(html).toContain("Free Makkah Ziyarat")

      // Invalid whole-room multiple (3 adults in Double with doubleMultiple: 2) shows warning and disables submit
      expect(html).toContain("Room Occupancy Multiple Required")
      expect(html).toContain("exact multiples of 2 pilgrims")
      expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/)

      // WhatsApp CTA contains compact masked [Ref: ART-UF-...] and zero raw vendor names
      const waHrefMatch = /href="(https:\/\/wa\.me\/[^"]+)"/.exec(html)
      expect(waHrefMatch).not.toBeNull()
      const decodedWa = decodeURIComponent(waHrefMatch![1]!)
      expect(decodedWa).toContain("[Ref: ART-UF-9901")
      for (const vendor of ["Jinnah", "UpSky", "SAER", "TFC", "Rahimia"]) {
        expect(decodedWa).not.toContain(vendor)
      }
    })

    it("GroupTicketBookingModal stays on primary at 2 adults and switches to Matched Open Seat Block backup offer at 4 adults", () => {
      const ticketWithBackup: PublicGroupTicketDto = {
        id: "tkt-primary",
        slug: "lhe-jed-sv735-primary",
        ticketCode: "ART-TK-PRIMARY",
        category: "umrah",
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineNameSnapshot: "Saudia",
        airline: {
          id: AIRLINE_SV_ID,
          name: "Saudia",
          iataCode: "SV",
          logoUrl: null,
          isDirectAvailable: true,
          isConnectingAvailable: false,
        },
        departureCity: {
          id: CITY_LHE_ID,
          cityName: "Lahore",
          name: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
        },
        outboundFlightNumber: "SV-735",
        outboundDate: "2027-02-10",
        outboundTime: "02:30",
        returnFlightNumber: "SV-736",
        returnDate: "2027-02-25",
        returnTime: "16:15",
        baggageAllowance: "30 KG",
        mealIncluded: false,
        totalSeats: 10,
        bookedSeats: 8,
        seatsRemaining: 2,
        status: "filling_fast",
        adultPricePkr: 140_000,
        childPricePkr: 130_000,
        infantPricePkr: 35_000,
        isFeatured: false,
        updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        backupOffers: [
          {
            ticketId: "tkt-backup",
            ticketCode: "ART-TK-BACKUP",
            seatsRemaining: 10,
            totalSeats: 20,
            adultPricePkr: 148_000,
            childPricePkr: 138_000,
            infantPricePkr: 38_000,
            baggageAllowance: "46 KG",
            mealIncluded: true,
          },
        ],
      }

      const primaryHtml = renderToStaticMarkup(
        React.createElement(GroupTicketBookingModal, {
          ticket: ticketWithBackup,
          open: true,
          hideTrigger: true,
          initialPassengers: { adults: 2, children: 0, infants: 0 },
        })
      )
      expect(primaryHtml).not.toContain("Matched Open Seat Block")
      expect(primaryHtml).toContain("ART-TK-PRIMARY")
      expect(primaryHtml).toContain("140,000")
      expect(primaryHtml).toContain("of 2 open")

      const backupHtml = renderToStaticMarkup(
        React.createElement(GroupTicketBookingModal, {
          ticket: ticketWithBackup,
          open: true,
          hideTrigger: true,
          initialPassengers: { adults: 4, children: 0, infants: 0 },
        })
      )
      expect(backupHtml).toContain("Matched Open Seat Block")
      expect(backupHtml).toContain("ART-TK-BACKUP")
      expect(backupHtml).toContain("148,000")
      expect(backupHtml).toContain("of 10 open")
      expect(backupHtml).toContain("In-Flight Meal Included")
    })

    it("QuickHotelQuoteDrawer embeds structured [Ref: MAKKAH/<slug>] in its WhatsApp CTA", () => {
      const html = renderToStaticMarkup(
        React.createElement(QuickHotelQuoteDrawer, {
          hotelName: "Swissotel Makkah",
          hotelSlug: "swissotel-makkah",
          city: "makkah",
          distanceLabel: "150 m from Masjid al-Haram",
          defaultOpen: true,
        })
      )

      const waHrefMatch = /href="(https:\/\/wa\.me\/[^"]+)"/.exec(html)
      expect(waHrefMatch).not.toBeNull()
      const decodedWa = decodeURIComponent(waHrefMatch![1]!)
      expect(decodedWa).toContain("[Ref: MAKKAH/swissotel-makkah]")
    })

    it("UmrahOptionBookingDrawer enforces Vendor B tierWinners.double occupancy rules, CWB fare, and infant fare (including explicit zero unpriced)", () => {
      const splitWinnerOption: PublicFlightHotelOptionDto = {
        ...sampleOption,
        roomOccupancyRules: {
          doubleMultiple: 1,
          tripleMultiple: 1,
          quadMultiple: 1,
          quintMultiple: 1,
        },
        childWithoutBedPricePkr: 150_000,
        infantPricePkr: 40_000,
        tierWinners: {
          double: {
            sourcePackageId: "pkg-vendor-b",
            sourceDepartureId: "dep-vendor-b",
            optionCode: "OPT-DBL-VENDORB",
            retailPkr: 395_000,
            seatsRemaining: 12,
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: true,
            giftedInclusions: ["Free Makkah Ziyarat"],
            mealIncluded: true,
            baggageAllowance: "46 KG",
            roomOccupancyRules: {
              doubleMultiple: 2,
              tripleMultiple: 1,
              quadMultiple: 1,
              quintMultiple: 1,
            },
            childWithoutBedPricePkr: 195_000,
            infantPricePkr: 72_000,
          },
        },
      }

      const html = renderToStaticMarkup(
        React.createElement(UmrahOptionBookingDrawer, {
          open: true,
          onOpenChange: vi.fn(),
          flight: sampleFlight,
          option: splitWinnerOption,
          initialRoomType: "double",
          initialPassengers: { adults: 3, children: 0, infants: 1 },
        })
      )

      // Vendor B doubleMultiple: 2 rejects 3 adults despite Vendor A's lenient doubleMultiple: 1
      expect(html).toContain("Room Occupancy Multiple Required")
      expect(html).toContain("exact multiples of 2 pilgrims")
      expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/)

      // Vendor B CWB (195,000) and Infant (72,000) fares render instead of Vendor A's (150,000 / 40,000)
      expect(html).toContain("195,000")
      expect(html).toContain("72,000")
      expect(html).not.toContain("150,000")
      expect(html).not.toContain("40,000")
      // 3 * 395,000 + 1 * 72,000 = 1,257,000
      expect(html).toContain("1,257,000")

      // Explicit zero on Vendor B hides CWB stepper and shows On Request for infant
      const unpricedVendorBOption: PublicFlightHotelOptionDto = {
        ...splitWinnerOption,
        tierWinners: {
          double: {
            ...splitWinnerOption.tierWinners!.double!,
            childWithoutBedPricePkr: 0,
            infantPricePkr: 0,
          },
        },
      }
      const unpricedHtml = renderToStaticMarkup(
        React.createElement(UmrahOptionBookingDrawer, {
          open: true,
          onOpenChange: vi.fn(),
          flight: sampleFlight,
          option: unpricedVendorBOption,
          initialRoomType: "double",
          initialPassengers: { adults: 2, children: 0, infants: 1 },
        })
      )
      expect(unpricedHtml).not.toContain("150,000")
      expect(unpricedHtml).not.toContain("40,000")
      expect(unpricedHtml).not.toContain("Children (No Bed")
      expect(unpricedHtml).toContain("Excl. On-Request Infant Fare")
    })

    it("GroupTicketBookingModal submits activeOffer.ticketId (backup) at 4 adults", async () => {
      const ticketWithBackup: PublicGroupTicketDto = {
        id: "tkt-primary",
        slug: "lhe-jed-sv735-primary",
        ticketCode: "ART-TK-PRIMARY",
        category: "umrah",
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineNameSnapshot: "Saudia",
        airline: {
          id: AIRLINE_SV_ID,
          name: "Saudia",
          iataCode: "SV",
          logoUrl: null,
          isDirectAvailable: true,
          isConnectingAvailable: false,
        },
        departureCity: {
          id: CITY_LHE_ID,
          cityName: "Lahore",
          name: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
        },
        outboundFlightNumber: "SV-735",
        outboundDate: "2027-02-10",
        outboundTime: "02:30",
        returnFlightNumber: "SV-736",
        returnDate: "2027-02-25",
        returnTime: "16:15",
        baggageAllowance: "30 KG",
        mealIncluded: false,
        totalSeats: 10,
        bookedSeats: 8,
        seatsRemaining: 2,
        status: "filling_fast",
        adultPricePkr: 140_000,
        childPricePkr: 130_000,
        infantPricePkr: 35_000,
        isFeatured: false,
        updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        backupOffers: [
          {
            ticketId: "tkt-backup",
            ticketCode: "ART-TK-BACKUP",
            seatsRemaining: 10,
            totalSeats: 20,
            adultPricePkr: 148_000,
            childPricePkr: 138_000,
            infantPricePkr: 38_000,
            baggageAllowance: "46 KG",
            mealIncluded: true,
          },
        ],
      }

      const spyAction = vi.fn(async () => ({
        success: true,
        referenceNumber: "ART-20261222-BKP1",
        agreedTotalPkr: 592_000,
      }))
      mockState.interceptPublicBooking = spyAction

      renderToStaticMarkup(
        React.createElement(GroupTicketBookingModal, {
          ticket: ticketWithBackup,
          open: true,
          hideTrigger: true,
          initialPassengers: { adults: 4, children: 0, infants: 0 },
        })
      )

      expect(mockState.capturedMutationFn).not.toBeNull()
      await mockState.capturedMutationFn!({
        adults: 4,
        children: 0,
        infants: 0,
        customerName: "Tariq Mahmood",
        customerCity: "Lahore",
        customerPhone: "03001234567",
        customerWhatsapp: "03001234567",
        customerEmail: "",
        specialRequests: "",
        honeypot: "",
      })

      expect(spyAction).toHaveBeenCalledTimes(1)
      expect(spyAction).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "group_ticket",
          ticketId: "tkt-backup",
          adults: 4,
        })
      )
    })

    it("UmrahFlightBoardCard renders scoped gift label and UmrahFlightOptionsMatrix renders Makkah & Madinah or similar + 3-leg split-stay caption", () => {
      const scopedCardHtml = renderToStaticMarkup(
        React.createElement(UmrahFlightBoardCard, {
          flight: {
            ...sampleFlight,
            includesZiyarat: true,
            hasOptionScopedGiftedInclusions: true,
            giftedInclusions: ["Free Makkah Ziyarat"],
          },
          isExpanded: false,
          onToggleExpand: vi.fn(),
          filters: createDefaultUmrahBoardFilters(),
          agencyWhatsapp: "923274029701",
          onOpenBookingDrawer: vi.fn(),
        })
      )
      expect(scopedCardHtml).toContain("Free Ziyarat on select hotels")
      expect(scopedCardHtml).not.toContain(">Ziyarat<")

      const matrixHtml = renderToStaticMarkup(
        React.createElement(UmrahFlightOptionsMatrix, {
          flight: {
            ...sampleFlight,
            hasOptionScopedGiftedInclusions: true,
          },
          options: [sampleOption],
          totalMatching: 1,
          agencyWhatsapp: "923274029701",
        })
      )
      const orSimilarCount = (matrixHtml.match(/>or similar</g) ?? []).length
      expect(orSimilarCount).toBeGreaterThanOrEqual(2)
      expect(matrixHtml).toContain("Split Stay · 4N Makkah → 7N Madinah → 4N Makkah")
    })
  })

  // -------------------------------------------------------------------------
  // Executable Server Action, Standby Failover, Active 307 & WeakMap Tickets
  // -------------------------------------------------------------------------
  describe("Executable Server Actions, Standby Failover, Active Sold-Out 307 & WeakMap Ticket Ranking", () => {
    function seedTwoVendorPackagesForRouting(options?: {
      vendorBSeats?: number
      vendorADoubleMultiple?: number
      vendorBDoubleMultiple?: number
      vendorAStandby?: boolean
      vendorBStandby?: boolean
      vendorASoldOut?: boolean
      vendorBSoldOut?: boolean
      vendorAReturnFlight?: string | null
      vendorBReturnFlight?: string | null
    }) {
      seedMatrixWorld()
      const pkgAId = "50000000-0000-4000-8000-0000000000a1"
      const pkgBId = "50000000-0000-4000-8000-0000000000b2"
      const depAId = "60000000-0000-4000-8000-0000000000a1"
      const depBId = "60000000-0000-4000-8000-0000000000b2"
      const vendorBSeats = options?.vendorBSeats ?? 12
      const vendorAReturn =
        options?.vendorAReturnFlight === undefined
          ? "SV-736"
          : options.vendorAReturnFlight
      const vendorBReturn =
        options?.vendorBReturnFlight === undefined
          ? "SV-736"
          : options.vendorBReturnFlight
      const keyA = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundDate: "2027-02-10",
        returnDate: "2027-02-25",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV-735",
        returnFlightNumber: vendorAReturn,
      })
      const keyB = buildNormalizedCanonicalFlightKey({
        gatewayCode: "LHE",
        arrivalAirportCode: "JED",
        outboundDate: "2027-02-10",
        returnDate: "2027-02-25",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV-735",
        returnFlightNumber: vendorBReturn,
      })

      mockState.packages = [
        {
          id: pkgAId,
          slug: "15-days-lahore-sv735-2027-02-10-vendora1",
          title: "15 Days Vendor A Umrah",
          tier: "gold",
          packageMode: "with_flight",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 7,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: HOTEL_SWISS_ID,
          madinahHotelId: HOTEL_ANWAR_ID,
          makkahHotelNameSnapshot: "Swissotel Makkah",
          makkahDistanceMeters: 150,
          makkahStars: 5,
          makkahIsShuttle: false,
          madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
          madinahDistanceMeters: 120,
          madinahStars: 5,
          madinahIsShuttle: false,
          makkahOrSimilar: false,
          madinahOrSimilar: false,
          stayLegsJson: null,
          roomOccupancyRulesJson: {
            doubleMultiple: options?.vendorADoubleMultiple ?? 1,
            tripleMultiple: 1,
            quadMultiple: 1,
            quintMultiple: 1,
          },
          inFlightMealIncluded: false,
          includesVisa: true,
          includesTransport: false,
          includesZiyarat: false,
          sharingPricePkr: 300_000,
          quintPricePkr: 315_000,
          quadPricePkr: 330_000,
          triplePricePkr: 375_000,
          doublePricePkr: 440_000,
          childWithoutBedPricePkr: 150_000,
          infantPricePkr: 45_000,
          isFeatured: false,
          isActive: true,
          isCuratedInStudio: false,
          hasCustomMarkup: false,
          visibilityMode: options?.vendorAStandby ? "backup_standby" : "live",
          sortOrder: 1,
          supplierId: SUP_JINNAH_ID,
          vendorExternalRef: "jinnah:fg:a1",
          netSharingPkr: 295_000,
          netQuintPkr: 310_000,
          netQuadPkr: 325_000,
          netTriplePkr: 370_000,
          netDoublePkr: 435_000,
          netChildWithoutBedPkr: 145_000,
          netInfantPkr: 40_000,
          markupMode: "fixed_pkr",
          markupValue: 0,
          giftedInclusions: [],
          highlights: [],
          multiHotelOptions: [],
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
        {
          id: pkgBId,
          slug: "15-days-lahore-sv735-2027-02-10-vendorb2",
          title: "15 Days Vendor B Umrah",
          tier: "gold",
          packageMode: "with_flight",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 7,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: HOTEL_PULLMAN_ID,
          madinahHotelId: HOTEL_ANWAR_ID,
          makkahHotelNameSnapshot: "Pullman Zamzam Makkah",
          makkahDistanceMeters: 200,
          makkahStars: 5,
          makkahIsShuttle: false,
          madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
          madinahDistanceMeters: 120,
          madinahStars: 5,
          madinahIsShuttle: false,
          makkahOrSimilar: true,
          madinahOrSimilar: true,
          stayLegsJson: SPLIT_STAYS_3_LEG,
          roomOccupancyRulesJson: {
            doubleMultiple: options?.vendorBDoubleMultiple ?? 2,
            tripleMultiple: 3,
            quadMultiple: 4,
            quintMultiple: 5,
          },
          inFlightMealIncluded: true,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          sharingPricePkr: 310_000,
          quintPricePkr: 325_000,
          quadPricePkr: 340_000,
          triplePricePkr: 365_000,
          doublePricePkr: 395_000,
          childWithoutBedPricePkr: 195_000,
          infantPricePkr: 72_000,
          isFeatured: false,
          isActive: true,
          isCuratedInStudio: false,
          hasCustomMarkup: false,
          visibilityMode: options?.vendorBStandby ? "backup_standby" : "live",
          sortOrder: 2,
          supplierId: SUP_UPSKY_ID,
          vendorExternalRef: "upsky:fg:b2",
          netSharingPkr: 305_000,
          netQuintPkr: 320_000,
          netQuadPkr: 335_000,
          netTriplePkr: 360_000,
          netDoublePkr: 390_000,
          netChildWithoutBedPkr: 190_000,
          netInfantPkr: 65_000,
          markupMode: "fixed_pkr",
          markupValue: 0,
          giftedInclusions: ["Free Makkah Ziyarat"],
          highlights: [],
          multiHotelOptions: [],
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
      ]

      mockState.departures = [
        {
          id: depAId,
          packageId: pkgAId,
          batchCode: "JNH-A1",
          departureCityId: CITY_LHE_ID,
          departureDate: "2027-02-10",
          returnDate: "2027-02-25",
          totalSeats: 40,
          bookedSeats: options?.vendorASoldOut ? 40 : 0,
          status: options?.vendorASoldOut ? "sold_out" : "open",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          outboundFlightNumber: "SV-735",
          returnFlightNumber: vendorAReturn,
          flightScheduleSummary: null,
          routingNote: "LHE-JED-LHE",
          baggageAllowance: "30 KG",
          outboundBaggageKg: 30,
          returnBaggageKg: 30,
          canonicalFlightKey: keyA,
          vendorExternalRef: "jinnah:dep:a1",
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
        {
          id: depBId,
          packageId: pkgBId,
          batchCode: "UPK-B2",
          departureCityId: CITY_LHE_ID,
          departureDate: "2027-02-10",
          returnDate: "2027-02-25",
          totalSeats: Math.max(vendorBSeats, 1),
          bookedSeats: options?.vendorBSoldOut ? Math.max(vendorBSeats, 1) : 0,
          status: options?.vendorBSoldOut ? "sold_out" : "open",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          outboundFlightNumber: "SV-735",
          returnFlightNumber: vendorBReturn,
          flightScheduleSummary: null,
          routingNote: "LHE-JED-LHE",
          baggageAllowance: "46 KG",
          outboundBaggageKg: 46,
          returnBaggageKg: 46,
          canonicalFlightKey: keyB,
          vendorExternalRef: "upsky:dep:b2",
          lastSyncedAt: new Date("2026-12-20T10:00:00.000Z"),
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
        },
      ]

      return { pkgAId, pkgBId, depAId, depBId }
    }

    it("createInstantCatalogBookingAction enforces whole-room multiples and excludes infants & CWB from hotelBedCount", async () => {
      const { pkgBId, depBId } = seedTwoVendorPackagesForRouting({
        vendorBDoubleMultiple: 2,
      })
      const baseInput = {
        kind: "umrah_package" as const,
        packageId: pkgBId,
        departureId: depBId,
        roomType: "double" as const,
        customerName: "Ahmed Raza",
        customerPhone: "03001234567",
        customerWhatsapp: "03001234567",
        customerCity: "Lahore",
        honeypot: "",
      }

      // Invalid: 3 adults in Double with doubleMultiple: 2
      const invalidRes = await createInstantCatalogBookingAction({
        ...baseInput,
        clientSubmissionId: "sub-instant-invalid-3",
        adults: 3,
        children: 0,
        childrenWithoutBed: 0,
        infants: 0,
      })
      expect(invalidRes.success).toBe(false)
      expect(invalidRes.error).toContain("exact multiples of 2")
      expect(mockState.insertedApplications).toHaveLength(0)

      // Valid: 4 adults in Double with doubleMultiple: 2
      const validFourRes = await createInstantCatalogBookingAction({
        ...baseInput,
        clientSubmissionId: "sub-instant-valid-4",
        adults: 4,
        children: 0,
        childrenWithoutBed: 0,
        infants: 0,
      })
      expect(validFourRes.success).toBe(true)
      expect(validFourRes.referenceNumber).toMatch(/^ART-/)
      expect(mockState.insertedApplications).toHaveLength(1)

      // Valid: 2 adults + 1 CWB + 1 infant in Double (hotelBedCount = 2, excludes CWB & infant)
      const validFamilyRes = await createInstantCatalogBookingAction({
        ...baseInput,
        clientSubmissionId: "sub-instant-valid-fam",
        adults: 2,
        children: 0,
        childrenWithoutBed: 1,
        infants: 1,
      })
      expect(validFamilyRes.success).toBe(true)
      expect(validFamilyRes.referenceNumber).toMatch(/^ART-/)
      expect(mockState.insertedApplications).toHaveLength(2)
    })

    it("submitGroupBookingApplication enforces Vendor B whole-room multiples, routes cross-vendor optionCode to pkgB/depB, and validates seats against depB", async () => {
      const { pkgAId, pkgBId, depAId, depBId } =
        seedTwoVendorPackagesForRouting({
          vendorADoubleMultiple: 1,
          vendorBDoubleMultiple: 2,
          vendorBSeats: 6,
        })

      // Discover Vendor B's real matrix optionCode (Pullman Zamzam Makkah) from queryPublicFlightHotelOptions
      const matrixOpts = await queryPublicFlightHotelOptions(
        "15-days-lahore-sv735-2027-02-10-vendora1"
      )
      const vendorBOption = matrixOpts?.options.find((opt) =>
        opt.makkahHotelName.toLowerCase().includes("pullman")
      )
      expect(vendorBOption).toBeDefined()
      const vendorBOptionCode = vendorBOption!.optionCode

      const baseGroupInput = {
        groupPackageId: pkgAId,
        groupDepartureId: depAId,
        roomOccupancyTier: "double" as const,
        selectedHotelOptionCode: vendorBOptionCode,
        contact: {
          customerName: "Salman Khan",
          customerPhone: "03001234567",
          customerWhatsapp: "03001234567",
          customerCity: "Lahore",
        },
      }

      // 1. Rejects 3 adults in Double because Vendor B enforces doubleMultiple: 2 (even though Vendor A has 1!)
      const invalidMultiple = await submitGroupBookingApplication({
        ...baseGroupInput,
        clientSubmissionId: "sub-grp-invalid-3",
        passengers: {
          adults: 3,
          children: 0,
          childrenWithoutBed: 0,
          infants: 0,
        },
      })
      expect(invalidMultiple.success).toBe(false)
      expect(invalidMultiple.error).toContain("exact multiples of 2")
      expect(mockState.insertedApplications).toHaveLength(0)

      // 2. Rejects 8 adults because depB only has 6 seats (even though depA has 40 seats!)
      const overDepBSeats = await submitGroupBookingApplication({
        ...baseGroupInput,
        clientSubmissionId: "sub-grp-over-depb",
        passengers: {
          adults: 8,
          children: 0,
          childrenWithoutBed: 0,
          infants: 0,
        },
      })
      expect(overDepBSeats.success).toBe(false)
      expect(overDepBSeats.error).toMatch(/seat|capacity|remain/i)
      expect(mockState.insertedApplications).toHaveLength(0)

      // 3. Valid 4 adults persists Vendor B IDs (pkgB, depB, supplierId, airlineId) and inclusions
      const validCrossVendor = await submitGroupBookingApplication({
        ...baseGroupInput,
        clientSubmissionId: "sub-grp-valid-b",
        passengers: {
          adults: 4,
          children: 0,
          childrenWithoutBed: 0,
          infants: 0,
        },
      })
      expect(validCrossVendor.success).toBe(true)
      expect(mockState.insertedApplications).toHaveLength(1)
      const inserted = mockState.insertedApplications[0]!
      expect(inserted.packageOptionId).toBe(pkgBId)
      expect(inserted.flightGroupId).toBe(depBId)
      expect(inserted.supplierId).toBe(SUP_UPSKY_ID)
      expect(inserted.preferredAirlineId).toBe(AIRLINE_SV_ID)
      expect(inserted.includeTransport).toBe(true)
      expect(inserted.includeZiyarat).toBe(true)
    })

    it("hides backup_standby while live sibling is open and promotes it onto the matrix when live is sold out", async () => {
      const { pkgAId, pkgBId } = seedTwoVendorPackagesForRouting({
        vendorAStandby: false,
        vendorBStandby: true,
        vendorASoldOut: false,
      })

      // Live Vendor A is open -> matrix serves Vendor A, hiding standby Vendor B
      const openSnapshot = await getPublicUmrahMatrixSnapshot()
      expect(openSnapshot.flights).toHaveLength(1)
      expect(openSnapshot.flights[0]!.packageId).toBe(pkgAId)

      // Mark Vendor A sold out -> backup_standby Vendor B auto-promotes!
      invalidateFlightMatrixCache()
      mockState.departures[0] = {
        ...mockState.departures[0]!,
        bookedSeats: 40,
        status: "sold_out",
      }
      const failoverSnapshot = await getPublicUmrahMatrixSnapshot()
      expect(failoverSnapshot.flights).toHaveLength(1)
      expect(failoverSnapshot.flights[0]!.packageId).toBe(pkgBId)
      expect(failoverSnapshot.flights[0]!.seatsRemaining).toBe(12)
    })

    it("fails over active sold-out packages via 307 (including ANY return-flight compatibility) inside both redirect helper and detail page RSC", async () => {
      // Active sold-out Vendor A has ANY return flight; open sibling Vendor B has concrete SV-736
      mockState.redirectHandler = (table, selectShape) => {
        if (
          table === schema.umrahPackageOptions &&
          selectShape &&
          "canonicalFlightKey" in selectShape
        ) {
          return [
            {
              id: "pkg-active-soldout",
              slug: "15-days-lahore-sv735-2027-02-10-dead9999",
              supplierId: SUP_JINNAH_ID,
              isPublished: true,
              archivedAt: null,
              expiredRedirectSlug: null,
              flightGroupId: "fg-active-soldout",
              packageMode: "with_flight",
              durationDays: 15,
              totalMakkahNights: 7,
              totalMadinahNights: 7,
              airportCode: "LHE",
              canonicalFlightKey:
                "LHE:JED:2027-02-10:2027-02-25:SV:SV735:ANY:with_flight",
              status: "sold_out",
              departureDate: "2027-02-10",
              totalSeats: 20,
              bookedSeats: 20,
              localUnconfirmedHolds: 0,
              fgArchivedAt: null,
            },
          ]
        }
        if (
          table === schema.umrahPackageOptions &&
          selectShape &&
          "packageId" in selectShape &&
          "slug" in selectShape
        ) {
          return [
            {
              packageId: "pkg-open-concrete",
              slug: "15-days-lahore-sv735-2027-02-10-live8888",
              canonicalFlightKey:
                "LHE:JED:2027-02-10:2027-02-25:SV:SV735:SV736:with_flight",
            },
          ]
        }
        return undefined
      }

      expect(
        await resolveInactiveUmrahPackageRedirectBySlug(
          "15-days-lahore-sv735-2027-02-10-dead9999"
        )
      ).toEqual({
        statusCode: 307,
        targetPath: "/umrah-packages/15-days-lahore-sv735-2027-02-10-live8888",
      })

      // Also verify UmrahPackageDetailPage RSC issues 307 redirect() instead of 308 permanentRedirect()
      mockState.redirectHandler = null
      seedTwoVendorPackagesForRouting({
        vendorASoldOut: true,
        vendorBSoldOut: false,
        vendorAReturnFlight: null,
        vendorBReturnFlight: "SV-736",
      })
      await expect(
        UmrahPackageDetailPage({
          params: Promise.resolve({
            slug: "15-days-lahore-sv735-2027-02-10-vendora1",
          }),
        })
      ).rejects.toThrow(
        "NEXT_REDIRECT:307:/umrah-packages/15-days-lahore-sv735-2027-02-10-vendorb2"
      )
    })

    it("ranks getPublicGroupTickets via WeakMap so direct (priorityRank 10) beats reseller (priorityRank 50) on equal fare, masks backup codes to ART-, and leaks zero vendor/net fields", async () => {
      const supResellerId = "30000000-0000-4000-8000-000000000099"
      mockState.airlines = [
        {
          id: AIRLINE_SV_ID,
          name: "Saudia",
          iataCode: "SV",
          logoUrl: "/airlines/sv.png",
          isDirectAvailable: true,
          isConnectingAvailable: false,
        },
      ]
      mockState.cities = [
        {
          id: CITY_LHE_ID,
          cityName: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
          isActive: true,
        },
      ]
      mockState.suppliers = [
        {
          id: SUP_JINNAH_ID,
          name: "Jinnah Travels",
          slug: "jinnah",
          codePrefix: "JNH",
          vendorAdapter: "jinnah_mcp",
          supplierTier: "direct",
          priorityRank: 10,
          umrahMarkupMode: "fixed_pkr",
          umrahMarkupValue: 0,
          ticketMarkupMode: "fixed_pkr",
          ticketMarkupValue: 0,
          commissionDeductionPkr: 0,
          autoUpdatePublishedOnSync: false,
          isActive: true,
        },
        {
          id: supResellerId,
          name: "ThirdParty Reseller",
          slug: "reseller",
          codePrefix: "RHM",
          vendorAdapter: "rahimia_mcp",
          supplierTier: "reseller",
          priorityRank: 50,
          umrahMarkupMode: "fixed_pkr",
          umrahMarkupValue: 0,
          ticketMarkupMode: "fixed_pkr",
          ticketMarkupValue: 0,
          commissionDeductionPkr: 0,
          autoUpdatePublishedOnSync: false,
          isActive: true,
        },
      ]
      mockState.groupTickets = [
        {
          id: "tkt-reseller",
          slug: "lhe-jed-sv735-reseller",
          ticketCode: "RHM-9901",
          category: "umrah",
          isRoundTrip: true,
          departureCityId: CITY_LHE_ID,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineId: AIRLINE_SV_ID,
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV-735",
          outboundDate: "2027-02-10",
          outboundTime: "02:30",
          returnFlightNumber: "SV-736",
          returnDate: "2027-02-25",
          returnTime: "16:15",
          baggageAllowance: "46 KG",
          mealIncluded: true,
          totalSeats: 30,
          bookedSeats: 5,
          status: "open",
          adultPricePkr: 145_000,
          childPricePkr: 135_000,
          infantPricePkr: 35_000,
          isFeatured: false,
          isActive: true,
          sortOrder: 1,
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
          supplierId: supResellerId,
          visibilityMode: "live",
        },
        {
          id: "tkt-direct",
          slug: "lhe-jed-sv735-direct",
          ticketCode: "JNH-4401",
          category: "umrah",
          isRoundTrip: true,
          departureCityId: CITY_LHE_ID,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineId: AIRLINE_SV_ID,
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV 0735",
          outboundDate: "2027-02-10",
          outboundTime: "02:30",
          returnFlightNumber: "SV-736",
          returnDate: "2027-02-25",
          returnTime: "16:15",
          baggageAllowance: "30 KG",
          mealIncluded: false,
          totalSeats: 12,
          bookedSeats: 10,
          status: "filling_fast",
          adultPricePkr: 145_000,
          childPricePkr: 135_000,
          infantPricePkr: 35_000,
          isFeatured: false,
          isActive: true,
          sortOrder: 2,
          updatedAt: new Date("2026-12-20T10:00:00.000Z"),
          supplierId: SUP_JINNAH_ID,
          visibilityMode: "live",
        },
      ]

      const tickets = await getPublicGroupTickets()
      expect(tickets).toHaveLength(1)
      const winner = tickets[0]!
      // Direct (priority 10) beats reseller (priority 50) on equal 145,000 fare even with fewer seats
      expect(winner.id).toBe("tkt-direct")
      expect(winner.ticketCode.startsWith("ART-")).toBe(true)
      expect(winner.seatsRemaining).toBe(2)
      expect(winner.mealIncluded).toBe(false)
      expect(winner.baggageAllowance).toBe("30 KG")
      expect(winner.backupOffers).toHaveLength(1)
      expect(winner.backupOffers![0]!.ticketId).toBe("tkt-reseller")
      expect(winner.backupOffers![0]!.ticketCode?.startsWith("ART-")).toBe(true)

      const serialized = JSON.stringify(winner)
      for (const forbidden of [
        "supplierId",
        "supplierTier",
        "priorityRank",
        "netAdultPkr",
        "JNH-",
        "RHM-",
      ]) {
        expect(serialized).not.toContain(forbidden)
      }
    })
  })
})
