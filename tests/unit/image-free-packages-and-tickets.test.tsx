// covers: AC-6, AC-8, AC-9
import "../setup/hermetic-env"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { GroupTicketsExplorer } from "@/components/public/group-tickets-explorer"
import { UmrahPackageCard } from "@/components/public/umrah-package-card"
import { buildGroupTicketsHubJsonLd, serializeJsonLd } from "@/lib/seo/json-ld"
import type {
  PublicGroupPackageDto,
  PublicGroupTicketDto,
} from "@/lib/seo/public-queries"
import { PUBLIC_SEO_PATHS } from "@/lib/seo/revalidate-public"

const UNIT_DIR = path.dirname(fileURLToPath(import.meta.url))
const WEB_ROOT = path.resolve(UNIT_DIR, "../..")

function makeSamplePackage(
  overrides: Partial<PublicGroupPackageDto> = {}
): PublicGroupPackageDto {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "15-days-courtyard-gold-umrah",
    title: "15 Days Courtyard Gold Umrah",
    tier: "gold",
    packageMode: "with_flight",
    durationDays: 15,
    makkahNights: 8,
    madinahNights: 6,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    sharingPricePkr: 0,
    quintPricePkr: 365_000,
    quadPricePkr: 415_000,
    triplePricePkr: 455_000,
    doublePricePkr: 515_000,
    childWithoutBedPricePkr: 175_000,
    infantPricePkr: 72_000,
    makkahHotelNameSnapshot: "Swissotel Al Maqam Makkah",
    makkahDistanceMeters: 50,
    makkahStars: 5,
    makkahIsShuttle: false,
    madinahHotelNameSnapshot: "Anwar Al Madinah Movenpick",
    madinahDistanceMeters: 40,
    madinahStars: 5,
    madinahIsShuttle: false,
    giftedInclusions: ["5L Zamzam Water", "Pilgrim Backpack & Ihram"],
    multiHotelOptions: [
      {
        pkgCode: "OPT-SWISS",
        label: "Swissotel Standard",
        makkahHotelName: "Swissotel Al Maqam Makkah",
        makkahDistance: "50m Haram",
        makkahShuttle: false,
        madinahHotelName: "Anwar Al Madinah Movenpick",
        madinahDistance: "40m Markaziyah",
        madinahShuttle: false,
        sharingPricePkr: 0,
        quintPricePkr: 365_000,
        quadPricePkr: 415_000,
        triplePricePkr: 455_000,
        doublePricePkr: 515_000,
      },
      {
        pkgCode: "OPT-FAIRMONT",
        label: "Fairmont Clock Tower Upgrade",
        makkahHotelName: "Fairmont Makkah Clock Royal Tower",
        makkahDistance: "0m Courtyard",
        makkahShuttle: false,
        madinahHotelName: "Pullman Zamzam Madinah",
        madinahDistance: "80m Markaziyah",
        madinahShuttle: false,
        sharingPricePkr: 0,
        quintPricePkr: 420_000,
        quadPricePkr: 470_000,
        triplePricePkr: 520_000,
        doublePricePkr: 595_000,
      },
    ],
    highlights: ["Direct Saudia Flight", "Guided Haramain Ziyarat"],
    isFeatured: true,
    isActive: true,
    sortOrder: 0,
    updatedAt: new Date("2026-11-28T00:00:00.000Z"),
    airline: {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Saudia",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: false,
    },
    makkahHotel: null,
    madinahHotel: null,
    departures: [
      {
        id: "dep-lhe-1",
        packageId: "11111111-1111-4111-8111-111111111111",
        batchCode: "UPK-LHE-2612-01",
        departureCityId: "33333333-3333-4333-8333-333333333333",
        departureCity: {
          id: "33333333-3333-4333-8333-333333333333",
          cityName: "Lahore",
          name: "Lahore",
          airportCode: "LHE",
          airportName: "Allama Iqbal International Airport",
        },
        departureDate: "2099-02-15",
        returnDate: "2099-03-01",
        totalSeats: 40,
        bookedSeats: 12,
        seatsRemaining: 28,
        status: "open",
        quintPriceOverridePkr: null,
        quadPriceOverridePkr: null,
        triplePriceOverridePkr: null,
        doublePriceOverridePkr: null,
        sharingPriceOverridePkr: null,
        outboundFlightNumber: "SV-739",
        returnFlightNumber: "SV-738",
        flightScheduleSummary: "Direct LHE -> JED / MED -> LHE",
        routingNote: "Direct Flights (LHE to JED)",
        baggageAllowance: "30 Kg + 7 Kg",
        updatedAt: new Date("2026-11-28T00:00:00.000Z"),
      },
    ],
    ...overrides,
  }
}

function makeSampleTickets(): PublicGroupTicketDto[] {
  return [
    {
      id: "tkt-umrah-1",
      slug: "sv-lhe-jed-umrah-dec",
      ticketCode: "TKT-SV-LHE-01",
      category: "umrah",
      isRoundTrip: true,
      originCode: "LHE",
      destinationCode: "JED",
      sector: "LHE-JED-LHE",
      airlineNameSnapshot: "Saudia",
      airline: {
        id: "air-sv",
        name: "Saudia",
        iataCode: "SV",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: false,
      },
      departureCity: {
        id: "city-lhe",
        cityName: "Lahore",
        name: "Lahore",
        airportCode: "LHE",
        airportName: "Allama Iqbal International Airport",
      },
      outboundFlightNumber: "SV-739",
      outboundDate: "2099-02-18",
      outboundTime: "04:15",
      returnFlightNumber: "SV-738",
      returnDate: "2099-03-04",
      returnTime: "15:20",
      baggageAllowance: "30 Kg + 7 Kg",
      mealIncluded: true,
      totalSeats: 30,
      bookedSeats: 12,
      seatsRemaining: 18,
      status: "open",
      adultPricePkr: 168_000,
      childPricePkr: 145_000,
      infantPricePkr: 48_000,
      isFeatured: true,
      updatedAt: new Date("2026-11-28T00:00:00.000Z"),
    },
    {
      id: "tkt-ksa-2",
      slug: "pk-khi-ruh-one-way",
      ticketCode: "TKT-PK-KHI-02",
      category: "ksa_one_way",
      isRoundTrip: false,
      originCode: "KHI",
      destinationCode: "RUH",
      sector: "KHI-RUH",
      airlineNameSnapshot: "PIA",
      airline: {
        id: "air-pk",
        name: "PIA",
        iataCode: "PK",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: true,
      },
      departureCity: {
        id: "city-khi",
        cityName: "Karachi",
        name: "Karachi",
        airportCode: "KHI",
        airportName: "Jinnah International Airport",
      },
      outboundFlightNumber: "PK-741",
      outboundDate: "2099-02-20",
      outboundTime: "06:30",
      returnFlightNumber: null,
      returnDate: null,
      returnTime: null,
      baggageAllowance: "30 Kg",
      mealIncluded: false,
      totalSeats: 20,
      bookedSeats: 16,
      seatsRemaining: 4,
      status: "filling_fast",
      adultPricePkr: 98_500,
      childPricePkr: 84_000,
      infantPricePkr: 32_000,
      isFeatured: false,
      updatedAt: new Date("2026-11-28T00:00:00.000Z"),
    },
    {
      id: "tkt-uae-3",
      slug: "pa-isb-dxb-one-way",
      ticketCode: "TKT-PA-ISB-03",
      category: "uae_one_way",
      isRoundTrip: false,
      originCode: "ISB",
      destinationCode: "DXB",
      sector: "ISB-DXB",
      airlineNameSnapshot: "Airblue",
      airline: {
        id: "air-pa",
        name: "Airblue",
        iataCode: "PA",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: false,
      },
      departureCity: {
        id: "city-isb",
        cityName: "Islamabad",
        name: "Islamabad",
        airportCode: "ISB",
        airportName: "Islamabad International Airport",
      },
      outboundFlightNumber: "PA-210",
      outboundDate: "2099-02-22",
      outboundTime: "09:10",
      returnFlightNumber: null,
      returnDate: null,
      returnTime: null,
      baggageAllowance: "20 Kg + 7 Kg",
      mealIncluded: true,
      totalSeats: 25,
      bookedSeats: 3,
      seatsRemaining: 22,
      status: "open",
      adultPricePkr: 76_000,
      childPricePkr: 64_000,
      infantPricePkr: 24_000,
      isFeatured: false,
      updatedAt: new Date("2026-11-28T00:00:00.000Z"),
    },
  ]
}

describe("Spec 0032: 100% Image-Free Package Cards, Group Tickets Explorer & SEO Contracts", () => {
  // covers: AC-6, AC-9
  it("renders UmrahPackageCard in with_flight mode with local airline logo (0 stock/flyer images), Quint pricing, On Request 0-tier, snapshot hotels, and multiHotelOptions", () => {
    const pkg = makeSamplePackage()
    const html = renderToStaticMarkup(
      React.createElement(UmrahPackageCard, {
        pkg,
        activeOccupancy: "quint",
        activeGatewayCode: "LHE",
      })
    )

    const imgSrcs = Array.from(html.matchAll(/<img\b[^>]*src="([^"]+)"/gi)).map(
      (m) => m[1]
    )
    expect(imgSrcs).toEqual(["/airlines/sv.png"])
    expect(html).toContain('alt="Saudia logo"')
    expect(html).toContain("Saudia")
    expect(html).toContain("LHE")
    expect(html).toContain("JED")
    expect(html).toContain("15")
    expect(html).toContain("Days")
    expect(html).toContain("Swissotel Al Maqam Makkah")
    expect(html).toContain("Anwar Al Madinah Movenpick")
    expect(html).toContain("+2 Hotel Categories Available")
    expect(html).toContain("Quint (5-Bed) Per Pilgrim")
    expect(html).toContain("PKR 365,000")
    expect(html).toContain("On Request")
    expect(html).toContain("Child (No Bed):")
    expect(html).toContain("PKR 175,000")
    expect(html).toContain("(0 bed, 0 seat)")
    expect(html).not.toContain("PKR 0")
  })

  // covers: AC-6, AC-9
  it("renders UmrahPackageCard in land_only mode with 0 <img> tags, Shuttle badges, and flexible arrival summary", () => {
    const landOnlyPkg = makeSamplePackage({
      slug: "10-days-land-only-sanctuary",
      title: "10 Days Land-Only Sanctuary Package",
      packageMode: "land_only",
      durationDays: 10,
      makkahNights: 5,
      madinahNights: 5,
      makkahHotelNameSnapshot: "Voco Makkah An IHG Hotel",
      makkahDistanceMeters: 1500,
      makkahStars: 4,
      makkahIsShuttle: true,
      madinahHotelNameSnapshot: "Saja Al Madinah",
      madinahDistanceMeters: 250,
      madinahStars: 4,
      madinahIsShuttle: false,
      multiHotelOptions: [],
      departures: [],
    })

    const html = renderToStaticMarkup(
      React.createElement(UmrahPackageCard, {
        pkg: landOnlyPkg,
        activeOccupancy: "quad",
      })
    )

    expect(html).not.toContain("<img")
    expect(html).toContain("Land-Only")
    expect(html).toContain("Ground &amp; Sanctuary")
    expect(html).toContain("Flexible Arrival Dates (Flights Excluded)")
    expect(html).toContain("Year-Round Ground Package")
    expect(html).toContain("Voco Makkah An IHG Hotel")
    expect(html).toContain("Shuttle")
    expect(html).toContain("Saja Al Madinah")
    expect(html).toContain("PKR 415,000")
  })

  // covers: AC-8, AC-9
  it("renders GroupTicketsExplorer defaulting to Umrah Return and showing all active sectors when initialCategory='all' with flights, baggage, meals, seats, and PKR fares", () => {
    const tickets = makeSampleTickets()
    const defaultUmrahHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets,
        agencyWhatsapp: "+923274029701",
      })
    )
    expect(defaultUmrahHtml).toContain("SV-739")
    expect(defaultUmrahHtml).toContain("SV-738")
    expect(defaultUmrahHtml).not.toContain("PA-210")

    const html = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets,
        agencyWhatsapp: "+923274029701",
        initialCategory: "all",
      })
    )

    // Only authentic local airline carrier logos (`/airlines/*.png`) may appear; zero flyer/poster images
    const imgSrcs = Array.from(html.matchAll(/<img\b[^>]*src="([^"]+)"/gi)).map(
      (m) => m[1]
    )
    expect(imgSrcs.length).toBeGreaterThan(0)
    for (const src of imgSrcs) {
      expect(src).toMatch(/^\/airlines\/[a-z0-9]+\.png$/i)
    }
    expect(html).toContain("Umrah Return")
    expect(html).toContain("KSA One-Way")
    expect(html).toContain("Multi-city")
    expect(html).toContain("UAE One-Way")
    expect(html).toContain("SV-739")
    expect(html).toContain("SV-738")
    expect(html).toContain("PK-741")
    expect(html).toContain("PA-210")
    expect(html).toContain("30 kg checked + 7 kg cabin")
    expect(html).toContain("20 kg checked + 7 kg cabin")
    expect(html).toContain("In-Flight Meal Included")
    expect(html).toContain("Meal Optional / Excluded")
    expect(html).toContain("18 Seats Open")
    expect(html).toContain("4 Seats Open")
    expect(html).toContain("22 Seats Open")
    expect(html).toContain("PKR 168,000")
    expect(html).toContain("PKR 98,500")
    expect(html).toContain("PKR 76,000")
    expect(html).not.toContain("Fare Matrix")
    expect(html).not.toContain("Single sector")
  })

  // covers: AC-8, AC-9
  it("builds CollectionPage + ItemList PKR JSON-LD with 0 AggregateRating and registers /group-tickets in PUBLIC_SEO_PATHS and llms.txt", () => {
    const tickets = makeSampleTickets()
    const graphs = buildGroupTicketsHubJsonLd(tickets)
    expect(graphs).toHaveLength(2)

    const [collectionPage, itemList] = graphs
    expect(collectionPage?.["@type"]).toBe("CollectionPage")
    expect(collectionPage?.url).toBe("https://alramlahtravels.com/group-tickets")
    expect(itemList?.["@type"]).toBe("ItemList")
    expect(itemList?.numberOfItems).toBe(3)

    const items = itemList?.itemListElement as Array<{
      item?: {
        "@type"?: string
        price?: number
        priceCurrency?: string
        availability?: string
      }
    }>
    expect(items).toHaveLength(3)
    for (const entry of items) {
      expect(entry.item?.["@type"]).toBe("Offer")
      expect(entry.item?.priceCurrency).toBe("PKR")
      expect(entry.item?.price).toBeGreaterThan(0)
      expect(entry.item?.availability).toBe("https://schema.org/InStock")
    }

    const serialized = serializeJsonLd(graphs)
    expect(serialized).not.toMatch(/AggregateRating/i)
    expect(serialized).not.toContain('"Review"')
    expect(serialized).not.toContain("netAdultPkr")
    expect(serialized).not.toContain("vendorExternalRef")

    expect(PUBLIC_SEO_PATHS).toContain("/group-tickets")
    expect(PUBLIC_SEO_PATHS).toContain("/ramadan-umrah-2027")
    expect(PUBLIC_SEO_PATHS).toHaveLength(23)

    const llmsTxt = fs.readFileSync(
      path.join(WEB_ROOT, "public/llms.txt"),
      "utf8"
    )
    expect(llmsTxt).toContain("https://alramlahtravels.com/group-tickets")
  })
})
