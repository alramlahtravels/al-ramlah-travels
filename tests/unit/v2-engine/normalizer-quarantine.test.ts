// covers: AC-2
import { describe, expect, it } from "vitest"
import {
  detectPropertyGuarantee,
  detectShuttleByHotelNameOrFlag,
  isValidMongoObjectId,
  normalizeAndQuarantineFlightGroup,
  normalizeAndQuarantineGroupTicket,
  normalizeAndQuarantineHotelRateCard,
  normalizeAndQuarantinePackageOption,
  normalizeAndQuarantineTransportRateCard,
  normalizeAndQuarantineVisaRateCard,
  normalizeBaggageAllowance,
  parseRahimiaDotNetDateToPktIso,
  resolvePackageInclusions,
  stripBolaAndLeakedInternals,
} from "@/lib/v2-engine"

// Fixed reference: 2026-12-30 12:00 PKT
const NOW_MS = Date.UTC(2026, 11, 30, 7, 0, 0)

describe("normalizer-quarantine (AC-2, P-01..P-39, D-20)", () => {
  it("strips BOLA PII, leaked buying* fields, PNRs, and broken YouTube URLs (P-24, P-37)", () => {
    const cleaned = stripBolaAndLeakedInternals({
      id: "grp-1",
      bookings: [{ id: 1, passportNumber: "AB123456" }],
      passengers: [{ name: "Third Party" }],
      passportExpiry: "2030-01-01",
      cnic: "35202-0000000-1",
      buyingPrice: 120_000,
      buyingRoe: 74.5,
      purchasePrice: 118_000,
      "data-adult_pkr": "175000",
      "data-pnr_1": "XYZ789",
      nested: {
        title: "Safe Package",
        promoVideo: "https://www.youtube.com/results?search_query=hotel",
        placeholderVideo: "https://youtu.be/watch?v=YOUR_LINK",
        realVideo: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        buyingRate: 500,
      },
    })

    expect(cleaned).toEqual({
      id: "grp-1",
      nested: {
        title: "Safe Package",
        promoVideo: null,
        placeholderVideo: null,
        realVideo: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
    })
  })

  it("parses Rahimia /Date(ms)/ strictly in PKT (UTC+5) (P-18)", () => {
    // 2027-01-14 19:00 UTC === 2027-01-15 00:00 PKT
    const epoch = Date.UTC(2027, 0, 14, 19, 0, 0)
    expect(parseRahimiaDotNetDateToPktIso(`/Date(${epoch})/`)).toBe(
      "2027-01-15"
    )
    expect(parseRahimiaDotNetDateToPktIso(`/Date(${epoch}+0500)/`)).toBe(
      "2027-01-15"
    )
    expect(parseRahimiaDotNetDateToPktIso("not-a-date")).toBeNull()
  })

  it("validates strict 24-hex MongoDB ObjectIds (P-36)", () => {
    expect(isValidMongoObjectId("6a64a79de34569f29b78f454")).toBe(true)
    expect(isValidMongoObjectId("ecrm_1234567890")).toBe(false)
    expect(isValidMongoObjectId("upsky_99")).toBe(false)
    expect(isValidMongoObjectId("6a64a79de345")).toBe(false)
  })

  it("normalizes baggage strings, IKG typo, and MCT SV header '1' bug", () => {
    const ikg = normalizeBaggageAllowance("10 IKG")
    expect(ikg.baggageAllowance).toBe("10 KG")
    expect(ikg.outboundBaggageKg).toBe(10)

    const verbose = normalizeBaggageAllowance(
      "OB 20 / IB 30 IN 02 PCS + 10 KG HAND CARRY"
    )
    expect(verbose.outboundBaggageKg).toBe(20)
    expect(verbose.returnBaggageKg).toBe(30)
    expect(verbose.handCarryKg).toBe(10)

    const mctBug = normalizeBaggageAllowance("1", {
      outboundLegs: [{ baggage: "1PC X 23 KG" }],
      returnLegs: [{ baggage: "2PC X 23 KG" }],
    })
    expect(mctBug.outboundBaggageKg).toBe(23)
    expect(mctBug.returnBaggageKg).toBe(46)

    const doubleKg = normalizeBaggageAllowance("20+07 kg KG")
    expect(doubleKg.baggageAllowance).toBe("20+07 KG")
    expect(doubleKg.outboundBaggageKg).toBe(20)
    expect(doubleKg.handCarryKg).toBe(7)
  })

  it("enforces D-20 fail-closed inclusions across all 13 portals", () => {
    const jinnahWithGifts = resolvePackageInclusions("jinnah_mcp", {
      freeGifts: ["Taif Ziyarat", "Umrah from Taif", "Makkah Ziyarat", "Madina Ziyarat"],
      inFlightMealIncluded: undefined,
    })
    expect(jinnahWithGifts.includesZiyarat).toBe(true)
    expect(jinnahWithGifts.giftedInclusions).toEqual([
      "Taif Ziyarat",
      "Umrah from Taif",
      "Makkah Ziyarat",
      "Madina Ziyarat",
    ])
    expect(jinnahWithGifts.hotelMealPlan).toBe("room_only")
    expect(jinnahWithGifts.includesZamzam).toBe(false)
    expect(jinnahWithGifts.inFlightMealIncluded).toBeNull()

    const jinnahWithoutGifts = resolvePackageInclusions("jinnah_mcp", {
      freeGifts: [],
    })
    expect(jinnahWithoutGifts.includesZiyarat).toBe(false)
    expect(jinnahWithoutGifts.giftedInclusions).toEqual([])

    const mctTrue = resolvePackageInclusions("mct_mcp", {
      ziarat: true,
      inFlightMealIncluded: "No",
    })
    expect(mctTrue.includesZiyarat).toBe(true)
    expect(mctTrue.giftedInclusions).toEqual(["Ziyarat Included"])
    expect(mctTrue.inFlightMealIncluded).toBeNull() // MCT meal "No" unreliable bug

    const mctFalse = resolvePackageInclusions("mct_mcp", { ziarat: false })
    expect(mctFalse.includesZiyarat).toBe(false)
    expect(mctFalse.giftedInclusions).toEqual([])

    // ALL other 11+ adapters stay strictly false even if raw text claims Ziyarat
    for (const adapter of [
      "travelnetwork_mcp",
      "kpt_mcp",
      "upsky_mcp",
      "rahimia_mcp",
      "saer_mcp",
      "tfc_mcp",
      "skypass_mcp",
      "alsaboor_mcp",
      "amaarshoaib_mcp",
      "alhaider_mcp",
      "travelsnetwork_gds",
    ] as const) {
      const res = resolvePackageInclusions(adapter, {
        ziarat: true,
        freeGifts: ["Taif Ziyarat", "Makkah Ziyarat"],
        inFlightMealIncluded: "Meal Included",
      })
      expect(res.includesZiyarat).toBe(false)
      expect(res.giftedInclusions).toEqual([])
      expect(res.includesZamzam).toBe(false)
      expect(res.hotelMealPlan).toBe("room_only")
      if (adapter === "travelsnetwork_gds") {
        expect(res.inFlightMealIncluded).toBeNull()
      }
    }

    // P-08: UpSky bundled Shirkah visa implies shared bus transport even if flag omitted
    const upskyTransport = resolvePackageInclusions("upsky_mcp", {
      includesTransport: false,
      visaType: "transport",
      visaRoute: "JED-MAK-MED-MAK-JED",
    })
    expect(upskyTransport.includesTransport).toBe(true)
  })

  it("detects shuttle by hotel name (Kiswah 1000m YES, Anwar Al Rayan 1200m NO) and or_similar_pool", () => {
    expect(detectShuttleByHotelNameOrFlag("Al Kiswah Tower", false, 1000)).toBe(
      true
    )
    expect(detectShuttleByHotelNameOrFlag("Anwar Al Rayan", false, 1200)).toBe(
      false
    )
    expect(detectShuttleByHotelNameOrFlag("Generic Hotel", true, 600)).toBe(
      true
    )

    expect(detectPropertyGuarantee("saer_mcp", "Emaar Grand", false)).toBe(
      "exact"
    )
    expect(
      detectPropertyGuarantee("saer_mcp", "Emaar Grand / Emaar Elite", false)
    ).toBe("or_similar_pool")
    expect(
      detectPropertyGuarantee("travelnetwork_mcp", "Emaar Grand", false)
    ).toBe("or_similar_pool")
    expect(detectPropertyGuarantee("jinnah_mcp", "Nazeel Al Mashaer", false)).toBe(
      "or_similar_pool"
    )
  })

  it("normalizes flight groups from legs[] and maps SAUDI ARABIAN AIRLINES -> SV", () => {
    const res = normalizeAndQuarantineFlightGroup(
      {
        adapter: "saer_mcp",
        vendorExternalRef: "saer-fg-1",
        airlineCode: "SAUDI ARABIAN AIRLINES",
        stopsCount: 1, // false SAER "1-Stop" label overridden by direct legs[]
        totalSeats: 20,
        vendorAvailableSeats: 12,
        outboundLegs: [
          {
            originCode: "LHE",
            destinationCode: "JED",
            departureDate: "2027-01-20",
            departureTime: "01:35",
            arrivalTime: "05:15",
            flightNumber: "SV-0739",
          },
        ],
        returnLegs: [
          {
            originCode: "JED",
            destinationCode: "LHE",
            departureDate: "2027-02-09",
            departureTime: "16:35",
            arrivalTime: "23:10",
            flightNumber: "734",
          },
        ],
      },
      NOW_MS
    )

    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.value.airlineCode).toBe("SV")
      expect(res.value.isDirect).toBe(true)
      expect(res.value.stopsCount).toBe(0)
      expect(res.value.outboundFlightNo).toBe("SV739")
      expect(res.value.returnFlightNo).toBe("SV734")
      expect(res.value.canonicalFlightKey).toBe(
        "SV:LHE:JED:2027-01-20:2027-02-09:SV739:SV734:0S"
      )
    }
  })

  it("quarantines MCT gms_id!=null, TFC invalid ObjectId, <2d/past/inverted dates, and P-05 carrier mismatch", () => {
    // MCT gms_id != null (P-25)
    const mctResold = normalizeAndQuarantineGroupTicket(
      {
        adapter: "mct_mcp",
        vendorExternalRef: "mct-10",
        gmsId: 1,
        airlineCode: "SV",
        originCode: "MUX",
        destinationCode: "JED",
        outboundFlightNo: "SV801",
        outboundDate: "2027-01-20",
        isRoundTrip: false,
        adultPricePkr: 110_000,
      },
      NOW_MS
    )
    expect(mctResold.ok).toBe(false)
    if (!mctResold.ok) expect(mctResold.code).toBe("MCT_GMS_RESOLD")

    // TFC invalid Mongo ObjectId (P-36)
    const badMongo = normalizeAndQuarantinePackageOption(
      {
        adapter: "tfc_mcp",
        vendorExternalRef: "bad",
        mongoId: "ecrm_1005",
        title: "Test Pkg",
        stayLegs: [{ city: "makkah", hotelName: "Emaar Grand", nights: 10 }],
        quadPkr: 250_000,
      },
      NOW_MS
    )
    expect(badMongo.ok).toBe(false)
    if (!badMongo.ok) expect(badMongo.code).toBe("INVALID_MONGO_OBJECT_ID")

    // <2 PKT days Umrah departure
    const tooSoon = normalizeAndQuarantineFlightGroup(
      {
        adapter: "upsky_mcp",
        vendorExternalRef: "up-3769",
        airlineCode: "SV",
        originCode: "LHE",
        arrivalAirportCode: "JED",
        departureDate: "2026-12-31",
        returnDate: "2027-01-20",
        outboundFlightNo: "SV739",
      },
      NOW_MS
    )
    expect(tooSoon.ok).toBe(false)
    if (!tooSoon.ok) expect(tooSoon.code).toBe("TOO_SOON_DEPARTURE")

    // Inverted SAER 3797 return <= departure
    const inverted = normalizeAndQuarantineFlightGroup(
      {
        adapter: "saer_mcp",
        vendorExternalRef: "3797",
        airlineCode: "SV",
        originCode: "LHE",
        arrivalAirportCode: "JED",
        departureDate: "2027-01-20",
        returnDate: "2027-01-09",
        outboundFlightNo: "SV739",
      },
      NOW_MS
    )
    expect(inverted.ok).toBe(false)
    if (!inverted.ok) expect(inverted.code).toBe("INVERTED_DATES")

    // KPT AG-915 carrier vs flight prefix mismatch (P-05)
    const mismatch = normalizeAndQuarantineGroupTicket(
      {
        adapter: "kpt_mcp",
        vendorExternalRef: "AG-915",
        airlineCode: "G9",
        originCode: "MUX",
        destinationCode: "SHJ",
        outboundFlightNo: "PF746",
        outboundDate: "2027-01-25",
        isRoundTrip: false,
        adultPricePkr: 90_000,
      },
      NOW_MS
    )
    expect(mismatch.ok).toBe(false)
    if (!mismatch.ok) expect(mismatch.code).toBe("CARRIER_PREFIX_MISMATCH")
  })

  it("handles P-10 <5k, P-11 1 PKR sentinel, P-16 child>adult clamp, KPT 8.00m typo, SAER rounding & null sharing (P-20)", () => {
    const pkg = normalizeAndQuarantinePackageOption(
      {
        adapter: "saer_mcp",
        vendorExternalRef: "saer-pkg-1",
        title: "SAER.PK 20N Madinah First",
        departureDate: "2027-01-20",
        returnDate: "2027-02-09",
        durationDays: 20,
        sharingPkr: null,
        quadPkr: 280_123.67,
        triplePkr: 310_456.49,
        doublePkr: 350_000,
        cwbPkr: 2_050_000, // TN 10x CWB typo -> null + warn
        infantPkr: 72_230,
        stayLegs: [
          {
            legOrder: 1,
            city: "madinah",
            hotelName: "Saja Al Madinah",
            nights: 10,
            distanceMeters: 8, // KPT 8.00m typo -> null + warn
          },
          {
            legOrder: 2,
            city: "makkah",
            hotelName: "Sawad & Afkar",
            nights: 10,
            distanceMeters: 0, // SAER 0m -> null
          },
        ],
      },
      NOW_MS
    )
    expect(pkg.ok).toBe(true)
    if (pkg.ok) {
      expect(pkg.value.rawSharingPkr).toBeNull()
      expect(pkg.value.rawQuadPkr).toBe(280_124)
      expect(pkg.value.rawTriplePkr).toBe(310_456)
      expect(pkg.value.rawCwbPkr).toBeNull()
      expect(pkg.value.stayLegs[0]?.city).toBe("madinah") // MED-first order preserved
      expect(pkg.value.stayLegs[0]?.distanceMetersSnapshot).toBeNull()
      expect(pkg.value.stayLegs[1]?.distanceMetersSnapshot).toBeNull()
      expect(pkg.value.title).not.toMatch(/saer\.pk/i)
    }

    // Amaar AG-1230: child > adult clamped; Al-Saboor 1 PKR infant -> null
    const ticket = normalizeAndQuarantineGroupTicket(
      {
        adapter: "amaarshoaib_mcp",
        vendorExternalRef: "AG-1230",
        airlineCode: "SV",
        isRoundTrip: true,
        adultPricePkr: 179_500,
        childPricePkr: 183_000,
        infantPricePkr: 1,
        outboundLegs: [
          {
            originCode: "MUX",
            destinationCode: "JED",
            departureDate: "2027-01-20",
            flightNumber: "SV801",
          },
        ],
        returnLegs: [
          {
            originCode: "JED",
            destinationCode: "RUH",
            departureDate: "2027-02-04",
            flightNumber: "SV1022",
          },
          {
            originCode: "RUH",
            destinationCode: "MUX",
            departureDate: "2027-02-04",
            flightNumber: "SV736",
          },
        ],
      },
      NOW_MS
    )
    expect(ticket.ok).toBe(true)
    if (ticket.ok) {
      expect(ticket.value.sector).toBe("MUX-JED-MUX") // leg-derived, overrides LHE bug
      expect(ticket.value.stopsCount).toBe(1)
      expect(ticket.value.viaAirportCode).toBe("RUH")
      expect(ticket.value.rawChildPricePkr).toBe(179_500)
      expect(ticket.value.rawInfantPricePkr).toBeNull()
      expect(ticket.value.infantPolicy).toBe("on_call")
    }

    // Adult < 5000 PKR hard-rejected
    const cheapTicket = normalizeAndQuarantineGroupTicket(
      {
        adapter: "alsaboor_mcp",
        vendorExternalRef: "bad-1",
        airlineCode: "SV",
        originCode: "LHE",
        destinationCode: "JED",
        outboundFlightNo: "SV739",
        outboundDate: "2027-01-20",
        isRoundTrip: false,
        adultPricePkr: 1,
      },
      NOW_MS
    )
    expect(cheapTicket.ok).toBe(false)
    if (!cheapTicket.ok) expect(cheapTicket.code).toBe("PRICE_BELOW_MIN_5000")
  })

  it("quarantines TFC 450k visa typo, synthetic hotels, and UpSky currency anomalies (P-38)", () => {
    const visaPkrTypo = normalizeAndQuarantineVisaRateCard({
      adapter: "tfc_mcp",
      vendorRateRef: "visa-1",
      durationBand: "short_term_30d",
      currency: "PKR",
      adultPayable: 45_000,
      childPayable: 450_000,
    })
    expect(visaPkrTypo.ok).toBe(false)
    if (!visaPkrTypo.ok) expect(visaPkrTypo.code).toBe("VISA_PRICE_TYPO_CAP")

    const visaSarTypo = normalizeAndQuarantineVisaRateCard({
      adapter: "amaarshoaib_mcp",
      vendorRateRef: "visa-2",
      durationBand: "short_term_30d",
      currency: "SAR",
      adultPayable: 2_600,
    })
    expect(visaSarTypo.ok).toBe(false)
    if (!visaSarTypo.ok) expect(visaSarTypo.code).toBe("VISA_PRICE_TYPO_CAP")

    const synthHotel = normalizeAndQuarantineHotelRateCard({
      adapter: "tfc_mcp",
      vendorRateRef: "h-1",
      city: "makkah",
      hotelName: "Any Hotel in Markazia",
      roomKind: "private_room",
      pricingBasis: "per_room_night",
      currency: "SAR",
      vendorPayableAmount: 350,
    })
    expect(synthHotel.ok).toBe(false)
    if (!synthHotel.ok) expect(synthHotel.code).toBe("SYNTHETIC_HOTEL_NAME")

    const upskyCurrencyMix = normalizeAndQuarantineTransportRateCard({
      adapter: "upsky_mcp",
      vendorRateRef: "t-1",
      routeLabel: "JED-MAK",
      vehicleLabel: "SUV",
      currency: "SAR",
      vendorPayableAmount: 25_000,
    })
    expect(upskyCurrencyMix.ok).toBe(false)
    if (!upskyCurrencyMix.ok) expect(upskyCurrencyMix.code).toBe("CURRENCY_ANOMALY")

    const pkrTooLow = normalizeAndQuarantineHotelRateCard({
      adapter: "upsky_mcp",
      vendorRateRef: "h-2",
      city: "makkah",
      hotelName: "Emaar Grand",
      roomKind: "private_room",
      pricingBasis: "per_room_night",
      currency: "PKR",
      vendorPayableAmount: 450,
    })
    expect(pkrTooLow.ok).toBe(false)
    if (!pkrTooLow.ok) expect(pkrTooLow.code).toBe("CURRENCY_ANOMALY")

    const validBus = normalizeAndQuarantineTransportRateCard({
      adapter: "amaarshoaib_mcp",
      vendorRateRef: "bus-1",
      routeLabel: "Makkah Ziyarat",
      vehicleLabel: "Sharing Bus",
      currency: "SAR",
      vendorPayableAmount: 85,
    })
    expect(validBus.ok).toBe(true)
    if (validBus.ok) {
      expect(validBus.value.serviceKind).toBe("ziyarat_tour")
    }
  })
})
