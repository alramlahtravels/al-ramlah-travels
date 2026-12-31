# 0080. V2 Slice 3 — Upgrade Existing `8` Vendor MCP Daemons (`:8788–:8795`) to Thin Zero-Chrome Pure-HTTP

**Date**: 2026-12-30
**Status**: Accepted
**Tier**: Beta
**Scope**: [scope.md](../scope/scope.md) Feature #105
**Constitutional Invariants**: `CONST-SEC-01`, `CONST-SEC-02`, `CONST-SEC-04`, `CONST-SYNC-01`, `CONST-SYNC-02`, `CONST-SYNC-03`
**Owned Paths (Touch Boundary)**:
- `C:\dev\upsky-mcp\**`
- `C:\dev\tfctours-mcp\**`
- `C:\dev\saer-mcp\**`
- `C:\dev\kpttravels-mcp\**`
- `C:\dev\skypass-mcp\**`
- `C:\dev\jinnah-travels-mcp\**`
- `C:\dev\rahimia-mcp\**`
- `C:\dev\travelnetwork-mcp\**`
**UI Surface Mode**: None

---

## Summary

This slice upgrades all 8 existing B2B vendor MCP daemons (`:8788–:8795`) into 100% Zero-Chrome Pure-HTTP services aligned with locked Owner Decisions `D-10` through `D-20`. It converts `upsky-mcp` and `tfctours-mcp` completely off Playwright/Chrome CDP onto verified Pure-HTTP APIs, removes legacy Chrome `export.ts` and maps all 5 solved portal hashes in `saer-mcp`, disables SkyPass's `20.95 MB` HTML Tenant-C scrape by default (`D-18`), fixes Jinnah's `/groups` 100-group omission (`P-21`) while staying packages-only (`D-14`), enriches `travelnetwork-mcp`'s `travelsnetwork.pk` live GDS adapter for Slice 5, and standardizes `D-17` hourly rate caps, `8–15s` pacing, `0`-retry circuit breakers, optional `VENDOR_PROXY_<SLUG>` egress support, and `/health` + `/rpc` parity across all 8 daemons while preserving every local AI agent MCP tool. Done means zero `playwright-core` dependencies remain across all 8 repos and every daemon builds (`dist/index.js`), typechecks, lints, and passes Vitest cleanly.

---

## Requirements & Acceptance Criteria (EARS)

**User stories**:
- As a Super Admin running Al Ramlah on our DigitalOcean droplet, I want 0 Chromium processes across all 8 existing vendor MCP daemons (`~150 MB` RAM total) plus optional per-vendor residential proxy fallback (`VENDOR_PROXY_<SLUG>`) so sync never OOMs the server or loses access to WAF-protected portals.
- As the Agency Owner using local AI agent tools, I want every existing MCP tool (`upsky_*`, `tfc_*`, `saer_*`, `kpt_*`, `skypass_*`, `jinnah_*`, `rahimia_*`, `travelnetwork_*`, `travelsnetwork_*`) preserved while scheduled sync enforces `D-14`, `D-17`, `D-18`, and `D-20` strictly.

**Acceptance criteria**:
- **AC-1 (Zero-Chrome Pure-HTTP)**: When inspecting `package.json` and `src/` across all 8 MCP repos (`upsky-mcp`, `tfctours-mcp`, `saer-mcp`, `kpttravels-mcp`, `skypass-mcp`, `jinnah-travels-mcp`, `rahimia-mcp`, `travelnetwork-mcp`), zero `playwright-core`, `puppeteer`, Chrome launcher (`chrome.ts`), or CDP session files shall remain, and `upsky-mcp` (`PHPSESSID` form login + `/package2/index.php` + `/all-departure-umrah.php`) and `tfctours-mcp` (`7d` Bearer JWT + IATI `/api/flight-search/search` + `3` Basma Emaar GETs + `/^[0-9a-f]{24}$/i` ObjectId guard) shall operate 100% over Node 22 Pure-HTTP `fetch()`.
- **AC-2 (`D-17` Anti-Ban Pacing & `VENDOR_PROXY_<SLUG>`)**: While executing upstream requests, every one of the 8 daemons shall enforce `concurrency = 1`, `8–15s` randomized pacing (or `15–20s` on Travel Network), persisted rolling 60-minute hourly caps (`rahimia <= 6`, `skypass <= 10`, `saer <= 12`, `travelnetwork <= 12` sync / `<= 15` GDS, `upsky/kpt/tfc <= 15`, `jinnah <= 25`), `0`-retry persistent `60m` (or `Retry-After + 120s`) cooldowns on `403/429/5xx/CF/WAF`, and optional per-vendor `VENDOR_PROXY_<SLUG>` / `HTTPS_PROXY` proxy dispatcher support without logging credentials.
- **AC-3 (Scope Locks, Supply-Chain Maps & `D-20` Truth)**:
  - `tfctours-mcp` `exportAlramlah` defaults to **rate-cards-only** (`24` Haramain hotels, `62` transport/Ziyarat routes, `2` Umrah visas — `0` packages/tickets synced, `0` `/api/tour-visa-rates`, `buying*` stripped, `450k` typo quarantined).
  - `saer-mcp` maps all `5/7` solved portal hashes (`travelnetwork`, `skypass`, `upsky`, `alsaboor`, `alhaider`), retains `#3`/`#7` gap tickets, and defaults `exportAlramlah` to calm re-scoped mode (`40` SAR hotels + `207` Land-Only + gap tickets, zero bulk `?flight=` expansion).
  - `skypass-mcp` defaults `resolveEngineMode` to `tickets`-only (`20.95 MB` HTML Tenant-C OFF per `D-18`/`P-26` unless explicitly opted in).
  - `jinnah-travels-mcp` stays packages-only (`tickets: []` per `D-14`), preserves per-row `COMPLIMENTARY` Ziyarat gifts (`D-20`), and defaults `exportAlramlah` to paginated `/api/v1/packages` rather than `/groups` (`P-21`).
  - `travelnetwork-mcp` enriches `travelsnetwork-flights.ts` with `/oneapiSearch`, `/oneapiExpandFares/*`, `/flyDubaiSearch`, `/calendarFares`, `/ajax/airports`, full fare/base/tax/`-3%` SV/PK metadata, `mealIncluded: null` (fixing hardcoded UI bug), and persistent `60m` GDS cooldown.
  - All non-Ziyarat portals (`upsky`, `tfctours`, `saer`, `kpttravels`, `skypass`, `rahimia`, `travelnetwork`) never fabricate `includesZiyarat: true` (`D-20`).
- **AC-4 (Uniform Daemon Contract & Local Tool Parity)**: Every one of the 8 daemons shall expose `GET /health` + `GET /api/health` (`transport: "pure_http"`) and `POST /api/<method>` + `POST /rpc`, preserve all registered MCP tool names (cleanly deprecating browser-only `upsky_package_poster` and `saer_package_export` toward V2 Studio `D-06`), compile cleanly (`npm run build` → `dist/index.js`), and pass `typecheck`, `lint`, `vitest run`, and `web/` `npm run cdd:check` (`9 / 9`).

---

## Decision & Implementation Skills

**Chosen option**: Option 1 — In-Place Pure-HTTP Hardening Across All `8` Existing `C:\dev\*-mcp` Repos

Upgrades all 8 sibling MCP repos directly in place (preserving their Git histories, `.mcp.json` paths, local `~/.<vendor>-mcp/` vaults, and local AI agent tool names) while eliminating `100%` of Chromium/Playwright overhead and unifying `D-17`, `VENDOR_PROXY_*`, and `/health` + `/rpc` contracts.

**Implementation skills**:
- `architect` (`web/.agents/skills/architect/SKILL.md`) · `develop` (`web/.agents/skills/develop/SKILL.md`) · `ponytail` (`web/.agents/skills/ponytail/SKILL.md`) · `test` (`web/.agents/skills/test/SKILL.md`)

---

## Feature Design & Value Sourcing

### Data Model & Migration Sketch
No PostgreSQL schema changes required in `web/db/` (consumes existing V1/V2 export contracts and prepares clean raw feeds for Slice 5–7 V2 ingestion).

### State Transitions
- Each daemon maintains local `~/.<vendor>-mcp/{session.json, cooldown.json, .slot.json, quota.json}` atomically with `0600` file permissions: `idle` → `active (single-flight lock)` → `ok (timestamp recorded in 60m rolling window)` OR `cooldown (60m+ / Retry-After + 120s, 0 retries)`.

### API Surface (Daemon HTTP & MCP Tools)
| Daemon (`127.0.0.1`) | Port | Health Routes | RPC Routes | Token Header | Key V2 Change |
| :--- | :-: | :--- | :--- | :--- | :--- |
| `upsky-mcp` | `:8788` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-upsky-token` | Pure-HTTP `PHPSESSID` + `/package2/index.php` (`comtype=0/1`) + `/all-departure-umrah.php` |
| `saer-mcp` | `:8789` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-saer-token` | Chrome deleted; `5/7` hashes mapped; `<= 12/hr` calm re-scope |
| `tfctours-mcp` | `:8790` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-tfc-token` | Pure-HTTP 7d JWT; rate-cards-only sync; IATI 8-PCC GDS; ObjectId guard |
| `jinnah-travels-mcp` | `:8791` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-jinnah-token` | Paginated `/api/v1/packages` (`P-21`); packages-only (`D-14`); per-row Ziyarat (`D-20`) |
| `rahimia-mcp` | `:8792` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-rahimia-token` | `<= 6/hr` + `8–15s`; `includesZiyarat: false`; `/health` + `/rpc` |
| `kpttravels-mcp` | `:8793` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-kpt-token` | `<= 15/hr` + `8–15s`; RFC 6238 TOTP preserved; `VENDOR_PROXY_KPTTRAVELS` |
| `skypass-mcp` | `:8794` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-skypass-token` | `tickets`-only default (Tenant-C HTML OFF `D-18`); `<= 10/hr` |
| `travelnetwork-mcp` | `:8795` | `/health`, `/api/health` | `/api/<method>`, `/rpc` | `x-travelnetwork-token` | `<= 12/hr` sync + enriched `travelsnetwork.pk` GDS (`<= 15/hr`, persistent `60m` cooldown) |

### Value Sourcing
| Action / Surface | Value Produced / Displayed | Authoritative Source |
| :--- | :--- | :--- |
| UpSky `comtype` commission flag | `tab: "commission"` (`comTypeFlag = 1`) vs `"non_commission"` (`0`) | `upsky.pk/package2/index.php` `data-comtype` attribute (`P-07`) |
| SAER upstream portal provenance | `"travelnetwork" \| "skypass" \| "upsky" \| "alsaboor" \| "alhaider"` | `saer-mcp/src/domain/aliases.ts` `5/7` verified portal hash map |
| TFC Basma Emaar rates | `selling*` payable only (`buying*` stripped in RAM) | `groups.tfctours.com/api/{hotels/all,transport-route-rates,ummrah-visa}` |
| Jinnah complimentary Ziyarat | Exact per-row `COMPLIMENTARY` gift labels | `api.jinnahtravel.com/api/v1/packages` `services[]` (`D-20`) |
| Optional egress proxy | `ProxyAgent` dispatcher | `process.env.VENDOR_PROXY_<UPPER_SLUG> \|\| process.env.HTTPS_PROXY` (`D-12`) |

### Security, AuthZ, Zod & SAR-Redaction Check
- **AuthN / AuthZ**: All 8 daemons bind strictly to `127.0.0.1` loopback and require per-daemon `0600` token headers (`x-<vendor>-token`) on all RPC endpoints.
- **Input & XSS/SSRF Hygiene**: Every daemon enforces a strict read-only URL allowlist (`POST` allowed ONLY for login and read-only search endpoints like `/api/flight-search/search`, `/flights/find-flight.php`, `/agents/filter-groups`, `/loading`); zero booking/hold mutations permitted (`P-21`).
- **PII & Leak Scrubbing (`P-24`, `P-37`)**: UpSky strips `data-pnr_*`/`data-agentid`; TFC strips `buying*`, `audit.request_ip`, `staffName`, `staffNumber`, `pnr`; Travel Network strips `pnr`, `purchase_price`, `catalyst_supplier_id`; proxy URLs redact userinfo before logging.

### UI & Design Direction
N/A (`UI Surface Mode: None`).

### Configuration Required
- Optional per-vendor egress proxy env vars: `VENDOR_PROXY_UPSKY`, `VENDOR_PROXY_SAER`, `VENDOR_PROXY_TFCTOURS`, `VENDOR_PROXY_JINNAH`, `VENDOR_PROXY_RAHIMIA`, `VENDOR_PROXY_KPTTRAVELS`, `VENDOR_PROXY_SKYPASS`, `VENDOR_PROXY_TRAVELNETWORK` (fallback: `HTTPS_PROXY`; unset = direct connection).

---

## Build Plan

- [x] **Task 1**: Convert `C:\dev\upsky-mcp` off Playwright/Chrome CDP to Pure-HTTP (`PHPSESSID` `auth.ts` + `client.ts`, `/package2/index.php` `comtype=0/1`, `/all-departure-umrah.php`, `D-17` `<= 15/hr` & `8–15s`, `VENDOR_PROXY_UPSKY`, `/health` + `/rpc`, `D-06` stub for `upsky_package_poster`) — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 2**: Convert `C:\dev\tfctours-mcp` off Playwright/Chrome CDP to Pure-HTTP (`7d` JWT `auth.ts` + `client.ts`, ObjectId guard `P-36`, Pure-HTTP IATI 8-PCC `flights.ts`, rate-cards-only default `exportAlramlah` w/ `buying*` strip & `450k` quarantine, `D-17` `<= 15/hr` & `8–15s`, `VENDOR_PROXY_TFCTOURS`, `/health` + `/rpc`) — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 3**: Clean `C:\dev\saer-mcp` (delete `chrome.ts`/`export.ts`/`session.ts`/`selectors.ts`/`discover.ts` & `playwright-core`, map all `5/7` solved portal hashes, tighten `D-17` `<= 12/hr` & `8–15s`, calm re-scoped `exportAlramlah`, `VENDOR_PROXY_SAER`, `/health` + `/rpc`) and polish `C:\dev\kpttravels-mcp` (`D-17` `<= 15/hr` & `8–15s`, `VENDOR_PROXY_KPTTRAVELS`, verify RFC 6238 TOTP & `D-20`) — satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**
- [x] **Task 4**: Upgrade `C:\dev\skypass-mcp` (default `tickets`-only / HTML Tenant-C OFF `D-18`, `<= 10/hr` & `8–15s`, `VENDOR_PROXY_SKYPASS`), `C:\dev\jinnah-travels-mcp` (paginated `/api/v1/packages` `P-21`, `D-14`/`D-20`, `<= 25/hr` & `8–15s`, `VENDOR_PROXY_JINNAH`, `/health` + `/rpc`), `C:\dev\rahimia-mcp` (`<= 6/hr` & `8–15s`, `VENDOR_PROXY_RAHIMIA`, `/health` + `/rpc`), and `C:\dev\travelnetwork-mcp` (`<= 12/hr` sync + enriched `travelsnetwork-flights.ts` w/ persistent `60m` cooldown, `<= 15/hr`, missing GDS routes, full fare metadata & `VENDOR_PROXY_TRAVELNETWORK`) — satisfies **AC-2**, **AC-3**, **AC-4**
- [x] **Task 5**: Build (`npm run build`), typecheck, lint, and test (`npm test`) all `8` MCP repos + run `web/` `npm run cdd:check` (`9 / 9` PASS) — satisfies **AC-4**

---

## Verification & Traceability Matrix

| Criterion | Constitutional Rule | Automated Test / Verification Gate (`covers: AC-N`) | Verification Gate |
| :--- | :--- | :--- | :--- |
| **AC-1** | `CONST-SYNC-01`, `D-12` | Zero `playwright-core` / `chrome.ts` scan + `upsky-mcp` & `tfctours-mcp` `vitest run` | Per-repo `npm test` + `npm run build` |
| **AC-2** | `CONST-SYNC-02`, `D-17` | Pacing/hourly-cap/cooldown/proxy unit tests across all `8` repos | Per-repo `npm test` |
| **AC-3** | `D-14`, `D-18`, `D-20` | Scope-lock, `5/7` hash map, `comtype`, `P-21`, `P-36`, and `travelsnetwork` parser tests | Per-repo `npm test` |
| **AC-4** | `CONST-SEC-02` | `npm run build`, `npm run typecheck`, `npm run lint`, `npm test` (all 8) + `web/` `npm run cdd:check` | All 8 repos + `cdd:check` `9 / 9` |

**Release Gates Required**:
- Inside each of the 8 repos: `npm run typecheck && npm run lint && npm test && npm run build`
- Inside `web/`: `npm run cdd:check` (`9 / 9` PASS)

---

## Context, Options Considered & Consequences

### Context
Two existing MCP repos (`upsky-mcp`, `tfctours-mcp`) still launch Chromium over CDP, `saer-mcp` retains legacy Playwright `export.ts` and only maps `1/5` solved portal hashes, `skypass-mcp` still scrapes the `20.95 MB` HTML Tenant-C feed by default, `jinnah-travels-mcp` defaults to `/groups` (omitting 100/205 groups), and none of the 8 repos yet enforce `D-17` per-vendor hourly caps or `VENDOR_PROXY_<SLUG>` egress support.

### Options Considered
1. **Option 1 — In-Place Pure-HTTP Upgrade Across All 8 Existing Repos** *(Chosen)*:
   - *Pros*: Preserves all local agent MCP tool names, `.mcp.json` mounts, existing tests, and local credential vaults while removing 100% of Chrome overhead.
   - *Cons*: Requires running build/lint/test verification independently across 8 repositories.
2. **Option 2 — Rewrite All 8 Repos From Scratch in a New Monorepo**:
   - *Pros*: Shared internal package.
   - *Cons*: Breaks existing `.mcp.json` mounts, `verify-cdd.mjs` Gate 3 parity, and throws away hundreds of battle-tested HTML/JSON parser unit tests.

### Rationale
Option 1 achieves 100% Zero-Chrome Pure-HTTP and `D-17`/`D-20` compliance while preserving battle-tested parser test suites and immediate compatibility with our workspace `.mcp.json` and `verify-cdd.mjs`.

### Consequences
- **Positive**: Droplet RAM drops by `~1.5 GB+` (0 Chrome instances), every portal stays well inside `D-17` hourly budgets, and Slice 5 Live GDS Triad can plug directly into `tfctours-mcp` + `travelnetwork-mcp` + `kpttravels-mcp`.
- **Negative / Tradeoffs**: `upsky_package_poster` and `saer_package_export` return structured `D-06` deprecation guidance until Slice 7's Native 3-Template Poster Studio ships.
- **Neutral**: No `web/` database schema or route files change in Slice 3.

### References & Follow-Up
- [`14-cross-vendor-master-synthesis.md`](../redesign-notebook/14-cross-vendor-master-synthesis.md) · [`16-v2-sync-and-gds-architecture.md`](../redesign-notebook/16-v2-sync-and-gds-architecture.md) · [`18-v2-edge-cases-and-migration-plan.md`](../redesign-notebook/18-v2-edge-cases-and-migration-plan.md)
