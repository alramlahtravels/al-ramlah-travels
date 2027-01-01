// covers: AC-2
import "../setup/hermetic-env"
import { PgDialect } from "drizzle-orm/pg-core"
import type { SQL } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as schema from "../../db/schema"
import type { DbOrTx, TransactionClient } from "../../db"
import {
  evaluateApplicationVendorDrift,
  evaluateApplicationVendorDriftPure,
} from "../../lib/domain/application-drift"
import { matchVendorOptionFromSyncRows } from "../../lib/domain/inquiry-snapshot"
import {
  buildStopToken,
  hasResoldStagingScope,
  normalizeCanonicalFlightCodeToken,
} from "../../lib/domain/vendor-registry"
import {
  computeVendorCwbRetailPricePkr,
  computeVendorInfantRetailPricePkr,
  ingestVendorSyncPayloadTx,
  isCommissionableUpstreamPackage,
  supersedeResoldGroupTicketsTx,
  supersedeResoldTfcEcrmPackagesTx,
} from "../../lib/domain/vendor-sync"
import {
  buildCanonicalFlightClusterMap,
  buildCanonicalTicketClusterMap,
  buildCanonicalTicketFlightKey,
  buildNormalizedCanonicalFlightKey,
  canonicalFlightKeysCompatible,
  canonicalTicketKeysCompatible,
  compareVendorCandidatesForTier,
  filterActiveStandbyMembers,
  getSupplierTierRank,
  type VendorCandidateOffer,
} from "../../lib/umrah/vendor-winner-comparator"
import type { AlRamlahVendorSyncPayloadV2 } from "../../lib/validations/vendor-sync"

interface MockTicketDbRow {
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
  mealIncluded: boolean | null
  totalSeats: number
  bookedSeats: number
  status: "open" | "filling_fast" | "sold_out" | "closed"
  adultPricePkr: number
  childPricePkr: number
  infantPricePkr: number
  isFeatured: boolean
  isActive: boolean
  sortOrder: number
  updatedAt: Date
  supplierId: string | null
  visibilityMode: "live" | "backup_standby"
  netAdultPkr: number | null
  stopsCount: number
  viaAirportCode: string | null
  canonicalTicketKey: string | null
}

const mockPublicDb = vi.hoisted(() => ({
  suppliers: [] as Array<{
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: string
    supplierTier: "direct" | "consolidator" | "reseller"
    priorityRank: number
    umrahMarkupMode: "fixed_pkr" | "percent"
    umrahMarkupValue: number
    ticketMarkupMode: "fixed_pkr" | "percent"
    ticketMarkupValue: number
    commissionDeductionPkr: number
    autoUpdatePublishedOnSync: boolean
    isActive: boolean
  }>,
  airlines: [] as Array<{
    id: string
    name: string
    iataCode: string
    logoUrl: string | null
    isDirectAvailable: boolean
    isConnectingAvailable: boolean
  }>,
  cities: [] as Array<{
    id: string
    cityName: string
    airportCode: string
    airportName: string
    isActive: boolean
  }>,
  hotels: [] as Array<Record<string, unknown>>,
  packages: [] as Array<Record<string, unknown>>,
  departures: [] as Array<Record<string, unknown>>,
  syncItems: [] as Array<Record<string, unknown>>,
  groupTickets: [] as MockTicketDbRow[],
}))

vi.mock("next/cache", async () => {
  const actual = await vi.importActual<typeof import("next/cache")>("next/cache")
  return {
    ...actual,
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
    unstable_cache: <T extends (...args: never[]) => Promise<unknown>>(fn: T) => fn,
  }
})

vi.mock("@/lib/cache/safe-unstable-cache", () => ({
  createPublicCachedLoader: <TArgs extends unknown[], TResult>(
    fn: (...args: TArgs) => Promise<TResult>
  ) => fn,
  createLargePublicCatalogCache: <TResult>(
    _key: string,
    fn: () => Promise<TResult>
  ) => fn,
  clearLargePublicCatalogCache: () => undefined,
}))

vi.mock("@/lib/domain/inventory-revision", () => ({
  getCurrentInventoryRevision: vi.fn(async () => 1),
  bumpInventoryRevisionTx: vi.fn(async () => 2),
}))

vi.mock("@/db", () => {
  const resolveTable = (table: unknown): unknown[] => {
    if (table === schema.groupTickets) return mockPublicDb.groupTickets
    if (table === schema.suppliers) return mockPublicDb.suppliers
    if (table === schema.airlines) return mockPublicDb.airlines
    if (table === schema.departureCities) return mockPublicDb.cities
    if (table === schema.hotels) return mockPublicDb.hotels
    if (table === schema.umrahPackageOptions) return mockPublicDb.packages
    if (table === schema.umrahFlightGroups) return mockPublicDb.departures
    if (table === schema.umrahPackageStayLegs) return mockPublicDb.syncItems
    if (table === schema.vendorSyncItems) return []
    return []
  }

  const makeChain = (rows: unknown[]) => {
    const chain = {
      where: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      orderBy: () => chain,
      limit: async (n: number) => rows.slice(0, n),
      then: (resolve: (v: unknown[]) => void) => resolve(rows),
    }
    return chain
  }

  return {
    db: {
      select: () => ({
        from: (table: unknown) => makeChain(resolveTable(table)),
      }),
      execute: async () => ({ rows: [] }),
    },
    withTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn({}),
  }
})

import { getPublicGroupTickets } from "../../lib/seo/public-queries"
import {
  invalidateFlightMatrixCache,
  queryPublicUmrahFlightBoard,
} from "../../lib/umrah/flight-matrix-engine"

const pgDialect = new PgDialect()

function compileMaybeSql(expr: unknown): { sql: string; params: unknown[] } {
  if (!expr) return { sql: "", params: [] }
  try {
    const q = pgDialect.sqlToQuery(expr as SQL)
    return { sql: q.sql, params: q.params }
  } catch {
    return { sql: "", params: [] }
  }
}

function makeChainableResult<T>(rows: T[]) {
  const chain = {
    where: () => chain,
    orderBy: () => chain,
    limit: async (n: number) => rows.slice(0, n),
    then: (resolve: (val: T[]) => void) => resolve(rows),
  }
  return chain
}

function makeSupplierRow(
  overrides: Partial<typeof schema.suppliers.$inferSelect> & {
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: typeof schema.suppliers.$inferSelect["vendorAdapter"]
  }
): typeof schema.suppliers.$inferSelect {
  const now = new Date("2026-12-23T06:00:00.000Z")
  return {
    supplierTier: "direct",
    priorityRank: 20,
    defaultPriceBasis: "b2b_net",
    supportsCommissionDeduction: false,
    seatFulfillmentMode: "held_allotment",
    bankSettlementReady: true,
    holdPolicySummary: null,
    requiresPortal2fa: false,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    cwbMarkupValue: null,
    infantMarkupMode: null,
    infantMarkupValue: null,
    commissionDeductionPkr: 0,
    autoUpdatePublishedOnSync: true,
    autoPublishNewItems: true,
    autoPublishPackages: true,
    autoPublishTickets: true,
    contactPerson: null,
    whatsappNumber: null,
    phone: null,
    notes: null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function makeCandidate(
  overrides: Partial<VendorCandidateOffer> = {}
): VendorCandidateOffer {
  return {
    sourcePackageId: "pkg-a",
    sourceDepartureId: "dep-a",
    optionCode: "OPT-AAA11111",
    supplierTier: "direct",
    priorityRank: 20,
    visibilityMode: "live",
    departureStatus: "open",
    seatsRemaining: 10,
    netByTier: { sharing: 230_000, quad: 250_000 },
    retailByTier: { sharing: 250_000, quad: 270_000 },
    isCurated: false,
    distanceMeters: 500,
    ...overrides,
  }
}

describe("Spec 0068 AC-2: Canonical Keys, Lowest-Net Direct Comparator, Scoped E-111 & BUG-3/4/6/8/9/11", () => {
  beforeEach(() => {
    invalidateFlightMatrixCache()
    mockPublicDb.suppliers = []
    mockPublicDb.airlines = []
    mockPublicDb.cities = []
    mockPublicDb.hotels = []
    mockPublicDb.packages = []
    mockPublicDb.departures = []
    mockPublicDb.syncItems = []
    mockPublicDb.groupTickets = []
  })

  it("builds 9-field flight & 8-field ticket canonical keys with colon-free stop tokens, bare numeric prefixing, and multi-leg + normalization", () => {
    expect(buildStopToken(0, null)).toBe("0S")
    expect(buildStopToken(1, "dxb")).toBe("1S-DXB")
    expect(buildStopToken(2, null)).toBe("2S")
    expect(buildStopToken(1, "DXB")).not.toContain(":")

    // Bare numeric prefixing & multi-leg chain normalization
    expect(normalizeCanonicalFlightCodeToken("739", "SV")).toBe("SV739")
    expect(normalizeCanonicalFlightCodeToken("0739", "sv")).toBe("SV739")
    expect(normalizeCanonicalFlightCodeToken("FZ 392 / FZ 0827", "FZ")).toBe(
      "FZ392+FZ827"
    )
    expect(normalizeCanonicalFlightCodeToken("FZ 392+827", "FZ")).toBe(
      "FZ392+FZ827"
    )

    // 9-field package canonical_flight_key
    const directKey = buildNormalizedCanonicalFlightKey({
      gatewayCode: "lhe",
      arrivalAirportCode: "jed",
      outboundDate: "2027-03-10",
      returnDate: "2027-03-24",
      airlineIataCode: "SV",
      outboundFlightNumber: "739",
      returnFlightNumber: "0738",
      durationDays: 14,
    })
    expect(directKey).toBe(
      "LHE:JED:2027-03-10:2027-03-24:SV:SV739:SV738:with_flight:0S"
    )
    expect(directKey.split(":")).toHaveLength(9)

    const connectingKey = buildNormalizedCanonicalFlightKey({
      gatewayCode: "MUX",
      arrivalAirportCode: "JED",
      outboundDate: "2027-04-01",
      returnDate: "2027-04-15",
      airlineIataCode: "FZ",
      outboundFlightNumber: "FZ 392 / FZ 0827",
      returnFlightNumber: "FZ 828+391",
      stopsCount: 1,
      viaAirportCode: "DXB",
    })
    expect(connectingKey).toBe(
      "MUX:JED:2027-04-01:2027-04-15:FZ:FZ392+FZ827:FZ828+FZ391:with_flight:1S-DXB"
    )
    expect(connectingKey.split(":")).toHaveLength(9)

    const connectingAnyReturn = buildNormalizedCanonicalFlightKey({
      gatewayCode: "MUX",
      arrivalAirportCode: "JED",
      outboundDate: "2027-04-01",
      returnDate: "2027-04-15",
      airlineIataCode: "FZ",
      outboundFlightNumber: "FZ 392+827",
      returnFlightNumber: null,
      stopsCount: 1,
      viaAirportCode: "DXB",
    })
    expect(canonicalFlightKeysCompatible(connectingKey, connectingAnyReturn)).toBe(
      true
    )
    const flightCluster = buildCanonicalFlightClusterMap([
      connectingAnyReturn,
      connectingKey,
    ])
    expect(flightCluster.get(connectingAnyReturn)).toBe(connectingKey)

    // 8-field ticket canonical_ticket_key + :ANY: return folding (never folding OW!)
    const tktConcrete = buildCanonicalTicketFlightKey({
      originCode: "LHE",
      destinationCode: "JED",
      outboundDate: "2027-03-10",
      returnDate: "2027-03-24",
      isRoundTrip: true,
      airlineIataCode: "SV",
      outboundFlightNumber: "739",
      returnFlightNumber: "SV-0738",
      stopsCount: 0,
    })
    expect(tktConcrete).toBe("LHE:JED:2027-03-10:2027-03-24:SV:SV739:SV738:0S")
    expect(tktConcrete.split(":")).toHaveLength(8)

    const tktAnyReturn = buildCanonicalTicketFlightKey({
      originCode: "LHE",
      destinationCode: "JED",
      outboundDate: "2027-03-10",
      returnDate: "2027-03-24",
      isRoundTrip: true,
      airlineIataCode: "SV",
      outboundFlightNumber: "SV 739",
      returnFlightNumber: null,
      stopsCount: 0,
    })
    expect(tktAnyReturn).toBe("LHE:JED:2027-03-10:2027-03-24:SV:SV739:ANY:0S")

    const tktOneWay = buildCanonicalTicketFlightKey({
      originCode: "LHE",
      destinationCode: "JED",
      outboundDate: "2027-03-10",
      returnDate: null,
      isRoundTrip: false,
      airlineIataCode: "SV",
      outboundFlightNumber: "SV 739",
      returnFlightNumber: null,
      stopsCount: 0,
    })
    expect(tktOneWay).toBe("LHE:JED:2027-03-10:OW:SV:SV739:OW:0S")
    expect(canonicalTicketKeysCompatible(tktAnyReturn, tktConcrete)).toBe(true)
    expect(canonicalTicketKeysCompatible(tktOneWay, tktAnyReturn)).toBe(false)
    expect(canonicalTicketKeysCompatible(tktOneWay, tktConcrete)).toBe(false)

    const ticketCluster = buildCanonicalTicketClusterMap([
      tktAnyReturn,
      tktConcrete,
      tktOneWay,
    ])
    expect(ticketCluster.get(tktAnyReturn)).toBe(tktConcrete)
    expect(ticketCluster.get(tktOneWay)).toBe(tktOneWay)
  })

  it("ranks direct offers strictly by lowest net before priorityRank (UpSky 250k rank 10 loses to KPT 225k rank 18) and unifies supplierTier(null)=1", () => {
    expect(getSupplierTierRank(null)).toBe(1)
    expect(getSupplierTierRank(undefined)).toBe(1)
    expect(getSupplierTierRank("direct")).toBe(1)
    expect(getSupplierTierRank("consolidator")).toBe(2)
    expect(getSupplierTierRank("reseller")).toBe(3)

    const upskyDirect = makeCandidate({
      sourcePackageId: "pkg-upsky",
      supplierTier: "direct",
      priorityRank: 10,
      netByTier: { quad: 250_000 },
      retailByTier: { quad: 270_000 },
    })
    const kptDirect = makeCandidate({
      sourcePackageId: "pkg-kpt",
      supplierTier: "direct",
      priorityRank: 18,
      netByTier: { quad: 225_000 },
      retailByTier: { quad: 245_000 },
    })
    expect(
      compareVendorCandidatesForTier(kptDirect, upskyDirect, "quad")
    ).toBeLessThan(0)

    // Direct still beats consolidator even when consolidator is cheaper
    const saerConsolidator = makeCandidate({
      sourcePackageId: "pkg-saer",
      supplierTier: "consolidator",
      priorityRank: 35,
      netByTier: { quad: 210_000 },
      retailByTier: { quad: 230_000 },
    })
    expect(
      compareVendorCandidatesForTier(upskyDirect, saerConsolidator, "quad")
    ).toBeLessThan(0)

    // priorityRank breaks ties when net and retail are identical
    const kptTied = makeCandidate({
      sourcePackageId: "pkg-kpt-tie",
      supplierTier: "direct",
      priorityRank: 18,
      netByTier: { quad: 250_000 },
      retailByTier: { quad: 270_000 },
    })
    expect(
      compareVendorCandidatesForTier(upskyDirect, kptTied, "quad")
    ).toBeLessThan(0)

    // filterActiveStandbyMembers suppresses backup_standby while live is open, and promotes on sold_out
    const liveOpen = {
      id: "live-1",
      visibilityMode: "live" as const,
      seatsRemaining: 5,
      departureStatus: "open" as const,
    }
    const standbyOpen = {
      id: "standby-1",
      visibilityMode: "backup_standby" as const,
      seatsRemaining: 12,
      departureStatus: "open" as const,
    }
    expect(
      filterActiveStandbyMembers([liveOpen, standbyOpen]).map((m) => m.id)
    ).toEqual(["live-1"])

    const liveSoldOut = {
      ...liveOpen,
      seatsRemaining: 0,
      departureStatus: "sold_out" as const,
    }
    expect(
      filterActiveStandbyMembers([liveSoldOut, standbyOpen]).map((m) => m.id)
    ).toEqual(["live-1", "standby-1"])
  })

  it("uses private WeakMap netAdultPkr with zero DTO leakage, promotes backup_standby on sold_out or inactive supplier, and enforces sold_out seatsRemaining=0", async () => {
    const supUpskyId = "sup-upsky-tkt"
    const supKptId = "sup-kpt-tkt"
    const supSaerId = "sup-saer-tkt"
    const airSvId = "air-sv-tkt"
    const cityLheId = "city-lhe-tkt"

    mockPublicDb.airlines = [
      {
        id: airSvId,
        name: "Saudia",
        iataCode: "SV",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: false,
      },
    ]
    mockPublicDb.cities = [
      {
        id: cityLheId,
        cityName: "Lahore",
        airportCode: "LHE",
        airportName: "Allama Iqbal International Airport",
        isActive: true,
      },
    ]
    mockPublicDb.suppliers = [
      {
        id: supUpskyId,
        name: "UpSky",
        slug: "upsky",
        codePrefix: "UPK",
        vendorAdapter: "upsky_mcp",
        supplierTier: "direct",
        priorityRank: 10,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
        commissionDeductionPkr: 22_000,
        autoUpdatePublishedOnSync: true,
        isActive: true,
      },
      {
        id: supKptId,
        name: "KPT",
        slug: "kpttravels",
        codePrefix: "KPT",
        vendorAdapter: "kpt_mcp",
        supplierTier: "direct",
        priorityRank: 18,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
        commissionDeductionPkr: 0,
        autoUpdatePublishedOnSync: true,
        isActive: true,
      },
      {
        id: supSaerId,
        name: "SAER",
        slug: "saer",
        codePrefix: "SAR",
        vendorAdapter: "saer_mcp",
        supplierTier: "consolidator",
        priorityRank: 35,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
        commissionDeductionPkr: 0,
        autoUpdatePublishedOnSync: true,
        isActive: true,
      },
    ]

    const baseRow: MockTicketDbRow = {
      id: "tkt-upsky",
      slug: "lhe-jed-sv739-upsky",
      ticketCode: "UPK-TKT-1",
      category: "umrah",
      isRoundTrip: true,
      departureCityId: cityLheId,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineId: airSvId,
      airlineNameSnapshot: "Saudia",
      outboundFlightNumber: "739",
      outboundDate: "2027-05-10",
      outboundTime: "04:00",
      returnFlightNumber: "SV-738",
      returnDate: "2027-05-24",
      returnTime: "15:00",
      baggageAllowance: "46 KG",
      mealIncluded: true,
      totalSeats: 20,
      bookedSeats: 4,
      status: "open",
      adultPricePkr: 165_000,
      childPricePkr: 155_000,
      infantPricePkr: 45_000,
      isFeatured: false,
      isActive: true,
      sortOrder: 1,
      updatedAt: new Date("2026-12-23T08:00:00Z"),
      supplierId: supUpskyId,
      visibilityMode: "live",
      netAdultPkr: 155_000,
      stopsCount: 0,
      viaAirportCode: null,
      canonicalTicketKey: "LHE:JED:2027-05-10:2027-05-24:SV:SV739:SV738:0S",
    }

    // 1. Direct KPT with lower private netAdultPkr beats Direct UpSky (same retail, worse rank) + backup_standby suppressed
    mockPublicDb.groupTickets = [
      baseRow,
      {
        ...baseRow,
        id: "tkt-kpt-cheaper-net",
        slug: "lhe-jed-sv739-kpt",
        ticketCode: "KPT-TKT-2",
        outboundFlightNumber: "SV 0739",
        returnFlightNumber: null, // tests :ANY: return folding into concrete SV738!
        supplierId: supKptId,
        netAdultPkr: 142_000,
        adultPricePkr: 165_000,
        canonicalTicketKey: "LHE:JED:2027-05-10:2027-05-24:SV:SV739:ANY:0S",
      },
      {
        ...baseRow,
        id: "tkt-saer-standby",
        slug: "lhe-jed-sv739-saer",
        ticketCode: "SAR-TKT-3",
        supplierId: supSaerId,
        visibilityMode: "backup_standby",
        netAdultPkr: 138_000,
        adultPricePkr: 158_000,
      },
    ]

    const tickets1 = await getPublicGroupTickets()
    expect(tickets1).toHaveLength(1)
    expect(tickets1[0]?.id).toBe("tkt-kpt-cheaper-net")
    expect(tickets1[0]?.ticketCode).toBe("ART-TKT-2")
    const serialized = JSON.stringify(tickets1)
    for (const forbidden of [
      "netAdultPkr",
      "supplierId",
      "supplierTier",
      "priorityRank",
      "visibilityMode",
    ]) {
      expect(serialized).not.toContain(forbidden)
    }

    // 2. When live direct ticket sells out (even if totalSeats - bookedSeats > 0 -> seatsRemaining = 0), backup_standby promotes!
    mockPublicDb.groupTickets = [
      {
        ...baseRow,
        id: "tkt-upsky-soldout",
        status: "sold_out",
        totalSeats: 20,
        bookedSeats: 10, // must still coerce seatsRemaining -> 0!
      },
      {
        ...baseRow,
        id: "tkt-saer-standby-promoted",
        supplierId: supSaerId,
        visibilityMode: "backup_standby",
        status: "open",
        totalSeats: 12,
        bookedSeats: 2,
      },
    ]
    const ticketsSoldOutFailover = await getPublicGroupTickets()
    expect(ticketsSoldOutFailover).toHaveLength(1)
    expect(ticketsSoldOutFailover[0]?.id).toBe("tkt-saer-standby-promoted")

    // Single sold_out ticket still reports seatsRemaining === 0
    mockPublicDb.groupTickets = [
      {
        ...baseRow,
        id: "tkt-only-soldout",
        status: "sold_out",
        totalSeats: 20,
        bookedSeats: 5,
      },
    ]
    const onlySoldOut = await getPublicGroupTickets()
    expect(onlySoldOut).toHaveLength(1)
    expect(onlySoldOut[0]?.seatsRemaining).toBe(0)

    // 3. When direct supplier is deactivated (isActive = false), direct rows are filtered out & backup_standby wins
    mockPublicDb.suppliers[0]!.isActive = false
    mockPublicDb.groupTickets = [
      { ...baseRow, id: "tkt-upsky-inactive-sup", status: "open" },
      {
        ...baseRow,
        id: "tkt-saer-standby-active",
        supplierId: supSaerId,
        visibilityMode: "backup_standby",
        status: "open",
      },
    ]
    const inactiveFailover = await getPublicGroupTickets()
    expect(inactiveFailover).toHaveLength(1)
    expect(inactiveFailover[0]?.id).toBe("tkt-saer-standby-active")
  })

  it("enforces scoped E-111: saer_mcp keeps packages live while marking resold portal tickets backup_standby, and tfc_mcp marks both backup_standby", async () => {
    expect(hasResoldStagingScope("saer_mcp", "umrah_package")).toBe(false)
    expect(hasResoldStagingScope("saer_mcp", "group_ticket")).toBe(true)
    expect(hasResoldStagingScope("tfc_mcp", "umrah_package")).toBe(true)
    expect(hasResoldStagingScope("tfc_mcp", "group_ticket")).toBe(true)

    const saerSupplier = makeSupplierRow({
      id: "sup-saer-e111",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      supplierTier: "consolidator",
      priorityRank: 35,
      seatFulfillmentMode: "prepaid_unheld",
    })
    const upskySupplier = makeSupplierRow({
      id: "sup-upsky-e111",
      name: "UpSky",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
      supplierTier: "direct",
      priorityRank: 10,
      isActive: true,
    })
    const skypassSupplier = makeSupplierRow({
      id: "sup-skypass-e111",
      name: "SkyPass",
      slug: "skypass",
      codePrefix: "SKY",
      vendorAdapter: "skypass_mcp",
      supplierTier: "direct",
      priorityRank: 16,
      isActive: true,
    })
    const allSuppliers = [saerSupplier, upskySupplier, skypassSupplier]
    const insertedFlightGroups: Array<Record<string, unknown>> = []
    const insertedOptions: Array<Record<string, unknown>> = []
    const updatedFlightGroups: Array<Record<string, unknown>> = []
    const updatedOptions: Array<Record<string, unknown>> = []
    const insertedTickets: Array<Record<string, unknown>> = []
    let seq = 1

    const fakeTx = {
      execute: async () => ({ rows: [] }),
      delete: () => ({ where: async () => [] }),
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.suppliers) {
            return {
              where: (cond: unknown) => {
                const compiled = compileMaybeSql(cond)
                const filtered = allSuppliers.filter(
                  (s) =>
                    compiled.params.includes(s.vendorAdapter) ||
                    compiled.sql.includes(`'${s.vendorAdapter}'`)
                )
                return makeChainableResult(filtered)
              },
              then: (resolve: (v: unknown[]) => void) => resolve(allSuppliers),
            }
          }
          if (table === schema.departureCities) {
            return makeChainableResult([
              {
                id: "city-lhe-1",
                cityName: "Lahore",
                airportCode: "LHE",
                airportName: "LHE",
                isActive: true,
                sortOrder: 1,
              },
            ])
          }
          if (table === schema.airlines) {
            return makeChainableResult([
              {
                id: "air-sv-1",
                name: "Saudia",
                iataCode: "SV",
                logoUrl: null,
                isDirectAvailable: true,
                isConnectingAvailable: false,
                isActive: true,
                sortOrder: 1,
              },
            ])
          }
          return makeChainableResult([])
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const arr = (
            Array.isArray(vals) ? vals : [vals]
          ) as Array<Record<string, unknown>>
          const withIds = arr.map((r) => ({ id: `ins-${seq++}`, ...r }))
          if (table === schema.umrahPackageOptions) insertedOptions.push(...withIds)
          if (table === schema.groupTickets) insertedTickets.push(...withIds)
          if (table === schema.umrahFlightGroups) insertedFlightGroups.push(...withIds)
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => [],
            returning: async () =>
              table === schema.suppliers ? [saerSupplier] : withIds,
            then: (resolve: (v: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => ({
          where: () => {
            if (table === schema.umrahFlightGroups) updatedFlightGroups.push(patch)
            if (table === schema.umrahPackageOptions) updatedOptions.push(patch)
            return {
              returning: async () => [{ inventoryRevision: 9 }],
              then: (resolve: (v: unknown[]) => void) => resolve([]),
            }
          },
        }),
      }),
    }

    const saerPayload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "saer",
      exportedAtIso: "2026-12-23T08:00:00Z",
      packages: [
        {
          vendorExternalRef: "saer:flight:UPK-HASH-1",
          flightGroupKey: "saer:flight:UPK-HASH-1",
          upstreamSource: "portal_6a47f347cb7e30814815e0c6",
          packageMode: "with_flight",
          title: "14D SAER 40-Hotel Package on UpSky Flight",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "MED",
          sectorSummary: "LHE-JED / MED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlight: {
            flightNumber: "739",
            departureDate: "2027-04-10",
            departureTime: "04:00",
            arrivalTime: "08:00",
            arrivesNextDay: false,
            baggage: "46 KG",
            baggageKg: 46,
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "738",
            departureDate: "2027-04-23",
            departureTime: "14:00",
            arrivalTime: "21:00",
            arrivesNextDay: false,
            baggage: "46 KG",
            baggageKg: 46,
          },
          seatsAvailable: 20,
          makkahHotel: {
            name: "Al Kiswah Towers",
            stars: 4,
            distanceMeters: 750,
            isShuttle: true,
            road: null,
          },
          madinahHotel: {
            name: "Saja Al Madinah",
            stars: 4,
            distanceMeters: 280,
            isShuttle: false,
            road: null,
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 230_000,
            quint: 240_000,
            quad: 250_000,
            triple: 270_000,
            double: 300_000,
            childWithoutBed: 120_000,
            infant: 55_000,
          },
        },
      ],
      tickets: [
        {
          vendorExternalRef: "saer:tkt:SKY-HASH-1",
          upstreamSource: "portal_6a47f3cfcb7e30814815e0c8",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlightNumber: "739",
          outboundDate: "2027-04-10",
          outboundTime: "04:00",
          returnFlightNumber: "738",
          returnDate: "2027-04-23",
          returnTime: "14:00",
          baggage: "46 KG",
          mealIncluded: null,
          seatsAvailable: 14,
          trueNetPkr: { adult: 158_000, child: 148_000, infant: 42_000 },
        },
      ],
    }

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      saerPayload,
      { autoPublish: true, todayPktIso: "2026-12-23" }
    )
    expect(summary.autoPublishedPackages).toBe(1)
    expect(summary.autoPublishedTickets).toBe(1)
    // SAER packages STAY live (40-hotel combinations compete in matrix!)
    expect(updatedFlightGroups.at(-1)?.visibilityMode).toBe("live")
    expect(updatedOptions.at(-1)?.visibilityMode).toBe("live")
    // SAER resold group_ticket (SkyPass portal hash) publishes as backup_standby!
    expect(insertedTickets[0]?.visibilityMode).toBe("backup_standby")
    // BUG-1: canonicalFlightKey & canonicalTicketKey & arrivalAirportCode persisted
    expect(insertedFlightGroups[0]?.canonicalFlightKey).toBe(
      "LHE:JED:2027-04-10:2027-04-23:SV:SV739:SV738:with_flight:0S"
    )
    expect(insertedFlightGroups[0]?.arrivalAirportCode).toBe("JED")
    expect(insertedTickets[0]?.canonicalTicketKey).toBe(
      "LHE:JED:2027-04-10:2027-04-23:SV:SV739:SV738:0S"
    )

    // supersedeResoldTfcEcrmPackagesTx & supersedeResoldGroupTicketsTx flip to backup_standby cleanly
    const tfcUpdates: Array<{ table: unknown; patch: Record<string, unknown> }> = []
    const tfcSupId = "sup-tfc-s"
    const supersedeTx = {
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.suppliers) {
            return makeChainableResult([
              { id: tfcSupId, vendorAdapter: "tfc_mcp" as const },
              { id: saerSupplier.id, vendorAdapter: "saer_mcp" as const },
            ])
          }
          if (table === schema.vendorSyncItems) {
            return makeChainableResult([
              {
                id: "vsi-pkg-1",
                supplierId: tfcSupId,
                itemKind: "umrah_package" as const,
                upstreamSource: "ecrm",
                status: "published" as const,
                publishedOptionId: "pkg-tfc-ecrm-1",
                publishedFlightGroupId: "fg-tfc-ecrm-1",
                publishedTicketId: "tkt-saer-resold-1",
              },
            ])
          }
          if (table === schema.umrahPackageOptions) {
            return makeChainableResult([
              {
                id: "pkg-tfc-ecrm-1",
                flightGroupId: "fg-tfc-ecrm-1",
                lockRetailPrices: false,
                lockCuratedHotels: false,
                visibilityMode: "live" as const,
              },
            ])
          }
          if (table === schema.groupTickets) {
            return makeChainableResult([
              {
                id: "tkt-saer-resold-1",
                visibilityMode: "live" as const,
              },
            ])
          }
          return makeChainableResult([])
        },
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => ({
          where: () => {
            tfcUpdates.push({ table, patch })
            return {
              returning: async () => [{ inventoryRevision: 10 }],
              then: (resolve: (v: unknown[]) => void) => resolve([]),
            }
          },
        }),
      }),
    }

    const pkgSupRes = await supersedeResoldTfcEcrmPackagesTx(
      supersedeTx as unknown as TransactionClient
    )
    expect(pkgSupRes).toEqual({
      supersededSyncItems: 1,
      switchedToStandbyPackages: 1,
      closedDepartures: 0,
      deactivatedPackages: 0,
    })
    expect(
      tfcUpdates.some(
        (u) =>
          u.table === schema.umrahPackageOptions &&
          u.patch.visibilityMode === "backup_standby"
      )
    ).toBe(true)

    const tktSupRes = await supersedeResoldGroupTicketsTx(
      supersedeTx as unknown as TransactionClient,
      { upstreamSources: ["ecrm"] }
    )
    expect(tktSupRes).toEqual({
      supersededSyncItems: 1,
      switchedToStandbyTickets: 1,
    })
    expect(
      tfcUpdates.some(
        (u) =>
          u.table === schema.groupTickets &&
          u.patch.visibilityMode === "backup_standby"
      )
    ).toBe(true)
  })

  it("closes BUG-3 (stays), BUG-4 (consolidator tier), BUG-6 (CWB/infant markups), BUG-8 (commission), and BUG-9 (giftedInclusions: [])", async () => {
    // BUG-3: inquiry-snapshot reads `stays` with `hotelName -> name`
    const matched = matchVendorOptionFromSyncRows({
      packageId: "pkg-1",
      optionCode: "opt-split-1",
      syncRows: [
        {
          vendorExternalRef: "kpt:pkg:split",
          upstreamSource: null,
          payloadJson: {
            hotelOptions: [
              {
                optionRef: "opt-split-1",
                title: "Madinah-Makkah-Madinah Split",
                makkahNights: 7,
                madinahNights: 6,
                makkahHotel: {
                  name: "Al Kiswah Towers",
                  stars: 4,
                  distanceMeters: 750,
                  isShuttle: true,
                },
                madinahHotel: {
                  name: "Saja Al Madinah",
                  stars: 4,
                  distanceMeters: 280,
                  isShuttle: false,
                },
                stays: [
                  { leg: 1, city: "madinah", hotelName: "Saja Al Madinah", nights: 3 },
                  { leg: 2, city: "makkah", hotelName: "Al Kiswah Towers", nights: 7 },
                  { leg: 3, city: "madinah", hotelName: "Saja Al Madinah", nights: 3 },
                ],
                trueNetPkr: {
                  sharing: 230_000,
                  quint: null,
                  quad: 250_000,
                  triple: 270_000,
                  double: 300_000,
                  childWithoutBed: 120_000,
                  infant: 55_000,
                },
              },
            ],
          },
        },
      ],
    })
    expect(matched?.optionStayLegs).toHaveLength(3)
    expect(matched?.optionStayLegs.map((l) => `${l.city}:${l.name}:${l.nights}`)).toEqual([
      "madinah:Saja Al Madinah:3",
      "makkah:Al Kiswah Towers:7",
      "madinah:Saja Al Madinah:3",
    ])

    // BUG-4: application-drift preserves "consolidator" between "direct" and "reseller"
    const drift = evaluateApplicationVendorDriftPure({
      bookingKind: "group_package",
      seatsRequired: 2,
      pax: { adults: 2, childrenWithBed: 0, childrenWithoutBed: 0, infants: 0 },
      snapshotTotalNetPkr: 500_000,
      backupVendors: [
        {
          supplierId: "s-res",
          supplierName: "TFC",
          vendorKey: "tfctours",
          supplierTier: "reseller",
          kind: "group_package",
          packageId: "p-res",
          departureId: "d-res",
          ticketId: null,
          optionCode: null,
          vendorExternalRef: "tfc:1",
          rawOptionRef: null,
          unitNetPkr: 210_000,
          unitRetailPkr: 230_000,
          totalNetPkr: 420_000,
          seatsRemaining: 10,
          departureDate: "2027-04-01",
          source: "live_db",
        },
        {
          supplierId: "s-con",
          supplierName: "SAER",
          vendorKey: "saer",
          supplierTier: "consolidator",
          kind: "group_package",
          packageId: "p-con",
          departureId: "d-con",
          ticketId: null,
          optionCode: null,
          vendorExternalRef: "saer:1",
          rawOptionRef: null,
          unitNetPkr: 230_000,
          unitRetailPkr: 250_000,
          totalNetPkr: 460_000,
          seatsRemaining: 10,
          departureDate: "2027-04-01",
          source: "live_db",
        },
        {
          supplierId: "s-dir",
          supplierName: "UpSky",
          vendorKey: "upsky",
          supplierTier: "direct",
          kind: "group_package",
          packageId: "p-dir",
          departureId: "d-dir",
          ticketId: null,
          optionCode: null,
          vendorExternalRef: "upsky:1",
          rawOptionRef: null,
          unitNetPkr: 245_000,
          unitRetailPkr: 265_000,
          totalNetPkr: 490_000,
          seatsRemaining: 10,
          departureDate: "2027-04-01",
          source: "live_db",
        },
      ],
    })
    expect(drift.backupVendors.map((b) => b.supplierTier)).toEqual([
      "direct",
      "consolidator",
      "reseller",
    ])

    // BUG-6: CWB & Infant supplier markup overrides while keeping 0 -> 0 (CONST-DOM-03)
    expect(computeVendorCwbRetailPricePkr(120_000, "fixed_pkr", 20_000, 8_000)).toBe(
      128_000
    )
    expect(computeVendorCwbRetailPricePkr(120_000, "fixed_pkr", 20_000, 0)).toBe(
      120_000
    )
    expect(computeVendorCwbRetailPricePkr(0, "fixed_pkr", 20_000, 8_000)).toBe(0)
    expect(
      computeVendorInfantRetailPricePkr(50_000, "fixed_pkr", 20_000, {
        mode: "fixed_pkr",
        value: 7_500,
      })
    ).toBe(57_500)
    expect(
      computeVendorInfantRetailPricePkr(50_000, "fixed_pkr", 20_000, {
        mode: "percent",
        value: 10,
      })
    ).toBe(55_000)
    expect(
      computeVendorInfantRetailPricePkr(null, "fixed_pkr", 20_000, {
        mode: "fixed_pkr",
        value: 7_500,
      })
    ).toBe(0)

    // BUG-8: exact === "commission" parity
    expect(isCommissionableUpstreamPackage("commission")).toBe(true)
    expect(isCommissionableUpstreamPackage(" COMMISSION ")).toBe(true)
    expect(isCommissionableUpstreamPackage("non_commission")).toBe(false)
    expect(isCommissionableUpstreamPackage("upsky")).toBe(false)
    expect(isCommissionableUpstreamPackage(null)).toBe(false)

    // BUG-9: explicit giftedInclusions: [] clears stale gifts on existing published package
    const sup = makeSupplierRow({
      id: "sup-bug9",
      name: "Rahimia",
      slug: "rahimia",
      codePrefix: "RHM",
      vendorAdapter: "rahimia_mcp",
    })
    const optionUpdates: Array<Record<string, unknown>> = []
    const bug9Tx = {
      execute: async () => ({ rows: [] }),
      delete: () => ({ where: async () => [] }),
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.suppliers) return makeChainableResult([sup])
          if (table === schema.umrahFlightGroups) {
            return makeChainableResult([
              {
                id: "fg-existing-gifts",
                supplierId: sup.id,
                vendorExternalRef: "rhm:pkg:gifts-1",
                packageMode: "with_flight",
                bookedSeats: 0,
                localUnconfirmedHolds: 0,
                departureDate: "2027-04-10",
                returnDate: "2027-04-23",
                outboundFlightNo: "SV739",
                outboundDepTime: "04:00",
                outboundArrTime: "08:00",
                outboundArrivesNextDay: false,
                returnFlightNo: "SV738",
                returnDepTime: "14:00",
                returnArrTime: "21:00",
                returnArrivesNextDay: false,
                viaAirportCode: null,
                status: "open",
                closedReason: null,
              },
            ])
          }
          if (table === schema.umrahPackageOptions) {
            return makeChainableResult([
              {
                id: "opt-existing-gifts",
                flightGroupId: "fg-existing-gifts",
                supplierId: sup.id,
                vendorExternalRef: "rhm:pkg:gifts-1",
                lockRetailPrices: false,
                lockCuratedHotels: false,
                isFeatured: false,
                seoIndexable: true,
                customMarkupMode: null,
                customMarkupValue: null,
                promoDiscountPkr: null,
                promoEndsAt: null,
                sharingPkr: 250_000,
                quintPkr: null,
                quadPkr: 270_000,
                triplePkr: 290_000,
                doublePkr: 320_000,
                cwbPkr: 140_000,
                infantPkr: 60_000,
                giftedInclusions: ["Stale SIM Card", "Stale Ziyarat"],
              },
            ])
          }
          if (table === schema.departureCities) {
            return makeChainableResult([
              {
                id: "city-lhe-9",
                cityName: "Lahore",
                airportCode: "LHE",
                airportName: "LHE",
                isActive: true,
                sortOrder: 1,
              },
            ])
          }
          if (table === schema.airlines) {
            return makeChainableResult([
              {
                id: "air-sv-9",
                name: "Saudia",
                iataCode: "SV",
                logoUrl: null,
                isDirectAvailable: true,
                isConnectingAvailable: false,
                isActive: true,
                sortOrder: 1,
              },
            ])
          }
          return makeChainableResult([])
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const arr = (
            Array.isArray(vals) ? vals : [vals]
          ) as Array<Record<string, unknown>>
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => {
              if (table === schema.umrahPackageOptions) {
                for (const row of arr) {
                  if ("giftedInclusions" in row) {
                    optionUpdates.push(row)
                  }
                }
              }
              return []
            },
            returning: async () => [sup],
            then: (resolve: (v: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            if (table === schema.umrahPackageOptions && "giftedInclusions" in values) {
              optionUpdates.push(values)
            }
            return []
          },
        }),
      }),
    }

    await ingestVendorSyncPayloadTx(
      bug9Tx as unknown as TransactionClient,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "rahimia",
        exportedAtIso: "2026-12-23T08:00:00Z",
        packages: [
          {
            vendorExternalRef: "rhm:pkg:gifts-1",
            flightGroupKey: "rhm:pkg:gifts-1",
            upstreamSource: null,
            packageMode: "with_flight",
            title: "14D Rahimia Package",
            durationDays: 14,
            makkahNights: 7,
            madinahNights: 6,
            gatewayCode: "LHE",
            arrivalAirportCode: "JED",
            returnAirportCode: "MED",
            sectorSummary: "LHE-JED / MED-LHE",
            airlineName: "Saudia",
            airlineIataCode: "SV",
            outboundFlight: {
              flightNumber: "SV739",
              departureDate: "2027-04-10",
              departureTime: "04:00",
              arrivalTime: "08:00",
              baggage: "46 KG",
              mealIncluded: true,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "SV738",
              departureDate: "2027-04-23",
              departureTime: "14:00",
              arrivalTime: "21:00",
              baggage: "46 KG",
            },
            seatsAvailable: 15,
            makkahHotel: {
              name: "Emaar Al Khair",
              stars: 3,
              distanceMeters: 800,
              isShuttle: false,
              road: null,
            },
            madinahHotel: {
              name: "Diyar Safa Madinah",
              stars: 3,
              distanceMeters: 750,
              isShuttle: false,
              road: null,
            },
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: true,
            giftedInclusions: [],
            trueNetPkr: {
              sharing: 230_000,
              quint: null,
              quad: 250_000,
              triple: 270_000,
              double: 300_000,
              childWithoutBed: 120_000,
              infant: 55_000,
            },
          },
        ],
        tickets: [],
      },
      { autoPublish: true, todayPktIso: "2026-12-23" }
    )
    expect(optionUpdates).toHaveLength(1)
    expect(optionUpdates[0]?.giftedInclusions).toEqual([])
  })

  it("BUG-11 & buildCanonicalOptionPairKey: strips uncurated 65,000 infant default and keeps makkah>madinah vs madinah>makkah distinct on the same flight", async () => {
    const supId = "sup-matrix-1"
    const airId = "air-sv-m"
    const cityId = "city-lhe-m"

    mockPublicDb.suppliers = [
      {
        id: supId,
        name: "KPT",
        slug: "kpttravels",
        codePrefix: "KPT",
        vendorAdapter: "kpt_mcp",
        supplierTier: "direct",
        priorityRank: 18,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        ticketMarkupMode: "fixed_pkr",
        ticketMarkupValue: 4_000,
        commissionDeductionPkr: 0,
        autoUpdatePublishedOnSync: true,
        isActive: true,
      },
    ]
    mockPublicDb.airlines = [
      {
        id: airId,
        name: "Saudia",
        iataCode: "SV",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: false,
      },
    ]
    mockPublicDb.cities = [
      {
        id: cityId,
        cityName: "Lahore",
        airportCode: "LHE",
        airportName: "Allama Iqbal International Airport",
        isActive: true,
      },
    ]

    mockPublicDb.departures = [
      {
        id: "fg-bug11",
        batchCode: "KPT-101",
        supplierId: supId,
        vendorExternalRef: "kpt:fg:bug11",
        canonicalFlightKey:
          "LHE:JED:2027-06-10:2027-06-23:SV:SV739:SV738:with_flight:0S",
        packageMode: "with_flight",
        visibilityMode: "live",
        departureCityId: cityId,
        arrivalAirportCode: "JED",
        airlineId: airId,
        airlineNameSnapshot: "Saudia",
        departureDate: "2027-06-10",
        returnDate: "2027-06-23",
        durationDays: 14,
        outboundFlightNo: "SV739",
        outboundDepTime: "04:00",
        outboundArrTime: "08:00",
        outboundArrivesNextDay: false,
        returnFlightNo: "SV738",
        returnDepTime: "14:00",
        returnArrTime: "21:00",
        returnArrivesNextDay: false,
        isDirect: true,
        stopsCount: 0,
        viaAirportCode: null,
        outboundBaggageKg: 30,
        returnBaggageKg: 30,
        handCarryKg: 7,
        baggageLabel: "30 kg",
        inFlightMealIncluded: true,
        totalSeats: 20,
        bookedSeats: 2,
        localUnconfirmedHolds: 0,
        seatsPlus: false,
        status: "open",
        archivedAt: null,
        updatedAt: new Date("2026-12-23T08:00:00Z"),
      },
    ]
    mockPublicDb.packages = [
      {
        id: "opt-mak-first",
        flightGroupId: "fg-bug11",
        slug: "14d-makkah-first",
        optionCode: "OPT-MAK1",
        title: "14D Makkah First",
        tier: "gold",
        supplierId: supId,
        vendorExternalRef: "kpt:pkg:mak-first",
        rawOptionRef: "kpt:pkg:mak-first",
        upstreamSource: null,
        priceBasis: "b2b_net",
        visibilityMode: "live",
        commissionDeductionPkr: 0,
        totalMakkahNights: 7,
        totalMadinahNights: 6,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions: [],
        roomOccupancyRulesJson: null,
        isLeadOption: true,
        isFeatured: false,
        isPublished: true,
        seoIndexable: true,
        sharingPkr: 240_000,
        quintPkr: null,
        quadPkr: 260_000,
        triplePkr: 280_000,
        doublePkr: 310_000,
        cwbPkr: 130_000,
        infantPkr: 65_000, // BUG-11 legacy default with netInfantPkr: null -> must resolve to 0!
        leadPricePkr: 240_000,
        netSharingPkr: 220_000,
        netQuintPkr: null,
        netQuadPkr: 240_000,
        netTriplePkr: 260_000,
        netDoublePkr: 290_000,
        netCwbPkr: 110_000,
        netInfantPkr: null,
        customMarkupMode: null,
        customMarkupValue: null,
        promoDiscountPkr: null,
        promoEndsAt: null,
        lockRetailPrices: false,
        lockCuratedHotels: false,
        archivedAt: null,
        updatedAt: new Date("2026-12-23T08:00:00Z"),
      },
      {
        id: "opt-med-first",
        flightGroupId: "fg-bug11",
        slug: "14d-madinah-first",
        optionCode: "OPT-MED1",
        title: "14D Madinah First",
        tier: "gold",
        supplierId: supId,
        vendorExternalRef: "kpt:pkg:med-first",
        rawOptionRef: "kpt:pkg:med-first",
        upstreamSource: null,
        priceBasis: "b2b_net",
        visibilityMode: "live",
        commissionDeductionPkr: 0,
        totalMakkahNights: 7,
        totalMadinahNights: 6,
        hotelMealPlan: "room_only",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        giftedInclusions: [],
        roomOccupancyRulesJson: null,
        isLeadOption: false,
        isFeatured: false,
        isPublished: true,
        seoIndexable: true,
        sharingPkr: 240_000,
        quintPkr: null,
        quadPkr: 260_000,
        triplePkr: 280_000,
        doublePkr: 310_000,
        cwbPkr: 130_000,
        infantPkr: 65_000,
        leadPricePkr: 240_000,
        netSharingPkr: 220_000,
        netQuintPkr: null,
        netQuadPkr: 240_000,
        netTriplePkr: 260_000,
        netDoublePkr: 290_000,
        netCwbPkr: 110_000,
        netInfantPkr: null,
        customMarkupMode: null,
        customMarkupValue: null,
        promoDiscountPkr: null,
        promoEndsAt: null,
        lockRetailPrices: false,
        lockCuratedHotels: false,
        archivedAt: null,
        updatedAt: new Date("2026-12-23T08:00:00Z"),
      },
    ]

    const stayLegsForBug11 = [
      {
        id: "sl-mak-1",
        packageOptionId: "opt-mak-first",
        legOrder: 1,
        city: "makkah",
        hotelId: null,
        hotelNameSnapshot: "Al Kiswah Towers",
        starsSnapshot: 4,
        distanceMetersSnapshot: 750,
        isShuttle: true,
        propertyGuarantee: "exact",
        nights: 7,
      },
      {
        id: "sl-mak-2",
        packageOptionId: "opt-mak-first",
        legOrder: 2,
        city: "madinah",
        hotelId: null,
        hotelNameSnapshot: "Saja Al Madinah",
        starsSnapshot: 4,
        distanceMetersSnapshot: 280,
        isShuttle: false,
        propertyGuarantee: "exact",
        nights: 6,
      },
      {
        id: "sl-med-1",
        packageOptionId: "opt-med-first",
        legOrder: 1,
        city: "madinah",
        hotelId: null,
        hotelNameSnapshot: "Saja Al Madinah",
        starsSnapshot: 4,
        distanceMetersSnapshot: 280,
        isShuttle: false,
        propertyGuarantee: "exact",
        nights: 6,
      },
      {
        id: "sl-med-2",
        packageOptionId: "opt-med-first",
        legOrder: 2,
        city: "makkah",
        hotelId: null,
        hotelNameSnapshot: "Al Kiswah Towers",
        starsSnapshot: 4,
        distanceMetersSnapshot: 750,
        isShuttle: true,
        propertyGuarantee: "exact",
        nights: 7,
      },
    ]
    // Attach stay legs via temporary override in resolveTable
    mockPublicDb.syncItems = stayLegsForBug11

    const board = await queryPublicUmrahFlightBoard({
      departureCities: [],
      dateWindow: null,
      departureDateFrom: null,
      departureDateTo: null,
      roomType: "any",
      makkahDistanceBands: [],
      makkahRoads: [],
      makkahHotels: [],
      madinahDistanceBands: [],
      madinahRoads: [],
      madinahHotels: [],
      airlines: [],
      arrivalAirports: [],
      departureTimes: [],
      durations: [],
      packageMode: "all",
      hotelSearch: "",
      maxPricePkr: null,
      sort: "date_asc",
      page: 1,
      pageSize: 20,
    })

    expect(board.flights).toHaveLength(1)
    const mergedFlight = board.flights[0]!
    // BUG-11: legacy uncurated 65,000 infant default resolved to 0
    expect(mergedFlight.infantPricePkr).toBe(0)
    // makkah>madinah and madinah>makkah stayed separate options (2 total, not collapsed into 1!)
    expect(mergedFlight.totalOptionsCount).toBe(2)
  })

  it("evaluateApplicationVendorDrift excludes deactivated suppliers (isActive === false) from liveOffers for packages and tickets", async () => {
    const primaryAppPkgId = "app-drift-pkg-1"
    const primaryAppTktId = "app-drift-tkt-1"
    const supPrimaryId = "sup-primary-1"
    const supInactiveId = "sup-inactive-1"
    const supActiveId = "sup-active-1"
    const canonicalFlightKey =
      "LHE:JED:2027-07-10:2027-07-24:SV:SV739:SV738:with_flight:0S"
    const canonicalTicketKey =
      "LHE:JED:2027-07-10:2027-07-24:SV:SV739:SV738:0S"

    const driftSuppliers = [
      {
        id: supPrimaryId,
        name: "Primary Vendor",
        slug: "upsky",
        supplierTier: "direct" as const,
        isActive: true,
      },
      {
        id: supInactiveId,
        name: "Deactivated Cheaper Vendor",
        slug: "kpttravels",
        supplierTier: "direct" as const,
        isActive: false,
      },
      {
        id: supActiveId,
        name: "Active Backup Vendor",
        slug: "rahimia",
        supplierTier: "direct" as const,
        isActive: true,
      },
    ]

    const driftApplications = [
      {
        id: primaryAppPkgId,
        source: "group_package" as const,
        adults: 2,
        children: 0,
        childrenWithoutBed: 0,
        infants: 0,
        bedAndSeatCount: 2,
        packageOptionId: "pkg-primary-1",
        flightGroupId: "dep-primary-1",
        groupTicketId: null,
        selectedRoomType: "quad" as const,
        selectedHotelOptionCode: null,
        supplierId: supPrimaryId,
        supplierNetCostPkr: 480_000,
        inquirySnapshotJson: null,
        vendorExternalRefSnapshot: "upk:pkg:1",
        rawOptionRefSnapshot: null,
      },
      {
        id: primaryAppTktId,
        source: "group_ticket" as const,
        adults: 2,
        children: 0,
        childrenWithoutBed: 0,
        infants: 0,
        bedAndSeatCount: 2,
        packageOptionId: null,
        flightGroupId: null,
        groupTicketId: "tkt-primary-1",
        selectedRoomType: null,
        selectedHotelOptionCode: null,
        supplierId: supPrimaryId,
        supplierNetCostPkr: 310_000,
        inquirySnapshotJson: null,
        vendorExternalRefSnapshot: "upk:tkt:1",
        rawOptionRefSnapshot: null,
      },
    ]

    const driftPackages = [
      {
        id: "pkg-primary-1",
        flightGroupId: "dep-primary-1",
        supplierId: supPrimaryId,
        vendorExternalRef: "upk:pkg:1",
        rawOptionRef: null,
        optionCode: "OPT-P1",
        isPublished: true,
        archivedAt: null,
        sharingPkr: 240_000,
        quintPkr: 245_000,
        quadPkr: 260_000,
        triplePkr: 280_000,
        doublePkr: 310_000,
        netSharingPkr: 220_000,
        netQuintPkr: 225_000,
        netQuadPkr: 240_000,
        netTriplePkr: 260_000,
        netDoublePkr: 290_000,
        netCwbPkr: 110_000,
        netInfantPkr: 45_000,
      },
      {
        id: "pkg-inactive-sup",
        flightGroupId: "dep-inactive-sup",
        supplierId: supInactiveId,
        vendorExternalRef: "kpt:pkg:inactive",
        rawOptionRef: null,
        optionCode: "OPT-I2",
        isPublished: true,
        archivedAt: null,
        sharingPkr: 220_000,
        quintPkr: 225_000,
        quadPkr: 230_000,
        triplePkr: 250_000,
        doublePkr: 280_000,
        netSharingPkr: 200_000,
        netQuintPkr: 205_000,
        netQuadPkr: 210_000,
        netTriplePkr: 230_000,
        netDoublePkr: 260_000,
        netCwbPkr: 100_000,
        netInfantPkr: 40_000,
      },
      {
        id: "pkg-active-sup",
        flightGroupId: "dep-active-sup",
        supplierId: supActiveId,
        vendorExternalRef: "rhm:pkg:active",
        rawOptionRef: null,
        optionCode: "OPT-A3",
        isPublished: true,
        archivedAt: null,
        sharingPkr: 235_000,
        quintPkr: 240_000,
        quadPkr: 255_000,
        triplePkr: 275_000,
        doublePkr: 305_000,
        netSharingPkr: 215_000,
        netQuintPkr: 220_000,
        netQuadPkr: 235_000,
        netTriplePkr: 255_000,
        netDoublePkr: 285_000,
        netCwbPkr: 105_000,
        netInfantPkr: 42_000,
      },
    ]

    const driftDepartures = [
      {
        id: "dep-primary-1",
        canonicalFlightKey,
        status: "open" as const,
        departureDate: "2027-07-10",
        totalSeats: 20,
        bookedSeats: 2,
        vendorExternalRef: "upk:pkg:1",
        archivedAt: null,
      },
      {
        id: "dep-inactive-sup",
        canonicalFlightKey,
        status: "open" as const,
        departureDate: "2027-07-10",
        totalSeats: 20,
        bookedSeats: 0,
        vendorExternalRef: "kpt:pkg:inactive",
        archivedAt: null,
      },
      {
        id: "dep-active-sup",
        canonicalFlightKey,
        status: "open" as const,
        departureDate: "2027-07-10",
        totalSeats: 20,
        bookedSeats: 1,
        vendorExternalRef: "rhm:pkg:active",
        archivedAt: null,
      },
    ]

    const driftTickets = [
      {
        id: "tkt-primary-1",
        supplierId: supPrimaryId,
        vendorExternalRef: "upk:tkt:1",
        ticketCode: "UPK-T1",
        canonicalTicketKey,
        isActive: true,
        status: "open" as const,
        outboundDate: "2027-07-10",
        totalSeats: 20,
        bookedSeats: 2,
        adultPricePkr: 162_000,
        netAdultPkr: 155_000,
        netChildPkr: 145_000,
        netInfantPkr: 40_000,
      },
      {
        id: "tkt-inactive-sup",
        supplierId: supInactiveId,
        vendorExternalRef: "kpt:tkt:inactive",
        ticketCode: "KPT-T2",
        canonicalTicketKey,
        isActive: true,
        status: "open" as const,
        outboundDate: "2027-07-10",
        totalSeats: 20,
        bookedSeats: 0,
        adultPricePkr: 142_000,
        netAdultPkr: 135_000,
        netChildPkr: 125_000,
        netInfantPkr: 35_000,
      },
      {
        id: "tkt-active-sup",
        supplierId: supActiveId,
        vendorExternalRef: "rhm:tkt:active",
        ticketCode: "RHM-T3",
        canonicalTicketKey,
        isActive: true,
        status: "open" as const,
        outboundDate: "2027-07-10",
        totalSeats: 20,
        bookedSeats: 1,
        adultPricePkr: 152_000,
        netAdultPkr: 145_000,
        netChildPkr: 135_000,
        netInfantPkr: 38_000,
      },
    ]

    let activeApp = driftApplications[0]!
    const fakeDriftDb = {
      select: () => ({
        from: (table: unknown) => {
          const baseRows =
            table === schema.applications
              ? [activeApp]
              : table === schema.umrahFlightGroups
                ? driftDepartures
                : table === schema.umrahPackageOptions
                  ? driftPackages
                  : table === schema.groupTickets
                    ? driftTickets
                    : table === schema.suppliers
                      ? driftSuppliers
                      : []
          return makeChainableResult(baseRows)
        },
      }),
    }

    const pkgReport = await evaluateApplicationVendorDrift(
      fakeDriftDb as unknown as DbOrTx,
      primaryAppPkgId,
      { now: new Date("2026-12-23T08:00:00.000Z") }
    )
    const pkgLiveOffers = pkgReport.backupVendors.filter(
      (b) => b.source === "live_db"
    )
    expect(pkgLiveOffers.map((b) => b.supplierId)).toEqual([supActiveId])
    expect(pkgLiveOffers.some((b) => b.supplierId === supInactiveId)).toBe(false)

    activeApp = driftApplications[1]!
    const tktReport = await evaluateApplicationVendorDrift(
      fakeDriftDb as unknown as DbOrTx,
      primaryAppTktId,
      { now: new Date("2026-12-23T08:00:00.000Z") }
    )
    const tktLiveOffers = tktReport.backupVendors.filter(
      (b) => b.source === "live_db"
    )
    expect(tktLiveOffers.map((b) => b.supplierId)).toEqual([supActiveId])
    expect(tktLiveOffers.some((b) => b.supplierId === supInactiveId)).toBe(false)
  })
})
