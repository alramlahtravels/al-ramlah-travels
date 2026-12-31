# 0081. V2 Slice 4 — Build `4` New Thin Pure-HTTP MCP Daemons (`:8796–:8799`), Zero-Chrome Droplet `systemd` Templates & `12/12` `.mcp.json` Parity

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #106
**Constitutional Invariants**: `CONST-SEC-01`, `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `C:\dev\alhaider-mcp\**`
- `C:\dev\alsaboor-mcp\**`
- `C:\dev\mct-mcp\**`
- `C:\dev\amaarshoaib-mcp\**`
- `web/ops/linux-sync-vm/**`
- `web/tests/unit/spec-0073-linux-sync-vm.test.ts`
- `.mcp.json` · `web/.mcp.json` · `.gemini/settings.json` · `.agents/plugins/al-ramlah-workspace/mcp_config.json` · `web/scripts/verify-cdd.mjs` *(Orchestrator rollup)*
**UI Surface Mode**: None

---

## Summary

This slice completes Al Ramlah Travels' 12-daemon Zero-Chrome Pure-HTTP vendor layer by building the 4 new thin MCP daemons (`alhaider-mcp :8796`, `alsaboor-mcp :8797`, `mct-mcp :8798`, `amaarshoaib-mcp :8799`), retiring the last legacy Chrome CDP `systemd` units on the Linux droplet, and locking 12-vendor multi-harness `.mcp.json` parity in `verify-cdd.mjs`. Each new daemon runs pure Node 22 ESM (`@modelcontextprotocol/sdk`, `zod`, `undici`), enforces `D-17` anti-ban pacing and rolling hourly caps, strips third-party BOLA PII and PNRs in RAM (`P-24`), supports per-vendor `VENDOR_PROXY_<SLUG>` egress, exposes `GET /health` + `GET /api/health` + `POST /api/<method>` + `POST /rpc`, and ships with offline mocked-`fetch` Vitest suites. Done means all 4 new daemons compile (`dist/index.js`), pass `typecheck`, `lint`, and `vitest run`, droplet `systemd` templates are 100% Chrome-free across all 12 services, and `npm run cdd:check` passes `9 / 9` with `12/12` vendor MCP parity.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin, I want direct Pure-HTTP feeds from Al-Haider (One-Way KSA/UAE), Al-Saboor (Direct `SV` blocks + Zero-2FA Sabre GDS/NDC + 31d Calendar + Live Fare Rules), MCT Travels (Sole Tenant-C `4.21 MB` JSON Umrah + Direct `MUX` blocks), and Amaar Shoaib (Direct `SV` blocks w/ real Child & `32k` Infant + `500 SAR` Visa / `85 SAR` Bus) so we eliminate TFC/SAER middleman markups and unlock Primary #2 Live GDS.
- As the Agency Owner, I want all 12 vendor MCP servers registered identically across `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, and the workspace plugin with droplet `systemd` units capped cleanly at `MemoryMax` and zero Chromium processes.

**Acceptance criteria**:
- **AC-1 (`C:\dev\alhaider-mcp :8796`, `D-19`)**: Supports Track 1 Official REST API (`https://alhaidertravel.pk/api/*` with `0600` AES-256-GCM encrypted 1-year Bearer token vault and `max 1 /api/login per 24h` guard protecting the 10-token cap `P-29`) + Track 2 Laravel session fallback (`https://www.alhaidertravel.pk/admin/booking/groups?type=0&sectors=true`), strips `bookings[]`, `pnr`, and `purchase_price` strictly in RAM (`P-24`/`P-30`), extracts all 5 per-airline validation flags (`P-31`), computes leg-derived `isRoundTrip`, times, and baggage from `details[]`, reads `available_no_of_pax`, enforces `<= 8 req/hr` + `8–15s` + `VENDOR_PROXY_ALHAIDER`, and passes `typecheck`, `lint`, `test`, and `build`.
- **AC-2 (`C:\dev\alsaboor-mcp :8797`, `D-03`)**: Authenticates via Pure-HTTP `POST /agent-login.php` (`ag_code`, `csemail`, `cspass`, `login_btn=Login`, never probing `/umrah_calculator.php`), parses ONLY desktop DOM (`span.lap article.departure`, `P-12`) on `/all-departure-umrah.php`, strips `data-pnr_*`/`data-sup`/`data-agentid` in RAM, coerces `1 PKR` child/infant (`< 5,000`) to `null` (`P-11`), normalizes bare numeric `739` → `SV739`, preserves `23/46 KG` asymmetric baggage, provides on-demand Sabre GDS + NDC search (`init-search.php` → `snrd.php` → `ajax_sabre_search.php`, canonical carrier IATA `P-13`), 31-day JSON calendar (`ajax_calendar_fares.php`), and Live Fare Rules (`ajax_fare_rules.php`), hard-blocks booking mutations (`thankyou.php`, `ajax-sabre-pnr-action.php`), enforces `<= 10 req/hr` sync / `<= 15 req/hr` GDS + `8–15s` + `VENDOR_PROXY_ALSABOOR`, and passes `typecheck`, `lint`, `test`, and `build`.
- **AC-3 (`C:\dev\mct-mcp :8798`, `D-18`)**: Authenticates via Pure-HTTP Laravel CSRF `/login` (`mct_travel_tours_session`), fetches Sole Tenant-C Umrah JSON (`GET /admin/booking/groups?type=UMRAH%20PACKAGE&sectors=true`) using `available_no_of_pax`, setting `includesZiyarat = true` + `giftedInclusions: ["Ziyarat Included"]` ONLY when `raw.ziarat === true` (`D-20`), `mealIncluded: null`, Flydubai `MED` arrival & `"392/827"` splitting, Markazia omitted Sharing → `null`, fetches Group Tickets (`type=0&sectors=true`) filtering strictly **`gms_id === null`** (`P-25`, dropping all GMS resales), reads `details[].baggage` (fixing `SV` `"1"` header bug), maps `0 PKR` infant → `null`, strips `bookings[]`, `pnr`, `purchase_price`, `gms_group_id`, `supplier_connection` in RAM (`P-24`), enforces `<= 8 req/hr` + `8–15s` + `VENDOR_PROXY_MCT`, and passes `typecheck`, `lint`, `test`, and `build`.
- **AC-4 (`C:\dev\amaarshoaib-mcp :8799`)**: Authenticates via Pure-HTTP `POST /agent-login.php` (`csemail`, `cspass`, `login_btn`, NO `ag_code`), fetches `/umrah-group-booking.php` ONLY (hard-blocking `/airline-groups.php` `P-14`, `/contact-us.php` `409`, `/newusers/index.php` `500`, and ALL `/flights/*` broken NDC routes!), deduplicates `.booknow` by `data-fixid`, strips `data-pnr_*`/`data-adult_pkr`/`data-sup` in RAM, derives sector from desktop legs (`P-15`, fixing `MUX` + 3-leg `RUH` returns + `18:55->18:45` guard), clamps `child <= adult` (`P-16`), preserves `32,000` Infant, enforces soft-404 DOM marker assertion & immediate `60m` `409` stop gate (`P-17`), fetches daily `/umrah_calculator.php` (`500 SAR` visa `data-adult-sell`, stripping `*-buy`) & `POST /trate.php` (`85 SAR` bus `selling_rate`, stripping `rate`), enforces `includesZiyarat: false`, `<= 10 req/hr` + `8–15s` + `VENDOR_PROXY_AMAARSHOAIB`, and passes `typecheck`, `lint`, `test`, and `build`.
- **AC-5 (Droplet `systemd` Zero-Chrome & `12/12` `.mcp.json` Parity)**: `web/ops/linux-sync-vm/` removes `alramlah-cdp-upsky.service` and `alramlah-cdp-tfctours.service`, adds all 4 new `alramlah-mcp-{alhaider,alsaboor,mct,amaarshoaib}.service` + `.env.example` templates (`MemoryHigh=96M`, `MemoryMax=128M`, loopback `127.0.0.1`), updates `alramlah-mcp-coordinators.target`, provisioning/healthcheck scripts, and `spec-0073-linux-sync-vm.test.ts`; all 4 workspace MCP configs + `web/scripts/verify-cdd.mjs` lock **`12/12` vendor MCP parity** and pass `npm run cdd:check` (`9 / 9`).

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — 4 Thin Pure-HTTP Node 22 ESM Sibling MCP Repos Modeled on `kpttravels-mcp`

Uses the proven, battle-tested `kpttravels-mcp` Node 22 ESM daemon architecture (`@modelcontextprotocol/sdk`, `zod`, `undici`, `127.0.0.1:<port>`, `0600` token + `cooldown.json` + `quota.json`, `/health` + `/rpc`) with zero Chromium dependencies and zero duplicated retail pricing logic (`D-11`).

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No PostgreSQL schema changes required (Slice 1 Migration `0019` already added `alhaider_mcp`, `alsaboor_mcp`, `mct_mcp`, `amaarshoaib_mcp` to `vendor_adapter`).

### State Transitions
Each new daemon persists atomic `0600` files in `~/.<slug>-mcp/`: `token`, `session.json` (or `api-token.enc` on Al-Haider), `cooldown.json` (`>= 60m` / `Retry-After + 120s`, `0` retries), `quota.json` (60m rolling hourly cap), and `.slot.json` (`concurrency = 1`).

### API Surface (4 New Loopback Daemons & MCP Tools)
| Repo (`127.0.0.1`) | Port | Token Header | Health & RPC | MCP Tools |
| :--- | :-: | :--- | :--- | :--- |
| `alhaider-mcp` | `:8796` | `x-alhaider-token` | `/health`, `/api/health`, `/api/<m>`, `/rpc` | `alhaider_status`, `alhaider_tickets_search`, `alhaider_airlines_rules`, `alhaider_export_alramlah`, `alhaider_push_alramlah` |
| `alsaboor-mcp` | `:8797` | `x-alsaboor-token` | `/health`, `/api/health`, `/api/<m>`, `/rpc` | `alsaboor_status`, `alsaboor_tickets_search`, `alsaboor_flights_search`, `alsaboor_calendar_fares`, `alsaboor_fare_rules`, `alsaboor_export_alramlah`, `alsaboor_push_alramlah` |
| `mct-mcp` | `:8798` | `x-mct-token` | `/health`, `/api/health`, `/api/<m>`, `/rpc` | `mct_status`, `mct_packages_search`, `mct_package_details`, `mct_tickets_search`, `mct_export_alramlah`, `mct_push_alramlah` |
| `amaarshoaib-mcp` | `:8799` | `x-amaarshoaib-token` | `/health`, `/api/health`, `/api/<m>`, `/rpc` | `amaarshoaib_status`, `amaarshoaib_tickets_search`, `amaarshoaib_rates_search`, `amaarshoaib_export_alramlah`, `amaarshoaib_push_alramlah` |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| Al-Haider API token | Encrypted 1-yr Bearer token (`<= 1` login/24h) | `POST https://alhaidertravel.pk/api/login` persisted in `api-token.enc` (`P-29`) |
| Al-Saboor Live Fare Rules | Structured cancellation/change penalties & refundable taxes | `POST https://alsaboorportal.com/flights/ajax_fare_rules.php` |
| MCT Tenant-C Ziyarat | `"Ziyarat Included"` ONLY when `raw.ziarat === true` | `GET https://mcttravels.com/admin/booking/groups?type=UMRAH%20PACKAGE&sectors=true` (`D-20`) |
| MCT Direct Group Tickets | Strictly `gms_id === null` rows (`details[].baggage`) | `GET https://mcttravels.com/admin/booking/groups?type=0&sectors=true` (`P-25`) |
| Amaar Visa & Bus Rates | `500 SAR` visa (`data-adult-sell`), `85 SAR` bus (`selling_rate`) | `/umrah_calculator.php` & `POST /trate.php` (`D-10`, stripping `*-buy`/`rate`) |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: Loopback `127.0.0.1` binding + timing-safe `x-<slug>-token` verification + Host header allowlist on all 4 daemons.
- **Input & XSS/SSRF Hygiene**: Strict read-only URL allowlists blocking all booking/hold/issue mutations (`thankyou.php`, `ajax-sabre-pnr-action.php`, `/flights/*` on Amaar, `/airline-groups.php` on Amaar, `/contact-us.php` `409` on Amaar).
- **RAM BOLA PII & Leak Stripping (`P-24`, `P-30`, `P-37`)**: Every daemon deletes `bookings`, `passengers`, `pnr`, `data-pnr_*`, `purchase_price`, `data-adult_pkr`, `data-sup`, `*-buy`, and wholesale `rate` strictly in RAM before returning or logging; proxy URLs scrub userinfo.

### UI & Design Direction
N/A (`UI Surface Mode: None`).

### Configuration Required
- Per-vendor `.env` files under `~/.<slug>-mcp/.env` (or `/etc/alramlah/env/mcp-<slug>.env` on droplet) + optional `VENDOR_PROXY_ALHAIDER`, `VENDOR_PROXY_ALSABOOR`, `VENDOR_PROXY_MCT`, `VENDOR_PROXY_AMAARSHOAIB`.

---

## Build Plan

- [x] **Task 1**: Build `C:\dev\alhaider-mcp` (`:8796`, Official API w/ AES-256-GCM 1-yr token vault + 24h login guard `P-29` + web fallback, RAM BOLA strip `P-24`/`P-30`, `P-31` airline flags & leg-derived schedules, `<= 8/hr`, `VENDOR_PROXY_ALHAIDER`, full Vitest suite) — satisfies **AC-1**
- [x] **Task 2**: Build `C:\dev\alsaboor-mcp` (`:8797`, Dual-PHP `PHPSESSID`, desktop-only `/all-departure-umrah.php` w/ `1 PKR` sentinel coerce `P-11` & RAM PNR strip, Primary #2 Sabre GDS+NDC + 31d JSON calendar + Live Fare Rules, mutation block, `<= 10/hr` sync / `<= 15/hr` GDS, `VENDOR_PROXY_ALSABOOR`, full Vitest suite) — satisfies **AC-2**
- [x] **Task 3**: Build `C:\dev\mct-mcp` (`:8798`, Upheld Laravel CSRF, Sole Tenant-C `4.21 MB` JSON Umrah w/ `D-20` `ziarat === true` → `"Ziyarat Included"` & Flydubai `MED`, Direct `MUX` tickets strictly `gms_id === null` `P-25` + `details[].baggage`, RAM BOLA strip `P-24`, `<= 8/hr`, `VENDOR_PROXY_MCT`, full Vitest suite) — satisfies **AC-3**
- [x] **Task 4**: Build `C:\dev\amaarshoaib-mcp` (`:8799`, Journey Online login w/o `ag_code`, `/umrah-group-booking.php` ONLY banning `/airline-groups.php`/`/contact-us.php`/`/flights/*`, leg-derived `MUX` & 3-leg `RUH` `P-15`, `child <= adult` clamp `P-16`, soft-404 & `409` stop gate `P-17`, daily `/umrah_calculator.php` `500 SAR` & `/trate.php` `85 SAR` stripping `*-buy`/`rate`, `<= 10/hr`, `VENDOR_PROXY_AMAARSHOAIB`, full Vitest suite) — satisfies **AC-4**
- [x] **Task 5**: Upgrade `web/ops/linux-sync-vm/` (delete retired CDP units, add 4 new Pure-HTTP `systemd` services & `.env.example` files, update target/scripts/README & `spec-0073-linux-sync-vm.test.ts`), update all `4` multi-harness `.mcp.json` files + `web/scripts/verify-cdd.mjs` to **`12/12`** vendor MCP parity, and verify all tests + `npm run cdd:check` (`9 / 9` PASS) — satisfies **AC-5**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / Verification Gate (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SYNC-02`, `D-19`, `P-29..31` | `C:\dev\alhaider-mcp\tests\*.test.ts` | `typecheck`, `lint`, `vitest run`, `build` |
| **AC-2** | `CONST-SEC-01`, `D-03`, `P-11..13` | `C:\dev\alsaboor-mcp\tests\*.test.ts` | `typecheck`, `lint`, `vitest run`, `build` |
| **AC-3** | `D-18`, `D-20`, `P-24..28` | `C:\dev\mct-mcp\tests\*.test.ts` | `typecheck`, `lint`, `vitest run`, `build` |
| **AC-4** | `D-10`, `P-14..17` | `C:\dev\amaarshoaib-mcp\tests\*.test.ts` | `typecheck`, `lint`, `vitest run`, `build` |
| **AC-5** | `CONST-SYNC-01`, `D-12` | `web/tests/unit/spec-0073-linux-sync-vm.test.ts` + `web/scripts/verify-cdd.mjs` | `vitest` + `npm run cdd:check` (`9 / 9`) |

**Release Gates Required**:
- Inside each of the 4 new repos: `npm run typecheck && npm run lint && npm test && npm run build`
- Inside `web/`: `npx vitest run tests/unit/spec-0073-linux-sync-vm.test.ts` and `npm run cdd:check` (`9 / 9` PASS with `12/12` vendor MCP parity)

---

## Context, Options Considered & Consequences

### Context
Phase 2 forensic audits proved that adding Al-Haider, Al-Saboor, MCT, and Amaar Shoaib directly completes `100%` replacement of TFC's resold feeds, `88%` replacement of SAER's resold tickets, delivers our sole clean `4.21 MB` JSON Tenant-C Umrah source (replacing SkyPass's `20.95 MB` HTML), adds our ONLY zero-2FA Sabre GDS + NDC + Live Fare Rules engine, and feeds the cheapest `500 SAR` visa / `85 SAR` bus into `D-10`.

### Options Considered
1. **Option 1 — 4 Dedicated Thin Pure-HTTP Sibling Repos (`C:\dev\{alhaider,alsaboor,mct,amaarshoaib}-mcp`)** *(Chosen)*:
   - *Pros*: Exact parity with existing 8 MCP repos, independent `MemoryMax=128M` systemd isolation, independent local AI agent MCP tools, and zero cross-vendor blast radius.
   - *Cons*: 4 sibling `npm install` + `tsc` builds.
2. **Option 2 — Merge All 4 Into One Multi-Vendor Process**:
   - *Pros*: Single `package.json`.
   - *Cons*: Breaks `alramlah-mcp-<slug>.service` 1:1 fault isolation, breaks `verify-cdd.mjs` Gate 3 convention, and couples 4 completely different portal stacks (Upheld Laravel, Dual-PHP Sabre, Bluehost Journey Online).

### Rationale
Option 1 maintains clean fault isolation, identical `systemd` & `.mcp.json` ergonomics, and ~20–25 MB RAM per daemon across all 12 vendors.

### Consequences
- **Positive**: All 12 vendor daemons are 100% Zero-Chrome Pure-HTTP and ready for Slice 5's Live GDS Triad (`TravelsNetwork` + `Al-Saboor` + `TFC IATI` + optional `KPT`).
- **Negative / Tradeoffs**: Owner will place credentials in `~/.{alhaider,alsaboor,mct,amaarshoaib}-mcp/.env` (or droplet `/etc/alramlah/env/`) when ready to activate live syncing.
- **Neutral**: No `web/` database schema or public storefront files change in Slice 4.

### References & Follow-Up
- [`14-cross-vendor-master-synthesis.md`](../redesign-notebook/14-cross-vendor-master-synthesis.md) · [`16-v2-sync-and-gds-architecture.md`](../redesign-notebook/16-v2-sync-and-gds-architecture.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
