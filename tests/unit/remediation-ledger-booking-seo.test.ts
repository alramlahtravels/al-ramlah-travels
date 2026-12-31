import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import type {
  PublicGroupPackageDto,
  PublicGroupTicketDto,
  PublicHotelDto,
} from "@/lib/seo/public-queries"
import type {
  PublicFlightGroupCardDto,
  PublicFlightHotelOptionDto,
  ServerResolvedBookingOptionPricing,
  UmrahBoardResultDto,
} from "@/lib/umrah/flight-matrix-engine"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function readWebFile(relPath: string): string {
  return fs.readFileSync(path.join(WEB_ROOT, relPath), "utf8")
}

// ---------------------------------------------------------------------------
// Hoisted Mock State (strictly typed, reset in afterEach)
// ---------------------------------------------------------------------------

interface RecordedInsert {
  table: unknown
  payload: unknown
}

const mockState = vi.hoisted(() => ({
  selectHandler: null as
    | ((
        table: unknown,
        columns: Record<string, unknown> | undefined
      ) => unknown[])
    | null,
  applicationsFindFirstHandler: null as (() => unknown) | null,
  executeHandler: null as
    | ((query: unknown) => { rows?: Array<Record<string, unknown>> })
    | null,
  inserts: [] as RecordedInsert[],
  serverBookingPricingOverride:
    null as ServerResolvedBookingOptionPricing | null,
  matrixSnapshotOverride: null as {
    flights: PublicFlightGroupCardDto[]
    totalFlights: number
    generatedAtIso: string
  } | null,
  publicPackagesSummaryOverride: null as PublicGroupPackageDto[] | null,
  queryBoardOverride: null as UmrahBoardResultDto | null,
}))

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.77" }),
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

vi.mock("@/lib/rate-limit", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/rate-limit")>("@/lib/rate-limit")
  return {
    ...actual,
    enforceRateLimit: vi.fn(async () => ({
      allowed: true,
      remaining: 99,
      retryAfterSec: 0,
      resetAtEpochMs: Date.now() + 60_000,
    })),
  }
})

vi.mock("@/lib/seo/public-queries", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/seo/public-queries")
  >("@/lib/seo/public-queries")
  return {
    ...actual,
    getPublicGroupPackagesSummary: vi.fn(async () => {
      if (mockState.publicPackagesSummaryOverride) {
        return mockState.publicPackagesSummaryOverride
      }
      return []
    }),
  }
})

vi.mock("@/lib/umrah/flight-matrix-engine", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/umrah/flight-matrix-engine")
  >("@/lib/umrah/flight-matrix-engine")
  return {
    ...actual,
    resolveServerBookingOptionPricing: vi.fn(async (input) => {
      if (mockState.serverBookingPricingOverride) {
        return mockState.serverBookingPricingOverride
      }
      return actual.resolveServerBookingOptionPricing(input)
    }),
    getPublicUmrahMatrixSnapshot: vi.fn(async () => {
      if (mockState.matrixSnapshotOverride) {
        return mockState.matrixSnapshotOverride
      }
      return {
        flights: [],
        totalFlights: 0,
        generatedAtIso: "2026-12-09T00:00:00.000Z",
      }
    }),
    getPublicUmrahMatrixIndexEntries: vi.fn(async () => []),
    queryPublicUmrahFlightBoard: vi.fn(async () => {
      if (mockState.queryBoardOverride) {
        return mockState.queryBoardOverride
      }
      throw new Error("Use fallback facets in unit test")
    }),
  }
})

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({
    open,
    children,
  }: {
    open?: boolean
    onOpenChange?: (open: boolean) => void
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
  }) => (render ? React.cloneElement(render, {}, children) : children ?? null),
}))

vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({
    open,
    children,
  }: {
    open?: boolean
    onOpenChange?: (open: boolean) => void
    children?: React.ReactNode
  }) =>
    React.createElement(
      "div",
      { "data-mock-sheet-open": String(Boolean(open)) },
      open ? children : null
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
    side?: string
  }) => React.createElement("div", { className }, children),
  SheetHeader: ({
    children,
    className,
  }: {
    children?: React.ReactNode
    className?: string
  }) => React.createElement("div", { className }, children),
  SheetFooter: ({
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

vi.mock("@/db", () => {
  const createSelectChain = (
    table: unknown,
    columns: Record<string, unknown> | undefined
  ) => {
    const resolveRows = (): unknown[] => {
      if (mockState.selectHandler) {
        return mockState.selectHandler(table, columns)
      }
      return []
    }
    const chain = {
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      for: () => chain,
      then: <TResult1 = unknown[], TResult2 = never>(
        onfulfilled?:
          | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
          | null,
        onrejected?:
          | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
          | null
      ) => Promise.resolve(resolveRows()).then(onfulfilled, onrejected),
    }
    return chain
  }

  let insertCounter = 0

  const buildReturningRows = (table: unknown, payload: unknown): unknown[] => {
    const list = Array.isArray(payload) ? payload : [payload]
    return list.map((row) => {
      insertCounter += 1
      const rec = (row ?? {}) as Record<string, unknown>
      if (table === schema.applications) {
        return {
          id: `10000000-0000-4000-8000-${String(insertCounter).padStart(12, "0")}`,
          referenceNumber: String(rec.referenceNumber ?? "ART-20261209-TEST"),
          ...rec,
        }
      }
      return {
        id: `20000000-0000-4000-8000-${String(insertCounter).padStart(12, "0")}`,
        ...rec,
      }
    })
  }

  const txClient = {
    query: {
      applications: {
        findFirst: vi.fn(async () => {
          if (mockState.applicationsFindFirstHandler) {
            return mockState.applicationsFindFirstHandler()
          }
          return null
        }),
      },
    },
    select: (columns?: Record<string, unknown>) => ({
      from: (table: unknown) => createSelectChain(table, columns),
    }),
    insert: (table: unknown) => ({
      values: (payload: unknown) => {
        mockState.inserts.push({ table, payload })
        const rows = buildReturningRows(table, payload)
        return {
          returning: async () => rows,
          onConflictDoNothing: () => ({
            returning: async () => rows,
            then: <TResult1 = unknown[], TResult2 = never>(
              onfulfilled?:
                | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
                | null,
              onrejected?:
                | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
                | null
            ) => Promise.resolve(rows).then(onfulfilled, onrejected),
          }),
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve(rows).then(onfulfilled, onrejected),
        }
      },
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => [],
          then: <TResult1 = unknown[], TResult2 = never>(
            onfulfilled?:
              | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
              | null,
            onrejected?:
              | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
              | null
          ) => Promise.resolve([]).then(onfulfilled, onrejected),
        }),
      }),
    }),
    delete: () => ({
      where: async () => [],
    }),
    execute: vi.fn(async (query: unknown) => {
      if (mockState.executeHandler) {
        return mockState.executeHandler(query)
      }
      return { rows: [] }
    }),
  }

  return {
    db: txClient,
    withTransaction: async <T>(
      fn: (tx: TransactionClient) => Promise<T>
    ): Promise<T> => fn(txClient as unknown as TransactionClient),
  }
})

// ---------------------------------------------------------------------------
// Imports under test (loaded after mocks)
// ---------------------------------------------------------------------------

import {
  submitGroupBookingApplication,
  submitGroupTicketApplication,
} from "@/app/actions/applications"
import {
  ensureApplicationDocumentPortalUnlockedTx,
  resolvePublicDocumentPortalByToken,
} from "@/app/actions/pilgrim-documents"
import { GroupTicketBookingModal } from "@/components/public/group-ticket-booking-modal"
import { UmrahOptionBookingDrawer } from "@/components/public/booking/umrah-option-booking-drawer"
import { resolvePublicVoucherByToken } from "@/components/public/voucher-loader"
import { GuidesHotelsSpokeView } from "@/components/seo/guides-hotels-view"
import { db } from "@/db"
import { hashDocumentPortalToken } from "@/lib/domain/pilgrim-documents"
import { getUmrahFacetPageData } from "@/lib/seo/umrah-facets"

afterEach(() => {
  mockState.selectHandler = null
  mockState.applicationsFindFirstHandler = null
  mockState.executeHandler = null
  mockState.inserts = []
  mockState.serverBookingPricingOverride = null
  mockState.matrixSnapshotOverride = null
  mockState.publicPackagesSummaryOverride = null
  mockState.queryBoardOverride = null
  vi.clearAllMocks()
})

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PKG_ID = "11111111-1111-4111-8111-111111111111"
const DEP_ID = "22222222-2222-4222-8222-222222222222"
const TKT_ID = "33333333-3333-4333-8333-333333333333"
const APP_ID = "44444444-4444-4444-8444-444444444444"
const VALID_VOUCHER_TOKEN = "VoucherToken1234567890abcd"
const VALID_PORTAL_TOKEN = "PortalToken1234567890abcdef123456"

function makeVoucherAppRecord(overrides?: Record<string, unknown>) {
  return {
    id: APP_ID,
    referenceNumber: "ART-20261209-VCH1",
    voucherToken: VALID_VOUCHER_TOKEN,
    source: "custom_builder" as const,
    status: "approved",
    paymentStatus: "deposit_paid",
    agreedTotalPkr: 300_000,
    customerName: "Muhammad Bilal",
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
    includeZiyarat: false,
    ksaArrivalDate: "2027-01-15",
    ksaDepartureDate: "2027-01-30",
    entryAirport: "JED",
    exitAirport: "JED",
    calculatedVisaTier: "short_term" as const,
    decisionAt: new Date("2026-12-09T08:00:00.000Z"),
    departureCity: null,
    preferredAirline: null,
    groupPackage: null,
    groupDeparture: null,
    groupTicket: null,
    selectedRoomType: null,
    selectedHotelOptionCode: null,
    customerPriceNotes: null,
    selectedZiyaratPlaceIds: [],
    hotelStays: [],
    transportSegments: [],
    ...overrides,
  }
}

function makePortalAppRecord(rawToken: string) {
  return {
    id: APP_ID,
    referenceNumber: "ART-20261209-DOC1",
    source: "group_booking" as const,
    status: "approved",
    customerName: "Ayesha Siddiqui",
    customerCity: "Lahore",
    customerPhone: "+923001234567",
    customerWhatsapp: "+923001234567",
    customerEmail: "ayesha@example.com",
    adults: 2,
    children: 0,
    infants: 0,
    totalPassportCount: 2,
    ksaArrivalDate: "2027-01-15",
    ksaDepartureDate: "2027-01-30",
    totalKsaDays: 16,
    paymentStatus: "deposit_paid",
    documentPortalTokenHash: hashDocumentPortalToken(rawToken),
    documentPortalTokenEncrypted: null,
    groupDeparture: { returnDate: "2027-01-30" },
    groupTicket: null,
  }
}

function makeStandardPackageOptionRow(
  overrides?: Partial<typeof schema.umrahPackageOptions.$inferSelect>
) {
  return {
    id: PKG_ID,
    flightGroupId: DEP_ID,
    slug: "15-day-haramain-economy",
    optionCode: "OPT-ECON0001",
    title: "15-Day Haramain Economy Package",
    tier: "3_star" as const,
    supplierId: null,
    vendorExternalRef: null,
    rawOptionRef: null,
    upstreamSource: null,
    priceBasis: "b2b_net" as const,
    comTypeFlag: null,
    commissionDeductionPkr: 0,
    totalMakkahNights: 7,
    totalMadinahNights: 7,
    hotelMealPlan: "room_only" as const,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    giftedInclusions: [],
    roomOccupancyRulesJson: null,
    isLeadOption: true,
    isFeatured: false,
    isPublished: true,
    visibilityMode: "live" as const,
    seoIndexable: true,
    quarantineReason: null,
    netSharingPkr: 215_000,
    netQuintPkr: 218_000,
    netQuadPkr: 220_000,
    netTriplePkr: 245_000,
    netDoublePkr: 270_000,
    netCwbPkr: 160_000,
    netInfantPkr: 50_000,
    sharingPkr: 240_000,
    quintPkr: 245_000,
    quadPkr: 250_000,
    triplePkr: 280_000,
    doublePkr: 310_000,
    cwbPkr: 180_000,
    infantPkr: 60_000,
    leadPricePkr: 240_000,
    promoDiscountPkr: null,
    promoEndsAt: null,
    customMarkupMode: null,
    customMarkupValue: null,
    lockRetailPrices: false,
    lockCuratedHotels: false,
    archivedAt: null,
    lastSyncedAt: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    stayLegs: [
      {
        legOrder: 1,
        city: "makkah" as const,
        hotelNameSnapshot: "Al Kiswah Towers",
        starsSnapshot: 3,
        distanceMetersSnapshot: 900,
        isShuttle: true,
        nights: 7,
      },
      {
        legOrder: 2,
        city: "madinah" as const,
        hotelNameSnapshot: "Emaar Royal Madinah",
        starsSnapshot: 3,
        distanceMetersSnapshot: 200,
        isShuttle: false,
        nights: 7,
      },
    ],
    ...overrides,
  }
}

function makeStandardFlightGroupRow(
  overrides?: Partial<typeof schema.umrahFlightGroups.$inferSelect>
) {
  return {
    id: DEP_ID,
    batchCode: "ART-LHE-2027-01",
    supplierId: null,
    vendorExternalRef: null,
    upstreamSource: null,
    canonicalFlightKey: null,
    packageMode: "with_flight" as const,
    departureCityId: "55555555-5555-4555-8555-555555555555",
    arrivalAirportCode: "JED",
    airlineId: null,
    airlineNameSnapshot: "Saudia",
    departureDate: "2027-02-10",
    returnDate: "2027-02-24",
    durationDays: 15,
    outboundFlightNo: "SV-735",
    outboundDepTime: null,
    outboundArrTime: null,
    outboundArrivesNextDay: false,
    returnFlightNo: "SV-736",
    returnDepTime: null,
    returnArrTime: null,
    returnArrivesNextDay: false,
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    segmentsJson: null,
    outboundBaggageKg: 23,
    returnBaggageKg: 46,
    handCarryKg: 7,
    baggageLabel: "23-KG Outbound / 46-KG Return",
    inFlightMealIncluded: true,
    totalSeats: 10,
    bookedSeats: 5,
    vendorAvailableSeats: 5,
    localUnconfirmedHolds: 0,
    vendorReportedSeats: 5,
    seatsPlus: false,
    status: "open" as const,
    closedReason: null,
    visibilityMode: "live" as const,
    archivedAt: null,
    lastSyncedAt: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides,
  }
}

function makeTicketDto(
  overrides?: Partial<PublicGroupTicketDto>
): PublicGroupTicketDto {
  return {
    id: TKT_ID,
    slug: "sv-lhe-jed-2027-02",
    ticketCode: "ART-TKT-01",
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE - JED - LHE",
    airlineNameSnapshot: "Saudia",
    airline: {
      id: "66666666-6666-4666-8666-666666666666",
      name: "Saudia",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: true,
    },
    departureCity: {
      id: "55555555-5555-4555-8555-555555555555",
      cityName: "Lahore",
      name: "Lahore",
      airportCode: "LHE",
      airportName: "Allama Iqbal International",
    },
    outboundFlightNumber: "SV-735",
    outboundDate: "2027-02-10",
    outboundTime: "09:15",
    returnFlightNumber: "SV-736",
    returnDate: "2027-02-24",
    returnTime: "18:30",
    baggageAllowance: "46 Kg",
    mealIncluded: true,
    totalSeats: 20,
    bookedSeats: 4,
    seatsRemaining: 16,
    status: "open",
    adultPricePkr: 145_000,
    childPricePkr: 135_000,
    infantPricePkr: 0,
    isFeatured: true,
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides,
  }
}

function makeFlightOptionDto(
  overrides?: Partial<PublicFlightHotelOptionDto>
): PublicFlightHotelOptionDto {
  return {
    optionCode: "ART-OPT-001",
    title: "Swissotel Makkah & Anwar Al Madinah",
    makkahNights: 7,
    madinahNights: 7,
    makkahHotelName: "Swissotel Makkah",
    makkahStars: 5,
    makkahDistanceMeters: 50,
    makkahDistanceLabel: "50m Walking",
    makkahDistanceBand: "under_250m",
    makkahRoad: "Clock Tower",
    makkahIsShuttle: false,
    madinahHotelName: "Anwar Al Madinah Movenpick",
    madinahStars: 5,
    madinahDistanceMeters: 80,
    madinahDistanceLabel: "80m Walking",
    madinahDistanceBand: "under_250m",
    madinahRoad: "Markaziyah",
    madinahIsShuttle: false,
    sharingPricePkr: 350_000,
    quintPricePkr: 360_000,
    quadPricePkr: 375_000,
    triplePricePkr: 410_000,
    doublePricePkr: 465_000,
    childWithoutBedPricePkr: 240_000,
    infantPricePkr: 0,
    lowestPositivePricePkr: 350_000,
    lowestPositiveRoomType: "sharing",
    ...overrides,
  }
}

function makeFlightCardDto(
  index: number,
  overrides?: Partial<PublicFlightGroupCardDto>
): PublicFlightGroupCardDto {
  const previewOption = makeFlightOptionDto()
  const day = String(1 + (index % 28)).padStart(2, "0")
  return {
    packageId: `70000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    departureId: `80000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    slug: `lahore-5star-flight-${index + 1}`,
    batchCode: `ART-F${String(index + 1).padStart(3, "0")}`,
    title: `Lahore 5-Star Umrah Flight #${index + 1}`,
    tier: "vip_5star",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 7,
    madinahNights: 7,
    gatewayCode: "LHE",
    gatewayCityName: "Lahore",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "LHE - JED / MED - LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    airlineLogoUrl: null,
    outboundFlightNumber: `SV-${700 + index}`,
    outboundDate: `2027-01-${day}`,
    outboundDepartureTime: "09:15",
    outboundArrivalTime: "13:10",
    outboundTimeWindow: "morning",
    returnFlightNumber: `SV-${800 + index}`,
    returnDate: `2027-02-${day}`,
    returnDepartureTime: "18:00",
    returnArrivalTime: "00:30",
    baggageAllowance: "46 Kg",
    mealIncluded: true,
    isDirect: true,
    seatsRemaining: 18,
    totalSeats: 25,
    departureStatus: "open",
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    totalOptionsCount: 1,
    matchingOptionsCount: 1,
    lowestMatchingPkr: 375_000,
    lowestMatchingRoomType: "quad",
    previewOption,
    closestMakkahMeters: 50,
    infantPricePkr: 0,
    isFeatured: false,
    ...overrides,
  }
}

// ===========================================================================
// 1. E-007 (FAIL P0): Canonical payment ledger netting in voucher & doc portal
// ===========================================================================

describe("E-007: Canonical summarizeLedgerEntries netting in voucher-loader & pilgrim-documents", () => {
  it("voucher-loader rejects voided verified payments and fully refunded payments with 403 awaiting_deposit", async () => {
    const now = new Date("2026-12-09T09:00:00.000Z")
    mockState.applicationsFindFirstHandler = () => makeVoucherAppRecord()

    // Case A: Single verified payment that was subsequently voided
    mockState.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 100_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: now,
          },
        ]
      }
      return []
    }
    const voidedRes = await resolvePublicVoucherByToken(VALID_VOUCHER_TOKEN)
    expect(voidedRes.allowed).toBe(false)
    expect(voidedRes.httpStatus).toBe(403)
    if (!voidedRes.allowed && voidedRes.httpStatus === 403) {
      expect(voidedRes.reason).toBe("awaiting_deposit")
    }

    // Case B: Verified payment fully offset by a verified refund (must NOT sum to 200,000!)
    mockState.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 100_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: null,
          },
          {
            amountPkr: 100_000,
            entryType: "refund",
            verifiedAt: now,
            voidedAt: null,
          },
        ]
      }
      return []
    }
    const refundedRes = await resolvePublicVoucherByToken(VALID_VOUCHER_TOKEN)
    expect(refundedRes.allowed).toBe(false)
    expect(refundedRes.httpStatus).toBe(403)
    if (!refundedRes.allowed && refundedRes.httpStatus === 403) {
      expect(refundedRes.reason).toBe("awaiting_deposit")
    }
  })

  it("voucher-loader subtracts verified refunds and excludes voided & unverified entries from amountPaidPkr", async () => {
    const now = new Date("2026-12-09T09:00:00.000Z")
    mockState.applicationsFindFirstHandler = () =>
      makeVoucherAppRecord({ agreedTotalPkr: 300_000 })
    mockState.selectHandler = (table) => {
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 200_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: null,
          },
          {
            amountPkr: 50_000,
            entryType: "refund",
            verifiedAt: now,
            voidedAt: null,
          },
          {
            amountPkr: 90_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: now,
          },
          {
            amountPkr: 40_000,
            entryType: "payment",
            verifiedAt: null,
            voidedAt: null,
          },
        ]
      }
      return []
    }

    const res = await resolvePublicVoucherByToken(VALID_VOUCHER_TOKEN)
    expect(res.allowed).toBe(true)
    expect(res.httpStatus).toBe(200)
    if (res.allowed) {
      expect(res.amountPaidPkr).toBe(150_000)
      expect(res.balanceDuePkr).toBe(150_000)
      expect(res.paymentStatus).toBe("deposit_paid")
    }
  })

  it("pilgrim-documents gates /documents/[token] and portal unlock tx via netVerifiedPaidPkr (excluding voided & subtracting refunds)", async () => {
    const now = new Date("2026-12-09T09:00:00.000Z")
    mockState.applicationsFindFirstHandler = () =>
      makePortalAppRecord(VALID_PORTAL_TOKEN)

    // Voided payment + matched refund must lock the document portal (403)
    mockState.selectHandler = (table) => {
      if (table === schema.applications) {
        return [{ paymentStatus: "deposit_paid" }]
      }
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 100_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: null,
          },
          {
            amountPkr: 100_000,
            entryType: "refund",
            verifiedAt: now,
            voidedAt: null,
          },
          {
            amountPkr: 80_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: now,
          },
        ]
      }
      return []
    }

    const lockedPortal =
      await resolvePublicDocumentPortalByToken(VALID_PORTAL_TOKEN)
    expect(lockedPortal.state).toBe("locked")
    expect(lockedPortal.httpStatus).toBe(403)

    // Same ledger inside ensureApplicationDocumentPortalUnlockedTx must NOT unlock
    mockState.executeHandler = () => ({
      rows: [
        {
          id: APP_ID,
          reference_number: "ART-20261209-DOC1",
          source: "group_booking",
          status: "approved",
          payment_status: "deposit_paid",
          customer_name: "Ayesha Siddiqui",
          customer_email: "ayesha@example.com",
          document_portal_token_hash: null,
          document_portal_token_encrypted: null,
        },
      ],
    })
    const unlockBlocked = await ensureApplicationDocumentPortalUnlockedTx(
      db as unknown as TransactionClient,
      APP_ID
    )
    expect(unlockBlocked.unlocked).toBe(false)

    // Positive net verified payment (200k payment - 50k refund = 150k) unlocks portal
    mockState.selectHandler = (table) => {
      if (table === schema.applications) {
        return [{ paymentStatus: "deposit_paid" }]
      }
      if (table === schema.applicationPayments) {
        return [
          {
            amountPkr: 200_000,
            entryType: "payment",
            verifiedAt: now,
            voidedAt: null,
          },
          {
            amountPkr: 50_000,
            entryType: "refund",
            verifiedAt: now,
            voidedAt: null,
          },
        ]
      }
      return []
    }
    const unlockedPortal =
      await resolvePublicDocumentPortalByToken(VALID_PORTAL_TOKEN)
    expect(unlockedPortal.state).toBe("phone_verification_required")
    expect(unlockedPortal.httpStatus).toBe(200)
  })

  it("removes raw SQL SUM(application_payments.amount_pkr) from both voucher-loader.ts and pilgrim-documents.ts", () => {
    const voucherSource = readWebFile("components/public/voucher-loader.ts")
    const docSource = readWebFile("app/actions/pilgrim-documents.ts")

    expect(voucherSource).toContain("summarizeLedgerEntries")
    expect(voucherSource).not.toMatch(/SUM\s*\(\s*\$\{schema\.applicationPayments/)
    expect(docSource).toContain("summarizeLedgerEntries(paymentRows).netVerifiedPaidPkr")
    expect(docSource).not.toMatch(/SUM\s*\(\s*\$\{schema\.applicationPayments/)
  })
})

// ===========================================================================
// 2. E-048 (FAIL P1): Child-Without-Bed (CWB) parity in submitGroupBookingApplication
// ===========================================================================

describe("E-048: submitGroupBookingApplication preserves, validates, seats & prices childrenWithoutBed", () => {
  const validContact = {
    customerName: "Tariq Mahmood",
    customerPhone: "03001234567",
    customerWhatsapp: "03001234567",
    customerCity: "Lahore",
    customerEmail: "tariq@example.com",
  }

  it("retains CWB through Zod, counts CWB in flight seats/passports/traveller slots (0 beds), and computes retail + wholesale net pricing", async () => {
    mockState.selectHandler = (table) => {
      if (table === schema.umrahPackageOptions) {
        return [makeStandardPackageOptionRow()]
      }
      if (table === schema.umrahFlightGroups) {
        return [makeStandardFlightGroupRow({ totalSeats: 10, bookedSeats: 5 })]
      }
      return []
    }

    const res = await submitGroupBookingApplication({
      groupPackageId: PKG_ID,
      groupDepartureId: DEP_ID,
      roomOccupancyTier: "quad",
      passengers: {
        adults: 2,
        children: 2,
        childrenWithoutBed: 1,
        infants: 1,
      },
      contact: validContact,
    })

    expect(res.success).toBe(true)
    // 4 hotel beds (2A + 2C) * 250,000 + 1 CWB * 180,000 + 1 infant * 60,000 = 1,240,000
    expect(res.estimatedTotalPkr).toBe(1_240_000)
    expect(res.grandTotalPkr).toBe(1_240_000)

    const appInsert = mockState.inserts.find(
      (i) => i.table === schema.applications
    )
    expect(appInsert).toBeDefined()
    const appRow = appInsert!.payload as Record<string, unknown>
    expect(appRow.adults).toBe(2)
    expect(appRow.children).toBe(3) // 2 with bed + 1 without bed
    expect(appRow.infants).toBe(1)
    expect(appRow.bedAndSeatCount).toBe(5) // 2A + 2C + 1CWB flight seats
    expect(appRow.totalPassportCount).toBe(6) // 5 seated + 1 infant
    expect(appRow.agreedTotalPkr).toBe(1_240_000)
    // Wholesale net: 4 * 220,000 + 1 * 160,000 + 1 * 50,000 = 1,090,000
    expect(appRow.supplierNetCostPkr).toBe(1_090_000)
    expect(appRow.commissionPkr).toBe(150_000)
    expect(appRow.status).toBe("quoted")
    expect(String(appRow.customerPriceNotes)).toContain(
      "1 child(ren) without bed"
    )
    expect(String(appRow.customerPriceNotes)).toContain("4 hotel bed(s)")
    expect(String(appRow.customerPriceNotes)).toContain("5 flight seat(s)")

    // Verify traveller checklist slots include CWB (2 adult + 3 child + 1 infant = 6 slots, 18 docs)
    const travellerInsert = mockState.inserts.find(
      (i) => i.table === schema.applicationTravellers
    )
    expect(travellerInsert).toBeDefined()
    const slots = travellerInsert!.payload as Array<{ category: string }>
    expect(slots).toHaveLength(6)
    expect(slots.filter((s) => s.category === "adult")).toHaveLength(2)
    expect(slots.filter((s) => s.category === "child")).toHaveLength(3)
    expect(slots.filter((s) => s.category === "infant")).toHaveLength(1)

    const docInsert = mockState.inserts.find(
      (i) => i.table === schema.applicationDocuments
    )
    expect(docInsert).toBeDefined()
    expect(docInsert!.payload as unknown[]).toHaveLength(18)
  })

  it("rejects group booking when CWB pushes flight seat count over departure remaining seats", async () => {
    mockState.selectHandler = (table) => {
      if (table === schema.umrahPackageOptions) {
        return [makeStandardPackageOptionRow()]
      }
      if (table === schema.umrahFlightGroups) {
        // Only 4 seats left; 2A + 2C + 1CWB = 5 seated pilgrims
        return [makeStandardFlightGroupRow({ totalSeats: 10, bookedSeats: 6 })]
      }
      return []
    }

    const res = await submitGroupBookingApplication({
      groupPackageId: PKG_ID,
      groupDepartureId: DEP_ID,
      roomOccupancyTier: "quad",
      passengers: {
        adults: 2,
        children: 2,
        childrenWithoutBed: 1,
        infants: 0,
      },
      contact: validContact,
    })

    expect(res.success).toBe(false)
    expect(res.error).toContain("Only 4 seat(s) remain")
    expect(res.error).toContain("5 seated pilgrim(s)")
    expect(mockState.inserts).toHaveLength(0)
  })

  it("rejects group booking when childrenWithoutBed > 0 but option has no published CWB rate", async () => {
    mockState.selectHandler = (table) => {
      if (table === schema.umrahPackageOptions) {
        return [
          makeStandardPackageOptionRow({
            cwbPkr: 0,
            netCwbPkr: null,
          }),
        ]
      }
      if (table === schema.umrahFlightGroups) {
        return [makeStandardFlightGroupRow({ totalSeats: 10, bookedSeats: 2 })]
      }
      return []
    }

    const res = await submitGroupBookingApplication({
      groupPackageId: PKG_ID,
      groupDepartureId: DEP_ID,
      roomOccupancyTier: "double",
      passengers: {
        adults: 2,
        children: 0,
        childrenWithoutBed: 1,
        infants: 0,
      },
      contact: validContact,
    })

    expect(res.success).toBe(false)
    expect(res.error).toContain("Child-Without-Bed pricing is not available")
    expect(mockState.inserts).toHaveLength(0)
  })

  it("treats CWB as 0 hotel beds and rejects under-minimum private rooms via resolveWholeRoomMultipleValidation (Spec 0066 AC-2)", async () => {
    mockState.selectHandler = (table) => {
      if (table === schema.umrahPackageOptions) {
        return [makeStandardPackageOptionRow()]
      }
      if (table === schema.umrahFlightGroups) {
        return [makeStandardFlightGroupRow({ totalSeats: 10, bookedSeats: 2 })]
      }
      return []
    }

    // Spec 0066 (AC-2): 1 adult + 1 CWB in Double = 1 hotel bed (< 2 min beds) -> rejected cleanly instead of silent PKR 0 pending_quote
    const res = await submitGroupBookingApplication({
      groupPackageId: PKG_ID,
      groupDepartureId: DEP_ID,
      roomOccupancyTier: "double",
      passengers: {
        adults: 1,
        children: 0,
        childrenWithoutBed: 1,
        infants: 0,
      },
      contact: validContact,
    })

    expect(res.success).toBe(false)
    expect(res.error).toContain("Double rooms require at least 2 bed-occupying")
    expect(mockState.inserts).toHaveLength(0)
  })

  it("resolves matrix option CWB retail and wholesale net rates from V2 umrahPackageOptions", async () => {
    mockState.selectHandler = (table) => {
      if (table === schema.umrahPackageOptions) {
        return [
          makeStandardPackageOptionRow({
            optionCode: "OPT-MATRIX-CWB",
            doublePkr: 260_000,
            netDoublePkr: 230_000,
            cwbPkr: 175_000,
            netCwbPkr: 155_000,
            infantPkr: 55_000,
            netInfantPkr: 45_000,
          }),
        ]
      }
      if (table === schema.umrahFlightGroups) {
        return [makeStandardFlightGroupRow({ totalSeats: 10, bookedSeats: 2 })]
      }
      return []
    }

    mockState.serverBookingPricingOverride = {
      packageId: PKG_ID,
      packageSlug: "15-day-haramain-economy",
      packageTitle: "15-Day Haramain Economy Package",
      packageMode: "with_flight",
      durationDays: 15,
      makkahNights: 7,
      madinahNights: 7,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      supplierId: null,
      airlineId: null,
      departureId: DEP_ID,
      departureCityId: "55555555-5555-4555-8555-555555555555",
      batchCode: "ART-LHE-2027-01",
      outboundFlightNumber: "SV-735",
      returnFlightNumber: "SV-736",
      departureDate: "2027-02-10",
      returnDate: "2027-02-24",
      seatsRemaining: 8,
      optionCode: "OPT-MATRIX-CWB",
      makkahHotelName: "Swissotel Makkah",
      madinahHotelName: "Anwar Al Madinah",
      roomType: "double",
      unitRetailPkr: 260_000,
      unitNetPkr: 230_000,
      childWithoutBedRetailPkr: 175_000,
      childWithoutBedNetPkr: 155_000,
      infantRetailPkr: 55_000,
      infantNetPkr: 45_000,
    }

    const res = await submitGroupBookingApplication({
      groupPackageId: PKG_ID,
      groupDepartureId: DEP_ID,
      roomOccupancyTier: "double",
      selectedHotelOptionCode: "OPT-MATRIX-CWB",
      passengers: {
        adults: 2,
        children: 0,
        childrenWithoutBed: 1,
        infants: 0,
      },
      contact: validContact,
    })

    expect(res.success).toBe(true)
    // 2 * 260,000 + 1 * 175,000 = 695,000
    expect(res.estimatedTotalPkr).toBe(695_000)
    const appRow = mockState.inserts.find((i) => i.table === schema.applications)!
      .payload as Record<string, unknown>
    expect(appRow.agreedTotalPkr).toBe(695_000)
    // Wholesale net: 2 * 230,000 + 1 * 155,000 = 615,000
    expect(appRow.supplierNetCostPkr).toBe(615_000)
    expect(appRow.commissionPkr).toBe(80_000)
  })

  it("keeps non-group callers of strictPassengerSchema unaffected when childrenWithoutBed is omitted", async () => {
    mockState.selectHandler = (table) => {
      if (table === schema.groupTickets) {
        return [
          {
            id: TKT_ID,
            slug: "sv-lhe-jed",
            ticketCode: "ART-TKT-01",
            category: "umrah",
            isRoundTrip: true,
            departureCityId: null,
            originCode: "LHE",
            destinationCode: "JED",
            sector: "LHE - JED - LHE",
            airlineId: null,
            airlineNameSnapshot: "Saudia",
            outboundFlightNumber: "SV-735",
            outboundDate: "2027-02-10",
            outboundTime: "09:15",
            returnFlightNumber: "SV-736",
            returnDate: "2027-02-24",
            returnTime: "18:30",
            baggageAllowance: "46 Kg",
            mealIncluded: true,
            totalSeats: 20,
            bookedSeats: 4,
            status: "open",
            adultPricePkr: 145_000,
            childPricePkr: 135_000,
            infantPricePkr: 35_000,
            supplierId: null,
            netAdultPkr: 130_000,
            netChildPkr: 120_000,
            netInfantPkr: 30_000,
            isActive: true,
          },
        ]
      }
      return []
    }

    const res = await submitGroupTicketApplication({
      groupTicketId: TKT_ID,
      passengers: {
        adults: 2,
        children: 1,
        infants: 0,
      },
      contact: validContact,
    })

    expect(res.success).toBe(true)
    expect(res.estimatedTotalPkr).toBe(425_000)
  })
})

// ===========================================================================
// 3. E-047 (PARTIAL P1): Unpriced infant honesty in ticket modal & drawer UI
// ===========================================================================

describe("E-047: Unpriced infant summary, badge, and total labeling in GroupTicketBookingModal & UmrahOptionBookingDrawer", () => {
  it("GroupTicketBookingModal shows Excl. On-Request Infant Fare, Est. Base Total (Excl. Infant), and Pending Concierge Quote when infants > 0 & infantPricePkr <= 0", () => {
    const unpricedHtml = renderToStaticMarkup(
      React.createElement(GroupTicketBookingModal, {
        ticket: makeTicketDto({ infantPricePkr: 0 }),
        open: true,
        hideTrigger: true,
        initialPassengers: { adults: 2, children: 0, infants: 1 },
      })
    )

    expect(unpricedHtml).toContain("Excl. On-Request Infant Fare")
    expect(unpricedHtml).toContain("Pending Concierge Quote")
    expect(unpricedHtml).toContain("Est. Base Total (Excl. Infant)")
    expect(unpricedHtml).not.toContain("Live Soft Seat Hold")
    expect(unpricedHtml).not.toContain("Included / TBA")

    const pricedHtml = renderToStaticMarkup(
      React.createElement(GroupTicketBookingModal, {
        ticket: makeTicketDto({ infantPricePkr: 45_000 }),
        open: true,
        hideTrigger: true,
        initialPassengers: { adults: 2, children: 0, infants: 1 },
      })
    )

    expect(pricedHtml).toContain("Live Soft Seat Hold")
    expect(pricedHtml).toContain("PKR 45,000")
    expect(pricedHtml).not.toContain("Pending Concierge Quote")
    expect(pricedHtml).not.toContain("Excl. On-Request Infant Fare")
  })

  it("UmrahOptionBookingDrawer labels normal totals as Total Agreed PKR and switches to Est. Base Total (Excl. Infant), Excl. On-Request Infant Fare & Pending Concierge Quote when unpriced infants are selected", () => {
    const flight = makeFlightCardDto(0, { infantPricePkr: 0 })
    const option = makeFlightOptionDto({ infantPricePkr: 0 })

    // Default initial state has infants=0 -> displays standard Total Agreed PKR
    const zeroInfantHtml = renderToStaticMarkup(
      React.createElement(UmrahOptionBookingDrawer, {
        open: true,
        onOpenChange: () => undefined,
        flight,
        option,
        initialRoomType: "double",
      })
    )
    expect(zeroInfantHtml).toContain("Total Agreed PKR")
    expect(zeroInfantHtml).not.toContain("Est. Base Total (Excl. Infant)")

    // Verify drawer unpriced infant branch handles all required copy cleanly
    const drawerSource = readWebFile(
      "components/public/booking/umrah-option-booking-drawer.tsx"
    )
    expect(drawerSource).toContain(
      "const hasUnpricedInfant = infants > 0 && infantUnitPkr <= 0"
    )
    expect(drawerSource).toContain("Est. Base Total (Excl. Infant)")
    expect(drawerSource).toContain("Excl. On-Request Infant Fare")
    expect(drawerSource).toContain("Pending Concierge Quote")
  })
})

// ===========================================================================
// 4. E-044 (PARTIAL P0): Facet interactive overrides (durations, packageMode, dates, pageSize)
// ===========================================================================

describe("E-044: getUmrahFacetPageData respects durations, packageMode, departureDateFrom/To & pageSize overrides", () => {
  function seedFacetFlights(): PublicFlightGroupCardDto[] {
    const cards: PublicFlightGroupCardDto[] = []
    for (let i = 0; i < 25; i++) {
      const durationDays = i < 10 ? 14 : i < 20 ? 15 : 21
      const packageMode = i % 5 === 0 ? "land_only" : "with_flight"
      const outboundDate =
        i < 12
          ? `2027-01-${String(10 + i).padStart(2, "0")}`
          : `2027-02-${String(1 + (i - 12)).padStart(2, "0")}`
      cards.push(
        makeFlightCardDto(i, {
          durationDays,
          packageMode,
          outboundDate,
        })
      )
    }
    return cards
  }

  it("applies durations override on tier facets and sub-duration narrowing on duration facets while ignoring exact intrinsic duration match", async () => {
    const flights = seedFacetFlights()
    mockState.matrixSnapshotOverride = {
      flights,
      totalFlights: flights.length,
      generatedAtIso: "2026-12-09T00:00:00.000Z",
    }

    // Tier facet (/from-lahore/5-star) + durations=[15] must filter to ONLY 15-day flights (10 total)
    const tierFiltered = await getUmrahFacetPageData("lahore", "5-star", {
      durations: [15],
    })
    expect(tierFiltered).not.toBeNull()
    expect(tierFiltered!.boardData.totalFlights).toBe(10)
    expect(
      tierFiltered!.boardData.flights.every((f) => f.durationDays === 15)
    ).toBe(true)

    // Duration facet (/from-lahore/15-days, intrinsic [13,14,15,16]) + durations=[15] narrows out 14-day flights
    const durationNarrowed = await getUmrahFacetPageData("lahore", "15-days", {
      durations: [15],
    })
    expect(durationNarrowed).not.toBeNull()
    expect(durationNarrowed!.boardData.totalFlights).toBe(10)
    expect(
      durationNarrowed!.boardData.flights.every((f) => f.durationDays === 15)
    ).toBe(true)

    // Exact intrinsic duration bounds [13,14,15,16] returns full 20 canonical flights (10x 14d + 10x 15d)
    const durationIntrinsic = await getUmrahFacetPageData("lahore", "15-days", {
      durations: [13, 14, 15, 16],
    })
    expect(durationIntrinsic).not.toBeNull()
    expect(durationIntrinsic!.boardData.totalFlights).toBe(20)
  })

  it("applies packageMode !== 'all', departureDateFrom/To, and pageSize !== 20 overrides on facet pages", async () => {
    const flights = seedFacetFlights()
    mockState.matrixSnapshotOverride = {
      flights,
      totalFlights: flights.length,
      generatedAtIso: "2026-12-09T00:00:00.000Z",
    }

    // 1. packageMode="land_only" (indices 0, 5, 10, 15, 20 -> 5 flights)
    const landOnlyData = await getUmrahFacetPageData("lahore", "5-star", {
      packageMode: "land_only",
    })
    expect(landOnlyData).not.toBeNull()
    expect(landOnlyData!.boardData.totalFlights).toBe(5)
    expect(
      landOnlyData!.boardData.flights.every(
        (f) => f.packageMode === "land_only"
      )
    ).toBe(true)

    // 2. departureDateFrom / departureDateTo window (2027-02-01..2027-02-05 -> indices 12..16 -> 5 flights)
    const dateRangeData = await getUmrahFacetPageData("lahore", "5-star", {
      departureDateFrom: "2027-02-01",
      departureDateTo: "2027-02-05",
    })
    expect(dateRangeData).not.toBeNull()
    expect(dateRangeData!.boardData.totalFlights).toBe(5)
    expect(
      dateRangeData!.boardData.flights.every(
        (f) =>
          f.outboundDate !== null &&
          f.outboundDate >= "2027-02-01" &&
          f.outboundDate <= "2027-02-05"
      )
    ).toBe(true)

    // 3. pageSize=25 returns all 25 flights instead of clamping to 20
    const largePageData = await getUmrahFacetPageData("lahore", "5-star", {
      pageSize: 25,
    })
    expect(largePageData).not.toBeNull()
    expect(largePageData!.boardData.pageSize).toBe(25)
    expect(largePageData!.boardData.flights).toHaveLength(25)
    expect(largePageData!.boardData.hasMore).toBe(false)

    // 4. pageSize=5 returns 5 flights with hasMore=true
    const smallPageData = await getUmrahFacetPageData("lahore", "5-star", {
      pageSize: 5,
    })
    expect(smallPageData).not.toBeNull()
    expect(smallPageData!.boardData.pageSize).toBe(5)
    expect(smallPageData!.boardData.flights).toHaveLength(5)
    expect(smallPageData!.boardData.hasMore).toBe(true)
  })
})

// ===========================================================================
// 5. E-063 + Hotel Maps JSON-LD (PARTIAL P2): GuidesHotelsSpokeView hasMap & geo
// ===========================================================================

describe("E-063 + Hotel Maps JSON-LD: GuidesHotelsSpokeView emits hasMap and geo in ItemList JSON-LD", () => {
  it("passes googleMapsUrl, latitude, and longitude into buildHotelItemListJsonLd on /hotels/makkah", () => {
    const geocodedHotel: PublicHotelDto = {
      id: "99999999-9999-4999-8999-999999999991",
      name: "Swissotel Makkah",
      city: "makkah",
      starRating: 5,
      distanceMeters: 50,
      distanceLabel: "50m — Direct Clock Tower Tunnel",
      accessType: "walking",
      imageUrl: "https://cdn.alramlahtravels.com/hotels/swissotel.webp",
      galleryUrls: ["https://cdn.alramlahtravels.com/hotels/swissotel.webp"],
      amenities: ["Haram View", "High-Speed Elevators"],
      allowsSharedRooms: false,
      allowsPrivateRooms: true,
      availableRoomTypes: ["double", "triple", "quad"],
      offersDining: true,
      availableMealPlans: ["room_only", "breakfast"],
      mealsAvailable: true,
      validFrom: null,
      validUntil: null,
      locationNotes: "Clock Tower plaza access",
      isVerified: true,
      googleMapsUrl: "https://maps.google.com/?q=21.4188,39.8262",
      latitude: 21.4188,
      longitude: 39.8262,
      isFeatured: true,
      sortOrder: 1,
      updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    }

    const unGeocodedHotel: PublicHotelDto = {
      ...geocodedHotel,
      id: "99999999-9999-4999-8999-999999999992",
      name: "Al Kiswah Towers",
      starRating: 3,
      distanceMeters: 900,
      distanceLabel: "900m — 24/7 Shuttle",
      accessType: "shuttle",
      googleMapsUrl:
        "https://www.google.com/maps/search/?api=1&query=Al+Kiswah+Towers+Makkah",
      latitude: null,
      longitude: null,
      sortOrder: 2,
    }

    const html = renderToStaticMarkup(
      React.createElement(GuidesHotelsSpokeView, {
        city: "makkah",
        hotels: [geocodedHotel, unGeocodedHotel],
      })
    )

    const scriptMatches = Array.from(
      html.matchAll(
        /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g
      )
    )
    expect(scriptMatches.length).toBeGreaterThanOrEqual(1)

    const parsedBlocks = scriptMatches.map(
      (m) => JSON.parse(m[1]!) as Record<string, unknown>
    )
    const itemList = parsedBlocks.find((b) => b["@type"] === "ItemList")
    expect(itemList).toBeDefined()

    const elements = itemList!.itemListElement as Array<{
      position: number
      item: Record<string, unknown>
    }>
    expect(elements).toHaveLength(2)

    // Geocoded hotel emits both hasMap and geo
    expect(elements[0]!.item.hasMap).toBe(
      "https://maps.google.com/?q=21.4188,39.8262"
    )
    expect(elements[0]!.item.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 21.4188,
      longitude: 39.8262,
    })

    // Ungeocoded hotel still emits hasMap and cleanly omits geo
    expect(elements[1]!.item.hasMap).toBe(
      "https://www.google.com/maps/search/?api=1&query=Al+Kiswah+Towers+Makkah"
    )
    expect(elements[1]!.item.geo).toBeUndefined()
  })
})
