# Phase 2.8 — Group C3: SkyPass (`skypass.pk`, `:8794`) & MCT (`mcttravels.com`, Candidate `:8798`) — The Tenant-C Pair

**Verified Against**: `web/docs/vendors/skypass/*` (`16` files), `web/docs/vendors/mct/*` (`16` files), and `C:\dev\skypass-mcp\src\*` (`20` files)  
**Why Studied Together**: Cryptographic 128-bit UUIDv4 verification proved **`174 / 175` (`99.43%`) Umrah departure groups and `2,610 / 2,625` (`99.43%`) packages on MCT (`ecrm` `gms_id=4`) are BYTE-FOR-BYTE IDENTICAL to SkyPass's Umrah Packages API (`Travel Store International` — Arch Tech eTravel CRM Tenant C)**, while on **Group Tickets** they are polar opposites (**SkyPass = SAER's #2 Direct Originator with `236` live flights** vs **MCT = `90.9%` GMS Reseller with only `20` direct `MUX` blocks**)!

---

## Side-by-Side Strategic Comparison (`skypass.pk` vs `mcttravels.com`)

| Dimension | SkyPass Travel & Tours (`skypass.pk` · `:8794`) | MCT Travel & Tours (`mcttravels.com` · Candidate `:8798`) |
| :--- | :--- | :--- |
| **Corporate Entity & Banks** | `SKY PASS TRAVEL AND TOURS PVT LTD`, Blue Area, Islamabad · `3` Ticketing Banks (`HBL`, `Meezan`, `UBL`) · **`0` Umrah Banks!** *(Note: `skypassair.com` in Batkhela KP is a 100% UNRELATED company!)* | `MIAN CHANNU TRAVELS INTERNATIONAL`, Mian Channu · Co-branded with **Travel Store International** · **`8` Corporate Banks** (`UBL`, `Meezan`, `HBL`, `MCB`, `Askari`, `BAHL`, `BAFL`, `FBL`). |
| **Platform & WAF** | **Laravel Blade SSR** behind **Sucuri/Cloudproxy** (`x-sucuri-id: 18012`) · **Zero 2FA / Zero CAPTCHA** · Pure HTTP (`~25 MB` RAM). | **Upheld Solutions Laravel + Vue 2.7** (exact same codebase as `travelnetwork.pk` & `alhaidertravel.pk`!) behind **Cloudflare** · **Zero 2FA / Zero CAPTCHA** · Pure HTTP (`~25 MB` RAM). |
| **Group Tickets Role** | **P0 DIRECT ORIGINATOR (SAER #2 `portal_6a47f3cfcb7e30814815e0c8`!)**: `5/5` exact `ticket_id === group_id`, `84/84` SAER Umrah, `198/210` SAER tickets (`0 PKR` median pass-through) + **`40` MORE fresh flights!** Total: **`236` unique flights** across **`10` airlines** (`PF`, `9P`, `PK`, `SV`, `XY`, `RX` Riyadh Air, `OV`, `F3`, `G9`, `FZ`) & **`27` sectors** (`95` Umrah, `82` KSA OW, `36` UAE OW, `18` Oman OW, `5` Bahrain OW). | **`90.9%` GMS RESELLER TRAP (`200/220` = `+1,000 PKR` flat markup!)**: Resells `116` SkyPass (`gms_id=1`), `74` Travel Network (`gms_id=2`, `1`-seat cap!), `10` Al-Haider (`gms_id=3`, `1`-seat cap!). **ONLY `20 / 220` (`9.1%`) are MCT Direct (`gms_id === null`)** — `100%` `MUX-JED-MUX` Umrah (`5` `PA` + `15` `SV`, incl. **`11` distress blocks sold `-2k` to `-5k` BELOW purchase cost!**). *(Also exposes TFC's `mct` stream as an `89.6%` double-middleman penalty of `+2k–5k PKR`!)* |
| **Umrah Packages Role (Tenant C!)** | **`195 × 15 = 2,925` rows (`6,776` seats)** — **Travel Store Intl (Arch Tech Tenant C)** delivered in a **massive `20.95 MB` SSR HTML dump**, with **`390` broken clickable `0 PKR` Sharing links**, `0` Umrah banks, missing `ziarat` flag, and raw `&amp;` entities! | **`175 × 15 = 2,625` rows (`5,668` seats)** — **EXACT SAME `99.43%` UUIDv4 Tenant C feed**, delivered in **1 clean `4.21 MB` JSON GET (`~250 KB` Brotli)**, with **`ziarat: true` on `100%`**, clean omitted Markazia Sharing (`350` rows), `UP-*` codes, `8` banks, and `100%` populated CWB/Infant! |
| **Tenant-C Coverage Strengths** | **`7` Gateways** (`ISB` `81` [huge Islamabad coverage Jinnah lacks!], `LHE` `59`, `SKT` `16`, `MUX` `14`, `PEW` `12`, `LYP` `11`, **`2` Flydubai `LYP-DXB-MED-DXB-LYP` Madinah arrivals!**) · `6` Airlines (`SV`, `9P`, `PK`, `PF`, `XY`, `FZ`) · `14N–28N` · **100% disjoint from Rahimia (Tenant B) & Jinnah/FUP (Tenant A)!** | Exact same `7` gateways (`ISB 1,140`, `LHE 750`, `MUX 195`, `SKT 195`, `PEW 180`, `LYP 135`, **`LYP-DXB-MED-DXB-LYP` `30`**) & `5` Makkah × `4` Madinah hotels (`WEDAM SIX`, `JADA KHALIL`, `LAND PREMIUM`, `MASARAT KHALIL`, `MASARAT GOLDEN` × `QADAT`, `HAMOUDA AL MASI`, `HAMOUDA NEBRAS 1&2`, `Madinah Markazia`). |
| **Live GDS / Calculator / Hotel Rates** | **NO** (0 Live GDS, 0 standalone hotel rates, 0 calculator; hotel galleries have `"No image"` and misfile `Hamouda al masi` under Makkah!). | **NO for Agents** (0 Live GDS; `hotels-crud`, `visa-crud`, and native calculator exist only for MCT internal admins). |

---

## Pricing, Commission & Inclusion Ground Truth

### 1. Group Tickets
- **SkyPass (`236` direct flights)**: **`priceBasis = "b2b_net"`, `commissionDeductionPkr = 0`** (`PKR 44k–188k`). Adult-only online (`Child: N/A`, `Infant: Price On Call` -> emit `null` `"On Request"`, never `0`!). Soft-hold locks seats for **`2 × qty` min** (`10m` default) via `check-seats-available`.
- **MCT (`20` direct `MUX` blocks ONLY when filtered to `gms_id === null`)**: **`priceBasis = "b2b_net"`, `commissionDeductionPkr = 0`** (`PA`: `182k–185k`, `SV`: `180k–185k` with `11/15` sold `-2k to -5k` below cost!). Hold `1h–2h`. Child = `100%` Adult; **Infant UI hardcodes `0 PKR` (severe bug — emit `null` `"On Request"`!)**.

### 2. Tenant-C Umrah Packages (`Travel Store International` — `2,625` MCT / `2,925` SkyPass)
- **Price Scale**: `100%` multiples of `500 PKR` — Sharing **`247k–486.5k`** (`350–390` Madinah Markazia rows have NO Sharing!), Quad **`254k–592.5k`**, Triple **`264k–699.5k`**, Double **`284k–914.5k`**, **Quint = `0` (`null`)**.
- **Real Family Tiers (`100%` populated)**: **Child Without Bed = `PKR 206,000` or `220,000`**; **Infant = flat `PKR 75,000`**!
- **Inclusions**: Visa + Return Flight + Makkah/Madinah Hotels (`"OR SIMILAR"`) + Shared KSA Bus + **`ziarat: true` confirmed on MCT (`2,625/2,625`)**; Room Only (`0` hotel meals); MCT eCRM defaults `meal: "No"` even on `SV`/`PK` (unreliable sync flag!).
- **Commercial Question for Owner (Required Before Unpausing Tenant-C Packages!)**: Neither SkyPass nor MCT exposes an in-portal commission deduction on Tenant-C Umrah packages (`commission: null` in JSON). **Which portal (SkyPass vs MCT) gives Al Ramlah better offline B2B commission on Tenant-C Umrah packages (`0` vs `15k–25k`)?** That decides which ONE becomes our sole Tenant-C publisher!

---

## Critical Security Traps & New Platform Invariants (`P-24`..`P-28`)

- **`P-24` Hard Seat-Hold Prohibition (`SKY-GAP-01`)**: `POST /agents/check-seats-available` on SkyPass **mutates live wholesale inventory** by locking seats for `2 × qty` minutes! Strictly block `check-seats-available` / `release-seats` in HTTP allowlist; read-only `GET booking-details/<encryptedId>` exposes `var av = Number(N)` + stable integer `ticket_id` without locking a single seat.
- **`P-25` Rotating Encrypted URL Ban (`SKY-GAP-06`)**: SkyPass Group Ticket links use Laravel `Crypt::encrypt()` (random IV changes every fetch) — NEVER key `vendorExternalRef` on the URL slug! Key pre-enrichment on canonical `legSig`, upgrading to stable integer `ticket_id` on detail enrichment.
- **`P-26` Mandatory Memory-Boundary BOLA PII Stripping (`MCT-GAP-01`, `SKY-GAP-02`)**:
  - MCT `GET /admin/booking/groups?type=0` JSON leaks **`bookings[]` + `passengers[]` of `54` third-party agencies (`145` bookings, `216` pax, `108` passports!)** — MUST `delete g.bookings`, `delete g.pnr`, `delete g.purchase_price` in RAM immediately on `JSON.parse()`!
  - SkyPass's `7` booking list pages leak **`11,574` platform-wide PNRs (`524 KB`)** in `<select name="pnr_num">` — NEVER fetch `/agents/agent-all-*` during sync!
- **`P-27` Strict `gms_id === null` Whitelist + Single-Tenant-C Governance (`MCT-GAP-03`, `MCT-GAP-04`)**:
  - On MCT Group Tickets, **ALWAYS filter `gms_id === null`** (`20` direct `MUX` blocks only — never use MCT's Postman `/api/available/groups`, which hides `gms_id`!). Drop all `200` `+1k` GMS resales at ingest.
  - On Tenant-C Umrah Packages, **publish from ONE portal ONLY** (never double-ingest `2,610` identical UUIDv4 packages!). Technically, **MCT's `4.21 MB` JSON GET (`~250 KB` Brotli, `ziarat: true`, `8` banks, clean omitted Sharing)** is vastly superior to SkyPass's `20.95 MB` HTML dump (`0` Umrah banks, `390` clickable `0` Sharing bugs) — unless SkyPass offers a higher offline commission!
- **`P-28` Multi-Carrier / Madinah-Entry / Seat-Field / Baggage Hygiene (`SKY-GAP-08..11`, `MCT-GAP-06..12`)**:
  - **Seats**: MCT eCRM sets `available_package_seats = 0` on `175/175` → read `pkg.available_seats` / `group.available_no_of_pax`; SkyPass puts `total_seats` in the trailing URL integer (NOT `durationDays`!).
  - **Madinah Entry (`LYP-DXB-MED-DXB-LYP`)**: Handle `2` Flydubai groups (`30` pkgs) with `arrivalAirportCode: "MED"`, `isDirect: false`, `stopsCount: 1`, `viaAirportCode: "DXB"`, splitting `"392/827"` → `FZ392+FZ827`.
  - **Baggage & Typos**: On MCT direct `SV`, header `baggage` is literal `"1"` → ALWAYS read `details[].baggage` (`1PC X 23 / 2PC X 23`); normalize SkyPass `"20+07 kg KG"` → `"20+07 KG"`; preserve `14` 1-stop SkyPass One-Way flights (`isDirect: false`); decode `&amp;`; fix `MULTAN 9MUX)` typo; coerce Markazia `Sharing = 0`/omitted to `null`; never publish MCT's `0 PKR` infant ticket bug.

---

## Build / Keep / Drop Recommendation (For Phase 2.12 Final Roster Vote)

1. **SkyPass (`C:\dev\skypass-mcp` `:8794`, ALREADY Pure HTTP `~25 MB` RAM) — `STRONG KEEP` (P0 Direct Group Tickets Powerhouse!)**:
   - Replaces SAER's #2 portal (`210` tickets) directly + adds `40` fresh flights (`236` total across `10` airlines & `27` sectors, zero 2FA!) via `5–7` calm `POST /agents/filter-groups` calls + bounded drip seat enrichment. Keep `defaultAutoPublishPackages = false` if MCT serves Tenant-C packages via JSON!
2. **MCT (`C:\dev\mct-mcp` `:8798`, Candidate Unbuilt — ~85% code reuse from `travelnetwork-mcp` Upheld Pure-HTTP!) — `CONDITIONAL KEEP` (2 JSON GETs / 45m, ~20 MB RAM!)**:
   - **Worth building IF** we want **Tenant-C's `2,625` Umrah packages** (huge **`ISB` `1,140` + `SKT` + `PEW` + `LYP` + `MED` Flydubai** gateway coverage that Jinnah/KPT/UpSky miss!) via **1 clean `4.21 MB` JSON GET** (replacing SkyPass's `20.95 MB` HTML scrape!) + MCT's **`20` direct `MUX` distress Saudia/Airblue tickets** (`gms_id === null` ONLY) + eliminating TFC's double-middleman `mct` stream!
   - *(Can **SKIP** MCT if we decide we don't need Tenant-C packages or prefer keeping SkyPass's HTML feed — we'll finalize cleanly in Phase 2.12 once we confirm offline commission on Tenant-C!)*
