# 0070. SAER.PK v2 Quota-Safe Direct HTTP Sync Rewrite (`:8789`)

**Date**: 2026-12-23
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #95 (Slice 91)
**Constitutional Invariants**: `CONST-DOM-03`, `CONST-DOM-05`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEO-03`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `C:\dev\saer-mcp\**`
- `web/docs/specs/0070-saer-v2-quota-safe-direct-sync-rewrite.md`
**UI Surface Mode**: None

---

## Summary

This specification rewrites `C:\dev\saer-mcp` (`127.0.0.1:8789`, `x-saer-token`) from a Chrome CDP browser-tab evaluator into a pure Node 22 direct HTTP MCP `v2.1` server modeled on `C:\dev\rahimia-mcp`. It eliminates Windows background-tab CDP stalls, enforces Bearer-to-Bearer JWT rotation, rolling hourly request caps well below SAER's live `180–200 req/hr` quota, and structured `:59..:03` `HTTP 502` `transient_reload` reporting without tripping false 60-minute WAF lockouts. It adds selective bounded RPC scopes well below the 300-second ceiling for With-Flight Umrah, single-request Group Tickets, grouped Land-Only packages, and 12-hour contracted Hotel Stays SAR tariffs, while tagging exact `portal_<24hex>` provenance, computing verified CWB and Infant pricing with `16,000 PKR` discount and quote drift canaries, and emitting full `al-ramlah-vendor-sync/v2.1` envelopes.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Platform Engineer, I want `saer-mcp` to call `https://api.saer.pk` directly over Node 22 `fetch` with strict `concurrency = 1` human pacing and a persistent rolling hourly request cap so scheduled and bootstrap syncs never stall in background Chrome tabs or trigger SAER's hidden `HTTP 429` hourly lockout.
- As an Operations Lead, I want SAER's resold UpSky and SkyPass Group Tickets tagged with exact `portal_<24hex>` hashes for automatic `backup_standby` failover while SAER's 40-hotel Umrah packages, grouped Land-Only packages, and 12-hour SAR hotel benchmarks sync accurately with verified CWB, Infant, and `16,000 PKR` discount drift visibility.

**Acceptance criteria**:
- **AC-1 (Pure Direct HTTP Client, Bearer-to-Bearer JWT Rotation & Read-Only Allowlist — `SG-03`, `SG-09`, `SG-17`)**:
  - When executing any steady-state inventory, search, or sync tool (`status`, `inventorySummary`, `packagesSearch`, `landPackagesSearch`, `packageDetails`, `packageVerifyPrice`, `ticketsSearch`, `exportAlramlah`, `pushAlramlah`, and split export RPCs), `C:\dev\saer-mcp` shall communicate directly with `https://api.saer.pk` via Node 22 `fetch` with zero Playwright/CDP dependency (retaining CDP `:9335` strictly as optional manual 2FA login / legacy export).
  - When acquiring or refreshing credentials, `auth.ts` shall authenticate via `POST /api/agencies/unified-login`, persist the rotating JWT atomically (`0600`) in `~/.saer-mcp/session.json` with secret scrubbing, proactively rotate before `exp - 15m` via `POST /api/auth/refresh` sending `Authorization: Bearer <access_token>` (never cookie-only), handle `two_factor` responses with 0 retries (`totp_required`), and reject any non-allowlisted or mutating path (`/book`, `/send-to-desk`, `/cancel`, `/pay-ledger`, `/deposits`, `/ticket-bookings/`, `/fare-offer`, `/remake`, `/flight-search/*`, `/public-pay/*`) before network I/O.
- **AC-2 (Rolling Hourly Quota Cap, Human Pacing, Zero-Retry Breaker & `:59..:03` `502` `transient_reload` — `SG-02`, `SAER-EC-01`, `SAER-EC-17`)**:
  - While pacing upstream requests under a global `concurrency = 1` FIFO lock, `pacing.ts` shall enforce randomized human jitter (`4–8s` standard API calls, `10–14s` deep `?flight=` expansions, `<= 5 req/60s` sliding burst guard) and persist rolling 60-minute request timestamps atomically (`0600`) to `~/.saer-mcp/quota.json`, blocking requests before network dispatch whenever the rolling hourly cap (`<= 90 req/hr` total, `<= 60 req/hr` `/flight-board`, configurable cap clamped to `10..120`) is exhausted.
  - When upstream returns `HTTP 429`, `403`, `500`, `503`, `504`, `520–530`, or a Cloudflare/HTML anti-bot challenge, the client shall execute `0` retries and persist `~/.saer-mcp/cooldown.json` (`0600`) for `Math.max(3600s, Retry-After + 120s)`.
  - When upstream returns `HTTP 502` during the `:59..:03` top-of-hour Uvicorn reload window, the client shall execute `0` retries, refrain from writing a 60-minute WAF ban to `cooldown.json`, and throw structured `SaerTransientReloadError` (`failureKind: "transient_reload"`, `httpStatus: 502`, `deferredUntilIso: now + 4m`), serialized cleanly by the `:8789` coordinator.
- **AC-3 (Split Bounded RPCs, Physical Flight Dedup, `404` Churn Separation & Single-Call Tickets — `SG-04`, `SG-05`, `SG-10`, `SG-11`, `SG-14`, `SG-18`)**:
  - When `exportAlramlah` (or dedicated split RPCs `exportSummary`, `exportDeepFlights`, `exportTickets`, `exportLandPackages`, `exportHotelStays`) is invoked, uncached `?flight=` expansions in any single RPC shall be capped at `<= 10` (`< 180s`, well below the `300s` ceiling; overflow IDs reported in `deferredFlightIds[]`, never `failedFlightIds[]`), `boardCache` TTL shall be `25m`, and physically duplicate cross-portal flights (`37` live clusters) shall deduplicate before expansion keeping lowest positive `from_price` then highest `seats`.
  - When `?flight=<id>` returns `HTTP 404` (`"This flight is no longer on the list."`), the client shall evict that flight from cache and report it strictly in `churnedExternalIds[]` (never `failedIds[]` / `failedFlightIds[]`) so normal flight churn never suppresses reconciliation.
  - When fetching Group Tickets, the client shall execute a single `GET /api/flights/agency?limit=1000&landing=0` request (zero `offset=` loop), compute stops strictly from `legs[]` (`isDirect`, `stops`, `viaAirportCode`, `outboundSegments`, `returnSegments`, final `destinationCode`), parse `legs[1]`/`ret_raw`/`baggage_split`/`seats_plus`, and quarantine expired (`< todayPkt`) or inverted (`ret < dep`) tickets.
  - When syncing Land-Only (`scope: "land_only"` or `includeLandOnly: true`) or Hotel Stays (`scope: "hotel_stays"` or `includeHotelStays: true`), the client shall use the live `POST /api/public-packages/search` (`with_flight: false`, `arrival_airport`, `exit_airport`, `custom_nights`, `room_distribution`, `children_room_split`) exporting grouped `land_only` cards with `hotelOptions[]` (never 207 flat cards), and 12-hour cached `POST /api/public-packages/hotel-stays` emitting native SAR tariffs (`currency: "SAR"`, `roePkrPerSar: 75.5`, `nightlyRatesSar`, `privateRoomNetNightlyPkr`, `sharingNetNightlyPkr`, `hotelTariffHash`).
- **AC-4 (Exact `portal_<24hex>` Provenance Tagging & `upstreamRefs` — `SG-01`, `DEDUP-06`, `FLOW-09`)**:
  - When mapping any `portal_<24hex>_<upstreamId>` flight or ticket, the mapper shall set `upstreamSource` to the exact lowercase `"portal_<24hex>"` hash (so `portal_6a47f347cb7e30814815e0c6` matches UpSky and `portal_6a47f3cfcb7e30814815e0c8` matches SkyPass in `VENDOR_REGISTRY` for `group_ticket`-scoped `backup_standby` cutover while SAER 40-hotel Umrah packages remain live) and emit structured `upstreamRefs` (`flight_id`/`ticket_id`, `portal_hash`, `upstream_ticket_id`, `tour_id`, `group_id`, `group_price_detail_id`, `sid`, `booking_tag`).
- **AC-5 (Accurate CWB & Infant Pricing, `16,000 PKR` Discount & Quote Canaries, Hotel/Baggage Hygiene & Full MCP `v2.1` Compliance — `SG-06`, `SG-08`, `SG-13`, `SG-15`, `SG-16`, `SAER-EC-03..20`)**:
  - The mapper shall emit `schemaVersion: "al-ramlah-vendor-sync/v2.1"`, `vendor: "saer"`, `authHealth`, `pricingModel` (`priceBasis: "b2b_net"`, `supportsCommissionDeduction: false`, `commissionAppliedPkr: 0`, `preDeductedDiscountPkr: observed ?? 16_000` — NEVER double-subtracting `16,000 PKR`), `fulfillmentPolicy` (`supplierTier: "consolidator"`, `seatFulfillmentMode: "prepaid_unheld"`, `holdTtlMinutes: 60`, `bankSettlementReady: true`, explicit unheld-seats desk warning), `discountCanary` (12h `GET /api/agencies/me` + `GET /api/discounts/:id` + optional read-only `POST /api/umrah-orders/quote` drift check), `reconciliation`, `churnedExternalIds`, `failedIds`, `quarantineWarnings`, and `quarantinedItems`.
  - With-Flight packages shall join cached `/flights/agency` rows (`0` extra requests) to enrich `mealIncluded`, `seatsPlus`, `upstreamRefs`, and exact closed-form `childWithoutBed = Math.round(adult_selling + 68_025)` + `infant = 72_230` (when `infant_fare_pending === false`), while Land-Only emits `childWithoutBed = 69_025` and `infant = 42_230` (preferring live `/search` `prices.<room>` values).
  - Normalizers shall resolve `"SAUDI ARABIAN AIRLINES"` -> `"SV"`, prepend carrier IATA to bare numeric flight numbers (`"739"` -> `"SV 739"`), preserve 1-stop `FZ` via `DXB` segments and `MED` 2-leg `madinah_makkah` vs `JED` 3-leg `makkah_madinah_makkah` stays, compute `arrivesNextDay`, convert hotel `distance_meters < 50` (`0m`) -> `null`, retain contracted slash/`OR SIMILAR` hotels with `orSimilar: true` while stripping generic placeholders and broken YouTube URLs (`v=YOUR_LINK`, `youtube.com/results?`), normalize `"IKG"` -> `"KG"` with numeric `baggageKg`, keep omitted `sharing` (`9,321` rows) strictly `null`, round fractional PKR via `Math.round`, and set `includesVisa: true`, `includesTransport: true`, `includesZiyarat: false`, `giftedInclusions: []`, `hotelMealPlan: "room_only"`.
- **AC-6 (Strict Coordinator Parity, Zero Live Network Calls, Build & Comprehensive Offline Test Suite)**:
  - Coordinator (`127.0.0.1:8789`, `x-saer-token`, `GET /api/health` returning `name: "saer-mcp"`) shall enforce strict `assertCoordinatorRole` (throwing on `"none"`), atomic `0600` token lifecycle with `SIGINT`/`SIGTERM` cleanup, and full `RemoteCore` error reconstruction (`SaerCooldownError`, `SaerTransientReloadError`, `SaerAuthExpiredError`, `SaerTotpRequiredError`).
  - `npm run typecheck`, `npm run lint` (`0` errors, `0` `any`/`@ts-ignore`/`eslint-disable`), `npm run build`, and offline `npm test` (`vitest run` with realistic SAER fixtures and zero live calls to `saer.pk`) shall pass 100%.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure Node 22 Direct HTTP Rewrite (`C:\dev\rahimia-mcp` Architecture) With Optional CDP Login Fallback & `al-ramlah-vendor-sync/v2.1` Compliance.

Replacing Playwright `page.evaluate(fetch)` with direct Node 22 HTTP + Bearer JWT rotation removes Windows background-tab stalls (`188s` -> `< 0.5s`) while preserving full backward compatibility with `web/lib/vendor-sync-runner/mcp-transport.ts` and all 14 existing MCP tool names.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No PostgreSQL schema changes required in this slice (Spec `0068` Migration `0016` already landed the `v2.1` columns and `VENDOR_REGISTRY` SAER entry). All state inside `C:\dev\saer-mcp` resides under `~/.saer-mcp/` (`0600` atomic files: `token`, `session.json`, `cooldown.json`, `quota.json`, `pacing-state.json`, `.env`).

### State Transitions
- **Auth State Machine**: `unauthenticated` -> `POST /api/agencies/unified-login` -> `authenticated (bearer_jwt, 8h exp)` | `totp_required (0 retries, 60m cooldown)` | `auth_expired (401, 0 retries, no WAF ban)`. When `exp - now <= 15m`, proactively rotates via `POST /api/auth/refresh` with `Authorization: Bearer <jwt>`.
- **Resilience State Machine**:
  - Rolling hourly quota exhausted (`>= 90/hr` total or `>= 60/hr` `/flight-board`) -> `SaerQuotaExceededError` (`429 COOLDOWN_ACTIVE`, zero upstream hit).
  - Upstream `502` within `:59..:03` -> `SaerTransientReloadError` (`502 TRANSIENT_RELOAD`, `4m` deferral, `cooldown.json` untouched).
  - Upstream `429/403/500/503/504/520–530/CF` or `502` outside `:59..:03` -> `SaerCooldownError` (`cooldown.json` written for `Math.max(3600s, Retry-After + 120s)`, 0 retries).
  - Upstream `?flight=` `404` -> `churnedExternalIds[]` (cache evicted, reconciliation preserved).

### API Surface (Coordinator RPC & MCP Tools)
| Endpoint / Tool | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | HTTP GET | Localhost `Host` allowlist | — | — | `{ name: "saer-mcp", version: "2.1.0", transport: "direct_http", schemaVersion }` | `403` |
| `POST /api/exportAlramlah` (`saer_export_alramlah`) | Coordinator RPC / MCP | `x-saer-token` (`timingSafeEqual`) | `shapes.exportAlramlah` | `scope?`, `includePackages`, `includeTickets`, `includeLandOnly`, `includeHotelStays`, `includeDiscountCanary`, `flightIds`, `maxFlightsToExpand`, `expandAllRows`, `groupByFlightMatrix` | `ExportAlramlahResult` (`al-ramlah-vendor-sync/v2.1` payload + `expandedFlightIds`, `deferredFlightIds`, `churnedExternalIds`, `failedFlightIds`, `hotelTariffHash`) | `401`, `429` (`COOLDOWN_ACTIVE`), `502` (`TRANSIENT_RELOAD`), `400` |
| `POST /api/exportSummary` / `exportDeepFlights` / `exportTickets` / `exportLandPackages` / `exportHotelStays` | Coordinator RPC | `x-saer-token` | Subset Zod shapes | Scope-specific bounded args (`<= 10` uncached flights/RPC) | `ExportAlramlahResult` (`< 180s`) | `401`, `429`, `502`, `400` |
| Existing 14 MCP tools (`saer_*`) | MCP stdio / RPC | `x-saer-token` | `shapes.*` | Preserved backward-compatible inputs | Pure direct-HTTP results + `v2.1` export | `401`, `429`, `502`, `400` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| `authHealth` | `authenticated`, `authMode: "bearer_jwt"`, `sessionExpiresAtIso`, `requiresOperatorLogin`, `cooldownActive` | Decoded HS256 JWT `exp` from `POST /api/agencies/unified-login` or `/api/auth/refresh` + `~/.saer-mcp/cooldown.json` |
| `pricingModel` | `priceBasis: "b2b_net"`, `supportsCommissionDeduction: false`, `commissionAppliedPkr: 0`, `preDeductedDiscountPkr` | `web/docs/vendors/saer/01-business-model-and-pricing.md` §3 + live `GET /api/discounts/:id` (`16,000 PKR`) + `GET /api/agencies/me/markup` |
| `fulfillmentPolicy` | `supplierTier: "consolidator"`, `seatFulfillmentMode: "prepaid_unheld"`, `holdTtlMinutes: 60`, `bankSettlementReady: true`, warnings | `web/lib/domain/vendor-registry.ts` (SAER entry) + `01-business-model-and-pricing.md` §4 (`credit_limit: 0`, manual WhatsApp desk confirmation) |
| `upstreamSource` & `upstreamRefs` | `"portal_<24hex>"` (e.g. `portal_6a47f347cb7e30814815e0c6` UpSky, `portal_6a47f3cfcb7e30814815e0c8` SkyPass) + booking IDs | Regex prefix extraction from `flight_id` / ticket `_id` + joined `/api/flights/agency` (`tour_id`, `group_id`, `group_price_detail_id`) and `/search` (`sid`, `booking_tag`) |
| With-Flight `trueNetPkr.{childWithoutBed, infant}` | `Math.round(adult_selling + 68_025)` (when joined) & `72_230` (when `infant_fare_pending === false`) | Closed-form verified formula (`01-business-model-and-pricing.md` §2.2, `0.00 PKR` error across 5 portals) + `/flights/agency` join |
| Land-Only `trueNetPkr.{childWithoutBed, infant}` | Live `prices.<room>.{child_without_bed, infant}` (fallback `69_025` / `42_230`) | `POST /api/public-packages/search` (`with_flight: false`) response |
| `calculatorCatalog.hotels[]` SAR tariffs | `currency: "SAR"`, `roePkrPerSar: 75.5`, `nightlyRatesSar`, `privateRoomNetNightlyPkr`, `sharingNetNightlyPkr` | 12h-cached `POST /api/public-packages/hotel-stays` (`total / nights / 75.50`) merged with `flight-board.hotels` |
| `discountCanary` | `discountGroupId`, `expectedPackageDiscountPkr: 16_000`, `observedPackageDiscountPkr`, `expectedTicketDiscountPkr: 0`, `observedTicketDiscountPkr`, `observedRoePkrPerSar`, `drifted` | 12h-cached `GET /api/agencies/me` -> `GET /api/discounts/:id` + `hotel-stays` ROE check + optional `POST /api/umrah-orders/quote` check |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Coordinator binds exclusively to `127.0.0.1:8789` with `Host` header allowlist (`127.0.0.1`, `localhost`, `[::1]`) and constant-time `x-saer-token` (`>= 24` chars, `0600`). Upstream `SAER_API_BASE` is pinned strictly to `https://api.saer.pk`.
- **Input & Read-Only Hygiene**: 100% Zod validation on RPC/MCP inputs and upstream responses; strict read-only path allowlist rejects all booking, deposit, cancellation, profile, and ungranted GDS/POS paths before network I/O; zero `any`, `@ts-ignore`, `@ts-expect-error`, or `eslint-disable`; zero `stdout` pollution.
- **Wholesale Cost & PII Redaction**: Client-facing `saer_format_quote` strips wholesale net rates, portal markup internals, and SAER branding (`CONST-SEC-03`). Logger and error classes scrub passwords, JWTs, Bearer headers, `x-saer-token`, emails, and cookies. `pushAlRamlahVendorSync` enforces allowlist (`https://alramlahtravels.com` or loopback only, blocking `*.saer.pk`).

### UI & Design Direction
N/A (backend-only MCP server).

### Configuration Required
- `~/.saer-mcp/.env` (outside Git): `SAER_EMAIL` (or `SAER_USERNAME`), `SAER_PASSWORD`, `ALRAMLAH_SYNC_URL`, `ALRAMLAH_SYNC_TOKEN` (or `VENDOR_SYNC_TOKEN`).
- Optional env overrides: `SAER_MCP_PORT` (`8789`), `SAER_MCP_HOURLY_CAP` (`10..120`, default `90`), `SAER_MCP_HOME`, `SAER_MCP_COOLDOWN_FILE`, `SAER_MCP_QUOTA_FILE`, `SAER_MCP_SESSION_FILE`.

---

## Build Plan

- [x] **Task 1**: Author Spec `0070` (`web/docs/specs/0070-saer-v2-quota-safe-direct-sync-rewrite.md`) — satisfies **AC-1**..**AC-6**
- [x] **Task 2**: Rewrite `auth-vault.ts`, `logger.ts`, `site/pacing.ts` (rolling hourly quota ledger, `4–8s`/`10–14s` pacing, `Retry-After` breaker, `:59..:03` `502` `transient_reload`), `site/auth.ts` (direct `unified-login` + Bearer-to-Bearer `/api/auth/refresh` + 2FA detection), `site/client.ts` & `site/api.ts` (pure Node 22 direct HTTP + read-only allowlist) — satisfies **AC-1**, **AC-2**
- [x] **Task 3**: Rewrite `site/packages.ts` (25m cache, pre-queue corrupt/lead-time quarantine, physical flight dedup, `<= 10` uncached expansions/RPC, `404` churn separation, exact live Land-Only `/search`, 12h `POST /hotel-stays`, 12h `/agencies/me` + `/discounts/:id` + `/quote` canaries, `segments[]`, `arrivesNextDay`, `MED` 2-leg stays) and `site/tickets.ts` (single-call `/flights/agency?limit=1000&landing=0`, zero `offset=` loop, true `legs[]` stops/segments, `seats_plus`, `baggage_split`, `IKG->KG`) — satisfies **AC-3**, **AC-5**
- [x] **Task 4**: Upgrade `domain/aliases.ts`, `domain/ranking.ts`, `formatters/alramlah-studio.ts` (full `al-ramlah-vendor-sync/v2.1` schema & mapper, `portal_<24hex>` provenance, `upstreamRefs`, CWB/Infant pricing, hotel `0m->null` & slash/`OR SIMILAR` retention, grouped Land-Only, 12h SAR `calculatorCatalog.hotels`), `core.ts` (selective scopes + split RPCs + ticket-to-board join), `server.ts`, `remote.ts`, `index.ts`, `playbook.ts` — satisfies **AC-3**, **AC-4**, **AC-5**, **AC-6**
- [x] **Task 5**: Build comprehensive 100% offline Vitest test suite (`tests/fixtures/saer-v2-fixtures.ts` + `tests/spec-0070-*.test.ts` + updated existing suites) and verify `typecheck`, `lint`, `test`, `build`, and `saer-mcp` `cdd:check` — satisfies **AC-1**..**AC-6**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-02`, `CONST-SEC-03` | `C:\dev\saer-mcp\tests\spec-0070-http-auth-and-quota.test.ts` | `npm test` (offline) |
| **AC-2** | `CONST-SYNC-02`, `CONST-SYNC-03` | `C:\dev\saer-mcp\tests\spec-0070-http-auth-and-quota.test.ts`, `tests\pacing.test.ts` | `npm test` (offline) |
| **AC-3** | `CONST-SYNC-02`, `CONST-SYNC-03` | `C:\dev\saer-mcp\tests\spec-0070-split-rpcs-and-churn.test.ts` | `npm test` (offline) |
| **AC-4** | `CONST-DOM-03`, `CONST-SEC-04` | `C:\dev\saer-mcp\tests\spec-0070-v2-1-provenance-and-pricing.test.ts` | `npm test` (offline) |
| **AC-5** | `CONST-DOM-03`, `CONST-DOM-05`, `CONST-SEO-03` | `C:\dev\saer-mcp\tests\spec-0070-v2-1-provenance-and-pricing.test.ts`, `tests\spec-0064-ac5.test.ts` | `npm test` (offline) |
| **AC-6** | `CONST-SEC-03`, `CONST-SYNC-01` | `C:\dev\saer-mcp\tests\coordinator\owner-and-timeout.test.ts`, `tests\security\logger-and-readonly.test.ts` | `npm run typecheck && npm run lint && npm test && npm run build` |

**Critical Test Scenarios**:
- **Happy Path**: Offline end-to-end `exportAlramlah` across `summary`, `deep_flights`, `tickets`, `land_only`, and `hotel_stays` scopes producing strict `al-ramlah-vendor-sync/v2.1` payloads with `portal_<24hex>` tags, CWB/Infant rates, 12h SAR hotel rates, and `16,000 PKR` discount canary (`covers: AC-1, AC-3, AC-4, AC-5`).
- **Failure / Quota / Reload / Churn**: Rolling hourly quota refusal before network; `HTTP 429` with `retry-after: 2103` persisting `>= 60m` cooldown with 0 retries; `:59..:03` `HTTP 502` throwing `SaerTransientReloadError` (`4m` deferral, `cooldown.json` untouched) vs non-window `502` tripping breaker; single-flight `404` evicted into `churnedExternalIds` without populating `failedIds` (`covers: AC-2, AC-3`).
- **Auth / Security / Edge Cases**: Bearer-to-Bearer `POST /api/auth/refresh` sending `Authorization: Bearer`, 2FA `verify_required` zero-retry halt, mutation path allowlist rejection, secret scrubbing, `fixid=3797` `-11d` quarantine, `fixid=3769` expired skip, `SAUDI ARABIAN AIRLINES` -> `SV`, `FZ` 1-stop via `DXB` landing `MED`, `0m` distance -> `null`, `IKG` -> `KG`, omitted `sharing` -> `null`, and `16,000 PKR` / `ticket_discount > 0` / quote drift canary alerts (`covers: AC-1, AC-4, AC-5, AC-6`).

**Release Gates Required** (inside `C:\dev\saer-mcp`):
- `npm run typecheck` (`0` errors)
- `npm run lint` (`0` errors)
- `npm test` (`100%` offline passing, `0` live HTTP calls to `saer.pk`)
- `npm run build` (`dist/index.js` + `dist/core.js` compiled cleanly)

---

## Context, Options Considered & Consequences

### Context
Forensic auditing of `api.saer.pk` (`web/docs/vendors/saer/` Modules `01`–`10`) uncovered 18 critical bugs (`SG-01`–`SG-18`) in the legacy Chrome CDP `saer-mcp`: Windows background-tab `page.evaluate(fetch)` stalls (`188.5s` vs `386ms` direct HTTP), broken cookie-only `/api/auth/refresh`, an undocumented `~180–200 req/hr` hourly `429` ceiling with `:00` Uvicorn `502` reloads, ignored `offset=` pagination on `/flights/agency`, 40 wasted duplicate flight expansions, `404` flight churn blocking reconciliation, zero Land-Only / Hotel-Stays syncing, hardcoded `"saer-agency"` hiding UpSky/SkyPass portal provenance, and missing CWB/Infant/discount-canary signals.

### Options Considered
1. **Option 1 — Pure Node 22 Direct HTTP Rewrite (`C:\dev\rahimia-mcp` Pattern) + Optional CDP Login**: Replace all data fetches with direct Node 22 `fetch`, Bearer-to-Bearer JWT rotation, persistent rolling hourly quota ledger, split bounded RPCs, and full `v2.1` envelope compliance while keeping optional `npm run login` CDP for manual 2FA.
   - *Pros*: Eliminates `188s` Chrome stalls, cuts RPC wall time well under `180s`, prevents `429` bans with a persistent rolling hourly ledger, enables Linux cloud VM deployment (Slice 94), and aligns 1:1 with `rahimia-mcp` and `web/lib/validations/vendor-sync.ts`.
   - *Cons*: Requires careful test-fixture migration from legacy `page.evaluate` mocks to direct `fetch` mocks.
2. **Option 2 — Patch Legacy Chrome CDP `saer-mcp` In-Place**: Keep Playwright CDP `page.evaluate` and patch pacing/schemas only.
   - *Pros*: Fewer changes to legacy mocks.
   - *Cons*: Leaves `188s` background-tab throttling, Chrome profile lock fragility, and heavy RAM footprint on the future Linux Sync VM unaddressed.

### Rationale
Option 1 directly resolves all 18 audited defects (`SG-01`–`SG-18`, `SAER-EC-01`–`SAER-EC-20`) and aligns `saer-mcp` with Al Ramlah's `al-ramlah-vendor-sync/v2.1` architecture and `CONST-SYNC-02` / `CONST-SYNC-03` invariants.

### Consequences
- **Positive**: Sub-second direct API latency, mathematically guaranteed hourly quota headroom (`<= 90/hr` total / `<= 60/hr` `/flight-board`), zero false 60-minute lockouts on `:59..:03` `502` reloads or single-flight `404` churn, automatic UpSky/SkyPass ticket standby failover without harming SAER's 40-hotel Umrah packages, and live Land-Only + SAR hotel benchmark feeds.
- **Negative / Tradeoffs**: Legacy CDP `page.evaluate` test harnesses must be migrated to pure `fetch` injection; optional `saer_package_export` (native white-label PDF/ZIP modal) still requires manual Chrome `:9335` if ever invoked interactively.
- **Neutral**: Wave 2 will update `web/lib/vendor-sync-runner/mcp-transport.ts` to flip `saer` off `CDP_BACKED_RUNNER_VENDORS` and schedule the new `land_only` and `hotel_stays` scopes cleanly; until then, `exportAlramlah` maintains full backward compatibility with Wave 1 `web/` calls.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md) · [`OWNER_DECISIONS.md`](../audit/OWNER_DECISIONS.md) · [`docs/vendors/saer/08-clone-blueprint-and-sync-mapping.md`](../vendors/saer/08-clone-blueprint-and-sync-mapping.md) · [`docs/vendors/saer/10-exhaustive-catalog-census-and-edge-cases.md`](../vendors/saer/10-exhaustive-catalog-census-and-edge-cases.md)
- [x] Wave 2 (`web/` cutover): Update `web/lib/vendor-sync-runner/{mcp-transport,orchestrator}.ts` to remove `"saer"` from `CDP_BACKED_RUNNER_VENDORS`, invoke split `saer` scopes (`summary`, `deep_flights <= 10`, `12h` `land_only` + `hotel_stays`), and reconcile `scope.md` + `AGENTS.md`.
