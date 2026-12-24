# 01 — Business Model, Pricing Engine, Commissions & Accounting Rules

## 1. Corporate & B2B Operating Model

**UpSky Group of Travels** (`upsky.pk`, corporate entity `UPSKY (Private) Limited`, headquartered at Plot 9/C, AZ Mall Lower Ground, Abdullah Road, Kohinoor City, Faisalabad, Punjab 37000) operates as a **Pakistani B2B Umrah Wholesaler and Airline Group Seat Consolidator**.

- **Distribution Model**: Strictly B2B (unauthenticated traffic to `/` is redirected via HTTP `302` to `/agent-login.php?red=1`). Travel agencies register offline to receive an **Agent Code** (`ag_code`), registered email, and password.
- **Supply Chain Role**: UpSky acts as both a **principal seat/hotel block holder** (purchasing bulk Air Sial / Saudia / Airblue allotments and hotel room contracts from Saudi/Pakistani suppliers) and a **multi-source reseller** (supporting `data-api="2"` external ticket aggregator APIs on `groups-by-filter-new.php`, though 100% of current live inventory is `data-api="0"` native DB).
- **Upstream Suppliers Exposed in Live Form Metadata (Across 9 Sampled Packages & Ticket Details)**:
  - **Airlines / Seat Consolidators**:
    - `AIRSIAL ID EMD` (`supplier_acc_id: 5014`) — Air Sial (`PF`) LHE & ISB blocks (`group_price: 170,050–170,578 PKR`, `s_price: 175,000 PKR`).
    - `SIX SIGMA LAHORE` (`supplier_acc_id: 642`) — Saudia (`SV`) LHE blocks (`group_price: 170,000 PKR`, `s_price: 180,000 PKR`).
    - `IMRAN MATCHLESS LAHORE SUB ACCOUNT` (`supplier_acc_id: 690`) — Saudia (`SV`) LHE & MUX blocks (`UPV813`, `UPV826`, `UPV753`, `UPV749`; `group_price: 170,000 PKR`, `s_price: 182,000 PKR`).
    - `MAHAM` (`data-sup="MAHAM"` in `ajax_view_detail.php`) — Standalone Group Ticket supplier for both Saudia (`3663`) and Airblue (`3817`, `3769`).
  - **Saudi Hotel & Shirkah Visa Suppliers**:
    - `SAFR E IBADAT TRAVEL (HOTEL SUPP)` (`supplier_acc_id: 5501`) — Makkah/Madinah hotels (`Jafria`, `Rou Khair`, `Ajwa ziafa`) + `520–530 SAR` Shirkah Visa + Transport.
    - `Karam Al Hejaz Hotel Supplier 1448 H` (`supplier_acc_id: 8005`) — Makkah/Madinah hotels (`Mukaram Hijra`, `Abraj taiba silver`, `Hotel number one 3`, `Retaj al Madina`) + `550 SAR` Shirkah Visa + Transport (`15d`/`28d`/shuttle packages).
    - `SAFEER SAKNI 1` (`supplier_acc_id: 7997`) — Madinah hotel (`Safeer sakni 1 x salam palace`, `150 SAR/night`).
    - `FIRDOUS 4 HOTEL MADINA` (`supplier_acc_id: 6409`) — Madinah hotel (`Safeer sakni 2 x Firdous 4`, `135 SAR/night`).
    - `MATHER AL JEWAR HOTEL` (`supplier_acc_id: 8440`) — Makkah hotel (`Mather Al Jewar`, `170 SAR/night`).
    - `JADDA AL KHALIL / LULU TAWHEED HOTEL MAKKAH (SAFR E IBADAT)` (`supplier_acc_id: 8452`) — Makkah hotel (`JADDA AL KHALIL`, `60 SAR/night`).
  - **Descriptive Ground Transport Records (`supplier_acc_id: 0` — NOT summed into `price`)**:
    - `Makkah Transport Co` (`0`) — `Coaster Bus 45 Seater` (`1,500/1,800` & `800/1,000` at `roe=280` → `420k/504k` & `224k/280k` PKR whole-bus metadata).
    - `VIP Luxury Transport` (`0`) — `GMC Yukon XL 2024` (`2,500/3,000` & `1,200/1,500` at `roe=280` → `700k/840k` & `336k/420k` PKR whole-vehicle metadata on `UPV794`).
- **Software Platform**: Powered by **Journey Online** (`journeyonline.pk`, *Accounting World Software by JourneyOnline*), a white-label PHP/MySQL B2B travel ERP shared by multiple Pakistani travel consolidators (residual page titles in `newusers/` still reference `Kahror Pacca Travels Pakistan` and `Fly-Etimad`).

---

## 2. Package Pricing & Commission Architecture (`package2/index.php` & `confirm-package-old.php`)

### 2.1 The Two-Tab Commission Split (`data-comtype`)

`package2/index.php` partitions all 123 live Umrah packages into two mutually exclusive UI tabs controlled by `data-comtype`:

| Tab ID | `data-comtype` | Portal Label & Subtitle | Live Cards | Hotel Combos | Airlines Observed | Shared Price Range (PKR) |
| :--- | :-: | :--- | :-: | :-: | :--- | :--- |
| `#comTab0` | `0` | **Non-Commission Packages** — *"Net rates, no agent commission"* | **49** | **140** | 100% **Air Sial** (`PF`) | `240,400 – 320,800` |
| `#comTab1` | `1` | **Commission Packages** — *"Earn commission on every booking"* | **74** | **159** | **Saudi Arabian Airlines** (`SV`, 73) + 1 unlabeled | `275,800 – 368,500` |

> **Zero Flight Overlap**: Across all 123 live packages, `0` flights appear in both tabs. In the current snapshot, the split cleanly mirrors airline inventory: Air Sial blocks are priced net (`comtype=0`), while Saudia blocks are priced gross-commissionable (`comtype=1`) and carry a trailing `" n"` convention on hotel names (e.g., `Mather Al Jewar (550m) or similar n`).

### 2.2 Single-Rupee Component Deconstruction (Empirically Verified)

Because `package2/confirm-package-old.php` serializes every pricing component (both internal wholesale buying cost and portal selling price) into hidden `<input>` tags, we reconstructed UpSky's **exact** pricing math down to the single rupee for both tabs.

#### Example A — Non-Commission (Net) Package: `UPV736` (`comtype=0`, Air Sial `PF21D-LHE`, 21 Days, Quad)

| Component | Upstream Supplier | Buying Formula / Cost (PKR) | Selling Price (PKR) | UpSky Internal Margin (PKR) |
| :--- | :--- | :--- | ---: | ---: |
| **Return Group Ticket** (`PF 716 / PF 717`, LHE-JED-LHE, 20 KG, Meal) | `AIRSIAL ID EMD` (`5014`) | `group_price = 170,578` | **`175,000`** | `+4,422` |
| **Makkah Hotel Leg 1** (`Jafria 600m or similar`, 6N: `2027-01-03` → `01-09`) | `SAFR E IBADAT TRAVEL` (`5501`) | `160 SAR/night`, `df_roe=76` → `buying_price = 18,000` | **`18,000`** | `0` |
| **Madinah Hotel Leg 2** (`Safeer sakni 1 x salam palace 500m`, 8N: `01-09` → `01-17`) | `SAFEER SAKNI 1` (`7997`) | `150 SAR/night` → `buying_price = 22,500` | **`31,500`** | `+9,000` |
| **Makkah Hotel Leg 3** (`Jafria 600m or similar`, 6N: `01-17` → `01-23`) | `SAFR E IBADAT TRAVEL` (`5501`) | `160 SAR/night` → `buying_price = 18,000` | **`16,950`** | `-1,050` |
| **Umrah Visa + Shared Transport** (`visa_type="transport"`, `JED-MAK-MED-MAK-JED`) | `SAFR E IBADAT TRAVEL` (`5501`) | `520 SAR × 76 = 39,520` | **`41,250`** (`550 SAR × 75`) | `+1,730` |
| **TOTAL PER ADULT (QUAD)** | — | **`268,598`** | **`282,700`** | **`+14,102`** |

- **Verification**: `175,000 + 18,000 + 31,500 + 16,950 + 41,250 = 282,700 PKR` — **exact match** to the displayed Quad cell on `package2/index.php` (`data-base-price="282700"`).
- **Double-Room Scaling Verification (`room_type=double` on `UPV736`)**:
  - Ticket: `175,000` + Makkah Leg 1: `36,000` (`2×18,000`) + Madinah Leg 2: `63,000` (`2×31,500`) + Makkah Leg 3: `34,950` + Visa: `41,250` = **`350,200 PKR`** — **exact match** to the displayed Double cell (`data-base-price="350200"`).
  - Note: Hotel per-person costs scale inversely with room occupancy (`Quad = room_rate/4`, `Triple = room_rate/3`, `Double = room_rate/2`), while Ticket (`175,000`) and Visa (`41,250`) remain fixed per person!

#### Example B — Commission (Gross) Package: `UPV725` (`comtype=1`, Saudia `SV21D-LHE`, 21 Days, Quad)

| Component | Upstream Supplier | Buying Formula / Cost (PKR) | Selling Price (PKR) | UpSky Gross Margin (PKR) |
| :--- | :--- | :--- | ---: | ---: |
| **Return Group Ticket** (`SV 733 / SV 734`, LHE-JED-LHE, 23/46 KG, Meal) | `SIX SIGMA LAHORE` (`642`) | `group_price = 170,000` | **`180,000`** | `+10,000` |
| **Makkah Hotel Leg 1** (`Mather Al Jewar 550m or similar n`, 6N: `12-30` → `01-05`) | `MATHER AL JEWAR HOTEL` (`8440`) | `170 SAR × 6 × 75 / 4 = 19,125` | **`38,000`** | `+18,875` |
| **Madinah Hotel Leg 2** (`Rou Khair 400m or similar n`, 8N: `01-05` → `01-13`) | `SAFR E IBADAT TRAVEL` (`5501`) | `380 SAR × 8 × 75 / 4 = 57,000` | **`64,000`** | `+7,000` |
| **Makkah Hotel Leg 3** (`Mather Al Jewar 550m or similar n`, 7N: `01-13` → `01-20`) | `MATHER AL JEWAR HOTEL` (`8440`) | `170 SAR × 7 × 75 / 4 = 22,312.5` | **`52,550`** | `+30,237.5` |
| **Umrah Visa + Shared Transport** (`visa_type="transport"`, `JED-MAK-MED-MAK-JED`) | `SAFR E IBADAT TRAVEL` (`5501`) | `530 SAR × 75 = 39,750` | **`41,250`** (`550 SAR × 75`) | `+1,500` |
| **TOTAL PER ADULT (QUAD)** | — | **`308,187.5`** | **`375,800`** | **`+67,612.5`** |

- **Verification**: `180,000 + 38,000 + 64,000 + 52,550 + 41,250 = 375,800 PKR` — **exact match** to the displayed Quad cell (`data-base-price="375800"`).

#### Cross-Catalog Economics Summary Across All 9 Sampled `confirm-package-old.php` Pages

| Package | Tab / Duration / Sector | Airline (`flight_no`) | Stay Split (Nights) | Ticket Buy → Sell (PKR) | Hotel Sum Buy → Sell (Quad PKR) | Visa Buy → Sell (PKR) | Total Buy → Sell (Quad PKR) | UpSky Gross Margin |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | ---: |
| **`UPV736`** | `comtype=0` · 21d · LHE | Air Sial (`PF 716/717`) | `6N MAK + 8N MAD + 6N MAK` | `170,578 → 175,000` | `58,500 → 66,450` | `39,520 → 41,250` | `268,598 → 282,700` | **`+14,102`** |
| **`UPV739`** | `comtype=0` · 21d · LHE (`transport=""`) | Air Sial (`PF 716/717`) | `6N MAK + 8N MAD + 6N MAK` | `170,578 → 175,000` | `33,750 → 37,150` | `40,280 → 41,250` | `244,608 → 253,400` | **`+8,792`** |
| **`UPV730`** | `comtype=0` · 21d · ISB (Shuttle) | Air Sial (`PF 718/719`) | `6N MAK + 8N MAD + 6N MAK` | `170,050 → 175,000` | `31,500 → 33,775` | `40,280 → 40,125`* | `241,830 → 248,900` | **`+7,070`** |
| **`UPV725`** | `comtype=1` · 21d · LHE | Saudia (`SV 733/734`) | `6N MAK + 8N MAD + 7N MAK` | `170,000 → 180,000` | `98,437.5 → 154,550` | `39,750 → 41,250` | `308,187.5 → 375,800` | **`+67,612.5`** |
| **`UPV813`** | `comtype=1` · 21d · LHE (*Unlabeled `airline=""`*) | Saudia (`SV 735/738`) | `6N MAK + 8N MAD + 6N MAK` | `170,000 → 182,000` | `69,750 → 102,050` | `39,750 → 41,250` | `279,500 → 325,300` | **`+45,800`** |
| **`UPV826`** | `comtype=1` · **15d** · LHE | Saudia (`SV 733/732`) | `4N MAK + 6N MAD + 5N MAK` | `170,000 → 182,000` | `82,406.3 → 112,450` | `41,250 → 41,250` | `293,656.3 → 335,700` | **`+42,043.7`** |
| **`UPV753`** | `comtype=1` · **28d** · MUX (Shuttle) | Saudia (`SV 801/800`) | `8N MAK + 12N MAD + 7N MAK` | `170,000 → 182,000` | `39,656.25 → 69,750` | `41,525 → 41,250`* | `251,181.25 → 293,000` | **`+41,818.75`** |
| **`UPV794`** | `comtype=1` · 21d · LHE (`transport!=""`) | Saudia (`SV 733/738`) | `6N MAK + 8N MAD + 6N MAK` | `170,000 → 180,000` | `60,750 → 109,950` | `39,750 → 41,250` | `270,500 → 331,200` | **`+60,700`** |
| **`UPV749`** | `comtype=1` · 21d · MUX (Shuttle + `transport!=""`) | Saudia (`SV 801/800`) | `6N MAK + 8N MAD + 6N MAK` | `170,000 → 182,000` | `28,125 → 58,150` | `41,525 → 41,250`* | `239,650 → 281,400` | **`+41,750`** |

> \* *ROE Inversion Notes*: On `UPV730` (`comtype=0` ISB), `visa_sell_price = 535 SAR × 75 = 40,125 PKR` vs `visa_buy_price = 530 SAR × 76 = 40,280 PKR` (`-155 PKR` visa spread). On `UPV753` and `UPV749`, `visa_buy_roe = 75.5` (`550 × 75.5 = 41,525 PKR`) vs `visa_sell_roe = 75` (`41,250 PKR`). Across **all 9 packages**, `infant_price = 72,000 PKR` (`37,000 + 35,000`), `selling_no_bed = 0`, and `visa_type = "transport"` (`visa_route = "JED-MAK-MED-MAK-JED"`). Notice how every `comtype=0` Net package earns UpSky only **`PKR 7,070 – 14,102`** total margin, whereas every `comtype=1` Commission package embeds **`PKR 41,750 – 67,612.5`** gross margin to fund the off-screen agency commission slab!

### 2.3 Where Agent Commission Actually Lives

1. **No Frontend Commission Figure**: Despite `comTab1` proclaiming *"Commission Packages — Earn commission on every booking"*, **zero numeric commission rates, percentages, or deduction fields exist anywhere in the DOM, JS, or checkout summary of `package2/index.php` or `confirm-package-old.php`**.
2. **Embedded Inside Gross Hotel Markups**: Comparing `UPV736` (`comtype=0`, gross margin `PKR 14,102`) against `UPV725` (`comtype=1`, gross margin `PKR 67,612.5`) proves that `comtype=1` packages bake a substantial commission pool (~PKR 53k wider spread) directly into the per-leg hotel `selling_price[]` values.
3. **Off-Screen Settlement**: When an agency books a `comtype=1` package, the checkout form posts the **gross** `final_price` (`375,800 × pax`), and UpSky settles the agency's negotiated B2B commission (Al Ramlah's confirmed `PKR 22,000/pax` slab) via back-office ledger credit/adjustment or discounted invoice settlement in Journey Online's accounting system.
4. **Agent Retail Markup Tool (Client-Side Only)**: Both `package2/index.php` and `package/index-v2.php` provide a client-side markup widget (`markupType`: `percent` | `fixed`, `markupInput`) that dynamically updates displayed prices (`markedUpPrice(base)`), bakes markup into screenshot copies (`copyCardImage`) and printable posters (`poster.php?id=...&mt=...&mv=...`), and — problematically — passes the marked-up price into `?price=${total}` when clicking `Book Now`!

> [!IMPORTANT]
> **Owner-Verified Offline Commercial Commission Policy (`2026-12-24` — Dual-Mode Alignment Confirmed)**:
> Confirming alignment between UpSky's portal `data-comtype` tabs (which expose `0` numeric commission figures in the DOM/JS) and Al Ramlah's real commercial settlement:
> - **`comtype=1` Commission Packages (`upstream_source = "commission"`, Saudia)**: **`22,000 PKR` fixed commission deducted** (`commissionDeductionPkr = 22000`, `priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 22,000`), reconciling directly with the `+PKR 41,750–67,612.5` gross margin pool embedded in `comtype=1` hotel markups.
> - **`comtype=0` Non-Commission Packages (`upstream_source = "non_commission"`, Air Sial)** & **Group Airline Tickets**: **`0` commission deduction** (`commissionDeductionPkr = 0`, `priceBasis: "b2b_net"`), reconciling directly with `comtype=0`'s thin `+PKR 7,070–14,102` net margin and ticket-only spreads.

---

## 3. Passenger, Occupancy, Child & Infant Rules

### 3.1 Umrah Packages (`package2/confirm-package-old.php`)

- **Room Occupancy Locking (`guestsPerCard`)**:
  - `shared` & `quad`: `guestsPerCard = 1`. Agents may book **any integer number of beds** (`1..totalSeats`).
  - `double` (`guestsPerCard = 2`) & `triple` (`guestsPerCard = 3`): Enforced in **whole-room multiples** (`totalPax = rooms * guestsPerCard`, `maxRooms = Math.floor(totalSeats / guestsPerCard)`). Booking 1 Double room requires entering 2 passengers; booking 1 Triple requires 3 passengers.
- **Child With Bed**: Priced identically to Adult (`let childPrice = price;`), occupies `1` airline seat and `1` hotel bed (`count = adults + children <= totalSeats`).
- **Child Without Bed (CWB)**: Dedicated section `"Child Without Bed (No Seat Limit)"` (`#addChildNoBedRow`, `child_bed_type[] = "0"`). Priced from hidden input `#selling_no_bed` (currently `0` on both `UPV736` and `UPV725`, indicating UpSky has the schema column `selling_no_bed` / `buying_no_bed` wired but unpopulated on current packages). Notably, JS does **not** enforce airline seat caps on CWB rows (`"No Seat Limit"`), even though a child aged 2–11 legally requires an airline seat!
- **Infants (`< 2 years`)**:
  - Maximum `10` infants per booking; occupies `0` beds and `0` seats.
  - **Exact Formula**: `infantPrice = parseFloat(inf_visa_selling) + parseFloat(s_infant_pkr)`
  - Live values on BOTH `UPV736` and `UPV725`:
    - `inf_visa_selling = 37,000 PKR` (vs buying `460 SAR × 76 = 34,960 PKR`)
    - `s_infant_pkr = 35,000 PKR` (vs buying `30,000 PKR`)
    - **Total Package Infant Selling Price = `PKR 72,000`** (vs UpSky buying cost `PKR 64,960`, UpSky margin `+PKR 7,040`).

### 3.2 Group Airline Tickets (`all-departure-umrah.php` & `groups-by-filter-new.php`)

- **Seat Allocation Math**: `total_seat = adults + childs` (infants occupy `0` seats). Must satisfy `total_seat <= ava_seats`.
- **Age Enforcement on Departure Date**:
  - **Child (`human_type = 2`, titles `Mstr`/`Miss`)**: `(departureDate - dob) <= 4,380 days` (12 years).
  - **Infant (`human_type = 3`, title `INF`)**: `(departureDate - dob) <= 730 days` (2 years).
  - **Adult (`human_type = 1`, titles `Mr`/`Mrs`/`Ms`)**: 12+ years.
- **Live Ticket Pricing & Leaked Wholesale Margins (V1 `all-departure-umrah.php`, 46/46 live flights)**:
  - **Adult Selling (`data-price`)**: `PKR 178,000 – 187,000` vs **Leaked Wholesale Cost (`data-adult_pkr`)**: `PKR 175,000 – 179,000` → UpSky margin **`PKR 3,000 – 10,000`**.
  - **Child Selling (`data-pchild`)**: Identical to Adult selling (`PKR 178,000 – 187,000`) vs **Leaked Cost (`data-child_pkr`)**: `PKR 155,000` → UpSky margin **`PKR 23,000 – 32,000`**.
  - **Infant Selling (`data-pinfant`)**: `PKR 34,998 – 35,000` vs **Leaked Cost (`data-infant_pkr`)**: `PKR 27,999 – 28,000` → UpSky margin **`PKR 7,000`**.
  - **Multi-Currency Support**: Booking JS checks `currency != 'PKR'` and supports a `reo` (rate of exchange) multiplier, though 100% of current live tickets are denominated in `PKR`.

### 3.3 Custom Umrah Calculator (`umrah_calculator.php`)

- **Max Stay Rule**: Up to `30` nights per hotel leg (`nights > 30` disables submit and triggers `"More than 30 Nights Not Allowed"`).
- **Room Modes**: `private` (1–5 rooms per leg) vs `sharing` (per-bed mode; switches column header from `Rooms` to `Beds`).
- **Visa Rates (Live HTML `<option>` Attributes — SAR unless noted)**:
  - `11,SHIRKAH MAKKAH`: Adult Buy `580` / Sell `580` | Child Buy `580` / Sell `580`
  - `12,ONLY VISA-1447H`: Adult Buy `550` / Sell `550` | Child Buy `550` / Sell `550`
  - `15,Only Visa`: Adult Buy `540` / Sell `600` (+60 SAR margin) | Child Buy `540` / Sell `600`
  - `16,LS ONLY VISA`: Adult Buy `850` / Sell `850` | Child Buy `850` / Sell `850`
  - `13,Testing Visa Type` *(production test artifact)*: Adult Buy `100,000` / Sell `150,000` | Child Buy `80,000` / Sell `100,000`
- **Transport Rates (`transport.php` + `trate.php` — Complete 100% Vehicle × Route Matrix)**:
  - **Vehicle `1` (`7 Seater`)**:
    - `JED-MKH-JED` → `{"rate": "500.00", "selling_rate": "600"}` (`+100` margin, denominated in **SAR**).
    - `JED-MAKK` → `{"rate": "350.00", "selling_rate": "350"}` (`0` margin, denominated in **SAR**).
  - **Vehicle `3` (`ROUND TRIP (JED-MAK-MAD-MAK-JED)`)**: Returns **0 routes** (`<option value=''>Select Route</option>`).
  - **Vehicle `4` (`SUV & Seater`)**:
    - `makkah to madinah to jeddah` → `{"rate": "25000.00", "selling_rate": "40000"}` (`+15,000` margin — **denominated in PKR (`25,000` / `40,000`), mixing PKR and SAR inside the exact same `trate.php` JSON schema without a currency indicator!**).
  - *(Note: Vehicle ID `2` is absent from `#vehicle` `<option>`s.)*

---

## 4. Payments, Top-Ups, Credit & Double-Entry Ledger (`newusers/`)

- **Payment Method**: Bank transfer / deposit slip upload (`newusers/pay_payments.php`) against UpSky's corporate bank accounts listed on `newusers/bank-details.php`:
  - **Habib Bank Limited** — Title: `UPSKY(Private)limited` (Account `<REDACTED_ACCOUNT_NO>`)
  - **Meezan Bank Ltd** — Title: `K.J. TRAVELS` (Account `<REDACTED_ACCOUNT_NO>`)
- **Top-Up Workflow**: Agent submits Date (`c_date`), Description (`desc`), Bank Account (`bank`), Amount (`amount`), and Receipt Attachment (`attach`). Voucher enters state **`Un-Posted`** until UpSky accounting verifies the bank transfer and flips status to **`Posted`**, crediting the agent's ledger.
- **Double-Entry Accounting Ledger (`newusers/user_ledger.php` & `newusers/ledpdf.php`)**:
  - Standard accounting columns: `V#.` (Voucher #), `Dated`, `Description`, `Debit`, `Credit`, `Balance` (`Dr` / `Cr`).
  - Opening Balance + Running Balance + Total Debit + Total Credit + Closing Balance (`0.00 Dr` shown on dashboard KPI card `Account Closing`).
  - Printable ledger statement (`ledpdf.php`) includes a discrepancy notice footer and supports browser print/PDF save.
  - **Historical Wide-Range Verification (`2024-01-01` to `2027-12-31`)**: Querying `user_ledger.php`, `all-bookings.php` (`bk_status=4`), `all-airline_booking.php`, `all-airline_booking-umrah.php`, `all-umrah_booking.php`, `pay_payments.php`, and `package-booking-full.php` across `2024-01-01..2027-12-31` confirms **`0` historical bookings, `0` payment top-ups, and `0` ledger rows** (`Opening Balance: 0 Cr`, `Total Debit: 0.00`, `Total Credit: 0.00`, `Closing Balance: 0.00`) on this B2B agency account to date. Commission credit voucher formatting on `user_ledger.php` should therefore be audited upon the first settled `comtype=1` booking.
- **Booking Status Lifecycle** (observed in `newusers/all-bookings.php` filter dropdown):
  - `On Request` → `Partial` → `Confirm` → `Cancel`
- **Cancellation / Refund Policies**: No automated self-service cancellation or refund button is exposed in the agent portal (`newusers/`). All cancellations, seat releases, and refund adjustments are handled offline via UpSky's 24/7 WhatsApp / support desk and posted as manual credit/debit vouchers to the agent's ledger.
