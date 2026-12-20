import "../setup/hermetic-env"
import * as React from "react"
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { NextRequest } from "next/server"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

const mockNavigationState = vi.hoisted(() => ({
  pathname: "/",
}))

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>()
  return {
    ...actual,
    usePathname: () => mockNavigationState.pathname,
    useSearchParams: () => new URLSearchParams(),
  }
})

import {
  MAX_SENTRY_ENVELOPE_BYTES,
  POST as postMonitoringTunnel,
} from "@/app/api/monitoring/route"
import { PublicHeader } from "@/components/layout/public-header"
import { WhatsAppFab } from "@/components/layout/whatsapp-fab"
import {
  classifyCopiedContactTarget,
  enrichWaMeHrefWithPageContext,
  extractPhoneClickTelemetry,
  extractWhatsAppClickTelemetry,
} from "@/components/providers/posthog-provider"
import { BRAND_COLORS } from "@/lib/constants/brand"
import {
  registerPublicAnalyticsCaptureHandler,
  trackPublicEvent,
} from "@/lib/observability/analytics-events"
import {
  isAnalyticsAllowedHost,
  isSentryCaptureEnabled,
  sanitizePublicAnalyticsProperties,
} from "@/lib/observability/privacy"
import { clearMemoryRateLimitsForTests } from "@/lib/rate-limit"
import {
  buildNationalUmrahDurationSeoMetadata,
  buildUmrahFacetSeoMetadata,
  resolveLegacyNationalUmrahDurationRedirectPath,
  resolveLegacyUmrahFacetRedirectPath,
  UMRAH_DURATION_FACETS,
} from "@/lib/seo/umrah-facets"
import {
  formatCuratedSpokeHotelName,
  slugifyHotelName,
} from "@/lib/domain/hotel-canonical"
import { ALL_PAKISTAN_GATEWAY_CITIES } from "@/lib/seo/slugs"
import { proxy } from "../../proxy"

const WEB_ROOT = process.cwd()

function readWebFile(relPath: string): string {
  return readFileSync(path.resolve(WEB_ROOT, relPath), "utf8")
}

function collectFilesRecursive(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(full))
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "")
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ]
}

function srgbRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function wcagContrastRatio(hexA: string, hexB: string): number {
  const lumA = srgbRelativeLuminance(hexA)
  const lumB = srgbRelativeLuminance(hexB)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

function makeFakeAnchor(attrs: Record<string, string>): {
  getAttribute: (name: string) => string | null
} {
  return {
    getAttribute: (name: string) => attrs[name] ?? null,
  }
}

describe("Slice 73 (Spec 0053): Brand Trust, Haramain Photos, CTA Restraint & Telemetry", () => {
  afterEach(() => {
    mockNavigationState.pathname = "/"
    registerPublicAnalyticsCaptureHandler(null)
    clearMemoryRateLimitsForTests()
    vi.restoreAllMocks()
  })

  it("Spec 0053 AC-1 (covers: AC-1): serves local /brand/*.webp Haramain photography and removes Unsplash from home media", () => {
    const brandAssets = [
      "public/brand/makkah-haram.webp",
      "public/brand/madinah-nabawi.webp",
      "public/brand/haramain-flights.webp",
      "public/brand/haramain-banner-bg.webp",
    ]
    for (const assetRel of brandAssets) {
      const fullPath = path.resolve(WEB_ROOT, assetRel)
      expect(existsSync(fullPath)).toBe(true)
      expect(statSync(fullPath).size).toBeGreaterThan(0)
    }

    const homePageSrc = readWebFile("app/(public)/page.tsx")
    const bentoMatch = homePageSrc.match(
      /const\s+BENTO_MEDIA\s*=\s*\{[\s\S]*?\}\s*as const/
    )
    expect(bentoMatch).not.toBeNull()
    const bentoBlock = bentoMatch?.[0] ?? ""
    expect(bentoBlock).toContain("/brand/makkah-haram.webp")
    expect(bentoBlock).toContain("/brand/madinah-nabawi.webp")
    expect(bentoBlock).toContain("/brand/haramain-flights.webp")
    expect(bentoBlock).not.toContain("images.unsplash.com")

    const fallbackHotelsMatch = homePageSrc.match(
      /const\s+FALLBACK_COURTYARD_HOTELS\s*=\s*\[[\s\S]*?\]\s*as const/
    )
    expect(fallbackHotelsMatch).not.toBeNull()
    expect(fallbackHotelsMatch?.[0] ?? "").not.toContain("images.unsplash.com")

    const homeSearchHeroSrc = readWebFile(
      "components/public/home/home-search-hero.tsx"
    )
    const heroSliderSrc = readWebFile("components/public/hero-slider.tsx")
    expect(homeSearchHeroSrc).not.toContain("images.unsplash.com")
    expect(heroSliderSrc).not.toContain("images.unsplash.com")
  })

  it("Spec 0053 AC-2 (covers: AC-2): restricts Marcellus font-display (preload: false, font-normal) to wordmarks only", () => {
    const layoutSrc = readWebFile("app/layout.tsx")
    expect(layoutSrc).toMatch(
      /Marcellus\(\{[\s\S]*?preload:\s*false[\s\S]*?\}\)/
    )

    const publicPagesAndModules = [
      "app/(public)/about/page.tsx",
      "app/not-found.tsx",
      "components/planner/custom-journey-builder.tsx",
      "components/seo/guides-hub-view.tsx",
    ]
    for (const relPath of publicPagesAndModules) {
      expect(readWebFile(relPath)).not.toContain("font-display")
    }

    const publicRouteFiles = collectFilesRecursive(
      path.resolve(WEB_ROOT, "app/(public)")
    )
    expect(publicRouteFiles.length).toBeGreaterThan(0)
    for (const filePath of publicRouteFiles) {
      expect(readFileSync(filePath, "utf8")).not.toContain("font-display")
    }

    const wordmarkFiles = [
      "components/layout/public-header.tsx",
      "components/layout/public-footer.tsx",
      "components/layout/admin-sidebar.tsx",
    ]
    for (const relPath of wordmarkFiles) {
      const src = readWebFile(relPath)
      expect(src).toContain("font-display")
      expect(src).toMatch(
        /wordmark[^\n]*font-display[^\n]*font-normal|font-display[^\n]*font-normal[^\n]*wordmark/
      )
    }
  })

  it("Spec 0053 AC-3 (covers: AC-3): enforces Petrol Teal theme tokens, zero legacy emerald/red utilities, and >= 4.5 WCAG AA gold-text contrast", () => {
    const globalsCss = readWebFile("app/globals.css")
    expect(globalsCss).toContain("--background: oklch(0.982 0.004 95)")
    expect(globalsCss).toContain("--haramain-pattern-petrol")
    expect(globalsCss).not.toContain("--haramain-pattern-emerald")

    const badgeSrc = readWebFile("components/ui/badge.tsx")
    expect(badgeSrc).not.toMatch(/\bred-/)

    const notFoundSrc = readWebFile("app/not-found.tsx")
    expect(notFoundSrc).not.toContain("text-emerald-")
    expect(notFoundSrc).toContain("Return to Homepage")

    const facetSpokeSrc = readWebFile(
      "components/seo/umrah-facet-spoke-view.tsx"
    )
    expect(facetSpokeSrc).not.toContain("hover:bg-gold-light")
    expect(facetSpokeSrc).not.toContain("persuade-emerald")

    const publicPageHeroSrc = readWebFile(
      "components/public/public-page-hero.tsx"
    )
    expect(publicPageHeroSrc).toContain('"persuade-petrol"')

    const contrastOnCanvas = wcagContrastRatio("#8A6420", "#FAF9F6")
    const contrastOnWhite = wcagContrastRatio("#8A6420", "#FFFFFF")
    expect(contrastOnCanvas).toBeGreaterThanOrEqual(4.5)
    expect(contrastOnWhite).toBeGreaterThanOrEqual(4.5)
  })

  it("Spec 0053 AC-4 (covers: AC-4): locks BRAND_COLORS to Petrol Teal and eliminates legacy green/ivory hexes from cards, emails, QR & vouchers", () => {
    expect(BRAND_COLORS).toMatchObject({
      petrolDeep: "#0A2433",
      petrolAccent: "#11374B",
      warmCanvas: "#FAF9F6",
      champagneGold: "#D4B06A",
      accessibleGoldText: "#8A6420",
    })

    const legacyHexRegex = /#(?:0A3622|FAF7F0|FAF6EE|C5A059|0F5132|072719)\b/i

    const targetFiles = [
      "lib/seo/og-card.tsx",
      "lib/security/mailer.ts",
      "lib/seo/google-review-qr.ts",
      "lib/social/normalize-media.ts",
      "app/global-error.tsx",
      "app/(public)/voucher/[token]/page.tsx",
      "app/admin/(dashboard)/applications/[id]/voucher/page.tsx",
      "components/admin/settings/local-authority-kit-card.tsx",
    ]
    for (const relPath of targetFiles) {
      const src = readWebFile(relPath)
      expect(src).not.toMatch(legacyHexRegex)
    }
  })

  it("Spec 0053 AC-5 (covers: AC-5): keeps web/DESIGN.md synced with root DESIGN.md and documents OD-15 + #0A2433 in CONSTITUTION.md", () => {
    const webDesignPath = path.resolve(WEB_ROOT, "DESIGN.md")
    const rootDesignPath = path.resolve(WEB_ROOT, "../DESIGN.md")
    const webDesignContent = readFileSync(webDesignPath, "utf8")

    if (existsSync(rootDesignPath)) {
      const webHash = createHash("sha256")
        .update(webDesignContent)
        .digest("hex")
      const rootHash = createHash("sha256")
        .update(readFileSync(rootDesignPath, "utf8"))
        .digest("hex")
      expect(webHash).toBe(rootHash)
    }

    const forbiddenDesignStrings = [
      "#0A3622",
      "#FAF7F0",
      "#C5A059",
      "Playfair Display",
      "Plus Jakarta Sans",
    ]
    for (const legacyToken of forbiddenDesignStrings) {
      expect(webDesignContent).not.toContain(legacyToken)
    }

    const constitutionSrc = readWebFile("docs/CONSTITUTION.md")
    expect(constitutionSrc).toContain("OD-15")
    expect(constitutionSrc).toContain("#0A2433")
  })

  it("Spec 0053 AC-6 (covers: AC-6): restrains WhatsApp FAB & header Custom Umrah CTA on duplicate routes and avoids hardcoded wa.me in error.tsx", () => {
    const fabSrc = readWebFile("components/layout/whatsapp-fab.tsx")
    expect(fabSrc).not.toContain("animate-ping")
    expect(fabSrc).toContain('data-wa-self-tracked="true"')

    for (const hiddenRoute of [
      "/custom-umrah",
      "/contact",
      "/voucher",
      "/voucher/tok_abc",
      "/documents",
      "/documents/tok_abc",
      "/quote",
      "/quote/tok_abc",
    ]) {
      mockNavigationState.pathname = hiddenRoute
      const fabHtml = renderToStaticMarkup(React.createElement(WhatsAppFab))
      expect(fabHtml).toBe("")
    }

    mockNavigationState.pathname = "/"
    const visibleFabHtml = renderToStaticMarkup(
      React.createElement(WhatsAppFab)
    )
    expect(visibleFabHtml).toContain('data-wa-surface="fab"')
    expect(visibleFabHtml).toContain('data-wa-self-tracked="true"')
    expect(visibleFabHtml).not.toContain("animate-ping")

    mockNavigationState.pathname = "/custom-umrah"
    const customBuilderHeaderHtml = renderToStaticMarkup(
      React.createElement(PublicHeader)
    )
    expect(customBuilderHeaderHtml).not.toContain("Plan Custom Umrah")

    mockNavigationState.pathname = "/"
    const homeHeaderHtml = renderToStaticMarkup(
      React.createElement(PublicHeader)
    )
    expect(homeHeaderHtml).toContain("Plan Custom Umrah")

    const errorSrc = readWebFile("app/error.tsx")
    expect(errorSrc).not.toContain("wa.me/923274029701")
  })

  it("Spec 0053 AC-7 (covers: AC-7): extractWhatsAppClickTelemetry parses data-wa-* attributes, honors self-tracking opt-out, and skips non-WhatsApp links", () => {
    const fullPayload = extractWhatsAppClickTelemetry(
      makeFakeAnchor({
        href: "https://wa.me/923274029701?text=Salam",
        "data-wa-surface": "package_card",
        "data-wa-city": "LHE",
        "data-wa-package": "15-days-economy-umrah",
      }),
      "/umrah-packages"
    )
    expect(fullPayload).toEqual({
      surface: "package_card",
      city_code: "LHE",
      package_slug: "15-days-economy-umrah",
    })

    const selfTracked = extractWhatsAppClickTelemetry(
      makeFakeAnchor({
        href: "https://wa.me/923274029701",
        "data-wa-surface": "fab",
        "data-wa-self-tracked": "true",
      }),
      "/"
    )
    expect(selfTracked).toBeNull()

    const nonWhatsApp = extractWhatsAppClickTelemetry(
      makeFakeAnchor({
        href: "https://alramlahtravels.com/umrah-packages",
        "data-wa-surface": "hero_cta",
      }),
      "/"
    )
    expect(nonWhatsApp).toBeNull()

    const fallbackPayload = extractWhatsAppClickTelemetry(
      makeFakeAnchor({
        href: "https://api.whatsapp.com/send?phone=923274029701",
      }),
      "/hotels/makkah"
    )
    expect(fallbackPayload).toEqual({
      surface: "/hotels/makkah",
      city_code: null,
      package_slug: null,
    })
  })

  it("Spec 0053 AC-8 (covers: AC-8): wires PostHogPublicProvider & NotFoundTracker on app/not-found.tsx and gates not_found_viewed & hotel quote events", () => {
    const notFoundSrc = readWebFile("app/not-found.tsx")
    expect(notFoundSrc).toContain("<PostHogPublicProvider />")
    expect(notFoundSrc).toContain("<NotFoundTracker />")

    const captured: Array<{ name: string; props?: Record<string, unknown> }> =
      []
    const prevWindow = globalThis.window

    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        writable: true,
        value: {
          location: { pathname: "/missing-page" },
          sessionStorage: { getItem: () => null },
        },
      })

      registerPublicAnalyticsCaptureHandler((name, props) => {
        captured.push({ name, props })
      })

      const publicNotFoundOk = trackPublicEvent("not_found_viewed", {
        pathname: "/missing-page",
        has_referrer: false,
      })
      expect(publicNotFoundOk).toBe(true)

      const drawerOpenedOk = trackPublicEvent("hotel_quote_drawer_opened", {
        hotel_slug: "fairmont-makkah-clock-royal-tower",
        city: "makkah",
      })
      expect(drawerOpenedOk).toBe(true)

      const drawerSubmittedOk = trackPublicEvent("hotel_quote_submitted", {
        hotel_slug: "fairmont-makkah-clock-royal-tower",
        city: "makkah",
        nights: 7,
        travellers: 4,
      })
      expect(drawerSubmittedOk).toBe(true)

      expect(captured.map((entry) => entry.name)).toEqual([
        "not_found_viewed",
        "hotel_quote_drawer_opened",
        "hotel_quote_submitted",
      ])

      Object.defineProperty(globalThis, "window", {
        configurable: true,
        writable: true,
        value: {
          location: { pathname: "/admin/missing" },
          sessionStorage: { getItem: () => null },
        },
      })
      expect(
        trackPublicEvent("not_found_viewed", {
          pathname: "/admin/missing",
          has_referrer: false,
        })
      ).toBe(false)

      Object.defineProperty(globalThis, "window", {
        configurable: true,
        writable: true,
        value: {
          location: { pathname: "/documents/tok_123" },
          sessionStorage: { getItem: () => null },
        },
      })
      expect(
        trackPublicEvent("not_found_viewed", {
          pathname: "/documents/tok_123",
          has_referrer: true,
        })
      ).toBe(false)
    } finally {
      if (prevWindow === undefined) {
        Reflect.deleteProperty(globalThis, "window")
      } else {
        Object.defineProperty(globalThis, "window", {
          configurable: true,
          writable: true,
          value: prevWindow,
        })
      }
    }
  })

  it("Spec 0053 AC-9 (covers: AC-9): isAnalyticsAllowedHost permits only canonical production hosts unless allowLocal is set", () => {
    expect(isAnalyticsAllowedHost("alramlahtravels.com")).toBe(true)
    expect(isAnalyticsAllowedHost("www.alramlahtravels.com")).toBe(true)
    expect(isAnalyticsAllowedHost("al-ramlah-travels.vercel.app")).toBe(false)
    expect(isAnalyticsAllowedHost("preview-xyz.vercel.app")).toBe(false)
    expect(isAnalyticsAllowedHost("localhost")).toBe(false)
    expect(isAnalyticsAllowedHost("localhost", true)).toBe(true)
    expect(isAnalyticsAllowedHost("")).toBe(false)
    expect(isAnalyticsAllowedHost(null)).toBe(false)
  })

  it("Spec 0053 AC-10 (covers: AC-10): Sentry monitoring tunnel enforces MAX_SENTRY_ENVELOPE_BYTES === 1 MB (200 on 400 KB, 413 on 1 MB + 64 B)", async () => {
    expect(MAX_SENTRY_ENVELOPE_BYTES).toBe(1024 * 1024)

    const prevPublicDsn = process.env.NEXT_PUBLIC_SENTRY_DSN
    const prevServerDsn = process.env.SENTRY_DSN
    try {
      process.env.NEXT_PUBLIC_SENTRY_DSN =
        "https://pubKey73@o45000.ingest.us.sentry.io/987654"

      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(new Response("{}", { status: 200 }))

      const header =
        '{"dsn":"https://pubKey73@o45000.ingest.us.sentry.io/987654"}\n{"type":"event"}\n'
      const pad400Kb = "a".repeat(
        400 * 1024 - Buffer.byteLength(header, "utf8")
      )
      const valid400KbEnvelope = `${header}${pad400Kb}`

      const validRes = await postMonitoringTunnel(
        new NextRequest("https://alramlahtravels.com/api/monitoring", {
          method: "POST",
          body: valid400KbEnvelope,
        })
      )
      expect(validRes.status).toBe(200)
      expect(fetchSpy).toHaveBeenCalledTimes(1)

      const oversizedEnvelope = "b".repeat(MAX_SENTRY_ENVELOPE_BYTES + 64)
      const oversizedRes = await postMonitoringTunnel(
        new NextRequest("https://alramlahtravels.com/api/monitoring", {
          method: "POST",
          body: oversizedEnvelope,
        })
      )
      expect(oversizedRes.status).toBe(413)
      const oversizedBody = (await oversizedRes.json()) as { error?: string }
      expect(oversizedBody.error).toContain("1 MB")
    } finally {
      if (prevPublicDsn === undefined) {
        delete process.env.NEXT_PUBLIC_SENTRY_DSN
      } else {
        process.env.NEXT_PUBLIC_SENTRY_DSN = prevPublicDsn
      }
      if (prevServerDsn === undefined) {
        delete process.env.SENTRY_DSN
      } else {
        process.env.SENTRY_DSN = prevServerDsn
      }
      vi.restoreAllMocks()
    }
  })

  it("captures phone_cta_clicked, non-PII contact_copied, WaMe page attribution context, Sentry dev-noise muting, and legacy GSC 308 redirects", () => {
    expect(
      extractPhoneClickTelemetry(
        makeFakeAnchor({
          href: "tel:+923274029701",
          "data-call-surface": "header_call",
        }),
        "/"
      )
    ).toEqual({
      surface: "header_call",
      desk_line: "primary",
      city_code: null,
    })

    expect(
      extractPhoneClickTelemetry(
        makeFakeAnchor({
          href: "tel:0319-6733088",
        }),
        "/contact"
      )
    ).toEqual({
      surface: "/contact",
      desk_line: "secondary",
      city_code: null,
    })

    expect(
      extractPhoneClickTelemetry(
        makeFakeAnchor({
          href: "tel:+923274029701",
          "data-call-self-tracked": "true",
        }),
        "/"
      )
    ).toBeNull()

    expect(classifyCopiedContactTarget("+92 327 4029701")).toBe("call_number")
    expect(classifyCopiedContactTarget("0319-6733088")).toBe("call_number")
    expect(
      classifyCopiedContactTarget(
        "Office No. 38, New Super Town, Askari 10, Lahore Cantt"
      )
    ).toBe("office_address")
    expect(classifyCopiedContactTarget("15 days Umrah package")).toBeNull()

    // Ensure sanitizePublicAnalyticsProperties preserves all new keys (zero FORBIDDEN_ANALYTICS_PROP_KEY_REGEX collisions)
    expect(
      sanitizePublicAnalyticsProperties({
        surface: "/contact",
        desk_line: "primary",
        city_code: "LHE",
      })
    ).toEqual({
      surface: "/contact",
      desk_line: "primary",
      city_code: "LHE",
    })
    expect(
      sanitizePublicAnalyticsProperties({
        surface: "/contact",
        copied_target: "call_number",
      })
    ).toEqual({
      surface: "/contact",
      copied_target: "call_number",
    })

    const enrichedWa = enrichWaMeHrefWithPageContext(
      "https://wa.me/923274029701?text=Assalamu%20Alaikum",
      "/hotels/makkah/mira-shaeb",
      { utmSource: "google", utmMedium: "organic" }
    )
    expect(decodeURIComponent(enrichedWa)).toContain(
      "[Via: /hotels/makkah/mira-shaeb"
    )
    // Idempotent when already enriched
    expect(
      enrichWaMeHrefWithPageContext(enrichedWa, "/hotels/makkah/mira-shaeb", {
        utmSource: "google",
      })
    ).toBe(enrichedWa)

    // Sentry dev-noise filter
    expect(
      isSentryCaptureEnabled({ nodeEnv: "development", vercelEnv: undefined })
    ).toBe(false)
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "development",
        forceDevFlag: "1",
      })
    ).toBe(true)
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "production",
        vercelEnv: "production",
      })
    ).toBe(true)
    expect(
      isSentryCaptureEnabled({
        nodeEnv: "development",
        vercelEnv: "preview",
      })
    ).toBe(true)

    // GSC 308 redirect coverage
    expect(
      resolveLegacyUmrahFacetRedirectPath("from-lahore", "economy-Economy")
    ).toBe("/umrah-packages/from-lahore/economy")
    expect(
      resolveLegacyUmrahFacetRedirectPath("from-islamabad", "economy-Economy")
    ).toBe("/umrah-packages/from-islamabad/economy")
    expect(resolveLegacyUmrahFacetRedirectPath("from-lahore", "14-days")).toBe(
      "/umrah-packages/from-lahore/15-days"
    )
    expect(
      resolveLegacyUmrahFacetRedirectPath("from-lahore", "15-days")
    ).toBeNull()

    const rktRedirect = proxy(
      new NextRequest(
        "https://alramlahtravels.com/group-tickets/peshawar-to-rkt"
      )
    )
    expect(rktRedirect.status).toBe(308)
    expect(rktRedirect.headers.get("location")).toBe(
      "https://alramlahtravels.com/group-tickets/peshawar-to-ras-al-khaimah"
    )

    const guideOgRedirect = proxy(
      new NextRequest(
        "https://alramlahtravels.com/guides/nusuk-rawdah-permit-booking-guide-pakistani-pilgrims/opengraph-image"
      )
    )
    expect(guideOgRedirect.status).toBe(308)
    expect(guideOgRedirect.headers.get("location")).toBe(
      "https://alramlahtravels.com/brand/og-share-1200x630.png"
    )

    // Cleaned Makkah hotel slugs + 308 redirects
    expect(slugifyHotelName("Rawafed Al Asmiah Shuttle Hotel")).toBe(
      "rawafed-al-asimah-hotel"
    )
    expect(formatCuratedSpokeHotelName("Rawafed Al Asmiah Shuttle Hotel")).toBe(
      "Rawafed Al Asimah Hotel"
    )
    expect(slugifyHotelName("Hotel Number One 3")).toBe("number-one-hotel-3")
    expect(formatCuratedSpokeHotelName("Hotel Number One 3")).toBe(
      "Number One Hotel 3"
    )
    expect(slugifyHotelName("Fundaq Haris Mohad Ba Haris")).toBe(
      "haris-mohammed-baharith-hotel"
    )
    expect(formatCuratedSpokeHotelName("Fundaq Haris Mohad Ba Haris")).toBe(
      "Haris Mohammed Baharith Hotel"
    )

    const oldHotelRedirect = proxy(
      new NextRequest(
        "https://alramlahtravels.com/hotels/makkah/rawafed-al-asmiah-shuttle-hotel"
      )
    )
    expect(oldHotelRedirect.status).toBe(308)
    expect(oldHotelRedirect.headers.get("location")).toBe(
      "https://alramlahtravels.com/hotels/makkah/rawafed-al-asimah-hotel"
    )

    // National duration metadata & copy sanity (zero "Live PKR", zero "PKR ... in PKR", zero "…")
    const dur7 = UMRAH_DURATION_FACETS.find((d) => d.slug === "7-days")!
    const emptyLahore7Meta = buildUmrahFacetSeoMetadata({
      gateway: ALL_PAKISTAN_GATEWAY_CITIES.lahore,
      facet: dur7,
      canonicalPath: "/umrah-packages/from-lahore/7-days",
      shouldIndex: true,
      stats: {
        matchingFlightsCount: 0,
        matchingCombinationsCount: 0,
        lowestQuadPkr: null,
        highestPkr: null,
        carrierNames: [],
        closestMakkahMeters: null,
      },
    })
    expect(String(emptyLahore7Meta.description)).not.toContain("Live PKR")
    expect(String(emptyLahore7Meta.description)).not.toContain("…")
    expect(String(emptyLahore7Meta.description).length).toBeGreaterThanOrEqual(
      150
    )
    expect(String(emptyLahore7Meta.description).length).toBeLessThanOrEqual(160)

    const dur15 = UMRAH_DURATION_FACETS.find((d) => d.slug === "15-days")!
    const national15Meta = buildNationalUmrahDurationSeoMetadata({
      facet: dur15,
      canonicalPath: "/umrah-packages/15-days",
      stats: {
        matchingFlightsCount: 12,
        matchingCombinationsCount: 180,
        lowestQuadPkr: 232_199,
        highestPkr: 410_000,
        carrierNames: ["Saudia"],
        closestMakkahMeters: 150,
      },
    })
    const natTitle =
      typeof national15Meta.title === "object" &&
      national15Meta.title &&
      "absolute" in national15Meta.title
        ? String(national15Meta.title.absolute)
        : String(national15Meta.title ?? "")
    expect(natTitle).toBe(
      "15 Days Umrah Package from Pakistan Price | Al Ramlah"
    )
    expect(natTitle.length).toBeGreaterThanOrEqual(50)
    expect(natTitle.length).toBeLessThanOrEqual(60)
    expect(String(national15Meta.description)).not.toContain("…")
    expect(String(national15Meta.description).length).toBeGreaterThanOrEqual(
      150
    )
    expect(String(national15Meta.description).length).toBeLessThanOrEqual(160)

    expect(resolveLegacyNationalUmrahDurationRedirectPath("14-days")).toBe(
      "/umrah-packages/15-days"
    )
    expect(resolveLegacyNationalUmrahDurationRedirectPath("15-days")).toBeNull()
  })
})
