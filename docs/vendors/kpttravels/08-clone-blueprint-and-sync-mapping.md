# 08 — Clean-Room Clone Blueprint, Sync Architecture & Integration Gap Audit (`b2b-kpttravels.com` + `kpttravels.com`)

> **Part A** specifies a clean-room, production-hardened **Next.js 16 + PostgreSQL 16 (Drizzle ORM)** architectural replica of KPT Travels' Journey Online PHP/MySQL Umrah + Ticket + SAR Hotel/Transport ERP (`b2b-kpttravels.com` + static `kpttravels.com` SPA) — remediating every security, stability, and data-integrity defect verified during our `2026-12-22` read-only audit (`76` serialized requests: `73` on `b2b-kpttravels.com` at `minGapSec = 15.88s`, `peakReqPerMin = 4`, `0` `429/403/502/503/504`, `12.06 MB` captured + `3` on `kpttravels.com`; `0` secrets/cookies/PNRs/PII stored).  
> **Part B** delivers the **Strategic & Engineering Integration Blueprint** for **Al Ramlah Travels (`web/` + future `C:\dev\kpttravels-mcp`)** — quantifying KPT's Tier-1 direct Multan (`MUX`) commercial value, detailing surgical code reuse from `C:\dev\upsky-mcp`, designing mandatory **TOTP 2FA automation**, and specifying exact `VENDOR_REGISTRY`, Drizzle schema, and `KPT-BUG-01..07` quarantine rules.  
> **Part C** enumerates **`12` concrete integration, security, and operational caveats (`KPT-GAP-01`–`KPT-GAP-12`)** that must be closed before unpausing KPT in scheduled drip sync.

---

## Part A: Clean-Room Clone Blueprint ("How to Build a Hardened Next.js 16 + PostgreSQL 16 Replica")

### 1. Target Unified Architecture (Replacing Legacy Journey Online PHP/MySQL + Static SPA)

`b2b-kpttravels.com` runs a white-label **Journey Online (`journeyonline.pk` / `agent1.pk`) PHP/MySQL** monolith on Hostinger `hws` overlaid with custom KPT templates (`/agent-login.php`, `/package2/index.php`, `/flights/index.php`), alongside a disconnected `136 KB` single-file static marketing SPA at `kpttravels.com` (by `relymasolutions.com`). Both hosts emit **`0/6` standard HTTP security headers (Grade F)**, `PHPSESSID` lacks `HttpOnly`/`Secure`/`SameSite`, `/index.php` and `/` crash mid-render with **HTTP `500`** at `<!-- Payment Alert Modal -->`, checkout detail pages leak **`101–137` hidden inputs** (wholesale buy prices, `df_roe=75`, supplier account IDs, and live airline PNRs) while accepting a client-controlled `?price=` query string, and `/users/user_ledger.php` links to an unguarded `ledpdf.php?acc_id=<int>` IDOR pattern.

A clean-room replica on **Next.js 16 (App Router) + PostgreSQL 16 (Drizzle ORM) + Redis/Upstash** unifies the public storefront and B2B agent ERP behind strict server trust boundaries:

```mermaid
flowchart TD
    PUB["Public Storefront (kpttravels.com)\nNext.js 16 RSC + ISR + SEO Sitemap"] -->|"B2B Agent CTA"| AUTH["Auth + Mandatory TOTP 2FA Gateway\nArgon2id + RFC 6238 TOTP + 24h Signed Trusted-Device Cookie"]
    AUTH -->|"HttpOnly; Secure; SameSite=Lax Session"| SHELL["Unified B2B Agent Workspace\n(Zero /index.php 500 crash · CSP/HSTS Grade A)"]

    SHELL --> P2["Paginated Umrah Matrix API\nGET /api/b2b/umrah-matrix\n(Replaces 4.57 MB package2/index.php)"]
    SHELL --> TIX["Group Tickets & Live Flights\nGET /api/b2b/tickets + /api/b2b/flights"]
    SHELL --> CALC["SAR Custom Umrah Calculator\nGET /api/b2b/catalog/{hotels,visas,transports}\n(Central df_roe=75.00 + Buy/Sell Split)"]
    SHELL --> LEDGER["Double-Entry Agent Ledger & Vouchers\nGET /api/b2b/ledger/pdf (Session-Derived Only)"]

    P2 & TIX & CALC --> PRICING["Server-Only Dual Margin & Pricing Engine\n(Ticket-Only vs Ticket+Visa vs Full Package)\nZero hidden buy-cost / PNR inputs in HTML!"]
    PRICING -->|"SELECT ... FOR UPDATE"| PG[("PostgreSQL 16 (Drizzle ORM)\nflight_allotments · hotel_combos · stay_legs\ncontracted_hotel_rates · transport_routes\nexchange_rates · bookings · ledger_entries")]
    LEDGER --> PG
```

### 2. Core Subsystem Architecture & Defect Remediation

1. **Authentication, Mandatory TOTP 2FA & Trusted-Device Cookie (Fixing `agent-login.php` + `/index.php` `500`)**:
   - **Observed on `b2b-kpttravels.com`**: Two-step form login on `POST /agent-login.php` — Step 1 (`ag_code`, `csemail`, `cspass`, `loginUser`, zero CSRF token, zero CAPTCHA) -> Step 2 (`2fa_code` 6-digit Google Authenticator TOTP + optional `trust_device=1` *"Trust this device for 24 hours"* checkbox) -> `302 Found` redirect to `index.php` (which immediately crashes with HTTP `500` at `<!-- Payment Alert Modal -->`!). `PHPSESSID` omits `HttpOnly`, `Secure`, and `SameSite`.
   - **Clean-Room Replica**:
     - Store `agency_code`, `email`, Argon2id password hash, and AES-256-GCM encrypted TOTP base32 secret (`totp_secret_enc`) + single-use hashed recovery codes in `b2b_users`.
     - Verify Step 1 credentials inside a short-lived (`5 min`) `pending_2fa` server session with strict CSRF tokens and PostgreSQL rate-limit buckets.
     - On valid RFC 6238 TOTP submission, mint a rotated session cookie (`HttpOnly; Secure; SameSite=Lax`) and, if `trust_device=true`, issue a separate **HMAC-SHA256 signed `trusted_device` cookie** (`Max-Age=86400`, `HttpOnly; Secure; SameSite=Lax`) backed by a revocable `trusted_devices(id, user_id, token_hash, ua_hash, expires_at)` row.
     - Redirect authenticated agents to `/dashboard` (wrapping any payment-alert banner in a fault-isolated React Error Boundary so a missing ledger row never `500`s the landing route).

2. **`package2` Unified Matrix Engine (Replacing the `4.57 MB` Monolithic HTML Dump)**:
   - **Observed on `b2b-kpttravels.com`**: `/package2/index.php` (`4.57 MB`, duplicated at `/package/index.php` `4.09 MB`) server-renders all `66` flight cards × `9` hotel combos (`594` combos / `2,241` tier cells) into one DOM (`#pkList > .pk-card`), embeds client-side WhatsApp/Poster JS (`makePoster`, `openWA`), and stores `data-seats` as remaining seats (`4`, `1`, `2`) while checkout hidden inputs serialize `name="seats"` as initial block capacity (`19`, `20`, `30`).
   - **Clean-Room Replica**:
     - Normalize into `flight_allotments` (`id`, `airline_iata`, `supplier_account_id`, `gateway_code`, `arrival_code`, `return_code`, `outbound_flight_no`, `return_flight_no`, `dep_date`, `ret_date`, `duration_days`, `total_seats`, `booked_seats`, `remaining_seats` derived via `total_seats - booked_seats`), `package_hotel_combos` (`id`, `allotment_id`, `entry_no`, `display_order`), and ordered `combo_stay_legs` (`leg_index`, `city`, `hotel_id`, `nights`, `checkin_date`, `checkout_date`, `buy_sar_per_night`, `sell_sar_per_night`).
     - Explicitly support **bidirectional 3-leg split stays**: `MAK -> MAD -> MAK` for `JED` arrivals (`6N+8N+6N`) AND `MAD -> MAK -> MAD` for `MED` arrivals (`4N+20N+4N` on `28d` PIA `MUX-MED-MUX` flights).
     - Serve filtered/paginated JSON (`GET /api/b2b/umrah-matrix?gateway=MUX&airline=SV&duration=21&page=1`) keeping payloads `< 80 KB` while preserving KPT's client-side agency poster generator (`html2canvas` / `<canvas>`) strictly for display.

3. **Dual Ticket-Only vs. Full-Package Margin Pricing Engine (Server-Only Trust Boundary)**:
   - **Observed on `b2b-kpttravels.com`**: Each flight allotment carries **three distinct commercial checkout paths** from a single `package_id` — all currently vulnerable to `?price=` query-string tampering and leaking wholesale buy prices in `101–137` hidden inputs:
     - **Path 1 — Ticket-Only (`/package2/confirm-ticket-only.php`)**: Thin `+PKR 3,000–7,000` margin over airline wholesale buy (`SV`: `177k -> 182k`, `PK`: `172k -> 175k`, `PA`: `157k -> 164k`); Ticket-Only Child discount `-15k to -20k` (`162k`/`160k`/`149k`); Ticket-Only Infant `PKR 30,000`.
     - **Path 2 — Ticket + Visa + Transport (`/quick-package/confirm-package-old.php`)**: Switches flight base to internal `s_price` (`+PKR 30,000–35,000` over buy: `SV 212k`, `PK 202k`, `PA 192k`) + `visa_sell_pkr = 41,250` (`550 SAR × 75`, buy `530 SAR = 39,750`, `visa_type="transport"`) -> `253,250` / `243,250` / `233,250 PKR`.
     - **Path 3 — Full Hotel Package (`/package2/confirm-package-old.php`)**: `s_price + visa_sell_pkr + sum(selling_per_sar × nights × df_roe / room_divisor)` (`÷5` Sharing, `÷4` Quad, `÷3` Triple, `÷2` Double). Infant package = `inf_selling_pkr (480 × 75 = 36,000) + s_infant_pkr (30,000) = PKR 66,000`.
   - **Clean-Room Replica**:
     - Store `buy_adult_pkr`, `ticket_only_sell_pkr`, `package_flight_base_pkr` (`s_price`), `child_ticket_only_pkr`, and `infant_ticket_pkr` strictly in server-only columns (`SELECT` restricted to `super_admin` and pricing service).
     - Checkout accepts **only** `(allotment_id, booking_mode: "ticket_only" | "ticket_visa" | "full_package", combo_id?, room_type?, adults, children, infants, passengers[])`, recomputing 100% of unit prices inside a `SELECT ... FOR UPDATE` PostgreSQL transaction that atomically decrements `remaining_seats` and enforces whole-room multiples (`guestsPerCard`) where configured.

4. **`df_roe` SAR Hotel/Transport Calculator & Double-Entry Agent Ledger**:
   - **Observed on `b2b-kpttravels.com`**: Live `24` Makkah + `13` Madinah SAR hotel rate rows (`Sharing/Double/Triple/Quad/Quint`, plus `Hexa` in `ajax_index.php`), `6` SAR transport routes (`trate.php` leaks wholesale buy vs sell: Staria `300 -> 340 SAR`, Economy Bus `360 -> 380 SAR`), `df_roe = 75`, `4` corporate banks (`HBL`, `Meezan`, `UBL`, `Alfalah`), and `users/ledpdf.php?acc_id=<int>` PDF export + `../../admins/umrah-calculator/*` agent cross-directory calls.
   - **Clean-Room Replica**:
     - Centralize `exchange_rates(currency='SAR', rate_pkr=75.00, effective_from)` and enforce validation constraints on `contracted_hotel_rates` (`distance_meters >= 50`, rejecting QA names like `TEST HOTEL NAME` or `*ON CASH*`).
     - Keep `buy_sar` strictly server-side on `transport_routes` and `contracted_hotel_rates` (never returning `{"rate":"300.00","selling_rate":"340"}` to B2B browsers).
     - Derive `agency_account_id` strictly from the authenticated session on `GET /api/b2b/ledger/statement.pdf`, move agent manual vouchers to dedicated `/api/b2b/vouchers/*` routes (eliminating `../../admins/*` calls), and proxy Google Maps / geocoding server-side (eliminating hardcoded browser API keys).

---

## Part B: Strategic & Engineering Integration Blueprint for Al Ramlah Travels (`web/` + Future `C:\dev\kpttravels-mcp`)

### 1. Commercial Value Verdict: Tier-1 Candidate 6th Scheduled Drip-Sync Vendor

Offline 7-portal SAER & 6-vendor cross-matching (`meta/cross-vendor-proof.json`, zero live calls to other vendors) proves KPT Travels is **NOT** a reseller or SAER mirror (`0 / 689` true `(id + flight + date)` matches in SAER `flights-agency.json`; `0 / 404` in `flight-board.json`; `0` overlap with TFC `ecrm`/`upsky`) — it is a **high-value Tier-1 direct airline-allotment originator**:

| Commercial Dimension | Verified Live KPT Ground Truth (`2026-12-22`) | Strategic Value to Al Ramlah Travels (`web/`) |
| :--- | :--- | :--- |
| **Direct Airline Allotments (Ledger-Proven)** | Hidden `supplier_acc_id / supplier_acc_name` proves direct carrier accounts: **`1081 SAUDI AIRLINE`**, **`2461 PIA PSA ADVANCE EMD 2025`**, **`1055 R/A AIR BLUE (GROUPS)`**. | Qualifies for **`supplierTier: "direct"`** in `VENDOR_REGISTRY`, beating consolidators (SAER) and resellers (TFC) on ties under `Spec 0066` `compareVendorCandidatesForTier`. |
| **100% Multan (`MUX`) Hub Specialization** | **`66` flights / `594` hotel combos / `2,241` priced tier cells / `1,022` available seats**, 100% departing **`MUX`**: `25` Airblue (`MUX-JED`), `23` Saudia (`MUX-JED`), and **`18` unique direct PIA `MUX-MED-MUX` flights** (`17` clean + `1` `MUX-MED-MED` typo), spanning `20d` (`16`), `21d` (`23`), **`27d` (`6`)**, and **`28d` (`21`)** stays. | Fills Al Ramlah's highest-margin South Punjab / Multan (`/umrah-packages/from-multan`, `/group-tickets`) corridor with **direct Madinah (`MED`) arrival blocks** and long **`27d`/`28d`** stays unavailable on UpSky or Rahimia. |
| **Beats SAER on All Overlapping `SV` Multan Dates** | Across all **`9` physical `SV801/SV800` `MUX-JED-MUX` date overlaps** (`2027-01-09`, `01-11`, `01-16`, `02-04`, `02-05`), **KPT Ticket-Only (`182k` / `187k`) beats SAER by `-PKR 2,000` to `-PKR 3,000`** (`184k` on SAER `portal_6a64a79d` ×3; `185k–190k` on SAER `portal_6a47f395` ×5) and ties SAER SkyPass (`182k`) on `2027-01-11`. | Immediately lowers Al Ramlah's Multan Saudia group-ticket wholesale cost by `PKR 2k–3k/seat` and eliminates consolidator middleman latency on `SV801/SV800` blocks. |
| **Cheapest Infant Umrah Rate Across All 7 Audited Vendors** | Full-package Infant net = **`PKR 66,000`** (`36,000` infant visa + `30,000` infant ticket) vs. UpSky **`72,000`**, SAER **`72,230`**, and Jinnah **`75,000–78,000`** (`-6k to -12k PKR` cheaper!). Ticket-Only Infant = **`PKR 30,000`**; Ticket-Only Child discount = **`-15k to -20k PKR`**. | Strongest family-pilgrim pricing advantage across all 7 audited ecosystems — especially valuable on `MUX` family groups with infants. |
| **Live Contracted SAR Hotel & Transport Benchmarks** | **`24` Makkah + `13` Madinah (`37` live SAR hotel tariff rows)** across Sharing/Double/Triple/Quad/Quint + **`6` SAR transport routes** at exact **`df_roe = 75.00 PKR/SAR`** (`3` fuzzy hotel overlaps vs SAER's `40` hotels). | Unlike UpSky (`0` active `hotel_rates`) and Rahimia CRM (`0` tariffs), KPT supplies real contracted SAR nightly rates into `vendor_catalog_rates` for Custom Umrah Builder benchmarks. |

**Strategic Recommendation**: **ONBOARD KPT Travels as the 6th scheduled drip-sync vendor (`kpt_mcp` / `:8793`) in a future `/architect` spec — AFTER provisioning a TOTP base32 seed (or approving 24h operator-assisted refresh).** Until TOTP automation auth is provisioned, keep `VENDOR_REGISTRY` at `5` active scheduled sync vendors.

---

### 2. Zero-Friction Reuse from `C:\dev\upsky-mcp` vs. KPT-Specific Engineering Delta

Because KPT shares **Journey Online (`hws`) PHP/MySQL DNA** with `upsky.pk`, **~70% of `C:\dev\upsky-mcp` can be cloned/shared directly** into a future `C:\dev\kpttravels-mcp`, while isolating KPT's `6` concrete differences cleanly:

| `C:\dev\upsky-mcp` Module | Reuse Level | Exact Adaptation Required for Future `C:\dev\kpttravels-mcp` |
| :--- | :---: | :--- |
| `src/auth-vault.ts`, `src/logger.ts`, `src/patience.ts`, `src/server.ts`, `src/site/pacing.ts`, `src/formatters/alramlah-studio.ts` | **90–100% Reuse** | Keep identical HTTP MCP coordinator pattern (`127.0.0.1:8793`, `x-kpt-token`, `cooldown.json`, `concurrency = 1`, `0` retries on `429/403/5xx/2FA`, strict `v2` schema output). Extend `auth-vault.ts` to store encrypted `totpSecret` (base32) + `trustedDeviceCookie`. |
| `src/site/session.ts` & `src/login.ts` | **50% Reuse (2FA Upgrade)** | Replace UpSky's 1-step login with KPT's **2-step `agent-login.php` + TOTP `2fa_code` + `trust_device=1`** handshake (see §3 below). **CRITICAL (`KPT-BUG-01`)**: After Step 2 returns `302 -> index.php`, **DO NOT follow redirect to `/index.php`** (which throws HTTP `500`!); verify auth directly against `GET /package2/index.php` or `/users/index.php`. |
| `src/site/packages.ts` & `src/site/selectors.ts` | **40% Reuse (KPT Matrix Parser)** | KPT's `/package2/index.php` (`4.57 MB` single GET) uses `.pk-card` with `data-duration`, `data-airline`, `data-sector`, `data-price`, `data-seats`, `data-date` (NO `data-comtype` split!). Parse **remaining seats strictly from `.pk-card[data-seats]`** (never hidden `name="seats"`, which is total block size!). Extract **all `66` flights × `9` combos (`594` combos)** AND **all `66` Ticket-Only prices (`162k–190k`)** from this **single GET**! |
| `src/site/tickets.ts` | **30% Reuse (Dual-Source Tickets)** | Unlike UpSky's `groups-by-filter-new.php`, KPT's `/all-departure-umrah.php` has **`0` rows** and `/all-departure.php` has only **`1` corrupt OW row (`AG-915`)**. Primary Umrah Group Tickets (`66` RT flights, `162k–190k`) MUST be extracted directly from `/package2/index.php`'s Ticket-Only links (`confirm-ticket-only.php?package_id=...&price=...`)! Treat `/all-departure.php` as an optional low-frequency secondary check with strict carrier-vs-flight-code validation. |
| `src/site/hotels.ts` | **80% Reuse (Finally Live Data!)** | Same Journey Online endpoints (`/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, `/transport-rates.php`, `/trate.php`), EXCEPT KPT actually returns **`24` Makkah + `13` Madinah live SAR hotel rate rows** + **`6` SAR transport rows** (`df_roe = 75.00`)! Multiply integer SAR × `75` to populate `calculatorCatalog.hotels` & `transports`, filtering out QA/cash rows and distance outliers. |
| `src/domain/pricing.ts` & `src/domain/normalize.ts` | **60% Reuse (KPT Rules)** | Set `priceBasis = "b2b_net"`, **`commissionDeductionPkr = 0`** (zero UpSky `comtype=1` `22,000` split!). Emit exact **Full-Package Infant net `66,000 PKR`** (`36k` visa + `30k` ticket) and **Ticket-Only Infant `30,000 PKR`** (plus Child discount `-15k` to `-20k` when sampled from `confirm-ticket-only.php`). Support **arrival-first `MAD -> MAK -> MAD` 3-leg stays** on `MUX-MED-MUX` PIA flights and `27d`/`28d` durations. |

---

### 3. Mandatory TOTP 2FA Automation Architecture (`b2b-kpttravels.com`)

KPT enforces Google Authenticator TOTP on every fresh login (`POST /agent-login.php`, field `2fa_code`, `\d{6}`), with an optional `trust_device=1` (*"Trust this device for 24 hours"*) checkbox. Two compliant automation patterns fit Al Ramlah's zero-burst runner (`web/scripts/vendor-sync.ts`):

| Auth Mode | Mechanism | Pros & Reliability | Failure / Cooldown Behavior |
| :--- | :--- | :--- | :--- |
| **Mode A — Provisioned TOTP Base32 Seed (Recommended for Unattended Drip Sync)** | Operator enrolls (or extracts during 2FA setup) the KPT account's RFC 6238 base32 TOTP seed into local encrypted vault `~/.kpttravels-mcp/vault.enc` (or env `KPT_TOTP_SECRET`). `kpttravels-mcp` runs Step 1 (`ag_code`, `csemail`, `cspass`, `loginUser`) -> computes 6-digit code via `otplib` (`step=30s`, clock-skew check) -> submits Step 2 with **`trust_device=1`** -> persists `PHPSESSID` + trusted-device cookie (`0600` perms) -> skips `/index.php` (`500`) and hits `/package2/index.php`. Re-authenticates at most once per `~23h` (or on `302 -> agent-login.php`). | **100% unattended** across `09:00–23:00 PKT` `PT42M` scheduled runs; `<= 1` login/day; zero browser/CDP overhead (`direct Node fetch`). | If TOTP verification fails once, **0 retries** (avoiding account lockout) -> immediately write `cooldown.json` (`60 min`, reason `"kpt_2fa_failed"`) and log to `vendor_sync_run_logs`. |
| **Mode B — Human-Assisted 24h Trusted Session (Fallback if Base32 Seed Unavailable)** | Operator runs `kpt-mcp login` once per morning (`09:00 PKT`), entering the 6-digit code from their phone with `trust_device=1` checked. MCP saves the authenticated `PHPSESSID` + 24h trusted-device cookie jar to `~/.kpttravels-mcp/session.json` (`0600`), and scheduled `vendor:sync` reuses it read-only all day (`09:00–23:00 PKT`). | Zero need to re-enroll/reset KPT's existing Google Authenticator secret; proves value in production immediately. | When the 24h session expires, MCP detects `302 -> agent-login.php`, halts cleanly with `0` retries and status `cooldown` (`reason: "kpt_2fa_session_expired_operator_login_required"`), never tripping the drop-ratio breaker or wiping live inventory. |

**Recommended Drip Cadence (`concurrency = 1`, `16–22s` jitter — matching our proven `15.88s` min gap)**:
- **Phase 1 (Every `45 min`, `09:00–23:00 PKT`)**: **1 single GET** (`GET /package2/index.php`, `4.57 MB`) yields all `66` Umrah flight packages (`594` hotel combos) **AND** all `66` Umrah round-trip Group Tickets (`162k–190k`)! Zero N+1 flight expansion requests needed (unlike SAER's `404` `?flight=` fan-out).
- **Phase 2 (Every `12 hours`, TTL-gated)**: **3 serialized GETs** (`makkah-hotels-rates.php`, `madina-hotels-rates.php`, `transport-rates.php`) + optional 1-row `confirm-package-old.php` & `confirm-ticket-only.php` **canary probe (every 24h, `2` GETs)** to verify `df_roe` (`75`), `visa_sell_pkr` (`41,250`), `infant_price` (`66,000`), and `Ticket-Only` child/infant slabs haven't shifted.
- **Total request footprint**: **`~1–2 reqs / 45 min`** (`<= 3 reqs/hr` steady state — `< 2%` of SAER's quota risk!).

---

### 4. Exact `VENDOR_REGISTRY`, Drizzle Schema & Quarantine Mapping (`KPT-BUG-01..07`)

#### 4.1 Proposed `VENDOR_REGISTRY` Entry (`web/lib/domain/vendor-registry.ts` — Future Spec Only)
```ts
{
  key: "kpttravels",
  runnerKey: "kpt",
  adapter: "kpt_mcp",          // requires Drizzle enum migration on `vendor_adapter`
  slug: "kpttravels",
  name: "KPT Travels (Kahror Pacca Travels)",
  shortLabel: "KPT Travels MCP",
  codePrefix: "KPT",
  defaultPort: 8793,
  mcpDirName: "kpttravels-mcp",
  mcpHomeDirName: ".kpttravels-mcp",
  tokenHeader: "x-kpt-token",
  healthName: "kpttravels-mcp",
  exportMethod: "exportAlramlah",
  supplierTier: "direct",      // Ledger-proven direct SV / PK / PA airline allotments
  priorityRank: 18,            // Direct tier (UpSky 10, Rahimia 15, KPT 18, Jinnah 20)
  defaultPriceBasis: "b2b_net",
  supportsCommissionDeduction: false,
  defaultCommissionDeductionPkr: 0,
  defaultUmrahMarkupPkr: 20_000,
  defaultTicketMarkupPkr: 4_000,
  prefixTokens: ["kpt", "kpttravels"],
  resoldUpstreamAliases: [],   // Confirmed 0/689 SAER & 0/604 TFC overlap
}
```
- **Brand Scrubbing (`VENDOR_SCRUB_PATTERNS`)**: Add `kpttravels: ["kpt(?:\\s+travels)?", "kahror\\s+pacca(?:\\s+travels)?", "b2b-kpttravels(?:\\.com)?", "kpttravels(?:\\.com)?"]` so `"KPT SPECIAL"` or KPT labels never leak into public storefront DTOs or `staff` views (`CONST-SEC-03`, `T-061`).

#### 4.2 Exact Drizzle Schema Mapping (`web/db/schema/`)
| KPT Source Entity | Al Ramlah Drizzle Table | Exact Field & Normalization Mapping |
| :--- | :--- | :--- |
| `/package2/index.php` `.pk-card` (`66` flights × `9` combos = `594` options) | `vendor_sync_items` (`item_kind = "umrah_package"`) -> `group_packages` + `group_departures` | `vendorExternalRef = "kpt-pkg-{packageId}"`; `flightGroupKey = normalizeCanonicalFlightKey("MUX", arrivalCode, depDate, retDate, iata, obFlight, ibFlight)`; `upstreamSource = "kpt-direct"`; `packageMode = "with_flight"`; `durationDays ∈ {20, 21, 27, 28}`; `seatsAvailable = parseInt(card[data-seats])` (NOT hidden `seats`!); `includesVisa = true`; `includesTransport = true` (bundled via `visa_type="transport"`); `includesZiyarat = false`; `trueNetPkr.infant = 66000` (`childWithoutBed = null`); `stays[]` preserves exact 3-leg order (`MAK->MAD->MAK` on `JED`, **`MAD->MAK->MAD`** on `MED`) while summing total `makkahNights` & `madinahNights` (e.g., `4+20+4 -> makkahNights=20, madinahNights=8`). |
| `/package2/index.php` Ticket-Only button (`66` RT flights, `162k–190k`) | `vendor_sync_items` (`item_kind = "group_ticket"`) -> `group_tickets` | `vendorExternalRef = "kpt-tix-{packageId}"`; `category = "umrah"`; `isRoundTrip = true`; `originCode = "MUX"`; `destinationCode` = `"JED"` or `"MED"`; `trueNetPkr = { adult: ticketOnlyPkr, child: childTicketOnlyPkr ?? null, infant: 30000 }`; `mealIncluded = true`; `baggage`: `"23+23+7 KG"` (`SV`), `"30+7 KG"` (`PK`), `"20 KG"` (`PA`). |
| `/makkah-hotels-rates.php` (`24` rows) & `/madina-hotels-rates.php` (`13` rows) | `hotels` + `hotel_aliases` + `vendor_catalog_rates` (`rate_kind = "hotel_nightly"`) | `currency = "SAR"`, `ratesJson = { dfRoePkr: 75, sharingSar, doubleSar, tripleSar, quadSar, quintSar, validDateRange }` + converted PKR fields (`sharingNetNightlyPkr = sharingSar * 75`, `privateRoomNetNightlyPkr = doubleSar * 75`). Strip parenthetical KPT sub-supplier tags `(ANAS)`, `(SEI)`, `(AFG)`, `(UNI WORLD)` via `hotel-canonical.ts` before matching canonical `hotels`. |
| `/transport-rates.php` (`6` rows) & `confirm-package-old.php` Visa Canary | `vendor_catalog_rates` (`rate_kind = "transport_route"` & `"umrah_visa"`) | Transport: `netPkr = sellSar * 75` (`380 -> 28,500`, `920 -> 69,000`, `290 -> 21,750`, `200 -> 15,000`, `340 -> 25,500`, `260 -> 19,500`). Visa canary: `adultNetPkr = 41,250` (`550 SAR`), `infantNetPkr = 36,000` (`480 SAR`), `includesTransport = true`. |

#### 4.3 Quarantine & Hygiene Guards for Every Live KPT Bug (`KPT-BUG-01..07`)
| Bug ID | Observed Live Defect on `b2b-kpttravels.com` | Required Guard in `kpttravels-mcp` & `web/lib/validations/vendor-sync.ts` |
| :---: | :--- | :--- |
| **`KPT-BUG-01`** | Post-2FA landing `/index.php` and `/` return **HTTP `500`** mid-render at `<!-- Payment Alert Modal -->` (`14.8–16.7 KB`). | **Never** request `/` or `/index.php` after login; disable auto-redirect on Step 2 `POST /agent-login.php` and probe `/package2/index.php` directly. |
| **`KPT-BUG-02`** | Standalone `/all-departure.php` row `AG-915` (`LHE-SHJ`, `80k PKR`) mislabels AirSial flight **`PF746`** as **`AIR ARABIA` (`G9`)** with conflicting times (`13:54–16:54` desktop vs `1300–1600` mobile) and empty `"-KG Baggage"`. | Validate carrier IATA against flight-number prefix (`PF` != `G9` / `AIR ARABIA`); **quarantine** any ticket where `flightPrefix !== airlineIataCode` or desktop/mobile schedule times conflict. |
| **`KPT-BUG-03`** | `1 / 66` flight cards (`package_id = 953`, `2027-02-01` `PK715`/`PK716` `28d`) renders corrupted sector **`MUX-MED-MED`** and return leg `MED -> MED` (while `data-sector="mux-med"` is valid). | Repair return airport from `gatewayCode` (`MUX`) when `outbound.from === "MUX" && return.from === "MED" && return.to === "MED"` AND attach `portalMeta.warnings` (`"Repaired KPT sector typo MUX-MED-MED on pkg 953"`), OR quarantine if `return.from === return.to` cannot be unambiguously resolved from `data-sector`. |
| **`KPT-BUG-04`** | **`135 / 2,376` (`5.68%`)** room-tier cells are omitted across `594` combos (`63` Quad, `54` Triple, `18` Double, `0` Sharing — e.g., PIA `916` exposes Sharing only; Airblue `933` exposes Sharing + Double only). | Map omitted cells strictly to `null` (never `0` or interpolated!), relying on Al Ramlah's `CONST-DOM-03` zero-guard so unpriced tiers display `"On Request"` rather than `markupValue`. |
| **`KPT-BUG-05`** | `HADAYA TOWER` distance is **`"8.00 Meters"`** (likely `800m` typo); Makkah/Madinah dropdowns & rate tables contain QA/non-hotel entries (`"TEST HOTEL NAME"`, `"Makkah Hotel on Cash"`, `"MAKKAH CASH HOTEL OUT SOURCE"`, `"MADINA HOTELS ON CASH"`, `"TRANSPORT"`, `"MAKKAH ZIARAT"`, `"MADINAH ZIARAT"`, `"KPT SPECIAL"`, `"FUBDAQ AL NASEEM AL SHARIA"`). | **Two mandatory guards**: (1) Extend `QA_PLACEHOLDER_HOTEL_REGEX` in `web/lib/domain/hotel-canonical.ts` (currently only `/^(?:abc\|xyz)\b\|\btesting\b/i`!) to also reject `/\btest\s+hotel\b\|\bon\s+cash\b\|\bcash\s+hotel\b\|\b(?:makkah\|madinah?)\s+ziarat\b\|^transport$\|\bkpt\s+special\b/i`; (2) Coerce suspiciously tiny Haram distances (`distanceMeters > 0 && distanceMeters < 50`, e.g. `8m`) to `null` with a warning so `8m` never wins a proximity sort! |
| **`KPT-BUG-06`** | Unfinished Journey Online copy-paste titles (`"Agent1 \| Best B2b Marketplace"`, `"Fly Etimad Travels"`) and wrong sidebar filters on `/transport-rates.php`. | Never key auth-detection or page-type assertions on `<title>` text; verify DOM selectors (`.pk-card`, `#pkList`, rate `<table>` headers) instead. |
| **`KPT-BUG-07`** | `/all-departure-umrah.php`, `/all-departure-umrah-b2c.php`, and `/umrah-packages.php` all return **`0` rows**; 100% of live Umrah inventory lives solely on `/package2/index.php` (and duplicate `/package/index.php`). | Point Phase 1 strictly at `/package2/index.php` (skipping redundant `/package/index.php` `4.09 MB` duplicate and empty `/all-departure-umrah.php` & `/umrah-packages.php`). |

---

## Part C: Numbered Integration, Security & Operational Caveats (`KPT-GAP-01`–`KPT-GAP-12`)

| ID | Severity | Domain | Observed Live Ground Truth (`2026-12-22`) | Required Mitigation for `kpttravels-mcp` & `web/` |
| :-: | :---: | :--- | :--- | :--- |
| **`KPT-GAP-01`** | **P0** | Auth Automation (Mandatory TOTP 2FA) | Every fresh login to `b2b-kpttravels.com` mandates a 6-digit Google Authenticator TOTP (`2fa_code`) with a max `24h` `trust_device=1` cookie option. | Provision the account's TOTP base32 seed in `~/.kpttravels-mcp/` encrypted vault (Mode A) or approve 24h operator-assisted morning refresh (Mode B) with `0` retry loops on auth failure. |
| **`KPT-GAP-02`** | **P0** | Seat-Count Double-Field Trap | Checkout hidden input `name="seats"` holds **total block size** (`19`, `20`, `30`), whereas `.pk-card[data-seats]` & JS `totalSeats` hold **actual remaining seats** (`4`, `1`, `2`). | Parse `seatsAvailable` exclusively from `.pk-card[data-seats]` (`1,022` total across `66` flights); never read hidden `name="seats"` or Al Ramlah will oversell sold-out blocks. |
| **`KPT-GAP-03`** | **P0** | Upstream Security & Secret Hygiene | `101–137` hidden inputs leak live airline PNRs, buy costs, supplier IDs, and contact phones; `2` Google Maps keys are hardcoded in HTML; `0/6` HTTP security headers; `PHPSESSID` lacks `HttpOnly`/`Secure`/`SameSite`. | Strip/never log raw HTML captures in `kpttravels-mcp`; discard `pnr`, `contact_pac_phone`, `supplier_acc_*`, and wholesale `buying_*` fields before constructing v2 sync payloads (`CONST-SEC-03` / `T-061`). |
| **`KPT-GAP-04`** | **P0** | Dual Margin Split (Ticket-Only vs. Full Package) | Ticket-Only adds `+3k–7k` over airline buy (`162k–190k`), whereas Full Packages jump to `s_price` (`+30k–35k` over buy) + `41,250` visa/transport + hotel. | Keep `group_tickets` (Ticket-Only prices) and `group_packages` (Full-Package hotel-combo prices) strictly separated on ingest; never derive package prices by adding land costs onto Ticket-Only prices or vice versa. |
| **`KPT-GAP-05`** | **P1** | Post-Login `/index.php` HTTP `500` Crash | Both `/` and `/index.php` throw HTTP `500` at `<!-- Payment Alert Modal -->` right after 2FA `302 -> index.php`. | Set `redirect: "manual"` on Step 2 `POST /agent-login.php`, verify `302` + valid session directly on `/package2/index.php`, and never treat `/index.php` `500` as a portal outage. |
| **`KPT-GAP-06`** | **P1** | `QA_PLACEHOLDER_HOTEL_REGEX` & `8.00 Meters` Gap | `web/lib/domain/hotel-canonical.ts`'s regex (`/^(?:abc\|xyz)\b\|\btesting\b/i`) misses `"TEST HOTEL NAME"`, `"*ON CASH*"`, `"KPT SPECIAL"`, and `"TRANSPORT"`; `HADAYA TOWER` lists `"8.00 Meters"`. | Expand `QA_PLACEHOLDER_HOTEL_REGEX` and add `< 50m -> null` distance sanity guard in both `kpttravels-mcp` and `web/lib/validations/vendor-sync.ts`. |
| **`KPT-GAP-07`** | **P1** | Bidirectional 3-Leg Stay Order (`MAD -> MAK -> MAD`) | `18` PIA `MUX-MED-MUX` packages arrive in Madinah first (`4N MAD -> 20N MAK -> 4N MAD`, `visa_route: "MED-MAK-MED"`), opposite UpSky's universal `MAK -> MAD -> MAK`. | Parse every stay leg in exact chronological order into `stays[]` (`alRamlahVendorSyncStayLegV2Schema`) and verify `group_packages` / public UI renders Madinah-first itineraries cleanly without swapping cities. |
| **`KPT-GAP-08`** | **P1** | `4.57 MB` Single-Page Payload & Chunk Budget | `/package2/index.php` is `4.57 MB` uncompressed HTML (`594` combos); one-shot fetch is bandwidth-heavy if polled aggressively. | Enable HTTP `Accept-Encoding: gzip, br` in `kpttravels-mcp`, stick strictly to `45 min` Phase 1 cadence (`1` GET/tick), and verify `delta-ingestor.ts` `<= 20` packages / `<= 2.0 MB` chunking keeps all `9` combos/flight untruncated. |
| **`KPT-GAP-09`** | **P1** | Whole-Room Occupancy Multiples (`guestsPerCard`) | `confirm-package-old.php` shares UpSky's `guestsPerCard` room-multiple JS engine (`double=2x`, `triple=3x` whole rooms). | Emit `roomOccupancyRules` cleanly for KPT packages (matching UpSky) so Al Ramlah's booking drawer enforces valid room multiples on Double/Triple tiers. |
| **`KPT-GAP-10`** | **P1** | `MUX-MED-MED` Typo, `68N` Stay Typo & `AG-915` Mislabel | `pkg 953` has `MUX-MED-MED` / `MED -> MED`; `4` stay-leg anomalies exist (incl. `pkg 904 / entry 4993` `68 Nights` typo in `10-exhaustive-catalog-census-and-edge-cases.md` `KPT-EC-*`); `AG-915` labels `PF746` as `AIR ARABIA` (`G9`) with conflicting desktop/mobile times. | Enforce deterministic sector repair/warning on `pkg 953`, enforce `evaluatePackageQuarantineReason()` stay-night span check (`<= 2d` delta) on `pkg 904`, and apply strict flight-prefix vs airline-IATA quarantine on `/all-departure.php` tickets. |
| **`KPT-GAP-11`** | **P2** | `135` Omitted Room-Tier Cells & Parenthetical Hotel Suffixes | `135/2,376` room cells are blank; hotel rates embed KPT sub-supplier tags (`(ANAS)`, `(SEI)`, `(AFG)`, `(UNI WORLD)`), `KPT SPECIAL`, and typos (`FUBDAQ`, `VOCCO`, `LAND PREMIUAM`). | Preserve blank cells as `null` (`CONST-DOM-03`), strip parenthetical sub-supplier tags before `hotel_aliases` matching, and add `fubdaq -> hotel` / `vocco -> voco` transliteration entries in a future spec. |
| **`KPT-GAP-12`** | **P2** | Unprobed `/flights/index.php` Live Search & Zero-Balance Ledger | `/flights/index.php` (`537 KB`) exposes a separate live flight search shell (`loading.php`, `ajax_airlines.php`, `ajax_fare_calendar.php`), and `users/user_ledger.php` currently shows `0.00 Dr` (zero historical bookings to verify post-booking settlement/hold timers). | Keep `/flights/index.php` strictly out of scheduled drip sync (same L2B/ephemeral-fare exclusion as `travelsnetwork.pk`); confirm exact booking hold duration and bank-slip settlement SLA (`HBL`/`Meezan`/`UBL`/`Alfalah`) on first real KPT booking. |

---

## Summary Integration Readiness Checklist (Future `/architect` Spec Trigger)

- **Add to `VENDOR_REGISTRY` today?** **NO** (per zero-runtime-code-edits audit scope and pending TOTP base32 seed provisioning).
- **Target Priority Once TOTP Auth Is Provisioned**: **Tier-1 Direct Originator #6 (`kpt_mcp`, port `:8793`, `supplierTier: "direct"`, `priorityRank: 18`, `commissionDeductionPkr: 0`)** — delivering `100%` Multan (`MUX`) coverage (`66` flights / `594` combos / `1,022` seats incl. `18` direct `MUX-MED-MUX` PIA flights + `27d/28d` stays), `-2k to -3k PKR` Saudia ticket savings over SAER, the **lowest Infant Umrah rate (`PKR 66,000`)** across all 7 audited vendors, and `37` live contracted SAR hotel rates (`75.00 PKR/SAR`).
- **Cross-References**: See [`README.md`](README.md) (executive dossier), [`01-business-model-and-pricing.md`](01-business-model-and-pricing.md) (exact dual margin & `df_roe=75` math), [`03-auth-sessions-and-security.md`](03-auth-sessions-and-security.md) (TOTP 2FA & `SEC-01..10`), [`07-frontend-and-devtools-forensics.md`](07-frontend-and-devtools-forensics.md) (`KPT-BUG-01..12`), [`10-exhaustive-catalog-census-and-edge-cases.md`](10-exhaustive-catalog-census-and-edge-cases.md) (full `66`-flight census, `0/689` SAER proof & `KPT-EC-01..15`), and [`../_cross-vendor-comparison.md`](../_cross-vendor-comparison.md) (7-vendor master synthesis).
