import "../setup/hermetic-env"
import { beforeEach, describe, expect, it, vi } from "vitest"

interface MockDbState {
  flightGroups: unknown[]
  packageOptions: unknown[]
  stayLegs: unknown[]
  airlines: unknown[]
  cities: unknown[]
  hotels: unknown[]
  hotelAliases: unknown[]
  suppliers: unknown[]
  stayLegChunksRequested: number
  suppliersQueriesRequested: number
  stayLegsMode: "ok" | "throw"
  suppliersMode: "ok" | "throw" | "throw_53300"
}

const mockState: MockDbState = {
  flightGroups: [],
  packageOptions: [],
  stayLegs: [],
  airlines: [],
  cities: [],
  hotels: [],
  hotelAliases: [],
  suppliers: [],
  stayLegChunksRequested: 0,
  suppliersQueriesRequested: 0,
  stayLegsMode: "ok",
  suppliersMode: "ok",
}

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  const createSelectChain = (table: unknown) => {
    const resolveRows = (): unknown[] => {
      if (table === mockedSchema.umrahFlightGroups) {
        return mockState.flightGroups
      }
      if (table === mockedSchema.umrahPackageOptions) {
        return mockState.packageOptions
      }
      if (table === mockedSchema.umrahPackageStayLegs) {
        mockState.stayLegChunksRequested += 1
        if (mockState.stayLegsMode === "throw") {
          throw new Error("Simulated Neon WebSocket JSONB frame failure")
        }
        return mockState.stayLegs
      }
      if (table === mockedSchema.airlines) {
        return mockState.airlines
      }
      if (table === mockedSchema.departureCities) {
        return mockState.cities
      }
      if (table === mockedSchema.hotels) {
        return mockState.hotels
      }
      if (table === mockedSchema.hotelAliases) {
        return mockState.hotelAliases
      }
      if (table === mockedSchema.suppliers) {
        mockState.suppliersQueriesRequested += 1
        if (mockState.suppliersMode === "throw") {
          throw new Error("Simulated Neon primary matrix failure")
        }
        if (mockState.suppliersMode === "throw_53300") {
          const pgErr = Object.assign(
            new Error(
              "remaining connection slots are reserved for roles with the SUPERUSER attribute"
            ),
            { code: "53300" }
          )
          throw new Error("Failed query: select from suppliers", {
            cause: pgErr,
          })
        }
        return mockState.suppliers
      }
      return []
    }

    const chain = {
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      innerJoin: () => chain,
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

  return {
    db: {
      select: () => ({
        from: (table: unknown) => createSelectChain(table),
      }),
    },
    activeDbDriver: "node-postgres",
  }
})

import {
  getPublicUmrahMatrixSnapshot,
  invalidateFlightMatrixCache,
  isDbConnectionExhaustionError,
  queryPublicUmrahFlightBoard,
  queryPublicUmrahHubJsonLdPackages,
} from "@/lib/umrah/flight-matrix-engine"

const CITY_LHE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
const CITY_ISB_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"
const AIRLINE_SV_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"
const SUPPLIER_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1"

function makeV2Fixture(index: number) {
  const fgId = `22222222-2222-4222-8222-${String(index).padStart(12, "0")}`
  const optId = `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`
  const isLahore = index % 2 === 0
  return {
    fg: {
      id: fgId,
      batchCode: `ART-RAM-${index}`,
      supplierId: SUPPLIER_ID,
      vendorExternalRef: `upk:fg:${index}`,
      upstreamSource: null,
      canonicalFlightKey: `SV-${700 + idxStr(index)}`,
      packageMode: "with_flight" as const,
      departureCityId: isLahore ? CITY_LHE_ID : CITY_ISB_ID,
      arrivalAirportCode: "JED",
      airlineId: AIRLINE_SV_ID,
      airlineNameSnapshot: "Saudia",
      departureDate: "2027-01-15",
      returnDate: "2027-01-30",
      durationDays: 15,
      outboundFlightNo: `SV-${700 + idxStr(index)}`,
      outboundDepTime: "08:30",
      outboundArrTime: "12:15",
      outboundArrivesNextDay: false,
      returnFlightNo: `SV-${800 + idxStr(index)}`,
      returnDepTime: "18:00",
      returnArrTime: "00:45",
      returnArrivesNextDay: true,
      isDirect: true,
      stopsCount: 0,
      viaAirportCode: null,
      segmentsJson: null,
      outboundBaggageKg: 46,
      returnBaggageKg: 46,
      handCarryKg: 7,
      baggageLabel: "46 Kg",
      inFlightMealIncluded: true,
      totalSeats: 40,
      bookedSeats: 8,
      localUnconfirmedHolds: 0,
      seatsPlus: false,
      status: "open" as const,
      visibilityMode: "live" as const,
    },
    opt: {
      id: optId,
      flightGroupId: fgId,
      slug: `umrah-group-${index}`,
      optionCode: `OPT-${index.toString(16).toUpperCase().padStart(8, "0")}`,
      title: `Royal Ramadan 15-Day Umrah #${index}`,
      tier: "4_star",
      supplierId: SUPPLIER_ID,
      vendorExternalRef: `upk:opt:${index}`,
      rawOptionRef: `opt-${index}`,
      totalMakkahNights: 8,
      totalMadinahNights: 6,
      hotelMealPlan: "room_only" as const,
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      giftedInclusions: [] as string[],
      roomOccupancyRulesJson: null,
      isLeadOption: true,
      isFeatured: index <= 2,
      isPublished: true,
      visibilityMode: "live" as const,
      seoIndexable: true,
      sharingPkr: 315_000,
      quintPkr: 330_000,
      quadPkr: 345_000,
      triplePkr: 385_000,
      doublePkr: 445_000,
      cwbPkr: 210_000,
      infantPkr: 65_000,
      leadPricePkr: 315_000,
      netSharingPkr: 295_000,
      netQuintPkr: 310_000,
      netQuadPkr: 325_000,
      netTriplePkr: 365_000,
      netDoublePkr: 425_000,
      netCwbPkr: 190_000,
      netInfantPkr: 55_000,
      customMarkupMode: "fixed_pkr" as const,
      customMarkupValue: 20_000,
    },
  }
}

function idxStr(index: number): number {
  return index - 1
}

describe("Umrah Flight-Matrix Neon Resilience, Chunked Sync & Slim Fallback", () => {
  beforeEach(() => {
    invalidateFlightMatrixCache()
    mockState.stayLegChunksRequested = 0
    mockState.suppliersQueriesRequested = 0
    mockState.stayLegsMode = "ok"
    mockState.suppliersMode = "ok"
    mockState.airlines = [
      {
        id: AIRLINE_SV_ID,
        name: "Saudia",
        iataCode: "SV",
        logoUrl: "/airlines/sv.svg",
        isDirectAvailable: true,
      },
    ]
    mockState.cities = [
      { id: CITY_LHE_ID, cityName: "Lahore", airportCode: "LHE" },
      { id: CITY_ISB_ID, cityName: "Islamabad", airportCode: "ISB" },
    ]
    mockState.hotels = []
    mockState.hotelAliases = []
    mockState.suppliers = [
      {
        id: SUPPLIER_ID,
        vendorAdapter: "upsky_mcp",
        defaultPriceBasis: "b2b_net",
        supportsCommissionDeduction: false,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
        infantMarkupMode: null,
        infantMarkupValue: null,
        cwbMarkupValue: null,
        commissionDeductionPkr: 0,
        isActive: true,
      },
    ]

    const fixtures = Array.from({ length: 155 }, (_, idx) =>
      makeV2Fixture(idx + 1)
    )
    mockState.flightGroups = fixtures.map((f) => f.fg)
    mockState.packageOptions = fixtures.map((f) => f.opt)
    const firstOpt = fixtures[0]!.opt
    const secondOptForFirstFg = {
      ...firstOpt,
      id: "11111111-1111-4111-8111-999999999999",
      optionCode: "OPT-0000ABCD",
      title: "Kiswah Towers & Emaar Taiba",
      tier: "3_star",
      vendorExternalRef: "upk:opt:1-shuttle",
      rawOptionRef: "opt-shuttle",
      isLeadOption: false,
      sharingPkr: 250_000,
      quintPkr: 260_000,
      quadPkr: 275_000,
      triplePkr: 300_000,
      doublePkr: 330_000,
      cwbPkr: 185_000,
      infantPkr: 65_000,
      leadPricePkr: 250_000,
      netSharingPkr: 230_000,
      netQuintPkr: 240_000,
      netQuadPkr: 255_000,
      netTriplePkr: 280_000,
      netDoublePkr: 310_000,
      netCwbPkr: 165_000,
      netInfantPkr: 55_000,
    }
    mockState.packageOptions.push(secondOptForFirstFg)

    mockState.stayLegs = [
      {
        packageOptionId: firstOpt.id,
        legOrder: 1,
        city: "makkah",
        hotelId: null,
        hotelNameSnapshot: "Pullman Zamzam Makkah",
        starsSnapshot: 5,
        distanceMetersSnapshot: 100,
        isShuttle: false,
        propertyGuarantee: "exact_property",
        nights: 8,
      },
      {
        packageOptionId: firstOpt.id,
        legOrder: 2,
        city: "madinah",
        hotelId: null,
        hotelNameSnapshot: "Pullman Zamzam Madinah",
        starsSnapshot: 5,
        distanceMetersSnapshot: 150,
        isShuttle: false,
        propertyGuarantee: "exact_property",
        nights: 6,
      },
      {
        packageOptionId: secondOptForFirstFg.id,
        legOrder: 1,
        city: "makkah",
        hotelId: null,
        hotelNameSnapshot: "Kiswah Towers",
        starsSnapshot: 3,
        distanceMetersSnapshot: 1800,
        isShuttle: true,
        propertyGuarantee: "exact_property",
        nights: 8,
      },
      {
        packageOptionId: secondOptForFirstFg.id,
        legOrder: 2,
        city: "madinah",
        hotelId: null,
        hotelNameSnapshot: "Emaar Taiba",
        starsSnapshot: 3,
        distanceMetersSnapshot: 400,
        isShuttle: false,
        propertyGuarantee: "exact_property",
        nights: 6,
      },
    ]
  })

  it("fetches umrah_package_stay_legs in bounded chunks, builds compact options, and supports unconstrained + hotel-filtered board queries", async () => {
    const board = await queryPublicUmrahFlightBoard()

    expect(mockState.stayLegChunksRequested).toBeGreaterThanOrEqual(1)
    expect(board.totalAllFlights).toBe(155)
    expect(board.totalFlights).toBe(155)
    expect(board.flights.length).toBe(20)
    expect(board.facets.departureCities.length).toBe(2)

    // Constrained hotel filter (roomType + hotelSearch)
    const filtered = await queryPublicUmrahFlightBoard({
      roomType: "quad",
      hotelSearch: "pullman zamzam",
    })
    expect(filtered.totalFlights).toBe(1)
    expect(filtered.flights[0]?.lowestMatchingPkr).toBe(345_000)
    expect(filtered.flights[0]?.previewOption?.makkahHotelName).toBe(
      "Pullman Zamzam Makkah"
    )
    expect(filtered.flights[0]?.previewOption?.optionCode).toMatch(
      /^OPT-[0-9A-F]{8}$/
    )

    const prevChunks = mockState.stayLegChunksRequested
    const jsonLdPackages = await queryPublicUmrahHubJsonLdPackages()
    expect(jsonLdPackages.length).toBe(100)
    // Zero extra DB chunk requests because it reads from the warm matrix index
    expect(mockState.stayLegChunksRequested).toBe(prevChunks)
  })

  it("degrades safely without crashing when umrah_package_stay_legs chunks fail", async () => {
    mockState.stayLegsMode = "throw"

    const snapshot = await getPublicUmrahMatrixSnapshot()
    expect(snapshot.isDegradedFallback).toBe(true)
    expect(snapshot.totalFlights).toBe(0)
  })

  it("falls back to buildSlimFallbackFlightMatrixIndex instead of 0 of 0 when primary matrix build fails", async () => {
    mockState.suppliersMode = "throw"

    const board = await queryPublicUmrahFlightBoard()
    expect(board.totalFlights).toBe(155)
    expect(board.totalAllFlights).toBe(155)
    expect(board.flights.length).toBe(20)
    expect(board.facets.departureCities.length).toBe(2)
  })

  it("detects PG 53300 connection exhaustion across cause chains and activates 20s backoff without firing slim-fallback queries", async () => {
    const wrapped53300 = new Error("Failed query", {
      cause: Object.assign(new Error("too many clients"), { code: "53300" }),
    })
    expect(isDbConnectionExhaustionError(wrapped53300)).toBe(true)
    expect(
      isDbConnectionExhaustionError(
        new Error("timeout exceeded when trying to connect")
      )
    ).toBe(true)
    expect(isDbConnectionExhaustionError(new Error("syntax error"))).toBe(false)

    mockState.suppliersMode = "throw_53300"

    const firstDegraded = await getPublicUmrahMatrixSnapshot()
    expect(firstDegraded.isDegradedFallback).toBe(true)
    expect(firstDegraded.totalFlights).toBe(0)
    expect(mockState.suppliersQueriesRequested).toBe(1)
    expect(mockState.stayLegChunksRequested).toBe(0)

    // Subsequent request inside the 20s failure backoff fires ZERO DB queries
    const secondDegraded = await getPublicUmrahMatrixSnapshot()
    expect(secondDegraded.isDegradedFallback).toBe(true)
    expect(mockState.suppliersQueriesRequested).toBe(1)

    // After cache invalidation + DB recovery, normal matrix rebuild resumes
    invalidateFlightMatrixCache()
    mockState.suppliersMode = "ok"
    const recovered = await getPublicUmrahMatrixSnapshot()
    expect(recovered.isDegradedFallback).toBe(false)
    expect(recovered.totalFlights).toBe(155)
  })
})
