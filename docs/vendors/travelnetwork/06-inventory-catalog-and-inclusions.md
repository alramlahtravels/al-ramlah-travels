# 06 — Complete Live Inventory Census & Inclusions Matrix (`travelnetwork.pk`)

> **Capture Timestamp**: `2026-12-24T10:35Z–10:49Z` UTC (`15:35–15:49` PKT) · **Data Sources**: `captures/api/groups-{all,umrah,ksa,uae,oman,uk,umrah-package}.json`, `captures/api/get-airlines.json`, `captures/api/carrier-options-umrah.json`, `captures/details/*.json`, `meta/inventory-parsed.json`, and `bundles/app.js` pricing decompilation (`mod 4150`, `mod 6389`, `mod 1837`).
> **Headline Totals**: **Group Tickets (`type=0`)** = **`233` live flights** (`3,065` available ticket seats / `4,554` allocated) across **`10` active carriers**, **`22` API sectors** (`23` exact case/punctuation strings), and **`139` airline route-buckets** (`134` in `groups-all.json`, `32` non-empty) · **Complete Umrah Packages (`type=UMRAH_PACKAGE`)** = **`69` departure groups** (`52` shared with `type=0` + **`17` package-exclusive**; `1,114` available package seats) yielding **`443` package variants** across **`4` carriers** (`SV 28`, `PK 28`, `FZ 9`, `XY 4`), **`4` sectors**, **`8` Makkah hotels**, and **`7` Madinah hotels** (`21` hotel pairs). **Union of unique `group.id`s = `250`** (`233 + 17`).

---

## 1. Group Tickets Live Inventory Census (`233` Live Flights)

### 1.1 Category Breakdown & Gross vs True Net Pricing (`type=0` vs Category Tabs)

| Category (`groups.type`) | API Tab Endpoint | Flights | Share | Avail Seats | Gross Min–Max (Med) PKR | Owner Comm (PKR) | True Net Min–Max (Med) PKR | Trip & Leg Structure |
| :--- | :--- | ---: | ---: | ---: | :--- | ---: | :--- | :--- |
| `UMRAH` | `?type=UMRAH` | **131** | 56.2% | 2,762 | 160,000–190,000 (**184,000**) | `-3,000` | 157,000–187,000 (**181,000**) | `123` 2-leg RT (`JED`) + `8` 4-leg RT (`FZ` via `DXB` to `MED`!) |
| `KSA` | `?type=KSA` | **67** | 28.8% | 174 | 80,000–124,000 (**98,000**) | `-2,000` | 78,000–122,000 (**96,000**) | `57` 1-leg Direct OW + `10` 2-leg 1-stop OW (`7` `OV` via `MCT`, `3` `G9` via `SHJ`) |
| `ksa` *(lowercase typo!)* | `?type=KSA` *(CI match)* | **1** | 0.4% | 4 | 98,000–98,000 (**98,000**) | `-2,000` | 96,000–96,000 (**96,000**) | `1` 1-leg Direct OW (`group 12133`, `F3 658` `PESHAWAR-RIYADH`) |
| `UAE` | `?type=UAE` | **34** | 14.6% | 125 | 57,000–78,000 (**75,000**) | `-2,000` | 55,000–76,000 (**73,000**) | `34` 1-leg Direct OW (`100%` `PK` to `DXB`/`SHJ`) |
| `OMAN` | `?type=OMAN` | **0** | 0.0% | 0 | — | — | — | Inactive (`134` empty buckets, `52,807 B`) |
| `UK` | `?type=UK` | **0** | 0.0% | 0 | — | — | — | Inactive (`134` empty buckets, `52,807 B`) |
| **Total (`type=0`)** | `?type=0` | **233** | **100.0%** | **3,065** | **57,000–190,000 (175,000)** | **-2k / -3k** | **55,000–187,000 (172,000)** | **`92` 1-leg OW · `10` 2-leg OW · `123` 2-leg RT · `8` 4-leg RT** |

- **Departure Horizon**: `2026-12-27` through `2027-01-31` (`36`-day peak winter Umrah & Gulf corridor window).
- **Exact Rounding**: `233 / 233` (`100%`) gross portal prices are exact multiples of **`PKR 1,000`**.
- **Seat Pool Totals Across `233` Rows**: `no_of_pax = 4,554`, `available_no_of_pax = 3,065` (`67.3%` unsold), `package_no_of_pax = 863` (across `58` rows), `available_package_no_of_pax = 762` (across `52` rows), `total_pax = 5,417`.

### 1.2 Operating Carrier Distribution (`10` Active Carriers Across `139` Airline Route-Buckets)

| Carrier (`short_name`) | `carrier_id` | Total Buckets (`get-airlines`) | Active GT Buckets | Live GT Flights | Share | Avail GT Seats | Gross Min–Max (Med) PKR | True Net Min–Max (Med) PKR | Active Categories |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | :--- | :--- | :--- |
| `SV` (Saudi Airline) | `4` | 16 | 6 | **86** | 36.9% | 1,491 | 90,000–190,000 (185,000) | 88,000–187,000 (182,000) | `UMRAH`, `KSA` |
| `PK` (PIA) | `1` | 14 | 8 | **73** | 31.3% | 1,301 | 57,000–180,000 (175,000) | 55,000–177,000 (172,000) | `UMRAH`, `UAE` |
| `PF` (AirSial) | `3`, `null` | 15 | 3 | **13** | 5.6% | 36 | 85,000–102,000 (98,000) | 83,000–100,000 (96,000) | `KSA` |
| `F3` (flyadeal) | `9` | 8 | 3 | **13** | 5.6% | 35 | 95,000–102,000 (102,000) | 93,000–100,000 (100,000) | `KSA`, `ksa` |
| `RX` (Riyadh Air) | `null` (`11` idle) | 4 | 2 | **13** | 5.6% | 25 | 98,000–105,000 (98,000) | 96,000–103,000 (96,000) | `KSA` |
| `XY` (Flynas) | `8` | 6 | 3 | **11** | 4.7% | 47 | 85,000–175,000 (95,000) | 83,000–172,000 (93,000) | `KSA`, `UMRAH` |
| `FZ` (Flydubai) | `7` | 9 | 1 | **8** | 3.4% | 86 | 160,000–160,000 (160,000) | 157,000–157,000 (157,000) | `UMRAH` (4-leg `MED`) |
| `OV` (SalamAir) | `10` | 10 | 2 | **7** | 3.0% | 20 | 105,000–115,000 (110,000) | 103,000–113,000 (108,000) | `KSA` (1-stop `MCT`) |
| `9P` (Fly Jinnah) | `5` | 12 | 3 | **6** | 2.6% | 15 | 80,000–174,000 (85,000) | 78,000–171,000 (83,000) | `KSA`, `UMRAH` |
| `G9` (Air Arabia) | `6` | 13 | 1 | **3** | 1.3% | 9 | 95,000–95,000 (95,000) | 93,000–93,000 (93,000) | `KSA` (1-stop `SHJ`) |
| *9 Inactive Codes (`ER`, `PA`, `9P-G9`, `J9`, `QR`, `TK`, `3L`, `EK`, `GF`)* | `2` / `null` | 32 | 0 | **0** | 0.0% | 0 | — | — | `0` live flights |
| **Total (`19` Codes / `10` Active)** | — | **139** | **32** | **233** | **100.0%** | **3,065** | **57,000–190,000 (175,000)** | **55,000–187,000 (172,000)** | — |

### 1.3 Baggage, Meal & Tiered `price_details` Slab Structure (Group Tickets)

- **In-Flight Meal Flag**: **`Yes` = `191` (`82.0%`)** · **`No` = `42` (`18.0%`)** (`0` nulls).
- **Baggage Allowance Patterns (Always `null` on `group.baggage`; Stored Strictly Per Leg on `details[].baggage`)**:

| Per-Leg Baggage Signature | Flights | Share | Typical Carrier / Corridor |
| :--- | ---: | ---: | :--- |
| `23+23+7 / 23+23+7` | 73 | 31.3% | Saudia (`SV`) Round-trip Umrah (2×23kg checked + 7kg cabin both ways) |
| `20+7` | 62 | 26.6% | One-way PIA (`PK` UAE), AirSial (`PF`), Flynas (`XY`), Fly Jinnah (`9P`) |
| `30+7 / 30+7` | 39 | 16.7% | PIA (`PK`) Round-trip Umrah (`LHE`/`ISB-JED`) |
| `25+7` | 13 | 5.6% | flyadeal (`F3`) One-way KSA (`LHE`/`SKT`/`PEW-RUH`) |
| `40+7` | 13 | 5.6% | Riyadh Air (`RX`) One-way KSA (`ISB`/`LHE-RUH`) |
| `23+7 / 23+23+7` | 9 | 3.9% | Saudia (`SV`) Round-trip Umrah (1pc outbound, 2pc return incl. Zamzam) |
| `30+7 / 30+7 / 30+7 / 30+7` | 8 | 3.4% | Flydubai (`FZ`) 4-leg Umrah (`LYP-DXB-MED-DXB-LYP`) |
| `20+5 / 20+5` | 7 | 3.0% | SalamAir (`OV`) 1-stop KSA (`LHE`/`PEW-MCT-JED`) |
| `23+7` | 4 | 1.7% | Saudia (`SV`) One-way KSA (`LHE-RUH`, `LHE-DMM`, `ISB-JED`) |
| `20+7 / 20+7` | 3 | 1.3% | Air Arabia (`G9`) 1-stop KSA (`LYP-SHJ-DMM`) |
| `20+7 / 30+7` | 2 | 0.9% | Flynas (`XY`) & Fly Jinnah (`9P`) Round-trip Umrah |

- **Tiered Seat-Slab Pricing (`price_details[1..3]`)**: Verified on `details/{ticket-12443,umrah-ticket-12634,ksa-typo-12133}.json` — each group carries `3` `group_price_details` rows (`sr_no: 1..3`). Example `group 12443`: Slab 1 (`id 26780`) = `8` seats at `65,000 PKR` (`6` sold → `2` left), Slab 2 (`id 26781`) = `2` seats at `68,000 PKR` (`0` sold), Slab 3 (`id 26782`) = `0` seats. Once the final `2` Slab 1 seats sell, `group.price` and `group_price_detail_id` automatically roll over to Slab 2 (`68,000 PKR`).
- **Wholesale `purchase_price` Leak (`74 / 233` Rows)**: `63` `KSA`, `1` `ksa`, `10` `UMRAH`, `0` `UAE` rows expose Travel Network's exact cost basis (`75,000`–`167,705 PKR`), revealing gross margins from **`-11,875 PKR`** (distressed Dammam/Riyadh inventory dump across `10` negative-margin flights!) up to **`+27,000 PKR`** (`RX` Riyadh Air `LHE-RUH`), median **`+6,000 PKR`** gross (`+4,000 PKR` after deducting `2k/3k` agent commission).

---

## 2. Complete Umrah Packages Live Census (`69` Departure Groups / `443` Variants)

### 2.1 Carrier, Sector & Pool Overlap Breakdown (`69` Groups: `52` Shared + `17` Exclusive)

- **Departure Horizon**: `2027-01-01` through `2027-01-31` (`31`-day January 2027 schedule; `4`–`8` hotel variants per group, median `7`, total `443`).
- **Package Seat Quota**: **`1,114` available package seats** (`min = 2`, `p25 = 10`, `median = 18`, `p75 = 20`, `max = 45`, `mean = 16` seats/group; **`0` sold-out groups**).
- **Pool Isolation**: **`52` departure groups** appear in both `type=0` and `type=UMRAH_PACKAGE` (with `type0.price !== up.ticket_price` on all `52/52`!), while **`17` departure groups** (`111` package variants, `352` package seats) are **Umrah-Package-Exclusive** (`no_of_pax = 0`, `available_no_of_pax = 0`): `9` `PK` (`LYP-JED`), `4` `SV` (`LHE-JED`), `3` `XY` (`LYP-JED`), `1` `FZ` (`LYP-DXB-MED`).

| Carrier (`carrier_id`) | Departure Groups | Shared / Exclusive | Package Variants | Share | Avail Pkg Seats | Sectors Served |
| :--- | ---: | :---: | ---: | ---: | ---: | :--- |
| `SV` — Saudi Airline (`4`) | **28** | 24 / 4 | **177** | 40.0% | 343 | `LAHORE-JEDDAH-LAHORE` (`23`), `ISLAMABAD-JEDDAH-ISLAMABAD` (`5`) |
| `PK` — PIA (`1`) | **28** | 19 / 9 | **191** | 43.1% | 522 | `LAHORE-JEDDAH-LAHORE` (`19`), `FAISALABAD-JEDDAH-FAISALABAD` (`9`) |
| `FZ` — Flydubai (`7`) | **9** | 8 / 1 | **47** | 10.6% | 133 | `FAISALABAD-DUBAI-MADINAH-DUBAI-FAISALABAD` (`9` — **Madinah entry!**) |
| `XY` — Flynas (`8`) | **4** | 1 / 3 | **28** | 6.3% | 116 | `FAISALABAD-JEDDAH-FAISALABAD` (`4`) |
| **Total (`4` Carriers)** | **69** | **52 / 17** | **443** | **100.0%** | **1,114** | **`LHE-JED` (`42`), `LYP-JED` (`13`), `LYP-DXB-MED` (`9`), `ISB-JED` (`5`)** |

### 2.2 Night Splits, Stay Routing & Pricing Formula Parameters (`443` Variants)

- **Pricing Constants Verified Across `443 / 443` Rows**:
  - `rate_of_exchange = 76` PKR/SAR (`443/443`, `100%`)
  - `visa_rate = 550` SAR (`443/443`, `100%`; `visa_detail_id = 2` on `441`, `8` on `2`)
  - `commission = 30,000` PKR (`443/443`, `100%` — **embedded inside gross `pricing_details`!**)
  - `profit = 0` PKR on `442/443` rows (`profit = 2,000` PKR on `1` row inside `group 12548` `FZ` `2027-01-03`)
  - `ziarat = false`, `ziarat_rate = 0`, `transport_type = "sharing"`, `transport_fare = 0` (`443/443`, `100%`)
- **Night Splits (`8` Patterns)**: `12M+8Md` (`181` rows, `40.9%`), `13M+8Md` (`82`, `18.5%`), `12M+9Md` (`59`, `13.3%`), `11M+8Md` (`57`, `12.9%`), `10M+10Md` (`47`, `10.6%` — 100% FlyDubai `MED` entry), `7M+8Md` (`9`, `2.0%`), `6M+8Md` (`4`, `0.9%`), `7M+7Md` (`4`, `0.9%`).
- **Stay Sandwich Patterns (`accommodation_segments`)**:
  - `makkah -> madina -> makkah`: **`396` rows (`89.4%`)** (`JED` arrivals: `SV`, `PK`, `XY`).
  - `madina -> makkah -> madina`: **`47` rows (`10.6%`)** (`MED` arrivals: `FZ` Flydubai via Dubai).
  - Every variant (`443/443`) specifies exactly **`2` `intercity_transfers`**.
  - **Red-Eye Early Check-In (`146 / 443` rows = `33.0%`)**: `accommodation_start_date` is **1 calendar day earlier than `group.dept_date`** (e.g. `2026-12-31` hotel check-in for `2027-01-01 01:35 AM` `SV 739` arrival at `05:15 AM`) to guarantee immediate room occupancy upon dawn landing.

### 2.3 Gross vs True Net Room-Tier, Child & Infant Pricing (`443` Variants)

| Pricing Tier | N | Gross Min–Max (Med) PKR | True Net (`-30k` Comm) Min–Max (Med) PKR | Notes |
| :--- | ---: | :--- | :--- | :--- |
| **Sharing (Adult / Child w/ Bed)** | 443 | 263,280–369,168 (**304,816**) | 233,280–339,168 (**274,816**) | UI rounds to nearest `100 PKR`; `child === adult` on `443/443` |
| **Quad (Adult / Child w/ Bed)** | 443 | 270,880–378,896 (**314,616**) | 240,880–348,896 (**284,616**) | All non-zero; `0` missing cells |
| **Triple (Adult / Child w/ Bed)** | 443 | 280,116–420,748 (**335,576**) | 250,116–390,748 (**305,576**) | — |
| **Double (Adult / Child w/ Bed)** | 443 | 298,964–506,328 (**379,656**) | 268,964–476,328 (**349,656**) | — |
| **Child Without Bed (Clean `435`)** | 435 | 200,000–230,000 (**220,000**) | Flat tariff (no `30k` embedded proof) | `230k` (`146`), `205k` (`109`), `210k` (`62`), `220k` (`47`), `200k` (`40`), `225k` (`31`) |
| **Child Without Bed (Anomaly `8`)** | 8 | **2,050,000** (`10×` typo!) | — | All `8/8` variants of `groupId 10919` (`PK 763` `2027-01-05` `LYP-JED`) |
| **Infant Total (`tkt + pkg`)** | 443 | 70,000–90,000 (**70,000**) | Flat tariff | `30k+40k=70k` (`368`), `45k+45k=90k` (`37`), `35k+40k=75k` (`28`), `45k+40k=85k` (`10`) |

### 2.4 Live Umrah Hotels Summary (`8` Makkah + `7` Madinah — 100% `"OR SIMILER"` Wording)

- **Makkah (`8` hotels, `443` rows)**: `MATHER AL JIWAR` (`550 meter`, `72` rows, med gross `336,360`), `MAYSAN AL FIDDI` (`SHUTTLE`, `66`, `279,500`), `MIRA SHAEB` (`450 METER`, `65`, `310,648`), `JADA KHALIL` (`1200 METER`, `65`, `295,160`), `LULU TAWHEED` (`1000 METER`, `65`, `304,872`), `ZAD AL BAIT` (`800 METER`, `45`, `303,960`), `MUKARRAM HIJRA` (`700 METER`, `37`, `315,152`), `FUNDAQ HARIS` (`850 METER`, `28`, `306,438`).
- **Madinah (`7` hotels, `443` rows)**: `SAFEER SAKNI-2` (`700 METER`, `220` rows = `49.7%` of all packages!, med gross `295,752`), `SHAZA ZAFRANI` (`350 METER`, `86`, `328,388`), `DIYAR AL AWS` (`450 METER`, `45`, `310,648`), `MAHAD MADINA-II` (`500 METER`, `38`, `307,608`), `RETAJ AL MADINA` (`SHUTTLE`, `21`, `278,728`), `SHAZA MUNAWRA` (`800 meter`, `17`, `298,520`), `ABRAJ TAIBA SILVER` (`200 METER`, `16`, `358,552`).
- **Implied Combined Hotel SAR Cost (Sharing Tier)**: Reverse-engineered via `((sharing_gross - 30000 - profit - ticket_price) / 76) - 550` yields exact integer SAR totals per person ranging **`316`–`1,550 SAR`** (`p25 = 588`, `median = 715`, `p75 = 912`, `mean = 770 SAR` across full `14`–`21` night stays; full hotel & `21`-pair breakdown in [09-master-reference-catalogs.md](./09-master-reference-catalogs.md)).

---

## 3. Explicit vs Hidden / Unverified Inclusions Matrix

| Component | Group Tickets (`?type=0`) | Complete Umrah Packages (`?type=UMRAH_PACKAGE`) |
| :--- | :--- | :--- |
| **Airfare (Exact Legs & Times)** | **Explicitly Included** (`1`, `2`, or `4` flight legs with exact times & flight numbers) | **Explicitly Included** (`2`-leg `JED` on `60` groups; `4`-leg `DXB-MED` on `9` `FZ` groups) |
| **Checked & Cabin Baggage** | **Explicitly Included** (Per-leg `details[].baggage`: `20+7`..`40+7` / `23+23+7`) | **Explicitly Included** (Per-leg `details[].baggage`) |
| **In-Flight Meal** | **Explicitly Flagged** (`Yes`: `191` / `No`: `42`) | **Explicitly Flagged** (`group.meal`: `Yes` / `No`) |
| **Umrah e-Visa & Insurance** | **NOT Included** | **Explicitly Included** (`visa_rate: 550 SAR`, `visa_detail_id: 2` or `8` on `443/443` rows) |
| **Makkah & Madinah Hotels** | **NOT Included** | **Explicitly Included — With `"OR SIMILER"` Caveat** (`15/15` hotel names append `"OR SIMILER"` [misspelled]; exact stay date intervals & distance/shuttle provided; `146/443` include early dawn check-in night) |
| **Ground Transport (KSA)** | **NOT Included** | **Explicitly Included (`"sharing"` Bus)** (`transport_type: "sharing"`, `transport_fare: 0`, `2` explicit `intercity_transfers` dates on `443/443` rows; private car upgrade not exposed) |
| **Makkah / Madinah Ziyarat** | **NOT Included** | **Explicitly EXCLUDED** (`ziarat: false`, `ziarat_rate: 0` on `443/443` live packages; UI renders *"Ziarat: Not included"*) |
| **Hotel Meals (Breakfast/HB/FB)** | **NOT Included** | **Hidden / Unspecified** (No meal-plan column in `umrah_packages` or `hotels`; Room-Only assumed) |
| **Zamzam 5L Allowance** | **Hidden / Carrier-Dependent** (`SV` `23+23+7` implies Zamzam; not stated explicitly) | **Hidden / Carrier-Dependent** |
| **Child & Infant Pricing** | **Hidden / Adult Fare Only** (Ticket API returns single `price` integer; no child/infant columns) | **Explicitly Priced** (`child === adult` with bed; `child_without_bed_rate` `200k–230k` [watch `10919` typo]; `infant = infant_ticket_fare + infant_package_fare` `70k–90k`) |
| **Live Seat Availability** | **Explicitly Exposed** (`available_no_of_pax` on list + tiered `price_details` on detail) | **Explicitly Exposed** (`available_package_no_of_pax` / `available_seats` on list; `1,114` seats total) |
| **B2B Agency Commission** | **Hidden in API / Owner-Verified Offline** (`-3,000 PKR` Umrah / `-2,000 PKR` KSA & UAE) | **Explicitly Exposed in API & Banner** (`commission: 30000` on `443/443` rows + login banner `"DISCOUNT PKR 30,000"`) |
| **Seat Hold Expiry Rules** | **Hidden on List / Exposed in `app.js` & Confirm Modal** (`45m` / `180m` / `360m` slabs by departure hours) | **Same Auto-Cancel Slabs** (`auto_cancel_after` returned on `POST /admin/booking/store`) |
