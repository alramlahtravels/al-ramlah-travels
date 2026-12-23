import "../setup/hermetic-env"
import { describe, expect, it } from "vitest"
import { buildNodePgPoolConfig, isAivenCloudUrl } from "@/db"
import {
  buildNeutralPackageBatchCode,
  buildNeutralTicketCode,
  buildNeutralTicketSlug,
  buildNeutralUmrahPackageSlug,
  sanitizeVendorFreeText,
  scrubLegacySyncedLocationNotes,
} from "@/lib/domain/vendor-sync"
import {
  ALL_PAKISTAN_GATEWAY_CITY_SLUGS,
  buildCorridorRouteSlug,
  parseCorridorRouteSlug,
  resolveAnyPakistanGatewayCity,
} from "@/lib/seo/slugs"
import {
  classifyUmrahDistanceBand,
  parseUmrahBoardSearchParams,
} from "@/lib/umrah/flight-matrix-engine"

describe("Full-Catalog Flight-Matrix Engine, Corridor Routing & Vendor Anonymization", () => {
  it("classifies Haramain walking distance bands and shuttle properties accurately", () => {
    expect(classifyUmrahDistanceBand(0, false)).toBe("up_to_300m")
    expect(classifyUmrahDistanceBand(300, false)).toBe("up_to_300m")
    expect(classifyUmrahDistanceBand(301, false)).toBe("300_to_600m")
    expect(classifyUmrahDistanceBand(600, false)).toBe("300_to_600m")
    expect(classifyUmrahDistanceBand(850, false)).toBe("600m_to_1km")
    expect(classifyUmrahDistanceBand(1500, false)).toBe("1_to_2km")
    expect(classifyUmrahDistanceBand(2400, false)).toBe("over_2km")
    expect(classifyUmrahDistanceBand(2500, false)).toBe("over_2km")
    expect(classifyUmrahDistanceBand(null, false)).toBe("unknown")
    expect(classifyUmrahDistanceBand(250, true)).toBe("shuttle")
    expect(classifyUmrahDistanceBand(null, true)).toBe("shuttle")
  })

  it("parses URL searchParams into normalized UmrahBoardFilterInput", () => {
    const parsed = parseUmrahBoardSearchParams({
      mode: "with_flight",
      roomType: "quad",
      city: "LHE,ISB",
      makkahBand: ["up_to_300m", "shuttle"],
      airline: "SV",
      arrival: "JED",
      duration: "20",
      sort: "price_asc",
      page: "2",
    })

    expect(parsed.packageMode).toBe("with_flight")
    expect(parsed.roomType).toBe("quad")
    expect(parsed.departureCities).toEqual(["LHE", "ISB"])
    expect(parsed.makkahDistanceBands).toEqual(["up_to_300m", "shuttle"])
    expect(parsed.airlines).toEqual(["SV"])
    expect(parsed.arrivalAirports).toEqual(["JED"])
    expect(parsed.durations).toEqual([20])
    expect(parsed.sort).toBe("price_asc")
    expect(parsed.page).toBe(2)
  })

  it("resolves all 10 Pakistan gateways and parses dynamic group-ticket corridor slugs", () => {
    expect(ALL_PAKISTAN_GATEWAY_CITY_SLUGS).toEqual([
      "lahore",
      "karachi",
      "islamabad",
      "multan",
      "sialkot",
      "faisalabad",
      "peshawar",
      "quetta",
      "dera-ghazi-khan",
      "rahim-yar-khan",
    ])

    expect(resolveAnyPakistanGatewayCity("from-multan")?.airportCode).toBe("MUX")
    expect(resolveAnyPakistanGatewayCity("SKT")?.slug).toBe("sialkot")
    expect(resolveAnyPakistanGatewayCity("faisalabad")?.airportCode).toBe("LYP")
    expect(resolveAnyPakistanGatewayCity("atlantis")).toBeNull()

    expect(buildCorridorRouteSlug("LHE", "JED")).toBe("lahore-to-jeddah")
    expect(buildCorridorRouteSlug("ISB", "RUH")).toBe("islamabad-to-riyadh")
    expect(buildCorridorRouteSlug("LHE", "DXB")).toBe("lahore-to-dubai")

    const lheJed = parseCorridorRouteSlug("lahore-to-jeddah")
    expect(lheJed?.originCode).toBe("LHE")
    expect(lheJed?.destCode).toBe("JED")
    expect(lheJed?.originCityName).toBe("Lahore")
    expect(lheJed?.destCityName).toBe("Jeddah")

    expect(parseCorridorRouteSlug("unknown-to-nowhere")).toBeNull()
    expect(parseCorridorRouteSlug("lahore-to-lahore")).toBeNull()
  })

  it("generates vendor-neutral public slugs/codes and scrubs legacy Synced via notes", () => {
    const pkgSlug = buildNeutralUmrahPackageSlug("sup-1", {
      vendorExternalRef: "saer:fg:991",
      packageMode: "with_flight",
      durationDays: 20,
      makkahNights: 10,
      madinahNights: 9,
      gatewayCode: "LHE",
      airlineIataCode: "SV",
      outboundFlight: {
        flightNumber: "SV-739",
        departureDate: "2026-12-04",
        departureTime: "04:00",
        arrivalTime: "08:00",
        baggage: "30 Kg",
        mealIncluded: true,
        isDirect: true,
      },
    })
    const batchCode = buildNeutralPackageBatchCode("sup-1", "saer:fg:991")
    const ticketCode = buildNeutralTicketCode("sup-2", "tfc:tkt:441")
    const ticketSlug = buildNeutralTicketSlug("sup-2", {
      vendorExternalRef: "tfc:tkt:441",
      originCode: "LHE",
      destinationCode: "JED",
      outboundFlightNumber: "SV-739",
      outboundDate: "2026-12-04",
    })

    for (const val of [pkgSlug, batchCode, ticketCode, ticketSlug]) {
      expect(val.toLowerCase()).not.toContain("saer")
      expect(val.toLowerCase()).not.toContain("upsky")
      expect(val.toLowerCase()).not.toContain("tfc")
    }
    expect(batchCode.startsWith("ART-UF-")).toBe(true)
    expect(ticketCode.startsWith("ART-TK-")).toBe(true)

    expect(
      scrubLegacySyncedLocationNotes("Synced via SAER.PK (Hijra Road)")
    ).toBe("Hijra Road")
    expect(scrubLegacySyncedLocationNotes("Synced via SAER.PK")).toBeNull()
    expect(
      scrubLegacySyncedLocationNotes("Synced via UpSky Group of Travels (Ajyad)")
    ).toBe("Ajyad")
    expect(scrubLegacySyncedLocationNotes("Ibrahim Khalil Road")).toBe(
      "Ibrahim Khalil Road"
    )
    expect(
      sanitizeVendorFreeText("20 Days SAER.PK Package via UpSky")
    ).not.toMatch(/saer|upsky/i)
  })

  it("configures Aiven PostgreSQL pools with stripped sslmode, TLS encryption, and constrained max connections", () => {
    const aivenSample =
      "postgres://testuser:testpass@pg-fixture.example.aivencloud.com:11487/defaultdb?sslmode=require"
    expect(isAivenCloudUrl(aivenSample)).toBe(true)

    const aivenCfg = buildNodePgPoolConfig(aivenSample)
    expect(aivenCfg.connectionString).not.toContain("sslmode=")
    expect(aivenCfg.ssl).toEqual({ rejectUnauthorized: false })
    expect(aivenCfg.max).toBe(2)
    expect(aivenCfg.idleTimeoutMillis).toBe(5_000)
    expect(aivenCfg.allowExitOnIdle).toBe(true)

    const localCfg = buildNodePgPoolConfig(
      "postgresql://postgres:postgres@127.0.0.1:54329/alramlah_audit"
    )
    expect(localCfg.ssl).toBeUndefined()
    expect(localCfg.max).toBe(10)
  })
})
