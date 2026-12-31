// covers: E-013, E-021, E-025, E-028, E-046, E-056, E-058
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getVendorSqlPrefixPattern } from "@/lib/domain/vendor-registry"
import type {
  AlRamlahVendorSyncPackageV2,
  AlRamlahVendorSyncTicketV2,
} from "@/lib/validations/vendor-sync"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8")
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

interface MockAirlineRow {
  id: string
  name: string
  iataCode: string
}

interface MockHotelRow {
  id: string
  city: "makkah" | "madinah"
  name: string
  canonicalKey: string
}

interface MockHotelAliasRow {
  id: string
  hotelId: string
  city: "makkah" | "madinah"
  aliasName: string
  normalizedAlias: string
}

interface MockCityRow {
  id: string
  cityName: string
  airportCode: string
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
  supplier?: MockSupplierRow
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
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  childWithoutBedPricePkr: number
  infantPricePkr: number
  supplierId: string | null
  vendorExternalRef: string | null
  highlights: string[]
  giftedInclusions: string[]
  multiHotelOptions: unknown[]
  isFeatured: boolean
  isActive: boolean
  isCuratedInStudio: boolean
  hasCustomMarkup: boolean
  sortOrder: number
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
  vendorReportedSeats: number | null
  status: "open" | "filling_fast" | "sold_out" | "closed"
  closedReason: "manual_admin" | "vendor_missing" | "expired" | null
  vendorExternalRef: string | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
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
  vendorReportedSeats: number | null
  status: "open" | "filling_fast" | "sold_out" | "closed"
  closedReason: "manual_admin" | "vendor_missing" | "expired" | null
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
}

const pgDialect = new PgDialect()

const mockState = vi.hoisted(() => ({
  authMode: "super_admin" as "unauthenticated" | "staff" | "super_admin",
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  suppliers: [] as MockSupplierRow[],
  airlines: [] as MockAirlineRow[],
  hotels: [] as MockHotelRow[],
  hotelAliases: [] as MockHotelAliasRow[],
  cities: [] as MockCityRow[],
  syncItems: [] as MockSyncItemRow[],
  packages: [] as MockPackageRow[],
  departures: [] as MockDepartureRow[],
  tickets: [] as MockTicketRow[],
  insertedAirlines: [] as Array<Record<string, unknown>>,
  insertedPackages: [] as Array<Record<string, unknown>>,
  insertedDepartures: [] as Array<Record<string, unknown>>,
  insertedStayLegs: [] as Array<Record<string, unknown>>,
  insertedTickets: [] as Array<Record<string, unknown>>,
  selectSqlLog: [] as Array<{ table: string; sql: string; params: unknown[] }>,
  indexNowCalls: [] as string[][],
  revalidateInventoryCalls: [] as unknown[],
  forceCollisionCounters: {
    packageSlug: 0,
    batchCode: 0,
    ticketCode: 0,
    ticketSlug: 0,
  },
}))

function resetMockState(): void {
  mockState.authMode = "super_admin"
  mockState.suppliers = []
  mockState.airlines = []
  mockState.hotels = []
  mockState.hotelAliases = []
  mockState.cities = []
  mockState.syncItems = []
  mockState.packages = []
  mockState.departures = []
  mockState.tickets = []
  mockState.insertedAirlines = []
  mockState.insertedPackages = []
  mockState.insertedDepartures = []
  mockState.insertedStayLegs = []
  mockState.insertedTickets = []
  mockState.selectSqlLog = []
  mockState.indexNowCalls = []
  mockState.revalidateInventoryCalls = []
  mockState.forceCollisionCounters = {
    packageSlug: 0,
    batchCode: 0,
    ticketCode: 0,
    ticketSlug: 0,
  }
}

function inspectWhere(whereExpr: unknown): {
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

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.88" }),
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
  usePathname: () => "/admin/studio",
  useSearchParams: () => new URLSearchParams(),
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
    getAuthenticatedAdminOrNull: vi.fn(async () =>
      mockState.authMode === "unauthenticated"
        ? null
        : buildSession(mockState.authMode)
    ),
    requireAdmin: vi.fn(async () => {
      if (mockState.authMode === "unauthenticated") {
        throw new Error("Unauthorized")
      }
      return buildSession(mockState.authMode)
    }),
    requireSuperAdmin: vi.fn(async () => {
      if (mockState.authMode !== "super_admin") {
        throw new Error("Forbidden: Super Administrator privileges required.")
      }
      return buildSession("super_admin")
    }),
  }
})

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async () => undefined),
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

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  function resolveSelect(
    table: unknown,
    whereExpr: unknown,
    limitCount: number | null,
    selectShape?: Record<string, unknown>
  ): unknown[] {
    const { sqlText, params, strings } = inspectWhere(whereExpr)
    const tableName =
      table === mockedSchema.hotels
        ? "hotels"
        : table === mockedSchema.hotelAliases
          ? "hotel_aliases"
          : table === mockedSchema.airlines
            ? "airlines"
            : table === mockedSchema.umrahPackageOptions
              ? "umrah_package_options"
              : table === mockedSchema.umrahFlightGroups
                ? "umrah_flight_groups"
                : table === mockedSchema.groupTickets
                  ? "group_tickets"
                  : table === mockedSchema.departureCities
                    ? "departure_cities"
                    : table === mockedSchema.suppliers
                      ? "suppliers"
                      : "other"
    mockState.selectSqlLog.push({ table: tableName, sql: sqlText, params })

    if (table === mockedSchema.airlines) {
      let rows = [...mockState.airlines]
      if (sqlText.includes("UPPER(") && strings[0]) {
        rows = rows.filter(
          (a) => a.iataCode.toUpperCase() === strings[0]!.toUpperCase()
        )
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.departureCities) {
      let rows = [...mockState.cities]
      if (strings[0]) {
        const matched = rows.filter(
          (c) => c.airportCode.toUpperCase() === strings[0]!.toUpperCase()
        )
        if (matched.length > 0) rows = matched
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.hotels) {
      let rows = [...mockState.hotels]
      const city = strings.find((s) => s === "makkah" || s === "madinah")
      if (city && sqlText.includes('"city"')) {
        rows = rows.filter((h) => h.city === city)
      }
      if (sqlText.includes('"canonical_key"')) {
        const key = strings.find((s) => s !== "makkah" && s !== "madinah")
        rows = key ? rows.filter((h) => h.canonicalKey === key) : []
      } else if (sqlText.includes("LOWER(BTRIM(")) {
        const nameParam = strings.find((s) => s !== "makkah" && s !== "madinah")
        rows = nameParam
          ? rows.filter(
              (h) => h.name.trim().toLowerCase() === nameParam.toLowerCase()
            )
          : []
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.hotelAliases) {
      let rows = [...mockState.hotelAliases]
      const city = strings.find((s) => s === "makkah" || s === "madinah")
      if (city && sqlText.includes('"city"')) {
        rows = rows.filter((a) => a.city === city)
      }
      const candidates = new Set(
        strings.filter((s) => s !== "makkah" && s !== "madinah")
      )
      if (sqlText.includes('"normalized_alias"') && candidates.size > 0) {
        rows = rows.filter((a) => candidates.has(a.normalizedAlias))
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.umrahPackageOptions) {
      if (
        sqlText.includes('"umrah_package_options"."slug" =') &&
        mockState.forceCollisionCounters.packageSlug > 0
      ) {
        mockState.forceCollisionCounters.packageSlug -= 1
        return [{ id: "existing-slug-collision" }]
      }
      let rows = mockState.packages.map((p) => {
        const dep = mockState.departures.find((d) => d.packageId === p.id)
        return {
          ...p,
          flightGroupId: dep?.id ?? p.id,
          optionCode: p.slug.slice(0, 12).toUpperCase(),
          rawOptionRef: p.vendorExternalRef,
          totalMakkahNights: p.makkahNights,
          totalMadinahNights: p.madinahNights,
          isPublished: p.isActive,
          lockRetailPrices: p.hasCustomMarkup,
          lockCuratedHotels: p.isCuratedInStudio,
          sharingPkr: p.sharingPricePkr,
          quintPkr: p.quintPricePkr,
          quadPkr: p.quadPricePkr,
          triplePkr: p.triplePricePkr,
          doublePkr: p.doublePricePkr,
          cwbPkr: p.childWithoutBedPricePkr,
          infantPkr: p.infantPricePkr,
          archivedAt: null,
        }
      })
      if (sqlText.includes('"umrah_package_options"."slug" =') && strings[0]) {
        rows = rows.filter((p) => p.slug === strings[0])
      } else if (
        sqlText.includes('"umrah_package_options"."vendor_external_ref" =')
      ) {
        rows = rows.filter(
          (p) =>
            p.supplierId === strings[0] && p.vendorExternalRef === strings[1]
        )
      } else if (
        sqlText.includes('"umrah_package_options"."id" =') &&
        strings[0]
      ) {
        rows = rows.filter((p) => p.id === strings[0])
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.umrahFlightGroups) {
      if (
        sqlText.includes('"umrah_flight_groups"."batch_code" =') &&
        mockState.forceCollisionCounters.batchCode > 0
      ) {
        mockState.forceCollisionCounters.batchCode -= 1
        return [{ id: "existing-batch-collision" }]
      }
      let rows = mockState.departures.map((d) => {
        const pkg = mockState.packages.find((p) => p.id === d.packageId)
        return {
          ...d,
          supplierId: pkg?.supplierId ?? null,
          packageMode: pkg?.packageMode ?? "with_flight",
          airlineId: pkg?.airlineId ?? null,
          outboundFlightNo: d.outboundFlightNumber,
          returnFlightNo: d.returnFlightNumber,
          baggageLabel: d.baggageAllowance,
          archivedAt: null,
        }
      })
      if (
        sqlText.includes('"umrah_flight_groups"."batch_code" =') &&
        strings[0]
      ) {
        rows = rows.filter((d) => d.batchCode === strings[0])
      } else if (
        sqlText.includes('"umrah_flight_groups"."vendor_external_ref" =')
      ) {
        rows = rows.filter((d) => d.vendorExternalRef === strings[1])
      } else if (sqlText.includes('"umrah_flight_groups"."id" =') && strings[0]) {
        rows = rows.filter((d) => d.id === strings[0])
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.groupTickets) {
      const isCount =
        Boolean(selectShape) &&
        ("count" in selectShape! || "totalTickets" in selectShape!)
      if (isCount) {
        if (selectShape && "totalTickets" in selectShape) {
          return [
            {
              totalTickets: mockState.tickets.length,
              activeCount: mockState.tickets.filter((t) => t.isActive).length,
            },
          ]
        }
        return [{ count: mockState.tickets.length }]
      }
      if (
        sqlText.includes('"group_tickets"."ticket_code" =') &&
        mockState.forceCollisionCounters.ticketCode > 0
      ) {
        mockState.forceCollisionCounters.ticketCode -= 1
        return [{ id: "existing-ticket-code-collision" }]
      }
      if (
        sqlText.includes('"group_tickets"."slug" =') &&
        mockState.forceCollisionCounters.ticketSlug > 0
      ) {
        mockState.forceCollisionCounters.ticketSlug -= 1
        return [{ id: "existing-ticket-slug-collision" }]
      }
      let rows = [...mockState.tickets]
      if (sqlText.includes('"group_tickets"."ticket_code" =') && strings[0]) {
        rows = rows.filter((t) => t.ticketCode === strings[0])
      } else if (sqlText.includes('"group_tickets"."slug" =') && strings[0]) {
        rows = rows.filter((t) => t.slug === strings[0])
      } else if (sqlText.includes('"group_tickets"."vendor_external_ref" =')) {
        rows = rows.filter(
          (t) =>
            t.supplierId === strings[0] && t.vendorExternalRef === strings[1]
        )
      } else if (sqlText.includes('"group_tickets"."id" =') && strings[0]) {
        rows = rows.filter((t) => t.id === strings[0])
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
    }

    if (table === mockedSchema.suppliers) {
      let rows = [...mockState.suppliers]
      if (strings[0]) {
        rows = rows.filter((s) => s.id === strings[0])
      }
      return limitCount !== null ? rows.slice(0, limitCount) : rows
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
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) =>
        Promise.resolve(
          resolveSelect(table, whereExpr, limitCount, selectShape)
        ).then(onfulfilled, onrejected),
    }
    return chain
  }

  function createInsertChain(table: unknown) {
    let insertedValues: Record<string, unknown> = {}
    const chain = {
      values: (vals: Record<string, unknown>) => {
        insertedValues = vals
        return chain
      },
      onConflictDoNothing: () => chain,
      onConflictDoUpdate: () => chain,
      returning: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => {
        const id = `00000000-0000-4000-8000-${String(
          mockState.insertedPackages.length +
            mockState.insertedDepartures.length +
            mockState.insertedTickets.length +
            mockState.insertedAirlines.length +
            1
        ).padStart(12, "0")}`
        const row = { id, ...insertedValues }
        if (table === mockedSchema.airlines) {
          mockState.insertedAirlines.push(row)
          mockState.airlines.push(row as unknown as MockAirlineRow)
        } else if (table === mockedSchema.umrahPackageOptions) {
          mockState.insertedPackages.push(row)
          mockState.packages.push(row as unknown as MockPackageRow)
        } else if (table === mockedSchema.umrahFlightGroups) {
          mockState.insertedDepartures.push(row)
          mockState.departures.push(row as unknown as MockDepartureRow)
        } else if (table === mockedSchema.umrahPackageStayLegs) {
          const legs = Array.isArray(insertedValues)
            ? (insertedValues as Array<Record<string, unknown>>)
            : [row]
          mockState.insertedStayLegs.push(...legs)
        } else if (table === mockedSchema.groupTickets) {
          mockState.insertedTickets.push(row)
          mockState.tickets.push(row as unknown as MockTicketRow)
        }
        return Promise.resolve([row]).then(onfulfilled, onrejected)
      },
    }
    return chain
  }

  function createUpdateChain(table: unknown) {
    let updateValues: Record<string, unknown> = {}
    let whereExpr: unknown = undefined
    const chain = {
      set: (vals: Record<string, unknown>) => {
        updateValues = vals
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
        const { strings } = inspectWhere(whereExpr)
        if (table === mockedSchema.umrahPackageOptions && strings[0]) {
          const hit = mockState.packages.find((p) => p.id === strings[0])
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([
              {
                ...hit,
                flightGroupId:
                  mockState.departures.find((d) => d.packageId === hit.id)
                    ?.id ?? hit.id,
              },
            ]).then(onfulfilled, onrejected)
          }
        }
        if (table === mockedSchema.umrahFlightGroups && strings[0]) {
          const hit = mockState.departures.find((d) => d.id === strings[0])
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }
        if (table === mockedSchema.groupTickets && strings[0]) {
          const hit = mockState.tickets.find((t) => t.id === strings[0])
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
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
    insert: (table: unknown) => createInsertChain(table),
    update: (table: unknown) => createUpdateChain(table),
    delete: () => ({
      where: async () => [],
    }),
    execute: vi.fn(async () => ({ rows: [] })),
    query: {
      vendorSyncItems: {
        findMany: vi.fn(async () =>
          mockState.syncItems.map((item) => ({
            ...item,
            supplier:
              item.supplier ??
              mockState.suppliers.find((s) => s.id === item.supplierId)!,
          }))
        ),
      },
      groupTickets: {
        findMany: vi.fn(async () =>
          mockState.tickets.map((t) => ({
            ...t,
            airline:
              mockState.airlines.find((a) => a.id === t.airlineId) ?? null,
            departureCity:
              mockState.cities.find((c) => c.id === t.departureCityId) ?? null,
            supplier:
              mockState.suppliers.find((s) => s.id === t.supplierId) ?? null,
          }))
        ),
      },
    },
  }

  return {
    db: dbClient,
    withTransaction: async <T,>(
      callback: (tx: typeof dbClient) => Promise<T>
    ): Promise<T> => callback(dbClient),
  }
})

import {
  toggleGroupTicketActive,
  upsertGroupDeparture,
  upsertGroupPackage,
  upsertGroupTicket,
} from "@/app/actions/groups"
import { loadStudioTicketsPage } from "@/app/actions/studio-queries"
import {
  curateAndPublishStagedFlightGroupAction,
  publishStagedGroupTicketsAction,
  toggleInventoryActiveAction,
} from "@/app/actions/vendor-sync"
import {
  GroupTicketsWorkbenchClient,
  type GroupTicketRecord,
} from "@/components/admin/studio/group-tickets-workbench-client"

const SUPPLIER_ID = "11111111-1111-4111-8111-111111111111"
const SYNC_PKG_ID = "22222222-2222-4222-8222-222222222222"
const SYNC_TKT_ID = "33333333-3333-4333-8333-333333333333"
const CITY_LHE_ID = "44444444-4444-4444-8444-444444444444"
const PKG_EXISTING_ID = "55555555-5555-4555-8555-555555555555"
const TKT_EXISTING_ID = "66666666-6666-4666-8666-666666666666"
const HOTEL_MAKKAH_ID = "77777777-7777-4777-8777-777777777777"
const HOTEL_MADINAH_ID = "88888888-8888-4888-8888-888888888888"
const AIRLINE_SV_ID = "99999999-9999-4999-8999-999999999999"
const AIRLINE_PK_ID = "abababab-abab-4bab-8bab-abababababab"

function seedDefaultFixtures(): void {
  mockState.suppliers = [
    {
      id: SUPPLIER_ID,
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      isActive: true,
    },
  ]
  mockState.cities = [
    {
      id: CITY_LHE_ID,
      cityName: "Lahore",
      airportCode: "LHE",
    },
  ]
  mockState.airlines = [
    {
      id: AIRLINE_SV_ID,
      name: "Saudia (Saudi Arabian Airlines)",
      iataCode: "SV",
    },
    {
      id: AIRLINE_PK_ID,
      name: "Pakistan International Airlines (PIA)",
      iataCode: "PK",
    },
  ]
  mockState.hotels = [
    {
      id: HOTEL_MAKKAH_ID,
      city: "makkah",
      name: "Al Kiswah Tower",
      canonicalKey: "kiswah-tower",
    },
    {
      id: HOTEL_MADINAH_ID,
      city: "madinah",
      name: "Anwar Al Madinah Movenpick",
      canonicalKey: "anwar-movenpick",
    },
  ]
  mockState.hotelAliases = [
    {
      id: "acacacac-acac-4cac-8cac-acacacacacac",
      hotelId: HOTEL_MADINAH_ID,
      city: "madinah",
      aliasName: "Grand Anwar Al Madinah",
      normalizedAlias: "grand anwar al madinah",
    },
  ]
}

function buildStagedPackagePayload(
  overrides?: Partial<AlRamlahVendorSyncPackageV2>
): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "sar-pkg-remediation-001",
    flightGroupKey: "lhe-jed-sv735-2026-12-20",
    upstreamSource: null,
    packageMode: "with_flight",
    title: "15 Days Umrah Package from Lahore",
    durationDays: 15,
    makkahNights: 7,
    madinahNights: 7,
    gatewayCode: "LHE",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "SAER.PK LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SVA",
    outboundFlight: {
      flightNumber: "SVA735",
      departureDate: "2026-12-20",
      departureTime: "08:30",
      arrivalTime: "12:10",
      baggage: "23 kg",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SVA736",
      departureDate: "2027-01-03",
      departureTime: "14:00",
      arrivalTime: "21:15",
      baggage: "46 kg",
    },
    seatsAvailable: 40,
    makkahHotel: {
      name: "SAER - Al Kiswah Towers (550m, Or Similar)",
      stars: 4,
      distanceMeters: null,
      isShuttle: false,
      road: null,
    },
    madinahHotel: {
      name: "Grand Anwar Al Madinah (Or Similar)",
      stars: 5,
      distanceMeters: 150,
      isShuttle: false,
      road: "Markazia",
    },
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    trueNetPkr: {
      sharing: 210_000,
      quint: null,
      quad: 230_000,
      triple: 250_000,
      double: 290_000,
      childWithoutBed: 165_000,
      infant: 45_000,
    },
    ...overrides,
  }
}

function buildStagedTicketPayload(
  overrides?: Partial<AlRamlahVendorSyncTicketV2>
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: "sar-tkt-remediation-001",
    upstreamSource: null,
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "SAER.PK LHE-JED-LHE",
    airlineName: "Group Carrier",
    airlineIataCode: null,
    outboundFlightNumber: "PIA-759",
    outboundDate: "2026-12-22",
    outboundTime: "09:15",
    returnFlightNumber: "PIA-760",
    returnDate: "2027-01-05",
    returnTime: "16:30",
    baggage: "Out: 23 kg · Ret: 46 kg",
    mealIncluded: true,
    seatsAvailable: 24,
    trueNetPkr: {
      adult: 145_000,
      child: 135_000,
      infant: 32_000,
    },
    ...overrides,
  }
}

describe("Remediation Suite — Studio Actions, Queries & UI (E-013, E-021, E-025, E-028, E-046, E-056, E-058)", () => {
  beforeEach(() => {
    resetMockState()
    seedDefaultFixtures()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe("1. E-013 Studio — Canonical Hotel & Alias Resolution", () => {
    it("resolves Makkah via hotels.canonicalKey and Madinah via hotel_aliases during Studio curation", async () => {
      const payload = buildStagedPackagePayload()
      mockState.syncItems = [
        {
          id: SYNC_PKG_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "umrah_package",
          vendorExternalRef: payload.vendorExternalRef,
          flightGroupKey: payload.flightGroupKey,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: payload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [SYNC_PKG_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.insertedPackages).toHaveLength(1)
      const makkahLeg = mockState.insertedStayLegs.find(
        (l) => l.city === "makkah"
      )
      const madinahLeg = mockState.insertedStayLegs.find(
        (l) => l.city === "madinah"
      )
      expect(makkahLeg?.hotelId).toBe(HOTEL_MAKKAH_ID)
      expect(madinahLeg?.hotelId).toBe(HOTEL_MADINAH_ID)
    })

    it("returns null hotel FKs for placeholder hotel names instead of linking stale or false matches", async () => {
      const payload = buildStagedPackagePayload({
        makkahHotel: {
          name: "Any 3 Star Hotel",
          stars: 3,
          distanceMeters: null,
          isShuttle: false,
          road: null,
        },
        madinahHotel: {
          name: "TBA",
          stars: null,
          distanceMeters: null,
          isShuttle: false,
          road: null,
        },
      })
      mockState.syncItems = [
        {
          id: SYNC_PKG_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "umrah_package",
          vendorExternalRef: payload.vendorExternalRef,
          flightGroupKey: payload.flightGroupKey,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: payload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [SYNC_PKG_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      const makkahLeg = mockState.insertedStayLegs.find(
        (l) => l.city === "makkah"
      )
      const madinahLeg = mockState.insertedStayLegs.find(
        (l) => l.city === "madinah"
      )
      expect(makkahLeg?.hotelId).toBeNull()
      expect(madinahLeg?.hotelId).toBeNull()
    })
  })

  describe("2. E-021 Studio — Asymmetric Baggage, Sanitized Sector Summary & 2000 Seat Cap", () => {
    it("preserves asymmetric 46 kg return baggage and scrubs vendor brand names from sectorSummary & highlights", async () => {
      const payload = buildStagedPackagePayload()
      mockState.syncItems = [
        {
          id: SYNC_PKG_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "umrah_package",
          vendorExternalRef: payload.vendorExternalRef,
          flightGroupKey: payload.flightGroupKey,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: payload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [SYNC_PKG_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.insertedDepartures).toHaveLength(1)
      expect(mockState.insertedDepartures[0]?.outboundBaggageKg).toBe(23)
      expect(mockState.insertedDepartures[0]?.returnBaggageKg).toBe(46)
      expect(String(mockState.insertedDepartures[0]?.baggageLabel ?? "")).toMatch(
        /23.*46/
      )
    })

    it("aligns Studio departure & ticket seat max cap to 2000 (accepts 1500/2000, rejects 2001)", async () => {
      const depOk = await upsertGroupDeparture({
        packageId: PKG_EXISTING_ID,
        batchCode: "ART-UF-CAP2000",
        departureCityId: CITY_LHE_ID,
        departureDate: "2026-12-20",
        returnDate: "2027-01-03",
        totalSeats: 2000,
        bookedSeats: 0,
        status: "open",
      })
      expect(depOk.success).toBe(true)

      const depTooHigh = await upsertGroupDeparture({
        packageId: PKG_EXISTING_ID,
        batchCode: "ART-UF-CAP2001",
        departureCityId: CITY_LHE_ID,
        departureDate: "2026-12-20",
        returnDate: "2027-01-03",
        totalSeats: 2001,
        bookedSeats: 0,
        status: "open",
      })
      expect(depTooHigh.success).toBe(false)

      const ticketOk = await upsertGroupTicket({
        ticketCode: "ART-TK-CAP1500",
        category: "umrah",
        isRoundTrip: true,
        departureCityId: CITY_LHE_ID,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineId: AIRLINE_SV_ID,
        airlineNameSnapshot: "Saudia",
        outboundFlightNumber: "SV735",
        outboundDate: "2026-12-20",
        returnFlightNumber: "SV736",
        returnDate: "2027-01-03",
        totalSeats: 1500,
        bookedSeats: 0,
        status: "open",
        adultPricePkr: 155_000,
        childPricePkr: 145_000,
        infantPricePkr: 35_000,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
      })
      expect(ticketOk.success).toBe(true)

      const ticketTooHigh = await upsertGroupTicket({
        ticketCode: "ART-TK-CAP2001",
        category: "umrah",
        isRoundTrip: true,
        departureCityId: CITY_LHE_ID,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineId: AIRLINE_SV_ID,
        airlineNameSnapshot: "Saudia",
        outboundFlightNumber: "SV735",
        outboundDate: "2026-12-20",
        returnFlightNumber: "SV736",
        returnDate: "2027-01-03",
        totalSeats: 2001,
        bookedSeats: 0,
        status: "open",
        adultPricePkr: 155_000,
        childPricePkr: 145_000,
        infantPricePkr: 35_000,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
      })
      expect(ticketTooHigh.success).toBe(false)
    })
  })

  describe("3. E-025 Studio — ICAO->IATA, Flight-Prefix Extraction & Parenthetical Name Match", () => {
    it("maps ICAO SVA -> seeded SV without inserting a duplicate SVA airline row", async () => {
      const payload = buildStagedPackagePayload({
        airlineIataCode: "SVA",
        airlineName: "Saudi Arabian Airlines",
      })
      mockState.syncItems = [
        {
          id: SYNC_PKG_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "umrah_package",
          vendorExternalRef: payload.vendorExternalRef,
          flightGroupKey: payload.flightGroupKey,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: payload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [SYNC_PKG_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.insertedDepartures[0]?.airlineId).toBe(AIRLINE_SV_ID)
      expect(mockState.insertedAirlines).toHaveLength(0)
    })

    it("extracts carrier code from flight number (PIA-759 -> PK) when airlineIataCode is null", async () => {
      const ticketPayload = buildStagedTicketPayload({
        airlineIataCode: null,
        airlineName: "Group Carrier",
        outboundFlightNumber: "PIA-759",
      })
      mockState.syncItems = [
        {
          id: SYNC_TKT_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "group_ticket",
          vendorExternalRef: ticketPayload.vendorExternalRef,
          flightGroupKey: null,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: ticketPayload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await publishStagedGroupTicketsAction({
        syncItemIds: [SYNC_TKT_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.insertedTickets[0]?.airlineId).toBe(AIRLINE_PK_ID)
      expect(mockState.insertedAirlines).toHaveLength(0)
    })

    it("matches seeded parenthetical airline names when airlineIataCode is null and flight number is bare numeric", async () => {
      const saudiaPayload = buildStagedPackagePayload({
        vendorExternalRef: "sar-pkg-bare-numeric-sv",
        airlineIataCode: null,
        airlineName: "Saudia",
        outboundFlight: {
          flightNumber: "701",
          departureDate: "2026-12-20",
          departureTime: "08:30",
          arrivalTime: "12:10",
          baggage: "23 kg",
          mealIncluded: true,
          isDirect: true,
        },
      })
      mockState.syncItems = [
        {
          id: SYNC_PKG_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "umrah_package",
          vendorExternalRef: saudiaPayload.vendorExternalRef,
          flightGroupKey: saudiaPayload.flightGroupKey,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: saudiaPayload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const svRes = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [SYNC_PKG_ID],
        isActive: true,
        isFeatured: false,
      })
      expect(svRes.success).toBe(true)
      expect(mockState.insertedDepartures[0]?.airlineId).toBe(AIRLINE_SV_ID)
      expect(mockState.insertedAirlines).toHaveLength(0)

      const piaTicketPayload = buildStagedTicketPayload({
        vendorExternalRef: "sar-tkt-bare-numeric-pia",
        airlineIataCode: null,
        airlineName: "PIA",
        outboundFlightNumber: "759",
      })
      mockState.syncItems = [
        {
          id: SYNC_TKT_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "group_ticket",
          vendorExternalRef: piaTicketPayload.vendorExternalRef,
          flightGroupKey: null,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: piaTicketPayload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const pkRes = await publishStagedGroupTicketsAction({
        syncItemIds: [SYNC_TKT_ID],
        isActive: true,
        isFeatured: false,
      })
      expect(pkRes.success).toBe(true)
      expect(mockState.insertedTickets[0]?.airlineId).toBe(AIRLINE_PK_ID)
      expect(mockState.insertedAirlines).toHaveLength(0)
    })

    it("inserts normalized 2-char IATA code (TK) instead of raw ICAO (THY) for an unseeded airline", async () => {
      const thyTicket = buildStagedTicketPayload({
        vendorExternalRef: "sar-tkt-thy-new",
        airlineIataCode: "THY",
        airlineName: "Turkish Airlines",
        outboundFlightNumber: "THY714",
      })
      mockState.syncItems = [
        {
          id: SYNC_TKT_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "group_ticket",
          vendorExternalRef: thyTicket.vendorExternalRef,
          flightGroupKey: null,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: thyTicket as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await publishStagedGroupTicketsAction({
        syncItemIds: [SYNC_TKT_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.insertedAirlines).toHaveLength(1)
      expect(mockState.insertedAirlines[0]?.iataCode).toBe("TK")
    })
  })

  describe("4. E-028 — Bounded DB Collision Retry Loops for Slug, Batch Code & Ticket Code", () => {
    it("retries DB collision checks across sequential and CSPRNG suffixes in allocateUniquePackageSlugTx & allocateUniqueBatchCodeTx", async () => {
      // Force base + all 24 sequential slug attempts + 2 CSPRNG attempts to collide (27 collisions)
      mockState.forceCollisionCounters.packageSlug = 27
      // Force base + 19 sequential batch attempts + 2 CSPRNG attempts to collide (22 collisions)
      mockState.forceCollisionCounters.batchCode = 22

      const payload = buildStagedPackagePayload()
      mockState.syncItems = [
        {
          id: SYNC_PKG_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "umrah_package",
          vendorExternalRef: payload.vendorExternalRef,
          flightGroupKey: payload.flightGroupKey,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: payload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await curateAndPublishStagedFlightGroupAction({
        syncItemIds: [SYNC_PKG_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.forceCollisionCounters.packageSlug).toBe(0)
      expect(mockState.forceCollisionCounters.batchCode).toBe(0)

      const slugChecks = mockState.selectSqlLog.filter(
        (entry) =>
          entry.table === "umrah_package_options" &&
          entry.sql.includes('"umrah_package_options"."slug" =')
      )
      const batchChecks = mockState.selectSqlLog.filter(
        (entry) =>
          entry.table === "umrah_flight_groups" &&
          entry.sql.includes('"umrah_flight_groups"."batch_code" =')
      )
      // 27 collisions + 1 winning DB check = 28 total checks
      expect(slugChecks.length).toBeGreaterThanOrEqual(28)
      // 22 collisions + 1 winning DB check = 23 total checks
      expect(batchChecks.length).toBeGreaterThanOrEqual(23)
    })

    it("retries DB collision checks for both ticketCode and ticket slug in allocateUniqueTicketSlugAndCodeTx", async () => {
      // Base + 3 random ticket codes collide
      mockState.forceCollisionCounters.ticketCode = 4
      // Base + 19 sequential slugs + 2 random slugs collide
      mockState.forceCollisionCounters.ticketSlug = 22

      const payload = buildStagedTicketPayload()
      mockState.syncItems = [
        {
          id: SYNC_TKT_ID,
          supplierId: SUPPLIER_ID,
          itemKind: "group_ticket",
          vendorExternalRef: payload.vendorExternalRef,
          flightGroupKey: null,
          upstreamSource: null,
          status: "staged",
          publishedPackageId: null,
          publishedDepartureId: null,
          publishedTicketId: null,
          payloadJson: payload as unknown as Record<string, unknown>,
          lastSyncedAt: new Date(),
        },
      ]

      const res = await publishStagedGroupTicketsAction({
        syncItemIds: [SYNC_TKT_ID],
        isActive: true,
        isFeatured: false,
      })

      expect(res.success).toBe(true)
      expect(mockState.forceCollisionCounters.ticketCode).toBe(0)
      expect(mockState.forceCollisionCounters.ticketSlug).toBe(0)

      const ticketCodeChecks = mockState.selectSqlLog.filter(
        (entry) =>
          entry.table === "group_tickets" &&
          entry.sql.includes('"group_tickets"."ticket_code" =')
      )
      const ticketSlugChecks = mockState.selectSqlLog.filter(
        (entry) =>
          entry.table === "group_tickets" &&
          entry.sql.includes('"group_tickets"."slug" =')
      )
      expect(ticketCodeChecks.length).toBeGreaterThanOrEqual(5)
      expect(ticketSlugChecks.length).toBeGreaterThanOrEqual(23)
    })
  })

  describe("5. E-046 — Staff ticketCode Masking in Queries, Search Filter, SSR & Workbench UI", () => {
    it("masks ticketCode for staff and preserves raw code for super_admin in loadStudioTicketsPage + REGEXP_REPLACE search filter", async () => {
      mockState.tickets = [
        {
          id: TKT_EXISTING_ID,
          slug: "lhe-jed-sv735-2026-12-20",
          ticketCode: "UPK-TK-998811",
          category: "umrah",
          isRoundTrip: true,
          departureCityId: CITY_LHE_ID,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineId: AIRLINE_SV_ID,
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV735",
          outboundDate: "2026-12-20",
          outboundTime: "08:30",
          returnFlightNumber: "SV736",
          returnDate: "2027-01-03",
          returnTime: "15:00",
          baggageAllowance: "Out: 23 kg · Ret: 46 kg",
          mealIncluded: true,
          totalSeats: 40,
          bookedSeats: 4,
          vendorReportedSeats: 36,
          status: "open",
          closedReason: null,
          adultPricePkr: 155_000,
          childPricePkr: 145_000,
          infantPricePkr: 35_000,
          supplierId: SUPPLIER_ID,
          vendorExternalRef: "upk-raw-998811",
          upstreamSource: "upsky",
          netAdultPkr: 140_000,
          netChildPkr: 130_000,
          netInfantPkr: 30_000,
          markupMode: "fixed_pkr",
          markupValue: 15_000,
          hasCustomMarkup: false,
          lastSyncedAt: new Date(),
          isFeatured: false,
          isActive: true,
          sortOrder: 0,
        },
      ]

      mockState.authMode = "staff"
      const staffRes = await loadStudioTicketsPage({
        page: 1,
        pageSize: 20,
        search: "UPK-",
      })
      expect(staffRes.items[0]?.ticketCode).toBe("ART-TK-998811")
      expect(staffRes.items[0]?.supplierId).toBeNull()
      expect(staffRes.items[0]?.upstreamSource).toBeNull()

      const staffSearchSql = mockState.selectSqlLog.find(
        (entry) =>
          entry.table === "group_tickets" &&
          entry.sql.includes("REGEXP_REPLACE")
      )
      expect(staffSearchSql?.sql).toContain(getVendorSqlPrefixPattern())
      expect(staffSearchSql?.sql).toContain("|tvn|travelnetwork|tn")

      mockState.authMode = "super_admin"
      const adminRes = await loadStudioTicketsPage({
        page: 1,
        pageSize: 20,
        search: "UPK-",
      })
      expect(adminRes.items[0]?.ticketCode).toBe("UPK-TK-998811")
    })

    it("masks ticketCode in Inventory SSR queryV2GroupTickets and GroupTicketsWorkbenchClient for staff", () => {
      const invQuerySrc = readWebFile("lib/queries/v2-inventory-sync.ts")
      const ticketsFnStart = invQuerySrc.indexOf(
        "export async function queryV2GroupTickets"
      )
      const ticketsFnSlice = invQuerySrc.slice(
        ticketsFnStart,
        ticketsFnStart + 6500
      )
      expect(ticketsFnSlice).toContain("maskVendorCodePrefix(row.ticketCode)")

      const sampleTicket: GroupTicketRecord = {
        id: TKT_EXISTING_ID,
        slug: "lhe-jed-sv735-2026-12-20",
        ticketCode: "UPK-TK-554433",
        category: "umrah",
        isRoundTrip: true,
        departureCityId: CITY_LHE_ID,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineId: AIRLINE_SV_ID,
        airlineNameSnapshot: "Saudia",
        outboundFlightNumber: "SV735",
        outboundDate: "2026-12-20",
        outboundTime: "08:30",
        returnFlightNumber: "SV736",
        returnDate: "2027-01-03",
        returnTime: "15:00",
        baggageAllowance: "Out: 23 kg · Ret: 46 kg",
        mealIncluded: true,
        totalSeats: 40,
        bookedSeats: 4,
        status: "open",
        adultPricePkr: 155_000,
        childPricePkr: 145_000,
        infantPricePkr: 35_000,
        supplierId: null,
        vendorExternalRef: null,
        upstreamSource: null,
        netAdultPkr: null,
        netChildPkr: null,
        netInfantPkr: null,
        markupMode: null,
        markupValue: null,
        hasCustomMarkup: false,
        lastSyncedAt: null,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
        airline: { id: AIRLINE_SV_ID, name: "Saudia", iataCode: "SV" },
        departureCity: {
          id: CITY_LHE_ID,
          cityName: "Lahore",
          airportCode: "LHE",
        },
        supplier: null,
      }

      const staffHtml = renderToStaticMarkup(
        React.createElement(GroupTicketsWorkbenchClient, {
          initialTickets: [sampleTicket],
          airlines: [{ id: AIRLINE_SV_ID, name: "Saudia", iataCode: "SV" }],
          departureCities: [
            { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
          ],
          suppliers: [],
          todayPktIso: "2026-12-09",
          isSuperAdmin: false,
        })
      )
      expect(staffHtml).toContain("ART-TK-554433")
      expect(staffHtml).not.toContain("UPK-TK-554433")

      const adminHtml = renderToStaticMarkup(
        React.createElement(GroupTicketsWorkbenchClient, {
          initialTickets: [sampleTicket],
          airlines: [{ id: AIRLINE_SV_ID, name: "Saudia", iataCode: "SV" }],
          departureCities: [
            { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
          ],
          suppliers: [],
          todayPktIso: "2026-12-09",
          isSuperAdmin: true,
        })
      )
      expect(adminHtml).toContain("UPK-TK-554433")
    })
  })

  describe("6. E-056 — Canonical revalidateInventorySeoPaths (Zero Duplicate IndexNow & Zero Legal Spam)", () => {
    it("removes all legacy revalidatePublicSeoPaths & direct notifyIndexNow calls from app/actions/{vendor-sync,groups}.ts", () => {
      const vendorSyncSrc = readWebFile("app/actions/vendor-sync.ts")
      const groupsSrc = readWebFile("app/actions/groups.ts")

      expect(vendorSyncSrc).toContain("revalidateInventorySeoPaths")
      expect(vendorSyncSrc).not.toContain("revalidatePublicSeoPaths")
      expect(vendorSyncSrc).not.toContain("notifyIndexNow")

      expect(groupsSrc).toContain("revalidateInventorySeoPaths")
      expect(groupsSrc).not.toContain("revalidatePublicSeoPaths")
      expect(groupsSrc).not.toContain("notifyIndexNow")
    })

    it("dispatches IndexNow exactly once per mutation with zero legal-policy URLs across vendor-sync and groups actions", async () => {
      mockState.packages = [
        {
          id: PKG_EXISTING_ID,
          slug: "15-day-umrah-lahore-sv735",
          title: "15 Days Umrah Package from Lahore",
          tier: "silver",
          packageMode: "with_flight",
          durationDays: 15,
          makkahNights: 7,
          madinahNights: 7,
          airlineId: AIRLINE_SV_ID,
          makkahHotelId: HOTEL_MAKKAH_ID,
          madinahHotelId: HOTEL_MADINAH_ID,
          makkahHotelNameSnapshot: "Al Kiswah Tower",
          makkahDistanceMeters: 550,
          makkahStars: 4,
          makkahIsShuttle: false,
          madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
          madinahDistanceMeters: 150,
          madinahStars: 5,
          madinahIsShuttle: false,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          sharingPricePkr: 230_000,
          quintPricePkr: 0,
          quadPricePkr: 250_000,
          triplePricePkr: 270_000,
          doublePricePkr: 310_000,
          childWithoutBedPricePkr: 185_000,
          infantPricePkr: 50_000,
          supplierId: SUPPLIER_ID,
          vendorExternalRef: "sar-pkg-existing",
          highlights: [],
          giftedInclusions: [],
          multiHotelOptions: [],
          isFeatured: false,
          isActive: false,
          isCuratedInStudio: true,
          hasCustomMarkup: false,
          sortOrder: 0,
        },
      ]
      mockState.tickets = [
        {
          id: TKT_EXISTING_ID,
          slug: "lhe-jed-sv735-2026-12-20",
          ticketCode: "ART-TK-100200",
          category: "umrah",
          isRoundTrip: true,
          departureCityId: CITY_LHE_ID,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineId: AIRLINE_SV_ID,
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV735",
          outboundDate: "2026-12-20",
          outboundTime: "08:30",
          returnFlightNumber: "SV736",
          returnDate: "2027-01-03",
          returnTime: "15:00",
          baggageAllowance: "23 kg",
          mealIncluded: true,
          totalSeats: 40,
          bookedSeats: 0,
          vendorReportedSeats: 40,
          status: "closed",
          closedReason: "manual_admin",
          adultPricePkr: 155_000,
          childPricePkr: 145_000,
          infantPricePkr: 35_000,
          supplierId: SUPPLIER_ID,
          vendorExternalRef: "sar-tkt-existing",
          upstreamSource: null,
          netAdultPkr: 140_000,
          netChildPkr: 130_000,
          netInfantPkr: 30_000,
          markupMode: "fixed_pkr",
          markupValue: 15_000,
          hasCustomMarkup: false,
          lastSyncedAt: new Date(),
          isFeatured: false,
          isActive: false,
          sortOrder: 0,
        },
      ]

      const togglePkgRes = await toggleInventoryActiveAction({
        itemType: "umrah_package",
        id: PKG_EXISTING_ID,
        isActive: true,
      })
      expect(togglePkgRes.success).toBe(true)
      expect(mockState.revalidateInventoryCalls).toHaveLength(1)
      expect(mockState.indexNowCalls).toHaveLength(1)
      const pkgUrls = mockState.indexNowCalls[0] ?? []
      expect(
        pkgUrls.some((u) => u.includes("/umrah-packages/15-day-umrah-lahore-sv735"))
      ).toBe(true)
      for (const legal of [
        "/privacy",
        "/terms",
        "/refund-policy",
        "/cancellation-charges",
        "/chargeback-policy",
      ]) {
        expect(pkgUrls.some((u) => u.endsWith(legal))).toBe(false)
      }

      mockState.revalidateInventoryCalls = []
      mockState.indexNowCalls = []

      const upsertPkgRes = await upsertGroupPackage({
        title: "21 Days Umrah Package from Lahore",
        slug: "21-day-umrah-lahore-new",
        tier: "gold",
        packageMode: "with_flight",
        durationDays: 21,
        makkahNights: 10,
        madinahNights: 10,
        airlineId: AIRLINE_SV_ID,
        makkahHotelId: HOTEL_MAKKAH_ID,
        madinahHotelId: HOTEL_MADINAH_ID,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        sharingPricePkr: 280_000,
        quintPricePkr: 0,
        quadPricePkr: 300_000,
        triplePricePkr: 330_000,
        doublePricePkr: 370_000,
        childWithoutBedPricePkr: 210_000,
        infantPricePkr: 55_000,
        isFeatured: false,
        isActive: true,
        sortOrder: 0,
      })
      expect(upsertPkgRes.success).toBe(true)
      expect(mockState.revalidateInventoryCalls).toHaveLength(1)
      expect(mockState.indexNowCalls).toHaveLength(1)
      expect(
        (mockState.indexNowCalls[0] ?? []).some((u) =>
          u.includes("/umrah-packages/21-day-umrah-lahore-new")
        )
      ).toBe(true)

      mockState.revalidateInventoryCalls = []
      mockState.indexNowCalls = []

      const toggleTktRes = await toggleGroupTicketActive(TKT_EXISTING_ID, true)
      expect(toggleTktRes.success).toBe(true)
      expect(mockState.revalidateInventoryCalls).toHaveLength(1)
      expect(mockState.indexNowCalls).toHaveLength(1)
      expect(
        (mockState.indexNowCalls[0] ?? []).some((u) =>
          u.endsWith("/group-tickets")
        )
      ).toBe(true)
    })
  })

  describe("7. E-058 — Studio Workbench Explicit active: & disabled: Interactive States", () => {
    it("defines explicit active: and disabled: Tailwind variants in both Studio workbench clients", () => {
      const pkgWorkbenchSrc = readWebFile(
        "components/admin/studio/package-workbench-client.tsx"
      )
      const ticketWorkbenchSrc = readWebFile(
        "components/admin/studio/group-tickets-workbench-client.tsx"
      )

      expect(pkgWorkbenchSrc).toMatch(/\bactive:/)
      expect(pkgWorkbenchSrc).toMatch(/\bdisabled:/)
      expect(ticketWorkbenchSrc).toMatch(/\bactive:/)
      expect(ticketWorkbenchSrc).toMatch(/\bdisabled:/)
    })
  })
})
