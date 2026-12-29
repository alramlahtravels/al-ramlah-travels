# 08 — Clean-Room Clone Blueprint, `alsaboor_mcp` Sync Architecture & Integration Gap Audit (`alsaboorportal.com`)

> **Part A** specifies a clean-room, production-hardened **Next.js 16 + PostgreSQL 16 (Drizzle ORM)** replica of Al-Saboor Portal's dual-engine architecture (Journey Online Group Ticket ERP + Gondal Viaggi Live Sabre GDS/NDC Flight Engine), remediating every security and data-integrity defect verified during our `2026-12-28` read-only audit (`59` serialized requests, `minGapSec = 14.12s`, `medianGapSec = 16.87s`, `2.39 req/min`, peak `4/60s`, `0` `429/403/5xx`/WAF/CAPTCHA/2FA, `0` write mutations).
> **Part B** delivers the complete **Engineering & Integration Blueprint for `alsaboor_mcp` (`C:\dev\alsaboor-mcp`, proposed port `:8797`, Vendor #10)** covering **BOTH** subsystems strictly separated:
> 1. **Scheduled Drip-Sync Group Tickets (`GET /all-departure-umrah.php` desktop DOM ONLY)** — replacing **SAER `portal_6a47f395cb7e30814815e0c7`** 1:1 with zero middleman latency while enforcing strict guards against mobile DOM time rounding (`01:35→0100`), bare numeric flight numbers (`739→SV 739`, `801→SV 801`), the `1 PKR` child/infant bug, and `ROD TRAVEL` asymmetric Feb baggage (`23-KG OB / 46-KG IB`).
> 2. **On-Demand Live Sabre GDS + NDC Tool (`alsaboor_flights_search` — NEVER cron-synced!)** — making Al-Saboor our **4th live GDS portal** and our **ONLY zero-2FA Sabre GDS + NDC** engine (complementing TravelsNetwork.pk Travelport+NDC, KPT Travelport [2FA], and TFC IATI).
> **Part C** enumerates **`12` concrete integration, security, and operational caveats (`ASB-GAP-01`–`ASB-GAP-12`)** that must be satisfied before enabling `alsaboor_mcp` in production.

---

## Part A: Clean-Room Clone Blueprint (Next.js 16 + PostgreSQL 16 Hardened Replica)

### 1. Target Unified Architecture (Replacing EOL PHP 5.6.40 + 4 Fragmented Shells)

`alsaboorportal.com` runs a split **Dual-PHP** deployment (**EOL `PHP/5.6.40`** on root & `/newusers/*` [`SEC-01`, unpatched 8+ years] alongside **`PHP/8.5.14`** under `/flights/*`) serving four uncoordinated UI shells with cross-portal template contamination (`KPT`, `UpSky`, `Fly-Etimad`, `Agent1`, `Al-Saqib`), **Grade F (`1/6`)** HTTP security headers (`SEC-06`), **Session Fixation** without `SameSite` (`SEC-03`), **`43/43` live Saudia PNR & supplier leaks** in DOM `data-*` (`SEC-02`), an unguarded numeric `ledpdf.php?acc_id=` IDOR surface (`SEC-04`), **`0` CSRF tokens** (`SEC-05`), and a `43/43` mobile DOM time-truncation bug (`01:35→0100`) alongside `1 PKR` child/infant placeholders.

```mermaid
flowchart TD
    AUTH["Auth Gateway (Next.js 16 + Better Auth)\nArgon2id + Session Rotation on Login\nHttpOnly; Secure; SameSite=Lax + CSRF + Grade A CSP/HSTS"] --> SHELL["Unified B2B Agent Workspace\n(Replaces 4 fragmented PHP shells)"]

    SHELL --> GRP["Group Allotments API\nGET /api/b2b/group-tickets\n(Normalized SV flight codes · Exact HH:MM · Server-only PNR & supplier IDs)"]
    SHELL --> GDS["On-Demand Sabre GDS + NDC Gateway\nPOST /api/b2b/flights/search · /calendar · /fare-rules\n(Server-side Sabre OAuth/REST · Explicit Hold/Cancel/Issue RBAC)"]
    SHELL --> LEDGER["Double-Entry Debit/Credit Ledger & Banks\nGET /api/b2b/ledger/statement.pdf (Session-Derived Only)\n(23 verified corporate banks — Demo Bank removed)"]

    GRP -->|"SELECT ... FOR UPDATE (max 5/hold)"| PG[("PostgreSQL 16 (Drizzle ORM)\nfix_departures · fix_departure_legs · group_bookings\nsabre_pnrs · credit_history · ledger_entries · bank_accounts")]
    GDS -->|"Audited PNR Hold/Issue"| PG
    LEDGER --> PG
```

### 2. Core Subsystem Remediations
1. **Runtime, Session & Header Hardening (`SEC-01`, `SEC-03`, `SEC-05`, `SEC-06`)**: Replace EOL `PHP/5.6.40` with Node 22 LTS + Next.js 16; rotate session ID on `POST /login` (eliminating Session Fixation); emit `HttpOnly; Secure; SameSite=Lax`, full HSTS/XFO/nosniff/Referrer-Policy/CSP headers, and anti-CSRF tokens on every mutation.
2. **Server-Side Group Ticket Trust Boundary (`SEC-02`, `1 PKR` & Mobile Rounding Bugs)**: Never serialize `pnr_1`, `agent_id`, or upstream wholesaler names (`IDARA AL HARMAIN PVT LTD` / `ROD TRAVEL`) into B2B browser HTML; store `child_price_pkr` and `infant_price_pkr` as nullable integers (`CHECK (price IS NULL OR price >= 10000)`) rejecting `1 PKR` sentinel corruption; render responsive cards from one canonical `HH:MM` JSON payload (eliminating desktop-vs-mobile schedule divergence).
3. **Unified Sabre GDS + NDC Orchestrator**: Replace PHP session-indexed `s_id` / `count_id` + `1.15 MB` HTML fragment injection with typed JSON APIs backed by Redis offer caching (`15 min` TTL), explicit `Hold / Cancel / Issue` per-agency capability flags enforced server-side, and live Sabre Fare Rules verification before PNR creation.
4. **Session-Scoped Ledger PDF & Clean Bank Registry (`SEC-04`, `SEC-07`)**: Remove `acc_id` query parameters from `GET /api/b2b/ledger/statement.pdf` (derive strictly from `session.agencyAccountId`), purge `Demo Bank | Mr Demo` (`bank_id=16`), and self-host all marketing imagery.

---

## Part B: `alsaboor_mcp` Engineering & Sync Integration Blueprint (Al Ramlah Travels `web/`)

### 1. Commercial & Architectural Verdict: Dual-Role Onboarding (10th Drip-Sync Vendor / Vendor #10 + 4th Live GDS Engine)

| Dimension | Verified Live Al-Saboor Ground Truth (`2026-12-28`) | Strategic Value to Al Ramlah Travels (`web/`) |
| :--- | :--- | :--- |
| **100% Proven SAER Source Elimination (`portal_6a47f395`)** | Offline proof confirms **SAER `portal_6a47f395cb7e30814815e0c7` === `alsaboorportal.com`**: **`37/43` (`86.0%`)** exact `fixid === tour_id` in SAER `flights/agency`, **`39/43` (`90.7%`)** in SAER `flight-board`, **`37/37` (`100%`)** identical `tot_seats`, and **`37/37` (`100%`)** exact `+0 PKR` pass-through! | Contributes **`+44 / 689` (`+6.4%`)** directly (lifting the 3 registered SAER originators to `573 / 689` [`83.2%`], and alongside Al-Haider's `+33` to the final **`606 / 689` (`88.0%`) across `5 / 7` SAER portals** plus **`337 / 404` (`83.4%`)** of SAER's Umrah board: `Travel Network 254` + `SkyPass 210` + `UpSky 65` + **`Al-Saboor 44`** + `Al-Haider 33`) — eliminating SAER consolidator delay & unheld-seat risk on `43` Saudia Umrah blocks (`LHE` 20, `MUX` 18, `ISB` 5; `15d/16d/21d/24d/25d/28d`) in **1 single GET (`747 KB`)** with **zero 2FA**! |
| **4th Live GDS Portal — ONLY Zero-2FA Sabre GDS + NDC!** | `/flights/*` (Gondal Viaggi) is **live & enabled** on our account (`Hold: ON`, `0` 2FA): `LHE → JED` returned **`50` itineraries / `114` branded fares / `12` airlines** (`25` Sabre GDS + `25` Sabre NDC incl. `3` direct `SV` flights), `31`-day `sabre_ad7_multi` calendar (`PKR 95.5k–154.7k`), ±3d strip, live fare rules, and itemized Base+Tax breakdown across **Economy / Business / First-Class** & **OW / RT / Multi-City**. | Fills our **On-Demand Live GDS/NDC Desk Matrix** (Business/First Class, same-day, multi-city, non-group dates) with **Sabre GDS + Sabre NDC** alongside TravelsNetwork.pk (Travelport+NDC, zero 2FA), KPT (Travelport, 2FA), and TFC (IATI 8 PCCs). |
| **Pricing Benchmark vs Direct Peers** | `PKR 185,000` (Jan, `23`) & `190,000` (Feb, `20`) net B2B (`0` commission deduction). KPT direct PSA (`182k`/`187k`) beats Al-Saboor by `-3k` on `6/7` overlapping `MUX` dates (`20d` vs `21d/28d`); UpSky (`178k–187k`) is cheaper on overlapping `LHE`/`ISB` dates; Travel Network is `+5k` more expensive on `2027-01-22` (`190k` vs `185k`). | Al Ramlah's lowest-net winner comparator (`compareVendorCandidatesForTier`) naturally lets KPT/UpSky win where cheaper while Al-Saboor supplies unique `15d/16d/24d/25d/28d` `LHE`/`MUX`/`ISB` Saudia inventory and beats SAER on all `43` blocks! |

---

### 2. Subsystem 1 — Cron-Synced Umrah Group Tickets (`alsaboor_mcp` Phase 1)

#### 2.1 Zero-Friction Code Reuse from `upsky-mcp` / `kpttravels-mcp` (~75% Reuse)
Because `alsaboorportal.com` shares the exact Journey Online PHP/MySQL stack with `upsky.pk` and `b2b-kpttravels.com` — **without** KPT's TOTP 2FA or CDP browser overhead — `C:\dev\alsaboor-mcp` can be built as a **pure-HTTP Node 22 MCP (`127.0.0.1:8797`, `x-alsaboor-token`)** reusing `~75%` of `upsky-mcp` / `kpttravels-mcp` infrastructure:

| Module | Reuse Strategy | Al-Saboor-Specific Implementation Rules |
| :--- | :---: | :--- |
| `src/auth-vault.ts`, `src/logger.ts`, `src/patience.ts`, `src/server.ts`, `src/site/pacing.ts` | **95% Reuse** | `concurrency = 1`, `0` retries + `60 min` cooldown on `429/403/5xx/CF/login-redirect`, `14–20s` human jitter, `09:00–23:00 PKT` window via `web/scripts/vendor-sync.ts`. |
| `src/site/session.ts` | **80% Reuse** | Pure-HTTP 2-call login (`GET /agent-login.php` → extract `PHPSESSID`, then `POST /agent-login.php` with `ag_code`, `csemail`, `cspass`, `login_btn` and `redirect: "manual"` verifying `302 Location: index.php`). **Zero 2FA / zero CAPTCHA / zero CDP.** Persist `PHPSESSID` (`0600`). **CRITICAL**: Never treat `/umrah_calculator.php` `302` as session expiry; verify session health strictly against `/all-departure-umrah.php`! |
| `src/site/tickets.ts` | **Custom Parser (Desktop DOM ONLY)** | Single **`GET /all-departure-umrah.php`** (`747 KB`, Brotli compressed) fetches **100% of cron-syncable inventory (`43` blocks)** in **1 HTTP request per 45-min tick** (`~1.3 req/hr`!). Skip `/all-departure.php` (`0` OW), `/package2/*` (`0` pkgs), `/makkah-hotels-rates.php` (`0`), `/madina-hotels-rates.php` (`0`), `/all-visas.php` (`0`), `/umrah_calculator.php` (`302` bug), and `/compact_view.php` (missing price/baggage/fixid). |

#### 2.2 Mandatory Normalization & Guardrail Pipeline (All 6 Invariants)
Every scraped row on `/all-departure-umrah.php` MUST pass these **6 hard parser rules** before emitting an `AlRamlahVendorSyncTicketV2` object (`schemaVersion: "al-ramlah-vendor-sync/v2.1"`):

1. **Desktop DOM Exclusivity Guard (Fixes Mobile Time Rounding `43/43`)**:
   - Select **ONLY** desktop `<article class="full-width departure">` elements nested under `<span class="lap">` (or assert `article[data-sector] !== "UMRAH GROUP"`).
   - **NEVER** parse the `43` duplicate mobile articles (`data-sector="UMRAH GROUP"`), which truncate every `HH:MM` timestamp to `HH00` (`01:35 → 0100`, `05:15 → 0500`, `16:35 → 1600`, `19:55 → 1900`).
   - Assert exact `HH:MM` (`^(?:[01]\d|2[0-3]):[0-5]\d$`) on `outboundTime` and `returnTime`; quarantine any row with `00`-truncated mobile timestamps.
2. **Bare Numeric & Whitespace Flight-Number Normalizer (Fixes `25/43` Bare + `14/43` Spaced Codes)**:
   - Map `data-airline` (`"SAUDI ARABIAN AIRLINES"`) → canonical `airlineIataCode = "SV"`, `airlineName = "Saudia"`.
   - Normalize both legs via `normalizeCanonicalFlightCodeToken(rawFlight, airlineIataCode)` (from `web/lib/domain/vendor-registry.ts`):
     - `"739"` → **`"SV739"`** (display `"SV 739"`), `"734"` → **`"SV734"`**
     - `"801"` → **`"SV801"`** (display `"SV 801"`), `"800"` → **`"SV800"`**
     - `"727"` / `"722"` → **`"SV727"` / `"SV722"`**; `"723"` / `"726"` → **`"SV723"` / `"SV726"`**
     - `"SV 735"` / `"SV735"` → **`"SV735"`** (unified space-free canonical token for `canonical_ticket_key`!).
3. **`1 PKR` Child/Infant Sentinel Guard (Fixes `43/43` Corrupted Sub-Adult Prices — NEVER Publish `PKR 1`!)**:
   - Observed raw attributes: `data-pchild="1"`, `data-child_pkr="1"`, `data-pinfant="1"`, `data-infant_pkr="1"` on `43/43` blocks!
   - **Hard Rule**: Treat any `child` or `infant` fare `< 5,000 PKR` (specifically `<= 100 PKR` / `=== 1`) as an **unpriced portal placeholder**, emitting:
     - `trueNetPkr.child = null` *(or configurable fallback to `trueNetPkr.adult` only if operator opts in — **default `null` so `CONST-DOM-03` renders `"On Request"` / adult fare rather than `PKR 1 + markup`!**)*
     - `trueNetPkr.infant = null`, `infantPolicy = "on_call"`, `allowsChildren = true`, `allowsInfants = true`.
   - **Double Defense**: Add a Zod/ingestor sanity guard in `web/lib/validations/vendor-sync.ts` (`MIN_VALID_TICKET_CHILD_OR_INFANT_PKR = 5_000`) so a `1 PKR` child/infant price from **any** Journey Online vendor is automatically coerced to `null` with a structured warning instead of publishing `PKR 4,001` (`1 + 4,000` ticket markup) to the public storefront!
4. **Asymmetric Baggage Preservation (`30` Symmetric vs `13` ROD TRAVEL Feb Asymmetric Blocks)**:
   - Parse each leg's baggage regex (`/(\d+)\s*-?\s*KG/i`) independently:
     - `IDARA AL HARMAIN` (`24/24`) + `6` `ROD TRAVEL` blocks → `outboundBaggageKg: 46`, `returnBaggageKg: 46`, `baggage: "46 KG"`.
     - **`13` `ROD TRAVEL` Feb 2027 blocks (`fixid: 905, 980, 911, 981, 982, 920, 928, 929, 931, 1004, 992, 1005, 940`)** → `outboundBaggageKg: 23`, `returnBaggageKg: 46`, `baggage: "23 KG Outbound / 46 KG Return"`.
   - Maps natively into existing `group_tickets.outbound_baggage_kg` and `group_tickets.return_baggage_kg` columns!
5. **Strict PII / PNR / Supplier Stripping (`SEC-02`, `CONST-SEC-03`, `T-061`)**:
   - **DISCARD** `data-pnr_1`, `data-pnr_2`, and raw `data-sup` (`IDARA AL HARMAIN PVT LTD` / `ROD TRAVEL`) before persisting any payload or log! Map upstream provenance cleanly to anonymized internal tag `upstreamSource: "alsaboor-direct"` (or `"alsaboor-sup-43"` / `"alsaboor-sup-44"` strictly for `super_admin` analytics, scrubbed from public/staff DTOs).
6. **Exact 1:1 Superseding of SAER `portal_6a47f395cb7e30814815e0c7` (`E-111` Deduplication)**:
   - Emit `vendorExternalRef = "asb-tix-${fixid}"` and `upstreamRefs = { fixid: String(fixid), saerMirrorId: "portal_6a47f395cb7e30814815e0c7_" + fixid }`.
   - `buildCanonicalTicketFlightKey()` in `web/lib/umrah/vendor-winner-comparator.ts` computes identical 8-field keys for both Al-Saboor and SAER `portal_6a47f395cb7e30814815e0c7` (e.g. `LHE:JED:2027-01-02:2027-01-22:SV:SV739:SV734:0S` for `fixid=806`, `MUX:JED:2027-01-09:2027-02-05:SV:SV801:SV800:0S` for `fixid=954`), automatically clustering them into the same flight group.
   - **CRITICAL CODEBASE CATCH (`web/lib/domain/vendor-registry.ts:318–329`)**: `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` builds `E-111` `backup_standby` staging rules strictly from entries with **`supplierTier === "direct"`**:
     ```ts
     VENDOR_REGISTRY.filter((entry) => entry.supplierTier === "direct")
       .flatMap((entry) => entry.resoldUpstreamAliases.map((alias) => [alias, entry.adapter]))
     ```
     Therefore, registering `alsaboor` in `VENDOR_REGISTRY` with `supplierTier: "direct"`, `priorityRank: 22` (behind `upsky:10`, `travelnetwork:12`, `rahimia:15`, `skypass:16`, candidate `alhaider:17`, `kpttravels:18`, `jinnah:20`, and ahead of candidate `mct:24`, `saer:35`, and `tfctours:50`), and `resoldUpstreamAliases: ["alsaboor", "al-saboor", "alsaboorgroups", "portal_6a47f395cb7e30814815e0c7"]` immediately enables **`E-111` automatic `backup_standby` suppression of SAER's `portal_6a47f395cb7e30814815e0c7` mirror** (and TFC's `alSaboorGroups` slot if TFC ever turns it back on!) with automatic read-time failover if Al-Saboor ever goes into cooldown!

#### 2.3 Proposed `VENDOR_REGISTRY` Entry & Drizzle Schema Mapping (Future `/architect` Spec Only)

```ts
// Proposed 10th entry (Vendor #10) in web/lib/domain/vendor-registry.ts (DO NOT EDIT TODAY — future spec + Drizzle enum migration)
{
  key: "alsaboor",
  runnerKey: "alsaboor",
  adapter: "alsaboor_mcp",           // requires `ALTER TYPE vendor_adapter ADD VALUE 'alsaboor_mcp'`
  slug: "alsaboor",
  name: "Al-Saboor Travels (Arbab Chaudhry Travel)",
  shortLabel: "Al-Saboor MCP",
  codePrefix: "ASB",
  defaultPort: 8797,
  mcpDirName: "alsaboor-mcp",
  mcpHomeDirName: ".alsaboor-mcp",
  tokenHeader: "x-alsaboor-token",
  healthName: "alsaboor-mcp",
  exportMethod: "exportAlramlah",
  supplierTier: "direct",            // Required for E-111 RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP vs SAER portal_6a47f395
  priorityRank: 22,                  // Distinct from UpSky(10)/TVN(12)/RHM(15)/SKY(16)/KPT(18)/JNH(20) & candidates ALH(17)/MCT(24); beats SAER(35)/TFC(50)
  defaultPriceBasis: "b2b_net",
  supportsCommissionDeduction: false,
  commissionScope: "none",
  defaultCommissionDeductionPkr: 0,
  defaultTicketUmrahCommissionDeductionPkr: 0,
  defaultTicketOtherCommissionDeductionPkr: 0,
  seatFulfillmentMode: "held_allotment",
  bankSettlementReady: true,         // 23 real Lahore bank accounts + cash (exclude Demo Bank #16)
  holdPolicySummary:
    "Debit ID (PKR 0 credit limit). Group seats held via /ajax-book1.php (max 5 seats/booking); IBFT deposit slip upload via /newusers/pay_payments.php across 23 Lahore bank accounts.",
  requiresPortal2fa: false,          // Zero 2FA / zero login CAPTCHA
  defaultAutoPublishPackages: false, // 0 live packages on portal
  defaultAutoPublishTickets: true,   // 43 live Saudia Umrah blocks
  defaultSeedIsActive: false,        // Paused by default per CONST-SYNC-01
  defaultUmrahMarkupPkr: 20_000,
  defaultTicketMarkupPkr: 4_000,
  resoldStagingScopes: [],
  prefixTokens: ["asb", "alsaboor", "saboor"],
  resoldUpstreamAliases: [
    "alsaboor",
    "al-saboor",
    "alsaboorgroups",
    "portal_6a47f395cb7e30814815e0c7",
  ],
}
```
- **Brand Scrubbing (`VENDOR_SCRUB_PATTERNS`)**: Add `alsaboor: ["al[-\\s]?saboor(?:\\s+(?:group|travels?(?:\\s*\\(pvt\\)\\s*ltd)?|portal))?", "alsaboorportal(?:\\.com)?", "arbab\\s+chaudhry(?:\\s+travels?)?", "idara\\s+al\\s+harmain(?:\\s+pvt\\s+ltd)?", "rod\\s+travel"]` so neither Al-Saboor nor its leaked upstream suppliers (`IDARA AL HARMAIN`, `ROD TRAVEL`) ever appear in public or `staff` DTOs.

| Al-Saboor Desktop DOM Field | `AlRamlahVendorSyncTicketV2` Field | Al Ramlah `group_tickets` Column | Normalization Rule |
| :--- | :--- | :--- | :--- |
| `data-fixid` (`806..1037`) | `vendorExternalRef` | `vendor_external_ref` (`"asb-tix-806"`) | Deterministic prefix + integer ID |
| `data-group_cat` (`UMRAH GROUP`) | `category` | `category` (`"umrah"`) | Constant `"umrah"` (`isRoundTrip: true`) |
| `data-sector` (`LHE-JED-LHE`) | `originCode`, `destinationCode`, `sector` | `origin_code`, `destination_code`, `sector` | Split 3-token sector; ignore mobile `"UMRAH GROUP"` |
| `data-airline` (`SAUDI ARABIAN AIRLINES`) | `airlineName`, `airlineIataCode` | `airline_id` (`SV`), `airline_name_snapshot` (`"Saudia"`) | Map to canonical `"SV"` / `"Saudia"` |
| Desktop Leg 1 & 2 flight nos | `outboundFlightNumber`, `returnFlightNumber` | `outbound_flight_number`, `return_flight_number` | `normalizeCanonicalFlightCodeToken(raw, "SV")` (`"739"` → `"SV739"`) |
| Desktop Leg 1 & 2 dates (`02JAN`) | `outboundDate`, `returnDate` | `outbound_date`, `return_date` | Anchor year from `departureLabel` (`Sat 02 Jan 2027`), handle Dec→Jan rollover |
| Desktop Leg 1 & 2 times (`01:35`) | `outboundTime`, `returnTime`, `*ArrivesNextDay` | `outbound_time`, `return_time`, `*_arrives_next_day` | Strict desktop `HH:MM`; compute next-day if `arr < dep` (e.g. `18:10–00:50` on `SV726`!) |
| Desktop Leg 1 & 2 baggage | `baggage`, `outboundBaggageKg`, `returnBaggageKg` | `baggage_allowance`, `outbound_baggage_kg`, `return_baggage_kg` | Preserve asymmetric `23 / 46` on `13` ROD TRAVEL Feb blocks |
| `data-ava_seats` / `data-tot_seats` | `seatsAvailable` (`totSeats` in metadata) | `vendor_reported_seats`, `total_seats` | Use `ava_seats` (`1..50`, sum `772`) |
| `data-price` / `data-adult_pkr` | `trueNetPkr.adult` | `net_adult_pkr` (`185000` / `190000`), `adult_price_pkr` (`+4000` default) | Verified net B2B (`commissionAppliedPkr: 0`) |
| `data-pchild` / `data-pinfant` (`1`) | `trueNetPkr.child = null`, `trueNetPkr.infant = null`, `infantPolicy = "on_call"` | `net_child_pkr = NULL`, `net_infant_pkr = NULL`, `child_price_pkr = 0`, `infant_price_pkr = 0` | **NEVER pass `1` PKR through!** |
| `data-pnr_1`, `data-sup` | **DISCARDED** | **NOT STORED** | Hard redaction (`SEC-02`, `CONST-SEC-03`) |

---

### 3. Subsystem 2 — On-Demand Live Sabre GDS + NDC Tool (`alsaboor_flights_search` — NEVER Cron-Synced!)

Per `AGENTS.md` ("On-Demand Live GDS/NDC Flight Search — NEVER Cron-Synced"), dynamic GDS/NDC fares are ephemeral, subject to Sabre Look-to-Book (`L2B`) ratios, and **MUST NEVER** run inside `npm run vendor:sync`. Instead, `alsaboor-mcp` exposes **4 strictly on-demand, read-only MCP tools** for live desk queries (Business/First Class, same-day, multi-city, or non-group dates):

| MCP Tool Name | Underlying Al-Saboor `/flights/*` Calls | Input Parameters | Structured JSON Output |
| :--- | :--- | :--- | :--- |
| **`alsaboor_flights_search`** | `POST /flights/init-search.php` (`302 snrd.php?s_id=N`) → `GET /flights/snrd.php?s_id=N` → `POST /flights/ajax_sabre_search.php` (`count_id=N`) | `tripType` (`oneway\|round_trip\|multi_city`), `cabin` (`Economy\|Business\|First-Class`), `legs: [{origin, destination, depDateIso}]`, `retDateIso?`, `adult`, `child`, `infant`, `branded?` (`true`), `includeAltDates?` (`false`) | `countId`, `itineraries[]` (`bkId`, `source: "gds"\|"ndc"`, `airlineCode`, `airlineName`, `pricePkr`, `stops`, `refundableCard`, `brandedFares[]`, `legs[]` [flightNo, from, to, dep, arr, duration, baggage]), optional `altDates7d[]` |
| **`alsaboor_flights_calendar`** | `GET /flights/ajax_calendar_fares.php` | `origin`, `destination`, `tripType` (`oneway\|round_trip`), `stage` (`dep\|ret`), `month` (`YYYY-MM`), `depDateIso`, `stayDays`, `cabin` | 31-day `sabre_ad7_multi` lowest-fare map (`minPricePkr`, `fares[date]: {pricePkr, airline, tier}`) |
| **`alsaboor_flights_fare_rules`** | `POST /flights/ajax_fare_rules.php` | `countId`, `bin`, `itIdx`, `fareId`, `forceLive?` (`false`) | Authoritative `Sabre Live Fare Rules` JSON (`brandName`, `rbds`, `fareBasis`, `penalties: {refundable, changeable, refundBefore/After, changeBefore/After}`, `taxRefundLines[]`, `validityNote`, `stayNote`) |
| **`alsaboor_flights_quote_detail`** | `GET /flights/booking_detail.php` | `countId`, `bkId`, `gds="sabre"`, `farebasic` | Exact itemized `baseFarePkr`, `taxesPkr`, `totalPkr`, per-segment terminals/operating carrier/RBD/hand & checked baggage/meal — **stops strictly BEFORE `thankyou.php`!** |

#### 3.1 Al Ramlah's 4-Portal On-Demand Live GDS/NDC Desk Matrix (Updated with Al-Saboor)
| Portal | GDS / NDC Backends | Cabins & Trip Types | 2FA Friction | PNR Hold / Issue | Unique Desk Advantage |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Al-Saboor (`alsaboorportal.com/flights/`)** | **Sabre GDS + Sabre NDC** (`SV`, `EK`, `QR`, `OV`, `XY`, `PK`, `WY`, `GF`, `EY`, `RJ`, `ET`, `X1`) | OW / RT / Multi-City · **Economy / Business / First-Class** | **ZERO 2FA!** | **Hold: ON** · Cancel/Issue: OFF | **ONLY Sabre GDS + Sabre NDC** portal, zero 2FA, 31-day `sabre_ad7_multi` JSON calendar, live Sabre fare rules, 3 direct `SV` NDC fares, built-in MRZ scanner |
| **TravelsNetwork.pk (`travelsnetwork.pk/Agent`)** | **6-Provider Travelport + Multi-NDC** (`SV`/`PK` direct NDC `-3%` base comm) | OW / RT / Multi-City · Economy / Premium / Business | **ZERO 2FA** | `10m` `SITO` Hold + `1Link PSID` | Server-netted `-3%` base commission on `SV`/`PK` + `1Link PSID` instant settlement |
| **KPT Travels (`b2b-kpttravels.com/flights/`)** | **Travelport GDS** | OW / RT / Multi-City · Economy / Premium / Business | Mandatory Google Auth TOTP (24h) | Desk request | Monthly Travelport calendar + backup Travelport pricing |
| **TFC Tours (`groups.tfctours.com/dashboard/flights`)** | **IATI 8 PCCs** | OW / RT · `ECONOMY` / `ECOHIGH` / `BUSINESS` / `PROMO` | Zero 2FA | Desk / wallet | Multi-PCC Turkish/European/Gulf fare inventory (`tfc_flights_search` MCP currently returns 0 captured APIs → manual UI) |

---

## Part C: Numbered Integration, Security & Operational Caveats (`ASB-GAP-01`–`ASB-GAP-12`)

| ID | Severity | Domain | Observed Live Ground Truth (`2026-12-28`) | Required Mitigation for `alsaboor_mcp` & `web/` |
| :-: | :---: | :--- | :--- | :--- |
| **`ASB-GAP-01`** | **P0** | **`1 PKR` Child/Infant Pricing Bug** | `43/43` Umrah blocks serialize `data-pchild="1"`, `data-child_pkr="1"`, `data-pinfant="1"`, `data-infant_pkr="1"`. Passing `1` into Al Ramlah would publish **`PKR 4,001`** retail child/infant tickets! | Coerce any child/infant net `< 5,000 PKR` strictly to `null` (`infantPolicy: "on_call"`) inside BOTH `alsaboor_mcp` AND `web/lib/validations/vendor-sync.ts`. |
| **`ASB-GAP-02`** | **P0** | **Mobile DOM Time Rounding (`43/43`)** | `/all-departure-umrah.php` duplicates `43` blocks into `43` desktop + `43` mobile `<article>`s; mobile rounds EVERY time to `HH00` (`01:35→0100`, `16:35→1600`). | Parse **strictly desktop articles** (`span.lap article.departure` with `data-sector !== "UMRAH GROUP"`) and assert `HH:MM` format with non-corrupted minutes. |
| **`ASB-GAP-03`** | **P0** | **Live Airline PNR & Supplier Leak (`SEC-02`)** | `43/43` blocks embed live 6-char Saudia PNRs (`data-pnr_1`) and wholesaler names (`IDARA AL HARMAIN PVT LTD`, `ROD TRAVEL`) in HTML. | Discard `data-pnr_1`, `data-pnr_2`, and `data-sup` before persistence/logging; never store raw HTML captures in repo or R2; add Al-Saboor + supplier names to `VENDOR_SCRUB_PATTERNS` (`CONST-SEC-03`). |
| **`ASB-GAP-04`** | **P0** | **Strict Sabre GDS On-Demand Isolation** | `/flights/*` runs live Sabre GDS + NDC queries (`1.15 MB`, `5.33s` latency) subject to Sabre L2B ratios and session slot churn. | **NEVER** invoke `/flights/*` inside `npm run vendor:sync`; gate `alsaboor_flights_*` strictly to manual on-demand agent queries with `>= 10s` spacing and hard read-only stop before `thankyou.php`. |
| **`ASB-GAP-05`** | **P0** | **E-111 `RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP` Gate** | `vendor-registry.ts:318` filters strictly on `supplierTier === "direct"` when mapping `resoldUpstreamAliases` to direct adapters. | Assign `supplierTier: "direct"` + `priorityRank: 22` + `resoldUpstreamAliases: ["alsaboor", "al-saboor", "alsaboorgroups", "portal_6a47f395cb7e30814815e0c7"]` so Al-Saboor cleanly supersedes SAER `portal_6a47f395` without beating KPT/UpSky/TravelNetwork on ties. |
| **`ASB-GAP-06`** | **P1** | **Bare Numeric Flight Numbers (`25/43`)** | All `24` `IDARA AL HARMAIN` blocks + `1` `ROD TRAVEL` block (`1018`) omit `SV` (`739/734`, `801/800`, `727/722`, `723/726`); `14` `ROD` blocks add a space (`SV 735`). | Normalize every flight code via `normalizeCanonicalFlightCodeToken(raw, "SV")` so `canonical_ticket_key` aligns 100% with SAER, UpSky, KPT, Travel Network, and MCT. |
| **`ASB-GAP-07`** | **P1** | **Asymmetric Feb Baggage (`13/43`)** | `13` Feb 2027 `ROD TRAVEL` blocks carry `23-KG` outbound / `46-KG` return (while `30` other blocks carry `46-KG` both ways). | Parse per-leg baggage into `outboundBaggageKg` (`23` vs `46`) and `returnBaggageKg` (`46`) independently; never copy leg 1 onto leg 2. |
| **`ASB-GAP-08`** | **P1** | **Sabre Card vs Live Fare Rules Refundability Drift** | On `OV 522/285`, `ajax_sabre_search.php` card indicated `refundable: false`, whereas `POST /flights/ajax_fare_rules.php` returned `penalties.refundable: true` (`Permitted (No Fee)`) + `8` refundable tax lines. | Always label search-card refundability as indicative and require `alsaboor_flights_fare_rules` (`Sabre Live Fare Rules`) before quoting refund/change terms to pilgrims. |
| **`ASB-GAP-09`** | **P1** | **Sabre Carrier-Name Typos & Interline Mislabeling** | `ajax_sabre_search.php` renders `"Qatar Ailine"` (typo on `QR` ×12), `"X1"` (code-only on `X1` ×2), and labels `ET` (`PK 303/ET 695/ET 402`) and `EK` (`PK 305/EK 2107/EK 805`) interlines as `"PIA"` (using leg-1 carrier!). | Map display airline names in `alsaboor_flights_search` from canonical IATA `validating_carrier` (`airlineCode`), never trusting the HTML card's `airlineName` text. |
| **`ASB-GAP-10`** | **P1** | **`/umrah_calculator.php` Authenticated `302` Loop** | `GET /umrah_calculator.php` returns `302 -> /agent-login.php?red=1` even with a live session. | Never hit `/umrah_calculator.php` as a health probe or sync endpoint; validate session state solely against `/all-departure-umrah.php` (`200` + `article.departure`). |
| **`ASB-GAP-11`** | **P2** | **EOL `PHP/5.6.40` & Session Fixation Hygiene (`SEC-01`, `SEC-03`)** | Pre-auth `PHPSESSID` is not rotated on login and omits `SameSite`; portal runs EOL PHP 5.6.40 on Hostinger `hcdn`. | Use a dedicated, isolated cookie jar per `alsaboor-mcp` instance (`0600` perms), refresh via clean cookie-less `GET /agent-login.php` on session expiry, and never share cookies across tools. |
| **`ASB-GAP-12`** | **P2** | **Debit ID (`PKR 0` Credit), `Cancel/Issue: OFF` & `Demo Bank`** | Account `3760` is a `Debit ID` (`PKR 0` balance/credit), Sabre `Cancel`/`Issue` are `OFF` (desk-assisted via `request.php?req=iss`), and `bank_id=16` is `Demo Bank | Mr Demo`. | Exclude `Demo Bank` (`#16`) from finance runbooks; document manual IBFT slip upload SLA (`/newusers/pay_payments.php`) and `max 5 seats` modal limit before first live booking. |

---

## Summary Integration Readiness Checklist (Future `/architect` Spec Trigger)

- **Add to `VENDOR_REGISTRY` today?** **NO** (strictly documentation audit scope; zero runtime code edits).
- **Recommended Next Spec (`Spec 0075` candidate)**: Onboard **`alsaboor_mcp` (`:8797`, Vendor #10)** as Al Ramlah's **10th scheduled drip-sync vendor** (`group_tickets` only, `1 GET / 45 min`, zero 2FA, superseding SAER `portal_6a47f395cb7e30814815e0c7` 1:1) **AND** enable the strictly **on-demand `alsaboor_flights_*` Sabre GDS + NDC toolset** for Al Ramlah's ticketing desk.
- **Cross-References**: See [`04-api-catalog/README.md`](04-api-catalog/README.md) (all `96` endpoints), [`04-api-catalog/sabre-gds-flights.md`](04-api-catalog/sabre-gds-flights.md) (complete Sabre GDS+NDC contracts), [`05-inferred-database-and-domain-model.md`](05-inferred-database-and-domain-model.md) (dual-engine ERD), [`09-master-reference-catalogs.md`](09-master-reference-catalogs.md) (24 banks, 169 airlines, 20 airports, 113 cities), and [`10-exhaustive-catalog-census-and-edge-cases.md`](10-exhaustive-catalog-census-and-edge-cases.md) (all 43 blocks, 50 Sabre itins, SAER proof & `ASB-EC-01..16`).
