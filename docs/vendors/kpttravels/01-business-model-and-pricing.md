# 01 — Business Model, Direct Allotments & Single-Rupee Pricing Economics

> **Primary Evidence**: All equations, margins, supplier IDs, and currency rates below are proven to **`0.00 PKR` arithmetic error** from `8` captured confirmation detail pages (`meta/detail-hidden-economics.json` — `confirm-hotelpkg-890/916`, `confirm-package-890/916/933`, `confirm-ticket-890/916/933`), all `66` live flight cards / `594` hotel combos (`meta/kpt-package2-parsed.json`), `37` contracted SAR hotel rows (`meta/kpt-hotel-rates-parsed.json`), `trate.php` / `umrah_calculator.php` AJAX captures, `users/pay_payments.php` / `users/user_ledger.php`, and the offline 7-portal SAER cross-match (`meta/cross-vendor-proof.json`).

---

## 1. Corporate Identity & Supply-Chain Positioning

- **Legal & Trade Name**: **Kahror Pacca Travels Pvt Ltd** (`KPT Travels`), operating its B2B wholesale ERP at `https://b2b-kpttravels.com` and B2C marketing portal at `https://kpttravels.com`.
- **Head Office & Operations**: Office #2 Mezzanine Floor, Ghausia Plaza, Jinnah Avenue China Chowk, Blue Area, Islamabad (with historical Kahror Pacca / Southern Punjab roots reflected in its Multan flight hub). 24/7 support helpline `+92 304 111 1326`, WhatsApp booking desks `+92 301 883 1111` & `+92 324 882 1111`, corporate emails `Support@kpttravels.com` and `info@b2b-kpttravels.com`.
- **Market Positioning**: **100% Multan (`MUX`) Direct Airline-Allotment Umrah Wholesaler**. Unlike multi-city consolidators (`UpSky` centered on `LHE`/`ISB`/`LYP`, `SAER` aggregating 7 external portals across `LHE`/`ISB`/`MUX`/`LYP`/`SKT`), **every single one of KPT's `66` live Umrah departures originates from Multan (`MUX`)** — including **`18` direct PIA `MUX-MED-MUX` blocks landing directly in Madinah (`MED`)**.
- **Direct Airline Originator Proof (Hidden Supplier Accounting Ledger)**: Every `confirm-package-old.php` and `confirm-ticket-only.php` HTML form embeds the ERP's internal accounting ledger supplier (`supplier_acc_id` & `supplier_acc_name`). Unlike resellers that show third-party consolidator accounts, KPT's hidden fields prove **direct airline PSA/Group seat allotments** across all three carriers:

| Carrier | Flight Cards | Available Seats | Sector(s) | Baggage | Hidden `supplier_acc_id` | Hidden `supplier_acc_name` |
| :--- | :---: | :---: | :--- | :--- | :---: | :--- |
| **Saudi Arabian Airlines (`SV`)** | `23` | `284` | `MUX-JED-MUX` (`23`) | `23+23+7 KG` (mostly), `23+7 KG` | `1081` | `SAUDI AIRLINE` |
| **Pakistan International Airlines (`PK`)** | `18` | `251` | `MUX-MED-MUX` (`17`), `MUX-MED-MED` (`1` typo) | `30+7 KG` | `2461` | `PIA PSA  ADVANCE EMD 2025` |
| **Airblue (`PA`)** | `25` | `487` | `MUX-JED-MUX` (`25`) | `20 KG` | `1055` | `R/A AIR BLUE (GROUPS)` |
| **Haramain Hotels & Shirkah Visa** | `594` combos | — | `JED-MAK-MED-MAK-JED` / `MED-MAK-MED` | — | `1254` | `Test 1` *(internal KSA land/visa ledger bucket)* |

> **Accounting Insight**: Notice `supplier_acc_id_h[] = 1254` and `supplier_acc_id_v = 1254` (`"Test 1"`) across all captured packages (`890`, `916`, `933`). KPT records all Saudi hotel rooms and Shirkah Umrah visas under a single internal KSA supplier placeholder account in Journey Online while tracking each airline's EMD/allotment separately (`1081`, `2461`, `1055`).

---

## 2. Exact Closed-Form Pricing Engine (`0.00 PKR` Error)

### 2.1 Master Currency Rate (`df_roe`)

Across all `8` captured confirmation pages (`SV 890`, `PK 916`, `PA 933`), KPT locks a single uniform SAR-to-PKR exchange rate:

$$\text{df\_roe} = \text{visa\_buy\_roe} = \text{visa\_sell\_roe} = \text{inf\_buying\_roe} = \text{inf\_selling\_roe} = \text{transport\_buy\_roe} = \text{transport\_sell\_roe} = \mathbf{75.00\text{ PKR/SAR}}$$

*(Compare: `UpSky` also uses `75.00 PKR/SAR` on the same Journey Online ERP, whereas `SAER` uses `75.50 PKR/SAR`.)*

### 2.2 The Dual-Margin Split Discovery (Why Ticket-Only Beats SAER While Full Packages Embed `+30k–35k` Airfare Markup)

A critical forensic discovery from comparing `package2/confirm-ticket-only.php` against `quick-package/confirm-package-old.php` (Ticket + Visa + Transport) and `package2/confirm-package-old.php` (Full Package) for the **exact same `package_id`** is that **KPT operates two completely different airline selling prices for the same seat**:

1. **Ticket-Only Mode (`confirm-ticket-only.php`)** applies a razor-thin wholesale seat margin of **`+PKR 3,000` to `+PKR 7,000`** over KPT's wholesale airline buy cost (`group_price` / `adult_pkr`):
   - **Saudia (`890`)**: Buy `177,000` → Ticket-Only Adult **`182,000`** (`+5,000` margin, `2.82%`)
   - **PIA (`916`)**: Buy `172,000` → Ticket-Only Adult **`175,000`** (`+3,000` margin, `1.74%`)
   - **Airblue (`933`)**: Buy `157,000` → Ticket-Only Adult **`164,000`** (`+7,000` margin, `4.46%`)
2. **Bundled Package Mode (`quick-package/confirm-package-old.php` & `package2/confirm-package-old.php`)** switches away from Ticket-Only pricing and instead bills the hidden internal `s_price` (`s_adult_pkr`), which embeds a **`+PKR 30,000` to `+PKR 35,000`** airfare markup over wholesale buy:
   - **Saudia (`890`)**: Buy `177,000` → Internal `s_price` **`212,000`** (`+35,000` over buy; `+30,000` over Ticket-Only!)
   - **PIA (`916`)**: Buy `172,000` → Internal `s_price` **`202,000`** (`+30,000` over buy; `+27,000` over Ticket-Only!)
   - **Airblue (`933`)**: Buy `157,000` → Internal `s_price` **`192,000`** (`+35,000` over buy; `+28,000` over Ticket-Only!)

> **Why `visaTransportDeltaPkr` on `/package2/index.php` Looks Like `PKR 68,250–72,250`**: On the listing card, `Ticket+Visa+Transport` minus `Ticket-Only` equals `PKR 68,250` (`PK`), `69,250` (`PA`), or `71,250` (`SV`). That delta is **NOT** a `71k` visa fee — it is the exact sum of `visa_sell_pkr (41,250)` **PLUS** the hidden airfare jump `(s_price − ticket_only) = PKR 27,000–31,000`!

### 2.3 Exact Visa + Transport Component (`visa_type = "transport"`)

In all `8/8` captured detail pages across `SV`, `PK`, and `PA`, the Umrah visa is configured with `visa_type = "transport"` — meaning **shared inter-city Saudi bus transport is bundled directly inside the Shirkah visa tariff** while separate private transport hidden fields (`transport_buy_pkr[]`, `transport_sell_pkr[]`) remain `0`:

| Passenger Tier | Buy Rate (SAR) | Buy PKR (`× 75`) | Sell Rate (SAR) | Sell PKR (`× 75`) | KPT Visa Margin | `visa_route` |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Adult / Child (with bed)** | `530 SAR` | `PKR 39,750` | **`550 SAR`** | **`PKR 41,250`** | `+20 SAR` (`+PKR 1,500`) | `JED-MAK-MED-MAK-JED` (`SV`/`PA`) or `MED-MAK-MED` (`PK`) |
| **Infant (`< 2 yrs`)** | `460 SAR` | `PKR 34,500` | **`480 SAR`** | **`PKR 36,000`** | `+20 SAR` (`+PKR 1,500`) | Same as parent package |

### 2.4 Exact Hotel Room-Tier Formula (`0.00 PKR` Error Across Shared / Quad / Triple / Double)

Each hotel stay leg in KPT's ERP stores a whole-room nightly SAR rate (`buying_per[]` and `selling_per[]`) and night count (`hotel_nights[]`). The per-person PKR hotel component for any room occupancy tier is **exact to the single rupee**:

$$\text{WholeRoomStayPKR} = \sum_{\text{leg} \in \{1,2,3\}} \bigl(\text{selling\_per}_{\text{leg}} \times \text{nights}_{\text{leg}} \times 75\bigr)$$

$$\text{HotelSharePKR}(\text{tier}) = \frac{\text{WholeRoomStayPKR}}{d(\text{tier})}, \quad d(\text{shared}) = 5,\; d(\text{quad}) = 4,\; d(\text{triple}) = 3,\; d(\text{double}) = 2$$

$$\text{FullPackagePKR}(\text{tier}) = \text{s\_price} + \text{visa\_sell\_pkr}\,(41{,}250) + \text{HotelSharePKR}(\text{tier})$$

#### Single-Rupee Proof #1 — Saudia `package_id=890` (`SV801/SV800`, 20d `MUX-JED-MUX`, Combo 11 / `entry_no=4864`)

- **Legs (3-leg `MAK-MAD-MAK`)**:
  1. `qasar e saad (shuttle)` (Makkah, `6N`, `2–8 Jan`): buy `40` / sell `45 SAR/N` → whole room `45 × 6 × 75 = 20,250 PKR` (`÷ 5 = 4,050` sell; buy `3,600`)
  2. `Rehab Al Madaen Hotel/ALIA Daoudia` (Madinah, `8N`, `8–16 Jan`): buy `115` / sell `120 SAR/N` → whole room `120 × 8 × 75 = 72,000 PKR` (`÷ 5 = 14,400` sell; buy `13,800`)
  3. `QASAR E SAAD (SHUTTLE)` (Makkah, `6N`, `16–22 Jan`): buy `40` / sell `45 SAR/N` → whole room `45 × 6 × 75 = 20,250 PKR` (`÷ 5 = 4,050` sell; buy `3,600`)
- **Total Whole-Room Stay**: `20,250 + 72,000 + 20,250 = PKR 112,500` (wholesale buy whole-room: `PKR 105,000`; hotel margin `+PKR 7,500/room` = `+PKR 1,500/pax` on Sharing).
- **Base (`s_price + visa_sell_pkr`)**: `212,000 + 41,250 = PKR 253,250` (matches `confirm-package-890-sv-tixvisa.html` = `253,250.00` to `0.00 PKR`).

| Tier | Divisor `d` | Formula (`253,250 + 112,500 ÷ d`) | Calculated PKR | Live `/package2/index.php` PKR | Error |
| :--- | :---: | :--- | :---: | :---: | :---: |
| **Shared (Quint)** | `5` | `253,250 + 22,500` | `275,750` | **`275,750`** | **`0.00`** |
| **Quad** | `4` | `253,250 + 28,125` | `281,375` | **`281,375`** | **`0.00`** |
| **Triple** | `3` | `253,250 + 37,500` | `290,750` | **`290,750`** | **`0.00`** |
| **Double** | `2` | `253,250 + 56,250` | `309,500` | **`309,500`** | **`0.00`** |

#### Single-Rupee Proof #2 — PIA `package_id=916` (`PK715/PK716`, 28d `MUX-MED-MUX`, Combo 20 / `entry_no=5098`)

- **Legs (3-leg `MAD-MAK-MAD` — Madinah-first arrival!)**:
  1. `REHAB AL MADAEN HOTEL` (Madinah, `4N`, `2–6 Jan`): buy `100` / sell `120 SAR/N` → Sharing sell `120 × 4 × 75 ÷ 5 = 7,200 PKR` (buy `6,000`)
  2. `QASAR E SAAD (SHUTTLE)` (Makkah, `20N`, `6–26 Jan`): buy `35` / sell `45 SAR/N` → Sharing sell `45 × 20 × 75 ÷ 5 = 13,500 PKR` (buy `10,500`)
  3. `REHAB AL MADAEN HOTEL` (Madinah, `4N`, `26–30 Jan`): buy `100` / sell `120 SAR/N` → Sharing sell `120 × 4 × 75 ÷ 5 = 7,200 PKR` (buy `6,000`)
- **Total Hotel Sharing**: `7,200 + 13,500 + 7,200 = PKR 27,900` (buy `PKR 22,500`, `+PKR 5,400/pax` hotel margin).
- **Ticket + Visa (`s_price + visa`)**: `202,000 + 41,250 = PKR 243,250` (matches `confirm-package-916-pk-tixvisa.html` = `243,250.00` to `0.00 PKR`).
- **Full Package Sharing**: `243,250 + 27,900 = PKR 271,150` (matches `confirm-hotelpkg-916-pk-shared.html` = `271,150` to **`0.00 PKR`**).

#### Single-Rupee Proof #3 — Airblue `package_id=933` (`PA-870/PA-871`, 21d `MUX-JED-MUX`)

- **Airline Buy**: Adult `157,000`, Child `142,000`, Infant `23,184` (Supplier `1055 R/A AIR BLUE (GROUPS)`).
- **Ticket-Only (`confirm-ticket-933-pa.html`)**: Adult `164,000` (`+7,000`), Child `149,000` (`-15,000` vs Adult), Infant `30,000` (`+6,816` over buy).
- **Ticket + Visa (`confirm-package-933-pa-tixvisa.html`)**: `s_price (192,000) + visa_sell_pkr (41,250) = PKR 233,250.00` (**`0.00 PKR` error**).

### 2.5 End-to-End Component & Margin Summary Across All 3 Airlines

| Component / Metric | Saudia `890` (`20d` `MUX-JED`) | PIA `916` (`28d` `MUX-MED`) | Airblue `933` (`21d` `MUX-JED`) |
| :--- | :---: | :---: | :---: |
| **Airline Buy (`adult_pkr`)** | `177,000` | `172,000` | `157,000` |
| **Ticket-Only Adult Sell** | **`182,000`** (`+5,000`) | **`175,000`** (`+3,000`) | **`164,000`** (`+7,000`) |
| **Ticket-Only Child Sell** | **`162,000`** (`-20,000` vs Adult) | **`160,000`** (`-15,000` vs Adult) | **`149,000`** (`-15,000` vs Adult) |
| **Ticket-Only Infant Sell** | **`30,000`** (`+2,000` vs `28k` buy) | **`30,000`** (`+2,000` vs `28k` buy) | **`30,000`** (`+6,816` vs `23,184` buy) |
| **Package Internal Airfare (`s_price`)** | `212,000` (`+35,000` vs buy) | `202,000` (`+30,000` vs buy) | `192,000` (`+35,000` vs buy) |
| **Visa + Bus Sell (`550 SAR × 75`)** | `41,250` (`+1,500` vs `39,750` buy) | `41,250` (`+1,500` vs `39,750` buy) | `41,250` (`+1,500` vs `39,750` buy) |
| **Ticket + Visa + Transport Total** | **`253,250`** (`+36,500` gross) | **`243,250`** (`+31,500` gross) | **`233,250`** (`+36,500` gross) |
| **Full Package Sharing (Entry Combo)** | **`275,750`** (`+38,000` gross) | **`271,150`** (`+36,900` gross) | `253,500+` *(min Airblue combo)* |
| **Full Package Infant (`< 2 yrs`)** | **`66,000`** (`+3,500` gross) | **`66,000`** (`+3,500` gross) | **`66,000`** (`+8,316` gross) |

---

## 3. Passenger Type Rules, Whole-Room Multiples & Infant Advantage

### 3.1 Cheapest Full-Package Infant Rate Across All 7 Audited Vendors (`PKR 66,000`)

In both `confirm-package-old.php` (Full Package) and `quick-package/confirm-package-old.php` (Ticket+Visa), the inline JavaScript computes the infant rate directly from two hidden inputs:

```js
let inf_visa_selling = document.getElementById('inf_visa_selling').value; // "36000" (480 SAR * 75)
let gr_selling       = document.getElementById('gr_infant').value;        // "30000" (s_infant_pkr)
let infantPrice      = parseFloat(inf_visa_selling) + parseFloat(gr_selling); // 66000
```

| Audited B2B Vendor | Full-Package Infant Price (PKR) | Formula / Breakdown | Delta vs KPT |
| :--- | :---: | :--- | :---: |
| **KPT Travels (`b2b-kpttravels.com`)** | **`PKR 66,000`** | `36,000` (`480 SAR × 75`) visa + `30,000` ticket | **Cheapest (Baseline)** |
| **UpSky Group (`upsky.pk`)** | `PKR 72,000` | `37,000` visa + `35,000` ticket | `+PKR 6,000` |
| **SAER.PK (`agent.saer.pk`)** | `PKR 72,230` | `42,230` infant land/visa + `30,000` ticket | `+PKR 6,230` |
| **Jinnah Travel (`jinnahtravel.com`)** | `PKR 75,000–78,000` | Fixed infant package slab | `+PKR 9,000–12,000` |

### 3.2 Child Pricing & Whole-Room Booking Rules

- **Ticket-Only Child Discount**: `confirm-ticket-only.php` explicitly exposes `childPrice` (`-PKR 20,000` on Saudia `890`, `-PKR 15,000` on PIA `916` and Airblue `933`) and prices each passenger row via `getPassengerPrice(title)` (`adult`, `child`, or `infant` = `30,000`).
- **Full Package & Ticket+Visa Child Pricing (`jsHasChild: false`)**: Even though the hidden fields carry `s_price_child` (`192,000` SV / `182,000` PK / `177,000` PA), the live JavaScript on `confirm-package-old.php` ignores child discounts and multiplies **`grandTotal = (price * count) + (infantPrice * infantCount)`** — meaning children occupying a bed pay the **full adult package price** (`100%`). No separate Child Without Bed (`CWB`) rate is exposed on `/package2/index.php`.
- **Whole-Room Card Multiples (`guestsPerCard`) & Seat Caps**:
  - On `room_type = shared` (and Ticket-Only / Ticket+Visa), `guestsPerCard = 1`, allowing 1-by-1 passenger addition up to `totalSeats` (note: `totalSeats` is the **remaining** seats on the flight card, e.g., `4` on `SV 890`, NOT the raw hidden `seats="19"` allotment).
  - On private whole-room tiers (`double`, `triple`, `quad`), KPT inherits the Journey Online `updateCards(cardCount)` pattern (`totalGuests = cardCount * guestsPerCard`, `maxCards = Math.floor(totalSeats / guestsPerCard)`), requiring whole-room multiples of `2`, `3`, or `4` passengers (`Passenger 1` in `Card 1` locked to `Adult`).
  - Infants do **not** consume flight seat allotment (`totalSeats`) and are capped client-side at `10` per booking (`infantCount >= 10`).

---

## 4. Commission, Markup & Pricing Basis (Portal API vs Owner-Verified Offline Settlement)

- **No Commission Tab Split (Portal API Truth)**: Unlike UpSky (`comtype=0` Net vs `comtype=1` Gross Commission tabs), KPT's `/package2/index.php` has **no `comtype` split**, **no hidden commission slab**, and **no `agency_commission` field** in the portal HTML/DOM.
- **No Client-Side Markup Editor (Portal API Truth)**: Unlike UpSky's `poster.php` and SAER's `/api/agencies/me/markup`, KPT's `/package2/index.php` `html2canvas` poster generator renders the portal's displayed prices verbatim with **zero markup controls**.

> [!IMPORTANT]
> **Owner-Verified Offline Commercial Commission Policy (`2026-12-24`)**:
> While KPT's portal API/DOM exposes **`0` commission fields** (no `comtype` split, no `agency_commission` field), the agency owner has explicitly verified KPT's offline commercial settlement structure (commission is **INCLUDED** in KPT's displayed package gross price and **DEDUCTED** to compute Al Ramlah's true B2B net payable cost):
> - **Complete Umrah Packages (`/package2/index.php` Full Packages)**: **`25,000 PKR` fixed commission deducted** (`commissionDeductionPkr = 25000`, `priceBasis: "gross_commissionable"`, `trueNet = portalPrice - 25,000`).
> - **Group Tickets / Ticket-Only (`confirm-ticket-only.php`, `/all-departure.php`)**: **Variable commission confirmed at purchase** → **`0` fixed automated deduction** (`commissionDeductionPkr = 0`, `priceBasis: "b2b_net"` / manual confirmation at purchase).
> - **Mathematical Reconciliation with Section 2.2 Forensic Proof**: This commercial policy directly explains the Dual-Margin Split proven in Section 2.2! KPT's bundled `s_price` embeds **`+PKR 30,000–35,000`** above wholesale airline buy specifically to fund this **`PKR 25,000`** offline sub-agent commission (leaving KPT `+PKR 5,000–10,000` retained airfare margin plus visa/hotel spread, or `+PKR 6,500–13,000` net across the full package — matching UpSky `comtype=0`'s `+PKR 7,070–14,102` net spread). By contrast, Ticket-Only carries only **`+PKR 3,000–7,000`** over wholesale buy and therefore cannot carry a flat `25,000 PKR` deduction.
> - **Al Ramlah Ingestion Rule**: Apply **`commissionDeductionPkr = 25000`** (`trueNet = portalPrice - 25,000`) to all KPT complete Umrah packages and **`commissionDeductionPkr = 0`** to KPT Ticket-Only / group tickets.

---

## 5. Portfolio Price Matrix Across All 66 Live Departures (`meta/kpt-package2-parsed.json`)

| Carrier | Cards | Seats | Ticket-Only (Min / Med / Max) | Ticket+Visa (Min / Med / Max) | Shared (Min / Med / Max) | Quad (Min / Max) | Triple (Min / Max) | Double (Min / Max) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Saudia (`SV`)** | `23` | `284` | `182k` / `187k` / `190k` | `253.25k` / `259.25k` / `261.5k` | `275.75k` / `310.25k` / `507.5k` | `281.38k`–`569k` | `290.75k`–`671.5k` | `309.5k`–`876.5k` |
| **PIA (`PK`)** | `18` | `251` | `175k` / `175k` / `175k` | `243.25k` / `243.25k` / `246.08k` | `266.43k` / `300.25k` / `360.38k` | `272.22k`–`388.96k` | `281.88k`–`436.59k` | `301.19k`–`531.84k` |
| **Airblue (`PA`)** | `25` | `487` | `162k` / `164k` / `164k` | `233.25k` / `233.25k` / `234k` | `253.5k` / `284.85k` / `328.35k` | `258.56k`–`352.13k` | `267k`–`391.75k` | `283.88k`–`471k` |
| **All Carriers** | **`66`** | **`1,022`** | **`162,000–190,000`** | **`233,250–261,500`** | **`253,500–507,500`** | **`258,563–569,000`** | **`267,000–671,500`** | **`283,875–876,500`** |

---

## 6. Standalone Group Tickets, Live SAR Hotel Rates, Visas & Transport Margins

### 6.1 Standalone One-Way Ticket (`AG-915` on `/all-departure.php`)

Only **1** standalone group ticket is live across `/all-departure.php` (with `0` rows on `/all-departure-umrah.php` and `/umrah-packages.php`):
- **`AG-915` (`LHE-SHJ`, `2027-02-28`, `6/10` seats)**: DOM `data-*` attributes leak wholesale `data-price="70000"` vs displayed B2B sell `PKR 80,000` (`+PKR 10,000` margin), `data-p_child="80000"`, `data-p_infants="40000"`. *(Flagged as `KPT-BUG-02`: mislabels AirSial `PF746` as `AIR ARABIA` with conflicting times.)*

### 6.2 Live Contracted SAR Hotel Tariffs (`37` Active Rows)

Unlike UpSky (`0` active `hotel_rates`) and Rahimia CRM (`0` tariffs), KPT publishes **`37` live contracted SAR hotel rate rows** (`24` Makkah + `13` Madinah) with `Sharing`, `Double`, `Triple`, `Quad`, and `Quint` nightly SAR rates (`ajax_index.php` also returns `Hexa` room ID `825` for hotel `86`):
- **Makkah (`24` rows, `7–60 SAR` Sharing / `35–435 SAR` Whole Room)**: Ranges from budget shuttle properties (`LOLO ALSHARQ` `7 SAR` Sharing / `35 SAR` Room; `qasar e saad(anas)` `13 SAR` / `48 SAR`; `WHITE LINE` `15 SAR` / `75 SAR`) up to walking-distance 4★ properties (`OLYAN AL HARAM` `300m`, `435 SAR` Double/Triple/Quad; `VOCCO(UNI WORLD)` `800m`, `185 SAR`).
- **Madinah (`13` rows, `15–50 SAR` Sharing / `75–592 SAR` Whole Room)**: Ranges from `ALIA DAOUDIA HOTEL2` (`900m`, `15 SAR` Sharing / `75 SAR` Room) and `KPT SPECIAL` (`600m`, `16 SAR` / `80 SAR`) up to `Elaf Quba` (`500m`, `41 SAR` / `205 SAR`) and `SAFWAT UL MADINAH` (`400m`, `592 SAR` Double/Triple/Quad).

### 6.3 Umrah Calculator Standalone Visa & Transport Wholesale-vs-Sell Leaks

Both `/umrah_calculator.php` HTML attributes and `POST /trate.php` JSON responses expose KPT's exact wholesale SAR buying costs vs selling rates:

| Service Surface | Item / Route | Wholesale Buy (SAR) | B2B Sell (SAR) | Margin (SAR) | Sell in PKR (`× 75`) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **`umrah_calculator.php` Visa** | `1: UMRAH VISA WITH ACOMMODATION` (Adult/Child) | `680` / `680` | `850` / `850` | `+170` (`+25.0%`) | `63,750` |
| **`umrah_calculator.php` Visa** | `2: ONLY VISA (Without Transport)` (Adult/Child) | `520` / `520` | `585` / `530` | `+65` / `+10` | `43,875` / `39,750` |
| **`umrah_calculator.php` Visa** | `3: 3 MONTH VISA` (Adult/Child) | `520` / `520` | `600` / `550` | `+80` / `+30` | `45,000` / `41,250` |
| **`trate.php` Transport** | Vehicle `1` (`Staria`) — `JED-MAK` | `300.00` | `340` | `+40` (`+13.3%`) | `25,500` |
| **`trate.php` Transport** | Vehicle `5` (`Economy Bus`) — `JED TO MAK` | `360.00` | `380` | `+20` (`+5.6%`) | `28,500` |
| **`transport-rates.php`** | `6` published routes (`Jed-Mak`, `JED-MAK`, `JED TO MAK`, `MAK TO JED`, `2× MED(A)-MED(H)`) | *(hidden)* | `200–920 SAR` | — | `15,000–69,000` |

---

## 7. Prepaid Accounting Ledger & Corporate Bank Accounts

KPT operates on Journey Online's double-entry `Dr`/`Cr` B2B prepaid ledger (`/users/user_ledger.php` & `/users/pay_payments.php`). Our audited agent ledger shows **`Opening Balance: 0 Cr`**, **`Closing Balance: 0.00 Dr`**, and `0` posted payment vouchers (`2026-10-22` to `2026-12-22`). Agents fund their balance by transferring to one of **4 corporate Pakistani bank accounts** and uploading a deposit receipt image (`Un-Posted` → `Posted` upon accounts verification):

| # | Bank Name | Account Number | Account Title | IBAN |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Habib Bank Limited (HBL)** | `5012-7000629155` | `Kahror Pacca Travels` | `PK80HABB0050127000629155` |
| **2** | **Meezan Bank Limited (MBL)** | `0321-0105923159` | `Kahror Pacca Travels` | `PK42MEZN0003210105923159` |
| **3** | **United Bank Limited (UBL)** | `0259-301641258` | `Kahror Pacca Travels` | `PK94UNIL0109000301641258` |
| **4** | **Bank Alfalah Limited (BAF)** | `0466-1008750564` | `Kahror Pacca Travels HAJJ & UMRAH` | `PK74ALFH0466001008750564` |

---

## 8. Offline Competitive Proof vs SAER (All 9 Overlapping `SV801/SV800` Multan Dates)

Offline verification against SAER's full `689`-ticket and `404`-flight snapshots (`meta/cross-vendor-proof.json`) confirms **`0/689` mirror matches** (proving KPT is NOT one of SAER's 7 upstream portals) and reveals **9 physical flight+date overlaps** across `5` Saudia `MUX-JED-MUX` (`SV801/SV800`) departures where **KPT Ticket-Only undercuts SAER by `-PKR 2,000` to `-PKR 3,000` on `8/9` portal pairs**:

| Dep Date | KPT `pkg_id` | KPT Seats | KPT Ticket-Only (PKR) | SAER Portal & ID | SAER Seats | SAER Ticket (PKR) | Delta (`KPT − SAER`) | KPT Min Sharing Pkg |
| :---: | :---: | :---: | :---: | :--- | :---: | :---: | :---: | :---: |
| `2027-01-09` | `892` | `20` | **`182,000`** | `portal_6a47f395..._954` | `51` | `185,000` | **`-3,000 PKR`** | `275,750` |
| `2027-01-09` | `892` | `20` | **`182,000`** | `portal_6a64a79d..._12596` | `15` | `184,000` | **`-2,000 PKR`** | `275,750` |
| `2027-01-11` | `912` | `18` | **`182,000`** | `portal_6a47f395..._956` | `11` | `185,000` | **`-3,000 PKR`** | `275,750` |
| `2027-01-11` | `912` | `18` | **`182,000`** | `portal_6a47f3cf..._sky-72d8ee5d2c93` | `51` | `182,000` | **`0 PKR` (Tie)** | `275,750` |
| `2027-01-11` | `912` | `18` | **`182,000`** | `portal_6a64a79d..._12597` | `35` | `184,000` | **`-2,000 PKR`** | `275,750` |
| `2027-01-16` | `913` | `19` | **`182,000`** | `portal_6a47f395..._961` | `28` | `185,000` | **`-3,000 PKR`** | `275,750` |
| `2027-01-16` | `913` | `19` | **`182,000`** | `portal_6a64a79d..._12837` | `20` | `184,000` | **`-2,000 PKR`** | `275,750` |
| `2027-02-04` | `899` | `9` | **`187,000`** | `portal_6a47f395..._980` | `20` | `190,000` | **`-3,000 PKR`** | `281,750` |
| `2027-02-05` | `900` | `8` | **`187,000`** | `portal_6a47f395..._981` | `25` | `190,000` | **`-3,000 PKR`** | `281,750` |

**Strategic Commercial Conclusion**: KPT's direct `SAUDI AIRLINE` (`1081`) allotment allows it to beat SAER's resold `SV801/SV800` Multan seats by `PKR 2,000–3,000` per seat, while KPT's `18` direct `PIA` `MUX-MED-MUX` flights (`2461`) and `PKR 66,000` infant Umrah rate have **zero direct equivalent** on UpSky or SAER.
