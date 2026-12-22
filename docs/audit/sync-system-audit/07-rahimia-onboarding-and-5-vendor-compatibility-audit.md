# 07 — Rahimia Group (`rahimia_mcp`) Onboarding & 5-Vendor Compatibility Audit

**Auditor**: `audit-mcps-core` (MCP Servers & 5-Vendor Compatibility Forensic Auditor)  
**Audit Date**: `2026-12-21 UTC`  
**Scope**: Complete forensic scan of every hardcoded 4-vendor union, enum, switch, regex, SQL `REGEXP_REPLACE`, UI badge/grid/copy, Studio/Catalog commission gate, drip runner module, seed script, multi-harness MCP config, and `verify-cdd.mjs` gate across `c:\dev\al-ramlah-travels` blocking **Rahimia Group (`rahimia_mcp`, slug `"rahimia"`, prefix `"RHM"`)** as Al Ramlah Travels' direct 5th B2B supplier — plus the complete Rahimia ingestion contract (`rahimiagroup.pk` + `rahimiagroup.com`) and the **`E-111` replacement plan for TFC's `305` resold `ecrm` packages**.  
**Mode**: Strictly Read-Only · Zero Live Portal Scraping · Zero Secret Material

---

## 1. Executive Summary

Onboarding **Rahimia Group (`rahimia_mcp`, prefix `RHM`)** as a direct supplier replaces **all `305` TFC-resold `ecrm` Umrah packages (`108` flight groups, `3,137` live seats)** with a **4–5 GET, zero-browser, sub-30-second HTTP JSON feed**, eliminates TFC's intermediary margin and broken `includesVisa`/`includesTransport`/`distanceMeters` corruption on `ecrm` rows, and preserves automatic failover to TFC if `rahimia_mcp` is ever deactivated.

However, our line-by-line scan of `web/` and workspace configs uncovered **29 distinct files (across 23 audit rows) containing 55+ hardcoded 4-vendor assumptions** (`upsky`, `saer`, `tfc`/`tfctours`, `jinnah`). Adding `"rahimia"` without updating **every** masking regex, SQL `REGEXP_REPLACE`, Zod schema, PostgreSQL enum, and `E-111` resale guard would cause:
1. **HTTP 400 ingestion rejection** at `POST /api/admin/vendor-sync` (`vendor: z.enum(...)`).
2. **PostgreSQL enum error** on `suppliers.vendor_adapter` (`vendor_adapter` PG enum).
3. **Public SEO & `T-061` Staff Redaction leaks** (`RHM-` / `rahimia-` prefixes and `"Rahimia Group"` strings bypassing `VENDOR_PREFIX_SLUG_OR_CODE_RE`, `CANONICAL_VENDOR_NAME_SCRUB_RE`, `display-formatters.ts`, and `studio-queries.ts` SQL `REGEXP_REPLACE`).
4. **Duplicate live packages** (`305` TFC `ecrm` rows + `305` direct Rahimia rows) until `E-111` in `web/lib/domain/vendor-sync.ts` generalizes beyond `upstreamSource === "upsky"` to `upstreamSource === "ecrm" -> rahimia_mcp`.

---

## 2. Exhaustive Line-Numbered Inventory of 4-Vendor Hardcoding Blockers Across `web/` & Workspace

Every file below MUST be updated (or refactored to a single canonical Vendor Registry) before enabling `rahimia_mcp`:

### 2.1 Database Schema, Seed & Validation Contracts (P0 — Hard Blockers)

| # | File Path | Exact Lines | Current 4-Vendor Hardcode | Required 5-Vendor / Rahimia Change |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `web/db/schema/suppliers.ts` | `L28-34` | `vendorAdapterEnum = pgEnum("vendor_adapter", ["manual", "upsky_mcp", "saer_mcp", "tfc_mcp", "jinnah_mcp"])` | Add `"rahimia_mcp"` + generate Drizzle SQL migration (`ALTER TYPE vendor_adapter ADD VALUE 'rahimia_mcp'`) + update `_journal.json` / snapshot (Gate 9) |
| 2 | `web/lib/validations/vendor-sync.ts` | `L247` | `vendor: z.enum(["upsky", "saer", "tfctours", "jinnah"])` | Add `"rahimia"` to enum (also generalize `L254` `upskyCommissionAppliedPkr` alias usage) |
| 3 | `web/lib/validations/catalog.ts` | `L624-625`, `L660-666` | `vendorAdapter: z.enum(["manual", "upsky_mcp", "saer_mcp", "tfc_mcp", "jinnah_mcp"])`; defaults `upsky_mcp ? 22_000 : 0` | Add `"rahimia_mcp"` (`commissionDeductionPkr` default `0`) |
| 4 | `web/db/seed.ts` | `L2038-2123` | Seeds 4 suppliers (`upsky`, `saer`, `tfc`, `jinnah`); log says `4 MCP suppliers seeded` | Add 5th idempotent supplier: `name: "Rahimia Group"`, `slug: "rahimia"`, `codePrefix: "RHM"`, `vendorAdapter: "rahimia_mcp"`, `umrahMarkupMode: "fixed_pkr"`, `umrahMarkupValue: 20000`, `ticketMarkupMode: "fixed_pkr"`, `ticketMarkupValue: 4000`, `commissionDeductionPkr: 0` |

### 2.2 Domain Metadata, Masking, Redaction (`T-061` & `CONST-SEO-03`) & `E-111` (P0 — Security & Dedup Blockers)

| # | File Path | Exact Lines | Current 4-Vendor Hardcode | Required 5-Vendor / Rahimia Change |
| :-: | :--- | :--- | :--- | :--- |
| 5 | `web/lib/domain/vendor-sync.ts` | `L90-131` | `VENDOR_METADATA_MAP` defines only `upsky`, `saer`, `tfctours`, `jinnah` | Add `rahimia` entry (`adapter: "rahimia_mcp"`, `slug: "rahimia"`, `name: "Rahimia Group"`, `codePrefix: "RHM"`, `defaultUmrahMarkupPkr: 20_000`, `defaultTicketMarkupPkr: 4_000`, `defaultUpskyDeductionPkr: 0`) |
| 6 | `web/lib/domain/vendor-sync.ts` | `L390-391` | `VENDOR_PREFIX_SLUG_OR_CODE_RE = /^(?:sar\|upk\|tfc\|jnh\|saer\|upsky\|jinnah)-/i` & `VENDOR_SUFFIX_SLUG_RE = /-(?:sar\|upk\|tfc\|jnh\|saer\|upsky\|jinnah)$/i` | Add `rhm\|rahimia` to both regexes so `RHM-` / `rahimia-` slugs and codes are deterministically masked to `ART-` |
| 7 | `web/lib/domain/vendor-sync.ts` | `L401-416` | `adapterToVendorKey(adapter)` switch handles only 4 adapters + `"manual"` | Add `case "rahimia_mcp": return "rahimia"` |
| 8 | `web/lib/domain/vendor-sync.ts` | `L3047-3051` | `supportsSupplierCommission` hardcoded to `upsky_mcp \|\| jinnah_mcp` | Replace with metadata capability flag `meta.supportsCommissionDeduction` (default `false` for `rahimia_mcp` while `GetTotalDiscount = 0`, easily flippable without editing 5 files) |
| 9 | `web/lib/domain/vendor-sync.ts` | `L3089-3118`, `L3404-3407`, `L4343-4347` | **`E-111` hardcodes ONLY `upsky` resale check**: `payload.vendor === "tfctours"` + `upstreamSource === "upsky"` + `eq(suppliers.vendorAdapter, "upsky_mcp")` | Generalize to a declarative `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP`: `{ upsky: "upsky_mcp", ecrm: "rahimia_mcp" }` (see Section 5!) |
| 10 | `web/lib/domain/hotel-canonical.ts` | `L23` | `CANONICAL_VENDOR_NAME_SCRUB_RE` scrubs `saer`, `upsky`, `tfc`, `jinnah`, `fullumrahpackage` — **missing Rahimia!** | Add `rahimia(?:\s+group)?\|rahimiagroup(?:\.(?:pk\|com))?` (note: do NOT scrub legitimate hotel `"Rahimia Al Palace"` if ever synced without checking context — anchor on vendor patterns or preserve `"Rahimia Al Palace"` explicitly just like `"Fly Jinnah"`!) |
| 11 | `web/lib/umrah/display-formatters.ts` | `L175-179` | `VENDOR_BATCH_PREFIX_RE = /^(?:sar\|upk\|tfc\|jnh\|saer\|upsky\|jinnah)-/i` | Add `rhm\|rahimia` so public storefront DTOs mask `rhm-*` / `rahimia-*` to `ART-` |
| 12 | `web/lib/umrah/flight-matrix-engine.ts` | `L1221-1228` | `supportsCommission` hardcoded to `adapter === "upsky_mcp" \|\| adapter === "jinnah_mcp"` (and slug fallback `upsky \| jinnah`) | Delegate to shared `supportsSupplierCommission(adapter)` registry helper |
| 13 | `web/app/actions/studio-queries.ts` | `L523`, `L892` | PostgreSQL `REGEXP_REPLACE(..., '^(sar\|upk\|tfc\|jnh\|saer\|upsky\|jinnah)-', 'ART-', 'i')` for `staff` search masking on `group_departures.batch_code` and `group_tickets.ticket_code` | Add `\|rhm\|rahimia` to both SQL `REGEXP_REPLACE` patterns |

### 2.3 Canonical Drip Vendor Sync Runner (`web/lib/vendor-sync-runner/*`) (P0 — Runner Blockers)

| # | File Path | Exact Lines | Current 4-Vendor Hardcode | Required 5-Vendor / Rahimia Change |
| :-: | :--- | :--- | :--- | :--- |
| 14 | `web/lib/vendor-sync-runner/types.ts` | `L14`, `L64`, `L202-213`, `L303-327` | `RUNNER_VENDOR_KEYS = ["upsky", "saer", "tfc", "jinnah"]`; `disabledVendors` `z.enum(...)`; `vendorSyncStateSchema.vendors` fixed 4-key object; `normalizeRunnerVendorKey()` 4-branch `if` chain | Add `"rahimia"` to `RUNNER_VENDOR_KEYS`, `disabledVendors` enum, `vendorSyncStateSchema.vendors`, and `normalizeRunnerVendorKey` (`"rahimia" \| "rahimia_mcp" \| "rahimia-mcp" \| "rhm"`) |
| 15 | `web/lib/vendor-sync-runner/mcp-transport.ts` | `L32-114`, `L576-607`, `L609-867` | `resolveVendorMcpConfigs` maps 4 vendors (`:8788`–`:8791`); `VendorMcpTransport` interface & `createMcpTransport` expose per-vendor methods only for `saer`, `upsky`, `tfc`, `jinnah` | Add `rahimia` config (`C:/dev/rahimia-mcp`, `~/.rahimia-mcp`, port `:8792`, header `x-rahimia-token`, healthName `rahimia-mcp`, `exportMethod: "exportAlramlah"`) + `fetchRahimiaSummary(todayPkt)` |
| 16 | `web/lib/vendor-sync-runner/orchestrator.ts` | `L145-184`, `L382`, `L640-685`, `L859-2225`, `L2564-2566` | `.env` fallback loop reads 4 MCP `.env` dirs; CLI error lists 4 vendors; `buildVendorSyncStatusReport` builds fixed 4-key `vendors` object; `runSingleVendorCycle` chains `if (vendor === "jinnah") ... if (vendor === "saer") ... if (vendor === "upsky") ... // Vendor: "tfc"` (**catch-all `tfc` fallthrough!**); `candidateVendors = ["upsky", "tfc", "saer", "jinnah"]` | Add `.rahimia-mcp/.env`, `status` row, explicit `if (vendor === "rahimia")` single-phase atomic cycle (BEFORE the `tfc` branch — convert `tfc` to explicit `if (vendor === "tfc")` with exhaustive `never` check!), and add `"rahimia"` to `candidateVendors` **before `"tfc"`** so direct Rahimia syncs cleanly alongside TFC |

> [!CAUTION]
> **Dangerous Catch-All Fallthrough in `orchestrator.ts:2059`**: `runSingleVendorCycle()` currently uses `if (vendor === "jinnah")`, `if (vendor === "saer")`, `if (vendor === "upsky")`, and then falls through directly into `// Vendor: "tfc"` without checking `if (vendor === "tfc")`! If `"rahimia"` were added to `RUNNER_VENDOR_KEYS` without adding an explicit `if (vendor === "rahimia")` branch, it would silently invoke `fetchTfcSummary()` and post TFC inventory under the `"tfc"` vendor key!

### 2.4 Server Actions, Admin UI & Health Copy (P1 — UX & Commission Blockers)

| # | File Path | Exact Lines | Current 4-Vendor Hardcode | Required 5-Vendor / Rahimia Change |
| :-: | :--- | :--- | :--- | :--- |
| 17 | `web/app/actions/vendor-sync.ts` | `L868-870` | `supportsCommissionDeduction = vendorAdapter === "upsky_mcp" \|\| vendorAdapter === "jinnah_mcp"` | Use registry helper `supportsSupplierCommission(vendorAdapter)` |
| 18 | `web/app/actions/catalog.ts` | `L3772-3773` | Same `updated.vendorAdapter === "upsky_mcp" \|\| updated.vendorAdapter === "jinnah_mcp"` check | Use registry helper |
| 19 | `web/components/admin/hubs/catalog-hub-client.tsx` | `L107`, `L191-196`, `L602-603`, `L767-794` | `SupplierRecord["vendorAdapter"]` 4-adapter union; `ADAPTER_LABELS` (4 ports `:8788`–`:8791`); `supportsCommissionInput` 2-adapter check; `<NativeSelectOption>` list missing `rahimia_mcp` | Import `VendorAdapter` from `@/db/schema/suppliers`, add `rahimia_mcp: "Rahimia Group MCP (:8792)"` to `ADAPTER_LABELS` and `<NativeSelectOption>` |
| 20 | `web/components/admin/studio/vendor-sync-inbox-client.tsx` | `L91-96`, `L109-114`, `L153-162`, `L183-202`, `L388-392`, `L587-608`, `L1008-1011`, `L1189-1190`, `L1195`, `L1242-1243` | 4-adapter union duplicated twice; `ADAPTER_BADGE_LABELS` 4 entries; `formatUpstreamSourceBadge` handles `upsky\|saer\|tfc\|jinnah` (**misses `ecrm` -> `"Resold via Rahimia (eCRM)"`!**); `xl:grid-cols-4` card grid (5 cards will wrap awkwardly 4+1); copy names only 4 vendors | Import `VendorAdapter`, add `rahimia_mcp: "Rahimia Group MCP"`, map `/^ecrm$\|rahimia/i` in `formatUpstreamSourceBadge` to `"Resold via Rahimia (eCRM)"`, change grid to responsive `md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5`, update Staged Review Queue copy |
| 21 | `web/components/admin/hubs/studio-hub-client.tsx`, `web/components/admin/studio/package-workbench-client.tsx`, & `web/components/admin/settings/config-health.ts` | `studio-hub-client.tsx:82,96,259,315`; `package-workbench-client.tsx:2767-2768,2799`; `web/components/admin/settings/config-health.ts:505` | Hardcoded copy `"SAER · UPK · TFC · JNH"` (`studio-hub-client.tsx:315`), 4-vendor subtitle strings, and `web/components/admin/settings/config-health.ts:505` still says `"External UpSky, SAER.PK & TFC"` (already missing Jinnah!) | Derive badge strip dynamically from `suppliers.filter(s => s.vendorAdapter !== "manual").map(s => s.codePrefix).join(" · ")` and generalize descriptions |

### 2.5 Multi-Harness MCP Configs & CDD Governance Gate (P1)

| # | File Path | Exact Lines | Current 4-Vendor Hardcode | Required 5-Vendor / Rahimia Change |
| :-: | :--- | :--- | :--- | :--- |
| 22 | `.mcp.json`, `web/.mcp.json`, `.gemini/settings.json`, `.agents/plugins/al-ramlah-workspace/{mcp_config.json,mcp_config.example.json}` | `web/.mcp.json:23-46`; `.gemini/settings.json:25-48` | Register `upsky`, `saer`, `tfctours`, `jinnah` only | Add `"rahimia"` pointing to `../rahimia-mcp/dist/index.js` (or `../../rahimia-mcp/dist/index.js` in `web/.mcp.json` and `${PLUGIN_ROOT}/../../../../rahimia-mcp/dist/index.js` in plugin config) |
| 23 | `web/scripts/verify-cdd.mjs` | `L387-609` (Gate 3) | Validates only `trigger` and `gsc` parity across all 4 live MCP configs — zero checks on vendor MCPs | Extend Gate 3 to assert identical vendor MCP keys (`upsky`, `saer`, `tfctours`, `jinnah`, `rahimia`) and resolved `dist/index.js` targets across all 4 live configs |

### 2.6 Recommended Single-Source Vendor Registry Refactor
Instead of repeating 4-vendor unions across 29 distinct files (23 audit rows above), export one canonical `VENDOR_REGISTRY` from `web/lib/domain/vendor-registry.ts` (consumed by `vendor-sync.ts`, `vendor-sync-runner/*`, `studio-queries.ts`, `display-formatters.ts`, `hotel-canonical.ts`, and Admin UI) declaring `{ key, runnerKey, adapter, slug, name, codePrefix, defaultPort, mcpDirName, tokenHeader, supportsCommissionDeduction, defaultCommissionPkr, defaultUmrahMarkupPkr, resoldUpstreamAliases }`. Prefix/suffix masking regexes (`VENDOR_PREFIX_SLUG_OR_CODE_RE`, `VENDOR_BATCH_PREFIX_RE`, and SQL `REGEXP_REPLACE` pattern) should be **generated directly from `VENDOR_REGISTRY`** so future 6th/7th vendors can never leak unmasked codes.

---

## 3. Rahimia Group (`rahimia-mcp`) Ingestion Contract & Edge-Case Matrix

Grounded in Pass-2 live verification of `https://rahimiagroup.pk` (ASP.NET MVC 5.3 + WebForms/XPO CRM) and `https://rahimiagroup.com` (WordPress Elementor showcase) recorded in `web/docs/vendors/rahimia/03, 06, 08, 09, 10`:

### 3.1 Architecture & Masked Authentication Flow

```mermaid
flowchart LR
  A["1. GET /CRM/Login.aspx (warm ASP.NET_SessionId cookie)"] -->|"4-6s jitter"| B["2. GET /CRM/LoginVerify.aspx (STRICTLY MASKED IN LOGS)"]
  B -->|"capture .ASPXAUTH + verify authenticated"| C["3. GET /UMR/GetUmrGroupViewData (548 KB · 305 pkgs · 108 groups)"]
  C -->|"4-6s jitter"| D["4. GET /UMR/GetTotalDiscount/ (1-row discount canary)"]
  D -->|"4-6s jitter"| E["5. GET /TIK/GetTicketGroupViewData (0 active today; ready for future)"]
  E --> F["6. Transform + Quarantine (PKT UTC+5, Flignt typo, UP-101570, Sharing=0)"]
  F --> G["7. SHA-256 delta -> POST /api/admin/vendor-sync (>=2.6s chunks)"]
```

### 3.2 Mandatory Contract & Data-Integrity Rules

| # | Requirement | Live Pass-2 Evidence (`web/docs/vendors/rahimia/**`) | Exact Implementation Guard in `rahimia-mcp` |
| :-: | :--- | :--- | :--- |
| **R-01** | **Masked `LoginVerify.aspx` GET-Credential Hygiene** | Rahimia's legacy CRM authenticates via `GET /CRM/LoginVerify.aspx?username=...&password=...` (query-string credentials!). | **NEVER** log the request URL, query string, `error.message` containing URL, or `Cookie` header (`ASP.NET_SessionId` / `.ASPXAUTH`) anywhere in stdout, `RotatingRunnerLogger`, `cooldown.json`, or `portalMeta`. Build request URL in an isolated helper that redacts query params before any throw/log. |
| **R-02** | **Authenticated Primary Feed (Not Unauth `/api/UmrGroupView`)** | `GET /UMR/GetUmrGroupViewData` (`548,548` B, `61` props) requires `.ASPXAUTH`; `GET /api/UmrGroupView` (`586,368` B, `67` props) is currently unauthenticated (`SEC-02`) and returns identical `305/305` rows. | Authenticate via `LoginVerify.aspx` and call `/UMR/GetUmrGroupViewData` so `DisableForCustomer`, account pricing, and `GetTotalDiscount` stay intact even if Rahimia patches `SEC-02`. If `/UMR/GetUmrGroupViewData` returns HTTP `302` -> `/CRM/Login.aspx`, HTML, or `0` rows, **throw an auth-expired error** (NEVER return `packages: []` to reconciliation!). |
| **R-03** | **PKT `UTC+5` `/Date(ms)/` Conversion** | All `1,525 / 1,525` date fields in `/UMR/GetUmrGroupViewData` serialize midnight PKT (`2027-02-25 00:00:00+05:00`) as `"/Date(1803495600000)/"` (`2027-02-24T19:00:00Z`). Naive `.toISOString().slice(0, 10)` shifts EVERY departure & return date **1 day early**! | Parse `/^\/Date\((-?\d+)\)\/$/` and format exclusively via `Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" })` (or `new Date(ms + 5 * 3_600_000).toISOString().slice(0, 10)`). Add unit test asserting `/Date(1803495600000)/` === `"2027-02-25"`. |
| **R-04** | **`DepartureFligntNo` / `ArrivalFligntNo` Typo Guard** | Live DTO spells both keys `DepartureFligntNo` and `ArrivalFligntNo` (missing `"h"`). Values are numeric-only (`"586"`, `"735"`). | Read `row.DepartureFligntNo ?? row.DepartureFlightNo` and `row.ArrivalFligntNo ?? row.ArrivalFlightNo`; prefix with `AirlineID` when purely numeric (`"586"` + `"9P"` -> `"9P586"`). Compute `arrivesNextDay = etaSec < etdSec` (true on `9P587`, `SV726`, `SV704`). |
| **R-05** | **`UP-101570` 48-Day Return-Date Quarantine** | Pass-2 caught live row `UP-101570` (`UG-101106`, `PKG#998 02FEB LHE JED (SV)`) with `Nights: 20` (`12M+8Md`), `DepartureDate: 2027-02-02`, and `ArrivalDate: 2027-03-22` (**48 calendar days** — month-entry typo!). | Validate `Math.abs(diffCalendarDays(depIso, retIso) - row.Nights) <= 2` on every row. Any failing row MUST be quarantined (dropped from auto-published `packages[]` or marked `quarantineReason` + logged in `portalMeta.warnings`) so corrupt 48-day itineraries never auto-publish. |
| **R-06** | **`UP-101365` `Sharing: 0` 5-Star Guard** | `UP-101365` (`UG-101035`, `VOCO HOTEL` + `NUSK AL MADINAH`, 14N) has `Sharing: 0`, `QuadRoom: 349,999`, `TripleRoom: 379,999`, `DoubleRoom: 439,999`, `Latitude: null`, `Longitude: null`. | Convert any room price `<= 0` to `null` (`sharing: null`, `quint: null`, `childWithoutBed: null`, `infant: null`). Select lead hotel option per `GroupOid` using the lowest positive price across `[sharing, quad, triple, double]` (never treating `0` as cheapest!). Also preserve `11` `*998` `TripleRoom` prices verbatim (`UP-101576`, `UP-101582..101591`). |
| **R-07** | **Zero Assumed Commission (`commissionDeductionPkr = 0`) + Discount Canary** | Live `GET /UMR/GetTotalDiscount/` returned `0` across sampled rows (`priceBasis: "net_b2b"`). | Configure `commissionDeductionPkr = 0` (`defaultUmrahMarkupPkr = 20_000`). Spot-check `GET /UMR/GetTotalDiscount/` on 1 live package per sync cycle; if `totalDiscount > 0` ever appears, emit a high-visibility warning in `portalMeta.warnings` for Super Admin review. |
| **R-08** | **Inclusions & Sparse Baggage (`6/305`)** | `TermsAndConditions = ""` on `305/305`; `includesZiyarat` is an optional paid checkbox in `PackageCalculator.aspx` (NOT included in B2B DTO); only `6/305` rows (`UG-100969` `UP-101102..101106` & `UG-101093` `UP-101551`) carry `DepartureBaggage: "20 KG"` / `ArrivalBaggage: "30 KG"` (remaining `299/305` are `""`). | Emit `includesVisa: true`, `includesTransport: true`, **`includesZiyarat: false`**, `giftedInclusions: []`, `mealIncluded: null`. Pass exact `DepartureBaggage`/`ArrivalBaggage` strings when non-empty, otherwise `null` (**never fabricate `23/46 KG`**!). |
| **R-09** | **Grouping & External Refs (`108` Groups / `305` Options)** | `305` flat `UP-*` rows belong to `108` distinct `GroupOid` (`UG-100908`..`UG-101127`), all entering `JED` (`LHE` `260`, `ISB` `35`, `MUX` `6`, `KHI` `4`; `SV` `224`, `9P` `81`), `Active: true`, `DisableForCustomer: false`. | Group by `GroupOid`: `vendorExternalRef = "rahimia:" + GroupCode`, `hotelOptions[].optionRef = "rahimia:" + PackageCode`, `flightGroupKey = "${SectorFrom}-${SectorTo}:${AirlineID}:${depIso}:${retIso}"`. Filter `!row.Active \|\| row.DisableForCustomer` and `depIso < todayPKT`. |
| **R-10** | **Future Standalone Tickets (`/TIK/GetTicketGroupViewData`)** | Currently returns `[]` (`0` rows). | Cluster by `GroupOid`, sort legs chronologically, skip `FareOnCall === true` or `AdultFare <= 0` (`group_tickets` CHECK constraint), map `child: null, infant: null`. |

---

## 4. All 12 Master `HotelOid` GUIDs & 45 Elementor CSS Photo Seeding Matrix

In Pass-2 verification, `GET /UMR/GetHotelPictures?hotelOid={Oid}` returned **`200 OK []` on `12/12` hotels**, `MakkahHotelDistance`/`MedinahHotelDistance` were `""` on `305/305` rows, and `Latitude`/`Longitude` were `0` (`304/305`) or `null` (`1/305`). However:
1. All **`12/12` active `HotelOid` GUIDs** match Rahimia's master `Vouchers.aspx` / `KSAReports.aspx` catalogs (`web/docs/vendors/rahimia/09` & `10`). Seeding `hotel_aliases` with these 12 raw strings guarantees **100% instant Tier-1 canonical hotel resolution** into Al Ramlah's verified `hotels` rows (unlocking Google Maps links & lat/lng).
2. Rahimia's public WordPress site (`https://rahimiagroup.com/makkah-hotels/` & `/madinah-hotels/`) hosts **`45` real hotel images** inside Elementor CSS (`wp-content/uploads/elementor/css/post-497.css` [`12` Makkah] and `post-538.css` [`33` Madinah]), covering **`9/12` active Umrah feed hotels** (candidates for one-time manual Super Admin download & R2 upload after copyright/quality verification — never hotlink `rahimiagroup.com` directly!).

| # | City | Exact `HotelOid` (GUID) | Verbatim Feed String (Seed into `hotel_aliases`) | Active Pkgs | Parsed Distance & Access | `orSimilar` | Matched `rahimiagroup.com` Elementor CSS Asset (`9/12` Active Covered) |
| :-: | :--- | :--- | :--- | ---: | :--- | :---: | :--- |
| 1 | Makkah | `819d4712-1fb3-4e6e-84ec-a58b2a188bd9` | `EMAAR AL KHAIR GOLDEN HOTEL MAKKAH (800 METER)` | 108 | `800 m` · Walking | `false` | `/wp-content/uploads/2026/07/emarulkhair.jpeg` (`post-497.css`) |
| 2 | Makkah | `3c5c0bf9-1aea-4eb2-9e94-28efe1be9d6b` | `ANWAR AL RAYAN MAKKAH (1200 METER)` | 104 | `1,200 m` · Walking | `false` | `/wp-content/uploads/2026/07/anwar-rayan.webp` (`post-497.css`) |
| 3 | Makkah | `ac8c3b8f-b860-4654-b192-feb8078d1860` | `RAWAFED AL ASMIAH SHUTTLE HOTEL MAKKAH` | 61 | `null` · **Shuttle** | `false` | *(none on WP)* |
| 4 | Makkah | `f9001585-8d40-476a-a3c6-7fe78c1d1f7d` | `AL JUHANI AJYAD MAKKAH / SHABAB DELMA 2 (500-550 METER)` | 27 | `550 m` · Walking | **`true`** | `/wp-content/uploads/2026/07/juhani-ajyad.webp` (`post-497.css`) |
| 5 | Makkah | `f636243f-9fea-4213-be56-33aa1672806b` | `MATHAR AL JEWAR MAKKAH (500-550 METER)` | 4 | `550 m` · Walking | `false` | `/wp-content/uploads/2026/07/mather-al-jewar.webp` (`post-497.css`) |
| 6 | Makkah | `17d9e365-ee76-4083-83ab-37fe9944eaad` | `VOCO HOTEL` | 1 | `null` · Walking (5-Star) | `false` | *(none on WP — card #21 has no image)* |
| 7 | Madinah | `9e615e4f-b814-4f6b-bcb6-3fdb7382367d` | `MANAZIL AL MARJHAAN AL MADINA (1000 METER)` | 120 | `1,000 m` · Walking | `false` | `/wp-content/uploads/2026/07/Manazil-Al-Marjan-Al-madinah-hotel.jpg` (`post-538.css`) |
| 8 | Madinah | `6c3f5f3e-0e45-4ceb-8309-18e8d9ecd05e` | `DIYAR SAFA MADINA (700-750 METER)` | 106 | `750 m` · Walking | `false` | `/wp-content/uploads/2026/07/diyare-safa-.jpeg` (`post-538.css`) |
| 9 | Madinah | `6ab77b72-c85f-4e13-b3d3-ce29237e34de` | `SHUQAQ FALAH AWALI/ NOZOL FALAH  AWALI (500-600 METER)` | 72 | `600 m` · Walking | **`true`** | `/wp-content/uploads/2026/07/nozul-flah.jpeg` (`post-538.css`) |
| 10 | Madinah | `e5c66db1-e42f-42aa-aa3b-a0f08c76a1eb` | `ARJWAN AL MADINAH /SIMILER MARKAZIA (250-300 METER)` | 4 | `300 m` · Walking | **`true`** | `/wp-content/uploads/2026/07/arjwaan-rose.jpg` (`post-538.css`) |
| 11 | Madinah | `be851f6d-27c9-4c90-839c-da4361c79d8c` | `ALKERAM ALJADID / ALKIRAM ALFIDI (350-400 METER)` | 2 | `400 m` · Walking | **`true`** | `/wp-content/uploads/2026/07/karam.webp` (`post-538.css`) |
| 12 | Madinah | `eadb5dfd-7c61-4e22-835c-fa85cb6cc6fc` | `NUSK AL MADINAH` | 1 | `null` · Walking (5-Star) | `false` | *(none on WP)* |

*(Note: All `36` remaining Elementor CSS images across `post-497.css` and `post-538.css` cover major Makkah/Madinah 4–5★ showcase properties like Fairmont Clock Tower, Dar Al Tawhid, Hilton Suites, Anjum, Dar Al Taqwa, Pullman Zamzam, Sofitel Shahd, etc. — useful for verifying canonical `hotels` catalog imagery if needed.)*

---

## 5. Exact `E-111` Replacement & Failover Plan for TFC's `305` Resold `ecrm` Packages

### 5.1 Current `E-111` Behavior (`web/lib/domain/vendor-sync.ts:3089-3118, 3404-3407, 4343-4347`)
Today, `ingestVendorSyncPayloadTx()` implements `E-111` strictly for **TFC reselling UpSky**:
- Checks if `payload.vendor === "tfctours"` contains items with `upstreamSource?.trim().toLowerCase() === "upsky"`.
- Queries `suppliers` for an active `vendorAdapter = "upsky_mcp"` (`isActive = true`).
- If active, sets `forceStageResoldUpsky = true` -> blocks auto-publish on non-curated TFC-UpSky packages (`L3404-3407, L3504`) and tickets (`L4343-4347`), forcing them to `vendor_sync_items.status = "staged"` with `publishedPackageId = null`.

### 5.2 Generalizing `E-111` for Rahimia (`ecrm` -> `rahimia_mcp`) + Automatic Failover

```mermaid
flowchart TD
  INGEST["POST /api/admin/vendor-sync (vendor = tfctours)"] --> CHECK["Inspect item.upstreamSource"]
  CHECK -->|"upsky"| Q_UPK["Is suppliers(vendorAdapter = upsky_mcp, isActive = true)?"]
  CHECK -->|"ecrm"| Q_RHM["Is suppliers(vendorAdapter = rahimia_mcp, isActive = true)?"]
  CHECK -->|"tfc / direct / null"| PUB_TFC["Auto-publish TFC direct inventory"]
  Q_UPK -->|"Yes"| STAGE_UPK["Force-stage in vendor_sync_items (Badge: Resold via UpSky)"]
  Q_UPK -->|"No (Failover)"| PUB_TFC
  Q_RHM -->|"Yes"| STAGE_RHM["Force-stage in vendor_sync_items (Badge: Resold via Rahimia eCRM)"]
  Q_RHM -->|"No (Failover)"| PUB_TFC
  STAGE_RHM --> DIRECT["Direct rahimia_mcp publishes clean 305 pkgs / 108 flights"]
```

### 5.3 Exact 4-Step Migration & Cutover Runbook (Zero Storefront Downtime)

1. **Step 1 — Code & Schema Preparation (`web/` + `C:\dev\rahimia-mcp`)**:
   - Ship PostgreSQL migration adding `"rahimia_mcp"` to `vendor_adapter`, extend `VENDOR_REGISTRY` across all 29 distinct files (23 audit rows) in Section 2, and replace `hasActiveDirectUpskySupplier` in `web/lib/domain/vendor-sync.ts:3089-3118` with a generic `activeDirectAdaptersByUpstreamSource: Map<string, boolean>` resolving `{ upsky: "upsky_mcp", ecrm: "rahimia_mcp" }`.
   - Extend `formatUpstreamSourceBadge()` (`web/components/admin/studio/vendor-sync-inbox-client.tsx:183-202`) so `ecrm` when `vendorAdapter !== "rahimia_mcp"` renders `"Resold via Rahimia (eCRM)"`.
   - Seed `suppliers` row for `rahimia` with `isActive: false` initially (keeping TFC's `ecrm` packages live while `rahimia-mcp` is smoke-tested).
   - Seed all 12 `HotelOid` raw names into `hotel_aliases` pointing to verified canonical `hotels` rows.
2. **Step 2 — Dry-Run & Staging Verification (`--stage-only`)**:
   - Run `npm run vendor:sync -- run --manual --vendor=rahimia --stage-only` against `.env.audit` first (`CONST-SEC-08`), then against staging/live.
   - Verify in `/admin/studio` Staged Review Queue: `108` flight groups (`304` valid options + `1` quarantined `UP-101570` warning), `Sharing: null` on `UP-101365`, `includesVisa: true`, `includesTransport: true`, `includesZiyarat: false`, exact PKT departure dates (zero `-1d` UTC shift), and `12/12` Tier-1 canonical hotel matches.
3. **Step 3 — Atomic Cutover (Activate `rahimia_mcp` + De-duplicate Existing TFC `ecrm` Rows)**:
   - Flip `suppliers.isActive = true` for `rahimia_mcp` in `/admin/catalog`.
   - Run `npm run vendor:sync -- run --manual --vendor=rahimia` to auto-publish all `108` direct Rahimia flight groups (`ART-UF-*`).
   - Run a one-time idempotent Studio cleanup (or extend `E-111` on the next TFC cycle!) to transition **previously auto-published, non-curated** TFC `ecrm` rows (`vendor_sync_items` where `supplier = tfc`, `upstreamSource = 'ecrm'`, and linked `group_packages.is_curated_in_studio = false`) from `published` -> `staged`, closing their superseded TFC `group_departures` with `closedReason = "manual_admin"` (or new `"superseded_by_direct"`). *(Critical subtlety: Today's `E-111` at `vendor-sync.ts:3404-3512` prevents NEW TFC-resold rows from auto-publishing, and prevents non-curated updates, so previously published TFC `ecrm` packages MUST be explicitly deactivated during cutover — otherwise `deduplicateCanonicalBoardFlights` will still hold stale TFC rows in DB until they expire!)*
4. **Step 4 — Built-In Failover Verification**:
   - If `rahimia_mcp` ever breaks (e.g., Rahimia changes login flow or blocks IP), setting `suppliers.isActive = false` on `rahimia_mcp` immediately makes `activeDirectAdaptersByUpstreamSource.get("ecrm") === false`, allowing TFC's next 45-minute sync cycle to automatically re-publish `ecrm` inventory onto the storefront with zero code deploy!

---

## 6. Verification Checklist for `rahimia-mcp` Go-Live

| Gate | Concrete Pass Criterion |
| :--- | :--- |
| **Security & Zero-Secret Hygiene** | Unit test asserts `LoginVerify.aspx` URL, username, password, and `.ASPXAUTH` cookie never appear in thrown `Error.message`, `RotatingRunnerLogger` output, or `cooldown.json`. |
| **PKT Timezone Accuracy** | Unit test asserts `/Date(1803495600000)/` -> `"2027-02-25"` regardless of host OS timezone (`TZ=UTC`, `TZ=America/Los_Angeles`, `TZ=Asia/Karachi`). |
| **Data-Quality Quarantines** | Unit tests assert `UP-101570` (`48d` vs `20N`) is quarantined, `UP-101365` (`Sharing: 0`) produces `trueNetPkr.sharing = null` with `quad = 349999`, `DepartureFligntNo` typo is handled, and `299/305` blank baggage rows emit `null` (not fabricated weights). |
| **5-Vendor Masking & `T-061`** | Playwright/Vitest test confirms `staff` sessions and public SEO routes never expose `"RHM-"`, `"rahimia-"`, or `"Rahimia Group"`, and `npm run cdd:check` passes all 9 gates including extended Gate 3 vendor MCP parity. |
| **`E-111` Cutover & Failover** | Vitest PG test against `.env.audit` proves TFC `ecrm` rows auto-stage when `rahimia_mcp.isActive = true` and auto-publish as failover when `rahimia_mcp.isActive = false`. |
