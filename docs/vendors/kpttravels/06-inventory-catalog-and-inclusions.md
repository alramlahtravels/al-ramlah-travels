# 06 — Live Inventory Catalog & Inclusions Matrix

> **Audit Snapshot Timestamp**: `2026-12-22T16:54Z–17:17Z` (100% offline analysis from `meta/kpt-package2-parsed.json`, `meta/kpt-hotel-rates-parsed.json`, `meta/detail-hidden-economics.json`, `captures/auth/all-departure.html`, `captures/auth/transport-rates.html`, and `captures/ajax/*`).
> **Core Strategic Identity**: KPT Travels is a **100% Multan (`MUX`) hub direct airline-allotment originator** holding direct PSA/group accounts with **Saudia (`1081`)**, **PIA (`2461`)**, and **Airblue (`1055`)**, including **`18` unique direct PIA `MUX-MED-MUX` Madinah-arrival blocks** and **`37` live contracted SAR hotel tariff rows**.

---

## 1. Executive Live Inventory Census

| Inventory Vertical | Portal Endpoint | Live Count | Key Scope & Price Band | Sync Priority |
| :--- | :--- | --: | :--- | :---: |
| **Umrah Full Packages** | `/package2/index.php` | **`66` flights / `594` combos / `2,241` cells** | **`1,022` seats**, `100% MUX`, `20d/21d/27d/28d`, Sharing **`PKR 253,500–507,500`**, `2027-01-02` to `2027-02-27` | **P0 (Primary)** |
| **Umrah Ticket-Only** | `/package2/confirm-ticket-only.php` | **`66` departures** | **`PKR 162,000–190,000`** Adult (`+3k–7k` over buy); Child `-15k to -20k`; Infant **`PKR 30,000`** | **P0 (High-Value)** |
| **Umrah Ticket+Visa+Transport** | `/quick-package/confirm-package-old.php` | **`66` departures** | **`PKR 233,250–261,500`** Adult (`s_price` + `41,250` visa/transport); Infant **`PKR 66,000`** | **P1** |
| **Legacy Umrah Matrix** | `/package/index.php` | Duplicate (`66` flights) | Older `4.09 MB` copy of `/package2/index.php` — **do not double-ingest** | Skip |
| **Standalone One-Way Groups** | `/all-departure.php` | **`1` row (`AG-915`)** | `LHE-SHJ`, `2027-02-28`, `6/10` seats, `80,000 PKR` — **CORRUPTED (`PF746` vs `AIR ARABIA`)** | **Quarantine** |
| **Standalone Umrah Groups** | `/all-departure-umrah.php` | **`0` rows** | Empty (all Umrah inventory lives in `/package2/index.php`) | Skip |
| **Economy Umrah Packages** | `/umrah-packages.php` | **`0` rows** | Empty | Skip |
| **Contracted Makkah Hotel Rates** | `/makkah-hotels-rates.php` | **`24` rows (`23` unique IDs)** | `7–60 SAR` Sharing / `35–435 SAR` Room (`75 PKR/SAR`), `91` dropdown entries | **P1 (Builder)** |
| **Contracted Madinah Hotel Rates** | `/madina-hotels-rates.php` | **`13` rows (`13` unique IDs)** | `15–50 SAR` Sharing / `75–592 SAR` Room (`75 PKR/SAR`), `80` dropdown entries | **P1 (Builder)** |
| **Ground Transport Tariffs** | `/transport-rates.php` + `trate.php` | **`6` routes (`3` vehicles)** | `200–920 SAR` sell (`trate.php` leaks buy: Staria `300->340`, Economy Bus `360->380`) | **P2 (Builder)** |
| **Visa Rates (Calculator)** | `/umrah_calculator.php` | **`3` visa tiers** | `585–850 SAR` sell (`520–680 SAR` buy) + `550 SAR` (`41,250 PKR`) bundled package visa | **P2 (Builder)** |
| **Standalone Hotel / Visa Deals** | `/hotel-details.php`, `/all-visas.php` | **`0` rows** | Empty legacy `Fly Etimad` / `Agent1` stubs | Skip |

---

## 2. 100% Multan (`MUX`) Hub Breakdown — Airlines, Sectors & Seats

Every single one of KPT's **`66`** Umrah flight cards departs **Multan International Airport (`MUX`)** between **`2027-01-02`** and **`2027-02-27`**, with **zero** Lahore (`LHE`), Islamabad (`ISB`), Karachi (`KHI`), or Peshawar (`PEW`) Umrah departures:

| Airline | Supplier Ledger Account | Flight Cards | Hotel Combos (`×9`) | Priced Cells | Omitted Cells | Available Seats | Sector(s) | Flight Numbers | Baggage | Ticket-Only (PKR) | Ticket+Visa (PKR) | Full Pkg Sharing (PKR) |
| :--- | :--- | --: | --: | --: | --: | --: | :--- | :--- | :--- | :--- | :--- | :--- |
| **Airblue (`PA`)** | `1055 R/A AIR BLUE (GROUPS)` | **25** (37.9%) | 225 | 828 | 72 | **487** (47.7%) | `MUX-JED-MUX` (25) | `PA-870`/`872` & `PA-871`/`873` | `20 KG` | `162,000–164,000` | `233,250–234,000` | `253,500–328,350` |
| **Saudia (`SV`)** | `1081 SAUDI AIRLINE` | **23** (34.8%) | 207 | 828 | 0 | **284** (27.8%) | `MUX-JED-MUX` (23) | `SV801` / `SV800` | `23+23+7 KG` (`21`), `23+7 KG` out (`2`) | `182,000–190,000` | `253,250–261,500` | `275,750–507,500` |
| **PIA (`PK`)** | `2461 PIA PSA ADVANCE EMD 2025` | **18** (27.3%) | 162 | 585 | 63 | **251** (24.6%) | `MUX-MED-MUX` (17), **`MUX-MED-MED` (1 typo)** | `PK715` / `PK716` | `30+7 KG` | `175,000` (flat) | `243,250–246,080` | `266,425–360,384` |
| **TOTAL** | **3 Direct Airline Accounts** | **66** | **594** | **2,241** | **135** | **1,022** | `48` `MUX-JED` + `18` `MUX-MED` | **8 flight numbers** | `20–53 KG` | **`162,000–190,000`** | **`233,250–261,500`** | **`253,500–507,500`** |

> **Unique Competitive Asset**: KPT's **`18` direct PIA `MUX-MED-MUX` blocks (`251` seats)** fly Multan pilgrims directly into **Madinah (`MED`)** with `30+7 KG` baggage — eliminating the 5-hour Jeddah-to-Madinah bus transfer on arrival. Note that `1` card (`package_id=953`, `2027-02-01`, `28d`, `20` seats) contains an upstream typo labeling the return leg `MED -> MED` (`MUX-MED-MED`, `KPT-BUG-03`).

---

## 3. Duration Distribution & 3-Leg Stay Splits (`MAK-MAD-MAK` vs `MAD-MAK-MAD`)

KPT specializes exclusively in **long-stay (`20–28` day) Umrah packages** (zero `7d`, `10d`, `14d`, or `15d` packages):

| Duration | Flight Cards | Share | Total Seats | Carrier Mix | Standard 3-Leg Night Split (Verified via `confirm-package-old.php`) | Card UI `stayLegs` Display (First 2 Legs Only) |
| :---: | --: | --: | --: | :--- | :--- | :--- |
| **20 Days** | **16** | 24.2% | 184 | `16` Saudia (`MUX-JED`) | **`6n Makkah -> 8n Madinah -> 6n Makkah`** (`12n MAK + 8n MAD = 20n`) | Shows Leg 1 (`6n MAK`) + Leg 2 (`8n MAD`); `makkahSummary` states `12 Nights in Makkah` |
| **21 Days** | **23** | 34.8% | 441 | `12` Airblue (`JED`), `10` PIA (`MED`), `1` Saudia (`JED`) | **`JED`**: `6n MAK -> 8n MAD -> 7n MAK` (`13n/8n` or `12n/8n`)<br>**`MED`**: **`4n Madinah -> 13n Makkah -> 4n Madinah`** (`8n MAD + 13n MAK = 21n`) | `JED`: `6n MAK + 8n MAD`; `MED`: `4n MAD + 13n MAK` |
| **27 Days** | **6** | 9.1% | 79 | `5` Saudia (`JED`), `1` Airblue (`JED`) | **`SV`**: `10n MAK -> 8n MAD -> 9n MAK`<br>**`PA`**: `9n MAK -> 8n MAD -> 10n MAK` | `SV`: `10n MAK + 8n MAD`; `PA`: `9n MAK + 8n MAD` |
| **28 Days** | **21** | 31.8% | 318 | `12` Airblue (`JED`), `8` PIA (`MED`), `1` Saudia (`JED`) | **`JED`**: `9–10n MAK -> 8n MAD -> 10–11n MAK`<br>**`MED`**: **`4n Madinah -> 20n Makkah -> 4n Madinah`** (`8n MAD + 20n MAK = 28n`, verified on `pkg 916`) | `JED`: `9n/10n MAK + 8n MAD`; `MED`: `4n MAD + 20n MAK` |
| **Total** | **66** | **100%** | **1,022** | **25 PA · 23 SV · 18 PK** | **`48` `MAK-MAD-MAK` + `18` `MAD-MAK-MAD`** | `4` stay-leg data-entry anomalies flagged in `10-exhaustive-catalog-census-and-edge-cases.md` |

### Exact 9-Combo Hotel Ladder per Flight Card (`66 × 9 = 594` Combos)
Every flight card pairs with exactly **`9`** standardized Makkah + Madinah hotel combos built from **5 Makkah hotel tiers** (`Qasar e Saad (Shuttle)` `1500m`/`1200m`, `Jawharah Diyar Matar` `1200m`, `Jadat Al Khalil` `1100m`, `Tara Al Jawahara / Multaqa Al Ibadat`, `Land Premium`) crossed with **2 Madinah hotel tiers** (`Rehab Al Madaen / Alia Daoudia` `1000m` and `Elaf Quba` `500m`, with `Qasar e Saad` paired only with `Rehab Al Madaen`):
- **`MUX-JED` cards (`48` cards)**: Labeled `Package 1` through `Package 9` (`48 × 9 = 432` combos).
- **`MUX-MED` cards (`18` PIA cards)**: First 5 combos labeled `Package 10` through `Package 14` (`90` combos); last 4 combos (`Tara Al Jawahara` & `Land Premium` × `Rehab Al Madaen` / `Elaf Quba`) have **blank badge strings** (`18 × 4 = 72` unlabeled combos).

---

## 4. Standalone Group Tickets Census (`AG-915` Corruption Forensics)

- **`/all-departure.php`** (`1` live row) and **`/all-departure-b2c.php`** (same `1` row):
  - **Display ID**: `AG-915` (`fixid=915`, `agent_id=4`, `pnr_1=<REDACTED_PNR>`).
  - **Route & Date**: `LHE-SHJ` (One-Way), `Sun 28 Feb 2027`.
  - **Seats**: `6` available out of `10` total (`data-ava_seats="6"`, `data-tot_seats="10"`).
  - **Prices**: B2B Sell Adult **`PKR 80,000`**, Child **`PKR 80,000`**, Infant **`PKR 40,000`** (`data-price="80000"`, `data-pchild="80000"`, `data-pinfant="40000"`). Wholesale buy leaked in `.booknow` attributes: Adult **`70,000`**, Child **`70,000`**, Infant **`30,000`** (`+10,000 PKR` margin).
  - **Fatal Data Corruption (`KPT-BUG-02` — MUST QUARANTINE)**:
    1. Flight number is **`PF746`** (AirSial IATA `PF`), yet `data-airline`, heading, and airline logo all assert **`AIR ARABIA`** (`G9`).
    2. Desktop card & `ajax_view_detail.php` list times **`13:54 – 16:54`**, while the mobile DOM card on the same page lists **`1300 – 1600`**.
    3. Baggage renders literally as **`-KG Baggage`** (null/empty).
- **`/all-departure-umrah.php`** and **`/all-departure-umrah-b2c.php`**: **`0`** rows.

---

## 5. Live SAR Hotel Tariffs & Ground Transport Inventory Summary

*(Verbatim row-by-row catalogs are published in [09-master-reference-catalogs.md](./09-master-reference-catalogs.md).)*

- **Makkah Live SAR Rates (`/makkah-hotels-rates.php`)**: **`24`** active rate rows across **`23`** unique hotel IDs (out of `91` dropdown entries; `NAJMA KHALEEJ` has `2` split rows). Distances span `300m` (`OLYAN AL HARAM`, `435 SAR` Double–Quad) to `1,300m` (`qasar e saad(anas)`, `13 SAR` Sharing / `48 SAR` Room; `kiswa tower`, `90 SAR` Room), plus `1` typo (`HADAYA TOWER` `"8.00 Meters"`). Sharing beds range `7–60 SAR/night` (`525–4,500 PKR/night` at `df_roe=75`); whole rooms range `35–435 SAR/night` (`2,625–32,625 PKR/night`).
- **Madinah Live SAR Rates (`/madina-hotels-rates.php`)**: **`13`** active rate rows across **`13`** unique hotel IDs (out of `80` dropdown entries). Distances span `400m` (`SAFWAT UL MADINAH`, `592 SAR` Double–Quad) to `900m` (`ALIA DAOUDIA HOTEL2`, `15 SAR` Sharing / `75 SAR` Room). Sharing beds range `15–50 SAR/night`; whole rooms range `75–592 SAR/night`.
- **Ground Transport (`/transport-rates.php` + `trate.php`)**: **`6`** live SAR routes across `3` active vehicles (`ECONOMY BY BUSS` `380`/`920 SAR`, `Car` `290`/`200 SAR`, `Staria` `340`/`260 SAR`); `2` vehicles (`SHARING BUS`, `NUKABA FINE JED MAK`) have `0` active routes.

---

## 6. Explicit vs Hidden Inclusions Matrix

| Component | Full Hotel Package (`/package2/confirm-package-old.php`) | Ticket + Visa + Transport (`/quick-package/confirm-package-old.php`) | Ticket-Only (`/package2/confirm-ticket-only.php`) | Standalone Group (`/all-departure.php`) | Evidence Source |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Return / OW Air Ticket** | **Yes** (Direct `MUX-JED` or `MUX-MED`) | **Yes** | **Yes** | **Yes** (OW `LHE-SHJ`) | `flight_no[]`, `sector_from[]`, `sector_to[]` |
| **Checked + Cabin Baggage** | **Yes**: SV `23+23+7 KG` (`21` cards) / `23+7 KG` out (`2` cards); PK `30+7 KG`; PA `20 KG` | Same as Full Package | Same as Full Package | **Corrupted** (`-KG Baggage`) | `baggage[]` hidden inputs & card legs |
| **In-Flight Meal** | **Yes** (`meal[] = "Yes"` across SV, PK, PA) | **Yes** | **Yes** | Unspecified | `meal[]` hidden inputs |
| **Saudi Umrah Visa** | **Yes** (Bundled `550 SAR` = `41,250 PKR` sell; `530 SAR` = `39,750 PKR` buy; Infant `480 SAR` = `36,000 PKR`) | **Yes** (`41,250 PKR` sell; Infant `36,000 PKR`) | **No** (Hidden visa fields remain in DOM but excluded from `price`) | **No** | `visa_sell_pkr`, `visa_buy_pkr`, `inf_selling_pkr` |
| **KSA Ground Transport (Bus)** | **Yes — Hidden inside Visa!** `visa_type="transport"`, `visa_route="JED-MAK-MED-MAK-JED"` (or `"MED-MAK-MED"` on PIA); separate `transport_sell_pkr[] = 0` | **Yes — Hidden inside Visa!** (`visa_type="transport"`) | **No** | **No** | `visa_type`, `visa_route`, `transport_sell_pkr[]` |
| **Makkah & Madinah Hotels** | **Yes** (3-leg `MAK-MAD-MAK` or `MAD-MAK-MAD`; room tier `shared`/`quad`/`triple`/`double`) | **No** (`selling_price[] = ""`) | **No** | **No** | `hotel_name[]`, `hotel_nights[]`, `room_name[]` |
| **Hotel Meals (Breakfast/HB/FB)** | **No (Room Only / RO)** — zero meal board included in hotel stays | **No** | **No** | **No** | Package cards & confirm pages |
| **Guided Ziyarat Tours** | **No** (Not included in `visa_route` or `transport_type[]`; `kpttravels.com` marketing mentions optional Ziyarah only) | **No** | **No** | **No** | `confirm-package-old.php` hidden inputs |
| **Haram Shuttle (Budget Hotels)** | **Yes (Property-dependent)** — explicitly marked on `Qasar e Saad (Shuttle)` (`1200–1500m`) | **No** | **No** | **No** | `hotel_name[]` |
| **Infant Pricing (`< 2 yrs`)** | **Yes — `PKR 66,000` flat** (`36,000` visa + `30,000` ticket — cheapest across all 7 audited vendors!) | **Yes — `PKR 66,000` flat** | **Yes — `PKR 30,000` flat** | `PKR 40,000` (AG-915) | `infant_price`, `inf_selling_pkr`, `s_infant_pkr` |
| **Child Discount (`2–12 yrs`)** | **No** (Full Package JS `jsHasChild = false`; same bed/package price as adult unless Ticket-Only) | **No** (`jsHasChild = false`) | **Yes** (`-PKR 15,000` on PK/PA; `-PKR 20,000` on SV: `162k`, `160k`, `149k`) | **No** (`80,000` same as adult) | `detail-hidden-economics.json` (`child_price`, `jsHasChild`) |
| **Agent Commission Deduction** | **`PKR 0` (Net B2B Rate)** — no `-10k` commission subtraction | **`PKR 0` (Net B2B)** | **`PKR 0` (Net B2B)** | **`PKR 0` (Net B2B)** | `final_price === price` |
