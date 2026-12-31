# Phase 2.6 — Group C1: Rahimia Group (`rahimiagroup.pk` + `rahimiagroup.com` + `C:\dev\rahimia-mcp` `:8792`)

**Verified Against**: `web/docs/vendors/rahimia/*` (`16` files) and `C:\dev\rahimia-mcp\src\*` (`16` files)  
**Corporate Owner**: **Rahimia Group**, Sahiwal HQ + Johar Town Lahore + Islamabad/Sialkot/Faisalabad desks  
**Platform DNA**: Commercial **eTravel CRM 15/16** (`ASP.NET Framework 4.8` WebForms + `ASP.NET MVC 5.3` + DevExpress XPO ORM on Microsoft IIS 10.0) at `rahimiagroup.pk` + public WordPress corporate/hotel showcase at `rahimiagroup.com` (Cloudflare). **ZERO 2FA, ZERO CAPTCHA, ZERO Cloudflare on CRM, ZERO Chrome CDP — pure JSON REST API!**

---

## 10-Point Forensic Scorecard

### 1. Supply-Chain Role & Strategic Identity
- **Direct Tier-1 Wholesaler & 100% Confirmed Upstream `ecrm` Source for TFC Tours' `305` Umrah Packages**:
  - Direct syncing Rahimia via `rahimia-mcp` (`:8792`, Pure HTTP JSON) fetches **all `305` live Umrah packages (`108` flight batches, `3,137` available / `3,577` total seats)** in **1 single authenticated JSON GET (`548 KB`)**, completely superseding TFC Tours' resold `ecrm` Umrah package feed!
  - `0` federated partner feeds (`GetUmrAPIData = []`) — **100% of live inventory is native Rahimia XPO stock**.
- **Gateway & Carrier Strengths**: Massive **Lahore (`260` pkgs = `85.2%`)** footprint plus `ISB` (`35`), `MUX` (`6`), and `KHI` (`4`), `100%` Jeddah (`JED`) arrival; combines **`224` Saudia (`SV`)** packages with **`81` budget Fly Jinnah (`9P`)** packages starting at **`PKR 239,999` gross (`PKR 214,999` true net!)** — plus a 5-star **`VOCO HOTEL` + `NUSK AL MADINAH`** package (`UP-101365`)!

### 2. Data Verticals Available
| Vertical | Available? | Exact Live Volume & Details |
| :--- | :---: | :--- |
| **Fixed Umrah Packages (`with_flight`)** | **YES (P0 — Pure JSON!)** | **`305` packages (`UP-*`) across `108` flight batches (`UG-*`)**, `3,137` avail / `3,577` total seats (`SV` `224` + `9P` `81`), `LHE` `260` / `ISB` `35` / `MUX` `6` / `KHI` `4`, durations `20N` (`279`), `14N` (`16`), `19N` (`9`), `21N` (`1`), **`6` Makkah + `6` Madinah** active hotels. **1 single authenticated JSON GET (`/UMR/GetUmrGroupViewData`)!** |
| **Group Tickets (`/TIK/*`)** | **EMPTY (`0` rows)** | `/TIK/GetTicketGroupViewData` & `/api/TikGroupView` return `[]` today, though full schema is mapped if Rahimia activates ticket stock later. |
| **Custom Calculator / Live Hotel Rates** | **EMPTY (`0` rates)** | `PackageCalculatorCB.aspx` returns `0` across hotels, visas, transport, and ziyarat even on peak Jan 2027 dates (CRM rate cards left unpopulated). *(Public `rahimiagroup.com` lists `72` static indicative SAR hotel cards + `45` Elementor CSS photos covering `9/12` active hotels — useful ONLY as manual photo/reference aid, NEVER as live bookable rates since `Rooms` mixes SAR rate with building room count like `Fairmont 1,662`!)* |
| **Master CRM Taxonomy (`18` Reference Tables)** | **GOLDMINE FOR V2 SCHEMA!** | Extracted 100% verbatim: **`47` KSA transport routes**, **`15` vehicle classes**, **`9` room views**, **`6` meal plans** (`R/O`..`Sahoor`/`Iftar`), **`16` IATA/Shirka contracts**, **`13` Saudi Visa UOs**, **`17` Mahram relations** (incl. `Women Group` & `Safe Companion`), `138` KSA hotels, `125` airlines, `70` airports. |
| **Land-Only Umrah / Live GDS** | **NO** | Zero Land-Only packages and zero Live GDS/NDC search. |

### 3. Closed-Form Pricing & Commission Math
- **Gross `*999` Public-Flyer Pricing**:
  - `Sharing`: `PKR 239,999–384,999` (`304/305`; `0` on 5-star `UP-101365`) · `Quad`: `244,999–413,999` · `Triple`: `254,999–462,999` (`11` rows end in `*998` from `÷3` rounding) · `Double`: `275,999–559,999`.
  - **`Quint` absent from DTO (`null`)**, **`ChildWithoutBed = 0` (`305/305`)**, **`InfantPrice = 0` (`305/305`)** → all three must render as `"On Request"` (`null`), never `0`!
- **Owner-Verified Offline Commission (`2026-12-24`)**:
  - Portal API returns `GetTotalDiscount = 0` (`saleMargin = 0`, `apiMargin = 0`) and `Margin = null`.
  - Real B2B settlement deducts **`25,000 PKR` fixed commission on complete Umrah packages** (`trueNet = portalPrice - 25,000`, `commissionDeductionPkr = 25000`, `priceBasis: "gross_commissionable"`), reconciled via Head Office invoicing; **`0` fixed automated deduction** on Group Tickets (variable).
- **Inclusions Truth**:
  - `includesVisa: true`, `includesTransport: true` (standard B2B `UG-*` group), **Room Only** (`0` hotel meals), **`includesZiyarat: false`** (NOT declared in B2B JSON despite `.com` marketing brochure!), **Baggage sparse** (`6/305` `9P` rows declare `20 KG OB / 30 KG IB`; `299/305` blank `""` → store `null`, never fabricate!).

### 4. Auth, Pacing & Pure-HTTP Profile (`D-12` Gold Standard!)
- **Cleanest HTTP Sync Target of All 13 Portals**: Pure Node 22 HTTP (`~20 MB` RAM, ZERO Chrome CDP, ZERO 2FA, ZERO CAPTCHA, ZERO Cloudflare).
- **Tiny Footprint**: **4–5 lightweight HTTP GETs per cycle** (`Login.aspx` → `LoginVerify.aspx` → `GetUmrGroupViewData` → 1-row `GetTotalDiscount` canary → `GetTicketGroupViewData`, `concurrency = 1`, `4–8s` pacing).
- **Critical Security Hygiene (`SEC-01`, `SEC-02`)**:
  - `LoginVerify.aspx` transmits `username` & `password` in an **HTTP `GET` query string** (and only escapes `#`, not `&` or `+`!) → **NEVER log raw auth URLs**!
  - Even though `/api/UmrGroupView` (`586 KB`) and `/api/TikGroupView` are accidentally unauthenticated (`SEC-02`), `rahimia-mcp` strictly blocks them (`R-02`) and uses authenticated `/UMR/GetUmrGroupViewData` so `DisableForCustomer` and account-specific discounts stay valid even if Rahimia patches `/api/*`.

### 5. Unique Features & Domain Patterns Worth Adopting into Al Ramlah V2
1. **Dual-Currency Supplier Accounting Ledger (`PKR` vs `SAR` Sub-Ledgers)**: Rahimia cleanly separates **`PKR`** (Fixed Packages & Group Tickets) from **`SAR`** (Land Hotels, Visas, Transport & Custom Vouchers) — the exact accounting separation we need for **V2 Multi-Vendor Fulfillment & Payables (`D-05`)**!
2. **Real-World KSA Master Enums (`D-10` & Booking Desk)**: Adopt Rahimia's complete **6 Meal Plans (`R/O`, `B.B`, `H.B`, `F.B`, `Sahoor`, `Iftar` — essential for Ramadan!)**, **9 Room Views (`Kaaba View`, `Haram View`, `City View`...)**, **`15` canonical Vehicle Classes**, **`47` KSA Transport/Ziyarat route taxonomy**, and **`17` Mahram Relations** (including `Women Group` & `Safe Companion`) directly into V2's canonical lookup tables!
3. **Request → Head-Office Approve → Issue Reservation Model + `AdditionalBaggage` / `ChildWithoutBed` Per-Pax Flags**: Clean per-passenger add-on checkboxes inside our V2 Booking Dossier!

### 6. Audit of Existing `C:\dev\rahimia-mcp` (`:8792`)
- **Already Production-Grade Pure HTTP**: `RahimiaHttpClient` already enforces `R-02` (blocking unauth `/api/*`), `0` retries + cooldown, `GetTotalDiscount` canary, `positiveNetOrNull` (fixing `VOCO` `Sharing = 0`), and clean secret scrubbing!
- **V2 Upgrades Needed (`D-11`)**:
  1. Keep `rahimia-mcp` (`:8792`) as a thin Pure-HTTP raw fetcher + local AI query tool while moving markup/formatting logic cleanly into `web/`.
  2. Enforce `UP-101570`-style **return-date span quarantine** (`|diffDays - Nights| <= 2`) & seed all `12` active `HotelOid` GUIDs into `hotel_aliases` so Rahimia's missing coordinates/photos automatically inherit Al Ramlah's verified canonical hotel media & Google Maps!

### 7. Critical Data Traps & New Platform Invariants (`P-18`..`P-20`)
- **`P-18` PKT Timezone Conversion on `/Date(ms)/` Epoch Timestamps**: `.NET` JSON `/Date(ms)/` values encode `00:00 PKT (UTC+5)` = `19:00 UTC` the prior day — naive UTC `.toISOString().slice(0, 10)` shifts EVERY Rahimia departure date **1 day early**! Always format in `Asia/Karachi` (`UTC+5`).
- **`P-19` Zero-Sharing 5-Star Tier Guard**: `UP-101365` (`VOCO HOTEL` + `NUSK AL MADINAH`) sets `Sharing = 0` with `Quad = 349,999` — coerce `<= 0` strictly to `null` before computing `"From"` prices or persisting (`R-06`).
- **`P-20` Return-Date vs Nights Span Gate (`UP-101570`) & Typo Key Resilience**: Live row `UP-101570` (`20N`) specifies `2027-02-02 → 2027-03-22` (**48 days!**) — quarantine whenever `|calendarDays - Nights| > 2`. Also accept both misspelled `DepartureFligntNo` / `ArrivalFligntNo` and corrected spellings, parse embedded distances/shuttle/`/` `orSimilar` from hotel names (all API distance/photo/lat/lon fields are empty/`0`), and mask `LoginVerify.aspx` query strings in every log!

### 8. Build / Keep / Drop Recommendation (For Phase 2.12 Final Roster Vote)
- **STRONG `KEEP + LIGHT THIN-ADAPTER UPGRADE` (`C:\dev\rahimia-mcp` `:8792`, ALREADY Pure HTTP ~20 MB RAM!)**:
  - **1 single authenticated JSON GET** yields **`305` direct Umrah packages (`108` flight batches, `3,137` seats, `SV` + budget `9P`, Lahore powerhouse + 5-star `VOCO`)**, completely replacing TFC's resold `ecrm` package feed with zero browser overhead and zero 2FA!
