// covers: AC-3
import { describe, expect, it } from "vitest"
import {
  canonicalizeHotelName,
  decodeHotelHtmlEntities,
  extractInlineDistanceMeters,
  findBestCanonicalHotelMatch,
  isQaPlaceholderHotelName,
  QA_PLACEHOLDER_HOTEL_REGEX,
  scrubVendorBrandNames,
} from "../../lib/domain/hotel-canonical"
import { coerceVendorDistanceMeters } from "../../lib/domain/vendor-sync"
import { hotelSchema } from "../../lib/validations/catalog"
import { alRamlahVendorSyncHotelV2Schema } from "../../lib/validations/vendor-sync"

describe("Spec 0068 AC-3: Cross-Vendor Hotel Canonicalization & Entity Resolution Hardening", () => {
  it("decodes single- and double-encoded HTML entities before normalization", () => {
    expect(decodeHotelHtmlEntities("Hilton Suites &amp; Convention")).toBe(
      "Hilton Suites & Convention"
    )
    expect(decodeHotelHtmlEntities("Al&nbsp;Kiswah&#39;s &amp;amp; Tower")).toBe(
      "Al Kiswah's & Tower"
    )
    expect(decodeHotelHtmlEntities("&quot;Makkah&quot; &apos;Grand&apos; &#x26; Suites")).toBe(
      '"Makkah" \'Grand\' & Suites'
    )

    const skyPassHilton = canonicalizeHotelName(
      "makkah",
      "Hilton Suites &amp; Convention Makkah"
    )
    expect(skyPassHilton.isPlaceholder).toBe(false)
    expect(skyPassHilton.displayName).toBe("Hilton Suites & Convention Makkah")
    expect(skyPassHilton.canonicalKey).toBe("hilton-convention")

    const sawadEncoded = canonicalizeHotelName("makkah", "Sawad &amp; Afkar")
    expect(sawadEncoded.displayName).toBe("Sawad & Afkar")
    expect(sawadEncoded.orSimilar).toBe(false)
  })

  it("retains property-type disambiguators when stopword stripping leaves <= 1 token, preventing false merges", () => {
    // 1. Al Kiswah Tower vs Kiswah Plaza
    const kiswahTower = canonicalizeHotelName("makkah", "Al Kiswah Tower")
    const kiswahTowers = canonicalizeHotelName("makkah", "Al Kiswah Towers Hotel")
    const kiswahPlaza = canonicalizeHotelName("makkah", "Kiswah Plaza")
    expect(kiswahTower.canonicalKey).toBe("kiswah-tower")
    expect(kiswahTowers.canonicalKey).toBe("kiswah-tower")
    expect(kiswahPlaza.canonicalKey).toBe("kiswah-plaza")
    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        kiswahPlaza,
        [
          {
            id: "h-kiswah-tower",
            city: "makkah",
            canonicalKey: kiswahTower.canonicalKey,
            name: "Al Kiswah Towers",
          },
        ],
        []
      )
    ).toBeNull()

    // 2. Hilton Hotel vs Hilton Suites vs Hilton Convention
    const hiltonHotel = canonicalizeHotelName("makkah", "Hilton Hotel Makkah")
    const hiltonSuites = canonicalizeHotelName("makkah", "Hilton Suites Makkah")
    const hiltonConvention = canonicalizeHotelName(
      "makkah",
      "Hilton Convention Makkah"
    )
    expect(hiltonHotel.canonicalKey).toBe("hilton")
    expect(hiltonSuites.canonicalKey).toBe("hilton-suite")
    expect(hiltonConvention.canonicalKey).toBe("hilton-convention")
    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        hiltonSuites,
        [
          {
            id: "h-hilton-hotel",
            city: "makkah",
            canonicalKey: hiltonHotel.canonicalKey,
            name: "Hilton Hotel Makkah",
          },
          {
            id: "h-hilton-conv",
            city: "makkah",
            canonicalKey: hiltonConvention.canonicalKey,
            name: "Hilton Convention Makkah",
          },
        ],
        []
      )
    ).toBeNull()

    // 3. Safa Tower vs Safa Plaza
    const safaTower = canonicalizeHotelName("makkah", "Safa Tower")
    const safaPlaza = canonicalizeHotelName("makkah", "Safa Plaza")
    expect(safaTower.canonicalKey).toBe("safa-tower")
    expect(safaPlaza.canonicalKey).toBe("safa-plaza")
    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        safaPlaza,
        [
          {
            id: "h-safa-tower",
            city: "makkah",
            canonicalKey: safaTower.canonicalKey,
            name: "Safa Tower",
          },
        ],
        []
      )
    ).toBeNull()

    // 4. SAER MED-0054 vs MED-0050 disambiguated Madinah properties
    const med0054 = canonicalizeHotelName("madinah", "Al Eiman Tower Madinah")
    const med0050 = canonicalizeHotelName("madinah", "Al Eiman Residence Madinah")
    expect(med0054.canonicalKey).toBe("eiman-tower")
    expect(med0050.canonicalKey).toBe("eiman-residence")
    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        med0050,
        [
          {
            id: "med-0054",
            city: "madinah",
            canonicalKey: med0054.canonicalKey,
            name: "Al Eiman Tower Madinah",
          },
        ],
        []
      )
    ).toBeNull()

    // Multi-token distinct properties still strip generic stopwords cleanly
    expect(
      canonicalizeHotelName("makkah", "Swissotel Al Maqam Tower").canonicalKey
    ).toBe("swissotel-maqam")
    expect(
      canonicalizeHotelName("makkah", "Pullman Zamzam Makkah Hotel").canonicalKey
    ).toBe("pullman-zamzam")
  })

  it("unblocks real 5-star 'Makkah Hotel' while continuing to block generic placeholders", () => {
    const makkahHotel = canonicalizeHotelName("makkah", "Makkah Hotel")
    expect(makkahHotel.isPlaceholder).toBe(false)
    expect(makkahHotel.displayName).toBe("Makkah Hotel")
    expect(makkahHotel.canonicalKey).toBe("makkah-hotel")

    const makkahHotelUpper = canonicalizeHotelName("makkah", "MAKKAH HOTEL")
    expect(makkahHotelUpper.isPlaceholder).toBe(false)
    expect(makkahHotelUpper.canonicalKey).toBe("makkah-hotel")

    for (const generic of [
      "Madinah Hotel",
      "Medina Hotel",
      "Standard Hotel",
      "Economy Hotel",
      "Shuttle Hotel",
      "Hotel in Markazia",
    ]) {
      const res = canonicalizeHotelName("madinah", generic)
      expect(res.isPlaceholder, `Expected "${generic}" to be placeholder`).toBe(
        true
      )
      expect(res.canonicalKey).toBe("")
    }
  })

  it("enforces expanded QA_PLACEHOLDER_HOTEL_REGEX before vendor scrubbing across KPT/SAER junk labels", () => {
    const blockedLabels = [
      "ABC",
      "ABC HOTEL",
      "XYZ Hotel",
      "Testing Hotel",
      "Test Hotel",
      "KPT SPECIAL",
      "MAKKAH HOTEL ON CASH",
      "Madinah Out Source",
      "Apna Hotel",
      "TRANSPORT",
      "Transport Only",
      "ZIARAT",
      "MAKKAH ZIARAT",
      "MADINAH ZIYARAT",
      "Madinah Markazia",
      "Madinah Markazia / Similar",
      "Makkah Markaziyah",
    ]

    for (const label of blockedLabels) {
      const res = canonicalizeHotelName("makkah", label)
      expect(
        res.isPlaceholder,
        `Expected "${label}" to be rejected as placeholder`
      ).toBe(true)
      expect(res.canonicalKey).toBe("")
    }

    // Direct regex & helper parity
    expect(QA_PLACEHOLDER_HOTEL_REGEX.test("ABC")).toBe(true)
    expect(isQaPlaceholderHotelName("KPT SPECIAL")).toBe(true)
    expect(isQaPlaceholderHotelName("MAKKAH HOTEL ON CASH")).toBe(true)
    expect(isQaPlaceholderHotelName("TRANSPORT")).toBe(true)
    expect(isQaPlaceholderHotelName("MAKKAH ZIARAT")).toBe(true)
    expect(isQaPlaceholderHotelName("Madinah Markazia")).toBe(true)

    // Real hotels containing Markazia alongside an actual brand name stay allowed
    // and strip the Markazia zone stopword so they collapse onto the core hotel key.
    const realMarkaziaHotel = canonicalizeHotelName(
      "madinah",
      "Arjwan Al Madinah Markazia"
    )
    expect(realMarkaziaHotel.isPlaceholder).toBe(false)
    expect(realMarkaziaHotel.canonicalKey).toBe("arjwan")
  })

  it("normalizes KPT/SAER/SkyPass spelling typos into matching canonical keys", () => {
    expect(
      canonicalizeHotelName("makkah", "Fubdaq Al Kiswah Tower").canonicalKey
    ).toBe(canonicalizeHotelName("makkah", "Al Kiswah Tower").canonicalKey)
    expect(
      canonicalizeHotelName("makkah", "Fndaq Al Kiswah Tower").canonicalKey
    ).toBe(canonicalizeHotelName("makkah", "Al Kiswah Tower").canonicalKey)

    expect(canonicalizeHotelName("makkah", "Vocco Makkah").canonicalKey).toBe(
      canonicalizeHotelName("makkah", "Voco Makkah").canonicalKey
    )

    expect(
      canonicalizeHotelName("makkah", "Emaar Premiuam Hotel").canonicalKey
    ).toBe(canonicalizeHotelName("makkah", "Emaar Premium Hotel").canonicalKey)
    expect(
      canonicalizeHotelName("makkah", "Emaar Primum Hotel").canonicalKey
    ).toBe(canonicalizeHotelName("makkah", "Emaar Premium Hotel").canonicalKey)

    expect(
      canonicalizeHotelName("makkah", "Al Qilla Grand Hotel").canonicalKey
    ).toBe(canonicalizeHotelName("makkah", "Al Qila Grand Hotel").canonicalKey)

    expect(
      canonicalizeHotelName("makkah", "Al Juhani Ajayad Makkah").canonicalKey
    ).toBe(
      canonicalizeHotelName("makkah", "Al Juhani Ajyad Makkah").canonicalKey
    )
    expect(
      canonicalizeHotelName("makkah", "Al Juhani Ajiyad Makkah").canonicalKey
    ).toBe(
      canonicalizeHotelName("makkah", "Al Juhani Ajyad Makkah").canonicalKey
    )

    expect(
      canonicalizeHotelName("madinah", "Lolo Al Madinah").canonicalKey
    ).toBe(canonicalizeHotelName("madinah", "Lulu Al Madinah").canonicalKey)

    expect(
      canonicalizeHotelName("madinah", "Dar Al Hiujra Hotel").canonicalKey
    ).toBe(canonicalizeHotelName("madinah", "Dar Al Hijra Hotel").canonicalKey)

    expect(
      canonicalizeHotelName("madinah", "Anwar Al Madain Movenpick").canonicalKey
    ).toBe(
      canonicalizeHotelName("madinah", "Anwar Al Madinah Movenpick")
        .canonicalKey
    )

    expect(
      canonicalizeHotelName("makkah", "Al Johra Grand Hotel").canonicalKey
    ).toBe(
      canonicalizeHotelName("makkah", "Al Jawhara Grand Hotel").canonicalKey
    )

    const shutleHotel = canonicalizeHotelName(
      "makkah",
      "Bait Al Hajeej 2 Shutle Services"
    )
    expect(shutleHotel.displayName).toBe("Bait Al Hajeej 2")
    expect(shutleHotel.canonicalKey).toBe("bait-hajeej-2")
  })

  it("scrubs KPT, Kahror Pacca, SEI, ANAS, AFG, ARD, and SkyPass tokens while protecting legitimate names", () => {
    expect(scrubVendorBrandNames("KPT Emaar Grand Hotel")).toBe(
      "Emaar Grand Hotel"
    )
    expect(scrubVendorBrandNames("Kahror Pacca Travels - Voco Makkah")).toBe(
      "Voco Makkah"
    )
    expect(scrubVendorBrandNames("SEI Saja Al Madinah")).toBe(
      "Saja Al Madinah"
    )
    expect(scrubVendorBrandNames("ANAS Diyar Safa Madinah")).toBe(
      "Diyar Safa Madinah"
    )
    expect(scrubVendorBrandNames("AFG Al Kiswah Tower")).toBe("Al Kiswah Tower")
    expect(scrubVendorBrandNames("ARD Anwar Al Madinah")).toBe(
      "Anwar Al Madinah"
    )
    expect(scrubVendorBrandNames("SkyPass Travels Fairmont Makkah")).toBe(
      "Fairmont Makkah"
    )
    expect(
      scrubVendorBrandNames(
        "Fly Jinnah from Jinnah International Airport to Rahimia Al Palace"
      )
    ).toBe("Fly Jinnah from Jinnah International Airport to Rahimia Al Palace")
  })

  it("excludes '/ old <name>' and '/ ex <name>' suffixes from orSimilar while preserving real compound alternatives", () => {
    const slashOld = canonicalizeHotelName(
      "makkah",
      "Voco Makkah / old Al Massa"
    )
    expect(slashOld.isPlaceholder).toBe(false)
    expect(slashOld.orSimilar).toBe(false)
    expect(slashOld.displayName).toBe("Voco Makkah")
    expect(slashOld.canonicalKey).toBe("voco")

    const slashOldName = canonicalizeHotelName(
      "makkah",
      "Emaar Grand / Old Name Dar Al Eiman"
    )
    expect(slashOldName.orSimilar).toBe(false)
    expect(slashOldName.displayName).toBe("Emaar Grand")

    const slashEx = canonicalizeHotelName(
      "madinah",
      "Saja Al Madinah / ex Crown Plaza"
    )
    expect(slashEx.orSimilar).toBe(false)
    expect(slashEx.displayName).toBe("Saja Al Madinah")

    const realAlternative = canonicalizeHotelName(
      "makkah",
      "Emaar Grand / Al Massa Grand"
    )
    expect(realAlternative.orSimilar).toBe(true)
    expect(realAlternative.primaryCandidateName).toBe("Emaar Grand")
  })

  it("extracts inline distances and coerces vendor distanceMeters < 50m to null while preserving Fairmont 0m in DB schema", () => {
    expect(extractInlineDistanceMeters("Mather Al Jewar (550m)")).toBe(550)
    expect(extractInlineDistanceMeters("Al Kiswah Tower 1.2 km")).toBe(1200)
    expect(extractInlineDistanceMeters("Zad Al Bait 850 MERTER")).toBe(850)
    expect(extractInlineDistanceMeters("Diyar Safa (500-600 METER)")).toBe(550)
    expect(extractInlineDistanceMeters("Clock Tower 8m")).toBeNull()
    expect(extractInlineDistanceMeters("Haram Front 49m")).toBeNull()
    expect(extractInlineDistanceMeters("Swissotel 50m")).toBe(50)

    expect(
      canonicalizeHotelName("makkah", "Mather Al Jewar (550m)").extractedDistanceMeters
    ).toBe(550)
    expect(
      canonicalizeHotelName("makkah", "Swissotel Makkah (12m)").extractedDistanceMeters
    ).toBeNull()

    // Vendor-sync coercion helper drops < 50m noise and accepts fallback >= 50m
    expect(coerceVendorDistanceMeters(0)).toBeNull()
    expect(coerceVendorDistanceMeters(8)).toBeNull()
    expect(coerceVendorDistanceMeters(49)).toBeNull()
    expect(coerceVendorDistanceMeters(50)).toBe(50)
    expect(coerceVendorDistanceMeters(8, 650)).toBe(650)

    // Vendor-sync Zod schema coerces < 50m to null
    const parsedVendorLow = alRamlahVendorSyncHotelV2Schema.parse({
      name: "Clock Tower Hotel",
      stars: 5,
      distanceMeters: 8,
      isShuttle: false,
    })
    expect(parsedVendorLow.distanceMeters).toBeNull()

    const parsedVendorZero = alRamlahVendorSyncHotelV2Schema.parse({
      name: "Clock Tower Hotel",
      stars: 5,
      distanceMeters: 0,
      isShuttle: false,
    })
    expect(parsedVendorZero.distanceMeters).toBeNull()

    const parsedVendorValid = alRamlahVendorSyncHotelV2Schema.parse({
      name: "Swissotel Makkah",
      stars: 5,
      distanceMeters: 50,
      isShuttle: false,
    })
    expect(parsedVendorValid.distanceMeters).toBe(50)

    // Admin catalog DB hotelSchema preserves Fairmont 0m untouched
    const fairmontDb = hotelSchema.parse({
      name: "Fairmont Makkah Clock Royal Tower",
      city: "makkah",
      starRating: 5,
      distanceMeters: 0,
      distanceLabel: "0m Courtyard Access (Direct Haram / Clock Tower)",
      accessType: "walking",
    })
    expect(fairmontDb.distanceMeters).toBe(0)
  })

  it("collapses all 8 production duplicate pairs, matches stale DB canonical_keys, normalizes hyphenated numbers (Ajiyal -2), and keeps Makkah Hotel unblocked + Fairmont 0m preserved", () => {
    const productionDuplicatePairs: ReadonlyArray<{
      readonly label: string
      readonly city: "makkah" | "madinah"
      readonly incomingName: string
      readonly existingName: string
      readonly staleDbCanonicalKey: string
      readonly expectedCanonicalKey: string
    }> = [
      {
        label: "Abraj Taibah Silver vs Abraj Tabah Silver",
        city: "madinah",
        incomingName: "Abraj Taibah Silver",
        existingName: "Abraj Tabah Silver",
        staleDbCanonicalKey: "abraj-tabah-silver",
        expectedCanonicalKey: "abraj-taibah-silver",
      },
      {
        label: "Mathar Al Jewar Makkah vs Mather Al Jiwar",
        city: "makkah",
        incomingName: "Mather Al Jiwar",
        existingName: "Mathar Al Jewar Makkah",
        staleDbCanonicalKey: "mathar-al-jewar",
        expectedCanonicalKey: "mather-jewar",
      },
      {
        label: "Rua Khair vs Rou Khair",
        city: "madinah",
        incomingName: "Rua Khair",
        existingName: "Rou Khair",
        staleDbCanonicalKey: "rou-khair",
        expectedCanonicalKey: "rua-khair",
      },
      {
        label: "Anwar Al Rayan Makkah vs Anwar Al Rayan",
        city: "makkah",
        incomingName: "Anwar Al Rayan",
        existingName: "Anwar Al Rayan Makkah",
        staleDbCanonicalKey: "anwar-al-rayan",
        expectedCanonicalKey: "anwar-rayan",
      },
      {
        label: "Al Kiswah Tower vs Al Kiswah Towers Hotel",
        city: "makkah",
        incomingName: "Al Kiswah Tower",
        existingName: "Al Kiswah Towers Hotel",
        staleDbCanonicalKey: "al-kiswah-towers-hotel",
        expectedCanonicalKey: "kiswah-tower",
      },
      {
        label: "Rawafed Al Asmiah Hotel vs Rawafed Al Asmiah Shuttle Hotel",
        city: "makkah",
        incomingName: "Rawafed Al Asmiah Hotel",
        existingName: "Rawafed Al Asmiah Shuttle Hotel",
        staleDbCanonicalKey: "rawafed-asmiah-shuttle",
        expectedCanonicalKey: "rawafed-asmiah",
      },
      {
        label: "Arjwan Al Madinah /SIMILER MARKAZIA vs Arjwan Al Madinah",
        city: "madinah",
        incomingName: "Arjwan Al Madinah /SIMILER MARKAZIA",
        existingName: "Arjwan Al Madinah",
        staleDbCanonicalKey: "arjwan-markazia",
        expectedCanonicalKey: "arjwan",
      },
      {
        label: "Manazil Al Marjan vs Manazil Al Marjhaan",
        city: "madinah",
        incomingName: "Manazil Al Marjan",
        existingName: "Manazil Al Marjhaan",
        staleDbCanonicalKey: "manazil-marjhaan",
        expectedCanonicalKey: "manazil-marjan",
      },
    ]

    for (const pair of productionDuplicatePairs) {
      const incoming = canonicalizeHotelName(pair.city, pair.incomingName)
      const existing = canonicalizeHotelName(pair.city, pair.existingName)
      expect(incoming.isPlaceholder, pair.label).toBe(false)
      expect(existing.isPlaceholder, pair.label).toBe(false)
      expect(incoming.canonicalKey, pair.label).toBe(pair.expectedCanonicalKey)
      expect(existing.canonicalKey, pair.label).toBe(pair.expectedCanonicalKey)

      // Match must succeed even when DB holds an older stale canonical_key
      const match = findBestCanonicalHotelMatch(
        pair.city,
        incoming,
        [
          {
            id: `h-${pair.expectedCanonicalKey}`,
            city: pair.city,
            canonicalKey: pair.staleDbCanonicalKey,
            name: pair.existingName,
          },
        ],
        []
      )
      expect(match, `${pair.label} (stale key=${pair.staleDbCanonicalKey})`).toEqual({
        hotelId: `h-${pair.expectedCanonicalKey}`,
        matchTier: "canonical_key",
      })
    }

    // Additional stale DB canonical_key variants from production audit (#333)
    expect(
      findBestCanonicalHotelMatch(
        "makkah",
        canonicalizeHotelName("makkah", "Rawafed Al Asmiah Shuttle Hotel"),
        [
          {
            id: "h-rawafed-stale",
            city: "makkah",
            canonicalKey: "rawafed-al-asmiah",
            name: "Rawafed Al Asmiah Hotel",
          },
        ],
        []
      )
    ).toEqual({ hotelId: "h-rawafed-stale", matchTier: "canonical_key" })

    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        canonicalizeHotelName("madinah", "Manazil Al Marjhaan Al Madina"),
        [
          {
            id: "h-marjan-stale",
            city: "madinah",
            canonicalKey: "manazil-al-marjan",
            name: "Manazil Al Marjan Al Madinah",
          },
        ],
        []
      )
    ).toEqual({ hotelId: "h-marjan-stale", matchTier: "canonical_key" })

    // Split on '/' BEFORE OR_SIMILAR_RE strips '/SIMILER'
    const arjwanSlash = canonicalizeHotelName(
      "madinah",
      "ARJWAN AL MADINAH /SIMILER MARKAZIA"
    )
    expect(arjwanSlash.orSimilar).toBe(true)
    expect(arjwanSlash.displayName).toBe("Arjwan Al Madinah")
    expect(arjwanSlash.primaryCandidateName).toBe("Arjwan Al Madinah")
    expect(arjwanSlash.canonicalKey).toBe("arjwan")

    // Expanded transliteration coverage
    for (const [city, left, right, expected] of [
      ["madinah", "Abraj Taiba Silver", "Abraj Taybah Silver", "abraj-taibah-silver"],
      ["madinah", "Roua Khair", "Roaa Khair", "rua-khair"],
      ["makkah", "Al Zehbi Grand", "Al Zahbi Grand", "zahbi-grand"],
      ["madinah", "Dar Al Hijrah", "Dar Al Hijra", "dar-hijrah"],
      ["makkah", "Al Qasar Royal", "Al Qasr Royal", "qasr-royal"],
    ] as const) {
      expect(canonicalizeHotelName(city, left).canonicalKey).toBe(expected)
      expect(canonicalizeHotelName(city, right).canonicalKey).toBe(expected)
    }

    // Hyphenated number normalization in cleanHotelPhrase (`Ajiyal -2` -> `Ajiyal 2`)
    const ajiyalHyphen = canonicalizeHotelName("madinah", "Ajiyal -2")
    const ajyalClean = canonicalizeHotelName("madinah", "Ajyal 2")
    const ajiyalTaiba = canonicalizeHotelName("madinah", "Ajiyal Taiba")
    expect(ajiyalHyphen.isPlaceholder).toBe(false)
    expect(ajiyalHyphen.displayName).toBe("Ajiyal 2")
    expect(ajiyalHyphen.canonicalKey).toBe("ajyal-2")
    expect(ajyalClean.canonicalKey).toBe("ajyal-2")
    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        ajiyalHyphen,
        [
          {
            id: "h-ajyal-2",
            city: "madinah",
            canonicalKey: "ajiyal-2",
            name: "Ajiyal -2",
          },
          {
            id: "h-ajyal-taiba",
            city: "madinah",
            canonicalKey: "ajyal-taibah",
            name: "Ajiyal Taiba",
          },
        ],
        []
      )
    ).toEqual({ hotelId: "h-ajyal-2", matchTier: "canonical_key" })
    expect(
      findBestCanonicalHotelMatch(
        "madinah",
        ajiyalTaiba,
        [
          {
            id: "h-ajyal-2",
            city: "madinah",
            canonicalKey: "ajyal-2",
            name: "Ajyal 2",
          },
        ],
        []
      )
    ).toBeNull()

    // Makkah Hotel stays unblocked while Makkah Shuttle Hotel remains a placeholder
    const makkahHotel = canonicalizeHotelName("makkah", "Makkah Hotel")
    expect(makkahHotel.isPlaceholder).toBe(false)
    expect(makkahHotel.canonicalKey).toBe("makkah-hotel")
    expect(
      canonicalizeHotelName("makkah", "Makkah Shuttle Hotel").isPlaceholder
    ).toBe(true)

    // Fairmont 0m remains valid in DB catalog schema
    const fairmont = hotelSchema.parse({
      name: "Fairmont Makkah Clock Royal Tower",
      city: "makkah",
      starRating: 5,
      distanceMeters: 0,
      distanceLabel: "0m Haram Courtyard",
      accessType: "walking",
    })
    expect(fairmont.distanceMeters).toBe(0)
  })
})
