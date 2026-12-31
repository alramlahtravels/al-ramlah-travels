// covers: AC-2, AC-3, AC-4, AC-5
import "../setup/hermetic-env"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import { ingestVendorSyncPayloadTx } from "@/lib/domain/vendor-sync"
import {
  vendorSyncEnvelopeSchema,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
} from "@/lib/validations/vendor-sync"
import {
  classifyVendorError,
  createMcpTransport,
  executeVendorSyncCommand,
  invokeMcpEndpoint,
  loadDeepCache,
  loadOrInitConfig,
  loadOrInitState,
  parseVendorSyncCliArgs,
  resolveVendorMcpConfigs,
  resolveVendorSyncPaths,
  saveConfig,
  saveDeepCache,
  saveState,
  unwrapExportPayload,
  type SaerExportPayload,
  type VendorMcpTransport,
} from "@/lib/vendor-sync-runner"

const TEST_SYNC_TOKEN = "audit_spec0070_0072_wave2_parity_token_0123456789"
const createdDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  createdDirs.push(dir)
  return dir
}

afterEach(() => {
  while (createdDirs.length > 0) {
    const dir = createdDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
  vi.restoreAllMocks()
})

function makeChainableResult<T>(rows: T[]) {
  const chain = {
    where: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    orderBy: () => chain,
    limit: async (n: number) => rows.slice(0, n),
    then: (resolve: (v: T[]) => void) => resolve(rows),
  }
  return chain
}

function makeSupplierRow(
  overrides: Partial<typeof schema.suppliers.$inferSelect> & {
    id: string
    name: string
    slug: string
    codePrefix: string
    vendorAdapter: typeof schema.suppliers.$inferSelect.vendorAdapter
  }
): typeof schema.suppliers.$inferSelect {
  const now = new Date("2026-12-23T08:00:00Z")
  return {
    contactName: null,
    contactPhone: null,
    contactEmail: null,
    supplierTier: "direct",
    priorityRank: 18,
    seatFulfillmentMode: "held_allotment",
    holdTtlMinutes: null,
    umrahMarkupMode: "fixed_pkr",
    umrahMarkupValue: 20_000,
    ticketMarkupMode: "fixed_pkr",
    ticketMarkupValue: 4_000,
    cwbMarkupMode: null,
    cwbMarkupValue: null,
    infantMarkupMode: null,
    infantMarkupValue: null,
    commissionDeductionPkr: 0,
    autoPublishPackages: true,
    autoPublishTickets: true,
    autoUpdatePublishedOnSync: true,
    isActive: true,
    notes: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function makeSaerFlightPkg(
  flightId: string,
  departureDate: string,
  hotelCount = 3
): AlRamlahVendorSyncPackageV2 {
  const flightGroupKey = `saer:flight:${flightId}`
  const options = Array.from({ length: hotelCount }, (_, i) => ({
    optionRef: `saer:${flightId}#${i}`,
    title: `14D SAER Option ${i + 1}`,
    makkahNights: 7,
    madinahNights: 6,
    makkahHotel: {
      name: `Al Kiswah Tower ${i + 1}`,
      stars: 4,
      distanceMeters: 650,
      isShuttle: false,
      road: "Ajyad",
      orSimilar: true,
    },
    madinahHotel: {
      name: `Saja Al Madinah ${i + 1}`,
      stars: 4,
      distanceMeters: 250,
      isShuttle: false,
      road: "Markazia",
    },
    trueNetPkr: {
      sharing: null,
      quint: 231_500 + i * 500,
      quad: 239_000 + i * 500,
      triple: 249_100 + i * 500,
      double: 268_400 + i * 500,
      childWithoutBed: 243_025,
      infant: 72_230,
    },
  }))

  return {
    vendorExternalRef: flightGroupKey,
    flightGroupKey,
    upstreamSource: "portal_6a47f347cb7e30814815e0c6",
    packageMode: "with_flight",
    citySequence: "makkah_madinah_makkah",
    title: `14D Umrah (${flightId})`,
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
      flightNumber: "SV 739",
      departureDate,
      departureTime: "04:00",
      arrivalTime: "08:00",
      baggage: "46 KG",
      baggageKg: 46,
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV 738",
      departureDate: "2027-04-23",
      departureTime: "14:00",
      arrivalTime: "21:00",
      baggage: "46 KG",
      baggageKg: 46,
    },
    seatsAvailable: 14,
    makkahHotel: options[0]!.makkahHotel,
    madinahHotel: options[0]!.madinahHotel,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    giftedInclusions: [],
    trueNetPkr: options[0]!.trueNetPkr,
    hotelOptions: options,
  }
}

function buildSaerLandOnlyEnvelope(): SaerExportPayload {
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2.1",
    vendor: "saer",
    exportedAtIso: "2026-12-23T08:02:00.000Z",
    packages: [
      {
        vendorExternalRef: "saer:land:jed-jed-7m-7md",
        flightGroupKey: "saer:land:jed-jed-7m-7md",
        upstreamSource: "saer-without-flight",
        packageMode: "land_only",
        isLandOnly: true,
        citySequence: "makkah_madinah",
        title: "14N Land-Only Umrah (SAER)",
        durationDays: 15,
        makkahNights: 7,
        madinahNights: 7,
        gatewayCode: "OWN",
        arrivalAirportCode: "JED",
        returnAirportCode: "JED",
        sectorSummary: "OWN-JED-OWN",
        airlineName: "Own Flight",
        airlineIataCode: null,
        outboundFlight: null,
        returnFlight: null,
        seatsAvailable: 20,
        makkahHotel: {
          name: "Sawad & Afkar",
          stars: 3,
          distanceMeters: null,
          isShuttle: true,
          road: "Ibrahim Al Khalil",
        },
        madinahHotel: {
          name: "Ajiyal Taiba",
          stars: 3,
          distanceMeters: 450,
          isShuttle: false,
          road: "Markazia",
        },
        stays: [
          {
            leg: 1,
            city: "makkah",
            hotelName: "Sawad & Afkar",
            nights: 7,
            checkInDate: "2027-01-13",
            checkOutDate: "2027-01-20",
          },
          {
            leg: 2,
            city: "madinah",
            hotelName: "Ajiyal Taiba",
            nights: 7,
            checkInDate: "2027-01-20",
            checkOutDate: "2027-01-27",
          },
        ],
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        trueNetPkr: {
          sharing: 84_500,
          quint: null,
          quad: 96_000,
          triple: 108_000,
          double: 129_000,
          childWithoutBed: 69_025,
          infant: 42_230,
        },
      },
    ],
    tickets: [],
    ticketsComplete: true,
  }
}

function buildSaerHotelStaysEnvelope(): SaerExportPayload {
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2.1",
    vendor: "saer",
    exportedAtIso: "2026-12-23T08:03:00.000Z",
    packages: [],
    tickets: [],
    hotelTariffHash: "sha256:saer-hotel-stays-v21-abc123",
    calculatorCatalog: {
      hotels: [
        {
          vendorHotelRef: "saer-hotel:9f8e7d6c5b4a",
          city: "makkah",
          name: "Sawad & Afkar",
          stars: 3,
          distanceMeters: null,
          isShuttle: true,
          road: "Ibrahim Al Khalil",
          currency: "SAR",
          roePkrPerSar: 75.5,
          nightlyRatesSar: {
            sharing: 80,
            quad: 100,
            triple: 150,
            double: 200,
            room: 400,
          },
          sharingNetNightlyPkr: 6_040,
          privateRoomNetNightlyPkr: 30_200,
        },
      ],
    },
    ticketsComplete: true,
  }
}

function buildKptPhase1Envelope(): AlRamlahVendorSyncPayloadV2 {
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2.1",
    vendor: "kpttravels",
    exportedAtIso: "2026-12-23T08:00:00.000Z",
    authHealth: {
      authenticated: true,
      authMode: "totp_seed",
      sessionExpiresAtIso: "2026-12-24T08:00:00.000Z",
      requiresOperatorLogin: false,
      cooldownActive: false,
      cooldownUntilIso: null,
      reason: null,
    },
    pricingModel: {
      priceBasis: "b2b_net",
      supportsCommissionDeduction: false,
      commissionAppliedPkr: 0,
      portalMarkupDetectedPkr: null,
      portalMarkupStrippedPkr: null,
      preDeductedDiscountPkr: 0,
    },
    fulfillmentPolicy: {
      supplierTier: "direct",
      seatFulfillmentMode: "held_allotment",
      holdTtlMinutes: null,
      bankSettlementReady: true,
      warnings: [],
    },
    discountCanary: {
      checked: true,
      checkedAtIso: "2026-12-23T08:00:00.000Z",
      discountGroupId: null,
      expectedPackageDiscountPkr: null,
      observedPackageDiscountPkr: null,
      expectedTicketDiscountPkr: null,
      observedTicketDiscountPkr: null,
      observedRoePkrPerSar: 75,
      drifted: false,
      note: "df_roe=75 verified",
    },
    packages: [
      {
        vendorExternalRef: "kpt-pkg-916",
        flightGroupKey: "kpt-pkg-916",
        upstreamSource: "kpt-direct",
        packageMode: "with_flight",
        citySequence: "madinah_makkah_madinah",
        title: "28 Nights PIA Multan-Madinah Direct Umrah (KPT)",
        durationDays: 29,
        makkahNights: 20,
        madinahNights: 8,
        gatewayCode: "MUX",
        arrivalAirportCode: "MED",
        returnAirportCode: "MED",
        sectorSummary: "MUX-MED-MUX",
        airlineName: "Pakistan International Airlines",
        airlineIataCode: "PK",
        outboundFlight: {
          flightNumber: "PK715",
          departureDate: "2027-01-02",
          departureTime: "03:00",
          arrivalTime: "07:00",
          arrivesNextDay: false,
          baggage: "40 KG",
          baggageKg: 40,
          mealIncluded: true,
          isDirect: true,
        },
        returnFlight: {
          flightNumber: "PK716",
          departureDate: "2027-01-30",
          departureTime: "10:00",
          arrivalTime: "16:30",
          arrivesNextDay: false,
          baggage: "40 KG",
          baggageKg: 40,
        },
        seatsAvailable: 8,
        makkahHotel: {
          name: "Najma Khaleej",
          stars: 3,
          distanceMeters: 950,
          isShuttle: true,
          road: "Azizia",
        },
        madinahHotel: {
          name: "Rehab Al Madain",
          stars: 3,
          distanceMeters: 500,
          isShuttle: false,
          road: "Markazia",
        },
        stays: [
          {
            leg: 1,
            city: "madinah",
            hotelName: "Rehab Al Madain",
            nights: 4,
            checkInDate: "2027-01-02",
            checkOutDate: "2027-01-06",
          },
          {
            leg: 2,
            city: "makkah",
            hotelName: "Najma Khaleej",
            nights: 20,
            checkInDate: "2027-01-06",
            checkOutDate: "2027-01-26",
          },
          {
            leg: 3,
            city: "madinah",
            hotelName: "Rehab Al Madain",
            nights: 4,
            checkInDate: "2027-01-26",
            checkOutDate: "2027-01-30",
          },
        ],
        roomOccupancyRules: {
          doubleMultiple: 2,
          tripleMultiple: 3,
          quadMultiple: 4,
          quintMultiple: 1,
        },
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: false,
        giftedInclusions: [],
        trueNetPkr: {
          sharing: 271_150,
          quint: null,
          quad: null,
          triple: null,
          double: null,
          childWithoutBed: null,
          infant: 66_000,
        },
      },
    ],
    tickets: [
      {
        vendorExternalRef: "kpt-tix-916",
        upstreamSource: "kpt-direct",
        category: "umrah",
        isRoundTrip: true,
        originCode: "MUX",
        destinationCode: "MED",
        sector: "MUX-MED-MUX",
        airlineName: "Pakistan International Airlines",
        airlineIataCode: "PK",
        outboundFlightNumber: "PK715",
        outboundDate: "2027-01-02",
        outboundTime: "03:00",
        returnFlightNumber: "PK716",
        returnDate: "2027-01-30",
        returnTime: "10:00",
        baggage: "40 KG",
        mealIncluded: true,
        seatsAvailable: 8,
        allowsChildren: true,
        allowsInfants: true,
        infantPolicy: "priced",
        trueNetPkr: {
          adult: 175_000,
          child: 160_000,
          infant: 30_000,
        },
      },
    ],
    reconciliation: {
      activePackageRefs: ["kpt-pkg-916"],
      activeTicketRefs: ["kpt-tix-916"],
      scopeComplete: true,
      reconcileWithFlight: true,
      reconcileLandOnly: false,
      reconcileTickets: true,
    },
  }
}

function buildKptPhase2CatalogEnvelope(): AlRamlahVendorSyncPayloadV2 {
  return {
    schemaVersion: "al-ramlah-vendor-sync/v2.1",
    vendor: "kpttravels",
    exportedAtIso: "2026-12-23T08:01:00.000Z",
    packages: [],
    tickets: [],
    calculatorCatalog: {
      hotels: [
        {
          vendorHotelRef: "kpt-hotel:makkah:149",
          city: "makkah",
          name: "Najma Khaleej",
          stars: 3,
          distanceMeters: 950,
          isShuttle: true,
          road: "Azizia",
          currency: "SAR",
          roePkrPerSar: 75,
          validFrom: "2026-07-02",
          validUntil: "2027-02-03",
          nightlyRatesSar: {
            sharing: 35,
            double: 175,
            triple: 175,
            quad: 175,
            quint: 175,
            room: 175,
          },
          sharingNetNightlyPkr: 2_625,
          privateRoomNetNightlyPkr: 13_125,
        },
      ],
      visas: [
        {
          vendorVisaRef: "kpt-visa:with-transport",
          title: "Umrah Visa With Transport",
          currency: "SAR",
          roePkrPerSar: 75,
          adultNetSar: 850,
          childNetSar: 850,
          infantNetSar: 850,
          adultNetPkr: 63_750,
          childNetPkr: 63_750,
          infantNetPkr: 63_750,
          includesTransport: true,
        },
      ],
      transports: [
        {
          vendorTransportRef: "kpt-tr:staria:jed-mak",
          route: "JED-MAK",
          vehicle: "Staria",
          currency: "SAR",
          roePkrPerSar: 75,
          netSar: 340,
          netPkr: 25_500,
        },
      ],
    },
  }
}

describe("Specs 0070 & 0072 Wave 2: Pure HTTP SAER, Structured 502/Deferred Guards & KPT SAR/MAD-MAK-MAD Parity", () => {
  it("flips SAER to pure HTTP (usesCdp: false), preserves structured 502 TRANSIENT_RELOAD & totp_required, and updates loginHints", async () => {
    const homeDir = makeTempDir("alramlah-saer-http-")
    const cfgs = resolveVendorMcpConfigs({ homeDir })

    // Spec 0081 (D-12): All vendor MCP coordinators run 100% Zero-Chrome Pure-HTTP (usesCdp: false).
    expect(cfgs.saer.usesCdp).toBe(false)
    expect(cfgs.skypass.usesCdp).toBe(false)
    expect(cfgs.kpt.usesCdp).toBe(false)
    expect(cfgs.rahimia.usesCdp).toBe(false)
    expect(cfgs.jinnah.usesCdp).toBe(false)
    expect(cfgs.upsky.usesCdp).toBe(false)
    expect(cfgs.tfc.usesCdp).toBe(false)

    expect(cfgs.saer.loginHint).toContain("SAER_EMAIL")
    expect(cfgs.kpt.loginHint).toContain("KPT_TOTP_SECRET")

    // Scheduled run with offline SAER coordinator does NOT trip COORDINATOR_OFFLINE_CDP_BLOCKED
    const saerLoaderSpy = vi.fn(async () => ({
      exportSummary: async () => ({
        payload: {
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "saer",
          exportedAtIso: "2026-12-23T08:00:00.000Z",
          packages: [],
          tickets: [],
        },
      }),
    }))
    const localResult = await invokeMcpEndpoint(
      cfgs.saer,
      "exportSummary",
      {},
      {
        isScheduledRun: true,
        fetchImpl: async () => {
          throw Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:8789"), {
            code: "ECONNREFUSED",
          })
        },
        localCoreLoader: saerLoaderSpy,
      }
    )
    expect(saerLoaderSpy).toHaveBeenCalledTimes(1)
    expect(localResult).toBeDefined()

    // Structured 502 TRANSIENT_RELOAD from saer-mcp coordinator preserves deferredUntilIso even outside local :59..:03 window
    fs.mkdirSync(cfgs.saer.mcpHomeDir, { recursive: true })
    fs.writeFileSync(cfgs.saer.tokenFile, "saer-http-token-123456", "utf8")
    const serverDeferredIso = "2026-12-23T07:34:00.000Z"
    let caught502: unknown = null
    try {
      await invokeMcpEndpoint(
        cfgs.saer,
        "exportSummary",
        {},
        {
          fetchImpl: async (url) => {
            if (String(url).endsWith("/api/health")) {
              return new Response(JSON.stringify({ name: "saer-mcp" }), {
                status: 200,
              })
            }
            return new Response(
              JSON.stringify({
                error: "SAER Uvicorn reload in progress",
                code: "TRANSIENT_RELOAD",
                failureKind: "transient_reload",
                httpStatus: 502,
                deferredUntilIso: serverDeferredIso,
              }),
              { status: 502, headers: { "Content-Type": "application/json" } }
            )
          },
        }
      )
    } catch (err) {
      caught502 = err
    }
    const classified502 = classifyVendorError(caught502, {
      vendor: "saer",
      nowMs: Date.parse("2026-12-23T07:30:00.000Z"), // 12:30 PKT (outside :59..:03!)
    })
    expect(classified502.failureKind).toBe("transient_reload")
    expect(classified502.status).toBe("partial")
    expect(classified502.shouldSetCooldown).toBe(false)
    expect(classified502.deferredUntilIso).toBe(serverDeferredIso)

    // Structured 429 COOLDOWN_ACTIVE with failureKind: "totp_required" classifies directly as totp_required
    let caughtTotp: unknown = null
    try {
      await invokeMcpEndpoint(
        cfgs.saer,
        "exportSummary",
        {},
        {
          fetchImpl: async (url) => {
            if (String(url).endsWith("/api/health")) {
              return new Response(JSON.stringify({ name: "saer-mcp" }), {
                status: 200,
              })
            }
            return new Response(
              JSON.stringify({
                error: "Portal verification paused",
                code: "COOLDOWN_ACTIVE",
                failureKind: "totp_required",
                httpStatus: 429,
                cooldownUntilIso: "2026-12-23T08:30:00.000Z",
                reason: "Operator login paused",
              }),
              { status: 429, headers: { "Content-Type": "application/json" } }
            )
          },
        }
      )
    } catch (err) {
      caughtTotp = err
    }
    const classifiedTotp = classifyVendorError(caughtTotp, {
      vendor: "saer",
      nowMs: Date.parse("2026-12-23T07:30:00.000Z"),
    })
    expect(classifiedTotp.failureKind).toBe("totp_required")
    expect(classifiedTotp.shouldSetCooldown).toBe(true)
  })

  it("wires SAER split RPCs (<= 10 deep cap, 12h land_only & hotel_stays TTL), retains deferredFlightIds without eviction, and forwards v2.1 metadata", async () => {
    const homeDir = makeTempDir("alramlah-saer-split-")
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })

    // 1. Verify createMcpTransport routes SAER to dedicated split RPC paths and caps flightIds <= 10 with overflowDeferred
    const cfgs = resolveVendorMcpConfigs({ homeDir })
    fs.mkdirSync(cfgs.saer.mcpHomeDir, { recursive: true })
    fs.writeFileSync(cfgs.saer.tokenFile, "saer-split-token-123456", "utf8")
    const transportRpcCalls: Array<{
      pathname: string
      body: Record<string, unknown>
    }> = []

    const realSaerTransport = createMcpTransport({
      homeDir,
      fetchImpl: async (url, init) => {
        const parsedUrl = new URL(String(url))
        if (parsedUrl.pathname === "/api/health") {
          return new Response(JSON.stringify({ name: "saer-mcp" }), {
            status: 200,
          })
        }
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >
        transportRpcCalls.push({ pathname: parsedUrl.pathname, body })
        if (parsedUrl.pathname === "/api/exportDeepFlights") {
          return new Response(
            JSON.stringify({
              deferredFlightIds: ["FLT-09", "FLT-10"],
              payload: {
                schemaVersion: "al-ramlah-vendor-sync/v2.1",
                vendor: "saer",
                exportedAtIso: "2026-12-23T08:00:00.000Z",
                packages: [makeSaerFlightPkg("FLT-01", "2027-04-10", 6)],
                tickets: [],
              },
            }),
            { status: 200 }
          )
        }
        return new Response(
          JSON.stringify({
            hotelTariffHash: "sha256:saer-hotel-stays-v21-abc123",
            payload: buildSaerHotelStaysEnvelope(),
          }),
          { status: 200 }
        )
      },
    })

    const twelveIds = Array.from(
      { length: 12 },
      (_, idx) => `FLT-${String(idx + 1).padStart(2, "0")}`
    )
    const deepRes = await realSaerTransport.fetchSaerDeepFlights(
      twelveIds,
      "2026-12-23"
    )
    expect(transportRpcCalls[0]?.pathname).toBe("/api/exportDeepFlights")
    expect(
      (transportRpcCalls[0]?.body.flightIds as string[]).length
    ).toBe(10)
    expect(transportRpcCalls[0]?.body.maxFlightsToExpand).toBe(10)
    // Combined deferredFlightIds includes both server-deferred (09, 10) AND client-overflow (11, 12)
    expect(deepRes.deferredFlightIds).toEqual([
      "FLT-09",
      "FLT-10",
      "FLT-11",
      "FLT-12",
    ])

    const staysRes = await realSaerTransport.fetchSaerHotelStays!("2026-12-23")
    expect(transportRpcCalls[1]?.pathname).toBe("/api/exportHotelStays")
    expect(staysRes.hotelTariffHash).toBe("sha256:saer-hotel-stays-v21-abc123")

    // 2. Orchestrator SAER cycle: deferredFlightIds MUST NOT be evicted from deepCache or saerQueue,
    //    and 12h land_only + hotel_stays run on cycle 1 and skip while fresh on cycle 2!
    const pkg1 = makeSaerFlightPkg("FLT-KEEP-1", "2027-04-10", 3)
    const pkg2 = makeSaerFlightPkg("FLT-DEFER-2", "2027-04-11", 3)
    const preSeedState = loadOrInitState(paths).state
    saveDeepCache(paths, {
      "FLT-DEFER-2": {
        flightId: "FLT-DEFER-2",
        departureDate: "2027-04-11",
        hydratedAtIso: "2026-12-20T08:00:00.000Z", // stale -> selected for refresh
        pkg: makeSaerFlightPkg("FLT-DEFER-2", "2027-04-11", 8),
      },
    })
    saveState(paths, preSeedState)

    let landCalls = 0
    let hotelStaysCalls = 0
    const summaryCanaryFlags: Array<boolean | undefined> = []
    const postedBodies: Array<Record<string, unknown>> = []

    const mockTransport: VendorMcpTransport = {
      ...realSaerTransport,
      fetchSaerSummary: async (_todayPkt, _callOpts, summaryOpts) => {
        summaryCanaryFlags.push(summaryOpts?.includeDiscountCanary)
        return {
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: "saer",
          exportedAtIso: "2026-12-23T08:00:00.000Z",
          authHealth: {
            authenticated: true,
            authMode: "bearer_jwt",
            sessionExpiresAtIso: "2026-12-23T16:00:00.000Z",
            requiresOperatorLogin: false,
            cooldownActive: false,
            cooldownUntilIso: null,
            reason: null,
          },
          pricingModel: {
            priceBasis: "b2b_net",
            supportsCommissionDeduction: false,
            commissionAppliedPkr: 0,
            portalMarkupDetectedPkr: 0,
            portalMarkupStrippedPkr: 0,
            preDeductedDiscountPkr: 16_000,
          },
          fulfillmentPolicy: {
            supplierTier: "consolidator",
            seatFulfillmentMode: "prepaid_unheld",
            holdTtlMinutes: 60,
            bankSettlementReady: true,
            warnings: ["SAER seats are prepaid_unheld until manual confirmation."],
          },
          discountCanary: {
            checked: summaryOpts?.includeDiscountCanary !== false,
            checkedAtIso: "2026-12-23T08:00:00.000Z",
            discountGroupId: "6b26e22d5fda651e281e9a1f",
            expectedPackageDiscountPkr: 16_000,
            observedPackageDiscountPkr: 16_000,
            expectedTicketDiscountPkr: 0,
            observedTicketDiscountPkr: 0,
            observedRoePkrPerSar: 75.5,
            drifted: false,
            note: null,
          },
          packages: [pkg1, pkg2],
          tickets: [],
          ticketsComplete: true,
        }
      },
      fetchSaerDeepFlights: async () => ({
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "saer",
        exportedAtIso: "2026-12-23T08:01:00.000Z",
        packages: [makeSaerFlightPkg("FLT-KEEP-1", "2027-04-10", 6)],
        tickets: [],
        expandedFlightIds: ["FLT-KEEP-1"],
        deferredFlightIds: ["saer:flight:FLT-DEFER-2"],
        failedFlightIds: [],
        ticketsComplete: true,
      }),
      fetchSaerLandPackages: async () => {
        landCalls += 1
        return buildSaerLandOnlyEnvelope()
      },
      fetchSaerHotelStays: async () => {
        hotelStaysCalls += 1
        return buildSaerHotelStaysEnvelope()
      },
    }

    const t0 = Date.parse("2026-12-23T07:30:00.000Z") // 12:30 PKT
    const run1 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport: mockTransport,
        fetchImpl: async (_url, init) => {
          postedBodies.push(
            JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
          )
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => t0,
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )

    expect(run1.ok).toBe(true)
    expect(run1.outcomes.saer?.status).toBe("synced")
    expect(landCalls).toBe(1)
    expect(hotelStaysCalls).toBe(1)
    expect(summaryCanaryFlags[0]).toBe(true)

    // CRITICAL: FLT-DEFER-2 was NOT evicted from deepCache or saerQueue!
    const deepAfter1 = loadDeepCache(paths)
    const stateAfter1 = loadOrInitState(paths).state
    expect(deepAfter1["FLT-DEFER-2"]).toBeDefined()
    expect(deepAfter1["FLT-DEFER-2"]?.pkg.hotelOptions).toHaveLength(8)
    expect(stateAfter1.saerQueue.flights["FLT-DEFER-2"]).toBeDefined()
    expect(stateAfter1.saerCursor.lastLandPackagesAtIso).toBe(
      new Date(t0).toISOString()
    )
    expect(stateAfter1.saerCursor.lastHotelStaysAtIso).toBe(
      new Date(t0).toISOString()
    )
    expect(stateAfter1.saerCursor.lastHotelTariffHash).toBe(
      "sha256:saer-hotel-stays-v21-abc123"
    )
    expect(stateAfter1.saerCursor.lastDiscountCanaryAtIso).toBe(
      new Date(t0).toISOString()
    )

    // Posted chunk carries v2.1 pricingModel (preDeductedDiscountPkr: 16000), discountCanary, land_only & SAR catalog hotel
    const lastPost = postedBodies[postedBodies.length - 1]
    expect(lastPost?.pricingModel).toMatchObject({
      preDeductedDiscountPkr: 16_000,
    })
    expect(lastPost?.discountCanary).toMatchObject({
      observedPackageDiscountPkr: 16_000,
      observedRoePkrPerSar: 75.5,
    })
    expect(
      (lastPost?.reconciliation as Record<string, unknown> | undefined)
        ?.reconcileLandOnly
    ).toBe(true)

    // Cycle 2 (45m later): 12h land_only, hotel_stays, and discountCanary are skipped while fresh!
    const run2 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=saer"]),
      {
        homeDir,
        paths,
        transport: mockTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ success: true }), { status: 200 }),
        nowFn: () => t0 + 45 * 60_000,
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(run2.ok).toBe(true)
    expect(landCalls).toBe(1)
    expect(hotelStaysCalls).toBe(1)
    expect(summaryCanaryFlags[1]).toBe(false)
  })

  it("ingests KPT madinah_makkah_madinah 3-leg PIA packages + SAR vendor_catalog_rates and wires split KPT exportAlramlah flags with 12h catalog TTL", async () => {
    const phase1Raw = {
      packageCount: 1,
      ticketCount: 1,
      payload: buildKptPhase1Envelope(),
    }
    const phase2Raw = {
      packageCount: 0,
      ticketCount: 0,
      payload: buildKptPhase2CatalogEnvelope(),
    }

    const parsedPhase1 = unwrapExportPayload(phase1Raw)
    const parsedPhase2 = unwrapExportPayload(phase2Raw)
    expect(vendorSyncEnvelopeSchema.safeParse(parsedPhase1).success).toBe(true)
    expect(vendorSyncEnvelopeSchema.safeParse(parsedPhase2).success).toBe(true)
    expect(parsedPhase1.packages[0]?.citySequence).toBe("madinah_makkah_madinah")
    expect(parsedPhase1.packages[0]?.trueNetPkr.infant).toBe(66_000)
    expect(parsedPhase1.tickets[0]?.trueNetPkr).toEqual({
      adult: 175_000,
      child: 160_000,
      infant: 30_000,
    })

    // 1. Ingest combined KPT v2.1 payload into ingestVendorSyncPayloadTx and verify SAR vendor_catalog_rates + 3-leg stays + roomOccupancyRules
    const kptSup = makeSupplierRow({
      id: "sup-kpt-0072",
      name: "KPT Travels",
      slug: "kpttravels",
      codePrefix: "KPT",
      vendorAdapter: "kpt_mcp",
      supplierTier: "direct",
      priorityRank: 18,
    })
    const insertedOptions: Array<Record<string, unknown>> = []
    const insertedStayLegs: Array<Record<string, unknown>> = []
    const insertedTickets: Array<Record<string, unknown>> = []
    const insertedHotelRates: Array<Record<string, unknown>> = []
    const insertedVisaRates: Array<Record<string, unknown>> = []
    const insertedTransportRates: Array<Record<string, unknown>> = []
    let kptIdSeq = 1

    const fakeTx = {
      execute: async () => ({ rows: [] }),
      delete: () => ({
        where: async () => [],
      }),
      select: () => ({
        from: (table: unknown) => {
          if (table === schema.suppliers) return makeChainableResult([kptSup])
          if (table === schema.departureCities) {
            return makeChainableResult([
              {
                id: "city-mux",
                cityName: "Multan",
                airportCode: "MUX",
                airportName: "MUX",
                isActive: true,
                sortOrder: 1,
              },
            ])
          }
          if (table === schema.airlines) {
            return makeChainableResult([
              {
                id: "air-pk",
                name: "Pakistan International Airlines",
                iataCode: "PK",
                logoUrl: null,
                isDirectAvailable: true,
                isConnectingAvailable: false,
                isActive: true,
                sortOrder: 1,
              },
            ])
          }
          if (table === schema.vehicles) {
            return makeChainableResult([
              {
                id: "veh-staria",
                name: "Staria",
                category: "mpv",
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
          const withIds = arr.map((r) => ({ id: `kpt-row-${kptIdSeq++}`, ...r }))
          if (table === schema.umrahPackageOptions) {
            insertedOptions.push(...withIds)
          }
          if (table === schema.umrahPackageStayLegs) {
            insertedStayLegs.push(...withIds)
          }
          if (table === schema.groupTickets) insertedTickets.push(...withIds)
          if (table === schema.hotelRateCards) {
            insertedHotelRates.push(...withIds)
          }
          if (table === schema.visaRateCards) {
            insertedVisaRates.push(...withIds)
          }
          if (table === schema.transportRateCards) {
            insertedTransportRates.push(...withIds)
          }
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => [],
            returning: async () =>
              table === schema.suppliers ? [kptSup] : withIds,
            then: (resolve: (v: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: () => ({
        set: () => ({
          where: () => ({
            returning: async () => [{ inventoryRevision: 12 }],
            then: (resolve: (v: unknown[]) => void) => resolve([]),
          }),
        }),
      }),
    }

    const combinedKpt: AlRamlahVendorSyncPayloadV2 = {
      ...parsedPhase1,
      calculatorCatalog: parsedPhase2.calculatorCatalog,
    }
    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      combinedKpt,
      {
        autoPublishPackages: true,
        autoPublishTickets: true,
        todayPktIso: "2026-12-23",
      }
    )

    expect(summary.autoPublishedPackages).toBe(1)
    expect(summary.autoPublishedTickets).toBe(1)
    expect(insertedOptions).toHaveLength(1)
    expect(insertedOptions[0]?.roomOccupancyRulesJson).toEqual({
      doubleMultiple: 2,
      tripleMultiple: 3,
      quadMultiple: 4,
      quintMultiple: 1,
    })
    expect(
      insertedStayLegs
        .sort((a, b) => Number(a.legOrder) - Number(b.legOrder))
        .map((l) => `${l.city}:${l.nights}`)
    ).toEqual(["madinah:4", "makkah:20", "madinah:4"])

    // Verify all 3 SAR V2 rate cards (hotel_rate_cards includes SAR nightly + PKR convenience rows, all carrying ROE 75)
    expect(insertedHotelRates.length).toBeGreaterThanOrEqual(1)
    expect(
      insertedHotelRates.some(
        (r) => r.currency === "SAR" && r.vendorRoePkrPerSar === 75
      )
    ).toBe(true)
    expect(
      insertedHotelRates.every((r) => r.vendorRoePkrPerSar === 75)
    ).toBe(true)
    expect(insertedHotelRates[0]?.vendorRateRef).toBe("kpt-hotel:makkah:149")
    expect(insertedVisaRates).toHaveLength(1)
    expect(insertedVisaRates[0]).toMatchObject({
      vendorRateRef: "kpt-visa:with-transport",
      currency: "SAR",
      vendorRoePkrPerSar: 75,
      adultPayable: 850,
    })
    expect(insertedTransportRates).toHaveLength(1)
    expect(insertedTransportRates[0]).toMatchObject({
      vendorRateRef: "kpt-tr:staria:jed-mak",
      currency: "SAR",
      vendorRoePkrPerSar: 75,
      vendorPayableAmount: 340,
    })

    // 2. Verify createMcpTransport & orchestrator wire KPT split exportAlramlah flags (NO /api/exportPackages!) + 12h TTL
    const homeDir = makeTempDir("alramlah-kpt-split-")
    const paths = resolveVendorSyncPaths({ homeDir })
    saveConfig(paths, { ...loadOrInitConfig(paths).config, enabled: true })
    const cfgs = resolveVendorMcpConfigs({ homeDir })
    fs.mkdirSync(cfgs.kpt.mcpHomeDir, { recursive: true })
    fs.writeFileSync(cfgs.kpt.tokenFile, "kpt-local-token-abcdef", "utf8")

    const kptRpcCalls: Array<{
      pathname: string
      token: string | null
      body: Record<string, unknown>
    }> = []

    const realKptTransport = createMcpTransport({
      homeDir,
      fetchImpl: async (url, init) => {
        const parsedUrl = new URL(String(url))
        if (parsedUrl.pathname === "/api/health") {
          return new Response(JSON.stringify({ name: "kpttravels-mcp" }), {
            status: 200,
          })
        }
        const headers = (init?.headers ?? {}) as Record<string, string>
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >
        kptRpcCalls.push({
          pathname: parsedUrl.pathname,
          token: headers["x-kpt-token"] ?? null,
          body,
        })
        if (body.includeCalculatorCatalog === true) {
          return new Response(JSON.stringify(phase2Raw), { status: 200 })
        }
        return new Response(JSON.stringify(phase1Raw), { status: 200 })
      },
    })

    const postedKptChunks: Array<Record<string, unknown>> = []
    const t0 = Date.parse("2026-12-23T07:30:00.000Z")
    const kptRun1 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=kpt"]),
      {
        homeDir,
        paths,
        transport: realKptTransport,
        fetchImpl: async (_url, init) => {
          postedKptChunks.push(
            JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>
          )
          return new Response(JSON.stringify({ success: true }), { status: 200 })
        },
        nowFn: () => t0,
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )

    expect(kptRun1.ok).toBe(true)
    expect(kptRun1.outcomes.kpt?.status).toBe("synced")
    // Both Phase 1 and Phase 2 MUST hit /api/exportAlramlah with split flags
    expect(kptRpcCalls).toHaveLength(2)
    expect(kptRpcCalls[0]?.pathname).toBe("/api/exportAlramlah")
    expect(kptRpcCalls[0]?.token).toBe("kpt-local-token-abcdef")
    expect(kptRpcCalls[0]?.body).toMatchObject({
      includePackages: true,
      includeTickets: true,
      includeCalculatorCatalog: false,
      runCanaryProbe: true,
    })
    expect(kptRpcCalls[1]?.pathname).toBe("/api/exportAlramlah")
    expect(kptRpcCalls[1]?.body).toMatchObject({
      includePackages: false,
      includeTickets: false,
      includeCalculatorCatalog: true,
    })

    // Posted chunks include v2.1 metadata + SAR calculatorCatalog
    expect(
      postedKptChunks.some(
        (c) =>
          (c.calculatorCatalog as { hotels?: unknown[] } | undefined)?.hotels
            ?.length === 1
      )
    ).toBe(true)
    const stateAfter1 = loadOrInitState(paths).state
    expect(stateAfter1.kptCursor.lastCatalogAtIso).toBe(new Date(t0).toISOString())
    expect(stateAfter1.kptCursor.lastCanaryProbeAtIso).toBe(
      new Date(t0).toISOString()
    )

    // Cycle 2 (45m later): Phase 2 SAR catalog & canary probe are skipped while 12h TTL is fresh
    const kptRun2 = await executeVendorSyncCommand(
      parseVendorSyncCliArgs(["run", "--manual", "--vendor=kpt"]),
      {
        homeDir,
        paths,
        transport: realKptTransport,
        fetchImpl: async () =>
          new Response(JSON.stringify({ success: true }), { status: 200 }),
        nowFn: () => t0 + 45 * 60_000,
        sleepFn: async () => undefined,
        syncUrlOverride: "http://127.0.0.1:3000/api/admin/vendor-sync",
        syncTokenOverride: TEST_SYNC_TOKEN,
        logOutput: () => undefined,
      }
    )
    expect(kptRun2.ok).toBe(true)
    // Only 1 RPC (Phase 1 without runCanaryProbe); Phase 2 catalog skipped!
    expect(kptRpcCalls).toHaveLength(3)
    expect(kptRpcCalls[2]?.body.runCanaryProbe).toBeUndefined()
  })
})
