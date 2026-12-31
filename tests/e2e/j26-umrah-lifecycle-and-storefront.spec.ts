// covers: AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-10
import crypto from "node:crypto"
import type { Page } from "@playwright/test"
import { and, eq, inArray, like, or } from "drizzle-orm"
import * as schema from "../../db/schema"
import { SUPERADMIN_AUTH_FILE } from "./global-setup"
import { assertZeroSeriousOrCriticalAxeViolations } from "./helpers/assertions"
import { clearAuthRateLimits, getE2eDb } from "./helpers/db"
import { E2E_APP_ORIGIN, E2E_VENDOR_SYNC_TOKEN } from "./helpers/env"
import { type APIRequestContext, expect, test } from "./helpers/fixture"

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function addPktDaysIso(days: number): string {
  return new Date(Date.now() + 5 * 3_600_000 + days * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

async function revalidatePackages(request: APIRequestContext): Promise<void> {
  const revRes = await request.post("/api/admin/vendor-sync/revalidate", {
    headers: {
      Origin: E2E_APP_ORIGIN,
      Authorization: `Bearer ${E2E_VENDOR_SYNC_TOKEN}`,
      "Content-Type": "application/json",
    },
    data: {
      packagesMutated: true,
      ticketsMutated: false,
      hotelsMutated: false,
      reason: "J26 E2E V2 Umrah lifecycle sync",
    },
  })
  expect(revRes.ok()).toBe(true)
}

async function assertZeroOverflowAndAxe(
  page: Page,
  viewports: ReadonlyArray<{ width: number; height: number }> = [
    { width: 375, height: 812 },
    { width: 1440, height: 900 },
  ]
): Promise<void> {
  for (const vp of viewports) {
    await page.setViewportSize(vp)
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(
      overflow.scrollWidth,
      `Horizontal overflow detected at ${vp.width}x${vp.height} on ${page.url()}`
    ).toBeLessThanOrEqual(overflow.innerWidth)
    await assertZeroSeriousOrCriticalAxeViolations(page)
  }
}

async function ensureStudioPrerequisites(): Promise<{
  supplierId: string
  airlineId: string
  airlineName: string
  cityIdsByCode: Record<"LHE" | "KHI" | "ISB", string>
  makkahHotel: {
    id: string
    name: string
    starRating: number
    distanceMeters: number
    isShuttle: boolean
  }
  madinahHotel: {
    id: string
    name: string
    starRating: number
    distanceMeters: number
    isShuttle: boolean
  }
  createdHotelIds: string[]
}> {
  const { db } = getE2eDb()
  const createdHotelIds: string[] = []

  const gatewaySpecs = [
    {
      cityName: "Lahore",
      airportCode: "LHE" as const,
      airportName: "Allama Iqbal International Airport",
    },
    {
      cityName: "Karachi",
      airportCode: "KHI" as const,
      airportName: "Jinnah International Airport",
    },
    {
      cityName: "Islamabad / Rawalpindi",
      airportCode: "ISB" as const,
      airportName: "Islamabad International Airport",
    },
  ] as const

  const cityIdsByCode: Record<"LHE" | "KHI" | "ISB", string> = {
    LHE: "",
    KHI: "",
    ISB: "",
  }

  for (const spec of gatewaySpecs) {
    let existingCity = await db.query.departureCities.findFirst({
      where: eq(schema.departureCities.airportCode, spec.airportCode),
    })
    if (!existingCity) {
      const [insertedCity] = await db
        .insert(schema.departureCities)
        .values({
          cityName: spec.cityName,
          airportCode: spec.airportCode,
          airportName: spec.airportName,
          isActive: true,
        })
        .returning()
      existingCity = insertedCity!
    }
    cityIdsByCode[spec.airportCode] = existingCity.id
  }

  let existingAirline = await db.query.airlines.findFirst({
    where: eq(schema.airlines.isActive, true),
  })
  if (!existingAirline) {
    const [insertedAirline] = await db
      .insert(schema.airlines)
      .values({
        name: "Saudia (Saudi Arabian Airlines)",
        iataCode: "SV",
        isDirectAvailable: true,
        isConnectingAvailable: false,
        isActive: true,
        sortOrder: 1,
      })
      .returning()
    existingAirline = insertedAirline!
  }

  let supplier =
    (await db.query.suppliers.findFirst({
      where: eq(schema.suppliers.slug, "direct_adhoc"),
    })) ??
    (await db.query.suppliers.findFirst({
      where: eq(schema.suppliers.vendorAdapter, "manual"),
    }))
  if (!supplier) {
    const [insertedSupplier] = await db
      .insert(schema.suppliers)
      .values({
        name: "Direct / Ad-Hoc Contracts",
        slug: "direct_adhoc",
        codePrefix: "ART",
        vendorAdapter: "manual",
        isActive: true,
      })
      .returning()
    supplier = insertedSupplier!
  }

  let makkahHotel = await db.query.hotels.findFirst({
    where: and(
      eq(schema.hotels.city, "makkah"),
      eq(schema.hotels.isActive, true)
    ),
  })
  if (!makkahHotel || !makkahHotel.imageUrl) {
    const [insertedMakkah] = await db
      .insert(schema.hotels)
      .values({
        name: "E2E J26 Swissotel Al Maqam Makkah",
        canonicalKey: `e2e-j26-swissotel-maqam-${Date.now()}`,
        city: "makkah",
        starRating: 5,
        distanceMeters: 50,
        distanceLabel: "50m Direct Courtyard",
        accessType: "walking",
        imageUrl:
          "https://images.unsplash.com/photo-1591604129939-f1efa4d9f7fa?w=800",
        galleryUrls: [],
        amenities: ["Haram View", "Breakfast"],
        isFeatured: true,
        isActive: true,
        sortOrder: 0,
      })
      .returning()
    makkahHotel = insertedMakkah!
    createdHotelIds.push(makkahHotel.id)
  }

  let madinahHotel = await db.query.hotels.findFirst({
    where: and(
      eq(schema.hotels.city, "madinah"),
      eq(schema.hotels.isActive, true)
    ),
  })
  if (!madinahHotel || !madinahHotel.imageUrl) {
    const [insertedMadinah] = await db
      .insert(schema.hotels)
      .values({
        name: "E2E J26 Anwar Al Madinah Movenpick",
        canonicalKey: `e2e-j26-anwar-movenpick-${Date.now()}`,
        city: "madinah",
        starRating: 5,
        distanceMeters: 40,
        distanceLabel: "40m Northern Markaziyah",
        accessType: "walking",
        imageUrl:
          "https://images.unsplash.com/photo-1578683010236-d716f9a3f461?w=800",
        galleryUrls: [],
        amenities: ["Markaziyah Courtyard", "Breakfast"],
        isFeatured: true,
        isActive: true,
        sortOrder: 0,
      })
      .returning()
    madinahHotel = insertedMadinah!
    createdHotelIds.push(madinahHotel.id)
  }

  return {
    supplierId: supplier.id,
    airlineId: existingAirline.id,
    airlineName: existingAirline.name,
    cityIdsByCode,
    makkahHotel: {
      id: makkahHotel.id,
      name: makkahHotel.name,
      starRating: makkahHotel.starRating ?? 5,
      distanceMeters:
        makkahHotel.distanceMeters && makkahHotel.distanceMeters > 0
          ? makkahHotel.distanceMeters
          : 50,
      isShuttle: makkahHotel.accessType === "shuttle",
    },
    madinahHotel: {
      id: madinahHotel.id,
      name: madinahHotel.name,
      starRating: madinahHotel.starRating ?? 5,
      distanceMeters:
        madinahHotel.distanceMeters && madinahHotel.distanceMeters > 0
          ? madinahHotel.distanceMeters
          : 40,
      isShuttle: madinahHotel.accessType === "shuttle",
    },
    createdHotelIds,
  }
}

test.describe("J26: End-to-End Umrah Package Lifecycle, Explorer & Sticky Family Calculator", () => {
  const createdPackageIds: string[] = []
  const createdFlightGroupIds: string[] = []
  const createdApplicationIds: string[] = []
  const createdHotelIds: string[] = []
  const rateLimitKeysToClean: string[] = []

  test.beforeEach(async () => {
    await clearAuthRateLimits()
  })

  test.afterEach(async ({ request }) => {
    const { db } = getE2eDb()

    for (const pattern of rateLimitKeysToClean.splice(
      0,
      rateLimitKeysToClean.length
    )) {
      await db
        .delete(schema.rateLimitBuckets)
        .where(like(schema.rateLimitBuckets.key, `%${pattern}%`))
    }

    const pkgIds = createdPackageIds.splice(0, createdPackageIds.length)
    const fgIds = createdFlightGroupIds.splice(0, createdFlightGroupIds.length)

    if (pkgIds.length > 0) {
      const optRows = await db
        .select({ flightGroupId: schema.umrahPackageOptions.flightGroupId })
        .from(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, pkgIds))
      for (const row of optRows) {
        if (!fgIds.includes(row.flightGroupId)) {
          fgIds.push(row.flightGroupId)
        }
      }
    }

    if (pkgIds.length > 0 || fgIds.length > 0) {
      const linkConds = []
      if (pkgIds.length > 0) {
        linkConds.push(inArray(schema.applications.packageOptionId, pkgIds))
      }
      if (fgIds.length > 0) {
        linkConds.push(inArray(schema.applications.flightGroupId, fgIds))
      }
      const linkedApps = await db
        .select({ id: schema.applications.id })
        .from(schema.applications)
        .where(linkConds.length === 1 ? linkConds[0] : or(...linkConds))
      for (const app of linkedApps) {
        if (!createdApplicationIds.includes(app.id)) {
          createdApplicationIds.push(app.id)
        }
      }
    }

    const appIds = createdApplicationIds.splice(0, createdApplicationIds.length)
    if (appIds.length > 0) {
      await db
        .delete(schema.applications)
        .where(inArray(schema.applications.id, appIds))
    }

    if (pkgIds.length > 0) {
      await db
        .delete(schema.umrahPackageStayLegs)
        .where(inArray(schema.umrahPackageStayLegs.packageOptionId, pkgIds))
      await db
        .delete(schema.umrahPackageOptions)
        .where(inArray(schema.umrahPackageOptions.id, pkgIds))
    }
    if (fgIds.length > 0) {
      await db
        .delete(schema.umrahFlightGroups)
        .where(inArray(schema.umrahFlightGroups.id, fgIds))
    }

    const hotelIds = createdHotelIds.splice(0, createdHotelIds.length)
    if (hotelIds.length > 0) {
      await db.delete(schema.hotels).where(inArray(schema.hotels.id, hotelIds))
    }

    if (pkgIds.length > 0 || fgIds.length > 0) {
      await revalidatePackages(request)
    }

    await clearAuthRateLimits()
  })

  test("J26: verifies /admin/studio -> V2 /admin/inventory redirect, seeds LHE/KHI/ISB V2 batches & stay legs, verifies /umrah-packages & /from-lahore explorer, and completes inline booking drawer reservation", async ({
    browser,
    request,
  }) => {
    test.setTimeout(300_000)
    const prereqs = await ensureStudioPrerequisites()
    createdHotelIds.push(...prereqs.createdHotelIds)

    const suffix = crypto.randomBytes(3).toString("hex")
    const batchPrefix = `J26${suffix.toUpperCase()}`
    const pkgTitle = `J26 Haramain Sanctuary ${suffix}`
    const pkgSlug = `j26-haramain-sanctuary-${suffix}`

    const adminCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
      viewport: { width: 1440, height: 900 },
    })
    const adminPage = await adminCtx.newPage()

    let savedDepartureDate = ""
    let khiDepartureId = ""
    let khiPkgSlug = ""

    try {
      // 1. `/admin/studio` redirects cleanly to V2 `/admin/inventory` Operate Workbench (`AC-3`, `AC-10`)
      await adminPage.goto("/admin/studio")
      await expect(adminPage).toHaveURL(/\/admin\/inventory/, {
        timeout: 15_000,
      })
      await expect(
        adminPage.getByRole("tab", {
          name: /Umrah Packages|Flight-Group/i,
        })
      ).toBeVisible()
      await expect(
        adminPage.getByRole("tab", { name: /Group Tickets/i })
      ).toBeVisible()
      await expect(
        adminPage.getByRole("tab", { name: /D-10 Rate Cards/i })
      ).toBeVisible()
      await expect(
        adminPage.getByRole("heading", {
          name: /Grouped Inventory and D-10 Rate Cards/i,
        })
      ).toBeVisible()

      await assertZeroOverflowAndAxe(adminPage)

      // 2. Seed 3-city (`LHE`, `KHI`, `ISB`) V2 `umrah_flight_groups` + `umrah_package_options` + `umrah_package_stay_legs`
      const { db } = getE2eDb()
      const batchSpecs = [
        {
          cityCode: "LHE" as const,
          batchCode: `${batchPrefix}-LHE-01`,
          slug: pkgSlug,
          optionCode: `${batchPrefix}-OPT-LHE`,
          departureOffsetDays: 45,
        },
        {
          cityCode: "KHI" as const,
          batchCode: `${batchPrefix}-KHI-02`,
          slug: `${pkgSlug}-khi`,
          optionCode: `${batchPrefix}-OPT-KHI`,
          departureOffsetDays: 46,
        },
        {
          cityCode: "ISB" as const,
          batchCode: `${batchPrefix}-ISB-03`,
          slug: `${pkgSlug}-isb`,
          optionCode: `${batchPrefix}-OPT-ISB`,
          departureOffsetDays: 47,
        },
      ] as const

      for (const spec of batchSpecs) {
        const depDate = addPktDaysIso(spec.departureOffsetDays)
        const retDate = addPktDaysIso(spec.departureOffsetDays + 14)

        const [fgRow] = await db
          .insert(schema.umrahFlightGroups)
          .values({
            batchCode: spec.batchCode,
            supplierId: prereqs.supplierId,
            vendorExternalRef: `e2e-j26-fg-${spec.batchCode.toLowerCase()}`,
            packageMode: "with_flight",
            departureCityId: prereqs.cityIdsByCode[spec.cityCode],
            arrivalAirportCode: "JED",
            airlineId: prereqs.airlineId,
            airlineNameSnapshot: prereqs.airlineName,
            departureDate: depDate,
            returnDate: retDate,
            durationDays: 15,
            outboundFlightNo: "SV-739",
            outboundDepTime: "04:15",
            outboundArrTime: "08:10",
            returnFlightNo: "SV-738",
            returnDepTime: "21:30",
            returnArrTime: "04:05",
            returnArrivesNextDay: true,
            isDirect: true,
            stopsCount: 0,
            baggageLabel: "23-KG + 23-KG",
            inFlightMealIncluded: true,
            totalSeats: 30,
            bookedSeats: 0,
            status: "open",
            visibilityMode: "live",
          })
          .returning()
        expect(fgRow).toBeDefined()
        createdFlightGroupIds.push(fgRow!.id)

        const [optRow] = await db
          .insert(schema.umrahPackageOptions)
          .values({
            flightGroupId: fgRow!.id,
            slug: spec.slug,
            optionCode: spec.optionCode,
            title: pkgTitle,
            tier: "4_star",
            supplierId: prereqs.supplierId,
            vendorExternalRef: `e2e-j26-opt-${spec.batchCode.toLowerCase()}`,
            totalMakkahNights: 8,
            totalMadinahNights: 6,
            hotelMealPlan: "breakfast",
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: true,
            giftedInclusions: ["Medina Dates Gift Box"],
            sharingPkr: 0,
            quintPkr: 0,
            quadPkr: 425000,
            triplePkr: 465000,
            doublePkr: 520000,
            infantPkr: 72000,
            leadPricePkr: 425000,
            isLeadOption: true,
            isFeatured: true,
            isPublished: true,
            visibilityMode: "live",
          })
          .returning()
        expect(optRow).toBeDefined()
        createdPackageIds.push(optRow!.id)

        await db.insert(schema.umrahPackageStayLegs).values([
          {
            packageOptionId: optRow!.id,
            legOrder: 1,
            city: "makkah",
            hotelId: prereqs.makkahHotel.id,
            hotelNameSnapshot: prereqs.makkahHotel.name,
            starsSnapshot: prereqs.makkahHotel.starRating,
            distanceMetersSnapshot: prereqs.makkahHotel.distanceMeters,
            isShuttle: prereqs.makkahHotel.isShuttle,
            propertyGuarantee: "exact",
            nights: 8,
          },
          {
            packageOptionId: optRow!.id,
            legOrder: 2,
            city: "madinah",
            hotelId: prereqs.madinahHotel.id,
            hotelNameSnapshot: prereqs.madinahHotel.name,
            starsSnapshot: prereqs.madinahHotel.starRating,
            distanceMetersSnapshot: prereqs.madinahHotel.distanceMeters,
            isShuttle: prereqs.madinahHotel.isShuttle,
            propertyGuarantee: "exact",
            nights: 6,
          },
        ])

        if (spec.cityCode === "LHE") {
          savedDepartureDate = depDate
        }
        if (spec.cityCode === "KHI") {
          khiDepartureId = fgRow!.id
          khiPkgSlug = spec.slug
        }
      }

      await revalidatePackages(request)

      // Search & expand the seeded batch inside V2 `/admin/inventory`
      await adminPage.reload()
      await adminPage.locator("#inv-search").fill(batchPrefix)
      await adminPage.getByRole("button", { name: "Apply", exact: true }).click()
      await expect(
        adminPage.getByText(`${batchPrefix}-LHE-01`).first()
      ).toBeVisible({ timeout: 20_000 })
      await expect(
        adminPage.getByText(`${batchPrefix}-KHI-02`).first()
      ).toBeVisible()
      await expect(
        adminPage.getByText(`${batchPrefix}-ISB-03`).first()
      ).toBeVisible()

      await adminPage
        .getByRole("button", { name: `Expand batch ${batchPrefix}-LHE-01` })
        .click()
      await expect(adminPage.getByText(pkgTitle).first()).toBeVisible({
        timeout: 20_000,
      })
      await expect(adminPage.getByText(/PKR 425,000/i).first()).toBeVisible()
    } finally {
      await adminCtx.close()
    }

    // 3. Public `/umrah-packages` & `/umrah-packages/from-lahore` Flight & Hotel Matrix Explorer (`AC-5`, `AC-6`, `AC-10`)
    const pilgrimCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      viewport: { width: 1440, height: 900 },
    })
    const pilgrimPage = await pilgrimCtx.newPage()

    try {
      await pilgrimPage.goto("/umrah-packages")
      const hubDateChip = pilgrimPage
        .locator(`button[data-date-card="${savedDepartureDate}"]`)
        .first()
      await expect(hubDateChip).toBeVisible({ timeout: 20_000 })
      await hubDateChip.scrollIntoViewIfNeeded()
      await hubDateChip.click()

      const hubCard = pilgrimPage
        .locator("article", { hasText: /Lahore \(LHE\)/i })
        .filter({
          has: pilgrimPage.locator(`a[href="/umrah-packages/${pkgSlug}"]`),
        })
        .first()
      await expect(hubCard).toBeVisible({ timeout: 20_000 })
      await expect(hubCard).toContainText("PKR 425,000")
      await expect(hubCard).toContainText("per adult, 15 days (quad)")
      await expect(hubCard).toContainText("Infant PKR 72,000")
      await expect(hubCard).not.toContainText("PKR 0")

      // Live Room Occupancy Filter Pill (`Triple` updates collapsed card tariff, `Any` restores lowest positive tier)
      const triplePill = pilgrimPage.getByRole("button", { name: /^Triple$/i })
      await triplePill.click()
      await expect(triplePill).toHaveAttribute("aria-pressed", "true")
      await expect(hubCard).toContainText("PKR 465,000")
      await expect(hubCard).toContainText("per adult, 15 days (triple)")

      const anyRoomPill = pilgrimPage.getByRole("button", { name: /^Any$/i })
      await anyRoomPill.click()
      await expect(hubCard).toContainText("PKR 425,000")

      // Expand inline Hotel Combinations matrix -> displays On Request for 0-priced Sharing/Quint & live PKR tiers
      const viewOptionsBtn = hubCard.getByRole("button", {
        name: /View Hotel Options/i,
      })
      await viewOptionsBtn.click()
      await expect(
        hubCard.getByRole("button", { name: /Hide Hotel Options/i })
      ).toHaveAttribute("aria-expanded", "true")
      const expandedTable = hubCard.locator("table")
      await expect(expandedTable).toBeVisible({ timeout: 20_000 })
      await expect(expandedTable).toContainText("On Request")
      await expect(expandedTable).toContainText("PKR 425,000")
      await expect(expandedTable).toContainText("PKR 465,000")

      await assertZeroOverflowAndAxe(pilgrimPage)

      // City spoke `/umrah-packages/from-lahore` renders Lahore (LHE) departures in locked gateway mode
      await pilgrimPage.goto("/umrah-packages/from-lahore")
      await expect(
        pilgrimPage.getByRole("heading", {
          name: /Lahore \(LHE\) Departure Corridor Overview/i,
        })
      ).toBeVisible()
      await expect(
        pilgrimPage.getByText(/Lahore \(LHE\)/i).first()
      ).toBeVisible()

      const spokeDateChip = pilgrimPage
        .locator(`button[data-date-card="${savedDepartureDate}"]`)
        .first()
      await expect(spokeDateChip).toBeVisible({ timeout: 20_000 })
      await spokeDateChip.scrollIntoViewIfNeeded()
      await spokeDateChip.click()

      const lahoreCard = pilgrimPage
        .locator("article", { hasText: /Lahore \(LHE\)/i })
        .filter({
          has: pilgrimPage.locator(`a[href="/umrah-packages/${pkgSlug}"]`),
        })
        .first()
      await expect(lahoreCard).toBeVisible({ timeout: 20_000 })
      await expect(lahoreCard).toContainText("LHE")
      await assertZeroOverflowAndAxe(pilgrimPage)

      // Navigate into `/umrah-packages/[slug]` via card CTA (`Details`)
      await lahoreCard.getByRole("link", { name: /^Details$/i }).click()
      await pilgrimPage.waitForURL(
        new RegExp(`/umrah-packages/${escapeRegex(pkgSlug)}`),
        { timeout: 20_000 }
      )

      // 4. `/umrah-packages/[slug]` Showcase, Karachi `KHI-02` Batch Matrix & Booking Drawer (`AC-7`, `AC-8`)
      await expect(
        pilgrimPage.getByRole("heading", {
          level: 1,
          name: new RegExp(escapeRegex(pkgTitle), "i"),
        })
      ).toBeVisible()
      await expect(
        pilgrimPage.getByRole("heading", {
          name: /Available Hotel Combinations on This Departure/i,
        })
      ).toBeVisible()
      await expect(
        pilgrimPage.getByText(prereqs.makkahHotel.name).first()
      ).toBeVisible()
      await expect(
        pilgrimPage.getByText(prereqs.madinahHotel.name).first()
      ).toBeVisible()
      await expect(
        pilgrimPage.getByRole("heading", {
          name: /Included Services & Pilgrimage Notes/i,
        })
      ).toBeVisible()
      await expect(
        pilgrimPage.getByText("0 hotel beds and 0 vehicle seats").first()
      ).toBeVisible()
      await expect(
        pilgrimPage.getByText("Medina Dates Gift Box").first()
      ).toBeVisible()

      // Navigate to the Karachi `KHI-02` V2 package option slug and book inside `#reserve-seats`
      await pilgrimPage.goto(`/umrah-packages/${khiPkgSlug}`)
      const matrixSection = pilgrimPage.locator("#reserve-seats")
      await expect(matrixSection).toBeVisible()
      await expect(matrixSection).toContainText(`${batchPrefix}-KHI-02`, {
        timeout: 15_000,
      })

      // Open `<UmrahOptionBookingDrawer>` from the desktop hotel combination row `Book` button
      await matrixSection
        .locator("table")
        .getByRole("button", { name: /^Book$/i })
        .first()
        .click()

      const drawer = pilgrimPage.getByRole("dialog", {
        name: /Reserve Umrah Package/i,
      })
      await expect(drawer).toBeVisible({ timeout: 15_000 })

      // `0`-priced Sharing tier MUST stay disabled as "On Request"
      const sharingTierBtn = drawer.getByRole("button", {
        name: /^Sharing\b/i,
      })
      await expect(sharingTierBtn).toBeDisabled()
      await expect(sharingTierBtn).toContainText("On Request")

      // Spec 0066: Quad (4-bed) smart-initializes to 4 Adults -> 1 decrement on Adults + 1 increment each on Children & Infants gives 3 Adults + 1 Child + 1 Infant = 4 beds/seats + 1 infant
      await drawer.getByRole("button", { name: /Decrease Adults/i }).click()
      await drawer.getByRole("button", { name: /Increase Children/i }).click()
      await drawer.getByRole("button", { name: /Increase Infants/i }).click()

      // 4 * 425,000 (Quad) + 1 * 72,000 (Infant) = PKR 1,772,000
      await expect(drawer).toContainText("PKR 1,700,000")
      await expect(drawer).toContainText("PKR 72,000")
      await expect(drawer).toContainText("PKR 1,772,000")

      // Switch occupancy to Triple (465,000): 4 * 465,000 + 72,000 = PKR 1,932,000
      await drawer.getByRole("button", { name: /^Triple\b/i }).click()
      await expect(drawer).toContainText("PKR 1,860,000")
      await expect(drawer).toContainText("PKR 1,932,000")

      await assertZeroOverflowAndAxe(pilgrimPage)

      // Submit reservation inside `<UmrahOptionBookingDrawer>`
      await drawer.locator("#uopt-name").fill("J26 Sanctuary Family")
      await drawer.locator("#uopt-city").fill("Karachi")
      await drawer.locator("#uopt-phone").fill("0300 5557788")
      await expect(
        drawer.getByRole("checkbox", {
          name: /WhatsApp number is the same as phone/i,
        })
      ).toHaveAttribute("aria-checked", "true")
      await drawer.locator("#uopt-email").fill("j26-family@example.com")
      await drawer
        .locator("#uopt-notes")
        .fill("Adjacent family rooms and baby cot requested.")

      await drawer
        .getByRole("button", { name: /Confirm Reservation \(PKR 1,932,000\)/i })
        .click()

      const confirmedDrawer = pilgrimPage.getByRole("dialog", {
        name: /Booking Confirmed/i,
      })
      await expect(confirmedDrawer).toBeVisible({ timeout: 25_000 })
      await expect(confirmedDrawer).toContainText("PKR 1,932,000")

      const refMatch = (
        await confirmedDrawer
          .getByText(/ART-\d{8}-[A-Z0-9]+/)
          .first()
          .innerText()
      ).match(/ART-\d{8}-[A-Z0-9]+/)
      expect(refMatch?.[0]).toBeTruthy()
      const refCode = refMatch![0]!
      rateLimitKeysToClean.push(refCode)

      const { db } = getE2eDb()
      const savedApp = await db.query.applications.findFirst({
        where: eq(schema.applications.referenceNumber, refCode),
      })
      expect(savedApp).toBeDefined()
      createdApplicationIds.push(savedApp!.id)
      expect(savedApp?.source).toBe("group_booking")
      expect(savedApp?.flightGroupId).toBe(khiDepartureId)
      expect(savedApp?.adults).toBe(3)
      expect(savedApp?.children).toBe(1)
      expect(savedApp?.infants).toBe(1)
      expect(savedApp?.bedAndSeatCount).toBe(4)
      expect(savedApp?.totalPassportCount).toBe(5)
      expect(savedApp?.selectedRoomType).toBe("triple")
      expect(savedApp?.agreedTotalPkr).toBe(1_932_000)
    } finally {
      await pilgrimCtx.close()
    }
  })
})
