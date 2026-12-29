# 01 — Business Model, Pricing Economics & Cross-Vendor Supply-Chain Proof

> **Primary Evidence**: All counts, spreads, Sabre GDS vs NDC fares, Umrah calculator margins, corporate banking details, and 10-peer cross-vendor proofs below are verified 100% offline from the **live read-only forensic capture (2026-12-28 UTC)** (`69` serialized requests, `27` live Saudia Umrah blocks, `50` live Sabre GDS+NDC itineraries, live `/umrah_calculator.php` + `/trate.php` tariffs, and `2` corporate bank entries). All passwords, session cookies, live 6-char airline PNRs, bank account numbers, IBANs, `acc_id` values, and personal mobile numbers are strictly redacted (`<REDACTED_*>`) throughout.

---

## 1. Corporate Identity & Hybrid Tier-2 / Tier-1 Supply-Chain Role

- **Corporate Entity**: **AMAAR SHOAIB TOURS & TRAVELS (PVT) LTD** (storefront title `Amaar Shoaib Travels`; misspelled `Ammar Shoaib` across `/flights/*`), headquartered at **UG 05-6, Eden Heights, Jail Road, Lahore, Pakistan** (Google Maps embed coordinates: `31.5344048, 74.3435707`).
  - **Corporate Landlines**: `042-35786835 / 042-35786834`
  - **Corporate Email**: `amaarshoaib7860@gmail.com`
  - **Support Team Consultants**: `Abdul Wahab`, `Umair`, and `Tariq Anwar` (3 personal mobile WhatsApp numbers appeared in public footer / `getbutton` widget and are redacted per PII hygiene law).
- **Dual Supply-Chain Role**: Amaar Shoaib occupies **two distinct tiers** depending on vertical:
  1. **Tier-2 Group Ticket Wholesaler / Upstream API Feed for TFC Tours (Umrah Blocks)**: On `/umrah-group-booking.php`, `/all-groups.php`, `/all-departure-umrah.php`, and `/airline-groups.php`, Amaar Shoaib does **not** hold direct Saudia PSA blocks under its own supplier ID. Instead, `100%` (`27 / 27`) of active blocks carry **`data-sup="ALTAQWA TRAVELS"`** and **`data-agent="53"`** (`data-agentid="53"`). In turn, Amaar Shoaib feeds **TFC Tours (`groups.tfctours.com`, `source="amaar-shoaib"`)** at exact **`+0 PKR` API pass-through** across all `27 / 27` blocks — making direct scraping of Amaar Shoaib the final missing link that closes **100% of TFC Tours' external group ticket feeds**!
  2. **Tier-1 Live Sabre GDS + Sabre NDC Agency Engine (Dynamic Flights)**: Under `/flights/*`, Amaar Shoaib runs a white-labeled **Agent1 / Journey Online** Sabre engine returning both classic **Sabre EDIFACT GDS** (`24` itins) and **Sabre NDC** (`26` itins) on a single `LHE → JED` query with **zero 2FA/OTP** — making it Al Ramlah's **5th live GDS/NDC portal** (though NDC display pricing suffers from a critical partial-tax bug documented in Section 3.2).

```mermaid
flowchart LR
    U1["ALTAQWA TRAVELS (agentId=53)<br/>27 SV Umrah Blocks (357/536 seats)<br/>LHE (24, incl. 3 via RUH) · MUX (3)"] --> AST["Amaar Shoaib Tours (amaarshoaibtoursportal.com)<br/>PKR 179,500–191,000 Selling · Real Child 181k–190k · Infant 32k<br/>22x +0 Spread · 2x Distress (-5.5k/-2k) · 3x Positive (+1k/+8k)"]
    SAB["Sabre EDIFACT GDS + Sabre NDC<br/>(OV/XY/PK/WY/X1/GF/RJ/EY + SV/EK/QR NDC)"] --> GDS["Amaar Shoaib /flights/* (Agent1/Journey Online)<br/>50 Itineraries · 114 Branded Fares · Zero 2FA<br/>(EDIFACT Clean; NDC snrd.php Broken!)"]
    AST -->|"+0 PKR Pass-Through (27/27 Exact ID Match)<br/>TFC Zeroes Child=0 & Infant=0!"| TFC["TFC Tours (source='amaar-shoaib')"]
    AST -.->|"0/27 Match (100% Disproved!)"| SAER["SAER.PK (All 7 Portals — 689 Rows)"]
    AST -->|"Direct Scrape (Closes 100% of TFC External Feeds!)"| AR["Al Ramlah Travels (Agent Code 1010)"]
    GDS -->|"On-Demand EDIFACT-Only Search (NEVER Cron)"| AR
```

---

## 2. Umrah Group Tickets — Supplier Economics, Leaked Wholesale Spreads & Defects

### 2.1 Single Upstream Wholesaler (`ALTAQWA TRAVELS`, `agentId=53`)

Every single one of the **`27` live Saudia (`SV`) Umrah blocks** (`IDs 1215–1286`, `2026-12-31` → `2027-02-27`, **`357` available / `536` allocated seats**, `179` sold = `33.4%` sell-through) is sourced from one upstream consolidator leaked directly in DOM attributes:

| Upstream Wholesaler (`data-sup`) | `agentId` | Blocks | Avail / Alloc Seats | Sell-Through | Sectors Covered | Selling Band (PKR) | Child / Infant Tariffs |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: | :---: |
| **`ALTAQWA TRAVELS`** | **`53`** | **`27` (`100%`)** | **`357` / `536`** | `33.4%` | `LHE-JED-LHE` (`24`: `21` direct + `3` via `RUH`) · `MUX-JED-MUX` (`3`) | **`179,500 – 191,000`** | **Real Child `181,000–190,000`** · **Fixed Infant `32,000`** |

- **Major Advantage Over Al-Saboor & TFC**: Unlike Al-Saboor (which corrupts `43/43` blocks with `1 PKR` child/infant dummies) and TFC Tours' `amaar-shoaib` API feed (which strips `childPrice = 0` and `infantPrice = 0`), Amaar Shoaib's direct portal publishes **real, actionable Child (`PKR 181,000 – 190,000`) and fixed Infant (`PKR 32,000`) tariffs** across all `27 / 27` blocks!

### 2.2 Leaked Wholesale Buying Cost vs Selling Spread (`5` Non-Zero Spread Blocks)

Because `/umrah-group-booking.php`, `/all-groups.php`, and `/all-departure-umrah.php` leak BOTH the upstream wholesale cost (`data-adult_pkr`, `data-child_pkr`, `data-infant_pkr`) AND the portal selling price (`data-price`, `data-pchild`, `data-pinfant`), we can measure Amaar Shoaib's exact per-seat gross margin across all `27` blocks:

- **`22 / 27` (`81.5%`) — Exact `+0 PKR` Pass-Through**: `priceSellAdult === priceBuyAdultPkr` (`PKR 183,000`, `185,000`, `187,000`, `189,000`, or `190,000`).
- **`2 / 27` (`7.4%`) — Distress Liquidation Below Cost (`-5,500` & `-2,000 PKR`)**: Near-term / slow-moving seats marked down below `ALTAQWA TRAVELS`'s wholesale purchase cost.
- **`3 / 27` (`11.1%`) — Positive Portal Markup (`+1,000` to `+8,000 PKR`)**: Up to `+PKR 8,000` gross spread on `AG-1286` (`24 Jan 2027 LHE-JED-LHE`).

| Block ID | Dep Date | Sector | Avail / Alloc | Wholesale Buy (`data-adult_pkr`) | Selling Adult (`data-price`) | Spread (`Sell − Buy`) | Selling Child | Selling Infant | Commercial Signal |
| :---: | :---: | :--- | :---: | --: | --: | --: | --: | --: | :--- |
| **`AG-1230`** | `2026-12-31` | `LHE-JED-LHE` (`20d`) | `2 / 11` | `185,000` | **`179,500`** | **`-5,500`** | **`183,000`** *(> Adult!)* | `32,000` | **Distress dump** (`3` days pre-dep) + **Child > Adult `+3,500 PKR` inversion (`AST-BUG-04`)**; asymmetric `23-KG / 46-KG` |
| **`AG-1249`** | `2027-01-13` | `MUX-JED-MUX` (`28d`) | `10 / 10` | `183,000` | **`181,000`** | **`-2,000`** | `181,000` | `32,000` | **Distress markdown** on `0%`-sold Multan block (matches MCT `#12887` at `180k`) |
| **`AG-1286`** | `2027-01-24` | `LHE-JED-LHE` (`21d`) | `10 / 38` | `177,000` | **`185,000`** | **`+8,000`** | `185,000` | `32,000` | **Highest markup (`+4.5%`)** — low wholesale acquisition (`177k`) sold at market `185k` |
| **`AG-1241`** | `2027-02-21` | `LHE-JED-LHE` (`14d`) | `3 / 20` | `190,000` | **`191,000`** | **`+1,000`** | `190,000` | `32,000` | Late-Feb scarcity markup (`+1k` adult only; child stays `190k`) |
| **`AG-1245`** | `2027-02-26` | `LHE-JED-LHE` (`21d`) | `20 / 30` | `190,000` | **`191,000`** | **`+1,000`** | `190,000` | `32,000` | Peak pre-Ramadan markup (`+1k` adult only; child stays `190k`) |

> [!WARNING]
> **PARSER TRAP #1 (`AST-BUG-01`) — `/airline-groups.php` Swaps `data-price` (Buy) and `data-category` (Sell)!**:
> On `/airline-groups.php`, `<article data-price="...">` holds the **wholesale buying cost** (`185,000` on `AG-1230`, `183,000` on `AG-1249`, `177,000` on `AG-1286`), while `data-category="179500,"` (with trailing comma!) and the visible `<p>PKR 179,500</p>` hold the **actual selling price**. Always scrape `/umrah-group-booking.php` or `/all-departure-umrah.php` where button `data-price` is the exact selling price and `data-adult_pkr` is the buying cost!

### 2.3 Seasonal Pricing Ladder & Zero Written Commission Slabs

- **Monthly Price Ladder (`27` Blocks)**:
  - **Dec 2026 (`1` block)**: `PKR 179,500` (distress close-out `AG-1230`)
  - **Jan 2027 (`13` blocks)**: `PKR 181,000 – 187,000` (`1`×`181k`, `1`×`183k`, `7`×`185k`, `4`×`187k`)
  - **Feb 2027 (`13` blocks)**: `PKR 189,000 – 191,000` (`1`×`189k`, `10`×`190k`, `2`×`191k` — clean `+4k–5k` pre-Ramadan step)
- **Zero Structured Commission Slabs**: Exhaustive inspection across every group route, `/umrah_calculator.php`, `/flights/*`, and all `11` `/newusers/*` pages confirms **ZERO written commission tables, percentage rebates, `comtype` package flags, or tiered sub-agent discount schedules** (only commented-out admin JS variable names `commission_value` / `credit_days`). The only discount text on the entire portal is homepage promo poster #3 (**`"All Airlines Discount — Upto 5% OFF"`** — a static marketing image with zero terms, eligibility rules, or automatic cart deduction). Treat all group and GDS prices as **Net B2B (`commissionDeductionPkr = 0`)**.

---

## 3. Live Sabre GDS + Sabre NDC Dynamic Flight Economics (`/flights/`)

Amaar Shoaib is Al Ramlah's **5th live GDS/NDC flight portal** (alongside TFC IATI, KPT Travelport, TravelsNetwork 6-provider GDS/NDC, and Al-Saboor Sabre GDS+NDC) — and the **second zero-2FA Sabre GDS engine**. However, unlike Al-Saboor's modern `PHP/8.5.14` Gondal Viaggi build, Amaar Shoaib runs an older **Agent1 / Journey Online Sabre SSR engine** with a **critical NDC pricing & cabin defect**.

### 3.1 Live Sample Benchmark (`LHE → JED`, `2027-01-20`, 1 ADT Economy, `brand=1`)

A single read-only live search (`POST /flights/loading.php` → `POST /flights/find-flight.php` [`6,182 ms`, `{"exitcode":0,"s_id":1}`] → `GET /flights/snrd.php?s_id=1` [`1.22 MB` SSR HTML]) returned **`50` itineraries** (**`24` Sabre EDIFACT GDS + `26` Sabre NDC**) and **`114` branded fare options** across **`11` airlines**:

| Airline | Channel | Itins | Branded Fares | Direct | `snrd.php` Displayed Min–Max (PKR) | `booking_detail.php` Verified Status |
| :---: | :---: | :---: | :---: | :---: | --: | :--- |
| **`OV`** | `Sabre` (EDIFACT GDS) | `2` | `2` | `0` | **`115,919 – 115,919`** | **VERIFIED EXACT (`PKR 115,919`)** — exact rupee match to Al-Saboor Sabre GDS! (`Y(H)`, `30 kg` / `1 PC`) |
| **`PK`** | `Sabre` (EDIFACT GDS) | `5` | `7` | `0` | `119,153 – 225,401` | Valid EDIFACT GDS (`PK:303/731 119.2k`, `PK:203/SV:589 126.6k`, `PK:203/XY:502 127.6k`, `PK/ET 164.7k`, `PK/EK 225.4k`) |
| **`XY`** | `Sabre` (EDIFACT GDS) | `5` | `5` | `0` | `119,272 – 128,088` | Valid EDIFACT GDS (`XY:884` via `DMM`, `_ULIGOW_HLIGOW` / `_ULIGOW_QLIGOW`) |
| **`WY`** | `Sabre` (EDIFACT GDS) | `2` | `4` | `0` | `122,733 – 122,733` | Valid EDIFACT GDS (`WY:5173/689`, `WY:5173/675` via `MCT`) |
| **`X1`** | `Sabre` (EDIFACT GDS) | `2` | `2` | `0` | `123,461 – 123,461` | Valid EDIFACT GDS (virtual/OV code `X1:1319/1276`, `_NOWOV`) |
| **`GF`** | `Sabre` (EDIFACT GDS) | `2` | `10` | `0` | `131,811 – 181,561` | Valid EDIFACT GDS (`GF:767/175`, `GF:767/181`, `5` branded fares each) |
| **`RJ`** | `Sabre` (EDIFACT GDS) | `3` | `3` | `0` | `200,268 – 232,588` | Valid EDIFACT GDS (2-stop `RJ:3836` via `DOH`+`AMM`) |
| **`EY`** | `Sabre` (EDIFACT GDS) | `3` | `14` | `0` | `241,049 – 241,049` | Valid EDIFACT GDS (`EY:289/615`, `EY:285/615`, `EY:285/611`, `4–5` brands) |
| **`EK`** | **`NDC`** *(BROKEN!)* | `10` | `20` | `0` | **`22,109 – 22,109`** *(PARTIAL TAX!)* | **CORRUPTED on `snrd.php`** — displays ~`PKR 22k` tax/surcharge fragment instead of ~`PKR 179k–255k` full fare! |
| **`QR`** | **`NDC`** *(BROKEN!)* | `13` | `41` | `0` | **`43,221 – 79,937`** *(PARTIAL TAX!)* | **CORRUPTED on `snrd.php`** — displays ~`PKR 43k–80k` tax/surcharge fragment instead of ~`PKR 180k–275k` full fare! |
| **`SV`** | **`NDC`** *(BROKEN!)* | **`3`** | `6` | **`3`** | **`45,852 – 45,852`** *(PARTIAL TAX!)* | **VERIFIED BROKEN on `booking_detail.php`**: True fare = **`PKR 221,792`** AND cabin = **`Business Basic C(I)` (`2 PC`)**! |
| **ALL** | **`24 GDS + 26 NDC`** | **`50`** | **`114`** | **`3`** | **EDIFACT: `115,919 – 241,049`** *(median `128,088`)* | **EDIFACT Clean (100% rupee-identical to Al-Saboor); NDC Severely Broken on `snrd.php`!** |

### 3.2 CRITICAL Sabre NDC Pricing & Business-in-Economy Defect (`booking_detail.php` Proof)

> [!CAUTION]
> **CRITICAL COMMERCIAL & DATA DEFECT — NEVER TRUST `snrd.php` NDC PRICES (`26 / 50` Itineraries!)**:
> Comparing `GET /flights/snrd.php?s_id=1` against two live checkout probes (`booking_detail.php`) exposes two severe Sabre NDC parser bugs in Amaar Shoaib's PHP backend:
> 1. **Partial / Tax-Only Fare Display on `snrd.php` (4.8× Understatement!)**: On `snrd.php`, ALL `26` Sabre NDC itineraries (`10` `EK`, `13` `QR`, `3` `SV`) print only a partial tax/fee slice — e.g., **`SV:739` Direct = `PKR 45,852`**, **`EK:625` = `PKR 22,109`**, **`QR:621` = `PKR 43,221`**. Clicking `SV:739` (`bk_id=0_33_0_NDC`) into `GET /flights/booking_detail.php` reveals the real Sabre NDC total is **`PKR 221,792`** (`+PKR 175,940` higher!). By contrast, `OV:522/285` EDIFACT GDS (`bk_id=0_0_0_Sabre`) renders **`PKR 115,919`** identically on both `snrd.php` and `booking_detail.php`.
> 2. **Economy Search Silently Returns Business Class on Saudia NDC**: Despite querying `cabin=Economy`, clicking `SV:739` (`0_33_0_NDC`) into `booking_detail.php` (`thankyou_ndc.php`) reveals hidden fields **`class_cabin[]=C`**, **`sub_class[]=I`**, label **`Business Basic C(I)`**, and **`2 PC`** checked baggage at `PKR 221,792` — matching Al-Saboor's Business-tier `SV:739` rate while Al-Saboor correctly surfaced `SV:737` Economy NDC at `PKR 152,366`.
> 3. **+2h Timezone Duration Bug on `snrd.php`**: `snrd.php` subtracts local wall-clock strings without applying `LHE (UTC+5)` → `JED (UTC+3)` offset (`OV:522` prints `14 H 35 M` on `snrd.php` vs real `12 H 35 M` on `booking_detail.php`; `SV:739` prints `05 H 40 M` vs real `03 H 40 M`).

---

## 4. Live `/umrah_calculator.php` Visa & Ground Transport Margins (`AST-SEC-07`)

Unlike Al-Saboor (where `/umrah_calculator.php` hits an auth-loop `302`), Amaar Shoaib's `/umrah_calculator.php` loads cleanly (`200 OK`, `66,258 B`) and **leaks exact SAR wholesale buying vs selling tariffs** across both active non-hotel components (`0` Makkah/Madinah hotels populated in `ajax_index.php`):

| Component | Endpoint / DOM Attribute | Currency | Wholesale Buy Rate | Selling Rate | Gross Margin | Notes |
| :--- | :--- | :---: | --: | --: | --: | :--- |
| **Umrah Visa (`id=1`, Adult & Child)** | `/umrah_calculator.php` (`data-adult-buy` / `data-adult-sell`, `data-child-buy` / `data-child-sell`) | **`SAR`** | **`485.00`** | **`500.00`** | **`+15.00 SAR`** (`+3.1%`) | Cheaper sell rate than Travel Network (`550 SAR`) and KPT (`550 SAR` sell / `530` buy)! |
| **Sharing Bus (`vehicle=1`, Route `jed mak med mak jed`)** | `POST /trate.php` (`{"rate":"65.00","selling_rate":"85"}`) | **`SAR`** | **`65.00`** | **`85.00`** | **`+20.00 SAR`** (`+30.8%`) | Only `1` transport vehicle (`1-Sharing Bus`) and `1` route configured (`POST /transport.php`). |

---

## 5. SMOKING-GUN Cross-Vendor Supply-Chain Proof (10-Peer Offline Verification)

### 5.1 `100.0%` Mathematical Proof: TFC Tours `amaar-shoaib` === `amaarshoaibtoursportal.com`

Offline cross-matching of Amaar Shoaib's `27` live blocks against TFC Tours' `amaarShoaib` (`source="amaar-shoaib"`, `27` rows) proves a **`100.0%` 1-to-1 API mirror** — closing **100% of TFC Tours' external group ticket feeds** (`upsky` → UpSky, `al-haider` → Al-Haider, `mct` → MCT/SkyPass/TN/Al-Haider, `alSaboorGroups` → Al-Saboor, and now `amaar-shoaib` → Amaar Shoaib!):

| Proof Dimension | Verified Statistical Result | Strategic & Sync Implication |
| :--- | :--- | :--- |
| **Exact Integer ID Match** | **`27 / 27` (`100.0%`)** exact `amaarshoaib.id === tfc.id` (`1215`–`1286`) | Identical underlying MySQL auto-increment primary keys (all `27` rows matched 1:1; `24/27` 2-leg direct flight match + `3/27` 3-leg `RUH` blocks matched by ID). |
| **Exact Price Pass-Through (`TFC − Live`)** | **`27 / 27` (`100.0%`)** equal **`+0 PKR`** (`179.5k`–`191k`, including distress `AG-1230` & marked-up `AG-1286`/`1241`/`1245`!) | Proves TFC resells Amaar Shoaib's selling prices verbatim at `+0 PKR` (earning via client margin / agent fee). |
| **Live Seat Parity (~8.5h Window)** | **`25 / 27` (`92.6%`)** identical live seats (`AG-1286`: `10` vs `9` [`+1`]; `AG-1223`: `1` vs `2` [`-1`]) | Confirms live real-time feed synchronization against the same `ALTAQWA TRAVELS` (`agentId=53`) seat pool. |
| **Direct-Portal Data Superiority** | TFC strips **`childPrice = 0`** & **`infantPrice = 0`** on **`27 / 27`** rows, plus hides `priceBuyAdultPkr` and `totalSeats` | Direct `amaarshoaib_mcp` recovers real **Child (`181k–190k`)** & **Infant (`32k`)** fares, total seat capacity (`536`), and wholesale cost intelligence! |

#### Representative Matched Rows (`10` of `27` Exact `1:1` TFC `amaar-shoaib` Matches)

| ID | Sector | Dep Date | Live Buy (`adult_pkr`) | Live Sell | TFC Price | `Δ` | Live Avail / TFC Avail | Live Child / Infant | TFC Child / Infant |
| :---: | :--- | :---: | --: | --: | --: | :-: | :---: | :---: | :---: |
| **`1230`** | `LHE-JED-LHE` | `2026-12-31` | `185,000` | `179,500` | `179,500` | `0` | `2 / 2` | `183,000 / 32,000` | **`0 / 0`** |
| **`1249`** | `MUX-JED-MUX` | `2027-01-13` | `183,000` | `181,000` | `181,000` | `0` | `10 / 10` | `181,000 / 32,000` | **`0 / 0`** |
| **`1218`** | `LHE-JED-LHE` | `2027-01-18` | `185,000` | `185,000` | `185,000` | `0` | `25 / 25` | `185,000 / 32,000` | **`0 / 0`** |
| **`1286`** | `LHE-JED-LHE` | `2027-01-24` | `177,000` | `185,000` | `185,000` | `0` | `10 / 9` (`+1`) | `185,000 / 32,000` | **`0 / 0`** |
| **`1280`** | `LHE-JED-LHE` | `2027-01-27` | `187,000` | `187,000` | `187,000` | `0` | `30 / 30` | `187,000 / 32,000` | **`0 / 0`** |
| **`1223`** | `LHE-JED-LHE` | `2027-02-08` | `190,000` | `190,000` | `190,000` | `0` | `1 / 2` (`-1`) | `190,000 / 32,000` | **`0 / 0`** |
| **`1284`** | `LHE-JED-RUH-LHE` | `2027-02-15` | `190,000` | `190,000` | `190,000` | `0` | `15 / 15` | `190,000 / 32,000` | **`0 / 0`** |
| **`1241`** | `LHE-JED-LHE` | `2027-02-21` | `190,000` | `191,000` | `191,000` | `0` | `3 / 3` | `190,000 / 32,000` | **`0 / 0`** |
| **`1217`** | `MUX-JED-MUX` | `2027-02-26` | `189,000` | `189,000` | `189,000` | `0` | `20 / 20` | `189,000 / 32,000` | **`0 / 0`** |
| **`1245`** | `LHE-JED-LHE` | `2027-02-26` | `190,000` | `191,000` | `191,000` | `0` | `20 / 20` | `190,000 / 32,000` | **`0 / 0`** |

### 5.2 `100%` SAER.PK Disproof & Full 10-Peer Overlap Matrix

| Peer Vendor / Portal | Overlap Count | Price Delta (`Peer − Amaar Shoaib`) | Forensic Supply-Chain Verdict |
| :--- | :---: | :--- | :--- |
| **TFC Tours (`amaar-shoaib`)** | **`27 / 27` exact IDs** | **`+0 PKR` (`27 / 27`)** | **IDENTICAL SOURCE (`100%` API mirror)**. Direct `amaarshoaib_mcp` supersedes TFC `amaar-shoaib` 1:1 (closing **100%** of TFC's external group ticket feeds!). |
| **SAER Unsolved `portal_6a47f417cb7e30814815e0c9`** (`69` rows, IDs `1893–2166`) | **`0 / 27` ID · `0 / 27` exact · `0 / 27` OB** | N/A | **`100%` DISPROVED** — multi-sector `MED/SKT/LYP` catalog with non-overlapping IDs; NOT Amaar Shoaib! |
| **SAER Unsolved `portal_6a5f38a5649a787125d1f929`** (`14` rows, IDs `719–837`) | **`0 / 27` ID · `0 / 27` exact · `0 / 27` OB** | N/A | **`100%` DISPROVED** — Air Arabia OW catalog; NOT Amaar Shoaib! |
| **SAER Other `5` Solved Portals** (`606` rows) | **`0 / 27` ID** · `1` incidental exact SV match (`portal_6a47f347`, `18-Jan SV733/738`) | SAER `6a47f347` **`+2,000 PKR`** (`187k` vs `185k`, separate allocations `10` vs `30`) | **Amaar Shoaib is NOT in SAER.PK at all** (`0/27` across all `689` rows). |
| **Al-Saboor (`alsaboorportal.com`)** | **`0` exact group** · `2` OB-only (`1245`/`940`, `1217`/`1037`) | Group disjoint; **Sabre EDIFACT GDS `OV:522` = `0 PKR` exact rupee match (`115,919`)** | Disjoint group wholesalers (`ALTAQWA` vs `IDARA`/`ROD`). Al-Saboor has clean Sabre NDC (`SV:737 152.4k`), whereas Amaar Shoaib NDC is broken on `snrd.php`. |
| **MCT Travel (`mcttravels.com` & TFC `mct`)** | **`1` exact** (`AG-1249` `13-Jan MUX-JED-MUX` `SV801/800`) | MCT `#12887` **`-1,000 PKR`** (`180k` vs `181k`) | Separate allocations sharing the same Saudia Multan flight. |
| **Travel Network (`travelnetwork.pk`)** | **`1` exact** (`AG-1221` `30-Jan LHE-JED-LHE` `SV733/732`) · `1` OB-only (`1249`) | TN `#12584` **`0 PKR`** (`185k` vs `185k`) | Independent wholesaler overlap on `SV733/732`. |
| **KPT Travels, SkyPass, UpSky, Al-Haider** | **`0` exact matches** across all `4` | N/A | **`100%` disjoint** group inventories. |

---

## 6. Prepaid Ledger & Sanitized Corporate Bank Roster (`2` Entries)

- **Settlement Model**: Journey Online double-entry `Dr`/`Cr` prepaid ledger (`/newusers/user_ledger.php`, `/newusers/pay_payments.php`). Our audited account (`Al Ramlah Travels`, Agent Code `1010`) carries **`0 Cr`** balance, **`0` credit limit**, and **`0` historical bookings** across all `5` booking modules. Funding requires manual bank transfer + receipt upload via `POST /newusers/pay_payments.php` (`Un-Posted` → `Posted`).
- **Corporate Bank Roster (`/newusers/bank-details.php` & `/newusers/pay_payments.php`)**: Only **`2` entries** exist — `1` active corporate Meezan Bank account and `1` placeholder row titled **`ALL BANKS`** filled with zeroed placeholder digits. **All account numbers and IBANs are strictly redacted.**

| # | Bank Name (Observed Verbatim) | Account Title | Account Number | IBAN | Branch / Address |
| :-: | :--- | :--- | :---: | :---: | :--- |
| **1** | **`MEEZAN BANK`** | `AMAAR SHOAIB TOURS & TRAVELS PVT LTD` | `<REDACTED_ACCOUNT>` | `<REDACTED_IBAN>` | `MAIN BOULEVARD GULBERG LAHORE` |
| **2** | **`ALL BANKS`** *(Placeholder Entry)* | `AMAAR SHOAIB TOURS & TRAVELS` | `<REDACTED_ZEROS_PLACEHOLDER>` | `<REDACTED_ZEROS_PLACEHOLDER>` | `UG : 5,6 EDEN HEIGHTS` |
