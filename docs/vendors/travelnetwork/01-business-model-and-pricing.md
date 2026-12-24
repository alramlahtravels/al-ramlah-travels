# 01 — Business Model, Gross-to-Net Unit Economics & SAER `portal_6a64a79de34569f29b78f454` Bypass Proof

> **Primary Evidence**: All counts, pricing formulas, wholesale margin statistics, hold slabs, and cross-vendor bypass economics below are derived 100% offline from the `2026-12-24 UTC` read-only capture of `https://travelnetwork.pk` (`captures/api/groups-{all,umrah-package,umrah,ksa,uae,oman,uk}.json`, `captures/details/*.json`, `captures/api/{bank-details,get-banks,site-settings-contacts,get-airlines}.json`, `captures/bundles/app.js`, `captures/portal/promo-*.{jpeg,png}`, `meta/cross-match-proof.json`, and `captures/sanity/tsn-*.html`). Every airline PNR (`[REDACTED_PNR]`), bank account/IBAN (`[REDACTED_ACCT]` / `[REDACTED_IBAN]`), and personal credential is redacted.

---

## 1. Corporate Identity, Dual-Portal Architecture & Supply-Chain Role

- **Corporate Entity**: **Travel Network & Tours** (*"Your Journey Our Priority"* / *"Your Trusted Travel Partner"*), headquartered at **Office No. 1, Regency Road, Civil Lines (Behind State Bank), Faisalabad, Punjab, Pakistan** (note: Bank row `#8` misspells the street as `REENCY ROAD, CIVIL LINES`).
  - **Official Corporate Support Desks (`/admin/site_settings?type=contacts` — `9` numbers)**: Faisalabad landlines `041-2627101/2` (direct support) and `041-26267104` (account inquiries), plus `7` mobile/WhatsApp support desks (`+92 316 7279212`, `+92 340 7756259`, `+92 303 7339912`, `+92 326 2670610`, `+92 313 6664747`, `+92 311 6667424`, `+92 317 7007006`).
- **Clean Dual-Portal Product Split**: Travel Network & Tours operates **two completely separate Laravel B2B portals** with distinct domains, hosting stacks, authentication databases, and product verticals — now linked directly from `travelnetwork.pk`'s left sidebar via **`System Ticketing [NEW]` → `https://travelsnetwork.pk`**:

| Dimension | Portal #1 — `https://travelnetwork.pk` *(This Encyclopedia)* | Portal #2 — `https://travelsnetwork.pk` *(Sister Encyclopedia)* |
| :--- | :--- | :--- |
| **Product Scope** | **Group Tickets (`233` live flights)** + **Complete Umrah Packages (`69` groups / `443` variants)** + **Catalyst ERP Ledger** | **6-Provider Live GDS/NDC Flight Search & Ticketing** (`Travelport GDS+NDC`, `AirBlue`, `PIA Direct NDC`, `AirSial`, `OneAPI`, `FlyDubai`) |
| **Group / Umrah Inventory** | **`250` unique departure groups** (`233` ticket blocks + `17` Umrah-package-exclusive groups); **`443` active Umrah packages** | **`0` Group Tickets, `0` Umrah Packages, `0` Hotels** (Phase C sanity check on `2026-12-24` proved `/Agent/dashboard` unchanged at `53,730 B`, `Hotels` & `Umrah Package` still `class="slide d-none"`, `/Agent/UmrahPackages/Bookings` empty) |
| **Platform & Builder** | Laravel + **Vue 2.7 SPA** (`3.15 MB` `app.js`, UBold theme) by **Upheld Solutions** / **Muhammad Arslan Khalid**, behind **Cloudflare** | Laravel Blade SSR (Spruko Ynex + `newfront`) by **TheCubixSolution**, on **Hostinger hPanel / LiteSpeed / PHP `8.3.38`** |
| **SAER Originator Verdict** | **`100% PROVEN POSITIVE`** — Exact originator of SAER **`portal_6a64a79de34569f29b78f454`** (`36.9%` of SAER's ticket feed!) | **`PROVEN NEGATIVE`** (`0/254` SAER matches; confirmed unchanged `2026-12-24`) |
| **Commission Model** | **Gross Portal Prices**: `30,000 PKR` Umrah packages (explicit API field + banner); `3,000 PKR` Umrah tickets; `2,000 PKR` KSA/UAE tickets | **Pre-Netted Base Fares**: `-3.00%` server-side base-fare commission on `SV` (GDS/NDC) & `PK` Direct NDC (`Service Fee = 0 RS`) |

- **Catalyst ERP Back-Office Accounting Integration**:
  - `travelnetwork.pk` treats **Catalyst ERP** as its financial system of record across all three ledger axes:
    1. **Per-Allotment Supplier Accounting (`catalyst_supplier_id`)**: **`250 / 250` (`100%`)** unique live departure groups (`233` tickets + `17` package-exclusive groups) carry a **unique 18-digit `catalyst_supplier_id`** (`230000000000000097`–`230000000000000989`; `0` nulls, `0` zeros), populated from `GET /admin/catalyst/getSuppliers`. Each PNR block is tracked as an isolated Catalyst allotment sub-account.
    2. **Agent Receivable Sub-Ledgers (`catalyst_customer_id`)**: `App\Models\User` links agencies to Catalyst customers via `catalyst_customer_id` (`GET /admin/catalyst/getCustomers`, returning `{ id, title, currentBalance, creditLimit }`). Agents pull date-range financial statements via `/admin/catalyst/ledger/report/from` → `/admin/catalyst/ledger/report`.
    3. **Treasury Bank Mapping (`catalyst_account_id`)**: Every corporate bank record in `/admin/bank_details` binds a `catalyst_account_id` (displaying `Connected` / `Disconnected` to admins), including the `CASH IN HAND` row whose GL code `1-1-10-1-001` is entered directly in `account_no`/`iban`.
- **Official Partner API Architecture (`api_access`, `umrah_api_access`, `callback_url`)**:
  - Live `App\Models\User` JSON serialized on `/admin/booking/create/*` and admin user forms (`users-create`, `users-edit` in `app.js`) reveal three native B2B partner API flags:
    - `api_access` (`boolean`, default `false` — toggled via `#flexSwitchCheckCreateAPI` by Super Admin) for Group Tickets partner feed access.
    - `umrah_api_access` (`boolean`, default `false` — toggled via `#flexSwitchCheckCreateUmrahAPI`) for Umrah Packages partner feed access.
    - `callback_url` (`string | null`, default `null`) for asynchronous booking/ticket status webhooks.
  - **Supply-Chain Explanation**: These flags explain (a) how SAER (`portal_6a64a79de34569f29b78f454`) ingests exact `group.id` (`tour_id`) and `group_price_detail_id` values directly from Travel Network's data model, and (b) what the now-defunct Fern API documentation portal (`travel-network.docs.buildwithfern.com`, `404`) originally documented. Standard web agents (`Agent` role) have both flags set to `false` by default, yet can fetch the exact same live JSON catalog in **2 GET requests** over a standard Laravel session.

---

## 2. Triple-Source Proof of `30,000 PKR` Umrah Package Commission & Exact Pricing Formula

Unlike other Pakistani Umrah wholesalers where agency commissions are purely offline desk agreements (e.g., KPT `25k`, Rahimia `25k`, Jinnah `20k`, TFC `15k`), **Travel Network & Tours explicitly encodes, exposes, and advertises its `30,000 PKR` Umrah package commission across three independent forensic sources**:

### 2.1 Source 1 — Decompiled `bundles/app.js` Pricing Formula (`create-umrah-package`, Module `4150`)

Decompiling `calculateTotals()` inside `create-umrah-package` (`bundles/app.js`, Webpack module `4150`) proves the exact arithmetic used when Travel Network's admin desk creates or updates every Umrah package:

```js
// Verbatim logic reconstructed from bundles/app.js (module 4150, calculateTotals)
["sharing", "quad", "triple", "double"].forEach((tier) => {
  const makkahSar = calculateHotelCost(makkah_stays, makkah.hotel.pricing, `${tier}_rate`);
  const madinaSar = calculateHotelCost(madina_stays, madina.hotel.pricing, `${tier}_rate`);
  const roe       = Number(rate_of_exchange) > 0 ? Number(rate_of_exchange) : 1;
  const hotelSar  = makkahSar + madinaSar;
  const visaSar   = Number(visa.rate) || 0;
  const ziaratSar = ziarat.selected === "yes" ? Number(ziarat.rate) : 0;
  const commPkr   = Number(commission) || 0;
  const profitPkr = Number(profit) || 0;
  const ticketPkr = Number(localTicketRate || 0);

  const landPkr   = (hotelSar + visaSar + ziaratSar) * roe;
  pricing_details[tier].adult  = Math.round(landPkr + commPkr + profitPkr + ticketPkr);
  pricing_details[tier].child  = Math.round(landPkr + commPkr + profitPkr + ticketPkr);
  pricing_details[tier].infant = Number(infant_ticket_fare) + Number(infant_package_fare);
});
```

Expressed in closed form:

$$\text{Gross Adult / Child With Bed (PKR)} = \operatorname{round}\!\Big((\text{Hotel}_{\text{Makkah,SAR}} + \text{Hotel}_{\text{Madinah,SAR}} + \text{Visa}_{\text{SAR}} + \text{Ziarat}_{\text{SAR}}) \times \text{ROE} + \text{Commission}_{\text{PKR}} + \text{Profit}_{\text{PKR}} + \text{Ticket}_{\text{PKR}}\Big)$$

$$\text{True Net B2B Payable (PKR)} = \text{Gross Portal Price} - \text{Commission}_{\text{PKR}} = \text{Gross Portal Price} - 30{,}000$$

$$\text{Infant Package Price (PKR)} = \text{infant\_ticket\_fare} + \text{infant\_package\_fare}$$

- **Defaults Endpoint**: Admin package creation hydrates global defaults from `GET /admin/default/rates` (`umrah_setting_roe`, `umrah_setting_commission`, `umrah_setting_profit_loss`), and locks `rate_of_exchange` and `commission` as `disabled: true` in the shared group-pricing panel so operators cannot accidentally alter the `76` ROE or `30,000` commission per row.
- **UI `100 PKR` Display Rounding (`show-umrah-packages`, Module `6389`)**: While the API stores and transmits the exact integer PKR (`428 / 443 = 96.6%` of packages are NOT multiples of `100 PKR`, e.g. `284,632`), the catalog browsing component rounds every displayed room price to the **nearest `100 PKR`**:
  ```js
  money(t) { return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 2 }).format(100 * Math.round(Number(t) / 100)); }
  ```
  However, the booking click-through URL passes the **exact unrounded API value** (`?room_type=sharing&active_price=284632`), and `bookings-create` (`module 6677`) displays the unrounded number (`284,632`), causing a `±1` to `±50 PKR` display discrepancy between catalog and checkout (`TN2-BUG-03`).

### 2.2 Source 2 — Live API Payload (`443 / 443` Rows = `100.0%` Exact Constants)

Every single one of the **`443`** live Umrah package variants returned by `GET /admin/booking/groups?type=UMRAH_PACKAGE&sectors=true` carries explicit accounting fields:

| API Parameter | Observed Value Across `443` Live Rows | Exact Row Count | Commercial Meaning |
| :--- | :--- | :---: | :--- |
| **`commission`** | **`30,000` PKR** | **`443 / 443` (`100.0%`)** | Explicit gross-to-net B2B agency commission embedded in every adult/child-with-bed package price. |
| **`rate_of_exchange`** | **`76` PKR / SAR** | **`443 / 443` (`100.0%`)** | Fixed SAR→PKR conversion rate (`+1 PKR/SAR` above KPT's `75.00`). |
| **`visa_rate`** | **`550` SAR** (`41,800 PKR`) | **`443 / 443` (`100.0%`)** | Standard Saudi Umrah e-Visa + sharing bus transport component (`visa_detail_id: 8`). |
| **`profit`** | **`0` PKR** (`442` rows) / **`2,000` PKR** (`1` row) | `442` / `1` | Single exception: `pkgId 1650` (`groupId 12548`, `2027-01-03`, `FZ` `LYP-DXB-MED-DXB-LYP`, `MIRA SHAEB` + `SHAZA ZAFRANI`) has `profit: 2000` alongside `commission: 30000`. |
| **`transport_type` / `transport_fare`** | **`"sharing"`** / **`0`** | **`443 / 443` (`100.0%`)** | Sharing bus transport bundled inside `visa_rate` (`550 SAR`), zero separate transport surcharge. |
| **`ziarat` / `ziarat_rate`** | **`false`** / **`0`** | **`443 / 443` (`100.0%`)** | Ziarat excluded across `100%` of live packages. |
| **`infant_ticket_fare`** | `30,000` (`368`) · `35,000` (`28`) · `45,000` (`47`) | `443 / 443` | Carrier-dependent infant airfare slab (`PK`/`SV`/`XY` predominantly `30k`; `FZ` / selected flights `35k`–`45k`). |
| **`infant_package_fare`** | `40,000` (`406`) · `45,000` (`37`) | `443 / 443` | Infant visa/ground component (`40k` ≈ `526 SAR × 76`; combined infant total `70,000`–`90,000 PKR`). |

### 2.3 Source 3 — Official Login Popup Banner (`portal/promo-umrah-discount.jpeg`)

On initial login (`/admin/new/booking`), `#galleryPopup` displays `https://travelnetwork.pk/storage/gallery/1795703765.jpeg` (`Last-Modified: Thu, 26 Nov 2026 14:36:05 GMT`, `451,175 B`, captioned `UMRAH PACKAGE DISCOUNT`), which prominently advertises:

- **Headline**: **`UMRAH PACKAGE — DISCOUNT PKR 30,000`**
- **Four Pictogram Inclusions**: `RETURN AIR TICKET` · `MAKKAH & MADINA HOTELS` · `TRANSPORT FACILITY` · `UMRAH VISA ASSISTANCE`
- **B2B Sales Desk Numbers**: `03167279212` · `03037339912` · `03136664747` · `03177007006`

### 2.4 Umrah Package Gross vs True-Net Pricing Matrix (`443` Live Variants, `69` Groups, `1,114` Seats)

Across `4` carriers (`SV: 28`, `PK: 28`, `FZ: 9`, `XY: 4` groups), `4` sectors (`LAHORE-JEDDAH-LAHORE: 42`, `FAISALABAD-JEDDAH-FAISALABAD: 13`, `FAISALABAD-DUBAI-MADINAH-DUBAI-FAISALABAD: 9`, `ISLAMABAD-JEDDAH-ISLAMABAD: 5`), `8` Makkah + `7` Madinah hotels, and `8` night splits (`6M+8Md` to `13M+8Md`, `2027-01-01` → `2027-01-31`):

| Tier / Passenger Class | Valid Rows | Gross Portal Min | Gross Median | Gross Mean | Gross Max | Commission Deducted | **True Net Min** | **True Net Median** | **True Net Max** |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Sharing (5-Bed)** | `443` | `263,280` | `304,816` | `305,937` | `369,168` | **`-30,000`** | **`233,280`** | **`274,816`** | **`339,168`** |
| **Quad (4-Bed)** | `443` | `270,880` | `314,616` | `316,298` | `378,896` | **`-30,000`** | **`240,880`** | **`284,616`** | **`348,896`** |
| **Triple (3-Bed)** | `443` | `280,116` | `335,576` | `338,844` | `420,748` | **`-30,000`** | **`250,116`** | **`305,576`** | **`390,748`** |
| **Double (2-Bed)** | `443` | `298,964` | `379,656` | `384,531` | `506,328` | **`-30,000`** | **`268,964`** | **`349,656`** | **`476,328`** |
| **Child Without Bed** *(excl. `8` typos)* | `435`* | `200,000` | `220,000` | `216,690` | `230,000` | *(confirm at desk)* | `200,000` | `220,000` | `230,000` |
| **Infant (`< 2 yrs`)** | `443` | `70,000` | `70,000` | `72,325` | `90,000` | `0` | **`70,000`** | **`70,000`** | **`90,000`** |

*\*Critical Data Anomaly*: Exactly **`8` variants on `groupId 10919`** (`pkgId 1688`–`1693`, `1716`, `1996`, `PK` `FAISALABAD-JEDDAH-FAISALABAD` `2027-01-05`) carry a **`10×` data-entry typo** `child_without_bed_rate = "2050000.00"` (`PKR 2,050,000` instead of `205,000`). Any automated ingestion MUST quarantine `child_without_bed_rate > 500,000`.

### 2.5 Embedded Package `ticket_price` vs Standalone Ticket `price` (`52 / 52` Shared Groups Diverge!)

Comparing all **`52` departure groups** that appear in BOTH `type=0` (Group Tickets) and `type=UMRAH_PACKAGE` (Umrah Packages) uncovers a systematic **dual-basis pricing policy**:

- **`52 / 52` (`100%`)** shared groups have a different `ticket_price` embedded inside the Umrah package calculation than their standalone ticket selling price (`t.price`):
  - **`49 / 52` groups (`94.2%`)** embed a **lower internal airfare basis (`-2,000` to `-6,000 PKR` below standalone ticket price)** — e.g., `groupId 12634` (`SV 739/734` `LHE-JED-LHE` `2027-01-01`): standalone ticket `182,000 PKR` vs package `ticket_price: 180,000 PKR` (`-2,000`); `groupId 12548` (`FZ` `LYP-DXB-MED`): `160,000` vs `155,000` (`-5,000`); `groupId 12785` (`ISB-JED-ISB`): `188,000` vs `182,000` (`-6,000`).
  - **`3 / 52` groups (`5.8%`: `10975`, `12650`, `10979`)** embed a `+2,000 PKR` higher `ticket_price` (`177k` vs `175k`; `187k` vs `185k`) because standalone ticket rates were later discounted without recalculating cached package `ticket_price`s.

---

## 3. Group Tickets Economics & Owner-Verified Gross-to-Net Commission Policy (`2026-12-24`)

### 3.1 Live Group Ticket Pricing & Per-Category Commission Matrix (`233` Tickets, `3,065` Available Seats)

Per the **Owner-Verified Commercial Commission Policy (`2026-12-24`)**, `travelnetwork.pk` displays **gross portal prices** on all Group Tickets (`100%` exact `1,000 PKR` multiples; `57,000`–`190,000 PKR`; `2026-12-27` → `2027-01-31`) and deducts category-specific agency commissions on settlement (no `commission` column is emitted in Group Ticket JSON):

| Ticket Category (`type`) | Live Flights | Gross Min | Gross P25 | Gross Median | Gross Mean | Gross Max | Owner-Verified Commission | **True Net Min** | **True Net Median** | **True Net Max** |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **`UMRAH`** (Round-Trip) | **`131`** | `160,000` | `178,000` | `184,000` | `181,115` | `190,000` | **`-3,000 PKR`** | **`157,000`** | **`181,000`** | **`187,000`** |
| **`KSA`** (One-Way) | **`67`** | `80,000` | `95,000` | `98,000` | `98,328` | `124,000` | **`-2,000 PKR`** | **`78,000`** | **`96,000`** | **`122,000`** |
| **`ksa`** *(lowercase typo, `id 12133`)* | **`1`** | `98,000` | `98,000` | `98,000` | `98,000` | `98,000` | **`-2,000 PKR`** | **`96,000`** | **`96,000`** | **`96,000`** |
| **`UAE`** (One-Way) | **`34`** | `57,000` | `68,000` | `75,000` | `71,676` | `78,000` | **`-2,000 PKR`** | **`55,000`** | **`73,000`** | **`76,000`** |
| **`OMAN` / `UK`** | `0` / `0` | — | — | — | — | — | `-2,000 PKR` *(if active)* | — | — | — |
| **All Live Tickets** | **`233`** | **`57,000`** | — | — | — | **`190,000`** | **`-3k` Umrah / `-2k` Other** | **`55,000`** | — | **`187,000`** |

- **Carrier Mix (`10` Carriers, `22` Sectors, `139` Airline Route-Buckets in `/admin/get/airlines` / `134` in `filteredRecords`)**: `SV` (`86`), `PK` (`73`), `PF` (`13`), `F3` (`13`), `RX` (`13`), `XY` (`11`), `FZ` (`8`), `OV` (`7`), `9P` (`6`), `G9` (`3`). Total capacity across `233` tickets: `4,554` allocated seats (`no_of_pax`), **`3,065` available seats** (`available_no_of_pax`).

---

## 4. Direct Bypass Unit Economics vs SAER `portal_6a64a79de34569f29b78f454`

Offline cross-matching of SAER's cached `2026-12-22 09:08Z` feed against `travelnetwork.pk`'s `2026-12-24 10:36Z` capture (`49.5h` delta, `meta/cross-match-proof.json`) establishes **100% EXACT ORIGINATOR IDENTITY** and quantifies the direct financial gain of replacing SAER's largest portal:

| Proof & Commercial Dimension | Quantitative Result |
| :--- | :--- |
| **SAER `flights-agency.json` Match (`portal_6a64a79de34569f29b78f454`)** | **`221 / 254` (`87.01%`)** overall; **`221 / 249` (`88.76%`)** departing `>= 2026-12-24` match **exact `tour_id === group.id`** (**`214 / 221 = 96.83%`** ALSO match exact `group_price_detail_id`; remaining `7` rolled over tiered price slabs in the 49.5h window). |
| **Irrefutable Typo Fingerprints** | **`6 / 6`** trailing-period **`"PESHAWAR-DUBAI."`** (`12485`–`12490` / `gpdId 26906`–`26921`) + **`1 / 1`** lowercase **`"ksa"`** (`12133` / `gpdId 25851`) match 1:1 on BOTH primary keys. |
| **SAER `flight-board.json` Umrah Match** | **`130 / 141` (`92.20%`)** overall (**`130 / 140 = 92.86%`** future) exact `flight_id` suffix matches (`128` in `type=0` + `2` package-exclusive). |
| **Reverse Coverage (`travelnetwork.pk` → SAER)** | **`219 / 233` (`93.99%`)** matched; **`14 / 14`** unmatched rows were updated/re-opened AFTER SAER's `2026-12-22 09:08Z` capture cutoff. |
| **Other SAER Portals (Control Group)** | **`0 / 435`** `tour_id` / `group_price_detail_id` matches in `flights-agency.json` and **`0 / 263`** in `flight-board.json`. |
| **SAER Price Delta (`SAER adult_selling − TN gross price`)** | **Median = `0 PKR`** across all `221` matched rows (`115/221` exact `0 PKR`; mean `+36.20 PKR`). Among **`86` untouched pre-cutoff rows**, **`69/86` (`80.2%`) are exact `0 PKR`**, median **`0 PKR`** (`UMRAH` `85/127` exact `0 PKR`, median `0`; `UAE` `16/34` exact `0`, median `0`; `KSA` median `-2,000` from Dec 22→24 close-in price hikes). |
| **SAER Feed Share Replaced Directly** | **`254 / 689` (`36.87%`)** of SAER's entire Group Tickets feed and **`141 / 404` (`34.90%`)** of SAER's Umrah flight board — SAER's **#1 largest upstream supplier**! |
| **Net Direct Bypass Savings (Per Passenger)** | Because SAER resells Travel Network's **gross** portal price at `0 PKR` markup and passes **`0 PKR`** ticket commission to Al Ramlah, booking direct saves **`PKR 3,000`** on every Umrah ticket and **`PKR 2,000`** on every KSA/UAE ticket — PLUS unlocks **`443` direct Umrah packages** (including `17` package-exclusive groups absent from ticket feeds) with **`PKR 30,000`** explicit commission! |

---

## 5. Wholesale `purchase_price` Margin Forensics (`74 / 233` Exposed Rows — Aggregate Only)

Due to missing DTO/resource field filtering (`SEC-02`), `GET /admin/booking/groups?type=0&sectors=true` leaks Travel Network's internal wholesale buy cost (`purchase_price`) on **`74 / 233` (`31.8%`)** live ticket rows (and `13 / 69` Umrah departure groups; `159` ticket rows have `purchase_price: null`). Below is the **aggregate-only** unit-margin distribution (**zero PNRs printed**):

### 5.1 Aggregate Wholesale Margin Distribution (`n = 74` Exposed Group Tickets)

| Metric (PKR) | Min | P25 | **Median** | Mean | P75 | Max | Profit / Break-Even / Loss Split |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Wholesale Buy (`purchase_price`)** | `75,000` | `89,090` | `95,000` | `99,683` | `98,700` | `167,705` | `74` non-null (`159` null) |
| **Gross Portal Selling (`price`)** | `80,000` | `95,000` | `98,000` | `106,730` | `102,000` | `175,000` | `100%` exact `1,000 PKR` multiples |
| **Gross Margin (`price − purchase_price`)** | **`-11,875`** | `+2,310` | **`+6,000`** | `+7,046` | `+8,610` | **`+27,000`** | `61` positive (`82.4%`) · `3` zero (`4.1%`) · **`10` negative (`13.5%`)** |
| **Net Margin After Agent Comm (`gross − 3k/2k`)** | **`-13,875`** | `+310` | **`+4,000`** | `+4,911` | `+6,610` | **`+25,000`** | `58` positive (`78.4%`) · **`16` negative (`21.6%`)** |

### 5.2 Wholesale Margin Breakdown by Category & Carrier (`n = 74`)

| Segment / Carrier | Exposed Rows | Gross Margin Min | Gross Margin Median | Gross Margin Mean | Gross Margin Max | Net Margin Median (After Comm) | Negative Gross / Negative Net |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | :---: |
| **By Category: `KSA`** | `63` | `-11,875` | **`+4,400`** | `+6,764` | `+27,000` | **`+2,400`** | `9` / `15` |
| **By Category: `ksa`** *(typo `12133`)* | `1` | `-700` | `-700` | `-700` | `-700` | `-2,700` | `1` / `1` |
| **By Category: `UMRAH`** | `10` | `+6,295` | **`+8,246`** | `+9,599` | `+23,728` | **`+5,246`** | **`0` / `0`** |
| **By Category: `UAE`** | `0` | — | — | — | — | — | *(all `34` rows `null`)* |
| **Carrier `RX`** *(Riyadh Air)* | `13` | `+15,000` | **`+17,000`** | `+19,154` | **`+27,000`** | `+15,000` | High-margin KSA (`75k` buy → `90k–102k` sell) |
| **Carrier `OV`** *(SalamAir)* | `7` | `+6,000` | **`+15,000`** | `+11,857` | `+20,000` | `+13,000` | High-margin KSA connecting |
| **Carrier `FZ`** *(Flydubai)* | `8` | `+8,246` | **`+8,246`** | `+8,246` | `+8,246` | `+5,246` | Flat Umrah block margin |
| **Carrier `F3`** *(Flyadeal)* | `13` | `-700` | **`+6,120`** | `+5,990` | `+11,528` | `+4,120` | `1` distress row (`12133`) |
| **Carrier `XY`** *(Flynas)* | `11` | `-7,865` | **`+4,400`** | `+5,317` | `+23,728` | `+2,400` | Includes `12776` Umrah (`+23,728` gross) |
| **Carrier `G9`** *(Air Arabia)* | `3` | `+3,936` | **`+3,936`** | `+3,936` | `+3,936` | `+1,936` | Flat KSA connecting margin |
| **Carrier `PF`** *(AirSial)* | `13` | `-5,090` | **`+1,910`** | `+592` | `+2,310` | `-90` | Thin-margin / break-even KSA |
| **Carrier `9P`** *(Fly Jinnah)* | `6` | **`-11,875`** | **`-8,623`** | `-5,401` | `+6,295` | `-10,623` | **Close-in distress liquidation** (`ISB/LHE-DMM` sold `80k–85k` vs `89.2k–96.9k` buy) |

> **Economic Takeaway**: Travel Network holds **true hard-risk airline seat blocks** (direct principal risk, not a thin agency broker). On Riyadh Air (`RX`), SalamAir (`OV`), and Umrah blocks (`FZ`, `XY`), Travel Network captures `+8,246` to `+27,000 PKR` gross margin (comfortably funding the `2k–3k` agent commission), while on close-in Fly Jinnah (`9P`) KSA allotments it absorbs up to `-11,875 PKR` gross / `-13,875 PKR` net distress losses to liquidate expiring seats.

---

## 6. Tiered `price_details` Slabs, `17` Package-Exclusive Groups & Hold Auto-Cancel Rules

### 6.1 Three-Slab Dynamic Tiered Pricing (`price_details` & `group_price_detail_id`)

Inspection of `groups-create` (`resetPriceDetails()` in `app.js`) and captured detail payloads (`details/ticket-12443.json`, `ksa-typo-12133.json`, `umrah-ticket-12634.json`) proves that every Group Ticket supports **up to `3` sequential seat-price slabs (`sr_no: 1, 2, 3`)**:

- **Live Slab Example (`groupId 12443`, `PK 203` `LAHORE-DUBAI`, `2026-12-30`)**:
  - **Slab 1 (`id: 26780`, ACTIVE)**: `no_of_pax: 8`, `sold_pax: 6` (`2` left), **`price: 65,000 PKR`**.
  - **Slab 2 (`id: 26781`, NEXT)**: `no_of_pax: 2`, `sold_pax: 0`, **`price: 68,000 PKR`** (`+3,000 PKR` automatic step-up once Slab 1's last 2 seats sell out!).
  - **Slab 3 (`id: 26782`, UNUSED)**: `no_of_pax: 0`, `sold_pax: 0`, `price: 0`.
- **Payload Difference**: The list endpoint (`GET /admin/booking/groups?type=0&sectors=true`) emits ONLY the currently active slab ID (`group_price_detail_id`) and active `price` (`233/233` populated), while the full 3-slab `price_details[]` array is returned by `GET /admin/booking/create/<groupId>`.
- **Rollover Proof in SAER Cross-Match**: Exactly `7 / 221` SAER matches kept the same `group.id` (`tour_id`) while advancing `group_price_detail_id` by `+1` between Dec 22 and Dec 24 — confirming automated slab progression as earlier seat tranches sold out.

### 6.2 `17` Package-Exclusive Umrah Departure Groups (`352` Seats / `111` Variants)

Travel Network maintains **two independent seat pools per departure group**: `no_of_pax` / `available_no_of_pax` (standalone tickets) and `package_no_of_pax` / `available_package_no_of_pax` (bundled Umrah packages, summing to `total_pax`). Exactly **`17` of the `69` Umrah groups** have **`available_no_of_pax = 0`** (completely absent from `type=0` Group Tickets and mostly absent from SAER) while holding **`352` live package seats across `111` Umrah package variants**:

| Carrier | Sector | Exclusive Groups | Group IDs | Departure Window | Total Package Seats | Package Variants | Embedded `ticket_price` (PKR) |
| :--- | :--- | :---: | :--- | :--- | :---: | :---: | :---: |
| **`PK`** *(PIA)* | `FAISALABAD-JEDDAH-FAISALABAD` | **`9`** | `10918`–`10926` *(incl. `10919`)* | `2027-01-02` → `01-30` | `157` | `60` | `175,000`–`180,000` |
| **`SV`** *(Saudia)* | `LAHORE-JEDDAH-LAHORE` | **`4`** | `12640`, `12645`, `12768`, `12769` | `2027-01-09` → `01-30` | `87` | `25` | `182,000`–`187,000` |
| **`XY`** *(Flynas)* | `FAISALABAD-JEDDAH-FAISALABAD` | **`3`** | `12777`, `12796`, `12797` | `2027-01-13` → `01-25` | `93` | `21` | `172,000`–`175,000` |
| **`FZ`** *(Flydubai)* | `FAISALABAD-DUBAI-MADINAH-DUBAI-FAISALABAD` | **`1`** | `12556` | `2027-01-23` | `15` | `5` | `162,000` |
| **Total** | **`3` Sectors** | **`17`** | — | `2027-01-02` → `01-30` | **`352`** | **`111`** | `162,000`–`187,000` |

### 6.3 Auto-Cancel Hold Policy Slabs (`45m / 180m / 360m`)

Decompiling `auto-cancel-policy` (`bundles/app.js`, module `350`) reveals the tiered time-to-departure hold expiration schedule applied whenever a booking is created in **`HOLD` (`status = 0`)** (all `233/233` live groups carry `cancel_after_hour: 0`, deferring to these global slabs):

| Slab # | Hours Before Departure (`from_time` – `to_time`) | Auto-Cancel Hold Window (`auto_cancel_time`) | Operational Enforcement |
| :-: | :--- | :---: | :--- |
| **1** | **`0 – 48` hours** (close-in departure) | **`45 minutes`** | Countdown timer (`<countdown :deadline="auto_cancel_after">`) displayed in `bookings-index` / `agent-bookings-index`; seats release automatically if unpaid. |
| **2** | **`49 – 120` hours** (`2 – 5` days out) | **`180 minutes` (`3 hours`)** | Short-term payment hold for IBFT slip submission & verification. |
| **3** | **`121+` hours** (`> 5` days out; `to_time: 0` = unbounded) | **`360 minutes` (`6 hours`)** | Maximum standard portal hold window before auto-cancellation. |
| **4** | Fallback / override slot (`from_time: 1, to_time: 0`) | `0` *(disabled default)* | 4th editable admin policy row in `auto-cancel-policy`. |

---

## 7. Corporate Banks, IBFT Settlement & Active Promotional Campaigns

### 7.1 Corporate Banks (`/admin/bank_details?page=1` & `/admin/get/banks` — `6` Active + `2` Dummy `XYZ`)

Travel Network settles agent bookings via manual **IBFT bank transfer** or Faisalabad cash counter, submitted through `/admin/payment/request/create` (`payment-request-create`: bank selection, `receipt_number`, `from_account_name`, `payment_date`, integer `amount`, and receipt image upload `< 2,048 KB`), then reviewed and allocated across one or more bookings (`POST /admin/payment/request/{id}/booking`) by Travel Network's accounts desk:

| Row ID | `bank_id` | Bank Name (`bank_name`) | Account Title (`title`) | Account / IBAN | Status | Catalyst Link & Notes |
| :-: | :-: | :--- | :--- | :---: | :---: | :--- |
| **`1`** | `1` | **Habib Bank Limited (HBL)** | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | Connected (`hbl.png`; created `2023-05-15`) |
| **`2`** | `3` | **Bank Al-Falah Limited (BAFL)** | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | Connected (`bank_alfalah.png`; created `2023-05-15`) |
| **`3`** | `4` | **Meezan Bank Limited (MZB)** | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | Connected (`mezan.png` [typo]; created `2023-05-15`) |
| **`4`** | `9` | **Faysal Bank Limited (FBL)** | `TRAVEL NETWORK & TOURS` | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | Connected (`faysal_bank.png`; created `2024-10-22`) |
| **`5`** | `6` | **United Bank Limited (UBL)** | `Travel Network & Tours` *(mixed case)* | `[REDACTED_ACCT]` / `[REDACTED_IBAN]` | `10` (Active) | Connected (`ubl.png`; created `2025-09-13`) |
| **`8`** | `19` | **Al Baraka Bank (Pakistan) Limited (ABPL)** | **`CASH IN HAND`** | GL `1-1-10-1-001` *(Catalyst COA code)* | `10` (Active) | Office cash desk (`TRAVEL NETWORK AND TOURS, REENCY ROAD, CIVIL LINES`; added `2026-12-05`, mapped under ABPL bank icon!) |
| **`6`** | `0` | *(empty)* | **`XYZ`** | `XYZ` / `XYZ` | **`20` (Inactive)** | Test/dummy row created `2025-09-13 07:14:33Z`, still leaked in agent API! |
| **`7`** | `0` | *(empty)* | **`XYZ`** | `XYZ` / `XYZ` | **`20` (Inactive)** | Second dummy row created same second, still leaked in agent API! |

*(Notice the exact 5-bank overlap — HBL, BAFL, Meezan, Faysal, UBL — with sister portal `travelsnetwork.pk`, proving unified Faisalabad corporate treasury accounts.)*

### 7.2 Active Promotional Campaigns (`#galleryPopup` Carousel — `3` Captured Flyers)

| Slide | Asset Path & Timestamp (GMT) | Campaign Title | Exact Commercial Terms & Forensic Observations |
| :-: | :--- | :--- | :--- |
| **1** | `/storage/gallery/1795703739.jpeg` (`410.7 KB`, `2026-11-26 14:35:39Z`) | **`FIT PROMO`** (*Exclusive Airline Discounts*) | Promotes sister GDS/NDC portal rates: **Saudia (`SV`) NDC/GDS `-5%`** (*travel period till 31 Dec*), **PIA (`PK`) `-3%`**, **AirBlue (`PA`), AirSial (`PF`), Flydubai (`FZ`), AirArabia (`G9`) at `FACE VALUE`**. Support desks: `ZAIN 0336 0712167`, `HASAN 0314 4185269`, `ANSAR 0301 7114521`. **Critical Marketing Typo**: prints `https://travelnetwork.pk/agent/login` (**omitting the `s`** in `travelsnetwork.pk` — `/agent/login` does not exist on `travelnetwork.pk`!). |
| **2** | `/storage/gallery/1795703765.jpeg` (`451.2 KB`, `2026-11-26 14:36:05Z`) | **`UMRAH PACKAGE DISCOUNT`** | Advertises **`DISCOUNT PKR 30,000`** on complete Umrah packages (`Return Air Ticket`, `Makkah & Madina Hotels`, `Transport Facility`, `Umrah Visa Assistance`), confirming the live API `commission: 30000` field. |
| **3** | `/storage/gallery/1796985657.png` (`2.03 MB`, `2026-12-11 10:40:58Z`) | **`SAFEER SAKNI -2 PROMO`** (*December Promo*) | Promotes Madinah hotel **`SAFEER SAKNI-2 (ex Firdous-4)`** (`700 Meter OPP TOP TEN`, check-in `19-Dec` → check-out `27-Dec`) at **`28 SAR` Sharing / `140 SAR` Room** (exact `5`-bed room ratio: `140 ÷ 28 = 5`, equivalent to `2,128 PKR/night` sharing at `ROE 76`). |
