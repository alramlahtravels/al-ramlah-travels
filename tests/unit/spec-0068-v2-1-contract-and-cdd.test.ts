// covers: AC-6
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
  mapSyncStayLegToStayLeg,
  parseFlightSegmentsJsonb,
  parseStayLegsJsonb,
  parseVendorSyncRunWarningsJsonb,
} from "../../db/schema/jsonb-parsers"
import {
  CANONICAL_RUNNER_VENDOR_KEYS,
  CANONICAL_SYNC_VENDOR_ADAPTERS,
  CANONICAL_VENDOR_KEYS,
  RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP,
  VENDOR_BY_ADAPTER,
  VENDOR_BY_KEY,
  VENDOR_REGISTRY,
  hasResoldStagingScope,
} from "../../lib/domain/vendor-registry"
import {
  groupDepartureSchema,
  groupPackageSchema,
  groupTicketSchema,
  supplierSchema,
} from "../../lib/validations/catalog"
import {
  alRamlahVendorSyncPayloadV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  vendorSyncEnvelopeSchema,
  vendorSyncRunLogSchema,
} from "../../lib/validations/vendor-sync"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(__dirname, "../..")
const REPO_ROOT = path.resolve(WEB_ROOT, "..")

function buildMinimalPackage(overrides: Record<string, unknown> = {}) {
  return {
    vendorExternalRef: "sky:pkg:1001",
    flightGroupKey: "sky:flight:1001",
    upstreamSource: null,
    packageMode: "with_flight",
    title: "14 Days SkyPass Umrah from Lahore",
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
      flightNumber: "SV-739",
      departureDate: "2027-03-10",
      departureTime: "04:15",
      arrivalTime: "08:05",
      baggage: "46 KG",
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: "2027-03-23",
      departureTime: "14:20",
      arrivalTime: "21:10",
      baggage: "46 KG",
    },
    seatsAvailable: 18,
    makkahHotel: {
      name: "Al Kiswah Towers",
      stars: 4,
      distanceMeters: 750,
      isShuttle: true,
      road: "Ajyad",
    },
    madinahHotel: {
      name: "Saja Al Madinah",
      stars: 4,
      distanceMeters: 280,
      isShuttle: false,
      road: "Northern Markaziyah",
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
      childWithoutBed: 130_000,
      infant: 55_000,
    },
    ...overrides,
  }
}

function buildMinimalTicket(overrides: Record<string, unknown> = {}) {
  return {
    vendorExternalRef: "kpt:tkt:2001",
    upstreamSource: null,
    category: "umrah",
    isRoundTrip: true,
    originCode: "MUX",
    destinationCode: "JED",
    sector: "MUX-JED-MUX",
    airlineName: "Flydubai",
    airlineIataCode: "FZ",
    outboundFlightNumber: "FZ 392 / FZ 0827",
    outboundDate: "2027-04-01",
    outboundTime: "02:30",
    returnFlightNumber: "FZ 828 / FZ 391",
    returnDate: "2027-04-15",
    returnTime: "19:10",
    baggage: "30 KG",
    seatsAvailable: 12,
    trueNetPkr: {
      adult: 158_000,
      child: 145_000,
      infant: 42_000,
    },
    ...overrides,
  }
}

describe("Spec 0068 AC-6: Canonical v2/v2.1 Contract, 7-Vendor Registry, BUG-13 Defaults, CDD & Migration 0016 Safety", () => {
  it("exposes all 12 canonical vendors in VENDOR_REGISTRY with exact governance defaults and SAER portal hashes", () => {
    expect(VENDOR_REGISTRY).toHaveLength(12)
    expect(CANONICAL_VENDOR_KEYS).toEqual([
      "upsky",
      "travelnetwork",
      "rahimia",
      "skypass",
      "kpttravels",
      "jinnah",
      "alsaboor",
      "mct",
      "amaarshoaib",
      "alhaider",
      "saer",
      "tfctours",
    ])
    expect(CANONICAL_RUNNER_VENDOR_KEYS).toEqual([
      "upsky",
      "travelnetwork",
      "rahimia",
      "skypass",
      "kpt",
      "jinnah",
      "alsaboor",
      "mct",
      "amaarshoaib",
      "alhaider",
      "saer",
      "tfc",
    ])
    expect(CANONICAL_SYNC_VENDOR_ADAPTERS).toEqual([
      "upsky_mcp",
      "travelnetwork_mcp",
      "rahimia_mcp",
      "skypass_mcp",
      "kpt_mcp",
      "jinnah_mcp",
      "alsaboor_mcp",
      "mct_mcp",
      "amaarshoaib_mcp",
      "alhaider_mcp",
      "saer_mcp",
      "tfc_mcp",
    ])

    expect(VENDOR_BY_KEY.skypass).toMatchObject({
      runnerKey: "skypass",
      adapter: "skypass_mcp",
      codePrefix: "SKY",
      defaultPort: 8794,
      tokenHeader: "x-skypass-token",
      supplierTier: "direct",
      priorityRank: 16,
      defaultAutoPublishPackages: false,
      defaultAutoPublishTickets: true,
      defaultSeedIsActive: false,
    })

    expect(VENDOR_BY_KEY.kpttravels).toMatchObject({
      runnerKey: "kpt",
      adapter: "kpt_mcp",
      codePrefix: "KPT",
      defaultPort: 8793,
      tokenHeader: "x-kpt-token",
      supplierTier: "direct",
      priorityRank: 18,
      requiresPortal2fa: true,
      defaultSeedIsActive: false,
    })

    expect(VENDOR_BY_ADAPTER.saer_mcp).toMatchObject({
      supplierTier: "consolidator",
      priorityRank: 35,
      seatFulfillmentMode: "prepaid_unheld",
      resoldStagingScopes: ["group_ticket"],
    })
    expect(VENDOR_BY_ADAPTER.jinnah_mcp).toMatchObject({
      supplierTier: "direct",
      priorityRank: 20,
      defaultPriceBasis: "public_retail",
      supportsCommissionDeduction: true,
      commissionScope: "all_complete_packages",
      defaultCommissionDeductionPkr: 20_000,
      seatFulfillmentMode: "on_request",
      defaultUmrahMarkupPkr: 20_000,
      defaultTicketMarkupPkr: 4_000,
    })
    expect(VENDOR_BY_ADAPTER.tfc_mcp.resoldStagingScopes).toEqual([
      "umrah_package",
      "group_ticket",
    ])

    expect(hasResoldStagingScope("saer_mcp", "group_ticket")).toBe(true)
    expect(hasResoldStagingScope("saer_mcp", "umrah_package")).toBe(false)
    expect(hasResoldStagingScope("tfc_mcp", "umrah_package")).toBe(true)
    expect(hasResoldStagingScope("tfc_mcp", "group_ticket")).toBe(true)

    expect(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP).toMatchObject({
      upsky: "upsky_mcp",
      portal_6a47f347cb7e30814815e0c6: "upsky_mcp",
      ecrm: "rahimia_mcp",
      rahimia: "rahimia_mcp",
      skypass: "skypass_mcp",
      portal_6a47f3cfcb7e30814815e0c8: "skypass_mcp",
      kpt: "kpt_mcp",
      kpttravels: "kpt_mcp",
      jinnah: "jinnah_mcp",
    })
  })

  it("accepts dual al-ramlah-vendor-sync/v2 and v2.1 envelopes with full v2.1 metadata, segments, SAR catalog, and images.max(20)", () => {
    const v2Legacy = alRamlahVendorSyncPayloadV2Schema.safeParse({
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-12-23T08:00:00Z",
      packages: [buildMinimalPackage()],
      tickets: [buildMinimalTicket()],
    })
    expect(v2Legacy.success).toBe(true)

    const v2_1Full = alRamlahVendorSyncPayloadV2Schema.safeParse({
      schemaVersion: "al-ramlah-vendor-sync/v2.1",
      vendor: "kpttravels",
      exportedAtIso: "2026-12-23T08:00:00Z",
      authHealth: {
        authenticated: true,
        authMode: "totp_manual_24h",
        sessionExpiresAtIso: "2026-12-24T08:00:00Z",
        requiresOperatorLogin: false,
        cooldownActive: false,
        cooldownUntilIso: null,
        reason: null,
      },
      pricingModel: {
        priceBasis: "b2b_net",
        supportsCommissionDeduction: false,
        commissionAppliedPkr: 0,
        portalMarkupDetectedPkr: 5000,
        portalMarkupStrippedPkr: 5000,
        preDeductedDiscountPkr: 16_000,
      },
      fulfillmentPolicy: {
        supplierTier: "direct",
        seatFulfillmentMode: "held_allotment",
        holdTtlMinutes: 30,
        bankSettlementReady: true,
        warnings: ["Verify 24h trusted-device 2FA before issuing"],
      },
      discountCanary: {
        checked: true,
        checkedAtIso: "2026-12-23T08:00:00Z",
        discountGroupId: "grp-16k",
        expectedPackageDiscountPkr: 16_000,
        observedPackageDiscountPkr: 16_000,
        expectedTicketDiscountPkr: 4_000,
        observedTicketDiscountPkr: 4_000,
        observedRoePkrPerSar: 75.5,
        drifted: false,
        note: null,
      },
      churnedExternalIds: ["kpt:old-404-1"],
      failedIds: ["kpt:err-500-1"],
      quarantineWarnings: ["Skipped 1 malformed hotel option"],
      quarantinedItems: [
        {
          itemKind: "umrah_package",
          vendorExternalRef: "kpt:bad-1",
          reason: "QA placeholder hotel rejected",
        },
      ],
      packages: [
        buildMinimalPackage({
          citySequence: "madinah_makkah_madinah",
          isLandOnly: false,
          seatsPlus: true,
          seatsEstimated: false,
          hotelMealPlan: "breakfast",
          inFlightMealIncluded: null,
          roomOccupancyRules: {
            doubleMultiple: 2,
            tripleMultiple: 3,
            quadMultiple: 4,
            quintMultiple: 5,
          },
          upstreamRefs: { portalFlightId: "KPT-991", tariffId: "T-12" },
          giftedInclusions: ["Free Ziyarat"],
          stays: [
            {
              leg: 1,
              city: "madinah",
              hotelName: "Saja Al Madinah",
              vendorHotelRef: "KPT-MED-01",
              stars: 4,
              distanceMeters: 280,
              isShuttle: false,
              orSimilar: false,
              nights: 3,
              checkInDate: "2027-03-10",
              checkOutDate: "2027-03-13",
              mealPlan: "breakfast",
            },
            {
              leg: 2,
              city: "makkah",
              hotelName: "Al Kiswah Towers",
              vendorHotelRef: "KPT-MAK-02",
              stars: 4,
              distanceMeters: 750,
              isShuttle: true,
              orSimilar: true,
              nights: 7,
            },
            {
              leg: 3,
              city: "madinah",
              hotelName: "Saja Al Madinah",
              nights: 3,
            },
          ],
          outboundFlight: {
            flightNumber: "FZ 392 / FZ 0827",
            departureDate: "2027-03-10",
            departureTime: "04:15",
            arrivalTime: "10:05",
            arrivesNextDay: false,
            baggage: "30 KG",
            baggageKg: 30,
            mealIncluded: null,
            isDirect: false,
            stops: 1,
            viaAirportCode: "DXB",
            segments: [
              {
                leg: 1,
                carrierIata: "FZ",
                flightNumber: "FZ392",
                originCode: "MUX",
                destinationCode: "DXB",
                departureDate: "2027-03-10",
                departureTime: "04:15",
                arrivalDate: "2027-03-10",
                arrivalTime: "06:30",
                arrivesNextDay: false,
                equipment: "B738",
              },
              {
                leg: 2,
                carrierIata: "FZ",
                flightNumber: "FZ827",
                originCode: "DXB",
                destinationCode: "JED",
                departureDate: "2027-03-10",
                departureTime: "08:00",
                arrivalDate: "2027-03-10",
                arrivalTime: "10:05",
                arrivesNextDay: false,
                equipment: "B38M",
              },
            ],
          },
        }),
      ],
      tickets: [
        buildMinimalTicket({
          isDirect: false,
          stops: 1,
          viaAirportCode: "DXB",
          outboundArrivesNextDay: false,
          returnArrivesNextDay: true,
          outboundBaggageKg: 30,
          returnBaggageKg: 30,
          seatsPlus: true,
          adultOnly: false,
          allowsChildren: true,
          allowsInfants: false,
          infantPolicy: "not_allowed",
          upstreamRefs: { groupId: "KPT-G-8" },
        }),
      ],
      calculatorCatalog: {
        hotels: [
          {
            vendorHotelRef: "KPT-H-1",
            name: "Al Kiswah Towers",
            city: "makkah",
            stars: 4,
            distanceMeters: 750,
            isShuttle: true,
            images: Array.from(
              { length: 20 },
              (_, i) => `https://cdn.example.com/hotel-${i + 1}.jpg`
            ),
            currency: "SAR",
            roePkrPerSar: 75.25,
            validFrom: "2027-01-01",
            validUntil: "2027-05-01",
            mealPlan: "room_only",
            nightlyRatesSar: {
              sharing: 120,
              quad: 420,
              triple: 390,
              double: 340,
            },
          },
        ],
        visas: [
          {
            vendorVisaRef: "KPT-V-1",
            title: "Umrah E-Visa (SAR)",
            includesTransport: false,
            currency: "SAR",
            roePkrPerSar: 75.25,
            validFrom: "2027-01-01",
            validUntil: "2027-05-01",
            adultNetPkr: 0,
            adultNetSar: 510,
          },
        ],
        transports: [
          {
            vendorTransportRef: "KPT-TR-1",
            vehicle: "GMC Yukon",
            route: "JED -> Makkah -> Madinah -> JED",
            currency: "SAR",
            roePkrPerSar: 75.25,
            validFrom: "2027-01-01",
            validUntil: "2027-05-01",
            netPkr: 0,
            netSar: 1400,
          },
        ],
      },
      reconciliation: {
        activePackageRefs: ["sky:pkg:1001"],
        activeTicketRefs: ["kpt:tkt:2001"],
        scopeComplete: true,
        pagination: {
          page: 1,
          pageSize: 60,
          totalPages: 3,
          paginationReliable: true,
          total: 155,
        },
      },
    })
    expect(v2_1Full.success).toBe(true)

    // Rejects unknown schema version and images.length > 20
    expect(
      vendorSyncEnvelopeSchema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v3",
        vendor: "upsky",
        exportedAtIso: "2026-12-23T08:00:00Z",
      }).success
    ).toBe(false)

    expect(
      alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "skypass",
        exportedAtIso: "2026-12-23T08:00:00Z",
        calculatorCatalog: {
          hotels: [
            {
              vendorHotelRef: "SKY-H-TOO-MANY",
              name: "Too Many Photos Hotel",
              city: "makkah",
              stars: 5,
              distanceMeters: 200,
              isShuttle: false,
              images: Array.from(
                { length: 21 },
                (_, i) => `https://cdn.example.com/img-${i + 1}.jpg`
              ),
            },
          ],
        },
      }).success
    ).toBe(false)

    // Rejects SAR catalog entries with neither positive PKR nor positive SAR
    expect(
      alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "kpttravels",
        exportedAtIso: "2026-12-23T08:00:00Z",
        calculatorCatalog: {
          visas: [
            {
              vendorVisaRef: "V-ZERO",
              title: "Zero Visa",
              includesTransport: false,
              currency: "SAR",
              adultNetPkr: 0,
              adultNetSar: 0,
            },
          ],
        },
      }).success
    ).toBe(false)
  })

  it("maps stays[].hotelName -> StayLeg.name explicitly and parses v2.1 JSONB helpers cleanly", () => {
    const mapped = mapSyncStayLegToStayLeg({
      leg: 1,
      city: "makkah",
      hotelName: "Swissotel Makkah",
      vendorHotelRef: "SKY-MAK-01",
      stars: 5,
      distanceMeters: 120,
      isShuttle: false,
      orSimilar: false,
      nights: 7,
      mealPlan: "breakfast",
    })
    expect(mapped).toMatchObject({
      leg: 1,
      city: "makkah",
      name: "Swissotel Makkah",
      vendorHotelRef: "SKY-MAK-01",
      stars: 5,
      distanceMeters: 120,
      nights: 7,
      mealPlan: "breakfast",
    })

    const parsedLegs = parseStayLegsJsonb([
      { leg: 1, city: "madinah", hotelName: "Saja Al Madinah", nights: 4 },
      { leg: 2, city: "makkah", name: "Al Kiswah Towers", nights: 6 },
    ])
    expect(parsedLegs).toHaveLength(2)
    expect(parsedLegs[0]?.name).toBe("Saja Al Madinah")
    expect(parsedLegs[1]?.name).toBe("Al Kiswah Towers")

    const parsedSegments = parseFlightSegmentsJsonb({
      outbound: [
        {
          leg: 1,
          carrierIata: "fz",
          flightNumber: "FZ392",
          originCode: "mux",
          destinationCode: "dxb",
          departureDate: "2027-04-01",
        },
      ],
      return: [],
    })
    expect(parsedSegments?.outbound[0]).toMatchObject({
      carrierIata: "FZ",
      originCode: "MUX",
      destinationCode: "DXB",
    })

    expect(
      parseVendorSyncRunWarningsJsonb(["discount_canary: expected 16000 observed 0"])
    ).toEqual(["discount_canary: expected 16000 observed 0"])
  })

  it("enforces strict 3-letter IATA airport codes and preserves tri-state mealIncluded (true | false | null)", () => {
    // Reject invalid IATA airport codes on packages and tickets
    for (const badCode of ["LH", "LAHORE", "123", "LHE1"]) {
      expect(
        alRamlahVendorSyncPayloadV2Schema.safeParse({
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "upsky",
          exportedAtIso: "2026-12-23T08:00:00Z",
          packages: [buildMinimalPackage({ gatewayCode: badCode })],
        }).success,
        `gatewayCode="${badCode}" should fail`
      ).toBe(false)

      expect(
        alRamlahVendorSyncTicketV2Schema.safeParse(
          buildMinimalTicket({ originCode: badCode })
        ).success,
        `originCode="${badCode}" should fail`
      ).toBe(false)

      expect(
        alRamlahVendorSyncTicketV2Schema.safeParse(
          buildMinimalTicket({ viaAirportCode: badCode })
        ).success,
        `viaAirportCode="${badCode}" should fail`
      ).toBe(false)
    }

    // Tri-state mealIncluded: omitted -> null, explicit null -> null, true -> true, false -> false
    expect(
      alRamlahVendorSyncTicketV2Schema.parse(buildMinimalTicket()).mealIncluded
    ).toBeNull()
    expect(
      alRamlahVendorSyncTicketV2Schema.parse(
        buildMinimalTicket({ mealIncluded: null })
      ).mealIncluded
    ).toBeNull()
    expect(
      alRamlahVendorSyncTicketV2Schema.parse(
        buildMinimalTicket({ mealIncluded: true })
      ).mealIncluded
    ).toBe(true)
    expect(
      alRamlahVendorSyncTicketV2Schema.parse(
        buildMinimalTicket({ mealIncluded: false })
      ).mealIncluded
    ).toBe(false)

    // Catalog groupTicketSchema preserves tri-state mealIncluded (null default)
    const parsedCatalogTicket = groupTicketSchema.parse({
      ticketCode: "ART-TKT-01",
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineNameSnapshot: "Saudia",
      outboundFlightNumber: "SV739",
      outboundDate: "2027-03-10",
      returnDate: "2027-03-24",
      totalSeats: 20,
      adultPricePkr: 165_000,
    })
    expect(parsedCatalogTicket.mealIncluded).toBeNull()

    // Run log schema accepts all 7 vendors (both canonical and runner keys) plus failureKind & warningsJson
    for (const v of [
      "upsky",
      "rahimia",
      "skypass",
      "kpttravels",
      "kpt",
      "jinnah",
      "saer",
      "tfctours",
      "tfc",
    ]) {
      expect(
        vendorSyncRunLogSchema.safeParse({
          runId: `run-${v}`,
          vendor: v,
          triggerKind: "scheduled",
          phase: "phase1_fast",
          status: "failed",
          failureKind: "totp_required",
          warningsJson: ["2FA expired"],
        }).success
      ).toBe(true)
    }
  })

  it("BUG-13: removes legacy hardcoded catalog defaults (258299, 65000, '23-KG Outbound / 46-KG Return')", () => {
    const pkg = groupPackageSchema.parse({
      title: "14D Gold Umrah",
      slug: "14d-gold-umrah",
      tier: "gold",
      durationDays: 14,
      makkahNights: 7,
      madinahNights: 6,
      quadPricePkr: 250_000,
      triplePricePkr: 270_000,
      doublePricePkr: 300_000,
    })
    expect(pkg.sharingPricePkr).toBe(0)
    expect(pkg.infantPricePkr).toBe(0)
    expect(pkg.childWithoutBedPricePkr).toBe(0)

    const dep = groupDepartureSchema.parse({
      packageId: "11111111-1111-4111-8111-111111111111",
      batchCode: "ART-DEP-01",
      departureCityId: "22222222-2222-4222-8222-222222222222",
      departureDate: "2027-03-10",
      returnDate: "2027-03-24",
      totalSeats: 20,
    })
    expect(dep.baggageAllowance).toBeUndefined()

    const tkt = groupTicketSchema.parse({
      ticketCode: "ART-TKT-02",
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineNameSnapshot: "Saudia",
      outboundFlightNumber: "SV739",
      outboundDate: "2027-03-10",
      returnDate: "2027-03-24",
      totalSeats: 20,
      adultPricePkr: 165_000,
    })
    expect(tkt.baggageAllowance).toBeUndefined()

    expect(
      supplierSchema.safeParse({
        name: "SkyPass Travels",
        slug: "skypass",
        codePrefix: "SKY",
        vendorAdapter: "skypass_mcp",
      }).success
    ).toBe(true)
    expect(
      supplierSchema.safeParse({
        name: "KPT Travels",
        slug: "kpttravels",
        codePrefix: "KPT",
        vendorAdapter: "kpt_mcp",
      }).success
    ).toBe(true)
  })

  it("enforces web/.mcp.json trigger cmd /c npx parity and web/lib/vendor-sync-runner/{AGENTS,CLAUDE}.md", () => {
    const webMcp = JSON.parse(
      fs.readFileSync(path.join(WEB_ROOT, ".mcp.json"), "utf8")
    ) as {
      mcpServers?: {
        trigger?: { command?: string; args?: string[] }
      }
    }
    expect(webMcp.mcpServers?.trigger?.command).toBe("cmd")
    expect(webMcp.mcpServers?.trigger?.args?.slice(0, 2)).toEqual(["/c", "npx"])

    const rootMcpPath = path.join(REPO_ROOT, ".mcp.json")
    if (fs.existsSync(rootMcpPath)) {
      const rootMcp = JSON.parse(fs.readFileSync(rootMcpPath, "utf8")) as {
        mcpServers?: {
          trigger?: { command?: string; args?: string[] }
        }
      }
      expect(webMcp.mcpServers?.trigger).toEqual(rootMcp.mcpServers?.trigger)
    }

    const runnerAgentsPath = path.join(
      WEB_ROOT,
      "lib/vendor-sync-runner/AGENTS.md"
    )
    const runnerClaudePath = path.join(
      WEB_ROOT,
      "lib/vendor-sync-runner/CLAUDE.md"
    )
    expect(fs.existsSync(runnerAgentsPath)).toBe(true)
    expect(fs.existsSync(runnerClaudePath)).toBe(true)
    expect(fs.readFileSync(runnerClaudePath, "utf8")).toContain("@AGENTS.md")
  })

  it("verifies Migration 0016 static SQL safety, snapshot chaining, and zero SQLSTATE 55P04 DML hazards", () => {
    const sqlPath = path.join(
      WEB_ROOT,
      "drizzle/0016_multi_vendor_sync_foundation_and_resilience.sql"
    )
    const sqlText = fs.readFileSync(sqlPath, "utf8")
    const statements = sqlText
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean)

    // 1. Journal & snapshot prevId chain to 0015
    const journal = JSON.parse(
      fs.readFileSync(path.join(WEB_ROOT, "drizzle/meta/_journal.json"), "utf8")
    ) as { entries: Array<{ idx: number; tag: string }> }
    const snap0015 = JSON.parse(
      fs.readFileSync(
        path.join(WEB_ROOT, "drizzle/meta/0015_snapshot.json"),
        "utf8"
      )
    ) as { id: string }
    const snap0016 = JSON.parse(
      fs.readFileSync(
        path.join(WEB_ROOT, "drizzle/meta/0016_snapshot.json"),
        "utf8"
      )
    ) as { id: string; prevId: string }

    expect(journal.entries[16]).toMatchObject({
      idx: 16,
      tag: "0016_multi_vendor_sync_foundation_and_resilience",
    })
    expect(snap0015.id).toBe("10cd9aec-98b2-4a6c-a2e0-88b696b5b640")
    expect(snap0016.prevId).toBe(snap0015.id)

    // 2. Zero SQLSTATE 55P04 DML referencing newly added enum literals
    const nonAlterTypeStatements = statements.filter(
      (stmt) => !/^ALTER\s+TYPE\b/i.test(stmt)
    )
    for (const stmt of nonAlterTypeStatements) {
      expect(stmt).not.toMatch(/'skypass_mcp'|'kpt_mcp'/i)
    }

    // 3. Supplier backfill matches strictly by vendor_adapter (never by slug)
    const supplierUpdates = statements.filter((stmt) =>
      /^UPDATE\s+"suppliers"/i.test(stmt)
    )
    expect(supplierUpdates.length).toBeGreaterThanOrEqual(5)
    for (const stmt of supplierUpdates) {
      expect(stmt).not.toMatch(/WHERE\s+"slug"\s*=/i)
    }
    expect(sqlText).toContain(`WHERE "vendor_adapter"::text = 'upsky_mcp'`)
    expect(sqlText).toContain(`WHERE "vendor_adapter"::text = 'rahimia_mcp'`)
    expect(sqlText).toContain(`WHERE "vendor_adapter"::text = 'saer_mcp'`)
    expect(sqlText).toContain(`WHERE "vendor_adapter"::text = 'tfc_mcp'`)
    expect(sqlText).toContain(`WHERE "vendor_adapter"::text = 'jinnah_mcp'`)

    // 4. group_departures flight numbers remain text (not narrowed), group_tickets widened to varchar(64)
    expect(sqlText).not.toMatch(
      /ALTER\s+TABLE\s+"group_departures"\s+ALTER\s+COLUMN\s+"(?:outbound|return)_flight_number"/i
    )
    expect(sqlText).toContain(
      `ALTER TABLE "group_tickets" ALTER COLUMN "outbound_flight_number" SET DATA TYPE varchar(64)`
    )
    expect(sqlText).toContain(
      `ALTER TABLE "group_tickets" ALTER COLUMN "return_flight_number" SET DATA TYPE varchar(64)`
    )
    expect(sqlText).toContain(
      `ALTER TABLE "group_tickets" ALTER COLUMN "meal_included" DROP NOT NULL`
    )
    expect(sqlText).toContain(
      `ALTER TABLE "group_tickets" ALTER COLUMN "meal_included" DROP DEFAULT`
    )

    // 5. vendor_sync_items.payload_json nullable & vendor_catalog_rates.is_active + SAR
    expect(sqlText).toContain(
      `ALTER TABLE "vendor_sync_items" ALTER COLUMN "payload_json" DROP NOT NULL`
    )
    expect(sqlText).toContain(
      `ALTER TABLE "vendor_catalog_rates" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL`
    )
    expect(sqlText).toContain(
      `ALTER TABLE "vendor_catalog_rates" ADD COLUMN "currency" varchar(8) DEFAULT 'PKR' NOT NULL`
    )

    // 6. Supplier-scoped hotel_aliases unique indexes
    expect(sqlText).toContain(
      `CREATE UNIQUE INDEX "uq_hotel_aliases_global_city_normalized" ON "hotel_aliases"`
    )
    expect(sqlText).toContain(
      `CREATE UNIQUE INDEX "uq_hotel_aliases_supplier_city_normalized" ON "hotel_aliases"`
    )
    expect(sqlText).toContain(
      `CREATE UNIQUE INDEX "uq_hotel_aliases_supplier_vendor_ref" ON "hotel_aliases" USING btree ("supplier_id","city","vendor_hotel_ref")`
    )

    // 7. Fairmont 0m constraint on hotels.distance_meters is NOT broken or tightened
    expect(sqlText).not.toMatch(
      /ALTER\s+TABLE\s+"hotels"\s+ADD\s+CONSTRAINT[^\n]*distance_meters/i
    )
  })
})
