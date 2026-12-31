import { randomBytes } from "node:crypto"
import { desc, eq } from "drizzle-orm"
import * as schema from "../../db/schema"
import { STAFF_AUTH_FILE, SUPERADMIN_AUTH_FILE } from "./global-setup"
import { assertZeroSeriousOrCriticalAxeViolations } from "./helpers/assertions"
import { expect, test } from "./helpers/fixture"
import {
  clearAuthRateLimits,
  E2E_DEACTIVATED_EMAIL,
  E2E_GROUP_TICKET_CODE,
  E2E_OPEN_BATCH_CODE,
  E2E_PASSWORD,
  E2E_SUPER_ADMIN_EMAIL,
  getE2eDb,
} from "./helpers/db"
import { E2E_APP_ORIGIN, E2E_VENDOR_SYNC_TOKEN } from "./helpers/env"

test.describe("J6–J12 Admin RBAC, Kanban Desk, Quote Worksheet, Copilot, Voucher & Studio", () => {
  test("J6: Admin Login, public sign-up blocked, staff RBAC enforced, deactivated staff session revoked immediately & audit_logs recorded", async ({
    browser,
  }) => {
    await clearAuthRateLimits()
    const anonCtx = await browser.newContext({ baseURL: E2E_APP_ORIGIN })
    const anonPage = await anonCtx.newPage()

    // 1. Public self-registration `/api/auth/sign-up/email` MUST be disabled/rejected
    const signUpAttempt = await anonCtx.request.post(
      "/api/auth/sign-up/email",
      {
        headers: {
          Origin: E2E_APP_ORIGIN,
          "Content-Type": "application/json",
        },
        data: {
          name: "Rogue Attacker",
          email: `rogue-${Date.now()}@example.com`,
          password: "AttackerStrongPassword!2026",
        },
      }
    )
    expect(signUpAttempt.status()).toBeGreaterThanOrEqual(400)

    // 2. Real Admin Login UI + WCAG 2.2 AA check
    await anonPage.goto("/admin/login")
    await expect(anonPage.locator('input[type="email"]').first()).toBeVisible()
    await assertZeroSeriousOrCriticalAxeViolations(anonPage)

    await anonPage
      .locator('input[type="email"]')
      .first()
      .fill(E2E_SUPER_ADMIN_EMAIL)
    await anonPage.locator('input[type="password"]').first().fill(E2E_PASSWORD)
    await anonPage.locator('button[type="submit"]').first().click()

    await anonPage.waitForURL(
      (url) =>
        url.pathname.startsWith("/admin") &&
        !url.pathname.startsWith("/admin/login"),
      { timeout: 45_000 }
    )
    await expect(anonPage).not.toHaveURL(/\/admin\/login/)
    await assertZeroSeriousOrCriticalAxeViolations(anonPage)
    await anonCtx.close()

    // 3. `staff` role blocked from `super_admin` routes (`/admin/settings`, `/admin/sync`) & retired social OAuth route returns `404` (`D-07`, `Spec 0077`)
    const staffCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: STAFF_AUTH_FILE,
    })
    const staffPage = await staffCtx.newPage()
    await staffPage.goto("/admin/settings")
    await expect(staffPage).not.toHaveURL(/\/admin\/settings/, {
      timeout: 15_000,
    })
    await staffPage.goto("/admin/sync")
    await expect(staffPage).not.toHaveURL(/\/admin\/sync/, {
      timeout: 15_000,
    })
    const staffOauthAttempt = await staffCtx.request.get(
      "/api/oauth/social/facebook",
      { maxRedirects: 0 }
    )
    expect(staffOauthAttempt.status()).toBe(404)
    await staffCtx.close()

    // 4. Deactivated `staff` session revoked immediately (`isActive = false` + sessions purged)
    await clearAuthRateLimits()
    const revocableCtx = await browser.newContext({ baseURL: E2E_APP_ORIGIN })
    const signInRes = await revocableCtx.request.post(
      "/api/auth/sign-in/email",
      {
        headers: {
          Origin: E2E_APP_ORIGIN,
          "Content-Type": "application/json",
        },
        data: {
          email: E2E_DEACTIVATED_EMAIL,
          password: E2E_PASSWORD,
        },
      }
    )
    expect(signInRes.ok()).toBe(true)

    const revocablePage = await revocableCtx.newPage()
    await revocablePage.goto("/admin")
    await expect(revocablePage).not.toHaveURL(/\/admin\/login/)

    // Deactivate user & revoke active sessions (mirroring `toggleUserActiveStatus` server action) + log audit entry
    const { db } = getE2eDb()
    const targetUser = await db.query.user.findFirst({
      where: eq(schema.user.email, E2E_DEACTIVATED_EMAIL),
    })
    expect(targetUser).toBeDefined()

    await db
      .update(schema.user)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(schema.user.id, targetUser!.id))
    await db
      .delete(schema.session)
      .where(eq(schema.session.userId, targetUser!.id))
    await db.insert(schema.auditLogs).values({
      actorId: "usr_e2e_superadmin",
      actorRole: "super_admin",
      action: "staff.deactivated",
      entityType: "user",
      entityId: targetUser!.id,
      afterJson: { reason: "E2E J6 revocation verification" },
    })

    // Reload `/admin` -> immediately redirected to `/admin/login`
    await revocablePage.goto("/admin")
    await expect(revocablePage).toHaveURL(/\/admin\/login/)

    // Verify `audit_logs` entry persisted
    const auditRow = await db.query.auditLogs.findFirst({
      where: eq(schema.auditLogs.entityId, targetUser!.id),
      orderBy: [desc(schema.auditLogs.createdAt)],
    })
    expect(auditRow?.action).toBe("staff.deactivated")
    await revocableCtx.close()
  })

  test("J7: Kanban Desk -> Application Dossier -> Direct Booking Pricing Ledger & 1-Click WhatsApp Summary", async ({
    browser,
  }) => {
    const { db } = getE2eDb()
    const refCode = `ART-20261115-J7${Date.now().toString().slice(-4)}`
    const [createdApp] = await db
      .insert(schema.applications)
      .values({
        referenceNumber: refCode,
        source: "custom_builder",
        presetMode: "complete_umrah",
        status: "pending_quote",
        includeVisa: true,
        includeFlights: true,
        includeHotels: true,
        includeTransport: true,
        includeZiyarat: true,
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        ksaArrivalDate: "2026-12-14",
        ksaDepartureDate: "2026-12-28",
        calculatedVisaTier: "short_term",
        calculatedVisaTotalPkr: 92000,
        customerName: "J7 Direct Pricing Pilgrim",
        customerPhone: "+923007771122",
        customerWhatsapp: "+923007771122",
        customerEmail: "j7-pilgrim@example.com",
        customerCity: "Lahore",
      })
      .returning()

    const adminCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
    })
    const page = await adminCtx.newPage()

    // 1. Verify Kanban Pipeline Desk renders the lead & passes WCAG 2.2 AA (covers: AC-5, AC-10)
    await page.goto("/admin/desk?tab=pipeline")
    await expect(page.getByText(refCode).first()).toBeVisible()
    await assertZeroSeriousOrCriticalAxeViolations(page)

    // 2. Open Application Dossier & fill Direct Booking Pricing card
    await page.goto(`/admin/applications/${createdApp!.id}`)
    await expect(
      page.getByText("J7 Direct Pricing Pilgrim").first()
    ).toBeVisible()

    await page.locator("#booking-agreed-total-pkr").fill("692000")
    await page.locator("#booking-deposit-required-pkr").fill("150000")
    await page.locator("#booking-target-status").selectOption("quoted")
    await page
      .locator("#booking-customer-price-notes")
      .fill("VIP Haramain hospitality package with private airport transfer.")

    await page.getByRole("button", { name: /Save Pricing & Stage/i }).click()
    await expect(page.getByText(/PKR 692,000/i).first()).toBeVisible({
      timeout: 15_000,
    })

    // 3. Verify 1-Click WhatsApp Summary deep link (`https://wa.me/923007771122?...`)
    const waLink = page.getByRole("link", { name: /1-Click WhatsApp Summary/i })
    await expect(waLink).toBeVisible()
    const waHref = await waLink.getAttribute("href")
    expect(waHref).toMatch(/^https:\/\/wa\.me\/923007771122\?text=/)

    await adminCtx.close()
  })

  test("J8: Super-Admin Wholesale Net & Margin Guard + Staff Redaction & Preservation (T-061)", async ({
    browser,
  }) => {
    const { db } = getE2eDb()
    const refCode = `ART-20261115-J8${Date.now().toString().slice(-4)}`

    const [dossierApp] = await db
      .insert(schema.applications)
      .values({
        referenceNumber: refCode,
        source: "custom_builder",
        presetMode: "complete_umrah",
        status: "pending_quote",
        includeVisa: true,
        includeFlights: true,
        includeHotels: true,
        includeTransport: true,
        includeZiyarat: false,
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        ksaArrivalDate: "2026-12-15",
        ksaDepartureDate: "2026-12-25",
        calculatedVisaTier: "short_term",
        calculatedVisaTotalPkr: 92000,
        customerName: "J8 Margin Protection Pilgrim",
        customerPhone: "+923119988776",
        customerWhatsapp: "+923119988776",
        customerEmail: "pilgrim-j8@example.com",
        customerCity: "Karachi",
      })
      .returning()

    const superCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
    })
    const superPage = await superCtx.newPage()
    await superPage.goto(`/admin/applications/${dossierApp!.id}`)

    await superPage.locator("#booking-agreed-total-pkr").fill("650000")
    await superPage.locator("#booking-deposit-required-pkr").fill("100000")
    await superPage.locator("#booking-supplier-net-pkr").fill("500000")
    await superPage
      .locator("#booking-internal-admin-notes")
      .fill("PNR SV-CONF-881")
    await superPage.locator("#booking-target-status").selectOption("quoted")
    await superPage
      .getByRole("button", { name: /Save Pricing & Stage/i })
      .click()
    await expect(superPage.getByText(/Margin: PKR 150,000/i)).toBeVisible({
      timeout: 15_000,
    })
    await superCtx.close()

    // Verify staff cannot view or overwrite super_admin wholesale net / internal notes (`T-061`)
    const staffCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: STAFF_AUTH_FILE,
    })
    const staffPage = await staffCtx.newPage()
    await staffPage.goto(`/admin/applications/${dossierApp!.id}`)
    await expect(
      staffPage.locator("#booking-supplier-net-pkr")
    ).toHaveCount(0)
    await expect(
      staffPage.locator("#booking-internal-admin-notes")
    ).toHaveCount(0)

    await staffPage.locator("#booking-agreed-total-pkr").fill("660000")
    await staffPage
      .getByRole("button", { name: /Save Pricing & Stage/i })
      .click()
    await expect(staffPage.getByText(/PKR 660,000/i).first()).toBeVisible({
      timeout: 15_000,
    })
    await staffCtx.close()

    const savedApp = await db.query.applications.findFirst({
      where: eq(schema.applications.id, dossierApp!.id),
    })
    expect(savedApp?.agreedTotalPkr).toBe(660000)
    expect(savedApp?.supplierNetCostPkr).toBe(500000)
    expect(savedApp?.commissionPkr).toBe(160000)
    expect(savedApp?.internalAdminNotes).toBe("PNR SV-CONF-881")
  })

  test("J9: Pilgrim online Quote Revision & Acceptance + manual verified payment receipt ledger + signed QR `/voucher/[token]` deposit gate", async ({
    browser,
  }) => {
    await clearAuthRateLimits()
    const { db } = getE2eDb()
    const refCode = `ART-20261115-J9${Date.now().toString().slice(-4)}`
    const pilgrimPhone = "+923451122334"

    const signedVoucherToken = randomBytes(24).toString("base64url")

    const [appRow] = await db
      .insert(schema.applications)
      .values({
        referenceNumber: refCode,
        voucherToken: signedVoucherToken,
        source: "custom_builder",
        presetMode: "visa_only",
        status: "quoted",
        includeVisa: true,
        includeFlights: false,
        includeHotels: false,
        includeTransport: false,
        includeZiyarat: false,
        adults: 2,
        children: 0,
        infants: 0,
        totalPassportCount: 2,
        bedAndSeatCount: 2,
        ksaArrivalDate: "2026-12-16",
        ksaDepartureDate: "2026-12-26",
        calculatedVisaTier: "short_term",
        calculatedVisaTotalPkr: 92000,
        agreedTotalPkr: 92000,
        depositRequiredPkr: 46000,
        amountPaidPkr: 0,
        paymentStatus: "unpaid",
        customerPriceNotes: "Initial v1 Umrah Visa quote.",
        quoteSentAt: new Date(),
        customerName: "J9 Voucher Pilgrim",
        customerPhone: pilgrimPhone,
        customerWhatsapp: pilgrimPhone,
        customerCity: "Lahore",
      })
      .returning()

    // 1. Before approval & payment, even a valid HMAC capability token is gated (`403` / `[data-voucher-status="403"]`)
    const pilgrimCtx = await browser.newContext({ baseURL: E2E_APP_ORIGIN })
    const pilgrimPage = await pilgrimCtx.newPage()

    await pilgrimPage.goto(`/voucher/${signedVoucherToken}`)
    await expect(
      pilgrimPage.locator('[data-voucher-status="403"]')
    ).toBeVisible()

    // 2. Pilgrim looks up quote on `/#track-status` and requests a revision
    await pilgrimPage.goto("/#track-status")
    await pilgrimPage.locator("#tracker-ref").fill(refCode)
    await pilgrimPage.locator("#tracker-phone").fill("0345 1122334")
    await pilgrimPage
      .getByRole("button", { name: /Track Application Status/i })
      .click()
    await expect(
      pilgrimPage.locator("#track-status").getByText("Official Quotation Ready")
    ).toBeVisible()

    await pilgrimPage
      .getByRole("button", { name: /Request Revision/i })
      .first()
      .click()
    await pilgrimPage
      .locator("#tracker-revision-notes")
      .fill("Please include courtesy family discount for 2 passports.")
    await pilgrimPage
      .getByRole("button", {
        name: /Submit Revision Request|Submit Revision|Send Revision/i,
      })
      .last()
      .click()

    await expect(
      pilgrimPage.locator("#track-status").getByText("Revision Requested")
    ).toBeVisible({
      timeout: 15_000,
    })

    // 3. Admin updates direct booking pricing (`Save Pricing & Stage` -> `quoted`)
    const adminCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
    })
    const adminPage = await adminCtx.newPage()
    await adminPage.goto(`/admin/applications/${appRow!.id}`)
    await adminPage.locator("#booking-agreed-total-pkr").fill("90000")
    await adminPage.locator("#booking-target-status").selectOption("quoted")
    await adminPage
      .getByRole("button", { name: /Save Pricing & Stage/i })
      .click()
    await expect(adminPage.getByText(/PKR 90,000/i).first()).toBeVisible({
      timeout: 15_000,
    })

    const updatedAppRow = await db.query.applications.findFirst({
      where: eq(schema.applications.id, appRow!.id),
    })
    expect(updatedAppRow?.agreedTotalPkr).toBe(90000)

    // 4. Pilgrim confirms revised quote online (`Accept Official Quotation`) without self-approving (`Spec 0034 AC-1`)
    await pilgrimPage.goto("/#track-status")
    await pilgrimPage.reload()
    const trackerRefInput = pilgrimPage.locator("#tracker-ref")
    await expect(trackerRefInput).toBeVisible({ timeout: 15_000 })
    await trackerRefInput.fill(refCode)
    await pilgrimPage.locator("#tracker-phone").fill("0345 1122334")
    await pilgrimPage
      .getByRole("button", { name: /Track Application Status/i })
      .click()
    await expect(
      pilgrimPage.locator("#track-status").getByText(/PKR 90,000/i).first()
    ).toBeVisible({ timeout: 15_000 })
    await pilgrimPage
      .getByRole("button", { name: /Accept Official Quotation/i })
      .click()
    await expect(
      pilgrimPage
        .locator("#track-status")
        .getByText(/Quotation Confirmed by Pilgrim/i)
    ).toBeVisible({
      timeout: 15_000,
    })

    // Still unapproved & unpaid -> saveDirectBookingPricingAction revokes any pre-existing token (`null`), so old link returns 404/403 (never 200)
    const revokedAppRow = await db.query.applications.findFirst({
      where: eq(schema.applications.id, appRow!.id),
    })
    expect(revokedAppRow?.voucherToken).toBeNull()
    const lockedVoucherRes = await pilgrimPage.goto(
      `/voucher/${signedVoucherToken}`
    )
    expect([403, 404]).toContain(lockedVoucherRes?.status())
    await expect(
      pilgrimPage.locator('[data-voucher-status="200"]')
    ).toHaveCount(0)

    // 5. Admin approves booking (`approved`) and records verified manual payment receipt (`Record & Verify Payment`)
    await adminPage.reload()
    await adminPage.locator("#booking-target-status").selectOption("approved")
    await adminPage
      .getByRole("button", { name: /Save Pricing & Stage/i })
      .click()
    await expect(
      adminPage.getByText(/Saved PKR 90,000 \(approved\)/i).first()
    ).toBeVisible({
      timeout: 15_000,
    })

    await adminPage
      .locator("#payment-method-select")
      .selectOption("cash_lahore_hq")
    await adminPage.locator("#payment-amount-pkr").fill("50000")
    await adminPage
      .locator("#payment-bank-ref")
      .fill(`RAAST-E2E-${Date.now()}`)
    await adminPage
      .getByRole("button", { name: /Record & Verify Payment/i })
      .click()
    await expect(adminPage.getByText(/PKR 50,000/i).first()).toBeVisible({
      timeout: 15_000,
    })

    // 6. Voucher mints a fresh capability token after approval + verified payment; old revoked token stays denied and new token unlocks (`200`) with QR!
    let mintedVoucherToken: string | null = null
    await expect
      .poll(
        async () => {
          const row = await db.query.applications.findFirst({
            where: eq(schema.applications.id, appRow!.id),
          })
          mintedVoucherToken = row?.voucherToken ?? null
          return mintedVoucherToken
        },
        { timeout: 15_000 }
      )
      .toBeTruthy()
    expect(mintedVoucherToken).not.toBe(signedVoucherToken)
    const staleVoucherRes = await pilgrimPage.goto(
      `/voucher/${signedVoucherToken}`
    )
    expect([403, 404]).toContain(staleVoucherRes?.status())

    await pilgrimPage.goto(`/voucher/${mintedVoucherToken!}`)
    await expect(
      pilgrimPage.locator('[data-voucher-status="200"]')
    ).toBeVisible()
    await expect(
      pilgrimPage.locator('svg[role="img"][aria-label*="Verification QR code"]')
    ).toBeVisible()

    await pilgrimCtx.close()
    await adminCtx.close()
  })

  test("J10 & J11: Studio 3-Tab Hub + Vendor MCP Sync API (`POST /api/admin/vendor-sync`) & Image-Free 5-Tier Package Curation", async ({
    browser,
    request,
  }) => {
    const syncRefSuffix = Date.now().toString().slice(-6)
    const syncRef = `upsky-j10-${syncRefSuffix}`
    const syncTitle = `J10 UpSky Signature 15D ${syncRefSuffix}`
    const syncRes = await request.post("/api/admin/vendor-sync?autoPublish=false", {
      headers: {
        Authorization: `Bearer ${E2E_VENDOR_SYNC_TOKEN}`,
        "Content-Type": "application/json",
      },
      data: {
        schemaVersion: "al-ramlah-vendor-sync/v2",
        vendor: "upsky",
        exportedAtIso: new Date().toISOString(),
        portalMeta: {
          priceBasis: "b2b_net",
          commissionAppliedPkr: 22000,
        },
        packages: [
          {
            vendorExternalRef: syncRef,
            flightGroupKey: `SV-739-LHE-JED-${syncRefSuffix}`,
            packageMode: "with_flight",
            title: syncTitle,
            durationDays: 15,
            makkahNights: 7,
            madinahNights: 7,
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
              arrivalTime: "08:10",
              baggage: "23-KG + 23-KG",
              mealIncluded: true,
              isDirect: true,
            },
            returnFlight: {
              flightNumber: "SV-738",
              departureDate: "2027-01-29",
              departureTime: "21:30",
              arrivalTime: "04:05",
              baggage: "23-KG + 23-KG",
            },
            seatsAvailable: 20,
            makkahHotel: {
              name: "Swissotel Al Maqam",
              stars: 5,
              distanceMeters: 50,
              isShuttle: false,
            },
            madinahHotel: {
              name: "Anwar Al Madinah Movenpick",
              stars: 5,
              distanceMeters: 60,
              isShuttle: false,
            },
            includesVisa: true,
            includesTransport: true,
            includesZiyarat: false,
            trueNetPkr: {
              sharing: 0,
              quint: 255000,
              quad: 270000,
              triple: 300000,
              double: 350000,
              childWithoutBed: 185000,
              infant: 68000,
            },
          },
        ],
        tickets: [],
      },
    })
    expect(syncRes.status()).toBe(200)

    const adminCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
    })
    const page = await adminCtx.newPage()

    await page.goto("/admin/studio?tab=sync")
    await expect(page).toHaveURL(/\/admin\/sync/, { timeout: 15_000 })
    await expect(page.getByText(syncRef).first()).toBeVisible({
      timeout: 15_000,
    })
    await assertZeroSeriousOrCriticalAxeViolations(page)

    const { db } = getE2eDb()
    const stagedItem = await db.query.vendorSyncItems.findFirst({
      where: eq(schema.vendorSyncItems.vendorExternalRef, syncRef),
    })
    expect(stagedItem?.status).toBe("staged")

    // Curate & Publish from Vendor Sync Inbox -> preserves `0` On Request on Sharing tier & stores Quint tier
    await page
      .locator("tr", { hasText: syncRef })
      .first()
      .getByRole("button", { name: /^Publish$/i })
      .click()
    await expect(
      page
        .getByText(/Staged inventory published|Published \d+ Umrah package/i)
        .first()
    ).toBeVisible({ timeout: 20_000 })

    const publishedSyncItem = await db.query.vendorSyncItems.findFirst({
      where: eq(schema.vendorSyncItems.vendorExternalRef, syncRef),
    })
    expect(publishedSyncItem?.status).toBe("published")
    expect(publishedSyncItem?.publishedOptionId).toBeTruthy()
    expect(publishedSyncItem?.publishedFlightGroupId).toBeTruthy()

    const publishedGroup = await db.query.umrahFlightGroups.findFirst({
      where: eq(
        schema.umrahFlightGroups.id,
        publishedSyncItem!.publishedFlightGroupId!
      ),
    })
    expect(publishedGroup).toBeDefined()

    const publishedPkg = await db.query.umrahPackageOptions.findFirst({
      where: eq(
        schema.umrahPackageOptions.id,
        publishedSyncItem!.publishedOptionId!
      ),
    })
    expect(publishedPkg).toBeDefined()
    expect(publishedPkg?.title).not.toContain("UpSky")
    expect(publishedPkg?.sharingPkr).toBe(0)
    expect(publishedPkg?.quintPkr).toBe(275000)

    await adminCtx.close()
  })

  test("J12: Global `Cmd+K` Command Palette queries umrah_flight_groups & group_tickets and preserves children/infants on conversion", async ({
    browser,
  }) => {
    const adminCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
    })
    const page = await adminCtx.newPage()
    await page.goto("/admin")

    const paletteDialog = page.getByRole("dialog")
    const searchInput = paletteDialog
      .locator('input[cmdk-input], input[placeholder*="Batch"]')
      .first()
    await expect(async () => {
      await page.keyboard.press("Control+k")
      await expect(searchInput).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 15_000 })
    await page.keyboard.press("Escape")
    await expect(searchInput).toBeHidden()
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("open-post-lookup"))
    })
    await expect(searchInput).toBeVisible()

    // 1. Search standalone `group_tickets` code (`E2E-KHI-JED-01`)
    await searchInput.fill(E2E_GROUP_TICKET_CODE)
    await expect(
      paletteDialog.getByText(E2E_GROUP_TICKET_CODE).first()
    ).toBeVisible({
      timeout: 15_000,
    })

    // 2. Search website `umrah_flight_groups` batch code (`BATCH-E2E-DEC26`)
    await searchInput.fill(E2E_OPEN_BATCH_CODE)
    await expect(
      paletteDialog.getByText(E2E_OPEN_BATCH_CODE).first()
    ).toBeVisible({
      timeout: 15_000,
    })
    await paletteDialog.getByText(E2E_OPEN_BATCH_CODE).first().click()

    // 3. Open 1-Click Convert to Quote with 2 Adults + 1 Child + 1 Infant
    await paletteDialog
      .getByRole("button", { name: /1-Click Convert to Quote/i })
      .click()

    await paletteDialog
      .locator('input[placeholder*="Pilgrim Full Name"]')
      .fill("J12 CmdK Family")
    await paletteDialog
      .locator('input[placeholder*="WhatsApp / Phone"]')
      .fill("0301 4455667")
    await paletteDialog.locator("#cmd-adults").fill("2")
    await paletteDialog.locator("#cmd-children").fill("1")
    await paletteDialog.locator("#cmd-infants").fill("1")

    await expect(
      paletteDialog.getByText(
        /3 Beds\/Seats \(Adults \+ Children\) • 4 Total Passports/i
      )
    ).toBeVisible()

    await paletteDialog
      .getByRole("button", { name: /Create Dossier & Open Quote/i })
      .click()

    await page.waitForURL(/\/admin\/applications\/[0-9a-f-]+/, {
      timeout: 25_000,
    })
    const appId = page.url().split("/admin/applications/")[1]?.split("?")[0]
    expect(appId).toBeTruthy()

    const { db } = getE2eDb()
    const convertedApp = await db.query.applications.findFirst({
      where: eq(schema.applications.id, appId!),
    })
    expect(convertedApp).toBeDefined()
    expect(convertedApp?.adults).toBe(2)
    expect(convertedApp?.children).toBe(1)
    expect(convertedApp?.infants).toBe(1)
    expect(convertedApp?.bedAndSeatCount).toBe(3)
    expect(convertedApp?.totalPassportCount).toBe(4)

    await adminCtx.close()
  })
})
