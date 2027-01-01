import { eq, inArray } from "drizzle-orm"
import * as schema from "../../db/schema"
import { assertZeroSeriousOrCriticalAxeViolations } from "./helpers/assertions"
import { clearAuthRateLimits, getE2eDb } from "./helpers/db"
import { E2E_APP_ORIGIN, E2E_VENDOR_SYNC_TOKEN } from "./helpers/env"
import { expect, test } from "./helpers/fixture"

function addPktDaysIso(days: number): string {
  return new Date(Date.now() + 5 * 3_600_000 + days * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

test.describe("J27: Group Tickets Emirates-Style Search & Results Redesign (Spec 0076)", () => {
  const createdTicketIds: string[] = []
  const createdAppRefs: string[] = []

  test.beforeAll(async ({ request }) => {
    await clearAuthRateLimits()
    const { db } = getE2eDb()

    const outDate1 = addPktDaysIso(24)
    const retDate1 = addPktDaysIso(38)
    const outDate2 = addPktDaysIso(27)
    const retDate2 = addPktDaysIso(42)
    const uaeDate = addPktDaysIso(21)

    const inserted = await db
      .insert(schema.groupTickets)
      .values([
        // 1. Direct Umrah Return with Adult-Only primary -> paired with Family-Eligible sibling for E-016 backup failover
        {
          slug: "j27-sv-735-lhe-jed-adult-only",
          ticketCode: "UPK-J27-ADULT",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV-735",
          outboundDate: outDate1,
          outboundTime: "09:15",
          outboundArrivesNextDay: false,
          returnFlightNumber: "SV-734",
          returnDate: retDate1,
          returnTime: "22:30",
          returnArrivesNextDay: true,
          baggageAllowance: "46+7",
          outboundBaggageKg: 46,
          returnBaggageKg: 46,
          mealIncluded: true,
          allowsChildren: false,
          allowsInfants: false,
          isDirect: true,
          stopsCount: 0,
          segmentsJson: {
            outbound: [
              {
                leg: 1,
                carrierIata: "SV",
                flightNumber: "SV-735",
                originCode: "LHE",
                destinationCode: "JED",
                departureDate: outDate1,
                departureTime: "09:15",
                arrivalDate: outDate1,
                arrivalTime: "12:50",
                arrivesNextDay: false,
                equipment: null,
              },
            ],
            return: [
              {
                leg: 1,
                carrierIata: "SV",
                flightNumber: "SV-734",
                originCode: "JED",
                destinationCode: "LHE",
                departureDate: retDate1,
                departureTime: "22:30",
                arrivalDate: addPktDaysIso(39),
                arrivalTime: "05:15",
                arrivesNextDay: true,
                equipment: null,
              },
            ],
          },
          totalSeats: 20,
          bookedSeats: 10,
          status: "open",
          adultPricePkr: 158000,
          childPricePkr: 0,
          infantPricePkr: 0,
          isFeatured: true,
          isActive: true,
        },
        {
          slug: "j27-sv-735-lhe-jed-family-backup",
          ticketCode: "TFC-J27-FAMILY",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineNameSnapshot: "Saudia",
          outboundFlightNumber: "SV-735",
          outboundDate: outDate1,
          outboundTime: "09:15",
          outboundArrivesNextDay: false,
          returnFlightNumber: "SV-734",
          returnDate: retDate1,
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
          totalSeats: 20,
          bookedSeats: 8,
          status: "open",
          adultPricePkr: 166000,
          childPricePkr: 146000,
          infantPricePkr: 46000,
          isFeatured: false,
          isActive: true,
        },
        // 2. 1-Stop Umrah Return with <=3 seats scarcity (2 Seats Left)
        {
          slug: "j27-g9-553-lhe-jed-1stop",
          ticketCode: "SAR-J27-1STOP",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-SHJ-JED-SHJ-LHE",
          airlineNameSnapshot: "Air Arabia",
          outboundFlightNumber: "G9-553",
          outboundDate: outDate2,
          outboundTime: "03:40",
          outboundArrivesNextDay: false,
          returnFlightNumber: "G9-552",
          returnDate: retDate2,
          returnTime: "19:10",
          returnArrivesNextDay: true,
          baggageAllowance: "30+7",
          outboundBaggageKg: 30,
          returnBaggageKg: 30,
          mealIncluded: false,
          allowsChildren: true,
          allowsInfants: true,
          isDirect: false,
          stopsCount: 1,
          viaAirportCode: "SHJ",
          totalSeats: 15,
          bookedSeats: 13,
          status: "filling_fast",
          adultPricePkr: 149000,
          childPricePkr: 135000,
          infantPricePkr: 38000,
          isFeatured: false,
          isActive: true,
        },
        // 3. Sold Out Umrah Return (moves behind Show N unavailable flights)
        {
          slug: "j27-pk-759-lhe-jed-soldout",
          ticketCode: "JNH-J27-SOLDOUT",
          category: "umrah",
          isRoundTrip: true,
          originCode: "LHE",
          destinationCode: "JED",
          sector: "LHE-JED-LHE",
          airlineNameSnapshot: "PIA",
          outboundFlightNumber: "PK-759",
          outboundDate: outDate2,
          outboundTime: "11:00",
          returnFlightNumber: "PK-760",
          returnDate: retDate2,
          returnTime: "16:00",
          baggageAllowance: "40+7",
          mealIncluded: true,
          allowsChildren: true,
          allowsInfants: true,
          isDirect: true,
          stopsCount: 0,
          totalSeats: 25,
          bookedSeats: 25,
          status: "sold_out",
          adultPricePkr: 154000,
          childPricePkr: 134000,
          infantPricePkr: 40000,
          isFeatured: false,
          isActive: true,
        },
        // 4. Cheap UAE One-Way (must NOT bury Return flights on default load)
        {
          slug: "j27-pa-216-isb-shj-oneway",
          ticketCode: "SKY-J27-UAE",
          category: "uae_one_way",
          isRoundTrip: false,
          originCode: "ISB",
          destinationCode: "SHJ",
          sector: "ISB-SHJ",
          airlineNameSnapshot: "Airblue",
          outboundFlightNumber: "PA-216",
          outboundDate: uaeDate,
          outboundTime: "14:20",
          baggageAllowance: "20+7",
          outboundBaggageKg: 20,
          mealIncluded: false,
          allowsChildren: true,
          allowsInfants: true,
          isDirect: true,
          stopsCount: 0,
          totalSeats: 20,
          bookedSeats: 5,
          status: "open",
          adultPricePkr: 76500,
          childPricePkr: 68000,
          infantPricePkr: 24000,
          isFeatured: false,
          isActive: true,
        },
      ])
      .returning({ id: schema.groupTickets.id })

    for (const row of inserted) {
      createdTicketIds.push(row.id)
    }

    const revRes = await request.post("/api/admin/vendor-sync/revalidate", {
      headers: {
        Origin: E2E_APP_ORIGIN,
        Authorization: `Bearer ${E2E_VENDOR_SYNC_TOKEN}`,
        "Content-Type": "application/json",
      },
      data: {
        packagesMutated: false,
        ticketsMutated: true,
        hotelsMutated: false,
        reason: "J27 E2E group tickets seed",
      },
    })
    expect(revRes.ok()).toBe(true)
  })

  test.afterAll(async ({ request }) => {
    const { db } = getE2eDb()
    for (const ref of createdAppRefs) {
      await db
        .delete(schema.applications)
        .where(eq(schema.applications.referenceNumber, ref))
    }
    if (createdTicketIds.length > 0) {
      await db
        .delete(schema.groupTickets)
        .where(inArray(schema.groupTickets.id, createdTicketIds))
    }

    await request.post("/api/admin/vendor-sync/revalidate", {
      headers: {
        Origin: E2E_APP_ORIGIN,
        Authorization: `Bearer ${E2E_VENDOR_SYNC_TOKEN}`,
        "Content-Type": "application/json",
      },
      data: {
        packagesMutated: false,
        ticketsMutated: true,
        hotelsMutated: false,
        reason: "J27 E2E group tickets cleanup",
      },
    })
  })

  test.beforeEach(async () => {
    await clearAuthRateLimits()
  })

  // covers: AC-1, AC-2, AC-3, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10
  test("verifies Emirates guided auto-advance, above-the-fold flight card visibility, Passengers & Cabin family failover, Multi-city/Business GDS quote submission, Schedule Table, corridor lock, and WCAG 2.2 AA", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto("/group-tickets")

    // AC-1 & AC-3: Defaults to Return; zero clutter boxes; Flight Card #1 is immediately visible above the fold (< 900px)!
    const returnTab = page.getByRole("tab", { name: /^Return$/i })
    await expect(returnTab).toHaveAttribute("aria-selected", "true")
    const firstCard = page.locator("article").first()
    await expect(firstCard).toBeVisible()
    const firstCardBox = await firstCard.boundingBox()
    expect(firstCardBox).not.toBeNull()
    expect(firstCardBox!.y).toBeLessThan(650)

    await expect(page.getByText("SV-735").first()).toBeVisible()
    await expect(page.getByText("PA-216")).toHaveCount(0)
    await expect(page.getByText("Popular routes:")).toHaveCount(0)
    await expect(page.getByText("Airlines on this search")).toHaveCount(0)

    // Desktop WCAG 2.2 AA & zero horizontal overflow
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(desktopOverflow).toBe(false)
    await assertZeroSeriousOrCriticalAxeViolations(page)

    // AC-2: Full 5-Step Emirates Guided Auto-Advance Choreography:
    // Step 1 (From) -> Step 2 (To) -> Step 3 (Departure) -> Step 4 (Return) -> Step 5 (Passengers & Cabin)!
    const fromInput = page.locator("#explorer-origin-combobox")
    await fromInput.click()
    await page.getByRole("option", { name: /Lahore\s*\(LHE\)/i }).click()

    // Step 2: Selecting From automatically opened & focused To!
    const jeddahOption = page.getByRole("option", {
      name: /Jeddah\s*\(JED\)/i,
    })
    await expect(jeddahOption).toBeVisible()
    await jeddahOption.click()

    // Step 3: Selecting To automatically opened Departure calendar!
    await expect(page.locator("#explorer-quick-date")).toHaveAttribute(
      "aria-expanded",
      "true"
    )
    await page
      .getByRole("button", { name: /from PKR 158,000, 1 departure/i })
      .first()
      .click()

    // Step 4: Selecting Departure date automatically opened Return calendar!
    await expect(page.locator("#explorer-return-date")).toHaveAttribute(
      "aria-expanded",
      "true"
    )
    await page
      .getByRole("button", { name: /matching group return block/i })
      .first()
      .click()

    // Step 5: Selecting Return date automatically opened Passengers & Cabin!
    await expect(page.locator("#explorer-passengers-cabin")).toHaveAttribute(
      "aria-expanded",
      "true"
    )
    await page.getByRole("button", { name: "Increase adults" }).click()
    await page.getByRole("button", { name: "Increase children" }).click()
    await page.getByRole("button", { name: "Done" }).click()

    await expect(page).toHaveURL(/adults=2/)
    await expect(page).toHaveURL(/children=1/)
    await expect(
      page.getByText("Family Block Available").first()
    ).toBeVisible()
    await expect(
      page.getByText(/Est\. PKR 478,000 total/i).first()
    ).toBeVisible()

    // Clear date filters via Clear all so all seeded flights (incl. PK-759 sold-out on outDate2) are visible for disclosure test
    await page.getByRole("button", { name: "Clear all" }).click()
    await page.locator("#explorer-passengers-cabin").click()
    await page.getByRole("button", { name: "Increase adults" }).click()
    await page.getByRole("button", { name: "Increase children" }).click()
    await page.getByRole("button", { name: "Done" }).click()

    // AC-6: Expand inline Flight details on the SV-735 family card and switch across 3 tabs
    const sv735Card = page
      .locator("article")
      .filter({ hasText: "SV-735" })
      .first()
    await sv735Card.getByRole("button", { name: /Flight details/i }).click()
    await expect(sv735Card.getByRole("tab", { name: "Itinerary" })).toBeVisible()
    await sv735Card.getByRole("tab", { name: "Fare Breakdown" }).click()
    await expect(
      sv735Card
        .getByRole("tabpanel", { name: "Fare Breakdown" })
        .getByText("ART-J27-FAMILY")
    ).toBeVisible()
    await sv735Card.getByRole("tab", { name: "Baggage & Rules" }).click()
    await expect(
      sv735Card.getByText(/5L sealed Zamzam water allowance/i)
    ).toBeVisible()

    // AC-8: Unavailable flights disclosure reveals Sold Out PK-759
    await expect(page.getByText("PK-759")).toHaveCount(0)
    await page
      .getByRole("button", { name: /Show \d+ unavailable flight/i })
      .click()
    await expect(page.getByText("PK-759").first()).toBeVisible()

    // AC-5: Switch to Schedule Table view and back
    await page.getByRole("button", { name: "Schedule Table" }).click()
    await expect(page).toHaveURL(/view=table/)
    await expect(
      page.getByRole("columnheader", { name: "Outbound" }).first()
    ).toBeVisible()
    await page.getByRole("button", { name: "Cards" }).click()

    // AC-2 & AC-8: Switch to Multi-city + Business Class and submit a real 1-step Live GDS Flight Quote!
    await page.locator("#explorer-passengers-cabin").click()
    await page.getByRole("radio", { name: "Business Class" }).click()
    await page.getByRole("button", { name: "Done" }).click()
    await expect(
      page.getByRole("heading", { name: /Request Business Class Live Flight Fare/i })
    ).toBeVisible()

    await page.getByRole("tab", { name: /^Multi-city$/i }).click()
    await expect(
      page.getByRole("heading", { name: /Request Multi-City Live Flight Quote/i })
    ).toBeVisible()
    await assertZeroSeriousOrCriticalAxeViolations(page)

    await page.getByLabel("Full name").fill("Tariq Mahmood")
    await page.getByLabel("Phone / WhatsApp").fill("03274029701")
    await page.getByLabel("Your city").fill("Lahore")
    await page.getByLabel("Preferred airline (optional)").fill("Emirates or Saudia")
    await page
      .getByRole("button", { name: "Request Live Flight Quote" })
      .click()

    await expect(
      page.getByRole("heading", { name: "Live Flight Quote Requested" })
    ).toBeVisible()
    const refText = await page
      .locator("text=/ART-\\d{8}-[A-Z0-9]{10}/")
      .first()
      .textContent()
    expect(refText).toBeTruthy()
    if (refText) {
      createdAppRefs.push(refText.trim())
    }

    // Mobile 375x812 & 320x640 zero overflow + Axe WCAG 2.2 AA
    await page.goto("/group-tickets")
    for (const mobileViewport of [
      { width: 375, height: 812 },
      { width: 320, height: 640 },
    ]) {
      await page.setViewportSize(mobileViewport)
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(
        hasOverflow,
        `Expected zero horizontal overflow at ${mobileViewport.width}x${mobileViewport.height}`
      ).toBe(false)
    }
    await assertZeroSeriousOrCriticalAxeViolations(page)

    // Corridor spoke page lock verification
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto("/group-tickets/lahore-to-jeddah")
    await expect(
      page.getByRole("group", {
        name: /From: Lahore \(LHE\) \(locked to corridor\)/i,
      })
    ).toBeVisible()
    await expect(
      page.getByRole("group", {
        name: /To: Jeddah \(JED\) \(locked to corridor\)/i,
      })
    ).toBeVisible()
    await assertZeroSeriousOrCriticalAxeViolations(page)
  })
})
