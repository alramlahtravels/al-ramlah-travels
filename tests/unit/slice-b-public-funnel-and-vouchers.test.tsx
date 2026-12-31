// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import * as schema from "@/db/schema"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

// ---------------------------------------------------------------------------
// Hoisted Mock Controls (isolated per test via afterEach / finally resets)
// ---------------------------------------------------------------------------
interface RecordedRateLimitCall {
  namespace: string
  identifier: string
  options: { max: number; windowSec: number }
}

interface RecordedInsertCall {
  table: unknown
  payload: unknown
}

interface RecordedUpdateCall {
  table: unknown
  payload: unknown
}

const mockControls = vi.hoisted(() => ({
  pathname: "/",
  searchParamsString: "",
  rateLimitCalls: [] as RecordedRateLimitCall[],
  auditLogCalls: [] as Array<Record<string, unknown>>,
  sentEmails: [] as Array<{ method: string; payload: Record<string, unknown> }>,
  watchOverrides: new Map<string, unknown>(),
  nullUseStateTarget: null as { index: number; value: unknown } | null,
  nullUseStateCounter: 0,
  forceClientExternalStoreSnapshot: false,
  plannerOverride: null as Record<string, unknown> | null,
  pricingOverride: null as Record<string, unknown> | null,
  optionsQueryHandler: null as
    | ((
        slug: string,
        opts: Record<string, unknown>
      ) => Promise<Record<string, unknown> | null>)
    | null,
  findFirstApplication: null as Record<string, unknown> | null,
  findManyZiyaratPlaces: [] as Array<Record<string, unknown>>,
  selectResponses: new Map<unknown, unknown[]>(),
  hajjCountBehavior: { mode: "count" as "count" | "throw", count: 0 },
  executeQueue: [] as Array<{ rows: Array<Record<string, unknown>> }>,
  inserts: [] as RecordedInsertCall[],
  updates: [] as RecordedUpdateCall[],
  executes: [] as unknown[],
}))

vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react")
  function patchedUseState<S>(
    initialState?: S | (() => S)
  ): [S, React.Dispatch<React.SetStateAction<S>>] {
    const tuple = actual.useState(initialState as S | (() => S))
    if (
      mockControls.nullUseStateTarget !== null &&
      initialState === null
    ) {
      mockControls.nullUseStateCounter += 1
      if (
        mockControls.nullUseStateCounter ===
        mockControls.nullUseStateTarget.index
      ) {
        return [mockControls.nullUseStateTarget.value as S, tuple[1]]
      }
    }
    return tuple
  }
  function patchedUseSyncExternalStore<T>(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => T,
    getServerSnapshot?: () => T
  ): T {
    return actual.useSyncExternalStore(
      subscribe,
      getSnapshot,
      mockControls.forceClientExternalStoreSnapshot
        ? getSnapshot
        : getServerSnapshot
    )
  }
  return {
    ...actual,
    useState: patchedUseState as typeof actual.useState,
    useSyncExternalStore:
      patchedUseSyncExternalStore as typeof actual.useSyncExternalStore,
  }
})

vi.mock("react-hook-form", async () => {
  const actual =
    await vi.importActual<typeof import("react-hook-form")>("react-hook-form")
  return {
    ...actual,
    useWatch: ((opts?: { name?: unknown }) => {
      if (
        opts &&
        typeof opts.name === "string" &&
        mockControls.watchOverrides.has(opts.name)
      ) {
        return mockControls.watchOverrides.get(opts.name)
      }
      return actual.useWatch(opts as Parameters<typeof actual.useWatch>[0])
    }) as typeof actual.useWatch,
  }
})

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => mockControls.pathname,
  useSearchParams: () => new URLSearchParams(mockControls.searchParamsString),
  notFound: () => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404")
  },
}))

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.77" }),
  cookies: async () => ({
    getAll: () => [],
    get: () => undefined,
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

vi.mock("@/components/ui/sheet", async () => {
  const actual = await vi.importActual<typeof import("@/components/ui/sheet")>(
    "@/components/ui/sheet"
  )
  return {
    ...actual,
    Sheet: ({
      open = true,
      children,
    }: {
      open?: boolean
      children?: React.ReactNode
    }) => (open ? <div data-mock-sheet="open">{children}</div> : null),
    SheetContent: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => (
      <div data-mock-sheet-content="true" className={className}>
        {children}
      </div>
    ),
    SheetHeader: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <div className={className}>{children}</div>,
    SheetTitle: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <h2 className={className}>{children}</h2>,
    SheetDescription: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <p className={className}>{children}</p>,
  }
})

vi.mock("@/components/ui/dialog", async () => {
  const actual = await vi.importActual<typeof import("@/components/ui/dialog")>(
    "@/components/ui/dialog"
  )
  return {
    ...actual,
    Dialog: ({
      open = true,
      children,
    }: {
      open?: boolean
      children?: React.ReactNode
    }) => (open ? <div data-mock-dialog="open">{children}</div> : null),
    DialogContent: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => (
      <div data-mock-dialog-content="true" className={className}>
        {children}
      </div>
    ),
    DialogHeader: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <div className={className}>{children}</div>,
    DialogTitle: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <h2 className={className}>{children}</h2>,
    DialogDescription: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <p className={className}>{children}</p>,
    DialogFooter: ({
      children,
      className,
    }: {
      children?: React.ReactNode
      className?: string
    }) => <div className={className}>{children}</div>,
    DialogClose: ({
      render,
      children,
      ...props
    }: {
      render?: React.ReactElement<Record<string, unknown>>
      children?: React.ReactNode
      className?: string
      type?: "button" | "submit" | "reset"
    }) =>
      render ? (
        React.cloneElement(render, props, children)
      ) : (
        <button type="button" {...props}>
          {children}
        </button>
      ),
  }
})

vi.mock("@/lib/rate-limit", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit")
  return {
    ...actual,
    enforceRateLimit: vi.fn(
      async (
        namespace: string,
        identifier: string,
        options: { max: number; windowSec: number }
      ) => {
        mockControls.rateLimitCalls.push({ namespace, identifier, options })
        return {
          allowed: true,
          remaining: Math.max(0, options.max - 1),
          retryAfterSec: 0,
          resetAtEpochMs: Date.now() + options.windowSec * 1000,
        }
      }
    ),
  }
})

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({
    user: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Test Super Admin",
      email: "admin@alramlahtravels.com",
      role: "super_admin",
      mustChangePassword: false,
      isActive: true,
    },
  })),
  requireSuperAdmin: vi.fn(async () => ({
    user: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Test Super Admin",
      email: "admin@alramlahtravels.com",
      role: "super_admin",
      mustChangePassword: false,
      isActive: true,
    },
  })),
  requireAdminPageSession: vi.fn(async () => ({
    user: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      name: "Test Super Admin",
      email: "admin@alramlahtravels.com",
      role: "super_admin",
      mustChangePassword: false,
      isActive: true,
    },
  })),
}))

vi.mock("@/lib/audit-log", () => ({
  recordAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    mockControls.auditLogCalls.push(entry)
  }),
}))

vi.mock("@/lib/security/mailer", () => ({
  sendQuotationEmail: vi.fn(async (payload: Record<string, unknown>) => {
    mockControls.sentEmails.push({ method: "sendQuotationEmail", payload })
    return { providerMessageId: "mock-mail-001", dryRun: true }
  }),
  sendDocumentPortalUnlockedEmail: vi.fn(
    async (payload: Record<string, unknown>) => {
      mockControls.sentEmails.push({
        method: "sendDocumentPortalUnlockedEmail",
        payload,
      })
      return { providerMessageId: "mock-portal-001", dryRun: true }
    }
  ),
  sendApplicationNotificationEmail: vi.fn(async () => ({
    providerMessageId: "mock-notif-001",
    dryRun: true,
  })),
}))

vi.mock("@/lib/umrah/flight-matrix-engine", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/umrah/flight-matrix-engine")
  >("@/lib/umrah/flight-matrix-engine")
  return {
    ...actual,
    resolveServerBookingOptionPricing: vi.fn(async () => {
      return mockControls.pricingOverride
    }),
    queryPublicFlightHotelOptions: vi.fn(
      async (slug: string, opts: Record<string, unknown>) => {
        if (mockControls.optionsQueryHandler) {
          return mockControls.optionsQueryHandler(slug, opts)
        }
        return null
      }
    ),
  }
})

vi.mock("@/lib/seo/public-queries", async () => {
  const actual = await vi.importActual<typeof import("@/lib/seo/public-queries")>(
    "@/lib/seo/public-queries"
  )
  const { DEFAULT_COMPANY_INFO: fallbackCompany } = await vi.importActual<
    typeof import("@/lib/company-info")
  >("@/lib/company-info")
  return {
    ...actual,
    getPublicHajjPackages: vi.fn(async () => []),
    getCachedCompanyInfo: vi.fn(async () => ({ ...fallbackCompany })),
  }
})

vi.mock("@/components/planner/planner-context", async () => {
  const actual = await vi.importActual<
    typeof import("@/components/planner/planner-context")
  >("@/components/planner/planner-context")
  return {
    ...actual,
    usePlanner: () => {
      if (mockControls.plannerOverride) {
        return mockControls.plannerOverride
      }
      return actual.usePlanner()
    },
  }
})

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")
  const createSelectChain = (
    table: unknown,
    columns: Record<string, unknown> | undefined
  ) => {
    const resolveRows = (): unknown[] => {
      if (
        table === mockedSchema.hajjPackages &&
        columns &&
        "count" in columns
      ) {
        if (mockControls.hajjCountBehavior.mode === "throw") {
          throw new Error("Simulated offline DB connection error")
        }
        return [{ count: mockControls.hajjCountBehavior.count }]
      }
      if (
        table === mockedSchema.applicationPayments &&
        columns &&
        "verifiedTotal" in columns
      ) {
        const rows = (mockControls.selectResponses.get(table) ?? []) as Array<{
          verifiedTotal?: number
          amountPkr?: number
          entryType?: string | null
          verifiedAt?: Date | string | null
          voidedAt?: Date | string | null
        }>
        const verifiedTotal = rows.reduce((sum, row) => {
          if (typeof row.verifiedTotal === "number") {
            return sum + row.verifiedTotal
          }
          if (row.voidedAt !== null && row.voidedAt !== undefined) {
            return sum
          }
          if (row.verifiedAt === null || row.verifiedAt === undefined) {
            return sum
          }
          const amount = Math.max(0, Math.floor(Number(row.amountPkr ?? 0)))
          return row.entryType === "refund"
            ? Math.max(0, sum - amount)
            : sum + amount
        }, 0)
        return [{ verifiedTotal }]
      }
      return mockControls.selectResponses.get(table) ?? []
    }

    const chain = {
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => {
        try {
          return Promise.resolve(resolveRows()).then(onfulfilled, onrejected)
        } catch (err) {
          return Promise.reject(err).then(onfulfilled, onrejected)
        }
      },
    }
    return chain
  }

  const txClient = {
    query: {
      applications: {
        findFirst: vi.fn(async () => mockControls.findFirstApplication),
      },
      ziyaratPlaces: {
        findMany: vi.fn(async () => mockControls.findManyZiyaratPlaces),
      },
    },
    select: (cols?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, cols),
    }),
    insert: (table: unknown) => ({
      values: (payload: unknown) => {
        mockControls.inserts.push({ table, payload })
        const items = Array.isArray(payload) ? payload : [payload]
        const insertedRows = items.map((item, idx) => ({
          id: `99999999-9999-4999-8999-99999999999${idx}`,
          ...(typeof item === "object" && item !== null ? item : {}),
        }))
        const chain = {
          returning: async () => insertedRows,
          onConflictDoNothing: () => chain,
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve(insertedRows).then(onfulfilled, onrejected),
        }
        return chain
      },
    }),
    update: (table: unknown) => ({
      set: (payload: unknown) => {
        mockControls.updates.push({ table, payload })
        return {
          where: async () => [],
        }
      },
    }),
    execute: vi.fn(async (query: unknown) => {
      mockControls.executes.push(query)
      return mockControls.executeQueue.shift() ?? { rows: [] }
    }),
  }

  const dbMock = {
    ...txClient,
    transaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
  }

  return {
    db: dbMock,
    activeDbDriver: "node-postgres",
    withTransaction: async <T,>(
      fn: (tx: typeof txClient) => Promise<T>
    ): Promise<T> => fn(txClient),
    closeDatabasePool: async () => {},
  }
})

// ---------------------------------------------------------------------------
// Imports of Real Modules Under Test (after mocks)
// ---------------------------------------------------------------------------
import { createInstantCatalogBookingAction } from "@/app/actions/public-booking"
import {
  lookupApplicationStatus,
  respondToApplicationQuoteAction,
  submitCustomApplication,
} from "@/app/actions/applications"
import { sendBookingSummaryEmailAction } from "@/app/actions/quotes"
import { GET as flightOptionsGetHandler } from "@/app/api/public/umrah-flights/[slug]/options/route"
import Hajj2027Page from "@/app/(public)/hajj-2027/page"
import TermsPage from "@/app/(public)/terms/page"
import ApplicationVoucherPage from "@/app/admin/(dashboard)/applications/[id]/voucher/page"
import robots from "@/app/robots"
import { PublicFooter } from "@/components/layout/public-footer"
import { WhatsAppFab } from "@/components/layout/whatsapp-fab"
import {
  parsePlannerUrlPrefill,
  type PlannerContextValue,
} from "@/components/planner/planner-context"
import { ReviewAndSubmitStep } from "@/components/planner/review-and-submit-step"
import { UmrahOptionBookingDrawer } from "@/components/public/booking/umrah-option-booking-drawer"
import {
  clampGroupTicketInitialPassengers,
  GroupTicketBookingModal,
} from "@/components/public/group-ticket-booking-modal"
import { StatusTracker } from "@/components/public/status-tracker"
import { UmrahFlightOptionsMatrix } from "@/components/public/umrah/umrah-flight-board"
import { resolvePublicVoucherByToken } from "@/components/public/voucher-loader"
import { FALLBACK_INDICATIVE_HAJJ_PACKAGES } from "@/components/seo/guides-hajj-data"
import {
  subscribeToStoredAttribution,
  UTM_UPDATED_EVENT,
} from "@/components/seo/utm-tracker"
import { BRAND_SOCIAL_URLS } from "@/lib/constants/brand"
import {
  computeVendorInfantRetailPricePkr,
  getMinHotelBedsForRoomType,
  MIN_HOTEL_BEDS_BY_ROOM_TYPE,
} from "@/lib/domain/vendor-sync"
import {
  parseHotelsFromCustomerPriceNotes,
  resolveGroupBookingItinerary,
} from "@/lib/domain/voucher-itinerary"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"
import { UTM_STORAGE_KEY } from "@/lib/seo/utm"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
} from "@/lib/umrah/flight-matrix-engine"
import { buildNextConfig } from "../../next.config"

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const PKG_ID = "11111111-1111-4111-8111-111111111111"
const DEP_ID = "22222222-2222-4222-8222-222222222222"
const TKT_ID = "33333333-3333-4333-8333-333333333333"
const APP_ID = "44444444-4444-4444-8444-444444444444"
const SECTOR_ID = "55555555-5555-4555-8555-555555555555"
const VEHICLE_ID = "66666666-6666-4666-8666-666666666666"

function makeFlightCardFixture(
  overrides: Partial<PublicFlightGroupCardDto> = {}
): PublicFlightGroupCardDto {
  return {
    packageId: PKG_ID,
    slug: "15-day-economy-umrah-lahore",
    title: "15-Day Economy Umrah from Lahore",
    tier: "economy",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 8,
    madinahNights: 6,
    departureId: DEP_ID,
    batchCode: "BATCH-2027-LHE",
    gatewayCode: "LHE",
    gatewayCityName: "Lahore",
    arrivalAirportCode: "JED",
    outboundDate: "2027-03-10",
    returnDate: "2027-03-24",
    airlineId: null,
    airlineName: "Saudia (SV)",
    airlineIataCode: "SV",
    airlineLogoUrl: null,
    outboundFlightNumber: "SV-735",
    returnFlightNumber: "SV-734",
    baggageAllowance: "40kg + 7kg",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    seatsRemaining: 12,
    totalSeats: 40,
    departureStatus: "open",
    isFeatured: true,
    lowestPricePkr: 295_000,
    optionCount: 2,
    infantPricePkr: 45_000,
    ...overrides,
  }
}

function makeFlightOptionFixture(
  overrides: Partial<PublicFlightHotelOptionDto> = {}
): PublicFlightHotelOptionDto {
  return {
    optionCode: "OPT-A1B2C3D4",
    title: "Voco Makkah & Al Eiman Ohud",
    makkahHotelName: "Voco Makkah",
    makkahStars: 5,
    makkahDistanceMeters: 1200,
    makkahDistanceLabel: "Shuttle Service",
    makkahRoad: "Ibrahim Al Khalil Road",
    makkahIsShuttle: true,
    makkahNights: 8,
    madinahHotelName: "Al Eiman Ohud Madinah",
    madinahStars: 3,
    madinahDistanceMeters: 350,
    madinahDistanceLabel: "350m walk",
    madinahRoad: "Markaziyah",
    madinahIsShuttle: false,
    madinahNights: 6,
    sharingPricePkr: 295_000,
    quintPricePkr: 315_000,
    quadPricePkr: 350_000,
    triplePricePkr: 390_000,
    doublePricePkr: 440_000,
    childWithoutBedPricePkr: 145_000,
    infantPricePkr: 45_000,
    lowestPositivePricePkr: 295_000,
    lowestPositiveRoomType: "sharing",
    ...overrides,
  }
}

function makeTicketFixture(
  overrides: Partial<PublicGroupTicketDto> = {}
): PublicGroupTicketDto {
  return {
    id: TKT_ID,
    ticketCode: "TKT-LHE-JED-27",
    category: "umrah",
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    isRoundTrip: true,
    airlineNameSnapshot: "Saudia (SV)",
    airline: {
      id: "77777777-7777-4777-8777-777777777777",
      name: "Saudia",
      iataCode: "SV",
      logoUrl: null,
    },
    departureCity: {
      id: "88888888-8888-4888-8888-888888888888",
      cityName: "Lahore",
      airportCode: "LHE",
    },
    outboundFlightNumber: "SV-735",
    outboundDate: "2027-04-01",
    outboundTime: "04:15",
    returnFlightNumber: "SV-734",
    returnDate: "2027-04-15",
    returnTime: "18:30",
    baggageAllowance: "30kg + 7kg",
    mealIncluded: true,
    adultPricePkr: 195_000,
    childPricePkr: 175_000,
    infantPricePkr: 35_000,
    seatsRemaining: 10,
    totalSeats: 25,
    status: "open",
    isFeatured: true,
    ...overrides,
  }
}

afterEach(() => {
  mockControls.pathname = "/"
  mockControls.searchParamsString = ""
  mockControls.rateLimitCalls = []
  mockControls.auditLogCalls = []
  mockControls.sentEmails = []
  mockControls.watchOverrides.clear()
  mockControls.nullUseStateTarget = null
  mockControls.nullUseStateCounter = 0
  mockControls.forceClientExternalStoreSnapshot = false
  mockControls.plannerOverride = null
  mockControls.pricingOverride = null
  mockControls.optionsQueryHandler = null
  mockControls.findFirstApplication = null
  mockControls.findManyZiyaratPlaces = []
  mockControls.selectResponses.clear()
  mockControls.hajjCountBehavior = { mode: "count", count: 0 }
  mockControls.executeQueue = []
  mockControls.inserts = []
  mockControls.updates = []
  mockControls.executes = []
  vi.unstubAllGlobals()
})

// ---------------------------------------------------------------------------
// AC-1: Instant Checkout statusPath, Un-Minted Token, /track & Pax Prefill
// ---------------------------------------------------------------------------
describe("Spec 0034 AC-1: Instant Checkout statusPath, Unpaid Token Gating & /track Quote Confirmation", () => {
  // covers: AC-1
  it("sets statusPath='/track?trackRef=...', leaves documentPortalPath null, and uses shared 'public:booking-submit' rate-limit namespace across umrah_package and group_ticket", async () => {
    mockControls.pricingOverride = {
      packageId: PKG_ID,
      packageTitle: "15-Day Economy Umrah from Lahore",
      packageMode: "with_flight",
      departureId: DEP_ID,
      departureDate: "2027-03-10",
      returnDate: "2027-03-24",
      departureCityId: null,
      airlineId: null,
      batchCode: "BATCH-2027-LHE",
      outboundFlightNumber: "SV-735",
      returnFlightNumber: "SV-734",
      optionCode: "OPT-A1B2C3D4",
      makkahHotelName: "Voco Makkah",
      madinahHotelName: "Al Eiman Ohud",
      durationDays: 15,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      supplierId: null,
      unitRetailPkr: 295_000,
      unitNetPkr: 260_000,
      infantRetailPkr: 45_000,
      infantNetPkr: 35_000,
      childWithoutBedRetailPkr: 145_000,
      childWithoutBedNetPkr: 120_000,
    }
    mockControls.selectResponses.set(schema.umrahPackageOptions, [
      {
        id: PKG_ID,
        flightGroupId: DEP_ID,
        optionCode: "OPT-A1B2C3D4",
        slug: "15-day-gold",
        title: "15-Day Gold",
        tier: "4_star",
        totalMakkahNights: 8,
        totalMadinahNights: 6,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        supplierId: null,
        sharingPkr: 295_000,
        quintPkr: 305_000,
        quadPkr: 315_000,
        triplePkr: 345_000,
        doublePkr: 395_000,
        cwbPkr: 145_000,
        infantPkr: 45_000,
        netSharingPkr: 260_000,
        netQuintPkr: 270_000,
        netQuadPkr: 280_000,
        netTriplePkr: 305_000,
        netDoublePkr: 350_000,
        netCwbPkr: 120_000,
        netInfantPkr: 35_000,
        isPublished: true,
        archivedAt: null,
        stayLegs: [
          {
            legOrder: 1,
            city: "makkah",
            hotelNameSnapshot: "Voco Makkah",
            starsSnapshot: 4,
            distanceMetersSnapshot: 1500,
            isShuttle: true,
            nights: 8,
          },
          {
            legOrder: 2,
            city: "madinah",
            hotelNameSnapshot: "Al Eiman Ohud",
            starsSnapshot: 4,
            distanceMetersSnapshot: 200,
            isShuttle: false,
            nights: 6,
          },
        ],
      },
    ])
    mockControls.selectResponses.set(schema.umrahFlightGroups, [
      {
        id: DEP_ID,
        batchCode: "BATCH-2027-LHE",
        packageMode: "with_flight",
        durationDays: 15,
        departureDate: "2027-03-10",
        returnDate: "2027-03-24",
        departureCityId: null,
        airlineId: null,
        supplierId: null,
        outboundFlightNo: "SV-735",
        returnFlightNo: "SV-734",
        totalSeats: 40,
        bookedSeats: 8,
        localUnconfirmedHolds: 0,
        status: "open",
        archivedAt: null,
      },
    ])

    const pkgRes = await createInstantCatalogBookingAction({
      kind: "umrah_package",
      packageId: PKG_ID,
      departureId: DEP_ID,
      optionCode: "OPT-A1B2C3D4",
      roomType: "sharing",
      adults: 2,
      children: 0,
      infants: 0,
      customerName: "Bilal Siddiqui",
      customerPhone: "03001234567",
      customerWhatsapp: "03001234567",
      customerCity: "Lahore",
      clientSubmissionId: "pkg_sub_001",
    })

    expect(pkgRes.success).toBe(true)
    expect(pkgRes.statusPath).toBe(
      `/track?trackRef=${encodeURIComponent(pkgRes.referenceNumber!)}`
    )
    expect(pkgRes.documentPortalPath).toBeNull()
    expect(mockControls.rateLimitCalls[0]?.namespace).toBe(
      "public:booking-submit"
    )

    const insertedPkgApp = mockControls.inserts.find(
      (i) => i.table === schema.applications
    )?.payload as Record<string, unknown> | undefined
    expect(insertedPkgApp?.status).toBe("quoted")
    expect(insertedPkgApp?.paymentStatus).toBe("unpaid")
    expect(insertedPkgApp?.documentPortalTokenHash).toBeUndefined()
    expect(insertedPkgApp?.documentPortalTokenEncrypted).toBeUndefined()

    mockControls.inserts = []
    mockControls.selectResponses.set(schema.groupTickets, [
      {
        id: TKT_ID,
        ticketCode: "TKT-LHE-JED-27",
        sector: "LHE-JED-LHE",
        airlineNameSnapshot: "Saudia (SV)",
        outboundFlightNumber: "SV-735",
        outboundDate: "2027-04-01",
        returnFlightNumber: "SV-734",
        returnDate: "2027-04-15",
        totalSeats: 25,
        bookedSeats: 5,
        status: "open",
        isActive: true,
        isRoundTrip: true,
        destinationCode: "JED",
        adultPricePkr: 195_000,
        childPricePkr: 175_000,
        infantPricePkr: 35_000,
        netAdultPkr: 170_000,
        netChildPkr: 150_000,
        netInfantPkr: 28_000,
        supplierId: null,
        departureCityId: null,
        airlineId: null,
      },
    ])

    const ticketRes = await createInstantCatalogBookingAction({
      kind: "group_ticket",
      ticketId: TKT_ID,
      adults: 2,
      children: 1,
      infants: 0,
      customerName: "Usman Tariq",
      customerPhone: "03214567890",
      customerWhatsapp: "03214567890",
      customerCity: "Lahore",
      clientSubmissionId: "tkt_sub_001",
    })

    expect(ticketRes.success).toBe(true)
    expect(ticketRes.statusPath).toBe(
      `/track?trackRef=${encodeURIComponent(ticketRes.referenceNumber!)}`
    )
    expect(ticketRes.documentPortalPath).toBeNull()
    expect(mockControls.rateLimitCalls[1]?.namespace).toBe(
      "public:booking-submit"
    )
  })

  // covers: AC-1
  it("enforces TOCTOU expectedAgreedTotalPkr check in respondToApplicationQuoteAction and confirms quote with status='quoted', zero seat deductions, and voucherUrl=null", async () => {
    mockControls.findFirstApplication = {
      id: APP_ID,
      referenceNumber: "ART-20270110-QTE01",
      status: "quoted",
      customerPhone: "+923001234567",
      customerWhatsapp: "+923001234567",
      agreedTotalPkr: 640_000,
      paymentStatus: "unpaid",
      groupPackageId: PKG_ID,
      groupDepartureId: DEP_ID,
      groupTicketId: null,
      voucherToken: null,
    }

    // 1. Stale expectedAgreedTotalPkr triggers TOCTOU guard and blocks update
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "quoted",
            adults: 2,
            children: 0,
            bed_and_seat_count: 2,
            agreed_total_pkr: 665_000,
            payment_status: "unpaid",
            group_package_id: PKG_ID,
            group_departure_id: DEP_ID,
            group_ticket_id: null,
            voucher_token: null,
          },
        ],
      },
    ]

    const staleRes = await respondToApplicationQuoteAction({
      referenceNumber: "ART-20270110-QTE01",
      customerPhone: "03001234567",
      decision: "accept",
      expectedAgreedTotalPkr: 640_000,
      _testIp: "198.51.100.81",
    })
    expect(staleRes.success).toBe(false)
    expect(staleRes.error).toMatch(/quotation amount has been updated/i)
    expect(mockControls.updates).toHaveLength(0)

    // 2. Matching expectedAgreedTotalPkr keeps status='quoted' without deducting seats
    mockControls.executeQueue = [
      {
        rows: [
          {
            id: APP_ID,
            status: "quoted",
            adults: 2,
            children: 0,
            bed_and_seat_count: 2,
            agreed_total_pkr: 640_000,
            payment_status: "unpaid",
            group_package_id: PKG_ID,
            group_departure_id: DEP_ID,
            group_ticket_id: null,
            voucher_token: null,
          },
        ],
      },
      {
        rows: [
          {
            id: DEP_ID,
            total_seats: 40,
            booked_seats: 10,
            status: "open",
          },
        ],
      },
    ]
    mockControls.selectResponses.set(schema.groupPackages, [{ isActive: true }])

    const acceptRes = await respondToApplicationQuoteAction({
      referenceNumber: "ART-20270110-QTE01",
      customerPhone: "03001234567",
      decision: "accept",
      expectedAgreedTotalPkr: 640_000,
      _testIp: "198.51.100.82",
    })

    expect(acceptRes).toEqual({
      success: true,
      status: "quoted",
      quoteAcceptedByCustomer: true,
      voucherUrl: null,
      voucherGateState: "unapproved",
    })

    const appUpdate = mockControls.updates.find(
      (u) => u.table === schema.applications
    )?.payload as Record<string, unknown> | undefined
    expect(appUpdate?.status).toBe("quoted")
    expect(mockControls.updates.filter((u) => u.table === schema.groupDepartures)).toHaveLength(0)
    expect(mockControls.updates.filter((u) => u.table === schema.groupTickets)).toHaveLength(0)
    expect(mockControls.auditLogCalls[0]?.action).toBe("pilgrim.quote.accepted")
    expect(
      (mockControls.auditLogCalls[0]?.after as Record<string, unknown>)
        ?.seatsLocked
    ).toBe(false)
  })

  // covers: AC-1
  it("renders unpaid drawer confirmation without /documents/ link and StatusTracker confirmed banner without re-prompting Accept Quotation", () => {
    // Render UmrahOptionBookingDrawer with confirmation (4th useState in UmrahOptionBookingForm = 2nd null useState)
    mockControls.nullUseStateTarget = {
      index: 2,
      value: {
        success: true,
        referenceNumber: "ART-20270110-QTE01",
        agreedTotalPkr: 590_000,
        statusPath: "/track?trackRef=ART-20270110-QTE01",
        documentPortalPath: null,
        whatsappHref: "https://wa.me/923274029701?text=Test",
      },
    }
    mockControls.nullUseStateCounter = 0

    let drawerHtml = ""
    try {
      drawerHtml = renderToStaticMarkup(
        <UmrahOptionBookingDrawer
          open
          onOpenChange={vi.fn()}
          flight={makeFlightCardFixture()}
          option={makeFlightOptionFixture()}
          initialRoomType="sharing"
        />
      )
    } finally {
      mockControls.nullUseStateTarget = null
      mockControls.nullUseStateCounter = 0
    }

    expect(drawerHtml).toContain("Track Booking &amp; Deposit Instructions")
    expect(drawerHtml).toContain(
      "Passport upload opens once our desk verifies your deposit."
    )
    expect(drawerHtml).toContain("/track?trackRef=ART-20270110-QTE01")
    expect(drawerHtml).not.toContain("/documents/")

    // Render StatusTracker when quoteAcceptedByCustomer === true (2nd null useState = lookupData)
    const quotedStatusSummary = {
      version: 1,
      presetMode: "group_package",
      visaTotalPkr: 84_000,
      flightsTotalPkr: 0,
      makkahHotelTotalPkr: 0,
      madinahHotelTotalPkr: 0,
      transportTotalPkr: 0,
      ziyaratTotalPkr: 0,
      consolidatedPackageTotalPkr: 506_000,
      discountPkr: 0,
      grandTotalPkr: 590_000,
      depositRequiredPkr: 150_000,
      amountPaidPkr: 0,
      paymentStatus: "unpaid",
      validUntil: null,
      quoteNotesCustomer: null,
      quotationPdfUrl: null,
      quotedAt: new Date("2027-01-10T11:00:00Z"),
    }
    mockControls.nullUseStateTarget = {
      index: 2,
      value: {
        success: true,
        quote: quotedStatusSummary,
        application: {
          referenceNumber: "ART-20270110-QTE01",
          source: "group_booking",
          presetMode: "group_package",
          status: "quoted",
          customerName: "Bilal Siddiqui",
          customerCity: "Lahore",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          includeVisa: true,
          includeFlights: true,
          includeHotels: true,
          includeTransport: true,
          includeZiyarat: true,
          ksaArrivalDate: "2027-03-10",
          ksaDepartureDate: "2027-03-24",
          totalKsaDays: 15,
          citySequence: "makkah_madinah",
          entryAirport: "JED",
          exitAirport: "MED",
          calculatedVisaTier: "short_term",
          calculatedVisaTotalPkr: 84_000,
          createdAt: new Date("2027-01-10T10:00:00Z"),
          quoteSentAt: new Date("2027-01-10T11:00:00Z"),
          decisionAt: new Date("2027-01-10T12:00:00Z"),
          approvedAt: null,
          quoteAcceptedByCustomer: true,
          revisionNotesCustomer: null,
          voucherUrl: null,
          voucherGateState: "unapproved",
          selectedRoomType: "sharing",
          selectedHotelOptionCode: "OPT-A1B2C3D4",
          groupHotelSummary: null,
          groupTicket: null,
          hotelStays: [],
          transportSegments: [],
          ziyaratPlaces: [],
          departureCity: null,
          preferredAirline: null,
          groupPackage: null,
          groupDeparture: null,
          latestQuote: quotedStatusSummary,
          documentPortal: {
            unlocked: false,
            reason: "unapproved",
            portalPath: null,
          },
        },
      },
    }
    mockControls.nullUseStateCounter = 0

    let trackerHtml = ""
    try {
      trackerHtml = renderToStaticMarkup(<StatusTracker variant="standalone" />)
    } finally {
      mockControls.nullUseStateTarget = null
      mockControls.nullUseStateCounter = 0
    }

    expect(trackerHtml).toContain("Quotation Confirmed by Pilgrim")
    expect(trackerHtml).toContain("Share Deposit Receipt on WhatsApp")
    expect(trackerHtml).not.toContain("Accept Official Quotation")
    expect(trackerHtml).not.toContain("Accept Quotation")
  })

  // covers: AC-1
  it("clamps GroupTicketBookingModal initialPassengers safely against seatsRemaining and renders hydrated passenger counts", () => {
    expect(
      clampGroupTicketInitialPassengers(
        { adults: 5, children: 3, infants: 6 },
        3
      )
    ).toEqual({
      adults: 3,
      children: 0,
      infants: 3,
    })

    const modalHtml = renderToStaticMarkup(
      <GroupTicketBookingModal
        open
        hideTrigger
        ticket={makeTicketFixture({ seatsRemaining: 5 })}
        initialPassengers={{ adults: 2, children: 2, infants: 1 }}
      />
    )
    expect(modalHtml).toContain("Seats Required: 4 of 5 open (Total Passports: 5)")
    // 2 * 195,000 + 2 * 175,000 + 1 * 35,000 = 775,000
    expect(modalHtml).toContain("PKR 775,000")
  })
})

// ---------------------------------------------------------------------------
// AC-2: Room Occupancy Minimums, childrenWithoutBed Math & Infant Markup
// ---------------------------------------------------------------------------
describe("Spec 0034 AC-2: Private Room Minimums, Child-Without-Bed Stepper & Infant Retail Markup", () => {
  // covers: AC-2
  it("enforces MIN_HOTEL_BEDS_BY_ROOM_TYPE and getMinHotelBedsForRoomType across all 5 room tiers", () => {
    expect(MIN_HOTEL_BEDS_BY_ROOM_TYPE).toEqual({
      sharing: 1,
      double: 2,
      triple: 3,
      quad: 4,
      quint: 5,
    })
    expect(getMinHotelBedsForRoomType("sharing")).toBe(1)
    expect(getMinHotelBedsForRoomType("double")).toBe(2)
    expect(getMinHotelBedsForRoomType("triple")).toBe(3)
    expect(getMinHotelBedsForRoomType("QUAD")).toBe(4)
    expect(getMinHotelBedsForRoomType("Quint")).toBe(5)
    expect(getMinHotelBedsForRoomType("unknown_tier")).toBe(1)
  })

  // covers: AC-2
  it("computes computeVendorInfantRetailPricePkr with zero for null/<=0 and strict > netCostPkr for percentage and fixed_pkr modes", () => {
    expect(computeVendorInfantRetailPricePkr(null, "percentage", 15)).toBe(0)
    expect(computeVendorInfantRetailPricePkr(undefined, "fixed_pkr", 20_000)).toBe(
      0
    )
    expect(computeVendorInfantRetailPricePkr(0, "percentage", 15)).toBe(0)
    expect(computeVendorInfantRetailPricePkr(-12_000, "fixed_pkr", 10_000)).toBe(
      0
    )

    const pctRetail = computeVendorInfantRetailPricePkr(
      32_000,
      "percentage",
      15
    )
    expect(pctRetail).toBe(36_800)
    expect(pctRetail).toBeGreaterThan(32_000)

    const fixedRetail = computeVendorInfantRetailPricePkr(
      32_000,
      "fixed_pkr",
      20_000
    )
    expect(fixedRetail).toBe(37_000)
    expect(fixedRetail).toBeGreaterThan(32_000)
  })

  // covers: AC-2
  it("renders under-occupied private room alert and Children (No Bed, 2-11 yrs) stepper with live subtotal in UmrahOptionBookingDrawer", () => {
    const flightOneSeat = makeFlightCardFixture({ seatsRemaining: 1 })
    const option = makeFlightOptionFixture({
      sharingPricePkr: 295_000,
      quadPricePkr: 350_000,
      childWithoutBedPricePkr: 145_000,
      infantPricePkr: 45_000,
    })

    const underOccupiedHtml = renderToStaticMarkup(
      <UmrahOptionBookingDrawer
        open
        onOpenChange={vi.fn()}
        flight={flightOneSeat}
        option={option}
        initialRoomType="quad"
      />
    )

    expect(underOccupiedHtml).toContain("Quad Room Requires 4+ Bed Travellers")
    expect(underOccupiedHtml).toContain("Set to 4 Adults")
    expect(underOccupiedHtml).toContain("Switch to Sharing")
    expect(underOccupiedHtml).toContain('href="/custom-umrah"')
    expect(underOccupiedHtml).toContain("Children (No Bed, 2-11 yrs)")

    // Simulate updated stepper counts via useWatch overrides -> verify live PKR subtotal updates
    mockControls.watchOverrides.set("roomType", "quad")
    mockControls.watchOverrides.set("adults", 2)
    mockControls.watchOverrides.set("children", 2)
    mockControls.watchOverrides.set("childrenWithoutBed", 1)
    mockControls.watchOverrides.set("infants", 1)

    let subtotalHtml = ""
    try {
      subtotalHtml = renderToStaticMarkup(
        <UmrahOptionBookingDrawer
          open
          onOpenChange={vi.fn()}
          flight={makeFlightCardFixture({ seatsRemaining: 10 })}
          option={option}
          initialRoomType="quad"
        />
      )
    } finally {
      mockControls.watchOverrides.clear()
    }

    // 4 beds * 350,000 (1,400,000) + 1 CNB * 145,000 + 1 Infant * 45,000 = 1,590,000
    expect(subtotalHtml).toContain("1 Child (No Bed)")
    expect(subtotalHtml).toContain("PKR 1,400,000")
    expect(subtotalHtml).toContain("PKR 145,000")
    expect(subtotalHtml).toContain("PKR 45,000")
    expect(subtotalHtml).toContain("PKR 1,590,000")
  })
})

// ---------------------------------------------------------------------------
// AC-3: Multi-Batch departureId API Overrides & ISR [slug] Matrix
// ---------------------------------------------------------------------------
describe("Spec 0034 AC-3: Multi-Batch departureId Price Overrides & Static ISR [slug] Matrix", () => {
  // covers: AC-3
  it("parses departureId UUID in /api/public/umrah-flights/[slug]/options and passes it to queryPublicFlightHotelOptions", async () => {
    let capturedSlug = ""
    let capturedOpts: Record<string, unknown> = {}

    mockControls.optionsQueryHandler = async (slug, opts) => {
      capturedSlug = slug
      capturedOpts = opts
      return {
        flight: makeFlightCardFixture({ departureId: DEP_ID }),
        totalMatching: 1,
        options: [makeFlightOptionFixture({ quadPricePkr: 368_000 })],
      }
    }

    const req = new NextRequest(
      `https://alramlahtravels.com/api/public/umrah-flights/15-day-economy-umrah-lahore/options?departureId=${DEP_ID}&roomType=quad&limit=50`
    )
    const res = await flightOptionsGetHandler(req, {
      params: Promise.resolve({ slug: "15-day-economy-umrah-lahore" }),
    })

    expect(res.status).toBe(200)
    expect(capturedSlug).toBe("15-day-economy-umrah-lahore")
    expect(capturedOpts.departureId).toBe(DEP_ID)
    expect(capturedOpts.roomType).toBe("quad")

    const body = (await res.json()) as {
      success: boolean
      flight: { departureId: string }
      options: Array<{ quadPricePkr: number }>
    }
    expect(body.success).toBe(true)
    expect(body.flight.departureId).toBe(DEP_ID)
    expect(body.options[0]?.quadPricePkr).toBe(368_000)

    const badReq = new NextRequest(
      "https://alramlahtravels.com/api/public/umrah-flights/15-day-economy-umrah-lahore/options?departureId=not-a-uuid"
    )
    const badRes = await flightOptionsGetHandler(badReq, {
      params: Promise.resolve({ slug: "15-day-economy-umrah-lahore" }),
    })
    expect(badRes.status).toBe(400)
  })

  // covers: AC-3
  it("keeps umrah-packages/[slug]/page.tsx free of searchParams await while mounting #reserve-seats, Suspense ?opt= hydrator, and art:select-batch listener", () => {
    const slugPageSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/(public)/umrah-packages/[slug]/page.tsx"),
      "utf8"
    )
    expect(slugPageSrc).toContain("export const revalidate = 3600")
    expect(slugPageSrc).not.toMatch(/await\s+(?:props\.)?searchParams/)
    expect(slugPageSrc).toContain("<UmrahFlightOptionsMatrix")

    const boardSrc = fs.readFileSync(
      path.join(WEB_ROOT, "components/public/umrah/umrah-flight-board.tsx"),
      "utf8"
    )
    expect(boardSrc).toContain("<OptionCodeQueryHydrator")
    expect(boardSrc).toContain('"art:select-batch"')

    mockControls.searchParamsString = "opt=OPT-A1B2C3D4"
    const matrixHtml = renderToStaticMarkup(
      <UmrahFlightOptionsMatrix
        flight={makeFlightCardFixture()}
        options={[makeFlightOptionFixture({ optionCode: "OPT-A1B2C3D4" })]}
        totalMatching={1}
        highlightedOptionCode="OPT-A1B2C3D4"
        agencyWhatsapp="03274029701"
      />
    )
    expect(matrixHtml).toContain('id="reserve-seats"')
    expect(matrixHtml).toContain("Voco Makkah")
  })
})

// ---------------------------------------------------------------------------
// AC-4: Voucher Itinerary Hydration, Verified Ledger Strictness, Arabic & /track
// ---------------------------------------------------------------------------
describe("Spec 0034 AC-4: Group Voucher Hydration, Strict verifiedLedgerPaid > 0, ArabicText & /track Breakdown", () => {
  // covers: AC-4
  it("hydrates Makkah/Madinah hotels from multiHotelOptions, customerPriceNotes, and snapshots plus groupTicket flight details without leaking net/SAR keys", () => {
    const parsedModern = parseHotelsFromCustomerPriceNotes(
      "Group Package: 15D Umrah [Option OPT-1234ABCD: Hilton Convention Makkah & Dallah Taibah Madinah] (Room Tier: QUAD)"
    )
    expect(parsedModern).toEqual({
      optionCode: "OPT-1234ABCD",
      optionLabel: "Hilton Convention Makkah & Dallah Taibah Madinah",
      makkahHotelName: "Hilton Convention Makkah",
      madinahHotelName: "Dallah Taibah Madinah",
    })

    const parsedLegacy = parseHotelsFromCustomerPriceNotes(
      "Legacy summary [Gold Tier (Makkah Clock Tower / Anwar Al Madinah)]"
    )
    expect(parsedLegacy).toEqual({
      optionCode: null,
      optionLabel: "Gold Tier",
      makkahHotelName: "Makkah Clock Tower",
      madinahHotelName: "Anwar Al Madinah",
    })

    // Tier 1: multiHotelOptions
    const multiResolved = resolveGroupBookingItinerary({
      groupPackage: {
        id: PKG_ID,
        title: "15-Day Gold",
        makkahNights: 8,
        madinahNights: 6,
        multiHotelOptions: [
          {
            pkgCode: "OPT-MULTI-01",
            label: "Swissotel & Anwar",
            makkahHotelName: "Swissotel Al Maqam Makkah",
            makkahDistance: "0m Courtyard",
            makkahShuttle: false,
            madinahHotelName: "Anwar Al Madinah Movenpick",
            madinahDistance: "50m Markaziyah",
            madinahShuttle: false,
          },
        ],
      },
      selectedHotelOptionCode: "OPT-MULTI-01",
      selectedRoomType: "quad",
      groupDeparture: {
        batchCode: "BATCH-2027-LHE",
        departureDate: "2027-03-10",
        returnDate: "2027-03-24",
        outboundFlightNumber: "SV-735",
        returnFlightNumber: "SV-734",
        baggageAllowance: "40kg + 7kg",
        departureCity: { cityName: "Lahore", airportCode: "LHE" },
      },
      preferredAirline: { name: "Saudia", iataCode: "SV" },
    })

    expect(multiResolved.makkahHotel?.hotelName).toBe(
      "Swissotel Al Maqam Makkah"
    )
    expect(multiResolved.madinahHotel?.hotelName).toBe(
      "Anwar Al Madinah Movenpick"
    )
    expect(multiResolved.flight?.outboundFlightNumber).toBe("SV-735")
    expect(multiResolved.selectedRoomTierLabel).toBe("Quad Room (4-Bed)")

    // Tier 4 fallback + groupTicket flight details
    const ticketAndSnapshotResolved = resolveGroupBookingItinerary({
      groupPackage: {
        id: PKG_ID,
        makkahNights: 7,
        madinahNights: 7,
        makkahHotelNameSnapshot: "Voco Makkah Snapshot",
        madinahHotelNameSnapshot: "Frontel Madinah Snapshot",
      },
      selectedRoomType: "sharing",
      groupTicket: {
        ticketCode: "TKT-ISB-MED-01",
        sector: "ISB-MED-ISB",
        airlineNameSnapshot: "Pakistan International Airlines",
        outboundFlightNumber: "PK-741",
        outboundDate: "2027-05-01",
        outboundTime: "02:30",
        returnFlightNumber: "PK-742",
        returnDate: "2027-05-15",
        returnTime: "16:15",
        pnrCode: "PNR789",
        baggageAllowance: "30kg",
        mealIncluded: true,
        isRoundTrip: true,
      },
    })

    expect(ticketAndSnapshotResolved.makkahHotel?.hotelName).toBe(
      "Voco Makkah Snapshot"
    )
    expect(ticketAndSnapshotResolved.madinahHotel?.hotelName).toBe(
      "Frontel Madinah Snapshot"
    )
    expect(ticketAndSnapshotResolved.flight?.kind).toBe("group_ticket")
    expect(ticketAndSnapshotResolved.flight?.ticketCode).toBe("TKT-ISB-MED-01")
    expect(ticketAndSnapshotResolved.flight?.outboundFlightNumber).toBe("PK-741")

    const serialized = JSON.stringify({
      multiResolved,
      ticketAndSnapshotResolved,
    })
    expect(serialized).not.toMatch(/net[A-Za-z]*Pkr|PriceSar|supplier/i)
  })

  // covers: AC-4
  it("enforces verifiedLedgerPaid > 0 in resolvePublicVoucherByToken without depositRequiredPkr inflation and wraps ArabicText on admin voucher", async () => {
    const validToken = "tok_verified_ledger_strict_check_0001"
    mockControls.findFirstApplication = {
      id: APP_ID,
      referenceNumber: "ART-20270110-VCH01",
      source: "group_booking",
      status: "approved",
      customerName: "Zainab Farooq",
      customerPhone: "+923001234567",
      customerCity: "Lahore",
      adults: 2,
      children: 0,
      infants: 0,
      totalPassportCount: 2,
      bedAndSeatCount: 2,
      includeVisa: true,
      includeFlights: true,
      includeHotels: true,
      includeTransport: true,
      includeZiyarat: true,
      ksaArrivalDate: "2027-03-10",
      ksaDepartureDate: "2027-03-24",
      totalKsaDays: 15,
      entryAirport: "JED",
      exitAirport: "MED",
      calculatedVisaTier: "short_term",
      decisionAt: new Date("2027-01-11T10:00:00Z"),
      agreedTotalPkr: 500_000,
      depositRequiredPkr: 150_000,
      amountPaidPkr: 150_000,
      paymentStatus: "deposit_paid",
      voucherToken: validToken,
      customerPriceNotes:
        "Group Package: 15-Day Gold [Option OPT-G01: Voco Makkah & Dallah Taibah]",
      selectedHotelOptionCode: "OPT-G01",
      selectedRoomType: "quad",
      selectedZiyaratPlaceIds: ["aaaaaaaa-1111-4111-8111-111111111111"],
      departureCity: { cityName: "Lahore", airportCode: "LHE" },
      preferredAirline: { name: "Saudia", iataCode: "SV" },
      hotelStays: [],
      transportSegments: [],
      packageOption: {
        id: PKG_ID,
        title: "15-Day Gold",
        totalMakkahNights: 8,
        totalMadinahNights: 6,
        stayLegs: [
          {
            legOrder: 1,
            city: "makkah",
            hotelNameSnapshot: "Voco Makkah",
            starsSnapshot: 4,
            distanceMetersSnapshot: 1500,
            isShuttle: true,
            nights: 8,
          },
          {
            legOrder: 2,
            city: "madinah",
            hotelNameSnapshot: "Dallah Taibah",
            starsSnapshot: 4,
            distanceMetersSnapshot: 100,
            isShuttle: false,
            nights: 6,
          },
        ],
      },
      flightGroup: {
        batchCode: "BATCH-2027-LHE",
        packageMode: "with_flight",
        departureDate: "2027-03-10",
        returnDate: "2027-03-24",
        outboundFlightNo: "SV-735",
        returnFlightNo: "SV-734",
        departureCity: { cityName: "Lahore", airportCode: "LHE" },
        airline: { name: "Saudia", iataCode: "SV" },
      },
      groupTicket: null,
    }
    mockControls.findManyZiyaratPlaces = [
      {
        id: "aaaaaaaa-1111-4111-8111-111111111111",
        name: "Jabal al-Noor",
        arabicName: "جبل النور",
        city: "makkah",
      },
    ]

    // covers: AC-7
    // 1. verifiedTotal === 0 -> strictly 403 awaiting_deposit despite application.paymentStatus='deposit_paid'
    mockControls.selectResponses.set(schema.applicationPayments, [
      {
        amountPkr: 0,
        entryType: "payment",
        verifiedAt: null,
        voidedAt: null,
      },
    ])
    const blockedRes = await resolvePublicVoucherByToken(validToken)
    expect(blockedRes).toMatchObject({
      allowed: false,
      httpStatus: 403,
      reason: "awaiting_deposit",
    })

    // 2. verifiedTotal === 120,000 (< depositRequiredPkr 150,000) -> exact recordedPaid=120,000 (never inflated!)
    mockControls.selectResponses.set(schema.applicationPayments, [
      {
        amountPkr: 120_000,
        entryType: "payment",
        verifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        voidedAt: null,
      },
    ])
    const unlockedRes = await resolvePublicVoucherByToken(validToken)
    expect(unlockedRes.allowed).toBe(true)
    if (unlockedRes.allowed) {
      expect(unlockedRes.httpStatus).toBe(200)
      expect(unlockedRes.amountPaidPkr).toBe(120_000)
      expect(unlockedRes.balanceDuePkr).toBe(380_000)
      expect(unlockedRes.application.groupItinerary.makkahHotel?.hotelName).toBe(
        "Voco Makkah"
      )
    }

    // 3. Admin voucher page enforces verifiedLedgerSum >= depositRequiredPkr and wraps ArabicText lang="ar" dir="rtl"
    mockControls.findFirstApplication = {
      ...mockControls.findFirstApplication,
      depositRequiredPkr: 100_000,
    }
    const adminPageEl = await ApplicationVoucherPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const adminVoucherHtml = renderToStaticMarkup(adminPageEl)
    expect(adminVoucherHtml).toContain('lang="ar"')
    expect(adminVoucherHtml).toContain('dir="rtl"')
    expect(adminVoucherHtml).toContain("سفريات الرملة")
    expect(adminVoucherHtml).toContain("جبل النور")
    expect(adminVoucherHtml).toContain("120,000")
  })

  // covers: AC-4
  it("splits lookupApplicationStatus totals cleanly across flights_only, transport_only, madinah_only, and group_booking without mislabeling into makkahHotelTotalPkr", async () => {
    const scenarios = [
      {
        presetMode: "flights_only",
        source: "custom_builder",
        citySequence: null,
        includeVisa: false,
        includeFlights: true,
        includeHotels: false,
        includeTransport: false,
        includeZiyarat: false,
        expectedKey: "flightsTotalPkr" as const,
      },
      {
        presetMode: "transport_only",
        source: "custom_builder",
        citySequence: null,
        includeVisa: false,
        includeFlights: false,
        includeHotels: false,
        includeTransport: true,
        includeZiyarat: false,
        expectedKey: "transportTotalPkr" as const,
      },
      {
        presetMode: "hotels_only",
        source: "custom_builder",
        citySequence: "madinah_only",
        includeVisa: false,
        includeFlights: false,
        includeHotels: true,
        includeTransport: false,
        includeZiyarat: false,
        expectedKey: "madinahHotelTotalPkr" as const,
      },
      {
        presetMode: "group_package",
        source: "group_booking",
        citySequence: null,
        includeVisa: true,
        includeFlights: true,
        includeHotels: true,
        includeTransport: true,
        includeZiyarat: true,
        expectedKey: "consolidatedPackageTotalPkr" as const,
      },
    ]

    for (const s of scenarios) {
      mockControls.findFirstApplication = {
        id: APP_ID,
        referenceNumber: "ART-20270110-SPT01",
        source: s.source,
        presetMode: s.presetMode,
        status: "quoted",
        customerName: "Salman Khan",
        customerPhone: "+923001234567",
        customerWhatsapp: "+923001234567",
        customerCity: "Lahore",
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        includeVisa: s.includeVisa,
        includeFlights: s.includeFlights,
        includeHotels: s.includeHotels,
        includeTransport: s.includeTransport,
        includeZiyarat: s.includeZiyarat,
        ksaArrivalDate: "2027-03-10",
        ksaDepartureDate: "2027-03-20",
        totalKsaDays: 11,
        citySequence: s.citySequence,
        entryAirport: "JED",
        exitAirport: "MED",
        calculatedVisaTier: null,
        calculatedVisaTotalPkr: 0,
        agreedTotalPkr: 220_000,
        depositRequiredPkr: 50_000,
        amountPaidPkr: 0,
        paymentStatus: "unpaid",
        createdAt: new Date("2027-01-10T10:00:00Z"),
        quoteSentAt: new Date("2027-01-10T11:00:00Z"),
        decisionAt: null,
        approvedAt: null,
        revisionNotesCustomer: null,
        customerPriceNotes: null,
        voucherToken: null,
        documentPortalTokenEncrypted: null,
        selectedRoomType: null,
        selectedHotelOptionCode: null,
        selectedZiyaratPlaceIds: [],
        hotelStays: [],
        transportSegments: [],
        groupPackage: null,
        groupDeparture: null,
        groupTicket: null,
        departureCity: null,
        preferredAirline: null,
      }

      const res = await lookupApplicationStatus({
        referenceNumber: "ART-20270110-SPT01",
        customerPhone: "03001234567",
        _testIp: "198.51.100.88",
      })
      expect(res.success).toBe(true)
      const quote = res.quote
      expect(quote).toBeDefined()
      expect(quote?.makkahHotelTotalPkr).toBe(0)
      expect(quote?.[s.expectedKey]).toBe(220_000)
    }
  })
})

// ---------------------------------------------------------------------------
// AC-5: Custom Builder Guards, 8 Gateways, Visa BRN Checkbox, Luggage & UTMs
// ---------------------------------------------------------------------------
describe("Spec 0034 AC-5: Builder URL Prefills (8 Gateways), Guards, Visa BRN Checkbox, Luggage Sizing & Reactive UTMs", () => {
  // covers: AC-5
  it("hydrates arrivalDate, nights -> departureDate, pax, includeZiyarat, and all 8 gateway codes while rejecting unknown codes", () => {
    const prefill = parsePlannerUrlPrefill(
      "?arrivalDate=2027-03-10&nights=14&adults=4&children=2&infants=1&includeZiyarat=1&departureCity=SKT"
    )
    expect(prefill.hasAnyOverride).toBe(true)
    expect(prefill.arrivalDate).toBe("2027-03-10")
    expect(prefill.departureDate).toBe("2027-03-24")
    expect(prefill.nights).toBe(14)
    expect(prefill.adults).toBe(4)
    expect(prefill.children).toBe(2)
    expect(prefill.infants).toBe(1)
    expect(prefill.includeZiyarat).toBe(true)
    expect(prefill.departureCity).toBe("SKT")

    const supportedGateways = [
      "LHE",
      "KHI",
      "ISB",
      "MUX",
      "SKT",
      "PEW",
      "UET",
      "LYP",
    ] as const
    for (const code of supportedGateways) {
      const gwPrefill = parsePlannerUrlPrefill(`?departureCity=${code}`)
      expect(gwPrefill.departureCity).toBe(code)
      expect(gwPrefill.hasAnyOverride).toBe(true)
    }

    const rejected = parsePlannerUrlPrefill("?departureCity=XXX")
    expect(rejected.departureCity).toBeUndefined()
    expect(rejected.hasAnyOverride).toBe(false)
  })

  // covers: AC-5
  it("enforces setDepartureDate validation order prior to non-hotel early return and renders #lead-visa-brn-confirm in ReviewAndSubmitStep", () => {
    const plannerSrc = fs.readFileSync(
      path.join(WEB_ROOT, "components/planner/planner-context.tsx"),
      "utf8"
    )
    const fnStart = plannerSrc.indexOf("const setDepartureDate = useCallback(")
    const fnBody = plannerSrc.slice(fnStart, fnStart + 700)
    const dateGuardIdx = fnBody.indexOf("if (!isStrictIsoCalendarDate(newDepDate))")
    const stayDaysGuardIdx = fnBody.indexOf("if (totalStayDays < 1)")
    const nonHotelReturnIdx = fnBody.indexOf(
      "if (!hasCityLegs || stays.length === 0)"
    )
    expect(dateGuardIdx).toBeGreaterThan(-1)
    expect(stayDaysGuardIdx).toBeGreaterThan(dateGuardIdx)
    expect(nonHotelReturnIdx).toBeGreaterThan(stayDaysGuardIdx)

    const minimalPlannerContext: PlannerContextValue = {
      catalog: {
        visaRates: [],
        hotels: [],
        vehicles: [],
        transportSectors: [],
        ziyaratPlaces: [],
        airlines: [],
        departureCities: [],
      },
      presetMode: "visa_only",
      pillars: {
        visa: true,
        flights: false,
        hotels: false,
        transport: false,
        ziyarat: false,
      },
      hasCityLegs: false,
      dates: {
        arrivalDate: "2027-04-01",
        departureDate: "2027-04-15",
        totalKsaDays: 15,
      },
      travellers: {
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
      },
      itinerary: {
        citySequence: "makkah_madinah",
        entryAirport: "JED",
        exitAirport: "MED",
        stays: [],
      },
      flights: {
        departureCityId: "",
        routeType: "direct",
        cabinClass: "economy",
        preferredAirlineId: "",
      },
      transport: {
        useSameVehicle: true,
        globalVehicleId: "",
        segments: [],
        stationTransfers: [],
      },
      ziyarat: {
        scope: "both",
        selectedPlaceIds: [],
        fallbackVehicleId: "",
      },
      contactDraft: {
        customerName: "",
        customerPhone: "",
        customerWhatsapp: "",
        customerCity: "Lahore",
        cityTouched: false,
        customerEmail: "",
        specialRequests: "",
        sameAsPhone: true,
      },
      derived: {
        totalNights: 14,
        daysRemainingUnallocated: 0,
        steps: [],
        activeStepId: "review",
        isVisaOnly: true,
        isInstantCheckoutEligible: true,
        visaCalc: {
          tier: "short_term",
          totalKsaDays: 15,
          pricePerPassportPkr: 42_000,
          totalVisaCostPkr: 84_000,
        },
        selectedMakkahHotels: [],
        selectedMadinahHotels: [],
        leadVehicle: undefined,
      },
      clientSubmissionId: "review_sub_001",
      activeStepId: "review",
      applyPresetMode: vi.fn(),
      togglePillar: vi.fn(),
      setArrivalDate: vi.fn(),
      setDepartureDate: vi.fn(),
      updateTravellers: vi.fn(),
      setCitySequence: vi.fn(),
      setEntryAirport: vi.fn(),
      setExitAirport: vi.fn(),
      addStay: vi.fn(),
      removeStay: vi.fn(),
      updateStay: vi.fn(),
      updateFlights: vi.fn(),
      setUseSameVehicle: vi.fn(),
      setGlobalVehicleId: vi.fn(),
      updateTransportSegment: vi.fn(),
      updateStationTransfer: vi.fn(),
      setZiyaratScope: vi.fn(),
      setZiyaratFallbackVehicleId: vi.fn(),
      toggleZiyaratPlace: vi.fn(),
      updateContactDraft: vi.fn(),
      goToStep: vi.fn(),
      nextStep: vi.fn(),
      prevStep: vi.fn(),
      resetSubmissionSession: vi.fn(),
      resetAll: vi.fn(),
      applyAiProposal: vi.fn(),
    }
    mockControls.plannerOverride = minimalPlannerContext as unknown as Record<
      string,
      unknown
    >

    const reviewHtml = renderToStaticMarkup(<ReviewAndSubmitStep />)
    expect(reviewHtml).toContain('id="lead-visa-brn-confirm"')
    expect(reviewHtml).toContain("Nusuk-verified hotel BRN")
  })

  // covers: AC-5
  it("passes luggageCapacity in submitCustomApplication transport vehicleQuantity sizing and reacts WhatsAppFab to art:utm-updated", async () => {
    // 5 passengers, vehicle has seatCapacity=7 BUT luggageCapacity=4 -> requires 2 vehicles!
    mockControls.selectResponses.set(schema.vehicles, [
      {
        id: VEHICLE_ID,
        name: "VIP SUV",
        category: "suv",
        bookingMode: "private_only",
        seatCapacity: 7,
        luggageCapacity: 4,
        isActive: true,
      },
    ])
    mockControls.selectResponses.set(schema.transportSectors, [
      {
        id: SECTOR_ID,
        code: "JED_MAK",
        label: "Jeddah Airport -> Makkah",
        isActive: true,
      },
    ])

    const customRes = await submitCustomApplication({
      clientSubmissionId: "luggage_test_001",
      presetMode: "transport_only",
      includeVisa: false,
      includeFlights: false,
      includeHotels: false,
      includeTransport: true,
      includeZiyarat: false,
      passengers: { adults: 5, children: 0, infants: 0 },
      ksaArrivalDate: "2027-06-01",
      ksaDepartureDate: "2027-06-10",
      transportSegments: [
        {
          segmentOrder: 1,
          sectorId: SECTOR_ID,
          serviceType: "private",
          vehicleId: VEHICLE_ID,
          scheduledDate: "2027-06-01",
        },
      ],
      contact: {
        customerName: "Tariq Mahmood",
        customerPhone: "03001234567",
        customerCity: "Lahore",
      },
      _testIp: "198.51.100.89",
    })

    expect(customRes.success).toBe(true)
    const segInserts = mockControls.inserts.find(
      (i) => i.table === schema.applicationTransportSegments
    )?.payload as Array<{ vehicleQuantity: number }> | undefined
    expect(segInserts?.[0]?.vehicleQuantity).toBe(2)

    // Verify WhatsAppFab subscription & reactive UTM attribution link
    const listeners = new Map<string, Set<EventListener>>()
    const sessionStore = new Map<string, string>([
      [
        UTM_STORAGE_KEY,
        JSON.stringify({
          utmSource: "chatgpt",
          utmCampaign: "ramadan_2027",
          landingPage: "/umrah-packages",
        }),
      ],
    ])

    vi.stubGlobal("window", {
      addEventListener: (type: string, cb: EventListener) => {
        const set = listeners.get(type) ?? new Set()
        set.add(cb)
        listeners.set(type, set)
      },
      removeEventListener: (type: string, cb: EventListener) => {
        listeners.get(type)?.delete(cb)
      },
      sessionStorage: {
        getItem: (k: string) => sessionStore.get(k) ?? null,
        setItem: (k: string, v: string) => sessionStore.set(k, v),
      },
    })

    const onChange = vi.fn()
    const unsubscribe = subscribeToStoredAttribution(onChange)
    expect(UTM_UPDATED_EVENT).toBe("art:utm-updated")
    expect(listeners.get("art:utm-updated")?.size).toBe(1)

    for (const cb of listeners.get("art:utm-updated") ?? []) {
      cb(new Event("art:utm-updated"))
    }
    expect(onChange).toHaveBeenCalledTimes(1)
    unsubscribe()

    mockControls.forceClientExternalStoreSnapshot = true
    let fabHtml = ""
    try {
      fabHtml = renderToStaticMarkup(
        <WhatsAppFab whatsappNumber="03274029701" />
      )
    } finally {
      mockControls.forceClientExternalStoreSnapshot = false
    }
    expect(fabHtml).toContain("https://wa.me/923274029701")
    expect(fabHtml).toContain("chatgpt")
    expect(fabHtml).toContain("umrah-packages")
  })
})

// ---------------------------------------------------------------------------
// AC-6: Redirects, robots.ts, /terms, PublicFooter Zero-www, Emails & Hajj
// ---------------------------------------------------------------------------
describe("Spec 0034 AC-6: Redirects, robots.txt, /terms, Footer Zero-www, Email /track & Hajj Pause", () => {
  // covers: AC-6
  it("redirects /status -> /track permanently, disallows /track in robots.ts, uses zero-www facebook URL, and emails /track?trackRef=...", async () => {
    const config = buildNextConfig()
    const redirects = await config.redirects?.()
    expect(redirects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "/status",
          destination: "/track",
          permanent: true,
        }),
      ])
    )

    const robotsConfig = robots()
    const rules = Array.isArray(robotsConfig.rules)
      ? robotsConfig.rules
      : [robotsConfig.rules]
    expect(rules[0]?.disallow).toContain("/track")

    expect(BRAND_SOCIAL_URLS.facebook).toBe(
      "https://facebook.com/1292243527316178"
    )
    expect(BRAND_SOCIAL_URLS.facebook).not.toContain("www.")

    const footerHtml = renderToStaticMarkup(<PublicFooter />)
    expect(footerHtml).toContain("https://facebook.com/1292243527316178")
    expect(footerHtml).not.toContain("www.facebook.com")

    mockControls.selectResponses.set(schema.applications, [
      {
        id: APP_ID,
        referenceNumber: "ART-20270110-MAIL1",
        customerName: "Amina Rashid",
        customerEmail: "amina@example.com",
        agreedTotalPkr: 340_000,
      },
    ])

    const emailRes = await sendBookingSummaryEmailAction({
      applicationId: APP_ID,
    })
    expect(emailRes.success).toBe(true)
    expect(mockControls.sentEmails[0]?.payload.portalUrl).toBe(
      "https://alramlahtravels.com/track?trackRef=ART-20270110-MAIL1"
    )
  })

  // covers: AC-6
  it("renders /terms Spec 0034 rules and distinguishes deactivated Hajj rows from offline DB failure on /hajj-2027", async () => {
    const termsEl = await TermsPage()
    const termsHtml = renderToStaticMarkup(termsEl)
    expect(termsHtml).toContain("/voucher/[token]")
    expect(termsHtml).toContain("approved")

    // Case 1: Deactivated DB rows (active=[], totalHajjCount=4) -> closed season, effectivePackages === []
    mockControls.hajjCountBehavior = { mode: "count", count: 4 }
    const closedSeasonEl = (await Hajj2027Page()) as React.ReactElement<{
      children: React.ReactElement<{
        packages: unknown[]
        inquirySection: React.ReactElement<{
          hajjPackages: unknown[]
          packages: unknown[]
        }>
      }>
    }>
    const closedViewProps = closedSeasonEl.props.children.props
    expect(closedViewProps.packages).toHaveLength(0)
    expect(closedViewProps.inquirySection.props.packages).toHaveLength(0)

    // Case 2: Offline DB failure -> falls back cleanly to FALLBACK_INDICATIVE_HAJJ_PACKAGES
    mockControls.hajjCountBehavior = { mode: "throw", count: 0 }
    const offlineEl = (await Hajj2027Page()) as React.ReactElement<{
      children: React.ReactElement<{
        packages: unknown[]
        inquirySection: React.ReactElement<{
          hajjPackages: unknown[]
          packages: unknown[]
        }>
      }>
    }>
    const offlineViewProps = offlineEl.props.children.props
    expect(offlineViewProps.packages).toEqual(FALLBACK_INDICATIVE_HAJJ_PACKAGES)
    expect(offlineViewProps.inquirySection.props.packages).toEqual(
      FALLBACK_INDICATIVE_HAJJ_PACKAGES
    )
  })
})
