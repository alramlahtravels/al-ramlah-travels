import fs from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import {
  GroupTicketsExplorer,
  GroupTicketsExplorerSkeleton,
} from "@/components/public/group-tickets-explorer"
import { CustomFlightQuoteCard } from "@/components/public/group-tickets/custom-flight-quote-card"
import { FlightDetailTabs } from "@/components/public/group-tickets/flight-detail-tabs"
import { GroupTicketsScheduleTable } from "@/components/public/group-tickets/schedule-table"
import { addDaysIso, getTodayPktIso } from "@/lib/domain/date-formatters"
import {
  buildGroupedScheduleTableSlices,
  deriveGroupTicketDisplay,
  formatPassengersAndCabinSummary,
  resolveDefaultTripMode,
} from "@/lib/domain/group-ticket-display"
import type { PublicGroupTicketDto } from "@/lib/seo/public-queries"

const WEB_ROOT = process.cwd()

function makeFutureTicket(
  overrides: Partial<PublicGroupTicketDto> = {}
): PublicGroupTicketDto {
  const baseDate = addDaysIso(getTodayPktIso(), 20)
  const retDate = addDaysIso(baseDate, 14)
  return {
    id: "00000000-0000-4000-8000-000000000761",
    slug: "sv-739-lhe-jed-umrah",
    ticketCode: "ART-761",
    category: "umrah",
    isRoundTrip: true,
    originCode: "LHE",
    destinationCode: "JED",
    sector: "LHE-JED-LHE",
    airlineNameSnapshot: "Saudi Arabian Airlines",
    airline: {
      id: "air-sv",
      name: "Saudi Arabian Airlines",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: false,
    },
    departureCity: null,
    outboundFlightNumber: "SV-739",
    outboundDate: baseDate,
    outboundTime: "09:15",
    outboundArrivesNextDay: false,
    returnFlightNumber: "SV-738",
    returnDate: retDate,
    returnTime: "22:30",
    returnArrivesNextDay: true,
    baggageAllowance: "46+7",
    outboundBaggageKg: 46,
    returnBaggageKg: 46,
    mealIncluded: true,
    allowsChildren: true,
    allowsInfants: true,
    isDirect: true,
    stopsCount: 0,
    viaAirportCode: null,
    segments: {
      outbound: [
        {
          leg: 1,
          carrierIata: "SV",
          flightNumber: "SV-739",
          originCode: "LHE",
          destinationCode: "JED",
          departureDate: baseDate,
          departureTime: "09:15",
          arrivalDate: baseDate,
          arrivalTime: "12:50",
          arrivesNextDay: false,
          equipment: null,
        },
      ],
      return: [
        {
          leg: 1,
          carrierIata: "SV",
          flightNumber: "SV-738",
          originCode: "JED",
          destinationCode: "LHE",
          departureDate: retDate,
          departureTime: "22:30",
          arrivalDate: addDaysIso(retDate, 1),
          arrivalTime: "05:15",
          arrivesNextDay: true,
          equipment: null,
        },
      ],
    },
    seatsPlus: false,
    totalSeats: 30,
    bookedSeats: 20,
    seatsRemaining: 10,
    status: "open",
    adultPricePkr: 168000,
    childPricePkr: 148000,
    infantPricePkr: 48000,
    isFeatured: true,
    updatedAt: new Date("2026-12-28T00:00:00.000Z"),
    ...overrides,
  }
}

describe("Spec 0076: Emirates-Style Guided Flight Search & Decluttered Results", () => {
  // covers: AC-1, AC-2, AC-3, AC-5
  it("defaults /group-tickets to Return with One-way | Return | Multi-city pills, Return date slot, Passengers & Cabin, zero stacked clutter boxes, and stacked 2-row round-trip legs", () => {
    const umrahTicket = makeFutureTicket()
    const uaeCheapTicket = makeFutureTicket({
      id: "00000000-0000-4000-8000-000000000762",
      slug: "pa-210-isb-shj",
      ticketCode: "ART-762",
      category: "uae_one_way",
      isRoundTrip: false,
      originCode: "ISB",
      destinationCode: "SHJ",
      sector: "ISB-SHJ",
      airlineNameSnapshot: "Airblue",
      airline: {
        id: "air-pa",
        name: "Airblue",
        iataCode: "PA",
        logoUrl: null,
        isDirectAvailable: true,
        isConnectingAvailable: false,
      },
      outboundFlightNumber: "PA-210",
      returnFlightNumber: null,
      returnDate: null,
      returnTime: null,
      segments: null,
      adultPricePkr: 76500,
      seatsRemaining: 3,
    })

    expect(resolveDefaultTripMode([uaeCheapTicket, umrahTicket])).toBe("return")
    expect(resolveDefaultTripMode([uaeCheapTicket])).toBe("oneway")
    expect(
      formatPassengersAndCabinSummary(
        { adults: 2, children: 1, infants: 0 },
        "business"
      )
    ).toBe("3 Passengers, Business")

    const html = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets: [uaeCheapTicket, umrahTicket],
        agencyWhatsapp: "+923274029701",
      })
    )

    // Clean Emirates-style top pills: One-way, Return, Multi-city + Passengers & Cabin + Return date
    expect(html).toContain("One-way")
    expect(html).toContain("Return")
    expect(html).toContain("Multi-city")
    expect(html).toContain("Passengers &amp; Cabin")
    expect(html).toContain("1 Passenger, Economy")
    expect(html).toContain('id="explorer-quick-date"')
    expect(html).toContain('id="explorer-return-date"')

    // Return flights lead by default; cheap UAE one-way does NOT bury return flights
    expect(html).toContain("SV-739")
    expect(html).toContain("SV-738")
    expect(html).toContain("14 Days")
    expect(html).toContain("12:50")
    expect(html).toContain("05:15")
    expect(html).toContain("+1")
    expect(html).toContain("5h 35m")
    expect(html).toContain("4h 45m")
    expect(html).not.toContain("PA-210")

    // Stacked clutter boxes (Popular routes, Airlines on this search, Flight or carrier, Weekly departure fares header) are GONE
    expect(html).not.toContain("Popular routes:")
    expect(html).not.toContain("Airlines on this search")
    expect(html).not.toContain("Flight or carrier")
    expect(html).not.toContain("Weekly departure fares")

    // One-way-only locked corridor falls back to One-way so it never opens empty
    const lockedUaeHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets: [uaeCheapTicket],
        lockedOrigin: "ISB",
        lockedDestination: "SHJ",
      })
    )
    expect(lockedUaeHtml).toContain("PA-210")
    expect(lockedUaeHtml).toContain("3 Seats Left")
    expect(lockedUaeHtml).not.toContain("Single sector")
  })

  // covers: AC-3, AC-8
  it("suppresses mixed-corridor daily prices on mixed feeds and renders inline CustomFlightQuoteCard for Business Class and Multi-city", () => {
    const umrahTicket = makeFutureTicket()
    const uaeCheapTicket = makeFutureTicket({
      id: "00000000-0000-4000-8000-000000000763",
      category: "uae_one_way",
      isRoundTrip: false,
      originCode: "ISB",
      destinationCode: "DXB",
      outboundFlightNumber: "PK-211",
      returnFlightNumber: null,
      returnDate: null,
      segments: null,
      adultPricePkr: 78000,
    })

    const allMixedHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets: [umrahTicket, uaeCheapTicket],
        initialCategory: "all",
      })
    )
    // Date chips show flight counts (not PKR) when mixed one-way + return across corridors
    expect(allMixedHtml).toContain("2 flights")
    expect(allMixedHtml).not.toContain("PKR 78k")

    const quoteHtml = renderToStaticMarkup(
      React.createElement(CustomFlightQuoteCard, {
        tripMode: "multicity",
        cabinClass: "business",
        selectedOrigin: "LHE",
        selectedDestination: "JED",
        selectedDate: addDaysIso(getTodayPktIso(), 14),
        selectedReturnDate: "",
        multiCityLegs: [
          {
            id: "leg-1",
            originCode: "LHE",
            destinationCode: "JED",
            departureDate: addDaysIso(getTodayPktIso(), 14),
          },
          {
            id: "leg-2",
            originCode: "MED",
            destinationCode: "LHE",
            departureDate: addDaysIso(getTodayPktIso(), 28),
          },
        ],
        travelers: { adults: 2, children: 1, infants: 0 },
        reason: "multicity",
      })
    )
    expect(quoteHtml).toContain("Request Multi-City Live Flight Quote")
    expect(quoteHtml).toContain("Live Rate")
    expect(quoteHtml).toContain("Lahore (LHE)")
    expect(quoteHtml).toContain("Jeddah (JED)")
    expect(quoteHtml).toContain("Madinah (MED)")
    expect(quoteHtml).toContain("Business Class")
  })

  // covers: AC-5, AC-6, AC-8
  it("renders 3-tab FlightDetailTabs, grouped Schedule Table, automatic family backup failover, and unavailable flight disclosure", () => {
    const adultOnlyWithFamilyBackup = makeFutureTicket({
      id: "00000000-0000-4000-8000-000000000764",
      allowsChildren: false,
      allowsInfants: false,
      hasChildFriendlyBackup: true,
      adultPricePkr: 155000,
      backupOffers: [
        {
          ticketId: "00000000-0000-4000-8000-000000000765",
          ticketCode: "ART-FAM-99",
          seatsRemaining: 8,
          totalSeats: 20,
          adultPricePkr: 162000,
          childPricePkr: 140000,
          infantPricePkr: 0,
          baggageAllowance: "30+7",
          outboundBaggageKg: 30,
          returnBaggageKg: 46,
          mealIncluded: true,
          allowsChildren: true,
          allowsInfants: true,
          isDirect: true,
          stopsCount: 0,
        },
      ],
    })

    const familyParty = { adults: 2, children: 1, infants: 1 }
    const derived = deriveGroupTicketDisplay(
      adultOnlyWithFamilyBackup,
      familyParty
    )
    expect(derived.effectiveOffer.isBackup).toBe(true)
    expect(derived.effectiveOffer.ticketCode).toBe("ART-FAM-99")
    expect(derived.estimatedPartyTotalPkr).toBe(2 * 162000 + 140000)
    expect(derived.hasUnpricedInfant).toBe(true)

    const itineraryTabsHtml = renderToStaticMarkup(
      React.createElement(FlightDetailTabs, {
        item: derived,
        party: familyParty,
      })
    )
    expect(itineraryTabsHtml).toContain("Itinerary")
    expect(itineraryTabsHtml).toContain("Fare Breakdown")
    expect(itineraryTabsHtml).toContain("Baggage &amp; Rules")
    expect(itineraryTabsHtml).toContain("Outbound journey")

    const fareTabHtml = renderToStaticMarkup(
      React.createElement(FlightDetailTabs, {
        item: derived,
        party: familyParty,
        defaultTab: "fare",
      })
    )
    expect(fareTabHtml).toContain("ART-FAM-99")
    expect(fareTabHtml).toContain("Excl. on request infant fare")

    const baggageTabHtml = renderToStaticMarkup(
      React.createElement(FlightDetailTabs, {
        item: derived,
        party: familyParty,
        defaultTab: "baggage",
      })
    )
    expect(derived.baggage.summaryLabel).toBe("Out 30+7 kg / Ret 46+7 kg")
    expect(baggageTabHtml).toContain("30 kg checked")
    expect(baggageTabHtml).toContain("46 kg checked")
    expect(baggageTabHtml).toContain("7 kg hand carry")
    expect(baggageTabHtml).toContain("5L sealed Zamzam")

    const tableSlices = buildGroupedScheduleTableSlices([derived], 20)
    const tableHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsScheduleTable, {
        groups: tableSlices.groups,
        party: familyParty,
        onBookSeats: () => {},
      })
    )
    expect(tableHtml).toContain("All LHE to JED flights")
    expect(tableHtml).toContain("PKR 162,000")
    expect(tableHtml).toContain("Book Seats")

    const soldOutTicket = makeFutureTicket({
      id: "00000000-0000-4000-8000-000000000766",
      seatsRemaining: 0,
      status: "sold_out",
    })
    const explorerWithSoldOutHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorer, {
        tickets: [adultOnlyWithFamilyBackup, soldOutTicket],
      })
    )
    expect(explorerWithSoldOutHtml).toContain("Show 1 unavailable flight")
  })

  // covers: AC-9, AC-10
  it("enforces DESIGN.md Royal Petrol restraint, >=12px text floor, zero asChild, loading.tsx parity, and zero group-tickets opengraph-image route", () => {
    const subDir = path.join(WEB_ROOT, "components/public/group-tickets")
    const subFiles = fs
      .readdirSync(subDir)
      .filter((name) => name.endsWith(".tsx"))
    expect(subFiles.length).toBeGreaterThanOrEqual(7)
    expect(subFiles).not.toContain("popular-corridors-bar.tsx")
    expect(subFiles).not.toContain("airline-insights-strip.tsx")

    for (const file of subFiles) {
      const src = fs.readFileSync(path.join(subDir, file), "utf8")
      expect(src, `${file} must not use Radix asChild`).not.toMatch(
        /\basChild\b/
      )
      expect(src, `${file} must not use <12px typography`).not.toMatch(
        /text-\[(?:9|10|11)px\]/
      )
      expect(src, `${file} must not use dark: overrides`).not.toContain("dark:")

      // Solid bg-primary fill is strictly reserved for primary conversion CTAs
      if (
        file !== "flight-card.tsx" &&
        file !== "schedule-table.tsx" &&
        file !== "custom-flight-quote-card.tsx"
      ) {
        expect(
          src,
          `${file} must not use solid bg-primary fills on tabs, dates, sort, or filter chips`
        ).not.toMatch(/\bbg-primary(?![-/])/)
      }
    }

    const loadingPath = path.join(
      WEB_ROOT,
      "app/(public)/group-tickets/loading.tsx"
    )
    expect(fs.existsSync(loadingPath)).toBe(true)
    const skeletonHtml = renderToStaticMarkup(
      React.createElement(GroupTicketsExplorerSkeleton)
    )
    expect(skeletonHtml).toContain("Loading confirmed group air tickets")

    const forbiddenOgPath = path.join(
      WEB_ROOT,
      "app/(public)/group-tickets/opengraph-image.tsx"
    )
    expect(fs.existsSync(forbiddenOgPath)).toBe(false)
  })
})
