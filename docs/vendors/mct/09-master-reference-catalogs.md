# 09 — Verbatim Master Reference Catalogs (`mcttravels.com`)

> **Purpose**: Single-source verbatim reference extraction of every master catalog from live read-only forensic capture (`2026-12-28 UTC`): all **`4` GMS upstream providers**, all **`19` master airlines** (incl. hotlinked cross-vendor logos & `doi_required`), all **`7` UI ticket categories**, all **`22` Group Ticket sectors** & **`7` Umrah Package sectors**, all **`5` Makkah + `4` Madinah hotels** & all **`15` active Umrah hotel pairings** (exact Sharing/Quad/Triple/Double/CWB/Infant PKR tables), **`8` corporate bank accounts** (strictly redacted), official agency contacts & WebMCP metadata, Spatie RBAC roles/permissions, status enums, and baggage/hold catalogs. Zero passwords, session cookies, CSRF/Bearer tokens, third-party PII, live PNRs, or real bank account numbers appear anywhere in this file.

---

## 1. Upstream GMS Federation Providers (`gms_id 1..4`) & Direct Inventory

| `gms_id` | Proven Upstream Entity | Vertical | Live Rows | Share | Markup / Pricing Basis | Seat Pool Behavior | Provenance Confidence |
| :---: | :--- | :--- | ---: | ---: | :--- | :--- | :--- |
| **`null`** | **MCT Travel & Tours (Direct)** | Group Tickets (`UMRAH`) | **20** | `9.1%` (tix) | `-5,000` to `+9,000 PKR` (`11` distress `< 0`, `1` typo `25`) | Real (`4–40` seats; `365` avail / `515` cap); `1h–2h` auto-cancel | **100% Direct** (`MUX-JED-MUX`: `5` `PA` + `15` `SV`) |
| **`1`** | **SkyPass Travel & Tours (`skypass.pk`)** | Group Tickets | **116** | `52.7%` (tix) | Flat **`+1,000 PKR`** (`116/116`) | `1–44` seats (`1,215` avail / `1,412` cap); `0h` cancel; `seats_policy=0` | **PROVEN** (`88/116` exact date+flt+HH:MM vs Dec-22 SkyPass; `62` SAER SkyPass; `skypass.pk` logo hotlinks) |
| **`2`** | **Travel Network (`travelnetwork.pk`)** | Group Tickets | **74** | `33.6%` (tix) | Flat **`+1,000 PKR`** (`74/74`) | **Capped `1` seat/row** (`74/74`); `0h` cancel; `seats_policy=1` | **100% PROVEN** (`53/74` exact `gms_group_id === TN id` & PNR; `49` SAER TN; `PEW-DUBAI.` typo; `travelnetwork.pk` logo) |
| **`3`** | **Al Haider Travels (`alhaidertravel.pk`)** | Group Tickets | **10** | `4.5%` (tix) | Flat **`+1,000 PKR`** (`10/10`) | **Capped `1` seat/row** (`10/10`); `0h` cancel; `seats_policy=1` | **100% PROVEN** (`9/10` exact `gms_group_id` & PNR, `9/9` exact `purchase_price === AlHaider price`; `PF-742` hyphens) |
| **`4`** | **Travel Store International (`supplier: "ecrm"`)** | Umrah Packages | **175 grps / 2,625 pkgs** | `100.0%` (Umrah) | Baked upstream (`commission/roe/profit: null`) | `1–51` seats (`5,668` avail / `6,406` cap via `available_no_of_pax`; `available_package_seats=0`) | **100% PROVEN ARCH TECH TENANT C** (`174/175` [`99.43%`] groups & `2,610/2,625` [`99.43%`] pkgs exact `UUIDv4 === SkyPass Umrah API`; header co-branded `travel-store.png`) |

---

## 2. Master Airlines Catalog (`19` Rows — `GET /admin/booking/groups?type=0`)

| `id` | Verbatim `airline_name` | `short_name` | `doi_required` | `path_type` | Logo Asset / Hotlinked Upstream Origin (`SEC-07`) | Live Tickets | Live Umrah Pkgs (Grps) |
| :---: | :--- | :---: | :---: | :---: | :--- | ---: | ---: |
| `1` | `SAUDI AIR LINES` | `SV` | `false` | `upload` | `airlines/1696999724.jpeg` | 22 *(15 direct)* | **1,140** (`76`) |
| `2` | `Gulf Air` | `GF` | `false` | `upload` | `airlines/1693835518.png` | 0 | 0 |
| `3` | `AirBlue` | `PA` | `false` | `upload` | `airlines/1699440550.png` | 5 *(5 direct)* | 0 |
| `4` | `AIRSIAL` | `PF` | `false` | `upload` | `airlines/1707137090.jpeg` | **50** | 135 (`9`) |
| `5` | `SalamAir` | `OV` | `false` | `upload` | `airlines/1707136540.jpeg` | 4 | 0 |
| `6` | `Serene Air` | `ER` | `false` | `upload` | `airlines/1714797318.png` | 0 | 0 |
| `7` | `Air Arabia` | `G9` | `false` | `upload` | `airlines/1722856431.png` | 0 | 0 |
| `8` | `Fly Dubai` | `FZ` | `false` | `upload` | `airlines/1732613924.png` | 0 | 30 (`2` **`MED`**) |
| `9` | `Qatar Airways` | `QR` | `false` | `upload` | `airlines/1736228126.png` | 0 | 0 |
| `10` | `Fly Jinah` *(typo for Jinnah)* | `9P` | `false` | `upload` | `airlines/1742016096.png` | 43 | **930** (`62`) |
| `11` | `Jazeera Airways` | `J9` | `false` | `logo_url` | **`https://www.skypass.pk/uploads/airline_images/1702383654.png`** | 0 | 0 |
| `12` | `Flynas` | `XY` | **`true`** | `logo_url` | **`https://www.skypass.pk/uploads/airline_images/1702383618.png`** | 25 | 75 (`5`) |
| `13` | `Pakistan International Airlines` | `PK` | `false` | `logo_url` | **`https://www.skypass.pk/uploads/airline_images/1702383856.png`** | 32 | 315 (`21`) |
| `14` | `Kuwait Airways` | `KU` | `false` | `logo_url` | **`https://www.skypass.pk/uploads/airline_images/1702383669.png`** | 0 | 0 |
| `15` | `FLYADEAL` | `F3` | `false` | `upload` | `airlines/1761067815.png` | 19 | 0 |
| `18` | `EMIRATES AIRLINE ISB-LHR` | `EK` | `false` | `logo_url` | **`https://travelnetwork.pk/storage/airlines/1704459555.png`** | 0 | 0 |
| `19` | `40. FLY JINNAH ISB-SHJ-JED` | `9P-G9` | `false` | `upload` | `airlines/1742016096.png` *(Upheld TN bucket copy-paste)* | 0 | 0 |
| `20` | `Riyadh Air` | `RX` | `false` | `upload` | `airlines/1787316514.webp` | 20 | 0 |
| `21` | `Etihad Airways` | `EY` | `false` | `logo_url` | **`https://www.skypass.pk/uploads/airline_images/1702383578.png`** | 0 | 0 |

*(Notice: `6 / 19` airline rows hotlink logos directly from upstream GMS portals — `5` from `skypass.pk` and `1` from `travelnetwork.pk` — independently corroborating MCT's supply chain! Only `XY` Flynas sets `doi_required: true`.)*

---

## 3. Group Ticket Categories (`7`) & Complete Sector Master Catalogs (`22` Ticket + `7` Umrah)

### 3.1 UI Filter Categories (`7` Tabs + `All`)
`All` (`220`) · `KSA ONEWAY` (`111`) · `UMRAH` (`65`) · `UAE ONEWAY` (`29`) · `OMAN ONEWAY` (`11`) · `BAHRAIN ONEWAY` (`4`) · `UK ONEWAY` (`0`) · `QATAR ONEWAY` (`0`).

### 3.2 All `22` Live Group Ticket Sectors (`220` Raw JSON Rows)

| # | Verbatim `sector` | Category | Legs | Rows | Avail Seats | Price Min–Max (Med) PKR | Operating Airlines | Sources (`gms_id`) |
| :-: | :--- | :--- | :---: | ---: | ---: | :--- | :--- | :--- |
| 1 | `ISB-RUH` | `KSA ONEWAY` | 1 | 28 | 52 | 107,000–111,000 (107,000) | `9P`, `F3`, `PF`, `RX`, `XY` | `1`, `2`, `3` |
| 2 | `LHE-RUH` | `KSA ONEWAY` | 1 | 26 | 48 | 109,000–121,000 (111,000) | `F3`, `RX`, `XY` | `1`, `2`, `3` |
| 3 | `LHE-JED-LHE` | `UMRAH` | 2 | 24 | 599 | 173,000–186,000 (179,000) | `9P`, `PF`, `PK` | `1`, `2` |
| 4 | **`MUX-JED-MUX`** | `UMRAH` | 2 | 22 | 410 | 179,000–185,000 (181,500) | `PA`, `SV` | **`direct` (20)**, `1` (1), `2` (1) |
| 5 | `LHE-DMM` | `KSA ONEWAY` | 1 | 22 | 30 | 96,000–107,000 (103,000) | `9P`, `PF`, `XY` | `1`, `2`, `3` |
| 6 | `ISB-DMM` | `KSA ONEWAY` | 1 | 21 | 32 | 89,000–101,000 (97,000) | `9P`, `PF` | `1`, `2`, `3` |
| 7 | `ISB-JED-ISB` | `UMRAH` | 2 | 15 | 379 | 175,000–189,000 (181,000) | `9P`, `PF`, `SV` | `1`, `2` |
| 8 | `ISB-SHJ` | `UAE ONEWAY` | 1 | 10 | 15 | 76,000–83,000 (79,500) | `9P`, `PK` | `1`, `2` |
| 9 | `SKT-RUH` | `KSA ONEWAY` | 1 | 7 | 10 | 105,000–119,000 (111,000) | `F3` | `1`, `2` |
| 10 | **`PEW-DUBAI.`** *(trailing-dot TN typo!)* | `UAE ONEWAY` | 1 | 7 | 7 | 75,000–83,000 (79,000) | `PK` | `2` (TN) |
| 11 | `LHE-DXB` | `UAE ONEWAY` | 1 | 6 | 9 | 76,000–79,000 (79,000) | `PF`, `PK` | `1`, `2` |
| 12 | `LHE-MCT` | `OMAN ONEWAY` | 1 | 5 | 11 | 87,000–89,000 (87,000) | `PF` | `1` |
| 13 | `ISB-BAH` | `BAHRAIN ONEWAY` | 1 | 4 | 14 | 91,000–96,000 (95,500) | `9P` | `1` |
| 14 | `LYP-JED-LYP` | `UMRAH` | 2 | 4 | 4 | 171,000–176,000 (176,000) | `PK`, `XY` | `2` |
| 15 | `LHE-MCT-JED` *(1-stop connecting)* | `KSA ONEWAY` | 2 | 4 | 4 | 109,000–109,000 (109,000) | `OV` | `2`, `3` |
| 16 | `SKT-MCT` | `OMAN ONEWAY` | 1 | 3 | 9 | 83,000–83,000 (83,000) | `PF` | `1` |
| 17 | `ISB-MCT` | `OMAN ONEWAY` | 1 | 3 | 16 | 87,000–87,000 (87,000) | `PF` | `1` |
| 18 | `SKT-DXB` | `UAE ONEWAY` | 1 | 3 | 9 | 83,000–85,000 (85,000) | `PK` | `1`, `2` |
| 19 | `PEW-RUH` | `KSA ONEWAY` | 1 | 2 | 2 | 115,000–115,000 (115,000) | `F3` | `1`, `2` |
| 20 | `PEW-SHJ` | `UAE ONEWAY` | 1 | 2 | 2 | 79,000–79,000 (79,000) | `PK` | `2` |
| 21 | `ISB-DXB` | `UAE ONEWAY` | 1 | 1 | 1 | 85,000–85,000 (85,000) | `PF` | `3` |
| 22 | `ISB-JED` | `KSA ONEWAY` | 1 | 1 | 1 | 131,000–131,000 (131,000) | `SV` | `2` |

### 3.3 All `7` Live Umrah Package Sectors (`175` Groups / `2,625` Packages — `0` `KHI`)

| # | Verbatim `sector` | Arrival | Groups | Packages | Avail Seats | Airlines | Sharing Min–Max (Med) PKR | Quad Min–Max PKR |
| :-: | :--- | :---: | ---: | ---: | ---: | :--- | :--- | :--- |
| 1 | `ISB-JED-ISB` | `JED` | 76 | 1,140 | 2,456 | `9P`, `PF`, `SV` | 262,000–419,500 (311,500) | 268,000–537,000 |
| 2 | `LHE-JED-LHE` | `JED` | 50 | 750 | 1,861 | `9P`, `PF`, `SV` | 262,000–425,000 (305,500) | 268,000–502,000 |
| 3 | `MUX-JED-MUX` | `JED` | 13 | 195 | 583 | `SV` | 273,500–425,000 (322,500) | 281,000–534,500 |
| 4 | `SKT-JED-SKT` | `JED` | 13 | 195 | 302 | `PK`, `XY` | 264,500–344,500 (296,500) | 272,000–426,000 |
| 5 | `PEW-JED-PEW` | `JED` | 12 | 180 | 279 | `PK`, `SV` | 271,500–486,500 (312,250) | 279,000–592,500 |
| 6 | `LYP-JED-LYP` | `JED` | 9 | 135 | 148 | `PK`, `XY` | 271,500–357,500 (307,000) | 279,000–439,000 |
| 7 | **`LYP-DXB-MED-DXB-LYP`** *(1-stop)* | **`MED`** | **2** | **30** | **39** | **`FZ`** | **249,000–329,000 (283,250)** | **256,000–410,000** |

---

## 4. Verbatim Umrah Hotels Master Catalog (`5` Makkah + `4` Madinah) & All `15` Active Pairings

> **100% Identical Hotel Master to SkyPass (`skypass.pk`)**: Every single hotel name, distance string, and 15-tier pairing below matches SkyPass's Umrah Packages API verbatim — proving shared **Travel Store International (Arch Tech Tenant C)** origin (`99.43%` UUIDv4 match).

### 4.1 All `5` Makkah & `4` Madinah Properties (`supplier:<sha256>` IDs)

| City | Verbatim `name` | Verbatim `distance` | Synthetic `id` (`supplier:<sha256>`) | Active Pairings |
| :--- | :--- | :--- | :--- | :---: |
| **Makkah** | `WEDAM SIX ` *(trailing space)* | `Shuttle` | `supplier:ec0fb556a0a16a03f564a19d27d2cc1ce9839430bdb1188c134b1285573f75a0` | `3` / group (`525` pkgs) |
| **Makkah** | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` | `1200 M` | `supplier:96e14c9263c955ba892f25f83071cc8c901155e17dde11f2c0d83866016bff65` | `3` / group (`525` pkgs) |
| **Makkah** | `LAND PREMIUM / LOLO TOHEED / SIMILAR` | `1100` | `supplier:80b2f7997e9ea2b66a5acff5208d89e74179096143f68e3e3502bd4040155336` | `3` / group (`525` pkgs) |
| **Makkah** | `MASARAT KHALIL / NADA HIJRA / SIMILAR` | `750 M` | `supplier:a228337e3268d65032b181631f3fd468b279e14047099de47d6ba6185697ab57` | `3` / group (`525` pkgs) |
| **Makkah** | `MASARAT GOLDEN / SIMILAR` | `600 M` | `supplier:58b160a2326dd20f96d8c69a83315c6d22af43c94752b5ce9b4ab8463bc2abb2` | `3` / group (`525` pkgs) |
| **Madinah** | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN ` *(trailing space)* | `Shuttle` | `supplier:27abf68bdafd45aae337d992bdfe7a9ebf31f72eb2f86cd1c965e578d06d7d25` | `3` / group (`525` pkgs) |
| **Madinah** | `HAMOUDA AL MASI / SIMILAR` | `650 M` | `supplier:4d77c493d0900baa19101acd516ade6b53b52aae0d5696dc75e5a65648fa24c4` | `5` / group (`875` pkgs) |
| **Madinah** | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` | `450` | `supplier:ef749dda6bb20983e6c32a21380f592f62ae5aab91b85a188e49a316f0ce3266` | `5` / group (`875` pkgs) |
| **Madinah** | `Madinah Markazia / Similar` | `Markazia` | `supplier:14116a3427241872c9c2c51e1d01108dd984e23405429efffabc6de87fbca6b0` | `2` / group (`350` pkgs; **Sharing omitted**) |

### 4.2 All `15` Active Hotel Tier Pairings (`175` Groups × `15` = `2,625` Packages)

Sorted ascending by median Sharing PKR (with `CWB: 206,000–220,000 PKR`, `Infant: 75,000 PKR` flat, `ziarat: true`, `transport_type: "sharing"` on `100%` of rows):

| # | Makkah Hotel (`distance`) | Madinah Hotel (`distance`) | N | Sharing Min–Max (Med) | Quad Min–Max (Med) | Triple Min–Max | Double Min–Max |
| :-: | :--- | :--- | ---: | :--- | :--- | :--- | :--- |
| 1 | `WEDAM SIX` (`Shuttle`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`) | 175 | 249,000–357,500 (279,500) | 256,000–376,500 (285,500) | 266,000–412,000 | 286,000–482,500 |
| 2 | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`) | 175 | 261,000–365,000 (289,000) | 269,500–386,000 (296,000) | 283,000–424,500 | 302,500–501,000 |
| 3 | `WEDAM SIX` (`Shuttle`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 175 | 258,500–373,500 (289,000) | 263,500–394,000 (295,500) | 276,000–435,000 | 301,000–517,500 |
| 4 | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `QADAT AL DIYAFAH / HAMOUDA NEBRAS GOLDEN` (`Shuttle`) | 175 | 262,500–398,000 (293,500) | 272,500–428,000 (301,000) | 285,500–480,500 | 306,000–585,500 |
| 5 | `WEDAM SIX` (`Shuttle`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 175 | 265,000–385,500 (296,500) | 271,500–407,500 (304,000) | 286,500–453,500 | 316,000–545,000 |
| 6 | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 175 | 274,000–381,000 (300,500) | 280,000–403,500 (306,500) | 293,000–447,500 | 317,500–536,500 |
| 7 | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 175 | 275,500–414,000 (305,000) | 282,500–445,500 (312,500) | 295,500–504,000 | 321,000–620,500 |
| 8 | `JADA KHALIL/DIYAR MATAR/WHITE LION OR SIMILAR` (`1200 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 175 | 282,500–393,000 (310,500) | 288,500–417,000 (318,500) | 303,000–466,000 | 333,000–563,500 |
| 9 | `LAND PREMIUM / LOLO TOHEED / SIMILAR` (`1100`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 175 | 284,000–426,000 (315,500) | 290,000–459,000 (324,500) | 305,500–522,000 | 336,000–648,000 |
| 10 | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 175 | 286,500–433,500 (320,500) | 289,500–458,500 (324,000) | 304,500–521,000 | 334,500–646,000 |
| 11 | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `HAMOUDA AL MASI / SIMILAR` (`650 M`) | 175 | 290,000–474,500 (331,000) | 296,500–488,000 (341,000) | 313,500–560,000 | 348,500–705,000 |
| 12 | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 175 | 292,500–445,500 (331,000) | 297,000–472,000 (336,000) | 314,500–539,000 | 350,000–673,500 |
| 13 | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `HAMOUDA NEBRAS 1&2 (OLD BURJ HAKEEM) / SIMILAR` (`450`) | 175 | 296,000–486,500 (341,500) | 304,000–501,500 (353,000) | 324,000–578,500 | 363,500–732,000 |
| 14 | `MASARAT KHALIL / NADA HIJRA / SIMILAR` (`750 M`) | `Madinah Markazia / Similar` (`Markazia`) | 175 | **OMITTED** | 355,000–563,000 (402,000) | 391,500–660,500 | 465,500–855,500 |
| 15 | `MASARAT GOLDEN / SIMILAR` (`600 M`) | `Madinah Markazia / Similar` (`Markazia`) | 175 | **OMITTED** | 361,500–592,500 (418,500) | 401,000–699,500 | 479,000–914,500 |

---

## 5. Corporate Settlement Bank Accounts (`8` Accounts — Strictly Redacted)

Extracted from `GET /admin/bank_details` (`#10`, Blade SSR table): all **`8`** accounts are titled **`MIAN CHANNU TRAVELS INTERNATIONAL`**:

| Sr | Bank Name | Branch | Account Title | Account / IBAN |
| :-: | :--- | :--- | :--- | :--- |
| 1 | United Bank Limited (UBL) | GT ROAD MIAN CHANNU | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 2 | Meezan Bank Limited (MZB) | GT ROAD MIAN CHANNU | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 3 | Habib Bank Limited (HBL) | MIAN CHANNU BRANCH | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 4 | Muslim Commercial Bank Limited (MCB) | MIAN CHANNU BRANCH | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 5 | Askari Bank Limited (AKBL) | MIAN CHANNU BRANCH | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 6 | Bank Al-Habib Limited (BAHL) | MIAN CHANNU BRANCH | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 7 | Bank Al-Falah Limited (BAFL) | MIAN CHANNU BRANCH | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |
| 8 | Faysal Bank Limited (FBL) | MIAN CHANNU BRANCH | `MIAN CHANNU TRAVELS INTERNATIONAL` | `<REDACTED_ACCOUNT>` |

---

## 6. Corporate Identity, Official Public Contacts, Spatie RBAC & Domain Enums

- **Corporate Entity**: `MIAN CHANNU TRAVELS INTERNATIONAL` (brand `MCT Travel & Tours`, co-branded with `Travel Store International` in admin header).
- **Official Public Office Details** (published on `/index.md` & `/contact`): `G.T. Road Near UBL Bank, Mian Channu, Punjab, Pakistan` · Official phones: `0333-8131111`, `0300-1177411`, `0300-6885484`, `065-2660411` · Official email: `mcti1122@gmail.com`.
- **Accreditations Claimed**: `IATA Accredited`, `TAAP`, `KCCI`, `Ministry of Religious Affairs Islamabad`, `Saudi Consulate Karachi`.
- **WebMCP Registration (`/js/webmcp.js`)**: Tool `get_travel_site_guide` (`readOnlyHint: true`, empty input schema) -> fetches `/index.md`.
- **Spatie RBAC (`Agent` Role `id=3`, `guard_name: "web"`)**:
  - Granted to account `#1450`: `create_bookings` (`id=6`), `manage_bookings` (`id=9`), `view_bank_detail` (`id=11`).
  - Frontend flags on `#1450`: `is_super_admin: false`, `can_view_provider: false`, `api_access: false`, `umrah_api_access: 0`.
- **Canonical Portal Enums**:
  - **Booking Status**: `-1` All, `0` Hold, `1` Confirmed/Sold, `2` Refunded, `3` Canceled.
  - **User Account Status**: `-1` All, `10` Active, `20` InActive, `50` Deleted.
  - **Group Status**: `0` Not Published, `1` Published, `3` Sold.
  - **Ticket `cancel_after_hour`**: `0` (`200` GMS rows), `1` (`1` direct PA row `12321`), `2` (`19` direct PA/SV rows).
  - **Ticket `seats_policy`**: `0` (`116` `gms_id=1` SkyPass rows — child blocked), `1` (`104` rows — `floor(adults / 1)` child cap at 100% Adult fare).
  - **Ticket `meal` Strings**: `"Yes"` (`109`), `"No"` (`91`), `"YES"` (`20` direct blocks).
  - **Ticket Header `baggage` Formats (`20` distinct strings)**: `"20+7"` (`56`), `"20+07"` (`36`), `"20+10"` (`16`), **`"1"` (`15` direct SV blocks — read leg `1PC X 23 / 2PC X 23` instead!)**, `"20+07 30+07"` (`11`), `"25+07"` (`11`), `"30+07 30+07"` (`11`), `"40+7"` (`11`), `"20+10 30+10"` (`10`), `"40+07"` (`9`), `"25+7"` (`8`), `"20+07 kg"` (`7`), `"20+7 30+7"` (`5`), `"20+5 20+5"` (`4`), `"23+07 23+23+7"` (`4`), `"20+7 20+7"` (`2`), plus `1` each of `"20+10 kg"`, `"23+7 23+23+7"`, `"23+7"`, `"23+23+7 23+23+7"`.
  - **Umrah Leg `baggage` Pairs (`3` exact pairs across `175` groups)**: `"20 KG / 30 KG"` (`78`), `"23 KG / 46 KG"` (`76`), `"30 KG / 30 KG"` (`21`).
