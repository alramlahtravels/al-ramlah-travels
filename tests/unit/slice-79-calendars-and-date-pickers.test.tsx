// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12
import "../setup/hermetic-env"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { mockQueryPublicUmrahFlightBoard, mockLoggerError } = vi.hoisted(() => ({
  mockQueryPublicUmrahFlightBoard: vi.fn(),
  mockLoggerError: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

vi.mock("@/lib/logger", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/logger")>("@/lib/logger")
  return {
    ...actual,
    logger: {
      ...actual.logger,
      error: mockLoggerError,
    },
  }
})

vi.mock("@/lib/umrah/flight-matrix-engine", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/umrah/flight-matrix-engine")
  >("@/lib/umrah/flight-matrix-engine")
  return {
    ...actual,
    queryPublicUmrahFlightBoard: mockQueryPublicUmrahFlightBoard,
  }
})

import { GET as getPublicUmrahFlights } from "@/app/api/public/umrah-flights/route"
import {
  formatDisplayDate as formatPlannerDisplayDate,
  formatToLocalIso,
  parseLocalIsoDate,
  PlannerDatePicker,
} from "@/components/planner/planner-date-picker"
import { HomeSearchHero } from "@/components/public/home/home-search-hero"
import { UmrahPackagesExplorer } from "@/components/public/umrah-packages-explorer"
import { VisaEstimatorCard } from "@/components/public/visa-estimator-card"
import type { NormalizedVisaTierRow } from "@/components/seo/guides-visa-data"
import { buildStayWindowModifiers, Calendar } from "@/components/ui/calendar"
import {
  CalendarFooterBar,
  ThemedDatePicker,
} from "@/components/ui/themed-date-picker"
import {
  addDaysIso,
  diffDaysIso,
  formatCompactPkrFare,
  formatDisplayDate,
  formatMonthYearLabel,
  formatPktTimestampDisplayDate,
  formatRibbonDayLabel,
  formatShortDisplayDate,
  formatWeekdayShortDate,
  getRollingPktMonthOptions,
  getTodayPktDate,
  getTodayPktIso,
  isStrictIsoCalendarDate,
  isValidIsoCalendarDate,
  parseFlexibleUserDateToIso,
  parseIsoCalendarDate,
  toIsoCalendarDate,
} from "@/lib/domain/date-formatters"
import type { PublicGroupPackageDto } from "@/lib/seo/public-queries"
import type { UmrahBoardResultDto } from "@/lib/umrah/flight-matrix-engine"
import { evaluatePassportExpiryValidity } from "@/lib/validations/pilgrim-documents"

const WEB_ROOT = process.cwd()

function readWebFile(relPath: string): string {
  return readFileSync(path.resolve(WEB_ROOT, relPath), "utf8")
}

function makeStubUmrahBoardDto(
  overrides: Partial<UmrahBoardResultDto> = {}
): UmrahBoardResultDto {
  return {
    dateStrip: [
      {
        key: "2027-02-10|2027-02-24",
        label: "10 Feb 2027",
        departureDate: "2027-02-10",
        returnDate: "2027-02-24",
        flightCount: 2,
        lowestPkr: 245_000,
      },
    ],
    facets: {
      departureCities: [{ value: "LHE", label: "Lahore (LHE)", count: 2 }],
      makkahDistanceBands: [{ value: "up_to_300m", label: "Up to 300m", count: 1 }],
      makkahRoads: [],
      makkahHotels: [],
      madinahDistanceBands: [],
      madinahRoads: [],
      madinahHotels: [],
      airlines: [{ value: "SV", label: "Saudia", count: 2 }],
      arrivalAirports: [{ value: "JED", label: "Jeddah (JED)", count: 2 }],
      departureTimes: [{ value: "morning", label: "Morning", count: 2 }],
      durations: [{ value: "14", label: "14 Days", count: 2 }],
    },
    flights: [
      {
        packageId: "10000000-0000-4000-8000-000000000001",
        departureId: "20000000-0000-4000-8000-000000000001",
        slug: "lahore-14d-saudia-feb-2027",
        batchCode: "ART-2702",
        title: "14 Days Umrah from Lahore",
        tier: "gold",
        packageMode: "with_flight",
        durationDays: 14,
        makkahNights: 7,
        madinahNights: 6,
        gatewayCode: "LHE",
        gatewayCityName: "Lahore",
        arrivalAirportCode: "JED",
        returnAirportCode: "MED",
        sectorSummary: "LHE -> JED | MED -> LHE",
        airlineName: "Saudia",
        airlineIataCode: "SV",
        airlineLogoUrl: null,
        outboundFlightNumber: "SV-735",
        outboundDate: "2027-02-10",
        outboundDepartureTime: "09:15",
        outboundArrivalTime: "13:10",
        outboundTimeWindow: "morning",
        returnFlightNumber: "SV-736",
        returnDate: "2027-02-24",
        returnDepartureTime: "16:20",
        returnArrivalTime: "23:45",
        baggageAllowance: "30 Kg + 7 Kg",
        mealIncluded: true,
        isDirect: true,
        seatsRemaining: 12,
        totalSeats: 40,
        departureStatus: "open",
        includesVisa: true,
        includesTransport: true,
        includesZiyarat: true,
        totalOptionsCount: 4,
        matchingOptionsCount: 4,
        lowestMatchingPkr: 245_000,
        lowestMatchingRoomType: "quad",
        previewOption: null,
        closestMakkahMeters: 250,
        infantPricePkr: 95_000,
        isFeatured: true,
      },
    ],
    totalFlights: 1,
    totalMatchingCombinations: 4,
    totalAllFlights: 25,
    page: 1,
    pageSize: 20,
    hasMore: false,
    updatedAtIso: "2027-01-01T10:00:00.000Z",
    ...overrides,
  }
}

function makeStubPublicGroupPackage(
  idSuffix: string,
  departures: PublicGroupPackageDto["departures"]
): PublicGroupPackageDto {
  return {
    id: `30000000-0000-4000-8000-0000000000${idSuffix}`,
    slug: `pkg-${idSuffix}`,
    title: `Package ${idSuffix}`,
    tier: "gold",
    packageMode: "with_flight",
    durationDays: 14,
    makkahNights: 7,
    madinahNights: 6,
    includesVisa: true,
    includesTransport: true,
    includesZiyarat: true,
    quadPricePkr: 275_000,
    triplePricePkr: 310_000,
    doublePricePkr: 365_000,
    sharingPricePkr: 245_000,
    quintPricePkr: 255_000,
    childWithoutBedPricePkr: 210_000,
    infantPricePkr: 95_000,
    makkahHotelNameSnapshot: "Swissotel Makkah",
    makkahDistanceMeters: 150,
    makkahStars: 5,
    makkahIsShuttle: false,
    madinahHotelNameSnapshot: "Pullman Zamzam Madinah",
    madinahDistanceMeters: 200,
    madinahStars: 5,
    madinahIsShuttle: false,
    giftedInclusions: [],
    multiHotelOptions: [],
    highlights: [],
    isFeatured: true,
    isActive: true,
    sortOrder: 1,
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    airline: {
      id: "40000000-0000-4000-8000-000000000001",
      name: "Saudia",
      iataCode: "SV",
      logoUrl: null,
      isDirectAvailable: true,
      isConnectingAvailable: false,
    },
    makkahHotel: null,
    madinahHotel: null,
    departures,
  }
}

function makeStubDeparture(
  idSuffix: string,
  overrides: Partial<PublicGroupPackageDto["departures"][number]> & {
    packageId?: string
  } = {}
): PublicGroupPackageDto["departures"][number] {
  const { packageId = "30000000-0000-4000-8000-000000000001", ...rest } =
    overrides
  return {
    id: `50000000-0000-4000-8000-0000000000${idSuffix}`,
    packageId,
    batchCode: `ART-${idSuffix}`,
    departureCityId: "60000000-0000-4000-8000-000000000001",
    departureCity: {
      id: "60000000-0000-4000-8000-000000000001",
      cityName: "Lahore",
      name: "Lahore",
      airportCode: "LHE",
      airportName: "Allama Iqbal International Airport",
    },
    departureDate: "2027-03-15",
    returnDate: "2027-03-29",
    totalSeats: 40,
    bookedSeats: 10,
    seatsRemaining: 30,
    status: "open",
    quintPriceOverridePkr: null,
    quadPriceOverridePkr: null,
    triplePriceOverridePkr: null,
    doublePriceOverridePkr: null,
    sharingPriceOverridePkr: null,
    outboundFlightNumber: "SV-735",
    returnFlightNumber: "SV-736",
    flightScheduleSummary: null,
    routingNote: null,
    baggageAllowance: "30 Kg + 7 Kg",
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    ...rest,
  }
}

describe("Slice 79 (Spec 0059): Travel-Grade Calendars & Date Pickers", () => {
  beforeEach(() => {
    mockQueryPublicUmrahFlightBoard.mockReset()
    mockLoggerError.mockReset()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("provides pure PKT timezone helpers, rollover guards, DST-safe arithmetic, deterministic formatters, and compact PKR labels (covers: AC-1)", () => {
    // covers: AC-1
    const dateFormattersSource = readWebFile("lib/domain/date-formatters.ts")
    expect(dateFormattersSource).not.toMatch(/from\s+["']react["']/)
    expect(dateFormattersSource).not.toMatch(/from\s+["']@\/db/)
    expect(dateFormattersSource).not.toMatch(/from\s+["']node:/)

    const beforePktMidnightUtc = new Date("2026-12-31T18:59:59.000Z")
    const afterPktMidnightUtc = new Date("2026-12-31T19:30:00.000Z")
    expect(getTodayPktIso(beforePktMidnightUtc)).toBe("2026-12-31")
    expect(getTodayPktIso(afterPktMidnightUtc)).toBe("2027-01-01")

    const pktMidnightDate = getTodayPktDate(afterPktMidnightUtc)
    expect(pktMidnightDate.getFullYear()).toBe(2027)
    expect(pktMidnightDate.getMonth()).toBe(0)
    expect(pktMidnightDate.getDate()).toBe(1)
    expect(pktMidnightDate.getHours()).toBe(0)

    expect(parseIsoCalendarDate("2026-02-31")).toBeUndefined()
    expect(parseIsoCalendarDate("2026-02-29")).toBeUndefined()
    expect(parseIsoCalendarDate("2026-11-31")).toBeUndefined()
    expect(parseIsoCalendarDate("bad")).toBeUndefined()
    expect(parseIsoCalendarDate(null)).toBeUndefined()
    expect(parseIsoCalendarDate(undefined)).toBeUndefined()
    expect(isValidIsoCalendarDate("2026-02-31")).toBe(false)
    expect(isValidIsoCalendarDate("2024-02-29")).toBe(true)

    const leapParsed = parseIsoCalendarDate("2024-02-29")
    expect(leapParsed).toBeInstanceOf(Date)
    expect(toIsoCalendarDate(leapParsed)).toBe("2024-02-29")
    expect(toIsoCalendarDate(null)).toBe("")
    expect(toIsoCalendarDate(new Date("invalid"))).toBe("")

    expect(parseIsoCalendarDate("1995-05-10")).toBeInstanceOf(Date)
    expect(
      parseIsoCalendarDate("1995-05-10", { minYear: 2000 })
    ).toBeUndefined()
    expect(
      parseIsoCalendarDate("2045-01-01", { maxYear: 2040 })
    ).toBeUndefined()

    expect(isStrictIsoCalendarDate("2019-12-31")).toBe(false)
    expect(isStrictIsoCalendarDate("2020-01-01")).toBe(true)
    expect(isStrictIsoCalendarDate("2100-12-31")).toBe(true)
    expect(isStrictIsoCalendarDate("2101-01-01")).toBe(false)
    expect(isStrictIsoCalendarDate("2026-02-30")).toBe(false)

    // DST transitions (US spring forward & fall back) remain exact calendar days
    expect(addDaysIso("2026-03-07", 2)).toBe("2026-03-09")
    expect(addDaysIso("2026-10-31", 2)).toBe("2026-11-02")
    expect(addDaysIso("2027-01-01", -1)).toBe("2026-12-31")
    expect(addDaysIso("invalid", 5)).toBe("")
    expect(diffDaysIso("2026-03-07", "2026-03-09")).toBe(2)
    expect(diffDaysIso("2026-10-31", "2026-11-02")).toBe(2)
    expect(diffDaysIso("2026-12-10", "2026-12-25")).toBe(15)
    expect(diffDaysIso("bad", "2026-12-25")).toBe(0)

    expect(formatDisplayDate("2026-12-25")).toBe("25 Dec 2026")
    expect(formatDisplayDate(null, "Flexible")).toBe("Flexible")
    expect(formatShortDisplayDate("2026-12-25")).toBe("25 Dec")
    expect(formatWeekdayShortDate("2026-12-25")).toBe("Fri, 25 Dec")
    expect(formatMonthYearLabel("2027-02")).toBe("Feb 2027")
    expect(formatMonthYearLabel("2026-12-25")).toBe("Dec 2026")
    expect(formatRibbonDayLabel("2026-12-25")).toEqual({
      monthKey: "2026-12",
      monthLabel: "Dec 2026",
      weekdayShort: "Fri",
      dayMonthLabel: "25 Dec",
    })
    expect(formatPktTimestampDisplayDate("2026-12-31T19:30:00.000Z")).toBe(
      "01 Jan 2027"
    )

    expect(formatCompactPkrFare(245_000)).toBe("245k")
    expect(formatCompactPkrFare(1_200_000)).toBe("1.2m")
    expect(formatCompactPkrFare(1_000_000)).toBe("1m")
    expect(formatCompactPkrFare(500)).toBe("500")
    expect(formatCompactPkrFare(-1)).toBe("")

    expect(parseFlexibleUserDateToIso("2028-12-31")).toBe("2028-12-31")
    expect(parseFlexibleUserDateToIso("31 Dec 2028")).toBe("2028-12-31")
    expect(parseFlexibleUserDateToIso("31/12/2028")).toBe("2028-12-31")
    expect(parseFlexibleUserDateToIso("31 Feb 2028")).toBeNull()
    expect(parseFlexibleUserDateToIso("not a date")).toBeNull()
    expect(
      parseFlexibleUserDateToIso("2015-01-01", { minYear: 2020 })
    ).toBeNull()

    const rollingMonths = getRollingPktMonthOptions(6, afterPktMidnightUtc)
    expect(rollingMonths).toEqual([
      { key: "2027-01", label: "Jan 2027" },
      { key: "2027-02", label: "Feb 2027" },
      { key: "2027-03", label: "Mar 2027" },
      { key: "2027-04", label: "Apr 2027" },
      { key: "2027-05", label: "May 2027" },
      { key: "2027-06", label: "Jun 2027" },
    ])
  })

  it("enforces viewport-safe Popover containment and zero Hero collisionAvoidance / side: none overrides (covers: AC-2)", () => {
    // covers: AC-2
    const popoverSource = readWebFile("components/ui/popover.tsx")
    expect(popoverSource).toContain("max-h-(--available-height)")
    expect(popoverSource).toContain("max-w-[calc(100vw-1.5rem)]")
    expect(popoverSource).toContain("overflow-y-auto")
    expect(popoverSource).toContain("overscroll-contain")
    expect(popoverSource).toContain('data-slot="popover-content"')
    expect(popoverSource).not.toMatch(/\basChild\b/)
    expect(popoverSource).not.toContain("dark:")

    const heroSource = readWebFile("components/public/home/home-search-hero.tsx")
    expect(heroSource).not.toContain("collisionAvoidance")
    expect(heroSource).not.toMatch(/side:\s*["']none["']/)
  })

  it("upgrades Calendar to >= 40px targets, density='fares' text-xs hints, PKT today ring, ISO data-day, stayWindow, and clean dropdowns (covers: AC-3)", () => {
    // covers: AC-3
    const calendarSource = readWebFile("components/ui/calendar.tsx")
    expect(calendarSource).toContain("[--cell-size:--spacing(10)]")
    expect(calendarSource).toContain("sm:[--cell-size:--spacing(11)]")
    expect(calendarSource).toContain('density === "fares"')
    expect(calendarSource).toContain("[--cell-size:--spacing(11)]")
    expect(calendarSource).toContain("sm:[--cell-size:--spacing(12)]")
    expect(calendarSource).toContain("min-h-12")
    expect(calendarSource).toContain("sm:min-h-[52px]")
    expect(calendarSource).toContain("dayMeta")
    expect(calendarSource).toContain("getTodayPktDate")
    expect(calendarSource).toContain("useIsDesktopCalendar")
    expect(calendarSource).toContain("toIsoCalendarDate(day.date)")
    expect(calendarSource).toContain("data-day={isoDate}")
    expect(calendarSource).toContain("stayWindow")
    expect(calendarSource).toContain("today: cn(defaultClassNames.today)")
    expect(calendarSource).not.toContain("dark:")
    expect(calendarSource).not.toMatch(/\basChild\b/)
    expect(calendarSource).not.toMatch(/text-\[(?:9|10|11)px\]/)
    expect(calendarSource).not.toContain("\\_")

    const dayButtonIdx = calendarSource.indexOf("function CalendarDayButton")
    expect(dayButtonIdx).toBeGreaterThan(-1)
    expect(calendarSource.slice(dayButtonIdx)).not.toContain(
      "defaultClassNames.day"
    )

    const faresCalendarHtml = renderToStaticMarkup(
      <Calendar
        mode="single"
        month={new Date(2026, 11, 1)}
        density="fares"
        dayMeta={{
          "2026-12-25": { label: "245k", isLowest: true, count: 3 },
        }}
      />
    )
    expect(faresCalendarHtml).toContain('data-day="2026-12-25"')
    expect(faresCalendarHtml).toContain("245k")
    expect(faresCalendarHtml).toContain("text-xs")
    expect(faresCalendarHtml).toContain("text-gold-text")
    expect(faresCalendarHtml).toContain("lowest fare 245k, 3 options")

    const stayWindowHtml = renderToStaticMarkup(
      <Calendar
        mode="single"
        month={new Date(2026, 11, 1)}
        stayWindow={{ from: "2026-12-10", to: "2026-12-15" }}
      />
    )
    expect(stayWindowHtml).toContain('data-day="2026-12-10"')
    expect(stayWindowHtml).toContain('data-day="2026-12-15"')
    expect(stayWindowHtml).toMatch(/data-range-start(?:="true")?/)
    expect(stayWindowHtml).toMatch(/data-range-middle(?:="true")?/)
    expect(stayWindowHtml).toMatch(/data-range-end(?:="true")?/)

    expect(buildStayWindowModifiers("2026-12-15", "2026-12-10")).toEqual({})
  })

  it("replaces all public native input[type='date'] controls with ThemedDatePicker while preserving J24 compound passport input compatibility (covers: AC-4)", () => {
    // covers: AC-4
    const themedPickerHtml = renderToStaticMarkup(
      <ThemedDatePicker
        name="checkInDate"
        value="2026-12-25"
        onChange={vi.fn()}
      />
    )
    expect(themedPickerHtml).toMatch(
      /<input[^>]*type="hidden"[^>]*name="checkInDate"[^>]*value="2026-12-25"/
    )
    expect(themedPickerHtml).toContain("25 Dec 2026")

    const iconTriggerHtml = renderToStaticMarkup(
      <ThemedDatePicker
        triggerVariant="icon"
        value="2028-12-31"
        onChange={vi.fn()}
        aria-label="Open passport expiry calendar"
      />
    )
    expect(iconTriggerHtml).toContain('aria-label="Open passport expiry calendar"')
    expect(iconTriggerHtml).not.toContain('type="hidden"')

    const footerHtml = renderToStaticMarkup(
      <CalendarFooterBar
        nextAvailableIso="2026-12-25"
        onJumpToNextAvailable={vi.fn()}
        clearable
        hasValue
        onClear={vi.fn()}
      />
    )
    expect(footerHtml).toContain("Jump to next available")
    expect(footerHtml).toContain("Clear date")

    const quickDrawerSource = readWebFile(
      "components/public/quick-hotel-quote-drawer.tsx"
    )
    expect(quickDrawerSource).not.toContain('type="date"')
    expect(quickDrawerSource).toContain("mod.ThemedDatePicker")
    expect(quickDrawerSource).toContain("<LazyThemedDatePicker")
    expect(quickDrawerSource).toContain("formatDisplayDate(")

    const portalSource = readWebFile(
      "components/public/pilgrim-document-portal.tsx"
    )
    expect(portalSource).not.toContain('type="date"')
    expect(portalSource).toContain('name="passportExpiryDate"')
    expect(portalSource).toContain('type="text"')
    expect(portalSource).toContain("<ThemedDatePicker")
    expect(portalSource).toContain('triggerVariant="icon"')
    expect(portalSource).toContain('captionLayout="dropdown"')
    expect(portalSource).toContain("parseFlexibleUserDateToIso(")
    expect(portalSource).toContain("formatDisplayDate(")

    // Verify J24's exact passport expiry evaluation cutoff ("2027-07-24" for return "2027-01-24")
    const shortExpiry = evaluatePassportExpiryValidity({
      passportExpiryDate: "2027-05-01",
      anchorReturnDateIso: "2027-01-24",
    })
    expect(shortExpiry.valid).toBe(false)
    if (!shortExpiry.valid) {
      expect(shortExpiry.minimumRequiredExpiryDate).toBe("2027-07-24")
    }

    const validExpiry = evaluatePassportExpiryValidity({
      passportExpiryDate:
        parseFlexibleUserDateToIso("31 Dec 2028", {
          minYear: 2000,
          maxYear: 2100,
        }) ?? "",
      anchorReturnDateIso: "2027-01-24",
    })
    expect(validExpiry.valid).toBe(true)
  })

  it("adds Tab 1 Departure picker, land_only disablement, dateWindow handoff, 2-month Flights calendar, and 89-night Custom range preview to HomeSearchHero (covers: AC-5, AC-6)", () => {
    // covers: AC-5, AC-6
    const heroSource = readWebFile("components/public/home/home-search-hero.tsx")
    expect(heroSource).toContain('id="hero-umrah-departure"')
    expect(heroSource).toContain("getRollingPktMonthOptions")
    expect(heroSource).toContain('umrahMode === "land_only"')
    expect(heroSource).toContain('params.set("dateWindow", umrahDeparture)')
    expect(heroSource).toContain(
      "lg:grid-cols-[1.05fr_1.05fr_0.9fr_1.2fr_auto]"
    )
    expect(heroSource).toContain("numberOfMonths={isDesktopCalendar ? 2 : 1}")
    expect(heroSource).toContain("stayWindow={")
    expect(heroSource).toContain("nightsDiff > 89")
    expect(heroSource).toContain("Math.min(89, Math.trunc(nightsNum))")
    expect(heroSource).toContain("customNightsSelectItems")

    const heroHtml = renderToStaticMarkup(<HomeSearchHero />)
    expect(heroHtml).toContain('id="hero-umrah-departure"')
    expect(heroHtml).toContain("Any Month")
    // Base UI TabsContent unmounts inactive tabs on initial SSR; verify their labels in source
    expect(heroSource).toContain("Any Date")
    expect(heroSource).toContain("Flexible Date")
    expect(heroHtml).not.toContain('type="date"')
  })

  it("validates GET /api/public/umrah-flights cache, SAR redaction, 400 guards, 500 error safety, UmrahFlightBoard sync, and zero searchParams in SSR /umrah-packages routes (covers: AC-7)", async () => {
    // covers: AC-7
    const stubBoard = makeStubUmrahBoardDto()
    mockQueryPublicUmrahFlightBoard.mockResolvedValueOnce(stubBoard)

    const okReq = new NextRequest(
      "https://alramlahtravels.com/api/public/umrah-flights?dateWindow=2027-02&pageSize=20"
    )
    const okRes = await getPublicUmrahFlights(okReq)
    expect(okRes.status).toBe(200)
    // Spec 0063 AC-4: lowered edge s-maxage to 30s with stale-while-revalidate=60
    expect(okRes.headers.get("Cache-Control")).toBe(
      "public, s-maxage=30, stale-while-revalidate=60"
    )
    const okBody = (await okRes.json()) as UmrahBoardResultDto
    expect(okBody.totalAllFlights).toBe(25)
    expect(okBody.flights).toHaveLength(1)
    expect(okBody.flights[0]?.batchCode).toBe("ART-2702")

    const serializedBody = JSON.stringify(okBody)
    expect(serializedBody).not.toMatch(
      /wholesale|netAdult|netQuad|netTriple|netDouble|netSharing|netQuint|\bsar\b/i
    )
    expect(mockQueryPublicUmrahFlightBoard).toHaveBeenCalledTimes(1)
    expect(mockQueryPublicUmrahFlightBoard).toHaveBeenCalledWith(
      expect.objectContaining({
        dateWindow: "2027-02",
        pageSize: 20,
      })
    )

    // Invalid rollover dateWindow -> 400 no-store
    const badDateRes = await getPublicUmrahFlights(
      new NextRequest(
        "https://alramlahtravels.com/api/public/umrah-flights?dateWindow=2026-02-31"
      )
    )
    expect(badDateRes.status).toBe(400)
    expect(badDateRes.headers.get("Cache-Control")).toBe("no-store")

    // Oversized >500-char value -> 400 no-store
    const longValue = "a".repeat(501)
    const longValRes = await getPublicUmrahFlights(
      new NextRequest(
        `https://alramlahtravels.com/api/public/umrah-flights?q=${longValue}`
      )
    )
    expect(longValRes.status).toBe(400)
    expect(longValRes.headers.get("Cache-Control")).toBe("no-store")

    // >40 query params -> 400 no-store
    const manyParams = new URLSearchParams()
    for (let i = 0; i <= 40; i++) {
      manyParams.append(`p${i}`, "1")
    }
    const tooManyRes = await getPublicUmrahFlights(
      new NextRequest(
        `https://alramlahtravels.com/api/public/umrah-flights?${manyParams.toString()}`
      )
    )
    expect(tooManyRes.status).toBe(400)
    expect(tooManyRes.headers.get("Cache-Control")).toBe("no-store")

    // Downstream error -> sanitized 500 without leaking error details
    mockQueryPublicUmrahFlightBoard.mockRejectedValueOnce(
      new Error("INTERNAL_DB_HOST_LEAK: connection failed at 10.0.0.42")
    )
    const errRes = await getPublicUmrahFlights(
      new NextRequest(
        "https://alramlahtravels.com/api/public/umrah-flights?dateWindow=2027-03"
      )
    )
    expect(errRes.status).toBe(500)
    expect(errRes.headers.get("Cache-Control")).toBe("no-store")
    const errJson = (await errRes.json()) as { error: string }
    expect(errJson.error).toBe(
      "Unable to load Umrah flight departures right now."
    )
    expect(JSON.stringify(errJson)).not.toContain("INTERNAL_DB_HOST_LEAK")
    expect(JSON.stringify(errJson)).not.toContain("10.0.0.42")
    expect(mockLoggerError).toHaveBeenCalledTimes(1)

    // UmrahFlightBoard client sync, fare calendar, and inline ribbon chevrons
    const boardSource = readWebFile(
      "components/public/umrah/umrah-flight-board.tsx"
    )
    expect(boardSource).toContain('density="fares"')
    expect(boardSource).toContain("dayMeta")
    expect(boardSource).toContain("<CalendarFooterBar")
    expect(boardSource).toContain("snap-x snap-mandatory")
    expect(boardSource).toContain("new AbortController()")
    expect(boardSource).toContain("/api/public/umrah-flights")
    expect(boardSource).toContain("depDate.startsWith(`${win}-`)")
    expect(boardSource).toContain("filters.departureDateFrom")
    expect(boardSource).toContain("filters.departureDateTo")
    expect(boardSource).toContain("aria-pressed={isMonthActive}")
    expect(boardSource).toContain("setCalendarMonth(")
    expect(boardSource).not.toContain("absolute z-20")

    // Static Edge ISR guard: zero literal "searchParams" across /umrah-packages SSR pages
    const umrahSsrPages = [
      "app/(public)/umrah-packages/page.tsx",
      "app/(public)/umrah-packages/[slug]/page.tsx",
      "app/(public)/umrah-packages/[slug]/[facet]/page.tsx",
    ] as const
    for (const relPage of umrahSsrPages) {
      const absPage = path.resolve(WEB_ROOT, relPage)
      expect(existsSync(absPage), `${relPage} must exist`).toBe(true)
      const source = readWebFile(relPage)
      expect(source, `${relPage} must not contain searchParams`).not.toContain(
        "searchParams"
      )
    }
  })

  it("enforces GroupTicketsExplorer quick-date disabled/defaultMonth/fares + filter-aware ribbon and UmrahPackagesExplorer open-seat PKT month guards (covers: AC-8, AC-9)", () => {
    // covers: AC-8, AC-9
    const ticketsSource = [
      readWebFile("components/public/group-tickets-explorer.tsx"),
      readWebFile("components/public/group-tickets/weekly-fare-strip.tsx"),
      readWebFile("lib/domain/group-ticket-display.ts"),
    ].join("\n")
    expect(ticketsSource).toContain("buildValidCorridorRouteSlug")
    expect(ticketsSource).toContain("function formatTicketBaggageLabel")
    expect(ticketsSource).toContain("kg checked")
    expect(ticketsSource).toContain("kg cabin")
    expect(ticketsSource).toContain('density="fares"')
    expect(ticketsSource).toContain("calendarDayMeta")
    expect(ticketsSource).toContain("<CalendarFooterBar")
    expect(ticketsSource).toContain("snap-x snap-mandatory")
    expect(ticketsSource).toContain("availableRibbonDateSet")
    expect(ticketsSource).toContain('id="explorer-quick-date"')
    expect(ticketsSource).toContain("disabled={isCalendarDayDisabled}")
    expect(ticketsSource).toContain("defaultMonth={defaultCalendarMonth}")

    const packagesSource = readWebFile(
      "components/public/umrah-packages-explorer.tsx"
    )
    expect(packagesSource).toContain("function isBookableUpcomingDeparture")
    expect(packagesSource).toContain(
      '(dep.status === "open" || dep.status === "filling_fast")'
    )
    expect(packagesSource).toContain("dep.departureDate >= todayPkt")
    expect(packagesSource).toContain("dep.seatsRemaining > 0")
    expect(packagesSource).toContain("formatMonthYearLabel")

    const pastDate = "2020-01-10"
    const futureDate = addDaysIso(getTodayPktIso(), 45)
    const soldOutPkg = makeStubPublicGroupPackage("01", [
      makeStubDeparture("01", {
        departureDate: pastDate,
        returnDate: "2020-01-24",
        status: "open",
        seatsRemaining: 10,
      }),
      makeStubDeparture("02", {
        departureDate: futureDate,
        returnDate: addDaysIso(futureDate, 14),
        status: "sold_out",
        seatsRemaining: 0,
      }),
    ])
    const soldOutOnlyHtml = renderToStaticMarkup(
      <UmrahPackagesExplorer packages={[soldOutPkg]} />
    )
    expect(soldOutOnlyHtml).not.toContain('aria-label="Filter by departure month"')

    const openPkg = makeStubPublicGroupPackage("02", [
      makeStubDeparture("03", {
        packageId: "30000000-0000-4000-8000-000000000002",
        departureDate: futureDate,
        returnDate: addDaysIso(futureDate, 14),
        status: "open",
        seatsRemaining: 8,
      }),
    ])
    const openHtml = renderToStaticMarkup(
      <UmrahPackagesExplorer packages={[soldOutPkg, openPkg]} />
    )
    expect(openHtml).toContain('aria-label="Filter by departure month"')
  })

  it("coordinates PlannerDatePicker, DatesAndTravellersBar, CitySequenceModule, VisaEstimatorCard 89-night/90-day cap, and preserves planner-context validation (covers: AC-10, AC-11)", () => {
    // covers: AC-10, AC-11
    const plannerPickerSource = readWebFile(
      "components/planner/planner-date-picker.tsx"
    )
    expect(plannerPickerSource).toContain("rangeStart?:")
    expect(plannerPickerSource).toContain("rangeEnd?:")
    expect(plannerPickerSource).toContain("maxDate?:")
    expect(plannerPickerSource).toContain("numberOfMonths?:")
    expect(plannerPickerSource).toContain("stayWindow={stayWindow}")
    expect(plannerPickerSource).toContain("min-h-11")
    expect(plannerPickerSource).toContain("CalendarDays")
    expect(plannerPickerSource).not.toMatch(/classNames\s*[:=]/)
    expect(plannerPickerSource).not.toMatch(/<Calendar[^>]*\bpagedNavigation\b/)

    expect(toIsoCalendarDate(parseLocalIsoDate("2026-12-25"))).toBe(
      "2026-12-25"
    )
    expect(
      formatToLocalIso(parseIsoCalendarDate("2026-12-25") ?? new Date())
    ).toBe("2026-12-25")
    expect(formatPlannerDisplayDate("2026-12-25")).toBe("25 Dec 2026")

    const plannerPickerHtml = renderToStaticMarkup(
      <PlannerDatePicker
        id="travel-arrival-date"
        value="2026-12-25"
        rangeStart="2026-12-25"
        rangeEnd="2027-01-05"
        onChange={vi.fn()}
      />
    )
    expect(plannerPickerHtml).toContain('id="travel-arrival-date"')
    expect(plannerPickerHtml).toContain("25 Dec 2026")

    const barSource = readWebFile(
      "components/planner/dates-and-travellers-bar.tsx"
    )
    expect(barSource).toContain('id="travel-arrival-date"')
    expect(barSource).toContain('id="travel-departure-date"')
    expect(barSource).toContain("rangeStart={dates.arrivalDate}")
    expect(barSource).toContain("rangeEnd={dates.departureDate}")
    expect(barSource).toContain("numberOfMonths={isDesktop ? 2 : 1}")

    const citySeqSource = readWebFile(
      "components/planner/city-sequence-module.tsx"
    )
    expect(citySeqSource).toContain("rangeStart={stay.checkInDate}")
    expect(citySeqSource).toContain("rangeEnd={stay.checkOutDate}")
    expect(citySeqSource).toContain("todayPktIso")

    const plannerContextSource = readWebFile(
      "components/planner/planner-context.tsx"
    )
    expect(plannerContextSource).toContain(
      "if (!isStrictIsoCalendarDate(newDepDate))"
    )

    const visaCardSource = readWebFile(
      "components/public/visa-estimator-card.tsx"
    )
    expect(visaCardSource).toContain('from "@/lib/domain/date-formatters"')
    expect(visaCardSource).toContain("const MAX_UMRAH_VISA_DAYS = 90")
    expect(visaCardSource).toContain(
      "const MAX_UMRAH_STAY_NIGHTS = MAX_UMRAH_VISA_DAYS - 1"
    )
    expect(visaCardSource).toContain(
      "addDaysIso(arrivalDate, MAX_UMRAH_STAY_NIGHTS)"
    )
    expect(visaCardSource).toContain("maxDate={maxDepartureDate}")
    expect(visaCardSource).toContain("stayWindow={stayWindow}")
    expect(visaCardSource).not.toMatch(/classNames\s*[:=]/)

    const stubVisaTiers: NormalizedVisaTierRow[] = [
      {
        tier: "short_term",
        label: "Short-Term Saudi Umrah E-Visa",
        stayWindowLabel: "1 - 30 Inclusive KSA Days",
        minDays: 1,
        maxDays: 30,
        pricePkr: 38_000,
        masarBundleRule: "Live Rate",
        notes: "Includes visa and insurance.",
      },
      {
        tier: "long_term",
        label: "Long-Term Extended Saudi Umrah E-Visa",
        stayWindowLabel: "31 - 90 Inclusive KSA Days",
        minDays: 31,
        maxDays: 90,
        pricePkr: 62_000,
        masarBundleRule: "Live Rate",
        notes: "Includes extended stay visa.",
      },
    ]
    const visaHtml = renderToStaticMarkup(
      <VisaEstimatorCard
        tierRows={stubVisaTiers}
        whatsappNumber="+923001234567"
      />
    )
    expect(visaHtml).toContain("Instant Visa PKR Estimator")
    expect(visaHtml).toContain('id="visa-calc-arrival-date"')
    expect(visaHtml).toContain('id="visa-calc-departure-date"')
    expect(visaHtml).toMatch(/\d{2}\s+[A-Z][a-z]{2}\s+\d{4}/)
  })

  it("enforces deterministic DD MMM YYYY formatting without legacy date formatters, dark: classes, or <12px text across all read-only date display surfaces (covers: AC-12)", () => {
    // covers: AC-12
    const ac12DisplayFiles = [
      "components/public/status-tracker.tsx",
      "components/public/group-booking-modal.tsx",
      "components/public/pilgrim-document-portal.tsx",
      "app/(public)/voucher/[token]/page.tsx",
      "app/(public)/page.tsx",
      "components/public/booking/umrah-option-booking-drawer.tsx",
      "components/public/group-ticket-booking-modal.tsx",
      "components/public/umrah-package-card.tsx",
      "components/seo/umrah-departures-schedule.tsx",
      "components/seo/umrah-package-booking-cta.tsx",
      "components/seo/umrah-package-comparison-table.tsx",
      "components/seo/ramadan-2027-view.tsx",
    ] as const

    for (const relPath of ac12DisplayFiles) {
      const source = readWebFile(relPath)
      expect(
        source,
        `${relPath} must import from @/lib/domain/date-formatters`
      ).toContain("@/lib/domain/date-formatters")
      expect(
        source,
        `${relPath} must not use toLocaleDateString`
      ).not.toContain("toLocaleDateString")
      expect(
        source,
        `${relPath} must not use Intl.DateTimeFormat`
      ).not.toContain("Intl.DateTimeFormat")
      expect(
        source,
        `${relPath} must not use legacy formatShortIsoDate`
      ).not.toContain("formatShortIsoDate")
      expect(
        source,
        `${relPath} must not use legacy formatFlightDate`
      ).not.toContain("formatFlightDate")
      expect(source, `${relPath} must not use dark: classes`).not.toContain(
        "dark:"
      )
      expect(
        source,
        `${relPath} must respect >= 12px typography floor`
      ).not.toMatch(/text-\[(?:9|10|11)px\]/)
    }
  })
})
