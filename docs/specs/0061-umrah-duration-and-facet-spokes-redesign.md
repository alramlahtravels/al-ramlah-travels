# 0061. National and City Umrah Duration and Facet Spokes Redesign

**Date**: 2026-12-20
**Status**: Accepted
**Tier**: Alpha
**Scope**: [scope.md](../scope/scope.md) Feature #85 (Slice 81)
**Constitutional Invariants**: `CONST-SEO-02`, `CONST-SEO-03`, `CONST-SEO-04`, `CONST-SEO-05`, `CONST-DOM-03`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-03`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- **Wave `81A` (Locked Duration Board Support & Facet Copy/Data Engine)**:
  - `web/components/public/umrah/umrah-flight-board.tsx`
  - `web/lib/seo/umrah-facets.ts`
- **Wave `81B` (Shared Flexible Daily-Departure Configurator & Verified Haramain Hotel Showcase)**:
  - `web/components/public/umrah/flexible-duration-showcase.tsx`
- **Wave `81C` (National Duration & City Facet Views + Route Wiring)**:
  - `web/components/seo/umrah-national-duration-spoke-view.tsx`
  - `web/components/seo/umrah-facet-spoke-view.tsx`
  - `web/app/(public)/umrah-packages/[slug]/page.tsx`
  - `web/app/(public)/umrah-packages/[slug]/[facet]/page.tsx`
- **Wave `81D` (Verification & Unit Tests)**:
  - `web/tests/unit/slice-81-umrah-duration-and-facet-redesign.test.tsx`
**UI Surface Mode**: Persuade (with Operate filtering and flexible quote configurator)

---

## Summary

Redesigns all four national Umrah duration pages (`/umrah-packages/7-days`, `/10-days`, `/15-days`, `/21-days`) and all city plus facet spoke pages (`/umrah-packages/from-[city]/[facet]`) so they match the clean single canvas design system used on `/umrah-packages`, `/group-tickets`, and `/hotels/[city]`. Every page adopts the compact single row `PublicPageHeader` with right aligned Arabic calligraphy, a clean one sentence human subtitle, and an inline duration or facet pill bar above the main content, retiring the bulky right hand Snapshot card and duplicate header buttons. When live group flights exist, the interactive `UmrahFlightBoard` appears first with locked durations excluded from active filter chip clutter and sidebar toggle walls. When zero fixed airline group blocks exist (such as `7-days` and `10-days`), an interactive daily departure configurator and real photo verified Makkah and Madinah hotel cards from the catalog replace the empty apology box and prevent dead end clicks.

---

## Context

The four national duration pages (`/umrah-packages/7-days`, `/10-days`, `/15-days`, `/21-days`) and the city facet pages (`/umrah-packages/from-lahore/15-days`, `/from-lahore/7-days`, and sibling routes) currently render a legacy two column Snapshot header, above the fold airport link grids, redundant buttons pointing to the same `/custom-umrah` URL, and robotic three column text cards at the bottom. Lead sentences also suffer from formatting defects (`((...)).` nested parentheses and `"starting at PKR ... in PKR"`).

On `15-days` and `21-days`, where dozens of active group departures exist, the oversized header and top airport cards push actual packages below the fold. Inside `UmrahFlightBoard`, passing `durations` in `initialFilters` without a `lockedDurations` prop causes up to seven dark pressed `Package length` pills to stack in the left sidebar and injects pre selected duration chips plus a `Clear all` button into the top toolbar before the visitor touches any filter.

On `7-days` and `10-days`, Pakistani consolidators rarely pre allot fixed group blocks because short trips run on daily commercial airline schedules. Rendering `0 Active` in the header, three `Custom` airport cards that link to equally empty city duration pages, and a plain beige apology box makes the agency look out of stock and lacking visual polish. Replacing that dead state with a real daily departure configurator (wired to `/custom-umrah` URL prefill parameters) alongside verified Makkah and Madinah hotels with real catalog photography turns short duration traffic into qualified custom inquiries.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Pilgrim landing on `/umrah-packages/{7,10,15,21}-days` or `/umrah-packages/from-[city]/[facet]`, I want a clean single row page header and immediate access to either live group departures or an interactive custom trip launcher without bloated Snapshot boxes or duplicate buttons.
- As a Pilgrim planning a `7-days` or `10-days` Umrah trip when no fixed group block is open, I want to pick my departure city, preferred travel date, and verified Makkah or Madinah hotel with real photos and Haram walking distances so I can open the Custom Umrah Builder prefilled in one click.
- As a Pilgrim filtering `15-days` or `21-days` group packages, I want the page duration locked cleanly without cluttering the top active filter chips, sidebar toggle pills, or `Clear all` reset behavior.
- As a Pilgrim reading trip planning details below the packages, I want concise, natural Pakistani travel English covering the Makkah and Madinah night split, active airlines, visa rules, and FAQs without dead end empty city links.

**Acceptance criteria**:
- **AC-1 (Unified Single-Row `PublicPageHeader` & Inline Switcher Strip)**: Both `UmrahNationalDurationSpokeView` and `UmrahFacetSpokeView` shall render `PublicPageHeader` in single row mode (`aside` omitted, `actions` omitted, `arabicText={BRAND_ARABIC_NAME}` right aligned, concise 1 sentence `description` free of nested `((...))` parentheses or duplicate `"PKR ... in PKR"` phrasing), followed immediately by a compact horizontal switcher bar (`All Durations | 7 Days | 10 Days | 15 Days | 21 Days` on national duration pages; sibling durations/tiers plus `All [City] Packages` on city facet pages).
- **AC-2 (First-Class `lockedDurations` in `UmrahFlightBoard`)**: `UmrahFlightBoard` shall accept an optional `lockedDurations?: ReadonlyArray<number>` prop. When `lockedDurations` is non empty, `UmrahFlightBoard` shall keep `filters.durations` locked to `lockedDurations` across URL hydration and `Clear all` resets, omit `durations` from query string serialization and top active filter chips / `activeFilterCount`, and hide the redundant `Package length` toggle group inside the desktop sidebar and mobile filter sheet.
- **AC-3 (Interactive Flexible Daily-Departure Showcase & Real Verified Hotels When `matchingFlightsCount === 0`)**: Whenever `stats.matchingFlightsCount === 0` on a national duration or city facet page, the view shall render `FlexibleDurationShowcase` above the fold instead of a `"0 Active"` badge or apology card. `FlexibleDurationShowcase` shall provide (a) an interactive configurator row (Departure Airport selector unlocked on national pages and pre locked on city pages, `ThemedDatePicker` departure date, traveler count selector, and primary CTA navigating to `/custom-umrah` with `preset=complete_umrah`, `departureCity`, `nights`, `adults`, and optional `arrivalDate`), (b) a clear visual 2 city night split strip (`Makkah` nights + `Madinah` nights + short term `<= 30d` Saudi e visa inclusion), and (c) curated real Makkah and Madinah hotel cards sourced from `getPublicHotelsCatalog()` (displaying real R2/verified `imageUrl`, star rating, Haram distance, `/hotels/{city}/[slug]` link, and a `rel="nofollow"` `/custom-umrah?...&hotelId=<uuid>` deep link, with zero stock placeholders or `/brand/og-share` banners). Whenever `stats.matchingFlightsCount > 0`, the page shall automatically render `UmrahFlightBoard` first above the fold.
- **AC-4 (Zero Dead-End Gateway Links Below the Fold)**: On `UmrahNationalDurationSpokeView`, the Departure City directory section shall sit below the primary board or flexible showcase. Gateway rows with `flightsCount > 0` shall link to `/umrah-packages/from-${citySlug}/${facet.slug}` displaying the flight count and lowest PKR fare; gateway rows with `flightsCount === 0` shall link directly to `/custom-umrah?preset=complete_umrah&departureCity=${airportCode}&nights=${facet.plannerNights}` with `rel="nofollow"` and clear `"Build custom ${airportCode} plan"` copy so visitors never land on an empty `0` flight spoke from a directory card.
- **AC-5 (Compact 2-Column Trip & Airline Summary, Plain-English Copy & 2-Column FAQs)**: Below the main inventory and city cards, both views shall replace the 3 card robotic editorial wall and full width 3 column airline table with a clean 2 column summary layout on Warm Canvas (`bg-background` with crisp `bg-card` surfaces and hairline dividers): left column covering the plain English night split, entry airport (`JED` for Makkah first, `MED` for Madinah first), and Saudi e visa / baggage essentials (preserving disambiguated lowest fare vs closest hotel notes when flights exist); right column showing compact airline fare rows with `AirlineLogo` when `airlineBreakdown.length > 0` or direct daily carrier options when `0` group blocks exist, followed by the unified 2 column `FaqAccordionClient` matching `FAQPage` JSON LD 1:1. All AI cliché headings (`"Leave Architecture"`, `"Senior Cadence"`, `"Dual-Haram Jumu'ah Balance"`, `"Room Amortization"`) in `web/lib/seo/umrah-facets.ts` shall be rewritten in natural plain English.
- **AC-6 (Preserved Schema.org, Sitemap, Robots & HallMark/WCAG Quality Floor)**: `buildNationalDurationJsonLd` and `buildProductJsonLd` (`@type: "Product"` + `AggregateOffer` only when `matchingFlightsCount > 0 && lowPrice > 0`, falling back to `@type: "Service"` without `aggregateRating`), `BreadcrumbList` JSON LD, `FAQPage` JSON LD, `rel="nofollow"` on `/custom-umrah?...` query links, `>= 12px` typography floor, single light theme tokens, `:focus-visible` and `:disabled` states, and `0` `sloplint` `FAIL`/`REFLEX` findings shall hold across all 4 national duration routes and city facet routes.

---

## Options Considered

### Option 1: Unified Results-First Shell with `lockedDurations` & Catalog-Backed `FlexibleDurationShowcase` (Chosen)

Align both `UmrahNationalDurationSpokeView` and `UmrahFacetSpokeView` onto the exact single row `PublicPageHeader` + inline pill bar pattern from `/umrah-packages` and `/group-tickets`, add `lockedDurations` to `UmrahFlightBoard`, render a real catalog backed `FlexibleDurationShowcase` whenever `matchingFlightsCount === 0`, relocate smart non dead end gateway cards below the fold, and rewrite all duration/facet copy in `lib/seo/umrah-facets.ts` into plain Pakistani travel English.

**Pros**:
- Eliminates 100% of visual drift across the entire `/umrah-packages/**` route tree (national hub, city gateways, national duration spokes, and city facet spokes).
- Turns `7-days` and `10-days` from barren `"0 Active"` dead ends into high converting, photo rich daily departure landing pages powered by real verified hotels and `PlannerUrlHydrator` deep links.
- Automatically adapts to live vendor sync data: if UpSky, TFC, or Jinnah publishes a 7 day or 10 day group block tomorrow, the route switches seamlessly to `UmrahFlightBoard` with zero code edits.

**Cons**:
- Adds one lightweight cached `getPublicHotelsCatalog()` lookup in `[slug]/page.tsx` and `[slug]/[facet]/page.tsx` when rendering `0` flight spokes (mitigated because `getPublicHotelsCatalog` is already `unstable_cache`d across public routes).

### Option 2: Show 14–15 Day Group Packages on 7-Day & 10-Day Pages

Keep a small banner at the top of `/umrah-packages/7-days` and `/10-days` and fill the page with 14 to 15 day group flights from `UmrahFlightBoard`.

**Pros**:
- Reuses `UmrahFlightBoard` even when `0` short flights exist.

**Cons**:
- Bait and switch UX and SEO mismatch: a working professional searching specifically for a 7 day Umrah package sees 15 day flights, increasing pogo sticking and hurting search intent alignment.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 (Unified Results-First Shell with `lockedDurations` & Catalog-Backed `FlexibleDurationShowcase`).

Delivers complete visual consistency across every Umrah page while matching real travel agency operations (fixed airline blocks on 15 and 21 days; daily commercial flexible packages with verified Haramain hotels on 7 and 10 days).

**Implementation skills**:
- `hallmark` (`web/.agents/skills/hallmark/SKILL.md`, `references/redesign.md`, deterministic `sloplint.mjs` verification) · `impeccable` (`web/.agents/skills/impeccable/SKILL.md`, reading `reference/craft-floor.md` immediately before UI edits) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Rationale

Visitors arriving from Google on `/umrah-packages/15-days` or `/21-days` want to compare dates, airlines, hotel distances, and PKR prices immediately in the first viewport, just as they do on `/umrah-packages` and `/group-tickets`. Visitors arriving on `/umrah-packages/7-days` or `/10-days` have high purchase intent (typically short work leave or school breaks) and need immediate reassurance that Al Ramlah Travels arranges daily departures on Saudia, PIA, Emirates, or Qatar paired with walkable Makkah and Madinah hotels. Reusing real `getPublicHotelsCatalog()` entries and `parsePlannerUrlPrefill` parameters (`preset`, `departureCity`, `arrivalDate`, `nights`, `adults`, `hotelId`) requires zero database schema changes and zero new backend endpoints while keeping every photo and fact 100% authentic.

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No Drizzle schema changes or SQL migrations required. Reuses existing `hotels` (`getPublicHotelsCatalog`), `group_packages` / `group_departures` (`getPublicUmrahMatrixSnapshot`), and `PlannerUrlPrefill` (`components/planner/planner-context.tsx`).

### API Surface (Server Actions & Route Handlers)
No new API routes or Server Actions. `UmrahFlightBoard` continues querying `/api/public/umrah-board` with `durations` locked in its request payload when `lockedDurations` is set.

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `PublicPageHeader` subtitle | 1-sentence human lead with optional lowest PKR | `getNationalUmrahDurationPageData` / `getUmrahFacetPageData` (`stats.lowestQuadPkr`, `stats.matchingFlightsCount`, `facet`) in `web/lib/seo/umrah-facets.ts` |
| Inline duration / facet bar | Active pill & sibling hrefs | `NATIONAL_UMRAH_DURATION_SLUGS` + `/umrah-packages` (`UmrahNationalDurationSpokeView`); `data.siblingFacets` + `/umrah-packages/from-${gateway.slug}` (`UmrahFacetSpokeView`) |
| `UmrahFlightBoard` locked length | `lockedDurations` day numbers | `getDurationBoundsArray(facet)` (`[5..8]`, `[9..12]`, `[13..16]`, `[17..23]`, `[24..35]`) passed via `data.boardFilters.durations` when `facet.kind === "duration"` |
| `FlexibleDurationShowcase` hotels | Top verified Makkah & Madinah hotels with real photos | `getPublicHotelsCatalog()` filtered to `Boolean(h.imageUrl)` sorted by `isFeatured` desc, `starRating` desc, `distanceMeters` asc (optional prop with graceful empty array fallback for unit tests) |
| `FlexibleDurationShowcase` CTA URL | Prefilled `/custom-umrah?...` href | Client state (`departureCity`, optional `arrivalDate` via `ThemedDatePicker`, `adults`, and `facet.plannerNights`) serialized to `PlannerUrlPrefill` params (`components/planner/planner-context.tsx:572`) |
| Smart Gateway Directory cards | City link href & status text | `data.gatewayBreakdown`: `/umrah-packages/from-${citySlug}/${facet.slug}` when `flightsCount > 0`, else `/custom-umrah?preset=complete_umrah&departureCity=${airportCode}&nights=${facet.plannerNights}` (`rel="nofollow"`) |

### Key Invariants & Security Model
- **Public Read-Only & Wholesale Redaction (`CONST-SEO-03`)**: Only `PublicHotelDto` and `UmrahBoardResultDto` public fields are serialized; zero wholesale SAR or vendor net costs ever reach RSC props or client HTML.
- **Penalty-Free JSON-LD (`CONST-SEO-04`)**: `Product` + `AggregateOffer` emitted strictly when `matchingFlightsCount > 0` and `lowestQuadPkr > 0`; `0` flight pages emit `@type: "Service"` with zero `aggregateRating`.
- **Crawl-Budget Guard (`CONST-SEO-02`)**: Every `/custom-umrah?...` link carries `rel="nofollow"`.
- **SSR & Unit-Test Compatibility**: `featuredHotels` prop on `UmrahNationalDurationSpokeView` and `UmrahFacetSpokeView` defaults to `{ makkah: [], madinah: [] }` when omitted so existing `renderToStaticMarkup` unit tests (`slice-71`) pass without modification, and `FlexibleDurationShowcase` renders deterministically on SSR without `useSearchParams()`.

---

## Build Plan

- [x] **Task 1 (`81A`)**: Add `lockedDurations?: ReadonlyArray<number>` support to `UmrahFlightBoard` (excluding locked durations from URL query serialization, top active filter chips, `activeFilterCount`, `Clear all` resets, and hiding the redundant `Package length` toggle group in desktop/mobile filter panels) and rewrite all `DURATION_EDITORIAL_PROFILES`, `heroLead` builders, and facet copy in `web/lib/seo/umrah-facets.ts` into clean plain English (fixing `((...))` and `"PKR ... in PKR"`), satisfies **AC-1**, **AC-2**, **AC-5**
- [x] **Task 2 (`81B`)**: Build `FlexibleDurationShowcase` (`web/components/public/umrah/flexible-duration-showcase.tsx`) featuring the 1-row interactive daily-departure configurator (`Departure Airport`, `ThemedDatePicker`, `Travelers`, prefilled `/custom-umrah` CTA), the visual `Makkah + Madinah` night-split strip, and real catalog hotel cards (`Makkah` & `Madinah` verified photos, Haram distance, hotel detail link, and 1-click `Select for {N}N Plan` builder prefill), satisfies **AC-3**, **AC-6**
- [x] **Task 3 (`81C`)**: Redesign `UmrahNationalDurationSpokeView` and `UmrahFacetSpokeView` onto the single-row `PublicPageHeader` + inline switcher bar, wire `lockedDurations` and `FlexibleDurationShowcase` (passing `featuredHotels` from `[slug]/page.tsx` and `[slug]/[facet]/page.tsx`), move smart non-dead-end gateway cards below the fold, and replace bottom editorial/airline walls with the compact 2-column Trip & Airline Summary + 2-column `FaqAccordionClient`, satisfies **AC-1**, **AC-3**, **AC-4**, **AC-5**, **AC-6**
- [x] **Task 4 (`81D`)**: Add `web/tests/unit/slice-81-umrah-duration-and-facet-redesign.test.tsx` (`covers: AC-1`..`AC-6`), run `sloplint.mjs` / `npm run ui:lint`, `npm run typecheck`, `npm run lint`, `npm run cdd:check`, and visually verify all 4 national duration pages plus city facet pages at desktop, tablet, and mobile viewports against the running local dev server, satisfies **AC-1**..**AC-6**

---

## Consequences

**Positive**:
- All `/umrah-packages/{7,10,15,21}-days` and `/umrah-packages/from-[city]/[facet]` routes share the same crisp header, results-first hierarchy, and anti-slop copy standard as `/umrah-packages` and `/group-tickets`.
- Eliminates dead-end clicks (`0 Active` → `Custom →` → `0 Active`) and pre-selected duration filter chip clutter on `15-days` and `21-days`.

**Negative / tradeoffs**:
- Short-duration shoppers on `7-days` and `10-days` see real hotel distances and launch a prefilled live custom quote rather than static sample PKR numbers when `0` fixed airline blocks exist, which preserves `CONST-DOM-03` honesty (never inventing static prices).

**Neutral**:
- Existing `slice-71` and `slice-76` unit tests remain green by preserving `Service`/`Product` JSON-LD parity, optional `featuredHotels` fallback, and disambiguated lowest-fare vs closest-hotel captions in the active trip summary.
