# Phase 2.3 — Group B2: UpSky Group (`upsky.pk` + `C:\dev\upsky-mcp` `:8788`)

**Verified Against**: `web/docs/vendors/upsky/*` (`15` files) and `C:\dev\upsky-mcp\src\*` (`26` files)  
**Corporate Owner**: **UPSKY (Private) Limited**, Kohinoor City, Faisalabad HQ (2 corporate banks: HBL `UPSKY(Private)limited`, Meezan `K.J. TRAVELS`)  
**Platform DNA**: **Journey Online PHP/MySQL (`hws`, Hostinger, Quartet #1 — exact same ERP codebase as KPT!)**, 4 UI generations stitched together (`index.php`, `package2/`, `all-departure-umrah.php` V1 & `groups-by-filter-new.php` V2, `newusers/` AdminLTE). **ZERO MFA, ZERO CAPTCHA (reCAPTCHA commented out), ZERO Cloudflare WAF.**

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **Independent Tier-1 Faisalabad Wholesaler & Multi-Gateway Seat Holder (`LHE` / `ISB` / `MUX`)**:
  - Hidden checkout accounting fields (`confirm-package-old.php` + `ajax_view_detail.php`) prove direct/sub-account seat pools across **Air Sial (`AIRSIAL ID EMD`, `5014`)**, **Saudia (`SIX SIGMA LAHORE`, `642`; `IMRAN MATCHLESS LAHORE SUB ACCOUNT`, `690`)**, and standalone tickets via **`MAHAM`** (`SV` + `PA`).
  - Hotel & Shirkah Visa pools: `SAFR E IBADAT TRAVEL` (`5501`), `Karam Al Hejaz Hotel Supplier 1448 H` (`8005`), `SAFEER SAKNI 1` (`7997`), `FIRDOUS 4` (`6409`), `MATHER AL JEWAR` (`8440`), `JADDA AL KHALIL / LULU TAWHEED` (`8452`).
- **Strategic Complement to KPT**: Where KPT is 100% Multan (`MUX`, `20–28d`, direct `MED`), UpSky brings **Lahore (`60` cards) & Islamabad (`43` cards)** alongside Multan (`20`), **shorter `15-day` Saudia packages**, and **budget Net Air Sial (`PF`) 21-day packages** starting at `PKR 240,400`.
- **External Aggregator (`data-api="2"`) Is Broken**: V2 `ajax-groups-new.php` attempts server-side calls to `tn_type` / `fam_type` / `api_type=amaar` — all fail with `{"error":"Invalid token."}` after a **`3.07–3.37s` stall**. 100% of live tickets are native DB (`data-api="0"`).

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Fixed Umrah Packages (`with_flight`)** | **YES (P0)** | **`123` flight cards / `299` hotel combos / `1,196` room cells (`100%` populated across `shared/quad/triple/double`, `0` quint)** across **`2` zero-overlap commission tabs**: **`49` Non-Commission Net (`comtype=0`, 100% Air Sial, `140` combos, `240.4k–320.8k`)** + **`74` Commission Gross (`comtype=1`, `73` Saudia + `1` unlabeled `UPV813` flying `SV 735/738`, `159` combos, `275.8k–368.5k`)**. Durations: `21d` (`111`), `15d` (`8`), `28d` (`4`). Sectors: `LHE-JED` (`60`), `ISB-JED` (`43`), `MUX-JED` (`20`). Single **`1.51 MB` SSR GET (`/package2/index.php`)**! |
| **Group Tickets (Umrah RT Economy)** | **YES (P0)** | **`46` future Umrah RT tickets** on V1 (`/all-departure-umrah.php`, `dep_date >= CURDATE()`) vs **`47`** on V2 (`ajax-groups-new.php?db_type=Umrah` — leaks expired `fixid=3769`, `18 Dec 2026`!): `43` Saudia (`23/46 KG`) + `3–4` Airblue (`20/30 KG`), Adult/Child `PKR 175k–187k`, Infant `PKR 34,998–35,000`. **`0` KSA / UAE / Oman / UK / Bahrain One-Way tickets.** |
| **Contracted SAR Hotel Rates** | **EMPTY (`0` rows)** | `/makkah-hotels-rates.php`, `/madina-hotels-rates.php`, and `/umrah_calculator.php` (`ajax_index.php`) return **`0` active rate rows** on both `GET` and `POST`. Dropdowns contain QA junk (`"ABC HOTEL"`, `"Makkah hotel testing"`, `"xyz"`, `"Madinah hotel testing"`). **Stop 12h empty polling!** |
| **Visa & Transport Calculator** | **SPARSE / MIXED-CURRENCY** | `5` visa options (`550–850 SAR` + QA test row `"13,Testing Visa Type"` at `150,000`!) and `3` `trate.php` transport routes **mixing SAR (`350–600` on Vehicle 1 `7 Seater`) with PKR (`25,000/40,000` on Vehicle 4 `SUV & Seater`) in the exact same JSON field with ZERO currency indicator** (`D-10` Law #4 trap!). |
| **Land-Only Umrah / Live GDS** | **NO** | Zero Land-Only packages and zero Live GDS/NDC search. |

### 3. Closed-Form Pricing & Dual-Tab Commission Math (`0.00 PKR` Error Across 9 Samples)
- **Single-Rupee Formula**: `Total = Ticket_Sell_PKR + Σ(3 Hotel Legs Selling PKR) + Visa_Plus_Bus_Sell_PKR (40,125–41,250)`.
  - Hotel legs scale inversely by room occupancy (`Quad = room/4`, `Triple = room/3`, `Double = room/2`); Ticket + Visa remain fixed per person.
- **CRITICAL DUAL-TAB COMMISSION SPLIT (`comtype=0` vs `comtype=1` — Owner-Verified 2026-12-24)**:
  - **`comtype=0` (`Non-Commission / Net`, Air Sial `49` cards)**: UpSky's own total gross margin is ONLY **`+PKR 7,070 – 14,102`** → **`commissionDeductionPkr = 0` (`priceBasis: "b2b_net"`)**!
  - **`comtype=1` (`Commission / Gross`, Saudia `74` cards)**: UpSky pads **`+PKR 41,750 – 67,612.5`** gross margin inside hotel leg markups → **`commissionDeductionPkr = 22,000` (`priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 22,000`)** settled off-screen via back-office ledger credit!
  - **Standalone Group Tickets**: **`0` fixed commission deduction** (`UpSky margin = +3k–10k PKR` on Adult).
- **LIVE P0 PROFIT-KILLER BUG IN CURRENT `web/`**:
  - `group_packages` currently has **no `upstream_source` column**, so `updateSupplierMarkupAndRecalculateAction` subtracts **`22,000 PKR` from ALL UpSky packages — including the `49` Net Air Sial (`comtype=0`) packages**, causing Al Ramlah to quote Air Sial packages **`PKR 22,000` BELOW UpSky's real invoice cost**!
- **Verified Infant Package Rate (`PKR 72,000` Across 9/9 Samples)**:
  - `inf_visa_selling (37,000) + s_infant_pkr (35,000) = PKR 72,000` (vs `upsky-mcp` hardcoding `infant: null`, causing `web/` to fall back to `PKR 65,000` — an instant **`-PKR 7,000/infant` underquote loss**!).
- **Room Multiples & Child Rules**:
  - `Double = 2×` and `Triple = 3×` whole-room multiples enforced on `confirm-package-old.php` (`guestsPerCard = 2 | 3`); `Sharing` & `Quad` allow single beds (`1..N`).
  - Child With Bed = `100%` Adult price. `selling_no_bed = 0` (CWB unpriced; UpSky's JS even falsely labels CWB `"No Seat Limit"`, violating `CONST-DOM-06`!).
  - Room Only (`0` hotel meals) and `0` Ziyarat (`.ziyarat-drawer` exists only as unused CSS).

### 4. Auth, Pacing & CDP-to-Pure-HTTP Conversion (`D-12` Guardrail #1!)
- **Current Flaw**: `C:\dev\upsky-mcp` (`:8788`) is one of the only **2 remaining Chrome CDP / Playwright MCPs** (`~450–600 MB` RAM!).
- **Why Chrome CDP Is 100% Unnecessary for UpSky**:
  - `upsky.pk` is **100% pure PHP SSR HTML** on Hostinger `hws` with **zero MFA, zero CAPTCHA, zero Cloudflare WAF, and zero CSRF tokens**!
  - Login = plain `POST /agent-login.php` (`ag_code`, `csemail`, `cspass`, `login_btn`) → `PHPSESSID` cookie.
  - Packages = **1 single GET** (`/package2/index.php`, `1.51 MB` SSR HTML — `packages.ts` ALREADY parses raw HTML strings via `stripTags`/`getAttr`!).
  - Group Tickets = **1 single GET** (`/all-departure-umrah.php` V1 — properly filters `dep_date >= CURDATE()`, avoids V2's `3.37s` dead-aggregator stall and expired `fixid=3769`!).
  - The *only* feature that genuinely used Playwright was `poster.ts` screenshotting UpSky's third-party `poster.php` — which Al Ramlah V2 (`D-06`/`D-09`) completely replaces with our **native Al Ramlah Branded Poster & PDF Studio** inside `web/`!
- **V2 Conversion Gain**: Replacing `chrome.ts` (`playwright-core`) with a pure-HTTP `PHPSESSID` client (exact twin of `kpttravels-mcp`!) drops UpSky RAM from `~500 MB` to **`~25 MB`** and reduces each sync cycle to **2 calm GET requests** (`package2/index.php` + `all-departure-umrah.php`).

### 5. Unique Features & Patterns Worth Adopting into Al Ramlah V2
1. **Granular Selective Poster & Sheet Controls (`package2/poster.php` & `upsky-mcp/src/site/poster.ts`)**:
   - **Selective Hotel-Row Picker** (`includeRowIndices` / `maxDistanceM` / `hotelQuery`) — e.g., pick just Rows 2 & 3 when quoting a 4-star family so budget shuttle hotels stay off the customer's poster!
   - **Selective Room-Column Toggle** (`includeRoomColumns`) — e.g., show ONLY `Quad` & `Double` columns (hiding `Sharing` & `Triple`) when quoting a couple or family of 4!
   - **Inline Live Markup Preview Bar (`fixed PKR` OR `%`)** on the Inventory Board — lets staff preview retail prices instantly before generating a poster/quote (while keeping our booking/checkout price strictly server-computed so markup NEVER corrupts supplier payables like UpSky's `?price=` bug does!).
   - **Card Layout vs Compact Row Layout toggle** + 1-click **Copy Card as PNG** (`html-to-image`).
2. **Symmetric vs Asymmetric Leg Baggage Tracking**: UpSky exposes distinct OB vs IB baggage (`Saudia pkg: 46/46 KG` except `UPV725: 23/46 KG`; `Saudia ticket: 23/46 KG`; `Airblue ticket: 20/30 KG`; `Air Sial pkg: 20/20 KG`) — V2 must preserve **both** outbound and return baggage allowances on every package & ticket!

### 6. Audit of Existing `C:\dev\upsky-mcp` (`:8788`) & Current Bugs to Fix in V2
All 10 forensic gaps between `upsky.pk` and `upsky-mcp` / `web/`:
1. **P0 Commission Over-Deduction (`comtype=0`)**: Persist `upstream_source` (`"commission"` vs `"non_commission"`) on `group_packages`; NEVER deduct `22,000 PKR` on `comtype=0` Air Sial Net packages!
2. **P1 `90.2%` False Negative on `includesTransport`**: `111/123` cards have empty `data-transport=""`, causing `upsky-mcp` to stamp `includesTransport: false` even though **9/9 sampled packages prove `visa_type="transport"`, `visa_route="JED-MAK-MED-MAK-JED"`** (shared Saudi bus IS bundled in the Shirkah Visa!).
3. **P1 `PKR 7,000` Infant Underquote**: Stop hardcoding `infant: null` (which triggers `web/`'s `65,000` fallback); populate verified **`PKR 72,000`** (`37k` infant visa + `35k` infant ticket) via periodic canary check on `confirm-package-old.php`!
4. **P1 Expired V2 Ticket Leak + Dead `bahrain_one_way` Tab**: Switch tickets to V1 `all-departure-umrah.php` (or strictly filter `departureDate >= today` on V2), drop dead `bahrain_one_way`, and NEVER call broken `db_type=UMRAH GROUP` (`0` rows).
5. **P1 Unlabeled Airline (`UPV813`) + `" n"` / `"x"` Hotel Hygiene**: Infer carrier from flight prefix (`SV` → Saudia) when `data-airline=""`; strip trailing `\s+n$` (`comtype=1` artifact) and `"Hotel A x Hotel B"` dual-building aliases cleanly; flag 100% of UpSky hotels as `property_guarantee = 'or_similar_pool'` (`D-10` Law #3).
6. **P1 3-Leg Split Stays (`MAK → MAD → MAK`)**: Preserve all 3 stay segments cleanly (fixing UpSky's own `"Hotel + Hotel"` poster bug and missing Madinah leg on `confirm-package-old.php`).
7. **P1 Whole-Room Multiple Rules**: Surface `Double (2 pax/room)` & `Triple (3 pax/room)` occupancy constraints in Admin Quote Builder & Booking Desk.
8. **P2 Stop Empty 12h Hotel-Rate Polls & Guard Mixed-Currency `trate.php`**: Don't waste 12h polls on empty UpSky hotel directories; quarantine QA rows (`ABC HOTEL`, `Testing Visa Type`) and mixed SAR/PKR `trate.php` outputs.
9. **P0 Pure-HTTP Refactor (`D-12`)**: Remove `playwright-core`/`chrome.ts` dependency so UpSky runs at `~25 MB` RAM on the Droplet.
10. **P0 Security Scrub (`CONST-SEC-04`)**: Strip all `141–165` hidden wholesale inputs, PNRs, supplier ledger IDs, and `data-adult_pkr` in parser RAM before persistence.

### 7. New Platform Invariants Collected (`P-07`..`P-10`)
- **`P-07` Per-Package `commission_eligibility` / `upstream_source` Gate**: Commission deductions MUST be keyed per `(supplier_id, upstream_source / tab)`, NEVER applied blindly across an entire supplier (prevents `-22,000 PKR` loss on UpSky `comtype=0` Air Sial Net packages!).
- **`P-08` Bundled Visa-Transport Inclusion Rule**: Never infer `includesTransport = false` solely from an empty `data-transport` field when the portal's Shirkah Visa (`visa_type="transport"`, `JED-MAK-MED-MAK-JED`) bundles shared Saudi bus transport (`90.2%` of UpSky's catalog!).
- **`P-09` Future-Departure Ingestion Gate (`departureDate >= today_pkt`)**: Every ticket & package parser MUST hard-drop past departure dates so upstream portals lacking `CURDATE()` filters (like UpSky V2 `fixid=3769`) never pollute active inventory.
- **`P-10` Dual-Leg Asymmetric Baggage Schema**: Store `outboundBaggageKg` AND `returnBaggageKg` separately on every flight allotment (preserving `23/46 KG` Saudia & `20/30 KG` Airblue differences instead of collapsing to Leg 1!).

- **Sync Verdict**: **P0 SCHEDULED DRIP SYNC (`:8788`, Refactor from Chrome CDP → Pure HTTP, `2` GETs/cycle: `package2/index.php` + `all-departure-umrah.php`, disable empty hotel-rate & dead `bahrain_one_way` polls).**
