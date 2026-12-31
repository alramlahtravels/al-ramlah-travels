// covers: AC-2, AC-3
import "../../setup/hermetic-env"
import { describe, expect, it } from "vitest"
import type { TransactionClient } from "@/db"
import { flightScheduleAlerts } from "@/db/schema/fulfillment"
import { umrahFlightGroups, umrahPackageOptions, umrahPackageStayLegs } from "@/db/schema/packages-v2"
import { suppliers, vendorRateLimitState } from "@/db/schema/suppliers"
import { canonicalizeHotelName } from "@/lib/domain/hotel-canonical"
import {
  CANONICAL_RUNNER_VENDOR_KEYS,
  CANONICAL_SYNC_VENDOR_ADAPTERS,
  CANONICAL_VENDOR_KEYS,
  RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP,
  VENDOR_REGISTRY,
  getCanonicalVendorNameScrubRegex,
} from "@/lib/domain/vendor-registry"
import {
  mapSyncCalculatorCatalogToV2RateCards,
  mapSyncPackageToV2FlightGroupAndOptions,
  mirrorVendorSyncPayloadToV2Tx,
} from "@/lib/v2-engine/v2-sync-bridge"
import {
  vendorSyncEnvelopeSchema,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncPayloadV2,
} from "@/lib/validations/vendor-sync"
import { resolveVendorMcpConfigs } from "@/lib/vendor-sync-runner/mcp-transport"
import {
  RUNNER_VENDOR_KEYS,
  normalizeRunnerVendorKey,
  vendorSyncStateSchema,
} from "@/lib/vendor-sync-runner/types"

const SUPPLIER_ID = "11111111-1111-4111-8111-111111111111"
const FLIGHT_GROUP_ID = "22222222-2222-4222-8222-222222222222"
const OPTION_ID = "33333333-3333-4333-8333-333333333333"
const HOTEL_ID = "44444444-4444-4444-8444-444444444444"
const VEHICLE_ID = "55555555-5555-4555-8555-555555555555"

function makeSampleWithFlightPackage(
  overrides?: Partial<AlRamlahVendorSyncPackageV2>
): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "pkg-sv-lhe-20270210",
    flightGroupKey: "fg-sv-lhe-20270210",
    upstreamSource: null,
    packageMode: "with_flight",
    title: "14 Nights Economy Umrah",
    durationDays: 14,
    makkahNights: 7,
    madinahNights: 6,
    gatewayCode: "LHE",
    arrivalAirportCode: "JED",
    returnAirportCode: "JED",
    sectorSummary: "LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlight: {
      flightNumber: "SV-0739",
      departureDate: "2027-02-10",
      departureTime: "04:10",
      arrivalTime: "07:55",
      baggage: "23x2 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-0738",
      departureDate: "2027-02-24",
      departureTime: "11:20",
      arrivalTime: "18:05",
      baggage: "23x2 KG",
    },
    seatsAvailable: 18,
    makkahHotel: {
      name: "Voco Makkah",
      stars: 5,
      distanceMeters: 0, // SAER 0m trap
      isShuttle: true,
      road: "Ibrahim Al Khalil",
    },
    madinahHotel: {
      name: "Pullman Zamzam Madinah",
      stars: 5,
      distanceMeters: 150,
      isShuttle: false,
      road: null,
    },
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: false,
    giftedInclusions: ["Taif Ziyarat"],
    trueNetPkr: {
      sharing: 280_000,
      quint: 295_000,
      quad: 310_000,
      triple: 335_000,
      double: 380_000,
      childWithoutBed: 190_000,
      infant: 45_000,
    },
    ...overrides,
  }
}

describe("Spec 0086 Task 2: 12-Vendor Registry, Pure-HTTP Runner & V2 Dual-Write Sync Bridge", () => {
  // covers: AC-2
  describe("AC-2: 12-Vendor Pure-HTTP Registry & Runner Parity", () => {
    it("registers all 12 Zero-Chrome Pure-HTTP MCPs (:8788–:8799) with unique ports, headers, and solved SAER/MCT aliases", () => {
      expect(VENDOR_REGISTRY).toHaveLength(12)
      expect(CANONICAL_VENDOR_KEYS).toHaveLength(12)
      expect(CANONICAL_RUNNER_VENDOR_KEYS).toHaveLength(12)
      expect(CANONICAL_SYNC_VENDOR_ADAPTERS).toHaveLength(12)
      expect(RUNNER_VENDOR_KEYS).toHaveLength(12)
      expect(RUNNER_VENDOR_KEYS).toEqual(CANONICAL_RUNNER_VENDOR_KEYS)

      const configs = resolveVendorMcpConfigs({
        homeDir: "/home/alramlah",
        platform: "linux",
        env: { ALRAMLAH_MCP_ROOT: "/opt/alramlah" },
      })

      const ports = new Set<number>()
      const headers = new Set<string>()
      for (const key of RUNNER_VENDOR_KEYS) {
        const cfg = configs[key]
        expect(cfg.usesCdp).toBe(false)
        expect(cfg.port).toBeGreaterThanOrEqual(8788)
        expect(cfg.port).toBeLessThanOrEqual(8799)
        expect(ports.has(cfg.port)).toBe(false)
        expect(headers.has(cfg.tokenHeader)).toBe(false)
        ports.add(cfg.port)
        headers.add(cfg.tokenHeader)
      }

      expect(configs.alhaider).toMatchObject({
        port: 8796,
        tokenHeader: "x-alhaider-token",
        healthName: "alhaider-mcp",
        usesCdp: false,
      })
      expect(configs.alsaboor).toMatchObject({
        port: 8797,
        tokenHeader: "x-alsaboor-token",
        healthName: "alsaboor-mcp",
        usesCdp: false,
      })
      expect(configs.mct).toMatchObject({
        port: 8798,
        tokenHeader: "x-mct-token",
        healthName: "mct-mcp",
        usesCdp: false,
      })
      expect(configs.amaarshoaib).toMatchObject({
        port: 8799,
        tokenHeader: "x-amaarshoaib-token",
        healthName: "amaarshoaib-mcp",
        usesCdp: false,
      })

      expect(RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP).toMatchObject({
        portal_6a47f395cb7e30814815e0c7: "alsaboor_mcp",
        portal_6a5f3dd5649a787125d1f92c: "alhaider_mcp",
        tenant_c: "mct_mcp",
        alhaider: "alhaider_mcp",
        alsaboor: "alsaboor_mcp",
        mct: "mct_mcp",
        amaarshoaib: "amaarshoaib_mcp",
      })
    })

    it("accepts all 12 vendors in envelope validation, aliases, state migration, and scrubbing without harming MCT IATA code", () => {
      for (const key of CANONICAL_VENDOR_KEYS) {
        const parsed = vendorSyncEnvelopeSchema.safeParse({
          schemaVersion: "al-ramlah-vendor-sync/v2.1",
          vendor: key,
          exportedAtIso: "2026-12-30T10:00:00.000Z",
          packages: [],
          tickets: [],
        })
        expect(parsed.success, `Envelope failed for vendor=${key}`).toBe(true)
      }

      expect(normalizeRunnerVendorKey("al-haider")).toBe("alhaider")
      expect(normalizeRunnerVendorKey("alh")).toBe("alhaider")
      expect(normalizeRunnerVendorKey("al-saboor")).toBe("alsaboor")
      expect(normalizeRunnerVendorKey("asb")).toBe("alsaboor")
      expect(normalizeRunnerVendorKey("mct-travels")).toBe("mct")
      expect(normalizeRunnerVendorKey("amaar-shoaib")).toBe("amaarshoaib")
      expect(normalizeRunnerVendorKey("ams")).toBe("amaarshoaib")

      const upgraded = vendorSyncStateSchema.parse({
        schemaVersion: 1,
        vendors: {
          upsky: {},
          travelnetwork: {},
          rahimia: {},
          skypass: {},
          kpt: {},
          jinnah: {},
          saer: {},
          tfc: {},
        },
      })
      expect(upgraded.vendors.alhaider.lastRunAtIso).toBeNull()
      expect(upgraded.vendors.alsaboor.lastRunAtIso).toBeNull()
      expect(upgraded.vendors.mct.lastRunAtIso).toBeNull()
      expect(upgraded.vendors.amaarshoaib.lastRunAtIso).toBeNull()

      const scrubRe = getCanonicalVendorNameScrubRegex()
      const cleaned = "Al-Haider International / Al-Saboor Portal / MCT Travels / Amaar Shoaib Tours / LHE-MCT"
        .replace(scrubRe, " ")
        .replace(/\s+/g, " ")
        .trim()
      expect(cleaned).not.toMatch(/al-?haider|al-?saboor|mct\s+travels|amaar\s+shoaib/i)
      expect(cleaned).toContain("LHE-MCT")
    })
  })

  // covers: AC-3
  describe("AC-3: mapSyncPackageToV2FlightGroupAndOptions", () => {
    it("expands multi-hotel with_flight options, enforces D-20 fail-closed ziyarat, P-10 >= 5000, and SAER 0m ban", () => {
      const pkg = makeSampleWithFlightPackage({
        includesZiyarat: false,
        giftedInclusions: ["Fabricated Ziyarat"],
        hotelOptions: [
          {
            optionRef: "opt-1",
            title: "Economy Saver",
            makkahNights: 7,
            madinahNights: 6,
            makkahHotel: {
              name: "Voco Makkah",
              stars: 7, // invalid >5 coerced to null
              distanceMeters: 0, // SAER 0m -> null
              isShuttle: true,
              road: null,
            },
            madinahHotel: {
              name: "Saja Al Madinah",
              stars: 4,
              distanceMeters: 400,
              isShuttle: false,
              road: null,
            },
            trueNetPkr: {
              sharing: 1, // P-10 sentinel <5000 -> null
              quint: 0, // On Request preserved
              quad: 290_000,
              triple: null,
              double: 340_000,
              childWithoutBed: 1_200, // <5000 -> null
              infant: 40_000,
            },
          },
          {
            optionRef: "opt-2",
            title: "Comfort 4 Star",
            makkahNights: 7,
            madinahNights: 6,
            makkahHotel: {
              name: "Emaar Grand",
              stars: 4,
              distanceMeters: 650,
              isShuttle: false,
              road: null,
            },
            madinahHotel: null,
            trueNetPkr: {
              sharing: 300_000,
              quint: null,
              quad: 320_000,
              triple: null,
              double: null,
              childWithoutBed: null,
              infant: 40_000,
            },
          },
        ],
      })

      const result = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
        supplierId: SUPPLIER_ID,
        adapter: "saer_mcp",
        autoPublishPackages: true,
      })

      expect(result.flightGroup).not.toBeNull()
      expect(result.flightGroup?.packageMode).toBe("with_flight")
      expect(result.flightGroup?.batchCode.startsWith("ART-")).toBe(true)
      expect(result.flightGroup?.outboundFlightNo).toBe("SV739")
      expect(result.flightGroup?.returnFlightNo).toBe("SV738")
      expect(result.options).toHaveLength(2)

      const first = result.options[0]!
      expect(first.isLeadOption).toBe(true)
      expect(first.includesZiyarat).toBe(false)
      expect(first.giftedInclusions).toEqual([])
      expect(first.netSharingPkr).toBeNull()
      expect(first.netQuintPkr).toBe(0)
      expect(first.netQuadPkr).toBe(290_000)
      expect(first.quadPkr).toBe(310_000) // SAER 0 comm + 20k markup
      expect(first.netCwbPkr).toBeNull()
      expect(first.stayLegs[0]?.distanceMetersSnapshot).toBeNull()
      expect(first.stayLegs[0]?.starsSnapshot).toBeNull()
      expect(first.stayLegs[1]?.distanceMetersSnapshot).toBe(400)
      expect(result.warnings.some((w) => w.includes("P-10"))).toBe(true)

      const second = result.options[1]!
      expect(second.isLeadOption).toBe(false)
      expect(second.stayLegs).toHaveLength(1)
    })

    it("supports land_only null dates and explicit D-20 includesZiyarat=true", () => {
      const pkg = makeSampleWithFlightPackage({
        packageMode: "land_only",
        isLandOnly: true,
        outboundFlight: null,
        returnFlight: null,
        includesZiyarat: true,
        giftedInclusions: ["Taif Ziyarat"],
      })
      const result = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
        supplierId: SUPPLIER_ID,
        adapter: "saer_mcp",
        autoPublishPackages: true,
      })

      expect(result.flightGroup).toMatchObject({
        packageMode: "land_only",
        departureDate: null,
        returnDate: null,
        outboundFlightNo: null,
        returnFlightNo: null,
        originIataCode: null,
        arrivalAirportCode: null,
      })
      expect(result.options[0]?.includesZiyarat).toBe(true)
      expect(result.options[0]?.giftedInclusions).toEqual(["Taif Ziyarat"])
    })

    it("applies exact per-vendor commission rules (UpSky comTypeFlag=1 vs 0, TravelNetwork -30k, SAER 0) and avoids double deduction", () => {
      const pkg = makeSampleWithFlightPackage({
        trueNetPkr: {
          sharing: 300_000,
          quint: null,
          quad: 330_000,
          triple: null,
          double: null,
          childWithoutBed: 180_000,
          infant: 45_000,
        },
      })

      const upkFlag1 = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
        supplierId: SUPPLIER_ID,
        adapter: "upsky_mcp",
        autoPublishPackages: true,
        comTypeFlag: 1,
      })
      expect(upkFlag1.options[0]?.commissionDeductionPkr).toBe(22_000)
      expect(upkFlag1.options[0]?.netSharingPkr).toBe(278_000)
      expect(upkFlag1.options[0]?.sharingPkr).toBe(298_000)

      const upkFlag0 = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
        supplierId: SUPPLIER_ID,
        adapter: "upsky_mcp",
        autoPublishPackages: true,
        comTypeFlag: 0,
      })
      expect(upkFlag0.options[0]?.commissionDeductionPkr).toBe(0)
      expect(upkFlag0.options[0]?.netSharingPkr).toBe(300_000)

      const tvn = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
        supplierId: SUPPLIER_ID,
        adapter: "travelnetwork_mcp",
        autoPublishPackages: true,
      })
      expect(tvn.options[0]?.commissionDeductionPkr).toBe(30_000)
      expect(tvn.options[0]?.netSharingPkr).toBe(270_000)
      expect(tvn.options[0]?.sharingPkr).toBe(290_000)
      expect(tvn.options[0]?.netCwbPkr).toBe(180_000) // 0 CWB commission

      const alreadyNetted = mapSyncPackageToV2FlightGroupAndOptions(
        makeSampleWithFlightPackage({
          commissionAppliedPkr: 30_000,
          trueNetPkr: {
            sharing: 270_000,
            quint: null,
            quad: null,
            triple: null,
            double: null,
            childWithoutBed: null,
            infant: null,
          },
        }),
        {
          supplierId: SUPPLIER_ID,
          adapter: "travelnetwork_mcp",
          autoPublishPackages: true,
        }
      )
      expect(alreadyNetted.options[0]?.netSharingPkr).toBe(270_000)
      expect(alreadyNetted.options[0]?.sharingPkr).toBe(290_000)
      expect(alreadyNetted.options[0]?.commissionDeductionPkr).toBe(30_000)
    })

    it("preserves locked retail prices and skips inverted with_flight dates cleanly", () => {
      const pkg = makeSampleWithFlightPackage()
      const existingOptionsByRef = new Map([
        [
          pkg.vendorExternalRef,
          {
            id: OPTION_ID,
            lockRetailPrices: true,
            lockCuratedHotels: true,
            isFeatured: true,
            seoIndexable: true,
            customMarkupMode: null,
            customMarkupValue: null,
            promoDiscountPkr: null,
            promoEndsAt: null,
            sharingPkr: 355_000,
            quintPkr: 365_000,
            quadPkr: 375_000,
            triplePkr: 395_000,
            doublePkr: 445_000,
            cwbPkr: 210_000,
            infantPkr: 50_000,
          },
        ],
      ])
      const locked = mapSyncPackageToV2FlightGroupAndOptions(pkg, {
        supplierId: SUPPLIER_ID,
        adapter: "saer_mcp",
        autoPublishPackages: true,
        existingOptionsByRef,
      })
      expect(locked.options[0]?.sharingPkr).toBe(355_000)
      expect(locked.options[0]?.isFeatured).toBe(true)
      expect(locked.options[0]?.lockCuratedHotels).toBe(true)

      const inverted = mapSyncPackageToV2FlightGroupAndOptions(
        makeSampleWithFlightPackage({
          returnFlight: {
            flightNumber: "SV-0738",
            departureDate: "2027-02-09",
            departureTime: "10:00",
            arrivalTime: "16:00",
            baggage: "23 KG",
          },
        }),
        {
          supplierId: SUPPLIER_ID,
          adapter: "saer_mcp",
          autoPublishPackages: true,
        }
      )
      expect(inverted.flightGroup).toBeNull()
      expect(inverted.options).toEqual([])
      expect(inverted.warnings.length).toBeGreaterThan(0)
    })
  })

  // covers: AC-3
  describe("AC-3: mapSyncCalculatorCatalogToV2RateCards", () => {
    it("enforces RT-01 exact vs or_similar_pool, RT-18 taxMode, TFC visa typo quarantine, and safe vehicle matching", () => {
      const mapped = mapSyncCalculatorCatalogToV2RateCards(
        {
          hotels: [
            {
              vendorHotelRef: "htl-1",
              name: "Pullman Zamzam Madinah",
              city: "madinah",
              stars: 5,
              distanceMeters: 150,
              isShuttle: false,
              road: null,
              currency: "SAR",
              roePkrPerSar: 75,
              validFrom: "2027-02-01",
              validUntil: "2027-02-28",
              mealPlan: "breakfast",
              nightlyRatesSar: { quad: 620 },
              ...({ taxMode: "exclusive_ksa_vat_muni" } as Record<string, unknown>),
            },
            {
              vendorHotelRef: "htl-2",
              name: "Economy Star Hotel",
              city: "makkah",
              stars: 3,
              distanceMeters: 0,
              isShuttle: true,
              road: null,
              orSimilar: true,
              currency: "SAR",
              nightlyRatesSar: { sharing: 95 },
            },
          ],
          visas: [
            {
              vendorVisaRef: "visa-ok",
              title: "Umrah Visa 30 Days",
              includesTransport: false,
              currency: "PKR",
              adultNetPkr: 45_000,
              childNetPkr: 42_000,
              infantNetPkr: 38_000,
            },
            {
              vendorVisaRef: "visa-tfc-typo-pkr",
              title: "Umrah Visa 90 Days Long Term",
              includesTransport: true,
              currency: "PKR",
              adultNetPkr: 450_000,
              childNetPkr: 45_000,
              infantNetPkr: null,
            },
            {
              vendorVisaRef: "visa-typo-sar",
              title: "Masar 15 Days Visa",
              includesTransport: false,
              currency: "SAR",
              adultNetPkr: 0,
              adultNetSar: 3_000,
            },
          ],
          transports: [
            {
              vendorTransportRef: "trn-1",
              vehicle: "GMC Yukon",
              route: "JED to Makkah Hotel",
              currency: "SAR",
              netPkr: 0,
              netSar: 450,
            },
            {
              vendorTransportRef: "trn-unknown",
              vehicle: "Hovercraft 9000",
              route: "JED to Madinah",
              currency: "SAR",
              netPkr: 0,
              netSar: 900,
            },
          ],
        },
        {
          supplierId: SUPPLIER_ID,
          adapter: "tfc_mcp",
          matchedHotelIds: new Map([
            [
              `madinah:${canonicalizeHotelName("madinah", "Pullman Zamzam Madinah").canonicalKey}`,
              HOTEL_ID,
            ],
          ]),
          vehicleIdByNormalizedLabel: new Map([["gmc yukon", VEHICLE_ID]]),
        }
      )

      expect(mapped.hotelRateCards).toHaveLength(2)
      expect(mapped.hotelRateCards[0]).toMatchObject({
        hotelId: HOTEL_ID,
        propertyGuarantee: "exact",
        poolLabel: null,
        taxMode: "exclusive_ksa_vat_muni",
        taxMultiplier: 1.2075,
        dateScope: "dated_slab",
        mealPlan: "breakfast",
      })
      expect(mapped.hotelRateCards[1]).toMatchObject({
        hotelId: null,
        propertyGuarantee: "or_similar_pool",
        poolLabel: "Economy Star Hotel",
        zoneDistanceMaxMeters: null,
        taxMode: "inclusive",
        taxMultiplier: 1,
        dateScope: "unbounded_base",
      })

      expect(mapped.visaQuarantinedCount).toBe(2)
      expect(mapped.visaRateCards[0]).toMatchObject({
        vendorRateRef: "visa-ok",
        durationBand: "short_term_30d",
        visaBundleType: "visa_only",
        hygieneStatus: "active",
      })
      expect(mapped.visaRateCards[1]).toMatchObject({
        vendorRateRef: "visa-tfc-typo-pkr",
        durationBand: "long_term_90d",
        visaBundleType: "visa_with_transport",
        hygieneStatus: "quarantined",
      })
      expect(mapped.visaRateCards[2]).toMatchObject({
        vendorRateRef: "visa-typo-sar",
        durationBand: "masar_15d",
        currency: "SAR",
        hygieneStatus: "quarantined",
      })

      expect(mapped.transportRateCards).toHaveLength(1)
      expect(mapped.transportRateCards[0]?.vehicleId).toBe(VEHICLE_ID)
      expect(mapped.warnings.some((w) => w.includes("Hovercraft 9000"))).toBe(true)
    })
  })

  // covers: AC-3
  describe("AC-3: mirrorVendorSyncPayloadToV2Tx schedule-change alerting", () => {
    it("records a SAER-WIN-01 flight_schedule_alerts row when an existing flight group changes date/flight number", async () => {
      const insertedAlerts: Array<Record<string, unknown>> = []
      let rateLimitTouched = false
      let flightGroupUpdated = false

      const makeSelectChain = (rows: unknown[]) => ({
        from: (table: unknown) => {
          const selectRows =
            table === suppliers
              ? [
                  {
                    umrahMarkupMode: "fixed_pkr",
                    umrahMarkupValue: 20_000,
                    infantMarkupValue: 0,
                    cwbMarkupValue: null,
                    commissionDeductionPkr: 0,
                  },
                ]
              : table === umrahFlightGroups
                ? [
                    {
                      id: FLIGHT_GROUP_ID,
                      bookedSeats: 2,
                      localUnconfirmedHolds: 1,
                      departureDate: "2027-02-10",
                      returnDate: "2027-02-24",
                      outboundFlightNo: "SV739",
                      outboundDepTime: "04:10",
                      outboundArrTime: "07:55",
                      outboundArrivesNextDay: false,
                      returnFlightNo: "SV738",
                      returnDepTime: "11:20",
                      returnArrTime: "18:05",
                      returnArrivesNextDay: false,
                      viaAirportCode: null,
                    },
                  ]
                : rows
          const resultPromise = Promise.resolve(selectRows)
          return {
            where: () => ({
              limit: () => resultPromise,
              then: resultPromise.then.bind(resultPromise),
            }),
            then: resultPromise.then.bind(resultPromise),
          }
        },
      })

      const fakeTx = {
        select: () => makeSelectChain([]),
        insert: (table: unknown) => ({
          values: (val: Record<string, unknown>) => {
            if (table === vendorRateLimitState) {
              rateLimitTouched = true
              return { onConflictDoUpdate: () => Promise.resolve() }
            }
            if (table === flightScheduleAlerts) {
              insertedAlerts.push(val)
              return Promise.resolve()
            }
            if (table === umrahPackageOptions) {
              return { returning: () => Promise.resolve([{ id: OPTION_ID }]) }
            }
            if (table === umrahPackageStayLegs) {
              return { onConflictDoUpdate: () => Promise.resolve() }
            }
            return {
              onConflictDoUpdate: () => Promise.resolve(),
              returning: () => Promise.resolve([{ id: FLIGHT_GROUP_ID }]),
            }
          },
        }),
        update: (table: unknown) => ({
          set: () => ({
            where: () => {
              if (table === umrahFlightGroups) {
                flightGroupUpdated = true
              }
              return Promise.resolve()
            },
          }),
        }),
        delete: () => ({
          where: () => Promise.resolve(),
        }),
      } as unknown as TransactionClient

      const payload: AlRamlahVendorSyncPayloadV2 = {
        schemaVersion: "al-ramlah-vendor-sync/v2.1",
        vendor: "saer",
        exportedAtIso: "2026-12-30T10:00:00.000Z",
        packages: [
          makeSampleWithFlightPackage({
            outboundFlight: {
              flightNumber: "SV-0741", // changed!
              departureDate: "2027-02-11", // changed!
              departureTime: "06:30",
              arrivalTime: "10:15",
              baggage: "23x2 KG",
              mealIncluded: true,
              isDirect: true,
            },
          }),
        ],
        tickets: [],
      }

      const summary = await mirrorVendorSyncPayloadToV2Tx(fakeTx, {
        supplierId: SUPPLIER_ID,
        adapter: "saer_mcp",
        payload,
        autoPublishPackages: true,
      })

      expect(rateLimitTouched).toBe(true)
      expect(flightGroupUpdated).toBe(true)
      expect(summary.flightGroupsUpserted).toBe(1)
      expect(summary.packageOptionsUpserted).toBe(1)
      expect(summary.stayLegsUpserted).toBe(2)
      expect(summary.scheduleAlertsCreated).toBe(1)
      expect(insertedAlerts).toHaveLength(1)
      expect(insertedAlerts[0]?.flightGroupId).toBe(FLIGHT_GROUP_ID)
      expect(insertedAlerts[0]?.oldScheduleJson).toMatchObject({
        departureDate: "2027-02-10",
        outboundFlightNumber: "SV739",
      })
      expect(insertedAlerts[0]?.newScheduleJson).toMatchObject({
        departureDate: "2027-02-11",
        outboundFlightNumber: "SV741",
      })
    })
  })
})
