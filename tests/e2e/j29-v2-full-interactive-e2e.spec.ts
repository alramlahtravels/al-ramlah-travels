import { randomBytes } from "node:crypto"
import type { Page, Response } from "@playwright/test"
import { and, asc, eq, isNull } from "drizzle-orm"
import * as schema from "../../db/schema"
import { V2_SEED_BANK_REF, V2_SEED_SHARE_TOKEN_ACTIVE } from "../../db/seed-v2"
import { SUPERADMIN_AUTH_FILE } from "./global-setup"
import { clearAuthRateLimits, getE2eDb } from "./helpers/db"
import { E2E_APP_ORIGIN } from "./helpers/env"
import { expect, test } from "./helpers/fixture"

interface TelemetryBucket {
  consoleErrors: string[]
  pageErrors: string[]
  serverErrors: string[]
  detach: () => void
}

function attachPageTelemetry(page: Page): TelemetryBucket {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  const serverErrors: string[] = []

  const onConsole = (msg: { type(): string; text(): string }) => {
    if (msg.type() === "error") {
      const text = msg.text()
      if (
        /^Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed/i.test(
          text
        )
      ) {
        return
      }
      consoleErrors.push(text)
    }
  }
  const onPageError = (err: Error) => {
    pageErrors.push(err.message || String(err))
  }
  const onResponse = (res: Response) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`)
    }
  }

  page.on("console", onConsole)
  page.on("pageerror", onPageError)
  page.on("response", onResponse)

  return {
    consoleErrors,
    pageErrors,
    serverErrors,
    detach: () => {
      page.off("console", onConsole)
      page.off("pageerror", onPageError)
      page.off("response", onResponse)
    },
  }
}

function resetTelemetry(bucket: TelemetryBucket): void {
  bucket.consoleErrors.length = 0
  bucket.pageErrors.length = 0
  bucket.serverErrors.length = 0
}

function assertCleanTelemetry(bucket: TelemetryBucket, label: string): void {
  expect(
    bucket.serverErrors,
    `Expected 0 HTTP >= 500 responses on ${label}`
  ).toEqual([])
  expect(
    bucket.pageErrors,
    `Expected 0 uncaught pageerror events on ${label}`
  ).toEqual([])
  expect(
    bucket.consoleErrors,
    `Expected 0 console errors on ${label}`
  ).toEqual([])
}

async function waitForStableRender(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
  )
  await page.waitForTimeout(200)
}

async function selectBaseUiOption(
  page: Page,
  triggerSelector: string,
  optionMatcher: string | RegExp
): Promise<void> {
  const trigger = page.locator(triggerSelector)
  await expect(trigger).toBeVisible()
  await trigger.click()
  const option =
    typeof optionMatcher === "string"
      ? page.getByRole("option", { name: optionMatcher, exact: true })
      : page.getByRole("option", { name: optionMatcher }).first()
  await expect(option).toBeVisible()
  await option.click()
}

function makeUniqueRunId(): string {
  return `${Date.now()}-${randomBytes(3).toString("hex")}`
}

function makeUniquePakPhone(): string {
  const num = 10_000_000 + (randomBytes(4).readUInt32BE(0) % 89_000_000)
  return `+9230${num}`
}

test.describe("J29: V2 Full Interactive E2E (Public Storefront & All 5 Admin OS Workspaces)", () => {
  test.beforeEach(async () => {
    await clearAuthRateLimits()
  })

  test("Test 1 — Public V2 Interactive Flows (Land-Only Filters, Compare Family Math, Quote Portal, RT-08 Recovery & Smoke)", async ({
    browser,
  }) => {
    test.setTimeout(240_000)
    const runId = makeUniqueRunId()
    const { db } = getE2eDb()

    let tempQuoteId: string | null = null
    let tempFlightGroupId: string | null = null
    let tempOptionId: string | null = null

    const ctx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      viewport: { width: 1440, height: 900 },
    })
    const page = await ctx.newPage()
    const telemetry = attachPageTelemetry(page)

    try {
      // 1A. /umrah-packages/land-only filters + compare tray
      resetTelemetry(telemetry)
      const landRes = await page.goto("/umrah-packages/land-only")
      expect(landRes?.status(), "/umrah-packages/land-only HTTP status").toBe(
        200
      )
      await expect(
        page.getByRole("heading", { name: /Land-Only Umrah Packages/i })
      ).toBeVisible()
      const landCards = page.locator("article")
      const initialCardCount = await landCards.count()
      expect(initialCardCount).toBeGreaterThanOrEqual(2)

      // Search filter
      const searchInput = page.locator("#land-only-search")
      await searchInput.fill("Courtyard")
      await expect(
        page.getByText(/Land-Only 5-Star Courtyard 14-Night Umrah/i).first()
      ).toBeVisible()
      await expect(
        page.getByText(/Land-Only Economy 14-Night Umrah/i)
      ).toHaveCount(0)
      await page.getByRole("button", { name: "Reset Filters" }).click()
      await expect(landCards).toHaveCount(initialCardCount)

      // Tier Select filter (Economy)
      await selectBaseUiOption(page, "#land-only-tier", "Economy")
      await expect(
        page.getByText(/Land-Only Economy 14-Night Umrah/i).first()
      ).toBeVisible()
      await expect(
        page.getByText(/Land-Only 5-Star Courtyard 14-Night Umrah/i)
      ).toHaveCount(0)
      await page.getByRole("button", { name: "Reset Filters" }).click()
      await expect(landCards).toHaveCount(initialCardCount)

      // Meal plan Select filter (Breakfast)
      await selectBaseUiOption(page, "#land-only-meal", "Breakfast")
      await expect(
        page.getByText(/Land-Only 5-Star Courtyard 14-Night Umrah/i).first()
      ).toBeVisible()
      await expect(
        page.getByText(/Land-Only Economy 14-Night Umrah/i)
      ).toHaveCount(0)
      await page.getByRole("button", { name: "Reset Filters" }).click()
      await expect(landCards).toHaveCount(initialCardCount)

      // Makkah Access Select filter (Shuttle Service)
      await selectBaseUiOption(page, "#land-only-access", "Shuttle Service")
      await expect(
        page.getByText(/Land-Only Economy 14-Night Umrah/i).first()
      ).toBeVisible()
      await page.getByRole("button", { name: "Reset Filters" }).click()
      await expect(landCards).toHaveCount(initialCardCount)

      // Sort Select
      await selectBaseUiOption(page, "#land-only-sort", "Shortest Stay First")
      await expect(landCards).toHaveCount(initialCardCount)
      await page.getByRole("button", { name: "Reset Filters" }).click()

      // Compare Tray: select first 2 cards
      const compareButtons = page.getByRole("button", {
        name: "Compare",
        exact: true,
      })
      await compareButtons.nth(0).click()
      const tray = page.locator('aside[aria-label="Family package comparison tray"]')
      await expect(tray).toBeVisible()
      await expect(tray.getByText("1/3").first()).toBeVisible()

      await compareButtons.nth(0).click()
      await expect(
        tray.getByRole("link", { name: /Compare Family Total \(2\/3\)/i })
      ).toBeVisible()
      assertCleanTelemetry(telemetry, "/umrah-packages/land-only interactive")

      // 1B. Navigate from floating tray into /compare
      resetTelemetry(telemetry)
      await tray
        .getByRole("link", { name: /Compare Family Total \(2\/3\)/i })
        .click()
      await expect(page).toHaveURL(/\/compare(?:\?|$)/)
      await expect(
        page.getByRole("heading", { name: /Compare Umrah Packages for Your Family/i })
      ).toBeVisible()

      const matrixTable = page.locator("table").first()
      await expect(matrixTable).toBeVisible()
      await expect(matrixTable.locator("thead th")).toHaveCount(3) // Row header + 2 packages

      const firstTotalCell = matrixTable
        .locator("tbody tr")
        .first()
        .locator("td")
        .first()
        .locator(".tabular-nums")
        .first()
      await expect(firstTotalCell).toBeVisible()
      const initialTotalText = (await firstTotalCell.innerText()).trim()
      expect(initialTotalText).toMatch(/PKR/i)

      // Increase Adults, Children w/ Bed, and Infants -> verify live PKR math & headcount chip
      await page.getByRole("button", { name: "Increase Adults" }).click()
      await expect
        .poll(async () => (await firstTotalCell.innerText()).trim())
        .not.toBe(initialTotalText)

      await page
        .getByRole("button", { name: "Increase Children w/ Bed" })
        .click()
      await page.getByRole("button", { name: "Increase Infants" }).click()
      await expect(page.getByText(/5\s*Pilgrims/i)).toBeVisible()

      // Price breakdown collapsible toggle
      await matrixTable
        .getByRole("button", { name: "Show Price Breakdown" })
        .first()
        .click()
      await expect(
        matrixTable.getByRole("button", { name: "Hide Price Breakdown" }).first()
      ).toBeVisible()

      // WhatsApp CTA hrefs
      const familyShareHref = await page
        .locator('a[data-wa-surface="compare_family_share"]')
        .getAttribute("href")
      expect(familyShareHref ?? "").toContain("https://wa.me/")
      const agencyWaHref = await page
        .locator('a[data-wa-surface="compare_agency_inquiry"]')
        .getAttribute("href")
      expect(agencyWaHref ?? "").toContain("https://wa.me/")

      // Remove 1 finalist -> verify table column drops to 1 finalist (2 thead th)
      await matrixTable
        .getByRole("button", { name: "Remove", exact: true })
        .first()
        .click()
      await expect(matrixTable.locator("thead th")).toHaveCount(2)
      assertCleanTelemetry(telemetry, "/compare interactive")

      // 1C. /quote/[token] — read seeded active quote, mutate isolated cloned quote
      resetTelemetry(telemetry)
      const seededQuoteRes = await page.goto(
        `/quote/${V2_SEED_SHARE_TOKEN_ACTIVE}`
      )
      expect(seededQuoteRes?.status()).toBe(200)
      await expect(
        page.getByText(/Option A — Economy 15-Day Saudia Direct/i).first()
      ).toBeVisible()
      await expect(
        page.getByText(/Option B — 5-Star Deluxe 3-Leg Flash Deal/i).first()
      ).toBeVisible()
      assertCleanTelemetry(telemetry, `/quote/${V2_SEED_SHARE_TOKEN_ACTIVE}`)

      // Clone a throwaway quote so seeded ART-QT-SEED-001 stays pristine
      const seedQuote = await db.query.customerQuotes.findFirst({
        where: eq(schema.customerQuotes.quoteCode, "ART-QT-SEED-001"),
      })
      expect(seedQuote, "Expected seeded quote ART-QT-SEED-001").toBeTruthy()
      const seedQuoteOptions = await db
        .select()
        .from(schema.customerQuoteOptions)
        .where(eq(schema.customerQuoteOptions.quoteId, seedQuote!.id))
        .orderBy(asc(schema.customerQuoteOptions.optionOrder))
      expect(seedQuoteOptions.length).toBeGreaterThanOrEqual(2)

      const tempShareToken = randomBytes(24).toString("hex")
      const [insertedQuote] = await db
        .insert(schema.customerQuotes)
        .values({
          quoteCode: `ART-QT-J29-${runId.slice(-8)}`,
          customerId: seedQuote!.customerId,
          title: `E2E J29 Isolated Quote ${runId}`,
          status: "sent",
          publicShareToken: tempShareToken,
          adults: seedQuote!.adults,
          children: seedQuote!.children,
          childrenWithoutBed: seedQuote!.childrenWithoutBed,
          infants: seedQuote!.infants,
          validUntil: new Date(Date.now() + 48 * 3_600_000),
          customerNotes: "Isolated quote for J29 E2E interactive verification.",
        })
        .returning({ id: schema.customerQuotes.id })
      tempQuoteId = insertedQuote!.id

      for (const opt of seedQuoteOptions) {
        await db.insert(schema.customerQuoteOptions).values({
          quoteId: tempQuoteId,
          optionOrder: opt.optionOrder,
          label: opt.label,
          sourceKind: opt.sourceKind,
          sourcePackageOptionId: opt.sourcePackageOptionId,
          primaryRoomTier: opt.primaryRoomTier,
          roomMixJson: opt.roomMixJson,
          immutableSnapshotJson: opt.immutableSnapshotJson,
          totalRetailPkr: opt.totalRetailPkr,
          totalNetCostPkr: opt.totalNetCostPkr,
          marginPkr: opt.marginPkr,
          minAllowedRetailPkr: opt.minAllowedRetailPkr,
          belowMinMargin: opt.belowMinMargin,
          isRecommended: opt.isRecommended,
          isSelectedByCustomer: false,
        })
      }

      resetTelemetry(telemetry)
      const tempQuoteRes = await page.goto(`/quote/${tempShareToken}`)
      expect(tempQuoteRes?.status()).toBe(200)
      await page
        .getByRole("button", { name: "Select This Option" })
        .first()
        .click()
      await expect(page.getByText(/Option Selected:/i).first()).toBeVisible()
      const confirmWaHref = await page
        .locator('a[data-wa-surface="quote-confirm-whatsapp"]')
        .getAttribute("href")
      expect(confirmWaHref ?? "").toContain("https://wa.me/")
      await expect(
        page.getByRole("button", { name: /Selected Option/i }).first()
      ).toBeVisible()

      await page
        .locator("#quote-revision-note")
        .fill("Please price Option A with breakfast and late checkout.")
      await page
        .getByRole("button", { name: "Send Revision Request" })
        .click()
      await expect(
        page.getByText(/Revision request received/i).first()
      ).toBeVisible()
      assertCleanTelemetry(telemetry, `/quote/${tempShareToken} interactive`)

      // 1D. RT-08 Expired Package Soft-404 Recovery
      const [firstSupplier] = await db
        .select({ id: schema.suppliers.id })
        .from(schema.suppliers)
        .limit(1)
      expect(firstSupplier, "Expected at least 1 supplier row").toBeTruthy()

      const expiredSlug = `e2e-j29-expired-${runId}`.toLowerCase()
      const [insertedFg] = await db
        .insert(schema.umrahFlightGroups)
        .values({
          batchCode: `ART-J29-EXP-${runId.slice(-6)}`,
          supplierId: firstSupplier!.id,
          vendorExternalRef: `e2e-j29-exp-fg-${runId}`,
          packageMode: "with_flight",
          departureDate: "2020-01-10",
          returnDate: "2020-01-24",
          durationDays: 15,
          totalSeats: 10,
          bookedSeats: 10,
          status: "sold_out",
          visibilityMode: "live",
        })
        .returning({ id: schema.umrahFlightGroups.id })
      tempFlightGroupId = insertedFg!.id

      const [insertedOpt] = await db
        .insert(schema.umrahPackageOptions)
        .values({
          flightGroupId: tempFlightGroupId,
          slug: expiredSlug,
          optionCode: `ART-OPT-EXP-${runId.slice(-6)}`,
          title: `Expired Umrah Batch ${runId}`,
          tier: "economy",
          supplierId: firstSupplier!.id,
          vendorExternalRef: `e2e-j29-exp-opt-${runId}`,
          totalMakkahNights: 7,
          totalMadinahNights: 7,
          hotelMealPlan: "room_only",
          includesVisa: true,
          includesTransport: true,
          includesZiyarat: false,
          isPublished: true,
          visibilityMode: "live",
          seoIndexable: false,
        })
        .returning({ id: schema.umrahPackageOptions.id })
      tempOptionId = insertedOpt!.id

      resetTelemetry(telemetry)
      const expiredRes = await page.goto(`/umrah-packages/${expiredSlug}`)
      expect(
        expiredRes?.status(),
        "RT-08 expired slug must soft-recover with HTTP 200"
      ).toBe(200)
      await expect(
        page.getByRole("heading", {
          name: /This Flight Date Has Departed|This Departure Is Sold Out/i,
        })
      ).toBeVisible()
      await expect(
        page.getByRole("heading", {
          name: /Next Available Dates on Similar Flights & Hotels/i,
        })
      ).toBeVisible()
      assertCleanTelemetry(telemetry, `/umrah-packages/${expiredSlug} RT-08`)

      // 1E. Public Route Smoke Click-Through
      const smokeRoutes = [
        "/hotels/makkah",
        "/umrah-visa",
        "/hajj-2027",
        "/guides",
        "/contact",
      ] as const
      for (const route of smokeRoutes) {
        resetTelemetry(telemetry)
        const res = await page.goto(route)
        expect(res?.status(), `Expected HTTP 200 on ${route}`).toBe(200)
        await expect(page.locator("h1").first()).toBeVisible()
        await waitForStableRender(page)
        assertCleanTelemetry(telemetry, route)
      }
    } finally {
      if (tempOptionId) {
        await db
          .delete(schema.umrahPackageOptions)
          .where(eq(schema.umrahPackageOptions.id, tempOptionId))
          .catch(() => undefined)
      }
      if (tempFlightGroupId) {
        await db
          .delete(schema.umrahFlightGroups)
          .where(eq(schema.umrahFlightGroups.id, tempFlightGroupId))
          .catch(() => undefined)
      }
      if (tempQuoteId) {
        await db
          .delete(schema.customerQuotes)
          .where(eq(schema.customerQuotes.id, tempQuoteId))
          .catch(() => undefined)
      }
      telemetry.detach()
      await ctx.close()
    }
  })

  test("Test 2 — Admin OS Part A Interactive Actions (Command Radar, Customers CRM, Quotes, Live GDS & Payables)", async ({
    browser,
  }) => {
    test.setTimeout(300_000)
    const runId = makeUniqueRunId()
    const { db } = getE2eDb()

    let alertRestoreTarget: {
      id: string
      acknowledgedAt: Date | null
      customersNotifiedAt: Date | null
    } | null = null
    let createdCustomerId: string | null = null
    let createdQuoteTitle: string | null = null
    let createdPaymentTrn: string | null = null

    const ctx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
      viewport: { width: 1440, height: 900 },
    })
    const page = await ctx.newPage()
    const telemetry = attachPageTelemetry(page)

    try {
      // 2A. /admin Command Radar + PKT Range Toggle
      resetTelemetry(telemetry)
      const adminRes = await page.goto("/admin")
      expect(adminRes?.status()).toBe(200)
      await expect(page.getByText(/Command Radar/i).first()).toBeVisible()

      await page.getByRole("button", { name: "7D", exact: true }).click()
      await expect(page).toHaveURL(/range=7d/)
      await page.getByRole("button", { name: "30D", exact: true }).click()
      await expect(page).toHaveURL(/range=30d/)
      await page.getByRole("button", { name: "All Time", exact: true }).click()
      await expect(page).toHaveURL(/range=all/)

      // Verify Command Radar summary strip labels
      await expect(page.getByText("Schedule Alerts").first()).toBeVisible()
      await expect(page.getByText("Expiring Holds").first()).toBeVisible()

      // Acknowledge an unacknowledged alert if present, restoring state afterward
      const [unackAlert] = await db
        .select({
          id: schema.flightScheduleAlerts.id,
          acknowledgedAt: schema.flightScheduleAlerts.acknowledgedAt,
          customersNotifiedAt: schema.flightScheduleAlerts.customersNotifiedAt,
        })
        .from(schema.flightScheduleAlerts)
        .where(isNull(schema.flightScheduleAlerts.acknowledgedAt))
        .limit(1)

      if (unackAlert) {
        alertRestoreTarget = unackAlert
        const ackBtn = page
          .getByRole("button", { name: "Acknowledge", exact: true })
          .first()
        if ((await ackBtn.count()) > 0 && (await ackBtn.isVisible())) {
          await ackBtn.click()
          await expect(
            page.getByText(/Schedule alert acknowledged/i).first()
          ).toBeVisible()
        }
      }
      assertCleanTelemetry(telemetry, "/admin Command Radar interactive")

      // 2B. /admin/desk/customers CRUD + Search
      resetTelemetry(telemetry)
      const custRes = await page.goto("/admin/desk/customers")
      expect(custRes?.status()).toBe(200)
      const custSearch = page.getByLabel("Search customers")
      await custSearch.fill("Salman Qureshi")
      await expect(
        page.getByText(/Barrister Salman Qureshi/i).first()
      ).toBeVisible()
      await expect(page.getByText(/Dr\. Ayesha Mahmood/i)).toHaveCount(0)
      await custSearch.fill("")

      const testCustomerName = `E2E-J29-${runId.slice(-6)} Pilgrim`
      const testCustomerPhone = makeUniquePakPhone()

      await page.getByRole("button", { name: "New Customer" }).click()
      const dialog = page.getByRole("dialog")
      await expect(
        dialog.getByRole("heading", { name: "New Customer Profile" })
      ).toBeVisible()
      await dialog.locator("#crm-full-name").fill(testCustomerName)
      await selectBaseUiOption(page, "#crm-customer-type", "Family")
      await dialog.locator("#crm-phone").fill(testCustomerPhone)
      await dialog.locator("#crm-city").fill("Lahore")
      await dialog.locator("#crm-notes").fill(`Initial J29 note ${runId}`)
      await dialog.getByRole("button", { name: "Create Customer" }).click()
      await expect(
        page.getByText(new RegExp(`Created customer ${testCustomerName}`))
      ).toBeVisible()

      const [insertedCustomer] = await db
        .select({ id: schema.customers.id })
        .from(schema.customers)
        .where(eq(schema.customers.phoneE164, testCustomerPhone))
        .limit(1)
      createdCustomerId = insertedCustomer?.id ?? null
      expect(createdCustomerId).toBeTruthy()

      await custSearch.fill(testCustomerName)
      const testCustRow = page.locator("tbody tr", {
        hasText: testCustomerName,
      })
      await expect(testCustRow).toHaveCount(1)
      await testCustRow.getByRole("button", { name: "Edit" }).click()
      await expect(
        dialog.getByRole("heading", { name: "Edit Customer Profile" })
      ).toBeVisible()
      await dialog.locator("#crm-notes").fill(`Updated J29 note ${runId}`)
      await dialog.getByRole("button", { name: "Save Changes" }).click()
      await expect(
        page.getByText(new RegExp(`Updated customer ${testCustomerName}`))
      ).toBeVisible()
      assertCleanTelemetry(telemetry, "/admin/desk/customers interactive")

      // 2C. /admin/desk/quotes — Create Quote, Add Package Option, D-10 Resolve & Send
      resetTelemetry(telemetry)
      const quotesRes = await page.goto("/admin/desk/quotes")
      expect(quotesRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: "Multi-Option Quote Builder" })
      ).toBeVisible()
      await waitForStableRender(page)
      const newQuoteDialog = page.getByRole("dialog")
      await expect(async () => {
        if ((await newQuoteDialog.count()) === 0) {
          await page.getByRole("button", { name: "New Quote" }).click()
        }
        await expect(
          newQuoteDialog.getByRole("heading", { name: /New.*Quote/i })
        ).toBeVisible({ timeout: 3_000 })
      }).toPass({ timeout: 15_000 })
      await selectBaseUiOption(page, "#nq-customer", /Barrister Salman Qureshi/i)
      createdQuoteTitle = `E2E-J29-${runId.slice(-6)} Multi-Option Quote`
      await newQuoteDialog.locator("#nq-title").fill(createdQuoteTitle)
      await newQuoteDialog.getByRole("button", { name: "Create Quote" }).click()
      await expect(page.getByText(/Created draft quote/i).first()).toBeVisible()

      await page.getByRole("button", { name: "Add Package Option" }).click()
      await expect(page.getByText("Option A").first()).toBeVisible()

      await page.getByRole("tab", { name: /Hotels-Only \/ Custom/i }).click()
      await page.getByRole("button", { name: "Resolve Best D-10 Rate" }).click()
      await expect(
        page.getByText(/Suggested Retail|Missing Rate Cards/i).first()
      ).toBeVisible()

      await page.getByRole("button", { name: "Send Quote" }).click()
      await expect(
        page.getByText(/Quote marked as sent\./i).first()
      ).toBeVisible()
      await expect(page.getByText(/Share path: \/quote\//i).first()).toBeVisible()
      assertCleanTelemetry(telemetry, "/admin/desk/quotes interactive")

      // 2D. /admin/desk/live-gds — Client-Safe Mode & Graceful Search
      resetTelemetry(telemetry)
      const gdsRes = await page.goto("/admin/desk/live-gds")
      expect(gdsRes?.status()).toBe(200)
      await page.locator("#gds-origin").fill("LHE")
      await page.locator("#gds-dest").fill("JED")

      const kptSwitch = page.getByRole("switch", {
        name: /Include KPT 2FA backup/i,
      })
      const clientSafeSwitch = page.getByRole("switch", {
        name: /Client-Safe Mode/i,
      })
      await expect(kptSwitch).toBeVisible()
      const hasSavedRows =
        (await page.getByRole("columnheader", { name: "Net payable" }).count()) >
        0

      // Toggle Client-Safe Mode ON
      await clientSafeSwitch.click()
      await expect(page.getByText("Masking wholesale").first()).toBeVisible()
      await expect(kptSwitch).toHaveCount(0)
      if (hasSavedRows) {
        await expect(
          page.getByRole("columnheader", { name: "Net payable" })
        ).toHaveCount(0)
        await expect(
          page.getByRole("columnheader", { name: "Margin" })
        ).toHaveCount(0)
      }

      // Toggle Client-Safe Mode OFF
      await clientSafeSwitch.click()
      await expect(kptSwitch).toBeVisible()
      if (hasSavedRows) {
        await expect(
          page.getByRole("columnheader", { name: "Net payable" })
        ).toBeVisible()
      }

      // Submit search (mocked/offline MCP must fail gracefully without HTTP 500 or uncaught JS exceptions)
      await page.getByRole("button", { name: "Search Live Fares" }).click()
      await expect(
        page
          .getByText(
            /Live Fare Results|No live fares matched this search|Search error/i
          )
          .first()
      ).toBeVisible({ timeout: 45_000 })
      assertCleanTelemetry(telemetry, "/admin/desk/live-gds interactive")

      // 2E. /admin/desk/payables — Duplicate TRN Rejection + Valid Record & Persistence
      resetTelemetry(telemetry)
      const payRes = await page.goto("/admin/desk/payables")
      expect(payRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: "Supplier Payables Ledger" })
      ).toBeVisible()

      const existingSeedTrn = await db.query.supplierPayments.findFirst({
        where: eq(schema.supplierPayments.bankReference, V2_SEED_BANK_REF),
        columns: { id: true, bankReference: true },
      })
      const uniqueValidTrn = `IBFT-J29-${runId.slice(-8)}`.toUpperCase()
      createdPaymentTrn = uniqueValidTrn

      await page.getByRole("button", { name: "Record Lump-Sum Payment" }).click()
      const payDialog = page.getByRole("dialog")
      await expect(
        payDialog.getByRole("heading", {
          name: "Record Lump-Sum Supplier Payment",
        })
      ).toBeVisible()
      await selectBaseUiOption(page, "#sp-supplier", /SAER\.PK/i)
      await payDialog.locator("#sp-amount").fill("10000")

      if (existingSeedTrn) {
        await payDialog.locator("#sp-bank-ref").fill(V2_SEED_BANK_REF)
        await payDialog.getByRole("button", { name: "Record Payment" }).click()
        await expect(
          payDialog.getByText(/Duplicate Bank TRN Detected/i).first()
        ).toBeVisible()
        await payDialog.locator("#sp-bank-ref").fill(uniqueValidTrn)
        await payDialog.getByRole("button", { name: "Record Payment" }).click()
        await expect(
          page.getByText(/Recorded PKR 10,000/i).first()
        ).toBeVisible()
      } else {
        await payDialog.locator("#sp-bank-ref").fill(uniqueValidTrn)
        await payDialog.getByRole("button", { name: "Record Payment" }).click()
        await expect(
          page.getByText(/Recorded PKR 10,000/i).first()
        ).toBeVisible()

        // Test duplicate rejection against the payment we just recorded
        await page
          .getByRole("button", { name: "Record Lump-Sum Payment" })
          .click()
        await selectBaseUiOption(page, "#sp-supplier", /SAER\.PK/i)
        await payDialog.locator("#sp-amount").fill("10000")
        await payDialog.locator("#sp-bank-ref").fill(uniqueValidTrn)
        await payDialog.getByRole("button", { name: "Record Payment" }).click()
        await expect(
          payDialog.getByText(/Duplicate Bank TRN Detected/i).first()
        ).toBeVisible()
        await payDialog.getByRole("button", { name: "Cancel" }).click()
      }

      // Reload & confirm persistence
      await page.reload()
      await expect(page.getByText(uniqueValidTrn).first()).toBeVisible()
      assertCleanTelemetry(telemetry, "/admin/desk/payables interactive")
    } finally {
      if (createdQuoteTitle) {
        await db
          .delete(schema.customerQuotes)
          .where(eq(schema.customerQuotes.title, createdQuoteTitle))
          .catch(() => undefined)
      }
      if (createdCustomerId) {
        await db
          .delete(schema.customers)
          .where(eq(schema.customers.id, createdCustomerId))
          .catch(() => undefined)
      }
      if (createdPaymentTrn) {
        await db
          .delete(schema.supplierPayments)
          .where(eq(schema.supplierPayments.bankReference, createdPaymentTrn))
          .catch(() => undefined)
      }
      if (alertRestoreTarget) {
        await db
          .update(schema.flightScheduleAlerts)
          .set({
            acknowledgedAt: alertRestoreTarget.acknowledgedAt,
            customersNotifiedAt: alertRestoreTarget.customersNotifiedAt,
          })
          .where(eq(schema.flightScheduleAlerts.id, alertRestoreTarget.id))
          .catch(() => undefined)
      }
      telemetry.detach()
      await ctx.close()
    }
  })

  test("Test 3 — Admin OS Part B Interactive Actions (Inventory & D-10 Rate Cards, 3-Template Studio & 12-Daemon Sync)", async ({
    browser,
  }) => {
    test.setTimeout(300_000)
    const { db } = getE2eDb()
    const [initialSyncSettings] = await db
      .select({ globalEnabled: schema.vendorSyncSettings.globalEnabled })
      .from(schema.vendorSyncSettings)
      .where(eq(schema.vendorSyncSettings.id, "default"))
      .limit(1)
    const originalGlobalEnabled = initialSyncSettings?.globalEnabled ?? false

    const ctx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
      viewport: { width: 1440, height: 900 },
    })
    const page = await ctx.newPage()
    const telemetry = attachPageTelemetry(page)

    const studioRenderStatuses: number[] = []
    const onStudioResponse = (res: Response) => {
      if (
        res.url().includes("/api/admin/studio/render") &&
        res.request().method() === "POST"
      ) {
        studioRenderStatuses.push(res.status())
      }
    }
    page.on("response", onStudioResponse)

    try {
      // 3A. /admin/inventory — All 3 Workspace Tabs, Filters, Lazy Expand & Dialogs
      resetTelemetry(telemetry)
      const invRes = await page.goto("/admin/inventory")
      expect(invRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", {
          name: /Grouped Inventory and D-10 Rate Cards/i,
        })
      ).toBeVisible()

      // Search & expand flight batch
      await page.locator("#inv-search").fill("ART-V2-FG-LHE-01")
      await page.getByRole("button", { name: "Apply", exact: true }).click()
      await expect(page.getByText("ART-V2-FG-LHE-01").first()).toBeVisible()

      const expandBtn = page.getByRole("button", {
        name: "Expand batch ART-V2-FG-LHE-01",
      })
      await expandBtn.click()
      await expect(
        page.getByText(/ART-OPT-ECO-01|Economy 15-Day Saudia Direct/i).first()
      ).toBeVisible()

      // Non-destructive Edit Prices dialog check
      await page
        .getByRole("button", { name: "Edit Prices" })
        .first()
        .click()
      const priceDialog = page.getByRole("dialog")
      await expect(
        priceDialog.getByRole("heading", { name: "Edit Retail Tier Prices" })
      ).toBeVisible()
      await expect(priceDialog.locator("#price-quadPkr")).toBeVisible()
      await priceDialog.getByRole("button", { name: "Cancel" }).click()

      // Reset & test Land Only mode filter
      await page.getByRole("button", { name: "Reset", exact: true }).click()
      await selectBaseUiOption(page, "#inv-mode-filter", "Land Only")
      await expect(page.getByText("ART-V2-FG-LAND-03").first()).toBeVisible()
      await selectBaseUiOption(page, "#inv-mode-filter", "All Modes")

      // Tab 2: Group Tickets
      await page.getByRole("tab", { name: /Group Tickets/i }).click()
      await page.getByRole("button", { name: "Umrah", exact: true }).click()
      await page.getByRole("button", { name: "All", exact: true }).click()
      await page.getByLabel("Filter group tickets").fill("JED")
      await page.getByLabel("Filter group tickets").fill("")

      // Tab 3: D-10 Rate Cards + sub-filters + Add dialogs
      await page.getByRole("tab", { name: /D-10 Rate Cards/i }).click()
      await page.getByRole("button", { name: /^Hotels\b/i }).click()
      await expect(page.getByText("Hotel Rate Cards").first()).toBeVisible()
      await page.getByRole("button", { name: /^Visas\b/i }).click()
      await expect(page.getByText("Visa Rate Cards").first()).toBeVisible()
      await page.getByRole("button", { name: /^Transport\b/i }).click()
      await expect(page.getByText("Transport Rate Cards").first()).toBeVisible()
      await page.getByRole("button", { name: /Quarantined Only/i }).click()
      await page.getByRole("button", { name: /^Hotels\b/i }).click()

      await page.getByRole("button", { name: "Add Hotel Rate" }).click()
      await expect(page.locator("#hrc-ref")).toBeVisible()
      await page.getByRole("button", { name: "Cancel" }).click()

      await page.getByRole("button", { name: "Add Visa Rate" }).click()
      await expect(page.locator("#vrc-ref")).toBeVisible()
      await page.getByRole("button", { name: "Cancel" }).click()

      await page.getByRole("button", { name: "Add Transport Rate" }).click()
      await expect(page.locator("#trc-ref")).toBeVisible()
      await page.getByRole("button", { name: "Cancel" }).click()
      assertCleanTelemetry(telemetry, "/admin/inventory interactive")

      // 3B. /admin/inventory/studio — All 3 Templates + Real Render HTTP 200
      resetTelemetry(telemetry)
      studioRenderStatuses.length = 0
      const studioRes = await page.goto("/admin/inventory/studio")
      expect(studioRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: /Poster & Quotation PDF Studio/i })
      ).toBeVisible()

      const previewIframe = page.locator(
        'iframe[title="Live Studio Document Preview"]'
      )
      await expect(previewIframe).toBeVisible({ timeout: 30_000 })
      await expect
        .poll(() => studioRenderStatuses.length, { timeout: 30_000 })
        .toBeGreaterThanOrEqual(1)

      // Toggle aspect ratio & KPT room column chip
      await page.getByRole("button", { name: /1080×1350/i }).click()
      await page.getByRole("button", { name: "Quint", exact: true }).click()
      const afterToggleCount = studioRenderStatuses.length

      // Switch to Multi-Package Sheet
      await page
        .getByRole("tab", { name: /Multi-Package Sheet/i })
        .click()
      await expect
        .poll(() => studioRenderStatuses.length, { timeout: 30_000 })
        .toBeGreaterThan(afterToggleCount)
      await expect(previewIframe).toBeVisible({ timeout: 30_000 })
      const afterSheetCount = studioRenderStatuses.length

      // Switch to Luxury A4 Quotation PDF
      await page
        .getByRole("tab", { name: /Luxury A4 Quotation PDF/i })
        .click()
      await expect
        .poll(() => studioRenderStatuses.length, { timeout: 30_000 })
        .toBeGreaterThan(afterSheetCount)
      await expect(previewIframe).toBeVisible({ timeout: 30_000 })

      expect(studioRenderStatuses.length).toBeGreaterThanOrEqual(3)
      for (const status of studioRenderStatuses) {
        expect(status, "Every Studio preview render must return HTTP 200").toBe(
          200
        )
      }

      // Direct PNG render smoke assertion (real PNG magic bytes)
      const [pubOpt] = await db
        .select({ id: schema.umrahPackageOptions.id })
        .from(schema.umrahPackageOptions)
        .where(
          and(
            eq(schema.umrahPackageOptions.isPublished, true),
            isNull(schema.umrahPackageOptions.archivedAt)
          )
        )
        .limit(1)
      expect(pubOpt?.id).toBeTruthy()
      const pngRes = await ctx.request.post("/api/admin/studio/render", {
        headers: {
          Origin: E2E_APP_ORIGIN,
          "Content-Type": "application/json",
        },
        data: {
          templateKind: "single_spotlight_4k",
          aspectRatio: "1080x1520",
          optionIds: [pubOpt!.id],
          format: "png",
          scale: 1,
        },
      })
      expect(pngRes.status()).toBe(200)
      expect(pngRes.headers()["content-type"] ?? "").toContain("image/png")
      const pngBytes = await pngRes.body()
      expect(pngBytes[0]).toBe(0x89)
      expect(pngBytes[1]).toBe(0x50)
      expect(pngBytes[2]).toBe(0x4e)
      expect(pngBytes[3]).toBe(0x47)
      assertCleanTelemetry(telemetry, "/admin/inventory/studio interactive")

      // 3C. /admin/sync — 12 Daemon Cards, Policy Modal & Safe Pause Toggle Restore
      resetTelemetry(telemetry)
      const syncRes = await page.goto("/admin/sync")
      expect(syncRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: "12-Daemon Sync Control Plane" })
      ).toBeVisible()

      const expectedPorts = [
        ":8788",
        ":8789",
        ":8790",
        ":8791",
        ":8792",
        ":8793",
        ":8794",
        ":8795",
        ":8796",
        ":8797",
        ":8798",
        ":8799",
      ] as const
      const syncBody = await page.evaluate(() => document.body.innerText)
      for (const port of expectedPorts) {
        expect(syncBody, `Expected daemon port ${port} on /admin/sync`).toContain(
          port
        )
      }

      await expect(
        page.getByText("Quarantined Sync Items Review Queue")
      ).toBeVisible()

      // Non-destructive Configure Policy dialog
      await page
        .getByRole("button", { name: "Configure Policy" })
        .first()
        .click()
      const policyDialog = page.getByRole("dialog")
      await expect(policyDialog.locator("#pol-max-hr")).toBeVisible()
      await policyDialog.getByRole("button", { name: "Cancel" }).click()

      // Toggle global sync switch ON -> save -> restore OFF (paused safe default) -> save
      const globalSwitch = page.getByRole("switch", {
        name: /Global Sync Switch/i,
      })
      await expect(globalSwitch).toBeVisible()
      await globalSwitch.click()
      await page
        .getByRole("button", { name: "Save Global Settings" })
        .click()
      await expect(
        page
          .getByText(
            /Global scheduled drip sync enabled\.|Global sync paused \(safe default\)\./i
          )
          .first()
      ).toBeVisible()

      await globalSwitch.click()
      await page
        .getByRole("button", { name: "Save Global Settings" })
        .click()
      await expect(
        page.getByText(/Global sync paused \(safe default\)\./i).first()
      ).toBeVisible()
      assertCleanTelemetry(telemetry, "/admin/sync interactive")
    } finally {
      page.off("response", onStudioResponse)
      await db
        .update(schema.vendorSyncSettings)
        .set({ globalEnabled: originalGlobalEnabled })
        .where(eq(schema.vendorSyncSettings.id, "default"))
        .catch(() => undefined)
      telemetry.detach()
      await ctx.close()
    }
  })

  test("Test 4 — Retired V1 Redirects, Cmd+K Global Search Palette, /admin/catalog & /admin/settings Tabs", async ({
    browser,
  }) => {
    test.setTimeout(360_000)
    const ctx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
      viewport: { width: 1440, height: 900 },
    })
    const page = await ctx.newPage()
    const telemetry = attachPageTelemetry(page)

    try {
      // 4A. Retired V1 Route Redirects
      const redirectCases: ReadonlyArray<{
        from: string
        expectedPath: string
        expectedTab?: string
      }> = [
        { from: "/admin/studio", expectedPath: "/admin/inventory" },
        { from: "/admin/studio?tab=sync", expectedPath: "/admin/sync" },
        { from: "/admin/groups", expectedPath: "/admin/inventory" },
        {
          from: "/admin/visa",
          expectedPath: "/admin/inventory",
          expectedTab: "rates",
        },
        {
          from: "/admin/transport",
          expectedPath: "/admin/inventory",
          expectedTab: "rates",
        },
      ]

      for (const tc of redirectCases) {
        resetTelemetry(telemetry)
        await page.goto(tc.from)
        await expect(page).toHaveURL(
          (url) => {
            if (url.pathname !== tc.expectedPath) return false
            if (tc.expectedTab) {
              return url.searchParams.get("tab") === tc.expectedTab
            }
            return true
          },
          { timeout: 15_000 }
        )
        await waitForStableRender(page)
        assertCleanTelemetry(telemetry, `redirect ${tc.from}`)
      }

      // 4B. Cmd+K Global Search Palette
      resetTelemetry(telemetry)
      await page.goto("/admin")
      await waitForStableRender(page)

      await page.getByRole("button", { name: /Search/i }).first().click()
      const cmdDialog = page.getByRole("dialog", {
        name: "Inventory & Rate Lookup",
      })
      await expect(cmdDialog).toBeVisible()
      const cmdInput = cmdDialog.locator("input").first()
      await cmdInput.fill("ART-V2-FG-LHE-01")
      await expect(
        cmdDialog.getByText(/ART-V2-FG-LHE-01|ART-OPT-ECO-01|Saudia/i).first()
      ).toBeVisible({ timeout: 15_000 })
      await expect(cmdDialog.getByText("Quick Hub Navigation")).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(cmdDialog).toHaveCount(0)
      assertCleanTelemetry(telemetry, "Cmd+K Global Search Palette")

      // 4C. /admin/catalog — All Tabs & Pure-Identity Hotel Dialogs
      resetTelemetry(telemetry)
      const catRes = await page.goto("/admin/catalog")
      expect(catRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: /Catalog & Dynamic Inventory/i })
      ).toBeVisible()

      const catalogTabs = [
        "Hotels Catalog",
        "Visa Pricing",
        "Transport & Vehicles",
        "Ziyarat Places",
        "Airlines & Cities",
        "Hajj 2027",
        "B2B Suppliers",
        "Wholesale Benchmarks",
        "Website CMS",
      ] as const

      for (const tabLabel of catalogTabs) {
        const tab = page.getByRole("tab", {
          name: new RegExp(tabLabel, "i"),
        })
        await tab.click()
        await waitForStableRender(page)
        assertCleanTelemetry(telemetry, `/admin/catalog tab ${tabLabel}`)
      }

      // Return to Hotels Catalog and verify pure-identity Add/Edit Hotel dialog
      await page.getByRole("tab", { name: /Hotels Catalog/i }).click()
      await page.getByRole("button", { name: "Add Hotel" }).click()
      const hotelDialog = page.getByRole("dialog")
      await expect(
        hotelDialog.getByRole("heading", { name: "Add New Hotel to Catalog" })
      ).toBeVisible()
      await expect(hotelDialog.locator("#hotel-name")).toBeVisible()
      await expect(hotelDialog.locator("#hotel-city")).toBeVisible()
      await expect(hotelDialog.locator("#hotel-stars")).toBeVisible()
      await expect(hotelDialog.locator("#hotel-meters")).toBeVisible()
      await expect(hotelDialog.locator("#hotel-google-maps-url")).toBeVisible()
      await hotelDialog.getByRole("button", { name: "Cancel" }).click()

      const firstEditHotelBtn = page
        .getByRole("button", { name: /^Edit / })
        .first()
      if ((await firstEditHotelBtn.count()) > 0) {
        await firstEditHotelBtn.click()
        await expect(hotelDialog.locator("#hotel-name")).toBeVisible()
        await hotelDialog.getByRole("button", { name: "Cancel" }).click()
      }
      assertCleanTelemetry(telemetry, "/admin/catalog Hotel dialogs")

      // 4D. /admin/settings — All Tabs
      resetTelemetry(telemetry)
      const settingsRes = await page.goto("/admin/settings")
      expect(settingsRes?.status()).toBe(200)
      await expect(
        page.getByRole("heading", { name: /Settings & Access Control/i })
      ).toBeVisible()

      const settingsTabs = [
        "Agency Parameters",
        "Config Health",
        "Staff & RBAC",
        "Audit Logs",
      ] as const

      for (const tabLabel of settingsTabs) {
        await page
          .getByRole("tab", { name: new RegExp(tabLabel, "i") })
          .click()
        await waitForStableRender(page)
        assertCleanTelemetry(telemetry, `/admin/settings tab ${tabLabel}`)
      }
    } finally {
      telemetry.detach()
      await ctx.close()
    }
  })
})
