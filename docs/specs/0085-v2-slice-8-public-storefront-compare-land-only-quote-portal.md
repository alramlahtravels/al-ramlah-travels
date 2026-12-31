# 0085. V2 Slice 8 — Public Storefront Alignment (Land-Only Hub, Family Compare, `/quote/[token]` Portal & `RT-08` Expired Recovery)

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #110
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-SEO-01`, `CONST-SEO-02`, `CONST-SEO-03`, `CONST-SEO-04`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/lib/public/family-compare.ts`
- `web/lib/public/v2-storefront-queries.ts`
- `web/app/actions/public-quote-portal.ts`
- `web/components/public/compare/**`
- `web/components/public/umrah/land-only-explorer.tsx`
- `web/components/public/umrah/expired-departure-recovery.tsx`
- `web/components/public/quote/**`
- `web/components/public/umrah-package-card.tsx`
- `web/app/(public)/layout.tsx`
- `web/app/(public)/umrah-packages/page.tsx`
- `web/app/(public)/umrah-packages/land-only/**`
- `web/app/(public)/umrah-packages/[slug]/page.tsx`
- `web/app/(public)/compare/**`
- `web/app/(public)/quote/[token]/**`
- `web/app/sitemap.ts`
- `web/tests/unit/v2-public/**`
**UI Surface Mode**: Persuade

---

## Summary

Align the public storefront (`https://alramlahtravels.com`) with the V2 normalized inventory and quoting architecture (`D-04`, `D-08`, `D-15`, `D-16`, `D-20`, `RT-08`, `RT-13`, `RT-17`, `SAER-WIN-03`). Adds an evergreen indexable **Land-Only Umrah Hub** (`/umrah-packages/land-only`) for overseas Pakistanis and own-ticket pilgrims, an **Umrah-Native 2–3 Finalist Family Comparison** tray and `/compare` workspace with live smart auto-room-splitting (`1 Triple + 1 Double`), exact Total Family PKR + `+PKR` deltas, `D-20` Free Ziyarat diffs, and 1-tap WhatsApp family sharing, a token-gated **Shared Family Multi-Option Quote Portal** (`/quote/[token]`) with `RT-17` `validUntil` expiry enforcement, and an **`RT-08` Expired Departure Soft-404 Recovery** view on departed/sold-out V2 package URLs (`noindex, follow` + live replacement cards) — strictly enforcing zero wholesale SAR/net serialization (`CONST-SEO-03`) and locked Haramain light design tokens (`DESIGN.md`).

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an **Overseas Pakistani Pilgrim** holding my own flight ticket, I want a dedicated `/umrah-packages/land-only` hub displaying verified Makkah/Madinah hotels, Umrah visa, and ground transfers in transparent PKR so that I can book without paying for bundled ex-Pakistan flights.
- As a **Family Head**, I want to shortlist 2 to 3 Umrah packages and compare their **Exact Total Family Cost** (including smart room splitting for Adults, Children, CWB, and Infants), `+PKR` savings delta, Direct `MED` vs `JED` flights, walking distance vs shuttle, and honest Included Ziyarats side by side, then share the shortlist straight to our family WhatsApp group (`D-16`).
- As a **Pilgrim Receiving a Custom Multi-Option Quote**, I want to open my private `/quote/[token]` link, review Option A / B / C with clear validity dates (`RT-17`), select my preferred option or request a revision, and confirm via WhatsApp — without ever seeing internal supplier names or agency margins.
- As an **Organic Search Visitor** clicking an older shared package link whose flight has departed or sold out, I want to see a helpful `"This Departure Is Sold Out"` recovery view (`noindex, follow`) with live upcoming replacement dates instead of a dead `404` page (`RT-08`).

**Acceptance criteria**:
- **AC-1 (Umrah-Native 2–3 Finalist Family Compare Engine — `D-16`, `RT-13`, `SAER-WIN-03`, `D-20`)**: `computeFamilyCompareTotal` and `buildFamilyCompareMatrix` in `web/lib/public/family-compare.ts` shall calculate exact total family PKR for any `(adults, childrenWithBed, childrenWithoutBed, infants)` combination using `buildSmartFamilyRoomMix` (`>= 1` adult per room), compute `+PKR` delta against the cheapest finalist, mark `"On Request"` safely when a required tier is `0` or `null`, surface honest `D-20` inclusion/Ziyarat differences (never inventing Ziyarat), and generate sanitized `wa.me` share links for both family sharing and Al Ramlah inquiry.
- **AC-2 (Zero-Wholesale Public DTOs, Land-Only Hub & Sitemap — `CONST-SEO-03`, `D-08`)**: `queryPublicLandOnlyPackages`, `queryPublicCompareCandidatesByIds`, `resolvePublicV2PackageOrExpiredRecovery`, and `resolvePublicSharedQuoteByToken` shall select ONLY retail/public columns, mask all vendor codes to `ART-`, and pass `assertZeroWholesaleLeakInPublicDto` (zero `net*`, `supplier*`, `commission*`, `margin*`, `*Sar`, `vendorExternalRef`). `/umrah-packages/land-only` shall call `buildPublicMetadata({ path: "/umrah-packages/land-only", ... })`, emit penalty-free `BreadcrumbList` + `ItemList` JSON-LD, and appear in `web/app/sitemap.ts`.
- **AC-3 (Shared Family Quote Portal `/quote/[token]` & `RT-17` Expiry Guard)**: `/quote/[token]` shall run `force-dynamic` with `robots: { index: false, follow: false }` and `referrer: "no-referrer"`, return `404` on invalid tokens, display an unmistakable `RT-17` expired banner when `validUntil < now`, and enforce rate-limited, Zod-validated `selectPublicQuoteOptionAction` (rejecting expired quotes with `410` and cross-quote tampering with `404`) and `requestPublicQuoteRevisionAction` with `audit_logs`.
- **AC-4 (`RT-08` Expired V2 Departure Soft-404 Recovery)**: On `/umrah-packages/[slug]`, when a V2 `umrah_package_options` slug exists but is departed, sold out, closed, or archived (and does not match an active V1 package or legacy `307`/`308` redirect), `generateMetadata` shall emit `robots: { index: false, follow: true }` and the page shall render `<ExpiredDepartureRecovery />` listing up to `6` live replacement options instead of `404`.
- **AC-5 (`Persuade` / `Read` Luxury Light UI, Accessibility & Verification)**: All new public routes and components (`/umrah-packages/land-only`, `/compare`, `/quote/[token]`, sticky `<CompareFloatingTray />`, `"Compare"` toggle on `UmrahPackageCard`) shall conform strictly to `DESIGN.md` light Haramain palette (`#0A2433`, `#FAF9F6`, `--gold-text`, `Manrope`, `tabular-nums`, `@base-ui/react` with zero `asChild`, zero `dark:`, `<Suspense>` around `useSearchParams()`), preserve all existing SEO/public unit tests, and pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, Vitest, and `cdd:check`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure Wholesale-Free Public Query & Family Compare Engine (`web/lib/public/`) + Evergreen `/umrah-packages/land-only` + `noindex` `/compare` & `/quote/[token]` + `RT-08` V2 Expired Recovery.

Keeping all family cost calculations, smart room splits, and wholesale leak guards in pure isomorphic modules ensures instant zero-latency client recalculation on `/compare` while guaranteeing zero wholesale cost leakage across SSR and JSON-LD.

**Implementation skills**:
- `impeccable` (`web/.agents/skills/impeccable/SKILL.md`) · `hallmark` (`web/.agents/skills/hallmark/SKILL.md`) · `shadcn` (`web/.agents/skills/shadcn/SKILL.md`) · `seo-technical` (`web/.agents/skills/seo-technical/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No schema changes required. Reads `umrah_flight_groups`, `umrah_package_options`, `umrah_package_stay_legs`, `group_packages` (fallback merge during transition), `customer_quotes`, `customer_quote_options`, `customers`, `agency_settings`, and writes `customer_quotes.status` / `customer_quote_options.is_selected_by_customer` / `audit_logs` on pilgrim quote interaction.

### State Transitions
- **Shared Quote Portal (`/quote/[token]`)**: `sent -> viewed` (automatic on first valid view), `sent | viewed -> accepted` (when pilgrim selects an option while `!isExpired`), revision note appended cleanly without altering locked prices.

### API Surface (Server Actions)
| Action | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `selectPublicQuoteOptionAction` | Public Token + `enforceRateLimit` | `selectPublicQuoteOptionSchema` | `token` (hex 24–128), `optionId` (uuid), `customerNote?` | `{ ok, data: { quoteCode, selectedOptionLabel, waMeHref } }` | `404`, `410` (expired), `422`, `429` |
| `requestPublicQuoteRevisionAction` | Public Token + `enforceRateLimit` | `requestPublicQuoteRevisionSchema` | `token`, `revisionNote` (`5..1000` chars) | `{ ok, data: { quoteCode, recordedAtIso } }` | `404`, `422`, `429` |

### Value Sourcing
| Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `/umrah-packages/land-only` | Land-Only retail PKR tiers, nights, hotel distances, `D-20` inclusions | `queryPublicLandOnlyPackages()` (`umrah_package_options` + `group_packages`, retail-only) |
| `/compare` | Total Family PKR, `+PKR` delta, smart room mix (`1 Triple + 1 Double`), Ziyarat diff | `buildFamilyCompareMatrix()` (`web/lib/public/family-compare.ts` + `buildSmartFamilyRoomMix`) |
| `/quote/[token]` | Quote title, Option A/B/C retail totals, `validUntil` expiry status | `resolvePublicSharedQuoteByToken()` (`customer_quotes` + `customer_quote_options`, retail-only) |
| `/umrah-packages/[slug]` (`RT-08`) | Sold-out banner + up to `6` live replacement dates | `resolvePublicV2PackageOrExpiredRecovery()` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **Zero Wholesale Serialization (`CONST-SEO-03`)**: Every public query explicitly excludes wholesale `net*`, `supplierId`, `commission*`, `margin*`, `vendorExternalRef`, and `*Sar` columns, verified by `assertZeroWholesaleLeakInPublicDto()`.
- **Anti-Enumeration & Rate Limiting**: `/quote/[token]` rejects malformed/missing tokens with `404`, applies `no-referrer` + `noindex, nofollow`, and rate-limits option selection and revision mutations via `enforceRateLimit`.
- **Static/ISR Preservation**: Any client component reading `useSearchParams()` is wrapped in `<Suspense fallback={null}>` and `CompareProvider` uses `useSyncExternalStore` with empty server snapshot so zero SSR hydration mismatches occur.

### UI & Design Direction
- **Surface Mode**: `Persuade` (`/umrah-packages/land-only`, `/compare`) & `Read` (`/quote/[token]`, expired recovery) locked to `web/DESIGN.md`.
- **Theme & Token Discipline**: Forced light Haramain palette (`#0A2433`, `#FAF9F6`, `--gold-text` `#8A6420`), `Manrope` headings, `tabular-nums`, `@base-ui/react` (`render` prop, zero `asChild`), zero `dark:`, mobile `375×812` clean without horizontal scroll traps or WhatsApp FAB overlap.

### Configuration Required
- None — no new environment variables or secrets required.

---

## Build Plan

- [x] **Task 1**: Build `web/lib/public/family-compare.ts`, `web/lib/public/v2-storefront-queries.ts`, `web/app/actions/public-quote-portal.ts`, and `web/tests/unit/v2-public/storefront-v2.test.ts` (family cost & smart room mix engine, wholesale-free public queries, `RT-08` recovery query, `RT-17` quote portal actions, and Vitest suite) — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 2**: Build sticky Family Compare context/tray (`components/public/compare/*`), `/compare` page, and add `"Compare"` toggle on `UmrahPackageCard` + mount `<CompareProvider>` / `<CompareFloatingTray />` in `app/(public)/layout.tsx` — satisfies **AC-1**, **AC-5**
- [x] **Task 3**: Build evergreen `/umrah-packages/land-only` hub (`LandOnlyExplorer` + JSON-LD + `sitemap.ts` + link from `/umrah-packages`), `/quote/[token]` portal (`SharedQuotePortalClient` w/ `RT-17` banner), and `RT-08` `<ExpiredDepartureRecovery />` wired into `/umrah-packages/[slug]/page.tsx` — satisfies **AC-2**, **AC-3**, **AC-4**, **AC-5**
- [x] **Task 4**: Run `next typegen`, `typecheck`, `e2e tsc`, `eslint`, `ui:lint`, Vitest (`tests/unit/v2-public/`, `tests/unit/public-storefront-alignment.test.ts`, `tests/unit/v2-studio/`, `tests/unit/v2-inventory-sync/`, `tests/unit/v2-admin-ops/`, `tests/unit/gds/`, `tests/unit/v2-engine/`), and `npm run cdd:check` — satisfies **AC-1**–**AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-DOM-03`, `CONST-DOM-05` | `web/tests/unit/v2-public/storefront-v2.test.ts` | `npm test` |
| **AC-2** | `CONST-SEO-01`, `CONST-SEO-03` | `web/tests/unit/v2-public/storefront-v2.test.ts` | `npm test` |
| **AC-3** | `CONST-SEC-03`, `CONST-SEO-03` | `web/tests/unit/v2-public/storefront-v2.test.ts` | `npm test` |
| **AC-4** | `CONST-SEO-02` | `web/tests/unit/v2-public/storefront-v2.test.ts` | `npm test` |
| **AC-5** | `CONST-UI-01`..`05` | `web/tests/unit/public-storefront-alignment.test.ts` + `sloplint` | `npm run ui:lint`, `typecheck`, `eslint` |

**Release Gates Required**:
- `node ./node_modules/next/dist/bin/next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm run ui:lint -- components/public/compare components/public/quote components/public/umrah/land-only-explorer.tsx components/public/umrah/expired-departure-recovery.tsx`
- `npx vitest run tests/unit/v2-public/ tests/unit/public-storefront-alignment.test.ts`
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
Pilgrims browsing Umrah packages frequently compare 2–3 finalists for an entire family (mixed Adults, Children, CWB, and Infants), overseas Pakistanis seek flightless Land-Only packages, families receive multi-option quotes built in `/admin/desk/quotes`, and shared links to older flight dates risk landing on dead `404`s after departure.

### Options Considered
1. **Option 1 — Dedicated Land-Only Hub + Umrah-Native Family Compare + `/quote/[token]` + `RT-08` V2 Expired Recovery** (Chosen): Solves all four pilgrim journeys with zero wholesale leakage and zero disruption to existing V1 SEO routes.
2. **Option 2 — Generic e-commerce 30-row spec matrix**: Overwhelms mobile pilgrims and ignores room-splitting arithmetic (`Adults + Children` vs `CWB` vs `Infants`).

### Rationale
Option 1 directly implements Owner Decisions `D-08`, `D-16`, `D-20`, `RT-08`, `RT-13`, `RT-17`, and `SAER-WIN-03` while honoring `CONST-SEO-01..06`.

### Consequences
- **Positive**: Families instantly see true total PKR cost + `+PKR` savings delta and can share shortlists to WhatsApp; overseas pilgrims get an indexable Land-Only hub; `/quote/[token]` closes the loop with Slice 6's Quote Builder; expired V2 URLs convert visitors instead of dead-ending on `404`.
- **Negative / Tradeoffs**: Legacy V1 `group_packages` fallback queries stay in place alongside V2 `umrah_package_options` until Slice 9 cutover removes the 5 legacy V1 tables.
- **Neutral**: Zero database migrations required.

### References & Follow-Up
- [`17-v2-admin-os-and-storefront-blueprint.md`](../redesign-notebook/17-v2-admin-os-and-storefront-blueprint.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
