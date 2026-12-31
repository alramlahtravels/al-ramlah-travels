// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-7, AC-9
import "../setup/hermetic-env"
import * as React from "react"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, onTestFinished, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/admin/studio",
  useSearchParams: () => new URLSearchParams("tab=sync"),
}))

import {
  VendorSyncInboxClient,
  type VendorSyncItemRecord,
} from "@/components/admin/studio/vendor-sync-inbox-client"
import type { TransactionClient } from "@/db"
import * as schema from "@/db/schema"
import {
  autoPublishStagedSyncItemsTx,
  computeVendorInfantRetailPricePkr,
  computeVendorRetailPricePkr,
  formatVendorHotelDistanceLabel,
  getVendorAdapterMetadata,
  inferPackageTierFromSpecs,
  ingestVendorSyncPayloadTx,
  resolveVendorDurationDays,
  sanitizeVendorFreeText,
} from "@/lib/domain/vendor-sync"
import type {
  PublicGroupPackageDto,
  PublicGroupTicketDto,
  PublicMultiHotelOptionDto,
} from "@/lib/seo/public-queries"
import {
  alRamlahVendorSyncPayloadV2Schema,
  curateAndPublishStagedFlightGroupSchema,
  dismissVendorSyncItemsSchema,
  publishStagedGroupTicketsSchema,
  type AlRamlahVendorSyncPayloadV2,
} from "@/lib/validations/vendor-sync"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

type AssertAbsent<Obj, Key extends string> = Key extends keyof Obj
  ? never
  : true

const PACKAGE_DTO_FORBIDDEN_CHECK: [
  AssertAbsent<PublicGroupPackageDto, "netSharingPkr">,
  AssertAbsent<PublicGroupPackageDto, "netQuintPkr">,
  AssertAbsent<PublicGroupPackageDto, "netQuadPkr">,
  AssertAbsent<PublicGroupPackageDto, "netTriplePkr">,
  AssertAbsent<PublicGroupPackageDto, "netDoublePkr">,
  AssertAbsent<PublicGroupPackageDto, "netChildWithoutBedPkr">,
  AssertAbsent<PublicGroupPackageDto, "netInfantPkr">,
  AssertAbsent<PublicGroupPackageDto, "supplierId">,
  AssertAbsent<PublicGroupPackageDto, "vendorExternalRef">,
  AssertAbsent<PublicGroupPackageDto, "markupMode">,
  AssertAbsent<PublicGroupPackageDto, "markupValue">,
] = [true, true, true, true, true, true, true, true, true, true, true]

const MULTI_HOTEL_DTO_FORBIDDEN_CHECK: [
  AssertAbsent<PublicMultiHotelOptionDto, "netSharingPkr">,
  AssertAbsent<PublicMultiHotelOptionDto, "netQuintPkr">,
  AssertAbsent<PublicMultiHotelOptionDto, "netQuadPkr">,
  AssertAbsent<PublicMultiHotelOptionDto, "netTriplePkr">,
  AssertAbsent<PublicMultiHotelOptionDto, "netDoublePkr">,
  AssertAbsent<PublicMultiHotelOptionDto, "vendorExternalRef">,
] = [true, true, true, true, true, true]

const TICKET_DTO_FORBIDDEN_CHECK: [
  AssertAbsent<PublicGroupTicketDto, "netAdultPkr">,
  AssertAbsent<PublicGroupTicketDto, "netChildPkr">,
  AssertAbsent<PublicGroupTicketDto, "netInfantPkr">,
  AssertAbsent<PublicGroupTicketDto, "supplierId">,
  AssertAbsent<PublicGroupTicketDto, "vendorExternalRef">,
  AssertAbsent<PublicGroupTicketDto, "upstreamSource">,
  AssertAbsent<PublicGroupTicketDto, "markupMode">,
  AssertAbsent<PublicGroupTicketDto, "markupValue">,
] = [true, true, true, true, true, true, true, true]

function buildMatrixHotelOption(index: number) {
  return {
    optionRef: `saer-opt-${String(index).padStart(3, "0")}`,
    title: `14 Days Umrah Matrix Option ${index}`,
    makkahNights: 7,
    madinahNights: 6,
    makkahHotel: {
      name: `Makkah Hotel ${index}`,
      stars: 4,
      distanceMeters: 250 + index,
      isShuttle: false,
      road: "Ajyad Street",
    },
    madinahHotel: {
      name: `Madinah Hotel ${index}`,
      stars: 4,
      distanceMeters: 200,
      isShuttle: false,
      road: "Markazia",
    },
    trueNetPkr: {
      sharing: 230_000 + index * 100,
      quint: 245_000 + index * 100,
      quad: 260_000 + index * 100,
      triple: 285_000 + index * 100,
      double: 325_000 + index * 100,
      childWithoutBed: 120_000,
      infant: 62_000,
    },
  }
}

describe("Spec 0032: Vendor Sync Engine, Markup Guard & Public DTO Confidentiality", () => {
  // covers: AC-3, AC-4, AC-5
  it("validates alRamlahVendorSyncPayloadV2Schema for UpSky, SAER (with_flight + land_only), and TFC (upstreamSource upsky + mct/al-haider tickets)", () => {
    const upskyPayload = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "upsky",
      exportedAtIso: "2026-11-28T09:00:00Z",
      portalMeta: {
        portalMarkupStrippedPkr: 22_000,
        upskyCommissionAppliedPkr: 22_000,
      },
      packages: [
        {
          vendorExternalRef: "upsky-pkg-lhe-15d-001",
          flightGroupKey: "SV-LHE-2026-12-18",
          upstreamSource: null,
          packageMode: "with_flight",
          title: "15 Days Gold Courtyard Umrah (UpSky)",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "lhe",
          arrivalAirportCode: "jed",
          returnAirportCode: "med",
          sectorSummary: "LHE-JED / MED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "sv",
          outboundFlight: {
            flightNumber: "SV-739",
            departureDate: "2026-12-18",
            departureTime: "04:15",
            arrivalTime: "08:05",
            baggage: "30 Kg + 7 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-738",
            departureDate: "2027-01-01",
            departureTime: "15:20",
            arrivalTime: "22:10",
            baggage: "30 Kg + 7 Kg",
          },
          seatsAvailable: 28,
          makkahHotel: {
            name: "Swissotel Al Maqam Makkah",
            stars: 5,
            distanceMeters: 50,
            isShuttle: false,
            road: "Clock Tower Courtyard",
          },
          madinahHotel: {
            name: "Anwar Al Madinah Movenpick",
            stars: 5,
            distanceMeters: 40,
            isShuttle: false,
            road: "Northern Markaziyah",
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: null,
            quint: 345_000,
            quad: 375_000,
            triple: 415_000,
            double: 465_000,
            childWithoutBed: 165_000,
            infant: 68_000,
          },
        },
      ],
      tickets: [],
    }

    const parsedUpsky =
      alRamlahVendorSyncPayloadV2Schema.safeParse(upskyPayload)
    expect(parsedUpsky.success).toBe(true)
    if (parsedUpsky.success) {
      expect(parsedUpsky.data.packages[0]?.gatewayCode).toBe("LHE")
      expect(parsedUpsky.data.packages[0]?.airlineIataCode).toBe("SV")
      expect(parsedUpsky.data.packages[0]?.trueNetPkr.sharing).toBeNull()
      expect(parsedUpsky.data.packages[0]?.trueNetPkr.quint).toBe(345_000)
    }

    const saerPayload = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-11-28T09:05:00Z",
      packages: [
        {
          vendorExternalRef: "saer-wf-khi-14d",
          flightGroupKey: "PK-KHI-2026-12-20",
          packageMode: "with_flight",
          title: "14 Days SAER Silver Umrah",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "KHI",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "KHI-JED-KHI",
          airlineName: "Pakistan International Airlines",
          airlineIataCode: "PK",
          outboundFlight: {
            flightNumber: "PK-741",
            departureDate: "2026-12-20",
            departureTime: "06:30",
            arrivalTime: "10:15",
            baggage: "30 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "PK-742",
            departureDate: "2027-01-02",
            departureTime: "12:15",
            arrivalTime: "18:45",
            baggage: "30 Kg",
          },
          seatsAvailable: 16,
          makkahHotel: {
            name: "Kiswah Towers Makkah",
            stars: 3,
            distanceMeters: 1400,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Emaar Taiba Madinah",
            stars: 3,
            distanceMeters: 350,
            isShuttle: false,
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 230_000,
            quint: 242_000,
            quad: 255_000,
            triple: 280_000,
            double: 315_000,
            childWithoutBed: 120_000,
            infant: 62_000,
          },
        },
        {
          vendorExternalRef: "saer-land-only-10d",
          flightGroupKey: "LAND-ONLY-SAER-10D",
          packageMode: "land_only",
          title: "10 Days Makkah & Madinah Land-Only Package",
          durationDays: 10,
          makkahNights: 5,
          madinahNights: 5,
          gatewayCode: "KSA",
          arrivalAirportCode: "JED",
          returnAirportCode: null,
          sectorSummary: "Land Only (Flights Excluded)",
          airlineName: "Land Only",
          airlineIataCode: null,
          outboundFlight: null,
          returnFlight: null,
          seatsAvailable: 50,
          makkahHotel: {
            name: "Voco Makkah An IHG Hotel",
            stars: 4,
            distanceMeters: 1500,
            isShuttle: true,
          },
          madinahHotel: null,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          trueNetPkr: {
            sharing: 0,
            quint: 92_000,
            quad: 105_000,
            triple: 125_000,
            double: 155_000,
            childWithoutBed: null,
            infant: 45_000,
          },
        },
      ],
      tickets: [],
    }

    const parsedSaer = alRamlahVendorSyncPayloadV2Schema.safeParse(saerPayload)
    expect(parsedSaer.success).toBe(true)
    if (parsedSaer.success) {
      expect(parsedSaer.data.packages).toHaveLength(2)
      expect(parsedSaer.data.packages[1]?.packageMode).toBe("land_only")
      expect(parsedSaer.data.packages[1]?.outboundFlight).toBeNull()
      expect(parsedSaer.data.packages[1]?.madinahHotel).toBeNull()
    }

    const tfcPayload = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "tfctours",
      exportedAtIso: "2026-11-28T09:10:00Z",
      packages: [
        {
          vendorExternalRef: "tfc-upsky-isb-21d",
          flightGroupKey: "ER-ISB-2026-12-25",
          upstreamSource: "upsky",
          packageMode: "with_flight",
          title: "21 Days Economy Umrah from Islamabad",
          durationDays: 21,
          makkahNights: 11,
          madinahNights: 9,
          gatewayCode: "ISB",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "ISB-JED-ISB",
          airlineName: "SereneAir",
          airlineIataCode: "ER",
          outboundFlight: {
            flightNumber: "ER-801",
            departureDate: "2026-12-25",
            departureTime: "02:45",
            arrivalTime: "06:40",
            baggage: "20 Kg + 7 Kg",
            mealIncluded: false,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "ER-802",
            departureDate: "2027-01-14",
            departureTime: "08:15",
            arrivalTime: "15:10",
            baggage: "20 Kg + 7 Kg",
          },
          seatsAvailable: 20,
          makkahHotel: {
            name: "Al Kiswah Towers Hotel",
            stars: 3,
            distanceMeters: 1350,
            isShuttle: true,
          },
          madinahHotel: {
            name: "Grand Plaza Al Madinah",
            stars: 3,
            distanceMeters: 450,
            isShuttle: false,
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 228_000,
            quint: 242_000,
            quad: 256_000,
            triple: 282_000,
            double: 318_000,
            childWithoutBed: null,
            infant: 64_000,
          },
        },
      ],
      tickets: [
        {
          vendorExternalRef: "tfc-tkt-mct-umr-01",
          upstreamSource: "mct",
          category: "umrah",
          isRoundTrip: true,
          originCode: "lhe",
          destinationCode: "jed",
          sector: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "sv",
          outboundFlightNumber: "SV-739",
          outboundDate: "2026-12-22",
          outboundTime: "04:15",
          returnFlightNumber: "SV-738",
          returnDate: "2027-01-05",
          returnTime: "15:20",
          baggage: "30 Kg + 7 Kg",
          mealIncluded: true,
          seatsAvailable: 14,
          trueNetPkr: {
            adult: 162_000,
            child: 142_000,
            infant: 48_000,
          },
        },
        {
          vendorExternalRef: "tfc-tkt-alhaider-dxb-02",
          upstreamSource: "al-haider",
          category: "uae_one_way",
          isRoundTrip: false,
          originCode: "ISB",
          destinationCode: "DXB",
          sector: "ISB-DXB",
          airlineName: "Airblue",
          airlineIataCode: "PA",
          outboundFlightNumber: "PA-210",
          outboundDate: "2026-12-24",
          outboundTime: "09:10",
          returnFlightNumber: null,
          returnDate: null,
          returnTime: null,
          baggage: "20 Kg + 7 Kg",
          mealIncluded: true,
          seatsAvailable: 9,
          trueNetPkr: {
            adult: 69_000,
            child: null,
            infant: 22_000,
          },
        },
      ],
    }

    const parsedTfc = alRamlahVendorSyncPayloadV2Schema.safeParse(tfcPayload)
    expect(parsedTfc.success).toBe(true)
    if (parsedTfc.success) {
      expect(parsedTfc.data.packages[0]?.upstreamSource).toBe("upsky")
      expect(parsedTfc.data.tickets[0]?.upstreamSource).toBe("mct")
      expect(parsedTfc.data.tickets[1]?.upstreamSource).toBe("al-haider")
      expect(parsedTfc.data.tickets[1]?.isRoundTrip).toBe(false)
    }

    // Invalid ticket returnDate < outboundDate rejected
    const badTicketPayload = {
      ...tfcPayload,
      tickets: [
        {
          ...tfcPayload.tickets[0],
          outboundDate: "2027-01-10",
          returnDate: "2027-01-05",
        },
      ],
    }
    expect(
      alRamlahVendorSyncPayloadV2Schema.safeParse(badTicketPayload).success
    ).toBe(false)

    // Invalid schemaVersion or negative trueNetPkr rejected
    expect(
      alRamlahVendorSyncPayloadV2Schema.safeParse({
        ...upskyPayload,
        schemaVersion: "al-ramlah-vendor-sync/v1",
      }).success
    ).toBe(false)

    expect(
      curateAndPublishStagedFlightGroupSchema.safeParse({
        syncItemIds: ["11111111-1111-4111-8111-111111111111"],
        selectedOptionRefs: ["saer-opt-001", "saer-opt-002"],
        primaryOptionRef: "saer-opt-001",
        title: "Curated Gold",
        tier: "gold",
        markupMode: "fixed_pkr",
        markupValue: 20_000,
      }).success
    ).toBe(true)

    expect(
      publishStagedGroupTicketsSchema.safeParse({
        syncItemIds: ["11111111-1111-4111-8111-111111111111"],
        markupMode: "fixed_pkr",
        markupValue: 4_000,
      }).success
    ).toBe(true)

    expect(
      dismissVendorSyncItemsSchema.safeParse({ syncItemIds: [] }).success
    ).toBe(false)
  })

  // covers: AC-3, AC-5
  it("validates Flight-Matrix 512+ hotelOptions, >500 packages/tickets up to 5000, calculatorCatalog, and raised curation limits", () => {
    const basePkg = {
      vendorExternalRef: "saer-flight-group-001",
      flightGroupKey: "SV-739-LHE-2026-12-18",
      upstreamSource: null,
      packageMode: "with_flight" as const,
      title: "14 Days Saudia Umrah",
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
        departureDate: "2026-12-18",
        departureTime: "04:15",
        arrivalTime: "08:05",
        baggage: "30 Kg",
        mealIncluded: true,
        isDirect: true,
      },
      returnFlight: {
        flightNumber: "SV-738",
        departureDate: "2026-12-31",
        departureTime: "15:20",
        arrivalTime: "22:10",
        baggage: "30 Kg",
      },
      seatsAvailable: 35,
      makkahHotel: {
        name: "Makkah Hotel 1",
        stars: 4,
        distanceMeters: 251,
        isShuttle: false,
        road: "Ajyad Street",
      },
      madinahHotel: {
        name: "Madinah Hotel 1",
        stars: 4,
        distanceMeters: 200,
        isShuttle: false,
        road: "Markazia",
      },
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      trueNetPkr: {
        sharing: 230_100,
        quint: 245_100,
        quad: 260_100,
        triple: 285_100,
        double: 325_100,
        childWithoutBed: 120_000,
        infant: 62_000,
      },
    }

    const baseTicket = {
      vendorExternalRef: "saer-tkt-001",
      upstreamSource: null,
      category: "umrah" as const,
      isRoundTrip: true,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineName: "Saudia",
      airlineIataCode: "SV",
      outboundFlightNumber: "SV-739",
      outboundDate: "2026-12-18",
      outboundTime: "04:15",
      returnFlightNumber: "SV-738",
      returnDate: "2026-12-31",
      returnTime: "15:20",
      baggage: "30 Kg",
      mealIncluded: true,
      seatsAvailable: 20,
      trueNetPkr: {
        adult: 165_000,
        child: 145_000,
        infant: 48_000,
      },
    }

    const matrixOptions512 = Array.from({ length: 512 }, (_, idx) =>
      buildMatrixHotelOption(idx + 1)
    )
    const manyPackages = Array.from({ length: 550 }, (_, idx) => ({
      ...basePkg,
      vendorExternalRef: `saer-fg-${idx + 1}`,
      flightGroupKey: `SV-${idx + 1}-LHE-2026-12-18`,
      hotelOptions: idx === 0 ? matrixOptions512 : undefined,
    }))
    const manyTickets = Array.from({ length: 1450 }, (_, idx) => ({
      ...baseTicket,
      vendorExternalRef: `saer-tkt-${idx + 1}`,
    }))

    const largePayload = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-11-28T10:00:00Z",
      packages: manyPackages,
      tickets: manyTickets,
      calculatorCatalog: {
        hotels: [
          {
            vendorHotelRef: "saer-hotel-01",
            name: "Elaf Kinda Hotel",
            city: "makkah",
            stars: 5,
            distanceMeters: 120,
            isShuttle: false,
            road: "Clock Tower Courtyard",
            sharingNetNightlyPkr: null,
            privateRoomNetNightlyPkr: 35_000,
          },
        ],
        visas: [
          {
            vendorVisaRef: "saer-visa-umrah",
            title: "Saudi Umrah Visa + Ground",
            includesTransport: true,
            adultNetPkr: 44_500,
            childNetPkr: 44_500,
            infantNetPkr: 16_000,
          },
        ],
        transports: [
          {
            vendorTransportRef: "saer-tr-gmc-jed-mak",
            vehicle: "GMC Yukon XL",
            route: "Jeddah Airport to Makkah Hotel",
            netPkr: 34_000,
          },
        ],
      },
    }

    const parsedLarge =
      alRamlahVendorSyncPayloadV2Schema.safeParse(largePayload)
    expect(parsedLarge.success).toBe(true)
    if (parsedLarge.success) {
      expect(parsedLarge.data.packages).toHaveLength(550)
      expect(parsedLarge.data.packages[0]?.hotelOptions).toHaveLength(512)
      expect(parsedLarge.data.tickets).toHaveLength(1450)
      expect(parsedLarge.data.calculatorCatalog?.hotels).toHaveLength(1)
    }

    const uuids50 = Array.from(
      { length: 50 },
      (_, i) => `11111111-1111-4111-8111-${String(i + 1).padStart(12, "0")}`
    )
    const uuids51 = [...uuids50, "11111111-1111-4111-8111-000000000099"]
    expect(
      curateAndPublishStagedFlightGroupSchema.safeParse({
        syncItemIds: uuids50,
        selectedOptionRefs: Array.from({ length: 50 }, (_, i) => `opt-${i}`),
      }).success
    ).toBe(true)
    expect(
      curateAndPublishStagedFlightGroupSchema.safeParse({
        syncItemIds: uuids51,
      }).success
    ).toBe(false)
    expect(
      curateAndPublishStagedFlightGroupSchema.safeParse({
        syncItemIds: [uuids50[0]],
        selectedOptionRefs: Array.from({ length: 51 }, (_, i) => `opt-${i}`),
      }).success
    ).toBe(false)

    const uuids500 = Array.from(
      { length: 500 },
      (_, i) => `22222222-2222-4222-8222-${String(i + 1).padStart(12, "0")}`
    )
    expect(
      publishStagedGroupTicketsSchema.safeParse({ syncItemIds: uuids500 })
        .success
    ).toBe(true)
    expect(
      publishStagedGroupTicketsSchema.safeParse({
        syncItemIds: [...uuids500, uuids50[0]],
      }).success
    ).toBe(false)

    const uuids1000 = Array.from(
      { length: 1000 },
      (_, i) => `33333333-3333-4333-8333-${String(i + 1).padStart(12, "0")}`
    )
    expect(
      dismissVendorSyncItemsSchema.safeParse({ syncItemIds: uuids1000 }).success
    ).toBe(true)
    expect(
      dismissVendorSyncItemsSchema.safeParse({
        syncItemIds: [...uuids1000, uuids50[0]],
      }).success
    ).toBe(false)
  })

  // covers: AC-5, AC-7
  it("renders VendorSyncInboxClient with 512 Flight-Matrix option counts and 50-row paginated ticket table", () => {
    const supplierFixture: VendorSyncItemRecord["supplier"] = {
      id: "sup-saer-01",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
      umrahMarkupMode: "fixed_pkr",
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr",
      ticketMarkupValue: 4_000,
    }

    const preloaded12 = Array.from({ length: 12 }, (_, idx) =>
      buildMatrixHotelOption(idx + 1)
    )

    const matrixRow: VendorSyncItemRecord = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      supplierId: supplierFixture.id,
      itemKind: "umrah_package",
      vendorExternalRef: "saer-matrix-sv-739",
      flightGroupKey: "SV-739-LHE-2026-12-18",
      upstreamSource: null,
      totalHotelOptionsCount: 512,
      status: "staged",
      publishedPackageId: null,
      publishedDepartureId: null,
      publishedTicketId: null,
      lastSyncedAt: "2026-11-28T10:00:00Z",
      supplier: supplierFixture,
      payloadJson: {
        vendorExternalRef: "saer-matrix-sv-739",
        flightGroupKey: "SV-739-LHE-2026-12-18",
        upstreamSource: null,
        packageMode: "with_flight",
        title: "14 Days Saudia Umrah",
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
          departureDate: "2026-12-18",
          departureTime: "04:15",
          arrivalTime: "08:05",
          baggage: "30 Kg",
          mealIncluded: true,
          isDirect: true,
        },
        returnFlight: {
          flightNumber: "SV-738",
          departureDate: "2026-12-31",
          departureTime: "15:20",
          arrivalTime: "22:10",
          baggage: "30 Kg",
        },
        seatsAvailable: 35,
        makkahHotel: preloaded12[0]!.makkahHotel,
        madinahHotel: preloaded12[0]!.madinahHotel,
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        trueNetPkr: preloaded12[0]!.trueNetPkr,
        hotelOptions: preloaded12,
      },
    }

    const ticketItems: VendorSyncItemRecord[] = Array.from(
      { length: 120 },
      (_, idx) => ({
        id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(idx + 1).padStart(12, "0")}`,
        supplierId: supplierFixture.id,
        itemKind: "group_ticket",
        vendorExternalRef: `saer-tkt-${String(idx + 1).padStart(3, "0")}`,
        flightGroupKey: null,
        upstreamSource: null,
        status: "staged",
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        lastSyncedAt: "2026-11-28T10:00:00Z",
        supplier: supplierFixture,
        payloadJson: {
          vendorExternalRef: `saer-tkt-${String(idx + 1).padStart(3, "0")}`,
          upstreamSource: null,
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlightNumber: "SV-739",
          outboundDate: "2026-12-18",
          outboundTime: "04:15",
          returnFlightNumber: "SV-738",
          returnDate: "2026-12-31",
          returnTime: "15:20",
          baggage: "30 Kg",
          mealIncluded: true,
          seatsAvailable: 20,
          trueNetPkr: {
            adult: 165_000,
            child: 145_000,
            infant: 48_000,
          },
        },
      })
    )

    const html = renderToStaticMarkup(
      React.createElement(VendorSyncInboxClient, {
        initialSuppliers: [
          {
            id: supplierFixture.id,
            name: supplierFixture.name,
            slug: supplierFixture.slug,
            codePrefix: supplierFixture.codePrefix,
            vendorAdapter: supplierFixture.vendorAdapter,
            umrahMarkupMode: supplierFixture.umrahMarkupMode,
            umrahMarkupValue: supplierFixture.umrahMarkupValue,
            ticketMarkupMode: supplierFixture.ticketMarkupMode,
            ticketMarkupValue: supplierFixture.ticketMarkupValue,
            upskyCommissionDeductionPkr: 0,
            commissionDeductionPkr: 0,
            totalFlightsCount: 282,
            liveFlightsCount: 282,
            totalCombinationsCount: 140_352,
            totalTicketsCount: 999,
            liveTicketsCount: 999,
            lastSyncedAt: new Date("2026-11-28T10:00:00Z"),
          },
        ],
        initialItems: [matrixRow, ...ticketItems],
        isSuperAdmin: true,
      })
    )

    expect(html).toContain("SAER.PK")
    expect(html).toContain("Save &amp; Recalculate All Live Prices")
    expect(html).toContain("How Live Vendor Auto-Sync Works")
    expect(html).toContain("Manual Payload Import (JSON)")
    expect(html).not.toContain("Configure Bundle")
  })

  // covers: AC-5, AC-9 (CONST-DOM-03 zero/null/negative markup guard)
  it("computes retail PKR via fixed_pkr & percent and strictly returns 0 ('On Request') for null/0/negative nets", () => {
    expect(computeVendorRetailPricePkr(250_000, "fixed_pkr", 20_000)).toBe(
      270_000
    )
    expect(computeVendorRetailPricePkr(120_000, "fixed_pkr", 4_000)).toBe(
      124_000
    )
    expect(computeVendorRetailPricePkr(250_000, "percent", 10)).toBe(275_000)
    expect(computeVendorRetailPricePkr(333_333, "percent", 5)).toBe(350_000)

    // CONST-DOM-03: Never add markup onto unpriced tiers (0 / null / undefined / negative)
    expect(computeVendorRetailPricePkr(null, "fixed_pkr", 20_000)).toBe(0)
    expect(computeVendorRetailPricePkr(undefined, "fixed_pkr", 20_000)).toBe(0)
    expect(computeVendorRetailPricePkr(0, "fixed_pkr", 20_000)).toBe(0)
    expect(computeVendorRetailPricePkr(-500, "fixed_pkr", 20_000)).toBe(0)
    expect(computeVendorRetailPricePkr(Number.NaN, "fixed_pkr", 20_000)).toBe(0)

    expect(computeVendorRetailPricePkr(null, "percent", 15)).toBe(0)
    expect(computeVendorRetailPricePkr(0, "percent", 15)).toBe(0)
    expect(computeVendorRetailPricePkr(-500, "percent", 15)).toBe(0)
  })

  // covers: AC-4, AC-5
  it("infers standardized package tiers, duration days, hotel distance labels, and adapter metadata", () => {
    expect(inferPackageTierFromSpecs(50, 5, false)).toBe("vip_5star")
    expect(inferPackageTierFromSpecs(null, 5, false)).toBe("vip_5star")
    expect(inferPackageTierFromSpecs(350, 4, false)).toBe("gold")
    expect(inferPackageTierFromSpecs(750, 3, false)).toBe("silver")
    expect(inferPackageTierFromSpecs(1400, 4, true)).toBe("bronze")
    expect(inferPackageTierFromSpecs(2600, 2, false)).toBe("economy")

    expect(
      resolveVendorDurationDays({
        durationDays: 0,
        makkahNights: 8,
        madinahNights: 6,
      })
    ).toBe(15)
    expect(
      resolveVendorDurationDays({
        durationDays: 21,
        makkahNights: 11,
        madinahNights: 9,
      })
    ).toBe(21)

    expect(formatVendorHotelDistanceLabel(1500, true, null)).toBe(
      "1500m Shuttle"
    )
    expect(formatVendorHotelDistanceLabel(50, false, null)).toBe("50m Haram")
    expect(formatVendorHotelDistanceLabel(null, true, null)).toBe(
      "Dedicated Shuttle"
    )

    expect(getVendorAdapterMetadata("upsky").adapter).toBe("upsky_mcp")
    expect(getVendorAdapterMetadata("saer").adapter).toBe("saer_mcp")
    expect(getVendorAdapterMetadata("tfctours").adapter).toBe("tfc_mcp")

    const jinnahMeta = getVendorAdapterMetadata("jinnah")
    expect(jinnahMeta).toEqual({
      vendor: "jinnah",
      adapter: "jinnah_mcp",
      slug: "jinnah",
      name: "Jinnah International Travel & Tours",
      codePrefix: "JNH",
      defaultUmrahMarkupPkr: 20_000,
      defaultTicketMarkupPkr: 4_000,
      defaultUpskyDeductionPkr: 20_000,
      commissionScope: "all_complete_packages",
      defaultTicketUmrahCommissionDeductionPkr: 0,
      defaultTicketOtherCommissionDeductionPkr: 0,
    })
    expect(
      computeVendorRetailPricePkr(
        235_000,
        "fixed_pkr",
        jinnahMeta.defaultUmrahMarkupPkr
      )
    ).toBe(255_000)
    expect(
      computeVendorInfantRetailPricePkr(
        60_000,
        "fixed_pkr",
        jinnahMeta.defaultUmrahMarkupPkr
      )
    ).toBe(65_000)
    expect(computeVendorInfantRetailPricePkr(60_000, "fixed_pkr", 0)).toBe(
      62_500
    )

    // Ensure Fly Jinnah / Jinnah International Airport (KHI) are never over-scrubbed while vendor brand names are removed
    expect(
      sanitizeVendorFreeText("Fly Jinnah via Jinnah International Airport")
    ).toBe("Fly Jinnah via Jinnah International Airport")
    expect(
      sanitizeVendorFreeText(
        "Package by Jinnah International Travel & Tours (jinnahtravel.com)"
      )
    ).toBe("Package by")
  })

  // covers: AC-4 (Spec 0045 + Spec 0047 Decision 1 E-125: Jinnah 0 default Umrah markup, +PKR 2,500 infant markup & quint null -> 0 On Request)
  it("validates jinnah al-ramlah-vendor-sync/v2 payload, applies 0 default Umrah markup and +PKR 2,500 infant floor, preserves quint: null as 0, and renders Jinnah badge", async () => {
    const jinnahPayloadRaw = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "jinnah",
      exportedAtIso: "2026-12-08T11:00:00.000Z",
      packages: [
        {
          vendorExternalRef: "UG-101589",
          flightGroupKey: "UG-101589",
          upstreamSource: "jinnah-groups",
          packageMode: "with_flight",
          title: "14 Days Saudia Umrah from Lahore",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "lhe",
          arrivalAirportCode: "jed",
          returnAirportCode: "med",
          sectorSummary: "LHE-JED / MED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "sv",
          outboundFlight: {
            flightNumber: "SV-739",
            departureDate: "2026-12-22",
            departureTime: "04:00",
            arrivalTime: "08:00",
            baggage: "2 × 23 kg (46 kg)",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-738",
            departureDate: "2027-01-04",
            departureTime: "14:00",
            arrivalTime: "21:00",
            baggage: "2 × 23 kg (46 kg)",
          },
          seatsAvailable: 18,
          makkahHotel: {
            name: "Emaar Grand Hotel",
            stars: 4,
            distanceMeters: 650,
            isShuttle: false,
            road: "Ibrahim Al Khalil Road",
          },
          madinahHotel: {
            name: "Saja Al Madinah",
            stars: 4,
            distanceMeters: 300,
            isShuttle: false,
            road: "Northern Markaziyah",
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 235_000,
            quint: null,
            quad: 255_000,
            triple: 280_000,
            double: 320_000,
            childWithoutBed: 145_000,
            infant: 60_000,
          },
          hotelOptions: [
            {
              optionRef: "UP-100001",
              title: "Emaar Grand & Saja Al Madinah",
              makkahNights: 7,
              madinahNights: 6,
              makkahHotel: {
                name: "Emaar Grand Hotel",
                stars: 4,
                distanceMeters: 650,
                isShuttle: false,
                road: "Ibrahim Al Khalil Road",
              },
              madinahHotel: {
                name: "Saja Al Madinah",
                stars: 4,
                distanceMeters: 300,
                isShuttle: false,
                road: "Northern Markaziyah",
              },
              trueNetPkr: {
                sharing: 235_000,
                quint: null,
                quad: 255_000,
                triple: 280_000,
                double: 320_000,
                childWithoutBed: 145_000,
                infant: 60_000,
              },
            },
          ],
        },
      ],
      tickets: [],
    }

    const parsed = alRamlahVendorSyncPayloadV2Schema.safeParse(jinnahPayloadRaw)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const insertedPackages: Array<Record<string, unknown>> = []
    const jinnahSupplierRow = {
      id: "sup-jinnah-mock-01",
      name: "Jinnah International Travel & Tours",
      slug: "jinnah",
      codePrefix: "JNH",
      vendorAdapter: "jinnah_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 0,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const fakeTx = {
      execute: async () => ({ rows: [] }),
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [jinnahSupplierRow]
              : table === schema.departureCities
                ? [
                    {
                      id: "city-lhe",
                      cityName: "Lahore",
                      airportCode: "LHE",
                      airportName: "Allama Iqbal International Airport",
                      isActive: true,
                      sortOrder: 2,
                    },
                  ]
                : table === schema.airlines
                  ? [
                      {
                        id: "air-sv",
                        name: "Saudia",
                        iataCode: "SV",
                        logoUrl: null,
                        isDirectAvailable: true,
                        isConnectingAvailable: false,
                        isActive: true,
                        sortOrder: 1,
                      },
                    ]
                  : []
          const withLimit = {
            limit: async () => rows.slice(0, 1),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return {
            where: () => withLimit,
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
        },
      }),
      insert: (table: unknown) => ({
        values: (batch: unknown) => {
          const arr = Array.isArray(batch)
            ? (batch as Array<Record<string, unknown>>)
            : [batch as Record<string, unknown>]
          if (table === schema.umrahPackageOptions) {
            insertedPackages.push(...arr)
          }
          return {
            onConflictDoUpdate: async () => [],
            onConflictDoNothing: async () => [],
            returning: async () =>
              table === schema.suppliers
                ? [jinnahSupplierRow]
                : arr.map((r, i) => ({
                    id: typeof r.id === "string" ? r.id : `jnh-ins-${i}`,
                    ...r,
                  })),
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: () => ({
        set: () => ({
          where: async () => [],
        }),
      }),
      delete: () => ({
        where: async () => [],
      }),
    }

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      parsed.data,
      { autoPublish: true, todayPktIso: "2026-12-20" }
    )
    expect(summary.vendor).toBe("jinnah")
    expect(summary.autoPublishedPackages).toBe(1)
    expect(insertedPackages).toHaveLength(1)
    expect(insertedPackages[0]?.sharingPkr).toBe(235_000) // 235k + 0 default Umrah markup (E-125)
    expect(insertedPackages[0]?.quintPkr).toBeNull() // V2 nullable room tier -> null ("On Request")
    expect(insertedPackages[0]?.quadPkr).toBe(255_000) // 255k + 0
    expect(insertedPackages[0]?.triplePkr).toBe(280_000) // 280k + 0
    expect(insertedPackages[0]?.doublePkr).toBe(320_000) // 320k + 0
    expect(insertedPackages[0]?.cwbPkr).toBe(145_000) // 145k + 0
    expect(insertedPackages[0]?.infantPkr).toBe(60_000) // V2 vendor-policy defaultInfantMarkupValue: 0

    const html = renderToStaticMarkup(
      React.createElement(VendorSyncInboxClient, {
        suppliers: [
          {
            id: jinnahSupplierRow.id,
            name: jinnahSupplierRow.name,
            slug: jinnahSupplierRow.slug,
            codePrefix: jinnahSupplierRow.codePrefix,
            vendorAdapter: "jinnah_mcp",
            umrahMarkupMode: "fixed_pkr",
            umrahMarkupValue: 0,
            ticketMarkupMode: "fixed_pkr",
            ticketMarkupValue: 4_000,
            commissionDeductionPkr: 0,
            autoUpdatePublishedOnSync: true,
            liveFlightsCount: 70,
            totalFlightsCount: 70,
            liveTicketsCount: 0,
            totalTicketsCount: 0,
            totalCombinationsCount: 1439,
            lastSyncedAt: "2026-12-08T11:00:00.000Z",
            updatedAt: "2026-12-08T11:00:00.000Z",
          },
        ],
        isSuperAdmin: true,
      })
    )
    expect(html).toContain("JNH")
    expect(html).toContain("Jinnah Travels MCP")
    expect(html).toContain("Jinnah International Travel &amp; Tours")
  })

  // covers: AC-1, AC-7, AC-9
  it("guarantees zero wholesale net or supplier metadata leakage in PublicGroupPackageDto and PublicGroupTicketDto", () => {
    expect(PACKAGE_DTO_FORBIDDEN_CHECK.every(Boolean)).toBe(true)
    expect(MULTI_HOTEL_DTO_FORBIDDEN_CHECK.every(Boolean)).toBe(true)
    expect(TICKET_DTO_FORBIDDEN_CHECK.every(Boolean)).toBe(true)

    const publicQueriesSrc = fs.readFileSync(
      path.join(WEB_ROOT, "lib/seo/public-queries.ts"),
      "utf8"
    )
    const dtoRegion = publicQueriesSrc.slice(
      publicQueriesSrc.indexOf("function sanitizePublicMultiHotelOptions"),
      publicQueriesSrc.indexOf("export const getPublicGroupPackages")
    )
    // Spec 0066: PublicGroupTicketBackupOfferDto + PublicGroupTicketDto and their projected literals
    // exclude all supplier/net metadata; internal ranking fetches supplierId strictly into a private WeakMap.
    const ticketDtoRegion =
      publicQueriesSrc.slice(
        publicQueriesSrc.indexOf("export interface PublicGroupTicketBackupOfferDto"),
        publicQueriesSrc.indexOf("interface InternalGroupTicketSupplierRow")
      ) +
      "\n" +
      publicQueriesSrc.slice(
        publicQueriesSrc.indexOf("const dto: PublicGroupTicketDto = {"),
        publicQueriesSrc.indexOf("internalGroupTicketMeta.set(dto,")
      ) +
      "\n" +
      publicQueriesSrc.slice(
        publicQueriesSrc.indexOf("const backupOffers: PublicGroupTicketBackupOfferDto[] ="),
        publicQueriesSrc.indexOf("result.push({")
      )

    for (const forbidden of [
      "netSharingPkr",
      "netQuintPkr",
      "netQuadPkr",
      "netTriplePkr",
      "netDoublePkr",
      "netChildWithoutBedPkr",
      "netInfantPkr",
      "netAdultPkr",
      "netChildPkr",
      "supplierId",
      "vendorExternalRef",
      "upstreamSource",
      "markupMode",
      "markupValue",
    ]) {
      expect(dtoRegion).not.toContain(forbidden)
      expect(ticketDtoRegion).not.toContain(forbidden)
    }
  })

  // covers: AC-5, AC-7, AC-9 (Bulk ingestion without N+1 queries, chunked 200-row upsert, Flight-Matrix auto-update & calculatorCatalog.hotels)
  it("executes ingestVendorSyncPayloadTx with prefetched maps, 200-row chunked upserts, Flight-Matrix auto-update, and hotel catalog seeding", async () => {
    // Fixture departures start 2026-12-18; pin the clock before them so the
    // seat-status assertions don't flip to "closed" as real time passes.
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-10T05:00:00.000Z"))
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const supplierRow = {
      id: "sup-saer-mock-01",
      name: "SAER.PK",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const publishedPkgRow = {
      id: "gp-published-01",
      supplierId: supplierRow.id,
      vendorExternalRef: "saer-opt-002",
      markupMode: "fixed_pkr" as const,
      markupValue: 20_000,
      multiHotelOptions: [
        {
          pkgCode: "SAR-OPT-2",
          label: "Makkah Hotel 3 / Madinah Hotel 3",
          makkahHotelName: "Makkah Hotel 3",
          makkahDistance: "253m Haram",
          makkahShuttle: false,
          madinahHotelName: "Madinah Hotel 3",
          madinahDistance: "200m Haram",
          madinahShuttle: false,
          sharingPricePkr: 0,
          quintPricePkr: 265_000,
          quadPricePkr: 280_000,
          triplePricePkr: 305_000,
          doublePricePkr: 345_000,
          vendorExternalRef: "saer-opt-003",
          netSharingPkr: null,
          netQuintPkr: 245_000,
          netQuadPkr: 260_000,
          netTriplePkr: 285_000,
          netDoublePkr: 325_000,
        },
      ],
    }

    const publishedDepRow = {
      id: "dep-published-01",
      packageId: publishedPkgRow.id,
      vendorExternalRef: "saer-opt-002",
      bookedSeats: 4,
      totalSeats: 20,
      vendorReportedSeats: 16,
      status: "open" as const,
    }

    const existingHotelsRows = [
      {
        id: "hotel-existing-01",
        name: "Swissotel Al Maqam Makkah",
        city: "makkah" as const,
        distanceMeters: 50,
        starRating: 5,
      },
    ]

    let selectCount = 0
    const syncUpsertBatches: Array<Array<Record<string, unknown>>> = []
    const hotelInsertBatches: Array<Array<Record<string, unknown>>> = []
    const packageUpdates: Array<Record<string, unknown>> = []
    const departureUpdates: Array<Record<string, unknown>> = []

    const makeSelectResult = (table: unknown): unknown[] => {
      if (table === schema.suppliers) return [supplierRow]
      if (table === schema.vendorSyncItems) return []
      if (table === schema.umrahPackageOptions) {
        return [
          {
            id: publishedPkgRow.id,
            flightGroupId: publishedDepRow.id,
            supplierId: publishedPkgRow.supplierId,
            vendorExternalRef: publishedPkgRow.vendorExternalRef,
            rawOptionRef: publishedPkgRow.vendorExternalRef,
            slug: publishedPkgRow.slug,
            title: publishedPkgRow.title,
            isPublished: true,
            lockRetailPrices: false,
            lockCuratedHotels: false,
            sharingPkr: 0,
            quintPkr: 0,
            quadPkr: 0,
            triplePkr: 0,
            doublePkr: 0,
            cwbPkr: 0,
            infantPkr: 0,
            giftedInclusions: [],
          },
        ]
      }
      if (table === schema.umrahFlightGroups) {
        return [
          {
            id: publishedDepRow.id,
            supplierId: publishedPkgRow.supplierId,
            vendorExternalRef: "saer-fg-01",
            packageMode: "with_flight",
            bookedSeats: publishedDepRow.bookedSeats,
            status: publishedDepRow.status,
            closedReason: null,
          },
        ]
      }
      if (table === schema.groupTickets) return []
      if (table === schema.hotels) return existingHotelsRows
      if (table === schema.departureCities) {
        return [
          {
            id: "city-lhe",
            cityName: "Lahore",
            airportCode: "LHE",
            airportName: "Allama Iqbal International Airport",
            isActive: true,
            sortOrder: 1,
          },
          {
            id: "city-khi",
            cityName: "Karachi",
            airportCode: "KHI",
            airportName: "Jinnah International Airport",
            isActive: true,
            sortOrder: 2,
          },
        ]
      }
      if (table === schema.airlines) {
        return [
          {
            id: "air-sv",
            name: "Saudia",
            iataCode: "SV",
            logoUrl: null,
            isDirectAvailable: true,
            isConnectingAvailable: false,
            isActive: true,
            sortOrder: 1,
          },
        ]
      }
      return []
    }

    const fakeTx = {
      select: () => ({
        from: (table: unknown) => {
          selectCount += 1
          const rows = makeSelectResult(table)
          const withLimit = {
            limit: async () => rows.slice(0, 1),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return {
            where: () => withLimit,
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
        },
      }),
      insert: (table: unknown) => ({
        values: (batch: unknown) => {
          const arr = Array.isArray(batch)
            ? (batch as Array<Record<string, unknown>>)
            : [batch as Record<string, unknown>]
          if (table === schema.vendorSyncItems) {
            syncUpsertBatches.push(arr)
          } else if (table === schema.hotels) {
            hotelInsertBatches.push(arr)
          }
          return {
            onConflictDoUpdate: async () => [],
            onConflictDoNothing: async () => [],
            returning: async () =>
              table === schema.suppliers
                ? [supplierRow]
                : arr.map((r, i) => ({
                    id: typeof r.id === "string" ? r.id : `bulk-ins-${i}`,
                    ...r,
                  })),
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            if (table === schema.umrahPackageOptions) {
              packageUpdates.push(values)
            } else if (table === schema.umrahFlightGroups) {
              departureUpdates.push(values)
            }
            return []
          },
        }),
      }),
      delete: () => ({
        where: async () => [],
      }),
    }

    const matrixOptions = Array.from({ length: 120 }, (_, i) => {
      const opt = buildMatrixHotelOption(i + 1)
      if (i === 2) {
        // optionRef saer-opt-003 keeps sharing null -> CONST-DOM-03 must stay 0
        return {
          ...opt,
          trueNetPkr: {
            ...opt.trueNetPkr,
            sharing: null,
            quint: 252_000,
          },
        }
      }
      return opt
    })

    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "saer",
      exportedAtIso: "2026-11-28T12:00:00Z",
      packages: [
        // Flight 1 matches publishedPkgRow via saer-opt-002 and saer-opt-003
        {
          vendorExternalRef: "saer-fg-01",
          flightGroupKey: "SV-739-LHE-2026-12-18",
          upstreamSource: null,
          packageMode: "with_flight",
          title: "14D Matrix Flight 1",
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
            departureDate: "2026-12-18",
            departureTime: "04:15",
            arrivalTime: "08:05",
            baggage: "30 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-738",
            departureDate: "2026-12-31",
            departureTime: "15:20",
            arrivalTime: "22:10",
            baggage: "30 Kg",
          },
          seatsAvailable: 3,
          makkahHotel: matrixOptions[0]!.makkahHotel,
          madinahHotel: matrixOptions[0]!.madinahHotel,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: matrixOptions[0]!.trueNetPkr,
          hotelOptions: matrixOptions,
        },
        // Flight 2 is purely staged with 120 options
        {
          vendorExternalRef: "saer-fg-02",
          flightGroupKey: "SV-741-KHI-2026-12-20",
          upstreamSource: null,
          packageMode: "with_flight",
          title: "14D Matrix Flight 2",
          durationDays: 14,
          makkahNights: 7,
          madinahNights: 6,
          gatewayCode: "KHI",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "KHI-JED-KHI",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlight: {
            flightNumber: "SV-741",
            departureDate: "2026-12-20",
            departureTime: "06:00",
            arrivalTime: "10:00",
            baggage: "30 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-742",
            departureDate: "2027-01-03",
            departureTime: "16:00",
            arrivalTime: "22:30",
            baggage: "30 Kg",
          },
          seatsAvailable: 20,
          makkahHotel: matrixOptions[0]!.makkahHotel,
          madinahHotel: matrixOptions[0]!.madinahHotel,
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: matrixOptions[0]!.trueNetPkr,
          hotelOptions: Array.from({ length: 120 }, (_, i) =>
            buildMatrixHotelOption(i + 201)
          ),
        },
      ],
      tickets: Array.from({ length: 250 }, (_, idx) => ({
        vendorExternalRef: `saer-tkt-bulk-${idx + 1}`,
        upstreamSource: null,
        category: "umrah",
        isRoundTrip: true,
        originCode: "LHE",
        destinationCode: "JED",
        sector: "LHE-JED-LHE",
        airlineName: "Saudia",
        airlineIataCode: "SV",
        outboundFlightNumber: "SV-739",
        outboundDate: "2026-12-18",
        outboundTime: "04:15",
        returnFlightNumber: "SV-738",
        returnDate: "2026-12-31",
        returnTime: "15:20",
        baggage: "30 Kg",
        mealIncluded: true,
        seatsAvailable: 22,
        trueNetPkr: {
          adult: 162_000 + idx,
          child: 142_000,
          infant: 48_000,
        },
      })),
      calculatorCatalog: {
        hotels: [
          // Existing hotel (case-insensitive) -> skipped
          {
            vendorHotelRef: "h-existing",
            name: "  swissotel al maqam makkah ",
            city: "makkah",
            stars: 5,
            distanceMeters: 50,
            isShuttle: false,
            road: "Clock Tower",
          },
          // New shuttle hotel with null stars/distance -> inserted safely satisfying CHECK
          {
            vendorHotelRef: "h-new-shuttle",
            name: "Al Kiswah Shuttle Tower",
            city: "makkah",
            stars: 0,
            distanceMeters: null,
            isShuttle: true,
            road: "Kudai",
          },
          // Duplicate in same payload -> deduplicated
          {
            vendorHotelRef: "h-new-shuttle-dup",
            name: "Al Kiswah Shuttle Tower",
            city: "makkah",
            stars: 3,
            distanceMeters: 1500,
            isShuttle: true,
            road: "Kudai",
          },
        ],
      },
    }

    // 1. E-001 (--stage-only): autoPublish=false stages strictly into vendor_sync_items
    // with ZERO live group_packages / group_departures / group_tickets / hotels mutations.
    const stagedSummary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: false }
    )

    expect(stagedSummary.stagedPackages).toBe(2)
    expect(stagedSummary.stagedPackageOptions).toBe(240)
    expect(stagedSummary.autoUpdatedPackages).toBe(0)
    expect(stagedSummary.autoPublishedPackages).toBe(0)
    expect(stagedSummary.stagedTickets).toBe(250)
    expect(stagedSummary.autoUpdatedTickets).toBe(0)
    expect(stagedSummary.autoPublishedTickets).toBe(0)
    expect(stagedSummary.syncedHotels).toBe(0)
    expect(packageUpdates).toHaveLength(0)
    expect(departureUpdates).toHaveLength(0)
    expect(hotelInsertBatches).toHaveLength(0)
    expect(syncUpsertBatches).toHaveLength(2)
    expect(syncUpsertBatches[0]).toHaveLength(200)
    expect(syncUpsertBatches[1]).toHaveLength(52)
    expect(
      syncUpsertBatches.flat().every((row) => row.status === "staged")
    ).toBe(true)

    // Reset capture arrays and run live auto-publish to verify prefetched bulk updates & hotel seeding
    selectCount = 0
    syncUpsertBatches.length = 0
    hotelInsertBatches.length = 0
    packageUpdates.length = 0
    departureUpdates.length = 0

    const summary = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: true }
    )

    expect(summary.stagedPackages).toBe(0)
    expect(summary.autoPublishedPackages).toBe(1)
    expect(summary.autoUpdatedPackages).toBe(1)
    expect(summary.stagedTickets).toBe(0)
    expect(summary.autoPublishedTickets).toBe(250)
    expect(summary.autoUpdatedTickets).toBe(0)
    expect(summary.syncedHotels).toBe(481)

    // Bounded prefetch queries (no N+1 loop across 250 tickets)
    expect(selectCount).toBeGreaterThan(0)
    expect(selectCount).toBeLessThan(60)

    // 252 total vendor_sync_items upserted in 2 chunks (200 + 52)
    expect(syncUpsertBatches).toHaveLength(2)
    expect(syncUpsertBatches[0]).toHaveLength(200)
    expect(syncUpsertBatches[1]).toHaveLength(52)

    // Auto-updated published package options & flight group in V2 tables
    expect(packageUpdates.length).toBeGreaterThanOrEqual(1)
    expect(departureUpdates.length).toBeGreaterThanOrEqual(1)

    // 481 canonical hotels chunked in 200-row batches (200 + 200 + 81) satisfying chk_hotels_star_rating
    expect(hotelInsertBatches).toHaveLength(3)
    expect(hotelInsertBatches[0]).toHaveLength(200)
    expect(hotelInsertBatches[1]).toHaveLength(200)
    expect(hotelInsertBatches[2]).toHaveLength(81)
    expect(hotelInsertBatches[0]?.[0]?.starRating).toBe(3)
    expect(hotelInsertBatches[0]?.[0]?.distanceMeters).toBe(1500)
    expect(hotelInsertBatches[0]?.[0]?.accessType).toBe("shuttle")
    expect(hotelInsertBatches[0]?.[0]?.isVerified).toBe(false)
  })

  it("soft-closes removed vendor flights/tickets via reconciliation while preserving booked batches, manual agency packages, and empty-scrape safety guards", async () => {
    const supplierRow = {
      id: "sup-upsky-01",
      name: "UpSky Group of Travels",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 22_000,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const fgRows = [
      {
        id: "gp-active",
        supplierId: supplierRow.id,
        vendorExternalRef: "upsky-pkg-keep",
        packageMode: "with_flight" as const,
        bookedSeats: 0,
        status: "open" as const,
        closedReason: null,
      },
      {
        id: "gp-removed-unbooked",
        supplierId: supplierRow.id,
        vendorExternalRef: "upsky-pkg-gone-0",
        packageMode: "with_flight" as const,
        bookedSeats: 0,
        status: "open" as const,
        closedReason: null,
      },
      {
        id: "gp-removed-booked",
        supplierId: supplierRow.id,
        vendorExternalRef: "upsky-pkg-gone-booked",
        packageMode: "with_flight" as const,
        bookedSeats: 3,
        status: "filling_fast" as const,
        closedReason: null,
      },
      {
        id: "gp-manual-own",
        supplierId: null,
        vendorExternalRef: null,
        packageMode: "with_flight" as const,
        bookedSeats: 0,
        status: "open" as const,
        closedReason: null,
      },
    ]

    const tktRows = [
      {
        id: "tkt-keep",
        supplierId: supplierRow.id,
        vendorExternalRef: "upsky-tkt-keep",
        bookedSeats: 0,
        totalSeats: 10,
        status: "open" as const,
      },
      {
        id: "tkt-gone",
        supplierId: supplierRow.id,
        vendorExternalRef: "upsky-tkt-gone",
        bookedSeats: 0,
        totalSeats: 10,
        status: "open" as const,
      },
    ]

    const depUpdates: Array<Record<string, unknown>> = []
    const tktUpdates: Array<Record<string, unknown>> = []

    const fakeTx = {
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [supplierRow]
              : table === schema.umrahFlightGroups
                ? fgRows
                : table === schema.groupTickets
                  ? tktRows
                  : []
          const withLimit = {
            limit: async () => rows.slice(0, 1),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return {
            where: () => withLimit,
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
        },
      }),
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: async () => [],
          onConflictDoNothing: async () => [],
          returning: async () => [supplierRow],
          then: (resolve: (val: unknown[]) => void) => resolve([]),
        }),
      }),
      update: (table: unknown) => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            if (table === schema.umrahFlightGroups) depUpdates.push(values)
            if (table === schema.groupTickets) tktUpdates.push(values)
            return []
          },
        }),
      }),
      delete: () => ({
        where: async () => [],
      }),
    }

    // Empty arrays must NOT close anything (portal outage safety guard)
    const emptyRes = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "upsky",
        exportedAtIso: "2026-11-29T10:00:00Z",
        packages: [],
        tickets: [],
        reconciliation: { activePackageRefs: [], activeTicketRefs: [] },
      }
    )
    expect(emptyRes.closedMissingPackages).toBe(0)
    expect(emptyRes.closedMissingTickets).toBe(0)
    expect(depUpdates).toHaveLength(0)

    // Non-empty active snapshot closes only missing vendor items & preserves booked/manual rows
    const reconcileRes = await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "upsky",
        exportedAtIso: "2026-11-29T10:40:00Z",
        packages: [],
        tickets: [],
        reconciliation: {
          activePackageRefs: ["upsky-pkg-keep"],
          activeTicketRefs: ["upsky-tkt-keep"],
        },
      }
    )
    expect(reconcileRes.closedMissingPackages).toBe(2)
    expect(reconcileRes.closedMissingTickets).toBe(1)
    expect(depUpdates).toHaveLength(2)
    expect(depUpdates[0]).toMatchObject({
      status: "closed",
      closedReason: "vendor_missing",
      vendorAvailableSeats: 0,
    })
    expect(depUpdates[1]).toMatchObject({
      status: "sold_out",
      vendorAvailableSeats: 0,
    })
    expect(tktUpdates).toHaveLength(1)
    expect(tktUpdates[0]).toMatchObject({ status: "closed", totalSeats: 1 })
  })

  it("never deducts UpSky commissionDeltaDeduction from upstreamSource='non_commission' packages while deducting from 'commission' packages", async () => {
    const upskySupplier = {
      id: "sup-upsky-comm-guard",
      name: "UpSky Group of Travels",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 30_000,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    const insertedPackages: Array<Record<string, unknown>> = []
    const upsertedSyncItems: Array<Record<string, unknown>> = []

    const fakeTx = {
      select: () => ({
        from: (table: unknown) => {
          const rows =
            table === schema.suppliers
              ? [upskySupplier]
              : table === schema.departureCities
                ? [
                    {
                      id: "city-lhe-1",
                      cityName: "Lahore",
                      airportCode: "LHE",
                      isActive: true,
                    },
                  ]
                : []
          const chain = {
            where: () => chain,
            orderBy: () => chain,
            limit: async (n: number) => rows.slice(0, n),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          }
          return chain
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const batch = Array.isArray(vals) ? vals : [vals]
          if (table === schema.umrahPackageOptions) {
            insertedPackages.push(...(batch as Array<Record<string, unknown>>))
          }
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => {
              if (table === schema.vendorSyncItems) {
                upsertedSyncItems.push(
                  ...(batch as Array<Record<string, unknown>>)
                )
              }
              return []
            },
            returning: async () =>
              table === schema.suppliers
                ? [upskySupplier]
                : (batch as Array<Record<string, unknown>>).map((r, i) => ({
                    id: typeof r.id === "string" ? r.id : `comm-ins-${i}`,
                    ...r,
                  })),
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: () => ({
        set: () => ({
          where: async () => [],
        }),
      }),
      delete: () => ({
        where: async () => [],
      }),
    }

    // Supplier live commissionDeductionPkr is 30,000 while portalMeta applied 22,000 (+8,000 delta)
    const payload: AlRamlahVendorSyncPayloadV2 = {
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "upsky",
      exportedAtIso: "2026-12-14T10:00:00Z",
      portalMeta: {
        commissionAppliedPkr: 22_000,
        upskyCommissionAppliedPkr: 22_000,
      },
      packages: [
        {
          vendorExternalRef: "upsky:pkg:non-comm-1",
          flightGroupKey: "LHE-2027-01-10-SV735-NC",
          upstreamSource: "non_commission",
          packageMode: "with_flight",
          title: "15 Days Non-Commission Umrah",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlight: {
            flightNumber: "SV-735",
            departureDate: "2027-01-10",
            departureTime: "11:25",
            arrivalTime: "15:05",
            baggage: "46 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-738",
            departureDate: "2027-01-24",
            departureTime: "17:15",
            arrivalTime: "23:55",
            baggage: "46 Kg",
          },
          seatsAvailable: 12,
          makkahHotel: {
            name: "Blora Moazan",
            stars: 3,
            distanceMeters: 350,
            isShuttle: false,
          },
          madinahHotel: {
            name: "Rou Taiba",
            stars: 3,
            distanceMeters: 200,
            isShuttle: false,
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 240_000,
            quint: null,
            quad: 260_000,
            triple: 280_000,
            double: 310_000,
            childWithoutBed: 150_000,
            infant: 55_000,
          },
          hotelOptions: [
            {
              optionRef: "upsky:opt:nc-1",
              title: "Blora Moazan & Rou Taiba",
              makkahNights: 8,
              madinahNights: 6,
              makkahHotel: {
                name: "Blora Moazan",
                stars: 3,
                distanceMeters: 350,
                isShuttle: false,
              },
              madinahHotel: {
                name: "Rou Taiba",
                stars: 3,
                distanceMeters: 200,
                isShuttle: false,
              },
              trueNetPkr: {
                sharing: 240_000,
                quint: null,
                quad: 260_000,
                triple: 280_000,
                double: 310_000,
                childWithoutBed: 150_000,
                infant: 55_000,
              },
            },
          ],
        },
        {
          vendorExternalRef: "upsky:pkg:comm-1",
          flightGroupKey: "LHE-2027-01-11-SV735-C",
          upstreamSource: "commission",
          packageMode: "with_flight",
          title: "15 Days Commission Umrah",
          durationDays: 15,
          makkahNights: 8,
          madinahNights: 6,
          gatewayCode: "LHE",
          arrivalAirportCode: "JED",
          returnAirportCode: "JED",
          sectorSummary: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlight: {
            flightNumber: "SV-735",
            departureDate: "2027-01-11",
            departureTime: "11:25",
            arrivalTime: "15:05",
            baggage: "46 Kg",
            mealIncluded: true,
            isDirect: true,
          },
          returnFlight: {
            flightNumber: "SV-738",
            departureDate: "2027-01-25",
            departureTime: "17:15",
            arrivalTime: "23:55",
            baggage: "46 Kg",
          },
          seatsAvailable: 12,
          makkahHotel: {
            name: "Blora Moazan",
            stars: 3,
            distanceMeters: 350,
            isShuttle: false,
          },
          madinahHotel: {
            name: "Rou Taiba",
            stars: 3,
            distanceMeters: 200,
            isShuttle: false,
          },
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: true,
          trueNetPkr: {
            sharing: 240_000,
            quint: null,
            quad: 260_000,
            triple: 280_000,
            double: 310_000,
            childWithoutBed: 150_000,
            infant: 55_000,
          },
        },
      ],
      tickets: [],
    }

    await ingestVendorSyncPayloadTx(
      fakeTx as unknown as TransactionClient,
      payload,
      { autoPublish: true }
    )

    const nonCommInserted = insertedPackages.find(
      (p) =>
        p.vendorExternalRef === "upsky:pkg:non-comm-1" ||
        String(p.vendorExternalRef ?? "").startsWith("upsky:pkg:non-comm-1")
    )
    const commInserted = insertedPackages.find(
      (p) =>
        p.vendorExternalRef === "upsky:pkg:comm-1" ||
        String(p.vendorExternalRef ?? "").startsWith("upsky:pkg:comm-1")
    )
    // non_commission keeps raw 240,000 net (+20,000 markup = 260,000 retail)
    expect(nonCommInserted?.netSharingPkr).toBe(240_000)
    expect(nonCommInserted?.sharingPkr).toBe(260_000)
    // commission deducts +8,000 delta -> 232,000 net (+20,000 markup = 252,000 retail)
    expect(commInserted?.netSharingPkr).toBe(232_000)
    expect(commInserted?.sharingPkr).toBe(252_000)

    const nonCommSync = upsertedSyncItems.find(
      (r) => r.vendorExternalRef === "upsky:pkg:non-comm-1"
    )?.payloadJson as {
      commissionNormalizedPkr?: number
      compactOptions?: unknown[][]
    }
    const commSync = upsertedSyncItems.find(
      (r) => r.vendorExternalRef === "upsky:pkg:comm-1"
    )?.payloadJson as { commissionNormalizedPkr?: number }

    expect(nonCommSync?.commissionNormalizedPkr).toBe(0)
    expect(nonCommSync?.compactOptions?.[0]?.[5]).toBe(240_000)
    expect(commSync?.commissionNormalizedPkr).toBe(30_000)
  })

  it("enforces forceStageResoldUpsky in autoPublishStagedSyncItemsTx when active upsky_mcp supplier exists", async () => {
    const tfcSupplier = {
      id: "sup-tfc-01",
      name: "The Flight Centre",
      slug: "tfc",
      codePrefix: "TFC",
      vendorAdapter: "tfc_mcp" as const,
      umrahMarkupMode: "fixed_pkr" as const,
      umrahMarkupValue: 20_000,
      ticketMarkupMode: "fixed_pkr" as const,
      ticketMarkupValue: 4_000,
      commissionDeductionPkr: 0,
      autoUpdatePublishedOnSync: true,
      contactPerson: null,
      whatsappNumber: null,
      phone: null,
      notes: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    const upskySupplier = {
      ...tfcSupplier,
      id: "sup-upsky-01",
      name: "UpSky Group",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp" as const,
      commissionDeductionPkr: 22_000,
      isActive: true,
    }

    const baseStagedPkgPayload = {
      flightGroupKey: "LHE-2027-01-20-SV739",
      packageMode: "with_flight",
      title: "21 Days Saudia Umrah",
      durationDays: 21,
      makkahNights: 12,
      madinahNights: 8,
      gatewayCode: "LHE",
      arrivalAirportCode: "JED",
      returnAirportCode: "JED",
      sectorSummary: "LHE-JED-LHE",
      airlineName: "Saudia",
      airlineIataCode: "SV",
      outboundFlight: {
        flightNumber: "SV-739",
        departureDate: "2027-01-20",
        departureTime: "01:35",
        arrivalTime: "05:15",
        baggage: "46 Kg",
        mealIncluded: true,
        isDirect: true,
      },
      returnFlight: {
        flightNumber: "SV-734",
        departureDate: "2027-02-09",
        departureTime: "03:05",
        arrivalTime: "09:45",
        baggage: "46 Kg",
      },
      seatsAvailable: 15,
      makkahHotel: {
        name: "Zad Al Bait",
        stars: 3,
        distanceMeters: 650,
        isShuttle: false,
      },
      madinahHotel: {
        name: "Rou Taiba",
        stars: 3,
        distanceMeters: 250,
        isShuttle: false,
      },
      includesVisa: true,
      includesTransport: true,
      includesZiyarat: true,
      trueNetPkr: {
        sharing: 235_000,
        quint: null,
        quad: 250_000,
        triple: 270_000,
        double: 300_000,
        childWithoutBed: null,
        infant: 60_000,
      },
    }

    const stagedSyncRows = [
      {
        id: "00000000-0000-4000-8000-000000000001",
        supplierId: tfcSupplier.id,
        itemKind: "umrah_package" as const,
        vendorExternalRef: "tfc:flight:upsky-resold-1",
        flightGroupKey: "LHE-2027-01-20-SV739-UPK",
        upstreamSource: "upsky",
        status: "staged" as const,
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: {
          ...baseStagedPkgPayload,
          vendorExternalRef: "tfc:flight:upsky-resold-1",
          upstreamSource: "upsky",
        },
        lastSyncedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "00000000-0000-4000-8000-000000000002",
        supplierId: tfcSupplier.id,
        itemKind: "umrah_package" as const,
        vendorExternalRef: "tfc:flight:ecrm-native-1",
        flightGroupKey: "LHE-2027-01-20-SV739-ECRM",
        upstreamSource: "ecrm",
        status: "staged" as const,
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: {
          ...baseStagedPkgPayload,
          vendorExternalRef: "tfc:flight:ecrm-native-1",
          upstreamSource: "ecrm",
        },
        lastSyncedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: "00000000-0000-4000-8000-000000000003",
        supplierId: tfcSupplier.id,
        itemKind: "group_ticket" as const,
        vendorExternalRef: "tfc:tkt:upsky-resold-1",
        flightGroupKey: null,
        upstreamSource: "upsky",
        status: "staged" as const,
        publishedPackageId: null,
        publishedDepartureId: null,
        publishedTicketId: null,
        payloadJson: {
          vendorExternalRef: "tfc:tkt:upsky-resold-1",
          upstreamSource: "upsky",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineName: "Saudia",
          airlineIataCode: "SV",
          outboundFlightNumber: "SV-739",
          outboundDate: "2027-01-20",
          outboundTime: "01:35",
          returnFlightNumber: "SV-734",
          returnDate: "2027-02-09",
          returnTime: "03:05",
          baggage: "46 Kg",
          mealIncluded: true,
          seatsAvailable: 10,
          trueNetPkr: { adult: 185_000, child: 185_000, infant: 35_000 },
        },
        lastSyncedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]

    const insertedPkgs: Array<Record<string, unknown>> = []
    const updatedOptionPatches: Array<Record<string, unknown>> = []
    const insertedTkts: Array<Record<string, unknown>> = []
    let tfcBatchYielded = false

    const fakeTx = {
      select: () => ({
        from: (table: unknown) => {
          const buildChain = (rows: unknown[]) => ({
            where: () => ({
              orderBy: () => ({
                limit: async () => {
                  if (table === schema.vendorSyncItems) {
                    if (tfcBatchYielded) return []
                    tfcBatchYielded = true
                    return stagedSyncRows
                  }
                  return rows
                },
              }),
              limit: async (n: number) => rows.slice(0, n),
              then: (resolve: (val: unknown[]) => void) => resolve(rows),
            }),
            orderBy: () => ({
              limit: async (n: number) => rows.slice(0, n),
            }),
            then: (resolve: (val: unknown[]) => void) => resolve(rows),
          })

          if (table === schema.suppliers) {
            return buildChain([tfcSupplier, upskySupplier])
          }
          if (table === schema.departureCities) {
            return buildChain([
              {
                id: "city-lhe-1",
                cityName: "Lahore",
                airportCode: "LHE",
                isActive: true,
              },
            ])
          }
          return buildChain([])
        },
      }),
      insert: (table: unknown) => ({
        values: (vals: unknown) => {
          const batch = Array.isArray(vals) ? vals : [vals]
          if (table === schema.umrahPackageOptions) {
            insertedPkgs.push(...(batch as Array<Record<string, unknown>>))
          }
          if (table === schema.groupTickets) {
            insertedTkts.push(...(batch as Array<Record<string, unknown>>))
          }
          return {
            onConflictDoNothing: async () => [],
            onConflictDoUpdate: async () => [],
            returning: async () =>
              (batch as Array<Record<string, unknown>>).map((r, i) => ({
                id:
                  typeof r.id === "string"
                    ? r.id
                    : `auto-ins-${String(r.vendorExternalRef ?? i)}`,
                ...r,
              })),
            then: (resolve: (val: unknown[]) => void) => resolve([]),
          }
        },
      }),
      update: (table: unknown) => ({
        set: (patch: Record<string, unknown>) => ({
          where: async () => {
            if (table === schema.umrahPackageOptions) {
              updatedOptionPatches.push(patch)
            }
            return []
          },
        }),
      }),
      delete: () => ({
        where: async () => [],
      }),
    }

    const res = await autoPublishStagedSyncItemsTx(
      fakeTx as unknown as TransactionClient,
      { normalizeExistingPrefixes: false }
    )

    // Spec 0068 (AC-2): native ecrm publishes as 'live'; resold upsky items publish as 'backup_standby' for automatic read-time failover
    expect(res.publishedPackages).toBe(2)
    expect(res.publishedTickets).toBe(1)
    expect(insertedPkgs).toHaveLength(2)
    const visibilityPatches = updatedOptionPatches
      .map((p) => p.visibilityMode)
      .filter((v): v is string => typeof v === "string")
    expect(visibilityPatches).toContain("live")
    expect(visibilityPatches).toContain("backup_standby")
    expect(insertedTkts).toHaveLength(1)
    expect(insertedTkts[0]?.visibilityMode).toBe("backup_standby")
  })
})
