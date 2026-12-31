import { asc, eq } from "drizzle-orm"
import {
  InventoryWorkspaceClient,
  type InventoryTabKey,
} from "@/components/admin/inventory/inventory-workspace-client"
import { db } from "@/db"
import { departureCities } from "@/db/schema/catalog"
import type { UmrahPackageMode } from "@/db/schema/shared-enums"
import { requireAdminPageSession } from "@/lib/auth-guard"
import {
  queryD10RateCardsSnapshot,
  queryGroupedUmrahInventory,
  queryV2GroupTickets,
  type D10RateCardsSnapshot,
  type GroupedUmrahInventoryResult,
  type V2GroupTicketsResult,
} from "@/lib/queries/v2-inventory-sync"

export const metadata = {
  title: "Inventory & D-10 Rates | Al Ramlah Travels Admin",
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function resolveTab(raw?: string | string[]): InventoryTabKey {
  const val = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase()
  if (val === "tickets" || val === "group-tickets" || val === "group_tickets") {
    return "tickets"
  }
  if (val === "rates" || val === "rate-cards" || val === "d10") {
    return "rates"
  }
  return "packages"
}

function resolvePage(raw?: string | string[]): number {
  const val = Array.isArray(raw) ? raw[0] : raw
  const parsed = Number.parseInt(val ?? "1", 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

function resolvePackageMode(
  raw?: string | string[]
): UmrahPackageMode | undefined {
  const val = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase()
  if (val === "with_flight" || val === "land_only") {
    return val
  }
  return undefined
}

function resolveSearch(raw?: string | string[]): string | undefined {
  const val = (Array.isArray(raw) ? raw[0] : raw)?.trim()
  return val ? val.slice(0, 120) : undefined
}

function resolveGatewayId(raw?: string | string[]): string | undefined {
  const val = (Array.isArray(raw) ? raw[0] : raw)?.trim()
  return val && UUID_REGEX.test(val) ? val : undefined
}

function getServerNowMs(): number {
  return Date.now()
}

const EMPTY_INVENTORY: GroupedUmrahInventoryResult = {
  totalGroups: 0,
  page: 1,
  pageSize: 25,
  groups: [],
  gateways: [],
}

const EMPTY_TICKETS: V2GroupTicketsResult = {
  totalTickets: 0,
  page: 1,
  pageSize: 40,
  tickets: [],
}

const EMPTY_RATE_CARDS: D10RateCardsSnapshot = {
  hotels: [],
  visas: [],
  transport: [],
  counts: {
    hotels: 0,
    visas: 0,
    transport: 0,
    quarantinedHotels: 0,
    quarantinedVisas: 0,
    quarantinedTransport: 0,
    totalQuarantined: 0,
  },
  options: {
    hotels: [],
    vehicles: [],
    sectors: [],
  },
}

interface AdminInventoryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function AdminInventoryPage({
  searchParams,
}: AdminInventoryPageProps) {
  const session = await requireAdminPageSession()
  if (session.user.mustChangePassword) {
    return null
  }

  const params = await searchParams
  const isSuperAdmin = session.user.role === "super_admin"
  const initialTab = resolveTab(params.tab)
  const page = resolvePage(params.page)
  const packageMode = resolvePackageMode(params.mode)
  const search = resolveSearch(params.q)
  const gatewayId = resolveGatewayId(params.gatewayId)
  const serverNowMs = getServerNowMs()

  const [inventory, ticketsData, rateCards, activeGateways] = await Promise.all(
    [
      queryGroupedUmrahInventory({
        isSuperAdmin,
        page,
        pageSize: 25,
        packageMode,
        search,
        gatewayId,
      }).catch((err) => {
        console.error("[inventory-page] Failed loading grouped inventory:", err)
        return EMPTY_INVENTORY
      }),
      queryV2GroupTickets({
        isSuperAdmin,
        page: 1,
        pageSize: 40,
        nowMs: serverNowMs,
      }).catch((err) => {
        console.error("[inventory-page] Failed loading group tickets:", err)
        return EMPTY_TICKETS
      }),
      queryD10RateCardsSnapshot({ isSuperAdmin }).catch((err) => {
        console.error("[inventory-page] Failed loading D-10 rate cards:", err)
        return EMPTY_RATE_CARDS
      }),
      db
        .select({
          id: departureCities.id,
          cityName: departureCities.cityName,
          airportCode: departureCities.airportCode,
        })
        .from(departureCities)
        .where(eq(departureCities.isActive, true))
        .orderBy(asc(departureCities.sortOrder), asc(departureCities.cityName))
        .catch((err) => {
          console.error(
            "[inventory-page] Failed loading departure cities:",
            err
          )
          return []
        }),
    ]
  )

  return (
    <InventoryWorkspaceClient
      isSuperAdmin={isSuperAdmin}
      initialTab={initialTab}
      initialNowMs={serverNowMs}
      initialFilters={{
        page,
        packageMode: packageMode ?? "all",
        search: search ?? "",
        gatewayId: gatewayId ?? "all",
      }}
      inventory={inventory}
      ticketsData={ticketsData}
      rateCards={rateCards}
      gateways={
        activeGateways.length > 0 ? activeGateways : inventory.gateways
      }
    />
  )
}
