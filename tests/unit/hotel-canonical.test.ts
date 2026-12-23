import "../setup/hermetic-env"
import { describe, expect, it } from "vitest"
import {
  buildFallbackGoogleMapsUrl,
  CANONICAL_VENDOR_NAME_SCRUB_RE,
  canonicalizeHotelName,
  computeHaramDistanceMeters,
  findBestCanonicalHotelMatch,
  HARAM_COORDINATES,
  isAllowedGoogleMapsUrl,
  sanitizeGoogleMapsUrl,
  scrubVendorBrandNames,
} from "@/lib/domain/hotel-canonical"
import {
  compactVendorPackagePayloadForStorage,
  expandVendorPayloadHotelOptions,
  extractHotelOptionsFromSyncPayload,
  hydrateStoredVendorPackagePayload,
} from "@/lib/domain/vendor-sync-compact"
import { resolveGroupBookingItinerary } from "@/lib/domain/voucher-itinerary"
import {
  hotelSchema,
  mergeHotelsSchema,
  supplierSchema,
} from "@/lib/validations/catalog"
import {
  alRamlahVendorSyncPackageV2Schema,
  alRamlahVendorSyncPayloadV2Schema,
  alRamlahVendorSyncTicketV2Schema,
  type AlRamlahVendorSyncPackageV2,
} from "@/lib/validations/vendor-sync"

function makeBasePackage(): AlRamlahVendorSyncPackageV2 {
  return {
    vendorExternalRef: "saer-pkg-test-01",
    flightGroupKey: "SV-739-LHE-2027-01-15",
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
      departureDate: "2027-01-15",
      departureTime: "04:15",
      arrivalTime: "08:05",
      baggage: "30 Kg",
      mealIncluded: true,
      isDirect: true,
    },
    returnFlight: {
      flightNumber: "SV-738",
      departureDate: "2027-01-28",
      departureTime: "15:20",
      arrivalTime: "22:10",
      baggage: "30 Kg",
    },
    seatsAvailable: 20,
    makkahHotel: {
      name: "Al Kiswah Towers Hotel",
      stars: 3,
      distanceMeters: 1400,
      isShuttle: true,
      road: "Jarwal",
    },
    madinahHotel: {
      name: "Retaj Al Madina",
      stars: 3,
      distanceMeters: 450,
      isShuttle: false,
      road: "Markazia",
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
  }
}

describe("Spec 0046: Canonical Hotel Normalizer, Geo & Compaction", () => {
  it("collapses all 6 empirical multi-vendor hotel clusters deterministically", () => {
    // 1. Al Kiswah Towers cluster
    for (const raw of [
      "Al Kiswah Towers Hotel",
      "Al Kiswah Towers",
      "AL KISWAH TOWER (OR SIMILAR)",
      "Kiswah Tower Hotel (shuttle service)",
      "Kiswa Towers (Shuttle Service)",
    ]) {
      const res = canonicalizeHotelName("makkah", raw)
      expect(res.canonicalKey).toBe("kiswah-tower")
      expect(res.isPlaceholder).toBe(false)
    }
    expect(
      canonicalizeHotelName("makkah", "AL KISWAH TOWER (OR SIMILAR)").orSimilar
    ).toBe(true)

    // 2. Mather Al Jewar cluster
    for (const raw of [
      "Mather Al Jewar (550m) or similar",
      "Mathar Al Jawar",
      "Mather Al Jewar",
      "MATHER AL JEWAR / BADAR MASA OR SIMILAR",
    ]) {
      const res = canonicalizeHotelName("makkah", raw)
      expect(res.canonicalKey).toBe("mather-jewar")
      expect(res.isPlaceholder).toBe(false)
    }
    const compoundMather = canonicalizeHotelName(
      "makkah",
      "MATHER AL JEWAR / BADAR MASA OR SIMILAR"
    )
    expect(compoundMather.primaryCandidateName).toBe("Mather Al Jewar")
    expect(compoundMather.normalizedAlias).toBe(
      "mather al jewar / badar masa"
    )
    expect(compoundMather.orSimilar).toBe(true)

    // 3. Voco Makkah cluster
    expect(canonicalizeHotelName("makkah", "Voco Makkah").canonicalKey).toBe(
      "voco"
    )
    const voco5Star = canonicalizeHotelName("makkah", "Voco Makkah 5*")
    expect(voco5Star.canonicalKey).toBe("voco")
    expect(voco5Star.displayName).toBe("Voco Makkah")

    // 4. Maysan Fiddi / Hotel Number One 3
    const compoundMaysan = canonicalizeHotelName(
      "makkah",
      "Maysan Fiddi / Hotel Number One 3"
    )
    expect(compoundMaysan.primaryCandidateName).toBe("Maysan Fiddi")
    expect(compoundMaysan.canonicalKey).toBe("maysan-fiddi")
    expect(canonicalizeHotelName("makkah", "Maisan Fiddi").canonicalKey).toBe(
      "maysan-fiddi"
    )

    // 5. Nazeel Al Mashaer cluster
    expect(
      canonicalizeHotelName("makkah", "Nazeel Al Mashaer").canonicalKey
    ).toBe("nazeel-mashaer")
    const nazeelRoad = canonicalizeHotelName(
      "makkah",
      "Nazeel Al- Mashaer (Ibrahim Khalil Road)"
    )
    expect(nazeelRoad.canonicalKey).toBe("nazeel-mashaer")
    expect(nazeelRoad.displayName).toBe("Nazeel Al Mashaer")

    // 6. Retaj Al Madina cluster
    for (const raw of [
      "Retaj Al Madina",
      "RETAJ AL MADINA",
      "RITAJ AL MADINA / SHAMS AL MADINAH",
    ]) {
      expect(canonicalizeHotelName("madinah", raw).canonicalKey).toBe("retaj")
    }

    // 7. TFC trailing "or similar n/N", plural "shuttle services", and transliteration drift
    const bloraN = canonicalizeHotelName(
      "makkah",
      "Blora Moazan (350m) or similar n"
    )
    expect(bloraN.displayName).toBe("Blora Moazan")
    expect(bloraN.canonicalKey).toBe("blora-moazan")
    expect(bloraN.orSimilar).toBe(true)

    const safeerUpperN = canonicalizeHotelName(
      "madinah",
      "Safeer sakni 2 x Firdous 4 (700m) or similar N"
    )
    expect(safeerUpperN.displayName).toBe("Safeer sakni 2")
    expect(safeerUpperN.canonicalKey).toBe("safeer-sakni-2")
    expect(safeerUpperN.normalizedAlias).toBe("safeer sakni 2 x firdous 4")
    expect(safeerUpperN.orSimilar).toBe(true)

    const safeerOneX = canonicalizeHotelName(
      "madinah",
      "Safeer Sakni 1 X Salam Palace"
    )
    expect(safeerOneX.displayName).toBe("Safeer Sakni 1")
    expect(safeerOneX.canonicalKey).toBe("safeer-sakni-1")
    expect(safeerOneX.normalizedAlias).toBe("safeer sakni 1 x salam palace")
    expect(safeerOneX.orSimilar).toBe(true)

    // Words containing 'x' or single-hotel '&' names must never be split
    expect(canonicalizeHotelName("makkah", "Sawad & Afkar").displayName).toBe(
      "Sawad & Afkar"
    )
    expect(canonicalizeHotelName("makkah", "Sawad & Afkar").orSimilar).toBe(
      false
    )
    expect(
      canonicalizeHotelName("madinah", "Rua Luxury").displayName
    ).toBe("Rua Luxury")

    const baitShuttlePlural = canonicalizeHotelName(
      "makkah",
      "Bait Al Hajeej 2 Shuttle Services"
    )
    expect(baitShuttlePlural.displayName).toBe("Bait Al Hajeej 2")
    expect(baitShuttlePlural.canonicalKey).toBe("bait-hajeej-2")

    expect(
      canonicalizeHotelName("madinah", "Ergwan Al Madinah").canonicalKey
    ).toBe(canonicalizeHotelName("madinah", "Arjwan Al Madinah").canonicalKey)
    expect(
      canonicalizeHotelName("madinah", "Shaza Munawara").canonicalKey
    ).toBe(canonicalizeHotelName("madinah", "Shaza Munawra").canonicalKey)
    expect(
      canonicalizeHotelName("madinah", "Manazil Marjan").canonicalKey
    ).toBe(
      canonicalizeHotelName("madinah", "Manazil Al Marjhaan Al Madina")
        .canonicalKey
    )
  })

  it("keeps distinct Haramain properties strictly separate across names, numbers, and cities", () => {
    const swissotel = canonicalizeHotelName("makkah", "Swissotel Makkah")
    const swissotelMaqam = canonicalizeHotelName(
      "makkah",
      "Swissotel Al Maqam Makkah"
    )
    expect(swissotel.canonicalKey).toBe("swissotel")
    expect(swissotelMaqam.canonicalKey).toBe("swissotel-maqam")

    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        swissotelMaqam,
        [
          {
            id: "h-swissotel",
            city: "makkah",
            canonicalKey: swissotel.canonicalKey,
            name: "Swissotel Makkah",
          },
        ],
        []
      )
    ).toBeNull()

    const hyatt = canonicalizeHotelName("makkah", "Jabal Omar Hyatt Regency")
    const marriott = canonicalizeHotelName("makkah", "Jabal Omar Marriott")
    expect(hyatt.canonicalKey).toBe("jabal-omar-hyatt-regency")
    expect(marriott.canonicalKey).toBe("jabal-omar-marriott")
    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        marriott,
        [
          {
            id: "h-hyatt",
            city: "makkah",
            canonicalKey: hyatt.canonicalKey,
            name: "Jabal Omar Hyatt Regency",
          },
        ],
        []
      )
    ).toBeNull()

    // City isolation: Pullman Zamzam Makkah vs Pullman Zamzam Madinah
    const pullmanMadinah = canonicalizeHotelName(
      "madinah",
      "Pullman Zamzam Madinah"
    )
    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        pullmanMadinah,
        [
          {
            id: "h-pullman-mak",
            city: "makkah",
            canonicalKey: "pullman-zamzam",
            name: "Pullman Zamzam Makkah",
          },
        ],
        []
      )
    ).toBeNull()

    // Numeric suffix mismatch rejection even on long high-Jaccard names
    const numOne1 = canonicalizeHotelName("makkah", "Hotel Number One 1")
    const numOne3 = canonicalizeHotelName("makkah", "Hotel Number One 3")
    expect(numOne1.canonicalKey).toBe("number-one-1")
    expect(numOne3.canonicalKey).toBe("number-one-3")
    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        numOne3,
        [
          {
            id: "h-num-1",
            city: "makkah",
            canonicalKey: numOne1.canonicalKey,
            name: "Hotel Number One 1",
          },
        ],
        []
      )
    ).toBeNull()

    const longWing1 = canonicalizeHotelName(
      "madinah",
      "Al Haramain Royal Courtyard Executive Grand Wing 1"
    )
    const longWing2 = canonicalizeHotelName(
      "madinah",
      "Al Haramain Royal Courtyard Executive Grand Wing 2"
    )
    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        longWing2,
        [
          {
            id: "h-wing-1",
            city: "madinah",
            canonicalKey: longWing1.canonicalKey,
            name: longWing1.displayName,
          },
        ],
        []
      )
    ).toBeNull()

    // Anwar Al Madinah Movenpick vs Pullman Zamzam Madinah
    const anwar = canonicalizeHotelName(
      "madinah",
      "Anwar Al Madinah Movenpick"
    )
    expect(anwar.canonicalKey).toBe("anwar-movenpick")
    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        anwar,
        [
          {
            id: "h-pullman-med",
            city: "madinah",
            canonicalKey: pullmanMadinah.canonicalKey,
            name: "Pullman Zamzam Madinah",
          },
        ],
        []
      )
    ).toBeNull()
  })

  it("matches across alias, canonical_key, and high-confidence Jaccard tiers while clamping <= 160 chars", () => {
    const matherCompound = canonicalizeHotelName(
      "makkah",
      "MATHER AL JEWAR / BADAR MASA OR SIMILAR"
    )
    const aliasHit = findBestCanonicalHotelMatch(
      "makkah",
      matherCompound,
      [],
      [
        {
          hotelId: "h-mather",
          city: "makkah",
          normalizedAlias: "mather al jewar / badar masa",
        },
      ]
    )
    expect(aliasHit).toEqual({ hotelId: "h-mather", matchTier: "alias" })

    const keyHit = findBestCanonicalHotelMatch(
      "makkah",
      canonicalizeHotelName("makkah", "Kiswa Towers (Shuttle Service)"),
      [
        {
          id: "h-kiswah",
          city: "makkah",
          canonicalKey: "kiswah-tower",
          name: "Al Kiswah Towers Hotel",
        },
      ],
      []
    )
    expect(keyHit).toEqual({ hotelId: "h-kiswah", matchTier: "canonical_key" })

    const tokenHit = findBestCanonicalHotelMatch(
      "madinah",
      canonicalizeHotelName(
        "madinah",
        "Dar Al Taqwa Royal Courtyard Executive Grand Wing"
      ),
      [
        {
          id: "h-taqwa",
          city: "madinah",
          canonicalKey: "dar-taqwa-royal-courtyard-executive-grand-wing-north",
          name: "Dar Al Taqwa Royal Courtyard Executive Grand Wing North",
        },
      ],
      []
    )
    expect(tokenHit).toEqual({
      hotelId: "h-taqwa",
      matchTier: "token_similarity",
    })

    // Stopword-only hotel fallback and <= 160 char clamp
    const stopwordOnly = canonicalizeHotelName("makkah", "The Plaza Hotel")
    expect(stopwordOnly.isPlaceholder).toBe(false)
    expect(stopwordOnly.canonicalKey).toBe("plaza-hotel")

    const superLong = canonicalizeHotelName(
      "makkah",
      Array.from({ length: 25 }, (_, i) => `GrandPropertyToken${i}`).join(" ")
    )
    expect(superLong.displayName.length).toBeLessThanOrEqual(160)
    expect(superLong.canonicalKey.length).toBeLessThanOrEqual(160)
    expect(superLong.normalizedAlias.length).toBeLessThanOrEqual(160)
  })

  it("rejects generic placeholders while extracting real fallback segments from compound slash names", () => {
    for (const placeholder of [
      "",
      "-",
      "—",
      "N/A",
      "TBA",
      "tbd",
      "To Be Advised",
      "ANY HOTEL IN MARKAZIA",
      "Standard Hotel",
      "Economy Hotel",
      "Madinah Hotel",
      "Any 3 Star Hotel",
      "Shuttle Hotel",
      "That Hotel",
    ]) {
      const res = canonicalizeHotelName("makkah", placeholder)
      expect(res.isPlaceholder).toBe(true)
      expect(res.canonicalKey).toBe("")
      expect(
        findBestCanonicalHotelMatch(
          "makkah",
          res,
          [
            {
              id: "h-1",
              city: "makkah",
              canonicalKey: "kiswah",
              name: "Al Kiswah Towers",
            },
          ],
          [
            {
              hotelId: "h-1",
              city: "makkah",
              normalizedAlias: res.normalizedAlias,
            },
          ]
        )
      ).toBeNull()
    }

    // Spec 0068 AC-3: "Makkah Hotel" is a real 5-star Haram-facing hotel (not a placeholder)
    const makkahHotel = canonicalizeHotelName("makkah", "Makkah Hotel")
    expect(makkahHotel.isPlaceholder).toBe(false)
    expect(makkahHotel.canonicalKey).toBe("makkah-hotel")

    const placeholderFirst = canonicalizeHotelName(
      "makkah",
      "TBA / Al Kiswah Towers"
    )
    expect(placeholderFirst.isPlaceholder).toBe(false)
    expect(placeholderFirst.primaryCandidateName).toBe("Al Kiswah Towers")
    expect(placeholderFirst.canonicalKey).toBe("kiswah-tower")
  })

  it("scrubs all 4 vendor brand names while preserving Fly Jinnah and Jinnah International Airport", () => {
    expect(
      scrubVendorBrandNames(
        "UpSky Group of Travels - Al Kiswah Towers (saer.pk)"
      )
    ).toBe("Al Kiswah Towers")
    expect(
      scrubVendorBrandNames(
        "The Flight Centre / tfctours.com / TFC Tours Makkah Stay"
      )
    ).toBe("Makkah Stay")
    expect(
      scrubVendorBrandNames(
        "Package by Jinnah International Travel & Tours (jinnahtravel.com) via fullumrahpackage.com"
      )
    ).toBe("Package by via")

    // MUST NOT touch Fly Jinnah or Jinnah International Airport
    const flyJinnah = "Fly Jinnah via Jinnah International Airport"
    expect(scrubVendorBrandNames(flyJinnah)).toBe(flyJinnah)
    CANONICAL_VENDOR_NAME_SCRUB_RE.lastIndex = 0
    expect(CANONICAL_VENDOR_NAME_SCRUB_RE.test("Fly Jinnah")).toBe(false)
    CANONICAL_VENDOR_NAME_SCRUB_RE.lastIndex = 0
    expect(
      CANONICAL_VENDOR_NAME_SCRUB_RE.test("Jinnah International Airport")
    ).toBe(false)
    CANONICAL_VENDOR_NAME_SCRUB_RE.lastIndex = 0
  })

  it("validates Google Maps URL allowlist and computes Haversine Haram distances accurately", () => {
    // Allowed URLs
    expect(
      isAllowedGoogleMapsUrl(
        "https://www.google.com/maps/place/Swissotel+Makkah"
      )
    ).toBe(true)
    expect(isAllowedGoogleMapsUrl("https://google.com/maps?q=Makkah")).toBe(
      true
    )
    expect(
      isAllowedGoogleMapsUrl("https://maps.google.com/?q=21.4225,39.8262")
    ).toBe(true)
    expect(isAllowedGoogleMapsUrl("https://maps.app.goo.gl/xyz123")).toBe(true)
    expect(isAllowedGoogleMapsUrl("https://goo.gl/maps/abc123")).toBe(true)

    // Blocked URLs
    expect(isAllowedGoogleMapsUrl("javascript:alert(1)")).toBe(false)
    expect(isAllowedGoogleMapsUrl("http://www.google.com/maps?q=Makkah")).toBe(
      false
    )
    expect(isAllowedGoogleMapsUrl("https://fullumrahpackage.com/maps")).toBe(
      false
    )
    expect(isAllowedGoogleMapsUrl("https://www.google.com/search?q=makkah")).toBe(
      false
    )
    expect(isAllowedGoogleMapsUrl("https://goo.gl/evil")).toBe(false)
    expect(isAllowedGoogleMapsUrl("https://evil.google.com/maps")).toBe(false)
    expect(isAllowedGoogleMapsUrl("https://user@google.com/maps")).toBe(false)

    expect(sanitizeGoogleMapsUrl("  https://maps.app.goo.gl/abc  ")).toBe(
      "https://maps.app.goo.gl/abc"
    )
    expect(sanitizeGoogleMapsUrl("https://fullumrahpackage.com/foo")).toBeNull()

    expect(buildFallbackGoogleMapsUrl("Al Kiswah Towers", "makkah")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Al%20Kiswah%20Towers%2C%20Makkah%2C%20Saudi%20Arabia"
    )

    // Geo Haversine checks
    expect(
      computeHaramDistanceMeters(
        "makkah",
        HARAM_COORDINATES.makkah.lat,
        HARAM_COORDINATES.makkah.lng
      )
    ).toBe(0)
    expect(
      computeHaramDistanceMeters(
        "madinah",
        HARAM_COORDINATES.madinah.lat,
        HARAM_COORDINATES.madinah.lng
      )
    ).toBe(0)
    // ~420m south of Kaaba (Clock Tower courtyard edge)
    const clockTowerDist = computeHaramDistanceMeters(
      "makkah",
      21.4188,
      39.8256
    )
    expect(clockTowerDist).toBeGreaterThan(350)
    expect(clockTowerDist).toBeLessThan(500)
    // Clamped at 50_000m for distant coordinates
    expect(computeHaramDistanceMeters("makkah", 24.4672, 39.6112)).toBe(50_000)
  })

  it("handles all 5 vendor-sync-compact edge cases safely (E-023)", () => {
    // 1. Empty hotelOptions: [] must NEVER shadow populated compactOptions
    const shadowedPayload = {
      ...makeBasePackage(),
      hotelOptions: [],
      compactHotels: [
        ["Al Kiswah Towers", 3, 1400, 1, "Jarwal"],
        ["Retaj Al Madina", 3, 450, 0, "Markazia"],
      ],
      compactOptions: [
        ["opt-1", 0, 1, 7, 6, 230_000, 242_000, 255_000, 280_000, 315_000, 120_000, 62_000],
      ],
    }
    const expandedFromShadowed = expandVendorPayloadHotelOptions(shadowedPayload)
    expect(expandedFromShadowed).toHaveLength(1)
    expect(expandedFromShadowed[0]?.optionRef).toBe("opt-1")
    expect(
      extractHotelOptionsFromSyncPayload(shadowedPayload)[0]?.makkahHotel.name
    ).toBe("Al Kiswah Towers")

    const hydratedShadowed = hydrateStoredVendorPackagePayload(shadowedPayload)
    expect(Array.isArray(hydratedShadowed?.hotelOptions)).toBe(true)
    expect((hydratedShadowed?.hotelOptions as unknown[]).length).toBe(1)

    // 2. Legacy hotelOptions defensively filters malformed entries without crashing voucher-itinerary.ts
    const malformedLegacyPayload = {
      ...makeBasePackage(),
      hotelOptions: [
        null,
        "broken",
        { optionRef: "", makkahHotel: { name: "Missing Ref" } },
        { optionRef: "opt-no-makkah", makkahHotel: {} },
        {
          optionRef: "opt-valid",
          title: "Valid Option",
          makkahNights: 7,
          madinahNights: 6,
          makkahHotel: {
            name: "Al Kiswah Towers",
            stars: 3,
            distanceMeters: 1400,
            isShuttle: true,
          },
          madinahHotel: null,
          trueNetPkr: { sharing: 225_000 },
        },
      ],
    }
    const filteredLegacy = expandVendorPayloadHotelOptions(
      malformedLegacyPayload
    )
    expect(filteredLegacy).toHaveLength(1)
    expect(filteredLegacy[0]?.optionRef).toBe("opt-valid")

    const voucherResult = resolveGroupBookingItinerary({
      groupPackage: { id: "pkg-1", makkahNights: 7, madinahNights: 6 },
      selectedHotelOptionCode: "opt-valid",
      vendorSyncPayloads: [malformedLegacyPayload],
    })
    expect(voucherResult.makkahHotel?.hotelName).toBe("Al Kiswah Towers")

    // 3 & 4. Empty optionRef tuple + OOB makkahIdx skipped; OOB madinahIdx -> null without crashing
    const oobCompactPayload = {
      compactHotels: [
        ["Mather Al Jewar", 3, 550, 0, "Ibrahim Khalil"],
        ["Anwar Al Madinah", 5, 50, 0, "Markazia"],
      ],
      compactOptions: [
        ["", 0, 1, 7, 6, 230_000, null, 255_000, 280_000, 315_000, null, null],
        ["opt-oob-makkah", 99, 1, 7, 6, 230_000, null, 255_000, 280_000, 315_000, null, null],
        ["opt-oob-madinah", 0, 99, 7, 6, 240_000, null, 260_000, 290_000, 325_000, null, null],
      ],
    }
    const expandedOob = expandVendorPayloadHotelOptions(oobCompactPayload)
    expect(expandedOob).toHaveLength(1)
    expect(expandedOob[0]?.optionRef).toBe("opt-oob-madinah")
    expect(expandedOob[0]?.makkahHotel.name).toBe("Mather Al Jewar")
    expect(expandedOob[0]?.madinahHotel).toBeNull()

    // 5. Lowest positive net price deterministic sort before compacting/truncating
    const basePkg = makeBasePackage()
    const unsortedPkg: AlRamlahVendorSyncPackageV2 = {
      ...basePkg,
      hotelOptions: [
        {
          optionRef: "opt-expensive",
          title: "Luxury",
          makkahNights: 7,
          madinahNights: 6,
          makkahHotel: {
            name: "Swissotel Makkah",
            stars: 5,
            distanceMeters: 50,
            isShuttle: false,
            road: "Clock Tower",
          },
          madinahHotel: null,
          trueNetPkr: {
            sharing: null,
            quint: null,
            quad: 420_000,
            triple: 460_000,
            double: 520_000,
            childWithoutBed: null,
            infant: null,
          },
        },
        {
          optionRef: "opt-unpriced",
          title: "On Request",
          makkahNights: 7,
          madinahNights: 6,
          makkahHotel: {
            name: "Voco Makkah",
            stars: 4,
            distanceMeters: 1200,
            isShuttle: true,
            road: null,
          },
          madinahHotel: null,
          trueNetPkr: {
            sharing: null,
            quint: null,
            quad: null,
            triple: null,
            double: null,
            childWithoutBed: null,
            infant: null,
          },
        },
        {
          optionRef: "opt-budget",
          title: "Budget",
          makkahNights: 7,
          madinahNights: 6,
          makkahHotel: {
            name: "Al Kiswah Towers",
            stars: 3,
            distanceMeters: 1400,
            isShuttle: true,
            road: "Jarwal",
          },
          madinahHotel: null,
          trueNetPkr: {
            sharing: 210_000,
            quint: 225_000,
            quad: 240_000,
            triple: 265_000,
            double: 295_000,
            childWithoutBed: null,
            infant: null,
          },
        },
      ],
    }

    const compactedTruncated = compactVendorPackagePayloadForStorage(
      unsortedPkg,
      { maxOptions: 2 }
    )
    const expandedSorted = expandVendorPayloadHotelOptions(compactedTruncated)
    expect(compactedTruncated.hotelOptionsCount).toBe(3)
    expect(expandedSorted.map((o) => o.optionRef)).toEqual([
      "opt-budget",
      "opt-expensive",
    ])
  })

  it("enforces Spec 0046 Zod validations across vendor-sync and catalog schemas", () => {
    // E-008: round-trip ticket requires returnDate
    const missingReturnTicket = alRamlahVendorSyncTicketV2Schema.safeParse({
      vendorExternalRef: "tkt-rt-missing",
      category: "umrah",
      isRoundTrip: true,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineName: "Saudia",
      airlineIataCode: "SV",
      outboundFlightNumber: "SV-739",
      outboundDate: "2027-01-15",
      outboundTime: "04:15",
      returnFlightNumber: "SV-738",
      returnDate: null,
      returnTime: null,
      baggage: "30 Kg",
      mealIncluded: true,
      seatsAvailable: 10,
      trueNetPkr: { adult: 160_000, child: null, infant: null },
    })
    expect(missingReturnTicket.success).toBe(false)

    // E-008: package returnFlight.departureDate < outboundFlight.departureDate rejected
    const badPkgDates = alRamlahVendorSyncPackageV2Schema.safeParse({
      ...makeBasePackage(),
      returnFlight: {
        flightNumber: "SV-738",
        departureDate: "2027-01-10",
        departureTime: "15:20",
        arrivalTime: "22:10",
        baggage: "30 Kg",
      },
    })
    expect(badPkgDates.success).toBe(false)

    // E-014: airlineIataCode > 3 rejected, distanceMeters > 50_000 rejected
    expect(
      alRamlahVendorSyncPackageV2Schema.safeParse({
        ...makeBasePackage(),
        airlineIataCode: "SAUD",
      }).success
    ).toBe(false)
    expect(
      alRamlahVendorSyncPackageV2Schema.safeParse({
        ...makeBasePackage(),
        makkahHotel: {
          name: "Far Hotel",
          stars: 3,
          distanceMeters: 60_000,
          isShuttle: true,
        },
      }).success
    ).toBe(false)

    // E-004 / E-010 / E-025 payload fields
    const extendedPayload = alRamlahVendorSyncPayloadV2Schema.safeParse({
      schemaVersion: "al-ramlah-vendor-sync/v2",
      vendor: "upsky",
      exportedAtIso: "2026-12-09T07:00:00Z",
      portalMeta: {
        portalMarkupStrippedPkr: 22_000,
        commissionAppliedPkr: 22_000,
      },
      packages: [
        {
          ...makeBasePackage(),
          makkahHotel: {
            ...makeBasePackage().makkahHotel,
            orSimilar: true,
            googleMapsUrl: "https://maps.app.goo.gl/xyz123",
            latitude: 21.4188,
            longitude: 39.8256,
          },
        },
      ],
      tickets: [],
      reconciliation: {
        activePackageRefs: ["saer-pkg-test-01"],
        scopeComplete: true,
        reconcileWithFlight: true,
        reconcileLandOnly: false,
        reconcileTickets: false,
      },
    })
    expect(extendedPayload.success).toBe(true)

    // hotelSchema nullable starRating/distanceMeters, Maps allowlist & lat/lng pairing
    const unverifiedHotel = hotelSchema.safeParse({
      name: "Unrated Auto Hotel",
      city: "makkah",
      starRating: null,
      distanceMeters: null,
      distanceLabel: "Dedicated Shuttle",
      accessType: "shuttle",
      googleMapsUrl: "https://www.google.com/maps/place/Makkah",
      latitude: 21.4225,
      longitude: 39.8262,
      isVerified: false,
    })
    expect(unverifiedHotel.success).toBe(true)

    expect(
      hotelSchema.safeParse({
        name: "Bad Maps Hotel",
        city: "makkah",
        starRating: 4,
        distanceMeters: 400,
        distanceLabel: "400m",
        accessType: "walking",
        googleMapsUrl: "https://fullumrahpackage.com/maps",
      }).success
    ).toBe(false)

    expect(
      hotelSchema.safeParse({
        name: "Half Geo Hotel",
        city: "makkah",
        starRating: 4,
        distanceMeters: 400,
        distanceLabel: "400m",
        accessType: "walking",
        latitude: 21.4225,
      }).success
    ).toBe(false)

    // supplierSchema commissionDeductionPkr defaulting
    const upskySup = supplierSchema.parse({
      name: "UpSky",
      slug: "upsky",
      codePrefix: "UPK",
      vendorAdapter: "upsky_mcp",
    })
    expect(upskySup.commissionDeductionPkr).toBe(22_000)
    expect(upskySup.upskyCommissionDeductionPkr).toBe(22_000)

    const saerSup = supplierSchema.parse({
      name: "SAER",
      slug: "saer",
      codePrefix: "SAR",
      vendorAdapter: "saer_mcp",
    })
    expect(saerSup.commissionDeductionPkr).toBe(0)
    expect(saerSup.upskyCommissionDeductionPkr).toBe(0)

    // mergeHotelsSchema
    const sameUuid = "11111111-1111-4111-8111-111111111111"
    const otherUuid = "22222222-2222-4222-8222-222222222222"
    expect(
      mergeHotelsSchema.safeParse({
        sourceHotelId: sameUuid,
        targetHotelId: sameUuid,
      }).success
    ).toBe(false)
    expect(
      mergeHotelsSchema.safeParse({
        sourceHotelId: sameUuid,
        targetHotelId: otherUuid,
      }).success
    ).toBe(true)
  })
})
