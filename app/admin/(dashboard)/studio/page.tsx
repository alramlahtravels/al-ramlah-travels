import * as React from "react"
import { asc, ne, sql } from "drizzle-orm"
import {
  loadQuarantinedVendorSyncItemsPageInternal,
  loadStagedVendorSyncItemsPage,
  loadStudioPackagesPage,
  loadStudioSyncControlPlaneInternal,
  loadStudioTicketsPage,
  type QuarantinedVendorSyncPageResult,
  type StudioSyncControlPlaneDto,
} from "@/app/actions/studio-queries"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { requireAdminPageSession } from "@/lib/auth-guard"
import { getTodayPktIso } from "@/lib/seo/public-queries"
import { VENDOR_REGISTRY } from "@/lib/domain/vendor-registry"
import { maskPublicVendorCode } from "@/lib/umrah/display-formatters"
import { StudioHubClient } from "@/components/admin/hubs/studio-hub-client"
import type { GroupTicketRecord } from "@/components/admin/studio/group-tickets-workbench-client"
import type { StudioPackageRecord } from "@/components/admin/studio/package-workbench-client"
import type { SupplierStudioSummary } from "@/components/admin/studio/vendor-sync-inbox-client"

const STUDIO_VENDOR_NAMES_LABEL = VENDOR_REGISTRY.map(
  (entry) => entry.name
).join(", ")

export const metadata = {
  title: "Inventory & Pricing Studio | Al Ramlah Travels Admin",
  description: `Manage auto-published Umrah flights, hotel combination matrices, group air tickets, and supplier markup rules across ${STUDIO_VENDOR_NAMES_LABEL}.`,
}

interface AdminStudioPageProps {
  searchParams: Promise<{
    tab?: string
  }>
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

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null
  const date = val instanceof Date ? val : new Date(String(val))
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export default async function AdminStudioPage({
  searchParams,
}: AdminStudioPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }
  const isSuperAdmin = session.user.role === "super_admin"

  const resolvedParams = await searchParams
  const initialTab = resolvedParams?.tab || "packages"
  const todayPktIso = getTodayPktIso()

  const [
    packagesPage,
    ticketsPage,
    stagedSyncPage,
    quarantinedSyncPage,
    syncControlPlane,
    totalCombinationsRaw,
    suppliersRaw,
    supplierPkgAggRaw,
    supplierTktAggRaw,
    supplierSyncAggRaw,
    allAirlines,
    allHotels,
    allCities,
  ] = await Promise.all([
    loadStudioPackagesPage({
      page: 1,
      pageSize: 50,
      statusFilter: "active",
      projection: {
        multiHotelOptions: false,
        multiOptionsDbCount: true,
      },
    }),
    loadStudioTicketsPage({
      page: 1,
      pageSize: 50,
      statusFilter: "active",
    }),
    isSuperAdmin
      ? loadStagedVendorSyncItemsPage({
          page: 1,
          pageSize: 50,
        })
      : Promise.resolve({
          items: [],
          page: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 1,
        }),
    isSuperAdmin
      ? loadQuarantinedVendorSyncItemsPageInternal({
          page: 1,
          pageSize: 20,
        }).catch((err: unknown): QuarantinedVendorSyncPageResult | null => {
          console.error("[studio-page] quarantined items load failed:", err)
          return null
        })
      : Promise.resolve<QuarantinedVendorSyncPageResult | null>(null),
    isSuperAdmin
      ? loadStudioSyncControlPlaneInternal().catch(
          (): StudioSyncControlPlaneDto | null => null
        )
      : Promise.resolve<StudioSyncControlPlaneDto | null>(null),
    db.execute(sql`
      SELECT
        COALESCE(
          SUM(
            GREATEST(
              COALESCE(vsi.options_count, 1),
              CASE
                WHEN jsonb_typeof(gp.multi_hotel_options) = 'array'
                THEN 1 + jsonb_array_length(gp.multi_hotel_options)::int
                ELSE 1
              END
            )
          ),
          0
        )::int AS total_combinations
      FROM group_packages gp
      LEFT JOIN (
        SELECT
          published_package_id,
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
          ) AS options_count
        FROM vendor_sync_items
        WHERE item_kind = 'umrah_package'
          AND published_package_id IS NOT NULL
        GROUP BY published_package_id
      ) vsi ON vsi.published_package_id = gp.id
    `),
    isSuperAdmin
      ? db
          .select({
            id: schema.suppliers.id,
            name: schema.suppliers.name,
            slug: schema.suppliers.slug,
            codePrefix: schema.suppliers.codePrefix,
            vendorAdapter: schema.suppliers.vendorAdapter,
            umrahMarkupMode: schema.suppliers.umrahMarkupMode,
            umrahMarkupValue: schema.suppliers.umrahMarkupValue,
            ticketMarkupMode: schema.suppliers.ticketMarkupMode,
            ticketMarkupValue: schema.suppliers.ticketMarkupValue,
            commissionDeductionPkr: schema.suppliers.commissionDeductionPkr,
            ticketUmrahCommissionDeductionPkr:
              schema.suppliers.ticketUmrahCommissionDeductionPkr,
            ticketOtherCommissionDeductionPkr:
              schema.suppliers.ticketOtherCommissionDeductionPkr,
            autoUpdatePublishedOnSync:
              schema.suppliers.autoUpdatePublishedOnSync,
            autoPublishNewItems: schema.suppliers.autoPublishNewItems,
            autoPublishPackages: schema.suppliers.autoPublishPackages,
            autoPublishTickets: schema.suppliers.autoPublishTickets,
            supplierTier: schema.suppliers.supplierTier,
            seatFulfillmentMode: schema.suppliers.seatFulfillmentMode,
            requiresPortal2fa: schema.suppliers.requiresPortal2fa,
            holdPolicySummary: schema.suppliers.holdPolicySummary,
            isActive: schema.suppliers.isActive,
            updatedAt: schema.suppliers.updatedAt,
          })
          .from(schema.suppliers)
          .where(ne(schema.suppliers.vendorAdapter, "manual"))
          .orderBy(asc(schema.suppliers.name))
      : Promise.resolve([]),
    isSuperAdmin
      ? db.execute(sql`
          SELECT
            supplier_id,
            COUNT(*)::int AS total_flights_count,
            COUNT(*) FILTER (WHERE is_active = true)::int AS live_flights_count,
            MAX(last_synced_at) AS last_synced_at
          FROM group_packages
          WHERE supplier_id IS NOT NULL
          GROUP BY supplier_id
        `)
      : Promise.resolve({ rows: [] }),
    isSuperAdmin
      ? db.execute(sql`
          SELECT
            supplier_id,
            COUNT(*)::int AS total_tickets_count,
            COUNT(*) FILTER (WHERE is_active = true)::int AS live_tickets_count,
            MAX(last_synced_at) AS last_synced_at
          FROM group_tickets
          WHERE supplier_id IS NOT NULL
          GROUP BY supplier_id
        `)
      : Promise.resolve({ rows: [] }),
    isSuperAdmin
      ? db.execute(sql`
          SELECT
            supplier_id,
            COALESCE(
              SUM(
                CASE
                  WHEN item_kind = 'umrah_package'
                    AND jsonb_typeof(payload_json->'compactOptions') = 'array'
                    AND jsonb_array_length(payload_json->'compactOptions') > 0
                  THEN jsonb_array_length(payload_json->'compactOptions')
                  WHEN item_kind = 'umrah_package'
                    AND jsonb_typeof(payload_json->'hotelOptions') = 'array'
                    AND jsonb_array_length(payload_json->'hotelOptions') > 0
                  THEN jsonb_array_length(payload_json->'hotelOptions')
                  WHEN item_kind = 'umrah_package'
                  THEN 1
                  ELSE 0
                END
              ),
              0
            )::int AS total_combinations_count,
            MAX(last_synced_at) AS last_synced_at
          FROM vendor_sync_items
          GROUP BY supplier_id
        `)
      : Promise.resolve({ rows: [] }),
    db
      .select({
        id: schema.airlines.id,
        name: schema.airlines.name,
        iataCode: schema.airlines.iataCode,
      })
      .from(schema.airlines)
      .orderBy(asc(schema.airlines.name)),
    db
      .select({
        id: schema.hotels.id,
        name: schema.hotels.name,
        city: schema.hotels.city,
        starRating: schema.hotels.starRating,
        distanceMeters: schema.hotels.distanceMeters,
        distanceLabel: schema.hotels.distanceLabel,
        accessType: schema.hotels.accessType,
      })
      .from(schema.hotels)
      .orderBy(asc(schema.hotels.sortOrder), asc(schema.hotels.name)),
    db
      .select({
        id: schema.departureCities.id,
        cityName: schema.departureCities.cityName,
        airportCode: schema.departureCities.airportCode,
      })
      .from(schema.departureCities)
      .orderBy(asc(schema.departureCities.cityName)),
  ])

  // T-061 Wholesale Redaction & E-064 staff batchCode masking defense-in-depth
  const safePackages: StudioPackageRecord[] = packagesPage.items.map((pkg) => ({
    ...pkg,
    multiOptionsDbCount: pkg.multiOptionsDbCount ?? 0,
    departures: isSuperAdmin
      ? pkg.departures
      : pkg.departures.map((dep) => ({
          ...dep,
          batchCode: maskPublicVendorCode(dep.batchCode),
          vendorExternalRef: null,
          lastSyncedAt: null,
        })),
  }))

  const safeTickets: GroupTicketRecord[] = ticketsPage.items.map((ticket) =>
    isSuperAdmin
      ? ticket
      : {
          ...ticket,
          ticketCode: maskPublicVendorCode(ticket.ticketCode),
          supplier: null,
          supplierId: null,
          vendorExternalRef: null,
          upstreamSource: null,
          netAdultPkr: null,
          netChildPkr: null,
          netInfantPkr: null,
          markupMode: null,
          markupValue: null,
          lastSyncedAt: null,
        }
  )

  const totalHotelCombinations =
    extractSqlRows<{ total_combinations: unknown }>(totalCombinationsRaw)[0]
      ?.total_combinations !== undefined
      ? toInt(
          extractSqlRows<{ total_combinations: unknown }>(
            totalCombinationsRaw
          )[0]?.total_combinations
        )
      : safePackages.reduce((sum, pkg) => sum + (pkg.optionsCount ?? 1), 0)

  let safeSuppliers: SupplierStudioSummary[] = []
  if (isSuperAdmin) {
    const pkgAggBySupplier = new Map<
      string,
      { total: number; live: number; lastSyncedAt: string | null }
    >()
    for (const row of extractSqlRows<{
      supplier_id: string
      total_flights_count: unknown
      live_flights_count: unknown
      last_synced_at: unknown
    }>(supplierPkgAggRaw)) {
      pkgAggBySupplier.set(row.supplier_id, {
        total: toInt(row.total_flights_count),
        live: toInt(row.live_flights_count),
        lastSyncedAt: toIsoOrNull(row.last_synced_at),
      })
    }

    const tktAggBySupplier = new Map<
      string,
      { total: number; live: number; lastSyncedAt: string | null }
    >()
    for (const row of extractSqlRows<{
      supplier_id: string
      total_tickets_count: unknown
      live_tickets_count: unknown
      last_synced_at: unknown
    }>(supplierTktAggRaw)) {
      tktAggBySupplier.set(row.supplier_id, {
        total: toInt(row.total_tickets_count),
        live: toInt(row.live_tickets_count),
        lastSyncedAt: toIsoOrNull(row.last_synced_at),
      })
    }

    const syncAggBySupplier = new Map<
      string,
      { combinations: number; lastSyncedAt: string | null }
    >()
    for (const row of extractSqlRows<{
      supplier_id: string
      total_combinations_count: unknown
      last_synced_at: unknown
    }>(supplierSyncAggRaw)) {
      syncAggBySupplier.set(row.supplier_id, {
        combinations: toInt(row.total_combinations_count),
        lastSyncedAt: toIsoOrNull(row.last_synced_at),
      })
    }

    safeSuppliers = suppliersRaw.map((sup) => {
      const pkgAgg = pkgAggBySupplier.get(sup.id)
      const tktAgg = tktAggBySupplier.get(sup.id)
      const syncAgg = syncAggBySupplier.get(sup.id)

      const timestamps = [
        pkgAgg?.lastSyncedAt,
        tktAgg?.lastSyncedAt,
        syncAgg?.lastSyncedAt,
      ].filter((ts): ts is string => Boolean(ts))
      const latestSyncIso =
        timestamps.length > 0
          ? timestamps.sort((a, b) => (a > b ? -1 : 1))[0]!
          : null

      return {
        id: sup.id,
        name: sup.name,
        slug: sup.slug,
        codePrefix: sup.codePrefix,
        vendorAdapter: sup.vendorAdapter,
        umrahMarkupMode: sup.umrahMarkupMode,
        umrahMarkupValue: sup.umrahMarkupValue,
        ticketMarkupMode: sup.ticketMarkupMode,
        ticketMarkupValue: sup.ticketMarkupValue,
        commissionDeductionPkr: sup.commissionDeductionPkr,
        ticketUmrahCommissionDeductionPkr:
          sup.ticketUmrahCommissionDeductionPkr,
        ticketOtherCommissionDeductionPkr:
          sup.ticketOtherCommissionDeductionPkr,
        autoUpdatePublishedOnSync: sup.autoUpdatePublishedOnSync,
        autoPublishNewItems: sup.autoPublishNewItems,
        autoPublishPackages: sup.autoPublishPackages,
        autoPublishTickets: sup.autoPublishTickets,
        supplierTier: sup.supplierTier,
        seatFulfillmentMode: sup.seatFulfillmentMode,
        requiresPortal2fa: sup.requiresPortal2fa,
        holdPolicySummary: sup.holdPolicySummary,
        isActive: sup.isActive,
        liveFlightsCount: pkgAgg?.live ?? 0,
        totalFlightsCount: pkgAgg?.total ?? 0,
        liveTicketsCount: tktAgg?.live ?? 0,
        totalTicketsCount: tktAgg?.total ?? 0,
        totalCombinationsCount: syncAgg?.combinations ?? 0,
        lastSyncedAt: latestSyncIso,
        updatedAt: sup.updatedAt.toISOString(),
      }
    })
  }

  const studioHotels = allHotels.map((hotel) => ({
    ...hotel,
    starRating: hotel.starRating ?? 0,
    distanceMeters: hotel.distanceMeters ?? undefined,
  }))

  return (
    <StudioHubClient
      initialTab={initialTab}
      todayPktIso={todayPktIso}
      isSuperAdmin={isSuperAdmin}
      groupPackages={safePackages}
      groupTickets={safeTickets}
      packagesPagination={{
        page: packagesPage.page,
        pageSize: packagesPage.pageSize,
        totalCount: packagesPage.totalCount,
        totalPages: packagesPage.totalPages,
      }}
      ticketsPagination={{
        page: ticketsPage.page,
        pageSize: ticketsPage.pageSize,
        totalCount: ticketsPage.totalCount,
        totalPages: ticketsPage.totalPages,
      }}
      stagedSyncItems={stagedSyncPage.items}
      stagedSyncPagination={{
        page: stagedSyncPage.page,
        pageSize: stagedSyncPage.pageSize,
        totalCount: stagedSyncPage.totalCount,
        totalPages: stagedSyncPage.totalPages,
      }}
      totalActivePackages={packagesPage.activeCount}
      totalPackages={packagesPage.totalPackages}
      totalActiveTickets={ticketsPage.activeCount}
      totalTickets={ticketsPage.totalTickets}
      totalStagedSyncItems={stagedSyncPage.totalCount}
      syncControlPlane={isSuperAdmin ? syncControlPlane : null}
      initialQuarantinedPage={isSuperAdmin ? quarantinedSyncPage : null}
      suppliers={safeSuppliers}
      totalHotelCombinations={totalHotelCombinations}
      airlines={allAirlines}
      hotels={studioHotels}
      departureCities={allCities}
    />
  )
}
