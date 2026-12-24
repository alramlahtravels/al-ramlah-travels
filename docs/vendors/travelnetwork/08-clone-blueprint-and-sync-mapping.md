# 08 — Clean-Room Clone Blueprint, Tier-1 Direct Sync Architecture & Integration Gap Audit (`travelnetwork.pk`)

> **Part A** specifies a clean-room, production-hardened **Next.js 16 + PostgreSQL 16 (Drizzle ORM)** replica of Travel Network & Tours' B2B Group Tickets & Umrah Packages portal (`https://travelnetwork.pk`, Laravel + Vue 2 SPA by Upheld Solutions / Muhammad Arslan Khalid, Cloudflare proxy, Catalyst ERP) — fixing every security, schema, ERP-coupling, and data-integrity defect verified during our `2026-12-24` read-only audit (`46` serialized requests: `42` on `travelnetwork.pk` over `17.56 min` at `minGapSec = 15.66s`, `median = 19.42s`, `avg = 2.39 req/min`, peak `4/60s`, `9.95 MB` captured, `0` errors/retries/WAF blocks + `4` Phase C sanity requests on sister `travelsnetwork.pk` confirming it unchanged; `0` live SAER requests; `0` secrets/cookies/PNRs/IBANs/PII stored).  
> **Part B** delivers the **Tier-1 Direct Originator #1 Sync Blueprint (`travelnetwork_mcp` / `:8795`)** — proving why `travelnetwork.pk` is now the **SINGLE HIGHEST-ROI DIRECT REPLACEMENT** in Al Ramlah's entire 9-vendor ecosystem: **zero 2FA**, replaces **SAER's #1 largest upstream portal (`portal_6a64a79de34569f29b78f454`: `254` tickets = `36.9%` of SAER's ticket feed & `141` Umrah board flights = `34.9%` of SAER's board!)** with **ONLY 2 GET requests** per 45-minute cycle, saves **`3,000 PKR` on every Umrah group ticket** and **`2,000 PKR` on every KSA/UAE group ticket** vs SAER's `0`-commission pass-through, AND unlocks **`443` direct Umrah package variants (`69` departure groups incl. `17` package-exclusive groups / `352` seats)** carrying triple-verified **`30,000 PKR` commission** (`commission: 30000` on `443/443` rows + `app.js` formula + promo banner).  
> **Part C** maps `travelnetwork_mcp` cleanly onto `VENDOR_REGISTRY`, Drizzle `suppliers` (highlighting the **required schema extension for separate Umrah-vs-Other group ticket commission deductions**), `E-111` SAER `portal_6a64a79de34569f29b78f454` deduplication, per-row quarantine rules, and **`12` numbered integration/security caveats (`TN2-GAP-01`–`TN2-GAP-12`)**.

---

## Part A: Clean-Room Clone Blueprint ("How to Build a Hardened Next.js 16 + PostgreSQL 16 Replica")

### 1. Target Unified Architecture (Replacing Laravel/Vue 2 Monolith + Tightly Coupled Catalyst ERP)

`travelnetwork.pk` runs a **Laravel + Vue 2 SPA** (`55` components compiled into `bundles/app.js` `3.15 MB`, Blade shells, jQuery, Bootstrap 4, Select2, Flatpickr, SweetAlert2, ApexCharts; Spatie `laravel-permission` `Agent` role with `6` permissions) behind Cloudflare (`HTTP/3`, Brotli, Rocket Loader), tightly wired to **Catalyst ERP** (`catalyst_customer_id`, `catalyst_supplier_id`, `catalyst_account_id`, `/admin/catalyst/ledger/report`). Its authenticated sidebar explicitly links **`System Ticketing [NEW]` -> `https://travelsnetwork.pk`** (the sister 6-provider live GDS/NDC portal audited in [`../travelsnetwork/README.md`](../travelsnetwork/README.md)), establishing a clean commercial split: `travelnetwork.pk` owns fixed-departure **Group Tickets (`233`) + Complete Umrah Packages (`443`)**, while `travelsnetwork.pk` owns dynamic **Live GDS/NDC Ticketing (`0` Group Tickets)**.

Forensic capture revealed six structural defects that a clean-room **Next.js 16 (App Router) + PostgreSQL 16 (Drizzle ORM) + Trigger.dev v4** replica must remediate at the architecture layer:
1. **Insecure Cookies & Missing Security Headers**: Both `travel_network_tours_session` and `XSRF-TOKEN` (`Max-Age=7200`) omit the `Secure` attribute over HTTPS, and responses return `0/6` core HTTP security headers (missing `HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`).
2. **Wholesale Cost & Live Airline PNR Leaks in Agent JSON**: `GET /admin/booking/groups?type=0&sectors=true` serializes raw airline **`pnr`** on **`233 / 233` (`100%`)** ticket records and wholesale **`purchase_price`** on **`74 / 233` (`31.8%`)** ticket records (exposing gross margins from `-11,875 PKR` to `+27,000 PKR`, median `+6,000 PKR`) directly to unprivileged `Agent` browsers!
3. **Unvalidated `10×` CWB Entry Typos & Dirty Catalog Strings**: All `8` Umrah packages on `groupId 10919` (`pkgId 1688–1693, 1716, 1996`) serve `child_without_bed_rate = "2050000.00"` (`10×` typo vs normal `200,000–250,000 PKR`), every hotel string embeds `"OR SIMILER"`, and ticket sectors contain inconsistent casing/punctuation (`"PESHAWAR-DUBAI."`, `"peshawar-dubai"`, `"ksa"`).
4. **Polluted Bank Directory**: `/admin/bank_details` exposes `2` inactive dummy `"XYZ"` rows (`id: 6, 7`, `bankId: 0`, `status: 20`) and maps `"CASH IN HAND"` (`id: 8`) under `Al Baraka Bank (Pakistan) Limited (ABPL)` (`bankId: 19`).
5. **Tight Synchronous Catalyst ERP Coupling**: Core user, supplier, airline bucket, and ledger models embed external 18-digit `catalyst_*_id` keys directly in portal rows, coupling B2B portal stability to ERP schema/availability.
6. **Dormant Official Partner API Surface**: `App\Models\User` ships `api_access: false`, `umrah_api_access: false`, `callback_url: null` while public docs (`travel-network.docs.buildwithfern.com`) sit unclaimed at `404` (*dangling subdomain takeover*).

```mermaid
flowchart TD
    UI["Next.js 16 B2B Agent Portal\n(Group Tickets · Umrah Packages · IBFT Deposit · Ledger)\nGrade-A CSP/HSTS · HttpOnly; Secure; SameSite=Lax"] --> AUTH["Better Auth + RBAC\n(Agent / Staff / SuperAdmin)\nStrict DTO Field Projection (Zero PNR / Zero Purchase Price!)"]

    AUTH --> GT["GET /api/b2b/group-tickets\n(Normalized IATA Sectors · Tiered Seat Slabs · Safe Public DTO)"]
    AUTH --> UM["GET /api/b2b/umrah-packages\n(Server-Computed Gross & Net · CWB Bounds Check <= 500k)"]
    AUTH --> BK["POST /api/b2b/holds & Bookings\n(SELECT ... FOR UPDATE Slab Rollover\n45m / 180m / 360m Auto-Cancel SLA)"]
    AUTH --> PAPI["Versioned Partner API (/api/partner/v1/*)\n(Scoped API Keys · Per-Tenant Rate Limits · Signed Webhooks)"]

    GT & UM & BK & PAPI --> PG[("PostgreSQL 16 (Drizzle ORM)\nflight_groups · group_price_slabs · umrah_packages\ncanonical_hotels · bookings · bank_accounts (status=active)\npayment_requests · wallet_ledger · erp_outbox")]

    PG -->|"Durable Sweeper (Trigger.dev)"| EXP["Hold Expiry & Slab Rollover Worker\n(Auto-cancel unpaid holds at 45m/180m/360m\nRestore seats atomically)"]
    PG -->|"Async Outbox Pattern"| ERP["Catalyst ERP Sync Adapter\n(Decoupled Idempotent Journal Export\nZero Runtime Blocking on ERP Outages)"]
```

### 2. Core Subsystem Design & Defect Remediation

1. **Strict Agent DTO Projection (Fixing `233/233` `pnr` & `74/233` `purchase_price` Leaks)**:
   - Store airline PNRs, supplier purchase invoices, and internal profit margins in a privileged `group_allotment_secrets` table (or strictly projected internal columns) **never** serialized into `/api/b2b/*` agent search endpoints. Only release a booking's PNR inside `/api/b2b/bookings/:id/voucher` **after** payment verification and `status === "issued"` (`CONST-DOM-09` parity).
   - Enforce Drizzle `CHECK` constraints and Zod bounds on package authoring: `child_without_bed_pkr <= 500_000` (and `<= sharing_adult_pkr`), preventing `10×` typos like `groupId 10919`'s `"2050000.00"` from ever publishing live.
2. **Tiered Seat-Slab Pricing & Independent Package-vs-Ticket Seat Pools (`price_details` + `17` Exclusive Groups)**:
   - Model each departure group cleanly with two explicit seat pools (`ticket_seat_pool` + `package_seat_pool`) and ordered `group_price_slabs (sr_no 1..3, allocated_pax, sold_pax, selling_pkr)`.
   - Perform seat allocation and slab rollover (`sold_pax == allocated_pax -> advance active_slab_id`) inside a single PostgreSQL `SELECT ... FOR UPDATE` transaction, eliminating race conditions and keeping standalone ticket pricing cleanly aligned with Umrah bundle ticket pricing.
   - Enforce tiered auto-cancel holds server-side matching Travel Network's exact SLA defaults (`0–48h before departure -> 45 min`, `49–120h -> 180 min`, `121+h -> 360 min`) via a durable Trigger.dev expiry job.
3. **Decoupled Catalyst ERP Outbox & Clean Corporate Bank Master**:
   - Replace inline `catalyst_supplier_id` / `catalyst_customer_id` coupling with an asynchronous `erp_journal_outbox` table (`idempotency_key`, `payload_json`, `synced_at`, `attempts`) so B2B bookings, IBFT deposit approvals, and ledger reads never stall if Catalyst ERP is slow or offline.
   - Filter `bank_accounts` strictly on `is_active = true AND bank_id > 0` (eliminating dummy `"XYZ"` rows `id 6, 7`), separate `"CASH IN HAND"` into an explicit `settlement_channel = "cash_counter"` type instead of hanging it under `Al Baraka Bank`, and normalize hotel masters (`or_similar: boolean` column instead of `"OR SIMILER"` suffixes) and IATA sector enums (eliminating `"PESHAWAR-DUBAI."`, `"peshawar-dubai"`, and `"ksa"`).
4. **Hardened Auth, Headers & Partner API (`api_access` / `umrah_api_access`)**:
   - Ship `HttpOnly; Secure; SameSite=Lax` cookies, Grade-A HTTP security headers (`HSTS`, nonce `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`), and either publish real authenticated OpenAPI docs on an owned subdomain or reclaim/remove the dangling `404` `travel-network.docs.buildwithfern.com` link.

---

## Part B: Tier-1 Direct Originator #1 Sync Blueprint (`travelnetwork_mcp` / `:8795`)

### 1. Commercial ROI Verdict: SINGLE HIGHEST-ROI Direct Replacement Across All 9 Audited Ecosystems

Offline cross-matching (`meta/cross-match-proof.json`, zero live requests to `saer.pk`) establishes **100% mathematical proof** that `https://travelnetwork.pk` IS **SAER.PK's #1 largest upstream portal (`portal_6a64a79de34569f29b78f454`)** — making `travelnetwork_mcp` (`:8795`) the **highest-ROI direct integration in the entire Al Ramlah Travels ecosystem**:

| Strategic ROI Axis | Verified Live Ground Truth (`2026-12-24`) | Direct Impact on Al Ramlah Travels (`web/`) |
| :--- | :--- | :--- |
| **Replaces SAER's #1 Largest Portal (`36.9%` of SAER Tickets / `34.9%` of SAER Umrah Board)** | **`221 / 254` (`87.01%`)** overall (**`221 / 249 = 88.76%`** departing `>= 2026-12-24`) exact `tour_id === group.id` matches (**`214 / 221 = 96.83%`** exact `group_price_detail_id`!); **`6 / 6`** `"PESHAWAR-DUBAI."` (`12485–12490`) & **`1 / 1`** lowercase `"ksa"` (`12133`) exact matches; **`130 / 141` (`92.20%`, `92.86%` future)** SAER Umrah board matches; **`0 / 435`** & **`0 / 263`** on all other SAER portals! Reverse coverage `219 / 233` (`93.99%`; all `14/14` unmatched edited post-Dec 22). | Cuts SAER out of the middle on **`254 / 689` (`36.9%`)** of SAER's ticket feed & **`141 / 404` (`34.9%`)** of SAER's Umrah flight board — auto-staging all SAER `portal_6a64a79de34569f29b78f454` rows under `E-111` (`resoldUpstreamAliases`) the moment `travelnetwork_mcp` activates! Combined with `skypass_mcp` (`210` tkt / `84` board) & `upsky_mcp` (`65` tkt / `65` board), **`529 / 689` (`76.8%`) of SAER's ticket feed and `290 / 404` (`71.8%`) of SAER's Umrah board** are now direct-replaceable! |
| **Immediate Hard Cash Savings Per Ticket (`3,000` / `2,000 PKR`)** | `SAER adult_selling - travelnetwork.pk gross price` median = **`0 PKR`** (`115/221` exact `0 PKR`; **`69/86` untouched pre-cutoff rows exact `0 PKR`**). SAER mirrors Travel Network's **gross** portal price at `0` markup and pays Al Ramlah **`0 PKR` group ticket commission** — whereas Travel Network direct pays **`3,000 PKR` on every Umrah group ticket** (`131` live) and **`2,000 PKR` on every KSA/UAE group ticket** (`102` live)! | Every single Umrah ticket booked direct instead of via SAER adds **`+3,000 PKR` pure bottom-line net margin** (`+2,000 PKR` on every KSA/UAE ticket) with identical flights, seats, and baggage — across `233` live tickets (`3,065` avail / `4,554` total seats, `10` carriers incl. `SV 86`, `PK 73`, `RX 13`, `F3 13`, `PF 13`, `XY 11`, `FZ 8`, `OV 7`, `9P 6`, `G9 3` across `22` sectors)! |
| **Unlocks `443` Direct Umrah Packages (`30,000 PKR` Triple-Verified Commission + `17` Exclusive Groups!)** | `GET /admin/booking/groups?type=UMRAH_PACKAGE&sectors=true` returns **`69` departure groups (`52` shared + `17` package-exclusive groups holding `352` seats where `available_no_of_pax === 0`!)** yielding **`443` package variants** (`1,114` total package seats; `SV 28`, `PK 28`, `FZ 9`, `XY 4`; `4` sectors; `8` Makkah + `7` Madinah hotels; `6M+8Md` to `13M+8Md`). Triple-verified `30,000 PKR` gross-to-net commission (`commission: 30000` on `443/443`, `ROE: 76`, `visa_rate: 550 SAR`, `app.js` formula, `promo-umrah-discount.jpeg` `"DISCOUNT PKR 30,000"`). | Unlocks true-net Sharing Umrah packages down to **`233,280–339,168 PKR`** (`263,280–369,168` gross minus `30,000` commission!), including `17` departure groups (`352` seats) completely invisible on the ticket feed and `47` FlyDubai Madinah-arrival (`MAD->MAK->MAD`) packages! |
| **Ultra-Light 2-GET Sync Footprint + ZERO 2FA** | Standard Laravel `/login` (`_token` + `travel_network_tours_session`, **ZERO 2FA / ZERO CAPTCHA!**). Entire catalog — **all `233` tickets (with exact live `available_no_of_pax`!) + all `69` groups / `443` Umrah packages** — transfers in **ONLY 2 JSON GET REQUESTS** (`463 KB` + `1.09 MB` raw; ~`180 KB` Brotli)! | Even lighter and cleaner than `skypass_mcp` (`2` JSON GETs vs `~18–20` HTML scrapes + detail pages!) and zero TOTP friction unlike `kpt_mcp` — steady-state load is **`~2.7 req/hr`** (`<= 3 req/hr`)! |
| **Official Partner API Path (`api_access` / `umrah_api_access`)** | `App\Models\User` exposes `api_access: false`, `umrah_api_access: false`, `callback_url: null` (the exact flags explaining how SAER receives `group.id` & `group_price_detail_id` natively). | **Dual-Track Strategy**: Request official partner API enablement (`api_access` + `umrah_api_access`) from Travel Network Faisalabad desk (`041-2627101/2`) for long-term SLA/webhook stability, while our ultra-polite **2-GET Laravel session MCP (`travelnetwork_mcp` `:8795`)** works immediately on Day 1! |

---

### 2. Anti-Burst Drip Architecture (`C:\dev\travelnetwork-mcp` / `:8795`)

Enforcing `CONST-SYNC-02` / `CONST-SYNC-03` (`concurrency = 1`, `15–20s` human jitter, `0` retries + 60-min `cooldown.json` on any `403`/`429`/`5xx`/Cloudflare challenge, matching our `0`-block `42`-request audit at `minGapSec = 15.66s`, peak `4/60s`):

| Sync Phase | Cadence (`09:00–23:00 PKT`) | Exact HTTP Requests (`Accept-Encoding: br, gzip`) | Payload & Safety Notes |
| :--- | :--- | :--- | :--- |
| **Auth Bootstrap** | Only on `401` / `302 -> /login` (`<= 1/day`) | `GET /login` (parse `_token` + `XSRF-TOKEN`) -> `POST /login` -> verify `302 -> /admin/new/booking` | Pin cookies strictly to `https://travelnetwork.pk` in `0600` local session file despite upstream missing `Secure` flag (`TN2-GAP-10`). **0 retries** on auth/WAF failure! |
| **Phase 1A — All Group Tickets** | Every `45 min` (`1` GET) | `GET /admin/booking/groups?type=0&sectors=true` (`463 KB` raw JSON) | Returns **all `233` tickets** (`UMRAH: 131`, `KSA: 67`, `ksa: 1`, `UAE: 34`) with exact `available_no_of_pax`, `group_price_detail_id`, `price_details`, `details[]` (legs, baggage, times), `meal` — **zero detail-page drill-down needed!** Strip `pnr` & `purchase_price` immediately in parser memory (`TN2-GAP-01`)! |
| **Phase 1B — All Umrah Packages** | Every `45 min` (`1` GET, after `15–20s` jitter) | `GET /admin/booking/groups?type=UMRAH_PACKAGE&sectors=true` (`1.09 MB` raw JSON) | Returns **all `69` departure groups (`52` shared + `17` exclusive) / `443` Umrah package variants** with `available_package_no_of_pax`, `pricing_details`, `commission` (`30000`), `rate_of_exchange` (`76`), `visa_rate` (`550`), `profit`, `makkah_stays`, `madina_stays`, `intercity_transfers`, `child_without_bed_rate`, `infant_ticket_fare`, `infant_package_fare`. |
| **Phase 2 — Reference Canary** | Every `24h` (TTL-gated, `2` GETs) | `GET /admin/bank_details` + `GET /admin/site_settings?type=contacts` | Verifies active corporate banks (`6` active, ignoring `2` `"XYZ"` rows) & desk contacts; never posts booking/payment mutations. |

- **Total Steady-State Footprint**: **Exactly `2` JSON GET requests every `45 minutes` (`~2.7 req/hr`)** — zero detail-page loops, zero HTML scraping, zero Cloudflare pressure, and ~`100×` lighter than SAER!

---

## Part C: Exact `VENDOR_REGISTRY`, Drizzle Schema, Per-Category Ticket Commission & Quarantine Mapping

### 1. Proposed `VENDOR_REGISTRY` Entry (`web/lib/domain/vendor-registry.ts` — Future `/architect` Implementation Spec)

```ts
{
  key: "travelnetwork",
  runnerKey: "travelnetwork",
  adapter: "travelnetwork_mcp",              // requires Drizzle enum migration on `vendor_adapter`
  slug: "travelnetwork",
  name: "Travel Network & Tours",
  shortLabel: "Travel Network MCP",
  codePrefix: "TVN",
  defaultPort: 8795,                         // :8788 UpSky, :8789 SAER, :8790 TFC, :8791 Jinnah, :8792 Rahimia, :8793 KPT, :8794 SkyPass, :8795 TravelNetwork
  mcpDirName: "travelnetwork-mcp",
  mcpHomeDirName: ".travelnetwork-mcp",
  tokenHeader: "x-travelnetwork-token",
  healthName: "travelnetwork-mcp",
  exportMethod: "exportAlramlah",
  supplierTier: "direct",                    // Tier-1 Direct Originator replacing SAER's #1 portal!
  priorityRank: 12,                          // Direct rank 12 (between UpSky 10 and Rahimia 15; ahead of SAER Consolidator 35 & TFC Reseller 50!)
  defaultPriceBasis: "commission_gross",
  supportsCommissionDeduction: true,
  defaultCommissionDeductionPkr: 30_000,     // Umrah Packages (`commission: 30000` on 443/443 rows + promo banner)
  // REQUIRED SCHEMA EXTENSION (see Section C.2 below):
  defaultTicketUmrahCommissionDeductionPkr: 3_000,  // Owner-verified `2026-12-24`: Umrah Group Tickets (`category === "umrah"`)
  defaultTicketOtherCommissionDeductionPkr: 2_000,  // Owner-verified `2026-12-24`: KSA / UAE / Other Group Tickets (`category !== "umrah"`)
  seatFulfillmentMode: "held_allotment",
  bankSettlementReady: true,
  holdPolicySummary:
    "Auto-cancel hold SLA: 0–48h before departure -> 45m; 49–120h -> 180m; 121+h -> 360m. IBFT via 5 Faisalabad banks (HBL/BAFL/MZB/FBL/UBL).",
  requiresPortal2fa: false,
  defaultAutoPublishPackages: true,
  defaultAutoPublishTickets: true,
  defaultSeedIsActive: false,                // Paused by default (`CONST-SYNC-01`) until operator enables
  defaultUmrahMarkupPkr: 20_000,
  defaultTicketMarkupPkr: 4_000,
  resoldStagingScopes: [],
  prefixTokens: ["tvn", "travelnetwork", "tn"],
  resoldUpstreamAliases: [
    "travelnetwork",
    "travel-network",
    "portal_6a64a79de34569f29b78f454",       // Triggers E-111 direct-beats-consolidator auto-staging on SAER's #1 portal (254 tkt / 141 board)!
  ],
}
```

- **Brand Scrubbing (`VENDOR_SCRUB_PATTERNS`)**: Add `travelnetwork: ["travel\\s*network(?:\\s*(?:&|and)\\s*tours?)?", "travels?network(?:\\.pk)?"]` so Travel Network brand strings and `tvn-*` / `portal_6a64a79de34569f29b78f454` identifiers are scrubbed from public DTOs and `staff` Studio views (`CONST-SEC-03`, `T-061`).
- **`E-111` SAER De-Duplication Rule**: Update `saer-mcp` to tag `portal_6a64a79de34569f29b78f454` with `upstreamSource: "travelnetwork"` (or preserve `"portal_6a64a79de34569f29b78f454"`, both mapped in `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` -> `"travelnetwork_mcp"`!). Because `saer` declares `resoldStagingScopes: ["group_ticket"]` (and `supplierTier: "consolidator"`, `priorityRank: 35`), activating `travelnetwork_mcp` (`priorityRank: 12`) automatically moves SAER's `254` mirrored gross-priced tickets into `staged` (`backup_standby`) while direct `travelnetwork_mcp` publishes at `3,000 PKR` / `2,000 PKR` lower true net! On Umrah packages, `compareVendorCandidatesForTier()` (`Spec 0066`) lets Travel Network direct (`priorityRank: 12`, `-30,000 PKR` net) cleanly beat SAER consolidator (`priorityRank: 35`) on overlapping flights while preserving SAER's 40-hotel KSA land variants on unique hotel pairs.

---

### 2. Required Drizzle Schema & Sync Engine Extensions (Separate Umrah-vs-Other Ticket Commission!)

Current `web/db/schema/suppliers.ts` defines only a **single** package-level column `commissionDeductionPkr` (`integer("commission_deduction_pkr").notNull().default(0)`), and `web/lib/domain/vendor-sync.ts` has two constraints that must be extended cleanly before onboarding `travelnetwork_mcp` (and aligning the `2026-12-24` commission matrix for Rahimia/KPT/Jinnah/TFC):

1. **Add Per-Category Group Ticket Commission Columns on `suppliers`** (`web/db/schema/suppliers.ts` + next Drizzle migration):
   - `ticketUmrahCommissionDeductionPkr`: `integer("ticket_umrah_commission_deduction_pkr").notNull().default(0)` (`3_000` for `travelnetwork_mcp`, `0` for all other vendors).
   - `ticketOtherCommissionDeductionPkr`: `integer("ticket_other_commission_deduction_pkr").notNull().default(0)` (`2_000` for `travelnetwork_mcp`, `0` for all other vendors).
   - Extend `chk_suppliers_markups_non_negative` to enforce `ticket_umrah_commission_deduction_pkr >= 0 AND ticket_other_commission_deduction_pkr >= 0`.
2. **Wire Ticket Commission Deduction into `ingestVendorSyncPayloadTx()` & Studio Recalculation**:
   - Currently `group_tickets` ingestion writes `payload.trueNetPkr.adult` directly with zero supplier commission delta tracking.
   - For `category === "umrah"`, resolve `configuredTicketCommission = supplier.ticketUmrahCommissionDeductionPkr`; for `category !== "umrah"` (`ksa_one_way | uae_one_way | gulf_other | uk_other`), resolve `supplier.ticketOtherCommissionDeductionPkr`; subtract `(configuredTicketCommission - appliedPortalTicketCommission)` from `netAdultPkr` (never from `null` child/infant) and stamp `portalMeta.ticketCommissionNormalizedPkr` for idempotent Studio recalculation.
3. **Generalize `isCommissionableUpstreamPackage()` (`web/lib/domain/vendor-sync.ts:477-481`)**:
   - Currently hardcoded to `upstreamSource?.trim().toLowerCase() === "commission"` (built solely for UpSky's `commission` vs `non_commission` split!).
   - Must become supplier-aware (`commissionScope: "upsky_commission_tab_only" | "all_complete_packages" | "none"`) so `travelnetwork_mcp` (`30,000 PKR`), `rahimia_mcp` (`25,000 PKR`), `kpt_mcp` (`25,000 PKR`), `jinnah_mcp` (`20,000 PKR`), and `tfc_mcp` (`15,000 PKR`) apply their package commission deduction cleanly across all `packageMode === "with_flight"` packages while UpSky remains strictly gated to `upstreamSource === "commission"`!

---

### 3. Exact Field-to-Drizzle & Quarantine Mapping (`web/db/schema/`)

| Travel Network Source Entity | Al Ramlah Drizzle Table | Exact Field, Commission & Quarantine Mapping |
| :--- | :--- | :--- |
| **Group Tickets**: `GET /admin/booking/groups?type=0&sectors=true` (`233` tickets, `3,065` avail / `4,554` total seats) | `vendor_sync_items` (`item_kind = "group_ticket"`) -> `group_tickets` | `vendorExternalRef = "tvn-tix-{group.id}"` (matches SAER `portal_6a64a79de34569f29b78f454_{tour_id}` 1:1!); `upstreamSource = "travelnetwork-direct"`; `upstreamRefs = { groupId: String(group.id), groupPriceDetailId: String(group.group_price_detail_id), airlineBucketId: String(bucket.id) }`; **NEVER serialize `group.pnr` or `group.purchase_price` into `payloadJson` or logs!**; normalize `type.toUpperCase()` (`"ksa"` `id 12133` -> `"KSA"`): `UMRAH -> "umrah"`, `KSA -> "ksa_one_way"`, `UAE -> "uae_one_way"`, `OMAN -> "gulf_other"`, `UK -> "uk_other"`; normalize sector (`.trim().replace(/\.+$/, "").toUpperCase()` fixing `"PESHAWAR-DUBAI."` & `"peshawar-dubai"`); `isRoundTrip = (type === "UMRAH" \|\| Boolean(group.arv_date))`; preserve multi-segment `details[]` (`18` 1-stop connecting tickets: `LHE-MCT-JED`, `PEW-MCT-JED`, `LYP-SHJ-DMM`, `LYP-DXB-MED-DXB-LYP` -> `isDirect: false`, `stops: 1`, `viaAirportCode`); `seatsAvailable = group.available_no_of_pax`; `mealIncluded = (group.meal === "Yes")`; **Commission Netting**: deduct `3,000 PKR` on `category === "umrah"` and `2,000 PKR` on `category !== "umrah"` (`trueNetAdult = grossPrice - ticketCommission`, stamping `pricingModel.commissionAppliedPkr` so `web/` does not double-subtract!). |
| **Umrah Packages**: `GET /admin/booking/groups?type=UMRAH_PACKAGE&sectors=true` (`69` departure groups [`52` shared + `17` exclusive], `443` variants, `1,114` pkg seats) | `vendor_sync_items` (`item_kind = "umrah_package"`) -> `group_packages` + `group_departures` | `vendorExternalRef = "tvn-umr-{group.id}"` (one `group_packages` flight row per departure group with all `umrah_packages[]` hotel variants in `hotelOptions[]`); `upstreamSource = "travelnetwork-umrah"`; `packageMode = "with_flight"`; **`seatsAvailable = group.available_package_no_of_pax`** (**CRITICAL**: do NOT read `available_no_of_pax`, which is `0` on all **`17` package-exclusive groups** [`10918–10926, 12556, 12640, 12645, 12768–12769, 12777, 12796–12797`, `352` seats]!); derive room nets from `pricing_details[tier].adult - apiCommissionPkr` (`30,000 PKR`, verified `443/443`, `233,280–339,168 PKR` true net Sharing — using exact unrounded API values, NOT UI `100 PKR` rounded display); **`netInfantPkr = infant_ticket_fare + infant_package_fare`** (`70,000–90,000 PKR`, zero commission deducted on infant); **CWB `10×` Typo Quarantine Guard**: if `Number(child_without_bed_rate) > 500_000` (catches all `8` rows on `groupId 10919`, `pkgId 1688–1693, 1716, 1996` `2,050,000 PKR`!) -> coerce `childWithoutBed: null` AND push structured warning into `quarantineWarnings` (or quarantine item cleanly so `2.05M PKR` can never publish!); preserve 3-leg stays (`396/443` `MAK->MAD->MAK` + `47/443` `FZ` `MAD->MAK->MAD`) in `stays[]`; `includesVisa = true` (`550 SAR`), `includesTransport = (transport_type === "sharing")`, `includesZiyarat = Boolean(ziarat)` (`false` on `443/443`); strip `/\s+OR\s+SIMIL[AE]R$/i` from hotel names while setting `orSimilar: true` (`100%` of `8` Makkah + `7` Madinah hotels). |

---

### 4. Numbered Integration, Security & Operational Caveats (`TN2-GAP-01`–`TN2-GAP-12`)

| ID | Severity | Domain | Observed Live Ground Truth (`2026-12-24`) | Required Mitigation for `travelnetwork-mcp` & `web/` |
| :-: | :---: | :--- | :--- | :--- |
| **`TN2-GAP-01`** | **P0** | Wholesale Cost & Live PNR Leak in Agent JSON | `GET /admin/booking/groups?type=0` leaks airline **`pnr`** on **`233/233`** tickets and wholesale **`purchase_price`** on **`74/233`** tickets (gross margin `-11,875` to `+27,000 PKR`, median `+6,000`). | **MANDATORY STRIP AT PARSER BOUNDARY**: `travelnetwork-mcp` MUST discard `pnr` and `purchase_price` before serialization, caching, or logging (`CONST-SEC-04`); never write either field to `vendor_sync_items.payloadJson` or `logs/vendor-sync.jsonl`. |
| **`TN2-GAP-02`** | **P0** | `10×` CWB Typo (`2,050,000 PKR` on `groupId 10919`) | All **`8` Umrah packages on `groupId 10919`** (`pkgId 1688–1693, 1716, 1996`) carry `child_without_bed_rate = "2050000.00"` (10× normal `200k–250k` range!). | Enforce strict anomaly guard (`cwbPkr > 500_000 \|\| cwbPkr > sharingGrossPkr`) in both `travelnetwork-mcp` and `web/lib/validations/vendor-sync.ts`: null out corrupt CWB (or quarantine the row) + emit `quarantineWarnings` so `PKR 2.05M` never reaches customers. |
| **`TN2-GAP-03`** | **P0** | Per-Category Ticket Commission Schema Gap in `web/` | Travel Network deducts **`30,000 PKR`** on Umrah packages, **`3,000 PKR`** on Umrah tickets, and **`2,000 PKR`** on KSA/UAE tickets — whereas `suppliers` currently has only a single package `commissionDeductionPkr` column and `isCommissionableUpstreamPackage()` is hardcoded to UpSky's `upstreamSource === "commission"`. | Land Drizzle migration adding `ticket_umrah_commission_deduction_pkr` & `ticket_other_commission_deduction_pkr` on `suppliers`, generalize `isCommissionableUpstreamPackage()` in `vendor-sync.ts`, and track `pricingModel.commissionAppliedPkr` on both packages and tickets so Studio never double-subtracts! |
| **`TN2-GAP-04`** | **P0** | SAER `portal_6a64a79de34569f29b78f454` Dual-Ingest Collision | Without `E-111` mapping, running `travelnetwork_mcp` alongside `saer_mcp` duplicates `221–254` tickets & `130–141` Umrah board flights (`36.9%` of SAER's feed), letting SAER's `0`-commission gross copy compete with Travel Network's `-3k`/`-2k` true-net direct copy! | Tag `portal_6a64a79de34569f29b78f454 -> "travelnetwork"` in `saer-mcp` and register `resoldUpstreamAliases: ["travelnetwork", "travel-network", "portal_6a64a79de34569f29b78f454"]` on `travelnetwork_mcp` (`priorityRank: 12` vs SAER `35`) for automatic `E-111` `backup_standby` staging. |
| **`TN2-GAP-05`** | **P1** | `17` Package-Exclusive Departure Groups (`352` Seats) | `17 / 69` Umrah departure groups (`10918–10926`, `12556`, `12640`, `12645`, `12768–12769`, `12777`, `12796–12797`) have `available_no_of_pax === 0` (absent from `type=0`) while holding `352` live `available_package_no_of_pax` seats! | Always read Umrah departure seats strictly from `available_package_no_of_pax` (never `available_no_of_pax`) and ingest `type=UMRAH_PACKAGE` independently of `type=0` so `17` exclusive groups never drop as sold-out and never emit `0`-seat ticket rows. |
| **`TN2-GAP-06`** | **P1** | Package-Embedded `ticket_price` vs Standalone `price` Delta (`52/52` Groups) | On all **`52/52`** shared groups, standalone `type=0` `price` differs from `type=UMRAH_PACKAGE` `ticket_price` by `2,000–5,000 PKR` (e.g., `groupId 12634`: `182,000` standalone vs `180,000` embedded; `12548`: `160,000` vs `155,000`). | Never cross-substitute `ticket_price` into `group_tickets` or standalone `price` into Umrah formulas; source `group_tickets` strictly from `type=0` (`price - 3k/2k`) and `group_packages` strictly from `type=UMRAH_PACKAGE` (`pricing_details[tier].adult - 30k`). |
| **`TN2-GAP-07`** | **P1** | Tiered `price_details` Slab Rollover (`group_price_detail_id`) | Groups hold up to `3` tiered seat slabs (`sr_no 1..3`); when a slab sells out, `group_price_detail_id` & `price` roll over automatically (`7/221` SAER matches rolled slabs in `49.5h`). | Include `group_price_detail_id` in canonical SHA-256 delta hash and `upstreamRefs` so slab price jumps trigger immediate delta pushes without churning `vendorExternalRef` (`tvn-tix-{group.id}`). |
| **`TN2-GAP-08`** | **P1** | `"OR SIMILER"` Hotel Suffixes, Sector Typos & Multi-Stop / 3-Leg Stays | All `8` Makkah + `7` Madinah hotels end in `"OR SIMILER"`; sectors include `"PESHAWAR-DUBAI."`, `"peshawar-dubai"`, `"ksa"`; `18` tickets are 1-stop connecting (`LHE/PEW-MCT-JED`, `LYP-SHJ-DMM`, `LYP-DXB-MED-DXB-LYP`); `47/443` `FZ` packages are `MAD->MAK->MAD` (`396/443` `MAK->MAD->MAK`). | Strip `/\s+OR\s+SIMIL[AE]R$/i` + set `orSimilar: true` before `hotel-canonical.ts` matching; normalize sector strings & uppercase `type`; preserve full multi-leg `segments[]`, `isDirect: false`, and arrival-first `stays[]` (`MAD->MAK->MAD` vs `MAK->MAD->MAK`). |
| **`TN2-GAP-09`** | **P1** | Commission / ROE / Visa / Profit Drift Canary | Currently `commission: 30000`, `rate_of_exchange: 76`, `visa_rate: 550` SAR across `443/443` rows (`profit: 0` on `442/443`, **`profit: 2000` on `pkgId 1650` / `groupId 12548`**). | Populate `discountCanary` (`expectedPackageDiscountPkr: 30000`, `observedRoePkrPerSar: 76`) on every `v2.1` export so any upstream change to `commission`, `ROE`, or `visa_rate` raises an immediate Studio alert (`failureKind: "discount_canary"`). |
| **`TN2-GAP-10`** | **P1** | Missing `Secure` Cookie Flag & Cloudflare Proxy Hygiene | `travel_network_tours_session` & `XSRF-TOKEN` (`Max-Age=7200`) omit the `Secure` attribute; `0/6` HTTP security headers; Cloudflare dynamic edge (`cf-ray`, Rocket Loader). | Pin `travelnetwork-mcp` cookie jar strictly to `https://travelnetwork.pk` (`0600` file), pace `15–20s` at `concurrency = 1`, send `Accept-Encoding: br, gzip`, and trigger `60m` `cooldown.json` with `0` retries on any `403`/`429`/`5xx`/Cloudflare challenge. |
| **`TN2-GAP-11`** | **P2** | Dummy `"XYZ"` Banks, `CASH IN HAND` & `FIT PROMO` Typo | `/admin/bank_details` returns `2` dummy `"XYZ"` rows (`status: 20`) and maps `"CASH IN HAND"` under `ABPL`; `promo-fit.jpeg` misprints `travelsnetwork.pk/agent/login` without the `s`. | Filter bank directory strictly on `status === 10 && bank_id > 0 && title !== "XYZ"`, rely on the `5` verified Faisalabad corporate banks (`HBL`, `BAFL`, `MZB`, `FBL`, `UBL`), and keep `travelnetwork.pk` strictly separated from `travelsnetwork.pk` (GDS/NDC). |
| **`TN2-GAP-12`** | **P2** | Auto-Cancel Hold SLA & Official Partner API Negotiation | Default hold auto-cancel slabs (`0–48h -> 45m`, `49–120h -> 180m`, `121+h -> 360m`); `App\Models\User` carries `api_access: false`, `umrah_api_access: false`. | Surface hold SLA in `/admin/desk` (`holdPolicySummary`), and ask Travel Network desk (`041-2627101/2`) to enable official `api_access` / `umrah_api_access` partner keys as a clean v2 transport upgrade once `travelnetwork_mcp` proves live savings. |

---

## Summary Integration Readiness Checklist (Next `/architect` Implementation Spec)

- **Recommended Onboarding Priority**: **#1 HIGHEST-ROI Direct Scheduled-Sync Integration (`travelnetwork_mcp`, port `:8795`, `supplierTier: "direct"`, `priorityRank: 12`, `commissionDeductionPkr: 30_000` Umrah / `3_000` Umrah ticket / `2_000` other ticket)** — zero 2FA, **2 JSON GETs per 45m tick**, directly replaces **SAER's #1 largest portal (`portal_6a64a79de34569f29b78f454`: `254` tickets / `141` Umrah board = `36.9%` of SAER's feed!)**, saves `3,000 PKR` / `2,000 PKR` per ticket vs SAER's `0`-commission pass-through, and unlocks `443` direct Umrah packages (`17` exclusive groups) with explicit `30,000 PKR` commission!
- **Cross-References**: See [`README.md`](README.md) (executive dossier), [`01-business-model-and-pricing.md`](01-business-model-and-pricing.md) (triple-source `30k` Umrah + `3k`/`2k` ticket commission proof & bypass math), [`03-auth-sessions-and-security.md`](03-auth-sessions-and-security.md) (cookies, headers, `pnr`/`purchase_price` leaks & `46`-request pacing proof), [`04-api-catalog/INDEX.md`](04-api-catalog/INDEX.md) (reconciled **`126` unique `METHOD + host + path` contracts**: `25` live + `101` static across `21 + 15 + 27 + 27 + 36`), [`06-inventory-catalog-and-inclusions.md`](06-inventory-catalog-and-inclusions.md) (`233`-ticket + `443`-package census), [`10-exhaustive-catalog-census-and-edge-cases.md`](10-exhaustive-catalog-census-and-edge-cases.md) (100% SAER `portal_6a64a79de34569f29b78f454` cross-match proof & edge cases), [`../travelsnetwork/README.md`](../travelsnetwork/README.md) (sister GDS/NDC portal confirmed unchanged on `2026-12-24`), [`../_cross-vendor-comparison.md`](../_cross-vendor-comparison.md) (9-vendor synthesis & `76.8%` SAER provenance milestone), and [`../_current-repo-sync-and-cdd-audit.md`](../_current-repo-sync-and-cdd-audit.md) (Commission Sync Engine Alignment Gap).
