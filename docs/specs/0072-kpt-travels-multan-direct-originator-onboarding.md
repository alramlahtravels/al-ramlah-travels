# 0072. KPT Travels Multan Direct Originator Onboarding (`kpttravels-mcp` `:8793`)

**Date**: 2026-12-23
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #97 (Slice 93)
**Constitutional Invariants**: `CONST-DOM-01`, `CONST-DOM-03`, `CONST-SEC-01`, `CONST-SEC-02`, `CONST-SEC-03`, `CONST-SEC-04`, `CONST-SEO-03`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `C:\dev\kpttravels-mcp\**`
- `web/docs/specs/0072-kpt-travels-multan-direct-originator-onboarding.md`
<!-- Wave 1 parallel boundary: `web/` runtime cutover, `scope.md`, `.mcp.json`, and `verify-cdd.mjs` wiring are deferred to Wave 2 to avoid cross-session collisions. -->
**UI Surface Mode**: None (standalone MCP server & Wave 1 specification; Admin Studio surfaces already wired via `Spec 0068`/`0069`)

---

## Summary

This slice builds **KPT Travels (`C:\dev\kpttravels-mcp`, port `:8793`)** as a standalone pure Node 22 HTTP MCP `v2.1` server and single-owner localhost coordinator for Kahror Pacca Travels (`b2b-kpttravels.com`), our Tier-1 direct Multan (`MUX`) airline-allotment originator (`supplierTier: "direct"`, `priorityRank: 18`, `codePrefix: "KPT"`). It unlocks 66 Multan Umrah departures (594 hotel combinations including 18 direct PIA `MUX-MED-MUX` Madinah-first 3-leg itineraries and the lowest `PKR 66,000` full-package Infant fare across all audited vendors), 66 separate Ticket-Only group fares with Child and Infant pricing, and 37 live contracted SAR hotel tariffs plus 6 SAR transport routes at `df_roe = 75.00 PKR/SAR`. The server implements dual-mode Google Authenticator TOTP 2FA (unattended RFC 6238 seed mode with clock-skew guard and 1-attempt lockout protection, plus a 24-hour trusted-device interactive `npm run login` fallback returning structured `totp_required` with 60-minute cooldown), bypasses KPT's broken `/index.php` HTTP `500` crash, strips all 101–137 leaked wholesale/PNR hidden inputs, and quarantines every known upstream data corruption offline with 100% deterministic Vitest coverage.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As an Operations Lead, I want KPT Travels (`kpttravels-mcp`, `:8793`) syncing Multan (`MUX`) Umrah packages (including direct `MUX-MED-MUX` Madinah-first PIA flights), separate Ticket-Only fares, and contracted SAR hotel/transport tariffs into Al Ramlah's `v2.1` pipeline without Chrome/Playwright overhead or 2FA account lockouts.
- As a Super Admin, I want KPT's 2FA lifecycle to run unattended when `KPT_TOTP_SECRET` is configured in `~/.kpttravels-mcp/.env`, or seamlessly degrade to a 24-hour operator `npm run login` workflow that surfaces structured `totp_required` (`60m` cooldown, `0` retries) instead of wiping live inventory or retrying into a lockout.
- As a Platform Engineer, I want every known KPT portal bug (`KPT-BUG-01..07`, `KPT-EC-01..15`, `SEC-01..08`) sanitized or quarantined at the MCP boundary before payloads reach `web/api/admin/vendor-sync`.

**Acceptance criteria**:
- **AC-1 (Dual-Mode TOTP Auth, Clock-Skew Guard & Lockout-Safe Cooldown)**:
  - Credentials (`KPT_EMAIL`, `KPT_PASSWORD`, optional `KPT_AGENT_CODE`) and optional `KPT_TOTP_SECRET` shall be read strictly from `~/.kpttravels-mcp/.env` (or `KPTTRAVELS_MCP_ENV_FILE` / `process.env`), never committed to Git and always scrubbed from logs, errors, and `cooldown.json`.
  - **Mode A (`totp_seed`)**: When `KPT_TOTP_SECRET` is configured, the client shall verify server-vs-local clock skew `<= 15s` (waiting past `< 3s` TOTP window boundaries), generate a 6-digit RFC 6238 HMAC-SHA1 TOTP code, submit Step 2 `POST /agent-login.php` with `trust_device=1` at most **once** (`0` retries on rejection), persist `PHPSESSID` + trusted-device cookies atomically (`0600`) to `~/.kpttravels-mcp/session.json` (`24h` TTL), and immediately trip a `60m` `totp_required` cooldown if clock skew exceeds `15s` or Step 2 rejects the OTP.
  - **Mode B (`totp_manual_24h`)**: Interactive `npm run login` shall authenticate with an operator-entered 6-digit TOTP code (`trust_device=1`) and save the 24-hour session jar. During automated runs without `KPT_TOTP_SECRET`, when the session expires or redirects to `/agent-login.php`, the server shall execute `0` retries, trip a `60m` persistent `cooldown.json`, and return structured `totp_required` (`authHealth: "totp_required"`, `failureKind: "totp_required"`, `code: "COOLDOWN_ACTIVE"` on HTTP `429`) so `web/` triggers cooldown & Admin Studio alert without wiping live inventory.
- **AC-2 (Broken Home-Page Bypass, Single-Pass Routing & Anti-Ban Pacing)**:
  - The HTTP client shall strictly enforce `redirect: "manual"` on login, hard-block `GET /`, `GET /index.php` (`KPT-BUG-01` HTTP `500`), duplicate `GET /package/index.php`, empty legacy routes (`/all-departure-umrah.php`, `/umrah-packages.php`), `/flights/*`, and all booking/payment write `POST`s.
  - Phase 1 shall extract all Umrah packages and round-trip Umrah Ticket-Only fares from a single `GET /package2/index.php` fetch under `concurrency = 1` FIFO lock, `4–14s` persisted human jitter (`~/.kpttravels-mcp/.slot.json`), and `0` retries + `60m` persistent `cooldown.json` (honoring `Retry-After + 120s`) on `429`, `403`, `5xx`, or WAF/Cloudflare challenges.
- **AC-3 (Multan `MUX-MED-MUX` 3-Leg Packages, Ticket-Only Fares & SAR Hotel/Transport Parsers)**:
  - Umrah packages shall parse `.pk-card[data-seats]` exclusively for `seatsAvailable` (never hidden `name="seats"`), synthesize bidirectional 3-leg stays (`makkah_madinah_makkah` on `MUX-JED`, `madinah_makkah_madinah` on `MUX-MED` PIA), preserve omitted room-tier cells strictly as `null` (`135/2,376` cells), emit `trueNetPkr.infant = 66000`, `commissionAppliedPkr = 0`, `priceBasis = "b2b_net"`, `includesVisa = true`, `includesTransport = true`, `includesZiyarat = false`, `giftedInclusions = []`, and `roomOccupancyRules = { doubleMultiple: 2, tripleMultiple: 3, quadMultiple: 4, quintMultiple: 1 }`.
  - Separate Ticket-Only group fares shall be emitted into `tickets[]` (`kpt-tix-{packageId}`) with exact `adult`, carrier-accurate `child` (`-20,000` SV, `-15,000` PK/PA, or live canary `child_price`), and `infant = 30000` (`allowsChildren: true`, `allowsInfants: true`, `infantPolicy: "priced"`, `adultOnly: false`), strictly separated from bundled `s_price` package airfares.
  - Contracted SAR hotel rates (`/makkah-hotels-rates.php`, `/madina-hotels-rates.php`) and SAR transport routes (`/transport-rates.php`) shall populate `calculatorCatalog` with native `currency: "SAR"`, `roePkrPerSar: 75`, `nightlyRatesSar`, converted PKR equivalents, and merged split hotel rows (e.g., `NAJMA KHALEEJ` `hotel_id=149` preserving `sharing`..`quad` + `quint: 175` without zero-overwrites), plus an exchange-rate (`df_roe = 75`) & visa/infant drift canary in `discountCanary`.
- **AC-4 (Hidden-Input Stripping & Upstream Corruption Quarantine)**:
  - All 101–137 hidden `<input>` wholesale/PII/PNR fields (`pnr`, `contact_pac_phone`, `supplier_acc_*`, `group_price`, `adult_pkr`, `buying_per`, `buying_price`, `visa_buy_*`, `inf_buying_price`), `umrah_calculator.php` buy attributes, `trate.php` wholesale `rate`, and hardcoded Google Maps keys shall be stripped and never emitted in payloads, logs, or quotes.
  - Known upstream corruptions shall be deterministically handled: repair `MUX-MED-MED` (`package_id=953`) return sector to `MUX-MED-MUX` with warning; quarantine stay-leg arithmetic anomalies (`pkg 904 / entry 4993` `68N` typo, missing Makkah/Madinah leg on `pkg 955/898/951`); quarantine standalone `/all-departure.php` row `AG-915` (`PF746` mislabeled `AIR ARABIA`, desktop/mobile time conflict, `-KG Baggage`); coerce `< 50m` hotel distances (`HADAYA TOWER` `8.00 Meters`) to `null` with warning; reject QA/synthetic/cash hotels (`TEST HOTEL NAME`, `*ON CASH*`, `MAKKAH CASH HOTEL OUT SOURCE`, `KPT SPECIAL`, `TRANSPORT`, `*ZIARAT*`, `apna hotel`, bare `MARKAZIA`) into `quarantinedItems`.
- **AC-5 (MCP `v2.1` Envelope, `:8793` Coordinator, Stdio Server, CLI & Offline Verification)**:
  - Payload shall pass strict `al-ramlah-vendor-sync/v2.1` Zod validation (`vendor: "kpttravels"`, aligned 1:1 with `web/lib/validations/vendor-sync.ts` and `VENDOR_REGISTRY`).
  - Coordinator daemon on `127.0.0.1:8793` shall enforce `Host` header allowlist, timing-safe `x-kpt-token`, strict `coord.role !== "none"` lock, `SIGINT`/`SIGTERM` `~/.kpttravels-mcp/token` cleanup, and expose `GET /api/health` + `GET /health` (`name: "kpttravels-mcp"`), `POST /api/<method>` (`exportAlramlah`, etc.), and `POST /rpc`.
  - MCP stdio server (`dist/index.js`) and CLI (`npm run login`, `npm run cli -- status | export-alramlah | login`) shall build cleanly (`tsc`), pass `typecheck`, `eslint` (`0` errors, zero `any`/`@ts-ignore`/`eslint-disable`), and 100% offline Vitest tests with zero live requests to `b2b-kpttravels.com`.

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — Pure Node 22 HTTP TypeScript MCP `v2.1` Server + Zero-Dependency RFC 6238 TOTP + Single-Owner `:8793` Coordinator (cloned from `C:\dev\rahimia-mcp` architecture).

Using pure Node 22 `fetch` and `node:crypto` HMAC-SHA1 TOTP eliminates Chrome/CDP operational fragility and third-party OTP supply-chain bloat while delivering single-GET `4.57 MB` Brotli parsing under `4–14s` pacing.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No `web/` database schema changes in Wave 1 (`kpttravels` / `kpt_mcp` registry entry and `v2.1` schema columns are already defined in `web/lib/domain/vendor-registry.ts` and `web/lib/validations/vendor-sync.ts`). Wave 1 owns only local `~/.kpttravels-mcp/{.env,token,session.json,cooldown.json,.slot.json}` (`0600` atomic files) inside `C:\dev\kpttravels-mcp`.

### State Transitions
- **Session & 2FA State Machine**: `unauthenticated` -> (`GET /agent-login.php` + `POST Step 1`) -> `pre_2fa` -> (`Mode A: clock-skew <= 15s + 1-shot RFC 6238 TOTP + trust_device=1` OR `Mode B: operator login`) -> `authenticated_24h` (`HTTP 302 -> Location: index.php`, **never followed**; verified on `GET /package2/index.php` or `/users/index.php`).
- **Failure Transitions (`0` retries)**:
  - `pre_2fa` + (Mode B automated run OR Mode A skew `> 15s` OR Step 2 HTTP `200` rejection) -> `cooldown_60m(totp_required)` + write `cooldown.json`.
  - Any request + (`429`/`403`/`5xx`/Cloudflare/WAF) -> `cooldown_60m(waf_cooldown, max(60m, Retry-After + 120s))` + write `cooldown.json`.

### API Surface (Coordinator HTTP `:8793` & MCP Stdio Tools)
| Endpoint / Tool | Method / Transport | Auth Guard | Zod Schema | Key Inputs | Key Outputs | Key Errors |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` & `GET /health` | HTTP (`127.0.0.1:8793`) | Host allowlist | None | — | `{ name: "kpttravels-mcp", version: "0.1.0" }` | `403` |
| `POST /api/<method>` & `POST /rpc` | HTTP (`127.0.0.1:8793`) | Host allowlist + `x-kpt-token` | `shapes[method]` | Method args / `{ method, params }` | Method JSON | `400`, `401`, `404`, `429` (`COOLDOWN_ACTIVE` / `totp_required`) |
| `kpt_status` | MCP Stdio / CLI | Coordinator lock | `shapes.status` | `includePlaybook?` | `StatusResult` (`authHealth`, `totpMode`, `cooldown`) | `401` |
| `kpt_packages_search` | MCP Stdio | Coordinator lock | `shapes.packagesSearch` | `airline?`, `arrivalAirport?`, `minNights?`, `maxBudgetPkr?`, `minSeats?` | Filtered `packages[]` | `429` (`totp_required` / cooldown) |
| `kpt_package_details` | MCP Stdio | Coordinator lock | `shapes.packageDetails` | `packageId`, `entryNo?` | Matching flight package + options | `429` |
| `kpt_tickets_search` | MCP Stdio | Coordinator lock | `shapes.ticketsSearch` | `originCode?`, `destinationCode?`, `includeStandalone?` | Filtered Ticket-Only `tickets[]` | `429` |
| `kpt_hotel_rates_search` | MCP Stdio | Coordinator lock | `shapes.hotelRatesSearch` | `city?`, `maxDistanceMeters?` | Merged SAR+PKR hotels & transport routes | `429` |
| `kpt_export_alramlah` | MCP Stdio / CLI | Coordinator lock | `shapes.exportAlramlah` | `departureDateFrom?`, `includeTickets?`, `includeCalculatorCatalog?`, `includeStandaloneTickets?`, `runCanaryProbe?` | `al-ramlah-vendor-sync/v2.1` envelope | `429` (`totp_required` / cooldown) |
| `kpt_push_alramlah` | MCP Stdio | Allowlisted sync URL + Bearer | `shapes.pushAlramlah` | `syncUrl?`, export flags | `PushAlRamlahResult` | `400`, `429` |
| `kpt_format_quote` | MCP Stdio | Coordinator lock | `shapes.formatQuote` | `packageId`, `entryNo?`, `markupPkr?`, `roomTypes?` | Brand-scrubbed Al Ramlah WhatsApp quote | `400`, `429` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| Umrah packages (`66` MUX flights / `594` combos) | Flight legs, `seatsAvailable`, 3-leg `stays[]`, `shared/quad/triple/double` net PKR | Single-pass `GET /package2/index.php` (`.pk-card[data-seats]`, `selectPackage(...)`) |
| Package Infant net (`PKR 66,000`) & `df_roe` (`75`) | `trueNetPkr.infant`, `discountCanary.observedRoePkrPerSar` | Verified KPT economics (`480 SAR × 75 + 30,000`) & optional `GET /package2/confirm-package-old.php` canary |
| Ticket-Only fares (`66` RT MUX blocks) | `trueNetPkr.{adult, child, infant}` (`162k–190k`, `-20k SV / -15k PK,PA`, `30k` infant) | `/package2/index.php` `confirm-ticket-only.php` links + optional `GET /package2/confirm-ticket-only.php` canary |
| SAR Hotel & Transport Tariffs (`37` hotel rows -> merged `36`, `6` transport routes) | `calculatorCatalog.{hotels, transports, visas}` (`SAR` + `× 75` PKR) | `GET /makkah-hotels-rates.php`, `GET /madina-hotels-rates.php`, `GET /transport-rates.php`, optional `GET /umrah_calculator.php` |
| `VENDOR_REGISTRY` alignment | `vendor: "kpttravels"`, `:8793`, `x-kpt-token`, `kpttravels-mcp`, `.kpttravels-mcp` | `web/lib/domain/vendor-registry.ts` & `web/lib/validations/vendor-sync.ts` |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Coordinator binds strictly to `127.0.0.1:8793`, checks `Host` allowlist, validates `x-kpt-token` with `timingSafeEqual`, writes `token`/`session.json`/`cooldown.json`/`.slot.json` with `0o600` atomic renames, and throws loudly when `coord.role === "none"`.
- **Input & SSRF Hygiene**: Strict origin allowlists for both KPT (`https://b2b-kpttravels.com`) and Al Ramlah sync pushes (`https://alramlahtravels.com`, `https://*.alramlahtravels.com`, loopback; rejecting embedded credentials and blocking `b2b-kpttravels.com`).
- **Wholesale Cost & PII Redaction (`SEC-01`, `CONST-SEC-03`)**: `stripKptHiddenInputs()` removes all 101–137 hidden wholesale/PNR/phone inputs and Google Maps keys; `scrubKptSecrets()` masks `KPT_EMAIL`, `KPT_PASSWORD`, `KPT_TOTP_SECRET`, `2fa_code`, `PHPSESSID`, `x-kpt-token`, and Bearer tokens from all stderr logs, error messages, and `cooldown.json`; `formatKptWhatsAppQuote()` scrubs KPT / Kahror Pacca branding and raw codes.

### UI & Design Direction
N/A (standalone backend MCP server; no UI components touched in Wave 1).

### Configuration Required
Local operator config stored strictly in `~/.kpttravels-mcp/.env` (excluded from Git via `.gitignore`):
- `KPT_EMAIL`: Registered KPT B2B agent email (`csemail`)
- `KPT_PASSWORD`: Registered KPT B2B agent password (`cspass`)
- `KPT_AGENT_CODE`: Optional KPT agency code (`ag_code`)
- `KPT_TOTP_SECRET`: Optional Base32 RFC 6238 TOTP secret (enables unattended Mode A; omit for Mode B 24-hour interactive `npm run login`)
- `KPT_BASE_URL`: Optional override (allowlisted to `https://b2b-kpttravels.com`)
- `ALRAMLAH_SYNC_URL` & `ALRAMLAH_SYNC_TOKEN`: Optional Al Ramlah Admin sync push target & Bearer token

---

## Build Plan

- [x] **Task 1**: Author Spec `0072` (`web/docs/specs/0072-kpt-travels-multan-direct-originator-onboarding.md`) — satisfies **AC-1..AC-5**
- [x] **Task 2**: Initialize `C:\dev\kpttravels-mcp` git repository, `.gitignore`, `package.json`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `platform.ts`, `logger.ts`, `config-vault.ts`, `site/pacing.ts`, `site/totp.ts`, `site/auth.ts`, and `site/client.ts` (dual-mode TOTP, clock-skew guard, home-page bypass, `4–14s` pacing, `0`-retry cooldown) — satisfies **AC-1**, **AC-2**
- [x] **Task 3**: Implement `domain/pricing.ts`, `domain/hotels.ts`, `site/parsers.ts` (`.pk-card` 3-leg `MAD->MAK->MAD` + `MAK->MAD->MAK`, Ticket-Only fares, SAR hotels w/ `NAJMA KHALEEJ` merge, SAR transport, `AG-915` & `pkg 904/953/955` quarantine/repair, hidden-input stripping + canary), `formatters/alramlah-studio.ts` (`v2.1` Zod builder & allowlisted push), and `formatters/whatsapp-quote.ts` — satisfies **AC-3**, **AC-4**, **AC-5**
- [x] **Task 4**: Implement `core.ts`, `server.ts` (`:8793` `/api/health`, `/health`, `/api/<method>`, `/rpc`, `x-kpt-token`, `totp_required` envelope), `remote.ts`, `index.ts` (MCP stdio server), `login.ts` (Mode B interactive 24h login), `cli.ts` (`login`, `status`, `export-alramlah`), and `playbook.ts` — satisfies **AC-1**, **AC-5**
- [x] **Task 5**: Build comprehensive 100% offline Vitest suites (`tests/**`) with realistic KPT fixtures and pass `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` (`dist/index.js`) — satisfies **AC-1..AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / E2E Path (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SEC-02`, `CONST-SYNC-02` | `C:\dev\kpttravels-mcp\tests\auth-and-totp.test.ts` | `npm test` (offline) |
| **AC-2** | `CONST-SEC-01`, `CONST-SYNC-02` | `C:\dev\kpttravels-mcp\tests\pacing-and-coordinator.test.ts` | `npm test` (offline) |
| **AC-3** | `CONST-DOM-01`, `CONST-DOM-03` | `C:\dev\kpttravels-mcp\tests\parsers-and-v2-1.test.ts` | `npm test` (offline) |
| **AC-4** | `CONST-SEC-03`, `CONST-SEO-03` | `C:\dev\kpttravels-mcp\tests\parsers-and-v2-1.test.ts` | `npm test` (offline) |
| **AC-5** | `CONST-SYNC-01`, `CONST-SYNC-03` | `C:\dev\kpttravels-mcp\tests\pacing-and-coordinator.test.ts` & `tests\core-and-cli.test.ts` | `npm run typecheck && npm run lint && npm test && npm run build` |

**Critical Test Scenarios**:
- **Happy Path**: Mode A RFC 6238 TOTP login (bypassing `/index.php` HTTP `500`), single-pass `/package2/index.php` parse (`MUX-JED` `MAK->MAD->MAK` + `MUX-MED` PIA `MAD->MAK->MAD` + `66,000` Infant + Ticket-Only Child/Infant), merged `NAJMA KHALEEJ` SAR hotel + SAR transport catalog, and `v2.1` Zod validation — covers **AC-1**, **AC-2**, **AC-3**, **AC-5**.
- **Failure / Lockout / Cooldown**: Mode A clock skew `> 15s` (0 TOTP submits), Mode A rejected OTP (strict 1 attempt -> 60m `totp_required` cooldown), Mode B expired 24h session -> structured `totp_required` HTTP `429` (`authHealth: "totp_required"`, 0 retries), `429`/`403`/`5xx`/Cloudflare cooldown, and `coord.role === "none"` rejection — covers **AC-1**, **AC-2**, **AC-5**.
- **Sanitization & Quarantine**: Stripping all hidden wholesale/PNR/phone inputs & Google Maps keys from `confirm-*.php`, `df_roe` drift canary alert, `pkg 953` `MUX-MED-MED` repair, `pkg 904` `68N` quarantine, `pkg 955/951` stay anomaly quarantine, `AG-915` `PF746`/`AIR ARABIA` quarantine, `HADAYA TOWER` `8.00m -> null`, and `TEST HOTEL NAME` / `KPT SPECIAL` / `MAKKAH CASH HOTEL OUT SOURCE` rejection — covers **AC-3**, **AC-4**.

**Release Gates Required (Wave 1 — `C:\dev\kpttravels-mcp`)**:
- `npm run typecheck` (`0` errors)
- `npm run lint` (`0` errors, zero `any`/`@ts-ignore`/`eslint-disable`)
- `npm test` (`100%` offline Vitest pass, `0` live network calls to `b2b-kpttravels.com`)
- `npm run build` (`dist/index.js` + `dist/core.js` + `dist/cli.js` + `dist/login.js` emitted cleanly)

---

## Context, Options Considered & Consequences

### Context
Forensic auditing (`web/docs/vendors/kpttravels/01`–`10`) confirmed KPT Travels is a direct airline-allotment originator (`1081 SAUDI AIRLINE`, `2461 PIA PSA ADVANCE EMD 2025`, `1055 R/A AIR BLUE`) serving 100% Multan (`MUX`) departures with `0/689` SAER overlap, beating SAER by `-PKR 2,000` to `-3,000` on overlapping `SV801/SV800` dates, offering the only direct `MUX-MED-MUX` PIA flights and `PKR 66,000` Infant Umrah rate across all 7 audited vendors, and publishing 37 live SAR hotel tariffs at `75.00 PKR/SAR`.

### Options Considered
1. **Option 1 — Pure Node 22 HTTP MCP `v2.1` + Dual-Mode Zero-Dep RFC 6238 TOTP (Chosen)**: Zero Playwright/Chrome overhead, single `GET /package2/index.php` Phase 1 pass, atomic `0600` session jar, strict 1-attempt TOTP safety, and full `v2.1` compliance.
2. **Option 2 — Playwright CDP Browser Scraper (like `upsky-mcp`)**: Higher memory/profile corruption risk and unnecessary for a server-rendered PHP HTML portal with zero Cloudflare/Turnstile challenge.

### Rationale
Option 1 matches `C:\dev\rahimia-mcp`'s proven pure-HTTP architecture, respects KPT's mandatory TOTP 2FA safely without account-lockout risk, and keeps steady-state footprint at 1–4 requests per cycle.

### Consequences
- **Positive**: Fast, zero-browser Multan Umrah + Ticket-Only + SAR hotel/transport sync with strict quarantine and secret redaction.
- **Negative / Tradeoffs**: In Mode B (without `KPT_TOTP_SECRET`), an operator must run `npm run login` once every 24 hours when the trusted-device cookie expires.
- **Neutral**: Wave 2 wires `kpttravels` into `web/.mcp.json`, `web/docs/scope/scope.md`, and `verify-cdd.mjs` Gate 3 after all Wave 1 MCP repos complete.

### References & Follow-Up
- [`CONSTITUTION.md`](../CONSTITUTION.md) · [`kpttravels/README.md`](../vendors/kpttravels/README.md) · [`03-auth-sessions-and-security.md`](../vendors/kpttravels/03-auth-sessions-and-security.md) · [`08-clone-blueprint-and-sync-mapping.md`](../vendors/kpttravels/08-clone-blueprint-and-sync-mapping.md) · [`10-exhaustive-catalog-census-and-edge-cases.md`](../vendors/kpttravels/10-exhaustive-catalog-census-and-edge-cases.md)
- [x] Wave 2: Register `kpttravels` in harness `.mcp.json` configs, wire split-RPC runner transport & offline contract tests, and update `web/scripts/verify-cdd.mjs` Gate 3, `web/docs/scope/scope.md`, and `AGENTS.md`.
- [ ] Ops: Provision credentials in `~/.kpttravels-mcp/.env` and run operator `--stage-only` smoke check.
