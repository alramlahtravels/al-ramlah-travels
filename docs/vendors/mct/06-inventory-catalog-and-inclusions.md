# 06 — Complete Live Inventory Census & Inclusions Matrix (`mcttravels.com`)

> **Capture Timestamp**: `2026-12-28T07:46Z–07:59Z` UTC (`12:46–12:59` PKT) · **Data Sources**: `14-groups-tickets.json` (`700.6 KB`), `05-groups-tickets.html` (`636.8 KB`), `15-groups-umrah-packages.json` (`4.21 MB`), `census-tickets.json`, `census-umrah.json`, `summary.json`, `cross-vendor-full-proof.json`, and `27-booking-create-direct.json` through `31-booking-create-umrah-pkg.json`.
> **Headline Totals**:
> - **Group Airline Tickets (`type=0`)**: **`220` raw JSON rows** (**`191` deduplicated HTML rows** / **`193` official API rows observed on TFC**; `1,664` available / `2,011` allocated seats) across **`5` active categories**, **`22` sectors**, and **`9` active airlines** (`19` master airlines) departing `2026-12-29` → `2027-02-27` (returns through `2027-03-20`). **Only `20 / 220` (`9.09%`) are true MCT direct blocks**; **`200 / 220` (`90.91%`)** are `+1,000 PKR` marked-up GMS resales (`SkyPass 116`, `Travel Network 74`, `Al-Haider 10`).
> - **Complete Umrah Packages (`type=UMRAH PACKAGE`)**: **`175` departure flight groups × `15` fixed hotel combinations = `2,625` live bookable packages** (`5,668` available / `6,406` allocated seats), **`100%` `supplier: "ecrm"` (`gms_id: 4` Travel Store International)** across **`7` sectors** (including **`PEW-JED-PEW`** and **`LYP-DXB-MED-DXB-LYP` Madinah arrival!**), **`6` airlines**, **`5` Makkah hotels**, and **`4` Madinah hotels**, departing `2027-01-01` → `2027-02-28` (returns through `2027-03-21`).

---

## 1. Group Airline Tickets Live Inventory Census (`220` JSON / `191` HTML)

### 1.1 Category Breakdown, Seat Pools & GMS Supply Mix (`14-groups-tickets.json`)

| Category (`groups.type`) | Raw JSON Rows | Share | Avail / Alloc Seats | Price Min–Max (**Median**) PKR | Mean (PKR) | Leg Structure | GMS Composition (`DIRECT` / `gms_1` / `gms_2` / `gms_3`) |
| :--- | :---: | :---: | :---: | :--- | ---: | :--- | :--- |
| **`KSA ONEWAY`** | **`111`** | `50.45%` | `179` / `250` | `89,000`–`131,000` (**`107,000`**) | `106,396` | `107` 1-leg Direct OW + `4` 2-leg 1-stop OW (`OV` `LHE-MCT-JED`) | `0` Direct · `54` SkyPass · `48` TN · `9` Al-Haider |
| **`UMRAH`** | **`65`** | `29.55%` | `1,392` / `1,651` | `171,000`–`189,000` (**`180,000`**) | `180,123` | **`65` 2-leg Round-Trip (`100%` `JED`)** | **`20` MCT Direct** · `36` SkyPass · `9` TN · `0` Al-Haider |
| **`UAE ONEWAY`** | **`29`** | `13.18%` | `43` / `49` | `75,000`–`85,000` (**`79,000`**) | `80,034` | `29` 1-leg Direct OW | `0` Direct · `11` SkyPass · `17` TN · `1` Al-Haider |
| **`OMAN ONEWAY`** | **`11`** | `5.00%` | `36` / `42` | `83,000`–`89,000` (**`87,000`**) | `86,091` | `11` 1-leg Direct OW | `0` Direct · `11` SkyPass · `0` TN · `0` Al-Haider |
| **`BAHRAIN ONEWAY`** | **`4`** | `1.82%` | `14` / `19` | `91,000`–`96,000` (**`95,000`**) | `94,500` | `4` 1-leg Direct OW | `0` Direct · `4` SkyPass · `0` TN · `0` Al-Haider |
| **`UK ONEWAY` / `QATAR ONEWAY`** | `0` / `0` | `0.00%` | `0` / `0` | — | — | Inactive filter tabs in UI (`7` filter tabs + `All`) | — |
| **Total (`type=0` JSON)** | **`220`** | **`100.0%`** | **`1,664` / `2,011`** | **`75,000`–`189,000` (`107,000`)** | **`123,473`** | **`151` 1-leg OW · `69` 2-leg (65 RT + 4 1-stop OW)** | **`20` Direct (`9.1%`) · `200` GMS (`90.9%`)** |

- **Exact Rounding**: **`220 / 220` (`100%`)** displayed prices are exact multiples of **`1,000 PKR`** (`P25 = 97,000`, `Median = 107,000`, `P75 = 176,000`).
- **Exact `220` JSON → `191` HTML Deduplication Reconciliation**:
  - MCT's HTML Blade table (`05-groups-tickets.html`, captured `07:46:28Z`) and its official Partner API (`/api/available/groups`, observed on TFC at `193` rows) deduplicate identical `(airline_id, sector, dept_date)` triples across competing GMS providers — silently dropping **`28` GMS duplicate rows** (`14` `gms_id=1` SkyPass + `14` `gms_id=2` Travel Network; `27` from `2×` pairs + `1` from a `3×` cluster).
  - The 29th row absent from `05-groups-tickets.html` (`id: 12885`, `gms_id: 1`, `PF746` `ISB-DMM` `2026-12-29`, `89,000 PKR`) had `updated_at: 2026-12-28T07:50:06Z` — `3m 38s` AFTER the HTML fetch and `53s` BEFORE the JSON fetch — mathematically closing **`220 − 28 − 1 = 191`** HTML rows!

### 1.2 Operating Carrier Distribution (`9` Active / `19` Master Airlines)

| Carrier (`short_name`) | Master ID | Airline Name (Verbatim) | Live Rows | Share | Avail / Alloc Seats | Price Min–Max (Med) PKR | Categories | Provenance Mix | Forensic Notes |
| :--- | :-: | :--- | :---: | :---: | :---: | :--- | :--- | :--- | :--- |
| **`PF`** | `4` | `AIRSIAL` | **`50`** | `22.7%` | `291` / `370` | `77,000`–`181,000` (`97,000`) | KSA, OM, UAE, UMRAH | `33` SP · `13` TN · `4` AH | Largest ticket carrier |
| **`9P`** | `10` | `Fly Jinah` *(typo!)* | **`43`** | `19.5%` | `321` / `383` | `83,000`–`186,000` (`101,000`) | BAH, UMRAH, KSA, UAE | `33` SP · `8` TN · `2` AH | Misspelled `"Jinah"` |
| **`PK`** | `13` | `Pakistan International Airlines` | **`32`** | `14.5%` | `437` / `450` | `75,000`–`181,000` (`83,000`) | UMRAH, UAE | `13` SP · `19` TN | Logo hotlinks `skypass.pk` (`SEC-07`) |
| **`XY`** | `12` | `Flynas` | **`25`** | `11.4%` | `37` / `42` | `101,000`–`176,000` (`111,000`) | KSA, UMRAH | `13` SP · `9` TN · `3` AH | **ONLY ticket carrier with `doi_required: true`**; `skypass.pk` logo hotlink |
| **`SV`** | `1` | `SAUDI AIR LINES` | **`22`** | `10.0%` | `402` / `564` | `131,000`–`189,000` (`180,000`) | UMRAH, KSA | **`15` Direct** · `4` SP · `3` TN | `15/15` Direct rows have `baggage: "1"` |
| **`RX`** | `20` | `Riyadh Air` | **`20`** | `9.1%` | `43` / `60` | `107,000`–`116,000` (`107,000`) | KSA | `9` SP · `11` TN | High-baggage `40+7` KSA OW |
| **`F3`** | `15` | `FLYADEAL` | **`19`** | `8.6%` | `32` / `38` | `105,000`–`121,000` (`111,000`) | KSA | `11` SP · `8` TN | `25+7` KSA OW |
| **`PA`** | `3` | `AirBlue` | **`5`** | `2.3%` | `97` / `100` | `182,000`–`185,000` (`185,000`) | UMRAH | **`5` Direct (`100%`)** | All `5` Feb `MUX-JED-MUX` direct |
| **`OV`** | `5` | `SalamAir` | **`4`** | `1.8%` | `4` / `4` | `109,000`–`109,000` (`109,000`) | KSA (`LHE-MCT-JED`) | `3` TN · `1` AH | 1-stop KSA via Muscat (`20+5`) |
| *`10` Inactive Carriers* | `2,6,7,8,9,11,14,18,19,21` | `GF`, `ER`, `G9`, `FZ`, `QR`, `J9`, `KU`, `EK`, `9P-G9`, `EY` | **`0`** | `0.0%` | `0` / `0` | — | — | — | `EK` (`"EMIRATES AIRLINE ISB-LHR"`) hotlinks `travelnetwork.pk`; `EY`/`J9`/`KU` hotlink `skypass.pk`; `19` = `"40. FLY JINNAH ISB-SHJ-JED"` (`FZ` active in Umrah only!) |

### 1.3 Complete `22`-Sector Ticket Coverage

| Sector | Live Rows | Category | Sector | Live Rows | Category |
| :--- | :---: | :--- | :--- | :---: | :--- |
| **`ISB-RUH`** | `28` | KSA ONEWAY | **`LHE-DXB`** | `6` | UAE ONEWAY |
| **`LHE-RUH`** | `26` | KSA ONEWAY | **`LHE-MCT`** | `5` | OMAN ONEWAY |
| **`LHE-JED-LHE`** | `24` | UMRAH | **`ISB-BAH`** | `4` | BAHRAIN ONEWAY |
| **`MUX-JED-MUX`** | **`22`** | UMRAH (`20` Direct + `2` SP) | **`LYP-JED-LYP`** | `4` | UMRAH |
| **`LHE-DMM`** | `22` | KSA ONEWAY | **`LHE-MCT-JED`** | `4` | KSA ONEWAY (1-stop `OV`) |
| **`ISB-DMM`** | `21` | KSA ONEWAY | **`SKT-MCT`** | `3` | OMAN ONEWAY |
| **`ISB-JED-ISB`** | `15` | UMRAH | **`ISB-MCT`** | `3` | OMAN ONEWAY |
| **`ISB-SHJ`** | `10` | UAE ONEWAY | **`SKT-DXB`** | `3` | UAE ONEWAY |
| **`SKT-RUH`** | `7` | KSA ONEWAY | **`PEW-RUH`** | `2` | KSA ONEWAY |
| **`PEW-DUBAI.`** *(trailing dot!)* | `7` | UAE ONEWAY (`gms_id=2` TN!) | **`PEW-SHJ`** | `2` | UAE ONEWAY |
| **`ISB-DXB`** | `1` | UAE ONEWAY | **`ISB-JED`** | `1` | KSA ONEWAY |

### 1.4 Baggage (`20` Variants), Meals, Hold Auto-Cancel & `seats_policy` Distribution

- **Baggage Allowance Fragmentation (`20` Unnormalized Strings)**:
  - Dominant formats: `20+7` (`56`), `20+07` (`36`), `20+10` (`16`), **`"1"` (`15` — ALL `15` MCT Direct Saudia blocks enter `"1"` instead of `"23+23+7"` or `"46+7"`!)**, `20+07 30+07` (`11`), `25+07` (`11`), `30+07 30+07` (`11`), `40+7` (`11`), `20+10 30+10` (`10`), `40+07` (`9`), `25+7` (`8`), `20+07 kg` (`7`), `20+7 30+7` (`5`), `20+5 20+5` (`4`), `23+07 23+23+07` (`4`), `20+7 20+7` (`2`), plus `4` singletons (`20+10 kg`, `23+7`, `23+7 23+23+7`, `23+23+7 23+23+7`).
  - Note per-leg divergence on `id 12321` (`PA870`/`PA871`): header `group.baggage = "20+7"`, while `details[].baggage = "20+5"`.
- **In-Flight Meal Flag**: `Yes` (`109`) + `YES` (`20` — all MCT Direct blocks) = **`129` (`58.6%` meal included)** · **`No` = `91` (`41.4%`)**.
- **Hold Auto-Cancel (`cancel_after_hour`)**: `0` (`200` — all GMS rows) · `1` (`1` — `id 12321`) · `2` (`19` — remaining MCT direct blocks).
- **Child Seat Policy (`seats_policy`)**: `0` (`116` — all `gms_id=1` SkyPass rows; hides Child input!) · `1` (`104` — all `20` MCT Direct + `74` TN + `10` Al-Haider; caps `child <= adults`).

---

## 2. Complete Umrah Packages Live Census (`175` Departure Groups / `2,625` Packages)

### 2.1 Sector & Carrier Matrix (`100%` `supplier: "ecrm"`, `gms_id: 4` Travel Store International)

Every single one of the **`175` flight groups** carries **exactly `15` hotel package variants** (`175 × 15 = 2,625` bookable packages, `0` disabled/removed), **`5,668` available seats / `6,406` allocated seats** (`min = 1`, `P25 = 24`, `median = 36`, `mean = 32`, `P75 = 40`, `max = 51` seats/group), departing **`2027-01-01` → `2027-02-28`** (returns through `2027-03-21`), synced every ~10 minutes (`supplier_synced_at`: `07:46:08Z–07:46:19Z` on list capture; `07:56:11Z` on detail capture 10 minutes later):

| Dimension | Breakdown Across `175` Flight Groups / `2,625` Packages |
| :--- | :--- |
| **`7` Gateway Sectors** | **`ISB-JED-ISB`**: `76` groups (`1,140` pkgs, `43.4%`) · **`LHE-JED-LHE`**: `50` (`750`, `28.6%`) · **`MUX-JED-MUX`**: `13` (`195`, `7.4%`) · **`SKT-JED-SKT`**: `13` (`195`, `7.4%`) · **`PEW-JED-PEW`**: `12` (`180`, `6.9%`) · **`LYP-JED-LYP`**: `9` (`135`, `5.1%`) · **`LYP-DXB-MED-DXB-LYP`**: **`2` groups (`30` pkgs, `1.1%` — Madinah Arrival!)** |
| **`6` Operating Airlines** | **`SV` (Saudia)**: `76` groups (`1,140` pkgs, `43.4%`) · **`9P` (Fly Jinnah)**: `62` (`930`, `35.4%`) · **`PK` (PIA)**: `21` (`315`, `12.0%`) · **`PF` (AirSial)**: `9` (`135`, `5.1%`) · **`XY` (Flynas)**: `5` (`75`, `2.9%`) · **`FZ` (Flydubai)**: **`2` (`30`, `1.1%` — `LYP-DXB-MED-DXB-LYP`)** |
| **`9` Trip Durations** | **`21d`**: `87` groups (`1,305` pkgs, `49.7%`) · **`15d`**: `33` (`495`, `18.9%`) · **`22d`**: `29` (`435`, `16.6%`) · **`20d`**: `15` (`225`, `8.6%`) · **`19d`**: `4` (`60`) · **`29d`**: `4` (`60`) · **`16d`**: `1` (`15`) · **`17d`**: `1` (`15`) · **`28d`**: `1` (`15`) |
| **`14` Night Splits (`Makkah + Madinah`)** | **`12M+8Md`**: `78` groups (`1,170` pkgs) · **`6M+8Md`**: `33` (`495`) · **`13M+8Md`**: `21` (`315`) · **`11M+8Md`**: `14` (`210`) · **`12M+9Md`**: `7` (`105`) · **`8M+12Md`**: `7` (`105`) · **`10M+8Md`**: `4` (`60`) · **`14M+14Md`**: `4` (`60`) · **`10M+10Md`**: `2` (`30`) · `7M+8Md`, `8M+8Md`, `9M+10Md`, `11M+10Md`, `14M+13Md`: `1` group (`15` pkgs) each |
| **Baggage & Meal Flags** | Group Baggage: **`20 KG` (`78` groups)** · **`23 KG` (`76`)** · **`30 KG` (`21`)** (return legs often step up to `30 KG`, e.g., `PF 718` `20 KG` out / `PF 719` `30 KG` back; `FZ` `20 KG` out / `30 KG` back). Group Meal: **`"No"` on `175 / 175` (`100%`)** — an eCRM sync default, NOT true carrier meal exclusion on `SV`/`PK`! |

### 2.2 Spotlight: `LYP-DXB-MED-DXB-LYP` Madinah Arrival Packages (`2` Flydubai Groups / `30` Packages)

Unlike standard Jeddah arrivals (`173 / 175` groups), MCT carries **`2` Flydubai (`FZ`) Madinah (`MED`) arrival groups** (`30` packages; note eCRM collapses the 4 physical legs into **2 slash-combined segment strings** `392/827` & `828/391`):

| `group.id` | Dept → Return (`Days` / Split) | Flights (Combined Leg Strings) | Avail / Total | Bag (Out / Ret) | Sharing Min | Quad Min | Double Max | CWB / Infant |
| :-: | :---: | :--- | :---: | :---: | ---: | ---: | ---: | :---: |
| **`13229`** | `2027-01-09` → `01-30` (`22d`, `13M+8Md`) | `392/827 LYP-DXB->MED 17:10-00:15` · `828/391 MED->DXB-LYP 01:15-16:10` | `24 / 30` | `20 KG` / `30 KG` | **`249,000`** *(lowest overall!)* | `256,000` | `564,500` | `220,000` / `75,000` |
| **`13228`** | `2027-01-16` → `02-06` (`22d`, `13M+8Md`) | `392/827 LYP-DXB->MED 17:10-00:15` · `828/391 MED->DXB-LYP 01:15-16:10` | `15 / 15` | `20 KG` / `30 KG` | `260,500` | `265,500` | `588,500` | `220,000` / `75,000` |

### 2.3 Complete `5` Makkah × `4` Madinah Hotel Catalog (`15` Active Pairings / Group)

Every eCRM hotel carries a deterministic SHA-256 `supplier:<64hex>` ID, zero star rating (`star: null`), and exact distance/shuttle label:

| City | Hotel Name (Verbatim) | Distance Label | Live Pkgs | Sharing Min / **Med** / Max (PKR) | Quad Min / **Med** / Max (PKR) |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Makkah** | `WEDAM SIX` *(trailing space in raw JSON)* | `Shuttle` | `525` | `249,000` / **`291,000`** / `385,500` | `256,000` / **`297,000`** / `407,500` |
| **Makkah** | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` | `1200 M` | `525` | `261,000` / **`301,500`** / `393,000` | `269,500` / **`308,500`** / `417,000` |
| **Makkah** | `LAND PREMIUM / LOLO TOHEED / SIMILAR` | `1100` | `525` | `262,500` / **`305,500`** / `426,000` | `272,500` / **`314,000`** / `459,000` |
| **Makkah** | `MASARAT KHALIL / NADA HIJRA / SIMILAR` | `750 M` | `525` | `286,500` / **`326,500`** / `445,500` | `289,500` / **`353,000`** / `563,000` |
| **Makkah** | `MASARAT GOLDEN / SIMILAR` | `600 M` | `525` | `290,000` / **`336,000`** / `486,500` | `296,500` / **`364,500`** / `592,500` |
| **Madinah** | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` *(trailing space)* | `Shuttle` | `525` | `249,000` / **`289,500`** / `398,000` | `256,000` / **`296,000`** / `428,000` |
| **Madinah** | `HAMOUDA AL MASI / SIMILAR` | `650 M` | `875` | `258,500` / **`311,000`** / `474,500` | `263,500` / **`317,000`** / `488,000` |
| **Madinah** | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` | `450` | `875` | `265,000` / **`320,500`** / `486,500` | `271,500` / **`328,500`** / `501,500` |
| **Madinah** | **`Madinah Markazia / Similar`** | `Markazia` | **`350`** | **Omitted (`0` rows — Quad/Triple/Double only!)** | `355,000` / **`410,500`** / `592,500` |

- **Exact `15` Pairings Matrix**: Each of the `5` Makkah hotels pairs with `HAMOUDA AL MASI` (`5`) and `HAMOUDA NEBRAS 1&2` (`5`); the `3` budget/distance Makkah hotels (`WEDAM SIX`, `JADA KHALIL`, `LAND PREMIUM`) pair with `QADAT AL DIYAFAH` Shuttle (`3`); and ONLY the `2` closer Makkah hotels (`MASARAT KHALIL 750M`, `MASARAT GOLDEN 600M`) pair with **`Madinah Markazia / Similar`** (`2`, accounting for all `350` Sharing-omitted rows = `175 × 2`).

---

## 3. Absent Verticals Verification (Agent Role)

- **Live GDS / NDC / Dynamic Flight Search**: **ABSENT (`0` endpoints)**. No Travelport, Sabre, Amadeus, IATI, or direct LCC search exists in the B2B portal, and no sibling GDS domain is linked.
- **Standalone Hotels, Visas, Ground Transport & Umrah Calculators**: **ABSENT for Agents**. While `04-app-bundle.js` bundles `hotels-crud` (`/admin/hotels`), `visa-crud` (`/admin/visas`), `umrah-package-templates` (`/admin/umrah-package-templates`), `options-index` (`/admin/default/rates`), and `create-umrah-package` (`isCalculator`), all five modules are strictly back-office Admin tools unavailable to the `Agent` role.

---

## 4. Explicit vs Hidden / Unverified Inclusions Matrix

| Component | Group Airline Tickets (`?type=0`) | Complete Umrah Packages (`?type=UMRAH PACKAGE` — eCRM) |
| :--- | :--- | :--- |
| **Airfare (Exact Legs & Times)** | **Explicitly Included** (`151` 1-leg OW + `69` 2-leg RT/1-stop) | **Explicitly Included** (`173` 2-leg `JED` + `2` `FZ` `LYP-DXB-MED-DXB-LYP` combined-string legs) |
| **Checked & Cabin Baggage** | **Explicitly Included — Watch `"1"` Bug!** (`20` string formats; all `15` direct `SV` blocks emit `"1"` instead of `23+23+7`) | **Explicitly Included** (`20 KG`, `23 KG`, or `30 KG` outbound; per-leg `details[].baggage` often `30 KG` return) |
| **In-Flight Meal** | **Explicitly Flagged** (`YES`/`Yes`: `129` · `No`: `91`) | **Unreliable Sync Default (`"No"` on `175/175`)** — eCRM feed defaults `meal` to `"No"` even on `SV` & `PK`! |
| **Saudi Umrah e-Visa & Insurance** | **NOT Included** | **Explicitly Included** (UI & `<canvas>` poster: *"Includes visa, ticket, accommodation & transport"*; `visa_rate` null in JSON — baked upstream) |
| **Makkah & Madinah Hotels** | **NOT Included** | **Explicitly Included — `"OR SIMILAR"` Caveat** (`5` Makkah × `4` Madinah hotels with exact `makkah_nights` + `madina_nights` and distance/shuttle; exact check-in/out stay intervals `makkah_stays`/`madina_stays` are `null` on eCRM rows!) |
| **Ground Transport (KSA)** | **NOT Included** | **Explicitly Included (`"sharing"` Bus)** (`transport_type: "sharing"` on `2,625 / 2,625`; `transport_fare: null`) |
| **Makkah & Madinah Ziyarat** | **NOT Included** | **EXPLICITLY INCLUDED (`ziarat: true` on `2,625 / 2,625`!)** — Verified in JSON AND rendered on client `<canvas>` poster (`"Ziarat | Return ticket"`), differentiating MCT from `travelnetwork.pk` (`ziarat: false`) and `saer.pk` (`ziyarats: []`)! |
| **Hotel Meal Board (BB/HB/FB)** | **NOT Included** | **Hidden / Unspecified** (No hotel meal board column; Room-Only assumed) |
| **Child & Infant Pricing** | **Child = `100%` Adult** (hidden on `116` SkyPass `seats_policy=0` rows); **Infant = `0 PKR` hardcoded UI bug!** | **100% Explicitly Priced**: **CWB = `206,000` (`105` rows) or `220,000` (`2,520` rows)** · **Infant = flat `75,000 PKR` (`2,625/2,625`)** |
| **B2B Agency Commission** | **`0` Automated Portal Rebate (`b2b_net_displayed`)** (`219/220` `commission_amount: null`; `id 13374` outlier `2,000` additive) | **Hidden / Baked Upstream (`commission: null` on `2,625/2,625`)** — Confirm any offline sub-agent discount with MCT before deducting (`0` default guard) |
| **Seat Hold Expiry (`cancel_after_hour`)** | **Explicit on JSON (`0h` on `200` GMS rows · `1–2h` on `20` direct rows)** | **`0h` local (`cancel_after_hour: 0`)** — Governed upstream by eCRM reservation (`supplier_reservation_no`) |
