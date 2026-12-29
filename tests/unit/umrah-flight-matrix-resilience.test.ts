import "../setup/hermetic-env"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { compactVendorPackagePayloadForStorage } from "@/lib/domain/vendor-sync-compact"

interface MockDbState {
  departures: unknown[]
  packages: unknown[]
  airlines: unknown[]
  cities: unknown[]
  hotels: unknown[]
  suppliers: unknown[]
  vendorSyncChunksRequested: number
  suppliersQueriesRequested: number
  vendorSyncMode: "ok" | "throw"
  suppliersMode: "ok" | "throw" | "throw_53300"
  syncRows: Array<{ publishedPackageId: string; payloadJson: unknown }>
}

const mockState: MockDbState = {
  departures: [],
  packages: [],
  airlines: [],
  cities: [],
  hotels: [],
  suppliers: [],
  vendorSyncChunksRequested: 0,
  suppliersQueriesRequested: 0,
  vendorSyncMode: "ok",
  suppliersMode: "ok",
  syncRows: [],
}

vi.mock("@/db", async () => {
  const mockedSchema =
    await vi.importActual<typeof import("@/db/schema")>("@/db/schema")

  const createSelectChain = (table: unknown) => {
    const resolveRows = (): unknown[] => {
      if (table === mockedSchema.groupDepartures) {
        return mockState.departures
      }
      if (table === mockedSchema.groupPackages) {
        return mockState.packages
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
      if (table === mockedSchema.vendorSyncItems) {
        mockState.vendorSyncChunksRequested += 1
        if (mockState.vendorSyncMode === "throw") {
          throw new Error("Simulated Neon WebSocket JSONB frame failure")
        }
        return mockState.syncRows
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

function makePackageRow(index: number) {
  const id = `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`
  const isLahore = index % 2 === 0
  return {
    id,
    slug: `umrah-group-${index}`,
    title: `Royal Ramadan 15-Day Umrah #${index}`,
    tier: "gold" as const,
    packageMode: "with_flight" as const,
    durationDays: 15,
    makkahNights: 8,
    madinahNights: 6,
    airlineId: AIRLINE_SV_ID,
    makkahHotelId: null,
    madinahHotelId: null,
    makkahHotelNameSnapshot: "Swissotel Makkah",
    makkahDistanceMeters: 150,
    makkahStars: 5,
    makkahIsShuttle: false,
    madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
    madinahDistanceMeters: 120,
    madinahStars: 5,
    madinahIsShuttle: false,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    quadPricePkr: 345_000,
    triplePricePkr: 385_000,
    doublePricePkr: 445_000,
    sharingPricePkr: 315_000,
    quintPricePkr: 330_000,
    childWithoutBedPricePkr: 210_000,
    infantPricePkr: 65_000,
    isFeatured: index <= 2,
    sortOrder: index,
    supplierId: SUPPLIER_ID,
    vendorExternalRef: `upk:fg:${index}`,
    netSharingPkr: 295_000,
    netQuintPkr: 310_000,
    netQuadPkr: 325_000,
    netTriplePkr: 365_000,
    netDoublePkr: 425_000,
    netChildWithoutBedPkr: 190_000,
    netInfantPkr: 55_000,
    markupMode: "fixed_pkr" as const,
    markupValue: 20_000,
    multiHotelOptions: [],
    cityIdForTest: isLahore ? CITY_LHE_ID : CITY_ISB_ID,
  }
}

describe("Umrah Flight-Matrix Neon Resilience, Chunked Sync & Slim Fallback", () => {
  beforeEach(() => {
    invalidateFlightMatrixCache()
    mockState.vendorSyncChunksRequested = 0
    mockState.suppliersQueriesRequested = 0
    mockState.vendorSyncMode = "ok"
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
    mockState.suppliers = [
      {
        id: SUPPLIER_ID,
        umrahMarkupMode: "fixed_pkr",
        umrahMarkupValue: 20_000,
      },
    ]

    const pkgs = Array.from({ length: 155 }, (_, idx) => makePackageRow(idx + 1))
    mockState.packages = pkgs
    mockState.departures = pkgs.map((p, idx) => ({
      id: `22222222-2222-4222-8222-${String(idx + 1).padStart(12, "0")}`,
      packageId: p.id,
      batchCode: `ART-RAM-${idx + 1}`,
      departureCityId: p.cityIdForTest,
      departureDate: "2027-01-15",
      returnDate: "2027-01-30",
      totalSeats: 40,
      bookedSeats: 8,
      status: "open" as const,
      quadPriceOverridePkr: null,
      triplePriceOverridePkr: null,
      doublePriceOverridePkr: null,
      sharingPriceOverridePkr: null,
      quintPriceOverridePkr: null,
      outboundFlightNumber: `SV-${700 + idx}`,
      returnFlightNumber: `SV-${800 + idx}`,
      flightScheduleSummary: "08:30 - 12:15",
      routingNote: null,
      baggageAllowance: "46 Kg",
    }))

    const compactPayload = compactVendorPackagePayloadForStorage({
      vendorExternalRef: "upk:fg:1",
      packageMode: "with_flight",
      title: "15 Days Gold Umrah",
      durationDays: 15,
      makkahNights: 8,
      madinahNights: 6,
      gatewayCode: "ISB",
      arrivalAirportCode: "JED",
      returnAirportCode: "MED",
      sectorSummary: "ISB-JED-MED-ISB",
      airlineName: "Saudia",
      airlineIataCode: "SV",
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      outboundFlight: {
        flightNumber: "SV-723",
        departureDate: "2027-01-15",
        departureTime: "09:15",
        arrivalTime: "13:10",
        baggage: "46 Kg",
        mealIncluded: true,
        isDirect: true,
      },
      returnFlight: {
        flightNumber: "SV-724",
        departureDate: "2027-01-30",
        departureTime: "18:00",
        arrivalTime: "00:45",
        baggage: "46 Kg",
      },
      makkahHotel: {
        name: "Pullman Zamzam Makkah",
        stars: 5,
        distanceMeters: 100,
        isShuttle: false,
        road: "Abraj Al Bait",
      },
      madinahHotel: {
        name: "Pullman Zamzam Madinah",
        stars: 5,
        distanceMeters: 150,
        isShuttle: false,
        road: "South Markaziyah",
      },
      trueNetPkr: {
        sharing: 300_000,
        quint: 315_000,
        quad: 330_000,
        triple: 370_000,
        double: 430_000,
        childWithoutBed: 195_000,
        infant: 55_000,
      },
      hotelOptions: [
        {
          optionRef: "opt-pullman",
          title: "Pullman Zamzam Makkah & Pullman Zamzam Madinah",
          makkahNights: 8,
          madinahNights: 6,
          makkahHotel: {
            name: "Pullman Zamzam Makkah",
            stars: 5,
            distanceMeters: 100,
            isShuttle: false,
            road: "Abraj Al Bait",
          },
          madinahHotel: {
            name: "Pullman Zamzam Madinah",
            stars: 5,
            distanceMeters: 150,
            isShuttle: false,
            road: "South Markaziyah",
          },
          trueNetPkr: {
            sharing: 300_000,
            quint: 315_000,
            quad: 330_000,
            triple: 370_000,
            double: 430_000,
            childWithoutBed: 195_000,
            infant: 55_000,
          },
        },
        {
          optionRef: "opt-shuttle",
          title: "Kiswah Towers & Emaar Taiba",
          makkahNights: 8,
          madinahNights: 6,
          makkahHotel: {
            name: "Kiswah Towers",
            stars: 3,
            distanceMeters: 1800,
            isShuttle: true,
            road: "Jarwal",
          },
          madinahHotel: {
            name: "Emaar Taiba",
            stars: 3,
            distanceMeters: 400,
            isShuttle: false,
            road: "North Markaziyah",
          },
          trueNetPkr: {
            sharing: 230_000,
            quint: 240_000,
            quad: 255_000,
            triple: 280_000,
            double: 310_000,
            childWithoutBed: 165_000,
            infant: 55_000,
          },
        },
      ],
    })

    mockState.syncRows = [
      {
        publishedPackageId: pkgs[0]!.id,
        payloadJson: compactPayload,
      },
    ]
  })

  it("fetches vendor_sync_items in bounded chunks, builds compact options, and supports unconstrained + hotel-filtered board queries", async () => {
    const board = await queryPublicUmrahFlightBoard()

    // 155 packages split into chunks of 150 => 2 chunk queries instead of 1 unbounded query
    expect(mockState.vendorSyncChunksRequested).toBe(2)
    expect(board.totalAllFlights).toBe(155)
    expect(board.totalFlights).toBe(155)
    expect(board.flights.length).toBe(20)
    expect(board.facets.departureCities.length).toBe(2)
    expect(board.facets.makkahRoads.map((r) => r.label)).toEqual(
      expect.arrayContaining(["Abraj Al Bait", "Jarwal"])
    )

    // Constrained hotel filter (road + roomType + cross-hotel search)
    const filtered = await queryPublicUmrahFlightBoard({
      makkahRoads: ["Abraj Al Bait"],
      roomType: "quad",
      hotelSearch: "abraj al bait pullman",
    })
    expect(filtered.totalFlights).toBe(1)
    expect(filtered.flights[0]?.lowestMatchingPkr).toBe(350_000)
    expect(filtered.flights[0]?.previewOption?.makkahHotelName).toBe(
      "Pullman Zamzam Makkah"
    )
    expect(filtered.flights[0]?.previewOption?.optionCode).toMatch(
      /^OPT-[0-9A-F]{8}$/
    )

    const jsonLdPackages = await queryPublicUmrahHubJsonLdPackages()
    expect(jsonLdPackages.length).toBe(100)
    // Zero extra DB chunk requests because it reads from the warm matrix index
    expect(mockState.vendorSyncChunksRequested).toBe(2)
  })

  it("degrades gracefully to group_packages lead hotel snapshots when vendor_sync_items chunks fail", async () => {
    mockState.vendorSyncMode = "throw"

    const board = await queryPublicUmrahFlightBoard()
    expect(board.totalFlights).toBe(155)
    expect(board.flights[0]?.previewOption?.makkahHotelName).toBe(
      "Swissotel Makkah"
    )
    expect(board.flights[0]?.lowestMatchingPkr).toBe(315_000)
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
    expect(mockState.vendorSyncChunksRequested).toBe(0)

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
