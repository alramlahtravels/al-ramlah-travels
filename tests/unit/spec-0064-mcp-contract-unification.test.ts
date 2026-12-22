// covers: AC-1, AC-2, AC-3, AC-4, AC-5
import "../setup/hermetic-env"
import { describe, expect, it } from "vitest"
import {
  compactVendorPackagePayloadForStorage,
  expandVendorPayloadHotelOptions,
  hydrateStoredVendorPackagePayload,
  type CompactHotelOptionTuple,
  type CompactHotelTuple,
} from "@/lib/domain/vendor-sync-compact"
import {
  alRamlahVendorSyncPayloadV2Schema,
  type AlRamlahVendorSyncHotelV2,
  type AlRamlahVendorSyncPackageV2,
  type AlRamlahVendorSyncStayLegV2,
  type AlRamlahVendorSyncTicketV2,
} from "@/lib/validations/vendor-sync"
import {
  UPSKY_TICKET_ROTATION_CATEGORIES,
  filterPayloadDepartureDates,
  resolveVendorMcpConfigs,
} from "@/lib/vendor-sync-runner"

const MAK_MAD_MAK_STAYS: AlRamlahVendorSyncStayLegV2[] = [
  {
    leg: 1,
    city: "makkah",
    hotelName: "Swissotel Al Maqam",
    stars: 5,
    distanceMeters: 50,
    isShuttle: false,
    orSimilar: false,
    nights: 4,
  },
  {
    leg: 2,
    city: "madinah",
    hotelName: "Anwar Al Madinah Movenpick",
    stars: 5,
    distanceMeters: 120,
    isShuttle: false,
    orSimilar: true,
    nights: 5,
  },
  {
    leg: 3,
    city: "makkah",
    hotelName: "Swissotel Al Maqam",
    stars: 5,
    distanceMeters: 50,
    isShuttle: false,
    orSimilar: false,
    nights: 5,
  },
]

function makeHotel(
  overrides?: Partial<AlRamlahVendorSyncHotelV2>
): AlRamlahVendorSyncHotelV2 {
  return {
    name: "Al Kiswah Towers",
    stars: 4,
    distanceMeters: 800,
    isShuttle: false,
    road: "Al Taysir",
    ...overrides,
  }
}

function makeBasePackage(
  overrides?: Partial<AlRamlahVendorSyncPackageV2>
): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "PKG-0064-1",
    flightGroupKey: "upsky:flight:SV701:2026-12-28",
    upstreamSource: null,
    packageMode: "with_flight",
    title: "14 Nights Umrah Package",
    durationDays: 15,
    makkahNights: 9,
    madinahNights: 5,
    gatewayCode: "LHE",
    arrivalAirportCode: "JED",
    returnAirportCode: "MED",
    sectorSummary: "LHE-JED / MED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlight: {
      flightNumber: "SV701",
      departureDate: "2026-12-28",
      departureTime: "04:15",
      arrivalTime: "08:05",
      arrivesNextDay: false,
      baggage: "46 KG",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV702",
      departureDate: "2027-01-11",
      departureTime: "16:20",
      arrivalTime: "23:10",
      arrivesNextDay: false,
      baggage: "46 KG",
    },
    seatsAvailable: 20,
    makkahHotel: makeHotel(),
    madinahHotel: makeHotel({
      name: "Emaar Royal Hotel",
      stars: 4,
      distanceMeters: 250,
      road: "Markazia",
    }),
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    trueNetPkr: {
      sharing: 245_000,
      quint: 255_000,
      quad: 265_000,
      triple: 280_000,
      double: 310_000,
      childWithoutBed: 185_000,
      infant: 72_000,
    },
    ...overrides,
  }
}

function makeBaseTicket(
  overrides?: Partial<AlRamlahVendorSyncTicketV2>
): AlRamlahVendorSyncTicketV2 {
  return {
    vendorExternalRef: "TKT-0064-1",
    upstreamSource: null,
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineName: "Saudia",
    airlineIataCode: "SV",
    outboundFlightNumber: "SV701",
    outboundDate: "2026-12-28",
    outboundTime: "04:15",
    returnFlightNumber: "SV702",
    returnDate: "2027-01-11",
    returnTime: "16:20",
    baggage: "46 KG",
    mealIncluded: true,
    seatsAvailable: 14,
    trueNetPkr: {
      adult: 148_000,
      child: 148_000,
      infant: 42_000,
    },
    ...overrides,
  }
}

describe("Spec 0064 — 4-MCP Data-Integrity & Contract Unification", () => {
  describe("AC-1: CompactHotelTuple v2 & CompactHotelOptionTuple lossless round-trip", () => {
    it("round-trips extended hotel fields and 3-leg MAK->MAD->MAK stays[] with and without titleOverride", () => {
      const richMakkah = makeHotel({
        name: "Swissotel Al Maqam",
        stars: 5,
        distanceMeters: 50,
        road: "Abraj Al Bait",
        orSimilar: true,
        googleMapsUrl: "https://maps.google.com/?q=21.4189,39.8257",
        latitude: 21.4189,
        longitude: 39.8257,
        vendorHotelRef: "UPK-HTL-MAK-001",
      })
      const richMadinah = makeHotel({
        name: "Anwar Al Madinah Movenpick",
        stars: 5,
        distanceMeters: 120,
        road: "Central Area",
        orSimilar: false,
        googleMapsUrl: "https://maps.google.com/?q=24.4701,39.6091",
        latitude: 24.4701,
        longitude: 39.6091,
        vendorHotelRef: "UPK-HTL-MAD-002",
      })
      const pkg = makeBasePackage({
        stays: MAK_MAD_MAK_STAYS,
        hotelOptions: [
          {
            optionRef: "opt-with-title",
            title: "Ramadan Split-Stay Executive",
            makkahNights: 9,
            madinahNights: 5,
            makkahHotel: richMakkah,
            madinahHotel: richMadinah,
            stays: MAK_MAD_MAK_STAYS,
            trueNetPkr: {
              sharing: 280_000,
              quint: 290_000,
              quad: 300_000,
              triple: 320_000,
              double: 360_000,
              childWithoutBed: 210_000,
              infant: 72_000,
            },
          },
          {
            optionRef: "opt-default-title",
            title: `${richMakkah.name} & ${richMadinah.name}`,
            makkahNights: 9,
            madinahNights: 5,
            makkahHotel: richMakkah,
            madinahHotel: richMadinah,
            stays: MAK_MAD_MAK_STAYS,
            trueNetPkr: {
              sharing: 290_000,
              quint: 300_000,
              quad: 310_000,
              triple: 330_000,
              double: 370_000,
              childWithoutBed: 215_000,
              infant: 72_000,
            },
          },
        ],
      })

      const compacted = compactVendorPackagePayloadForStorage(pkg)
      const compactHotels = compacted.compactHotels as CompactHotelTuple[]
      const compactOptions = compacted.compactOptions as CompactHotelOptionTuple[]

      expect(compactHotels).toHaveLength(2)
      expect(compactHotels[0]).toEqual([
        "Swissotel Al Maqam",
        5,
        50,
        0,
        "Abraj Al Bait",
        1,
        "https://maps.google.com/?q=21.4189,39.8257",
        21.4189,
        39.8257,
        "UPK-HTL-MAK-001",
      ])
      expect(compactOptions[0]?.[12]).toBe("Ramadan Split-Stay Executive")
      expect(compactOptions[0]?.[13]).toEqual(MAK_MAD_MAK_STAYS)
      expect(compactOptions[1]?.[12]).toBeNull()
      expect(compactOptions[1]?.[13]).toEqual(MAK_MAD_MAK_STAYS)

      const expanded = expandVendorPayloadHotelOptions(compacted)
      expect(expanded).toHaveLength(2)
      expect(expanded[0]?.title).toBe("Ramadan Split-Stay Executive")
      expect(expanded[0]?.makkahHotel).toEqual(richMakkah)
      expect(expanded[0]?.madinahHotel).toEqual(richMadinah)
      expect(expanded[0]?.stays).toEqual(MAK_MAD_MAK_STAYS)
      expect(expanded[1]?.title).toBe(
        "Swissotel Al Maqam & Anwar Al Madinah Movenpick"
      )
      expect(expanded[1]?.stays).toEqual(MAK_MAD_MAK_STAYS)

      const hydrated = hydrateStoredVendorPackagePayload(compacted)
      expect(hydrated).not.toBeNull()
      const parsedPayload = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "upsky",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        packages: [hydrated],
        tickets: [],
      })
      expect(parsedPayload.success).toBe(true)
    })

    it("trims trailing nulls so a plain 5-field hotel stays a 5-element tuple", () => {
      const plainMakkah = makeHotel()
      const pkg = makeBasePackage({
        hotelOptions: [
          {
            optionRef: "opt-plain",
            title: plainMakkah.name,
            makkahNights: 14,
            madinahNights: 0,
            makkahHotel: plainMakkah,
            madinahHotel: null,
            trueNetPkr: {
              sharing: 210_000,
              quint: null,
              quad: 225_000,
              triple: 240_000,
              double: 265_000,
              childWithoutBed: 160_000,
              infant: 72_000,
            },
          },
        ],
      })

      const compacted = compactVendorPackagePayloadForStorage(pkg)
      const compactHotels = compacted.compactHotels as CompactHotelTuple[]
      const compactOptions = compacted.compactOptions as CompactHotelOptionTuple[]

      expect(compactHotels).toHaveLength(1)
      expect(compactHotels[0]).toHaveLength(5)
      expect(compactHotels[0]).toEqual([
        "Al Kiswah Towers",
        4,
        800,
        0,
        "Al Taysir",
      ])
      expect(compactOptions[0]).toHaveLength(12)
    })

    it("hydrates legacy 5-element compactHotels and 12-element compactOptions without error", () => {
      const legacyStored = {
        ...makeBasePackage(),
        hotelOptions: undefined,
        compactHotels: [
          ["Al Shohada Hotel", 5, 450, 0, "Ajyad"],
          ["Saja Al Madinah", 4, 300, 0, "Markazia"],
        ],
        compactOptions: [
          [
            "legacy-opt-1",
            0,
            1,
            7,
            7,
            230_000,
            240_000,
            250_000,
            270_000,
            305_000,
            175_000,
            70_000,
          ],
        ],
      }

      const expanded = expandVendorPayloadHotelOptions(legacyStored)
      expect(expanded).toHaveLength(1)
      expect(expanded[0]?.optionRef).toBe("legacy-opt-1")
      expect(expanded[0]?.title).toBe("Al Shohada Hotel & Saja Al Madinah")
      expect(expanded[0]?.makkahHotel).toEqual({
        name: "Al Shohada Hotel",
        stars: 5,
        distanceMeters: 450,
        isShuttle: false,
        road: "Ajyad",
      })
      expect(expanded[0]?.stays).toBeUndefined()
      expect(expanded[0]?.trueNetPkr.infant).toBe(70_000)

      const hydrated = hydrateStoredVendorPackagePayload(legacyStored)
      const parsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        packages: [hydrated],
        tickets: [],
      })
      expect(parsed.success).toBe(true)
    })

    it("separates dedupe entries when orSimilar, googleMapsUrl, or vendorHotelRef differs", () => {
      const baseMakkah = makeHotel()
      const pkg = makeBasePackage({
        hotelOptions: [
          {
            optionRef: "opt-1",
            title: "Base",
            makkahNights: 7,
            madinahNights: 0,
            makkahHotel: baseMakkah,
            madinahHotel: null,
            trueNetPkr: {
              sharing: 200_000,
              quint: null,
              quad: null,
              triple: null,
              double: null,
              childWithoutBed: null,
              infant: null,
            },
          },
          {
            optionRef: "opt-2",
            title: "Or Similar",
            makkahNights: 7,
            madinahNights: 0,
            makkahHotel: makeHotel({ orSimilar: true }),
            madinahHotel: null,
            trueNetPkr: {
              sharing: 205_000,
              quint: null,
              quad: null,
              triple: null,
              double: null,
              childWithoutBed: null,
              infant: null,
            },
          },
          {
            optionRef: "opt-3",
            title: "With Maps URL",
            makkahNights: 7,
            madinahNights: 0,
            makkahHotel: makeHotel({
              googleMapsUrl: "https://maps.google.com/?q=21.4225,39.8262",
            }),
            madinahHotel: null,
            trueNetPkr: {
              sharing: 210_000,
              quint: null,
              quad: null,
              triple: null,
              double: null,
              childWithoutBed: null,
              infant: null,
            },
          },
          {
            optionRef: "opt-4",
            title: "With Vendor Ref",
            makkahNights: 7,
            madinahNights: 0,
            makkahHotel: makeHotel({ vendorHotelRef: "REF-MAK-99" }),
            madinahHotel: null,
            trueNetPkr: {
              sharing: 215_000,
              quint: null,
              quad: null,
              triple: null,
              double: null,
              childWithoutBed: null,
              infant: null,
            },
          },
        ],
      })

      const compacted = compactVendorPackagePayloadForStorage(pkg)
      const compactHotels = compacted.compactHotels as CompactHotelTuple[]
      const compactOptions = compacted.compactOptions as CompactHotelOptionTuple[]

      expect(compactHotels).toHaveLength(4)
      expect(compactOptions.map((o) => o[1])).toEqual([0, 1, 2, 3])
    })

    it("drops out-of-range latitude/longitude during both compaction and hydration", () => {
      const pkg = makeBasePackage({
        hotelOptions: [
          {
            optionRef: "opt-bad-coords",
            title: "Bad Coords",
            makkahNights: 7,
            madinahNights: 0,
            makkahHotel: makeHotel({
              latitude: 95,
              longitude: -200,
              vendorHotelRef: "REF-SAFE",
            }),
            madinahHotel: null,
            trueNetPkr: {
              sharing: 220_000,
              quint: null,
              quad: null,
              triple: null,
              double: null,
              childWithoutBed: null,
              infant: null,
            },
          },
        ],
      })

      const compacted = compactVendorPackagePayloadForStorage(pkg)
      const compactHotels = compacted.compactHotels as CompactHotelTuple[]
      expect(compactHotels[0]?.[7]).toBeNull()
      expect(compactHotels[0]?.[8]).toBeNull()
      expect(compactHotels[0]?.[9]).toBe("REF-SAFE")

      const directHydrated = expandVendorPayloadHotelOptions({
        compactHotels: [
          ["Bad Tuple Hotel", 4, 500, 0, null, 0, null, 95, -200, "REF-RAW"],
        ],
        compactOptions: [
          [
            "opt-raw",
            0,
            -1,
            7,
            0,
            220_000,
            null,
            null,
            null,
            null,
            null,
            null,
          ],
        ],
      })
      expect(directHydrated[0]?.makkahHotel.latitude).toBeUndefined()
      expect(directHydrated[0]?.makkahHotel.longitude).toBeUndefined()
      expect(directHydrated[0]?.makkahHotel.vendorHotelRef).toBe("REF-RAW")
    })
  })

  describe("AC-1: Runner alignment (rotation categories, exportAlramlah, date filtering)", () => {
    it("removes dead bahrain_one_way from UPSKY_TICKET_ROTATION_CATEGORIES", () => {
      expect(UPSKY_TICKET_ROTATION_CATEGORIES).toEqual([
        "umrah",
        "ksa_one_way",
        "uae_one_way",
        "oman_one_way",
        "uk_one_way",
      ])
    })

    it("uses unified exportAlramlah RPC method across all 4 vendors including tfc", () => {
      const cfgs = resolveVendorMcpConfigs()
      expect(cfgs.upsky.exportMethod).toBe("exportAlramlah")
      expect(cfgs.saer.exportMethod).toBe("exportAlramlah")
      expect(cfgs.tfc.exportMethod).toBe("exportAlramlah")
      expect(cfgs.jinnah.exportMethod).toBe("exportAlramlah")
    })

    it("filters expired and inverted packages and tickets in filterPayloadDepartureDates()", () => {
      const payload = alRamlahVendorSyncPayloadV2Schema.parse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "upsky",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        packages: [
          makeBasePackage({
            vendorExternalRef: "pkg-expired",
            outboundFlight: {
              ...makeBasePackage().outboundFlight!,
              departureDate: "2026-12-20",
            },
            returnFlight: {
              ...makeBasePackage().returnFlight!,
              departureDate: "2027-01-03",
            },
          }),
          makeBasePackage({
            vendorExternalRef: "pkg-valid",
            outboundFlight: {
              ...makeBasePackage().outboundFlight!,
              departureDate: "2026-12-21",
            },
            returnFlight: {
              ...makeBasePackage().returnFlight!,
              departureDate: "2027-01-04",
            },
          }),
        ],
        tickets: [
          makeBaseTicket({
            vendorExternalRef: "fixid=3769",
            outboundDate: "2026-12-19",
            returnDate: "2027-01-02",
          }),
          makeBaseTicket({
            vendorExternalRef: "tkt-valid",
            outboundDate: "2026-12-25",
            returnDate: "2027-01-08",
          }),
        ],
      })

      // Inject inverted package & ticket dates bypassing Zod superRefine to verify runner defense-in-depth
      const payloadWithInverted = {
        ...payload,
        packages: [
          ...payload.packages,
          makeBasePackage({
            vendorExternalRef: "pkg-inverted",
            outboundFlight: {
              ...makeBasePackage().outboundFlight!,
              departureDate: "2027-01-10",
            },
            returnFlight: {
              ...makeBasePackage().returnFlight!,
              departureDate: "2027-01-05",
            },
          }),
        ],
        tickets: [
          ...payload.tickets,
          makeBaseTicket({
            vendorExternalRef: "tkt-inverted",
            outboundDate: "2027-01-10",
            returnDate: "2027-01-02",
          }),
        ],
      }

      const filtered = filterPayloadDepartureDates(
        payloadWithInverted,
        "2026-12-21"
      )
      expect(filtered.packages.map((p) => p.vendorExternalRef)).toEqual([
        "pkg-valid",
      ])
      expect(filtered.tickets.map((t) => t.vendorExternalRef)).toEqual([
        "tkt-valid",
      ])

      const filteredNoToday = filterPayloadDepartureDates(
        payloadWithInverted,
        ""
      )
      expect(filteredNoToday.packages.map((p) => p.vendorExternalRef)).toEqual([
        "pkg-expired",
        "pkg-valid",
      ])
      expect(filteredNoToday.tickets.map((t) => t.vendorExternalRef)).toEqual([
        "fixid=3769",
        "tkt-valid",
      ])
    })
  })

  describe("AC-2..AC-5: Cross-MCP v2 contract parity against alRamlahVendorSyncPayloadV2Schema", () => {
    it("AC-2: validates UpSky v2 payload (transport default, infant 72k, 3-leg stays[], commission_gross)", () => {
      const parsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "upsky",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        portalMeta: {
          priceBasis: "commission_gross",
          commissionAppliedPkr: 5_000,
        },
        packages: [
          makeBasePackage({
            vendorExternalRef: "upsky:pkg:101",
            includesTransport: true,
            stays: MAK_MAD_MAK_STAYS,
            giftedInclusions: ["5L Zamzam"],
            trueNetPkr: {
              sharing: 245_000,
              quint: 255_000,
              quad: 265_000,
              triple: 280_000,
              double: 310_000,
              childWithoutBed: 185_000,
              infant: 72_000,
            },
          }),
        ],
        tickets: [makeBaseTicket({ vendorExternalRef: "upsky:tkt:9001" })],
        reconciliation: {
          activePackageRefs: ["upsky:pkg:101"],
          activeTicketRefs: ["upsky:tkt:9001"],
          scopeComplete: true,
          reconcileWithFlight: true,
          reconcileTickets: true,
        },
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.portalMeta?.priceBasis).toBe("commission_gross")
        expect(parsed.data.packages[0]?.includesTransport).toBe(true)
        expect(parsed.data.packages[0]?.trueNetPkr.infant).toBe(72_000)
        expect(parsed.data.packages[0]?.stays).toHaveLength(3)
      }
    })

    it("AC-3: validates TFC v2 payload (ecrm visa/transport/meal/distance/mapsUrl, b2b_net)", () => {
      const parsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "tfctours",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        portalMeta: {
          priceBasis: "b2b_net",
        },
        packages: [
          makeBasePackage({
            vendorExternalRef: "tfc:ecrm:551",
            upstreamSource: "ecrm",
            includesVisa: true,
            includesTransport: true,
            makkahHotel: makeHotel({
              name: "Al Massa Grand",
              distanceMeters: 800,
              googleMapsUrl: "https://maps.google.com/?q=21.419,39.826",
            }),
            outboundFlight: {
              flightNumber: "PA470",
              departureDate: "2026-12-29",
              departureTime: "02:30",
              arrivalTime: "06:15",
              baggage: "30 KG",
              mealIncluded: true,
              isDirect: true,
            },
          }),
        ],
        tickets: [makeBaseTicket({ vendorExternalRef: "tfc:tkt:221" })],
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.portalMeta?.priceBasis).toBe("b2b_net")
        expect(parsed.data.packages[0]?.upstreamSource).toBe("ecrm")
        expect(parsed.data.packages[0]?.includesVisa).toBe(true)
        expect(parsed.data.packages[0]?.includesTransport).toBe(true)
        expect(parsed.data.packages[0]?.outboundFlight?.mealIncluded).toBe(true)
        expect(parsed.data.packages[0]?.makkahHotel.distanceMeters).toBe(800)
        expect(parsed.data.packages[0]?.makkahHotel.googleMapsUrl).toBe(
          "https://maps.google.com/?q=21.419,39.826"
        )
      }
    })

    it("AC-4: validates Jinnah v2 payload (mealIncluded:null transform, hotel images/coords, IATA<=3)", () => {
      const validParsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "jinnah",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        portalMeta: {
          priceBasis: "b2b_net",
        },
        packages: [
          {
            ...makeBasePackage({
              vendorExternalRef: "jinnah:group:UG-104",
              airlineIataCode: "SV",
            }),
            outboundFlight: {
              flightNumber: "SV701",
              departureDate: "2026-12-30",
              departureTime: "05:00",
              arrivalTime: "09:00",
              baggage: "46 KG",
              mealIncluded: null,
              isDirect: true,
            },
          },
        ],
        tickets: [],
        calculatorCatalog: {
          hotels: [
            {
              vendorHotelRef: "jinnah:hotel:42",
              name: "Pullman Zamzam Makkah",
              city: "makkah",
              stars: 5,
              distanceMeters: 100,
              isShuttle: false,
              road: "Abraj Al Bait",
              latitude: 21.4184,
              longitude: 39.8256,
              images: [
                "https://cdn.jinnahtravel.example/hotels/pullman-1.jpg",
                "https://cdn.jinnahtravel.example/hotels/pullman-2.jpg",
              ],
            },
          ],
        },
      })
      expect(validParsed.success).toBe(true)
      if (validParsed.success) {
        expect(validParsed.data.packages[0]?.outboundFlight?.mealIncluded).toBe(
          false
        )
        expect(
          validParsed.data.calculatorCatalog?.hotels?.[0]?.images
        ).toHaveLength(2)
        expect(validParsed.data.calculatorCatalog?.hotels?.[0]?.latitude).toBe(
          21.4184
        )
        expect(validParsed.data.calculatorCatalog?.hotels?.[0]?.longitude).toBe(
          39.8256
        )
      }

      const invalidIataParsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "jinnah",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        packages: [
          makeBasePackage({
            vendorExternalRef: "jinnah:group:BAD-IATA",
            airlineIataCode: "ABCD",
          }),
        ],
        tickets: [],
      })
      expect(invalidIataParsed.success).toBe(false)
    })

    it("AC-5: validates SAER v2 payload (160-char hotel name ok, 161-char rejected, mapsUrl, stays[], b2b_net)", () => {
      const name160 = "A".repeat(160)
      const name161 = "A".repeat(161)

      const validParsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        portalMeta: {
          priceBasis: "b2b_net",
        },
        packages: [
          makeBasePackage({
            vendorExternalRef: "saer:flight:8891",
            makkahHotel: makeHotel({
              name: name160,
              googleMapsUrl: "https://maps.app.goo.gl/saerMakkahHotel",
            }),
            stays: MAK_MAD_MAK_STAYS,
          }),
        ],
        tickets: [],
      })
      expect(validParsed.success).toBe(true)
      if (validParsed.success) {
        expect(validParsed.data.portalMeta?.priceBasis).toBe("b2b_net")
        expect(validParsed.data.packages[0]?.makkahHotel.name).toHaveLength(160)
        expect(validParsed.data.packages[0]?.makkahHotel.googleMapsUrl).toBe(
          "https://maps.app.goo.gl/saerMakkahHotel"
        )
        expect(validParsed.data.packages[0]?.stays).toHaveLength(3)
      }

      const tooLongParsed = alRamlahVendorSyncPayloadV2Schema.safeParse({
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "saer",
        exportedAtIso: "2026-12-21T15:00:00.000Z",
        packages: [
          makeBasePackage({
            vendorExternalRef: "saer:flight:8892",
            makkahHotel: makeHotel({ name: name161 }),
          }),
        ],
        tickets: [],
      })
      expect(tooLongParsed.success).toBe(false)
    })
  })
})
