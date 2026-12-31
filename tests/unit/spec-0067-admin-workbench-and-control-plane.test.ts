// covers: AC-1, AC-2, AC-3, AC-4
import "../setup/hermetic-env"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  evaluateApplicationVendorDrift,
  evaluateApplicationVendorDriftPure,
  sanitizeInquirySnapshotForStaff,
  type ApplicationVendorDriftReport,
  type LiveBackupVendorOffer,
} from "@/lib/domain/application-drift"
import { buildMatrixOptionCode } from "@/lib/domain/inquiry-snapshot"
import {
  calculateApplicationRateHints,
  type VendorCatalogRateBenchmark,
} from "@/lib/domain/quote-hints"
import { evaluateSystemConfigHealth } from "@/components/admin/settings/config-health"
import type { InquirySnapshot } from "@/db/schema/jsonb-parsers"
import type {
  AlRamlahVendorSyncHotelOptionV2,
  AlRamlahVendorSyncPackageV2,
} from "@/lib/validations/vendor-sync"
import { compactVendorPackagePayloadForStorage } from "@/lib/domain/vendor-sync-compact"

interface MockApplicationRow {
  id: string
  referenceNumber: string
  customerName: string
  customerEmail: string | null
  source: "custom_builder" | "group_booking" | "hajj_inquiry" | "group_ticket"
  status:
    | "pending_quote"
    | "quoted"
    | "revision_requested"
    | "approved"
    | "rejected"
    | "cancelled"
  adults: number
  children: number
  childrenWithoutBed: number
  infants: number
  bedAndSeatCount: number
  agreedTotalPkr: number
  depositRequiredPkr: number
  amountPaidPkr: number
  paymentStatus:
    | "unpaid"
    | "deposit_paid"
    | "partially_paid"
    | "paid_in_full"
    | "refund_pending"
    | "refunded"
  supplierId: string | null
  supplierNetCostPkr: number
  commissionPkr: number
  supplierPnr: string | null
  customerPriceNotes: string | null
  internalAdminNotes: string | null
  departureCityId: string | null
  groupPackageId: string | null
  groupDepartureId: string | null
  groupTicketId: string | null
  selectedRoomType: "sharing" | "quint" | "quad" | "triple" | "double" | null
  selectedHotelOptionCode: string | null
  vendorExternalRefSnapshot: string | null
  rawOptionRefSnapshot: string | null
  upstreamSourceSnapshot: string | null
  inquirySnapshotJson: unknown
  ksaArrivalDate: string | null
  ksaDepartureDate: string | null
  quoteSentAt: Date | null
  approvedAt: Date | null
  voucherToken: string | null
}

interface MockSupplierRow {
  id: string
  name: string
  slug: string
  codePrefix: string
  vendorAdapter:
    | "manual"
    | "upsky_mcp"
    | "saer_mcp"
    | "tfc_mcp"
    | "jinnah_mcp"
    | "rahimia_mcp"
  supplierTier: "direct" | "consolidator" | "reseller"
  umrahMarkupMode: "fixed_pkr" | "percent"
  umrahMarkupValue: number
  ticketMarkupMode: "fixed_pkr" | "percent"
  ticketMarkupValue: number
  commissionDeductionPkr: number
  autoUpdatePublishedOnSync: boolean
  autoPublishNewItems: boolean
  isActive: boolean
}

interface MockPackageRow {
  id: string
  slug: string
  title: string
  tier: "vip_5star" | "gold" | "silver" | "bronze" | "economy"
  packageMode: "with_flight" | "land_only"
  isActive: boolean
  isCuratedInStudio: boolean
  supplierId: string | null
  vendorExternalRef: string | null
  upstreamSource: string | null
  makkahHotelId: string | null
  madinahHotelId: string | null
  makkahHotelNameSnapshot: string | null
  madinahHotelNameSnapshot: string | null
  multiHotelOptions: unknown[]
  sharingPricePkr: number
  quintPricePkr: number
  quadPricePkr: number
  triplePricePkr: number
  doublePricePkr: number
  netSharingPkr: number | null
  netQuintPkr: number | null
  netQuadPkr: number | null
  netTriplePkr: number | null
  netDoublePkr: number | null
  netChildWithoutBedPkr: number | null
  netInfantPkr: number | null
  optionCode?: string
  rawOptionRef?: string | null
  flightGroupId?: string | null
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
  canonicalFlightKey: string | null
  vendorExternalRef: string | null
  sharingPriceOverridePkr: number | null
  quintPriceOverridePkr: number | null
  quadPriceOverridePkr: number | null
  triplePriceOverridePkr: number | null
  doublePriceOverridePkr: number | null
}

interface MockTicketRow {
  id: string
  slug: string
  ticketCode: string
  isActive: boolean
  outboundDate: string
  returnDate: string | null
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  departureCityId: string | null
  supplierId: string | null
  vendorExternalRef: string | null
  upstreamSource: string | null
  canonicalTicketKey: string | null
  adultPricePkr: number
  netAdultPkr: number | null
  netChildPkr: number | null
  netInfantPkr: number | null
}

interface MockSyncItemRow {
  id: string
  supplierId: string
  itemKind: "umrah_package" | "group_ticket"
  vendorExternalRef: string
  flightGroupKey: string | null
  upstreamSource: string | null
  status: "staged" | "published" | "dismissed" | "removed_upstream" | "quarantined"
  publishedPackageId: string | null
  publishedDepartureId: string | null
  publishedTicketId: string | null
  payloadJson: Record<string, unknown>
  lastSyncedAt: Date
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
  googleMapsUrl: string | null
  latitude: number | null
  longitude: number | null
  isVerified: boolean
  imageUrl: string
  galleryUrls: string[]
  amenities: string[]
  allowsSharedRooms: boolean
  allowsPrivateRooms: boolean
  availableRoomTypes: Array<"double" | "triple" | "quad">
  offersDining: boolean
  availableMealPlans: Array<"room_only" | "breakfast" | "half_board" | "full_board">
  breakfastPriceSarPerPax: number
  lunchPriceSarPerPax: number
  dinnerPriceSarPerPax: number
  fullBoardPriceSarPerPax: number
  sharingPriceSar: number
  roomPriceSar: number
  quadPriceSar: number
  triplePriceSar: number
  doublePriceSar: number
  validFrom: string | null
  validUntil: string | null
  locationNotes: string | null
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
}

interface MockHotelAliasRow {
  id: string
  hotelId: string
  city: "makkah" | "madinah"
  aliasName: string
  normalizedAlias: string
}

interface MockVendorSyncSettingsRow {
  id: string
  globalEnabled: boolean
  windowStartPkt: string
  windowEndPkt: string
  cadenceMinutes: number
  dropBreakerRatio: number
  dropBreakerConfirmations: number
  updatedByUserId: string | null
  updatedAt: Date
}

const pgDialect = new PgDialect()

const mockState = vi.hoisted(() => ({
  authRole: "super_admin" as "super_admin" | "staff" | "unauthenticated",
  actorId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  applications: [] as MockApplicationRow[],
  suppliers: [] as MockSupplierRow[],
  packages: [] as MockPackageRow[],
  departures: [] as MockDepartureRow[],
  tickets: [] as MockTicketRow[],
  syncItems: [] as MockSyncItemRow[],
  hotels: [] as MockHotelRow[],
  hotelAliases: [] as MockHotelAliasRow[],
  applicationHotelStays: [] as Array<{ id: string; hotelId: string }>,
  vendorCatalogRates: [] as Array<{ id: string; hotelId: string | null; updatedAt?: Date }>,
  vendorSyncSettings: [] as MockVendorSyncSettingsRow[],
  airlines: [] as Array<{ id: string; name: string; iataCode: string }>,
  departureCities: [] as Array<{ id: string; cityName: string; airportCode: string }>,
  auditLogs: [] as Array<Record<string, unknown>>,
  executedSqls: [] as Array<{ sql: string; params: unknown[] }>,
  updatedAppPayloads: [] as Array<Record<string, unknown>>,
  deletedHotelIds: [] as string[],
  insertedPackages: [] as Array<Record<string, unknown>>,
  insertedDepartures: [] as Array<Record<string, unknown>>,
  insertedAliases: [] as Array<Record<string, unknown>>,
  updatedPackagesPayloads: [] as Array<Record<string, unknown>>,
  upsertedSettings: [] as Array<Record<string, unknown>>,
  idSeq: 1,
}))

function nextUuid(prefix = "99999999"): string {
  const n = String(mockState.idSeq++).padStart(12, "0")
  return `${prefix}-0000-4000-8000-${n}`
}

function inspectQuery(expr: unknown): {
  sqlText: string
  params: unknown[]
  strings: string[]
} {
  if (!expr) {
    return { sqlText: "", params: [], strings: [] }
  }
  try {
    const q = pgDialect.sqlToQuery(expr as SQL)
    return {
      sqlText: q.sql,
      params: q.params,
      strings: q.params.filter((p): p is string => typeof p === "string"),
    }
  } catch {
    return { sqlText: "", params: [], strings: [] }
  }
}

function extractParamAfter(
  sqlText: string,
  params: unknown[],
  pattern: RegExp
): unknown {
  const match = pattern.exec(sqlText)
  if (!match || !match[1]) return undefined
  const idx = Number(match[1]) - 1
  return idx >= 0 && idx < params.length ? params[idx] : undefined
}

function projectShape(
  row: Record<string, unknown>,
  selectShape?: Record<string, unknown>
): Record<string, unknown> {
  if (!selectShape) return { ...row }
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(selectShape)) {
    if (key in row) {
      out[key] = row[key]
    } else if (key === "count") {
      out[key] = 0
    } else {
      out[key] = null
    }
  }
  return out
}

vi.mock("next/cache", async () => {
  const actual = await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
    unstable_cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  }
})

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.10" }),
  cookies: async () => ({
    getAll: () => [],
    get: () => undefined,
    set: vi.fn(),
  }),
}))

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server")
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
  usePathname: () => "/admin/catalog",
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock("@/lib/auth-guard", () => {
  const makeSession = (role: "staff" | "super_admin") => ({
    user: {
      id: mockState.actorId,
      name: role === "super_admin" ? "Super Admin" : "Desk Staff",
      email:
        role === "super_admin"
          ? "admin@alramlahtravels.com"
          : "staff@alramlahtravels.com",
      role,
      mustChangePassword: false,
      isActive: true,
    },
  })
  return {
    getAuthenticatedAdminOrNull: vi.fn(async () =>
      mockState.authRole === "unauthenticated"
        ? null
        : makeSession(mockState.authRole)
    ),
    requireAdmin: vi.fn(async () => {
      if (mockState.authRole === "unauthenticated") {
        throw new Error("Unauthorized")
      }
      return makeSession(mockState.authRole)
    }),
    requireSuperAdmin: vi.fn(async () => {
      if (mockState.authRole !== "super_admin") {
        throw new Error("Forbidden: Super Administrator privileges required.")
      }
      return makeSession("super_admin")
    }),
  }
})

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockState.auditLogs.push(entry)
  }),
}))

vi.mock("@/lib/rate-limit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit")>()
  return {
    ...actual,
    enforceRateLimit: vi.fn(async () => ({
      allowed: true,
      remaining: 50,
      retryAfterSec: 0,
      resetAtEpochMs: Date.now() + 60_000,
    })),
    extractClientIp: vi.fn(() => "203.0.113.10"),
  }
})

vi.mock("@/lib/security/mailer", () => ({
  sendQuotationEmail: vi.fn(async () => ({
    providerMessageId: "mock-mail-1",
    dryRun: true,
  })),
  sendBookingLifecycleEmail: vi.fn(async () => ({
    providerMessageId: "mock-mail-2",
    dryRun: true,
  })),
  sendPilgrimDocumentPortalEmail: vi.fn(async () => ({
    providerMessageId: "mock-mail-3",
    dryRun: true,
  })),
}))

vi.mock("@/lib/storage/upload-security", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/storage/upload-security")>()
  return {
    ...actual,
    verifyManagedR2AssetIntegrity: vi.fn(async (raw: string) => ({
      ok: true as const,
      key: raw,
    })),
  }
})

vi.mock("@/lib/seo/indexnow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/seo/indexnow")>()
  return {
    ...actual,
    notifyIndexNow: vi.fn(async () => ({ submitted: true })),
  }
})

vi.mock("@/lib/seo/revalidate-public", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/seo/revalidate-public")>()
  return {
    ...actual,
    revalidatePublicSeoPaths: vi.fn(),
    revalidateInventorySeoPaths: vi.fn(),
  }
})

vi.mock("@/app/actions/pilgrim-documents", () => ({
  ensureApplicationDocumentPortalUnlockedTx: vi.fn(async () => ({
    unlocked: false,
    newlyMinted: false,
    reason: "awaiting_deposit",
    portalPath: null,
    customerEmail: null,
    customerName: "",
    referenceNumber: "",
  })),
}))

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
      { "data-mock-dialog": String(Boolean(open)) },
      open ? children : null
    ),
  DialogTrigger: ({ render }: { render?: React.ReactElement }) =>
    render ?? null,
  DialogContent: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogHeader: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogTitle: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("h2", null, children),
  DialogDescription: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("p", null, children),
  DialogFooter: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DialogClose: ({ render, children }: { render?: React.ReactElement; children?: React.ReactNode }) =>
    render ? React.cloneElement(render, {}, children) : (children ?? null),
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
      { "data-mock-sheet": String(Boolean(open)) },
      open ? children : null
    ),
  SheetContent: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  SheetHeader: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  SheetTitle: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("h2", null, children),
  SheetDescription: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("p", null, children),
  SheetFooter: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
}))

vi.mock("@/components/ui/drawer", () => ({
  Drawer: ({
    open,
    children,
  }: {
    open?: boolean
    children?: React.ReactNode
  }) =>
    React.createElement(
      "div",
      { "data-mock-drawer": String(Boolean(open)) },
      open ? children : null
    ),
  DrawerContent: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DrawerHeader: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DrawerTitle: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("h2", null, children),
  DrawerDescription: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("p", null, children),
  DrawerFooter: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("div", null, children),
  DrawerClose: ({ render, children }: { render?: React.ReactElement; children?: React.ReactNode }) =>
    render ? React.cloneElement(render, {}, children) : (children ?? null),
}))

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  function resolveSelect(
    table: unknown,
    whereExpr: unknown,
    limitCount: number | null,
    selectShape?: Record<string, unknown>
  ): unknown[] {
    const { sqlText, params, strings } = inspectQuery(whereExpr)

    if (table === mockedSchema.applications) {
      let rows = [...mockState.applications]
      const singleId = extractParamAfter(
        sqlText,
        params,
        /"applications"\."id" = \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((a) => a.id === singleId)
      }
      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map((r) =>
        projectShape(
          {
            ...r,
            packageOptionId: r.groupPackageId,
            flightGroupId: r.groupDepartureId,
          } as unknown as Record<string, unknown>,
          selectShape
        )
      )
    }

    if (table === mockedSchema.applicationPayments) {
      return []
    }

    if (table === mockedSchema.agencySettings) {
      return [{ id: "00000000-0000-4000-8000-000000000001", inventoryRevision: 1 }]
    }

    if (table === mockedSchema.suppliers) {
      let rows = [...mockState.suppliers]
      const singleId = extractParamAfter(
        sqlText,
        params,
        /"suppliers"\."id" = \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((s) => s.id === singleId)
      } else if (sqlText.includes('"suppliers"."id" in') && strings.length > 0) {
        const wanted = new Set(strings)
        rows = rows.filter((s) => wanted.has(s.id))
      }
      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map((r) =>
        projectShape(r as unknown as Record<string, unknown>, selectShape)
      )
    }

    if (table === mockedSchema.umrahPackageOptions) {
      let rows = [...mockState.packages]
      let fgFilterIds: Set<string> | null = null
      const singleId = extractParamAfter(
        sqlText,
        params,
        /"umrah_package_options"\."id" = \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((p) => p.id === singleId)
      } else if (
        sqlText.includes('"umrah_package_options"."vendor_external_ref" =') &&
        strings.length >= 2
      ) {
        rows = rows.filter(
          (p) => p.supplierId === strings[0] && p.vendorExternalRef === strings[1]
        )
      } else if (
        sqlText.includes('"umrah_package_options"."slug" =') &&
        strings[0]
      ) {
        rows = rows.filter((p) => p.slug === strings[0])
      } else if (
        sqlText.includes('"umrah_package_options"."id" in') &&
        strings.length > 0
      ) {
        const wanted = new Set(strings)
        rows = rows.filter((p) => wanted.has(p.id))
      } else if (
        sqlText.includes('"umrah_package_options"."flight_group_id" in') &&
        strings.length > 0
      ) {
        fgFilterIds = new Set(strings)
        const matchingPkgIds = new Set(
          mockState.departures
            .filter((d) => fgFilterIds!.has(d.id))
            .map((d) => d.packageId)
        )
        rows = rows.filter(
          (p) =>
            matchingPkgIds.has(p.id) ||
            (p.flightGroupId ? fgFilterIds!.has(p.flightGroupId) : false)
        )
      } else if (
        sqlText.includes('"umrah_package_options"."flight_group_id" =')
      ) {
        const fgId = extractParamAfter(
          sqlText,
          params,
          /"umrah_package_options"\."flight_group_id" = \$(\d+)/
        )
        if (typeof fgId === "string") {
          fgFilterIds = new Set([fgId])
          const matchingPkgIds = new Set(
            mockState.departures
              .filter((d) => d.id === fgId)
              .map((d) => d.packageId)
          )
          rows = rows.filter(
            (p) => matchingPkgIds.has(p.id) || p.flightGroupId === fgId
          )
        }
      }
      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map((r) => {
        const dep = fgFilterIds
          ? mockState.departures.find(
              (d) => d.packageId === r.id && fgFilterIds!.has(d.id)
            )
          : mockState.departures.find((d) => d.packageId === r.id)
        const rawRec = r as unknown as Record<string, unknown>
        return projectShape(
          {
            ...rawRec,
            flightGroupId: r.flightGroupId ?? dep?.id ?? null,
            optionCode:
              r.optionCode ?? `OPT-${r.id.slice(-8).toUpperCase()}`,
            rawOptionRef:
              r.rawOptionRef !== undefined
                ? r.rawOptionRef
                : (r.vendorExternalRef ?? null),
            isPublished: rawRec.isPublished ?? r.isActive,
            archivedAt: null,
            sharingPkr: rawRec.sharingPkr ?? r.sharingPricePkr,
            quintPkr: rawRec.quintPkr ?? r.quintPricePkr,
            quadPkr: rawRec.quadPkr ?? r.quadPricePkr,
            triplePkr: rawRec.triplePkr ?? r.triplePricePkr,
            doublePkr: rawRec.doublePkr ?? r.doublePricePkr,
            cwbPkr: rawRec.cwbPkr ?? null,
            infantPkr: rawRec.infantPkr ?? null,
            netCwbPkr: rawRec.netCwbPkr ?? r.netChildWithoutBedPkr,
            netInfantPkr: rawRec.netInfantPkr ?? r.netInfantPkr,
            hotelMealPlan: "room_only",
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: true,
            giftedInclusions: [],
            roomOccupancyRulesJson: null,
            priceBasis: "b2b_net",
            lastSyncedAt: new Date("2026-12-20T00:00:00Z"),
          },
          selectShape
        )
      })
    }

    if (table === mockedSchema.umrahFlightGroups) {
      let rows = [...mockState.departures]
      const singleId = extractParamAfter(
        sqlText,
        params,
        /"umrah_flight_groups"\."id" = \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((d) => d.id === singleId)
      }
      const batchCode = extractParamAfter(
        sqlText,
        params,
        /"umrah_flight_groups"\."batch_code" = \$(\d+)/
      )
      if (typeof batchCode === "string") {
        rows = rows.filter((d) => d.batchCode === batchCode)
      }
      const ck = extractParamAfter(
        sqlText,
        params,
        /"umrah_flight_groups"\."canonical_flight_key" = \$(\d+)/
      )
      if (typeof ck === "string") {
        rows = rows.filter((d) => d.canonicalFlightKey === ck)
      }
      const excludedId = extractParamAfter(
        sqlText,
        params,
        /"umrah_flight_groups"\."id" <> \$(\d+)/
      )
      if (typeof excludedId === "string") {
        rows = rows.filter((d) => d.id !== excludedId)
      }
      const vendorRef = extractParamAfter(
        sqlText,
        params,
        /"umrah_flight_groups"\."vendor_external_ref" = \$(\d+)/
      )
      if (typeof vendorRef === "string") {
        rows = rows.filter((d) => d.vendorExternalRef === vendorRef)
      }
      const statusInMatch =
        /"umrah_flight_groups"\."status" in \(([^)]+)\)/.exec(sqlText)
      if (statusInMatch && statusInMatch[1]) {
        const allowedStatuses = new Set(
          Array.from(statusInMatch[1].matchAll(/\$(\d+)/g))
            .map((m) => params[Number(m[1]) - 1])
            .filter((v): v is string => typeof v === "string")
        )
        if (allowedStatuses.size > 0) {
          rows = rows.filter((d) => allowedStatuses.has(d.status))
        }
      }
      const minDepDate = extractParamAfter(
        sqlText,
        params,
        /"umrah_flight_groups"\."departure_date" >= \$(\d+)/
      )
      if (typeof minDepDate === "string") {
        rows = rows.filter((d) => d.departureDate >= minDepDate)
      }
      if (
        sqlText.includes(
          '"umrah_flight_groups"."total_seats" > "umrah_flight_groups"."booked_seats"'
        )
      ) {
        rows = rows.filter((d) => d.totalSeats > d.bookedSeats)
      }
      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map((r) => {
        const pkg = mockState.packages.find((p) => p.id === r.packageId)
        return projectShape(
          {
            ...r,
            packageMode: pkg?.packageMode ?? "with_flight",
            supplierId: pkg?.supplierId ?? SUPPLIER_A_ID,
            durationDays: 14,
            archivedAt: null,
            outboundFlightNo: "SV-733",
            returnFlightNo: "SV-732",
            outboundDepTime: "04:15",
            returnDepTime: "18:40",
            baggageLabel: "2x23kg",
            inFlightMealIncluded: true,
            isDirect: true,
            stopsCount: 0,
            viaAirportCode: null,
            arrivalAirportCode: "JED",
            airlineId: null,
            airlineNameSnapshot: "Saudia",
            lastSyncedAt: new Date("2026-12-20T00:00:00Z"),
          },
          selectShape
        )
      })
    }

    if (table === mockedSchema.umrahPackageStayLegs) {
      return []
    }

    if (table === mockedSchema.groupTickets) {
      let rows = [...mockState.tickets]
      const singleId = extractParamAfter(
        sqlText,
        params,
        /"group_tickets"\."id" = \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((t) => t.id === singleId)
      }
      const ck = extractParamAfter(
        sqlText,
        params,
        /"group_tickets"\."canonical_ticket_key" = \$(\d+)/
      )
      if (typeof ck === "string") {
        rows = rows.filter((t) => t.canonicalTicketKey === ck)
      }
      const excludedId = extractParamAfter(
        sqlText,
        params,
        /"group_tickets"\."id" <> \$(\d+)/
      )
      if (typeof excludedId === "string") {
        rows = rows.filter((t) => t.id !== excludedId)
      }
      const isActiveParam = extractParamAfter(
        sqlText,
        params,
        /"group_tickets"\."is_active" = \$(\d+)/
      )
      if (typeof isActiveParam === "boolean") {
        rows = rows.filter((t) => t.isActive === isActiveParam)
      }
      const tktStatusInMatch =
        /"group_tickets"\."status" in \(([^)]+)\)/.exec(sqlText)
      if (tktStatusInMatch && tktStatusInMatch[1]) {
        const allowedStatuses = new Set(
          Array.from(tktStatusInMatch[1].matchAll(/\$(\d+)/g))
            .map((m) => params[Number(m[1]) - 1])
            .filter((v): v is string => typeof v === "string")
        )
        if (allowedStatuses.size > 0) {
          rows = rows.filter((t) => allowedStatuses.has(t.status))
        }
      }
      const minOutboundDate = extractParamAfter(
        sqlText,
        params,
        /"group_tickets"\."outbound_date" >= \$(\d+)/
      )
      if (typeof minOutboundDate === "string") {
        rows = rows.filter((t) => t.outboundDate >= minOutboundDate)
      }
      if (
        sqlText.includes(
          '"group_tickets"."total_seats" > "group_tickets"."booked_seats"'
        )
      ) {
        rows = rows.filter((t) => t.totalSeats > t.bookedSeats)
      }
      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map((r) =>
        projectShape(r as unknown as Record<string, unknown>, selectShape)
      )
    }

    if (table === mockedSchema.vendorSyncItems) {
      let rows = [...mockState.syncItems]
      const pubOptId = extractParamAfter(
        sqlText,
        params,
        /"vendor_sync_items"\."published_option_id" = \$(\d+)/
      )
      if (typeof pubOptId === "string") {
        rows = rows.filter((r) => r.publishedPackageId === pubOptId)
      }
      const pubFgId = extractParamAfter(
        sqlText,
        params,
        /"vendor_sync_items"\."published_flight_group_id" = \$(\d+)/
      )
      if (typeof pubFgId === "string") {
        rows = rows.filter((r) => r.publishedDepartureId === pubFgId)
      }
      const pubTktId = extractParamAfter(
        sqlText,
        params,
        /"vendor_sync_items"\."published_ticket_id" = \$(\d+)/
      )
      if (typeof pubTktId === "string") {
        rows = rows.filter((r) => r.publishedTicketId === pubTktId)
      }
      const statusParam = extractParamAfter(
        sqlText,
        params,
        /"vendor_sync_items"\."status" = \$(\d+)/
      )
      if (typeof statusParam === "string") {
        rows = rows.filter((r) => r.status === statusParam)
      }
      const kindParam = extractParamAfter(
        sqlText,
        params,
        /"vendor_sync_items"\."item_kind" = \$(\d+)/
      )
      if (typeof kindParam === "string") {
        rows = rows.filter((r) => r.itemKind === kindParam)
      }
      const supParam = extractParamAfter(
        sqlText,
        params,
        /"vendor_sync_items"\."supplier_id" = \$(\d+)/
      )
      if (typeof supParam === "string") {
        rows = rows.filter((r) => r.supplierId === supParam)
      }

      if (selectShape && "count" in selectShape) {
        return [{ count: rows.length }]
      }

      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map((r) => {
        const sup = mockState.suppliers.find((s) => s.id === r.supplierId)
        return projectShape(
          {
            ...r,
            supplierName: sup?.name ?? "Unknown Supplier",
            supplierCodePrefix: sup?.codePrefix ?? "SUP",
            vendorAdapter: sup?.vendorAdapter ?? "saer_mcp",
          },
          selectShape
        )
      })
    }

    if (table === mockedSchema.vendorSyncSettings) {
      return mockState.vendorSyncSettings
        .slice(0, limitCount ?? 10)
        .map((s) => ({ ...s }))
    }

    if (table === mockedSchema.hotels) {
      let rows = [...mockState.hotels]
      const singleId = extractParamAfter(
        sqlText,
        params,
        /"hotels"\."id" = \$(\d+)/
      )
      if (typeof singleId === "string") {
        rows = rows.filter((h) => h.id === singleId)
      } else if (sqlText.includes('"hotels"."id" in') && strings.length > 0) {
        const wanted = new Set(strings)
        rows = rows.filter((h) => wanted.has(h.id))
      } else if (sqlText.includes('"canonical_key"')) {
        const city = strings.find((s) => s === "makkah" || s === "madinah")
        const key = strings.find((s) => s !== "makkah" && s !== "madinah")
        rows = rows.filter(
          (h) => (!city || h.city === city) && (!key || h.canonicalKey === key)
        )
      } else if (sqlText.includes("LOWER(BTRIM(")) {
        const city = strings.find((s) => s === "makkah" || s === "madinah")
        const nameParam = strings.find((s) => s !== "makkah" && s !== "madinah")
        rows = rows.filter(
          (h) =>
            (!city || h.city === city) &&
            (!nameParam ||
              h.name.trim().toLowerCase() === nameParam.toLowerCase())
        )
      }
      return (limitCount !== null ? rows.slice(0, limitCount) : rows).map(
        (h) => ({ ...h })
      )
    }

    if (table === mockedSchema.hotelAliases) {
      return mockState.hotelAliases.map((a) => ({ ...a }))
    }

    if (table === mockedSchema.airlines) {
      return mockState.airlines.map((a) => ({ ...a }))
    }

    if (table === mockedSchema.departureCities) {
      return mockState.departureCities.map((c) => ({ ...c }))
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
    let rawValues:
      | Record<string, unknown>
      | Array<Record<string, unknown>> = {}
    let upsertSet: Record<string, unknown> | null = null

    const chain = {
      values: (
        vals: Record<string, unknown> | Array<Record<string, unknown>>
      ) => {
        rawValues = vals
        return chain
      },
      onConflictDoNothing: () => chain,
      onConflictDoUpdate: (cfg: { set: Record<string, unknown> }) => {
        upsertSet = cfg.set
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
        const list = Array.isArray(rawValues) ? rawValues : [rawValues]
        const inserted: Array<Record<string, unknown>> = []

        for (const item of list) {
          if (table === mockedSchema.hotelAliases) {
            const aliasRow: MockHotelAliasRow = {
              id: nextUuid("a11a5000"),
              hotelId: String(item.hotelId ?? ""),
              city: item.city as "makkah" | "madinah",
              aliasName: String(item.aliasName ?? ""),
              normalizedAlias: String(item.normalizedAlias ?? ""),
            }
            const dup = mockState.hotelAliases.some(
              (existing) =>
                existing.city === aliasRow.city &&
                existing.normalizedAlias === aliasRow.normalizedAlias
            )
            if (!dup) {
              mockState.hotelAliases.push(aliasRow)
              mockState.insertedAliases.push(aliasRow as unknown as Record<string, unknown>)
            }
            inserted.push(aliasRow as unknown as Record<string, unknown>)
          } else if (table === mockedSchema.vendorSyncSettings) {
            const existingIdx = mockState.vendorSyncSettings.findIndex(
              (s) => s.id === String(item.id ?? "default")
            )
            const merged = {
              ...(existingIdx >= 0 ? mockState.vendorSyncSettings[existingIdx] : {}),
              ...item,
              ...(existingIdx >= 0 && upsertSet ? upsertSet : {}),
            } as MockVendorSyncSettingsRow
            if (existingIdx >= 0) {
              mockState.vendorSyncSettings[existingIdx] = merged
            } else {
              mockState.vendorSyncSettings.push(merged)
            }
            mockState.upsertedSettings.push(merged as unknown as Record<string, unknown>)
            inserted.push(merged as unknown as Record<string, unknown>)
          } else if (table === mockedSchema.umrahPackageOptions) {
            const pkgRow = {
              id: nextUuid("77000000"),
              ...item,
            } as unknown as MockPackageRow
            mockState.packages.push(pkgRow)
            mockState.insertedPackages.push(pkgRow as unknown as Record<string, unknown>)
            inserted.push(pkgRow as unknown as Record<string, unknown>)
          } else if (table === mockedSchema.umrahFlightGroups) {
            const depRow = {
              id: nextUuid("66000000"),
              ...item,
            } as unknown as MockDepartureRow
            mockState.departures.push(depRow)
            mockState.insertedDepartures.push(depRow as unknown as Record<string, unknown>)
            inserted.push(depRow as unknown as Record<string, unknown>)
          } else {
            inserted.push({ id: nextUuid("55000000"), ...item })
          }
        }
        return Promise.resolve(inserted).then(onfulfilled, onrejected)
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
        const { sqlText, params, strings } = inspectQuery(whereExpr)

        if (table === mockedSchema.applications) {
          const targetId = extractParamAfter(
            sqlText,
            params,
            /"applications"\."id" = \$(\d+)/
          )
          const hit = mockState.applications.find((a) => a.id === targetId)
          if (hit) {
            Object.assign(hit, updateValues)
            if ("packageOptionId" in updateValues) {
              hit.groupPackageId = updateValues.packageOptionId as string | null
            }
            if ("flightGroupId" in updateValues) {
              hit.groupDepartureId = updateValues.flightGroupId as string | null
            }
            mockState.updatedAppPayloads.push({ ...updateValues })
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }

        if (table === mockedSchema.umrahFlightGroups) {
          const targetId = extractParamAfter(
            sqlText,
            params,
            /"umrah_flight_groups"\."id" = \$(\d+)/
          )
          const hit = mockState.departures.find((d) => d.id === targetId)
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }

        if (table === mockedSchema.groupTickets) {
          const targetId = extractParamAfter(
            sqlText,
            params,
            /"group_tickets"\."id" = \$(\d+)/
          )
          const hit = mockState.tickets.find((t) => t.id === targetId)
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }

        if (table === mockedSchema.suppliers) {
          const targetId = extractParamAfter(
            sqlText,
            params,
            /"suppliers"\."id" = \$(\d+)/
          )
          const hit = mockState.suppliers.find((s) => s.id === targetId)
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }

        if (table === mockedSchema.hotels) {
          const targetId = extractParamAfter(
            sqlText,
            params,
            /"hotels"\."id" = \$(\d+)/
          )
          const hit = mockState.hotels.find((h) => h.id === targetId)
          if (hit) {
            Object.assign(hit, updateValues)
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }

        if (table === mockedSchema.umrahPackageOptions) {
          const targetId = extractParamAfter(
            sqlText,
            params,
            /"umrah_package_options"\."id" = \$(\d+)/
          )
          const hit = mockState.packages.find((p) => p.id === targetId)
          if (hit) {
            Object.assign(hit, updateValues)
            mockState.updatedPackagesPayloads.push({ id: hit.id, ...updateValues })
            return Promise.resolve([hit]).then(onfulfilled, onrejected)
          }
        }

        if (table === mockedSchema.umrahPackageStayLegs) {
          const targetHotelId = strings[0]
          const matched = mockState.packages.filter(
            (p) =>
              p.makkahHotelId === targetHotelId ||
              p.madinahHotelId === targetHotelId
          )
          for (const p of matched) {
            if (p.makkahHotelId === targetHotelId) {
              p.makkahHotelId = String(updateValues.hotelId ?? p.makkahHotelId)
              if (updateValues.hotelNameSnapshot) {
                p.makkahHotelNameSnapshot = String(updateValues.hotelNameSnapshot)
              }
            }
            if (p.madinahHotelId === targetHotelId) {
              p.madinahHotelId = String(updateValues.hotelId ?? p.madinahHotelId)
              if (updateValues.hotelNameSnapshot) {
                p.madinahHotelNameSnapshot = String(updateValues.hotelNameSnapshot)
              }
            }
            mockState.updatedPackagesPayloads.push({ id: p.id, ...updateValues })
          }
          return Promise.resolve(matched).then(onfulfilled, onrejected)
        }

        if (table === mockedSchema.applicationHotelStays) {
          const matched = mockState.applicationHotelStays.filter(
            (s) => s.hotelId === strings[0]
          )
          for (const s of matched) {
            Object.assign(s, updateValues)
          }
          return Promise.resolve(matched).then(onfulfilled, onrejected)
        }

        if (table === mockedSchema.hotelRateCards) {
          const matched = mockState.vendorCatalogRates.filter(
            (r) => r.hotelId === strings[0]
          )
          for (const r of matched) {
            Object.assign(r, updateValues)
          }
          return Promise.resolve(matched).then(onfulfilled, onrejected)
        }

        if (table === mockedSchema.hotelAliases) {
          const matched = mockState.hotelAliases.filter(
            (a) => a.hotelId === strings[0]
          )
          for (const a of matched) {
            Object.assign(a, updateValues)
          }
          return Promise.resolve(matched).then(onfulfilled, onrejected)
        }

        if (table === mockedSchema.vendorSyncItems && strings.length > 0) {
          const ids = new Set(strings)
          const matched = mockState.syncItems.filter((i) => ids.has(i.id))
          for (const i of matched) {
            Object.assign(i, updateValues)
          }
          return Promise.resolve(matched).then(onfulfilled, onrejected)
        }

        return Promise.resolve([]).then(onfulfilled, onrejected)
      },
    }
    return chain
  }

  function createDeleteChain(table: unknown) {
    return {
      where: async (expr: unknown) => {
        const { strings } = inspectQuery(expr)
        if (table === mockedSchema.hotels && strings[0]) {
          mockState.deletedHotelIds.push(strings[0])
          mockState.hotels = mockState.hotels.filter((h) => h.id !== strings[0])
        }
        return []
      },
    }
  }

  async function executeRawSql(sqlExpr: SQL): Promise<{ rows: unknown[] }> {
    const q = pgDialect.sqlToQuery(sqlExpr)
    mockState.executedSqls.push({ sql: q.sql, params: q.params })

    if (/FROM applications WHERE id = /i.test(q.sql)) {
      const id = String(q.params[0] ?? "")
      const app = mockState.applications.find((a) => a.id === id)
      if (!app) return { rows: [] }
      return {
        rows: [
          {
            id: app.id,
            reference_number: app.referenceNumber,
            customer_name: app.customerName,
            customer_email: app.customerEmail,
            source: app.source,
            status: app.status,
            bed_and_seat_count: app.bedAndSeatCount,
            adults: app.adults,
            children: app.children,
            children_without_bed: app.childrenWithoutBed,
            infants: app.infants,
            agreed_total_pkr: app.agreedTotalPkr,
            deposit_required_pkr: app.depositRequiredPkr,
            amount_paid_pkr: app.amountPaidPkr,
            payment_status: app.paymentStatus,
            supplier_id: app.supplierId,
            supplier_net_cost_pkr: app.supplierNetCostPkr,
            commission_pkr: app.commissionPkr,
            supplier_pnr: app.supplierPnr,
            customer_price_notes: app.customerPriceNotes,
            internal_admin_notes: app.internalAdminNotes,
            departure_city_id: app.departureCityId,
            package_option_id: app.groupPackageId,
            flight_group_id: app.groupDepartureId,
            group_ticket_id: app.groupTicketId,
            selected_room_type: app.selectedRoomType,
            selected_hotel_option_code: app.selectedHotelOptionCode,
            vendor_external_ref_snapshot: app.vendorExternalRefSnapshot,
            raw_option_ref_snapshot: app.rawOptionRefSnapshot,
            upstream_source_snapshot: app.upstreamSourceSnapshot,
            inquiry_snapshot_json: app.inquirySnapshotJson,
            ksa_arrival_date: app.ksaArrivalDate,
            ksa_departure_date: app.ksaDepartureDate,
            quote_sent_at: app.quoteSentAt,
            approved_at: app.approvedAt,
            voucher_token: app.voucherToken,
          },
        ],
      }
    }

    if (/FROM umrah_flight_groups WHERE id = /i.test(q.sql)) {
      const id = String(q.params[0] ?? "")
      const dep = mockState.departures.find((d) => d.id === id)
      if (!dep) return { rows: [] }
      return {
        rows: [
          {
            id: dep.id,
            departure_date: dep.departureDate,
            return_date: dep.returnDate,
            total_seats: dep.totalSeats,
            booked_seats: dep.bookedSeats,
            status: dep.status,
            vendor_external_ref: dep.vendorExternalRef,
            archived_at: null,
          },
        ],
      }
    }

    if (/FROM group_tickets WHERE id = /i.test(q.sql)) {
      const id = String(q.params[0] ?? "")
      const tkt = mockState.tickets.find((t) => t.id === id)
      if (!tkt) return { rows: [] }
      return {
        rows: [
          {
            id: tkt.id,
            is_active: tkt.isActive,
            outbound_date: tkt.outboundDate,
            return_date: tkt.returnDate,
            total_seats: tkt.totalSeats,
            booked_seats: tkt.bookedSeats,
            status: tkt.status,
            departure_city_id: tkt.departureCityId,
            supplier_id: tkt.supplierId,
            ticket_code: tkt.ticketCode,
            vendor_external_ref: tkt.vendorExternalRef,
            upstream_source: tkt.upstreamSource,
            net_adult_pkr: tkt.netAdultPkr,
            net_child_pkr: tkt.netChildPkr,
            net_infant_pkr: tkt.netInfantPkr,
          },
        ],
      }
    }

    return { rows: [] }
  }

  const dbClient = {
    select: (shape?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, shape),
    }),
    insert: (table: unknown) => createInsertChain(table),
    update: (table: unknown) => createUpdateChain(table),
    delete: (table: unknown) => createDeleteChain(table),
    execute: executeRawSql,
    query: {
      vendorSyncItems: {
        findMany: vi.fn(async () =>
          mockState.syncItems.map((item) => ({
            ...item,
            supplier: mockState.suppliers.find((s) => s.id === item.supplierId)!,
          }))
        ),
        findFirst: vi.fn(async () => {
          const item = mockState.syncItems[0]
          return item
            ? {
                ...item,
                supplier: mockState.suppliers.find(
                  (s) => s.id === item.supplierId
                )!,
              }
            : null
        }),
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

import { db } from "@/db"
import {
  reassignUnapprovedApplicationInventoryAction,
  saveDirectBookingPricingAction,
  swapApprovedApplicationInventoryAction,
  updateApplicationStatus,
  updateApplicationSupplierPnrAction,
} from "@/app/actions/quotes"
import {
  curateAndPublishStagedFlightGroupAction,
  toggleSupplierSyncFlagsAction,
  updateVendorSyncSettingsAction,
} from "@/app/actions/vendor-sync"
import { loadQuarantinedVendorSyncItemsPageAction } from "@/app/actions/studio-queries"
import { mergeHotelsAction, upsertHotel } from "@/app/actions/catalog"
import { ApplicationDossier } from "@/components/admin/applications/application-dossier"
import { ApplicationQuickDrawer } from "@/components/admin/applications/application-quick-drawer"
import { VendorSyncInboxClient } from "@/components/admin/studio/vendor-sync-inbox-client"
import { CatalogHubClient } from "@/components/admin/hubs/catalog-hub-client"

const SUPPLIER_A_ID = "11111111-1111-4111-8111-111111111111"
const SUPPLIER_B_ID = "22222222-2222-4222-8222-222222222222"
const CITY_LHE_ID = "33333333-3333-4333-8333-333333333333"
const CITY_ISB_ID = "44444444-4444-4444-8444-444444444444"
const PKG_A_ID = "55555555-5555-4555-8555-555555555555"
const PKG_B_ID = "66666666-6666-4666-8666-666666666666"
const DEP_A_ID = "77777777-7777-4777-8777-777777777777"
const DEP_B_ID = "88888888-8888-4888-8888-888888888888"
const TKT_A_ID = "99999999-9999-4999-8999-999999999999"
const TKT_B_ID = "abababab-abab-4bab-8bab-abababababab"
const APP_ID = "bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbcbc"
const HOTEL_SRC_ID = "cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd"
const HOTEL_TGT_ID = "dededede-dede-4ded-8ded-dededededede"
const SYNC_ITEM_MATRIX_ID = "efefefef-efef-4efe-8efe-efefefefefef"
const SYNC_ITEM_QUARANTINE_ID = "f0f0f0f0-f0f0-4f0f-8f0f-f0f0f0f0f0f0"

function futureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000)
  return d.toISOString().slice(0, 10)
}

function buildRichSnapshot(): InquirySnapshot {
  return {
    schemaVersion: 1,
    capturedAtIso: "2026-12-20T10:00:00.000Z",
    bookingKind: "group_package",
    vendor: {
      supplierId: SUPPLIER_A_ID,
      vendorKey: "saer",
      adapter: "saer_mcp",
      supplierTier: "reseller",
      vendorExternalRef: "SAER-EXT-9988",
      rawOptionRef: "RAW-OPT-ALPHA-3LEG",
      optionCode: "ART-OPT-AABBCCDD",
      upstreamSource: "ecrm",
      priceBasis: "b2b_net",
      commissionDeductionPkr: 15_000,
      markupMode: "fixed_pkr",
      markupValue: 20_000,
    },
    flight: {
      canonicalFlightKey: "SV-733|LHE-JED|2027-03-10",
      batchCode: "SAER-LHE-007",
      gatewayCode: "LHE",
      arrivalAirportCode: "JED",
      airlineIata: "SV",
      airlineName: "Saudia",
      outboundFlightNumber: "SV-733",
      outboundDate: futureDateIso(45),
      outboundTime: "04:15",
      returnFlightNumber: "SV-732",
      returnDate: futureDateIso(59),
      returnTime: "18:40",
      baggageAllowance: "2x23kg",
      mealIncluded: true,
      seatsRemainingAtInquiry: 12,
    },
    hotels: {
      stays: [
        {
          leg: 1,
          city: "makkah",
          hotelId: HOTEL_SRC_ID,
          name: "Pullman Zamzam Makkah",
          stars: 5,
          distanceMeters: 150,
          isShuttle: false,
          orSimilar: true,
          nights: 5,
        },
        {
          leg: 2,
          city: "madinah",
          hotelId: HOTEL_TGT_ID,
          name: "Anwar Al Madinah Movenpick",
          stars: 5,
          distanceMeters: 80,
          isShuttle: false,
          orSimilar: false,
          nights: 5,
        },
        {
          leg: 3,
          city: "makkah",
          hotelId: null,
          name: "Swissotel Al Maqam",
          stars: 5,
          distanceMeters: 120,
          isShuttle: false,
          orSimilar: true,
          nights: 4,
        },
      ],
      inclusions: {
        visa: true,
        transport: true,
        ziyarat: true,
        giftedInclusions: ["Zamzam 5L", "Umrah Kit"],
        hotelMealPlan: "breakfast",
      },
      roomOccupancyRule: 1,
    },
    pricing: {
      selectedRoomType: "quad",
      pax: {
        adults: 2,
        childrenWithBed: 1,
        childrenWithoutBed: 1,
        infants: 1,
      },
      unitRetailPkr: 310_000,
      unitNetPkr: 280_000,
      cwbRetailPkr: 150_000,
      cwbNetPkr: 130_000,
      infantRetailPkr: 65_000,
      infantNetPkr: 50_000,
      totalRetailPkr: 1_145_000,
      totalNetPkr: 1_020_000,
    },
    backupVendors: [
      {
        supplierId: SUPPLIER_B_ID,
        vendorKey: "upsky",
        supplierTier: "direct",
        vendorExternalRef: "UPSKY-BKP-77",
        rawOptionRef: "UPSKY-OPT-1",
        unitNetPkr: 270_000,
        unitRetailPkr: 295_000,
        seatsRemaining: 18,
      },
    ],
    swapHistory: [
      {
        swappedAtIso: "2026-12-20T12:00:00.000Z",
        swappedByUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        reason: "Initial re-check",
        previousSupplierId: SUPPLIER_A_ID,
        nextSupplierId: SUPPLIER_B_ID,
        previousOptionCode: "OPT-OLD",
        nextOptionCode: "OPT-NEW",
        previousNetPkr: 990_000,
        nextNetPkr: 1_020_000,
      },
    ],
  }
}

function seedBaseFixtures() {
  mockState.authRole = "super_admin"
  mockState.auditLogs = []
  mockState.executedSqls = []
  mockState.updatedAppPayloads = []
  mockState.deletedHotelIds = []
  mockState.insertedPackages = []
  mockState.insertedDepartures = []
  mockState.insertedAliases = []
  mockState.updatedPackagesPayloads = []
  mockState.upsertedSettings = []
  mockState.idSeq = 1

  mockState.suppliers = [
    {
      id: SUPPLIER_A_ID,
      name: "SAER Secret Wholesale",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      supplierTier: "reseller",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      autoPublishNewItems: true,
      isActive: true,
    },
    {
      id: SUPPLIER_B_ID,
      name: "UpSky Direct Consolidator",
      slug: "upsky",
      codePrefix: "UPS",
      vendorAdapter: "upsky_mcp",
      supplierTier: "direct",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 18_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 3_500,
      commissionDeductionPkr: 22_000,
      autoUpdatePublishedOnSync: false,
      autoPublishNewItems: false,
      isActive: false,
    },
  ]

  mockState.departureCities = [
    { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
    { id: CITY_ISB_ID, cityName: "Islamabad", airportCode: "ISB" },
  ]
  mockState.airlines = [
    { id: "12121212-1212-4121-8121-121212121212", name: "Saudia", iataCode: "SV" },
  ]

  mockState.packages = [
    {
      id: PKG_A_ID,
      slug: "saer-14d-umrah",
      title: "14 Days Saudia Umrah",
      tier: "gold",
      packageMode: "with_flight",
      isActive: true,
      isCuratedInStudio: true,
      supplierId: SUPPLIER_A_ID,
      vendorExternalRef: "SAER-EXT-9988",
      upstreamSource: "ecrm",
      makkahHotelId: HOTEL_SRC_ID,
      madinahHotelId: null,
      makkahHotelNameSnapshot: "Old Duplicate Makkah Hotel",
      madinahHotelNameSnapshot: "Madinah Target Hotel",
      multiHotelOptions: [],
      sharingPricePkr: 290_000,
      quintPricePkr: 300_000,
      quadPricePkr: 310_000,
      triplePricePkr: 330_000,
      doublePricePkr: 370_000,
      netSharingPkr: 270_000,
      netQuintPkr: 280_000,
      netQuadPkr: 295_000, // increased from 280_000 snapshot
      netTriplePkr: 310_000,
      netDoublePkr: 350_000,
      netChildWithoutBedPkr: 130_000,
      netInfantPkr: 50_000,
    },
    {
      id: PKG_B_ID,
      slug: "upsky-14d-umrah",
      title: "14 Days UpSky Direct Umrah",
      tier: "gold",
      packageMode: "with_flight",
      isActive: true,
      isCuratedInStudio: true,
      supplierId: SUPPLIER_B_ID,
      vendorExternalRef: "UPSKY-BKP-77",
      upstreamSource: null,
      makkahHotelId: null,
      madinahHotelId: HOTEL_SRC_ID,
      makkahHotelNameSnapshot: "Makkah Grand",
      madinahHotelNameSnapshot: "Old Duplicate Makkah Hotel",
      multiHotelOptions: [],
      sharingPricePkr: 285_000,
      quintPricePkr: 292_000,
      quadPricePkr: 298_000,
      triplePricePkr: 318_000,
      doublePricePkr: 358_000,
      netSharingPkr: 260_000,
      netQuintPkr: 268_000,
      netQuadPkr: 275_000,
      netTriplePkr: 295_000,
      netDoublePkr: 335_000,
      netChildWithoutBedPkr: 120_000,
      netInfantPkr: 45_000,
    },
  ]

  mockState.departures = [
    {
      id: DEP_A_ID,
      packageId: PKG_A_ID,
      batchCode: "SAER-LHE-007",
      departureCityId: CITY_LHE_ID,
      departureDate: futureDateIso(45),
      returnDate: futureDateIso(59),
      totalSeats: 20,
      bookedSeats: 8,
      vendorReportedSeats: 12,
      status: "open",
      closedReason: null,
      canonicalFlightKey: "SV-733|LHE-JED|2027-03-10",
      vendorExternalRef: "SAER-EXT-9988",
      sharingPriceOverridePkr: null,
      quintPriceOverridePkr: null,
      quadPriceOverridePkr: null,
      triplePriceOverridePkr: null,
      doublePriceOverridePkr: null,
    },
    {
      id: DEP_B_ID,
      packageId: PKG_B_ID,
      batchCode: "ART-ISB-012",
      departureCityId: CITY_ISB_ID,
      departureDate: futureDateIso(50),
      returnDate: futureDateIso(64),
      totalSeats: 30,
      bookedSeats: 5,
      vendorReportedSeats: 25,
      status: "open",
      closedReason: null,
      canonicalFlightKey: "SV-733|LHE-JED|2027-03-10",
      vendorExternalRef: "UPSKY-BKP-77",
      sharingPriceOverridePkr: null,
      quintPriceOverridePkr: null,
      quadPriceOverridePkr: null,
      triplePriceOverridePkr: null,
      doublePriceOverridePkr: null,
    },
  ]

  mockState.tickets = [
    {
      id: TKT_A_ID,
      slug: "tkt-saer-lhe",
      ticketCode: "ART-TK-AAA1",
      isActive: true,
      outboundDate: futureDateIso(30),
      returnDate: futureDateIso(44),
      totalSeats: 20,
      bookedSeats: 4,
      status: "open",
      departureCityId: CITY_LHE_ID,
      supplierId: SUPPLIER_A_ID,
      vendorExternalRef: "SAER-TKT-01",
      upstreamSource: "ecrm",
      canonicalTicketKey: "SV-733|LHE-JED|2027-02-01",
      adultPricePkr: 175_000,
      netAdultPkr: 170_000,
      netChildPkr: 165_000,
      netInfantPkr: 40_000,
    },
    {
      id: TKT_B_ID,
      slug: "tkt-upsky-isb",
      ticketCode: "ART-TK-BBB2",
      isActive: true,
      outboundDate: futureDateIso(35),
      returnDate: futureDateIso(50),
      totalSeats: 25,
      bookedSeats: 2,
      status: "open",
      departureCityId: CITY_ISB_ID,
      supplierId: SUPPLIER_B_ID,
      vendorExternalRef: "UPSKY-TKT-02",
      upstreamSource: null,
      canonicalTicketKey: "SV-733|LHE-JED|2027-02-01",
      adultPricePkr: 168_000,
      netAdultPkr: 160_000,
      netChildPkr: 155_000,
      netInfantPkr: 35_000,
    },
  ]

  mockState.applications = [
    {
      id: APP_ID,
      referenceNumber: "AR-2026-0067",
      customerName: "Tariq Mahmood",
      customerEmail: "tariq@example.com",
      source: "group_booking",
      status: "quoted",
      adults: 2,
      children: 2,
      childrenWithoutBed: 1,
      infants: 1,
      bedAndSeatCount: 4,
      agreedTotalPkr: 1_145_000,
      depositRequiredPkr: 300_000,
      amountPaidPkr: 0,
      paymentStatus: "unpaid",
      supplierId: SUPPLIER_A_ID,
      supplierNetCostPkr: 1_020_000,
      commissionPkr: 125_000,
      supplierPnr: "PNR7788",
      customerPriceNotes: null,
      internalAdminNotes: "Top secret wholesale note",
      departureCityId: CITY_LHE_ID,
      groupPackageId: PKG_A_ID,
      groupDepartureId: DEP_A_ID,
      groupTicketId: null,
      selectedRoomType: "quad",
      selectedHotelOptionCode: "ART-OPT-AABBCCDD",
      vendorExternalRefSnapshot: "SAER-EXT-9988",
      rawOptionRefSnapshot: "RAW-OPT-ALPHA-3LEG",
      upstreamSourceSnapshot: "ecrm",
      inquirySnapshotJson: buildRichSnapshot(),
      ksaArrivalDate: futureDateIso(45),
      ksaDepartureDate: futureDateIso(59),
      quoteSentAt: new Date("2026-12-20T10:30:00.000Z"),
      approvedAt: null,
      voucherToken: null,
    },
  ]

  mockState.hotels = [
    {
      id: HOTEL_SRC_ID,
      name: "Old Duplicate Makkah Hotel",
      city: "makkah",
      canonicalKey: "old-duplicate-makkah",
      starRating: 4,
      distanceMeters: 400,
      distanceLabel: "400 m Walking",
      accessType: "walking",
      googleMapsUrl: null,
      latitude: null,
      longitude: null,
      isVerified: false,
      imageUrl: "/images/hotels/src.jpg",
      galleryUrls: ["/images/hotels/src-2.jpg"],
      amenities: ["WiFi"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"],
      offersDining: true,
      availableMealPlans: ["room_only", "breakfast"],
      breakfastPriceSarPerPax: 25,
      lunchPriceSarPerPax: 35,
      dinnerPriceSarPerPax: 35,
      fullBoardPriceSarPerPax: 85,
      sharingPriceSar: 45,
      roomPriceSar: 180,
      quadPriceSar: 180,
      triplePriceSar: 150,
      doublePriceSar: 120,
      validFrom: null,
      validUntil: null,
      locationNotes: null,
      isFeatured: false,
      isActive: true,
      sortOrder: 1,
    },
    {
      id: HOTEL_TGT_ID,
      name: "Pullman Zamzam Makkah",
      city: "makkah",
      canonicalKey: "pullman-zamzam",
      starRating: 5,
      distanceMeters: 150,
      distanceLabel: "150 m Walking",
      accessType: "walking",
      googleMapsUrl: "https://maps.google.com/maps?cid=12345",
      latitude: 21.419,
      longitude: 39.825,
      isVerified: false,
      imageUrl: "/images/hotels/tgt.jpg",
      galleryUrls: [],
      amenities: ["WiFi", "Haram View"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"],
      offersDining: true,
      availableMealPlans: ["room_only", "breakfast"],
      breakfastPriceSarPerPax: 40,
      lunchPriceSarPerPax: 50,
      dinnerPriceSarPerPax: 50,
      fullBoardPriceSarPerPax: 120,
      sharingPriceSar: 90,
      roomPriceSar: 360,
      quadPriceSar: 360,
      triplePriceSar: 300,
      doublePriceSar: 250,
      validFrom: null,
      validUntil: null,
      locationNotes: null,
      isFeatured: true,
      isActive: true,
      sortOrder: 0,
    },
  ]

  mockState.hotelAliases = [
    {
      id: "10101010-1010-4101-8101-101010101010",
      hotelId: HOTEL_SRC_ID,
      city: "makkah",
      aliasName: "Dup Legacy Alias",
      normalizedAlias: "dup-legacy-alias",
    },
  ]
  mockState.applicationHotelStays = [{ id: "stay-1", hotelId: HOTEL_SRC_ID }]
  mockState.vendorCatalogRates = [{ id: "vcr-1", hotelId: HOTEL_SRC_ID }]
  mockState.vendorSyncSettings = []
  mockState.syncItems = []
}

beforeEach(() => {
  seedBaseFixtures()
  vi.clearAllMocks()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("Spec 0067 AC-1: Tier-0 snapshot sanitization, drift evaluator & SSR T-061 redaction", () => {
  it("sanitizeInquirySnapshotForStaff strips vendor, backupVendors, net costs, and masks batchCode while preserving 3-leg stays + orSimilar + swapCount", () => {
    const raw = buildRichSnapshot()
    const safe = sanitizeInquirySnapshotForStaff(raw)
    expect(safe).not.toBeNull()

    const serialized = JSON.stringify(safe)
    expect(serialized).not.toContain("saer_mcp")
    expect(serialized).not.toContain("SAER-EXT-9988")
    expect(serialized).not.toContain("RAW-OPT-ALPHA-3LEG")
    expect(serialized).not.toContain("ecrm")
    expect(serialized).not.toContain("UPSKY-BKP-77")
    expect(serialized).not.toContain("backupVendors")
    expect(serialized).not.toContain("unitNetPkr")
    expect(serialized).not.toContain("totalNetPkr")
    expect(serialized).not.toContain("cwbNetPkr")
    expect(serialized).not.toContain("infantNetPkr")
    expect(serialized).not.toContain("swapHistory")
    expect(serialized).not.toContain("1020000")
    expect(serialized).not.toContain("270000")

    expect(safe!.flight?.batchCode).toBe("ART-LHE-007")
    expect(safe!.hotels?.stayLegs).toHaveLength(3)
    expect(safe!.hotels?.stayLegs[0]?.city).toBe("makkah")
    expect(safe!.hotels?.stayLegs[0]?.orSimilar).toBe(true)
    expect(safe!.hotels?.stayLegs[1]?.city).toBe("madinah")
    expect(safe!.hotels?.stayLegs[1]?.orSimilar).toBe(false)
    expect(safe!.hotels?.stayLegs[2]?.city).toBe("makkah")
    expect(safe!.hotels?.stayLegs[2]?.hotelName).toBe("Swissotel Al Maqam")
    expect(safe!.hotels?.stayLegs[2]?.orSimilar).toBe(true)
    expect(safe!.pricing.selectedRoomType).toBe("quad")
    expect(safe!.pricing.totalRetailPkr).toBe(1_145_000)
    expect(safe!.swapCount).toBe(1)
  })

  it("evaluateApplicationVendorDriftPure flags NET_COST_INCREASED, OPTION_REMOVED_UPSTREAM, DEPARTURE_CLOSED_OR_INACTIVE, TICKET_CLOSED_OR_INACTIVE, SEATS_INSUFFICIENT and sorts backupVendors Direct-first then lowest net", () => {
    const unsortedBackups: LiveBackupVendorOffer[] = [
      {
        supplierId: SUPPLIER_A_ID,
        supplierName: "Reseller Low",
        vendorKey: "res-low",
        supplierTier: "reseller",
        kind: "group_package",
        packageId: PKG_A_ID,
        departureId: DEP_A_ID,
        ticketId: null,
        optionCode: null,
        vendorExternalRef: "R-1",
        rawOptionRef: null,
        unitNetPkr: 210_000,
        unitRetailPkr: 230_000,
        totalNetPkr: 630_000,
        seatsRemaining: 10,
        departureDate: "2027-03-10",
        source: "live_db",
      },
      {
        supplierId: SUPPLIER_B_ID,
        supplierName: "Direct High",
        vendorKey: "dir-high",
        supplierTier: "direct",
        kind: "group_package",
        packageId: PKG_B_ID,
        departureId: DEP_B_ID,
        ticketId: null,
        optionCode: null,
        vendorExternalRef: "D-2",
        rawOptionRef: null,
        unitNetPkr: 260_000,
        unitRetailPkr: 280_000,
        totalNetPkr: 780_000,
        seatsRemaining: 20,
        departureDate: "2027-03-12",
        source: "live_db",
      },
      {
        supplierId: "33333333-0000-4000-8000-000000000001",
        supplierName: "Direct Best",
        vendorKey: "dir-best",
        supplierTier: "direct",
        kind: "group_package",
        packageId: PKG_B_ID,
        departureId: DEP_B_ID,
        ticketId: null,
        optionCode: null,
        vendorExternalRef: "D-1",
        rawOptionRef: null,
        unitNetPkr: 240_000,
        unitRetailPkr: 260_000,
        totalNetPkr: 720_000,
        seatsRemaining: 15,
        departureDate: "2027-03-12",
        source: "live_db",
      },
    ]

    const pkgReport = evaluateApplicationVendorDriftPure({
      bookingKind: "group_package",
      seatsRequired: 4,
      pax: { adults: 2, childrenWithBed: 1, childrenWithoutBed: 1, infants: 1 },
      selectedRoomType: "quad",
      snapshotTotalNetPkr: 1_000_000,
      selectedOptionRef: "RAW-OPT-MISSING",
      vendorExternalRefSnapshot: "SAER-EXT-9988",
      packageState: {
        id: PKG_A_ID,
        isActive: true,
        liveOptionMatched: false,
        liveOptionRemovedUpstream: true,
        liveUnitNetPkr: 300_000,
        liveCwbNetPkr: 140_000,
        liveInfantNetPkr: 50_000,
      },
      departureState: {
        id: DEP_A_ID,
        status: "closed",
        departureDate: "2027-03-10",
        totalSeats: 10,
        bookedSeats: 8,
      },
      backupVendors: unsortedBackups,
      todayPktIso: "2026-12-22",
    })

    const pkgCodes = pkgReport.issues.map((i) => i.code)
    expect(pkgCodes).toContain("NET_COST_INCREASED")
    expect(pkgCodes).toContain("OPTION_REMOVED_UPSTREAM")
    expect(pkgCodes).toContain("DEPARTURE_CLOSED_OR_INACTIVE")
    expect(pkgCodes).toContain("SEATS_INSUFFICIENT")
    expect(pkgReport.requiresConfirmation).toBe(true)
    expect(pkgReport.severity).toBe("blocking")
    expect(pkgReport.backupVendors.map((b) => b.supplierName)).toEqual([
      "Direct Best",
      "Direct High",
      "Reseller Low",
    ])

    const ticketReport = evaluateApplicationVendorDriftPure({
      bookingKind: "group_ticket",
      seatsRequired: 5,
      pax: { adults: 3, childrenWithBed: 2, childrenWithoutBed: 0, infants: 0 },
      snapshotTotalNetPkr: 700_000,
      ticketState: {
        id: TKT_A_ID,
        isActive: false,
        status: "closed",
        outboundDate: "2027-04-01",
        totalSeats: 10,
        bookedSeats: 7,
        liveAdultNetPkr: 150_000,
        liveChildNetPkr: 140_000,
        liveInfantNetPkr: 30_000,
      },
      todayPktIso: "2026-12-22",
    })

    const tktCodes = ticketReport.issues.map((i) => i.code)
    expect(tktCodes).toContain("TICKET_CLOSED_OR_INACTIVE")
    expect(tktCodes).toContain("SEATS_INSUFFICIENT")
    expect(tktCodes).toContain("NET_COST_INCREASED")
    expect(ticketReport.requiresConfirmation).toBe(true)
  })

  it("renders ApplicationDossier SSR cleanly with strict T-061 redaction for staff vs full traceability for super_admin", () => {
    const richSnap = buildRichSnapshot()
    const staffSafe = sanitizeInquirySnapshotForStaff(richSnap)!
    const driftReport: ApplicationVendorDriftReport = {
      hasDrift: true,
      requiresConfirmation: true,
      severity: "warning",
      issues: [
        {
          code: "NET_COST_INCREASED",
          severity: "warning",
          message: "Live vendor net increased by PKR 45,000.",
          snapshotValue: 1_020_000,
          liveValue: 1_065_000,
        },
      ],
      snapshotTotalNetPkr: 1_020_000,
      liveTotalNetPkr: 1_065_000,
      netDeltaPkr: 45_000,
      liveStatus: "open",
      liveSeatsRemaining: 12,
      evaluatedAtIso: "2026-12-22T06:00:00.000Z",
      backupVendors: [
        {
          supplierId: SUPPLIER_B_ID,
          supplierName: "UpSky Direct Consolidator",
          vendorKey: "upsky",
          supplierTier: "direct",
          kind: "group_package",
          packageId: PKG_B_ID,
          departureId: DEP_B_ID,
          ticketId: null,
          optionCode: null,
          vendorExternalRef: "UPSKY-BKP-77",
          rawOptionRef: null,
          unitNetPkr: 270_000,
          unitRetailPkr: 295_000,
          totalNetPkr: 810_000,
          seatsRemaining: 25,
          departureDate: futureDateIso(50),
          source: "live_db",
        },
      ],
    }

    const baseAppProps = {
      id: APP_ID,
      referenceNumber: "AR-2026-0067",
      source: "group_booking" as const,
      status: "quoted" as const,
      presetMode: "group",
      customerName: "Tariq Mahmood",
      customerPhone: "+923001234567",
      customerWhatsapp: "+923001234567",
      customerCity: "Lahore",
      selectedRoomType: "quad",
      selectedHotelOptionCode: "ART-OPT-AABBCCDD",
      adults: 2,
      children: 2,
      infants: 1,
      totalPassportCount: 5,
      bedAndSeatCount: 4,
      includeVisa: true,
      includeFlights: true,
      includeHotels: true,
      includeTransport: true,
      includeZiyarat: true,
      ksaArrivalDate: futureDateIso(45),
      ksaDepartureDate: futureDateIso(59),
      totalKsaDays: 14,
      createdAt: new Date("2026-12-20T10:00:00.000Z"),
      groupPackage: {
        id: PKG_A_ID,
        title: "14 Days Saudia Umrah",
        tier: "gold",
        makkahNights: 9,
        madinahNights: 5,
        priceBasis: "b2b_net",
        // Leave prices unset/0 to verify zero hardcoded fallbacks render
        sharingPricePkr: 0,
        quintPricePkr: 0,
        quadPricePkr: 0,
        triplePricePkr: 0,
        doublePricePkr: 0,
        makkahHotel: { name: "Catalog Option #1 Hotel" },
        madinahHotel: { name: "Catalog Option #1 Madinah" },
        airline: { name: "Saudia", iataCode: "SV" },
      },
      groupDeparture: {
        id: DEP_A_ID,
        batchCode: "ART-LHE-007",
        departureDate: futureDateIso(45),
        returnDate: futureDateIso(59),
        totalSeats: 20,
        bookedSeats: 8,
        status: "open",
      },
      hotelStays: [],
      transportSegments: [],
    }

    const staffHtml = renderToStaticMarkup(
      React.createElement(ApplicationDossier, {
        application: baseAppProps,
        isSuperAdmin: false,
        staffInquirySnapshot: staffSafe,
        superAdminInquirySnapshot: richSnap,
        driftReport,
        inventoryCandidates: [],
      })
    )

    // Tier-0 booked hotels (all 3 legs + or similar badges), room tier, pax, retail price
    expect(staffHtml).toContain("Booked Itinerary Snapshot (Tier-0)")
    expect(staffHtml).toContain("Pullman Zamzam Makkah")
    expect(staffHtml).toContain("Anwar Al Madinah Movenpick")
    expect(staffHtml).toContain("Swissotel Al Maqam")
    expect(staffHtml).toContain("Leg 1:")
    expect(staffHtml).toContain("Leg 2:")
    expect(staffHtml).toContain("Leg 3:")
    expect(staffHtml).toContain("or similar")
    expect(staffHtml).toContain("quad Room")
    expect(staffHtml).toContain("Child w/ Bed")
    expect(staffHtml).toContain("Child w/o Bed")
    expect(staffHtml).toContain("1,145,000")

    // Zero hardcoded fallback prices
    expect(staffHtml).not.toContain("258,299")
    expect(staffHtml).not.toContain("258299")
    expect(staffHtml).not.toContain("275,000")
    expect(staffHtml).not.toContain("295,000")
    expect(staffHtml).not.toContain("325,000")

    // Strict T-061 staff redaction
    expect(staffHtml).not.toContain("SAER Secret Wholesale")
    expect(staffHtml).not.toContain("UpSky Direct Consolidator")
    expect(staffHtml).not.toContain("SAER-EXT-9988")
    expect(staffHtml).not.toContain("RAW-OPT-ALPHA-3LEG")
    expect(staffHtml).not.toContain("ecrm")
    expect(staffHtml).not.toContain("PNR7788")
    expect(staffHtml).not.toContain("Live Vendor Drift Alert")
    expect(staffHtml).not.toContain("Backup Vendors")
    expect(staffHtml).not.toContain("1,020,000")
    expect(staffHtml).not.toContain("1,065,000")
    expect(staffHtml).not.toContain("+PKR 45,000")

    const superHtml = renderToStaticMarkup(
      React.createElement(ApplicationDossier, {
        application: {
          ...baseAppProps,
          vendorExternalRefSnapshot: "SAER-EXT-9988",
          rawOptionRefSnapshot: "RAW-OPT-ALPHA-3LEG",
          upstreamSourceSnapshot: "ecrm",
          supplierPnr: "PNR7788",
          supplier: {
            id: SUPPLIER_A_ID,
            name: "SAER Secret Wholesale",
            codePrefix: "SAR",
            supplierTier: "reseller",
            vendorAdapter: "saer_mcp",
          },
        },
        isSuperAdmin: true,
        staffInquirySnapshot: staffSafe,
        superAdminInquirySnapshot: richSnap,
        driftReport,
        inventoryCandidates: [],
      })
    )

    expect(superHtml).toContain("SAER-EXT-9988")
    expect(superHtml).toContain("RAW-OPT-ALPHA-3LEG")
    expect(superHtml).toContain("ecrm")
    expect(superHtml).toContain("PNR7788")
    expect(superHtml).toContain("Live Vendor Drift Alert")
    expect(superHtml).toContain("Backup Vendors (1)")
    expect(superHtml).toContain("Reassign Inventory")
    expect(superHtml).toContain("+PKR 45,000")
  })

  it("renders ApplicationQuickDrawer showing bookedHotelsSummary / bookedRoomType and masking supplier for staff", () => {
    const baseDrawerApp = {
      id: APP_ID,
      referenceNumber: "AR-2026-0067",
      source: "group_booking" as const,
      status: "quoted" as const,
      customerName: "Tariq Mahmood",
      customerPhone: "+923001234567",
      customerCity: "Lahore",
      adults: 2,
      children: 2,
      infants: 1,
      agreedTotalPkr: 1_145_000,
      amountPaidPkr: 0,
      paymentStatus: "unpaid",
      createdAt: "2026-12-20T10:00:00.000Z",
      bookedHotelsSummary: "Pullman Zamzam / Anwar Al Madinah",
      bookedRoomType: "quad",
      supplierName: "SAER Secret Wholesale",
      vendorAdapter: "saer_mcp",
    }

    const staffHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        application: baseDrawerApp,
        open: true,
        onOpenChange: () => undefined,
        isSuperAdmin: false,
      })
    )
    expect(staffHtml).toContain("Pullman Zamzam / Anwar Al Madinah")
    expect(staffHtml).toContain("quad Room")
    expect(staffHtml).not.toContain("SAER Secret Wholesale")
    expect(staffHtml).not.toContain("saer")

    const superHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        application: baseDrawerApp,
        open: true,
        onOpenChange: () => undefined,
        isSuperAdmin: true,
      })
    )
    expect(superHtml).toContain("Pullman Zamzam / Anwar Al Madinah")
    expect(superHtml).toContain("SAER Secret Wholesale")
  })
})

describe("Spec 0067 AC-2: Drift approval gate, supplier PNR, pre-approval reassign & complete approved swap", () => {
  it("blocks approval when live drift requires confirmation across both saveDirectBookingPricingAction and updateApplicationStatus, redacting drift for staff", async () => {
    // Super Admin without confirmVendorDrift -> blocked with structured drift
    mockState.authRole = "super_admin"
    const resPricingBlocked = await saveDirectBookingPricingAction({
      applicationId: APP_ID,
      agreedTotalPkr: 1_145_000,
      depositRequiredPkr: 300_000,
      supplierId: SUPPLIER_A_ID,
      supplierNetCostPkr: 1_020_000,
      targetStatus: "approved",
    })
    expect(resPricingBlocked.success).toBe(false)
    if (!resPricingBlocked.success) {
      expect(resPricingBlocked.code).toBe("VENDOR_DRIFT_CONFIRMATION_REQUIRED")
      expect("drift" in resPricingBlocked && resPricingBlocked.drift).toBeTruthy()
      if ("drift" in resPricingBlocked && resPricingBlocked.drift) {
        expect(resPricingBlocked.drift.requiresConfirmation).toBe(true)
        expect(
          resPricingBlocked.drift.issues.some((i) => i.code === "NET_COST_INCREASED")
        ).toBe(true)
      }
    }

    const resStatusBlocked = await updateApplicationStatus({
      applicationId: APP_ID,
      status: "approved",
    })
    expect(resStatusBlocked.success).toBe(false)
    if (!resStatusBlocked.success) {
      expect(resStatusBlocked.code).toBe("VENDOR_DRIFT_CONFIRMATION_REQUIRED")
      expect("drift" in resStatusBlocked && resStatusBlocked.drift).toBeTruthy()
    }

    // Staff EVEN WITH confirmVendorDrift: true -> blocked with drift: undefined (T-061)
    mockState.authRole = "staff"
    const resStaffPricing = await saveDirectBookingPricingAction({
      applicationId: APP_ID,
      agreedTotalPkr: 1_145_000,
      depositRequiredPkr: 300_000,
      targetStatus: "approved",
      confirmVendorDrift: true,
    })
    expect(resStaffPricing.success).toBe(false)
    if (!resStaffPricing.success) {
      expect(resStaffPricing.code).toBe("VENDOR_DRIFT_CONFIRMATION_REQUIRED")
      expect("drift" in resStaffPricing ? resStaffPricing.drift : undefined).toBeUndefined()
    }

    const resStaffStatus = await updateApplicationStatus({
      applicationId: APP_ID,
      status: "approved",
      confirmVendorDrift: true,
    })
    expect(resStaffStatus.success).toBe(false)
    if (!resStaffStatus.success) {
      expect(resStaffStatus.code).toBe("VENDOR_DRIFT_CONFIRMATION_REQUIRED")
      expect("drift" in resStaffStatus ? resStaffStatus.drift : undefined).toBeUndefined()
    }

    // Super Admin WITH confirmVendorDrift: true -> succeeds & logs confirmation in audit_logs
    mockState.authRole = "super_admin"
    const resApproved = await saveDirectBookingPricingAction({
      applicationId: APP_ID,
      agreedTotalPkr: 1_145_000,
      depositRequiredPkr: 300_000,
      supplierId: SUPPLIER_A_ID,
      supplierNetCostPkr: 1_020_000,
      targetStatus: "approved",
      confirmVendorDrift: true,
    })
    expect(resApproved.success).toBe(true)
    const auditEntry = mockState.auditLogs.find(
      (log) => log.action === "application.pricing.save"
    )
    expect(auditEntry).toBeDefined()
    expect((auditEntry!.after as Record<string, unknown>).confirmVendorDrift).toBe(true)
  })

  it("updateApplicationSupplierPnrAction enforces super_admin and audits PNR updates", async () => {
    mockState.authRole = "staff"
    await expect(
      updateApplicationSupplierPnrAction({
        applicationId: APP_ID,
        supplierPnr: "NEW999",
      })
    ).rejects.toThrow(/Forbidden/i)

    mockState.authRole = "super_admin"
    const res = await updateApplicationSupplierPnrAction({
      applicationId: APP_ID,
      supplierPnr: "SV-CONF-88",
    })
    expect(res.success).toBe(true)
    expect(mockState.applications[0]!.supplierPnr).toBe("SV-CONF-88")
    expect(
      mockState.auditLogs.some((l) => l.action === "application.supplier_pnr.updated")
    ).toBe(true)
  })

  it("reassignUnapprovedApplicationInventoryAction reassigns quoted booking, blocks approved status, and forbids cross-supplier staff reassign", async () => {
    // Staff attempting cross-supplier reassignment (Supplier A -> Supplier B) -> FORBIDDEN
    mockState.authRole = "staff"
    const crossSupplierRes = await reassignUnapprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: DEP_B_ID,
      reason: "Staff tried switching supplier",
    })
    expect(crossSupplierRes.success).toBe(false)
    if (!crossSupplierRes.success) {
      expect(crossSupplierRes.code).toBe("FORBIDDEN")
    }

    // Super Admin succeeds on quoted booking
    mockState.authRole = "super_admin"
    mockState.packages[1]!.optionCode = "OPT-BACKUP-1"
    const reassignRes = await reassignUnapprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: DEP_B_ID,
      targetOptionCode: "OPT-BACKUP-1",
      updatedAgreedTotalPkr: 1_200_000,
      reason: "Switched to Direct consolidator batch",
    })
    expect(reassignRes.success).toBe(true)
    const app = mockState.applications[0]!
    expect(app.groupDepartureId).toBe(DEP_B_ID)
    expect(app.groupPackageId).toBe(PKG_B_ID)
    expect(app.supplierId).toBe(SUPPLIER_B_ID)
    expect(app.departureCityId).toBe(CITY_ISB_ID)
    expect(app.selectedHotelOptionCode).toBe("OPT-BACKUP-1")
    expect(app.vendorExternalRefSnapshot).toBe("UPSKY-BKP-77")
    expect(app.ksaArrivalDate).toBe(mockState.departures[1]!.departureDate)
    expect(app.ksaDepartureDate).toBe(mockState.departures[1]!.returnDate)
    // 3 * 275_000 (adults+cwb) + 1 * 120_000 (cnb) + 1 * 45_000 (infant) = 990_000
    expect(app.supplierNetCostPkr).toBe(990_000)
    expect(app.commissionPkr).toBe(210_000)
    const snap = app.inquirySnapshotJson as InquirySnapshot
    expect(snap.swapHistory).toHaveLength(2)
    expect(snap.swapHistory[1]?.nextSupplierId).toBe(SUPPLIER_B_ID)
    expect(snap.swapHistory[1]?.nextDepartureId).toBe(DEP_B_ID)

    // Rejects approved status
    app.status = "approved"
    const approvedRejectRes = await reassignUnapprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: DEP_A_ID,
    })
    expect(approvedRejectRes.success).toBe(false)
    if (!approvedRejectRes.success) {
      expect(approvedRejectRes.code).toBe("INVALID_STATUS_FOR_REASSIGN")
    }
  })

  it("swapApprovedApplicationInventoryAction atomically updates seats, supplier, net, commission, refs, dates, and swapHistory[] for both departure and ticket swaps", async () => {
    // 1. Departure swap
    const app = mockState.applications[0]!
    app.status = "approved"
    mockState.authRole = "super_admin"

    mockState.packages[1]!.optionCode = "OPT-SWAP-DEP"
    const depSwap = await swapApprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: DEP_B_ID,
      targetOptionCode: "OPT-SWAP-DEP",
      updatedAgreedTotalPkr: 1_190_000,
      reason: "Batch A closed; swapped to Batch B",
    })
    expect(depSwap.success).toBe(true)
    expect(mockState.departures[0]!.bookedSeats).toBe(4) // 8 - 4
    expect(mockState.departures[1]!.bookedSeats).toBe(9) // 5 + 4
    expect(app.supplierId).toBe(SUPPLIER_B_ID)
    expect(app.departureCityId).toBe(CITY_ISB_ID)
    expect(app.vendorExternalRefSnapshot).toBe("UPSKY-BKP-77")
    expect(app.selectedHotelOptionCode).toBe("OPT-SWAP-DEP")
    expect(app.supplierNetCostPkr).toBe(990_000)
    expect(app.commissionPkr).toBe(200_000)
    expect((app.inquirySnapshotJson as InquirySnapshot).swapHistory).toHaveLength(2)

    // Verify deterministic UUID-sorted locking order for umrah_flight_groups
    const depLocks = mockState.executedSqls
      .filter((s) => /FROM umrah_flight_groups WHERE id = /i.test(s.sql))
      .map((s) => String(s.params[0]))
    expect(depLocks).toEqual([DEP_A_ID, DEP_B_ID].sort())

    // 2. Ticket swap
    mockState.executedSqls = []
    app.source = "group_ticket"
    app.groupDepartureId = null
    app.groupPackageId = null
    app.groupTicketId = TKT_A_ID
    app.supplierId = SUPPLIER_A_ID
    app.departureCityId = CITY_LHE_ID
    app.adults = 2
    app.children = 1
    app.childrenWithoutBed = 0
    app.infants = 1
    app.bedAndSeatCount = 3
    app.agreedTotalPkr = 550_000
    app.supplierNetCostPkr = 545_000

    const tktSwap = await swapApprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetTicketId: TKT_B_ID,
      reason: "Swapped to better flight schedule",
    })
    expect(tktSwap.success).toBe(true)
    expect(mockState.tickets[0]!.bookedSeats).toBe(1) // 4 - 3
    expect(mockState.tickets[1]!.bookedSeats).toBe(5) // 2 + 3
    expect(app.supplierId).toBe(SUPPLIER_B_ID)
    expect(app.departureCityId).toBe(CITY_ISB_ID)
    expect(app.ksaArrivalDate).toBe(mockState.tickets[1]!.outboundDate)
    expect(app.ksaDepartureDate).toBe(mockState.tickets[1]!.returnDate)
    expect(app.vendorExternalRefSnapshot).toBe("UPSKY-TKT-02")
    // 2*160_000 + 1*155_000 + 1*35_000 = 510_000
    expect(app.supplierNetCostPkr).toBe(510_000)
    expect(app.commissionPkr).toBe(40_000)
    expect((app.inquirySnapshotJson as InquirySnapshot).swapHistory).toHaveLength(3)

    const tktLocks = mockState.executedSqls
      .filter((s) => /FROM group_tickets WHERE id = /i.test(s.sql))
      .map((s) => String(s.params[0]))
    expect(tktLocks).toEqual([TKT_A_ID, TKT_B_ID].sort())
  })

  it("blocks staff BELOW_NET_COST_FORBIDDEN on reassign & swap and ZERO_TOTAL_FORBIDDEN on updatedAgreedTotalPkr: 0 (M1)", async () => {
    const app = mockState.applications[0]!
    const sameSupplierDepId = "88888888-0000-4888-8888-000000000099"
    mockState.departures.push({
      id: sameSupplierDepId,
      packageId: PKG_A_ID,
      batchCode: "SAER-LHE-099",
      departureCityId: CITY_LHE_ID,
      departureDate: futureDateIso(55),
      returnDate: futureDateIso(69),
      totalSeats: 25,
      bookedSeats: 5,
      vendorReportedSeats: 20,
      status: "open",
      closedReason: null,
      canonicalFlightKey: "SV-733|LHE-JED|2027-03-10",
      vendorExternalRef: "SAER-EXT-9999",
      sharingPriceOverridePkr: null,
      quintPriceOverridePkr: null,
      quadPriceOverridePkr: null,
      triplePriceOverridePkr: null,
      doublePriceOverridePkr: null,
    })

    // 1. Staff reassign below net cost -> BELOW_NET_COST_FORBIDDEN
    mockState.authRole = "staff"
    app.status = "quoted"
    const reassignBelowNet = await reassignUnapprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: sameSupplierDepId,
      updatedAgreedTotalPkr: 500_000,
    })
    expect(reassignBelowNet.success).toBe(false)
    if (!reassignBelowNet.success) {
      expect(reassignBelowNet.code).toBe("BELOW_NET_COST_FORBIDDEN")
    }
    expect(app.groupDepartureId).toBe(DEP_A_ID)
    expect(app.agreedTotalPkr).toBe(1_145_000)

    // 2. Staff reassign with updatedAgreedTotalPkr: 0 on quoted booking -> ZERO_TOTAL_FORBIDDEN
    const reassignZero = await reassignUnapprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: sameSupplierDepId,
      updatedAgreedTotalPkr: 0,
    })
    expect(reassignZero.success).toBe(false)
    if (!reassignZero.success) {
      expect(reassignZero.code).toBe("ZERO_TOTAL_FORBIDDEN")
    }
    expect(app.groupDepartureId).toBe(DEP_A_ID)

    // 3. Staff swap below net cost -> BELOW_NET_COST_FORBIDDEN before any seat mutation
    app.status = "approved"
    const swapBelowNet = await swapApprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: sameSupplierDepId,
      updatedAgreedTotalPkr: 500_000,
    })
    expect(swapBelowNet.success).toBe(false)
    if (!swapBelowNet.success) {
      expect(swapBelowNet.code).toBe("BELOW_NET_COST_FORBIDDEN")
    }
    expect(mockState.departures[0]!.bookedSeats).toBe(8)
    expect(
      mockState.departures.find((d) => d.id === sameSupplierDepId)!.bookedSeats
    ).toBe(5)
    expect(app.groupDepartureId).toBe(DEP_A_ID)

    // 4. Swap with updatedAgreedTotalPkr: 0 -> ZERO_TOTAL_FORBIDDEN before any seat mutation
    const swapZero = await swapApprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: sameSupplierDepId,
      updatedAgreedTotalPkr: 0,
    })
    expect(swapZero.success).toBe(false)
    if (!swapZero.success) {
      expect(swapZero.code).toBe("ZERO_TOTAL_FORBIDDEN")
    }
    expect(mockState.departures[0]!.bookedSeats).toBe(8)
    expect(
      mockState.departures.find((d) => d.id === sameSupplierDepId)!.bookedSeats
    ).toBe(5)
  })

  it("evaluateApplicationVendorDrift filters closed/expired/sold-out competing offers in SQL before limit (M2)", async () => {
    // Spec 0068 AC-2: competing live_db backup offers require an active supplier
    mockState.suppliers[1]!.isActive = true
    const staleDeps: MockDepartureRow[] = Array.from({ length: 30 }, (_, idx) => ({
      id: `dddddddd-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
      packageId: PKG_B_ID,
      batchCode: `OLD-DEP-${idx + 1}`,
      departureCityId: CITY_ISB_ID,
      departureDate: idx % 2 === 0 ? "2025-01-01" : futureDateIso(40),
      returnDate: futureDateIso(54),
      totalSeats: 20,
      bookedSeats: idx % 3 === 0 ? 20 : 5,
      vendorReportedSeats: 0,
      status: idx % 3 === 0 ? "sold_out" : "closed",
      closedReason: "expired",
      canonicalFlightKey: "SV-733|LHE-JED|2027-03-10",
      vendorExternalRef: `STALE-${idx + 1}`,
      sharingPriceOverridePkr: null,
      quintPriceOverridePkr: null,
      quadPriceOverridePkr: null,
      triplePriceOverridePkr: null,
      doublePriceOverridePkr: null,
    }))
    // Place live competing departure strictly AFTER 30 stale rows
    const liveDep = mockState.departures[1]!
    mockState.departures = [mockState.departures[0]!, ...staleDeps, liveDep]

    const pkgReport = await evaluateApplicationVendorDrift(db, APP_ID)
    expect(
      pkgReport.backupVendors.map((b) => b.departureId)
    ).toContain(DEP_B_ID)

    // Verify tickets cluster too with 25 stale rows preceding live TKT_B_ID
    const app = mockState.applications[0]!
    app.source = "group_ticket"
    app.groupDepartureId = null
    app.groupPackageId = null
    app.groupTicketId = TKT_A_ID
    app.inquirySnapshotJson = null

    const staleTickets: MockTicketRow[] = Array.from({ length: 25 }, (_, idx) => ({
      id: `eeeeeeee-0000-4000-8000-${String(idx + 1).padStart(12, "0")}`,
      slug: `stale-tkt-${idx + 1}`,
      ticketCode: `OLD-TK-${idx + 1}`,
      isActive: idx % 2 === 0,
      outboundDate: idx % 3 === 0 ? "2025-01-01" : futureDateIso(20),
      returnDate: futureDateIso(34),
      totalSeats: 20,
      bookedSeats: idx % 4 === 0 ? 20 : 2,
      status: idx % 4 === 0 ? "sold_out" : "closed",
      departureCityId: CITY_ISB_ID,
      supplierId: SUPPLIER_B_ID,
      vendorExternalRef: `STALE-TKT-${idx + 1}`,
      upstreamSource: null,
      canonicalTicketKey: "SV-733|LHE-JED|2027-02-01",
      adultPricePkr: 150_000,
      netAdultPkr: 140_000,
      netChildPkr: 135_000,
      netInfantPkr: 30_000,
    }))
    const liveTicket = mockState.tickets[1]!
    mockState.tickets = [mockState.tickets[0]!, ...staleTickets, liveTicket]

    const tktReport = await evaluateApplicationVendorDrift(db, APP_ID)
    expect(tktReport.backupVendors.some((b) => b.ticketId === TKT_B_ID)).toBe(
      true
    )
  })

  it("reassignUnapprovedApplicationInventoryAction resolves masked ART- option codes against sibling umrah_package_options (m1)", async () => {
    const siblingOptId = "99999999-0000-4999-8999-000000000011"
    mockState.packages.push({
      ...mockState.packages[0]!,
      id: siblingOptId,
      slug: "saer-14d-umrah-opt-m1",
      title: "Swissotel Upgrade Option",
      flightGroupId: DEP_A_ID,
      optionCode: "SAER-OPT-M1",
      rawOptionRef: "SAER-EXT-OPT-M1",
      vendorExternalRef: "SAER-EXT-OPT-M1",
      makkahHotelNameSnapshot: "Swissotel Al Maqam",
      madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
      multiHotelOptions: [],
      sharingPricePkr: 300_000,
      quintPricePkr: 310_000,
      quadPricePkr: 325_000,
      triplePricePkr: 345_000,
      doublePricePkr: 385_000,
      netSharingPkr: 280_000,
      netQuintPkr: 290_000,
      netQuadPkr: 300_000,
      netTriplePkr: 320_000,
      netDoublePkr: 360_000,
    })

    mockState.authRole = "staff"
    const app = mockState.applications[0]!
    app.status = "quoted"
    app.agreedTotalPkr = 1_200_000

    const res = await reassignUnapprovedApplicationInventoryAction({
      applicationId: APP_ID,
      targetDepartureId: DEP_A_ID,
      targetOptionCode: buildMatrixOptionCode(DEP_A_ID, "SAER-OPT-M1"),
      reason: "Staff selected masked option code",
    })
    expect(res.success).toBe(true)
    expect(app.rawOptionRefSnapshot).toBe("SAER-EXT-OPT-M1")
    // (2 adults + 1 CWB) * 300_000 + 1 CNB * 130_000 + 1 infant * 50_000 = 1_080_000
    expect(app.supplierNetCostPkr).toBe(1_080_000)
    expect(app.commissionPkr).toBe(120_000)
  })

  it("evaluateApplicationVendorDriftPure does not understate CWB net as 0 when netChildWithoutBedPkr is null (m3)", () => {
    const report = evaluateApplicationVendorDriftPure({
      bookingKind: "group_package",
      seatsRequired: 4,
      pax: { adults: 2, childrenWithBed: 1, childrenWithoutBed: 1, infants: 0 },
      selectedRoomType: "quad",
      snapshotTotalNetPkr: 1_000_000,
      packageState: {
        id: PKG_A_ID,
        isActive: true,
        liveOptionMatched: true,
        liveUnitNetPkr: 280_000,
        liveCwbNetPkr: null,
        liveInfantNetPkr: 0,
      },
      departureState: {
        id: DEP_A_ID,
        status: "open",
        departureDate: "2027-03-10",
        totalSeats: 20,
        bookedSeats: 4,
      },
      todayPktIso: "2026-12-22",
    })

    // Conservative fallback: (2 + 1) * 280_000 + 1 * 280_000 = 1_120_000 (not 840_000!)
    expect(report.liveTotalNetPkr).toBe(1_120_000)
    expect(report.netDeltaPkr).toBe(120_000)
    expect(report.issues.some((i) => i.code === "NET_COST_INCREASED")).toBe(true)
    expect(report.requiresConfirmation).toBe(true)

    const unknownUnitReport = evaluateApplicationVendorDriftPure({
      bookingKind: "group_package",
      seatsRequired: 4,
      pax: { adults: 2, childrenWithBed: 1, childrenWithoutBed: 1, infants: 0 },
      selectedRoomType: "quad",
      snapshotTotalNetPkr: 1_000_000,
      packageState: {
        id: PKG_A_ID,
        isActive: true,
        liveOptionMatched: true,
        liveUnitNetPkr: null,
        liveCwbNetPkr: null,
        liveInfantNetPkr: 0,
      },
      todayPktIso: "2026-12-22",
    })
    expect(unknownUnitReport.liveTotalNetPkr).toBeNull()
  })
})

describe("Spec 0067 AC-3: Studio control plane, supplier flags, quarantined pagination, 512-option curate & config-health", () => {
  it("updateVendorSyncSettingsAction enforces super_admin, validates PKT time/cadence, upserts singleton & audits", async () => {
    mockState.authRole = "staff"
    await expect(
      updateVendorSyncSettingsAction({
        globalEnabled: true,
        windowStartPkt: "09:00",
        windowEndPkt: "23:00",
        cadenceMinutes: 45,
        dropBreakerRatio: 0.5,
        dropBreakerConfirmations: 2,
      })
    ).rejects.toThrow(/Forbidden/i)

    mockState.authRole = "super_admin"
    const badTime = await updateVendorSyncSettingsAction({
      globalEnabled: true,
      windowStartPkt: "25:99",
      windowEndPkt: "23:00",
      cadenceMinutes: 45,
      dropBreakerRatio: 0.5,
      dropBreakerConfirmations: 2,
    })
    expect(badTime.success).toBe(false)

    const badCadence = await updateVendorSyncSettingsAction({
      globalEnabled: true,
      windowStartPkt: "09:00",
      windowEndPkt: "23:00",
      cadenceMinutes: 5,
      dropBreakerRatio: 0.5,
      dropBreakerConfirmations: 2,
    })
    expect(badCadence.success).toBe(false)

    const ok = await updateVendorSyncSettingsAction({
      globalEnabled: true,
      windowStartPkt: "08:30",
      windowEndPkt: "22:30",
      cadenceMinutes: 60,
      dropBreakerRatio: 0.45,
      dropBreakerConfirmations: 3,
    })
    expect(ok.success).toBe(true)
    if (ok.success) {
      expect(ok.settings.globalEnabled).toBe(true)
      expect(ok.settings.windowStartPkt).toBe("08:30")
      expect(ok.settings.cadenceMinutes).toBe(60)
      expect(ok.settings.dropBreakerRatio).toBe(0.45)
    }
    expect(mockState.vendorSyncSettings).toHaveLength(1)
    expect(
      mockState.auditLogs.some((l) => l.action === "vendor_sync.settings.updated")
    ).toBe(true)
  })

  it("toggleSupplierSyncFlagsAction enforces super_admin, updates flags & audits", async () => {
    mockState.authRole = "staff"
    await expect(
      toggleSupplierSyncFlagsAction({
        supplierId: SUPPLIER_B_ID,
        isActive: true,
      })
    ).rejects.toThrow(/Forbidden/i)

    mockState.authRole = "super_admin"
    const res = await toggleSupplierSyncFlagsAction({
      supplierId: SUPPLIER_B_ID,
      isActive: true,
      autoUpdatePublishedOnSync: true,
      autoPublishNewItems: true,
    })
    expect(res.success).toBe(true)
    expect(mockState.suppliers[1]!.isActive).toBe(true)
    expect(mockState.suppliers[1]!.autoUpdatePublishedOnSync).toBe(true)
    expect(mockState.suppliers[1]!.autoPublishNewItems).toBe(true)
    expect(
      mockState.auditLogs.some(
        (l) => l.action === "vendor_sync.supplier_flags.updated"
      )
    ).toBe(true)
  })

  it("loadQuarantinedVendorSyncItemsPageAction enforces super_admin and returns quarantineReason (including supplierId: 'all')", async () => {
    mockState.syncItems = [
      {
        id: SYNC_ITEM_QUARANTINE_ID,
        supplierId: SUPPLIER_A_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "SAER-BAD-1",
        flightGroupKey: "SV-733",
        upstreamSource: "ecrm",
        status: "quarantined",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: {
          title: "Expired Bad Date Package",
          quarantineReason: "Expired departureDate (2025-01-01 < 2026-12-22 PKT).",
        },
        lastSyncedAt: new Date("2026-12-21T09:00:00.000Z"),
      },
    ]

    mockState.authRole = "staff"
    await expect(loadQuarantinedVendorSyncItemsPageAction({})).rejects.toThrow(
      /Forbidden/i
    )

    mockState.authRole = "super_admin"
    const res = await loadQuarantinedVendorSyncItemsPageAction({
      page: 1,
      pageSize: 20,
      itemKind: "all",
    })
    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.data.totalCount).toBe(1)
      expect(res.data.items[0]?.quarantineReason).toContain("Expired departureDate")
    }

    // Verify client-side default filter shape (`supplierId: "all"`) works too
    const resWithAll = await loadQuarantinedVendorSyncItemsPageAction({
      page: 1,
      pageSize: 20,
      supplierId: "all",
      itemKind: "all",
    })
    expect(resWithAll.success).toBe(true)
  })

  it("curateAndPublishStagedFlightGroupAction accepts >50 selectedOptionRefs (up to 512) without silent 10-option truncation", async () => {
    const depDate = futureDateIso(60)
    const retDate = futureDateIso(74)
    const hotelOptions: AlRamlahVendorSyncHotelOptionV2[] = Array.from(
      { length: 65 },
      (_, idx) => ({
        optionRef: `OPT-MATRIX-${String(idx + 1).padStart(3, "0")}`,
        title: `Option ${idx + 1} Makkah Madinah`,
        makkahNights: 7,
        madinahNights: 7,
        makkahHotel: {
          name: `Makkah Hotel ${idx + 1}`,
          stars: 4,
          distanceMeters: 300,
          isShuttle: false,
          road: "Ajyad",
        },
        madinahHotel: {
          name: `Madinah Hotel ${idx + 1}`,
          stars: 4,
          distanceMeters: 200,
          isShuttle: false,
          road: "Markazia",
        },
        trueNetPkr: {
          sharing: 220_000 + idx * 1000,
          quint: 230_000 + idx * 1000,
          quad: 240_000 + idx * 1000,
          triple: 260_000 + idx * 1000,
          double: 300_000 + idx * 1000,
          childWithoutBed: 110_000,
          infant: 45_000,
        },
      })
    )
    const basePayload: AlRamlahVendorSyncPackageV2 = {
      vendorExternalRef: "SAER-MATRIX-65",
      flightGroupKey: "SV-733-MATRIX-65",
      upstreamSource: "ecrm",
      packageMode: "with_flight",
      title: "14 Days Saudia Matrix 65",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 7,
      gatewayCode: "LHE",
      arrivalAirportCode: "JED",
      returnAirportCode: "MED",
      sectorSummary: "LHE-JED-MED-LHE",
      airlineName: "Saudia",
      airlineIataCode: "SV",
      outboundFlight: {
        flightNumber: "SV-733",
        departureDate: depDate,
        departureTime: "04:15",
        arrivalTime: "08:30",
        baggage: "2x23kg",
        mealIncluded: true,
        isDirect: true,
      },
      returnFlight: {
        flightNumber: "SV-732",
        departureDate: retDate,
        departureTime: "18:40",
        arrivalTime: "02:10",
        baggage: "2x23kg",
      },
      seatsAvailable: 20,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      makkahHotel: hotelOptions[0]!.makkahHotel,
      madinahHotel: hotelOptions[0]!.madinahHotel,
      trueNetPkr: hotelOptions[0]!.trueNetPkr,
      hotelOptions,
    }
    const compacted = compactVendorPackagePayloadForStorage(basePayload)
    mockState.syncItems = [
      {
        id: SYNC_ITEM_MATRIX_ID,
        supplierId: SUPPLIER_A_ID,
        itemKind: "umrah_package",
        vendorExternalRef: "SAER-MATRIX-65",
        flightGroupKey: "SV-733-MATRIX-65",
        upstreamSource: "ecrm",
        status: "staged",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: compacted as unknown as Record<string, unknown>,
        lastSyncedAt: new Date("2026-12-22T05:00:00.000Z"),
      },
    ]

    mockState.authRole = "super_admin"
    const res = await curateAndPublishStagedFlightGroupAction({
      syncItemIds: [SYNC_ITEM_MATRIX_ID],
      selectedOptionRefs: hotelOptions.map((o) => o.optionRef),
      primaryOptionRef: hotelOptions[0]!.optionRef,
      isActive: true,
      isFeatured: false,
    })

    expect(res.success).toBe(true)
    if (res.success) {
      expect(res.bundledOptions).toBe(65)
    }
    expect(mockState.insertedDepartures).toHaveLength(1)
    expect(mockState.insertedPackages).toHaveLength(65)
  })

  it("evaluateSystemConfigHealth references /api/admin/vendor-sync and reflects globalEnabled & alertCount", () => {
    const health = evaluateSystemConfigHealth(
      {
        VENDOR_SYNC_TOKEN: "super-secret-token-with-length-over-24-chars",
      },
      {
        activeVendorAdaptersCount: 5,
        vendorSyncGlobalEnabled: false,
        vendorSyncAlertCount: 2,
        vendorSyncLatestRunAt: "2026-12-22T05:00:00.000Z",
      }
    )
    const vendorSync = health.subsystems.find((s) => s.id === "vendor_sync")!
    expect(vendorSync.status).toBe("partial")
    expect(vendorSync.ready).toBe(false)
    expect(vendorSync.summaryNote).toContain("/api/admin/vendor-sync")
    expect(vendorSync.summaryNote).not.toMatch(/\/api\/vendor-sync(?!\/)/)
    expect(vendorSync.summaryNote).toContain("paused")
    expect(vendorSync.summaryNote).toContain("2 active cooldown")
    expect(
      vendorSync.checks.find((c) => c.key === "VENDOR_SYNC_GLOBAL_ENABLED")
        ?.configured
    ).toBe(false)
    expect(
      vendorSync.checks.find((c) => c.key === "VENDOR_SYNC_ALERTS_CLEAR")
        ?.configured
    ).toBe(false)
  })

  it("VendorSyncInboxClient SSR renders Global Sync Control Plane, Active Alerts banner, Recent Sync Runs, paused supplier badge & Quarantined tab badge", () => {
    const html = renderToStaticMarkup(
      React.createElement(VendorSyncInboxClient, {
        isSuperAdmin: true,
        suppliers: [
          {
            id: SUPPLIER_B_ID,
            name: "UpSky Direct Consolidator",
            slug: "upsky",
            codePrefix: "UPS",
            vendorAdapter: "upsky_mcp",
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 18_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 3_500,
            commissionDeductionPkr: 22_000,
            autoUpdatePublishedOnSync: false,
            autoPublishNewItems: false,
            isActive: false,
            liveFlightsCount: 4,
            totalFlightsCount: 6,
            liveTicketsCount: 2,
            totalTicketsCount: 3,
            totalCombinationsCount: 24,
            lastSyncedAt: "2026-12-22T05:00:00.000Z",
            updatedAt: "2026-12-22T05:00:00.000Z",
          },
        ],
        initialStagedItems: [],
        initialStagedPagination: {
          page: 1,
          pageSize: 50,
          totalCount: 0,
          totalPages: 1,
        },
        initialQuarantinedPage: {
          items: [
            {
              id: SYNC_ITEM_QUARANTINE_ID,
              supplierId: SUPPLIER_B_ID,
              supplierName: "UpSky Direct Consolidator",
              supplierCodePrefix: "UPS",
              vendorAdapter: "upsky_mcp",
              itemKind: "umrah_package",
              vendorExternalRef: "UPS-BAD-1",
              flightGroupKey: null,
              upstreamSource: null,
              title: "QA Test Hotel Pkg",
              quarantineReason: "QA placeholder hotel rejected",
              lastSyncedAt: "2026-12-22T04:00:00.000Z",
            },
          ],
          page: 1,
          pageSize: 20,
          totalCount: 3,
          totalPages: 1,
        },
        syncControlPlane: {
          settings: {
            id: "default",
            globalEnabled: false,
            windowStartPkt: "09:00",
            windowEndPkt: "23:00",
            cadenceMinutes: 45,
            dropBreakerRatio: 0.5,
            dropBreakerConfirmations: 2,
            updatedAt: "2026-12-22T05:00:00.000Z",
          },
          recentRuns: [
            {
              id: "run-1",
              runId: "r-001",
              supplierId: SUPPLIER_B_ID,
              supplierName: "UpSky Direct Consolidator",
              supplierCodePrefix: "UPS",
              vendorAdapter: "upsky_mcp",
              triggerKind: "scheduled",
              phase: "phase1_fast",
              status: "drop_breaker",
              startedAt: "2026-12-22T04:30:00.000Z",
              finishedAt: "2026-12-22T04:32:00.000Z",
              httpStatus: 200,
              cooldownUntil: "2026-12-22T07:00:00.000Z",
              itemsFetched: 40,
              itemsChanged: 0,
              itemsPublished: 0,
              itemsStaged: 0,
              itemsQuarantined: 3,
              itemsClosed: 0,
              dropRatioPrev: 80,
              dropRatioCurr: 40,
              errorSummary: "50% drop detected across 2 scans",
            },
          ],
          activeAlerts: [
            {
              supplierId: SUPPLIER_B_ID,
              supplierName: "UpSky Direct Consolidator",
              kind: "drop_breaker",
              message: "50% drop detected across 2 scans",
              untilIso: "2026-12-22T07:00:00.000Z",
            },
          ],
        },
      })
    )

    expect(html).toContain("Global Drip Sync Control Plane")
    expect(html).toContain("Global Sync Paused")
    expect(html).toContain("1 Active Vendor Sync Alert")
    expect(html).toContain("50% drop detected across 2 scans")
    expect(html).toContain("Recent Sync Runs")
    expect(html).toContain("Drop Breaker")
    expect(html).toContain("Paused")
    expect(html).toContain("Paused — skipped during sync")
    expect(html).toContain("Auto-Update Published")
    expect(html).toContain("Auto-Publish New Items")
    expect(html).toContain("Quarantined")
    expect(html).toContain(">3<")
  })
})

describe("Spec 0067 AC-4: Hotel rename alias preservation, merge snapshots/verification, quote hints & CatalogHubClient redaction", () => {
  it("upsertHotel preserves previous name and canonicalKey into hotel_aliases on rename", async () => {
    mockState.authRole = "super_admin"
    const res = await upsertHotel({
      id: HOTEL_TGT_ID,
      name: "Pullman Zamzam Grand Tower",
      city: "makkah",
      starRating: 5,
      distanceMeters: 150,
      distanceLabel: "150 m Walking",
      accessType: "walking",
      googleMapsUrl: "https://maps.google.com/maps?cid=12345",
      latitude: 21.419,
      longitude: 39.825,
      isVerified: true,
      imageUrl: "/images/hotels/tgt.jpg",
      galleryUrls: [],
      amenities: ["WiFi"],
      allowsSharedRooms: true,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"],
      offersDining: true,
      availableMealPlans: ["room_only", "breakfast"],
      breakfastPriceSarPerPax: 40,
      lunchPriceSarPerPax: 50,
      dinnerPriceSarPerPax: 50,
      fullBoardPriceSarPerPax: 120,
      sharingPriceSar: 90,
      roomPriceSar: 360,
      quadPriceSar: 360,
      triplePriceSar: 300,
      doublePriceSar: 250,
      isFeatured: true,
      isActive: true,
      sortOrder: 0,
    })

    expect(res.success).toBe(true)
    const aliasesForHotel = mockState.hotelAliases.filter(
      (a) => a.hotelId === HOTEL_TGT_ID
    )
    expect(
      aliasesForHotel.some((a) => a.aliasName === "Pullman Zamzam Makkah")
    ).toBe(true)
    expect(
      aliasesForHotel.some((a) => a.normalizedAlias === "pullman-zamzam")
    ).toBe(true)
  })

  it("mergeHotelsAction refreshes group_packages makkah/madinahHotelNameSnapshot to target.name and sets isVerified: true", async () => {
    mockState.authRole = "super_admin"
    const res = await mergeHotelsAction({
      sourceHotelId: HOTEL_SRC_ID,
      targetHotelId: HOTEL_TGT_ID,
      verifyTarget: true,
    })

    expect(res.success).toBe(true)
    expect(mockState.deletedHotelIds).toContain(HOTEL_SRC_ID)
    const pkgA = mockState.packages.find((p) => p.id === PKG_A_ID)!
    const pkgB = mockState.packages.find((p) => p.id === PKG_B_ID)!
    expect(pkgA.makkahHotelId).toBe(HOTEL_TGT_ID)
    expect(pkgA.makkahHotelNameSnapshot).toBe("Pullman Zamzam Makkah")
    expect(pkgB.madinahHotelId).toBe(HOTEL_TGT_ID)
    expect(pkgB.madinahHotelNameSnapshot).toBe("Pullman Zamzam Makkah")
    const targetHotel = mockState.hotels.find((h) => h.id === HOTEL_TGT_ID)!
    expect(targetHotel.isVerified).toBe(true)
  })

  it("calculateApplicationRateHints populates wholesaleBenchmarks when vendorCatalogRates passed and omits them when absent", () => {
    const benchmarks: VendorCatalogRateBenchmark[] = [
      {
        rateKind: "hotel_nightly",
        hotelId: HOTEL_TGT_ID,
        city: "makkah",
        title: "Pullman Zamzam Quad Nightly",
        routeOrVehicle: "Quad",
        primaryNetPkr: 38_000,
        secondaryNetPkr: 34_000,
        supplierName: "SAER Secret Wholesale",
      },
      {
        rateKind: "umrah_visa",
        title: "Umrah E-Visa 30d Wholesale",
        routeOrVehicle: null,
        primaryNetPkr: 39_500,
        supplierName: "SAER Secret Wholesale",
      },
      {
        rateKind: "transport_route",
        title: "JED-MAK Private Sedan",
        routeOrVehicle: "JED-MAK Sedan",
        primaryNetPkr: 19_000,
        supplierName: "UpSky Direct Consolidator",
      },
    ]

    const appInput = {
      includeVisa: true,
      includeHotels: true,
      includeTransport: true,
      includeZiyarat: false,
      totalKsaDays: 10,
      totalPassportCount: 2,
      bedAndSeatCount: 2,
      hotelStays: [
        {
          city: "makkah" as const,
          hotelId: HOTEL_TGT_ID,
          nights: 5,
          roomCategory: "shared" as const,
          sharedRoomType: "quad" as const,
        },
      ],
      transportSegments: [
        {
          sectorId: "sec-1",
          vehicleId: "veh-1",
          serviceType: "private" as const,
          vehicleQuantity: 1,
        },
      ],
    }

    const baseCatalog = {
      hotels: [
        {
          id: HOTEL_TGT_ID,
          name: "Pullman Zamzam Makkah",
          city: "makkah" as const,
          quadPriceSar: 400,
        },
      ],
      transportSectors: [{ id: "sec-1", code: "JED-MAK" }],
      vehicles: [{ id: "veh-1", name: "Sedan", category: "sedan" }],
    }

    const staffHints = calculateApplicationRateHints(appInput, baseCatalog, 75)
    expect(staffHints.wholesaleBenchmarks).toBeUndefined()
    expect(JSON.stringify(staffHints)).not.toContain("SAER Secret Wholesale")

    const superHints = calculateApplicationRateHints(
      appInput,
      { ...baseCatalog, rateCardBenchmarks: benchmarks },
      75
    )
    expect(superHints.wholesaleBenchmarks).toBeDefined()
    expect(superHints.wholesaleBenchmarks).toHaveLength(3)
    expect(superHints.wholesaleBenchmarks!.map((b) => b.rateKind)).toEqual([
      "hotel_nightly",
      "umrah_visa",
      "transport_route",
    ])
  })

  it("CatalogHubClient SSR renders Wholesale Benchmarks tab for super_admin and completely omits it for staff (T-061)", () => {
    const benchmarkRows = [
      {
        id: "bm-1",
        supplierId: SUPPLIER_A_ID,
        supplierName: "SAER Secret Wholesale",
        supplierCodePrefix: "SAR",
        vendorAdapter: "saer_mcp" as const,
        rateKind: "hotel_nightly" as const,
        vendorRef: "REF-BM-01",
        hotelId: HOTEL_TGT_ID,
        hotelName: "Pullman Zamzam Makkah",
        hotelCity: "makkah" as const,
        city: "makkah" as const,
        title: "Pullman Zamzam Nightly Wholesale",
        routeOrVehicle: "Quad",
        primaryNet: 38_000,
        secondaryNet: 34_000,
        tertiaryNet: null,
        currency: "PKR" as const,
        roePkrPerSar: null,
        hygieneStatus: "active" as const,
        dateScope: "base_tariff" as const,
        isPeakOverride: false,
        validityStart: null,
        validityEnd: null,
        mealPlan: null,
        roomOrBandMeta: null,
        lastSyncedAt: "2026-12-22T05:00:00.000Z",
      },
    ]

    const sharedProps = {
      hotels: [],
      visaEntries: [],
      vehicles: [],
      transportSectors: [],
      transportEntries: [],
      ziyaratPlaces: [],
      airlines: [],
      departureCities: [],
      hajjPackages: [],
      suppliers: [],
      heroSlides: [],
      testimonials: [],
      faqs: [],
    }

    const superHtml = renderToStaticMarkup(
      React.createElement(CatalogHubClient, {
        ...sharedProps,
        initialTab: "benchmarks",
        wholesaleBenchmarks: benchmarkRows,
        isSuperAdmin: true,
        canManageCms: true,
      })
    )
    expect(superHtml).toContain("Wholesale Benchmarks")
    expect(superHtml).toContain("Pullman Zamzam Nightly Wholesale")
    expect(superHtml).toContain("38,000")

    const staffHtml = renderToStaticMarkup(
      React.createElement(CatalogHubClient, {
        ...sharedProps,
        initialTab: "benchmarks",
        wholesaleBenchmarks: benchmarkRows,
        isSuperAdmin: false,
        canManageCms: false,
      })
    )
    expect(staffHtml).toContain("Super Administrator Access Required")
    expect(staffHtml).not.toContain("Pullman Zamzam Nightly Wholesale")
    expect(staffHtml).not.toContain("SAER Secret Wholesale")
    expect(staffHtml).not.toContain("REF-BM-01")

    const staffHotelsHtml = renderToStaticMarkup(
      React.createElement(CatalogHubClient, {
        ...sharedProps,
        initialTab: "hotels",
        wholesaleBenchmarks: [],
        isSuperAdmin: false,
        canManageCms: false,
      })
    )
    expect(staffHotelsHtml).not.toContain("Wholesale Benchmarks")
  })
})
