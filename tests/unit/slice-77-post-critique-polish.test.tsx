// covers: AC-1, AC-2, AC-3, AC-4, AC-5, AC-6
import "../setup/hermetic-env"
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

const { mockUsePathname } = vi.hoisted(() => ({
  mockUsePathname: vi.fn(() => "/"),
}))

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

import { PublicHeader } from "@/components/layout/public-header"
import { HomeSearchHero } from "@/components/public/home/home-search-hero"
import { GuidesHubView } from "@/components/seo/guides-hub-view"
import { Progress } from "@/components/ui/progress"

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

describe("Slice 77 (Spec 0057): Public Storefront Post-Critique Polish", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("renders a transparent fixed PublicHeader on / and solid sticky on inner routes, with HomeSearchHero CLS height and top clearance (superseded by Spec 0060 AC-1)", () => {
    const headerSource = readWebFile("components/layout/public-header.tsx")
    expect(headerSource).toContain("fixed inset-x-0 top-0")
    expect(headerSource).toContain("sticky top-0")
    expect(headerSource).toContain("isHome")
    expect(headerSource).toContain("bg-transparent")
    expect(headerSource).toContain("bg-sidebar/95")
    expect(headerSource).not.toContain("transition-all")

    mockUsePathname.mockReturnValue("/")
    const homeHeaderHtml = renderToStaticMarkup(<PublicHeader />)
    expect(homeHeaderHtml).toContain("fixed inset-x-0 top-0")
    expect(homeHeaderHtml).toContain("bg-transparent")

    mockUsePathname.mockReturnValue("/umrah-packages")
    const innerHeaderHtml = renderToStaticMarkup(<PublicHeader />)
    expect(innerHeaderHtml).toContain("sticky top-0")
    expect(innerHeaderHtml).toContain("bg-sidebar")
    expect(innerHeaderHtml).not.toContain("bg-transparent")
    mockUsePathname.mockReturnValue("/")

    const heroSource = readWebFile("components/public/home/home-search-hero.tsx")
    expect(heroSource).toContain("min-h-[680px]")
    expect(heroSource).toContain("pt-28")
    expect(heroSource).not.toContain("pt-30")

    const heroHtml = renderToStaticMarkup(<HomeSearchHero />)
    expect(heroHtml).toContain("min-h-[680px]")
    expect(heroHtml).toContain("pt-28")
    expect(heroHtml).not.toContain("pt-30")
  })

  it("enforces plain-English copy, natural hotel location grammar, guide count breakdown, and singular/plural seat labels across all 7 files (covers: AC-2)", () => {
    const contactSource = readWebFile("app/(public)/contact/page.tsx")
    expect(contactSource).toContain("Direct international dialing supported")
    expect(contactSource).toContain("Written reply within 24 hours")
    expect(contactSource).not.toContain("E.164")
    expect(contactSource).not.toContain("response SLA")

    const homeSource = readWebFile("app/(public)/page.tsx")
    expect(homeSource).toContain("Maktab guidance")
    expect(homeSource).not.toContain("Guided guidance")
    expect(homeSource).toContain("opacity-10")

    const guidesHubSource = readWebFile("components/seo/guides-hub-view.tsx")
    expect(guidesHubSource).toContain("featured")
    expect(guidesHubSource).toContain("by topic")
    expect(guidesHubSource).not.toContain("&lt;= 30d")

    const guidesHtml = renderToStaticMarkup(
      <GuidesHubView
        visaRates={[]}
        lahoreLowestPackagePkr={285000}
        lahoreUpcomingFlightsCount={4}
      />
    )
    expect(guidesHtml).toContain("3 featured, 12 by topic")
    expect(guidesHtml).toContain("≤ 30d")

    const hotelSpokeSource = readWebFile(
      "components/seo/hotel-detail-spoke-view.tsx"
    )
    expect(hotelSpokeSource).toContain("function formatHotelLocationClause")
    expect(hotelSpokeSource).toContain("text-pretty")
    expect(hotelSpokeSource).not.toContain("located ${formattedDistance}")

    const seatPluralFiles = [
      "app/(public)/page.tsx",
      "app/(public)/umrah-packages/[slug]/page.tsx",
      "components/public/booking/umrah-option-booking-drawer.tsx",
      "components/public/group-booking-modal.tsx",
      "components/public/umrah-package-card.tsx",
      "components/public/umrah/umrah-flight-board.tsx",
      "components/seo/umrah-departures-schedule.tsx",
    ] as const

    for (const relPath of seatPluralFiles) {
      const source = readWebFile(relPath)
      expect(source, `${relPath} must handle singular/plural seat copy`).toMatch(
        /===\s*1\s*\?\s*["']seat["']\s*:\s*["']seats["']/
      )
      expect(
        source,
        `${relPath} must not hardcode plural seats left/open`
      ).not.toMatch(/\$\{[^}]+\}\s+seats\s+(?:left|open)/)
      expect(
        source,
        `${relPath} must not hardcode JSX plural seats left/open`
      ).not.toMatch(/\}\s*(?:\{" "\})?\s*seats\s+(?:left|open)/)
    }
  })

  it("places /group-tickets explorer above Popular Flight Corridors and formats baggage, times, and date scroll chevron cleanly (covers: AC-3)", () => {
    const groupTicketsPageSource = readWebFile(
      "app/(public)/group-tickets/page.tsx"
    )
    const explorerIndex = groupTicketsPageSource.indexOf(
      "<GroupTicketsExplorer"
    )
    const corridorsIndex = groupTicketsPageSource.indexOf(
      "Popular Flight Corridors"
    )
    expect(explorerIndex).toBeGreaterThan(-1)
    expect(corridorsIndex).toBeGreaterThan(-1)
    expect(explorerIndex).toBeLessThan(corridorsIndex)
    expect(groupTicketsPageSource).toContain("popularCorridors.slice(0, 4)")
    expect(groupTicketsPageSource).toContain("<details")
    expect(groupTicketsPageSource).toContain("export const revalidate = 1800")

    const ticketDisplaySource = readWebFile(
      "lib/domain/group-ticket-display.ts"
    )
    const weeklyFareStripSource = readWebFile(
      "components/public/group-tickets/weekly-fare-strip.tsx"
    )
    expect(ticketDisplaySource).toContain("function formatTicketBaggageLabel")
    expect(ticketDisplaySource).toContain("function formatFlightTime")
    expect(ticketDisplaySource).toContain("kg checked")
    expect(ticketDisplaySource).toContain("kg cabin")

    const scrollRightMatch =
      /aria-label="Scroll dates right"[\s\S]{0,260}className="([^"]+)"/.exec(
        weeklyFareStripSource
      )
    expect(scrollRightMatch).not.toBeNull()
    expect(scrollRightMatch?.[1] ?? "").toContain("shrink-0")
    expect(scrollRightMatch?.[1] ?? "").not.toContain("absolute")
  })

  it("restores primary CTA contrast and hotel distance on UmrahFlightBoard and trims hotel card chip bloat (covers: AC-4)", () => {
    const flightBoardSource = readWebFile(
      "components/public/umrah/umrah-flight-board.tsx"
    )
    expect(flightBoardSource).toMatch(
      /bg-primary text-primary-foreground[\s\S]{0,260}View Hotel Options/
    )
    expect(flightBoardSource).toContain("previewMakkahDistance")
    expect(flightBoardSource).toContain("formatPublicHotelDistanceLabel")

    const hotelsExplorerSource = readWebFile(
      "components/public/hotels-city-explorer.tsx"
    )
    const occupancyDiningBlockMatch =
      /<p className="text-xs leading-relaxed text-muted-foreground">[\s\S]{0,600}Occupancy:[\s\S]{0,400}Dining:[\s\S]{0,300}<\/p>/.exec(
        hotelsExplorerSource
      )
    expect(occupancyDiningBlockMatch).not.toBeNull()
    expect(occupancyDiningBlockMatch?.[0] ?? "").not.toContain("border")
    expect(occupancyDiningBlockMatch?.[0] ?? "").not.toContain("rounded-md")
    expect(hotelsExplorerSource).toContain("hotel.amenities.slice(0, 3)")
  })

  it("fixes ProgressTrack overflow, mobile stepper single-row scroll, and mobile sticky bar actions on /custom-umrah (covers: AC-5)", () => {
    const progressSource = readWebFile("components/ui/progress.tsx")
    expect(progressSource).toContain("overflow-hidden")
    expect(progressSource).not.toContain("overflow-x-hidden")

    const progressHtml = renderToStaticMarkup(<Progress value={50} />)
    expect(progressHtml).toContain("overflow-hidden")
    expect(progressHtml).not.toContain("overflow-x-hidden")

    const builderSource = readWebFile(
      "components/planner/custom-journey-builder.tsx"
    )
    const stickyBarIndex = builderSource.indexOf(
      "Pinned Compact Mobile Summary Bar"
    )
    expect(stickyBarIndex).toBeGreaterThan(-1)
    const stickyBarSlice = builderSource.slice(stickyBarIndex)
    expect(stickyBarSlice).toContain("Live Rate")
    expect(stickyBarSlice).toContain("View summary")
    expect(stickyBarSlice).toContain("Continue")

    const stepperSource = readWebFile("components/planner/wizard-stepper.tsx")
    expect(stepperSource).toContain("flex-nowrap overflow-x-auto")
  })

  it("enforces a single <main> landmark across app/(public), zero searchParams in [slug]/page.tsx, and >= 12px public typography floor (covers: AC-6)", () => {
    const publicDir = path.resolve(WEB_ROOT, "app/(public)")
    const publicRouteFiles = collectTsFilesRecursive(publicDir)
    const filesWithMain = publicRouteFiles
      .filter((filePath) => /<main\b/.test(readFileSync(filePath, "utf8")))
      .map((filePath) => path.relative(WEB_ROOT, filePath).replace(/\\/g, "/"))

    expect(filesWithMain).toEqual(["app/(public)/layout.tsx"])

    const slugPageSource = readWebFile(
      "app/(public)/umrah-packages/[slug]/page.tsx"
    )
    expect(slugPageSource).not.toContain("searchParams")

    const typographyScanRoots = [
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
      ...typographyScanRoots.flatMap((dir) => collectTsFilesRecursive(dir)),
      ...layoutFiles,
    ]

    const sub12pxViolations: string[] = []
    for (const filePath of filesToScan) {
      const content = readFileSync(filePath, "utf8")
      if (/text-\[(?:10|11)px\]/.test(content)) {
        sub12pxViolations.push(
          path.relative(WEB_ROOT, filePath).replace(/\\/g, "/")
        )
      }
    }
    expect(sub12pxViolations).toEqual([])
  })
})
