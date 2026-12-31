# 0082. V2 Slice 5 — Admin Live GDS/NDC Triad (`D-03`) & 1-Click Live Seat/Price Verify (`SAER-WIN-02`)

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #107
**Constitutional Invariants**: `CONST-SEC-01`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`, `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-04`, `CONST-UI-05`
**Owned Paths (Touch Boundary)**:
- `web/lib/gds/**`
- `web/lib/v2-engine/live-verify.ts`
- `web/lib/v2-engine/index.ts`
- `web/lib/validations/live-gds.ts`
- `web/app/actions/live-gds.ts`
- `web/app/admin/(dashboard)/desk/live-gds/**`
- `web/components/admin/gds/**`
- `web/components/layout/admin-sidebar.tsx`
- `web/tests/unit/gds/**`
**UI Surface Mode**: Operate

---

## Summary

Build the Admin-only Live GDS/NDC Flight Search Triad (`D-03`) and 1-Click Live Seat/Price Verification engine (`SAER-WIN-02`) inside `web/`. Agency staff and super admins can search live Economy, Business, and First-Class flights across up to 4 zero-Chrome loopback MCP daemons (`TravelsNetwork.pk` `:8795`, `Al-Saboor` `:8797`, `TFC IATI` `:8790`, and optional opt-in `KPT` `:8793`), inspect live branded fare rules and 31-day fare calendars, save quoted GDS snapshots into `live_gds_quotes`, and run 1-click live seat/price drift verification ("Was vs Now") against a single winning supplier before collecting pilgrim payment. All upstream requests remain strictly isolated from public routes and background crons, respect `D-17` rate-limit priority locks, and enforce server-side `T-061` wholesale/supplier redaction for `staff`.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a **Super Admin**, I want to query our live GDS/NDC triad (`TravelsNetwork.pk`, `Al-Saboor`, `TFC IATI`, and optional `KPT`) in parallel from the Admin Desk so that I can compare net payables, commission deductions (`-3%` SV/PK), hold TTLs, and cross-engine savings, and toggle **Client-Safe Mode** (`UX-RT-01`) before showing my screen to a pilgrim.
- As an **Agency Staff** member, I want to search live Business/First/Economy fares, open live fare rules (change/refund penalties, baggage), check 31-day fare calendars, save a live flight quote snapshot, and trigger 1-click live seat/price verification before booking — without ever seeing supplier names, wholesale net costs, or commission margins (`T-061`).
- As the **Platform Owner**, I want every live GDS search and live inventory verify call to acquire a `D-17` priority lock (`active_gds_lock_until = now + 30s`), cache repeated searches for `90s`, tolerate individual daemon timeouts (`18s` hard cap) or cooldowns without failing the whole search, and never touch public routes or background cron syncs (`SG-V2-06`).

**Acceptance criteria**:
- **AC-1 (Loopback MCP Client & `D-17` Priority Orchestrator)**: When `searchLiveGdsFlights(query, opts)` is called, the orchestrator shall normalize the query, return a cached response with `0` upstream RPC calls on a matching key within `90s` (bounded LRU `<= 100` entries), otherwise acquire `D-17` `admin_gds` leases (setting `active_gds_lock_until` so background sync yields), invoke enabled loopback (`127.0.0.1` / `localhost` only) daemons in parallel via `Promise.allSettled` with a `18s` timeout per engine, skip `tfc_mcp` cleanly on `multi_city`, exclude `kpt_mcp` unless `includeKpt: true`, and never call `amaarshoaib_mcp`.
- **AC-2 (Cross-Engine Normalization, Pricing & Dedup)**: When itineraries return from `travelsnetwork_gds` (`liveFlightsSearch`), `alsaboor_mcp` (`flightsSearch` using singular `adult`/`child`/`infant`, `First-Class`, `legs[]`), `tfc_mcp` (`flights_search`), and optional `kpt_mcp` (`flightsSearch`), the orchestrator shall compute accurate net/retail pricing via `computeLiveGdsOfferPricing()` (applying `-3%` SV/PK base commission on TravelsNetwork without double-deducting), collapse physically identical itineraries (normalized flight numbers + dates + cabin) keeping the lowest net payable as primary, and attach `cheapestEngineSavingsPkr` plus alternative engine quotes for `super_admin`.
- **AC-3 (Lazy Fare Rules, 31-Day Calendar & `SAER-WIN-02` Live Verify)**: When an admin requests live fare rules (`fetchLiveGdsFareRules`) or a 31-day fare calendar (`fetchLiveGdsCalendar`), the client shall call `alsaboor_mcp` (`fareRules` / `calendarFares`) lazily on demand under `D-17` `admin_gds` lease. When an admin triggers 1-click Live Seat/Price Verify (`verifyLiveInventoryOffer`), the engine shall acquire an `admin_verify` lease for ONLY the single target supplier daemon, query its read-only live RPC (`packageVerifyPrice` / `packageDetails` / `packagesSearch` / `ticketsSearch`), and return exact `computeQuoteLiveDrift` (`Was PKR X -> Now PKR Y`) plus live seat delta (`Was N -> Now M`) and hold/warning advisories.
- **AC-4 (Server Actions, Persistence & Strict `T-061` Staff Redaction)**: Every Server Action in `web/app/actions/live-gds.ts` (`searchLiveGdsFlightsAction`, `fetchLiveGdsCalendarAction`, `fetchLiveGdsFareRulesAction`, `saveLiveGdsQuoteAction`, `verifyLiveInventoryOfferAction`) shall validate inputs with Zod (`web/lib/validations/live-gds.ts`), require `requireAdmin()`, persist saved GDS quotes into `live_gds_quotes` with an append-only `audit_logs` entry, and strip ALL supplier IDs, adapter/engine labels, `providerTag`, `grossFarePkr`, `commissionPercent`, `commissionDeductionPkr`, `netPayablePkr`, `marginPkr`, `cheapestEngineSavingsPkr`, and `alternativeEngineOffers` on the server whenever `session.user.role !== "super_admin"`.
- **AC-5 (`Operate`-Mode Live GDS Desk UI, `UX-RT-01` & `UX-RT-02`)**: The `/admin/desk/live-gds` page and reusable components (`LiveGdsDesk`, `LiveFareRulesDrawer`, `LiveVerifyDriftModal`) shall conform to `DESIGN.md` light Haramain `Operate` tokens (`#0A2433`, `#FAF9F6`, `--gold-text`, `tabular-nums`, `@base-ui/react` with zero `asChild`), render per-engine status pills (`OK | Cooldown | Timeout | Offline | Skipped`), expose a `super_admin`-only **Client-Safe Mode** toggle (`UX-RT-01`) that instantly masks net/supplier/margin columns, show a `30m` stale-quote amber warning badge (`UX-RT-02`), and pass `npm run ui:lint`, `typecheck`, `eslint`, and Vitest suites.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure-TypeScript Loopback RPC Orchestrator (`web/lib/gds/`) + Centralized Live Verify (`web/lib/v2-engine/live-verify.ts`) + Admin Server Actions & Reusable `Operate`-Mode Desk UI.

Separating the loopback RPC transport, `90s` LRU cache, cross-engine deduplicator, and `T-061` redactor into pure testable modules keeps zero business logic inside React components or MCP repos while making `LiveGdsDesk`, `LiveFareRulesDrawer`, and `LiveVerifyDriftModal` directly embeddable inside Slice 6's Multi-Option Quote Builder (`/admin/desk/quotes`).

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)
- `impeccable` (`web/.agents/skills/impeccable/SKILL.md`) · `hallmark` (`web/.agents/skills/hallmark/SKILL.md`) · `shadcn` (`web/.agents/skills/shadcn/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No schema changes required. Uses existing Slice 1 (`Spec 0078`) tables:
- `live_gds_quotes` (`web/db/schema/crm-quotes.ts`) — stores saved admin GDS quote snapshots (`supplierId`, `providerAdapter`, `cabinClass`, `isRoundTrip`, `isMultiCity`, `originCode`, `destinationCode`, `departureDate`, `returnDate`, `airlineIata`, `airlineNameSnapshot`, `segmentsJson`, `baggageJson`, `fareRulesJson`, `currency`, `grossFarePkr`, `commissionDeductionPkr`, `netPayablePkr`, `suggestedRetailPkr`, `holdTtlMinutes`, `expiresAt`, `createdByUserId`).
- `vendor_rate_limit_state` (`web/db/schema/suppliers.ts`) — transactional `D-17` slot/lease & `active_gds_lock_until` coordinator.
- `suppliers`, `umrah_package_options`, `umrah_flight_groups`, `group_tickets`, `audit_logs` — lookup & immutable audit trail.

### State Transitions
- Live GDS search is strictly **read-only** against upstream portals (zero PNR booking, zero ticketing, zero cancellations).
- `D-17` Lease Lifecycle: `acquireVendorSlot(callerKind: "admin_gds" | "admin_verify")` sets `in_flight_lease_until = now + 90s` and `active_gds_lock_until = now + 30s`; `releaseVendorSlot` clears lease and appends rolling timestamp on `"ok"` or triggers `0`-retry `>= 60m` cooldown on `429/403/5xx/challenge`.
- `saveLiveGdsQuoteAction`: Inserts `live_gds_quotes` row + appends `audit_logs` (`action: "live_gds_quote_saved"`, `entityType: "live_gds_quote"`) inside `withTransaction`.

### API Surface (Server Actions & Route Handlers)
| Endpoint / Action | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `searchLiveGdsFlightsAction` | Server Action | `requireAdmin()` | `liveGdsSearchInputSchema` | `tripType`, `origin`/`destination`/`legs`, `departureDate`, `returnDate?`, `adults`, `children`, `infants`, `cabin`, `directOnly?`, `maxStops?`, `airline?`, `includeKpt?`, `forceRefresh?` | `{ ok, data: RedactedLiveGdsSearchResponse }` | `401`, `403`, `422` |
| `fetchLiveGdsCalendarAction` | Server Action | `requireAdmin()` | `liveGdsCalendarInputSchema` | `origin`, `destination`, `tripType`, `stage`, `month`, `depDateIso`, `stayDays`, `cabin` | `{ ok, data: LiveGdsCalendarResponse }` | `401`, `403`, `422` |
| `fetchLiveGdsFareRulesAction` | Server Action | `requireAdmin()` | `liveGdsFareRulesInputSchema` | `countId`, `bin`, `itIdx`, `fareId`, `forceLive?` | `{ ok, data: LiveGdsFareRulesResponse }` | `401`, `403`, `422` |
| `saveLiveGdsQuoteAction` | Server Action | `requireAdmin()` | `saveLiveGdsQuoteInputSchema` | Normalized offer payload + `suggestedRetailPkr` + `holdTtlMinutes?` + `expiresAtIso?` | `{ ok, data: { id, createdAtIso, expiresAtIso } }` | `401`, `403`, `422`, `500` |
| `verifyLiveInventoryOfferAction` | Server Action | `requireAdmin()` | `verifyLiveInventoryInputSchema` | `targetKind` (`umrah_package_option` \| `group_ticket` \| `ad_hoc`), `recordId?`, `adapter?`, `vendorExternalRef?`, `snapshotNetPkr`, `snapshotRetailPkr?`, `snapshotSeats?` | `{ ok, data: RedactedLiveVerifyResult }` | `401`, `403`, `404`, `422` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `searchLiveGdsFlights` | Live flight legs, baggage, cabin, hold TTL, fare breakdown | Loopback MCP daemons (`:8795` `liveFlightsSearch`, `:8797` `flightsSearch`, `:8790` `flights_search`, opt-in `:8793` `flightsSearch`) |
| `searchLiveGdsFlights` | Net payable PKR, `-3%` SV/PK commission, suggested retail PKR, `belowMinMargin` | `computeLiveGdsOfferPricing()` in `web/lib/v2-engine/pricing-commission.ts` + `V2_VENDOR_POLICIES` |
| `searchLiveGdsFlights` | Cross-engine savings (`cheapestEngineSavingsPkr`) | Deduplicated physical itinerary comparator (`cheapest.netPayablePkr` vs `nextCheapest.netPayablePkr`), stripped for `staff` (`T-061`) |
| `fetchLiveGdsFareRules` | Refundable/changeable flags, penalty text, fare basis, RBDs | `alsaboor_mcp` (`:8797`) `fareRules` RPC |
| `fetchLiveGdsCalendar` | 31-day fare strip (`YYYY-MM-DD -> pricePkr`, `minPricePkr`) | `alsaboor_mcp` (`:8797`) `calendarFares` RPC |
| `verifyLiveInventoryOffer` | `"Was vs Now"` net/retail drift & seat count delta | `computeQuoteLiveDrift()` (`web/lib/rates/resolver.ts`) + single-supplier live read-only MCP RPC |
| `LiveGdsDesk` UI | Stale quote warning (`> 30 min` elapsed since `capturedAtIso`) | Client clock diff against server `capturedAtIso` (`UX-RT-02`), seeded with `initialNowMs` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Every Server Component page and Server Action calls `requireAdmin()` (`requireAdminPageSession()` for pages). Zero public routes or API endpoints expose live GDS or live verify.
- **SSRF & Loopback Pinning**: `web/lib/gds/mcp-client.ts` hard-validates that resolved MCP daemon host is strictly `127.0.0.1`, `localhost`, or `::1` (rejecting any non-loopback host to prevent SSRF) and reads local daemon tokens exclusively from `0600` `~/.<vendor>-mcp/token` (or `<UPPER>_MCP_HOME/token`). Tokens are NEVER logged or serialized into errors or responses.
- **Wholesale Cost & Supplier Redaction (`T-061`, `CONST-SEC-04`)**: Server-side `redactLiveGdsSearchForRole(response, role)` and `redactLiveVerifyForRole(result, role)` strip every supplier/engine identifier, net fare, commission, margin, and cross-engine savings field before crossing the Server Action boundary for `staff`. `super_admin` receives full figures plus a UI **Client-Safe Mode** toggle (`UX-RT-01`) to mask them on screen during walk-in client consultations.

### UI & Design Direction
- **Surface Mode**: `Operate` (`../../DESIGN.md`, `../../PRODUCT.md`)
- **Theme & Token Discipline**: Forced light Haramain palette (`#0A2433` petrol primary, `#FAF9F6` warm canvas, `--gold-text` `#8A6420` for text accents, semantic `--status-{success,warning,danger,info}` pills), `tabular-nums` on every PKR fare, flight time, duration, and date, `@base-ui/react` `render` prop (zero `asChild`), unkeyed `<Dialog>` / `<Sheet>` wrappers with keyed inner body where needed, zero Lenis / `HaramainSectionReveal`.
- **Responsive & Slop Gates**: Clean desktop-first operational workbench collapsing gracefully to mobile; `npm run ui:lint -- components/admin/gds` passes with `0` errors.

### Configuration Required
- Uses existing per-vendor MCP home/port/host env vars (`TRAVELNETWORK_MCP_*`, `ALSABOOR_MCP_*`, `TFCTOURS_MCP_*`, `KPTTRAVELS_MCP_*`, `SAER_MCP_*`, `MCT_MCP_*`, `ALHAIDER_MCP_*`, `UPSKY_MCP_*`, `JINNAH_MCP_*`, `RAHIMIA_MCP_*`, `SKYPASS_MCP_*`, `AMAARSHOAIB_MCP_*`, `ALRAMLAH_MCP_HOST`). No new secrets required.

---

## Build Plan

- [x] **Task 1**: Build `web/lib/gds/{types,mcp-client,orchestrator,index}.ts` with loopback host pinning, `18s` AbortSignal timeout, `90s` bounded LRU cache, `D-17` `admin_gds` priority leases, exact 4-engine adapter translation (`TravelsNetwork`, `Al-Saboor`, `TFC`, opt-in `KPT`), cross-engine itinerary dedup + savings, Al-Saboor lazy `fareRules` & `calendarFares`, and strict `T-061` redactor — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 2**: Build `web/lib/v2-engine/live-verify.ts` (and export via `web/lib/v2-engine/index.ts`) implementing single-supplier `SAER-WIN-02` live seat/price drift verification under `D-17` `admin_verify` lease with `computeQuoteLiveDrift` and `T-061` staff redaction — satisfies **AC-3**, **AC-4**
- [x] **Task 3**: Build `web/lib/validations/live-gds.ts` and `web/app/actions/live-gds.ts` (`searchLiveGdsFlightsAction`, `fetchLiveGdsCalendarAction`, `fetchLiveGdsFareRulesAction`, `saveLiveGdsQuoteAction`, `verifyLiveInventoryOfferAction`) with `requireAdmin()`, Zod validation, DB persistence into `live_gds_quotes` + `audit_logs`, and server-side `T-061` role redaction — satisfies **AC-4**
- [x] **Task 4**: Build `Operate`-mode reusable UI (`web/components/admin/gds/{live-gds-desk,live-fare-rules-drawer,live-verify-drift-modal,index}.tsx`), mount `/admin/desk/live-gds/page.tsx`, and wire sidebar navigation in `web/components/layout/admin-sidebar.tsx` with `UX-RT-01` Client-Safe Mode toggle and `UX-RT-02` `30m` stale-quote warning — satisfies **AC-5**
- [x] **Task 5**: Write exhaustive offline Vitest suites (`web/tests/unit/gds/{orchestrator,live-verify,live-gds-actions}.test.ts`) covering all 5 ACs and pass `next typegen`, `typecheck`, `eslint`, `ui:lint`, `vitest`, and `cdd:check` — satisfies **AC-1**–**AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SEC-01` | `web/tests/unit/gds/orchestrator.test.ts` | `npm test` (offline mocked loopback) |
| **AC-2** | `CONST-DOM-05`, `CONST-SYNC-03` | `web/tests/unit/gds/orchestrator.test.ts` | `npm test` |
| **AC-3** | `CONST-SYNC-02`, `CONST-DOM-05` | `web/tests/unit/gds/orchestrator.test.ts`, `web/tests/unit/gds/live-verify.test.ts` | `npm test` |
| **AC-4** | `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04` | `web/tests/unit/gds/live-gds-actions.test.ts` | `npm test` + AuthZ/redaction check |
| **AC-5** | `CONST-UI-01`, `CONST-UI-02`, `CONST-UI-04`, `CONST-UI-05` | `web/tests/unit/gds/live-gds-actions.test.ts` + `sloplint` | `npm run ui:lint`, `typecheck`, `eslint` |

**Critical Test Scenarios**:
- **Happy Path**: Parallel triad search (`TravelsNetwork` + `Al-Saboor` + `TFC`), cross-engine itinerary dedup surfacing cheapest net + savings, Al-Saboor 31d calendar & fare rules fetch, saving into `live_gds_quotes`, and `SAER-WIN-02` `"Was vs Now"` live verify, covers **AC-1**, **AC-2**, **AC-3**, **AC-4**.
- **Failure / Resilience / Pacing**: `90s` cache hit preventing duplicate upstream RPC calls, `18s` timeout / offline daemon / cooldown returning partial results without failing other engines, `multi_city` cleanly skipping TFC, non-loopback SSRF host rejection, `admin_gds` setting `active_gds_lock_until`, covers **AC-1**, **AC-3**.
- **AuthZ & `T-061` Zero-Leak Redaction**: Unauthenticated rejection, `staff` response strictly stripped of supplier IDs/engine labels/commissions/net/margins/savings across search & live-verify while `super_admin` receives complete breakdown, covers **AC-4**, **AC-5**.

**Release Gates Required**:
- `node ./node_modules/next/dist/bin/next typegen && npm run typecheck && npx tsc --noEmit -p tests/e2e/tsconfig.json`
- `npm run lint` (`0` errors)
- `npm run ui:lint -- components/admin/gds app/admin/(dashboard)/desk/live-gds`
- `npx vitest run tests/unit/gds/`
- `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
Group flight blocks synced from B2B portals are 100% Economy-only on fixed departure dates. Pilgrims frequently ask for Business Class, non-group dates, open-jaw/multi-city itineraries, or last-minute seats where live GDS/NDC pricing is required. Similarly, before collecting bank payment on a previously quoted package or group ticket, agency staff need a 1-click live price/seat sanity check against the winning supplier (`SAER-WIN-02`) without triggering a full background sync scan.

### Options Considered
1. **Option 1 — Loopback MCP Triad Orchestrator + Centralized Live Verify in `web/lib/gds/` & `web/lib/v2-engine/`** (Chosen): Reuses the exact Zero-Chrome Pure-HTTP daemons already provisioned on `127.0.0.1:8788–8799`, shares PostgreSQL `vendor_rate_limit_state` leases with background sync, and centralizes all pricing, dedup, and `T-061` redaction inside `web/`.
2. **Option 2 — Direct portal HTTP calls inside Next.js Route Handlers**: Would duplicate authentication, session cookies, and proxy/cooldown logic already isolated in the 12 thin MCP daemons.

### Rationale
Option 1 preserves strict separation of concerns (`D-11`, `D-12`, `D-17`), keeps zero credentials or browser dependencies inside Next.js, and ensures background sync automatically yields (`active_gds_lock_until`) whenever an admin runs an interactive GDS search or live verify.

### Consequences
- **Positive**: Sub-second cache hits on repeated queries; partial-failure resilience across 4 live GDS engines; zero wholesale leaks to `staff`; clean reusable UI ready for Slice 6 Quote Builder embedding.
- **Negative / Tradeoffs**: Requires the target loopback MCP daemons to be running locally or on the Droplet (`systemd`) for live results (gracefully reports `Offline` pill when a daemon is stopped).
- **Neutral**: Zero database schema migration required because `live_gds_quotes` and `vendor_rate_limit_state` were already provisioned in Slice 1 (`Spec 0078`).

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md) · [`17-v2-admin-os-and-storefront-blueprint.md`](../redesign-notebook/17-v2-admin-os-and-storefront-blueprint.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
- [ ] Embed `LiveGdsDesk` ("Add to Quote" callback) and `LiveVerifyDriftModal` directly inside Slice 6's `/admin/desk/quotes` Multi-Option Quote Builder.
