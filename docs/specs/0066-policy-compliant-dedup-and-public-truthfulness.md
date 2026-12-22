# 0066. Policy-Compliant Multi-Vendor Dedup, Per-Tier Winner Engine & Public Truthfulness

**Date**: 2026-12-21
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #91
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-03`, `CONST-DOM-04`, `CONST-SEO-02`, `CONST-SEO-03`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/lib/umrah/vendor-winner-comparator.ts`
- `web/lib/umrah/flight-matrix-engine.ts`
- `web/lib/seo/public-queries.ts`
- `web/lib/seo/package-redirects.ts`
- `web/lib/seo/json-ld.ts`
- `web/app/actions/public-booking.ts`
- `web/app/actions/applications.ts`
- `web/app/(public)/umrah-packages/[slug]/page.tsx`
- `web/components/public/umrah/umrah-flight-board.tsx`
- `web/components/public/umrah/umrah-package-detail-showcase.tsx`
- `web/components/public/booking/umrah-option-booking-drawer.tsx`
- `web/components/public/group-ticket-booking-modal.tsx`
- `web/components/public/quick-hotel-quote-drawer.tsx`
- `web/tests/unit/spec-0066-*.test.ts`
**UI Surface Mode**: Persuade / Read (Public Storefront & Drawers, locked to `DESIGN.md`)

---

## Summary

This slice makes Al Ramlah Travels' public storefront and multi-vendor deduplication 100% policy-compliant and truthful across all 5 B2B suppliers. It introduces a deterministic **Direct-Beats-Reseller + Lowest-Net Per-Tier Winner Comparator** (`vendor-winner-comparator.ts`), eliminates room-tier shadowing via public-safe `tierWinners` attribution (zero net cost serialized), deletes cross-vendor `Math.max(seats)` phantom seat inflation and `flatMap`/`some` inclusion bleed on both Umrah flights and Group Tickets, normalizes `canonical_flight_key` (fixing the 20d vs 21d split bug and `"ANY"` return-flight merges), adds `307` active-sibling failover redirects and curated-deactivation redirects in `package-redirects.ts`, enforces vendor whole-room multiple rules (`2x`/`3x`/`4x`/`5x`) across UI and Server Actions, surfaces Madinah `"or similar"` badges and 3-leg `MAK->MAD->MAK` split stays across UI and JSON-LD, and embeds compact masked `ART-` / slug references into direct `wa.me` CTAs and `QuickHotelQuoteDrawer`.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Pilgrim, I want every Umrah flight card, hotel option, booking drawer, and Group Ticket modal to display exact seat counts, exact visa/transport/Ziyarat/meal inclusions for the option I choose, `"or similar"` notices on both Makkah and Madinah hotels, 3-leg split-stay breakdowns, and valid whole-room passenger rules so I never get rejected at checkout or misled about inclusions.
- As an Operations Lead, I want multi-vendor deduplication to deterministically prefer Direct suppliers over Resellers (`direct > consolidator > reseller`, `priorityRank`, lowest verified net per room tier), preserve cheaper per-tier offers via `tierWinners`, automatically promote `backup_standby` inventory on direct sell-out, and `307`-redirect rotated/sold-out package slugs to an active sibling flight without 404s.

**Acceptance criteria**:
- **AC-1 (Direct-Beats-Reseller Per-Tier Comparator, Option-Scoped Seats/Inclusions & Zero Net Leakage)**:
  - `web/lib/umrah/vendor-winner-comparator.ts` shall export `compareVendorCandidatesForTier(a, b, tier)` ordering strictly by: (1) open seats > 0 before sold-out, (2) `direct < consolidator < reseller` (`live` before `backup_standby`), (3) `priorityRank` ASC, (4) lowest verified internal `netByTier[tier]` (`> 0`) ASC, (5) lowest positive `retailByTier[tier]` ASC, (6) higher `seatsRemaining` DESC, (7) `isCurated` before non-curated, (8) shorter Haram distance ASC -> stable `sourcePackageId`.
  - `buildNormalizedCanonicalFlightKey()` shall drop `durationDays` (resolving 20d vs 21d splits) and support merging an `"ANY"` return-flight key into a unique matching flight cluster.
  - `web/lib/umrah/flight-matrix-engine.ts` shall delete `Math.max(seats)` across merged vendors and `group.flatMap(giftedInclusions)` / `group.some(mealIncluded)` bleed: each `PublicFlightHotelOptionDto` shall carry its own exact `seatsRemaining`, `includesVisa`, `includesTransport`, `includesZiyarat`, `giftedInclusions`, `mealIncluded`, `baggageAllowance`, `makkahOrSimilar`, `madinahOrSimilar`, `stays[]`, `roomOccupancyRules`, and public-safe `tierWinners` (strictly zero `net*Pkr`, zero `supplierId`, zero vendor names per `CONST-SEO-03`). `PublicFlightGroupCardDto` shall report `hasOptionScopedGiftedInclusions` when only a subset of options include Ziyarat/gifts and never default missing infant prices to `65,000`.
- **AC-2 (Group Ticket Dedup Truthfulness, Whole-Room Multiples, `307` Sibling Failover & Split-Stay JSON-LD)**:
  - `web/lib/seo/public-queries.ts` (`deduplicatePublicGroupTickets`) shall delete `Math.max(seatsRemaining)` and `group.some(mealIncluded)`, sort by open > supplier tier > priority > lowest adult PKR, keep the winning offer's exact seats/meal, and attach public-safe `backupOffers[]` (zero net/vendor leakage) for higher-pax overflow selection.
  - `web/app/actions/public-booking.ts` and `web/app/actions/applications.ts` shall enforce `resolveWholeRoomMultipleValidation()` against the package's `roomOccupancyRulesJson` (`doubleMultiple`/`tripleMultiple`/`quadMultiple`/`quintMultiple`, rejecting invalid private room multiples cleanly while allowing `sharing` for any bed count >= 1), and honor `tierWinners` option routing on instant catalog bookings.
  - `web/lib/seo/package-redirects.ts` shall resolve a **`307`** redirect to an active open sibling package sharing the same `canonicalFlightKey` when an inactive/sold-out package has a live sibling, and shall redirect deactivated curated/manual packages (`supplierId === null`, `isActive === false`) to their evergreen gateway hub (`308`) instead of returning a hard `404`.
  - `web/lib/seo/json-ld.ts` (`buildUmrahPackageJsonLd`) shall emit all stay legs dynamically when `stays.length > 2` (3-leg `MAK -> MAD -> MAK` split stays) rather than hardcoding `numberOfItems: 2`.
- **AC-3 (Public Storefront UI Truthfulness, Madinah `orSimilar`, 3-Leg Split Stays & Compact `wa.me` CTAs)**:
  - `web/app/(public)/umrah-packages/[slug]/page.tsx` shall remove hardcoded `mealIncluded: true` fallback, honor `307` sibling failover redirects, and pass option-scoped fields & `stays[]` into the detail showcase and JSON-LD.
  - `umrah-flight-board.tsx`, `umrah-package-detail-showcase.tsx`, and `umrah-option-booking-drawer.tsx` shall render `"or similar"` badges on **both** Makkah and Madinah hotel cells, render 3-leg split-stay breakdowns when `stays.length > 2`, display option-scoped seats/inclusions (with `"Free Ziyarat on select hotels"` on flight headers when only some options include them), switch price/seats/inclusions dynamically via `tierWinners?.[roomType]`, validate whole-room multiples in UI, and include compact masked `ART-UF-*` / option identifiers in direct `wa.me` CTAs.
  - `group-ticket-booking-modal.tsx` shall enforce exact seats of the matched offer (auto-selecting a matching `backupOffers` entry when passenger count exceeds primary seats) and include compact masked `ART-TK-*` references in `wa.me` CTAs; `quick-hotel-quote-drawer.tsx` shall include structured compact hotel/date/pax references in its inquiry and `wa.me` CTA while preserving locked light `DESIGN.md` tokens.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure Server Comparator + Public-Safe `tierWinners` Attribution + Option-Scoped Storefront DTOs.

Separating server-internal net-cost comparison (`vendor-winner-comparator.ts`) from public DTO projection (`PublicFlightHotelOptionDto`) achieves lowest-net multi-vendor optimization with mathematically zero chance of wholesale net leakage (`CONST-SEO-03`).

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `impeccable` (`web/.agents/skills/impeccable/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `check` (`web/.agents/skills/check/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No Drizzle schema migration required — `Spec 0066` consumes `suppliers.supplier_tier`, `suppliers.priority_rank`, `group_packages.visibility_mode`, `group_packages.stay_legs_json`, `group_packages.room_occupancy_rules_json`, `group_packages.makkah_or_similar`, `group_packages.madinah_or_similar`, `group_departures.canonical_flight_key`, and `group_tickets.canonical_ticket_key` landed in Migration `0014` (`Spec 0062`).

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `compareVendorCandidatesForTier` | Winning vendor offer per `(flight, hotelPair, roomTier)` | Server-side `suppliers.{supplierTier,priorityRank}`, `group_packages.{visibilityMode,net*Pkr}`, `group_departures.seatsRemaining` |
| `PublicFlightHotelOptionDto` | Option-scoped seats, inclusions, `stays[]`, `makkahOrSimilar`/`madinahOrSimilar`, `tierWinners` | `opt.sourcePackageId`'s departure + `vendor_sync_items` (zero net/vendor fields serialized) |
| `deduplicatePublicGroupTickets` | Exact winner seats/meal + `backupOffers[]` | Winning `group_tickets` row + same-corridor open sibling rows |
| `package-redirects.ts` | `307` sibling failover vs `308` evergreen hub | Active `group_departures.canonical_flight_key` match -> evergreen gateway/duration spoke |
| Whole-room multiples | Exact `bedCount % multiple === 0` validation | `group_packages.room_occupancy_rules_json` via `resolveWholeRoomMultipleValidation()` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **Zero wholesale net / vendor name leakage (`CONST-SEO-03`)**: `netByTier`, `supplierId`, `supplierTier`, `priorityRank`, and raw vendor names live strictly inside server-side comparator candidates and are NEVER copied onto `PublicFlightHotelOptionDto`, `PublicTierWinnerAttributionDto`, `PublicGroupTicketDto`, `backupOffers[]`, JSON-LD, or `wa.me` strings.
- **Zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`**.

### UI & Design Direction
- **Surface mode**: Persuade / Read (locked Haramain light palette in `DESIGN.md`: `#0A2433` petrol teal, `#FAF9F6` warm canvas, `--gold-text` `#8A6420` `>=4.5:1`, `tabular-nums`, Base UI `@base-ui/react`, zero dark mode).
- Badges for `"or similar"`, `"Split Stay"`, and `"on select hotels"` must stay subtle, crisp, and calm (no noisy badge soup or raw vendor codes).

### Configuration Required
None.

---

## Build Plan

- [x] **Task 1 (`66A` — Pure Comparator & Option-Scoped Flight Matrix Engine)**: Create `web/lib/umrah/vendor-winner-comparator.ts` (`compareVendorCandidatesForTier`, `buildNormalizedCanonicalFlightKey`, `resolveWholeRoomMultipleValidation`) and upgrade `web/lib/umrah/flight-matrix-engine.ts` (option-scoped seats/inclusions/baggage/orSimilar/`stays[]`/`roomOccupancyRules`/`tierWinners`, Direct-Beats-Reseller + lowest-net dedup, `backup_standby` failover, zero `Math.max(seats)` / `flatMap` bleed / `65000` infant default) — satisfies **AC-1**
- [x] **Task 2 (`66B` — Group Tickets Dedup, Whole-Room Booking Validation, `307` Failover Redirects & Split-Stay JSON-LD)**: Fix `deduplicatePublicGroupTickets` (`public-queries.ts`), enforce `resolveWholeRoomMultipleValidation` & `tierWinners`/ticket backup routing (`public-booking.ts`, `applications.ts`), add `307` sibling failover + curated deactivation redirects (`package-redirects.ts`), and render dynamic N-leg split stays in `buildUmrahPackageJsonLd` (`json-ld.ts`) — satisfies **AC-2**
- [x] **Task 3 (`66C` — Public Storefront UI Truthfulness, Madinah `orSimilar`, 3-Leg Split Stays & Compact `wa.me` CTAs)**: Update `umrah-packages/[slug]/page.tsx`, `umrah-flight-board.tsx`, `umrah-package-detail-showcase.tsx`, `umrah-option-booking-drawer.tsx`, `group-ticket-booking-modal.tsx`, and `quick-hotel-quote-drawer.tsx` — satisfies **AC-3**
- [x] **Task 4 (`66D` — Spec 0066 Automated Tests, `ui:lint` & Full Release Gates)**: Create `web/tests/unit/spec-0066-policy-dedup-and-truthfulness.test.ts` (`covers: AC-1..AC-3`), reconcile any outdated `Math.max` / `flatMap` assertions in legacy tests, and pass `npm run ui:lint`, `next typegen`, `typecheck`, `e2e tsconfig`, `lint`, full Vitest unit suite, `npm run build`, and `npm run cdd:check` — satisfies **AC-1..AC-3**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-DOM-01`, `CONST-SEO-03` | `web/tests/unit/spec-0066-policy-dedup-and-truthfulness.test.ts` | `npm test` |
| **AC-2** | `CONST-DOM-04`, `CONST-SEO-02` | `web/tests/unit/spec-0066-policy-dedup-and-truthfulness.test.ts` | `npm test` |
| **AC-3** | `CONST-UI-01`, `CONST-UI-05` | `web/tests/unit/spec-0066-policy-dedup-and-truthfulness.test.ts` | `npm run ui:lint` + `npm test` + `npm run build` |

**Release Gates Required**:
- `npm run ui:lint -- components/public app/(public)` (Hallmark anti-slop gate)
- `npx next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- Full `npx vitest run tests/unit`
- `npm run build`
- `npm run cdd:check` (`9/9` PASS)
- Independent `/check review` subagent verification (`0` Blockers, `0` Majors)

---

## Context, Options Considered & Consequences

### Context
Report `08` (`web/docs/audit/sync-system-audit/08-public-storefront-matrix-and-seo-staleness-audit.md`) and Report `12` §4 documented `PUB-02`..`PUB-04`, `PUB-06`..`PUB-10`, `PUB-13`, and `PUB-15`, showing how `Math.max(seats)`, `flatMap(giftedInclusions)`, single-tier `Math.min` shadowing, missing Madinah `"or similar"` badges, invisible 3-leg split stays, and unenforced whole-room multiples caused false storefront promises and checkout rejections.

### Options Considered
1. **Option 1 — Pure Server Comparator + Public-Safe `tierWinners` + Option-Scoped DTOs (Chosen)**: Keeps wholesale net cost comparison strictly server-side while giving the storefront exact per-option and per-tier truth.
2. **Option 2 — Split Every Competing Vendor Into Separate Public Flight Cards**: Clutters `/umrah-packages` with 3–4 duplicate cards for the exact same Saudia flight and weakens canonical SEO consolidation.

### Rationale
Option 1 preserves clean single-flight UX while delivering accurate seats, inclusions, split-stay disclosure, and lowest-net direct-first routing.

### Consequences
- **Positive**: Eliminates phantom seat checkout failures, false Ziyarat/meal promises, room-tier shadowing, and rotated-slug 404s.
- **Negative / Tradeoffs**: Adds optional per-option metadata fields (`tierWinners`, `stays`, `roomOccupancyRules`) to `PublicFlightHotelOptionDto` (kept compact and only emitted when present).
- **Neutral**: Zero DB migrations required; builds directly on Migration `0014` columns.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`08-public-storefront-matrix-and-seo-staleness-audit.md`](../audit/sync-system-audit/08-public-storefront-matrix-and-seo-staleness-audit.md) · [`12-target-state-sync-architecture-and-migration-blueprint.md`](../audit/sync-system-audit/12-target-state-sync-architecture-and-migration-blueprint.md)
- [ ] Proceed to `Spec 0067` (Admin Fulfillment Workbench, Drift Gate, Backup Vendor Drawer, Inventory Reassignment/Swap & Studio Sync Control Plane) once `Spec 0066` is approved.
