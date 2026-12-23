"use server"

import {
  and,
  asc,
  desc,
  eq,
  exists,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { z } from "zod"

import { evaluateVendorSyncRunnerStaleness } from "@/components/admin/settings/config-health"
import { db } from "@/db"
import * as schema from "@/db/schema"
import type { VendorSyncRunWarningsJson } from "@/db/schema/jsonb-parsers"
import type {
  GroupTicketCategory,
  PackageTier,
  UmrahPackageMode,
} from "@/db/schema/packages"
import type {
  MarkupMode,
  SeatFulfillmentMode,
  VendorAdapter,
  VendorSyncKind,
} from "@/db/schema/suppliers"
import { requireAdmin, requireSuperAdmin } from "@/lib/auth-guard"
import { getVendorSqlPrefixPattern } from "@/lib/domain/vendor-registry"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"

const VENDOR_SQL_PREFIX_PATTERN = getVendorSqlPrefixPattern()

export interface StudioPaginationMeta {
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export type StudioPackageStatusFilter = "active" | "inactive" | "all"
export type StudioPackageModeFilter = "all" | "with_flight" | "land_only"
export type StudioTicketCategoryFilter = "all" | GroupTicketCategory
export type StudioTicketSeatStatusFilter =
  | "all"
  | "open"
  | "filling_fast"
  | "sold_out"
  | "closed"

export interface StudioPackageMultiHotelOptionItem {
  pkgCode: string
  label: string
  makkahHotelName: string
  makkahDistance: string
  makkahShuttle?: boolean
  madinahHotelName: string
  madinahDistance: string
  madinahShuttle?: boolean
  sharingPricePkr: number
  quintPricePkr?: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  vendorExternalRef?: string
  netSharingPkr?: number | null
  netQuintPkr?: number | null
  netQuadPkr?: number | null
  netTriplePkr?: number | null
  netDoublePkr?: number | null
}

export interface StudioPackageDepartureItem {
  id: string
  packageId: string
  batchCode: string
  departureCityId: string
  departureDate: string
  returnDate: string
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  sharingPriceOverridePkr: number | null
  quintPriceOverridePkr: number | null
  quadPriceOverridePkr: number | null
  triplePriceOverridePkr: number | null
  doublePriceOverridePkr: number | null
  vendorExternalRef: string | null
  lastSyncedAt: Date | string | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  flightScheduleSummary: string | null
  routingNote: string | null
  baggageAllowance: string | null
  departureCity: {
    id: string
    cityName: string
    airportCode: string
  } | null
}

export interface StudioPackageItemDto {
  id: string
  title: string
  slug: string
  tier: PackageTier
  packageMode: UmrahPackageMode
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
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  markupMode: MarkupMode | null
  markupValue: number | null
  hasCustomMarkup: boolean
  isCuratedInStudio: boolean
  lastSyncedAt: Date | string | null
  giftedInclusions: string[]
  multiHotelOptions: StudioPackageMultiHotelOptionItem[]
  highlights: string[]
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  optionsCount: number
  multiOptionsDbCount: number
  airline: {
    id: string
    name: string
    iataCode: string
  } | null
  supplier: {
    id: string
    name: string
    codePrefix: string
    vendorAdapter: string
  } | null
  makkahHotel: {
    id: string
    name: string
    city: string
    starRating: number | null
    distanceMeters: number | null
    distanceLabel: string
    accessType?: "walking" | "shuttle"
  } | null
  madinahHotel: {
    id: string
    name: string
    city: string
    starRating: number | null
    distanceMeters: number | null
    distanceLabel: string
    accessType?: "walking" | "shuttle"
  } | null
  departures: StudioPackageDepartureItem[]
}

export interface StudioPackagesPageResult {
  items: StudioPackageItemDto[]
  page: number
  pageSize: number
  totalCount: number
  activeCount: number
  totalPackages: number
  totalPages: number
}

export interface StudioGroupTicketItemDto {
  id: string
  slug: string
  ticketCode: string
  category: GroupTicketCategory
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
  markupMode: MarkupMode | null
  markupValue: number | null
  hasCustomMarkup: boolean
  lastSyncedAt: Date | string | null
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  airline: { id: string; name: string; iataCode: string } | null
  departureCity: { id: string; cityName: string; airportCode: string } | null
  supplier: {
    id: string
    name: string
    codePrefix: string
    vendorAdapter: string
  } | null
}

export interface StudioTicketsPageResult {
  items: StudioGroupTicketItemDto[]
  page: number
  pageSize: number
  totalCount: number
  activeCount: number
  totalTickets: number
  totalPages: number
}

export interface StagedVendorSyncItemSummary {
  id: string
  supplierId: string
  supplierName: string
  supplierCodePrefix: string
  vendorAdapter: VendorAdapter
  itemKind: VendorSyncKind
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  title: string
  packageMode: UmrahPackageMode | null
  gatewayCode: string | null
  sectorSummary: string | null
  airlineName: string | null
  airlineIataCode: string | null
  outboundFlightNumber: string | null
  returnFlightNumber: string | null
  departureDate: string | null
  returnDate: string | null
  seatsAvailable: number | null
  optionCount: number
  leadNetPkr: number | null
  makkahHotelName: string | null
  madinahHotelName: string | null
  lastSyncedAt: string
}

export interface StagedVendorSyncItemsPageResult {
  items: StagedVendorSyncItemSummary[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

const supplierFilterSchema = z
  .union([z.literal("all"), z.literal("manual"), z.string().uuid()])
  .optional()
  .default("all")

const studioPackagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(120).optional().default(""),
  supplierId: supplierFilterSchema,
  gateway: z.string().trim().max(16).optional().default("all"),
  airlineId: z
    .union([z.literal("all"), z.string().uuid()])
    .optional()
    .default("all"),
  statusFilter: z.enum(["active", "inactive", "all"]).optional().default("active"),
  modeFilter: z
    .enum(["all", "with_flight", "land_only"])
    .optional()
    .default("all"),
  projection: z
    .object({
      multiHotelOptions: z.literal(false).optional(),
      multiOptionsDbCount: z.boolean().optional(),
    })
    .optional(),
})

const studioTicketsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  search: z.string().trim().max(120).optional().default(""),
  supplierId: supplierFilterSchema,
  category: z
    .enum([
      "all",
      "umrah",
      "ksa_one_way",
      "uae_one_way",
      "gulf_other",
      "uk_other",
    ])
    .optional()
    .default("all"),
  statusFilter: z.enum(["active", "inactive", "all"]).optional().default("active"),
  originCode: z.string().trim().max(16).optional().default("all"),
  airlineName: z.string().trim().max(120).optional().default("all"),
  ticketStatus: z
    .enum(["all", "open", "filling_fast", "sold_out", "closed"])
    .optional()
    .default("all"),
})

const stagedVendorSyncQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
  supplierId: z
    .union([z.literal("all"), z.string().uuid()])
    .optional()
    .default("all"),
  itemKind: z
    .enum(["all", "umrah_package", "group_ticket"])
    .optional()
    .default("all"),
  search: z.string().trim().max(120).optional().default(""),
})

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&")
}

function extractSqlRows<T extends Record<string, unknown>>(
  result: unknown
): T[] {
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows?: unknown }).rows)
  ) {
    return (result as { rows: T[] }).rows
  }
  if (Array.isArray(result)) {
    return result as T[]
  }
  return []
}

function toInt(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? Math.trunc(val) : 0
  if (typeof val === "bigint") return Number(val)
  if (typeof val === "string") {
    const parsed = Number.parseInt(val, 10)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

function toOptionalNonNegInt(val: unknown): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : null
  }
  if (typeof val === "string") {
    const trimmed = val.trim()
    if (!trimmed) return null
    const parsed = Number.parseInt(trimmed, 10)
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
  }
  return null
}

function extractLeadNetPkr(
  itemKind: VendorSyncKind,
  trueNetObj: unknown
): number | null {
  if (!trueNetObj || typeof trueNetObj !== "object" || Array.isArray(trueNetObj)) {
    return null
  }
  const obj = trueNetObj as Record<string, unknown>
  if (itemKind === "group_ticket") {
    const adult = obj.adult
    return typeof adult === "number" && Number.isFinite(adult) && adult > 0
      ? Math.round(adult)
      : null
  }
  const bedKeys = ["sharing", "quint", "quad", "triple", "double"] as const
  let best: number | null = null
  for (const key of bedKeys) {
    const raw = obj[key]
    if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      const rounded = Math.round(raw)
      if (best === null || rounded < best) {
        best = rounded
      }
    }
  }
  return best
}

async function loadStudioPackagesPageInternal(
  input: z.infer<typeof studioPackagesQuerySchema>,
  isSuperAdmin: boolean
): Promise<StudioPackagesPageResult> {
  const conditions: SQL[] = []

  if (input.statusFilter === "active") {
    conditions.push(eq(schema.groupPackages.isActive, true))
  } else if (input.statusFilter === "inactive") {
    conditions.push(eq(schema.groupPackages.isActive, false))
  }

  if (input.modeFilter !== "all") {
    conditions.push(eq(schema.groupPackages.packageMode, input.modeFilter))
  }

  if (input.airlineId !== "all") {
    conditions.push(eq(schema.groupPackages.airlineId, input.airlineId))
  }

  const effectiveSupplierId = isSuperAdmin ? input.supplierId : "all"
  if (effectiveSupplierId === "manual") {
    conditions.push(isNull(schema.groupPackages.supplierId))
  } else if (effectiveSupplierId !== "all") {
    conditions.push(eq(schema.groupPackages.supplierId, effectiveSupplierId))
  }

  const normalizedGateway = input.gateway.trim().toUpperCase()
  if (normalizedGateway && normalizedGateway !== "ALL") {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(schema.groupDepartures)
          .innerJoin(
            schema.departureCities,
            eq(schema.groupDepartures.departureCityId, schema.departureCities.id)
          )
          .where(
            and(
              eq(schema.groupDepartures.packageId, schema.groupPackages.id),
              sql`UPPER(${schema.departureCities.airportCode}) = ${normalizedGateway}`
            )
          )
      )
    )
  }

  if (input.search.length > 0) {
    const pattern = `%${escapeIlikePattern(input.search)}%`
    const searchClauses: SQL[] = [
      sql`${schema.groupPackages.title} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupPackages.slug} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupPackages.makkahHotelNameSnapshot} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupPackages.madinahHotelNameSnapshot} ILIKE ${pattern} ESCAPE '\\'`,
      exists(
        db
          .select({ one: sql`1` })
          .from(schema.airlines)
          .where(
            and(
              eq(schema.airlines.id, schema.groupPackages.airlineId),
              or(
                sql`${schema.airlines.name} ILIKE ${pattern} ESCAPE '\\'`,
                sql`${schema.airlines.iataCode} ILIKE ${pattern} ESCAPE '\\'`
              )!
            )
          )
      ),
      exists(
        db
          .select({ one: sql`1` })
          .from(schema.hotels)
          .where(
            and(
              or(
                eq(schema.hotels.id, schema.groupPackages.makkahHotelId),
                eq(schema.hotels.id, schema.groupPackages.madinahHotelId)
              )!,
              sql`${schema.hotels.name} ILIKE ${pattern} ESCAPE '\\'`
            )
          )
      ),
      exists(
        db
          .select({ one: sql`1` })
          .from(schema.groupDepartures)
          .leftJoin(
            schema.departureCities,
            eq(schema.groupDepartures.departureCityId, schema.departureCities.id)
          )
          .where(
            and(
              eq(schema.groupDepartures.packageId, schema.groupPackages.id),
              or(
                isSuperAdmin
                  ? sql`${schema.groupDepartures.batchCode} ILIKE ${pattern} ESCAPE '\\'`
                  : sql`REGEXP_REPLACE(${schema.groupDepartures.batchCode}, '${sql.raw(VENDOR_SQL_PREFIX_PATTERN)}', 'ART-', 'i') ILIKE ${pattern} ESCAPE '\\'`,
                sql`${schema.groupDepartures.outboundFlightNumber} ILIKE ${pattern} ESCAPE '\\'`,
                sql`${schema.groupDepartures.returnFlightNumber} ILIKE ${pattern} ESCAPE '\\'`,
                sql`${schema.departureCities.cityName} ILIKE ${pattern} ESCAPE '\\'`,
                sql`${schema.departureCities.airportCode} ILIKE ${pattern} ESCAPE '\\'`
              )!
            )
          )
      ),
    ]

    if (isSuperAdmin) {
      searchClauses.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(schema.suppliers)
            .where(
              and(
                eq(schema.suppliers.id, schema.groupPackages.supplierId),
                sql`${schema.suppliers.name} ILIKE ${pattern} ESCAPE '\\'`
              )
            )
        )
      )
    }

    conditions.push(or(...searchClauses)!)
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined

  const [filteredCountRows, overallAggRows] = await Promise.all([
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(schema.groupPackages)
      .where(whereClause),
    db
      .select({
        totalPackages: sql<number>`COUNT(*)::int`,
        activeCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.groupPackages.isActive} = true)::int`,
      })
      .from(schema.groupPackages),
  ])

  const totalCount = filteredCountRows[0]?.count ?? 0
  const totalPackages = overallAggRows[0]?.totalPackages ?? 0
  const activeCount = overallAggRows[0]?.activeCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / input.pageSize))
  const safePage = Math.min(input.page, totalPages)
  const offset = (safePage - 1) * input.pageSize

  const rows =
    totalCount > 0
      ? await db.query.groupPackages.findMany({
          where: whereClause,
          orderBy: (table, { asc: ascCol, desc: descCol }) => [
            descCol(table.isActive),
            ascCol(table.sortOrder),
            descCol(table.updatedAt),
          ],
          limit: input.pageSize,
          offset,
          columns: {
            multiHotelOptions: false,
          },
          extras: {
            slimMultiHotelOptions: sql<
              typeof schema.groupPackages.$inferSelect.multiHotelOptions
            >`CASE WHEN ${schema.groupPackages.vendorExternalRef} IS NOT NULL AND ${schema.groupPackages.isCuratedInStudio} = false THEN '[]'::jsonb ELSE ${schema.groupPackages.multiHotelOptions} END`.as(
              "slim_multi_hotel_options"
            ),
            multiOptionsDbCount:
              sql<number>`CASE WHEN jsonb_typeof(${schema.groupPackages.multiHotelOptions}) = 'array' THEN jsonb_array_length(${schema.groupPackages.multiHotelOptions})::int ELSE 0 END`.as(
                "multi_options_db_count"
              ),
          },
          with: {
            airline: {
              columns: {
                id: true,
                name: true,
                iataCode: true,
              },
            },
            ...(isSuperAdmin
              ? {
                  supplier: {
                    columns: {
                      id: true,
                      name: true,
                      codePrefix: true,
                      vendorAdapter: true,
                    },
                  },
                }
              : {}),
            makkahHotel: {
              columns: {
                id: true,
                name: true,
                city: true,
                starRating: true,
                distanceMeters: true,
                distanceLabel: true,
                accessType: true,
              },
            },
            madinahHotel: {
              columns: {
                id: true,
                name: true,
                city: true,
                starRating: true,
                distanceMeters: true,
                distanceLabel: true,
                accessType: true,
              },
            },
            departures: {
              orderBy: (dep, { asc: ascCol }) => [ascCol(dep.departureDate)],
              with: {
                departureCity: {
                  columns: {
                    id: true,
                    cityName: true,
                    airportCode: true,
                  },
                },
              },
            },
          },
        })
      : []

  const optionCountByPackageId = new Map<string, number>()
  const pagePackageIds = rows.map((r) => r.id)
  if (pagePackageIds.length > 0) {
    const pageIdsSql = sql.join(
      pagePackageIds.map((id) => sql`${id}::uuid`),
      sql`, `
    )
    const optionCountsRaw = await db.execute(sql`
      SELECT
        published_package_id,
        COALESCE(
          SUM(
            CASE
              WHEN jsonb_typeof(payload_json->'compactOptions') = 'array'
                AND jsonb_array_length(payload_json->'compactOptions') > 0
              THEN jsonb_array_length(payload_json->'compactOptions')
              WHEN jsonb_typeof(payload_json->'hotelOptions') = 'array'
                AND jsonb_array_length(payload_json->'hotelOptions') > 0
              THEN jsonb_array_length(payload_json->'hotelOptions')
              ELSE 1
            END
          ),
          1
        )::int AS options_count
      FROM vendor_sync_items
      WHERE item_kind = 'umrah_package'
        AND published_package_id IN (${pageIdsSql})
      GROUP BY published_package_id
    `)
    for (const row of extractSqlRows<{
      published_package_id: string
      options_count: unknown
    }>(optionCountsRaw)) {
      if (row.published_package_id) {
        optionCountByPackageId.set(
          row.published_package_id,
          Math.max(1, toInt(row.options_count))
        )
      }
    }
  }

  const items: StudioPackageItemDto[] = rows.map((row) => {
    const { slimMultiHotelOptions, multiOptionsDbCount, ...pkg } = row
    const safeSlimOptions = Array.isArray(slimMultiHotelOptions)
      ? slimMultiHotelOptions
      : []
    const safeMultiOptionsDbCount = toInt(multiOptionsDbCount)
    const dbOptionsCount =
      safeMultiOptionsDbCount > 0 ? 1 + safeMultiOptionsDbCount : 1
    const syncOptionsCount = optionCountByPackageId.get(pkg.id) ?? 1
    const optionsCount = Math.max(syncOptionsCount, dbOptionsCount)

    const rowSupplier =
      "supplier" in pkg && pkg.supplier && typeof pkg.supplier === "object"
        ? (pkg.supplier as {
            id: string
            name: string
            codePrefix: string
            vendorAdapter: string
          })
        : null

    const mappedDepartures: StudioPackageDepartureItem[] = (
      pkg.departures ?? []
    ).map((dep) => ({
      id: dep.id,
      packageId: dep.packageId,
      batchCode: isSuperAdmin
        ? dep.batchCode
        : maskPublicVendorCode(dep.batchCode),
      departureCityId: dep.departureCityId,
      departureDate: dep.departureDate,
      returnDate: dep.returnDate,
      totalSeats: dep.totalSeats,
      bookedSeats: dep.bookedSeats,
      status: dep.status,
      sharingPriceOverridePkr: dep.sharingPriceOverridePkr,
      quintPriceOverridePkr: dep.quintPriceOverridePkr,
      quadPriceOverridePkr: dep.quadPriceOverridePkr,
      triplePriceOverridePkr: dep.triplePriceOverridePkr,
      doublePriceOverridePkr: dep.doublePriceOverridePkr,
      vendorExternalRef: isSuperAdmin ? dep.vendorExternalRef : null,
      lastSyncedAt: isSuperAdmin ? dep.lastSyncedAt : null,
      outboundFlightNumber: dep.outboundFlightNumber,
      returnFlightNumber: dep.returnFlightNumber,
      flightScheduleSummary: dep.flightScheduleSummary,
      routingNote: dep.routingNote,
      baggageAllowance: dep.baggageAllowance,
      departureCity: dep.departureCity ?? null,
    }))

    return {
      id: pkg.id,
      title: pkg.title,
      slug: pkg.slug,
      tier: pkg.tier,
      packageMode: pkg.packageMode,
      durationDays: pkg.durationDays,
      makkahNights: pkg.makkahNights,
      madinahNights: pkg.madinahNights,
      airlineId: pkg.airlineId,
      makkahHotelId: pkg.makkahHotelId,
      madinahHotelId: pkg.madinahHotelId,
      makkahHotelNameSnapshot: pkg.makkahHotelNameSnapshot,
      makkahDistanceMeters: pkg.makkahDistanceMeters,
      makkahStars: pkg.makkahStars,
      makkahIsShuttle: pkg.makkahIsShuttle,
      madinahHotelNameSnapshot: pkg.madinahHotelNameSnapshot,
      madinahDistanceMeters: pkg.madinahDistanceMeters,
      madinahStars: pkg.madinahStars,
      madinahIsShuttle: pkg.madinahIsShuttle,
      includesVisa: pkg.includesVisa,
      includesTransport: pkg.includesTransport,
      includesZiyarat: pkg.includesZiyarat,
      sharingPricePkr: pkg.sharingPricePkr,
      quintPricePkr: pkg.quintPricePkr,
      quadPricePkr: pkg.quadPricePkr,
      triplePricePkr: pkg.triplePricePkr,
      doublePricePkr: pkg.doublePricePkr,
      childWithoutBedPricePkr: pkg.childWithoutBedPricePkr,
      infantPricePkr: pkg.infantPricePkr,
      supplierId: isSuperAdmin ? pkg.supplierId : null,
      vendorExternalRef: isSuperAdmin ? pkg.vendorExternalRef : null,
      netSharingPkr: isSuperAdmin ? pkg.netSharingPkr : null,
      netQuintPkr: isSuperAdmin ? pkg.netQuintPkr : null,
      netQuadPkr: isSuperAdmin ? pkg.netQuadPkr : null,
      netTriplePkr: isSuperAdmin ? pkg.netTriplePkr : null,
      netDoublePkr: isSuperAdmin ? pkg.netDoublePkr : null,
      netChildWithoutBedPkr: isSuperAdmin ? pkg.netChildWithoutBedPkr : null,
      netInfantPkr: isSuperAdmin ? pkg.netInfantPkr : null,
      markupMode: isSuperAdmin ? pkg.markupMode : null,
      markupValue: isSuperAdmin ? pkg.markupValue : null,
      hasCustomMarkup: isSuperAdmin ? Boolean(pkg.hasCustomMarkup) : false,
      isCuratedInStudio: Boolean(pkg.isCuratedInStudio),
      lastSyncedAt: isSuperAdmin ? pkg.lastSyncedAt : null,
      giftedInclusions: Array.isArray(pkg.giftedInclusions)
        ? pkg.giftedInclusions
        : [],
      multiHotelOptions: isSuperAdmin
        ? safeSlimOptions
        : safeSlimOptions.map((opt) => ({
            ...opt,
            pkgCode: maskPublicVendorCode(opt.pkgCode),
            vendorExternalRef: undefined,
            netSharingPkr: null,
            netQuintPkr: null,
            netQuadPkr: null,
            netTriplePkr: null,
            netDoublePkr: null,
          })),
      highlights: Array.isArray(pkg.highlights) ? pkg.highlights : [],
      isFeatured: pkg.isFeatured,
      isActive: pkg.isActive,
      sortOrder: pkg.sortOrder,
      optionsCount,
      multiOptionsDbCount: safeMultiOptionsDbCount,
      airline: pkg.airline ?? null,
      supplier: isSuperAdmin ? rowSupplier : null,
      makkahHotel: pkg.makkahHotel ?? null,
      madinahHotel: pkg.madinahHotel ?? null,
      departures: mappedDepartures,
    }
  })

  return {
    items,
    page: safePage,
    pageSize: input.pageSize,
    totalCount,
    activeCount,
    totalPackages,
    totalPages,
  }
}

async function loadStudioTicketsPageInternal(
  input: z.infer<typeof studioTicketsQuerySchema>,
  isSuperAdmin: boolean
): Promise<StudioTicketsPageResult> {
  const conditions: SQL[] = []

  if (input.statusFilter === "active") {
    conditions.push(eq(schema.groupTickets.isActive, true))
  } else if (input.statusFilter === "inactive") {
    conditions.push(eq(schema.groupTickets.isActive, false))
  }

  if (input.category !== "all") {
    conditions.push(eq(schema.groupTickets.category, input.category))
  }

  if (input.ticketStatus !== "all") {
    conditions.push(eq(schema.groupTickets.status, input.ticketStatus))
  }

  const normalizedOrigin = input.originCode.trim().toUpperCase()
  if (normalizedOrigin && normalizedOrigin !== "ALL") {
    conditions.push(
      sql`UPPER(${schema.groupTickets.originCode}) = ${normalizedOrigin}`
    )
  }

  const normalizedAirline = input.airlineName.trim()
  if (normalizedAirline && normalizedAirline.toLowerCase() !== "all") {
    conditions.push(
      or(
        sql`LOWER(${schema.groupTickets.airlineNameSnapshot}) = LOWER(${normalizedAirline})`,
        exists(
          db
            .select({ one: sql`1` })
            .from(schema.airlines)
            .where(
              and(
                eq(schema.airlines.id, schema.groupTickets.airlineId),
                sql`LOWER(${schema.airlines.name}) = LOWER(${normalizedAirline})`
              )
            )
        )
      )!
    )
  }

  const effectiveSupplierId = isSuperAdmin ? input.supplierId : "all"
  if (effectiveSupplierId === "manual") {
    conditions.push(isNull(schema.groupTickets.supplierId))
  } else if (effectiveSupplierId !== "all") {
    conditions.push(eq(schema.groupTickets.supplierId, effectiveSupplierId))
  }

  if (input.search.length > 0) {
    const pattern = `%${escapeIlikePattern(input.search)}%`
    const searchClauses: SQL[] = [
      isSuperAdmin
        ? sql`${schema.groupTickets.ticketCode} ILIKE ${pattern} ESCAPE '\\'`
        : sql`REGEXP_REPLACE(${schema.groupTickets.ticketCode}, '${sql.raw(VENDOR_SQL_PREFIX_PATTERN)}', 'ART-', 'i') ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupTickets.sector} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupTickets.originCode} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupTickets.destinationCode} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupTickets.airlineNameSnapshot} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupTickets.outboundFlightNumber} ILIKE ${pattern} ESCAPE '\\'`,
      sql`${schema.groupTickets.returnFlightNumber} ILIKE ${pattern} ESCAPE '\\'`,
      exists(
        db
          .select({ one: sql`1` })
          .from(schema.airlines)
          .where(
            and(
              eq(schema.airlines.id, schema.groupTickets.airlineId),
              or(
                sql`${schema.airlines.name} ILIKE ${pattern} ESCAPE '\\'`,
                sql`${schema.airlines.iataCode} ILIKE ${pattern} ESCAPE '\\'`
              )!
            )
          )
      ),
    ]

    if (isSuperAdmin) {
      searchClauses.push(
        exists(
          db
            .select({ one: sql`1` })
            .from(schema.suppliers)
            .where(
              and(
                eq(schema.suppliers.id, schema.groupTickets.supplierId),
                sql`${schema.suppliers.name} ILIKE ${pattern} ESCAPE '\\'`
              )
            )
        )
      )
    }

    conditions.push(or(...searchClauses)!)
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined

  const [filteredCountRows, overallAggRows] = await Promise.all([
    db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(schema.groupTickets)
      .where(whereClause),
    db
      .select({
        totalTickets: sql<number>`COUNT(*)::int`,
        activeCount: sql<number>`COUNT(*) FILTER (WHERE ${schema.groupTickets.isActive} = true)::int`,
      })
      .from(schema.groupTickets),
  ])

  const totalCount = filteredCountRows[0]?.count ?? 0
  const totalTickets = overallAggRows[0]?.totalTickets ?? 0
  const activeCount = overallAggRows[0]?.activeCount ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / input.pageSize))
  const safePage = Math.min(input.page, totalPages)
  const offset = (safePage - 1) * input.pageSize

  const rows =
    totalCount > 0
      ? await db.query.groupTickets.findMany({
          where: whereClause,
          orderBy: (table, { asc: ascCol, desc: descCol }) => [
            descCol(table.isActive),
            ascCol(table.sortOrder),
            descCol(table.updatedAt),
          ],
          limit: input.pageSize,
          offset,
          with: {
            airline: {
              columns: {
                id: true,
                name: true,
                iataCode: true,
              },
            },
            departureCity: {
              columns: {
                id: true,
                cityName: true,
                airportCode: true,
              },
            },
            ...(isSuperAdmin
              ? {
                  supplier: {
                    columns: {
                      id: true,
                      name: true,
                      codePrefix: true,
                      vendorAdapter: true,
                    },
                  },
                }
              : {}),
          },
        })
      : []

  const items: StudioGroupTicketItemDto[] = rows.map((ticket) => {
    const rowSupplier =
      "supplier" in ticket &&
      ticket.supplier &&
      typeof ticket.supplier === "object"
        ? (ticket.supplier as {
            id: string
            name: string
            codePrefix: string
            vendorAdapter: string
          })
        : null

    return {
      id: ticket.id,
      slug: ticket.slug,
      ticketCode: isSuperAdmin
        ? ticket.ticketCode
        : maskPublicVendorCode(ticket.ticketCode),
      category: ticket.category,
      isRoundTrip: ticket.isRoundTrip,
      departureCityId: ticket.departureCityId,
      originCode: ticket.originCode,
      destinationCode: ticket.destinationCode,
      sector: ticket.sector,
      airlineId: ticket.airlineId,
      airlineNameSnapshot: ticket.airlineNameSnapshot,
      outboundFlightNumber: ticket.outboundFlightNumber,
      outboundDate: ticket.outboundDate,
      outboundTime: ticket.outboundTime,
      returnFlightNumber: ticket.returnFlightNumber,
      returnDate: ticket.returnDate,
      returnTime: ticket.returnTime,
      baggageAllowance: ticket.baggageAllowance,
      mealIncluded: ticket.mealIncluded ?? false,
      totalSeats: ticket.totalSeats,
      bookedSeats: ticket.bookedSeats,
      status: ticket.status,
      adultPricePkr: ticket.adultPricePkr,
      childPricePkr: ticket.childPricePkr,
      infantPricePkr: ticket.infantPricePkr,
      supplierId: isSuperAdmin ? ticket.supplierId : null,
      vendorExternalRef: isSuperAdmin ? ticket.vendorExternalRef : null,
      upstreamSource: isSuperAdmin ? ticket.upstreamSource : null,
      netAdultPkr: isSuperAdmin ? ticket.netAdultPkr : null,
      netChildPkr: isSuperAdmin ? ticket.netChildPkr : null,
      netInfantPkr: isSuperAdmin ? ticket.netInfantPkr : null,
      markupMode: isSuperAdmin ? ticket.markupMode : null,
      markupValue: isSuperAdmin ? ticket.markupValue : null,
      hasCustomMarkup: isSuperAdmin ? Boolean(ticket.hasCustomMarkup) : false,
      lastSyncedAt: isSuperAdmin ? ticket.lastSyncedAt : null,
      isFeatured: ticket.isFeatured,
      isActive: ticket.isActive,
      sortOrder: ticket.sortOrder,
      airline: ticket.airline ?? null,
      departureCity: ticket.departureCity ?? null,
      supplier: isSuperAdmin ? rowSupplier : null,
    }
  })

  return {
    items,
    page: safePage,
    pageSize: input.pageSize,
    totalCount,
    activeCount,
    totalTickets,
    totalPages,
  }
}

async function loadStagedVendorSyncItemsPageInternal(
  input: z.infer<typeof stagedVendorSyncQuerySchema>
): Promise<StagedVendorSyncItemsPageResult> {
  const conditions: SQL[] = [eq(schema.vendorSyncItems.status, "staged")]

  if (input.supplierId !== "all") {
    conditions.push(eq(schema.vendorSyncItems.supplierId, input.supplierId))
  }

  if (input.itemKind !== "all") {
    conditions.push(eq(schema.vendorSyncItems.itemKind, input.itemKind))
  }

  if (input.search.length > 0) {
    const pattern = `%${escapeIlikePattern(input.search)}%`
    conditions.push(
      or(
        sql`${schema.vendorSyncItems.vendorExternalRef} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.flightGroupKey} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.upstreamSource} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.suppliers.name} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'title' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'sector' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'sectorSummary' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'gatewayCode' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'originCode' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'airlineName' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->>'outboundFlightNumber' ILIKE ${pattern} ESCAPE '\\'`,
        sql`${schema.vendorSyncItems.payloadJson}->'outboundFlight'->>'flightNumber' ILIKE ${pattern} ESCAPE '\\'`
      )!
    )
  }

  const whereClause = and(...conditions)

  const countRows = await db
    .select({ count: sql<number>`COUNT(*)::int` })
    .from(schema.vendorSyncItems)
    .innerJoin(
      schema.suppliers,
      eq(schema.vendorSyncItems.supplierId, schema.suppliers.id)
    )
    .where(whereClause)

  const totalCount = countRows[0]?.count ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / input.pageSize))
  const safePage = Math.min(input.page, totalPages)
  const offset = (safePage - 1) * input.pageSize

  if (totalCount === 0) {
    return {
      items: [],
      page: safePage,
      pageSize: input.pageSize,
      totalCount: 0,
      totalPages: 1,
    }
  }

  const rows = await db
    .select({
      id: schema.vendorSyncItems.id,
      supplierId: schema.vendorSyncItems.supplierId,
      supplierName: schema.suppliers.name,
      supplierCodePrefix: schema.suppliers.codePrefix,
      vendorAdapter: schema.suppliers.vendorAdapter,
      itemKind: schema.vendorSyncItems.itemKind,
      vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
      flightGroupKey: schema.vendorSyncItems.flightGroupKey,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
      title: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'title'`,
      packageMode: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'packageMode'`,
      gatewayCode: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'gatewayCode'`,
      originCode: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'originCode'`,
      destinationCode: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'destinationCode'`,
      sector: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'sector'`,
      sectorSummary: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'sectorSummary'`,
      airlineName: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'airlineName'`,
      airlineIataCode: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'airlineIataCode'`,
      pkgOutboundFlight: sql<string | null>`${schema.vendorSyncItems.payloadJson}->'outboundFlight'->>'flightNumber'`,
      pkgReturnFlight: sql<string | null>`${schema.vendorSyncItems.payloadJson}->'returnFlight'->>'flightNumber'`,
      pkgDepartureDate: sql<string | null>`${schema.vendorSyncItems.payloadJson}->'outboundFlight'->>'departureDate'`,
      pkgReturnDate: sql<string | null>`${schema.vendorSyncItems.payloadJson}->'returnFlight'->>'departureDate'`,
      tktOutboundFlight: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'outboundFlightNumber'`,
      tktReturnFlight: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'returnFlightNumber'`,
      tktOutboundDate: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'outboundDate'`,
      tktReturnDate: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'returnDate'`,
      seatsRaw: sql<string | null>`${schema.vendorSyncItems.payloadJson}->>'seatsAvailable'`,
      makkahHotelName: sql<string | null>`${schema.vendorSyncItems.payloadJson}->'makkahHotel'->>'name'`,
      madinahHotelName: sql<string | null>`${schema.vendorSyncItems.payloadJson}->'madinahHotel'->>'name'`,
      trueNetPkr: sql<Record<string, unknown> | null>`${schema.vendorSyncItems.payloadJson}->'trueNetPkr'`,
      optionCount: sql<number>`CASE
        WHEN ${schema.vendorSyncItems.itemKind} = 'group_ticket' THEN 1
        WHEN (${schema.vendorSyncItems.payloadJson}->>'hotelOptionsCount') ~ '^[0-9]+$'
          AND (${schema.vendorSyncItems.payloadJson}->>'hotelOptionsCount')::int > 0
        THEN (${schema.vendorSyncItems.payloadJson}->>'hotelOptionsCount')::int
        WHEN jsonb_typeof(${schema.vendorSyncItems.payloadJson}->'compactOptions') = 'array'
          AND jsonb_array_length(${schema.vendorSyncItems.payloadJson}->'compactOptions') > 0
        THEN jsonb_array_length(${schema.vendorSyncItems.payloadJson}->'compactOptions')
        WHEN jsonb_typeof(${schema.vendorSyncItems.payloadJson}->'hotelOptions') = 'array'
          AND jsonb_array_length(${schema.vendorSyncItems.payloadJson}->'hotelOptions') > 0
        THEN jsonb_array_length(${schema.vendorSyncItems.payloadJson}->'hotelOptions')
        ELSE 1
      END::int`,
    })
    .from(schema.vendorSyncItems)
    .innerJoin(
      schema.suppliers,
      eq(schema.vendorSyncItems.supplierId, schema.suppliers.id)
    )
    .where(whereClause)
    .orderBy(desc(schema.vendorSyncItems.lastSyncedAt))
    .limit(input.pageSize)
    .offset(offset)

  const items: StagedVendorSyncItemSummary[] = rows.map((row) => {
    const isTicket = row.itemKind === "group_ticket"
    const sectorText = isTicket
      ? row.sector ||
        (row.originCode && row.destinationCode
          ? `${row.originCode} → ${row.destinationCode}`
          : null)
      : row.sectorSummary
    const fallbackTitle = isTicket
      ? `${row.airlineName || "Airline"} ${row.tktOutboundFlight || ""} (${sectorText || row.vendorExternalRef})`.trim()
      : row.vendorExternalRef

    return {
      id: row.id,
      supplierId: row.supplierId,
      supplierName: row.supplierName,
      supplierCodePrefix: row.supplierCodePrefix,
      vendorAdapter: row.vendorAdapter,
      itemKind: row.itemKind,
      vendorExternalRef: row.vendorExternalRef,
      flightGroupKey: row.flightGroupKey,
      upstreamSource: row.upstreamSource,
      title: row.title?.trim() || fallbackTitle,
      packageMode:
        row.packageMode === "land_only" || row.packageMode === "with_flight"
          ? row.packageMode
          : null,
      gatewayCode: isTicket
        ? row.originCode?.toUpperCase() || null
        : row.gatewayCode?.toUpperCase() || null,
      sectorSummary: sectorText,
      airlineName: row.airlineName,
      airlineIataCode: row.airlineIataCode,
      outboundFlightNumber: isTicket
        ? row.tktOutboundFlight
        : row.pkgOutboundFlight,
      returnFlightNumber: isTicket ? row.tktReturnFlight : row.pkgReturnFlight,
      departureDate: isTicket ? row.tktOutboundDate : row.pkgDepartureDate,
      returnDate: isTicket ? row.tktReturnDate : row.pkgReturnDate,
      seatsAvailable: toOptionalNonNegInt(row.seatsRaw),
      optionCount: Math.max(1, toInt(row.optionCount)),
      leadNetPkr: extractLeadNetPkr(row.itemKind, row.trueNetPkr),
      makkahHotelName: isTicket ? null : row.makkahHotelName,
      madinahHotelName: isTicket ? null : row.madinahHotelName,
      lastSyncedAt:
        row.lastSyncedAt instanceof Date
          ? row.lastSyncedAt.toISOString()
          : new Date(String(row.lastSyncedAt)).toISOString(),
    }
  })

  return {
    items,
    page: safePage,
    pageSize: input.pageSize,
    totalCount,
    totalPages,
  }
}

/**
 * Authenticated internal SSR loader for `/admin/studio` Umrah packages page (`E-058`, `E-064`).
 */
export async function loadStudioPackagesPage(
  rawInput: unknown = {}
): Promise<StudioPackagesPageResult> {
  const session = await requireAdmin()
  const parsed = studioPackagesQuerySchema.parse(rawInput ?? {})
  return loadStudioPackagesPageInternal(
    parsed,
    session.user.role === "super_admin"
  )
}

/**
 * Authenticated internal SSR loader for `/admin/studio` Group Tickets page (`E-058`).
 */
export async function loadStudioTicketsPage(
  rawInput: unknown = {}
): Promise<StudioTicketsPageResult> {
  const session = await requireAdmin()
  const parsed = studioTicketsQuerySchema.parse(rawInput ?? {})
  return loadStudioTicketsPageInternal(
    parsed,
    session.user.role === "super_admin"
  )
}

/**
 * Super-admin-only internal SSR loader for `/admin/studio` Staged Review Queue (`E-058`).
 */
export async function loadStagedVendorSyncItemsPage(
  rawInput: unknown = {}
): Promise<StagedVendorSyncItemsPageResult> {
  await requireSuperAdmin()
  const parsed = stagedVendorSyncQuerySchema.parse(rawInput ?? {})
  return loadStagedVendorSyncItemsPageInternal(parsed)
}

/**
 * Server-paginated Studio Umrah Packages query action (`requireAdmin`, `T-061` staff redaction).
 */
export async function queryStudioPackagesPageAction(rawInput: unknown = {}) {
  const session = await requireAdmin()
  const parsed = studioPackagesQuerySchema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ?? "Invalid package pagination query.",
    }
  }

  try {
    const data = await loadStudioPackagesPageInternal(
      parsed.data,
      session.user.role === "super_admin"
    )
    return { success: true as const, ...data }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load Umrah packages page.",
    }
  }
}

/**
 * Server-paginated Studio Group Tickets query action (`requireAdmin`, `T-061` staff redaction).
 */
export async function queryStudioTicketsPageAction(rawInput: unknown = {}) {
  const session = await requireAdmin()
  const parsed = studioTicketsQuerySchema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ?? "Invalid ticket pagination query.",
    }
  }

  try {
    const data = await loadStudioTicketsPageInternal(
      parsed.data,
      session.user.role === "super_admin"
    )
    return { success: true as const, ...data }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load group tickets page.",
    }
  }
}

/**
 * Server-paginated Staged Vendor Sync Review Queue query action (`requireSuperAdmin` only).
 */
export async function queryStagedVendorSyncItemsAction(rawInput: unknown = {}) {
  await requireSuperAdmin()
  const parsed = stagedVendorSyncQuerySchema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ??
        "Invalid staged vendor sync query parameters.",
    }
  }

  try {
    const data = await loadStagedVendorSyncItemsPageInternal(parsed.data)
    return { success: true as const, ...data }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load staged vendor sync queue.",
    }
  }
}

// ==========================================
// SPEC 0067 — STUDIO SYNC CONTROL PLANE & QUARANTINED ITEMS (`ADM-08`, `ADM-09`)
// ==========================================

export interface VendorSyncSettingsDto {
  id: string
  globalEnabled: boolean
  windowStartPkt: string
  windowEndPkt: string
  cadenceMinutes: number
  dropBreakerRatio: number
  dropBreakerConfirmations: number
  updatedAt: string | null
}

export interface VendorSyncRunSummaryDto {
  id: string
  runId: string
  supplierId: string
  supplierName: string
  supplierCodePrefix: string
  vendorAdapter: VendorAdapter
  triggerKind: string
  phase: string
  status: string
  startedAt: string
  finishedAt: string | null
  httpStatus: number | null
  cooldownUntil: string | null
  itemsFetched: number
  itemsChanged: number
  itemsPublished: number
  itemsStaged: number
  itemsQuarantined: number
  itemsClosed: number
  dropRatioPrev: number | null
  dropRatioCurr: number | null
  errorSummary: string | null
  failureKind?: string | null
  warningsJson?: VendorSyncRunWarningsJson | null
}

export type StudioSyncAlertKind =
  | "cooldown"
  | "drop_breaker"
  | "failed"
  | "auth_expired"
  | "totp_required"
  | "waf_cooldown"
  | "discount_canary"
  | "partial_chunk_failure"
  | "runner_stale"

export interface StudioSyncAlertDto {
  supplierId: string
  supplierName: string
  kind: StudioSyncAlertKind
  message: string
  untilIso: string | null
}

export interface StudioSupplierSyncSummaryDto {
  id: string
  name: string
  slug: string
  codePrefix: string
  vendorAdapter: VendorAdapter
  isActive: boolean
  autoUpdatePublishedOnSync: boolean
  autoPublishNewItems: boolean
  autoPublishPackages: boolean
  autoPublishTickets: boolean
  seatFulfillmentMode: SeatFulfillmentMode
  requiresPortal2fa: boolean
  bankSettlementReady: boolean
}

export interface StudioSyncControlPlaneDto {
  settings: VendorSyncSettingsDto
  recentRuns: VendorSyncRunSummaryDto[]
  activeAlerts: StudioSyncAlertDto[]
  suppliers?: StudioSupplierSyncSummaryDto[]
}

export interface QuarantinedVendorSyncItemDto {
  id: string
  supplierId: string
  supplierName: string
  supplierCodePrefix: string
  vendorAdapter: VendorAdapter
  itemKind: VendorSyncKind
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  title: string
  quarantineReason: string
  lastSyncedAt: string
}

export interface QuarantinedVendorSyncPageResult {
  items: QuarantinedVendorSyncItemDto[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

const quarantinedVendorSyncQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  supplierId: z.union([z.literal("all"), z.string().uuid()]).optional(),
  itemKind: z
    .enum(["all", "umrah_package", "group_ticket"])
    .optional()
    .default("all"),
})

function toIsoOrNull(val: Date | string | null | undefined): string | null {
  if (!val) return null
  const d = val instanceof Date ? val : new Date(String(val))
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function extractDiscountCanaryWarning(
  warningsJson: VendorSyncRunWarningsJson | null | undefined,
  failureKind: string | null | undefined
): string | null {
  if (Array.isArray(warningsJson)) {
    const match = warningsJson.find(
      (entry) =>
        typeof entry === "string" &&
        /discount[_\s-]*canary|discount.*drift/i.test(entry)
    )
    if (match) return match.trim()
  } else if (
    warningsJson &&
    typeof warningsJson === "object" &&
    !Array.isArray(warningsJson)
  ) {
    const obj = warningsJson as Record<string, unknown>
    if (obj.discountCanaryDrifted === true) {
      return typeof obj.note === "string" && obj.note.trim()
        ? obj.note.trim()
        : "Portal discount canary drift detected."
    }
    const nested = obj.discountCanary ?? obj.discount_canary
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const nObj = nested as Record<string, unknown>
      if (nObj.drifted === true) {
        return typeof nObj.note === "string" && nObj.note.trim()
          ? nObj.note.trim()
          : "Portal discount canary drift detected."
      }
    }
    if (typeof nested === "string" && nested.trim()) {
      return nested.trim()
    }
  }
  if (failureKind === "discount_canary") {
    return "Portal discount canary drift detected; verify supplier wholesale net deduction."
  }
  return null
}

/**
 * Loads global `vendor_sync_settings`, latest 25 `vendor_sync_runs`, per-supplier
 * latest run (`DISTINCT ON (supplier_id)`) for 9-kind alerts, and per-supplier
 * sync policy summaries (`requireSuperAdmin` enforced; `Spec 0068` `AC-5`).
 */
export async function loadStudioSyncControlPlaneInternal(): Promise<StudioSyncControlPlaneDto> {
  await requireSuperAdmin()
  const nowMs = Date.now()

  const [settingsRows, runRows, latestPerSupplierRaw, supplierRows] =
    await Promise.all([
      db
        .select({
          id: schema.vendorSyncSettings.id,
          globalEnabled: schema.vendorSyncSettings.globalEnabled,
          windowStartPkt: schema.vendorSyncSettings.windowStartPkt,
          windowEndPkt: schema.vendorSyncSettings.windowEndPkt,
          cadenceMinutes: schema.vendorSyncSettings.cadenceMinutes,
          dropBreakerRatio: schema.vendorSyncSettings.dropBreakerRatio,
          dropBreakerConfirmations:
            schema.vendorSyncSettings.dropBreakerConfirmations,
          updatedAt: schema.vendorSyncSettings.updatedAt,
        })
        .from(schema.vendorSyncSettings)
        .where(eq(schema.vendorSyncSettings.id, "default"))
        .limit(1),
      db
        .select({
          id: schema.vendorSyncRuns.id,
          runId: schema.vendorSyncRuns.runId,
          supplierId: schema.vendorSyncRuns.supplierId,
          supplierName: schema.suppliers.name,
          supplierCodePrefix: schema.suppliers.codePrefix,
          vendorAdapter: schema.suppliers.vendorAdapter,
          triggerKind: schema.vendorSyncRuns.triggerKind,
          phase: schema.vendorSyncRuns.phase,
          status: schema.vendorSyncRuns.status,
          startedAt: schema.vendorSyncRuns.startedAt,
          finishedAt: schema.vendorSyncRuns.finishedAt,
          httpStatus: schema.vendorSyncRuns.httpStatus,
          cooldownUntil: schema.vendorSyncRuns.cooldownUntil,
          itemsFetched: schema.vendorSyncRuns.itemsFetched,
          itemsChanged: schema.vendorSyncRuns.itemsChanged,
          itemsPublished: schema.vendorSyncRuns.itemsPublished,
          itemsStaged: schema.vendorSyncRuns.itemsStaged,
          itemsQuarantined: schema.vendorSyncRuns.itemsQuarantined,
          itemsClosed: schema.vendorSyncRuns.itemsClosed,
          dropRatioPrev: schema.vendorSyncRuns.dropRatioPrev,
          dropRatioCurr: schema.vendorSyncRuns.dropRatioCurr,
          errorSummary: schema.vendorSyncRuns.errorSummary,
          failureKind: schema.vendorSyncRuns.failureKind,
          warningsJson: schema.vendorSyncRuns.warningsJson,
        })
        .from(schema.vendorSyncRuns)
        .innerJoin(
          schema.suppliers,
          eq(schema.vendorSyncRuns.supplierId, schema.suppliers.id)
        )
        .orderBy(desc(schema.vendorSyncRuns.startedAt))
        .limit(25),
      db.execute(sql`
        SELECT DISTINCT ON (r.supplier_id)
          r.id,
          r.run_id AS "runId",
          r.supplier_id AS "supplierId",
          s.name AS "supplierName",
          s.code_prefix AS "supplierCodePrefix",
          s.vendor_adapter AS "vendorAdapter",
          r.trigger_kind AS "triggerKind",
          r.phase,
          r.status,
          r.started_at AS "startedAt",
          r.finished_at AS "finishedAt",
          r.http_status AS "httpStatus",
          r.cooldown_until AS "cooldownUntil",
          r.items_fetched AS "itemsFetched",
          r.items_changed AS "itemsChanged",
          r.items_published AS "itemsPublished",
          r.items_staged AS "itemsStaged",
          r.items_quarantined AS "itemsQuarantined",
          r.items_closed AS "itemsClosed",
          r.drop_ratio_prev AS "dropRatioPrev",
          r.drop_ratio_curr AS "dropRatioCurr",
          r.error_summary AS "errorSummary",
          r.failure_kind AS "failureKind",
          r.warnings_json AS "warningsJson"
        FROM vendor_sync_runs r
        INNER JOIN suppliers s ON s.id = r.supplier_id
        ORDER BY r.supplier_id, r.started_at DESC, r.id DESC
      `),
      db
        .select({
          id: schema.suppliers.id,
          name: schema.suppliers.name,
          slug: schema.suppliers.slug,
          codePrefix: schema.suppliers.codePrefix,
          vendorAdapter: schema.suppliers.vendorAdapter,
          isActive: schema.suppliers.isActive,
          autoUpdatePublishedOnSync: schema.suppliers.autoUpdatePublishedOnSync,
          autoPublishNewItems: schema.suppliers.autoPublishNewItems,
          autoPublishPackages: schema.suppliers.autoPublishPackages,
          autoPublishTickets: schema.suppliers.autoPublishTickets,
          seatFulfillmentMode: schema.suppliers.seatFulfillmentMode,
          requiresPortal2fa: schema.suppliers.requiresPortal2fa,
          bankSettlementReady: schema.suppliers.bankSettlementReady,
        })
        .from(schema.suppliers)
        .where(ne(schema.suppliers.vendorAdapter, "manual"))
        .orderBy(
          asc(schema.suppliers.priorityRank),
          asc(schema.suppliers.name)
        ),
    ])

  const row = settingsRows[0]
  const settings: VendorSyncSettingsDto = row
    ? {
        id: row.id,
        globalEnabled: Boolean(row.globalEnabled),
        windowStartPkt: row.windowStartPkt,
        windowEndPkt: row.windowEndPkt,
        cadenceMinutes: Number(row.cadenceMinutes),
        dropBreakerRatio: Number(row.dropBreakerRatio),
        dropBreakerConfirmations: Number(row.dropBreakerConfirmations),
        updatedAt: toIsoOrNull(row.updatedAt),
      }
    : {
        id: "default",
        globalEnabled: false,
        windowStartPkt: "09:00",
        windowEndPkt: "23:00",
        cadenceMinutes: 45,
        dropBreakerRatio: 0.5,
        dropBreakerConfirmations: 2,
        updatedAt: null,
      }

  const recentRuns: VendorSyncRunSummaryDto[] = runRows.map((run) => ({
    id: run.id,
    runId: run.runId,
    supplierId: run.supplierId,
    supplierName: run.supplierName,
    supplierCodePrefix: run.supplierCodePrefix,
    vendorAdapter: run.vendorAdapter,
    triggerKind: run.triggerKind,
    phase: run.phase,
    status: run.status,
    startedAt: toIsoOrNull(run.startedAt) ?? new Date(nowMs).toISOString(),
    finishedAt: toIsoOrNull(run.finishedAt),
    httpStatus: run.httpStatus ?? null,
    cooldownUntil: toIsoOrNull(run.cooldownUntil),
    itemsFetched: toInt(run.itemsFetched),
    itemsChanged: toInt(run.itemsChanged),
    itemsPublished: toInt(run.itemsPublished),
    itemsStaged: toInt(run.itemsStaged),
    itemsQuarantined: toInt(run.itemsQuarantined),
    itemsClosed: toInt(run.itemsClosed),
    dropRatioPrev:
      typeof run.dropRatioPrev === "number" ? run.dropRatioPrev : null,
    dropRatioCurr:
      typeof run.dropRatioCurr === "number" ? run.dropRatioCurr : null,
    errorSummary: run.errorSummary ?? null,
    failureKind: run.failureKind ?? null,
    warningsJson: run.warningsJson ?? null,
  }))

  const latestBySupplier = new Map<string, VendorSyncRunSummaryDto>()
  const distinctRows = extractSqlRows<{
    id: string
    runId: string
    supplierId: string
    supplierName: string
    supplierCodePrefix: string
    vendorAdapter: VendorAdapter
    triggerKind: string
    phase: string
    status: string
    startedAt: Date | string | null
    finishedAt: Date | string | null
    httpStatus: number | null
    cooldownUntil: Date | string | null
    itemsFetched: unknown
    itemsChanged: unknown
    itemsPublished: unknown
    itemsStaged: unknown
    itemsQuarantined: unknown
    itemsClosed: unknown
    dropRatioPrev: number | null
    dropRatioCurr: number | null
    errorSummary: string | null
    failureKind: string | null
    warningsJson: VendorSyncRunWarningsJson | null
  }>(latestPerSupplierRaw)

  for (const r of distinctRows) {
    if (!r.supplierId) continue
    latestBySupplier.set(r.supplierId, {
      id: r.id,
      runId: r.runId,
      supplierId: r.supplierId,
      supplierName: r.supplierName,
      supplierCodePrefix: r.supplierCodePrefix,
      vendorAdapter: r.vendorAdapter,
      triggerKind: r.triggerKind,
      phase: r.phase,
      status: r.status,
      startedAt: toIsoOrNull(r.startedAt) ?? new Date(nowMs).toISOString(),
      finishedAt: toIsoOrNull(r.finishedAt),
      httpStatus: typeof r.httpStatus === "number" ? r.httpStatus : null,
      cooldownUntil: toIsoOrNull(r.cooldownUntil),
      itemsFetched: toInt(r.itemsFetched),
      itemsChanged: toInt(r.itemsChanged),
      itemsPublished: toInt(r.itemsPublished),
      itemsStaged: toInt(r.itemsStaged),
      itemsQuarantined: toInt(r.itemsQuarantined),
      itemsClosed: toInt(r.itemsClosed),
      dropRatioPrev:
        typeof r.dropRatioPrev === "number" ? r.dropRatioPrev : null,
      dropRatioCurr:
        typeof r.dropRatioCurr === "number" ? r.dropRatioCurr : null,
      errorSummary: r.errorSummary ?? null,
      failureKind: r.failureKind ?? null,
      warningsJson: r.warningsJson ?? null,
    })
  }

  // Fallback if SQL DISTINCT ON returned empty (e.g. unit mock) while recentRuns has items
  if (latestBySupplier.size === 0) {
    for (const run of recentRuns) {
      if (!latestBySupplier.has(run.supplierId)) {
        latestBySupplier.set(run.supplierId, run)
      }
    }
  }

  const activeAlerts: StudioSyncAlertDto[] = []
  for (const run of latestBySupplier.values()) {
    const cooldownActive =
      run.cooldownUntil !== null &&
      new Date(run.cooldownUntil).getTime() > nowMs
    const fk = run.failureKind ?? null

    if (fk === "auth_expired" && run.status !== "succeeded") {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "auth_expired",
        message:
          run.errorSummary ||
          `Portal session expired for ${run.supplierName}; operator re-login required.`,
        untilIso: run.cooldownUntil,
      })
    } else if (fk === "totp_required" && (cooldownActive || run.status !== "succeeded")) {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "totp_required",
        message:
          run.errorSummary ||
          `Portal 2FA / TOTP verification required for ${run.supplierName}.`,
        untilIso: run.cooldownUntil,
      })
    } else if (fk === "waf_cooldown" && (cooldownActive || run.status === "cooldown" || run.status === "failed")) {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "waf_cooldown",
        message:
          run.errorSummary ||
          `${run.supplierName} is in WAF / anti-bot cooldown.`,
        untilIso: run.cooldownUntil,
      })
    } else if (
      fk === "partial_chunk_failure" &&
      (run.status === "partial" || run.status === "failed")
    ) {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "partial_chunk_failure",
        message:
          run.errorSummary ||
          `Partial chunk ingestion failure for ${run.supplierName}.`,
        untilIso: run.cooldownUntil,
      })
    } else if (run.status === "drop_breaker" || fk === "drop_breaker") {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "drop_breaker",
        message:
          run.errorSummary ||
          `Drop-breaker paused reconciliation for ${run.supplierName}.`,
        untilIso: run.cooldownUntil,
      })
    } else if (run.status === "failed") {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "failed",
        message:
          run.errorSummary || `Latest sync run failed for ${run.supplierName}.`,
        untilIso: run.cooldownUntil,
      })
    } else if (cooldownActive) {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "cooldown",
        message:
          run.errorSummary ||
          `${run.supplierName} is in cooldown after upstream rate limit or error.`,
        untilIso: run.cooldownUntil,
      })
    }

    // Discount canary drift alerts coexist alongside succeeded / partial / partial_chunk_failure
    const canaryWarning = extractDiscountCanaryWarning(
      run.warningsJson,
      run.failureKind
    )
    if (canaryWarning) {
      activeAlerts.push({
        supplierId: run.supplierId,
        supplierName: run.supplierName,
        kind: "discount_canary",
        message: canaryWarning,
        untilIso: null,
      })
    }
  }

  // Runner stale check strictly inside active PKT window (no 09:01 PKT false morning alarms)
  let latestOverallRunIso: string | null = recentRuns[0]?.startedAt ?? null
  for (const run of latestBySupplier.values()) {
    if (
      !latestOverallRunIso ||
      Date.parse(run.startedAt) > Date.parse(latestOverallRunIso)
    ) {
      latestOverallRunIso = run.startedAt
    }
  }
  const staleness = evaluateVendorSyncRunnerStaleness({
    globalEnabled: settings.globalEnabled,
    latestRunAtIso: latestOverallRunIso,
    windowStartPkt: settings.windowStartPkt,
    windowEndPkt: settings.windowEndPkt,
    cadenceMinutes: settings.cadenceMinutes,
    nowMs,
  })
  if (staleness.isStale) {
    activeAlerts.push({
      supplierId: "system-runner",
      supplierName: "Drip Sync Runner",
      kind: "runner_stale",
      message:
        staleness.reason ??
        "No drip sync run recorded within 2× cadence during the active PKT window.",
      untilIso: null,
    })
  }

  const suppliers: StudioSupplierSyncSummaryDto[] = supplierRows.map((sup) => ({
    id: sup.id,
    name: sup.name,
    slug: sup.slug,
    codePrefix: sup.codePrefix,
    vendorAdapter: sup.vendorAdapter,
    isActive: Boolean(sup.isActive),
    autoUpdatePublishedOnSync: Boolean(sup.autoUpdatePublishedOnSync),
    autoPublishNewItems: Boolean(sup.autoPublishNewItems),
    autoPublishPackages: Boolean(sup.autoPublishPackages),
    autoPublishTickets: Boolean(sup.autoPublishTickets),
    seatFulfillmentMode: sup.seatFulfillmentMode,
    requiresPortal2fa: Boolean(sup.requiresPortal2fa),
    bankSettlementReady: Boolean(sup.bankSettlementReady),
  }))

  return {
    settings,
    recentRuns,
    activeAlerts,
    suppliers,
  }
}

async function queryQuarantinedVendorSyncItemsUnchecked(
  input: z.infer<typeof quarantinedVendorSyncQuerySchema>
): Promise<QuarantinedVendorSyncPageResult> {
  const conditions: SQL[] = [eq(schema.vendorSyncItems.status, "quarantined")]

  if (input.supplierId && input.supplierId !== "all") {
    conditions.push(eq(schema.vendorSyncItems.supplierId, input.supplierId))
  }
  if (input.itemKind !== "all") {
    conditions.push(eq(schema.vendorSyncItems.itemKind, input.itemKind))
  }

  const whereClause = and(...conditions)
  const countRows = await db
    .select({ count: sql<number>`COUNT(*)::int` })
    .from(schema.vendorSyncItems)
    .innerJoin(
      schema.suppliers,
      eq(schema.vendorSyncItems.supplierId, schema.suppliers.id)
    )
    .where(whereClause)

  const totalCount = countRows[0]?.count ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / input.pageSize))
  const safePage = Math.min(input.page, totalPages)
  const offset = (safePage - 1) * input.pageSize

  if (totalCount === 0) {
    return {
      items: [],
      page: safePage,
      pageSize: input.pageSize,
      totalCount: 0,
      totalPages: 1,
    }
  }

  const rows = await db
    .select({
      id: schema.vendorSyncItems.id,
      supplierId: schema.vendorSyncItems.supplierId,
      supplierName: schema.suppliers.name,
      supplierCodePrefix: schema.suppliers.codePrefix,
      vendorAdapter: schema.suppliers.vendorAdapter,
      itemKind: schema.vendorSyncItems.itemKind,
      vendorExternalRef: schema.vendorSyncItems.vendorExternalRef,
      flightGroupKey: schema.vendorSyncItems.flightGroupKey,
      upstreamSource: schema.vendorSyncItems.upstreamSource,
      payloadJson: schema.vendorSyncItems.payloadJson,
      lastSyncedAt: schema.vendorSyncItems.lastSyncedAt,
    })
    .from(schema.vendorSyncItems)
    .innerJoin(
      schema.suppliers,
      eq(schema.vendorSyncItems.supplierId, schema.suppliers.id)
    )
    .where(whereClause)
    .orderBy(desc(schema.vendorSyncItems.lastSyncedAt))
    .limit(input.pageSize)
    .offset(offset)

  const items: QuarantinedVendorSyncItemDto[] = rows.map((row) => {
    const payload =
      row.payloadJson &&
      typeof row.payloadJson === "object" &&
      !Array.isArray(row.payloadJson)
        ? (row.payloadJson as Record<string, unknown>)
        : {}

    const rawReason =
      typeof payload.quarantineReason === "string" &&
      payload.quarantineReason.trim()
        ? payload.quarantineReason.trim()
        : typeof payload._quarantineReason === "string" &&
            payload._quarantineReason.trim()
          ? payload._quarantineReason.trim()
          : "Validation or domain rule failure"

    const rawTitle =
      typeof payload.title === "string" && payload.title.trim()
        ? payload.title.trim()
        : typeof payload.sector === "string" && payload.sector.trim()
          ? payload.sector.trim()
          : typeof payload.sectorSummary === "string" &&
              payload.sectorSummary.trim()
            ? payload.sectorSummary.trim()
            : row.vendorExternalRef

    return {
      id: row.id,
      supplierId: row.supplierId,
      supplierName: row.supplierName,
      supplierCodePrefix: row.supplierCodePrefix,
      vendorAdapter: row.vendorAdapter,
      itemKind: row.itemKind,
      vendorExternalRef: row.vendorExternalRef,
      flightGroupKey: row.flightGroupKey,
      upstreamSource: row.upstreamSource,
      title: rawTitle,
      quarantineReason: rawReason,
      lastSyncedAt:
        toIsoOrNull(row.lastSyncedAt) ?? new Date().toISOString(),
    }
  })

  return {
    items,
    page: safePage,
    pageSize: input.pageSize,
    totalCount,
    totalPages,
  }
}

/**
 * Super-admin loader for quarantined `vendor_sync_items` (`requireSuperAdmin` enforced).
 */
export async function loadQuarantinedVendorSyncItemsPageInternal(input?: {
  page?: number
  pageSize?: number
  supplierId?: string
  itemKind?: "all" | VendorSyncKind
}): Promise<QuarantinedVendorSyncPageResult> {
  await requireSuperAdmin()
  const parsed = quarantinedVendorSyncQuerySchema.parse(input ?? {})
  return queryQuarantinedVendorSyncItemsUnchecked(parsed)
}

/**
 * Server-paginated Quarantined Vendor Sync Items query action (`requireSuperAdmin` only).
 */
export async function loadQuarantinedVendorSyncItemsPageAction(
  rawInput?: unknown
) {
  await requireSuperAdmin()
  const parsed = quarantinedVendorSyncQuerySchema.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return {
      success: false as const,
      error:
        parsed.error.issues[0]?.message ??
        "Invalid quarantined vendor sync query parameters.",
    }
  }

  try {
    const data = await queryQuarantinedVendorSyncItemsUnchecked(parsed.data)
    return { success: true as const, data }
  } catch (err: unknown) {
    return {
      success: false as const,
      error:
        err instanceof Error
          ? err.message
          : "Failed to load quarantined vendor sync items.",
    }
  }
}
