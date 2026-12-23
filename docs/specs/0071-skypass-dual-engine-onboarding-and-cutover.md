# 0071. SkyPass Travel & Tours Dual-Engine Onboarding & SAER Portal #2 Cutover

**Date**: 2026-12-23
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #96 (Slice 92)
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-03`, `CONST-DOM-05`, `CONST-SEC-01`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEC-08`, `CONST-SEO-03`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `C:\dev\skypass-mcp\**` (Wave 1 — standalone pure-HTTP MCP `v2.1` server, coordinator `:8794`, CLI, offline Vitest suite)
- `web/docs/specs/0071-skypass-dual-engine-onboarding-and-cutover.md` (Wave 1 — this specification)
- `web/lib/vendor-sync-runner/*`, `web/db/seed.ts`, `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/mcp_config*.json`, `web/scripts/verify-cdd.mjs`, `web/tests/unit/spec-0071-*.test.ts` (Wave 2 — `web/` runner split-RPC wiring, multi-harness MCP registration, and SAER Portal #2 cutover verification)
**UI Surface Mode**: None (pure-HTTP adapter & sync cutover; Admin Studio staging & Adult-only ticket UX already governed by Specs 0068–0069)

---

## Summary

This specification defines the pure Node 22 HTTP MCP `v2.1` server (`C:\dev\skypass-mcp`, localhost coordinator `127.0.0.1:8794`) and cutover plan for **SkyPass Travel & Tours (`https://skypass.pk`)**. SkyPass is the confirmed direct originator of SAER Portal #2 (`portal_6a47f3cfcb7e30814815e0c8`, `5/5` exact `ticket_id === group_id`, `0 PKR` median pass-through) and operates two independent engines: live Group Tickets (`236` unique flights across `10` airlines and `27` sectors including `14` 1-Stop routes) and an independent Arch Tech Umrah Group Packages API (`195` flight cards × `15` hotel tiers = `2,925` rows in a single `20.95 MB` SSR response). Wave 1 delivers the fully tested, strictly read-only `C:\dev\skypass-mcp` server with split bounded RPCs, mechanical route blocking against seat soft-holds and cross-agency PNR leaks, Sucuri WAF pacing and challenge handling, HTML entity decoding, zero-sharing coercion, Adult-only ticket tagging, and `al-ramlah-vendor-sync/v2.1` export compliance; Wave 2 wires `web/` runner cutover and multi-harness MCP parity.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an Operations Lead, I want direct SkyPass Group Tickets (`skypass_mcp`, prefix `SKY`) synced without browser overhead so we supersede SAER Portal #2 (`portal_6a47f3cfcb7e30814815e0c8`) with fresher inventory (`+40` extra live tickets) while keeping SAER as automatic `backup_standby` failover.
- As a Studio Curator, I want SkyPass Umrah Packages grouped per flight card (`195` cards × `15` hotel tiers), HTML-decoded, zero-sharing coerced to `"On Request"`, and exported with `bankSettlementReady: false` so `web/` ingests them staged with delta-hash skipping until Umrah settlement banks are confirmed with SkyPass Islamabad (`051-8489184`).
- As a Security & Platform Engineer, I want a mechanical read-only URL/method allowlist that makes it impossible for `skypass-mcp` to lock wholesale seats (`POST /agents/check-seats-available`), touch cross-agency PNR leak pages (`/agents/agent-all-*`, `SEC-01`), or send cookies to `http://` or unrelated `skypassair.com`.

**Acceptance criteria**:
- **AC-1 (Pure HTTP Client, Cookie Pinning, Sucuri Pacing & WAF Challenge Cooldown)**:
  - `C:\dev\skypass-mcp` shall run on pure Node 22 `fetch()` with zero headless browser or Playwright dependencies, loading `SKYPASS_EMAIL` / `SKYPASS_PASSWORD` strictly from `process.env` or `~/.skypass-mcp/.env` (`0600` local files; never committed or logged).
  - The client shall pin cookies strictly to `https://skypass.pk` (remediating `SEC-02` missing upstream `Secure` cookie attribute), never attach or ingest cookies for `http://` or non-`skypass.pk` hosts (including `skypassair.com`), and enforce `redirect: "manual"`.
  - Requests shall serialize through a `concurrency = 1` FIFO lock with `4–14s` human jitter persisted to `~/.skypass-mcp/.slot.json` plus a Sucuri sliding-window rate guard (`<= 5 req/60s`).
  - On HTTP `403`, `429`, `500`, `502`, `503`, `504`, `520–530`, `x-sucuri-block`, `cf-mitigated`, or Sucuri/Cloudflare HTML/JS challenge pages (without false-positiving on normal `server: Sucuri/Cloudproxy` + `x-sucuri-id` `200 OK` responses), the client shall perform `0` retries, trip persistent `cooldown.json` (`>= 60m`, honoring `Math.max(3600s, Retry-After + 120s)`), and surface structured `waf_cooldown` errors.
- **AC-2 (Hard Mechanical Read-Only Safety Allowlist — `SKY-GAP-01`, `SKY-GAP-02`, `SKY-EC-14`)**:
  - Every outbound request shall pass `assertAllowedSkyPassRequest(method, urlOrPath)` before `fetch()` executes.
  - The allowlist shall permit ONLY: `GET /login`, `POST /login`, `GET /agent-dashboard`, `GET /agents/book-group-tickets`, `POST /agents/filter-groups` (restricted to known `top_filters` values), `GET /agents/book-tickets/booking-details/<encryptedId>`, `GET /agents/book-umrah-packages-api`, and `GET /agents/bank_details?type={ticketing|umrah}`.
  - The guard shall mechanically reject with explicit safety errors: all mutating seat soft-hold and booking routes (`/agents/check-seats-available`, `/agents/release-seats`, `/agents/submit-ticket-booking`, `POST /agents/book-umrah-packages-api/booking-details/*`, `/agents/cancel_booking`, `/agents/adjust_payment_booking`, `/agents/get_agent_payment_form`, `/agents/update-notification-view`), all `7` cross-agency `11,574`-PNR leak booking queues (`/agents/agent-all-*`, `/agents/agent-on-hold-partial`, `/agents/agent-credit-given`, `/agents/all-on-hold-bookings`), separate entity `skypassair.com` (`/Agent/*`), non-HTTPS URLs, path traversal, and non-`GET`/`POST` methods.
- **AC-3 (Engine A — Live Group Tickets, 1-Stop Routes, Adult-Only Tagging & Stable Keys)**:
  - Sweeping active `POST /agents/filter-groups` categories (`Umrah`, `KSA-One-Way`, `UAE-One-Way`, `OM-One-Way`, `BAH-One-Way`, plus optional `QATAR-One-Way`/`UK-One-Way`) shall parse all corridors, deduplicate within-category duplicate PNR blocks (`238 -> 236`), normalize double-unit baggage (`"20+07 kg KG"` -> `"20+07 KG"`), and preserve nullable tri-state `mealIncluded` (`true | false | null`).
  - Multi-leg rows shall distinguish Round-Trip (`category === "Umrah"` or `lastLeg.to === firstLeg.from`) from 1-Stop Connecting One-Way (`ISB-MCT-RUH`, `ISB-MCT-JED`, `PEW-MCT-JED`, `SKT-DXB-ELQ`, `SKT-DXB-DMM`), setting `destinationCode` to the FINAL destination airport, `isDirect: false`, `stops: 1`, `viaAirportCode`, canonical leg-chain `outboundFlightNumber` (`OV564+OV265`), and full `outboundSegments[]` (`leg: 1..2`).
  - Every Group Ticket shall emit `adultOnly: true`, `allowsChildren: false`, `allowsInfants: false`, `infantPolicy: "on_call"`, `trueNetPkr: { adult, child: null, infant: null }` (never reading commented JS prices), and deterministic flight keys (`sky-tix-<ticket_id>` once enriched via read-only Phase 2 `booking-details/<encryptedId>` `var av = Number(N)`, or `sky-tix-sig-<sha256_12>` pre-enrichment — never keying on Laravel's rotating encrypted URL IV).
- **AC-4 (Engine B — Grouped Umrah Packages, HTML Entity Decoding, Zero-Sharing Coercion & Madinah-First 1-Stop Support)**:
  - Parsing `GET /agents/book-umrah-packages-api` (`Accept-Encoding: br, gzip`) shall decode HTML entities (`&amp;` -> `&`, e.g., `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR`) prior to hotel parsing, group all `15` hotel tiers into `hotelOptions[]` under one `AlRamlahVendorSyncPackageV2` per flight card (`vendorExternalRef: "sky-umr-<group_oid_uuid>"`), and parse `seatsAvailable` strictly from the trailing URL integer `/<total_seats>` (never as `durationDays`).
  - Zero or negative room prices (`Sharing = 0` on `Madinah Markazia / Similar` tiers) shall coerce strictly to `null` (`"On Request"`) without dropping the hotel option or package, selecting the lead option by lowest positive adult tier price.
  - Madinah-arrival 1-Stop Flydubai cards (`LYP-DXB-MED-DXB-LYP`) shall emit `arrivalAirportCode: "MED"`, `citySequence: "madinah_makkah"`, arrival-first `stays[]` (`leg: 1 madinah`, `leg: 2 makkah`), `isDirect: false`, `stops: 1`, `viaAirportCode: "DXB"`, and 2-leg `outboundFlight.segments` + `returnFlight.segments`.
  - Hotel distance metadata shall parse `"650 M"`, `"1200 M"`, bare `"1100"`/`"450"` meters (`< 50m -> null`), `"Shuttle"` (`isShuttle: true`), `"Markazia"` (`isShuttle: false`), and `orSimilar` on `/` or `similar`, always trusting the Umrah package table column for city (never misfiled `/agents/makkah-hotels`).
- **AC-5 (Split Bounded RPCs, MCP `v2.1` Envelope, Coordinator `:8794`, MCP Stdio & CLI)**:
  - `exportAlramlah` shall support split bounded modes (`engine: "tickets" | "umrah" | "probe_details" | "both"`, `includeTickets`, `includePackages`, `maxDetailsToProbe <= 8`) plus dedicated RPCs `exportTickets`, `exportUmrahCatalog`, and `probeBookingDetails` (`<= 8` detail GETs/RPC) so every single RPC completes well under `300s`.
  - Exported payloads shall strictly conform to `al-ramlah-vendor-sync/v2.1` (`vendor: "skypass"`, `authHealth`, `pricingModel` [`b2b_net`, `commissionAppliedPkr: 0`], `fulfillmentPolicy` [`bankSettlementReady: true` for tickets-only vs `false` when Umrah packages are included], `reconciliation`, `upstreamRefs`, `churnedExternalIds`, `failedIds`, `quarantinedItems`, `warnings`).
  - Single-owner localhost coordinator on `127.0.0.1:8794` shall serve `GET /api/health` and `GET /health` (`{ name: "skypass-mcp", version: "0.1.0" }`), authenticated `POST /api/<method>` and `POST /rpc` gated by `x-skypass-token` (`0600` atomic `~/.skypass-mcp/token`), throw loudly when `role === "none"`, clean up token on `SIGINT`/`SIGTERM`, and expose MCP stdio server (`dist/index.js`) + CLI (`dist/cli.js`: `status`, `export-alramlah`, `export-tickets`, `export-umrah`, `probe-details`).
- **AC-6 (Wave 2 — `web/` Runner Cutover, Multi-Harness Registration & SAER Portal #2 Standby Verification)**:
  - Wave 2 shall wire split SkyPass transport calls (`exportTickets`, `exportUmrahCatalog`, bounded `probeBookingDetails`) in `web/lib/vendor-sync-runner/`, register `skypass` across `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, and plugin `mcp_config.json`, extend `verify-cdd.mjs` Gate 3, and verify SAER Portal #2 (`portal_6a47f3cfcb7e30814815e0c8`) `group_ticket` auto-staging into `backup_standby` when `skypass_mcp` is active while SkyPass Umrah packages ingest `staged` with delta hashing.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure Node 22 HTTP Dual-Engine MCP `v2.1` Server (`C:\dev\skypass-mcp` `:8794`) modeled on `rahimia-mcp` with Split Bounded RPCs and Mechanical Read-Only Allowlist.

Pure HTTP eliminates Chromium profile lock contention and memory bloat while keeping every RPC well under the `300s` ceiling and mechanically preventing seat soft-holds or PNR leakage.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`) · `check` (`web/.agents/skills/check/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No new Drizzle migration required in Spec `0071`. `skypass_mcp` enum, `VENDOR_REGISTRY` entry (`port: 8794`, `codePrefix: "SKY"`, `priorityRank: 16`, `defaultAutoPublishPackages: false`, `defaultAutoPublishTickets: true`, `resoldUpstreamAliases: ["skypass", "portal_6a47f3cfcb7e30814815e0c8"]`), `allows_children`, `allows_infants`, `stops`, `segments_json`, `bank_settlement_ready`, and `al-ramlah-vendor-sync/v2.1` schemas were already landed in Spec `0068` (Migration `0016`).

### State Transitions
- **Session State**: `unauthenticated` -> `GET /login` + `POST /login` -> `authenticated (2h cookie pinned to https://skypass.pk)` -> on `302 -> /login` or `401` or `419`: single fresh re-login if cached, else `SkyPassAuthExpiredError` (`auth_expired`).
- **Sucuri WAF Circuit Breaker**: `closed` -> on HTTP `403`/`429`/`5xx` or Sucuri/CF challenge HTML: `open (cooldown.json >= 60m, 0 retries, failureKind: waf_cooldown)` -> `closed` after `cooldownUntilMs` expires.
- **Ticket Seat Enrichment Cache (`~/.skypass-mcp/seat-cache.json`)**: `list_only (sky-tix-sig-<hash>, seatsEstimated: true)` -> bounded read-only `GET /agents/book-tickets/booking-details/<encryptedId>` -> `enriched (sky-tix-<ticket_id>, var av, seatsEstimated: false)`. Stale `404`/redirect detail URLs emit to `churnedExternalIds[]` without blocking reconciliation.

### API Surface (Coordinator `:8794` & MCP Tools)
| Endpoint / Tool | Method | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `/api/health`, `/health` | `GET` | Loopback Host Allowlist | N/A | None | `{ name: "skypass-mcp", version }` | `403` |
| `/api/status` (`skypass_status`) | `POST` / `/rpc` | `x-skypass-token` | `shapes.status` | `includePlaybook?` | Coordinator role, auth/env readiness, cooldown, seat cache stats | `401`, `400` |
| `/api/exportAlramlah` (`skypass_export_alramlah`) | `POST` / `/rpc` | `x-skypass-token` | `shapes.exportAlramlah` | `engine?`, `includeTickets?`, `includePackages?`, `maxDetailsToProbe?`, `departureDateFrom?` | `al-ramlah-vendor-sync/v2.1` envelope (`vendor: "skypass"`) | `401`, `429` (`COOLDOWN_ACTIVE`), `400` |
| `/api/exportTickets` (`skypass_export_tickets`) | `POST` / `/rpc` | `x-skypass-token` | `shapes.exportTickets` | `ticketCategories?`, `maxDetailsToProbe?`, `departureDateFrom?` | Tickets-only `v2.1` payload (`bankSettlementReady: true`) | `401`, `429`, `400` |
| `/api/exportUmrahCatalog` (`skypass_export_umrah`) | `POST` / `/rpc` | `x-skypass-token` | `shapes.exportUmrahCatalog` | `departureDateFrom?`, `includeCalculatorCatalog?`, `limit?` | Grouped Umrah `v2.1` payload (`bankSettlementReady: false`) | `401`, `429`, `400` |
| `/api/probeBookingDetails` (`skypass_probe_ticket_details`) | `POST` / `/rpc` | `x-skypass-token` | `shapes.probeBookingDetails` | `maxDetails` (`1..8`), `ticketRefs?` | Enriched `ticket_id` + `var av`, `churnedExternalIds[]`, `failedIds[]` | `401`, `429`, `400` |
| `/api/ticketsSearch`, `/api/packagesSearch`, `/api/packageDetails`, `/api/pushAlramlah`, `/api/formatQuote` | `POST` / `/rpc` | `x-skypass-token` | `shapes.*` | Search filters / quote params | Filtered DTOs / push result / supplier-redacted WhatsApp quote | `401`, `429`, `400` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| Engine A Group Tickets | `236` unique flights across `10` airlines & `27` sectors, `14` 1-stop OWs, Adult-only net PKR, nullable meal, cleaned baggage | `POST /agents/filter-groups` (`Umrah`, `KSA-One-Way`, `UAE-One-Way`, `OM-One-Way`, `BAH-One-Way`) |
| Engine A Live Seat & Primary Key | Integer `ticket_id` (`=== SAER group_id`) & exact `seatsAvailable` (`var av`) | Bounded read-only `GET /agents/book-tickets/booking-details/<encryptedId>` (`<input name="ticket_id">`, `var av = Number(N)`) |
| Engine B Grouped Umrah Packages | `195` grouped flight cards × `15` hotel tiers, CWB (`206k`/`220k`), Infant (`75k`), `total_seats`, `citySequence`, `stays[]` | Single `GET /agents/book-umrah-packages-api` (`Accept-Encoding: br, gzip`) with HTML entity decode & `<= 0 -> null` sharing coercion |
| Pricing & Fulfillment Policy | `priceBasis: "b2b_net"`, `commissionAppliedPkr: 0`, `supplierTier: "direct"`, `seatFulfillmentMode: "held_allotment"`, `bankSettlementReady` (`true` tix / `false` Umrah) | `web/docs/vendors/skypass/01-business-model-and-pricing.md`, `08-clone-blueprint-and-sync-mapping.md`, `web/lib/domain/vendor-registry.ts` |
| SAER Portal #2 Cutover Mapping | `vendor: "skypass"`, `upstreamSource: "skypass-direct"` superseding `portal_6a47f3cfcb7e30814815e0c8` | `web/lib/domain/vendor-registry.ts` (`resoldUpstreamAliases`) |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Coordinator binds exclusively to `127.0.0.1:8794`, checks `Host` header allowlist, authenticates RPCs with `timingSafeEqual` against `0600` `~/.skypass-mcp/token` (`x-skypass-token`), and refuses to bypass the single-owner lock (`coord.role === "none"` throws).
- **Input, SSRF & Allowlist Hygiene**: Strict Zod schemas on all RPC args and `v2.1` payloads; `assertAllowedSkyPassRequest()` mechanically blocks mutating soft-hold/booking routes, `SEC-01` cross-agency PNR pages, `skypassair.com`, and `http://` downgrades; `assertAllowedAlRamlahSyncUrl()` locks push targets to `https://alramlahtravels.com`, `https://*.alramlahtravels.com`, or loopback.
- **Secret Scrubbing & Offline Testing**: `scrubSkyPassSecrets()` redacts `SKYPASS_EMAIL`, `SKYPASS_PASSWORD`, `skypass_travel_tours_session`, `XSRF-TOKEN`, `_token`, `x-skypass-token`, sync tokens, and emails from all logs, errors, and `cooldown.json`. Zero live HTTP calls to `skypass.pk` during development or tests.

### UI & Design Direction
N/A (backend pure-HTTP MCP server and sync cutover).

### Configuration Required
- `~/.skypass-mcp/.env` (outside Git, never committed): `SKYPASS_EMAIL`, `SKYPASS_PASSWORD`, optional `SKYPASS_BASE_URL` (pinned strictly to `https://skypass.pk`), `ALRAMLAH_SYNC_URL`, `ALRAMLAH_SYNC_TOKEN`.
- Optional overrides: `SKYPASS_MCP_PORT` (default `8794`), `SKYPASS_MCP_HOME` (default `~/.skypass-mcp`), `SKYPASS_MCP_COOLDOWN_FILE`.

---

## Build Plan

- [x] **Task 1 (Wave 1 — Spec `0071`)**: Author `web/docs/specs/0071-skypass-dual-engine-onboarding-and-cutover.md` with locked dual-engine architecture, allowlist contract, and Value Sourcing — satisfies **AC-1..AC-6**
- [x] **Task 2 (Wave 1 — `C:\dev\skypass-mcp` Core HTTP Client, Safety Allowlist & Sucuri Pacing)**: Initialize `C:\dev\skypass-mcp` git repo, `.gitignore`, TypeScript/ESLint/Vitest config, secret scrubber, `~/.skypass-mcp/.env` loader, strict `https://skypass.pk` cookie jar, `assertAllowedSkyPassRequest` mechanical allowlist, `4–14s` jitter + `<= 5 req/60s` Sucuri pacer, Sucuri/CF challenge detector (`waf_cooldown`, `0` retries), and Laravel CSRF login flow — satisfies **AC-1**, **AC-2**
- [x] **Task 3 (Wave 1 — Engine A & Engine B Parsers & `v2.1` Transformer)**: Implement Group Tickets HTML/JSON parser (`1-Stop`, `stops`, `outboundSegments`, Adult-only flags, nullable `mealIncluded`, `"kg KG"` fix, deterministic flight keys, read-only detail page `ticket_id` + `var av` parser + persistent seat cache), Umrah Packages API streaming card/row parser (HTML entity decoder, `15`-option grouping per `group_oid`, zero-sharing `0 -> null`, trailing URL `total_seats`, Madinah-first 1-Stop Flydubai support), and Zod-validated `al-ramlah-vendor-sync/v2.1` formatter + WhatsApp quote formatter — satisfies **AC-3**, **AC-4**, **AC-5**
- [x] **Task 4 (Wave 1 — Coordinator `:8794`, MCP Stdio Server & CLI)**: Implement `LocalCore`, `RemoteCore`, single-owner HTTP coordinator (`/api/health`, `/health`, `/api/<method>`, `/rpc` with `x-skypass-token`), MCP stdio entrypoint (`dist/index.js`), and CLI (`dist/cli.js`: `status`, `export-alramlah`, `export-tickets`, `export-umrah`, `probe-details`) — satisfies **AC-5**
- [x] **Task 5 (Wave 1 — Offline Vitest Suite, Build & Typecheck)**: Author comprehensive offline Vitest suites covering allowlist blocks, Sucuri challenge handling, cookie pinning, HTML entity decoding, zero-sharing coercion, 1-Stop parsing, Madinah-first stays, split bounded RPCs, coordinator auth, and `v2.1` contract validation; verify `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` — satisfies **AC-1..AC-5**
- [x] **Task 6 (Wave 2 — `web/` Runner Cutover & Multi-Harness Parity)**: Wire split bounded SkyPass transport in `web/lib/vendor-sync-runner/`, register `skypass` in all harness MCP configs & `verify-cdd.mjs` Gate 3, verify SAER Portal #2 `E-111` standby cutover and staged Umrah delta hashing — satisfies **AC-6**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-02`, `CONST-SYNC-02` | `C:\dev\skypass-mcp\tests\auth-pacing-waf.test.ts` | `npm test` (`skypass-mcp`) |
| **AC-2** | `CONST-SEC-01`, `CONST-SEC-04` | `C:\dev\skypass-mcp\tests\safety-allowlist.test.ts` | `npm test` (`skypass-mcp`) |
| **AC-3** | `CONST-DOM-01`, `CONST-SYNC-03` | `C:\dev\skypass-mcp\tests\engine-a-tickets.test.ts` | `npm test` (`skypass-mcp`) |
| **AC-4** | `CONST-DOM-03`, `CONST-DOM-05` | `C:\dev\skypass-mcp\tests\engine-b-umrah.test.ts` | `npm test` (`skypass-mcp`) |
| **AC-5** | `CONST-SYNC-01`, `CONST-SEO-03` | `C:\dev\skypass-mcp\tests\coordinator-and-v2-1.test.ts` | `npm run typecheck && npm run lint && npm test && npm run build` |
| **AC-6** | `CONST-SYNC-01`, `CONST-SYNC-03` | `web/tests/unit/spec-0071-skypass-cutover.test.ts` (Wave 2) | `npm test && npm run cdd:check` (`web/`, Wave 2) |

**Critical Test Scenarios**:
- **Happy Path**: Offline login (`GET /login` -> `POST /login` -> `302 /agent-dashboard`), 5-category `POST /agents/filter-groups` sweep + bounded `GET /agents/book-tickets/booking-details/<encryptedId>` enrichment + `GET /agents/book-umrah-packages-api` grouped `15`-tier parse -> valid `al-ramlah-vendor-sync/v2.1` envelope, covers **AC-1**, **AC-3**, **AC-4**, **AC-5**.
- **Safety & Anti-Ban Failure Path**: Attempting `POST /agents/check-seats-available`, `POST /agents/release-seats`, `GET /agents/agent-all-pending` (all `7` PNR-leak routes), `https://www.skypassair.com/`, or `http://skypass.pk/` throws immediately with `0` `fetch()` calls; Sucuri HTML challenge / `403` / `429` trips `waf_cooldown` (`cooldown.json`) with `0` retries while normal `server: Sucuri/Cloudproxy` `200 OK` passes, covers **AC-1**, **AC-2**.
- **Edge-Case Normalization**: `&amp;` entity decoding (`HAMOUDA NEBRAS 1&2`), `Sharing = 0 -> null` without dropping option, `1-Stop` One-Way (`ISB-MCT-RUH`, `SKT-DXB-ELQ`) and `1-Stop` Madinah-first Umrah (`LYP-DXB-MED-DXB-LYP`), Adult-only ticket flags, `"20+07 kg KG"` cleanup, trailing URL `total_seats` parsing, and `x-skypass-token` coordinator enforcement, covers **AC-3**, **AC-4**, **AC-5**.

**Release Gates Required**:
- Wave 1 (`C:\dev\skypass-mcp`): `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (`dist/index.js` + `dist/cli.js`), `git status` clean of secrets/state (no `git push`).
- Wave 2 (`web/`): `npx next typegen && npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run cdd:check`.

---

## Context, Options Considered & Consequences

### Context
Forensic auditing (`web/docs/vendors/skypass/README.md` & `01`–`10`) confirmed that `skypass.pk` is the direct `0 PKR` pass-through originator behind SAER Portal #2 (`portal_6a47f3cfcb7e30814815e0c8`), holding `+40` fresher live tickets plus an independent `195 × 15 = 2,925` row Umrah API catalog with zero 2FA and zero CAPTCHA, while carrying severe upstream hazards (`SEC-01` `11,574`-PNR comment leak on `7` booking pages, `SEC-02` missing `Secure` cookie flag, `SKY-GAP-01` `2*qty` min seat soft-hold on `check-seats-available`, `SKY-BUG-02` `390` clickable `0 PKR` Sharing links, and a `20.95 MB` unpaginated Umrah HTML response behind Sucuri/Cloudproxy).

### Options Considered
1. **Option 1 — Pure Node 22 HTTP Dual-Engine MCP `v2.1` Server with Split Bounded RPCs & Mechanical Allowlist (Chosen)**: Lightweight Node 22 `fetch()` client modeled on `rahimia-mcp`, with deny-by-default URL/method allowlist, split `tickets` / `umrah` / bounded `probe_details` RPCs, and strict Sucuri pacing.
   - *Pros*: Zero browser overhead, immune to Chrome tab stalls, `< 120s` per split RPC, mechanically impossible to trigger soft-holds or cross-agency PNR downloads.
   - *Cons*: Relies on resilient HTML parsing for Blade SSR views rather than a headless DOM.
2. **Option 2 — Playwright / CDP Browser Automation**: Automate `skypass.pk` via Chromium.
   - *Pros*: Native DOM queries.
   - *Cons*: Violates `20.95 MB` RAM discipline, risks triggering `#adults` `blur` soft-holds accidentally, blocks headless cloud migration (Slice 94), and duplicates `saer-mcp` v1's background-tab timeout cliffs.

### Rationale
Option 1 matches the proven `rahimia-mcp` pure-HTTP architecture while enforcing mechanical read-only safety and split bounded RPC timing required by `CONST-SYNC-02` and `RES-02`.

### Consequences
- **Positive**: Replaces SAER Portal #2 directly with `+40` fresher Group Tickets and unlocks `195` grouped Umrah cards (`2,925` options) with zero browser runtime.
- **Negative / Tradeoffs**: Group Ticket live seat counts (`var av`) require bounded Phase 2 detail GETs (`<= 8`/RPC) persisted in `~/.skypass-mcp/seat-cache.json` because the list table omits seat counts.
- **Neutral**: Umrah packages export with `bankSettlementReady: false` and ingest `staged` until SkyPass populates `/agents/bank_details?type=umrah` or confirms settlement accounts with Islamabad ops.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`INDEX.md`](../INDEX.md) · [`OWNER_DECISIONS.md`](../audit/OWNER_DECISIONS.md) · [`skypass/README.md`](../vendors/skypass/README.md) · [`skypass/08-clone-blueprint-and-sync-mapping.md`](../vendors/skypass/08-clone-blueprint-and-sync-mapping.md) · [`skypass/10-exhaustive-catalog-census-and-edge-cases.md`](../vendors/skypass/10-exhaustive-catalog-census-and-edge-cases.md)
- [x] Wave 2: Wire `web/lib/vendor-sync-runner/` split SkyPass transport, multi-harness MCP configs, and `verify-cdd.mjs` Gate 3 cutover.
- [ ] Ops: Confirm Umrah API settlement bank accounts with SkyPass Islamabad (`051-8489184`) before enabling `autoPublishPackages` for `skypass_mcp`.
