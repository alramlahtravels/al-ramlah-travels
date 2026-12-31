// covers: AC-3, AC-4, AC-5, AC-6
import "../setup/hermetic-env"
import * as fs from "node:fs"
import * as path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { InquirySnapshot } from "@/db/schema/jsonb-parsers"
import { sanitizeInquirySnapshotForStaff } from "@/lib/domain/application-drift"

const mockState = vi.hoisted(() => ({
  role: "super_admin" as "super_admin" | "staff",
  applicationRow: null as Record<string, unknown> | null,
  applicationList: [] as Array<Record<string, unknown>>,
  paymentRows: [] as Array<Record<string, unknown>>,
  compatibleCandidates: [] as Array<Record<string, unknown>>,
  selectOverride: null as
    | ((table: unknown, callIndex: number) => unknown[])
    | null,
  selectCallIndex: 0,
  executedSql: [] as string[],
  executeHandler: null as
    | ((sqlText: string) => { rows: Array<Record<string, unknown>> })
    | null,
}))

function extractDrizzleSqlText(node: unknown): string {
  if (typeof node === "string") return node
  if (!node || typeof node !== "object") return ""
  const rec = node as Record<string, unknown>
  if (
    Array.isArray(rec.value) &&
    rec.value.every((v) => typeof v === "string")
  ) {
    return rec.value.join("")
  }
  if (Array.isArray(rec.queryChunks)) {
    return rec.queryChunks.map(extractDrizzleSqlText).join("")
  }
  return ""
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => React.createElement("a", { href, ...rest }, children),
}))

vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({
    open,
    children,
  }: {
    open?: boolean
    children: React.ReactNode
  }) =>
    open ? React.createElement("div", { "data-testid": "sheet" }, children) : null,
  SheetContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  SheetHeader: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  SheetTitle: ({ children }: { children: React.ReactNode }) =>
    React.createElement("h2", null, children),
  SheetDescription: ({ children }: { children: React.ReactNode }) =>
    React.createElement("p", null, children),
  SheetFooter: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
}))

vi.mock("@/components/ui/drawer", () => ({
  Drawer: ({
    open,
    children,
  }: {
    open?: boolean
    children: React.ReactNode
  }) =>
    open ? React.createElement("div", { "data-testid": "drawer" }, children) : null,
  DrawerContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DrawerHeader: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DrawerTitle: ({ children }: { children: React.ReactNode }) =>
    React.createElement("h2", null, children),
  DrawerDescription: ({ children }: { children: React.ReactNode }) =>
    React.createElement("p", null, children),
  DrawerFooter: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", null, children),
  DrawerClose: ({ children }: { children?: React.ReactNode }) =>
    React.createElement("button", { type: "button" }, children),
}))

vi.mock("@/lib/auth-guard", () => ({
  requireAdminPageSession: vi.fn(async () => ({
    user: {
      id: "11111111-1111-4111-8111-111111111111",
      email:
        mockState.role === "super_admin"
          ? "super@alramlahtravels.com"
          : "staff@alramlahtravels.com",
      name:
        mockState.role === "super_admin" ? "Super Admin" : "Desk Consultant",
      role: mockState.role,
      mustChangePassword: false,
    },
  })),
}))

vi.mock("@/app/actions/pilgrim-documents", () => ({
  getAdminApplicationDocumentPortalData: vi.fn(async () => null),
  verifyPilgrimDocumentAction: vi.fn(async () => ({ success: true })),
  rejectPilgrimDocumentAction: vi.fn(async () => ({ success: true })),
  createOrRefreshDocumentPortalAction: vi.fn(async () => ({ success: true })),
  revokeDocumentPortalAction: vi.fn(async () => ({ success: true })),
}))

vi.mock("@/app/actions/quotes", () => ({
  getCompatibleInventoryTargetsForApplicationAction: vi.fn(async () => ({
    success: true,
    candidates: mockState.compatibleCandidates,
  })),
  reassignUnapprovedApplicationInventoryAction: vi.fn(async () => ({
    success: true,
  })),
  swapApprovedApplicationInventoryAction: vi.fn(async () => ({
    success: true,
  })),
  updateApplicationSupplierPnrAction: vi.fn(async () => ({ success: true })),
  setVoucherEarlyUnlockOverrideAction: vi.fn(async () => ({
    success: true,
    applicationId: "22222222-2222-4222-8222-222222222222",
    voucherOverride: {
      earlyUnlocked: true,
      reason: "Bank wire confirmed",
      overriddenByUserId: "11111111-1111-4111-8111-111111111111",
      overriddenAtIso: "2026-10-10T10:00:00Z",
    },
    voucherToken: "tok-test-1",
  })),
  saveDirectBookingPricingAction: vi.fn(async () => ({ success: true })),
  updateApplicationStatus: vi.fn(async () => ({ success: true })),
  recordApplicationPaymentAction: vi.fn(async () => ({ success: true })),
  verifyApplicationPaymentAction: vi.fn(async () => ({ success: true })),
  voidApplicationPaymentAction: vi.fn(async () => ({ success: true })),
  recordApplicationRefundAction: vi.fn(async () => ({ success: true })),
  issueApplicationVoucherTokenAction: vi.fn(async () => ({ success: true })),
  sendBookingSummaryEmailAction: vi.fn(async () => ({ success: true })),
}))

vi.mock("@/lib/domain/application-drift", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/domain/application-drift")>()
  return {
    ...actual,
    evaluateApplicationVendorDrift: vi.fn(async () => null),
  }
})

vi.mock("@/db", () => {
  const makeThenableResult = (rows: unknown[]) => {
    const base = Promise.resolve(rows) as Promise<unknown[]> & {
      limit: (n: number) => Promise<unknown[]>
      orderBy: () => Promise<unknown[]> & {
        limit: (n: number) => Promise<unknown[]>
      }
    }
    base.limit = () => Promise.resolve(rows)
    base.orderBy = () => {
      const ordered = Promise.resolve(rows) as Promise<unknown[]> & {
        limit: (n: number) => Promise<unknown[]>
      }
      ordered.limit = () => Promise.resolve(rows)
      return ordered
    }
    return base
  }

  const makeSelectChain = () => ({
    from: (table: unknown) => {
      const idx = mockState.selectCallIndex++
      const rows = mockState.selectOverride
        ? mockState.selectOverride(table, idx)
        : mockState.paymentRows
      return {
        where: () => makeThenableResult(rows),
        innerJoin: () => ({
          leftJoin: () => ({
            where: () => makeThenableResult(rows),
            orderBy: () => makeThenableResult(rows),
          }),
          where: () => makeThenableResult(rows),
          orderBy: () => makeThenableResult(rows),
        }),
        leftJoin: () => ({
          where: () => makeThenableResult(rows),
          orderBy: () => makeThenableResult(rows),
        }),
        orderBy: () => makeThenableResult(rows),
        limit: () => Promise.resolve(rows),
      }
    },
  })

  return {
    db: {
      query: {
        applications: {
          findFirst: vi.fn(async () => mockState.applicationRow),
          findMany: vi.fn(async () => mockState.applicationList),
        },
        ziyaratPlaces: {
          findMany: vi.fn(async () => []),
        },
        hotels: {
          findMany: vi.fn(async () => []),
        },
        vehicles: {
          findMany: vi.fn(async () => []),
        },
        transportSectors: {
          findMany: vi.fn(async () => []),
        },
        transportRates: {
          findMany: vi.fn(async () => []),
        },
        visaRates: {
          findMany: vi.fn(async () => []),
        },
        agencySettings: {
          findFirst: vi.fn(async () => null),
        },
        suppliers: {
          findMany: vi.fn(async () => []),
        },
        vendorSyncItems: {
          findMany: vi.fn(async () => []),
        },
        bookingFulfillmentLines: {
          findMany: vi.fn(async () => []),
        },
        applicationTravellers: {
          findMany: vi.fn(async () => []),
        },
      },
      select: vi.fn(() => makeSelectChain()),
      execute: vi.fn(async (query: unknown) => {
        const sqlText = extractDrizzleSqlText(query)
        mockState.executedSql.push(sqlText)
        return mockState.executeHandler
          ? mockState.executeHandler(sqlText)
          : { rows: [] }
      }),
    },
  }
})

import * as schema from "@/db/schema"
import ApplicationDetailPage from "@/app/admin/(dashboard)/applications/[id]/page"
import ApplicationVoucherPage from "@/app/admin/(dashboard)/applications/[id]/voucher/page"
import {
  ApplicationDossier,
  buildFlightRouteDisplayLabel,
  buildPortalBookingRefChecklist,
  formatConnectingRouteBadge,
} from "@/components/admin/applications/application-dossier"
import {
  ApplicationQuickDrawer,
  computePassengerManifestBreakdown,
  formatTriStateMealLabel,
} from "@/components/admin/applications/application-quick-drawer"
import { ApplicationsTable } from "@/components/admin/applications/applications-table"
import { BookingPricingAndPaymentCard } from "@/components/admin/applications/booking-pricing-and-payment-card"
import { queryAdminOverviewMetrics } from "@/components/admin/dashboard/overview-queries"
import { ApplicationsKanbanBoard } from "@/components/admin/hubs/applications-kanban-board"
import { AuditLogsClient } from "@/components/admin/settings/audit-logs-client"

const APP_ID = "22222222-2222-4222-8222-222222222222"

function buildRichSpec0069Snapshot(
  overrides: Partial<InquirySnapshot> = {}
): InquirySnapshot {
  return {
    schemaVersion: 1,
    capturedAtIso: "2026-10-10T09:00:00.000Z",
    bookingKind: "group_package",
    packageMode: "with_flight",
    citySequence: "madinah_makkah_madinah",
    landOnly: null,
    voucherOverride: null,
    vendor: {
      supplierId: "33333333-3333-4333-8333-333333333333",
      vendorKey: "upsky",
      supplierTier: "direct",
      adapter: "upsky_mcp",
      vendorExternalRef: "UPV-LHE-8892",
      rawOptionRef: "OPT-UPSKY-44",
      upstreamSource: "upsky_mcp",
      priceBasis: "commission_gross",
      commissionDeductionPkr: 15000,
      markupMode: "fixed_pkr",
      markupValue: 20000,
      upstreamRefs: {
        fixid: "FIX-99881",
        GroupOid: "GRP-OID-774",
        PackageOid: "PKG-OID-552",
        ticket_id: "TKT-3310",
        tour_id: "TOUR-812",
        group_price_detail_id: "GPD-449",
        package_id: "UP-7761",
        entry_no: "ENT-204",
        groupCode: "UG-908",
      },
      fulfillmentPolicy: {
        seatFulfillmentMode: "prepaid_unheld",
        bankSettlementReady: false,
        holdPolicySummary:
          "Prepaid settlement via UpSky Portal Bank before PNR release.",
        requiresPortal2fa: true,
      },
    },
    flight: {
      canonicalFlightKey: "WY-LHE-MED-2026-11-10",
      batchCode: "UPV-LHE-8892",
      gatewayCode: "LHE",
      arrivalAirportCode: "MED",
      sector: "LHE-MCT-MED",
      isRoundTrip: true,
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "MCT",
      segments: {
        outbound: [
          {
            leg: 1,
            flightNumber: "WY344",
            originCode: "LHE",
            destinationCode: "MCT",
            departureDate: "2026-11-10",
            departureTime: "03:30",
            arrivalTime: "05:20",
            arrivesNextDay: false,
          },
          {
            leg: 2,
            flightNumber: "WY675",
            originCode: "MCT",
            destinationCode: "MED",
            departureDate: "2026-11-10",
            departureTime: "08:15",
            arrivalTime: "11:05",
            arrivesNextDay: false,
          },
        ],
        return: [
          {
            leg: 1,
            flightNumber: "WY676",
            originCode: "MED",
            destinationCode: "MCT",
            departureDate: "2026-11-24",
            departureTime: "12:10",
            arrivalTime: "16:40",
            arrivesNextDay: false,
          },
          {
            leg: 2,
            flightNumber: "WY343",
            originCode: "MCT",
            destinationCode: "LHE",
            departureDate: "2026-11-24",
            departureTime: "21:15",
            arrivalTime: "01:45",
            arrivesNextDay: true,
          },
        ],
      },
      allowsChildren: true,
      allowsInfants: true,
      airlineIata: "WY",
      airlineName: "Oman Air",
      outboundFlightNumber: "WY344",
      outboundDate: "2026-11-10",
      outboundTime: "03:30",
      returnFlightNumber: "WY343",
      returnDate: "2026-11-24",
      returnTime: "21:15",
      baggageAllowance: "30kg + 7kg",
      mealIncluded: null,
      seatsRemainingAtInquiry: 12,
    },
    hotels: {
      stays: [
        {
          leg: 1,
          city: "madinah",
          name: "Pullman Zamzam Madinah",
          stars: 5,
          nights: 5,
          distanceMeters: 150,
          isShuttle: false,
          orSimilar: false,
        },
        {
          leg: 2,
          city: "makkah",
          name: "Swissotel Al Maqam Makkah",
          stars: 5,
          nights: 7,
          distanceMeters: 50,
          isShuttle: false,
          orSimilar: true,
        },
        {
          leg: 3,
          city: "madinah",
          name: "Anwar Al Madinah Movenpick",
          stars: 5,
          nights: 2,
          distanceMeters: 80,
          isShuttle: false,
          orSimilar: false,
        },
      ],
      inclusions: {
        visa: true,
        transport: true,
        ziyarat: true,
        giftedInclusions: ["Complimentary Ihram Kit"],
        hotelMealPlan: "breakfast",
      },
      roomOccupancyRule: 4,
    },
    pricing: {
      selectedRoomType: "quad",
      pax: {
        adults: 2,
        childrenWithBed: 1,
        childrenWithoutBed: 1,
        infants: 1,
      },
      unitRetailPkr: 310000,
      unitNetPkr: 265000,
      cwbRetailPkr: 215000,
      cwbNetPkr: 190000,
      infantRetailPkr: 78000,
      infantNetPkr: 68000,
      totalRetailPkr: 1223000,
      totalNetPkr: 1053000,
      pricingBreakdown: {
        priceBasis: "commission_gross",
        grossPayablePerPaxPkr: 280000,
        grossPayableTotalPkr: 1113000,
        commissionDeductionPerPaxPkr: 15000,
        commissionDeductionTotalPkr: 60000,
        effectiveNetTotalPkr: 1053000,
      },
    },
    backupVendors: [],
    swapHistory: [
      {
        swappedAtIso: "2026-10-11T12:00:00.000Z",
        swappedByUserId: "11111111-1111-4111-8111-111111111111",
        reason: "Switched from Jeddah entry to Madinah-first Oman Air batch",
        previousSupplierId: "44444444-4444-4444-8444-444444444444",
        nextSupplierId: "33333333-3333-4333-8333-333333333333",
        previousPackageId: "55555555-5555-4555-8555-555555555555",
        nextPackageId: "66666666-6666-4666-8666-666666666666",
        previousDepartureId: "77777777-7777-4777-8777-777777777777",
        nextDepartureId: "88888888-8888-4888-8888-888888888888",
        previousOptionCode: "OPT-OLD",
        nextOptionCode: "OPT-UPSKY-44",
        previousNetPkr: 1090000,
        nextNetPkr: 1053000,
      },
    ],
    ...overrides,
  }
}

function buildMockDbApplicationRow(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  const snapshot = buildRichSpec0069Snapshot()
  return {
    id: APP_ID,
    referenceNumber: "AR-2026-0069",
    source: "group_booking",
    status: "approved",
    presetMode: "group_package",
    customerName: "Muhammad Tariq",
    customerPhone: "+923001234567",
    customerWhatsapp: "+923001234567",
    customerCity: "Lahore",
    customerEmail: "tariq@example.com",
    specialRequests: null,
    revisionNotesCustomer: null,
    selectedRoomType: "quad",
    selectedHotelOptionCode: "UPV-OPT-44",
    hajjConsultationType: null,
    hajjInquiryJson: null,
    adults: 2,
    children: 2,
    childrenWithoutBed: 1,
    infants: 1,
    totalPassportCount: 5,
    bedAndSeatCount: 3,
    includeVisa: true,
    includeFlights: true,
    includeHotels: true,
    includeTransport: true,
    includeZiyarat: true,
    ksaArrivalDate: "2026-11-10",
    ksaDepartureDate: "2026-11-24",
    totalKsaDays: 14,
    calculatedVisaTier: "short_term",
    lockedVisaRatePerPersonPkr: 45000,
    calculatedVisaTotalPkr: 225000,
    citySequence: "madinah_makkah_madinah",
    entryAirport: "MED",
    exitAirport: "MED",
    flightRouteType: "connecting",
    cabinClass: "economy",
    agreedTotalPkr: 1223000,
    depositRequiredPkr: 300000,
    amountPaidPkr: 1223000,
    paymentStatus: "paid_in_full",
    supplierId: "33333333-3333-4333-8333-333333333333",
    supplierNetCostPkr: 1053000,
    commissionPkr: 170000,
    supplierPnr: "PNR-SECRET-88",
    customerPriceNotes: "Includes Oman Air 1-Stop + 5-star Madinah-first stays.",
    internalAdminNotes: "Super admin confidential margin note.",
    voucherToken: "tok-voucher-0069",
    vendorExternalRefSnapshot: "UPV-LHE-8892",
    rawOptionRefSnapshot: "OPT-UPSKY-44",
    upstreamSourceSnapshot: "upsky_mcp",
    inquirySnapshotJson: snapshot,
    selectedZiyaratPlaceIds: [],
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    landingPage: null,
    httpReferrer: null,
    createdAt: new Date("2026-10-10T09:00:00.000Z"),
    supplier: {
      id: "33333333-3333-4333-8333-333333333333",
      name: "UpSky B2B Consolidator",
      codePrefix: "UPV",
      supplierTier: "direct",
      vendorAdapter: "upsky_mcp",
      seatFulfillmentMode: "prepaid_unheld",
      bankSettlementReady: false,
      holdPolicySummary:
        "Prepaid settlement via UpSky Portal Bank before PNR release.",
      requiresPortal2fa: true,
    },
    departureCity: {
      id: "dep-city-lhe",
      cityName: "Lahore",
      airportCode: "LHE",
    },
    preferredAirline: {
      id: "air-wy",
      name: "Oman Air",
      iataCode: "WY",
    },
    ziyaratVehicle: null,
    groupPackage: {
      id: "66666666-6666-4666-8666-666666666666",
      title: "14-Day 5-Star Madinah-First Umrah",
      tier: "vip_5star",
      packageMode: "with_flight",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 7,
      makkahOrSimilar: true,
      madinahOrSimilar: false,
      stayLegsJson: snapshot.hotels?.stays ?? [],
      hotelMealPlan: "breakfast",
      inFlightMealIncluded: null,
      roomOccupancyRulesJson: {
        doubleMultiple: 2,
        tripleMultiple: 3,
        quadMultiple: 4,
        quintMultiple: 1,
      },
      priceBasis: "commission_gross",
      sharingPricePkr: 0,
      quintPricePkr: 0,
      quadPricePkr: 310000,
      triplePricePkr: 340000,
      doublePricePkr: 390000,
      infantPricePkr: 78000,
      netSharingPkr: null,
      netQuintPkr: null,
      netQuadPkr: 265000,
      netTriplePkr: 295000,
      netDoublePkr: 340000,
      netChildWithoutBedPkr: 190000,
      netInfantPkr: 68000,
      supplierId: "33333333-3333-4333-8333-333333333333",
      vendorExternalRef: "UPV-LHE-8892",
      upstreamSource: "upsky_mcp",
      markupMode: "fixed_pkr",
      markupValue: 20000,
      hasCustomMarkup: false,
      lastSyncedAt: new Date("2026-10-10T08:00:00.000Z"),
      multiHotelOptions: [
        {
          pkgCode: "UPV-OPT-44",
          label: "5-Star Haram View",
          makkahHotelName: "Swissotel Al Maqam Makkah",
          madinahHotelName: "Pullman Zamzam Madinah",
          quadPricePkr: 310000,
          netQuadPkr: 265000,
          netChildWithoutBedPkr: 190000,
          netInfantPkr: 68000,
        },
      ],
      makkahHotel: {
        id: "h-mak",
        name: "Swissotel Al Maqam Makkah",
        starRating: 5,
        distanceMeters: 50,
        distanceLabel: "50m Haram Clock Tower",
        accessType: "walking",
      },
      madinahHotel: {
        id: "h-mad",
        name: "Pullman Zamzam Madinah",
        starRating: 5,
        distanceMeters: 150,
        distanceLabel: "150m Masjid Nabawi",
        accessType: "walking",
      },
      airline: {
        id: "air-wy",
        name: "Oman Air",
        iataCode: "WY",
      },
    },
    groupDeparture: {
      id: "88888888-8888-4888-8888-888888888888",
      batchCode: "UPV-LHE-8892",
      departureDate: "2026-11-10",
      returnDate: "2026-11-24",
      totalSeats: 30,
      bookedSeats: 18,
      status: "open",
      arrivalAirportCode: "MED",
      isDirect: false,
      stopsCount: 1,
      viaAirportCode: "MCT",
      segmentsJson: snapshot.flight?.segments ?? null,
      outboundFlightNumber: "WY344",
      outboundTime: "03:30",
      returnFlightNumber: "WY343",
      returnTime: "21:15",
      flightScheduleSummary: "LHE-MCT-MED // MED-MCT-LHE",
      routingNote: "1-Stop via Muscat (MCT)",
      baggageAllowance: "30kg + 7kg",
      departureCity: {
        id: "dep-city-lhe",
        cityName: "Lahore",
        airportCode: "LHE",
      },
    },
    groupTicket: null,
    hotelStays: [],
    transportSegments: [],
    assignedStaff: null,
    ...overrides,
  }
}

beforeEach(() => {
  mockState.role = "super_admin"
  mockState.applicationRow = buildMockDbApplicationRow()
  mockState.applicationList = []
  mockState.paymentRows = [
    {
      id: "pay-1",
      entryType: "payment",
      amountPkr: 1223000,
      paymentMethod: "bank_transfer",
      bankReference: "MZN-2026-0069",
      receiptR2Key: null,
      notes: "Full bank transfer verified",
      verifiedAt: new Date("2026-10-10T10:30:00.000Z"),
      voidedAt: null,
      voidReason: null,
      createdAt: new Date("2026-10-10T10:00:00.000Z"),
    },
  ]
  mockState.compatibleCandidates = []
  mockState.selectOverride = null
  mockState.selectCallIndex = 0
  mockState.executedSql = []
  mockState.executeHandler = null
})

describe("Spec 0069 — FLOW-09 & T-061 Portal Booking Refs & Staff Redaction", () => {
  it("buildPortalBookingRefChecklist strictly returns [] for non-super_admin and full deduplicated refs for super_admin", () => {
    const staffEntries = buildPortalBookingRefChecklist({
      isSuperAdmin: false,
      vendorExternalRef: "UPV-LHE-8892",
      rawOptionRef: "OPT-UPSKY-44",
      upstreamSource: "upsky_mcp",
      upstreamRefs: {
        fixid: "FIX-99881",
        GroupOid: "GRP-OID-774",
        PackageOid: "PKG-OID-552",
      },
    })
    expect(staffEntries).toEqual([])

    const superEntries = buildPortalBookingRefChecklist({
      isSuperAdmin: true,
      vendorExternalRef: "UPV-LHE-8892",
      rawOptionRef: "OPT-UPSKY-44",
      upstreamSource: "upsky_mcp",
      upstreamRefs: {
        fixid: "FIX-99881",
        GroupOid: "GRP-OID-774",
        PackageOid: "PKG-OID-552",
        ticket_id: "TKT-3310",
        tour_id: "TOUR-812",
        group_price_detail_id: "GPD-449",
        package_id: "UP-7761",
        entry_no: "ENT-204",
        groupCode: "UG-908",
      },
    })
    expect(superEntries.map((e) => e.key)).toEqual([
      "vendorExternalRef",
      "rawOptionRef",
      "upstreamSource",
      "fixid",
      "GroupOid",
      "PackageOid",
      "ticket_id",
      "tour_id",
      "group_price_detail_id",
      "package_id",
      "entry_no",
      "groupCode",
    ])
    expect(superEntries.find((e) => e.key === "fixid")?.value).toBe("FIX-99881")
  })

  it("ApplicationDetailPage RSC strips upstreamRefs, holdPolicySummary, UpSky gross/commission, and raw PNR for staff while rendering them for super_admin", async () => {
    mockState.applicationRow = buildMockDbApplicationRow({
      supplierPnr: null,
    })
    mockState.selectOverride = (table) => {
      if (
        table === schema.visaRateCards ||
        table === schema.hotelRateCards ||
        table === schema.transportRateCards
      ) {
        return []
      }
      return mockState.paymentRows
    }

    // 1. Staff render
    mockState.role = "staff"
    const staffElement = await ApplicationDetailPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const staffHtml = renderToStaticMarkup(staffElement as React.ReactElement)

    // Operational cues ARE visible to staff
    expect(staffHtml).toContain("Prepaid Unheld")
    expect(staffHtml).toContain("Settlement Pending")
    expect(staffHtml).toContain("QR Voucher held until Supplier PNR is saved")
    expect(staffHtml).toContain("Approved · Confirming Airline &amp; Hotel Issuance")
    expect(staffHtml).toContain("1-Stop via MCT")
    expect(staffHtml).toContain("Child w/o Bed")

    // T-061 sensitive vendor/cost/portal data MUST NEVER appear for staff
    expect(staffHtml).not.toContain("Portal Booking Reference Checklist")
    expect(staffHtml).not.toContain("FIX-99881")
    expect(staffHtml).not.toContain("GRP-OID-774")
    expect(staffHtml).not.toContain("PKG-OID-552")
    expect(staffHtml).not.toContain("GPD-449")
    expect(staffHtml).not.toContain("UP-7761")
    expect(staffHtml).not.toContain("UpSky B2B Consolidator")
    expect(staffHtml).not.toContain(
      "Prepaid settlement via UpSky Portal Bank before PNR release."
    )
    expect(staffHtml).not.toContain("Gross Payable to Vendor")
    expect(staffHtml).not.toContain("Commission Credit")
    expect(staffHtml).not.toContain("1,113,000")
    expect(staffHtml).not.toContain("1,053,000")
    expect(staffHtml).not.toContain("Early-Release QR Voucher Override")
    expect(staffHtml).not.toContain("UPV-LHE-8892")

    // 2. Super Admin render
    mockState.role = "super_admin"
    const superElement = await ApplicationDetailPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const superHtml = renderToStaticMarkup(superElement as React.ReactElement)

    expect(superHtml).toContain("Portal Booking Reference Checklist")
    expect(superHtml).toContain("FIX-99881")
    expect(superHtml).toContain("GRP-OID-774")
    expect(superHtml).toContain("PKG-OID-552")
    expect(superHtml).toContain("GPD-449")
    expect(superHtml).toContain("UP-7761")
    expect(superHtml).toContain("Copy All Refs")
    expect(superHtml).toContain(
      "Prepaid settlement via UpSky Portal Bank before PNR release."
    )
    expect(superHtml).toContain("Portal 2FA Required")
    expect(superHtml).toContain("Gross Payable to Vendor")
    expect(superHtml).toContain("Commission Credit")
    expect(superHtml).toContain("1,113,000")
    expect(superHtml).toContain("60,000")
    expect(superHtml).toContain("1,053,000")
    expect(superHtml).toContain("Early-Release QR Voucher Override")
    expect(superHtml).toContain("Inventory Swap Audit History (1)")
  })

  it("ApplicationDossier & BookingPricingAndPaymentCard enforce component-level staff redaction even if raw props are passed", () => {
    const richSnapshot = buildRichSpec0069Snapshot()
    const staffSnap = sanitizeInquirySnapshotForStaff(richSnapshot)!
    const dossierHtml = renderToStaticMarkup(
      React.createElement(ApplicationDossier, {
        application: buildMockDbApplicationRow({
          supplierPnr: "PNR-LEAK-CHECK",
        }) as unknown as Parameters<typeof ApplicationDossier>[0]["application"],
        isSuperAdmin: false,
        staffInquirySnapshot: staffSnap,
        superAdminInquirySnapshot: richSnapshot,
        superAdminFulfillmentPolicy: richSnapshot.vendor?.fulfillmentPolicy,
        operationalFulfillment: {
          seatFulfillmentMode: "prepaid_unheld",
          bankSettlementReady: false,
          requiresPortal2fa: true,
        },
        hasActiveSupplierPnr: false,
        voucherEarlyUnlocked: false,
      })
    )

    expect(dossierHtml).not.toContain("FIX-99881")
    expect(dossierHtml).not.toContain("PNR-LEAK-CHECK")
    expect(dossierHtml).not.toContain("Gross Payable to Vendor")
    expect(dossierHtml).not.toContain(
      "Prepaid settlement via UpSky Portal Bank"
    )
    expect(dossierHtml).toContain("QR Voucher held until Supplier PNR is saved")

    const paymentCardStaffHtml = renderToStaticMarkup(
      React.createElement(BookingPricingAndPaymentCard, {
        application: {
          id: APP_ID,
          referenceNumber: "AR-2026-0069",
          source: "group_booking",
          status: "approved",
          customerName: "Muhammad Tariq",
          customerPhone: "+923001234567",
          customerWhatsapp: "+923001234567",
          ksaArrivalDate: "2026-11-10",
          ksaDepartureDate: "2026-11-24",
          totalPassportCount: 5,
          totalKsaDays: 14,
          agreedTotalPkr: 1223000,
          depositRequiredPkr: 300000,
          amountPaidPkr: 1223000,
          paymentStatus: "paid_in_full",
          supplierId: null,
          supplierNetCostPkr: 1053000,
          commissionPkr: 170000,
          customerPriceNotes: null,
          internalAdminNotes: "SECRET NOTE",
          voucherToken: "tok-voucher-0069",
          hasActiveSupplierPnr: false,
          supplierPnr: "PNR-LEAK-CHECK",
          seatFulfillmentMode: "prepaid_unheld",
          bankSettlementReady: false,
          voucherEarlyUnlocked: false,
          pricingBreakdown: richSnapshot.pricing.pricingBreakdown,
        },
        paymentsHistory: [],
        currentUserRole: "staff",
        rateHints: null,
        sarToPkrRate: 0,
        suppliers: [],
        portalPath: null,
      })
    )

    expect(paymentCardStaffHtml).toContain(
      "QR Voucher held until Supplier PNR is saved"
    )
    expect(paymentCardStaffHtml).not.toContain("Gross Payable to Vendor")
    expect(paymentCardStaffHtml).not.toContain("Commission Credit")
    expect(paymentCardStaffHtml).not.toContain("PNR-LEAK-CHECK")
    expect(paymentCardStaffHtml).not.toContain("SECRET NOTE")
    expect(paymentCardStaffHtml).not.toContain(
      "Early-Release QR Voucher Override"
    )
  })
})

describe("Spec 0069 — FLOW-11 Admin Printable Voucher Vendor Code Masking & FLOW-14 Prepaid Gate", () => {
  it("always masks raw supplier batch/ticket prefixes to ART-... even when printed by super_admin and never exposes wholesale net or upstreamRefs", async () => {
    mockState.role = "super_admin"
    const prefixes = [
      "UPV-LHE-8892",
      "SAR-JED-101",
      "SKY-DXB-404",
      "KPT-MED-202",
      "RHM-ISB-555",
      "TFC-KHI-303",
      "JNH-PEW-777",
    ]

    for (const rawBatchCode of prefixes) {
      const snap = buildRichSpec0069Snapshot({
        flight: {
          ...buildRichSpec0069Snapshot().flight!,
          batchCode: rawBatchCode,
        },
      })
      mockState.applicationRow = buildMockDbApplicationRow({
        supplierPnr: "CONFIRMED-PNR-77",
        inquirySnapshotJson: snap,
        groupDeparture: {
          ...(buildMockDbApplicationRow().groupDeparture as Record<
            string,
            unknown
          >),
          batchCode: rawBatchCode,
        },
      })

      const voucherEl = await ApplicationVoucherPage({
        params: Promise.resolve({ id: APP_ID }),
      })
      const voucherHtml = renderToStaticMarkup(voucherEl as React.ReactElement)

      expect(voucherHtml).toContain("ART-")
      expect(voucherHtml).not.toContain(rawBatchCode)
      expect(voucherHtml).not.toContain("FIX-99881")
      expect(voucherHtml).not.toContain("GRP-OID-774")
      expect(voucherHtml).not.toContain("1,053,000")
      expect(voucherHtml).not.toContain("1,113,000")
      expect(voucherHtml).not.toContain("UpSky B2B Consolidator")
      expect(voucherHtml).toContain("1-Stop via MCT")
      expect(voucherHtml).toContain("WY344")
      expect(voucherHtml).toContain("WY675")
      expect(voucherHtml).toContain("Madinah → Makkah → Madinah")
      expect(voucherHtml).toContain("1 Child w/o Bed")
      expect(voucherHtml).toContain("3 Hotel Beds · 4 Flight/Coach Seats")
    }
  })

  it("holds Admin Printable Voucher behind calm issuance state for prepaid_unheld booking without Supplier PNR, and unlocks once Early-Unlock Override is active", async () => {
    mockState.role = "super_admin"

    // Held without Supplier PNR or override
    mockState.applicationRow = buildMockDbApplicationRow({
      supplierPnr: null,
    })
    const heldEl = await ApplicationVoucherPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const heldHtml = renderToStaticMarkup(heldEl as React.ReactElement)
    expect(heldHtml).toContain(
      "Approved · Confirming Airline &amp; Hotel Issuance"
    )
    expect(heldHtml).not.toContain("Scan to Verify")

    // Unlocked via audited Early-Unlock override
    const overriddenSnap = buildRichSpec0069Snapshot({
      voucherOverride: {
        earlyUnlocked: true,
        reason: "Wire transfer verified with consolidator accounts",
        overriddenByUserId: "11111111-1111-4111-8111-111111111111",
        overriddenAtIso: "2026-10-10T11:00:00.000Z",
      },
    })
    mockState.applicationRow = buildMockDbApplicationRow({
      supplierPnr: null,
      inquirySnapshotJson: overriddenSnap,
    })
    const unlockedEl = await ApplicationVoucherPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const unlockedHtml = renderToStaticMarkup(unlockedEl as React.ReactElement)
    expect(unlockedHtml).toContain("Scan to Verify")
    expect(unlockedHtml).toContain("Official Pilgrimage Voucher")
  })
})

describe("Spec 0069 — FLOW-12 Passenger Manifest Math, FLOW-18 Kanban, FLOW-19/20/21/23 Truthfulness", () => {
  it("computes Hotel Beds vs Flight/Coach Seats vs Infant Passports accurately across with_flight, land_only, and group_ticket", () => {
    const withFlight = computePassengerManifestBreakdown({
      adults: 2,
      children: 2,
      childrenWithoutBed: 1,
      infants: 1,
      totalPassportCount: 5,
      source: "group_booking",
      includeFlights: true,
      packageMode: "with_flight",
    })
    expect(withFlight).toMatchObject({
      adults: 2,
      childrenTotal: 2,
      childrenWithBed: 1,
      childrenWithoutBed: 1,
      infants: 1,
      hotelBeds: 3,
      flightOrCoachSeats: 4,
      totalPassports: 5,
      isLandOnly: false,
      isTicketBooking: false,
    })

    const landOnly = computePassengerManifestBreakdown({
      adults: 2,
      children: 1,
      childrenWithoutBed: 1,
      infants: 1,
      source: "group_booking",
      includeFlights: false,
      packageMode: "land_only",
    })
    expect(landOnly).toMatchObject({
      hotelBeds: 2,
      flightOrCoachSeats: 3,
      isLandOnly: true,
      isTicketBooking: false,
      totalPassports: 4,
    })

    const groupTicket = computePassengerManifestBreakdown({
      adults: 2,
      children: 2,
      childrenWithoutBed: 0,
      infants: 1,
      source: "group_ticket",
      includeFlights: true,
    })
    expect(groupTicket).toMatchObject({
      hotelBeds: 0,
      flightOrCoachSeats: 4,
      totalPassports: 5,
      isLandOnly: false,
      isTicketBooking: true,
    })

    // Clamps out-of-range childrenWithoutBed gracefully
    const clamped = computePassengerManifestBreakdown({
      adults: 1,
      children: 1,
      childrenWithoutBed: 5,
      infants: 0,
    })
    expect(clamped.childrenWithoutBed).toBe(1)
    expect(clamped.childrenWithBed).toBe(0)
    expect(clamped.hotelBeds).toBe(1)
    expect(clamped.flightOrCoachSeats).toBe(2)
  })

  it("formats 1-Stop connecting badges, flight route labels, and tri-state ticket meals honestly", () => {
    expect(
      formatConnectingRouteBadge({
        isDirect: false,
        stopsCount: 1,
        viaAirportCode: "MCT",
      })
    ).toBe("1-Stop via MCT")
    expect(
      formatConnectingRouteBadge({
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
      })
    ).toBeNull()
    expect(
      buildFlightRouteDisplayLabel({
        isDirect: false,
        stopsCount: 1,
        viaAirportCode: "DXB",
      })
    ).toBe("1-Stop via DXB")
    expect(formatTriStateMealLabel(true)).toBe("In-Flight Meal Included")
    expect(formatTriStateMealLabel(false)).toBe("No In-Flight Meal")
    expect(formatTriStateMealLabel(null)).toBe("Meal Per Carrier Policy")
    expect(formatTriStateMealLabel(undefined)).toBe("Meal Per Carrier Policy")
  })

  it("renders honest Land-Only arrangement (own-flight + arrival date, zero phantom JED) on Admin Printable Voucher and Quick Drawer", async () => {
    const landOnlySnap = buildRichSpec0069Snapshot({
      packageMode: "land_only",
      citySequence: "madinah_makkah",
      flight: null,
      landOnly: {
        preferredArrivalDate: "2026-12-05",
        calculatedDepartureDate: "2026-12-19",
        ownFlightDetails: "EK-625 arriving JED 14:20",
      },
      vendor: {
        ...buildRichSpec0069Snapshot().vendor!,
        fulfillmentPolicy: {
          seatFulfillmentMode: "held_allotment",
          bankSettlementReady: true,
          holdPolicySummary: null,
          requiresPortal2fa: false,
        },
      },
    })

    mockState.role = "super_admin"
    mockState.applicationRow = buildMockDbApplicationRow({
      includeFlights: false,
      includeTransport: true,
      citySequence: "madinah_makkah",
      entryAirport: null,
      exitAirport: null,
      ksaArrivalDate: "2026-12-05",
      ksaDepartureDate: "2026-12-19",
      groupDeparture: null,
      groupPackage: {
        ...(buildMockDbApplicationRow().groupPackage as Record<
          string,
          unknown
        >),
        packageMode: "land_only",
      },
      inquirySnapshotJson: landOnlySnap,
    })

    const voucherEl = await ApplicationVoucherPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const voucherHtml = renderToStaticMarkup(voucherEl as React.ReactElement)

    expect(voucherHtml).toContain("Land-Only Arrangement (Own Flights)")
    expect(voucherHtml).toContain("2026-12-05")
    expect(voucherHtml).toContain("EK-625 arriving JED 14:20")
    expect(voucherHtml).not.toContain("Scheduled → Scheduled")
    expect(voucherHtml).not.toContain("Flight/Coach Seats")
    expect(voucherHtml).toContain("Coach Seats")

    const drawerHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        open: true,
        onOpenChange: () => {},
        isSuperAdmin: false,
        application: {
          id: APP_ID,
          referenceNumber: "AR-2026-0069",
          source: "group_booking",
          status: "quoted",
          customerName: "Muhammad Tariq",
          customerPhone: "+923001234567",
          customerWhatsapp: "+923001234567",
          customerCity: "Lahore",
          adults: 2,
          children: 2,
          childrenWithoutBed: 1,
          infants: 1,
          totalPassportCount: 5,
          totalKsaDays: 14,
          ksaArrivalDate: "2026-12-05",
          ksaDepartureDate: "2026-12-19",
          preferredArrivalDate: "2026-12-05",
          ownFlightDetails: "EK-625 arriving JED 14:20",
          citySequence: "madinah_makkah",
          agreedTotalPkr: 900000,
          depositRequiredPkr: 225000,
          amountPaidPkr: 0,
          paymentStatus: "unpaid",
          createdAt: "2026-10-10T09:00:00.000Z",
          includeFlights: false,
          includeTransport: true,
          groupPackage: {
            title: "14-Day Land-Only Umrah",
            packageMode: "land_only",
          },
          fulfillmentMode: "prepaid_unheld",
          bankSettlementReady: false,
          holdPolicySummary: "CONFIDENTIAL SUPPLIER HOLD NOTE",
          requiresPortal2fa: true,
        },
      })
    )

    expect(drawerHtml).toContain("Land-Only")
    expect(drawerHtml).toContain("Preferred Arrival: 2026-12-05")
    expect(drawerHtml).toContain("EK-625 arriving JED 14:20")
    expect(drawerHtml).toContain("Child w/o Bed")
    expect(drawerHtml).toContain("Hotel Beds")
    expect(drawerHtml).toContain("Prepaid Unheld")
    expect(drawerHtml).not.toContain("CONFIDENTIAL SUPPLIER HOLD NOTE")
    expect(drawerHtml).not.toContain("Portal 2FA")
  })

  it("renders group ticket tri-state meal status ('Meal Per Carrier Policy') and Kanban CWB/CNB badges cleanly", async () => {
    const ticketSnap = buildRichSpec0069Snapshot({
      bookingKind: "group_ticket",
      hotels: null,
      flight: {
        ...buildRichSpec0069Snapshot().flight!,
        batchCode: "JNH-PEW-777",
        sector: "LHE-MCT-JED",
        mealIncluded: null,
        isDirect: false,
        stopsCount: 1,
        viaAirportCode: "MCT",
      },
      vendor: {
        ...buildRichSpec0069Snapshot().vendor!,
        fulfillmentPolicy: {
          seatFulfillmentMode: "held_allotment",
          bankSettlementReady: true,
          holdPolicySummary: null,
          requiresPortal2fa: false,
        },
      },
    })

    mockState.role = "super_admin"
    mockState.applicationRow = buildMockDbApplicationRow({
      source: "group_ticket",
      includeHotels: false,
      includeTransport: false,
      includeZiyarat: false,
      includeVisa: false,
      groupPackage: null,
      groupDeparture: null,
      groupTicket: {
        id: "tkt-1",
        ticketCode: "JNH-PEW-777",
        category: "umrah",
        isRoundTrip: true,
        sector: "LHE-MCT-JED",
        originCode: "LHE",
        destinationCode: "JED",
        airlineNameSnapshot: "Oman Air",
        outboundFlightNumber: "WY344",
        outboundDate: "2026-11-10",
        outboundTime: "03:30",
        returnFlightNumber: "WY343",
        returnDate: "2026-11-24",
        returnTime: "21:15",
        baggageAllowance: "30kg",
        mealIncluded: null,
        allowsChildren: false,
        allowsInfants: true,
        isDirect: false,
        stopsCount: 1,
        viaAirportCode: "MCT",
        segmentsJson: ticketSnap.flight?.segments ?? null,
        totalSeats: 20,
        bookedSeats: 5,
        status: "open",
      },
      inquirySnapshotJson: ticketSnap,
    })

    const voucherEl = await ApplicationVoucherPage({
      params: Promise.resolve({ id: APP_ID }),
    })
    const voucherHtml = renderToStaticMarkup(voucherEl as React.ReactElement)

    expect(voucherHtml).toContain("Meal Per Carrier Policy")
    expect(voucherHtml).not.toContain("No Meal")
    expect(voucherHtml).toContain("1-Stop via MCT")
    expect(voucherHtml).toContain("ART-")
    expect(voucherHtml).not.toContain("JNH-PEW-777")

    const kanbanHtml = renderToStaticMarkup(
      React.createElement(ApplicationsKanbanBoard, {
        applications: [
          {
            id: APP_ID,
            referenceNumber: "AR-2026-0069",
            source: "group_booking",
            status: "quoted",
            customerName: "Muhammad Tariq",
            customerPhone: "+923001234567",
            customerWhatsapp: "+923001234567",
            customerCity: "Lahore",
            adults: 2,
            children: 2,
            childrenWithoutBed: 1,
            infants: 1,
            totalPassportCount: 5,
            totalKsaDays: 14,
            ksaArrivalDate: "2026-11-10",
            ksaDepartureDate: "2026-11-24",
            agreedTotalPkr: 1223000,
            amountPaidPkr: 0,
            paymentStatus: "unpaid",
            createdAt: "2026-10-10T09:00:00.000Z",
          },
        ],
        isSuperAdmin: true,
      })
    )

    expect(kanbanHtml).toContain("AR-2026-0069")
    expect(kanbanHtml).toContain("1CWB")
    expect(kanbanHtml).toContain("1CNB")
  })

  it("unlocks prepaid voucher gate cleanly for staff when hasActiveSupplierPnr is true without needing raw PNR, and shows Early-Release Override Active when overridden", () => {
    const baseApp = {
      id: APP_ID,
      referenceNumber: "AR-2026-0069",
      source: "group_booking" as const,
      status: "approved" as const,
      customerName: "Muhammad Tariq",
      customerPhone: "+923001234567",
      customerWhatsapp: "+923001234567",
      ksaArrivalDate: "2026-11-10",
      ksaDepartureDate: "2026-11-24",
      totalPassportCount: 5,
      totalKsaDays: 14,
      agreedTotalPkr: 1223000,
      depositRequiredPkr: 300000,
      amountPaidPkr: 1223000,
      paymentStatus: "paid_in_full",
      supplierId: null,
      supplierNetCostPkr: 0,
      commissionPkr: 0,
      customerPriceNotes: null,
      internalAdminNotes: null,
      voucherToken: "tok-voucher-0069",
      seatFulfillmentMode: "prepaid_unheld" as const,
      bankSettlementReady: false,
    }

    const staffUnlockedByPnrHtml = renderToStaticMarkup(
      React.createElement(BookingPricingAndPaymentCard, {
        application: {
          ...baseApp,
          hasActiveSupplierPnr: true,
          supplierPnr: null,
          voucherEarlyUnlocked: false,
        },
        paymentsHistory: [],
        currentUserRole: "staff",
        rateHints: null,
        sarToPkrRate: 0,
        suppliers: [],
        portalPath: null,
      })
    )
    expect(staffUnlockedByPnrHtml).toContain("Open &amp; Print Voucher")
    expect(staffUnlockedByPnrHtml).not.toContain(
      "QR Voucher held until Supplier PNR is saved"
    )

    const superOverriddenHtml = renderToStaticMarkup(
      React.createElement(BookingPricingAndPaymentCard, {
        application: {
          ...baseApp,
          hasActiveSupplierPnr: false,
          supplierPnr: null,
          voucherEarlyUnlocked: true,
          voucherOverride: {
            earlyUnlocked: true,
            reason: "Wire cleared by finance",
            overriddenByUserId: "11111111-1111-4111-8111-111111111111",
            overriddenAtIso: "2026-10-10T11:00:00.000Z",
          },
        },
        paymentsHistory: [],
        currentUserRole: "super_admin",
        rateHints: null,
        sarToPkrRate: 0,
        suppliers: [],
        portalPath: null,
      })
    )
    expect(superOverriddenHtml).toContain("Early-Release Override Active")
    expect(superOverriddenHtml).toContain("Wire cleared by finance")
    expect(superOverriddenHtml).toContain("Revoke Override")
  })
})

describe("Admin Overview, Desk, Applications & Settings Audit Regressions", () => {
  it("hides Hotel Beds & bed-split grid when includeHotels === false across manifest math, Quick Drawer, Dossier, and ApplicationsTable", () => {
    const flightsOnlyManifest = computePassengerManifestBreakdown({
      adults: 2,
      children: 1,
      childrenWithoutBed: 0,
      infants: 1,
      totalPassportCount: 4,
      bedAndSeatCount: 3,
      source: "custom_builder",
      includeFlights: true,
      includeHotels: false,
    })
    expect(flightsOnlyManifest).toMatchObject({
      hasHotelBeds: false,
      hotelBeds: 0,
      flightOrCoachSeats: 3,
      totalPassports: 4,
      isLandOnly: false,
      isTicketBooking: false,
    })

    const visaOnlyManifest = computePassengerManifestBreakdown({
      adults: 2,
      children: 0,
      infants: 0,
      totalPassportCount: 2,
      bedAndSeatCount: 2,
      source: "custom_builder",
      includeFlights: false,
      includeHotels: false,
    })
    expect(visaOnlyManifest).toMatchObject({
      hasHotelBeds: false,
      hotelBeds: 0,
      isLandOnly: false,
      isTicketBooking: false,
    })

    // Quick Drawer: Flights-only Custom Builder (`ART-20261222-BATCVPUXES` pattern)
    const flightsOnlyDrawerHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        open: true,
        onOpenChange: () => {},
        isSuperAdmin: false,
        application: {
          id: APP_ID,
          referenceNumber: "ART-20261222-BATCVPUXES",
          source: "custom_builder",
          status: "pending_quote",
          customerName: "Bilal Ahmed",
          customerPhone: "+923001234567",
          customerCity: "Lahore",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          includeVisa: false,
          includeFlights: true,
          includeHotels: false,
          includeTransport: false,
          includeZiyarat: false,
          createdAt: "2026-10-10T09:00:00.000Z",
        },
      })
    )
    expect(flightsOnlyDrawerHtml).not.toContain("Hotel Bed")
    expect(flightsOnlyDrawerHtml).not.toContain("Child w/ Bed")
    expect(flightsOnlyDrawerHtml).not.toContain("Child w/o Bed")
    expect(flightsOnlyDrawerHtml).toContain("Flight Seats")
    expect(flightsOnlyDrawerHtml).toContain("Adults")
    expect(flightsOnlyDrawerHtml).toContain("Children")

    // Quick Drawer: Visa-only Custom Builder hides both Hotel Beds and Flight/Coach Seats
    const visaOnlyDrawerHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        open: true,
        onOpenChange: () => {},
        isSuperAdmin: false,
        application: {
          id: APP_ID,
          referenceNumber: "ART-20261222-VISAONLY",
          source: "custom_builder",
          status: "pending_quote",
          customerName: "Sana Tariq",
          customerPhone: "+923001234567",
          customerCity: "Karachi",
          adults: 2,
          children: 1,
          infants: 0,
          totalPassportCount: 3,
          bedAndSeatCount: 3,
          includeVisa: true,
          includeFlights: false,
          includeHotels: false,
          includeTransport: false,
          includeZiyarat: false,
          createdAt: "2026-10-10T09:00:00.000Z",
        },
      })
    )
    expect(visaOnlyDrawerHtml).not.toContain("Hotel Bed")
    expect(visaOnlyDrawerHtml).not.toContain("Child w/ Bed")
    expect(visaOnlyDrawerHtml).not.toContain("Flight Seats")
    expect(visaOnlyDrawerHtml).not.toContain("Flight/Coach Seats")
    expect(visaOnlyDrawerHtml).not.toContain("Coach Seats")
    expect(visaOnlyDrawerHtml).not.toContain("Land-Only")

    // ApplicationDossier: Flights-only Custom Builder hides Hotel Beds & bed-split grid
    const flightsOnlyDossierHtml = renderToStaticMarkup(
      React.createElement(ApplicationDossier, {
        application: buildMockDbApplicationRow({
          source: "custom_builder",
          presetMode: "flights_only",
          includeVisa: false,
          includeFlights: true,
          includeHotels: false,
          includeTransport: false,
          includeZiyarat: false,
          groupPackage: null,
          groupDeparture: null,
          groupTicket: null,
          adults: 2,
          children: 0,
          childrenWithoutBed: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          inquirySnapshotJson: null,
        }) as unknown as Parameters<typeof ApplicationDossier>[0]["application"],
        isSuperAdmin: false,
        staffInquirySnapshot: null,
        superAdminInquirySnapshot: null,
      })
    )
    expect(flightsOnlyDossierHtml).not.toContain("Hotel Bed")
    expect(flightsOnlyDossierHtml).not.toContain("Children w/ Bed")
    expect(flightsOnlyDossierHtml).not.toContain("Children w/o Bed")
    expect(flightsOnlyDossierHtml).toContain("Flight Seats")

    // ApplicationsTable: renders Seats for flights-only, Pax-only for visa-only, and Beds for hotels-included
    const tableHtml = renderToStaticMarkup(
      React.createElement(ApplicationsTable, {
        isSuperAdmin: false,
        applications: [
          {
            id: "row-flights",
            referenceNumber: "ART-20261222-FLT1",
            source: "custom_builder",
            status: "pending_quote",
            presetMode: "flights_only",
            customerName: "Flights Pilgrim",
            customerPhone: "+923001111111",
            customerWhatsapp: "+923001111111",
            customerCity: "Lahore",
            adults: 2,
            children: 0,
            infants: 0,
            totalPassportCount: 2,
            bedAndSeatCount: 2,
            includeVisa: false,
            includeFlights: true,
            includeHotels: false,
            includeTransport: false,
            includeZiyarat: false,
            ksaArrivalDate: "2026-11-10",
            ksaDepartureDate: "2026-11-24",
            totalKsaDays: 14,
            calculatedVisaTotalPkr: null,
            createdAt: new Date("2026-10-10T09:00:00.000Z"),
          },
          {
            id: "row-visa",
            referenceNumber: "ART-20261222-VISA1",
            source: "custom_builder",
            status: "pending_quote",
            presetMode: "visa_only",
            customerName: "Visa Pilgrim",
            customerPhone: "+923002222222",
            customerWhatsapp: "+923002222222",
            customerCity: "Islamabad",
            adults: 3,
            children: 0,
            infants: 1,
            totalPassportCount: 4,
            bedAndSeatCount: 3,
            includeVisa: true,
            includeFlights: false,
            includeHotels: false,
            includeTransport: false,
            includeZiyarat: false,
            ksaArrivalDate: null,
            ksaDepartureDate: null,
            totalKsaDays: null,
            calculatedVisaTotalPkr: 180000,
            createdAt: new Date("2026-10-10T09:00:00.000Z"),
          },
        ],
      })
    )
    expect(tableHtml).toContain("2 Pax (2 Seats)")
    expect(tableHtml).toContain("4 Pax (1 Inf)")
    expect(tableHtml).not.toContain("Beds")
  })

  it("renders a single unified SLA Overdue badge in ApplicationQuickDrawer with exact elapsed hours and consistent nowMs", () => {
    const overdueHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        open: true,
        onOpenChange: () => {},
        slaHours: 24,
        nowMs: Date.parse("2026-10-11T15:30:00.000Z"),
        application: {
          id: APP_ID,
          referenceNumber: "ART-2026-SLA1",
          source: "custom_builder",
          status: "pending_quote",
          customerName: "Overdue Pilgrim",
          customerPhone: "+923001234567",
          customerCity: "Lahore",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          includeHotels: true,
          createdAt: "2026-10-10T09:00:00.000Z",
        },
      })
    )
    expect(overdueHtml).toContain("SLA Overdue · 30h+")
    expect(overdueHtml).not.toContain("SLA Overdue (24h+)")
    expect(overdueHtml).not.toContain("h+ SLA")
    expect(overdueHtml.match(/SLA Overdue/g)?.length).toBe(1)

    const withinSlaHtml = renderToStaticMarkup(
      React.createElement(ApplicationQuickDrawer, {
        open: true,
        onOpenChange: () => {},
        slaHours: 24,
        nowMs: Date.parse("2026-10-10T19:00:00.000Z"),
        application: {
          id: APP_ID,
          referenceNumber: "ART-2026-SLA2",
          source: "custom_builder",
          status: "pending_quote",
          customerName: "Fresh Pilgrim",
          customerPhone: "+923001234567",
          customerCity: "Lahore",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          includeHotels: true,
          createdAt: "2026-10-10T09:00:00.000Z",
        },
      })
    )
    expect(withinSlaHtml).not.toContain("SLA Overdue")
  })

  it("enforces void/refund subtraction in Overview revenue SQL and T-061 vendor code masking for staff", async () => {
    const setupOverviewMocks = () => {
      mockState.selectCallIndex = 0
      mockState.executedSql = []
      mockState.applicationList = [
        {
          id: APP_ID,
          referenceNumber: "ART-2026-OV1",
          source: "group_ticket",
          status: "approved",
          presetMode: "group_ticket",
          customerName: "Overview Pilgrim",
          customerPhone: "+923001234567",
          customerWhatsapp: "+923001234567",
          customerCity: "Lahore",
          adults: 2,
          children: 0,
          infants: 0,
          totalPassportCount: 2,
          bedAndSeatCount: 2,
          includeVisa: false,
          includeFlights: true,
          includeHotels: false,
          includeTransport: false,
          includeZiyarat: false,
          ksaArrivalDate: "2026-11-10",
          ksaDepartureDate: "2026-11-24",
          totalKsaDays: 14,
          calculatedVisaTotalPkr: null,
          agreedTotalPkr: 350000,
          amountPaidPkr: 350000,
          paymentStatus: "paid_in_full",
          quoteSentAt: null,
          createdAt: new Date("2026-10-10T09:00:00.000Z"),
          departureCity: { cityName: "Lahore", airportCode: "LHE" },
          groupPackage: null,
          groupTicket: { ticketCode: "SKY-LHE-901", sector: "LHE-JED" },
        },
      ]
      let depCalls = 0
      let tktCalls = 0
      mockState.selectOverride = (table) => {
        if (table === schema.agencySettings) {
          return [{ slaOverdueHours: 24, sarToPkrRate: "76" }]
        }
        if (table === schema.visaRateCards) {
          return [
            {
              adultPayable: 40_000,
              childPayable: 35_000,
              currency: "PKR",
              vendorRoePkrPerSar: null,
              visaBundleType: "visa_only",
              durationBand: "short_term_30d",
              supplierName: "SAER",
            },
          ]
        }
        if (table === schema.umrahFlightGroups) {
          depCalls += 1
          if (depCalls === 1) {
            return [
              {
                id: "dep-1",
                batchCode: "SAR-LHE-101",
                departureDate: "2026-11-10",
                returnDate: "2026-11-24",
                totalSeats: 20,
                bookedSeats: 18,
                status: "filling_fast",
                durationDays: 14,
                airlineNameSnapshot: "Saudia",
                leadOptionTitle: "14-Day Gold Umrah",
                leadOptionTier: "gold",
              },
            ]
          }
          return [{ totalSeats: 20, bookedSeats: 18 }]
        }
        if (table === schema.groupTickets) {
          tktCalls += 1
          if (tktCalls === 1) {
            return [
              {
                id: "tkt-1",
                ticketCode: "UPK-ISB-202",
                sector: "ISB-JED",
                category: "umrah",
                airlineNameSnapshot: "Saudia",
                outboundDate: "2026-11-12",
                returnDate: "2026-11-26",
                totalSeats: 15,
                bookedSeats: 5,
                status: "open",
              },
            ]
          }
          return [{ totalSeats: 15, bookedSeats: 5 }]
        }
        return []
      }
      mockState.executeHandler = (sqlText) => {
        if (sqlText.includes("collected_revenue_pkr")) {
          return { rows: [{ collected_revenue_pkr: 250000 }] }
        }
        if (sqlText.includes("AS collected_pkr")) {
          return { rows: [{ month_key: "2026-10", collected_pkr: 250000 }] }
        }
        return { rows: [{}] }
      }
    }

    // 1. Staff (and default fail-closed) must mask SAR-/UPK-/SKY- to ART-
    setupOverviewMocks()
    const staffOverview = await queryAdminOverviewMetrics({
      range: "all",
      now: new Date("2026-10-15T10:00:00.000Z"),
      isSuperAdmin: false,
    })

    const paymentSqlQueries = mockState.executedSql.filter((q) =>
      q.includes("FROM application_payments ap")
    )
    expect(paymentSqlQueries).toHaveLength(2)
    for (const q of paymentSqlQueries) {
      expect(q).toContain("AND ap.voided_at IS NULL")
      expect(q).toContain(
        "WHEN ap.entry_type = 'refund' THEN -ap.amount_pkr"
      )
      expect(q).toContain("ELSE ap.amount_pkr")
    }
    expect(staffOverview.kpiData.collectedRevenuePkr).toBe(250000)

    const staffCodes = [
      ...staffOverview.groupDepartures.map((d) => d.batchCode),
      ...staffOverview.recentApplications.map(
        (a) => a.groupTicket?.ticketCode ?? ""
      ),
    ]
    for (const code of staffCodes) {
      expect(code).toMatch(/^ART-/)
      expect(code).not.toMatch(/^(SAR|UPK|SKY)-/)
    }
    const staffInsightsJson = JSON.stringify(staffOverview.smartInsights)
    expect(staffInsightsJson).not.toContain("SAR-LHE-101")
    expect(staffInsightsJson).toContain("ART-LHE-101")

    // 2. Super Admin retains raw vendor codes
    setupOverviewMocks()
    const superOverview = await queryAdminOverviewMetrics({
      range: "all",
      now: new Date("2026-10-15T10:00:00.000Z"),
      isSuperAdmin: true,
    })
    expect(superOverview.groupDepartures.map((d) => d.batchCode)).toEqual([
      "SAR-LHE-101",
      "UPK-ISB-202",
    ])
    expect(superOverview.recentApplications[0]?.groupTicket?.ticketCode).toBe(
      "SKY-LHE-901"
    )
  })

  it("verifies page wiring for Overview, Applications, Desk, Settings SSR health, and updated copy", () => {
    const readWeb = (relPath: string) =>
      fs.readFileSync(path.join(process.cwd(), relPath), "utf8")

    const overviewPageSrc = readWeb("app/admin/(dashboard)/page.tsx")
    expect(overviewPageSrc).toContain("isSuperAdmin,")

    const appsPageSrc = readWeb("app/admin/(dashboard)/applications/page.tsx")
    expect(appsPageSrc).toContain("slaOverdueHours={slaOverdueHours}")
    expect(appsPageSrc).toContain("isSuperAdmin={isSuperAdmin}")

    const deskPageSrc = readWeb("app/admin/(dashboard)/desk/page.tsx")
    expect(deskPageSrc).toContain("childrenWithoutBed:")
    expect(deskPageSrc).toContain("fulfillmentMode,")
    expect(deskPageSrc).toContain("bankSettlementReady,")
    expect(deskPageSrc).toContain("hasSupplierPnr,")
    expect(deskPageSrc).toContain("voucherHeldForSupplierPnr,")
    expect(deskPageSrc).toContain("packageMode: effectivePackageMode")

    const settingsPageSrc = readWeb("app/admin/(dashboard)/settings/page.tsx")
    expect(settingsPageSrc).toContain(
      "vendorSyncWindowStartPkt: syncControlPlane?.settings.windowStartPkt"
    )
    expect(settingsPageSrc).toContain(
      "vendorSyncWindowEndPkt: syncControlPlane?.settings.windowEndPkt"
    )
    expect(settingsPageSrc).toContain(
      "vendorSyncCadenceMinutes: syncControlPlane?.settings.cadenceMinutes"
    )

    const connectionsSrc = readWeb(
      "components/admin/hubs/connections-settings-client.tsx"
    )
    expect(connectionsSrc).toContain("9-subsystem config readiness")
    expect(connectionsSrc).not.toContain("10-subsystem")
    expect(connectionsSrc).not.toContain("8-subsystem")

    const auditLogsHtml = renderToStaticMarkup(
      React.createElement(AuditLogsClient, { logs: [] })
    )
    expect(auditLogsHtml).toContain("50 per page")
    expect(auditLogsHtml).not.toContain("Latest 200")
  })
})
