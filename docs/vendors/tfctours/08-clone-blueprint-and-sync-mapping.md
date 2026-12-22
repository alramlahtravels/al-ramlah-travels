# 08 — Clean-Room Clone Blueprint & Honest Gap Audit vs `tfctours-mcp` & `web/`

> **Part A** specifies how to architect a clean-room production replica of TFC Tours (fixing every security, performance, and data-modeling flaw discovered across Modules 01–09).  
> **Part B** delivers an exhaustive Pass-1 + Pass-2 forensic gap audit comparing verified live TFC behavior against `C:\dev\tfctours-mcp` and `c:\dev\al-ramlah-travels\web\`.

---

## Part A: Clean-Room Clone Blueprint ("How to Build an Exact — Better — Replica")

### 1. Target Architecture
- **Unified Next.js 16 Monorepo (Replacing TFC's Fragmented 5-Portal Sprawl)**: Route-split App Router surfaces (`(public)` B2C with `llms.txt` & Turnstile, `(b2b)` Agency Desk, and `(admin)` Back-Office) sharing one PostgreSQL 16 + Drizzle ORM schema and bookmarkable URLs (`/packages/[slug]`, `/groups/[source]/[id]/book`) instead of fragile `location.state` and 3.41 MB + 4.37 MB monolithic Vite bundles.
- **Auth & Security Hardening (Fixing All 13 Module-03 Vulnerabilities)**:
  - HttpOnly, `Secure`, `SameSite=Lax` session cookies with live DB revocation (`isActive`) — eliminating `localStorage.frontend_token` / `admin_token` XSS theft.
  - One-way Argon2id/scrypt password hashing for all `Agency`, `SubAgent`, and `Admin` users — **eliminating `plainPassword` storage and `?password=...&auto=true` GET URL impersonation** (use short-lived signed POST impersonation tokens with append-only audit logs instead).
  - Strict role-based DTO projections stripping `buyingPrice`, `buyingRoe`, `buyingRate`, `adultVisaCost`, `Private` blocks, `audit.request_ip`, Mongoose stack traces, and live airline `pnr` locators from public and unbooked B2B responses.
  - Strict RBAC gate on ERP chart-of-accounts endpoints (`requireSuperAdmin()` — never exposing 718 GL accounts to agencies!).
  - Full Vercel-grade security headers (`HSTS preload`, nonce `CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`) across **all** subdomains, not just `www`.

### 2. Core Subsystem Design
1. **Single Server-Side Pricing & Visibility Engine (Eliminating Client/Server Drift & `-1,000 PKR` Public Inversion)**:
   - Consolidate TFC's split server-side `PricingRule` (`provider + sector + group`), Umrah `supplier-margin`/`package-margin`, and client-side 4-tier waterfall into **one deterministic server-side margin resolver** so unauthenticated public pages, authenticated B2B boards, checkout, and PDF quotations can never diverge or invert B2C vs B2B pricing.
2. **Composite-ID Upstream Aggregator (`UnifiedGroupAdapter` + `UmrahPackageAdapter`)**:
   - Store normalized upstream packages (`upsky`, `ecrm`, `travel-network`) and group tickets (`mct`, `upsky`, `al-haider`, `amaar-shoaib`, `skypass`, `al-saboor`) with canonical string/UUID primary keys so `:id` detail routes never crash with `ObjectId` `CastError`, and reject corrupted upstream rows (`arv_date < dept_date`, `latitude: 5`) at ingestion time.
3. **Per-Provider Dynamic Hold Slabs & Atomic Seat Locks**:
   - PostgreSQL `SELECT ... FOR UPDATE` seat holds (`Adults + Children`, `Infants = 0` seats) with `expiresAt` computed from per-provider time-of-day `booking_hold_time_slabs` and released automatically by a scheduled reaper.
4. **IATI GDS Proxy + Double-Entry ERP Voucher Ledger**:
   - Server-side IATI search/detail/fare/option proxy (`strip audit.request_ip`) with Admin `ISSUE`/`CANCEL` approval queue and atomic double-entry voucher posting (`Agency Receivable DR` / `Supplier Payable CR` / `Ticket Margin Income CR`) backed by precheck validation.

---

## Part B: Honest Forensic Gap Audit — Live TFC Reality (Pass 1 + Pass 2) vs `C:\dev\tfctours-mcp` & `web/`

Comparing our verified Pass-1 + Pass-2 live TFC captures against `C:\dev\tfctours-mcp` (`src/site/packages.ts`, `tickets.ts`, `calculators.ts`, `domain/pricing.ts`, `formatters/alramlah-studio.ts`) and `web/` (`lib/domain/vendor-sync.ts`, `app/actions/vendor-sync.ts`, `lib/vendor-sync-runner/*`) identifies **14 concrete gaps, traps, and bugs**:

| # | Severity | System & File | What Code Assumes / Risk | Verified Live TFC Reality (Pass 1 + Pass 2) | Concrete Impact |
| :-: | :---: | :--- | :--- | :--- | :--- |
| **1** | **P0** | `tfctours-mcp` `packages.ts:369` | `visaIncluded: Boolean(raw.visa)` | **ALL 305 `ecrm` packages (50.5% of live catalog!) send `visa: null`**, while TFC's `DetailPage` (`IncludesCard`) hardcodes `["Visa", "Tickets", "Hotel", "Transport"]`. | **305 of 604 synced TFC packages are wrongly published as `includesVisa: false`!** |
| **2** | **P0** | `tfctours-mcp` `alramlah-studio.ts:729` | `includesTransport = Boolean(pkg.transportRoute?.trim())` | **262/299 `upsky` packages** have `transports: []` with **`visa.withTransport: true`**, AND **305/305 `ecrm` packages** have `transports: []` (bundled upstream). | **567 of 604 synced TFC packages (93.9%!) are wrongly marked `includesTransport: false`!** |
| **3** | **P1** | `tfctours-mcp` `alramlah-studio.ts:515` | `parseMealBoolean` matches `/^(yes\|true\|included\|1)$/i` | **ALL 299 `upsky` packages (598 legs)** send exact string `"Meal Included"`. | `parseMealBoolean("Meal Included")` returns **`null`** on 100% of UpSky-sourced TFC packages! |
| **4** | **P1** | `tfctours-mcp` `packages.ts:247` | Parses hotel distance ONLY from `h.location?.distance` | **ALL 305 `ecrm` packages** send `location.distance: ""` while embedding distance in `h.name`, e.g. `(1000 METER)`. | **305 of 604 packages lose `distanceMeters` (`null`)**! |
| **5** | **P1** | `tfctours-mcp` `tickets.ts:730` | Checks `margin.type === "percentage"` | TFC frontend checks **`sectorMargin.type === "percent"`** (lowercase `"percent"`, NOT `"percentage"`!). | Percentage sector margins would be misapplied as flat PKR amounts. |
| **6** | **P1** | `tfctours-mcp` `tickets.ts:409-415` & `686` | Skips `applyPortalMargin` on `isOwnGroup`; ignores `user.groupMargin*`, `individualMargin`, and `/bookings/getBookedSeats`. | TFC applies Tier 4 `/sector/getMargin` to `isOwnGroup` when Tiers 1–3 are unset, and subtracts `bookedSeats` / `myBookedSeats`. | Potential price & seat-count drift on native/booked groups. |
| **7** | **P1** | `tfctours-mcp` `pricing.ts:275-279` | Flags `distanceMeters >= 1200` as shuttle regardless of hotel name. | Live TFC has **shuttle hotels at `1000m`** (`Kiswah Tower Hotel (shuttle service)`) and **non-shuttle hotels at `1200m`** (`ANWAR AL RAYAN (1200 M)`). | Misclassifies 1200m walking hotels as shuttle properties. |
| **8** | **P1** | `web/` `vendor-sync.ts` (`E-111`) | Stages TFC rows ONLY when `upstreamSource === "upsky"`. | **Live TFC is 100% upstream resale**: **299 `upsky` packages** (`upsky.pk`) + **305 `ecrm` packages** (`ecrm_package_oid` / `ecrm_group_oid` XPO GUIDs, `SV: 224 + 9P: 81`, `LHE: 260 + ISB: 35 + MUX: 6 + KHI: 4`, `*999` prices — **100% identical 305-row feed to Rahimia Group `rahimiagroup.pk` / `rahimia_mcp` (`RHM`)!**) + **357 non-UpSky tickets** (`mct`: 287, `al-haider`: 40, `amaar-shoaib`: 30). | **Major Cross-Vendor Discovery**: When both `upsky_mcp` (299) and `rahimia_mcp` / Rahimia (`RHM`, 305) are active, **100% of TFC's 604 Umrah packages are resold copies** — `E-111` must stage `upstreamSource === "ecrm"` alongside `"upsky"`! |
| **9** | **P1** *(Pass-2 New)* | `tfctours-mcp` `packages.ts` (`GET /api/umrahpackages/:id`) | Any tool/caller invoking `GET /api/umrahpackages/:id` on `ecrm_*` or `upsky_*` IDs | **Verified Live HTTP `500 CastError` (`umrahPackagemodel`)** on 100% of `ecrm_*` and `upsky_*` IDs! Furthermore, every `500` call is permanently recorded in TFC's `/api/activity-logs` (`statusCode: 500`, `outcome: "failure"`). | `tfctours-mcp` MUST resolve `ecrm_*` / `upsky_*` single-package lookups by filtering the cached `GET /api/umrahpackages/` list in memory and **NEVER** call `/api/umrahpackages/:id` unless `:id` matches `/^[0-9a-f]{24}$/i`! |
| **10** | **P1** *(Pass-2 New)* | `tfctours-mcp` `tickets.ts` (Auth vs Public Stream) | Temptation to use unauthenticated `GET /api/sector/public/groups?stream=true` to avoid login | Verified live: `public/groups` **silently omits all 47 `upsky` group tickets (`upsky: 0`, returning 357 vs 404 rows)** AND omits the `+PKR 1,000` `/api/sector/getMargin` B2B purchase surcharge! | Syncing from `public/groups` would miss 100% of UpSky seats and understate TFC's actual B2B billing price by PKR 1,000/seat. Always use authenticated `getUnifiedGroups` + `/api/sector/getMargin`. |
| **11** | **P2** *(Pass-2 New)* | `web/` Cross-Vendor Arbitrage (`PricingRule` & `supplier-margin`) | Assumes TFC resells UpSky/eCRM at raw upstream price | Admin `/api-groups` (`/api/pricing-rules`) and `/manage-package` (`/api/umrahpackages/supplier-margin` & `/package-margin`) allow TFC to add arbitrary server-side PKR markups on top of UpSky/eCRM/MCT before `getUnifiedGroups` and `/umrahpackages/` respond. | When both direct vendor MCP (`upsky_mcp` / `rahimia`) and `tfc_mcp` return the same flight/package, direct upstream is guaranteed equal or cheaper than TFC's resold copy — validating `E-111` direct-vendor preference! |
| **12** | **P2** | `tfctours-mcp` `packages.ts:356` | Reads airline only from `flights[0].airline` | 4 live `upsky` packages have blank `flights[0].airline`; `ecrm` populates top-level `airlineName` & `airlineCode`. | Fall back to `raw.airlineName || raw.groupTicket?.airline || raw.airlineCode`. |
| **13** | **P2** | `tfctours-mcp` `calculators.ts` + `web/` `vendor_catalog_rates` | Syncs TFC hotels/visas/transports into `vendor_catalog_rates` where public builder never reads them | Live TFC exposes 24 Haramain hotels, 2 Basma Emaar visas, and 62 transport/Ziyarat routes (plus leaked wholesale `buying*` benchmarks). | Wire `vendor_catalog_rates` into Admin / Custom Journey Builder rate benchmarking (continuing to use `selling*` as Al Ramlah's B2B buy cost and stripping leaked TFC `buying*` fields). |
| **14** | **P2** | `tfctours-mcp` `pricing.ts:133` vs `web/` `vendor-sync.ts` | Infant markup formula mismatch (`max(2500, markupPkr)` vs `max(2500, round(v*0.25))`) | Dormant today (`infant === 0` on 604/604 packages & 404/404 unified tickets), active if native blocks go `Public`. | Align `tfctours-mcp` infant markup with `web/`. |

---

## Prioritized Remediation Checklist (For Future Implementation Slice)

1. **Guard `GET /api/umrahpackages/:id` in `tfctours-mcp`**: Only call `/api/umrahpackages/:id` when `/^[0-9a-f]{24}$/i.test(id)`; for `ecrm_*` and `upsky_*`, look up from the cached `GET /api/umrahpackages/` snapshot so zero `500 CastError` entries ever hit TFC's `/api/activity-logs`.
2. **Fix `tfctours-mcp` Inclusions, Meals & `ecrm` Distance (`packages.ts` & `alramlah-studio.ts`)**:
   - `includesVisa: true` for all TFC `with_flight` Umrah packages (covering `ecrm` where `raw.visa === null`).
   - `includesTransport: Boolean(pkg.transportRoute?.trim() || raw.visa?.withTransport || raw.packageSource === "ecrm")`.
   - Expand `parseMealBoolean` to match `"Meal Included"` and fall back to regex distance extraction from `hotels[].name` when `location.distance` is `""`.
3. **Fix Sector Margin `"percent"` Check & Corrupted Date Guard (`tickets.ts`)**:
   - Match `/^percent/i` instead of `=== "percentage"`, keep authenticated `getUnifiedGroups` + `/sector/getMargin`, and quarantine upstream rows where `arv_date < dept_date` (2 live UpSky rows).
4. **Extend `E-111` Overlap Awareness to `ecrm` (`ecrm_package_oid` / `ecrm_group_oid`)**:
   - Match TFC `ecrm` UUIDs against direct eCRM/Rahimia feeds in `web/` Studio so resold TFC copies never duplicate direct consolidator inventory.
