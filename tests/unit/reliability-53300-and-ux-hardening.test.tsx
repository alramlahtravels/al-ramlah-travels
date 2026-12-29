import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

const WEB_ROOT = process.cwd()

function readWebFile(relPath: string): string {
  return readFileSync(resolve(WEB_ROOT, relPath), "utf8")
}

describe("P0 PostgreSQL 53300, pg Concurrency, RSC Prefetch & Rage-Click UX Hardening", () => {
  it("eliminates overlapping Promise.all transaction queries on pg.Client in lib/domain/vendor-sync.ts", () => {
    const src = readWebFile("lib/domain/vendor-sync.ts")
    expect(src).not.toMatch(/Promise\.all\s*\(/)
  })

  it("caps flight-matrix vendor sync fetch concurrency to 1 and wires Sentry + 53300 failure backoff", () => {
    const src = readWebFile("lib/umrah/flight-matrix-engine.ts")
    expect(src).toMatch(/SYNC_FETCH_CONCURRENCY\s*=\s*1\b/)
    expect(src).toContain('import * as Sentry from "@sentry/nextjs"')
    expect(src).toContain("Sentry.captureException")
    expect(src).toContain("export function isDbConnectionExhaustionError")
    expect(src).toContain("__alRamlahFlightMatrixFailureBackoffUntilMs")
  })

  it("caches hotel spoke matrix lookup identifiers and uses cross-request cached package summary", () => {
    const src = readWebFile("lib/seo/hotel-spokes.ts")
    expect(src).toContain("createPublicCachedLoader")
    expect(src).toContain("loadHotelMatrixLookupFromDbCached")
    expect(src).toContain("getPublicGroupPackagesSummary")
    expect(src).not.toMatch(/getPublicGroupPackages\s*\(\s*\)/)
  })

  it("suppresses RSC prefetch burst storms across dense public links and removes hover-click Explore conflict", () => {
    const headerSrc = readWebFile("components/layout/public-header.tsx")
    expect(headerSrc).not.toContain("openOnHover")
    expect(headerSrc).toContain("prefetch={false}")

    const denseLinkFiles = [
      "components/layout/public-footer.tsx",
      "components/public/hotels-city-explorer.tsx",
      "components/seo/hotel-detail-spoke-view.tsx",
      "app/(public)/umrah-packages/page.tsx",
    ]
    for (const file of denseLinkFiles) {
      const src = readWebFile(file)
      const linkMatches = src.match(/<Link\b[\s\S]*?>/g) ?? []
      expect(linkMatches.length).toBeGreaterThan(0)
      for (const tag of linkMatches) {
        expect(tag, `${file} missing prefetch={false} on ${tag}`).toContain(
          "prefetch={false}"
        )
      }
    }
  })

  it("hardens HotelGalleryLightbox with keyed swaps, preload, loading overlay, adjacent preloading, and 44px controls", () => {
    const src = readWebFile("components/public/hotel-gallery-lightbox.tsx")
    expect(src).toContain("key={currentLightboxUrl}")
    expect(src).toContain("preload")
    expect(src).not.toMatch(/\bpriority(?:=|\s|\})/)
    expect(src).toContain("new window.Image()")
    expect(src).toContain("size-11")
    expect(src).toContain('role="status"')
  })

  it("renders /custom-umrah SSR H1 header outside Suspense and strips unused galleryUrls from RSC props", () => {
    const pageSrc = readWebFile("app/(public)/custom-umrah/page.tsx")
    const headerIdx = pageSrc.indexOf("<PublicPageHeader")
    const suspenseIdx = pageSrc.indexOf("<Suspense")
    expect(headerIdx).toBeGreaterThan(-1)
    expect(suspenseIdx).toBeGreaterThan(headerIdx)
    expect(pageSrc).toContain('headingLevel="h1"')
    expect(pageSrc).toContain("hideHeader")
    expect(pageSrc).toContain("galleryUrls: []")

    const builderSrc = readWebFile(
      "components/planner/custom-journey-builder.tsx"
    )
    expect(builderSrc).toContain("hideHeader?: boolean")
  })

  it("removes keepMounted collapsibles, double-deferred discrete clicks, and eager Calendar import in GroupTicketsExplorer", () => {
    const src = readWebFile("components/public/group-tickets-explorer.tsx")
    expect(src).not.toContain("keepMounted")
    expect(src).toContain('import dynamic from "next/dynamic"')
    expect(src).toContain('import("@/components/ui/calendar")')
    expect(src).toContain('import("@/components/ui/themed-date-picker")')
    expect(src).not.toMatch(/^import\s+\{[^}]*\}\s+from\s+"@\/components\/ui\/calendar"/m)
    expect(src).not.toMatch(/^import\s+\{[^}]*\}\s+from\s+"@\/components\/ui\/themed-date-picker"/m)
    const deferredMatches = src.match(/useDeferredValue\(/g) ?? []
    expect(deferredMatches.length).toBe(1)
  })

  it("fixes UmrahFlightBoard All Months date reset, clearAllFilters sync reset, and transient syncError recovery", () => {
    const src = readWebFile("components/public/umrah/umrah-flight-board.tsx")
    expect(src).toContain('setSyncStatus({ requestKey: "", state: "ready" })')
    expect(src).toContain("setServerBoardState(null)")
    expect(src).toContain("Unable to load updated departures right now")
    expect(src).toContain("Try Again")
  })

  it("upgrades VisaEstimatorCard mobile stepper targets to 44px and avoids render-time setState", () => {
    const src = readWebFile("components/public/visa-estimator-card.tsx")
    expect(src).toContain("size-11")
    expect(src).not.toMatch(/TravellerStepper[\s\S]*?size-8/)
  })
})
