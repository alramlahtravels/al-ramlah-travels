import fs from "node:fs"
import path from "node:path"
import type { Page, Response } from "@playwright/test"
import { and, asc, eq, isNull } from "drizzle-orm"
import * as schema from "../../db/schema"
import { STAFF_AUTH_FILE, SUPERADMIN_AUTH_FILE } from "./global-setup"
import { assertZeroSeriousOrCriticalAxeViolations } from "./helpers/assertions"
import { clearAuthRateLimits, getE2eDb } from "./helpers/db"
import { E2E_APP_ORIGIN } from "./helpers/env"
import { expect, test } from "./helpers/fixture"

const SCREENSHOT_DIR =
  "C:/Users/ubaid/.gemini/antigravity/brain/da5d9990-ee9c-45cc-8b9d-1af80de30915/scratch/v2-qa-screenshots"

const SEEDED_ACTIVE_QUOTE_TOKEN =
  "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6"

const WHOLESALE_LEAK_TERMS = [
  "netQuadPkr",
  "netTriplePkr",
  "netDoublePkr",
  "netSharingPkr",
  "vendorNet",
  "commissionDeduction",
] as const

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
      consoleErrors.push(msg.text())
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

async function assertNoHorizontalOverflow(
  page: Page,
  label: string
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  expect(
    metrics.scrollWidth,
    `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth + 2)
}

async function assertLightHaramainTheme(
  page: Page,
  label: string
): Promise<void> {
  const hasDarkClass = await page.evaluate(() =>
    document.documentElement.classList.contains("dark")
  )
  expect(hasDarkClass, `Expected no .dark class on <html> on ${label}`).toBe(
    false
  )
}

async function assertNoWholesaleLeakInPage(
  page: Page,
  label: string
): Promise<void> {
  const { html, text } = await page.evaluate(() => ({
    html: document.documentElement.outerHTML,
    text: document.body.innerText,
  }))
  for (const term of WHOLESALE_LEAK_TERMS) {
    expect(
      text,
      `Wholesale leak term "${term}" found in visible text on ${label}`
    ).not.toContain(term)
    expect(
      html,
      `Wholesale leak term "${term}" found in HTML on ${label}`
    ).not.toContain(term)
  }
}

async function assertNoWholesaleLeakInStaffRsc(
  page: Page,
  label: string
): Promise<void> {
  const { text, rscPayloads } = await page.evaluate(() => {
    const scripts = Array.from(document.querySelectorAll("script"))
      .map((s) => s.textContent ?? "")
      .filter((content) => content.includes("__next_f"))
      .join("\n")
    return {
      text: document.body.innerText,
      rscPayloads: scripts,
    }
  })

  for (const term of WHOLESALE_LEAK_TERMS) {
    expect(
      text,
      `Wholesale leak term "${term}" found in staff visible text on ${label}`
    ).not.toContain(term)
    expect(
      rscPayloads,
      `Wholesale leak key "${term}" serialized in staff RSC payload on ${label}`
    ).not.toContain(`"${term}":`)
  }
}

async function waitForStableRender(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
  )
  await page.waitForTimeout(250)
}

async function saveScreenshot(page: Page, filename: string): Promise<void> {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  const target = path.join(SCREENSHOT_DIR, filename)
  await page.screenshot({ path: target, fullPage: true })
}

test.describe("J28: V2 Platform Visual, Runtime, RBAC & WCAG 2.2 AA QA", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
  })

  test.beforeEach(async () => {
    await clearAuthRateLimits()
  })

  test("Test 1 — V2 Public Storefront Surfaces (Anonymous, Desktop 1440×900 + Mobile 390×844)", async ({
    browser,
  }) => {
    // 1A. Desktop Anonymous Context
    const desktopCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      viewport: { width: 1440, height: 900 },
    })
    const page = await desktopCtx.newPage()
    const telemetry = attachPageTelemetry(page)

    try {
      // /umrah-packages/land-only
      resetTelemetry(telemetry)
      const landRes = await page.goto("/umrah-packages/land-only")
      expect(landRes?.status(), "/umrah-packages/land-only status").toBe(200)
      await expect(page.locator("h1")).toHaveCount(1)
      await expect(
        page.getByRole("heading", { name: /Land-Only Umrah Packages/i })
      ).toBeVisible()
      await expect(
        page.getByText(/Land-Only Economy 14-Night Umrah/i).first()
      ).toBeVisible()
      await waitForStableRender(page)
      assertCleanTelemetry(telemetry, "/umrah-packages/land-only")
      await assertLightHaramainTheme(page, "/umrah-packages/land-only")
      await assertNoHorizontalOverflow(page, "/umrah-packages/land-only (1440)")
      await assertNoWholesaleLeakInPage(page, "/umrah-packages/land-only")
      await assertZeroSeriousOrCriticalAxeViolations(page)
      await saveScreenshot(page, "01-public-land-only.png")

      // /compare
      resetTelemetry(telemetry)
      const compareRes = await page.goto("/compare")
      expect(compareRes?.status(), "/compare status").toBe(200)
      await expect(page.locator("h1")).toHaveCount(1)
      const compareRobots = (
        (await page
          .locator('meta[name="robots"]')
          .first()
          .getAttribute("content")) ?? ""
      ).toLowerCase()
      expect(compareRobots).toContain("noindex")
      expect(compareRobots).toContain("follow")
      expect(compareRobots).not.toContain("nofollow")
      await waitForStableRender(page)
      assertCleanTelemetry(telemetry, "/compare")
      await assertLightHaramainTheme(page, "/compare")
      await assertNoHorizontalOverflow(page, "/compare (1440)")
      await assertZeroSeriousOrCriticalAxeViolations(page)
      await saveScreenshot(page, "02-public-compare.png")

      // /quote/[token] (Desktop)
      resetTelemetry(telemetry)
      const quotePath = `/quote/${SEEDED_ACTIVE_QUOTE_TOKEN}`
      const quoteRes = await page.goto(quotePath)
      expect(quoteRes?.status(), `${quotePath} status`).toBe(200)
      const quoteRobots = (
        (await page
          .locator('meta[name="robots"]')
          .first()
          .getAttribute("content")) ?? ""
      ).toLowerCase()
      expect(quoteRobots).toContain("noindex")
      expect(quoteRobots).toContain("nofollow")
      await expect(
        page.getByText(/Option A — Economy 15-Day Saudia Direct/i).first()
      ).toBeVisible()
      await expect(
        page.getByText(/Option B — 5-Star Deluxe 3-Leg Flash Deal/i).first()
      ).toBeVisible()
      await waitForStableRender(page)
      assertCleanTelemetry(telemetry, `${quotePath} (1440)`)
      await assertLightHaramainTheme(page, `${quotePath} (1440)`)
      await assertNoHorizontalOverflow(page, `${quotePath} (1440)`)
      await assertNoWholesaleLeakInPage(page, `${quotePath} (1440)`)
      await assertZeroSeriousOrCriticalAxeViolations(page)
      await saveScreenshot(page, "03-public-quote-portal.png")
    } finally {
      telemetry.detach()
      await desktopCtx.close()
    }

    // 1B. Mobile Anonymous Context (390×844) for /umrah-packages/land-only overflow sanity + /quote/[token]
    const mobileCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const mobilePage = await mobileCtx.newPage()
    const mobileTelemetry = attachPageTelemetry(mobilePage)

    try {
      // Mobile /umrah-packages/land-only sanity
      resetTelemetry(mobileTelemetry)
      const mobLandRes = await mobilePage.goto("/umrah-packages/land-only")
      expect(mobLandRes?.status()).toBe(200)
      await waitForStableRender(mobilePage)
      assertCleanTelemetry(mobileTelemetry, "/umrah-packages/land-only (390)")
      await assertNoHorizontalOverflow(
        mobilePage,
        "/umrah-packages/land-only (390)"
      )

      // Mobile /quote/[token]
      resetTelemetry(mobileTelemetry)
      const quotePath = `/quote/${SEEDED_ACTIVE_QUOTE_TOKEN}`
      const mobQuoteRes = await mobilePage.goto(quotePath)
      expect(mobQuoteRes?.status(), `${quotePath} mobile status`).toBe(200)
      await expect(
        mobilePage.getByText(/Option A — Economy 15-Day Saudia Direct/i).first()
      ).toBeVisible()
      await waitForStableRender(mobilePage)
      assertCleanTelemetry(mobileTelemetry, `${quotePath} (390)`)
      await assertLightHaramainTheme(mobilePage, `${quotePath} (390)`)
      await assertNoHorizontalOverflow(mobilePage, `${quotePath} (390)`)
      await assertNoWholesaleLeakInPage(mobilePage, `${quotePath} (390)`)
      await assertZeroSeriousOrCriticalAxeViolations(mobilePage)
      await saveScreenshot(mobilePage, "04-public-quote-portal-mobile.png")
    } finally {
      mobileTelemetry.detach()
      await mobileCtx.close()
    }
  })

  test("Test 2 — V2 5-Workspace Admin OS (Super Admin, Desktop 1440×900) + Studio PNG Render API", async ({
    browser,
  }) => {
    test.setTimeout(360_000)
    const { db } = getE2eDb()
    const [publishedOpt] = await db
      .select({ id: schema.umrahPackageOptions.id })
      .from(schema.umrahPackageOptions)
      .where(
        and(
          eq(schema.umrahPackageOptions.isPublished, true),
          isNull(schema.umrahPackageOptions.archivedAt)
        )
      )
      .orderBy(asc(schema.umrahPackageOptions.optionCode))
      .limit(1)
    expect(
      publishedOpt?.id,
      "Expected at least 1 published umrah_package_options row in audit DB"
    ).toBeTruthy()

    const adminCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: SUPERADMIN_AUTH_FILE,
      viewport: { width: 1440, height: 900 },
    })
    const page = await adminCtx.newPage()
    const telemetry = attachPageTelemetry(page)

    const assertAdminRoute = async (
      route: string,
      screenshotFile: string,
      readyCheck?: () => Promise<void>
    ): Promise<void> => {
      resetTelemetry(telemetry)
      const res = await page.goto(route)
      expect(res?.status(), `Expected HTTP 200 on ${route}`).toBe(200)
      expect(new URL(page.url()).pathname, `Unexpected redirect from ${route}`).toBe(
        route.split("?")[0]
      )
      if (readyCheck) {
        await readyCheck()
      }
      await waitForStableRender(page)
      assertCleanTelemetry(telemetry, route)
      await assertLightHaramainTheme(page, route)
      await assertNoHorizontalOverflow(page, route)
      await assertZeroSeriousOrCriticalAxeViolations(page)
      await saveScreenshot(page, screenshotFile)
    }

    try {
      // /admin (Command Radar Panel)
      await assertAdminRoute("/admin", "05-admin-command-radar.png", async () => {
        await expect(
          page.getByRole("heading", { name: /Executive Operations Dashboard/i })
        ).toBeVisible()
        await expect(page.getByText(/Command Radar/i).first()).toBeVisible()
      })

      // /admin/desk/customers
      await assertAdminRoute(
        "/admin/desk/customers",
        "06-admin-customers.png",
        async () => {
          await expect(
            page.getByText(/Barrister Salman Qureshi/i).first()
          ).toBeVisible()
          await expect(
            page.getByText(/Dr\. Ayesha Mahmood/i).first()
          ).toBeVisible()
        }
      )

      // /admin/desk/quotes
      await assertAdminRoute(
        "/admin/desk/quotes",
        "07-admin-quotes.png",
        async () => {
          await expect(
            page.getByText(/ART-QT-SEED-001/i).first()
          ).toBeVisible()
        }
      )

      // /admin/desk/live-gds + Client-Safe Mode topbar toggle check
      await assertAdminRoute(
        "/admin/desk/live-gds",
        "08-admin-live-gds.png",
        async () => {
          await expect(
            page.getByText(/Live GDS/i).first()
          ).toBeVisible()

          // Verify topbar Client-Safe Mode toggle switches cleanly on and back off
          const safeBtn = page.getByRole("button", {
            name: /Client-Safe/i,
          })
          await expect(safeBtn).toBeVisible()
          await expect(safeBtn).toHaveAttribute("aria-pressed", "false")
          await safeBtn.click()
          await expect(safeBtn).toHaveAttribute("aria-pressed", "true")
          await assertZeroSeriousOrCriticalAxeViolations(page)
          await safeBtn.click()
          await expect(safeBtn).toHaveAttribute("aria-pressed", "false")
        }
      )

      // /admin/desk/payables
      await assertAdminRoute(
        "/admin/desk/payables",
        "09-admin-payables.png",
        async () => {
          await expect(
            page.getByText(/Supplier Payables/i).first()
          ).toBeVisible()
        }
      )

      // /admin/inventory
      await assertAdminRoute(
        "/admin/inventory",
        "10-admin-inventory.png",
        async () => {
          await expect(
            page.getByText(/ART-V2-FG-LHE-01/i).first()
          ).toBeVisible()
          const ratesTab = page.getByRole("tab", { name: /Rate|D-10/i }).first()
          if ((await ratesTab.count()) > 0) {
            await expect(ratesTab).toBeVisible()
          }
        }
      )

      // /admin/inventory/studio + real PNG bytes check via POST /api/admin/studio/render
      await assertAdminRoute(
        "/admin/inventory/studio",
        "11-admin-studio.png",
        async () => {
          await expect(
            page.getByText(/Single Spotlight|Poster.*Studio/i).first()
          ).toBeVisible()
        }
      )

      const renderRes = await adminCtx.request.post(
        "/api/admin/studio/render",
        {
          headers: {
            Origin: E2E_APP_ORIGIN,
            "Content-Type": "application/json",
          },
          data: {
            templateKind: "single_spotlight_4k",
            aspectRatio: "1080x1520",
            optionIds: [publishedOpt!.id],
            format: "png",
            scale: 1,
          },
        }
      )
      expect(
        renderRes.status(),
        `POST /api/admin/studio/render failed: ${renderRes.status()}`
      ).toBe(200)
      expect(renderRes.headers()["content-type"] ?? "").toContain("image/png")
      expect(
        (renderRes.headers()["cache-control"] ?? "").toLowerCase()
      ).toContain("no-store")
      const pngBytes = await renderRes.body()
      expect(pngBytes.length).toBeGreaterThan(2048)
      expect(pngBytes[0]).toBe(0x89)
      expect(pngBytes[1]).toBe(0x50)
      expect(pngBytes[2]).toBe(0x4e)
      expect(pngBytes[3]).toBe(0x47)

      // /admin/sync (12-Daemon Pure-HTTP Sync Control Plane)
      await assertAdminRoute(
        "/admin/sync",
        "12-admin-sync.png",
        async () => {
          const expectedAdapters = [
            /upsky/i,
            /saer/i,
            /tfc/i,
            /jinnah/i,
            /rahimia/i,
            /kpt/i,
            /skypass/i,
            /travel\s*network/i,
            /al[\s-]*haider/i,
            /al[\s-]*saboor/i,
            /mct/i,
            /amaar/i,
          ]
          const bodyText = await page.evaluate(() => document.body.innerText)
          for (const pat of expectedAdapters) {
            expect(
              bodyText,
              `Expected adapter matching ${pat} on /admin/sync`
            ).toMatch(pat)
          }
        }
      )
    } finally {
      telemetry.detach()
      await adminCtx.close()
    }
  })

  test("Test 3 — V2 Staff RBAC & Redaction Live Browser Check", async ({
    browser,
  }) => {
    test.setTimeout(360_000)
    const staffCtx = await browser.newContext({
      baseURL: E2E_APP_ORIGIN,
      storageState: STAFF_AUTH_FILE,
      viewport: { width: 1440, height: 900 },
    })
    const page = await staffCtx.newPage()
    const telemetry = attachPageTelemetry(page)

    try {
      // Blocked from super_admin-only /admin/desk/payables
      resetTelemetry(telemetry)
      await page.goto("/admin/desk/payables")
      await expect(page).toHaveURL(/\/admin\/desk(?:\?.*)?$/)
      await waitForStableRender(page)
      const payablesPath = new URL(page.url()).pathname
      expect(
        payablesPath,
        "Expected staff to be redirected away from /admin/desk/payables"
      ).not.toBe("/admin/desk/payables")
      const payablesBody = await page.evaluate(() => document.body.innerText)
      expect(payablesBody).not.toContain("IBFT-SEED-2026-0001")
      assertCleanTelemetry(telemetry, "staff /admin/desk/payables redirect")

      // Blocked from super_admin-only /admin/sync
      resetTelemetry(telemetry)
      await page.goto("/admin/sync")
      await expect(page).toHaveURL(/\/admin(?:\?.*)?$/)
      await waitForStableRender(page)
      const syncPath = new URL(page.url()).pathname
      expect(
        syncPath,
        "Expected staff to be redirected away from /admin/sync"
      ).not.toBe("/admin/sync")
      assertCleanTelemetry(telemetry, "staff /admin/sync redirect")

      // Allowed routes for staff — zero 5xx, zero console/page errors, zero wholesale net leakage
      const allowedStaffRoutes = [
        "/admin",
        "/admin/desk/customers",
        "/admin/desk/quotes",
        "/admin/desk/live-gds",
        "/admin/inventory",
        "/admin/inventory/studio",
      ] as const

      for (const route of allowedStaffRoutes) {
        resetTelemetry(telemetry)
        const res = await page.goto(route)
        expect(res?.status(), `Expected staff HTTP 200 on ${route}`).toBe(200)
        expect(new URL(page.url()).pathname).toBe(route)
        await waitForStableRender(page)
        assertCleanTelemetry(telemetry, `staff ${route}`)
        await assertLightHaramainTheme(page, `staff ${route}`)
        await assertNoWholesaleLeakInStaffRsc(page, `staff ${route}`)
      }
    } finally {
      telemetry.detach()
      await staffCtx.close()
    }
  })
})
