# 01 — Business Model, GMS Supply-Chain Proof, Double-Middleman Penalty & Umrah Unit Economics (`mcttravels.com`)

> **Primary Evidence**: All counts, GMS provenance proofs, margin distributions, TFC same-minute deltas, Umrah pricing quartiles, decompiled calculator formulas, and treasury records below are derived 100% offline from the `2026-12-28 UTC` strictly read-only capture of `https://mcttravels.com` (`summary.json`, `14-groups-tickets.json`, `15-groups-umrah-packages.json`, `census-tickets.json`, `census-umrah.json`, `cross-vendor-full-proof.json`, `27-booking-create-direct.json` through `31-booking-create-umrah-pkg.json`, `10-admin-bank-details.html`, `17-ledger-report.html`, `decompiled/create-umrah-package.js`, and `decompiled/bookings-create.js`). Every live airline PNR (`<REDACTED_PNR>`), bank account number (`<REDACTED_ACCOUNT>`), session cookie, and third-party agency/passenger PII value is strictly redacted.

---

## 1. Corporate Identity, Co-Branding & White-Label Codebase Lineage

- **Corporate Entity**: **MCT Travel & Tours** (corporate bank legal title: **`MIAN CHANNU TRAVELS INTERNATIONAL`**), headquartered at **G.T. Road Near UBL Bank, Mian Channu, Punjab, Pakistan**.
  - **Published Corporate Contacts**: Mobiles `0333-8131111`, `0300-1177411`, `0300-6885484`; landline `065-2660411`; email `mcti1122@gmail.com`.
  - **Claimed Accreditations (`/`)**: IATA Accredited Agent, TAAP, KCCI, Ministry of Religious Affairs (Islamabad), and Saudi Consulate Karachi.
- **Authenticated Header Co-Branding (`Travel Store International`)**:
  - Every authenticated `/admin/*` view pairs MCT's logo (`/images/logo/mct_logo.png`) across a vertical divider (`.dashboard-brand-divider`) with **`Travel Store International`** (`/admin_assets/images/travel-store.png`). This co-branding aligns directly with MCT's Umrah Packages feed, where **`2,625 / 2,625` (`100%`)** packages originate from `supplier: "ecrm"` (`gms_id: 4`).
- **Identical Upheld Solutions White-Label Codebase (`travelnetwork.pk` + `alhaidertravel.pk`)**:
  - The authenticated portal footer explicitly credits **Upheld Solutions** (`https://upheldsolutions.com`, `+971 56 6040776`) — the exact same Laravel + Vue 2.7 software vendor behind [`travelnetwork.pk`](../travelnetwork/README.md) and `alhaidertravel.pk`.
  - Six independent copy-paste artifacts confirm direct template lineage from `travelnetwork.pk` and sibling Upheld deployments:
    1. Public `/contact` Google Maps `<iframe>` points directly to **`40/8 6-b ground floor new civil line, Regency Rd, Faisalabad, Punjab, Pakistan`** — Travel Network & Tours' exact Faisalabad office address rather than Mian Channu.
    2. Public `/about` mission statement reads verbatim: *"Enable **Al-Marwa Trade Partner** for the provision of accommodation in kingdom of Saudi Arabia..."* (unreplaced sibling client name).
    3. Public `/register` City field placeholder reads `"e.g Faisalabad"`.
    4. Authenticated ledger route and page `<title>` reproduce the exact `"From"` typo: `/admin/agents/ledger/report/from` (`Agent Ledger Report From`, mirroring `travelnetwork.pk`'s `Catalyst Ledger From`).
    5. Global feedback modal (`#modal-feedback`) reproduces verbatim `"e.g We are facing some issue or you like over service."` (`"over"` instead of `"our"`).
    6. Corporate bank table icon #2 reproduces the misspelled asset path `/images/banks/mezan.png` (identical to `travelnetwork.pk`), while checkout Vue code reproduces the misspelled method `chackGroupPriceUpdate()`.
- **Dual-Channel Supply-Chain Identity**:
  - **Group Airline Tickets**: Predominantly a **GMS multi-vendor reseller (`90.91%`)** layering a flat `+1,000 PKR` fee on top of three upstream Pakistani consolidators (`SkyPass`, `Travel Network`, `Al-Haider`), supplemented by a narrow direct allotment desk of **`20` Multan (`MUX-JED-MUX`) Umrah blocks (`9.09%`)**.
  - **Complete Umrah Packages**: **`100%` eCRM syndicator** exposing **`2,625` Travel Store International / Arch Tech eCRM Umrah packages** across `175` flight groups (`gms_id: 4`, `supplier: "ecrm"`), with **`0` native MCT-authored Umrah packages** live despite admin-side package builder modules compiled inside `app.js`.
  - **Live GDS / Dynamic Flights**: **NONE** exposed in the B2B portal (`0` Travelport/Sabre/Amadeus/IATI/LCC search engines; homepage hero slider's *"We have all the GDS services"* refers exclusively to offline walk-in desk ticketing).

---

## 2. Group Tickets Supply-Chain Proof: `90.9%` GMS Reseller (`+1,000 PKR` Flat) vs `9.1%` Direct

Because `GET /admin/booking/groups?type=0&sectors=true` (JSON) and `GET /admin/booking/create/{id}/` serialize raw internal cost and GMS linkage columns (`purchase_price`, `gms_id`, `gms_group_id`, `gms_airline_id`) to unprivileged sub-agents (`SEC-02`), we reconstructed MCT's **exact 100% supply chain across all `220` live group tickets** (`cross-vendor-full-proof.json`):

### 2.1 Four-Tier Provenance Matrix (`220` Live Group Tickets, `1,664` Available / `2,011` Allocated Seats)

| Provenance Tier (`gms_id`) | Upstream Supplier Identity | Live Rows | Share | Avail / Alloc Seats | Exact Markup (`price − purchase_price`) | Categories Covered | Airlines Covered | Auto-Cancel (`hrs`) & `seats_policy` | Forensic Identification Proof |
| :--- | :--- | :---: | :---: | :---: | :--- | :--- | :--- | :---: | :--- |
| **`null`** (`MCT_DIRECT`) | **MCT Direct Allotment Desk** | **`20`** | **`9.09%`** | `365` / `515` | **`-5,000` to `+9,000 PKR`** *(excl. `id 13496` `pur=25` typo)* | `UMRAH` (`20`, **`100%` `MUX-JED-MUX`**) | `SV` (`15`), `PA` (`5`) | `1h` (`1`), `2h` (`19`) · `pol=1` (`20/20`) | `gms_id: null`, `gms_group_id: null`, `cancel_after_hour ∈ {1, 2}`, `"MULTAN (MUX)"` formatting, distress negative margins (`11/20`). |
| **`gms_id = 1`** | **[SkyPass Travel & Tours (`skypass.pk`)](../skypass/README.md)** | **`116`** | **`52.73%`** | `1,215` / `1,412` | **`+1,000 PKR` (`116 / 116 = 100%`)** | `KSA` (`54`), `UMRAH` (`36`), `OMAN` (`11`), `UAE` (`11`), `BAHRAIN` (`4`) | `PF` (`33`), `9P` (`33`), `XY` (`13`), `PK` (`13`), `F3` (`11`), `RX` (`9`), `SV` (`4`) | `0h` (`116/116`) · **`pol=0` (`116/116`)** | **`88 / 116`** exact `dept_date + flight_no + HH:MM` match vs Dec-22 SkyPass capture (`22` at exact `0 PKR` `purchase_price` delta); `62` match SAER SkyPass portal (`portal_6a47f3cf...`); `5` master airline logos hotlink `skypass.pk/uploads/airline_images/...`. |
| **`gms_id = 2`** | **[Travel Network & Tours (`travelnetwork.pk`)](../travelnetwork/README.md)** | **`74`** | **`33.64%`** | **`74` / `74`** *(1-seat mirror cap!)* | **`+1,000 PKR` (`74 / 74 = 100%`)** | `KSA` (`48`), `UAE` (`17`), `UMRAH` (`9`) | `PK` (`19`), `PF` (`13`), `RX` (`11`), `XY` (`9`), `9P` (`8`), `F3` (`8`), `OV` (`3`), `SV` (`3`) | `0h` (`74/74`) · `pol=1` (`74/74`) | **`100%` PROVEN**: **`53 / 74`** exact `gms_group_id === TN group.id` AND **`53 / 74`** exact PNR match vs Dec-24 TN capture (`49` match SAER TN portal `portal_6a64a79d...`); inherits `PEW-DUBAI.` trailing-period typo (`7` rows); `EK` logo hotlinks `travelnetwork.pk/storage/airlines/...`. |
| **`gms_id = 3`** | **Al-Haider Travel (`alhaidertravel.pk`)** | **`10`** | **`4.55%`** | **`10` / `10`** *(1-seat mirror cap!)* | **`+1,000 PKR` (`10 / 10 = 100%`)** | `KSA` (`9`), `UAE` (`1`) | `PF` (`4`), `XY` (`3`), `9P` (`2`), `OV` (`1`) | `0h` (`10/10`) · `pol=1` (`10/10`) | **`100%` PROVEN**: **`9 / 10`** exact `gms_group_id === AlHaider group.id`, **`9 / 10`** exact PNR match, and **`9 / 9` exact `0 PKR` delta (`purchase_price === AlHaider price`)** on live same-minute TFC `al-haider` stream; hyphenated `PF-742`/`9P-710` & Title Case cities (`Lahore`, `Dammam`). |
| **Total (`4` Sources)** | **`90.91%` Reseller / `9.09%` Direct** | **`220`** | **`100.0%`** | **`1,664` / `2,011`** | **`+1,000 PKR` on `200 / 200` GMS rows** | `5` Active Categories (`22` Sectors) | `9` Active Carriers | `0h`: `200` · `1–2h`: `20` | — |

### 2.2 Operational Quirks Exposed by GMS Provenance

1. **Exact `+1,000 PKR` Algorithmic Reseller Spread (`200 / 200` GMS Rows)**: Every single syndicated ticket across `gms_id ∈ {1, 2, 3}` sets `price = purchase_price + 1000` (`min = 1,000`, `median = 1,000`, `max = 1,000`, `0` exceptions!).
2. **Hard `1`-Seat Mirror Cap on `gms_id = 2` (Travel Network) & `gms_id = 3` (Al-Haider)**: Across all `74` Travel Network rows and all `10` Al-Haider rows (`84 / 84` combined), MCT stores `no_of_pax = 1` and `available_no_of_pax = 1` (preventing multi-passenger holds against live third-party Upheld API allotments unless re-checked via `POST /check/available_seats`), whereas `gms_id = 1` (SkyPass) syncs real seat pools (`1,215` available / `1,412` total).
3. **`seats_policy = 0` Child-Blocking Side Effect on `gms_id = 1` (SkyPass)**: All **`116 / 116`** SkyPass rows carry `seats_policy = 0` (versus `seats_policy = 1` on all `104` MCT Direct / TN / Al-Haider rows). Because `bookings-create.js` gates the Child counter behind `v-if="group.seats_policy > 0"`, agents **cannot enter Child passengers** on any SkyPass-sourced MCT ticket via the web UI.
4. **Zero Automated Portal Commission (`b2b_net_displayed`)**: Across **`219 / 220`** tickets, `commission_amount` is `null` and `sale_price === price`. One single anomalous SkyPass-sourced row (`id: 13374`, `MUX-JED-MUX`, `gms_id: 1`) carries `price: 179,000`, `commission_amount: 2000`, `sale_price: 181,000` (an additive markup artifact rather than an agent rebate).
5. **Group Ticket Passenger Fare Rules**:
   - **Adult**: `group.price` (`100%` exact `1,000 PKR` multiples, `75,000`–`189,000 PKR`).
   - **Child**: **`100%` of Adult fare** (`estimatedBookingTotal = adults * price + child * price`), capped at `Math.floor(adults / group.seats_policy)` when `seats_policy > 0` (so `seats_policy = 1` enforces at most 1 child per adult).
   - **Infant**: **Hardcoded `0 PKR` in `bookings-create.js`** (`<strong>0 PKR</strong>` pill and omitted from `estimatedBookingTotal` — a severe UI bug; airlines still charge infant ticket fares offline at desk confirmation!).

---

## 3. Complete Unit Economics of All `20` MCT Direct Blocks (`MUX-JED-MUX` Umrah)

All **`20` (`100%`)** of MCT's true direct blocks (`gms_id: null`) are **Multan–Jeddah–Multan (`MUX-JED-MUX`) round-trip Umrah** allotments (`365` available / `515` total seats; `cancel_after_hour = 1–2h`; `meal = "YES"`):

| # | `group.id` | Carrier | Flight Legs | Dept → Return | Cost (`purchase_price`) | Selling (`price`) | **Direct Margin (PKR)** | Avail / Alloc | Bag | Hold | Pricing Regime |
| :-: | :-: | :---: | :--- | :---: | ---: | ---: | ---: | :---: | :---: | :---: | :--- |
| **1** | `12321` | `PA` | `PA870` / `PA871` | `2027-02-12` → `03-11` | `176,000` | `182,000` | **`+6,000`** | `17 / 20` | `20+7` *(legs `20+5`)* | `1h` | Positive Ramadan-shoulder block |
| **2** | `12322` | `PA` | `PA872` / `PA873` | `2027-02-13` → `03-12` | `176,575` | `185,000` | **`+8,425`** | `20 / 20` | `20+7` | `2h` | Positive Ramadan-shoulder block |
| **3** | `12323` | `PA` | `PA870` / `PA871` | `2027-02-14` → `03-13` | `176,575` | `185,000` | **`+8,425`** | `20 / 20` | `20+7` | `2h` | Positive Ramadan-shoulder block |
| **4** | `12324` | `PA` | `PA870` / `PA873` | `2027-02-15` → `03-14` | `176,000` | `185,000` | **`+9,000`** | `20 / 20` | `20+7` | `2h` | Highest clean direct margin |
| **5** | `12325` | `PA` | `PA872` / `PA871` | `2027-02-16` → `03-15` | `177,000` | `185,000` | **`+8,000`** | `20 / 20` | `20+7` | `2h` | Positive Ramadan-shoulder block |
| **6** | `12491` | `SV` | `SV801` / `SV800` | `2027-01-06` → `02-03` | `182,000` | `180,000` | **`-2,000`** | `4 / 30` | `"1"` | `2h` | **Distress clearance (Jan SV)** |
| **7** | `12523` | `SV` | `SV801` / `SV800` | `2027-01-11` → `02-07` | `182,000` | `180,000` | **`-2,000`** | `8 / 20` | `"1"` | `2h` | **Distress clearance (Jan SV)** |
| **8** | `12952` | `SV` | `SV801` / `SV800` | `2027-01-11` → `02-01` | `185,000` | `180,000` | **`-5,000`** | `15 / 20` | `"1"` | `2h` | **Deep distress clearance (`-5k`)** |
| **9** | `13496` | `SV` | `SV801` / `SV800` | `2027-01-12` → `02-01` | **`25`** *(typo!)* | `180,000` | *(`+179,975` typo)* | `25 / 25` | `"1"` | `2h` | **`purchase_price = 25` (= `no_of_pax`!) typo** |
| **10** | `12887` | `SV` | `SV801` / `SV800` | `2027-01-13` → `02-09` | `185,000` | `180,000` | **`-5,000`** | `20 / 20` | `"1"` | `2h` | **Deep distress clearance (`-5k`)** |
| **11** | `12526` | `SV` | `SV801` / `SV800` | `2027-01-15` → `02-10` | `182,000` | `180,000` | **`-2,000`** | `17 / 40` | `"1"` | `2h` | **Distress clearance (Jan SV)** |
| **12** | `12953` | `SV` | `SV801` / `SV800` | `2027-01-16` → `02-06` | `185,000` | `180,000` | **`-5,000`** | `17 / 20` | `"1"` | `2h` | **Deep distress clearance (`-5k`)** |
| **13** | `12889` | `SV` | `SV801` / `SV800` | `2027-01-17` → `02-06` | `185,000` | `180,000` | **`-5,000`** | `30 / 30` | `"1"` | `2h` | **Deep distress clearance (`-5k`)** |
| **14** | `12954` | `SV` | `SV801` / `SV800` | `2027-01-18` → `02-07` | `185,000` | `182,000` | **`-3,000`** | `20 / 20` | `"1"` | `2h` | **Distress clearance (`-3k`)** |
| **15** | `12955` | `SV` | `SV801` / `SV800` | `2027-01-19` → `02-08` | `185,000` | `180,000` | **`-5,000`** | `20 / 20` | `"1"` | `2h` | **Deep distress clearance (`-5k`)** |
| **16** | `12956` | `SV` | `SV801` / `SV800` | `2027-01-21` → `02-16` | `185,000` | `182,000` | **`-3,000`** | `10 / 20` | `"1"` | `2h` | **Distress clearance (`-3k`)** |
| **17** | `13497` | `SV` | `SV801` / `SV800` | `2027-01-21` → `02-10` | `180,000` | `182,000` | **`+2,000`** | `40 / 45` | `"1"` | `2h` | Slight positive Jan SV block |
| **18** | `13706` | `SV` | `SV801` / `SV800` | `2027-02-01` → `02-15` | `185,000` | `182,000` | **`-3,000`** | `25 / 25` | `"1"` | `2h` | **Distress clearance (`-3k`)** |
| **19** | `12903` | `SV` | `SV801` / `SV800` | `2027-02-22` → `03-20` | `185,000` | `185,000` | **`0`** | `6 / 40` | `"1"` | `2h` | Break-even Feb Ramadan block |
| **20** | `12905` | `SV` | `SV801` / `SV800` | `2027-02-27` → `03-20` | `185,000` | `185,000` | **`0`** | `11 / 40` | `"1"` | `2h` | Break-even (`MULTAN 9MUX)` typo) |

> **Commercial Insight**: MCT takes real principal risk ONLY on Multan (`MUX-JED-MUX`) Umrah seats — absorbing **`-2,000` to `-5,000 PKR` per seat** in distress losses across **`11` of `15`** Saudia (`SV801`/`SV800`) January/Feb-1 departures (`180k–182k` selling vs `182k–185k` buy cost, undercutting SkyPass by `2,000 PKR` on `2027-01-11` & `2027-01-18`!) while targeting `+6,000` to `+9,000 PKR` on its `5` mid-February AirBlue blocks.

---

## 4. TFC Live Same-Minute Double-Middleman Proof (`192 / 193`) & SAER Verdict

Cross-checking MCT's `2026-12-28 07:50Z` capture against a live same-minute capture of TFC Tours' public group tickets stream (`tfc-public-groups-crossmatch.ndjson` — `mct: 193`, `al-haider: 19`, `amaar-shoaib: 27`, `upsky: 56`) establishes one of the sharpest supply-chain arbitrage findings across all 10 audited vendors (`cross-vendor-full-proof.json`):

| Proof Dimension | Quantitative Result | Commercial Consequence for Al Ramlah |
| :--- | :--- | :--- |
| **TFC `mct` Stream vs MCT Direct JSON** | **`192 / 193` (`99.48%`)** exact `group.id` matches (`1` only-in-TFC row; **`28`** only-in-MCT-JSON rows). | TFC consumes MCT's official Bearer API (`/api/available/groups`), which drops the exact same **`28` duplicate `(airline_id, sector, dept_date)` GMS rows** omitted from MCT's HTML view (`14` `gms_id=1` + `14` `gms_id=2`). |
| **TFC Markup Layers Over MCT** | **Server API Markup**: **`+0 PKR` on `191 / 192`** (`99.5%`; `+1,000 PKR` on `1` row from mid-minute update). **Logged-In Client Waterfall (`/api/sector/getMargin`)**: **`+1,000 PKR` flat**. | Every TFC B2B sub-agent pays `MCT_price + 1,000 PKR` on every MCT-sourced flight. |
| **Double-Middleman Breakdown on TFC's `mct` Feed** | **`172 / 192` (`89.58%`)** of TFC's `mct` tickets are **NOT MCT blocks at all**: `102` are **SkyPass (`gms_id=1`)**, `60` are **Travel Network (`gms_id=2`)**, and `10` are **Al-Haider (`gms_id=3`)** — resold by MCT at `+1,000 PKR`, then resold AGAIN by TFC at `+1,000 PKR`! | Buying via TFC's `mct` stream incurs a **`+2,000 PKR` double-middleman tax** over SkyPass / Al-Haider direct, and a **`+4,000` to `+5,000 PKR` penalty** over Travel Network direct (`+1k` MCT + `+1k` TFC + lost `2k–3k` TN direct commission!). |
| **TFC Self-Duplication Proof (Al-Haider)** | TFC lists the **exact same `9` Al-Haider tickets TWICE** simultaneously: once cleanly under `al-haider` (e.g., `gmsGroupId 3862` `LHE-DMM` at `98,000` API / `99,000` B2B), and again under `mct` (`mctId 13774` at `99,000` API / `100,000` B2B — **`+1,000 PKR` more expensive for the identical seat & PNR!**). | Filtering MCT Group Tickets strictly to `gms_id === null` (`20` unique direct blocks) immediately eliminates `100%` of double-middleman waste. |
| **SAER.PK 7-Portal Provenance Verdict** | **`PROVEN NEGATIVE — NOT A SAER PORTAL`**: **`0`** direct MCT block ID matches across all `7` SAER portals (`691` tickets). | Overlap between MCT and SAER exists strictly because both aggregate **SkyPass** (`62` sig matches with SAER `portal_6a47f3cf...`) and **Travel Network** (`49` exact `gms_group_id` matches with SAER `portal_6a64a79d...`). |

---

## 5. Complete Umrah Packages Economics (`2,625` Packages / `175` Groups — `100%` eCRM)

### 5.1 Live eCRM Pricing Structure (`gms_id: 4` / Travel Store International)

Unlike MCT's thin Group Tickets desk, its **Umrah Packages** tab (`GET /admin/booking/groups?type=UMRAH%20PACKAGE&sectors=true`, `4.21 MB`) delivers **`2,625` live bookable packages** across **`175` departure groups** (`15` hotel combos/group; `5,668` available seats; `2027-01-01` → `2027-02-28`, returns to `2027-03-21`), **`100%` (`2,625/2,625`)** synced every ~10 minutes from **`supplier: "ecrm"` (`gms_id: 4`, UUIDv4 `supplier_id`, `UP-xxxxxx` `package_code`)**:

| Occupancy / Passenger Tier | Populated Rows | Min (PKR) | P25 (PKR) | **Median (PKR)** | Mean (PKR) | P75 (PKR) | Max (PKR) | Commercial & Schema Behavior |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| **Sharing (5-Bed)** | **`2,275 / 2,625`** | `249,000` | `291,000` | **`309,000`** | `314,438` | `332,000` | `486,500` | Omitted on **`350` rows** (`2 / 15` pairings per group featuring **`Madinah Markazia / Similar`** — Markazia properties do not sell 5-bed sharing). |
| **Quad (4-Bed)** | **`2,625 / 2,625`** | `256,000` | `300,500` | **`323,500`** | `335,573` | `360,500` | `592,500` | `100%` populated (`500 PKR` increments). |
| **Triple (3-Bed)** | **`2,625 / 2,625`** | `266,000` | `316,500` | **`346,500`** | `362,380` | `394,500` | `699,500` | `100%` populated (`500 PKR` increments). |
| **Double (2-Bed)** | **`2,625 / 2,625`** | `286,000` | `349,000` | **`392,000`** | `416,038` | `463,000` | `914,500` | `100%` populated (`500 PKR` increments). |
| **Quint** | `0 / 2,625` | — | — | — | — | — | — | Not offered in MCT or eCRM schema. |
| **Child Without Bed (CWB)** | **`2,625 / 2,625`** | **`206,000`** | `220,000` | **`220,000`** | `219,440` | `220,000` | **`220,000`** | Exactly `2` clean tariffs: `206,000` (`105` rows = `7` Saudia groups) & `220,000` (`2,520` rows = `168` groups); **`0`** tier variance within any package! *(Beats TFC which zeroes CWB to `0`!)* |
| **Infant (`< 2 yrs`)** | **`2,625 / 2,625`** | **`75,000`** | `75,000` | **`75,000`** | `75,000` | `75,000` | **`75,000`** | **Flat `75,000 PKR`** across `100%` of packages (`pricing_details[tier].infant = 75000`; top-level `infant_ticket_fare`/`infant_package_fare = 0`). *(Beats TFC which zeroes Infant to `0`!)* |

- **Critical Cross-Vendor Arch Tech eCRM Lineage Discovery**: Comparing MCT's `2,625` eCRM packages against [`skypass.pk` Engine B](../skypass/README.md) reveals **identical upstream Travel Store International / Arch Tech eCRM catalog DNA**: the exact same `5` Makkah hotels × `4` Madinah hotels (`15` pairings/group), exact same `2/15` Markazia Sharing omission, exact same `2` Flydubai `LYP-DXB-MED-DXB-LYP` Madinah arrival groups (`392/827` & `828/391`), exact same `CWB 206,000 / 220,000` split, and exact same flat `75,000 PKR` Infant rate — except MCT flags **`ziarat: true` on `2,625 / 2,625` rows** and delivers the entire catalog cleanly in **`1` JSON GET (`4.21 MB`)** versus SkyPass's `20.95 MB` HTML scrape!
- **Upstream-Baked Pricing & `group.price` vs `group.purchase_price` Semantics**:
  - Across `2,625 / 2,625` eCRM packages, `commission`, `profit`, `rate_of_exchange`, `visa_rate`, `transport_fare`, and `ziarat_rate` are all **`null`** — Travel Store International / eCRM computes final PKR rates upstream. **Commercial Action Required**: Confirm offline with MCT's desk whether any sub-agent commission is rebated off displayed eCRM package rates; until verified, Al Ramlah MUST keep **`commissionDeductionPkr = 0`**.
  - On **`175 / 175`** Umrah flight groups, `group.price` (`249,000`–`357,500`) equals the **minimum `sharing.adult` price** among its `15` child packages (`175/175` exact), while `group.purchase_price` (`249,000`–`518,500`) is higher than `group.price` on `165 / 175` groups (median `price − purchase_price = -28,000 PKR`, representing an eCRM reference/ceiling rate rather than raw airfare buy cost).

### 5.2 Decompiled Native Admin Calculator Formula (`decompiled/create-umrah-package.js`, Module `8611`)

Although `0` native (non-eCRM) Umrah packages are currently published, decompiling `calculateTotals()` inside `create-umrah-package.js` (`mod 8611`) confirms MCT runs the **exact same Upheld Solutions native Umrah calculation engine** as `travelnetwork.pk` (hydrating defaults from `GET /admin/default/rates`: `umrah_setting_roe`, `umrah_setting_commission`, `umrah_setting_profit_loss`, `umrah_setting_infant_ticket_fare`, `umrah_setting_infant_package_fare`):

```js
// Verbatim logic decompiled from decompiled/create-umrah-package.js (module 8611, calculateTotals)
["sharing", "quad", "triple", "double"].forEach((tier) => {
  const makkahSar = calculateHotelCost(makkah_stays, makkah.hotel?.pricing || [], `${tier}_rate`);
  const madinaSar = calculateHotelCost(madina_stays, madina.hotel?.pricing || [], `${tier}_rate`);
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

---

## 6. Hold Policy, Corporate Treasury (`8` Banks Redacted) & Settlement Workflow

### 6.1 Hold Auto-Cancel Windows & Booking Status Machine

- **Per-Group `cancel_after_hour`**:
  - **`0` hours (`200 / 200` GMS ticket rows & `175 / 175` eCRM Umrah groups)**: Automatic portal cancellation timer disabled locally (hold expiry governed upstream by SkyPass/Travel Network/Al-Haider/eCRM supplier APIs).
  - **`1`–`2` hours (`20 / 20` MCT Direct `MUX-JED-MUX` blocks)**: `1` block (`id 12321`) auto-cancels after `1h`; `19` blocks auto-cancel after `2h` (`groups-create.js` enforces multiples of 60 minutes). Held reservations display a live `<countdown>` timer (`vuejs-countdown`) in `agent-bookings-index` and `booking-status-bar`.
- **Booking Status Enum (`agent-bookings-index.js`, `bookings-index.js`)**: `0` = **Hold**, `1` = **Sold / Confirmed**, `2` = **Refunded**, `3` = **Canceled** (no `10` Partial Sold status like `travelnetwork.pk`; partial settlement is tracked separately via `payment_status` = `Paid` / `Partially paid` / `Credit / Overpaid`).
- **eCRM Checkout Requirements (`bookings-create.js`)**: Booking an eCRM Umrah package enforces four extra client-side constraints beyond standard tickets: (1) editable required **agency mobile number**, (2) mandatory **Family Head** dropdown (`family_head`), (3) mandatory passenger **Gender** (`Male`/`Female`), and (4) mandatory passport **Date of Issue (`doi`)** (`doiRequired` forced `true` whenever `umrahPackage.supplier` is truthy).

### 6.2 Corporate Treasury — `8` Pakistani Banks (`/admin/bank_details` — Redacted)

All **`8`** corporate settlement accounts are titled **`MIAN CHANNU TRAVELS INTERNATIONAL`** across Mian Channu branches (captured from `10-admin-bank-details.html`; all account numbers scrubbed):

| Sr # | Bank Name | Branch Address | Account Title | Account No. | Asset Path Forensic Note |
| :-: | :--- | :--- | :--- | :---: | :--- |
| **1** | **United Bank Limited (UBL)** | `GT ROAD MIAN CHANNU` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/ubl.png` |
| **2** | **Meezan Bank Limited (MZB)** | `GT ROAD MIAN CHANNU` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/mezan.png` *(shared `travelnetwork.pk` typo!)* |
| **3** | **Habib Bank Limited (HBL)** | `MIAN CHANNU BRANCH` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/hbl.png` |
| **4** | **Muslim Commercial Bank Limited (MCB)** | `MIAN CHANNU BRANCH` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/mcb.png` |
| **5** | **Askari Bank Limited (AKBL)** | `MIAN CHANNU BRANCH` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/askari-bank.png` |
| **6** | **Bank Al-Habib Limited (BAHL)** | `MIAN CHANNU BRANCH` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/bah.png` |
| **7** | **Bank Al-Falah Limited (BAFL)** | `MIAN CHANNU BRANCH` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/bank_alfalah.png` |
| **8** | **Faysal Bank Limited (FBL)** | `MIAN CHANNU BRANCH` | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` | `/images/banks/faysal_bank.png` |

- **Settlement & Ledger Mechanics**: Unlike `travelnetwork.pk` (which provides Catalyst ERP + self-service IBFT slip upload at `/admin/payment/request/create`), MCT's `Agent` role has **no self-service payment upload screen**. Agents wire funds offline via IBFT to one of the 8 banks above and share receipts with MCT's accounts desk, who record receipts via `POST /admin/booking/payment/store` (the global Vue mixin `addBookingPayment()`). Agents inspect their running statement via `/admin/agents/ledger/report/from` → `/admin/agents/ledger/report?agent_id=1450&from_date=...&to_date=...` (Al Ramlah's live opening/closing balance: **`0.00 PKR`**, `0` transactions; no credit limit exposed).
- **Public Terms (`/terms`)**: Generic two-paragraph disclaimer deferring all baggage, change, cancellation, and refund rules to carrier fare rules and per-itinerary confirmation prior to ticketing.
