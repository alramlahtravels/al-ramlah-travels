// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { compactVendorPackagePayloadForStorage } from "@/lib/domain/vendor-sync-compact"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8")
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
  amenities: string[]
  allowsSharedRooms: boolean
  availableRoomTypes: string[]
  offersDining: boolean
  availableMealPlans: string[]
  sharingPriceSar: number
  roomPriceSar: number
  isFeatured: boolean
  isActive: boolean
  isVerified: boolean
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
  vendorExternalRef: string | null
  lastSyncedAt: Date | null
  updatedAt: Date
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

interface MockTicketRow {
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
  supplierId: string | null
  vendorExternalRef: string | null
  upstreamSource: string | null
  netAdultPkr: number | null
  netChildPkr: number | null
  netInfantPkr: number | null
  markupMode: "fixed_pkr" | "percent" | null
  markupValue: number | null
  hasCustomMarkup: boolean
  lastSyncedAt: Date | null
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  updatedAt: Date
}

interface MockAliasRow {
  id: string
  hotelId: string
  city: "makkah" | "madinah"
  aliasName: string
  normalizedAlias: string
  supplierId: string | null
  vendorHotelRef: string | null
}

interface MockSupplierRow {
  id: string
  name: string
  slug: string
  codePrefix: string
  vendorAdapter: "saer_mcp" | "upsky_mcp" | "tfc_mcp" | "jinnah_mcp" | "manual"
  umrahMarkupMode: "fixed_pkr" | "percent"
  umrahMarkupValue: number
  ticketMarkupMode: "fixed_pkr" | "percent"
  ticketMarkupValue: number
  commissionDeductionPkr: number
  autoUpdatePublishedOnSync: boolean
  isActive: boolean
}

const pgDialect = new PgDialect()

const mockState = vi.hoisted(() => ({
  authMode: "super_admin" as "unauthenticated" | "staff" | "super_admin",
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  packages: [] as MockPackageRow[],
  departures: [] as MockDepartureRow[],
  airlines: [] as Array<{
    id: string
    name: string
    iataCode: string
    logoUrl: string | null
    isDirectAvailable: boolean
  }>,
  cities: [] as Array<{
    id: string
    cityName: string
    airportCode: string
    isActive: boolean
  }>,
  hotels: [] as MockHotelRow[],
  hotelAliases: [] as MockAliasRow[],
  suppliers: [] as MockSupplierRow[],
  syncRows: [] as MockSyncItemRow[],
  tickets: [] as MockTicketRow[],
  suppliersMode: "ok" as "ok" | "throw",
  syncChunksCount: 0,
  onSyncQuery: null as (() => void) | null,
  indexNowCalls: [] as string[][],
  revalidateInventoryCalls: [] as unknown[],
  auditLogs: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ table: unknown; values: Record<string, unknown> }>,
  ingestOverride: null as
    | ((
        tx: unknown,
        payload: unknown,
        options?: { autoPublish?: boolean }
      ) => Promise<Record<string, unknown>>)
    | null,
}))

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
    const strings = query.params.filter(
      (p): p is string => typeof p === "string"
    )
    return { sqlText: query.sql, params: query.params, strings }
  } catch {
    return { sqlText: "", params: [], strings: [] }
  }
}

function resetMockState(): void {
  mockState.authMode = "super_admin"
  mockState.packages = []
  mockState.departures = []
  mockState.airlines = []
  mockState.cities = []
  mockState.hotels = []
  mockState.hotelAliases = []
  mockState.suppliers = []
  mockState.syncRows = []
  mockState.tickets = []
  mockState.suppliersMode = "ok"
  mockState.syncChunksCount = 0
  mockState.onSyncQuery = null
  mockState.indexNowCalls = []
  mockState.revalidateInventoryCalls = []
  mockState.auditLogs = []
  mockState.updates = []
  mockState.ingestOverride = null
}

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.48" }),
  cookies: async () => ({
    getAll: () => [],
    get: () => undefined,
    set: vi.fn(),
  }),
}))

vi.mock("next/cache", async () => {
  const actual =
    await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
  }
})

vi.mock("next/server", async () => {
  const actual =
    await vi.importActual<typeof import("next/server")>("next/server")
  return {
    ...actual,
    after: vi.fn((cb: () => unknown) => cb()),
  }
})

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/umrah-packages/from-lahore",
  useSearchParams: () => new URLSearchParams(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND")
  }),
  permanentRedirect: vi.fn((target: string) => {
    throw new Error(`NEXT_REDIRECT:${target}`)
  }),
}))

vi.mock("@/lib/seo/indexnow", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/seo/indexnow")>(
      "@/lib/seo/indexnow"
    )
  return {
    ...actual,
    notifyIndexNow: vi.fn(async (urls: readonly string[]) => {
      mockState.indexNowCalls.push([...urls])
      return { submitted: true }
    }),
  }
})

vi.mock("@/lib/seo/revalidate-public", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/seo/revalidate-public")
  >("@/lib/seo/revalidate-public")
  return {
    ...actual,
    revalidateInventorySeoPaths: vi.fn((opts) => {
      mockState.revalidateInventoryCalls.push(opts)
      actual.revalidateInventorySeoPaths(opts)
    }),
  }
})

vi.mock("@/lib/auth-guard", () => {
  const buildSession = (role: "staff" | "super_admin") => ({
    user: {
      id: mockState.actorId,
      name: role === "super_admin" ? "Mock Super Admin" : "Mock Desk Staff",
      email:
        role === "super_admin"
          ? "super@alramlahtravels.com"
          : "staff@alramlahtravels.com",
      role,
      mustChangePassword: false,
      isActive: true,
    },
  })

  return {
    getAuthenticatedAdminOrNull: vi.fn(async () => {
      if (mockState.authMode === "unauthenticated") return null
      return buildSession(mockState.authMode)
    }),
    requireAdmin: vi.fn(async () => {
      if (mockState.authMode === "unauthenticated") {
        throw new Error("Unauthorized: Authentication required.")
      }
      return buildSession(mockState.authMode)
    }),
    requireSuperAdmin: vi.fn(async () => {
      if (mockState.authMode !== "super_admin") {
        throw new Error(
          "Forbidden: Super Administrator privileges are required for this action."
        )
      }
      return buildSession("super_admin")
    }),
  }
})

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockState.auditLogs.push(entry)
  }),
}))

vi.mock("@/lib/rate-limit", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit")
  return {
    ...actual,
    enforceRateLimit: vi.fn(async () => ({
      allowed: true,
      remaining: 50,
      retryAfterSec: 0,
      resetAtEpochMs: Date.now() + 60_000,
    })),
  }
})

vi.mock("@/lib/domain/vendor-sync", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/domain/vendor-sync")
  >("@/lib/domain/vendor-sync")
  return {
    ...actual,
    ingestVendorSyncPayloadTx: vi.fn(async (tx, payload, options) => {
      if (mockState.ingestOverride) {
        return mockState.ingestOverride(tx, payload, options)
      }
      return actual.ingestVendorSyncPayloadTx(tx, payload, options)
    }),
  }
})

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")
  const { expandVendorPayloadHotelOptions } = await vi.importActual<
    typeof import("@/lib/domain/vendor-sync-compact")
  >("@/lib/domain/vendor-sync-compact")
  const { computeVendorRetailPricePkr } = await vi.importActual<
    typeof import("@/lib/domain/vendor-sync")
  >("@/lib/domain/vendor-sync")

  function mapV2Tier(tier: string): string {
    if (tier === "vip_5star") return "5_star"
    if (tier === "gold") return "4_star"
    if (tier === "silver" || tier === "bronze") return "3_star"
    return "economy"
  }

  function buildV2RowsFromMockState() {
    const fgs: Array<Record<string, unknown>> = []
    const opts: Array<Record<string, unknown>> = []
    const legs: Array<Record<string, unknown>> = []
    const depByPkgId = new Map<string, MockDepartureRow>()
    for (const d of mockState.departures) {
      if (!depByPkgId.has(d.packageId)) depByPkgId.set(d.packageId, d)
    }

    const toStarFromLabel = (
      hotelName: string,
      explicitStars: number | null | undefined
    ): number | null => {
      if (typeof explicitStars === "number" && explicitStars > 0) {
        return explicitStars
      }
      const lower = hotelName.toLowerCase()
      const hit = mockState.hotels.find(
        (h) =>
          h.name.toLowerCase() === lower ||
          h.name.toLowerCase().includes(lower) ||
          lower.includes(h.canonicalKey.replace(/-/g, " "))
      )
      return hit?.starRating ?? null
    }

    const matchHotelId = (
      explicitId: string | null,
      city: "makkah" | "madinah",
      hotelName: string
    ): string | null => {
      if (!explicitId) return null
      const rel = mockState.hotels.find(
        (h) => h.id === explicitId && h.city === city
      )
      if (!rel) return null
      const a = rel.name.toLowerCase().trim()
      const b = hotelName.toLowerCase().trim()
      return a === b || b.includes(a) || a.includes(b) ? rel.id : null
    }

    for (const p of mockState.packages) {
      const dep = depByPkgId.get(p.id) ?? null
      const fgId = dep?.id ?? p.id
      const sup = mockState.suppliers.find((s) => s.id === p.supplierId)
      const airline = mockState.airlines.find((a) => a.id === p.airlineId)
      const mode = sup?.umrahMarkupMode ?? p.markupMode ?? "fixed_pkr"
      const mVal = sup?.umrahMarkupValue ?? p.markupValue ?? 0
      const retailOf = (net: number | null | undefined, fallback: number) =>
        typeof net === "number" && net > 0
          ? computeVendorRetailPricePkr(net, mode, mVal)
          : fallback > 0
            ? fallback
            : null

      fgs.push({
        id: fgId,
        batchCode: dep?.batchCode ?? `ART-${p.id.slice(0, 6)}`,
        supplierId: p.supplierId ?? "00000000-0000-4000-8000-000000000099",
        vendorExternalRef: p.vendorExternalRef ?? `fg:${p.id}`,
        upstreamSource: null,
        canonicalFlightKey: null,
        packageMode: p.packageMode,
        departureCityId: dep?.departureCityId ?? null,
        arrivalAirportCode: "JED",
        airlineId: p.airlineId,
        airlineNameSnapshot: airline?.name ?? "Saudia",
        departureDate: dep?.departureDate ?? null,
        returnDate: dep?.returnDate ?? null,
        durationDays: p.durationDays,
        outboundFlightNo: dep?.outboundFlightNumber ?? "SV-701",
        outboundDepTime: "08:30",
        outboundArrTime: "12:15",
        outboundArrivesNextDay: false,
        returnFlightNo: dep?.returnFlightNumber ?? "SV-702",
        returnDepTime: "15:00",
        returnArrTime: "21:30",
        returnArrivesNextDay: false,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        segmentsJson: null,
        outboundBaggageKg: 46,
        returnBaggageKg: 46,
        handCarryKg: 7,
        baggageLabel: dep?.baggageAllowance ?? "46 Kg",
        inFlightMealIncluded: true,
        totalSeats: dep?.totalSeats ?? 40,
        bookedSeats: dep?.bookedSeats ?? 0,
        localUnconfirmedHolds: 0,
        seatsPlus: false,
        status: dep?.status ?? "open",
        visibilityMode: "live",
        archivedAt: null,
      })

      const syncRow = mockState.syncRows.find(
        (r) => r.publishedPackageId === p.id
      )
      const expanded = syncRow
        ? expandVendorPayloadHotelOptions(syncRow.payloadJson)
        : []

      if (expanded.length > 0) {
        expanded.forEach((exp, idx) => {
          const optId =
            idx === 0
              ? p.id
              : `${p.id.slice(0, 24)}${p.id.slice(-4)}0000${String(idx + 1).padStart(4, "0")}`
          const mName = exp.makkahHotel?.name ?? "Makkah Hotel"
          const mdName = exp.madinahHotel?.name ?? null
          const mStars = toStarFromLabel(mName, exp.makkahHotel?.stars)
          const mdStars = mdName
            ? toStarFromLabel(mdName, exp.madinahHotel?.stars)
            : null
          const sharing = retailOf(exp.trueNetPkr?.sharing, p.sharingPricePkr)
          const quint = retailOf(exp.trueNetPkr?.quint, p.quintPricePkr)
          const quad = retailOf(exp.trueNetPkr?.quad, p.quadPricePkr)
          const triple = retailOf(exp.trueNetPkr?.triple, p.triplePricePkr)
          const dbl = retailOf(exp.trueNetPkr?.double, p.doublePricePkr)
          const lead =
            [sharing, quint, quad, triple, dbl].find(
              (v): v is number => typeof v === "number" && v > 0
            ) ?? null
          const optTier =
            mStars === 5
              ? "5_star"
              : mStars === 4
                ? "4_star"
                : mStars === 3
                  ? "3_star"
                  : mapV2Tier(p.tier)
          opts.push({
            id: optId,
            flightGroupId: fgId,
            slug: p.slug,
            optionCode: `OPT-${(optId.replace(/-/g, "").slice(-8)).toUpperCase()}`,
            title: exp.title || p.title,
            tier: optTier,
            supplierId: p.supplierId ?? "00000000-0000-4000-8000-000000000099",
            vendorExternalRef: exp.optionRef,
            rawOptionRef: exp.optionRef,
            upstreamSource: null,
            priceBasis: "b2b_net",
            comTypeFlag: null,
            commissionDeductionPkr: 0,
            totalMakkahNights: exp.makkahNights || p.makkahNights,
            totalMadinahNights: exp.madinahNights || p.madinahNights,
            hotelMealPlan: "room_only",
            includesVisa: p.includesVisa,
            includesTransport: p.includesTransport,
            includesZiyarat: p.includesZiyarat,
            giftedInclusions: p.giftedInclusions ?? [],
            roomOccupancyRulesJson: null,
            isLeadOption: idx === 0,
            isFeatured: p.isFeatured,
            isPublished: p.isActive,
            visibilityMode: "live",
            seoIndexable: true,
            sharingPkr: sharing,
            quintPkr: quint,
            quadPkr: quad,
            triplePkr: triple,
            doublePkr: dbl,
            cwbPkr:
              exp.trueNetPkr?.childWithoutBed !== null &&
              exp.trueNetPkr?.childWithoutBed !== undefined
                ? retailOf(
                    exp.trueNetPkr.childWithoutBed,
                    p.childWithoutBedPricePkr
                  )
                : p.childWithoutBedPricePkr || null,
            infantPkr:
              exp.trueNetPkr?.infant !== null &&
              exp.trueNetPkr?.infant !== undefined
                ? exp.trueNetPkr.infant
                : p.infantPricePkr || null,
            leadPricePkr: lead,
            netSharingPkr: exp.trueNetPkr?.sharing ?? null,
            netQuintPkr: exp.trueNetPkr?.quint ?? null,
            netQuadPkr: exp.trueNetPkr?.quad ?? null,
            netTriplePkr: exp.trueNetPkr?.triple ?? null,
            netDoublePkr: exp.trueNetPkr?.double ?? null,
            netCwbPkr: exp.trueNetPkr?.childWithoutBed ?? null,
            netInfantPkr: exp.trueNetPkr?.infant ?? null,
            customMarkupMode: p.markupMode,
            customMarkupValue: p.markupValue,
            lockRetailPrices: p.hasCustomMarkup,
            lockCuratedHotels: p.isCuratedInStudio,
            lastSyncedAt: p.lastSyncedAt,
            archivedAt: null,
          })
          legs.push({
            packageOptionId: optId,
            legOrder: 1,
            city: "makkah",
            hotelId: matchHotelId(p.makkahHotelId, "makkah", mName),
            hotelNameSnapshot: mName,
            starsSnapshot: mStars,
            distanceMetersSnapshot: exp.makkahHotel?.distanceMeters ?? null,
            isShuttle: Boolean(exp.makkahHotel?.isShuttle),
            propertyGuarantee:
              mName.toLowerCase().includes("or similar") ||
              Boolean(exp.makkahHotel?.orSimilar)
                ? "or_similar_pool"
                : "exact",
            nights: exp.makkahNights || p.makkahNights,
          })
          if (mdName) {
            legs.push({
              packageOptionId: optId,
              legOrder: 2,
              city: "madinah",
              hotelId: matchHotelId(p.madinahHotelId, "madinah", mdName),
              hotelNameSnapshot: mdName,
              starsSnapshot: mdStars,
              distanceMetersSnapshot: exp.madinahHotel?.distanceMeters ?? null,
              isShuttle: Boolean(exp.madinahHotel?.isShuttle),
              propertyGuarantee:
                mdName.toLowerCase().includes("or similar") ||
                Boolean(exp.madinahHotel?.orSimilar)
                  ? "or_similar_pool"
                  : "exact",
              nights: exp.madinahNights || p.madinahNights,
            })
          }
        })
      } else {
        const lead =
          [
            p.sharingPricePkr,
            p.quintPricePkr,
            p.quadPricePkr,
            p.triplePricePkr,
            p.doublePricePkr,
          ].find((v) => v > 0) ?? null
        opts.push({
          id: p.id,
          flightGroupId: fgId,
          slug: p.slug,
          optionCode: `OPT-${p.id.replace(/-/g, "").slice(-8).toUpperCase()}`,
          title: p.title,
          tier: mapV2Tier(p.tier),
          supplierId: p.supplierId ?? "00000000-0000-4000-8000-000000000099",
          vendorExternalRef: p.vendorExternalRef ?? `opt:${p.id}`,
          rawOptionRef: p.vendorExternalRef ?? `opt:${p.id}`,
          upstreamSource: null,
          priceBasis: "b2b_net",
          comTypeFlag: null,
          commissionDeductionPkr: 0,
          totalMakkahNights: p.makkahNights,
          totalMadinahNights: p.madinahNights,
          hotelMealPlan: "room_only",
          includesVisa: p.includesVisa,
          includesTransport: p.includesTransport,
          includesZiyarat: p.includesZiyarat,
          giftedInclusions: p.giftedInclusions ?? [],
          roomOccupancyRulesJson: null,
          isLeadOption: true,
          isFeatured: p.isFeatured,
          isPublished: p.isActive,
          visibilityMode: "live",
          seoIndexable: true,
          sharingPkr: p.sharingPricePkr || null,
          quintPkr: p.quintPricePkr || null,
          quadPkr: p.quadPricePkr || null,
          triplePkr: p.triplePricePkr || null,
          doublePkr: p.doublePricePkr || null,
          cwbPkr: p.childWithoutBedPricePkr || null,
          infantPkr: p.infantPricePkr || null,
          leadPricePkr: lead,
          netSharingPkr: p.netSharingPkr,
          netQuintPkr: p.netQuintPkr,
          netQuadPkr: p.netQuadPkr,
          netTriplePkr: p.netTriplePkr,
          netDoublePkr: p.netDoublePkr,
          netCwbPkr: p.netChildWithoutBedPkr,
          netInfantPkr: p.netInfantPkr,
          customMarkupMode: p.markupMode,
          customMarkupValue: p.markupValue,
          lockRetailPrices: p.hasCustomMarkup,
          lockCuratedHotels: p.isCuratedInStudio,
          lastSyncedAt: p.lastSyncedAt,
          archivedAt: null,
        })
        if (p.makkahHotelNameSnapshot) {
          legs.push({
            packageOptionId: p.id,
            legOrder: 1,
            city: "makkah",
            hotelId: p.makkahHotelId,
            hotelNameSnapshot: p.makkahHotelNameSnapshot,
            starsSnapshot: p.makkahStars,
            distanceMetersSnapshot: p.makkahDistanceMeters,
            isShuttle: p.makkahIsShuttle,
            propertyGuarantee: "exact",
            nights: p.makkahNights,
          })
        }
        if (p.madinahHotelNameSnapshot) {
          legs.push({
            packageOptionId: p.id,
            legOrder: 2,
            city: "madinah",
            hotelId: p.madinahHotelId,
            hotelNameSnapshot: p.madinahHotelNameSnapshot,
            starsSnapshot: p.madinahStars,
            distanceMetersSnapshot: p.madinahDistanceMeters,
            isShuttle: p.madinahIsShuttle,
            propertyGuarantee: "exact",
            nights: p.madinahNights,
          })
        }
      }
    }

    return { fgs, opts, legs }
  }

  function resolveTableRows(
    table: unknown,
    whereExpr: unknown,
    limitCount: number | null,
    isCountQuery: boolean,
    selectShape?: Record<string, unknown>
  ): unknown[] {
    const { sqlText, params, strings } = inspectWhereParams(whereExpr)

    if (table === mockedSchema.umrahFlightGroups) {
      const { fgs } = buildV2RowsFromMockState()
      let rows = [...fgs]
      if (sqlText.includes('"status" !=')) {
        rows = rows.filter((f) => f.status !== "closed")
      }
      if (sqlText.includes('"umrah_flight_groups"."id" in') && strings.length > 0) {
        const idSet = new Set(strings)
        rows = rows.filter((f) => idSet.has(String(f.id)))
      } else if (sqlText.includes('"umrah_flight_groups"."id" =') && strings.length > 0) {
        rows = rows.filter((f) => f.id === strings[0])
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.umrahPackageOptions) {
      const { fgs, opts } = buildV2RowsFromMockState()
      let rows = [...opts]
      if (sqlText.includes('"is_published" = true')) {
        rows = rows.filter((o) => o.isPublished === true)
      } else if (sqlText.includes('"is_published" = false')) {
        rows = rows.filter((o) => o.isPublished === false)
      }
      const idOrSlugSet = new Set(strings.map((s) => s.toLowerCase()))
      if (
        (sqlText.includes('"umrah_package_options"."id" =') ||
          sqlText.includes('"umrah_package_options"."id" in') ||
          sqlText.includes('"umrah_package_options"."slug" =') ||
          sqlText.includes('"umrah_package_options"."flight_group_id" in') ||
          sqlText.includes('"umrah_package_options"."flight_group_id" =')) &&
        idOrSlugSet.size > 0
      ) {
        const matched = rows.filter(
          (o) =>
            idOrSlugSet.has(String(o.id).toLowerCase()) ||
            idOrSlugSet.has(String(o.slug).toLowerCase()) ||
            idOrSlugSet.has(String(o.flightGroupId).toLowerCase())
        )
        rows = matched
      }
      if (isCountQuery) {
        if (selectShape && "totalPackages" in selectShape) {
          return [
            {
              totalPackages: opts.length,
              activeCount: opts.filter((o) => o.isPublished === true).length,
            },
          ]
        }
        return [{ count: rows.length }]
      }
      if (selectShape && "opt" in selectShape && "fg" in selectShape) {
        const joined = rows.map((opt) => {
          const fg =
            fgs.find((f) => f.id === opt.flightGroupId) ?? fgs[0] ?? null
          const airline = mockState.airlines.find((a) => a.id === fg?.airlineId)
          const depCity = mockState.cities.find(
            (c) => c.id === fg?.departureCityId
          )
          const supplier = mockState.suppliers.find(
            (s) => s.id === opt.supplierId
          )
          return {
            opt,
            fg,
            airline: airline ?? null,
            departureCity: depCity ?? null,
            supplier: supplier ?? null,
          }
        })
        return limitCount !== null ? joined.slice(0, limitCount) : joined
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.umrahPackageStayLegs) {
      const { legs } = buildV2RowsFromMockState()
      let rows = [...legs]
      if (
        sqlText.includes('"umrah_package_stay_legs"."package_option_id" in') &&
        strings.length > 0
      ) {
        const idSet = new Set(strings)
        rows = rows.filter((l) => idSet.has(String(l.packageOptionId)))
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.groupPackages) {
      let rows = [...mockState.packages]
      if (sqlText.includes('"is_active" =')) {
        if (sqlText.includes('"is_active" = true') || params.includes(true)) {
          rows = rows.filter((p) => p.isActive)
        } else if (
          sqlText.includes('"is_active" = false') ||
          params.includes(false)
        ) {
          rows = rows.filter((p) => !p.isActive)
        }
      }
      const idOrSlugSet = new Set(strings.map((s) => s.toLowerCase()))
      if (
        (sqlText.includes('"group_packages"."id"') ||
          sqlText.includes('"group_packages"."slug"')) &&
        idOrSlugSet.size > 0
      ) {
        const matched = rows.filter(
          (p) =>
            idOrSlugSet.has(p.id.toLowerCase()) ||
            idOrSlugSet.has(p.slug.toLowerCase())
        )
        if (
          sqlText.includes('"group_packages"."id" =') ||
          sqlText.includes('"group_packages"."slug" =') ||
          sqlText.includes('"group_packages"."id" in')
        ) {
          rows = matched
        }
      }
      if (isCountQuery) {
        if (selectShape && "totalPackages" in selectShape) {
          return [
            {
              totalPackages: mockState.packages.length,
              activeCount: mockState.packages.filter((p) => p.isActive).length,
            },
          ]
        }
        return [{ count: rows.length }]
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.groupDepartures) {
      let rows = [...mockState.departures]
      const pkgIds = new Set(
        mockState.packages
          .map((p) => p.id)
          .filter((id) => strings.includes(id))
      )
      if (pkgIds.size > 0 && sqlText.includes('"package_id"')) {
        rows = rows.filter((d) => pkgIds.has(d.packageId))
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.airlines) {
      return limitCount !== null
        ? mockState.airlines.slice(0, limitCount)
        : [...mockState.airlines]
    }

    if (table === mockedSchema.departureCities) {
      return limitCount !== null
        ? mockState.cities.slice(0, limitCount)
        : [...mockState.cities]
    }

    if (table === mockedSchema.hotels) {
      let rows = [...mockState.hotels]
      if (sqlText.includes('"is_verified" = true') || sqlText.includes('"is_verified" = $')) {
        if (sqlText.includes('"is_verified" = true')) {
          rows = rows.filter((h) => h.isVerified)
        }
      }
      if (sqlText.includes('"is_active" = true')) {
        rows = rows.filter((h) => h.isActive)
      }
      const cityHit = strings.find((s) => s === "makkah" || s === "madinah")
      if (cityHit && sqlText.includes('"city"')) {
        rows = rows.filter((h) => h.city === cityHit)
      }
      if (sqlText.includes('"hotels"."id" in') && strings.length > 0) {
        const idSet = new Set(strings)
        const byIds = rows.filter((h) => idSet.has(h.id))
        if (byIds.length > 0) rows = byIds
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.hotelAliases) {
      let rows = [...mockState.hotelAliases]
      if (sqlText.includes('"hotel_id" =') && strings.length > 0) {
        const idSet = new Set(strings)
        rows = rows.filter((a) => idSet.has(a.hotelId))
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.suppliers) {
      if (mockState.suppliersMode === "throw") {
        throw new Error("Simulated Neon primary matrix failure")
      }
      return limitCount !== null
        ? mockState.suppliers.slice(0, limitCount)
        : [...mockState.suppliers]
    }

    if (table === mockedSchema.vendorSyncItems) {
      mockState.syncChunksCount += 1
      mockState.onSyncQuery?.()
      let rows = [...mockState.syncRows]
      if (sqlText.includes('"status" =')) {
        const statusParam = strings.find((s) =>
          ["staged", "published", "dismissed", "removed_upstream"].includes(s)
        )
        if (statusParam) {
          rows = rows.filter((r) => r.status === statusParam)
        }
      }
      if (sqlText.includes('"published_package_id" =') && strings.length > 0) {
        const pkgSet = new Set(strings)
        rows = rows.filter(
          (r) => r.publishedPackageId && pkgSet.has(r.publishedPackageId)
        )
      } else if (
        sqlText.includes('"published_package_id" in') &&
        strings.length > 0
      ) {
        const pkgSet = new Set(strings)
        rows = rows.filter(
          (r) => r.publishedPackageId && pkgSet.has(r.publishedPackageId)
        )
      }
      if (isCountQuery) {
        return [{ count: rows.length }]
      }
      const mapped = rows.map((r) => {
        const sup = mockState.suppliers.find((s) => s.id === r.supplierId)
        const p = r.payloadJson as {
          title?: string
          packageMode?: string
          gatewayCode?: string
          originCode?: string
          destinationCode?: string
          sector?: string
          sectorSummary?: string
          airlineName?: string
          airlineIataCode?: string
          outboundFlight?: { flightNumber?: string; departureDate?: string }
          returnFlight?: { flightNumber?: string; departureDate?: string }
          outboundFlightNumber?: string
          returnFlightNumber?: string
          outboundDate?: string
          returnDate?: string
          seatsAvailable?: number
          makkahHotel?: { name?: string }
          madinahHotel?: { name?: string }
          trueNetPkr?: Record<string, unknown>
          hotelOptions?: unknown[]
          compactOptions?: unknown[]
        }
        return {
          ...r,
          supplierName: sup?.name ?? "Vendor",
          supplierCodePrefix: sup?.codePrefix ?? "VND",
          vendorAdapter: sup?.vendorAdapter ?? "saer_mcp",
          title: p.title ?? null,
          packageMode: p.packageMode ?? null,
          gatewayCode: p.gatewayCode ?? null,
          originCode: p.originCode ?? null,
          destinationCode: p.destinationCode ?? null,
          sector: p.sector ?? null,
          sectorSummary: p.sectorSummary ?? null,
          airlineName: p.airlineName ?? null,
          airlineIataCode: p.airlineIataCode ?? null,
          pkgOutboundFlight: p.outboundFlight?.flightNumber ?? null,
          pkgReturnFlight: p.returnFlight?.flightNumber ?? null,
          pkgDepartureDate: p.outboundFlight?.departureDate ?? null,
          pkgReturnDate: p.returnFlight?.departureDate ?? null,
          tktOutboundFlight: p.outboundFlightNumber ?? null,
          tktReturnFlight: p.returnFlightNumber ?? null,
          tktOutboundDate: p.outboundDate ?? null,
          tktReturnDate: p.returnDate ?? null,
          seatsRaw:
            p.seatsAvailable !== undefined ? String(p.seatsAvailable) : null,
          makkahHotelName: p.makkahHotel?.name ?? null,
          madinahHotelName: p.madinahHotel?.name ?? null,
          trueNetPkr: p.trueNetPkr ?? null,
          optionCount: Array.isArray(p.compactOptions)
            ? p.compactOptions.length
            : Array.isArray(p.hotelOptions)
              ? p.hotelOptions.length
              : 1,
        }
      })
      return limitCount !== null ? mapped.slice(0, limitCount) : mapped
    }

    if (table === mockedSchema.groupTickets) {
      const rows = [...mockState.tickets]
      if (isCountQuery) {
        if (selectShape && "totalTickets" in selectShape) {
          return [
            {
              totalTickets: mockState.tickets.length,
              activeCount: mockState.tickets.filter((t) => t.isActive).length,
            },
          ]
        }
        return [{ count: rows.length }]
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    return []
  }

  function createSelectChain(table: unknown, selectShape?: Record<string, unknown>) {
    let whereExpr: unknown = undefined
    let limitCount: number | null = null
    const isCountQuery =
      Boolean(selectShape) &&
      ("count" in selectShape! ||
        "totalPackages" in selectShape! ||
        "totalTickets" in selectShape!)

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
      ) => {
        try {
          const rows = resolveTableRows(
            table,
            whereExpr,
            limitCount,
            isCountQuery,
            selectShape
          )
          return Promise.resolve(rows).then(onfulfilled, onrejected)
        } catch (err) {
          return Promise.reject(err).then(onfulfilled, onrejected)
        }
      },
    }
    return chain
  }

  function createUpdateChain(table: unknown) {
    let updateValues: Record<string, unknown> = {}
    let whereExpr: unknown = undefined

    const chain = {
      set: (values: Record<string, unknown>) => {
        updateValues = values
        return chain
      },
      where: (expr: unknown) => {
        whereExpr = expr
        return chain
      },
      returning: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => {
        mockState.updates.push({ table, values: updateValues })
        const { strings } = inspectWhereParams(whereExpr)
        if (table === mockedSchema.hotels && strings[0]) {
          const hit = mockState.hotels.find((h) => h.id === strings[0])
          if (hit && typeof updateValues.sortOrder === "number") {
            hit.sortOrder = updateValues.sortOrder
          }
        }
        return Promise.resolve([]).then(onfulfilled, onrejected)
      },
    }
    return chain
  }

  const dbClient = {
    select: (shape?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, shape),
    }),
    update: (table: unknown) => createUpdateChain(table),
    execute: vi.fn(async () => ({ rows: [] })),
    query: {
      groupPackages: {
        findMany: vi.fn(async (opts?: { limit?: number; offset?: number }) => {
          const start = opts?.offset ?? 0
          const end = opts?.limit ? start + opts.limit : undefined
          return mockState.packages.slice(start, end).map((pkg) => ({
            ...pkg,
            slimMultiHotelOptions: pkg.multiHotelOptions,
            multiOptionsDbCount: Array.isArray(pkg.multiHotelOptions)
              ? pkg.multiHotelOptions.length
              : 0,
            airline:
              mockState.airlines.find((a) => a.id === pkg.airlineId) ?? null,
            supplier:
              mockState.suppliers.find((s) => s.id === pkg.supplierId) ?? null,
            makkahHotel:
              mockState.hotels.find((h) => h.id === pkg.makkahHotelId) ?? null,
            madinahHotel:
              mockState.hotels.find((h) => h.id === pkg.madinahHotelId) ?? null,
            departures: mockState.departures
              .filter((d) => d.packageId === pkg.id)
              .map((d) => ({
                ...d,
                departureCity:
                  mockState.cities.find((c) => c.id === d.departureCityId) ??
                  null,
              })),
          }))
        }),
      },
      groupTickets: {
        findMany: vi.fn(async (opts?: { limit?: number; offset?: number }) => {
          const start = opts?.offset ?? 0
          const end = opts?.limit ? start + opts.limit : undefined
          return mockState.tickets.slice(start, end).map((t) => ({
            ...t,
            airline:
              mockState.airlines.find((a) => a.id === t.airlineId) ?? null,
            departureCity:
              mockState.cities.find((c) => c.id === t.departureCityId) ?? null,
            supplier:
              mockState.suppliers.find((s) => s.id === t.supplierId) ?? null,
          }))
        }),
      },
    },
  }

  return {
    db: dbClient,
    activeDbDriver: "node-postgres",
    withTransaction: vi.fn(
      async <T>(cb: (tx: typeof dbClient) => Promise<T>): Promise<T> =>
        cb(dbClient)
    ),
  }
})

import { swapCatalogEntityOrderAction } from "@/app/actions/catalog"
import {
  loadStagedVendorSyncItemsPage,
  queryStagedVendorSyncItemsAction,
  queryStudioPackagesPageAction,
  queryStudioTicketsPageAction,
} from "@/app/actions/studio-queries"
import { getAdminFlightOptionsAction } from "@/app/actions/vendor-sync"
import { POST as vendorSyncPostRoute } from "@/app/api/admin/vendor-sync/route"
import { GET as getPublicFlightOptionsRoute } from "@/app/api/public/umrah-flights/[slug]/options/route"
import HotelDetailSpokePage from "@/app/(public)/hotels/[city]/[hotelSlug]/page"
import UmrahPackageDetailPage from "@/app/(public)/umrah-packages/[slug]/page"
import UmrahPackagesSlugFacetPage from "@/app/(public)/umrah-packages/[slug]/[facet]/page"
import { PackageWorkbenchClient } from "@/components/admin/studio/package-workbench-client"
import { VendorSyncInboxClient } from "@/components/admin/studio/vendor-sync-inbox-client"
import { GroupBookingModal } from "@/components/public/group-booking-modal"
import {
  collectSafeHotelGalleryUrls,
  HotelGalleryLightbox,
} from "@/components/public/hotel-gallery-lightbox"
import { HotelsCityExplorer } from "@/components/public/hotels-city-explorer"
import { HotelDetailSpokeView } from "@/components/seo/hotel-detail-spoke-view"
import {
  buildHotelItemListJsonLd,
  buildUmrahPackageJsonLd,
} from "@/lib/seo/json-ld"
import {
  deduplicateVerifiedHotels,
  getHotelDetailSpokeData,
  resolveHotelSpokeRedirectPath,
  type HotelDetailSpokeData,
} from "@/lib/seo/hotel-spokes"
import { isEphemeralDateHashPackageSlug } from "@/lib/seo/package-redirects"
import {
  buildCanonicalPackageIndexResolution,
  deduplicatePublicGroupTickets,
  resolveUmrahPackageSeoIndexing,
  type PublicGroupPackageDto,
  type PublicGroupTicketDto,
  type PublicHotelDto,
} from "@/lib/seo/public-queries"
import { revalidateInventorySeoPaths } from "@/lib/seo/revalidate-public"
import {
  doesFlightMatchTierFacet,
  getAllIndexableUmrahFacetSitemapEntries,
  getUmrahFacetPageData,
} from "@/lib/seo/umrah-facets"
import {
  formatHotelDisplayName,
  maskPublicVendorCode,
  normalizeFlightNumberKey,
} from "@/lib/umrah/display-formatters"
import {
  classifyUmrahDistanceBand,
  computeMatrixOptionCommissionDeltaPkr,
  getPublicUmrahMatrixSnapshot,
  invalidateFlightMatrixCache,
  loadSinglePackageEntries,
  parseUmrahBoardSearchParams,
  queryPublicFlightHotelOptions,
  queryPublicUmrahFlightBoard,
} from "@/lib/umrah/flight-matrix-engine"

const CITY_LHE_ID = "10000000-0000-4000-8000-000000000001"
const CITY_ISB_ID = "10000000-0000-4000-8000-000000000002"
const AIRLINE_SV_ID = "20000000-0000-4000-8000-000000000001"
const SUPPLIER_SAER_ID = "30000000-0000-4000-8000-000000000001"
const SUPPLIER_UPSKY_ID = "30000000-0000-4000-8000-000000000002"
const SUPPLIER_JINNAH_ID = "30000000-0000-4000-8000-000000000003"
const HOTEL_MK_ID = "40000000-0000-4000-8000-000000000001"
const HOTEL_MD_ID = "40000000-0000-4000-8000-000000000002"
const HOTEL_MK_ALT_ID = "40000000-0000-4000-8000-000000000003"

function seedBaseReferences(): void {
  mockState.airlines = [
    {
      id: AIRLINE_SV_ID,
      name: "Saudia",
      iataCode: "SV",
      logoUrl: "/airlines/sv.svg",
      isDirectAvailable: true,
    },
  ]
  mockState.cities = [
    {
      id: CITY_LHE_ID,
      cityName: "Lahore",
      airportCode: "LHE",
      isActive: true,
    },
    {
      id: CITY_ISB_ID,
      cityName: "Islamabad",
      airportCode: "ISB",
      isActive: true,
    },
  ]
  mockState.suppliers = [
    {
      id: SUPPLIER_SAER_ID,
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 15_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    },
    {
      id: SUPPLIER_UPSKY_ID,
      name: "UpSky Group",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 12_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 22_000,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    },
    {
      id: SUPPLIER_JINNAH_ID,
      name: "Jinnah Travels",
      slug: "jinnah",
      codePrefix: "JNH",
      vendorAdapter: "jinnah_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 0,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: false,
      isActive: true,
    },
  ]
}

function makeHotelRow(overrides: Partial<MockHotelRow> & { id: string; name: string }): MockHotelRow {
  return {
    city: "makkah",
    canonicalKey: overrides.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    starRating: 5,
    distanceMeters: 150,
    distanceLabel: "150 m",
    accessType: "walking",
    locationNotes: "Abraj Al Bait",
    imageUrl: "https://cdn.alramlahtravels.com/hotels/swissotel.jpg",
    galleryUrls: [
      "https://cdn.alramlahtravels.com/hotels/swissotel-lobby.jpg",
      "https://cdn.alramlahtravels.com/hotels/swissotel-room.jpg",
    ],
    googleMapsUrl: "https://maps.app.goo.gl/swissotelMakkah",
    latitude: 21.4189,
    longitude: 39.8256,
    amenities: ["24h Reception", "Haram View"],
    allowsSharedRooms: false,
    availableRoomTypes: ["quad", "triple", "double"],
    offersDining: false,
    availableMealPlans: [],
    sharingPriceSar: 0,
    roomPriceSar: 0,
    isFeatured: true,
    isActive: true,
    isVerified: true,
    sortOrder: 1,
    updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    ...overrides,
  }
}

function makePackageRow(
  overrides: Partial<MockPackageRow> & { id: string; slug: string; title: string }
): MockPackageRow {
  return {
    tier: "gold",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 8,
    madinahNights: 6,
    airlineId: AIRLINE_SV_ID,
    makkahHotelId: HOTEL_MK_ID,
    madinahHotelId: HOTEL_MD_ID,
    makkahHotelNameSnapshot: "Swissotel Makkah",
    makkahDistanceMeters: 150,
    makkahStars: 5,
    makkahIsShuttle: false,
    madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
    madinahDistanceMeters: 120,
    madinahStars: 5,
    madinahIsShuttle: false,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    quadPricePkr: 345_000,
    triplePricePkr: 385_000,
    doublePricePkr: 445_000,
    sharingPricePkr: 315_000,
    quintPricePkr: 330_000,
    childWithoutBedPricePkr: 210_000,
    infantPricePkr: 65_000,
    isFeatured: false,
    isActive: true,
    isCuratedInStudio: false,
    hasCustomMarkup: false,
    sortOrder: 1,
    supplierId: SUPPLIER_SAER_ID,
    vendorExternalRef: "saer:fg:701",
    netSharingPkr: 300_000,
    netQuintPkr: 315_000,
    netQuadPkr: 330_000,
    netTriplePkr: 370_000,
    netDoublePkr: 430_000,
    netChildWithoutBedPkr: 195_000,
    netInfantPkr: 55_000,
    markupMode: "fixed_pkr",
    markupValue: 15_000,
    giftedInclusions: [],
    highlights: [],
    multiHotelOptions: [],
    lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
    updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    ...overrides,
  }
}

function makeDepartureRow(
  overrides: Partial<MockDepartureRow> & { id: string; packageId: string }
): MockDepartureRow {
  return {
    batchCode: "SAR-701",
    departureCityId: CITY_LHE_ID,
    departureDate: "2027-01-15",
    returnDate: "2027-01-30",
    totalSeats: 40,
    bookedSeats: 12,
    status: "open",
    quadPriceOverridePkr: null,
    triplePriceOverridePkr: null,
    doublePriceOverridePkr: null,
    sharingPriceOverridePkr: null,
    quintPriceOverridePkr: null,
    outboundFlightNumber: "SV-701",
    returnFlightNumber: "SV-702",
    flightScheduleSummary: "09:15 - 13:10",
    routingNote: "LHE-JED-MED-LHE",
    baggageAllowance: "46 Kg",
    vendorExternalRef: "saer:dep:701",
    lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
    updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    ...overrides,
  }
}

describe("Spec 0048 Phase 3 Storefront UX, Hotel Maps/Galleries, Cross-Vendor Dedup, Studio Scale & SEO", () => {
  beforeEach(() => {
    resetMockState()
    invalidateFlightMatrixCache()
  })

  afterEach(() => {
    vi.useRealTimers()
    invalidateFlightMatrixCache()
  })

  // ---------------------------------------------------------------------------
  // 1. E-016 Cross-Vendor Flight & Ticket Dedup
  // ---------------------------------------------------------------------------
  it("AC-1 & AC-2 (E-016): collapses 3 vendors sharing SV 0701 into 1 canonical card with Math.max seats, cheapest active supplier failover & deduped group tickets", async () => {
    // covers: AC-1, AC-2
    expect(normalizeFlightNumberKey("SV 0701")).toBe("SV701")
    expect(normalizeFlightNumberKey("sv-00701")).toBe("SV701")
    expect(normalizeFlightNumberKey("PK 0759")).toBe("PK759")

    seedBaseReferences()
    mockState.hotels = [
      makeHotelRow({ id: HOTEL_MK_ID, name: "Swissotel Makkah", city: "makkah" }),
      makeHotelRow({
        id: HOTEL_MD_ID,
        name: "Anwar Al Madinah Movenpick",
        city: "madinah",
        googleMapsUrl: "https://maps.app.goo.gl/anwarMadinah",
      }),
    ]

    const pkgSaerId = "50000000-0000-4000-8000-000000000001"
    const pkgUpskyId = "50000000-0000-4000-8000-000000000002"
    const pkgJinnahId = "50000000-0000-4000-8000-000000000003"
    const depSaerId = "60000000-0000-4000-8000-000000000001"
    const depUpskyId = "60000000-0000-4000-8000-000000000002"
    const depJinnahId = "60000000-0000-4000-8000-000000000003"

    // SAER is cheapest (290k) BUT sold_out (0 seats); UpSky is active (310k, 28 seats); Jinnah is active (330k, 19 seats)
    mockState.packages = [
      makePackageRow({
        id: pkgSaerId,
        slug: "15-days-lahore-saer-sv701-2027-01-15-aaaa1111",
        title: "15 Days Gold Umrah from Lahore",
        supplierId: SUPPLIER_SAER_ID,
        sharingPricePkr: 290_000,
        quadPricePkr: 310_000,
      }),
      makePackageRow({
        id: pkgUpskyId,
        slug: "15-days-lahore-upsky-sv701-2027-01-15-bbbb2222",
        title: "15 Days Gold Umrah from Lahore",
        supplierId: SUPPLIER_UPSKY_ID,
        markupValue: 12_000,
        sharingPricePkr: 310_000,
        quadPricePkr: 330_000,
      }),
      makePackageRow({
        id: pkgJinnahId,
        slug: "15-days-lahore-jinnah-sv701-2027-01-15-cccc3333",
        title: "15 Days Gold Umrah from Lahore",
        supplierId: SUPPLIER_JINNAH_ID,
        markupValue: 0,
        sharingPricePkr: 330_000,
        quadPricePkr: 348_000,
      }),
    ]

    mockState.departures = [
      makeDepartureRow({
        id: depSaerId,
        packageId: pkgSaerId,
        batchCode: "SAR-701",
        outboundFlightNumber: "SV 0701",
        totalSeats: 30,
        bookedSeats: 30,
        status: "sold_out",
      }),
      makeDepartureRow({
        id: depUpskyId,
        packageId: pkgUpskyId,
        batchCode: "UPK-701",
        outboundFlightNumber: "SV-701",
        totalSeats: 40,
        bookedSeats: 12,
        status: "open",
      }),
      makeDepartureRow({
        id: depJinnahId,
        packageId: pkgJinnahId,
        batchCode: "JNH-701",
        outboundFlightNumber: "SV701",
        totalSeats: 25,
        bookedSeats: 6,
        status: "open",
      }),
    ]

    mockState.syncRows = [
      {
        id: "70000000-0000-4000-8000-000000000001",
        supplierId: SUPPLIER_SAER_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "saer:fg:701",
        flightGroupKey: "LHE:2027-01-15:SV701",
        upstreamSource: null,
        status: "published",
        publishedPackageId: pkgSaerId,
        publishedDepartureId: depSaerId,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        payloadJson: compactVendorPackagePayloadForStorage({
          vendorExternalRef: "saer:fg:701",
          packageMode: "with_flight",
          title: "15 Days Gold Umrah from Lahore",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          airlineIataCode: "SV",
          outboundFlight: { flightNumber: "SV 0701", departureDate: "2027-01-15" },
          makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
          madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
          trueNetPkr: { sharing: 275_000, quint: 285_000, quad: 295_000, triple: 330_000, double: 390_000, childWithoutBed: 170_000, infant: 55_000 },
          hotelOptions: [
            {
              optionRef: "saer-opt-swiss",
              title: "Swissotel Makkah & Anwar Al Madinah Movenpick",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 275_000, quint: 285_000, quad: 295_000, triple: 330_000, double: 390_000, childWithoutBed: 170_000, infant: 55_000 },
            },
          ],
        }),
      },
      {
        id: "70000000-0000-4000-8000-000000000002",
        supplierId: SUPPLIER_UPSKY_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "upsky:fg:701",
        flightGroupKey: "LHE:2027-01-15:SV701",
        upstreamSource: null,
        status: "published",
        publishedPackageId: pkgUpskyId,
        publishedDepartureId: depUpskyId,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        payloadJson: compactVendorPackagePayloadForStorage({
          vendorExternalRef: "upsky:fg:701",
          packageMode: "with_flight",
          title: "15 Days Gold Umrah from Lahore",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          airlineIataCode: "SV",
          outboundFlight: { flightNumber: "SV-701", departureDate: "2027-01-15" },
          makkahHotel: { name: "SWISSOTEL MAKKAH (5*)", stars: 5, distanceMeters: 150, isShuttle: false },
          madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
          trueNetPkr: { sharing: 298_000, quint: 308_000, quad: 318_000, triple: 350_000, double: 410_000, childWithoutBed: 175_000, infant: 55_000 },
          hotelOptions: [
            {
              optionRef: "upsky-opt-swiss",
              title: "Swissotel Makkah & Anwar Al Madinah",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "SWISSOTEL MAKKAH (5*)", stars: 5, distanceMeters: 150, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 298_000, quint: 308_000, quad: 318_000, triple: 350_000, double: 410_000, childWithoutBed: 175_000, infant: 55_000 },
            },
          ],
        }),
      },
      {
        id: "70000000-0000-4000-8000-000000000003",
        supplierId: SUPPLIER_JINNAH_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "jinnah:fg:701",
        flightGroupKey: "LHE:2027-01-15:SV701",
        upstreamSource: null,
        status: "published",
        publishedPackageId: pkgJinnahId,
        publishedDepartureId: depJinnahId,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        payloadJson: compactVendorPackagePayloadForStorage({
          vendorExternalRef: "jinnah:fg:701",
          packageMode: "with_flight",
          title: "15 Days Gold Umrah from Lahore",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          airlineIataCode: "SV",
          outboundFlight: { flightNumber: "SV701", departureDate: "2027-01-15" },
          makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
          madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
          trueNetPkr: { sharing: 340_000, quint: 350_000, quad: 360_000, triple: 390_000, double: 450_000, childWithoutBed: 195_000, infant: 55_000 },
          hotelOptions: [
            {
              optionRef: "jinnah-opt-swiss",
              title: "Swissotel Makkah & Anwar Al Madinah Movenpick",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 340_000, quint: 350_000, quad: 360_000, triple: 390_000, double: 450_000, childWithoutBed: 195_000, infant: 55_000 },
            },
            {
              optionRef: "jinnah-opt-hilton",
              title: "Hilton Suites Jabal Omar & Anwar Al Madinah Movenpick",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Hilton Suites Jabal Omar", stars: 5, distanceMeters: 110, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 315_000, quint: 325_000, quad: 335_000, triple: 375_000, double: 425_000, childWithoutBed: 190_000, infant: 55_000 },
            },
          ],
        }),
      },
    ]

    const board = await queryPublicUmrahFlightBoard()
    expect(board.totalAllFlights).toBe(1)
    expect(board.flights).toHaveLength(1)

    const card = board.flights[0]!
    // Spec 0068 (AC-2): normalized 9-segment canonicalFlightKey appends colon-free stop token
    expect(card.canonicalFlightKey).toBe(
      "LHE:JED:2027-01-15:2027-01-30:SV:SV701:SV702:with_flight:0S"
    )
    expect(card.contributingPackageIds).toHaveLength(3)
    expect(card.contributingPackageIds).toEqual(
      expect.arrayContaining([pkgSaerId, pkgUpskyId, pkgJinnahId])
    )
    // Non-summed seats: Math.max(0, 28, 19) = 28 (never 47!)
    expect(card.seatsRemaining).toBe(28)
    expect(card.totalSeats).toBe(40)
    expect(card.departureStatus).toBe("open")
    // Sold-out cheaper SAER failed over cleanly to active UpSky
    expect(card.packageId).toBe(pkgUpskyId)
    expect(card.batchCode).toBe("ART-701")

    // Merged options inside queryPublicFlightHotelOptions pick cheapest active supplier & preserve provenance
    const optsResult = await queryPublicFlightHotelOptions(card.slug)
    expect(optsResult).not.toBeNull()
    expect(optsResult!.options).toHaveLength(2)

    const swissOpt = optsResult!.options.find((o) =>
      o.makkahHotelName.toLowerCase().includes("swissotel")
    )
    expect(swissOpt?.sourcePackageId).toBe(pkgUpskyId)
    expect(swissOpt?.sourceDepartureId).toBe(depUpskyId)
    expect(swissOpt?.sharingPricePkr).toBe(310_000)

    const hiltonOpt = optsResult!.options.find((o) =>
      o.makkahHotelName.toLowerCase().includes("hilton")
    )
    expect(hiltonOpt?.sourcePackageId).toBe(pkgJinnahId)
    expect(hiltonOpt?.sourceDepartureId).toBe(depJinnahId)

    // Group Ticket cross-vendor dedup (open beats cheaper sold_out, Math.max seats)
    const baseTicket: PublicGroupTicketDto = {
      id: "t1",
      slug: "lhe-jed-sv701-1",
      ticketCode: "ART-TK-1",
      category: "umrah",
      isRoundTrip: true,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineNameSnapshot: "Saudia",
      airline: { id: AIRLINE_SV_ID, name: "Saudia", iataCode: "SV", logoUrl: null },
      departureCity: { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
      outboundFlightNumber: "SV 0701",
      outboundDate: "2027-01-15",
      outboundTime: "09:15",
      returnFlightNumber: "SV-702",
      returnDate: "2027-01-30",
      returnTime: null,
      baggageAllowance: null,
      mealIncluded: false,
      totalSeats: 20,
      bookedSeats: 20,
      seatsRemaining: 0,
      status: "sold_out",
      adultPricePkr: 145_000,
      childPricePkr: 120_000,
      infantPricePkr: 40_000,
      isFeatured: false,
      updatedAt: new Date("2026-12-08T10:00:00.000Z"),
    }

    const dedupTickets = deduplicatePublicGroupTickets([
      baseTicket,
      {
        ...baseTicket,
        id: "t2",
        slug: "lhe-jed-sv701-2",
        outboundFlightNumber: "SV-701",
        totalSeats: 30,
        bookedSeats: 12,
        seatsRemaining: 18,
        status: "open",
        adultPricePkr: 168_000,
        baggageAllowance: "46 kg",
        returnTime: "18:00",
        mealIncluded: true,
      },
      {
        ...baseTicket,
        id: "t3",
        slug: "lhe-jed-sv701-3",
        outboundFlightNumber: "SV701",
        totalSeats: 25,
        bookedSeats: 15,
        seatsRemaining: 10,
        status: "open",
        adultPricePkr: 159_000,
      },
    ])

    expect(dedupTickets).toHaveLength(1)
    expect(dedupTickets[0]?.id).toBe("t3")
    expect(dedupTickets[0]?.adultPricePkr).toBe(159_000)
    // Spec 0066 (AC-2): primary retains its exact seats/totalSeats/baggage/meal (no Math.max or .some bleed);
    // open sibling t2 with more seats & inclusions is exposed via backupOffers
    expect(dedupTickets[0]?.seatsRemaining).toBe(10)
    expect(dedupTickets[0]?.totalSeats).toBe(25)
    expect(dedupTickets[0]?.baggageAllowance).toBeNull()
    expect(dedupTickets[0]?.mealIncluded).toBe(false)
    expect(dedupTickets[0]?.backupOffers).toEqual([
      expect.objectContaining({
        ticketId: "t2",
        seatsRemaining: 18,
        totalSeats: 30,
        adultPricePkr: 168_000,
        baggageAllowance: "46 kg",
        mealIncluded: true,
      }),
    ])
  })

  // ---------------------------------------------------------------------------
  // 2. E-044 Gateway & Facet Edge ISR + Client URL Hydration Wiring (Spec 0052)
  // ---------------------------------------------------------------------------
  it("AC-3 (E-044 / Spec 0052): preserves Edge ISR without server searchParams on /umrah-packages, /[slug], and /[slug]/[facet] while locking gateway & facet filters", async () => {
    // covers: AC-3
    const slugPageSource = readWebFile("app/(public)/umrah-packages/[slug]/page.tsx")
    const hubPageSource = readWebFile("app/(public)/umrah-packages/page.tsx")
    const facetPageSource = readWebFile(
      "app/(public)/umrah-packages/[slug]/[facet]/page.tsx"
    )
    const flightBoardSource = readWebFile(
      "components/public/umrah/umrah-flight-board.tsx"
    )
    expect(slugPageSource).not.toContain("searchParams")
    expect(slugPageSource).toContain("export const revalidate = 3600")
    expect(hubPageSource).not.toContain("searchParams")
    expect(hubPageSource).toContain("export const revalidate = 1800")
    expect(facetPageSource).not.toContain("searchParams")
    expect(facetPageSource).toContain("export const revalidate = 3600")
    expect(flightBoardSource).toContain("<Suspense")
    expect(flightBoardSource).toContain("useSearchParams")

    seedBaseReferences()
    const pkgs = Array.from({ length: 24 }, (_, idx) =>
      makePackageRow({
        id: `51000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
        slug: `lahore-umrah-15d-${idx + 1}`,
        title: `15 Days Umrah from Lahore #${idx + 1}`,
        durationDays: 15,
        triplePricePkr: 350_000 + idx * 1_000,
      })
    )
    mockState.packages = pkgs
    mockState.departures = pkgs.map((p, idx) =>
      makeDepartureRow({
        id: `61000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
        packageId: p.id,
        departureCityId: CITY_LHE_ID,
        outboundFlightNumber: `SV-${600 + idx}`,
      })
    )

    const gatewayEl = (await UmrahPackageDetailPage({
      params: Promise.resolve({ slug: "from-lahore" }),
    })) as React.ReactElement<{
      activeFilters: ReturnType<typeof parseUmrahBoardSearchParams>
      boardData: { page: number; flights: unknown[]; totalFlights: number }
    }>

    expect(gatewayEl.props.activeFilters.departureCities).toEqual(["LHE"])
    expect(gatewayEl.props.boardData.page).toBe(1)
    expect(gatewayEl.props.boardData.flights.length).toBe(20)
    expect(gatewayEl.props.boardData.totalFlights).toBe(24)

    const hydratedGatewayBoard = await queryPublicUmrahFlightBoard({
      ...parseUmrahBoardSearchParams({
        roomType: "triple",
        sort: "price_asc",
        maxPricePkr: "400000",
        page: "2",
      }),
      departureCities: ["LHE"],
    })
    expect(hydratedGatewayBoard.page).toBe(2)
    expect(hydratedGatewayBoard.flights.length).toBe(4)

    const facetEl = (await UmrahPackagesSlugFacetPage({
      params: Promise.resolve({ slug: "from-lahore", facet: "15-days" }),
    })) as React.ReactElement<{
      data: {
        boardFilters: ReturnType<typeof parseUmrahBoardSearchParams>
        boardData: { page: number }
      }
    }>

    expect(facetEl.props.data.boardFilters.departureCities).toEqual(["LHE"])
    expect(facetEl.props.data.boardFilters.durations).toEqual([
      13, 14, 15, 16, 17, 18,
    ])
    expect(facetEl.props.data.boardFilters.roomType).toBe("any")
    expect(facetEl.props.data.boardFilters.page).toBe(1)
    expect(facetEl.props.data.boardData.page).toBe(1)

    const hydratedFacetData = await getUmrahFacetPageData(
      "lahore",
      "15-days",
      parseUmrahBoardSearchParams({
        roomType: "double",
        maxPricePkr: "500000",
        page: "2",
      })
    )
    expect(hydratedFacetData).not.toBeNull()
    expect(hydratedFacetData!.boardFilters.departureCities).toEqual(["LHE"])
    expect(hydratedFacetData!.boardFilters.durations).toEqual([
      13, 14, 15, 16, 17, 18,
    ])
    expect(hydratedFacetData!.boardFilters.roomType).toBe("double")
    expect(hydratedFacetData!.boardFilters.maxPricePkr).toBe(500_000)
    expect(hydratedFacetData!.boardFilters.page).toBe(2)
    expect(hydratedFacetData!.boardData.page).toBe(2)
  })

  // ---------------------------------------------------------------------------
  // 3. E-046 Unified Vendor Code Masking
  // ---------------------------------------------------------------------------
  it("AC-4 (E-046): masks all vendor batch prefixes to ART- while preserving neutral ART- codes", () => {
    // covers: AC-4
    expect(maskPublicVendorCode("SAR-123")).toBe("ART-123")
    expect(maskPublicVendorCode("UPK-456")).toBe("ART-456")
    expect(maskPublicVendorCode("TFC-789")).toBe("ART-789")
    expect(maskPublicVendorCode("JNH-101")).toBe("ART-101")
    expect(maskPublicVendorCode("SAER-202")).toBe("ART-202")
    expect(maskPublicVendorCode("UPSKY-303")).toBe("ART-303")
    expect(maskPublicVendorCode("JINNAH-404")).toBe("ART-404")
    expect(maskPublicVendorCode("jnh-999")).toBe("ART-999")
    expect(maskPublicVendorCode("ART-999")).toBe("ART-999")
    expect(maskPublicVendorCode(null)).toBe("")
  })

  // ---------------------------------------------------------------------------
  // 4. E-049 / E-050 / E-051 Distance Band, Budget Filter, Photo/Map Hydration & 30s Slim Fallback TTL
  // ---------------------------------------------------------------------------
  it("AC-5 & AC-6 (E-049, E-050, E-051): enforces unknown band, maxPricePkr/offset API filtering, #2..#512 photo/map hydration & 30s slim fallback TTL", async () => {
    // covers: AC-5, AC-6
    expect(classifyUmrahDistanceBand(null, false)).toBe("unknown")
    expect(classifyUmrahDistanceBand(undefined, false)).toBe("unknown")
    expect(classifyUmrahDistanceBand(null, true)).toBe("shuttle")
    expect(classifyUmrahDistanceBand(2500, false)).toBe("over_2km")

    seedBaseReferences()
    const pkgId = "52000000-0000-4000-8000-000000000001"
    const depId = "62000000-0000-4000-8000-000000000001"
    const hotelTwoId = "42000000-0000-4000-8000-000000000002"

    mockState.hotels = [
      makeHotelRow({
        id: HOTEL_MK_ID,
        name: "Swissotel Makkah",
        city: "makkah",
        distanceMeters: 150,
      }),
      makeHotelRow({
        id: hotelTwoId,
        name: "Zad Al Bait Hotel",
        city: "makkah",
        canonicalKey: "zad-al-bait",
        starRating: null,
        distanceMeters: null,
        distanceLabel: "Distance on request",
        accessType: "walking",
        imageUrl: "https://cdn.alramlahtravels.com/hotels/zad-al-bait.jpg",
        galleryUrls: [
          "https://cdn.alramlahtravels.com/hotels/zad-1.jpg",
          "https://cdn.alramlahtravels.com/hotels/zad-2.jpg",
        ],
        googleMapsUrl: "https://maps.app.goo.gl/zadAlBaitMakkah",
      }),
      makeHotelRow({
        id: HOTEL_MD_ID,
        name: "Anwar Al Madinah Movenpick",
        city: "madinah",
        distanceMeters: 120,
      }),
    ]
    mockState.hotelAliases = [
      {
        id: "43000000-0000-4000-8000-000000000001",
        hotelId: hotelTwoId,
        city: "makkah",
        aliasName: "ZAD AL BAIT (OR SIMILAR)",
        normalizedAlias: "zad al bait",
        supplierId: SUPPLIER_JINNAH_ID,
        vendorHotelRef: "jnh:zad",
      },
    ]

    mockState.packages = [
      makePackageRow({
        id: pkgId,
        slug: "lahore-15d-multi-photo-test",
        title: "15 Days Multi-Hotel Umrah from Lahore",
        supplierId: SUPPLIER_SAER_ID,
        sharingPricePkr: 280_000,
        quadPricePkr: 300_000,
      }),
    ]
    mockState.departures = [
      makeDepartureRow({
        id: depId,
        packageId: pkgId,
        outboundFlightNumber: "SV-771",
      }),
    ]
    mockState.syncRows = [
      {
        id: "72000000-0000-4000-8000-000000000001",
        supplierId: SUPPLIER_SAER_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "saer:fg:771",
        flightGroupKey: "LHE:2027-01-15:SV771",
        upstreamSource: null,
        status: "published",
        publishedPackageId: pkgId,
        publishedDepartureId: depId,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        payloadJson: compactVendorPackagePayloadForStorage({
          vendorExternalRef: "saer:fg:771",
          packageMode: "with_flight",
          title: "15 Days Multi-Hotel Umrah from Lahore",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          airlineIataCode: "SV",
          outboundFlight: { flightNumber: "SV-771", departureDate: "2027-01-15" },
          makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
          madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
          trueNetPkr: { sharing: 390_000, quint: 400_000, quad: 420_000, triple: 450_000, double: 490_000, childWithoutBed: 210_000, infant: 55_000 },
          hotelOptions: [
            {
              optionRef: "opt-1-swiss",
              title: "Swissotel Makkah & Anwar Al Madinah",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 390_000, quint: 400_000, quad: 420_000, triple: 450_000, double: 490_000, childWithoutBed: 210_000, infant: 55_000 },
            },
            {
              optionRef: "opt-2-zad",
              title: "ZAD AL BAIT (OR SIMILAR) & Anwar Al Madinah",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "ZAD AL BAIT (OR SIMILAR)", stars: null, distanceMeters: null, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 245_000, quint: 255_000, quad: 265_000, triple: 285_000, double: 315_000, childWithoutBed: 165_000, infant: 55_000 },
            },
            {
              optionRef: "opt-3-mid",
              title: "Swissotel Makkah Budget & Anwar",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Al Kiswah Towers", stars: 3, distanceMeters: 950, isShuttle: true },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 270_000, quint: 280_000, quad: 290_000, triple: 310_000, double: 340_000, childWithoutBed: 170_000, infant: 55_000 },
            },
          ],
        }),
      },
    ]

    // E-050: loadSinglePackageEntries hydrates photo, gallery count, slug & Google Maps on #2/#3 options
    const entries = await loadSinglePackageEntries({ slug: "lahore-15d-multi-photo-test" })
    expect(entries).toHaveLength(1)
    const zadOpt = entries[0]!.options.find((o) =>
      o.publicDto.makkahHotelName.toLowerCase().includes("zad")
    )?.publicDto
    expect(zadOpt).toBeDefined()
    expect(zadOpt?.makkahDistanceBand).toBe("unknown")
    expect(zadOpt?.orSimilar).toBe(true)
    expect(zadOpt?.makkahHotelSlug).toBe("zad-al-bait-hotel")
    expect(zadOpt?.makkahHotelImageUrl).toBe(
      "https://cdn.alramlahtravels.com/hotels/zad-al-bait.jpg"
    )
    expect(zadOpt?.makkahHotelGalleryCount).toBe(2)
    expect(zadOpt?.makkahGoogleMapsUrl).toBe("https://maps.app.goo.gl/zadAlBaitMakkah")

    // E-049 & E-051: GET /api/public/umrah-flights/[slug]/options enforces maxPricePkr, unknown band & offset
    const budgetRes = await getPublicFlightOptionsRoute(
      new NextRequest(
        "http://localhost:3000/api/public/umrah-flights/lahore-15d-multi-photo-test/options?maxPricePkr=300000&offset=0&limit=10"
      ),
      { params: Promise.resolve({ slug: "lahore-15d-multi-photo-test" }) }
    )
    expect(budgetRes.status).toBe(200)
    const budgetJson = (await budgetRes.json()) as {
      success: boolean
      totalMatching: number
      options: Array<{ makkahHotelName: string; lowestPositivePricePkr: number }>
    }
    expect(budgetJson.success).toBe(true)
    expect(budgetJson.totalMatching).toBe(2)
    expect(
      budgetJson.options.every((o) => o.lowestPositivePricePkr <= 300_000)
    ).toBe(true)

    const offsetRes = await getPublicFlightOptionsRoute(
      new NextRequest(
        "http://localhost:3000/api/public/umrah-flights/lahore-15d-multi-photo-test/options?maxPricePkr=300000&offset=1&limit=1"
      ),
      { params: Promise.resolve({ slug: "lahore-15d-multi-photo-test" }) }
    )
    const offsetJson = (await offsetRes.json()) as {
      totalMatching: number
      options: unknown[]
    }
    expect(offsetJson.totalMatching).toBe(2)
    expect(offsetJson.options).toHaveLength(1)

    const unknownBandRes = await getPublicFlightOptionsRoute(
      new NextRequest(
        "http://localhost:3000/api/public/umrah-flights/lahore-15d-multi-photo-test/options?makkahBand=unknown"
      ),
      { params: Promise.resolve({ slug: "lahore-15d-multi-photo-test" }) }
    )
    const unknownBandJson = (await unknownBandRes.json()) as {
      totalMatching: number
      options: Array<{ makkahDistanceBand: string }>
    }
    expect(unknownBandJson.totalMatching).toBe(1)
    expect(unknownBandJson.options[0]?.makkahDistanceBand).toBe("unknown")

    // E-049 (updated for Spec 0063 AC-4): isSlimFallback === true is NEVER stored in the warm cache, so recovery is immediate
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-09T06:00:00.000Z"))
    invalidateFlightMatrixCache()
    mockState.suppliersMode = "throw"

    const slimSnap1 = await getPublicUmrahMatrixSnapshot()
    expect(slimSnap1.isSlimFallback).toBe(true)
    expect(slimSnap1.totalFlights).toBe(1)

    // Restoring suppliersMode recovers immediately without waiting 30s (Spec 0063 AC-4)
    mockState.suppliersMode = "ok"
    vi.advanceTimersByTime(25_000)
    const slimSnap2 = await getPublicUmrahMatrixSnapshot()
    expect(slimSnap2.isSlimFallback).toBe(false)
    expect(slimSnap2.totalFlights).toBe(1)

    // Remains healthy after 31s
    vi.advanceTimersByTime(6_000)
    const recoveredSnap = await getPublicUmrahMatrixSnapshot()
    expect(recoveredSnap.isSlimFallback).toBe(false)
    expect(recoveredSnap.totalFlights).toBe(1)
  })

  // ---------------------------------------------------------------------------
  // 5. E-053 / E-055 / E-056 / E-057 / E-063 SEO, Hotel Spokes, IndexNow & JSON-LD
  // ---------------------------------------------------------------------------
  it("AC-8 & AC-9 (E-053, E-055, E-056, E-057, E-063): enforces ephemeral slug exclusion, unpaginated >500 snapshot, verified hotel spokes, IndexNow hygiene & JSON-LD accuracy", async () => {
    // covers: AC-8, AC-9
    // E-053 ephemeral slug regex
    expect(
      isEphemeralDateHashPackageSlug("15-days-umrah-from-lahore-2027-01-15-a1b2c3")
    ).toBe(true)
    expect(
      isEphemeralDateHashPackageSlug("10-days-land-only-umrah-flexible-a1b2c3")
    ).toBe(true)
    expect(
      isEphemeralDateHashPackageSlug("umrah-package-scheduled-deadbeef")
    ).toBe(true)
    expect(
      isEphemeralDateHashPackageSlug("15-days-umrah-lahore-2027-01-15-a1b2c3-2")
    ).toBe(true)
    expect(isEphemeralDateHashPackageSlug("royal-ramadan-15-days-umrah")).toBe(
      false
    )
    expect(
      isEphemeralDateHashPackageSlug("economy-umrah-lahore-15-days")
    ).toBe(false)

    // E-055 deduplicateVerifiedHotels drops unverified & collapses duplicate same-city slugs
    const basePublicHotel: PublicHotelDto = {
      id: "h-1",
      name: "Swissotel Makkah",
      city: "makkah",
      starRating: 5,
      distanceMeters: 150,
      distanceLabel: "150 m",
      accessType: "walking",
      locationNotes: null,
      imageUrl: "https://cdn.alramlahtravels.com/hotels/swiss.jpg",
      galleryUrls: [],
      googleMapsUrl: "https://maps.app.goo.gl/swiss",
      latitude: 21.4189,
      longitude: 39.8256,
      amenities: [],
      allowsSharedRooms: false,
      availableRoomTypes: ["quad"],
      offersDining: false,
      availableMealPlans: [],
      isFeatured: true,
      isVerified: true,
    }
    const dedupedHotels = deduplicateVerifiedHotels([
      { ...basePublicHotel, id: "h-unverified", name: "Ghost Hotel", isVerified: false },
      basePublicHotel,
      { ...basePublicHotel, id: "h-dup", name: "SWISSOTEL MAKKAH" },
      { ...basePublicHotel, id: "h-madinah", name: "Swissotel Makkah", city: "madinah" },
    ])
    expect(dedupedHotels).toHaveLength(2)
    expect(dedupedHotels.map((h) => h.id)).toEqual(["h-1", "h-madinah"])

    // E-055 & E-057: hotel spoke hydrates matrix flights across #1..#512 even when hotel is in option #2, and >500 snapshot works unpaginated
    seedBaseReferences()
    mockState.hotels = [
      makeHotelRow({ id: HOTEL_MK_ID, name: "Swissotel Makkah", city: "makkah" }),
      makeHotelRow({
        id: HOTEL_MK_ALT_ID,
        name: "Hilton Suites Jabal Omar",
        canonicalKey: "hilton-suites-jabal-omar",
        city: "makkah",
      }),
      makeHotelRow({ id: HOTEL_MD_ID, name: "Anwar Al Madinah Movenpick", city: "madinah" }),
    ]
    const manyPkgs = Array.from({ length: 510 }, (_, idx) =>
      makePackageRow({
        id: `53000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
        slug: `snapshot-flight-${idx + 1}`,
        title: `15 Days Umrah Flight #${idx + 1}`,
      })
    )
    mockState.packages = manyPkgs
    mockState.departures = manyPkgs.map((p, idx) =>
      makeDepartureRow({
        id: `63000000-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
        packageId: p.id,
        outboundFlightNumber: `SV-${1000 + idx}`,
      })
    )
    mockState.syncRows = [
      {
        id: "73000000-0000-4000-8000-000000000510",
        supplierId: SUPPLIER_SAER_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "saer:fg:510",
        flightGroupKey: "LHE:2027-01-15:SV1509",
        upstreamSource: null,
        status: "published",
        publishedPackageId: manyPkgs[509]!.id,
        publishedDepartureId: mockState.departures[509]!.id,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        payloadJson: compactVendorPackagePayloadForStorage({
          vendorExternalRef: "saer:fg:510",
          packageMode: "with_flight",
          title: "15 Days Umrah Flight #510",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          airlineIataCode: "SV",
          outboundFlight: { flightNumber: "SV-1509", departureDate: "2027-01-15" },
          makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
          madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
          trueNetPkr: { sharing: 300_000, quint: 310_000, quad: 320_000, triple: 350_000, double: 400_000, childWithoutBed: 180_000, infant: 55_000 },
          hotelOptions: [
            {
              optionRef: "opt-lead",
              title: "Swissotel Makkah & Anwar",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Swissotel Makkah", stars: 5, distanceMeters: 150, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 300_000, quint: 310_000, quad: 320_000, triple: 350_000, double: 400_000, childWithoutBed: 180_000, infant: 55_000 },
            },
            {
              optionRef: "opt-hilton-2",
              title: "Hilton Suites Jabal Omar & Anwar",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: { name: "Hilton Suites Jabal Omar", stars: 5, distanceMeters: 110, isShuttle: false },
              madinahHotel: { name: "Anwar Al Madinah Movenpick", stars: 5, distanceMeters: 120, isShuttle: false },
              trueNetPkr: { sharing: 340_000, quint: 350_000, quad: 360_000, triple: 390_000, double: 440_000, childWithoutBed: 190_000, infant: 55_000 },
            },
          ],
        }),
      },
    ]

    const fullSnapshot = await getPublicUmrahMatrixSnapshot()
    expect(fullSnapshot.totalFlights).toBe(510)

    const hiltonSpoke = await getHotelDetailSpokeData(
      "makkah",
      "hilton-suites-jabal-omar"
    )
    expect(hiltonSpoke).not.toBeNull()
    expect(hiltonSpoke!.matchingPackages.length).toBeGreaterThanOrEqual(1)
    expect(hiltonSpoke!.matchingPackages[0]?.slug).toBe("snapshot-flight-510")

    // Legacy GSC hotel spoke 308 redirect resolution (alias + plural shuttle-services canonical match) while keeping placeholders 404
    const baitId = "40000000-0000-4000-8000-000000000091"
    const vocoId = "40000000-0000-4000-8000-000000000092"
    mockState.hotels.push(
      makeHotelRow({
        id: baitId,
        name: "Bait Al Hajeej 2",
        canonicalKey: "bait-hajeej-2",
        city: "makkah",
      }),
      makeHotelRow({
        id: vocoId,
        name: "Voco Makkah an IHG Hotel",
        canonicalKey: "voco-an-ihg",
        city: "makkah",
      })
    )
    mockState.hotelAliases.push({
      id: "90000000-0000-4000-8000-000000000091",
      hotelId: vocoId,
      city: "makkah",
      aliasName: "Voco Hotel Shuttle Service",
      normalizedAlias: "voco hotel",
      supplierId: null,
      vendorHotelRef: null,
    })

    expect(
      await resolveHotelSpokeRedirectPath(
        "makkah",
        "bait-al-hajeej-2-shuttle-services"
      )
    ).toBe("/hotels/makkah/bait-al-hajeej-2")
    expect(
      await resolveHotelSpokeRedirectPath(
        "makkah",
        "voco-hotel-shuttle-service"
      )
    ).toBe("/hotels/makkah/voco-makkah-an-ihg-hotel")
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "bait-al-hajeej-2")
    ).toBeNull()
    expect(
      await resolveHotelSpokeRedirectPath("makkah", "that-hotel")
    ).toBeNull()
    expect(
      await resolveHotelSpokeRedirectPath("madinah", "any-hotel-in-markazia")
    ).toBeNull()

    await expect(
      HotelDetailSpokePage({
        params: Promise.resolve({
          city: "makkah",
          hotelSlug: "voco-hotel-shuttle-service",
        }),
      })
    ).rejects.toThrow("NEXT_REDIRECT:/hotels/makkah/voco-makkah-an-ihg-hotel")

    await expect(
      HotelDetailSpokePage({
        params: Promise.resolve({
          city: "makkah",
          hotelSlug: "that-hotel",
        }),
      })
    ).rejects.toThrow("NEXT_NOT_FOUND")

    // E-056: revalidateInventorySeoPaths skips legal pages & route.ts calls it once with zero duplicate notifyIndexNow
    revalidateInventorySeoPaths({
      packagesMutated: true,
      ticketsMutated: true,
      hotelsMutated: false,
    })
    expect(mockState.indexNowCalls).toHaveLength(1)
    const sentUrls = mockState.indexNowCalls[0]!
    expect(sentUrls.some((u) => u.includes("/umrah-packages"))).toBe(true)
    expect(sentUrls.some((u) => u.includes("/group-tickets"))).toBe(true)
    for (const legalPath of [
      "/privacy",
      "/terms",
      "/refund-policy",
      "/cancellation-charges",
      "/chargeback-policy",
    ]) {
      expect(sentUrls.some((u) => u.endsWith(legalPath))).toBe(false)
    }

    mockState.indexNowCalls = []
    mockState.revalidateInventoryCalls = []
    mockState.ingestOverride = async () => ({
      supplierId: SUPPLIER_SAER_ID,
      autoPublishedPackages: 1,
      autoUpdatedPackages: 0,
      closedMissingPackages: 0,
      autoPublishedTickets: 0,
      autoUpdatedTickets: 0,
      closedMissingTickets: 0,
      syncedHotels: 1,
    })

    const syncRes = await vendorSyncPostRoute(
      new Request("http://localhost:3000/api/admin/vendor-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schemaVersion: "al-ramlah-vendor-sync/v2",
          vendor: "saer",
          exportedAtIso: "2026-12-09T06:00:00.000Z",
          packages: [],
          tickets: [],
        }),
      })
    )
    expect(syncRes.status).toBe(200)
    expect(mockState.revalidateInventoryCalls).toHaveLength(1)
    expect(mockState.indexNowCalls).toHaveLength(1)
    const routeSource = readWebFile("app/api/admin/vendor-sync/route.ts")
    expect(routeSource).not.toContain("notifyIndexNow(")

    // E-063 JSON-LD assertions
    const pkgJsonLd = buildUmrahPackageJsonLd({
      slug: "15-days-lahore",
      title: "15 Days Umrah from Lahore",
      durationDays: 15,
      makkahNights: 8,
      madinahNights: 6,
      quadPricePkr: 350_000,
      matrixPriceRange: {
        lowPricePkr: 245_000,
        highPricePkr: 610_000,
        offerCount: 18,
      },
    }) as { offers: { lowPrice: number; highPrice: number; offerCount: number } }
    expect(pkgJsonLd.offers.lowPrice).toBe(245_000)
    expect(pkgJsonLd.offers.highPrice).toBe(610_000)
    expect(pkgJsonLd.offers.offerCount).toBe(18)

    const sixtyHotels = Array.from({ length: 60 }, (_, idx) => ({
      name: idx === 0 ? "Unrated Sanctuary Stay" : `Makkah Hotel ${idx + 1}`,
      starRating: idx === 0 ? null : idx === 1 ? 0 : 5,
      distanceLabel: `${100 + idx * 10} m`,
      slug: `makkah-hotel-${idx + 1}`,
      googleMapsUrl: `https://maps.app.goo.gl/hotel${idx + 1}`,
      latitude: 21.42 + idx * 0.0001,
      longitude: 39.82 + idx * 0.0001,
    }))
    const itemListJsonLd = buildHotelItemListJsonLd("makkah", sixtyHotels) as {
      numberOfItems: number
      itemListElement: Array<{
        item: {
          url: string
          hasMap?: string
          geo?: { "@type": string; latitude: number; longitude: number }
          starRating?: unknown
        }
      }>
    }
    expect(itemListJsonLd.numberOfItems).toBe(50)
    expect(itemListJsonLd.itemListElement).toHaveLength(50)
    expect(itemListJsonLd.itemListElement[0]?.item.url).toBe(
      "https://alramlahtravels.com/hotels/makkah/makkah-hotel-1"
    )
    expect(itemListJsonLd.itemListElement[0]?.item.hasMap).toBe(
      "https://maps.app.goo.gl/hotel1"
    )
    expect(itemListJsonLd.itemListElement[0]?.item.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 21.42,
      longitude: 39.82,
    })
    expect(itemListJsonLd.itemListElement[0]?.item.starRating).toBeUndefined()
    expect(itemListJsonLd.itemListElement[1]?.item.starRating).toBeUndefined()
    expect(itemListJsonLd.itemListElement[2]?.item.starRating).toBeDefined()
  })

  // ---------------------------------------------------------------------------
  // 6. Confirmed Decision 2: Hotel Gallery Lightbox & Detail Spoke + Explorer
  // ---------------------------------------------------------------------------
  it("AC-6 & AC-7 (Confirmed Decision 2, E-048 UI): renders R2 HotelGalleryLightbox, Google Maps CTA + geo/hasMap JSON-LD, City Explorer Map pill & CWB stepper", () => {
    // covers: AC-6, AC-7
    const cleanedUrls = collectSafeHotelGalleryUrls(
      "https://cdn.alramlahtravels.com/hotels/cover.jpg",
      [
        "https://cdn.alramlahtravels.com/hotels/cover.jpg",
        "javascript:alert(1)",
        "",
        "http://insecure.example.com/bad.jpg",
        "https://cdn.alramlahtravels.com/hotels/room.jpg",
        "/hotels/local-fallback.jpg",
      ]
    )
    expect(cleanedUrls).toEqual([
      "https://cdn.alramlahtravels.com/hotels/cover.jpg",
      "https://cdn.alramlahtravels.com/hotels/room.jpg",
      "/hotels/local-fallback.jpg",
    ])

    const emptyLightboxHtml = renderToStaticMarkup(
      React.createElement(HotelGalleryLightbox, {
        hotelName: "Swissotel Makkah",
        cityLabel: "Makkah",
        imageUrl: null,
        galleryUrls: ["javascript:alert(1)", ""],
      })
    )
    expect(emptyLightboxHtml).toBe("")

    const lightboxHtml = renderToStaticMarkup(
      React.createElement(HotelGalleryLightbox, {
        hotelName: "Swissotel Makkah",
        cityLabel: "Makkah",
        imageUrl: "https://cdn.alramlahtravels.com/hotels/cover.jpg",
        galleryUrls: [
          "https://cdn.alramlahtravels.com/hotels/room-1.jpg",
          "https://cdn.alramlahtravels.com/hotels/room-2.jpg",
        ],
        googleMapsUrl: "https://maps.app.goo.gl/swissotelMakkah",
      })
    )
    expect(lightboxHtml).toContain("3 photos")
    expect(lightboxHtml).toContain("Swissotel Makkah gallery thumbnails")
    expect(lightboxHtml).toContain("Open Swissotel Makkah photo gallery")

    const spokeData: HotelDetailSpokeData = {
      city: "makkah",
      cityLabel: "Makkah",
      arabicCity: "مكة المكرمة",
      arabicMosque: "المسجد الحرام",
      sacredMosqueName: "Masjid al-Haram",
      hotelSlug: "swissotel-makkah",
      canonicalPath: "/hotels/makkah/swissotel-makkah",
      canonicalUrl: "https://alramlahtravels.com/hotels/makkah/swissotel-makkah",
      displayName: formatHotelDisplayName("SWISSOTEL MAKKAH"),
      distanceMetricLabel: "150 m",
      accessSummary: "Zero-Step Haram Courtyard Access",
      hotel: {
        id: HOTEL_MK_ID,
        name: "Swissotel Makkah",
        city: "makkah",
        starRating: 5,
        distanceMeters: 150,
        distanceLabel: "150 m",
        accessType: "walking",
        locationNotes: "Abraj Al Bait",
        imageUrl: "https://cdn.alramlahtravels.com/hotels/cover.jpg",
        galleryUrls: ["https://cdn.alramlahtravels.com/hotels/room-1.jpg"],
        googleMapsUrl: "https://maps.app.goo.gl/swissotelMakkah",
        latitude: 21.4189,
        longitude: 39.8256,
        amenities: ["24h Concierge"],
        allowsSharedRooms: false,
        availableRoomTypes: ["quad", "triple", "double"],
        offersDining: false,
        availableMealPlans: [],
        isFeatured: true,
        isVerified: true,
      },
      matchingPackages: [],
      siblingHotels: [],
      faqs: [
        {
          question: "How far is Swissotel Makkah from Masjid al-Haram?",
          answer: "150 m direct walking access.",
        },
      ],
    }

    const spokeHtml = renderToStaticMarkup(
      React.createElement(HotelDetailSpokeView, { data: spokeData })
    )
    expect(spokeHtml).toContain("Open in Google Maps")
    expect(spokeHtml).toContain("https://maps.app.goo.gl/swissotelMakkah")
    expect(spokeHtml).toContain('"hasMap":"https://maps.app.goo.gl/swissotelMakkah"')
    expect(spokeHtml).toContain('"@type":"GeoCoordinates"')
    expect(spokeHtml).toContain('"latitude":21.4189')
    expect(spokeHtml).toContain('"longitude":39.8256')

    const explorerHtml = renderToStaticMarkup(
      React.createElement(HotelsCityExplorer, {
        city: "makkah",
        hotels: [spokeData.hotel],
        whatsappNumber: "+923274029701",
      })
    )
    expect(explorerHtml).toContain("https://maps.app.goo.gl/swissotelMakkah")
    expect(explorerHtml).toContain("Map")
    expect(explorerHtml).toContain("2 photos")

    // E-048 UI: GroupBookingModal includes CWB stepper when childWithoutBedPricePkr > 0
    const groupPkgDto: PublicGroupPackageDto = {
      id: "54000000-0000-4000-8000-000000000001",
      slug: "royal-15d-umrah",
      title: "Royal 15-Day Umrah",
      tier: "gold",
      packageMode: "with_flight",
      durationDays: 15,
      makkahNights: 8,
      madinahNights: 6,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      quadPricePkr: 345_000,
      triplePricePkr: 385_000,
      doublePricePkr: 445_000,
      sharingPricePkr: 315_000,
      quintPricePkr: 330_000,
      childWithoutBedPricePkr: 210_000,
      infantPricePkr: 65_000,
      makkahHotelNameSnapshot: "Swissotel Makkah",
      makkahDistanceMeters: 150,
      makkahStars: 5,
      makkahIsShuttle: false,
      madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
      madinahDistanceMeters: 120,
      madinahStars: 5,
      madinahIsShuttle: false,
      makkahHotel: spokeData.hotel,
      madinahHotel: null,
      airline: { id: AIRLINE_SV_ID, name: "Saudia", iataCode: "SV", logoUrl: null },
      giftedInclusions: ["Taif Ziyarat"],
      multiHotelOptions: [],
      highlights: [],
      isFeatured: true,
      isActive: true,
      departures: [
        {
          id: "64000000-0000-4000-8000-000000000001",
          batchCode: "ART-101",
          departureDate: "2027-01-15",
          returnDate: "2027-01-30",
          totalSeats: 40,
          bookedSeats: 10,
          seatsRemaining: 30,
          status: "open",
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          outboundFlightNumber: "SV-701",
          returnFlightNumber: "SV-702",
          flightScheduleSummary: "09:15 - 13:10",
          routingNote: "LHE-JED-MED-LHE",
          baggageAllowance: "46 Kg",
          departureCity: { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
        },
      ],
    }

    const modalSource = readWebFile("components/public/group-booking-modal.tsx")
    expect(modalSource).toContain("childrenWithoutBed")
    expect(modalSource).toContain("MIN_HOTEL_BEDS_BY_ROOM_TYPE")
    expect(groupPkgDto.childWithoutBedPricePkr).toBeGreaterThan(0)
    const renderedTriggerOnly = renderToStaticMarkup(
      React.createElement(GroupBookingModal, {
        pkg: groupPkgDto,
        whatsappNumber: "+923274029701",
      })
    )
    expect(renderedTriggerOnly).toContain("Book")
  })

  // ---------------------------------------------------------------------------
  // 7. E-058 / E-060 / E-061 / E-064 / E-065 Studio Scale, Redaction, Catalog Swap & UI
  // ---------------------------------------------------------------------------
  it("AC-10 & AC-11 (E-058, E-060, E-061, E-064, E-065): enforces studio-queries AuthZ/redaction, catalog adjacent swap, hidden flight option loading & 4-vendor Studio UI", async () => {
    // covers: AC-10, AC-11
    seedBaseReferences()
    const hiddenPkgId = "55000000-0000-4000-8000-000000000001"
    mockState.hotels = [
      makeHotelRow({ id: HOTEL_MK_ID, name: "Swissotel Makkah", sortOrder: 1 }),
      makeHotelRow({
        id: HOTEL_MK_ALT_ID,
        name: "Hilton Suites Jabal Omar",
        canonicalKey: "hilton-suites-jabal-omar",
        sortOrder: 2,
      }),
    ]
    mockState.packages = [
      makePackageRow({
        id: hiddenPkgId,
        slug: "hidden-inactive-flight",
        title: "Hidden Draft Package",
        isActive: false,
        supplierId: SUPPLIER_UPSKY_ID,
        netQuadPkr: 295_000,
      }),
    ]
    mockState.departures = [
      makeDepartureRow({
        id: "65000000-0000-4000-8000-000000000001",
        packageId: hiddenPkgId,
        batchCode: "UPK-HIDDEN-1",
        departureDate: "2020-01-01",
        returnDate: "2020-01-15",
        status: "closed",
      }),
    ]
    mockState.tickets = [
      {
        id: "85000000-0000-4000-8000-000000000001",
        slug: "lhe-jed-tkt-1",
        ticketCode: "TFC-881",
        category: "umrah",
        isRoundTrip: true,
        departureCityId: CITY_LHE_ID,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineId: AIRLINE_SV_ID,
        airlineNameSnapshot: "Saudia",
        outboundFlightNumber: "SV-701",
        outboundDate: "2027-01-15",
        outboundTime: "09:15",
        returnFlightNumber: "SV-702",
        returnDate: "2027-01-30",
        returnTime: "18:00",
        baggageAllowance: "46 Kg",
        mealIncluded: true,
        totalSeats: 30,
        bookedSeats: 5,
        status: "open",
        adultPricePkr: 165_000,
        childPricePkr: 140_000,
        infantPricePkr: 45_000,
        supplierId: SUPPLIER_SAER_ID,
        vendorExternalRef: "tfc:tkt:881",
        upstreamSource: "upsky",
        netAdultPkr: 155_000,
        netChildPkr: 130_000,
        netInfantPkr: 40_000,
        markupMode: "fixed_pkr",
        markupValue: 4_000,
        hasCustomMarkup: false,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        isFeatured: false,
        isActive: true,
        sortOrder: 1,
        updatedAt: new Date("2026-12-08T10:00:00.000Z"),
      },
    ]
    mockState.syncRows = [
      {
        id: "75000000-0000-4000-8000-000000000001",
        supplierId: SUPPLIER_UPSKY_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "upsky:staged:901",
        flightGroupKey: "ISB:2027-02-01:PK759",
        upstreamSource: "upsky",
        status: "staged",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-08T10:00:00.000Z"),
        payloadJson: {
          title: "14 Days Staged Package",
          packageMode: "with_flight",
          gatewayCode: "ISB",
          airlineName: "PIA",
          airlineIataCode: "PK",
          outboundFlight: { flightNumber: "PK-759", departureDate: "2027-02-01" },
          makkahHotel: { name: "Swissotel Makkah" },
          madinahHotel: { name: "Anwar Al Madinah" },
          trueNetPkr: { quad: 290_000 },
        },
      },
    ]

    // E-058 & E-064: staff cannot access staged queue, gets redacted net/upstreamSource & masked batchCode
    mockState.authMode = "staff"
    await expect(loadStagedVendorSyncItemsPage({})).rejects.toThrow(/Forbidden/i)
    await expect(queryStagedVendorSyncItemsAction({})).rejects.toThrow(
      /Forbidden/i
    )

    const staffPkgsRes = await queryStudioPackagesPageAction({
      page: 1,
      pageSize: 50,
      statusFilter: "all",
    })
    expect(staffPkgsRes.success).toBe(true)
    if (staffPkgsRes.success) {
      expect(staffPkgsRes.items[0]?.netQuadPkr).toBeNull()
      expect(staffPkgsRes.items[0]?.supplier).toBeNull()
      expect(staffPkgsRes.items[0]?.supplierId).toBeNull()
      expect(staffPkgsRes.items[0]?.departures[0]?.batchCode).toBe("ART-HIDDEN-1")
    }

    const staffTicketsRes = await queryStudioTicketsPageAction({ page: 1, pageSize: 50 })
    expect(staffTicketsRes.success).toBe(true)
    if (staffTicketsRes.success) {
      expect(staffTicketsRes.items[0]?.upstreamSource).toBeNull()
      expect(staffTicketsRes.items[0]?.netAdultPkr).toBeNull()
      expect(staffTicketsRes.items[0]?.supplier).toBeNull()
    }

    // E-061: Hidden package without future departures still expands hotel matrix in Admin Studio
    const adminHiddenOpts = await getAdminFlightOptionsAction(hiddenPkgId)
    expect(adminHiddenOpts.success).toBe(true)
    if (adminHiddenOpts.success) {
      expect(adminHiddenOpts.includeWholesale).toBe(false)
      expect(adminHiddenOpts.options.length).toBeGreaterThanOrEqual(1)
      expect(adminHiddenOpts.options[0]?.netQuadPkr).toBeNull()
    }

    // E-060: swapCatalogEntityOrderAction rejects staff & self-swap, succeeds for super_admin
    const staffSwapRes = await swapCatalogEntityOrderAction({
      entity: "hotels",
      firstId: HOTEL_MK_ID,
      secondId: HOTEL_MK_ALT_ID,
    }).catch((err: Error) => ({ success: false, error: err.message }))
    expect(staffSwapRes.success).toBe(false)

    mockState.authMode = "super_admin"
    const stagedSuperRes = await queryStagedVendorSyncItemsAction({
      page: 1,
      pageSize: 50,
    })
    expect(stagedSuperRes.success).toBe(true)
    if (stagedSuperRes.success) {
      expect(stagedSuperRes.totalCount).toBe(1)
      expect(stagedSuperRes.items[0]?.vendorExternalRef).toBe("upsky:staged:901")
    }

    const superHiddenOpts = await getAdminFlightOptionsAction(hiddenPkgId)
    expect(superHiddenOpts.success).toBe(true)
    if (superHiddenOpts.success) {
      expect(superHiddenOpts.includeWholesale).toBe(true)
      expect(superHiddenOpts.options[0]?.netQuadPkr).toBe(295_000)
    }

    const selfSwapRes = await swapCatalogEntityOrderAction({
      entity: "hotels",
      firstId: HOTEL_MK_ID,
      secondId: HOTEL_MK_ID,
    })
    expect(selfSwapRes.success).toBe(false)

    const validSwapRes = await swapCatalogEntityOrderAction({
      entity: "hotels",
      firstId: HOTEL_MK_ID,
      secondId: HOTEL_MK_ALT_ID,
    })
    expect(validSwapRes.success).toBe(true)
    expect(mockState.hotels[0]?.sortOrder).toBe(2)
    expect(mockState.hotels[1]?.sortOrder).toBe(1)

    // E-064 & E-065 UI verification on PackageWorkbenchClient & VendorSyncInboxClient
    const workbenchHtml = renderToStaticMarkup(
      React.createElement(PackageWorkbenchClient, {
        initialPackages: [],
        airlines: [],
        hotels: [],
        departureCities: [],
        todayPktIso: "2026-12-09",
        isSuperAdmin: true,
      })
    )
    expect(workbenchHtml).toContain("UET")

    const inboxHtml = renderToStaticMarkup(
      React.createElement(VendorSyncInboxClient, {
        isSuperAdmin: true,
        suppliers: [
          {
            id: SUPPLIER_UPSKY_ID,
            name: "UpSky Group",
            slug: "upsky",
            codePrefix: "UPK",
            vendorAdapter: "upsky_mcp",
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 12_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            commissionDeductionPkr: 22_000,
            autoUpdatePublishedOnSync: true,
            liveFlightsCount: 10,
            totalFlightsCount: 12,
            liveTicketsCount: 5,
            totalTicketsCount: 5,
            totalCombinationsCount: 120,
            lastSyncedAt: "2026-12-09T05:00:00.000Z",
            updatedAt: "2026-12-09T05:00:00.000Z",
          },
          {
            id: SUPPLIER_JINNAH_ID,
            name: "Jinnah Travels",
            slug: "jinnah",
            codePrefix: "JNH",
            vendorAdapter: "jinnah_mcp",
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 0,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            commissionDeductionPkr: 0,
            autoUpdatePublishedOnSync: false,
            liveFlightsCount: 40,
            totalFlightsCount: 40,
            liveTicketsCount: 0,
            totalTicketsCount: 0,
            totalCombinationsCount: 600,
            lastSyncedAt: "2026-12-09T05:00:00.000Z",
            updatedAt: "2026-12-09T05:00:00.000Z",
          },
        ],
        initialStagedItems: [],
        initialStagedPagination: {
          page: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 1,
        },
      })
    )
    expect(inboxHtml).toContain("2xl:grid-cols-4")
    expect(inboxHtml).toContain("Auto-Update Published")
    expect(inboxHtml).toContain("Auto-Publish New Items")
    expect(inboxHtml).toContain("Overwrite custom package markups")
    expect(inboxHtml).toContain("Staged Review Queue")
    // Spec 0074 Q1: UpSky (`comtype=1 only`) and Jinnah Travels (complete packages) both render Package Commission Deduction; neither renders Ticket Commission inputs
    expect(inboxHtml).toContain(
      "UpSky Package Commission Deduction (PKR · comtype=1 only)"
    )
    expect(inboxHtml).toContain(
      "Jinnah Travels Package Commission Deduction (PKR)"
    )
    expect(inboxHtml).not.toContain("Umrah Ticket Commission (PKR)")
  })

  // ---------------------------------------------------------------------------
  // 8. Stage 1 Audit Regression Suite: Return-Flight Dedup, Star-Tier Facet Hydration,
  //    UpSky Non-Commission Delta Guard & Synced Land-Only Detail Page Resolution
  // ---------------------------------------------------------------------------
  it("preserves distinct same-day morning vs afternoon return flights in both /group-tickets and Umrah flight packages while still deduping identical return flights", async () => {
    seedBaseReferences()

    // A. Group tickets: SV 739 outbound on 2026-12-26..2027-01-15 with SV:732 (09:50) vs SV:738 (17:15) return
    const morningReturnTicket: PublicGroupTicketDto = {
      id: "tkt-ret-732",
      slug: "lhe-jed-sv739-ret732",
      ticketCode: "ART-TK-732",
      category: "umrah",
      isRoundTrip: true,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineNameSnapshot: "Saudia",
      airline: { id: AIRLINE_SV_ID, name: "Saudia", iataCode: "SV", logoUrl: null },
      departureCity: { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
      outboundFlightNumber: "SV:739",
      outboundDate: "2026-12-26",
      outboundTime: "01:35",
      returnFlightNumber: "SV:732",
      returnDate: "2027-01-15",
      returnTime: "09:50",
      baggageAllowance: "46 Kg",
      mealIncluded: true,
      totalSeats: 7,
      bookedSeats: 0,
      seatsRemaining: 7,
      status: "open",
      adultPricePkr: 191_000,
      childPricePkr: 191_000,
      infantPricePkr: 39_000,
      isFeatured: false,
      updatedAt: new Date("2026-12-11T10:00:00.000Z"),
    }
    const afternoonReturnTicket: PublicGroupTicketDto = {
      ...morningReturnTicket,
      id: "tkt-ret-738-a",
      slug: "lhe-jed-sv739-ret738-a",
      ticketCode: "ART-TK-738A",
      returnFlightNumber: "SV:738",
      returnTime: "17:15",
      totalSeats: 15,
      seatsRemaining: 15,
    }
    const afternoonReturnDuplicate: PublicGroupTicketDto = {
      ...afternoonReturnTicket,
      id: "tkt-ret-738-b",
      slug: "lhe-jed-sv739-ret738-b",
      outboundFlightNumber: "SV 0739",
      returnFlightNumber: "SV-0738",
      adultPricePkr: 189_000,
      totalSeats: 10,
      seatsRemaining: 10,
    }

    const dedupedTickets = deduplicatePublicGroupTickets([
      morningReturnTicket,
      afternoonReturnTicket,
      afternoonReturnDuplicate,
    ])
    expect(dedupedTickets).toHaveLength(2)
    expect(dedupedTickets.map((t) => t.returnFlightNumber)).toEqual([
      "SV:732",
      "SV-0738",
    ])
    expect(dedupedTickets[0]?.seatsRemaining).toBe(7)
    // Spec 0066 (AC-2): primary winner (189k) keeps exact seatsRemaining=10 (no Math.max inflation)
    expect(dedupedTickets[1]?.seatsRemaining).toBe(10)
    expect(dedupedTickets[1]?.adultPricePkr).toBe(189_000)
    expect(dedupedTickets[1]?.backupOffers).toEqual([
      expect.objectContaining({
        ticketId: "tkt-ret-738-a",
        seatsRemaining: 15,
        adultPricePkr: 191_000,
      }),
    ])

    // B. Umrah packages: SV-735 outbound on 2027-01-06..2027-01-26 with SV-738 vs SV-734 return
    const pkgRet738 = "56000000-0000-4000-8000-000000000001"
    const pkgRet734 = "56000000-0000-4000-8000-000000000002"
    mockState.packages = [
      makePackageRow({
        id: pkgRet738,
        slug: "21-day-umrah-lahore-2027-01-06-aa1111",
        title: "21 Days Saudia Umrah",
        durationDays: 21,
        supplierId: SUPPLIER_JINNAH_ID,
      }),
      makePackageRow({
        id: pkgRet734,
        slug: "21-day-umrah-lahore-2027-01-06-bb2222",
        title: "21 Days Saudia Umrah",
        durationDays: 21,
        supplierId: SUPPLIER_JINNAH_ID,
      }),
    ]
    mockState.departures = [
      makeDepartureRow({
        id: "66000000-0000-4000-8000-000000000001",
        packageId: pkgRet738,
        departureDate: "2027-01-06",
        returnDate: "2027-01-26",
        outboundFlightNumber: "SV-735",
        returnFlightNumber: "SV-738",
      }),
      makeDepartureRow({
        id: "66000000-0000-4000-8000-000000000002",
        packageId: pkgRet734,
        departureDate: "2027-01-06",
        returnDate: "2027-01-26",
        outboundFlightNumber: "SV 735",
        returnFlightNumber: "SV-734",
      }),
    ]

    const board = await queryPublicUmrahFlightBoard()
    expect(board.totalAllFlights).toBe(2)
    // Spec 0068 (AC-2): normalized 9-segment canonicalFlightKey appends colon-free stop token
    expect(board.flights.map((f) => f.canonicalFlightKey).sort()).toEqual([
      "LHE:JED:2027-01-06:2027-01-26:SV:SV735:SV734:with_flight:0S",
      "LHE:JED:2027-01-06:2027-01-26:SV:SV735:SV738:with_flight:0S",
    ])
  })

  it("matches non-lead 3-star and 4-star hydrated compactOptions on gateway tier facet pages and sitemap", async () => {
    seedBaseReferences()
    const hotelShuttleId = "47000000-0000-4000-8000-000000000001"
    const hotel3StarId = "47000000-0000-4000-8000-000000000002"
    const hotel4StarId = "47000000-0000-4000-8000-000000000003"
    const hotelMdId = "47000000-0000-4000-8000-000000000004"
    const pkgMultiTierId = "57000000-0000-4000-8000-000000000001"
    const depMultiTierId = "67000000-0000-4000-8000-000000000001"

    mockState.hotels = [
      makeHotelRow({
        id: hotelShuttleId,
        name: "Kiswah Shuttle Residence",
        canonicalKey: "kiswah-shuttle-residence",
        city: "makkah",
        starRating: null,
        distanceMeters: 1600,
        accessType: "shuttle",
      }),
      makeHotelRow({
        id: hotel3StarId,
        name: "Dar Al Eiman Al Khalil",
        canonicalKey: "dar-al-eiman-al-khalil",
        city: "makkah",
        starRating: 3,
        distanceMeters: 480,
        accessType: "walking",
      }),
      makeHotelRow({
        id: hotel4StarId,
        name: "Emaar Grand Makkah",
        canonicalKey: "emaar-grand-makkah",
        city: "makkah",
        starRating: 4,
        distanceMeters: 380,
        accessType: "walking",
      }),
      makeHotelRow({
        id: hotelMdId,
        name: "Karam Al Khair Madinah",
        canonicalKey: "karam-al-khair-madinah",
        city: "madinah",
        starRating: null,
        distanceMeters: 300,
        accessType: "walking",
      }),
    ]

    // Lead package row is economy/shuttle (null stars) because option #1 is cheapest
    mockState.packages = [
      makePackageRow({
        id: pkgMultiTierId,
        slug: "21-day-umrah-from-lahore-2027-01-18-cc3333",
        title: "21 Days Multi-Tier Umrah from Lahore",
        tier: "economy",
        durationDays: 21,
        makkahHotelId: hotelShuttleId,
        madinahHotelId: hotelMdId,
        makkahHotelNameSnapshot: "Kiswah Shuttle Residence",
        makkahStars: null,
        makkahDistanceMeters: 1600,
        makkahIsShuttle: true,
        madinahHotelNameSnapshot: "Karam Al Khair Madinah",
        madinahStars: null,
        madinahDistanceMeters: 300,
        sharingPricePkr: 235_000,
        quadPricePkr: 250_000,
        supplierId: SUPPLIER_JINNAH_ID,
        markupValue: 0,
      }),
    ]
    mockState.departures = [
      makeDepartureRow({
        id: depMultiTierId,
        packageId: pkgMultiTierId,
        departureCityId: CITY_LHE_ID,
        departureDate: "2027-01-18",
        returnDate: "2027-02-07",
        outboundFlightNumber: "SV-735",
        returnFlightNumber: "SV-738",
      }),
    ]
    mockState.syncRows = [
      {
        id: "77000000-0000-4000-8000-000000000001",
        supplierId: SUPPLIER_JINNAH_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "UG-101900",
        flightGroupKey: "LHE:2027-01-18:SV735",
        upstreamSource: "jinnah-api-v1",
        status: "published",
        publishedPackageId: pkgMultiTierId,
        publishedDepartureId: depMultiTierId,
        publishedTicketId: null,
        lastSyncedAt: new Date("2026-12-11T09:00:00.000Z"),
        payloadJson: compactVendorPackagePayloadForStorage({
          vendorExternalRef: "UG-101900",
          packageMode: "with_flight",
          title: "21 Days Multi-Tier Umrah from Lahore",
          durationDays: 21,
          makkahNights: 12,
          madinahNights: 8,
          gatewayCode: "LHE",
          airlineIataCode: "SV",
          outboundFlight: { flightNumber: "SV-735", departureDate: "2027-01-18" },
          returnFlight: { flightNumber: "SV-738", departureDate: "2027-02-07" },
          makkahHotel: {
            name: "Kiswah Shuttle Residence",
            stars: null,
            distanceMeters: 1600,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Karam Al Khair Madinah",
            stars: null,
            distanceMeters: 300,
            isShuttle: false,
          },
          trueNetPkr: {
            sharing: 235_000,
            quint: null,
            quad: 250_000,
            triple: 270_000,
            double: 300_000,
            childWithoutBed: null,
            infant: 55_000,
          },
          hotelOptions: [
            {
              optionRef: "opt-shuttle",
              title: "Kiswah Shuttle Residence & Karam Al Khair",
              makkahNights: 12,
              madinahNights: 8,
              makkahHotel: {
                name: "Kiswah Shuttle Residence",
                stars: null,
                distanceMeters: 1600,
                isShuttle: true,
              },
              madinahHotel: {
                name: "Karam Al Khair Madinah",
                stars: null,
                distanceMeters: 300,
                isShuttle: false,
              },
              trueNetPkr: {
                sharing: 235_000,
                quint: null,
                quad: 250_000,
                triple: 270_000,
                double: 300_000,
                childWithoutBed: null,
                infant: 55_000,
              },
            },
            {
              optionRef: "opt-3star",
              title: "Dar Al Eiman Al Khalil & Karam Al Khair",
              makkahNights: 12,
              madinahNights: 8,
              makkahHotel: {
                name: "Dar Al Eiman Al Khalil",
                stars: null,
                distanceMeters: 480,
                isShuttle: false,
              },
              madinahHotel: {
                name: "Karam Al Khair Madinah",
                stars: null,
                distanceMeters: 300,
                isShuttle: false,
              },
              trueNetPkr: {
                sharing: 275_000,
                quint: null,
                quad: 295_000,
                triple: 320_000,
                double: 360_000,
                childWithoutBed: null,
                infant: 55_000,
              },
            },
            {
              optionRef: "opt-4star",
              title: "Emaar Grand Makkah & Karam Al Khair",
              makkahNights: 12,
              madinahNights: 8,
              makkahHotel: {
                name: "Emaar Grand Makkah",
                stars: null,
                distanceMeters: 380,
                isShuttle: false,
              },
              madinahHotel: {
                name: "Karam Al Khair Madinah",
                stars: null,
                distanceMeters: 300,
                isShuttle: false,
              },
              trueNetPkr: {
                sharing: 325_000,
                quint: null,
                quad: 350_000,
                triple: 385_000,
                double: 435_000,
                childWithoutBed: null,
                infant: 55_000,
              },
            },
          ],
        }),
      },
    ]

    const threeStarFacet = await getUmrahFacetPageData("lahore", "3-star")
    expect(threeStarFacet).not.toBeNull()
    expect(threeStarFacet!.stats.matchingFlightsCount).toBe(1)
    expect(threeStarFacet!.boardData.flights).toHaveLength(1)
    expect(
      threeStarFacet!.boardData.flights[0]?.previewOption?.makkahHotelName
    ).toBe("Dar Al Eiman Al Khalil")
    expect(threeStarFacet!.boardData.flights[0]?.previewOption?.makkahStars).toBe(
      3
    )

    const fourStarFacet = await getUmrahFacetPageData("lahore", "4-star")
    expect(fourStarFacet).not.toBeNull()
    expect(fourStarFacet!.stats.matchingFlightsCount).toBe(1)
    expect(
      fourStarFacet!.boardData.flights[0]?.previewOption?.makkahHotelName
    ).toBe("Emaar Grand Makkah")

    const fiveStarFacet = await getUmrahFacetPageData("lahore", "5-star")
    expect(fiveStarFacet).not.toBeNull()
    expect(fiveStarFacet!.stats.matchingFlightsCount).toBe(0)

    const snapshot = await getPublicUmrahMatrixSnapshot()
    expect(
      doesFlightMatchTierFacet(snapshot.flights[0]!, "3-star", undefined, [])
    ).toBe(false)

    // Verify regional gateway tier facet sitemap inclusion when non-lead 3-star option exists
    const cityMuxId = "10000000-0000-4000-8000-000000000009"
    mockState.cities.push({
      id: cityMuxId,
      cityName: "Multan",
      airportCode: "MUX",
      isActive: true,
    })
    mockState.departures[0]!.departureCityId = cityMuxId
    invalidateFlightMatrixCache()

    const sitemapEntries = await getAllIndexableUmrahFacetSitemapEntries()
    expect(
      sitemapEntries.some((e) =>
        e.url.endsWith("/umrah-packages/from-multan/3-star")
      )
    ).toBe(true)
    expect(
      sitemapEntries.some((e) =>
        e.url.endsWith("/umrah-packages/from-multan/5-star")
      )
    ).toBe(false)
  })

  it("guards UpSky non_commission matrix options from commission deltas and prevents active land_only detail pages from 308 redirecting", async () => {
    // 1. computeMatrixOptionCommissionDeltaPkr never shifts UpSky non_commission payloads
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        {
          vendorAdapter: "upsky_mcp",
          slug: "upsky",
          commissionDeductionPkr: 30_000,
        },
        {
          upstreamSource: "non_commission",
          commissionNormalizedPkr: 22_000,
        }
      )
    ).toBe(0)
    expect(
      computeMatrixOptionCommissionDeltaPkr(
        {
          vendorAdapter: "upsky_mcp",
          slug: "upsky",
          commissionDeductionPkr: 30_000,
        },
        {
          upstreamSource: "commission",
          commissionNormalizedPkr: 22_000,
        }
      )
    ).toBe(8_000)

    // 2. Active synced land_only package with ephemeral -flexible-<hash6> slug and 0 departures stays 200 OK (expiredRedirectPath: null)
    const landOnlySlug = "10-day-umrah-land-only-flexible-a1b2c3"
    const expiredFlightSlug = "15-day-umrah-from-lahore-2026-11-01-d4e5f6"

    const indexRes = buildCanonicalPackageIndexResolution({
      todayPktIso: "2026-12-14",
      packages: [
        {
          id: "58000000-0000-4000-8000-000000000001",
          slug: landOnlySlug,
          packageMode: "land_only",
          durationDays: 10,
          airlineId: null,
          makkahHotelId: HOTEL_MK_ID,
          makkahHotelNameSnapshot: "Swissotel Makkah",
          makkahHotelName: "Swissotel Makkah",
          madinahHotelId: HOTEL_MD_ID,
          madinahHotelNameSnapshot: "Anwar Al Madinah",
          madinahHotelName: "Anwar Al Madinah",
          sharingPricePkr: 0,
          quintPricePkr: 0,
          quadPricePkr: 145_000,
          triplePricePkr: 165_000,
          doublePricePkr: 195_000,
          isFeatured: false,
          sortOrder: 0,
          updatedAt: new Date("2026-12-14T00:00:00.000Z"),
        },
        {
          id: "58000000-0000-4000-8000-000000000002",
          slug: expiredFlightSlug,
          packageMode: "with_flight",
          durationDays: 15,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: HOTEL_MK_ID,
          makkahHotelNameSnapshot: "Swissotel Makkah",
          makkahHotelName: "Swissotel Makkah",
          madinahHotelId: HOTEL_MD_ID,
          madinahHotelNameSnapshot: "Anwar Al Madinah",
          madinahHotelName: "Anwar Al Madinah",
          sharingPricePkr: 250_000,
          quintPricePkr: 0,
          quadPricePkr: 270_000,
          triplePricePkr: 295_000,
          doublePricePkr: 340_000,
          isFeatured: false,
          sortOrder: 0,
          updatedAt: new Date("2026-11-01T00:00:00.000Z"),
        },
      ],
      departures: [
        {
          packageId: "58000000-0000-4000-8000-000000000002",
          departureDate: "2026-11-01",
          status: "closed",
          airportCode: "LHE",
          sharingPriceOverridePkr: null,
          quintPriceOverridePkr: null,
          quadPriceOverridePkr: null,
          triplePriceOverridePkr: null,
          doublePriceOverridePkr: null,
          updatedAt: new Date("2026-11-01T00:00:00.000Z"),
        },
      ],
    })

    const landOnlyHit = indexRes.bySlug.get(landOnlySlug)
    expect(landOnlyHit).toBeDefined()
    expect(landOnlyHit?.hasUpcomingDepartures).toBe(true)
    expect(landOnlyHit?.expiredRedirectPath).toBeNull()
    expect(landOnlyHit?.canonicalPath).toBe(`/umrah-packages/${landOnlySlug}`)
    expect(landOnlyHit?.noIndex).toBe(true)
    expect(landOnlyHit?.followLinks).toBe(true)

    const expiredFlightHit = indexRes.bySlug.get(expiredFlightSlug)
    expect(expiredFlightHit?.hasUpcomingDepartures).toBe(false)
    expect(expiredFlightHit?.expiredRedirectPath).toBe(
      "/umrah-packages/from-lahore/15-days"
    )

    // Fallback branch in resolveUmrahPackageSeoIndexing when snapshot misses slug
    seedBaseReferences()
    const fallbackLandOnlyDto: PublicGroupPackageDto = {
      id: "58000000-0000-4000-8000-000000000099",
      slug: "14-day-umrah-land-only-flexible-f9e8d7",
      title: "14 Days Land-Only Umrah",
      tier: "gold",
      packageMode: "land_only",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 7,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: false,
      quadPricePkr: 155_000,
      triplePricePkr: 175_000,
      doublePricePkr: 205_000,
      sharingPricePkr: 0,
      quintPricePkr: 0,
      childWithoutBedPricePkr: 0,
      infantPricePkr: 45_000,
      makkahHotelNameSnapshot: "Swissotel Makkah",
      makkahDistanceMeters: 150,
      makkahStars: 5,
      makkahIsShuttle: false,
      madinahHotelNameSnapshot: "Anwar Al Madinah",
      madinahDistanceMeters: 120,
      madinahStars: 5,
      madinahIsShuttle: false,
      makkahHotel: null,
      madinahHotel: null,
      airline: null,
      giftedInclusions: [],
      multiHotelOptions: [],
      highlights: [],
      isFeatured: false,
      isActive: true,
      departures: [],
    }
    const fallbackResolved = await resolveUmrahPackageSeoIndexing(
      fallbackLandOnlyDto.slug,
      fallbackLandOnlyDto
    )
    expect(fallbackResolved.hasUpcomingDepartures).toBe(true)
    expect(fallbackResolved.expiredRedirectPath).toBeNull()
    expect(fallbackResolved.canonicalPath).toBe(
      `/umrah-packages/${fallbackLandOnlyDto.slug}`
    )
  })
})
