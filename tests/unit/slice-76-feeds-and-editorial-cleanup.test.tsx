// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7
import "../setup/hermetic-env"
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

const mockSubmitPublicContactInquiryAction = vi.hoisted(() => vi.fn())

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

vi.mock("@/app/actions/applications", () => ({
  submitPublicContactInquiryAction: mockSubmitPublicContactInquiryAction,
}))

import { ContactSection } from "@/components/public/contact-section"
import { HomeSearchHero } from "@/components/public/home/home-search-hero"
import { GuidesHubView } from "@/components/seo/guides-hub-view"
import { GuidesVisaSpokeView } from "@/components/seo/guides-visa-view"
import { UMRAH_AUTHORITY_GUIDES } from "@/lib/seo/guides-catalog"
import {
  formatAirlineShortName,
  formatPublicHotelDistanceLabel,
} from "@/lib/umrah/display-formatters"

const WEB_ROOT = process.cwd()

function readWebFile(relPath: string): string {
  return readFileSync(path.resolve(WEB_ROOT, relPath), "utf8")
}

function collectTsFilesRecursive(
  dirPath: string,
  out: string[] = []
): string[] {
  const entries = readdirSync(dirPath)
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry)
    const stats = statSync(fullPath)
    if (stats.isDirectory()) {
      collectTsFilesRecursive(fullPath, out)
    } else if (/\.(?:ts|tsx)$/.test(entry)) {
      out.push(fullPath)
    }
  }
  return out
}

describe("Slice 76 (Spec 0056): Package Feeds, Home Hero & Editorial Spoke Cleanup", () => {
  afterEach(() => {
    mockSubmitPublicContactInquiryAction.mockReset()
    vi.restoreAllMocks()
  })

  it("streams /group-tickets above the fold with visible <h1>, 4-card corridor row, disclosure toggle, Seat/Seats copy & 3-col mobile sort (covers: AC-1)", () => {
    const pageSource = readWebFile("app/(public)/group-tickets/page.tsx")
    const explorerSource = readWebFile(
      "components/public/group-tickets-explorer.tsx"
    )

    const pageHeaderSource = readWebFile(
      "components/public/public-page-header.tsx"
    )

    // Visible <h1> (not sr-only) via unified PublicPageHeader + 1 visible row of 4 corridors + <details> disclosure
    expect(pageSource).toContain("export const revalidate = 1800")
    expect(pageSource).toContain("getPopularPublicTicketCorridors(36)")
    expect(pageSource).toContain("popularCorridors.slice(0, 4)")
    expect(pageSource).toContain("popularCorridors.slice(4)")
    expect(pageSource).toContain("<details")
    expect(pageSource).toContain("<PublicPageHeader")
    expect(pageSource).toContain("Confirmed Group Air Tickets Pakistan")
    const h1Match = /<h1\b([^>]*)>[\s\S]*?<\/h1>/.exec(pageHeaderSource)
    expect(h1Match).not.toBeNull()
    expect(h1Match?.[1] ?? "").not.toContain("sr-only")

    const flightCardSource = readWebFile(
      "components/public/group-tickets/flight-card.tsx"
    )

    // Singular/plural Seat vs Seats copy + 4-tab sort bar + CWV/INP guards
    expect(flightCardSource).toMatch(
      /seats === 1[\s\S]*?"Seat"[\s\S]*?"Seats"/
    )
    expect(flightCardSource).toContain("Left")
    expect(flightCardSource).toContain("Open")
    expect(explorerSource).toContain("const PAGE_BATCH_SIZE = 20")
    expect(explorerSource).toContain("startTransition")
    expect(explorerSource).toContain("useDeferredValue")
    expect(explorerSource).toContain("cardsContainerRef")

    // 4-tab sort segmented control uses grid-cols-2 sm:grid-cols-4 without stacking to grid-cols-1
    const sortBarMatch =
      /className="([^"]*sm:grid-cols-4[^"]*)"[\s\S]{0,700}best_value[\s\S]{0,300}lowest_fare/.exec(
        explorerSource
      )
    expect(sortBarMatch).not.toBeNull()
    expect(sortBarMatch?.[1] ?? "").toContain("grid-cols-2")
    expect(sortBarMatch?.[1] ?? "").not.toContain("grid-cols-1")
  })

  it("cleans airline & distance display formatters and enforces 9 collapsed secondary filters, 3-chip inclusion cap & URL hydration on UmrahFlightBoard (covers: AC-2)", () => {
    expect(formatAirlineShortName("", "")).toBe("Airline TBA on ticket")
    expect(formatPublicHotelDistanceLabel("Distance Not Specified")).toBeNull()
    expect(
      formatPublicHotelDistanceLabel("  distance not specified ")
    ).toBeNull()
    expect(formatPublicHotelDistanceLabel(null)).toBeNull()
    expect(formatPublicHotelDistanceLabel("350 m")).toBe("350 m")

    const boardSource = readWebFile(
      "components/public/umrah/umrah-flight-board.tsx"
    )

    // 9 SecondaryFilterDisclosure wrappers backed by native <details>
    expect(boardSource).toContain("function SecondaryFilterDisclosure")
    expect(boardSource).toContain("<details")
    const secondaryDisclosureCalls =
      boardSource.match(/<SecondaryFilterDisclosure\b/g) ?? []
    expect(secondaryDisclosureCalls).toHaveLength(9)

    // 3-chip inclusion cap + +{n} more indicator
    expect(boardSource).toContain("combinedInclusions.slice(0, 3)")
    expect(boardSource).toContain("+{extraInclusionCount} more")

    // Mode toggle labels, schedule pending copy & distance helper
    expect(boardSource).toContain("All packages")
    expect(boardSource).toContain("Land only (no flight)")
    expect(boardSource).not.toContain("All flights")
    expect(boardSource).not.toContain("Without flight")
    expect(boardSource).toContain("Time confirmed on ticket")
    expect(boardSource).toContain("formatPublicHotelDistanceLabel")

    // Preserved hydration, INP & ephemeral nofollow contracts
    expect(boardSource).toContain("UmrahBoardUrlHydrator")
    expect(boardSource).toContain("<Suspense")
    expect(boardSource).toContain("startTransition")
    expect(boardSource).toContain("useDeferredValue")
    expect(boardSource).toContain("replaceState")
    expect(boardSource).toContain("isEphemeralDateHashPackageSlug")
    expect(boardSource).toMatch(
      /isEphemeralDateHashPackageSlug\(flight\.slug\)[\s\S]{0,80}"nofollow"/
    )
  })

  it("renders visible <h1>, 3-column link directory & disambiguated facet captions on /umrah-packages and spokes (covers: AC-3)", () => {
    const hubPageSource = readWebFile("app/(public)/umrah-packages/page.tsx")
    const categoryShellSource = readWebFile(
      "components/public/umrah/umrah-category-shell.tsx"
    )
    const spokeViewSource = readWebFile(
      "components/seo/umrah-facet-spoke-view.tsx"
    )

    const pageHeaderSource = readWebFile(
      "components/public/public-page-header.tsx"
    )

    expect(hubPageSource).toContain("export const revalidate = 1800")
    expect(hubPageSource).not.toContain("searchParams")
    expect(hubPageSource).toContain("<UmrahCategoryHeader")
    expect(categoryShellSource).toContain("<PublicPageHeader")
    const shellH1Match = /<h1\b([^>]*)>[\s\S]*?<\/h1>/.exec(pageHeaderSource)
    expect(shellH1Match).not.toBeNull()
    expect(shellH1Match?.[1] ?? "").not.toContain("sr-only")
    expect(hubPageSource).toContain("lg:grid-cols-3")
    expect(hubPageSource).toMatch(
      /href="\/custom-umrah\?preset=complete_umrah"[\s\S]{0,160}rel="nofollow"/
    )

    expect(spokeViewSource).toContain("Lowest fare across matching hotels")
    expect(spokeViewSource).toContain("Closest hotel on this route")
  })

  it("enforces >= 12px public typography floor (0 text-[10px]/text-[11px]) and keeps searchParams absent from [slug]/page.tsx (covers: AC-4)", () => {
    const scanRoots = [
      path.resolve(WEB_ROOT, "app/(public)"),
      path.resolve(WEB_ROOT, "components/public"),
      path.resolve(WEB_ROOT, "components/seo"),
      path.resolve(WEB_ROOT, "components/planner"),
    ]
    const layoutFiles = [
      path.resolve(WEB_ROOT, "components/layout/public-header.tsx"),
      path.resolve(WEB_ROOT, "components/layout/public-footer.tsx"),
      path.resolve(WEB_ROOT, "components/layout/breadcrumbs.tsx"),
    ]

    const filesToScan = [
      ...scanRoots.flatMap((dir) => collectTsFilesRecursive(dir)),
      ...layoutFiles,
    ]

    const violations: string[] = []
    for (const filePath of filesToScan) {
      const content = readFileSync(filePath, "utf8")
      if (/text-\[(?:10|11)px\]/.test(content)) {
        violations.push(path.relative(WEB_ROOT, filePath))
      }
    }
    expect(violations).toEqual([])

    const slugPageSource = readWebFile(
      "app/(public)/umrah-packages/[slug]/page.tsx"
    )
    expect(slugPageSource).not.toContain("searchParams")
  })

  it("renders responsive HomeSearchHero mobile tabs and clean land-package/distance copy on / (covers: AC-5)", () => {
    const heroHtml = renderToStaticMarkup(<HomeSearchHero />)

    expect(heroHtml).toContain("Umrah</span>")
    expect(heroHtml).toContain("Umrah Packages</span>")
    expect(heroHtml).toContain("Flights</span>")
    expect(heroHtml).toContain("Group Flights</span>")
    expect(heroHtml).toContain("Custom</span>")
    expect(heroHtml).toContain("Custom Umrah</span>")

    const heroSource = readWebFile(
      "components/public/home/home-search-hero.tsx"
    )
    expect(heroSource).toContain("All packages")
    expect(heroSource).toContain("Land only (no flight)")

    const homePageSource = readWebFile("app/(public)/page.tsx")
    expect(homePageSource).toContain("Tailored step-by-step")
    expect(homePageSource).not.toContain("5-step builder")
    expect(homePageSource).toContain("Land package")
    expect(homePageSource).toContain("From · per adult (quad/sharing)")
    expect(homePageSource).toContain("formatPublicHotelDistanceLabel")
  })

  it("deduplicates featured guides on GuidesHubView and Saudi Visa Bio checklist + Arabic parens on GuidesVisaSpokeView (covers: AC-6)", () => {
    const guidesHtml = renderToStaticMarkup(
      <GuidesHubView
        visaRates={[]}
        lahoreLowestPackagePkr={285000}
        lahoreUpcomingFlightsCount={4}
      />
    )

    const featuredGuides = UMRAH_AUTHORITY_GUIDES.filter((g) => g.featured)
    expect(featuredGuides.length).toBe(3)

    const categorySectionStart = guidesHtml.indexOf('id="cat-')
    expect(categorySectionStart).toBeGreaterThan(-1)
    const featuredSectionHtml = guidesHtml.slice(0, categorySectionStart)
    const categorySectionsHtml = guidesHtml.slice(categorySectionStart)

    for (const guide of featuredGuides) {
      expect(featuredSectionHtml).toContain(`href="/guides/${guide.slug}"`)
      expect(categorySectionsHtml).not.toContain(`href="/guides/${guide.slug}"`)
    }

    const visaHtml = renderToStaticMarkup(
      <GuidesVisaSpokeView visaRates={[]} />
    )
    expect(visaHtml).toContain('href="#saudi-bio-fingerprint-guide"')
    expect(visaHtml).toContain('id="saudi-bio-fingerprint-guide"')
    expect(visaHtml).toMatch(
      /class="whitespace-nowrap">\(<span[^>]*lang="ar"[^>]*dir="rtl"[^>]*>/
    )

    const visaSource = readWebFile("components/seo/guides-visa-view.tsx")
    expect(visaSource).not.toContain("SAUDI_BIO_QUICK_STEPS")
  })

  it("keeps /contact restrained, preserves /about E-E-A-T & GoogleReviewQrCard, defaults WhatsApp-same checkbox, and cleans ResponsiveDataTable (covers: AC-7)", () => {
    const contactPageSource = readWebFile("app/(public)/contact/page.tsx")
    expect(contactPageSource).not.toContain("<TrustEeatCredentials")
    expect(contactPageSource).not.toContain("<GoogleReviewQrCard")
    expect(contactPageSource).toContain("View full licensing")
    expect(contactPageSource).toContain('href="/about"')

    const aboutPageSource = readWebFile("app/(public)/about/page.tsx")
    expect(aboutPageSource).toContain("<TrustEeatCredentials")

    const qrCardSource = readWebFile(
      "components/public/google-review-qr-card.tsx"
    )
    expect(qrCardSource).toContain("GoogleReviewQrCard")

    const contactSectionHtml = renderToStaticMarkup(<ContactSection />)
    expect(contactSectionHtml).toContain("WhatsApp is the same as phone")
    expect(contactSectionHtml).toContain('id="c-wa-same"')
    expect(contactSectionHtml).toMatch(/<input[^>]*id="c-wa"[^>]*disabled=""/)

    const tableSource = readWebFile(
      "components/public/responsive-data-table.tsx"
    )
    expect(tableSource).toContain("toggleLabel")
    expect(tableSource).toMatch(/<Button[\s\S]*?whitespace-nowrap/)
  })
})
