import { beforeEach, describe, expect, it, vi } from "vitest"

const {
  mockSession,
  mockRequireAdmin,
  mockRequireSuperAdmin,
  mockRevalidatePath,
  mockRevalidateInventorySeoPaths,
  selectResultsQueue,
  updateResultsQueue,
  insertResultsQueue,
  insertedRows,
  updatedRows,
  mockDb,
} = vi.hoisted(() => {
  const session = {
    user: {
      id: "user-super-1",
      name: "Owner",
      email: "owner@alramlahtravels.com",
      role: "super_admin" as "super_admin" | "staff",
      isActive: true,
      mustChangePassword: false,
    },
  }
  const reqAdmin = vi.fn(async () => session)
  const reqSuperAdmin = vi.fn(async () => {
    if (session.user.role !== "super_admin") {
      throw new Error("Forbidden: Super Administrator privilege required")
    }
    return session
  })
  const revPath = vi.fn()
  const revSeoPaths = vi.fn()
  const selQueue: unknown[] = []
  const updQueue: unknown[] = []
  const insQueue: unknown[] = []
  const insRows: Array<{ table: unknown; values: unknown }> = []
  const updRows: Array<{ values: unknown }> = []

  function makeSelectChain(result: unknown) {
    const promise = Promise.resolve(result)
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      groupBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      for: () => promise,
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise),
    }
    return chain
  }

  function makeUpdateChain(result: unknown) {
    const promise = Promise.resolve(result)
    const chain = {
      set: (values: unknown) => {
        updRows.push({ values })
        return chain
      },
      where: () => chain,
      returning: () => promise,
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise),
    }
    return chain
  }

  function makeInsertChain(table: unknown, result: unknown) {
    const chain = {
      values: (values: unknown) => {
        insRows.push({ table, values })
        const promise = Promise.resolve(result)
        return {
          onConflictDoUpdate: (conflictArgs: { set: unknown }) => {
            updRows.push({ values: conflictArgs.set })
            return {
              returning: () => promise,
              then: promise.then.bind(promise),
              catch: promise.catch.bind(promise),
            }
          },
          returning: () => promise,
          then: promise.then.bind(promise),
          catch: promise.catch.bind(promise),
        }
      },
    }
    return chain
  }

  const dbObj = {
    select: () => makeSelectChain(selQueue.shift() ?? []),
    update: () => makeUpdateChain(updQueue.shift() ?? []),
    insert: (table: unknown) => makeInsertChain(table, insQueue.shift() ?? []),
  }

  return {
    mockSession: session,
    mockRequireAdmin: reqAdmin,
    mockRequireSuperAdmin: reqSuperAdmin,
    mockRevalidatePath: revPath,
    mockRevalidateInventorySeoPaths: revSeoPaths,
    selectResultsQueue: selQueue,
    updateResultsQueue: updQueue,
    insertResultsQueue: insQueue,
    insertedRows: insRows,
    updatedRows: updRows,
    mockDb: dbObj,
  }
})

vi.mock("@/lib/auth-guard", () => ({
  requireAdmin: () => mockRequireAdmin(),
  requireSuperAdmin: () => mockRequireSuperAdmin(),
}))

vi.mock("@/db", () => ({
  db: mockDb,
  withTransaction: async <T>(fn: (tx: typeof mockDb) => Promise<T>) =>
    fn(mockDb),
}))

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}))

vi.mock("@/lib/seo/revalidate-public", () => ({
  revalidateInventorySeoPaths: (...args: unknown[]) =>
    mockRevalidateInventorySeoPaths(...args),
}))

import { auditLogs } from "@/db/schema/audit-logs"
import {
  KSA_VAT_MUNI_TAX_MULTIPLIER,
  overridePackageOptionPricesSchema,
  setRateCardHygieneStatusSchema,
  updateGlobalSyncSettingsSchema,
  upsertHotelRateCardSchema,
  upsertVisaRateCardSchema,
} from "@/lib/validations/v2-inventory-sync"
import {
  DEFAULT_SYNC_GLOBAL_SETTINGS,
  TWELVE_MCP_DAEMON_ADAPTERS,
  buildTwelveDaemonHealthSnapshot,
  queryD10RateCardsSnapshot,
  queryFlightGroupOptions,
  queryGroupedUmrahInventory,
} from "@/lib/queries/v2-inventory-sync"
import {
  loadFlightGroupOptionsAction,
  overridePackageOptionPricesAction,
  setRateCardHygieneStatusAction,
  togglePackageOptionPublishAction,
  updateGroupTicketFlashDealAction,
  updatePackageOptionFlashDealAction,
  upsertHotelRateCardAction,
} from "@/app/actions/v2-inventory"
import {
  clearSupplierCooldownAction,
  resolveQuarantinedSyncItemAction,
  updateGlobalSyncSettingsAction,
  updateSupplierSyncPolicyAction,
} from "@/app/actions/v2-sync-control"

const SUPPLIER_ID = "11111111-1111-4111-8111-111111111111"
const SUPPLIER_ID_2 = "22222222-2222-4222-8222-222222222222"
const HOTEL_ID = "33333333-3333-4333-8333-333333333333"
const GROUP_ID = "44444444-4444-4444-8444-444444444444"
const OPTION_ID = "55555555-5555-4555-8555-555555555555"
const TICKET_ID = "66666666-6666-4666-8666-666666666666"
const ITEM_ID = "77777777-7777-4777-8777-777777777777"
const VEHICLE_ID = "88888888-8888-4888-8888-888888888888"

describe("Spec 0084 Task 2 — Validations, D-10 Rate Cards & Sync Control (covers: AC-3, AC-4)", () => {
  beforeEach(() => {
    mockSession.user.role = "super_admin"
    selectResultsQueue.length = 0
    updateResultsQueue.length = 0
    insertResultsQueue.length = 0
    insertedRows.length = 0
    updatedRows.length = 0
    vi.clearAllMocks()
  })

  describe("Zod validations (RT-01, RT-18, P-10, TFC typo cap)", () => {
    it("enforces RT-01 exact hotelId vs or_similar_pool poolLabel", () => {
      const missingHotelId = upsertHotelRateCardSchema.safeParse({
        supplierId: SUPPLIER_ID,
        city: "makkah",
        propertyGuarantee: "exact",
        vendorRateRef: "HRC-1",
        roomKind: "private_room",
        pricingBasis: "per_room_night",
        currency: "SAR",
        vendorPayableAmount: 450,
        dateScope: "unbounded_base",
      })
      expect(missingHotelId.success).toBe(false)

      const missingPoolLabel = upsertHotelRateCardSchema.safeParse({
        supplierId: SUPPLIER_ID,
        city: "makkah",
        propertyGuarantee: "or_similar_pool",
        poolLabel: "   ",
        vendorRateRef: "HRC-2",
        roomKind: "private_room",
        pricingBasis: "per_room_night",
        currency: "SAR",
        vendorPayableAmount: 450,
        dateScope: "unbounded_base",
      })
      expect(missingPoolLabel.success).toBe(false)

      const validPool = upsertHotelRateCardSchema.safeParse({
        supplierId: SUPPLIER_ID,
        city: "madinah",
        propertyGuarantee: "or_similar_pool",
        poolLabel: "Markazia 3-Star Similar",
        vendorRateRef: "HRC-3",
        roomKind: "private_room",
        pricingBasis: "per_room_night",
        currency: "SAR",
        vendorPayableAmount: 300,
        dateScope: "unbounded_base",
      })
      expect(validPool.success).toBe(true)
    })

    it("applies RT-18 default taxMultiplier for inclusive and exclusive_ksa_vat_muni", () => {
      const inc = upsertHotelRateCardSchema.parse({
        supplierId: SUPPLIER_ID,
        city: "makkah",
        propertyGuarantee: "exact",
        hotelId: HOTEL_ID,
        vendorRateRef: "HRC-INC",
        roomKind: "private_room",
        pricingBasis: "per_room_night",
        currency: "SAR",
        vendorPayableAmount: 500,
        taxMode: "inclusive",
        dateScope: "unbounded_base",
      })
      expect(inc.taxMultiplier).toBe(1)

      const exc = upsertHotelRateCardSchema.parse({
        supplierId: SUPPLIER_ID,
        city: "makkah",
        propertyGuarantee: "exact",
        hotelId: HOTEL_ID,
        vendorRateRef: "HRC-EXC",
        roomKind: "private_room",
        pricingBasis: "per_room_night",
        currency: "SAR",
        vendorPayableAmount: 500,
        taxMode: "exclusive_ksa_vat_muni",
        dateScope: "unbounded_base",
      })
      expect(exc.taxMultiplier).toBe(KSA_VAT_MUNI_TAX_MULTIPLIER)
    })

    it("enforces P-10 >= 5000 or 0 or null on package retail prices", () => {
      expect(
        overridePackageOptionPricesSchema.safeParse({
          optionId: OPTION_ID,
          lockRetailPrices: true,
          quadPkr: 4_999,
        }).success
      ).toBe(false)

      expect(
        overridePackageOptionPricesSchema.safeParse({
          optionId: OPTION_ID,
          lockRetailPrices: true,
          sharingPkr: 0,
          quintPkr: null,
          quadPkr: 5_000,
          triplePkr: 245_000,
          doublePkr: 310_000,
        }).success
      ).toBe(true)
    })

    it("enforces TFC visa typo caps (200k PKR / 2500 SAR) only when active", () => {
      expect(
        upsertVisaRateCardSchema.safeParse({
          supplierId: SUPPLIER_ID,
          vendorRateRef: "VRC-PKR-BAD",
          durationBand: "short_term_30d",
          currency: "PKR",
          adultPayable: 450_000,
          hygieneStatus: "active",
        }).success
      ).toBe(false)

      expect(
        upsertVisaRateCardSchema.safeParse({
          supplierId: SUPPLIER_ID,
          vendorRateRef: "VRC-SAR-BAD",
          durationBand: "short_term_30d",
          currency: "SAR",
          adultPayable: 2_600,
          hygieneStatus: "active",
        }).success
      ).toBe(false)

      expect(
        upsertVisaRateCardSchema.safeParse({
          supplierId: SUPPLIER_ID,
          vendorRateRef: "VRC-PKR-QUAR",
          durationBand: "short_term_30d",
          currency: "PKR",
          adultPayable: 450_000,
          hygieneStatus: "quarantined",
        }).success
      ).toBe(true)

      expect(
        upsertVisaRateCardSchema.safeParse({
          supplierId: SUPPLIER_ID,
          vendorRateRef: "VRC-SAR-OK",
          durationBand: "long_term_90d",
          currency: "SAR",
          adultPayable: 550,
          hygieneStatus: "active",
        }).success
      ).toBe(true)
    })

    it("matches PostgreSQL hygiene_status enum and sync settings bounds", () => {
      expect(
        setRateCardHygieneStatusSchema.safeParse({
          cardKind: "hotel",
          cardId: HOTEL_ID,
          hygieneStatus: "ignored",
        }).success
      ).toBe(true)
      expect(
        setRateCardHygieneStatusSchema.safeParse({
          cardKind: "hotel",
          cardId: HOTEL_ID,
          hygieneStatus: "expired",
        }).success
      ).toBe(false)
      expect(
        updateGlobalSyncSettingsSchema.safeParse({
          globalEnabled: true,
          windowStartPkt: "09:00",
          windowEndPkt: "23:00",
          cadenceMinutes: 10,
          dropBreakerRatio: 0.5,
          dropBreakerConfirmations: 2,
        }).success
      ).toBe(false)
    })
  })

  describe("buildTwelveDaemonHealthSnapshot", () => {
    it("produces exactly 12 daemon cards (:8788-:8799), prunes rolling 60m calls, flags states, and totals wallet credits", () => {
      const nowMs = Date.parse("2026-12-30T12:00:00.000Z")
      const twoHoursAgo = nowMs - 2 * 60 * 60 * 1_000
      const tenMinsAgo = nowMs - 10 * 60 * 1_000
      const inThirtyMins = new Date(nowMs + 30 * 60 * 1_000)
      const inTwoMins = new Date(nowMs + 2 * 60 * 1_000)

      const snapshot = buildTwelveDaemonHealthSnapshot({
        nowMs,
        globalSettings: { ...DEFAULT_SYNC_GLOBAL_SETTINGS, globalEnabled: true },
        suppliers: [
          {
            id: SUPPLIER_ID,
            name: "UpSky Travels",
            slug: "upsky",
            codePrefix: "UPK",
            vendorAdapter: "upsky_mcp",
            isActive: true,
            requiresPortal2fa: false,
            autoPublishPackages: true,
            autoPublishTickets: true,
            commissionDeductionPkr: 22_000,
            ticketUmrahCommissionDeductionPkr: 0,
            ticketOtherCommissionDeductionPkr: 0,
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 20_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            supplyRoleByVerticalJson: null,
            d17RatePolicyJson: {
              enabledVerticals: ["packages_with_flight"],
              minDelayMs: 8_000,
              maxDelayMs: 15_000,
              maxCallsPerHour: 15,
              cadenceMinutes: 45,
              dailyOnly: false,
            },
          },
          {
            id: SUPPLIER_ID_2,
            name: "SAER.PK",
            slug: "saer",
            codePrefix: "SAR",
            vendorAdapter: "saer_mcp",
            isActive: true,
            requiresPortal2fa: false,
            autoPublishPackages: false,
            autoPublishTickets: true,
            commissionDeductionPkr: 0,
            ticketUmrahCommissionDeductionPkr: 0,
            ticketOtherCommissionDeductionPkr: 0,
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 20_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            supplyRoleByVerticalJson: null,
            d17RatePolicyJson: null,
          },
          {
            id: HOTEL_ID,
            name: "Travel Network & Tours",
            slug: "travelnetwork",
            codePrefix: "TVN",
            vendorAdapter: "travelnetwork_mcp",
            isActive: true,
            requiresPortal2fa: false,
            autoPublishPackages: true,
            autoPublishTickets: true,
            commissionDeductionPkr: 30_000,
            ticketUmrahCommissionDeductionPkr: 3_000,
            ticketOtherCommissionDeductionPkr: 2_000,
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 20_000,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            supplyRoleByVerticalJson: null,
            d17RatePolicyJson: null,
          },
        ],
        rateLimitStates: [
          {
            supplierId: SUPPLIER_ID,
            rollingHourTimestampsJson: [twoHoursAgo, tenMinsAgo, nowMs - 60_000],
            dailyCallCount: 4,
            dailyBucketPktDate: "2026-12-30",
            lastCallAt: new Date(nowMs - 60_000),
            cooldownUntil: null,
            cooldownStatus: null,
            cooldownReason: null,
            inFlightOwner: null,
            inFlightLeaseUntil: null,
            activeGdsLockUntil: null,
          },
          {
            supplierId: SUPPLIER_ID_2,
            rollingHourTimestampsJson: [tenMinsAgo],
            dailyCallCount: 2,
            dailyBucketPktDate: "2026-12-30",
            lastCallAt: new Date(tenMinsAgo),
            cooldownUntil: inThirtyMins,
            cooldownStatus: "429",
            cooldownReason: "HTTP 429 burst guard",
            inFlightOwner: null,
            inFlightLeaseUntil: null,
            activeGdsLockUntil: null,
          },
          {
            supplierId: HOTEL_ID,
            rollingHourTimestampsJson: [tenMinsAgo],
            dailyCallCount: 1,
            dailyBucketPktDate: "2026-12-30",
            lastCallAt: new Date(tenMinsAgo),
            cooldownUntil: null,
            cooldownStatus: null,
            cooldownReason: null,
            inFlightOwner: "sync",
            inFlightLeaseUntil: inTwoMins,
            activeGdsLockUntil: inTwoMins,
          },
        ],
        latestRuns: [
          {
            supplierId: SUPPLIER_ID,
            runId: "run-1",
            phase: "phase1_fast",
            status: "succeeded",
            startedAt: new Date(nowMs - 5 * 60_000),
            finishedAt: new Date(nowMs - 4 * 60_000),
            httpStatus: 200,
            itemsFetched: 20,
            itemsChanged: 2,
            itemsPublished: 2,
            itemsStaged: 0,
            itemsQuarantined: 0,
            itemsClosed: 0,
            dropRatioPrev: 20,
            dropRatioCurr: 18,
            errorSummary: null,
            failureKind: null,
          },
        ],
        quarantinedCountsBySupplierId: { [SUPPLIER_ID]: 3 },
        walletCreditBySupplierId: {
          [SUPPLIER_ID]: 125_000,
          [SUPPLIER_ID_2]: 75_000,
        },
        quarantinedItems: [],
      })

      expect(snapshot.daemons).toHaveLength(12)
      expect(TWELVE_MCP_DAEMON_ADAPTERS).toHaveLength(12)
      expect(snapshot.daemons.map((d) => d.port)).toEqual([
        8788, 8789, 8790, 8791, 8792, 8793, 8794, 8795, 8796, 8797, 8798, 8799,
      ])

      const upsky = snapshot.daemons.find((d) => d.adapter === "upsky_mcp")!
      expect(upsky.rollingHourUsed).toBe(2)
      expect(upsky.healthState).toBe("healthy")
      expect(upsky.quarantinedItemCount).toBe(3)
      expect(upsky.walletCreditPkr).toBe(125_000)
      expect(upsky.latestRun?.latestDropRatio).toBe(0.1)

      const saer = snapshot.daemons.find((d) => d.adapter === "saer_mcp")!
      expect(saer.cooldownActive).toBe(true)
      expect(saer.healthState).toBe("cooldown")

      const tvn = snapshot.daemons.find((d) => d.adapter === "travelnetwork_mcp")!
      expect(tvn.leaseActive).toBe(true)
      expect(tvn.gdsYieldActive).toBe(true)
      expect(tvn.healthState).toBe("lease_busy")
      expect(tvn.sharedLiveGdsNote).toContain("TravelsNetwork.pk Live GDS")

      const mct = snapshot.daemons.find((d) => d.adapter === "mct_mcp")!
      expect(mct.healthState).toBe("unseeded")
      expect(mct.isSeeded).toBe(false)

      expect(snapshot.summary.totalDaemons).toBe(12)
      expect(snapshot.summary.healthyCount).toBe(1)
      expect(snapshot.summary.cooldownCount).toBe(1)
      expect(snapshot.summary.leaseBusyCount).toBe(1)
      expect(snapshot.summary.unseededCount).toBe(9)
      expect(snapshot.summary.totalQuarantinedItems).toBe(3)
      expect(snapshot.summary.totalWalletCreditPkr).toBe(200_000)
    })
  })

  describe("T-061 staff zero-leak redaction on inventory & D-10 rate cards", () => {
    it("redacts supplier and net cost fields from queryGroupedUmrahInventory for staff", async () => {
      selectResultsQueue.push(
        [{ total: 1 }],
        [
          {
            id: GROUP_ID,
            batchCode: "UPK-LHE-001",
            packageMode: "with_flight",
            departureCityId: "city-1",
            gatewayCode: "LHE",
            gatewayCityName: "Lahore",
            arrivalAirportCode: "JED",
            airlineId: "air-1",
            airlineIata: "SV",
            airlineName: "Saudia",
            departureDate: "2027-01-10",
            returnDate: "2027-01-24",
            durationDays: 14,
            outboundFlightNo: "SV-739",
            outboundDepTime: "04:00",
            outboundArrTime: "08:00",
            returnFlightNo: "SV-738",
            returnDepTime: "10:00",
            returnArrTime: "18:00",
            isDirect: true,
            stopsCount: 0,
            totalSeats: 40,
            bookedSeats: 12,
            vendorAvailableSeats: 28,
            localUnconfirmedHolds: 2,
            seatsPlus: false,
            status: "open",
            lastSyncedAt: new Date("2026-12-30T10:00:00.000Z"),
            supplierId: SUPPLIER_ID,
            supplierName: "UpSky Travels",
          },
        ],
        [{ id: "city-1", cityName: "Lahore", airportCode: "LHE" }],
        [
          {
            flightGroupId: GROUP_ID,
            isPublished: true,
            leadPricePkr: 245_000,
            promoDiscountPkr: 10_000,
            promoEndsAt: new Date("2027-01-05T00:00:00.000Z"),
          },
        ]
      )

      const res = await queryGroupedUmrahInventory({ isSuperAdmin: false })
      const group = res.groups[0]!
      expect(group.batchCode).toBe("ART-LHE-001")
      expect("supplierId" in group).toBe(false)
      expect("supplierName" in group).toBe(false)
      expect(group.optionCount).toBe(1)
      expect(group.publishedOptionCount).toBe(1)
      expect(group.minLeadPricePkr).toBe(245_000)
    })

    it("redacts net*, commissionDeductionPkr, supplier*, vendorExternalRef, rawOptionRef, upstreamSource on queryFlightGroupOptions", async () => {
      const optionRow = {
        id: OPTION_ID,
        flightGroupId: GROUP_ID,
        slug: "econ-14d",
        optionCode: "UPK-OPT-9",
        title: "UpSky Economy Package",
        tier: "economy",
        supplierId: SUPPLIER_ID,
        supplierName: "UpSky Travels",
        vendorExternalRef: "ext-99",
        rawOptionRef: "raw-99",
        upstreamSource: "upsky_mcp",
        priceBasis: "commission_gross",
        comTypeFlag: 1,
        commissionDeductionPkr: 22_000,
        totalMakkahNights: 7,
        totalMadinahNights: 7,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        isLeadOption: true,
        isFeatured: false,
        isPublished: true,
        seoIndexable: true,
        quarantineReason: null,
        netSharingPkr: 210_000,
        netQuintPkr: null,
        netQuadPkr: 220_000,
        netTriplePkr: 235_000,
        netDoublePkr: 260_000,
        netCwbPkr: null,
        netInfantPkr: 45_000,
        sharingPkr: 230_000,
        quintPkr: null,
        quadPkr: 240_000,
        triplePkr: 255_000,
        doublePkr: 280_000,
        cwbPkr: null,
        infantPkr: 50_000,
        leadPricePkr: 230_000,
        promoDiscountPkr: null,
        promoEndsAt: null,
        lockRetailPrices: false,
        lockCuratedHotels: false,
        customMarkupMode: "fixed_pkr",
        customMarkupValue: 20_000,
        lastSyncedAt: new Date("2026-12-30T10:00:00.000Z"),
      }
      selectResultsQueue.push([optionRow], [])

      const staffRows = await queryFlightGroupOptions({
        flightGroupId: GROUP_ID,
        isSuperAdmin: false,
      })
      const staffOpt = staffRows[0]!
      expect(staffOpt.optionCode).toBe("ART-OPT-9")
      expect(staffOpt.title).not.toContain("UpSky")
      for (const secretKey of [
        "supplierId",
        "supplierName",
        "vendorExternalRef",
        "rawOptionRef",
        "upstreamSource",
        "priceBasis",
        "comTypeFlag",
        "commissionDeductionPkr",
        "netSharingPkr",
        "netQuadPkr",
        "netTriplePkr",
        "netDoublePkr",
        "netInfantPkr",
        "customMarkupMode",
        "customMarkupValue",
      ]) {
        expect(secretKey in staffOpt).toBe(false)
      }
      expect(staffOpt.quadPkr).toBe(240_000)

      selectResultsQueue.push([optionRow], [])
      const superRows = await queryFlightGroupOptions({
        flightGroupId: GROUP_ID,
        isSuperAdmin: true,
      })
      expect(superRows[0]!.netQuadPkr).toBe(220_000)
      expect(superRows[0]!.supplierName).toBe("UpSky Travels")
    })

    it("redacts supplier and wholesale payables on queryD10RateCardsSnapshot for staff", async () => {
      const now = new Date("2026-12-30T10:00:00.000Z")
      selectResultsQueue.push(
        [
          {
            id: "hrc-1",
            supplierId: SUPPLIER_ID,
            supplierName: "SAER.PK",
            hotelId: HOTEL_ID,
            hotelName: "Swissotel Al Maqam",
            city: "makkah",
            poolLabel: null,
            zoneDistanceMaxMeters: null,
            vendorRateRef: "SAER-HRC-1",
            vendorRoomLabel: "Quad Room",
            roomKind: "private_room",
            minOccupancy: 4,
            maxOccupancy: 4,
            pricingBasis: "per_room_night",
            mealPlan: "breakfast",
            propertyGuarantee: "exact",
            currency: "SAR",
            vendorPayableAmount: 850,
            taxMode: "exclusive_ksa_vat_muni",
            taxMultiplier: 1.2075,
            vendorRoePkrPerSar: 75.5,
            dateScope: "dated_slab",
            validFrom: "2027-01-01",
            validUntil: "2027-01-31",
            weekdayMask: 127,
            isPeakOverride: false,
            hygieneStatus: "active",
            quarantineReason: null,
            lastSyncedAt: now,
          },
        ],
        [
          {
            id: "vrc-1",
            supplierId: SUPPLIER_ID,
            supplierName: "TFC Tours",
            vendorRateRef: "TFC-VRC-1",
            visaBundleType: "visa_only",
            durationBand: "short_term_30d",
            currency: "SAR",
            adultPayable: 520,
            childPayable: 520,
            infantPayable: 480,
            vendorRoePkrPerSar: 75,
            retailStandalonePkr: 44_000,
            dateScope: "unbounded_base",
            validFrom: null,
            validUntil: null,
            isPeakOverride: false,
            hygieneStatus: "quarantined",
            quarantineReason: "Check TFC invoice",
            lastSyncedAt: now,
          },
        ],
        [
          {
            id: "trc-1",
            supplierId: SUPPLIER_ID,
            supplierName: "Amaar Shoaib Tours",
            vendorRateRef: "AMS-TRC-1",
            sectorId: "sec-1",
            sectorCode: "JED-MAK",
            serviceKind: "point_to_point",
            routeCode: "JED-MAK",
            routeLabel: "Jeddah Airport to Makkah Hotel",
            originCity: "Jeddah",
            destinationCity: "Makkah",
            isDirected: true,
            vehicleId: VEHICLE_ID,
            vehicleName: "Hyundai H1",
            bookingMode: "private_vehicle",
            currency: "SAR",
            vendorPayableAmount: 300,
            vendorRoePkrPerSar: 75,
            dateScope: "unbounded_base",
            validFrom: null,
            validUntil: null,
            isPeakOverride: false,
            hygieneStatus: "active",
            quarantineReason: null,
            lastSyncedAt: now,
          },
        ],
        [{ id: HOTEL_ID, name: "Swissotel Al Maqam", city: "makkah" }],
        [{ id: VEHICLE_ID, name: "Hyundai H1" }],
        [{ id: "sec-1", code: "JED-MAK", label: "JED -> MAK" }],
        []
      )

      const snap = await queryD10RateCardsSnapshot({ isSuperAdmin: false })
      expect(snap.counts.totalQuarantined).toBe(1)
      expect("suppliers" in snap.options).toBe(false)

      const hrc = snap.hotels[0]!
      expect("supplierId" in hrc).toBe(false)
      expect("supplierName" in hrc).toBe(false)
      expect("vendorPayableAmount" in hrc).toBe(false)
      expect("vendorRoePkrPerSar" in hrc).toBe(false)
      expect(hrc.taxMode).toBe("exclusive_ksa_vat_muni")

      const vrc = snap.visas[0]!
      expect("adultPayable" in vrc).toBe(false)
      expect("childPayable" in vrc).toBe(false)
      expect("infantPayable" in vrc).toBe(false)
      expect(vrc.retailStandalonePkr).toBe(44_000)
      expect(vrc.quarantineReason).not.toContain("TFC")

      const trc = snap.transport[0]!
      expect("vendorPayableAmount" in trc).toBe(false)
      expect("supplierName" in trc).toBe(false)
      expect(trc.vehicleName).toBe("Hyundai H1")
    })
  })

  describe("AuthZ guards, audit logs & SEO revalidation", () => {
    it("rejects staff with 403 on all super_admin inventory & sync mutations", async () => {
      mockSession.user.role = "staff"

      const res1 = await togglePackageOptionPublishAction({
        optionId: OPTION_ID,
        isPublished: true,
      })
      expect(res1).toMatchObject({ ok: false, status: 403 })

      const res2 = await upsertHotelRateCardAction({
        supplierId: SUPPLIER_ID,
        city: "makkah",
        propertyGuarantee: "exact",
        hotelId: HOTEL_ID,
        vendorRateRef: "HRC-1",
        roomKind: "private_room",
        pricingBasis: "per_room_night",
        currency: "SAR",
        vendorPayableAmount: 400,
        dateScope: "unbounded_base",
      })
      expect(res2).toMatchObject({ ok: false, status: 403 })

      const res3 = await updateGlobalSyncSettingsAction({
        globalEnabled: true,
        windowStartPkt: "09:00",
        windowEndPkt: "23:00",
        cadenceMinutes: 45,
        dropBreakerRatio: 0.5,
        dropBreakerConfirmations: 2,
      })
      expect(res3).toMatchObject({ ok: false, status: 403 })

      const res4 = await clearSupplierCooldownAction({
        supplierId: SUPPLIER_ID,
        reason: "Vendor confirmed reset",
      })
      expect(res4).toMatchObject({ ok: false, status: 403 })

      // Staff CAN lazily load redacted options
      selectResultsQueue.push([], [])
      const staffLoad = await loadFlightGroupOptionsAction(GROUP_ID)
      expect(staffLoad.ok).toBe(true)
    })

    it("executes super_admin package publish, flash deal & price override with auditLogs and revalidateInventorySeoPaths", async () => {
      // 1. Toggle publish
      selectResultsQueue.push([
        {
          id: OPTION_ID,
          slug: "econ-14d",
          isPublished: false,
          isFeatured: false,
        },
      ])
      updateResultsQueue.push([
        {
          id: OPTION_ID,
          slug: "econ-14d",
          isPublished: true,
          isFeatured: true,
        },
      ])
      const pubRes = await togglePackageOptionPublishAction({
        optionId: OPTION_ID,
        isPublished: true,
        isFeatured: true,
      })
      expect(pubRes.ok).toBe(true)
      expect(insertedRows.some((r) => r.table === auditLogs)).toBe(true)
      expect(mockRevalidateInventorySeoPaths).toHaveBeenCalledWith({
        packagesMutated: true,
        extraPathsOrSlugs: ["econ-14d"],
      })

      // 2. Flash deal clear on 0
      insertedRows.length = 0
      selectResultsQueue.push([
        {
          id: OPTION_ID,
          slug: "econ-14d",
          promoDiscountPkr: 15_000,
          promoEndsAt: new Date("2027-01-01T00:00:00.000Z"),
        },
      ])
      updateResultsQueue.push([
        {
          id: OPTION_ID,
          slug: "econ-14d",
          promoDiscountPkr: null,
          promoEndsAt: null,
        },
      ])
      const flashRes = await updatePackageOptionFlashDealAction({
        optionId: OPTION_ID,
        promoDiscountPkr: 0,
        promoEndsAtIso: "2027-01-10T00:00:00.000Z",
      })
      expect(flashRes).toEqual({
        ok: true,
        data: { id: OPTION_ID, promoDiscountPkr: null, promoEndsAtIso: null },
      })

      // 3. Price override recomputes leadPricePkr
      selectResultsQueue.push([
        {
          id: OPTION_ID,
          slug: "econ-14d",
          lockRetailPrices: false,
          sharingPkr: 240_000,
          quintPkr: null,
          quadPkr: 260_000,
          triplePkr: 280_000,
          doublePkr: 310_000,
          cwbPkr: null,
          infantPkr: 45_000,
          leadPricePkr: 240_000,
        },
      ])
      updateResultsQueue.push([
        {
          id: OPTION_ID,
          slug: "econ-14d",
          lockRetailPrices: true,
          sharingPkr: 215_000,
          quintPkr: null,
          quadPkr: 260_000,
          triplePkr: 280_000,
          doublePkr: 310_000,
          cwbPkr: null,
          infantPkr: 45_000,
          leadPricePkr: 215_000,
        },
      ])
      const priceRes = await overridePackageOptionPricesAction({
        optionId: OPTION_ID,
        lockRetailPrices: true,
        sharingPkr: 215_000,
      })
      expect(priceRes.ok).toBe(true)
      const lastUpdate = updatedRows[updatedRows.length - 1]?.values as Record<
        string,
        unknown
      >
      expect(lastUpdate.leadPricePkr).toBe(215_000)

      // 4. Group ticket maps isPublished -> isActive and revalidates tickets
      selectResultsQueue.push([
        {
          id: TICKET_ID,
          isActive: true,
          promoDiscountPkr: null,
          promoEndsAt: null,
        },
      ])
      updateResultsQueue.push([
        {
          id: TICKET_ID,
          isActive: false,
          promoDiscountPkr: 5_000,
          promoEndsAt: new Date("2027-01-15T00:00:00.000Z"),
        },
      ])
      const ticketRes = await updateGroupTicketFlashDealAction({
        ticketId: TICKET_ID,
        isPublished: false,
        promoDiscountPkr: 5_000,
        promoEndsAtIso: "2027-01-15T00:00:00.000Z",
      })
      expect(ticketRes.ok).toBe(true)
      expect(mockRevalidateInventorySeoPaths).toHaveBeenCalledWith({
        ticketsMutated: true,
      })
    })

    it("executes super_admin sync settings, supplier policy, cooldown clear, quarantine resolve & hygiene status with auditLogs", async () => {
      // 1. Global sync settings
      selectResultsQueue.push([
        {
          id: "default",
          globalEnabled: false,
          windowStartPkt: "09:00",
          windowEndPkt: "23:00",
          cadenceMinutes: 45,
          dropBreakerRatio: 0.5,
          dropBreakerConfirmations: 2,
          updatedByUserId: null,
          updatedAt: new Date("2026-12-30T09:00:00.000Z"),
        },
      ])
      insertResultsQueue.push([
        {
          id: "default",
          globalEnabled: true,
          windowStartPkt: "09:30",
          windowEndPkt: "22:30",
          cadenceMinutes: 60,
          dropBreakerRatio: 0.4,
          dropBreakerConfirmations: 2,
          updatedByUserId: "user-super-1",
          updatedAt: new Date("2026-12-30T12:00:00.000Z"),
        },
      ])
      const gsRes = await updateGlobalSyncSettingsAction({
        globalEnabled: true,
        windowStartPkt: "09:30",
        windowEndPkt: "22:30",
        cadenceMinutes: 60,
        dropBreakerRatio: 0.4,
        dropBreakerConfirmations: 2,
      })
      expect(gsRes.ok).toBe(true)
      expect(gsRes.ok && gsRes.data.globalEnabled).toBe(true)

      // 2. Supplier policy update
      selectResultsQueue.push([
        {
          id: SUPPLIER_ID,
          vendorAdapter: "upsky_mcp",
          isActive: true,
          autoPublishPackages: true,
          autoPublishTickets: true,
          commissionDeductionPkr: 22_000,
          ticketUmrahCommissionDeductionPkr: 0,
          ticketOtherCommissionDeductionPkr: 0,
          umrahMarkupMode: "fixed_pkr",
          umrahMarkupValue: 20_000,
          ticketMarkupMode: "fixed_pkr",
          ticketMarkupValue: 4_000,
          supplyRoleByVerticalJson: null,
          d17RatePolicyJson: null,
        },
      ])
      updateResultsQueue.push([
        {
          id: SUPPLIER_ID,
          isActive: true,
          autoPublishPackages: false,
          autoPublishTickets: true,
          d17RatePolicyJson: {
            enabledVerticals: ["packages_with_flight", "group_tickets"],
            minDelayMs: 8_000,
            maxDelayMs: 15_000,
            maxCallsPerHour: 10,
            cadenceMinutes: 45,
            dailyOnly: false,
          },
          updatedAt: new Date("2026-12-30T12:00:00.000Z"),
        },
      ])
      const polRes = await updateSupplierSyncPolicyAction({
        supplierId: SUPPLIER_ID,
        isActive: true,
        autoPublishPackages: false,
        autoPublishTickets: true,
        commissionDeductionPkr: 22_000,
        ticketUmrahCommissionDeductionPkr: 0,
        ticketOtherCommissionDeductionPkr: 0,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
        maxCallsPerHour: 10,
      })
      expect(polRes.ok).toBe(true)
      expect(polRes.ok && polRes.data.maxCallsPerHour).toBe(10)

      // 3. Clear supplier cooldown
      selectResultsQueue.push(
        [{ id: SUPPLIER_ID, name: "UpSky Travels" }],
        [
          {
            supplierId: SUPPLIER_ID,
            cooldownUntil: new Date("2026-12-30T13:00:00.000Z"),
            cooldownStatus: "429",
            cooldownReason: "rate limited",
          },
        ]
      )
      const cdRes = await clearSupplierCooldownAction({
        supplierId: SUPPLIER_ID,
        reason: "Vendor support confirmed clear",
      })
      expect(cdRes.ok).toBe(true)
      expect(cdRes.ok && cdRes.data.cooldownCleared).toBe(true)

      // 4. Resolve quarantined item (and reject non-quarantined with 409)
      selectResultsQueue.push([
        {
          id: ITEM_ID,
          status: "quarantined",
          vendorExternalRef: "UPK-BAD-1",
        },
      ])
      const qRes = await resolveQuarantinedSyncItemAction({
        itemId: ITEM_ID,
        resolution: "staged",
      })
      expect(qRes).toEqual({
        ok: true,
        data: {
          itemId: ITEM_ID,
          previousStatus: "quarantined",
          status: "staged",
        },
      })

      selectResultsQueue.push([
        {
          id: ITEM_ID,
          status: "published",
          vendorExternalRef: "UPK-PUB-1",
        },
      ])
      const qConflict = await resolveQuarantinedSyncItemAction({
        itemId: ITEM_ID,
        resolution: "dismissed",
      })
      expect(qConflict).toMatchObject({ ok: false, status: 409 })

      // 5. Rate card hygiene status
      selectResultsQueue.push([
        {
          id: HOTEL_ID,
          hygieneStatus: "quarantined",
          quarantineReason: "Verify tax mode",
        },
      ])
      updateResultsQueue.push([
        {
          id: HOTEL_ID,
          hygieneStatus: "active",
          updatedAt: new Date("2026-12-30T12:00:00.000Z"),
        },
      ])
      const hygRes = await setRateCardHygieneStatusAction({
        cardKind: "hotel",
        cardId: HOTEL_ID,
        hygieneStatus: "active",
      })
      expect(hygRes.ok).toBe(true)
      expect(insertedRows.filter((r) => r.table === auditLogs).length).toBeGreaterThanOrEqual(5)
    })
  })
})
