# 08 — Clean-Room Clone Blueprint, `amaarshoaib_mcp` Sync Architecture & Integration Gap Audit (`amaarshoaibtoursportal.com`)

> **Part A** specifies a clean-room, production-hardened **Next.js 16 + PostgreSQL 16 (Drizzle ORM)** replica of Amaar Shoaib Tours' B2B portal (`https://amaarshoaibtoursportal.com` — Journey Online PHP/MySQL ERP + Agent1 Sabre GDS/NDC engine on Bluehost Shared Hosting), eliminating every critical security, authentication, pricing-swap, and NDC-corruption defect verified during our live read-only forensic capture (2026-12-28) (`69` sequential live requests, `avg = 2.82 req/min`, peak `4 req/60s`, `minGap = 14.55s`, `medianGap = 17.09s`, `0×429`, `0×403`, `0` write mutations, `0` retries).
> **Part B** delivers the complete **Engineering & Integration Blueprint for `amaarshoaib_mcp` (`C:\dev\amaarshoaib-mcp`, reserved port `:8799`, Vendor #12, `priorityRank: 26`, `supplierTier: "direct"`, docs-only unbuilt)** covering **ALL THREE** operational surfaces strictly separated:
> 1. **Scheduled Drip-Sync Umrah Group Tickets (`/umrah-group-booking.php` or `/all-departure-umrah.php` DESKTOP DOM ONLY)** — replacing **100% (`27 / 27`)** of TFC Tours' `amaar-shoaib` stream directly (completing **100% direct replacement of ALL 4 external TFC ticket feeds**: `upsky`, `al-haider`, `mct`, and `amaar-shoaib`!), recovering real Child (`PKR 181k–190k`) & Infant (`PKR 32k`) fares that TFC zeroes out, handling 3-leg `RUH` connecting returns (`SV:1022/736`), defeating `/airline-groups.php`'s swapped `data-price`/`data-category` wholesale trap & hardcoded `LHE-JED-LHE` sector bug, guarding `AG-1230`'s Child > Adult inversion, and stripping live `data-pnr_1`, `data-adult_pkr`, and `ALTAQWA TRAVELS` in RAM!
> 2. **On-Demand Live Sabre GDS Tool (`amaarshoaib_flights_search` — EDIFACT GDS ONLY, NEVER Cron-Synced!)** — making Amaar Shoaib our **5th live GDS/NDC portal (zero 2FA!)** while **filtering out or forcing `booking_detail.php` re-pricing + cabin assertion on all `26` Sabre NDC offers** to defeat `snrd.php`'s catastrophic partial-price (`PKR 45,852` vs real `PKR 221,792`) & Business-in-Economy cabin bug, plus fixing the `+2h` timezone duration bug — benchmarked directly against [Al-Saboor's cleaner `PHP 8.5` Sabre GDS+NDC engine](../alsaboor/08-clone-blueprint-and-sync-mapping.md).
> 3. **Daily Calculator Reference Capture (`/umrah_calculator.php` + `/trate.php`)** — persisting live **Umrah Visa `SAR 485 buy / SAR 500 sell`** and **Sharing Bus (`jed mak med mak jed`) `SAR 65 buy / SAR 85 sell`** benchmarks into `vendor_catalog_rates`.
> **Part C** maps `amaarshoaib_mcp` onto `VENDOR_REGISTRY`, Drizzle `suppliers` / `vendor_sync_items` / `group_tickets` / `vendor_catalog_rates`, and enumerates **`14` concrete integration, security, and operational caveats (`AST-GAP-01`–`AST-GAP-14`)**.

---

## Part A: Clean-Room Clone Blueprint (Next.js 16 + PostgreSQL 16 Hardened Replica)

### 1. Structural Defects Remediated from `amaarshoaibtoursportal.com`

| Defect ID | Severity | Observed Live Flaw (`2026-12-28`) | Clean-Room Hardened Remediation |
| :---: | :---: | :--- | :--- |
| **`AST-SEC-01`** | **CRITICAL** | Missing PHP `exit;` after `header("Location: agent-login.php")` leaks full **`288,895 B`** inventory on unauth `GET /airline-groups.php` (`27` blocks + `ALTAQWA TRAVELS` + wholesale costs) and **`23,089 B`** shell on unauth `GET /newusers/user_ledger.php`. | Enforce authentication in Next.js App Router server middleware / `requireAgentSession()` returning `401`/`302` with `0 B` body before executing any DB query or RSC render. |
| **`AST-SEC-02` & `AST-SEC-07`** | **CRITICAL** | `27/27` group blocks leak live 6-char Saudia `data-pnr_1`, wholesale `data-adult_pkr`, and `ALTAQWA TRAVELS` (`agentId=53`); calculator leaks `SAR 485` visa buy & `SAR 65.00` bus wholesale in DOM/`/trate.php`. | Isolate `pnr_1`, wholesale cost columns, and upstream wholesaler IDs into `super_admin`-only projections; serialize strictly selling prices into B2B agent DTOs; release PNR solely after confirmed payment (`CONST-DOM-09`). |
| **`AST-SEC-03` & `AST-SEC-05`** | **HIGH** | Session Fixation (`PHPSESSID` `5aab692f2c5b` unchanged on login), **`0` cookie flags** (`HttpOnly=false, Secure=false, SameSite=none`), **Grade F (`0/6`)** headers, zero 2FA/CAPTCHA/CSRF, soft-404 `.htaccess` rewrite, `/newusers/index.php` HTTP `500`. | Better Auth with mandatory session rotation on login, `HttpOnly; Secure; SameSite=Lax`, Grade-A HSTS/CSP/XFO/nosniff/RP/PP headers, CSRF protection, Turnstile on registration, strict `404` on unknown routes, and typed Drizzle queries. |
| **`AST-SEC-04`** | **HIGH** | `/make-booking.php` posts `adult_price`, `child_price`, `infant_price`, `agent_id`, `pnr_1` as editable hidden inputs; JS wrongly deducts infants from seats & prints `Thu 01 Jan 1970 05:00` hold deadline. | Recompute all fares, `Adults + Children` seat occupancy (`Infants = 0` seats), and ISO UTC hold expiry strictly server-side inside a `SELECT ... FOR UPDATE` transaction. |
| **`AST-SEC-06` & NDC Bugs** | **CRITICAL / MED** | `7`-agency white-label contamination (`agent1.pk` live JS execution inside `/flights/*`, `113` `faizantravels.pk` GIFs, `razzartravel.com`/`aryantravelagency.com` redirects); `snrd.php` renders partial/tax NDC prices (`PKR 45k` vs real `221.8k` Business) and `+2h` wrong durations. | Self-host 100% of JS/CSS/images with strict CSP `script-src 'self'`; parse Sabre NDC `TotalAmount` (never tax sub-node), filter offers strictly by requested `cabin`, and compute leg durations in UTC (`arrUtc - depUtc`). |

```mermaid
flowchart TD
    AUTH["Next.js 16 + Better Auth\n(Rotated HttpOnly; Secure; SameSite=Lax Session\nGrade-A CSP/HSTS · Zero 302 Body Leaks · Strict 404)"] --> PORTAL["Unified Self-Hosted B2B Portal\n(Zero External Agency JS/Redirects)"]

    PORTAL --> GRP["Group Tickets API\n(Canonical Desktop JSON · Exact Selling Price\nLeg-Derived Sector · 2/3-Leg Segments · Server-Only PNR/Cost)"]
    PORTAL --> CALC["Umrah Land Reference API\n(Selling SAR Visa & Bus Only · Wholesale Cost Admin-Only)"]
    PORTAL --> GDS["On-Demand Sabre GDS + Validated NDC API\n(Verified TotalAmount · Cabin Assertion · UTC Duration)"]

    GRP & CALC & GDS --> PG[("PostgreSQL 16 (Drizzle ORM)\ngroup_allotments · group_legs · group_secrets\ncalc_visas · calc_transport · sabre_pnrs · ledger · banks")]
```

---

## Part B: `amaarshoaib_mcp` (`:8799`, Vendor #12) Engineering & Sync Integration Blueprint

### 1. Strategic Commercial Verdict: Completing 100% Direct Replacement of ALL 4 External TFC Ticket Feeds!

Offline mathematical cross-matching against all `10` audited peer ecosystems confirms a **milestone supply-chain breakthrough**:

| Strategic Dimension | Verified Live Ground Truth (`2026-12-28`) | Direct Impact on Al Ramlah Travels (`web/`) |
| :--- | :--- | :--- |
| **100% TFC `amaar-shoaib` Elimination (`4/4` External TFC Feeds Replaced!)** | **`27 / 27` (`100.0%`)** exact integer ID matches (`1215–1286`) & **`27 / 27` (`100.0%`)** exact `+0 PKR` adult pass-through against TFC Tours' `amaarShoaib` (`source="amaar-shoaib"`), with `25/27` identical live seats (`±1` on `1286`/`1223` across 8.5h). | Alongside `upsky_mcp` (`upsky`), candidate `alhaider_mcp` (`al-haider`), and candidate `mct_mcp` (`mct`), onboarding **`amaarshoaib_mcp` (`:8799`)** completes **100% direct replacement of ALL 4 external TFC Tours group-ticket sources** — turning `tfc_mcp` tickets into pure `E-111` `backup_standby`! |
| **Recovers Real Child (`181k–190k`) & Infant (`32k`) Fares** | TFC zeroes out `childPrice = 0` and `infantPrice = 0` on all `27` `amaar-shoaib` blocks. Direct portal exposes real Child (`PKR 181,000–190,000`, `0` sentinel bug!) and flat Infant (`PKR 32,000`) fares plus true total allocations (`536` seats). | Unlocks instant, accurate family pricing on Al Ramlah's public `/group-tickets` board (families with children & infants see exact PKR fares instead of `"On Call"`!) while still handling `AG-1230`'s Child > Adult inversion safely. |
| **SAER.PK Unsolved Portals Formally Disproved (`0 / 27`)** | **`0 / 27`** ID matches, **`0 / 27`** exact flight matches, and **`0 / 27`** outbound matches on BOTH remaining unsolved SAER portals (`portal_6a47f417cb7e30814815e0c9` & `portal_6a5f38a5649a787125d1f929`). | Cleanly closes the Amaar-Shoaib-in-SAER hypothesis (SAER remains `5 / 7` solved = `88.0%` / `606 / 689` tickets); zero SAER `portal_*` alias should be added to `amaarshoaib_mcp`'s `resoldUpstreamAliases`! |
| **Zero-2FA 1-GET Footprint + 5th Live GDS Backup** | Zero 2FA, zero login CAPTCHA, `1` single GET (`/umrah-group-booking.php`, `317 KB`, `~1.33 req/hr`) captures **100%** of group tickets; `/flights/` adds a zero-2FA **Sabre EDIFACT GDS backup** matching Al-Saboor to the exact rupee (`OV:522/285 = PKR 115,919`). | Minimal scraping footprint (`1 GET / 45m`), zero Bluehost `409` friction (do NOT hit `/contact-us.php`!), plus live `SAR 485/500` Umrah Visa & `SAR 65/85` bus benchmark tracking. |

---

### 2. Subsystem 1 — Scheduled Drip-Sync Group Tickets (`amaarshoaib_mcp` Phase 1)

#### 2.1 Pure-HTTP Architecture (`C:\dev\amaarshoaib-mcp`, `127.0.0.1:8799`, `x-amaarshoaib-token`)
Reuses `~80%` of our pure-HTTP Journey Online MCP template (`upsky-mcp` / `kpttravels-mcp` / planned `alsaboor-mcp`) with **zero Chrome/CDP** and **zero 2FA**:

| Module | Implementation Specification |
| :--- | :--- |
| **`src/site/session.ts`** | 2-step pure-HTTP login: (1) `GET /agent-login.php` to mint fresh `PHPSESSID` (stored `0600` in `~/.amaarshoaib-mcp/session.enc`, pinned strictly to `https://amaarshoaibtoursportal.com` since upstream omits `HttpOnly; Secure; SameSite`!); (2) `14–20s` jitter → `POST /agent-login.php` with `csemail`, `cspass`, `login_btn` (**NO `ag_code` field!**) and `redirect: "manual"`, asserting `302 Location: index.php`. **Health Probe**: Always validate session strictly on `/umrah-group-booking.php` (never `/newusers/index.php` [`500` crash], never `/contact-us.php` [`409` Bluehost JS gate], never `/airline-groups.php` [leaks body on `302`!]). |
| **`src/site/tickets.ts`** | **Single-GET Cadence (`09:00–23:00 PKT`, every `45 min`, `concurrency = 1`)**: Fetch **`GET /umrah-group-booking.php`** (`317 KB`, **PREFERRED**) — or fallback **`GET /all-departure-umrah.php` DESKTOP DOM ONLY** (`476 KB`). **STRICTLY BANNED SOURCES**: NEVER fetch `/airline-groups.php` (swapped `data-price`/`data-category` trap + unauth `302` leak); NEVER parse `.one-third` mobile DOM (`:00` time rounding on `27/27`); NEVER fetch `/compact_view.php` (missing price/baggage/fixid); NEVER poll empty OW/package/hotel pages (`0` rows / soft-404). |
| **`src/site/pacing.ts`** | `concurrency = 1`, `14–20s` inter-request jitter, **`0` retries + `60 min` `cooldown.json`** on any `403`, `409` (`humans_21909`), `429`, `5xx`, or login redirect (`CONST-SYNC-02`). |

#### 2.2 Seven Mandatory Normalization & Guardrail Invariants (Zero Corrupt Data!)

Every parsed row from `/umrah-group-booking.php` (or `/all-departure-umrah.php` desktop DOM) MUST satisfy all **7 invariants** before emitting an `AlRamlahVendorSyncTicketV2` record (`schemaVersion: "al-ramlah-vendor-sync/v2.1"`):

1. **Desktop DOM Exclusivity & Deduplication by `data-fixid`**:
   - On `/umrah-group-booking.php`, each row emits `2` hidden `.booknow` buttons (`54` buttons for `27` unique blocks) — deduplicate strictly by integer `fixid` (`1215–1286`), pairing each `.booknow` button with its desktop row's exact `HH:MM` legs and baggage.
   - If using `/all-departure-umrah.php` fallback, select **ONLY** desktop articles (excluding `.one-third` mobile cards where `data-sector="UMRAH GROUP"` and every minute is truncated to `00`!).
   - Assert regex `^(?:[01]\d|2[0-3]):[0-5]\d$` on every leg's `depTime` and `arrTime`.
2. **True Selling Price Extraction (Defeating `/airline-groups.php` Swap Trap)**:
   - Read selling prices strictly from `.booknow` `data-price` (adult), `data-pchild` (child), and `data-pinfant` (infant) on `/umrah-group-booking.php` or `/all-departure-umrah.php`.
   - **Cross-check assertion**: Reject/quarantine if parsed from `/airline-groups.php` where `<article data-price>` holds wholesale cost (`185k` on `AG-1230`, `177k` on `AG-1286`) instead of selling price (`179.5k`, `185k`).
3. **Leg-Derived Sector Computation (Defeating Hardcoded `data-sector="LHE-JED-LHE"` Bug!)**:
   - **NEVER** trust `data-sector` (hardcoded to `"LHE-JED-LHE"` even on all `3` Multan blocks `AG-1249`, `AG-1248`, `AG-1217`!).
   - Derive `originCode = legs[0].origin` (`LHE` or `MUX`), `destinationCode = legs[0].dest` (`JED`), and `sector = "${originCode}-${destinationCode}-${legs[legs.length - 1].dest}"` (`LHE-JED-LHE` ×24, `MUX-JED-MUX` ×3).
4. **3-Leg Connecting Return Support via `RUH` (`AG-1284`, `AG-1273`, `AG-1272`)**:
   - Normalize flight codes by stripping colons (`SV:737 → SV737`, `SV:1022 → SV1022`, `SV:736 → SV736`).
   - When `legs.length === 2`: `isDirect = true`, `stopsCount = 0`, `viaAirportCode = null`, `outboundFlightNumber = legs[0].flightNoNorm`, `returnFlightNumber = legs[1].flightNoNorm`.
   - When **`legs.length === 3`** (`LHE-JED` + `JED-RUH` + `RUH-LHE`): set **`isDirect = false`**, **`stopsCount = 1`**, **`viaAirportCode = "RUH"`** (`legs[1].dest`), `returnFlightNumber = "SV1022/SV736"`, `returnDate = legs[1].dateIso`, `returnTime = legs[1].depTime`, and serialize all `3` legs verbatim into **`group_tickets.segments_json`**!
   - **Time-Typo Guard (`AG-1284` Leg 3)**: Leg 3 `SV:736 02MAR RUH-LHE` lists `18:55 → 18:45` (arrival before departure); emit a structured warning flag (`AST-EC-06`) and avoid setting spurious `returnArrivesNextDay = true` unless flight duration crosses midnight naturally (`depTime > arrTime` on overnight `SV:737 21:15 → 00:55`).
5. **Real Child (`181k–190k`) & Infant (`32k`) Fares + `AG-1230` Child > Adult Inversion Guard**:
   - Emit real `trueNetPkr.child` (`181,000–190,000`) and `trueNetPkr.infant` (`32,000`, `infantPolicy: "fixed_pkr"`).
   - **Inversion Guard (`AG-1230`: Adult `179,500`, Child `183,000`)**: If `sellChild > sellAdult`, **clamp `effectiveChildNetPkr = Math.min(sellChild, sellAdult)`** (or preserve exact `sellChild` in `metadataJson` while clamping retail `childPricePkr <= adultPricePkr` with an audit warning `child_exceeds_adult_clamped`) so pilgrims are **never** quoted a child ticket more expensive than an adult ticket on the public storefront!
6. **Asymmetric Per-Leg Baggage Parsing (`AG-1230` `23/46-KG` vs `26/27` `46/46-KG`)**:
   - Parse outbound (`legs[0].baggage`) and return (`legs[legs.length - 1].baggage`) independently: `AG-1230` → `outboundBaggageKg: 23, returnBaggageKg: 46`; remaining `26` blocks → `46 / 46`.
7. **Zero-Persistence RAM Stripping of PNR, Wholesale Cost & Supplier (`AST-SEC-02`, `CONST-SEC-03`)**:
   - **IMMEDIATELY DROP IN RAM** before persistence, caching, or logging: `data-pnr_1`, `data-pnr_2`, `data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`, and `data-sup` (`ALTAQWA TRAVELS`). Tag `upstreamSource: "amaarshoaib-direct"` cleanly; never store raw portal HTML or PNRs anywhere!

---

### 3. Subsystem 2 — On-Demand Live Sabre GDS Tool (`/flights/` — EDIFACT GDS ONLY, NEVER Cron-Synced!)

Per `AGENTS.md` ("On-Demand Live GDS/NDC Flight Search — NEVER Cron-Synced"), `/flights/*` MUST NEVER run inside `npm run vendor:sync`. Instead, `amaarshoaib-mcp` exposes strictly on-demand, read-only desk tools with **mandatory NDC safety gating**:

| MCP Tool Name | Underlying Calls (`/flights/*`) | Mandatory Safety & Parsing Rules |
| :--- | :--- | :--- |
| **`amaarshoaib_flights_search`** | `POST /flights/loading.php` → `POST /flights/find-flight.php` → `GET /flights/snrd.php?s_id=N` | **1. Bypass Broken Autocomplete**: Pass explicit IATA codes (`LHE`, `JED`, `MED`, `RUH`, `DXB`, etc.) — never rely on broken `ajax_airlines.php` (`dd=0` returns `[]`).<br>**2. EDIFACT GDS ONLY BY DEFAULT (`includeNdc: false`)**: Return ONLY `bk_id` ending in `_Sabre` (`24` clean itineraries, accurate fares `PKR 115,919–241,049`). **NEVER display raw `snrd.php` NDC prices (`_NDC`)!**<br>**3. Optional Verified NDC Mode (`includeNdc: true`)**: If an operator explicitly requests NDC offers (e.g., direct Saudia `SV`), the tool MUST sequentially call `GET /flights/booking_detail.php?count_id=N&bk_id=..._NDC` (`>= 14s` pacing, max `3` offers) to **re-price (`Total Amount`) AND assert `class_cabin[]` matches requested cabin** (rejecting `C(I)` Business cards on Economy searches!).<br>**4. Fix `+2h` Duration Bug**: Recompute elapsed flight time from segment timestamps + airport IANA timezone offsets (`Asia/Karachi UTC+5` vs `Asia/Riyadh UTC+3`), discarding `snrd.php`'s naive subtraction (`14h35m` → true `12h35m`; `05h40m` → true `03h40m`). |
| **`amaarshoaib_flights_quote_detail`** | `GET /flights/booking_detail.php?count_id=N&bk_id=...` | Returns authoritative `totalPkr`, true `totalDuration`, per-segment `class_cabin`/`sub_class` (`Y(H)` vs `C(I)`), `baggage`, `meal`, `FareBasisCode[]` (EDIFACT) or `trxID`/`offers_id` (NDC) — **hard stop BEFORE `thankyou.php` / `thankyou_ndc.php`!** |

#### 3.1 Direct Head-to-Head: Amaar Shoaib vs. Al-Saboor Sabre GDS+NDC Engine
| Capability | [Al-Saboor (`/flights/` — Gondal Viaggi `PHP 8.5`)](../alsaboor/08-clone-blueprint-and-sync-mapping.md) | Amaar Shoaib (`/flights/` — Agent1/Journey Online) | Desk Winner |
| :--- | :--- | :--- | :---: |
| **Sabre EDIFACT GDS Pricing** | Clean & exact (`OV:522/285 = PKR 115,919`) | **Identical to the exact rupee** (`OV:522/285 = PKR 115,919`) | **Tie (Backup)** |
| **Sabre NDC Pricing (`SV`/`EK`/`QR`)** | **CLEAN & ACCURATE** (`SV:737` Economy `PKR 152,366`, `SV:739/735` `221,792`) | **BROKEN on `snrd.php`** (`45,852` displayed vs `221,792` `Business Basic C(I)` on `booking_detail.php`!) | **Al-Saboor** |
| **Duration Calculation** | Accurate timezone-aware durations | **`+2h` naive wall-clock bug** on `snrd.php` | **Al-Saboor** |
| **31-Day Calendar & Live Fare Rules** | `GET ajax_calendar_fares.php` (`sabre_ad7_multi` JSON) + `POST ajax_fare_rules.php` + ±3d strip + MRZ OCR | **None** (`ajax_sabre_alt_date_find_flight.php` disabled; no calendar JSON, no fare rules, no MRZ OCR) | **Al-Saboor** |
| **Third-Party Script Safety** | Clean self-hosted `gv-*` bundle | Executes external JS from `agent1.pk` + `113` `faizantravels.pk` GIFs + `razzartravel`/`aryantravelagency` redirects | **Al-Saboor** |
| **Recommended Desk Priority** | **Primary Sabre GDS + NDC Desk Engine** (zero 2FA) | **Secondary EDIFACT-Only Sabre Fallback** (zero 2FA; use only if Al-Saboor is unavailable!) | — |

#### 3.2 Updated 5-Portal On-Demand Live GDS/NDC Desk Matrix
| Portal | GDS / NDC Backends | Cabins & Trip Types | 2FA | Recommended Desk Role |
| :--- | :--- | :--- | :-: | :--- |
| **1. Al-Saboor (`alsaboorportal.com/flights/`)** | **Sabre GDS + Clean Sabre NDC** | OW / RT / Multi-City · Economy / Business / First | **Zero** | **Primary Sabre GDS + NDC** (31d JSON calendar + live fare rules + `Hold: ON`) |
| **2. TravelsNetwork.pk (`travelsnetwork.pk/Agent`)** | **6-Provider Travelport + Multi-NDC** | OW / RT / Multi-City · Economy / Premium / Business | **Zero** | **Primary Travelport + Direct `SV`/`PK` NDC (`-3%` base comm)** + `10m` `SITO` hold |
| **3. KPT Travels (`b2b-kpttravels.com/flights/`)** | **Travelport GDS** | OW / RT / Multi-City · Economy / Premium / Business | TOTP 2FA | Backup Travelport GDS + monthly calendar |
| **4. TFC Tours (`groups.tfctours.com/dashboard/flights`)** | **IATI 8 PCCs** | OW / RT · `ECONOMY` / `ECOHIGH` / `BUSINESS` / `PROMO` | **Zero** | Multi-PCC Turkish/European/Gulf fare inventory (manual UI) |
| **5. Amaar Shoaib (`amaarshoaibtoursportal.com/flights/`)** | **Sabre EDIFACT GDS** *(filter out broken NDC!)* | OW / RT / Multi-City · Economy / Business / First | **Zero** | **Zero-2FA Sabre EDIFACT Fallback** (never trust `snrd.php` NDC prices!) |

---

### 4. Subsystem 3 — Daily Calculator Reference Rate Capture (`/umrah_calculator.php` + `/trate.php`)

Unlike Al-Saboor (whose `/umrah_calculator.php` loops `302`), Amaar Shoaib's calculator is **live** and provides clean **SAR land-component reference rates** (`1` GET + `1` POST once per day = `2 req/24h`) mapped directly into Drizzle `vendor_catalog_rates` (`web/db/schema/suppliers.ts`):
- **Umrah Visa (`rateKind: "umrah_visa"`, `vendorRef: "ast-visa-1"`)**: Selling **`500 SAR`** (strip wholesale `485 SAR` from non-`super_admin` views; `currency: "SAR"`).
- **Sharing Bus (`rateKind: "transport_route"`, `vendorRef: "ast-bus-1-jed-mak-med-mak-jed"`)**: Route `"jed mak med mak jed"`, Selling **`85 SAR`** (strip wholesale `65.00 SAR` from non-`super_admin` views; `currency: "SAR"`).

---

## Part C: Proposed `VENDOR_REGISTRY`, Drizzle Mapping & Integration Gap Audit (`AST-GAP-01`–`AST-GAP-14`)

### 1. Proposed Vendor #12 `VENDOR_REGISTRY` Entry (Future `/architect` Spec Only — Zero Code Edits Today)

```ts
// Proposed 12th entry (Vendor #12) in web/lib/domain/vendor-registry.ts (DO NOT EDIT TODAY — future spec + Drizzle enum migration)
{
  key: "amaarshoaib",
  runnerKey: "amaarshoaib",
  adapter: "amaarshoaib_mcp",         // requires `ALTER TYPE vendor_adapter ADD VALUE 'amaarshoaib_mcp'`
  slug: "amaarshoaib",
  name: "Amaar Shoaib Tours & Travels (Pvt) Ltd",
  shortLabel: "Amaar Shoaib MCP",
  codePrefix: "AST",
  defaultPort: 8799,                  // :8788..:8795 registered; :8796 alhaider, :8797 alsaboor, :8798 mct, :8799 amaarshoaib
  mcpDirName: "amaarshoaib-mcp",
  mcpHomeDirName: ".amaarshoaib-mcp",
  tokenHeader: "x-amaarshoaib-token",
  healthName: "amaarshoaib-mcp",
  exportMethod: "exportAlramlah",
  supplierTier: "direct",             // Required for E-111 RESOLD_UPSTREAM_DIRECT_ADAPTER_MAP vs TFC `amaar-shoaib`!
  priorityRank: 26,                   // Direct tier — behind registered (10..20) & candidates ALH(17)/ASB(22)/MCT(24); beats SAER(35) & TFC(50)
  defaultPriceBasis: "b2b_net",       // Verified 0 portal commission (homepage "Upto 5% OFF" is static marketing image only)
  supportsCommissionDeduction: false,
  commissionScope: "none",
  defaultCommissionDeductionPkr: 0,
  defaultTicketUmrahCommissionDeductionPkr: 0,
  defaultTicketOtherCommissionDeductionPkr: 0,
  seatFulfillmentMode: "held_allotment",
  bankSettlementReady: true,          // 1 real bank account (Meezan Bank Gulberg Lahore; exclude `ALL BANKS` zeros placeholder #2)
  holdPolicySummary:
    "Manual IBFT to Meezan Bank (Gulberg Lahore) + deposit slip upload via /newusers/pay_payments.php (0 Cr ledger balance; confirm live hold TTL with desk because /make-booking.php renders epoch 1970).",
  requiresPortal2fa: false,           // Zero 2FA / zero CAPTCHA
  defaultAutoPublishPackages: false,  // 0 live packages (soft-404)
  defaultAutoPublishTickets: true,    // 27 live Saudia Umrah blocks (real Child & Infant fares!)
  defaultSeedIsActive: false,         // Paused by default (`CONST-SYNC-01`)
  defaultUmrahMarkupPkr: 20_000,
  defaultTicketMarkupPkr: 4_000,
  resoldStagingScopes: [],
  prefixTokens: ["ast", "amaarshoaib", "amaar", "ammar"],
  resoldUpstreamAliases: [
    "amaar-shoaib",
    "amaarshoaib",
    "amaar_shoaib",
  ],                                  // Auto-stages 100% (27/27) of TFC `amaar-shoaib` stream! (NO SAER alias — 0/27 in SAER!)
}
```
- **Brand Scrubbing (`VENDOR_SCRUB_PATTERNS`)**: Add `amaarshoaib: ["amaar\\s+shoaib(?:\\s+(?:tours?(?:\\s*(?:&|and)\\s*travels?)?|travels?))?", "ammar\\s+shoaib", "amaarshoaibtoursportal(?:\\.com)?", "al[-\\s]?taqwa\\s+travels?"]` so neither Amaar Shoaib nor upstream `ALTAQWA TRAVELS` leaks into public RSC/JSON-LD or `staff` Studio views (`CONST-SEC-04`, `CONST-SEO-03`).

### 2. Exact Field-to-Drizzle Mapping (`web/db/schema/packages.ts` & `suppliers.ts`)

| Amaar Shoaib Source Field (`/umrah-group-booking.php`) | `AlRamlahVendorSyncTicketV2` Field | Al Ramlah `group_tickets` Column | Mandatory Transformation |
| :--- | :--- | :--- | :--- |
| `data-fixid` (`1215..1286`) | `vendorExternalRef` | `vendor_external_ref` (`"ast-tix-1230"`) | Deduplicate `2` hidden `.booknow` buttons per row by `fixid` |
| `data-group_cat` (`UMRAH GROUP`) | `category` | `category` (`"umrah"`), `is_round_trip` (`true`) | Constant `"umrah"` |
| Desktop `legs[0].origin` / `legs[0].dest` / `legs[last].dest` | `originCode`, `destinationCode`, `sector` | `origin_code`, `destination_code`, `sector` | **Derive strictly from legs** (`LHE-JED-LHE` ×24, `MUX-JED-MUX` ×3); IGNORE `data-sector`! |
| `data-airline` (`SAUDI ARABIAN AIRLINES`) | `airlineIataCode: "SV"`, `airlineName: "Saudia"` | `airline_id` (`SV`), `airline_name_snapshot` (`"Saudia"`) | Normalize carrier |
| Desktop legs (`2` or `3` legs) | `outboundFlightNumber`, `returnFlightNumber`, `isDirect`, `stopsCount`, `viaAirportCode`, `segmentsJson` | Matching columns on `group_tickets` | Strip colons (`SV:737→SV737`); for `3`-leg `RUH` blocks (`1284`, `1273`, `1272`): `isDirect=false, stopsCount=1, viaAirportCode="RUH", returnFlightNumber="SV1022/SV736"` |
| Desktop `depTime` / `arrTime` | `outboundTime`, `returnTime`, `*ArrivesNextDay` | Matching columns on `group_tickets` | Strict `HH:MM`; guard `AG-1284` leg-3 `18:55→18:45` typo |
| Desktop leg baggage | `outboundBaggageKg`, `returnBaggageKg`, `baggage` | `outbound_baggage_kg`, `return_baggage_kg`, `baggage_allowance` | `23 / 46` on `AG-1230`, `46 / 46` on `26/27` |
| `data-ava_seats` / `data-tot_seats` | `seatsAvailable` / `totalSeats` | `vendor_reported_seats`, `total_seats` | `357` avail / `536` total |
| `.booknow` `data-price` / `data-pchild` / `data-pinfant` | `trueNetPkr.{adult,child,infant}`, `infantPolicy: "fixed_pkr"` | `net_adult_pkr`, `net_child_pkr`, `net_infant_pkr`, retail prices (`+4,000` default) | Clamp `child <= adult` on `AG-1230` (`183k > 179.5k`); real `32,000 PKR` infant! |
| `data-pnr_1`, `data-adult_pkr`, `data-sup` | **DISCARDED IN RAM** | **NOT STORED** | Hard redaction (`AST-SEC-02`, `CONST-SEC-03`) |

### 3. Numbered Integration, Security & Operational Caveats (`AST-GAP-01`–`AST-GAP-14`)

| ID | Severity | Domain | Observed Live Ground Truth (`2026-12-28`) | Mandatory Mitigation |
| :-: | :---: | :--- | :--- | :--- |
| **`AST-GAP-01`** | **P0** | **Swapped `data-price` / `data-category` on `/airline-groups.php`** | `/airline-groups.php` puts wholesale `adult_pkr` (`185k` on `1230`, `177k` on `1286`) in `data-price` and selling price (`179500,`, `185000,`) in `data-category`. | **BANNED from scraper!** Always parse `/umrah-group-booking.php` (or `/all-departure-umrah.php` desktop DOM) where `.booknow data-price` is verified selling price. |
| **`AST-GAP-02`** | **P0** | **Hardcoded `data-sector="LHE-JED-LHE"` on `MUX` Blocks** | All `3` Multan blocks (`AG-1249`, `1248`, `1217`) emit `data-sector="LHE-JED-LHE"` because the sector table only has `id=4`. | Derive `originCode`, `destinationCode`, and `sector` strictly from desktop leg routes (`SV:801 MUX-JED` / `SV:800 JED-MUX`). |
| **`AST-GAP-03`** | **P0** | **Mobile DOM `:00` Time-Rounding Bug (`27/27`)** | `.one-third` mobile cards truncate ALL minutes (`21:15→2100`, `00:55→0000`, `17:15→1700`, `23:55→2300`). | Parse **desktop DOM ONLY** (`/umrah-group-booking.php` preferred) and assert exact `HH:MM` format. |
| **`AST-GAP-04`** | **P0** | **Severe Sabre NDC Partial-Price & Cabin Leak on `snrd.php`** | All `26` NDC cards display partial/tax fares (`SV:739 = PKR 45,852`, `EK:625 = 22,109`); `booking_detail.php` reveals `SV:739` is **`PKR 221,792` `Business Basic C(I)`** on an Economy search! | Restrict `amaarshoaib_flights_search` to **EDIFACT GDS (`_Sabre`) ONLY** by default; require `booking_detail.php` re-price + cabin check for any NDC quote. |
| **`AST-GAP-05`** | **P0** | **`27/27` Live PNR, Wholesale Cost & `ALTAQWA TRAVELS` Leak** | Every block exposes `data-pnr_1` (6-char SV PNR), `data-adult_pkr`, and `ALTAQWA TRAVELS` (`agentId=53`). | Strip all three in RAM immediately on parse; add `amaarshoaib` + `altaqwa` to `VENDOR_SCRUB_PATTERNS`. |
| **`AST-GAP-06`** | **P0** | **Strict On-Demand Isolation for `/flights/*`** | Live Sabre searches take `6.18s` (`1.22 MB`) and affect Sabre Look-to-Book ratios. | **NEVER** call `/flights/*` inside `npm run vendor:sync`; keep strictly on-demand for desk agents. |
| **`AST-GAP-07`** | **P1** | **`AG-1230` Child > Adult Fare Inversion (`183k > 179.5k`)** | Distress discount lowered Adult to `179,500` while leaving Child at `183,000` (`+3,500 PKR` inversion). | Clamp `effectiveChildNetPkr = Math.min(sellChild, sellAdult)` with structured `child_exceeds_adult_clamped` warning. |
| **`AST-GAP-08`** | **P1** | **3-Leg Connecting Returns via `RUH` & `AG-1284` Time Typo** | `AG-1284`, `1273`, `1272` fly `LHE-JED` + `JED-RUH` (`SV:1022`) + `RUH-LHE` (`SV:736`); `AG-1284` leg 3 prints `18:55 → 18:45`. | Set `isDirect: false, stopsCount: 1, viaAirportCode: "RUH"`, populate `segmentsJson`, and flag `arr < dep` typos as warnings. |
| **`AST-GAP-09`** | **P1** | **Unauth `302` Body Leaks & Zero Cookie Security Flags (`AST-SEC-01`, `03`)** | `/airline-groups.php` (`288.9 KB`) and `/newusers/user_ledger.php` (`23.1 KB`) leak bodies on `302`; `PHPSESSID` has `0` flags & Session Fixation. | Store `PHPSESSID` exclusively in `0600` isolated MCP store pinned to `https://`; verify auth strictly via `200` on `/umrah-group-booking.php` (never rely on `302` body size!). |
| **`AST-GAP-10`** | **P1** | **`+2h` Timezone Duration Bug & Broken Airport Autocomplete on `/flights/`** | `snrd.php` subtracts local wall clocks (`14h35m` vs `12h35m`); `ajax_airlines.php` (`dd=0`) returns `[]` for `JED`/`Jeddah`. | Recompute durations using UTC offsets and supply IATA codes directly from our canonical airport table. |
| **`AST-GAP-11`** | **P1** | **Bluehost `409` Anti-Bot Gate (`/contact-us.php`) & `/newusers/index.php` `500`** | `/contact-us.php` returns `409` (`humans_21909=1`); `/newusers/index.php` returns `500` mid-HTML. | Never probe `/contact-us.php` or `/newusers/index.php`; treat any unexpected `409` as immediate `60m` cooldown (`0` retries, never solve anti-bot JS!). |
| **`AST-GAP-12`** | **P1** | **Soft-404 `.htaccess` Rewrite Trap (`7` Absent Routes Return `200`)** | `/package2/index.php`, `/umrah-packages.php`, `/robots.txt`, `/sitemap.xml`, etc. return `200` + `46,395 B` `/index.php`. | Never treat HTTP `200` alone as valid inventory; assert DOM markers (`.booknow[data-fixid]`) and reject responses matching `/index.php` shell. |
| **`AST-GAP-13`** | **P2** | **`/make-booking.php` Exact `grp=UMRAH%20GROUP`, Infant Seat Bug & `1970` Deadline** | `?grp=UMRAH` fails with `seats=-9`; JS deducts seatless infants from seats and prints `Thu 01 Jan 1970 05:00` payment deadline. | Document exact `grp=UMRAH%20GROUP` URL rule & verify true hold TTL + infant handling with Amaar Shoaib Lahore desk (`042-35786835/34`) before first live booking. |
| **`AST-GAP-14`** | **P2** | **Single Real Bank Account (`ALL BANKS` Placeholder) & Zero Commission Slabs** | Bank #2 is `ALL BANKS` zeros placeholder; zero structured commission slabs exist (`"Upto 5% OFF"` is a static image). | Settle strictly via Bank #1 (`MEEZAN BANK`, Gulberg Lahore) and confirm any volume rebate offline before setting `supportsCommissionDeduction: true`. |

---

## Summary Integration Readiness Checklist (Future `/architect` Spec Trigger)

- **Add to `VENDOR_REGISTRY` today?** **NO** (strictly documentation audit scope; zero runtime code edits).
- **Recommended Next Spec (`Spec 0076+` candidate)**: Onboard **`amaarshoaib_mcp` (`:8799`, Vendor #12, `priorityRank: 26`, `supplierTier: "direct"`)** with `resoldUpstreamAliases: ["amaar-shoaib", "amaarshoaib", "amaar_shoaib"]` to complete **100% direct replacement of all 4 external TFC ticket feeds**, recover real Child (`181k–190k`) & Infant (`32k`) fares, ingest daily `SAR 500` visa & `SAR 85` sharing-bus benchmarks, and keep `/flights/` strictly as an **on-demand EDIFACT-only Sabre backup** behind Al-Saboor.
- **Cross-References**: [`04-api-catalog/README.md`](04-api-catalog/README.md) (`93` endpoints) · [`05-inferred-database-and-domain-model.md`](05-inferred-database-and-domain-model.md) · [`09-master-reference-catalogs.md`](09-master-reference-catalogs.md) · [`10-exhaustive-catalog-census-and-edge-cases.md`](10-exhaustive-catalog-census-and-edge-cases.md) · [`../alsaboor/08-clone-blueprint-and-sync-mapping.md`](../alsaboor/08-clone-blueprint-and-sync-mapping.md) · [`../tfctours/08-clone-blueprint-and-sync-mapping.md`](../tfctours/08-clone-blueprint-and-sync-mapping.md).
